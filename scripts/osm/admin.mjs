/**
 * Administrative areas from the same extract: which county (縣市) and township
 * (鄉鎮市區) a point is in, and whether it is in Taiwan at all.
 *
 * The Geofabrik "taiwan" extract reaches into Fujian — it carries 中国 at level 2, PRC
 * 福建省 at level 4 and Xiamen districts at 5–6 — so "in the bbox" is not "in Taiwan".
 * Taiwan's counties are the level-4 areas whose ISO3166-2 code starts with TW-; its
 * townships sit at level 7 (districts of 直轄市 and provincial cities) or level 8
 * (鄉鎮市 of counties). Both are searched.
 */
import { wayCoords } from './extract.mjs';

/**
 * Join member ways into closed rings by matching end node ids. Returns rings as
 * coordinate arrays; ways that cannot be closed (clipped at the extract edge) are
 * reported so a half-built area is never treated as a real polygon.
 */
function buildRings(model, wayIds) {
  const segs = [];
  let open = false;
  for (const id of wayIds) {
    const w = model.ways.get(id);
    // A member outside the extract (高雄市's South China Sea islands) leaves its own
    // ring open; the rings that are complete still count.
    if (!w?.refs || w.refs.length < 2) {
      open = true;
      continue;
    }
    segs.push(w.refs.slice());
  }
  const rings = [];
  while (segs.length) {
    let ring = segs.pop();
    let grew = true;
    while (ring[0] !== ring[ring.length - 1] && grew) {
      grew = false;
      const tail = ring[ring.length - 1];
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (s[0] === tail) ring = ring.concat(s.slice(1));
        else if (s[s.length - 1] === tail) ring = ring.concat(s.slice(0, -1).reverse());
        else continue;
        segs.splice(i, 1);
        grew = true;
        break;
      }
    }
    if (ring[0] !== ring[ring.length - 1]) {
      open = true;
      continue;
    }
    const coords = wayCoords(model, { refs: ring });
    if (coords) rings.push(coords);
    else open = true;
  }
  return { rings, open };
}

function ringBbox(ring) {
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (const [x, y] of ring) {
    if (x < w) w = x;
    if (x > e) e = x;
    if (y < s) s = y;
    if (y > n) n = y;
  }
  return [w, s, e, n];
}

function inRing(pt, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Even–odd over outer and inner rings, so holes (enclaves) work without role parsing. */
function contains(area, pt) {
  const [w, s, e, n] = area.bbox;
  if (pt[0] < w || pt[0] > e || pt[1] < s || pt[1] > n) return false;
  let inside = false;
  for (const r of area.rings) if (inRing(pt, r)) inside = !inside;
  return inside;
}

/**
 * Chinese display name. Some areas carry a bilingual `name` ("蘭嶼鄉 Ponso no Tao");
 * prefer the explicit Chinese tags, then drop any trailing Latin text.
 */
function displayName(tags) {
  const n = tags['name:zh-Hant'] ?? tags['name:zh'] ?? tags.name ?? '';
  return n.replace(/\s+[A-Za-z].*$/, '').trim();
}

/**
 * English area name with its type always spelt out, because OSM's name:en is
 * inconsistent about it ("Datong" beside "Lugu Township", "Taipei" beside "Taoyuan
 * City"). The type comes from the Chinese: 縣 County, 市 City, 區 District, 鄉/鎮 Township.
 */
const AREA_TYPE = { 縣: 'County', 市: 'City', 區: 'District', 鄉: 'Township', 鎮: 'Township' };
export function englishAreaName(name, en) {
  const core = (en ?? '').trim().replace(/\s+(County|City|District|Township|Town|Village)$/i, '');
  // ASCII only: some name:en values are Taiwanese romanisation (鹽埕 "Iamtiaⁿ").
  if (!/^[A-Za-z][A-Za-z' -]*$/.test(core)) return null;
  const type = AREA_TYPE[name.at(-1)];
  return type ? `${core} ${type}` : core;
}

/**
 * Build the county and township areas. Returns `locate(pt)` plus a report of which
 * relations could not be assembled (so a missing county is loud, not silent).
 */
export function buildAdmin(model) {
  const counties = [];
  const towns = [];
  const failed = [];
  for (const a of model.admin) {
    const isTwCounty = a.level === 4 && /^TW-/.test(a.tags['ISO3166-2'] ?? '');
    const isTown = a.level === 7 || a.level === 8;
    if (!isTwCounty && !isTown) continue;
    const wayIds = a.members.filter((m) => m.type === 'way').map((m) => m.ref);
    const { rings, open } = buildRings(model, wayIds);
    if (rings.length === 0 || open) {
      failed.push({ id: a.id, level: a.level, name: a.name, open, rings: rings.length });
      if (rings.length === 0) continue;
    }
    const all = rings.flat();
    const name = displayName(a.tags);
    const area = { id: a.id, level: a.level, name, nameEn: englishAreaName(name, a.tags['name:en']), rings, bbox: ringBbox(all) };
    (isTwCounty ? counties : towns).push(area);
  }

  function locate(pt) {
    const county = counties.find((c) => contains(c, pt)) ?? null;
    if (!county) return { inTaiwan: false, county: null, town: null, place: null, placeEn: null };
    const town = towns.find((t) => contains(t, pt)) ?? null;
    return {
      inTaiwan: true,
      county: county.name,
      town: town?.name ?? null,
      place: town ? `${county.name}${town.name}` : county.name,
      // English runs small to large, the way an English address does: "Datong Township,
      // Yilan County". Null when OSM has no name:en for either part.
      placeEn: county.nameEn && (!town || town.nameEn) ? [town?.nameEn, county.nameEn].filter(Boolean).join(', ') : null,
    };
  }

  return { locate, counties, towns, failed };
}
