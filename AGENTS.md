# Architecture Rules

- Vehicle GPS histories are recalculated by the `import_vehicle_gps_history` database function before mileage changes; the browser preview is never authoritative. FMB150 adapters authenticate to `teltonika-ingest` with a shared secret and submit normalized JSON; raw TCP/UDP decoding stays outside the serverless backend.
