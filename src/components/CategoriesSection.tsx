import React, { useState } from 'react';
import {
  PrizeCategoryKey,
  TournamentCategory,
  TournamentConfig,
} from '../types/tournament';
import {
  deriveAgeCutoffs,
  extractEventDateParts,
  formatPrizeSlot,
  getDynamicCategoryDetails,
  resolveAgeLimits,
  resolvePrizes,
} from '../utils/tournamentUtils';
import { CheckCircle2, Award, HelpCircle, ArrowRight, Star } from 'lucide-react';

interface CategoriesSectionProps {
  config: TournamentConfig;
  onSelectCategory: (category: TournamentCategory) => void;
}

const PRIZE_KEY_BY_CATEGORY: Record<TournamentCategory, PrizeCategoryKey> = {
  Infantil: 'infantil',
  Juvenil: 'juvenil',
  Libre: 'libre',
};

export const CategoriesSection: React.FC<CategoriesSectionProps> = ({
  config,
  onSelectCategory,
}) => {
  const [testYear, setTestYear] = useState<string>('');
  const [hasRating, setHasRating] = useState<boolean | null>(null);
  const [recommendation, setRecommendation] = useState<{
    category: TournamentCategory;
    reason: string;
  } | null>(null);

  const eventParts = extractEventDateParts(config.fechaIso);
  const limits = resolveAgeLimits(config);
  const cutoffs = deriveAgeCutoffs(config.fechaIso, limits.edadMaxInfantil, limits.edadMaxJuvenil);
  const dynamicDetails = getDynamicCategoryDetails(
    config.fechaIso,
    limits.edadMaxInfantil,
    limits.edadMaxJuvenil
  );
  const premios = resolvePrizes(config);

  const calculateRecommendation = () => {
    const year = parseInt(testYear, 10);
    if (Number.isNaN(year) || year < 1920 || year > eventParts.year) {
      setRecommendation(null);
      return;
    }

    const approximateAge = eventParts.year - year;

    if (hasRating) {
      setRecommendation({
        category: 'Libre',
        reason:
          'Por reglamento oficial, las personas que cuenten con Elo FIDE deben inscribirse obligatoriamente en la categoría Libre (sin importar su edad) y no participan en la premiación de Mejor Aficionado.',
      });
    } else if (approximateAge <= limits.edadMaxInfantil) {
      setRecommendation({
        category: 'Infantil',
        reason: `Con aproximadamente ${approximateAge} años y sin Elo FIDE correspondes a la categoría Infantil (${limits.edadMaxInfantil} años o menos al ${cutoffs.eventDateSpanish}). También puedes optar por jugar en Libre si lo prefieres.`,
      });
    } else if (approximateAge <= limits.edadMaxJuvenil) {
      setRecommendation({
        category: 'Juvenil',
        reason: `Con aproximadamente ${approximateAge} años y sin Elo FIDE correspondes a la categoría Juvenil (de ${limits.edadMaxInfantil + 1} a ${limits.edadMaxJuvenil} años al ${cutoffs.eventDateSpanish}).`,
      });
    } else {
      setRecommendation({
        category: 'Libre',
        reason: `Al ser mayor de ${limits.edadMaxJuvenil} años sin rating oficial, compites en la categoría Libre y además calificas para el premio especial a Mejor Aficionado.`,
      });
    }
  };

  const handleApplyCategory = (cat: TournamentCategory) => {
    onSelectCategory(cat);
    const formElement = document.querySelector('#registro');
    if (formElement) {
      formElement.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const renderPrizeSummary = (category: TournamentCategory) => {
    const catPrizes = premios[PRIZE_KEY_BY_CATEGORY[category]];
    const first = formatPrizeSlot(catPrizes.primero) || 'Por definir';
    const second = formatPrizeSlot(catPrizes.segundo) || 'Por definir';
    const third = formatPrizeSlot(catPrizes.tercero) || 'Por definir';
    return (
      <ul className="text-[11px] text-emerald-100 pl-5 space-y-1 pt-1">
        <li>
          • <strong className={catPrizes.primero.tipo === 'efectivo' ? 'text-yellow-300' : 'text-white'}>1.er lugar:</strong>{' '}
          {first}
        </li>
        <li>
          • <strong className="text-white">2.º lugar:</strong> {second}
        </li>
        <li>
          • <strong className="text-white">3.er lugar:</strong> {third}
        </li>
      </ul>
    );
  };

  return (
    <section id="categorias" className="py-16 bg-[#0a2e1d] relative">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-12">
          <span className="text-amber-400 font-festive text-sm uppercase tracking-widest block mb-1">
            Bases Oficiales {eventParts.year}
          </span>
          <h2 className="font-festive text-3xl sm:text-4xl md:text-5xl text-yellow-300 drop-shadow">
            CATEGORÍAS DE COMPETENCIA
          </h2>
          <div className="w-24 h-1 bg-amber-400 mx-auto mt-3 rounded-full" />
          <p className="mt-3 text-emerald-200 text-sm sm:text-base font-round">
            Tres categorías abiertas para jugadores de todas las edades y niveles (edad cumplida al{' '}
            {cutoffs.eventDateSpanish}).
          </p>
        </div>

        {/* Categories Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-12 max-w-6xl mx-auto">
          {/* Card 1: Infantil */}
          <div className="bg-[#0e3b26] rounded-3xl p-6 border-2 border-sky-500/40 hover:border-amber-400/80 transition-all duration-300 shadow-xl flex flex-col justify-between group hover:-translate-y-1">
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="text-4xl" aria-hidden="true">
                  {dynamicDetails.Infantil.icon}
                </span>
                <span className={`text-xs font-bold px-3 py-1 rounded-full border ${dynamicDetails.Infantil.badgeColor}`}>
                  {dynamicDetails.Infantil.subtitle}
                </span>
              </div>

              <h3 className="font-festive text-2xl sm:text-3xl text-white group-hover:text-amber-300 transition-colors mb-2">
                {dynamicDetails.Infantil.title}
              </h3>

              <p className="text-emerald-200 text-xs sm:text-sm leading-relaxed mb-5">
                {dynamicDetails.Infantil.description}
              </p>

              <div className="bg-emerald-950/70 p-4 rounded-2xl border border-emerald-800 text-xs text-emerald-300 space-y-2">
                <div className="flex items-center gap-2 text-amber-300 font-bold">
                  <span aria-hidden="true">♟️</span>
                  <span>Requisito y Premiación:</span>
                </div>
                <p className="text-emerald-200 pl-5">{dynamicDetails.Infantil.ageRequirement}</p>
                {renderPrizeSummary('Infantil')}
                <div className="text-[11px] text-emerald-200/90 pl-5 pt-1">
                  • Regla oficial: jugadores con Elo FIDE deben inscribirse en Categoría Libre.
                </div>
              </div>
            </div>

            <div className="pt-6">
              <button
                type="button"
                onClick={() => handleApplyCategory('Infantil')}
                className="w-full bg-sky-800/90 hover:bg-amber-400 hover:text-emerald-950 text-sky-100 font-bold py-3 px-4 rounded-xl text-sm transition-all duration-200 flex items-center justify-center gap-2 shadow-lg cursor-pointer"
              >
                <span>Inscribirme en Infantil</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Card 2: Juvenil */}
          <div className="bg-[#0e3b26] rounded-3xl p-6 border-2 border-emerald-600/40 hover:border-amber-400/80 transition-all duration-300 shadow-xl flex flex-col justify-between group hover:-translate-y-1">
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="text-4xl" aria-hidden="true">
                  {dynamicDetails.Juvenil.icon}
                </span>
                <span className={`text-xs font-bold px-3 py-1 rounded-full border ${dynamicDetails.Juvenil.badgeColor}`}>
                  {dynamicDetails.Juvenil.subtitle}
                </span>
              </div>

              <h3 className="font-festive text-2xl sm:text-3xl text-white group-hover:text-amber-300 transition-colors mb-2">
                {dynamicDetails.Juvenil.title}
              </h3>

              <p className="text-emerald-200 text-xs sm:text-sm leading-relaxed mb-5">
                {dynamicDetails.Juvenil.description}
              </p>

              <div className="bg-emerald-950/70 p-4 rounded-2xl border border-emerald-800 text-xs text-emerald-300 space-y-2">
                <div className="flex items-center gap-2 text-amber-300 font-bold">
                  <span aria-hidden="true">♞</span>
                  <span>Requisito y Premiación:</span>
                </div>
                <p className="text-emerald-200 pl-5">{dynamicDetails.Juvenil.ageRequirement}</p>
                {renderPrizeSummary('Juvenil')}
                <div className="text-[11px] text-emerald-200/90 pl-5 pt-1">
                  • Regla oficial: jugadores con Elo FIDE deben inscribirse en Categoría Libre.
                </div>
              </div>
            </div>

            <div className="pt-6">
              <button
                type="button"
                onClick={() => handleApplyCategory('Juvenil')}
                className="w-full bg-emerald-800/90 hover:bg-amber-400 hover:text-emerald-950 text-emerald-100 font-bold py-3 px-4 rounded-xl text-sm transition-all duration-200 flex items-center justify-center gap-2 shadow-lg cursor-pointer"
              >
                <span>Inscribirme en Juvenil</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Card 3: Libre */}
          <div className="bg-[#0e3b26] rounded-3xl p-6 border-2 border-amber-500/50 hover:border-amber-400 transition-all duration-300 shadow-xl flex flex-col justify-between group hover:-translate-y-1 relative overflow-hidden">
            <div className="absolute top-0 right-0 bg-gradient-to-l from-amber-400 to-yellow-500 text-emerald-950 text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-bl-xl shadow">
              Categoría Principal
            </div>

            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="text-4xl" aria-hidden="true">
                  {dynamicDetails.Libre.icon}
                </span>
                <span className={`text-xs font-bold px-3 py-1 rounded-full border ${dynamicDetails.Libre.badgeColor}`}>
                  Ranqueados & Aficionados
                </span>
              </div>

              <h3 className="font-festive text-2xl sm:text-3xl text-yellow-300 group-hover:text-amber-200 transition-colors mb-2">
                Categoría Libre
              </h3>

              <p className="text-emerald-200 text-xs sm:text-sm leading-relaxed mb-5">
                {dynamicDetails.Libre.description}
              </p>

              <div className="bg-emerald-950/70 p-4 rounded-2xl border border-emerald-800 text-xs text-emerald-300 space-y-2">
                <div className="flex items-center gap-2 text-amber-300 font-bold">
                  <span aria-hidden="true">🏆</span>
                  <span>Premios y Reconocimientos:</span>
                </div>
                <p className="text-emerald-200 pl-5">{dynamicDetails.Libre.ageRequirement}</p>
                {renderPrizeSummary('Libre')}
                <ul className="text-[11px] text-emerald-200 pl-5 space-y-1 pt-1">
                  <li>
                    • Premio especial a la <strong className="text-pink-300">Mejor Femenil</strong>.
                  </li>
                  <li>
                    • Premio especial al{' '}
                    <strong className="text-amber-300">Mejor Aficionado</strong> (sin Elo FIDE).
                  </li>
                  <li>
                    • <strong className="text-amber-200">Jugadores con Elo FIDE:</strong> deben
                    inscribirse obligatoriamente aquí (sin importar su edad).
                  </li>
                </ul>
              </div>
            </div>

            <div className="pt-6">
              <button
                type="button"
                onClick={() => handleApplyCategory('Libre')}
                className="w-full bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 text-emerald-950 font-black py-3 px-4 rounded-xl text-sm transition-all duration-200 flex items-center justify-center gap-2 shadow-lg cursor-pointer"
              >
                <span>Inscribirme en Libre</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Special Recognitions Banner */}
        <div className="max-w-4xl mx-auto bg-gradient-to-r from-emerald-950 via-[#0e3c25] to-emerald-950 border border-amber-400/40 rounded-2xl p-4 sm:p-5 text-center mb-10 shadow-lg flex flex-col sm:flex-row items-center justify-around gap-3">
          <div className="flex items-center gap-2">
            <Star className="text-amber-400" size={18} aria-hidden="true" />
            <span className="text-xs sm:text-sm font-bold text-yellow-300">
              Premio Especial Mejor Femenil (Categoría Libre)
            </span>
          </div>
          <div className="hidden sm:block w-[1px] h-6 bg-emerald-700" />
          <div className="flex items-center gap-2">
            <Award className="text-amber-400" size={18} aria-hidden="true" />
            <span className="text-xs sm:text-sm font-bold text-yellow-300">
              Premio Especial Mejor Aficionado (Categoría Libre)
            </span>
          </div>
        </div>

        {/* Interactive Category Helper */}
        <div className="bg-[#082316] rounded-2xl p-6 sm:p-8 border border-emerald-700/60 max-w-3xl mx-auto shadow-xl">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-full bg-amber-400/20 text-amber-400 flex items-center justify-center shrink-0">
              <HelpCircle size={20} aria-hidden="true" />
            </div>
            <div>
              <h4 className="font-festive text-xl text-yellow-300">
                ¿Tienes dudas sobre qué categoría elegir?
              </h4>
              <p className="text-xs text-emerald-300">
                Ingresa tu año de nacimiento y te indicamos tu categoría reglamentaria aproximada al{' '}
                {cutoffs.eventDateSpanish}:
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
            <div className="sm:col-span-5">
              <label
                htmlFor="category-helper-year"
                className="text-xs text-emerald-200 block mb-1 font-medium"
              >
                Año de nacimiento:
              </label>
              <input
                id="category-helper-year"
                type="number"
                inputMode="numeric"
                placeholder="Ej. 2012"
                min={1920}
                max={eventParts.year}
                value={testYear}
                onChange={(e) => setTestYear(e.target.value)}
                className="w-full bg-emerald-950 text-white placeholder-emerald-500 border border-emerald-700 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="sm:col-span-4">
              <span className="text-xs text-emerald-200 block mb-1 font-medium">
                ¿Tienes Elo FIDE oficial?
              </span>
              <div className="flex gap-2" role="group" aria-label="¿Tienes Elo FIDE oficial?">
                <button
                  type="button"
                  onClick={() => setHasRating(false)}
                  aria-pressed={hasRating === false}
                  className={`flex-1 py-2 text-xs font-bold rounded-xl border transition-colors cursor-pointer ${
                    hasRating === false
                      ? 'bg-amber-400 text-emerald-950 border-amber-400'
                      : 'bg-emerald-950 text-emerald-300 border-emerald-700 hover:border-emerald-500'
                  }`}
                >
                  No
                </button>
                <button
                  type="button"
                  onClick={() => setHasRating(true)}
                  aria-pressed={hasRating === true}
                  className={`flex-1 py-2 text-xs font-bold rounded-xl border transition-colors cursor-pointer ${
                    hasRating === true
                      ? 'bg-amber-400 text-emerald-950 border-amber-400'
                      : 'bg-emerald-950 text-emerald-300 border-emerald-700 hover:border-emerald-500'
                  }`}
                >
                  Sí
                </button>
              </div>
            </div>

            <div className="sm:col-span-3 sm:pt-5">
              <button
                type="button"
                onClick={calculateRecommendation}
                disabled={!testYear}
                className="w-full bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-emerald-950 font-black py-2.5 px-3 rounded-xl text-xs sm:text-sm shadow transition-colors cursor-pointer"
              >
                Verificar
              </button>
            </div>
          </div>

          {recommendation && (
            <div
              role="status"
              aria-live="polite"
              className="mt-4 p-4 rounded-xl bg-emerald-900/60 border border-amber-400/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-fadeIn"
            >
              <div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={18} className="text-amber-400" aria-hidden="true" />
                  <span className="font-festive text-base text-yellow-300">
                    Tu categoría: <span className="underline">{recommendation.category}</span>
                  </span>
                </div>
                <p className="text-xs text-emerald-200 mt-1">{recommendation.reason}</p>
              </div>

              <button
                type="button"
                onClick={() => handleApplyCategory(recommendation.category)}
                className="shrink-0 bg-yellow-400 hover:bg-yellow-300 text-emerald-950 font-bold px-4 py-2 rounded-xl text-xs shadow cursor-pointer"
              >
                Inscribirme en {recommendation.category}
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
