import { Directive, ElementRef, NgZone, OnDestroy, OnInit, inject, input, signal } from '@angular/core';

export type RevealVariant = 'up' | 'left' | 'right' | 'fade' | 'scale';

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

  ngOnInit(): void {
    if (this.revealDelay() > 0) {
      this.el.nativeElement.style.setProperty('--reveal-delay', `${this.revealDelay()}ms`);
    }

    this.zone.runOutsideAngular(() => {
      if (typeof IntersectionObserver === 'undefined') {
        this.inView.set(true);
        return;
      }

      this.observer = new IntersectionObserver(
        (entries) => {
          if (entries[0]?.isIntersecting) {
            this.zone.run(() => this.inView.set(true));
            this.observer?.disconnect();
            this.observer = null;
            this.releaseLayerAfterReveal();
          }
        },
        // Se dispara justo al entrar por el borde inferior, para que la animación
        // ocurra mientras la tarjeta ya está visible y no se perciba como un salto.
        { threshold: 0.01, rootMargin: '0px 0px -24px 0px' }
      );
      this.observer.observe(this.el.nativeElement);
    });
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
    this.settleCleanup?.();
    this.settleCleanup = null;
  }
}