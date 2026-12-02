# Blackwood road trip journal

This static site runs on GitHub Pages. To preview it, run `python -m http.server` in the repository and open `http://localhost:8000/`. There is no build step.

## Updating the itinerary

- `trip.yml` is a GeoJSON FeatureCollection written in YAML. The optional `loops` section gives each numbered loop a display name, summary and optional `dates` label. Set `connect: false` for a group of separate outings to hide the lines between those stops.
- Keep features in travel order within each loop. Each stop needs a `name`, a positive integer `loop`, and a `geometry` beside `properties`. A point stores coordinates as longitude, then latitude. Use `geometry: null` when the export gives no reliable location. The stop will still appear in the itinerary.
- Set `overnight: true` for a recorded overnight stay. Ordinary stops contribute to the map and itinerary. Set `future: true` for a planned or unconfirmed stop to exclude it from the overnight count.
- Use the optional `state` field with a full state name if a coordinate near a boundary is classified incorrectly. Add an optional ISO `date` and `note` for display in the itinerary and map popup. For town-level pins, set `approximate: true` and `locality` to the town name.
- Route lines connect successive mapped stops on the driving itinerary. Mark a side trip with `offRoute: true` to show its pin without connecting the route through it.
- The map shows the selected loop's stops. State colors and progress include all stops through that loop. Washington, D.C., and Puerto Rico can have map stops without affecting the 50-state tally.

Location data includes coordinates adapted from the [GeoNames US gazetteer](https://www.geonames.org/export/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and park coordinates from the [National Park Service](https://www.nps.gov/subjects/digital/nps-data-api.htm).

## Files

- `index.html` and `styles.css` define the layout.
- `trip.js` loads the journal and connects the Leaflet map, itinerary, and tracker.
- `states.js` assigns coordinates to jurisdictions using `us-states.json` and rolls individual stop statuses up to states.
