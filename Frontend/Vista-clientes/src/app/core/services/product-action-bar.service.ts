import { Injectable, Signal, signal } from '@angular/core';

export interface ProductActionBarState {
  added: Signal<boolean>;
  inStock: Signal<boolean>;
  whatsappHref: Signal<string | null>;
}

/**
 * Mantiene la barra de acciones móvil del detalle de producto fuera de <main>.
 * Así la barra fija no se ve afectada por las animaciones con transform del
 * contenido principal (rebote de borde, transición de ruta).
 */
@Injectable({ providedIn: 'root' })
export class ProductActionBarService {
  readonly state = signal<ProductActionBarState | null>(null);

  private owner: symbol | null = null;
  private addHandler: (() => void) | null = null;

  show(owner: symbol, state: ProductActionBarState, addHandler: () => void): void {
    this.owner = owner;
    this.addHandler = addHandler;
    this.state.set(state);
  }

  hide(owner: symbol): void {
    if (this.owner !== owner) return;
    this.owner = null;
    this.addHandler = null;
    this.state.set(null);
  }

  addToCart(): void {
    this.addHandler?.();
  }
}
