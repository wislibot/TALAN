/**
 * Mock data ported verbatim from the HTML prototype's JS arrays.
 * No backend in this pass — screens read from here. Swap for Supabase later.
 */

export type Difficulty = 'Easy' | 'Moderate' | 'Hard';

/** 登山 day hike · 縱走 multi-day traverse · 溯溪 river tracing */
export type TrailKind = 'hike' | 'traverse' | 'river';

/**
 * Taiwan access permits. 入園證 is a national-park entry permit; 入山證 is the police
 * mountain-entry permit for restricted areas. Both must be applied for in advance,
 * which is exactly the kind of thing you want to see *before* tapping into a trail.
 */
export type PermitKind = 'none' | 'park' | 'mountain';

export interface Trail {
  /**
   * Catalogue id for a real trail — an inherited Forestry Agency TrailID or an
   * osm_r…/osm_w… id (data/trail-id-registry.json); absent for mock rows.
   */
  trailId?: string;
  /**
   * Catalogue name (Traditional Chinese for real trails). Screens show a trail through
   * `useLocalizeTrail`, which swaps in the English fields below in English.
   */
  name: string;
  /** English name; real trails always carry one, mock rows none. */
  nameEn?: string;
  loc: string;
  /** English place, "Datong Township, Yilan County". */
  locEn?: string;
  rating: string;
  revs: string;
  diff: Difficulty;
  /**
   * `diff` was computed from length and high point rather than read from a source.
   * Screens that show it must say so — see `estimateDifficulty` in data/trails.ts.
   */
  diffEstimated?: boolean;
  len: string;
  time: string;
  grad: [string, string];
  kind?: TrailKind;
  permit?: PermitKind;
  /** peak elevation in metres */
  peakM?: number;
  /** total ascent in metres */
  gainM?: number;
  /** offline pack size in MB; omitted when no pack has been built for this trail */
  packMB?: number;
  /** normalised elevation profile (0..1), sampled start -> end, for the sparkline */
  profile?: number[];
  /** The feed's own description. */
  description?: string;
  /** Its English, where the build has one. */
  descriptionEn?: string;
}

export interface Partner {
  id: string;
  name: string;
  uname: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced';
  initials: string;
  color: string;
}

export interface Place {
  name: string;
  sub: string;
}

export interface LearnTopic {
  t: string;
  cn: string;
  s: string;
  icon: 'cloud' | 'waves' | 'compass' | 'firstAid' | 'leaf';
}

// Elevation/permit values below are plausible placeholders for the prototype, not
// surveyed data. Replace them with the real figures when a backend lands.
export const TRAILS: Trail[] = [
  { name: '皇帝殿步道', loc: 'New Taipei City', rating: '4.6', revs: '312', diff: 'Hard', len: '5.2 km', time: '3h 10m', grad: ['#20323F', '#0A1116'],
    kind: 'hike', permit: 'none', peakM: 593, gainM: 520, packMB: 18, profile: [0.05, 0.3, 0.22, 0.62, 0.55, 0.95, 0.7, 0.3] },
  { name: '硬漢嶺步道', loc: 'New Taipei City', rating: '4.4', revs: '188', diff: 'Moderate', len: '4.7 km', time: '2h 30m', grad: ['#24413A', '#0E1A16'],
    kind: 'hike', permit: 'none', peakM: 616, gainM: 570, packMB: 16, profile: [0.02, 0.18, 0.4, 0.55, 0.72, 0.9, 1, 0.85] },
  { name: '錐麓古道', loc: 'Hualien', rating: '4.8', revs: '526', diff: 'Hard', len: '10.3 km', time: '6h', grad: ['#2A2340', '#0D0B16'],
    kind: 'hike', permit: 'park', peakM: 1120, gainM: 780, packMB: 34, profile: [0.15, 0.5, 0.78, 0.82, 0.8, 0.85, 0.6, 0.2] },
  { name: '抹茶山 (聖母登山步道)', loc: 'Yilan', rating: '4.7', revs: '441', diff: 'Moderate', len: '8.9 km', time: '5h', grad: ['#243C2C', '#0C1510'],
    kind: 'hike', permit: 'none', peakM: 1120, gainM: 900, packMB: 22, profile: [0.03, 0.2, 0.38, 0.5, 0.68, 0.84, 1, 0.9] },
  { name: '加羅湖步道', loc: 'Yilan', rating: '4.5', revs: '203', diff: 'Hard', len: '14 km', time: '2 days', grad: ['#4A3B1E', '#171208'],
    kind: 'traverse', permit: 'mountain', peakM: 2280, gainM: 1150, profile: [0.1, 0.35, 0.6, 0.55, 0.78, 0.92, 0.88, 0.7] },
];

export const RECENT: Trail[] = [
  { name: '象山親山步道', loc: 'Xinyi, Taipei City', rating: '4.5', revs: '980', diff: 'Easy', len: '2.2 km', time: '1h', grad: ['#243C2C', '#0C1510'],
    kind: 'hike', permit: 'none', peakM: 183, gainM: 160, packMB: 8, profile: [0.05, 0.25, 0.5, 0.7, 0.9, 1, 0.75, 0.4] },
  { name: '銀河洞越嶺步道', loc: 'Xindian, New Taipei', rating: '4.6', revs: '214', diff: 'Moderate', len: '5.5 km', time: '2h 40m', grad: ['#20323F', '#0A1116'],
    kind: 'hike', permit: 'none', peakM: 420, gainM: 380, packMB: 14, profile: [0.08, 0.42, 0.35, 0.66, 0.9, 0.72, 0.5, 0.2] },
];

export const SAVED: Trail[] = [
  { name: '錐麓古道', loc: 'Hualien', rating: '4.8', revs: '526', diff: 'Hard', len: '10.3 km', time: '6h', grad: ['#2A2340', '#0D0B16'],
    kind: 'hike', permit: 'park', peakM: 1120, gainM: 780, packMB: 34, profile: [0.15, 0.5, 0.78, 0.82, 0.8, 0.85, 0.6, 0.2] },
  { name: '抹茶山 (聖母登山步道)', loc: 'Yilan', rating: '4.7', revs: '441', diff: 'Moderate', len: '8.9 km', time: '5h', grad: ['#243C2C', '#0C1510'],
    kind: 'hike', permit: 'none', peakM: 1120, gainM: 900, packMB: 22, profile: [0.03, 0.2, 0.38, 0.5, 0.68, 0.84, 1, 0.9] },
  { name: '福巴越嶺古道', loc: 'Wulai, New Taipei', rating: '4.4', revs: '167', diff: 'Hard', len: '17 km', time: '2 days', grad: ['#4A3B1E', '#171208'],
    kind: 'traverse', permit: 'mountain', peakM: 1500, gainM: 1020, profile: [0.12, 0.4, 0.7, 0.62, 0.85, 0.95, 0.7, 0.35] },
];

export const PARTNERS: Partner[] = [
  { id: 'wei', name: 'Wei Chen', uname: 'weichen', level: 'Advanced', initials: 'WC', color: '#3FA35A' },
  { id: 'mei', name: 'Mei-Ling', uname: 'meiling', level: 'Intermediate', initials: 'ML', color: '#E0A64B' },
  { id: 'dawa', name: 'Dawa', uname: 'dawa_h', level: 'Advanced', initials: 'DA', color: '#2FA0C4' },
  { id: 'yuki', name: 'Yuki', uname: 'yuki_t', level: 'Beginner', initials: 'YT', color: '#8B6FE0' },
];

export const PLACES: Place[] = [
  { name: 'Yangmingshan National Park', sub: 'Beitou, Taipei City' },
  { name: 'Qixing Mountain 七星山', sub: 'Yangmingshan' },
  { name: 'Elephant Mountain 象山', sub: 'Xinyi, Taipei City' },
  { name: 'Taroko Gorge 太魯閣', sub: 'Xiulin, Hualien' },
  { name: 'Zhuilu Old Trail 錐麓古道', sub: 'Taroko, Hualien' },
  { name: 'Hehuanshan 合歡山', sub: "Ren'ai, Nantou" },
  { name: 'Jade Mountain (Yushan) 玉山', sub: 'Xinyi, Nantou' },
  { name: 'Teapot Mountain 茶壺山', sub: 'Jinguashi, New Taipei' },
  { name: 'Caoling Historic Trail 草嶺古道', sub: 'Gongliao, New Taipei' },
  { name: 'Sandiaoling Waterfall Trail 三貂嶺', sub: 'Ruifang, New Taipei' },
  { name: 'Jiaming Lake 嘉明湖', sub: 'Haiduan, Taitung' },
  { name: 'Guanyinshan 觀音山', sub: 'Wugu, New Taipei' },
  { name: 'Alishan 阿里山', sub: 'Chiayi County' },
];

export const LEARN_TOPICS: LearnTopic[] = [
  { t: 'Reading mountain weather', cn: '判讀山區天氣', s: 'Spot the signs before the clouds roll in', icon: 'cloud' },
  { t: 'River-tracing safety', cn: '溯溪安全', s: 'Currents, footing, and when to turn back', icon: 'waves' },
  { t: 'Navigating offline', cn: '離線導航', s: 'Your downloaded map + a compass', icon: 'compass' },
  { t: 'Wilderness first aid', cn: '野外急救', s: 'Handle the common trail injuries', icon: 'firstAid' },
  { t: 'Leave No Trace', cn: '無痕山林', s: "Keep Taiwan's trails wild", icon: 'leaf' },
];

export const SORTS = ['Most Relevant', 'Most Popular', 'Closest', 'Seasonal', 'Newly Added'] as const;
