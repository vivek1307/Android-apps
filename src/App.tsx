import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  APIProvider,
  APILoadingStatus,
  useApiLoadingStatus,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  Bookmark,
  Compass,
  Fuel,
  Loader2,
  Moon,
  RefreshCw,
  Route as RouteIcon,
  SlidersHorizontal,
  Sun,
  TrendingDown,
} from 'lucide-react';
import {AddressSearchBar} from './components/AddressSearchBar';
import {BenchmarksPanel} from './components/BenchmarksPanel';
import {OfflineIndicator} from './components/OfflineIndicator';
import {PWAInstallButton} from './components/PWAInstallButton';
import {RoutePricesPanel} from './components/RoutePricesPanel';
import {SavedStationsList} from './components/SavedStationsList';
import {StationCard} from './components/StationCard';
import {
  FUEL_GRADE_OPTIONS,
  FuelGradeKey,
  FuelPriceEntry,
  GasStation,
  NationalBenchmarks,
  RADIUS_OPTIONS_MILES,
  RouteGasStation,
  RouteLocation,
  RouteSummary,
  SearchOrigin,
  SortMode,
  checkMapsQuotaError,
  formatCurrency,
  getStationFuelPrice,
  haversineMiles,
} from './types/gas';

type ActiveTab = 'stations' | 'route' | 'saved' | 'benchmarks';

const SAVED_STATIONS_KEY = 'gasFinder_savedStations_v1';
const LAST_SEARCH_KEY = 'gasFinder_lastSearch_v1';
const THEME_KEY = 'gasFinder_theme_v1';

interface CachedSearchPayload {
  origin: SearchOrigin;
  stations: GasStation[];
  savedAt: string;
}

function normalizeStation(s: Partial<GasStation>): GasStation {
  return {
    id: s.id || '',
    name: s.name || 'Gas Station',
    address: s.address || 'Address unavailable',
    lat: Number(s.lat) || 0,
    lng: Number(s.lng) || 0,
    distanceMiles: Number(s.distanceMiles) || 0,
    rating: typeof s.rating === 'number' ? s.rating : null,
    userRatingCount: typeof s.userRatingCount === 'number' ? s.userRatingCount : null,
    isOpenNow: typeof s.isOpenNow === 'boolean' ? s.isOpenNow : null,
    googleMapsUri: s.googleMapsUri ?? null,
    fuelPrices: Array.isArray(s.fuelPrices) ? s.fuelPrices : [],
    acceptsCreditCards: typeof s.acceptsCreditCards === 'boolean' ? s.acceptsCreditCards : null,
  };
}

const StationSearchController: React.FC<{
  origin: SearchOrigin | null;
  radiusMiles: number;
  searchNonce: number;
  onSearchStart: () => void;
  onStationsLoaded: (stations: GasStation[], origin: SearchOrigin) => void;
  onSearchError: (message: string) => void;
}> = ({
  origin,
  radiusMiles,
  searchNonce,
  onSearchStart,
  onStationsLoaded,
  onSearchError,
}) => {
  const placesLib = useMapsLibrary('places');

  useEffect(() => {
    if (!origin || !placesLib?.Place) return;

    let cancelled = false;
    onSearchStart();

    const radiusMeters = Math.min(50000, Math.round(radiusMiles * 1609.34));

    placesLib.Place.searchNearby({
      fields: [
        'id',
        'displayName',
        'formattedAddress',
        'location',
        'fuelOptions',
        'regularOpeningHours',
        'utcOffsetMinutes',
        'rating',
        'userRatingCount',
        'googleMapsURI',
        'paymentOptions',
      ],
      includedPrimaryTypes: ['gas_station'],
      locationRestriction: {
        center: {lat: origin.lat, lng: origin.lng},
        radius: radiusMeters,
      },
      maxResultCount: 20,
      rankPreference: 'DISTANCE',
      internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
    })
      .then(async ({places}) => {
        if (cancelled) return;

        const mapped = await Promise.all(
          (places ?? []).map(async (place): Promise<GasStation | null> => {
            const loc = place.location;
            if (!loc) return null;
            const lat = loc.lat();
            const lng = loc.lng();

            const fuelPrices: FuelPriceEntry[] = (
              place.fuelOptions?.fuelPrices ?? []
            )
              .map((fp) => {
                const money = fp.price;
                if (!money) return null;
                const priceValue =
                  Number(money.units ?? 0) + Number(money.nanos ?? 0) / 1e9;
                if (!Number.isFinite(priceValue) || priceValue <= 0) return null;
                return {
                  type: String(fp.type ?? 'REGULAR_UNLEADED'),
                  price: priceValue,
                  currencyCode: money.currencyCode || 'USD',
                  updateTime: fp.updateTime
                    ? new Date(fp.updateTime).toISOString()
                    : null,
                };
              })
              .filter((item): item is FuelPriceEntry => item !== null);

            let isOpenNow: boolean | null = null;
            try {
              if (typeof place.isOpen === 'function') {
                const openStatus = await place.isOpen();
                if (typeof openStatus === 'boolean') {
                  isOpenNow = openStatus;
                }
              }
            } catch {
              isOpenNow = null;
            }

            return {
              id: place.id,
              name: place.displayName || 'Gas Station',
              address: place.formattedAddress || 'Address unavailable',
              lat,
              lng,
              distanceMiles: haversineMiles(origin.lat, origin.lng, lat, lng),
              rating: typeof place.rating === 'number' ? place.rating : null,
              userRatingCount:
                typeof place.userRatingCount === 'number'
                  ? place.userRatingCount
                  : null,
              isOpenNow,
              googleMapsUri: place.googleMapsURI || null,
              fuelPrices,
              acceptsCreditCards:
                place.paymentOptions?.acceptsCreditCards ?? null,
            };
          })
        );

        if (cancelled) return;

        const validStations = mapped.filter(
          (s): s is GasStation => s !== null
        );
        onStationsLoaded(validStations, origin);
      })
      .catch((err) => {
        if (cancelled) return;
        const isQuota = checkMapsQuotaError(err);
        onSearchError(
          isQuota
            ? 'Google Maps Platform quota reached for live station queries.'
            : err instanceof Error
              ? err.message
              : 'Unable to fetch nearby gas stations.'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [
    origin,
    radiusMiles,
    searchNonce,
    placesLib,
    onSearchStart,
    onStationsLoaded,
    onSearchError,
  ]);

  return null;
};

const MapsStatusMonitor: React.FC = () => {
  const status = useApiLoadingStatus();
  useEffect(() => {
    if (status === APILoadingStatus.AUTH_FAILURE) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  }, [status]);
  return null;
};

export default function App() {
  const [mapsApiKey, setMapsApiKey] = useState<string>(
    () => (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || ''
  );
  const [isConfigLoaded, setIsConfigLoaded] = useState<boolean>(
    Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY)
  );
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem(THEME_KEY) === 'dark';
  });

  const [activeTab, setActiveTab] = useState<ActiveTab>('stations');
  const [selectedGrade, setSelectedGrade] =
    useState<FuelGradeKey>('REGULAR_UNLEADED');
  const [radiusMiles, setRadiusMiles] = useState<number>(5);
  const [sortMode, setSortMode] = useState<SortMode>('cheapest');
  const [showOnlyWithPrices, setShowOnlyWithPrices] = useState<boolean>(false);

  const [origin, setOrigin] = useState<SearchOrigin | null>(null);
  const [stations, setStations] = useState<GasStation[]>([]);
  const [selectedStationId, setSelectedStationId] = useState<string | null>(
    null
  );
  const [searchNonce, setSearchNonce] = useState<number>(0);

  const [isLocatingGps, setIsLocatingGps] = useState(false);
  const [isSearchingStations, setIsSearchingStations] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [cachedNotice, setCachedNotice] = useState<string | null>(null);

  const [benchmarks, setBenchmarks] = useState<NationalBenchmarks | null>(null);
  const [benchmarksError, setBenchmarksError] = useState<string | null>(null);
  const [isLoadingBenchmarks, setIsLoadingBenchmarks] = useState(false);

  // Route tab state (preserved when switching tabs)
  const [routeStartText, setRouteStartText] = useState('');
  const [routeEndText, setRouteEndText] = useState('');
  const [routeStartLocation, setRouteStartLocation] =
    useState<RouteLocation | null>(null);
  const [routeEndLocation, setRouteEndLocation] =
    useState<RouteLocation | null>(null);
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [routeStations, setRouteStations] = useState<RouteGasStation[]>([]);

  const [savedStations, setSavedStations] = useState<GasStation[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_STATIONS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.map((item) => ({
            ...normalizeStation(item),
            // Never rely on stale prices saved in localStorage; live prices load when opening Saved
            fuelPrices: [],
          }))
        : [];
    } catch {
      return [];
    }
  });
  const [savedTabVisitNonce, setSavedTabVisitNonce] = useState(0);
  const [isRefreshingSaved, setIsRefreshingSaved] = useState(false);
  const [savedRefreshedAt, setSavedRefreshedAt] = useState<string | null>(null);
  const [savedRefreshError, setSavedRefreshError] = useState<string | null>(null);

  const savedStationsRef = useRef<GasStation[]>(savedStations);
  useEffect(() => {
    savedStationsRef.current = savedStations;
  }, [savedStations]);

  const originRef = useRef<SearchOrigin | null>(origin);
  useEffect(() => {
    originRef.current = origin;
  }, [origin]);

  const savedRefreshAbortRef = useRef<AbortController | null>(null);

  // Apply dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage quota errors
    }
  }, [isDark]);

  // Listen for Google Maps Platform quota events
  useEffect(() => {
    const handler = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Load runtime config if VITE_GOOGLE_MAPS_API_KEY wasn't bundled
  useEffect(() => {
    if (mapsApiKey) {
      setIsConfigLoaded(true);
      return;
    }
    fetch('/api/config')
      .then((res) => res.json())
      .then((data: {mapsApiKey?: string}) => {
        if (data.mapsApiKey) {
          setMapsApiKey(data.mapsApiKey);
        }
      })
      .catch(() => {
        // Handled cleanly below
      })
      .finally(() => setIsConfigLoaded(true));
  }, [mapsApiKey]);

  // Fetch live U.S. DOE FuelEconomy.gov national benchmarks
  const fetchBenchmarks = useCallback(() => {
    setIsLoadingBenchmarks(true);
    setBenchmarksError(null);
    fetch('/api/fuel-benchmarks')
      .then(async (res) => {
        const data = (await res.json()) as NationalBenchmarks & {
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load national fuel benchmarks');
        }
        setBenchmarks(data);
      })
      .catch((err) => {
        setBenchmarksError(
          err instanceof Error
            ? err.message
            : 'Unable to load national benchmarks.'
        );
      })
      .finally(() => setIsLoadingBenchmarks(false));
  }, []);

  useEffect(() => {
    fetchBenchmarks();
  }, [fetchBenchmarks]);

  // Trigger GPS location lookup
  const handleUseGps = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setErrorBanner(
        'Geolocation is not supported in this browser. Enter an address above to search.'
      );
      return;
    }
    setIsLocatingGps(true);
    setErrorBanner(null);
    setCachedNotice(null);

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

        setOrigin({lat, lng, label, mode: 'gps'});
        setActiveTab('stations');
        setSearchNonce((n) => n + 1);
        setIsLocatingGps(false);
      },
      (geoError) => {
        setIsLocatingGps(false);
        if (geoError.code === geoError.PERMISSION_DENIED) {
          setErrorBanner(
            'GPS location permission was denied. Allow location access or enter any street address or ZIP code.'
          );
        } else {
          setErrorBanner(
            'Could not determine GPS position. Please enter a street address, city, or ZIP code.'
          );
        }
      },
      {enableHighAccuracy: true, timeout: 10000, maximumAge: 60000}
    );
  }, []);

  // Auto-restore cached search or auto-locate if GPS permission is already granted
  useEffect(() => {
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({name: 'geolocation'})
        .then((status) => {
          if (status.state === 'granted') {
            handleUseGps();
          }
        })
        .catch(() => {
          // Permissions API unsupported
        });
    }

    try {
      const raw = localStorage.getItem(LAST_SEARCH_KEY);
      if (raw) {
        const cached = JSON.parse(raw) as CachedSearchPayload;
        if (cached.origin && Array.isArray(cached.stations)) {
          const normalized = cached.stations.map(normalizeStation);
          setOrigin((prev) => prev ?? cached.origin);
          setStations((prev) => (prev.length > 0 ? prev : normalized));
          if (!navigator.onLine) {
            setCachedNotice(
              `Showing cached results from ${new Date(cached.savedAt).toLocaleTimeString()}`
            );
          }
        }
      }
    } catch {
      // Ignore invalid cache
    }
  }, [handleUseGps]);

  const handleSelectAddressLocation = useCallback(
    (lat: number, lng: number, label: string, mode: 'address') => {
      setErrorBanner(null);
      setCachedNotice(null);
      setSelectedStationId(null);
      setOrigin({lat, lng, label, mode});
      setActiveTab('stations');
      setSearchNonce((n) => n + 1);
    },
    []
  );

  const handleSearchStart = useCallback(() => {
    setIsSearchingStations(true);
    setErrorBanner(null);
  }, []);

  const handleStationsLoaded = useCallback(
    (loaded: GasStation[], searchOrigin: SearchOrigin) => {
      setStations(loaded);
      setIsSearchingStations(false);
      setCachedNotice(null);
      try {
        const payload: CachedSearchPayload = {
          origin: searchOrigin,
          stations: loaded,
          savedAt: new Date().toISOString(),
        };
        localStorage.setItem(LAST_SEARCH_KEY, JSON.stringify(payload));
      } catch {
        // Ignore storage errors
      }
    },
    []
  );

  const handleSearchError = useCallback((message: string) => {
    setIsSearchingStations(false);
    setErrorBanner(message);
  }, []);

  const persistSavedMetadata = useCallback((list: GasStation[]) => {
    try {
      // Persist station identity & custom order without freezing historical fuel prices
      const toStore = list.map((s) => ({
        ...s,
        fuelPrices: [],
      }));
      localStorage.setItem(SAVED_STATIONS_KEY, JSON.stringify(toStore));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleToggleSaveStation = useCallback(
    (station: GasStation) => {
      setSavedStations((prev) => {
        const exists = prev.some((s) => s.id === station.id);
        const next = exists
          ? prev.filter((s) => s.id !== station.id)
          : [station, ...prev];
        persistSavedMetadata(next);
        return next;
      });
    },
    [persistSavedMetadata]
  );

  const handleReorderSavedStations = useCallback(
    (nextOrder: GasStation[]) => {
      setSavedStations(nextOrder);
      persistSavedMetadata(nextOrder);
    },
    [persistSavedMetadata]
  );

  const refreshSavedStations = useCallback(async () => {
    const currentList = savedStationsRef.current;
    if (currentList.length === 0) {
      setIsRefreshingSaved(false);
      setSavedRefreshError(null);
      return;
    }

    if (savedRefreshAbortRef.current) {
      savedRefreshAbortRef.current.abort();
    }
    const controller = new AbortController();
    savedRefreshAbortRef.current = controller;

    setIsRefreshingSaved(true);
    setSavedRefreshError(null);

    try {
      const res = await fetch('/api/refresh-saved-stations', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          placeIds: currentList.map((s) => s.id),
        }),
        signal: controller.signal,
      });

      const data = (await res.json()) as {
        stations?: Record<string, Partial<GasStation>>;
        failedIds?: string[];
        refreshedAt?: string;
        error?: string;
        quotaExceeded?: boolean;
      };

      if (controller.signal.aborted) return;

      if (res.status === 429 || data.quotaExceeded) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        setSavedRefreshError(
          data.error ||
            'Google Maps Platform quota reached while fetching current prices.'
        );
        return;
      }

      if (!res.ok) {
        throw new Error(
          data.error || 'Unable to fetch current prices for saved stations.'
        );
      }

      const freshById = data.stations ?? {};
      const currentOrigin = originRef.current;

      setSavedStations((prev) =>
        prev.map((existing) => {
          const fresh = freshById[existing.id];
          if (!fresh) return existing;
          const nextLat = typeof fresh.lat === 'number' ? fresh.lat : existing.lat;
          const nextLng = typeof fresh.lng === 'number' ? fresh.lng : existing.lng;
          const nextDistance = currentOrigin
            ? haversineMiles(
                currentOrigin.lat,
                currentOrigin.lng,
                nextLat,
                nextLng
              )
            : existing.distanceMiles;

          return {
            ...existing,
            name: fresh.name || existing.name,
            address: fresh.address || existing.address,
            lat: nextLat,
            lng: nextLng,
            distanceMiles: nextDistance,
            rating:
              typeof fresh.rating === 'number' ? fresh.rating : existing.rating,
            userRatingCount:
              typeof fresh.userRatingCount === 'number'
                ? fresh.userRatingCount
                : existing.userRatingCount,
            isOpenNow:
              typeof fresh.isOpenNow === 'boolean'
                ? fresh.isOpenNow
                : existing.isOpenNow,
            googleMapsUri: fresh.googleMapsUri ?? existing.googleMapsUri,
            fuelPrices: Array.isArray(fresh.fuelPrices) ? fresh.fuelPrices : [],
            acceptsCreditCards:
              typeof fresh.acceptsCreditCards === 'boolean'
                ? fresh.acceptsCreditCards
                : existing.acceptsCreditCards,
          };
        })
      );

      setSavedRefreshedAt(data.refreshedAt || new Date().toISOString());

      if (Array.isArray(data.failedIds) && data.failedIds.length > 0) {
        setSavedRefreshError(
          `Could not refresh live prices for ${data.failedIds.length} saved station${
            data.failedIds.length === 1 ? '' : 's'
          }.`
        );
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setSavedRefreshError(
        err instanceof Error
          ? err.message
          : 'Unable to fetch current prices for saved stations.'
      );
    } finally {
      if (savedRefreshAbortRef.current === controller) {
        savedRefreshAbortRef.current = null;
        setIsRefreshingSaved(false);
      }
    }
  }, []);

  const handleOpenSavedTab = useCallback(() => {
    setActiveTab('saved');
    setSavedTabVisitNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (activeTab === 'saved' && savedTabVisitNonce > 0) {
      void refreshSavedStations();
    }
    return () => {
      if (savedRefreshAbortRef.current) {
        savedRefreshAbortRef.current.abort();
        savedRefreshAbortRef.current = null;
        setIsRefreshingSaved(false);
      }
    };
  }, [activeTab, savedTabVisitNonce, refreshSavedStations]);

  // Sort & filter stations for selected fuel grade
  const displayedStations = useMemo(() => {
    const filtered = showOnlyWithPrices
      ? stations.filter((s) => getStationFuelPrice(s, selectedGrade) !== null)
      : stations;

    return [...filtered].sort((a, b) => {
      const priceA = getStationFuelPrice(a, selectedGrade)?.price ?? null;
      const priceB = getStationFuelPrice(b, selectedGrade)?.price ?? null;

      if (sortMode === 'nearest') {
        return a.distanceMiles - b.distanceMiles;
      }
      if (sortMode === 'best_value') {
        const scoreA =
          priceA !== null ? priceA + a.distanceMiles * 0.08 : Number.MAX_SAFE_INTEGER;
        const scoreB =
          priceB !== null ? priceB + b.distanceMiles * 0.08 : Number.MAX_SAFE_INTEGER;
        return scoreA - scoreB;
      }
      if (priceA === null && priceB === null) {
        return a.distanceMiles - b.distanceMiles;
      }
      if (priceA === null) return 1;
      if (priceB === null) return -1;
      if (priceA !== priceB) return priceA - priceB;
      return a.distanceMiles - b.distanceMiles;
    });
  }, [stations, selectedGrade, sortMode, showOnlyWithPrices]);

  const cheapestStationId = useMemo(() => {
    let bestId: string | null = null;
    let bestPrice = Infinity;
    for (const st of stations) {
      const entry = getStationFuelPrice(st, selectedGrade);
      if (entry && entry.price < bestPrice) {
        bestPrice = entry.price;
        bestId = st.id;
      }
    }
    return bestId;
  }, [stations, selectedGrade]);

  const cheapestSavedStationId = useMemo(() => {
    let bestId: string | null = null;
    let bestPrice = Infinity;
    for (const st of savedStations) {
      const entry = getStationFuelPrice(st, selectedGrade);
      if (entry && entry.price < bestPrice) {
        bestPrice = entry.price;
        bestId = st.id;
      }
    }
    return bestId;
  }, [savedStations, selectedGrade]);

  const localSummary = useMemo(() => {
    const prices = stations
      .map((s) => getStationFuelPrice(s, selectedGrade)?.price)
      .filter((p): p is number => typeof p === 'number');
    const lowest = prices.length > 0 ? Math.min(...prices) : null;
    const average =
      prices.length > 0
        ? prices.reduce((sum, p) => sum + p, 0) / prices.length
        : null;
    const gradeMeta = FUEL_GRADE_OPTIONS.find((g) => g.key === selectedGrade);
    const usAvg =
      benchmarks && gradeMeta ? benchmarks[gradeMeta.benchmarkKey] : null;
    return {
      pricedCount: prices.length,
      lowest,
      average,
      usAvg,
      gradeLabel: gradeMeta?.label ?? 'Regular',
    };
  }, [stations, selectedGrade, benchmarks]);

  const savedIds = useMemo(
    () => new Set(savedStations.map((s) => s.id)),
    [savedStations]
  );

  const mainContent = (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Compact Sticky Top Header */}
      <header className="sticky top-0 z-30 h-14 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('stations')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Gas Price Finder
          </button>

          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300"
          >
            <button
              type="button"
              onClick={() => setActiveTab('stations')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'stations'
                  ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                  : 'hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Nearby Prices
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('route')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'route'
                  ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                  : 'hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Route Prices
            </button>
            <button
              type="button"
              onClick={handleOpenSavedTab}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'saved'
                  ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                  : 'hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Saved ({savedStations.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('benchmarks')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'benchmarks'
                  ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                  : 'hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              National Benchmarks
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {isDark ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4 pb-24 lg:pb-8 flex flex-col gap-4">
        {/* Location Search & GPS Bar (shown outside Route tab) */}
        {activeTab !== 'route' && (
          <section aria-label="Location and fuel filters" className="space-y-3">
            <AddressSearchBar
              currentOriginLabel={origin?.label ?? ''}
              originMode={origin?.mode ?? 'gps'}
              isLocatingGps={isLocatingGps}
              isSearchingStations={isSearchingStations}
              onUseGps={handleUseGps}
              onSelectLocation={handleSelectAddressLocation}
              onSearchError={(msg) => setErrorBanner(msg)}
            />

            {/* Fuel Grade, Radius & Sort Controls */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
              <div
                role="tablist"
                aria-label="Fuel grade"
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
                      onClick={() => setSelectedGrade(grade.key)}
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

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                  <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Radius</span>
                  <select
                    value={radiusMiles}
                    onChange={(e) => setRadiusMiles(Number(e.target.value))}
                    aria-label="Search radius in miles"
                    className="min-h-[38px] rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
                  >
                    {RADIUS_OPTIONS_MILES.map((mi) => (
                      <option key={mi} value={mi}>
                        {mi} mi
                      </option>
                    ))}
                  </select>
                </label>

                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as SortMode)}
                  aria-label="Sort stations by"
                  className="min-h-[38px] rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
                >
                  <option value="cheapest">Cheapest first</option>
                  <option value="nearest">Nearest first</option>
                  <option value="best_value">Best value</option>
                </select>

                <button
                  type="button"
                  onClick={() => setShowOnlyWithPrices((v) => !v)}
                  className={`min-h-[38px] px-3 py-1 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showOnlyWithPrices
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  Priced only
                </button>
              </div>
            </div>
          </section>
        )}

        {errorBanner && (
          <div
            role="alert"
            className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-rose-800 dark:text-rose-200"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorBanner}</span>
          </div>
        )}

        {cachedNotice && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200">
            {cachedNotice}
          </div>
        )}

        {!isConfigLoaded ? (
          <div className="flex-1 flex items-center justify-center py-16">
            <Loader2 className="w-6 h-6 animate-spin text-emerald-700" />
          </div>
        ) : !mapsApiKey ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 text-center max-w-lg mx-auto my-8">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Location Search Key Required
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Enable Places API access in AI Studio settings to load live local gas station prices.
            </p>
          </div>
        ) : activeTab === 'route' ? (
          <RoutePricesPanel
            selectedGrade={selectedGrade}
            onSelectGrade={setSelectedGrade}
            showOnlyWithPrices={showOnlyWithPrices}
            onTogglePricedOnly={() => setShowOnlyWithPrices((v) => !v)}
            benchmarks={benchmarks}
            savedIds={savedIds}
            selectedStationId={selectedStationId}
            onSelectStation={(s) => setSelectedStationId(s.id)}
            onToggleSave={handleToggleSaveStation}
            startText={routeStartText}
            endText={routeEndText}
            startLocation={routeStartLocation}
            endLocation={routeEndLocation}
            routeSummary={routeSummary}
            routeStations={routeStations}
            onStartTextChange={setRouteStartText}
            onEndTextChange={setRouteEndText}
            onStartLocationResolved={setRouteStartLocation}
            onEndLocationResolved={setRouteEndLocation}
            onRouteResultsLoaded={(summary, loadedStations) => {
              setRouteSummary(summary);
              setRouteStations(loadedStations);
            }}
          />
        ) : activeTab === 'benchmarks' ? (
          <BenchmarksPanel
            benchmarks={benchmarks}
            benchmarksError={benchmarksError}
            isLoadingBenchmarks={isLoadingBenchmarks}
            stations={stations}
            selectedGrade={selectedGrade}
            onRefreshBenchmarks={fetchBenchmarks}
          />
        ) : activeTab === 'saved' ? (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 max-w-3xl">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Saved Gas Stations
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {isRefreshingSaved
                    ? 'Fetching current prices for your saved pumps...'
                    : savedRefreshedAt && savedStations.length > 0
                      ? `Live prices updated at ${new Date(savedRefreshedAt).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'})}${
                          savedStations.length > 1
                            ? ' · Drag handle or tap arrows to reorder'
                            : ''
                        }`
                      : savedStations.length > 1
                        ? 'Drag the handle or tap arrows to customize your preferred order.'
                        : 'Prices update automatically each time you open this tab.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {savedStations.length} saved
                </span>
                {savedStations.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void refreshSavedStations()}
                    disabled={isRefreshingSaved}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isRefreshingSaved ? 'animate-spin text-emerald-600' : ''}`}
                      aria-hidden="true"
                    />
                    <span>{isRefreshingSaved ? 'Refreshing...' : 'Refresh Prices'}</span>
                  </button>
                )}
              </div>
            </div>

            {savedRefreshError && (
              <div
                role="alert"
                className="max-w-3xl rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-4 py-2.5 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{savedRefreshError}</span>
              </div>
            )}

            {savedStations.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center max-w-3xl">
                <Bookmark className="w-8 h-8 text-slate-400 mx-auto" aria-hidden="true" />
                <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
                  No saved stations yet
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Bookmark any nearby station to keep quick access to its live prices and directions.
                </p>
              </div>
            ) : (
              <SavedStationsList
                stations={savedStations}
                selectedGrade={selectedGrade}
                selectedStationId={selectedStationId}
                cheapestStationId={cheapestSavedStationId}
                isRefreshingPrices={isRefreshingSaved}
                benchmarks={benchmarks}
                onSelect={(s) => setSelectedStationId(s.id)}
                onToggleSave={handleToggleSaveStation}
                onReorder={handleReorderSavedStations}
              />
            )}
          </section>
        ) : (
          <>
            {/* Compact Summary KPI Row */}
            <section
              aria-label="Price summary"
              className="grid grid-cols-3 gap-2.5 sm:gap-4"
            >
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                  Lowest {localSummary.gradeLabel}
                </div>
                <div className="mt-0.5 font-price text-lg sm:text-xl font-bold text-emerald-700 dark:text-emerald-400">
                  {localSummary.lowest !== null
                    ? formatCurrency(localSummary.lowest)
                    : '—'}
                </div>
              </div>

              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                  Local Average
                </div>
                <div className="mt-0.5 font-price text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                  {localSummary.average !== null
                    ? formatCurrency(localSummary.average)
                    : '—'}
                </div>
              </div>

              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                  U.S. DOE Avg
                </div>
                <div className="mt-0.5 font-price text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                  {localSummary.usAvg !== null
                    ? formatCurrency(localSummary.usAvg)
                    : '—'}
                </div>
              </div>
            </section>

            {/* Station Results Section (Full-Width List / Grid, No Map) */}
            <section aria-label="Nearby gas stations" className="flex flex-col gap-3">
              {!origin ? (
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-10 text-center flex flex-col items-center justify-center min-h-[300px]">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
                    <Compass className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <h1 className="mt-4 text-xl font-bold text-slate-900 dark:text-slate-100 text-balance">
                    Find Live Gas Prices Near You
                  </h1>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-md">
                    Use your current GPS coordinates or enter any street address, city, or ZIP code above to query live public station prices.
                  </p>
                  <button
                    type="button"
                    onClick={handleUseGps}
                    disabled={isLocatingGps}
                    className="mt-5 inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    {isLocatingGps ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Compass className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>Locate Me via GPS</span>
                  </button>
                </div>
              ) : isSearchingStations ? (
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center flex flex-col items-center justify-center min-h-[280px]">
                  <Loader2 className="w-7 h-7 animate-spin text-emerald-700" aria-hidden="true" />
                  <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
                    Querying nearby gas stations and fuel prices...
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Searching within {radiusMiles} miles of {origin.label}
                  </p>
                </div>
              ) : displayedStations.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center">
                  <Fuel className="w-8 h-8 text-slate-400 mx-auto" aria-hidden="true" />
                  <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
                    No matching stations found within {radiusMiles} miles
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Try expanding the search radius or disabling the &ldquo;Priced only&rdquo; filter.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {displayedStations.map((station) => (
                    <StationCard
                      key={station.id}
                      station={station}
                      selectedGrade={selectedGrade}
                      isSelected={station.id === selectedStationId}
                      isCheapest={station.id === cheapestStationId}
                      isSaved={savedIds.has(station.id)}
                      benchmarks={benchmarks}
                      onSelect={(s) => setSelectedStationId(s.id)}
                      onToggleSave={handleToggleSaveStation}
                    />
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {/* Mobile Android-Style Thumb Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
      >
        <div className="grid grid-cols-4 items-center h-16">
          <button
            type="button"
            onClick={() => setActiveTab('stations')}
            className={`flex flex-col items-center justify-center min-h-[44px] cursor-pointer ${
              activeTab === 'stations'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Fuel className="w-5 h-5" aria-hidden="true" />
            <span className="text-[10px] font-semibold mt-1">Stations</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('route')}
            className={`flex flex-col items-center justify-center min-h-[44px] cursor-pointer ${
              activeTab === 'route'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <RouteIcon className="w-5 h-5" aria-hidden="true" />
            <span className="text-[10px] font-semibold mt-1">Route</span>
          </button>

          <button
            type="button"
            onClick={handleOpenSavedTab}
            className={`flex flex-col items-center justify-center min-h-[44px] cursor-pointer ${
              activeTab === 'saved'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Bookmark className="w-5 h-5" aria-hidden="true" />
            <span className="text-[10px] font-semibold mt-1">
              Saved ({savedStations.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('benchmarks')}
            className={`flex flex-col items-center justify-center min-h-[44px] cursor-pointer ${
              activeTab === 'benchmarks'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <TrendingDown className="w-5 h-5" aria-hidden="true" />
            <span className="text-[10px] font-semibold mt-1">U.S. Avg</span>
          </button>
        </div>
      </nav>

      <OfflineIndicator />
    </div>
  );

  if (!mapsApiKey) {
    return mainContent;
  }

  return (
    <APIProvider
      apiKey={mapsApiKey}
      libraries={['places']}
      language="en"
      region="US"
    >
      <MapsStatusMonitor />
      <StationSearchController
        origin={origin}
        radiusMiles={radiusMiles}
        searchNonce={searchNonce}
        onSearchStart={handleSearchStart}
        onStationsLoaded={handleStationsLoaded}
        onSearchError={handleSearchError}
      />
      {mainContent}
    </APIProvider>
  );
}
