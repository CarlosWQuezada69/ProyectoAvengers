using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Domain.Entities;
using ProyectoAvengers.Infrastructure.Persistence;
using ProyectoAvengers.Infrastructure.Validation;
using ProyectoAvengers.Shared.DTOs.Account;

namespace ProyectoAvengers.Infrastructure.Services;

public class AccountService : IAccountService
{
    private readonly AppDbContext _context;
    private readonly IEmailSender _emailSender;
    private readonly IFileStorage _fileStorage;
    private readonly IConfiguration _configuration;
    private readonly IHostEnvironment _environment;

    public AccountService(AppDbContext context, IEmailSender emailSender, IFileStorage fileStorage,
        IConfiguration configuration, IHostEnvironment environment)
    {
        _context = context;
        _emailSender = emailSender;
        _fileStorage = fileStorage;
        _configuration = configuration;
        _environment = environment;
    }

    public async Task<ProfileResponse?> GetProfileAsync(Guid? userId, CancellationToken ct = default)
    {
        if (userId == null) return null;

        var user = await _context.Users
            .IgnoreQueryFilters()
            .FirstOrDefaultAsync(u => u.Id == userId && u.DeletedAt == null && u.IsActive, ct);
        if (user == null) return null;

        return BuildProfile(user, await GetRoleNamesAsync(user.Id, ct));
    }

    public async Task<ProfileResponse?> UpdateProfileAsync(Guid? userId, UpdateProfileRequest request, CancellationToken ct = default)
    {
        if (userId == null) return null;

        var user = await _context.Users
            .IgnoreQueryFilters()
            .AsTracking()
            .FirstOrDefaultAsync(u => u.Id == userId && u.DeletedAt == null && u.IsActive, ct);
        if (user == null) return null;

        user.UpdateDetails(request.FirstName.Trim(), request.LastName.Trim(),
            string.IsNullOrWhiteSpace(request.Phone) ? null : request.Phone.Trim(), user.IsActive);

        await _context.SaveChangesAsync(ct);

        return BuildProfile(user, await GetRoleNamesAsync(user.Id, ct));
    }

    public async Task<ProfileResponse?> UploadProfileImageAsync(Guid? userId, Stream fileStream, string fileName,
        string contentType, CancellationToken ct = default)
    {
        if (userId == null) return null;

        var user = await _context.Users
            .IgnoreQueryFilters()
            .AsTracking()
            .FirstOrDefaultAsync(u => u.Id == userId && u.DeletedAt == null && u.IsActive, ct);
        if (user == null) return null;

        if (fileStream.Length == 0)
            throw new InvalidOperationException("El archivo está vacío.");

        var validated = await ImageFileValidator.ValidateAsync(
            fileStream, contentType, fileStream.Length, ct: ct);
        await using var validatedStream = new MemoryStream(validated.Bytes);
        var url = await _fileStorage.SaveAsync(
            validatedStream, $"avatar.{validated.Extension}", "avatars", ct);

        var previousUrl = user.ProfileImageUrl;
        user.UpdateProfileImage(url);
        await _context.SaveChangesAsync(ct);

        if (!string.IsNullOrWhiteSpace(previousUrl) &&
            !string.Equals(previousUrl, url, StringComparison.Ordinal))
        {
            await _fileStorage.DeleteAsync(previousUrl, ct);
        }

        return BuildProfile(user, await GetRoleNamesAsync(user.Id, ct));
    }

    public async Task<ProfileResponse?> RemoveProfileImageAsync(Guid? userId, CancellationToken ct = default)
    {
        if (userId == null) return null;

        var user = await _context.Users
            .IgnoreQueryFilters()
            .AsTracking()
            .FirstOrDefaultAsync(u => u.Id == userId && u.DeletedAt == null && u.IsActive, ct);
        if (user == null) return null;

        var previousUrl = user.ProfileImageUrl;
        if (!string.IsNullOrWhiteSpace(previousUrl))
        {
            user.UpdateProfileImage(null);
            await _context.SaveChangesAsync(ct);
            await _fileStorage.DeleteAsync(previousUrl, ct);
        }

        return BuildProfile(user, await GetRoleNamesAsync(user.Id, ct));
    }

    public async Task<(bool success, string? message, int? statusCode)> ChangePasswordAsync(
        Guid? userId, ChangePasswordRequest request, CancellationToken ct = default)
    {
        if (userId == null) return (false, null, 401);

        var user = await _context.Users
            .IgnoreQueryFilters()
            .AsTracking()
            .FirstOrDefaultAsync(u => u.Id == userId && u.DeletedAt == null && u.IsActive, ct);
        if (user == null) return (false, null, 404);

        if (!BCrypt.Net.BCrypt.Verify(request.CurrentPassword, user.PasswordHash))
            return (false, "La contraseña actual no coincide. Verifícala e inténtalo de nuevo.", 400);

        if (request.CurrentPassword == request.NewPassword)
            return (false, "La nueva contraseña debe ser diferente a la actual.", 400);

        user.ChangePassword(BCrypt.Net.BCrypt.HashPassword(request.NewPassword));

        await RevokeAllTokensAsync(user.Id, "password_changed", ct);
        _context.AuditLogs.Add(new AuditLog(user.Id, "PASSWORD_CHANGED", "Auth", user.Id,
            JsonSerializer.Serialize(new { reason = "password_changed" }), null));

        await _context.SaveChangesAsync(ct);

        return (true, null, null);
    }

    public async Task<(bool success, string? message, string? confirmationUrl, int? statusCode)> ChangeEmailRequestAsync(
        Guid? userId, ChangeEmailRequest request, string? apiBaseUrl = null, CancellationToken ct = default)
    {
        if (userId == null) return (false, null, null, 401);

        var user = await _context.Users
            .IgnoreQueryFilters()
            .AsTracking()
            .FirstOrDefaultAsync(u => u.Id == userId && u.DeletedAt == null && u.IsActive, ct);
        if (user == null) return (false, null, null, 404);

        var newEmail = request.NewEmail.Trim().ToLowerInvariant();

        if (string.Equals(user.Email, newEmail, StringComparison.OrdinalIgnoreCase))
            return (false, "El nuevo correo debe ser diferente al correo actual.", null, 400);

        if (await _context.Users.IgnoreQueryFilters()
                .AnyAsync(u => u.Id != user.Id && u.Email.ToLower() == newEmail, ct))
            return (false, "El correo electrónico ya está registrado por otro usuario.", null, 409);

        // Solo puede existir una solicitud pendiente por usuario.
        var previousRequests = await _context.EmailChangeRequests
            .AsTracking()
            .Where(r => r.UserId == user.Id && r.ConfirmedAt == null && r.InvalidatedAt == null)
            .ToListAsync(ct);
        foreach (var previous in previousRequests)
            previous.Invalidate();

        var token = TokenHasher.GenerateToken(64);
        var tokenHash = TokenHasher.Hash(token);

        _context.EmailChangeRequests.Add(new EmailChangeRequest(
            user.Id, newEmail, tokenHash, DateTime.UtcNow.AddHours(1)));

        await _context.SaveChangesAsync(ct);

        var (businessName, logoUrl) = await SiteBranding.LoadAsync(_context, ct);
        var publicLogoUrl = SiteBranding.ResolvePublicUrl(logoUrl, apiBaseUrl, _configuration["App:ApiUrl"]);
        var frontend = (_configuration["App:FrontendUrl"] ?? "http://localhost:4200").TrimEnd('/');
        var emailConfirmationUrl = $"{frontend}/auth/confirm-email?token={token}";

        await _emailSender.SendAsync(
            newEmail,
            $"Confirma tu nuevo correo — {businessName}",
            EmailTemplates.EmailChangeConfirmation(user.FirstName, emailConfirmationUrl, businessName, publicLogoUrl));

        // Solo en Development con bandera explícita se devuelve el enlace (nunca el token en producción).
        var expose = _environment.IsDevelopment() &&
                      _configuration.GetValue("Security:ExposeDevelopmentLinks", false);
        return (true, null, expose ? emailConfirmationUrl : null, null);
    }

    public async Task<(bool success, string? message, int? statusCode)> ChangeEmailConfirmAsync(
        string token, Guid? userId, CancellationToken ct = default)
    {
        if (userId == null)
            return (false, "Debes iniciar sesión para confirmar el cambio de correo.", 401);

        if (string.IsNullOrWhiteSpace(token))
            return (false, "El token de confirmación no es válido o ha expirado.", 400);

        var tokenHash = TokenHasher.Hash(token);

        var changeRequest = await _context.EmailChangeRequests
            .AsTracking()
            .Include(r => r.User)
            .FirstOrDefaultAsync(r => r.Token == tokenHash && r.ConfirmedAt == null && r.InvalidatedAt == null, ct);

        if (changeRequest == null || changeRequest.ExpiresAt < DateTime.UtcNow)
            return (false, "El token de confirmación no es válido o ha expirado.", 400);

        if (changeRequest.UserId != userId.Value)
            return (false, "El token de confirmación no corresponde a tu cuenta.", 403);

        var user = changeRequest.User;
        if (user == null || user.DeletedAt != null || !user.IsActive)
            return (false, "El token de confirmación no es válido o ha expirado.", 400);

        var newEmail = changeRequest.NewEmail.Trim().ToLowerInvariant();

        if (string.Equals(user.Email, newEmail, StringComparison.OrdinalIgnoreCase))
        {
            changeRequest.Invalidate();
            await _context.SaveChangesAsync(ct);
            return (false, "El nuevo correo debe ser diferente al correo actual.", 400);
        }

        if (await _context.Users.IgnoreQueryFilters()
                .AnyAsync(u => u.Id != user.Id && u.Email.ToLower() == newEmail, ct))
        {
            changeRequest.Invalidate();
            await _context.SaveChangesAsync(ct);
            return (false, "El correo electrónico ya está registrado por otro usuario.", 409);
        }

        var otherRequests = await _context.EmailChangeRequests
            .AsTracking()
            .Where(r => r.UserId == user.Id && r.Id != changeRequest.Id &&
                        r.ConfirmedAt == null && r.InvalidatedAt == null)
            .ToListAsync(ct);
        foreach (var other in otherRequests)
            other.Invalidate();

        changeRequest.Confirm();
        user.ChangeEmail(newEmail);

        await RevokeAllTokensAsync(user.Id, "email_changed", ct);
        _context.AuditLogs.Add(new AuditLog(user.Id, "EMAIL_CHANGED", "Auth", user.Id,
            JsonSerializer.Serialize(new { reason = "email_changed" }), null));

        await _context.SaveChangesAsync(ct);

        return (true, null, null);
    }

    private async Task RevokeAllTokensAsync(Guid userId, string reason, CancellationToken ct)
    {
        var activeTokens = await _context.RefreshTokens
            .AsTracking()
            .Where(rt => rt.UserId == userId && rt.RevokedAt == null)
            .ToListAsync(ct);
        foreach (var token in activeTokens)
            token.Revoke(reason);
    }

    private async Task<List<string>> GetRoleNamesAsync(Guid userId, CancellationToken ct)
        => await _context.UserRoles
            .Where(ur => ur.UserId == userId)
            .Select(ur => ur.Role.Name)
            .ToListAsync(ct);

    private static ProfileResponse BuildProfile(User user, List<string> roles) => new()
    {
        Id = user.Id,
        FirstName = user.FirstName,
        LastName = user.LastName,
        Email = user.Email,
        Phone = user.Phone,
        ProfileImageUrl = user.ProfileImageUrl,
        EmailConfirmed = user.EmailConfirmed,
        Roles = roles,
        CreatedAt = user.CreatedAt,
        LastLoginAt = user.LastLoginAt
    };
}
