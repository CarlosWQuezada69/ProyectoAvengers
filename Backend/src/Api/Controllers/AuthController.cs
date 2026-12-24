using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Shared.DTOs.Account;
using ProyectoAvengers.Shared.DTOs.Auth;

namespace ProyectoAvengers.Api.Controllers;

[ApiController]
[Route("api/v1/auth")]
public class AuthController : ControllerBase
{
    private const string RefreshCookieName = "avengers_refresh";
    private const string RefreshCookiePath = "/api/v1/auth";
    private static readonly TimeSpan RefreshCookieLifetime = TimeSpan.FromDays(7);

    private readonly IAuthService _authService;
    private readonly ICurrentUserService _currentUser;
    private readonly IWebHostEnvironment _environment;

    public AuthController(IAuthService authService, ICurrentUserService currentUser, IWebHostEnvironment environment)
    {
        _authService = authService;
        _currentUser = currentUser;
        _environment = environment;
    }

    private bool SecureCookie => Request.IsHttps || _environment.IsProduction();

    private void SetRefreshCookie(string token)
    {
        Response.Cookies.Append(
            RefreshCookieName,
            token,
            new CookieOptions
            {
                HttpOnly = true,
                Secure = SecureCookie,
                SameSite = SameSiteMode.Strict,
                Path = RefreshCookiePath,
                MaxAge = RefreshCookieLifetime,
                IsEssential = true
            });
    }

    private void ClearRefreshCookie()
    {
        Response.Cookies.Delete(
            RefreshCookieName,
            new CookieOptions
            {
                HttpOnly = true,
                Secure = SecureCookie,
                SameSite = SameSiteMode.Strict,
                Path = RefreshCookiePath
            });
    }

    private string? ResolveRefreshToken(RefreshTokenRequest? request)
    {
        if (!string.IsNullOrWhiteSpace(request?.RefreshToken))
            return request.RefreshToken;

        return Request.Cookies.TryGetValue(RefreshCookieName, out var cookie) &&
               !string.IsNullOrWhiteSpace(cookie)
            ? cookie
            : null;
    }

    [HttpPost("login")]
    [EnableRateLimiting("Auth")]
    public async Task<ActionResult<LoginResponse>> Login([FromBody] LoginRequest request)
    {
        var (response, statusCode, title, detail) =
            await _authService.LoginAsync(request, _currentUser.GetIpAddress());

        if (statusCode.HasValue)
            return StatusCode(statusCode.Value, new ProblemDetails
            {
                Title = title,
                Status = statusCode,
                Detail = detail
            });

        if (!string.IsNullOrEmpty(response?.RefreshToken))
            SetRefreshCookie(response.RefreshToken);

        return Ok(response);
    }

    [HttpPost("refresh-token")]
    [EnableRateLimiting("Auth")]
    public async Task<ActionResult<RefreshTokenResponse>> RefreshToken([FromBody] RefreshTokenRequest? request)
    {
        var refreshToken = ResolveRefreshToken(request);
        if (string.IsNullOrWhiteSpace(refreshToken))
        {
            ClearRefreshCookie();
            return Unauthorized(new ProblemDetails
            {
                Title = "Token inválido",
                Status = 401,
                Detail = "El refresh token no es válido."
            });
        }

        var (response, statusCode, title, detail) =
            await _authService.RefreshTokenAsync(refreshToken, _currentUser.GetIpAddress());

        if (statusCode.HasValue)
        {
            ClearRefreshCookie();
            return StatusCode(statusCode.Value, new ProblemDetails
            {
                Title = title,
                Status = statusCode,
                Detail = detail
            });
        }

        if (!string.IsNullOrEmpty(response?.RefreshToken))
            SetRefreshCookie(response.RefreshToken);

        return Ok(response);
    }

    [HttpPost("logout")]
    [Authorize]
    public async Task<ActionResult> Logout([FromBody] RefreshTokenRequest? request)
    {
        var refreshToken = ResolveRefreshToken(request);
        if (!string.IsNullOrWhiteSpace(refreshToken))
            await _authService.LogoutAsync(refreshToken);
        ClearRefreshCookie();
        return Ok();
    }

    [HttpPost("logout-all")]
    [Authorize]
    [EnableRateLimiting("Auth")]
    public async Task<ActionResult> LogoutAll()
    {
        await _authService.LogoutAllAsync(_currentUser.GetUserId());
        ClearRefreshCookie();
        return Ok();
    }

    [HttpPost("forgot-password")]
    [EnableRateLimiting("Auth")]
    public async Task<ActionResult> ForgotPassword([FromBody] ForgotPasswordRequest request)
    {
        var (_, _, resetUrl) = await _authService.ForgotPasswordAsync(request.Email, null);

        var message = "Si el correo existe, recibirás instrucciones para recuperar tu contraseña.";
        return resetUrl == null
            ? Ok(new { message })
            : Ok(new { message, resetUrl });
    }

    [HttpPost("reset-password")]
    [EnableRateLimiting("Auth")]
    public async Task<ActionResult> ResetPassword([FromBody] ResetPasswordRequest request)
    {
        var (success, message, statusCode) =
            await _authService.ResetPasswordAsync(request.Token, request.NewPassword);

        if (!success)
            return BadRequest(new ProblemDetails
            {
                Title = "Token inválido",
                Status = statusCode,
                Detail = message
            });

        ClearRefreshCookie();
        return Ok(new { message = "Contraseña actualizada correctamente." });
    }

    [HttpGet("me")]
    [Authorize]
    public async Task<ActionResult> Me()
    {
        var userId = _currentUser.GetUserId();
        var response = await _authService.GetMeAsync(userId);

        if (response == null)
            return userId == null ? Unauthorized() : NotFound();

        return Ok(response.User);
    }
}
