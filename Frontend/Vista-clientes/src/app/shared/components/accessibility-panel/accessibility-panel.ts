import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild
} from '@angular/core';

import {
  AccessibilityService,
  TextScale
} from '../../../core/services/accessibility.service';
import { IconComponent } from '../../icon/icon';

interface ScaleOption {
  value: TextScale;
  label: string;
  preview: string;
  announcement: string;
}

const SCALE_OPTIONS: ScaleOption[] = [
  { value: 'normal', label: 'Normal', preview: '100%', announcement: 'Texto normal' },
  { value: 'large', label: 'Grande', preview: '112%', announcement: 'Texto grande' },
  { value: 'xlarge', label: 'Máximo', preview: '124%', announcement: 'Texto máximo' }
];

@Component({
  selector: 'app-accessibility-panel',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './accessibility-panel.html',
  styleUrls: ['./accessibility-panel.scss']
})
export class AccessibilityPanelComponent {
  protected readonly a11y = inject(AccessibilityService);
  protected readonly scales = SCALE_OPTIONS;

  private readonly dialog = viewChild<ElementRef<HTMLElement>>('dialog');
  protected readonly status = signal('');
  protected readonly hasCustom =
    computed(() => {
      const textScale = this.a11y.textScale();
      return (
        textScale !== 'normal' ||
        this.a11y.highContrast() ||
        (!this.a11y.motionLockedBySystem() && this.a11y.reduceMotion())
      );
    });

  private returnFocusTo: HTMLElement | null = null;

  constructor() {
    effect((onCleanup) => {
      if (!this.a11y.panelOpen()) return;

      this.returnFocusTo =
        this.a11y.lastTrigger() ??
        (typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null);
      this.status.set('');

      const frame = window.requestAnimationFrame(() => {
        this.dialog()?.nativeElement.focus();
      });
      onCleanup(() => window.cancelAnimationFrame(frame));
    });
  }

  protected setScale(option: ScaleOption): void {
    this.a11y.setTextScale(option.value);
    this.status.set(option.announcement + ' activado');
  }

  protected setContrast(enabled: boolean): void {
    this.a11y.setHighContrast(enabled);
    this.status.set(enabled ? 'Alto contraste activado' : 'Alto contraste desactivado');
  }

  protected setMotion(enabled: boolean): void {
    this.a11y.setReduceMotion(enabled);
    this.status.set(enabled ? 'Animaciones reducidas' : 'Animaciones activadas');
  }

  protected reset(): void {
    this.a11y.reset();
    this.status.set('Preferencias restablecidas');
  }

  protected close(): void {
    const target = this.returnFocusTo;
    this.a11y.closePanel();
    window.requestAnimationFrame(() => {
      if (target?.isConnected) target.focus();
    });
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close();
      return;
    }

    if (event.key !== 'Tab') return;

    const panel = this.dialog()?.nativeElement;
    if (!panel) return;

    const focusable = Array.from(
      panel.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
      )
    ).filter((element) => !element.hasAttribute('hidden'));

    if (focusable.length === 0) {
      event.preventDefault();
      panel.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement as HTMLElement | null;

    if (event.shiftKey && (active === first || active === panel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }
}
