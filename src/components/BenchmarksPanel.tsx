import React from 'react';
import {Fuel, RefreshCw, TrendingDown} from 'lucide-react';
import {
  FUEL_GRADE_OPTIONS,
  FuelGradeKey,
  GasStation,
  NationalBenchmarks,
  formatCurrency,
  getStationFuelPrice,
} from '../types/gas';

interface BenchmarksPanelProps {
  benchmarks: NationalBenchmarks | null;
  benchmarksError: string | null;
  isLoadingBenchmarks: boolean;
  stations: GasStation[];
  selectedGrade: FuelGradeKey;
  onRefreshBenchmarks: () => void;
}

export const BenchmarksPanel: React.FC<BenchmarksPanelProps> = ({
  benchmarks,
  benchmarksError,
  isLoadingBenchmarks,
  stations,
  selectedGrade,
  onRefreshBenchmarks,
}) => {
  const gradeInfo = FUEL_GRADE_OPTIONS.find((g) => g.key === selectedGrade);
  const pricedStations = stations
    .map((s) => ({station: s, entry: getStationFuelPrice(s, selectedGrade)}))
    .filter((item): item is {station: GasStation; entry: NonNullable<ReturnType<typeof getStationFuelPrice>>} => item.entry !== null);

  const localLowest =
    pricedStations.length > 0
      ? Math.min(...pricedStations.map((p) => p.entry.price))
      : null;
  const localAvg =
    pricedStations.length > 0
      ? pricedStations.reduce((acc, p) => acc + p.entry.price, 0) / pricedStations.length
      : null;

  const nationalGradeAvg =
    benchmarks && gradeInfo ? benchmarks[gradeInfo.benchmarkKey] : null;
  const savingsPer15Gal =
    localLowest !== null && localAvg !== null
      ? Math.max(0, (localAvg - localLowest) * 15)
      : null;

  const rows: Array<{label: string; value: number | null; unit: string}> = benchmarks
    ? [
        {label: 'Regular Unleaded', value: benchmarks.regular, unit: '/ gal'},
        {label: 'Midgrade', value: benchmarks.midgrade, unit: '/ gal'},
        {label: 'Premium Unleaded', value: benchmarks.premium, unit: '/ gal'},
        {label: 'Diesel', value: benchmarks.diesel, unit: '/ gal'},
        {label: 'E85 Flex Fuel', value: benchmarks.e85, unit: '/ gal'},
        {label: 'Electric Charging', value: benchmarks.electric, unit: '/ kWh'},
        {label: 'CNG', value: benchmarks.cng, unit: '/ GGE'},
        {label: 'LPG Propane', value: benchmarks.lpg, unit: '/ gal'},
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Local vs. National Fuel Market
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Live comparison for {gradeInfo?.label ?? 'Regular'} against the U.S. Department of Energy national benchmark.
            </p>
          </div>
          <TrendingDown className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Local Lowest ({gradeInfo?.shortLabel})
            </div>
            <div className="mt-1 font-price text-2xl font-bold text-emerald-700 dark:text-emerald-400">
              {localLowest !== null ? formatCurrency(localLowest) : '—'}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Local Average ({pricedStations.length} stations)
            </div>
            <div className="mt-1 font-price text-2xl font-bold text-slate-900 dark:text-slate-100">
              {localAvg !== null ? formatCurrency(localAvg) : '—'}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              U.S. DOE National Avg
            </div>
            <div className="mt-1 font-price text-2xl font-bold text-slate-900 dark:text-slate-100">
              {nationalGradeAvg !== null ? formatCurrency(nationalGradeAvg) : '—'}
            </div>
            {savingsPer15Gal !== null && savingsPer15Gal > 0.1 && (
              <div className="mt-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                Save up to {formatCurrency(savingsPer15Gal)} per 15-gal tank locally
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Fuel className="w-5 h-5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Official U.S. National Fuel Benchmarks
            </h3>
          </div>
          <button
            type="button"
            onClick={onRefreshBenchmarks}
            disabled={isLoadingBenchmarks}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoadingBenchmarks ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>

        {benchmarksError && !benchmarks && (
          <p className="mt-3 text-xs text-rose-600 dark:text-rose-400">
            {benchmarksError}
          </p>
        )}

        <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((row) => (
            <div
              key={row.label}
              className="py-3 flex items-center justify-between gap-4 text-sm"
            >
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {row.label}
              </span>
              <span className="font-price font-bold text-slate-900 dark:text-slate-100">
                {row.value !== null ? (
                  <>
                    {formatCurrency(row.value)}{' '}
                    <span className="text-xs font-normal text-slate-500">{row.unit}</span>
                  </>
                ) : (
                  '—'
                )}
              </span>
            </div>
          ))}
        </div>

        {benchmarks && (
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            Source: {benchmarks.source} · Synced{' '}
            {new Date(benchmarks.fetchedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </p>
        )}
      </div>
    </div>
  );
};
