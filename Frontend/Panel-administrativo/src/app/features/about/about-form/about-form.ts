import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';

import { environment } from '../../../../environments/environment';
import { AboutService } from '../../../core/services/about.service';
import { ButtonComponent } from '../../../shared/components/button/button';
import { IconComponent } from '../../../shared/components/icon/icon';
import { InputComponent } from '../../../shared/components/input/input';
import { ModalComponent } from '../../../shared/components/modal/modal';
import { TextareaComponent } from '../../../shared/components/textarea/textarea';
import { UploaderComponent } from '../../../shared/components/uploader/uploader';
import { ToastService } from '../../../shared/services/toast.service';
import { ConfirmDialogService } from '../../../shared/services/confirm-dialog.service';
import { RevealDirective } from '../../../shared/directives/reveal.directive';
import type { AboutGallery } from '../../../core/models/about';

interface GallerySectionDefinition {
  value: string;
  label: string;
  description: string;
}

interface GallerySectionGroup extends GallerySectionDefinition {
  images: AboutGallery[];
}

@Component({
  selector: 'app-about-form',
  imports: [ReactiveFormsModule, ButtonComponent, IconComponent, InputComponent, ModalComponent, TextareaComponent, UploaderComponent, RevealDirective],
  templateUrl: './about-form.html',
  styleUrl: './about-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AboutFormComponent implements OnInit {
  private aboutService = inject(AboutService);
  private toast = inject(ToastService);
  private confirmDialog = inject(ConfirmDialogService);
  private cdr = inject(ChangeDetectorRef);

  protected loading = true;
  protected saving = false;
  protected gallery = signal<AboutGallery[]>([]);

  protected framingImage = signal<AboutGallery | null>(null);
  protected framingFocusX = signal(50);
  protected framingFocusY = signal(50);
  protected framingZoom = signal(100);
  protected framingSaving = signal(false);

  protected readonly gallerySections: readonly GallerySectionDefinition[] = [
    {
      value: 'default',
      label: 'General',
      description: 'Fotos generales del taller, las piezas y el proceso.',
    },
    {
      value: 'founder',
      label: 'Fundador',
      description: 'Retrato y momentos del fundador de la joyería.',
    },
    {
      value: 'employees',
      label: 'Equipo',
      description: 'Las personas que elaboran cada pieza.',
    },
    {
      value: 'location',
      label: 'Ubicación',
      description: 'Fachada, interior y entorno de la tienda.',
    },
  ];

  protected readonly galleryGroups = computed<GallerySectionGroup[]>(() => {
    const items = this.gallery();
    return this.gallerySections.map(section => ({
      ...section,
      images: items
        .filter(image => this.normalizeSection(image.section) === section.value)
        .sort((a, b) => a.displayOrder - b.displayOrder),
    }));
  });

  protected form = new FormGroup({
    title: new FormControl(''),
    heroEyebrow: new FormControl(''),
    history: new FormControl(''),
    historyEyebrow: new FormControl(''),
    historyTitle: new FormControl(''),
    mission: new FormControl(''),
    missionTitle: new FormControl(''),
    vision: new FormControl(''),
    visionTitle: new FormControl(''),
    values: new FormControl(''),
    valuesTitle: new FormControl(''),
    purposeEyebrow: new FormControl(''),
    purposeTitle: new FormControl(''),
    galleryEyebrow: new FormControl(''),
    galleryTitle: new FormControl(''),
    generalTitle: new FormControl(''),
    generalDescription: new FormControl(''),
    founderLabel: new FormControl(''),
    founderHeading: new FormControl(''),
    founderDescription: new FormControl(''),
    founderSignature: new FormControl(''),
    teamTitle: new FormControl(''),
    teamDescription: new FormControl(''),
    locationTitle: new FormControl(''),
    locationDescription: new FormControl(''),
    contactEyebrow: new FormControl(''),
    contactTitle: new FormControl(''),
    contactText: new FormControl(''),
  });

  ngOnInit(): void {
    this.load();
    setTimeout(() => {
      if (this.loading) {
        this.loading = false;
        this.cdr.detectChanges();
      }
    }, 5000);
  }

  private load(): void {
    this.aboutService.getAbout().subscribe({
      next: about => {
        this.form.patchValue({
          title: about.title ?? '',
          heroEyebrow: about.heroEyebrow ?? '',
          history: about.history ?? '',
          historyEyebrow: about.historyEyebrow ?? '',
          historyTitle: about.historyTitle ?? '',
          mission: about.mission ?? '',
          missionTitle: about.missionTitle ?? '',
          vision: about.vision ?? '',
          visionTitle: about.visionTitle ?? '',
          values: about.values ?? '',
          valuesTitle: about.valuesTitle ?? '',
          purposeEyebrow: about.purposeEyebrow ?? '',
          purposeTitle: about.purposeTitle ?? '',
          galleryEyebrow: about.galleryEyebrow ?? '',
          galleryTitle: about.galleryTitle ?? '',
          generalTitle: about.generalTitle ?? '',
          generalDescription: about.generalDescription ?? '',
          founderLabel: about.founderLabel ?? '',
          founderHeading: about.founderHeading ?? '',
          founderDescription: about.founderDescription ?? '',
          founderSignature: about.founderSignature ?? '',
          teamTitle: about.teamTitle ?? '',
          teamDescription: about.teamDescription ?? '',
          locationTitle: about.locationTitle ?? '',
          locationDescription: about.locationDescription ?? '',
          contactEyebrow: about.contactEyebrow ?? '',
          contactTitle: about.contactTitle ?? '',
          contactText: about.contactText ?? '',
        });
        this.gallery.set(about.gallery ?? []);
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: () => {
        this.loading = false;
        this.cdr.detectChanges();
      },
    });
  }

  protected save(): void {
    const raw = this.form.getRawValue();
    const clean = (value: string | null | undefined): string | null =>
      value?.trim() ? value.trim() : null;

    this.saving = true;
    this.aboutService
      .updateAbout({
        title: raw.title ?? '',
        history: raw.history ?? '',
        mission: clean(raw.mission),
        vision: clean(raw.vision),
        values: clean(raw.values),
        founderDescription: clean(raw.founderDescription),
        heroEyebrow: clean(raw.heroEyebrow),
        historyEyebrow: clean(raw.historyEyebrow),
        historyTitle: clean(raw.historyTitle),
        purposeEyebrow: clean(raw.purposeEyebrow),
        purposeTitle: clean(raw.purposeTitle),
        missionTitle: clean(raw.missionTitle),
        visionTitle: clean(raw.visionTitle),
        valuesTitle: clean(raw.valuesTitle),
        galleryEyebrow: clean(raw.galleryEyebrow),
        galleryTitle: clean(raw.galleryTitle),
        generalTitle: clean(raw.generalTitle),
        generalDescription: clean(raw.generalDescription),
        founderLabel: clean(raw.founderLabel),
        founderHeading: clean(raw.founderHeading),
        founderSignature: clean(raw.founderSignature),
        teamTitle: clean(raw.teamTitle),
        teamDescription: clean(raw.teamDescription),
        locationTitle: clean(raw.locationTitle),
        locationDescription: clean(raw.locationDescription),
        contactEyebrow: clean(raw.contactEyebrow),
        contactTitle: clean(raw.contactTitle),
        contactText: clean(raw.contactText),
      })
      .subscribe({
        next: () => {
          this.saving = false;
          this.cdr.detectChanges();
          this.toast.show('Información guardada', 'success');
        },
        error: () => {
          this.saving = false;
          this.cdr.detectChanges();
          this.toast.error('No se pudo guardar el contenido');
        },
      });
  }

  protected onUpload(files: File[], section: string): void {
    const file = files[0];
    if (!file) return;
    const label = this.gallerySections.find(item => item.value === section)?.label ?? 'General';
    this.aboutService.uploadGallery(file, section).subscribe({
      next: image => {
        this.gallery.update(items => [...items, image]);
        this.cdr.markForCheck();
        this.toast.show(`Imagen subida a ${label}`, 'success');
      },
      error: () => this.toast.show('Error al subir la imagen', 'error'),
    });
  }

  protected async deleteImage(id: string): Promise<void> {
    const confirmed = await this.confirmDialog.confirm('¿Eliminar esta imagen de la galería?');
    if (!confirmed) return;
    this.aboutService.deleteGallery(id).subscribe({
      next: () => {
        this.gallery.update(items => items.filter(i => i.id !== id));
        this.cdr.markForCheck();
        this.toast.show('Imagen eliminada', 'success');
      },
      error: () => this.toast.show('Error al eliminar la imagen', 'error'),
    });
  }

  protected move(section: string, index: number, direction: -1 | 1): void {
    const group = this.galleryGroups().find(item => item.value === section);
    const items = group ? [...group.images] : [];
    const target = index + direction;
    if (target < 0 || target >= items.length) return;

    [items[index], items[target]] = [items[target], items[index]];

    const order = items.map((item, orderIndex) => ({ id: item.id, displayOrder: orderIndex }));
    const orderById = new Map(order.map(item => [item.id, item.displayOrder]));
    this.gallery.update(all =>
      all.map(item =>
        orderById.has(item.id)
          ? { ...item, displayOrder: orderById.get(item.id)! }
          : item,
      ),
    );
    this.persistOrder(order);
  }

  private persistOrder(order: { id: string; displayOrder: number }[]): void {
    this.aboutService.reorderGallery(order).subscribe({
      error: () => this.toast.show('Error al guardar el orden', 'error'),
    });
  }

  private normalizeSection(section: string | null | undefined): string {
    const normalized = (section ?? '').trim().toLowerCase();
    return this.gallerySections.some(item => item.value === normalized) ? normalized : 'default';
  }

  protected openFraming(image: AboutGallery): void {
    this.framingImage.set(image);
    this.framingFocusX.set(image.focusX ?? 50);
    this.framingFocusY.set(image.focusY ?? 50);
    this.framingZoom.set(image.zoom ?? 100);
  }

  protected closeFraming(): void {
    if (this.framingSaving()) return;
    this.framingImage.set(null);
  }

  protected resetFraming(): void {
    this.framingFocusX.set(50);
    this.framingFocusY.set(50);
    this.framingZoom.set(100);
  }

  protected onFocusXInput(event: Event): void {
    this.framingFocusX.set(this.rangeValue(event));
  }

  protected onFocusYInput(event: Event): void {
    this.framingFocusY.set(this.rangeValue(event));
  }

  protected onZoomInput(event: Event): void {
    this.framingZoom.set(this.rangeValue(event));
  }

  protected saveFraming(): void {
    const image = this.framingImage();
    if (!image || this.framingSaving()) return;
    this.framingSaving.set(true);
    this.aboutService
      .updateGalleryFraming(image.id, {
        focusX: this.framingFocusX(),
        focusY: this.framingFocusY(),
        zoom: this.framingZoom(),
      })
      .subscribe({
        next: updated => {
          this.framingSaving.set(false);
          this.gallery.update(items =>
            items.map(item => (item.id === updated.id ? { ...item, ...updated } : item)),
          );
          this.framingImage.set(null);
          this.cdr.markForCheck();
          this.toast.show('Encuadre guardado', 'success');
        },
        error: () => {
          this.framingSaving.set(false);
          this.cdr.markForCheck();
          this.toast.error('No se pudo guardar el encuadre');
        },
      });
  }

  protected framePosition(image: AboutGallery): string {
    return `${image.focusX ?? 50}% ${image.focusY ?? 50}%`;
  }

  protected frameScale(image: AboutGallery): string {
    return `scale(${(image.zoom ?? 100) / 100})`;
  }

  private rangeValue(event: Event): number {
    const value = Number((event.target as HTMLInputElement).value);
    return Number.isFinite(value) ? value : 50;
  }

  protected toAbsolute(url: string): string {
    if (!url || /^https?:\/\//.test(url)) return url;
    return `${environment.apiUrl.replace('/api/v1', '')}${url}`;
  }
}