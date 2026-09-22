/**
 * Worldwide place search, for the half of the search box that is not a trail.
 *
 * Talan's own trails come from the bundled OpenStreetMap catalogue and are searched
 * locally by `searchTrails`. This is the other half — 玉山, a village, a car park, a trailhead in
 * Nepal — and it exists because the app is meant to work outside Taiwan, where the trail
 * feed says nothing at all.
 *
 * The two are deliberately not merged into one ranked list. A trail is a route the app
 * can plan a trip around; a place is a coordinate to look at. Presenting them as one kind
 * of thing would mean either inventing a route for a place, or hiding that a result
 * cannot be walked. They stay separate sections, and tapping a place moves the map rather
 * than starting the wizard.
 *
 * Mapbox Geocoding v6. The public token is already in the binary for the map, so this
 * costs no new secret — but it is metered per request, which is why the caller debounces
 * and why `limit` is small.
 */

const ENDPOINT = 'https://api.mapbox.com/search/geocode/v6/forward';
const REVERSE_ENDPOINT = 'https://api.mapbox.com/search/geocode/v6/reverse';

/** Enough to choose from, few enough to read in a sheet — and few enough to bill for. */
const LIMIT = 6;

/**
 * Mapbox's name for the app's language. Results come back in it where Mapbox has a
 * translation — the context line almost always, the name itself when the place has one
 * (玉山林道 stays 玉山林道 in English; its "Xinyi Township, Nantou County" does not).
 */
const GEOCODER_LANGUAGE = { en: 'en', zh: 'zh-Hant' } as const;

/**
 * Bias results toward Taiwan without excluding anywhere.
 *
 * `proximity` is a nudge, not a filter: searching "Everest" from Taipei still returns
 * Everest. It exists because most searches will be local, and an unbiased geocoder puts
 * a Californian "Jade Mountain" above 玉山 for a user standing in Nantou.
 */
const TAIWAN_CENTER = '120.957,23.47';

export interface PlaceHit {
  id: string;
  /** Primary label, e.g. "玉山". */
  name: string;
  /** Context line, e.g. "Xinyi, Nantou, Taiwan". */
  sub: string;
  /** `[lng, lat]`, ready for a camera. */
  center: [number, number];
}

interface GeocodeFeature {
  id?: string;
  properties?: {
    name?: string;
    place_formatted?: string;
    full_address?: string;
    coordinates?: { longitude?: number; latitude?: number };
  };
}

/**
 * Search for places by name.
 *
 * Returns `[]` rather than throwing on any failure — no network on a trailhead is the
 * normal case, not an exceptional one, and a search box that throws is worse than one
 * that finds nothing. Pass an `AbortSignal` so a stale keystroke's request cannot
 * overwrite a newer one's results.
 */
export async function searchPlaces(
  query: string,
  token: string | undefined,
  signal?: AbortSignal,
  lang: keyof typeof GEOCODER_LANGUAGE = 'en',
): Promise<PlaceHit[]> {
  const q = query.trim();
  if (!q || !token) return [];

  const url =
    `${ENDPOINT}?q=${encodeURIComponent(q)}` +
    `&limit=${LIMIT}&proximity=${TAIWAN_CENTER}&language=${GEOCODER_LANGUAGE[lang]}&access_token=${token}`;

  try {
    const res = await fetch(url, { signal });
    if (!res.ok) return [];
    const body: { features?: GeocodeFeature[] } = await res.json();
    return (body.features ?? []).flatMap((f) => {
      const p = f.properties;
      const lng = p?.coordinates?.longitude;
      const lat = p?.coordinates?.latitude;
      if (!p?.name || typeof lng !== 'number' || typeof lat !== 'number') return [];
      return [
        {
          id: f.id ?? `${lng},${lat}`,
          name: p.name,
          sub: p.place_formatted ?? p.full_address ?? '',
          center: [lng, lat] as [number, number],
        },
      ];
    });
  } catch {
    return [];
  }
}

/**
 * What to call the place a recording started in.
 *
 * A freeroam walk has no trail, so a report from one has nothing to name it — the app
 * knows a line of coordinates and nothing else. This turns the first fix into something
 * a reader recognises: "Yangmingshan" rather than an unnamed shape.
 *
 * `types` is narrowed on purpose, and it is the important line. The default reverse
 * response leads with the nearest ADDRESS, and a trip report headed with somebody's
 * street number is exactly the leak the route trimming exists to prevent. Asking only
 * for neighbourhood and upward means the coarsest useful answer is the only one on
 * offer — verified against the live API, which answers a Taipei coordinate with a
 * neighbourhood name rather than a building.
 *
 * The result is a suggestion, not a fact: the author edits it before publishing, because
 * a geocoder knows the administrative name and locals know what the place is called.
 *
 * Returns `null` on any failure, as `searchPlaces` returns `[]` — a walk finished out of
 * signal must still be shareable once signal comes back, and a missing place name is a
 * blank field rather than an error.
 */
export async function reversePlace(
  lng: number,
  lat: number,
  token: string | undefined,
  signal?: AbortSignal,
  lang: keyof typeof GEOCODER_LANGUAGE = 'en',
): Promise<string | null> {
  if (!token) return null;

  const url =
    `${REVERSE_ENDPOINT}?longitude=${lng}&latitude=${lat}` +
    `&types=neighborhood,locality,place,district,region&limit=1&language=${GEOCODER_LANGUAGE[lang]}&access_token=${token}`;

  try {
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    const body: { features?: GeocodeFeature[] } = await res.json();
    return body.features?.[0]?.properties?.name ?? null;
  } catch {
    return null;
  }
}
