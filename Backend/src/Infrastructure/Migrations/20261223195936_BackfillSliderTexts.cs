using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ProyectoAvengers.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class BackfillSliderTexts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Los slides existentes pasan a tener explícitos los textos que la tienda
            // mostraba por defecto, para que aparezcan y se puedan editar desde el panel.
            migrationBuilder.Sql("""
                UPDATE slider_items
                SET description = 'Piezas seleccionadas a mano, con certificado de calidad, envío asegurado y garantía de por vida.'
                WHERE description IS NULL OR btrim(description) = '';
                """);

            migrationBuilder.Sql("""
                UPDATE slider_items
                SET cta_label = 'Ver colección'
                WHERE cta_label IS NULL OR btrim(cta_label) = '';
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Migración de datos: no se revierte para no perder textos editados.
        }
    }
}
