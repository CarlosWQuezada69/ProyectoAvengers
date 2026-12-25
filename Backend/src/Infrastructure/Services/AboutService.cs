using Microsoft.EntityFrameworkCore;
using ProyectoAvengers.Application.Interfaces;
using ProyectoAvengers.Application.Mapping;
using ProyectoAvengers.Domain.Entities;
using ProyectoAvengers.Domain.Exceptions;
using ProyectoAvengers.Infrastructure.Persistence;
using ProyectoAvengers.Infrastructure.Validation;
using ProyectoAvengers.Shared.DTOs;
using ProyectoAvengers.Shared.DTOs.Admin;

namespace ProyectoAvengers.Infrastructure.Services;

public class AboutService : IAboutService
{
    private static readonly HashSet<string> AllowedSections = new(StringComparer.OrdinalIgnoreCase)
    {
        "default", "founder", "employees", "location"
    };

    private readonly AppDbContext _context;
    private readonly IFileStorage _fileStorage;

    public AboutService(AppDbContext context, IFileStorage fileStorage)
    {
        _context = context;
        _fileStorage = fileStorage;
    }

    public async Task<AboutInfoDto> GetAboutAsync(CancellationToken ct = default)
    {
        var about = await _context.AboutInfos
            .AsNoTracking()
            .Include(a => a.Galleries.OrderBy(g => g.DisplayOrder))
            .FirstOrDefaultAsync(ct);

        return about == null ? new AboutInfoDto() : about.ToDto();
    }

    public async Task<AboutInfoDto> UpdateAboutAsync(UpdateAboutInfoRequest request, CancellationToken ct = default)
    {
        var about = await _context.AboutInfos
            .AsTracking()
            .Include(a => a.Galleries)
            .FirstOrDefaultAsync(ct);

        var content = ToContent(request);

        if (about == null)
        {
            about = new AboutInfo(content);
            _context.AboutInfos.Add(about);
        }
        else
        {
            about.UpdateDetails(content);
        }

        await _context.SaveChangesAsync(ct);

        return about.ToDto();
    }

    private static string? Clean(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static AboutContent ToContent(UpdateAboutInfoRequest request) => new(
        Title: request.Title.Trim(),
        History: request.History.Trim(),
        Mission: Clean(request.Mission),
        Vision: Clean(request.Vision),
        Values: Clean(request.Values),
        FounderDescription: Clean(request.FounderDescription),
        HeroEyebrow: Clean(request.HeroEyebrow),
        HistoryEyebrow: Clean(request.HistoryEyebrow),
        HistoryTitle: Clean(request.HistoryTitle),
        PurposeEyebrow: Clean(request.PurposeEyebrow),
        PurposeTitle: Clean(request.PurposeTitle),
        MissionTitle: Clean(request.MissionTitle),
        VisionTitle: Clean(request.VisionTitle),
        ValuesTitle: Clean(request.ValuesTitle),
        GalleryEyebrow: Clean(request.GalleryEyebrow),
        GalleryTitle: Clean(request.GalleryTitle),
        GeneralTitle: Clean(request.GeneralTitle),
        GeneralDescription: Clean(request.GeneralDescription),
        FounderLabel: Clean(request.FounderLabel),
        FounderHeading: Clean(request.FounderHeading),
        FounderSignature: Clean(request.FounderSignature),
        TeamTitle: Clean(request.TeamTitle),
        TeamDescription: Clean(request.TeamDescription),
        LocationTitle: Clean(request.LocationTitle),
        LocationDescription: Clean(request.LocationDescription),
        ContactEyebrow: Clean(request.ContactEyebrow),
        ContactTitle: Clean(request.ContactTitle),
        ContactText: Clean(request.ContactText));

    public async Task<AboutGalleryDto> UploadImageAsync(string section, FileUpload file, CancellationToken ct = default)
    {
        var normalizedSection = (section ?? string.Empty).Trim().ToLowerInvariant();
        if (!AllowedSections.Contains(normalizedSection))
            throw new BusinessRuleException("Sección de galería no válida.", 400);

        if (!file.HasFile)
            throw new BusinessRuleException("Archivo vacío.", 400);

        var about = await _context.AboutInfos
            .Include(a => a.Galleries)
            .FirstOrDefaultAsync(ct);

        if (about == null)
        {
            about = new AboutInfo(string.Empty, string.Empty, null, null, null);
            _context.AboutInfos.Add(about);
            await _context.SaveChangesAsync(ct);
        }

        await using var stream = file.Content;
        var validated = await ImageFileValidator.ValidateAsync(stream, file.ContentType, file.Length, ct: ct);

        var (folder, altText) = normalizedSection switch
        {
            "founder" => ("about/founder", "Fundador"),
            "employees" => ("about/employees", "Equipo"),
            "location" => ("about/location", "Ubicación"),
            _ => ("about", "Galería")
        };

        await using var validatedStream = new MemoryStream(validated.Bytes);
        var url = await _fileStorage.SaveAsync(validatedStream, $"image.{validated.Extension}", folder, ct);

        var image = about.AddImage(url, altText, about.Galleries.Count, normalizedSection);
        _context.AboutGalleries.Add(image);
        await _context.SaveChangesAsync(ct);

        return image.ToDto();
    }

    public async Task<AboutGalleryDto?> UpdateFramingAsync(
        Guid id, UpdateGalleryFramingRequest request, CancellationToken ct = default)
    {
        var image = await _context.AboutGalleries
            .AsTracking()
            .FirstOrDefaultAsync(i => i.Id == id, ct);

        if (image == null)
            return null;

        image.UpdateFraming(request.FocusX, request.FocusY, request.Zoom);
        await _context.SaveChangesAsync(ct);
        return image.ToDto();
    }

    public async Task<bool> DeleteImageAsync(Guid id, CancellationToken ct = default)
    {
        var image = await _context.AboutGalleries
            .AsTracking()
            .FirstOrDefaultAsync(i => i.Id == id, ct);

        if (image == null)
            return false;

        await _fileStorage.DeleteAsync(image.Url, ct);
        _context.AboutGalleries.Remove(image);
        await _context.SaveChangesAsync(ct);
        return true;
    }

    public async Task UpdateOrderAsync(List<UpdateGalleryOrderItem> order, CancellationToken ct = default)
    {
        var ids = order.Select(o => o.Id).ToList();
        var images = await _context.AboutGalleries
            .AsTracking()
            .Where(i => ids.Contains(i.Id))
            .ToListAsync(ct);

        foreach (var item in order)
        {
            var image = images.FirstOrDefault(i => i.Id == item.Id);
            if (image != null)
                image.UpdateOrder(item.DisplayOrder);
        }

        await _context.SaveChangesAsync(ct);
    }
}
