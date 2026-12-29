import React, {FormEvent, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertCircle,
  ArrowDownUp,
  ArrowUpNarrowWide,
  Clock,
  Crosshair,
  Flag,
  Fuel,
  Loader2,
  MapPin,
  Route as RouteIcon,
  Search,
  X,
} from 'lucide-react';
import {useMapsLibrary} from '@vis.gl/react-google-maps';
import {useAutocompleteSuggestions} from '../hooks/useAutocompleteSuggestions';
import {
  FUEL_GRADE_OPTIONS,
  FuelGradeKey,
  GasStation,
  NationalBenchmarks,
  RouteGasStation,
  RouteLocation,
  RouteSummary,
  checkMapsQuotaError,
  formatCurrency,
  getStationFuelPrice,
} from '../types/gas';
import {StationCard} from './StationCard';

interface RouteLocationInputProps {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  onChangeText: (text: string) => void;
  onSelectResolved: (loc: RouteLocation) => void;
  onError: (msg: string) => void;
  icon: 'start' | 'end';
  trailingAction?: React.ReactNode;
}

const RouteLocationInput: React.FC<RouteLocationInputProps> = ({
  id,
  label,
  placeholder,
  value,
  onChangeText,
  onSelectResolved,
  onError,
  icon,
  trailingAction,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isResolving, setIsResolving] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const {suggestions, isLoading: isSuggesting, resetSession} =
    useAutocompleteSuggestions(value, isOpen);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleSuggestionClick = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!suggestion.placePrediction) return;
      setIsOpen(false);
      setIsResolving(true);
      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['location', 'formattedAddress', 'displayName'],
        });
        resetSession();
        const loc = place.location;
        if (loc) {
          const formatted =
            place.formattedAddress ||
            place.displayName ||
            suggestion.placePrediction.text.text;
          onSelectResolved({
            lat: loc.lat(),
            lng: loc.lng(),
            label: formatted,
          });
        } else {
          onError('Selected location did not include coordinates.');
        }
      } catch (err) {
        checkMapsQuotaError(err);
        onError('Unable to resolve that location. Please try another.');
      } finally {
        setIsResolving(false);
      }
    },
    [onSelectResolved, onError, resetSession]
  );

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0">
      <label
        htmlFor={id}
        className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1"
      >
        {label}
      </label>
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          {icon === 'start' ? (
            <span
              className="w-2.5 h-2.5 rounded-full bg-emerald-600 ring-4 ring-emerald-500/20 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
          ) : (
            <Flag
              className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
          )}

          <input
            id={id}
            type="text"
            value={value}
            onFocus={() => setIsOpen(true)}
            onChange={(e) => {
              onChangeText(e.target.value);
              setIsOpen(true);
            }}
            placeholder={placeholder}
            className="w-full min-h-[46px] pl-9 pr-9 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600 transition-all"
          />

          {isResolving ? (
            <Loader2
              className="w-4 h-4 animate-spin text-emerald-700 absolute right-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
          ) : value ? (
            <button
              type="button"
              onClick={() => {
                onChangeText('');
                resetSession();
              }}
              aria-label={`Clear ${label.toLowerCase()}`}
              className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          ) : null}
        </div>
        {trailingAction}
      </div>

      {isOpen && (suggestions.length > 0 || isSuggesting) && (
        <div className="absolute left-0 right-0 top-[74px] z-40 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg overflow-hidden">
          {isSuggesting && suggestions.length === 0 ? (
            <div className="px-4 py-3 text-xs text-slate-500 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              <span>Finding matching places...</span>
            </div>
          ) : (
            <ul role="listbox" className="divide-y divide-slate-100 dark:divide-slate-800">
              {suggestions.map((suggestion, idx) => {
                const text = suggestion.placePrediction?.text.text;
                if (!text) return null;
                return (
                  <li key={`${text}-${idx}`}>
                    <button
                      type="button"
                      onClick={() => void handleSuggestionClick(suggestion)}
                      className="w-full text-left px-4 py-3 min-h-[44px] flex items-center gap-2.5 text-sm text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <MapPin className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                      <span className="truncate">{text}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};

function formatDuration(totalMinutes: number): string {
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins === 0 ? `${hrs} hr` : `${hrs} hr ${mins} min`;
}

export interface RoutePricesPanelProps {
  selectedGrade: FuelGradeKey;
  onSelectGrade: (grade: FuelGradeKey) => void;
  showOnlyWithPrices: boolean;
  onTogglePricedOnly: () => void;
  benchmarks: NationalBenchmarks | null;
  savedIds: Set<string>;
  selectedStationId: string | null;
  onSelectStation: (station: GasStation) => void;
  onToggleSave: (station: GasStation) => void;
  startText: string;
  endText: string;
  startLocation: RouteLocation | null;
  endLocation: RouteLocation | null;
  routeSummary: RouteSummary | null;
  routeStations: RouteGasStation[];
  onStartTextChange: (text: string) => void;
  onEndTextChange: (text: string) => void;
  onStartLocationResolved: (loc: RouteLocation | null) => void;
  onEndLocationResolved: (loc: RouteLocation | null) => void;
  onRouteResultsLoaded: (
    summary: RouteSummary,
    stations: RouteGasStation[]
  ) => void;
}

export const RoutePricesPanel: React.FC<RoutePricesPanelProps> = ({
  selectedGrade,
  onSelectGrade,
  showOnlyWithPrices,
  onTogglePricedOnly,
  benchmarks,
  savedIds,
  selectedStationId,
  onSelectStation,
  onToggleSave,
  startText,
  endText,
  startLocation,
  endLocation,
  routeSummary,
  routeStations,
  onStartTextChange,
  onEndTextChange,
  onStartLocationResolved,
  onEndLocationResolved,
  onRouteResultsLoaded,
}) => {
  const placesLib = useMapsLibrary('places');
  const [isSearching, setIsSearching] = useState(false);
  const [isLocatingStartGps, setIsLocatingStartGps] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  const resolveFreeformAddress = useCallback(
    async (query: string): Promise<RouteLocation> => {
      if (placesLib?.Place) {
        try {
          const {places} = await placesLib.Place.searchByText({
            textQuery: query,
            fields: ['location', 'formattedAddress', 'displayName'],
            maxResultCount: 1,
          });
          const match = places?.[0];
          if (match?.location) {
            return {
              lat: match.location.lat(),
              lng: match.location.lng(),
              label: match.formattedAddress || match.displayName || query,
            };
          }
        } catch (err) {
          checkMapsQuotaError(err);
        }
      }

      const res = await fetch(
        `/api/geocode-address?q=${encodeURIComponent(query)}`
      );
      const data = (await res.json()) as {
        lat?: number;
        lng?: number;
        formattedAddress?: string;
        error?: string;
      };
      if (!res.ok || data.lat === undefined || data.lng === undefined) {
        throw new Error(data.error || `Could not locate "${query}"`);
      }
      return {
        lat: data.lat,
        lng: data.lng,
        label: data.formattedAddress || query,
      };
    },
    [placesLib]
  );

  const handleUseGpsForStart = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setRouteError(
        'Geolocation is not supported in this browser. Type a starting address instead.'
      );
      return;
    }
    setIsLocatingStartGps(true);
    setRouteError(null);

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        let label = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;

        try {
          const res = await fetch(
            `/api/reverse-geocode?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`
          );
          if (res.ok) {
            const geo = (await res.json()) as {shortLabel?: string};
            if (geo.shortLabel) label = geo.shortLabel;
          }
        } catch {
          // Keep coordinate label
        }

        onStartTextChange(label);
        onStartLocationResolved({lat, lng, label});
        setIsLocatingStartGps(false);
      },
      (geoError) => {
        setIsLocatingStartGps(false);
        if (geoError.code === geoError.PERMISSION_DENIED) {
          setRouteError(
            'GPS permission denied. Allow location access or type your starting address.'
          );
        } else {
          setRouteError(
            'Could not determine current GPS location. Enter your starting address manually.'
          );
        }
      },
      {enableHighAccuracy: true, timeout: 10000, maximumAge: 60000}
    );
  }, [onStartTextChange, onStartLocationResolved]);

  const handleSwapEndpoints = useCallback(() => {
    const prevStartText = startText;
    const prevStartLoc = startLocation;
    onStartTextChange(endText);
    onStartLocationResolved(endLocation);
    onEndTextChange(prevStartText);
    onEndLocationResolved(prevStartLoc);
  }, [
    startText,
    endText,
    startLocation,
    endLocation,
    onStartTextChange,
    onEndTextChange,
    onStartLocationResolved,
    onEndLocationResolved,
  ]);

  const handleSearchRoute = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      const trimmedStart = startText.trim();
      const trimmedEnd = endText.trim();
      if (!trimmedStart || !trimmedEnd) {
        setRouteError('Enter both a start location and an end destination.');
        return;
      }

      setIsSearching(true);
      setRouteError(null);

      try {
        const resolvedStart =
          startLocation && startLocation.label === trimmedStart
            ? startLocation
            : await resolveFreeformAddress(trimmedStart);

        const resolvedEnd =
          endLocation && endLocation.label === trimmedEnd
            ? endLocation
            : await resolveFreeformAddress(trimmedEnd);

        onStartTextChange(resolvedStart.label);
        onStartLocationResolved(resolvedStart);
        onEndTextChange(resolvedEnd.label);
        onEndLocationResolved(resolvedEnd);

        const res = await fetch('/api/route-gas-prices', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            origin: resolvedStart,
            destination: resolvedEnd,
          }),
        });

        const data = (await res.json()) as {
          route?: RouteSummary;
          stations?: RouteGasStation[];
          error?: string;
          quotaExceeded?: boolean;
        };

        if (data.quotaExceeded || res.status === 429) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }

        if (!res.ok || !data.route) {
          throw new Error(
            data.error || 'Unable to fetch gas prices along this route.'
          );
        }

        onRouteResultsLoaded(data.route, data.stations ?? []);
      } catch (err) {
        checkMapsQuotaError(err);
        setRouteError(
          err instanceof Error
            ? err.message
            : 'Unable to find gas prices along that route.'
        );
      } finally {
        setIsSearching(false);
      }
    },
    [
      startText,
      endText,
      startLocation,
      endLocation,
      resolveFreeformAddress,
      onStartTextChange,
      onEndTextChange,
      onStartLocationResolved,
      onEndLocationResolved,
      onRouteResultsLoaded,
    ]
  );

  // Strictly sort route stations from lowest price to highest price for the active fuel grade
  const sortedStations = useMemo(() => {
    const filtered = showOnlyWithPrices
      ? routeStations.filter((s) => getStationFuelPrice(s, selectedGrade) !== null)
      : routeStations;

    return [...filtered].sort((a, b) => {
      const priceA = getStationFuelPrice(a, selectedGrade)?.price ?? null;
      const priceB = getStationFuelPrice(b, selectedGrade)?.price ?? null;

      if (priceA === null && priceB === null) {
        return a.distanceFromStartMiles - b.distanceFromStartMiles;
      }
      if (priceA === null) return 1;
      if (priceB === null) return -1;
      if (priceA !== priceB) return priceA - priceB;

      const detourA = a.detourMinutes ?? Number.MAX_SAFE_INTEGER;
      const detourB = b.detourMinutes ?? Number.MAX_SAFE_INTEGER;
      if (detourA !== detourB) return detourA - detourB;
      return a.distanceFromStartMiles - b.distanceFromStartMiles;
    });
  }, [routeStations, selectedGrade, showOnlyWithPrices]);

  const routePriceStats = useMemo(() => {
    const prices = routeStations
      .map((s) => getStationFuelPrice(s, selectedGrade)?.price)
      .filter((p): p is number => typeof p === 'number');
    const gradeMeta = FUEL_GRADE_OPTIONS.find((g) => g.key === selectedGrade);
    return {
      gradeLabel: gradeMeta?.label ?? 'Regular',
      pricedCount: prices.length,
      lowest: prices.length > 0 ? Math.min(...prices) : null,
      highest: prices.length > 0 ? Math.max(...prices) : null,
      average:
        prices.length > 0
          ? prices.reduce((sum, p) => sum + p, 0) / prices.length
          : null,
    };
  }, [routeStations, selectedGrade]);

  const cheapestRouteStationId = useMemo(() => {
    let bestId: string | null = null;
    let bestPrice = Infinity;
    for (const st of routeStations) {
      const entry = getStationFuelPrice(st, selectedGrade);
      if (entry && entry.price < bestPrice) {
        bestPrice = entry.price;
        bestId = st.id;
      }
    }
    return bestId;
  }, [routeStations, selectedGrade]);

  return (
    <section aria-label="Gas prices along route" className="space-y-4">
      {/* Start & End Destination Search Form */}
      <form
        onSubmit={(e) => void handleSearchRoute(e)}
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3"
      >
        <div className="flex flex-col md:flex-row md:items-end gap-3">
          <RouteLocationInput
            id="route-start-input"
            label="Start Location"
            placeholder="Starting address, city, or ZIP"
            value={startText}
            onChangeText={(txt) => {
              onStartTextChange(txt);
              onStartLocationResolved(null);
            }}
            onSelectResolved={(loc) => {
              onStartTextChange(loc.label);
              onStartLocationResolved(loc);
            }}
            onError={setRouteError}
            icon="start"
            trailingAction={
              <button
                type="button"
                onClick={handleUseGpsForStart}
                disabled={isLocatingStartGps}
                aria-label="Use current GPS location as start"
                title="Use current GPS location"
                className="min-w-[46px] min-h-[46px] px-3 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-xs font-semibold transition-colors shrink-0 cursor-pointer"
              >
                {isLocatingStartGps ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Crosshair className="w-4 h-4" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">GPS</span>
              </button>
            }
          />

          <button
            type="button"
            onClick={handleSwapEndpoints}
            aria-label="Swap start and end destinations"
            title="Swap start and destination"
            className="self-center md:self-end min-w-[42px] min-h-[42px] md:min-h-[46px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors shrink-0 cursor-pointer"
          >
            <ArrowDownUp className="w-4 h-4" aria-hidden="true" />
          </button>

          <RouteLocationInput
            id="route-end-input"
            label="End Destination"
            placeholder="Destination address, city, or ZIP"
            value={endText}
            onChangeText={(txt) => {
              onEndTextChange(txt);
              onEndLocationResolved(null);
            }}
            onSelectResolved={(loc) => {
              onEndTextChange(loc.label);
              onEndLocationResolved(loc);
            }}
            onError={setRouteError}
            icon="end"
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
          <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <ArrowUpNarrowWide
              className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0"
              aria-hidden="true"
            />
            <span>Results automatically ranked from lowest to highest price</span>
          </div>

          <button
            type="submit"
            disabled={isSearching || !startText.trim() || !endText.trim()}
            className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isSearching ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Search className="w-4 h-4" aria-hidden="true" />
            )}
            <span>Find Gas Along Route</span>
          </button>
        </div>
      </form>

      {/* Fuel Grade & Priced-Only Filter Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label="Fuel grade for route"
          className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-x-auto"
        >
          {FUEL_GRADE_OPTIONS.map((grade) => {
            const active = selectedGrade === grade.key;
            return (
              <button
                key={grade.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectGrade(grade.key)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {grade.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onTogglePricedOnly}
          className={`self-start md:self-auto min-h-[38px] px-3 py-1 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            showOnlyWithPrices
              ? 'bg-emerald-700 text-white border-emerald-700'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
          }`}
        >
          Priced only
        </button>
      </div>

      {routeError && (
        <div
          role="alert"
          className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-rose-800 dark:text-rose-200"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{routeError}</span>
        </div>
      )}

      {/* Route Summary & Lowest-to-Highest KPI Strip */}
      {routeSummary && (
        <div className="space-y-3">
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <RouteIcon
                className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0"
                aria-hidden="true"
              />
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                Via {routeSummary.description}
              </span>
            </div>
            <div className="flex items-center gap-3 font-price text-slate-600 dark:text-slate-300 shrink-0">
              <span>{routeSummary.distanceMiles.toFixed(1)} mi total</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{formatDuration(routeSummary.durationMinutes)}</span>
              </span>
            </div>
          </div>

          <div
            aria-label="Route price range"
            className="grid grid-cols-3 gap-2.5 sm:gap-4"
          >
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                Lowest {routePriceStats.gradeLabel}
              </div>
              <div className="mt-0.5 font-price text-lg sm:text-xl font-bold text-emerald-700 dark:text-emerald-400">
                {routePriceStats.lowest !== null
                  ? formatCurrency(routePriceStats.lowest)
                  : '—'}
              </div>
            </div>

            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                Route Average
              </div>
              <div className="mt-0.5 font-price text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                {routePriceStats.average !== null
                  ? formatCurrency(routePriceStats.average)
                  : '—'}
              </div>
            </div>

            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                Highest {routePriceStats.gradeLabel}
              </div>
              <div className="mt-0.5 font-price text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                {routePriceStats.highest !== null
                  ? formatCurrency(routePriceStats.highest)
                  : '—'}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Results List */}
      {isSearching ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center flex flex-col items-center justify-center min-h-[260px]">
          <Loader2
            className="w-7 h-7 animate-spin text-emerald-700"
            aria-hidden="true"
          />
          <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
            Calculating route &amp; checking live gas prices along the way...
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Ranking stations from lowest to highest {routePriceStats.gradeLabel.toLowerCase()} price
          </p>
        </div>
      ) : !routeSummary ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-10 text-center flex flex-col items-center justify-center min-h-[260px]">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
            <RouteIcon className="w-6 h-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-slate-100 text-balance">
            Compare Gas Prices Along Your Route
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-md">
            Enter a start location and end destination above to find gas stations along your driving route, automatically ordered from lowest price to highest.
          </p>
        </div>
      ) : sortedStations.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center">
          <Fuel className="w-8 h-8 text-slate-400 mx-auto" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
            No matching gas stations found along this route
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Try disabling the &ldquo;Priced only&rdquo; filter or searching a longer route.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {sortedStations.map((station, index) => {
            const activeFuel = getStationFuelPrice(station, selectedGrade);
            const routeHeaderBar = (
              <div className="-mx-4 -mt-4 mb-3 px-4 py-2 rounded-t-2xl border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 flex items-center justify-between gap-2 text-xs">
                <span className="font-price font-semibold text-slate-700 dark:text-slate-200">
                  {activeFuel ? `#${index + 1}` : 'Unpriced'}
                  {index === 0 && activeFuel ? ' · Cheapest on route' : ''}
                </span>
                <span className="text-slate-500 dark:text-slate-400 truncate">
                  {station.durationFromStartMinutes !== null
                    ? `${formatDuration(station.durationFromStartMinutes)} into trip`
                    : `${station.distanceFromStartMiles.toFixed(1)} mi from start`}
                  {station.detourMinutes !== null
                    ? station.detourMinutes === 0
                      ? ' · On route'
                      : ` · +${station.detourMinutes} min detour`
                    : ''}
                </span>
              </div>
            );

            return (
              <StationCard
                key={station.id}
                station={station}
                selectedGrade={selectedGrade}
                isSelected={station.id === selectedStationId}
                isCheapest={station.id === cheapestRouteStationId}
                isSaved={savedIds.has(station.id)}
                benchmarks={benchmarks}
                reorderBar={routeHeaderBar}
                directionsHref={station.routeDirectionsUri}
                directionsLabel={
                  station.routeDirectionsUri ? 'Add Stop' : 'Directions'
                }
                distanceSuffix="from start"
                onSelect={onSelectStation}
                onToggleSave={onToggleSave}
              />
            );
          })}
        </div>
      )}
    </section>
  );
};
