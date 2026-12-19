import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';

export type TextScale = 'normal' | 'large' | 'xlarge';

interface StoredPreferences {
  textScale?: TextScale;
  highContrast?: boolean;
  reduceMotion?: boolean;
}

export const A11Y_STORAGE_KEY = 'avengers-joyeria-a11y';

function systemPrefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function readPreferences(): StoredPreferences {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(A11Y_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as StoredPreferences;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function isTextScale(value: unknown): value is TextScale {
  return value === 'normal' || value === 'large' || value === 'xlarge';
}

/**
 * Preferencias de accesibilidad de la tienda.
 * Se aplican como atributos en <html> para que los estilos globales puedan
 * reaccionar sin depender de clases por componente y se guardan localmente.
 */
@Injectable({ providedIn: 'root' })
export class AccessibilityService {
  private readonly destroyRef = inject(DestroyRef);
  private readonly stored = readPreferences();

  readonly textScale = signal<TextScale>(
    isTextScale(this.stored.textScale) ? this.stored.textScale : 'normal'
  );
  readonly highContrast = signal(this.stored.highContrast === true);

  private readonly systemReduceMotion = signal(systemPrefersReducedMotion());
  private readonly reduceMotionPreference = signal(this.stored.reduceMotion === true);

  /** Si el sistema operativo exige reducir movimiento, el control queda bloqueado. */
  readonly motionLockedBySystem = computed(() => this.systemReduceMotion());
  readonly reduceMotion = computed(
    () => this.systemReduceMotion() || this.reduceMotionPreference()
  );

  /** Estado del panel de accesibilidad (se renderiza en la raíz de la app). */
  readonly panelOpen = signal(false);
  readonly lastTrigger = signal<HTMLElement | null>(null);

  private mediaQuery: MediaQueryList | null = null;
  private readonly onMediaChange = (event: MediaQueryListEvent): void => {
    this.systemReduceMotion.set(event.matches);
  };

  constructor() {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.mediaQuery.addEventListener?.('change', this.onMediaChange);
    }

    this.destroyRef.onDestroy(() => {
      this.mediaQuery?.removeEventListener?.('change', this.onMediaChange);
      document.body.classList.remove('a11y-panel-open');
    });

    effect(() => {
      const textScale = this.textScale();
      const highContrast = this.highContrast();
      const reduceMotion = this.reduceMotion();
      const reducePreference = this.reduceMotionPreference();

      this.applyToDocument(textScale, highContrast, reduceMotion);
      this.persist({ textScale, highContrast, reduceMotion: reducePreference });
    });
  }

  setTextScale(value: TextScale): void {
    this.textScale.set(value);
  }

  setHighContrast(value: boolean): void {
    this.highContrast.set(value);
  }

  setReduceMotion(value: boolean): void {
    if (this.systemReduceMotion()) return;
    this.reduceMotionPreference.set(value);
  }

  reset(): void {
    this.textScale.set('normal');
    this.highContrast.set(false);
    this.reduceMotionPreference.set(false);
  }

  openPanel(trigger?: HTMLElement | null): void {
    this.lastTrigger.set(trigger ?? null);
    this.panelOpen.set(true);
    if (typeof document !== 'undefined') {
      document.body.classList.add('a11y-panel-open');
    }
  }

  closePanel(): void {
    this.panelOpen.set(false);
    if (typeof document !== 'undefined') {
      document.body.classList.remove('a11y-panel-open');
    }
  }

  private applyToDocument(
    textScale: TextScale,
    highContrast: boolean,
    reduceMotion: boolean
  ): void {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.dataset['textScale'] = textScale;
    root.dataset['a11yContrast'] = highContrast ? 'true' : 'false';
    root.dataset['a11yMotion'] = reduceMotion ? 'reduce' : 'full';
  }

  private persist(preferences: StoredPreferences): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(A11Y_STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // Si el navegador bloquea el almacenamiento, las preferencias siguen activas en la sesión.
    }
  }
}
