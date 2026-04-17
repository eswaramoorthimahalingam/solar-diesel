# Solar-Diesel Pump Dispatch

This folder turns the thesis PDF into a deployable static simulation for an AI-based solar-diesel hybrid water pumping system.

## Run Locally

Recommended manual prototype run:

```powershell
.\run-local.ps1
```

Or double-click:

```text
run-local.bat
```

Then use:

```text
http://localhost:8000/
```

Keep the terminal window open while testing. Press `Ctrl+C` to stop the local server.

If the server was started in the background, stop it with:

```powershell
.\stop-local.ps1
```

Or double-click:

```text
stop-local.bat
```

You can also open `index.html` directly in a browser. No build step is required.

## Manual Model Training

The prototype can train a local PV reference model in the browser.

1. Keep `MPPT controller` set to `ANFIS reference model`.
2. Paste CSV rows into `Manual PV Model`.
3. Use this column order:

```text
irradiance_w_m2,temperature_c,max_power_w
```

4. Click `Train Model`.
5. Click `Run Day`.

The trained model is saved in browser storage and reused on the next local run. Click `Use Built-In Model` to clear it.

## What is included

- `index.html` - static browser app
- `styles.css` - responsive UI styling
- `app.js` - PV, battery, VSDG, pump, MPPT, and fuzzy EMC simulation logic
- `assets/system-diagram.png` - local diagram rendered from the thesis PDF
- `output/analysis-report.md` - extracted project analysis, design constants, assumptions, and deployment notes

## Thesis-derived defaults

- PV array: 18 x 360 Wp modules, 6.48 kWp total
- Pump: 5 HP DC submersible, 4.386 kW motor load, 3600 rpm rated speed
- Battery bank: 12 x 12 V 300 Ah lead-acid batteries, arranged as 4 series x 3 parallel
- VSDG: 6 kW variable-speed DC generator, 2300 to 2900 rpm
- EMC thresholds: PV low/medium/high at 0-2160 W, 2160-4320 W, 4320-6480 W; SOC low/medium/high at 0-20%, 20-80%, 80-100%

## Deploy

Upload the folder contents to any static host, such as Netlify, Vercel static output, GitHub Pages, Apache, Nginx, or local intranet hosting. The app has no external runtime dependencies.
# solar-diesel
