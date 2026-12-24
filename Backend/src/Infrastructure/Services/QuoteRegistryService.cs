using Microsoft.EntityFrameworkCore;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Domain.Entities;
using ProyectoAvengers.Infrastructure.Persistence;
using ProyectoAvengers.Shared.DTOs;

namespace ProyectoAvengers.Infrastructure.Services;

/// <summary>
/// Genera números de cotización únicos a nivel de servidor (COT-AAAA-####).
/// Ante colisiones de concurrencia en el índice único reintenta con el siguiente secuencial.
/// No almacena datos personales del cliente.
/// </summary>
public class QuoteRegistryService : IQuoteRegistryService
{
    private const int MaxAttempts = 8;
    private readonly AppDbContext _context;

    public QuoteRegistryService(AppDbContext context)
    {
        _context = context;
    }

    public async Task<QuoteResponse> CreateAsync(string currency, CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        var year = now.Year;

        for (var attempt = 0; attempt < MaxAttempts; attempt++)
        {
            var maxSequence = await _context.QuoteRecords
                .AsNoTracking()
                .Where(q => q.Year == year)
                .MaxAsync(q => (int?)q.Sequence, ct) ?? 0;

            var record = new QuoteRecord(year, maxSequence + 1, now);
            _context.QuoteRecords.Add(record);

            try
            {
                await _context.SaveChangesAsync(ct);
                return new QuoteResponse
                {
                    Id = record.Id,
                    Number = record.Number,
                    Sequence = record.Sequence,
                    IssuedAt = record.CreatedAt
                };
            }
            catch (DbUpdateException)
            {
                // Otra solicitud simultánea tomó el mismo secuencial: se descarta y se reintenta.
                _context.Entry(record).State = EntityState.Detached;
                if (attempt == MaxAttempts - 1)
                    throw new InvalidOperationException(
                        "No fue posible generar un número de cotización único en este momento. Intenta nuevamente.");
                await Task.Delay(20 * (attempt + 1), ct);
            }
        }

        throw new InvalidOperationException("No fue posible generar la cotización.");
    }
}
