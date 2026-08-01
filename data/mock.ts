/**
 * Mock data ported verbatim from the HTML prototype's JS arrays.
 * No backend in this pass — screens read from here. Swap for Supabase later.
 */

export type Difficulty = 'Easy' | 'Moderate' | 'Hard';

export interface Post {
  name: string;
  initials: string;
  meta: string;
  title: string;
  loc: string;
  dist: string;
  date: string;
  difficulty: Difficulty;
  grad: [string, string];
  avatar: string;
  likes: string;
  comments: string;
}

export interface Trail {
  name: string;
  loc: string;
  rating: string;
  revs: string;
  diff: Difficulty;
  len: string;
  time: string;
  grad: [string, string];
}

export interface Partner {
  id: string;
  name: string;
  uname: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced';
  initials: string;
  color: string;
}

export interface DownloadItem {
  id: string;
  label: string;
  sub: string;
  sizeMB: number;
  enabled: boolean;
  icon: 'map' | 'leaf' | 'cloud';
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

export const POSTS: Post[] = [
  { name: 'Chen Wei', initials: 'CW', meta: '2h ago · Yangmingshan', title: 'Qixing Main Peak sunrise push', loc: 'Yangmingshan NP, New Taipei', dist: '8.4 km', date: 'Jun 28', difficulty: 'Moderate', likes: '128', comments: '24', grad: ['#24413A', '#0E1A16'], avatar: '#3FA35A' },
  { name: 'Mei-Ling', initials: 'ML', meta: '5h ago · Pingxi', title: 'Golden Grass season at Caoling', loc: 'Caoling Trail, New Taipei', dist: '6.1 km', date: 'Jun 24', difficulty: 'Easy', likes: '96', comments: '12', grad: ['#4A3B1E', '#171208'], avatar: '#E0A64B' },
  { name: 'Aboud R.', initials: 'AR', meta: '1d ago · Ruifang', title: 'Sandiaoling waterfall river-trace 溯溪', loc: 'Sandiaoling, Ruifang', dist: '4.7 km', date: 'Jun 19', difficulty: 'Hard', likes: '204', comments: '41', grad: ['#20323F', '#0A1116'], avatar: '#2FA0C4' },
  { name: 'Yuki T.', initials: 'YT', meta: '2d ago · Nantou', title: 'Hehuan North Peak stargazing camp', loc: 'Hehuanshan, Nantou', dist: '5.2 km', date: 'Jun 15', difficulty: 'Moderate', likes: '312', comments: '58', grad: ['#2A2340', '#0D0B16'], avatar: '#8B6FE0' },
  { name: 'Dawa', initials: 'DA', meta: '3d ago · Jinguashi', title: 'Teapot Mountain ridge loop', loc: 'Jinguashi, New Taipei', dist: '3.3 km', date: 'Jun 11', difficulty: 'Easy', likes: '77', comments: '9', grad: ['#243C2C', '#0C1510'], avatar: '#4FB477' },
];

export const TRAILS: Trail[] = [
  { name: '皇帝殿步道', loc: 'New Taipei City', rating: '4.6', revs: '312', diff: 'Hard', len: '5.2 km', time: '3h 10m', grad: ['#20323F', '#0A1116'] },
  { name: '硬漢嶺步道', loc: 'New Taipei City', rating: '4.4', revs: '188', diff: 'Moderate', len: '4.7 km', time: '2h 30m', grad: ['#24413A', '#0E1A16'] },
  { name: '錐麓古道', loc: 'Hualien', rating: '4.8', revs: '526', diff: 'Hard', len: '10.3 km', time: '6h', grad: ['#2A2340', '#0D0B16'] },
  { name: '抹茶山 (聖母登山步道)', loc: 'Yilan', rating: '4.7', revs: '441', diff: 'Moderate', len: '8.9 km', time: '5h', grad: ['#243C2C', '#0C1510'] },
  { name: '加羅湖步道', loc: 'Yilan', rating: '4.5', revs: '203', diff: 'Hard', len: '14 km', time: '2 days', grad: ['#4A3B1E', '#171208'] },
];

export const RECENT: Trail[] = [
  { name: '象山親山步道', loc: 'Xinyi, Taipei City', rating: '4.5', revs: '980', diff: 'Easy', len: '2.2 km', time: '1h', grad: ['#243C2C', '#0C1510'] },
  { name: '銀河洞越嶺步道', loc: 'Xindian, New Taipei', rating: '4.6', revs: '214', diff: 'Moderate', len: '5.5 km', time: '2h 40m', grad: ['#20323F', '#0A1116'] },
];

export const SAVED: Trail[] = [
  { name: '錐麓古道', loc: 'Hualien', rating: '4.8', revs: '526', diff: 'Hard', len: '10.3 km', time: '6h', grad: ['#2A2340', '#0D0B16'] },
  { name: '抹茶山 (聖母登山步道)', loc: 'Yilan', rating: '4.7', revs: '441', diff: 'Moderate', len: '8.9 km', time: '5h', grad: ['#243C2C', '#0C1510'] },
  { name: '福巴越嶺古道', loc: 'Wulai, New Taipei', rating: '4.4', revs: '167', diff: 'Hard', len: '17 km', time: '2 days', grad: ['#4A3B1E', '#171208'] },
];

export const PARTNERS: Partner[] = [
  { id: 'wei', name: 'Wei Chen', uname: 'weichen', level: 'Advanced', initials: 'WC', color: '#3FA35A' },
  { id: 'mei', name: 'Mei-Ling', uname: 'meiling', level: 'Intermediate', initials: 'ML', color: '#E0A64B' },
  { id: 'dawa', name: 'Dawa', uname: 'dawa_h', level: 'Advanced', initials: 'DA', color: '#2FA0C4' },
  { id: 'yuki', name: 'Yuki', uname: 'yuki_t', level: 'Beginner', initials: 'YT', color: '#8B6FE0' },
];

export const DOWNLOAD_ITEMS: DownloadItem[] = [
  { id: 'map', label: 'Offline map tiles', sub: 'Topo + your route — works with no signal', sizeMB: 48, enabled: true, icon: 'map' },
  { id: 'nature', label: 'Nature knowledge pack', sub: 'Taiwan flora — identify offline (v3)', sizeMB: 24, enabled: true, icon: 'leaf' },
  { id: 'weather', label: 'Weather snapshot', sub: 'Pre-trip forecast + CWA mountain warnings', sizeMB: 3, enabled: true, icon: 'cloud' },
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
