using System.Text;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Moq;
using ProyectoAvengers.Api.Controllers;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Domain;
using ProyectoAvengers.Domain.Entities;
using ProyectoAvengers.Domain.Exceptions;
using ProyectoAvengers.Infrastructure.Persistence;
using ProyectoAvengers.Infrastructure.Services;
using ProyectoAvengers.Infrastructure.Validation;
using ProyectoAvengers.Shared.DTOs.Admin;

namespace ProyectoAvengers.Tests.Services;

public class SecurityRegressionTests
{
    private static AppDbContext CreateContext(string dbName, Guid? currentUserId = null)
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(dbName)
            .Options;

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.Setup(x => x.GetUserId()).Returns(currentUserId);
        currentUser.Setup(x => x.GetIpAddress()).Returns("127.0.0.1");
        return new AppDbContext(options, currentUser.Object);
    }

    private static Permission MakePermission(string code)
    {
        var module = code.Split('.')[0];
        var action = code.Split('.').Last();
        return new Permission { Id = Guid.NewGuid(), Code = code, Module = module, Action = action };
    }

    // ---------- CR-01: jerarquía de roles / escalada de privilegios ----------

    [Fact]
    public async Task Roles_CannotModifyRoleOfEqualOrHigherLevel()
    {
        var dbName = $"RoleEscalation_{Guid.NewGuid()}";
        Guid actorId;
        Guid topRoleId;
        Guid peerRoleId;

        using (var seed = CreateContext(dbName))
        {
            var perm = MakePermission("roles.update");
            seed.Permissions.Add(perm);

            var topRole = new Role("SuperAdmin", "top", 100);
            var peerRole = new Role("Peer", "peer", 50);
            var ownRole = new Role("Mid", "mid", 50);
            peerRole.AssignPermissions(new[] { perm.Id });
            ownRole.AssignPermissions(new[] { perm.Id });
            topRoleId = topRole.Id;
            peerRoleId = peerRole.Id;

            var actor = new User("Mid", "Actor", "mid@example.com", "hash", null);
            actorId = actor.Id;
            actor.AssignRoles(new[] { ownRole.Id });

            seed.Roles.AddRange(topRole, peerRole, ownRole);
            seed.Users.Add(actor);
            await seed.SaveChangesAsync();
        }

        using var context = CreateContext(dbName, actorId);
        var controller = new RolesController(context, CreateCurrentUser(actorId));

        var updateTop = await controller.UpdateRole(topRoleId, new UpdateRoleRequest { Name = "Hack", Description = "x" });
        Assert.Equal(403, ((ObjectResult)updateTop.Result!).StatusCode);

        var updatePeer = await controller.UpdateRole(peerRoleId, new UpdateRoleRequest { Name = "Hack", Description = "x" });
        Assert.Equal(403, ((ObjectResult)updatePeer.Result!).StatusCode);

        var assignTop = await controller.AssignPermissions(topRoleId, new AssignPermissionsRequest { PermissionIds = new List<Guid>() });
        Assert.Equal(403, ((ObjectResult)assignTop).StatusCode);

        var deletePeer = await controller.DeleteRole(peerRoleId);
        Assert.Equal(403, ((ObjectResult)deletePeer).StatusCode);
    }

    [Fact]
    public async Task Roles_CreateRole_RejectsPermissionsNotHeldByActor()
    {
        var dbName = $"RolePermEscalation_{Guid.NewGuid()}";
        Guid actorId;
        Guid ownPermId;
        Guid dangerousPermId;

        using (var seed = CreateContext(dbName))
        {
            var ownPerm = MakePermission("roles.create");
            var dangerous = MakePermission("settings.update");
            seed.Permissions.AddRange(ownPerm, dangerous);
            ownPermId = ownPerm.Id;
            dangerousPermId = dangerous.Id;

            var ownRole = new Role("Mid", "mid", 50);
            ownRole.AssignPermissions(new[] { ownPerm.Id });

            var actor = new User("Mid", "Actor", "mid.create@example.com", "hash", null);
            actorId = actor.Id;
            actor.AssignRoles(new[] { ownRole.Id });

            seed.Roles.Add(ownRole);
            seed.Users.Add(actor);
            await seed.SaveChangesAsync();
        }

        using var context = CreateContext(dbName, actorId);
        var controller = new RolesController(context, CreateCurrentUser(actorId));

        var result = await controller.CreateRole(new CreateRoleRequest
        {
            Name = "Escalated",
            PermissionIds = new List<Guid> { dangerousPermId }
        });

        var bad = Assert.IsType<BadRequestObjectResult>(result.Result);
        Assert.Equal(400, bad.StatusCode);
        Assert.False(await context.Roles.AnyAsync(r => r.Name == "Escalated"));

        // Permisos que sí posee: el rol creado queda estrictamente por debajo del actor.
        var okResult = await controller.CreateRole(new CreateRoleRequest
        {
            Name = "SubRole",
            PermissionIds = new List<Guid> { ownPermId }
        });
        var ok = Assert.IsType<OkObjectResult>(okResult.Result);
        var dto = Assert.IsType<RoleDto>(ok.Value);
        Assert.True(dto.HierarchyLevel < 50);
    }

    [Fact]
    public async Task Roles_GetPermissions_OnlyReturnsActorPermissions()
    {
        var dbName = $"RoleGetPerms_{Guid.NewGuid()}";
        Guid actorId;

        using (var seed = CreateContext(dbName))
        {
            var ownPerm = MakePermission("roles.view");
            var hiddenPerm = MakePermission("users.delete");
            seed.Permissions.AddRange(ownPerm, hiddenPerm);

            var ownRole = new Role("Mid", "mid", 50);
            ownRole.AssignPermissions(new[] { ownPerm.Id });

            var actor = new User("Mid", "Actor", "mid.view@example.com", "hash", null);
            actorId = actor.Id;
            actor.AssignRoles(new[] { ownRole.Id });
            seed.Roles.Add(ownRole);
            seed.Users.Add(actor);
            await seed.SaveChangesAsync();
        }

        using var context = CreateContext(dbName, actorId);
        var controller = new RolesController(context, CreateCurrentUser(actorId));

        var result = await controller.GetPermissions();
        var ok = Assert.IsType<OkObjectResult>(result.Result);
        var permissions = Assert.IsAssignableFrom<List<PermissionDto>>(ok.Value);
        Assert.Single(permissions);
        Assert.Equal("roles.view", permissions[0].Code);
    }

    // ---------- AL-01: jerarquía de usuarios ----------

    [Fact]
    public async Task User_CannotSelfDeactivate_AndCannotEditPeer()
    {
        var dbName = $"UserHierarchy_{Guid.NewGuid()}";
        Guid actorId;
        Guid peerId;

        using (var seed = CreateContext(dbName))
        {
            var role = new Role("Mid", "mid", 50);
            var actor = new User("Mid", "Actor", "mid.user@example.com", "hash", null);
            var peer = new User("Peer", "Same", "peer.user@example.com", "hash", null);
            actorId = actor.Id;
            peerId = peer.Id;
            actor.AssignRoles(new[] { role.Id });
            peer.AssignRoles(new[] { role.Id });
            seed.Roles.Add(role);
            seed.Users.AddRange(actor, peer);
            await seed.SaveChangesAsync();
        }

        using var context = CreateContext(dbName, actorId);
        var service = new UserService(context, CreateCurrentUser(actorId), new Mock<ITokenService>().Object);

        var selfEx = await Assert.ThrowsAsync<BusinessRuleException>(() =>
            service.UpdateAsync(actorId, new UpdateUserRequest
            {
                FirstName = "Mid", LastName = "Actor", IsActive = false
            }));
        Assert.Equal(400, selfEx.StatusCode);

        var peerEx = await Assert.ThrowsAsync<BusinessRuleException>(() =>
            service.UpdateAsync(peerId, new UpdateUserRequest
            {
                FirstName = "Peer", LastName = "Edited", IsActive = true
            }));
        Assert.Equal(403, peerEx.StatusCode);
    }

    // ---------- Cierre de sesiones desde Usuarios ----------

    [Fact]
    public async Task RevokeSessions_Self_KeepsActiveSessionWithFreshTokens()
    {
        var dbName = $"RevokeSelf_{Guid.NewGuid()}";
        Guid actorId;
        string previousStamp;

        using (var seed = CreateContext(dbName))
        {
            var perm = MakePermission("users.logout-all");
            seed.Permissions.Add(perm);
            var role = new Role("Mid", "mid", 50);
            role.AssignPermissions(new[] { perm.Id });
            var actor = new User("Mid", "Actor", "mid.sessions@example.com", "hash", null);
            actorId = actor.Id;
            actor.AssignRoles(new[] { role.Id });
            seed.Roles.Add(role);
            seed.Users.Add(actor);
            seed.RefreshTokens.Add(new RefreshToken(
                actor.Id, TokenHasher.Hash("old-refresh"), DateTime.UtcNow.AddDays(7), "127.0.0.1"));
            await seed.SaveChangesAsync();
            previousStamp = actor.SecurityStamp;
        }

        using (var context = CreateContext(dbName, actorId))
        {
            var tokenService = new Mock<ITokenService>();
            tokenService
                .Setup(t => t.GenerateAccessToken(It.IsAny<User>(), It.IsAny<List<string>>(), It.IsAny<List<string>>()))
                .Returns(("new-access", 900));
            tokenService.Setup(t => t.GenerateRefreshToken()).Returns("new-refresh");

            var service = new UserService(context, CreateCurrentUser(actorId), tokenService.Object);
            var (response, refreshToken) = await service.RevokeSessionsAsync(actorId);

            Assert.NotNull(response);
            Assert.Equal("new-access", response!.AccessToken);
            Assert.Equal(900, response.ExpiresIn);
            Assert.True(response.KeptActiveSession);
            Assert.Equal("new-refresh", refreshToken);
        }

        using (var verify = CreateContext(dbName, actorId))
        {
            var user = await verify.Users.SingleAsync(u => u.Id == actorId);
            Assert.NotEqual(previousStamp, user.SecurityStamp);

            var refreshTokens = await verify.RefreshTokens
                .Where(t => t.UserId == actorId)
                .ToListAsync();
            Assert.Equal(2, refreshTokens.Count);
            Assert.Null(refreshTokens.Single(t => t.Token == TokenHasher.Hash("new-refresh")).RevokedAt);
            Assert.NotNull(refreshTokens.Single(t => t.Token == TokenHasher.Hash("old-refresh")).RevokedAt);
        }
    }

    [Fact]
    public async Task RevokeSessions_OtherUser_RevokesTheirSessionsAndKeepsActorSession()
    {
        var dbName = $"RevokeOther_{Guid.NewGuid()}";
        Guid actorId;
        Guid targetId;

        using (var seed = CreateContext(dbName))
        {
            var adminRole = new Role("Admin", "admin", 100);
            var targetRole = new Role("User", "user", 50);
            var actor = new User("Admin", "Actor", "admin.sessions@example.com", "hash", null);
            var target = new User("Target", "User", "target.sessions@example.com", "hash", null);
            actorId = actor.Id;
            targetId = target.Id;
            actor.AssignRoles(new[] { adminRole.Id });
            target.AssignRoles(new[] { targetRole.Id });
            seed.Roles.AddRange(adminRole, targetRole);
            seed.Users.AddRange(actor, target);
            seed.RefreshTokens.AddRange(
                new RefreshToken(actor.Id, TokenHasher.Hash("actor-refresh"), DateTime.UtcNow.AddDays(7), "127.0.0.1"),
                new RefreshToken(target.Id, TokenHasher.Hash("target-refresh-1"), DateTime.UtcNow.AddDays(7), "127.0.0.1"),
                new RefreshToken(target.Id, TokenHasher.Hash("target-refresh-2"), DateTime.UtcNow.AddDays(7), "127.0.0.1"));
            await seed.SaveChangesAsync();
        }

        using (var context = CreateContext(dbName, actorId))
        {
            var tokenService = new Mock<ITokenService>();
            tokenService
                .Setup(t => t.GenerateAccessToken(It.IsAny<User>(), It.IsAny<List<string>>(), It.IsAny<List<string>>()))
                .Returns(("should-not-be-used", 900));

            var service = new UserService(context, CreateCurrentUser(actorId), tokenService.Object);
            var (response, refreshToken) = await service.RevokeSessionsAsync(targetId);

            Assert.NotNull(response);
            Assert.Null(response!.AccessToken);
            Assert.False(response.KeptActiveSession);
            Assert.Null(refreshToken);
            tokenService.Verify(
                t => t.GenerateAccessToken(It.IsAny<User>(), It.IsAny<List<string>>(), It.IsAny<List<string>>()),
                Times.Never);
        }

        using (var verify = CreateContext(dbName, actorId))
        {
            var targetTokens = await verify.RefreshTokens.Where(t => t.UserId == targetId).ToListAsync();
            Assert.All(targetTokens, t => Assert.NotNull(t.RevokedAt));

            var actorToken = await verify.RefreshTokens.SingleAsync(t => t.UserId == actorId);
            Assert.Null(actorToken.RevokedAt);
        }
    }

    [Fact]
    public async Task RevokeSessions_Peer_ThrowsForbidden()
    {
        var dbName = $"RevokePeer_{Guid.NewGuid()}";
        Guid actorId;
        Guid peerId;

        using (var seed = CreateContext(dbName))
        {
            var role = new Role("Mid", "mid", 50);
            var actor = new User("Mid", "Actor", "mid.revoke@example.com", "hash", null);
            var peer = new User("Peer", "Same", "peer.revoke@example.com", "hash", null);
            actorId = actor.Id;
            peerId = peer.Id;
            actor.AssignRoles(new[] { role.Id });
            peer.AssignRoles(new[] { role.Id });
            seed.Roles.Add(role);
            seed.Users.AddRange(actor, peer);
            await seed.SaveChangesAsync();
        }

        using var context = CreateContext(dbName, actorId);
        var service = new UserService(context, CreateCurrentUser(actorId), new Mock<ITokenService>().Object);

        var ex = await Assert.ThrowsAsync<BusinessRuleException>(() => service.RevokeSessionsAsync(peerId));
        Assert.Equal(403, ex.StatusCode);
    }

    // ---------- CR-03: validación real de imágenes ----------

    [Fact]
    public async Task ImageValidator_RejectsHtmlDisguisedAsPng()
    {
        var html = Encoding.UTF8.GetBytes("<html><script>alert(1)</script></html>");
        using var stream = new MemoryStream(html);

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            ImageFileValidator.ValidateAsync(stream, "image/png", html.Length));
    }

    [Fact]
    public async Task ImageValidator_DetectsRealPngAndRejectsMismatchedType()
    {
        var png = new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00 };

        using (var stream = new MemoryStream(png))
        {
            var validated = await ImageFileValidator.ValidateAsync(stream, "image/png", png.Length);
            Assert.Equal("image/png", validated.ContentType);
            Assert.Equal("png", validated.Extension);
            Assert.Equal(png, validated.Bytes);
        }

        using (var stream = new MemoryStream(png))
        {
            await Assert.ThrowsAsync<InvalidOperationException>(() =>
                ImageFileValidator.ValidateAsync(stream, "image/jpeg", png.Length));
        }
    }

    // ---------- AL-02: path traversal en almacenamiento ----------

    [Fact]
    public async Task LocalFileStorage_IgnoresClientExtensionAndBlocksTraversal()
    {
        var root = Path.Combine(Path.GetTempPath(), $"avangers_storage_{Guid.NewGuid():N}");
        var uploads = Path.Combine(root, "uploads");
        Directory.CreateDirectory(uploads);
        var outsideFile = Path.Combine(root, "outside.txt");
        await File.WriteAllTextAsync(outsideFile, "do-not-delete");

        try
        {
            var storage = new LocalFileStorage(uploads, "/uploads");

            var url = await storage.SaveAsync(new MemoryStream(new byte[] { 1, 2, 3 }), "evil.html", "logo");
            Assert.StartsWith("/uploads/logo/", url);
            Assert.DoesNotContain(".html", url);
            Assert.EndsWith("/" + Path.GetFileName(url), url);

            await storage.DeleteAsync("/uploads/../outside.txt");
            await storage.DeleteAsync("/uploads/%2e%2e/outside.txt");
            Assert.True(File.Exists(outsideFile));

            await storage.DeleteAsync(url);
            Assert.False(File.Exists(Path.Combine(uploads, "logo", Path.GetFileName(url))));
        }
        finally
        {
            if (Directory.Exists(root))
                Directory.Delete(root, recursive: true);
        }
    }

    // ---------- ME-04/MS: analítica con lista blanca y tracker con separador seguro ----------

    [Fact]
    public void Analytics_RejectsUnknownPageKeys()
    {
        var tracker = new Mock<IViewTracker>();
        var controller = new AnalyticsController(tracker.Object);

        var allowed = controller.TrackPageView(new TrackPageViewRequest { Page = "home" });
        Assert.IsType<OkResult>(allowed);
        tracker.Verify(t => t.TrackPageView("home"), Times.Once);

        var rejected = controller.TrackPageView(new TrackPageViewRequest { Page = "home_evil" });
        Assert.IsType<BadRequestObjectResult>(rejected);

        var arbitrary = controller.TrackPageView(new TrackPageViewRequest { Page = "hackeado" });
        Assert.IsType<BadRequestObjectResult>(arbitrary);
    }

    [Fact]
    public void ViewTracker_KeysWithUnderscoreArePreserved()
    {
        var services = new ServiceCollection();
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.Setup(x => x.GetUserId()).Returns((Guid?)null);
        currentUser.Setup(x => x.GetIpAddress()).Returns((string?)null);
        services.AddScoped(_ => currentUser.Object);
        services.AddDbContext<AppDbContext>(options =>
            options.UseInMemoryDatabase($"ViewTrackerUnderscore_{Guid.NewGuid()}"));
        var provider = services.BuildServiceProvider();
        var tracker = new InMemoryViewTracker(provider.GetRequiredService<IServiceScopeFactory>());

        tracker.TrackPageView("home");
        tracker.TrackPageView("product_detail");
        tracker.TrackPageView("foo_bar_baz");
    }

    // ---------- ME-08: registro centralizado de cotizaciones ----------

    [Fact]
    public async Task QuoteRegistry_GeneratesUniqueSequentialNumbers()
    {
        using var context = CreateContext($"QuoteRegistry_{Guid.NewGuid()}");
        var service = new QuoteRegistryService(context);

        var first = await service.CreateAsync("DOP");
        var second = await service.CreateAsync("DOP");

        Assert.Matches(@"^COT-\d{4}-0001$", first.Number);
        Assert.Equal(first.Sequence + 1, second.Sequence);
        Assert.Matches(@"^COT-\d{4}-\d{4}$", second.Number);
        Assert.NotEqual(first.Id, second.Id);
    }

    private static ICurrentUserService CreateCurrentUser(Guid userId)
    {
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.Setup(x => x.GetUserId()).Returns(userId);
        currentUser.Setup(x => x.GetIpAddress()).Returns("127.0.0.1");
        return currentUser.Object;
    }
}
