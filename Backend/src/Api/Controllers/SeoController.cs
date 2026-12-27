using System.Text;
using System.Xml.Linq;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ProyectoAvengers.Infrastructure.Persistence;

namespace ProyectoAvengers.Api.Controllers;

[ApiController]
public class SeoController : ControllerBase
{
    private readonly AppDbContext _context;

    public SeoController(AppDbContext context)
    {
        _context = context;
    }

    [HttpGet("/robots.txt")]
    [ResponseCache(Duration = 86400)]
    public async Task<ActionResult> RobotsTxt()
    {
        var baseUrl = $"{Request.Scheme}://{Request.Host}";
        var sb = new StringBuilder();
        sb.AppendLine("User-agent: *");
        sb.AppendLine("Allow: /");
        sb.AppendLine("Disallow: /api/");
        sb.AppendLine();
        sb.AppendLine($"Sitemap: {baseUrl}/sitemap.xml");
        return Content(sb.ToString(), "text/plain", Encoding.UTF8);
    }

    [HttpGet("/sitemap.xml")]
    [ResponseCache(Duration = 86400)]
    public async Task<ActionResult> SitemapXml()
    {
        var baseUrl = $"{Request.Scheme}://{Request.Host}";
        var ns = (XNamespace)"http://www.sitemaps.org/schemas/sitemap/0.9";

        var products = await _context.Products
            .AsNoTracking()
            .Where(p => p.IsActive && p.DeletedAt == null)
            .Select(p => new { p.Slug, p.UpdatedAt })
            .ToListAsync();

        var urls = new List<XElement>
        {
            new(ns + "url",
                new XElement(ns + "loc", $"{baseUrl}/"),
                new XElement(ns + "changefreq", "daily"),
                new XElement(ns + "priority", "1.0")),
            new(ns + "url",
                new XElement(ns + "loc", $"{baseUrl}/productos"),
                new XElement(ns + "changefreq", "daily"),
                new XElement(ns + "priority", "0.8")),
            new(ns + "url",
                new XElement(ns + "loc", $"{baseUrl}/acerca"),
                new XElement(ns + "changefreq", "monthly"),
                new XElement(ns + "priority", "0.6")),
            new(ns + "url",
                new XElement(ns + "loc", $"{baseUrl}/aviso-legal"),
                new XElement(ns + "changefreq", "yearly"),
                new XElement(ns + "priority", "0.3")),
            new(ns + "url",
                new XElement(ns + "loc", $"{baseUrl}/privacidad"),
                new XElement(ns + "changefreq", "yearly"),
                new XElement(ns + "priority", "0.3")),
            new(ns + "url",
                new XElement(ns + "loc", $"{baseUrl}/cookies"),
                new XElement(ns + "changefreq", "yearly"),
                new XElement(ns + "priority", "0.3")),
        };

        foreach (var product in products)
        {
            urls.Add(new(ns + "url",
                new XElement(ns + "loc", $"{baseUrl}/productos/{product.Slug}"),
                new XElement(ns + "lastmod", product.UpdatedAt?.ToString("yyyy-MM-dd") ?? DateTime.UtcNow.ToString("yyyy-MM-dd")),
                new XElement(ns + "changefreq", "weekly"),
                new XElement(ns + "priority", "0.6")));
        }

        var xml = new XDocument(
            new XDeclaration("1.0", "utf-8", null),
            new XElement(ns + "urlset", urls));

        return Content(xml.ToString(), "application/xml", Encoding.UTF8);
    }
}