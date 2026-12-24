using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Shared.DTOs;

namespace ProyectoAvengers.Api.Controllers;

[ApiController]
[Route("api/v1/quotes")]
[EnableRateLimiting("Catalog")]
public class QuotesController : ControllerBase
{
    private static readonly HashSet<string> AllowedCurrencies = new(StringComparer.OrdinalIgnoreCase)
    {
        "DOP", "USD"
    };

    private readonly IQuoteRegistryService _quotes;

    public QuotesController(IQuoteRegistryService quotes)
    {
        _quotes = quotes;
    }

    [HttpPost]
    public async Task<ActionResult<QuoteResponse>> Create([FromBody] CreateQuoteRequest? request, CancellationToken ct)
    {
        var currency = request?.Currency?.Trim().ToUpperInvariant() ?? "DOP";
        if (!AllowedCurrencies.Contains(currency))
            return BadRequest(new ProblemDetails
            {
                Title = "Moneda inválida",
                Status = 400,
                Detail = "La moneda debe ser DOP o USD."
            });

        var response = await _quotes.CreateAsync(currency, ct);
        return StatusCode(StatusCodes.Status201Created, response);
    }
}
