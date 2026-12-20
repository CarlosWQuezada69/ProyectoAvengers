using System.Globalization;
using System.Net;

namespace ProyectoAvengers.Infrastructure.Services;

/// <summary>
/// Plantillas HTML para los correos transaccionales de la cuenta.
/// Usan estilos inline y tablas para que se rendericen bien en Gmail, Outlook y móviles.
/// </summary>
public static class EmailTemplates
{
    private const string Gold = "#e6ae3e";
    private const string GoldDark = "#c47a2a";
    private const string Cream = "#f2efe9";
    private const string Muted = "#a7a29a";
    private const string Border = "#2a2a2a";

    public static string PasswordReset(
        string? firstName, string resetUrl, string businessName, string? logoUrl = null)
    {
        var greeting = string.IsNullOrWhiteSpace(firstName)
            ? "Hola:"
            : $"Hola, {WebUtility.HtmlEncode(firstName)}:";
        var url = WebUtility.HtmlEncode(resetUrl);
        var brand = WebUtility.HtmlEncode(businessName);

        var body = $"""
            <p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:{Cream};">{greeting}</p>
            <p style="margin:0 0 24px;font-size:15px;line-height:1.7;color:{Muted};">
              Recibimos una solicitud para restablecer la contraseña de tu cuenta en
              <strong style="color:{Gold};">{brand}</strong>. Pulsa el botón para crear una nueva contraseña.
            </p>
            <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto 24px;">
              <tr>
                <td align="center" style="border-radius:999px;background:{Gold};background-image:linear-gradient(135deg,{Gold},{GoldDark});">
                  <a href="{url}" style="display:inline-block;padding:15px 34px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;line-height:1;color:#1a1206;text-decoration:none;border-radius:999px;">
                    Restablecer contraseña
                  </a>
                </td>
              </tr>
            </table>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
              <tr>
                <td style="padding:14px 18px;background:#181818;border:1px solid {Border};border-radius:10px;font-size:13px;line-height:1.6;color:{Muted};">
                  <strong style="color:{Cream};">El enlace vence en 1 hora</strong> y solo puede usarse una vez.
                  Si no solicitaste este cambio, ignora este correo: tu contraseña seguirá igual.
                </td>
              </tr>
            </table>
            <p style="margin:0 0 8px;font-size:12px;line-height:1.5;color:#8f8a82;">
              Si el botón no funciona, copia y pega este enlace en tu navegador:
            </p>
            <p style="margin:0;font-size:12px;line-height:1.5;word-break:break-all;">
              <a href="{url}" style="color:{Gold};text-decoration:none;">{url}</a>
            </p>
            """;

        return Shell(
            preheader: "Restablece tu contraseña. El enlace vence en 1 hora.",
            businessName: brand,
            title: "Recupera tu contraseña",
            body: body,
            logoUrl: logoUrl);
    }

    public static string PasswordChanged(
        string? firstName, DateTime changedAtUtc, string businessName, string? loginUrl, string? logoUrl = null)
    {
        var greeting = string.IsNullOrWhiteSpace(firstName)
            ? "Hola:"
            : $"Hola, {WebUtility.HtmlEncode(firstName)}:";
        var brand = WebUtility.HtmlEncode(businessName);
        var dateText = changedAtUtc
            .ToString("d 'de' MMMM 'de' yyyy, h:mm tt", CultureInfo.GetCultureInfo("es-DO"))
            + " (UTC)";

        var loginBlock = string.IsNullOrWhiteSpace(loginUrl)
            ? string.Empty
            : $"""
                <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto 8px;">
                  <tr>
                    <td align="center" style="border-radius:999px;border:1px solid {Gold};">
                      <a href="{WebUtility.HtmlEncode(loginUrl)}" style="display:inline-block;padding:14px 30px;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:bold;line-height:1;color:{Gold};text-decoration:none;border-radius:999px;">
                        Ir al panel
                      </a>
                    </td>
                  </tr>
                </table>
                """;

        var body = $"""
            <p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:{Cream};">{greeting}</p>
            <p style="margin:0 0 24px;font-size:15px;line-height:1.7;color:{Muted};">
              La contraseña de tu cuenta en <strong style="color:{Gold};">{brand}</strong>
              se actualizó correctamente.
            </p>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
              <tr>
                <td style="padding:16px 18px;background:#181818;border:1px solid {Border};border-radius:10px;">
                  <p style="margin:0 0 4px;font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:#8f8a82;">Fecha del cambio</p>
                  <p style="margin:0;font-size:14px;line-height:1.5;color:{Cream};">{dateText}</p>
                </td>
              </tr>
            </table>
            <p style="margin:0 0 24px;font-size:13px;line-height:1.7;color:{Muted};">
              Si no realizaste este cambio, contacta de inmediato al administrador del sitio
              y revisa la seguridad de tu correo.
            </p>
            {loginBlock}
            """;

        return Shell(
            preheader: "Tu contraseña fue actualizada correctamente.",
            businessName: brand,
            title: "Tu contraseña fue actualizada",
            body: body,
            logoUrl: logoUrl);
    }

    public static string EmailChangeConfirmation(
        string? firstName, string confirmationUrl, string businessName, string? logoUrl = null)
    {
        var greeting = string.IsNullOrWhiteSpace(firstName)
            ? "Hola:"
            : $"Hola, {WebUtility.HtmlEncode(firstName)}:";
        var url = WebUtility.HtmlEncode(confirmationUrl);
        var brand = WebUtility.HtmlEncode(businessName);

        var body = $"""
            <p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:{Cream};">{greeting}</p>
            <p style="margin:0 0 24px;font-size:15px;line-height:1.7;color:{Muted};">
              Recibimos una solicitud para cambiar el correo electrónico de tu cuenta en
              <strong style="color:{Gold};">{brand}</strong>. Pulsa el botón para confirmar la nueva dirección.
            </p>
            <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto 24px;">
              <tr>
                <td align="center" style="border-radius:999px;background:{Gold};background-image:linear-gradient(135deg,{Gold},{GoldDark});">
                  <a href="{url}" style="display:inline-block;padding:15px 34px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;line-height:1;color:#1a1206;text-decoration:none;border-radius:999px;">
                    Confirmar nuevo correo
                  </a>
                </td>
              </tr>
            </table>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
              <tr>
                <td style="padding:14px 18px;background:#181818;border:1px solid {Border};border-radius:10px;font-size:13px;line-height:1.6;color:{Muted};">
                  <strong style="color:{Cream};">El enlace vence en 24 horas.</strong>
                  Si no solicitaste este cambio, ignora este correo: tu dirección actual seguirá igual.
                </td>
              </tr>
            </table>
            <p style="margin:0 0 8px;font-size:12px;line-height:1.5;color:#8f8a82;">
              Si el botón no funciona, copia y pega este enlace en tu navegador:
            </p>
            <p style="margin:0;font-size:12px;line-height:1.5;word-break:break-all;">
              <a href="{url}" style="color:{Gold};text-decoration:none;">{url}</a>
            </p>
            """;

        return Shell(
            preheader: "Confirma tu nuevo correo electrónico. El enlace vence en 24 horas.",
            businessName: brand,
            title: "Confirma tu nuevo correo",
            body: body,
            logoUrl: logoUrl);
    }

    private static string Shell(
        string preheader, string businessName, string title, string body, string? logoUrl = null)
    {
        var brandPlain = WebUtility.HtmlDecode(businessName).Trim();
        var initial = string.IsNullOrEmpty(brandPlain)
            ? "J"
            : brandPlain[..1].ToUpper(CultureInfo.GetCultureInfo("es-DO"));
        var encodedInitial = WebUtility.HtmlEncode(initial);
        var logo = string.IsNullOrWhiteSpace(logoUrl) ? null : WebUtility.HtmlEncode(logoUrl);
        var brandMark = logo is null
            ? $"""
              <td style="width:38px;height:38px;border:1px solid {Gold};border-radius:10px;text-align:center;vertical-align:middle;color:{Gold};font-family:Georgia,'Times New Roman',serif;font-size:20px;font-weight:bold;">{encodedInitial}</td>
              """
            : $"""
              <td style="width:48px;height:48px;text-align:center;vertical-align:middle;">
                <img src="{logo}" alt="{businessName}" width="48" height="48" style="display:block;width:48px;height:48px;border:0;outline:none;text-decoration:none;object-fit:contain;" />
              </td>
              """;

        return $"""
            <!DOCTYPE html>
            <html lang="es" xmlns="http://www.w3.org/1999/xhtml">
            <head>
              <meta charset="utf-8" />
              <meta name="viewport" content="width=device-width, initial-scale=1" />
              <meta name="x-apple-disable-message-reformatting" />
              <title>{title}</title>
            </head>
            <body style="margin:0;padding:0;background:#070707;">
              <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">{preheader}</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;background:#070707;padding:32px 16px;">
                <tr>
                  <td align="center">
                    <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#111111;border:1px solid {Border};border-radius:16px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;">
                      <tr>
                        <td style="height:4px;background:{Gold};background-image:linear-gradient(90deg,{Gold},{GoldDark});font-size:0;line-height:0;">&nbsp;</td>
                      </tr>
                      <tr>
                        <td style="padding:28px 36px 0;">
                          <table role="presentation" cellpadding="0" cellspacing="0">
                            <tr>
                              {brandMark}
                              <td style="padding-left:12px;font-size:12px;font-weight:bold;letter-spacing:2.5px;text-transform:uppercase;color:{Gold};">{businessName}</td>
                            </tr>
                          </table>
                        </td>
                      </tr>
                      <tr>
                        <td style="padding:28px 36px 0;">
                          <h1 style="margin:0 0 16px;font-family:Georgia,'Times New Roman',serif;font-size:28px;font-weight:normal;line-height:1.25;color:#ffffff;">{title}</h1>
                          {body}
                        </td>
                      </tr>
                      <tr>
                        <td style="padding:24px 36px 28px;border-top:1px solid #222222;background:#0d0d0d;">
                          <p style="margin:0 0 6px;font-size:12px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:{Gold};">{businessName}</p>
                          <p style="margin:0;font-size:12px;line-height:1.6;color:#8f8a82;">
                            Joyería de edición limitada. Este es un correo automático; no respondas a este mensaje.
                          </p>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </body>
            </html>
            """;
    }
}
