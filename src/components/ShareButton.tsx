import React, { useState, useRef, useEffect, useId, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Share2, Check, Copy, X, ExternalLink, RotateCcw } from 'lucide-react';
import { TournamentConfig } from '../types/tournament';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { copyTextSafely, copyTextSync } from '../utils/paymentConfig';
import {
  buildSocialShareLinks,
  buildTournamentSharePayload,
  executeNativeShare,
  formatClipboardShareText,
} from '../utils/shareUtils';

export interface ShareButtonProps {
  config: TournamentConfig;
  title?: string;
  text?: string;
  url?: string;
  label?: string;
  variant?: 'hero' | 'footer' | 'modal';
  className?: string;
}

const VARIANT_CLASSES: Record<NonNullable<ShareButtonProps['variant']>, string> = {
  hero: 'bg-emerald-900/80 hover:bg-emerald-800 text-amber-200 hover:text-amber-100 font-bold py-4 px-5 rounded-2xl text-base border border-amber-400/50 hover:border-amber-300 shadow-lg text-center inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[44px]',
  footer:
    'inline-flex items-center justify-center gap-2 w-full bg-emerald-900/90 hover:bg-emerald-800 text-amber-300 font-bold py-3 px-5 rounded-2xl text-sm border border-amber-400/40 shadow transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[44px]',
  modal:
    'inline-flex items-center justify-center gap-2 bg-amber-400/15 hover:bg-amber-400/25 text-amber-200 font-bold py-3 px-4 rounded-xl text-xs sm:text-sm border border-amber-400/50 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[44px]',
};

export const ShareButton: React.FC<ShareButtonProps> = ({
  config,
  title,
  text,
  url,
  label = 'Compartir',
  variant = 'hero',
  className,
}) => {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isSharing, setIsSharing] = useState(false);
  const [showFallbackDialog, setShowFallbackDialog] = useState(false);
  const [fallbackReason, setFallbackReason] = useState<'unsupported' | 'blocked'>('unsupported');
  const [copiedPayload, setCopiedPayload] = useState(false);
  const [instagramNotice, setInstagramNotice] = useState<'copied' | 'fallback' | null>(null);

  const defaultPayload = useMemo(() => {
    const windowOrigin = typeof window !== 'undefined' ? window.location.origin : undefined;
    const envSiteUrl = import.meta.env.VITE_SITE_URL;
    return buildTournamentSharePayload(config, {
      title,
      text,
      url,
      envSiteUrl,
      windowOrigin,
    });
  }, [config, title, text, url]);

  const [customMessageDraft, setCustomMessageDraft] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dialogTitleId = useId();
  const urlInputId = useId();
  const messageInputId = useId();

  const handleCloseDialog = useCallback(() => {
    setShowFallbackDialog(false);
  }, []);

  useFocusTrap(dialogRef, handleCloseDialog, showFallbackDialog);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current !== null) clearTimeout(statusTimerRef.current);
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const showTransientStatus = (msg: string) => {
    setStatusMessage(msg);
    if (statusTimerRef.current !== null) clearTimeout(statusTimerRef.current);
    statusTimerRef.current = setTimeout(() => setStatusMessage(null), 3200);
  };

  const customMessage = customMessageDraft ?? defaultPayload.text;

  const livePayload = useMemo(
    () => ({
      title: defaultPayload.title,
      text: customMessage.trim() || defaultPayload.text,
      url: defaultPayload.url,
    }),
    [defaultPayload, customMessage]
  );

  const socialLinks = useMemo(() => buildSocialShareLinks(livePayload), [livePayload]);

  const handleShareClick = async () => {
    if (isSharing) return;
    setIsSharing(true);

    try {
      const outcome = await executeNativeShare(defaultPayload);
      if (outcome.status === 'shared') {
        showTransientStatus('¡Torneo compartido!');
        return;
      }
      if (outcome.status === 'aborted') {
        return;
      }
      setFallbackReason(outcome.status === 'error' ? 'blocked' : 'unsupported');
      setCustomMessageDraft(null);
      setCopiedPayload(false);
      setInstagramNotice(null);
      setShowFallbackDialog(true);
    } finally {
      setIsSharing(false);
    }
  };

  const handleCopyAll = async () => {
    setInstagramNotice(null);
    const ok = await copyTextSafely(formatClipboardShareText(livePayload));
    if (!ok) {
      showTransientStatus('No se pudo copiar automáticamente; selecciona el enlace.');
      return;
    }
    setCopiedPayload(true);
    showTransientStatus('¡Mensaje y enlace copiados!');
    if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedPayload(false), 2600);
  };

  const handleInstagramShare = () => {
    setCopiedPayload(false);
    const clipboardText = formatClipboardShareText(livePayload);
    const syncCopied = copyTextSync(clipboardText);
    setInstagramNotice(syncCopied ? 'copied' : 'fallback');
    if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setInstagramNotice(null), 5000);

    if (!syncCopied && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard
        .writeText(clipboardText)
        .then(() => {
          setInstagramNotice('copied');
        })
        .catch(() => {
          // Mantiene el aviso fallback ya mostrado de forma síncrona
        });
    }
  };

  const isMessageCustomized =
    customMessageDraft !== null && customMessageDraft.trim() !== defaultPayload.text.trim();

  return (
    <>
      <div
        className={
          variant === 'footer'
            ? 'w-full space-y-1.5'
            : variant === 'hero'
              ? 'w-full sm:w-auto inline-flex flex-col items-stretch sm:items-start'
              : 'inline-flex flex-col items-center sm:items-start'
        }
      >
        <button
          type="button"
          onClick={() => void handleShareClick()}
          disabled={isSharing}
          aria-haspopup="dialog"
          aria-expanded={showFallbackDialog}
          aria-label={`Compartir ${defaultPayload.title} en redes sociales`}
          data-testid={`share-button-${variant}`}
          className={`${VARIANT_CLASSES[variant]} ${variant === 'hero' ? 'w-full sm:w-auto' : ''} ${className || ''}`.trim()}
        >
          {statusMessage === '¡Torneo compartido!' ? (
            <Check size={18} className="text-emerald-300 shrink-0" aria-hidden="true" />
          ) : (
            <Share2 size={18} className="text-amber-300 shrink-0" aria-hidden="true" />
          )}
          <span>{statusMessage === '¡Torneo compartido!' ? '¡Compartido!' : label}</span>
        </button>

        {statusMessage && !showFallbackDialog && (
          <span
            role="status"
            aria-live="polite"
            className={
              statusMessage === '¡Torneo compartido!'
                ? 'sr-only'
                : 'text-[11px] font-semibold text-emerald-300 mt-1'
            }
          >
            {statusMessage}
          </span>
        )}
      </div>

      {showFallbackDialog &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-labelledby={dialogTitleId}
            data-testid="share-fallback-dialog"
          >
            <button
              type="button"
              tabIndex={-1}
              aria-label="Cerrar ventana para compartir"
              onClick={() => setShowFallbackDialog(false)}
              className="fixed inset-0 bg-transparent cursor-default"
            />
            <div
              ref={dialogRef}
              tabIndex={-1}
              className="relative z-10 w-full max-w-lg bg-[#0b3320] border-2 border-amber-400/80 rounded-2xl p-6 shadow-2xl text-slate-100 space-y-4 my-auto"
            >
              <div className="flex items-start justify-between gap-3 border-b border-emerald-800/80 pb-3">
                <div>
                  <h3
                    id={dialogTitleId}
                    className="font-festive text-xl sm:text-2xl text-yellow-300 leading-tight"
                  >
                    Compartir Torneo
                  </h3>
                  <p className="text-xs text-emerald-200/90 mt-1">
                    {fallbackReason === 'blocked'
                      ? 'El menú nativo del dispositivo no estuvo disponible en este contexto; comparte directamente desde aquí:'
                      : 'Personaliza el mensaje y comparte la convocatoria oficial en tus redes sociales:'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowFallbackDialog(false)}
                  aria-label="Cerrar ventana para compartir"
                  className="p-2 rounded-full text-emerald-300 hover:text-white hover:bg-emerald-800 transition-colors cursor-pointer shrink-0"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor={urlInputId}
                  className="block text-xs font-bold uppercase tracking-wider text-amber-300"
                >
                  Enlace oficial del torneo
                </label>
                <input
                  id={urlInputId}
                  type="url"
                  readOnly
                  value={livePayload.url}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full bg-emerald-950/90 border border-emerald-700/80 rounded-xl px-3 py-2 text-xs font-mono text-emerald-100 select-all"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={messageInputId}
                    className="block text-xs font-bold uppercase tracking-wider text-amber-300"
                  >
                    Mensaje personalizado
                  </label>
                  {isMessageCustomized && (
                    <button
                      type="button"
                      onClick={() => setCustomMessageDraft(null)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300 hover:text-amber-300 cursor-pointer"
                    >
                      <RotateCcw size={12} aria-hidden="true" />
                      <span>Restablecer</span>
                    </button>
                  )}
                </div>
                <textarea
                  id={messageInputId}
                  rows={5}
                  value={customMessage}
                  onChange={(e) => setCustomMessageDraft(e.target.value)}
                  maxLength={400}
                  className="w-full bg-emerald-950/90 border border-emerald-700/80 focus:border-amber-400 rounded-xl px-3 py-2.5 text-xs sm:text-sm text-white leading-relaxed resize-y"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <a
                  href={socialLinks.whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 bg-[#1a8a43] hover:bg-[#157437] text-white font-bold py-2.5 px-3 rounded-xl text-xs sm:text-sm border border-emerald-400/40 transition-colors whitespace-nowrap min-h-[44px]"
                >
                  <span>WhatsApp</span>
                  <ExternalLink size={14} aria-hidden="true" />
                </a>

                <a
                  href={socialLinks.facebook}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 bg-[#1877f2] hover:bg-[#1465d0] text-white font-bold py-2.5 px-3 rounded-xl text-xs sm:text-sm transition-colors whitespace-nowrap min-h-[44px]"
                >
                  <span>Facebook</span>
                  <ExternalLink size={14} aria-hidden="true" />
                </a>

                <a
                  href={socialLinks.instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleInstagramShare}
                  aria-label="Copiar invitación y abrir Instagram"
                  className="inline-flex items-center justify-center gap-1.5 bg-gradient-to-r from-[#7e22ce] via-[#be185d] to-[#c2410c] hover:brightness-110 text-white font-bold py-2.5 px-3 rounded-xl text-xs sm:text-sm border border-white/15 transition-all whitespace-nowrap min-h-[44px]"
                >
                  <span>Instagram</span>
                  <ExternalLink size={14} aria-hidden="true" />
                </a>

                <a
                  href={socialLinks.x}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white font-bold py-2.5 px-3 rounded-xl text-xs sm:text-sm border border-slate-700 transition-colors whitespace-nowrap min-h-[44px]"
                >
                  <span>X</span>
                  <ExternalLink size={14} aria-hidden="true" />
                </a>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-2 border-t border-emerald-800/80">
                <button
                  type="button"
                  onClick={() => void handleCopyAll()}
                  className="flex-1 inline-flex items-center justify-center gap-2 bg-amber-400 hover:bg-amber-300 text-emerald-950 font-black py-2.5 px-4 rounded-xl text-xs sm:text-sm shadow transition-colors cursor-pointer whitespace-nowrap min-h-[44px]"
                >
                  {copiedPayload ? (
                    <Check size={16} aria-hidden="true" />
                  ) : (
                    <Copy size={16} aria-hidden="true" />
                  )}
                  <span>{copiedPayload ? '¡Copiado!' : 'Copiar mensaje y enlace'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleCloseDialog}
                  className="inline-flex items-center justify-center bg-emerald-950/90 hover:bg-emerald-900 text-emerald-200 font-bold py-2.5 px-4 rounded-xl text-xs sm:text-sm border border-emerald-700/80 transition-colors cursor-pointer whitespace-nowrap min-h-[44px]"
                >
                  Cerrar
                </button>
              </div>

              {(copiedPayload || instagramNotice) && (
                <p role="status" aria-live="polite" className="text-xs font-semibold text-emerald-300 text-center">
                  {instagramNotice === 'copied'
                    ? '¡Mensaje y enlace copiados! Pégalos en tu historia, mensaje o publicación de Instagram.'
                    : instagramNotice === 'fallback'
                      ? 'Se abrió Instagram. Si no se copió automáticamente, usa «Copiar mensaje y enlace».'
                      : '¡Mensaje y enlace copiados al portapapeles!'}
                </p>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
