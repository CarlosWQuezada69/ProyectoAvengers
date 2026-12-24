import { Injectable, computed, signal } from '@angular/core';

export type ConsentValue = 'accepted' | 'rejected';

const CONSENT_KEY = 'avengers-cookie-consent';

function readConsent(): ConsentValue | null {
  try {
    const raw = localStorage.getItem(CONSENT_KEY);
    return raw === 'accepted' || raw === 'rejected' ? raw : null;
  } catch {
    return null;
  }
}

/**
 * Preferencia de consentimiento para la analítica propia y anónima.
 * No se envía ninguna métrica de navegación hasta que la persona acepta.
 */
@Injectable({ providedIn: 'root' })
export class ConsentService {
  private readonly consentSignal = signal<ConsentValue | null>(readConsent());

  readonly consent = this.consentSignal.asReadonly();
  readonly hasAnalyticsConsent = computed(() => this.consentSignal() === 'accepted');
  readonly needsDecision = computed(() => this.consentSignal() === null);

  accept(): void {
    this.persist('accepted');
  }

  reject(): void {
    this.persist('rejected');
  }

  /** Permite volver a mostrar el banner para cambiar de opinión. */
  reset(): void {
    try {
      localStorage.removeItem(CONSENT_KEY);
    } catch {
      // Sin almacenamiento.
    }
    this.consentSignal.set(null);
  }

  private persist(value: ConsentValue): void {
    this.consentSignal.set(value);
    try {
      localStorage.setItem(CONSENT_KEY, value);
    } catch {
      // Sin almacenamiento: la decisión aplica solo a esta sesión.
    }
  }
}
