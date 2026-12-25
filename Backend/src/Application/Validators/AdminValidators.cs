using System.Text.Json;
using FluentValidation;
using ProyectoAvengers.Domain;
using ProyectoAvengers.Shared.DTOs.Admin;

namespace ProyectoAvengers.Application.Validators;

internal static class UrlRules
{
    public static bool IsSafeLink(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return true;
        var trimmed = value.Trim();
        if (trimmed.StartsWith('/')) return !trimmed.StartsWith("//");
        return Uri.TryCreate(trimmed, UriKind.Absolute, out var uri) &&
               (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp);
    }
}

public class CreateUserRequestValidator : AbstractValidator<CreateUserRequest>
{
    public CreateUserRequestValidator()
    {
        RuleFor(x => x.FirstName).NotEmpty().MaximumLength(100);
        RuleFor(x => x.LastName).NotEmpty().MaximumLength(100);
        RuleFor(x => x.Email).NotEmpty().EmailAddress().MaximumLength(255);
        RuleFor(x => x.Password).NotEmpty()
            .MinimumLength(PasswordPolicy.MinLength)
            .MaximumLength(PasswordPolicy.MaxLength)
            .Matches("[A-Za-z]").WithMessage(PasswordPolicy.Rule)
            .Matches("[0-9]").WithMessage(PasswordPolicy.Rule);
        RuleFor(x => x.Phone).MaximumLength(30);
        RuleFor(x => x.RoleIds).NotEmpty()
            .WithMessage("Debe asignar al menos un rol al usuario.");
    }
}

public class UpdateUserRequestValidator : AbstractValidator<UpdateUserRequest>
{
    public UpdateUserRequestValidator()
    {
        RuleFor(x => x.FirstName).NotEmpty().MaximumLength(100);
        RuleFor(x => x.LastName).NotEmpty().MaximumLength(100);
        RuleFor(x => x.Phone).MaximumLength(30);
    }
}

public class AssignRolesRequestValidator : AbstractValidator<AssignRolesRequest>
{
    public AssignRolesRequestValidator()
    {
        RuleFor(x => x.RoleIds).NotEmpty();
    }
}

public class CreateRoleRequestValidator : AbstractValidator<CreateRoleRequest>
{
    public CreateRoleRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(50);
        RuleFor(x => x.Description).MaximumLength(500);
        RuleFor(x => x.PermissionIds).NotEmpty()
            .WithMessage("Debe asignar al menos un permiso al rol.");
    }
}

public class UpdateRoleRequestValidator : AbstractValidator<UpdateRoleRequest>
{
    public UpdateRoleRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(50);
        RuleFor(x => x.Description).MaximumLength(500);
    }
}

public class AssignPermissionsRequestValidator : AbstractValidator<AssignPermissionsRequest>
{
    public AssignPermissionsRequestValidator()
    {
        RuleFor(x => x.PermissionIds).NotEmpty();
    }
}

public class UpdateSiteSettingRequestValidator : AbstractValidator<UpdateSiteSettingRequest>
{
    public UpdateSiteSettingRequestValidator()
    {
        RuleFor(x => x.Value).MaximumLength(20000);
    }
}

public class UpdateAboutInfoRequestValidator : AbstractValidator<UpdateAboutInfoRequest>
{
    public UpdateAboutInfoRequestValidator()
    {
        RuleFor(x => x.Title).NotEmpty().MaximumLength(200);
        RuleFor(x => x.History).NotEmpty().MaximumLength(20000);
        RuleFor(x => x.Mission).MaximumLength(5000);
        RuleFor(x => x.Vision).MaximumLength(5000);
        RuleFor(x => x.Values).MaximumLength(5000);
        RuleFor(x => x.FounderDescription).MaximumLength(5000);
        RuleFor(x => x.HeroEyebrow).MaximumLength(80);
        RuleFor(x => x.HistoryEyebrow).MaximumLength(80);
        RuleFor(x => x.HistoryTitle).MaximumLength(200);
        RuleFor(x => x.PurposeEyebrow).MaximumLength(120);
        RuleFor(x => x.PurposeTitle).MaximumLength(200);
        RuleFor(x => x.MissionTitle).MaximumLength(100);
        RuleFor(x => x.VisionTitle).MaximumLength(100);
        RuleFor(x => x.ValuesTitle).MaximumLength(100);
        RuleFor(x => x.GalleryEyebrow).MaximumLength(80);
        RuleFor(x => x.GalleryTitle).MaximumLength(200);
        RuleFor(x => x.GeneralTitle).MaximumLength(100);
        RuleFor(x => x.GeneralDescription).MaximumLength(5000);
        RuleFor(x => x.FounderLabel).MaximumLength(100);
        RuleFor(x => x.FounderHeading).MaximumLength(200);
        RuleFor(x => x.FounderSignature).MaximumLength(120);
        RuleFor(x => x.TeamTitle).MaximumLength(100);
        RuleFor(x => x.TeamDescription).MaximumLength(5000);
        RuleFor(x => x.LocationTitle).MaximumLength(100);
        RuleFor(x => x.LocationDescription).MaximumLength(5000);
        RuleFor(x => x.ContactEyebrow).MaximumLength(80);
        RuleFor(x => x.ContactTitle).MaximumLength(200);
        RuleFor(x => x.ContactText).MaximumLength(2000);
    }
}

public class UpdateGalleryOrderItemValidator : AbstractValidator<UpdateGalleryOrderItem>
{
    public UpdateGalleryOrderItemValidator()
    {
        RuleFor(x => x.DisplayOrder).InclusiveBetween(0, 100000);
    }
}

public class UpdateGalleryFramingRequestValidator : AbstractValidator<UpdateGalleryFramingRequest>
{
    public UpdateGalleryFramingRequestValidator()
    {
        RuleFor(x => x.FocusX).InclusiveBetween(0, 100);
        RuleFor(x => x.FocusY).InclusiveBetween(0, 100);
        RuleFor(x => x.Zoom).InclusiveBetween(100, 300);
    }
}

public class CreateCategoryRequestValidator : AbstractValidator<CreateCategoryRequest>
{
    public CreateCategoryRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(150);
        RuleFor(x => x.Slug).NotEmpty().MaximumLength(150)
            .Matches(Constants.SlugPattern);
        RuleFor(x => x.Description).MaximumLength(2000);
        RuleFor(x => x.ImageUrl).MaximumLength(500).Must(UrlRules.IsSafeLink);
        RuleFor(x => x.DisplayOrder).InclusiveBetween(0, 100000);
    }
}

public class UpdateCategoryRequestValidator : AbstractValidator<UpdateCategoryRequest>
{
    public UpdateCategoryRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(150);
        RuleFor(x => x.Slug).NotEmpty().MaximumLength(150)
            .Matches(Constants.SlugPattern);
        RuleFor(x => x.Description).MaximumLength(2000);
        RuleFor(x => x.ImageUrl).MaximumLength(500).Must(UrlRules.IsSafeLink);
        RuleFor(x => x.DisplayOrder).InclusiveBetween(0, 100000);
    }
}

public class CreateProductRequestValidator : AbstractValidator<CreateProductRequest>
{
    public CreateProductRequestValidator()
    {
        RuleFor(x => x.Sku).NotEmpty().MaximumLength(50);
        RuleFor(x => x.Name).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Slug).NotEmpty().MaximumLength(200)
            .Matches(Constants.SlugPattern);
        RuleFor(x => x.Description).MaximumLength(5000);
        RuleFor(x => x.Price).GreaterThan(0);
        RuleFor(x => x.CompareAtPrice).GreaterThanOrEqualTo(0).When(x => x.CompareAtPrice.HasValue);
        RuleFor(x => x.Stock).GreaterThanOrEqualTo(0);
        RuleFor(x => x.TaxRate).Must(rate => rate is 0m or 0.16m or 0.18m)
            .WithMessage("El ITBIS debe ser 18%, 16% o exento.");
    }
}

public class UpdateProductRequestValidator : AbstractValidator<UpdateProductRequest>
{
    public UpdateProductRequestValidator()
    {
        RuleFor(x => x.Sku).NotEmpty().MaximumLength(50);
        RuleFor(x => x.Name).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Slug).NotEmpty().MaximumLength(200)
            .Matches(Constants.SlugPattern);
        RuleFor(x => x.Description).MaximumLength(5000);
        RuleFor(x => x.Price).GreaterThan(0);
        RuleFor(x => x.CompareAtPrice).GreaterThanOrEqualTo(0).When(x => x.CompareAtPrice.HasValue);
        RuleFor(x => x.Stock).GreaterThanOrEqualTo(0);
        RuleFor(x => x.TaxRate).Must(rate => rate is 0m or 0.16m or 0.18m)
            .WithMessage("El ITBIS debe ser 18%, 16% o exento.");
        RuleFor(x => x.RowVersion).MaximumLength(256);
    }
}

public class UpdateImageOrderItemValidator : AbstractValidator<UpdateImageOrderItem>
{
    public UpdateImageOrderItemValidator()
    {
        RuleFor(x => x.DisplayOrder).InclusiveBetween(0, 100000);
    }
}

internal static class RestrictionRules
{
    private static readonly string[] AllowedTypes =
        ["AGE_MIN", "PURCHASE_LIMIT_USER", "PURCHASE_LIMIT_ORDER", "AVAILABILITY_WINDOW", "GEOGRAPHIC", "LIMITED_STOCK"];

    public static bool IsAllowedType(string value) => AllowedTypes.Contains(value);

    public static bool IsValidJsonConfig(string? config)
    {
        if (string.IsNullOrWhiteSpace(config)) return false;
        if (config.Length > 2000) return false;
        try
        {
            using var doc = JsonDocument.Parse(config);
            return doc.RootElement.ValueKind == JsonValueKind.Object;
        }
        catch (JsonException)
        {
            return false;
        }
    }
}

public class CreateRestrictionRequestValidator : AbstractValidator<CreateRestrictionRequest>
{
    public CreateRestrictionRequestValidator()
    {
        RuleFor(x => x.RestrictionType).NotEmpty()
            .Must(RestrictionRules.IsAllowedType)
            .WithMessage("Tipo de restricción no válido");
        RuleFor(x => x.Config).Must(RestrictionRules.IsValidJsonConfig)
            .WithMessage("La configuración debe ser un objeto JSON válido (máx. 2000 caracteres).");
        RuleFor(x => x.EndsAt).GreaterThanOrEqualTo(x => x.StartsAt)
            .When(x => x.StartsAt.HasValue && x.EndsAt.HasValue)
            .WithMessage("La fecha de fin debe ser posterior a la de inicio.");
    }
}

public class UpdateRestrictionRequestValidator : AbstractValidator<UpdateRestrictionRequest>
{
    public UpdateRestrictionRequestValidator()
    {
        RuleFor(x => x.RestrictionType).NotEmpty()
            .Must(RestrictionRules.IsAllowedType)
            .WithMessage("Tipo de restricción no válido");
        RuleFor(x => x.Config).Must(RestrictionRules.IsValidJsonConfig)
            .WithMessage("La configuración debe ser un objeto JSON válido (máx. 2000 caracteres).");
        RuleFor(x => x.EndsAt).GreaterThanOrEqualTo(x => x.StartsAt)
            .When(x => x.StartsAt.HasValue && x.EndsAt.HasValue)
            .WithMessage("La fecha de fin debe ser posterior a la de inicio.");
    }
}

public class CreateSliderItemRequestValidator : AbstractValidator<CreateSliderItemRequest>
{
    public CreateSliderItemRequestValidator()
    {
        RuleFor(x => x.Title).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Subtitle).MaximumLength(300);
        RuleFor(x => x.Description).MaximumLength(600);
        RuleFor(x => x.CtaLabel).MaximumLength(80);
        RuleFor(x => x.LinkUrl).MaximumLength(500).Must(UrlRules.IsSafeLink);
        RuleFor(x => x.DisplayOrder).InclusiveBetween(0, 100000);
        RuleFor(x => x.EndsAt).GreaterThanOrEqualTo(x => x.StartsAt)
            .When(x => x.StartsAt.HasValue && x.EndsAt.HasValue);
    }
}

public class UpdateSliderItemRequestValidator : AbstractValidator<UpdateSliderItemRequest>
{
    public UpdateSliderItemRequestValidator()
    {
        RuleFor(x => x.Title).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Subtitle).MaximumLength(300);
        RuleFor(x => x.Description).MaximumLength(600);
        RuleFor(x => x.CtaLabel).MaximumLength(80);
        RuleFor(x => x.LinkUrl).MaximumLength(500).Must(UrlRules.IsSafeLink);
        RuleFor(x => x.DisplayOrder).InclusiveBetween(0, 100000);
        RuleFor(x => x.EndsAt).GreaterThanOrEqualTo(x => x.StartsAt)
            .When(x => x.StartsAt.HasValue && x.EndsAt.HasValue);
    }
}

public class UpdateSliderOrderItemValidator : AbstractValidator<UpdateSliderOrderItem>
{
    public UpdateSliderOrderItemValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.DisplayOrder).InclusiveBetween(0, 100000);
    }
}

public class TrackPageViewRequestValidator : AbstractValidator<TrackPageViewRequest>
{
    public TrackPageViewRequestValidator()
    {
        RuleFor(x => x.Page).NotEmpty().MaximumLength(40);
    }
}
