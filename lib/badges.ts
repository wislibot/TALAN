/**
 * Safe-return badges — the single place that decides what someone's record says.
 *
 * The trip-complete screen and the profile tab both display this record, and the defect
 * this module exists to prevent is the two of them disagreeing: one screen announcing
 * 縱走者 while the other still counts toward it. The arithmetic is four lines; having
 * exactly one copy of it is the entire point.
 *
 * Pure by design — no React, no strings lookup, no storage, nothing that could put a
 * badge calculation on a critical path. A badge carries an id; its name is UI copy like
 * any other (`strings.badges[id]`), so a visitor reading English sees English.
 *
 * Nothing here ever phrases a badge as something to protect. The streak counts returns,
 * and a person deciding to turn back must never be deciding against a number.
 */

/** A badge's key into `strings.badges` — 初登, 常客, 山友, 縱走者 in Chinese. */
export type BadgeId = 'firstClimb' | 'regular' | 'mountainFriend' | 'traverser';

/** One rung of the ladder: earned on the `at`-th safe return. */
export interface Badge {
  at: number;
  id: BadgeId;
}

/**
 * Safe-return counts that earn a badge.
 *
 * Must stay sorted ascending. `badgeProgress` reads the ladder with a first-match scan
 * forward and a first-match scan backward, so an out-of-order entry would not be a
 * cosmetic bug — it would silently hand out the wrong badge.
 */
export const BADGES: Badge[] = [
  { at: 1, id: 'firstClimb' },
  { at: 5, id: 'regular' },
  { at: 10, id: 'mountainFriend' },
  { at: 25, id: 'traverser' },
];

/** Where a given count of safe returns sits on the ladder. */
export interface BadgeProgress {
  safeReturns: number;
  /** The rung being climbed toward, or `undefined` once every badge is earned. */
  next: Badge | undefined;
  /** The rung this count lands exactly on — the badge to announce, if any. */
  earned: Badge | undefined;
  /** The rung already behind, or 0 before the first one — the progress bar's origin. */
  prevAt: number;
  /** Safe returns still needed to reach `next`; 0 when there is no next. */
  toNext: number;
  /** 0–1, ready to be used directly as a bar width. */
  progress: number;
}

/**
 * Read the ladder for a count of safe returns. Pure, cheap, safe to call in a render.
 *
 * Two counts sit outside the happy path and both are handled here rather than at each
 * call site — that duplication is what this module deletes.
 */
export function badgeProgress(safeReturns: number): BadgeProgress {
  const next = BADGES.find((b) => b.at > safeReturns);
  const earned = BADGES.find((b) => b.at === safeReturns);
  // At 0 safe returns nothing satisfies `b.at <= 0`, so `prevAt` falls back to 0: a
  // brand-new user gets an empty bar filling toward 初登, not a missing one.
  const prevAt = [...BADGES].reverse().find((b) => b.at <= safeReturns)?.at ?? 0;
  // Past the final badge `next` is undefined and both lines below must short-circuit on
  // it. Computing `(safeReturns - prevAt) / (next.at - prevAt)` unguarded would read
  // `.at` off undefined and throw mid-render; the ladder is simply finished, so the bar
  // is full and there is nothing left to count down to.
  const toNext = next ? next.at - safeReturns : 0;
  const progress = next ? (safeReturns - prevAt) / (next.at - prevAt) : 1;

  return { safeReturns, next, earned, prevAt, toNext, progress };
}
