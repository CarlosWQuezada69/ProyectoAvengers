import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  inject,
  input,
  signal
} from '@angular/core';

/**
 * Menú «⋯» para acciones de fila.
 *
 * Usa posición fija para que no lo recorte el scroll horizontal de las tablas
 * y se cierra al hacer clic fuera, con Escape, al desplazar o redimensionar.
 */
@Component({
  selector: 'app-row-menu',
  standalone: true,
  imports: [],
  templateUrl: './row-menu.html',
  styleUrl: './row-menu.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RowMenuComponent {
  readonly label = input('Acciones');

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly open = signal(false);
  protected readonly position = signal({ top: 0, left: 0 });

  protected toggle(event: MouseEvent): void {
    event.stopPropagation();

    if (this.open()) {
      this.close(false);
      return;
    }

    const trigger = event.currentTarget as HTMLElement;
    const rect = trigger.getBoundingClientRect();
    const panelWidth = 196;
    const left = Math.max(
      8,
      Math.min(rect.right - panelWidth, window.innerWidth - panelWidth - 8)
    );

    this.position.set({ top: rect.bottom + 6, left });
    this.open.set(true);

    window.requestAnimationFrame(() => {
      const panel = this.host.nativeElement.querySelector<HTMLElement>('.row-menu__panel');
      if (!panel) return;

      const height = panel.getBoundingClientRect().height;
      if (rect.bottom + 6 + height > window.innerHeight - 8) {
        this.position.update((pos) => ({
          ...pos,
          top: Math.max(8, rect.top - height - 6),
        }));
      }
    });
  }

  protected close(restoreFocus = false): void {
    if (!this.open()) return;
    this.open.set(false);

    if (restoreFocus) {
      window.requestAnimationFrame(() => {
        this.host.nativeElement
          .querySelector<HTMLElement>('.row-menu__trigger')
          ?.focus({ preventScroll: true });
      });
    }
  }

  @HostListener('document:click', ['$event'])
  protected onDocumentClick(event: MouseEvent): void {
    if (!this.open()) return;
    const target = event.target as Node | null;
    if (!target || !this.host.nativeElement.contains(target)) {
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
