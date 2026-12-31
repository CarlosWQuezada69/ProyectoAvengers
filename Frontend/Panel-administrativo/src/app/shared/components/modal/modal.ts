import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  afterRenderEffect,
  inject,
  input,
  output,
} from '@angular/core';
import { IconComponent } from '../icon/icon';

let nextModalId = 0;

@Component({
  selector: 'app-modal',
  imports: [IconComponent],
  templateUrl: './modal.html',
  styleUrl: './modal.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModalComponent {
  readonly open = input(false);
  readonly title = input('');
  readonly size = input<'sm' | 'md' | 'lg'>('md');
  readonly close = output<void>();

  protected readonly titleId = `admin-modal-title-${++nextModalId}`;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private lastFocused: HTMLElement | null = null;
  private isOpenNow = false;

  constructor() {
    afterRenderEffect(() => {
      const isOpen = this.open();

      if (isOpen && !this.isOpenNow) {
        this.isOpenNow = true;
        this.lastFocused = document.activeElement as HTMLElement | null;
        document.body.classList.add('modal-open');

        const dialog = this.host.nativeElement.querySelector<HTMLElement>('.modal');
        dialog?.focus({ preventScroll: true });
      } else if (!isOpen && this.isOpenNow) {
        this.isOpenNow = false;
        document.body.classList.remove('modal-open');

        const target = this.lastFocused;
        this.lastFocused = null;
        if (target && document.contains(target)) {
          target.focus({ preventScroll: true });
        }
      }
    });
  }

  protected onBackdropClick(): void {
    this.close.emit();
  }

  protected requestClose(): void {
    this.close.emit();
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.open()) this.close.emit();
  }

  @HostListener('document:keydown', ['$event'])
  protected onKeydown(event: KeyboardEvent): void {
    if (!this.open() || event.key !== 'Tab') return;

    const dialog = this.host.nativeElement.querySelector<HTMLElement>('.modal');
    if (!dialog) return;

    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => el.offsetParent !== null || el === document.activeElement);

    if (focusable.length === 0) {
      event.preventDefault();
      dialog.focus({ preventScroll: true });
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;

    if (event.shiftKey && (active === first || active === dialog || !dialog.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || active === dialog || !dialog.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  }
}
