# Pitch & Parry — Solo Flesh and Blood AI Companion

A solo tabletop companion app for **Flesh and Blood TCG** supporting **Silver Age (SAGE)** and **Classic Constructed (CC)** formats against **28 AI heroes** with official card imagery and click-to-zoom card inspection.

## Getting Started

```bash
npm install
npm run dev
```

## Production Build

```bash
npm run build
npm run preview
```

## Project Structure

```text
PitchAndParry/
├── index.html              # Semantic layout & native <dialog> card inspector
├── vite.config.js          # Vite + Tailwind CSS v4 config
├── package.json
└── src/
    ├── main.js             # Entry point & UI bindings
    ├── style.css           # Tailwind theme, animations, dialog & card styles
    ├── state.js            # Match state, undo history & inspect cache
    ├── cards.js            # Card & hero renderers + zoom dialog controller
    ├── engine.js           # AI turn engine, blocking heuristics & combat chain
    ├── render.js           # Setup gallery, HUD, combat chain & log views
    └── data/
        ├── heroes.json     # 28 heroes, weapons, equipment & card pools
        └── fallbackArt.js  # Offline SVG artwork fallbacks
```
