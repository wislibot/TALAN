/**
 * Turn extracted OSM primitives into trail candidates: one per hiking/foot route
 * relation, plus one per group of same-named trail ways that no route relation covers.
 * This stage measures; it does not decide. Selection rules live in select.mjs so the
 * discovery report can show what each rule removes.
 */
import { lifecycleOf, wayCoords } from './extract.mjs';
import { DisjointSet, bboxOf, geodesicLength, haversine } from './geo.mjs';
import { nameKey } from './names.mjs';

/** Highway classes a person walks on without traffic. Anything else counts as road. */
const FOOT = new Set(['path', 'footway', 'steps', 'track', 'bridleway', 'pedestrian', 'corridor']);

/** Shared-node connectivity of a set of ways; returns components as way-id arrays. */
function components(ways) {
  const ds = new DisjointSet();
  for (const w of ways) {
    ds.find(`w${w.id}`);
    for (const n of w.refs) ds.union(`w${w.id}`, `n${n}`);
  }
  const groups = new Map();
  for (const w of ways) {
    const root = ds.find(`w${w.id}`);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(w);
  }
  return [...groups.values()];
}

/** Smallest endpoint-to-endpoint distance between two way groups, in metres. */
function gapBetween(a, b) {
  let best = Infinity;
  for (const wa of a) {
    for (const pa of [wa.coords[0], wa.coords[wa.coords.length - 1]]) {
      for (const wb of b) {
        for (const pb of [wb.coords[0], wb.coords[wb.coords.length - 1]]) {
          const d = haversine(pa, pb);
          if (d < best) best = d;
        }
      }
    }
  }
  return best;
}

/** Largest gap you must jump to connect every component (single-linkage). */
function maxBridgingGap(comps) {
  if (comps.length < 2) return 0;
  const joined = [comps[0]];
  const rest = comps.slice(1);
  let worst = 0;
  while (rest.length) {
    let bestI = 0;
    let bestD = Infinity;
    for (let i = 0; i < rest.length; i++) {
      for (const j of joined) {
        const d = gapBetween(j, rest[i]);
        if (d < bestD) {
          bestD = d;
          bestI = i;
        }
      }
    }
    worst = Math.max(worst, bestD);
    joined.push(rest.splice(bestI, 1)[0]);
  }
  return worst;
}

function withGeometry(model, id) {
  const w = model.ways.get(id);
  if (!w?.refs) return null;
  const coords = wayCoords(model, w);
  if (!coords || coords.length < 2) return null;
  return { id, tags: w.tags, refs: w.refs, coords, lengthM: geodesicLength(coords) };
}

/** Summarise a set of member ways: lengths by class, connectivity, bbox. */
function measure(ways) {
  let lengthM = 0;
  let footM = 0;
  for (const w of ways) {
    lengthM += w.lengthM;
    if (FOOT.has(w.tags.highway)) footM += w.lengthM;
  }
  const comps = ways.length ? components(ways) : [];
  return {
    lengthM,
    footShare: lengthM > 0 ? footM / lengthM : 0,
    componentCount: comps.length,
    maxGapM: comps.length > 1 && comps.length <= 60 ? maxBridgingGap(comps) : comps.length > 60 ? Infinity : 0,
    bbox: ways.length ? bboxOf(ways.map((w) => w.coords)) : null,
    sacScale: ways.some((w) => w.tags.sac_scale),
  };
}

/**
 * One candidate per trail route relation. Parents (relations with relation members)
 * are measured on their own ways *and* their descendants', so the report can show how
 * much of the parent is already covered by children.
 */
export function relationCandidates(model) {
  const out = [];
  const collect = (id, depth, acc, seen) => {
    const r = model.relations.get(id);
    if (!r || depth > 4 || seen.has(id)) return;
    seen.add(id);
    for (const m of r.members) {
      if (m.type === 'way' && !acc.has(m.ref)) acc.set(m.ref, m.role);
      else if (m.type === 'relation') collect(m.ref, depth + 1, acc, seen);
    }
  };

  for (const id of model.routeIds) {
    const r = model.relations.get(id);
    const own = new Map();
    for (const m of r.members) if (m.type === 'way' && !own.has(m.ref)) own.set(m.ref, m.role);
    const childIds = r.members.filter((m) => m.type === 'relation').map((m) => m.ref);
    const all = new Map();
    collect(id, 0, all, new Set());

    const ownWays = [];
    let missing = 0;
    for (const [wid, role] of own) {
      const g = withGeometry(model, wid);
      if (g) ownWays.push({ ...g, role });
      else missing++;
    }
    const allWays = [];
    for (const [wid, role] of all) {
      const g = withGeometry(model, wid);
      if (g) allWays.push({ ...g, role });
    }
    const mainWays = ownWays.filter((w) => !['alternative', 'excursion', 'approach', 'connection'].includes(w.role));

    out.push({
      kind: 'relation',
      osmId: `r${id}`,
      id,
      name: r.tags.name ?? null,
      tags: r.tags,
      childIds,
      parentIds: model.parents.get(id) ?? [],
      missingWays: missing,
      ways: ownWays,
      own: measure(ownWays),
      main: measure(mainWays),
      descendants: childIds.length ? measure(allWays) : null,
      descendantWays: childIds.length ? allWays : null,
    });
  }
  return out;
}

/**
 * Why a named candidate way is excluded before grouping, or null if it is eligible.
 * Order matters only for reporting: the first rule that applies is the one counted.
 */
export function wayExclusion(tags, cfg) {
  if (cfg.exclude.footway.includes(tags.footway)) return `footway=${tags.footway}`;
  if (cfg.exclude.access.includes(tags.access)) return `access=${tags.access}`;
  if (cfg.exclude.access.includes(tags.foot)) return `foot=${tags.foot}`;
  const life = lifecycleOf(tags);
  if (life) return `lifecycle:${life}`;
  return null;
}

/**
 * Group named trail ways that no route relation covers. Same name (台/臺 folded) and
 * either sharing a node or ending within `joinGapM` of each other → one trail.
 */
export function namedWayGroups(model, cfg, coveredWayIds) {
  const excluded = new Map();
  let covered = 0;
  const byName = new Map();
  for (const w of model.ways.values()) {
    if (!w.refs || !w.tags.name || !cfg.extract.wayHighways.includes(w.tags.highway)) continue;
    const why = wayExclusion(w.tags, cfg);
    if (why) {
      excluded.set(why, (excluded.get(why) ?? 0) + 1);
      continue;
    }
    if (coveredWayIds.has(w.id)) {
      covered++;
      continue;
    }
    const g = withGeometry(model, w.id);
    if (!g) continue;
    const key = nameKey(w.tags.name);
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(g);
  }

  const groups = [];
  for (const [key, ways] of byName) {
    let comps = components(ways);
    // Join separately drawn pieces of one trail whose ends sit within the gap.
    let merged = true;
    while (merged && comps.length > 1) {
      merged = false;
      outer: for (let i = 0; i < comps.length; i++) {
        for (let j = i + 1; j < comps.length; j++) {
          if (gapBetween(comps[i], comps[j]) <= cfg.group.joinGapM) {
            comps[i] = comps[i].concat(comps[j]);
            comps.splice(j, 1);
            merged = true;
            break outer;
          }
        }
      }
    }
    for (const c of comps) {
      const ids = c.map((w) => w.id).sort((a, b) => a - b);
      groups.push({
        kind: 'wayGroup',
        osmId: `w${ids[0]}`,
        id: ids[0],
        name: c[0].tags.name,
        key,
        wayIds: ids,
        ways: c,
        own: measure(c),
        highways: [...new Set(c.map((w) => w.tags.highway))],
      });
    }
  }
  return { groups, excluded, covered };
}

function groupFrom(ways, template) {
  const ids = ways.map((w) => w.id).sort((a, b) => a - b);
  return {
    ...template,
    osmId: `w${ids[0]}`,
    id: ids[0],
    wayIds: ids,
    ways,
    own: measure(ways),
    highways: [...new Set(ways.map((w) => w.tags.highway))],
  };
}

/**
 * Second-stage join for one trail drawn in pieces (石山林道: 11 pieces, 59–468 m apart).
 * Same name only, single linkage, up to `maxGapM` — measured from the data, where the
 * nearest same-name sibling is either within a few hundred metres (a fragment) or tens
 * of kilometres away (a different trail that happens to share the name).
 */
export function mergeFragments(groups, maxGapM) {
  const byKey = new Map();
  for (const g of groups) {
    if (!byKey.has(g.key)) byKey.set(g.key, []);
    byKey.get(g.key).push(g);
  }
  const out = [];
  let merges = 0;
  for (const gs of byKey.values()) {
    const clusters = gs.map((g) => g.ways);
    let merged = true;
    while (merged && clusters.length > 1) {
      merged = false;
      outer: for (let i = 0; i < clusters.length; i++) {
        for (let j = i + 1; j < clusters.length; j++) {
          if (gapBetween(clusters[i], clusters[j]) <= maxGapM) {
            clusters[i] = clusters[i].concat(clusters[j]);
            clusters.splice(j, 1);
            merges++;
            merged = true;
            break outer;
          }
        }
      }
    }
    for (const ways of clusters) out.push(groupFrom(ways, gs[0]));
  }
  return { groups: out, merges };
}

/**
 * A relation often leaves out pieces of its own trail that are still drawn with the
 * trail's name (獅山古道, 北大武登山步道). Same name and within `maxGapM` → the piece
 * joins the relation rather than becoming a second, overlapping catalogue entry.
 * Mutates the relation candidates it extends (their `ways`/`own`/`main` are rebuilt).
 */
export function absorbIntoRelations(relations, groups, maxGapM) {
  const byKey = new Map();
  for (const r of relations) {
    if (!r.name || r.ways.length === 0) continue;
    const k = nameKey(r.name);
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(r);
  }
  const remaining = [];
  const absorbed = [];
  for (const g of groups) {
    const rs = byKey.get(g.key);
    const r = rs?.find((x) => gapBetween(x.ways, g.ways) <= maxGapM);
    if (!r) {
      remaining.push(g);
      continue;
    }
    r.ways = r.ways.concat(g.ways.map((w) => ({ ...w, role: 'absorbed' })));
    r.absorbed = (r.absorbed ?? []).concat(g.wayIds);
    r.own = measure(r.ways);
    r.main = measure(r.ways.filter((w) => !['alternative', 'excursion', 'approach', 'connection'].includes(w.role)));
    absorbed.push([g.osmId, g.name, Math.round(g.own.lengthM), r.osmId]);
  }
  return { groups: remaining, absorbed };
}
