using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Infrastructure.BackgroundJobs;
using ProyectoAvengers.Infrastructure.Persistence;
using ProyectoAvengers.Infrastructure.Seed;
using ProyectoAvengers.Infrastructure.Services;

namespace ProyectoAvengers.Infrastructure.DependencyInjection;

public static class InfrastructureServiceRegistration
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("Default")
            ?? Environment.GetEnvironmentVariable("CONNECTIONSTRINGS__DEFAULT");

        if (string.IsNullOrWhiteSpace(connectionString))
            throw new InvalidOperationException(
                "Connection string 'Default' no está configurada. Define 'ConnectionStrings:Default' en appsettings o la variable de entorno 'CONNECTIONSTRINGS__DEFAULT'.");

        services.AddDbContext<AppDbContext>(options =>
            options.UseNpgsql(connectionString)
                   .UseQueryTrackingBehavior(QueryTrackingBehavior.NoTracking));

        services.AddScoped<IDatabaseSeeder, DatabaseSeeder>();
        services.AddSingleton(new JwtOptions(configuration));
        services.AddScoped<ITokenService, TokenService>();
        services.AddHttpContextAccessor();
        services.AddScoped<ICurrentUserService, CurrentUserService>();
        services.AddScoped<IProductService, ProductService>();
        services.AddScoped<ICategoryService, CategoryService>();
        services.AddScoped<IUserService, UserService>();
        services.AddScoped<ISliderService, SliderService>();
        services.AddScoped<IAuthService, AuthService>();
        services.AddScoped<IAccountService, AccountService>();
        services.AddScoped<ISettingsService, SettingsService>();
        services.AddScoped<IAboutService, AboutService>();
        services.AddScoped<IAuditService, AuditService>();
        services.AddScoped<IStatsService, StatsService>();
        services.AddScoped<IQuoteRegistryService, QuoteRegistryService>();

        var smtpHost = configuration["Email:SmtpHost"] ?? Environment.GetEnvironmentVariable("EMAIL_SMTP_HOST");
        var smtpPortRaw = configuration["Email:SmtpPort"] ?? Environment.GetEnvironmentVariable("EMAIL_SMTP_PORT") ?? "587";
        var smtpUser = configuration["Email:SmtpUser"] ?? Environment.GetEnvironmentVariable("EMAIL_SMTP_USER");
        var smtpPass = configuration["Email:SmtpPassword"] ?? Environment.GetEnvironmentVariable("EMAIL_SMTP_PASSWORD");
        var fromEmail = configuration["Email:FromEmail"] ?? Environment.GetEnvironmentVariable("EMAIL_FROM");
        if (string.IsNullOrWhiteSpace(fromEmail))
        {
            var businessName = configuration["Branding:DefaultBusinessName"] ?? "Pro-Avengers";
            fromEmail = $"noreply@{businessName.Replace(" ", string.Empty).ToLowerInvariant()}.local";
        }

        if (!int.TryParse(smtpPortRaw, out var smtpPort) || smtpPort <= 0 || smtpPort > 65535)
            throw new InvalidOperationException("Email:SmtpPort no es un puerto válido.");

        var smtpConfigured = !string.IsNullOrWhiteSpace(smtpHost) &&
                             !string.IsNullOrWhiteSpace(smtpUser) &&
                             !string.IsNullOrWhiteSpace(smtpPass);

        if (!smtpConfigured)
        {
            services.AddScoped<IEmailSender>(sp =>
            {
                var hostEnvironment = sp.GetRequiredService<IHostEnvironment>();
                if (hostEnvironment.IsProduction())
                    throw new InvalidOperationException(
                        "SMTP no está configurado en producción (Email:SmtpHost, Email:SmtpUser y Email:SmtpPassword). " +
                        "No se permite MockEmailSender en Production.");

                return new MockEmailSender(sp.GetRequiredService<ILogger<MockEmailSender>>());
            });
        }
        else
        {
            services.AddScoped<IEmailSender>(sp =>
                new SmtpEmailSender(smtpHost!, smtpPort, smtpUser!, smtpPass!, fromEmail,
                    sp.GetRequiredService<ILogger<SmtpEmailSender>>()));
        }

        var storagePath = configuration["FileStorage:Path"] ?? Path.Combine(Directory.GetCurrentDirectory(), "uploads");
        var storageUrl = configuration["FileStorage:Url"] ?? "/uploads";
        services.AddSingleton<IFileStorage>(new LocalFileStorage(storagePath, storageUrl));

        services.AddSingleton<IViewTracker, InMemoryViewTracker>();
        services.AddHostedService<StatsFlushJob>();

        return services;
    }
}
