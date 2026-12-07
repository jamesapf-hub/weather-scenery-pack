# Home Assistant Setup Example (`v2.0`)

1. Copy `scenes/480x480/*.jpg` (or `scenes/hires/*.jpg` for `16:9` / `9:16` screens) plus `celestial/`, `moons/`, `trees/`, and `effects/` into `/config/www/weather_scenes/`.

## Option 1 (Recommended): Drop-In Custom Lovelace Card (`weather-scenery-card.js`)
2. Copy `dist/weather-scenery-card.js` into `/config/www/weather_scenes/weather-scenery-card.js` (or add the repo as a HACS custom frontend repository using `hacs.json`), then add `/local/weather_scenes/weather-scenery-card.js` as a Dashboard Resource (`JavaScript Module`).
3. Use `custom_card_dashboard.yaml` for a 5-line config with true randomized fireworks, randomized lightning strikes + sky flash, dynamic moon arc, Southern Hemisphere moon flip, aurora (`kp >= 5`), sunbeams, rainbow, fireflies, birds, hilltop dusk lights, and responsive `1:1` / `16:9` / `9:16` framing.

## Option 2: Pure `card-mod` + Template Sensors (`lounge_panel_dashboard.yaml`)
2. Include `templates.yaml` in your Home Assistant config (`template: !include templates.yaml`), optionally add `automations.yaml` for Dusk/Night `color_temp_kelvin` warmth shifts (`3200K / 2500K / 2200K`), and reload templates + automations.
3. Optional theme: place `nspanel_dark.yaml` inside `/config/themes/`.
4. Use `card-mod` + `mushroom` + `kiosk-mode` on a square panel view (`lounge_panel_dashboard.yaml`) referencing:
   - Backdrop: `states('sensor.weather_panel_scene')`
   - Night moon & arc: `/local/weather_scenes/moons/daily/{{ states('sensor.weather_panel_lunar_day') }}.svg` + `moon_arc_progress`
   - Seasonal 2-tree foreground: `states('sensor.weather_panel_tree')`
   - Precipitation intensity, frost, storm & fireworks: `states('sensor.weather_panel_forecast_meta')`, `states('binary_sensor.weather_panel_frost_warning')`, `states('binary_sensor.weather_panel_storm')`, `states('binary_sensor.weather_panel_fireworks')`
   - Weather & sky effects: `/local/weather_scenes/effects/<effect>.svg`

## Offline Local Sync (`sync_weather_scenes.sh`)
To keep your NSPanel Pro 100% offline at runtime while still pulling new releases from GitHub on demand or weekly:
1. Copy `sync_weather_scenes.sh` into `/config/www/weather_scenes/sync_weather_scenes.sh`.
2. Add the `shell_command:` and optional weekly `automation:` from `offline_sync.yaml` to your Home Assistant `configuration.yaml`.
3. Run `shell_command.sync_weather_scenes` from Developer Tools or a dashboard button, then refresh your panel browser.
