import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

// Aplica las preferencias de accesibilidad antes del primer render (sin scripts inline,
// compatibles con una CSP estricta). El AccessibilityService mantiene luego el estado.
(function applyStoredAccessibilityPreferences(): void {
  try {
    const prefs = JSON.parse(localStorage.getItem('avengers-joyeria-a11y') || '{}') as {
      textScale?: string;
      highContrast?: boolean;
      reduceMotion?: boolean;
    };
    const root = document.documentElement;
    if (prefs.textScale === 'large' || prefs.textScale === 'xlarge') {
      root.dataset['textScale'] = prefs.textScale;
    }
    if (prefs.highContrast === true) root.dataset['a11yContrast'] = 'true';
    if (prefs.reduceMotion === true) root.dataset['a11yMotion'] = 'reduce';
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      root.dataset['a11yMotion'] = 'reduce';
    }
  } catch {
    // Sin almacenamiento o JSON inválido: se usan los valores por defecto.
  }
})();

bootstrapApplication(App, appConfig)
  .catch((err) => console.error(err));
