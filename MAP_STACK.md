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

**Offline is not the blocker.** An earlier draft of this document said it was, and that
was wrong — worth recording because the mistake is an easy one to repeat.

Mapbox supports offline maps in apps as a first-class, documented feature: tile regions,
style packs, `OfflineManager` and `TileStore`. AllTrails and Gaia GPS ship exactly the
download-before-you-go flow Talan has, on Mapbox. What their terms actually forbid is
**redistribution** — "the data may not be preloaded, bundled or otherwise redistributed" —
plus a cap of 750 unique tile packs per app instance. Neither of those touches what this
app does. Conflating "you may not bundle tiles in your APK" with "you may not download
tiles" was my error.

What is actually true, and narrower: with OpenFreeMap the tiles are ours to **pre-bundle
or self-host** if we ever need to. Under Mapbox they never are — every device must fetch
its own copy from Mapbox, forever. That is a real difference, but it is a difference in
future options, not in whether the current feature works.

So the offline argument, restated honestly: it costs us optionality, not capability.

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

> **UPDATE — trigger 1 fired.** Talan is now intended to ship worldwide, like AllTrails
> and Gaia. That was the stated condition for reversing this, so the recommendation below
> is superseded: see "Going worldwide" at the end of this document. The reasoning above is
> kept because it is still correct *for a Taiwan-only app*, and because the conditions it
> names are what made the reversal a decision rather than a mood.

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

---

# If we did pay: Mapbox vs MapTiler vs Stadia

Their billing units are not comparable — Mapbox charges per **person**, MapTiler per
**map session**, Stadia per **tile**. So the only honest way to rank them is to model this
app's actual usage.

Assumptions, stated so they can be argued with: 12 map openings per user per month,
~40 tiles per view (a phone screen is ~2.5 x 4.5 tiles, plus panning), and one offline
pack per user per month at **192 tiles** — that last figure is measured, from
`estimateRegion()` over a 特富野古道-sized box at z10–15.

| Users | Sessions/mo | Tiles/mo | Mapbox | MapTiler | Stadia |
| --- | --- | --- | --- | --- | --- |
| 200 | 2,400 | 134k | free | free\* | free\* |
| 1,000 | 12,000 | 672k | free | $30 | $20 |
| 5,000 | 60,000 | 3.4M | free | $30 + overage | $80 |
| 25,000 | 300,000 | 16.8M | **free** | Custom contract | **$250** |

\* free tier, but **commercial use is prohibited** on both MapTiler and Stadia. Mapbox's
free tier has no such restriction — though it does require a credit card on file, with no
card-free sandbox.

**On price, Mapbox wins, and it is not close.** The reason is structural rather than
promotional: MAU billing charges per person, and a hiking app is heavy usage *per person*
— long panning sessions, repeated trip planning, bulk offline downloads. All of that is
free under Mapbox and metered by the other two. Twenty minutes of panning costs Mapbox
nothing and costs Stadia real credits.

That is worth saying plainly because it corrects the earlier framing in this document:
cost is a genuine argument *for* Mapbox, not against it.

## Where each one actually wins

- **Mapbox — best free tier for a mobile app, by an order of magnitude.** Also the only
  one of the three whose free tier permits commercial use. What the competitors all use.
- **Stadia — best value once paying**, if routing and geocoding are also wanted: one
  credit pool covers everything and the ladder is the cheapest at every rung.
- **MapTiler — the only one that sells a self-hostable tile server.** That is the one
  product among the three that could serve offline packs without a terms problem, because
  the tiles would be ours to serve.

## Reliability

None of the three offers an SLA on the tiers this project would use — MapTiler's 99.9% is
Custom-plan only. Stadia reports >99.9% and is a small, focused shop; Mapbox has 159
incidents tracked since April 2020, though mostly against Search and Traffic rather than
base tiles.

The more useful reliability question is not uptime but **terms risk**. On 8 December 2020
Mapbox shipped GL JS v2 under a proprietary licence requiring a commercial agreement; v1.13
and earlier stay BSD-3-Clause forever, so nothing was taken back, but the free line ended
there. The same happened to the native SDKs. The community forked the last open versions,
and that fork is MapLibre — the renderer this app runs on. Switching to Mapbox would mean
adopting the thing people forked away from.

**The mirror image is worth stating, because this project has felt it.** MapLibre's risk is
not licensing, it is resourcing. AWS, Meta and Microsoft sponsor it and it has a governing
board, but the organisation says plainly that funding does not cover full-time maintainers
for both GL JS and Native. Native is the under-served half, and the bill has come due here
more than once: hillshade paint properties that silently do not cross the native bridge,
3D terrain still unshipped after five years, `useFrozenId` crashing the app on a prop change
that any reconciler would make.

So both are bets, of different kinds: commercial terms risk on one side, under-resourced
open source on the other. Neither is the safe option; they just fail differently.

## Conclusion

If this app had to buy tiles, it should buy Mapbox. It does not have to. The thing all
three sell is a global vector basemap, and the reasons that is not what Talan needs are in
the first half of this document: OpenFreeMap supplies it free with no card, no cap and no
commercial restriction, NLSC beats all three over Taiwan, and switching solves no problem
this app currently has while costing a week and a vendor dependency.

Best free tier ≠ best fit. The ranking above is the answer to "which of these three", not
to "should we".


---

# Going worldwide: switch to Mapbox

The Taiwan-only recommendation rested on one load-bearing fact — NLSC is better than
anything sold, over the only ground the app covered. Ship worldwide and that fact stops
covering the product. Today, outside Taiwan, Talan renders `liberty`: a **street map**,
with no relief and no contours anywhere. That is not a hiking app.

## The thing that makes this easy: NLSC does not have to go

`@rnmapbox/maps` has `RasterSource` with `tileUrlTemplates`, `tileSize`, `minZoomLevel`,
`maxZoomLevel`, and `RasterLayer` with `belowLayerID` / `aboveLayerID`. That is the same
vocabulary `ReliefLayer.tsx` already speaks. So the shape becomes:

- **Mapbox Outdoors** as the global basemap — contours and hillshade everywhere on Earth.
- **NLSC relief, contours and orthophoto still layered over it inside Taiwan**, where they
  beat anything Mapbox has.

Taiwan stays best-in-class and the rest of the world stops looking like a road atlas. It
was never NLSC *or* Mapbox.

## And the migration is a port, not a rewrite

Both libraries descend from Mapbox GL Native, which is why the vocabulary lines up almost
term for term:

| Ours today | `@rnmapbox/maps` |
| --- | --- |
| `Camera` + `trackUserLocation` | `Camera` + `followUserLocation` / `followUserMode` |
| `cameraRef.flyTo({center, zoom})` | `camera.flyTo(center, duration)` / `zoomTo` |
| `RasterSource tiles={[...]}` | `RasterSource tileUrlTemplates={[...]}` |
| `Layer beforeId=` | `RasterLayer belowLayerID=` |
| `OfflineManager.createPack` | `offlineManager.createPack` |

12 files, 7 components, 17 offline call sites. **This cost is at its lifetime minimum right
now** and rises with every screen added.

## What is actually hard about going worldwide (and it is not the basemap)

Talan's trails are 202 routes from Taiwan's Forestry Agency open data. There is no
equivalent global feed. AllTrails' moat is not its renderer — it is a curated trail
database and a decade of user-contributed conditions, photos and reviews. OSM has
worldwide paths and is the realistic starting point, but "every path in OSM" is a very
different product from "202 vetted trails with permits, difficulty and facilities".

The basemap switch is a week. The trail data question is the actual product.

## Sequence — done

1. ~~Airplane-mode test on the MapLibre pack~~ — passed before migrating, so a later
   offline break would be attributable.
2. ~~Switch the engine and basemap, keeping NLSC layered over Taiwan.~~
3. ~~Re-run the airplane-mode test as the acceptance gate.~~ — passed on the Mapbox packs.

Also shipped on top of it: 3D terrain with zoom-ramped exaggeration, directions to the
trailhead handed to the platform maps app, a real map on the trail picker with the 202
trails clustered, and worldwide place search.

**Confirmed working end to end**: a place search for "Yushan" in Jiangxi flies the camera
there and renders Mapbox's own hillshade and contours, with the NLSC rasters correctly
absent. That is the case the whole migration existed for — before it, everywhere outside
Taiwan was a street map.

## Accept going in

25,000 MAU free then $4/1,000; a credit card on file with pay-as-you-go billing; 750 tile
packs per install; tiles that can never be pre-bundled or self-hosted; and the terms risk
recorded above — which is a real bet, just a different one from the under-resourcing bet
the current stack already charges us for.
