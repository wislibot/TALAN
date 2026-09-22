/**
 * Facilities along each trail, from OSM POIs within a short distance of its line.
 *
 * A POI can serve several trails (a car park at a shared trailhead), so it is offered
 * to every trail within range, then each trail keeps at most `capPerTrail`, most
 * useful first: somewhere to sleep or shelter, water, toilets, then the rest.
 */
import { SegmentGrid, haversine } from './geo.mjs';

// [type, Traditional Chinese label for unnamed POIs, priority (lower = kept first)]
function classify(tags, cfg) {
  if (tags.tourism === 'alpine_hut' || tags.tourism === 'wilderness_hut') return ['hut', '山屋', 1];
  if (tags.amenity === 'shelter') {
    if (cfg.excludeShelterTypes.includes(tags.shelter_type)) return null;
    if (['basic_hut', 'lean_to', 'rock_shelter', 'weather_shelter'].includes(tags.shelter_type)) return ['refuge', '避難處', 2];
    return ['pavilion', '涼亭', 8];
  }
  if (tags.tourism === 'camp_site') return ['camp_site', '營地', 3];
  if (tags.amenity === 'drinking_water') return ['drinking_water', '飲水處', 4];
  if (tags.amenity === 'toilets') return ['toilets', '廁所', 5];
  if (tags.amenity === 'parking') return ['parking', '停車場', 6];
  if (tags.tourism === 'information') {
    if (tags.information === 'visitor_centre') return ['visitor_centre', '遊客中心', 7];
    if (tags.information === 'office') return ['information', '服務站', 7];
    return null;
  }
  if (tags.tourism === 'viewpoint') return ['viewpoint', '觀景點', 7];
  return null;
}

function displayName(tags, label) {
  const n = (tags['name:zh-Hant'] ?? tags['name:zh'] ?? tags.name ?? '').trim();
  // A bracketed name is a mapper's note ("(在三樓)" — "on the third floor"), not a name.
  if (!n || /^[(（].*[)）]$/.test(n)) return label;
  return n;
}

/** OSM's own English name, used only when the Chinese one it stands beside is shown. */
function englishName(tags, label) {
  const en = (tags['name:en'] ?? '').trim();
  return displayName(tags, label) !== label && en && !/\p{Script=Han}/u.test(en) ? en : null;
}

/**
 * @param trails [{ id, lines: [lon,lat][][] }] — full-resolution shipped geometry
 * @param pois   extract().pois
 * @returns { byTrail: Map id -> [{id, name, lng, lat}], stats }
 */
export function buildFacilities(trails, pois, cfg) {
  // One entry per physical thing: a car park drawn as both a node and an area, or two
  // nodes for one toilet block, collapse to the named / node version.
  const typed = [];
  for (const p of pois) {
    const c = classify(p.tags, cfg);
    if (!c) continue;
    typed.push({ ...p, type: c[0], label: c[1], priority: c[2], named: !!(p.tags.name || p.tags['name:zh']) });
  }
  typed.sort((a, b) => Number(b.named) - Number(a.named) || (a.osm[0] === 'n' ? -1 : 1));
  const kept = [];
  const cell = (p) => `${p.type}:${Math.floor(p.lon / 0.001)}:${Math.floor(p.lat / 0.001)}`;
  const seen = new Map();
  for (const p of typed) {
    const near = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        near.push(...(seen.get(`${p.type}:${Math.floor(p.lon / 0.001) + dx}:${Math.floor(p.lat / 0.001) + dy}`) ?? []));
      }
    }
    if (near.some((q) => haversine([p.lon, p.lat], [q.lon, q.lat]) <= cfg.dedupeM)) continue;
    kept.push(p);
    const k = cell(p);
    if (!seen.has(k)) seen.set(k, []);
    seen.get(k).push(p);
  }

  const grid = new SegmentGrid(0.01);
  trails.forEach((t, i) => t.lines.forEach((l) => grid.addLine(i, l)));
  const offered = new Map();
  for (const p of kept) {
    for (const [ti, d] of grid.nearest([p.lon, p.lat], cfg.radiusM)) {
      if (!offered.has(ti)) offered.set(ti, []);
      offered.get(ti).push({ p, d });
    }
  }

  const byTrail = new Map();
  const byType = new Map();
  let capped = 0;
  for (const [ti, list] of offered) {
    list.sort((a, b) => a.p.priority - b.p.priority || Number(b.p.named) - Number(a.p.named) || a.d - b.d);
    if (list.length > cfg.capPerTrail) capped += list.length - cfg.capPerTrail;
    const chosen = list.slice(0, cfg.capPerTrail);
    for (const { p } of chosen) byType.set(p.type, (byType.get(p.type) ?? 0) + 1);
    byTrail.set(
      trails[ti].id,
      chosen.map(({ p }) => ({ id: `osm_${p.osm}`, name: displayName(p.tags, p.label), nameEn: englishName(p.tags, p.label), lng: p.lon, lat: p.lat, type: p.type })),
    );
  }
  return { byTrail, stats: { poisConsidered: typed.length, afterDedupe: kept.length, trailsWithAny: byTrail.size, dropped: capped, byType: [...byType].sort((a, b) => b[1] - a[1]) } };
}
