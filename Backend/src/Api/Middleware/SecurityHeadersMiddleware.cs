using System.Security.Cryptography;

namespace ProyectoAvengers.Api.Middleware;

public class SecurityHeadersMiddleware
{
    private readonly RequestDelegate _next;
    private readonly IWebHostEnvironment _env;

    public SecurityHeadersMiddleware(RequestDelegate next, IWebHostEnvironment env)
    {
        _next = next;
        _env = env;
    }

    private static readonly string[] SwaggerPaths = ["/swagger", "/swagger/"];
    private static readonly string[] NoStorePaths =
    [
        "/api/v1/auth/login", "/api/v1/auth/refresh-token", "/api/v1/auth/me",
        "/api/v1/auth/forgot-password", "/api/v1/auth/reset-password",
        "/api/v1/auth/logout", "/api/v1/auth/logout-all",
        "/api/v1/admin/users",
        "/api/v1/account"
    ];

    public async Task InvokeAsync(HttpContext context)
    {
        var path = context.Request.Path.Value?.TrimEnd('/') ?? "";

        if (SwaggerPaths.Any(p => path.StartsWith(p, StringComparison.OrdinalIgnoreCase)))
        {
            await _next(context);
            return;
        }

        var nonce = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
        context.Items["CspNonce"] = nonce;

        context.Response.Headers["X-Content-Type-Options"] = "nosniff";
        context.Response.Headers["X-Frame-Options"] = "DENY";
        context.Response.Headers["X-XSS-Protection"] = "0";
        context.Response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
        context.Response.Headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), payment=()";

        if (NoStorePaths.Any(p => path.StartsWith(p, StringComparison.OrdinalIgnoreCase)))
        {
            context.Response.Headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private";
            context.Response.Headers["Pragma"] = "no-cache";
            context.Response.Headers["Expires"] = "0";
        }

        if (path.StartsWith("/uploads", StringComparison.OrdinalIgnoreCase))
        {
            context.Response.Headers["Content-Security-Policy"] = "default-src 'none'; sandbox";
            context.Response.Headers["Content-Disposition"] = "inline";
        }
        else
        {
            var devConnect = _env.IsDevelopment()
                ? " http://localhost:4200 http://localhost:4201 ws://localhost:4200 ws://localhost:4201"
                : "";

            context.Response.Headers["Content-Security-Policy"] =
                $"default-src 'none'; " +
                $"script-src 'self' 'nonce-{nonce}'; " +
                $"style-src 'self' 'nonce-{nonce}'; " +
                $"img-src 'self' data:; " +
                $"font-src 'self'; " +
                $"connect-src 'self'{devConnect}; " +
                $"base-uri 'none'; " +
                $"form-action 'none'; " +
                $"frame-ancestors 'none';";
        }

        await _next(context);
    }
}
