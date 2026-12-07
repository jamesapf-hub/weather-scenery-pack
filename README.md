# Weather Scenery Pack

A composable, minimalist flat-vector **5-layer live weather scenery pack** inspired by classic HTC Sense live weather — built for Home Assistant wall panels (480×480 SONOFF NSPanel Pro), smart displays, dashboards, and custom apps.

## Previews (`480×480`)

| Winter Night (Dec) | Winter Frost & Snow (Jan ≤ 1°C) | Clear Night Stars & Frost Pill (Jan) | Early Spring Dawn (Mar Buds) |
| :---: | :---: | :---: | :---: |
| ![Winter Night](previews/preview_1_winter_night.png) | ![Winter Frost](previews/preview_2_winter_frost_snow.png) | ![Clear Night & Frost](previews/preview_v11_clear_frost.png) | ![Early Spring Dawn](previews/preview_3_spring_dawn.png) |

| Late Spring Growth (May) | Summer Midday (Jul) | Autumn Dusk & Wind (Oct) | Late Autumn Rain (Nov) |
| :---: | :---: | :---: | :---: |
| ![Late Spring](previews/preview_3b_spring_fresh.png) | ![Summer Midday](previews/preview_4_summer_midday.png) | ![Autumn Dusk](previews/preview_5_autumn_dusk.png) | ![Late Autumn Rain](previews/preview_6_late_autumn_rain.png) |

## Atmosphere Layers (`v2.0`)

1. **Backdrops (`scenes/480x480/` & `scenes/hires/`)** — Cloudless time-of-day hills (`day_dawn`, `day_sunny`, `day_dusk`, `night_clear`) plus static weather fallbacks (`day_partlycloudy`, `day_cloudy`, `day_rainy`, `night_cloudy`, `night_rainy`, `night_snow_fog`), Autumn (`season_autumn`), and Special Events (`event_christmas` for Dec 24–25, `event_halloween`, plus optional static `event_newyear`).
2. **Celestial Layer (`celestial/sun.svg` & `moons/`)**:
   - Daytime: `sun.svg` arcs from sunrise → solar noon → sunset with peak height scaled by live solar elevation.
   - Nighttime: **30-day lunar phases** (`moons/daily/day_00.svg` – `day_29.svg`) + **8 named fallbacks** (`moons/named/`), arcing smoothly across the night sky with optional Southern Hemisphere orientation flip.
3. **Drifting Sky & Twilight Atmosphere (`effects/`)**:
   - **Parallax Clouds (`clouds_far.svg` + `clouds_near.svg`)**: Scaled in opacity by live `cloud_coverage` (`0%` → `100%`) and tinted per time of day + continuous `sun.sun` elevation twilight tinting.
   - **Clear-Night Stars, Aurora, Sunbeams, Rainbow & Birds**: `stars_twinkle.svg`, `shooting_star.svg`, `aurora.svg` (`kp >= 5`), `sun_rays.svg`, `rainbow.svg`, and `birds_flock.svg`.
4. **Seasonal 2-Tree Foreground (`trees/`)** — Two organic foreground trees framing lower-third cards cleanly while progression matches calendar, temperature, and live wind sway:
   - `Dec–Feb`: `winter_bare.svg` (or `winter_frost.svg` at `≤ 1°C` / snow)
   - `Mar`: `spring_buds.svg` (sprouting green buds on bare branches)
   - `Apr–May`: `spring_fresh.svg` (grown-out spring green)
   - `Jun–Aug`: `summer_lush.svg` (full deep emerald)
   - `Sep–Oct`: `autumn_amber.svg` (copper & gold)
   - `Nov`: `autumn_late.svg` (thinning bare branches + shedding leaves)
5. **Scaled Weather, Storms, Living World & Fireworks (`effects/` & `dist/weather-scenery-card.js`)** — 3-tier precipitation (`rain_*`, `snow_*`, `hail_*`), randomized lightning (`lightning_bolt_1.svg`, `lightning_bolt_2.svg`), `wind_streaks`, `autumn_leaves`, `fog_mist`, `frost_rim`, dusk `horizon_lights`, warm summer-night `fireflies`, plus 6 composable animated firework bursts (`firework_*`) for New Year's Eve, July 4th, and November 5th. Supports `1:1`, `16:9`, and `9:16` framing via the zero-dependency Home Assistant custom card (`dist/weather-scenery-card.js`, HACS-ready via `hacs.json`).

## Direct Raw Usage (jsDelivr / GitHub)

Other apps can consume assets directly via `manifest.json` or raw URLs:
- `https://cdn.jsdelivr.net/gh/jamesapf-hub/weather-scenery-pack@main/manifest.json`
- `https://cdn.jsdelivr.net/gh/jamesapf-hub/weather-scenery-pack@main/scenes/480x480/night_cloudy.jpg`
- `https://cdn.jsdelivr.net/gh/jamesapf-hub/weather-scenery-pack@main/moons/daily/day_28.svg`

See [`examples/homeassistant/`](examples/homeassistant/README.md) for drop-in Home Assistant templates and theming.
