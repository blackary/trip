# Blackwood road trip journal

This static site runs on GitHub Pages. To preview it, run `python -m http.server` in the repository and open `http://localhost:8000/`. There is no build step.



## Configuring the basemap

The site uses OpenStreetMap tiles by default. To enable CARTO, use a [CARTO Basemaps browser key](https://carto.com/basemaps/apikey/). In the [CARTO dashboard](https://dashboard.basemaps.carto.com/), restrict the key's allowed Referer host to `blackary.com`. Add any other hostname that actually serves the site if needed. Set `cartoBasemapKey` in `map-config.js` on the GitHub Pages publishing branch.

The key is visible in the JavaScript and tile requests, so use a browser key with a hostname restriction. The map falls back to OpenStreetMap if a CARTO tile request fails.

## Updating the itinerary

- `trip.yml` is a GeoJSON FeatureCollection written in YAML. The optional `loops` section gives each numbered loop a display name, summary and optional `dates` label. Set `connect: false` for a group of separate outings to hide the lines between those stops. Use `routeThrough` to end a route line at a specific stop number while keeping subsequent pins visible. Use `estimatedAfter` to draw the leg after that stop with a dashed line.
- Set `miles` to the actual trip-wide mileage. For a stop that appears in two sections, give both records the same `visitId` so the All trips view and state lists count it once.
- Set `unvisitedStates` to the full state names omitted from the confirmed trip-wide visits. Without this field, visits come from confirmed stops in the itinerary.
- Keep features in travel order within each loop. Each stop needs a `name`, a positive integer `loop`, and a `geometry` beside `properties`. A point stores coordinates as longitude, then latitude. Use `geometry: null` when the export gives no reliable location. The stop will still appear in the itinerary. Mark a guessed coordinate with `estimatedLocation: true` and give the reason in `note`. Its pin appears without changing the route line.
- Set `future: true` to leave a stop off the driving line while retaining its pin and itinerary entry.
- Use the optional `state` field with a full state name if a coordinate near a boundary is classified incorrectly. An optional ISO `date` appears with the stop name. Optional `note` and `locality` fields add context and are searchable. For town-level pins, set `approximate: true` and `locality` to the town name.
- Route lines connect successive mapped stops on the driving itinerary. Mark a side trip with `offRoute: true` to show its pin without connecting the route through it.
- The map shows the selected loop's stops. State colors and visit progress reflect the full trip. Washington, D.C., and Puerto Rico can have map stops without affecting the 50-state tally.

Location data includes coordinates adapted from the [GeoNames US gazetteer](https://www.geonames.org/export/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and park coordinates from the [National Park Service](https://www.nps.gov/subjects/digital/nps-data-api.htm).

## Adding photos

Place photos approved for publication under `assets/`. Add a `heroPhoto` at the top level of `trip.yml` or a `photos` list under a section. Each photo has a relative `src`, descriptive `alt` text, and optional `caption`, `credit`, and `source` fields. For third-party photos, link the credited source and verify its reuse terms.

## Files

- `index.html` and `styles.css` define the layout. Refresh the local script and stylesheet URLs in `index.html` with the first 12 characters of each file’s SHA-256 when those files change.
- `trip.js` loads the journal and connects the Leaflet map, itinerary, and tracker.
- `states.js` assigns coordinates to jurisdictions using `us-states.json`.

- `state-map.json` contains the 50 state outlines projected from `us-states.json` with D3’s Albers USA projection. The state grid works independently of this file.
