namespace ProyectoAvengers.Domain.Entities;

/// <summary>
/// Registro centralizado de cotizaciones emitidas. Solo guarda metadatos no personales
/// (identificador público, número secuencial y fecha) para evitar duplicados entre dispositivos.
/// </summary>
public class QuoteRecord
{
    public Guid Id { get; private set; }
    public string Number { get; private set; } = string.Empty;
    public int Year { get; private set; }
    public int Sequence { get; private set; }
    public DateTime CreatedAt { get; private set; } = DateTime.UtcNow;

    private QuoteRecord() { }

    public QuoteRecord(int year, int sequence, DateTime createdAt)
    {
        if (year is < 2000 or > 9999)
            throw new ArgumentOutOfRangeException(nameof(year));
        if (sequence <= 0)
            throw new ArgumentOutOfRangeException(nameof(sequence));

        Id = Guid.NewGuid();
        Year = year;
        Sequence = sequence;
        Number = $"COT-{year}-{sequence:D4}";
        CreatedAt = createdAt;
    }
}
