# Room sensor bridge

Open **Indoor Air → Room sensor bridge** to paste device JSON, connect USB serial, listen to a WebSocket gateway, poll a private webhook or start a labelled simulation. Each mode is independent. Selecting another mode or leaving the panel closes the connection. Sensor data from USB, WebSocket, JSON or simulation stays in the browser unless the device separately sends a webhook. The panel displays the latest reading and excludes synthetic and stale samples from comparison.

### Device payload

For a PMS5003/BME680 or equivalent gateway, translate the device’s processed measurements into one JSON object, for example:

```json
{"device_id":"room-node","source":"physical","timestamp":"2026-11-18T11:00:00Z","pm25_ug_m3":18.2,"temperature_c":25.4,"humidity_pct":60,"lat":19.07,"lon":72.87}
```

Replace all example values with the actual device output and sampling time. Firmware should synchronize its UTC clock. Include only available inputs. Optional fields include `pm10_ug_m3`, `pressure_hpa`, and `gas_resistance_ohm`. USB expects newline-delimited JSON at 115200 baud. The browser asks the user to choose the physical port. A WebSocket gateway publishes one JSON text frame per sample. Sources using another protocol need a gateway that emits this schema. An Ollama text-generation API alone supplies no physical observations.

### Private webhook

Set `SENSOR_DEVICE_ID` and separate `SENSOR_WRITE_TOKEN` and `SENSOR_READ_TOKEN` values of at least 24 characters each. Use independent cryptographically random values. Keep the write credential on the device or its gateway. The read credential entered in the browser is limited to fetching the reading from the same-origin bridge. Both credentials are scoped to one configured device for this installation.

* **Node server:** Set `SENSOR_STORAGE_DIR` to a private persistent directory outside the web root. By default a hidden, Git-ignored directory beside server.mjs holds the latest JSON. Run one Node process for this file store. Atomic replacement, serialized writes and timestamp ordering protect retries and preserve the latest packet across process restarts. Removing the stored device file deletes the reading after connected senders are stopped.
* **Hosted Worker:** Bind a private D1 database as `SENSOR_DB`, apply `sensor/schema.sql` and set the credentials in the host’s secret manager. The Worker uses an atomic timestamp-ordered SQLite upsert. Polling without the binding or credentials returns an explicit configuration error. Delete the device’s row to clear the stored reading.
* **Ingest:** Device sends `POST /api/sensors/ingest` over HTTPS, with `Content-Type: application/json`, `Authorization: Bearer <write token>` and the device payload. An accepted packet returns HTTP 202. Older packets and duplicate timestamps retain the most recent reading.
* **Read:** The UI polls `GET /api/sensors/latest` with `Authorization: Bearer <read token>` every ten seconds while connected. It handles empty storage, rejected credentials and disconnected gateways. HTTP responses are non-cacheable. The API exposes neither a device directory nor unauthenticated readings.

Indoor PM2.5 is compared to the outdoor Open-Meteo grid only if the input is labelled physical, at most 15 minutes old, within 5 km of the selected location and covered by the same forecast hour. These are application matching rules. Device placement, calibration and spatial and temporal averaging affect interpretation. The source label identifies what the sender declares. A database entry alone does not verify calibration or hardware identity.

Reference documentation: [Web Serial port selection](https://developer.mozilla.org/en-US/docs/Web/API/Serial/requestPort) and [Cloudflare D1 statements](https://developers.cloudflare.com/d1/worker-api/prepared-statements/).
