namespace ProyectoAvengers.Domain.Entities;

public class RefreshToken
{
    public Guid Id { get; private set; }
    public Guid UserId { get; private set; }
    public string Token { get; private set; } = string.Empty;
    public DateTime ExpiresAt { get; private set; }
    public DateTime? RevokedAt { get; private set; }
    public string? RevokedReason { get; private set; }
    public string? CreatedByIp { get; private set; }
    public string? UserAgent { get; private set; }
    public DateTime? LastUsedAt { get; private set; }
    public DateTime CreatedAt { get; private set; } = DateTime.UtcNow;

    public User User { get; private set; } = null!;

    private RefreshToken() { }

    public RefreshToken(Guid userId, string token, DateTime expiresAt, string? createdByIp, string? userAgent = null)
    {
        Id = Guid.NewGuid();
        UserId = userId;
        Token = token;
        ExpiresAt = expiresAt;
        CreatedByIp = createdByIp;
        UserAgent = userAgent is { Length: > 300 } ? userAgent[..300] : userAgent;
        CreatedAt = DateTime.UtcNow;
    }

    public void MarkUsed() => LastUsedAt = DateTime.UtcNow;

    public void Revoke(string? reason = null)
    {
        RevokedAt = DateTime.UtcNow;
        RevokedReason = reason is { Length: > 100 } ? reason[..100] : reason;
    }
}
