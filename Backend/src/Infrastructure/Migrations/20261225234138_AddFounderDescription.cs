using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ProyectoAvengers.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddFounderDescription : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "founder_description",
                table: "about_info",
                type: "text",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "founder_description",
                table: "about_info");
        }
    }
}
