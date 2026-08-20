# The map stack, and why it is not Mapbox

This question has come up three times, so it lives here now rather than in chat.

## The stack is four independent layers

Conflating them is what makes "should we switch to Mapbox" feel like one decision. It is
four, and they can be swapped separately.

| Layer | Today | Swappable without touching |
| --- | --- | --- |
| 1. Rendering engine | MapLibre Native, via `@maplibre/maplibre-react-native` | — |
| 2. Vector basemap | OpenFreeMap (OpenMapTiles schema), free, keyless | the engine |
| 3. Style | `liberty` / `dark` — a **street** style | the engine or the tiles |
| 4. Raster overlays | NLSC relief, contours, orthophoto | everything else |

Layer 4 is worth stating plainly: **NLSC survives any vendor decision.** Every renderer in
this comparison draws XYZ raster layers. The relief, the contours and the imagery are not
at stake here.

## What switching the engine would actually cost

`@maplibre/maplibre-react-native` is imported by 12 files, using 7 components
(`Map`, `Camera`, `Layer`, `RasterSource`, `RasterDEMSource`, `UserLocation`,
`ViewAnnotation`) plus 17 call sites against `OfflineManager`. `@rnmapbox/maps` has a
different API for all of it. Call it a solid week, most of it re-testing offline
behaviour that currently works.

## What it would buy

Not nothing, and it is worth being honest about this — **Strava, AllTrails and Gaia GPS
all build on Mapbox**, so "the competitors do it" is a real argument, not a strawman.

- **3D terrain.** MapLibre Native still does not have it. It was "work in progress" in the
  December 2025 newsletter and is still an open roadmap item. This is the one capability
  that is genuinely unavailable at any effort on the current stack.
- **A global outdoor style** with contours everywhere, professionally designed. Ours has
  contours in Taiwan only, because they come from NLSC.
- **One vendor** for maps, search and directions, well documented.
- **25,000 MAU free**, then metered. A student project will not reach that soon.

## Why we are staying anyway

**The free quota is not the binding constraint. Offline is.**

`offlineManager.ts:107` hands `createPack` the style URL and MapLibre downloads every tile
that style references. That is the app's core promise — a map that works in a valley with
no signal — and it is the thing every commercial vendor's terms are written to prevent.
Mapbox caps offline at **750 tile packs**, requires tiles come from their servers, and
forbids redistributing what you downloaded. The same objection applies to MapTiler and
Stadia: their tiles are not ours to bulk-download into a pack.

OpenFreeMap is in this stack precisely because it does not fight that.

**Mapbox's data is not better here.** Their advantage is global consistency. Ours is a
national mapping agency's own survey of one island: 0.55 m/px orthophoto, LiDAR-derived
relief, and contours nobody else publishes. Over Taiwanese mountains that is the better
dataset, and it is free and keyless.

**The looks complaints were never the renderer.** Every one of them — flat green field,
harsh hillshade, brown mush at hiking zoom, mosaic seams — turned out to be a style or a
source-data problem. MapLibre draws whatever it is given. Mapbox would have drawn the same
flat green field from the same street style.

**Operational risk.** A token in the binary, a metered account on somebody's personal card,
and a quota that can run out mid-demo, on a group project with no budget.

## What would change the answer

Revisit if any of these become true:

1. **The app leaves Taiwan.** NLSC stops at the coastline and the argument above collapses
   with it. A global outdoor style then becomes worth paying for.
2. **3D terrain becomes a product requirement** rather than a nice-to-have, and MapLibre
   Native still has not shipped it.
3. **OpenFreeMap becomes unreliable.** It is one person's project. The mitigation is
   already cheap — it serves the OpenMapTiles schema, so MapTiler and Stadia are
   drop-in replacements for the *online* path (a `MAP_STYLE_URL` change), and only the
   offline packs would need rethinking.

Note what is NOT on that list: cost. Mapbox's free tier is genuinely generous. It is just
not what this decision turns on.
