using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using ProyectoAvengers.Api.Authorization;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Shared.DTOs.Admin;

namespace ProyectoAvengers.Api.Controllers;

[EnableRateLimiting("Admin")]
public class AdminCategoriesController : AdminBaseController
{
    private readonly ICategoryService _categoryService;

    public AdminCategoriesController(ICategoryService categoryService)
    {
        _categoryService = categoryService;
    }

    [HttpPost("categories")]
    [RequirePermission("categories.create")]
    public async Task<ActionResult<CategoryDto>> CreateCategory(IFormFile? image, [FromForm] CreateCategoryRequest request)
    {
        await using var imageStream = image?.OpenReadStream();
        var category = await _categoryService.CreateAsync(
            request, imageStream, image?.FileName, image?.ContentType);
        return Ok(category);
    }

    [HttpPut("categories/{id:guid}")]
    [RequirePermission("categories.update")]
    public async Task<ActionResult<CategoryDto>> UpdateCategory(Guid id, IFormFile? image, [FromForm] UpdateCategoryRequest request)
    {
        await using var imageStream = image?.OpenReadStream();
        var category = await _categoryService.UpdateAsync(
            id, request, imageStream, image?.FileName, image?.ContentType);
        if (category == null) return NotFound();
        return Ok(category);
    }

    [HttpDelete("categories/{id:guid}")]
    [RequirePermission("categories.delete")]
    public async Task<ActionResult> DeleteCategory(Guid id)
    {
        var deleted = await _categoryService.DeleteAsync(id);
        if (!deleted) return NotFound();
        return NoContent();
    }
}
