using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Shared.DTOs.Admin;

namespace ProyectoAvengers.Api.Controllers;

[ApiController]
[Route("api/v1/analytics")]
[EnableRateLimiting("Catalog")]
public class AnalyticsController : ControllerBase
{
    private readonly IViewTracker _viewTracker;

    public AnalyticsController(IViewTracker viewTracker)
    {
        _viewTracker = viewTracker;
    }

    private static readonly HashSet<string> AllowedPages = new(StringComparer.OrdinalIgnoreCase)
    {
        "home", "catalog", "about", "product", "contact", "not-found"
    };

    [HttpPost("page-view")]
    public IActionResult TrackPageView([FromBody] TrackPageViewRequest request)
    {
        var page = request?.Page?.Trim().ToLowerInvariant() ?? string.Empty;

        if (!AllowedPages.Contains(page))
            return BadRequest(new ProblemDetails
            {
                Title = "Solicitud inválida",
                Status = 400,
                Detail = "La página no está permitida para analítica."
            });

        _viewTracker.TrackPageView(page);
        return Ok();
    }
}
