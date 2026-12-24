using System.Net;
using System.Net.Mail;
using Microsoft.Extensions.Logging;
using ProyectoAvengers.Application.Interfaces;

namespace ProyectoAvengers.Infrastructure.Services;

public class SmtpEmailSender : IEmailSender
{
    private readonly string _host;
    private readonly int _port;
    private readonly string _user;
    private readonly string _password;
    private readonly string _fromEmail;
    private readonly ILogger<SmtpEmailSender> _logger;

    public SmtpEmailSender(string host, int port, string user, string password, string fromEmail, ILogger<SmtpEmailSender> logger)
    {
        _host = host;
        _port = port;
        _user = user;
        _password = password;
        _fromEmail = fromEmail;
        _logger = logger;
    }

    public async Task SendAsync(string to, string subject, string body, CancellationToken cancellationToken = default)
    {
        try
        {
            using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeoutCts.CancelAfter(TimeSpan.FromSeconds(15));

            using var client = new SmtpClient(_host, _port)
            {
                Credentials = new NetworkCredential(_user, _password),
                DeliveryMethod = SmtpDeliveryMethod.Network,
                UseDefaultCredentials = false,
                // 465 es SMTPS (TLS implícito); 587/25 usan STARTTLS.
                EnableSsl = _port != 25,
                Timeout = 15000
            };

            using var message = new MailMessage(_fromEmail, to, subject, body)
            {
                IsBodyHtml = body.Contains('<')
            };

            await client.SendMailAsync(message, timeoutCts.Token);
            _logger.LogInformation("Correo enviado a {MaskedTo} con asunto {Subject}", Mask(to), subject);
        }
        catch (Exception ex)
        {
            // No se registra el cuerpo (puede contener tokens/enlaces de un solo uso).
            _logger.LogError(ex, "No se pudo enviar el correo a {MaskedTo} con asunto {Subject}", Mask(to), subject);
            throw;
        }
    }

    private static string Mask(string? email)
    {
        if (string.IsNullOrWhiteSpace(email)) return "(vacío)";
        var at = email.IndexOf('@');
        if (at <= 1) return "***";
        return $"{email[0]}***{email[at..]}";
    }
}
