import { Component, inject, OnInit, ChangeDetectionStrategy, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { RolesService, PermissionsService } from '../../../core/services/roles.service';
import { AuthService } from '../../../core/services/auth.service';
import { ButtonComponent } from '../../../shared/components/button/button';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { IconComponent } from '../../../shared/components/icon/icon';
import { RowMenuComponent } from '../../../shared/components/row-menu/row-menu';
import { InputComponent } from '../../../shared/components/input/input';
import { TextareaComponent } from '../../../shared/components/textarea/textarea';
import { ModalComponent } from '../../../shared/components/modal/modal';
import { HasPermissionDirective } from '../../../shared/directives/has-permission.directive';
import { RevealDirective } from '../../../shared/directives/reveal.directive';
import { ConfirmDialogService } from '../../../shared/services/confirm-dialog.service';
import { ToastService } from '../../../shared/services/toast.service';
import type { Role } from '../../../core/models/role';
import type { Permission } from '../../../core/models/permission';

@Component({
  selector: 'app-role-list',
  imports: [RouterLink, ReactiveFormsModule, ButtonComponent, BadgeComponent, IconComponent, RowMenuComponent, InputComponent, TextareaComponent, ModalComponent, HasPermissionDirective, RevealDirective],
  templateUrl: './role-list.html',
  styleUrl: './role-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleListComponent implements OnInit {
  private rolesService = inject(RolesService);
  private permissionsService = inject(PermissionsService);
  private authService = inject(AuthService);
  private toast = inject(ToastService);
  private confirmDialog = inject(ConfirmDialogService);

  protected roles = signal<Role[]>([]);
  protected loading = signal(true);
  protected loadError = signal(false);

  protected createOpen = signal(false);
  protected creating = signal(false);
  protected permissions = signal<Permission[]>([]);
  protected selectedPermissionIds = signal<string[]>([]);

  protected createForm = new FormGroup({
    name: new FormControl('', [Validators.required, Validators.maxLength(100)]),
    description: new FormControl(''),
  });

  protected readonly currentUser = this.authService.user;
  protected readonly myPermissions = this.authService.permissions;

  ngOnInit(): void {
    this.loadRoles();
  }

  protected loadRoles(): void {
    this.loadError.set(false);
    this.rolesService.list().subscribe({
      next: data => {
        this.roles.set(data);
        this.loading.set(false);
        if (data.length === 0) this.toast.info('Aún no hay roles registrados');
      },
      error: () => {
        this.roles.set([]);
        this.loadError.set(true);
        this.loading.set(false);
      },
    });
  }

  protected openCreateModal(): void {
    this.createForm.reset({ name: '', description: '' });
    this.selectedPermissionIds.set([]);
    this.creating.set(false);
    this.createOpen.set(true);
    if (this.permissions().length === 0) {
      this.permissionsService.list().subscribe({
        next: data => this.permissions.set(data),
      });
    }
  }

  protected closeCreateModal(): void {
    if (this.creating()) return;
    this.createOpen.set(false);
  }

  protected groupedPermissions(): { module: string; perms: Permission[] }[] {
    const groups = new Map<string, Permission[]>();
    for (const p of this.permissions()) {
      if (!groups.has(p.module)) groups.set(p.module, []);
      groups.get(p.module)!.push(p);
    }
    return Array.from(groups.entries()).map(([module, perms]) => ({ module, perms }));
  }

  protected togglePermission(permId: string): void {
    const current = this.selectedPermissionIds();
    this.selectedPermissionIds.set(
      current.includes(permId)
        ? current.filter(id => id !== permId)
        : [...current, permId]
    );
  }

  protected createRole(): void {
    const permissionIds = this.selectedPermissionIds();
    if (this.createForm.invalid || permissionIds.length === 0 || this.creating()) return;

    const value = this.createForm.getRawValue();
    this.creating.set(true);
    this.rolesService.create({
      name: value.name?.trim() ?? '',
      description: value.description?.trim() || undefined,
      permissionIds,
    }).subscribe({
      next: () => {
        this.creating.set(false);
        this.createOpen.set(false);
        this.toast.show('Rol creado', 'success');
        this.loadRoles();
      },
      error: () => {
        this.creating.set(false);
        this.toast.error('No se pudo crear el rol');
      },
    });
  }

  protected async deleteRole(id: string): Promise<void> {
    const confirmed = await this.confirmDialog.confirm('¿Eliminar este rol?');
    if (!confirmed) return;
    this.rolesService.delete(id).subscribe({
      next: () => {
        this.toast.show('Rol eliminado', 'success');
        this.roles.update(r => r.filter(role => role.id !== id));
      },
      error: () => this.toast.error('No se pudo eliminar el rol'),
    });
  }
}
