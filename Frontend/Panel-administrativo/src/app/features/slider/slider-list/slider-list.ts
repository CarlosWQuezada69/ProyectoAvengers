import { Component, inject, OnInit, ChangeDetectionStrategy, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { SliderService } from '../../../core/services/slider.service';
import { ButtonComponent } from '../../../shared/components/button/button';
import { InputComponent } from '../../../shared/components/input/input';
import { TextareaComponent } from '../../../shared/components/textarea/textarea';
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

/** Textos que la tienda muestra cuando el slide no tiene descripción o botón propios. */
const DEFAULT_DESCRIPTION =
  'Piezas seleccionadas a mano, con certificado de calidad, envío asegurado y garantía de por vida.';
const DEFAULT_CTA_LABEL = 'Ver colección';

@Component({
  selector: 'app-slider-list',
  imports: [ReactiveFormsModule, ButtonComponent, InputComponent, TextareaComponent, ModalComponent, BadgeComponent, IconComponent, RowMenuComponent, UploaderComponent, HasPermissionDirective, AssetUrlPipe, RevealDirective],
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
  protected loadError = signal(false);
  protected saving = signal(false);
  protected modalOpen = false;
  protected editingItem: SliderItem | null = null;
  protected selectedFile: File | null = null;
  protected selectedFilePreview = signal<string | null>(null);

  protected form = new FormGroup({
    title: new FormControl(''),
    description: new FormControl(''),
    ctaLabel: new FormControl(''),
    linkUrl: new FormControl(''),
    displayOrder: new FormControl(0),
    isActive: new FormControl(true),
  });

  ngOnInit(): void {
    this.loadItems();
  }

  protected loadItems(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.sliderService.list().subscribe({
      next: data => { this.items.set(data); this.loading.set(false);
        if (data.length === 0) this.toast.info('Aún no hay ítems en el slider');
      },
      error: () => {
        this.items.set([]);
        this.loadError.set(true);
        this.loading.set(false);
      },
    });
  }

  protected openCreateModal(): void {
    this.editingItem = null;
    this.form.reset({
      title: '',
      description: '',
      ctaLabel: '',
      linkUrl: '',
      displayOrder: 0,
      isActive: true,
    });
    this.selectedFile = null;
    this.selectedFilePreview.set(null);
    this.modalOpen = true;
  }

  protected openEditModal(item: SliderItem): void {
    this.editingItem = item;
    this.form.patchValue({
      title: item.title,
      // Si el slide aún no tiene textos propios en BD, se muestran los que la tienda enseña
      // para que el administrador los edite tal como aparecen en la portada.
      description: item.description?.trim() ? item.description : DEFAULT_DESCRIPTION,
      ctaLabel: item.ctaLabel?.trim() ? item.ctaLabel : DEFAULT_CTA_LABEL,
      linkUrl: item.linkUrl ?? '',
      displayOrder: item.displayOrder ?? 0,
      isActive: item.isActive,
    });
    this.selectedFile = null;
    this.selectedFilePreview.set(null);
    this.modalOpen = true;
  }

  private buildFormData(): FormData {
    const fd = new FormData();
    Object.entries(this.form.getRawValue()).forEach(([k, v]) => {
      fd.append(k, v == null ? '' : String(v));
    });
    if (this.selectedFile) fd.append('image', this.selectedFile, this.selectedFile.name);
    return fd;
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
      const fd = this.buildFormData();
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
      const fd = this.buildFormData();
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
