import {
  CLABE_18_REGEX,
  PHONE_10_REGEX,
  PLACEHOLDER_PAYMENT_VALUES,
} from '../constants/tournament';
import { TournamentConfig } from '../types/tournament';

export interface PaymentConfigStatus {
  isComplete: boolean;
  isPlaceholderClabe: boolean;
  isPlaceholderTitular: boolean;
  isPlaceholderWhatsapp: boolean;
  isPlaceholderBanco: boolean;
  missingFields: string[];
}

export function evaluatePaymentConfig(
  config: Pick<TournamentConfig, 'clabe' | 'banco' | 'titular' | 'whatsappContacto'> | null | undefined
): PaymentConfigStatus {
  if (!config) {
    return {
      isComplete: false,
      isPlaceholderClabe: true,
      isPlaceholderTitular: true,
      isPlaceholderWhatsapp: true,
      isPlaceholderBanco: true,
      missingFields: ['CLABE', 'Banco', 'Titular', 'WhatsApp de contacto'],
    };
  }

  const cleanClabe = String(config.clabe || '').replace(/\s+/g, '');
  const cleanTitular = String(config.titular || '').trim();
  const cleanBanco = String(config.banco || '').trim();
  const cleanWhatsapp = String(config.whatsappContacto || '').replace(/\D/g, '');

  const isPendingText = (value: string): boolean => {
    const lower = value.toLowerCase();
    return (
      !lower ||
      lower.includes('pendiente') ||
      lower.includes('por confirmar') ||
      lower.includes('configurar en panel admin') ||
      lower === 'configurar'
    );
  };

  const isPlaceholderClabe =
    !cleanClabe ||
    cleanClabe === PLACEHOLDER_PAYMENT_VALUES.CLABE ||
    /^0+$/.test(cleanClabe) ||
    !CLABE_18_REGEX.test(cleanClabe);

  const isPlaceholderBanco =
    isPendingText(cleanBanco) || cleanBanco === PLACEHOLDER_PAYMENT_VALUES.BANCO;

  const isPlaceholderTitular =
    isPendingText(cleanTitular) || cleanTitular === PLACEHOLDER_PAYMENT_VALUES.TITULAR;

  const isPlaceholderWhatsapp =
    !cleanWhatsapp ||
    cleanWhatsapp === PLACEHOLDER_PAYMENT_VALUES.WHATSAPP ||
    /^0+$/.test(cleanWhatsapp) ||
    !PHONE_10_REGEX.test(cleanWhatsapp);

  const missingFields: string[] = [];
  if (isPlaceholderClabe) missingFields.push('CLABE interbancaria (18 dígitos)');
  if (isPlaceholderBanco) missingFields.push('Banco');
  if (isPlaceholderTitular) missingFields.push('Beneficiario / Titular de la cuenta');
  if (isPlaceholderWhatsapp) missingFields.push('WhatsApp de contacto (10 dígitos)');

  return {
    isComplete: missingFields.length === 0,
    isPlaceholderClabe,
    isPlaceholderTitular,
    isPlaceholderWhatsapp,
    isPlaceholderBanco,
    missingFields,
  };
}

export function isPlaceholderPaymentConfig(
  config: Pick<TournamentConfig, 'clabe' | 'banco' | 'titular' | 'whatsappContacto'> | null | undefined
): boolean {
  return !evaluatePaymentConfig(config).isComplete;
}

/**
 * Copia texto de forma síncrona mediante `execCommand('copy')` mientras el documento aún conserva el foco
 * (útil al hacer clic en enlaces `target="_blank"` antes de que la nueva pestaña tome el foco).
 */
export function copyTextSync(text: string): boolean {
  if (!text || typeof document === 'undefined') return false;
  const previousActive =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.left = '0';
  textarea.style.width = '1px';
  textarea.style.height = '1px';
  textarea.style.padding = '0';
  textarea.style.border = 'none';
  textarea.style.outline = 'none';
  textarea.style.boxShadow = 'none';
  textarea.style.background = 'transparent';
  textarea.style.opacity = '0';
  textarea.style.fontSize = '16px';
  document.body.appendChild(textarea);

  try {
    textarea.focus({ preventScroll: true });
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
    if (previousActive && previousActive.isConnected) {
      previousActive.focus({ preventScroll: true });
    }
  }
}

/**
 * Copia texto al portapapeles con respaldo síncrono `execCommand('copy')` para navegadores móviles/Safari.
 */
export async function copyTextSafely(text: string): Promise<boolean> {
  if (!text) return false;

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Continuar con fallback de textarea
    }
  }

  return copyTextSync(text);
}
