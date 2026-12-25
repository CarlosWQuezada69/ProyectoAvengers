namespace ProyectoAvengers.Domain.Entities;

public class AboutGallery
{
    public Guid Id { get; private set; }
    public Guid AboutInfoId { get; private set; }
    public string Url { get; private set; } = string.Empty;
    public string? AltText { get; private set; }
    public int DisplayOrder { get; private set; }
    public string Section { get; private set; } = string.Empty;
    public int FocusX { get; private set; } = 50;
    public int FocusY { get; private set; } = 50;
    public int Zoom { get; private set; } = 100;

    public AboutInfo AboutInfo { get; private set; } = null!;

    private AboutGallery() { }

    public AboutGallery(
        Guid aboutInfoId, string url, string? altText, int displayOrder, string section,
        int focusX = 50, int focusY = 50, int zoom = 100)
    {
        Id = Guid.NewGuid();
        AboutInfoId = aboutInfoId;
        Url = url;
        AltText = altText;
        DisplayOrder = displayOrder;
        Section = section;
        FocusX = Math.Clamp(focusX, 0, 100);
        FocusY = Math.Clamp(focusY, 0, 100);
        Zoom = Math.Clamp(zoom, 100, 300);
    }

    public void UpdateOrder(int displayOrder) => DisplayOrder = displayOrder;

    public void UpdateFraming(int focusX, int focusY, int zoom)
    {
        FocusX = Math.Clamp(focusX, 0, 100);
        FocusY = Math.Clamp(focusY, 0, 100);
        Zoom = Math.Clamp(zoom, 100, 300);
    }
}