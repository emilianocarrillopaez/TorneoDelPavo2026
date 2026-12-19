import {
  ALLOWED_RECEIPT_MIME_TYPES,
  DEFAULT_DEADLINE_ISO,
  DEFAULT_ENTRANCE_TIME,
  DEFAULT_EVENT_ISO,
  DEFAULT_START_TIME,
  EMAIL_REGEX,
  EXTENDED_DEADLINE_ISO,
  EXTENDED_DEADLINE_LABEL,
  INFANTIL_MAX_AGE,
  ISO_DATE_REGEX,
  JUVENIL_MAX_AGE,
  LEGACY_DEADLINE_TIMESTAMPS_MS,
  MASK_PUBLIC_LAST_NAMES,
  MAX_JUVENIL_MAX_AGE,
  MAX_PARTICIPANT_AGE,
  MAX_RAW_RECEIPT_BYTES,
  MIN_INFANTIL_MAX_AGE,
  MIN_PARTICIPANT_AGE,
  MINOR_CONSENT_AGE,
  PHONE_10_REGEX,
  PRIVACY_NOTICE_VERSION,
  TIME_HHMM_REGEX,
} from '../constants/tournament';
import {
  CATEGORY_DETAILS,
  CategoryPrizes,
  DEFAULT_CONFIG,
  DEFAULT_PRIZES,
  Participant,
  PaymentMethod,
  PrizeCategoryKey,
  PrizePlaceKey,
  PrizeSlot,
  PublicParticipant,
  TOURNAMENT_CATEGORIES,
  TournamentCategory,
  TournamentConfig,
  TournamentPrizes,
  normalizeCategory,
} from '../types/tournament';

export {
  PRIVACY_NOTICE_VERSION,
  MASK_PUBLIC_LAST_NAMES,
  ALLOWED_RECEIPT_MIME_TYPES,
  MAX_RAW_RECEIPT_BYTES,
};

export interface CountdownState {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalMs: number;
  isStarted: boolean;
}

const SPANISH_MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

export interface EventDateParts {
  year: number;
  monthIndex: number; // 0-11
  day: number;
  ymd: string;
}

/**
 * Extrae YYYY, MM (0-11) y DD sin desfases de zona horaria a partir de fechaIso.
 */
export function extractEventDateParts(fechaIso?: string): EventDateParts {
  const source = (fechaIso || DEFAULT_EVENT_ISO).trim();
  const match = source.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const year = Number(match[1]);
    const monthIndex = Number(match[2]) - 1;
    const day = Number(match[3]);
    if (year >= 2020 && monthIndex >= 0 && monthIndex <= 11 && day >= 1 && day <= 31) {
      return {
        year,
        monthIndex,
        day,
        ymd: `${match[1]}-${match[2]}-${match[3]}`,
      };
    }
  }
  return { year: 2026, monthIndex: 11, day: 19, ymd: '2026-12-19' };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatYmdSpanish(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d || m < 1 || m > 12) return ymd;
  return `${d} de ${SPANISH_MONTHS[m - 1]} de ${y}`;
}

export interface DerivedAgeCutoffs {
  eventYmd: string;
  eventDateSpanish: string;
  edadMaxInfantil: number;
  edadMaxJuvenil: number;
  fechaCorteMayoriaEdad: string; // Cumple 18 años en el evento (> fecha = menor)
  fechaCorteInfantil: string; // Cumple (edadMaxInfantil + 1) en el evento (> fecha = Infantil)
  fechaCorteJuvenil: string; // Cumple (edadMaxJuvenil + 1) en el evento (> fecha = <= edadMaxJuvenil)
  infantilMinBirthYmd: string; // Día siguiente a fechaCorteInfantil
  infantilMinBirthSpanish: string;
  juvenilMinBirthYmd: string; // Día siguiente a fechaCorteJuvenil ("nacidos a partir de...")
  juvenilMinBirthSpanish: string;
  juvenilMaxBirthYmd: string; // Igual a fechaCorteInfantil
  juvenilMaxBirthSpanish: string;
}

export function resolveAgeLimits(
  config?: Pick<TournamentConfig, 'edadMaxInfantil' | 'edadMaxJuvenil'> | null
): { edadMaxInfantil: number; edadMaxJuvenil: number } {
  const rawInf = Number(config?.edadMaxInfantil);
  const rawJuv = Number(config?.edadMaxJuvenil);
  const validInf =
    Number.isInteger(rawInf) && rawInf >= MIN_INFANTIL_MAX_AGE && rawInf < MAX_JUVENIL_MAX_AGE
      ? rawInf
      : INFANTIL_MAX_AGE;
  const validJuv =
    Number.isInteger(rawJuv) && rawJuv > validInf && rawJuv <= MAX_JUVENIL_MAX_AGE
      ? rawJuv
      : validInf < JUVENIL_MAX_AGE
      ? JUVENIL_MAX_AGE
      : MAX_JUVENIL_MAX_AGE;
  return { edadMaxInfantil: validInf, edadMaxJuvenil: validJuv };
}

export function validateAgeLimits(edadMaxInfantil: number, edadMaxJuvenil: number): string | null {
  if (!Number.isInteger(edadMaxInfantil) || !Number.isInteger(edadMaxJuvenil)) {
    return 'Las edades máximas deben ser números enteros.';
  }
  if (edadMaxInfantil < MIN_INFANTIL_MAX_AGE) {
    return `La edad máxima de Infantil debe ser al menos ${MIN_INFANTIL_MAX_AGE} años.`;
  }
  if (edadMaxJuvenil > MAX_JUVENIL_MAX_AGE) {
    return `La edad máxima de Juvenil no debe superar ${MAX_JUVENIL_MAX_AGE} años.`;
  }
  if (edadMaxInfantil >= edadMaxJuvenil) {
    return 'La edad máxima de Infantil debe ser estrictamente menor que la de Juvenil.';
  }
  return null;
}

/**
 * Deriva automáticamente fechas de corte legales y deportivas desde config.fechaIso y las edades máximas.
 */
export function deriveAgeCutoffs(
  fechaIso?: string,
  edadMaxInfantil: number = INFANTIL_MAX_AGE,
  edadMaxJuvenil: number = JUVENIL_MAX_AGE
): DerivedAgeCutoffs {
  const { year, monthIndex, day, ymd } = extractEventDateParts(fechaIso);
  const limits = resolveAgeLimits({ edadMaxInfantil, edadMaxJuvenil });
  const majorityYear = year - MINOR_CONSENT_AGE;
  const infantilCutoffYear = year - (limits.edadMaxInfantil + 1);
  const juvenilCutoffYear = year - (limits.edadMaxJuvenil + 1);

  const clampDay = (targetYear: number, mIdx: number, d: number) => {
    const maxDay = new Date(Date.UTC(targetYear, mIdx + 1, 0)).getUTCDate();
    return Math.min(d, maxDay);
  };

  const majorityDay = clampDay(majorityYear, monthIndex, day);
  const infantilDay = clampDay(infantilCutoffYear, monthIndex, day);
  const juvenilDay = clampDay(juvenilCutoffYear, monthIndex, day);

  const fechaCorteMayoriaEdad = `${majorityYear}-${pad2(monthIndex + 1)}-${pad2(majorityDay)}`;
  const fechaCorteInfantil = `${infantilCutoffYear}-${pad2(monthIndex + 1)}-${pad2(infantilDay)}`;
  const fechaCorteJuvenil = `${juvenilCutoffYear}-${pad2(monthIndex + 1)}-${pad2(juvenilDay)}`;

  const nextInfDayUtc = new Date(Date.UTC(infantilCutoffYear, monthIndex, infantilDay + 1));
  const infantilMinBirthYmd = nextInfDayUtc.toISOString().slice(0, 10);

  const nextJuvDayUtc = new Date(Date.UTC(juvenilCutoffYear, monthIndex, juvenilDay + 1));
  const juvenilMinBirthYmd = nextJuvDayUtc.toISOString().slice(0, 10);

  return {
    eventYmd: ymd,
    eventDateSpanish: formatYmdSpanish(ymd),
    edadMaxInfantil: limits.edadMaxInfantil,
    edadMaxJuvenil: limits.edadMaxJuvenil,
    fechaCorteMayoriaEdad,
    fechaCorteInfantil,
    fechaCorteJuvenil,
    infantilMinBirthYmd,
    infantilMinBirthSpanish: formatYmdSpanish(infantilMinBirthYmd),
    juvenilMinBirthYmd,
    juvenilMinBirthSpanish: formatYmdSpanish(juvenilMinBirthYmd),
    juvenilMaxBirthYmd: fechaCorteInfantil,
    juvenilMaxBirthSpanish: formatYmdSpanish(fechaCorteInfantil),
  };
}

export function extractTimeHHmm(
  raw: string | undefined | null,
  fallback: string = DEFAULT_ENTRANCE_TIME
): string {
  const safeFallback = TIME_HHMM_REGEX.test(fallback) ? fallback : DEFAULT_ENTRANCE_TIME;
  if (typeof raw !== 'string') return safeFallback;
  const trimmed = raw.trim();
  if (!trimmed) return safeFallback;
  if (TIME_HHMM_REGEX.test(trimmed)) return trimmed;
  const match24 = trimmed.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (match24) {
    let hh = Number(match24[1]);
    const mm = match24[2];
    const hasPm = /\b\d{1,2}:\d{2}\s*p\.?\s*m\.?/i.test(trimmed);
    const hasAm = /\b\d{1,2}:\d{2}\s*a\.?\s*m\.?/i.test(trimmed);
    if (hh <= 12 && hasPm && !/^\d{2}:\d{2}\s*h/i.test(trimmed)) {
      hh = hh === 12 ? 12 : hh + 12;
    } else if (hh === 12 && hasAm) {
      hh = 0;
    }
    const candidate = `${pad2(hh)}:${mm}`;
    if (TIME_HHMM_REGEX.test(candidate)) return candidate;
  }
  return safeFallback;
}

export function formatTime12h(hhmm: string | undefined | null): string {
  const normalized = extractTimeHHmm(hhmm, DEFAULT_ENTRANCE_TIME);
  const [hStr, mStr] = normalized.split(':');
  const h24 = Number(hStr);
  const period = h24 >= 12 ? 'p.m.' : 'a.m.';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${mStr} ${period}`;
}

export function buildEventIsoWithTime(fechaIso: string | undefined, hhmm: string): string {
  const source = (fechaIso || DEFAULT_EVENT_ISO).trim();
  const datePart = extractEventDateParts(source).ymd;
  const offsetMatch = source.match(/([+-]\d{2}:\d{2}|Z)$/);
  const offset = offsetMatch ? offsetMatch[1] : '-06:00';
  const cleanTime = extractTimeHHmm(hhmm, DEFAULT_ENTRANCE_TIME);
  return `${datePart}T${cleanTime}:00${offset}`;
}

export interface ResolvedTournamentSchedule {
  horaEntrada: string;
  horaInicio: string;
  horaEntradaLabel: string;
  horaInicioLabel: string;
  isSameTime: boolean;
  primaryLine: string;
  secondaryLine: string | null;
  singleLine: string;
  doorTimeIso: string;
  startDateIso: string;
}

export function resolveSchedule(
  config?: Partial<Pick<TournamentConfig, 'fechaIso' | 'horaEntrada' | 'hora'>> | null
): ResolvedTournamentSchedule {
  const horaEntrada = extractTimeHHmm(config?.horaEntrada, DEFAULT_ENTRANCE_TIME);
  const horaInicio = extractTimeHHmm(config?.hora, DEFAULT_START_TIME);
  const horaEntradaLabel = formatTime12h(horaEntrada);
  const horaInicioLabel = formatTime12h(horaInicio);
  const isSameTime = horaEntrada === horaInicio;
  const primaryLine = isSameTime
    ? `Hora de entrada e inicio: ${horaEntradaLabel}`
    : `Hora de entrada: ${horaEntradaLabel}`;
  const secondaryLine = isSameTime ? null : `Inicio de la primera ronda: ${horaInicioLabel}`;
  const singleLine = secondaryLine ? `${primaryLine} · ${secondaryLine}` : primaryLine;

  return {
    horaEntrada,
    horaInicio,
    horaEntradaLabel,
    horaInicioLabel,
    isSameTime,
    primaryLine,
    secondaryLine,
    singleLine,
    doorTimeIso: buildEventIsoWithTime(config?.fechaIso, horaEntrada),
    startDateIso: buildEventIsoWithTime(config?.fechaIso, horaInicio),
  };
}

export function formatCurrencyMXN(amount: number): string {
  if (!Number.isFinite(amount)) return '$0';
  const isInt = Math.abs(amount - Math.round(amount)) < 1e-9;
  return `$${amount.toLocaleString('en-US', {
    minimumFractionDigits: isInt ? 0 : 2,
    maximumFractionDigits: isInt ? 0 : 2,
  })}`;
}

export function isValidPrizeSlot(slot: unknown): slot is PrizeSlot {
  if (!slot || typeof slot !== 'object') return false;
  const s = slot as Partial<PrizeSlot>;
  return (
    typeof s.monto === 'number' &&
    Number.isFinite(s.monto) &&
    s.monto >= 0 &&
    s.monto <= 1_000_000 &&
    (s.tipo === 'efectivo' || s.tipo === 'en premios')
  );
}

export function formatPrizeSlot(slot?: Partial<PrizeSlot> | null): string | null {
  if (!isValidPrizeSlot(slot)) return null;
  const label = slot.tipo === 'efectivo' ? 'en efectivo' : 'en premios';
  return `${formatCurrencyMXN(slot.monto)} ${label}`;
}

const PRIZE_CATEGORY_KEYS: readonly PrizeCategoryKey[] = ['infantil', 'juvenil', 'libre'];
const PRIZE_PLACE_KEYS: readonly PrizePlaceKey[] = ['primero', 'segundo', 'tercero'];

export function cloneDefaultPrizes(): TournamentPrizes {
  return {
    infantil: {
      primero: { ...DEFAULT_PRIZES.infantil.primero },
      segundo: { ...DEFAULT_PRIZES.infantil.segundo },
      tercero: { ...DEFAULT_PRIZES.infantil.tercero },
    },
    juvenil: {
      primero: { ...DEFAULT_PRIZES.juvenil.primero },
      segundo: { ...DEFAULT_PRIZES.juvenil.segundo },
      tercero: { ...DEFAULT_PRIZES.juvenil.tercero },
    },
    libre: {
      primero: { ...DEFAULT_PRIZES.libre.primero },
      segundo: { ...DEFAULT_PRIZES.libre.segundo },
      tercero: { ...DEFAULT_PRIZES.libre.tercero },
    },
  };
}

export function resolvePrizes(
  config?: Pick<TournamentConfig, 'premios'> | null
): TournamentPrizes {
  const raw = config?.premios;
  if (!raw || typeof raw !== 'object') return cloneDefaultPrizes();
  const base = cloneDefaultPrizes();
  for (const cat of PRIZE_CATEGORY_KEYS) {
    const rawCat = (raw as Partial<Record<PrizeCategoryKey, Partial<CategoryPrizes>>>)[cat];
    if (!rawCat || typeof rawCat !== 'object') continue;
    for (const place of PRIZE_PLACE_KEYS) {
      const slot = rawCat[place];
      if (isValidPrizeSlot(slot)) {
        base[cat][place] = { monto: slot.monto, tipo: slot.tipo };
      }
    }
  }
  return base;
}

export function validatePrizesTable(premios: unknown): string | null {
  if (!premios || typeof premios !== 'object') {
    return 'La tabla de premios es inválida.';
  }
  const labels: Record<PrizeCategoryKey, string> = {
    infantil: 'Infantil',
    juvenil: 'Juvenil',
    libre: 'Libre',
  };
  const places: Record<PrizePlaceKey, string> = {
    primero: '1.er lugar',
    segundo: '2.º lugar',
    tercero: '3.er lugar',
  };
  for (const cat of PRIZE_CATEGORY_KEYS) {
    const rawCat = (premios as Partial<Record<PrizeCategoryKey, Partial<CategoryPrizes>>>)[cat];
    if (!rawCat || typeof rawCat !== 'object') {
      return `Faltan los premios de la categoría ${labels[cat]}.`;
    }
    for (const place of PRIZE_PLACE_KEYS) {
      const slot = rawCat[place];
      if (!slot || typeof slot !== 'object') {
        return `Falta el ${places[place]} de ${labels[cat]}.`;
      }
      if (typeof slot.monto !== 'number' || !Number.isFinite(slot.monto) || slot.monto < 0) {
        return `El monto del ${places[place]} de ${labels[cat]} debe ser un número mayor o igual a 0.`;
      }
      if (slot.monto > 1_000_000) {
        return `El monto del ${places[place]} de ${labels[cat]} supera el máximo permitido.`;
      }
      if (slot.tipo !== 'efectivo' && slot.tipo !== 'en premios') {
        return `El tipo de premio del ${places[place]} de ${labels[cat]} debe ser "efectivo" o "en premios".`;
      }
    }
  }
  return null;
}

export interface PrizesTotals {
  isComplete: boolean;
  total: number | null;
  totalEfectivo: number;
  totalEnPremios: number;
  subtotals: Record<PrizeCategoryKey, number | null>;
}

export function computePrizesTotals(
  premios?: Partial<Record<PrizeCategoryKey, Partial<CategoryPrizes>>> | null
): PrizesTotals {
  let isComplete = true;
  let totalEfectivo = 0;
  let totalEnPremios = 0;
  const subtotals: Record<PrizeCategoryKey, number | null> = {
    infantil: null,
    juvenil: null,
    libre: null,
  };

  if (!premios || typeof premios !== 'object') {
    return { isComplete: false, total: null, totalEfectivo: 0, totalEnPremios: 0, subtotals };
  }

  for (const cat of PRIZE_CATEGORY_KEYS) {
    const rawCat = premios[cat];
    let catComplete = true;
    let catSum = 0;
    for (const place of PRIZE_PLACE_KEYS) {
      const slot = rawCat?.[place];
      if (!isValidPrizeSlot(slot)) {
        catComplete = false;
        isComplete = false;
      } else {
        catSum += slot.monto;
        if (slot.tipo === 'efectivo') totalEfectivo += slot.monto;
        else totalEnPremios += slot.monto;
      }
    }
    subtotals[cat] = catComplete ? catSum : null;
  }

  return {
    isComplete,
    total: isComplete ? totalEfectivo + totalEnPremios : null,
    totalEfectivo,
    totalEnPremios,
    subtotals,
  };
}

/**
 * Pure countdown computation to a target ISO date string.
 */
export function computeCountdown(targetIso: string, nowMs: number = Date.now()): CountdownState {
  const trimmed = (targetIso || '').trim();
  const parsed = trimmed ? Date.parse(trimmed) : Number.NaN;
  const fallbackMs = Date.parse(DEFAULT_EVENT_ISO);
  const targetMs = Number.isNaN(parsed) ? fallbackMs : parsed;
  const diff = targetMs - nowMs;

  if (diff <= 0) {
    return {
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      totalMs: 0,
      isStarted: true,
    };
  }

  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return {
    days,
    hours,
    minutes,
    seconds,
    totalMs: diff,
    isStarted: false,
  };
}

const LEGACY_MAP_URL_ID = 'zk8y6hJt8R4jpUQZ8';
const CURRENT_MAP_URL = 'https://maps.app.goo.gl/9MjG7qHJstVC2MCc6';

/**
 * Normaliza textos/horarios/enlaces heredados de versiones anteriores almacenados en Firestore.
 */
export function normalizeTournamentConfig(raw: TournamentConfig): TournamentConfig {
  const next: TournamentConfig = { ...raw };

  if (typeof next.titulo === 'string') {
    next.titulo = next.titulo.replace(/\bTorneo del Pavo\s*2\.0\b/gi, 'Torneo del Pavo 2026');
  }
  if (typeof next.edicion === 'string') {
    next.edicion = next.edicion.replace(/\bEdici[oó]n\s*2\.0\b/gi, 'Edición 2026');
  }

  const hasExplicitEntranceTime =
    typeof raw.horaEntrada === 'string' && TIME_HHMM_REGEX.test(raw.horaEntrada.trim());

  let fechaIsoChanged = false;
  if (
    !hasExplicitEntranceTime &&
    typeof next.fechaIso === 'string' &&
    next.fechaIso.trim() === '2026-12-19T16:30:00-06:00'
  ) {
    next.fechaIso = DEFAULT_EVENT_ISO;
    fechaIsoChanged = true;
  }

  // Solo normalizar la cadena heredada previa a la nueva convocatoria; si el admin configura HH:mm explícito, respetarlo.
  if (
    !hasExplicitEntranceTime &&
    typeof next.hora === 'string' &&
    !TIME_HHMM_REGEX.test(next.hora.trim()) &&
    (/16:30/.test(next.hora) || /4:30/.test(next.hora))
  ) {
    next.hora = DEFAULT_START_TIME;
  } else if (typeof next.hora === 'string' && next.hora.trim()) {
    next.hora = extractTimeHHmm(next.hora, DEFAULT_START_TIME);
  } else {
    next.hora = DEFAULT_START_TIME;
  }

  if (!hasExplicitEntranceTime) {
    next.horaEntrada = DEFAULT_ENTRANCE_TIME;
  } else {
    next.horaEntrada = raw.horaEntrada!.trim();
  }

  if (
    typeof next.fechaLimiteIso === 'string' &&
    next.fechaLimiteIso.trim() === '2026-12-19T15:30:00-06:00'
  ) {
    next.fechaLimiteIso = DEFAULT_DEADLINE_ISO;
  }

  if (typeof next.fechaLimite === 'string' && /15:30/.test(next.fechaLimite)) {
    next.fechaLimite = next.fechaLimite.replace(/15:30/g, '15:00');
  }

  if (typeof next.referencia === 'string') {
    next.referencia = next.referencia.replace(
      /(?:frente\s+a\s+)?Tatuajes\s+Durango/gi,
      'frente a la Placita de Constitución'
    );
  }

  if (typeof next.mapaUrl === 'string' && next.mapaUrl.includes(LEGACY_MAP_URL_ID)) {
    next.mapaUrl = CURRENT_MAP_URL;
  }

  if (typeof next.sistemaCompetenciaTexto === 'string') {
    next.sistemaCompetenciaTexto = next.sistemaCompetenciaTexto
      .replace(
        /Sistema Suizo a 5 rondas a ritmo rápido/gi,
        'Sistema Suizo a 5 rondas o más (1 ronda adicional conforme al número de participantes) a ritmo rápido'
      )
      .replace(
        /\(El número de rondas podría ajustarse según el número de participantes inscritos\)\.?/gi,
        'La organización podrá sumar una ronda adicional dependiendo del total de jugadores inscritos.'
      );
  }

  if (typeof next.premiacionTexto === 'string') {
    next.premiacionTexto = next.premiacionTexto
      .replace(/,?\s*pavos navideños(\s*y|\s*,)?/gi, ' ')
      .replace(/\btrofeos?\b/gi, 'reconocimientos')
      .replace(/\bttifeos?\b/gi, 'reconocimientos');
  }

  const limits = resolveAgeLimits(next);
  next.edadMaxInfantil = limits.edadMaxInfantil;
  next.edadMaxJuvenil = limits.edadMaxJuvenil;

  const cutoffs = deriveAgeCutoffs(next.fechaIso, limits.edadMaxInfantil, limits.edadMaxJuvenil);
  if (fechaIsoChanged || !next.fechaCorteMayoriaEdad) {
    next.fechaCorteMayoriaEdad = cutoffs.fechaCorteMayoriaEdad;
  }
  if (fechaIsoChanged || !next.fechaCorteInfantil) {
    next.fechaCorteInfantil = cutoffs.fechaCorteInfantil;
  }
  if (fechaIsoChanged || !next.fechaCorteJuvenil) {
    next.fechaCorteJuvenil = cutoffs.fechaCorteJuvenil;
  }

  // Combinar ajustes nuevos con valores por defecto únicamente en memoria (sin escribir en Firestore)
  next.premios = resolvePrizes(raw);

  if (typeof next.mostrarContadorPublico !== 'boolean') {
    next.mostrarContadorPublico = DEFAULT_CONFIG.mostrarContadorPublico;
  }
  if (typeof next.permitirPagoEfectivo !== 'boolean') {
    next.permitirPagoEfectivo = DEFAULT_CONFIG.permitirPagoEfectivo;
  }
  if (typeof next.indicacionesEfectivo !== 'string') {
    next.indicacionesEfectivo = DEFAULT_CONFIG.indicacionesEfectivo;
  }
  if (typeof next.conceptoTransferencia !== 'string') {
    next.conceptoTransferencia = DEFAULT_CONFIG.conceptoTransferencia;
  }
  if (typeof next.indicacionesPago !== 'string' || !next.indicacionesPago.trim()) {
    next.indicacionesPago = DEFAULT_CONFIG.indicacionesPago;
  }

  return next;
}

/**
 * Indica si los contadores numéricos de inscritos/lugares/porcentaje pueden mostrarse al público.
 */
export function shouldShowPublicCounter(
  config?: Pick<TournamentConfig, 'mostrarContadorPublico'> | null
): boolean {
  return config?.mostrarContadorPublico !== false;
}

export function normalizePaymentMethod(method?: string | null): PaymentMethod {
  return method === 'efectivo' ? 'efectivo' : 'transferencia';
}

export function getPaymentMethodLabel(method?: string | null): 'Efectivo' | 'Transferencia' {
  return method === 'efectivo' ? 'Efectivo' : 'Transferencia';
}

/**
 * Combina DEFAULT_CONFIG con una configuración existente preservando datos reales de pago
 * y los ajustes nuevos si ya existen en el documento.
 */
export function buildRestoredTournamentConfig(
  current: Partial<TournamentConfig>,
  hasRealPayment: boolean
): TournamentConfig {
  const { horaEntrada: _defaultHoraEntrada, ...baseDefault } = DEFAULT_CONFIG;
  void _defaultHoraEntrada;
  return normalizeTournamentConfig({
    ...baseDefault,
    ...current,
    ...(hasRealPayment
      ? {
          clabe: current.clabe ?? DEFAULT_CONFIG.clabe,
          banco: current.banco ?? DEFAULT_CONFIG.banco,
          titular: current.titular ?? DEFAULT_CONFIG.titular,
          whatsappContacto: current.whatsappContacto ?? DEFAULT_CONFIG.whatsappContacto,
        }
      : {}),
    ...(typeof current.horaEntrada === 'string' && TIME_HHMM_REGEX.test(current.horaEntrada)
      ? { horaEntrada: current.horaEntrada }
      : {}),
    ...(typeof current.edadMaxInfantil === 'number'
      ? { edadMaxInfantil: current.edadMaxInfantil }
      : {}),
    ...(typeof current.edadMaxJuvenil === 'number'
      ? { edadMaxJuvenil: current.edadMaxJuvenil }
      : {}),
    ...(current.premios ? { premios: resolvePrizes({ premios: current.premios }) } : {}),
    ...(typeof current.mostrarContadorPublico === 'boolean'
      ? { mostrarContadorPublico: current.mostrarContadorPublico }
      : {}),
    ...(typeof current.permitirPagoEfectivo === 'boolean'
      ? { permitirPagoEfectivo: current.permitirPagoEfectivo }
      : {}),
    ...(typeof current.indicacionesEfectivo === 'string'
      ? { indicacionesEfectivo: current.indicacionesEfectivo }
      : {}),
    ...(typeof current.conceptoTransferencia === 'string'
      ? { conceptoTransferencia: current.conceptoTransferencia }
      : {}),
    ...(typeof current.indicacionesPago === 'string'
      ? { indicacionesPago: current.indicacionesPago }
      : {}),
  });
}

export interface NewConvocatoriaMigrationPayload {
  horaEntrada: string;
  hora: string;
  fechaIso: string;
  edadMaxInfantil: number;
  edadMaxJuvenil: number;
  fechaCorteMayoriaEdad: string;
  fechaCorteInfantil: string;
  fechaCorteJuvenil: string;
  premios: TournamentPrizes;
  bolsaPremios: string;
  primerLugarEfectivo: string;
}

/**
 * Construye el parche mínimo e idempotente para aplicar la nueva convocatoria en Firestore.
 * Nunca incluye CLABE, banco, titular, WhatsApp, cupo, inscripcionesAbiertas ni toggles de pago/contador.
 */
export function buildNewConvocatoriaMigrationPayload(
  current?: Partial<Pick<TournamentConfig, 'fechaIso'>> | null
): NewConvocatoriaMigrationPayload {
  const fechaIso = buildEventIsoWithTime(current?.fechaIso || DEFAULT_EVENT_ISO, DEFAULT_ENTRANCE_TIME);
  const cutoffs = deriveAgeCutoffs(fechaIso, INFANTIL_MAX_AGE, JUVENIL_MAX_AGE);
  const premios = cloneDefaultPrizes();
  const totals = computePrizesTotals(premios);
  const libreFirst = formatPrizeSlot(premios.libre.primero) || '$2,500 en efectivo';
  return {
    horaEntrada: DEFAULT_ENTRANCE_TIME,
    hora: DEFAULT_START_TIME,
    fechaIso,
    edadMaxInfantil: INFANTIL_MAX_AGE,
    edadMaxJuvenil: JUVENIL_MAX_AGE,
    fechaCorteMayoriaEdad: cutoffs.fechaCorteMayoriaEdad,
    fechaCorteInfantil: cutoffs.fechaCorteInfantil,
    fechaCorteJuvenil: cutoffs.fechaCorteJuvenil,
    premios,
    bolsaPremios:
      totals.total !== null ? `Total en premios: ${formatCurrencyMXN(totals.total)}` : '',
    primerLugarEfectivo: `${libreFirst} al 1.er lugar de la categoría Libre`,
  };
}

export function isNewConvocatoriaAlreadyApplied(
  current?: Partial<TournamentConfig> | null
): boolean {
  if (!current) return false;
  const target = buildNewConvocatoriaMigrationPayload(current);
  return (
    current.horaEntrada === target.horaEntrada &&
    current.hora === target.hora &&
    current.fechaIso === target.fechaIso &&
    current.edadMaxInfantil === target.edadMaxInfantil &&
    current.edadMaxJuvenil === target.edadMaxJuvenil &&
    current.fechaCorteInfantil === target.fechaCorteInfantil &&
    current.fechaCorteJuvenil === target.fechaCorteJuvenil &&
    current.bolsaPremios === target.bolsaPremios &&
    current.primerLugarEfectivo === target.primerLugarEfectivo &&
    JSON.stringify(current.premios) === JSON.stringify(target.premios)
  );
}

function toIcsUtcTimestamp(ms: number): string {
  const iso = new Date(ms).toISOString();
  return iso.replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/**
 * Construye el enlace de Google Calendar (abre directo la app de Calendario en Android o web).
 */
export function buildGoogleCalendarUrl(
  config: Pick<
    TournamentConfig,
    'titulo' | 'fechaIso' | 'lugar' | 'referencia' | 'club' | 'hora' | 'horaEntrada'
  >
): string {
  const schedule = resolveSchedule(config);
  const parsedStart = Date.parse(schedule.doorTimeIso);
  const startMs = Number.isNaN(parsedStart) ? Date.parse(DEFAULT_EVENT_ISO) : parsedStart;
  const endMs = startMs + 4 * 60 * 60 * 1000;

  const startUtc = toIcsUtcTimestamp(startMs);
  const endUtc = toIcsUtcTimestamp(endMs);
  const title = config.titulo || 'Torneo del Pavo 2026';
  const location = [config.lugar, config.referencia].filter(Boolean).join(' — ');
  const details = `${title} organizado por ${config.club || 'Club de Ajedrez Don Gonzalo'}. ${schedule.singleLine}.`;

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${startUtc}/${endUtc}`,
    details,
    location,
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/**
 * Genera el contenido .ics compatible con calendario nativo de Android, iOS y Outlook.
 */
export function buildEventIcsContent(
  config: Pick<
    TournamentConfig,
    'titulo' | 'fechaIso' | 'lugar' | 'referencia' | 'club' | 'hora' | 'horaEntrada'
  >
): string {
  const schedule = resolveSchedule(config);
  const parsedStart = Date.parse(schedule.doorTimeIso);
  const startMs = Number.isNaN(parsedStart) ? Date.parse(DEFAULT_EVENT_ISO) : parsedStart;
  const endMs = startMs + 4 * 60 * 60 * 1000;

  const title = config.titulo || 'Torneo del Pavo 2026';
  const location = [config.lugar, config.referencia].filter(Boolean).join(' — ');
  const description = `${title} — ${config.club || 'Club de Ajedrez Don Gonzalo'}. ${schedule.singleLine}.`;

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Club de Ajedrez Don Gonzalo//Torneo del Pavo 2026//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:torneo-del-pavo-2026@clubdongonzalo`,
    `DTSTAMP:${toIcsUtcTimestamp(startMs)}`,
    `DTSTART:${toIcsUtcTimestamp(startMs)}`,
    `DTEND:${toIcsUtcTimestamp(endMs)}`,
    `SUMMARY:${escapeIcsText(title)}`,
    `LOCATION:${escapeIcsText(location)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

export function buildEventIcsDataUri(
  config: Pick<
    TournamentConfig,
    'titulo' | 'fechaIso' | 'lugar' | 'referencia' | 'club' | 'hora' | 'horaEntrada'
  >
): string {
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(buildEventIcsContent(config))}`;
}

/**
 * Pure unbiased Fisher-Yates shuffle returning a new array.
 */
export function shuffleArray<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Calculates participant age at the tournament day (derived from fechaIso or explicit Y/M/D).
 */
export function calculateAgeAtTournament(
  birthdateStr: string,
  eventYearOrIso: number | string = DEFAULT_EVENT_ISO,
  eventMonthIndex = 11,
  eventDay = 19
): number | null {
  if (!birthdateStr || !ISO_DATE_REGEX.test(birthdateStr)) return null;
  const parts = birthdateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  const [birthYear, birthMonth, birthDay] = parts;
  if (birthYear < 1920 || birthMonth < 1 || birthMonth > 12 || birthDay < 1 || birthDay > 31) {
    return null;
  }

  const checkCalendar = new Date(Date.UTC(birthYear, birthMonth - 1, birthDay));
  if (
    checkCalendar.getUTCFullYear() !== birthYear ||
    checkCalendar.getUTCMonth() !== birthMonth - 1 ||
    checkCalendar.getUTCDate() !== birthDay
  ) {
    return null;
  }

  let targetYear: number;
  let targetMonthIndex: number;
  let targetDay: number;

  if (typeof eventYearOrIso === 'string') {
    const parsed = extractEventDateParts(eventYearOrIso);
    targetYear = parsed.year;
    targetMonthIndex = parsed.monthIndex;
    targetDay = parsed.day;
  } else {
    targetYear = eventYearOrIso;
    targetMonthIndex = eventMonthIndex;
    targetDay = eventDay;
  }

  let age = targetYear - birthYear;
  const targetMonth = targetMonthIndex + 1;
  if (targetMonth < birthMonth || (targetMonth === birthMonth && targetDay < birthDay)) {
    age--;
  }
  return age;
}

export function getAgeRangeLabel(
  age: number | null,
  edadMaxInfantil: number = INFANTIL_MAX_AGE,
  edadMaxJuvenil: number = JUVENIL_MAX_AGE
): string {
  if (age === null) return 'N/D';
  if (age <= edadMaxInfantil) return `Infantil (≤ ${edadMaxInfantil})`;
  if (age <= edadMaxJuvenil) return `Juvenil (${edadMaxInfantil + 1}–${edadMaxJuvenil})`;
  return `Adulto (+${edadMaxJuvenil})`;
}

export function getDynamicCategoryDetails(
  fechaIso?: string,
  edadMaxInfantil: number = INFANTIL_MAX_AGE,
  edadMaxJuvenil: number = JUVENIL_MAX_AGE
) {
  const cutoffs = deriveAgeCutoffs(fechaIso, edadMaxInfantil, edadMaxJuvenil);
  const juvMinAge = cutoffs.edadMaxInfantil + 1;
  return {
    ...CATEGORY_DETAILS,
    Infantil: {
      ...CATEGORY_DETAILS.Infantil,
      subtitle: `${cutoffs.edadMaxInfantil} años o menos`,
      description: `Para niñas y niños de ${cutoffs.edadMaxInfantil} años o menos cumplidos al ${cutoffs.eventDateSpanish}.`,
      ageRequirement: `${cutoffs.edadMaxInfantil} años o menos al ${cutoffs.eventDateSpanish} (nacidos a partir del ${cutoffs.infantilMinBirthSpanish}).`,
    },
    Juvenil: {
      ...CATEGORY_DETAILS.Juvenil,
      subtitle: `De ${juvMinAge} a ${cutoffs.edadMaxJuvenil} años`,
      description: `Para jóvenes de ${juvMinAge} a ${cutoffs.edadMaxJuvenil} años cumplidos al ${cutoffs.eventDateSpanish}.`,
      ageRequirement: `De ${juvMinAge} a ${cutoffs.edadMaxJuvenil} años al ${cutoffs.eventDateSpanish} (nacidos del ${cutoffs.juvenilMinBirthSpanish} al ${cutoffs.juvenilMaxBirthSpanish}).`,
    },
  };
}

export function suggestCategoryForBirthdate(
  fechaNacimiento: string,
  options: {
    fechaIso?: string;
    edadMaxInfantil?: number;
    edadMaxJuvenil?: number;
    tieneEloFide?: boolean;
  } = {}
): TournamentCategory | null {
  if (options.tieneEloFide) return 'Libre';
  const age = calculateAgeAtTournament(fechaNacimiento, options.fechaIso || DEFAULT_EVENT_ISO);
  if (age === null) return null;
  const limits = resolveAgeLimits(options);
  if (age <= limits.edadMaxInfantil) return 'Infantil';
  if (age <= limits.edadMaxJuvenil) return 'Juvenil';
  return 'Libre';
}

export interface CategoryMismatchItem {
  participant: Participant;
  currentCategory: TournamentCategory;
  suggestedCategory: TournamentCategory;
  age: number;
  reason: string;
}

/**
 * Identifica participantes activos cuya categoría actual no coincide con los rangos de edad vigentes.
 * La categoría Libre admite cualquier edad, por lo que nunca se marca como desajuste.
 */
export function findCategoryMismatches(
  participants: Participant[],
  config?: Pick<TournamentConfig, 'fechaIso' | 'edadMaxInfantil' | 'edadMaxJuvenil'> | null
): CategoryMismatchItem[] {
  const limits = resolveAgeLimits(config);
  const fechaIso = config?.fechaIso || DEFAULT_EVENT_ISO;
  const mismatches: CategoryMismatchItem[] = [];

  for (const participant of participants) {
    if (participant.eliminado) continue;
    const currentCategory = normalizeCategory(participant.categoria);
    if (currentCategory === 'Libre') continue;
    const age = calculateAgeAtTournament(participant.fechaNacimiento, fechaIso);
    if (age === null) continue;

    if (currentCategory === 'Infantil' && age > limits.edadMaxInfantil) {
      const suggestedCategory: TournamentCategory =
        age <= limits.edadMaxJuvenil ? 'Juvenil' : 'Libre';
      mismatches.push({
        participant,
        currentCategory,
        suggestedCategory,
        age,
        reason: `Tiene ${age} años (Infantil es hasta ${limits.edadMaxInfantil}).`,
      });
    } else if (currentCategory === 'Juvenil') {
      if (age <= limits.edadMaxInfantil) {
        mismatches.push({
          participant,
          currentCategory,
          suggestedCategory: 'Infantil',
          age,
          reason: `Tiene ${age} años (corresponde a Infantil: ${limits.edadMaxInfantil} años o menos).`,
        });
      } else if (age > limits.edadMaxJuvenil) {
        mismatches.push({
          participant,
          currentCategory,
          suggestedCategory: 'Libre',
          age,
          reason: `Tiene ${age} años (Juvenil es hasta ${limits.edadMaxJuvenil}).`,
        });
      }
    }
  }

  return mismatches;
}

export const PARTICIPANT_FULL_NAME_REGEX = /^[\p{L}][\p{L} .'-]{1,148}[\p{L}.]$/u;
export const EFECTIVO_RECIBIDO_POR_REGEX = /^[\p{L} .'-]{1,80}$/u;
export const ACADEMIA_REGEX = /^[\p{L}0-9 .,'\-&()/]{2,80}$/u;

/**
 * Recorta espacios y colapsa repetidos. Si queda vacío, retorna undefined para no guardar cadenas vacías.
 */
export function cleanAcademia(raw: string | undefined | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const collapsed = raw.trim().replace(/\s+/g, ' ');
  return collapsed ? collapsed : undefined;
}

/**
 * Valida el campo opcional de academia o club de ajedrez (2 a 80 caracteres).
 */
export function validateAcademia(raw: string | undefined | null): string | null {
  if (raw == null || raw.trim() === '') return null;
  if (/[\r\n]/.test(raw)) {
    return 'La academia o club no debe contener saltos de línea.';
  }
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (cleaned.length < 2) {
    return 'La academia o club debe tener al menos 2 caracteres (o déjalo vacío).';
  }
  if (cleaned.length > 80) {
    return 'La academia o club no debe exceder 80 caracteres.';
  }
  if (!ACADEMIA_REGEX.test(cleaned) || !/[\p{L}0-9]/u.test(cleaned)) {
    return "La academia o club solo admite letras, números, espacios y los signos . , ' - & ( ) / (sin URLs ni símbolos especiales).";
  }
  return null;
}

/**
 * Recorta y colapsa espacios para el nombre opcional de quien recibió el pago en efectivo.
 */
export function cleanEfectivoRecibidoPor(raw: string | undefined | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const collapsed = raw.trim().replace(/\s+/g, ' ');
  return collapsed ? collapsed : undefined;
}

/**
 * Valida el campo opcional "¿A quién le entregaste el efectivo?" (máx. 80 caracteres).
 */
export function validateEfectivoRecibidoPor(raw: string | undefined | null): string | null {
  if (raw == null || raw.trim() === '') return null;
  if (/[\r\n]/.test(raw)) {
    return 'El nombre no debe contener saltos de línea.';
  }
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (cleaned.length > 80) {
    return 'El nombre de quien recibió el efectivo no debe exceder 80 caracteres.';
  }
  if (!EFECTIVO_RECIBIDO_POR_REGEX.test(cleaned) || !/\p{L}/u.test(cleaned)) {
    return "Solo se permiten letras, espacios, punto, apóstrofo y guion.";
  }
  return null;
}

export type NameBuildInput =
  | string
  | {
      paterno?: string;
      materno?: string;
      nombre: string;
    };

/**
 * Normaliza un nombre completo en orden oficial: Apellido Paterno + Apellido Materno + Nombre(s).
 */
export function normalizeFullName(input: NameBuildInput): string {
  if (typeof input === 'string') {
    return input.trim().replace(/\s+/g, ' ');
  }
  return [input.paterno, input.materno, input.nombre]
    .map((part) => (part || '').trim().replace(/\s+/g, ' '))
    .filter(Boolean)
    .join(' ')
    .trim();
}

/**
 * Formatea el nombre para el padrón público según MASK_PUBLIC_LAST_NAMES.
 * Garantiza longitud mínima >= 3 caracteres y coincidencia exacta de la primera palabra con el nombre privado.
 */
export function formatPublicParticipantName(
  fullName: string,
  maskLastNames: boolean = MASK_PUBLIC_LAST_NAMES
): string {
  const clean = normalizeFullName(fullName);
  if (!maskLastNames || !clean) return clean;
  const parts = clean.split(' ');
  if (parts.length === 1) return parts[0];
  const firstPart = parts[0];
  const initials = parts
    .slice(1)
    .map((p) => {
      const ch = Array.from(p)[0] || '';
      return ch ? `${ch.toLocaleUpperCase('es-MX')}.` : '';
    })
    .filter(Boolean)
    .join(' ');
  const masked = `${firstPart} ${initials}`.trim();
  return masked.length >= 3 ? masked : clean;
}

/**
 * Única fuente de verdad para generar nombre privado y nombre público garantizando
 * compatibilidad estricta con la regla `validatePublicRosterMatch` (misma primera palabra).
 */
export function buildParticipantNames(
  input: NameBuildInput,
  maskLastNames: boolean = MASK_PUBLIC_LAST_NAMES
): { privateName: string; publicName: string } {
  const privateName = normalizeFullName(input);
  const publicName = formatPublicParticipantName(privateName, maskLastNames);
  return { privateName, publicName };
}

/**
 * Prepara la entrada sanitizada para `/participantes_publicos`.
 * Para menores (< 18 años) omite por completo el campo `edad` (deja únicamente `rangoEdad`).
 */
export function toPublicParticipantPayload(
  participant: Omit<Participant, 'id'>,
  maskLastNames: boolean = MASK_PUBLIC_LAST_NAMES,
  eventFechaIso: string = DEFAULT_EVENT_ISO
): Omit<PublicParticipant, 'id'> {
  const age = calculateAgeAtTournament(participant.fechaNacimiento, eventFechaIso);
  const { publicName } = buildParticipantNames(participant.nombre, maskLastNames);
  const payload: Omit<PublicParticipant, 'id'> = {
    folio: participant.folio,
    nombre: publicName,
    categoria: normalizeCategory(participant.categoria),
    esAficionado: Boolean(participant.esAficionado),
    esFemenil: Boolean(participant.esFemenil),
    estatusPago: participant.estatusPago,
    rangoEdad: getAgeRangeLabel(age),
    fechaRegistro: participant.fechaRegistro,
  };
  if (age !== null && age >= MINOR_CONSENT_AGE && age <= 110) {
    payload.edad = age;
  }
  return payload;
}

const FOLIO_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/**
 * Genera un folio criptográfico impredecible de 6 caracteres sin ambigüedad.
 */
export function generateSecureFolio(length = 6, prefix: 'PAVO' | 'ESPERA' = 'PAVO'): string {
  const bytes = new Uint8Array(length);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    throw new Error('Entorno sin generador criptográfico seguro para generar folio.');
  }
  let code = '';
  for (let i = 0; i < length; i++) {
    code += FOLIO_ALPHABET[bytes[i] % FOLIO_ALPHABET.length];
  }
  return `${prefix}-${code}`;
}

/**
 * Valida que una URL externa use exclusivamente https:// (opcionalmente '#' para "sin enlace").
 */
export function safeHttpUrl(
  rawUrl: string | undefined | null,
  options: { allowHash?: boolean; allowHttp?: boolean } = {}
): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (options.allowHash && trimmed === '#') return '#';

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    if (options.allowHttp && parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Normaliza teléfono a 10 dígitos (+52) y codifica texto con encodeURIComponent.
 */
export function formatWhatsAppUrl(
  rawPhone: string | undefined | null,
  message?: string
): string | null {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits || digits.length < 10 || /^0+$/.test(digits)) {
    return null;
  }
  const normalized = digits.length === 10 ? `52${digits}` : digits;
  const base = `https://wa.me/${normalized}`;
  if (!message) return base;
  return `${base}?text=${encodeURIComponent(message)}`;
}

/**
 * Neutraliza inyección de fórmulas en Excel/CSV cuando una celda comienza con =, +, -, @, tab o CR.
 */
export function sanitizeSpreadsheetCell(value: unknown): string | number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  if (typeof value === 'boolean') {
    return value ? 'Sí' : 'No';
  }
  const str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str.trimStart())) {
    return `'${str}`;
  }
  return str;
}

export function normalizeEmailKey(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizeWhatsappKey(whatsapp: string): string {
  const digits = whatsapp.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('52')) {
    return digits.slice(2);
  }
  return digits;
}

export function normalizePersonName(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Calcula hash SHA-256 hexadecimal en minúsculas usando Web Crypto API.
 */
export async function sha256Hex(input: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Tu navegador no soporta cifrado Web Crypto requerido para validar duplicados.');
  }
  const data = new TextEncoder().encode(input);
  const hashBuffer = await subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface RegistrationValidationInput {
  paterno: string;
  materno: string;
  nombre: string;
  fechaNacimiento: string;
  whatsapp: string;
  correo: string;
  categoria: TournamentCategory | '';
  tieneEloFide?: boolean;
  hasReceipt: boolean;
  aceptoAviso: boolean;
  consentimientoTutor?: boolean;
  nombreTutor?: string;
  requireReceipt?: boolean;
  metodoPago?: PaymentMethod;
  efectivoRecibidoPor?: string;
  academia?: string;
}

export interface RegistrationValidationErrors {
  nombre?: string;
  fechaNacimiento?: string;
  whatsapp?: string;
  correo?: string;
  categoria?: string;
  recibo?: string;
  efectivoRecibidoPor?: string;
  academia?: string;
  privacidad?: string;
  tutor?: string;
  general?: string;
}

/**
 * Validador puro de inscripción con cortes dinámicos desde fechaIso, verificación de fechas futuras y longitudes.
 */
export function validateRegistrationInput(
  input: RegistrationValidationInput,
  eventFechaIso: string = DEFAULT_EVENT_ISO,
  todayYmd: string = new Date().toISOString().slice(0, 10),
  ageLimits?: Pick<TournamentConfig, 'edadMaxInfantil' | 'edadMaxJuvenil'>
): RegistrationValidationErrors {
  const errors: RegistrationValidationErrors = {};
  const limits = resolveAgeLimits(ageLimits);
  const cutoffs = deriveAgeCutoffs(eventFechaIso, limits.edadMaxInfantil, limits.edadMaxJuvenil);
  const namePattern = PARTICIPANT_FULL_NAME_REGEX;

  const cleanPaterno = input.paterno.trim().replace(/\s+/g, ' ');
  const cleanMaterno = input.materno.trim().replace(/\s+/g, ' ');
  const cleanNombre = input.nombre.trim().replace(/\s+/g, ' ');
  const { privateName: combined, publicName } = buildParticipantNames({
    paterno: cleanPaterno,
    materno: cleanMaterno,
    nombre: cleanNombre,
  });

  if (!cleanNombre || !cleanPaterno) {
    errors.nombre =
      'Esta pregunta es obligatoria. Por favor ingresa al menos apellido paterno y nombre.';
  } else if (cleanPaterno.length < 2 || cleanNombre.length < 2) {
    errors.nombre = 'Nombre y apellido paterno deben tener al menos 2 caracteres cada uno.';
  } else if (!namePattern.test(combined) || !namePattern.test(publicName)) {
    errors.nombre = 'El nombre solo debe contener letras, espacios, apóstrofos, guiones o puntos.';
  } else if (combined.length > 150) {
    errors.nombre = 'El nombre completo no debe exceder 150 caracteres.';
  }

  let calculatedAge: number | null = null;
  if (!input.fechaNacimiento) {
    errors.fechaNacimiento = 'Esta pregunta es obligatoria.';
  } else if (!ISO_DATE_REGEX.test(input.fechaNacimiento) || input.fechaNacimiento > todayYmd) {
    errors.fechaNacimiento = 'La fecha de nacimiento no puede ser futura ni tener formato inválido.';
  } else {
    calculatedAge = calculateAgeAtTournament(input.fechaNacimiento, eventFechaIso);
    const birthYear = Number(input.fechaNacimiento.split('-')[0]);
    if (
      calculatedAge === null ||
      calculatedAge < MIN_PARTICIPANT_AGE ||
      calculatedAge > MAX_PARTICIPANT_AGE ||
      birthYear < 1920
    ) {
      errors.fechaNacimiento = `Ingresa una fecha de nacimiento válida (edad entre ${MIN_PARTICIPANT_AGE} y ${MAX_PARTICIPANT_AGE} años al evento).`;
    }
  }

  const cleanWhatsapp = normalizeWhatsappKey(input.whatsapp);
  if (!input.whatsapp.trim()) {
    errors.whatsapp = 'Esta pregunta es obligatoria.';
  } else if (!PHONE_10_REGEX.test(cleanWhatsapp) || /^0+$/.test(cleanWhatsapp)) {
    errors.whatsapp =
      'El número de WhatsApp debe tener exactamente 10 dígitos válidos (ej. 6181234567).';
  }

  const cleanEmail = normalizeEmailKey(input.correo);
  if (!cleanEmail) {
    errors.correo = 'Esta pregunta es obligatoria.';
  } else if (cleanEmail.length > 100 || !EMAIL_REGEX.test(cleanEmail)) {
    errors.correo = 'Ingresa un correo electrónico con formato válido (ej. usuario@gmail.com).';
  }

  if (!input.categoria) {
    errors.categoria = 'Esta pregunta es obligatoria.';
  } else if (
    input.tieneEloFide &&
    (input.categoria === 'Infantil' || input.categoria === 'Juvenil')
  ) {
    errors.categoria =
      'Regla oficial: Las personas que cuenten con Elo FIDE deben inscribirse obligatoriamente en la categoría Libre.';
  } else if (
    calculatedAge !== null &&
    input.categoria === 'Infantil' &&
    calculatedAge > limits.edadMaxInfantil
  ) {
    const suggested = calculatedAge <= limits.edadMaxJuvenil ? 'Juvenil' : 'Libre';
    errors.categoria = `Incoherencia de edad: Para la categoría Infantil debes tener ${limits.edadMaxInfantil} años o menos cumplidos al ${cutoffs.eventDateSpanish} (edad calculada: ${calculatedAge} años). Te corresponde ${suggested} o Libre.`;
  } else if (calculatedAge !== null && input.categoria === 'Juvenil') {
    if (calculatedAge <= limits.edadMaxInfantil) {
      errors.categoria = `Incoherencia de edad: Para la categoría Juvenil debes tener entre ${limits.edadMaxInfantil + 1} y ${limits.edadMaxJuvenil} años cumplidos al ${cutoffs.eventDateSpanish} (edad calculada: ${calculatedAge} años). Te corresponde Infantil o Libre.`;
    } else if (calculatedAge > limits.edadMaxJuvenil) {
      errors.categoria = `Incoherencia de edad: Para la categoría Juvenil debes tener ${limits.edadMaxJuvenil} años o menos cumplidos al ${cutoffs.eventDateSpanish} (edad calculada: ${calculatedAge} años). Tu categoría oficial es Libre.`;
    }
  }

  const isCash = input.metodoPago === 'efectivo';
  const requireReceipt = !isCash && input.requireReceipt !== false;
  if (requireReceipt && !input.hasReceipt) {
    errors.recibo =
      'Es obligatorio subir la foto o captura de tu recibo de pago para completar la inscripción.';
  }

  if (isCash) {
    const recibidoPorErr = validateEfectivoRecibidoPor(input.efectivoRecibidoPor);
    if (recibidoPorErr) {
      errors.efectivoRecibidoPor = recibidoPorErr;
    }
  }

  const academiaErr = validateAcademia(input.academia);
  if (academiaErr) {
    errors.academia = academiaErr;
  }

  if (!input.aceptoAviso) {
    errors.privacidad =
      'Debes leer y aceptar el Aviso de Privacidad para completar la inscripción.';
  }

  if (calculatedAge !== null && calculatedAge < MINOR_CONSENT_AGE) {
    const tutorClean = (input.nombreTutor || '').trim().replace(/\s+/g, ' ');
    if (!input.consentimientoTutor || tutorClean.length < 3 || !namePattern.test(tutorClean)) {
      errors.tutor =
        'Para menores de 18 años es obligatorio indicar el nombre válido y autorización de la madre, padre o tutor.';
    }
  }

  return errors;
}

export function validateReceiptFileMeta(mimeType: string, fileSize: number): string | null {
  if (!ALLOWED_RECEIPT_MIME_TYPES.includes(mimeType as (typeof ALLOWED_RECEIPT_MIME_TYPES)[number])) {
    return 'Formato no permitido. Sube una foto JPG, PNG, WEBP o archivo PDF de tu comprobante.';
  }
  if (fileSize <= 0) {
    return 'El archivo seleccionado está vacío.';
  }
  if (fileSize > MAX_RAW_RECEIPT_BYTES) {
    return 'El archivo supera los 8 MB permitidos. Intenta con una captura más ligera.';
  }
  return null;
}

export function buildAdminReceiptLink(reciboId: string, origin = ''): string {
  const cleanOrigin = origin.replace(/\/$/, '');
  return `${cleanOrigin}/#admin-recibo=${encodeURIComponent(reciboId)}`;
}

/**
 * Heurística admin para detectar posibles duplicados por correo, WhatsApp o nombre muy similar (Sección 3.7).
 */
export function findPossibleDuplicates(
  participants: Participant[]
): Map<string, string[]> {
  const active = participants.filter((p) => !p.eliminado && p.id);
  const byEmail = new Map<string, string[]>();
  const byPhone = new Map<string, string[]>();
  const byName = new Map<string, string[]>();

  for (const p of active) {
    const id = p.id!;
    const email = normalizeEmailKey(p.correo || '');
    if (email && !email.endsWith('@eliminado.local')) {
      byEmail.set(email, [...(byEmail.get(email) || []), id]);
    }
    const phone = normalizeWhatsappKey(p.whatsapp || '');
    if (phone && !/^0+$/.test(phone)) {
      byPhone.set(phone, [...(byPhone.get(phone) || []), id]);
    }
    const nameKey = normalizePersonName(p.nombre || '');
    if (nameKey && !nameKey.startsWith('participante pavo-')) {
      byName.set(nameKey, [...(byName.get(nameKey) || []), id]);
    }
  }

  const reasons = new Map<string, string[]>();
  const pushReason = (ids: string[], label: string) => {
    if (ids.length < 2) return;
    for (const id of ids) {
      const current = reasons.get(id) || [];
      if (!current.includes(label)) {
        reasons.set(id, [...current, label]);
      }
    }
  };

  for (const ids of byEmail.values()) pushReason(ids, 'Mismo correo');
  for (const ids of byPhone.values()) pushReason(ids, 'Mismo WhatsApp');
  for (const ids of byName.values()) pushReason(ids, 'Nombre coincidente');

  return reasons;
}

export interface AdminExportParticipantRow {
  folio: string;
  nombre: string;
  categoria: string;
  edad: string;
  fechaNacimiento: string;
  academia: string;
  aficionado: string;
  femenil: string;
  whatsapp: string;
  correo: string;
  formaPago: string;
  estatusPago: string;
  asistencia: string;
  reciboEstado: string;
  reciboLink?: string;
  fechaRegistro: string;
}

export interface PublicExportParticipantRow {
  folio: string;
  nombre: string;
  categoria: string;
  edad: string;
  aficionado: string;
  femenil: string;
  estatusPago: string;
  fechaRegistro: string;
}

export function buildPublicExportRows(
  participants: PublicParticipant[]
): PublicExportParticipantRow[] {
  return participants.map((p) => ({
    folio: p.folio || 'S/F',
    nombre: p.nombre,
    categoria: normalizeCategory(p.categoria),
    edad: p.edad ? `${p.edad} años` : p.rangoEdad || '-',
    aficionado: p.esAficionado ? 'Sí' : 'No',
    femenil: p.esFemenil ? 'Sí' : 'No',
    estatusPago: p.estatusPago === 'pagado' ? 'Pagado' : 'Pendiente',
    fechaRegistro: p.fechaRegistro
      ? new Date(p.fechaRegistro).toLocaleString('es-MX', {
          dateStyle: 'short',
          timeStyle: 'short',
        })
      : '-',
  }));
}

export function buildParticipantExportRows(
  participants: Participant[],
  options: { includeAdminReceiptLinks: boolean; origin?: string; eventFechaIso?: string }
): AdminExportParticipantRow[] {
  const fechaIso = options.eventFechaIso || DEFAULT_EVENT_ISO;
  return participants.map((p) => {
    const age = calculateAgeAtTournament(p.fechaNacimiento, fechaIso);
    const hasReceipt = Boolean(p.tieneRecibo || p.reciboId);
    const row: AdminExportParticipantRow = {
      folio: p.folio || 'S/F',
      nombre: options.includeAdminReceiptLinks
        ? p.nombre
        : formatPublicParticipantName(p.nombre),
      categoria: normalizeCategory(p.categoria),
      edad: age !== null ? `${age} años` : '-',
      fechaNacimiento: options.includeAdminReceiptLinks ? p.fechaNacimiento || '-' : '-',
      academia: options.includeAdminReceiptLinks ? cleanAcademia(p.academia) || '-' : '-',
      aficionado: p.esAficionado ? 'Sí' : 'No',
      femenil: p.esFemenil ? 'Sí' : 'No',
      whatsapp: options.includeAdminReceiptLinks ? p.whatsapp : '',
      correo: options.includeAdminReceiptLinks ? p.correo : '',
      formaPago: options.includeAdminReceiptLinks ? getPaymentMethodLabel(p.metodoPago) : '-',
      estatusPago: p.estatusPago === 'pagado' ? 'Pagado' : 'Pendiente',
      asistencia: p.asistencia ? 'Presente' : 'Pendiente',
      reciboEstado: options.includeAdminReceiptLinks
        ? p.metodoPago === 'efectivo' && !hasReceipt
          ? 'Pago en efectivo'
          : hasReceipt
            ? 'Adjunto'
            : 'Sin recibo'
        : '-',
      fechaRegistro: p.fechaRegistro
        ? new Date(p.fechaRegistro).toLocaleString('es-MX', {
            dateStyle: 'short',
            timeStyle: 'short',
          })
        : '-',
    };

    if (options.includeAdminReceiptLinks) {
      row.reciboLink = p.reciboId
        ? buildAdminReceiptLink(p.reciboId, options.origin || '')
        : p.metodoPago === 'efectivo'
          ? 'Pago en efectivo'
          : 'Sin comprobante';
    }

    return row;
  });
}

/**
 * Construye filas compatibles con software de emparejamiento suizo (Swiss-Manager / Vega / Tornelo).
 */
export function buildSwissPairingRows(participants: Participant[]): Array<{
  num: number;
  name: string;
  fed: string;
  club: string;
  sex: string;
  birthYear: string;
  category: TournamentCategory;
  folio: string;
  paid: string;
}> {
  const categoryOrder = (cat: TournamentCategory) => TOURNAMENT_CATEGORIES.indexOf(cat);
  const grouped = participants
    .filter((p) => !p.eliminado)
    .slice()
    .sort((a, b) => {
      const catDiff = categoryOrder(normalizeCategory(a.categoria)) - categoryOrder(normalizeCategory(b.categoria));
      if (catDiff !== 0) return catDiff;
      return a.nombre.trim().localeCompare(b.nombre.trim(), 'es', { sensitivity: 'base' });
    });

  return grouped.map((p, idx) => ({
    num: idx + 1,
    name: p.nombre.trim(),
    fed: 'MEX',
    club: cleanAcademia(p.academia) || '',
    sex: p.esFemenil ? 'F' : '',
    birthYear: (p.fechaNacimiento || '').slice(0, 4),
    category: normalizeCategory(p.categoria),
    folio: p.folio || '',
    paid: p.estatusPago === 'pagado' ? 'SI' : 'NO',
  }));
}

export interface TournamentExportSummary {
  totalInscritos: number;
  cupoMaximo: number;
  lugaresDisponibles: number;
  totalPagados: number;
  totalPendientes: number;
  totalConRecibo: number;
  totalEfectivo: number;
  totalEfectivoPendiente: number;
  totalTransferencia: number;
  totalAsistencias: number;
  totalInfantil: number;
  totalJuvenil: number;
  totalLibre: number;
  totalAficionados: number;
  totalFemenil: number;
  recaudacionConfirmada: number;
  recaudacionEsperada: number;
}

export function buildTournamentExportSummary(
  participants: Array<Participant | PublicParticipant>,
  config: Pick<TournamentConfig, 'costo' | 'cupoMaximo'>
): TournamentExportSummary {
  const active = participants.filter((p) => !('eliminado' in p && p.eliminado));
  const totalInscritos = active.length;
  const totalPagados = active.filter((p) => p.estatusPago === 'pagado').length;
  const totalPendientes = totalInscritos - totalPagados;
  const totalConRecibo = active.filter(
    (p) => 'tieneRecibo' in p && Boolean(p.tieneRecibo || p.reciboId)
  ).length;
  const totalEfectivo = active.filter(
    (p) => 'metodoPago' in p && p.metodoPago === 'efectivo'
  ).length;
  const totalEfectivoPendiente = active.filter(
    (p) => 'metodoPago' in p && p.metodoPago === 'efectivo' && p.estatusPago !== 'pagado'
  ).length;
  const totalTransferencia = totalInscritos - totalEfectivo;
  const totalAsistencias = active.filter(
    (p) => 'asistencia' in p && Boolean(p.asistencia)
  ).length;
  const totalInfantil = active.filter(
    (p) => normalizeCategory(p.categoria) === 'Infantil'
  ).length;
  const totalJuvenil = active.filter(
    (p) => normalizeCategory(p.categoria) === 'Juvenil'
  ).length;
  const totalLibre = active.filter(
    (p) => normalizeCategory(p.categoria) === 'Libre'
  ).length;
  const totalAficionados = active.filter(
    (p) =>
      p.esAficionado ||
      p.categoria === 'Aficionados' ||
      p.categoria === 'Libre - Aficionados'
  ).length;
  const totalFemenil = active.filter((p) => p.esFemenil).length;
  const costo = Number(config.costo) || 0;

  return {
    totalInscritos,
    cupoMaximo: config.cupoMaximo,
    lugaresDisponibles: Math.max(0, config.cupoMaximo - totalInscritos),
    totalPagados,
    totalPendientes,
    totalConRecibo,
    totalEfectivo,
    totalEfectivoPendiente,
    totalTransferencia,
    totalAsistencias,
    totalInfantil,
    totalJuvenil,
    totalLibre,
    totalAficionados,
    totalFemenil,
    recaudacionConfirmada: totalPagados * costo,
    recaudacionEsperada: totalInscritos * costo,
  };
}

/**
 * Resuelve la fecha límite efectiva de inscripción.
 * Extiende únicamente los cortes originales de las 15:00 / 15:30 hrs del 19 de diciembre de 2026
 * hasta las 18:00 hrs (hora de Durango, -06:00), en sincronía con firestore.rules.
 * Cualquier otra fecha límite configurada desde el Panel Admin se respeta sin cambios.
 */
export function resolveEffectiveDeadline(
  config: Pick<TournamentConfig, 'fechaLimiteIso' | 'fechaLimite'>
): { iso: string; ms: number; label: string } {
  const rawIso = typeof config.fechaLimiteIso === 'string' ? config.fechaLimiteIso.trim() : '';
  const rawMs = rawIso ? Date.parse(rawIso) : Number.NaN;
  const isLegacyCutoff =
    !Number.isNaN(rawMs) &&
    (LEGACY_DEADLINE_TIMESTAMPS_MS as readonly number[]).includes(rawMs);

  if (isLegacyCutoff) {
    return {
      iso: EXTENDED_DEADLINE_ISO,
      ms: Date.parse(EXTENDED_DEADLINE_ISO),
      label: EXTENDED_DEADLINE_LABEL,
    };
  }

  return {
    iso: rawIso,
    ms: rawMs,
    label: typeof config.fechaLimite === 'string' ? config.fechaLimite : '',
  };
}

