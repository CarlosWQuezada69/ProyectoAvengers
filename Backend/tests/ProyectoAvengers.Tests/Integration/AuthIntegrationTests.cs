using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ProyectoAvengers.Infrastructure.Persistence;
using ProyectoAvengers.Infrastructure.Services;
using ProyectoAvengers.Shared.DTOs;
using ProyectoAvengers.Shared.DTOs.Admin;
using ProyectoAvengers.Shared.DTOs.Auth;

namespace ProyectoAvengers.Tests.Integration;

public class AuthIntegrationTests : IClassFixture<CustomWebApplicationFactory>
{
    private readonly HttpClient _client;
    private readonly CustomWebApplicationFactory _factory;

    public AuthIntegrationTests(CustomWebApplicationFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    private async Task SeedUserAsync(string email = "admin@example.com", string password = "Admin123!")
    {
        using var scope = _factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        context.Users.Add(new ProyectoAvengers.Domain.Entities.User(
            "Admin", "Test", email, BCrypt.Net.BCrypt.HashPassword(password), null));

        try
        {
            await context.SaveChangesAsync();
        }
        catch (Exception ex)
        {
            throw new Xunit.Sdk.XunitException($"Seeding user failed: {ex.GetType().Name}: {ex.Message}");
        }
    }

    private async Task SeedSettingAsync(string key, string value)
    {
        using var scope = _factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var existing = await context.SiteSettings.FirstOrDefaultAsync(s => s.Key == key);
        if (existing == null)
        {
            context.SiteSettings.Add(new ProyectoAvengers.Domain.Entities.SiteSetting(key, value, null));
        }
        else
        {
            existing.UpdateValue(value, null);
        }

        await context.SaveChangesAsync();
    }

    [Fact]
    public async Task Login_WithValidCredentials_ReturnsTokens()
    {
        await SeedUserAsync();

        var response = await _client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest
        {
            Email = "admin@example.com",
            Password = "Admin123!"
        });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var content = await response.Content.ReadFromJsonAsync<LoginResponse>();
        Assert.NotNull(content);
        Assert.False(string.IsNullOrWhiteSpace(content.AccessToken));
        Assert.False(string.IsNullOrWhiteSpace(content.RefreshToken));
        Assert.Equal("admin@example.com", content.User.Email);
    }

    [Fact]
    public async Task Login_WithInvalidCredentials_ReturnsUnauthorized()
    {
        await SeedUserAsync("invalid-user@example.com");

        var response = await _client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest
        {
            Email = "invalid-user@example.com",
            Password = "WrongPassword!"
        });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Me_WithoutToken_ReturnsUnauthorized()
    {
        var response = await _client.GetAsync("/api/v1/auth/me");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task RefreshToken_WithInvalidToken_ReturnsUnauthorized()
    {
        var response = await _client.PostAsJsonAsync("/api/v1/auth/refresh-token", new RefreshTokenRequest
        {
            RefreshToken = "invalid-token"
        });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task ResetPassword_WithInvalidToken_ReturnsBadRequest()
    {
        var response = await _client.PostAsJsonAsync("/api/v1/auth/reset-password", new
        {
            token = "invalid-token",
            newPassword = "NewPassword123!"
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task ForgotPassword_InvalidatesPreviousTokens()
    {
        const string email = "reset-tokens@example.com";
        await SeedUserAsync(email);

        var firstRequest = await _client.PostAsJsonAsync("/api/v1/auth/forgot-password", new { email });
        Assert.Equal(HttpStatusCode.OK, firstRequest.StatusCode);
        var firstToken = await GetActiveResetTokenAsync(email);

        var secondRequest = await _client.PostAsJsonAsync("/api/v1/auth/forgot-password", new { email });
        Assert.Equal(HttpStatusCode.OK, secondRequest.StatusCode);
        var secondToken = await GetActiveResetTokenAsync(email);

        Assert.NotEqual(firstToken.Token, secondToken.Token);

        using var scope = _factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var tokens = await context.PasswordResetTokens
            .Where(t => t.UserId == firstToken.UserId)
            .ToListAsync();

        Assert.Equal(2, tokens.Count);
        Assert.Single(tokens, t => t.UsedAt == null);
        Assert.NotNull(tokens.Single(t => t.Token == TokenHasher.Hash(firstToken.Token)).UsedAt);
    }

    [Fact]
    public async Task ResetPassword_WithValidToken_ChangesPasswordAndSendsConfirmation()
    {
        const string email = "reset-valid@example.com";
        const string oldPassword = "OldPassword123!";
        const string newPassword = "NewPassword123!";
        await SeedUserAsync(email, oldPassword);
        await SeedSettingAsync("business_name", "Joyeria Prueba");
        await SeedSettingAsync("logo_url", "/uploads/logo/test.png");

        var emails = _factory.Services.GetRequiredService<TestEmailStore>();

        var request = await _client.PostAsJsonAsync("/api/v1/auth/forgot-password", new { email });
        Assert.Equal(HttpStatusCode.OK, request.StatusCode);

        var (_, token) = await GetActiveResetTokenAsync(email);

        Assert.Contains(emails.Messages, m =>
            m.To == email &&
            m.Subject.Contains("Recupera") &&
            m.Body.Contains("<!DOCTYPE html>") &&
            m.Body.Contains("Joyeria Prueba") &&
            m.Body.Contains("src=\"http://localhost/uploads/logo/test.png\"") &&
            m.Body.Contains(token));

        var reset = await _client.PostAsJsonAsync("/api/v1/auth/reset-password", new
        {
            token,
            newPassword
        });
        Assert.Equal(HttpStatusCode.OK, reset.StatusCode);

        Assert.Contains(emails.Messages, m =>
            m.To == email &&
            m.Subject.Contains("actualizada") &&
            m.Body.Contains("<!DOCTYPE html>") &&
            m.Body.Contains("Joyeria Prueba") &&
            m.Body.Contains("src=\"http://localhost/uploads/logo/test.png\""));

        var oldLogin = await _client.PostAsJsonAsync("/api/v1/auth/login", new { email, password = oldPassword });
        Assert.Equal(HttpStatusCode.Unauthorized, oldLogin.StatusCode);

        var newLogin = await _client.PostAsJsonAsync("/api/v1/auth/login", new { email, password = newPassword });
        Assert.Equal(HttpStatusCode.OK, newLogin.StatusCode);

        var reuse = await _client.PostAsJsonAsync("/api/v1/auth/reset-password", new
        {
            token,
            newPassword = "AnotherPassword123!"
        });
        Assert.Equal(HttpStatusCode.BadRequest, reuse.StatusCode);
    }

    [Fact]
    public async Task Login_WithInactiveUser_ReturnsUnauthorized()
    {
        const string email = "inactive-login@example.com";
        await SeedUserAsync(email, "Admin123!");

        using (var scope = _factory.Services.CreateScope())
        {
            var context = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var user = await context.Users.AsTracking().SingleAsync(u => u.Email == email);
            user.UpdateDetails(user.FirstName, user.LastName, user.Phone, false);
            await context.SaveChangesAsync();
        }

        var response = await _client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest
        {
            Email = email,
            Password = "Admin123!"
        });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task RefreshToken_AfterUserDeactivated_ReturnsUnauthorized()
    {
        const string email = "inactive-refresh@example.com";
        await SeedUserAsync(email, "Admin123!");

        var loginResponse = await _client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest
        {
            Email = email,
            Password = "Admin123!"
        });
        Assert.Equal(HttpStatusCode.OK, loginResponse.StatusCode);
        var login = await loginResponse.Content.ReadFromJsonAsync<LoginResponse>();
        Assert.NotNull(login);

        using (var scope = _factory.Services.CreateScope())
        {
            var context = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var user = await context.Users.AsTracking().SingleAsync(u => u.Email == email);
            user.UpdateDetails(user.FirstName, user.LastName, user.Phone, false);
            await context.SaveChangesAsync();
        }

        var refresh = await _client.PostAsJsonAsync("/api/v1/auth/refresh-token", new RefreshTokenRequest
        {
            RefreshToken = login!.RefreshToken
        });

        Assert.Equal(HttpStatusCode.Unauthorized, refresh.StatusCode);
    }

    [Fact]
    public async Task ChangeEmailRequest_DoesNotExposeToken_AndStoresOnlyHash()
    {
        const string email = "email-change@example.com";
        const string newEmail = "email-change-new@example.com";
        await SeedUserAsync(email, "Admin123!");

        var loginResponse = await _client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest
        {
            Email = email,
            Password = "Admin123!"
        });
        var login = await loginResponse.Content.ReadFromJsonAsync<LoginResponse>();
        Assert.NotNull(login);

        _client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", login!.AccessToken);

        var response = await _client.PostAsJsonAsync("/api/v1/account/change-email/request", new
        {
            newEmail
        });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var rawBody = await response.Content.ReadAsStringAsync();
        Assert.DoesNotContain("confirmationUrl", rawBody);
        Assert.DoesNotContain("token", rawBody);

        var emails = _factory.Services.GetRequiredService<TestEmailStore>();
        var message = emails.Messages.Last(m => m.To == newEmail);
        var match = Regex.Match(WebUtility.HtmlDecode(message.Body), @"confirm-email\?token=([A-Za-z0-9_\-]+)");
        Assert.True(match.Success);
        var rawToken = match.Groups[1].Value;

        using var scope = _factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var request = await context.EmailChangeRequests
            .IgnoreQueryFilters()
            .SingleAsync(r => r.NewEmail == newEmail);
        Assert.NotEqual(rawToken, request.Token);
        Assert.Equal(TokenHasher.Hash(rawToken), request.Token);
        Assert.Null(request.ConfirmedAt);
    }

    private async Task<(Guid UserId, string Token)> GetActiveResetTokenAsync(string email)
    {
        using var scope = _factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await context.Users.SingleAsync(u => u.Email == email);
        var token = await context.PasswordResetTokens
            .Where(t => t.UserId == user.Id && t.UsedAt == null)
            .OrderByDescending(t => t.CreatedAt)
            .FirstAsync();

        // En BD solo se almacena el hash SHA-256; el token en claro viaja únicamente en el correo.
        var emails = _factory.Services.GetRequiredService<TestEmailStore>();
        var message = emails.Messages
            .Last(m => m.To == email && m.Body.Contains("reset-password?token="));
        var match = Regex.Match(WebUtility.HtmlDecode(message.Body), @"reset-password\?token=([A-Za-z0-9_\-]+)");
        Assert.True(match.Success, "El correo de recuperación debe contener el token.");

        var rawToken = match.Groups[1].Value;
        Assert.Equal(token.Token, TokenHasher.Hash(rawToken));
        return (user.Id, rawToken);
    }
}
