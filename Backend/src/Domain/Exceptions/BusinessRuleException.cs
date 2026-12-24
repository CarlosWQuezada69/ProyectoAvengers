namespace ProyectoAvengers.Domain.Exceptions;

/// <summary>
/// Error de regla de negocio controlado. Su mensaje puede mostrarse al cliente
/// con el código HTTP indicado; nunca debe usarse para filtrar detalles internos.
/// </summary>
public class BusinessRuleException : Exception
{
    public int StatusCode { get; }

    public BusinessRuleException(string message, int statusCode = 400) : base(message)
    {
        StatusCode = statusCode;
    }
}
