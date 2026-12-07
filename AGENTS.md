# Weather Scenery Pack (`weather-scenery-pack`)

- **Purpose**: Shared composable 5-layer illustrated weather, seasonal tree, 30-day lunar phase, and weather effect asset pack for Home Assistant wall panels and web UIs.
- **Asset Rules**: Keep `scenes/480x480/` and `scenes/hires/` strictly in sync (`14` JPEGs each) and ensure backdrops remain free of baked-in text, UI cards, suns, or moons unless specifically in `event_*`.
- **Privacy Guardrail**: Never commit Home Assistant tokens, `.env`, internal LAN IPs (`10.10.10.*`), or personal entities to `examples/`.
- **Manifest**: Keep `manifest.json` updated whenever adding/renaming scenes, moons, trees, or effects.
