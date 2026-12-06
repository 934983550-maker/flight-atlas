const SVG_NS = "http://www.w3.org/2000/svg";
const worldMapSvg = document.getElementById("worldMap");
const mapViewport = document.getElementById("mapViewport");
const airportLayer = document.getElementById("airportLayer");
const routeLayer = document.getElementById("routeLayer");
const planeLayer = document.getElementById("planeLayer");
const labelLayer = document.getElementById("labelLayer");
const graticuleLayer = document.getElementById("graticuleLayer");
const landLayer = document.getElementById("landLayer");

const authGate = document.getElementById("authGate");
const authForm = document.getElementById("authForm");
const passcodeInput = document.getElementById("passcodeInput");
const guestButton = document.getElementById("guestButton");
const authMessage = document.getElementById("authMessage");
const switchAccessBtn = document.getElementById("switchAccessBtn");
const guestNotice = document.getElementById("guestNotice");

const form = document.getElementById("flightForm");
const userNameInput = document.getElementById("userName");
const cohortInput = document.getElementById("cohort");
const fromInput = document.getElementById("from");
const toInput = document.getElementById("to");
const airportList = document.getElementById("airportList");
const userColorInput = document.getElementById("userColor");
const colorSwatches = document.querySelectorAll(".color-swatch");
const submitButton = document.getElementById("submitButton");
const lookupButton = document.getElementById("lookupButton");
const formMessage = document.getElementById("formMessage");
const mapLoading = document.getElementById("mapLoading");
const routeInfo = document.getElementById("routeInfo");

const hubButtons = document.querySelectorAll(".hub-btn");
const cohortFilter = document.getElementById("cohortFilter");
const travelerFilter = document.getElementById("travelerFilter");
const yearFilter = document.getElementById("yearFilter");
const timelineToggle = document.getElementById("timelineToggle");
const loadMoreBtn = document.getElementById("loadMoreBtn");
const showLessBtn = document.getElementById("showLessBtn");

const zoomInBtn = document.getElementById("zoomInBtn");
const zoomOutBtn = document.getElementById("zoomOutBtn");
const zoomResetBtn = document.getElementById("zoomResetBtn");

const FALLBACK_COLORS = [
  "#56d9e9", "#ff7eb6", "#ffd166", "#7bf1a8", "#b388ff", "#ff9f68", "#4cc9f0", "#ff6b6b"
];

const DEFAULT_COHORTS = [
  "Cohort G · Guava",
  "Cohort F · Fungi",
  "Alumni",
  "Faculty / Staff"
];

// City-level airport groupings for IMA Low-Res residency hubs
const RESIDENCY_HUBS = {
  NYC: ["JFK", "EWR", "LGA"],
  BER: ["BER"],
  SHA: ["PVG", "SHA"]
};

// Major global hubs prioritized when the map is crowded and zoomed out
const MAJOR_HUBS = new Set([
  "JFK", "EWR", "SFO", "LAX", "ORD", "ATL", "BOS", "SEA", "DFW", "MIA", "YYZ", "YVR",
  "BER", "LHR", "CDG", "FRA", "MUC", "AMS", "MAD", "IST",
  "PVG", "SHA", "PEK", "PKX", "HKG", "TPE", "SIN", "NRT", "HND", "ICN",
  "DXB", "DOH", "SYD", "MEL", "GRU"
]);

let flights = [];
let airports = {};
let projection;
let geoPath;
let mapReady = false;
let zoomBehavior;
let currentZoom = 1;

let activeHub = "ALL";
let timelineMode = true;
let renderedItems = [];
let activeTimelineIndex = 0;
let animFrameId = null;
let pauseTimeoutId = null;
let drawnAirportNodes = [];
let colorManuallyChosen = false;

let visibleHistoryCount = 6;
let accessRole = sessionStorage.getItem("imaAccessRole") || "";

function svgElement(tag, attributes = {}) {
  const element = document.createElementNS(SVG_NS, tag);
  Object.entries(attributes).forEach(([key, value]) => {
    element.setAttribute(key, value);
  });
  return element;
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}

function getAirlineCode(flightNumber) {
  const match = String(flightNumber || "").trim().match(/^([A-Z0-9]{2})/i);
  return match ? match[1].toUpperCase() : "";
}

// Normalize flight number spacing globally (e.g. "CX844" -> "CX 844", "B6603" -> "B6 603")
function formatFlightNumber(flightNumber) {
  const raw = String(flightNumber || "").trim().toUpperCase().replace(/\s+/g, "");
  const match = raw.match(/^([A-Z0-9]{2})(\d+[A-Z]?)$/);
  return match ? `${match[1]} ${match[2]}` : raw;
}

// Automatically brighten very dark colors so routes and labels stay legible on the dark map
function ensureReadableColor(hex) {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return "#56d9e9";
  let r = parseInt(hex.slice(1, 3), 16);
  let g = parseInt(hex.slice(3, 5), 16);
  let b = parseInt(hex.slice(5, 7), 16);
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  if (luminance >= 105) return hex;

  const lift = (125 - luminance) / 255;
  r = Math.min(255, Math.round(r + (235 - r) * Math.min(0.75, lift + 0.25)));
  g = Math.min(255, Math.round(g + (242 - g) * Math.min(0.75, lift + 0.25)));
  b = Math.min(255, Math.round(b + (248 - b) * Math.min(0.75, lift + 0.25)));
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

function getDefaultColorForName(name) {
  const seed = String(name || "").trim().toLowerCase();
  if (!seed) return FALLBACK_COLORS[0];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = seed.charCodeAt(i) + ((hash << 5) - hash);
  }
  return FALLBACK_COLORS[Math.abs(hash) % FALLBACK_COLORS.length];
}

function getFlightColor(flight, index) {
  const base = flight.userColor || FALLBACK_COLORS[index % FALLBACK_COLORS.length];
  return ensureReadableColor(base);
}

function getFullName(flight) {
  return flight.userName || flight.userInitials || "Traveler";
}

// Generate compact 2-letter initials for map labels (e.g. "Taixi Wang" -> "TW")
function getInitials(flight) {
  const name = getFullName(flight).trim();
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function getCohort(flight) {
  return flight.cohort || "Cohort G · Guava";
}

// Group aircraft codes and variants into unified families for statistics
function getAircraftFamily(raw) {
  const text = String(raw || "").trim();
  const upper = text.toUpperCase();
  if (/A350|A359|A35K|^359$|^351$/.test(upper)) return "Airbus A350";
  if (/A380|A388|^388$/.test(upper)) return "Airbus A380";
  if (/A330|A33[2389]|^33[239]$/.test(upper)) return "Airbus A330";
  if (/A340|A34[2356]/.test(upper)) return "Airbus A340";
  if (/A321|A21N|^321$|^32Q$/.test(upper)) return "Airbus A321";
  if (/A320|A20N|^320$|^32N$/.test(upper)) return "Airbus A320";
  if (/A319|A19N|^319$/.test(upper)) return "Airbus A319";
  if (/A318|^318$/.test(upper)) return "Airbus A318";
  if (/A220|BCS[13]/.test(upper)) return "Airbus A220";
  if (/787|B78[89X]|^78[189]$/.test(upper)) return "Boeing 787";
  if (/777|B77[23LW]|^77[23LW]$/.test(upper)) return "Boeing 777";
  if (/767|B76[234]|^76[34]$/.test(upper)) return "Boeing 767";
  if (/757|B75[23]|^75[23]$/.test(upper)) return "Boeing 757";
  if (/747|B74[48]|^74[4H]$/.test(upper)) return "Boeing 747";
  if (/737|B73[789]|B3[89]M|^73[89G]$|^7M[89]$/.test(upper)) return "Boeing 737";
  if (/E175|E75/.test(upper)) return "Embraer E175";
  if (/E190|E290/.test(upper)) return "Embraer E190";
  if (/E195|E295/.test(upper)) return "Embraer E195";
  return text;
}

function formatDate(dateStr) {
  if (!dateStr) return "";
  const date = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function extractIata(value) {
  const match = String(value || "").trim().toUpperCase().match(/^([A-Z]{3})\b/);
  return match ? match[1] : String(value || "").trim().toUpperCase();
}

function formatAirportOption(code) {
  const ap = airports[code];
  if (!ap) return code;
  const cityPart = ap.city ? ` (${ap.city})` : "";
  return `${code} — ${ap.name}${cityPart}`;
}

// Access gate controller
function applyAccessRole() {
  if (accessRole === "member") {
    authGate.style.display = "none";
    switchAccessBtn.style.display = "none";
    submitButton.disabled = false;
    submitButton.innerHTML = 'ADD FLIGHT <span>↗</span>';
    guestNotice.textContent = "Add a journey to our IMA Low-Res flight history.";
  } else if (accessRole === "guest") {
    authGate.style.display = "none";
    switchAccessBtn.style.display = "inline-block";
    submitButton.disabled = true;
    submitButton.textContent = "GUEST PREVIEW (READ-ONLY)";
    guestNotice.textContent = "You are browsing in Guest Preview. Click 'UNLOCK EDITING' at the top right with the IMA code to add flights.";
  } else {
    authGate.style.display = "flex";
  }
}

authForm.addEventListener("submit", async event => {
  event.preventDefault();
  authMessage.textContent = "";
  try {
    const res = await fetch("/api/verify-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: passcodeInput.value })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Invalid code.");
    accessRole = "member";
    sessionStorage.setItem("imaAccessRole", "member");
    passcodeInput.value = "";
    applyAccessRole();
  } catch (err) {
    authMessage.textContent = err.message;
  }
});

guestButton.addEventListener("click", () => {
  accessRole = "guest";
  sessionStorage.setItem("imaAccessRole", "guest");
  applyAccessRole();
});

switchAccessBtn.addEventListener("click", () => {
  authMessage.textContent = "";
  authGate.style.display = "flex";
  passcodeInput.focus();
});

applyAccessRole();

// Route color picker & automatic name-to-color memory
function highlightSwatch(hex) {
  colorSwatches.forEach(btn => {
    btn.style.borderColor = btn.dataset.color.toLowerCase() === hex.toLowerCase()
      ? "#ffffff"
      : "transparent";
  });
}

function setPickerColor(hex) {
  userColorInput.value = hex;
  highlightSwatch(hex);
}

colorSwatches.forEach(btn => {
  btn.addEventListener("click", () => {
    colorManuallyChosen = true;
    setPickerColor(btn.dataset.color);
  });
});

userColorInput.addEventListener("input", () => {
  colorManuallyChosen = true;
  highlightSwatch(userColorInput.value);
});

function syncUserProfileFromHistory() {
  const typed = userNameInput.value.trim().toLowerCase();
  if (!typed) return;
  const existing = flights.find(f => getFullName(f).trim().toLowerCase() === typed);
  if (existing) {
    if (existing.userColor) setPickerColor(existing.userColor);
    if (existing.cohort) cohortInput.value = existing.cohort;
    colorManuallyChosen = false;
  } else if (!colorManuallyChosen) {
    setPickerColor(getDefaultColorForName(typed));
  }
}

userNameInput.addEventListener("input", syncUserProfileFromHistory);
userNameInput.addEventListener("blur", syncUserProfileFromHistory);

// Residency Hub quick-switch buttons
function updateHubButtons() {
  hubButtons.forEach(btn => {
    const isActive = btn.dataset.hub === activeHub;
    btn.style.background = isActive ? "#56d9e9" : "#132838";
    btn.style.color = isActive ? "#07131e" : "#8ea9bc";
    btn.style.borderColor = isActive ? "#56d9e9" : "rgba(150,190,215,.22)";
    btn.style.fontWeight = isActive ? "700" : "500";
  });
}

hubButtons.forEach(btn => {
  btn.addEventListener("click", () => {
    activeHub = btn.dataset.hub;
    updateHubButtons();
    renderAll();
  });
});

// Filters
function getFilteredFlights() {
  const selectedCohort = cohortFilter.value;
  const selectedTraveler = travelerFilter.value;
  const selectedYear = yearFilter.value;

  return flights.filter(f => {
    if (activeHub !== "ALL") {
      const hubAirports = RESIDENCY_HUBS[activeHub] || [];
      if (!hubAirports.includes(f.to)) {
        return false;
      }
    }
    if (selectedCohort !== "ALL" && getCohort(f) !== selectedCohort) {
      return false;
    }
    if (selectedTraveler !== "ALL" && getFullName(f).trim() !== selectedTraveler) {
      return false;
    }
    if (selectedYear !== "ALL" && String(f.date || "").slice(0, 4) !== selectedYear) {
      return false;
    }
    return true;
  });
}

function populateTravelerFilter() {
  const selectedCohort = cohortFilter.value;
  const currentTraveler = travelerFilter.value;

  const matchingFlights = selectedCohort === "ALL"
    ? flights
    : flights.filter(f => getCohort(f) === selectedCohort);

  const usedTravelers = Array.from(
    new Set(matchingFlights.map(f => getFullName(f).trim()))
  ).sort();

  travelerFilter.innerHTML = `<option value="ALL">All Travelers</option>` + usedTravelers.map(name =>
    `<option value="${escapeHTML(name)}">${escapeHTML(name)}</option>`
  ).join("");

  travelerFilter.value = usedTravelers.includes(currentTraveler) ? currentTraveler : "ALL";
}

function populateFilters() {
  const currentCohort = cohortFilter.value;
  const extraCohorts = flights
    .map(f => getCohort(f))
    .filter(c => !DEFAULT_COHORTS.includes(c));
  const allCohorts = [...DEFAULT_COHORTS, ...Array.from(new Set(extraCohorts)).sort()];

  cohortFilter.innerHTML = `<option value="ALL">All Cohorts</option>` + allCohorts.map(c =>
    `<option value="${escapeHTML(c)}">${escapeHTML(c)}</option>`
  ).join("");
  if (allCohorts.includes(currentCohort)) cohortFilter.value = currentCohort;

  populateTravelerFilter();

  const currentYear = yearFilter.value;
  const usedYears = Array.from(
    new Set(flights.map(f => String(f.date || "").slice(0, 4)).filter(y => /^\d{4}$/.test(y)))
  ).sort((a, b) => b.localeCompare(a));
  yearFilter.innerHTML = `<option value="ALL">All Years</option>` + usedYears.map(y =>
    `<option value="${escapeHTML(y)}">${escapeHTML(y)}</option>`
  ).join("");
  if (usedYears.includes(currentYear)) yearFilter.value = currentYear;
}

// Dynamic zoom visuals and level-of-detail airport labels
function updateZoomVisuals() {
  const k = currentZoom;
  const activeItem = renderedItems[activeTimelineIndex];
  const activeCodes = new Set(
    activeItem ? [activeItem.flight.from, activeItem.flight.to] : []
  );
  // Show all airport labels when the map is not crowded (<= 15 airports)
  const isCrowded = drawnAirportNodes.length > 15;

  drawnAirportNodes.forEach(({ code, halo, dot, label }) => {
    const showLabel = !isCrowded || k >= 1.8 || MAJOR_HUBS.has(code) || activeCodes.has(code);
    label.style.opacity = showLabel ? "1" : "0";
    label.style.fontSize = `${Math.max(5.5, 10 / Math.sqrt(k))}px`;
    dot.setAttribute("r", (3.2 / Math.sqrt(k)).toFixed(2));
    halo.setAttribute("r", (8.5 / Math.sqrt(k)).toFixed(2));
  });

  renderedItems.forEach((item, i) => {
    const isActive = timelineMode && i === activeTimelineIndex;
    const baseWidth = isActive ? 3.2 : (timelineMode ? 1.5 : 2);
    item.path.style.strokeWidth = `${(baseWidth / Math.sqrt(k)).toFixed(2)}`;
    if (item.label) {
      item.label.style.fontSize = `${Math.max(5.5, 10 / Math.sqrt(k))}px`;
    }
    if (item.plane) {
      item.plane.style.fontSize = `${Math.max(9, 15 / Math.sqrt(k))}px`;
    }
  });
}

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
    projection = d3.geoNaturalEarth1().fitExtent([[12, 15], [988, 505]], land);
    geoPath = d3.geoPath(projection);

    graticuleLayer.appendChild(
      svgElement("path", { d: geoPath(d3.geoGraticule10()), class: "graticule" })
    );
    landLayer.appendChild(
      svgElement("path", { d: geoPath(land), class: "land" })
    );

    const svgSelection = d3.select(worldMapSvg);
    zoomBehavior = d3.zoom()
      .scaleExtent([1, 8])
      .translateExtent([[0, 0], [1000, 520]])
      .on("zoom", event => {
        currentZoom = event.transform.k;
        mapViewport.setAttribute("transform", event.transform.toString());
        updateZoomVisuals();
      });

    svgSelection.call(zoomBehavior);

    zoomInBtn.addEventListener("click", () => {
      svgSelection.transition().duration(300).call(zoomBehavior.scaleBy, 1.5);
    });
    zoomOutBtn.addEventListener("click", () => {
      svgSelection.transition().duration(300).call(zoomBehavior.scaleBy, 0.67);
    });
    zoomResetBtn.addEventListener("click", () => {
      svgSelection.transition().duration(350).call(zoomBehavior.transform, d3.zoomIdentity);
    });

    mapReady = true;
    mapLoading.classList.add("hidden");
    renderAll();
  } catch (error) {
    console.error("Map error:", error);
    mapLoading.textContent = error.message;
  }
}

function populateAirports() {
  const codes = Object.keys(airports).sort();
  const fragment = document.createDocumentFragment();
  codes.forEach(code => {
    const option = document.createElement("option");
    option.value = formatAirportOption(code);
    fragment.appendChild(option);
  });
  airportList.innerHTML = "";
  airportList.appendChild(fragment);
}

function getRouteGeometry(fromCode, toCode, offsetPx = 0) {
  const from = airports[fromCode];
  const to = airports[toCode];
  if (!from || !to || !projection) return null;

  const interpolate = d3.geoInterpolate([from.lon, from.lat], [to.lon, to.lat]);
  const projected = [];
  for (let i = 0; i <= 100; i++) {
    const pt = projection(interpolate(i / 100));
    if (pt) projected.push(pt);
  }
  if (projected.length < 2) return null;

  const offsetPoints = projected.map((pt, i) => {
    if (offsetPx === 0) return pt;
    const prev = projected[Math.max(0, i - 1)];
    const next = projected[Math.min(projected.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const t = i / (projected.length - 1);
    const wave = Math.sin(t * Math.PI) * offsetPx;
    return [pt[0] + nx * wave, pt[1] + ny * wave];
  });

  let d = "";
  for (let i = 0; i < offsetPoints.length; i++) {
    const [x, y] = offsetPoints[i];
    if (i === 0 || Math.abs(x - offsetPoints[i - 1][0]) > 400) {
      d += `M${x.toFixed(1)},${y.toFixed(1)}`;
    } else {
      d += `L${x.toFixed(1)},${y.toFixed(1)}`;
    }
  }

  return {
    path: d,
    mid: offsetPoints[Math.floor(offsetPoints.length / 2)]
  };
}

function showRouteDetails(flight, color, dupInfo = "") {
  const from = airports[flight.from];
  const to = airports[flight.to];
  const name = getFullName(flight);
  const cohort = getCohort(flight);
  const dateText = formatDate(flight.date);
  const displayFlightNum = formatFlightNumber(flight.flightNumber);
  const airlineCode = getAirlineCode(flight.flightNumber);
  const logoHtml = airlineCode
    ? `<img src="https://images.kiwi.com/airlines/64/${airlineCode}.png" alt="${escapeHTML(airlineCode)}" onerror="this.style.display='none'" style="width:20px;height:20px;border-radius:4px;background:#fff;padding:2px;vertical-align:middle;margin-right:8px;">`
    : "";
  const dupBadge = dupInfo
    ? `&nbsp;·&nbsp; <span style="color:#ffd166;font-family:'DM Mono',monospace;">${escapeHTML(dupInfo)}</span>`
    : "";

  routeInfo.innerHTML = `
    ${logoHtml}
    <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${escapeHTML(color)};margin-right:6px;"></span>
    <strong style="color:#edf5fa;">${escapeHTML(name)}</strong>
    <span style="color:#8ea9bc;font-size:11px;">(${escapeHTML(cohort)})</span>
    &nbsp;·&nbsp; <span style="color:#56d9e9;font-family:'DM Mono',monospace;">${escapeHTML(dateText)}</span>
    &nbsp;·&nbsp; ${escapeHTML(from?.name || flight.from)} → ${escapeHTML(to?.name || flight.to)}
    &nbsp;·&nbsp; ${escapeHTML(displayFlightNum)}
    &nbsp;·&nbsp; ${escapeHTML(flight.airline)}
    ${dupBadge}
  `;
}

function drawAirport(code) {
  const airport = airports[code];
  if (!airport) return;
  const point = projection([airport.lon, airport.lat]);
  const group = svgElement("g", { class: "airport-marker" });
  const halo = svgElement("circle", { cx: point[0], cy: point[1], r: 8.5, class: "airport-halo" });
  const dot = svgElement("circle", { cx: point[0], cy: point[1], r: 3.2, class: "airport-dot" });
  const label = svgElement("text", {
    x: point[0] + 7,
    y: point[1] - 7,
    class: "airport-label",
    style: "transition:opacity 0.3s ease;pointer-events:none;"
  });
  label.textContent = code;
  group.appendChild(halo);
  group.appendChild(dot);
  group.appendChild(label);
  airportLayer.appendChild(group);
  drawnAirportNodes.push({ code, halo, dot, label });
}

// Chronological playback: animate aircraft to destination before advancing
function stopTimeline() {
  if (animFrameId) {
    cancelAnimationFrame(animFrameId);
    animFrameId = null;
  }
  if (pauseTimeoutId) {
    clearTimeout(pauseTimeoutId);
    pauseTimeoutId = null;
  }
}

function positionPlaneAt(item, progress) {
  const totalLen = item.path.getTotalLength();
  if (!totalLen) return;
  const dist = Math.min(totalLen, Math.max(0, progress * totalLen));
  const pt = item.path.getPointAtLength(dist);
  const ahead = item.path.getPointAtLength(Math.min(totalLen, dist + 2));
  const behind = item.path.getPointAtLength(Math.max(0, dist - 2));
  const angle = Math.atan2(ahead.y - behind.y, ahead.x - behind.x) * (180 / Math.PI);
  item.plane.setAttribute("transform", `translate(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)}) rotate(${angle.toFixed(1)})`);
}

function playSingleFlight(index, autoAdvance = true) {
  stopTimeline();
  if (!renderedItems.length) return;
  activeTimelineIndex = index;

  renderedItems.forEach((item, i) => {
    const isActive = i === index;
    item.path.style.opacity = isActive ? "1" : "0.18";
    if (item.label) item.label.style.opacity = isActive ? "1" : "0";
    if (item.plane) item.plane.style.opacity = isActive ? "1" : "0";
  });

  const current = renderedItems[index];
  showRouteDetails(current.flight, current.color, current.dupInfo);
  updateZoomVisuals();

  // Compute flight animation duration based on path length (4.8s to 7.8s for smoother viewing)
  const totalLen = current.path.getTotalLength() || 200;
  const duration = Math.min(7800, Math.max(4800, totalLen * 16));
  const startTime = performance.now();

  function step(now) {
    const progress = Math.min(1, (now - startTime) / duration);
    positionPlaneAt(current, progress);

    if (progress < 1) {
      animFrameId = requestAnimationFrame(step);
    } else {
      if (current.plane) current.plane.style.opacity = "0";

      if (autoAdvance && timelineMode && renderedItems.length > 1) {
        pauseTimeoutId = setTimeout(() => {
          if (timelineMode) {
            playSingleFlight((index + 1) % renderedItems.length, true);
          }
        }, 1000);
      }
    }
  }

  animFrameId = requestAnimationFrame(step);
}

// Clean overview mode: show only route arcs without planes or overlapping labels
function showAllRoutes() {
  stopTimeline();
  renderedItems.forEach(item => {
    item.path.style.opacity = "0.82";
    if (item.label) item.label.style.opacity = "0";
    if (item.plane) item.plane.style.opacity = "0";
  });
  routeInfo.textContent = "Showing all matching routes. Click any route on the map to inspect flight details.";
  updateZoomVisuals();
}

function updateTimelineButton() {
  timelineToggle.textContent = timelineMode ? "TIMELINE: ON" : "SHOW ALL";
  timelineToggle.style.background = timelineMode ? "#132838" : "#56d9e9";
  timelineToggle.style.color = timelineMode ? "#56d9e9" : "#07131e";
}

timelineToggle.addEventListener("click", () => {
  timelineMode = !timelineMode;
  updateTimelineButton();
  if (timelineMode) {
    playSingleFlight(0, true);
  } else {
    showAllRoutes();
  }
});

function renderMap(filteredFlights) {
  if (!mapReady) return;
  stopTimeline();
  routeLayer.innerHTML = "";
  airportLayer.innerHTML = "";
  planeLayer.innerHTML = "";
  labelLayer.innerHTML = "";
  renderedItems = [];
  drawnAirportNodes = [];

  if (!filteredFlights.length) {
    routeInfo.textContent = "No flights match the current filter.";
    return;
  }

  const chronological = [...filteredFlights].sort((a, b) =>
    String(a.date || "").localeCompare(String(b.date || ""))
  );

  const pairTotals = {};
  const pairSeen = {};
  chronological.forEach(f => {
    const key = [f.from, f.to].sort().join("-");
    pairTotals[key] = (pairTotals[key] || 0) + 1;
  });

  const drawnAirports = new Set();

  chronological.forEach((flight, index) => {
    const key = [flight.from, flight.to].sort().join("-");
    const totalOnRoute = pairTotals[key];
    const orderOnRoute = pairSeen[key] || 0;
    pairSeen[key] = orderOnRoute + 1;

    const offsetPx = totalOnRoute > 1
      ? (orderOnRoute - (totalOnRoute - 1) / 2) * 18
      : 0;
    const dupInfo = totalOnRoute > 1 ? `Flight ${orderOnRoute + 1}/${totalOnRoute} on this route` : "";

    const geometry = getRouteGeometry(flight.from, flight.to, offsetPx);
    if (!geometry || !geometry.path) return;

    const color = getFlightColor(flight, index);
    const fullName = getFullName(flight);
    const initials = getInitials(flight);
    const displayFlightNum = formatFlightNumber(flight.flightNumber);
    const pathId = `flight-route-${index}`;

    const path = svgElement("path", {
      d: geometry.path,
      id: pathId,
      class: "route-path",
      style: `stroke:${color};transition:opacity 0.6s ease;`,
      tabindex: "0",
      role: "button",
      "aria-label": `${fullName}: ${flight.from} to ${flight.to} (${displayFlightNum})`
    });

    // Compact map label (initials + formatted flight number)
    let tagText = null;
    if (geometry.mid) {
      tagText = svgElement("text", {
        x: geometry.mid[0],
        y: geometry.mid[1] - 7,
        "text-anchor": "middle",
        fill: color,
        style: 'font:10px "DM Mono",monospace;paint-order:stroke;stroke:#091824;stroke-width:3px;pointer-events:none;transition:opacity 0.5s ease;'
      });
      tagText.textContent = `${initials} · ${displayFlightNum}`;
      labelLayer.appendChild(tagText);
    }

    const plane = svgElement("text", {
      class: "plane-icon",
      style: `fill:${color};transition:opacity 0.4s ease;pointer-events:none;`,
      "text-anchor": "middle",
      "dominant-baseline": "middle"
    });
    plane.textContent = "✈";
    planeLayer.appendChild(plane);

    const itemIndex = renderedItems.length;
    renderedItems.push({ flight, color, path, label: tagText, plane, dupInfo });

    path.addEventListener("click", () => {
      timelineMode = false;
      updateTimelineButton();
      playSingleFlight(itemIndex, false);
    });

    path.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        path.dispatchEvent(new Event("click"));
      }
    });

    routeLayer.appendChild(path);

    if (!drawnAirports.has(flight.from)) {
      drawAirport(flight.from);
      drawnAirports.add(flight.from);
    }
    if (!drawnAirports.has(flight.to)) {
      drawAirport(flight.to);
      drawnAirports.add(flight.to);
    }
  });

  updateTimelineButton();
  if (timelineMode) {
    playSingleFlight(0, true);
  } else {
    showAllRoutes();
  }
}

function calculateTop(values) {
  const counts = {};
  values.forEach(value => { counts[value] = (counts[value] || 0) + 1; });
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
      <span class="rank-name">${index + 1}. ${escapeHTML(item.name)}</span>
      <span class="rank-count">${item.count}</span>
    </div>
  `).join("");
}

function renderStats(filteredFlights) {
  const routeNames = filteredFlights.map(f => `${f.from} → ${f.to}`);
  const aircraftFamilies = filteredFlights.map(f => getAircraftFamily(f.aircraft));
  const airlineNames = filteredFlights.map(f => f.airline);
  document.getElementById("totalFlights").textContent = filteredFlights.length;
  document.getElementById("totalRoutes").textContent = new Set(routeNames).size;
  document.getElementById("totalAirlines").textContent = new Set(airlineNames).size;
  renderRanking("routeStats", calculateTop(routeNames));
  renderRanking("aircraftStats", calculateTop(aircraftFamilies));
  renderRanking("airlineStats", calculateTop(airlineNames));
}

function renderHistory(filteredFlights) {
  const container = document.getElementById("flightHistory");
  document.getElementById("historyCount").textContent = `${filteredFlights.length} RECORDS`;
  if (!filteredFlights.length) {
    container.innerHTML = `<p class="empty-state">No flights recorded for this filter.</p>`;
    loadMoreBtn.style.display = "none";
    showLessBtn.style.display = "none";
    return;
  }

  const visible = filteredFlights.slice(0, visibleHistoryCount);
  container.innerHTML = visible.map((flight, index) => {
    const airlineCode = getAirlineCode(flight.flightNumber);
    const logoUrl = airlineCode ? `https://images.kiwi.com/airlines/64/${airlineCode}.png` : "";
    const color = getFlightColor(flight, index);
    const fullName = getFullName(flight);
    const cohort = getCohort(flight);
    const displayFlightNum = formatFlightNumber(flight.flightNumber);

    return `
      <article class="flight-card">
        <div style="display:flex;align-items:center;gap:12px;">
          ${logoUrl ? `<img src="${logoUrl}" alt="${escapeHTML(airlineCode)}" onerror="this.style.display='none'" style="width:30px;height:30px;border-radius:6px;background:#fff;padding:2px;object-fit:contain;">` : ""}
          <div>
            <div class="flight-number">
              <span style="display:inline-block;font:10px 'DM Mono',monospace;padding:1px 7px;border:1px solid ${escapeHTML(color)};color:${escapeHTML(color)};border-radius:4px;margin-right:6px;vertical-align:middle;">${escapeHTML(fullName)}</span>
              <span style="display:inline-block;font:10px 'DM Mono',monospace;padding:1px 6px;background:rgba(150,190,215,0.12);color:#9bb6c9;border-radius:4px;margin-right:6px;vertical-align:middle;">${escapeHTML(cohort)}</span>
              ${escapeHTML(displayFlightNum)}
            </div>
            <div class="flight-meta">${escapeHTML(flight.airline)} · ${escapeHTML(flight.aircraft)}</div>
          </div>
        </div>
        <div class="flight-route">
          <strong>${escapeHTML(flight.from)}</strong>
          <span class="line" style="border-top-color:${escapeHTML(color)};"></span>
          <strong>${escapeHTML(flight.to)}</strong>
        </div>
        <div class="flight-date">
          ${escapeHTML(formatDate(flight.date))}
        </div>
      </article>
    `;
  }).join("");

  if (filteredFlights.length > visibleHistoryCount) {
    loadMoreBtn.style.display = "inline-block";
    loadMoreBtn.textContent = `SHOW MORE (${filteredFlights.length - visibleHistoryCount} REMAINING)`;
  } else {
    loadMoreBtn.style.display = "none";
  }

  showLessBtn.style.display = visibleHistoryCount > 6 ? "inline-block" : "none";
}

loadMoreBtn.addEventListener("click", () => {
  visibleHistoryCount += 6;
  renderHistory(getFilteredFlights());
});

showLessBtn.addEventListener("click", () => {
  visibleHistoryCount = 6;
  renderHistory(getFilteredFlights());
});

function renderAll() {
  visibleHistoryCount = 6;
  const filtered = getFilteredFlights();
  renderMap(filtered);
  renderStats(filtered);
  renderHistory(filtered);
}

cohortFilter.addEventListener("change", () => {
  populateTravelerFilter();
  renderAll();
});
travelerFilter.addEventListener("change", renderAll);
yearFilter.addEventListener("change", renderAll);

lookupButton.addEventListener("click", async () => {
  const flightNum = document.getElementById("flightNumber").value.trim();
  if (!flightNum) {
    formMessage.textContent = "Enter a flight number (e.g. MU587) first.";
    formMessage.classList.add("error");
    return;
  }
  formMessage.textContent = "Looking up flight...";
  formMessage.classList.remove("error");
  lookupButton.disabled = true;

  try {
    const res = await fetch(`/api/lookup?flight=${encodeURIComponent(flightNum)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);

    if (data.airline) document.getElementById("airline").value = data.airline;
    if (data.aircraft) document.getElementById("aircraft").value = data.aircraft;
    if (data.from && airports[data.from]) fromInput.value = formatAirportOption(data.from);
    if (data.to && airports[data.to]) toInput.value = formatAirportOption(data.to);

    if (data.source === "airline") {
      formMessage.textContent = `Identified airline (${data.airline}). Please select airports and date.`;
    } else if (data.source === "community") {
      formMessage.textContent = "Auto-filled from IMA community flight history.";
    } else if (data.source === "live") {
      formMessage.textContent = "Auto-filled route from live flight API (your date is preserved).";
    } else {
      formMessage.textContent = "Auto-filled from built-in flight database.";
    }
  } catch (err) {
    formMessage.textContent = err.message;
    formMessage.classList.add("error");
  } finally {
    lookupButton.disabled = false;
  }
});

form.addEventListener("submit", async event => {
  event.preventDefault();
  if (accessRole !== "member") {
    authGate.style.display = "flex";
    return;
  }

  formMessage.textContent = "";
  formMessage.classList.remove("error");

  const fromCode = extractIata(fromInput.value);
  const toCode = extractIata(toInput.value);

  const flight = {
    userName: userNameInput.value,
    cohort: cohortInput.value,
    userColor: userColorInput.value,
    colorManuallyChosen,
    flightNumber: document.getElementById("flightNumber").value,
    airline: document.getElementById("airline").value,
    aircraft: document.getElementById("aircraft").value,
    from: fromCode,
    to: toCode,
    date: document.getElementById("date").value
  };

  if (!airports[fromCode] || !airports[toCode]) {
    formMessage.textContent = "Please choose valid airports from the suggestions.";
    formMessage.classList.add("error");
    return;
  }
  if (fromCode === toCode) {
    formMessage.textContent = "Please choose two different airports.";
    formMessage.classList.add("error");
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = "SAVING...";
  try {
    const response = await fetch("/api/flights", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(flight)
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "Could not save flight.");
    }

    const savedColor = result.userColor || userColorInput.value;
    const savedCohort = cohortInput.value;
    form.reset();
    colorManuallyChosen = false;
    setPickerColor(savedColor);
    cohortInput.value = savedCohort;
    formMessage.textContent = "Flight successfully added to the IMA Low-Res Atlas.";
    await loadFlights();
  } catch (error) {
    formMessage.textContent = error.message;
    formMessage.classList.add("error");
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = 'ADD FLIGHT <span>↗</span>';
  }
});

async function loadAirports() {
  const response = await fetch("/api/airports");
  if (!response.ok) throw new Error("Could not load airport list.");
  airports = await response.json();
  populateAirports();
}

async function loadFlights() {
  const response = await fetch("/api/flights");
  if (!response.ok) throw new Error("Could not load flight records.");
  flights = await response.json();
  populateFilters();
  renderAll();
}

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