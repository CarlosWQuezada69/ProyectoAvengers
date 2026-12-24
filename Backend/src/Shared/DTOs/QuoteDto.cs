namespace ProyectoAvengers.Shared.DTOs;

public class CreateQuoteRequest
{
    public string Currency { get; set; } = "DOP";
}

public class QuoteResponse
{
    public Guid Id { get; set; }
    public string Number { get; set; } = string.Empty;
    public int Sequence { get; set; }
    public DateTime IssuedAt { get; set; }
}
