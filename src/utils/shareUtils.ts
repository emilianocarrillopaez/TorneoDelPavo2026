import { TournamentConfig } from '../types/tournament';
import {
  computePrizesTotals,
  formatCurrencyMXN,
  formatPrizeSlot,
  resolvePrizes,
  resolveSchedule,
  safeHttpUrl,
} from './tournamentUtils';

export const DEFAULT_PUBLIC_SHARE_URL = 'https://torneodelpavo2026.clubdongonzalo.workers.dev/';

export interface TournamentSharePayload {
  title: string;
  text: string;
  url: string;
}

export interface SharePayloadOverrides {
  title?: string;
  text?: string;
  url?: string;
  envSiteUrl?: string;
  windowOrigin?: string;
  fallbackUrl?: string;
}

export interface ShareNavigatorLike {
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data?: ShareData) => boolean;
}

export type NativeShareOutcome =
  | { status: 'shared' }
  | { status: 'aborted' }
  | { status: 'unsupported' }
  | { status: 'error'; errorName?: string };

export interface SocialShareLinks {
  whatsapp: string;
  facebook: string;
  x: string;
  instagram: string;
}

function normalizeOriginToRootUrl(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('PEGA_AQUI') || trimmed.includes('%VITE_SITE_URL%')) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    const isLocalHost =
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '[::1]';
    if (parsed.protocol === 'https:') {
      return `${parsed.origin}/`;
    }
    if (parsed.protocol === 'http:' && isLocalHost) {
      return `${parsed.origin}/`;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Resuelve la URL pública canónica para compartir el torneo (prioriza URL de producción configurada).
 */
export function resolvePublicShareUrl(options: {
  customUrl?: string;
  envSiteUrl?: string;
  windowOrigin?: string;
  fallbackUrl?: string;
} = {}): string {
  const customSafe = safeHttpUrl(options.customUrl);
  if (customSafe) {
    return customSafe;
  }

  const customLocal = normalizeOriginToRootUrl(options.customUrl);
  if (customLocal && options.customUrl?.trim().startsWith('http://')) {
    return customLocal;
  }

  const envUrl = normalizeOriginToRootUrl(options.envSiteUrl);
  if (envUrl) {
    return envUrl;
  }

  const originUrl = normalizeOriginToRootUrl(options.windowOrigin);
  if (originUrl) {
    return originUrl;
  }

  return normalizeOriginToRootUrl(options.fallbackUrl) || DEFAULT_PUBLIC_SHARE_URL;
}

/**
 * Construye el mensaje personalizado predeterminado para invitar al torneo.
 */
export function buildDefaultShareMessage(
  config: Pick<
    TournamentConfig,
    | 'titulo'
    | 'club'
    | 'fecha'
    | 'hora'
    | 'horaEntrada'
    | 'fechaIso'
    | 'lugar'
    | 'costo'
    | 'bolsaPremios'
    | 'primerLugarEfectivo'
    | 'premios'
  >
): string {
  const title = (config.titulo || 'Torneo del Pavo 2026').trim().replace(/\.+$/, '');
  const club = (config.club || 'Club de Ajedrez Don Gonzalo').trim().replace(/\.+$/, '');
  const fecha = (config.fecha || 'Sábado 19 de diciembre de 2026').trim().replace(/\.+$/, '');
  const schedule = resolveSchedule(config);
  const lugar = (config.lugar || 'Corredor Constitución, Durango').trim().replace(/\.+$/, '');
  const premios = resolvePrizes(config);
  const totals = computePrizesTotals(premios);
  const libreFirst = formatPrizeSlot(premios.libre.primero);
  const bolsa =
    totals.total !== null
      ? `Total en premios: ${formatCurrencyMXN(totals.total)}`
      : (config.bolsaPremios || '').trim().replace(/\.+$/, '');
  const primerLugar = libreFirst
    ? `${libreFirst} al 1.er lugar de la categoría Libre`
    : (config.primerLugarEfectivo || '').trim().replace(/\.+$/, '');
  const prizePart = [bolsa, primerLugar ? `(${primerLugar})` : ''].filter(Boolean).join(' ');
  const costo = Number(config.costo) > 0 ? Number(config.costo) : 200;

  return [
    `¡Te invito al ${title} organizado por ${club}!`,
    `${fecha} · ${schedule.singleLine} en ${lugar}.`,
    prizePart ? `${prizePart}.` : '',
    `Inscripción: $${costo} MXN. ¡Aparta tu lugar!`,
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * Construye la carga útil lista para `navigator.share` o enlaces de redes sociales.
 */
export function buildTournamentSharePayload(
  config: Pick<
    TournamentConfig,
    | 'titulo'
    | 'club'
    | 'fecha'
    | 'hora'
    | 'horaEntrada'
    | 'fechaIso'
    | 'lugar'
    | 'costo'
    | 'bolsaPremios'
    | 'primerLugarEfectivo'
    | 'premios'
  >,
  overrides: SharePayloadOverrides = {}
): TournamentSharePayload {
  const club = (config.club || 'Club de Ajedrez Don Gonzalo').trim();
  const baseTitle = (config.titulo || 'Torneo del Pavo 2026').trim();
  const title = overrides.title?.trim() || `${baseTitle} · ${club}`;
  const text = overrides.text?.trim() || buildDefaultShareMessage(config);
  const url = resolvePublicShareUrl({
    customUrl: overrides.url,
    envSiteUrl: overrides.envSiteUrl,
    windowOrigin: overrides.windowOrigin,
    fallbackUrl: overrides.fallbackUrl,
  });

  return { title, text, url };
}

/**
 * Verifica de forma segura si el navegador soporta `navigator.share` para la carga útil indicada.
 */
export function canUseNativeShare(
  nav?: ShareNavigatorLike | null,
  payload?: TournamentSharePayload
): boolean {
  if (!nav || typeof nav.share !== 'function') {
    return false;
  }
  if (typeof nav.canShare === 'function' && payload) {
    try {
      return Boolean(nav.canShare(payload));
    } catch {
      return false;
    }
  }
  return true;
}

/**
 * Invoca la API nativa `navigator.share` manejando cancelaciones (`AbortError`) y errores sin propagar excepciones.
 */
export async function executeNativeShare(
  payload: TournamentSharePayload,
  nav?: ShareNavigatorLike | null
): Promise<NativeShareOutcome> {
  const targetNav =
    nav === undefined
      ? typeof navigator !== 'undefined'
        ? (navigator as ShareNavigatorLike)
        : null
      : nav;

  if (!canUseNativeShare(targetNav, payload)) {
    return { status: 'unsupported' };
  }

  try {
    await targetNav!.share!({
      title: payload.title,
      text: payload.text,
      url: payload.url,
    });
    return { status: 'shared' };
  } catch (error) {
    const errorName =
      error && typeof error === 'object' && 'name' in error
        ? String((error as { name?: unknown }).name || '')
        : '';

    if (errorName === 'AbortError') {
      return { status: 'aborted' };
    }
    return { status: 'error', errorName: errorName || undefined };
  }
}

/**
 * Construye enlaces seguros de respaldo para compartir directamente en WhatsApp, Facebook y X.
 */
export function buildSocialShareLinks(payload: TournamentSharePayload): SocialShareLinks {
  const safeUrl = resolvePublicShareUrl({ customUrl: payload.url });
  const combinedText = `${payload.title}\n${payload.text}\n${safeUrl}`;
  const tweetText = `${payload.title} — ${payload.text}`;

  return {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(combinedText)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(safeUrl)}&quote=${encodeURIComponent(payload.text)}`,
    x: `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetText)}&url=${encodeURIComponent(safeUrl)}`,
    instagram: 'https://www.instagram.com/',
  };
}

/**
 * Formatea el texto completo listo para copiar al portapapeles.
 */
export function formatClipboardShareText(payload: TournamentSharePayload): string {
  return [payload.title.trim(), payload.text.trim(), payload.url.trim()].filter(Boolean).join('\n\n');
}
