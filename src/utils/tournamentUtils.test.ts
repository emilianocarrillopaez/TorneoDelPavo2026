import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCountdown,
  shuffleArray,
  calculateAgeAtTournament,
  validateRegistrationInput,
  validateReceiptFileMeta,
  buildParticipantExportRows,
  buildPublicExportRows,
  buildTournamentExportSummary,
  buildSwissPairingRows,
  generateSecureFolio,
  safeHttpUrl,
  formatWhatsAppUrl,
  sanitizeSpreadsheetCell,
  normalizeEmailKey,
  normalizeWhatsappKey,
  sha256Hex,
  formatPublicParticipantName,
  deriveAgeCutoffs,
  toPublicParticipantPayload,
  findPossibleDuplicates,
  buildParticipantNames,
  PARTICIPANT_FULL_NAME_REGEX,
  normalizeTournamentConfig,
  buildRestoredTournamentConfig,
  buildNewConvocatoriaMigrationPayload,
  isNewConvocatoriaAlreadyApplied,
  shouldShowPublicCounter,
  normalizePaymentMethod,
  getPaymentMethodLabel,
  cleanAcademia,
  validateAcademia,
  cleanEfectivoRecibidoPor,
  validateEfectivoRecibidoPor,
  normalizePersonName,
  buildGoogleCalendarUrl,
  buildEventIcsContent,
  buildEventIcsDataUri,
  formatTime12h,
  resolveSchedule,
  computePrizesTotals,
  formatPrizeSlot,
  validatePrizesTable,
  suggestCategoryForBirthdate,
  findCategoryMismatches,
} from './tournamentUtils';
import {
  getConstanciaStatusLabel,
  sanitizeConstanciaFilename,
  normalizePdfSafeText,
  buildParticipantConstanciaWhatsAppText,
  buildAdminConstanciaWhatsAppText,
  generateConstanciaPdfBytes,
  generateBatchConstanciasPdfBytes,
} from './constanciaUtils';
import {
  generateHeadersFileContent,
  getProductionSecurityHeaders,
  getPreviewHeaders,
  assertCloudflareHeaderLimits,
  CLOUDFLARE_MAX_LINE_LENGTH,
} from '../../scripts/security-headers.mjs';
import {
  validateReceiptMagicBytes,
  isSafeReceiptDataUrl,
  sanitizeReceiptFileName,
} from './receiptUtils';
import { evaluatePaymentConfig, isPlaceholderPaymentConfig } from './paymentConfig';
import { classifyAndFormatError } from './errorMessages';
import {
  DEFAULT_CONFIG,
  DEFAULT_PRIZES,
  Participant,
  PublicParticipant,
} from '../types/tournament';

test('computeCountdown calculates exact remaining days, hours, minutes, and seconds', () => {
  const target = '2026-12-19T16:00:00-06:00';
  const targetMs = Date.parse(target);
  const diffMs = ((2 * 86400) + (5 * 3600) + (14 * 60) + 33) * 1000;
  const res = computeCountdown(target, targetMs - diffMs);

  assert.equal(res.isStarted, false);
  assert.equal(res.days, 2);
  assert.equal(res.hours, 5);
  assert.equal(res.minutes, 14);
  assert.equal(res.seconds, 33);
});

test('computeCountdown handles elapsed event dates and invalid dates safely', () => {
  const target = '2026-12-19T16:00:00-06:00';
  const res = computeCountdown(target, Date.parse(target) + 60_000);

  assert.equal(res.isStarted, true);
  assert.equal(res.days, 0);
  assert.equal(res.hours, 0);
  assert.equal(res.minutes, 0);
  assert.equal(res.seconds, 0);

  const fallbackRes = computeCountdown('invalid-date', Date.parse(target) - 86_400_000);
  assert.equal(fallbackRes.days, 1);
});

test('shuffleArray preserves all items without mutating original array', () => {
  const original = ['A', 'B', 'C', 'D', 'E'];
  const shuffled = shuffleArray(original, () => 0.3);

  assert.deepEqual(original, ['A', 'B', 'C', 'D', 'E']);
  assert.equal(shuffled.length, original.length);
  assert.deepEqual([...shuffled].sort(), [...original].sort());
});

test('calculateAgeAtTournament handles exact birthday boundaries and leap year Feb 29', () => {
  // Torneo el 2026-12-19
  assert.equal(calculateAgeAtTournament('2008-12-19', '2026-12-19T16:00:00-06:00'), 18); // Cumple el día del torneo
  assert.equal(calculateAgeAtTournament('2008-12-18', '2026-12-19T16:00:00-06:00'), 18); // Un día antes
  assert.equal(calculateAgeAtTournament('2008-12-20', '2026-12-19T16:00:00-06:00'), 17); // Un día después -> menor

  assert.equal(calculateAgeAtTournament('2007-12-19', '2026-12-19T16:00:00-06:00'), 19); // Ya tiene 19 -> Libre
  assert.equal(calculateAgeAtTournament('2007-12-20', '2026-12-19T16:00:00-06:00'), 18); // Todavía 18 -> Juvenil

  // Año bisiesto: nacido el 29 de febrero de 2008
  assert.equal(calculateAgeAtTournament('2008-02-29', '2026-02-28T16:00:00-06:00'), 17);
  assert.equal(calculateAgeAtTournament('2008-02-29', '2026-03-01T16:00:00-06:00'), 18);
  assert.equal(calculateAgeAtTournament('2026-02-29', '2026-12-19T16:00:00-06:00'), null); // 2026 no es bisiesto
  assert.equal(calculateAgeAtTournament(''), null);
});

test('deriveAgeCutoffs derives dynamic legal and Juvenil cutoffs from fechaIso', () => {
  const cutoffs2026 = deriveAgeCutoffs('2026-12-19T16:00:00-06:00');
  assert.equal(cutoffs2026.fechaCorteMayoriaEdad, '2008-12-19');
  assert.equal(cutoffs2026.fechaCorteJuvenil, '2007-12-19');
  assert.equal(cutoffs2026.juvenilMinBirthYmd, '2007-12-20');

  const cutoffs2027 = deriveAgeCutoffs('2027-12-18T16:00:00-06:00');
  assert.equal(cutoffs2027.fechaCorteMayoriaEdad, '2009-12-18');
  assert.equal(cutoffs2027.fechaCorteJuvenil, '2008-12-18');
  assert.equal(cutoffs2027.juvenilMinBirthYmd, '2008-12-19');
});

test('toPublicParticipantPayload omits exact age for minors and keeps only range', () => {
  const minorPayload = toPublicParticipantPayload(
    {
      nombre: 'López Ruiz Sofía',
      fechaNacimiento: '2012-05-10',
      whatsapp: '6181234567',
      correo: 'sofia@example.com',
      categoria: 'Juvenil',
      estatusPago: 'pendiente',
      fechaRegistro: '2026-11-20T12:00:00.000Z',
      folio: 'PAVO-ABC234',
      esAficionado: false,
      esFemenil: true,
    },
    true,
    '2026-12-19T16:00:00-06:00'
  );
  assert.equal('edad' in minorPayload, false);
  assert.equal(minorPayload.rangoEdad, 'Juvenil (13–18)');
  assert.equal(minorPayload.nombre, 'López R. S.');

  const adultPayload = toPublicParticipantPayload(
    {
      nombre: 'García Pérez Ana',
      fechaNacimiento: '2008-12-19',
      whatsapp: '6181234567',
      correo: 'ana@example.com',
      categoria: 'Juvenil',
      estatusPago: 'pagado',
      fechaRegistro: '2026-11-20T12:00:00.000Z',
      folio: 'PAVO-XYZ789',
      esAficionado: false,
      esFemenil: true,
    },
    true,
    '2026-12-19T16:00:00-06:00'
  );
  assert.equal(adultPayload.edad, 18);
  assert.equal(adultPayload.rangoEdad, 'Juvenil (13–18)');
});

test('validateRegistrationInput enforces receipt, privacy notice, age coherence, Elo FIDE rule, future dates, and minor tutor consent', () => {
  const missingReceipt = validateRegistrationInput({
    paterno: 'Carrillo',
    materno: 'Páez',
    nombre: 'Emiliano',
    fechaNacimiento: '1995-05-10',
    whatsapp: '618 123-4567',
    correo: 'test@example.com',
    categoria: 'Libre',
    hasReceipt: false,
    aceptoAviso: true,
  });
  assert.ok(missingReceipt.recibo, 'Missing receipt must return validation error');
  assert.equal(missingReceipt.whatsapp, undefined, 'Spaces/hyphens should normalize to 10 digits');

  const futureDate = validateRegistrationInput(
    {
      paterno: 'Carrillo',
      materno: 'Páez',
      nombre: 'Emiliano',
      fechaNacimiento: '2028-01-01',
      whatsapp: '6181234567',
      correo: 'test@example.com',
      categoria: 'Libre',
      hasReceipt: true,
      aceptoAviso: true,
    },
    '2026-12-19T16:00:00-06:00',
    '2026-11-20'
  );
  assert.ok(futureDate.fechaNacimiento);

  const missingPrivacy = validateRegistrationInput({
    paterno: 'Carrillo',
    materno: 'Páez',
    nombre: 'Emiliano',
    fechaNacimiento: '1995-05-10',
    whatsapp: '6181234567',
    correo: 'test@example.com',
    categoria: 'Libre',
    hasReceipt: true,
    aceptoAviso: false,
  });
  assert.ok(missingPrivacy.privacidad, 'Missing privacy acceptance must return error');

  const ageMismatch = validateRegistrationInput({
    paterno: 'López',
    materno: 'Ruiz',
    nombre: 'Carlos',
    fechaNacimiento: '2000-01-01',
    whatsapp: '6181234567',
    correo: 'carlos@example.com',
    categoria: 'Juvenil',
    hasReceipt: true,
    aceptoAviso: true,
  });
  assert.ok(ageMismatch.categoria, 'Player over 18 cannot register in Juvenil');

  const minorWithoutTutor = validateRegistrationInput({
    paterno: 'López',
    materno: 'Ruiz',
    nombre: 'Sofía',
    fechaNacimiento: '2010-03-12',
    whatsapp: '6189876543',
    correo: 'sofia@example.com',
    categoria: 'Juvenil',
    hasReceipt: true,
    aceptoAviso: true,
    consentimientoTutor: false,
    nombreTutor: '',
  });
  assert.ok(minorWithoutTutor.tutor, 'Minor under 18 must provide tutor name and consent');

  const validMinor = validateRegistrationInput({
    paterno: 'López',
    materno: 'Ruiz',
    nombre: 'Sofía',
    fechaNacimiento: '2010-03-12',
    whatsapp: '6189876543',
    correo: 'sofia@example.com',
    categoria: 'Juvenil',
    hasReceipt: true,
    aceptoAviso: true,
    consentimientoTutor: true,
    nombreTutor: 'María Ruiz Pérez',
  });
  assert.deepEqual(validMinor, {});

  const minorWithFideInJuvenil = validateRegistrationInput({
    paterno: 'López',
    materno: 'Ruiz',
    nombre: 'Sofía',
    fechaNacimiento: '2010-03-12',
    whatsapp: '6189876543',
    correo: 'sofia@example.com',
    categoria: 'Juvenil',
    tieneEloFide: true,
    hasReceipt: true,
    aceptoAviso: true,
    consentimientoTutor: true,
    nombreTutor: 'María Ruiz Pérez',
  });
  assert.ok(minorWithFideInJuvenil.categoria, 'Players with Elo FIDE must register in Libre');

  const minorWithFideInLibre = validateRegistrationInput({
    paterno: 'López',
    materno: 'Ruiz',
    nombre: 'Sofía',
    fechaNacimiento: '2010-03-12',
    whatsapp: '6189876543',
    correo: 'sofia@example.com',
    categoria: 'Libre',
    tieneEloFide: true,
    hasReceipt: true,
    aceptoAviso: true,
    consentimientoTutor: true,
    nombreTutor: 'María Ruiz Pérez',
  });
  assert.deepEqual(minorWithFideInLibre, {});
});

test('isPlaceholderPaymentConfig detects missing, pending, or example payment data reliably', () => {
  assert.equal(isPlaceholderPaymentConfig(DEFAULT_CONFIG), true);
  assert.equal(evaluatePaymentConfig(DEFAULT_CONFIG).missingFields.length, 4);
  assert.ok(
    evaluatePaymentConfig({
      clabe: '012190001234567890',
      banco: 'BBVA',
      titular: 'Beneficiario pendiente',
      whatsappContacto: '6181234567',
    }).missingFields.includes('Beneficiario / Titular de la cuenta')
  );

  const partial = {
    ...DEFAULT_CONFIG,
    clabe: '012190001234567890',
    banco: 'BBVA',
    titular: 'Club de Ajedrez Don Gonzalo',
  };
  assert.equal(isPlaceholderPaymentConfig(partial), true);
  assert.deepEqual(evaluatePaymentConfig(partial).missingFields, ['WhatsApp de contacto (10 dígitos)']);

  const complete = {
    clabe: '012190001234567890',
    banco: 'BBVA México',
    titular: 'Eduardo Roqueta',
    whatsappContacto: '6181234567',
  };
  assert.equal(isPlaceholderPaymentConfig(complete), false);
});

test('normalizeTournamentConfig upgrades legacy 2.0/schedule/map/venue/prize fields and builds Android calendar links', () => {
  const { horaEntrada: _omitHoraEntrada, ...legacyBase } = DEFAULT_CONFIG;
  void _omitHoraEntrada;
  const normalized = normalizeTournamentConfig({
    ...legacyBase,
    titulo: 'Torneo del Pavo 2.0',
    edicion: 'Edición 2.0',
    fechaIso: '2026-12-19T16:30:00-06:00',
    hora: '16:30 horas (4:30 PM)',
    fechaLimiteIso: '2026-12-19T15:30:00-06:00',
    fechaLimite: 'Sábado 19 de diciembre de 2026 a las 15:30 hrs',
    referencia: 'frente a Tatuajes Durango',
    mapaUrl: 'https://maps.app.goo.gl/zk8y6hJt8R4jpUQZ8',
    sistemaCompetenciaTexto: 'Sistema Suizo a 5 rondas a ritmo rápido: 10 min + 3 s.',
    premiacionTexto: 'Más de $10,000 en premios, pavos navideños y trofeos.',
  });

  assert.equal(normalized.titulo, 'Torneo del Pavo 2026');
  assert.equal(normalized.edicion, 'Edición 2026');
  assert.equal(normalized.fechaIso, '2026-12-19T16:00:00-06:00');
  assert.equal(normalized.horaEntrada, '16:00');
  assert.equal(normalized.hora, '16:00');
  assert.equal(normalized.fechaLimiteIso, '2026-12-19T15:00:00-06:00');
  assert.equal(normalized.fechaLimite, 'Sábado 19 de diciembre de 2026 a las 15:00 hrs');
  assert.equal(normalized.referencia, 'frente a la Placita de Constitución');
  assert.equal(normalized.mapaUrl, 'https://maps.app.goo.gl/9MjG7qHJstVC2MCc6');
  assert.match(normalized.sistemaCompetenciaTexto, /5 rondas o más/);
  assert.equal(/pavos navideños|trofeos|ttifeo/i.test(normalized.premiacionTexto), false);

  // Explicit admin HH:mm times (e.g. entrance 16:00, round 1 at 16:30) are preserved verbatim
  const explicitSplit = normalizeTournamentConfig({
    ...DEFAULT_CONFIG,
    horaEntrada: '16:00',
    hora: '16:30',
  });
  assert.equal(explicitSplit.horaEntrada, '16:00');
  assert.equal(explicitSplit.hora, '16:30');

  const gcal = buildGoogleCalendarUrl(normalized);
  assert.ok(gcal.startsWith('https://calendar.google.com/calendar/render?'));
  assert.ok(gcal.includes('20261219T220000Z'));
  assert.ok(gcal.includes('Torneo+del+Pavo+2026'));

  const ics = buildEventIcsContent(normalized);
  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('DTSTART:20261219T220000Z'));
  assert.ok(ics.includes('SUMMARY:Torneo del Pavo 2026'));
  assert.ok(buildEventIcsDataUri(normalized).startsWith('data:text/calendar;charset=utf-8,'));
});

test('validateReceiptFileMeta rejects unsupported mime types and oversized files', () => {
  assert.equal(validateReceiptFileMeta('image/jpeg', 200_000), null);
  assert.equal(validateReceiptFileMeta('application/pdf', 500_000), null);
  assert.ok(validateReceiptFileMeta('text/plain', 100));
  assert.ok(validateReceiptFileMeta('image/png', 10 * 1024 * 1024));
});

test('receiptUtils validates magic bytes, safe data URLs, and file names', () => {
  assert.equal(validateReceiptMagicBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg'), true);
  assert.equal(validateReceiptMagicBytes(new Uint8Array([0x3c, 0x73, 0x76, 0x67]), 'image/jpeg'), false);

  assert.equal(
    validateReceiptMagicBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png'),
    true
  );

  assert.equal(
    validateReceiptMagicBytes(
      new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]),
      'image/webp'
    ),
    true
  );

  assert.equal(validateReceiptMagicBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46]), 'application/pdf'), true);

  assert.equal(isSafeReceiptDataUrl('data:image/jpeg;base64,/9j/4AAQ', 'image/jpeg'), true);
  assert.equal(isSafeReceiptDataUrl('data:text/html;base64,PHNjcmlwdD4=', 'image/jpeg'), false);
  assert.equal(isSafeReceiptDataUrl('https://evil.example/receipt.jpg', 'image/jpeg'), false);
  assert.equal(sanitizeReceiptFileName('../../evil/recibo?.jpg'), '.._.._evil_recibo_.jpg');
});

test('generateSecureFolio produces unpredictable 6-char folios', () => {
  const folios = new Set<string>();
  for (let i = 0; i < 40; i++) {
    const f = generateSecureFolio();
    assert.match(f, /^PAVO-[A-HJ-NP-Z2-9]{6}$/);
    folios.add(f);
  }
  assert.ok(folios.size >= 38, 'Random 6-char folios should not collide');
  assert.match(generateSecureFolio(6, 'ESPERA'), /^ESPERA-[A-HJ-NP-Z2-9]{6}$/);
});

test('safeHttpUrl and formatWhatsAppUrl block dangerous URL protocols', () => {
  assert.equal(safeHttpUrl('javascript:alert(1)'), null);
  assert.equal(safeHttpUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(safeHttpUrl('http://insecure.example.com'), null);
  assert.equal(safeHttpUrl('#', { allowHash: true }), '#');
  assert.equal(safeHttpUrl('https://maps.app.goo.gl/abc'), 'https://maps.app.goo.gl/abc');

  assert.equal(formatWhatsAppUrl('0000000000', 'hola'), null);
  assert.equal(formatWhatsAppUrl('618-123-4567', 'hola\nfolio'), 'https://wa.me/526181234567?text=hola%0Afolio');
});

test('sanitizeSpreadsheetCell neutralizes formula injection prefixes', () => {
  assert.equal(sanitizeSpreadsheetCell('=CMD|"/C calc"!A0'), '\'=CMD|"/C calc"!A0');
  assert.equal(sanitizeSpreadsheetCell('+1+1'), '\'+1+1');
  assert.equal(sanitizeSpreadsheetCell('-10'), '\'-10');
  assert.equal(sanitizeSpreadsheetCell('@SUM(A1:A2)'), '\'@SUM(A1:A2)');
  assert.equal(sanitizeSpreadsheetCell('Juan Pérez'), 'Juan Pérez');
  assert.equal(sanitizeSpreadsheetCell(200), 200);
});

test('sha256Hex and normalization helpers create deterministic duplicate hashes', async () => {
  assert.equal(normalizeEmailKey(' Test@Example.COM '), 'test@example.com');
  assert.equal(normalizeWhatsappKey('+52 (618) 123-4567'), '6181234567');
  const h1 = await sha256Hex('email:test@example.com');
  const h2 = await sha256Hex('email:test@example.com');
  assert.match(h1, /^[a-f0-9]{64}$/);
  assert.equal(h1, h2);
});

test('findPossibleDuplicates flags matching email, phone, or fuzzy accent-insensitive name', () => {
  const list: Participant[] = [
    {
      id: 'a1',
      nombre: 'García Pérez José',
      fechaNacimiento: '1995-01-01',
      whatsapp: '6181112222',
      correo: 'jose@example.com',
      categoria: 'Libre',
      estatusPago: 'pendiente',
      fechaRegistro: '2026-11-20T10:00:00Z',
      folio: 'PAVO-AAA111',
    },
    {
      id: 'a2',
      nombre: 'Garcia  Perez Jose',
      fechaNacimiento: '1995-01-01',
      whatsapp: '6189998888',
      correo: 'otro@example.com',
      categoria: 'Libre',
      estatusPago: 'pendiente',
      fechaRegistro: '2026-11-20T10:05:00Z',
      folio: 'PAVO-BBB222',
    },
    {
      id: 'a3',
      nombre: 'Luis Torres',
      fechaNacimiento: '1999-02-02',
      whatsapp: '6181112222',
      correo: 'luis@example.com',
      categoria: 'Libre',
      estatusPago: 'pagado',
      fechaRegistro: '2026-11-20T10:10:00Z',
      folio: 'PAVO-CCC333',
    },
  ];
  const dups = findPossibleDuplicates(list);
  assert.ok(dups.get('a1')?.includes('Nombre coincidente'));
  assert.ok(dups.get('a1')?.includes('Mismo WhatsApp'));
  assert.ok(dups.get('a2')?.includes('Nombre coincidente'));
  assert.ok(dups.get('a3')?.includes('Mismo WhatsApp'));
});

test('public vs admin exports and Swiss pairing export isolate PII properly', () => {
  assert.equal(formatPublicParticipantName('García Pérez Ana', true), 'García P. A.');
  assert.equal(formatPublicParticipantName('García Pérez Ana', false), 'García Pérez Ana');

  const sample: Participant[] = [
    {
      id: 'p1',
      folio: 'PAVO-1001AB',
      nombre: 'García Pérez Ana',
      fechaNacimiento: '2001-06-15',
      whatsapp: '6181112222',
      correo: 'ana@example.com',
      categoria: 'Libre',
      estatusPago: 'pagado',
      fechaRegistro: '2026-11-18T10:00:00.000Z',
      esAficionado: true,
      esFemenil: true,
      tieneRecibo: true,
      reciboId: 'rec_abc123',
      asistencia: true,
    },
  ];

  const pubSample: PublicParticipant[] = [
    {
      id: 'p1',
      folio: 'PAVO-1001AB',
      nombre: 'García P. A.',
      categoria: 'Libre',
      esAficionado: true,
      esFemenil: true,
      estatusPago: 'pagado',
      edad: 25,
      rangoEdad: 'Adulto (+18)',
      fechaRegistro: '2026-11-18T10:00:00.000Z',
    },
  ];

  const publicRows = buildPublicExportRows(pubSample);
  assert.equal('correo' in publicRows[0], false);
  assert.equal('whatsapp' in publicRows[0], false);
  assert.equal('reciboLink' in publicRows[0], false);

  const adminRows = buildParticipantExportRows(sample, {
    includeAdminReceiptLinks: true,
    origin: 'https://torneo.example.com',
  });
  assert.equal(adminRows[0].reciboLink, 'https://torneo.example.com/#admin-recibo=rec_abc123');
  assert.equal(adminRows[0].asistencia, 'Presente');

  const swiss = buildSwissPairingRows(sample);
  assert.equal(swiss[0].sex, 'F');
  assert.equal(swiss[0].birthYear, '2001');
  assert.equal(swiss[0].paid, 'SI');

  const summary = buildTournamentExportSummary(sample, { costo: 200, cupoMaximo: 100 });
  assert.equal(summary.recaudacionConfirmada, 200);
  assert.equal(summary.totalConRecibo, 1);
  assert.equal(summary.totalAsistencias, 1);
  assert.equal(summary.lugaresDisponibles, 99);
});

test('classifyAndFormatError returns actionable Spanish messages without leaking internal codes', () => {
  assert.equal(classifyAndFormatError({ code: 'resource-exhausted' }).category, 'rate-limit');
  assert.equal(classifyAndFormatError({ code: 'already-exists' }).category, 'duplicate');
  assert.equal(classifyAndFormatError({ code: 'unavailable' }).category, 'offline');
  assert.equal(classifyAndFormatError(new Error('Error de App Check')).category, 'app-check');
});

test('buildParticipantNames & validateRegistrationInput handle compound names, particles, apostrophes, hyphens, accents, and umlauts consistently', () => {
  const realWorldCases = [
    { paterno: 'De la Cruz', materno: 'Del Río', nombre: 'María José' },
    { paterno: "O'Connor", materno: 'Pérez-Soto', nombre: 'Chloë' },
    { paterno: 'Nuñez', materno: 'Müller', nombre: 'François' },
    { paterno: 'Íñiguez', materno: '', nombre: 'Ïñigo' },
    { paterno: 'López', materno: '', nombre: 'Sofía' },
  ];

  for (const c of realWorldCases) {
    const { privateName, publicName } = buildParticipantNames(c, true);
    assert.equal(
      publicName.split(' ')[0],
      privateName.split(' ')[0],
      `First word must match for rule validatePublicRosterMatch: ${privateName} vs ${publicName}`
    );
    assert.match(privateName, PARTICIPANT_FULL_NAME_REGEX);
    assert.match(publicName, PARTICIPANT_FULL_NAME_REGEX);

    const errs = validateRegistrationInput({
      ...c,
      fechaNacimiento: '1995-05-10',
      whatsapp: '6181234567',
      correo: 'jugador.prueba@example.com',
      categoria: 'Libre',
      hasReceipt: true,
      aceptoAviso: true,
    });
    assert.deepEqual(errs, {}, `Valid name should pass validation: ${privateName}`);
  }
});

test('security-headers single source of truth enforces Cloudflare Pages limits and safe CSP rules', () => {
  const headersContent = generateHeadersFileContent();
  const stats = assertCloudflareHeaderLimits(headersContent);

  assert.ok(stats.maxLineLength <= CLOUDFLARE_MAX_LINE_LENGTH);
  assert.ok(stats.ruleCount <= 100);
  assert.equal(/Cross-Origin-Opener-Policy\s*:\s*same-origin/i.test(headersContent), false);

  const prod = getProductionSecurityHeaders();
  const preview = getPreviewHeaders();

  const prodScriptSrc =
    prod['Content-Security-Policy']
      .split(';')
      .find((d) => d.trim().startsWith('script-src')) || '';
  assert.equal(prodScriptSrc.includes('unsafe-inline'), false);
  assert.equal(prodScriptSrc.includes('unsafe-eval'), false);
  assert.ok(prod['Content-Security-Policy'].includes('yogic-decoder-5lxdt.firebaseapp.com'));
  assert.ok(prod['Content-Security-Policy'].includes('upgrade-insecure-requests'));
  assert.equal(preview['Content-Security-Policy'].includes('upgrade-insecure-requests'), false);

  // Confirmar que preview y producción comparten exactamente las mismas directivas base salvo upgrade-insecure-requests
  const normalizedProd = prod['Content-Security-Policy']
    .replace('; upgrade-insecure-requests', '')
    .trim();
  assert.equal(preview['Content-Security-Policy'].trim(), normalizedProd);

  // Ajuste B y G: caché de /img/* y X-Robots-Tag en /participantes
  assert.ok(headersContent.includes('/img/*\n  Cache-Control: public, max-age=86400'));
  assert.ok(headersContent.includes('/assets/*\n  Cache-Control: public, max-age=31536000, immutable'));
  assert.ok(headersContent.includes('/participantes\n  X-Robots-Tag: noindex, nofollow'));
  assert.ok(headersContent.includes('/participantes/*\n  X-Robots-Tag: noindex, nofollow'));
});

test('site-config.mjs resolves VITE_SITE_URL > site.config.json, enforces strict validation, and rejects placeholders/trailing slashes', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { readSiteConfig, resolveSiteUrl } = await import('../../scripts/site-config.mjs');

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pavo-sitecfg-test-'));
  const configPath = path.join(tmpRoot, 'site.config.json');
  const repoConfig = readSiteConfig();
  const expectedRepoUrl = repoConfig.siteUrl || '';
  assert.ok(expectedRepoUrl.startsWith('https://'));

  try {
    fs.writeFileSync(
      configPath,
      JSON.stringify({ siteUrl: expectedRepoUrl, workerName: repoConfig.workerName }),
      'utf8'
    );

    // 1. Con variable de entorno válida -> usa la del entorno (sobrescribe site.config.json)
    assert.equal(
      resolveSiteUrl({
        strict: true,
        envSiteUrl: 'https://custom.torneopavo.mx',
        configPath,
        allowEnvFiles: false,
      }),
      'https://custom.torneopavo.mx'
    );

    // 2. Sin variable de entorno pero con site.config.json válido -> usa el archivo
    assert.equal(
      resolveSiteUrl({
        strict: true,
        envSiteUrl: undefined,
        configPath,
        allowEnvFiles: false,
      }),
      expectedRepoUrl
    );
    assert.equal(
      resolveSiteUrl({
        strict: true,
        envSiteUrl: '',
        configPath,
        allowEnvFiles: false,
      }),
      expectedRepoUrl
    );

    // 3. Sin ninguna válida en modo estricto -> falla con mensaje claro en español
    const missingConfigPath = path.join(tmpRoot, 'no-existe.json');
    assert.throws(
      () =>
        resolveSiteUrl({
          strict: true,
          envSiteUrl: undefined,
          configPath: missingConfigPath,
          allowEnvFiles: false,
        }),
      /site\.config\.json.*VITE_SITE_URL/
    );

    // 4. Con PEGA_AQUI, sin https://, con barra final, example, localhost o *.pages.dev -> falla en modo estricto
    const invalidCases = [
      'https://PEGA_AQUI.workers.dev',
      expectedRepoUrl.replace('https://', 'http://'),
      `${expectedRepoUrl}/`,
      'https://example.com',
      'https://localhost:4173',
      'https://vista-previa.pages.dev',
    ];
    for (const badUrl of invalidCases) {
      assert.throws(
        () =>
          resolveSiteUrl({
            strict: true,
            envSiteUrl: badUrl,
            configPath,
            allowEnvFiles: false,
          }),
        /Error de compilación/
      );
    }

    // También falla si site.config.json contiene valor inválido
    const badConfigPath = path.join(tmpRoot, 'bad-site.config.json');
    fs.writeFileSync(badConfigPath, JSON.stringify({ siteUrl: 'https://PEGA_AQUI.workers.dev/' }), 'utf8');
    assert.throws(
      () =>
        resolveSiteUrl({
          strict: true,
          envSiteUrl: undefined,
          configPath: badConfigPath,
          allowEnvFiles: false,
        }),
      /site\.config\.json/
    );

    // En modo no estricto de desarrollo permite http://localhost
    assert.equal(
      resolveSiteUrl({
        strict: false,
        envSiteUrl: 'http://localhost:3000',
        configPath,
        allowEnvFiles: false,
      }),
      'http://localhost:3000'
    );

    // 5. resolveFbAppId es opcional y valida formato numérico estricto
    const { resolveFbAppId } = await import('../../scripts/site-config.mjs');
    assert.equal(resolveFbAppId({ envFbAppId: undefined, configPath, allowEnvFiles: false }), undefined);
    assert.equal(
      resolveFbAppId({ envFbAppId: '123456789012345', configPath, allowEnvFiles: false }),
      '123456789012345'
    );

    const fbConfigPath = path.join(tmpRoot, 'fb-site.config.json');
    fs.writeFileSync(
      fbConfigPath,
      JSON.stringify({ siteUrl: expectedRepoUrl, workerName: repoConfig.workerName, fbAppId: '987654321098765' }),
      'utf8'
    );
    assert.equal(
      resolveFbAppId({ envFbAppId: '', configPath: fbConfigPath, allowEnvFiles: false }),
      '987654321098765'
    );

    assert.throws(
      () => resolveFbAppId({ envFbAppId: 'no-es-numero', configPath, allowEnvFiles: false }),
      /VITE_FB_APP_ID/
    );
    assert.throws(
      () => resolveFbAppId({ envFbAppId: '000000000000', configPath, allowEnvFiles: false }),
      /ceros/
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('generate-seo-files blocks forbidden internal files in public/, excludes /participantes, and real Vite build without VITE_SITE_URL outputs site.config.json URL', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { build } = await import('vite');
  const { readSiteConfigUrl } = await import('../../scripts/site-config.mjs');
  const {
    assertNoForbiddenPublicFiles,
    generateSeoAndHeaderFiles,
  } = await import('../../scripts/generate-seo-files.mjs');

  const expectedRepoUrl = readSiteConfigUrl() || '';
  assert.ok(expectedRepoUrl.startsWith('https://'));
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pavo-public-test-'));
  const tmpPublic = path.join(tmpRoot, 'public');
  const tmpOut = path.join(tmpRoot, 'dist');
  fs.mkdirSync(tmpPublic, { recursive: true });

  const prevSiteUrl = process.env.VITE_SITE_URL;
  delete process.env.VITE_SITE_URL;

  try {
    // 1. Válido con img/ y sin VITE_SITE_URL -> usa site.config.json
    fs.mkdirSync(path.join(tmpPublic, 'img'), { recursive: true });
    fs.writeFileSync(path.join(tmpPublic, 'img', 'cartel-2026.webp'), 'ok', 'utf8');
    assert.doesNotThrow(() => assertNoForbiddenPublicFiles(tmpPublic));

    const { siteUrl } = generateSeoAndHeaderFiles({ strict: true, publicDir: tmpPublic });
    assert.equal(siteUrl, expectedRepoUrl);

    const robots = fs.readFileSync(path.join(tmpPublic, 'robots.txt'), 'utf8');
    const sitemap = fs.readFileSync(path.join(tmpPublic, 'sitemap.xml'), 'utf8');
    assert.equal(robots.includes('/participantes'), false);
    assert.equal(sitemap.includes('/participantes'), false);
    assert.ok(robots.includes(`Sitemap: ${expectedRepoUrl}/sitemap.xml`));
    assert.ok(sitemap.includes(`<loc>${expectedRepoUrl}/</loc>`));

    // 2. Build real sin VITE_SITE_URL -> dist/index.html, dist/robots.txt y dist/sitemap.xml usan site.config.json
    await build({
      root: process.cwd(),
      mode: 'production',
      logLevel: 'silent',
      publicDir: tmpPublic,
      build: {
        outDir: tmpOut,
        emptyOutDir: true,
      },
    });

    const builtHtml = fs.readFileSync(path.join(tmpOut, 'index.html'), 'utf8');
    const builtRobots = fs.readFileSync(path.join(tmpOut, 'robots.txt'), 'utf8');
    const builtSitemap = fs.readFileSync(path.join(tmpOut, 'sitemap.xml'), 'utf8');
    assert.equal(builtHtml.includes('%VITE_SITE_URL%'), false);
    assert.ok(builtHtml.includes(`${expectedRepoUrl}/`));
    assert.ok(builtRobots.includes(`Sitemap: ${expectedRepoUrl}/sitemap.xml`));
    assert.ok(builtSitemap.includes(`<loc>${expectedRepoUrl}/</loc>`));

    const { assertValidShareMetaInHtml } = await import('../../scripts/verify-dist-og.mjs');
    const expectedV4Url = `${expectedRepoUrl}/img/og-convocatoria-v4.jpg`;
    assert.equal(assertValidShareMetaInHtml(builtHtml, expectedRepoUrl).expectedImageUrl, expectedV4Url);
    assert.match(builtHtml, new RegExp(`<meta[^>]*property="og:image"[^>]*content="${expectedV4Url}"`, 'i'));
    assert.match(builtHtml, new RegExp(`<meta[^>]*property="og:image:url"[^>]*content="${expectedV4Url}"`, 'i'));
    assert.match(builtHtml, new RegExp(`<meta[^>]*property="og:image:secure_url"[^>]*content="${expectedV4Url}"`, 'i'));
    assert.match(builtHtml, new RegExp(`<meta[^>]*name="twitter:image"[^>]*content="${expectedV4Url}"`, 'i'));
    assert.match(builtHtml, new RegExp(`"image":\\s*\\[\\s*"${expectedV4Url}"`, 'i'));

    // 3. Bloquea .md, .txt distinto a robots.txt, .log y carpetas aistudio/docs
    const mdFile = path.join(tmpPublic, 'nota.md');
    fs.writeFileSync(mdFile, '# secreto', 'utf8');
    assert.throws(() => assertNoForbiddenPublicFiles(tmpPublic), /nota\.md/);
    fs.unlinkSync(mdFile);

    const txtFile = path.join(tmpPublic, 'notas.txt');
    fs.writeFileSync(txtFile, 'secreto', 'utf8');
    assert.throws(() => assertNoForbiddenPublicFiles(tmpPublic), /notas\.txt/);
    fs.unlinkSync(txtFile);

    const logFile = path.join(tmpPublic, 'debug.log');
    fs.writeFileSync(logFile, 'log', 'utf8');
    assert.throws(() => assertNoForbiddenPublicFiles(tmpPublic), /debug\.log/);
    fs.unlinkSync(logFile);

    const aistudioDir = path.join(tmpPublic, 'assets', 'aistudio');
    fs.mkdirSync(aistudioDir, { recursive: true });
    assert.throws(() => assertNoForbiddenPublicFiles(tmpPublic), /aistudio/);
  } finally {
    if (prevSiteUrl === undefined) delete process.env.VITE_SITE_URL;
    else process.env.VITE_SITE_URL = prevSiteUrl;
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('check-wrangler-config reads site.config.json, enforces workerName and siteUrl coherence, and rejects every invalid configuration', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { readSiteConfig } = await import('../../scripts/site-config.mjs');
  const { validateWranglerConfig } = await import('../../scripts/check-wrangler-config.mjs');

  // 0. El repositorio real actual debe validar limpiamente usando site.config.json y wrangler.jsonc
  const realSiteCfg = readSiteConfig();
  assert.ok(realSiteCfg.workerName);
  assert.ok(realSiteCfg.siteUrl);
  const realWrangler = validateWranglerConfig(process.cwd());
  assert.equal(realWrangler.name, realSiteCfg.workerName);

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pavo-wrangler-test-'));
  const sampleWorker = 'worker-prueba-ajedrez';
  const sampleSiteUrl = `https://${sampleWorker}.subdominio-ejemplo.workers.dev`;
  const siteConfigFile = path.join(tmpRoot, 'site.config.json');
  const wranglerFile = path.join(tmpRoot, 'wrangler.jsonc');

  try {
    // 1. Falta site.config.json
    assert.throws(() => validateWranglerConfig(tmpRoot), /Falta site\.config\.json/);

    // 2. Falta workerName en site.config.json
    fs.writeFileSync(siteConfigFile, JSON.stringify({ siteUrl: sampleSiteUrl }), 'utf8');
    assert.throws(() => validateWranglerConfig(tmpRoot), /Falta "workerName"/);

    // 3. Caso exacto del error previo: siteUrl con otro nombre de Worker (no empieza con workerName.)
    fs.writeFileSync(
      siteConfigFile,
      JSON.stringify({
        siteUrl: 'https://otro-worker-distinto.subdominio-ejemplo.workers.dev',
        workerName: sampleWorker,
      }),
      'utf8'
    );
    assert.throws(() => validateWranglerConfig(tmpRoot), /Error de coherencia en site\.config\.json/);

    // 4. siteUrl que no termina en .workers.dev
    fs.writeFileSync(
      siteConfigFile,
      JSON.stringify({
        siteUrl: `https://${sampleWorker}.ejemplo.com`,
        workerName: sampleWorker,
      }),
      'utf8'
    );
    assert.throws(() => validateWranglerConfig(tmpRoot), /no termina en "\.workers\.dev"/);

    // Restaurar site.config.json válido y probar falta de wrangler.jsonc
    fs.writeFileSync(
      siteConfigFile,
      JSON.stringify({ siteUrl: sampleSiteUrl, workerName: sampleWorker }),
      'utf8'
    );
    assert.throws(() => validateWranglerConfig(tmpRoot), /Falta wrangler\.jsonc/);

    // 5. Configuración válida con comentarios JSONC y URL literal https:// (no se debe cortar como comentario)
    fs.writeFileSync(
      wranglerFile,
      `{
        // Comentario de línea https://ejemplo.com
        /* Bloque multilínea */
        "name": "${sampleWorker}",
        "compatibility_date": "2026-11-25",
        "assets": {
          "directory": "./dist",
          "not_found_handling": "single-page-application",
        },
      }`,
      'utf8'
    );
    const okConfig = validateWranglerConfig(tmpRoot);
    assert.equal(okConfig.name, sampleWorker);

    // 6. wrangler.jsonc con name distinto a workerName de site.config.json
    fs.writeFileSync(
      wranglerFile,
      JSON.stringify({
        name: 'otro-worker',
        assets: { directory: './dist', not_found_handling: 'single-page-application' },
      }),
      'utf8'
    );
    assert.throws(() => validateWranglerConfig(tmpRoot), /no coincide con "workerName"/);

    // 7. Directorio distinto de ./dist
    fs.writeFileSync(
      wranglerFile,
      JSON.stringify({
        name: sampleWorker,
        assets: { directory: './build', not_found_handling: 'single-page-application' },
      }),
      'utf8'
    );
    assert.throws(() => validateWranglerConfig(tmpRoot), /assets\.directory/);

    // 8. not_found_handling distinto de single-page-application
    fs.writeFileSync(
      wranglerFile,
      JSON.stringify({
        name: sampleWorker,
        assets: { directory: './dist', not_found_handling: '404-page' },
      }),
      'utf8'
    );
    assert.throws(() => validateWranglerConfig(tmpRoot), /not_found_handling/);

    // 9. Presencia de "main"
    fs.writeFileSync(
      wranglerFile,
      JSON.stringify({
        name: sampleWorker,
        main: 'src/worker.ts',
        assets: { directory: './dist', not_found_handling: 'single-page-application' },
      }),
      'utf8'
    );
    assert.throws(() => validateWranglerConfig(tmpRoot), /"main"/);

    // 10. Existencia de dist/404.html
    fs.writeFileSync(
      wranglerFile,
      JSON.stringify({
        name: sampleWorker,
        assets: { directory: './dist', not_found_handling: 'single-page-application' },
      }),
      'utf8'
    );
    fs.mkdirSync(path.join(tmpRoot, 'dist'), { recursive: true });
    fs.writeFileSync(path.join(tmpRoot, 'dist', '404.html'), '<h1>404</h1>', 'utf8');
    assert.throws(() => validateWranglerConfig(tmpRoot), /dist\/404\.html/);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('parseJavaMajorVersion parses Java 8, 17, 21+, and invalid outputs accurately', async () => {
  const { parseJavaMajorVersion } = await import('../../scripts/run-rules-tests.mjs');

  assert.equal(parseJavaMajorVersion('openjdk version "21.0.5" 2024-10-15 LTS'), 21);
  assert.equal(parseJavaMajorVersion('java version "23.0.1" 2024-10-15'), 23);
  assert.equal(parseJavaMajorVersion('openjdk version "17.0.12" 2024-07-16'), 17);
  assert.equal(parseJavaMajorVersion('java version "1.8.0_402"'), 8);
  assert.equal(parseJavaMajorVersion(''), null);
  assert.equal(parseJavaMajorVersion('not-java-output'), null);
});

test('ci-report.mjs resets reports dir, preserves exit codes, builds concise summary, and blocks secrets', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const {
    cleanReportsDir,
    runCommandWithReport,
    buildJobSummaryMarkdown,
    writeJobSummary,
    assertSafeReportsDir,
  } = await import('../../scripts/ci-report.mjs');

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pavo-cireport-test-'));
  const reportsDir = path.join(tmpRoot, 'reports');
  try {
    // 1. cleanReportsDir limpia contenido previo y recrea subcarpetas
    fs.mkdirSync(reportsDir, { recursive: true });
    fs.writeFileSync(path.join(reportsDir, 'viejo.txt'), 'residuo', 'utf8');
    cleanReportsDir(reportsDir);
    assert.equal(fs.existsSync(path.join(reportsDir, 'viejo.txt')), false);
    assert.equal(fs.existsSync(path.join(reportsDir, 'playwright')), true);
    assert.equal(fs.existsSync(path.join(reportsDir, 'lighthouse')), true);

    // 2. runCommandWithReport guarda salida y preserva código 0 y distinto de 0
    const okRun = runCommandWithReport({
      stepName: 'echo-ok',
      outputFile: 'ok.txt',
      command: process.execPath,
      args: ['-e', 'console.log("todo bien")'],
      reportsDir,
      echo: false,
    });
    assert.equal(okRun.exitCode, 0);
    assert.match(fs.readFileSync(path.join(reportsDir, 'ok.txt'), 'utf8'), /todo bien/);

    const failRun = runCommandWithReport({
      stepName: 'fail-step',
      outputFile: 'lint.txt',
      command: process.execPath,
      args: [
        '-e',
        'for (let i = 1; i <= 55; i++) console.error("error linea " + i + " token=ghp_1234567890secreto"); process.exit(2);',
      ],
      reportsDir,
      echo: false,
    });
    assert.equal(failRun.exitCode, 2);

    // 3. Summary parsea conteos TAP, Playwright JSON, Lighthouse y recorta errores a <= 40 líneas
    fs.writeFileSync(
      path.join(reportsDir, 'unit-tests.txt'),
      '# tests 14\n# pass 14\n# fail 0\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(reportsDir, 'rules-tests.txt'),
      '# tests 34\n# pass 34\n# fail 0\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(reportsDir, 'playwright', 'results.json'),
      JSON.stringify({ stats: { expected: 6, unexpected: 0, flaky: 0, skipped: 0 } }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(reportsDir, 'audit.txt'),
      '0 vulnerabilities found\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(reportsDir, 'lighthouse', 'manifest.json'),
      JSON.stringify([
        {
          url: 'http://127.0.0.1:4173/',
          summary: { performance: 0.96, accessibility: 1, 'best-practices': 1, seo: 1 },
        },
      ]),
      'utf8'
    );

    const failSummary = buildJobSummaryMarkdown({
      jobName: 'Calidad y Pruebas',
      status: 'failure',
      reportsDir,
    });
    assert.match(failSummary, /❌ Calidad y Pruebas/);
    assert.match(failSummary, /14\/14 aprobadas/);
    assert.match(failSummary, /34\/34 aprobadas/);
    assert.match(failSummary, /6\/6 aprobadas/);
    assert.match(failSummary, /\| `\/` \| 96 \| 100 \| 100 \| 100 \|/);
    assert.equal(failSummary.includes('ghp_1234567890secreto'), false);
    assert.equal(failSummary.includes('error linea 15 '), false);
    assert.ok(failSummary.includes('error linea 16 '));
    assert.ok(failSummary.includes('error linea 55 '));

    const stepSummaryFile = path.join(tmpRoot, 'github_step_summary.md');
    writeJobSummary({
      jobName: 'Calidad y Pruebas',
      status: 'success',
      reportsDir,
      stepSummaryPath: stepSummaryFile,
    });
    assert.match(fs.readFileSync(path.join(reportsDir, 'resumen.md'), 'utf8'), /✅ Calidad y Pruebas/);
    assert.match(fs.readFileSync(stepSummaryFile, 'utf8'), /✅ Calidad y Pruebas/);

    // 4. assertSafeReportsDir bloquea tokens, .env y comprobantes base64
    // Limpiamos lint.txt que contenía ghp_ sintético de prueba arriba antes de validar
    fs.unlinkSync(path.join(reportsDir, 'lint.txt'));
    assert.doesNotThrow(() => assertSafeReportsDir(reportsDir));

    fs.writeFileSync(path.join(reportsDir, '.env.leak'), 'SECRET=1', 'utf8');
    assert.throws(() => assertSafeReportsDir(reportsDir), /\.env\.leak/);
    fs.unlinkSync(path.join(reportsDir, '.env.leak'));

    fs.writeFileSync(
      path.join(reportsDir, 'fuga.txt'),
      'payload=data:image/png;base64,iVBORw0KGgoAAAANS',
      'utf8'
    );
    assert.throws(() => assertSafeReportsDir(reportsDir), /comprobante base64/);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('cleanup-old-artifacts.mjs filters only older completed reportes-* artifacts and mocks API cleanup safely', async () => {
  const { selectArtifactsToDelete, selectRunsToDelete, runCleanup } = await import(
    '../../scripts/cleanup-old-artifacts.mjs'
  );

  const artifacts = [
    { id: 1, name: 'reportes-calidad', created_at: '2026-11-24T10:00:00Z', workflow_run: { id: 100 } },
    { id: 2, name: 'reportes-e2e', created_at: '2026-11-24T10:05:00Z', workflow_run: { id: 100 } },
    { id: 3, name: 'backup-manual', created_at: '2026-11-24T09:00:00Z', workflow_run: { id: 99 } },
    { id: 4, name: 'reportes-calidad', created_at: '2026-11-25T09:50:00Z', workflow_run: { id: 150 } },
    { id: 5, name: 'reportes-calidad', created_at: '2026-11-25T10:01:00Z', workflow_run: { id: 200 } },
    { id: 6, name: 'reportes-reglas', created_at: '2026-11-25T10:02:00Z', workflow_run: { id: 201 } },
  ];

  const selected = selectArtifactsToDelete({
    artifacts,
    currentRunId: 200,
    currentRunStartedAt: '2026-11-25T10:00:00Z',
    activeRunIds: new Set(['150']),
  });

  // Solo 1 y 2 deben borrarse (3 no tiene prefijo reportes-, 4 está activo, 5 es actual, 6 es posterior)
  assert.deepEqual(
    selected.map((a) => a.id),
    [1, 2]
  );

  // selectRunsToDelete conserva actual (200) y la última completada (180), borrando 120 y 100
  const runs = [
    { id: 200, status: 'in_progress', created_at: '2026-11-25T10:00:00Z' },
    { id: 190, status: 'queued', created_at: '2026-11-25T09:55:00Z' },
    { id: 180, status: 'completed', created_at: '2026-11-25T09:00:00Z' },
    { id: 120, status: 'completed', created_at: '2026-11-24T18:00:00Z' },
    { id: 100, status: 'completed', created_at: '2026-11-24T10:00:00Z' },
  ];
  assert.deepEqual(
    selectRunsToDelete({ runs, currentRunId: 200 }).map((r) => r.id),
    [120, 100]
  );

  // Simulación completa de runCleanup con fetch mockeado (sin llamadas de red reales)
  const originalFetch = globalThis.fetch;
  const deletedUrls: string[] = [];
  const prevEnv = {
    GITHUB_REPOSITORY: process.env.GITHUB_REPOSITORY,
    GITHUB_RUN_ID: process.env.GITHUB_RUN_ID,
    GITHUB_TOKEN: process.env.GITHUB_TOKEN,
    CLEANUP_OLD_RUNS: process.env.CLEANUP_OLD_RUNS,
    GITHUB_STEP_SUMMARY: process.env.GITHUB_STEP_SUMMARY,
  };

  process.env.GITHUB_REPOSITORY = 'org/repo';
  process.env.GITHUB_RUN_ID = '200';
  process.env.GITHUB_TOKEN = 'fake-test-token';
  process.env.CLEANUP_OLD_RUNS = 'false';
  delete process.env.GITHUB_STEP_SUMMARY;

  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    if (init?.method === 'DELETE') {
      deletedUrls.push(u);
      return new Response(null, { status: 204 });
    }
    if (u.endsWith('/actions/runs/200')) {
      return new Response(
        JSON.stringify({ id: 200, workflow_id: 77, run_started_at: '2026-11-25T10:00:00Z' }),
        { status: 200 }
      );
    }
    if (u.includes('/actions/runs?status=in_progress')) {
      return new Response(JSON.stringify({ workflow_runs: [{ id: 150 }] }), { status: 200 });
    }
    if (u.includes('/actions/runs?status=')) {
      return new Response(JSON.stringify({ workflow_runs: [] }), { status: 200 });
    }
    if (u.includes('/actions/artifacts')) {
      return new Response(JSON.stringify({ artifacts }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  }) as typeof fetch;

  try {
    const res = await runCleanup({ dryRun: false });
    assert.equal(res.deletedArtifacts, 2);
    assert.equal(res.deletedRuns, 0);
    assert.deepEqual(deletedUrls, [
      'https://api.github.com/repos/org/repo/actions/artifacts/1',
      'https://api.github.com/repos/org/repo/actions/artifacts/2',
    ]);

    // Manejo elegante si GitHub responde 403 (ej. PR sin permiso actions:write)
    globalThis.fetch = (async () => new Response('Forbidden', { status: 403 })) as typeof fetch;
    const forbiddenRes = await runCleanup({ dryRun: false });
    assert.equal(forbiddenRes.deletedArtifacts, 0);
    assert.equal(forbiddenRes.status, 403);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('verify-dist-og validates public/img/og-convocatoria-v4.jpg (baseline SOF0), warns on progressive SOF2 without failing, and validates share meta tags against site.config.json', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { readSiteConfigUrl } = await import('../../scripts/site-config.mjs');
  const {
    OG_IMAGE_REL_PATH,
    OG_IMAGE_MAX_BYTES,
    assertValidOgImage,
    assertValidShareMetaInHtml,
    verifyBuiltShareArtifacts,
  } = await import('../../scripts/verify-dist-og.mjs');

  // 1. La imagen real del proyecto debe ser JPEG baseline (SOF0), 1200x630 y <= 300 KB
  const realImagePath = path.resolve(process.cwd(), 'public', OG_IMAGE_REL_PATH);
  const realStats = assertValidOgImage(realImagePath);
  assert.equal(realStats.width, 1200);
  assert.equal(realStats.height, 630);
  assert.equal(realStats.marker, 'SOF0');
  assert.equal(realStats.isProgressive, false);
  assert.equal(realStats.progressiveWarning, null);
  assert.ok(realStats.bytes > 0 && realStats.bytes <= OG_IMAGE_MAX_BYTES);

  const buildSyntheticJpeg = (
    width: number,
    height: number,
    extraZeroBytes = 0,
    sofByte = 0xc0
  ) => {
    // SOI + APP0 + SOF (11 bytes) + EOI + relleno opcional
    const sof = Buffer.alloc(13);
    sof[0] = 0xff;
    sof[1] = sofByte; // SOF0 = 0xC0 (baseline), SOF2 = 0xC2 (progresivo)
    sof.writeUInt16BE(11, 2);
    sof[4] = 8; // precision
    sof.writeUInt16BE(height, 5);
    sof.writeUInt16BE(width, 7);
    sof[9] = 3; // components
    return Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00]),
      sof,
      Buffer.from([0xff, 0xd9]),
      Buffer.alloc(extraZeroBytes),
    ]);
  };

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pavo-og-test-'));
  try {
    // 2. Falla si falta el archivo
    assert.throws(
      () => assertValidOgImage(path.join(tmpRoot, 'inexistente.jpg')),
      /No se encontró la imagen obligatoria/
    );

    // 3. Falla si no es JPEG (por ejemplo PNG/WebP/SVG)
    const pngFake = path.join(tmpRoot, 'fake.png');
    fs.writeFileSync(pngFake, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    assert.throws(() => assertValidOgImage(pngFake), /no es un archivo JPEG válido/);

    // 4. Falla si tiene dimensiones distintas a 1200x630
    const wrongSizeJpg = path.join(tmpRoot, 'wrong-dims.jpg');
    fs.writeFileSync(wrongSizeJpg, buildSyntheticJpeg(800, 1111));
    assert.throws(() => assertValidOgImage(wrongSizeJpg), /mide 800×1111 px.*1200×630/);

    // 5. Falla si excede 300 KB
    const tooHeavyJpg = path.join(tmpRoot, 'heavy.jpg');
    fs.writeFileSync(tooHeavyJpg, buildSyntheticJpeg(1200, 630, OG_IMAGE_MAX_BYTES + 10));
    assert.throws(() => assertValidOgImage(tooHeavyJpg), /supera el máximo permitido de 300 KB/);

    // 5b. Si un JPEG es progresivo (SOF2), advierte en español SIN fallar
    const progressiveJpg = path.join(tmpRoot, 'prog.jpg');
    fs.writeFileSync(progressiveJpg, buildSyntheticJpeg(1200, 630, 0, 0xc2));
    const warnings: string[] = [];
    const origWarn = console.warn;
    console.warn = (msg: unknown) => {
      warnings.push(String(msg));
    };
    try {
      const progStats = assertValidOgImage(progressiveJpg);
      assert.equal(progStats.isProgressive, true);
      assert.equal(progStats.marker, 'SOF2');
      assert.match(progStats.progressiveWarning || '', /Advertencia:.*progresivo.*SOF2/);
      assert.equal(warnings.length, 1);
    } finally {
      console.warn = origWarn;
    }

    // 6. Valida HTML compilado coherente con site.config.json
    const siteUrl = readSiteConfigUrl() || '';
    assert.ok(siteUrl.startsWith('https://'));
    const expectedImg = `${siteUrl}/${OG_IMAGE_REL_PATH}`;
    const validHtml = `<!doctype html><html><head>
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content="Club de Ajedrez Don Gonzalo" />
      <meta property="og:locale" content="es_MX" />
      <meta property="og:url" content="${siteUrl}/" />
      <meta property="og:title" content="Torneo del Pavo 2026 · Club de Ajedrez Don Gonzalo" />
      <meta property="og:description" content="Torneo del Pavo 2026 · Sábado 19 de diciembre, 4:00 PM · Corredor Constitución, Durango." />
      <meta property="og:image" content="${expectedImg}" />
      <meta property="og:image:url" content="${expectedImg}" />
      <meta property="og:image:secure_url" content="${expectedImg}" />
      <meta property="og:image:type" content="image/jpeg" />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content="Cartel del Torneo del Pavo 2026" />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:url" content="${siteUrl}/" />
      <meta name="twitter:title" content="Torneo del Pavo 2026 · Club de Ajedrez Don Gonzalo" />
      <meta name="twitter:description" content="Torneo del Pavo 2026 · Sábado 19 de diciembre, 4:00 PM · Corredor Constitución, Durango." />
      <meta name="twitter:image" content="${expectedImg}" />
      <meta name="twitter:image:alt" content="Cartel del Torneo del Pavo 2026" />
      <script id="sports-event-jsonld" type="application/ld+json">{"@type":"SportsEvent","image":["${expectedImg}"]}</script>
    </head></html>`;
    assert.equal(assertValidShareMetaInHtml(validHtml, siteUrl).expectedImageUrl, expectedImg);

    // 7. Rechaza og:image duplicada, localhost, *.pages.dev, imágenes antiguas (v2/v3) o twitter:image distinta
    const dupHtml = validHtml.replace(
      '<meta name="twitter:card"',
      `<meta property="og:image" content="${expectedImg}" />\n<meta name="twitter:card"`
    );
    assert.throws(() => assertValidShareMetaInHtml(dupHtml, siteUrl), /exactamente 1 etiqueta "og:image"/);

    const localhostHtml = validHtml.replaceAll(siteUrl, 'https://localhost:3000');
    assert.throws(() => assertValidShareMetaInHtml(localhostHtml, siteUrl), /dominio o imagen prohibida/);

    const pagesDevHtml = validHtml.replaceAll(siteUrl, 'https://vista-previa.pages.dev');
    assert.throws(() => assertValidShareMetaInHtml(pagesDevHtml, siteUrl), /dominio o imagen prohibida/);

    const v3Html = validHtml.replaceAll('og-convocatoria-v4.jpg', 'og-convocatoria-v3.jpg');
    assert.throws(() => assertValidShareMetaInHtml(v3Html, siteUrl), /dominio o imagen prohibida/);

    const v2Html = validHtml.replaceAll('og-convocatoria-v4.jpg', 'og-convocatoria-v2.jpg');
    assert.throws(() => assertValidShareMetaInHtml(v2Html, siteUrl), /dominio o imagen prohibida/);

    const mismatchTwitterHtml = validHtml.replace(
      `<meta name="twitter:image" content="${expectedImg}" />`,
      `<meta name="twitter:image" content="${siteUrl}/img/otra.jpg" />`
    );
    assert.throws(() => assertValidShareMetaInHtml(mismatchTwitterHtml, siteUrl), /twitter:image/);

    // 8. verifyBuiltShareArtifacts valida un directorio dist/ simulado con la imagen real
    const fakeDist = path.join(tmpRoot, 'dist');
    fs.mkdirSync(path.join(fakeDist, 'img'), { recursive: true });
    fs.copyFileSync(realImagePath, path.join(fakeDist, OG_IMAGE_REL_PATH));
    fs.writeFileSync(path.join(fakeDist, 'index.html'), validHtml, 'utf8');
    const verified = verifyBuiltShareArtifacts({
      distDir: fakeDist,
      expectedSiteUrl: siteUrl,
      expectedFbAppId: undefined,
    });
    assert.equal(verified.expectedImageUrl, expectedImg);
    assert.equal(verified.imageStats.width, 1200);
    assert.equal(verified.imageStats.height, 630);
    assert.equal(verified.imageStats.isProgressive, false);

    // 9. Valida fb:app_id cuando está configurado y rechaza duplicados o vacíos
    const withFbAppId = validHtml.replace(
      '<meta property="og:locale" content="es_MX" />',
      '<meta property="og:locale" content="es_MX" />\n      <meta property="fb:app_id" content="123456789012345" />'
    );
    assert.equal(
      assertValidShareMetaInHtml(withFbAppId, siteUrl, { expectedFbAppId: '123456789012345' }).expectedImageUrl,
      expectedImg
    );
    const emptyFbAppId = validHtml.replace(
      '<meta property="og:locale" content="es_MX" />',
      '<meta property="og:locale" content="es_MX" />\n      <meta property="fb:app_id" content="" />'
    );
    assert.throws(() => assertValidShareMetaInHtml(emptyFbAppId, siteUrl), /fb:app_id.*inválida/);
    assert.throws(
      () => assertValidShareMetaInHtml(validHtml, siteUrl, { expectedFbAppId: '123456789012345' }),
      /falta la etiqueta "fb:app_id"/
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('shareUtils builds canonical share payload, handles navigator.share outcomes, and builds safe social fallback links', async () => {
  const {
    DEFAULT_PUBLIC_SHARE_URL,
    buildTournamentSharePayload,
    buildSocialShareLinks,
    canUseNativeShare,
    executeNativeShare,
    formatClipboardShareText,
    resolvePublicShareUrl,
  } = await import('./shareUtils');

  // 1. Resolución segura de URL canónica (prioriza env > origin > fallback oficial)
  assert.equal(
    resolvePublicShareUrl({
      envSiteUrl: 'https://torneodelpavo2026.clubdongonzalo.workers.dev',
      windowOrigin: 'http://localhost:3000',
    }),
    'https://torneodelpavo2026.clubdongonzalo.workers.dev/'
  );
  assert.equal(
    resolvePublicShareUrl({
      envSiteUrl: '',
      windowOrigin: 'http://localhost:3000',
    }),
    'http://localhost:3000/'
  );
  assert.equal(
    resolvePublicShareUrl({
      customUrl: 'javascript:alert(1)',
      envSiteUrl: '',
      windowOrigin: '',
    }),
    DEFAULT_PUBLIC_SHARE_URL
  );

  // 2. Payload personalizado con datos del torneo
  const payload = buildTournamentSharePayload(DEFAULT_CONFIG, {
    envSiteUrl: 'https://torneodelpavo2026.clubdongonzalo.workers.dev',
    text: '¡Acompáñame en el Torneo del Pavo 2026 en Durango!',
  });
  assert.equal(payload.title, 'Torneo del Pavo 2026 · Club de Ajedrez Don Gonzalo');
  assert.equal(payload.text, '¡Acompáñame en el Torneo del Pavo 2026 en Durango!');
  assert.equal(payload.url, 'https://torneodelpavo2026.clubdongonzalo.workers.dev/');

  const defaultMsgPayload = buildTournamentSharePayload(DEFAULT_CONFIG, {
    envSiteUrl: 'https://torneodelpavo2026.clubdongonzalo.workers.dev',
  });
  assert.match(defaultMsgPayload.text, /Torneo del Pavo 2026/);
  assert.match(defaultMsgPayload.text, /Club de Ajedrez Don Gonzalo/);
  assert.match(defaultMsgPayload.text, /\$200 MXN/);
  assert.equal(defaultMsgPayload.text.includes('..'), false);

  // 3. Ejecución de navigator.share: éxito, cancelación (AbortError), error y no soportado
  let capturedData: ShareData | null = null;
  const mockNavSuccess = {
    canShare: () => true,
    share: async (data: ShareData) => {
      capturedData = data;
    },
  };
  assert.equal(canUseNativeShare(mockNavSuccess, payload), true);
  assert.deepEqual(await executeNativeShare(payload, mockNavSuccess), { status: 'shared' });
  assert.deepEqual(capturedData, payload);

  const mockNavAbort = {
    share: async () => {
      const err = new Error('User cancelled');
      err.name = 'AbortError';
      throw err;
    },
  };
  assert.deepEqual(await executeNativeShare(payload, mockNavAbort), { status: 'aborted' });

  const mockNavBlocked = {
    share: async () => {
      const err = new Error('Permission denied');
      err.name = 'NotAllowedError';
      throw err;
    },
  };
  assert.deepEqual(await executeNativeShare(payload, mockNavBlocked), {
    status: 'error',
    errorName: 'NotAllowedError',
  });

  assert.equal(canUseNativeShare(null, payload), false);
  assert.deepEqual(await executeNativeShare(payload, {}), { status: 'unsupported' });

  // 4. Enlaces de respaldo para redes sociales y texto de portapapeles
  const links = buildSocialShareLinks(payload);
  assert.ok(links.whatsapp.startsWith('https://wa.me/?text='));
  assert.ok(links.facebook.startsWith('https://www.facebook.com/sharer/sharer.php?u='));
  assert.ok(links.x.startsWith('https://twitter.com/intent/tweet?text='));
  assert.equal(links.instagram, 'https://www.instagram.com/');
  assert.ok(decodeURIComponent(links.whatsapp).includes(payload.text));
  assert.ok(decodeURIComponent(links.whatsapp).includes(payload.url));

  const clip = formatClipboardShareText(payload);
  assert.ok(clip.includes(payload.title));
  assert.ok(clip.includes(payload.text));
  assert.ok(clip.includes(payload.url));
});

test('shouldShowPublicCounter, normalizeTournamentConfig and buildRestoredTournamentConfig handle new settings safely', () => {
  // Defaults seguros (pago efectivo apagado por defecto, contador visible, concepto <= 500)
  const expectedDefaultConcepto =
    'Escribe en el concepto PAVO- + tu primer nombre + la primera letra de tu apellido materno, todo en MAYÚSCULAS y sin espacios.\nEjemplo: Emiliano Carrillo P. → PAVO-EMILIANOP';
  assert.equal(DEFAULT_CONFIG.mostrarContadorPublico, true);
  assert.equal(DEFAULT_CONFIG.permitirPagoEfectivo, false);
  assert.equal(DEFAULT_CONFIG.conceptoTransferencia, expectedDefaultConcepto);

  // Visibilidad del contador público
  assert.equal(shouldShowPublicCounter(undefined), true);
  assert.equal(shouldShowPublicCounter({ mostrarContadorPublico: true }), true);
  assert.equal(shouldShowPublicCounter({ mostrarContadorPublico: false }), false);

  // Config antigua sin nuevos campos recibe defaults en memoria
  const legacyNormalized = normalizeTournamentConfig({
    ...DEFAULT_CONFIG,
    mostrarContadorPublico: undefined,
    permitirPagoEfectivo: undefined,
    indicacionesEfectivo: undefined,
    conceptoTransferencia: undefined,
  });
  assert.equal(legacyNormalized.mostrarContadorPublico, true);
  assert.equal(legacyNormalized.permitirPagoEfectivo, false);
  assert.equal(legacyNormalized.conceptoTransferencia, expectedDefaultConcepto);

  // Restauración respeta datos bancarios y ajustes nuevos existentes
  const restored = buildRestoredTournamentConfig(
    {
      banco: 'BBVA Real',
      titular: 'Club Real',
      clabe: '012190001234567890',
      whatsappContacto: '6185550199',
      mostrarContadorPublico: false,
      permitirPagoEfectivo: true,
      indicacionesEfectivo: 'Pagar en recepción',
      conceptoTransferencia: 'PAVO 2026 ESPECIAL',
      indicacionesPago: 'Indicaciones personalizadas',
    },
    true
  );
  assert.equal(restored.banco, 'BBVA Real');
  assert.equal(restored.mostrarContadorPublico, false);
  assert.equal(restored.permitirPagoEfectivo, true);
  assert.equal(restored.indicacionesEfectivo, 'Pagar en recepción');
  assert.equal(restored.conceptoTransferencia, 'PAVO 2026 ESPECIAL');
  assert.equal(restored.indicacionesPago, 'Indicaciones personalizadas');
});

test('cash vs transfer validation disables receipt requirement on cash and validates efectivoRecibidoPor', () => {
  const baseInput = {
    paterno: 'López',
    materno: 'Díaz',
    nombre: 'Sofía',
    fechaNacimiento: '1998-05-10',
    whatsapp: '6181234567',
    correo: 'sofia@example.com',
    categoria: 'Libre' as const,
    hasReceipt: false,
    aceptoAviso: true,
  };

  // Transferencia sin recibo -> exige comprobante
  const transferErrs = validateRegistrationInput(
    { ...baseInput, metodoPago: 'transferencia' },
    '2026-12-19T16:00:00-06:00',
    '2026-12-01'
  );
  assert.ok(transferErrs.recibo);

  // Efectivo sin recibo -> no exige comprobante
  const cashOkErrs = validateRegistrationInput(
    { ...baseInput, metodoPago: 'efectivo', efectivoRecibidoPor: 'Comité Organizador' },
    '2026-12-19T16:00:00-06:00',
    '2026-12-01'
  );
  assert.equal(cashOkErrs.recibo, undefined);
  assert.equal(cashOkErrs.efectivoRecibidoPor, undefined);

  // efectivoRecibidoPor inválido
  const cashBadErrs = validateRegistrationInput(
    { ...baseInput, metodoPago: 'efectivo', efectivoRecibidoPor: 'Tesorero <123>' },
    '2026-12-19T16:00:00-06:00',
    '2026-12-01'
  );
  assert.ok(cashBadErrs.efectivoRecibidoPor);
  assert.equal(cleanEfectivoRecibidoPor('  Ana   Pérez  '), 'Ana Pérez');
  assert.equal(cleanEfectivoRecibidoPor('   '), undefined);
  assert.ok(validateEfectivoRecibidoPor('A'.repeat(81)));
  assert.equal(normalizePaymentMethod(undefined), 'transferencia');
  assert.equal(normalizePaymentMethod('efectivo'), 'efectivo');
  assert.equal(getPaymentMethodLabel(undefined), 'Transferencia');
  assert.equal(getPaymentMethodLabel('efectivo'), 'Efectivo');
});

test('constanciaUtils formats status labels, filenames, WhatsApp messages, and generates valid single & multi-page PDFs with and without academia', async () => {
  assert.equal(
    getConstanciaStatusLabel({ estatusPago: 'pendiente', metodoPago: 'transferencia' }),
    'Pago en revisión (transferencia)'
  );
  assert.equal(
    getConstanciaStatusLabel({ estatusPago: 'pendiente', metodoPago: 'efectivo' }),
    'Pago en efectivo pendiente de confirmar'
  );
  assert.equal(
    getConstanciaStatusLabel({ estatusPago: 'pagado', metodoPago: 'efectivo' }),
    'Pago confirmado'
  );

  assert.equal(sanitizeConstanciaFilename('PAVO-ABC123'), 'constancia-PAVO-ABC123.pdf');
  assert.equal(sanitizeConstanciaFilename(' ../evil folio/ '), 'constancia-EVIL-FOLIO.pdf');
  assert.equal(normalizePdfSafeText('José\nÑoño\t🏆'), 'José Ñoño');

  const pWithAcad: Participant = {
    folio: 'PAVO-PDF001',
    nombre: 'Martínez Solís Sofía',
    fechaNacimiento: '1999-03-14',
    whatsapp: '6181234567',
    correo: 'sofia@example.com',
    categoria: 'Libre',
    estatusPago: 'pendiente',
    metodoPago: 'efectivo',
    academia: 'Academia Alfil Durango',
    fechaRegistro: '2026-12-01T18:00:00.000Z',
  };
  const pWithoutAcad: Participant = {
    folio: 'PAVO-PDF002',
    nombre: 'Gómez Pérez Luis ♟️',
    fechaNacimiento: '2010-08-20',
    whatsapp: '6187654321',
    correo: 'luis@example.com',
    categoria: 'Juvenil',
    estatusPago: 'pagado',
    metodoPago: 'transferencia',
    fechaRegistro: '2026-12-01T18:10:00.000Z',
  };

  const partWa = buildParticipantConstanciaWhatsAppText(pWithAcad, DEFAULT_CONFIG);
  assert.match(partWa, /PAVO-PDF001/);
  assert.match(partWa, /Pago en efectivo pendiente de confirmar/);

  const adminWa = buildAdminConstanciaWhatsAppText(pWithoutAcad, DEFAULT_CONFIG);
  assert.match(adminWa, /PAVO-PDF002/);
  assert.match(adminWa, /Pago confirmado/);

  const singlePdf = await generateConstanciaPdfBytes(pWithAcad, DEFAULT_CONFIG);
  assert.equal(Buffer.from(singlePdf.bytes.slice(0, 4)).toString('ascii'), '%PDF');
  assert.equal(singlePdf.pageCount, 1);
  assert.equal(singlePdf.fileName, 'constancia-PAVO-PDF001.pdf');

  const singleNoAcadPdf = await generateConstanciaPdfBytes(pWithoutAcad, DEFAULT_CONFIG);
  assert.equal(Buffer.from(singleNoAcadPdf.bytes.slice(0, 4)).toString('ascii'), '%PDF');
  assert.equal(singleNoAcadPdf.pageCount, 1);

  const progressLog: Array<[number, number]> = [];
  const batchPdf = await generateBatchConstanciasPdfBytes(
    [pWithAcad, pWithoutAcad, pWithAcad],
    DEFAULT_CONFIG,
    (processed, total) => progressLog.push([processed, total])
  );
  assert.equal(Buffer.from(batchPdf.bytes.slice(0, 4)).toString('ascii'), '%PDF');
  assert.equal(batchPdf.pageCount, 3);
  assert.deepEqual(progressLog.at(-1), [3, 3]);
});

test('academia cleaning, validation, accent/case-insensitive grouping, privacy omission, and formula neutralization work end-to-end', () => {
  // Limpieza: colapsa espacios y vacío no se guarda
  assert.equal(cleanAcademia('   Academia   Álfil   '), 'Academia Álfil');
  assert.equal(cleanAcademia('   \t  '), undefined);
  assert.equal(cleanAcademia(null), undefined);

  // Validación: válida vs prohibidas (1 char, 81 chars, <script>, URL, @, salto de línea)
  assert.equal(validateAcademia("Club Álfil & Rey (Durango, S.C.) - 'Norte'"), null);
  assert.equal(validateAcademia('   '), null);
  assert.ok(validateAcademia('A'));
  assert.ok(validateAcademia('A'.repeat(81)));
  assert.ok(validateAcademia('<script>alert(1)</script>'));
  assert.ok(validateAcademia('https://club.example.com'));
  assert.ok(validateAcademia('club@ejemplo.com'));
  assert.ok(validateAcademia('Linea 1\nLinea 2'));

  // Búsqueda y agrupación sin acentos ni mayúsculas
  assert.equal(normalizePersonName('Academia Alfil'), normalizePersonName('academia álfil'));
  assert.equal(normalizePersonName('  Club   Peón   Dorado '), 'club peon dorado');

  // Neutralización de fórmulas peligrosas (=cmd) y exportación segura
  assert.equal(sanitizeSpreadsheetCell('=cmd|\'/C calc\'!A0'), "'=cmd|'/C calc'!A0");
  const evilFormula = '=cmd("calc")';
  const participantEvil: Participant = {
    folio: 'PAVO-EXP001',
    nombre: 'Pérez Ana',
    fechaNacimiento: '1995-05-05',
    whatsapp: '6181112233',
    correo: 'ana@example.com',
    categoria: 'Libre',
    estatusPago: 'pendiente',
    metodoPago: 'efectivo',
    academia: evilFormula,
    fechaRegistro: '2026-12-01T12:00:00.000Z',
  };

  const swissRows = buildSwissPairingRows([participantEvil]);
  assert.equal(swissRows[0].club, evilFormula);
  assert.equal(sanitizeSpreadsheetCell(swissRows[0].club), `'${evilFormula}`);

  const adminRows = buildParticipantExportRows([participantEvil], {
    includeAdminReceiptLinks: true,
  });
  assert.equal(adminRows[0].formaPago, 'Efectivo');
  assert.equal(sanitizeSpreadsheetCell(adminRows[0].academia), `'${evilFormula}`);

  // El padrón público jamás expone academia ni método de pago
  const publicDoc = toPublicParticipantPayload(participantEvil, true, '2026-12-19T16:00:00-06:00');
  assert.equal('academia' in publicDoc, false);
  assert.equal('metodoPago' in publicDoc, false);
});

test('deriveAgeCutoffs handles exact boundaries and leap-year tournament dates', () => {
  const cutoffs2026 = deriveAgeCutoffs('2026-12-19T16:00:00-06:00', 12, 18);
  assert.equal(cutoffs2026.fechaCorteInfantil, '2013-12-19');
  assert.equal(cutoffs2026.infantilMinBirthYmd, '2013-12-20');
  assert.equal(cutoffs2026.fechaCorteJuvenil, '2007-12-19');
  assert.equal(cutoffs2026.juvenilMinBirthYmd, '2007-12-20');
  assert.equal(cutoffs2026.juvenilMaxBirthYmd, '2013-12-19');
  assert.equal(cutoffs2026.fechaCorteMayoriaEdad, '2008-12-19');

  // Birthday on/before/after tournament day
  assert.equal(calculateAgeAtTournament('2013-12-20', '2026-12-19T16:00:00-06:00'), 12);
  assert.equal(calculateAgeAtTournament('2013-12-19', '2026-12-19T16:00:00-06:00'), 13);
  assert.equal(calculateAgeAtTournament('2013-12-18', '2026-12-19T16:00:00-06:00'), 13);
  assert.equal(calculateAgeAtTournament('2007-12-20', '2026-12-19T16:00:00-06:00'), 18);
  assert.equal(calculateAgeAtTournament('2007-12-19', '2026-12-19T16:00:00-06:00'), 19);

  // Leap-year event dates clamp cleanly to Feb 28 in non-leap target years
  const leap2028 = deriveAgeCutoffs('2028-02-29T16:00:00-06:00', 12, 18);
  assert.equal(leap2028.fechaCorteInfantil, '2015-02-28');
  assert.equal(leap2028.fechaCorteJuvenil, '2009-02-28');
  assert.equal(leap2028.fechaCorteMayoriaEdad, '2010-02-28');

  const leap2032 = deriveAgeCutoffs('2032-02-29T16:00:00-06:00', 12, 18);
  assert.equal(leap2032.fechaCorteInfantil, '2019-02-28');
  assert.equal(leap2032.fechaCorteJuvenil, '2013-02-28');

  // Leap-day birthdate (2016-02-29) around 2026-02-28 / 2026-03-01 / 2026-12-19
  assert.equal(calculateAgeAtTournament('2016-02-29', '2026-02-28T16:00:00-06:00'), 9);
  assert.equal(calculateAgeAtTournament('2016-02-29', '2026-03-01T16:00:00-06:00'), 10);
  assert.equal(calculateAgeAtTournament('2016-02-29', '2026-12-19T16:00:00-06:00'), 10);
});

test('suggestCategoryForBirthdate and validateRegistrationInput enforce Infantil/Juvenil/Libre, Elo FIDE, and minor consent', () => {
  const eventIso = '2026-12-19T16:00:00-06:00';
  const today = '2026-11-01';
  const limits = { edadMaxInfantil: 12, edadMaxJuvenil: 18 };

  assert.equal(suggestCategoryForBirthdate('2017-05-01', { fechaIso: eventIso, ...limits }), 'Infantil');
  assert.equal(suggestCategoryForBirthdate('2013-12-20', { fechaIso: eventIso, ...limits }), 'Infantil');
  assert.equal(suggestCategoryForBirthdate('2013-12-19', { fechaIso: eventIso, ...limits }), 'Juvenil');
  assert.equal(suggestCategoryForBirthdate('2007-12-20', { fechaIso: eventIso, ...limits }), 'Juvenil');
  assert.equal(suggestCategoryForBirthdate('2007-12-19', { fechaIso: eventIso, ...limits }), 'Libre');
  assert.equal(
    suggestCategoryForBirthdate('2017-05-01', { fechaIso: eventIso, ...limits, tieneEloFide: true }),
    'Libre'
  );

  const base = {
    paterno: 'López',
    materno: 'Ruiz',
    nombre: 'Mateo',
    whatsapp: '6181234567',
    correo: 'mateo@example.com',
    hasReceipt: true,
    aceptoAviso: true,
  };

  // Valid Infantil with tutor
  assert.deepEqual(
    validateRegistrationInput(
      { ...base, fechaNacimiento: '2017-05-01', categoria: 'Infantil', consentimientoTutor: true, nombreTutor: 'Ana Ruiz' },
      eventIso,
      today,
      limits
    ),
    {}
  );

  // Over-age Infantil (13yo) rejected
  const overInf = validateRegistrationInput(
    { ...base, fechaNacimiento: '2013-12-19', categoria: 'Infantil', consentimientoTutor: true, nombreTutor: 'Ana Ruiz' },
    eventIso,
    today,
    limits
  );
  assert.ok(overInf.categoria);

  // Under-age Juvenil (12yo) rejected
  const underJuv = validateRegistrationInput(
    { ...base, fechaNacimiento: '2013-12-20', categoria: 'Juvenil', consentimientoTutor: true, nombreTutor: 'Ana Ruiz' },
    eventIso,
    today,
    limits
  );
  assert.ok(underJuv.categoria);

  // Valid Juvenil (15yo) with tutor
  assert.deepEqual(
    validateRegistrationInput(
      { ...base, fechaNacimiento: '2011-06-01', categoria: 'Juvenil', consentimientoTutor: true, nombreTutor: 'Ana Ruiz' },
      eventIso,
      today,
      limits
    ),
    {}
  );

  // Elo FIDE forces Libre even for a child
  const fideChildInInf = validateRegistrationInput(
    { ...base, fechaNacimiento: '2017-05-01', categoria: 'Infantil', tieneEloFide: true, consentimientoTutor: true, nombreTutor: 'Ana Ruiz' },
    eventIso,
    today,
    limits
  );
  assert.ok(fideChildInInf.categoria);

  assert.deepEqual(
    validateRegistrationInput(
      { ...base, fechaNacimiento: '2017-05-01', categoria: 'Libre', tieneEloFide: true, consentimientoTutor: true, nombreTutor: 'Ana Ruiz' },
      eventIso,
      today,
      limits
    ),
    {}
  );

  // Minor (< 18) without tutor rejected in all 3 categories
  for (const [dob, cat] of [
    ['2017-05-01', 'Infantil'],
    ['2011-06-01', 'Juvenil'],
    ['2015-03-01', 'Libre'],
  ] as const) {
    const res = validateRegistrationInput(
      { ...base, fechaNacimiento: dob, categoria: cat },
      eventIso,
      today,
      limits
    );
    assert.ok(res.tutor, `Expected tutor error for minor in ${cat}`);
  }
});

test('formatTime12h and resolveSchedule format equal and split schedules properly', () => {
  assert.equal(formatTime12h('16:00'), '4:00 p.m.');
  assert.equal(formatTime12h('09:30'), '9:30 a.m.');
  assert.equal(formatTime12h('00:15'), '12:15 a.m.');
  assert.equal(formatTime12h('12:00'), '12:00 p.m.');

  const same = resolveSchedule({
    fechaIso: '2026-12-19T16:00:00-06:00',
    horaEntrada: '16:00',
    hora: '16:00',
  });
  assert.equal(same.isSameTime, true);
  assert.equal(same.primaryLine, 'Hora de entrada e inicio: 4:00 p.m.');
  assert.equal(same.secondaryLine, null);
  assert.equal(same.singleLine, 'Hora de entrada e inicio: 4:00 p.m.');
  assert.equal(same.doorTimeIso, '2026-12-19T16:00:00-06:00');
  assert.equal(same.startDateIso, '2026-12-19T16:00:00-06:00');

  const split = resolveSchedule({
    fechaIso: '2026-12-19T16:00:00-06:00',
    horaEntrada: '16:00',
    hora: '16:30',
  });
  assert.equal(split.isSameTime, false);
  assert.equal(split.primaryLine, 'Hora de entrada: 4:00 p.m.');
  assert.equal(split.secondaryLine, 'Inicio de la primera ronda: 4:30 p.m.');
  assert.equal(split.doorTimeIso, '2026-12-19T16:00:00-06:00');
  assert.equal(split.startDateIso, '2026-12-19T16:30:00-06:00');
});

test('computePrizesTotals, formatPrizeSlot, and validatePrizesTable compute totals and hide when incomplete', () => {
  const totals = computePrizesTotals(DEFAULT_PRIZES);
  assert.equal(totals.isComplete, true);
  assert.equal(totals.total, 12000);
  assert.equal(totals.totalEfectivo, 2500);
  assert.equal(totals.totalEnPremios, 9500);
  assert.deepEqual(totals.subtotals, { infantil: 3000, juvenil: 3000, libre: 6000 });
  assert.equal(formatPrizeSlot(DEFAULT_PRIZES.libre.primero), '$2,500 en efectivo');
  assert.equal(formatPrizeSlot(DEFAULT_PRIZES.libre.segundo), '$2,000 en premios');
  assert.equal(validatePrizesTable(DEFAULT_PRIZES), null);

  // Missing / NaN slot hides total
  const incomplete = {
    ...DEFAULT_PRIZES,
    infantil: {
      ...DEFAULT_PRIZES.infantil,
      tercero: { monto: Number.NaN, tipo: 'en premios' as const },
    },
  };
  const incTotals = computePrizesTotals(incomplete);
  assert.equal(incTotals.isComplete, false);
  assert.equal(incTotals.total, null);
  assert.equal(incTotals.subtotals.infantil, null);
  assert.equal(incTotals.subtotals.libre, 6000);
  assert.ok(validatePrizesTable(incomplete));
  assert.ok(validatePrizesTable({ ...DEFAULT_PRIZES, libre: undefined }));
});

test('buildNewConvocatoriaMigrationPayload is idempotent and never touches payment or toggle fields', () => {
  const payload = buildNewConvocatoriaMigrationPayload({ fechaIso: '2026-12-19T16:30:00-06:00' });
  assert.equal(payload.horaEntrada, '16:00');
  assert.equal(payload.hora, '16:00');
  assert.equal(payload.fechaIso, '2026-12-19T16:00:00-06:00');
  assert.equal(payload.edadMaxInfantil, 12);
  assert.equal(payload.edadMaxJuvenil, 18);
  assert.equal(payload.fechaCorteInfantil, '2013-12-19');
  assert.equal(payload.fechaCorteJuvenil, '2007-12-19');
  assert.equal(payload.bolsaPremios, 'Total en premios: $12,000');

  for (const forbidden of [
    'clabe',
    'banco',
    'titular',
    'whatsappContacto',
    'cupoMaximo',
    'inscripcionesAbiertas',
    'mostrarContadorPublico',
    'permitirPagoEfectivo',
  ]) {
    assert.equal(forbidden in payload, false, `Payload must not include ${forbidden}`);
  }

  assert.equal(isNewConvocatoriaAlreadyApplied({ hora: '16:30 horas (4:30 PM)' }), false);
  assert.equal(isNewConvocatoriaAlreadyApplied(payload), true);

  // buildRestoredTournamentConfig preserves explicit new fields and upgrades legacy docs without horaEntrada
  const restoredLegacy = buildRestoredTournamentConfig(
    {
      clabe: '012190001234567890',
      banco: 'BBVA',
      titular: 'Comité Demo',
      whatsappContacto: '6185550199',
      hora: '16:30 horas (4:30 PM)',
      mostrarContadorPublico: false,
      permitirPagoEfectivo: true,
    },
    true
  );
  assert.equal(restoredLegacy.horaEntrada, '16:00');
  assert.equal(restoredLegacy.hora, '16:00');
  assert.equal(restoredLegacy.clabe, '012190001234567890');
  assert.equal(restoredLegacy.mostrarContadorPublico, false);
  assert.equal(restoredLegacy.permitirPagoEfectivo, true);
});

test('findCategoryMismatches flags out-of-range Infantil/Juvenil only, and Swiss/summary support all 3 categories', () => {
  const mk = (overrides: Partial<Participant>): Participant => ({
    id: overrides.folio || 'id',
    folio: 'PAVO-AAA222',
    nombre: 'Jugador Prueba',
    fechaNacimiento: '2000-01-01',
    whatsapp: '6181112233',
    correo: 'j@example.com',
    categoria: 'Libre',
    estatusPago: 'pagado',
    fechaRegistro: '2026-11-10T12:00:00.000Z',
    ...overrides,
  });

  const roster: Participant[] = [
    mk({ folio: 'PAVO-KID111', nombre: 'Zúñiga Ana', fechaNacimiento: '2016-05-01', categoria: 'Juvenil' }), // 10yo in Juvenil -> Infantil
    mk({ folio: 'PAVO-JUV222', nombre: 'Alonso Luis', fechaNacimiento: '2011-05-01', categoria: 'Infantil' }), // 15yo in Infantil -> Juvenil
    mk({ folio: 'PAVO-LIB333', nombre: 'Bravo Sofía', fechaNacimiento: '2017-01-01', categoria: 'Libre' }), // 9yo in Libre -> allowed
    mk({ folio: 'PAVO-DEL444', nombre: 'Castro Mario', fechaNacimiento: '2016-01-01', categoria: 'Juvenil', eliminado: true }), // soft-deleted -> skipped
    mk({ folio: 'PAVO-INF555', nombre: 'Díaz Elena', fechaNacimiento: '2015-01-01', categoria: 'Infantil' }), // 11yo in Infantil -> ok
    mk({ folio: 'PAVO-JUV666', nombre: 'Estrada Hugo', fechaNacimiento: '2010-01-01', categoria: 'Juvenil' }), // 16yo in Juvenil -> ok
  ];

  const mismatches = findCategoryMismatches(roster, DEFAULT_CONFIG);
  assert.equal(mismatches.length, 2);
  assert.deepEqual(
    mismatches.map((m) => [m.participant.folio, m.suggestedCategory]),
    [
      ['PAVO-KID111', 'Infantil'],
      ['PAVO-JUV222', 'Juvenil'],
    ]
  );

  const swiss = buildSwissPairingRows(roster);
  assert.deepEqual(
    swiss.map((r) => [r.category, r.folio]),
    [
      ['Infantil', 'PAVO-JUV222'],
      ['Infantil', 'PAVO-INF555'],
      ['Juvenil', 'PAVO-JUV666'],
      ['Juvenil', 'PAVO-KID111'],
      ['Libre', 'PAVO-LIB333'],
    ]
  );

  const summary = buildTournamentExportSummary(roster.filter((p) => !p.eliminado), DEFAULT_CONFIG);
  assert.equal(summary.totalInfantil, 2);
  assert.equal(summary.totalJuvenil, 2);
  assert.equal(summary.totalLibre, 1);
});


