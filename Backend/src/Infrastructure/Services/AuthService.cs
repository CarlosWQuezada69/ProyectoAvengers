using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Domain;
using ProyectoAvengers.Domain.Entities;
using ProyectoAvengers.Infrastructure.Persistence;
using ProyectoAvengers.Shared.DTOs.Account;
using ProyectoAvengers.Shared.DTOs.Auth;

namespace ProyectoAvengers.Infrastructure.Services;

public class AuthService : IAuthService
{
    // Hash ficticio para igualar tiempos cuando el correo no existe (evita enumeración por latencia).
    private static readonly string DummyPasswordHash =
        BCrypt.Net.BCrypt.HashPassword("dummy-timing-equalization-password");

    private readonly AppDbContext _context;
    private readonly ITokenService _tokenService;
    private readonly IEmailSender _emailSender;
    private readonly IConfiguration _configuration;
    private readonly IHostEnvironment _environment;
    private readonly IHttpContextAccessor _httpContextAccessor;

    public AuthService(AppDbContext context, ITokenService tokenService, IEmailSender emailSender,
        IConfiguration configuration, IHostEnvironment environment, IHttpContextAccessor httpContextAccessor)
    {
        _context = context;
        _tokenService = tokenService;
        _emailSender = emailSender;
        _configuration = configuration;
        _environment = environment;
        _httpContextAccessor = httpContextAccessor;
    }

    private string? UserAgent
    {
        get
        {
            var ua = _httpContextAccessor.HttpContext?.Request.Headers.UserAgent.ToString();
            if (string.IsNullOrWhiteSpace(ua)) return null;
            return ua.Length > 300 ? ua[..300] : ua;
        }
    }

    public async Task<(LoginResponse? response, int? statusCode, string? title, string? detail)> LoginAsync(
        LoginRequest request, string? ipAddress, CancellationToken ct = default)
    {
        var normalizedEmail = request.Email.Trim().ToLowerInvariant();

        var user = await _context.Users
            .IgnoreQueryFilters()
            .AsTracking()
            .FirstOrDefaultAsync(u => u.Email == normalizedEmail, ct);

        // Se verifica siempre un hash (real o ficticio) para no filtrar por tiempo si la cuenta existe.
        var passwordMatches = BCrypt.Net.BCrypt.Verify(
            request.Password,
            user?.PasswordHash ?? DummyPasswordHash);

        const string genericTitle = "Credenciales inválidas";
        const string genericDetail = "El correo o la contraseña no son correctos.";

        if (user == null || user.DeletedAt != null || !user.IsActive)
        {
            AddAuthAudit(user?.Id, "LOGIN_FAILED", ipAddress, "account_unavailable");
            await _context.SaveChangesAsync(ct);
            return (null, 401, genericTitle, genericDetail);
        }

        var isLocked = user.LockedUntilUtc.HasValue && user.LockedUntilUtc > DateTime.UtcNow;
        if (!passwordMatches || isLocked)
        {
            if (!isLocked)
            {
                user.RecordFailedLogin();
                AddAuthAudit(user.Id, "LOGIN_FAILED", ipAddress, "invalid_credentials");
                await _context.SaveChangesAsync(ct);
            }
            else
            {
                AddAuthAudit(user.Id, "LOGIN_FAILED", ipAddress, "account_locked");
                await _context.SaveChangesAsync(ct);
            }
            return (null, 401, genericTitle, genericDetail);
        }

        user.ResetFailedLogins();
        user.RecordLogin();

        var roles = await GetRolesAsync(user.Id, ct);
        var permissions = await GetPermissionsAsync(user.Id, ct);

        var (accessToken, expiresIn) = _tokenService.GenerateAccessToken(user, roles, permissions);
        var rawRefreshToken = _tokenService.GenerateRefreshToken();
        _context.RefreshTokens.Add(new RefreshToken(
            user.Id, TokenHasher.Hash(rawRefreshToken), DateTime.UtcNow.AddDays(7), ipAddress, UserAgent));

        AddAuthAudit(user.Id, "LOGIN_SUCCESS", ipAddress, null);
        await _context.SaveChangesAsync(ct);

        return (new LoginResponse
        {
            AccessToken = accessToken,
            RefreshToken = rawRefreshToken,
            ExpiresIn = expiresIn,
            User = new UserInfo
            {
                Id = user.Id,
                FirstName = user.FirstName,
                LastName = user.LastName,
                Email = user.Email,
                ProfileImageUrl = user.ProfileImageUrl,
                Roles = roles,
                Permissions = permissions
            }
        }, null, null, null);
    }

    public async Task<(RefreshTokenResponse? response, int? statusCode, string? title, string? detail)> RefreshTokenAsync(
        string refreshToken, string? ipAddress, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(refreshToken))
            return (null, 401, "Token inválido", "El refresh token no es válido.");

        var tokenHash = TokenHasher.Hash(refreshToken);

        var storedToken = await _context.RefreshTokens
            .IgnoreQueryFilters()
            .AsTracking()
            .Include(rt => rt.User)
            .FirstOrDefaultAsync(rt => rt.Token == tokenHash, ct);

        if (storedToken == null)
            return (null, 401, "Token inválido", "El refresh token no es válido.");

        var user = storedToken.User;

        if (user == null || user.DeletedAt != null || !user.IsActive)
        {
            await RevokeAllTokensAsync(storedToken.UserId, "account_inactive", ct);
            AddAuthAudit(storedToken.UserId, "REFRESH_DENIED", ipAddress, "account_inactive");
            await _context.SaveChangesAsync(ct);
            return (null, 401, "Sesión no válida", "La sesión ya no es válida.");
        }

        if (storedToken.RevokedAt != null)
        {
            // Reutilización de un refresh token ya rotado: se revoca toda la familia.
            var activeTokens = await _context.RefreshTokens
                .AsTracking()
                .Where(rt => rt.UserId == storedToken.UserId && rt.RevokedAt == null)
                .ToListAsync(ct);

            foreach (var token in activeTokens)
                token.Revoke("refresh_token_reuse");

            AddAuthAudit(user.Id, "REFRESH_REUSE_DETECTED", ipAddress, null);
            await _context.SaveChangesAsync(ct);

            return (null, 401, "Posible robo de token",
                "El refresh token ya fue usado. Todos los tokens fueron revocados por seguridad.");
        }

        if (storedToken.ExpiresAt < DateTime.UtcNow)
        {
            storedToken.Revoke("expired");
            await _context.SaveChangesAsync(ct);
            return (null, 401, "Token expirado", "El refresh token ha expirado.");
        }

        storedToken.MarkUsed();
        storedToken.Revoke("rotated");

        var roles = await GetRolesAsync(user.Id, ct);
        var permissions = await GetPermissionsAsync(user.Id, ct);

        var (accessToken, expiresIn) = _tokenService.GenerateAccessToken(user, roles, permissions);
        var rawNewRefreshToken = _tokenService.GenerateRefreshToken();
        _context.RefreshTokens.Add(new RefreshToken(
            user.Id, TokenHasher.Hash(rawNewRefreshToken), DateTime.UtcNow.AddDays(7), ipAddress, UserAgent));

        await _context.SaveChangesAsync(ct);

        return (new RefreshTokenResponse
        {
            AccessToken = accessToken,
            RefreshToken = rawNewRefreshToken,
            ExpiresIn = expiresIn
        }, null, null, null);
    }

    public async Task LogoutAsync(string refreshToken, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(refreshToken))
            return;

        var tokenHash = TokenHasher.Hash(refreshToken);
        var storedToken = await _context.RefreshTokens
            .AsTracking()
            .FirstOrDefaultAsync(rt => rt.Token == tokenHash, ct);

        if (storedToken != null && storedToken.RevokedAt == null)
        {
            storedToken.Revoke("logout");
            AddAuthAudit(storedToken.UserId, "LOGOUT", null, null);
            await _context.SaveChangesAsync(ct);
        }
    }

    public async Task LogoutAllAsync(Guid? userId, CancellationToken ct = default)
    {
        if (userId == null) return;

        var user = await _context.Users
            .IgnoreQueryFilters()
            .AsTracking()
            .FirstOrDefaultAsync(u => u.Id == userId.Value, ct);
        if (user == null) return;

        var activeTokens = await _context.RefreshTokens
            .AsTracking()
            .Where(rt => rt.UserId == user.Id && rt.RevokedAt == null)
            .ToListAsync(ct);

        foreach (var token in activeTokens)
            token.Revoke("logout_all");

        user.UpdateSecurityStamp();
        AddAuthAudit(user.Id, "LOGOUT_ALL", null, null);
        await _context.SaveChangesAsync(ct);
    }

    public async Task<(bool success, string? message, string? resetUrl)> ForgotPasswordAsync(
        string email, string? frontendUrl, string? apiBaseUrl = null, CancellationToken ct = default)
    {
        var normalizedEmail = email.Trim().ToLowerInvariant();

        var user = await _context.Users
            .AsTracking()
            .FirstOrDefaultAsync(u => u.Email == normalizedEmail && u.DeletedAt == null && u.IsActive, ct);

        if (user == null)
            return (true, null, null);

        // Un solo enlace vigente por cuenta: al pedir uno nuevo se invalidan los anteriores.
        var previousTokens = await _context.PasswordResetTokens
            .AsTracking()
            .Where(t => t.UserId == user.Id && t.UsedAt == null)
            .ToListAsync(ct);

        foreach (var previousToken in previousTokens)
            previousToken.MarkAsUsed();

        var token = TokenHasher.GenerateToken(64);
        var tokenHash = TokenHasher.Hash(token);

        _context.PasswordResetTokens.Add(new PasswordResetToken(
            user.Id, tokenHash, DateTime.UtcNow.AddHours(1)));
        await _context.SaveChangesAsync(ct);

        var frontend = (frontendUrl ?? _configuration["App:FrontendUrl"] ?? "http://localhost:4200").TrimEnd('/');
        var resetUrl = $"{frontend}/auth/reset-password?token={token}";
        var (businessName, logoUrl) = await SiteBranding.LoadAsync(_context, ct);
        var publicLogoUrl = SiteBranding.ResolvePublicUrl(logoUrl, apiBaseUrl, _configuration["App:ApiUrl"]);

        await _emailSender.SendAsync(
            user.Email,
            $"Recupera tu contraseña — {businessName}",
            EmailTemplates.PasswordReset(user.FirstName, resetUrl, businessName, publicLogoUrl));

        // Solo se expone el enlace en Development y con bandera explícita.
        var expose = _environment.IsDevelopment() &&
                      _configuration.GetValue("Security:ExposeDevelopmentLinks", false);
        return (true, null, expose ? resetUrl : null);
    }

    public async Task<(bool success, string? message, int? statusCode)> ResetPasswordAsync(
        string token, string newPassword, string? apiBaseUrl = null, CancellationToken ct = default)
    {
        var tokenHash = TokenHasher.Hash(token);

        var resetToken = await _context.PasswordResetTokens
            .AsTracking()
            .Include(t => t.User)
            .FirstOrDefaultAsync(t => t.Token == tokenHash && t.UsedAt == null, ct);

        if (resetToken == null || resetToken.ExpiresAt < DateTime.UtcNow)
            return (false, "El token de recuperación no es válido o ha expirado.", 400);

        if (resetToken.User == null || resetToken.User.DeletedAt != null || !resetToken.User.IsActive)
            return (false, "El token de recuperación no es válido o ha expirado.", 400);

        resetToken.MarkAsUsed();
        resetToken.User.ChangePassword(BCrypt.Net.BCrypt.HashPassword(newPassword));
        resetToken.User.ResetFailedLogins();

        // Invalida todas las sesiones activas tras restablecer la contraseña.
        await RevokeAllTokensAsync(resetToken.UserId, "password_reset", ct);
        AddAuthAudit(resetToken.UserId, "PASSWORD_RESET", null, null);

        await _context.SaveChangesAsync(ct);

        var (businessName, logoUrl) = await SiteBranding.LoadAsync(_context, ct);
        var publicLogoUrl = SiteBranding.ResolvePublicUrl(logoUrl, apiBaseUrl, _configuration["App:ApiUrl"]);
        var frontend = (_configuration["App:FrontendUrl"] ?? "http://localhost:4200").TrimEnd('/');

        await _emailSender.SendAsync(
            resetToken.User.Email,
            $"Tu contraseña fue actualizada — {businessName}",
            EmailTemplates.PasswordChanged(
                resetToken.User.FirstName,
                DateTime.UtcNow,
                businessName,
                $"{frontend}/auth/login",
                publicLogoUrl));

        return (true, null, null);
    }

    public async Task<LoginResponse?> GetMeAsync(Guid? userId, CancellationToken ct = default)
    {
        if (userId == null) return null;

        var user = await _context.Users
            .IgnoreQueryFilters()
            .FirstOrDefaultAsync(u => u.Id == userId && u.DeletedAt == null && u.IsActive, ct);

        if (user == null) return null;

        var roles = await GetRolesAsync(user.Id, ct);
        var permissions = await GetPermissionsAsync(user.Id, ct);

        return new LoginResponse
        {
            AccessToken = string.Empty,
            RefreshToken = string.Empty,
            ExpiresIn = 0,
            User = new UserInfo
            {
                Id = user.Id,
                FirstName = user.FirstName,
                LastName = user.LastName,
                Email = user.Email,
                ProfileImageUrl = user.ProfileImageUrl,
                Roles = roles,
                Permissions = permissions
            }
        };
    }

    private async Task RevokeAllTokensAsync(Guid userId, string reason, CancellationToken ct)
    {
        var tokens = await _context.RefreshTokens
            .AsTracking()
            .Where(rt => rt.UserId == userId && rt.RevokedAt == null)
            .ToListAsync(ct);

        foreach (var token in tokens)
            token.Revoke(reason);
    }

    private void AddAuthAudit(Guid? userId, string action, string? ipAddress, string? reason)
    {
        var changes = reason == null ? null : JsonSerializer.Serialize(new { reason });
        _context.AuditLogs.Add(new AuditLog(userId, action, "Auth", userId, changes, ipAddress));
    }

    private Task<List<string>> GetRolesAsync(Guid userId, CancellationToken ct)
        => _context.UserRoles
            .Where(ur => ur.UserId == userId)
            .Select(ur => ur.Role.Name)
            .ToListAsync(ct);

    private Task<List<string>> GetPermissionsAsync(Guid userId, CancellationToken ct)
        => _context.UserRoles
            .Where(ur => ur.UserId == userId)
            .SelectMany(ur => ur.Role.RolePermissions)
            .Select(rp => rp.Permission.Code)
            .Distinct()
            .ToListAsync(ct);
}
