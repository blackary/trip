# Blackwood road trip journal

This static site runs on GitHub Pages. To preview it, run `python -m http.server` in the repository and open `http://localhost:8000/`. There is no build step.



## Configuring the basemap

The site uses OpenStreetMap tiles by default. To enable CARTO, use a [CARTO Basemaps browser key](https://carto.com/basemaps/apikey/). In the [CARTO dashboard](https://dashboard.basemaps.carto.com/), restrict the key's allowed Referer host to `blackary.com`. Add any other hostname that actually serves the site if needed. Set `cartoBasemapKey` in `map-config.js` on the GitHub Pages publishing branch.

The key is visible in the JavaScript and tile requests, so use a browser key with a hostname restriction. The map falls back to OpenStreetMap if a CARTO tile request fails.

## Updating the itinerary

- `trip.yml` is a GeoJSON FeatureCollection written in YAML. The optional `loops` section gives each numbered loop a display name, summary and optional `dates` label. Set `connect: false` for a group of separate outings to hide the lines between those stops. Use `routeThrough` to end a route line at a specific stop number while keeping subsequent pins visible. Use `estimatedAfter` to draw the leg after that stop with a dashed line.
- Set `unvisitedStates` to the full state names omitted from the confirmed trip-wide visits. Without this field, visits come from confirmed stops in the itinerary. Overnight labels always come from the stop records.
- Keep features in travel order within each loop. Each stop needs a `name`, a positive integer `loop`, and a `geometry` beside `properties`. A point stores coordinates as longitude, then latitude. Use `geometry: null` when the export gives no reliable location. The stop will still appear in the itinerary.
- Set `overnight: true` for a recorded overnight stay. Ordinary stops contribute to the map and itinerary. Set `future: true` for a planned or unconfirmed stop to keep a booking or overnight suggestion unconfirmed.
- Use the optional `state` field with a full state name if a coordinate near a boundary is classified incorrectly. Add an optional ISO `date` and `note` for display in the itinerary and map popup. For town-level pins, set `approximate: true` and `locality` to the town name.
- Route lines connect successive mapped stops on the driving itinerary. Mark a side trip with `offRoute: true` to show its pin without connecting the route through it.
- The map shows the selected loop's stops. State colors and visit progress reflect the full trip. Overnight labels include all records through the selected loop. Washington, D.C., and Puerto Rico can have map stops without affecting the 50-state tally.

Location data includes coordinates adapted from the [GeoNames US gazetteer](https://www.geonames.org/export/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and park coordinates from the [National Park Service](https://www.nps.gov/subjects/digital/nps-data-api.htm).

## Files

- `index.html` and `styles.css` define the layout.
- `trip.js` loads the journal and connects the Leaflet map, itinerary, and tracker.
- `states.js` assigns coordinates to jurisdictions using `us-states.json` and rolls individual stop statuses up to states.

- `state-map.json` contains the 50 state outlines projected from `us-states.json` with D3’s Albers USA projection. The state grid works independently of this file.
