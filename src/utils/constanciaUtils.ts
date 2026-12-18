import { Participant, TournamentConfig, normalizeCategory } from '../types/tournament';
import {
  cleanAcademia,
  formatWhatsAppUrl,
  getPaymentMethodLabel,
  resolveSchedule,
} from './tournamentUtils';
import { evaluatePaymentConfig } from './paymentConfig';

export const CONSTANCIA_SEMIAUTO_EXPLANATION =
  'Aclaración técnica: Una página web gratuita no puede enviar mensajes de WhatsApp por sí sola (eso requiere la API oficial de WhatsApp Business y un servidor). Esta constancia se genera en tu navegador y puedes compartirla con un toque hacia WhatsApp.';

export function getConstanciaStatusLabel(
  participant: Pick<Participant, 'estatusPago' | 'metodoPago'>
): string {
  if (participant.estatusPago === 'pagado') {
    return 'Pago confirmado';
  }
  if (participant.metodoPago === 'efectivo') {
    return 'Pago en efectivo pendiente de confirmar';
  }
  return 'Pago en revisión (transferencia)';
}

export function sanitizeConstanciaFilename(folio: string | undefined | null): string {
  const raw = String(folio || '').trim().toUpperCase();
  const safe = raw.replace(/[^A-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
  return `constancia-${safe || 'SIN-FOLIO'}.pdf`;
}

/**
 * Convierte cualquier texto de usuario a caracteres seguros para Helvetica WinAnsi en jsPDF
 * sin perder acentos ni ñ en español, y evita que símbolos extraños rompan el documento.
 */
export function normalizePdfSafeText(value: string | undefined | null): string {
  const str = String(value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/→/g, '->')
    .replace(/[—–]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[•·]/g, '·')
    .trim();

  let out = '';
  for (const ch of str) {
    const code = ch.codePointAt(0) ?? 0;
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff)) {
      out += ch;
      continue;
    }
    // Intentar quitar diacríticos fuera de Latin-1 (ej. letras compuestas raras)
    const stripped = ch.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
    const safeAscii = stripped.replace(/[^\x20-\x7e]/g, '');
    if (safeAscii) {
      out += safeAscii;
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

export function buildParticipantConstanciaWhatsAppText(
  participant: Pick<Participant, 'folio' | 'nombre' | 'categoria' | 'estatusPago' | 'metodoPago'>,
  config: Pick<TournamentConfig, 'titulo' | 'fecha' | 'hora' | 'horaEntrada' | 'lugar'>
): string {
  const estado = getConstanciaStatusLabel(participant);
  const schedule = resolveSchedule(config);
  return [
    `Constancia de registro — ${config.titulo || 'Torneo del Pavo 2026'}`,
    `Folio: ${participant.folio}`,
    `Participante: ${participant.nombre}`,
    `Categoría: ${normalizeCategory(participant.categoria)}`,
    `Estado: ${estado}`,
    `Cita: ${config.fecha} · ${schedule.singleLine} · ${config.lugar}`,
  ].join('\n');
}

export function buildAdminConstanciaWhatsAppText(
  participant: Pick<Participant, 'folio' | 'nombre' | 'categoria' | 'estatusPago' | 'metodoPago'>,
  config: Pick<TournamentConfig, 'titulo' | 'club' | 'fecha' | 'hora' | 'horaEntrada' | 'lugar'>
): string {
  const estado = getConstanciaStatusLabel(participant);
  const schedule = resolveSchedule(config);
  return [
    `¡Hola ${participant.nombre}!`,
    `Aquí tienes los datos de tu constancia de registro para ${config.titulo || 'Torneo del Pavo 2026'} (${config.club || 'Club de Ajedrez Don Gonzalo'}):`,
    `• Folio: ${participant.folio}`,
    `• Categoría: ${normalizeCategory(participant.categoria)}`,
    `• Estado actual: ${estado}`,
    `• Fecha y hora: ${config.fecha} · ${schedule.singleLine}`,
    `• Lugar: ${config.lugar}`,
    'Si ya descargamos el PDF de tu constancia, te lo adjunto enseguida.',
  ].join('\n');
}

type JsPdfInstance = InstanceType<(typeof import('jspdf'))['default']>;

function formatRegistrationDate(iso: string | undefined): string {
  if (!iso) return 'No registrada';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return normalizePdfSafeText(iso);
  return normalizePdfSafeText(
    new Date(parsed).toLocaleString('es-MX', {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
  );
}

function drawConstanciaPage(
  doc: JsPdfInstance,
  participant: Participant,
  config: TournamentConfig
): void {
  const pageWidth = 210; // A4 portrait mm
  const pageHeight = 297;
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;

  // Fondo sutil exterior y marco elegante verde/dorado (solo formas + texto, 0 HTML)
  doc.setFillColor(248, 250, 252);
  doc.rect(0, 0, pageWidth, pageHeight, 'F');

  doc.setDrawColor(6, 78, 59);
  doc.setLineWidth(1.2);
  doc.rect(10, 10, pageWidth - 20, pageHeight - 20);
  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(0.4);
  doc.rect(12.5, 12.5, pageWidth - 25, pageHeight - 25);

  // Encabezado del club y torneo
  doc.setFillColor(6, 78, 59);
  doc.roundedRect(margin, 18, contentWidth, 38, 3, 3, 'F');
  doc.setFillColor(250, 204, 21);
  doc.rect(margin, 54, contentWidth, 2, 'F');

  doc.setTextColor(253, 224, 71);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(
    normalizePdfSafeText((config.club || 'Club de Ajedrez Don Gonzalo').toUpperCase()),
    pageWidth / 2,
    27,
    { align: 'center' }
  );

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(
    normalizePdfSafeText(config.titulo || 'Torneo del Pavo 2026'),
    pageWidth / 2,
    36,
    { align: 'center' }
  );

  doc.setTextColor(209, 250, 229);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const schedule = resolveSchedule(config);
  const eventMetaLine = normalizePdfSafeText(
    `${config.fecha || ''} · ${schedule.singleLine}`
  );
  doc.text(eventMetaLine, pageWidth / 2, 43.5, { align: 'center' });

  const placeLines = doc.splitTextToSize(
    normalizePdfSafeText(config.lugar || 'Corredor Constitución, Durango, Dgo.'),
    contentWidth - 12
  );
  doc.setFontSize(8.8);
  doc.text(placeLines[0] || '', pageWidth / 2, 49.5, { align: 'center' });

  // Título de documento
  doc.setTextColor(6, 78, 59);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('CONSTANCIA DE REGISTRO', pageWidth / 2, 70, { align: 'center' });

  // Recuadro de folio
  doc.setFillColor(254, 249, 195);
  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(0.6);
  doc.roundedRect(margin + 28, 76, contentWidth - 56, 18, 3, 3, 'FD');

  doc.setTextColor(120, 53, 15);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('FOLIO DE INSCRIPCIÓN', pageWidth / 2, 82.5, { align: 'center' });

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(15);
  doc.text(normalizePdfSafeText(participant.folio || 'SIN-FOLIO'), pageWidth / 2, 90.5, {
    align: 'center',
  });

  // Tarjeta de datos del participante
  const cardTop = 102;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.roundedRect(margin, cardTop, contentWidth, 108, 3, 3, 'FD');

  const academiaClean = cleanAcademia(participant.academia);
  const distinctions: string[] = [];
  if (participant.esAficionado) distinctions.push('Mejor Aficionado');
  if (participant.esFemenil) distinctions.push('Mejor Femenil');
  const categoryText = distinctions.length
    ? `${normalizeCategory(participant.categoria)} (${distinctions.join(', ')})`
    : normalizeCategory(participant.categoria);

  const rows: Array<{ label: string; value: string }> = [
    { label: 'Nombre completo:', value: normalizePdfSafeText(participant.nombre) || '-' },
    { label: 'Categoría:', value: normalizePdfSafeText(categoryText) },
    { label: 'Fecha y hora de registro:', value: formatRegistrationDate(participant.fechaRegistro) },
    { label: 'Forma de pago:', value: getPaymentMethodLabel(participant.metodoPago) },
  ];

  if (academiaClean) {
    rows.push({ label: 'Academia o club:', value: normalizePdfSafeText(academiaClean) });
  }

  let y = cardTop + 13;
  for (const row of rows) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text(row.label, margin + 8, y);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    const wrapped = doc.splitTextToSize(row.value || '-', contentWidth - 16);
    doc.text(wrapped.slice(0, 2), margin + 8, y + 5.5);
    y += wrapped.length > 1 ? 20 : 16;

    doc.setDrawColor(241, 245, 249);
    doc.setLineWidth(0.3);
    doc.line(margin + 8, y - 4, pageWidth - margin - 8, y - 4);
  }

  // Caja de estado del pago
  const statusLabel = getConstanciaStatusLabel(participant);
  const isPaid = participant.estatusPago === 'pagado';
  const statusBoxTop = 218;

  if (isPaid) {
    doc.setFillColor(220, 252, 231);
    doc.setDrawColor(22, 163, 74);
  } else {
    doc.setFillColor(254, 243, 199);
    doc.setDrawColor(217, 119, 6);
  }
  doc.setLineWidth(0.7);
  doc.roundedRect(margin, statusBoxTop, contentWidth, 24, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('ESTADO DEL PAGO', pageWidth / 2, statusBoxTop + 8, { align: 'center' });

  doc.setFontSize(12.5);
  if (isPaid) {
    doc.setTextColor(21, 128, 61);
  } else {
    doc.setTextColor(180, 83, 9);
  }
  doc.text(normalizePdfSafeText(statusLabel), pageWidth / 2, statusBoxTop + 17, {
    align: 'center',
  });

  // Pie de página obligatorio
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(margin, 252, pageWidth - margin, 252);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  const disclaimer =
    'Este documento acredita tu registro. El pago se considera confirmado solo cuando el estado lo indica.';
  const disclaimerLines = doc.splitTextToSize(disclaimer, contentWidth);
  doc.text(disclaimerLines, pageWidth / 2, 260, { align: 'center' });

  const hasContactWa = !evaluatePaymentConfig(config).isPlaceholderWhatsapp;
  if (hasContactWa) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(6, 78, 59);
    doc.text(
      normalizePdfSafeText(`WhatsApp de contacto del torneo: ${config.whatsappContacto}`),
      pageWidth / 2,
      273,
      { align: 'center' }
    );
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    normalizePdfSafeText(
      `Documento generado localmente en navegador · ${config.club || 'Club de Ajedrez Don Gonzalo'}`
    ),
    pageWidth / 2,
    281,
    { align: 'center' }
  );
}

export async function generateConstanciaPdfBytes(
  participant: Participant,
  config: TournamentConfig
): Promise<{ bytes: Uint8Array; blob: Blob; fileName: string; pageCount: number }> {
  const { default: jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  drawConstanciaPage(doc, participant, config);

  const arrayBuffer = doc.output('arraybuffer');
  const bytes = new Uint8Array(arrayBuffer);
  const blob = new Blob([bytes], { type: 'application/pdf' });
  return {
    bytes,
    blob,
    fileName: sanitizeConstanciaFilename(participant.folio),
    pageCount: doc.getNumberOfPages(),
  };
}

export async function generateBatchConstanciasPdfBytes(
  participants: Participant[],
  config: TournamentConfig,
  onProgress?: (processed: number, total: number) => void
): Promise<{ bytes: Uint8Array; blob: Blob; fileName: string; pageCount: number }> {
  if (participants.length === 0) {
    throw new Error('Selecciona al menos un participante para generar constancias.');
  }
  const { default: jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const total = participants.length;
  const CHUNK_SIZE = 5;

  for (let i = 0; i < total; i++) {
    if (i > 0) {
      doc.addPage('a4', 'portrait');
    }
    drawConstanciaPage(doc, participants[i], config);

    if ((i + 1) % CHUNK_SIZE === 0 || i === total - 1) {
      onProgress?.(i + 1, total);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  const arrayBuffer = doc.output('arraybuffer');
  const bytes = new Uint8Array(arrayBuffer);
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const dateSlug = new Date().toISOString().slice(0, 10);
  return {
    bytes,
    blob,
    fileName: `constancias-lote-${dateSlug}.pdf`,
    pageCount: doc.getNumberOfPages(),
  };
}

export function downloadPdfBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function shareOrDownloadConstanciaPdf(
  participant: Participant,
  config: TournamentConfig,
  options: { targetPhone: string; message: string }
): Promise<{
  status: 'shared' | 'aborted' | 'fallback';
  fileName: string;
  whatsappUrl: string | null;
}> {
  const { blob, fileName } = await generateConstanciaPdfBytes(participant, config);
  const whatsappUrl = formatWhatsAppUrl(options.targetPhone, options.message);

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof File !== 'undefined'
  ) {
    try {
      const pdfFile = new File([blob], fileName, { type: 'application/pdf' });
      const canShareFile =
        typeof navigator.canShare === 'function' && navigator.canShare({ files: [pdfFile] });
      if (canShareFile) {
        await navigator.share({
          files: [pdfFile],
          title: `Constancia ${participant.folio} — ${config.titulo || 'Torneo del Pavo 2026'}`,
          text: options.message,
        });
        return { status: 'shared', fileName, whatsappUrl };
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { status: 'aborted', fileName, whatsappUrl };
      }
      // Continúa al flujo de descarga + enlace wa.me si navigator.share no pudo compartir el archivo
    }
  }

  downloadPdfBlob(blob, fileName);
  return { status: 'fallback', fileName, whatsappUrl };
}
