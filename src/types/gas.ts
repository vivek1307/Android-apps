export type FuelGradeKey =
  | 'REGULAR_UNLEADED'
  | 'MIDGRADE'
  | 'PREMIUM'
  | 'DIESEL'
  | 'E85';

export type SortMode = 'cheapest' | 'nearest' | 'best_value';

export interface FuelPriceEntry {
  type: string;
  price: number;
  currencyCode: string;
  updateTime: string | null;
}

export interface GasStation {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  distanceMiles: number;
  rating: number | null;
  userRatingCount: number | null;
  isOpenNow: boolean | null;
  googleMapsUri: string | null;
  fuelPrices: FuelPriceEntry[];
  acceptsCreditCards: boolean | null;
}

export interface SearchOrigin {
  lat: number;
  lng: number;
  label: string;
  mode: 'gps' | 'address';
}

export interface RouteLocation {
  lat: number;
  lng: number;
  label: string;
}

export interface RouteSummary {
  description: string;
  distanceMiles: number;
  durationMinutes: number;
  originLabel: string;
  destinationLabel: string;
}

export interface RouteGasStation extends GasStation {
  distanceFromStartMiles: number;
  durationFromStartMinutes: number | null;
  detourMinutes: number | null;
  routeDirectionsUri: string | null;
}

export interface NationalBenchmarks {
  regular: number | null;
  midgrade: number | null;
  premium: number | null;
  diesel: number | null;
  e85: number | null;
  cng: number | null;
  lpg: number | null;
  electric: number | null;
  source: string;
  fetchedAt: string;
}

export const FUEL_GRADE_OPTIONS: Array<{
  key: FuelGradeKey;
  label: string;
  shortLabel: string;
  benchmarkKey: keyof Pick<
    NationalBenchmarks,
    'regular' | 'midgrade' | 'premium' | 'diesel' | 'e85'
  >;
}> = [
  {key: 'REGULAR_UNLEADED', label: 'Regular', shortLabel: 'Reg', benchmarkKey: 'regular'},
  {key: 'MIDGRADE', label: 'Midgrade', shortLabel: 'Mid', benchmarkKey: 'midgrade'},
  {key: 'PREMIUM', label: 'Premium', shortLabel: 'Prem', benchmarkKey: 'premium'},
  {key: 'DIESEL', label: 'Diesel', shortLabel: 'Dsl', benchmarkKey: 'diesel'},
  {key: 'E85', label: 'E85 Flex', shortLabel: 'E85', benchmarkKey: 'e85'},
];

export const RADIUS_OPTIONS_MILES = [2, 5, 10, 25] as const;

export function getStationFuelPrice(
  station: GasStation,
  grade: FuelGradeKey
): FuelPriceEntry | null {
  const prices = station.fuelPrices ?? [];
  const exact = prices.find((p) => p.type === grade);
  if (exact) return exact;

  if (grade === 'REGULAR_UNLEADED') {
    return (
      prices.find((p) => p.type === 'SP95' || p.type === 'SP95_E10' || p.type === 'SP91') ??
      null
    );
  }
  if (grade === 'MIDGRADE') {
    return prices.find((p) => p.type === 'SP95') ?? null;
  }
  if (grade === 'PREMIUM') {
    return (
      prices.find((p) => p.type === 'SP98' || p.type === 'SP99' || p.type === 'SP100') ??
      null
    );
  }
  if (grade === 'DIESEL') {
    return (
      prices.find((p) => p.type === 'DIESEL_PLUS' || p.type === 'TRUCK_DIESEL') ??
      null
    );
  }
  return null;
}

export function formatCurrency(amount: number, currencyCode = 'USD'): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currencyCode || 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 3,
    }).format(amount);
  } catch {
    return `$${amount.toFixed(2)}`;
  }
}

export function formatRelativeTime(isoString: string | null): string {
  if (!isoString) return 'Live feed';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Live feed';
  const diffMs = Date.now() - date.getTime();
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function haversineMiles(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 3958.8;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function getFuelDisplayLabel(type: string): string {
  switch (type) {
    case 'REGULAR_UNLEADED':
      return 'Regular';
    case 'MIDGRADE':
      return 'Midgrade';
    case 'PREMIUM':
      return 'Premium';
    case 'DIESEL':
      return 'Diesel';
    case 'DIESEL_PLUS':
      return 'Diesel+';
    case 'TRUCK_DIESEL':
      return 'Truck Diesel';
    case 'BIO_DIESEL':
      return 'Biodiesel';
    case 'E85':
      return 'E85';
    case 'SP91':
      return '91 Oct';
    case 'SP95':
    case 'SP95_E10':
      return '95 Oct';
    case 'SP98':
      return '98 Oct';
    case 'LPG':
      return 'LPG';
    default:
      return type.replace(/_/g, ' ');
  }
}

export function checkMapsQuotaError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : JSON.stringify(err ?? '');
  if (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('OverQuotaMapError') ||
    msg.includes('QuotaExceededError') ||
    msg.includes('429')
  ) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    return true;
  }
  return false;
}
