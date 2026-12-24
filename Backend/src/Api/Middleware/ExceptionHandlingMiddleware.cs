using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using ProyectoAvengers.Domain.Exceptions;

namespace ProyectoAvengers.Api.Middleware;

public class ExceptionHandlingMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<ExceptionHandlingMiddleware> _logger;

    public ExceptionHandlingMiddleware(RequestDelegate next, ILogger<ExceptionHandlingMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        var correlationId = context.Request.Headers["X-Correlation-ID"].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(correlationId) || correlationId.Length > 64)
            correlationId = Guid.NewGuid().ToString("N");

        context.Response.Headers["X-Correlation-ID"] = correlationId;

        try
        {
            await _next(context);
        }
        catch (BusinessRuleException ex)
        {
            _logger.LogWarning("Regla de negocio rechazada ({StatusCode}, corr={CorrelationId}): {Message}",
                ex.StatusCode, correlationId, ex.Message);
            await WriteProblemAsync(context, ex.StatusCode,
                ex.StatusCode == 403 ? "Acceso denegado" :
                ex.StatusCode == 404 ? "No encontrado" :
                ex.StatusCode == 409 ? "Conflicto" : "Solicitud inválida",
                ex.Message, correlationId);
        }
        catch (InvalidOperationException ex)
        {
            // Nunca se expone el detalle de una InvalidOperationException (puede ser interna).
            _logger.LogError(ex, "Operación inválida no controlada (corr={CorrelationId})", correlationId);
            await WriteProblemAsync(context, StatusCodes.Status500InternalServerError,
                "Error interno", "Ocurrió un error interno. Intenta de nuevo más tarde.", correlationId);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Excepción no controlada (corr={CorrelationId}) en {Method} {Path}",
                correlationId, context.Request.Method, context.Request.Path);
            await WriteProblemAsync(context, StatusCodes.Status500InternalServerError,
                "Error interno", "Ocurrió un error interno. Intenta de nuevo más tarde.", correlationId);
        }
    }

    private static async Task WriteProblemAsync(HttpContext context, int statusCode,
        string title, string detail, string correlationId)
    {
        if (context.Response.HasStarted)
            return;

        context.Response.StatusCode = statusCode;
        context.Response.ContentType = "application/problem+json";

        var problem = new ProblemDetails
        {
            Title = title,
            Status = statusCode,
            Detail = detail,
            Instance = context.Request.Path
        };
        problem.Extensions["correlationId"] = correlationId;

        var json = JsonSerializer.Serialize(problem, new JsonSerializerOptions
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase
        });

        await context.Response.WriteAsync(json);
    }
}
