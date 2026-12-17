export interface ContactEntry {
  value: string;
  showOnQuote: boolean;
}

/**
 * Lee la lista de correos o teléfonos guardada por el panel
 * (`[{ value, showOnQuote }]`) y, si no existe, usa el valor simple antiguo.
 */
export function parseContactList(
  raw: string | null | undefined,
  legacy: string | null | undefined
): ContactEntry[] {
  const trimmed = (raw ?? '').trim();

  if (trimmed) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed
          .map((item) =>
            typeof item === 'string'
              ? { value: item.trim(), showOnQuote: true }
              : {
                  value: String(item?.value ?? '').trim(),
                  showOnQuote: item?.showOnQuote !== false
                }
          )
          .filter((entry) => !!entry.value);
      }
    } catch {
      /* formato antiguo o inválido: se usa el valor simple */
    }
  }

  const fallback = (legacy ?? '').trim();
  return fallback ? [{ value: fallback, showOnQuote: true }] : [];
}

/** Valores que deben imprimirse: solo los marcados para la cotización. */
export function quoteContacts(entries: ContactEntry[]): string[] {
  return entries.filter((entry) => entry.showOnQuote).map((entry) => entry.value);
}
