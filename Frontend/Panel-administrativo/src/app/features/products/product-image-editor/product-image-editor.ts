import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  ViewChild,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

import { ProductsService } from '../../../core/services/products.service';
import { toAssetUrl } from '../../../core/utils/asset-url';
import { ButtonComponent } from '../../../shared/components/button/button';
import { ModalComponent } from '../../../shared/components/modal/modal';
import { ToastService } from '../../../shared/services/toast.service';
import type { ProductImage } from '../../../core/models/product';

interface AspectPreset {
  readonly id: string;
  readonly label: string;
  readonly hint: string;
  /** Proporción ancho/alto; null usa la proporción original de la foto. */
  readonly ratio: number | null;
}

const ASPECT_PRESETS: readonly AspectPreset[] = [
  { id: 'original', label: 'Original', hint: 'Sin cambiar la proporción', ratio: null },
  { id: '4:5', label: '4:5', hint: 'Vertical · catálogo y móvil', ratio: 4 / 5 },
  { id: '1:1', label: '1:1', hint: 'Cuadrado', ratio: 1 },
  { id: '4:3', label: '4:3', hint: 'Horizontal · ficha escritorio', ratio: 4 / 3 },
  { id: '3:2', label: '3:2', hint: 'Horizontal amplio', ratio: 3 / 2 },
  { id: '16:9', label: '16:9', hint: 'Panorámico', ratio: 16 / 9 },
];

const MAX_ZOOM = 300;
const MIN_ZOOM = 100;
const MAX_OUTPUT_EDGE = 2000;
const PREVIEW_MAX_HEIGHT = 340;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

@Component({
  selector: 'app-product-image-editor',
  imports: [ModalComponent, ButtonComponent],
  templateUrl: './product-image-editor.html',
  styleUrl: './product-image-editor.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductImageEditorComponent {
  private readonly productsService = inject(ProductsService);
  private readonly toast = inject(ToastService);

  readonly productId = input.required<string>();
  readonly image = input<ProductImage | null>(null);
  readonly saved = output<ProductImage>();
  readonly closed = output<void>();

  @ViewChild('cropFrame') private cropFrame?: ElementRef<HTMLElement>;

  protected readonly presets = ASPECT_PRESETS;
  protected readonly selectedPreset = signal('original');
  protected readonly zoom = signal(MIN_ZOOM);
  protected readonly centerX = signal(50);
  protected readonly centerY = signal(50);
  protected readonly natural = signal<{ width: number; height: number } | null>(null);
  protected readonly loadError = signal(false);
  protected readonly saving = signal(false);

  protected readonly previewUrl = computed(() => toAssetUrl(this.image()?.url));

  protected readonly targetRatio = computed(() => {
    const nat = this.natural();
    if (!nat) return 1;
    const preset = this.presets.find((p) => p.id === this.selectedPreset());
    return preset?.ratio ?? nat.width / nat.height;
  });

  protected readonly crop = computed(() => {
    const nat = this.natural();
    if (!nat) return null;

    const target = this.targetRatio();
    const sourceRatio = nat.width / nat.height;
    let widthFraction = 1;
    let heightFraction = 1;

    // A zoom 100 % la foto cubre el marco sin deformarse (equivalente a object-fit: cover).
    if (sourceRatio > target) {
      widthFraction = target / sourceRatio;
    } else if (sourceRatio < target) {
      heightFraction = sourceRatio / target;
    }

    const factor = this.zoom() / 100;
    const width = clamp((nat.width * widthFraction) / factor, 1, nat.width);
    const height = clamp((nat.height * heightFraction) / factor, 1, nat.height);
    const x = (nat.width - width) * (this.centerX() / 100);
    const y = (nat.height - height) * (this.centerY() / 100);

    return { x, y, width, height };
  });

  protected readonly outputSize = computed(() => {
    const cr = this.crop();
    if (!cr) return null;
    const factor = Math.min(1, MAX_OUTPUT_EDGE / Math.max(cr.width, cr.height));
    return {
      width: Math.max(1, Math.round(cr.width * factor)),
      height: Math.max(1, Math.round(cr.height * factor)),
    };
  });

  protected readonly frameWidth = computed(
    () => `min(100%, ${Math.round(PREVIEW_MAX_HEIGHT * this.targetRatio())}px)`
  );

  protected readonly previewStyle = computed<{ width: string; left: string; top: string }>(() => {
    const nat = this.natural();
    const cr = this.crop();
    if (!nat || !cr) return { width: '100%', left: '0%', top: '0%' };
    return {
      width: `${(nat.width / cr.width) * 100}%`,
      left: `${(-cr.x / cr.width) * 100}%`,
      top: `${(-cr.y / cr.height) * 100}%`,
    };
  });

  protected readonly canPan = computed(() => {
    const nat = this.natural();
    const cr = this.crop();
    if (!nat || !cr) return false;
    return cr.width < nat.width - 0.5 || cr.height < nat.height - 0.5;
  });

  private sourceImage: HTMLImageElement | null = null;
  private loadToken = 0;
  private drag: {
    pointerId: number;
    startX: number;
    startY: number;
    startCenterX: number;
    startCenterY: number;
    cropWidth: number;
    cropHeight: number;
    overflowX: number;
    overflowY: number;
    frameWidth: number;
  } | null = null;

  constructor() {
    effect(() => {
      const img = this.image();
      const token = ++this.loadToken;

      this.natural.set(null);
      this.loadError.set(false);
      this.sourceImage = null;
      this.selectedPreset.set('original');
      this.zoom.set(MIN_ZOOM);
      this.centerX.set(50);
      this.centerY.set(50);
      this.drag = null;

      if (!img) return;

      const url = toAssetUrl(img.url);
      if (!url) {
        this.loadError.set(true);
        return;
      }

      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => {
        if (token !== this.loadToken) return;
        if (!el.naturalWidth || !el.naturalHeight) {
          this.loadError.set(true);
          return;
        }
        this.sourceImage = el;
        this.natural.set({ width: el.naturalWidth, height: el.naturalHeight });
      };
      el.onerror = () => {
        if (token !== this.loadToken) return;
        this.loadError.set(true);
      };
      el.src = url;
    });
  }

  protected selectPreset(id: string): void {
    if (this.saving()) return;
    this.selectedPreset.set(id);
    this.zoom.set(MIN_ZOOM);
    this.centerX.set(50);
    this.centerY.set(50);
  }

  protected onZoomInput(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(value)) {
      this.zoom.set(clamp(value, MIN_ZOOM, MAX_ZOOM));
    }
  }

  protected resetCrop(): void {
    this.zoom.set(MIN_ZOOM);
    this.centerX.set(50);
    this.centerY.set(50);
  }

  protected onPointerDown(event: PointerEvent): void {
    if (this.saving() || !this.canPan()) return;
    const nat = this.natural();
    const cr = this.crop();
    const frame = this.cropFrame?.nativeElement;
    if (!nat || !cr || !frame) return;

    frame.setPointerCapture(event.pointerId);
    this.drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startCenterX: this.centerX(),
      startCenterY: this.centerY(),
      cropWidth: cr.width,
      cropHeight: cr.height,
      overflowX: nat.width - cr.width,
      overflowY: nat.height - cr.height,
      frameWidth: frame.getBoundingClientRect().width || 1,
    };
    event.preventDefault();
  }

  protected onPointerMove(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    const frameHeight = (drag.frameWidth * drag.cropHeight) / drag.cropWidth;

    if (drag.overflowX > 0.5) {
      const shift = -dx * (drag.cropWidth / drag.frameWidth);
      const nextX = drag.startCenterX + (shift / drag.overflowX) * 100;
      this.centerX.set(clamp(nextX, 0, 100));
    }
    if (drag.overflowY > 0.5 && frameHeight > 0) {
      const shift = -dy * (drag.cropHeight / frameHeight);
      const nextY = drag.startCenterY + (shift / drag.overflowY) * 100;
      this.centerY.set(clamp(nextY, 0, 100));
    }
  }

  protected onPointerUp(event: PointerEvent): void {
    if (!this.drag || this.drag.pointerId !== event.pointerId) return;
    const frame = this.cropFrame?.nativeElement;
    if (frame?.hasPointerCapture(event.pointerId)) {
      frame.releasePointerCapture(event.pointerId);
    }
    this.drag = null;
  }

  protected onFrameKeydown(event: KeyboardEvent): void {
    if (this.saving() || !this.canPan()) return;
    const step = event.shiftKey ? 10 : 4;
    let handled = true;

    switch (event.key) {
      case 'ArrowLeft':
        this.centerX.update((v) => clamp(v - step, 0, 100));
        break;
      case 'ArrowRight':
        this.centerX.update((v) => clamp(v + step, 0, 100));
        break;
      case 'ArrowUp':
        this.centerY.update((v) => clamp(v - step, 0, 100));
        break;
      case 'ArrowDown':
        this.centerY.update((v) => clamp(v + step, 0, 100));
        break;
      default:
        handled = false;
    }

    if (handled) event.preventDefault();
  }

  protected requestClose(): void {
    if (this.saving()) return;
    this.closed.emit();
  }

  protected async save(): Promise<void> {
    const image = this.image();
    const source = this.sourceImage;
    const cr = this.crop();
    const size = this.outputSize();
    if (!image || !source || !cr || !size || this.saving()) return;

    this.saving.set(true);

    try {
      const isPng = /\.png(\?.*)?$/i.test(image.url) || image.url.startsWith('data:image/png');
      const mime = isPng ? 'image/png' : 'image/jpeg';
      const extension = isPng ? 'png' : 'jpg';

      const canvas = document.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('No se pudo preparar el lienzo de recorte.');

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      if (!isPng) {
        ctx.fillStyle = '#161618';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(
        source,
        cr.x,
        cr.y,
        cr.width,
        cr.height,
        0,
        0,
        canvas.width,
        canvas.height
      );

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, mime, isPng ? undefined : 0.92)
      );
      if (!blob) throw new Error('No se pudo generar la imagen recortada.');

      const file = new File([blob], `producto-${image.id}.${extension}`, { type: mime });
      this.productsService.replaceImage(this.productId(), image.id, file).subscribe({
        next: (updated) => {
          this.saving.set(false);
          this.toast.show('Foto actualizada', 'success');
          this.saved.emit(updated);
        },
        error: () => {
          this.saving.set(false);
          this.toast.error('No se pudo guardar la foto recortada');
        },
      });
    } catch {
      this.saving.set(false);
      this.toast.error('No se pudo preparar la foto para recortar');
    }
  }
}
