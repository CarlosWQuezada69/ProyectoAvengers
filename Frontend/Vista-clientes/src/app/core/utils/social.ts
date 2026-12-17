export interface SocialLink {
  name: 'facebook' | 'instagram' | 'youtube' | 'whatsapp' | 'tiktok' | 'x' | string;
  label: string;
  url: string;
  showOnQuote?: boolean;
}

const KNOWN = new Map<string, string>([
  ['instagram', 'Instagram'],
  ['facebook', 'Facebook'],
  ['youtube', 'YouTube'],
  ['whatsapp', 'WhatsApp'],
  ['tiktok', 'TikTok'],
  ['x', 'X']
]);

export function parseSocialLinks(raw: string | null | undefined): SocialLink[] {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // Formato JSON: array de objetos con nombre, URL y visibilidad en la cotización,
  // o el formato antiguo { "instagram": "https://…" }.
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      const entries: Array<[string, string, boolean]> = Array.isArray(parsed)
        ? parsed.map((item: { name?: string; url?: string; showOnQuote?: boolean }) => [
            item.name ?? 'link',
            item.url ?? '',
            item.showOnQuote !== false
          ])
        : Object.entries(parsed)
            .filter(([, v]) => typeof v === 'string' && (v as string).length > 0)
            .map(([name, url]) => [name, url as string, true]);

      return entries
        .filter(([, url]) => typeof url === 'string' && /^https?:\/\//i.test(url))
        .map(([name, url, showOnQuote]) => ({
          name,
          label: KNOWN.get(name.toLowerCase()) ?? name,
          url,
          showOnQuote
        }));
    } catch {
      return [];
    }
  }

  // Formato plano: nombre=enlace separado por comas o saltos de línea
  return trimmed
    .split(/[\n,]/)
    .map((pair) => pair.trim())
    .filter(Boolean)
    .map((pair) => {
      const [key, url] = pair.split('=');
      return { name: key.trim(), label: KNOWN.get(key.trim().toLowerCase()) ?? key.trim(), url: url.trim(), showOnQuote: true };
    })
    .filter((s) => /^https?:\/\//i.test(s.url));
}