using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using ProyectoAvengers.Api.Authorization;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Domain.Entities;
using ProyectoAvengers.Infrastructure.Persistence;
using ProyectoAvengers.Shared.DTOs.Admin;

namespace ProyectoAvengers.Api.Controllers;

[EnableRateLimiting("Admin")]
public class RolesController : AdminBaseController
{
    private readonly AppDbContext _context;
    private readonly ICurrentUserService _currentUser;

    public RolesController(AppDbContext context, ICurrentUserService currentUser)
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

    private async Task<HashSet<string>> GetCurrentUserPermissionCodesAsync()
    {
        var userId = _currentUser.GetUserId();
        if (!userId.HasValue) return new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        var codes = await _context.UserRoles
            .AsNoTracking()
            .Where(ur => ur.UserId == userId.Value)
            .SelectMany(ur => ur.Role.RolePermissions)
            .Select(rp => rp.Permission.Code)
            .Distinct()
            .ToListAsync();

        return new HashSet<string>(codes, StringComparer.OrdinalIgnoreCase);
    }

    private ProblemDetails Forbidden(string detail) => new()
    {
        Title = "Acceso denegado",
        Status = StatusCodes.Status403Forbidden,
        Detail = detail
    };

    private ProblemDetails Invalid(string detail) => new()
    {
        Title = "Solicitud inválida",
        Status = StatusCodes.Status400BadRequest,
        Detail = detail
    };

    private ProblemDetails Conflict(string title, string detail) => new()
    {
        Title = title,
        Status = StatusCodes.Status409Conflict,
        Detail = detail
    };

    [HttpGet("roles")]
    [RequirePermission("roles.view")]
    public async Task<ActionResult<List<RoleDto>>> GetRoles()
    {
        var currentLevel = await GetCurrentUserLevelAsync();

        var roles = await _context.Roles
            .AsNoTracking()
            .Include(r => r.RolePermissions)
            .Include(r => r.UserRoles).ThenInclude(ur => ur.User)
            .Where(r => r.HierarchyLevel <= currentLevel)
            .OrderBy(r => r.HierarchyLevel)
            .ThenBy(r => r.Name)
            .ToListAsync();

        return Ok(roles.Select(r =>
        {
            // Solo los usuarios activos (no eliminados lógicamente) cuentan como asignados.
            var activeUsers = r.UserRoles
                .Where(ur => ur.User is { DeletedAt: null })
                .Select(ur => new UserBriefDto
                {
                    Id = ur.User.Id,
                    Name = $"{ur.User.FirstName} {ur.User.LastName}".Trim(),
                    Email = ur.User.Email
                })
                .ToList();

            return new RoleDto
            {
                Id = r.Id,
                Name = r.Name,
                Description = r.Description,
                HierarchyLevel = r.HierarchyLevel,
                PermissionIds = r.RolePermissions.Select(rp => rp.PermissionId).ToList(),
                UserCount = activeUsers.Count,
                Users = activeUsers
            };
        }).ToList());
    }

    [HttpGet("permissions")]
    [RequirePermission("roles.view")]
    public async Task<ActionResult<List<PermissionDto>>> GetPermissions()
    {
        // Solo se exponen los permisos que el actor ya posee: no se pueden delegar
        // permisos superiores ni descubrir el catálogo completo.
        var allowedCodes = await GetCurrentUserPermissionCodesAsync();

        var permissions = await _context.Permissions
            .AsNoTracking()
            .OrderBy(p => p.Module)
            .ThenBy(p => p.Action)
            .ToListAsync();

        return Ok(permissions
            .Where(p => allowedCodes.Contains(p.Code))
            .Select(p => new PermissionDto
            {
                Id = p.Id,
                Code = p.Code,
                Module = p.Module,
                Action = p.Action,
                Description = p.Description
            }).ToList());
    }

    private async Task<string?> ValidatePermissionIdsAsync(List<Guid> permissionIds)
    {
        if (permissionIds.Count == 0)
            return "Debe asignar al menos un permiso al rol.";

        var permissions = await _context.Permissions
            .AsNoTracking()
            .Where(p => permissionIds.Contains(p.Id))
            .Select(p => new { p.Id, p.Code })
            .ToListAsync();

        if (permissions.Count != permissionIds.Count)
            return "Uno o más permisos seleccionados no existen.";

        var allowedCodes = await GetCurrentUserPermissionCodesAsync();
        if (permissions.Any(p => !allowedCodes.Contains(p.Code)))
            return "No puedes asignar permisos que tu propio usuario no posee.";

        return null;
    }

    [HttpPost("roles")]
    [RequirePermission("roles.create")]
    public async Task<ActionResult<RoleDto>> CreateRole([FromBody] CreateRoleRequest request)
    {
        var currentLevel = await GetCurrentUserLevelAsync();
        if (currentLevel <= 1)
            return StatusCode(StatusCodes.Status403Forbidden, Forbidden("No tienes jerarquía suficiente para crear roles."));

        var name = request.Name.Trim();
        var nameLower = name.ToLower();
        if (await _context.Roles.AnyAsync(r => r.Name.ToLower() == nameLower))
            return Conflict(Conflict("Rol duplicado", "Ya existe un rol con ese nombre."));

        var permissionIds = request.PermissionIds?.Distinct().ToList() ?? new List<Guid>();
        var permissionError = await ValidatePermissionIdsAsync(permissionIds);
        if (permissionError != null)
            return BadRequest(Invalid(permissionError));

        // El rol creado siempre queda estrictamente por debajo del actor para evitar escalada.
        var hierarchyLevel = Math.Max(1, currentLevel - 1);
        var role = new Role(name, request.Description, hierarchyLevel);
        role.AssignPermissions(permissionIds);

        _context.Roles.Add(role);
        _context.AuditLogs.Add(new AuditLog(_currentUser.GetUserId(), "ROLE_CREATED", "Role", role.Id,
            JsonSerializer.Serialize(new
            {
                role.Name,
                role.HierarchyLevel,
                permissionIds,
                actorLevel = currentLevel
            }), _currentUser.GetIpAddress()));

        try
        {
            await _context.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            return Conflict(Conflict("Rol duplicado", "Ya existe un rol con ese nombre o permisos duplicados."));
        }

        return Ok(new RoleDto
        {
            Id = role.Id,
            Name = role.Name,
            Description = role.Description,
            HierarchyLevel = role.HierarchyLevel,
            PermissionIds = role.RolePermissions.Select(rp => rp.PermissionId).ToList()
        });
    }

    [HttpPut("roles/{id:guid}")]
    [RequirePermission("roles.update")]
    public async Task<ActionResult<RoleDto>> UpdateRole(Guid id, [FromBody] UpdateRoleRequest request)
    {
        var currentLevel = await GetCurrentUserLevelAsync();

        var role = await _context.Roles.AsTracking().FirstOrDefaultAsync(r => r.Id == id);
        if (role == null)
            return NotFound();

        if (role.HierarchyLevel >= currentLevel)
            return StatusCode(StatusCodes.Status403Forbidden,
                Forbidden("No puedes modificar un rol de nivel igual o superior al tuyo."));

        var name = request.Name.Trim();
        var nameLower = name.ToLower();
        if (await _context.Roles.AnyAsync(r => r.Name.ToLower() == nameLower && r.Id != id))
            return Conflict(Conflict("Rol duplicado", "Ya existe otro rol con ese nombre."));

        var previousName = role.Name;
        var previousDescription = role.Description;

        role.UpdateDetails(name, request.Description);

        _context.AuditLogs.Add(new AuditLog(_currentUser.GetUserId(), "ROLE_UPDATED", "Role", role.Id,
            JsonSerializer.Serialize(new
            {
                before = new { name = previousName, description = previousDescription },
                after = new { name = role.Name, description = role.Description }
            }), _currentUser.GetIpAddress()));

        try
        {
            await _context.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            return Conflict(Conflict("Rol duplicado", "Ya existe otro rol con ese nombre."));
        }

        return Ok(new RoleDto
        {
            Id = role.Id,
            Name = role.Name,
            Description = role.Description,
            HierarchyLevel = role.HierarchyLevel
        });
    }

    [HttpDelete("roles/{id:guid}")]
    [RequirePermission("roles.delete")]
    public async Task<ActionResult> DeleteRole(Guid id)
    {
        var currentLevel = await GetCurrentUserLevelAsync();

        var role = await _context.Roles
            .AsTracking()
            .IgnoreQueryFilters()
            .Include(r => r.UserRoles).ThenInclude(ur => ur.User)
            .FirstOrDefaultAsync(r => r.Id == id);

        if (role == null)
            return NotFound();

        if (role.HierarchyLevel >= currentLevel)
            return StatusCode(StatusCodes.Status403Forbidden,
                Forbidden("No puedes eliminar un rol de nivel igual o superior al tuyo."));

        // Regla: solo los usuarios activos (no eliminados lógicamente) bloquean el borrado.
        if (role.HasActiveUsersAssigned())
            return Conflict(Conflict("Rol en uso",
                "No se puede eliminar el rol porque tiene usuarios activos asignados."));

        // Regla: las asignaciones de usuarios eliminados lógicamente son huérfanas
        // y se purgan automáticamente para que nunca bloqueen el borrado del rol.
        var orphanAssignments = role.UserRoles
            .Where(ur => ur.User is not { DeletedAt: null })
            .ToList();
        _context.UserRoles.RemoveRange(orphanAssignments);

        _context.AuditLogs.Add(new AuditLog(_currentUser.GetUserId(), "ROLE_DELETED", "Role", role.Id,
            JsonSerializer.Serialize(new
            {
                role.Name,
                role.HierarchyLevel,
                permissionIds = role.RolePermissions.Select(rp => rp.PermissionId).ToList()
            }), _currentUser.GetIpAddress()));

        _context.Roles.Remove(role);
        await _context.SaveChangesAsync();

        return NoContent();
    }

    [HttpPut("roles/{id:guid}/permissions")]
    [RequirePermission("roles.update")]
    public async Task<ActionResult> AssignPermissions(Guid id, [FromBody] AssignPermissionsRequest request)
    {
        var currentLevel = await GetCurrentUserLevelAsync();

        var role = await _context.Roles
            .AsTracking()
            .Include(r => r.RolePermissions)
            .FirstOrDefaultAsync(r => r.Id == id);

        if (role == null)
            return NotFound();

        if (role.HierarchyLevel >= currentLevel)
            return StatusCode(StatusCodes.Status403Forbidden,
                Forbidden("No puedes modificar permisos de un rol de nivel igual o superior al tuyo."));

        var permissionIds = request.PermissionIds.Distinct().ToList();
        var permissionError = await ValidatePermissionIdsAsync(permissionIds);
        if (permissionError != null)
            return BadRequest(Invalid(permissionError));

        var previousPermissionIds = role.RolePermissions.Select(rp => rp.PermissionId).ToList();
        role.AssignPermissions(permissionIds);

        _context.AuditLogs.Add(new AuditLog(_currentUser.GetUserId(), "ROLE_PERMISSIONS_UPDATED", "Role", role.Id,
            JsonSerializer.Serialize(new
            {
                before = previousPermissionIds,
                after = permissionIds
            }), _currentUser.GetIpAddress()));

        try
        {
            await _context.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            return Conflict(Conflict("Conflicto", "No se pudieron actualizar los permisos del rol."));
        }

        return NoContent();
    }
}
