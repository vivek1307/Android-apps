import React, {FormEvent, useCallback, useEffect, useRef, useState} from 'react';
import {Crosshair, Loader2, MapPin, Search, X} from 'lucide-react';
import {useMapsLibrary} from '@vis.gl/react-google-maps';
import {useAutocompleteSuggestions} from '../hooks/useAutocompleteSuggestions';
import {checkMapsQuotaError} from '../types/gas';

interface AddressSearchBarProps {
  currentOriginLabel: string;
  originMode: 'gps' | 'address';
  isLocatingGps: boolean;
  isSearchingStations: boolean;
  onUseGps: () => void;
  onSelectLocation: (lat: number, lng: number, label: string, mode: 'address') => void;
  onSearchError: (message: string) => void;
}

export const AddressSearchBar: React.FC<AddressSearchBarProps> = ({
  currentOriginLabel,
  originMode,
  isLocatingGps,
  isSearchingStations,
  onUseGps,
  onSelectLocation,
  onSearchError,
}) => {
  const placesLib = useMapsLibrary('places');
  const [inputValue, setInputValue] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [isGeocoding, setIsGeocoding] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const {suggestions, isLoading: isSuggesting, resetSession} =
    useAutocompleteSuggestions(inputValue, isOpen);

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
      setIsGeocoding(true);
      setIsOpen(false);
      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['location', 'formattedAddress', 'displayName'],
        });
        resetSession();
        const loc = place.location;
        if (loc) {
          const label =
            place.formattedAddress ||
            place.displayName ||
            suggestion.placePrediction.text.text;
          setInputValue(label);
          onSelectLocation(loc.lat(), loc.lng(), label, 'address');
        } else {
          onSearchError('Selected address did not include coordinates.');
        }
      } catch (err) {
        checkMapsQuotaError(err);
        onSearchError('Unable to look up that address. Please try another.');
      } finally {
        setIsGeocoding(false);
      }
    },
    [onSelectLocation, onSearchError, resetSession]
  );

  const handleManualSubmit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      const query = inputValue.trim();
      if (!query) return;

      setIsOpen(false);
      setIsGeocoding(true);

      try {
        // 1. Try modern Places API Text Search via JS SDK when available
        if (placesLib?.Place) {
          const {places} = await placesLib.Place.searchByText({
            textQuery: query,
            fields: ['location', 'formattedAddress', 'displayName'],
            maxResultCount: 1,
          });
          const match = places?.[0];
          if (match?.location) {
            const label = match.formattedAddress || match.displayName || query;
            setInputValue(label);
            resetSession();
            onSelectLocation(
              match.location.lat(),
              match.location.lng(),
              label,
              'address'
            );
            return;
          }
        }

        // 2. Fall back to backend geocoder (Google Geocoding v4 / OpenStreetMap Nominatim)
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
          throw new Error(data.error || 'Address not found');
        }
        const label = data.formattedAddress || query;
        setInputValue(label);
        resetSession();
        onSelectLocation(data.lat, data.lng, label, 'address');
      } catch (err) {
        checkMapsQuotaError(err);
        onSearchError(
          err instanceof Error
            ? err.message
            : 'Could not locate that address. Try adding a city or ZIP code.'
        );
      } finally {
        setIsGeocoding(false);
      }
    },
    [inputValue, placesLib, onSelectLocation, onSearchError, resetSession]
  );

  const busy = isGeocoding || isSearchingStations;

  return (
    <div ref={containerRef} className="relative w-full">
      <form
        onSubmit={(e) => void handleManualSubmit(e)}
        className="flex flex-col sm:flex-row gap-2"
      >
        <div className="relative flex-1 min-w-0">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={inputValue}
            onFocus={() => setIsOpen(true)}
            onChange={(e) => {
              setInputValue(e.target.value);
              setIsOpen(true);
            }}
            placeholder="Enter street address, city, or ZIP code"
            aria-label="Enter street address, city, or ZIP code"
            className="w-full min-h-[46px] pl-10 pr-10 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600 transition-shadow"
          />
          {inputValue && (
            <button
              type="button"
              onClick={() => {
                setInputValue('');
                resetSession();
              }}
              aria-label="Clear address input"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="submit"
            disabled={busy || !inputValue.trim()}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isGeocoding ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Search className="w-4 h-4" aria-hidden="true" />
            )}
            <span>Search</span>
          </button>

          <button
            type="button"
            onClick={onUseGps}
            disabled={isLocatingGps}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              originMode === 'gps'
                ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
            }`}
          >
            {isLocatingGps ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Crosshair className="w-4 h-4" aria-hidden="true" />
            )}
            <span>Use GPS</span>
          </button>
        </div>
      </form>

      {currentOriginLabel && (
        <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
          <MapPin className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
          <span className="truncate">
            {originMode === 'gps' ? 'Current GPS location: ' : 'Showing prices near: '}
            <strong className="font-semibold text-slate-800 dark:text-slate-200">
              {currentOriginLabel}
            </strong>
          </span>
        </div>
      )}

      {isOpen && (suggestions.length > 0 || isSuggesting) && (
        <div className="absolute left-0 right-0 top-[50px] z-40 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg overflow-hidden">
          {isSuggesting && suggestions.length === 0 ? (
            <div className="px-4 py-3 text-xs text-slate-500 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              <span>Finding matching addresses...</span>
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
