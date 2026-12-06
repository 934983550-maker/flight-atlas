import "dotenv/config";
import express from "express";
import fs from "fs";
import { Low } from "lowdb";
import { JSONFile } from "lowdb/node";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const AVIATIONSTACK_KEY = process.env.AVIATIONSTACK_API_KEY || "";
const IMA_PASSCODE = (process.env.IMA_PASSCODE || "IMALOWRES").trim().toUpperCase();

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const adapter = new JSONFile(path.join(__dirname, "db.json"));
const db = new Low(adapter, { flights: [] });
await db.read();
db.data ||= { flights: [] };

// Built-in major hub airports (fallback if local airports.json is unavailable)
const fallbackAirports = {
  ATL: { name: "Hartsfield-Jackson Atlanta", city: "Atlanta", lat: 33.6407, lon: -84.4277, region: "North America" },
  JFK: { name: "New York JFK", city: "New York", lat: 40.6413, lon: -73.7781, region: "North America" },
  EWR: { name: "Newark Liberty", city: "New York", lat: 40.6895, lon: -74.1745, region: "North America" },
  LGA: { name: "New York LaGuardia", city: "New York", lat: 40.7769, lon: -73.874, region: "North America" },
  LAX: { name: "Los Angeles International", city: "Los Angeles", lat: 33.9416, lon: -118.4085, region: "North America" },
  SFO: { name: "San Francisco International", city: "San Francisco", lat: 37.6213, lon: -122.379, region: "North America" },
  ORD: { name: "Chicago O'Hare", city: "Chicago", lat: 41.9742, lon: -87.9073, region: "North America" },
  YYZ: { name: "Toronto Pearson", city: "Toronto", lat: 43.6777, lon: -79.6248, region: "North America" },
  YVR: { name: "Vancouver International", city: "Vancouver", lat: 49.1967, lon: -123.1815, region: "North America" },
  BER: { name: "Berlin Brandenburg", city: "Berlin", lat: 52.3667, lon: 13.5033, region: "Europe" },
  LHR: { name: "London Heathrow", city: "London", lat: 51.47, lon: -0.4543, region: "Europe" },
  CDG: { name: "Paris Charles de Gaulle", city: "Paris", lat: 49.0097, lon: 2.5479, region: "Europe" },
  FRA: { name: "Frankfurt", city: "Frankfurt", lat: 50.0379, lon: 8.5622, region: "Europe" },
  MUC: { name: "Munich", city: "Munich", lat: 48.3538, lon: 11.7861, region: "Europe" },
  AMS: { name: "Amsterdam Schiphol", city: "Amsterdam", lat: 52.3105, lon: 4.7683, region: "Europe" },
  PVG: { name: "Shanghai Pudong", city: "Shanghai", lat: 31.1443, lon: 121.8083, region: "Asia" },
  SHA: { name: "Shanghai Hongqiao", city: "Shanghai", lat: 31.1979, lon: 121.3363, region: "Asia" },
  PEK: { name: "Beijing Capital", city: "Beijing", lat: 40.0799, lon: 116.6031, region: "Asia" },
  HKG: { name: "Hong Kong International", city: "Hong Kong", lat: 22.308, lon: 113.9185, region: "Asia" },
  TPE: { name: "Taipei Taoyuan", city: "Taipei", lat: 25.0797, lon: 121.2342, region: "Asia" },
  SIN: { name: "Singapore Changi", city: "Singapore", lat: 1.3644, lon: 103.9915, region: "Asia" },
  NRT: { name: "Tokyo Narita", city: "Tokyo", lat: 35.772, lon: 140.3929, region: "Asia" },
  HND: { name: "Tokyo Haneda", city: "Tokyo", lat: 35.5494, lon: 139.7798, region: "Asia" },
  ICN: { name: "Seoul Incheon", city: "Seoul", lat: 37.4602, lon: 126.4407, region: "Asia" },
  DXB: { name: "Dubai International", city: "Dubai", lat: 25.2532, lon: 55.3657, region: "Middle East" },
  DOH: { name: "Doha Hamad", city: "Doha", lat: 25.2731, lon: 51.6081, region: "Middle East" },
  SYD: { name: "Sydney Kingsford Smith", city: "Sydney", lat: -33.9399, lon: 151.1753, region: "Oceania" },
  GRU: { name: "Sao Paulo Guarulhos", city: "Sao Paulo", lat: -23.4356, lon: -46.4731, region: "South America" }
};

let airports = { ...fallbackAirports };

function deriveRegion(tz = "", lat = 0, country = "") {
  const middleEastCountries = new Set(["AE", "QA", "SA", "OM", "KW", "BH", "IL", "JO", "LB", "TR"]);
  if (middleEastCountries.has(country)) return "Middle East";
  if (tz.startsWith("Europe/")) return "Europe";
  if (tz.startsWith("Asia/")) return "Asia";
  if (tz.startsWith("Africa/")) return "Africa";
  if (tz.startsWith("Australia/") || tz.startsWith("Pacific/")) return "Oceania";
  if (tz.startsWith("America/")) return lat >= 12 ? "North America" : "South America";
  return "Other";
}

async function loadGlobalAirports() {
  try {
    let raw;
    const localPath = path.join(__dirname, "airports.json");
    if (fs.existsSync(localPath)) {
      raw = JSON.parse(fs.readFileSync(localPath, "utf-8"));
    } else {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const res = await fetch(
        "https://cdn.jsdelivr.net/gh/mwgg/Airports@master/airports.json",
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      raw = await res.json();
    }

    const loaded = { ...fallbackAirports };
    let count = 0;

    for (const item of Object.values(raw)) {
      if (item.iata && /^[A-Z]{3}$/.test(item.iata) && typeof item.lat === "number" && typeof item.lon === "number") {
        loaded[item.iata] = {
          name: item.name || item.iata,
          city: item.city || "",
          country: item.country || "",
          lat: item.lat,
          lon: item.lon,
          region: deriveRegion(item.tz, item.lat, item.country)
        };
        count++;
      }
    }
    airports = loaded;
    console.log(`Loaded ${count} global airports.`);
  } catch (err) {
    console.warn(`Using ${Object.keys(fallbackAirports).length} built-in major airports:`, err.message);
  }
}

await loadGlobalAirports();

// Built-in preset flights covering NYC, Berlin, Shanghai, and major global routes
const FALLBACK_FLIGHTS = {
  SQ318: { airline: "Singapore Airlines", aircraft: "Airbus A350-900", from: "SIN", to: "LHR" },
  SQ024: { airline: "Singapore Airlines", aircraft: "Airbus A350-900ULR", from: "SIN", to: "JFK" },
  SQ023: { airline: "Singapore Airlines", aircraft: "Airbus A350-900ULR", from: "JFK", to: "SIN" },
  BA012: { airline: "British Airways", aircraft: "Airbus A380-800", from: "SIN", to: "LHR" },
  BA117: { airline: "British Airways", aircraft: "Boeing 777-300ER", from: "LHR", to: "JFK" },
  CX840: { airline: "Cathay Pacific", aircraft: "Airbus A350-1000", from: "HKG", to: "JFK" },
  EK355: { airline: "Emirates", aircraft: "Airbus A380-800", from: "SIN", to: "DXB" },
  EK201: { airline: "Emirates", aircraft: "Airbus A380-800", from: "DXB", to: "JFK" },
  NH844: { airline: "All Nippon Airways", aircraft: "Boeing 787-9", from: "SIN", to: "HND" },
  MU568: { airline: "China Eastern Airlines", aircraft: "Airbus A350-900", from: "SIN", to: "PVG" },
  MU587: { airline: "China Eastern Airlines", aircraft: "Boeing 777-300ER", from: "PVG", to: "JFK" },
  MU588: { airline: "China Eastern Airlines", aircraft: "Boeing 777-300ER", from: "JFK", to: "PVG" },
  MU219: { airline: "China Eastern Airlines", aircraft: "Airbus A350-900", from: "PVG", to: "FRA" },
  CA981: { airline: "Air China", aircraft: "Boeing 747-8", from: "PEK", to: "JFK" },
  UA857: { airline: "United Airlines", aircraft: "Boeing 777-300ER", from: "SFO", to: "PVG" },
  UA962: { airline: "United Airlines", aircraft: "Boeing 767-300ER", from: "EWR", to: "BER" },
  UA963: { airline: "United Airlines", aircraft: "Boeing 767-300ER", from: "BER", to: "EWR" },
  DL092: { airline: "Delta Air Lines", aircraft: "Boeing 767-300ER", from: "JFK", to: "BER" },
  DL093: { airline: "Delta Air Lines", aircraft: "Boeing 767-300ER", from: "BER", to: "JFK" },
  LH728: { airline: "Lufthansa", aircraft: "Boeing 747-8", from: "FRA", to: "PVG" },
  LH729: { airline: "Lufthansa", aircraft: "Boeing 747-8", from: "PVG", to: "FRA" },
  LH401: { airline: "Lufthansa", aircraft: "Boeing 747-8", from: "JFK", to: "FRA" },
  AF116: { airline: "Air France", aircraft: "Boeing 777-300ER", from: "CDG", to: "PVG" },
  KL895: { airline: "KLM Royal Dutch Airlines", aircraft: "Boeing 787-9", from: "AMS", to: "PVG" }
};

// Comprehensive IATA airline prefix directory (100+ carriers, including budget & regional airlines)
const AIRLINE_PREFIXES = {
  // North America
  UA: "United Airlines", AA: "American Airlines", DL: "Delta Air Lines",
  B6: "JetBlue Airways", WN: "Southwest Airlines", AS: "Alaska Airlines",
  F9: "Frontier Airlines", NK: "Spirit Airlines", G4: "Allegiant Air",
  SY: "Sun Country Airlines", HA: "Hawaiian Airlines", MX: "Breeze Airways",
  XP: "Avelo Airlines", AC: "Air Canada", WS: "WestJet",
  PD: "Porter Airlines", TS: "Air Transat", F8: "Flair Airlines",
  AM: "Aeromexico", Y4: "Volaris", VB: "Viva Aerobus",

  // Europe
  LH: "Lufthansa", BA: "British Airways", AF: "Air France",
  KL: "KLM Royal Dutch Airlines", LX: "Swiss International Air Lines", OS: "Austrian Airlines",
  SN: "Brussels Airlines", EW: "Eurowings", DE: "Condor",
  "4Y": "Discover Airlines", IB: "Iberia", VY: "Vueling",
  UX: "Air Europa", AZ: "ITA Airways", SK: "Scandinavian Airlines",
  AY: "Finnair", TP: "TAP Air Portugal", EI: "Aer Lingus",
  LO: "LOT Polish Airlines", U2: "easyJet", FR: "Ryanair",
  W6: "Wizz Air", DY: "Norwegian Air Shuttle", HV: "Transavia",
  A3: "Aegean Airlines", BT: "airBaltic", FI: "Icelandair",
  OG: "PLAY", N0: "Norse Atlantic Airways", VS: "Virgin Atlantic",
  LS: "Jet2.com", PC: "Pegasus Airlines", TK: "Turkish Airlines",

  // Asia & Oceania
  SQ: "Singapore Airlines", TR: "Scoot", MU: "China Eastern Airlines",
  CA: "Air China", CZ: "China Southern Airlines", HU: "Hainan Airlines",
  FM: "Shanghai Airlines", HO: "Juneyao Airlines", MF: "XiamenAir",
  "3U": "Sichuan Airlines", "9C": "Spring Airlines", CX: "Cathay Pacific",
  HX: "Hong Kong Airlines", UO: "HK Express", BR: "EVA Air",
  CI: "China Airlines", JX: "STARLUX Airlines", JL: "Japan Airlines",
  NH: "All Nippon Airways", MM: "Peach Aviation", ZG: "ZIPAIR Tokyo",
  KE: "Korean Air", OZ: "Asiana Airlines", "7C": "Jeju Air",
  TW: "T'way Air", TG: "Thai Airways", FD: "Thai AirAsia",
  MH: "Malaysia Airlines", AK: "AirAsia", VN: "Vietnam Airlines",
  GA: "Garuda Indonesia", AI: "Air India", "6E": "IndiGo",
  QF: "Qantas", JQ: "Jetstar Airways", VA: "Virgin Australia",
  NZ: "Air New Zealand",

  // Middle East & Latin America
  EK: "Emirates", QR: "Qatar Airways", EY: "Etihad Airways",
  SV: "Saudia", LA: "LATAM Airlines", AV: "Avianca",
  CM: "Copa Airlines", G3: "GOL Linhas Aereas", AD: "Azul Brazilian Airlines"
};

const ROUTE_COLORS = [
  "#56d9e9", "#ff7eb6", "#ffd166", "#7bf1a8", "#b388ff", "#ff9f68", "#4cc9f0", "#ff6b6b"
];

function getUserColor(seed) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = seed.charCodeAt(i) + ((hash << 5) - hash);
  }
  return ROUTE_COLORS[Math.abs(hash) % ROUTE_COLORS.length];
}

function clean(value) {
  return String(value ?? "").trim().slice(0, 100);
}

function extractIata(value) {
  const match = clean(value).toUpperCase().match(/^([A-Z]{3})\b/);
  return match ? match[1] : clean(value).toUpperCase();
}

function topThree(values) {
  const counts = {};
  values.forEach(value => {
    counts[value] = (counts[value] || 0) + 1;
  });
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name, count]) => ({ name, count }));
}

// Verify IMA Low-Res community passcode
app.post("/api/verify-code", (req, res) => {
  const code = clean(req.body.code).toUpperCase();
  if (code === IMA_PASSCODE) {
    return res.json({ ok: true });
  }
  res.status(401).json({ error: "Invalid IMA access code. Try again or enter Guest Preview." });
});

// 3-tier flight lookup (preserves user-selected date and handles codeshares)
app.get("/api/lookup", async (req, res) => {
  const code = clean(req.query.flight).toUpperCase().replace(/\s+/g, "");
  if (!code) {
    return res.status(400).json({ error: "Please enter a flight number first." });
  }

  const prefix = code.slice(0, 2);

  // Tier 1: Search community flight history in db.json
  const historyMatch = [...db.data.flights]
    .reverse()
    .find(f => String(f.flightNumber || "").toUpperCase().replace(/\s+/g, "") === code);

  if (historyMatch) {
    return res.json({
      source: "community",
      airline: historyMatch.airline,
      aircraft: historyMatch.aircraft,
      from: historyMatch.from,
      to: historyMatch.to
    });
  }

  // Tier 2: Query live AviationStack API (prioritize operating carrier over codeshares)
  if (AVIATIONSTACK_KEY) {
    try {
      const apiUrl = `http://api.aviationstack.com/v1/flights?access_key=${encodeURIComponent(AVIATIONSTACK_KEY)}&flight_iata=${encodeURIComponent(code)}`;
      const apiRes = await fetch(apiUrl);
      const data = await apiRes.json();
      const list = Array.isArray(data?.data) ? data.data : [];

      const match =
        list.find(item => item.airline?.iata?.toUpperCase() === prefix && !item.flight?.codeshared) ||
        list.find(item => item.airline?.iata?.toUpperCase() === prefix) ||
        list.find(item => !item.flight?.codeshared) ||
        list[0];

      if (match) {
        const matchedIata = match.airline?.iata?.toUpperCase();
        const resolvedAirline =
          matchedIata === prefix
            ? (match.airline?.name || AIRLINE_PREFIXES[prefix] || "")
            : (AIRLINE_PREFIXES[prefix] || match.airline?.name || "");

        return res.json({
          source: "live",
          airline: resolvedAirline,
          aircraft: match.aircraft?.iata || match.aircraft?.icao || "",
          from: match.departure?.iata || "",
          to: match.arrival?.iata || ""
        });
      }
    } catch (err) {
      console.error("Flight API lookup failed:", err.message);
    }
  }

  // Tier 2.5: Check built-in preset routes
  if (FALLBACK_FLIGHTS[code]) {
    return res.json({ source: "preset", ...FALLBACK_FLIGHTS[code] });
  }

  // Tier 3: Identify airline by 2-letter IATA prefix
  if (AIRLINE_PREFIXES[prefix]) {
    return res.json({
      source: "airline",
      airline: AIRLINE_PREFIXES[prefix]
    });
  }

  res.status(404).json({
    error: "Flight not found in live schedule. Please enter the details manually."
  });
});

app.get("/api/airports", (req, res) => {
  res.json(airports);
});

app.get("/api/flights", (req, res) => {
  res.json([...db.data.flights].reverse());
});

app.post("/api/flights", async (req, res) => {
  const userName = clean(req.body.userName) || "Traveler";
  const cohort = clean(req.body.cohort) || "Cohort G · Guava";
  const rawColor = clean(req.body.userColor);
  const userColor = /^#[0-9a-fA-F]{6}$/.test(rawColor)
    ? rawColor
    : getUserColor(userName.toLowerCase());

  const rawFlightNumber = clean(req.body.flightNumber).toUpperCase().replace(/\s+/g, "");
  const flightMatch = rawFlightNumber.match(/^([A-Z0-9]{2})(\d+[A-Z]?)$/);
  const flightNumber = flightMatch ? `${flightMatch[1]} ${flightMatch[2]}` : rawFlightNumber;
  const airline = clean(req.body.airline);
  const aircraft = clean(req.body.aircraft);
  const from = extractIata(req.body.from);
  const to = extractIata(req.body.to);
  const date = clean(req.body.date);

  if (!flightNumber || !airline || !aircraft || !from || !to || !date) {
    return res.status(400).json({ error: "Please complete all fields." });
  }
  if (!airports[from] || !airports[to]) {
    return res.status(400).json({ error: "Please select valid 3-letter IATA airports from the list." });
  }
  if (from === to) {
    return res.status(400).json({ error: "Choose two different airports." });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00`))) {
    return res.status(400).json({ error: "Please enter a valid date." });
  }

  const flight = {
    id: Date.now().toString(),
    flightNumber,
    airline,
    aircraft,
    from,
    to,
    date,
    userName,
    cohort,
    userColor,
    createdAt: new Date().toISOString()
  };

  db.data.flights.push(flight);
  await db.write();
  res.status(201).json(flight);
});

app.get("/api/stats", (req, res) => {
  const flights = db.data.flights;
  res.json({
    totalFlights: flights.length,
    totalRoutes: new Set(flights.map(f => `${f.from}-${f.to}`)).size,
    totalAirlines: new Set(flights.map(f => f.airline)).size,
    routes: topThree(flights.map(f => `${f.from} → ${f.to}`)),
    aircraft: topThree(flights.map(f => f.aircraft)),
    airlines: topThree(flights.map(f => f.airline))
  });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Flight Atlas running on port ${PORT}`);
});