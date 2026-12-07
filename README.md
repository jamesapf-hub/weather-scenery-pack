# Weather Scenery Pack

A composable, minimalist flat-vector **5-layer live weather scenery pack** inspired by classic HTC Sense live weather — built for Home Assistant wall panels (480×480 SONOFF NSPanel Pro), smart displays, dashboards, and custom apps.

## Previews (`480×480`)

| Winter Night (Dec) | Winter Frost & Snow (Jan ≤ 1°C) | Early Spring Dawn (Mar Buds) |
| :---: | :---: | :---: |
| ![Winter Night](previews/preview_1_winter_night.png) | ![Winter Frost](previews/preview_2_winter_frost_snow.png) | ![Early Spring Dawn](previews/preview_3_spring_dawn.png) |

| Late Spring Growth (May) | Summer Midday (Jul) | Autumn Dusk & Wind (Oct) | Late Autumn Rain (Nov) |
| :---: | :---: | :---: | :---: |
| ![Late Spring](previews/preview_3b_spring_fresh.png) | ![Summer Midday](previews/preview_4_summer_midday.png) | ![Autumn Dusk](previews/preview_5_autumn_dusk.png) | ![Late Autumn Rain](previews/preview_6_late_autumn_rain.png) |

## 5-Layer Architecture

1. **Backdrops (`scenes/480x480/` & `scenes/hires/`)** — Moonless, sunless illustrated rolling hills & upper cloud bands across time of day (`day_dawn`, `day_sunny`, `day_partlycloudy`, `day_cloudy`, `day_rainy`, `day_dusk`, `night_clear`, `night_cloudy`, `night_rainy`, `night_snow_fog`), Autumn (`season_autumn`), and Special Events (`event_christmas` for Dec 24–25, `event_newyear`, `event_halloween`).
2. **Celestial Layer (`celestial/sun.svg` & `moons/`)**:
   - Daytime: `sun.svg` arcs smoothly from sunrise (peeking over the valley hills) → solar noon → sunset.
   - Nighttime: **30-day Northern-Hemisphere daily lunar phases** (`moons/daily/day_00.svg` – `day_29.svg`) + **8 named fallbacks** (`moons/named/`).
3. **Seasonal 2-Tree Foreground (`trees/`)** — Two organic foreground trees framing lower-third cards cleanly while progression matches the calendar & temperature:
   - `Dec–Feb`: `winter_bare.svg` (or `winter_frost.svg` at `≤ 1°C` / snow)
   - `Mar`: `spring_buds.svg` (sprouting green buds on bare branches)
   - `Apr–May`: `spring_fresh.svg` (grown-out spring green)
   - `Jun–Aug`: `summer_lush.svg` (full deep emerald)
   - `Sep–Oct`: `autumn_amber.svg` (copper & gold)
   - `Nov`: `autumn_late.svg` (thinning bare branches + shedding leaves)
4. **Weather & Atmosphere Effects (`effects/`)** — Lightweight tileable SVGs (`rain_far`, `rain_near`, `snow_far`, `snow_near`, `wind_streaks`, `autumn_leaves`, `fog_mist`, `frost_rim`).
5. **UI Overlay** — Designed with clear open sky center for large thin typography (`7° · Cloudy`) and lower-third frosted glass controls.

## Direct Raw Usage (jsDelivr / GitHub)

Other apps can consume assets directly via `manifest.json` or raw URLs:
- `https://cdn.jsdelivr.net/gh/jamesapf-hub/weather-scenery-pack@main/manifest.json`
- `https://cdn.jsdelivr.net/gh/jamesapf-hub/weather-scenery-pack@main/scenes/480x480/night_cloudy.jpg`
- `https://cdn.jsdelivr.net/gh/jamesapf-hub/weather-scenery-pack@main/moons/daily/day_28.svg`

See [`examples/homeassistant/`](examples/homeassistant/README.md) for drop-in Home Assistant templates and theming.
