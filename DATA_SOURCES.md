# AirWise data and calculations

## Outdoor air and weather

The app requests Open-Meteo air-quality and weather fields for the selected coordinates. Both are gridded models. For each displayed hour, the API joins Unix timestamps from both services, rejects missing or unexpected concentration and weather units, preserves null values, and returns the provider’s time zone and grid point. The first row represents the model hour covering the request time. The 24-hour planner includes that hour and up to 23 following hours. Values describe the grid cell covering the location. They do not establish local pollution sources or roadside, indoor or personal exposure.

Air-quality attribution: CAMS global atmospheric composition forecasts / CAMS European air quality forecasts, distributed by Open-Meteo. Weather attribution: Open-Meteo and its underlying forecast providers. Geocoding: Open-Meteo / GeoNames.

- https://open-meteo.com/en/docs/air-quality-api
- https://open-meteo.com/en/docs
- https://open-meteo.com/en/docs/geocoding-api
- https://open-meteo.com/en/terms

The default free endpoints are intended for non-commercial use within the provider's quotas. A commercial deployment needs a suitable Open-Meteo plan, attribution and quota review. Configure OPEN_METEO_API_KEY on the server to request customer endpoints. Benchmarking of customer endpoints requires an account key. Service caching defaults to five minutes. Source model update intervals differ. Errors on a complete refresh can fall back to a previously cached response less than an hour old with a stale flag.

## US and Indian indices

The displayed US AQI comes from Open-Meteo's US AQI variable. It is a modeled estimate. The standalone EPA PM2.5 calculation for diagnostics accepts a 24-hour mean, truncates to one decimal place, interpolates against the 2024 breakpoints and rounds the result. It returns null above its supported range. Real-time regulatory NowCast results require a suitable observation series. The app does not claim any station or NowCast measurement.

The Indian estimate uses the CPCB breakpoint table. It considers six modeled pollutants. Lead and ammonia are excluded. For PM2.5, PM10, NO2 and SO2, at least 16 valid hourly concentrations are required within the immediately preceding 24-hour window ending at the selected hour. CO and ordinary ozone bands use a complete eight-hour window. The top ozone bands use an hourly value. Carbon monoxide is converted to mg/m³. Concentration means are rounded to the resolution of the published intervals before linear interpolation. A combined estimate requires at least three eligible pollutant windows including a particulate fraction. The maximum eligible subindex determines the index. The calculation details contain subindices, window means and any reason the numeric result was withheld. Numeric extrapolation beyond the documented upper concentration ranges is disabled. This estimate can differ from an official Indian station index or city bulletin.

- https://www.airnow.gov/publications/air-quality-index/technical-assistance-document-for-reporting-the-daily-aqi/
- https://airquality.cpcb.gov.in/ccr_docs/About_AQI.pdf
- https://cpcb.nic.in/national-air-quality-index/

## AI

Set both GEMINI_API_KEY and GEMINI_MODEL on the server. Select a model available to the issuing account that supports generateContent and structured JSON output. The API assembles numerical context on the server. Questions, recent dialogue, selected city, forecast and any included preferences are sent to Google only in configured mode. A failed provider call is explicitly labeled and answered by local rules. Conversation content and keys are not logged by the local server. The local rule compares available future hours by particle concentrations and can restrict results to morning or evening. It provides general educational information. The compare and planner views cover further decisions.

- https://ai.google.dev/api/generate-content

## Flight path and locality

Country framing uses Natural Earth 1:50 million map units. Regional framing uses Natural Earth 1:10 million first-order administrative polygons. These public-domain boundaries are simplified for interactive use and can differ from official or disputed borders. The service tests polygon containment with holes and constructs geographic anchors from representative points inside the relevant land component. Continental anchors use an area-weighted geographic average of Natural Earth map units grouped by the source continent. Continent names follow this dataset's cartographic convention, including for transcontinental countries. Small islands, coastal points and maritime coordinates can fall outside simplified polygons. Missing labels remain unavailable.

Locality names use Photon reverse geocoding with OpenStreetMap data, distinguishing city, district/locality and coordinates. The service asks for one nearby feature and discards a result farther than five kilometres. This is a nearby mapped label and may differ from a postal address. Failed lookups retain the supplied destination coordinates. Requests to the public Photon endpoint use a bounded cache and are intended for moderate traffic. Provision a dedicated geocoder before high-volume rollout.

- https://www.naturalearthdata.com/downloads/50m-cultural-vectors/
- https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/
- https://photon.komoot.io/
- https://www.openstreetmap.org/copyright
