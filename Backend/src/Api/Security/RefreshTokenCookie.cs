namespace ProyectoAvengers.Api.Security;

public static class RefreshTokenCookie
{
    public const string Name = "avengers_refresh";
    public const string Path = "/api/v1/auth";
    public static readonly TimeSpan Lifetime = TimeSpan.FromDays(7);

    private static bool IsSecure(HttpRequest request, IWebHostEnvironment environment)
        => request.IsHttps || environment.IsProduction();

    public static void Set(HttpResponse response, HttpRequest request, IWebHostEnvironment environment, string token)
    {
        response.Cookies.Append(
            Name,
            token,
            new CookieOptions
            {
                HttpOnly = true,
                Secure = IsSecure(request, environment),
                SameSite = SameSiteMode.Strict,
                Path = Path,
                MaxAge = Lifetime,
                IsEssential = true
            });
    }

    public static void Clear(HttpResponse response, HttpRequest request, IWebHostEnvironment environment)
    {
        response.Cookies.Delete(
            Name,
            new CookieOptions
            {
                HttpOnly = true,
                Secure = IsSecure(request, environment),
                SameSite = SameSiteMode.Strict,
                Path = Path
            });
    }
}
