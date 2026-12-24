import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ConsentService } from '../../../core/services/consent.service';

@Component({
  selector: 'app-cookie-banner',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (consent.needsDecision()) {
      <aside class="cookie-banner" role="region" aria-label="Preferencias de cookies y analítica">
        <div class="cookie-banner__text">
          <strong>Cookies y analítica</strong>
          <p>
            Usamos almacenamiento técnico necesario para el carrito y tus preferencias. La analítica
            de visitas es propia y anónima; solo se activa si la aceptas.
            <a routerLink="/cookies">Más información</a>
          </p>
        </div>
        <div class="cookie-banner__actions">
          <button type="button" class="btn btn-ghost" (click)="consent.reject()">Rechazar</button>
          <button type="button" class="btn btn-gold" (click)="consent.accept()">Aceptar analítica</button>
        </div>
      </aside>
    }
  `,
  styles: [`
    .cookie-banner {
      position: fixed;
      left: 50%;
      bottom: 82px;
      transform: translateX(-50%);
      z-index: 950;
      width: min(720px, calc(100vw - 28px));
      display: flex;
      align-items: center;
      gap: 18px;
      padding: 16px 18px;
      border: 1px solid var(--color-border-strong);
      border-radius: 14px;
      background: rgba(16, 16, 18, 0.96);
      box-shadow: 0 18px 50px rgba(0, 0, 0, 0.55);
    }
    .cookie-banner__text { flex: 1; min-width: 0; }
    .cookie-banner__text strong { display: block; font-size: 13px; color: var(--color-text); margin-bottom: 4px; }
    .cookie-banner__text p { margin: 0; font-size: 12px; line-height: 1.5; color: var(--color-text-muted); }
    .cookie-banner__text a { color: var(--color-gold); text-decoration: underline; }
    .cookie-banner__actions { display: flex; gap: 8px; flex-shrink: 0; }
    @media (max-width: 720px) {
      .cookie-banner { flex-direction: column; align-items: stretch; bottom: 70px; }
      .cookie-banner__actions { justify-content: flex-end; }
    }
  `]
})
export class CookieBannerComponent {
  protected readonly consent = inject(ConsentService);
}
