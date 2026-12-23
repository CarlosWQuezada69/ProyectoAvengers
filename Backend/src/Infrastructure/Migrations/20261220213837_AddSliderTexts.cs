using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ProyectoAvengers.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddSliderTexts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "cta_label",
                table: "slider_items",
                type: "character varying(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "description",
                table: "slider_items",
                type: "character varying(600)",
                maxLength: 600,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "cta_label",
                table: "slider_items");

            migrationBuilder.DropColumn(
                name: "description",
                table: "slider_items");
        }
    }
}
