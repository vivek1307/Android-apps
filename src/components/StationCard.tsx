import React from 'react';
import {Bookmark, Loader2, Navigation, Star} from 'lucide-react';
import {
  FUEL_GRADE_OPTIONS,
  FuelGradeKey,
  GasStation,
  NationalBenchmarks,
  formatCurrency,
  formatRelativeTime,
  getFuelDisplayLabel,
  getStationFuelPrice,
} from '../types/gas';

interface StationCardProps {
  station: GasStation;
  selectedGrade: FuelGradeKey;
  isSelected: boolean;
  isCheapest: boolean;
  isSaved: boolean;
  isPriceRefreshing?: boolean;
  benchmarks: NationalBenchmarks | null;
  reorderBar?: React.ReactNode;
  directionsHref?: string | null;
  directionsLabel?: string;
  distanceSuffix?: string;
  onSelect: (station: GasStation) => void;
  onToggleSave: (station: GasStation) => void;
}

export const StationCard: React.FC<StationCardProps> = ({
  station,
  selectedGrade,
  isSelected,
  isCheapest,
  isSaved,
  isPriceRefreshing = false,
  benchmarks,
  reorderBar,
  directionsHref,
  directionsLabel,
  distanceSuffix,
  onSelect,
  onToggleSave,
}) => {
  const activeFuel = getStationFuelPrice(station, selectedGrade);
  const gradeConfig = FUEL_GRADE_OPTIONS.find((g) => g.key === selectedGrade);
  const nationalAvg =
    benchmarks && gradeConfig ? benchmarks[gradeConfig.benchmarkKey] : null;

  const deltaVsAvg =
    activeFuel && nationalAvg !== null && activeFuel.currencyCode === 'USD'
      ? activeFuel.price - nationalAvg
      : null;

  const directionsUrl =
    directionsHref ||
    station.googleMapsUri ||
    `https://www.google.com/maps/dir/?api=1&destination=${station.lat},${station.lng}`;

  const fuelPrices = station.fuelPrices ?? [];
  const primaryGrades = fuelPrices
    .filter((fp) =>
      ['REGULAR_UNLEADED', 'MIDGRADE', 'PREMIUM', 'DIESEL', 'E85', 'SP95', 'SP98'].includes(
        fp.type
      )
    )
    .slice(0, 4);

  return (
    <article
      onClick={() => onSelect(station)}
      className={`rounded-2xl p-4 transition-colors cursor-pointer border ${
        isSelected
          ? 'bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-600 dark:border-emerald-500'
          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
      }`}
    >
      {reorderBar}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {station.name}
            </h3>
            {!isPriceRefreshing && isCheapest && activeFuel && (
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                Lowest
              </span>
            )}
          </div>

          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 truncate">
            {station.address}
          </p>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-price font-medium text-slate-700 dark:text-slate-300">
              {station.distanceMiles.toFixed(1)} mi
              {distanceSuffix ? ` ${distanceSuffix}` : ''}
            </span>
            {!isPriceRefreshing && activeFuel?.updateTime && (
              <>
                <span aria-hidden="true">·</span>
                <span>Updated {formatRelativeTime(activeFuel.updateTime)}</span>
              </>
            )}
            {station.rating !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Star className="w-3 h-3 text-amber-500 fill-amber-500" aria-hidden="true" />
                  <span>{station.rating.toFixed(1)}</span>
                  {station.userRatingCount ? (
                    <span className="text-slate-400">({station.userRatingCount})</span>
                  ) : null}
                </span>
              </>
            )}
            {station.isOpenNow !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    station.isOpenNow
                      ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                      : 'text-rose-600 dark:text-rose-400 font-medium'
                  }
                >
                  {station.isOpenNow ? 'Open now' : 'Closed'}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="text-right shrink-0">
          {isPriceRefreshing ? (
            <div className="flex flex-col items-end gap-1.5 py-0.5" aria-live="polite">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                <span>Updating…</span>
              </div>
              <div className="h-4 w-16 rounded bg-slate-200/80 dark:bg-slate-800 animate-pulse" />
            </div>
          ) : activeFuel ? (
            <>
              <div
                className={`font-price text-2xl font-bold tracking-tight ${
                  isCheapest
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {formatCurrency(activeFuel.price, activeFuel.currencyCode)}
              </div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {getFuelDisplayLabel(activeFuel.type)}
              </div>
              {deltaVsAvg !== null && (
                <div
                  className={`mt-0.5 font-price text-[11px] font-semibold ${
                    deltaVsAvg <= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {deltaVsAvg <= 0
                    ? `-${formatCurrency(Math.abs(deltaVsAvg))} vs US avg`
                    : `+${formatCurrency(deltaVsAvg)} vs US avg`}
                </div>
              )}
            </>
          ) : (
            <div className="text-xs font-medium text-slate-400 dark:text-slate-500 py-1">
              Price not reported
            </div>
          )}
        </div>
      </div>

      {isPriceRefreshing ? (
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-4 gap-2">
          {[0, 1, 2, 3].map((slot) => (
            <div key={slot} className="space-y-1">
              <div className="h-3 w-12 rounded bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
              <div className="h-4 w-10 rounded bg-slate-200/90 dark:bg-slate-800 animate-pulse" />
            </div>
          ))}
        </div>
      ) : (
        primaryGrades.length > 0 && (
          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-4 gap-2">
            {primaryGrades.map((fp) => (
              <div key={fp.type} className="min-w-0">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {getFuelDisplayLabel(fp.type)}
                </div>
                <div className="font-price text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {formatCurrency(fp.price, fp.currencyCode)}
                </div>
              </div>
            ))}
          </div>
        )
      )}

      <div
        className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2">
          <a
            href={directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{directionsLabel || 'Directions'}</span>
          </a>
        </div>

        <button
          type="button"
          onClick={() => onToggleSave(station)}
          aria-label={isSaved ? 'Remove from saved stations' : 'Save station'}
          className={`inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded-lg border transition-colors cursor-pointer ${
            isSaved
              ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300'
              : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
        </button>
      </div>
    </article>
  );
};
