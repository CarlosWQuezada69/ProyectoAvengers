using ProyectoAvengers.Shared.DTOs.Admin;

namespace ProyectoAvengers.Application.Interfaces;

public interface ICategoryService
{
    Task<List<CategoryDto>> ListAsync(bool includeInactive);
    Task<CategoryDto?> GetBySlugAsync(string slug);
    Task<CategoryDto> CreateAsync(CreateCategoryRequest request, Stream? imageStream = null,
        string? imageFileName = null, string? imageContentType = null);
    Task<CategoryDto?> UpdateAsync(Guid id, UpdateCategoryRequest request, Stream? imageStream = null,
        string? imageFileName = null, string? imageContentType = null);
    Task<bool> DeleteAsync(Guid id);
}
