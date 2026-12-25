namespace ProyectoAvengers.Shared.DTOs.Admin;

public class AboutInfoDto
{
    public Guid Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string History { get; set; } = string.Empty;
    public string? Mission { get; set; }
    public string? Vision { get; set; }
    public string? Values { get; set; }
    public string? FounderDescription { get; set; }
    public string? HeroEyebrow { get; set; }
    public string? HistoryEyebrow { get; set; }
    public string? HistoryTitle { get; set; }
    public string? PurposeEyebrow { get; set; }
    public string? PurposeTitle { get; set; }
    public string? MissionTitle { get; set; }
    public string? VisionTitle { get; set; }
    public string? ValuesTitle { get; set; }
    public string? GalleryEyebrow { get; set; }
    public string? GalleryTitle { get; set; }
    public string? GeneralTitle { get; set; }
    public string? GeneralDescription { get; set; }
    public string? FounderLabel { get; set; }
    public string? FounderHeading { get; set; }
    public string? FounderSignature { get; set; }
    public string? TeamTitle { get; set; }
    public string? TeamDescription { get; set; }
    public string? LocationTitle { get; set; }
    public string? LocationDescription { get; set; }
    public string? ContactEyebrow { get; set; }
    public string? ContactTitle { get; set; }
    public string? ContactText { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
    public List<AboutGalleryDto> Gallery { get; set; } = new();
}

public class AboutGalleryDto
{
    public Guid Id { get; set; }
    public string Url { get; set; } = string.Empty;
    public string? AltText { get; set; }
    public int DisplayOrder { get; set; }
    public string Section { get; set; } = string.Empty;
    public int FocusX { get; set; } = 50;
    public int FocusY { get; set; } = 50;
    public int Zoom { get; set; } = 100;
}

public class UpdateAboutInfoRequest
{
    public string Title { get; set; } = string.Empty;
    public string History { get; set; } = string.Empty;
    public string? Mission { get; set; }
    public string? Vision { get; set; }
    public string? Values { get; set; }
    public string? FounderDescription { get; set; }
    public string? HeroEyebrow { get; set; }
    public string? HistoryEyebrow { get; set; }
    public string? HistoryTitle { get; set; }
    public string? PurposeEyebrow { get; set; }
    public string? PurposeTitle { get; set; }
    public string? MissionTitle { get; set; }
    public string? VisionTitle { get; set; }
    public string? ValuesTitle { get; set; }
    public string? GalleryEyebrow { get; set; }
    public string? GalleryTitle { get; set; }
    public string? GeneralTitle { get; set; }
    public string? GeneralDescription { get; set; }
    public string? FounderLabel { get; set; }
    public string? FounderHeading { get; set; }
    public string? FounderSignature { get; set; }
    public string? TeamTitle { get; set; }
    public string? TeamDescription { get; set; }
    public string? LocationTitle { get; set; }
    public string? LocationDescription { get; set; }
    public string? ContactEyebrow { get; set; }
    public string? ContactTitle { get; set; }
    public string? ContactText { get; set; }
}

public class UpdateGalleryOrderItem
{
    public Guid Id { get; set; }
    public int DisplayOrder { get; set; }
}

public class UpdateGalleryFramingRequest
{
    public int FocusX { get; set; } = 50;
    public int FocusY { get; set; } = 50;
    public int Zoom { get; set; } = 100;
}
