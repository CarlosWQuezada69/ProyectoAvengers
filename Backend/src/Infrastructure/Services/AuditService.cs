using Microsoft.EntityFrameworkCore;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Infrastructure.Persistence;
using ProyectoAvengers.Shared.DTOs;
using ProyectoAvengers.Shared.DTOs.Admin;

namespace ProyectoAvengers.Infrastructure.Services;

public class AuditService : IAuditService
{
    private readonly AppDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public AuditService(AppDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<PaginatedResponse<AuditLogDto>> GetAuditLogsAsync(Guid? userId, string? entityName,
        DateTime? from, DateTime? to, int page = 1, int pageSize = 20, CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var actorId = _currentUser.GetUserId();
        if (actorId == null)
            return new PaginatedResponse<AuditLogDto> { Data = [], Page = page, PageSize = pageSize, TotalCount = 0 };

        var actorLevel = await _context.UserRoles
            .AsNoTracking()
            .Where(ur => ur.UserId == actorId.Value)
            .Select(ur => ur.Role.HierarchyLevel)
            .OrderByDescending(l => l)
            .FirstOrDefaultAsync(ct);

        if (actorLevel <= 0)
            return new PaginatedResponse<AuditLogDto> { Data = [], Page = page, PageSize = pageSize, TotalCount = 0 };

        var query = _context.AuditLogs
            .AsNoTracking()
            .Include(a => a.User).ThenInclude(u => u!.UserRoles).ThenInclude(ur => ur.Role)
            .Where(a => a.UserId == null ||
                        a.UserId == actorId.Value ||
                        (a.User != null && a.User.UserRoles.All(ur => ur.Role.HierarchyLevel < actorLevel)))
            .AsQueryable();

        if (userId.HasValue)
            query = query.Where(a => a.UserId == userId);

        if (!string.IsNullOrWhiteSpace(entityName))
            query = query.Where(a => a.EntityName == entityName);

        if (from.HasValue)
        {
            var fromUtc = UtcDateTimeUtils.Normalize(from.Value);
            query = query.Where(a => a.CreatedAt >= fromUtc);
        }

        if (to.HasValue)
        {
            var toUtc = UtcDateTimeUtils.Normalize(to.Value);
            // Los filtros de fecha del panel envían solo el día (00:00); incluir todo ese día.
            if (toUtc.TimeOfDay == TimeSpan.Zero)
                toUtc = toUtc.AddDays(1).AddTicks(-1);
            query = query.Where(a => a.CreatedAt <= toUtc);
        }

        var totalCount = await query.CountAsync(ct);

        var items = await query
            .OrderByDescending(a => a.CreatedAt)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(a => new AuditLogDto
            {
                Id = a.Id,
                UserId = a.UserId,
                UserName = a.User != null ? a.User.FirstName + " " + a.User.LastName : null,
                Action = a.Action,
                EntityName = a.EntityName,
                EntityId = a.EntityId,
                Changes = a.Changes,
                IpAddress = a.IpAddress,
                CreatedAt = a.CreatedAt
            })
            .ToListAsync(ct);

        return new PaginatedResponse<AuditLogDto>
        {
            Data = items,
            Page = page,
            PageSize = pageSize,
            TotalCount = totalCount
        };
    }
}
