using System.Globalization;

namespace ProyectoAvengers.Domain;

/// <summary>
/// Reloj de negocio en la zona horaria de la operación (República Dominicana, UTC-4).
/// Las fechas de analítica y reportes deben usar el día local del negocio, no UTC.
/// </summary>
public static class BusinessClock
{
    private static readonly TimeZoneInfo Tz = ResolveTimeZone();

    private static TimeZoneInfo ResolveTimeZone()
    {
        foreach (var id in new[] { "America/Santo_Domingo", "SA Western Standard Time" })
        {
            try
            {
                return TimeZoneInfo.FindSystemTimeZoneById(id);
            }
            catch (TimeZoneNotFoundException)
            {
            }
            catch (InvalidTimeZoneException)
            {
            }
        }

        return TimeZoneInfo.CreateCustomTimeZone("BusinessUTC-4", TimeSpan.FromHours(-4), "UTC-4", "UTC-4");
    }

    public static DateTime NowLocal => TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, Tz);

    public static DateOnly Today => DateOnly.FromDateTime(NowLocal);

    public static DateTime ToUtc(DateTime localDateTime)
    {
        var unspecified = DateTime.SpecifyKind(localDateTime, DateTimeKind.Unspecified);
        return TimeZoneInfo.ConvertTimeToUtc(unspecified, Tz);
    }
}
