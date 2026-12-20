using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Domain.Entities;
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
        var setting = await _context.SiteSettings
            .AsTracking()
            .FirstOrDefaultAsync(s => s.Key == key, ct);

        var previousValue = setting?.Value;

        if (setting == null)
        {
            setting = new SiteSetting(key, request.Value, userId);
            _context.SiteSettings.Add(setting);
        }
        else
        {
            setting.UpdateValue(request.Value, userId);
        }

        if (string.Equals(key, "business_name", StringComparison.OrdinalIgnoreCase))
            await PropagateBusinessNameAsync(previousValue, request.Value, userId, ct);

        await _context.SaveChangesAsync(ct);

        return new SiteSettingDto
        {
            Key = setting.Key,
            Value = setting.Value,
            UpdatedAt = setting.UpdatedAt
        };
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

        if (!string.Equals(title, about.Title, StringComparison.Ordinal) ||
            !string.Equals(history, about.History, StringComparison.Ordinal) ||
            !string.Equals(mission, about.Mission, StringComparison.Ordinal) ||
            !string.Equals(vision, about.Vision, StringComparison.Ordinal))
        {
            about.UpdateDetails(title, history, mission, vision);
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

        var separator = Regex.Match(title, @"\s*([·|])\s*");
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

    public async Task<SiteSettingDto> UploadLogoAsync(FileUpload file, Guid? userId, CancellationToken ct = default)
    {
        if (!file.HasFile)
            throw new InvalidOperationException("Archivo vacío");

        if (!ImageFileValidator.IsValid(file.ContentType, file.Length, out var error,
                allowedTypes: ImageFileValidator.LogoMimeTypes, maxSizeBytes: 2 * 1024 * 1024))
            throw new InvalidOperationException(error ?? "Archivo no válido");

        await using var stream = file.Content;
        var url = await _fileStorage.SaveAsync(stream, file.FileName, "logo");

        var setting = await _context.SiteSettings
            .AsTracking()
            .FirstOrDefaultAsync(s => s.Key == "logo_url", ct);

        if (setting == null)
        {
            setting = new SiteSetting("logo_url", url, userId);
            _context.SiteSettings.Add(setting);
        }
        else
        {
            if (!string.IsNullOrEmpty(setting.Value))
                await _fileStorage.DeleteAsync(setting.Value);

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
