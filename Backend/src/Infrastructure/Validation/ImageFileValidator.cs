using ProyectoAvengers.Domain;

namespace ProyectoAvengers.Infrastructure.Validation;

public sealed record ValidatedImage(byte[] Bytes, string ContentType, string Extension);

public static class ImageFileValidator
{
    public static readonly string[] LogoMimeTypes = ["image/jpeg", "image/png", "image/webp"];

    public static bool IsValid(string? contentType, long length, out string? error,
        string[]? allowedTypes = null, long? maxSizeBytes = null)
    {
        allowedTypes ??= Constants.AllowedImageMimeTypes;
        maxSizeBytes ??= Constants.MaxImageSizeBytes;

        if (string.IsNullOrWhiteSpace(contentType) || !allowedTypes.Contains(contentType))
        {
            error = $"Solo se permiten {string.Join(", ", allowedTypes.Select(t => t.Split('/').Last().ToUpperInvariant()))}.";
            return false;
        }

        if (length == 0)
        {
            error = "El archivo está vacío.";
            return false;
        }

        if (length > maxSizeBytes)
        {
            error = $"El tamaño máximo es {maxSizeBytes / (1024 * 1024)} MB.";
            return false;
        }

        error = null;
        return true;
    }

    /// <summary>
    /// Valida el contenido real por firma binaria (no confía en Content-Type/extensión)
    /// y devuelve los bytes junto a la extensión canónica segura.
    /// </summary>
    public static async Task<ValidatedImage> ValidateAsync(
        Stream content,
        string? declaredContentType,
        long length,
        string[]? allowedTypes = null,
        long? maxSizeBytes = null,
        CancellationToken ct = default)
    {
        allowedTypes ??= Constants.AllowedImageMimeTypes;
        maxSizeBytes ??= Constants.MaxImageSizeBytes;

        if (!IsValid(declaredContentType, length, out var error, allowedTypes, maxSizeBytes))
            throw new InvalidOperationException(error ?? "Archivo no válido.");

        if (length > maxSizeBytes.Value)
            throw new InvalidOperationException("El archivo supera el tamaño máximo permitido.");

        using var buffer = new MemoryStream((int)Math.Min(length, maxSizeBytes.Value));
        await content.CopyToAsync(buffer, ct);
        var bytes = buffer.ToArray();

        if (bytes.Length == 0 || bytes.Length != length)
            throw new InvalidOperationException("El archivo está vacío o incompleto.");

        var detected = Detect(bytes);
        if (detected == null)
            throw new InvalidOperationException("El contenido no corresponde a una imagen JPEG, PNG o WebP válida.");

        if (!allowedTypes.Contains(detected.Value.ContentType))
            throw new InvalidOperationException("Tipo de imagen no permitido.");

        if (!string.Equals(declaredContentType, detected.Value.ContentType, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("El tipo declarado no coincide con el contenido real de la imagen.");

        return new ValidatedImage(bytes, detected.Value.ContentType, detected.Value.Extension);
    }

    private static (string ContentType, string Extension)? Detect(byte[] bytes)
    {
        if (bytes.Length >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF)
            return ("image/jpeg", "jpg");

        if (bytes.Length >= 8 &&
            bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47 &&
            bytes[4] == 0x0D && bytes[5] == 0x0A && bytes[6] == 0x1A && bytes[7] == 0x0A)
            return ("image/png", "png");

        if (bytes.Length >= 12 &&
            bytes[0] == (byte)'R' && bytes[1] == (byte)'I' && bytes[2] == (byte)'F' && bytes[3] == (byte)'F' &&
            bytes[8] == (byte)'W' && bytes[9] == (byte)'E' && bytes[10] == (byte)'B' && bytes[11] == (byte)'P')
            return ("image/webp", "webp");

        return null;
    }
}
