import { Directive, ElementRef, NgZone, OnDestroy, OnInit, inject, input, signal } from '@angular/core';

export type RevealVariant = 'up' | 'left' | 'right' | 'fade' | 'scale';

const REVEAL_EDGE_MARGIN = 24;

@Directive({
  selector: '[reveal]',
  standalone: true,
  host: {
    '[class.is-in-view]': 'inView()',
    '[class.anim-reveal]': "variant() === 'up'",
    '[class.anim-reveal-left]': "variant() === 'left'",
    '[class.anim-reveal-right]': "variant() === 'right'",
    '[class.anim-fade]': "variant() === 'fade'",
    '[class.anim-scale]': "variant() === 'scale'"
  }
})
export class RevealDirective implements OnInit, OnDestroy {
  readonly variant = input<RevealVariant>('up');
  readonly revealDelay = input(0);

  private readonly el = inject(ElementRef<HTMLElement>);
  private readonly zone = inject(NgZone);
  readonly inView = signal(false);
  private observer: IntersectionObserver | null = null;
  private settleCleanup: (() => void) | null = null;
  private rafId = 0;
  private revealed = false;

  ngOnInit(): void {
    if (this.revealDelay() > 0) {
      this.el.nativeElement.style.setProperty('--reveal-delay', `${this.revealDelay()}ms`);
    }

    this.zone.runOutsideAngular(() => {
      if (typeof IntersectionObserver !== 'undefined') {
        this.observer = new IntersectionObserver(
          (entries) => {
            if (entries[0]?.isIntersecting) this.reveal();
          },
          // Se dispara justo al entrar por el borde inferior, para que la animación
          // ocurra mientras el bloque ya está visible y no se perciba como un salto.
          { threshold: 0.01, rootMargin: `0px 0px -${REVEAL_EDGE_MARGIN}px 0px` }
        );
        this.observer.observe(this.el.nativeElement);
      }

      // Respaldo para saltos rápidos de scroll (barra, teclado o restauración de
      // posición): el IntersectionObserver no avisa de bloques que quedaron arriba.
      window.addEventListener('scroll', this.onScroll, { passive: true });
      this.rafId = window.requestAnimationFrame(() => {
        this.rafId = 0;
        this.checkViewport();
      });

      if (typeof IntersectionObserver === 'undefined') {
        this.reveal();
      }
    });
  }

  private readonly onScroll = (): void => {
    if (this.revealed || this.rafId) return;
    this.rafId = window.requestAnimationFrame(() => {
      this.rafId = 0;
      this.checkViewport();
    });
  };

  private checkViewport(): void {
    if (this.revealed) return;
    const rect = this.el.nativeElement.getBoundingClientRect();
    // Ignora elementos ocultos o aún sin maquetar (rect 0×0).
    if (rect.width === 0 && rect.height === 0) return;
    if (rect.top <= window.innerHeight - REVEAL_EDGE_MARGIN) {
      this.reveal();
    }
  }

  private reveal(): void {
    if (this.revealed) return;
    this.revealed = true;
    this.zone.run(() => this.inView.set(true));
    this.observer?.disconnect();
    this.observer = null;
    window.removeEventListener('scroll', this.onScroll);
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.releaseLayerAfterReveal();
  }

  /** Al terminar la transición libera la capa GPU para que el scroll siga fluido. */
  private releaseLayerAfterReveal(): void {
    const el = this.el.nativeElement;

    const markSettled = () => {
      this.settleCleanup?.();
      this.settleCleanup = null;
      el.classList.add('is-settled');
    };

    const onTransitionEnd = (event: TransitionEvent) => {
      if (event.target !== el) return;
      if (event.propertyName !== 'opacity' && event.propertyName !== 'transform') return;
      markSettled();
    };

    el.addEventListener('transitionend', onTransitionEnd);

    // Respaldo por si la transición no llega a disparar transitionend
    // (movimiento reducido, pestaña en segundo plano o elemento sin transición).
    const fallback = window.setTimeout(markSettled, this.revealDelay() + 900);

    this.settleCleanup = () => {
      el.removeEventListener('transitionend', onTransitionEnd);
      window.clearTimeout(fallback);
    };
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
    this.observer = null;
    window.removeEventListener('scroll', this.onScroll);
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.settleCleanup?.();
    this.settleCleanup = null;
  }
}
