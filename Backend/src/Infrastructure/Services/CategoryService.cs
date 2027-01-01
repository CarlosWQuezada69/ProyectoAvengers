using Microsoft.EntityFrameworkCore;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Application.Mapping;
using ProyectoAvengers.Domain.Entities;
using ProyectoAvengers.Domain.Exceptions;
using ProyectoAvengers.Infrastructure.Persistence;
using ProyectoAvengers.Infrastructure.Validation;
using ProyectoAvengers.Shared.DTOs.Admin;

namespace ProyectoAvengers.Infrastructure.Services;

public class CategoryService : ICategoryService
{
    private readonly AppDbContext _context;
    private readonly IFileStorage _fileStorage;

    public CategoryService(AppDbContext context, IFileStorage fileStorage)
    {
        _context = context;
        _fileStorage = fileStorage;
    }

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

    public async Task<CategoryDto> CreateAsync(CreateCategoryRequest request, Stream? imageStream = null,
        string? imageFileName = null, string? imageContentType = null)
    {
        var slug = request.Slug.Trim().ToLowerInvariant();

        if (await _context.Categories.AnyAsync(c => c.Slug.ToLower() == slug))
            throw new BusinessRuleException("Ya existe una categoría con ese slug.", 409);

        if (imageStream == null || string.IsNullOrWhiteSpace(imageContentType))
            throw new BusinessRuleException("La foto de la categoría es obligatoria.", 400);

        var imageUrl = await SaveImageAsync(imageStream, imageContentType);

        var category = new Category(request.ParentCategoryId, request.Name.Trim(),
            slug, request.Description, imageUrl,
            request.IsActive, request.DisplayOrder);

        _context.Categories.Add(category);
        try
        {
            await _context.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            await _fileStorage.DeleteAsync(imageUrl);
            throw new BusinessRuleException("Ya existe una categoría con ese slug.", 409);
        }

        return category.ToDto();
    }

    public async Task<CategoryDto?> UpdateAsync(Guid id, UpdateCategoryRequest request,
        Stream? imageStream = null, string? imageFileName = null, string? imageContentType = null)
    {
        var category = await _context.Categories.AsTracking().FirstOrDefaultAsync(c => c.Id == id);
        if (category == null) return null;

        var slug = request.Slug.Trim().ToLowerInvariant();

        if (await _context.Categories.AnyAsync(c => c.Id != id && c.Slug.ToLower() == slug))
            throw new BusinessRuleException("Ya existe otra categoría con ese slug.", 409);

        var imageUrl = category.ImageUrl;

        if (imageStream != null && !string.IsNullOrWhiteSpace(imageContentType))
        {
            var previousUrl = category.ImageUrl;
            imageUrl = await SaveImageAsync(imageStream, imageContentType);

            try
            {
                category.UpdateDetails(request.ParentCategoryId, request.Name.Trim(),
                    slug, request.Description, imageUrl,
                    request.IsActive, request.DisplayOrder);
                await _context.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                await _fileStorage.DeleteAsync(imageUrl);
                throw new BusinessRuleException("Ya existe otra categoría con ese slug.", 409);
            }

            if (!string.IsNullOrWhiteSpace(previousUrl))
                await _fileStorage.DeleteAsync(previousUrl);

            return category.ToDto();
        }

        if (string.IsNullOrWhiteSpace(imageUrl))
            throw new BusinessRuleException("La foto de la categoría es obligatoria.", 400);

        category.UpdateDetails(request.ParentCategoryId, request.Name.Trim(),
            slug, request.Description, imageUrl,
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

        var imageUrl = category.ImageUrl;
        _context.Categories.Remove(category);
        await _context.SaveChangesAsync();

        if (!string.IsNullOrWhiteSpace(imageUrl))
            await _fileStorage.DeleteAsync(imageUrl);

        return true;
    }

    private async Task<string> SaveImageAsync(Stream imageStream, string? imageContentType)
    {
        if (imageStream.Length == 0)
            throw new BusinessRuleException("La foto de la categoría está vacía.", 400);

        ValidatedImage validated;
        try
        {
            validated = await ImageFileValidator.ValidateAsync(
                imageStream, imageContentType, imageStream.Length);
        }
        catch (InvalidOperationException ex)
        {
            throw new BusinessRuleException(ex.Message, 400);
        }

        await using var validatedStream = new MemoryStream(validated.Bytes);
        return await _fileStorage.SaveAsync(
            validatedStream, $"category.{validated.Extension}", "categories");
    }
}
