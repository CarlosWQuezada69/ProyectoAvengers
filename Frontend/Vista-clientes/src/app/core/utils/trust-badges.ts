export type TrustBadgeKey = 'shipping' | 'limited' | 'materials';

export interface TrustBadgeConfig {
  key: TrustBadgeKey;
  enabled: boolean;
  icon: string;
  title: string;
  subtitle: string;
}

/** Textos e iconos por defecto de los sellos de confianza de la ficha de producto. */
export const DEFAULT_TRUST_BADGES: ReadonlyArray<TrustBadgeConfig> = [
  {
    key: 'shipping',
    enabled: true,
    icon: 'truck',
    title: 'Envío asegurado',
    subtitle: 'Cuidado en cada detalle'
  },
  {
    key: 'limited',
    enabled: true,
    icon: 'star',
    title: 'Edición limitada',
    subtitle: 'Pieza numerada'
  },
  {
    key: 'materials',
    enabled: true,
    icon: 'gem',
    title: 'Materiales nobles',
    subtitle: 'Acabados premium'
  }
];

/**
 * Interpreta la configuración guardada en `product_trust_badges`.
 * Si falta o es inválida, usa los sellos predeterminados.
 */
export function parseTrustBadges(raw: string | null | undefined): TrustBadgeConfig[] {
  const stored = new Map<string, Partial<TrustBadgeConfig>>();
  const trimmed = (raw ?? '').trim();

  if (trimmed) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (!item || typeof item !== 'object') continue;
          const record = item as Record<string, unknown>;
          const key = record['key'];
          if (typeof key !== 'string') continue;
          stored.set(key, {
            enabled: typeof record['enabled'] === 'boolean' ? record['enabled'] : undefined,
            icon: typeof record['icon'] === 'string' ? record['icon'].trim() : undefined,
            title: typeof record['title'] === 'string' ? record['title'].trim() : undefined,
            subtitle: typeof record['subtitle'] === 'string' ? record['subtitle'].trim() : undefined
          });
        }
      }
    } catch {
      /* configuración corrupta: se usan los valores por defecto */
    }
  }

  return DEFAULT_TRUST_BADGES.map((fallback) => {
    const saved = stored.get(fallback.key);
    return {
      key: fallback.key,
      enabled: saved?.enabled ?? fallback.enabled,
      icon: saved?.icon?.trim() || fallback.icon,
      title: saved?.title?.trim() || fallback.title,
      subtitle: saved?.subtitle !== undefined ? saved.subtitle : fallback.subtitle
    };
  });
}
