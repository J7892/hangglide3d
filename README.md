# XC Sky Race 3D

A first-person 3D WebGL hang gliding and paragliding cross-country soaring simulator built with Three.js (zero-build static ES modules), adapted from [XC Sky Race](https://github.com/J7892/hangglide).

## Play Online

- **Live:** https://hangglide3d.jameskeller.ca
- **Mobile / PWA:** Installable as a fullscreen landscape Home Screen web app on iOS and Android (`manifest.webmanifest` + `sw.js`).

## Run Locally

Because the game uses ES modules, serve it from a local web server:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000 in a browser.

## Courses & Routes

- **5 Procedural Courses** (ordered Easy → Expert, with tall cross-valley mountain ridges, carved saddle passes, and multi-race series on Alpine Ridge):
  1. **Alpine Ridge** *(Easy — Single, 3-, 4-, 5-Race, or Endless Series)*
  2. **Desert Race** *(Easy–Med)*
  3. **Lake Crossing** *(Medium)*
  4. **Alpine Grand Tour** *(Hard)*
  5. **Desert Distance** *(Expert)*
- **Random Course** — generate a fresh procedural course on demand.
- **4 Real-World Soaring Sites** (real DEM topography, satellite imagery, live WGS84 GPS coordinates, launch windsocks, and calm ambient NPC gliders):
  - **Mount 7, Golden BC** *(Columbia Valley XC — 31.5 × 31.5 km)*
  - **Mont-Saint-Pierre, QC** *(Gaspé coastal cliffs)*
  - **Lake Annecy, France** *(Col de la Forclaz)*
  - **Babadağ, Ölüdeniz Turkey** *(1,943 m summit to Belcekız Beach)*
- **5 3D City Sites** (OpenStreetMap 3D skylines + custom 3D landmarks with collision volumes):
  - **CN Tower, Toronto** *(EdgeWalk launch + open-roof Rogers Centre / SkyDome with landable turf & ballpark organ "Charge!" fanfare)*
  - **Empire State, New York** *(86th floor launch + Statue of Liberty)*
  - **Eiffel Tower, Paris** *(summit deck launch; open lower arch)*
  - **Corcovado, Rio de Janeiro** *(Christ the Redeemer to Sugarloaf & Copacabana Beach)*
  - **Calgary Tower, Calgary** *(downtown Bow Valley + distant snow-capped Rocky Mountains horizon)*
- **Routes:** **Out & Return**, **Out to Goal**, **FAI Triangle** (real-world & 3D city sites), and **Free Flight**.

## Gliders & Glider Workshop

- **Hang Glider** — 25 MPH trim, 49 MPH top, 12:1 best glide.
- **Paraglider** — 19 MPH trim, 33 MPH top, 10:1 best glide, tighter turns, +12% thermal climb.
- **Glider Workshop (`workshop.html`)** — Accessible from the Main Menu (and top toolbar). Create custom hang gliders or paragliders with validated aerodynamic speed polars, interactive SVG polar graph with hover readouts and comparisons, custom 3D sail/trim colors (shown in FPV, Chase Cam, and Network 2P), and `.glider.json` import/export compatible with the 2D XC Sky Race Workshop.

## Flight Physics, Weather & Instruments

- **Realistic Soaring & Wind:** Altitude wind gradient, spatial/temporal gusts, headwind speed-to-fly physics, zero lift over water (lakes, bays, and oceans), sun-facing/sector-aware thermals on real sites, and thermal wing-tip bumps.
- **Mountain Ridges & Hazards:** Slope-gradient windward ridge lift, dependable pre-ridge & pre-lake thermals, **lee-side mountain rotor turbulence** with subtle wing-roll tugs and `LEE SINK — TURBULENCE` warning in Moderate/Strong wind (non-Vario mode), purple sink zones, desert dust devils, and storm clouds with static charge and 3D lightning (procedural/random courses only).
- **Lighting & Atmosphere:** **Midday** and **Golden Hour** lighting, cloudbase mist, high-speed wind streaks, glider ground shadow on approach, and touchdown scoring (`BULLSEYE!`, `SMOOTH LANDING!`, `SOFT FLARE LANDING`, `SOLID LANDING`, `FIRM TOUCHDOWN`, plus `HOME RUN!` on the Rogers Centre field).
- **Vario Mode:** Hides thermal/sink visuals, VSI bar, and `LEE SINK`/`RIDGE LIFT` text cues — fly by variometer audio beeps, wing feel, and soaring birds (2 staggered birds per thermal on procedural/random courses; 3-bird kettles on real/city sites).
- **Flight Instruments:** Top-down **Mini XC Map** (`Tab` on desktop, `MAP: ON/OFF` in Flight Options on mobile) with live breadcrumb trail and satellite backdrop, XCSoar-style **Thermal Assist** circling radar, heading compass tape, wind vector dial, and live WGS84 GPS readout.

## Controls

- **Keyboard:** `←`/`→` Bank & Turn · `↑`/`↓` Dive & Flare (Inverted default, toggleable to Standard) · `W`/`A`/`S`/`D` or mouse drag to look around (full 360° orbit in Chase Cam) · `SPACE` Launch / Pause · `V` FPV / Chase Cam · `TAB` XC Map · `T` Trim (Set Speed mode) · `X` Sim Speed · `F` Full Screen · `M` Mute.
- **Control Modes:** **Classic** or **Set Speed** (`localStorage` persists Conditions & Controls preferences).
- **Bluetooth Gamepad:** Analog Left Stick (bank & pitch), Right Stick (look around), haptic rumble for stall buffet / rotor / static charge, plus menu navigation and quick-action buttons.
- **Mobile / Touch:** Landscape-only virtual analog thumbstick (configurable **Right** or **Left** side, with mirrored `TRIM` and `GO` buttons), drag sky to look around, floating `⏸` / `CAM` / `☰` controls, and compact 3×3 Flight Options drawer.

## Game Modes & Multiplayer

- **1P Elapsed Time** (solo, with multi-race series support on Alpine Ridge)
- **1P vs Computer** (**Club**, **Sport**, or **Comp** AI pilot flying the same wing & physics with pass routing)
- **2P Turn Match-Up** (pass-and-play with distance tie-break on DNF)
- **Network 2P Race** (4-character room code over internet via Cloudflare Workers + Durable Objects WebSocket relay in `relay/`, with PeerJS WebRTC fallback; personalized `YOU WIN` / `YOU LOSE` results, DNF distance tie-break, series scoreboard, host-only advance, and 8-second result screen)

## Data & Credits

- Built with [Three.js](https://threejs.org/) and Web Audio API.
- Real-world terrain elevation: **AWS Terrain Tiles** (Terrarium DEM).
- Satellite imagery: **Esri World Imagery**.
- 3D city building footprints: **OpenStreetMap** contributors.
