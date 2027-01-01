using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Domain.Entities;
using ProyectoAvengers.Domain.Exceptions;
using ProyectoAvengers.Infrastructure.Persistence;
using ProyectoAvengers.Infrastructure.Validation;
using ProyectoAvengers.Shared.DTOs;
using ProyectoAvengers.Shared.DTOs.Admin;

namespace ProyectoAvengers.Infrastructure.Services;

public class SettingsService : ISettingsService
{
    private static readonly string[] BrandCopyKeys =
    [
        "copyright_text", "seo_title", "seo_description", "seo_keywords"
    ];

    private static readonly HashSet<string> AllowedKeys = new(StringComparer.OrdinalIgnoreCase)
    {
        "logo_url", "business_name", "copyright_text", "rnc", "address",
        "contact_email", "contact_phone", "contact_whatsapp", "social_links",
        "contact_emails", "contact_phones", "seo_title", "seo_description", "seo_keywords",
        "seo_image", "product_trust_badges"
    };

    private static readonly HashSet<string> JsonListKeys = new(StringComparer.OrdinalIgnoreCase)
    {
        "social_links", "contact_emails", "contact_phones", "product_trust_badges"
    };

    private static readonly HashSet<string> TrustBadgeKeys = new(StringComparer.OrdinalIgnoreCase)
    {
        "shipping", "limited", "materials"
    };

    private static readonly Regex EmailRegex = new(@"^[^@\s]+@[^@\s]+\.[^@\s]+$", RegexOptions.Compiled);

    private readonly AppDbContext _context;
    private readonly IFileStorage _fileStorage;

    public SettingsService(AppDbContext context, IFileStorage fileStorage)
    {
        _context = context;
        _fileStorage = fileStorage;
    }

    public async Task<List<SiteSettingDto>> GetSettingsAsync(CancellationToken ct = default)
    {
        var settings = await _context.SiteSettings
            .AsNoTracking()
            .OrderBy(s => s.Key)
            .ToListAsync(ct);

        return settings.Select(s => new SiteSettingDto
        {
            Key = s.Key,
            Value = s.Value,
            UpdatedAt = s.UpdatedAt
        }).ToList();
    }

    public async Task<SiteSettingDto> UpdateSettingAsync(string key, UpdateSiteSettingRequest request,
        Guid? userId, CancellationToken ct = default)
    {
        var normalizedKey = (key ?? string.Empty).Trim().ToLowerInvariant();
        if (!AllowedKeys.Contains(normalizedKey))
            throw new BusinessRuleException("Clave de configuración no permitida.", 400);

        var value = ValidateAndNormalizeValue(normalizedKey, request.Value);

        var setting = await _context.SiteSettings
            .AsTracking()
            .FirstOrDefaultAsync(s => s.Key == normalizedKey, ct);

        var previousValue = setting?.Value;

        if (setting == null)
        {
            setting = new SiteSetting(normalizedKey, value, userId);
            _context.SiteSettings.Add(setting);
        }
        else
        {
            setting.UpdateValue(value, userId);
        }

        if (string.Equals(normalizedKey, "business_name", StringComparison.OrdinalIgnoreCase))
            await PropagateBusinessNameAsync(previousValue, value, userId, ct);

        await _context.SaveChangesAsync(ct);

        return new SiteSettingDto
        {
            Key = setting.Key,
            Value = setting.Value,
            UpdatedAt = setting.UpdatedAt
        };
    }

    private static string? ValidateAndNormalizeValue(string key, string? rawValue)
    {
        var value = rawValue?.Trim();
        if (value is { Length: > 20000 })
            throw new BusinessRuleException("El valor de configuración es demasiado largo.", 400);

        var maxLength = key switch
        {
            "business_name" => 150,
            "copyright_text" => 500,
            "rnc" => 50,
            "address" => 500,
            "contact_email" => 255,
            "contact_phone" or "contact_whatsapp" => 50,
            "seo_title" => 200,
            "seo_description" => 1000,
            "seo_keywords" => 500,
            "seo_image" => 500,
            _ => 5000
        };

        if (value != null && value.Length > maxLength)
            throw new BusinessRuleException($"El valor de '{key}' supera el máximo de {maxLength} caracteres.", 400);

        if (key == "business_name" && string.IsNullOrWhiteSpace(value))
            throw new BusinessRuleException("El nombre del negocio es obligatorio.", 400);

        if (key == "contact_email" && !string.IsNullOrWhiteSpace(value) && !EmailRegex.IsMatch(value))
            throw new BusinessRuleException("El correo de contacto no es válido.", 400);

        if ((key == "logo_url" || key == "seo_image") && !string.IsNullOrWhiteSpace(value) && !IsSafeLogoUrl(value))
            throw new BusinessRuleException("La URL de la imagen no es válida.", 400);

        if (JsonListKeys.Contains(key) && !string.IsNullOrWhiteSpace(value))
        {
            try
            {
                using var doc = JsonDocument.Parse(value);
                if (doc.RootElement.ValueKind != JsonValueKind.Array)
                    throw new BusinessRuleException($"'{key}' debe ser una lista JSON.", 400);
                if (key == "social_links")
                {
                    foreach (var item in doc.RootElement.EnumerateArray())
                    {
                        if (item.ValueKind == JsonValueKind.Object &&
                            item.TryGetProperty("url", out var urlElement) &&
                            urlElement.ValueKind == JsonValueKind.String &&
                            !IsSafeLink(urlElement.GetString()))
                            throw new BusinessRuleException("Una URL de red social no es válida.", 400);
                    }
                }

                if (key == "product_trust_badges")
                {
                    foreach (var item in doc.RootElement.EnumerateArray())
                    {
                        if (item.ValueKind != JsonValueKind.Object ||
                            !item.TryGetProperty("key", out var keyElement) ||
                            keyElement.ValueKind != JsonValueKind.String ||
                            !TrustBadgeKeys.Contains(keyElement.GetString() ?? string.Empty))
                        {
                            throw new BusinessRuleException("Uno de los sellos de confianza no es válido.", 400);
                        }

                        if (item.TryGetProperty("icon", out var iconElement) &&
                            iconElement.ValueKind == JsonValueKind.String)
                        {
                            var iconValue = (iconElement.GetString() ?? string.Empty).Trim();
                            if (iconValue.Length > 500)
                            {
                                throw new BusinessRuleException("El icono de un sello de confianza supera el máximo de 500 caracteres.", 400);
                            }

                            if ((iconValue.StartsWith('/') || iconValue.Contains("://", StringComparison.Ordinal)) &&
                                !IsSafeLogoUrl(iconValue))
                            {
                                throw new BusinessRuleException("La imagen del sello de confianza no es válida.", 400);
                            }
                        }

                        if (item.TryGetProperty("title", out var titleElement) &&
                            titleElement.ValueKind == JsonValueKind.String &&
                            (titleElement.GetString() ?? string.Empty).Trim().Length > 80)
                        {
                            throw new BusinessRuleException("El título de un sello de confianza supera el máximo de 80 caracteres.", 400);
                        }

                        if (item.TryGetProperty("subtitle", out var subtitleElement) &&
                            subtitleElement.ValueKind == JsonValueKind.String &&
                            (subtitleElement.GetString() ?? string.Empty).Trim().Length > 120)
                        {
                            throw new BusinessRuleException("El subtítulo de un sello de confianza supera el máximo de 120 caracteres.", 400);
                        }

                        if (item.TryGetProperty("enabled", out var enabledElement) &&
                            enabledElement.ValueKind is not (JsonValueKind.True or JsonValueKind.False))
                        {
                            throw new BusinessRuleException("El estado de un sello de confianza no es válido.", 400);
                        }
                    }
                }
            }
            catch (JsonException)
            {
                throw new BusinessRuleException($"'{key}' debe ser una lista JSON válida.", 400);
            }
        }

        return string.IsNullOrEmpty(value) ? null : value;
    }

    private static bool IsSafeLogoUrl(string value)
    {
        var trimmed = value.Trim();
        if (trimmed.StartsWith("/uploads/", StringComparison.Ordinal) && !trimmed.Contains("..", StringComparison.Ordinal))
            return true;
        return Uri.TryCreate(trimmed, UriKind.Absolute, out var uri) &&
               (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp);
    }

    private static bool IsSafeLink(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return false;
        var trimmed = value.Trim();
        if (trimmed.StartsWith('/')) return !trimmed.StartsWith("//");
        return Uri.TryCreate(trimmed, UriKind.Absolute, out var uri) &&
               (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp);
    }

    /// <summary>
    /// Si cambia el nombre del negocio, actualiza las menciones guardadas en textos
    /// de marca (copyright, SEO y Acerca de) para que no quede el nombre anterior.
    /// </summary>
    private async Task PropagateBusinessNameAsync(
        string? previousValue, string? newValue, Guid? userId, CancellationToken ct)
    {
        var previousName = previousValue?.Trim();
        var newName = newValue?.Trim() ?? string.Empty;

        if (string.IsNullOrWhiteSpace(previousName) || previousName.Length < 2 ||
            string.Equals(previousName, newName, StringComparison.Ordinal))
            return;

        var relatedSettings = await _context.SiteSettings
            .AsTracking()
            .Where(s => BrandCopyKeys.Contains(s.Key))
            .ToListAsync(ct);

        foreach (var related in relatedSettings)
        {
            var updated = ReplaceBrandName(related.Value, previousName, newName);

            if (string.Equals(related.Key, "seo_title", StringComparison.OrdinalIgnoreCase))
                updated = EnsureTitlePrefix(updated, newName);
            else if (string.Equals(related.Key, "seo_keywords", StringComparison.OrdinalIgnoreCase))
                updated = ReplaceLegacyBrandToken(
                    updated, previousName, newName, token: "avengers");

            if (!string.Equals(updated, related.Value, StringComparison.Ordinal))
                related.UpdateValue(updated, userId);
        }

        var about = await _context.AboutInfos.AsTracking().FirstOrDefaultAsync(ct);
        if (about == null) return;

        var title = ReplaceBrandName(about.Title, previousName, newName) ?? about.Title;
        var history = ReplaceBrandName(about.History, previousName, newName) ?? about.History;
        var mission = ReplaceBrandName(about.Mission, previousName, newName);
        var vision = ReplaceBrandName(about.Vision, previousName, newName);
        var values = ReplaceBrandName(about.Values, previousName, newName);

        if (!string.Equals(title, about.Title, StringComparison.Ordinal) ||
            !string.Equals(history, about.History, StringComparison.Ordinal) ||
            !string.Equals(mission, about.Mission, StringComparison.Ordinal) ||
            !string.Equals(vision, about.Vision, StringComparison.Ordinal) ||
            !string.Equals(values, about.Values, StringComparison.Ordinal))
        {
            about.UpdateDetails(title, history, mission, vision, values);
        }
    }

    private static string? ReplaceBrandName(string? text, string previousName, string newName)
    {
        if (string.IsNullOrEmpty(text)) return text;
        return Regex.Replace(
            text,
            Regex.Escape(previousName),
            _ => newName,
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    }

    /// <summary>
    /// En el título SEO mantiene el sufijo configurado y reemplaza el prefijo de marca
    /// aunque el nombre guardado tuviera una variante distinta (p. ej. Joyero vs Joyería).
    /// </summary>
    private static string? EnsureTitlePrefix(string? title, string newName)
    {
        if (string.IsNullOrWhiteSpace(title)) return title;

        var separator = Regex.Match(title, @"\s*([–|·])\s*");
        if (!separator.Success) return title;

        var suffix = title[(separator.Index + separator.Length)..].Trim();
        if (string.IsNullOrEmpty(suffix)) return title;

        return $"{newName} {separator.Groups[1].Value} {suffix}";
    }

    private static string? ReplaceLegacyBrandToken(
        string? text, string previousName, string newName, string token)
    {
        if (string.IsNullOrEmpty(text)) return text;
        if (!previousName.Contains(token, StringComparison.OrdinalIgnoreCase) ||
            newName.Contains(token, StringComparison.OrdinalIgnoreCase))
            return text;

        return Regex.Replace(
            text,
            $@"\b{Regex.Escape(token)}\b",
            _ => newName,
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    }

    public Task<SiteSettingDto> UploadLogoAsync(FileUpload file, Guid? userId, CancellationToken ct = default)
        => UploadImageSettingAsync(file, "logo_url", "logo", "logo", userId, ct);

    public Task<SiteSettingDto> UploadSeoImageAsync(FileUpload file, Guid? userId, CancellationToken ct = default)
        => UploadImageSettingAsync(file, "seo_image", "seo", "seo", userId, ct);

    public async Task<string> UploadTrustBadgeIconAsync(FileUpload file, CancellationToken ct = default)
    {
        if (!file.HasFile)
            throw new BusinessRuleException("Archivo vacío.", 400);

        await using var stream = file.Content;
        var validated = await ImageFileValidator.ValidateAsync(
            stream, file.ContentType, file.Length,
            allowedTypes: ImageFileValidator.LogoMimeTypes,
            maxSizeBytes: 2 * 1024 * 1024, ct);

        await using var validatedStream = new MemoryStream(validated.Bytes);
        return await _fileStorage.SaveAsync(
            validatedStream, $"trust-icon.{validated.Extension}", "trust", ct);
    }

    private async Task<SiteSettingDto> UploadImageSettingAsync(
        FileUpload file, string settingKey, string folder, string baseName,
        Guid? userId, CancellationToken ct)
    {
        if (!file.HasFile)
            throw new BusinessRuleException("Archivo vacío.", 400);

        await using var stream = file.Content;
        var validated = await ImageFileValidator.ValidateAsync(
            stream, file.ContentType, file.Length,
            allowedTypes: ImageFileValidator.LogoMimeTypes,
            maxSizeBytes: 2 * 1024 * 1024, ct);

        await using var validatedStream = new MemoryStream(validated.Bytes);
        var url = await _fileStorage.SaveAsync(
            validatedStream, $"{baseName}.{validated.Extension}", folder, ct);

        var setting = await _context.SiteSettings
            .AsTracking()
            .FirstOrDefaultAsync(s => s.Key == settingKey, ct);

        if (setting == null)
        {
            setting = new SiteSetting(settingKey, url, userId);
            _context.SiteSettings.Add(setting);
        }
        else
        {
            if (!string.IsNullOrEmpty(setting.Value))
                await _fileStorage.DeleteAsync(setting.Value, ct);

            setting.UpdateValue(url, userId);
        }

        await _context.SaveChangesAsync(ct);

        return new SiteSettingDto
        {
            Key = setting.Key,
            Value = setting.Value,
            UpdatedAt = setting.UpdatedAt
        };
    }
}
