/**
 * Metro config.
 *
 * The only thing here is a watcher exclusion, and it exists because of a crash
 * rather than a preference.
 *
 * Native builds (`expo run:android`, `gradlew assembleRelease`) create and delete
 * CMake scratch directories inside `node_modules/<pkg>/android/.cxx/` at speed. If
 * Metro is watching while that happens, its file watcher tries to attach to a
 * directory that has already been removed and the whole dev server dies:
 *
 *   Error: ENOENT: no such file or directory, watch
 *   '…/react-native-reanimated/android/.cxx/RelWithDebInfo/…/cmTC_da9bf.dir'
 *
 * That is an unhandled throw, not a warning — Metro exits and the app on the
 * device is left pointing at nothing. Since no file under these paths is ever part
 * of a JS bundle, excluding them costs nothing and removes the collision.
 */
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

config.resolver.blockList = [
  ...(Array.isArray(config.resolver.blockList)
    ? config.resolver.blockList
    : config.resolver.blockList
      ? [config.resolver.blockList]
      : []),
  // Gradle/CMake scratch inside any package's android/ or ios/ directory.
  /node_modules[\\/].*[\\/]android[\\/]\.cxx[\\/].*/,
  /node_modules[\\/].*[\\/]android[\\/]build[\\/].*/,
  /node_modules[\\/].*[\\/]ios[\\/]build[\\/].*/,
  // The app's own generated native projects, for the same reason.
  /^.*[\\/]android[\\/]\.cxx[\\/].*/,
  /^.*[\\/]android[\\/](app[\\/])?build[\\/].*/,
];

module.exports = config;
