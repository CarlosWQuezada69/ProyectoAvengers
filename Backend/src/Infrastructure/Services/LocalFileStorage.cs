using System.Text.RegularExpressions;
using ProyectoAvengers.Application.Interfaces;

namespace ProyectoAvengers.Infrastructure.Services;

public class LocalFileStorage : IFileStorage
{
    private static readonly Regex SafeFolder = new(@"^[a-zA-Z0-9_-]+(/[a-zA-Z0-9_-]+)*$", RegexOptions.Compiled);
    private static readonly Regex SafeExtension = new(@"^\.(jpg|jpeg|png|webp)$", RegexOptions.Compiled | RegexOptions.IgnoreCase);

    private readonly string _basePath;
    private readonly string _baseUrl;

    public LocalFileStorage(string basePath, string baseUrl)
    {
        _basePath = Path.GetFullPath(basePath);
        _baseUrl = baseUrl.TrimEnd('/');
    }

    public async Task<string> SaveAsync(Stream content, string fileName, string folder, CancellationToken ct = default)
    {
        if (!SafeFolder.IsMatch(folder))
            throw new InvalidOperationException("Carpeta de almacenamiento no válida.");

        var dir = Path.GetFullPath(Path.Combine(_basePath, folder));
        if (!IsInsideBase(dir))
            throw new InvalidOperationException("Ruta de almacenamiento no válida.");

        Directory.CreateDirectory(dir);

        // Nombre aleatorio: nunca se conserva el nombre original del cliente.
        var ext = Path.GetExtension(Path.GetFileName(fileName)).ToLowerInvariant();
        if (!SafeExtension.IsMatch(ext))
            ext = string.Empty;

        var uniqueName = $"{Guid.NewGuid():N}{ext}";
        var filePath = Path.GetFullPath(Path.Combine(dir, uniqueName));
        if (!IsInsideBase(filePath))
            throw new InvalidOperationException("Ruta de almacenamiento no válida.");

        await using var stream = new FileStream(filePath, FileMode.CreateNew, FileAccess.Write, FileShare.None);
        await content.CopyToAsync(stream, ct);

        return $"{_baseUrl}/{folder}/{uniqueName}";
    }

    public Task DeleteAsync(string url, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(url))
            return Task.CompletedTask;

        var cleanUrl = url.Split('?', '#')[0];
        if (!cleanUrl.StartsWith(_baseUrl + "/", StringComparison.Ordinal))
            return Task.CompletedTask;

        var relativePath = cleanUrl[(_baseUrl.Length + 1)..].Replace('\\', '/');
        if (relativePath.Contains("..", StringComparison.Ordinal) || Path.IsPathRooted(relativePath))
            return Task.CompletedTask;

        string filePath;
        try
        {
            filePath = Path.GetFullPath(Path.Combine(_basePath, relativePath));
        }
        catch
        {
            return Task.CompletedTask;
        }

        // Contención estricta: el archivo debe quedar dentro del directorio base.
        if (!IsInsideBase(filePath) || string.Equals(filePath, _basePath, StringComparison.OrdinalIgnoreCase))
            return Task.CompletedTask;

        if (File.Exists(filePath))
            File.Delete(filePath);

        return Task.CompletedTask;
    }

    private bool IsInsideBase(string fullPath)
    {
        var baseWithSeparator = _basePath.EndsWith(Path.DirectorySeparatorChar)
            ? _basePath
            : _basePath + Path.DirectorySeparatorChar;

        return fullPath.StartsWith(baseWithSeparator, StringComparison.OrdinalIgnoreCase);
    }
}
