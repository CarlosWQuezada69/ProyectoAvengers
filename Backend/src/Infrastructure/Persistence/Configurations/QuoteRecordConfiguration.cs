using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ProyectoAvengers.Domain.Entities;
using ProyectoAvengers.Infrastructure.Persistence;

namespace ProyectoAvengers.Infrastructure.Persistence.Configurations;

public class QuoteRecordConfiguration : IEntityTypeConfiguration<QuoteRecord>
{
    public void Configure(EntityTypeBuilder<QuoteRecord> builder)
    {
        builder.ToTable("quote_records");

        builder.HasKey(e => e.Id);

        builder.Property(e => e.Id)
            .HasColumnName("id")
            .HasDefaultValueSql("gen_random_uuid()");

        builder.Property(e => e.Number)
            .HasColumnName("number")
            .HasMaxLength(32)
            .IsRequired();

        builder.HasIndex(e => e.Number)
            .IsUnique()
            .HasDatabaseName("uq_quote_records_number");

        builder.Property(e => e.Year)
            .HasColumnName("year")
            .IsRequired();

        builder.Property(e => e.Sequence)
            .HasColumnName("sequence")
            .IsRequired();

        builder.HasIndex(e => new { e.Year, e.Sequence })
            .IsUnique()
            .HasDatabaseName("uq_quote_records_year_sequence");

        builder.Property(e => e.CreatedAt)
            .HasColumnName("created_at")
            .HasDefaultValueSql("now()")
            .IsRequired();
    }
}
