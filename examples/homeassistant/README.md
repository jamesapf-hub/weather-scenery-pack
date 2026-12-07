# Home Assistant Setup Example

1. Copy `scenes/480x480/*.jpg` (or `scenes/hires/*.jpg`) plus `celestial/`, `moons/`, `trees/`, and `effects/` into `/config/www/weather_scenes/`.
2. Include `templates.yaml` in your Home Assistant config (`template: !include templates.yaml`) and reload templates.
3. Optional theme: place `nspanel_dark.yaml` inside `/config/themes/`.
4. Use `card-mod` + `mushroom` + `kiosk-mode` on a square panel view referencing:
   - Backdrop: `states('sensor.weather_panel_scene')`
   - Night moon: `/local/weather_scenes/moons/daily/{{ states('sensor.weather_panel_lunar_day') }}.svg`
   - Seasonal 2-tree foreground: `states('sensor.weather_panel_tree')`
   - Weather overlays: `/local/weather_scenes/effects/<rain_far|rain_near|snow_far|snow_near|wind_streaks|autumn_leaves|fog_mist|frost_rim>.svg`
