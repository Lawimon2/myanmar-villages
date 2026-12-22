# Myanmar Villages

A fast, mobile-friendly search for **every administrative place in Myanmar** — villages, village
tracts, towns, wards, townships, districts and states/regions — in **English and Myanmar**.

**Live site:** https://Lawimon2.github.io/myanmar-villages/

## Features

- **Live search from the first keystroke** across all 91,141 places, in English *or* Myanmar script,
  or by P-Code.
- **Full administrative address** on every record, e.g.
  *Taung Pauk Village, Seik Ka Lay Village Tract, Kyainseikgyi Township, Hpa-An District, Kayin State, Myanmar*
  — with the Myanmar-script equivalent, and every level clickable.
- **Coordinates and a Google Maps link** for the villages MIMU records them for (55,906 of 72,571).
- **Browse** by State/Region → District → Township → Village tract → Village.
- Dark mode, keyboard navigation (`/` to focus search, `↑ ↓` to move, `Enter` to open),
  shareable links for every place, copy buttons for the address and coordinates.
- No build step, no framework, no tracking. Plain HTML/CSS/JS on GitHub Pages.

## Coverage

| Level | Count |
|---|---:|
| States / Regions | 18 |
| Districts (incl. 5 Self-Administered Zones) | 87 |
| Townships | 358 |
| Towns | 536 |
| Village tracts | 14,047 |
| Wards | 3,524 |
| **Villages** | **72,571** |

## Project layout

```
index.html            single page
assets/styles.css     styling (light + dark)
assets/app.js         search, routing, rendering
data/places.json      the whole dataset (6.9 MB, ~1.7 MB gzipped over the wire)
```

`data/places.json` is a compact columnar structure — each level is an array of arrays, and children
point at their parent by array index, which keeps the payload small enough to load once and then
search entirely in the browser with no server.

## Data source & licence

Place data © **Myanmar Information Management Unit (MIMU)** — *Myanmar P-Codes Release 9.7,
January 2026 (Countrywide)*. Place names come from the **General Administration Department (GAD)**,
Ministry of Home Affairs, Myanmar; romanisation by MIMU (Naga Self-Administered Zone names were
transliterated by a Naga linguistic specialist).

- Official source: https://themimu.info/place-codes
- MIMU products are **not for sale and not for commercial use**; free to use with attribution to MIMU.
- The names shown and the designations used do not imply official endorsement or acceptance by the
  United Nations.

The site code itself is MIT-licensed; the MIMU data retains MIMU's own terms above.
