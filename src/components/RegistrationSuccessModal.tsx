import React, { useState, useRef, useEffect } from 'react';
import {
  CheckCircle2,
  Copy,
  Check,
  ExternalLink,
  X,
  ShieldCheck,
  FileDown,
  Share2,
  Banknote,
  Info,
  Loader2,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { Participant, TournamentConfig } from '../types/tournament';
import {
  cleanAcademia,
  cleanEfectivoRecibidoPor,
  formatWhatsAppUrl,
  getPaymentMethodLabel,
  resolveSchedule,
} from '../utils/tournamentUtils';
import { copyTextSafely, isPlaceholderPaymentConfig } from '../utils/paymentConfig';
import {
  CONSTANCIA_SEMIAUTO_EXPLANATION,
  buildParticipantConstanciaWhatsAppText,
  downloadPdfBlob,
  generateConstanciaPdfBytes,
  getConstanciaStatusLabel,
  shareOrDownloadConstanciaPdf,
} from '../utils/constanciaUtils';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { ShareButton } from './ShareButton';

interface RegistrationSuccessModalProps {
  participant: Participant;
  config: TournamentConfig;
  onClose: () => void;
}

export const RegistrationSuccessModal: React.FC<RegistrationSuccessModalProps> = ({
  participant,
  config,
  onClose,
}) => {
  const [copiedClabe, setCopiedClabe] = useState(false);
  const [copiedFolio, setCopiedFolio] = useState(false);
  const [busyConstancia, setBusyConstancia] = useState(false);
  const [constanciaNotice, setConstanciaNotice] = useState<{
    text: string;
    whatsappUrl: string | null;
  } | null>(null);

  const dialogRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useFocusTrap(dialogRef, onClose);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!prefersReduced) {
      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#facc15', '#ef4444', '#10b981', '#3b82f6'],
      });
    }
    return () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    };
  }, []);

  const isCash = participant.metodoPago === 'efectivo';
  const cleanParticipantAcademia = cleanAcademia(participant.academia);
  const cleanRecibidoPor = cleanEfectivoRecibidoPor(participant.efectivoRecibidoPor);
  const isPlaceholder = isPlaceholderPaymentConfig(config);
  const schedule = resolveSchedule(config);

  const handleCopyClabe = async () => {
    const ok = await copyTextSafely(config.clabe);
    if (!ok) return;
    setCopiedClabe(true);
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopiedClabe(false), 2500);
  };

  const handleCopyFolio = async () => {
    const ok = await copyTextSafely(participant.folio || '');
    if (!ok) return;
    setCopiedFolio(true);
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopiedFolio(false), 2500);
  };

  const handleDownloadConstancia = async () => {
    if (busyConstancia) return;
    setBusyConstancia(true);
    setConstanciaNotice(null);
    try {
      const { blob, fileName } = await generateConstanciaPdfBytes(participant, config);
      downloadPdfBlob(blob, fileName);
      setConstanciaNotice({
        text: `Constancia descargada como ${fileName}.`,
        whatsappUrl: null,
      });
    } catch {
      setConstanciaNotice({
        text: 'No se pudo generar la constancia PDF en este navegador.',
        whatsappUrl: null,
      });
    } finally {
      setBusyConstancia(false);
    }
  };

  const handleShareConstanciaWhatsApp = async () => {
    if (busyConstancia) return;
    setBusyConstancia(true);
    setConstanciaNotice(null);
    try {
      const message = buildParticipantConstanciaWhatsAppText(participant, config);
      const res = await shareOrDownloadConstanciaPdf(participant, config, {
        targetPhone: participant.whatsapp,
        message,
      });
      if (res.status === 'shared') {
        setConstanciaNotice({
          text: 'Constancia compartida desde tu dispositivo.',
          whatsappUrl: null,
        });
      } else if (res.status === 'fallback') {
        setConstanciaNotice({
          text: `Se descargó ${res.fileName} en tu dispositivo. Toca "Abrir WhatsApp" para enviarte el mensaje a tu propio número y adjunta el PDF descargado.`,
          whatsappUrl: res.whatsappUrl,
        });
      }
    } catch {
      setConstanciaNotice({
        text: 'No se pudo compartir la constancia. Intenta descargar el PDF directamente.',
        whatsappUrl: null,
      });
    } finally {
      setBusyConstancia(false);
    }
  };

  const whatsappMessage = isCash
    ? [
        `Hola! Me acabo de registrar al ${config.titulo || 'Torneo del Pavo 2026'} con pago en efectivo.`,
        `*Folio:* ${participant.folio}`,
        `*Nombre:* ${participant.nombre}`,
        `*Categoría:* ${participant.categoria}`,
        ...(cleanRecibidoPor ? [`*Entregado a:* ${cleanRecibidoPor}`] : []),
        `Quedo pendiente de la confirmación de mi pago de $${config.costo} MXN.`,
      ].join('\n')
    : [
        `Hola! Me acabo de registrar al ${config.titulo || 'Torneo del Pavo 2026'}.`,
        `*Folio:* ${participant.folio}`,
        `*Nombre:* ${participant.nombre}`,
        `*Categoría:* ${participant.categoria}`,
        `Ya subí mi comprobante de pago de $${config.costo} MXN en la plataforma para su validación.`,
      ].join('\n');
  const safeWhatsappHref = formatWhatsAppUrl(config.whatsappContacto, whatsappMessage);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="success-modal-title"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Cerrar resumen de registro"
        onClick={onClose}
        className="fixed inset-0 bg-transparent cursor-default"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="relative z-10 bg-[#0b3320] border-2 border-amber-400 rounded-3xl max-w-xl w-full p-6 sm:p-8 shadow-2xl my-8 text-white max-h-[92vh] overflow-y-auto"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar resumen de registro"
          className="absolute top-4 right-4 text-emerald-400 hover:text-white p-2 rounded-full hover:bg-emerald-800 transition-colors cursor-pointer"
        >
          <X size={22} />
        </button>

        {/* Header Icon */}
        <div className="text-center mb-5">
          <div className="w-16 h-16 rounded-full bg-emerald-500/20 text-amber-400 border-2 border-amber-400/60 mx-auto flex items-center justify-center mb-3">
            <CheckCircle2 size={36} />
          </div>
          <span className="text-xs uppercase font-bold text-amber-400 tracking-wider">
            {isCash
              ? '¡Registro en Efectivo Recibido!'
              : '¡Registro y Comprobante Recibidos!'}
          </span>
          <h3
            id="success-modal-title"
            className="font-festive text-2xl sm:text-3xl text-yellow-300 uppercase"
          >
            ¡BIENVENIDO AL {config.titulo || 'TORNEO DEL PAVO 2026'}!
          </h3>
          <p className="text-emerald-200 text-xs sm:text-sm mt-1">
            {isCash
              ? 'Tu registro quedó pendiente hasta que el organizador confirme tu pago en efectivo.'
              : 'Tu lugar ha sido registrado y tu recibo de pago fue enviado de forma privada al comité para su validación.'}
          </p>
        </div>

        {/* Folio Highlight */}
        <div className="bg-emerald-950/90 rounded-2xl p-4 border border-emerald-700/80 text-center mb-5 space-y-2">
          <span className="text-xs text-emerald-400 font-bold uppercase tracking-wider block">
            Tu Folio de Registro
          </span>
          <div className="flex items-center justify-center gap-3">
            <span className="font-mono text-2xl sm:text-3xl font-black text-amber-300 tracking-widest">
              {participant.folio}
            </span>
            <button
              type="button"
              onClick={() => void handleCopyFolio()}
              aria-label="Copiar folio de registro"
              className="inline-flex items-center gap-1 bg-emerald-900 hover:bg-emerald-800 text-amber-200 px-3 py-1.5 rounded-xl text-xs font-bold border border-emerald-700 cursor-pointer"
            >
              {copiedFolio ? <Check size={14} className="text-emerald-300" /> : <Copy size={14} />}
              <span>{copiedFolio ? 'Copiado' : 'Copiar'}</span>
            </button>
          </div>
          <span className="text-[11px] text-emerald-300 block">
            Guarda este número o descarga tu constancia PDF para cualquier aclaración el día del evento.
          </span>
        </div>

        {/* Cash or Receipt Confirmation */}
        {isCash ? (
          <div
            data-testid="success-cash-notice"
            className="bg-amber-500/15 border border-amber-400/50 rounded-2xl p-3.5 mb-5 flex items-start gap-2.5 text-xs text-amber-100"
          >
            <Banknote size={18} className="text-amber-300 shrink-0 mt-0.5" />
            <div>
              <strong className="text-amber-300 block">
                {getConstanciaStatusLabel(participant)}
              </strong>
              <span>
                Tu registro quedó en espera de confirmación presencial del efectivo por parte del comité organizador
                {cleanRecibidoPor ? ` (entregado a: ${cleanRecibidoPor})` : ''}.
              </span>
            </div>
          </div>
        ) : (
          participant.tieneRecibo && (
            <div className="bg-emerald-500/15 border border-emerald-400/40 rounded-2xl p-3.5 mb-5 flex items-start gap-2.5 text-xs text-emerald-100">
              <ShieldCheck size={18} className="text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <strong className="text-emerald-300 block">Comprobante resguardado con éxito</strong>
                <span>
                  Archivo:{' '}
                  <span className="font-mono text-white">
                    {participant.reciboNombreArchivo || 'recibo.jpg'}
                  </span>
                  . Solo el administrador puede visualizarlo para confirmar tu pago.
                </span>
              </div>
            </div>
          )
        )}

        {/* Summary Card */}
        <div className="bg-[#0e3b26] rounded-2xl p-4 border border-emerald-700/60 text-xs sm:text-sm space-y-2 mb-5">
          <div className="flex justify-between py-1 border-b border-emerald-800/80 gap-2">
            <span className="text-emerald-300">Participante:</span>
            <span className="font-bold text-white text-right">{participant.nombre}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-emerald-800/80 gap-2">
            <span className="text-emerald-300">Categoría:</span>
            <span className="font-bold text-amber-300 text-right">
              {participant.categoria === 'Libre'
                ? 'Libre (Ranqueados y Aficionados)'
                : participant.categoria}
            </span>
          </div>
          {cleanParticipantAcademia && (
            <div className="flex justify-between py-1 border-b border-emerald-800/80 gap-2">
              <span className="text-emerald-300">Academia o club:</span>
              <span className="font-bold text-white text-right">{cleanParticipantAcademia}</span>
            </div>
          )}
          {(participant.esAficionado || participant.esFemenil) && (
            <div className="flex justify-between py-1 border-b border-emerald-800/80 gap-2">
              <span className="text-emerald-300">Distinciones:</span>
              <div className="flex flex-wrap gap-1 justify-end">
                {participant.esAficionado && (
                  <span className="bg-amber-400/20 text-amber-300 text-[10px] font-bold px-2 py-0.5 rounded border border-amber-400/30">
                    Premio Mejor Aficionado
                  </span>
                )}
                {participant.esFemenil && (
                  <span className="bg-pink-500/20 text-pink-300 text-[10px] font-bold px-2 py-0.5 rounded border border-pink-500/30">
                    Premio Mejor Femenil
                  </span>
                )}
              </div>
            </div>
          )}
          <div className="flex justify-between py-1 border-b border-emerald-800/80 gap-2">
            <span className="text-emerald-300">Forma de pago:</span>
            <span className="font-bold text-amber-200">
              {getPaymentMethodLabel(participant.metodoPago)}
            </span>
          </div>
          <div className="flex justify-between py-1 border-b border-emerald-800/80 gap-2">
            <span className="text-emerald-300">WhatsApp:</span>
            <span className="font-mono text-white">{participant.whatsapp}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-emerald-800/80 gap-2">
            <span className="text-emerald-300">Correo:</span>
            <span className="text-white truncate max-w-[240px]">{participant.correo}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-emerald-800/80 gap-2">
            <span className="text-emerald-300">Fecha del evento:</span>
            <span className="text-white text-right font-medium">{config.fecha}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-emerald-800/80 gap-2">
            <span className="text-emerald-300">Horario:</span>
            <span className="text-amber-200 text-right font-semibold">
              {schedule.primaryLine}
              {schedule.secondaryLine && (
                <span className="block text-[11px] text-emerald-200 font-normal">
                  {schedule.secondaryLine}
                </span>
              )}
            </span>
          </div>
          <div className="flex justify-between py-1 font-bold">
            <span className="text-emerald-200">Cuota de recuperación:</span>
            <span className="text-amber-300 font-festive text-base">${config.costo} MXN</span>
          </div>
        </div>

        {/* Constancia PDF (navegador, 0 lecturas Firestore) */}
        <div
          data-testid="success-constancia-box"
          className="bg-emerald-950/90 border border-amber-400/50 rounded-2xl p-4 mb-5 space-y-3"
        >
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              disabled={busyConstancia}
              onClick={() => void handleDownloadConstancia()}
              data-testid="download-constancia-btn"
              className="flex-1 bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-emerald-950 font-black py-2.5 px-3.5 rounded-xl text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow cursor-pointer"
            >
              {busyConstancia ? (
                <Loader2 size={15} className="animate-spin" aria-hidden="true" />
              ) : (
                <FileDown size={15} aria-hidden="true" />
              )}
              <span>Descargar mi constancia (PDF)</span>
            </button>

            <button
              type="button"
              disabled={busyConstancia}
              onClick={() => void handleShareConstanciaWhatsApp()}
              data-testid="share-constancia-whatsapp-btn"
              className="flex-1 bg-emerald-700 hover:bg-emerald-600 disabled:opacity-60 text-white font-bold py-2.5 px-3.5 rounded-xl text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow cursor-pointer"
            >
              <Share2 size={15} aria-hidden="true" />
              <span>Compartir por WhatsApp</span>
            </button>
          </div>

          {constanciaNotice && (
            <div className="bg-emerald-900/80 border border-emerald-700 rounded-xl p-2.5 text-xs text-emerald-100 space-y-2">
              <p>{constanciaNotice.text}</p>
              {constanciaNotice.whatsappUrl && (
                <a
                  href={constanciaNotice.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 bg-amber-400 hover:bg-amber-300 text-emerald-950 font-black px-3 py-1.5 rounded-lg text-xs"
                >
                  <span>Abrir WhatsApp hacia tu número</span>
                  <ExternalLink size={13} aria-hidden="true" />
                </a>
              )}
            </div>
          )}

          <div className="flex items-start gap-2 text-[11px] text-emerald-300 leading-relaxed">
            <Info size={14} className="text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {CONSTANCIA_SEMIAUTO_EXPLANATION} Por privacidad, tu constancia solo se genera en este momento con tus datos capturados y no podrás volver a descargarla después sin pedirla al organizador.
            </span>
          </div>
        </div>

        {/* Bank Reference (oculto en efectivo) */}
        {!isPlaceholder && !isCash && (
          <div className="bg-emerald-950/80 rounded-2xl p-3.5 border border-emerald-700 mb-6 flex items-center justify-between gap-2 text-xs">
            <span className="text-emerald-300">
              Cuenta {config.banco} · {config.titular}
            </span>
            <button
              type="button"
              onClick={() => void handleCopyClabe()}
              className="inline-flex items-center gap-1 text-amber-300 hover:text-white font-bold cursor-pointer"
            >
              {copiedClabe ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
              <span>{copiedClabe ? 'CLABE copiada' : config.clabe}</span>
            </button>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3">
          {safeWhatsappHref && (
            <a
              href={safeWhatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 text-white font-bold py-3 px-4 rounded-xl text-xs sm:text-sm shadow-lg text-center flex items-center justify-center gap-2 transition-all whitespace-nowrap"
            >
              <span>Avisar por WhatsApp</span>
              <ExternalLink size={15} />
            </a>
          )}

          <ShareButton
            config={config}
            variant="modal"
            label="Compartir Torneo"
            text={`¡Ya me inscribí al ${config.titulo || 'Torneo del Pavo 2026'} del ${config.club || 'Club de Ajedrez Don Gonzalo'}! Nos vemos el ${config.fecha} (${schedule.singleLine}) en ${config.lugar}. ¡Anímate a participar!`}
          />

          <button
            type="button"
            onClick={onClose}
            className="bg-emerald-900/80 hover:bg-emerald-800 text-emerald-200 font-bold py-3 px-4 rounded-xl text-xs sm:text-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            Cerrar resumen
          </button>
        </div>
      </div>
    </div>
  );
};
