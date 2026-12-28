using Moq;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Domain.Entities;
using ProyectoAvengers.Infrastructure.Persistence;
using ProyectoAvengers.Infrastructure.Services;

namespace ProyectoAvengers.Tests.Services;

public class ProductServiceImageTests
{
    private static AppDbContext CreateContext(string databaseName) =>
        new(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(databaseName)
            .Options, Mock.Of<ICurrentUserService>());

    [Fact]
    public async Task ReplaceImage_UpdatesUrlKeepsOrderAndDeletesPreviousFile()
    {
        var databaseName = $"ProductImageReplace_{Guid.NewGuid()}";
        await using var context = CreateContext(databaseName);

        var product = new Product("SKU-1", "Anillo", "anillo", null, 100m, null, 1, null, true, false, null);
        var image = new ProductImage(product.Id, "/uploads/products/old.jpg", "Imagen del producto", 0, true);
        context.Products.Add(product);
        context.ProductImages.Add(image);
        await context.SaveChangesAsync();

        var storage = new Mock<IFileStorage>();
        storage
            .Setup(s => s.SaveAsync(It.IsAny<Stream>(), It.IsAny<string>(), "products", It.IsAny<CancellationToken>()))
            .ReturnsAsync("/uploads/products/new.jpg");

        var service = new ProductService(context, storage.Object, Mock.Of<ICurrentUserService>());
        using var stream = new MemoryStream([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10]);

        var result = await service.ReplaceImageAsync(product.Id, image.Id, stream, "crop.jpg", "image/jpeg");

        Assert.NotNull(result);
        Assert.Equal(image.Id, result!.Id);
        Assert.Equal("/uploads/products/new.jpg", result.Url);
        Assert.True(result.IsPrimary);
        Assert.Equal(0, result.DisplayOrder);
        storage.Verify(s => s.DeleteAsync("/uploads/products/old.jpg", It.IsAny<CancellationToken>()), Times.Once);

        var stored = await context.ProductImages.FindAsync(image.Id);
        Assert.Equal("/uploads/products/new.jpg", stored!.Url);
    }

    [Fact]
    public async Task ReplaceImage_ReturnsNull_WhenImageDoesNotBelongToProduct()
    {
        var databaseName = $"ProductImageMissing_{Guid.NewGuid()}";
        await using var context = CreateContext(databaseName);
        var service = new ProductService(context, Mock.Of<IFileStorage>(), Mock.Of<ICurrentUserService>());
        using var stream = new MemoryStream([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10]);

        var result = await service.ReplaceImageAsync(Guid.NewGuid(), Guid.NewGuid(), stream, "crop.jpg", "image/jpeg");

        Assert.Null(result);
    }
}
