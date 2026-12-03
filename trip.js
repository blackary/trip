const ui = Object.fromEntries(
  [...document.querySelectorAll("[id]")].map((element) => [element.id, element]),
);

let stops;
let journalStops;
let jurisdictions;
let loopNames;
let loops;
let tripStates;
let visitedStates;
let selectedLoop = "all";
let stateFilter = "all";
let selectedState;
let stateTrigger;
let displayedStops = [];
let browseStops = [];
let selectedStop;
let map;
let stopMarkerLayer;
const routeLayers = new Map();
const markers = new Map();
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const routeColors = ["#34604f", "#a2543c", "#4c6888", "#795477", "#968243", "#64763a"];
const stopDateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
});

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

async function fetchTripFile(path) {
  const response = await fetch(path, { cache: "no-cache" });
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
    const { name, loop, future, note, state, date, offRoute, locality, visitId, estimatedLocation } = properties;
    const sequence = (sequences.get(loop) || 0) + 1;
    sequences.set(loop, sequence);
    return {
      id: `${loop}-${sequence}`,
      visitId: visitId || `${loop}-${sequence}`,
      name,
      loop,
      sequence,
      latlng: validPoint ? [coordinates[1], coordinates[0]] : null,
      jurisdiction: stateNames.has(state) ? state : validPoint ? findJurisdiction(coordinates, jurisdictions) : undefined,
      date,
      dateLabel: date && Number.isFinite(Date.parse(date)) ? stopDateFormat.format(new Date(date)) : "",
      offRoute,
      estimatedLocation: estimatedLocation === true,
      locality,
      future: future === true,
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
    selectLoop(nextLoop);
  });
}

function selectLoop(loop, { keepSearch = false } = {}) {
  if (loop === selectedLoop) return;
  selectedLoop = loop;
  if (!keepSearch) ui["stop-search"].value = "";
  updateView();
}

function appendStopLabel(container, stop) {
  container.append(element("strong", "", stop.name));
  const locality = stop.locality && !stop.name.toLocaleLowerCase().includes(stop.locality.toLocaleLowerCase())
    ? stop.locality
    : null;
  const location = [locality, stop.jurisdiction]
    .filter((part) => part && part !== stop.name)
    .join(", ");
  if (location || stop.dateLabel) {
    const meta = element("span", "stop-meta");
    if (location) meta.append(document.createTextNode(location));
    if (stop.dateLabel) {
      if (location) meta.append(document.createTextNode(" · "));
      const date = element("time", "", stop.dateLabel);
      date.dateTime = stop.date;
      meta.append(date);
    }
    container.append(meta);
  }
  if (stop.note) container.append(element("span", "stop-note", stop.note));
  if (!stop.latlng) container.append(element("span", "stop-no-pin", "No map pin"));
}

function createStopRow(stop) {
  const canLocate = map && stop.latlng;
  const row = element(canLocate ? "button" : "div", "stop-row");
  if (canLocate) {
    row.type = "button";
    row.dataset.stop = stop.id;
    row.setAttribute("aria-current", String(stop.id === selectedStop));
  }
  appendStopLabel(row, stop);
  const item = element("li");
  item.append(row);
  return item;
}

function renderStops() {
  const query = ui["stop-search"].value.trim().toLocaleLowerCase();
  const results = displayedStops.filter((stop) =>
    [stop.name, stop.jurisdiction, stop.locality, stop.note, stop.date, stop.dateLabel]
      .some((value) => value?.toLocaleLowerCase().includes(query)),
  );
  browseStops = results.filter(({ latlng }) => latlng);
  renderStopBrowser();
  ui["stop-count"].textContent = `${results.length} stops shown`;
  if (!results.length) {
    ui["stop-list"].replaceChildren(element("p", "empty", "No stops match your search across all trips."));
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
  const stateRows = tripStates.map((name) => ({
    name,
    visited: visitedStates.has(name),
  }));
  for (const button of ui["state-filters"].querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.status === stateFilter));
  }

  const items = stateRows
    .filter(({ visited }) => stateFilter === "all"
      || (stateFilter === "visited" && visited)
      || (stateFilter === "unvisited" && !visited))
    .sort((a, b) => Number(b.visited) - Number(a.visited) || a.name.localeCompare(b.name))
    .map(({ name, visited }) => {
      const item = element("li", visited ? "visited" : "unvisited");
      const button = element("button", "state-card");
      button.type = "button";
      button.dataset.state = name;
      button.setAttribute("aria-pressed", String(name === selectedState));
      const dot = element("span", "legend-dot");
      dot.setAttribute("aria-hidden", "true");
      const details = element("span");
      const label = visited ? "Visited" : "Not visited";
      details.append(document.createTextNode(name));
      details.append(element("small", "state-label", label));
      button.append(dot, details);
      item.append(button);
      return item;
    });
  ui["state-list"].replaceChildren(...items);
  ui["state-empty"].hidden = items.length > 0;
  ui["state-count"].textContent = `${items.length} states shown`;
}

async function renderStateMap() {
  try {
    const paths = await fetchTripFile("state-map.json").then((response) => response.json());
    const shapes = tripStates.map((name) => {
      const visited = visitedStates.has(name);
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.dataset.state = name;
      path.setAttribute("d", paths[name]);
      path.setAttribute("class", `state-shape ${visited ? "visited" : "unvisited"}`);
      path.setAttribute("role", "button");
      path.setAttribute("tabindex", "0");
      path.setAttribute("aria-label", `${name}, ${visited ? "visited" : "not visited"}`);
      path.setAttribute("aria-pressed", String(name === selectedState));
      const tooltip = document.createElementNS("http://www.w3.org/2000/svg", "title");
      tooltip.textContent = name;
      path.append(tooltip);
      return path;
    });
    ui["state-map"].replaceChildren(...shapes);
    ui["state-map-card"].hidden = false;
  } catch (error) {
    console.warn("Could not load the state overview map.", error);
  }
}

function selectState(name) {
  selectedState = name;
  for (const control of ui.states.querySelectorAll("[data-state]")) {
    control.setAttribute("aria-pressed", String(control.dataset.state === name));
  }
  ui["state-detail"].hidden = !name;
  if (!name) return;

  const title = ui["state-detail-title"];
  title.textContent = name;
  const stateStops = journalStops.filter(({ jurisdiction }) => jurisdiction === name);
  const visit = visitedStates.has(name) ? "Visited" : "Not visited";
  ui["state-detail-status"].textContent = stateStops.length ? visit : `${visit} · No itinerary stops listed`;

  const items = stateStops.map((stop) => {
    const item = element("li");
    const canLocate = map && stop.latlng;
    const row = element(canLocate ? "button" : "div", "state-stop");
    appendStopLabel(row, stop);
    if (canLocate) {
      row.type = "button";
      row.dataset.jumpStop = stop.id;
    }
    item.append(row);
    return item;
  });
  ui["state-stop-list"].replaceChildren(...items);
  ui["state-stop-list"].hidden = !items.length;
  title.focus();
}

function bindStateExplorer() {
  ui.states.addEventListener("click", (event) => {
    const control = event.target.closest("[data-state]");
    if (!control) return;
    stateTrigger = control;
    selectState(control.dataset.state);
  });
  ui["state-map"].addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const control = event.target.closest("[data-state]");
    if (!control) return;
    event.preventDefault();
    stateTrigger = control;
    selectState(control.dataset.state);
  });
  ui["clear-state"].addEventListener("click", () => {
    selectState();
    if (stateTrigger?.isConnected) stateTrigger.focus();
    else ui["state-list"].querySelector("button")?.focus();
  });
  ui["state-stop-list"].addEventListener("click", (event) => {
    const button = event.target.closest("button[data-jump-stop]");
    if (!button) return;
    const original = stops.find(({ id }) => id === button.dataset.jumpStop);
    const stop = displayedStops.find(({ visitId }) => visitId === original.visitId) || original;
    if (selectedLoop !== "all" && selectedLoop !== stop.loop) {
      selectLoop(stop.loop);
    } else if (!browseStops.some(({ id }) => id === stop.id)) {
      ui["stop-search"].value = "";
      renderStops();
    }
    showStop(stop.id);
    ui["stop-list"].querySelector(`[data-stop="${stop.id}"]`)?.focus({ preventScroll: true });
  });
}

function stateStyle(feature) {
  const visited = visitedStates.has(feature.properties.name);
  return {
    color: "#74897e",
    weight: 1,
    fillColor: visited ? "#a4ba9e" : "#e9e8db",
    fillOpacity: visited ? .58 : .28,
  };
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
  L.geoJSON(jurisdictions, { style: stateStyle, interactive: false }).addTo(map);
  stopMarkerLayer = L.layerGroup().addTo(map);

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
  const { connect, routeThrough = Infinity, estimatedAfter = Infinity } = loopNames[loop] || {};
  const connectedStops = connect === false
    ? []
    : loopStops.filter((stop) => stop.sequence <= routeThrough && !stop.offRoute && !stop.future && !stop.estimatedLocation);
  const returnStart = connectedStops.findIndex((stop) => stop.sequence > estimatedAfter);
  const recorded = returnStart < 0 ? connectedStops : connectedStops.slice(0, returnStart);
  const estimated = returnStart < 0 ? [] : connectedStops.slice(Math.max(0, returnStart - 1));
  for (const [section, dashArray] of [[recorded, null], [estimated, "7 6"]]) {
    if (section.length < 2) continue;
    L.polyline(section.map(({ latlng }) => latlng), {
      color, weight: 2.5, opacity: .8, dashArray, interactive: false,
    }).addTo(layer);
  }
  return layer;
}

function createStopMarker(stop) {
  const marker = L.marker(stop.latlng, { title: stop.name });
  const popup = element("div", "map-popup");
  appendStopLabel(popup, stop);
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
  return marker;
}

function renderStopMarkers() {
  stopMarkerLayer.clearLayers();
  let pinNumber = 0;
  for (const stop of displayedStops) {
    const marker = markers.get(stop.id);
    if (!marker) continue;
    pinNumber += 1;
    marker.setIcon(L.divIcon({
      className: "map-pin",
      html: String(pinNumber),
      iconSize: [24, 24],
      iconAnchor: [12, 12],
      popupAnchor: [0, -11],
    }));
    marker.addTo(stopMarkerLayer);
  }
}

function selectStop(id) {
  markers.get(selectedStop)?.getElement()?.classList.remove("selected");
  selectedStop = id;
  markers.get(id)?.getElement()?.classList.add("selected");
  renderStopBrowser();
  for (const row of ui["stop-list"].querySelectorAll("[data-stop]")) {
    row.setAttribute("aria-current", String(row.dataset.stop === id));
  }
}

function renderStopBrowser() {
  ui["stop-browser"].hidden = !map || !browseStops.length;
  const index = browseStops.findIndex(({ id }) => id === selectedStop);
  const position = index < 0
    ? `${browseStops.length} mapped ${browseStops.length === 1 ? "stop" : "stops"}`
    : `${index + 1} of ${browseStops.length}`;
  const status = ui["browse-status"];
  status.textContent = position;
  if (index >= 0) status.append(element("span", "sr-only", ` · ${browseStops[index].name}`));
}

function showStop(id) {
  const marker = markers.get(id);
  if (!marker) return;
  const mapBox = ui.map.getBoundingClientRect();
  const visibleHeight = Math.min(mapBox.bottom, innerHeight) - Math.max(mapBox.top, 0);
  if (visibleHeight < 120) {
    ui.map.scrollIntoView({ block: "center", behavior: reducedMotion.matches ? "instant" : "smooth" });
  }
  map.stop();
  map.setView(marker.getLatLng(), Math.max(map.getZoom(), 9), { animate: false });
  marker.openPopup();
}

function browseStop(step) {
  const count = browseStops.length;
  if (!count) return;
  const selected = browseStops.findIndex(({ id }) => id === selectedStop);
  const next = selected === -1
    ? (step < 0 ? count - 1 : 0)
    : (selected + step + count) % count;
  showStop(browseStops[next].id);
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
  displayedStops = selectedLoop === "all" ? journalStops : stops.filter(({ loop }) => loop === selectedLoop);
  for (const button of ui.loops.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.loop === String(selectedLoop)));
  }
  ui["itinerary-title"].textContent = selectedLoop === "all" ? "All stops" : loopName(selectedLoop);
  const summary = selectedLoop === "all"
    ? "Stops are listed in order within each section."
    : loopNames[selectedLoop]?.summary || "";
  const countLabel = displayedStops.length === 1 ? "1 stop" : `${displayedStops.length} stops`;
  ui["loop-description"].textContent = [countLabel, loopNames[selectedLoop]?.dates, summary].filter(Boolean).join(" · ");
  ui["estimated-key"].hidden = !displayedStops.some(({ loop }) => Number.isInteger(loopNames[loop]?.estimatedAfter));

  if (map) {
    map.closePopup();
    for (const [loop, layer] of routeLayers) {
      if (selectedLoop === "all" || loop === selectedLoop) layer.addTo(map);
      else layer.remove();
    }
    renderStopMarkers();
    fitRoute();
  }
  renderLoopPhotos();
  renderStops();
  ui["itinerary-body"].scrollTop = 0;
  renderStates();
}

function isPhoto(photo) {
  return photo && typeof photo.src === "string" && photo.src.startsWith("assets/")
    && typeof photo.alt === "string";
}

function setCoverPhoto(photo) {
  if (!isPhoto(photo)) return;
  const image = document.querySelector(".hero-image img");
  image.src = photo.src;
  image.alt = photo.alt;
  const caption = document.querySelector(".hero-image figcaption");
  caption.textContent = photo.caption || "";
  caption.hidden = !photo.caption;
  ui["acadia-credit"].hidden = true;
  ui["photo-credit-divider"].hidden = true;
}

function renderLoopPhotos() {
  const photos = selectedLoop === "all"
    ? loops.flatMap((loop) => loopNames[loop]?.photos || [])
    : loopNames[selectedLoop]?.photos;
  const figures = Array.isArray(photos) ? photos.filter(isPhoto).map((photo) => {
    const figure = element("figure");
    const image = element("img");
    image.src = photo.src;
    image.alt = photo.alt;
    image.loading = "lazy";
    figure.append(image);
    if (photo.caption || photo.credit) {
      const caption = element("figcaption");
      if (photo.caption) caption.append(element("strong", "", photo.caption));
      if (photo.credit) {
        const hasSource = typeof photo.source === "string" && photo.source.startsWith("https://");
        const credit = element(hasSource ? "a" : "span", "photo-credit", photo.credit);
        if (credit.tagName === "A") credit.href = photo.source;
        caption.append(credit);
      }
      figure.append(caption);
    }
    return figure;
  }) : [];
  ui["trip-photos"].hidden = !figures.length;
  if (figures.length) {
    ui["trip-photos-title"].textContent = selectedLoop === "all"
      ? "Along the way"
      : `Photos from ${loopName(selectedLoop)}`;
  }
  ui["trip-photo-list"].replaceChildren(...figures);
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
    const seenVisits = new Set();
    journalStops = stops.filter(({ visitId }) => {
      if (seenVisits.has(visitId)) return false;
      seenVisits.add(visitId);
      return true;
    });
    loops = [...new Set(stops.map(({ loop }) => loop))].sort((a, b) => a - b);
    tripStates = jurisdictions.map(({ properties }) => properties.name).filter((name) => !nonStates.has(name));
    const statesWithStops = new Set(stops
      .filter(({ future }) => !future)
      .map(({ jurisdiction }) => jurisdiction));
    const unvisited = Array.isArray(trip.unvisitedStates) ? new Set(trip.unvisitedStates) : null;
    visitedStates = new Set(tripStates.filter((name) => unvisited
      ? !unvisited.has(name)
      : statesWithStops.has(name)));
    ui["total-visited"].textContent = visitedStates.size;
    ui["tracker-progress"].textContent = `Visited ${visitedStates.size} of ${tripStates.length} states`;
    ui["state-progress"].max = tripStates.length;
    ui["state-progress"].value = visitedStates.size;
    ui["total-stops"].textContent = journalStops.length;
    if (Number.isFinite(trip.miles) && trip.miles > 0) {
      ui["total-miles"].textContent = trip.miles.toLocaleString("en-US");
      ui["miles-stat"].hidden = false;
      ui["miles-stat"].parentElement.classList.add("has-mileage");
    }
    setCoverPhoto(trip.heroPhoto);
    ui["total-loops"].textContent = loops.length;
    ui.journal.hidden = false;
    ui.states.hidden = false;
    initializeMap();
    if (map) {
      for (const loop of loops) routeLayers.set(loop, createRoute(loop));
      for (const stop of stops) {
        if (stop.latlng) markers.set(stop.id, createStopMarker(stop));
      }
    }

    renderLoopButtons();
    ui["stop-search"].addEventListener("input", () => {
      if (selectedLoop !== "all" && ui["stop-search"].value.trim()) {
        selectLoop("all", { keepSearch: true });
      } else {
        renderStops();
      }
    });
    ui["previous-stop"].addEventListener("click", () => browseStop(-1));
    ui["next-stop"].addEventListener("click", () => browseStop(1));
    ui["stop-list"].addEventListener("click", (event) => {
      const row = event.target.closest("button[data-stop]");
      if (row) showStop(row.dataset.stop);
    });
    ui["state-filters"].addEventListener("click", (event) => {
      const button = event.target.closest("button[data-status]");
      if (!button) return;
      stateFilter = button.dataset.status;
      renderStates();
    });
    bindStateExplorer();
    updateView();
    renderStateMap();
    ui["load-status"].hidden = true;
  } catch (error) {
    console.error(error);
    ui.journal.hidden = true;
    ui.states.hidden = true;
    ui["load-status"].textContent = "The trip journal couldn’t load. Reload the page to try again.";
  }
}

initializeJournal();
