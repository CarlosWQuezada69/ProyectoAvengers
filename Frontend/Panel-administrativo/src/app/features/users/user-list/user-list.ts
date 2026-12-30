import { Component, inject, OnInit, ChangeDetectionStrategy, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { UsersService } from '../../../core/services/users.service';
import { AuthService } from '../../../core/services/auth.service';
import { ButtonComponent } from '../../../shared/components/button/button';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { IconComponent } from '../../../shared/components/icon/icon';
import { RowMenuComponent } from '../../../shared/components/row-menu/row-menu';
import { HasPermissionDirective } from '../../../shared/directives/has-permission.directive';
import { ConfirmDialogService } from '../../../shared/services/confirm-dialog.service';
import { ToastService } from '../../../shared/services/toast.service';
import type { User } from '../../../core/models/user';
import { RevealDirective } from '../../../shared/directives/reveal.directive';

@Component({
  selector: 'app-user-list',
  imports: [DatePipe, RouterLink, FormsModule, ButtonComponent, BadgeComponent, IconComponent, RowMenuComponent, HasPermissionDirective, RevealDirective],
  templateUrl: './user-list.html',
  styleUrl: './user-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserListComponent implements OnInit {
  private usersService = inject(UsersService);
  private authService = inject(AuthService);
  private confirmDialog = inject(ConfirmDialogService);
  private toast = inject(ToastService);

  protected users = signal<User[]>([]);
  protected loading = signal(true);
  protected search = '';
  protected page = 1;
  protected pageSize = 20;
  protected totalCount = signal(0);

  protected readonly currentUserId = this.authService.user;

  ngOnInit(): void {
    this.loadUsers();
  }

  protected loadUsers(): void {
    this.loading.set(true);
    this.usersService.list({ search: this.search || undefined, page: this.page, pageSize: this.pageSize })
      .subscribe({
        next: res => {
          this.users.set(res.data); this.totalCount.set(res.totalCount); this.loading.set(false);
          if (res.data.length === 0) {
            this.toast.info(this.search
              ? 'No se encontraron usuarios para tu búsqueda'
              : 'Aún no hay usuarios registrados');
          }
        },
        error: () => this.loading.set(false),
      });
  }

  protected onSearch(): void {
    this.page = 1;
    this.loadUsers();
  }

  protected onPage(p: number): void {
    this.page = p;
    this.loadUsers();
  }

  protected async revokeOwnSessions(): Promise<void> {
    const me = this.currentUserId();
    if (!me) return;
    const confirmed = await this.confirmDialog.confirm(
      '¿Cerrar todas tus demás sesiones activas? Tu sesión actual se mantendrá abierta.'
    );
    if (!confirmed) return;

    this.usersService.revokeSessions(me.id).subscribe({
      next: res => {
        if (res?.accessToken) this.authService.setTokens(res.accessToken);
        this.toast.success('Se cerraron tus demás sesiones');
      },
      error: () => this.toast.error('No se pudieron cerrar las sesiones'),
    });
  }

  protected async revokeSessions(user: User): Promise<void> {
    const confirmed = await this.confirmDialog.confirm(
      `¿Cerrar todas las sesiones activas de ${user.firstName} ${user.lastName}?`
    );
    if (!confirmed) return;

    this.usersService.revokeSessions(user.id).subscribe({
      next: () => this.toast.success('Se cerraron todas las sesiones del usuario'),
      error: () => this.toast.error('No se pudieron cerrar las sesiones'),
    });
  }

  protected async deleteUser(id: string): Promise<void> {
    const confirmed = await this.confirmDialog.confirm('¿Eliminar este usuario? Esta acción no se puede deshacer.');
    if (!confirmed) return;
    this.usersService.delete(id).subscribe({
      next: () => {
        this.toast.success('Usuario eliminado');
        this.loadUsers();
      },
      error: () => this.toast.error('No se pudo eliminar el usuario'),
    });
  }
}
