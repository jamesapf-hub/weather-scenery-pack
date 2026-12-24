# Weather Scenery Pack

A composable, minimalist flat-vector **5-layer live weather scenery pack** inspired by classic HTC Sense live weather — built for Home Assistant wall panels (480×480 SONOFF NSPanel Pro), smart displays, dashboards, and custom apps.

## Previews (`480×480`)

| Winter Night (Dec) | Winter Frost & Snow (Jan ≤ 1°C) | Clear Night Stars & Frost Pill (Jan) | Early Spring Dawn (Mar Buds) |
| :---: | :---: | :---: | :---: |
| ![Winter Night](previews/preview_1_winter_night.png) | ![Winter Frost](previews/preview_2_winter_frost_snow.png) | ![Clear Night & Frost](previews/preview_v11_clear_frost.png) | ![Early Spring Dawn](previews/preview_3_spring_dawn.png) |

| Late Spring Growth (May) | Summer Midday (Jul) | Autumn Dusk & Wind (Oct) | Late Autumn Rain (Nov) |
| :---: | :---: | :---: | :---: |
| ![Late Spring](previews/preview_3b_spring_fresh.png) | ![Summer Midday](previews/preview_4_summer_midday.png) | ![Autumn Dusk](previews/preview_5_autumn_dusk.png) | ![Late Autumn Rain](previews/preview_6_late_autumn_rain.png) |

## Atmosphere Layers (`v2.1`)

1. **Backdrops (`scenes/480x480/` & `scenes/hires/`)** — Cloudless time-of-day hills (`day_dawn`, `day_sunny`, `day_dusk`, `night_clear`) plus static weather fallbacks (`day_partlycloudy`, `day_cloudy`, `day_rainy`, `night_cloudy`, `night_rainy`, `night_snow_fog`), Autumn (`season_autumn`), and Special Events (`event_christmas` for Dec 24–25 nights, `event_halloween`, plus optional static `event_newyear`).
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

## What's New in `v2.4`

### 1. Drag-to-Stretch Visual Widget-Grid Editor & Live Scene Preview (`weather-scenery-card-editor.js`)
- **Zero-YAML Visual Editing in HA:** Open **Edit Dashboard → Edit Card** in Home Assistant to drag widgets across squares, drag bottom-right corners (`◢`) to stretch/merge cells, drag across empty squares to create merged widgets, pick **1-click starter templates** (`Panel 2×3 + 1×3`, `Split 2×2 + 2×1`, `Tablet 5×3`), switch screen previews (`3×3 Panel`, `5×3 Tablet`, `6×4 Desktop`), or lock a wall-panel dashboard to one grid size (`grid.lock_breakpoint`).
- **Non-Destructive Live Preview Bar:** Test `Sunny`, `Light Rain`, `Heavy Rain`, `Snow`, `Storm`, `Full Moon`, `Christmas`, or trigger `UFO`, `Wolf`, `Santa`, `Witch`, and `Balloon` Easter eggs directly inside the editor without modifying saved YAML.
- **Lazy-Loaded & HACS Auto-Path:** The editor (`dist/weather-scenery-card-editor.js`) lazy-loads only inside HA's Edit Card dialog (zero extra bytes on wall panels), and `asset_base` auto-detects from `import.meta.url` so both `/local/weather_scenes/` and `/hacsfiles/weather-scenery-pack/` installs work out of the box.
- **Native Frosted-Glass Widgets:** Editable `weather_hud` (`Temp`, `Condition`, `Date`, `Time`, `Feels Like`, `Humidity`, `Wind`, `Frost Pill`, + up to 3 custom sensor pills), full-height `light_slider` (toggle + brightness slider + optional relay LED dot + `Party Mode` swap), `climate` (`−`/`+` target temp), `media` (track/artist + transport controls), `button`, `clock`, `sensor`, and embedded HA `card`.
- **Seamless Widescreen Clouds & 4-Tier Rain Intensity:** Soft horizontal edge-masked parallax clouds for `16:9` tablets/desktops plus optional `condition_entity` and `precip_entity` driving distinct `Drizzle`, `Light Rain`, `Rain`, and `Heavy Rain` SVG layers.

### 2. Rare Context-Aware Easter Eggs (`easter_eggs`)
- **Rare Probability + Cooldown:** Rolls on proximity wake (`wake_entity`, or every 15 min if unset) with `chance: 0.02` (`1 in 50`) and `cooldown_hours: 4` stored in `localStorage`.
- **Night & Full Moon:** Little alien UFO + pulsing tractor beam (`ufo`), howling wolf silhouette on the hills during a full moon (`wolf`), coppery-red `blood_moon`, orbital ISS pass (`iss`), owl (`owl`), and warm sky lanterns (`lanterns`).
- **Day, Dawn, Dusk & Weather:** Hot air balloon (`balloon`), silver contrail jet (`jet`), trotting hill fox at dawn/dusk/fog (`fox`), windy kite (`kite`), and rare `double_rainbow`.
- **Calendar & Smart Home:** Santa + glowing Rudolph (`santa`, Dec 24–25), Halloween witch & bats (`witch`, Oct 28–31), Perseids (Aug 12–13) & Geminids (Dec 13–14) meteor shower boost, custom `birthdays` (`MM-DD` balloons + fireworks), and `party_entity` aurora shimmer.
- **Instant Preview:** Test any egg anytime via `easter_eggs.preview_egg`, `easter_eggs.preview_entity`, URL `?easter_egg=ufo`, or `card.triggerEasterEgg('wolf')`.

### 2. Uniform Editable Grid Overlay (`grid` + `tiles`)
All weather, Easter eggs, sky, and trees render as the background while foreground tiles snap onto equal editable grid squares (`1,1` top-left):
- **Container-Responsive Breakpoints:** `3×3` equal squares on square `480×480` wall panels (`<= 540px`) → `5×3` on tablets → `6×4` on desktop (`> 920px`), with `show_guides: true` to preview cell coordinates while editing.
- **Span-Flexible Presets:** Default `2×3` (`weather_hud` with temp, weather wording, and date) + `1×3` bottom control, or edit coordinates to `2×2` top-left HUD + `2×1` top-right button + `1×3` bottom bar. Supports per-tile `align` (`left`/`center`/`right`), `valign` (`top`/`center`/`bottom`/`stretch`), negative anchoring (`row: -1`), and `only: [tablet, desktop]`.
- **5 Tile Types:** Frosted glass `button`, span-aware `weather_hud` (`show_date`), `clock`, `sensor`, or any standard/custom HA card via `type: card` (`loadCardHelpers()`).
- **Proximity Fade:** Set `grid.fade_entity` (and `tap_sky_toggles_fade: true`) so tiles fade out cleanly when idle and reappear on tap or proximity wake.

See [`examples/homeassistant/`](examples/homeassistant/README.md), [`grid_panel_3x3.yaml`](examples/homeassistant/grid_panel_3x3.yaml), and [`grid_tablet_6x4.yaml`](examples/homeassistant/grid_tablet_6x4.yaml) for drop-in Home Assistant configurations.
