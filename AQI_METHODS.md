# AirWise pollutant attribution

My Environment displays the upstream US index alongside a local rolling estimate. The latter evaluates EPA 2024 breakpoint functions on complete trailing model windows ending at the selected hour. Each pollutant can be absent independently; a partial index is the maximum of the available sub-indices. Equal contributors are listed. The local estimate has different time semantics from official daily reporting, which can use daily maxima, or current US NowCast.

PM2.5 and PM10 require 24 hourly concentrations, CO eight, and NO2 one. Ozone considers eligible one-hour and eight-hour bands, using the higher eligible result. SO2 uses the one-hour bands through 304 ppb and its 24-hour table from 305 ppb. When an hourly SO2 peak exceeds 304 ppb while the complete 24-hour mean remains below 305 ppb, the displayed SO2 sub-index is 200. The independent local calculation estimates gas mixing ratios at 25 °C and one atmosphere; molecular weights and the 24.45 L/mol convention are explicit in science.js. Concentrations are truncated before interpolation. PM2.5 is truncated to tenths of µg/m³, CO to tenths of ppm, ozone to thousandths of ppm, and PM10, SO2 and NO2 to integer reporting units. The last defined slope extrapolates above index 500.

India's estimate uses the existing CPCB method including its minimum count and particulate-coverage requirements. The component table exposes the driving sub-index and available time windows. For both standards, the name of a high pollutant describes concentration or sub-index, not the activity which emitted it.

The map's three arrows depict a single downwind vector projected at the sampled destination. The map and globe blend the local spherical tangent basis with north-up Mercator orientation. These symbols do not reconstruct a spatially resolved flow field. The numerical heading is meteorological direction **from**, and arrows point **toward** the downwind direction.

## References

- US EPA, Technical Assistance Document for the Reporting of Daily Air Quality (May 2024), table 5 and accompanying rules. https://document.airnow.gov/technical-assistance-document-for-the-reporting-of-daily-air-quailty.pdf
- CDC/NIOSH, Gas conversion at 25 °C and 1 atm. https://wwwn.cdc.gov/NIOSH-OEB/Resource/Calculator
- CPCB, National Air Quality Index. https://airquality.cpcb.gov.in/ccr_docs/About_AQI.pdf
- AirNow, Air Quality Guide for Particle Pollution. https://document.airnow.gov/air-quality-guide-for-particle-pollution.pdf
