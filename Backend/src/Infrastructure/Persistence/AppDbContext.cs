using System.Collections.Concurrent;
using System.Reflection;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Domain.Entities;

namespace ProyectoAvengers.Infrastructure.Persistence;

public class AppDbContext : DbContext
{
    private readonly ICurrentUserService _currentUserService;
    private static readonly ConcurrentDictionary<Type, Dictionary<string, PropertyInfo>> PropertyCache = new();

    private static readonly HashSet<string> AuditExcludedProperties = new(StringComparer.Ordinal)
    {
        "RowVersion", "ConcurrencyStamp", "UpdatedAt", "UpdatedByUserId", "SecurityStamp"
    };

    private static readonly HashSet<string> SensitiveProperties = new(StringComparer.OrdinalIgnoreCase)
    {
        "PasswordHash", "Token", "SecurityStamp", "Password", "NewPassword", "RefreshToken",
        "Config", "StructuredData"
    };

    private static readonly HashSet<string> EmailProperties = new(StringComparer.OrdinalIgnoreCase)
    {
        "Email", "NewEmail"
    };

    private static readonly HashSet<string> PhoneProperties = new(StringComparer.OrdinalIgnoreCase)
    {
        "Phone", "ContactPhone"
    };

    private static readonly HashSet<string> NameProperties = new(StringComparer.OrdinalIgnoreCase)
    {
        "FirstName", "LastName"
    };

    public AppDbContext(DbContextOptions<AppDbContext> options, ICurrentUserService currentUserService)
        : base(options)
    {
        _currentUserService = currentUserService;
    }

    public DbSet<User> Users => Set<User>();
    public DbSet<Role> Roles => Set<Role>();
    public DbSet<Permission> Permissions => Set<Permission>();
    public DbSet<RolePermission> RolePermissions => Set<RolePermission>();
    public DbSet<UserRole> UserRoles => Set<UserRole>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<PasswordResetToken> PasswordResetTokens => Set<PasswordResetToken>();
    public DbSet<EmailChangeRequest> EmailChangeRequests => Set<EmailChangeRequest>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<ProductImage> ProductImages => Set<ProductImage>();
    public DbSet<ProductRestriction> ProductRestrictions => Set<ProductRestriction>();
    public DbSet<ProductStatsDaily> ProductStatsDailies => Set<ProductStatsDaily>();
    public DbSet<PageViewDaily> PageViewDailies => Set<PageViewDaily>();
    public DbSet<SliderItem> SliderItems => Set<SliderItem>();
    public DbSet<SiteSetting> SiteSettings => Set<SiteSetting>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<AboutInfo> AboutInfos => Set<AboutInfo>();
    public DbSet<AboutGallery> AboutGalleries => Set<AboutGallery>();
    public DbSet<QuoteRecord> QuoteRecords => Set<QuoteRecord>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);

        modelBuilder.Entity<ProductRestriction>(entity =>
        {
            entity.ToTable(t => t.HasCheckConstraint(
                "CK_product_restrictions_restriction_type",
                "restriction_type IN ('AGE_MIN', 'PURCHASE_LIMIT_USER', 'PURCHASE_LIMIT_ORDER', 'AVAILABILITY_WINDOW', 'GEOGRAPHIC', 'LIMITED_STOCK')"
            ));
        });

        modelBuilder.Entity<Product>().HasQueryFilter(p => p.DeletedAt == null);
        modelBuilder.Entity<User>().HasQueryFilter(u => u.DeletedAt == null);
    }

    public override async Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        var userId = _currentUserService.GetUserId();
        var ipAddress = _currentUserService.GetIpAddress();
        var now = DateTime.UtcNow;

        foreach (var entry in ChangeTracker.Entries())
        {
            if (entry.Entity is AuditLog)
                continue;

            var entity = entry.Entity;

            switch (entry.State)
            {
                case EntityState.Added:
                    SetPropertyCached(entity, "CreatedAt", now);
                    SetPropertyCached(entity, "CreatedByUserId", userId);
                    break;

                case EntityState.Modified:
                    SetPropertyCached(entity, "UpdatedAt", now);
                    SetPropertyCached(entity, "UpdatedByUserId", userId);
                    break;

                case EntityState.Deleted:
                    if (HasPropertyCached(entity, "DeletedAt"))
                    {
                        entry.State = EntityState.Modified;
                        SetPropertyCached(entity, "DeletedAt", now);
                        SetPropertyCached(entity, "DeletedByUserId", userId);
                    }
                    break;
            }
        }

        var auditLogs = GenerateAuditLogs(userId, ipAddress, now);
        if (auditLogs.Count > 0)
            AuditLogs.AddRange(auditLogs);

        return await base.SaveChangesAsync(cancellationToken);
    }

    private List<AuditLog> GenerateAuditLogs(Guid? userId, string? ipAddress, DateTime now)
    {
        var logs = new List<AuditLog>();

        foreach (var entry in ChangeTracker.Entries())
        {
            if (entry.Entity is AuditLog)
                continue;

            if (entry.State is not (EntityState.Added or EntityState.Modified or EntityState.Deleted))
                continue;

            var action = entry.State switch
            {
                EntityState.Added => "CREATE",
                EntityState.Modified => "UPDATE",
                EntityState.Deleted => "DELETE",
                _ => null
            };

            if (action == null) continue;

            logs.Add(new AuditLog(
                userId,
                action,
                entry.Entity.GetType().Name,
                GetPrimaryKey(entry),
                SerializeChanges(entry),
                ipAddress));
        }

        return logs;
    }

    private static Dictionary<string, PropertyInfo> GetCachedProperties(object entity)
    {
        var type = entity.GetType();
        return PropertyCache.GetOrAdd(type, t =>
            t.GetProperties(BindingFlags.Public | BindingFlags.Instance)
                .Where(p => p.CanWrite)
                .ToDictionary(p => p.Name, StringComparer.Ordinal));
    }

    private static void SetPropertyCached(object entity, string propertyName, object? value)
    {
        var props = GetCachedProperties(entity);
        if (props.TryGetValue(propertyName, out var prop))
            prop.SetValue(entity, value);
    }

    private static bool HasPropertyCached(object entity, string propertyName)
    {
        var props = GetCachedProperties(entity);
        return props.ContainsKey(propertyName);
    }

    private static Guid? GetPrimaryKey(EntityEntry entry)
    {
        var key = entry.Metadata.FindPrimaryKey();
        if (key == null) return null;

        var keyValue = key.Properties
            .Select(p => entry.Property(p.Name).CurrentValue)
            .FirstOrDefault();

        return keyValue is Guid g ? g : null;
    }

    private static string? SerializeChanges(EntityEntry entry)
    {
        var changes = new Dictionary<string, object?>();

        foreach (var prop in entry.Properties)
        {
            if (entry.State == EntityState.Modified && !prop.IsModified)
                continue;

            if (AuditExcludedProperties.Contains(prop.Metadata.Name))
                continue;

            var name = prop.Metadata.Name;

            if (SensitiveProperties.Contains(name))
            {
                changes[name] = "[redacted]";
                continue;
            }

            var clrType = Nullable.GetUnderlyingType(prop.Metadata.ClrType) ?? prop.Metadata.ClrType;
            if (clrType == typeof(byte[]))
            {
                changes[name] = "[redacted]";
                continue;
            }

            var current = RedactValue(name, prop.CurrentValue);
            if (entry.State == EntityState.Added)
            {
                changes[name] = current;
            }
            else
            {
                var original = RedactValue(name, prop.OriginalValue);
                if (!Equals(prop.OriginalValue, prop.CurrentValue))
                    changes[name] = new { old = original, @new = current };
            }
        }

        return changes.Count > 0 ? JsonSerializer.Serialize(changes) : null;
    }

    /// <summary>
    /// Minimiza PII y valores sensibles en la bitácora: nunca guarda tokens,
    /// contraseñas ni correos/teléfonos/nombres completos en claro.
    /// </summary>
    private static object? RedactValue(string propertyName, object? value)
    {
        if (value is null) return null;

        if (value is string str)
        {
            if (EmailProperties.Contains(propertyName))
                return MaskEmail(str);
            if (PhoneProperties.Contains(propertyName))
                return MaskTail(str, 4);
            if (NameProperties.Contains(propertyName))
                return string.IsNullOrEmpty(str) ? str : str[..1] + "***";

            if (str.Length > 200)
                return str[..200] + "…";

            return str;
        }

        return value;
    }

    private static string MaskEmail(string value)
    {
        var at = value.IndexOf('@');
        if (at <= 0) return "[redacted]";
        var local = value[..at];
        var domain = value[(at + 1)..];
        return $"{local[..1]}***@{domain}";
    }

    private static string MaskTail(string value, int visible)
    {
        if (string.IsNullOrEmpty(value)) return value;
        if (value.Length <= visible) return "***";
        return "***" + value[^visible..];
    }
}
