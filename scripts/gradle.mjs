/**
 * Run a Gradle task in android/, on whatever OS the developer is using.
 *
 * `cd android && ./gradlew …` in a package.json script does not work: npm runs scripts
 * through cmd.exe on Windows, where `./gradlew` is not a command. It fails with
 * "'.' is not recognized" — and npm still reports exit code 0, so a build that never
 * ran looks like a build that succeeded. That is worse than the failure itself.
 *
 * Hard-coding gradlew.bat instead just moves the breakage onto whoever is not on Windows.
 *
 * Usage:  node ./scripts/gradle.mjs assembleRelease -PreactNativeArchitectures=arm64-v8a
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const android = join(root, 'android');

if (!existsSync(android)) {
  console.error('No android/ directory. Run `npx expo prebuild --platform android` first.');
  process.exit(1);
}

// Absolute, because a relative path is a quoting minefield here: under a shell a bare
// `gradlew.bat` resolves against PATH rather than cwd, and a leading `.\` has to survive
// both JS string escaping and cmd. An absolute path sidesteps all of it.
const wrapper = join(android, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew');
const args = process.argv.slice(2);

if (args.length === 0) {
  console.error('Usage: node ./scripts/gradle.mjs <task> [gradle args…]');
  process.exit(1);
}

// `shell: true` on Windows is required, not cosmetic: Node refuses to spawn a .bat or
// .cmd without a shell (the CVE-2024-27980 fix), and the refusal arrives as res.error
// rather than as a non-zero status — which is silent unless you look for it.
const win = process.platform === 'win32';
// Quoted, because this repo lives under "…\Claude Code\…" and a shell splits an
// unquoted path on the space — which surfaces as the baffling
// "'E:\Claude\Claude' is not recognized".
const cmd = win ? `"${wrapper}"` : wrapper;
const res = spawnSync(cmd, args, { cwd: android, stdio: 'inherit', shell: win });

if (res.error) {
  console.error(`Could not run ${wrapper}: ${res.error.message}`);
  process.exit(1);
}

// Propagate the real outcome. A signal death reports as failure rather than as 0.
process.exit(res.status ?? 1);
