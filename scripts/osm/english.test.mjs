/**
 * English name generator: the rules that decide how a name reads, pinned with real names.
 * Run with `npm run trails:test`.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { createEnglishNamer, isEnglish, numeralValue, placeTerms } from './english.mjs';

const dict = JSON.parse(readFileSync(new URL('../osm-english.json', import.meta.url), 'utf8'));
const places = placeTerms(
  [
    { name: '淡水區', nameEn: 'Tamsui District' },
    { name: '基隆市', nameEn: 'Keelung' },
    { name: '臺北市', nameEn: 'Taipei' },
    { name: '石碇區', nameEn: 'Shiding District' },
    { name: '鹽埕區', nameEn: 'Iamtiaⁿ' },
    { name: '民雄鄉', nameEn: 'Minxueng Township' },
  ],
  dict.readings,
  dict.placeIgnore,
);
const en = createEnglishNamer(dict, places);

test('generic words are translated, proper names romanised', () => {
  assert.equal(en('挑硫古道'), 'Tiaoliu Historic Trail');
  assert.equal(en('大霸尖山登山步道'), 'Dabajian Mountain Hiking Trail');
  assert.equal(en('八通關古道'), 'Batongguan Historic Trail');
  assert.equal(en('砂卡礑林道'), 'Shakadang Forest Road');
});

test('a one-syllable mountain keeps 山 in the word; longer ones translate it', () => {
  assert.equal(en('雪山主峰翠池步道'), 'Xueshan Main Peak Cuichi Trail');
  assert.equal(en('七星山北峰'), 'Qixing Mountain North Peak');
  assert.equal(en('合歡東峰步道'), 'Hehuan East Peak Trail');
});

test('山 inside a name is not a mountain', () => {
  assert.equal(en('猴山坑古道'), 'Houshankeng Historic Trail');
  assert.equal(en('大湖尖山步道'), 'Dahujian Mountain Trail');
  assert.equal(en('大尖山天秀宮公廁'), 'Dajian Mountain Tianxiu Temple Public Toilet');
});

test('a temple mid-name is still a temple', () => {
  assert.match(en('指南宮竹柏參道'), /^Zhinan Temple /);
  assert.equal(en('鎮南宮後山步道'), 'Zhennan Temple Houshan Trail');
  assert.equal(en('壽山步道龍泉寺線'), 'Shoushan Trail Longquan Temple Route');
  // One character before it is not enough to call it a name.
  assert.doesNotMatch(en('宮前步道'), /Temple/);
});

test('official place spellings replace pinyin, bad ones are ignored', () => {
  assert.equal(en('淡水紅樹林自然步道'), 'Tamsui Mangrove Nature Trail');
  assert.equal(en('基隆山雷霆岩路線'), 'Keelung Mountain Leitingyan Route');
  assert.equal(places['鹽埕'], undefined);
  assert.equal(places['民雄'], undefined);
  // Only kept where they differ from plain pinyin.
  assert.equal(places['石碇'], undefined);
});

test('curated terms win', () => {
  assert.equal(en('象山親山步道'), 'Elephant Mountain Hillside Trail');
  assert.equal(en('台北大縱走#6'), 'Taipei Grand Trail #6');
});

test('numbers, sections and ordinals', () => {
  assert.equal(en('大坑5號步道'), 'Dakeng No. 5 Trail');
  assert.equal(en('華山4-1號步道'), 'Huashan No. 4-1 Trail');
  assert.equal(en('第二停車場'), 'Parking 2');
  assert.equal(en('2號公廁'), 'Public Toilet 2');
  assert.equal(en('指南宮第二停車場'), 'Zhinan Temple No. 2 Parking');
  assert.match(en('台北大縱走南區茶香大縱走(第六段+第七段)'), /\(Section 6 \+ Section 7\)$/);
  assert.equal(en('104線林道'), 'Forest Road 104');
  assert.equal(en('台7線'), 'Provincial Highway 7');
  assert.equal(numeralValue('十二'), 12);
  assert.equal(numeralValue('二十'), 20);
});

test('polyphones read in context and Taiwan readings apply', () => {
  assert.equal(en('停車場'), 'Parking');
  assert.equal(en('風車'), 'Fengche');
  assert.equal(en('乾坑古道'), 'Gankeng Historic Trail');
  assert.equal(en('猴洞圳古道'), 'Houdongzun Historic Trail');
  assert.equal(en('東阿玉路線'), "Dong'ayu Route");
});

test('punctuation and Latin text survive', () => {
  assert.equal(en('知本越嶺古道'), 'Zhiben Cross-Ridge Historic Trail');
  assert.equal(en('3號(杜鵑)步道'), 'No. 3 (Azalea) Trail');
  assert.equal(en('新山、馬崙山、斯可巴步道群'), 'Xinshan, Malun Mountain, Sikeba Trails');
  assert.equal(en('Creek Trail 1'), 'Creek Trail 1');
  assert.equal(en('阿玉山山徑'), 'Ayu Mountain Path');
});

test('every output is displayable English', () => {
  for (const n of ['茂興懷舊步道', '鐵道迷拍火車頭龜山島', '托馬斯警手碑 至 土葛駐在所 捷徑', '溯溪']) {
    assert.ok(isEnglish(en(n)), `${n} → ${en(n)}`);
  }
});

test('describe says whether anything was translated', () => {
  assert.deepEqual(en.describe('向陽山屋'), { text: 'Xiangyang Cabin', translated: true });
  assert.equal(en.describe('寬稜可紮營').translated, false);
  // A one-syllable mountain is romanised whole, so nothing was translated.
  assert.equal(en.describe('雪山').translated, false);
});
