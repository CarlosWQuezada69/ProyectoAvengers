namespace ProyectoAvengers.Domain;

public static class Constants
{
    public const string SlugPattern = "^[a-z0-9]+(?:-[a-z0-9]+)*$";

    // GIF excluido: solo formatos raster estándar sin capacidad de scripting.
    public static readonly string[] AllowedImageMimeTypes = ["image/jpeg", "image/png", "image/webp"];

    public const long MaxImageSizeBytes = 5 * 1024 * 1024;
}
