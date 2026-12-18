import React, { useRef, useState } from 'react';
import {
  Participant,
  PaymentMethod,
  TOURNAMENT_CATEGORIES,
  TournamentCategory,
  TournamentConfig,
  normalizeCategory,
} from '../../types/tournament';
import { ProcessedReceiptFile, processReceiptFile } from '../../utils/receiptUtils';
import {
  cleanAcademia,
  formatWhatsAppUrl,
  getPaymentMethodLabel,
  normalizePaymentMethod,
} from '../../utils/tournamentUtils';
import {
  CONSTANCIA_SEMIAUTO_EXPLANATION,
  buildAdminConstanciaWhatsAppText,
  downloadPdfBlob,
  generateConstanciaPdfBytes,
  getConstanciaStatusLabel,
  shareOrDownloadConstanciaPdf,
} from '../../utils/constanciaUtils';
import { markConstanciaSent } from '../../services/tournamentService';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import {
  X,
  Receipt,
  AlertTriangle,
  History,
  KeyRound,
  FileBadge2,
  Download,
  Share2,
  MessageCircle,
  CheckCircle2,
  Loader2,
} from 'lucide-react';

interface EditModalProps {
  participant: Participant;
  saving: boolean;
  onChange: (next: Participant) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export const AdminEditParticipantModal: React.FC<EditModalProps> = ({
  participant,
  saving,
  onChange,
  onSubmit,
  onClose,
}) => {
  const ref = useRef<HTMLFormElement>(null);
  useFocusTrap(ref, onClose, true);

  return (
    <div
      className="fixed inset-0 z-[65] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-participant-title"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Cerrar modal de edición"
        onClick={onClose}
        className="fixed inset-0 bg-transparent cursor-default"
      />
      <form
        ref={ref}
        tabIndex={-1}
        onSubmit={onSubmit}
        className="relative z-10 bg-[#0b3320] border-2 border-amber-400 rounded-2xl max-w-md w-full max-h-[92vh] overflow-y-auto p-5 space-y-3 text-white shadow-2xl focus:outline-none"
      >
        <div className="flex items-center justify-between border-b border-emerald-800 pb-2">
          <h4 id="edit-participant-title" className="font-festive text-lg text-yellow-300">
            Editar Participante
          </h4>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal de edición"
            className="text-emerald-300 hover:text-white p-1 rounded-lg cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-2.5 text-xs">
          <div>
            <label htmlFor="edit-nombre" className="text-emerald-300 font-bold block mb-1">
              Nombre completo
            </label>
            <input
              id="edit-nombre"
              type="text"
              required
              value={participant.nombre}
              onChange={(e) => onChange({ ...participant, nombre: e.target.value })}
              className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="edit-dob" className="text-emerald-300 font-bold block mb-1">
                Fecha nacimiento
              </label>
              <input
                id="edit-dob"
                type="date"
                required
                value={participant.fechaNacimiento}
                onChange={(e) => onChange({ ...participant, fechaNacimiento: e.target.value })}
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
              />
            </div>
            <div>
              <label htmlFor="edit-wa" className="text-emerald-300 font-bold block mb-1">
                WhatsApp (10 dig.)
              </label>
              <input
                id="edit-wa"
                type="tel"
                inputMode="numeric"
                maxLength={10}
                required
                value={participant.whatsapp}
                onChange={(e) =>
                  onChange({ ...participant, whatsapp: e.target.value.replace(/\D/g, '') })
                }
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white font-mono"
              />
            </div>
          </div>

          <div>
            <label htmlFor="edit-email" className="text-emerald-300 font-bold block mb-1">
              Correo electrónico
            </label>
            <input
              id="edit-email"
              type="email"
              required
              value={participant.correo}
              onChange={(e) => onChange({ ...participant, correo: e.target.value })}
              className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="edit-cat" className="text-emerald-300 font-bold block mb-1">
                Categoría
              </label>
              <select
                id="edit-cat"
                value={participant.categoria}
                onChange={(e) =>
                  onChange({ ...participant, categoria: e.target.value as TournamentCategory })
                }
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
              >
                {TOURNAMENT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="edit-pago" className="text-emerald-300 font-bold block mb-1">
                Estatus pago
              </label>
              <select
                id="edit-pago"
                value={participant.estatusPago}
                onChange={(e) =>
                  onChange({ ...participant, estatusPago: e.target.value as 'pendiente' | 'pagado' })
                }
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
              >
                <option value="pendiente">Pendiente</option>
                <option value="pagado">Pagado</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label htmlFor="edit-academia" className="text-emerald-300 font-bold block mb-1">
                Academia o club (opcional)
              </label>
              <input
                id="edit-academia"
                type="text"
                maxLength={80}
                placeholder="Déjalo vacío para quitarlo"
                value={participant.academia || ''}
                onChange={(e) => onChange({ ...participant, academia: e.target.value })}
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
              />
            </div>

            <div>
              <label htmlFor="edit-metodo-pago" className="text-emerald-300 font-bold block mb-1">
                Forma de pago
              </label>
              <select
                id="edit-metodo-pago"
                value={normalizePaymentMethod(participant.metodoPago)}
                onChange={(e) =>
                  onChange({
                    ...participant,
                    metodoPago: e.target.value as PaymentMethod,
                  })
                }
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
              >
                <option value="transferencia">Transferencia</option>
                <option value="efectivo">Efectivo</option>
              </select>
            </div>
          </div>

          {normalizePaymentMethod(participant.metodoPago) === 'efectivo' && (
            <div>
              <label htmlFor="edit-recibido-por" className="text-emerald-300 font-bold block mb-1">
                ¿Quién recibió el efectivo? (opcional)
              </label>
              <input
                id="edit-recibido-por"
                type="text"
                maxLength={80}
                placeholder="Nombre de quien recibió el efectivo"
                value={participant.efectivoRecibidoPor || ''}
                onChange={(e) =>
                  onChange({ ...participant, efectivoRecibidoPor: e.target.value })
                }
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
              />
            </div>
          )}

          <div className="flex items-center gap-4 pt-1">
            <label htmlFor="edit-afic" className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                id="edit-afic"
                type="checkbox"
                checked={Boolean(participant.esAficionado)}
                onChange={(e) => onChange({ ...participant, esAficionado: e.target.checked })}
              />
              <span>Mejor Aficionado</span>
            </label>
            <label htmlFor="edit-fem" className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                id="edit-fem"
                type="checkbox"
                checked={Boolean(participant.esFemenil)}
                onChange={(e) => onChange({ ...participant, esFemenil: e.target.checked })}
              />
              <span>Mejor Femenil</span>
            </label>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-xs font-bold cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-emerald-950 text-xs font-black cursor-pointer"
          >
            {saving ? 'Guardando...' : 'Guardar cambios'}
          </button>
        </div>
      </form>
    </div>
  );
};

export interface AdminCreateFormState {
  nombre: string;
  fechaNacimiento: string;
  whatsapp: string;
  correo: string;
  categoria: TournamentCategory;
  estatusPago: 'pendiente' | 'pagado';
  metodoPago: PaymentMethod;
  efectivoRecibidoPor: string;
  academia: string;
  esAficionado: boolean;
  esFemenil: boolean;
  nombreTutor: string;
}

interface CreateModalProps {
  saving: boolean;
  newForm: AdminCreateFormState;
  newReceipt: ProcessedReceiptFile | null;
  sourceWaitlistFolio?: string | null;
  onChangeForm: (next: AdminCreateFormState) => void;
  onChangeReceipt: (next: ProcessedReceiptFile | null) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export const AdminCreateParticipantModal: React.FC<CreateModalProps> = ({
  saving,
  newForm,
  newReceipt,
  sourceWaitlistFolio,
  onChangeForm,
  onChangeReceipt,
  onNotify,
  onSubmit,
  onClose,
}) => {
  const ref = useRef<HTMLFormElement>(null);
  useFocusTrap(ref, onClose, true);

  return (
    <div
      className="fixed inset-0 z-[65] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-participant-title"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Cerrar modal de registro manual"
        onClick={onClose}
        className="fixed inset-0 bg-transparent cursor-default"
      />
      <form
        ref={ref}
        tabIndex={-1}
        onSubmit={onSubmit}
        className="relative z-10 bg-[#0b3320] border-2 border-amber-400 rounded-2xl max-w-md w-full max-h-[92vh] overflow-y-auto p-5 space-y-3 text-white shadow-2xl focus:outline-none"
      >
        <div className="flex items-center justify-between border-b border-emerald-800 pb-2">
          <h4 id="create-participant-title" className="font-festive text-lg text-yellow-300">
            {sourceWaitlistFolio ? `Convertir Espera (${sourceWaitlistFolio})` : 'Registro Manual (Admin)'}
          </h4>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal de registro manual"
            className="text-emerald-300 hover:text-white p-1 rounded-lg cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {sourceWaitlistFolio && (
          <div className="bg-sky-950/60 border border-sky-400/50 rounded-xl px-3 py-2 text-[11px] text-sky-200">
            Al guardar, la entrada <strong>{sourceWaitlistFolio}</strong> se marcará automáticamente como{' '}
            <strong>Convertido</strong> y se copiará su academia (si tenía).
          </div>
        )}

        <div className="space-y-2.5 text-xs">
          <div>
            <label htmlFor="new-nombre" className="text-emerald-300 font-bold block mb-1">
              Nombre completo
            </label>
            <input
              id="new-nombre"
              type="text"
              required
              placeholder="Nombre completo del jugador"
              value={newForm.nombre}
              onChange={(e) => onChangeForm({ ...newForm, nombre: e.target.value })}
              className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="new-dob" className="text-emerald-300 font-bold block mb-1">
                Nacimiento
              </label>
              <input
                id="new-dob"
                type="date"
                required
                value={newForm.fechaNacimiento}
                onChange={(e) => onChangeForm({ ...newForm, fechaNacimiento: e.target.value })}
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
              />
            </div>
            <div>
              <label htmlFor="new-wa" className="text-emerald-300 font-bold block mb-1">
                WhatsApp (10 dig.)
              </label>
              <input
                id="new-wa"
                type="tel"
                inputMode="numeric"
                maxLength={10}
                required
                placeholder="6181234567"
                value={newForm.whatsapp}
                onChange={(e) =>
                  onChangeForm({ ...newForm, whatsapp: e.target.value.replace(/\D/g, '') })
                }
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white font-mono"
              />
            </div>
          </div>
          <div>
            <label htmlFor="new-email" className="text-emerald-300 font-bold block mb-1">
              Correo electrónico
            </label>
            <input
              id="new-email"
              type="email"
              required
              placeholder="correo@ejemplo.com"
              value={newForm.correo}
              onChange={(e) => onChangeForm({ ...newForm, correo: e.target.value })}
              className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="new-cat" className="text-emerald-300 font-bold block mb-1">
                Categoría
              </label>
              <select
                id="new-cat"
                value={newForm.categoria}
                onChange={(e) =>
                  onChangeForm({ ...newForm, categoria: e.target.value as TournamentCategory })
                }
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
              >
                {TOURNAMENT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="new-pago" className="text-emerald-300 font-bold block mb-1">
                Estatus de pago
              </label>
              <select
                id="new-pago"
                value={newForm.estatusPago}
                onChange={(e) =>
                  onChangeForm({
                    ...newForm,
                    estatusPago: e.target.value as 'pendiente' | 'pagado',
                  })
                }
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
              >
                <option value="pagado">Pagado</option>
                <option value="pendiente">Pendiente</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label htmlFor="new-academia" className="text-emerald-300 font-bold block mb-1">
                Academia o club (opcional)
              </label>
              <input
                id="new-academia"
                type="text"
                maxLength={80}
                placeholder="Ej. Academia Alfil"
                value={newForm.academia}
                onChange={(e) => onChangeForm({ ...newForm, academia: e.target.value })}
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
              />
            </div>

            <div>
              <label htmlFor="new-metodo-pago" className="text-emerald-300 font-bold block mb-1">
                Forma de pago
              </label>
              <select
                id="new-metodo-pago"
                value={newForm.metodoPago}
                onChange={(e) => {
                  const nextMethod = e.target.value as PaymentMethod;
                  onChangeForm({ ...newForm, metodoPago: nextMethod });
                  if (nextMethod === 'efectivo') {
                    onChangeReceipt(null);
                  }
                }}
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
              >
                <option value="transferencia">Transferencia</option>
                <option value="efectivo">Efectivo</option>
              </select>
            </div>
          </div>

          {newForm.metodoPago === 'efectivo' && (
            <div>
              <label htmlFor="new-recibido-por" className="text-emerald-300 font-bold block mb-1">
                ¿Quién recibió el efectivo? (opcional)
              </label>
              <input
                id="new-recibido-por"
                type="text"
                maxLength={80}
                placeholder="Nombre de quien recibió el efectivo"
                value={newForm.efectivoRecibidoPor}
                onChange={(e) =>
                  onChangeForm({ ...newForm, efectivoRecibidoPor: e.target.value })
                }
                className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
              />
            </div>
          )}

          <div>
            <label htmlFor="new-tutor" className="text-emerald-300 font-bold block mb-1">
              Madre, padre o tutor (si es menor de 18)
            </label>
            <input
              id="new-tutor"
              type="text"
              placeholder="Nombre completo del tutor"
              value={newForm.nombreTutor}
              onChange={(e) => onChangeForm({ ...newForm, nombreTutor: e.target.value })}
              className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
            />
          </div>

          {newForm.metodoPago !== 'efectivo' && (
            <div className="bg-emerald-950/80 border border-emerald-800 rounded-xl p-3">
              <label
                htmlFor="new-receipt-file"
                className="text-[11px] font-bold text-amber-300 flex items-center gap-1 mb-1.5"
              >
                <Receipt size={13} aria-hidden="true" />
                <span>Foto de recibo (opcional en alta manual)</span>
              </label>
              <input
                id="new-receipt-file"
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    const processed = await processReceiptFile(f);
                    onChangeReceipt(processed);
                  } catch (err) {
                    onNotify(err instanceof Error ? err.message : 'Archivo no válido.', 'error');
                  }
                }}
                className="text-[11px] text-emerald-200 w-full"
              />
              {newReceipt && (
                <p className="text-[10px] text-emerald-400 mt-1">
                  Listo: {newReceipt.fileName} ({Math.round(newReceipt.fileSize / 1024)} KB)
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-xs font-bold cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-emerald-950 text-xs font-black cursor-pointer"
          >
            {saving ? 'Guardando...' : 'Registrar'}
          </button>
        </div>
      </form>
    </div>
  );
};

export const AdminHistoryModal: React.FC<{
  participant: Participant;
  onClose: () => void;
}> = ({ participant, onClose }) => {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, onClose, true);
  const history = Array.isArray(participant.historial) ? participant.historial : [];

  return (
    <div
      className="fixed inset-0 z-[65] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-modal-title"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Cerrar historial"
        onClick={onClose}
        className="fixed inset-0 bg-transparent cursor-default"
      />
      <div
        ref={ref}
        tabIndex={-1}
        className="relative z-10 bg-[#0b3320] border-2 border-amber-400 rounded-2xl max-w-lg w-full p-5 space-y-3 text-white shadow-2xl focus:outline-none"
      >
        <div className="flex items-center justify-between border-b border-emerald-800 pb-2">
          <h4
            id="history-modal-title"
            className="font-festive text-lg text-yellow-300 flex items-center gap-2"
          >
            <History size={18} aria-hidden="true" />
            <span>Bitácora · {participant.folio}</span>
          </h4>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar historial"
            className="text-emerald-300 hover:text-white p-1 rounded-lg cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <p className="text-xs text-emerald-200">
          Participante: <strong className="text-white">{participant.nombre}</strong>
        </p>

        {participant.pagadoPor && (
          <div className="bg-emerald-950/90 border border-emerald-700 rounded-xl p-3 text-xs text-emerald-200">
            <strong className="text-emerald-300 block">Validación de pago</strong>
            <span>
              Confirmado por <strong className="text-white">{participant.pagadoPor}</strong>{' '}
              {participant.pagadoEn
                ? `el ${new Date(participant.pagadoEn).toLocaleString('es-MX', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}`
                : ''}
            </span>
          </div>
        )}

        <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
          {history.length === 0 ? (
            <p className="text-xs text-emerald-400 py-4 text-center">
              Sin movimientos administrativos registrados aún.
            </p>
          ) : (
            [...history].reverse().map((entry, idx) => (
              <div
                key={`${entry.fecha}-${idx}`}
                className="bg-[#092b1a] border border-emerald-800 rounded-xl px-3 py-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-amber-300">{entry.accion}</strong>
                  <span className="text-[10px] text-emerald-400">
                    {new Date(entry.fecha).toLocaleString('es-MX', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </span>
                </div>
                <span className="text-[11px] text-emerald-200 block">Por: {entry.autor}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export const AdminReleaseKeyModal: React.FC<{
  saving: boolean;
  onRelease: (input: { correo?: string; whatsapp?: string }) => Promise<void>;
  onClose: () => void;
}> = ({ saving, onRelease, onClose }) => {
  const ref = useRef<HTMLFormElement>(null);
  const [correo, setCorreo] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  useFocusTrap(ref, onClose, true);

  return (
    <div
      className="fixed inset-0 z-[65] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="release-key-title"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Cerrar modal de liberación de llave"
        onClick={onClose}
        className="fixed inset-0 bg-transparent cursor-default"
      />
      <form
        ref={ref}
        tabIndex={-1}
        onSubmit={async (e) => {
          e.preventDefault();
          await onRelease({ correo, whatsapp });
        }}
        className="relative z-10 bg-[#0b3320] border-2 border-amber-400 rounded-2xl max-w-md w-full p-5 space-y-3 text-white shadow-2xl focus:outline-none text-xs"
      >
        <div className="flex items-center justify-between border-b border-emerald-800 pb-2">
          <h4
            id="release-key-title"
            className="font-festive text-lg text-yellow-300 flex items-center gap-2"
          >
            <KeyRound size={18} aria-hidden="true" />
            <span>Liberar correo o WhatsApp</span>
          </h4>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal de liberación de llave"
            className="text-emerald-300 hover:text-white p-1 rounded-lg cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <p className="text-emerald-200 leading-relaxed">
          Si un jugador reporta que su correo o WhatsApp aparece bloqueado como duplicado tras un intento fallido, puedes liberar su llave en{' '}
          <span className="font-mono text-white">/registro_llaves</span>.
        </p>

        <div>
          <label htmlFor="release-email" className="text-emerald-300 font-bold block mb-1">
            Correo electrónico (opcional)
          </label>
          <input
            id="release-email"
            type="email"
            placeholder="jugador@ejemplo.com"
            value={correo}
            onChange={(e) => setCorreo(e.target.value)}
            className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white"
          />
        </div>

        <div>
          <label htmlFor="release-wa" className="text-emerald-300 font-bold block mb-1">
            WhatsApp 10 dígitos (opcional)
          </label>
          <input
            id="release-wa"
            type="tel"
            inputMode="numeric"
            maxLength={10}
            placeholder="6181234567"
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value.replace(/\D/g, ''))}
            className="w-full bg-emerald-950 border border-emerald-700 rounded-xl px-3 py-2 text-white font-mono"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-emerald-900 hover:bg-emerald-800 font-bold cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving || (!correo.trim() && whatsapp.length !== 10)}
            className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-emerald-950 font-black cursor-pointer"
          >
            {saving ? 'Liberando...' : 'Liberar llave'}
          </button>
        </div>
      </form>
    </div>
  );
};

export const AdminConfirmDialog: React.FC<{
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  saving?: boolean;
  progressText?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}> = ({
  title,
  description,
  confirmLabel,
  danger = false,
  saving = false,
  progressText = null,
  onConfirm,
  onClose,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, onClose, true);

  return (
    <div
      className="fixed inset-0 z-[65] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Cerrar diálogo de confirmación"
        onClick={onClose}
        className="fixed inset-0 bg-transparent cursor-default"
      />
      <div
        ref={ref}
        tabIndex={-1}
        className={`relative z-10 bg-[#0b3320] border-2 ${
          danger ? 'border-red-500' : 'border-amber-400'
        } rounded-2xl max-w-md w-full p-5 text-center space-y-4 text-white shadow-2xl focus:outline-none`}
      >
        <AlertTriangle
          size={34}
          className={`${danger ? 'text-red-400' : 'text-amber-400'} mx-auto`}
          aria-hidden="true"
        />
        <h4
          id="confirm-dialog-title"
          className={`font-festive text-xl ${danger ? 'text-red-200' : 'text-yellow-300'}`}
        >
          {title}
        </h4>
        <p className="text-xs text-emerald-200 leading-relaxed">{description}</p>
        {saving && progressText && (
          <p
            role="status"
            aria-live="polite"
            className="text-xs font-bold text-amber-300 bg-emerald-950/90 border border-amber-400/40 rounded-xl py-2 px-3"
          >
            {progressText}
          </p>
        )}
        <div className="flex gap-2 justify-center">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-emerald-900 hover:bg-emerald-800 disabled:opacity-50 text-xs font-bold cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={onConfirm}
            className={`px-4 py-2 rounded-xl text-xs font-black cursor-pointer ${
              danger
                ? 'bg-red-600 hover:bg-red-500 text-white'
                : 'bg-amber-400 hover:bg-amber-300 text-emerald-950'
            }`}
          >
            {saving ? 'Procesando...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export const AdminConstanciaModal: React.FC<{
  participant: Participant;
  config: TournamentConfig;
  actorName: string;
  onMarkedSent: (sentAt: string, sentBy: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onClose: () => void;
}> = ({ participant, config, actorName, onMarkedSent, onNotify, onClose }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [busyAction, setBusyAction] = useState<'download' | 'share' | 'mark' | null>(null);
  useFocusTrap(ref, onClose, true);

  const statusLabel = getConstanciaStatusLabel(participant);
  const academia = cleanAcademia(participant.academia);
  const waText = buildAdminConstanciaWhatsAppText(participant, config);
  const waUrl = formatWhatsAppUrl(participant.whatsapp, waText);

  const handleDownload = async () => {
    setBusyAction('download');
    try {
      const { blob, fileName } = await generateConstanciaPdfBytes(participant, config);
      downloadPdfBlob(blob, fileName);
      onNotify(`Constancia ${fileName} descargada.`, 'success');
    } catch {
      onNotify('No se pudo generar el PDF de la constancia.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleShare = async () => {
    setBusyAction('share');
    try {
      const result = await shareOrDownloadConstanciaPdf(participant, config, {
        targetPhone: participant.whatsapp,
        message: waText,
      });
      if (result.status === 'shared') {
        onNotify('Constancia compartida desde tu dispositivo.', 'success');
      } else if (result.status === 'fallback') {
        onNotify(
          `PDF ${result.fileName} descargado. Usa «Enviar por WhatsApp» para adjuntarlo al chat.`,
          'success'
        );
      }
    } catch {
      onNotify('No se pudo compartir la constancia.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleMarkSent = async () => {
    setBusyAction('mark');
    try {
      const res = await markConstanciaSent(participant, actorName);
      onMarkedSent(res.sentAt, res.sentBy);
      onNotify(`Constancia de ${participant.folio} marcada como enviada.`, 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo registrar el envío de constancia.',
        'error'
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="constancia-modal-title"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Cerrar modal de constancia"
        onClick={onClose}
        className="fixed inset-0 bg-transparent cursor-default"
      />
      <div
        ref={ref}
        tabIndex={-1}
        className="relative z-10 bg-[#0b3320] border-2 border-amber-400 rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-5 space-y-4 text-white shadow-2xl focus:outline-none text-xs"
      >
        <div className="flex items-center justify-between border-b border-emerald-800 pb-2">
          <h4
            id="constancia-modal-title"
            className="font-festive text-lg text-yellow-300 flex items-center gap-2"
          >
            <FileBadge2 size={18} className="text-amber-400" aria-hidden="true" />
            <span>Constancia · {participant.folio}</span>
          </h4>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal de constancia"
            className="text-emerald-300 hover:text-white p-1 rounded-lg cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="bg-emerald-950/80 border border-emerald-800 rounded-xl p-3.5 space-y-1.5">
          <div className="flex justify-between gap-2">
            <span className="text-emerald-400">Participante:</span>
            <strong className="text-white text-right">{participant.nombre}</strong>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-emerald-400">Categoría:</span>
            <strong className="text-amber-200 text-right">
              {normalizeCategory(participant.categoria)}
            </strong>
          </div>
          {academia && (
            <div className="flex justify-between gap-2">
              <span className="text-emerald-400">Academia o club:</span>
              <strong className="text-emerald-100 text-right">{academia}</strong>
            </div>
          )}
          <div className="flex justify-between gap-2">
            <span className="text-emerald-400">Forma de pago:</span>
            <strong className="text-emerald-100 text-right">
              {getPaymentMethodLabel(participant.metodoPago)}
            </strong>
          </div>
          <div className="flex justify-between gap-2 border-t border-emerald-800/70 pt-1.5">
            <span className="text-emerald-400">Estado en PDF:</span>
            <strong
              className={
                participant.estatusPago === 'pagado' ? 'text-emerald-300' : 'text-amber-300'
              }
            >
              {statusLabel}
            </strong>
          </div>
        </div>

        {participant.constanciaEnviadaEn && (
          <div className="bg-emerald-500/15 border border-emerald-400/50 rounded-xl p-3 flex items-center gap-2 text-emerald-200">
            <CheckCircle2 size={16} className="text-emerald-300 shrink-0" aria-hidden="true" />
            <span>
              Marcada como enviada por{' '}
              <strong className="text-white">
                {participant.constanciaEnviadaPor || 'Administrador'}
              </strong>{' '}
              el{' '}
              {new Date(participant.constanciaEnviadaEn).toLocaleString('es-MX', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
              .
            </span>
          </div>
        )}

        <p className="text-[11px] text-emerald-200/90 bg-emerald-950/60 border border-emerald-800 rounded-xl p-3 leading-relaxed">
          {CONSTANCIA_SEMIAUTO_EXPLANATION}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleDownload()}
            className="flex items-center justify-center gap-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-emerald-950 font-black py-2.5 px-3 rounded-xl cursor-pointer"
          >
            {busyAction === 'download' ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Download size={15} />
            )}
            <span>Descargar PDF</span>
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleShare()}
            className="flex items-center justify-center gap-2 bg-emerald-800 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold py-2.5 px-3 rounded-xl border border-emerald-600 cursor-pointer"
          >
            {busyAction === 'share' ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Share2 size={15} />
            )}
            <span>Compartir archivo</span>
          </button>

          {waUrl ? (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 bg-green-600 hover:bg-green-500 text-white font-black py-2.5 px-3 rounded-xl sm:col-span-2"
            >
              <MessageCircle size={15} aria-hidden="true" />
              <span>Enviar por WhatsApp ({participant.whatsapp})</span>
            </a>
          ) : (
            <span className="text-center text-emerald-400 sm:col-span-2">
              Sin número WhatsApp válido para enlace directo.
            </span>
          )}
        </div>

        <div className="border-t border-emerald-800 pt-3 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleMarkSent()}
            className="inline-flex items-center gap-1.5 bg-emerald-950 hover:bg-emerald-900 disabled:opacity-60 text-amber-200 border border-amber-400/50 font-bold px-3.5 py-2 rounded-xl cursor-pointer"
          >
            {busyAction === 'mark' ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <CheckCircle2 size={14} />
            )}
            <span>Marcar constancia como enviada</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-emerald-900 hover:bg-emerald-800 font-bold cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
