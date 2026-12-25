using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ProyectoAvengers.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddAboutEditableContent : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "contact_eyebrow",
                table: "about_info",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "contact_text",
                table: "about_info",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "contact_title",
                table: "about_info",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "founder_heading",
                table: "about_info",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "founder_label",
                table: "about_info",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "founder_signature",
                table: "about_info",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "gallery_eyebrow",
                table: "about_info",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "gallery_title",
                table: "about_info",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "general_description",
                table: "about_info",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "general_title",
                table: "about_info",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "hero_eyebrow",
                table: "about_info",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "history_eyebrow",
                table: "about_info",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "history_title",
                table: "about_info",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "location_description",
                table: "about_info",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "location_title",
                table: "about_info",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "mission_title",
                table: "about_info",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "purpose_eyebrow",
                table: "about_info",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "purpose_title",
                table: "about_info",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "team_description",
                table: "about_info",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "team_title",
                table: "about_info",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "values_title",
                table: "about_info",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "vision_title",
                table: "about_info",
                type: "text",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "contact_eyebrow",
                table: "about_info");

            migrationBuilder.DropColumn(
                name: "contact_text",
                table: "about_info");

            migrationBuilder.DropColumn(
                name: "contact_title",
                table: "about_info");

            migrationBuilder.DropColumn(
                name: "founder_heading",
                table: "about_info");

            migrationBuilder.DropColumn(
                name: "founder_label",
                table: "about_info");

            migrationBuilder.DropColumn(
                name: "founder_signature",
                table: "about_info");

            migrationBuilder.DropColumn(
                name: "gallery_eyebrow",
                table: "about_info");

            migrationBuilder.DropColumn(
                name: "gallery_title",
                table: "about_info");

            migrationBuilder.DropColumn(
                name: "general_description",
                table: "about_info");

            migrationBuilder.DropColumn(
                name: "general_title",
                table: "about_info");

            migrationBuilder.DropColumn(
                name: "hero_eyebrow",
                table: "about_info");

            migrationBuilder.DropColumn(
                name: "history_eyebrow",
                table: "about_info");

            migrationBuilder.DropColumn(
                name: "history_title",
                table: "about_info");

            migrationBuilder.DropColumn(
                name: "location_description",
                table: "about_info");

            migrationBuilder.DropColumn(
                name: "location_title",
                table: "about_info");

            migrationBuilder.DropColumn(
                name: "mission_title",
                table: "about_info");

            migrationBuilder.DropColumn(
                name: "purpose_eyebrow",
                table: "about_info");

            migrationBuilder.DropColumn(
                name: "purpose_title",
                table: "about_info");

            migrationBuilder.DropColumn(
                name: "team_description",
                table: "about_info");

            migrationBuilder.DropColumn(
                name: "team_title",
                table: "about_info");

            migrationBuilder.DropColumn(
                name: "values_title",
                table: "about_info");

            migrationBuilder.DropColumn(
                name: "vision_title",
                table: "about_info");
        }
    }
}
