using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Shared.DTOs.Account;

namespace ProyectoAvengers.Api.Controllers;

[ApiController]
[Route("api/v1/account")]
public class AccountController : ControllerBase
{
    private readonly IAccountService _accountService;
    private readonly ICurrentUserService _currentUser;

    public AccountController(IAccountService accountService, ICurrentUserService currentUser)
    {
        _accountService = accountService;
        _currentUser = currentUser;
    }

    [HttpGet("profile")]
    [Authorize]
    public async Task<ActionResult<ProfileResponse>> GetProfile()
    {
        var profile = await _accountService.GetProfileAsync(_currentUser.GetUserId());
        return profile == null ? Unauthorized() : Ok(profile);
    }

    [HttpPut("profile")]
    [Authorize]
    public async Task<ActionResult<ProfileResponse>> UpdateProfile([FromBody] UpdateProfileRequest request)
    {
        var profile = await _accountService.UpdateProfileAsync(_currentUser.GetUserId(), request);
        return profile == null ? Unauthorized() : Ok(profile);
    }

    [HttpDelete("profile/photo")]
    [Authorize]
    public async Task<ActionResult<ProfileResponse>> RemoveProfilePhoto()
    {
        var profile = await _accountService.RemoveProfileImageAsync(_currentUser.GetUserId());
        return profile == null ? Unauthorized() : Ok(profile);
    }

    [HttpPost("profile/photo")]
    [Authorize]
    [EnableRateLimiting("Admin")]
    public async Task<ActionResult<ProfileResponse>> UploadProfilePhoto(IFormFile file)
    {
        if (file == null || file.Length == 0)
            return BadRequest(new ProblemDetails { Title = "Archivo vacío", Status = 400 });

        try
        {
            await using var stream = file.OpenReadStream();
            var profile = await _accountService.UploadProfileImageAsync(
                _currentUser.GetUserId(), stream, file.FileName, file.ContentType);
            return profile == null ? Unauthorized() : Ok(profile);
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new ProblemDetails
            {
                Title = "Archivo no válido",
                Status = 400,
                Detail = ex.Message
            });
        }
    }

    [HttpPost("change-password")]
    [Authorize]
    [EnableRateLimiting("Auth")]
    public async Task<ActionResult> ChangePassword([FromBody] ChangePasswordRequest request)
    {
        var (success, message, statusCode) =
            await _accountService.ChangePasswordAsync(_currentUser.GetUserId(), request);

        if (!success)
            return StatusCode(statusCode ?? 400, new ProblemDetails
            {
                Title = statusCode == 401 ? "No autorizado" : statusCode == 404 ? "No encontrado" : "Solicitud inválida",
                Status = statusCode,
                Detail = message
            });

        return Ok(new { message = "Contraseña actualizada correctamente." });
    }

    [HttpPost("change-email/request")]
    [Authorize]
    [EnableRateLimiting("Auth")]
    public async Task<ActionResult> ChangeEmailRequest([FromBody] ChangeEmailRequest request)
    {
        var (success, message, confirmationUrl, statusCode) =
            await _accountService.ChangeEmailRequestAsync(_currentUser.GetUserId(), request);

        if (!success)
            return StatusCode(statusCode ?? 400, new ProblemDetails
            {
                Title = (statusCode ?? 400) == 409 ? "Correo en uso" : "Solicitud inválida",
                Status = statusCode ?? 400,
                Detail = message
            });

        var responseMessage = "Se ha enviado a la nueva dirección, si el correo ya existe.";
        if (confirmationUrl == null)
            return Ok(new { message = responseMessage });

        return Ok(new
        {
            message = "Se ha enviado un correo de confirmación a la nueva dirección.",
            confirmationUrl
        });
    }

    [HttpPost("change-email/confirm")]
    [Authorize]
    [EnableRateLimiting("Auth")]
    public async Task<ActionResult> ChangeEmailConfirm([FromBody] ChangeEmailConfirmRequest request)
    {
        var (success, message, statusCode) =
            await _accountService.ChangeEmailConfirmAsync(request.Token, _currentUser.GetUserId());

        if (!success)
            return StatusCode(statusCode ?? 400, new ProblemDetails
            {
                Title = (statusCode ?? 400) == 403 ? "Prohibido" : "Token inválido",
                Status = statusCode ?? 400,
                Detail = message
            });

        return Ok(new { message = "Correo electrónico actualizado correctamente." });
    }
}

