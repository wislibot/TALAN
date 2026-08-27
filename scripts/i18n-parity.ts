/**
 * i18n parity — the checks the type system cannot make.
 *
 * `zh: Strings` already guarantees every key exists in both locales; a missing or
 * misspelt one is a compile error. What it cannot see is the *content*: a `{name}`
 * placeholder that survives in English and was dropped from the Chinese leaves a
 * sentence with a hole in it, and an English string pasted into the `zh` block type-
 * checks perfectly while shipping English to a Chinese reader.
 *
 * Both are silent, both are the kind of thing that reaches a user, and both are one
 * comparison away from being impossible. Run with `npm run i18n:check`.
 */
import { en, zh } from '../i18n/strings';

type Flat = Record<string, string>;

/** Every leaf string, keyed by dotted path. Arrays are indexed, so filter chips count. */
function flatten(value: unknown, prefix = '', acc: Flat = {}): Flat {
  if (typeof value === 'string') {
    acc[prefix] = value;
    return acc;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => flatten(v, `${prefix}[${i}]`, acc));
    return acc;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      flatten(v, prefix ? `${prefix}.${k}` : k, acc);
    }
  }
  return acc;
}

/** The `{token}` set, sorted, so ordering differences between locales do not count. */
function tokens(s: string): string {
  return [...new Set(s.match(/\{[a-zA-Z]+\}/g) ?? [])].sort().join(',');
}

const E = flatten(en);
const Z = flatten(zh);
let problems = 0;

const fail = (msg: string) => {
  console.log(`  [FAIL] ${msg}`);
  problems++;
};

for (const key of Object.keys(E)) {
  if (!(key in Z)) {
    fail(`missing in zh: ${key}`);
    continue;
  }
  if (tokens(E[key]) !== tokens(Z[key])) {
    fail(`placeholder mismatch ${key} — en {${tokens(E[key])}} vs zh {${tokens(Z[key])}}`);
  }
}

for (const key of Object.keys(Z)) {
  if (!(key in E)) fail(`extra in zh: ${key}`);
}

/**
 * Values that are meant to be identical in both locales.
 *
 * An allowlist rather than a cleverer heuristic. Every rule loose enough to let these
 * three through is also loose enough to let a genuinely untranslated single word past —
 * `Settings` left in the zh block reads as English to a Chinese user and matches every
 * "it is a proper noun" pattern you could write. Naming the exceptions keeps the check
 * strict, and the list is short because there are genuinely only three.
 */
const SHARED_ACROSS_LOCALES = new Set([
  /** The product name. It is 踏嵐 in prose and `Talan` as a wordmark. */
  'home.brandWord',
  /** An example address. Localising the example would make it a worse example. */
  'account.emailPlaceholder',
  /** A URL. */
  'confirm.trackUrl',
]);

/**
 * A `zh` value with no CJK in it that is byte-identical to the English one.
 *
 * That combination is the shape of a line somebody forgot to translate. Values that are
 * legitimately shared are named above rather than pattern-matched around.
 */
for (const key of Object.keys(Z)) {
  const v = Z[key];
  if (SHARED_ACROSS_LOCALES.has(key)) continue;
  if (v === E[key] && !/[一-鿿]/.test(v) && /[a-zA-Z]{4,}/.test(v)) {
    fail(`possibly untranslated: ${key} = ${JSON.stringify(v)}`);
  }
}

console.log(
  problems === 0
    ? `\n=== i18n PARITY OK — ${Object.keys(E).length} keys, both locales ===`
    : `\n=== ${problems} i18n PROBLEM(S) ===`,
);
process.exit(problems === 0 ? 0 : 1);
