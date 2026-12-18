using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ProyectoAvengers.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class CleanupOrphanUserRoles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Limpieza de datos: elimina asignaciones de rol de usuarios
            // eliminados lógicamente para que no bloqueen el borrado de roles.
            migrationBuilder.Sql(
                """
                DELETE FROM user_roles ur
                USING users u
                WHERE ur.user_id = u.id
                  AND u.deleted_at IS NOT NULL;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Limpieza de datos irreversible: no se restauran asignaciones huérfanas.
        }
    }
}
