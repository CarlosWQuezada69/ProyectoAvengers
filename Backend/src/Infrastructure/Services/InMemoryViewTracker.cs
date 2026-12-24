using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Domain;
using ProyectoAvengers.Infrastructure.Persistence;

namespace ProyectoAvengers.Infrastructure.Services;

public class InMemoryViewTracker : IViewTracker
{
    private readonly ConcurrentDictionary<string, int> _productViews = new();
    private readonly ConcurrentDictionary<string, int> _pageViews = new();
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly SemaphoreSlim _flushLock = new(1, 1);

    public InMemoryViewTracker(IServiceScopeFactory scopeFactory)
    {
        _scopeFactory = scopeFactory;
    }

    private static string BuildKey(string id, DateOnly date) => $"{id}{char.MinValue}{date:yyyy-MM-dd}";

    private static bool TryParseKey(string key, out string id, out DateOnly date)
    {
        id = string.Empty;
        date = default;
        var separator = key.LastIndexOf(char.MinValue);
        if (separator <= 0 || separator >= key.Length - 1)
            return false;

        id = key[..separator];
        return DateOnly.TryParseExact(key[(separator + 1)..], "yyyy-MM-dd",
            System.Globalization.CultureInfo.InvariantCulture,
            System.Globalization.DateTimeStyles.None, out date);
    }

    public void TrackView(Guid productId)
    {
        var key = BuildKey(productId.ToString("N"), BusinessClock.Today);
        _productViews.AddOrUpdate(key, 1, (_, count) => count + 1);
    }

    public void TrackPageView(string pageKey)
    {
        var key = BuildKey(pageKey, BusinessClock.Today);
        _pageViews.AddOrUpdate(key, 1, (_, count) => count + 1);
    }

    public async Task FlushAsync(CancellationToken ct = default)
    {
        await _flushLock.WaitAsync(ct);
        try
        {
            var hasProductViews = !_productViews.IsEmpty;
            var hasPageViews = !_pageViews.IsEmpty;

            if (!hasProductViews && !hasPageViews)
                return;

            var productSnapshot = new Dictionary<string, int>(_productViews);
            var pageSnapshot = new Dictionary<string, int>(_pageViews);

            using var scope = _scopeFactory.CreateScope();
            var context = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            if (hasProductViews)
            {
                foreach (var (key, count) in productSnapshot)
                {
                    if (!TryParseKey(key, out var id, out var date) ||
                        !Guid.TryParseExact(id, "N", out var productId))
                        continue;

                    await context.Database.ExecuteSqlRawAsync(
                        """
                        INSERT INTO product_stats_daily (product_id, date, views, purchases)
                        VALUES ({0}, {1}, {2}, 0)
                        ON CONFLICT (product_id, date)
                        DO UPDATE SET views = product_stats_daily.views + {2}
                        """,
                        new object[] { productId, date, count },
                        ct);
                }

                foreach (var key in productSnapshot.Keys)
                {
                    if (_productViews.TryGetValue(key, out var current))
                    {
                        var remaining = current - productSnapshot[key];
                        if (remaining <= 0)
                            _productViews.TryRemove(key, out _);
                        else
                            _productViews.TryUpdate(key, remaining, current);
                    }
                }
            }

            if (hasPageViews)
            {
                foreach (var (key, count) in pageSnapshot)
                {
                    if (!TryParseKey(key, out var pageKey, out var date) ||
                        string.IsNullOrWhiteSpace(pageKey))
                        continue;

                    await context.Database.ExecuteSqlRawAsync(
                        """
                        INSERT INTO page_view_daily (page_key, date, views)
                        VALUES ({0}, {1}, {2})
                        ON CONFLICT (page_key, date)
                        DO UPDATE SET views = page_view_daily.views + {2}
                        """,
                        new object[] { pageKey, date, count },
                        ct);
                }

                foreach (var key in pageSnapshot.Keys)
                {
                    if (_pageViews.TryGetValue(key, out var current))
                    {
                        var remaining = current - pageSnapshot[key];
                        if (remaining <= 0)
                            _pageViews.TryRemove(key, out _);
                        else
                            _pageViews.TryUpdate(key, remaining, current);
                    }
                }
            }
        }
        finally
        {
            _flushLock.Release();
        }
    }
}
