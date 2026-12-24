using System.Security.Cryptography;
using System.Text;

namespace ProyectoAvengers.Infrastructure.Services;

/// <summary>
/// Los tokens de un solo uso se persisten únicamente como hash SHA-256 (hex).
/// Así una lectura de la base de datos no permite reutilizarlos.
/// </summary>
public static class TokenHasher
{
    public static string Hash(string token)
        => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token))).ToLowerInvariant();

    public static string GenerateToken(int bytes = 64)
    {
        var buffer = new byte[bytes];
        using var rng = RandomNumberGenerator.Create();
        rng.GetBytes(buffer);
        return Convert.ToBase64String(buffer)
            .Replace('+', '-')
            .Replace('/', '_')
            .TrimEnd('=');
    }
}
