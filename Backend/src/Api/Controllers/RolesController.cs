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
            .OrderBy(r => r.Name)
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
        var permissions = await _context.Permissions
            .AsNoTracking()
            .OrderBy(p => p.Module)
            .ThenBy(p => p.Action)
            .ToListAsync();

        return Ok(permissions.Select(p => new PermissionDto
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

        var existingCount = await _context.Permissions
            .AsNoTracking()
            .CountAsync(p => permissionIds.Contains(p.Id));

        return existingCount == permissionIds.Count
            ? null
            : "Uno o más permisos seleccionados no existen.";
    }

    [HttpPost("roles")]
    [RequirePermission("roles.create")]
    public async Task<ActionResult<RoleDto>> CreateRole([FromBody] CreateRoleRequest request)
    {
        if (await _context.Roles.AnyAsync(r => r.Name == request.Name))
            return Conflict(new ProblemDetails
            {
                Title = "Rol duplicado",
                Status = 409,
                Detail = "Ya existe un rol con ese nombre."
            });

        var permissionIds = request.PermissionIds?.Distinct().ToList() ?? new List<Guid>();
        var permissionError = await ValidatePermissionIdsAsync(permissionIds);
        if (permissionError != null)
            return BadRequest(new ProblemDetails
            {
                Title = "Solicitud inválida",
                Status = 400,
                Detail = permissionError
            });

        var role = new Role(request.Name, request.Description);
        role.AssignPermissions(permissionIds);

        _context.Roles.Add(role);
        await _context.SaveChangesAsync();

        return Ok(new RoleDto
        {
            Id = role.Id,
            Name = role.Name,
            Description = role.Description,
            PermissionIds = role.RolePermissions.Select(rp => rp.PermissionId).ToList()
        });
    }

    [HttpPut("roles/{id:guid}")]
    [RequirePermission("roles.update")]
    public async Task<ActionResult<RoleDto>> UpdateRole(Guid id, [FromBody] UpdateRoleRequest request)
    {
        var role = await _context.Roles.AsTracking().FirstOrDefaultAsync(r => r.Id == id);
        if (role == null)
            return NotFound();

        if (await _context.Roles.AnyAsync(r => r.Name == request.Name && r.Id != id))
            return Conflict(new ProblemDetails
            {
                Title = "Rol duplicado",
                Status = 409,
                Detail = "Ya existe otro rol con ese nombre."
            });

        role.UpdateDetails(request.Name, request.Description);

        await _context.SaveChangesAsync();

        return Ok(new RoleDto
        {
            Id = role.Id,
            Name = role.Name,
            Description = role.Description
        });
    }

    [HttpDelete("roles/{id:guid}")]
    [RequirePermission("roles.delete")]
    public async Task<ActionResult> DeleteRole(Guid id)
    {
        var role = await _context.Roles
            .AsTracking()
            .IgnoreQueryFilters()
            .Include(r => r.UserRoles).ThenInclude(ur => ur.User)
            .FirstOrDefaultAsync(r => r.Id == id);

        if (role == null)
            return NotFound();

        // Regla: solo los usuarios activos (no eliminados lógicamente) bloquean el borrado.
        if (role.HasActiveUsersAssigned())
            return Conflict(new ProblemDetails
            {
                Title = "Rol en uso",
                Status = 409,
                Detail = "No se puede eliminar el rol porque tiene usuarios activos asignados."
            });

        // Regla: las asignaciones de usuarios eliminados lógicamente son huérfanas
        // y se purgan automáticamente para que nunca bloqueen el borrado del rol.
        var orphanAssignments = role.UserRoles
            .Where(ur => ur.User is not { DeletedAt: null })
            .ToList();
        _context.UserRoles.RemoveRange(orphanAssignments);

        _context.Roles.Remove(role);
        await _context.SaveChangesAsync();

        return NoContent();
    }

    [HttpPut("roles/{id:guid}/permissions")]
    [RequirePermission("roles.update")]
    public async Task<ActionResult> AssignPermissions(Guid id, [FromBody] AssignPermissionsRequest request)
    {
        var role = await _context.Roles
            .AsTracking()
            .Include(r => r.RolePermissions)
            .FirstOrDefaultAsync(r => r.Id == id);

        if (role == null)
            return NotFound();

        var permissionIds = request.PermissionIds.Distinct().ToList();
        var permissionError = await ValidatePermissionIdsAsync(permissionIds);
        if (permissionError != null)
            return BadRequest(new ProblemDetails
            {
                Title = "Solicitud inválida",
                Status = 400,
                Detail = permissionError
            });

        role.AssignPermissions(permissionIds);

        await _context.SaveChangesAsync();

        return NoContent();
    }
}
