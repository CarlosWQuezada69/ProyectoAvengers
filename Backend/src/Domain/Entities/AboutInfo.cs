namespace ProyectoAvengers.Domain.Entities;

public class AboutInfo
{
    public Guid Id { get; private set; }
    public string Title { get; private set; } = string.Empty;
    public string History { get; private set; } = string.Empty;
    public string? Mission { get; private set; }
    public string? Vision { get; private set; }
    public string? Values { get; private set; }
    public string? FounderDescription { get; private set; }
    public string? HeroEyebrow { get; private set; }
    public string? HistoryEyebrow { get; private set; }
    public string? HistoryTitle { get; private set; }
    public string? PurposeEyebrow { get; private set; }
    public string? PurposeTitle { get; private set; }
    public string? MissionTitle { get; private set; }
    public string? VisionTitle { get; private set; }
    public string? ValuesTitle { get; private set; }
    public string? GalleryEyebrow { get; private set; }
    public string? GalleryTitle { get; private set; }
    public string? GeneralTitle { get; private set; }
    public string? GeneralDescription { get; private set; }
    public string? FounderLabel { get; private set; }
    public string? FounderHeading { get; private set; }
    public string? FounderSignature { get; private set; }
    public string? TeamTitle { get; private set; }
    public string? TeamDescription { get; private set; }
    public string? LocationTitle { get; private set; }
    public string? LocationDescription { get; private set; }
    public string? ContactEyebrow { get; private set; }
    public string? ContactTitle { get; private set; }
    public string? ContactText { get; private set; }
    public DateTime CreatedAt { get; private set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; private set; }

    public ICollection<AboutGallery> Galleries { get; private set; } = new List<AboutGallery>();

    private AboutInfo() { }

    public AboutInfo(string title, string history, string? mission, string? vision, string? values, string? founderDescription = null)
        : this(new AboutContent(title, history, mission, vision, values, founderDescription))
    {
    }

    public AboutInfo(AboutContent content)
    {
        Id = Guid.NewGuid();
        CreatedAt = DateTime.UtcNow;
        ApplyContent(content);
    }

    public void UpdateDetails(string title, string history, string? mission, string? vision, string? values, string? founderDescription = null)
        => UpdateDetails(new AboutContent(title, history, mission, vision, values, founderDescription));

    public void UpdateDetails(AboutContent content)
    {
        ApplyContent(content);
        UpdatedAt = DateTime.UtcNow;
    }

    private void ApplyContent(AboutContent content)
    {
        Title = content.Title;
        History = content.History;
        Mission = content.Mission;
        Vision = content.Vision;
        Values = content.Values;
        FounderDescription = content.FounderDescription;
        HeroEyebrow = content.HeroEyebrow;
        HistoryEyebrow = content.HistoryEyebrow;
        HistoryTitle = content.HistoryTitle;
        PurposeEyebrow = content.PurposeEyebrow;
        PurposeTitle = content.PurposeTitle;
        MissionTitle = content.MissionTitle;
        VisionTitle = content.VisionTitle;
        ValuesTitle = content.ValuesTitle;
        GalleryEyebrow = content.GalleryEyebrow;
        GalleryTitle = content.GalleryTitle;
        GeneralTitle = content.GeneralTitle;
        GeneralDescription = content.GeneralDescription;
        FounderLabel = content.FounderLabel;
        FounderHeading = content.FounderHeading;
        FounderSignature = content.FounderSignature;
        TeamTitle = content.TeamTitle;
        TeamDescription = content.TeamDescription;
        LocationTitle = content.LocationTitle;
        LocationDescription = content.LocationDescription;
        ContactEyebrow = content.ContactEyebrow;
        ContactTitle = content.ContactTitle;
        ContactText = content.ContactText;
    }

    public AboutGallery AddImage(string url, string? altText, int displayOrder, string section)
    {
        var image = new AboutGallery(Id, url, altText, displayOrder, section);
        Galleries.Add(image);
        return image;
    }

    public void RemoveImage(AboutGallery image) => Galleries.Remove(image);
}
