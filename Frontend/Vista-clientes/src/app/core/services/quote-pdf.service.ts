import { inject, Injectable } from '@angular/core';
import type { jsPDF } from 'jspdf';
import type { UserOptions } from 'jspdf-autotable';

import { QuoteCurrency, QuoteOptions } from '../models/quote';
import { computeQuoteTotals, resolveTaxRate } from '../utils/quote-calc';
import { amountInWords, formatMoney, formatQuoteDate } from '../utils/quote-format';
import { parseSocialLinks } from '../utils/social';
import { parseContactList, quoteContacts } from '../utils/contacts';
import { toAssetUrl } from '../utils/asset-url';
import { buildWhatsAppLink, resolveWhatsAppNumber } from '../utils/whatsapp';
import { CatalogService } from './catalog.service';

const PAGE_WIDTH = 215.9;
const PAGE_HEIGHT = 279.4;
const MARGIN = 14;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;

const GOLD: [number, number, number] = [201, 151, 47];
const DARK: [number, number, number] = [26, 26, 30];
const GRAY: [number, number, number] = [105, 105, 110];
const SOFT_LINE: [number, number, number] = [222, 217, 205];
const SOFT_FILL: [number, number, number] = [247, 244, 236];
const WHITE: [number, number, number] = [255, 255, 255];

interface LoadedImage {
  dataUrl: string;
  width: number;
  height: number;
}

function clean(value: string): string {
  return value
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .trim();
}

function valueOr(value: string | null | undefined, placeholder: string): string {
  const trimmed = value?.trim();
  return trimmed ? clean(trimmed) : placeholder;
}

function bracketed(value: string | null | undefined, label: string): string {
  return valueOr(value, `[${label}]`);
}

/** Une valores y resume el resto para que el encabezado no crezca sin control. */
function joinLimited(values: string[], max: number): string {
  const items = values.map((value) => value.trim()).filter(Boolean);
  const shown = items.slice(0, max).join(' · ');
  return items.length > max ? `${shown} (+${items.length - max})` : shown;
}

/** Recorta valores largos (URLs, correos) para que nunca desborden el ancho. */
function shorten(value: string, max: number): string {
  const trimmed = value.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max - 3)}...` : trimmed;
}

/** Limita la cantidad de líneas de un texto ya ajustado y marca el corte con "...". */
function fitLines(lines: string[], max: number): string[] {
  if (lines.length <= max) return lines;
  const clipped = lines.slice(0, max);
  clipped[max - 1] = `${clipped[max - 1]}...`;
  return clipped;
}

@Injectable({ providedIn: 'root' })
export class QuotePdfService {
  private readonly catalog = inject(CatalogService);

  async generate(options: QuoteOptions): Promise<string> {
    const settings = this.catalog.settings();
    const [{ jsPDF: JsPDF }, { default: autoTable }] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable')
    ]);
    const totals = computeQuoteTotals(
      options.lines,
      options.customerType,
      options.currency,
      options.exchangeRate
    );

    const companyName = valueOr(settings?.business_name, '[Nombre comercial]');
    const legalName = valueOr(settings?.business_name, '[Razón social]');
    const rnc = bracketed(settings?.rnc, 'RNC');
    const address = bracketed(settings?.address, 'Dirección');
    const emailEntries = parseContactList(settings?.contact_emails, settings?.contact_email);
    const phoneEntries = parseContactList(settings?.contact_phones, settings?.contact_phone);
    const emailValues = quoteContacts(emailEntries);
    const phoneValues = quoteContacts(phoneEntries);

    const phone = phoneValues.length
      ? joinLimited(phoneValues.map((value) => shorten(value, 26)), 2)
      : phoneEntries.length
        ? ''
        : bracketed(settings?.contact_whatsapp || settings?.contact_phone, 'Teléfono / WhatsApp');
    const email = emailValues.length
      ? joinLimited(emailValues.map((value) => shorten(value, 34)), 2)
      : emailEntries.length
        ? ''
        : bracketed(settings?.contact_email, 'Correo');

    const allSocials = parseSocialLinks(settings?.social_links);
    const quoteSocials = allSocials.filter((link) => link.showOnQuote !== false);
    const social = quoteSocials.length
      ? joinLimited(quoteSocials.map((link) => shorten(link.url, 40)), 2)
      : allSocials.length
        ? ''
        : '[Sitio web / redes]';
    const logoUrl = toAssetUrl(settings?.logo_url);

    const [logo, acceptance] = await Promise.all([
      this.loadImage(logoUrl),
      this.buildAcceptance(companyName, options, phoneValues, emailValues)
    ]);

    const doc = new JsPDF({ unit: 'mm', format: 'letter', orientation: 'portrait' });
    doc.setFont('helvetica');

    const money = (value: number) => clean(formatMoney(value, options.currency));
    const customerTypeLabel =
      options.customerType === 'final' ? 'Consumidor final' : 'Empresa';

    const customerName = bracketed(options.customer.name, 'Nombre o razón social');
    const customerDocument = bracketed(options.customer.document, 'RNC o cédula');
    const customerContact = bracketed(options.customer.contact, 'Persona de contacto');
    const customerAddress = bracketed(options.customer.address, 'Dirección');
    const customerPhone = bracketed(options.customer.phone, 'Teléfono');
    const customerEmail = bracketed(options.customer.email, 'Correo');

    // ---------- Encabezado ----------
    const logoX = MARGIN;
    const logoY = MARGIN;
    const logoW = 34;
    const logoH = 24;

    if (logo) {
      const ratio = Math.min(logoW / logo.width, logoH / logo.height);
      const drawW = logo.width * ratio;
      const drawH = logo.height * ratio;
      try {
        doc.addImage(
          logo.dataUrl,
          logoX + (logoW - drawW) / 2,
          logoY + (logoH - drawH) / 2,
          drawW,
          drawH
        );
      } catch {
        this.drawLogoPlaceholder(doc, logoX, logoY, logoW, logoH);
      }
    } else {
      this.drawLogoPlaceholder(doc, logoX, logoY, logoW, logoH);
    }

    const companyX = logoX + logoW + 7;
    // El bloque de empresa se mantiene a la izquierda del bloque de metadatos
    // (que ocupa hasta 72 mm desde el margen derecho) para que nunca se solapen.
    const companyW = 70;
    let y = logoY + 1;

    doc.setTextColor(...DARK);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(companyName.length > 30 ? 11 : 13);
    const nameLines = fitLines(doc.splitTextToSize(companyName, companyW), 3);
    doc.text(nameLines, companyX, y + 3);
    y += 3 + nameLines.length * 4.6;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(...GRAY);
    const legalLines = fitLines(doc.splitTextToSize(`Razón social: ${legalName}`, companyW), 2);
    doc.text(legalLines, companyX, y);
    y += legalLines.length * 4;
    doc.text(`RNC: ${rnc}`, companyX, y);
    y += 4;
    const addressLines = fitLines(doc.splitTextToSize(`Dirección: ${address}`, companyW), 2);
    doc.text(addressLines, companyX, y);
    y += addressLines.length * 4;

    // Contacto acotado: aunque haya muchos correos, teléfonos o redes,
    // el encabezado nunca crece más de 6 líneas (2 por grupo).
    const contactRows: string[] = [];
    if (phone) contactRows.push(`Tel. / WhatsApp: ${phone}`);
    if (email) contactRows.push(`Correo: ${email}`);
    if (social) contactRows.push(`Web / redes: ${social}`);

    let contactLines = 0;
    const maxContactLines = 6;
    for (const row of contactRows) {
      const available = Math.min(2, maxContactLines - contactLines);
      if (available <= 0) break;
      const wrapped = fitLines(doc.splitTextToSize(row, companyW), available);
      doc.text(wrapped, companyX, y);
      y += wrapped.length * 4;
      contactLines += wrapped.length;
    }

    const metaX = PAGE_WIDTH - MARGIN;
    let metaY = MARGIN + 2;

    doc.setTextColor(...GOLD);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(21);
    doc.text('COTIZACIÓN', metaX, metaY + 5, { align: 'right' });
    metaY += 13;

    const metaRows: Array<[string, string]> = [
      ['N.º', options.number],
      ['Fecha de emisión', formatQuoteDate(options.issuedAt)],
      ['Vigencia', valueOr(options.validity, '[Vigencia]')],
      ['Moneda', this.currencyLabel(options.currency, options.exchangeRate)],
      ['Tipo de cliente', customerTypeLabel]
    ];

    // En consumidor final se omiten las filas vacías para no llenar el PDF de corchetes.
    if (options.customerType !== 'final' || options.reference.trim()) {
      metaRows.push(['Referencia', bracketed(options.reference, 'Referencia del cliente o proyecto')]);
    }
    if (options.customerType !== 'final' || options.seller.trim()) {
      metaRows.push(['Emitido por', valueOr(options.seller, '[Nombre y cargo del vendedor]')]);
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(...DARK);
    for (const [label, value] of metaRows) {
      const lines = doc.splitTextToSize(`${label}: ${clean(value)}`, 72);
      const limited = lines.slice(0, 2);
      doc.setTextColor(...GRAY);
      doc.text(limited, metaX, metaY, { align: 'right' });
      metaY += limited.length * 3.9 + 1.1;
    }

    const headerBottom = Math.max(y, metaY) + 4;
    doc.setDrawColor(...GOLD);
    doc.setLineWidth(0.8);
    doc.line(MARGIN, headerBottom, PAGE_WIDTH - MARGIN, headerBottom);

    // ---------- Datos del cliente ----------
    const isFinalCustomer = options.customerType === 'final';
    const clientTitle = isFinalCustomer ? 'DATOS DEL CONSUMIDOR' : 'DATOS DEL CLIENTE';
    const clientY = headerBottom + 6;
    const clientLeftX = MARGIN + 5;
    const clientRightX = MARGIN + 95;

    let clientH: number;

    if (isFinalCustomer) {
      const entries: Array<[string, string, number]> = [
        ['Nombre', valueOr(options.customer.name, 'Consumidor final'), 1]
      ];

      if (options.customer.document.trim()) {
        entries.push(['RNC / cédula', clean(options.customer.document), 1]);
      }
      if (options.customer.contact.trim()) {
        entries.push(['Contacto', clean(options.customer.contact), 1]);
      }
      if (options.customer.address.trim()) {
        entries.push(['Dirección', clean(options.customer.address), 2]);
      }
      if (options.customer.phone.trim()) {
        entries.push(['Teléfono / WhatsApp', clean(options.customer.phone), 1]);
      }
      if (options.customer.email.trim()) {
        entries.push(['Correo', clean(options.customer.email), 1]);
      }

      const rowGap = (lines: number): number => (lines === 2 ? 9.4 : 6.4);
      clientH = 12 + entries.reduce((height, [, , lines]) => height + rowGap(lines), 0);

      doc.setFillColor(...SOFT_FILL);
      doc.rect(MARGIN, clientY, CONTENT_WIDTH, clientH, 'F');
      doc.setFillColor(...GOLD);
      doc.rect(MARGIN, clientY, 1.8, clientH, 'F');

      doc.setTextColor(...GOLD);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      doc.text(clientTitle, clientLeftX, clientY + 5.6);

      doc.setTextColor(...DARK);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);

      let rowY = clientY + 10.6;
      for (const [label, value, lines] of entries) {
        this.drawField(doc, clientLeftX, rowY, CONTENT_WIDTH - 10, label, value, lines);
        rowY += rowGap(lines);
      }
    } else {
      clientH = 38;

      doc.setFillColor(...SOFT_FILL);
      doc.rect(MARGIN, clientY, CONTENT_WIDTH, clientH, 'F');
      doc.setFillColor(...GOLD);
      doc.rect(MARGIN, clientY, 1.8, clientH, 'F');

      doc.setTextColor(...GOLD);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      doc.text(clientTitle, clientLeftX, clientY + 5.6);

      doc.setTextColor(...DARK);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);

      this.drawField(doc, clientLeftX, clientY + 10.6, 80, 'Nombre / razón social', customerName, 1);
      this.drawField(doc, clientLeftX, clientY + 17.2, 80, 'RNC / cédula', customerDocument, 1);
      this.drawField(doc, clientLeftX, clientY + 23.8, 80, 'Contacto', customerContact, 1);
      this.drawField(doc, clientLeftX, clientY + 30.4, 80, 'Tipo de cliente', customerTypeLabel, 1);

      this.drawField(doc, clientRightX, clientY + 10.6, 82, 'Dirección', customerAddress, 2);
      this.drawField(doc, clientRightX, clientY + 21.2, 82, 'Teléfono', customerPhone, 1);
      this.drawField(doc, clientRightX, clientY + 28.4, 82, 'Correo', customerEmail, 1);
    }

    // ---------- Detalle de productos ----------
    const tableStart = clientY + clientH + 7;

    const body = options.lines.map((line, index) => {
      const computed = totals.lines[index];
      const taxRate = resolveTaxRate(line.product);
      const description = line.product.categoryName
        ? `${clean(line.product.name)}\n${clean(line.product.categoryName)}`
        : clean(line.product.name);

      return [
        clean(line.product.sku || `[SKU ${index + 1}]`),
        description,
        String(line.quantity),
        'UND',
        money(computed.unitPrice),
        `${line.discountPercent || 0}%`,
        taxRate > 0 ? `${Math.round(taxRate * 100)}%` : 'Exento',
        money(computed.total)
      ];
    });

    const tableOptions: UserOptions = {
      startY: tableStart,
      head: [['Código', 'Descripción', 'Cant.', 'Unidad', 'P. unitario', 'Desc.', 'ITBIS', 'Importe']],
      body,
      theme: 'grid',
      margin: { left: MARGIN, right: MARGIN, top: 30 },
      styles: {
        font: 'helvetica',
        fontSize: 7.2,
        cellPadding: { top: 1.8, bottom: 1.8, left: 2, right: 2 },
        textColor: DARK,
        lineColor: SOFT_LINE,
        lineWidth: 0.1,
        valign: 'middle'
      },
      headStyles: {
        fillColor: DARK,
        textColor: WHITE,
        fontStyle: 'bold',
        fontSize: 6.9,
        halign: 'left'
      },
      alternateRowStyles: { fillColor: [250, 248, 243] },
      columnStyles: {
        0: { cellWidth: 20 },
        1: { cellWidth: 61.9 },
        2: { cellWidth: 12, halign: 'right' },
        3: { cellWidth: 15, halign: 'center' },
        4: { cellWidth: 25, halign: 'right' },
        5: { cellWidth: 14, halign: 'right' },
        6: { cellWidth: 14, halign: 'right' },
        7: { cellWidth: 26, halign: 'right' }
      }
    };

    autoTable(doc, tableOptions);

    let cursorY =
      (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? tableStart;
    cursorY += 8;

    const pageBottom = PAGE_HEIGHT - 22;
    const ensure = (space: number): void => {
      if (cursorY + space > pageBottom) {
        doc.addPage();
        cursorY = 30;
      }
    };

    // ---------- Totales ----------
    const totalsX = PAGE_WIDTH - MARGIN - 82;
    const totalsW = 82;
    const rows: Array<[string, string, boolean]> = [
      [
        options.customerType === 'final' ? 'Subtotal (ITBIS incluido)' : 'Subtotal',
        money(totals.subtotal),
        false
      ],
      ['Descuentos', `- ${money(totals.discountTotal)}`, false],
      ['Monto gravado', money(totals.taxableBase), false],
      ['Monto exento', money(totals.exemptBase), false],
      ['ITBIS', money(totals.taxTotal), false],
      ['TOTAL GENERAL', money(totals.total), true]
    ];

    // Los totales y el "total en letras" viajan juntos: se mide el bloque real
    // con la misma fuente con la que se dibuja para que nunca desborde.
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    const totalsHeight = rows.reduce((height, [, , strong]) => height + (strong ? 8 : 4.6), 0);
    const wordsLines = doc.splitTextToSize(
      `Total en letras: ${amountInWords(totals.total, options.currency)}.`,
      CONTENT_WIDTH
    );
    const wordsHeight = wordsLines.length * 3.9 + 2;
    ensure(totalsHeight + wordsHeight + 4);

    let totalsY = cursorY;
    doc.setFontSize(7.8);
    for (const [label, value, strong] of rows) {
      if (strong) {
        doc.setFillColor(...GOLD);
        doc.rect(totalsX, totalsY - 4, totalsW, 7, 'F');
        doc.setTextColor(...DARK);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.2);
        doc.text(label, totalsX + 2, totalsY + 0.8);
        doc.text(value, totalsX + totalsW - 2, totalsY + 0.8, { align: 'right' });
        totalsY += 8;
      } else {
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(...GRAY);
        doc.setFontSize(7.8);
        doc.text(label, totalsX + 2, totalsY);
        doc.setTextColor(...DARK);
        doc.text(value, totalsX + totalsW - 2, totalsY, { align: 'right' });
        totalsY += 4.6;
      }
    }

    cursorY = totalsY + 4;

    // Total en letras
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...DARK);
    doc.text(wordsLines, MARGIN, cursorY);
    cursorY += wordsHeight;

    if (options.customerType === 'final') {
      const includedLines = doc.splitTextToSize(
        'Los precios unitarios y el subtotal mostrados incluyen el ITBIS, conforme a la Ley 358-05 sobre protección al consumidor.',
        CONTENT_WIDTH
      );
      ensure(includedLines.length * 3.7 + 2);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(...GRAY);
      doc.text(includedLines, MARGIN, cursorY);
      cursorY += includedLines.length * 3.7 + 1;
    }

    if (options.currency === 'USD') {
      const rateText =
        options.exchangeRate && options.exchangeRate > 0
          ? `Tasa de cambio utilizada: RD$${options.exchangeRate.toFixed(2)} = US$1.00. La tasa puede variar al momento del pago.`
          : 'Tasa de cambio: [indicar tasa utilizada]. La tasa puede variar al momento del pago.';
      const lines = doc.splitTextToSize(rateText, CONTENT_WIDTH);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(...GRAY);
      doc.text(lines, MARGIN, cursorY);
      cursorY += lines.length * 3.7 + 1;
    }

    // ---------- Bloque de cierre ----------
    const conditionBullets: Array<[string, string]> = [
      ['Forma de pago', valueOr(options.paymentTerms, '[Forma de pago: contado / crédito a X días / anticipo de X%]')],
      ['Tiempo de entrega', valueOr(options.deliveryTime, '[Tiempo de entrega]')],
      ['Lugar de entrega y flete', valueOr(options.deliveryPlace, '[Lugar de entrega y responsable del flete]')],
      ['Garantía', valueOr(options.warranty, '[Garantía conforme a la Ley 358-05]')],
      ['Cambios y devoluciones', valueOr(options.returnPolicy, '[Política de cambios y devoluciones]')],
      ['Disponibilidad', 'Sujeta a confirmación de inventario al momento de aceptar la cotización.']
    ];

    // Los datos bancarios solo se incluyen si aplican (empresa o si se escribieron).
    if (options.customerType !== 'final' || options.bankInfo.trim()) {
      conditionBullets.push([
        'Datos bancarios',
        valueOr(options.bankInfo, '[Banco, tipo de cuenta, número y titular]')
      ]);
    }

    const legalParagraphs = [
      'Esta cotización no constituye un comprobante fiscal. El comprobante fiscal (e-CF/NCF) se emitirá al momento de facturar.',
      'Protección de datos (Ley 172-13): los datos personales del cliente se utilizarán únicamente para la elaboración, seguimiento y ejecución de esta cotización, y no se compartirán con terceros sin su consentimiento.',
      'La aceptación de esta cotización puede realizarse de forma electrónica, conforme a la Ley 126-02 sobre Comercio Electrónico, Documentos y Firmas Digitales.'
    ];

    // Se mide el bloque de cierre real (condiciones + notas + cláusulas + aceptación)
    // en lugar de usar una altura fija: así nunca se parte la firma ni se desborda.
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    let closingBlockHeight = 3 + 5.5;
    for (const [label, value] of conditionBullets) {
      const lines = doc.splitTextToSize(`• ${label}: ${clean(value)}`, CONTENT_WIDTH - 2);
      closingBlockHeight += lines.length * 3.8 + 1.4;
    }
    if (options.notes.trim()) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      closingBlockHeight +=
        doc.splitTextToSize(`Notas: ${clean(options.notes)}`, CONTENT_WIDTH - 2).length * 3.8 + 2;
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    closingBlockHeight += 3 + 5.5;
    for (const paragraph of legalParagraphs) {
      closingBlockHeight +=
        doc.splitTextToSize(paragraph, CONTENT_WIDTH - 2).length * 3.8 + 2;
    }
    closingBlockHeight += 2 + 7 + 4 * 7 + 10;

    const contentTop = 30;
    if (cursorY + closingBlockHeight > pageBottom && closingBlockHeight <= pageBottom - contentTop) {
      doc.addPage();
      cursorY = contentTop;
    }

    // ---------- Condiciones comerciales ----------
    cursorY += 3;
    this.sectionTitle(doc, 'CONDICIONES COMERCIALES', MARGIN, cursorY);
    cursorY += 5.5;

    for (const [label, value] of conditionBullets) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      const lines = doc.splitTextToSize(`• ${label}: ${clean(value)}`, CONTENT_WIDTH - 2);
      ensure(lines.length * 3.8 + 1.2);
      doc.setTextColor(...DARK);
      doc.text(lines, MARGIN + 1, cursorY);
      cursorY += lines.length * 3.8 + 1.4;
    }

    if (options.notes.trim()) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      const lines = doc.splitTextToSize(`Notas: ${clean(options.notes)}`, CONTENT_WIDTH - 2);
      ensure(lines.length * 3.8 + 2);
      doc.setTextColor(...DARK);
      doc.text(lines, MARGIN + 1, cursorY);
      cursorY += lines.length * 3.8 + 2;
    }

    // ---------- Cláusulas legales ----------
    cursorY += 3;
    this.sectionTitle(doc, 'CLÁUSULAS LEGALES', MARGIN, cursorY);
    cursorY += 5.5;

    for (const paragraph of legalParagraphs) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      const lines = doc.splitTextToSize(paragraph, CONTENT_WIDTH - 2);
      ensure(lines.length * 3.8 + 2);
      doc.setTextColor(...GRAY);
      doc.text(lines, MARGIN + 1, cursorY);
      cursorY += lines.length * 3.8 + 2;
    }

    // ---------- Aceptación + QR ----------
    cursorY += 2;
    const lineStartX = MARGIN + 1;
    const lineEndX = MARGIN + 100;
    const fields = ['Nombre', 'Firma', 'Sello', 'Fecha'];
    ensure(7 + fields.length * 7 + 10);
    this.sectionTitle(doc, 'ACEPTACIÓN DEL CLIENTE', MARGIN, cursorY);
    cursorY += 7;

    for (const field of fields) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(...GRAY);
      doc.text(`${field}:`, lineStartX, cursorY);
      doc.setDrawColor(...SOFT_LINE);
      doc.setLineWidth(0.3);
      doc.line(lineStartX + 15, cursorY + 0.6, lineEndX, cursorY + 0.6);
      cursorY += 7;
    }

    doc.setFontSize(6.8);
    doc.setTextColor(...GRAY);
    const acceptanceNote = doc.splitTextToSize(
      'La aceptación puede realizarse de forma electrónica (Ley 126-02).',
      95
    );
    doc.text(acceptanceNote, lineStartX, cursorY + 1);

    if (acceptance.qrDataUrl && acceptance.url) {
      const qrSize = 27;
      const qrX = PAGE_WIDTH - MARGIN - qrSize;
      const qrY = cursorY - 27;
      try {
        doc.addImage(acceptance.qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);
      } catch {
        // Si el QR no se puede dibujar, el enlace de texto sigue disponible.
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(...GOLD);
      const linkText = 'Aceptar cotización por WhatsApp';
      const linkWidth = doc.getTextWidth(linkText);
      const qrCenterX = qrX + qrSize / 2;
      const linkX = Math.min(
        Math.max(qrCenterX - linkWidth / 2, MARGIN),
        PAGE_WIDTH - MARGIN - linkWidth
      );
      doc.textWithLink(linkText, linkX, qrY + qrSize + 4.5, {
        url: acceptance.url
      });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.4);
      doc.setTextColor(...GRAY);
      doc.text(clean(acceptance.label), qrX + qrSize / 2, qrY + qrSize + 8, { align: 'center' });
    }

    // ---------- Pie de página ----------
    const totalPages = doc.getNumberOfPages();
    for (let page = 1; page <= totalPages; page++) {
      doc.setPage(page);
      doc.setDrawColor(...SOFT_LINE);
      doc.setLineWidth(0.3);

      if (page > 1) {
        doc.line(MARGIN, 17, PAGE_WIDTH - MARGIN, 17);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(...DARK);
        doc.text(companyName, MARGIN, 13);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(...GRAY);
        doc.text(`${options.number} · Cotización`, PAGE_WIDTH - MARGIN, 13, { align: 'right' });
      }

      doc.line(MARGIN, PAGE_HEIGHT - 14, PAGE_WIDTH - MARGIN, PAGE_HEIGHT - 14);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.7);
      doc.setTextColor(...GRAY);
      doc.text(
        `${companyName} · ${options.number} · Cotización sin valor de pago`,
        MARGIN,
        PAGE_HEIGHT - 9
      );
      doc.text(`Página ${page} de ${totalPages}`, PAGE_WIDTH - MARGIN, PAGE_HEIGHT - 9, {
        align: 'right'
      });
    }

    const filename = `Cotizacion-${options.number.replace(/[^\w-]+/g, '')}.pdf`;
    doc.save(filename);
    return filename;
  }

  private async buildAcceptance(
    companyName: string,
    options: QuoteOptions,
    phones: string[],
    emails: string[]
  ): Promise<{ url: string | null; qrDataUrl: string | null; label: string }> {
    const message = `Hola, deseo aceptar la cotización ${options.number} de ${companyName}.`;
    const whatsapp = resolveWhatsAppNumber(this.catalog.settings());
    const phoneDigits = phones.map((phone) => phone.replace(/\D/g, '')).find(Boolean) ?? null;
    const emailValue = emails[0] ?? null;

    let url: string | null = null;
    if (whatsapp) {
      url = buildWhatsAppLink(whatsapp, message);
    } else if (phoneDigits) {
      url = buildWhatsAppLink(phoneDigits, message);
    } else if (emailValue) {
      url = `mailto:${emailValue}?subject=${encodeURIComponent(`Aceptación de cotización ${options.number}`)}`;
    }

    if (!url) {
      return { url: null, qrDataUrl: null, label: 'Canal de aceptación pendiente' };
    }

    try {
      const { toDataURL } = await import('qrcode');
      const qrDataUrl = await toDataURL(url, {
        margin: 1,
        width: 256,
        color: { dark: '#1a1a1e', light: '#ffffff' }
      });
      return { url, qrDataUrl, label: whatsapp || phoneDigits ? 'WhatsApp' : 'Correo electrónico' };
    } catch {
      return { url, qrDataUrl: null, label: 'Canal de aceptación' };
    }
  }

  private async loadImage(url: string | null): Promise<LoadedImage | null> {
    if (!url) return null;

    try {
      const response = await fetch(url);
      if (!response.ok) return null;
      const blob = await response.blob();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });

      const dimensions = await new Promise<{ width: number; height: number }>((resolve) => {
        const image = new Image();
        image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
        image.onerror = () => resolve({ width: 0, height: 0 });
        image.src = dataUrl;
      });

      if (!dimensions.width || !dimensions.height) return null;
      return { dataUrl, ...dimensions };
    } catch {
      return null;
    }
  }

  private drawLogoPlaceholder(
    doc: jsPDF,
    x: number,
    y: number,
    width: number,
    height: number
  ): void {
    doc.setDrawColor(...SOFT_LINE);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, width, height, 2, 2, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...GRAY);
    doc.text('LOGO', x + width / 2, y + height / 2 + 1, { align: 'center' });
  }

  private drawField(
    doc: jsPDF,
    x: number,
    y: number,
    width: number,
    label: string,
    value: string,
    maxLines: number
  ): void {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...GRAY);
    doc.text(`${label}:`, x, y);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...DARK);
    const lines = doc.splitTextToSize(clean(value), width).slice(0, maxLines);
    doc.text(lines, x, y + 3.6);
  }

  private sectionTitle(doc: jsPDF, title: string, x: number, y: number): void {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...GOLD);
    doc.text(title, x, y);
    doc.setDrawColor(...GOLD);
    doc.setLineWidth(0.5);
    doc.line(x, y + 1.4, x + 32, y + 1.4);
    doc.setTextColor(...DARK);
  }

  private currencyLabel(currency: QuoteCurrency, exchangeRate: number | null): string {
    if (currency === 'DOP') return 'Peso dominicano (DOP)';
    const rate = exchangeRate && exchangeRate > 0 ? ` · RD$${exchangeRate.toFixed(2)} = US$1.00` : '';
    return `Dólar estadounidense (USD)${rate}`;
  }
}
