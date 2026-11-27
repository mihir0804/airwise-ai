# AirWise AI

An environmental atlas for households navigating urban smog. Start in Earth Experience, select a city, check My Environment for source times, then use Daily Plan or the copilot to explore a routine. Compare & Insights aligns locations by time. Indoor Air estimates room filtration requirements. Impact separates inhaled particle mass from travel and household emissions.

## Run on Windows or macOS/Linux

Use Node.js 22 or newer. No npm package installation is required.

```
npm start
```

Open http://127.0.0.1:5173. For Gemini, copy .env.example to .env, set GEMINI_API_KEY and GEMINI_MODEL to credentials and a model available to your Google AI account, then run:

```
node --env-file=.env server.mjs
```

Set secrets in the deployed runtime for hosted use. A Gemini subscription in an IDE does not configure the server. Without server credentials, the copilot identifies its rules-based answers. See DATA_SOURCES.md for provider licensing, modelling assumptions, and source attribution. See public/earth/SOURCES.txt for imagery and map credits.

## Verification and deployment

```
npm test
npm run build
```

The build emits dist/server/index.js, a self-contained Web Worker ES module. A Node host can run server.mjs directly with PORT and HOST configured. Use HTTPS for geolocation and secure contexts. The server applies input limits, same-origin checks, timeouts, per-process throttling and a bounded cache. Multi-instance production deployments require shared quota management and monitoring. Preferences are stored on the user's device. Use Profile & privacy to export or clear them.

## Coverage and limitations

| Module | Implemented and checked | Remaining verification or scope |
|---|---|---|
| Earth | WebGL globe, Canvas fallback, six scales, real boundaries, location markers, seven selectable metrics. Four geometry and boundary tests. | Local canopy uses map tiles and a coordinate grid. No street-level air sensor coverage is inferred. Device/GPU profiling pending. |
| Environmental data | Hourly Open-Meteo model fetch, null handling, time alignment, cache and partial outages. | Check each provider in the deployed Inspector. Network availability varies. |
| AQI | Published Open-Meteo US index, independent PM2.5 breakpoint test and CPCB-method estimate with completeness checks. | US multi-pollutant index is provider-supplied. India values are model estimates. |
| Location | Geocoding, shortcuts, GPS on request, coordinates, saved cities and home. | GPS requires permission and a secure origin. |
| Compare | Add, remove and reorder cities, aligned forecast trajectories and comparable units. Alignment fixtures passed. | Live comparisons require matching model hours. |
| Daily plan | Activity-specific deterministic ranking, time-of-day filters and calendar export. Missing data reduces coverage. | Ranking is a planning heuristic. |
| Copilot | Server-side Gemini adapter, local guidance, contextual history, opt-in settings. Mocked provider tests. | Live Gemini verification requires account credentials and model. |
| Indoor air | Room volume, CADR, ACH, infiltration and particle assumptions. Calculation fixtures passed. | Indoor estimates depend on inputs. |
| Impact | Separate exposure, travel and energy calculations with editable assumptions. | Reference factors are illustrative and dated. Use appropriate local factors. |
| Profile | Device-local preferences, export, motion and appearance controls. | Cross-device accounts are outside this build. |
| Inspector | Twelve runnable system checks with distinct failure, skipped and unconfigured states. | Connectivity checks reflect the host and moment of the run. |
| Deployment | Node entry point, Worker build, health API and environment example. | Operational load, full accessibility audit, mobile device testing and third-party security review pending. |

## Cinematic Earth journey

Enter Earth Experience and scroll over the scene to descend. Reverse the wheel or swipe in the opposite direction to return to orbit. The slider and six labelled stage buttons provide direct keyboard and touch access. Use Exit journey to return to the environmental workspace. Select a destination by name or coordinates, or use Explore My Location to request the device position. The featured city is a starting point. Device coordinates are used only following your location request.

The camera, destination marker and local map share a geographic centre. Geographic labels depend on available source coverage. The local map shows real cartography, with hillshading derived from Mapzen Terrarium elevation tiles when available. Elevation shading represents surface relief. There is no live cloud layer or individual building-height reconstruction. The globe's satellite mosaic is historical and its lighting is illustrative.

At continental, country and regional stages a stationary camera can retrieve a forecast at the labelled geographic anchor when available. These are point samples from a model. The destination readout remains tied to the selected coordinates, pollutant layer, AQI standard and model hour. The telemetry is not a measurement from a device in the user's street.
