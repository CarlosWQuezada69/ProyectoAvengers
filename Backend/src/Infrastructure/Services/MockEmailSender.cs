using Microsoft.Extensions.Logging;
using ProyectoAvengers.Application.Interfaces;

namespace ProyectoAvengers.Infrastructure.Services;

/// <summary>
/// Emisor de desarrollo/pruebas. Nunca registra el cuerpo del correo ni tokens;
/// solo destinatario enmascarado y asunto redactado.
/// </summary>
public class MockEmailSender : IEmailSender
{
    private readonly ILogger<MockEmailSender> _logger;

    public MockEmailSender(ILogger<MockEmailSender> logger)
    {
        _logger = logger;
    }

    public Task SendAsync(string to, string subject, string body, CancellationToken cancellationToken = default)
    {
        _logger.LogInformation(
            "[EMAIL-DEV] Destinatario: {MaskedTo} | Asunto: {MaskedSubject} | Cuerpo omitido por seguridad (longitud {BodyLength})",
            MaskEmail(to), MaskSubject(subject), body?.Length ?? 0);

        return Task.CompletedTask;
    }

    private static string MaskEmail(string? email)
    {
        if (string.IsNullOrWhiteSpace(email)) return "(vacío)";
        var at = email.IndexOf('@');
        if (at <= 1) return "***";
        return $"{email[0]}***{email[at..]}";
    }

    private static string MaskSubject(string? subject)
    {
        if (string.IsNullOrWhiteSpace(subject)) return "(sin asunto)";
        var dash = subject.LastIndexOf('—');
        return dash > 0 ? $"{subject[..Math.Min(dash, 20)].Trim()} — [redactado]" : "[asunto redactado]";
    }
}
