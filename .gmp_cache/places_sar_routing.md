# Combine Routing Summaries with Search Along Route

## Overview

This capability allows you to use **Text Search (New)** to find places based on
a text query that are located along a predefined route, and simultaneously
calculate the travel duration, distance, and a Google Maps directions URI for
each returned place.

When you combine `searchAlongRouteParameters` with `routingSummaries` in the
field mask, the API returns a **two-leg** routing summary for every place:

1.  **First leg:** Travel duration and distance from the routing origin (either
    the start of the polyline or an explicitly defined
    `routingParameters.origin`) to the place.
2.  **Second leg:** Travel duration and distance from the place to the final
    destination of the route polyline.

Additionally, each routing summary includes a `directionsUri` (Preview/pre-GA)
containing a link to open Google Maps with directions starting at the origin,
passing through the place as a waypoint, and ending at the route destination.

## Prerequisites

1.  **Google Maps Platform API Key:** An active API key with the **Places API
    (New)** enabled.
2.  **Encoded Route Polyline:** An encoded polyline string representing the
    route, typically generated prior to this call using the Google Maps **Routes
    API**.

## Implementation Guide

### 1. Basic Request: Search Along an Entire Route

To search along the entire predefined route and get routing summaries from the
start of the polyline to each place and then to the destination:

1.  Make a `POST` request to
    `https://places.googleapis.com/v1/places:searchText`.
2.  Pass your query string in `textQuery`.
3.  Pass the encoded route polyline in
    `searchAlongRouteParameters.polyline.encodedPolyline`.
4.  Include `routingSummaries` alongside your desired place fields in the
    `X-Goog-FieldMask` header.

> **Important:** Adding `routingSummaries` to the field mask without including
> either `searchAlongRouteParameters.polyline.encodedPolyline` or
> `routingParameters.origin` in the request body will result in an API error.

#### cURL Example

```bash
curl -X POST -d '{
  "textQuery" : "Spicy Vegetarian Food",
  "searchAlongRouteParameters": {
    "polyline": {
      "encodedPolyline": "ROUTE_POLYLINE"
    }
  }
}' \
-H 'Content-Type: application/json' \
-H 'X-Goog-Api-Key: API_KEY' \
-H 'X-Goog-Maps-Solution-ID: gmp_git_agentskills_v1' \
-H 'X-Goog-FieldMask: places.displayName,places.formattedAddress,places.priceLevel,routingSummaries' \
'https://places.googleapis.com/v1/places:searchText'
```

### 2. Advanced Request: Custom Routing Origin, Travel Mode, and Modifiers

If the user is already partway along the route, or if you need to specify travel
preferences, you can include the `routingParameters` object.

-   **`routingParameters.origin`**: Overrides the default origin (the start of
    the polyline). All returned places will be biased along the route *after*
    this origin, and the first leg in `routingSummaries` will calculate the
    distance and duration from this custom origin to the place.
-   **`routingParameters.travelMode`**: Specifies the mode of transport (e.g.,
    `DRIVE`).
-   **`routingParameters.routeModifiers`**: Specifies route restrictions such as
    `avoidTolls`, `avoidHighways`, or `avoidFerries`.

#### cURL Example

```bash
curl -X POST -d '{
  "textQuery" : "Spicy Vegetarian Food",
  "maxResultCount": 5,
  "searchAlongRouteParameters": {
    "polyline": {
      "encodedPolyline": "ROUTE_POLYLINE"
    }
  },
  "routingParameters": {
    "origin": {
      "latitude": 37.56617,
      "longitude": -122.30870
    },
    "travelMode": "DRIVE",
    "routeModifiers": {
      "avoidTolls": true
    }
  }
}' \
-H 'Content-Type: application/json' \
-H 'X-Goog-Api-Key: API_KEY' \
-H 'X-Goog-Maps-Solution-ID: gmp_git_agentskills_v1' \
-H 'X-Goog-FieldMask: places.displayName,places.formattedAddress,places.priceLevel,routingSummaries' \
'https://places.googleapis.com/v1/places:searchText'
```

### 3. Understanding the Response Structure

The JSON response contains two parallel arrays: `places` and `routingSummaries`.
The index of each entry in `routingSummaries` corresponds directly to the place
at the same index in the `places` array.

```json
{
  "places": [
    {
      "formattedAddress": "1199 El Camino Real, San Bruno, CA 94066, USA",
      "priceLevel": "PRICE_LEVEL_INEXPENSIVE",
      "displayName": {
        "text": "Vegan Mob - Vegan BBQ and Soul Food",
        "languageCode": "en"
      }
    },
    {
      "formattedAddress": "839 Kearny St, San Francisco, CA 94108, USA",
      "priceLevel": "PRICE_LEVEL_MODERATE",
      "displayName": {
        "text": "Enjoy Vegetarian",
        "languageCode": "en"
      }
    }
  ],
  "routingSummaries": [
    {
      "legs": [
        {
          "duration": "285s",
          "distanceMeters": 1616
        },
        {
          "duration": "2466s",
          "distanceMeters": 58147
        }
      ],
      "directionsUri": "https://www.google.com/maps/dir/37.42268,-122.08473/''/37.77877,-122.38781/data=!4m7!4m6!1m0!1m2!1m1!1s0x808f87f9ede375f5:0xa37171fea1a16b28!1m0!3e0"
    },
    {
      "legs": [
        {
          "duration": "696s",
          "distanceMeters": 4704
        },
        {
          "duration": "2787s",
          "distanceMeters": 58901
        }
      ],
      "directionsUri": "https://www.google.com/maps/dir/37.42268,-122.08473/''/37.77877,-122.38781/data=!4m7!4m6!1m0!1m2!1m1!1s0x808580f4cebdb06f:0xd3af09e5742234f2!1m0!3e0"
    }
  ]
}
```

#### Response Field Breakdown (`routingSummaries`)

-   **`legs[0]`**: Duration (in seconds, suffixed with `s`) and distance (in
    meters) from the origin to the place.
-   **`legs[1]`**: Duration (in seconds, suffixed with `s`) and distance (in
    meters) from the place to the route's final destination.
-   **`directionsUri`**: A direct Google Maps link configured with the origin,
    the place as a waypoint, and the route destination (using Driving travel
    mode). *Note: This field is currently in Preview (pre-GA).*
