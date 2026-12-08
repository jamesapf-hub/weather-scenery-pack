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
  climate: 'Climate',
  media: 'Media Player',
  button: 'Button',
  clock: 'Clock',
  sensor: 'Sensor',
  card: 'Custom Card',
};

const TYPE_COLORS = {
  weather_hud: 'rgba(56, 189, 248, 0.28)',
  light_slider: 'rgba(245, 158, 11, 0.30)',
  climate: 'rgba(234, 88, 12, 0.30)',
  media: 'rgba(139, 92, 246, 0.30)',
  button: 'rgba(99, 102, 241, 0.28)',
  clock: 'rgba(16, 185, 129, 0.26)',
  sensor: 'rgba(236, 72, 153, 0.26)',
  card: 'rgba(148, 163, 184, 0.28)',
};

const DIALOG_WIDTH_PROPS = [
  ['--ha-dialog-width-lg', '82vw'],
  ['--ha-dialog-width-md', '82vw'],
  ['--ha-dialog-max-width', '88vw'],
  ['--mdc-dialog-min-width', '78vw'],
  ['--mdc-dialog-max-width', '88vw'],
  ['--dialog-box-max-height', '88vh'],
];

const EGG_OPTIONS = [
  'ufo', 'wolf', 'santa', 'witch', 'iss', 'balloon', 'jet',
  'owl', 'fox', 'kite', 'lanterns', 'balloons', 'double_rainbow', 'blood_moon',
];

const ACTION_OPTIONS = [
  ['', 'Default'],
  ['toggle', 'Toggle Entity'],
  ['more-info', 'More Info Popup'],
  ['navigate', 'Navigate to View'],
  ['call-service', 'Call Service'],
  ['easter_egg', 'Play Easter Egg'],
  ['toggle_fade', 'Toggle Fade Controls'],
  ['none', 'None'],
];

class WeatherSceneryCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._config = {};
    this._hass = null;
    this._lovelace = null;
    this._bp = 'panel';
    this._bpInitialized = false;
    this._selectedIdx = 0;
    this._drag = null;
    this._previewBox = null;
    this._activePreviewPreset = 'live';
    this._pickingCard = false;
    this._editorTab = 'card';
    this._panelSetupEl = null;
    this._widenedNodes = [];
  }

  _widenDialog(enable) {
    try {
      if (enable && window.innerWidth > 900) {
        this._widenDialog(false);
        let node = this;
        for (let i = 0; i < 16 && node; i += 1) {
          const root = node.getRootNode?.();
          const host = root?.host;
          if (!host) break;
          if (['HUI-DIALOG-EDIT-CARD', 'HA-DIALOG', 'HA-WA-DIALOG', 'HA-ADAPTIVE-DIALOG'].includes(host.tagName)) {
            DIALOG_WIDTH_PROPS.forEach(([k, v]) => host.style.setProperty(k, v));
            this._widenedNodes.push(host);
            host.shadowRoot?.querySelectorAll('ha-dialog, ha-wa-dialog, ha-adaptive-dialog, wa-dialog').forEach((inner) => {
              DIALOG_WIDTH_PROPS.forEach(([k, v]) => inner.style.setProperty(k, v));
              this._widenedNodes.push(inner);
            });
          }
          node = host;
        }
      } else if (!enable && this._widenedNodes.length) {
        this._widenedNodes.forEach((el) => {
          DIALOG_WIDTH_PROPS.forEach(([k]) => el.style.removeProperty(k));
        });
        this._widenedNodes = [];
      }
    } catch (_) {}
  }

  connectedCallback() {
    const pCfg = this._pendingConfig;
    const pHass = this._pendingHass;
    const pLl = this._pendingLovelace;
    if (Object.prototype.hasOwnProperty.call(this, 'setConfig')) delete this.setConfig;
    if (Object.prototype.hasOwnProperty.call(this, 'hass')) delete this.hass;
    if (Object.prototype.hasOwnProperty.call(this, 'lovelace')) delete this.lovelace;
    delete this._pendingConfig;
    delete this._pendingHass;
    delete this._pendingLovelace;
    if (pHass) this._hass = pHass;
    if (pLl) this._lovelace = pLl;
    if (pCfg) this.setConfig(pCfg);
    this._widenDialog(true);
    window.requestAnimationFrame(() => this._widenDialog(true));
  }

  disconnectedCallback() {
    this._widenDialog(false);
    this._activePreviewPreset = 'live';
    window.dispatchEvent(new CustomEvent('wsp-preview', { detail: { preset: 'live', bp: '' } }));
  }

  set lovelace(lovelace) {
    this._lovelace = lovelace;
    const inner = this.shadowRoot?.querySelector('#inner-card-host > *');
    if (inner) inner.lovelace = lovelace;
    if (this._panelSetupEl) this._panelSetupEl.lovelace = lovelace;
  }

  setConfig(config) {
    this._config = JSON.parse(JSON.stringify(config || {}));
    if (!this._config.grid) this._config.grid = {};
    if (!this._config.grid.panel) this._config.grid.panel = { cols: 3, rows: 3 };
    if (!this._config.grid.tablet) this._config.grid.tablet = { cols: 5, rows: 3 };
    if (!this._config.grid.desktop) this._config.grid.desktop = { cols: 6, rows: 4 };
    if (!Array.isArray(this._config.tiles)) this._config.tiles = [];
    if (!this._bpInitialized) {
      this._bpInitialized = true;
      if (this._config.grid.lock_breakpoint && ['panel', 'tablet', 'desktop'].includes(this._config.grid.lock_breakpoint)) {
        this._bp = this._config.grid.lock_breakpoint;
      }
    }
    if (this._selectedIdx >= this._config.tiles.length) {
      this._selectedIdx = Math.max(0, this._config.tiles.length - 1);
    }
    if (this._editorTab === 'panel' && this._panelSetupEl && this.shadowRoot?.querySelector('#panel-setup-host')?.contains(this._panelSetupEl)) {
      this._panelSetupEl.config = this._config;
      return;
    }
    this._render();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    const inner = this.shadowRoot?.querySelector('#inner-card-host > *');
    if (inner) inner.hass = hass;
    if (this._panelSetupEl) this._panelSetupEl.hass = hass;
    if (first && this._editorTab !== 'panel') this._render();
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

  _pointToCell(gridEl, clientX, clientY, cols, rows) {
    const rect = gridEl.getBoundingClientRect();
    const rx = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 0.9999);
    const ry = clamp((clientY - rect.top) / Math.max(1, rect.height), 0, 0.9999);
    return {
      c: clamp(Math.floor(rx * cols) + 1, 1, cols),
      r: clamp(Math.floor(ry * rows) + 1, 1, rows),
    };
  }

  _updateGhost() {
    const ghost = this.shadowRoot.querySelector('.g-ghost');
    if (!ghost) return;
    if (!this._previewBox) {
      ghost.style.display = 'none';
      return;
    }
    const { col, row, col_span, row_span } = this._previewBox;
    ghost.style.display = 'flex';
    ghost.style.gridColumn = `${col} / span ${col_span}`;
    ghost.style.gridRow = `${row} / span ${row_span}`;
    ghost.textContent = `${col_span}×${row_span}`;
  }

  _applyTemplate(tplId) {
    const curTiles = this._config.tiles || [];
    const existingLight = curTiles.find((t) => t.type === 'light_slider' || String(t.entity || '').startsWith('light.'));
    const existingClimate = curTiles.find((t) => t.type === 'climate' || String(t.entity || '').startsWith('climate.'));
    const existingMedia = curTiles.find((t) => t.type === 'media' || String(t.entity || '').startsWith('media_player.'));
    const lightEntity = existingLight?.entity || this._entityList(['light'])[0] || 'light.living_room';
    const lightName = existingLight?.name || 'Lounge Light';
    const climateEntity = existingClimate?.entity || this._entityList(['climate'])[0] || '';
    const mediaEntity = existingMedia?.entity || this._entityList(['media_player'])[0] || '';

    const lightBase = {
      type: 'light_slider',
      valign: 'stretch',
      entity: lightEntity,
      name: lightName,
      icon: existingLight?.icon || 'mdi:ceiling-light',
      ...(existingLight?.indicator_entity ? { indicator_entity: existingLight.indicator_entity } : {}),
      ...(existingLight?.party_entity ? { party_entity: existingLight.party_entity } : {}),
      ...(existingLight?.party_off_entity ? { party_off_entity: existingLight.party_off_entity } : {}),
      ...(existingLight?.media_entity ? { media_entity: existingLight.media_entity } : {}),
    };

    if (tplId === 'panel_default') {
      this._bp = 'panel';
      this._config.grid.panel = { cols: 3, rows: 3 };
      this._config.grid.lock_breakpoint = 'panel';
      this._config.tiles = [
        { col: 1, row: 1, col_span: 3, row_span: 2, type: 'weather_hud', show_temp: true, show_condition: true, show_date: true, fade: false },
        { col: 1, row: 3, col_span: 3, row_span: 1, ...lightBase },
      ];
    } else if (tplId === 'panel_split') {
      this._bp = 'panel';
      this._config.grid.panel = { cols: 3, rows: 3 };
      this._config.grid.lock_breakpoint = 'panel';
      this._config.tiles = [
        { col: 1, row: 1, col_span: 2, row_span: 2, type: 'weather_hud', show_temp: true, show_condition: true, show_date: true, align: 'left', fade: false },
        { col: 3, row: 1, col_span: 1, row_span: 2, type: 'button', name: 'Quick Toggle', icon: 'mdi:lightbulb-group' },
        { col: 1, row: 3, col_span: 3, row_span: 1, ...lightBase },
      ];
    } else if (tplId === 'tablet_5x3') {
      this._bp = 'tablet';
      this._config.grid.tablet = { cols: 5, rows: 3 };
      delete this._config.grid.lock_breakpoint;
      this._config.tiles = [
        { col: 1, row: 1, col_span: 3, row_span: 2, type: 'weather_hud', show_temp: true, show_condition: true, show_date: true, show_feels_like: true, fade: false },
        { col: 4, row: 1, col_span: 2, row_span: 1, type: 'clock', fade: false },
        { col: 1, row: 3, col_span: 3, row_span: 1, ...lightBase },
        { col: 4, row: 2, col_span: 2, row_span: 1, type: 'climate', entity: climateEntity, name: 'Climate', icon: 'mdi:thermostat' },
        { col: 4, row: 3, col_span: 2, row_span: 1, type: 'media', entity: mediaEntity, name: 'Speaker', icon: 'mdi:music' },
      ];
    }
    this._selectedIdx = 0;
    window.dispatchEvent(new CustomEvent('wsp-preview', { detail: { bp: this._bp } }));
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
    const climateEntities = this._entityList(['climate']);
    const mediaEntities = this._entityList(['media_player']);

    const gridCellsHtml = [];
    for (let r = 1; r <= rows; r += 1) {
      for (let c = 1; c <= cols; c += 1) {
        gridCellsHtml.push(
          `<div class="g-cell" data-c="${c}" data-r="${r}" style="grid-column:${c};grid-row:${r};">${c},${r}</div>`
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
        <div class="g-tile${active}" data-idx="${idx}"
          style="grid-column:${tc} / span ${cs};grid-row:${tr} / span ${rs};background:${bg};">
          <span class="gt-title">${esc(title)}</span>
          <span class="gt-meta">${cs}×${rs} · ${esc(TYPE_LABELS[tType] || tType)}</span>
          <div class="gt-resize" data-idx="${idx}" title="Drag to stretch"></div>
        </div>
      `;
    }).join('');

    const dlAll = `<datalist id="wsp-all-ent">${allEntities.map((e) => `<option value="${esc(e)}"></option>`).join('')}</datalist>`;
    const dlWeather = `<datalist id="wsp-weather-ent">${weatherEntities.map((e) => `<option value="${esc(e)}"></option>`).join('')}</datalist>`;
    const dlSensor = `<datalist id="wsp-sensor-ent">${sensorEntities.map((e) => `<option value="${esc(e)}"></option>`).join('')}</datalist>`;
    const dlLight = `<datalist id="wsp-light-ent">${lightEntities.map((e) => `<option value="${esc(e)}"></option>`).join('')}</datalist>`;
    const dlClimate = `<datalist id="wsp-climate-ent">${climateEntities.map((e) => `<option value="${esc(e)}"></option>`).join('')}</datalist>`;
    const dlMedia = `<datalist id="wsp-media-ent">${mediaEntities.map((e) => `<option value="${esc(e)}"></option>`).join('')}</datalist>`;

    const aspectPreview = this._bp === 'panel' ? '1 / 1' : this._bp === 'tablet' ? '5 / 3' : '16 / 10';
    const mergeHint = 'Drag a widget to move it, drag its bottom-right corner to stretch it, or drag across empty squares to create a merged widget.';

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
          touch-action: none;
          user-select: none;
        }
        .g-cell {
          border: 1px dashed rgba(255,255,255,0.22);
          border-radius: 8px;
          background: rgba(255,255,255,0.03);
          color: rgba(255,255,255,0.45);
          font-size: 10px;
          font-weight: 600;
          cursor: crosshair;
          display: flex;
          align-items: flex-start;
          justify-content: flex-end;
          padding: 4px 6px;
        }
        .g-cell:hover { border-color: rgba(56,189,248,0.65); background: rgba(56,189,248,0.08); }
        .g-tile {
          position: relative;
          z-index: 2;
          border: 1px solid rgba(255,255,255,0.28);
          border-radius: 10px;
          color: #f8fafc;
          cursor: grab;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 2px;
          padding: 6px;
          text-align: center;
          overflow: hidden;
        }
        .g-tile:active { cursor: grabbing; }
        .g-tile.selected { border: 2px solid #38bdf8; box-shadow: 0 0 0 2px rgba(56,189,248,0.30); }
        .gt-resize {
          position: absolute;
          right: 3px;
          bottom: 3px;
          width: 16px;
          height: 16px;
          cursor: nwse-resize;
          border-right: 3px solid rgba(255,255,255,0.75);
          border-bottom: 3px solid rgba(255,255,255,0.75);
          border-bottom-right-radius: 4px;
          opacity: 0.85;
        }
        .gt-resize:hover { border-color: #38bdf8; opacity: 1; }
        .g-ghost {
          z-index: 5;
          display: none;
          align-items: center;
          justify-content: center;
          border: 2px dashed #38bdf8;
          background: rgba(56, 189, 248, 0.24);
          border-radius: 10px;
          color: #e0f2fe;
          font-size: 13px;
          font-weight: 700;
          pointer-events: none;
        }
        .gt-title { font-size: 12px; font-weight: 700; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .gt-meta { font-size: 10px; opacity: 0.8; }
        .pill-row { display: grid; grid-template-columns: 1.5fr 1fr 1fr auto; gap: 6px; align-items: end; margin-top: 6px; }
        details summary { cursor: pointer; font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; opacity: 0.85; }
      </style>
      ${dlAll}${dlWeather}${dlSensor}${dlLight}${dlClimate}${dlMedia}
      <div class="wrap">
        <div class="seg" style="border-bottom:1px solid var(--divider-color,rgba(255,255,255,0.12));padding-bottom:8px;">
          <button type="button" class="ed-tab${this._editorTab === 'card' ? ' active' : ''}" data-edtab="card">Card &amp; Widgets</button>
          <button type="button" class="ed-tab${this._editorTab === 'panel' ? ' active' : ''}" data-edtab="panel">Panel Setup &amp; Health</button>
        </div>
        ${this._editorTab === 'panel' ? '<div id="panel-setup-host"></div>' : `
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
          <div class="seg" style="margin-top:8px;">
            <span style="font-size:11px;opacity:0.75;align-self:center;font-weight:600;">Templates:</span>
            <button type="button" class="tpl-btn" data-tpl="panel_default">Panel 2×3 + 1×3</button>
            <button type="button" class="tpl-btn" data-tpl="panel_split">Split 2×2 + 2×1</button>
            <button type="button" class="tpl-btn" data-tpl="tablet_5x3">Tablet 5×3</button>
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
          </div>
          <div class="mini-grid" id="mini-grid">
            ${gridCellsHtml.join('')}
            ${tileBlocksHtml}
            <div class="g-ghost"></div>
          </div>
        </div>

        ${sel ? this._renderInspector(sel, cols, rows) : '<div class="sec"><div class="hint">No widget selected. Drag across empty squares above or click "+ Add Widget".</div></div>'}

        <div class="sec">
          <div class="sec-title"><span>Live Preview (Does Not Save)</span></div>
          <div class="seg">
            ${[
              ['live', 'Live'],
              ['sunny', 'Sunny'],
              ['light_rain', 'Light Rain'],
              ['heavy_rain', 'Heavy Rain'],
              ['snow', 'Snow'],
              ['storm', 'Storm'],
              ['full_moon', 'Full Moon'],
              ['christmas', 'Christmas'],
            ].map(([k, lbl]) => `<button type="button" class="prev-btn${this._activePreviewPreset === k ? ' active' : ''}" data-preset="${k}">${lbl}</button>`).join('')}
          </div>
          <div class="seg" style="margin-top:8px;">
            <span style="font-size:11px;opacity:0.75;align-self:center;font-weight:600;">Test Egg:</span>
            ${[
              ['ufo', 'UFO'],
              ['wolf', 'Wolf'],
              ['santa', 'Santa'],
              ['witch', 'Witch'],
              ['balloon', 'Balloon'],
            ].map(([k, lbl]) => `<button type="button" class="egg-btn" data-egg="${k}">${lbl}</button>`).join('')}
          </div>
        </div>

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
            <label class="chk"><input type="checkbox" id="g-tap-fade" ${grid.tap_sky_toggles_fade ? 'checked' : ''} /> Tap sky toggles fade (this device only)</label>
            <label class="chk"><input type="checkbox" id="e-enabled" ${eggs.enabled !== false ? 'checked' : ''} /> Easter Eggs Enabled</label>
          </div>
          <div class="row">
            <div class="field"><label>Egg Chance (0.02 = 1/50)</label><input type="number" step="0.01" min="0" max="1" id="e-chance" value="${esc(eggs.chance ?? 0.02)}" /></div>
            <div class="field"><label>Cooldown (Hours)</label><input type="number" step="0.5" min="0" max="48" id="e-cool" value="${esc(eggs.cooldown_hours ?? 4)}" /></div>
            <div class="field"><label>Wake Entity</label><input list="wsp-all-ent" id="e-wake" value="${esc(eggs.wake_entity || '')}" /></div>
            <div class="field"><label>Party Mode Entity</label><input list="wsp-all-ent" id="e-party" value="${esc(eggs.party_entity || '')}" /></div>
          </div>
        </details>
        `}
      </div>
    `;

    if (this._editorTab === 'panel') {
      this._mountPanelSetup();
    }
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
          <div class="field"><label>Media Title Entity (optional)</label><input list="wsp-media-ent" class="t-in" data-k="media_entity" value="${esc(t.media_entity || '')}" /></div>
        </div>
      `;
    } else if (tType === 'climate') {
      specificHtml = `
        <div class="row">
          <div class="field"><label>Climate Entity</label><input list="wsp-climate-ent" class="t-in" data-k="entity" value="${esc(t.entity || '')}" /></div>
          <div class="field"><label>Name</label><input class="t-in" data-k="name" value="${esc(t.name || '')}" /></div>
          <div class="field"><label>Icon</label><input class="t-in" data-k="icon" value="${esc(t.icon || 'mdi:thermostat')}" /></div>
          <div class="field"><label>Temp Step</label><input type="number" step="0.5" min="0.5" max="2" class="t-num" data-k="step" value="${t.step ?? 0.5}" /></div>
        </div>
      `;
    } else if (tType === 'media') {
      specificHtml = `
        <div class="row">
          <div class="field"><label>Media Player Entity</label><input list="wsp-media-ent" class="t-in" data-k="entity" value="${esc(t.entity || '')}" /></div>
          <div class="field"><label>Name</label><input class="t-in" data-k="name" value="${esc(t.name || '')}" /></div>
          <div class="field"><label>Icon</label><input class="t-in" data-k="icon" value="${esc(t.icon || 'mdi:music')}" /></div>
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
      specificHtml = `
        <div class="checks" style="justify-content:space-between;align-items:center;">
          <label class="chk"><input type="checkbox" class="t-chk" data-k="glass" ${t.glass ? 'checked' : ''} /> Frosted Glass Frame</label>
          ${t.card ? `<button type="button" class="btn" id="pick-ha-card-btn">${this._pickingCard ? 'Back to Card Editor' : 'Change HA Card'}</button>` : ''}
        </div>
        <div id="inner-card-host" style="margin-top:10px;border:1px solid var(--divider-color,rgba(255,255,255,0.14));border-radius:10px;padding:8px;background:rgba(0,0,0,0.16);"></div>
      `;
    } else {
      const renderActRow = (kind, label) => {
        const cfg = t[kind] || {};
        const act = cfg.action || '';
        let extra = '';
        if (act === 'navigate') {
          extra = `<div class="field"><label>${label} Path</label><input class="act-param" data-kind="${kind}" data-p="navigation_path" value="${esc(cfg.navigation_path || '')}" placeholder="/wall-panels/bedroom" /></div>`;
        } else if (act === 'call-service') {
          extra = `<div class="field"><label>${label} Service</label><input class="act-param" data-kind="${kind}" data-p="service" value="${esc(cfg.service || '')}" placeholder="light.toggle" /></div>`;
        } else if (act === 'easter_egg') {
          extra = `
            <div class="field">
              <label>${label} Egg</label>
              <select class="act-param" data-kind="${kind}" data-p="egg">
                ${EGG_OPTIONS.map((e) => `<option value="${e}" ${(cfg.egg || 'ufo') === e ? 'selected' : ''}>${e}</option>`).join('')}
              </select>
            </div>
          `;
        }
        return `
          <div class="field">
            <label>${label}</label>
            <select class="act-sel" data-kind="${kind}">
              ${ACTION_OPTIONS.map(([v, txt]) => `<option value="${v}" ${act === v ? 'selected' : ''}>${txt}</option>`).join('')}
            </select>
          </div>
          ${extra}
        `;
      };
      specificHtml = `
        <div class="row">
          <div class="field"><label>Entity</label><input list="wsp-all-ent" class="t-in" data-k="entity" value="${esc(t.entity || '')}" /></div>
          <div class="field"><label>Name</label><input class="t-in" data-k="name" value="${esc(t.name || '')}" /></div>
          <div class="field"><label>Icon</label><input class="t-in" data-k="icon" value="${esc(t.icon || (tType === 'sensor' ? 'mdi:gauge' : 'mdi:lightbulb'))}" /></div>
          <div class="field"><label>Subtitle (optional)</label><input class="t-in" data-k="subtitle" value="${esc(t.subtitle || '')}" /></div>
        </div>
        <div class="row">
          ${renderActRow('tap_action', 'Tap Action')}
          ${renderActRow('hold_action', 'Hold Action')}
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
    r.querySelectorAll('.ed-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.edtab || 'card';
        if (next !== this._editorTab) {
          this._editorTab = next;
          this._render();
        }
      });
    });
    r.querySelectorAll('.seg button[data-bp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._bp = btn.dataset.bp;
        this._drag = null;
        this._previewBox = null;
        window.dispatchEvent(new CustomEvent('wsp-preview', { detail: { bp: this._bp } }));
        this._render();
      });
    });

    r.querySelectorAll('.tpl-btn').forEach((btn) => {
      btn.addEventListener('click', () => this._applyTemplate(btn.dataset.tpl));
    });

    r.querySelectorAll('.prev-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._activePreviewPreset = btn.dataset.preset;
        window.dispatchEvent(new CustomEvent('wsp-preview', { detail: { preset: this._activePreviewPreset } }));
        this._render();
      });
    });

    r.querySelectorAll('.egg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.dispatchEvent(new CustomEvent('wsp-preview', { detail: { egg: btn.dataset.egg } }));
      });
    });

    const gridEl = r.querySelector('#mini-grid');
    if (gridEl) {
      const { cols, rows } = this._bpLayout();

      const onMove = (ev) => {
        if (!this._drag) return;
        const pt = this._pointToCell(gridEl, ev.clientX, ev.clientY, cols, rows);
        const d = this._drag;
        if (d.mode === 'resize') {
          const cs = clamp(pt.c - d.originCol + 1, 1, cols - d.originCol + 1);
          const rs = clamp(pt.r - d.originRow + 1, 1, rows - d.originRow + 1);
          this._previewBox = { col: d.originCol, row: d.originRow, col_span: cs, row_span: rs };
        } else if (d.mode === 'move') {
          const dc = pt.c - d.startC;
          const dr = pt.r - d.startR;
          if (dc !== 0 || dr !== 0) d.moved = true;
          const nextCol = clamp(d.originCol + dc, 1, cols - d.colSpan + 1);
          const nextRow = clamp(d.originRow + dr, 1, rows - d.rowSpan + 1);
          this._previewBox = { col: nextCol, row: nextRow, col_span: d.colSpan, row_span: d.rowSpan };
        } else if (d.mode === 'create') {
          const c1 = Math.min(d.startC, pt.c);
          const c2 = Math.max(d.startC, pt.c);
          const r1 = Math.min(d.startR, pt.r);
          const r2 = Math.max(d.startR, pt.r);
          this._previewBox = { col: c1, row: r1, col_span: c2 - c1 + 1, row_span: r2 - r1 + 1 };
        }
        this._updateGhost();
      };

      const onUp = () => {
        if (!this._drag) return;
        const d = this._drag;
        const box = this._previewBox;
        this._drag = null;
        this._previewBox = null;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);

        if (d.mode === 'resize' && box) {
          const t = this._config.tiles[d.idx];
          if (t) {
            t.col = box.col;
            t.row = box.row;
            t.col_span = box.col_span;
            t.row_span = box.row_span;
            this._emit();
          }
          this._render();
        } else if (d.mode === 'move') {
          this._selectedIdx = d.idx;
          if (d.moved && box) {
            const t = this._config.tiles[d.idx];
            if (t) {
              t.col = box.col;
              t.row = box.row;
              this._emit();
            }
          }
          this._render();
        } else if (d.mode === 'create' && box) {
          const newTile = {
            col: box.col,
            row: box.row,
            col_span: box.col_span,
            row_span: box.row_span,
            type: box.col_span >= 2 && box.row === rows ? 'light_slider' : 'button',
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
      };

      r.querySelectorAll('.gt-resize').forEach((handle) => {
        handle.addEventListener('pointerdown', (ev) => {
          ev.stopPropagation();
          ev.preventDefault();
          const idx = Number(handle.dataset.idx);
          const t = this._config.tiles[idx];
          if (!t) return;
          this._selectedIdx = idx;
          const tc = resolveCoord(t.col ?? 1, cols);
          const tr = resolveCoord(t.row ?? 1, rows);
          this._drag = { mode: 'resize', idx, originCol: tc, originRow: tr };
          this._previewBox = { col: tc, row: tr, col_span: clamp(Number(t.col_span || 1), 1, cols - tc + 1), row_span: clamp(Number(t.row_span || 1), 1, rows - tr + 1) };
          this._updateGhost();
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        });
      });

      r.querySelectorAll('.g-tile').forEach((tb) => {
        tb.addEventListener('pointerdown', (ev) => {
          if (ev.target.closest('.gt-resize')) return;
          ev.preventDefault();
          const idx = Number(tb.dataset.idx);
          const t = this._config.tiles[idx];
          if (!t) return;
          const pt = this._pointToCell(gridEl, ev.clientX, ev.clientY, cols, rows);
          const tc = resolveCoord(t.col ?? 1, cols);
          const tr = resolveCoord(t.row ?? 1, rows);
          const cs = clamp(Number(t.col_span || 1), 1, cols - tc + 1);
          const rs = clamp(Number(t.row_span || 1), 1, rows - tr + 1);
          this._drag = { mode: 'move', idx, startC: pt.c, startR: pt.r, originCol: tc, originRow: tr, colSpan: cs, rowSpan: rs, moved: false };
          this._previewBox = { col: tc, row: tr, col_span: cs, row_span: rs };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        });
      });

      r.querySelectorAll('.g-cell').forEach((cell) => {
        cell.addEventListener('pointerdown', (ev) => {
          ev.preventDefault();
          const c = Number(cell.dataset.c);
          const rIdx = Number(cell.dataset.r);
          this._drag = { mode: 'create', startC: c, startR: rIdx };
          this._previewBox = { col: c, row: rIdx, col_span: 1, row_span: 1 };
          this._updateGhost();
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        });
      });
    }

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
      r.querySelector('#pick-ha-card-btn')?.addEventListener('click', () => {
        this._pickingCard = !this._pickingCard;
        this._render();
      });

      if ((tile.type || 'button') === 'card') {
        this._mountInnerCardEditor(tile);
      }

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
          if (k === 'type' && v === 'card' && !tile.card) {
            this._pickingCard = true;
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
      r.querySelectorAll('.act-sel').forEach((sel) => {
        sel.addEventListener('change', (ev) => {
          const kind = sel.dataset.kind;
          const act = ev.target.value;
          if (!act) delete tile[kind];
          else {
            const next = { action: act };
            if (act === 'easter_egg') next.egg = tile[kind]?.egg || 'ufo';
            if (act === 'navigate') next.navigation_path = tile[kind]?.navigation_path || '';
            if (act === 'call-service') next.service = tile[kind]?.service || '';
            tile[kind] = next;
          }
          this._emit();
          this._render();
        });
      });
      r.querySelectorAll('.act-param').forEach((inp) => {
        inp.addEventListener('change', (ev) => {
          const kind = inp.dataset.kind;
          const p = inp.dataset.p;
          tile[kind] = tile[kind] || {};
          tile[kind][p] = ev.target.value.trim();
          this._emit();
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
    bindTop('g-tap-fade', 'tap_sky_toggles_fade', 'grid');
    bindTop('e-enabled', 'enabled', 'easter_eggs');
    bindTop('e-chance', 'chance', 'easter_eggs');
    bindTop('e-cool', 'cooldown_hours', 'easter_eggs');
    bindTop('e-wake', 'wake_entity', 'easter_eggs');
    bindTop('e-party', 'party_entity', 'easter_eggs');
  }

  async _mountInnerCardEditor(tile) {
    const host = this.shadowRoot?.querySelector('#inner-card-host');
    if (!host) return;
    host.innerHTML = '';

    const showPicker = !tile.card || this._pickingCard;
    if (showPicker) {
      if (!customElements.get('hui-card-picker')) {
        try {
          const helpers = await window.loadCardHelpers?.();
          const vs = helpers?.createCardElement({ type: 'vertical-stack', cards: [] });
          if (vs?.constructor?.getConfigElement) await vs.constructor.getConfigElement();
        } catch (_) {}
      }
      const picker = document.createElement('hui-card-picker');
      picker.hass = this._hass;
      picker.lovelace = this._lovelace || { config: { views: [] } };
      picker.addEventListener('config-changed', (ev) => {
        ev.stopPropagation();
        const picked = ev.detail?.config;
        if (!picked) return;
        tile.card = picked;
        if (!tile.name || tile.name === 'New Widget') {
          tile.name = String(picked.type || 'Card').replace(/^custom:/, '');
        }
        this._pickingCard = false;
        this._emit();
        this._render();
      });
      host.appendChild(picker);
    } else {
      const ed = document.createElement('hui-card-element-editor');
      ed.hass = this._hass;
      ed.lovelace = this._lovelace || { config: { views: [] } };
      ed.value = tile.card;
      ed.addEventListener('config-changed', (ev) => {
        ev.stopPropagation();
        if (!ev.detail?.config) return;
        tile.card = ev.detail.config;
        this._emit();
      });
      host.appendChild(ed);
    }
  }

  async _mountPanelSetup() {
    const host = this.shadowRoot?.querySelector('#panel-setup-host');
    if (!host) return;
    if (!customElements.get('weather-scenery-panel-setup')) {
      host.innerHTML = '<div class="sec"><div class="hint">Loading Panel Setup…</div></div>';
      try {
        const url = new URL('./weather-scenery-panel-setup.js?v=2.6.1', import.meta.url);
        await import(url.href);
      } catch (err) {
        console.error('weather-scenery-panel-setup load failed', err);
        host.innerHTML = '<div class="sec"><div class="hint">Failed to load Panel Setup module.</div></div>';
        return;
      }
      if (this._editorTab !== 'panel') return;
    }
    if (!this._panelSetupEl || !(this._panelSetupEl instanceof customElements.get('weather-scenery-panel-setup'))) {
      const el = document.createElement('weather-scenery-panel-setup');
      el.addEventListener('panel-setup-changed', (ev) => {
        ev.stopPropagation();
        const ps = ev.detail?.panel_setup || {};
        if (Object.keys(ps).length) this._config.panel_setup = ps;
        else delete this._config.panel_setup;
        this._emit();
      });
      this._panelSetupEl = el;
    }
    this._panelSetupEl.hass = this._hass;
    this._panelSetupEl.lovelace = this._lovelace;
    this._panelSetupEl.config = this._config;
    host.replaceChildren(this._panelSetupEl);
  }
}

if (!customElements.get('weather-scenery-card-editor')) {
  customElements.define('weather-scenery-card-editor', WeatherSceneryCardEditor);
}
