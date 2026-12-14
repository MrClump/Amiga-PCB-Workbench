# Amiga PCB Prowler OTG

An offline, browser-based Amiga PCB inspection tool for component, pad and electrical-net tracing. The current bundled board dataset is the **Amiga 600 Rev 2A**.

## Run

1. Extract the release archive.
2. Open `index.html` in a modern browser.
3. No web server, network connection or installation is required.

The project is designed to run locally on desktop and touch devices. Browser behaviour can vary; pinch-to-zoom and touch panning are implemented for the PCB viewport.

## Main features

- Search components, pin functions and PCB net identifiers.
- Select a pad or copper track to highlight its complete connected route and list connected pads and vias.
- Click a connected pad in the right-hand list to centre it in the viewport without changing zoom; the viewer switches PCB side when necessary.
- The originating pad or track gently pulses so the starting point remains identifiable within a large highlighted net.
- Switch between top and bottom PCB sides.
- Optionally show highlighted geometry from the opposite side.
- GND reverse-side geometry uses a muted amber treatment to distinguish it from the visible side.
- Choose green, black or white PCB presentation.
- Zoom and pan using toolbar controls, mouse/wheel or touch gestures.
- Open the data-quality report from the application header.

## Documentation

- [Changelog](CHANGELOG.md) — consolidated release history.
- [Testing and regression evidence](docs/testing/) — retained reports from previous releases.
- [Architecture notes](docs/architecture/ARCHITECTURE.md) — engine and board-data separation.

The application header also provides direct links to this README, the changelog and the data-quality report.

## Project layout

- `index.html` — application shell.
- `css/` — interface and board styling.
- `js/` — generic explorer engine.
- `data/a600-rev2a/` — Amiga 600 Rev 2A board artwork, pad/trace/component data and board adapter.
- `data-quality.html` — board data-quality report.
- `docs/` — supporting project documentation and test evidence.

## Electrical data

The displayed connectivity is derived from the bundled board dataset. Visual highlighting follows those net records; it does not independently prove the physical correctness of every board connection. The data-quality report documents known dataset diagnostics.

## Release discipline

Each release should update this consolidated README and changelog. Supporting test reports and architecture material belong under `docs/`, not as version-specific files cluttering the project root. Board artwork and connectivity data should only change when explicitly required and verified.
