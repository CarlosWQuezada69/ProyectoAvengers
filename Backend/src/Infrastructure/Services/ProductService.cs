using Microsoft.EntityFrameworkCore;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Application.Mapping;
using ProyectoAvengers.Domain;
using ProyectoAvengers.Domain.Entities;
using ProyectoAvengers.Domain.Exceptions;
using ProyectoAvengers.Infrastructure.Persistence;
using ProyectoAvengers.Infrastructure.Validation;
using ProyectoAvengers.Shared.DTOs;
using ProyectoAvengers.Shared.DTOs.Admin;

namespace ProyectoAvengers.Infrastructure.Services;

public class ProductService : IProductService
{
    private readonly AppDbContext _context;
    private readonly IFileStorage _fileStorage;
    private readonly ICurrentUserService _currentUser;

    public ProductService(AppDbContext context, IFileStorage fileStorage, ICurrentUserService currentUser)
    {
        _context = context;
        _fileStorage = fileStorage;
        _currentUser = currentUser;
    }

    public async Task<PaginatedResponse<ProductListDto>> ListAsync(string? search, Guid? categoryId, bool? isActive, int page, int pageSize)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = _context.Products
            .AsNoTracking()
            .Include(p => p.Category)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var searchTerm = search.ToLowerInvariant();
            query = query.Where(p =>
                p.Name.ToLower().Contains(searchTerm) || p.Sku.ToLower().Contains(searchTerm));
        }

        if (categoryId.HasValue)
            query = query.Where(p => p.CategoryId == categoryId);

        if (isActive.HasValue)
            query = query.Where(p => p.IsActive == isActive);

        var totalCount = await query.CountAsync();

        var items = await query
            .OrderByDescending(p => p.CreatedAt)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();

        return new PaginatedResponse<ProductListDto>
        {
            Data = items.Select(p => p.ToListDto()).ToList(),
            Page = page,
            PageSize = pageSize,
            TotalCount = totalCount
        };
    }

    public async Task<ProductDto?> GetByIdAsync(Guid id)
    {
        var product = await _context.Products
            .AsNoTracking()
            .Include(p => p.Category)
            .Include(p => p.ProductImages.OrderBy(pi => pi.DisplayOrder))
            .Include(p => p.ProductRestrictions)
            .FirstOrDefaultAsync(p => p.Id == id);

        return product?.ToDto();
    }

    public async Task<ProductDto> CreateAsync(CreateProductRequest request)
    {
        var sku = request.Sku.Trim().ToUpperInvariant();
        var slug = request.Slug.Trim().ToLowerInvariant();
        var skuLower = sku.ToLower();
        var slugLower = slug.ToLower();

        if (await _context.Products.AnyAsync(p => p.Sku.ToLower() == skuLower))
            throw new BusinessRuleException("Ya existe un producto con ese SKU.", 409);

        if (await _context.Products.AnyAsync(p => p.Slug.ToLower() == slugLower))
            throw new BusinessRuleException("Ya existe un producto con ese slug.", 409);

        var product = new Product(
            sku,
            request.Name.Trim(),
            slug,
            string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim(),
            request.Price,
            request.CompareAtPrice,
            request.Stock,
            request.CategoryId,
            request.IsActive,
            request.IsFeatured,
            _currentUser.GetUserId(),
            request.ShowSecureShipping,
            request.ShowLimitedEdition,
            request.ShowNobleMaterials,
            request.TaxRate
        );

        _context.Products.Add(product);
        try
        {
            await _context.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            throw new BusinessRuleException("Ya existe un producto con el mismo SKU o slug.", 409);
        }

        return product.ToDto();
    }

    public async Task<ProductDto?> UpdateAsync(Guid id, UpdateProductRequest request)
    {
        var product = await _context.Products.AsTracking().FirstOrDefaultAsync(p => p.Id == id);
        if (product == null) return null;

        var sku = request.Sku.Trim().ToUpperInvariant();
        var slug = request.Slug.Trim().ToLowerInvariant();
        var skuLower = sku.ToLower();
        var slugLower = slug.ToLower();

        if (await _context.Products.AnyAsync(p => p.Id != id && p.Sku.ToLower() == skuLower))
            throw new BusinessRuleException("Ya existe otro producto con ese SKU.", 409);

        if (await _context.Products.AnyAsync(p => p.Id != id && p.Slug.ToLower() == slugLower))
            throw new BusinessRuleException("Ya existe otro producto con ese slug.", 409);

        byte[]? clientVersion = null;
        if (request.RowVersion != null)
        {
            var buffer = new byte[64];
            if (!Convert.TryFromBase64String(request.RowVersion, buffer, out var bytesWritten) || bytesWritten == 0)
                throw new BusinessRuleException("La versión del producto (RowVersion) no es válida.", 400);

            clientVersion = buffer[..bytesWritten];
        }

        product.UpdateDetails(
            sku,
            request.Name.Trim(),
            slug,
            string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim(),
            request.Price,
            request.CompareAtPrice,
            request.Stock,
            request.CategoryId,
            request.IsActive,
            request.IsFeatured,
            clientVersion,
            request.ShowSecureShipping,
            request.ShowLimitedEdition,
            request.ShowNobleMaterials,
            request.TaxRate
        );

        try
        {
            await _context.SaveChangesAsync();
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new BusinessRuleException("El producto fue modificado por otro usuario. Recarga los datos e intenta de nuevo.", 409);
        }
        catch (DbUpdateException)
        {
            throw new BusinessRuleException("Ya existe otro producto con el mismo SKU o slug.", 409);
        }

        return product.ToDto();
    }

    public async Task<bool> DeleteAsync(Guid id)
    {
        var product = await _context.Products.AsTracking().FirstOrDefaultAsync(p => p.Id == id);
        if (product == null) return false;

        product.SoftDelete();
        await _context.SaveChangesAsync();
        return true;
    }

    public async Task<ProductImageDto?> UploadImageAsync(Guid productId, Stream fileStream, string fileName, string contentType)
    {
        var product = await _context.Products
            .Include(p => p.ProductImages)
            .FirstOrDefaultAsync(p => p.Id == productId);

        if (product == null) return null;

        if (fileStream.Length == 0)
            throw new BusinessRuleException("Archivo vacío.", 400);

        var validated = await ImageFileValidator.ValidateAsync(fileStream, contentType, fileStream.Length);
        await using var validatedStream = new MemoryStream(validated.Bytes);
        var url = await _fileStorage.SaveAsync(validatedStream, $"product.{validated.Extension}", "products");

        var image = new ProductImage(productId, url, "Imagen del producto",
            product.ProductImages.Count, !product.ProductImages.Any());

        _context.ProductImages.Add(image);
        await _context.SaveChangesAsync();

        return image.ToDto();
    }

    public async Task<ProductImageDto?> ReplaceImageAsync(Guid productId, Guid imageId, Stream fileStream, string fileName, string contentType)
    {
        var image = await _context.ProductImages
            .AsTracking()
            .FirstOrDefaultAsync(i => i.Id == imageId && i.ProductId == productId);

        if (image == null) return null;

        if (fileStream.Length == 0)
            throw new BusinessRuleException("Archivo vacío.", 400);

        var validated = await ImageFileValidator.ValidateAsync(fileStream, contentType, fileStream.Length);
        await using var validatedStream = new MemoryStream(validated.Bytes);
        var url = await _fileStorage.SaveAsync(validatedStream, $"product.{validated.Extension}", "products");

        var previousUrl = image.Url;
        image.UpdateUrl(url);
        await _context.SaveChangesAsync();
        await _fileStorage.DeleteAsync(previousUrl);

        return image.ToDto();
    }

    public async Task<bool> DeleteImageAsync(Guid productId, Guid imageId)
    {
        var image = await _context.ProductImages
            .AsTracking()
            .FirstOrDefaultAsync(i => i.Id == imageId && i.ProductId == productId);

        if (image == null) return false;

        var remainingImages = await _context.ProductImages
            .AsTracking()
            .Where(i => i.ProductId == productId && i.Id != imageId)
            .OrderBy(i => i.DisplayOrder)
            .ThenBy(i => i.Id)
            .ToListAsync();

        await _fileStorage.DeleteAsync(image.Url);
        _context.ProductImages.Remove(image);

        // Si se elimina la imagen principal, la primera restante pasa a serlo.
        if (image.IsPrimary && remainingImages.Count > 0)
        {
            remainingImages[0].UpdateOrder(0, true);
            foreach (var other in remainingImages.Skip(1))
                other.SetPrimary(false);
        }

        await _context.SaveChangesAsync();
        return true;
    }

    public async Task<bool> UpdateImageOrderAsync(Guid productId, List<UpdateImageOrderItem> order)
    {
        var product = await _context.Products
            .AsTracking()
            .Include(p => p.ProductImages)
            .FirstOrDefaultAsync(p => p.Id == productId);

        if (product == null) return false;

        foreach (var item in order)
        {
            var image = product.ProductImages.FirstOrDefault(i => i.Id == item.ImageId);
            if (image != null)
                image.UpdateOrder(item.DisplayOrder);
        }

        // La imagen con menor orden (normalmente 0) es la principal; garantizar una sola.
        var ordered = product.ProductImages
            .OrderBy(i => i.DisplayOrder)
            .ThenBy(i => i.Id)
            .ToList();
        if (ordered.Count > 0)
        {
            var usedOrders = new HashSet<int> { 0 };
            ordered[0].UpdateOrder(0, true);
            for (var i = 1; i < ordered.Count; i++)
            {
                var desired = ordered[i].DisplayOrder;
                if (desired <= 0 || usedOrders.Contains(desired))
                {
                    desired = 1;
                    while (usedOrders.Contains(desired)) desired++;
                }
                ordered[i].UpdateOrder(desired, false);
                usedOrders.Add(desired);
            }
        }

        await _context.SaveChangesAsync();
        return true;
    }

    public async Task<ProductRestrictionDto?> CreateRestrictionAsync(Guid productId, CreateRestrictionRequest request)
    {
        if (!await _context.Products.AnyAsync(p => p.Id == productId))
            return null;

        var restriction = new ProductRestriction(productId, request.RestrictionType,
            request.Config, UtcDateTimeUtils.Normalize(request.StartsAt),
            UtcDateTimeUtils.Normalize(request.EndsAt), request.IsActive);

        _context.ProductRestrictions.Add(restriction);
        await _context.SaveChangesAsync();

        return restriction.ToDto();
    }

    public async Task<ProductRestrictionDto?> UpdateRestrictionAsync(Guid productId, Guid restrictionId, UpdateRestrictionRequest request)
    {
        var restriction = await _context.ProductRestrictions
            .AsTracking()
            .FirstOrDefaultAsync(r => r.Id == restrictionId && r.ProductId == productId);

        if (restriction == null) return null;

        restriction.UpdateDetails(request.RestrictionType, request.Config,
            UtcDateTimeUtils.Normalize(request.StartsAt),
            UtcDateTimeUtils.Normalize(request.EndsAt), request.IsActive);

        await _context.SaveChangesAsync();
        return restriction.ToDto();
    }

    public async Task<bool> DeleteRestrictionAsync(Guid productId, Guid restrictionId)
    {
        var restriction = await _context.ProductRestrictions
            .AsTracking()
            .FirstOrDefaultAsync(r => r.Id == restrictionId && r.ProductId == productId);

        if (restriction == null) return false;

        _context.ProductRestrictions.Remove(restriction);
        await _context.SaveChangesAsync();
        return true;
    }
}
