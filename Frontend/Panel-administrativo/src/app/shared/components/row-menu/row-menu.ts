import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  inject,
  input,
  signal,
  viewChild
} from '@angular/core';

/**
 * Menú de acciones de fila.
 *
 * En escritorio usa un panel flotante con posición fija para que no lo recorte
 * el scroll horizontal de las tablas. En móvil las acciones se muestran
 * directamente dentro de la tarjeta, sin menú emergente.
 */
@Component({
  selector: 'app-row-menu',
  standalone: true,
  imports: [],
  templateUrl: './row-menu.html',
  styleUrl: './row-menu.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RowMenuComponent implements OnDestroy {
  readonly label = input('Acciones');

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private readonly win = this.document.defaultView;
  private readonly panelRef = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly mediaQuery = this.win?.matchMedia('(max-width: 760px)') ?? null;
  private readonly mediaListener = (event: MediaQueryListEvent) => {
    this.inlineMode.set(event.matches);
    if (event.matches) this.close(false);
  };

  private overlay: HTMLElement | null = null;
  private panelEl: HTMLElement | null = null;
  private backdropEl: HTMLElement | null = null;

  protected readonly inlineMode = signal(this.mediaQuery?.matches ?? false);
  protected readonly open = signal(false);
  protected readonly position = signal({ top: 0, left: 0 });

  constructor() {
    this.mediaQuery?.addEventListener('change', this.mediaListener);
  }

  protected toggle(event: MouseEvent): void {
    event.stopPropagation();

    if (this.open()) {
      this.close(false);
      return;
    }

    const trigger = event.currentTarget as HTMLElement;
    const rect = trigger.getBoundingClientRect();
    const panelWidth = 212;
    const left = Math.max(
      8,
      Math.min(rect.right - panelWidth, window.innerWidth - panelWidth - 8)
    );

    this.position.set({ top: rect.bottom + 8, left });
    this.open.set(true);

    window.requestAnimationFrame(() => {
      const panel = this.panelRef()?.nativeElement;
      if (!panel) return;

      this.panelEl = panel;
      // El panel se monta en <body>: los ancestros con transform/animación
      // (reveal, pageFadeIn) rompen position: fixed y lo desplazaban fuera de la fila.
      const overlay = this.ensureOverlay();
      // Capa transparente detrás del menú: evita que un toque fuera active
      // por accidente un botón o enlace de otra fila de la tabla.
      this.ensureBackdrop(overlay);
      overlay.appendChild(panel);

      const height = panel.getBoundingClientRect().height;
      if (rect.bottom + 8 + height > window.innerHeight - 8) {
        this.position.update((pos) => ({
          ...pos,
          top: Math.max(8, rect.top - height - 8),
        }));
      }
    });
  }

  protected close(restoreFocus = false): void {
    if (!this.open()) return;
    this.restorePanel();
    this.removeBackdrop();
    this.open.set(false);
    this.panelEl = null;

    if (restoreFocus) {
      window.requestAnimationFrame(() => {
        this.host.nativeElement
          .querySelector<HTMLElement>('.row-menu__trigger')
          ?.focus({ preventScroll: true });
      });
    }
  }

  private restorePanel(): void {
    if (this.panelEl && this.panelEl.parentElement !== this.host.nativeElement) {
      this.host.nativeElement.appendChild(this.panelEl);
    }
  }

  private ensureOverlay(): HTMLElement {
    if (!this.overlay || !this.overlay.isConnected) {
      const el = this.document.createElement('div');
      el.className = 'row-menu__layer';
      this.document.body.appendChild(el);
      this.overlay = el;
    }
    return this.overlay;
  }

  private ensureBackdrop(overlay: HTMLElement): void {
    if (this.backdropEl?.isConnected) return;
    const el = this.document.createElement('div');
    el.className = 'row-menu__backdrop';
    el.setAttribute('aria-hidden', 'true');
    el.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.close(false);
    });
    el.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      this.close(false);
    });
    overlay.appendChild(el);
    this.backdropEl = el;
  }

  private removeBackdrop(): void {
    this.backdropEl?.remove();
    this.backdropEl = null;
  }

  ngOnDestroy(): void {
    this.mediaQuery?.removeEventListener('change', this.mediaListener);
    this.restorePanel();
    this.removeBackdrop();
    this.overlay?.remove();
    this.overlay = null;
    this.panelEl = null;
  }

  @HostListener('document:click', ['$event'])
  protected onDocumentClick(event: MouseEvent): void {
    if (!this.open()) return;
    const target = event.target as Node | null;
    if (
      !target ||
      (!this.host.nativeElement.contains(target) &&
        !this.panelEl?.contains(target))
    ) {
      this.close(false);
    }
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    this.close(true);
  }

  @HostListener('window:resize')
  protected onResize(): void {
    this.close(false);
  }

  @HostListener('window:scroll')
  protected onScroll(): void {
    this.close(false);
  }
}
