using Microsoft.AspNetCore.Mvc;
using Moq;
using ProyectoAvengers.Api.Controllers;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Domain.Entities;
using ProyectoAvengers.Infrastructure.Persistence;
using ProyectoAvengers.Infrastructure.Services;
using ProyectoAvengers.Shared.DTOs.Admin;

namespace ProyectoAvengers.Tests.Services;

public class RoleDeletionRulesTests
{
    private static AppDbContext CreateContext(string dbName)
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(dbName)
            .UseQueryTrackingBehavior(QueryTrackingBehavior.NoTracking)
            .Options;

        var currentUser = new Mock<ICurrentUserService>();
        currentUser.Setup(x => x.GetUserId()).Returns((Guid?)null);
        currentUser.Setup(x => x.GetIpAddress()).Returns((string?)null);

        return new AppDbContext(options, currentUser.Object);
    }

    private static Mock<ICurrentUserService> CreateCurrentUser(Guid userId)
    {
        var currentUser = new Mock<ICurrentUserService>();
        currentUser.Setup(x => x.GetUserId()).Returns(userId);
        currentUser.Setup(x => x.GetIpAddress()).Returns("127.0.0.1");
        return currentUser;
    }

    [Fact]
    public async Task DeleteRole_WithOnlySoftDeletedUserAssignment_PurgesOrphanAndDeletesRole()
    {
        var dbName = $"RoleDeletionRules_{Guid.NewGuid()}";
        Guid roleId;

        using (var seed = CreateContext(dbName))
        {
            var adminRole = new Role("SuperAdmin", "Acceso total", 100);
            var adminUser = new User("Admin", "Test", "admin.qa@example.com", "hash", null);
            adminUser.AssignRoles(new[] { adminRole.Id });

            var role = new Role("QA Rol Editado", "temporal", 10);
            roleId = role.Id;

            // Dato legado: usuario eliminado lógicamente que conservó su asignación de rol.
            var deletedUser = new User("QA", "Temporal", "qa.temporal@example.com", "hash", null);
            deletedUser.AssignRoles(new[] { role.Id });
            deletedUser.SoftDelete();

            seed.Roles.AddRange(adminRole, role);
            seed.Users.AddRange(adminUser, deletedUser);
            await seed.SaveChangesAsync();
        }

        using (var context = CreateContext(dbName))
        {
            var admin = await context.Users.AsNoTracking().SingleAsync(u => u.Email == "admin.qa@example.com");
            var controller = new RolesController(context, CreateCurrentUser(admin.Id).Object);

            var result = await controller.DeleteRole(roleId);

            Assert.IsType<NoContentResult>(result);
        }

        using (var verify = CreateContext(dbName))
        {
            Assert.Null(await verify.Roles.FindAsync(roleId));
            Assert.Empty(await verify.UserRoles.IgnoreQueryFilters()
                .Where(ur => ur.RoleId == roleId)
                .ToListAsync());
        }
    }

    [Fact]
    public async Task DeleteRole_WithActiveUserAssignment_ReturnsConflictAndKeepsRole()
    {
        var dbName = $"RoleDeletionRules_{Guid.NewGuid()}";
        Guid roleId;

        using (var seed = CreateContext(dbName))
        {
            var adminRole = new Role("SuperAdmin", "Acceso total", 100);
            var adminUser = new User("Admin", "Test", "admin.uso@example.com", "hash", null);
            adminUser.AssignRoles(new[] { adminRole.Id });

            var role = new Role("Rol en uso", "activo", 10);
            roleId = role.Id;

            var activeUser = new User("Usuario", "Activo", "activo@example.com", "hash", null);
            activeUser.AssignRoles(new[] { role.Id });

            seed.Roles.AddRange(adminRole, role);
            seed.Users.AddRange(adminUser, activeUser);
            await seed.SaveChangesAsync();
        }

        using (var context = CreateContext(dbName))
        {
            var admin = await context.Users.AsNoTracking().SingleAsync(u => u.Email == "admin.uso@example.com");
            var controller = new RolesController(context, CreateCurrentUser(admin.Id).Object);

            var result = await controller.DeleteRole(roleId);

            var conflict = Assert.IsType<ConflictObjectResult>(result);
            Assert.Equal(409, conflict.StatusCode);
        }

        using (var verify = CreateContext(dbName))
        {
            Assert.NotNull(await verify.Roles.FindAsync(roleId));
            Assert.Single(await verify.UserRoles
                .Where(ur => ur.RoleId == roleId)
                .ToListAsync());
        }
    }

    [Fact]
    public async Task GetRoles_CountsOnlyActiveUsers()
    {
        var dbName = $"RoleDeletionRules_{Guid.NewGuid()}";
        Guid adminId;
        Guid targetRoleId;

        using (var seed = CreateContext(dbName))
        {
            var adminRole = new Role("SuperAdmin", "Acceso total", 100);
            var admin = new User("Admin", "Test", "admin@example.com", "hash", null);
            adminId = admin.Id;
            admin.AssignRoles(new[] { adminRole.Id });

            var targetRole = new Role("QA Rol Editado", "temporal", 10);
            targetRoleId = targetRole.Id;

            var activeUser = new User("Usuario", "Activo", "activo@example.com", "hash", null);
            activeUser.AssignRoles(new[] { targetRole.Id });

            var deletedUser = new User("Usuario", "Eliminado", "eliminado@example.com", "hash", null);
            deletedUser.AssignRoles(new[] { targetRole.Id });
            deletedUser.SoftDelete();

            seed.Roles.AddRange(adminRole, targetRole);
            seed.Users.AddRange(admin, activeUser, deletedUser);
            await seed.SaveChangesAsync();
        }

        using (var context = CreateContext(dbName))
        {
            var controller = new RolesController(context, CreateCurrentUser(adminId).Object);

            var result = await controller.GetRoles();

            var ok = Assert.IsType<OkObjectResult>(result.Result);
            var roles = Assert.IsAssignableFrom<List<RoleDto>>(ok.Value);
            var dto = roles.Single(r => r.Id == targetRoleId);

            Assert.Equal(1, dto.UserCount);
            var user = Assert.Single(dto.Users);
            Assert.Equal("activo@example.com", user.Email);
        }
    }

    [Fact]
    public async Task DeleteUser_RevokesRoleAssignments_SoRoleCanBeDeleted()
    {
        var dbName = $"RoleDeletionRules_{Guid.NewGuid()}";
        Guid adminId;
        Guid targetRoleId;
        Guid targetUserId;

        using (var seed = CreateContext(dbName))
        {
            var adminRole = new Role("SuperAdmin", "Acceso total", 100);
            var admin = new User("Admin", "Test", "admin@example.com", "hash", null);
            adminId = admin.Id;
            admin.AssignRoles(new[] { adminRole.Id });

            var targetRole = new Role("QA Rol Editado", "temporal", 10);
            targetRoleId = targetRole.Id;

            var targetUser = new User("QA", "Temporal", "qa.temporal@example.com", "hash", null);
            targetUserId = targetUser.Id;
            targetUser.AssignRoles(new[] { targetRole.Id });

            seed.Roles.AddRange(adminRole, targetRole);
            seed.Users.AddRange(admin, targetUser);
            await seed.SaveChangesAsync();
        }

        using (var context = CreateContext(dbName))
        {
            var userService = new UserService(context, CreateCurrentUser(adminId).Object, new Mock<ITokenService>().Object);

            var deleted = await userService.DeleteAsync(targetUserId);

            Assert.True(deleted);
        }

        using (var verify = CreateContext(dbName))
        {
            var deletedUser = await verify.Users.IgnoreQueryFilters()
                .SingleAsync(u => u.Id == targetUserId);
            Assert.NotNull(deletedUser.DeletedAt);
            Assert.Empty(await verify.UserRoles.IgnoreQueryFilters()
                .Where(ur => ur.UserId == targetUserId)
                .ToListAsync());
        }

        using (var context = CreateContext(dbName))
        {
            var controller = new RolesController(context, CreateCurrentUser(adminId).Object);

            var result = await controller.DeleteRole(targetRoleId);

            Assert.IsType<NoContentResult>(result);
        }

        using (var verify = CreateContext(dbName))
        {
            Assert.Null(await verify.Roles.FindAsync(targetRoleId));
        }
    }
}
