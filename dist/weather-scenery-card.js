const FIREWORK_VARIANTS = [
  'firework_gold_willow',
  'firework_cyan_chrysanthemum',
  'firework_crimson_peony',
  'firework_emerald_palm',
  'firework_amber_ring',
  'firework_blue_starburst',
];

const LIGHTNING_VARIANTS = ['lightning_bolt_1', 'lightning_bolt_2'];

const EASTER_EGG_SLUGS = new Set([
  'ufo', 'wolf', 'santa', 'witch', 'iss', 'balloon', 'jet',
  'owl', 'fox', 'kite', 'lanterns', 'balloons', 'double_rainbow', 'blood_moon',
]);

const EGG_STORAGE_KEY = 'wsp_last_egg_ts';

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function computeLunarDayNumber(date = new Date()) {
  const syn = 2551442.861;
  const epochSec = 947182440;
  const modSec = (((date.getTime() / 1000 - epochSec) % syn) + syn) % syn;
  return Math.round(modSec / 86400) % 30;
}

function computeLunarDay(date = new Date()) {
  return `day_${String(computeLunarDayNumber(date)).padStart(2, '0')}`;
}

function computeMoonArcProgress(date = new Date()) {
  const h = date.getHours() + date.getMinutes() / 60;
  const shifted = h >= 18 ? h - 18 : h + 6;
  return clamp(shifted / 12, 0, 1);
}

function isHolidayFireworksNight(date = new Date(), elevation = -15) {
  if (elevation >= 2) return false;
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const h = date.getHours();
  const isNye = (m === 12 && d === 31 && h >= 18) || (m === 1 && d === 1 && (h < 3 || h >= 18));
  const isJuly4 = (m === 7 && d === 4 && h >= 19) || (m === 7 && d === 5 && h < 2);
  const isNov5 = (m === 11 && d === 5 && h >= 17) || (m === 11 && d === 6 && h < 1);
  return isNye || isJuly4 || isNov5;
}

function isMeteorShowerNight(date = new Date(), elevation = -15) {
  if (elevation >= -6) return false;
  const m = date.getMonth() + 1;
  const d = date.getDate();
  return (m === 8 && (d === 12 || d === 13)) || (m === 12 && (d === 13 || d === 14));
}

function isBirthdayDate(date, birthdays = []) {
  if (!Array.isArray(birthdays) || !birthdays.length) return false;
  const mmdd = `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return birthdays.includes(mmdd);
}

function getSeasonalTree(date, tempC, cond) {
  const m = date.getMonth() + 1;
  if (m === 12 || m === 1 || m === 2) {
    if (tempC <= 1 || ['snowy', 'snowy-rainy', 'hail'].includes(cond)) {
      return 'winter_frost';
    }
    return 'winter_bare';
  }
  if (m === 3) return 'spring_buds';
  if (m === 4 || m === 5) return 'spring_fresh';
  if (m >= 6 && m <= 8) return 'summer_lush';
  if (m === 9 || m === 10) return 'autumn_amber';
  return 'autumn_late';
}

function getTwilightGradient(elev) {
  if (elev <= -10 || elev >= 12) return '';
  if (elev < -2) {
    const t = 1 - Math.abs(elev + 6) / 4;
    const alpha = (0.14 + Math.max(0, t) * 0.14).toFixed(2);
    return `linear-gradient(180deg, rgba(30,58,138,${alpha}) 0%, rgba(15,23,42,0.08) 70%, transparent 100%)`;
  }
  const t = 1 - Math.abs(elev - 3) / 7;
  const alpha = (0.08 + Math.max(0, t) * 0.16).toFixed(2);
  return `linear-gradient(180deg, rgba(251,146,60,${alpha}) 0%, rgba(253,186,116,${(Number(alpha) * 0.7).toFixed(2)}) 58%, transparent 100%)`;
}

function getWeatherLabel(cond) {
  if (cond === 'partlycloudy') return 'Partly Cloudy';
  if (cond === 'clear-night') return 'Clear';
  return String(cond || 'sunny').replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function resolveGridCoord(val, maxSlots) {
  const n = Number(val || 1);
  if (n < 0) return Math.max(1, maxSlots + 1 + n);
  return clamp(n, 1, maxSlots);
}

function detectDefaultAssetBase() {
  try {
    const dir = new URL('./', import.meta.url).pathname.replace(/\/+$/, '');
    if (dir && dir !== '/') return dir.replace(/\/dist$/, '');
  } catch (_) {}
  return '/local/weather_scenes';
}

class WeatherSceneryCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._config = {};
    this._hass = null;
    this._fireworkTimers = new Set();
    this._lightningTimers = new Set();
    this._easterTimers = new Set();
    this._meteorBoostTimers = new Set();
    this._fireworksActive = false;
    this._lightningActive = false;
    this._meteorBoostActive = false;
    this._lastFirework = '';
    this._lastRenderKey = '';
    this._currentBackdropSrc = '';
    this._activeEgg = null;
    this._eggExpiresAt = 0;
    this._lastWakeState = null;
    this._lastPreviewEntityState = null;
    this._lastAutoRollAt = 0;
    this._stageWidth = 480;
    this._breakpoint = 'panel';
    this._tileRecords = [];
    this._lastWeatherCond = 'sunny';
    this._previewPreset = '';
    this._previewBp = '';
    this._onPreviewEvent = (ev) => {
      const detail = ev?.detail || {};
      if (detail.egg) {
        this.triggerEasterEgg(detail.egg);
      }
      if (detail.bp !== undefined) {
        const nextBp = ['panel', 'tablet', 'desktop'].includes(detail.bp) ? detail.bp : '';
        if (nextBp !== this._previewBp) {
          this._previewBp = nextBp;
          this._buildGrid();
          this._updateGridStates();
        }
      }
      if (detail.preset !== undefined) {
        this._previewPreset = detail.preset === 'live' ? '' : String(detail.preset || '');
        this._lastRenderKey = '';
        this._render();
        this._updateGridStates();
      }
    };
    this._clockTimer = null;
    this._resizeObserver = null;
    this._pinnedDefaultPanel = false;
    this._localFaded = false;
    this._offlineWarmScheduled = false;
    this._hassTimer = null;
    this._hassBootstrapped = false;
    this._backdropFadeTimer = null;
  }

  static getConfigElement() {
    const el = document.createElement('weather-scenery-card-editor');
    if (!customElements.get('weather-scenery-card-editor')) {
      el._pendingConfig = null;
      el._pendingHass = null;
      el._pendingLovelace = null;
      el.setConfig = (cfg) => { el._pendingConfig = cfg; };
      Object.defineProperty(el, 'hass', {
        configurable: true,
        set(h) { el._pendingHass = h; },
        get() { return el._pendingHass; },
      });
      Object.defineProperty(el, 'lovelace', {
        configurable: true,
        set(l) { el._pendingLovelace = l; },
        get() { return el._pendingLovelace; },
      });
      const url = new URL('./weather-scenery-card-editor.js?v=2.6.1', import.meta.url);
      import(url.href).catch((err) => console.error('weather-scenery-card-editor load failed', err));
    }
    return el;
  }

  static getStubConfig() {
    return {
      weather_entity: 'weather.home',
      sun_entity: 'sun.sun',
      aspect_ratio: '1:1',
      hemisphere: 'north',
      asset_base: '/local/weather_scenes',
      show_hud: true,
      easter_eggs: {
        enabled: true,
        chance: 0.02,
        cooldown_hours: 4,
      },
      grid: {
        panel: { cols: 3, rows: 3 },
        tablet: { cols: 5, rows: 3 },
        desktop: { cols: 6, rows: 4 },
        gap: '10px',
        padding: '16px',
      },
      tiles: [
        { col: 1, row: 1, col_span: 3, row_span: 2, type: 'weather_hud', show_date: true, fade: false },
      ],
    };
  }

  setConfig(config) {
    if (!config || !config.weather_entity) {
      throw new Error('weather_entity is required in weather-scenery-card config');
    }
    const aspect = config.aspect_ratio || '1:1';
    const eggsCfg = config.easter_eggs || {};
    const gridCfg = config.grid || {};
    this._config = {
      weather_entity: config.weather_entity,
      sun_entity: config.sun_entity || 'sun.sun',
      condition_entity: config.condition_entity || '',
      precip_entity: config.precip_entity || '',
      aurora_entity: config.aurora_entity || '',
      hemisphere: config.hemisphere === 'south' ? 'south' : 'north',
      aspect_ratio: aspect,
      resolution:
        config.resolution || (aspect === '16:9' || aspect === '9:16' ? 'hires' : '480x480'),
      asset_base: String(config.asset_base || detectDefaultAssetBase()).replace(/\/+$/, ''),
      show_hud: config.show_hud !== false,
      show_horizon_lights: config.show_horizon_lights !== false,
      enable_fireworks: config.enable_fireworks !== false,
      easter_eggs: {
        enabled: eggsCfg.enabled !== false,
        chance: clamp(Number(eggsCfg.chance ?? 0.02), 0, 1),
        cooldown_hours: Math.max(0, Number(eggsCfg.cooldown_hours ?? 4)),
        wake_entity: eggsCfg.wake_entity || '',
        party_entity: eggsCfg.party_entity || '',
        preview_entity: eggsCfg.preview_entity || '',
        preview_egg: String(eggsCfg.preview_egg || '').toLowerCase(),
        birthdays: Array.isArray(eggsCfg.birthdays) ? eggsCfg.birthdays : [],
      },
      grid: {
        panel: { cols: Number(gridCfg.panel?.cols || 3), rows: Number(gridCfg.panel?.rows || 3) },
        tablet: { cols: Number(gridCfg.tablet?.cols || 5), rows: Number(gridCfg.tablet?.rows || 3) },
        desktop: { cols: Number(gridCfg.desktop?.cols || 6), rows: Number(gridCfg.desktop?.rows || 4) },
        gap: gridCfg.gap || '10px',
        padding: gridCfg.padding || '14px',
        row_template: gridCfg.row_template || '',
        lock_breakpoint: ['panel', 'tablet', 'desktop'].includes(gridCfg.lock_breakpoint) ? gridCfg.lock_breakpoint : '',
        show_guides: Boolean(gridCfg.show_guides),
        fade_entity: gridCfg.fade_entity || '',
        tap_sky_toggles_fade: Boolean(gridCfg.tap_sky_toggles_fade),
      },
      border_radius: config.border_radius ?? (aspect === 'fill' ? '0px' : '14px'),
      panel_setup: config.panel_setup || {},
      tiles: Array.isArray(config.tiles) ? config.tiles : [],
    };
    this._root = null;
    this._lastRenderKey = '';
    this._ensureShell();
    this._buildGrid();
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._maybeAutoPinDefaultPanel(hass);
    if (!this._hassBootstrapped) {
      this._hassBootstrapped = true;
      this._applyHassUpdate();
      return;
    }
    if (!this._hassTimer) {
      this._hassTimer = window.setTimeout(() => {
        this._hassTimer = null;
        this._applyHassUpdate();
      }, 150);
    }
  }

  _applyHassUpdate() {
    if (!this._hass) return;
    this._tileRecords.forEach((rec) => {
      if (rec.cardEl) rec.cardEl.hass = this._hass;
    });
    this._updateGridStates();
    this._render();
  }

  _maybeAutoPinDefaultPanel(hass) {
    if (this._pinnedDefaultPanel) return;
    const ps = this._config?.panel_setup;
    if (!ps || ps.auto_pin_default_panel === false || !ps.user_id) return;
    if (!hass?.user || hass.user.is_admin) return;
    if (hass.user.id !== ps.user_id) return;
    const targetPanel = hass.panelUrl;
    if (!targetPanel || hass.userData?.default_panel === targetPanel) {
      this._pinnedDefaultPanel = true;
      return;
    }
    this._pinnedDefaultPanel = true;
    hass.callWS({
      type: 'frontend/set_user_data',
      key: 'core',
      value: { ...(hass.userData || {}), default_panel: targetPanel },
    }).catch((err) => console.warn('weather-scenery-card auto-pin default_panel failed', err));
  }

  connectedCallback() {
    this._ensureShell();
    this._setupObservers();
    this._buildGrid();
    this._render();
    this._checkUrlEgg();
    this._scheduleOfflineWarmCache();
    window.addEventListener('wsp-preview', this._onPreviewEvent);
  }

  _scheduleOfflineWarmCache() {
    if (this._offlineWarmScheduled) return;
    if (this._config?.panel_setup?.offline_cache === false) return;
    if (typeof window === 'undefined' || !('caches' in window)) return;
    this._offlineWarmScheduled = true;
    const base = this._config?.asset_base || '/local/weather_scenes';
    const res = this._config?.resolution === 'hires' ? 'hires' : '480x480';
    window.setTimeout(async () => {
      try {
        const cache = await caches.open('weather-scenery-pack-v2');
        const keys = await cache.keys();
        if (keys.length >= 40) return;
        const mResp = await fetch(`${base}/manifest.json`);
        if (!mResp.ok) return;
        const m = await mResp.json();
        const urls = [
          `${base}/manifest.json`,
          `${base}/celestial/sun.svg`,
          ...(Array.isArray(m.scenes) ? m.scenes.map((s) => `${base}/${s.replace('480x480/', `${res}/`)}`) : []),
          ...Object.keys(m.trees || {}).map((t) => `${base}/trees/${t}.svg`),
          ...(Array.isArray(m.effects) ? m.effects.map((e) => `${base}/effects/${e}.svg`) : []),
        ];
        for (let i = 0; i < urls.length; i += 6) {
          await Promise.all(urls.slice(i, i + 6).map(async (u) => {
            try {
              const hit = await cache.match(u);
              if (hit) return;
              const resp = await fetch(u);
              if (resp.ok) await cache.put(u, resp);
            } catch (_) {}
          }));
        }
      } catch (_) {}
    }, 4000);
  }

  disconnectedCallback() {
    window.removeEventListener('wsp-preview', this._onPreviewEvent);
    this._stopFireworks();
    this._stopLightning();
    this._stopMeteorBoost();
    this._clearEasterTimers();
    if (this._hassTimer) {
      window.clearTimeout(this._hassTimer);
      this._hassTimer = null;
    }
    if (this._backdropFadeTimer) {
      window.clearTimeout(this._backdropFadeTimer);
      this._backdropFadeTimer = null;
    }
    if (this._clockTimer) {
      window.clearInterval(this._clockTimer);
      this._clockTimer = null;
    }
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
  }

  getCardSize() {
    return this._config.aspect_ratio === '16:9' ? 4 : 6;
  }

  triggerEasterEgg(slug) {
    const clean = String(slug || '').toLowerCase().trim();
    if (!EASTER_EGG_SLUGS.has(clean)) return false;
    this._playEasterEgg(clean, true);
    return true;
  }

  _asset(relPath) {
    return `${this._config.asset_base}/${relPath}`;
  }

  _resolveBreakpoint(width) {
    if (this._previewBp) return this._previewBp;
    const locked = this._config.grid?.lock_breakpoint;
    if (locked) return locked;
    return width <= 540 ? 'panel' : width <= 920 ? 'tablet' : 'desktop';
  }

  _setupObservers() {
    if (!this._root) return;
    if (!this._resizeObserver && typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = entry.contentRect.width || 480;
          const nextBp = this._resolveBreakpoint(w);
          this._stageWidth = w;
          if (nextBp !== this._breakpoint) {
            this._breakpoint = nextBp;
            this._buildGrid();
            this._updateGridStates();
          }
        }
      });
      this._resizeObserver.observe(this._root);
    }
    if (!this._clockTimer) {
      this._clockTimer = window.setInterval(() => this._updateClockTiles(), 15000);
    }
  }

  _checkUrlEgg() {
    try {
      const p = new URLSearchParams(window.location.search).get('easter_egg');
      if (p && EASTER_EGG_SLUGS.has(p.toLowerCase())) {
        this._playEasterEgg(p.toLowerCase(), true);
      }
    } catch (_) {
      // Ignore restricted URL contexts
    }
  }

  _ensureShell() {
    if (this._root) return;
    const aspect = this._config.aspect_ratio || '1:1';
    const ratioCss =
      aspect === '16:9'
        ? 'aspect-ratio: 16 / 9;'
        : aspect === '9:16'
          ? 'aspect-ratio: 9 / 16;'
          : aspect === 'fill'
            ? 'height: 100vh; min-height: 100%;'
            : 'aspect-ratio: 1 / 1;';
    const radiusCss = this._config.border_radius || '14px';

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; width: 100%; height: ${aspect === 'fill' ? '100%' : 'auto'}; }
        .stage {
          position: relative;
          width: 100%;
          ${ratioCss}
          overflow: hidden;
          border-radius: ${radiusCss};
          background: #070d18;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          user-select: none;
        }
        .layer { position: absolute; inset: 0; pointer-events: none; }
        .backdrop { width: 100%; height: 100%; object-fit: cover; object-position: ${aspect === '16:9' ? '50% 62%' : '50% 50%'}; transition: opacity 0.75s ease, filter 0.75s ease; }
        .backdrop-prev, .backdrop-cur { opacity: 1; z-index: 0; }
        .vignette { background: linear-gradient(180deg, rgba(6,10,18,0.10) 0%, rgba(6,10,18,0.03) 48%, rgba(6,10,18,0.22) 100%); z-index: 0; }
        .twilight { z-index: 0; transition: background 0.6s ease; }
        .celestial { position: absolute; pointer-events: none; z-index: 1; transition: left 0.4s ease, top 0.4s ease, filter 0.4s ease; }
        .sun-horizon { -webkit-mask-image: linear-gradient(180deg, #000 0%, #000 48%, transparent 66%); mask-image: linear-gradient(180deg, #000 0%, #000 48%, transparent 66%); }
        .stars { top: 0; left: 0; width: 100%; height: 46%; background-size: 100% 100%; background-repeat: no-repeat; z-index: 2; animation: wspTwinkle 5.5s ease-in-out infinite; }
        .meteor { top: 0; left: 0; width: 100%; height: 46%; background-size: 100% 100%; background-repeat: no-repeat; z-index: 2; animation: wspMeteor 18s linear infinite; }
        .meteor.boost { animation-duration: 6s; }
        .aurora { top: 0; left: -5%; width: 110%; height: 56%; background-size: 100% 100%; background-repeat: no-repeat; -webkit-mask-image: linear-gradient(90deg, transparent 0%, #000 14%, #000 86%, transparent 100%); mask-image: linear-gradient(90deg, transparent 0%, #000 14%, #000 86%, transparent 100%); z-index: 2; mix-blend-mode: screen; transition: opacity 0.8s ease, filter 0.8s ease; animation: wspAurora 16s ease-in-out infinite; }
        .clouds { top: 0; left: -50%; right: auto; bottom: auto; width: 200%; height: 52%; background-size: 25% 100%, 25% 100%; background-position: 0 8px, 12% 26px; background-repeat: repeat-x, repeat-x; -webkit-mask-image: linear-gradient(90deg, transparent 0%, #000 8%, #000 92%, transparent 100%); mask-image: linear-gradient(90deg, transparent 0%, #000 8%, #000 92%, transparent 100%); z-index: 2; transition: opacity 0.6s ease, filter 0.6s ease; animation: wspClouds 64s linear infinite; }
        .trees { width: 100%; height: 100%; object-fit: cover; object-position: ${aspect === '16:9' ? '50% 76%' : '50% 50%'}; z-index: 3; transition: filter 0.5s ease; }
        .trees.sway { transform-origin: bottom center; animation: wspSway 4.8s ease-in-out infinite; }
        .precip { inset: -240px -24px 0 -24px; background-size: 240px 240px; background-repeat: repeat; z-index: 4; }
        .rain { animation: wspRain 0.85s linear infinite; }
        .snow { animation: wspSnow 6.2s linear infinite; }
        .hail { animation: wspHail 0.55s linear infinite; }
        .wind { top: 0; left: -100%; right: auto; bottom: auto; width: 200%; height: 55%; background-size: 50% 100%; background-repeat: repeat-x; z-index: 4; animation: wspWind 6.5s linear infinite; }
        .leaves { top: 0; left: -100%; right: auto; bottom: auto; width: 200%; height: 100%; background-size: 50% 100%; background-repeat: repeat-x; z-index: 4; animation: wspWind 7.5s linear infinite; }
        .fireflies { z-index: 3; mix-blend-mode: screen; animation: wspFireflies 4.2s ease-in-out infinite; }
        .birds { top: 0; height: 46%; background-size: 100% 100%; background-repeat: no-repeat; z-index: 2; animation: wspBirds 26s linear infinite; }
        .fw-burst { position: absolute; pointer-events: none; z-index: 2; mix-blend-mode: screen; animation: wspFirework 1.85s cubic-bezier(0.16, 0.84, 0.38, 1) forwards; }
        .bolt { position: absolute; top: 0; width: 24%; height: 68%; object-fit: contain; pointer-events: none; z-index: 2; mix-blend-mode: screen; animation: wspBolt 0.55s ease-out forwards; }
        .sheet-flash { background: radial-gradient(circle at 50% 20%, rgba(224,242,254,0.48), transparent 72%); z-index: 2; animation: wspFlash 0.55s ease-out forwards; }
        .rainbow-double { position: absolute; inset: -4% -6% auto -6%; height: 62%; object-fit: contain; opacity: 0.32; filter: hue-rotate(18deg) blur(0.6px); transform: scaleX(-1); pointer-events: none; z-index: 2; }
        .party-tint { z-index: 2; mix-blend-mode: screen; opacity: 0.42; background: radial-gradient(circle at 25% 18%, rgba(244,114,182,0.28), transparent 48%), radial-gradient(circle at 78% 22%, rgba(56,189,248,0.26), transparent 48%); animation: wspParty 6s ease-in-out infinite; }

        /* Easter Egg Actors */
        .egg-layer { z-index: 3; overflow: hidden; }
        .egg-ufo { position: absolute; top: 14%; left: 0; width: 17%; aspect-ratio: 120 / 96; animation: wspUfo 11s cubic-bezier(0.35, 0.05, 0.25, 1) forwards; }
        .egg-santa { position: absolute; top: 13%; left: 0; width: 28%; animation: wspFlyLeft 16s linear forwards; }
        .egg-witch { position: absolute; top: 16%; left: 0; width: 22%; animation: wspFlyRight 14s linear forwards; }
        .egg-iss { position: absolute; top: 11%; left: 0; width: 5.5%; mix-blend-mode: screen; animation: wspIss 12s linear forwards; }
        .egg-balloon { position: absolute; top: 18%; left: 0; width: 11%; animation: wspBalloon 20s linear forwards; }
        .egg-jet { position: absolute; top: 10%; left: 0; width: 32%; opacity: 0.88; animation: wspJet 11s linear forwards; }
        .egg-owl { position: absolute; top: 19%; left: 0; width: 13%; animation: wspOwl 10s ease-in-out forwards; }
        .egg-kite { position: absolute; top: 15%; left: 66%; width: 11%; transform-origin: top center; animation: wspKite 16s ease-in-out forwards; }
        .egg-hill { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: ${aspect === '16:9' ? '50% 76%' : '50% 50%'}; animation: wspFadeHold 22s ease-in-out forwards; }
        .egg-fox { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: ${aspect === '16:9' ? '50% 76%' : '50% 50%'}; animation: wspFadeHold 14s ease-in-out forwards; }
        .egg-lanterns { position: absolute; inset: 0; width: 100%; height: 68%; object-fit: cover; mix-blend-mode: screen; animation: wspRiseSoft 16s ease-in-out forwards; }
        .egg-balloons { position: absolute; inset: 0; width: 100%; height: 78%; object-fit: cover; animation: wspRiseSoft 20s ease-in-out forwards; }

        /* Classic HUD (shown when no tiles array is configured) */
        .hud { position: absolute; inset: 0; z-index: 6; display: flex; flex-direction: column; justify-content: space-between; padding: 18px; color: #ffffff; pointer-events: none; }
        .hud-top { text-align: center; padding-top: 16px; text-shadow: 0 2px 14px rgba(2,6,23,0.78), 0 1px 3px rgba(2,6,23,0.65); }
        .temp { font-size: 46px; font-weight: 700; line-height: 1; letter-spacing: -0.02em; }
        .cond { margin-top: 6px; font-size: 13px; font-weight: 600; opacity: 0.94; }
        .frost-pill { align-self: center; padding: 4px 12px; border-radius: 999px; font-size: 11px; font-weight: 700; color: #e0f2fe; background: rgba(186,230,253,0.16); border: 1px solid rgba(186,230,253,0.36); }

        /* Responsive Dynamic Grid Overlay */
        .grid-guides {
          position: absolute;
          inset: 0;
          z-index: 9;
          display: grid;
          box-sizing: border-box;
          pointer-events: none;
        }
        .grid-guide-cell {
          border: 1px dashed rgba(255,255,255,0.28);
          border-radius: 12px;
          display: flex;
          align-items: flex-start;
          justify-content: flex-end;
          padding: 6px 8px;
          font-size: 10px;
          font-weight: 600;
          color: rgba(255,255,255,0.45);
        }
        .grid-overlay {
          position: absolute;
          inset: 0;
          z-index: 10;
          display: grid;
          box-sizing: border-box;
          pointer-events: none;
        }
        .tile-slot {
          min-width: 0;
          min-height: 0;
          display: flex;
          align-items: stretch;
          justify-content: stretch;
          pointer-events: auto;
          transition: opacity 0.35s ease, transform 0.35s ease;
        }
        .tile-slot.faded {
          opacity: 0;
          transform: translateY(6px);
          pointer-events: none;
        }
        .tile-btn {
          width: 100%;
          height: 100%;
          border: 1px solid rgba(255,255,255,0.18);
          border-radius: 16px;
          background: rgba(15, 23, 42, 0.44);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          color: #f8fafc;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 3px;
          padding: 8px 6px;
          cursor: pointer;
          box-sizing: border-box;
          text-align: center;
          box-shadow: 0 6px 20px rgba(2,6,23,0.30);
          transition: background 0.2s ease, border-color 0.2s ease, transform 0.12s ease;
        }
        .tile-btn:active { transform: scale(0.96); }
        .tile-btn.active {
          background: rgba(251, 191, 36, 0.24);
          border-color: rgba(253, 224, 71, 0.55);
          box-shadow: 0 6px 22px rgba(251, 191, 36, 0.22);
        }
        .tile-btn ha-icon { --mdc-icon-size: 22px; color: inherit; flex-shrink: 0; }
        .tile-btn.active ha-icon { color: #fde047; }
        .tile-label { font-size: 12px; font-weight: 600; line-height: 1.2; flex-shrink: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .tile-sub { font-size: 10.5px; opacity: 0.78; line-height: 1.1; flex-shrink: 0; }
        .tile-hud {
          width: 100%;
          padding: 0 6px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          color: #ffffff;
          text-align: center;
          text-shadow: 0 2px 14px rgba(2,6,23,0.78), 0 1px 3px rgba(2,6,23,0.65);
          cursor: pointer;
          box-sizing: border-box;
        }
        .tile-hud.hud-hero .t-temp { font-size: clamp(68px, 19vw, 96px); font-weight: 200; line-height: 1; letter-spacing: -0.03em; }
        .tile-hud.hud-hero .t-cond { margin-top: 8px; font-size: clamp(16px, 4.2vw, 21px); font-weight: 400; opacity: 0.94; }
        .tile-hud.hud-medium .t-temp { font-size: clamp(46px, 13vw, 68px); font-weight: 200; line-height: 1; letter-spacing: -0.02em; }
        .tile-hud.hud-medium .t-cond { margin-top: 6px; font-size: clamp(13px, 3.2vw, 16px); font-weight: 500; opacity: 0.94; }
        .tile-hud.hud-compact .t-temp { font-size: clamp(32px, 8vw, 44px); font-weight: 600; line-height: 1; letter-spacing: -0.02em; }
        .tile-hud.hud-compact .t-cond { margin-top: 4px; font-size: 12.5px; font-weight: 600; opacity: 0.94; }
        .tile-hud .t-time { margin-bottom: 4px; font-size: clamp(18px, 4.5vw, 26px); font-weight: 500; opacity: 0.92; letter-spacing: -0.01em; }
        .tile-hud .t-meta { margin-top: 5px; font-size: 12px; font-weight: 500; opacity: 0.84; }
        .tile-hud .t-pills { margin-top: 8px; display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; }
        .tile-hud .t-pill { display: inline-flex; align-items: center; gap: 4px; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 600; color: #f1f5f9; background: rgba(15, 23, 42, 0.42); border: 1px solid rgba(255,255,255,0.20); }
        .tile-hud .t-pill ha-icon { --mdc-icon-size: 13px; }
        .tile-hud .t-frost { margin-top: 6px; padding: 3px 10px; border-radius: 999px; font-size: 10.5px; font-weight: 700; color: #e0f2fe; background: rgba(186,230,253,0.16); border: 1px solid rgba(186,230,253,0.36); }
        .tile-clock {
          width: 100%;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          color: #ffffff;
          text-shadow: 0 2px 14px rgba(2,6,23,0.78);
        }
        .tile-clock .c-time { font-size: clamp(24px, 5.5vw, 38px); font-weight: 700; line-height: 1; letter-spacing: -0.02em; }
        .tile-clock .c-date { margin-top: 4px; font-size: 12px; font-weight: 600; opacity: 0.88; }
        .tile-light {
          position: relative;
          width: 100%;
          height: 100%;
          border-radius: 22px;
          padding: 14px 18px;
          box-sizing: border-box;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          gap: 10px;
          color: #f8fafc;
          background: linear-gradient(155deg, rgba(30, 41, 59, 0.52) 0%, rgba(15, 23, 42, 0.70) 100%);
          border: 1px solid rgba(255, 255, 255, 0.24);
          backdrop-filter: blur(18px);
          -webkit-backdrop-filter: blur(18px);
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.42);
          transition: background 0.25s ease, border-color 0.25s ease, box-shadow 0.25s ease;
        }
        .tile-light.active {
          background: linear-gradient(145deg, rgba(245, 158, 11, 0.36) 0%, rgba(180, 83, 9, 0.24) 100%);
          border-color: rgba(251, 191, 36, 0.52);
          box-shadow: 0 10px 30px rgba(245, 158, 11, 0.24);
        }
        .tile-light.party {
          background: linear-gradient(145deg, rgba(168, 85, 247, 0.46) 0%, rgba(236, 72, 153, 0.30) 100%);
          border-color: rgba(216, 180, 254, 0.56);
          box-shadow: 0 10px 30px rgba(168, 85, 247, 0.28);
          justify-content: center;
        }
        .tl-head {
          display: flex;
          align-items: center;
          gap: 12px;
          cursor: pointer;
          min-width: 0;
        }
        .tl-icon-wrap {
          width: 44px;
          height: 44px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          background: rgba(148, 163, 184, 0.22);
          color: #cbd5e1;
        }
        .tile-light.active .tl-icon-wrap { background: rgba(245, 158, 11, 0.32); color: #fbbf24; }
        .tile-light.party .tl-icon-wrap { background: rgba(192, 132, 252, 0.32); color: #f0abfc; }
        .tl-icon-wrap ha-icon { --mdc-icon-size: 24px; }
        .tl-info { min-width: 0; flex: 1; text-align: left; }
        .tl-name { font-size: 19px; font-weight: 600; line-height: 1.2; color: #f8fafc; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .tl-sub { font-size: 13.5px; color: #cbd5e1; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .tile-light.party .tl-sub { color: #f5d0fe; }
        .tl-dot {
          width: 13px;
          height: 13px;
          border-radius: 50%;
          flex-shrink: 0;
          align-self: flex-start;
          margin-top: 4px;
          background: rgba(148, 163, 184, 0.22);
          border: 1px solid rgba(148, 163, 184, 0.38);
        }
        .tl-dot.on { background: #2f81f7; border-color: #60a5fa; box-shadow: 0 0 14px 3px rgba(47, 129, 247, 0.85); }
        .tile-light.party .tl-dot { background: #e879f9; border-color: #f0abfc; box-shadow: 0 0 14px 4px rgba(232, 121, 249, 0.90); }
        .tl-slider-wrap { width: 100%; display: flex; align-items: center; }
        .tl-slider {
          -webkit-appearance: none;
          appearance: none;
          width: 100%;
          height: 30px;
          border-radius: 999px;
          outline: none;
          cursor: pointer;
          margin: 0;
          background: linear-gradient(90deg, #f59e0b 0%, #f59e0b var(--pct, 0%), rgba(148, 163, 184, 0.22) var(--pct, 0%), rgba(148, 163, 184, 0.22) 100%);
        }
        .tile-light.active .tl-slider {
          background: linear-gradient(90deg, #ff9800 0%, #ff9800 var(--pct, 0%), rgba(180, 83, 9, 0.35) var(--pct, 0%), rgba(180, 83, 9, 0.35) 100%);
        }
        .tl-slider::-webkit-slider-thumb {
          -webkit-appearance: none;
          appearance: none;
          width: 14px;
          height: 30px;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.92);
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
          border: none;
        }
        .tile-card-wrap { width: 100%; height: auto; display: flex; flex-direction: column; justify-content: center; }
        .tile-card-wrap.stretch { height: 100%; }
        .tile-card-wrap.stretch > * { height: 100%; }
        .tile-climate, .tile-media {
          width: 100%;
          height: 100%;
          border-radius: 18px;
          padding: 12px 14px;
          box-sizing: border-box;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          gap: 8px;
          color: #f8fafc;
          background: linear-gradient(155deg, rgba(30, 41, 59, 0.52) 0%, rgba(15, 23, 42, 0.70) 100%);
          border: 1px solid rgba(255, 255, 255, 0.22);
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
          box-shadow: 0 10px 26px rgba(0, 0, 0, 0.36);
          transition: background 0.25s ease, border-color 0.25s ease;
        }
        .tile-climate.heating { background: linear-gradient(145deg, rgba(234, 88, 12, 0.34) 0%, rgba(154, 52, 18, 0.24) 100%); border-color: rgba(251, 146, 60, 0.50); }
        .tile-climate.cooling { background: linear-gradient(145deg, rgba(14, 165, 233, 0.34) 0%, rgba(3, 105, 161, 0.24) 100%); border-color: rgba(56, 189, 248, 0.50); }
        .tile-media.playing { background: linear-gradient(145deg, rgba(99, 102, 241, 0.34) 0%, rgba(15, 23, 42, 0.62) 100%); border-color: rgba(129, 140, 248, 0.52); }
        .tc-head, .tm-head { display: flex; align-items: center; gap: 10px; cursor: pointer; min-width: 0; }
        .tc-head ha-icon, .tm-head ha-icon { --mdc-icon-size: 22px; flex-shrink: 0; color: #e2e8f0; }
        .tile-climate.heating .tc-head ha-icon { color: #fb923c; }
        .tile-climate.cooling .tc-head ha-icon { color: #38bdf8; }
        .tile-media.playing .tm-head ha-icon { color: #a5b4fc; }
        .tc-info, .tm-info { min-width: 0; flex: 1; text-align: left; }
        .tc-name, .tm-title { font-size: 14px; font-weight: 600; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .tc-sub, .tm-sub { font-size: 11.5px; opacity: 0.80; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .tc-controls, .tm-controls { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .tc-target { font-size: 18px; font-weight: 700; letter-spacing: -0.02em; }
        .tc-btn, .tm-btn {
          width: 34px; height: 34px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.22);
          background: rgba(255,255,255,0.10); color: #f8fafc; display: inline-flex; align-items: center; justify-content: center;
          cursor: pointer; font-size: 18px; font-weight: 600; flex-shrink: 0;
        }
        .tc-btn:active, .tm-btn:active { transform: scale(0.92); }
        .tm-btn ha-icon { --mdc-icon-size: 18px; }
        .tile-card-wrap.glass {
          border-radius: 16px;
          background: rgba(15, 23, 42, 0.42);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          border: 1px solid rgba(255,255,255,0.16);
          padding: 4px;
          box-sizing: border-box;
        }

        @keyframes wspClouds { 0% { transform: translate3d(0, 0, 0); } 100% { transform: translate3d(-25%, 0, 0); } }
        @keyframes wspTwinkle { 0%, 100% { opacity: 0.72; } 50% { opacity: 1; } }
        @keyframes wspMeteor { 0% { opacity: 0; transform: translate3d(52%, -32%, 0); } 5% { opacity: 1; } 14% { opacity: 0.85; transform: translate3d(-46%, 30%, 0); } 16%, 100% { opacity: 0; transform: translate3d(-46%, 30%, 0); } }
        @keyframes wspAurora { 0%, 100% { opacity: 0.72; transform: translateX(-2%) scaleY(1); } 50% { opacity: 0.96; transform: translateX(2%) scaleY(1.06); } }
        @keyframes wspRain { 0% { transform: translate3d(0, 0, 0); } 100% { transform: translate3d(0, 240px, 0); } }
        @keyframes wspSnow { 0% { transform: translate3d(0, 0, 0); } 50% { transform: translate3d(12px, 120px, 0); } 100% { transform: translate3d(0, 240px, 0); } }
        @keyframes wspHail { 0% { transform: translate3d(0, 0, 0); } 100% { transform: translate3d(0, 240px, 0); } }
        @keyframes wspWind { 0% { transform: translate3d(0, 0, 0); } 100% { transform: translate3d(50%, 0, 0); } }
        @keyframes wspSway { 0%, 100% { transform: rotate(0deg); } 50% { transform: rotate(0.45deg); } }
        @keyframes wspFireflies { 0%, 100% { opacity: 0.45; } 50% { opacity: 0.98; } }
        @keyframes wspBirds { 0% { opacity: 0; transform: translateX(-18%); } 10%, 88% { opacity: 0.78; } 100% { opacity: 0; transform: translateX(22%); } }
        @keyframes wspFirework { 0% { opacity: 0; transform: translate(-50%, -50%) scale(0.14); } 18% { opacity: 1; transform: translate(-50%, -50%) scale(0.9); } 65% { opacity: 0.92; transform: translate(-50%, -44%) scale(1.06); } 100% { opacity: 0; transform: translate(-50%, -34%) scale(1.16); } }
        @keyframes wspBolt { 0% { opacity: 0; } 12% { opacity: 1; } 24% { opacity: 0.25; } 36% { opacity: 0.96; } 100% { opacity: 0; } }
        @keyframes wspFlash { 0% { opacity: 0; } 12% { opacity: 0.92; } 34% { opacity: 0.4; } 100% { opacity: 0; } }
        @keyframes wspParty { 0%, 100% { opacity: 0.25; } 50% { opacity: 0.55; } }
        @keyframes wspUfo { 0% { opacity: 0; transform: translate3d(-120%, 6%, 0) scale(0.75); } 16% { opacity: 1; transform: translate3d(210%, 0%, 0) scale(1); } 48% { opacity: 1; transform: translate3d(235%, 2%, 0) scale(1.04); } 66% { opacity: 1; transform: translate3d(220%, -2%, 0) scale(1); } 100% { opacity: 0; transform: translate3d(680%, -18%, 0) scale(0.5); } }
        @keyframes wspFlyLeft { 0% { opacity: 0; transform: translate3d(420%, 8%, 0); } 8%, 90% { opacity: 0.96; } 100% { opacity: 0; transform: translate3d(-140%, -14%, 0); } }
        @keyframes wspFlyRight { 0% { opacity: 0; transform: translate3d(-130%, 6%, 0); } 8%, 90% { opacity: 0.94; } 100% { opacity: 0; transform: translate3d(480%, -10%, 0); } }
        @keyframes wspIss { 0% { opacity: 0; transform: translate3d(-120%, 140%, 0); } 10%, 90% { opacity: 0.95; } 100% { opacity: 0; transform: translate3d(1900%, -90%, 0); } }
        @keyframes wspBalloon { 0% { opacity: 0; transform: translate3d(-120%, 16%, 0); } 10%, 90% { opacity: 0.92; } 50% { transform: translate3d(380%, -10%, 0); } 100% { opacity: 0; transform: translate3d(960%, 8%, 0); } }
        @keyframes wspJet { 0% { opacity: 0; transform: translate3d(-120%, 10%, 0); } 10%, 88% { opacity: 0.88; } 100% { opacity: 0; transform: translate3d(380%, -8%, 0); } }
        @keyframes wspOwl { 0% { opacity: 0; transform: translate3d(-110%, 12%, 0); } 15%, 85% { opacity: 0.92; } 100% { opacity: 0; transform: translate3d(820%, -14%, 0); } }
        @keyframes wspKite { 0% { opacity: 0; transform: translate3d(-20%, 24%, 0) rotate(-6deg); } 15% { opacity: 0.92; } 50% { transform: translate3d(18%, -10%, 0) rotate(8deg); } 85% { opacity: 0.92; } 100% { opacity: 0; transform: translate3d(38%, 12%, 0) rotate(-4deg); } }
        @keyframes wspFadeHold { 0% { opacity: 0; } 12%, 85% { opacity: 0.94; } 100% { opacity: 0; } }
        @keyframes wspRiseSoft { 0% { opacity: 0; transform: translateY(14%); } 15%, 84% { opacity: 0.90; } 100% { opacity: 0; transform: translateY(-16%); } }
        .stage.motion-paused .layer,
        .stage.motion-paused .layer * {
          animation-play-state: paused !important;
          will-change: auto !important;
        }
        .stage.motion-paused .aurora,
        .stage.motion-paused .fireflies,
        .stage.motion-paused .party-tint {
          mix-blend-mode: normal !important;
        }
        @media (max-width: 540px) {
          .clouds { -webkit-mask-image: none; mask-image: none; }
          .tile-btn, .tile-light, .tile-climate, .tile-media, .tile-card-wrap.glass, .tl-pill {
            backdrop-filter: none !important;
            -webkit-backdrop-filter: none !important;
            box-shadow: 0 4px 12px rgba(2, 6, 23, 0.28);
          }
          .tile-btn { background: rgba(15, 23, 42, 0.68); }
          .tile-light { background: linear-gradient(155deg, rgba(30, 41, 59, 0.78) 0%, rgba(15, 23, 42, 0.88) 100%); }
          .tile-light.party { background: linear-gradient(145deg, rgba(147, 51, 234, 0.72) 0%, rgba(219, 39, 119, 0.56) 100%); }
        }
      </style>
      <div class="stage">
        <img class="layer backdrop backdrop-prev" alt="" style="display:none" />
        <img class="layer backdrop backdrop-cur" alt="" />
        <div class="layer vignette"></div>
        <div class="layer twilight"></div>
        <div class="layer fx-flash" style="display:none"></div>
        <img class="celestial cel-moon" alt="" style="display:none" />
        <img class="celestial cel-sun" alt="" style="display:none" />
        <div class="layer aurora" style="display:none"></div>
        <div class="layer party-tint" style="display:none"></div>
        <div class="layer stars" style="display:none"></div>
        <div class="layer meteor" style="display:none"></div>
        <img class="layer sun-rays" alt="" style="display:none; z-index:2; opacity:0.65;" />
        <img class="layer rainbow" alt="" style="display:none; z-index:2; height:58%; object-fit:contain;" />
        <img class="rainbow-double" alt="" style="display:none" />
        <div class="layer birds" style="display:none"></div>
        <div class="layer clouds" style="display:none"></div>
        <div class="layer fx-dynamic" style="z-index:2"></div>
        <div class="layer egg-layer"></div>
        <img class="layer horizon-lights" alt="" style="display:none; z-index:2; object-fit:cover;" />
        <img class="layer trees" alt="" style="display:none" />
        <img class="layer fireflies" alt="" style="display:none; object-fit:cover;" />
        <div class="layer precip precip-far" style="display:none"></div>
        <div class="layer precip precip-near" style="display:none"></div>
        <img class="layer fog" alt="" style="display:none; z-index:4; opacity:0.8; object-fit:cover;" />
        <div class="layer wind" style="display:none"></div>
        <div class="layer leaves" style="display:none"></div>
        <img class="layer frost" alt="" style="display:none; z-index:5; object-fit:cover;" />
        <div class="hud" style="display:none">
          <div class="hud-top">
            <div class="temp"></div>
            <div class="cond"></div>
          </div>
          <div class="frost-pill" style="display:none"></div>
        </div>
        <div class="grid-guides" style="display:none"></div>
        <div class="grid-overlay" style="display:none"></div>
      </div>
    `;
    this._root = this.shadowRoot.querySelector('.stage');
    this._root.addEventListener('click', (ev) => {
      if (ev.target.closest('.tile-slot')) return;
      if (this._config.grid?.tap_sky_toggles_fade) {
        this._localFaded = !this._localFaded;
        this._updateGridStates();
      }
    });
  }

  _buildGrid() {
    if (!this._root) return;
    const gridEl = this._root.querySelector('.grid-overlay');
    const guidesEl = this._root.querySelector('.grid-guides');
    if (!gridEl) return;
    this._tileRecords = [];
    gridEl.innerHTML = '';

    const tiles = this._config.tiles || [];
    const bp = this._resolveBreakpoint(this._stageWidth || 480);
    this._breakpoint = bp;
    const layout = this._config.grid[bp] || this._config.grid.panel;
    const cols = Math.max(1, layout.cols || 3);
    const rows = Math.max(1, layout.rows || 3);
    const colTemplate = `repeat(${cols}, minmax(0, 1fr))`;
    const rowTemplate = this._config.grid.row_template || `repeat(${rows}, minmax(0, 1fr))`;

    if (guidesEl) {
      guidesEl.innerHTML = '';
      if (this._config.grid.show_guides) {
        guidesEl.style.display = 'grid';
        guidesEl.style.gap = this._config.grid.gap;
        guidesEl.style.padding = this._config.grid.padding;
        guidesEl.style.gridTemplateColumns = colTemplate;
        guidesEl.style.gridTemplateRows = rowTemplate;
        for (let r = 1; r <= rows; r += 1) {
          for (let c = 1; c <= cols; c += 1) {
            const cell = document.createElement('div');
            cell.className = 'grid-guide-cell';
            cell.textContent = `${c},${r}`;
            guidesEl.appendChild(cell);
          }
        }
      } else {
        guidesEl.style.display = 'none';
      }
    }

    if (!tiles.length) {
      gridEl.style.display = 'none';
      return;
    }

    gridEl.style.display = 'grid';
    gridEl.style.gap = this._config.grid.gap;
    gridEl.style.padding = this._config.grid.padding;
    gridEl.style.gridTemplateColumns = colTemplate;
    gridEl.style.gridTemplateRows = rowTemplate;

    const valignMap = {
      top: 'flex-start',
      center: 'center',
      bottom: 'flex-end',
      stretch: 'stretch',
    };
    const alignMap = {
      left: 'flex-start',
      center: 'center',
      right: 'flex-end',
    };

    tiles.forEach((tile) => {
      if (Array.isArray(tile.only) && !tile.only.includes(bp)) return;
      if (tile.min_width && this._stageWidth < Number(tile.min_width)) return;

      const slot = document.createElement('div');
      slot.className = 'tile-slot';
      const col = resolveGridCoord(tile.col ?? 1, cols);
      const row = resolveGridCoord(tile.row ?? 1, rows);
      const colSpan = clamp(Number(tile.col_span || 1), 1, cols - col + 1);
      const rowSpan = clamp(Number(tile.row_span || 1), 1, rows - row + 1);
      slot.style.gridColumn = `${col} / span ${colSpan}`;
      slot.style.gridRow = `${row} / span ${rowSpan}`;

      const tType = tile.type || 'button';
      const defaultValign =
        tType === 'weather_hud' || tType === 'clock'
          ? 'center'
          : tType === 'card'
            ? (row + rowSpan - 1 >= rows || Number(tile.row) < 0 ? 'bottom' : 'center')
            : 'stretch';
      const valign = tile.valign || defaultValign;
      if (valignMap[valign]) slot.style.alignItems = valignMap[valign];

      const rec = { tile, slot, type: tType, cardEl: null };

      if (tType === 'weather_hud') {
        const hudSizeClass =
          rowSpan >= 2 && colSpan >= 3 ? 'hud-hero' : rowSpan >= 2 ? 'hud-medium' : 'hud-compact';
        slot.innerHTML = `
          <div class="tile-hud ${hudSizeClass}">
            <div class="t-time" style="display:none"></div>
            <div class="t-temp">--°</div>
            <div class="t-cond"></div>
            <div class="t-meta" style="display:none"></div>
            <div class="t-pills" style="display:none"></div>
            <div class="t-frost" style="display:none"></div>
          </div>
        `;
        const hudEl = slot.querySelector('.tile-hud');
        if (hudEl && alignMap[tile.align]) {
          hudEl.style.alignItems = alignMap[tile.align];
          hudEl.style.textAlign = tile.align;
          const pillsEl = hudEl.querySelector('.t-pills');
          if (pillsEl) pillsEl.style.justifyContent = alignMap[tile.align];
        }
        slot.addEventListener('click', () => this._runTileAction(tile.tap_action || { action: 'toggle_fade' }, tile));
      } else if (tType === 'light_slider') {
        const icon = escapeHtml(tile.icon || 'mdi:ceiling-light');
        const name = escapeHtml(tile.name || 'Light');
        slot.innerHTML = `
          <div class="tile-light">
            <div class="tl-head">
              <div class="tl-icon-wrap"><ha-icon icon="${icon}"></ha-icon></div>
              <div class="tl-info">
                <div class="tl-name">${name}</div>
                <div class="tl-sub">Off</div>
              </div>
              <div class="tl-dot" style="display:${tile.indicator_entity || tile.party_entity ? 'block' : 'none'}"></div>
            </div>
            <div class="tl-slider-wrap">
              <input class="tl-slider" type="range" min="0" max="100" value="0" />
            </div>
          </div>
        `;
        const head = slot.querySelector('.tl-head');
        const slider = slot.querySelector('.tl-slider');
        let holdTimer = null;
        let held = false;
        head.addEventListener('pointerdown', () => {
          held = false;
          if (!tile.hold_action && !tile.entity) return;
          holdTimer = window.setTimeout(() => {
            held = true;
            this._runTileAction(tile.hold_action || { action: 'more-info' }, tile);
          }, 520);
        });
        head.addEventListener('pointerup', () => { if (holdTimer) window.clearTimeout(holdTimer); });
        head.addEventListener('pointerleave', () => { if (holdTimer) window.clearTimeout(holdTimer); });
        head.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (held) return;
          const isParty = Boolean(tile.party_entity && this._hass?.states[tile.party_entity]?.state === 'on');
          if (isParty && tile.party_off_entity && this._hass) {
            this._hass.callService('homeassistant', 'turn_off', { entity_id: tile.party_off_entity });
            return;
          }
          this._runTileAction(tile.tap_action || (tile.entity ? { action: 'toggle' } : null), tile);
        });
        slider.addEventListener('click', (ev) => ev.stopPropagation());
        slider.addEventListener('pointerdown', (ev) => {
          ev.stopPropagation();
          rec.dragging = true;
        });
        slider.addEventListener('input', (ev) => {
          ev.stopPropagation();
          const pct = clamp(Number(ev.target.value), 0, 100);
          ev.target.style.setProperty('--pct', `${pct}%`);
          const sub = slot.querySelector('.tl-sub');
          if (sub) sub.textContent = pct > 0 ? `${pct}%` : 'Off';
        });
        const commitSlider = (ev) => {
          ev.stopPropagation();
          rec.dragging = false;
          if (!this._hass || !tile.entity) return;
          const pct = clamp(Number(ev.target.value), 0, 100);
          if (pct <= 0) {
            this._hass.callService('light', 'turn_off', { entity_id: tile.entity });
          } else {
            this._hass.callService('light', 'turn_on', { entity_id: tile.entity, brightness_pct: pct });
          }
        };
        slider.addEventListener('change', commitSlider);
        slider.addEventListener('pointerup', () => { rec.dragging = false; });
      } else if (tType === 'climate') {
        const icon = escapeHtml(tile.icon || 'mdi:thermostat');
        const name = escapeHtml(tile.name || 'Climate');
        const step = Number(tile.step || 0.5);
        slot.innerHTML = `
          <div class="tile-climate">
            <div class="tc-head">
              <ha-icon icon="${icon}"></ha-icon>
              <div class="tc-info">
                <div class="tc-name">${name}</div>
                <div class="tc-sub">--</div>
              </div>
            </div>
            <div class="tc-controls">
              <button type="button" class="tc-btn tc-down">−</button>
              <span class="tc-target">--°</span>
              <button type="button" class="tc-btn tc-up">+</button>
            </div>
          </div>
        `;
        slot.querySelector('.tc-head').addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (tile.entity) this._runTileAction({ action: 'more-info' }, tile);
        });
        const adjust = (delta) => (ev) => {
          ev.stopPropagation();
          if (!this._hass || !tile.entity) return;
          const cur = Number(this._hass.states[tile.entity]?.attributes?.temperature ?? 20);
          const next = Math.round((cur + delta) * 10) / 10;
          this._hass.callService('climate', 'set_temperature', { entity_id: tile.entity, temperature: next });
        };
        slot.querySelector('.tc-down').addEventListener('click', adjust(-step));
        slot.querySelector('.tc-up').addEventListener('click', adjust(step));
      } else if (tType === 'media') {
        const icon = escapeHtml(tile.icon || 'mdi:music');
        const name = escapeHtml(tile.name || 'Media');
        slot.innerHTML = `
          <div class="tile-media">
            <div class="tm-head">
              <ha-icon icon="${icon}"></ha-icon>
              <div class="tm-info">
                <div class="tm-title">${name}</div>
                <div class="tm-sub">Idle</div>
              </div>
            </div>
            <div class="tm-controls">
              <button type="button" class="tm-btn tm-prev"><ha-icon icon="mdi:skip-previous"></ha-icon></button>
              <button type="button" class="tm-btn tm-play"><ha-icon icon="mdi:play"></ha-icon></button>
              <button type="button" class="tm-btn tm-next"><ha-icon icon="mdi:skip-next"></ha-icon></button>
            </div>
          </div>
        `;
        slot.querySelector('.tm-head').addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (tile.entity) this._runTileAction({ action: 'more-info' }, tile);
        });
        const mediaCmd = (svc) => (ev) => {
          ev.stopPropagation();
          if (!this._hass || !tile.entity) return;
          this._hass.callService('media_player', svc, { entity_id: tile.entity });
        };
        slot.querySelector('.tm-prev').addEventListener('click', mediaCmd('media_previous_track'));
        slot.querySelector('.tm-play').addEventListener('click', mediaCmd('media_play_pause'));
        slot.querySelector('.tm-next').addEventListener('click', mediaCmd('media_next_track'));
      } else if (tType === 'clock') {
        slot.innerHTML = `<div class="tile-clock"><div class="c-time"></div><div class="c-date"></div></div>`;
        const clkEl = slot.querySelector('.tile-clock');
        if (clkEl && alignMap[tile.align]) {
          clkEl.style.alignItems = alignMap[tile.align];
          clkEl.style.textAlign = tile.align;
        }
      } else if (tType === 'card' && tile.card) {
        const wrap = document.createElement('div');
        wrap.className = `tile-card-wrap${valign === 'stretch' ? ' stretch' : ''}${tile.glass ? ' glass' : ''}`;
        slot.appendChild(wrap);
        if (window.loadCardHelpers) {
          window.loadCardHelpers().then((helpers) => {
            const el = helpers.createCardElement(tile.card);
            if (this._hass) el.hass = this._hass;
            rec.cardEl = el;
            wrap.appendChild(el);
          }).catch(() => {});
        }
      } else {
        const icon = escapeHtml(tile.icon || (tType === 'sensor' ? 'mdi:gauge' : 'mdi:lightbulb'));
        const name = escapeHtml(tile.name || '');
        slot.innerHTML = `
          <button class="tile-btn" type="button">
            <ha-icon icon="${icon}"></ha-icon>
            ${name ? `<span class="tile-label">${name}</span>` : ''}
            <span class="tile-sub"></span>
          </button>
        `;
        const btn = slot.querySelector('.tile-btn');
        let holdTimer = null;
        let held = false;
        btn.addEventListener('pointerdown', () => {
          held = false;
          if (!tile.hold_action && !tile.entity) return;
          holdTimer = window.setTimeout(() => {
            held = true;
            this._runTileAction(tile.hold_action || { action: 'more-info' }, tile);
          }, 520);
        });
        btn.addEventListener('pointerup', () => { if (holdTimer) window.clearTimeout(holdTimer); });
        btn.addEventListener('pointerleave', () => { if (holdTimer) window.clearTimeout(holdTimer); });
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (held) return;
          this._runTileAction(tile.tap_action || (tile.entity ? { action: 'toggle' } : null), tile);
        });
      }

      gridEl.appendChild(slot);
      this._tileRecords.push(rec);
    });

    this._updateClockTiles();
  }

  _runTileAction(actionCfg, tile) {
    if (!actionCfg || !this._hass) return;
    const act = actionCfg.action || 'toggle';
    if (act === 'none') return;
    if (act === 'toggle_fade') {
      this._localFaded = !this._localFaded;
      this._updateGridStates();
      return;
    }
    if (act === 'easter_egg') {
      this.triggerEasterEgg(actionCfg.egg || 'ufo');
      return;
    }
    if (act === 'toggle' && (actionCfg.entity || tile.entity)) {
      this._hass.callService('homeassistant', 'toggle', { entity_id: actionCfg.entity || tile.entity });
      return;
    }
    if (act === 'call-service' && actionCfg.service) {
      const [domain, svc] = actionCfg.service.split('.');
      if (domain && svc) {
        this._hass.callService(domain, svc, actionCfg.service_data || actionCfg.data || {}, actionCfg.target);
      }
      return;
    }
    if (act === 'navigate' && actionCfg.navigation_path) {
      window.history.pushState(null, '', actionCfg.navigation_path);
      window.dispatchEvent(new CustomEvent('location-changed', { bubbles: true, composed: true }));
      return;
    }
    if (act === 'url' && actionCfg.url_path) {
      window.open(actionCfg.url_path, '_blank');
      return;
    }
    if (act === 'more-info' && (actionCfg.entity || tile.entity)) {
      this.dispatchEvent(new CustomEvent('hass-more-info', {
        bubbles: true,
        composed: true,
        detail: { entityId: actionCfg.entity || tile.entity },
      }));
    }
  }

  _getPrecipInfo(cond) {
    let condText = '';
    if (this._config.condition_entity && this._hass) {
      const raw = String(this._hass.states[this._config.condition_entity]?.state || '').trim();
      if (raw && !['unknown', 'unavailable', 'none'].includes(raw.toLowerCase())) {
        condText = raw;
      }
    }

    let rate = null;
    let namedTier = '';
    if (this._config.precip_entity && this._hass) {
      const pObj = this._hass.states[this._config.precip_entity];
      if (pObj) {
        const s = String(pObj.state || '').trim().toLowerCase();
        const num = Number(s);
        if (!Number.isNaN(num) && s !== '') {
          rate = num;
        } else if (pObj.attributes?.precip_mm_h != null && !Number.isNaN(Number(pObj.attributes.precip_mm_h))) {
          rate = Number(pObj.attributes.precip_mm_h);
        }
        if (['drizzle', 'light', 'moderate', 'heavy'].includes(s)) {
          namedTier = s;
        }
      }
    }

    const low = condText.toLowerCase();
    let tier = 'moderate';
    if (low.includes('drizzle') || low.includes('mist') || (rate !== null && rate > 0 && rate < 0.5)) {
      tier = 'drizzle';
    } else if (low.includes('heavy') || low.includes('downpour') || low.includes('torrential') || cond === 'pouring' || cond === 'lightning-rainy' || (rate !== null && rate >= 7.5)) {
      tier = 'heavy';
    } else if (low.includes('light') || (rate !== null && rate >= 0.5 && rate < 2.5) || namedTier === 'light') {
      tier = 'light';
    } else if (namedTier) {
      tier = namedTier;
    }

    let label = condText;
    if (!label) {
      if (['rainy', 'pouring'].includes(cond) && (rate !== null || namedTier)) {
        label = tier === 'drizzle' ? 'Drizzle' : tier === 'light' ? 'Light Rain' : tier === 'heavy' ? (cond === 'pouring' ? 'Downpour' : 'Heavy Rain') : 'Rain';
      } else if (cond === 'snowy' && (rate !== null || namedTier)) {
        label = (tier === 'drizzle' || tier === 'light') ? 'Light Snow' : tier === 'heavy' ? 'Heavy Snow' : 'Snow';
      } else {
        label = getWeatherLabel(cond);
      }
    }

    return { tier, label, rate };
  }

  _getPreviewWeatherState() {
    const p = this._previewPreset;
    if (!p) return null;
    const presets = {
      sunny: { cond: 'sunny', label: 'Sunny', temp: 22, cov: 12, wind: 8, elev: 42, az: 165, tier: '', scene: '', fullMoon: false },
      light_rain: { cond: 'rainy', label: 'Light rain', temp: 10, cov: 85, wind: 14, elev: -12, az: 180, tier: 'light', scene: '', fullMoon: false },
      heavy_rain: { cond: 'pouring', label: 'Heavy rain', temp: 9, cov: 100, wind: 28, elev: -12, az: 180, tier: 'heavy', scene: '', fullMoon: false },
      snow: { cond: 'snowy', label: 'Snow', temp: -1, cov: 92, wind: 10, elev: -12, az: 180, tier: 'moderate', scene: '', fullMoon: false },
      storm: { cond: 'lightning-rainy', label: 'Thunderstorm', temp: 14, cov: 100, wind: 34, elev: -15, az: 180, tier: 'heavy', scene: '', fullMoon: false },
      full_moon: { cond: 'clear-night', label: 'Clear', temp: 8, cov: 10, wind: 6, elev: -20, az: 180, tier: '', scene: '', fullMoon: true },
      christmas: { cond: 'snowy', label: 'Christmas Eve', temp: 0, cov: 40, wind: 6, elev: -18, az: 180, tier: 'light', scene: 'event_christmas', fullMoon: false },
    };
    return presets[p] || null;
  }

  _formatHudCondition(cond, tile = {}, now = new Date(), labelOverride = '') {
    const showCond = tile.show_condition !== false;
    const showDate = tile.show_date !== false;
    const parts = [];
    if (showCond) parts.push(labelOverride || this._getPrecipInfo(cond).label);
    if (showDate) {
      parts.push(now.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }));
    }
    return parts.join(' · ');
  }

  _updateClockTiles() {
    if (!this._tileRecords.length) return;
    const now = new Date();
    const dateStr = now.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    const prev = this._getPreviewWeatherState();
    this._tileRecords.forEach((rec) => {
      if (rec.type === 'weather_hud') {
        const cEl = rec.slot.querySelector('.t-cond');
        const timeEl = rec.slot.querySelector('.t-time');
        if (cEl) {
          const txt = this._formatHudCondition(prev ? prev.cond : this._lastWeatherCond, rec.tile, now, prev?.label || '');
          cEl.style.display = txt ? 'block' : 'none';
          cEl.textContent = txt;
        }
        if (timeEl) {
          if (rec.tile.show_time) {
            const h24 = rec.tile.format !== '12h';
            timeEl.style.display = 'block';
            timeEl.textContent = now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: !h24 });
          } else {
            timeEl.style.display = 'none';
          }
        }
        return;
      }
      if (rec.type !== 'clock') return;
      const h24 = rec.tile.format !== '12h';
      const timeStr = now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: !h24 });
      const tEl = rec.slot.querySelector('.c-time');
      const dEl = rec.slot.querySelector('.c-date');
      if (tEl) tEl.textContent = timeStr;
      if (dEl) dEl.textContent = dateStr;
    });
  }

  _updateGridStates() {
    if (!this._hass || !this._tileRecords.length) return;
    const fadeEntity = this._config.grid?.fade_entity;
    const entityVisible = !fadeEntity || this._hass.states[fadeEntity]?.state === 'on';
    const controlsVisible = entityVisible && !this._localFaded;
    const weather = this._hass.states[this._config.weather_entity];
    const attrs = weather?.attributes || {};
    const prev = this._getPreviewWeatherState();
    const temp = prev ? prev.temp : Number(attrs.temperature ?? 12);
    const cond = prev ? prev.cond : String(weather?.state || 'sunny');
    this._lastWeatherCond = cond;
    const now = new Date();

    this._tileRecords.forEach((rec) => {
      const shouldFade = rec.tile.fade !== false && !controlsVisible;
      rec.slot.classList.toggle('faded', shouldFade);

      if (rec.type === 'weather_hud') {
        const tEl = rec.slot.querySelector('.t-temp');
        const cEl = rec.slot.querySelector('.t-cond');
        const timeEl = rec.slot.querySelector('.t-time');
        const mEl = rec.slot.querySelector('.t-meta');
        const pillsEl = rec.slot.querySelector('.t-pills');
        const fEl = rec.slot.querySelector('.t-frost');

        if (timeEl) {
          if (rec.tile.show_time) {
            const h24 = rec.tile.format !== '12h';
            timeEl.style.display = 'block';
            timeEl.textContent = now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: !h24 });
          } else {
            timeEl.style.display = 'none';
          }
        }
        if (tEl) {
          tEl.style.display = rec.tile.show_temp !== false ? 'block' : 'none';
          tEl.textContent = `${Math.round(temp)}°`;
        }
        if (cEl) {
          const txt = this._formatHudCondition(cond, rec.tile, now, prev?.label || '');
          cEl.style.display = txt ? 'block' : 'none';
          cEl.textContent = txt;
        }
        if (mEl) {
          const metaParts = [];
          if (rec.tile.show_feels_like) {
            const feelsRaw = prev
              ? prev.temp - 2
              : rec.tile.feels_like_entity
                ? this._hass.states[rec.tile.feels_like_entity]?.state
                : attrs.apparent_temperature ?? attrs.feels_like;
            if (feelsRaw != null && !Number.isNaN(Number(feelsRaw))) {
              metaParts.push(`Feels ${Math.round(Number(feelsRaw))}°`);
            }
          }
          if (rec.tile.show_humidity && attrs.humidity != null) {
            metaParts.push(`${Math.round(Number(prev ? prev.cov : attrs.humidity))}%`);
          }
          if (rec.tile.show_wind && (prev || attrs.wind_speed != null)) {
            const unit = attrs.wind_speed_unit || 'km/h';
            metaParts.push(`${Math.round(Number(prev ? prev.wind : attrs.wind_speed))} ${unit}`);
          }
          mEl.style.display = metaParts.length ? 'block' : 'none';
          mEl.textContent = metaParts.join(' · ');
        }
        if (pillsEl) {
          const extras = Array.isArray(rec.tile.extra_entities) ? rec.tile.extra_entities.slice(0, 3) : [];
          if (extras.length) {
            pillsEl.style.display = 'flex';
            pillsEl.innerHTML = extras.map((ex) => {
              const eId = typeof ex === 'string' ? ex : ex?.entity;
              const st = eId ? this._hass.states[eId] : null;
              if (!st) return '';
              const unit = st.attributes?.unit_of_measurement || '';
              const lbl = (typeof ex === 'object' && ex.label) ? `${escapeHtml(ex.label)} ` : '';
              const iconHtml = (typeof ex === 'object' && ex.icon) ? `<ha-icon icon="${escapeHtml(ex.icon)}"></ha-icon>` : '';
              return `<span class="t-pill">${iconHtml}${lbl}${escapeHtml(st.state)}${unit ? ` ${escapeHtml(unit)}` : ''}</span>`;
            }).join('');
          } else {
            pillsEl.style.display = 'none';
          }
        }
        if (fEl) {
          const showFrost = rec.tile.show_frost_pill !== false && temp <= 1;
          fEl.style.display = showFrost ? 'inline-flex' : 'none';
          if (showFrost) fEl.textContent = `❄ Frost · ${Math.round(temp)}°`;
        }
        return;
      }

      if (rec.type === 'light_slider') {
        const card = rec.slot.querySelector('.tile-light');
        const iconEl = rec.slot.querySelector('.tl-icon-wrap ha-icon');
        const nameEl = rec.slot.querySelector('.tl-name');
        const subEl = rec.slot.querySelector('.tl-sub');
        const dotEl = rec.slot.querySelector('.tl-dot');
        const sliderWrap = rec.slot.querySelector('.tl-slider-wrap');
        const slider = rec.slot.querySelector('.tl-slider');
        if (!card) return;

        const isParty = Boolean(rec.tile.party_entity && this._hass.states[rec.tile.party_entity]?.state === 'on');
        card.classList.toggle('party', isParty);
        if (isParty) {
          card.classList.remove('active');
          if (iconEl) iconEl.setAttribute('icon', 'mdi:party-popper');
          if (nameEl) nameEl.textContent = 'Party Mode';
          const mediaTitle = rec.tile.media_entity ? this._hass.states[rec.tile.media_entity]?.attributes?.media_title : '';
          if (subEl) subEl.textContent = `${mediaTitle || 'Music Sync Active'} · Tap to stop`;
          if (sliderWrap) sliderWrap.style.display = 'none';
          if (dotEl) dotEl.style.display = 'block';
          return;
        }

        if (sliderWrap) sliderWrap.style.display = 'flex';
        const stObj = rec.tile.entity ? this._hass.states[rec.tile.entity] : null;
        const isOn = stObj?.state === 'on';
        const pct = isOn
          ? (stObj?.attributes?.brightness != null ? Math.round((Number(stObj.attributes.brightness) / 255) * 100) : 100)
          : 0;
        card.classList.toggle('active', isOn);
        if (iconEl) iconEl.setAttribute('icon', rec.tile.icon || 'mdi:ceiling-light');
        if (nameEl) nameEl.textContent = rec.tile.name || stObj?.attributes?.friendly_name || 'Light';
        if (!rec.dragging) {
          if (subEl) subEl.textContent = isOn ? `${pct}%` : 'Off';
          if (slider) {
            slider.value = String(pct);
            slider.style.setProperty('--pct', `${pct}%`);
          }
        }
        if (dotEl) {
          if (rec.tile.indicator_entity) {
            dotEl.style.display = 'block';
            dotEl.classList.toggle('on', this._hass.states[rec.tile.indicator_entity]?.state === 'on');
          } else {
            dotEl.style.display = 'none';
          }
        }
        return;
      }

      if (rec.type === 'climate') {
        const card = rec.slot.querySelector('.tile-climate');
        const nameEl = rec.slot.querySelector('.tc-name');
        const subEl = rec.slot.querySelector('.tc-sub');
        const tgtEl = rec.slot.querySelector('.tc-target');
        const stObj = rec.tile.entity ? this._hass.states[rec.tile.entity] : null;
        if (!card || !stObj) return;
        const a = stObj.attributes || {};
        const hvac = String(stObj.state || 'off').toLowerCase();
        const act = String(a.hvac_action || hvac).toLowerCase();
        card.classList.toggle('heating', act === 'heating' || hvac === 'heat');
        card.classList.toggle('cooling', act === 'cooling' || hvac === 'cool');
        if (nameEl && !rec.tile.name) nameEl.textContent = a.friendly_name || 'Climate';
        const curT = a.current_temperature != null ? `${Number(a.current_temperature).toFixed(1)}°` : '--';
        if (subEl) subEl.textContent = `${curT} · ${act.charAt(0).toUpperCase() + act.slice(1)}`;
        if (tgtEl) tgtEl.textContent = a.temperature != null ? `${Number(a.temperature).toFixed(1)}°` : '--°';
        return;
      }

      if (rec.type === 'media') {
        const card = rec.slot.querySelector('.tile-media');
        const titleEl = rec.slot.querySelector('.tm-title');
        const subEl = rec.slot.querySelector('.tm-sub');
        const playIcon = rec.slot.querySelector('.tm-play ha-icon');
        const stObj = rec.tile.entity ? this._hass.states[rec.tile.entity] : null;
        if (!card || !stObj) return;
        const a = stObj.attributes || {};
        const isPlaying = stObj.state === 'playing';
        card.classList.toggle('playing', isPlaying);
        if (titleEl) titleEl.textContent = a.media_title || rec.tile.name || a.friendly_name || 'Media';
        if (subEl) subEl.textContent = a.media_artist || (isPlaying ? 'Playing' : stObj.state === 'paused' ? 'Paused' : 'Idle');
        if (playIcon) playIcon.setAttribute('icon', isPlaying ? 'mdi:pause' : 'mdi:play');
        return;
      }

      if (rec.type === 'button' || rec.type === 'sensor') {
        const stObj = rec.tile.entity ? this._hass.states[rec.tile.entity] : null;
        const btn = rec.slot.querySelector('.tile-btn');
        const sub = rec.slot.querySelector('.tile-sub');
        const lbl = rec.slot.querySelector('.tile-label');
        if (!btn) return;
        if (!stObj) {
          btn.classList.remove('active');
          if (sub) sub.textContent = rec.tile.subtitle || '';
          return;
        }
        const st = String(stObj.state || '');
        const isOn = ['on', 'playing', 'home', 'open', 'heat', 'cooling'].includes(st);
        btn.classList.toggle('active', isOn);
        if (lbl && !rec.tile.name) lbl.textContent = stObj.attributes?.friendly_name || '';
        if (sub) {
          if (rec.type === 'sensor') {
            const unit = stObj.attributes?.unit_of_measurement || '';
            sub.textContent = `${st}${unit ? ` ${unit}` : ''}`;
          } else if (st === 'on' && stObj.attributes?.brightness != null) {
            sub.textContent = `${Math.round((Number(stObj.attributes.brightness) / 255) * 100)}%`;
          } else {
            sub.textContent = st === 'on' ? 'On' : st === 'off' ? 'Off' : st;
          }
        }
      }
    });
  }

  _clearEasterTimers() {
    this._easterTimers.forEach((t) => window.clearTimeout(t));
    this._easterTimers.clear();
  }

  _playEasterEgg(slug, forced = false) {
    if (!this._root) return;
    const host = this._root.querySelector('.egg-layer');
    if (!host) return;

    const durations = {
      ufo: 11200,
      santa: 16200,
      witch: 14200,
      iss: 12200,
      balloon: 20200,
      jet: 11200,
      owl: 10200,
      kite: 16200,
      wolf: 22200,
      fox: 14200,
      lanterns: 16200,
      balloons: 20200,
      double_rainbow: 18000,
      blood_moon: 24000,
    };
    const dur = durations[slug] || 14000;
    this._activeEgg = slug;
    this._eggExpiresAt = Date.now() + dur;
    if (!forced) {
      try {
        window.localStorage.setItem(EGG_STORAGE_KEY, String(Date.now()));
      } catch (_) {}
    }

    if (slug === 'double_rainbow' || slug === 'blood_moon') {
      this._lastRenderKey = '';
      this._render();
      const t = window.setTimeout(() => {
        this._easterTimers.delete(t);
        if (this._activeEgg === slug) {
          this._activeEgg = null;
          this._lastRenderKey = '';
          this._render();
        }
      }, dur);
      this._easterTimers.add(t);
      return;
    }

    const map = {
      ufo: { file: 'easter_ufo.svg', cls: 'egg-ufo' },
      santa: { file: 'easter_santa_sleigh.svg', cls: 'egg-santa' },
      witch: { file: 'easter_witch.svg', cls: 'egg-witch' },
      iss: { file: 'easter_iss.svg', cls: 'egg-iss' },
      balloon: { file: 'easter_balloon.svg', cls: 'egg-balloon' },
      jet: { file: 'easter_jet_contrail.svg', cls: 'egg-jet' },
      owl: { file: 'easter_owl.svg', cls: 'egg-owl' },
      kite: { file: 'easter_kite.svg', cls: 'egg-kite' },
      wolf: { file: 'easter_wolf_hill.svg', cls: 'egg-hill' },
      fox: { file: 'easter_fox.svg', cls: 'egg-fox' },
      lanterns: { file: 'easter_lanterns.svg', cls: 'egg-lanterns' },
      balloons: { file: 'easter_balloons_bday.svg', cls: 'egg-balloons' },
    };
    const spec = map[slug];
    if (!spec) return;

    const img = document.createElement('img');
    img.className = spec.cls;
    img.alt = '';
    img.src = this._asset(`effects/${spec.file}`);
    host.appendChild(img);

    const t = window.setTimeout(() => {
      this._easterTimers.delete(t);
      img.remove();
      if (this._activeEgg === slug) this._activeEgg = null;
    }, dur + 200);
    this._easterTimers.add(t);
  }

  _maybeRollEasterEgg(ctx) {
    const cfg = this._config.easter_eggs;
    if (!cfg.enabled) return;

    // 1. Check explicit preview_egg / preview_entity trigger
    if (cfg.preview_egg && EASTER_EGG_SLUGS.has(cfg.preview_egg)) {
      if (this._activeEgg !== cfg.preview_egg) this._playEasterEgg(cfg.preview_egg, true);
      return;
    }
    if (cfg.preview_entity && this._hass) {
      const pv = String(this._hass.states[cfg.preview_entity]?.state || '').toLowerCase().trim();
      if (pv !== this._lastPreviewEntityState) {
        this._lastPreviewEntityState = pv;
        if (EASTER_EGG_SLUGS.has(pv)) {
          this._playEasterEgg(pv, true);
          return;
        }
      }
    }

    // 2. Wake-entity gating or 15-minute idle roll check
    let shouldRoll = false;
    if (cfg.wake_entity && this._hass) {
      const ws = this._hass.states[cfg.wake_entity]?.state || 'off';
      if (this._lastWakeState !== 'on' && ws === 'on') shouldRoll = true;
      this._lastWakeState = ws;
    } else if (Date.now() - this._lastAutoRollAt > 15 * 60 * 1000) {
      shouldRoll = true;
    }
    if (!shouldRoll) return;
    this._lastAutoRollAt = Date.now();

    // 3. Enforce multi-hour cooldown
    let lastTs = 0;
    try {
      lastTs = Number(window.localStorage.getItem(EGG_STORAGE_KEY) || 0);
    } catch (_) {}
    if (Date.now() - lastTs < cfg.cooldown_hours * 3600 * 1000) return;

    // 4. Calendar special guarantees on wake if not in cooldown
    if (ctx.scene === 'event_christmas' && ctx.night) {
      this._playEasterEgg('santa');
      return;
    }
    if (ctx.scene === 'event_halloween' && ctx.night) {
      this._playEasterEgg('witch');
      return;
    }
    if (ctx.isBirthday && !ctx.night) {
      this._playEasterEgg('balloons');
      return;
    }

    // 5. Rare probability roll (default 1 in 50)
    if (Math.random() >= cfg.chance) return;

    const pool = [];
    if (ctx.night) {
      if (ctx.fullMoon) pool.push('wolf', 'wolf', 'blood_moon');
      if (ctx.cov < 65 && !ctx.hasPrecip) pool.push('ufo', 'iss', 'owl');
      if ((ctx.m >= 6 && ctx.m <= 8) || (ctx.m === 2 && ctx.d === 14)) pool.push('lanterns');
    } else if (ctx.dawn || ctx.dusk || ctx.cond === 'fog') {
      pool.push('fox');
      if (ctx.wind < 18 && !ctx.hasPrecip) pool.push('balloon');
      if (ctx.dusk) pool.push('ufo');
    } else {
      if (ctx.clearSky) pool.push('jet');
      if (ctx.wind < 18 && !ctx.hasPrecip) pool.push('balloon');
      if (ctx.wind >= 18 && !ctx.hasPrecip) pool.push('kite');
      if (ctx.rainbowOn) pool.push('double_rainbow');
    }
    if (!pool.length) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    this._playEasterEgg(pick);
  }

  _startFireworks() {
    if (this._fireworksActive) return;
    this._fireworksActive = true;
    const spawn = () => {
      if (!this._fireworksActive || !this._root) return;
      const host = this._root.querySelector('.fx-dynamic');
      if (!host) return;
      const pool = FIREWORK_VARIANTS.filter((v) => v !== this._lastFirework);
      const variant = pool[Math.floor(Math.random() * pool.length)] || FIREWORK_VARIANTS[0];
      this._lastFirework = variant;

      const img = document.createElement('img');
      img.className = 'fw-burst';
      img.src = this._asset(`effects/${variant}.svg`);
      const size = 16 + Math.random() * 13;
      const dur = 1500 + Math.floor(Math.random() * 850);
      img.style.left = `${(14 + Math.random() * 72).toFixed(1)}%`;
      img.style.top = `${(10 + Math.random() * 34).toFixed(1)}%`;
      img.style.width = `${size.toFixed(1)}%`;
      img.style.height = `${size.toFixed(1)}%`;
      img.style.animationDuration = `${dur}ms`;
      host.appendChild(img);

      const rm = window.setTimeout(() => {
        this._fireworkTimers.delete(rm);
        img.remove();
      }, dur + 80);
      this._fireworkTimers.add(rm);
    };

    const loop = (delay) => {
      const t = window.setTimeout(() => {
        this._fireworkTimers.delete(t);
        if (!this._fireworksActive) return;
        spawn();
        if (Math.random() < 0.25) {
          const c = window.setTimeout(() => {
            this._fireworkTimers.delete(c);
            spawn();
          }, 220 + Math.floor(Math.random() * 260));
          this._fireworkTimers.add(c);
        }
        loop(650 + Math.floor(Math.random() * 1650));
      }, delay);
      this._fireworkTimers.add(t);
    };
    loop(200);
  }

  _stopFireworks() {
    this._fireworksActive = false;
    this._fireworkTimers.forEach((t) => window.clearTimeout(t));
    this._fireworkTimers.clear();
  }

  _startLightning() {
    if (this._lightningActive) return;
    this._lightningActive = true;
    const strike = () => {
      if (!this._lightningActive || !this._root) return;
      const host = this._root.querySelector('.fx-dynamic');
      const flashEl = this._root.querySelector('.fx-flash');
      if (!host) return;
      const variant = LIGHTNING_VARIANTS[Math.floor(Math.random() * LIGHTNING_VARIANTS.length)];
      const bolt = document.createElement('img');
      bolt.className = 'bolt';
      bolt.src = this._asset(`effects/${variant}.svg`);
      bolt.style.left = `${(12 + Math.random() * 64).toFixed(1)}%`;
      host.appendChild(bolt);
      if (flashEl) {
        flashEl.style.display = 'block';
        flashEl.style.animation = 'none';
        void flashEl.offsetWidth;
        flashEl.style.animation = '';
      }
      const rm = window.setTimeout(() => {
        this._lightningTimers.delete(rm);
        bolt.remove();
        if (flashEl) flashEl.style.display = 'none';
      }, 600);
      this._lightningTimers.add(rm);
    };

    const loop = (delay) => {
      const t = window.setTimeout(() => {
        this._lightningTimers.delete(t);
        if (!this._lightningActive) return;
        strike();
        loop(1800 + Math.floor(Math.random() * 4400));
      }, delay);
      this._lightningTimers.add(t);
    };
    loop(450);
  }

  _stopLightning() {
    this._lightningActive = false;
    this._lightningTimers.forEach((t) => window.clearTimeout(t));
    this._lightningTimers.clear();
  }

  _startMeteorBoost() {
    if (this._meteorBoostActive) return;
    this._meteorBoostActive = true;
    const burst = () => {
      if (!this._meteorBoostActive || !this._root) return;
      const host = this._root.querySelector('.fx-dynamic');
      if (!host) return;
      const img = document.createElement('img');
      img.className = 'layer meteor boost';
      img.src = this._asset('effects/shooting_star.svg');
      img.style.left = `${(-18 + Math.random() * 36).toFixed(1)}%`;
      img.style.top = `${(Math.random() * 16).toFixed(1)}%`;
      host.appendChild(img);
      const rm = window.setTimeout(() => {
        this._meteorBoostTimers.delete(rm);
        img.remove();
      }, 6100);
      this._meteorBoostTimers.add(rm);
      const next = window.setTimeout(() => {
        this._meteorBoostTimers.delete(next);
        burst();
      }, 2400 + Math.floor(Math.random() * 3500));
      this._meteorBoostTimers.add(next);
    };
    const t = window.setTimeout(() => {
      this._meteorBoostTimers.delete(t);
      burst();
    }, 900);
    this._meteorBoostTimers.add(t);
  }

  _stopMeteorBoost() {
    this._meteorBoostActive = false;
    this._meteorBoostTimers.forEach((t) => window.clearTimeout(t));
    this._meteorBoostTimers.clear();
  }

  _render() {
    if (!this._root || !this._hass) return;
    const weather = this._hass.states[this._config.weather_entity];
    const sun = this._hass.states[this._config.sun_entity];
    if (!weather) return;

    const now = new Date();
    const m = now.getMonth() + 1;
    const d = now.getDate();
    const h = now.getHours();
    const prev = this._getPreviewWeatherState();
    const cond = prev ? prev.cond : String(weather.state || 'sunny');
    const attrs = weather.attributes || {};
    const temp = prev ? prev.temp : Number(attrs.temperature ?? 12);
    const cov = prev ? prev.cov : Number(attrs.cloud_coverage ?? 0);
    const wind = prev ? prev.wind : Number(attrs.wind_speed ?? 0);
    const elev = prev ? prev.elev : Number(sun?.attributes?.elevation ?? -15);
    const rising = Boolean(sun?.attributes?.rising);
    const az = prev ? prev.az : Number(sun?.attributes?.azimuth ?? 180);
    const previewTier = prev ? prev.tier : '';
    const previewForceScene = prev ? prev.scene : '';
    const previewFullMoon = prev ? prev.fullMoon : false;

    const auroraState = this._config.aurora_entity ? this._hass.states[this._config.aurora_entity] : null;
    const auroraRaw = auroraState ? String(auroraState.state || '').trim().toLowerCase() : '';
    const auroraNum = Number(auroraRaw);
    let auroraLevel = 0;
    if (auroraRaw === 'red') auroraLevel = 3;
    else if (auroraRaw === 'amber') auroraLevel = 2;
    else if (auroraRaw === 'yellow') auroraLevel = 1;
    else if (Number.isFinite(auroraNum)) {
      if (auroraNum >= 7) auroraLevel = 3;
      else if (auroraNum >= 6) auroraLevel = 2;
      else if (auroraNum >= 5) auroraLevel = 1;
      else if (auroraNum >= 1 && auroraNum <= 3) auroraLevel = Math.round(auroraNum);
    }
    const partyOn = Boolean(
      this._config.easter_eggs.party_entity &&
      this._hass.states[this._config.easter_eggs.party_entity]?.state === 'on'
    );

    const hasPrecip = ['rainy', 'pouring', 'lightning', 'lightning-rainy', 'snowy', 'snowy-rainy', 'hail', 'fog'].includes(cond);
    const heavyCloud = hasPrecip || cov >= 60 || cond === 'cloudy';
    const nightThreshold = heavyCloud ? -1.5 : -3.5;
    const night = elev < nightThreshold;
    const dawn = elev >= nightThreshold && elev <= 8 && rising;
    const dusk = elev >= nightThreshold && elev <= 8 && !rising;
    const lunarNum = previewFullMoon ? 15 : computeLunarDayNumber(now);
    const fullMoon = lunarNum >= 14 && lunarNum <= 16;

    let scene = 'day_sunny';
    if (previewForceScene) scene = previewForceScene;
    else if (m === 12 && (d === 24 || d === 25) && night) scene = 'event_christmas';
    else if (m === 10 && d >= 28 && d <= 31 && night) scene = 'event_halloween';
    else if (dawn) scene = 'day_dawn';
    else if (dusk) scene = 'day_dusk';
    else if (night) scene = 'night_clear';

    const eventScene = scene.startsWith('event_');
    const clearSky = cov < 45 && !hasPrecip;
    const rainbowOn = !night && !eventScene && elev > 5 && elev < 42 && cond === 'rainy' && cov < 60;
    const isBirthday = isBirthdayDate(now, this._config.easter_eggs.birthdays);

    this._maybeRollEasterEgg({
      scene, night, dawn, dusk, cond, cov, wind, hasPrecip, clearSky, rainbowOn, fullMoon, isBirthday, m, d,
    });

    const stormOn = ['lightning', 'lightning-rainy'].includes(cond);
    const fireworksOn = this._config.enable_fireworks && (isHolidayFireworksNight(now, elev) || (isBirthday && night));
    const meteorShowerOn = night && clearSky && isMeteorShowerNight(now, elev);

    if (fireworksOn) this._startFireworks();
    else this._stopFireworks();

    if (stormOn) this._startLightning();
    else this._stopLightning();

    if (meteorShowerOn) this._startMeteorBoost();
    else this._stopMeteorBoost();

    const activeEggKey = this._activeEgg && Date.now() < this._eggExpiresAt ? this._activeEgg : '';
    const precipInfo = prev
      ? { tier: previewTier || 'moderate', label: prev.label || getWeatherLabel(cond), rate: null }
      : this._getPrecipInfo(cond);
    const stageEl = this._root;
    if (stageEl) {
      const bpNow = this._resolveBreakpoint(this._stageWidth || 480);
      const wakeEntity = this._config.easter_eggs?.wake_entity;
      const wakeOff = Boolean(wakeEntity && (this._hass.states[wakeEntity]?.state || 'off') === 'off');
      stageEl.classList.toggle('motion-paused', bpNow === 'panel' && wakeOff && !partyOn);
    }
    const renderKey = `${scene}|${cond}|${precipInfo.tier}|${precipInfo.label}|${Math.round(temp)}|${Math.round(cov)}|${Math.round(elev)}|${Math.round(az)}|${auroraLevel}|${h}|${partyOn}|${activeEggKey}|${this._previewPreset}`;
    if (renderKey === this._lastRenderKey) return;
    this._lastRenderKey = renderKey;

    const resFolder = this._config.resolution === 'hires' ? 'hires' : '480x480';
    const nextSrc = this._asset(`scenes/${resFolder}/${scene}.jpg`);
    const prevEl = this._root.querySelector('.backdrop-prev');
    const curEl = this._root.querySelector('.backdrop-cur');

    if (this._backdropFadeTimer) {
      window.clearTimeout(this._backdropFadeTimer);
      this._backdropFadeTimer = null;
    }
    if (this._currentBackdropSrc && this._currentBackdropSrc !== nextSrc) {
      prevEl.style.display = 'block';
      prevEl.src = this._currentBackdropSrc;
      curEl.style.opacity = '0';
      curEl.src = nextSrc;
      void curEl.offsetWidth;
      curEl.style.opacity = '1';
      this._backdropFadeTimer = window.setTimeout(() => {
        this._backdropFadeTimer = null;
        if (prevEl) {
          prevEl.style.display = 'none';
          prevEl.removeAttribute('src');
        }
      }, 900);
    } else {
      curEl.src = nextSrc;
      prevEl.style.display = 'none';
      prevEl.removeAttribute('src');
    }
    this._currentBackdropSrc = nextSrc;

    let backdropFilter = '';
    if (!eventScene) {
      if (hasPrecip) backdropFilter = night ? 'brightness(0.64) saturate(0.74)' : 'saturate(0.38) brightness(0.68)';
      else if (cov >= 70) backdropFilter = night ? 'brightness(0.76) saturate(0.84)' : 'saturate(0.62) brightness(0.84)';
    }
    curEl.style.filter = backdropFilter;
    prevEl.style.filter = backdropFilter;

    this._root.querySelector('.twilight').style.background = eventScene ? '' : getTwilightGradient(elev);

    const moonEl = this._root.querySelector('.cel-moon');
    const sunEl = this._root.querySelector('.cel-sun');
    if (night || scene === 'event_christmas' || scene === 'event_halloween') {
      sunEl.style.display = 'none';
      const pMoon = computeMoonArcProgress(now);
      moonEl.style.display = 'block';
      moonEl.src = this._asset(`moons/daily/${previewFullMoon ? 'day_15' : computeLunarDay(now)}.svg`);
      moonEl.style.width = '11.67%';
      moonEl.style.height = '11.67%';
      moonEl.style.left = `${(16 + 68 * pMoon).toFixed(1)}%`;
      moonEl.style.top = `${(22 - 14 * (1 - 4 * (pMoon - 0.5) * (pMoon - 0.5))).toFixed(1)}%`;
      moonEl.style.transform = `translateX(-50%)${this._config.hemisphere === 'south' ? ' scaleX(-1)' : ''}`;
      if (activeEggKey === 'blood_moon') {
        moonEl.style.filter = 'sepia(1) saturate(4) hue-rotate(-36deg) drop-shadow(0 0 18px rgba(239, 68, 68, 0.85))';
      } else if (scene === 'event_halloween') {
        moonEl.style.filter = 'sepia(1) saturate(3) hue-rotate(-15deg) drop-shadow(0 0 14px rgba(245, 158, 11, 0.72))';
      } else {
        moonEl.style.filter = 'drop-shadow(0 0 14px rgba(210, 232, 255, 0.88))';
      }
    } else if (!eventScene && elev > 0 && !['rainy', 'pouring', 'lightning', 'lightning-rainy'].includes(cond)) {
      moonEl.style.display = 'none';
      sunEl.style.display = 'block';
      sunEl.src = this._asset('celestial/sun.svg');
      sunEl.style.width = '22.5%';
      sunEl.style.height = '22.5%';
      if (dawn || dusk) {
        sunEl.classList.add('sun-horizon');
        sunEl.style.left = dawn ? '44.5%' : '54%';
        sunEl.style.top = '43%';
        sunEl.style.transform = 'translateX(-50%)';
        sunEl.style.filter = dawn
          ? 'hue-rotate(-14deg) saturate(1.18) drop-shadow(0 0 18px rgba(251,146,60,0.65))'
          : 'hue-rotate(-18deg) saturate(1.25) drop-shadow(0 0 18px rgba(249,115,22,0.75))';
        sunEl.style.opacity = '1';
      } else {
        sunEl.classList.remove('sun-horizon');
        const pSun = clamp((az - 90) / 180, 0, 1);
        const elevScale = clamp(elev / 60, 0.25, 1);
        const arcLift = 36 * elevScale * (1 - 4 * (pSun - 0.5) * (pSun - 0.5));
        sunEl.style.left = `${(16 + 68 * pSun).toFixed(1)}%`;
        sunEl.style.top = `${(((62 - arcLift) / 480) * 100).toFixed(1)}%`;
        sunEl.style.transform = 'translateX(-50%)';
        sunEl.style.filter = 'drop-shadow(0 0 22px rgba(253,224,71,0.72))';
        sunEl.style.opacity = cov >= 70 || cond === 'fog' ? '0.42' : '1';
      }
    } else {
      moonEl.style.display = 'none';
      sunEl.style.display = 'none';
    }

    const starsEl = this._root.querySelector('.stars');
    const meteorEl = this._root.querySelector('.meteor');
    if (night && clearSky) {
      starsEl.style.display = 'block';
      starsEl.style.backgroundImage = `url('${this._asset('effects/stars_twinkle.svg')}')`;
      meteorEl.style.display = 'block';
      meteorEl.classList.toggle('boost', meteorShowerOn);
      meteorEl.style.backgroundImage = `url('${this._asset('effects/shooting_star.svg')}')`;
    } else {
      starsEl.style.display = 'none';
      meteorEl.style.display = 'none';
    }

    const auroraEl = this._root.querySelector('.aurora');
    if (night && auroraLevel >= 1 && cov < 75 && !hasPrecip) {
      auroraEl.style.display = 'block';
      auroraEl.style.backgroundImage = `url('${this._asset('effects/aurora.svg?v=3')}')`;
      if (auroraLevel >= 3) {
        auroraEl.style.opacity = '1';
        auroraEl.style.filter = 'saturate(1.32) brightness(1.08)';
      } else if (auroraLevel === 2) {
        auroraEl.style.opacity = '0.88';
        auroraEl.style.filter = 'saturate(1.18)';
      } else {
        auroraEl.style.opacity = '0.58';
        auroraEl.style.filter = 'saturate(1.0)';
      }
    } else {
      auroraEl.style.display = 'none';
    }
    this._root.querySelector('.party-tint').style.display = partyOn ? 'block' : 'none';

    const sunRaysEl = this._root.querySelector('.sun-rays');
    if (!night && !eventScene && elev > 20 && cov < 30 && cond === 'sunny') {
      sunRaysEl.style.display = 'block';
      sunRaysEl.src = this._asset('effects/sun_rays.svg');
    } else {
      sunRaysEl.style.display = 'none';
    }

    const rainbowEl = this._root.querySelector('.rainbow');
    const doubleRainbowEl = this._root.querySelector('.rainbow-double');
    if (rainbowOn || activeEggKey === 'double_rainbow') {
      rainbowEl.style.display = 'block';
      rainbowEl.src = this._asset('effects/rainbow.svg');
      doubleRainbowEl.style.display = activeEggKey === 'double_rainbow' ? 'block' : 'none';
      if (activeEggKey === 'double_rainbow') doubleRainbowEl.src = this._asset('effects/rainbow.svg');
    } else {
      rainbowEl.style.display = 'none';
      doubleRainbowEl.style.display = 'none';
    }

    const birdsEl = this._root.querySelector('.birds');
    if (!night && !eventScene && clearSky && wind < 30 && h >= 7 && h <= 17) {
      birdsEl.style.display = 'block';
      birdsEl.style.backgroundImage = `url('${this._asset('effects/birds_flock.svg')}')`;
    } else {
      birdsEl.style.display = 'none';
    }

    const cloudsEl = this._root.querySelector('.clouds');
    if ((cov >= 15 || hasPrecip) && !eventScene) {
      cloudsEl.style.display = 'block';
      cloudsEl.style.backgroundImage = `url('${this._asset('effects/clouds_far.svg')}'), url('${this._asset('effects/clouds_near.svg')}')`;
      const effectiveCov = hasPrecip ? Math.max(cov, 85) : cov;
      cloudsEl.style.opacity = effectiveCov < 36 ? '0.28' : effectiveCov < 71 ? '0.58' : '0.88';
      if (hasPrecip) cloudsEl.style.filter = night ? 'brightness(0.28) contrast(1.15)' : 'brightness(0.42) contrast(1.12) saturate(0.75)';
      else if (night) cloudsEl.style.filter = 'brightness(0.46) saturate(1.15) hue-rotate(8deg)';
      else if (dusk) cloudsEl.style.filter = 'sepia(0.55) hue-rotate(-32deg) saturate(1.75) brightness(0.76)';
      else if (dawn) cloudsEl.style.filter = 'sepia(0.32) hue-rotate(-24deg) saturate(1.35) brightness(0.96)';
      else cloudsEl.style.filter = '';
    } else {
      cloudsEl.style.display = 'none';
    }

    const horizonEl = this._root.querySelector('.horizon-lights');
    if (this._config.show_horizon_lights && !eventScene && ((elev < 2 && h >= 17 && h <= 23) || (elev < 0 && h >= 5 && h <= 7))) {
      horizonEl.style.display = 'block';
      horizonEl.src = this._asset('effects/horizon_lights.svg');
    } else {
      horizonEl.style.display = 'none';
    }

    const treeSlug = getSeasonalTree(now, temp, cond);
    const treesEl = this._root.querySelector('.trees');
    if (!eventScene) {
      treesEl.style.display = 'block';
      treesEl.src = this._asset(`trees/${treeSlug}.svg`);
      treesEl.classList.toggle('sway', wind >= 18);
      treesEl.style.filter = night ? `brightness(${treeSlug.startsWith('winter_') ? 0.86 : 0.45})` : '';
    } else {
      treesEl.style.display = 'none';
    }

    const firefliesEl = this._root.querySelector('.fireflies');
    if ((night && !eventScene && m >= 6 && m <= 8 && temp >= 16 && wind < 15 && clearSky) || partyOn) {
      firefliesEl.style.display = 'block';
      firefliesEl.src = this._asset('effects/fireflies.svg');
    } else {
      firefliesEl.style.display = 'none';
    }

    const farEl = this._root.querySelector('.precip-far');
    const nearEl = this._root.querySelector('.precip-near');
    farEl.className = 'layer precip precip-far';
    nearEl.className = 'layer precip precip-near';
    farEl.style.animationDuration = '';
    nearEl.style.animationDuration = '';
    if (['rainy', 'pouring', 'lightning', 'lightning-rainy'].includes(cond)) {
      const rainTiers = {
        drizzle: { farSvg: '', nearSvg: 'effects/rain_drizzle.svg', farOp: '0', nearOp: '0.72', farDur: '2.6s', nearDur: '2.3s' },
        light: { farSvg: 'effects/rain_drizzle.svg', nearSvg: 'effects/rain_light.svg', farOp: '0.22', nearOp: '0.62', farDur: '2.3s', nearDur: '1.85s' },
        moderate: { farSvg: 'effects/rain_far.svg', nearSvg: 'effects/rain_near.svg', farOp: '0.56', nearOp: '0.78', farDur: '1.08s', nearDur: '0.78s' },
        heavy: { farSvg: 'effects/rain_near.svg', nearSvg: 'effects/rain_heavy.svg', farOp: '0.72', nearOp: '0.98', farDur: '0.68s', nearDur: '0.45s' },
      };
      const rt = rainTiers[precipInfo.tier] || rainTiers.moderate;
      if (rt.farSvg) {
        farEl.style.display = 'block';
        farEl.classList.add('rain');
        farEl.style.backgroundImage = `url('${this._asset(rt.farSvg)}')`;
        farEl.style.opacity = rt.farOp;
        farEl.style.animationDuration = rt.farDur;
      } else {
        farEl.style.display = 'none';
      }
      nearEl.style.display = 'block';
      nearEl.classList.add('rain');
      nearEl.style.backgroundImage = `url('${this._asset(rt.nearSvg)}')`;
      nearEl.style.opacity = rt.nearOp;
      nearEl.style.animationDuration = rt.nearDur;
    } else if (['snowy', 'snowy-rainy'].includes(cond)) {
      farEl.style.display = 'block';
      nearEl.style.display = 'block';
      farEl.classList.add('snow');
      nearEl.classList.add('snow');
      farEl.style.backgroundImage = `url('${this._asset('effects/snow_far.svg')}')`;
      nearEl.style.backgroundImage = `url('${this._asset('effects/snow_near.svg')}')`;
      const snowTiers = {
        drizzle: { farOp: '0.45', nearOp: '0.58', farDur: '11.5s', nearDur: '9.5s' },
        light: { farOp: '0.52', nearOp: '0.68', farDur: '10.2s', nearDur: '8.4s' },
        moderate: { farOp: '0.72', nearOp: '0.88', farDur: '7.2s', nearDur: '5.8s' },
        heavy: { farOp: '0.86', nearOp: '0.98', farDur: '4.8s', nearDur: '3.8s' },
      };
      const st = snowTiers[precipInfo.tier] || snowTiers.moderate;
      farEl.style.opacity = st.farOp;
      nearEl.style.opacity = st.nearOp;
      farEl.style.animationDuration = st.farDur;
      nearEl.style.animationDuration = st.nearDur;
    } else if (cond === 'hail') {
      farEl.style.display = 'block';
      nearEl.style.display = 'block';
      farEl.classList.add('hail');
      nearEl.classList.add('hail');
      farEl.style.backgroundImage = `url('${this._asset('effects/hail_far.svg')}')`;
      nearEl.style.backgroundImage = `url('${this._asset('effects/hail_near.svg')}')`;
      farEl.style.opacity = '0.78';
      nearEl.style.opacity = '0.96';
    } else {
      farEl.style.display = 'none';
      nearEl.style.display = 'none';
    }

    const fogEl = this._root.querySelector('.fog');
    fogEl.style.display = cond === 'fog' ? 'block' : 'none';
    if (cond === 'fog') fogEl.src = this._asset('effects/fog_mist.svg');

    const windEl = this._root.querySelector('.wind');
    windEl.style.display = wind >= 24 ? 'block' : 'none';
    if (wind >= 24) windEl.style.backgroundImage = `url('${this._asset('effects/wind_streaks.svg')}')`;

    const leavesEl = this._root.querySelector('.leaves');
    leavesEl.style.display = m >= 9 && m <= 11 && wind >= 15 ? 'block' : 'none';
    if (leavesEl.style.display === 'block') leavesEl.style.backgroundImage = `url('${this._asset('effects/autumn_leaves.svg')}')`;

    const frostEl = this._root.querySelector('.frost');
    frostEl.style.display = temp <= 1 ? 'block' : 'none';
    if (temp <= 1) frostEl.src = this._asset('effects/frost_rim.svg');

    const hudEl = this._root.querySelector('.hud');
    const hasTiles = (this._config.tiles || []).length > 0;
    if (this._config.show_hud && !hasTiles) {
      hudEl.style.display = 'flex';
      hudEl.querySelector('.temp').textContent = `${Math.round(temp)}°`;
      hudEl.querySelector('.cond').textContent = precipInfo.label;
      const pill = hudEl.querySelector('.frost-pill');
      if (temp <= 1) {
        pill.style.display = 'inline-flex';
        pill.textContent = `❄ Frost · ${Math.round(temp)}°`;
      } else {
        pill.style.display = 'none';
      }
    } else {
      hudEl.style.display = 'none';
    }
  }
}

if (!customElements.get('weather-scenery-card')) {
  customElements.define('weather-scenery-card', WeatherSceneryCard);
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: 'weather-scenery-card',
  name: 'Weather Scenery Card',
  description: 'Composable 5-layer live weather, lunar arc, seasonal trees, rare Easter eggs, and responsive grid overlay.',
});
