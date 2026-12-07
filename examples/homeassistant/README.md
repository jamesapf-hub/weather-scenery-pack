# Home Assistant Setup Example

1. Copy `scenes/480x480/*.jpg` (or `scenes/hires/*.jpg`) plus `celestial/`, `moons/`, `trees/`, and `effects/` into `/config/www/weather_scenes/`.
2. Include `templates.yaml` in your Home Assistant config (`template: !include templates.yaml`), optionally add `automations.yaml` for Dusk/Night `color_temp_kelvin` warmth shifts (`3200K / 2500K / 2200K`), and reload templates + automations.
3. Optional theme: place `nspanel_dark.yaml` inside `/config/themes/`.
4. Use `card-mod` + `mushroom` + `kiosk-mode` on a square panel view (`lounge_panel_dashboard.yaml`) referencing:
   - Backdrop: `states('sensor.weather_panel_scene')`
   - Night moon: `/local/weather_scenes/moons/daily/{{ states('sensor.weather_panel_lunar_day') }}.svg`
   - Seasonal 2-tree foreground: `states('sensor.weather_panel_tree')`
   - Precipitation intensity & frost warning: `states('sensor.weather_panel_forecast_meta')`, `states('binary_sensor.weather_panel_frost_warning')`
   - Weather & sky effects: `/local/weather_scenes/effects/<clouds_far|clouds_near|stars_twinkle|shooting_star|rain_far|rain_near|snow_far|snow_near|wind_streaks|autumn_leaves|fog_mist|frost_rim>.svg`
