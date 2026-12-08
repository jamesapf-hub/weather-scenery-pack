function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function resolveCoord(val, maxSlots) {
  const n = Number(val || 1);
  if (n < 0) return Math.max(1, maxSlots + 1 + n);
  return clamp(n, 1, maxSlots);
}

const TYPE_LABELS = {
  weather_hud: 'Weather / Data',
  light_slider: 'Light Slider',
  button: 'Button',
  clock: 'Clock',
  sensor: 'Sensor',
  card: 'Custom Card',
};

const TYPE_COLORS = {
  weather_hud: 'rgba(56, 189, 248, 0.28)',
  light_slider: 'rgba(245, 158, 11, 0.30)',
  button: 'rgba(99, 102, 241, 0.28)',
  clock: 'rgba(16, 185, 129, 0.26)',
  sensor: 'rgba(236, 72, 153, 0.26)',
  card: 'rgba(148, 163, 184, 0.28)',
};

class WeatherSceneryCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._config = {};
    this._hass = null;
    this._bp = 'panel';
    this._selectedIdx = 0;
    this._mergeStart = null;
  }

  setConfig(config) {
    this._config = JSON.parse(JSON.stringify(config || {}));
    if (!this._config.grid) this._config.grid = {};
    if (!this._config.grid.panel) this._config.grid.panel = { cols: 3, rows: 3 };
    if (!this._config.grid.tablet) this._config.grid.tablet = { cols: 5, rows: 3 };
    if (!this._config.grid.desktop) this._config.grid.desktop = { cols: 6, rows: 4 };
    if (!Array.isArray(this._config.tiles)) this._config.tiles = [];
    if (this._config.grid.lock_breakpoint && ['panel', 'tablet', 'desktop'].includes(this._config.grid.lock_breakpoint)) {
      this._bp = this._config.grid.lock_breakpoint;
    }
    if (this._selectedIdx >= this._config.tiles.length) {
      this._selectedIdx = Math.max(0, this._config.tiles.length - 1);
    }
    this._render();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this._render();
  }

  _emit() {
    this.dispatchEvent(new CustomEvent('config-changed', {
      detail: { config: JSON.parse(JSON.stringify(this._config)) },
      bubbles: true,
      composed: true,
    }));
  }

  _entityList(domains = null) {
    if (!this._hass?.states) return [];
    const keys = Object.keys(this._hass.states).sort();
    if (!domains) return keys;
    return keys.filter((k) => domains.some((d) => k.startsWith(`${d}.`)));
  }

  _bpLayout() {
    const g = this._config.grid || {};
    const def = this._bp === 'panel' ? { cols: 3, rows: 3 } : this._bp === 'tablet' ? { cols: 5, rows: 3 } : { cols: 6, rows: 4 };
    const cur = g[this._bp] || def;
    return { cols: Math.max(1, Number(cur.cols || def.cols)), rows: Math.max(1, Number(cur.rows || def.rows)) };
  }

  _tileVisibleInBp(tile) {
    return !Array.isArray(tile.only) || !tile.only.length || tile.only.includes(this._bp);
  }

  _onCellClick(c, r) {
    if (!this._mergeStart) {
      this._mergeStart = { c, r };
      this._render();
      return;
    }
    const c1 = Math.min(this._mergeStart.c, c);
    const c2 = Math.max(this._mergeStart.c, c);
    const r1 = Math.min(this._mergeStart.r, r);
    const r2 = Math.max(this._mergeStart.r, r);
    this._mergeStart = null;

    const newTile = {
      col: c1,
      row: r1,
      col_span: c2 - c1 + 1,
      row_span: r2 - r1 + 1,
      type: (c2 - c1 + 1) >= 2 && r1 === this._bpLayout().rows ? 'light_slider' : 'button',
      name: 'New Widget',
      icon: 'mdi:lightbulb',
    };
    if (this._bp !== 'panel' && !this._config.grid.lock_breakpoint) {
      newTile.only = [this._bp];
    }
    this._config.tiles.push(newTile);
    this._selectedIdx = this._config.tiles.length - 1;
    this._emit();
    this._render();
  }

  _render() {
    const cfg = this._config || {};
    const grid = cfg.grid || {};
    const eggs = cfg.easter_eggs || {};
    const { cols, rows } = this._bpLayout();
    const tiles = cfg.tiles || [];
    const sel = tiles[this._selectedIdx] || null;
    const allEntities = this._entityList();
    const weatherEntities = this._entityList(['weather']);
    const sensorEntities = this._entityList(['sensor', 'weather']);
    const lightEntities = this._entityList(['light', 'switch', 'input_boolean']);

    const gridCellsHtml = [];
    for (let r = 1; r <= rows; r += 1) {
      for (let c = 1; c <= cols; c += 1) {
        const isStart = this._mergeStart && this._mergeStart.c === c && this._mergeStart.r === r;
        gridCellsHtml.push(
          `<button type="button" class="g-cell${isStart ? ' merge-start' : ''}" data-c="${c}" data-r="${r}" style="grid-column:${c};grid-row:${r};">${c},${r}</button>`
        );
      }
    }

    const tileBlocksHtml = tiles.map((t, idx) => {
      if (!this._tileVisibleInBp(t)) return '';
      const tc = resolveCoord(t.col ?? 1, cols);
      const tr = resolveCoord(t.row ?? 1, rows);
      const cs = clamp(Number(t.col_span || 1), 1, cols - tc + 1);
      const rs = clamp(Number(t.row_span || 1), 1, rows - tr + 1);
      const tType = t.type || 'button';
      const title = t.name || TYPE_LABELS[tType] || tType;
      const bg = TYPE_COLORS[tType] || TYPE_COLORS.button;
      const active = idx === this._selectedIdx ? ' selected' : '';
      return `
        <button type="button" class="g-tile${active}" data-idx="${idx}"
          style="grid-column:${tc} / span ${cs};grid-row:${tr} / span ${rs};background:${bg};">
          <span class="gt-title">${esc(title)}</span>
          <span class="gt-meta">${cs}×${rs} · ${esc(TYPE_LABELS[tType] || tType)}</span>
        </button>
      `;
    }).join('');

    const dlAll = `<datalist id="wsp-all-ent">${allEntities.map((e) => `<option value="${esc(e)}"></option>`).join('')}</datalist>`;
    const dlWeather = `<datalist id="wsp-weather-ent">${weatherEntities.map((e) => `<option value="${esc(e)}"></option>`).join('')}</datalist>`;
    const dlSensor = `<datalist id="wsp-sensor-ent">${sensorEntities.map((e) => `<option value="${esc(e)}"></option>`).join('')}</datalist>`;
    const dlLight = `<datalist id="wsp-light-ent">${lightEntities.map((e) => `<option value="${esc(e)}"></option>`).join('')}</datalist>`;

    const aspectPreview = this._bp === 'panel' ? '1 / 1' : this._bp === 'tablet' ? '5 / 3' : '16 / 10';
    const mergeHint = this._mergeStart
      ? `Merging from (${this._mergeStart.c},${this._mergeStart.r}) — click end square to create merged widget (or click Cancel)`
      : 'Click a widget to edit, or click two empty squares to merge & add a new widget.';

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; font-family: var(--paper-font-body1_-_font-family, Roboto, sans-serif); color: var(--primary-text-color, #e2e8f0); }
        .wrap { display: flex; flex-direction: column; gap: 14px; padding: 4px 0; }
        .sec { border: 1px solid var(--divider-color, rgba(255,255,255,0.12)); border-radius: 12px; padding: 12px; background: var(--card-background-color, rgba(15,23,42,0.45)); }
        .sec-title { font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; opacity: 0.8; margin-bottom: 10px; display: flex; justify-content: space-between; align-items: center; }
        .seg { display: flex; gap: 6px; flex-wrap: wrap; }
        .seg button, .btn {
          border: 1px solid var(--divider-color, rgba(255,255,255,0.18));
          background: transparent;
          color: inherit;
          border-radius: 8px;
          padding: 6px 10px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
        }
        .seg button.active, .btn.primary { background: var(--primary-color, #03a9f4); border-color: var(--primary-color, #03a9f4); color: #fff; }
        .btn.danger { border-color: rgba(239,68,68,0.55); color: #fca5a5; }
        .row { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; margin-top: 8px; }
        .field { display: flex; flex-direction: column; gap: 4px; }
        .field label { font-size: 11px; opacity: 0.78; font-weight: 600; }
        .field input, .field select {
          width: 100%; box-sizing: border-box; padding: 7px 8px; border-radius: 8px;
          border: 1px solid var(--divider-color, rgba(255,255,255,0.18));
          background: var(--secondary-background-color, rgba(15,23,42,0.65));
          color: inherit; font-size: 12.5px;
        }
        .checks { display: flex; flex-wrap: wrap; gap: 8px 14px; margin-top: 8px; }
        .chk { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; cursor: pointer; }
        .hint { font-size: 11.5px; opacity: 0.78; margin: 8px 0; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
        .mini-grid {
          display: grid;
          grid-template-columns: repeat(${cols}, minmax(0, 1fr));
          grid-template-rows: repeat(${rows}, minmax(0, 1fr));
          gap: 6px;
          padding: 8px;
          border-radius: 12px;
          background: linear-gradient(180deg, #0b1424 0%, #162338 100%);
          border: 1px solid rgba(255,255,255,0.14);
          aspect-ratio: ${aspectPreview};
          max-height: 290px;
          width: 100%;
          box-sizing: border-box;
        }
        .g-cell {
          border: 1px dashed rgba(255,255,255,0.22);
          border-radius: 8px;
          background: rgba(255,255,255,0.03);
          color: rgba(255,255,255,0.45);
          font-size: 10px;
          font-weight: 600;
          cursor: pointer;
          display: flex;
          align-items: flex-start;
          justify-content: flex-end;
          padding: 4px 6px;
        }
        .g-cell:hover { border-color: rgba(56,189,248,0.7); background: rgba(56,189,248,0.10); }
        .g-cell.merge-start { border: 2px solid #38bdf8; background: rgba(56,189,248,0.22); color: #e0f2fe; }
        .g-tile {
          z-index: 2;
          border: 1px solid rgba(255,255,255,0.28);
          border-radius: 10px;
          color: #f8fafc;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 2px;
          padding: 6px;
          text-align: center;
          overflow: hidden;
        }
        .g-tile.selected { border: 2px solid #38bdf8; box-shadow: 0 0 0 2px rgba(56,189,248,0.30); }
        .gt-title { font-size: 12px; font-weight: 700; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .gt-meta { font-size: 10px; opacity: 0.8; }
        .pill-row { display: grid; grid-template-columns: 1.5fr 1fr 1fr auto; gap: 6px; align-items: end; margin-top: 6px; }
        details summary { cursor: pointer; font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; opacity: 0.85; }
      </style>
      ${dlAll}${dlWeather}${dlSensor}${dlLight}
      <div class="wrap">
        <div class="sec">
          <div class="sec-title">
            <span>Screen Size & Widget Grid</span>
            <button type="button" class="btn primary" id="add-tile-btn">+ Add Widget</button>
          </div>
          <div class="seg">
            <button type="button" data-bp="panel" class="${this._bp === 'panel' ? 'active' : ''}">Panel (${grid.panel?.cols || 3}×${grid.panel?.rows || 3})</button>
            <button type="button" data-bp="tablet" class="${this._bp === 'tablet' ? 'active' : ''}">Tablet (${grid.tablet?.cols || 5}×${grid.tablet?.rows || 3})</button>
            <button type="button" data-bp="desktop" class="${this._bp === 'desktop' ? 'active' : ''}">Desktop (${grid.desktop?.cols || 6}×${grid.desktop?.rows || 4})</button>
          </div>
          <div class="row">
            <div class="field"><label>Columns (${this._bp})</label><input type="number" min="1" max="8" id="bp-cols" value="${cols}" /></div>
            <div class="field"><label>Rows (${this._bp})</label><input type="number" min="1" max="6" id="bp-rows" value="${rows}" /></div>
            <div class="field"><label>Gap</label><input type="text" id="g-gap" value="${esc(grid.gap || '10px')}" /></div>
            <div class="field"><label>Padding</label><input type="text" id="g-pad" value="${esc(grid.padding || '16px')}" /></div>
          </div>
          <div class="checks">
            <label class="chk"><input type="checkbox" id="g-lock" ${grid.lock_breakpoint === this._bp ? 'checked' : ''} /> Lock dashboard to ${this._bp} size</label>
            <label class="chk"><input type="checkbox" id="g-guides" ${grid.show_guides ? 'checked' : ''} /> Show live grid guides</label>
          </div>
          <div class="hint">
            <span>${esc(mergeHint)}</span>
            ${this._mergeStart ? '<button type="button" class="btn" id="cancel-merge">Cancel</button>' : ''}
          </div>
          <div class="mini-grid">
            ${gridCellsHtml.join('')}
            ${tileBlocksHtml}
          </div>
        </div>

        ${sel ? this._renderInspector(sel, cols, rows) : '<div class="sec"><div class="hint">No widget selected. Click two squares above or "+ Add Widget".</div></div>'}

        <details class="sec">
          <summary>Background Weather & Easter Eggs</summary>
          <div class="row">
            <div class="field"><label>Weather Entity</label><input list="wsp-weather-ent" id="c-weather" value="${esc(cfg.weather_entity || '')}" /></div>
            <div class="field"><label>Condition Text Entity (Pixel/Google)</label><input list="wsp-sensor-ent" id="c-cond" value="${esc(cfg.condition_entity || '')}" /></div>
            <div class="field"><label>Precip Intensity Entity (mm/h)</label><input list="wsp-sensor-ent" id="c-precip" value="${esc(cfg.precip_entity || '')}" /></div>
            <div class="field"><label>Sun Entity</label><input list="wsp-all-ent" id="c-sun" value="${esc(cfg.sun_entity || 'sun.sun')}" /></div>
          </div>
          <div class="row">
            <div class="field">
              <label>Aspect Ratio</label>
              <select id="c-aspect">
                ${['fill', '1:1', '16:9', '9:16'].map((a) => `<option value="${a}" ${(cfg.aspect_ratio || '1:1') === a ? 'selected' : ''}>${a}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label>Hemisphere</label>
              <select id="c-hemi">
                <option value="north" ${(cfg.hemisphere || 'north') === 'north' ? 'selected' : ''}>North</option>
                <option value="south" ${cfg.hemisphere === 'south' ? 'selected' : ''}>South</option>
              </select>
            </div>
            <div class="field"><label>Controls Fade Entity</label><input list="wsp-all-ent" id="g-fade" value="${esc(grid.fade_entity || '')}" /></div>
          </div>
          <div class="checks">
            <label class="chk"><input type="checkbox" id="e-enabled" ${eggs.enabled !== false ? 'checked' : ''} /> Easter Eggs Enabled</label>
          </div>
          <div class="row">
            <div class="field"><label>Egg Chance (0.02 = 1/50)</label><input type="number" step="0.01" min="0" max="1" id="e-chance" value="${esc(eggs.chance ?? 0.02)}" /></div>
            <div class="field"><label>Cooldown (Hours)</label><input type="number" step="0.5" min="0" max="48" id="e-cool" value="${esc(eggs.cooldown_hours ?? 4)}" /></div>
            <div class="field"><label>Wake Entity</label><input list="wsp-all-ent" id="e-wake" value="${esc(eggs.wake_entity || '')}" /></div>
            <div class="field"><label>Party Mode Entity</label><input list="wsp-all-ent" id="e-party" value="${esc(eggs.party_entity || '')}" /></div>
          </div>
        </details>
      </div>
    `;

    this._bindEvents();
  }

  _renderInspector(t, cols, rows) {
    const tType = t.type || 'button';
    const only = Array.isArray(t.only) ? t.only : [];
    const showAll = only.length === 0;
    const extras = Array.isArray(t.extra_entities) ? t.extra_entities : [];

    let specificHtml = '';
    if (tType === 'weather_hud') {
      specificHtml = `
        <div class="checks">
          <label class="chk"><input type="checkbox" class="t-chk" data-k="show_temp" ${t.show_temp !== false ? 'checked' : ''} /> Temp</label>
          <label class="chk"><input type="checkbox" class="t-chk" data-k="show_condition" ${t.show_condition !== false ? 'checked' : ''} /> Condition</label>
          <label class="chk"><input type="checkbox" class="t-chk" data-k="show_date" ${t.show_date !== false ? 'checked' : ''} /> Date</label>
          <label class="chk"><input type="checkbox" class="t-chk" data-k="show_time" ${t.show_time ? 'checked' : ''} /> Clock Time</label>
          <label class="chk"><input type="checkbox" class="t-chk" data-k="show_feels_like" ${t.show_feels_like ? 'checked' : ''} /> Feels Like</label>
          <label class="chk"><input type="checkbox" class="t-chk" data-k="show_humidity" ${t.show_humidity ? 'checked' : ''} /> Humidity</label>
          <label class="chk"><input type="checkbox" class="t-chk" data-k="show_wind" ${t.show_wind ? 'checked' : ''} /> Wind</label>
          <label class="chk"><input type="checkbox" class="t-chk" data-k="show_frost_pill" ${t.show_frost_pill !== false ? 'checked' : ''} /> Frost Pill</label>
        </div>
        <div style="margin-top:10px;">
          <div class="sec-title" style="margin-bottom:4px;">
            <span>Extra Sensor Pills (max 3)</span>
            ${extras.length < 3 ? '<button type="button" class="btn" id="add-extra-pill">+ Add Pill</button>' : ''}
          </div>
          ${extras.map((ex, i) => {
            const obj = typeof ex === 'string' ? { entity: ex, label: '', icon: '' } : (ex || {});
            return `
              <div class="pill-row">
                <div class="field"><label>Entity</label><input list="wsp-all-ent" class="ex-in" data-i="${i}" data-f="entity" value="${esc(obj.entity || '')}" /></div>
                <div class="field"><label>Label</label><input class="ex-in" data-i="${i}" data-f="label" value="${esc(obj.label || '')}" /></div>
                <div class="field"><label>Icon</label><input class="ex-in" data-i="${i}" data-f="icon" value="${esc(obj.icon || '')}" placeholder="mdi:home" /></div>
                <button type="button" class="btn danger ex-del" data-i="${i}">✕</button>
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else if (tType === 'light_slider') {
      specificHtml = `
        <div class="row">
          <div class="field"><label>Light Entity</label><input list="wsp-light-ent" class="t-in" data-k="entity" value="${esc(t.entity || '')}" /></div>
          <div class="field"><label>Name</label><input class="t-in" data-k="name" value="${esc(t.name || '')}" /></div>
          <div class="field"><label>Icon</label><input class="t-in" data-k="icon" value="${esc(t.icon || 'mdi:ceiling-light')}" /></div>
        </div>
        <div class="row">
          <div class="field"><label>Status Dot Entity (optional)</label><input list="wsp-all-ent" class="t-in" data-k="indicator_entity" value="${esc(t.indicator_entity || '')}" /></div>
          <div class="field"><label>Party Mode Entity (optional)</label><input list="wsp-all-ent" class="t-in" data-k="party_entity" value="${esc(t.party_entity || '')}" /></div>
          <div class="field"><label>Party Turn-Off Entity</label><input list="wsp-all-ent" class="t-in" data-k="party_off_entity" value="${esc(t.party_off_entity || '')}" /></div>
        </div>
      `;
    } else if (tType === 'clock') {
      specificHtml = `
        <div class="row">
          <div class="field">
            <label>Format</label>
            <select class="t-in" data-k="format">
              <option value="24h" ${(t.format || '24h') === '24h' ? 'selected' : ''}>24-hour</option>
              <option value="12h" ${t.format === '12h' ? 'selected' : ''}>12-hour</option>
            </select>
          </div>
        </div>
      `;
    } else if (tType === 'card') {
      specificHtml = `<div class="hint">Embedded custom HA card (${esc(t.card?.type || 'yaml')}). Edit its inner card options in the YAML tab.</div>`;
    } else {
      specificHtml = `
        <div class="row">
          <div class="field"><label>Entity</label><input list="wsp-all-ent" class="t-in" data-k="entity" value="${esc(t.entity || '')}" /></div>
          <div class="field"><label>Name</label><input class="t-in" data-k="name" value="${esc(t.name || '')}" /></div>
          <div class="field"><label>Icon</label><input class="t-in" data-k="icon" value="${esc(t.icon || 'mdi:lightbulb')}" /></div>
        </div>
      `;
    }

    return `
      <div class="sec">
        <div class="sec-title">
          <span>Widget #${this._selectedIdx + 1}: ${esc(t.name || TYPE_LABELS[tType] || tType)}</span>
          <button type="button" class="btn danger" id="del-tile-btn">Remove</button>
        </div>
        <div class="row">
          <div class="field">
            <label>Widget Type</label>
            <select class="t-in" data-k="type">
              ${Object.entries(TYPE_LABELS).map(([k, lbl]) => `<option value="${k}" ${tType === k ? 'selected' : ''}>${lbl}</option>`).join('')}
            </select>
          </div>
          <div class="field"><label>Col (1..${cols})</label><input type="number" min="-${cols}" max="${cols}" class="t-num" data-k="col" value="${t.col ?? 1}" /></div>
          <div class="field"><label>Row (1..${rows})</label><input type="number" min="-${rows}" max="${rows}" class="t-num" data-k="row" value="${t.row ?? 1}" /></div>
          <div class="field"><label>Col Span</label><input type="number" min="1" max="${cols}" class="t-num" data-k="col_span" value="${t.col_span ?? 1}" /></div>
          <div class="field"><label>Row Span</label><input type="number" min="1" max="${rows}" class="t-num" data-k="row_span" value="${t.row_span ?? 1}" /></div>
        </div>
        <div class="row">
          <div class="field">
            <label>Horizontal Align</label>
            <select class="t-in" data-k="align">
              ${['center', 'left', 'right'].map((a) => `<option value="${a}" ${(t.align || 'center') === a ? 'selected' : ''}>${a}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Vertical Fill</label>
            <select class="t-in" data-k="valign">
              ${['stretch', 'center', 'top', 'bottom'].map((v) => `<option value="${v}" ${(t.valign || (tType === 'weather_hud' ? 'center' : 'stretch')) === v ? 'selected' : ''}>${v}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="checks">
          <label class="chk"><input type="checkbox" class="t-chk" data-k="fade" ${t.fade !== false ? 'checked' : ''} /> Fade when idle</label>
          <label class="chk"><input type="checkbox" class="bp-only" data-bp="panel" ${showAll || only.includes('panel') ? 'checked' : ''} /> Panel</label>
          <label class="chk"><input type="checkbox" class="bp-only" data-bp="tablet" ${showAll || only.includes('tablet') ? 'checked' : ''} /> Tablet</label>
          <label class="chk"><input type="checkbox" class="bp-only" data-bp="desktop" ${showAll || only.includes('desktop') ? 'checked' : ''} /> Desktop</label>
        </div>
        ${specificHtml}
      </div>
    `;
  }

  _bindEvents() {
    const r = this.shadowRoot;
    r.querySelectorAll('.seg button[data-bp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._bp = btn.dataset.bp;
        this._mergeStart = null;
        this._render();
      });
    });

    r.querySelectorAll('.g-cell').forEach((cell) => {
      cell.addEventListener('click', () => this._onCellClick(Number(cell.dataset.c), Number(cell.dataset.r)));
    });

    r.querySelectorAll('.g-tile').forEach((tb) => {
      tb.addEventListener('click', () => {
        this._mergeStart = null;
        this._selectedIdx = Number(tb.dataset.idx);
        this._render();
      });
    });

    r.querySelector('#cancel-merge')?.addEventListener('click', () => {
      this._mergeStart = null;
      this._render();
    });

    r.querySelector('#add-tile-btn')?.addEventListener('click', () => {
      const { rows } = this._bpLayout();
      this._config.tiles.push({
        col: 1,
        row: rows,
        col_span: 1,
        row_span: 1,
        type: 'button',
        name: 'New Button',
        icon: 'mdi:lightbulb',
      });
      this._selectedIdx = this._config.tiles.length - 1;
      this._emit();
      this._render();
    });

    r.querySelector('#del-tile-btn')?.addEventListener('click', () => {
      this._config.tiles.splice(this._selectedIdx, 1);
      this._selectedIdx = Math.max(0, this._selectedIdx - 1);
      this._emit();
      this._render();
    });

    r.querySelector('#bp-cols')?.addEventListener('change', (ev) => {
      this._config.grid[this._bp] = { ...this._bpLayout(), cols: clamp(Number(ev.target.value || 3), 1, 8) };
      this._emit();
      this._render();
    });
    r.querySelector('#bp-rows')?.addEventListener('change', (ev) => {
      this._config.grid[this._bp] = { ...this._bpLayout(), rows: clamp(Number(ev.target.value || 3), 1, 6) };
      this._emit();
      this._render();
    });
    r.querySelector('#g-gap')?.addEventListener('change', (ev) => {
      this._config.grid.gap = ev.target.value.trim() || '10px';
      this._emit();
    });
    r.querySelector('#g-pad')?.addEventListener('change', (ev) => {
      this._config.grid.padding = ev.target.value.trim() || '16px';
      this._emit();
    });
    r.querySelector('#g-lock')?.addEventListener('change', (ev) => {
      if (ev.target.checked) this._config.grid.lock_breakpoint = this._bp;
      else delete this._config.grid.lock_breakpoint;
      this._emit();
    });
    r.querySelector('#g-guides')?.addEventListener('change', (ev) => {
      this._config.grid.show_guides = ev.target.checked;
      this._emit();
    });

    const tile = this._config.tiles[this._selectedIdx];
    if (tile) {
      r.querySelectorAll('.t-in').forEach((el) => {
        el.addEventListener('change', (ev) => {
          const k = el.dataset.k;
          const v = ev.target.value.trim();
          if (v === '') delete tile[k];
          else tile[k] = v;
          if (k === 'type' && v === 'weather_hud') {
            tile.fade = false;
            tile.show_date = true;
          }
          this._emit();
          if (k === 'type' || k === 'name') this._render();
        });
      });
      r.querySelectorAll('.t-num').forEach((el) => {
        el.addEventListener('change', (ev) => {
          tile[el.dataset.k] = Number(ev.target.value || 1);
          this._emit();
          this._render();
        });
      });
      r.querySelectorAll('.t-chk').forEach((el) => {
        el.addEventListener('change', (ev) => {
          tile[el.dataset.k] = ev.target.checked;
          this._emit();
        });
      });
      r.querySelectorAll('.bp-only').forEach((el) => {
        el.addEventListener('change', () => {
          const checked = [...r.querySelectorAll('.bp-only')].filter((c) => c.checked).map((c) => c.dataset.bp);
          if (checked.length === 3 || checked.length === 0) delete tile.only;
          else tile.only = checked;
          this._emit();
          this._render();
        });
      });
      r.querySelector('#add-extra-pill')?.addEventListener('click', () => {
        if (!Array.isArray(tile.extra_entities)) tile.extra_entities = [];
        if (tile.extra_entities.length < 3) {
          tile.extra_entities.push({ entity: '', label: '', icon: '' });
          this._emit();
          this._render();
        }
      });
      r.querySelectorAll('.ex-in').forEach((el) => {
        el.addEventListener('change', (ev) => {
          const i = Number(el.dataset.i);
          const f = el.dataset.f;
          if (typeof tile.extra_entities[i] === 'string') {
            tile.extra_entities[i] = { entity: tile.extra_entities[i], label: '', icon: '' };
          }
          tile.extra_entities[i][f] = ev.target.value.trim();
          this._emit();
        });
      });
      r.querySelectorAll('.ex-del').forEach((btn) => {
        btn.addEventListener('click', () => {
          tile.extra_entities.splice(Number(btn.dataset.i), 1);
          if (!tile.extra_entities.length) delete tile.extra_entities;
          this._emit();
          this._render();
        });
      });
    }

    const bindTop = (id, key, parent = null) => {
      r.querySelector(`#${id}`)?.addEventListener('change', (ev) => {
        const target = parent ? (this._config[parent] = this._config[parent] || {}) : this._config;
        const val = ev.target.type === 'checkbox'
          ? ev.target.checked
          : ev.target.type === 'number'
            ? Number(ev.target.value)
            : ev.target.value.trim();
        if (val === '' && ev.target.type !== 'checkbox') delete target[key];
        else target[key] = val;
        this._emit();
      });
    };
    bindTop('c-weather', 'weather_entity');
    bindTop('c-cond', 'condition_entity');
    bindTop('c-precip', 'precip_entity');
    bindTop('c-sun', 'sun_entity');
    bindTop('c-aspect', 'aspect_ratio');
    bindTop('c-hemi', 'hemisphere');
    bindTop('g-fade', 'fade_entity', 'grid');
    bindTop('e-enabled', 'enabled', 'easter_eggs');
    bindTop('e-chance', 'chance', 'easter_eggs');
    bindTop('e-cool', 'cooldown_hours', 'easter_eggs');
    bindTop('e-wake', 'wake_entity', 'easter_eggs');
    bindTop('e-party', 'party_entity', 'easter_eggs');
  }
}

if (!customElements.get('weather-scenery-card-editor')) {
  customElements.define('weather-scenery-card-editor', WeatherSceneryCardEditor);
}
