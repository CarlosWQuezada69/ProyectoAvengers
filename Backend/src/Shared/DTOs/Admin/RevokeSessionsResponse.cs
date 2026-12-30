namespace ProyectoAvengers.Shared.DTOs.Admin;

public class RevokeSessionsResponse
{
    public string? AccessToken { get; set; }
    public int ExpiresIn { get; set; }
    public bool KeptActiveSession { get; set; }
}
