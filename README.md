# Hang Glider 3D

A first-person 3D WebGL soaring game built with Three.js, adapted from the classic desert Hang Glider game.

## Play Online

Live on GitHub Pages: https://j7892.github.io/hangglide3d/

## Run Locally

Because the game uses ES modules, serve it from a local web server:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000 in a browser.

## Features

- **First-person 3D cockpits** for both **Hang Glider** (12:1 glide, 25–49 MPH) and **Paraglider** (10:1 glide, 15–33 MPH, tighter turns, +12% thermal climb), plus a **3rd-person Chase Camera** toggle (`V`).
- **3D Soaring & Weather:** Cylindrical thermals with core lift, cloud streets, storm clouds with static charge and 3D lightning, windward mountain ridge lift, purple sink zones, and desert dust devils.
- **Vario Mode:** Audio-only variometer beeps and 3D circling soaring birds marking thermals.
- **Controls:** Classic or Set Speed (`T` to return to trim), keyboard (`←/→/↑/↓` or `WASD`), mouse-drag / `Q`/`E` look-around, and mobile touch controls.
- **Modes:** 1P Elapsed Time (3-Race Series or Endless), 2P Turn Match-Up, and Network 2P P2P Race (PeerJS).
