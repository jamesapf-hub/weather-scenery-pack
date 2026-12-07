---
name: weather-scenery-pack
description: Maintain and extend the weather-scenery-pack illustrated scenes, 30-day lunar SVGs, seasonal tree layers, weather effects, and sanitized Home Assistant examples.
---

# Weather Scenery Pack Skill

1. Keep `scenes/480x480/` resized cleanly at `480x480` RGB JPEG (`quality=90`) matching `scenes/hires/`.
2. Keep all SVGs lightweight and viewBox-aligned (`480x480` for `trees/` & full-frame `effects/`, `240x240` tileable for `rain_*`/`snow_*`, `120x120` for `moons/`, `140x140` for `celestial/sun.svg`).
3. Keep `manifest.json` in sync after any asset additions.
