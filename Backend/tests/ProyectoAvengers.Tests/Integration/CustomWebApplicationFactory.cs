using System.Collections.Concurrent;
using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Infrastructure.Persistence;

namespace ProyectoAvengers.Tests.Integration;

public class CustomWebApplicationFactory : WebApplicationFactory<Program>
{
    private const string TestJwtSecret = "TestSecretKey_AtLeast_32_Characters_Long_1234567890";

    public CustomWebApplicationFactory()
    {
        Environment.SetEnvironmentVariable("JWT_SECRET", TestJwtSecret);
        Environment.SetEnvironmentVariable("JWT_ISSUER", "ProyectoAvengers");
        Environment.SetEnvironmentVariable("JWT_AUDIENCE", "ProyectoAvengers");
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");

        builder.ConfigureAppConfiguration((context, config) =>
        {
            config.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Jwt:Secret"] = TestJwtSecret,
                ["Jwt:Issuer"] = "ProyectoAvengers",
                ["Jwt:Audience"] = "ProyectoAvengers",
                ["Jwt:ExpiryMinutes"] = "15",
                ["App:FrontendUrl"] = "http://localhost:4200",
                ["App:ApiUrl"] = "http://localhost",
                ["RateLimiting:AuthPermitLimit"] = "1000",
                ["ConnectionStrings:Default"] = "Host=localhost;Database=test;Username=postgres;Password=test"
            });
        });

        builder.ConfigureServices(services =>
        {
            // En runtimes .NET 9+ (roll-forward desde net8.0) System.Text.Json exige
            // PipeWriter.UnflushedBytes, que el TestHost 8.0.4 no implementa. Se sustituye
            // la feature de respuesta por una basada en StreamPipeWriter (compatible).
            if (Environment.Version.Major >= 9)
                services.AddSingleton<IStartupFilter, ResponseBodyFeatureCompatibilityStartupFilter>();

            services.RemoveAll<IDatabaseSeeder>();
            services.AddScoped<IDatabaseSeeder, TestDatabaseSeeder>();

            services.RemoveAll<IEmailSender>();
            services.AddSingleton<TestEmailStore>();
            services.AddScoped<IEmailSender, TestEmailSender>();

            services.RemoveAll<IHostedService>();

            services.RemoveAll<DbContextOptions<AppDbContext>>();
            services.RemoveAll<AppDbContext>();
            services.AddDbContext<AppDbContext>(options =>
                options.UseInMemoryDatabase("IntegrationTestDb"));
        });
    }
}

public sealed class ResponseBodyFeatureCompatibilityStartupFilter : IStartupFilter
{
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next)
    {
        return app =>
        {
            app.Use(async (context, nextMiddleware) =>
            {
                var original = context.Features.Get<Microsoft.AspNetCore.Http.Features.IHttpResponseBodyFeature>();
                if (original != null)
                    context.Features.Set<Microsoft.AspNetCore.Http.Features.IHttpResponseBodyFeature>(
                        new Microsoft.AspNetCore.Http.StreamResponseBodyFeature(original.Stream, original));
                await nextMiddleware();
            });
            next(app);
        };
    }
}

public class TestDatabaseSeeder : IDatabaseSeeder
{
    public Task SeedAsync(CancellationToken cancellationToken = default) => Task.CompletedTask;
    public Task SeedDemoDataAsync(CancellationToken cancellationToken = default) => Task.CompletedTask;
}

public sealed record SentEmail(string To, string Subject, string Body);

public sealed class TestEmailStore
{
    private readonly ConcurrentQueue<SentEmail> _messages = new();

    public IReadOnlyCollection<SentEmail> Messages => _messages.ToArray();

    public void Add(SentEmail message) => _messages.Enqueue(message);
}

public sealed class TestEmailSender : IEmailSender
{
    private readonly TestEmailStore _store;

    public TestEmailSender(TestEmailStore store) => _store = store;

    public Task SendAsync(string to, string subject, string body, CancellationToken cancellationToken = default)
    {
        _store.Add(new SentEmail(to, subject, body));
        return Task.CompletedTask;
    }
}
