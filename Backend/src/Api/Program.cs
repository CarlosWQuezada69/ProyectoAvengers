using System.Net;
using System.Security.Claims;
using System.Text;
using System.Threading.RateLimiting;
using FluentValidation;
using FluentValidation.AspNetCore;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using ProyectoAvengers.Api.Authorization;
using ProyectoAvengers.Api.Middleware;
using ProyectoAvengers.Api.Swagger;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Infrastructure.DependencyInjection;
using ProyectoAvengers.Infrastructure.Persistence;
using ProyectoAvengers.Infrastructure.Services;

var builder = WebApplication.CreateBuilder(args);

// Fail-fast de configuración en producción: evita arrancar con valores de desarrollo.
if (builder.Environment.IsProduction())
{
    var allowedHosts = builder.Configuration["AllowedHosts"];
    if (string.IsNullOrWhiteSpace(allowedHosts) || allowedHosts.Trim() == "*")
        throw new InvalidOperationException("AllowedHosts debe restringirse en producción.");

    var connectionString = builder.Configuration.GetConnectionString("Default") ?? string.Empty;
    if (connectionString.Contains("Password=postgres", StringComparison.OrdinalIgnoreCase) ||
        connectionString.Contains("Host=localhost", StringComparison.OrdinalIgnoreCase))
        throw new InvalidOperationException("La cadena de conexión de producción no puede usar valores por defecto.");

    var frontendUrl = builder.Configuration["App:FrontendUrl"] ?? string.Empty;
    var apiUrl = builder.Configuration["App:ApiUrl"] ?? string.Empty;
    if (!Uri.TryCreate(frontendUrl, UriKind.Absolute, out var frontendUri) ||
        frontendUri.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase) ||
        !Uri.TryCreate(apiUrl, UriKind.Absolute, out var apiUri) ||
        apiUri.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase))
        throw new InvalidOperationException("App:FrontendUrl y App:ApiUrl deben configurarse con dominios públicos en producción.");

    if (frontendUri.Scheme != Uri.UriSchemeHttps || apiUri.Scheme != Uri.UriSchemeHttps)
        throw new InvalidOperationException("App:FrontendUrl y App:ApiUrl deben usar HTTPS en producción.");

    var smtpHost = builder.Configuration["Email:SmtpHost"] ?? Environment.GetEnvironmentVariable("EMAIL_SMTP_HOST");
    var smtpUser = builder.Configuration["Email:SmtpUser"] ?? Environment.GetEnvironmentVariable("EMAIL_SMTP_USER");
    var smtpPass = builder.Configuration["Email:SmtpPassword"] ?? Environment.GetEnvironmentVariable("EMAIL_SMTP_PASSWORD");
    if (string.IsNullOrWhiteSpace(smtpHost) || string.IsNullOrWhiteSpace(smtpUser) || string.IsNullOrWhiteSpace(smtpPass))
        throw new InvalidOperationException(
            "SMTP debe configurarse en producción (Email:SmtpHost, Email:SmtpUser y Email:SmtpPassword).");
}

builder.Services.AddControllers();
builder.Services.Configure<FormOptions>(options =>
{
    options.MultipartBodyLengthLimit = 12 * 1024 * 1024;
});

builder.Services.AddFluentValidationAutoValidation();
builder.Services.AddValidatorsFromAssemblyContaining<ProyectoAvengers.Application.Validators.LoginRequestValidator>();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "API",
        Version = "v1",
        Description = "API del catálogo de productos con panel de administración."
    });

    var xmlFile = $"{System.Reflection.Assembly.GetExecutingAssembly().GetName().Name}.xml";
    var xmlPath = Path.Combine(AppContext.BaseDirectory, xmlFile);
    if (File.Exists(xmlPath))
        c.IncludeXmlComments(xmlPath);

    c.OperationFilter<RequirePermissionOperationFilter>();

    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Description = "JWT de acceso. Ingresar: Bearer {token}",
        Name = "Authorization",
        In = ParameterLocation.Header,
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT"
    });

    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference
                {
                    Type = ReferenceType.SecurityScheme,
                    Id = "Bearer"
                }
            },
            Array.Empty<string>()
        }
    });
});

builder.Services.AddSingleton<IAuthorizationPolicyProvider, PermissionPolicyProvider>();
builder.Services.AddScoped<IAuthorizationHandler, PermissionAuthorizationHandler>();
builder.Services.AddScoped<IAuthorizationHandler, AdminBaseAuthorizationHandler>();

builder.Services.AddAuthorization(options =>
{
    options.AddPolicy("AdminBase", policy =>
        policy.AddRequirements(new AdminBaseRequirement()));
});

builder.Services.AddInfrastructure(builder.Configuration);

var jwtOptions = new JwtOptions(builder.Configuration);

builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
})
.AddJwtBearer(options =>
{
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtOptions.Secret)),
        ValidateIssuer = true,
        ValidIssuer = jwtOptions.Issuer,
        ValidateAudience = true,
        ValidAudience = jwtOptions.Audience,
        ValidateLifetime = true,
        ClockSkew = TimeSpan.Zero
    };

    // Valida en cada petición que la cuenta siga activa/no eliminada y que el
    // security stamp coincida: desactivar, eliminar o cambiar roles invalida al instante.
    options.Events = new JwtBearerEvents
    {
        OnTokenValidated = async context =>
        {
            var userIdClaim = context.Principal?.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            var stamp = context.Principal?.FindFirst("stamp")?.Value;
            if (!Guid.TryParse(userIdClaim, out var userId) || string.IsNullOrWhiteSpace(stamp))
            {
                context.Fail("Token sin identidad válida.");
                return;
            }

            var db = context.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
            var user = await db.Users
                .IgnoreQueryFilters()
                .AsNoTracking()
                .Where(u => u.Id == userId)
                .Select(u => new { u.SecurityStamp, u.IsActive, u.DeletedAt })
                .FirstOrDefaultAsync(context.HttpContext.RequestAborted);

            if (user == null || user.DeletedAt != null || !user.IsActive ||
                !string.Equals(user.SecurityStamp, stamp, StringComparison.Ordinal))
                context.Fail("La sesión ya no es válida.");
        }
    };
});

builder.Services.AddResponseCompression(options =>
{
    options.Providers.Add<Microsoft.AspNetCore.ResponseCompression.BrotliCompressionProvider>();
    options.Providers.Add<Microsoft.AspNetCore.ResponseCompression.GzipCompressionProvider>();
    options.EnableForHttps = true;
});

var corsOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>();
var corsEnabled = corsOrigins is { Length: > 0 };
if (corsEnabled)
{
    builder.Services.AddCors(options =>
    {
        options.AddDefaultPolicy(policy =>
        {
            policy.WithOrigins(corsOrigins!)
                  .AllowAnyHeader()
                  .AllowAnyMethod()
                  .AllowCredentials();
        });
    });
}

builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto | ForwardedHeaders.XForwardedHost;
    if (builder.Configuration.GetValue("ReverseProxy:TrustAll", false))
    {
        options.KnownNetworks.Clear();
        options.KnownProxies.Clear();
    }
});

static string GetClientIp(HttpContext context)
{
    var ip = context.Connection.RemoteIpAddress;
    if (ip == null) return "unknown";
    return ip.IsIPv4MappedToIPv6 ? ip.MapToIPv4().ToString() : ip.ToString();
}

builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (ctx, token) =>
    {
        ctx.HttpContext.Response.StatusCode = StatusCodes.Status429TooManyRequests;
        ctx.HttpContext.Response.Headers.RetryAfter = "60";
        ctx.HttpContext.Response.ContentType = "application/problem+json";
        await ctx.HttpContext.Response.WriteAsJsonAsync(new
        {
            title = "Demasiadas solicitudes",
            status = 429,
            detail = "Has superado el límite de intentos. Espera un minuto e intenta de nuevo."
        }, token);
    };

    var authLimit = Math.Max(1, builder.Configuration.GetValue("RateLimiting:AuthPermitLimit", 10));

    options.AddPolicy("Auth", context =>
    {
        var ip = GetClientIp(context);
        var path = context.Request.Path.Value?.ToLowerInvariant() ?? string.Empty;
        return RateLimitPartition.GetSlidingWindowLimiter($"{ip}:{path}", _ => new SlidingWindowRateLimiterOptions
        {
            PermitLimit = authLimit,
            Window = TimeSpan.FromMinutes(1),
            SegmentsPerWindow = 6,
            QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
            QueueLimit = 0,
            AutoReplenishment = true
        });
    });

    options.AddPolicy("Admin", context =>
    {
        var userId = context.User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
        var key = !string.IsNullOrEmpty(userId) ? $"user:{userId}" : $"ip:{GetClientIp(context)}";
        return RateLimitPartition.GetSlidingWindowLimiter(key, _ => new SlidingWindowRateLimiterOptions
        {
            PermitLimit = 120,
            Window = TimeSpan.FromMinutes(1),
            SegmentsPerWindow = 6,
            QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
            QueueLimit = 0,
            AutoReplenishment = true
        });
    });

    options.AddPolicy("Catalog", context =>
    {
        var ip = GetClientIp(context);
        return RateLimitPartition.GetSlidingWindowLimiter($"catalog:{ip}", _ => new SlidingWindowRateLimiterOptions
        {
            PermitLimit = 240,
            Window = TimeSpan.FromMinutes(1),
            SegmentsPerWindow = 6,
            QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
            QueueLimit = 0,
            AutoReplenishment = true
        });
    });
});

var app = builder.Build();

app.UseForwardedHeaders();
app.UseResponseCompression();
app.UseMiddleware<ExceptionHandlingMiddleware>();
app.UseMiddleware<SecurityHeadersMiddleware>();

// CORS debe ir antes de los archivos estáticos para que el panel pueda leer las
// imágenes mediante canvas (edición/recorte) desde otro origen en desarrollo.
if (corsEnabled)
    app.UseCors();

var uploadsPath = Path.Combine(app.Environment.ContentRootPath, "uploads");
Directory.CreateDirectory(uploadsPath);
var uploadsContentTypes = new FileExtensionContentTypeProvider();
uploadsContentTypes.Mappings.Clear();
uploadsContentTypes.Mappings[".jpg"] = "image/jpeg";
uploadsContentTypes.Mappings[".jpeg"] = "image/jpeg";
uploadsContentTypes.Mappings[".png"] = "image/png";
uploadsContentTypes.Mappings[".webp"] = "image/webp";

app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new PhysicalFileProvider(uploadsPath),
    RequestPath = "/uploads",
    ContentTypeProvider = uploadsContentTypes,
    ServeUnknownFileTypes = false,
    OnPrepareResponse = ctx =>
    {
        ctx.Context.Response.Headers["X-Content-Type-Options"] = "nosniff";
        ctx.Context.Response.Headers["Content-Disposition"] = "inline";
        ctx.Context.Response.Headers["Content-Security-Policy"] = "default-src 'none'; sandbox";
    }
});

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}
else
{
    app.UseHsts();
    app.UseHttpsRedirection();
}

app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

using (var scope = app.Services.CreateScope())
{
    var seeder = scope.ServiceProvider.GetRequiredService<IDatabaseSeeder>();
    await seeder.SeedAsync();
    if (app.Environment.IsDevelopment())
        await seeder.SeedDemoDataAsync();
}

app.Run();

public partial class Program { }
