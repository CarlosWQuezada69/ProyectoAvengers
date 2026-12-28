using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Moq;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Domain.Entities;
using ProyectoAvengers.Infrastructure.Persistence;
using ProyectoAvengers.Infrastructure.Services;

namespace ProyectoAvengers.Tests.Services;

public class AccountServiceProfileImageTests
{
    private static AppDbContext CreateContext(string databaseName) =>
        new(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(databaseName)
            .Options, Mock.Of<ICurrentUserService>());

    private static AccountService CreateService(AppDbContext context, IFileStorage storage) =>
        new(
            context,
            Mock.Of<IEmailSender>(),
            storage,
            new ConfigurationBuilder().Build(),
            Mock.Of<IHostEnvironment>());

    private static readonly byte[] ValidJpeg = [0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10];

    [Fact]
    public async Task UploadProfileImage_SavesPhotoReplacesPreviousAndDeletesOldFile()
    {
        var databaseName = $"ProfileImageUpload_{Guid.NewGuid()}";
        await using var context = CreateContext(databaseName);

        var user = new User("Ada", "Lovelace", "ada@example.com", "hash", null);
        user.UpdateProfileImage("/uploads/avatars/old.jpg");
        context.Users.Add(user);
        await context.SaveChangesAsync();

        var storage = new Mock<IFileStorage>();
        storage
            .Setup(s => s.SaveAsync(It.IsAny<Stream>(), It.IsAny<string>(), "avatars", It.IsAny<CancellationToken>()))
            .ReturnsAsync("/uploads/avatars/new.jpg");

        var service = CreateService(context, storage.Object);
        using var stream = new MemoryStream(ValidJpeg);

        var result = await service.UploadProfileImageAsync(user.Id, stream, "photo.jpg", "image/jpeg");

        Assert.NotNull(result);
        Assert.Equal("/uploads/avatars/new.jpg", result!.ProfileImageUrl);
        storage.Verify(
            s => s.SaveAsync(It.IsAny<Stream>(), "avatar.jpg", "avatars", It.IsAny<CancellationToken>()),
            Times.Once);
        storage.Verify(
            s => s.DeleteAsync("/uploads/avatars/old.jpg", It.IsAny<CancellationToken>()),
            Times.Once);

        var stored = await context.Users.FindAsync(user.Id);
        Assert.Equal("/uploads/avatars/new.jpg", stored!.ProfileImageUrl);
    }

    [Fact]
    public async Task UploadProfileImage_RejectsInvalidContent()
    {
        var databaseName = $"ProfileImageInvalid_{Guid.NewGuid()}";
        await using var context = CreateContext(databaseName);

        var user = new User("Ada", "Lovelace", "ada-invalid@example.com", "hash", null);
        context.Users.Add(user);
        await context.SaveChangesAsync();

        var storage = new Mock<IFileStorage>();
        var service = CreateService(context, storage.Object);
        using var stream = new MemoryStream("not-an-image"u8.ToArray());

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            service.UploadProfileImageAsync(user.Id, stream, "photo.jpg", "image/jpeg"));

        storage.Verify(
            s => s.SaveAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()),
            Times.Never);
        var stored = await context.Users.FindAsync(user.Id);
        Assert.Null(stored!.ProfileImageUrl);
    }

    [Fact]
    public async Task RemoveProfileImage_ClearsUrlAndDeletesFile()
    {
        var databaseName = $"ProfileImageRemove_{Guid.NewGuid()}";
        await using var context = CreateContext(databaseName);

        var user = new User("Ada", "Lovelace", "ada-remove@example.com", "hash", null);
        user.UpdateProfileImage("/uploads/avatars/current.jpg");
        context.Users.Add(user);
        await context.SaveChangesAsync();

        var storage = new Mock<IFileStorage>();
        var service = CreateService(context, storage.Object);

        var result = await service.RemoveProfileImageAsync(user.Id);

        Assert.NotNull(result);
        Assert.Null(result!.ProfileImageUrl);
        storage.Verify(
            s => s.DeleteAsync("/uploads/avatars/current.jpg", It.IsAny<CancellationToken>()),
            Times.Once);

        var stored = await context.Users.FindAsync(user.Id);
        Assert.Null(stored!.ProfileImageUrl);
    }
}
