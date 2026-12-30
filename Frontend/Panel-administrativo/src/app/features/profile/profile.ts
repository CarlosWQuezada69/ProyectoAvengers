import { Component, inject, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { AccountService } from '../../core/services/account.service';
import { AuthService } from '../../core/services/auth.service';
import { toAssetUrl } from '../../core/utils/asset-url';
import { Router } from '@angular/router';
import { ButtonComponent } from '../../shared/components/button/button';
import { InputComponent } from '../../shared/components/input/input';
import { BadgeComponent } from '../../shared/components/badge/badge';
import { ToastService } from '../../shared/services/toast.service';
import { ConfirmDialogService } from '../../shared/services/confirm-dialog.service';
import { RevealDirective } from '../../shared/directives/reveal.directive';
import { ProfileImageEditorComponent } from './profile-image-editor/profile-image-editor';

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

@Component({
  selector: 'app-profile',
  imports: [
    ReactiveFormsModule,
    ButtonComponent,
    InputComponent,
    BadgeComponent,
    RevealDirective,
    ProfileImageEditorComponent,
  ],
  templateUrl: './profile.html',
  styleUrl: './profile.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileComponent {
  private accountService = inject(AccountService);
  private authService = inject(AuthService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private confirmDialog = inject(ConfirmDialogService);
  private cdr = inject(ChangeDetectorRef);

  protected email = '';
  protected emailConfirmed = false;
  protected roles: string[] = [];
  protected profileImageUrl = '';
  protected uploadingPhoto = false;
  protected editorSource: { url: string; mimeType: string } | null = null;
  private objectUrl: string | null = null;

  protected saving = false;
  protected sendingEmailChange = false;
  protected changingPassword = false;
  protected confirmationUrl = '';

  protected form = new FormGroup({
    firstName: new FormControl('', [Validators.required, Validators.maxLength(100)]),
    lastName: new FormControl('', [Validators.required, Validators.maxLength(100)]),
    phone: new FormControl('', [Validators.maxLength(20)]),
  });

  protected emailForm = new FormGroup({
    newEmail: new FormControl('', [Validators.required, Validators.email]),
  });

  protected passwordForm = new FormGroup({
    currentPassword: new FormControl('', [Validators.required]),
    newPassword: new FormControl('', [Validators.required, Validators.minLength(8)]),
    confirmPassword: new FormControl('', [Validators.required]),
  }, { validators: this.passwordsMatch });

  constructor() {
    this.accountService.getProfile().subscribe({
      next: profile => {
        this.email = profile.email;
        this.emailConfirmed = profile.emailConfirmed;
        this.roles = profile.roles;
        this.profileImageUrl = profile.profileImageUrl ?? '';
        this.form.patchValue({
          firstName: profile.firstName,
          lastName: profile.lastName,
          phone: profile.phone ?? '',
        });
        this.cdr.markForCheck();
      },
    });
  }

  protected get photoUrl(): string | null {
    return toAssetUrl(this.profileImageUrl);
  }

  protected get initials(): string {
    const first = this.form.controls.firstName.value?.trim()[0] ?? '';
    const last = this.form.controls.lastName.value?.trim()[0] ?? '';
    return `${first}${last}`.toUpperCase();
  }

  protected get fullName(): string {
    const first = this.form.controls.firstName.value?.trim() ?? '';
    const last = this.form.controls.lastName.value?.trim() ?? '';
    return [first, last].filter(Boolean).join(' ');
  }

  private passwordsMatch(group: AbstractControl): { mismatch: boolean } | null {
    const newPassword = group.get('newPassword')?.value;
    const confirm = group.get('confirmPassword')?.value;
    return newPassword && confirm && newPassword !== confirm ? { mismatch: true } : null;
  }

  protected onSubmit(): void {
    if (this.form.invalid) return;

    this.saving = true;
    this.accountService.updateProfile({
      firstName: this.form.value.firstName ?? '',
      lastName: this.form.value.lastName ?? '',
      phone: this.form.value.phone || undefined,
    }).subscribe({
      next: () => {
        this.saving = false;
        this.toast.success('Perfil actualizado correctamente');
        this.authService.loadUser();
        this.cdr.markForCheck();
      },
      error: () => {
        this.saving = false;
        this.toast.error('No se pudo actualizar el perfil');
        this.cdr.markForCheck();
      },
    });
  }

  protected onPhotoSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (!PHOTO_TYPES.includes(file.type)) {
      this.toast.error('Formato no permitido. Usa una imagen JPG, PNG o WebP.');
      return;
    }
    if (file.size > PHOTO_MAX_BYTES) {
      this.toast.error('La foto supera el límite de 5 MB.');
      return;
    }

    this.revokeObjectUrl();
    this.objectUrl = URL.createObjectURL(file);
    this.editorSource = { url: this.objectUrl, mimeType: file.type };
    this.cdr.markForCheck();
  }

  protected openPhotoEditor(): void {
    const url = toAssetUrl(this.profileImageUrl);
    if (!url) return;

    const mimeType = /\.png(\?.*)?$/i.test(url)
      ? 'image/png'
      : /\.webp(\?.*)?$/i.test(url)
        ? 'image/webp'
        : 'image/jpeg';
    this.revokeObjectUrl();
    this.editorSource = { url, mimeType };
    this.cdr.markForCheck();
  }

  protected onPhotoCropped(file: File): void {
    if (this.uploadingPhoto) return;

    this.uploadingPhoto = true;
    this.cdr.markForCheck();
    this.accountService.uploadProfilePhoto(file).subscribe({
      next: profile => {
        this.uploadingPhoto = false;
        this.profileImageUrl = profile.profileImageUrl ?? '';
        this.revokeObjectUrl();
        this.editorSource = null;
        this.toast.success('Foto de perfil actualizada');
        this.authService.loadUser();
        this.cdr.markForCheck();
      },
      error: err => {
        this.uploadingPhoto = false;
        this.toast.error(err?.error?.detail ?? 'No se pudo guardar la foto de perfil');
        this.cdr.markForCheck();
      },
    });
  }

  protected closePhotoEditor(): void {
    if (this.uploadingPhoto) return;
    this.revokeObjectUrl();
    this.editorSource = null;
    this.cdr.markForCheck();
  }

  protected async removePhoto(): Promise<void> {
    if (!this.profileImageUrl || this.uploadingPhoto) return;

    const confirmed = await this.confirmDialog.confirm(
      '¿Quitar tu foto de perfil? Se mostrarán tus iniciales en lugar de la imagen.'
    );
    if (!confirmed) return;

    this.uploadingPhoto = true;
    this.cdr.markForCheck();
    this.accountService.removeProfilePhoto().subscribe({
      next: profile => {
        this.uploadingPhoto = false;
        this.profileImageUrl = profile.profileImageUrl ?? '';
        this.toast.success('Foto de perfil eliminada');
        this.authService.loadUser();
        this.cdr.markForCheck();
      },
      error: () => {
        this.uploadingPhoto = false;
        this.toast.error('No se pudo quitar la foto de perfil');
        this.cdr.markForCheck();
      },
    });
  }

  private revokeObjectUrl(): void {
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
  }

  protected onChangeEmail(): void {
    if (this.emailForm.invalid) return;

    this.sendingEmailChange = true;
    this.confirmationUrl = '';
    this.accountService.changeEmail(this.emailForm.value.newEmail ?? '').subscribe({
      next: res => {
        this.sendingEmailChange = false;
        this.toast.success(res.message);
        if (res.confirmationUrl) {
          this.confirmationUrl = res.confirmationUrl;
        }
        this.emailForm.reset();
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.sendingEmailChange = false;
        this.toast.error(err?.error?.detail ?? 'No se pudo enviar la confirmación');
        this.cdr.markForCheck();
      },
    });
  }

  protected onChangePassword(): void {
    if (this.passwordForm.invalid || this.changingPassword) return;

    this.changingPassword = true;
    this.accountService.changePassword(
      this.passwordForm.value.currentPassword ?? '',
      this.passwordForm.value.newPassword ?? '',
    ).subscribe({
      next: () => {
        this.changingPassword = false;
        this.toast.success('Contraseña actualizada. Vuelve a iniciar sesión.');
        this.authService.logout().subscribe({
          complete: () => {
            this.authService.clearSession();
            this.router.navigate(['/auth/login']);
          },
          error: () => {
            this.authService.clearSession();
            this.router.navigate(['/auth/login']);
          },
        });
        this.cdr.markForCheck();
      },
      error: () => {
        this.changingPassword = false;
        this.toast.error('No se pudo cambiar la contraseña');
        this.cdr.markForCheck();
      },
    });
  }
}
