# Flight Atlas ✈

An interactive flight memory map built exclusively for the **IMA Low-Res** community across **New York, Berlin, and Shanghai**.

Flight Atlas visualizes how students, alumni, and faculty travel between residencies and home cities worldwide—turning shared flight logs into a living community archive.

**Live Atlas:** [flight-atlas-production.up.railway.app](https://flight-atlas-production.up.railway.app)

---

## How to Use

1. **Enter the Atlas:** Open the live link and enter the **IMA community passcode** to log flights, or select **Guest Preview** for read-only exploration.
2. **Log Your Journey:** Enter your full name, select your cohort (`Cohort G · Guava`, `Cohort F · Fungi`, `Alumni`, or `Faculty / Staff`), and pick a signature route color (automatically remembered for your future entries).
3. **Auto-Fill or Search:** Type your flight number and click **AUTO-FILL** to populate airline and route details, or search from 7,900+ global airports.
4. **Explore Overlapping Skies:** Use the residency shortcuts (`ALL`, `→ NYC`, `→ BERLIN`, `→ SHANGHAI`) or filter by **Cohort**, **Traveler**, and **Year**.

---

## Key Features

* **Residency Hub Views:** One-click city-level filters that aggregate multi-airport hubs (`JFK / EWR / LGA` for NYC, `BER` for Berlin, and `PVG / SHA` for Shanghai).
* **Cascading Community Filters:** Selecting a specific cohort dynamically narrows down the traveler list to members of that group.
* **Timeline & Clean Overview Modes:** Watch flights animate chronologically one landing at a time (`TIMELINE: ON`), or switch to `SHOW ALL` for a minimalist view of pure glowing arcs.
* **Interactive World Map:** Built with D3.js and TopoJSON, featuring smooth pan/zoom, level-of-detail airport labels, and click-to-inspect route details.
* **Consistent Traveler Colors:** Each member keeps a unified color across map routes and history cards, with automatic contrast brightening for dark-map legibility.

---

## Tech Stack

* **Frontend:** Vanilla JavaScript, HTML5/CSS3, D3.js v7, TopoJSON
* **Backend & Hosting:** Node.js, Express, LowDB, hosted on Railway

---

## Credits

**Flight Atlas** · Created by **Taixi Wang** for the IMA Low-Res Community.
