import React from 'react';
import {
  CategoryPrizes,
  PrizeCategoryKey,
  TournamentConfig,
} from '../types/tournament';
import {
  computePrizesTotals,
  formatCurrencyMXN,
  formatPrizeSlot,
  isValidPrizeSlot,
  resolveAgeLimits,
  resolvePrizes,
} from '../utils/tournamentUtils';

interface PrizesTableProps {
  config?: Pick<TournamentConfig, 'premios' | 'edadMaxInfantil' | 'edadMaxJuvenil'>;
  premios?: Partial<Record<PrizeCategoryKey, Partial<CategoryPrizes>>> | null;
  compact?: boolean;
  showSpecialNote?: boolean;
}

const ROWS: Array<{ key: PrizeCategoryKey; label: string; icon: string; badgeClass: string }> = [
  {
    key: 'infantil',
    label: 'Infantil',
    icon: '♟',
    badgeClass: 'text-sky-200',
  },
  {
    key: 'juvenil',
    label: 'Juvenil',
    icon: '♞',
    badgeClass: 'text-emerald-200',
  },
  {
    key: 'libre',
    label: 'Libre',
    icon: '♚',
    badgeClass: 'text-yellow-300',
  },
];

export const PrizesTable: React.FC<PrizesTableProps> = ({
  config,
  premios: rawPremios,
  compact = false,
  showSpecialNote = false,
}) => {
  const sourcePremios = rawPremios !== undefined ? rawPremios : resolvePrizes(config);
  const totals = computePrizesTotals(sourcePremios);
  const limits = resolveAgeLimits(config);

  const getAgeSubtitle = (key: PrizeCategoryKey) => {
    if (key === 'infantil') return `${limits.edadMaxInfantil} años o menos`;
    if (key === 'juvenil') return `${limits.edadMaxInfantil + 1} a ${limits.edadMaxJuvenil} años`;
    return 'Todas las edades';
  };

  const renderSlotCell = (slot: CategoryPrizes['primero'] | undefined) => {
    const formatted = formatPrizeSlot(slot);
    if (!formatted || !isValidPrizeSlot(slot)) {
      return <span className="text-emerald-400/70 italic text-xs">Por definir</span>;
    }
    if (slot.tipo === 'efectivo') {
      return (
        <span className="inline-flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-1 font-bold text-yellow-300">
          <span>{formatCurrencyMXN(slot.monto)}</span>
          <span className="text-[10px] uppercase tracking-wide bg-amber-400/20 text-amber-200 border border-amber-400/50 px-1.5 py-0.5 rounded w-fit">
            en efectivo
          </span>
        </span>
      );
    }
    return (
      <span className="text-emerald-100 font-medium">
        <strong className="text-white">{formatCurrencyMXN(slot.monto)}</strong>{' '}
        <span className="text-emerald-300/90 text-xs">en premios</span>
      </span>
    );
  };

  const cellPad = compact ? 'px-3 py-2.5 text-xs sm:text-sm' : 'px-4 py-3.5 text-xs sm:text-sm';

  return (
    <div
      data-testid="prizes-table"
      className="bg-[#0b3320] rounded-2xl border border-emerald-600/50 shadow-xl overflow-hidden"
    >
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[540px]">
          <thead>
            <tr className="bg-emerald-950/90 border-b border-emerald-700/70 text-[11px] sm:text-xs uppercase tracking-wider text-amber-300">
              <th scope="col" className={cellPad}>
                Categoría
              </th>
              <th scope="col" className={cellPad}>
                1.er lugar
              </th>
              <th scope="col" className={cellPad}>
                2.º lugar
              </th>
              <th scope="col" className={cellPad}>
                3.er lugar
              </th>
              <th scope="col" className={`${cellPad} text-right`}>
                Subtotal
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-emerald-800/70">
            {ROWS.map((row) => {
              const catData = sourcePremios?.[row.key];
              const subtotal = totals.subtotals[row.key];
              return (
                <tr key={row.key} className="hover:bg-emerald-900/30 transition-colors">
                  <th scope="row" className={`${cellPad} font-bold align-middle`}>
                    <div className="flex items-center gap-2">
                      <span aria-hidden="true" className="text-base">
                        {row.icon}
                      </span>
                      <div>
                        <span className={`font-festive text-sm sm:text-base block leading-tight ${row.badgeClass}`}>
                          {row.label}
                        </span>
                        <span className="text-[11px] font-normal text-emerald-300/80 block">
                          {getAgeSubtitle(row.key)}
                        </span>
                      </div>
                    </div>
                  </th>
                  <td className={`${cellPad} align-middle`}>{renderSlotCell(catData?.primero)}</td>
                  <td className={`${cellPad} align-middle`}>{renderSlotCell(catData?.segundo)}</td>
                  <td className={`${cellPad} align-middle`}>{renderSlotCell(catData?.tercero)}</td>
                  <td className={`${cellPad} align-middle text-right font-bold text-amber-200 tabular-nums`}>
                    {subtotal !== null ? formatCurrencyMXN(subtotal) : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {totals.isComplete && totals.total !== null && (
            <tfoot>
              <tr className="bg-emerald-950/95 border-t-2 border-amber-400/60">
                <td colSpan={4} className={`${cellPad} text-emerald-100`}>
                  <span className="font-festive text-sm sm:text-base text-yellow-300">
                    Total en premios: {formatCurrencyMXN(totals.total)} MXN
                  </span>
                  <span className="block sm:inline sm:ml-2 text-[11px] sm:text-xs text-emerald-300">
                    ({formatCurrencyMXN(totals.totalEfectivo)} en efectivo +{' '}
                    {formatCurrencyMXN(totals.totalEnPremios)} en premios)
                  </span>
                </td>
                <td className={`${cellPad} text-right font-festive text-base sm:text-lg text-yellow-300 tabular-nums`}>
                  {formatCurrencyMXN(totals.total)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <div className="px-4 py-2.5 bg-emerald-950/60 border-t border-emerald-800/70 text-[11px] sm:text-xs text-emerald-300/90 space-y-1">
        <p>
          <strong className="text-amber-200">Nota:</strong> Los montos indicados como{' '}
          <em>«en premios»</em> corresponden a premios en especie, cortesías o tarjetas de regalo de
          patrocinadores (no equivalen a efectivo).
        </p>
        {showSpecialNote && (
          <p>
            Además se otorgarán premios especiales a <strong className="text-white">Mejor Femenil</strong>{' '}
            y <strong className="text-white">Mejor Aficionado</strong> de la categoría Libre.
          </p>
        )}
      </div>
    </div>
  );
};
