const SVG_NS = "http://www.w3.org/2000/svg";

const airportLayer = document.getElementById("airportLayer");
const routeLayer = document.getElementById("routeLayer");
const planeLayer = document.getElementById("planeLayer");
const graticuleLayer = document.getElementById("graticuleLayer");
const landLayer = document.getElementById("landLayer");

const form = document.getElementById("flightForm");
const fromSelect = document.getElementById("from");
const toSelect = document.getElementById("to");
const submitButton = document.getElementById("submitButton");
const formMessage = document.getElementById("formMessage");

const mapLoading = document.getElementById("mapLoading");
const routeInfo = document.getElementById("routeInfo");

const MAP_WIDTH = 1000;
const MAP_HEIGHT = 520;

let flights = [];
let airports = {};
let projection;
let geoPath;
let selectedRoute = null;
let mapReady = false;

function svgElement(tag, attributes = {}) {
  const element = document.createElementNS(SVG_NS, tag);

  Object.entries(attributes).forEach(([key, value]) => {
    element.setAttribute(key, value);
  });

  return element;
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}

// Load real geographical outlines without a map API.
async function initializeMap() {
  try {
    if (!window.d3 || !window.topojson) {
      throw new Error("Map libraries could not be loaded. Check your internet connection.");
    }

    const response = await fetch(
      "https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json"
    );

    if (!response.ok) {
      throw new Error("World map data could not be loaded.");
    }

    const world = await response.json();
    const land = topojson.feature(world, world.objects.land);

    projection = d3.geoNaturalEarth1()
      .fitExtent([[12, 15], [988, 505]], land);

    geoPath = d3.geoPath(projection);

    const graticule = d3.geoGraticule10();

    graticuleLayer.appendChild(
      svgElement("path", {
        d: geoPath(graticule),
        class: "graticule"
      })
    );

    landLayer.appendChild(
      svgElement("path", {
        d: geoPath(land),
        class: "land"
      })
    );

    mapReady = true;
    mapLoading.classList.add("hidden");

    renderMap();
  } catch (error) {
    console.error("Map error:", error);
    mapLoading.textContent = error.message;
  }
}

function populateAirports() {
  const codes = Object.keys(airports).sort();

  const options = codes.map(code => {
    const airport = airports[code];

    return `
      <option value="${escapeHTML(code)}">
        ${escapeHTML(code)} — ${escapeHTML(airport.name)}
      </option>
    `;
  }).join("");

  fromSelect.innerHTML = `<option value="">Select airport</option>${options}`;
  toSelect.innerHTML = `<option value="">Select airport</option>${options}`;

  fromSelect.value = "SIN";
  toSelect.value = "LHR";
}

function getRouteGeometry(fromCode, toCode) {
  const from = airports[fromCode];
  const to = airports[toCode];

  if (!from || !to || !projection) return null;

  const interpolate = d3.geoInterpolate(
    [from.lon, from.lat],
    [to.lon, to.lat]
  );

  const coordinates = [];

  // Sample points along the great-circle route.
  for (let i = 0; i <= 100; i++) {
    coordinates.push(interpolate(i / 100));
  }

  const line = {
    type: "LineString",
    coordinates
  };

  return {
    path: geoPath(line),
    start: projection([from.lon, from.lat]),
    end: projection([to.lon, to.lat])
  };
}

function showRouteDetails(flight) {
  const from = airports[flight.from];
  const to = airports[flight.to];

  routeInfo.innerHTML = `
    <strong>${escapeHTML(flight.flightNumber)}</strong>
    &nbsp;·&nbsp; ${escapeHTML(flight.airline)}
    &nbsp;·&nbsp; ${escapeHTML(flight.aircraft)}
    &nbsp;·&nbsp;
    ${escapeHTML(flight.from)} → ${escapeHTML(flight.to)}
    <br>
    <span>${escapeHTML(from.name)} to ${escapeHTML(to.name)}</span>
  `;
}

function drawAirport(code, showLabel = false) {
  const airport = airports[code];
  if (!airport) return;

  const point = projection([airport.lon, airport.lat]);

  const group = svgElement("g", {
    class: "airport-marker"
  });

  group.appendChild(svgElement("circle", {
    cx: point[0],
    cy: point[1],
    r: 9,
    class: "airport-halo"
  }));

  group.appendChild(svgElement("circle", {
    cx: point[0],
    cy: point[1],
    r: 3.2,
    class: "airport-dot"
  }));

  if (showLabel) {
    const label = svgElement("text", {
      x: point[0] + 8,
      y: point[1] - 8,
      class: "airport-label"
    });

    label.textContent = code;
    group.appendChild(label);
  }

  airportLayer.appendChild(group);
}

function drawFlight(flight, index) {
  const geometry = getRouteGeometry(flight.from, flight.to);
  if (!geometry || !geometry.path) return;

  const pathId = `flight-route-${index}`;

  const path = svgElement("path", {
    d: geometry.path,
    id: pathId,
    class: "route-path",
    tabindex: "0",
    role: "button",
    "aria-label": `${flight.flightNumber}: ${flight.from} to ${flight.to}`
  });

  path.addEventListener("click", () => {
    document.querySelectorAll(".route-path").forEach(item => {
      item.classList.remove("selected");
    });

    path.classList.add("selected");
    selectedRoute = flight.id;
    showRouteDetails(flight);
  });

  path.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      path.dispatchEvent(new Event("click"));
    }
  });

  routeLayer.appendChild(path);

  // Animate a small aircraft along the same illustrative route.
  const plane = svgElement("text", {
    class: "plane-icon",
    "text-anchor": "middle",
    "dominant-baseline": "middle"
  });

  plane.textContent = "✈";

  const motion = svgElement("animateMotion", {
    dur: `${Math.max(7, 12 + index % 5)}s`,
    repeatCount: "indefinite",
    rotate: "auto",
    begin: `${(index % 5) * -1}s`
  });

  const motionPath = svgElement("mpath");
  motionPath.setAttributeNS(
    "http://www.w3.org/1999/xlink",
    "xlink:href",
    `#${pathId}`
  );

  motion.appendChild(motionPath);
  plane.appendChild(motion);
  planeLayer.appendChild(plane);

  drawAirport(flight.from, true);
  drawAirport(flight.to, true);
}

function renderMap() {
  if (!mapReady) return;

  routeLayer.innerHTML = "";
  airportLayer.innerHTML = "";
  planeLayer.innerHTML = "";

  flights.forEach((flight, index) => {
    drawFlight(flight, index);
  });
}

function calculateTop(values) {
  const counts = {};

  values.forEach(value => {
    counts[value] = (counts[value] || 0) + 1;
  });

  return Object.entries(counts)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);
}

function renderRanking(elementId, items) {
  const container = document.getElementById(elementId);

  if (!items.length) {
    container.innerHTML = `<span class="empty-state">No data yet.</span>`;
    return;
  }

  container.innerHTML = items.map((item, index) => `
    <div class="rank-row">
      <span class="rank-name">
        ${index + 1}. ${escapeHTML(item.name)}
      </span>
      <span class="rank-count">${item.count}</span>
    </div>
  `).join("");
}

function renderStats() {
  const routeNames = flights.map(flight => `${flight.from} → ${flight.to}`);
  const aircraftNames = flights.map(flight => flight.aircraft);
  const airlineNames = flights.map(flight => flight.airline);

  document.getElementById("totalFlights").textContent = flights.length;

  document.getElementById("totalRoutes").textContent =
    new Set(routeNames).size;

  document.getElementById("totalAirlines").textContent =
    new Set(airlineNames).size;

  renderRanking("routeStats", calculateTop(routeNames));
  renderRanking("aircraftStats", calculateTop(aircraftNames));
  renderRanking("airlineStats", calculateTop(airlineNames));
}

function renderHistory() {
  const container = document.getElementById("flightHistory");

  document.getElementById("historyCount").textContent =
    `${flights.length} RECORDS`;

  if (!flights.length) {
    container.innerHTML = `
      <p class="empty-state">
        No flights recorded yet. Add your first journey above.
      </p>
    `;
    return;
  }

  container.innerHTML = flights.slice(0, 12).map(flight => {
    const date = new Date(`${flight.date}T00:00:00`);

    return `
      <article class="flight-card">
        <div>
          <div class="flight-number">${escapeHTML(flight.flightNumber)}</div>
          <div class="flight-meta">
            ${escapeHTML(flight.airline)} · ${escapeHTML(flight.aircraft)}
          </div>
        </div>

        <div class="flight-route">
          <strong>${escapeHTML(flight.from)}</strong>
          <span class="line"></span>
          <strong>${escapeHTML(flight.to)}</strong>
        </div>

        <div class="flight-date">
          ${date.toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric"
          })}
        </div>
      </article>
    `;
  }).join("");
}

async function loadAirports() {
  const response = await fetch("/api/airports");

  if (!response.ok) {
    throw new Error("Could not load airport list.");
  }

  airports = await response.json();
  populateAirports();
}

async function loadFlights() {
  const response = await fetch("/api/flights");

  if (!response.ok) {
    throw new Error("Could not load flight records.");
  }

  flights = await response.json();

  renderMap();
  renderStats();
  renderHistory();
}

form.addEventListener("submit", async event => {
  event.preventDefault();

  formMessage.textContent = "";
  formMessage.classList.remove("error");

  const flight = {
    flightNumber: document.getElementById("flightNumber").value,
    airline: document.getElementById("airline").value,
    aircraft: document.getElementById("aircraft").value,
    from: fromSelect.value,
    to: toSelect.value,
    date: document.getElementById("date").value
  };

  if (flight.from === flight.to) {
    formMessage.textContent = "Please choose two different airports.";
    formMessage.classList.add("error");
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = "SAVING...";

  try {
    const response = await fetch("/api/flights", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(flight)
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "Could not save flight.");
    }

    form.reset();
    populateAirports();

    formMessage.textContent = "Flight successfully added to your atlas.";

    await loadFlights();
  } catch (error) {
    formMessage.textContent = error.message;
    formMessage.classList.add("error");
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = 'ADD FLIGHT <span>↗</span>';
  }
});

async function startApp() {
  try {
    await loadAirports();
    await loadFlights();
    await initializeMap();
  } catch (error) {
    console.error(error);
    formMessage.textContent = error.message;
    formMessage.classList.add("error");
  }
}

startApp();