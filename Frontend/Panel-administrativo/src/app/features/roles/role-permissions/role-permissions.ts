import { Component, inject, OnInit, ChangeDetectionStrategy, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { RolesService, PermissionsService } from '../../../core/services/roles.service';
import { ButtonComponent } from '../../../shared/components/button/button';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { RevealDirective } from '../../../shared/directives/reveal.directive';
import { ToastService } from '../../../shared/services/toast.service';
import type { Role } from '../../../core/models/role';
import type { Permission } from '../../../core/models/permission';

@Component({
  selector: 'app-role-permissions',
  imports: [FormsModule, ButtonComponent, RevealDirective],
  templateUrl: './role-permissions.html',
  styleUrl: './role-permissions.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RolePermissionsComponent implements OnInit {
  private rolesService = inject(RolesService);
  private permissionsService = inject(PermissionsService);
  private route = inject(ActivatedRoute);
  private toast = inject(ToastService);

  protected role = signal<Role | null>(null);
  protected permissions = signal<Permission[]>([]);
  protected selectedIds = signal<string[]>([]);
  protected loading = true;
  protected saving = signal(false);

  private roleId = this.route.snapshot.paramMap.get('id') ?? '';

  ngOnInit(): void {
    this.rolesService.list().subscribe(roles => {
      const found = roles.find(r => r.id === this.roleId) ?? null;
      this.role.set(found);
      this.selectedIds.set([...(found?.permissionIds ?? [])]);
    });
    this.permissionsService.list().subscribe({
      next: data => { this.permissions.set(data); this.loading = false; },
      error: () => this.loading = false,
    });
  }

  protected groupedPermissions(): { module: string; perms: Permission[] }[] {
    const groups = new Map<string, Permission[]>();
    for (const p of this.permissions()) {
      if (!groups.has(p.module)) groups.set(p.module, []);
      groups.get(p.module)!.push(p);
    }
    return Array.from(groups.entries()).map(([module, perms]) => ({ module, perms }));
  }

  protected toggle(permId: string): void {
    const current = this.selectedIds();
    this.selectedIds.set(
      current.includes(permId)
        ? current.filter(id => id !== permId)
        : [...current, permId]
    );
  }

  protected save(): void {
    const ids = this.selectedIds();
    if (ids.length === 0 || this.saving()) return;

    this.saving.set(true);
    this.rolesService.updatePermissions(this.roleId, ids).subscribe({
      next: () => {
        this.saving.set(false);
        this.role.update(r => r ? { ...r, permissionIds: [...ids] } : r);
        this.toast.show('Permisos actualizados', 'success');
      },
      error: () => {
        this.saving.set(false);
        this.toast.error('No se pudieron actualizar los permisos');
      },
    });
  }
}
