using Microsoft.EntityFrameworkCore;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Application.Mapping;
using ProyectoAvengers.Domain.Entities;
using ProyectoAvengers.Domain.Exceptions;
using ProyectoAvengers.Infrastructure.Persistence;
using ProyectoAvengers.Shared.DTOs.Admin;

namespace ProyectoAvengers.Infrastructure.Services;

public class CategoryService : ICategoryService
{
    private readonly AppDbContext _context;

    public CategoryService(AppDbContext context) => _context = context;

    public async Task<List<CategoryDto>> ListAsync(bool includeInactive)
    {
        var query = _context.Categories
            .AsNoTracking()
            .Include(c => c.Children)
            .AsQueryable();

        if (!includeInactive)
            query = query.Where(c => c.IsActive);

        var categories = await query
            .OrderBy(c => c.DisplayOrder)
            .ThenBy(c => c.Name)
            .ToListAsync();

        return categories.Where(c => c.ParentCategoryId == null)
            .Select(c => c.ToDto())
            .ToList();
    }

    public async Task<CategoryDto?> GetBySlugAsync(string slug)
    {
        var normalized = (slug ?? string.Empty).Trim().ToLowerInvariant();
        var category = await _context.Categories
            .AsNoTracking()
            .Include(c => c.Children)
            .FirstOrDefaultAsync(c => c.Slug.ToLower() == normalized && c.IsActive);

        return category?.ToDto();
    }

    public async Task<CategoryDto> CreateAsync(CreateCategoryRequest request)
    {
        var slug = request.Slug.Trim().ToLowerInvariant();

        if (await _context.Categories.AnyAsync(c => c.Slug.ToLower() == slug))
            throw new BusinessRuleException("Ya existe una categoría con ese slug.", 409);

        var category = new Category(request.ParentCategoryId, request.Name.Trim(),
            slug, request.Description, request.ImageUrl,
            request.IsActive, request.DisplayOrder);

        _context.Categories.Add(category);
        try
        {
            await _context.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            throw new BusinessRuleException("Ya existe una categoría con ese slug.", 409);
        }

        return category.ToDto();
    }

    public async Task<CategoryDto?> UpdateAsync(Guid id, UpdateCategoryRequest request)
    {
        var category = await _context.Categories.AsTracking().FirstOrDefaultAsync(c => c.Id == id);
        if (category == null) return null;

        var slug = request.Slug.Trim().ToLowerInvariant();

        if (await _context.Categories.AnyAsync(c => c.Id != id && c.Slug.ToLower() == slug))
            throw new BusinessRuleException("Ya existe otra categoría con ese slug.", 409);

        category.UpdateDetails(request.ParentCategoryId, request.Name.Trim(),
            slug, request.Description, request.ImageUrl,
            request.IsActive, request.DisplayOrder);

        try
        {
            await _context.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            throw new BusinessRuleException("Ya existe otra categoría con ese slug.", 409);
        }

        return category.ToDto();
    }

    public async Task<bool> DeleteAsync(Guid id)
    {
        var category = await _context.Categories
            .AsTracking()
            .Include(c => c.Products)
            .FirstOrDefaultAsync(c => c.Id == id);

        if (category == null) return false;

        if (category.HasActiveProducts())
            throw new BusinessRuleException("No se puede eliminar: tiene productos activos asociados.", 409);

        _context.Categories.Remove(category);
        await _context.SaveChangesAsync();
        return true;
    }
}
