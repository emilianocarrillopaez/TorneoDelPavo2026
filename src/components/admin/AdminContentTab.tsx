import React, { useState, useEffect, useRef } from 'react';
import {
  CategoryPrizes,
  DEFAULT_CONFIG,
  PrizeCategoryKey,
  PrizePlaceKey,
  PrizeType,
  TournamentConfig,
} from '../../types/tournament';
import {
  applyNewConvocatoriaMigration,
  getRawTournamentConfig,
  updateTournamentConfig,
  restoreDefaultConfigAndSponsors,
} from '../../services/tournamentService';
import {
  NewConvocatoriaMigrationPayload,
  buildEventIsoWithTime,
  buildNewConvocatoriaMigrationPayload,
  computePrizesTotals,
  deriveAgeCutoffs,
  extractTimeHHmm,
  formatCurrencyMXN,
  formatPrizeSlot,
  isNewConvocatoriaAlreadyApplied,
  resolveAgeLimits,
  resolvePrizes,
  resolveSchedule,
  safeHttpUrl,
  validateAgeLimits,
  validatePrizesTable,
} from '../../utils/tournamentUtils';
import { evaluatePaymentConfig } from '../../utils/paymentConfig';
import { PLACEHOLDER_PAYMENT_VALUES, TIME_HHMM_REGEX } from '../../constants/tournament';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { AdminConfirmDialog } from './AdminParticipantModals';
import { PrizesTable } from '../PrizesTable';
import {
  Save,
  Loader2,
  Calendar,
  CreditCard,
  FileText,
  ToggleLeft,
  ToggleRight,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Eye,
  EyeOff,
  Banknote,
  Trophy,
  Sparkles,
  X,
} from 'lucide-react';

const PRIZE_CATEGORIES: Array<{ key: PrizeCategoryKey; label: string }> = [
  { key: 'infantil', label: 'Infantil' },
  { key: 'juvenil', label: 'Juvenil' },
  { key: 'libre', label: 'Libre' },
];

const PRIZE_PLACES: Array<{ key: PrizePlaceKey; label: string }> = [
  { key: 'primero', label: '1.er lugar' },
  { key: 'segundo', label: '2.º lugar' },
  { key: 'tercero', label: '3.er lugar' },
];

interface AdminContentTabProps {
  config: TournamentConfig;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onModalOpenChange?: (isOpen: boolean) => void;
}

export const AdminContentTab: React.FC<AdminContentTabProps> = ({
  config,
  onNotify,
  onModalOpenChange,
}) => {
  const [form, setForm] = useState<TournamentConfig>(config);
  const [saving, setSaving] = useState(false);
  const [showRestoreConfirm, setShowRestoreConfirm] = useState(false);
  const [showMigrationModal, setShowMigrationModal] = useState(false);
  const [loadingMigrationDiff, setLoadingMigrationDiff] = useState(false);
  const [rawDocForDiff, setRawDocForDiff] = useState<Partial<TournamentConfig> | null>(null);
  const [migrationTarget, setMigrationTarget] = useState<NewConvocatoriaMigrationPayload | null>(
    null
  );
  const migrationDialogRef = useRef<HTMLDivElement>(null);

  const [prevConfig, setPrevConfig] = useState<TournamentConfig>(config);
  if (prevConfig !== config) {
    setPrevConfig(config);
    setForm(config);
  }

  useEffect(() => {
    onModalOpenChange?.(showRestoreConfirm || showMigrationModal);
  }, [showRestoreConfirm, showMigrationModal, onModalOpenChange]);

  useFocusTrap(
    migrationDialogRef,
    () => {
      if (!saving) setShowMigrationModal(false);
    },
    showMigrationModal
  );

  const limits = resolveAgeLimits(form);
  const cutoffs = deriveAgeCutoffs(form.fechaIso, limits.edadMaxInfantil, limits.edadMaxJuvenil);
  const schedule = resolveSchedule(form);
  const currentPremios = resolvePrizes(form);
  const paymentStatus = evaluatePaymentConfig(form);

  const handleUpdatePrizeSlot = (
    cat: PrizeCategoryKey,
    place: PrizePlaceKey,
    patch: Partial<{ monto: number; tipo: PrizeType }>
  ) => {
    setForm((prev) => {
      const base = resolvePrizes(prev);
      const nextCat: CategoryPrizes = {
        ...base[cat],
        [place]: {
          ...base[cat][place],
          ...patch,
        },
      };
      return {
        ...prev,
        premios: {
          ...base,
          [cat]: nextCat,
        },
      };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const safeMapa = form.mapaUrl ? safeHttpUrl(form.mapaUrl, { allowHash: true }) : '';
    if (form.mapaUrl && safeMapa === null) {
      onNotify('La URL del mapa debe comenzar con https:// o ser #.', 'error');
      return;
    }

    if (form.fechaLimiteIso && Number.isNaN(Date.parse(form.fechaLimiteIso))) {
      onNotify('El formato de fecha límite ISO no es válido (ej. 2026-12-19T15:00:00-06:00).', 'error');
      return;
    }

    if (form.fechaIso && Number.isNaN(Date.parse(form.fechaIso))) {
      onNotify('El formato de fecha del evento ISO no es válido (ej. 2026-12-19T16:00:00-06:00).', 'error');
      return;
    }

    const cleanHoraEntrada = (form.horaEntrada || '16:00').trim();
    const cleanHoraInicio = extractTimeHHmm(form.hora, '16:00');
    if (!TIME_HHMM_REGEX.test(cleanHoraEntrada)) {
      onNotify('La hora de entrada debe tener formato HH:mm (ej. 16:00).', 'error');
      return;
    }
    if (!TIME_HHMM_REGEX.test(cleanHoraInicio)) {
      onNotify('La hora de inicio de la primera ronda debe tener formato HH:mm (ej. 16:00).', 'error');
      return;
    }

    const edadInf = Math.trunc(Number(form.edadMaxInfantil ?? limits.edadMaxInfantil));
    const edadJuv = Math.trunc(Number(form.edadMaxJuvenil ?? limits.edadMaxJuvenil));
    const ageErr = validateAgeLimits(edadInf, edadJuv);
    if (ageErr) {
      onNotify(ageErr, 'error');
      return;
    }

    const premiosToSave = form.premios ?? currentPremios;
    const prizesErr = validatePrizesTable(premiosToSave);
    if (prizesErr) {
      onNotify(prizesErr, 'error');
      return;
    }

    const cleanConcepto = (
      form.conceptoTransferencia ?? DEFAULT_CONFIG.conceptoTransferencia ?? ''
    ).trim();
    if (cleanConcepto.length > 500) {
      onNotify('El concepto de transferencia no debe exceder 500 caracteres.', 'error');
      return;
    }

    const cleanIndicacionesEfectivo = (form.indicacionesEfectivo ?? '').trim();
    if (cleanIndicacionesEfectivo.length > 500) {
      onNotify('Las indicaciones para pago en efectivo no deben exceder 500 caracteres.', 'error');
      return;
    }

    const cleanIndicacionesPago = (form.indicacionesPago ?? '').trim();
    if (cleanIndicacionesPago.length > 1000) {
      onNotify('Las indicaciones de pago no deben exceder 1000 caracteres.', 'error');
      return;
    }

    const syncedFechaIso = buildEventIsoWithTime(form.fechaIso, cleanHoraEntrada);
    const totals = computePrizesTotals(premiosToSave);
    const libreFirst = formatPrizeSlot(premiosToSave.libre.primero);

    setSaving(true);
    try {
      await updateTournamentConfig({
        ...form,
        fechaIso: syncedFechaIso,
        horaEntrada: cleanHoraEntrada,
        hora: cleanHoraInicio,
        edadMaxInfantil: edadInf,
        edadMaxJuvenil: edadJuv,
        premios: premiosToSave,
        bolsaPremios:
          totals.total !== null ? `Total en premios: ${formatCurrencyMXN(totals.total)}` : '',
        primerLugarEfectivo: libreFirst ? `${libreFirst} al 1.er lugar de la categoría Libre` : '',
        mapaUrl: safeMapa || '',
        costo: Number(form.costo) || 200,
        cupoMaximo: Number(form.cupoMaximo) || 100,
        mostrarContadorPublico: form.mostrarContadorPublico !== false,
        permitirPagoEfectivo: form.permitirPagoEfectivo === true,
        indicacionesEfectivo: cleanIndicacionesEfectivo,
        conceptoTransferencia:
          form.conceptoTransferencia === undefined
            ? DEFAULT_CONFIG.conceptoTransferencia
            : cleanConcepto,
        indicacionesPago: cleanIndicacionesPago || DEFAULT_CONFIG.indicacionesPago,
      });
      onNotify('Configuración y textos de la convocatoria guardados en tiempo real.', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Error al guardar la configuración.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleOpenMigrationModal = async () => {
    setShowMigrationModal(true);
    setLoadingMigrationDiff(true);
    try {
      const raw = await getRawTournamentConfig();
      setRawDocForDiff(raw);
      setMigrationTarget(buildNewConvocatoriaMigrationPayload(raw));
    } catch (err) {
      setRawDocForDiff(null);
      setMigrationTarget(buildNewConvocatoriaMigrationPayload(config));
      onNotify(
        err instanceof Error ? err.message : 'No se pudo leer la configuración actual para comparar.',
        'error'
      );
    } finally {
      setLoadingMigrationDiff(false);
    }
  };

  const handleConfirmMigration = async () => {
    setSaving(true);
    try {
      const res = await applyNewConvocatoriaMigration();
      setShowMigrationModal(false);
      onNotify(
        res.alreadyApplied
          ? 'La nueva convocatoria ya estaba aplicada en Firestore (no se realizaron cambios).'
          : 'Nueva convocatoria aplicada en Firestore sin modificar tus datos de pago, WhatsApp, cupo ni toggles.',
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo aplicar la nueva convocatoria.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmRestore = async () => {
    setSaving(true);
    try {
      const res = await restoreDefaultConfigAndSponsors();
      setShowRestoreConfirm(false);
      onNotify(
        `Valores por defecto restaurados y ${res.sponsorsSeeded} patrocinadores sincronizados (se respetaron tus datos bancarios reales).`,
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudieron restaurar los valores por defecto.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <form onSubmit={(e) => void handleSave(e)} className="space-y-6 text-xs">
        {/* General & Countdown Settings */}
        <div className="bg-[#092b1a] border border-emerald-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-800/80 pb-3">
            <div className="flex items-center gap-2 text-yellow-300 font-festive text-lg">
              <Calendar size={18} className="text-amber-400" aria-hidden="true" />
              <span>Datos Generales y Contador del Evento</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="toggle-mostrar-contador"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    mostrarContadorPublico: !(prev.mostrarContadorPublico ?? true),
                  }))
                }
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl font-bold border cursor-pointer transition-colors ${
                  form.mostrarContadorPublico !== false
                    ? 'bg-emerald-900/70 text-emerald-200 border-emerald-500/50'
                    : 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                }`}
              >
                {form.mostrarContadorPublico !== false ? <Eye size={16} /> : <EyeOff size={16} />}
                <span>
                  {form.mostrarContadorPublico !== false
                    ? 'Contador público: Visible'
                    : 'Contador público: Oculto'}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    habilitarListaEspera: !(prev.habilitarListaEspera ?? true),
                  }))
                }
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl font-bold border cursor-pointer transition-colors ${
                  form.habilitarListaEspera !== false
                    ? 'bg-sky-500/20 text-sky-200 border-sky-400/50'
                    : 'bg-emerald-950 text-emerald-400 border-emerald-800'
                }`}
              >
                {form.habilitarListaEspera !== false ? (
                  <ToggleRight size={17} />
                ) : (
                  <ToggleLeft size={17} />
                )}
                <span>
                  {form.habilitarListaEspera !== false
                    ? 'Lista de espera activa'
                    : 'Lista de espera desactivada'}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    inscripcionesAbiertas: !prev.inscripcionesAbiertas,
                  }))
                }
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl font-bold border cursor-pointer transition-colors ${
                  form.inscripcionesAbiertas
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
                    : 'bg-red-500/20 text-red-300 border-red-500/50'
                }`}
              >
                {form.inscripcionesAbiertas ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}
                <span>
                  {form.inscripcionesAbiertas ? 'Inscripciones Abiertas' : 'Inscripciones Cerradas'}
                </span>
              </button>
            </div>
          </div>

          <div className="bg-emerald-950/80 border border-emerald-800 rounded-xl p-3 text-[11px] text-emerald-200 leading-relaxed">
            <strong className="text-amber-300">Sobre el contador público:</strong>{' '}
            Si lo ocultas, los visitantes no verán cuántos lugares van ocupados ni el porcentaje en la portada o formulario (aunque si se llena el cupo seguirá activándose «Cupo lleno» / lista de espera).{' '}
            <span className="text-emerald-300/90">
              Nota importante: ocultar el número solo lo oculta en la interfaz; mientras el padrón siga siendo público, cualquiera puede contar los nombres manualmente.
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label htmlFor="cfg-titulo" className="text-emerald-300 font-bold block mb-1">
                Título del Torneo
              </label>
              <input
                id="cfg-titulo"
                type="text"
                value={form.titulo}
                onChange={(e) => setForm({ ...form, titulo: e.target.value })}
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
              />
            </div>
            <div>
              <label htmlFor="cfg-club" className="text-emerald-300 font-bold block mb-1">
                Club Organizador
              </label>
              <input
                id="cfg-club"
                type="text"
                value={form.club}
                onChange={(e) => setForm({ ...form, club: e.target.value })}
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
              />
            </div>
            <div>
              <label htmlFor="cfg-fechaIso" className="text-emerald-300 font-bold block mb-1">
                Fecha/Hora ISO (Contador en Vivo)
              </label>
              <input
                id="cfg-fechaIso"
                type="text"
                value={form.fechaIso || '2026-12-19T16:00:00-06:00'}
                onChange={(e) => setForm({ ...form, fechaIso: e.target.value })}
                placeholder="2026-12-19T16:00:00-06:00"
                className="w-full bg-emerald-950 border border-amber-400/50 rounded-xl px-3 py-2 text-amber-200 font-mono"
              />
            </div>
            <div>
              <label htmlFor="cfg-fecha" className="text-emerald-300 font-bold block mb-1">
                Fecha visible
              </label>
              <input
                id="cfg-fecha"
                type="text"
                value={form.fecha}
                onChange={(e) => setForm({ ...form, fecha: e.target.value })}
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="cfg-horaEntrada" className="text-emerald-300 font-bold block mb-1">
                  Hora de entrada
                </label>
                <input
                  id="cfg-horaEntrada"
                  type="time"
                  value={form.horaEntrada || '16:00'}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setForm((prev) => ({
                      ...prev,
                      horaEntrada: nextVal,
                      fechaIso: TIME_HHMM_REGEX.test(nextVal)
                        ? buildEventIsoWithTime(prev.fechaIso, nextVal)
                        : prev.fechaIso,
                    }));
                  }}
                  className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>
              <div>
                <label htmlFor="cfg-hora" className="text-emerald-300 font-bold block mb-1">
                  Inicio 1.ª ronda
                </label>
                <input
                  id="cfg-hora"
                  type="time"
                  value={extractTimeHHmm(form.hora, '16:00')}
                  onChange={(e) => setForm({ ...form, hora: e.target.value })}
                  className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="cfg-costo" className="text-emerald-300 font-bold block mb-1">
                  Costo ($ MXN)
                </label>
                <input
                  id="cfg-costo"
                  type="number"
                  value={form.costo}
                  onChange={(e) => setForm({ ...form, costo: Number(e.target.value) })}
                  className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>
              <div>
                <label htmlFor="cfg-cupo" className="text-emerald-300 font-bold block mb-1">
                  Cupo Máximo
                </label>
                <input
                  id="cfg-cupo"
                  type="number"
                  value={form.cupoMaximo}
                  onChange={(e) => setForm({ ...form, cupoMaximo: Number(e.target.value) })}
                  className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>
            </div>
            <div>
              <label htmlFor="cfg-lugar" className="text-emerald-300 font-bold block mb-1">
                Lugar / Sede
              </label>
              <input
                id="cfg-lugar"
                type="text"
                value={form.lugar}
                onChange={(e) => setForm({ ...form, lugar: e.target.value })}
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
              />
            </div>
            <div>
              <label htmlFor="cfg-referencia" className="text-emerald-300 font-bold block mb-1">
                Referencia de ubicación
              </label>
              <input
                id="cfg-referencia"
                type="text"
                value={form.referencia}
                onChange={(e) => setForm({ ...form, referencia: e.target.value })}
                placeholder="Frente a la Placita de Constitución"
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
              />
            </div>
            <div>
              <label htmlFor="cfg-whatsapp" className="text-emerald-300 font-bold block mb-1">
                WhatsApp Contacto (10 dígitos)
              </label>
              <input
                id="cfg-whatsapp"
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={form.whatsappContacto}
                onChange={(e) =>
                  setForm({ ...form, whatsappContacto: e.target.value.replace(/\D/g, '') })
                }
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white font-mono"
              />
            </div>
            <div>
              <label htmlFor="cfg-fechaLimite" className="text-emerald-300 font-bold block mb-1">
                Fecha límite visible
              </label>
              <input
                id="cfg-fechaLimite"
                type="text"
                value={form.fechaLimite}
                onChange={(e) => setForm({ ...form, fechaLimite: e.target.value })}
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
              />
            </div>
            <div>
              <label htmlFor="cfg-fechaLimiteIso" className="text-emerald-300 font-bold block mb-1">
                Fecha límite ISO (Cierre en Firestore Rules)
              </label>
              <input
                id="cfg-fechaLimiteIso"
                type="text"
                value={form.fechaLimiteIso || '2026-12-19T15:00:00-06:00'}
                onChange={(e) => setForm({ ...form, fechaLimiteIso: e.target.value })}
                placeholder="2026-12-19T15:00:00-06:00"
                className="w-full bg-emerald-950 border border-amber-400/50 rounded-xl px-3 py-2 text-amber-200 font-mono"
              />
            </div>
            <div>
              <label htmlFor="cfg-mapa" className="text-emerald-300 font-bold block mb-1">
                URL Google Maps (https://)
              </label>
              <input
                id="cfg-mapa"
                type="url"
                value={form.mapaUrl}
                onChange={(e) => setForm({ ...form, mapaUrl: e.target.value })}
                placeholder="https://maps.app.goo.gl/..."
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white font-mono"
              />
            </div>
          </div>

          <div className="bg-emerald-950/80 border border-emerald-800 rounded-xl p-3 text-[11px] text-emerald-200 space-y-2">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="font-bold text-amber-300">Vista previa del horario público:</span>
              <span className="text-white font-semibold">{schedule.primaryLine}</span>
              {schedule.secondaryLine && (
                <span className="text-emerald-200">· {schedule.secondaryLine}</span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1 border-t border-emerald-800/70">
              <div>
                <label htmlFor="cfg-edadInfantil" className="text-emerald-300 font-bold block mb-1">
                  Edad máx. Infantil (3–17)
                </label>
                <input
                  id="cfg-edadInfantil"
                  type="number"
                  min={3}
                  max={17}
                  value={form.edadMaxInfantil ?? limits.edadMaxInfantil}
                  onChange={(e) =>
                    setForm({ ...form, edadMaxInfantil: Math.trunc(Number(e.target.value)) })
                  }
                  className="w-full bg-[#092b1a] border border-emerald-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                />
              </div>
              <div>
                <label htmlFor="cfg-edadJuvenil" className="text-emerald-300 font-bold block mb-1">
                  Edad máx. Juvenil (4–18)
                </label>
                <input
                  id="cfg-edadJuvenil"
                  type="number"
                  min={4}
                  max={18}
                  value={form.edadMaxJuvenil ?? limits.edadMaxJuvenil}
                  onChange={(e) =>
                    setForm({ ...form, edadMaxJuvenil: Math.trunc(Number(e.target.value)) })
                  }
                  className="w-full bg-[#092b1a] border border-emerald-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                />
              </div>
              <div className="sm:col-span-2 flex flex-col justify-center gap-0.5 text-[11px]">
                <span>
                  <strong className="text-sky-300">Infantil (≤ {cutoffs.edadMaxInfantil}):</strong>{' '}
                  nacidos desde {cutoffs.infantilMinBirthSpanish} (corte:{' '}
                  <code className="text-white">{cutoffs.fechaCorteInfantil}</code>)
                </span>
                <span>
                  <strong className="text-emerald-300">
                    Juvenil ({cutoffs.edadMaxInfantil + 1}–{cutoffs.edadMaxJuvenil}):
                  </strong>{' '}
                  {cutoffs.juvenilMinBirthSpanish} al {cutoffs.juvenilMaxBirthSpanish} (corte:{' '}
                  <code className="text-white">{cutoffs.fechaCorteJuvenil}</code>)
                </span>
                <span>
                  <strong className="text-amber-300">Mayoría de edad (18):</strong> corte{' '}
                  <code className="text-white">{cutoffs.fechaCorteMayoriaEdad}</code>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Editable Structured Prizes Table */}
        <div className="bg-[#092b1a] border border-emerald-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-800/80 pb-3">
            <div className="flex items-center gap-2 text-yellow-300 font-festive text-lg">
              <Trophy size={18} className="text-amber-400" aria-hidden="true" />
              <span>Tabla de Premiación por Categoría</span>
            </div>
            <span className="text-[11px] text-emerald-300">
              Se refleja automáticamente en portada, tarjetas, tabla y mensajes para compartir.
            </span>
          </div>

          <div className="space-y-3">
            {PRIZE_CATEGORIES.map((cat) => (
              <div
                key={cat.key}
                className="bg-emerald-950/75 border border-emerald-800 rounded-xl p-3 space-y-2"
              >
                <span className="font-festive text-sm text-amber-300 block">{cat.label}</span>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {PRIZE_PLACES.map((place) => {
                    const rawSlot = form.premios?.[cat.key]?.[place.key];
                    const fallbackSlot = currentPremios[cat.key][place.key];
                    const slot = rawSlot
                      ? {
                          monto: rawSlot.monto,
                          tipo: rawSlot.tipo ?? fallbackSlot.tipo,
                        }
                      : fallbackSlot;
                    const amountId = `cfg-prize-${cat.key}-${place.key}-monto`;
                    const typeId = `cfg-prize-${cat.key}-${place.key}-tipo`;
                    return (
                      <div key={place.key} className="space-y-1">
                        <label htmlFor={amountId} className="text-[11px] text-emerald-300 font-bold block">
                          {place.label}
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            id={amountId}
                            type="number"
                            min={0}
                            max={1000000}
                            step={50}
                            value={Number.isFinite(slot.monto) ? slot.monto : ''}
                            onChange={(e) => {
                              const raw = e.target.value;
                              handleUpdatePrizeSlot(cat.key, place.key, {
                                monto: raw === '' ? Number.NaN : Number(raw),
                              });
                            }}
                            className="w-28 bg-[#092b1a] border border-emerald-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                          />
                          <select
                            id={typeId}
                            aria-label={`Tipo de premio ${cat.label} ${place.label}`}
                            value={slot.tipo}
                            onChange={(e) =>
                              handleUpdatePrizeSlot(cat.key, place.key, {
                                tipo: e.target.value as PrizeType,
                              })
                            }
                            className="flex-1 bg-[#092b1a] border border-emerald-700 rounded-lg px-2 py-1.5 text-white"
                          >
                            <option value="en premios">en premios</option>
                            <option value="efectivo">efectivo</option>
                          </select>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-1.5 pt-1">
            <span className="text-[11px] font-bold text-amber-300 block">
              Vista previa pública de la tabla:
            </span>
            <PrizesTable config={form} premios={form.premios ?? currentPremios} compact />
          </div>
        </div>

        {/* Bank Details */}
        <div className="bg-[#092b1a] border border-emerald-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-800/80 pb-3">
            <div className="flex items-center gap-2 text-yellow-300 font-festive text-lg">
              <CreditCard size={18} className="text-amber-400" aria-hidden="true" />
              <span>Datos Bancarios y Beneficiario de la Cuenta</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {paymentStatus.isComplete ? (
                <span className="inline-flex items-center gap-1.5 bg-emerald-500/20 text-emerald-300 border border-emerald-400/50 px-3 py-1 rounded-xl font-bold text-[11px]">
                  <CheckCircle2 size={13} aria-hidden="true" />
                  <span>Configurados · Registro habilitado</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 bg-amber-500/20 text-amber-200 border border-amber-400/50 px-3 py-1 rounded-xl font-bold text-[11px]">
                  <AlertTriangle size={13} aria-hidden="true" />
                  <span>Pendientes de configurar</span>
                </span>
              )}

              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    banco: PLACEHOLDER_PAYMENT_VALUES.BANCO,
                    titular: PLACEHOLDER_PAYMENT_VALUES.TITULAR,
                    clabe: PLACEHOLDER_PAYMENT_VALUES.CLABE,
                  }))
                }
                className="inline-flex items-center gap-1 bg-emerald-950 hover:bg-emerald-900 text-amber-200 border border-emerald-700 px-2.5 py-1 rounded-xl text-[11px] font-bold cursor-pointer"
              >
                <span>Marcar como pendientes</span>
              </button>
            </div>
          </div>

          <p className="text-[11px] text-emerald-200 leading-relaxed">
            Captura aquí el banco, el nombre completo del beneficiario / titular de la cuenta y la CLABE de 18 dígitos. Mientras permanezcan como pendientes, el formulario público bloqueará nuevos envíos hasta que se guarden los datos reales.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="cfg-banco" className="text-emerald-300 font-bold block mb-1">
                Banco
              </label>
              <input
                id="cfg-banco"
                type="text"
                value={form.banco}
                onChange={(e) => setForm({ ...form, banco: e.target.value })}
                placeholder="Ej. BBVA / Banorte / Nu"
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
              />
            </div>
            <div>
              <label htmlFor="cfg-titular" className="text-emerald-300 font-bold block mb-1">
                Beneficiario / Titular de la cuenta
              </label>
              <input
                id="cfg-titular"
                type="text"
                value={form.titular}
                onChange={(e) => setForm({ ...form, titular: e.target.value })}
                placeholder="Nombre del beneficiario de la cuenta"
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
              />
            </div>
            <div>
              <label htmlFor="cfg-clabe" className="text-emerald-300 font-bold block mb-1">
                CLABE Interbancaria (18 dígitos)
              </label>
              <input
                id="cfg-clabe"
                type="text"
                inputMode="numeric"
                maxLength={18}
                value={form.clabe}
                onChange={(e) => setForm({ ...form, clabe: e.target.value.replace(/\D/g, '') })}
                placeholder="000000000000000000"
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-amber-200 font-mono"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="cfg-conceptoTransferencia"
                className="text-emerald-300 font-bold"
              >
                Concepto de transferencia (leyenda pública)
              </label>
              <span className="text-[10px] font-mono text-emerald-400 tabular-nums">
                {(form.conceptoTransferencia ?? DEFAULT_CONFIG.conceptoTransferencia ?? '').length}/500
              </span>
            </div>
            <textarea
              id="cfg-conceptoTransferencia"
              rows={3}
              maxLength={500}
              value={form.conceptoTransferencia ?? DEFAULT_CONFIG.conceptoTransferencia ?? ''}
              onChange={(e) => setForm({ ...form, conceptoTransferencia: e.target.value })}
              className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white text-xs leading-relaxed"
            />
            <p className="text-[11px] text-emerald-300/80 mt-1">
              Este texto se muestra junto a la CLABE en la página pública y en el formulario.
            </p>
          </div>
        </div>

        {/* Cash Payment Controls */}
        <div className="bg-[#092b1a] border border-emerald-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-800/80 pb-3">
            <div className="flex items-center gap-2 text-yellow-300 font-festive text-lg">
              <Banknote size={18} className="text-amber-400" aria-hidden="true" />
              <span>Pago en Efectivo (Opcional)</span>
            </div>

            <button
              type="button"
              data-testid="toggle-permitir-efectivo"
              onClick={() =>
                setForm((prev) => ({
                  ...prev,
                  permitirPagoEfectivo: !(prev.permitirPagoEfectivo === true),
                }))
              }
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl font-bold border cursor-pointer transition-colors ${
                form.permitirPagoEfectivo === true
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
                  : 'bg-emerald-950 text-emerald-400 border-emerald-800'
              }`}
            >
              {form.permitirPagoEfectivo === true ? (
                <ToggleRight size={18} />
              ) : (
                <ToggleLeft size={18} />
              )}
              <span>
                {form.permitirPagoEfectivo === true
                  ? 'Pago en efectivo: Activado'
                  : 'Pago en efectivo: Apagado'}
              </span>
            </button>
          </div>

          <div className="bg-amber-950/40 border border-amber-500/40 rounded-xl p-3 text-[11px] text-amber-100 leading-relaxed">
            <strong className="text-amber-300">Consideración de cupo y seguridad:</strong>{' '}
            El pago en efectivo viene apagado por defecto. Al activarlo, los jugadores podrán inscribirse sin subir comprobante digital, quedando siempre como{' '}
            <strong>Pendiente</strong> hasta que un administrador confirme que recibió el dinero. Como registrarse en efectivo no tiene costo inmediato, un usuario abusivo podría intentar apartar lugares; usa el filtro{' '}
            <strong>«Efectivo pendiente»</strong> para contactar por WhatsApp o depurar lugares no pagados.
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="cfg-indicacionesEfectivo"
                className="text-emerald-300 font-bold"
              >
                Indicaciones para pago en efectivo (dónde, a quién y hasta cuándo)
              </label>
              <span className="text-[10px] font-mono text-emerald-400 tabular-nums">
                {(form.indicacionesEfectivo ?? '').length}/500
              </span>
            </div>
            <textarea
              id="cfg-indicacionesEfectivo"
              rows={3}
              maxLength={500}
              value={form.indicacionesEfectivo ?? DEFAULT_CONFIG.indicacionesEfectivo ?? ''}
              onChange={(e) => setForm({ ...form, indicacionesEfectivo: e.target.value })}
              placeholder="Ej. Entrega en efectivo directamente con el comité en el club de martes a sábado de 17:00 a 20:00 hrs..."
              className="w-full bg-emerald-950 border border-emerald-700 rounded-xl p-3 text-white"
            />
            <p className="text-[11px] text-emerald-300/80 mt-1">
              Se muestra al jugador cuando elige «Pagué en efectivo» en el formulario y en la sección de información de pago.
            </p>
          </div>
        </div>

        {/* Convocatoria Text Blocks & Refund Policy */}
        <div className="bg-[#092b1a] border border-emerald-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-yellow-300 font-festive text-lg border-b border-emerald-800/80 pb-2">
            <FileText size={18} className="text-amber-400" aria-hidden="true" />
            <span>Textos Oficiales de la Convocatoria</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-emerald-950/70 border border-emerald-800/80 rounded-xl p-3 text-[11px] text-emerald-200 flex flex-col justify-center">
              <strong className="text-amber-300 block mb-1">Premiación (administrada por tabla)</strong>
              <p className="leading-relaxed">
                Para evitar contradicciones entre montos y textos, la sección pública de premiación se
                calcula automáticamente desde la <strong>Tabla de Premiación por Categoría</strong>{' '}
                ubicada arriba (el campo de texto antiguo se conserva internamente solo por
                compatibilidad).
              </p>
            </div>
            <div>
              <label htmlFor="cfg-sistema" className="text-emerald-300 font-bold block mb-1">
                Sistema de Competencia
              </label>
              <textarea
                id="cfg-sistema"
                rows={5}
                value={form.sistemaCompetenciaTexto}
                onChange={(e) => setForm({ ...form, sistemaCompetenciaTexto: e.target.value })}
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl p-3 text-white"
              />
            </div>
            <div>
              <label htmlFor="cfg-transitorios" className="text-emerald-300 font-bold block mb-1">
                Transitorios
              </label>
              <textarea
                id="cfg-transitorios"
                rows={4}
                value={form.transitoriosTexto}
                onChange={(e) => setForm({ ...form, transitoriosTexto: e.target.value })}
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl p-3 text-white"
              />
            </div>
            <div>
              <label htmlFor="cfg-devolucion" className="text-emerald-300 font-bold block mb-1">
                Política de Devolución / Cancelación (Borrador para FAQ)
              </label>
              <textarea
                id="cfg-devolucion"
                rows={4}
                value={form.politicaDevolucionTexto || ''}
                onChange={(e) => setForm({ ...form, politicaDevolucionTexto: e.target.value })}
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl p-3 text-white"
              />
            </div>
            <div className="lg:col-span-2">
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="cfg-indicacionesPago" className="text-emerald-300 font-bold">
                  Indicaciones Generales de Pago (InfoSection)
                </label>
                <span className="text-[10px] font-mono text-emerald-400 tabular-nums">
                  {(form.indicacionesPago ?? '').length}/1000
                </span>
              </div>
              <textarea
                id="cfg-indicacionesPago"
                rows={3}
                maxLength={1000}
                value={form.indicacionesPago ?? DEFAULT_CONFIG.indicacionesPago ?? ''}
                onChange={(e) => setForm({ ...form, indicacionesPago: e.target.value })}
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl p-3 text-white"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="apply-new-convocatoria-btn"
              onClick={() => void handleOpenMigrationModal()}
              className="inline-flex items-center gap-2 bg-emerald-800 hover:bg-emerald-700 text-amber-200 border border-amber-400/60 font-bold px-4 py-2.5 rounded-xl text-xs cursor-pointer"
            >
              <Sparkles size={15} />
              <span>Aplicar nueva convocatoria</span>
            </button>

            <button
              type="button"
              onClick={() => setShowRestoreConfirm(true)}
              className="inline-flex items-center gap-2 bg-emerald-950 hover:bg-emerald-900 text-emerald-200 border border-emerald-700 font-bold px-4 py-2.5 rounded-xl text-xs cursor-pointer"
            >
              <RotateCcw size={15} />
              <span>Restaurar valores por defecto</span>
            </button>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 bg-amber-400 hover:bg-amber-300 text-emerald-950 font-black px-6 py-3 rounded-xl text-sm shadow-lg cursor-pointer"
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
            <span>{saving ? 'Guardando...' : 'Guardar Cambios de Convocatoria'}</span>
          </button>
        </div>
      </form>

      {showMigrationModal && (
        <div
          className="fixed inset-0 z-[65] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="migration-modal-title"
        >
          <button
            type="button"
            tabIndex={-1}
            aria-label="Cerrar confirmación de nueva convocatoria"
            onClick={() => {
              if (!saving) setShowMigrationModal(false);
            }}
            className="fixed inset-0 bg-transparent cursor-default"
          />
          <div
            ref={migrationDialogRef}
            tabIndex={-1}
            className="relative z-10 bg-[#0b3320] border-2 border-amber-400 rounded-2xl max-w-xl w-full max-h-[92vh] overflow-y-auto p-5 space-y-4 text-white shadow-2xl focus:outline-none text-xs"
          >
            <div className="flex items-center justify-between border-b border-emerald-800 pb-2">
              <h4
                id="migration-modal-title"
                className="font-festive text-xl text-yellow-300 flex items-center gap-2"
              >
                <Sparkles size={18} className="text-amber-400" aria-hidden="true" />
                <span>Aplicar nueva convocatoria</span>
              </h4>
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowMigrationModal(false)}
                aria-label="Cerrar confirmación de nueva convocatoria"
                className="text-emerald-300 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="bg-emerald-950/80 border border-emerald-700 rounded-xl p-3 text-emerald-100 leading-relaxed">
              Esta acción actualiza en Firestore <strong>únicamente</strong> el horario, edades
              máximas, fechas de corte y tabla de premios.{' '}
              <strong className="text-amber-300">
                Nunca modifica CLABE, banco, titular, WhatsApp, cupo, estado de inscripciones ni
                los toggles de contador/efectivo.
              </strong>
            </div>

            {loadingMigrationDiff || !migrationTarget ? (
              <div className="py-6 text-center text-emerald-300 flex flex-col items-center gap-2">
                <Loader2 size={22} className="animate-spin text-amber-400" />
                <span>Leyendo valores actuales en Firestore...</span>
              </div>
            ) : (
              <>
                {isNewConvocatoriaAlreadyApplied(rawDocForDiff) && (
                  <div className="bg-emerald-500/20 border border-emerald-400/50 rounded-xl p-3 text-emerald-200 flex items-center gap-2 font-semibold">
                    <CheckCircle2 size={16} className="text-emerald-300 shrink-0" />
                    <span>
                      La nueva convocatoria ya está aplicada en Firestore con estos mismos valores.
                    </span>
                  </div>
                )}

                <div className="overflow-x-auto border border-emerald-800 rounded-xl">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-emerald-950 text-amber-300 border-b border-emerald-800">
                        <th className="px-3 py-2">Campo</th>
                        <th className="px-3 py-2">Actual en Firestore</th>
                        <th className="px-3 py-2">Nuevo valor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-emerald-800/70">
                      <tr>
                        <td className="px-3 py-2 font-bold text-emerald-300">Hora de entrada</td>
                        <td className="px-3 py-2 font-mono text-emerald-200">
                          {rawDocForDiff?.horaEntrada ?? '(no definido)'}
                        </td>
                        <td className="px-3 py-2 font-mono text-white">
                          {migrationTarget.horaEntrada}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 font-bold text-emerald-300">Inicio 1.ª ronda</td>
                        <td className="px-3 py-2 font-mono text-emerald-200">
                          {rawDocForDiff?.hora ?? '(no definido)'}
                        </td>
                        <td className="px-3 py-2 font-mono text-white">{migrationTarget.hora}</td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 font-bold text-emerald-300">
                          Edades máx. (Inf / Juv)
                        </td>
                        <td className="px-3 py-2 font-mono text-emerald-200">
                          {rawDocForDiff?.edadMaxInfantil ?? '(no def.)'} /{' '}
                          {rawDocForDiff?.edadMaxJuvenil ?? '(no def.)'}
                        </td>
                        <td className="px-3 py-2 font-mono text-white">
                          {migrationTarget.edadMaxInfantil} / {migrationTarget.edadMaxJuvenil}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 font-bold text-emerald-300">
                          Cortes (Inf / Juv)
                        </td>
                        <td className="px-3 py-2 font-mono text-emerald-200">
                          {rawDocForDiff?.fechaCorteInfantil ?? '(no def.)'} /{' '}
                          {rawDocForDiff?.fechaCorteJuvenil ?? '(no def.)'}
                        </td>
                        <td className="px-3 py-2 font-mono text-white">
                          {migrationTarget.fechaCorteInfantil} / {migrationTarget.fechaCorteJuvenil}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 font-bold text-emerald-300">Total en premios</td>
                        <td className="px-3 py-2 text-emerald-200">
                          {rawDocForDiff?.bolsaPremios ?? '(no definido)'}
                        </td>
                        <td className="px-3 py-2 text-yellow-300 font-bold">
                          {migrationTarget.bolsaPremios} ($2,500 efectivo + $9,500 en premios)
                        </td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 font-bold text-emerald-300">1.er lugar Libre</td>
                        <td className="px-3 py-2 text-emerald-200">
                          {rawDocForDiff?.primerLugarEfectivo ?? '(no definido)'}
                        </td>
                        <td className="px-3 py-2 text-white">
                          {migrationTarget.primerLugarEfectivo}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setShowMigrationModal(false)}
                    className="px-4 py-2 rounded-xl bg-emerald-900 hover:bg-emerald-800 disabled:opacity-50 font-bold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    data-testid="confirm-apply-new-convocatoria-btn"
                    onClick={() => void handleConfirmMigration()}
                    className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-emerald-950 font-black cursor-pointer"
                  >
                    {saving ? 'Aplicando...' : 'Confirmar y aplicar'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {showRestoreConfirm && (
        <AdminConfirmDialog
          title="¿Restaurar valores por defecto?"
          description="Se restaurarán los textos base de la convocatoria y los patrocinadores iniciales con IDs fijos (sin duplicarlos). Tus datos reales de pago (CLABE, banco, titular, WhatsApp) y tus ajustes actuales de contador/efectivo/concepto/horarios/edades/premios NO serán sobrescritos si ya los configuraste."
          confirmLabel="Sí, restaurar valores"
          saving={saving}
          onConfirm={() => void handleConfirmRestore()}
          onClose={() => setShowRestoreConfirm(false)}
        />
      )}
    </>
  );
};
