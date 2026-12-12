import { QuoteCurrency } from '../models/quote';

const UNITS = [
  '',
  'UNO',
  'DOS',
  'TRES',
  'CUATRO',
  'CINCO',
  'SEIS',
  'SIETE',
  'OCHO',
  'NUEVE',
  'DIEZ',
  'ONCE',
  'DOCE',
  'TRECE',
  'CATORCE',
  'QUINCE',
  'DIECISÉIS',
  'DIECISIETE',
  'DIECIOCHO',
  'DIECINUEVE',
  'VEINTE',
  'VEINTIUNO',
  'VEINTIDÓS',
  'VEINTITRÉS',
  'VEINTICUATRO',
  'VEINTICINCO',
  'VEINTISÉIS',
  'VEINTISIETE',
  'VEINTIOCHO',
  'VEINTINUEVE'
];

const TENS = ['', '', 'VEINTE', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];

const HUNDREDS = [
  '',
  'CIENTO',
  'DOSCIENTOS',
  'TRESCIENTOS',
  'CUATROCIENTOS',
  'QUINIENTOS',
  'SEISCIENTOS',
  'SETECIENTOS',
  'OCHOCIENTOS',
  'NOVECIENTOS'
];

function apocope(words: string): string {
  return words.replace(/VEINTIUNO$/, 'VEINTIÚN').replace(/UNO$/, 'UN');
}

function tripleToWords(value: number): string {
  if (value === 0) return '';
  if (value === 100) return 'CIEN';

  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  const parts: string[] = [];

  if (hundreds > 0) parts.push(HUNDREDS[hundreds]);

  if (rest > 0) {
    if (rest < 30) {
      parts.push(UNITS[rest]);
    } else {
      const tens = Math.floor(rest / 10);
      const units = rest % 10;
      parts.push(units > 0 ? `${TENS[tens]} Y ${UNITS[units]}` : TENS[tens]);
    }
  }

  return parts.join(' ');
}

function integerToWords(value: number): string {
  if (value === 0) return 'CERO';
  if (value < 1000) return tripleToWords(value);

  if (value < 1_000_000) {
    const thousands = Math.floor(value / 1000);
    const rest = value % 1000;
    const thousandsWords = thousands === 1 ? 'MIL' : `${apocope(tripleToWords(thousands))} MIL`;
    return rest > 0 ? `${thousandsWords} ${tripleToWords(rest)}` : thousandsWords;
  }

  if (value < 1_000_000_000) {
    const millions = Math.floor(value / 1_000_000);
    const rest = value % 1_000_000;
    const millionsWords = millions === 1 ? 'UN MILLÓN' : `${apocope(tripleToWords(millions))} MILLONES`;
    return rest > 0 ? `${millionsWords} ${integerToWords(rest)}` : millionsWords;
  }

  const billions = Math.floor(value / 1_000_000_000);
  const rest = value % 1_000_000_000;
  const billionsWords = billions === 1 ? 'MIL MILLONES' : `${apocope(integerToWords(billions))} MIL MILLONES`;
  return rest > 0 ? `${billionsWords} ${integerToWords(rest)}` : billionsWords;
}

export function amountInWords(value: number, currency: QuoteCurrency): string {
  const centsTotal = Math.max(0, Math.round(value * 100));
  const integer = Math.floor(centsTotal / 100);
  const cents = centsTotal % 100;
  const isSingle = integer === 1;

  const label =
    currency === 'USD'
      ? isSingle
        ? 'DÓLAR ESTADOUNIDENSE'
        : 'DÓLARES ESTADOUNIDENSES'
      : isSingle
        ? 'PESO DOMINICANO'
        : 'PESOS DOMINICANOS';

  return `SON ${integerToWords(integer)} ${label} CON ${String(cents).padStart(2, '0')}/100`;
}

export function formatMoney(value: number, currency: QuoteCurrency): string {
  return new Intl.NumberFormat('es-DO', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
    .format(value)
    .replace(/[\u00a0\u202f]/g, ' ');
}

export function formatQuoteDate(date: Date): string {
  return date.toLocaleDateString('es-DO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
}
