const FIREWORK_VARIANTS = [
  'firework_gold_willow',
  'firework_cyan_chrysanthemum',
  'firework_crimson_peony',
  'firework_emerald_palm',
  'firework_amber_ring',
  'firework_blue_starburst',
];

const LIGHTNING_VARIANTS = ['lightning_bolt_1', 'lightning_bolt_2'];

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function computeLunarDay(date = new Date()) {
  const syn = 2551442.861;
  const epochSec = 947182440;
  const nowSec = date.getTime() / 1000;
  const modSec = (((nowSec - epochSec) % syn) + syn) % syn;
  const ageDays = modSec / 86400;
  const dayIndex = Math.round(ageDays) % 30;
  return `day_${String(dayIndex).padStart(2, '0')}`;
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

class WeatherSceneryCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._config = {};
    this._hass = null;
    this._fireworkTimers = new Set();
    this._lightningTimers = new Set();
    this._fireworksActive = false;
    this._lightningActive = false;
    this._lastFirework = '';
    this._lastRenderKey = '';
    this._currentBackdropSrc = '';
  }

  static getStubConfig() {
    return {
      weather_entity: 'weather.home',
      sun_entity: 'sun.sun',
      aspect_ratio: '1:1',
      hemisphere: 'north',
      asset_base: '/local/weather_scenes',
      show_hud: true,
    };
  }

  setConfig(config) {
    if (!config || !config.weather_entity) {
      throw new Error('weather_entity is required in weather-scenery-card config');
    }
    const aspect = config.aspect_ratio || '1:1';
    this._config = {
      weather_entity: config.weather_entity,
      sun_entity: config.sun_entity || 'sun.sun',
      aurora_entity: config.aurora_entity || '',
      hemisphere: config.hemisphere === 'south' ? 'south' : 'north',
      aspect_ratio: aspect,
      resolution:
        config.resolution || (aspect === '16:9' || aspect === '9:16' ? 'hires' : '480x480'),
      asset_base: String(config.asset_base || '/local/weather_scenes').replace(/\/+$/, ''),
      show_hud: config.show_hud !== false,
      show_horizon_lights: config.show_horizon_lights !== false,
      enable_fireworks: config.enable_fireworks !== false,
    };
    this._ensureShell();
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  connectedCallback() {
    this._ensureShell();
    this._render();
  }

  disconnectedCallback() {
    this._stopFireworks();
    this._stopLightning();
  }

  getCardSize() {
    return this._config.aspect_ratio === '16:9' ? 4 : 6;
  }

  _asset(relPath) {
    return `${this._config.asset_base}/${relPath}`;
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
            ? 'height: 100%; min-height: 240px;'
            : 'aspect-ratio: 1 / 1;';

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; width: 100%; }
        .stage {
          position: relative;
          width: 100%;
          ${ratioCss}
          overflow: hidden;
          border-radius: 14px;
          background: #070d18;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          user-select: none;
        }
        .layer { position: absolute; inset: 0; pointer-events: none; }
        .backdrop { width: 100%; height: 100%; object-fit: cover; object-position: ${aspect === '16:9' ? '50% 62%' : '50% 50%'}; transition: opacity 0.75s ease, filter 0.75s ease; }
        .backdrop-prev { opacity: 1; z-index: 0; }
        .backdrop-cur { opacity: 1; z-index: 0; }
        .vignette { background: linear-gradient(180deg, rgba(6,10,18,0.10) 0%, rgba(6,10,18,0.03) 48%, rgba(6,10,18,0.22) 100%); z-index: 0; }
        .twilight { z-index: 0; transition: background 0.6s ease; }
        .celestial { position: absolute; pointer-events: none; z-index: 1; transition: left 0.4s ease, top 0.4s ease, filter 0.4s ease; }
        .moon-glow { filter: drop-shadow(0 0 14px rgba(210,232,255,0.88)); }
        .sun-horizon { -webkit-mask-image: linear-gradient(180deg, #000 0%, #000 48%, transparent 66%); mask-image: linear-gradient(180deg, #000 0%, #000 48%, transparent 66%); }
        .stars { top: 0; left: 0; width: 100%; height: 46%; background-size: 100% 100%; background-repeat: no-repeat; z-index: 2; animation: wspTwinkle 5.5s ease-in-out infinite; }
        .meteor { top: 0; left: 0; width: 100%; height: 46%; background-size: 100% 100%; background-repeat: no-repeat; z-index: 2; animation: wspMeteor 18s linear infinite; }
        .aurora { top: 0; left: 0; width: 100%; height: 50%; background-size: 100% 100%; background-repeat: no-repeat; z-index: 2; mix-blend-mode: screen; animation: wspAurora 14s ease-in-out infinite; }
        .clouds { background-size: 100% 50%, 100% 50%; background-repeat: repeat-x, repeat-x; z-index: 2; transition: opacity 0.6s ease, filter 0.6s ease; animation: wspClouds 64s linear infinite; }
        .trees { width: 100%; height: 100%; object-fit: cover; object-position: ${aspect === '16:9' ? '50% 76%' : '50% 50%'}; z-index: 3; transition: filter 0.5s ease; }
        .trees.sway { transform-origin: bottom center; animation: wspSway 4.8s ease-in-out infinite; }
        .precip { background-size: 50% 50%; background-repeat: repeat; z-index: 4; }
        .rain { animation: wspRain 0.85s linear infinite; }
        .snow { animation: wspSnow 6.2s linear infinite; }
        .hail { animation: wspHail 0.55s linear infinite; }
        .wind { top: 0; height: 55%; background-size: 100% 100%; background-repeat: repeat-x; z-index: 4; animation: wspWind 6.5s linear infinite; }
        .leaves { background-size: 100% 100%; background-repeat: repeat-x; z-index: 4; animation: wspWind 7.5s linear infinite; }
        .fireflies { z-index: 3; mix-blend-mode: screen; animation: wspFireflies 4.2s ease-in-out infinite; }
        .birds { top: 0; height: 46%; background-size: 100% 100%; background-repeat: no-repeat; z-index: 2; animation: wspBirds 26s linear infinite; }
        .fw-burst { position: absolute; pointer-events: none; z-index: 2; mix-blend-mode: screen; animation: wspFirework 1.85s cubic-bezier(0.16, 0.84, 0.38, 1) forwards; }
        .bolt { position: absolute; top: 0; width: 24%; height: 68%; object-fit: contain; pointer-events: none; z-index: 2; mix-blend-mode: screen; animation: wspBolt 0.55s ease-out forwards; }
        .sheet-flash { background: radial-gradient(circle at 50% 20%, rgba(224,242,254,0.48), transparent 72%); z-index: 2; animation: wspFlash 0.55s ease-out forwards; }
        .hud { position: absolute; inset: 0; z-index: 6; display: flex; flex-direction: column; justify-content: space-between; padding: 18px; color: #ffffff; pointer-events: none; }
        .hud-top { text-align: center; padding-top: 16px; text-shadow: 0 2px 14px rgba(2,6,23,0.78), 0 1px 3px rgba(2,6,23,0.65); }
        .temp { font-size: 46px; font-weight: 700; line-height: 1; letter-spacing: -0.02em; }
        .cond { margin-top: 6px; font-size: 13px; font-weight: 600; opacity: 0.94; }
        .frost-pill { align-self: center; padding: 4px 12px; border-radius: 999px; font-size: 11px; font-weight: 700; color: #e0f2fe; background: rgba(186,230,253,0.16); border: 1px solid rgba(186,230,253,0.36); }
        @keyframes wspClouds { 0% { background-position: 0% 8px, -33% 26px; } 100% { background-position: 100% 8px, 167% 26px; } }
        @keyframes wspTwinkle { 0%, 100% { opacity: 0.72; } 50% { opacity: 1; } }
        @keyframes wspMeteor { 0% { opacity: 0; transform: translate3d(52%, -32%, 0); } 5% { opacity: 1; } 14% { opacity: 0.85; transform: translate3d(-46%, 30%, 0); } 16%, 100% { opacity: 0; transform: translate3d(-46%, 30%, 0); } }
        @keyframes wspAurora { 0%, 100% { opacity: 0.72; transform: translateX(-2%) scaleY(1); } 50% { opacity: 0.96; transform: translateX(2%) scaleY(1.06); } }
        @keyframes wspRain { 0% { background-position: 0 0; } 100% { background-position: -36px 240px; } }
        @keyframes wspSnow { 0% { background-position: 0 0; } 50% { background-position: 14px 120px; } 100% { background-position: -6px 240px; } }
        @keyframes wspHail { 0% { background-position: 0 0; } 100% { background-position: -44px 240px; } }
        @keyframes wspWind { 0% { background-position: -100% 0; } 100% { background-position: 200% 0; } }
        @keyframes wspSway { 0%, 100% { transform: rotate(0deg); } 50% { transform: rotate(0.45deg); } }
        @keyframes wspFireflies { 0%, 100% { opacity: 0.45; } 50% { opacity: 0.98; } }
        @keyframes wspBirds { 0% { opacity: 0; transform: translateX(-18%); } 10%, 88% { opacity: 0.78; } 100% { opacity: 0; transform: translateX(22%); } }
        @keyframes wspFirework { 0% { opacity: 0; transform: translate(-50%, -50%) scale(0.14); } 18% { opacity: 1; transform: translate(-50%, -50%) scale(0.9); } 65% { opacity: 0.92; transform: translate(-50%, -44%) scale(1.06); } 100% { opacity: 0; transform: translate(-50%, -34%) scale(1.16); } }
        @keyframes wspBolt { 0% { opacity: 0; } 12% { opacity: 1; } 24% { opacity: 0.25; } 36% { opacity: 0.96; } 100% { opacity: 0; } }
        @keyframes wspFlash { 0% { opacity: 0; } 12% { opacity: 0.92; } 34% { opacity: 0.4; } 100% { opacity: 0; } }
      </style>
      <div class="stage">
        <img class="layer backdrop backdrop-prev" alt="" />
        <img class="layer backdrop backdrop-cur" alt="" />
        <div class="layer vignette"></div>
        <div class="layer twilight"></div>
        <div class="layer fx-flash" style="display:none"></div>
        <img class="celestial cel-moon moon-glow" alt="" style="display:none" />
        <img class="celestial cel-sun" alt="" style="display:none" />
        <div class="layer aurora" style="display:none"></div>
        <div class="layer stars" style="display:none"></div>
        <div class="layer meteor" style="display:none"></div>
        <img class="layer sun-rays" alt="" style="display:none; z-index:2; opacity:0.65;" />
        <img class="layer rainbow" alt="" style="display:none; z-index:2; height:58%; object-fit:contain;" />
        <div class="layer birds" style="display:none"></div>
        <div class="layer clouds" style="display:none"></div>
        <div class="layer fx-dynamic" style="z-index:2"></div>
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
      </div>
    `;
    this._root = this.shadowRoot.querySelector('.stage');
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

  _render() {
    if (!this._root || !this._hass) return;
    const weather = this._hass.states[this._config.weather_entity];
    const sun = this._hass.states[this._config.sun_entity];
    if (!weather) return;

    const now = new Date();
    const m = now.getMonth() + 1;
    const d = now.getDate();
    const h = now.getHours();
    const cond = String(weather.state || 'sunny');
    const attrs = weather.attributes || {};
    const temp = Number(attrs.temperature ?? 12);
    const cov = Number(attrs.cloud_coverage ?? 0);
    const wind = Number(attrs.wind_speed ?? 0);
    const elev = Number(sun?.attributes?.elevation ?? -15);
    const rising = Boolean(sun?.attributes?.rising);
    const az = Number(sun?.attributes?.azimuth ?? 180);

    const auroraState = this._config.aurora_entity
      ? this._hass.states[this._config.aurora_entity]
      : null;
    const kp = auroraState ? Number(auroraState.state || 0) : 0;

    const night = elev < -6;
    const dawn = elev >= -6 && elev <= 8 && rising;
    const dusk = elev >= -6 && elev <= 8 && !rising;

    // Pixel-locked cloudless valley scenes (eliminates jumping hills & frozen baked-in rain lines)
    let scene = 'day_sunny';
    if (m === 12 && (d === 24 || d === 25)) scene = 'event_christmas';
    else if (m === 10 && d >= 28 && d <= 31 && night) scene = 'event_halloween';
    else if (dawn) scene = 'day_dawn';
    else if (dusk) scene = 'day_dusk';
    else if (night) scene = 'night_clear';

    const eventScene = scene.startsWith('event_');
    const hasPrecip = ['rainy', 'pouring', 'lightning', 'lightning-rainy', 'snowy', 'snowy-rainy', 'hail', 'fog'].includes(cond);
    const stormOn = ['lightning', 'lightning-rainy'].includes(cond);
    const fireworksOn = this._config.enable_fireworks && isHolidayFireworksNight(now, elev);

    if (fireworksOn) this._startFireworks();
    else this._stopFireworks();

    if (stormOn) this._startLightning();
    else this._stopLightning();

    const renderKey = `${scene}|${cond}|${Math.round(temp)}|${Math.round(cov)}|${Math.round(elev)}|${Math.round(az)}|${kp}|${h}`;
    if (renderKey === this._lastRenderKey) return;
    this._lastRenderKey = renderKey;

    const resFolder = this._config.resolution === 'hires' ? 'hires' : '480x480';
    const nextSrc = this._asset(`scenes/${resFolder}/${scene}.jpg`);
    const prevEl = this._root.querySelector('.backdrop-prev');
    const curEl = this._root.querySelector('.backdrop-cur');

    if (this._currentBackdropSrc && this._currentBackdropSrc !== nextSrc) {
      prevEl.src = this._currentBackdropSrc;
      curEl.style.opacity = '0';
      curEl.src = nextSrc;
      void curEl.offsetWidth;
      curEl.style.opacity = '1';
    } else {
      curEl.src = nextSrc;
      prevEl.src = nextSrc;
    }
    this._currentBackdropSrc = nextSrc;

    // Overcast / storm backdrop mood filter on pixel-locked cloudless scenes
    let backdropFilter = '';
    if (!eventScene) {
      if (hasPrecip) {
        backdropFilter = night ? 'brightness(0.64) saturate(0.74)' : 'saturate(0.38) brightness(0.68)';
      } else if (cov >= 70) {
        backdropFilter = night ? 'brightness(0.76) saturate(0.84)' : 'saturate(0.62) brightness(0.84)';
      }
    }
    curEl.style.filter = backdropFilter;
    prevEl.style.filter = backdropFilter;

    const twilightEl = this._root.querySelector('.twilight');
    twilightEl.style.background = eventScene ? '' : getTwilightGradient(elev);

    const moonEl = this._root.querySelector('.cel-moon');
    const sunEl = this._root.querySelector('.cel-sun');
    if (night || scene === 'event_christmas' || scene === 'event_halloween') {
      sunEl.style.display = 'none';
      const pMoon = computeMoonArcProgress(now);
      moonEl.style.display = 'block';
      moonEl.src = this._asset(`moons/daily/${computeLunarDay(now)}.svg`);
      moonEl.style.width = '11.67%';
      moonEl.style.height = '11.67%';
      moonEl.style.left = `${(16 + 68 * pMoon).toFixed(1)}%`;
      moonEl.style.top = `${(22 - 14 * (1 - 4 * (pMoon - 0.5) * (pMoon - 0.5))).toFixed(1)}%`;
      moonEl.style.transform = `translateX(-50%)${this._config.hemisphere === 'south' ? ' scaleX(-1)' : ''}`;
      moonEl.style.filter =
        scene === 'event_halloween'
          ? 'sepia(1) saturate(3) hue-rotate(-15deg) drop-shadow(0 0 14px rgba(245, 158, 11, 0.72))'
          : 'drop-shadow(0 0 14px rgba(210, 232, 255, 0.88))';
    } else if (!eventScene && !['rainy', 'pouring', 'lightning', 'lightning-rainy'].includes(cond)) {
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

    const clearSky = cov < 45 && !hasPrecip;
    const starsEl = this._root.querySelector('.stars');
    const meteorEl = this._root.querySelector('.meteor');
    if (night && clearSky) {
      starsEl.style.display = 'block';
      starsEl.style.backgroundImage = `url('${this._asset('effects/stars_twinkle.svg')}')`;
      meteorEl.style.display = 'block';
      meteorEl.style.backgroundImage = `url('${this._asset('effects/shooting_star.svg')}')`;
    } else {
      starsEl.style.display = 'none';
      meteorEl.style.display = 'none';
    }

    const auroraEl = this._root.querySelector('.aurora');
    if (night && kp >= 5 && cov < 65 && !hasPrecip) {
      auroraEl.style.display = 'block';
      auroraEl.style.backgroundImage = `url('${this._asset('effects/aurora.svg')}')`;
    } else {
      auroraEl.style.display = 'none';
    }

    const sunRaysEl = this._root.querySelector('.sun-rays');
    if (!night && !eventScene && elev > 20 && cov < 30 && cond === 'sunny') {
      sunRaysEl.style.display = 'block';
      sunRaysEl.src = this._asset('effects/sun_rays.svg');
    } else {
      sunRaysEl.style.display = 'none';
    }

    const rainbowEl = this._root.querySelector('.rainbow');
    if (!night && !eventScene && elev > 5 && elev < 42 && cond === 'rainy' && cov < 60) {
      rainbowEl.style.display = 'block';
      rainbowEl.src = this._asset('effects/rainbow.svg');
    } else {
      rainbowEl.style.display = 'none';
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
      if (hasPrecip) {
        cloudsEl.style.filter = night
          ? 'brightness(0.28) contrast(1.15)'
          : 'brightness(0.42) contrast(1.12) saturate(0.75)';
      } else if (night) {
        cloudsEl.style.filter = 'brightness(0.46) saturate(1.15) hue-rotate(8deg)';
      } else if (dusk) {
        cloudsEl.style.filter = 'sepia(0.55) hue-rotate(-32deg) saturate(1.75) brightness(0.76)';
      } else if (dawn) {
        cloudsEl.style.filter = 'sepia(0.32) hue-rotate(-24deg) saturate(1.35) brightness(0.96)';
      } else {
        cloudsEl.style.filter = '';
      }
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
    if (night && !eventScene && m >= 6 && m <= 8 && temp >= 16 && wind < 15 && clearSky) {
      firefliesEl.style.display = 'block';
      firefliesEl.src = this._asset('effects/fireflies.svg');
    } else {
      firefliesEl.style.display = 'none';
    }

    const farEl = this._root.querySelector('.precip-far');
    const nearEl = this._root.querySelector('.precip-near');
    farEl.className = 'layer precip precip-far';
    nearEl.className = 'layer precip precip-near';
    if (['rainy', 'pouring', 'lightning', 'lightning-rainy'].includes(cond)) {
      farEl.style.display = 'block';
      nearEl.style.display = 'block';
      farEl.classList.add('rain');
      nearEl.classList.add('rain');
      farEl.style.backgroundImage = `url('${this._asset('effects/rain_far.svg')}')`;
      nearEl.style.backgroundImage = `url('${this._asset('effects/rain_near.svg')}')`;
      const op = cond === 'pouring' || cond === 'lightning-rainy' ? 0.95 : 0.72;
      farEl.style.opacity = String(op * 0.7);
      nearEl.style.opacity = String(op);
    } else if (['snowy', 'snowy-rainy'].includes(cond)) {
      farEl.style.display = 'block';
      nearEl.style.display = 'block';
      farEl.classList.add('snow');
      nearEl.classList.add('snow');
      farEl.style.backgroundImage = `url('${this._asset('effects/snow_far.svg')}')`;
      nearEl.style.backgroundImage = `url('${this._asset('effects/snow_near.svg')}')`;
      farEl.style.opacity = '0.75';
      nearEl.style.opacity = '0.92';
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
    if (this._config.show_hud) {
      hudEl.style.display = 'flex';
      hudEl.querySelector('.temp').textContent = `${Math.round(temp)}°`;
      const label = cond === 'partlycloudy' ? 'Partly Cloudy' : cond.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      hudEl.querySelector('.cond').textContent = label;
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
  description: 'Composable 5-layer live weather, moon phase, seasonal trees, storms, aurora, and holiday fireworks.',
});
