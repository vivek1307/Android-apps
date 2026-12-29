import express from 'express';
import type {Request, Response} from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

interface BenchmarkCache {
  data: {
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
  };
  expiresAt: number;
}

let benchmarkCache: BenchmarkCache | null = null;

function getMapsApiKey(): string {
  return (
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();
}

function toNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

async function createApp() {
  const app = express();
  app.use(express.json());

  app.get('/api/config', (_req: Request, res: Response) => {
    res.json({
      mapsApiKey: getMapsApiKey(),
    });
  });

  // Live U.S. Department of Energy / EPA FuelEconomy.gov national averages (public, no key required)
  app.get('/api/fuel-benchmarks', async (_req: Request, res: Response) => {
    try {
      if (benchmarkCache && Date.now() < benchmarkCache.expiresAt) {
        res.json(benchmarkCache.data);
        return;
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      const upstream = await fetch(
        'https://www.fueleconomy.gov/ws/rest/fuelprices',
        {
          headers: {
            Accept: 'application/json',
            'User-Agent': 'GasPriceFinder/1.0',
          },
          signal: controller.signal,
        }
      );
      clearTimeout(timeout);

      if (!upstream.ok) {
        throw new Error(`FuelEconomy.gov responded with HTTP ${upstream.status}`);
      }

      const raw = (await upstream.json()) as Record<string, unknown>;
      const payload = {
        regular: toNumber(raw.regular),
        midgrade: toNumber(raw.midgrade),
        premium: toNumber(raw.premium),
        diesel: toNumber(raw.diesel),
        e85: toNumber(raw.e85),
        cng: toNumber(raw.cng),
        lpg: toNumber(raw.lpg),
        electric: toNumber(raw.electric),
        source: 'U.S. DOE / EPA FuelEconomy.gov',
        fetchedAt: new Date().toISOString(),
      };

      benchmarkCache = {
        data: payload,
        expiresAt: Date.now() + 15 * 60 * 1000,
      };

      res.json(payload);
    } catch (err) {
      if (benchmarkCache) {
        res.json(benchmarkCache.data);
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Failed to fetch national fuel benchmarks';
      res.status(502).json({error: message});
    }
  });

  // Reverse geocode GPS coordinates to human-readable address
  app.get('/api/reverse-geocode', async (req: Request, res: Response) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({error: 'Invalid latitude or longitude'});
      return;
    }

    const apiKey = getMapsApiKey();
    if (apiKey) {
      try {
        const url = new URL('https://geocode.googleapis.com/v4/geocode/location');
        url.searchParams.set('location.latitude', String(lat));
        url.searchParams.set('location.longitude', String(lng));
        url.searchParams.set('languageCode', 'en');
        const gRes = await fetch(url.toString(), {
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask': 'results.placeId,results.formattedAddress,results.postalAddress',
            'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
          },
        });
        if (gRes.ok) {
          const data = (await gRes.json()) as {
            results?: Array<{
              formattedAddress?: string;
              postalAddress?: {
                locality?: string;
                administrativeArea?: string;
              };
            }>;
          };
          const first = data.results?.[0];
          if (first?.formattedAddress) {
            const locality = first.postalAddress?.locality || '';
            const state = first.postalAddress?.administrativeArea || '';
            const shortLabel =
              locality && state ? `${locality}, ${state}` : first.formattedAddress;
            res.json({
              formattedAddress: first.formattedAddress,
              shortLabel,
              source: 'Google Geocoding API',
            });
            return;
          }
        }
      } catch {
        // Fall through to Nominatim public API
      }
    }

    try {
      const nomUrl = new URL('https://nominatim.openstreetmap.org/reverse');
      nomUrl.searchParams.set('format', 'jsonv2');
      nomUrl.searchParams.set('lat', String(lat));
      nomUrl.searchParams.set('lon', String(lng));
      const nomRes = await fetch(nomUrl.toString(), {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'GasPriceFinderPWA/1.0',
        },
      });
      if (!nomRes.ok) {
        throw new Error(`Nominatim responded with ${nomRes.status}`);
      }
      const nomData = (await nomRes.json()) as {
        display_name?: string;
        address?: {
          city?: string;
          town?: string;
          village?: string;
          suburb?: string;
          state?: string;
          road?: string;
          postcode?: string;
        };
      };
      const addr = nomData.address || {};
      const city = addr.city || addr.town || addr.village || addr.suburb || '';
      const shortLabel =
        [addr.road, city, addr.state].filter(Boolean).slice(0, 2).join(', ') ||
        nomData.display_name ||
        `${lat.toFixed(4)}, ${lng.toFixed(4)}`;

      res.json({
        formattedAddress: nomData.display_name || shortLabel,
        shortLabel,
        source: 'OpenStreetMap Nominatim',
      });
    } catch {
      res.json({
        formattedAddress: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        shortLabel: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        source: 'GPS Coordinates',
      });
    }
  });

  // Forward geocode fallback via Google Geocoding v4 / OpenStreetMap Nominatim
  app.get('/api/geocode-address', async (req: Request, res: Response) => {
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!query) {
      res.status(400).json({error: 'Missing address query'});
      return;
    }

    const apiKey = getMapsApiKey();
    if (apiKey) {
      try {
        const encoded = encodeURIComponent(query);
        const gRes = await fetch(
          `https://geocode.googleapis.com/v4/geocode/address/${encoded}`,
          {
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': apiKey,
              'X-Goog-FieldMask': 'results.placeId,results.location,results.formattedAddress',
              'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
            },
          }
        );
        if (gRes.ok) {
          const data = (await gRes.json()) as {
            results?: Array<{
              location?: {latitude?: number; longitude?: number};
              formattedAddress?: string;
            }>;
          };
          const first = data.results?.[0];
          if (
            first?.location?.latitude !== undefined &&
            first?.location?.longitude !== undefined
          ) {
            res.json({
              lat: first.location.latitude,
              lng: first.location.longitude,
              formattedAddress: first.formattedAddress || query,
              source: 'Google Geocoding API',
            });
            return;
          }
        }
      } catch {
        // Fall through to Nominatim
      }
    }

    try {
      const nomUrl = new URL('https://nominatim.openstreetmap.org/search');
      nomUrl.searchParams.set('format', 'jsonv2');
      nomUrl.searchParams.set('limit', '1');
      nomUrl.searchParams.set('q', query);
      const nomRes = await fetch(nomUrl.toString(), {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'GasPriceFinderPWA/1.0',
        },
      });
      if (!nomRes.ok) {
        throw new Error(`Nominatim responded with ${nomRes.status}`);
      }
      const items = (await nomRes.json()) as Array<{
        lat: string;
        lon: string;
        display_name: string;
      }>;
      const first = items[0];
      if (!first) {
        res.status(404).json({error: 'Address not found. Try adding a city or ZIP code.'});
        return;
      }
      res.json({
        lat: Number(first.lat),
        lng: Number(first.lon),
        formattedAddress: first.display_name,
        source: 'OpenStreetMap Nominatim',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to geocode address';
      res.status(502).json({error: message});
    }
  });

  // Compute driving route and search gas stations with live fuel prices along the route
  app.post('/api/route-gas-prices', async (req: Request, res: Response) => {
    const body = req.body as {
      origin?: {lat?: unknown; lng?: unknown; label?: unknown};
      destination?: {lat?: unknown; lng?: unknown; label?: unknown};
    };

    const originLat = Number(body?.origin?.lat);
    const originLng = Number(body?.origin?.lng);
    const destLat = Number(body?.destination?.lat);
    const destLng = Number(body?.destination?.lng);

    const validCoord = (lat: number, lng: number) =>
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180;

    if (!validCoord(originLat, originLng) || !validCoord(destLat, destLng)) {
      res.status(400).json({error: 'Valid start and destination coordinates are required.'});
      return;
    }

    const apiKey = getMapsApiKey();
    if (!apiKey) {
      res.status(503).json({
        error: 'Google Maps Platform API key is not configured on the server.',
      });
      return;
    }

    const parseDurationSeconds = (raw: string | undefined): number | null => {
      if (!raw) return null;
      const match = /^(\d+(?:\.\d+)?)s$/.exec(raw.trim());
      if (!match) return null;
      const secs = Number(match[1]);
      return Number.isFinite(secs) ? secs : null;
    };

    const haversineMiles = (
      lat1: number,
      lng1: number,
      lat2: number,
      lng2: number
    ): number => {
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
    };

    const checkQuotaPayload = (status: number, text: string): boolean =>
      status === 429 ||
      text.includes('RESOURCE_EXHAUSTED') ||
      text.includes('OVER_QUERY_LIMIT') ||
      text.includes('QuotaExceededError');

    try {
      // Step 1: Compute route polyline via Google Routes API (computeRoutes)
      const routesRes = await fetch(
        'https://routes.googleapis.com/directions/v2:computeRoutes',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask':
              'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline,routes.description',
            'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
          },
          body: JSON.stringify({
            origin: {
              location: {
                latLng: {latitude: originLat, longitude: originLng},
              },
            },
            destination: {
              location: {
                latLng: {latitude: destLat, longitude: destLng},
              },
            },
            travelMode: 'DRIVE',
          }),
        }
      );

      if (!routesRes.ok) {
        const errText = await routesRes.text();
        if (checkQuotaPayload(routesRes.status, errText)) {
          res.status(429).json({
            error: 'Google Maps Platform quota reached while computing route.',
            quotaExceeded: true,
          });
          return;
        }
        res.status(502).json({
          error: 'Could not calculate a driving route between those locations.',
        });
        return;
      }

      const routesData = (await routesRes.json()) as {
        routes?: Array<{
          description?: string;
          distanceMeters?: number;
          duration?: string;
          polyline?: {encodedPolyline?: string};
        }>;
      };

      const route = routesData.routes?.[0];
      const encodedPolyline = route?.polyline?.encodedPolyline;
      if (!route || !encodedPolyline) {
        res.status(404).json({
          error: 'No driving route found between the selected start and destination.',
        });
        return;
      }

      const routeDistanceMeters = route.distanceMeters ?? 0;
      if (routeDistanceMeters < 200) {
        res.status(400).json({
          error:
            'Start and destination are too close together to search along a route. Try destinations further apart.',
        });
        return;
      }

      const baseDurationSec = parseDurationSeconds(route.duration) ?? 0;

      // Step 2: Search gas stations along the encoded polyline via Places API (New) Text Search
      const placesRes = await fetch(
        'https://places.googleapis.com/v1/places:searchText',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask':
              'places.id,places.displayName,places.formattedAddress,places.location,places.fuelOptions,places.rating,places.userRatingCount,places.googleMapsUri,places.currentOpeningHours,places.paymentOptions,routingSummaries',
            'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
          },
          body: JSON.stringify({
            textQuery: 'gas station',
            includedType: 'gas_station',
            strictTypeFiltering: true,
            maxResultCount: 20,
            languageCode: 'en',
            searchAlongRouteParameters: {
              polyline: {
                encodedPolyline,
              },
            },
            routingParameters: {
              travelMode: 'DRIVE',
            },
          }),
        }
      );

      if (!placesRes.ok) {
        const errText = await placesRes.text();
        if (checkQuotaPayload(placesRes.status, errText)) {
          res.status(429).json({
            error: 'Google Maps Platform quota reached while searching route gas stations.',
            quotaExceeded: true,
          });
          return;
        }
        res.status(502).json({
          error: 'Unable to fetch gas stations along this route.',
        });
        return;
      }

      const placesData = (await placesRes.json()) as {
        places?: Array<{
          id?: string;
          displayName?: {text?: string};
          formattedAddress?: string;
          location?: {latitude?: number; longitude?: number};
          rating?: number;
          userRatingCount?: number;
          googleMapsUri?: string;
          currentOpeningHours?: {openNow?: boolean};
          paymentOptions?: {acceptsCreditCards?: boolean};
          fuelOptions?: {
            fuelPrices?: Array<{
              type?: string;
              price?: {
                currencyCode?: string;
                units?: string | number;
                nanos?: number;
              };
              updateTime?: string;
            }>;
          };
        }>;
        routingSummaries?: Array<{
          legs?: Array<{
            duration?: string;
            distanceMeters?: number;
          }>;
          directionsUri?: string;
        }>;
      };

      const places = placesData.places ?? [];
      const summaries = placesData.routingSummaries ?? [];

      const stations = places
        .map((place, idx) => {
          const lat = place.location?.latitude;
          const lng = place.location?.longitude;
          if (typeof lat !== 'number' || typeof lng !== 'number') return null;

          const summary = summaries[idx];
          const leg0 = summary?.legs?.[0];
          const leg1 = summary?.legs?.[1];

          const leg0Miles =
            typeof leg0?.distanceMeters === 'number'
              ? leg0.distanceMeters / 1609.34
              : haversineMiles(originLat, originLng, lat, lng);

          const leg0Sec = parseDurationSeconds(leg0?.duration);
          const leg1Sec = parseDurationSeconds(leg1?.duration);
          const durationFromStartMinutes =
            leg0Sec !== null ? Math.max(1, Math.round(leg0Sec / 60)) : null;

          let detourMinutes: number | null = null;
          if (leg0Sec !== null && leg1Sec !== null && baseDurationSec > 0) {
            detourMinutes = Math.max(
              0,
              Math.round((leg0Sec + leg1Sec - baseDurationSec) / 60)
            );
          }

          const fuelPrices = (place.fuelOptions?.fuelPrices ?? [])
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
                updateTime: fp.updateTime || null,
              };
            })
            .filter((item): item is NonNullable<typeof item> => item !== null);

          return {
            id: place.id || `route-station-${idx}-${lat}-${lng}`,
            name: place.displayName?.text || 'Gas Station',
            address: place.formattedAddress || 'Address unavailable',
            lat,
            lng,
            distanceMiles: leg0Miles,
            distanceFromStartMiles: leg0Miles,
            durationFromStartMinutes,
            detourMinutes,
            routeDirectionsUri: summary?.directionsUri || null,
            rating: typeof place.rating === 'number' ? place.rating : null,
            userRatingCount:
              typeof place.userRatingCount === 'number'
                ? place.userRatingCount
                : null,
            isOpenNow:
              typeof place.currentOpeningHours?.openNow === 'boolean'
                ? place.currentOpeningHours.openNow
                : null,
            googleMapsUri: place.googleMapsUri || null,
            fuelPrices,
            acceptsCreditCards:
              typeof place.paymentOptions?.acceptsCreditCards === 'boolean'
                ? place.paymentOptions.acceptsCreditCards
                : null,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      res.json({
        route: {
          description: route.description || 'Recommended driving route',
          distanceMiles: Number((routeDistanceMeters / 1609.34).toFixed(1)),
          durationMinutes: Math.max(1, Math.round(baseDurationSec / 60)),
          originLabel:
            typeof body?.origin?.label === 'string' && body.origin.label.trim()
              ? body.origin.label.trim()
              : `${originLat.toFixed(4)}, ${originLng.toFixed(4)}`,
          destinationLabel:
            typeof body?.destination?.label === 'string' &&
            body.destination.label.trim()
              ? body.destination.label.trim()
              : `${destLat.toFixed(4)}, ${destLng.toFixed(4)}`,
        },
        stations,
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to search gas prices along route.';
      res.status(502).json({error: message});
    }
  });

  // Fetch live current fuel prices & status for saved gas stations via Places API (New) Place Details
  app.post('/api/refresh-saved-stations', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

    const body = req.body as {placeIds?: unknown};
    if (!Array.isArray(body?.placeIds)) {
      res.status(400).json({error: 'An array of placeIds is required.'});
      return;
    }

    const validPlaceIds = Array.from(
      new Set(
        body.placeIds
          .filter((id): id is string => typeof id === 'string')
          .map((id) => id.trim())
          .filter((id) => /^[A-Za-z0-9_-]{10,200}$/.test(id))
      )
    ).slice(0, 50);

    if (validPlaceIds.length === 0) {
      res.json({
        stations: {},
        failedIds: [],
        refreshedAt: new Date().toISOString(),
      });
      return;
    }

    const apiKey = getMapsApiKey();
    if (!apiKey) {
      res.status(503).json({
        error: 'Google Maps Platform API key is not configured on the server.',
      });
      return;
    }

    const checkQuotaPayload = (status: number, text: string): boolean =>
      status === 429 ||
      text.includes('RESOURCE_EXHAUSTED') ||
      text.includes('OVER_QUERY_LIMIT') ||
      text.includes('QuotaExceededError');

    interface PlaceDetailsResponse {
      id?: string;
      displayName?: {text?: string};
      formattedAddress?: string;
      location?: {latitude?: number; longitude?: number};
      fuelOptions?: {
        fuelPrices?: Array<{
          type?: string;
          price?: {currencyCode?: string; units?: string | number; nanos?: number};
          updateTime?: string;
        }>;
      };
      rating?: number;
      userRatingCount?: number;
      googleMapsUri?: string;
      currentOpeningHours?: {openNow?: boolean};
      paymentOptions?: {acceptsCreditCards?: boolean};
    }

    const fieldMask = [
      'id',
      'displayName',
      'formattedAddress',
      'location',
      'fuelOptions',
      'rating',
      'userRatingCount',
      'googleMapsUri',
      'currentOpeningHours',
      'paymentOptions',
    ].join(',');

    const stationsById: Record<
      string,
      {
        id: string;
        name: string;
        address: string;
        lat: number;
        lng: number;
        rating: number | null;
        userRatingCount: number | null;
        isOpenNow: boolean | null;
        googleMapsUri: string | null;
        fuelPrices: Array<{
          type: string;
          price: number;
          currencyCode: string;
          updateTime: string | null;
        }>;
        acceptsCreditCards: boolean | null;
      }
    > = {};
    const failedIds: string[] = [];
    let quotaHit = false;
    let cursor = 0;

    const worker = async () => {
      while (cursor < validPlaceIds.length && !quotaHit) {
        const index = cursor;
        cursor += 1;
        const placeId = validPlaceIds[index];
        if (!placeId) continue;

        try {
          const url = new URL(
            `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`
          );
          url.searchParams.set('languageCode', 'en');
          url.searchParams.set('regionCode', 'us');

          const detailsRes = await fetch(url.toString(), {
            method: 'GET',
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': apiKey,
              'X-Goog-FieldMask': fieldMask,
              'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
            },
          });

          if (!detailsRes.ok) {
            const errText = await detailsRes.text();
            if (checkQuotaPayload(detailsRes.status, errText)) {
              quotaHit = true;
              return;
            }
            failedIds.push(placeId);
            continue;
          }

          const place = (await detailsRes.json()) as PlaceDetailsResponse;
          const lat = place.location?.latitude;
          const lng = place.location?.longitude;
          if (typeof lat !== 'number' || typeof lng !== 'number') {
            failedIds.push(placeId);
            continue;
          }

          const fuelPrices = (place.fuelOptions?.fuelPrices ?? [])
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
                updateTime: fp.updateTime || null,
              };
            })
            .filter((item): item is NonNullable<typeof item> => item !== null);

          stationsById[placeId] = {
            id: place.id || placeId,
            name: place.displayName?.text || 'Gas Station',
            address: place.formattedAddress || 'Address unavailable',
            lat,
            lng,
            rating: typeof place.rating === 'number' ? place.rating : null,
            userRatingCount:
              typeof place.userRatingCount === 'number'
                ? place.userRatingCount
                : null,
            isOpenNow:
              typeof place.currentOpeningHours?.openNow === 'boolean'
                ? place.currentOpeningHours.openNow
                : null,
            googleMapsUri: place.googleMapsUri || null,
            fuelPrices,
            acceptsCreditCards:
              typeof place.paymentOptions?.acceptsCreditCards === 'boolean'
                ? place.paymentOptions.acceptsCreditCards
                : null,
          };
        } catch {
          failedIds.push(placeId);
        }
      }
    };

    try {
      const concurrency = Math.min(5, validPlaceIds.length);
      await Promise.all(Array.from({length: concurrency}, () => worker()));

      if (quotaHit) {
        res.status(429).json({
          error: 'Google Maps Platform quota reached while refreshing saved station prices.',
          quotaExceeded: true,
        });
        return;
      }

      res.json({
        stations: stationsById,
        failedIds,
        refreshedAt: new Date().toISOString(),
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to refresh saved station prices.';
      res.status(502).json({error: message});
    }
  });

  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: {server: httpServer},
        hmr: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base === 'manifest.webmanifest'
          ) {
            res.setHeader(
              'Cache-Control',
              'no-store, no-cache, must-revalidate, proxy-revalidate'
            );
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.setHeader(
          'Cache-Control',
          'no-store, no-cache, must-revalidate, proxy-revalidate'
        );
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Gas Price Finder listening on http://0.0.0.0:${PORT}`);
  });
}

void createApp();
