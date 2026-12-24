using ProyectoAvengers.Shared.DTOs;

namespace ProyectoAvengers.Application.Interfaces;

public interface IQuoteRegistryService
{
    Task<QuoteResponse> CreateAsync(string currency, CancellationToken ct = default);
}
