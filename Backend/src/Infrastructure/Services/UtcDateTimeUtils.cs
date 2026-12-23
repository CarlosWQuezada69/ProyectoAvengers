namespace ProyectoAvengers.Infrastructure.Services;

/// <summary>
/// Normaliza fechas recibidas por la API a UTC para que Npgsql pueda escribirlas
/// en columnas timestamp with time zone. Las fechas sin zona (por ejemplo
/// "2026-01-01" enviadas desde un input date) se interpretan como UTC.
/// </summary>
internal static class UtcDateTimeUtils
{
    public static DateTime? Normalize(DateTime? value)
    {
        if (!value.HasValue) return null;

        return value.Value.Kind switch
        {
            DateTimeKind.Utc => value.Value,
            DateTimeKind.Local => value.Value.ToUniversalTime(),
            _ => DateTime.SpecifyKind(value.Value, DateTimeKind.Utc)
        };
    }

    public static DateTime Normalize(DateTime value) => Normalize((DateTime?)value)!.Value;
}
