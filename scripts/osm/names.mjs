/**
 * Trail-name handling: grouping keys, search variants, and similarity for the agency
 * crosswalk. Names are Traditional Chinese; 台 and 臺 are the same character in use and
 * both spellings appear in OSM and in the agency feed, so every comparison folds them.
 */

/** NFKC (full-width → half-width), trimmed, inner whitespace removed. */
function clean(s) {
  return s.normalize('NFKC').replace(/\s+/g, '').trim();
}

/** Grouping key: two ways with the same key are the same named trail if they touch. */
export function nameKey(name) {
  return clean(name).replace(/台/g, '臺');
}

/** The 台/臺 twin of a name, or null when it has neither character. */
export function taiVariant(name) {
  if (name.includes('臺')) return name.replace(/臺/g, '台');
  if (name.includes('台')) return name.replace(/台/g, '臺');
  return null;
}

// Longest first, so 國家步道 is stripped before 步道 gets a chance to split it.
const GENERIC_SUFFIXES = [
  '國家步道',
  '登山步道',
  '親山步道',
  '自然步道',
  '森林步道',
  '景觀步道',
  '生態步道',
  '健行步道',
  '越嶺古道',
  '越嶺道',
  '步道群',
  '步道',
  '古道',
  '林道',
  '山徑',
];

// A qualifier that makes a record one *part* of a trail: 能高越嶺道：東段, 涵碧步道(支線),
// 麟山鼻綠色園區步道-1. A part must never inherit onto the whole trail.
const SECTION = /([:：][^:：]*[段線]$)|([(（]支線[)）])|(-\d+([(（].*[)）])?$)/;

/** The section qualifier of a name ("：東段", "(支線)", "-1"), or null. */
export function sectionOf(name) {
  const m = nameKey(name).match(SECTION);
  return m ? m[0] : null;
}

/**
 * The distinctive part of a trail name, for comparing across sources: section
 * qualifier and brackets dropped, then one generic suffix. 嘉明湖國家步道 → 嘉明湖,
 * 能高越嶺道：東段 → 能高. Hyphens stay: 獨立山-大巃頂步道 names a route between two
 * places, and cutting at the hyphen would compare it on 獨立山 alone.
 */
export function nameCore(name) {
  let s = nameKey(name).replace(SECTION, '').replace(/[(（［\[].*?[)）］\]]/g, '');
  for (const suf of GENERIC_SUFFIXES) {
    if (s.endsWith(suf) && s.length > suf.length) {
      s = s.slice(0, -suf.length);
      break;
    }
  }
  return s;
}

function bigrams(s) {
  const out = new Map();
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2);
    out.set(g, (out.get(g) ?? 0) + 1);
  }
  return out;
}

/**
 * 0..1 similarity of two names on their cores. Containment scores high (嘉明湖 inside
 * 嘉明湖向陽) because OSM often names a longer route than the agency, or the reverse.
 */
export function nameSimilarity(a, b) {
  const ca = nameCore(a);
  const cb = nameCore(b);
  if (!ca || !cb) return 0;
  if (ca === cb) return 1;
  if (ca.length >= 2 && cb.length >= 2 && (ca.includes(cb) || cb.includes(ca))) {
    return 0.8 + 0.2 * (Math.min(ca.length, cb.length) / Math.max(ca.length, cb.length));
  }
  const ga = bigrams(ca);
  const gb = bigrams(cb);
  let inter = 0;
  for (const [g, n] of ga) inter += Math.min(n, gb.get(g) ?? 0);
  const bigramDice = (2 * inter) / (Math.max(1, ca.length - 1) + Math.max(1, cb.length - 1));
  // Characters too: variant forms (雞籠山 / 雞巃山) share no bigram but most characters.
  const pool = [...cb];
  let shared = 0;
  for (const ch of ca) {
    const i = pool.indexOf(ch);
    if (i >= 0) {
      shared++;
      pool.splice(i, 1);
    }
  }
  const charDice = (2 * shared) / (ca.length + cb.length);
  return Math.max(bigramDice, charDice);
}
