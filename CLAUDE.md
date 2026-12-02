# Blackwood road trip journal

This static site runs on GitHub Pages. To preview it, run `python -m http.server` in the repository and open `http://localhost:8000/`. There is no build step.

## Updating the itinerary

- `trip.yml` is a GeoJSON FeatureCollection written in YAML. The optional `loops` section gives each numbered loop a display name and summary. Set `connect: false` for a group of separate outings to hide the lines between those stops.
- Keep features in travel order within each loop. Each stop needs a `name`, a positive integer `loop`, and a `geometry` beside `properties`. A point stores coordinates as longitude, then latitude.
- Set `overnight: true` for a recorded overnight stay. Ordinary stops contribute to the map and itinerary. Set `future: true` for a planned stop, even if it is also marked as an overnight.
- Use the optional `state` field with a full state name if a coordinate near a boundary is classified incorrectly. Add an optional `note` for context in the itinerary and map popup.
- Route lines connect successive logged stops within a loop. They show the order of stops and do not represent the roads driven.
- The map shows the selected loop's stops. State colors and progress include all stops through that loop. Washington, D.C., and Puerto Rico can have map stops without affecting the 50-state tally.

## Files

- `index.html` and `styles.css` define the layout.
- `trip.js` loads the journal and connects the Leaflet map, itinerary, and tracker.
- `states.js` assigns coordinates to jurisdictions using `us-states.json` and rolls individual stop statuses up to states.
