import { Component, inject, OnInit, ChangeDetectionStrategy, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { SliderService } from '../../../core/services/slider.service';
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
import type { SliderItem } from '../../../core/models/index';
import { RevealDirective } from '../../../shared/directives/reveal.directive';

@Component({
  selector: 'app-slider-list',
  imports: [ReactiveFormsModule, ButtonComponent, InputComponent, ModalComponent, BadgeComponent, IconComponent, RowMenuComponent, UploaderComponent, HasPermissionDirective, AssetUrlPipe, RevealDirective],
  templateUrl: './slider-list.html',
  styleUrl: './slider-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SliderListComponent implements OnInit {
  private sliderService = inject(SliderService);
  private toast = inject(ToastService);
  private confirmDialog = inject(ConfirmDialogService);

  protected items = signal<SliderItem[]>([]);
  protected loading = signal(true);
  protected saving = signal(false);
  protected modalOpen = false;
  protected editingItem: SliderItem | null = null;
  protected selectedFile: File | null = null;
  protected selectedFilePreview = signal<string | null>(null);

  protected form = new FormGroup({
    title: new FormControl(''),
    subtitle: new FormControl(''),
    linkUrl: new FormControl(''),
    isActive: new FormControl(true),
  });

  ngOnInit(): void {
    this.loadItems();
  }

  private loadItems(): void {
    this.loading.set(true);
    this.sliderService.list().subscribe({
      next: data => { this.items.set(data); this.loading.set(false);
        if (data.length === 0) this.toast.info('Aún no hay ítems en el slider');
      },
      error: () => this.loading.set(false),
    });
  }

  protected openCreateModal(): void {
    this.editingItem = null;
    this.form.reset({ isActive: true });
    this.selectedFile = null;
    this.selectedFilePreview.set(null);
    this.modalOpen = true;
  }

  protected openEditModal(item: SliderItem): void {
    this.editingItem = item;
    this.form.patchValue({
      ...item,
    });
    this.selectedFile = null;
    this.selectedFilePreview.set(null);
    this.modalOpen = true;
  }

  protected onImageSelected(files: File[]): void {
    this.selectedFile = files[0] ?? null;
    this.selectedFilePreview.set(files[0] ? URL.createObjectURL(files[0]) : null);
  }

  protected closeModal(): void {
    if (this.saving()) return;
    this.modalOpen = false;
  }

  protected save(): void {
    if (this.saving()) return;
    this.saving.set(true);

    if (this.editingItem) {
      const fd = new FormData();
      Object.entries(this.form.value).forEach(([k, v]) => fd.append(k, v as string));
      if (this.selectedFile) fd.append('image', this.selectedFile, this.selectedFile.name);
      this.sliderService.update(this.editingItem.id, fd).subscribe({
        next: () => {
          this.saving.set(false);
          this.toast.show('Slider actualizado', 'success');
          this.modalOpen = false;
          this.selectedFile = null;
          this.selectedFilePreview.set(null);
          this.loadItems();
        },
        error: () => {
          this.saving.set(false);
          this.toast.error('No se pudo actualizar el slider');
        },
      });
    } else {
      const fd = new FormData();
      Object.entries(this.form.value).forEach(([k, v]) => fd.append(k, v as string));
      if (this.selectedFile) fd.append('image', this.selectedFile, this.selectedFile.name);
      this.sliderService.create(fd).subscribe({
        next: () => {
          this.saving.set(false);
          this.toast.show('Slider creado', 'success');
          this.modalOpen = false;
          this.selectedFile = null;
          this.selectedFilePreview.set(null);
          this.loadItems();
        },
        error: () => {
          this.saving.set(false);
          this.toast.error('No se pudo crear el ítem del slider');
        },
      });
    }
  }

  protected async deleteItem(id: string): Promise<void> {
    const confirmed = await this.confirmDialog.confirm('¿Eliminar este ítem del slider?');
    if (!confirmed) return;
    this.sliderService.delete(id).subscribe({
      next: () => {
        this.toast.show('Slider eliminado', 'success');
        this.loadItems();
      },
      error: () => this.toast.error('No se pudo eliminar el ítem'),
    });
  }
}
