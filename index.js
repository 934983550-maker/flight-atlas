
import express from "express";
import { Low } from "lowdb";
import { JSONFile } from "lowdb/node";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// Railway provides PORT automatically.
// When running locally, the app uses port 3000.
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const adapter = new JSONFile(path.join(__dirname, "db.json"));
const db = new Low(adapter, { flights: [] });

await db.read();
db.data ||= { flights: [] };

const airports = {
  SIN: { name: "Singapore Changi", lat: 1.3644, lon: 103.9915 },
  HKG: { name: "Hong Kong International", lat: 22.308, lon: 113.9185 },
  PVG: { name: "Shanghai Pudong", lat: 31.1443, lon: 121.8083 },
  SHA: { name: "Shanghai Hongqiao", lat: 31.1979, lon: 121.3363 },
  PEK: { name: "Beijing Capital", lat: 40.0799, lon: 116.6031 },
  PKX: { name: "Beijing Daxing", lat: 39.5098, lon: 116.4105 },
  CAN: { name: "Guangzhou Baiyun", lat: 23.3924, lon: 113.2988 },
  SZX: { name: "Shenzhen Bao'an", lat: 22.6393, lon: 113.8107 },
  WUH: { name: "Wuhan Tianhe", lat: 30.7838, lon: 114.2081 },
  CTU: { name: "Chengdu Shuangliu", lat: 30.5785, lon: 103.9471 },
  TFU: { name: "Chengdu Tianfu", lat: 30.3125, lon: 104.4414 },
  NRT: { name: "Tokyo Narita", lat: 35.772, lon: 140.3929 },
  HND: { name: "Tokyo Haneda", lat: 35.5494, lon: 139.7798 },
  KIX: { name: "Osaka Kansai", lat: 34.4347, lon: 135.244 },
  ICN: { name: "Seoul Incheon", lat: 37.4602, lon: 126.4407 },
  TPE: { name: "Taipei Taoyuan", lat: 25.0797, lon: 121.2342 },
  BKK: { name: "Bangkok Suvarnabhumi", lat: 13.69, lon: 100.7501 },
  KUL: { name: "Kuala Lumpur", lat: 2.7456, lon: 101.7072 },
  CGK: { name: "Jakarta Soekarno-Hatta", lat: -6.1256, lon: 106.6559 },
  DPS: { name: "Bali Ngurah Rai", lat: -8.7482, lon: 115.1672 },
  MNL: { name: "Manila Ninoy Aquino", lat: 14.5086, lon: 121.0198 },
  SYD: { name: "Sydney Kingsford Smith", lat: -33.9399, lon: 151.1753 },
  MEL: { name: "Melbourne", lat: -37.6733, lon: 144.8433 },
  LHR: { name: "London Heathrow", lat: 51.47, lon: -0.4543 },
  CDG: { name: "Paris Charles de Gaulle", lat: 49.0097, lon: 2.5479 },
  FRA: { name: "Frankfurt", lat: 50.0379, lon: 8.5622 },
  AMS: { name: "Amsterdam Schiphol", lat: 52.3105, lon: 4.7683 },
  DXB: { name: "Dubai International", lat: 25.2532, lon: 55.3657 },
  DOH: { name: "Doha Hamad", lat: 25.2731, lon: 51.6081 },
  JFK: { name: "New York JFK", lat: 40.6413, lon: -73.7781 },
  EWR: { name: "Newark", lat: 40.6895, lon: -74.1745 },
  LAX: { name: "Los Angeles", lat: 33.9416, lon: -118.4085 },
  SFO: { name: "San Francisco", lat: 37.6213, lon: -122.379 },
  SEA: { name: "Seattle Tacoma", lat: 47.4502, lon: -122.3088 },
  ORD: { name: "Chicago O'Hare", lat: 41.9742, lon: -87.9073 },
  YYZ: { name: "Toronto Pearson", lat: 43.6777, lon: -79.6248 },
  YVR: { name: "Vancouver", lat: 49.1967, lon: -123.1815 },
  GRU: { name: "Sao Paulo Guarulhos", lat: -23.4356, lon: -46.4731 },
  DEL: { name: "Delhi", lat: 28.5562, lon: 77.1 },
  BOM: { name: "Mumbai", lat: 19.0896, lon: 72.8656 },
  IST: { name: "Istanbul", lat: 41.2753, lon: 28.7519 },
  ZRH: { name: "Zurich", lat: 47.4581, lon: 8.5555 },
  MUC: { name: "Munich", lat: 48.3538, lon: 11.7861 },
  MAD: { name: "Madrid", lat: 40.4983, lon: -3.5676 },
  FCO: { name: "Rome Fiumicino", lat: 41.8003, lon: 12.2389 }
};

function clean(value) {
  return String(value ?? "").trim().slice(0, 100);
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

app.get("/api/airports", (req, res) => {
  res.json(airports);
});

app.get("/api/flights", (req, res) => {
  res.json([...db.data.flights].reverse());
});

app.post("/api/flights", async (req, res) => {
  const flightNumber = clean(req.body.flightNumber).toUpperCase();
  const airline = clean(req.body.airline);
  const aircraft = clean(req.body.aircraft);
  const from = clean(req.body.from).toUpperCase();
  const to = clean(req.body.to).toUpperCase();
  const date = clean(req.body.date);

  if (!flightNumber || !airline || !aircraft || !from || !to || !date) {
    return res.status(400).json({ error: "Please complete all fields." });
  }

  if (!airports[from] || !airports[to]) {
    return res.status(400).json({ error: "Please select valid airports." });
  }

  if (from === to) {
    return res.status(400).json({ error: "Choose two different airports." });
  }

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    Number.isNaN(Date.parse(`${date}T00:00:00`))
  ) {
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

// Listen on all network interfaces so Railway can access the app.
app.listen(PORT, "0.0.0.0", () => {
  console.log(`Flight Atlas running on port ${PORT}`);
});
