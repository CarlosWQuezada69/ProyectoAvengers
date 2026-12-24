using Microsoft.EntityFrameworkCore;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Application.Mapping;
using ProyectoAvengers.Domain.Entities;
using ProyectoAvengers.Domain.Exceptions;
using ProyectoAvengers.Infrastructure.Persistence;
using ProyectoAvengers.Shared.DTOs;
using ProyectoAvengers.Shared.DTOs.Admin;

namespace ProyectoAvengers.Infrastructure.Services;

public class UserService : IUserService
{
    private readonly AppDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public UserService(AppDbContext context, ICurrentUserService currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    private async Task<int> GetCurrentUserLevelAsync()
    {
        var userId = _currentUser.GetUserId();
        if (!userId.HasValue) return 0;

        return await _context.UserRoles
            .AsNoTracking()
            .Where(ur => ur.UserId == userId.Value)
            .Select(ur => ur.Role.HierarchyLevel)
            .OrderByDescending(l => l)
            .FirstOrDefaultAsync();
    }

    private async Task<int> GetMaxRoleLevelAsync()
        => await _context.Roles.AsNoTracking().MaxAsync(r => (int?)r.HierarchyLevel) ?? 100;

    private static bool CanManageUser(int currentLevel, int targetLevel, bool isSelf = false)
        => isSelf || targetLevel < currentLevel;

    private static int GetHighestRoleLevel(User user) =>
        user.UserRoles.Count == 0
            ? 0
            : user.UserRoles.Max(ur => ur.Role.HierarchyLevel);

    private async Task<bool> IsLastActiveTopLevelUserAsync(User user, int maxLevel, CancellationToken ct)
    {
        if (!user.IsActive || GetHighestRoleLevel(user) < maxLevel)
            return false;

        return !await _context.Users
            .AsNoTracking()
            .IgnoreQueryFilters()
            .AnyAsync(u => u.Id != user.Id && u.DeletedAt == null && u.IsActive &&
                           u.UserRoles.Any(ur => ur.Role.HierarchyLevel >= maxLevel), ct);
    }

    private async Task RevokeUserTokensAsync(Guid userId, string reason, CancellationToken ct)
    {
        var tokens = await _context.RefreshTokens
            .AsTracking()
            .Where(rt => rt.UserId == userId && rt.RevokedAt == null)
            .ToListAsync(ct);
        foreach (var token in tokens)
            token.Revoke(reason);
    }

    public async Task<PaginatedResponse<UserDto>> ListAsync(string? search, Guid? roleId, bool? isActive, int page, int pageSize)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var currentLevel = await GetCurrentUserLevelAsync();
        var currentUserId = _currentUser.GetUserId();

        var query = _context.Users
            .AsNoTracking()
            .Include(u => u.UserRoles).ThenInclude(ur => ur.Role)
            .Where(u => u.DeletedAt == null)
            .Where(u => u.UserRoles.All(ur => ur.Role.HierarchyLevel < currentLevel) ||
                        (currentUserId.HasValue && u.Id == currentUserId.Value))
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
            query = query.Where(u =>
                u.FirstName.Contains(search) || u.LastName.Contains(search) || u.Email.Contains(search));

        if (roleId.HasValue)
            query = query.Where(u => u.UserRoles.Any(ur => ur.RoleId == roleId.Value));

        if (isActive.HasValue)
            query = query.Where(u => u.IsActive == isActive.Value);

        var totalCount = await query.CountAsync();

        var items = await query
            .OrderByDescending(u => u.CreatedAt)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();

        return new PaginatedResponse<UserDto>
        {
            Data = items.Select(u => u.ToDto()).ToList(),
            Page = page,
            PageSize = pageSize,
            TotalCount = totalCount
        };
    }

    public async Task<UserDto?> GetByIdAsync(Guid id)
    {
        var currentLevel = await GetCurrentUserLevelAsync();
        var currentUserId = _currentUser.GetUserId();

        var user = await _context.Users
            .AsNoTracking()
            .Include(u => u.UserRoles).ThenInclude(ur => ur.Role)
            .FirstOrDefaultAsync(u => u.Id == id && u.DeletedAt == null);

        if (user == null) return null;
        var isSelf = currentUserId.HasValue && currentUserId.Value == user.Id;
        if (!CanManageUser(currentLevel, GetHighestRoleLevel(user), isSelf)) return null;

        return user.ToDto();
    }

    public async Task<UserDto> CreateAsync(CreateUserRequest request)
    {
        var currentLevel = await GetCurrentUserLevelAsync();
        if (currentLevel <= 1)
            throw new BusinessRuleException("No tienes jerarquía suficiente para crear usuarios.", 403);

        var roleIds = request.RoleIds?.Distinct().ToList() ?? new List<Guid>();
        if (roleIds.Count == 0)
            throw new BusinessRuleException("Debe asignar al menos un rol al usuario.");

        var existingRoleCount = await _context.Roles
            .AsNoTracking()
            .CountAsync(r => roleIds.Contains(r.Id));

        if (existingRoleCount != roleIds.Count)
            throw new BusinessRuleException("Uno o más roles seleccionados no existen.");

        var hasUnassignableRole = await _context.Roles
            .AsNoTracking()
            .AnyAsync(r => roleIds.Contains(r.Id) && r.HierarchyLevel >= currentLevel);

        if (hasUnassignableRole)
            throw new BusinessRuleException("No tienes permiso para asignar roles de nivel igual o superior al tuyo.", 403);

        var normalizedEmail = request.Email.Trim().ToLowerInvariant();

        if (await _context.Users.IgnoreQueryFilters()
                .AnyAsync(u => u.Email.ToLower() == normalizedEmail))
            throw new BusinessRuleException("El correo electrónico ya está registrado.", 409);

        var user = new User(
            request.FirstName.Trim(),
            request.LastName.Trim(),
            normalizedEmail,
            BCrypt.Net.BCrypt.HashPassword(request.Password),
            string.IsNullOrWhiteSpace(request.Phone) ? null : request.Phone.Trim());

        user.AssignRoles(roleIds);

        _context.Users.Add(user);
        try
        {
            await _context.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            throw new BusinessRuleException("El correo electrónico ya está registrado.", 409);
        }

        return (await GetByIdAsync(user.Id))!;
    }

    public async Task<UserDto?> UpdateAsync(Guid id, UpdateUserRequest request)
    {
        var currentLevel = await GetCurrentUserLevelAsync();
        var currentUserId = _currentUser.GetUserId();

        var user = await _context.Users
            .AsTracking()
            .Include(u => u.UserRoles).ThenInclude(ur => ur.Role)
            .FirstOrDefaultAsync(u => u.Id == id && u.DeletedAt == null);

        if (user == null) return null;

        var isSelf = currentUserId.HasValue && currentUserId.Value == user.Id;
        var targetLevel = GetHighestRoleLevel(user);

        if (isSelf)
        {
            if (request.IsActive != user.IsActive)
                throw new BusinessRuleException("No puedes cambiar tu propio estado de activación.", 400);
        }
        else if (!CanManageUser(currentLevel, targetLevel))
        {
            throw new BusinessRuleException("No puedes modificar a un usuario de nivel igual o superior al tuyo.", 403);
        }

        if (user.IsActive && !request.IsActive)
        {
            var maxLevel = await GetMaxRoleLevelAsync();
            if (await IsLastActiveTopLevelUserAsync(user, maxLevel, default))
                throw new BusinessRuleException("No se puede desactivar al último administrador de máximo nivel activo.", 409);

            await RevokeUserTokensAsync(user.Id, "user_deactivated", default);
        }

        user.UpdateDetails(
            request.FirstName.Trim(),
            request.LastName.Trim(),
            string.IsNullOrWhiteSpace(request.Phone) ? null : request.Phone.Trim(),
            request.IsActive);

        await _context.SaveChangesAsync();
        return user.ToDto();
    }

    public async Task<bool> DeleteAsync(Guid id)
    {
        var currentUserId = _currentUser.GetUserId();
        if (currentUserId == id)
            throw new BusinessRuleException("No puedes eliminar tu propio usuario.", 400);

        var currentLevel = await GetCurrentUserLevelAsync();

        var user = await _context.Users
            .AsTracking()
            .Include(u => u.UserRoles).ThenInclude(ur => ur.Role)
            .FirstOrDefaultAsync(u => u.Id == id && u.DeletedAt == null);

        if (user == null) return false;

        if (!CanManageUser(currentLevel, GetHighestRoleLevel(user)))
            throw new BusinessRuleException("No puedes eliminar a un usuario de nivel igual o superior al tuyo.", 403);

        var maxLevel = await GetMaxRoleLevelAsync();
        if (await IsLastActiveTopLevelUserAsync(user, maxLevel, default))
            throw new BusinessRuleException("No se puede eliminar al último administrador de máximo nivel activo.", 409);

        await RevokeUserTokensAsync(user.Id, "user_deleted", default);

        // Un usuario eliminado no debe bloquear el borrado de sus roles.
        user.AssignRoles(Array.Empty<Guid>());
        user.SoftDelete();
        await _context.SaveChangesAsync();
        return true;
    }

    public async Task<bool> AssignRolesAsync(Guid id, AssignRolesRequest request)
    {
        var currentLevel = await GetCurrentUserLevelAsync();
        var currentUserId = _currentUser.GetUserId();

        if (currentUserId == id)
            throw new BusinessRuleException("No puedes modificar tus propios roles.", 403);

        var user = await _context.Users
            .AsTracking()
            .Include(u => u.UserRoles).ThenInclude(ur => ur.Role)
            .FirstOrDefaultAsync(u => u.Id == id && u.DeletedAt == null);

        if (user == null) return false;

        if (!CanManageUser(currentLevel, GetHighestRoleLevel(user)))
            throw new BusinessRuleException("No puedes gestionar roles de un usuario de nivel igual o superior al tuyo.", 403);

        var roleIds = request.RoleIds.Distinct().ToList();
        if (roleIds.Count == 0)
            throw new BusinessRuleException("Debe asignar al menos un rol al usuario.");

        var existingRoleCount = await _context.Roles
            .AsNoTracking()
            .CountAsync(r => roleIds.Contains(r.Id));

        if (existingRoleCount != roleIds.Count)
            throw new BusinessRuleException("Uno o más roles seleccionados no existen.");

        var hasUnassignableRole = await _context.Roles
            .AsNoTracking()
            .AnyAsync(r => roleIds.Contains(r.Id) && r.HierarchyLevel >= currentLevel);

        if (hasUnassignableRole)
            throw new BusinessRuleException("No tienes permiso para asignar roles de nivel igual o superior al tuyo.", 403);

        var maxLevel = await GetMaxRoleLevelAsync();
        var losesTopLevel = GetHighestRoleLevel(user) >= maxLevel &&
            !await _context.Roles.AsNoTracking()
                .AnyAsync(r => roleIds.Contains(r.Id) && r.HierarchyLevel >= maxLevel);

        if (losesTopLevel && await IsLastActiveTopLevelUserAsync(user, maxLevel, default))
            throw new BusinessRuleException("No se puede retirar el rol de máximo nivel al último administrador activo.", 409);

        user.AssignRoles(roleIds);
        await RevokeUserTokensAsync(user.Id, "roles_changed", default);

        await _context.SaveChangesAsync();
        return true;
    }
}
