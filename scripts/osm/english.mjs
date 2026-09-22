/**
 * English names for Chinese trail, place and facility names, generated at build time.
 *
 * Taiwan's convention for geographic names (and the one its trail signs follow): the
 * proper part is written in Hanyu Pinyin without tones, the generic part is translated.
 * 挑硫古道 → "Tiaoliu Historic Trail", 大霸尖山登山步道 → "Dabajian Mountain Hiking
 * Trail". A tourist can then match the sound against a Chinese-only sign.
 *
 * Inputs, all from scripts/osm-english.json:
 *   glossary     generic words, translated wherever they occur (步道 → Trail)
 *   directions   × directionSuffixes: 西南 + 稜 → Southwest Ridge, and so on
 *   suffixes     single characters that are generic only after a proper name and before
 *                the end or another generic word (山 in 七星山北峰, not in 山豬湖)
 *   terms        proper names with an established spelling (象山 → Elephant Mountain),
 *                merged with every county and township name from OSM (淡水 → Tamsui)
 *   placeIgnore  county/township names whose OSM name:en is a typo
 *   readings     per-character pinyin fixes for Taiwan readings (圳 → zun)
 *
 * Deterministic and offline: the same name always gives the same English.
 */
import * as OpenCC from 'opencc-js';
import { pinyin } from 'pinyin-pro';

// pinyin-pro's word list is Simplified, so a Traditional run is read through its
// Simplified twin to get polyphones right in context: 停車場 ting-che-chang, not
// ting-ju-chang; 乾溪 gan-xi, not qian-xi.
const toSimplified = OpenCC.Converter({ from: 'tw', to: 'cn' });

const HAN = /\p{Script=Han}/u;
const DIGITS = { 〇: 0, 零: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const NUMERAL = '[〇零一二兩三四五六七八九十百\\d]+';
// A trail number, which may carry a sub-number: 5號, 五號, 4-1號.
const TRAIL_NO = '\\d+(?:-\\d+)?|[〇零一二兩三四五六七八九十百]+';

/** 一 → 1, 十二 → 12, 二十 → 20, 12 → 12; null when it is not a plain number. */
export function numeralValue(s) {
  if (/^\d+$/.test(s)) return Number(s);
  if (s.length === 1 && s in DIGITS) return DIGITS[s];
  const m = /^([一二三四五六七八九])?十([一二三四五六七八九])?$/.exec(s);
  if (m) return (m[1] ? DIGITS[m[1]] : 1) * 10 + (m[2] ? DIGITS[m[2]] : 0);
  return null;
}

/** Title-case a generic term's words, leaving already-cased words ("No.") alone. */
function capitalise(word) {
  return word ? word[0].toUpperCase() + word.slice(1) : word;
}

/**
 * Pinyin for a run of proper-name characters, as words. Up to three syllables make one
 * word (Guizikeng); longer runs split into pairs, the last taking a third when the count
 * is odd (茂興懷舊 → Maoxing Huaijiu), because without a Traditional-Chinese word list a
 * pair is the likeliest word boundary.
 */
function romanise(run, readings) {
  // The whole run at once, so polyphones read in context.
  const chars = [...run];
  const simplified = toSimplified(run);
  const py = pinyin([...simplified].length === chars.length ? simplified : run, { toneType: 'none', type: 'array', v: false });
  const syl = chars.map((ch, i) => (readings[ch] ?? py[i] ?? '').replace(/ü|v/g, 'u'));
  const groups = [];
  if (syl.length <= 3) groups.push(syl);
  else {
    for (let i = 0; i < syl.length; ) {
      const take = syl.length - i === 3 ? 3 : 2;
      groups.push(syl.slice(i, i + take));
      i += take;
    }
  }
  // Da'an, not Daan: an apostrophe before a syllable that starts with a vowel.
  return groups.map((g) => capitalise(g.map((x, i) => (i > 0 && /^[aoe]/.test(x) ? `'${x}` : x)).join('')));
}

export function createEnglishNamer(dict, places = {}) {
  const readings = dict.readings ?? {};
  // 西南 + 稜 → Southwest Ridge: every direction with every direction-taking word.
  const expanded = { ...dict.glossary };
  for (const [dz, de] of Object.entries(dict.directions ?? {})) {
    for (const [sz, se] of Object.entries(dict.directionSuffixes ?? {})) expanded[dz + sz] ??= `${de} ${se}`;
  }
  // Longest first, so 登山步道 wins over 步道 and 西南稜 over 南稜.
  const glossary = Object.entries(expanded).sort((a, b) => b[0].length - a[0].length);
  const terms = Object.entries({ ...places, ...dict.terms }).sort((a, b) => b[0].length - a[0].length);
  const suffixes = dict.suffixes;

  const glossaryAt = (s, i) => glossary.find(([zh]) => s.startsWith(zh, i)) ?? null;
  const termAt = (s, i) => terms.find(([zh]) => s.startsWith(zh, i)) ?? null;
  // A suffix character closes a name only when what follows is not more of the name:
  // the end, a non-Han character, a generic word or another known name.
  const endsNameAt = (s, j) => j >= s.length || !HAN.test(s[j]) || !!glossaryAt(s, j) || !!termAt(s, j);

  // Whether the name being rendered had any generic word translated, as opposed to
  // being romanised end to end — see `describe` below.
  let translated = false;

  /** Words for one run of Han characters. */
  function hanRun(s) {
    const words = [];
    let proper = '';
    const flush = () => {
      if (proper) words.push(...romanise(proper, readings));
      proper = '';
    };
    for (let i = 0; i < s.length; ) {
      const term = termAt(s, i);
      const gloss = glossaryAt(s, i);
      // A proper name wins a tie: 大湖 is Dahu before it is "big" + Lake.
      if (term && (!gloss || term[0].length >= gloss[0].length)) {
        flush();
        words.push(term[1]);
        i += term[0].length;
        continue;
      }
      if (gloss) {
        flush();
        words.push(gloss[1]);
        translated = true;
        i += gloss[0].length;
        continue;
      }
      const suffix = suffixes[s[i]];
      // A `boundary` suffix (山, and the temples 宮/寺/廟) after two or more name
      // characters, or straight after a known name, closes the name even mid-string:
      // 大尖山天秀宮 is Dajian Mountain + Tianxiu Temple, 基隆山雷霆岩 Keelung Mountain +
      // Leitingyan, 指南宮竹柏參道 Zhinan Temple + …. Any other suffix needs the name to
      // end there, so 大湖尖山 stays one name (Dahujian Mountain) rather than a lake.
      const afterName = proper.length >= 2 || (!proper && words.length > 0);
      const closes = suffix && ((suffix.boundary && afterName) || endsNameAt(s, i + 1));
      if (closes && (proper || words.length)) {
        // One-syllable names keep the generic in the word, as Taiwan writes them:
        // 雪山 → Xueshan, 玉山 → Yushan; longer ones translate it: 七星山 → Qixing Mountain.
        if (suffix.merge && proper.length === 1) {
          proper += s[i];
          flush();
          if (suffix.alsoAfterMerge) words.push(suffix.alsoAfterMerge);
        } else {
          flush();
          words.push(suffix.en);
          translated = true;
        }
        i += 1;
        continue;
      }
      proper += s[i];
      i += 1;
    }
    flush();
    return words;
  }

  /** English for a Chinese name. Latin text, digits and punctuation pass through. */
  function render(name) {
    translated = false;
    let s = name.normalize('NFKC').replace(/[、，]/g, ', ').replace(/[。．]/g, '. ');
    // 第六段 → Section 6; 2號 → No. 2; 第二停車場 → 停車場 2 (the number after the noun).
    s = s.replace(new RegExp(`第(${NUMERAL})段`, 'g'), (m, n) => ` Section ${numeralValue(n) ?? n} `);
    // Numbered roads: 104線林道 is Forest Road 104, 台7線 Provincial Highway 7.
    s = s
      .replace(/[台臺](\d+)線/g, ' Provincial Highway $1 ')
      .replace(/(\d+)線林道/g, ' Forest Road $1 ')
      .replace(/(\d+)線/g, ' Route $1 ');
    s = s.replace(new RegExp(`^第(${NUMERAL})(\\p{Script=Han}+)$`, 'u'), (m, n, rest) => `${rest} ${numeralValue(n) ?? n}`);
    s = s.replace(new RegExp(`^(${NUMERAL})號(\\p{Script=Han}+)$`, 'u'), (m, n, rest) => `${rest} ${numeralValue(n) ?? n}`);
    s = s.replace(new RegExp(`第?(${TRAIL_NO})號`, 'g'), (m, n) => ` No. ${numeralValue(n) ?? n} `);
    s = s.replace(new RegExp(`第(${NUMERAL})`, 'g'), (m, n) => ` No. ${numeralValue(n) ?? n} `);
    const out = [];
    for (const m of s.matchAll(/(\p{Script=Han}+)|([^\p{Script=Han}]+)/gu)) {
      if (m[1]) out.push(...hanRun(m[1]));
      else out.push(m[2]);
    }
    return out
      .join(' ')
      .replace(/\s+/g, ' ')
      .replace(/\s*([)\]}])/g, '$1')
      .replace(/([([{])\s*/g, '$1')
      .replace(/(\S)\(/g, '$1 (')
      .replace(/\s+([,:;.!?])/g, '$1')
      .replace(/\s+-\s*|\s*-\s+/g, ' - ')
      .replace(/\s*\+\s*/g, ' + ')
      .replace(/#\s+/g, '#')
      // 阿玉山 + 山徑 would read "Ayu Mountain Mountain Path".
      .replace(/\b(Mountain|Trail|Route|Path|Road|Peak) (?=\1\b)/g, '')
      .trim();
  }

  const english = (name) => render(name);
  /**
   * The English plus whether any of it was translated. A name romanised end to end
   * (看台北港夕陽 → Kan Taipei Gangxiyang) says nothing to an English reader about
   * what the thing is, so a caller that knows the type can lead with it instead.
   */
  english.describe = (name) => {
    const text = render(name);
    return { text, translated };
  };
  return english;
}

/**
 * Proper-name spellings from OSM's own administrative areas: 淡水區 "Tamsui District"
 * gives 淡水 → Tamsui, 臺北市 "Taipei" gives 臺北 → Taipei. Only kept where the official
 * spelling differs from plain pinyin, so they fix names instead of merely restating them.
 */
export function placeTerms(areas, readings = {}, ignore = []) {
  const out = {};
  for (const a of areas) {
    if (!a.name || !a.nameEn) continue;
    const zh = a.name.replace(/[縣市區鄉鎮]$/, '');
    const en = a.nameEn.replace(/\s+(County|City|District|Township|Town|Village)$/i, '').trim();
    // ASCII only: OSM's name:en is sometimes Taiwanese romanisation (鹽埕 "Iamtiaⁿ").
    if (zh.length < 2 || !/^[A-Za-z][A-Za-z' -]*$/.test(en) || ignore.includes(zh)) continue;
    const flat = (x) => x.replace(/[\s'-]/g, '').toLowerCase();
    if (flat(romanise(zh, readings).join('')) === flat(en)) continue;
    out[zh] = en;
    if (zh.includes('臺')) out[zh.replaceAll('臺', '台')] = en;
  }
  return out;
}

/** True when a string is fit to show as English: Latin letters and no Han characters. */
export function isEnglish(s) {
  return typeof s === 'string' && /[A-Za-z]/.test(s) && !HAN.test(s);
}
