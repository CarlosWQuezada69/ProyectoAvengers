import { PublicSettings } from '../models/settings';

export const DEFAULT_WHATSAPP_MESSAGE =
  'Hola, me gustaría recibir información sobre sus productos.';

/** Móviles dominicanos sin código de país (809/829/849 + 7 dígitos). */
const DOMINICAN_MOBILE = /^(809|829|849)\d{7}$/;

/**
 * Deja el número en el formato que espera wa.me: solo dígitos, con código de país
 * y sin prefijos internacionales (`00`, `+`). Devuelve `null` si no es válido.
 */
export function normalizeWhatsAppNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;

  let digits = String(raw).replace(/\D/g, '');
  if (!digits) return null;

  // Prefijo internacional escrito como 00 (ej. 001809...).
  if (digits.startsWith('00')) digits = digits.slice(2);

  // Número local dominicano: agregamos el código de país (1).
  if (DOMINICAN_MOBILE.test(digits)) digits = `1${digits}`;

  // Un 0 inicial ya no es válido dentro del formato internacional de wa.me.
  digits = digits.replace(/^0+/, '');

  // wa.me acepta entre 8 y 15 dígitos (E.164 sin el +).
  if (digits.length < 8 || digits.length > 15) return null;

  return digits;
}

export function resolveWhatsAppNumber(settings: PublicSettings | null | undefined): string | null {
  return normalizeWhatsAppNumber(
    settings?.contact_whatsapp?.trim() || settings?.contact_phone?.trim()
  );
}

export function buildWhatsAppLink(phone: string, message?: string): string {
  const digits = normalizeWhatsAppNumber(phone);
  if (!digits) return '';

  const text = message?.trim();
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}
