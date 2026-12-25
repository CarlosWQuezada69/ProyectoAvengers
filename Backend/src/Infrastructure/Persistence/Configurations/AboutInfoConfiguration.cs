using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ProyectoAvengers.Domain.Entities;

namespace ProyectoAvengers.Infrastructure.Persistence.Configurations;

public class AboutInfoConfiguration : IEntityTypeConfiguration<AboutInfo>
{
    public void Configure(EntityTypeBuilder<AboutInfo> builder)
    {
        builder.ToTable("about_info");

        builder.HasKey(e => e.Id);

        builder.Property(e => e.Id)
            .HasColumnName("id")
            .HasDefaultValueSql("gen_random_uuid()");

        builder.Property(e => e.Title)
            .HasColumnName("title")
            .HasMaxLength(200)
            .IsRequired();

        builder.Property(e => e.History)
            .HasColumnName("history")
            .HasColumnType("text")
            .IsRequired();

        builder.Property(e => e.Mission)
            .HasColumnName("mission")
            .HasColumnType("text");

        builder.Property(e => e.Vision)
            .HasColumnName("vision")
            .HasColumnType("text");

        builder.Property(e => e.Values)
            .HasColumnName("values")
            .HasColumnType("text");

        builder.Property(e => e.FounderDescription)
            .HasColumnName("founder_description")
            .HasColumnType("text");

        builder.Property(e => e.HeroEyebrow).HasColumnName("hero_eyebrow").HasColumnType("text");
        builder.Property(e => e.HistoryEyebrow).HasColumnName("history_eyebrow").HasColumnType("text");
        builder.Property(e => e.HistoryTitle).HasColumnName("history_title").HasColumnType("text");
        builder.Property(e => e.PurposeEyebrow).HasColumnName("purpose_eyebrow").HasColumnType("text");
        builder.Property(e => e.PurposeTitle).HasColumnName("purpose_title").HasColumnType("text");
        builder.Property(e => e.MissionTitle).HasColumnName("mission_title").HasColumnType("text");
        builder.Property(e => e.VisionTitle).HasColumnName("vision_title").HasColumnType("text");
        builder.Property(e => e.ValuesTitle).HasColumnName("values_title").HasColumnType("text");
        builder.Property(e => e.GalleryEyebrow).HasColumnName("gallery_eyebrow").HasColumnType("text");
        builder.Property(e => e.GalleryTitle).HasColumnName("gallery_title").HasColumnType("text");
        builder.Property(e => e.GeneralTitle).HasColumnName("general_title").HasColumnType("text");
        builder.Property(e => e.GeneralDescription).HasColumnName("general_description").HasColumnType("text");
        builder.Property(e => e.FounderLabel).HasColumnName("founder_label").HasColumnType("text");
        builder.Property(e => e.FounderHeading).HasColumnName("founder_heading").HasColumnType("text");
        builder.Property(e => e.FounderSignature).HasColumnName("founder_signature").HasColumnType("text");
        builder.Property(e => e.TeamTitle).HasColumnName("team_title").HasColumnType("text");
        builder.Property(e => e.TeamDescription).HasColumnName("team_description").HasColumnType("text");
        builder.Property(e => e.LocationTitle).HasColumnName("location_title").HasColumnType("text");
        builder.Property(e => e.LocationDescription).HasColumnName("location_description").HasColumnType("text");
        builder.Property(e => e.ContactEyebrow).HasColumnName("contact_eyebrow").HasColumnType("text");
        builder.Property(e => e.ContactTitle).HasColumnName("contact_title").HasColumnType("text");
        builder.Property(e => e.ContactText).HasColumnName("contact_text").HasColumnType("text");

        builder.Property(e => e.CreatedAt)
            .HasColumnName("created_at")
            .HasDefaultValueSql("now()")
            .IsRequired();

        builder.Property(e => e.UpdatedAt)
            .HasColumnName("updated_at");
    }
}