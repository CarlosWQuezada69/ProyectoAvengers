using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Moq;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Domain.Entities;
using ProyectoAvengers.Infrastructure.Persistence;
using ProyectoAvengers.Infrastructure.Services;
using ProyectoAvengers.Shared.DTOs.Account;
using ProyectoAvengers.Shared.DTOs.Admin;

namespace ProyectoAvengers.Tests.Services;

public class DynamicBrandingTests
{
    private static AppDbContext CreateContext(string databaseName) =>
        new(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(databaseName)
            .Options, Mock.Of<ICurrentUserService>());

    private static SettingsService CreateSettingsService(AppDbContext context) =>
        new(context, Mock.Of<IFileStorage>());

    private static IHostEnvironment CreateEnvironment(string name = "Testing")
    {
        var env = new Mock<IHostEnvironment>();
        env.SetupGet(e => e.EnvironmentName).Returns(name);
        return env.Object;
    }

    [Fact]
    public async Task UpdateBusinessName_PropagatesBrandCopyAndAbout()
    {
        var databaseName = $"Branding_{Guid.NewGuid()}";

        await using (var context = CreateContext(databaseName))
        {
            context.SiteSettings.AddRange(
                new SiteSetting("business_name", "THE AVENGERS JOYERIA", null),
                new SiteSetting("copyright_text", "© 2026 THE AVENGERS JOYERIA. Todos los derechos reservados.", null),
                new SiteSetting("seo_title", "The Avengers Joyero · Joyería de edición limitada", null),
                new SiteSetting("seo_description", "Joyería inspirada en superhéroes.", null),
                new SiteSetting("seo_keywords", "joyería, edición limitada, avengers, colecciones", null),
                new SiteSetting("rnc", "1-01-00000-0", null));
            context.AboutInfos.Add(new AboutInfo(
                "Acerca de The Avengers Joyeria",
                "The Avengers Joyeria nació con una misión clara.",
                "Misión de The Avengers Joyeria",
                "Visión de The Avengers Joyeria",
                "Valores de The Avengers Joyeria"));
            await context.SaveChangesAsync();

            var service = CreateSettingsService(context);
            await service.UpdateSettingAsync(
                "business_name", new UpdateSiteSettingRequest { Value = "Mi Joyería" }, null);
        }

        await using var verify = CreateContext(databaseName);
        var values = await verify.SiteSettings.ToDictionaryAsync(s => s.Key, s => s.Value);

        Assert.Equal("Mi Joyería", values["business_name"]);
        Assert.Equal("© 2026 Mi Joyería. Todos los derechos reservados.", values["copyright_text"]);
        Assert.Equal("Mi Joyería · Joyería de edición limitada", values["seo_title"]);
        Assert.Equal("joyería, edición limitada, Mi Joyería, colecciones", values["seo_keywords"]);
        Assert.Equal("Joyería inspirada en superhéroes.", values["seo_description"]);
        Assert.Equal("1-01-00000-0", values["rnc"]);

        var about = await verify.AboutInfos.SingleAsync();
        Assert.Equal("Acerca de Mi Joyería", about.Title);
        Assert.Equal("Mi Joyería nació con una misión clara.", about.History);
        Assert.Equal("Misión de Mi Joyería", about.Mission);
        Assert.Equal("Visión de Mi Joyería", about.Vision);
        Assert.Equal("Valores de Mi Joyería", about.Values);
    }

    [Fact]
    public async Task UpdateBusinessName_DoesNotInterpretRegexReplacement()
    {
        var databaseName = $"BrandingRegex_{Guid.NewGuid()}";

        await using (var context = CreateContext(databaseName))
        {
            context.SiteSettings.AddRange(
                new SiteSetting("business_name", "The Avengers Joyeria", null),
                new SiteSetting("copyright_text", "© 2026 The Avengers Joyeria.", null));
            await context.SaveChangesAsync();

            var service = CreateSettingsService(context);
            await service.UpdateSettingAsync(
                "business_name", new UpdateSiteSettingRequest { Value = "Precio $1 S.A." }, null);
        }

        await using var verify = CreateContext(databaseName);
        var copyright = await verify.SiteSettings
            .Where(s => s.Key == "copyright_text")
            .Select(s => s.Value)
            .SingleAsync();

        Assert.Equal("© 2026 Precio $1 S.A..", copyright);
    }

    [Fact]
    public async Task UpdateProductTrustBadges_PersistsValidListAndRejectsUnknownKey()
    {
        var databaseName = $"TrustBadges_{Guid.NewGuid()}";
        const string value = """[{"key":"shipping","enabled":true,"title":"Envío asegurado","subtitle":"Cuidado en cada detalle"},{"key":"limited","enabled":false,"title":"Edición limitada","subtitle":"Pieza numerada"},{"key":"materials","enabled":true,"title":"Materiales nobles","subtitle":"Acabados premium"}]""";

        await using (var context = CreateContext(databaseName))
        {
            var service = CreateSettingsService(context);
            var saved = await service.UpdateSettingAsync(
                "product_trust_badges", new UpdateSiteSettingRequest { Value = value }, null);
            Assert.Equal("product_trust_badges", saved.Key);

            var ex = await Assert.ThrowsAsync<ProyectoAvengers.Domain.Exceptions.BusinessRuleException>(() =>
                service.UpdateSettingAsync(
                    "product_trust_badges",
                    new UpdateSiteSettingRequest { Value = """[{"key":"otro","enabled":true,"title":"X"}]""" },
                    null));
            Assert.Equal(400, ex.StatusCode);
        }

        await using var verify = CreateContext(databaseName);
        var stored = await verify.SiteSettings
            .Where(s => s.Key == "product_trust_badges")
            .Select(s => s.Value)
            .SingleAsync();
        Assert.Equal(value, stored);
    }

    [Fact]
    public async Task ChangeEmailRequest_UsesConfiguredNameAndLogo()
    {
        var databaseName = $"AccountBranding_{Guid.NewGuid()}";

        await using var context = CreateContext(databaseName);
        var user = new User("Ana", "Pérez", "ana@example.com", "hash", null);
        context.Users.Add(user);
        context.SiteSettings.AddRange(
            new SiteSetting("business_name", "Nueva Joyeria", null),
            new SiteSetting("logo_url", "/uploads/logo/marca.png", null));
        await context.SaveChangesAsync();

        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["App:FrontendUrl"] = "http://localhost:4200",
                ["App:ApiUrl"] = "http://localhost:5167"
            })
            .Build();

        string? sentTo = null;
        string? sentSubject = null;
        string? sentBody = null;
        var sender = new Mock<IEmailSender>();
        sender.Setup(s => s.SendAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .Callback<string, string, string, CancellationToken>((to, subject, body, _) =>
            {
                sentTo = to;
                sentSubject = subject;
                sentBody = body;
            })
            .Returns(Task.CompletedTask);

        var service = new AccountService(context, sender.Object, Mock.Of<IFileStorage>(), config, CreateEnvironment());
        var (success, _, _, _) = await service.ChangeEmailRequestAsync(
            user.Id,
            new ChangeEmailRequest { NewEmail = "ana.nueva@example.com" },
            "https://api.example.com");

        Assert.True(success);
        Assert.Equal("ana.nueva@example.com", sentTo);
        Assert.Contains("Nueva Joyeria", sentSubject);
        Assert.NotNull(sentBody);
        Assert.Contains("Nueva Joyeria", sentBody);
        Assert.Contains("<img src=\"https://api.example.com/uploads/logo/marca.png\"", sentBody);
        Assert.Contains("http://localhost:4200/auth/confirm-email?token=", sentBody);
    }

    [Fact]
    public async Task ChangeEmailRequest_WithCurrentEmail_ReturnsBadRequest()
    {
        var databaseName = $"AccountSameEmail_{Guid.NewGuid()}";

        await using var context = CreateContext(databaseName);
        var user = new User("Ana", "Pérez", "ana@example.com", "hash", null);
        context.Users.Add(user);
        await context.SaveChangesAsync();

        var config = new ConfigurationBuilder().Build();
        var sender = new Mock<IEmailSender>();
        var service = new AccountService(context, sender.Object, Mock.Of<IFileStorage>(), config, CreateEnvironment());

        var (success, message, confirmationUrl, statusCode) = await service.ChangeEmailRequestAsync(
            user.Id,
            new ChangeEmailRequest { NewEmail = "  ANA@Example.com " });

        Assert.False(success);
        Assert.Equal(400, statusCode);
        Assert.Equal("El nuevo correo debe ser diferente al correo actual.", message);
        Assert.Null(confirmationUrl);
        Assert.Empty(context.EmailChangeRequests);
        sender.Verify(s => s.SendAsync(
            It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()),
            Times.Never);
    }

    [Fact]
    public void EmailTemplates_UseConfiguredLogoOrBusinessInitial()
    {
        var withLogo = EmailTemplates.PasswordReset(
            "Ana",
            "http://localhost:4200/auth/reset-password?token=abc",
            "Nueva Joyeria",
            "http://localhost:5167/uploads/logo/marca.png");

        Assert.Contains("<img src=\"http://localhost:5167/uploads/logo/marca.png\"", withLogo);
        Assert.Contains("Nueva Joyeria", withLogo);

        var withoutLogo = EmailTemplates.PasswordReset(
            "Ana",
            "http://localhost:4200/auth/reset-password?token=abc",
            "Perla Joyería",
            null);

        Assert.Contains(">P</td>", withoutLogo);
        Assert.DoesNotContain(">A</td>", withoutLogo);
    }

    [Fact]
    public void SiteBranding_ResolvesRelativeAndAbsoluteLogoUrls()
    {
        Assert.Equal(
            "https://api.example.com/uploads/logo/marca.png",
            SiteBranding.ResolvePublicUrl("/uploads/logo/marca.png", "https://api.example.com", null));
        Assert.Equal(
            "http://localhost:5167/uploads/logo/marca.png",
            SiteBranding.ResolvePublicUrl("uploads/logo/marca.png", null, "http://localhost:5167"));
        Assert.Equal(
            "https://cdn.example.com/logo.png",
            SiteBranding.ResolvePublicUrl("https://cdn.example.com/logo.png", "https://api.example.com", null));
        Assert.Null(SiteBranding.ResolvePublicUrl(null, "https://api.example.com", null));
    }
}
