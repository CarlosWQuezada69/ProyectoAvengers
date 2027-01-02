import { Component, inject, OnInit, ChangeDetectionStrategy, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { CategoriesService } from '../../../core/services/categories.service';
import { ButtonComponent } from '../../../shared/components/button/button';
import { InputComponent } from '../../../shared/components/input/input';
import { ModalComponent } from '../../../shared/components/modal/modal';
import { BadgeComponent } from '../../../shared/components/badge/badge';
import { IconComponent } from '../../../shared/components/icon/icon';
import { RowMenuComponent } from '../../../shared/components/row-menu/row-menu';
import { UploaderComponent } from '../../../shared/components/uploader/uploader';
import { HasPermissionDirective } from '../../../shared/directives/has-permission.directive';
import { ConfirmDialogService } from '../../../shared/services/confirm-dialog.service';
import { ToastService } from '../../../shared/services/toast.service';
import { AssetUrlPipe } from '../../../core/pipes/asset-url.pipe';
import type { Category } from '../../../core/models/category';
import { RevealDirective } from '../../../shared/directives/reveal.directive';

@Component({
  selector: 'app-category-list',
  imports: [ReactiveFormsModule, ButtonComponent, InputComponent, ModalComponent, BadgeComponent, IconComponent, RowMenuComponent, UploaderComponent, HasPermissionDirective, AssetUrlPipe, RevealDirective],
  templateUrl: './category-list.html',
  styleUrl: './category-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CategoryListComponent implements OnInit {
  private categoriesService = inject(CategoriesService);
  private toast = inject(ToastService);
  private confirmDialog = inject(ConfirmDialogService);

  protected categories = signal<Category[]>([]);
  protected loading = signal(true);
  protected loadError = signal(false);
  protected saving = signal(false);
  protected modalOpen = false;
  protected editingCategory: Category | null = null;
  protected selectedImage: File | null = null;
  protected selectedImagePreview = signal<string | null>(null);

  protected form = new FormGroup({
    name: new FormControl('', [Validators.required]),
    slug: new FormControl('', [Validators.required]),
    description: new FormControl(''),
    parentCategoryId: new FormControl(''),
    isActive: new FormControl(true),
    displayOrder: new FormControl(0),
  });

  ngOnInit(): void {
    this.loadCategories();
  }

  protected loadCategories(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.categoriesService.list(true).subscribe({
      next: res => {
        this.categories.set(Array.isArray(res) ? res : (res as any).data ?? []);
        this.loading.set(false);
        if (this.categories().length === 0) this.toast.info('Aún no hay categorías registradas');
      },
      error: () => {
        this.categories.set([]);
        this.loadError.set(true);
        this.loading.set(false);
      },
    });
  }

  protected openCreateModal(): void {
    this.editingCategory = null;
    this.clearSelectedImage();
    this.form.reset({ parentCategoryId: '', isActive: true, displayOrder: 0 });
    this.modalOpen = true;
  }

  protected openEditModal(cat: Category): void {
    this.editingCategory = cat;
    this.clearSelectedImage();
    this.form.patchValue(cat);
    this.modalOpen = true;
  }

  protected hasImage(): boolean {
    return !!this.selectedImage || !!this.editingCategory?.imageUrl;
  }

  protected onImageSelected(files: File[]): void {
    const file = files[0] ?? null;
    this.revokePreview();
    this.selectedImage = file;
    this.selectedImagePreview.set(file ? URL.createObjectURL(file) : null);
  }

  protected closeModal(): void {
    if (this.saving()) return;
    this.modalOpen = false;
    this.clearSelectedImage();
  }

  protected save(): void {
    if (this.form.invalid || this.saving()) return;

    if (!this.hasImage()) {
      this.toast.error('Debes subir una foto para la categoría');
      return;
    }

    const raw = this.form.getRawValue();
    const data = new FormData();
    data.append('name', (raw.name ?? '').trim());
    data.append('slug', (raw.slug ?? '').trim());
    data.append('description', raw.description ?? '');
    if (raw.parentCategoryId) data.append('parentCategoryId', raw.parentCategoryId);
    data.append('displayOrder', String(raw.displayOrder ?? 0));
    data.append('isActive', String(!!raw.isActive));
    if (this.selectedImage) {
      data.append('image', this.selectedImage, this.selectedImage.name);
    }

    this.saving.set(true);

    if (this.editingCategory) {
      this.categoriesService.update(this.editingCategory.id, data).subscribe({
        next: () => {
          this.saving.set(false);
          this.toast.show('Categoría actualizada', 'success');
          this.modalOpen = false;
          this.clearSelectedImage();
          this.loadCategories();
        },
        error: (err) => {
          this.saving.set(false);
          this.toast.error(this.errorMessage(err, 'No se pudo actualizar la categoría'));
        },
      });
    } else {
      this.categoriesService.create(data).subscribe({
        next: () => {
          this.saving.set(false);
          this.toast.show('Categoría creada', 'success');
          this.modalOpen = false;
          this.clearSelectedImage();
          this.loadCategories();
        },
        error: (err) => {
          this.saving.set(false);
          this.toast.error(this.errorMessage(err, 'No se pudo crear la categoría'));
        },
      });
    }
  }

  protected async deleteCategory(id: string): Promise<void> {
    const confirmed = await this.confirmDialog.confirm('¿Eliminar esta categoría?');
    if (!confirmed) return;
    this.categoriesService.delete(id).subscribe({
      next: () => {
        this.toast.show('Categoría eliminada', 'success');
        this.loadCategories();
      },
      error: () => {
        this.toast.show('No se puede eliminar: tiene productos asociados', 'error');
      },
    });
  }

  protected flatCategories(): Category[] {
    const result: Category[] = [];
    const flatten = (items: Category[], depth = 0) => {
      for (const item of items) {
        result.push({ ...item, name: '—'.repeat(depth) + ' ' + item.name });
        if (item.children) flatten(item.children, depth + 1);
      }
    };
    flatten(this.categories());
    return result;
  }

  private clearSelectedImage(): void {
    this.revokePreview();
    this.selectedImage = null;
    this.selectedImagePreview.set(null);
  }

  private revokePreview(): void {
    const current = this.selectedImagePreview();
    if (current) URL.revokeObjectURL(current);
  }

  private errorMessage(err: any, fallback: string): string {
    const detail = err?.error?.detail ?? err?.error?.title ?? err?.error?.message;
    return typeof detail === 'string' && detail.trim() ? detail : fallback;
  }
}
