const nonStates = new Set(["District of Columbia", "Puerto Rico"]);

const statusLabels = {
  overnight: "Overnight",
  stop: "Other stop",
  planned: "Unconfirmed",
  unlogged: "No stops logged",
};

const statusOrder = ["overnight", "stop", "planned", "unlogged"];

// Check a ring with ray casting, counting points on its edge as inside.
function ringContains([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j];
    const [bx, by] = ring[i];
    const crosses = (ay > y) !== (by > y);
    const onSegment = x >= Math.min(ax, bx) && x <= Math.max(ax, bx)
      && y >= Math.min(ay, by) && y <= Math.max(ay, by)
      && Math.abs((x - ax) * (by - ay) - (y - ay) * (bx - ax)) < 1e-10;
    if (onSegment) return true;
    if (crosses && x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside;
  }
  return inside;
}

function findJurisdiction(point, states) {
  return states.find(({ geometry }) => {
    const polygons = geometry.type === "MultiPolygon" ? geometry.coordinates : [geometry.coordinates];
    return polygons.some(([outer, ...holes]) => ringContains(point, outer)
      && !holes.some((hole) => ringContains(point, hole)));
  })?.properties.name;
}

function getJurisdictionStatuses(stops) {
  const statuses = new Map();
  for (const { jurisdiction, status } of stops) {
    if (!jurisdiction) continue;
    const current = statuses.get(jurisdiction) || "unlogged";
    if (statusOrder.indexOf(status) < statusOrder.indexOf(current)) {
      statuses.set(jurisdiction, status);
    }
  }
  return statuses;
}
