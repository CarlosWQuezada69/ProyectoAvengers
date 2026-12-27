using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Infrastructure.Persistence;
using ProyectoAvengers.Shared.DTOs;
using ProyectoAvengers.Shared.DTOs.Admin;

namespace ProyectoAvengers.Api.Controllers;

[ApiController]
[Route("api/v1/products")]
[EnableRateLimiting("Catalog")]
public class ProductsController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly IViewTracker _viewTracker;

    public ProductsController(AppDbContext context, IViewTracker viewTracker)
    {
        _context = context;
        _viewTracker = viewTracker;
    }

    [HttpGet]
    public async Task<ActionResult<PaginatedResponse<ProductListDto>>> GetProducts(
        [FromQuery] string? search,
        [FromQuery] Guid? categoryId,
        [FromQuery] decimal? minPrice,
        [FromQuery] decimal? maxPrice,
        [FromQuery] bool? onlyAvailable,
        [FromQuery] string? sort,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20)
    {
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = _context.Products
            .AsNoTracking()
            .Include(p => p.Category)
            .Where(p => p.IsActive)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var searchTerm = search.ToLowerInvariant();
            query = query.Where(p =>
                p.Name.ToLower().Contains(searchTerm) ||
                p.Sku.ToLower().Contains(searchTerm) ||
                (p.Description ?? "").ToLower().Contains(searchTerm));
        }

        if (categoryId.HasValue)
            query = query.Where(p => p.CategoryId == categoryId);

        if (minPrice.HasValue)
            query = query.Where(p => p.Price >= minPrice);

        if (maxPrice.HasValue)
            query = query.Where(p => p.Price <= maxPrice);

        if (onlyAvailable == true)
            query = query.Where(p => p.Stock > 0);

        query = sort switch
        {
            "price_asc" => query.OrderBy(p => p.Price),
            "price_desc" => query.OrderByDescending(p => p.Price),
            "name_asc" => query.OrderBy(p => p.Name),
            "name_desc" => query.OrderByDescending(p => p.Name),
            "newest" => query.OrderByDescending(p => p.CreatedAt),
            _ => query.OrderByDescending(p => p.CreatedAt)
        };

        var totalCount = await query.CountAsync();

        var items = await query
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(p => new ProductListDto
            {
                Id = p.Id,
                Sku = p.Sku,
                Name = p.Name,
                Slug = p.Slug,
                Price = p.Price,
                CompareAtPrice = p.CompareAtPrice,
                Stock = p.Stock,
                CategoryName = p.Category != null ? p.Category.Name : null,
                IsActive = p.IsActive,
                IsFeatured = p.IsFeatured,
                TaxRate = p.TaxRate,
                PrimaryImageUrl = p.ProductImages
                    .OrderByDescending(i => i.IsPrimary)
                    .ThenBy(i => i.DisplayOrder)
                    .Select(i => i.Url)
                    .FirstOrDefault(),
                CreatedAt = p.CreatedAt
            })
            .ToListAsync();

        return Ok(new PaginatedResponse<ProductListDto>
        {
            Data = items,
            Page = page,
            PageSize = pageSize,
            TotalCount = totalCount
        });
    }

    [HttpGet("featured")]
    public async Task<ActionResult<List<ProductListDto>>> GetFeatured()
    {
        var items = await _context.Products
            .AsNoTracking()
            .Where(p => p.IsActive && p.IsFeatured)
            .OrderByDescending(p => p.CreatedAt)
            .Take(10)
            .Select(p => new ProductListDto
            {
                Id = p.Id,
                Sku = p.Sku,
                Name = p.Name,
                Slug = p.Slug,
                Price = p.Price,
                CompareAtPrice = p.CompareAtPrice,
                Stock = p.Stock,
                CategoryName = p.Category != null ? p.Category.Name : null,
                IsFeatured = p.IsFeatured,
                TaxRate = p.TaxRate,
                PrimaryImageUrl = p.ProductImages
                    .OrderByDescending(i => i.IsPrimary)
                    .ThenBy(i => i.DisplayOrder)
                    .Select(i => i.Url)
                    .FirstOrDefault(),
                CreatedAt = p.CreatedAt
            })
            .ToListAsync();

        return Ok(items);
    }

    [HttpGet("{slug}")]
    public async Task<ActionResult<ProductDto>> GetProduct(string slug)
    {
        var product = await _context.Products
            .AsNoTracking()
            .Include(p => p.Category)
            .Include(p => p.ProductImages.OrderBy(pi => pi.DisplayOrder))
            .Include(p => p.ProductRestrictions.Where(r => r.IsActive))
            .FirstOrDefaultAsync(p => p.Slug == slug && p.IsActive);

        if (product == null)
            return NotFound();

        var dto = MapToDto(product);
        dto.StructuredData = GenerateStructuredData(product);
        return Ok(dto);
    }

    [HttpPost("{id:guid}/track-view")]
    public async Task<ActionResult> TrackView(Guid id)
    {
        var productExists = await _context.Products
            .AsNoTracking()
            .AnyAsync(p => p.Id == id && p.IsActive);

        if (!productExists)
            return NotFound();

        _viewTracker.TrackView(id);
        return Ok();
    }

    private static ProductDto MapToDto(Domain.Entities.Product product)
    {
        return new ProductDto
        {
            Id = product.Id,
            Sku = product.Sku,
            Name = product.Name,
            Slug = product.Slug,
            Description = product.Description,
            Price = product.Price,
            CompareAtPrice = product.CompareAtPrice,
            Stock = product.Stock,
            CategoryId = product.CategoryId,
            CategoryName = product.Category?.Name,
            IsActive = product.IsActive,
            IsFeatured = product.IsFeatured,
            ShowSecureShipping = product.ShowSecureShipping,
            ShowLimitedEdition = product.ShowLimitedEdition,
            ShowNobleMaterials = product.ShowNobleMaterials,
            TaxRate = product.TaxRate,
            CreatedAt = product.CreatedAt,
            UpdatedAt = product.UpdatedAt,
            Images = product.ProductImages.Select(i => new ProductImageDto
            {
                Id = i.Id,
                Url = i.Url,
                AltText = i.AltText,
                DisplayOrder = i.DisplayOrder,
                IsPrimary = i.IsPrimary
            }).ToList(),
            Restrictions = product.ProductRestrictions.Select(r => new ProductRestrictionDto
            {
                Id = r.Id,
                RestrictionType = r.RestrictionType,
                Config = r.Config,
                StartsAt = r.StartsAt,
                EndsAt = r.EndsAt,
                IsActive = r.IsActive
            }).ToList()
        };
    }

    private static string? GenerateStructuredData(Domain.Entities.Product product)
    {
        var primaryImage = product.ProductImages
            .OrderByDescending(i => i.IsPrimary)
            .ThenBy(i => i.DisplayOrder)
            .Select(i => i.Url)
            .FirstOrDefault();

        // Diccionario explícito: las propiedades anónimas con prefijo @ pierden la @ al serializarse.
        var structured = new Dictionary<string, object?>
        {
            ["@context"] = "https://schema.org",
            ["@type"] = "Product",
            ["name"] = product.Name,
            ["description"] = product.Description,
            ["sku"] = product.Sku,
            ["image"] = primaryImage,
            ["offers"] = new Dictionary<string, object?>
            {
                ["@type"] = "Offer",
                ["price"] = product.Price,
                ["priceCurrency"] = "DOP",
                ["availability"] = product.Stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
                ["url"] = $"/productos/{product.Slug}"
            }
        };

        return JsonSerializer.Serialize(structured);
    }
}
