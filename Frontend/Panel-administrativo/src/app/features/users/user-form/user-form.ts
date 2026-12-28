import { Component, inject, OnInit, ChangeDetectionStrategy, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { UsersService } from '../../../core/services/users.service';
import { ButtonComponent } from '../../../shared/components/button/button';
import { InputComponent } from '../../../shared/components/input/input';
import { RevealDirective } from '../../../shared/directives/reveal.directive';
import { ToastService } from '../../../shared/services/toast.service';
import type { Role } from '../../../core/models/role';

@Component({
  selector: 'app-user-form',
  imports: [ReactiveFormsModule, RouterLink, ButtonComponent, InputComponent, RevealDirective],
  templateUrl: './user-form.html',
  styleUrl: './user-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserFormComponent implements OnInit {
  private usersService = inject(UsersService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toast = inject(ToastService);

  protected editMode = false;
  protected userId: string | null = null;
  protected loading = false;
  protected saving = signal(false);
  protected roles = signal<Role[]>([]);
  protected selectedRoleIds = signal<string[]>([]);

  protected form = new FormGroup({
    firstName: new FormControl('', [Validators.required]),
    lastName: new FormControl('', [Validators.required]),
    email: new FormControl('', [Validators.required, Validators.email]),
    password: new FormControl(''),
    isActive: new FormControl(true),
  });

  ngOnInit(): void {
    this.userId = this.route.snapshot.paramMap.get('id');
    this.editMode = !!this.userId;

    this.usersService.getRoles().subscribe(data => this.roles.set(data));

    if (this.editMode && this.userId) {
      this.loading = true;
      this.usersService.getById(this.userId).subscribe({
        next: u => {
          this.form.patchValue(u);
          this.selectedRoleIds.set([...(u.roleIds ?? [])]);
          this.loading = false;
        },
        error: () => this.loading = false,
      });
    }
  }

  protected toggleRole(roleId: string): void {
    const current = this.selectedRoleIds();
    this.selectedRoleIds.set(
      current.includes(roleId)
        ? current.filter(id => id !== roleId)
        : [...current, roleId]
    );
  }

  protected onSubmit(): void {
    const roleIds = this.selectedRoleIds();
    if (this.form.invalid || roleIds.length === 0 || this.saving()) return;

    this.saving.set(true);

    if (this.editMode && this.userId) {
      const userId = this.userId;
      this.usersService.update(userId, this.form.value as any).subscribe({
        next: () => {
          this.usersService.updateRoles(userId, roleIds).subscribe({
            next: () => {
              this.saving.set(false);
              this.toast.show('Usuario actualizado', 'success');
              this.router.navigate(['/users']);
            },
            error: () => {
              this.saving.set(false);
              this.toast.error('No se pudieron actualizar los roles');
            },
          });
        },
        error: () => {
          this.saving.set(false);
          this.toast.error('No se pudo actualizar el usuario');
        },
      });
    } else {
      this.usersService.create({ ...(this.form.value as any), roleIds }).subscribe({
        next: () => {
          this.saving.set(false);
          this.toast.show('Usuario creado', 'success');
          this.router.navigate(['/users']);
        },
        error: () => {
          this.saving.set(false);
          this.toast.error('No se pudo crear el usuario');
        },
      });
    }
  }
}
