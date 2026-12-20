using Microsoft.EntityFrameworkCore;
using ProyectoAvengers.Infrastructure.Persistence;

namespace ProyectoAvengers.Infrastructure.Services;

/// <summary>
/// Resuelve el branding configurado en el panel para usarlo en los correos del sistema.
/// </summary>
public static class SiteBranding
{
    private const string DefaultBusinessName = "Joyería";
    private const string DefaultApiUrl = "http://localhost:5167";

    public static async Task<(string BusinessName, string? LogoUrl)> LoadAsync(
        AppDbContext context, CancellationToken ct = default)
    {
        var settings = await context.SiteSettings
            .Where(s => s.Key == "business_name" || s.Key == "logo_url")
            .Select(s => new { s.Key, s.Value })
            .ToListAsync(ct);

        var name = settings.FirstOrDefault(s => s.Key == "business_name")?.Value;
        var logo = settings.FirstOrDefault(s => s.Key == "logo_url")?.Value;

        return (
            string.IsNullOrWhiteSpace(name) ? DefaultBusinessName : name.Trim(),
            string.IsNullOrWhiteSpace(logo) ? null : logo.Trim());
    }

    public static string? ResolvePublicUrl(string? url, string? requestBaseUrl, string? configuredApiUrl)
    {
        if (string.IsNullOrWhiteSpace(url)) return null;
        if (url.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
            url.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            return url;

        var baseUrl = (requestBaseUrl ?? configuredApiUrl ?? DefaultApiUrl).TrimEnd('/');
        return $"{baseUrl}/{(url.StartsWith('/') ? url[1..] : url)}";
    }
}
