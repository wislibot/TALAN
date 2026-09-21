/**
 * The selection flow shared by discovery and the build: candidates → rules → agency
 * crosswalk → waivers → de-duplication. One implementation, so the catalogue the
 * discovery report describes is the catalogue the build ships.
 */
import { absorbIntoRelations, mergeFragments, namedWayGroups, relationCandidates } from './assemble.mjs';
import { matchAgency } from './match.mjs';
import { HARD, findDuplicates, genericNameKeys, groupReasons, relationReasons } from './select.mjs';

/**
 * Manual crosswalk decisions from config `match.manual`: `{ agencyId: "r123" }` forces a
 * match, `{ agencyId: null }` forbids one. For the review items discovery cannot decide.
 */
function applyManual(matches, pool, manual, log) {
  const byOsm = new Map(pool.map((c, i) => [c.osmId, i]));
  for (const [aid, ref] of Object.entries(manual ?? {})) {
    if (aid.startsWith('$')) continue;
    const r = matches.get(aid);
    if (!r) {
      log(`manual: unknown agency id ${aid} — ignored`);
      continue;
    }
    if (ref === null) {
      if (r.status === 'matched') r.status = 'ambiguous';
      r.match = null;
      r.manual = 'forbidden';
      continue;
    }
    const ci = byOsm.get(ref);
    if (ci === undefined) {
      log(`manual: ${aid} → ${ref} but ${ref} is not a candidate in this extract — ignored`);
      continue;
    }
    // The candidate may already carry another agency id; the manual decision wins.
    for (const [otherId, other] of matches) {
      if (otherId !== aid && other.status === 'matched' && other.match.ci === ci) {
        other.status = 'ambiguous';
        other.match = null;
      }
    }
    r.status = 'matched';
    r.match = { ...(r.best?.ci === ci ? r.best : { covA: [0, 0, 0], covC: [0, 0, 0], sim: 0, lengthRatio: null }), ci, cls: 'manual' };
    r.manual = 'forced';
  }
}

/**
 * @param model   extract() output
 * @param admin   buildAdmin() output
 * @param agency  [{ id, name, lengthM, heightM, lines }]
 */
export function buildCatalogue(model, admin, agency, cfg, log = () => {}) {
  const rels = relationCandidates(model);
  for (const c of rels) c.reasons = relationReasons(c, cfg, admin.locate);
  const covered = new Set();
  for (const c of rels) if (c.reasons.length === 0) for (const w of c.ways) covered.add(w.id);
  const grouped = namedWayGroups(model, cfg, covered);
  const frag = mergeFragments(grouped.groups, cfg.group.fragmentJoinM);
  // Relations that only fail soft rules may absorb pieces too: a 150 m relation plus its
  // own loose pieces can become a real trail.
  const absorbers = rels.filter((c) => c.name && !c.reasons.some((r) => HARD.has(r)));
  const abs = absorbIntoRelations(absorbers, frag.groups, cfg.group.fragmentJoinM);
  for (const c of rels) c.reasons = relationReasons(c, cfg, admin.locate);
  const groups = abs.groups;
  const generic = genericNameKeys(groups, cfg, admin.locate);
  for (const g of groups) g.reasons = groupReasons(g, cfg, admin.locate, generic);
  const all = [...rels, ...groups];
  log(`candidates: ${rels.length} relations, ${groups.length} named-way groups (${frag.merges} fragment merges, ${abs.absorbed.length} absorbed into relations, ${generic.size} generic names)`);

  const pool = all.filter((c) => c.ways.length > 0 && !c.reasons.some((r) => r === 'outside-taiwan' || r === 'no-geometry'));
  const poolInput = pool.map((c) => ({
    key: c.osmId,
    name: c.name,
    lengthM: c.kind === 'relation' && c.main.lengthM > 0 ? c.main.lengthM : c.own.lengthM,
    lines: c.ways.map((w) => w.coords),
  }));
  const matches = matchAgency(agency, poolInput, cfg.match);
  applyManual(matches, pool, cfg.match.manual, log);
  const matchedByOsm = new Map();
  for (const [aid, r] of matches) if (r.status === 'matched') matchedByOsm.set(pool[r.match.ci].osmId, { aid, ...r.match });

  // Waive soft rules for matched candidates; hard rules still apply.
  for (const c of all) {
    c.match = matchedByOsm.get(c.osmId) ?? null;
    c.waived = c.match ? c.reasons.filter((r) => !HARD.has(r)) : [];
    if (c.match) c.reasons = c.reasons.filter((r) => HARD.has(r));
  }
  let kept = all.filter((c) => c.reasons.length === 0);
  const { dup, variants } = findDuplicates(kept, cfg);
  const matchedDuplicates = [];
  const byOsm = new Map(all.map((c) => [c.osmId, c]));
  for (const c of kept) {
    if (!dup.has(c.osmId)) continue;
    if (c.match) matchedDuplicates.push([c.osmId, dup.get(c.osmId), c.match.aid]);
    else c.reasons.push('duplicate');
  }
  // Variants of one trail collapse into the survivor, which remembers their refs so the
  // app id survives if OSM later keeps the other variant instead.
  for (const [loser, survivor] of variants) {
    const s = byOsm.get(survivor);
    if (!s) continue;
    s.aliases = (s.aliases ?? []).concat(loser);
    // The other variant's name still finds the trail in search.
    const n = byOsm.get(loser)?.name;
    if (n && n !== s.name) s.aliasNames = (s.aliasNames ?? []).concat(n);
  }
  kept = kept.filter((c) => c.reasons.length === 0);
  log(`kept: ${kept.length} (${kept.filter((c) => c.kind === 'relation').length} relations, ${kept.filter((c) => c.kind === 'wayGroup').length} way groups)`);

  return { rels, groups, all, kept, pool, matches, dup, variants, matchedDuplicates, frag, abs, generic, excludedWays: grouped.excluded, coveredWays: grouped.covered };
}
