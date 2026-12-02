const ui = Object.fromEntries(
  [...document.querySelectorAll("[id]")].map((element) => [element.id, element]),
);

let stops;
let jurisdictions;
let loopNames;
let loops;
let tripStates;
let selectedLoop = "all";
let stateFilter = "all";
let displayedStops = [];
let scopedStatuses;
let selectedStop;
let map;
let stateLayer;
const routeLayers = new Map();
const markers = new Map();
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const routeColors = ["#34604f", "#a2543c", "#4c6888", "#795477", "#968243", "#64763a"];
const stopDateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", timeZone: "UTC",
});

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

async function fetchTripFile(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Could not load ${path} (HTTP ${response.status})`);
  return response;
}

function loadStops(features) {
  const stateNames = new Set(jurisdictions.map((feature) => feature.properties.name));
  const sequences = new Map();
  if (!Array.isArray(features) || !features.length) throw new Error("The trip has no stops.");
  return features.map(({ properties, geometry }, index) => {
    const coordinates = geometry?.coordinates;
    const validPoint = geometry?.type === "Point" && Array.isArray(coordinates)
      && coordinates.length === 2 && coordinates.every(Number.isFinite)
      && Math.abs(coordinates[0]) <= 180 && Math.abs(coordinates[1]) <= 90;
    if ((geometry !== null && !validPoint)
      || typeof properties?.name !== "string" || !properties.name.trim()
      || !Number.isInteger(properties.loop) || properties.loop < 1) {
      throw new Error(`Invalid trip stop at row ${index + 1}.`);
    }
    const { name, loop, future, overnight, note, state, date, offRoute, approximate, locality } = properties;
    const sequence = (sequences.get(loop) || 0) + 1;
    sequences.set(loop, sequence);
    return {
      id: `${loop}-${sequence}`,
      name,
      loop,
      sequence,
      latlng: validPoint ? [coordinates[1], coordinates[0]] : null,
      jurisdiction: stateNames.has(state) ? state : validPoint ? findJurisdiction(coordinates, jurisdictions) : undefined,
      dateLabel: date && Number.isFinite(Date.parse(date)) ? stopDateFormat.format(new Date(date)) : "",
      offRoute,
      approximate,
      locality,
      status: future === true ? "planned" : overnight === true ? "overnight" : "stop",
      note,
    };
  });
}

function loopName(loop) {
  return loopNames[loop]?.name || `Loop ${loop}`;
}

function renderLoopButtons() {
  const all = element("button", "", "All trips");
  all.type = "button";
  all.dataset.loop = "all";
  const buttons = loops.map((loop) => {
    const button = element("button", "", loopName(loop));
    button.type = "button";
    button.dataset.loop = loop;
    return button;
  });
  ui.loops.replaceChildren(all, ...buttons);
  ui.loops.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-loop]");
    if (!button) return;
    const nextLoop = button.dataset.loop === "all" ? "all" : Number(button.dataset.loop);
    if (nextLoop === selectedLoop) return;
    selectedLoop = nextLoop;
    ui["stop-search"].value = "";
    updateView();
  });
}

function stopDetails(stop) {
  return [
    stop.dateLabel,
    stop.jurisdiction,
    statusLabels[stop.status],
    stop.offRoute ? "Off route" : "",
  ].filter(Boolean).join(" · ");
}

function createStopRow(stop) {
  const canLocate = map && stop.latlng;
  const row = element(canLocate ? "button" : "div", "stop-row");
  if (canLocate) {
    row.type = "button";
    row.dataset.stop = stop.id;
    row.setAttribute("aria-current", String(stop.id === selectedStop));
  }
  const sequence = element("span", "sequence", String(stop.sequence).padStart(2, "0"));
  sequence.setAttribute("aria-hidden", "true");
  const details = element("span");
  details.append(element("strong", "", stop.name));
  details.append(element("small", "", stopDetails(stop)));
  if (stop.note) details.append(element("small", "", stop.note));
  if (!stop.latlng) details.append(element("small", "", "Location unspecified"));
  row.append(sequence, details);
  const item = element("li");
  item.append(row);
  return item;
}

function renderStops() {
  const query = ui["stop-search"].value.trim().toLocaleLowerCase();
  const results = displayedStops.filter((stop) =>
    [stop.name, stop.jurisdiction, stop.locality, stop.note, stopDetails(stop)]
      .some((value) => value?.toLocaleLowerCase().includes(query)),
  );
  ui["stop-count"].textContent = `${results.length} stops shown`;
  if (!results.length) {
    ui["stop-list"].replaceChildren(element("p", "empty", "No stops match your search."));
    return;
  }
  const groups = [];
  for (const loop of loops) {
    const matching = results.filter((stop) => stop.loop === loop);
    if (!matching.length) continue;
    const group = element("section", "stop-group");
    if (selectedLoop === "all") group.append(element("h4", "", loopName(loop)));
    const list = element("ol");
    list.append(...matching.map(createStopRow));
    group.append(list);
    groups.push(group);
  }
  ui["stop-list"].replaceChildren(...groups);
}

function renderStates() {
  const stateRows = tripStates.map((name) => ({ name, status: scopedStatuses.get(name) || "unlogged" }));
  const overnight = stateRows.filter((state) => state.status === "overnight").length;
  const hasPlanned = stateRows.some((state) => state.status === "planned");
  if (!hasPlanned && stateFilter === "planned") {
    stateFilter = "all";
    if (document.activeElement === ui["state-filters"].querySelector('[data-status="planned"]')) {
      ui["state-filters"].querySelector('[data-status="all"]').focus();
    }
  }
  for (const button of ui["state-filters"].querySelectorAll("button")) {
    button.hidden = button.dataset.status === "planned" && !hasPlanned;
    button.setAttribute("aria-pressed", String(button.dataset.status === stateFilter));
  }
  const scope = selectedLoop === "all" ? "Entire trip" : `Through ${loopName(selectedLoop)}`;
  ui["tracker-scope"].textContent = `${overnight} states with logged overnights · ${scope}`;

  const rows = stateRows
    .filter(({ status }) => stateFilter === "all" || stateFilter === status)
    .sort((a, b) => statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status)
      || a.name.localeCompare(b.name));
  const items = rows.map(({ name, status }) => {
    const item = element("li", status);
    const dot = element("span", `legend-dot ${status}`);
    dot.setAttribute("aria-hidden", "true");
    item.append(dot, document.createTextNode(name), element("span", "sr-only", ` — ${statusLabels[status]}`));
    return item;
  });
  ui["state-list"].replaceChildren(...items);
  ui["state-empty"].hidden = items.length > 0;
  ui["state-count"].textContent = `${items.length} states shown`;
}

function stateStyle(feature) {
  const status = scopedStatuses?.get(feature.properties.name);
  const fills = {
    overnight: "#a4ba9e",
    stop: "#e4bd9e",
    planned: "#acc3d1",
  };
  return { color: "#74897e", weight: 1, fillColor: fills[status] || "#e9e8db", fillOpacity: status ? .58 : .28 };
}

function addBasemap() {
  const osmCredit = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
  const openStreetMap = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: osmCredit,
    maxZoom: 19,
  });
  const key = window.tripMapConfig?.cartoBasemapKey?.trim();
  if (!key) {
    openStreetMap.addTo(map);
    return;
  }

  const carto = L.tileLayer(`https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(key)}`, {
    attribution: `${osmCredit} &copy; <a href="https://carto.com/attributions">CARTO</a>`,
    maxZoom: 19,
  });
  carto.once("tileerror", () => {
    carto.remove();
    openStreetMap.addTo(map);
  });
  carto.addTo(map);
}

function initializeMap() {
  if (!window.L) {
    ui.map.append(element("p", "map-fallback", "The map is unavailable. You can still browse the full itinerary."));
    return;
  }
  map = L.map(ui.map, {
    scrollWheelZoom: false,
    zoomSnap: .25,
    minZoom: 2,
    maxZoom: 15,
  }).setView([41, -92], 4);
  const updateMarkerSize = () => ui.map.classList.toggle("map-overview", map.getZoom() < 5.5);
  map.on("zoomend", updateMarkerSize);
  updateMarkerSize();
  addBasemap();
  stateLayer = L.geoJSON(jurisdictions, { style: stateStyle, interactive: false }).addTo(map);

  const resetControl = L.control({ position: "topright" });
  resetControl.onAdd = () => {
    const container = element("div", "leaflet-bar");
    const button = element("button", "map-reset", "Reset view");
    button.type = "button";
    button.addEventListener("click", () => {
      map.closePopup();
      fitRoute();
    });
    container.append(button);
    L.DomEvent.disableClickPropagation(container);
    return container;
  };
  resetControl.addTo(map);
}

function createRoute(loop) {
  const layer = L.layerGroup();
  const loopStops = stops.filter((stop) => stop.loop === loop && stop.latlng);
  const color = routeColors[loops.indexOf(loop) % routeColors.length];
  const connectedStops = loopNames[loop]?.connect === false
    ? []
    : loopStops.filter((stop) => !stop.offRoute && stop.status !== "planned");
  if (connectedStops.length > 1) {
    L.polyline(connectedStops.map(({ latlng }) => latlng), {
      color, weight: 2.5, opacity: .8, interactive: false,
    }).addTo(layer);
  }
  for (const stop of loopStops) {
    const marker = L.marker(stop.latlng, {
      icon: L.divIcon({
        className: `map-pin ${stop.status}`,
        html: String(stop.sequence),
        iconSize: [24, 24],
        iconAnchor: [12, 12],
        popupAnchor: [0, -11],
      }),
      title: stop.name,
    });
    const popup = element("div", "map-popup");
    popup.append(element("strong", "", stop.name));
    popup.append(element("span", "", [loopName(stop.loop), stopDetails(stop)].join(" · ")));
    if (stop.approximate) popup.append(element("span", "", `Approximate pin near ${stop.locality}`));
    if (stop.note) popup.append(element("span", "", stop.note));
    marker.bindPopup(popup);
    marker.on("add", () => marker.getElement().setAttribute("aria-label", stop.name));
    marker.on("popupopen", () => {
      selectStop(stop.id);
      const row = ui["stop-list"].querySelector(`[data-stop="${stop.id}"]`);
      if (!row) return;
      const list = ui["itinerary-body"];
      const viewport = list.getBoundingClientRect();
      const item = row.getBoundingClientRect();
      if (item.top < viewport.top) list.scrollTop += item.top - viewport.top;
      else if (item.bottom > viewport.bottom) list.scrollTop += item.bottom - viewport.bottom;
    });
    marker.on("popupclose", () => {
      if (selectedStop === stop.id) selectStop(undefined);
    });
    marker.addTo(layer);
    markers.set(stop.id, marker);
  }
  return layer;
}

function selectStop(id) {
  markers.get(selectedStop)?.getElement()?.classList.remove("selected");
  selectedStop = id;
  markers.get(id)?.getElement()?.classList.add("selected");
  for (const row of ui["stop-list"].querySelectorAll("[data-stop]")) {
    row.setAttribute("aria-current", String(row.dataset.stop === id));
  }
}

function fitRoute() {
  if (!map) return;
  map.stop();
  map.invalidateSize({ pan: false });
  const points = displayedStops.map(({ latlng }) => latlng).filter(Boolean);
  if (!points.length) {
    map.setView([41, -92], 4, { animate: false });
    return;
  }
  map.fitBounds(L.latLngBounds(points), {
    padding: [29, 29], maxZoom: points.length === 1 ? 9 : 10, animate: false,
  });
}

function updateView() {
  displayedStops = selectedLoop === "all" ? stops : stops.filter(({ loop }) => loop === selectedLoop);
  scopedStatuses = getJurisdictionStatuses(
    selectedLoop === "all" ? stops : stops.filter(({ loop }) => loop <= selectedLoop),
  );
  for (const button of ui.loops.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.loop === String(selectedLoop)));
  }
  ui["itinerary-title"].textContent = selectedLoop === "all" ? "All stops" : loopName(selectedLoop);
  const summary = selectedLoop === "all"
    ? "Stops are listed in order within each section."
    : loopNames[selectedLoop]?.summary || "";
  const countLabel = displayedStops.length === 1 ? "1 stop" : `${displayedStops.length} stops`;
  ui["loop-description"].textContent = [countLabel, loopNames[selectedLoop]?.dates, summary].filter(Boolean).join(" · ");
  ui["planned-key"].hidden = !displayedStops.some(({ status }) => status === "planned");

  if (map) {
    map.closePopup();
    stateLayer.setStyle(stateStyle);
    for (const [loop, layer] of routeLayers) {
      if (selectedLoop === "all" || loop === selectedLoop) layer.addTo(map);
      else layer.remove();
    }
    fitRoute();
  }
  renderStops();
  ui["itinerary-body"].scrollTop = 0;
  renderStates();
}

async function initializeJournal() {
  try {
    const [trip, states] = await Promise.all([
      fetchTripFile("trip.yml").then((response) => response.text())
        .then((yaml) => jsyaml.load(yaml, { schema: jsyaml.JSON_SCHEMA })),
      fetchTripFile("us-states.json").then((response) => response.json()),
    ]);
    if (!Array.isArray(states.features) || states.features.length < 50) {
      throw new Error("The state boundary data is incomplete.");
    }
    jurisdictions = states.features;
    loopNames = trip.loops || {};
    stops = loadStops(trip.features);
    loops = [...new Set(stops.map(({ loop }) => loop))].sort((a, b) => a - b);
    tripStates = jurisdictions.map(({ properties }) => properties.name).filter((name) => !nonStates.has(name));
    const statuses = getJurisdictionStatuses(stops);
    const statesWithVisits = tripStates.filter((name) => ["overnight", "stop"].includes(statuses.get(name)));
    const visitedStateCount = Number.isInteger(trip.visitedStateCount)
      && trip.visitedStateCount >= 0 && trip.visitedStateCount <= tripStates.length
      ? trip.visitedStateCount
      : statesWithVisits.length;
    ui["total-visited"].textContent = visitedStateCount;
    ui["tracker-progress"].textContent = `Visited ${visitedStateCount} of ${tripStates.length} states`;
    ui["state-progress"].max = tripStates.length;
    ui["state-progress"].value = visitedStateCount;
    ui["total-stops"].textContent = stops.length;
    ui["total-loops"].textContent = loops.length;
    ui.journal.hidden = false;
    ui.states.hidden = false;
    initializeMap();
    if (map) {
      for (const loop of loops) routeLayers.set(loop, createRoute(loop));
    }

    renderLoopButtons();
    ui["stop-search"].addEventListener("input", renderStops);
    ui["stop-list"].addEventListener("click", (event) => {
      const row = event.target.closest("button[data-stop]");
      if (!row || !map) return;
      const marker = markers.get(row.dataset.stop);
      const mapBox = ui.map.getBoundingClientRect();
      if (mapBox.bottom <= 0 || mapBox.top >= innerHeight) {
        ui.map.scrollIntoView({ block: "center", behavior: reducedMotion.matches ? "instant" : "smooth" });
      }
      map.setView(marker.getLatLng(), Math.max(map.getZoom(), 9), { animate: false });
      marker.openPopup();
    });
    ui["state-filters"].addEventListener("click", (event) => {
      const button = event.target.closest("button[data-status]");
      if (!button) return;
      stateFilter = button.dataset.status;
      renderStates();
    });
    updateView();
    ui["load-status"].hidden = true;
  } catch (error) {
    console.error(error);
    ui.journal.hidden = true;
    ui.states.hidden = true;
    ui["load-status"].textContent = "The trip journal couldn’t load. Reload the page to try again.";
  }
}

initializeJournal();
