function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function genPassword(len = 16) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const arr = new Uint32Array(len);
  (window.crypto || self.crypto).getRandomValues(arr);
  let out = '';
  for (let i = 0; i < len; i += 1) {
    out += chars[arr[i] % chars.length];
  }
  return out;
}

function slugifyUser(s) {
  const clean = String(s || 'panel')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const base = clean || 'wall';
  return base.endsWith('_panel') ? base : `${base}_panel`;
}

function titleCasePanel(s) {
  const raw = String(s || 'Wall')
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
  const base = raw || 'Wall';
  return /\bpanel$/i.test(base) ? base : `${base} Panel`;
}

class WeatherSceneryPanelSetup extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._hass = null;
    this._config = {};
    this._lovelace = null;
    this._authUsers = [];
    this._dashConfig = null;
    this._resources = [];
    this._loading = false;
    this._busy = false;
    this._statusMsg = '';
    this._statusErr = '';
    this._createdCreds = null;
    this._draftName = '';
    this._draftUser = '';
    this._draftPass = genPassword(16);
    this._draftLocalOnly = true;
    this._draftLockView = true;
    this._draftKiosk = true;
    this._loadedOnce = false;
    this._lastHealthAt = 0;
    this._cacheCount = 0;
    this._caching = false;
  }

  _upgradeProperty(prop) {
    if (Object.prototype.hasOwnProperty.call(this, prop)) {
      const val = this[prop];
      delete this[prop];
      this[prop] = val;
    }
  }

  connectedCallback() {
    this._upgradeProperty('hass');
    this._upgradeProperty('config');
    this._upgradeProperty('lovelace');
    this._render();
    if (this._hass && !this._loadedOnce) {
      this._refreshRemote();
    }
  }

  set config(cfg) {
    this._config = cfg || {};
    this._render();
  }

  set lovelace(ll) {
    this._lovelace = ll || null;
  }

  set hass(h) {
    const first = !this._hass;
    this._hass = h;
    if (first && this.isConnected) {
      this._refreshRemote();
    } else if (this.isConnected) {
      this._updateLiveHealthOnly();
    }
  }

  _ps() {
    return this._config?.panel_setup || {};
  }

  _detectContext() {
    const p = window.location?.pathname || '/';
    const parts = p.split('/').filter(Boolean);
    const urlPath = parts[0] || 'lovelace';
    const viewPath = parts[1] || '';
    const views = Array.isArray(this._dashConfig?.views) ? this._dashConfig.views : [];
    const viewIdx = Math.max(0, views.findIndex((v) => v?.path && v.path === viewPath));
    const view = views[viewIdx] || views[0] || null;
    const roomLabel = view?.title || viewPath || 'Lounge';
    if (!this._draftName) this._draftName = titleCasePanel(roomLabel);
    if (!this._draftUser) this._draftUser = slugifyUser(viewPath || roomLabel);
    return {
      pathname: p,
      urlPath,
      wsUrlPath: urlPath === 'lovelace' ? null : urlPath,
      viewPath,
      views,
      viewIdx,
      view,
      roomLabel,
    };
  }

  _emitSetup(patch) {
    const prev = this._ps();
    const next = { ...prev, ...patch };
    Object.keys(next).forEach((k) => {
      if (next[k] === '' || next[k] === undefined || next[k] === null) delete next[k];
    });
    this._config = { ...(this._config || {}), panel_setup: next };
    this.dispatchEvent(new CustomEvent('panel-setup-changed', {
      detail: { panel_setup: next },
      bubbles: true,
      composed: true,
    }));
    this._render();
  }

  async _refreshRemote() {
    const h = this._hass;
    if (!h?.callWS) return;
    this._loading = true;
    this._statusErr = '';
    this._render();
    try {
      const { wsUrlPath } = this._detectContext();
      const jobs = [
        h.callWS({ type: 'lovelace/config', url_path: wsUrlPath }).catch(() => null),
        h.callWS({ type: 'lovelace/resources' }).catch(() => []),
      ];
      if (h.user?.is_admin) {
        jobs.push(h.callWS({ type: 'config/auth/list' }).catch(() => []));
      }
      const [dashCfg, resources, authList] = await Promise.all(jobs);
      this._dashConfig = dashCfg;
      this._resources = Array.isArray(resources) ? resources : [];
      if (Array.isArray(authList)) this._authUsers = authList;
      if ('caches' in window) {
        const cache = await caches.open('weather-scenery-pack-v2').catch(() => null);
        this._cacheCount = cache ? (await cache.keys()).length : 0;
      }
      this._loadedOnce = true;
    } catch (err) {
      this._statusErr = err?.message || String(err);
    } finally {
      this._loading = false;
      this._render();
    }
  }

  _discoverDevices() {
    const h = this._hass;
    const states = h?.states || {};
    const slugs = new Set();
    Object.keys(h?.services?.notify || {}).forEach((k) => {
      if (k.startsWith('mobile_app_')) slugs.add(k.slice('mobile_app_'.length));
    });
    Object.keys(states).forEach((eid) => {
      const m = eid.match(/^(?:sensor|binary_sensor)\.(.+?)_(?:app_importance|interactive)$/);
      if (m) slugs.add(m[1]);
    });
    return [...slugs]
      .map((slug) => {
        const dtName = states[`device_tracker.${slug}`]?.attributes?.friendly_name;
        const impName = states[`sensor.${slug}_app_importance`]?.attributes?.friendly_name;
        const label = dtName || (impName ? impName.replace(/\s+App Importance$/i, '') : '') || slug;
        return { slug, svc: `mobile_app_${slug}`, label };
      })
      .sort((a, b) => a.label.localeCompare(b.label));
  }

  async _createUserAndApply() {
    const h = this._hass;
    if (!h?.user?.is_admin || this._busy) return;
    const name = this._draftName.trim();
    const username = this._draftUser.trim().toLowerCase();
    const password = this._draftPass;
    if (!name || !username || password.length < 8) {
      this._statusErr = 'Display name, username, and an 8+ char password are required.';
      this._render();
      return;
    }

    this._busy = true;
    this._statusErr = '';
    this._statusMsg = '';
    this._render();

    let createdUserId = '';
    try {
      const created = await h.callWS({
        type: 'config/auth/create',
        name,
        group_ids: ['system-users'],
        local_only: Boolean(this._draftLocalOnly),
      });
      createdUserId = created?.user?.id || '';
      if (!createdUserId) throw new Error('User creation succeeded without a user ID.');

      await h.callWS({
        type: 'config/auth_provider/homeassistant/create',
        user_id: createdUserId,
        username,
        password,
      });

      this._createdCreds = { name, username, password, userId: createdUserId };

      if (this._draftLockView || this._draftKiosk) {
        await this._applyViewAndKiosk(createdUserId, {
          lockView: this._draftLockView,
          enableKiosk: this._draftKiosk,
        });
      }

      this._emitSetup({
        user_id: createdUserId,
        auto_pin_default_panel: true,
      });
      this._statusMsg = `Created non-admin user "${name}" (${username}) and linked it to this view.`;
      await this._refreshRemote();
    } catch (err) {
      this._statusErr = createdUserId
        ? `User "${name}" was created, but login/dashboard setup failed: ${err?.message || err}`
        : (err?.message || String(err));
    } finally {
      this._busy = false;
      this._render();
    }
  }

  async _applyViewAndKiosk(targetUserId, { lockView = true, enableKiosk = true } = {}) {
    const h = this._hass;
    const { wsUrlPath, viewPath } = this._detectContext();
    const freshCfg = await h.callWS({ type: 'lovelace/config', url_path: wsUrlPath, force: true });
    if (!freshCfg || !Array.isArray(freshCfg.views)) {
      throw new Error('Could not load dashboard config to update visibility.');
    }
    const cfg = JSON.parse(JSON.stringify(freshCfg));
    if (lockView && targetUserId) {
      if (!this._authUsers.length) {
        this._authUsers = await h.callWS({ type: 'config/auth/list' }).catch(() => []);
      }
      const adminIds = this._authUsers
        .filter((u) => u.is_active && (u.group_ids || []).includes('system-admin'))
        .map((u) => u.id);
      const allowed = [...new Set([...adminIds, targetUserId])];
      let idx = cfg.views.findIndex((v) => v?.path && v.path === viewPath);
      if (idx < 0) idx = 0;
      if (cfg.views[idx]) {
        cfg.views[idx].visible = allowed.map((id) => ({ user: id }));
      }
    }
    if (enableKiosk) {
      cfg.kiosk_mode = {
        ...(cfg.kiosk_mode || {}),
        non_admin_settings: {
          ...(cfg.kiosk_mode?.non_admin_settings || {}),
          hide_header: true,
          hide_sidebar: true,
        },
      };
    }
    await h.callWS({ type: 'lovelace/config/save', url_path: wsUrlPath, config: cfg });
    this._dashConfig = cfg;
  }

  async _applyExistingUserLock() {
    const uid = this._ps().user_id;
    if (!uid || !this._hass?.user?.is_admin || this._busy) return;
    this._busy = true;
    this._statusErr = '';
    this._statusMsg = '';
    this._render();
    try {
      await this._applyViewAndKiosk(uid, { lockView: true, enableKiosk: this._draftKiosk });
      this._statusMsg = 'Applied View Visibility lock and kiosk_mode settings to this dashboard.';
      await this._refreshRemote();
    } catch (err) {
      this._statusErr = err?.message || String(err);
    } finally {
      this._busy = false;
      this._render();
    }
  }

  _computeChecks() {
    const h = this._hass;
    const ps = this._ps();
    const { view } = this._detectContext();
    const slug = ps.device_slug || '';
    const states = h?.states || {};

    const nonAdmins = this._authUsers.filter(
      (u) => !u.system_generated && !(u.group_ids || []).includes('system-admin')
    );
    const linkedUser = nonAdmins.find((u) => u.id === ps.user_id) || null;

    const admins = new Set(
      this._authUsers.filter((u) => (u.group_ids || []).includes('system-admin')).map((u) => u.id)
    );
    const visibleList = Array.isArray(view?.visible) ? view.visible : null;
    const viewHasUser = Boolean(visibleList && ps.user_id && visibleList.some((v) => v?.user === ps.user_id));
    const viewOnlyExpected = Boolean(
      visibleList && visibleList.every((v) => v?.user && (v.user === ps.user_id || admins.has(v.user)))
    );
    const viewLockedOk = Boolean(viewHasUser && viewOnlyExpected);

    const hasKioskRes = this._resources.some((r) => String(r?.url || '').includes('kiosk-mode'));
    const kioskCfg = this._dashConfig?.kiosk_mode?.non_admin_settings || {};
    const kioskConfigured = Boolean(kioskCfg.hide_header && kioskCfg.hide_sidebar);

    const autoPinOk = ps.auto_pin_default_panel !== false;
    const hasNotify = Boolean(slug && h?.services?.notify?.[`mobile_app_${slug}`]);
    const cacheOk = this._cacheCount >= 40;

    const impSt = slug ? states[`sensor.${slug}_app_importance`]?.state : null;
    const intSt = slug ? states[`binary_sensor.${slug}_interactive`]?.state : null;
    const dozeSt = slug ? states[`binary_sensor.${slug}_doze_mode`]?.state : null;
    const pwrSt = slug ? states[`binary_sensor.${slug}_power_save`]?.state : null;
    const briSt = slug ? states[`sensor.${slug}_screen_brightness`]?.state : null;
    const tmoSt = slug ? states[`sensor.${slug}_screen_off_timeout`]?.state : null;
    const lastAppSt = slug ? states[`sensor.${slug}_last_used_app`]?.state : null;
    const wifiSigSt = slug ? states[`sensor.${slug}_wi_fi_signal_strength`]?.state : null;

    const checks = [
      {
        label: 'Dedicated non-admin panel user',
        level: linkedUser ? (linkedUser.is_active ? 'ok' : 'warn') : (ps.user_id ? 'warn' : 'todo'),
        detail: linkedUser
          ? `${linkedUser.name} (${linkedUser.local_only ? 'local only' : 'remote allowed'})`
          : (h?.user?.is_admin ? 'Create or pick a non-admin panel user above.' : 'Visible to admins only.'),
      },
      {
        label: 'Room view visibility locked',
        level: viewLockedOk ? 'ok' : 'todo',
        detail: viewLockedOk
          ? `Restricted to Admins + ${linkedUser?.name || 'panel user'}`
          : (visibleList ? 'Visibility does not match linked panel user.' : 'Currently visible to all users.'),
      },
      {
        label: 'Kiosk Mode (non-admin hide header & sidebar)',
        level: hasKioskRes && kioskConfigured ? 'ok' : (hasKioskRes || kioskConfigured ? 'warn' : 'todo'),
        detail: hasKioskRes && kioskConfigured
          ? 'kiosk-mode resource installed & non_admin_settings active'
          : (!hasKioskRes ? 'Install kiosk-mode via HACS to auto-hide sidebar/header.' : 'kiosk_mode.non_admin_settings not set yet.'),
      },
      {
        label: 'Auto-pin dashboard default on panel sign-in',
        level: autoPinOk && ps.user_id ? 'ok' : 'todo',
        detail: autoPinOk && ps.user_id
          ? 'Will call frontend/set_user_data automatically when panel user loads this card.'
          : 'Requires auto-pin enabled and a linked panel user.',
      },
      {
        label: 'Offline scenery cache',
        level: cacheOk ? 'ok' : 'info',
        detail: cacheOk
          ? `${this._cacheCount} files cached in browser Cache Storage`
          : `${this._cacheCount} cached (use Download & Cache Pack Now or enable auto-cache)`,
      },
      {
        label: 'Companion App linked',
        level: hasNotify ? 'ok' : 'todo',
        detail: hasNotify ? `notify.mobile_app_${slug} ready` : 'Pick your Companion App device above.',
      },
      {
        label: 'HA Companion App in foreground',
        level: !slug ? 'todo' : (!impSt ? 'info' : (impSt === 'foreground' ? 'ok' : 'warn')),
        detail: !slug
          ? 'Select device first'
          : (!impSt ? 'Disabled — enable App Importance sensor in Companion App → Settings → Manage Sensors' : `State: ${impSt}`),
      },
      {
        label: 'Panel screen interactive',
        level: !slug ? 'todo' : (!intSt ? 'info' : (intSt === 'on' ? 'ok' : 'info')),
        detail: !slug
          ? 'Select device first'
          : (!intSt ? 'Disabled — enable Interactive sensor in Companion App' : (intSt === 'on' ? 'Awake (on)' : 'Asleep (off)')),
      },
    ];

    if (slug) {
      const optBits = [];
      const missingBits = [];
      if (dozeSt != null) optBits.push(`Doze: ${dozeSt}`); else missingBits.push('Doze Mode');
      if (pwrSt != null) optBits.push(`Power Save: ${pwrSt}`); else missingBits.push('Power Save');
      if (briSt != null) optBits.push(`Brightness: ${briSt}`); else missingBits.push('Screen Brightness');
      if (tmoSt != null) optBits.push(`Timeout: ${tmoSt}ms`); else missingBits.push('Screen Off Timeout');
      if (lastAppSt != null) optBits.push(`Last App: ${lastAppSt}`); else missingBits.push('Last Used App');
      if (wifiSigSt != null) optBits.push(`Wi-Fi: ${wifiSigSt} dBm`); else missingBits.push('Wi-Fi Signal');
      checks.push({
        label: 'Optional Companion App sensors',
        level: optBits.length ? (dozeSt === 'on' || pwrSt === 'on' ? 'warn' : 'ok') : 'info',
        detail: optBits.length
          ? `${optBits.join(' · ')}${missingBits.length ? ` (Disabled: ${missingBits.join(', ')})` : ''}`
          : `None enabled yet (${missingBits.join(', ')})`,
      });
    }

    return { checks, impSt, hasNotify, slug };
  }

  _updateLiveHealthOnly() {
    const now = Date.now();
    if (now - this._lastHealthAt < 2000) return;
    this._lastHealthAt = now;
    const host = this.shadowRoot?.querySelector('#health-list');
    if (!host) return;
    const { checks } = this._computeChecks();
    host.innerHTML = checks.map((c) => this._renderCheckRow(c)).join('');
  }

  async _downloadOfflinePack() {
    if (this._caching || !('caches' in window)) return;
    this._caching = true;
    this._statusErr = '';
    const base = String(this._config?.asset_base || '/local/weather_scenes').replace(/\/+$/, '');
    this._statusMsg = 'Fetching manifest…';
    this._render();
    try {
      const mResp = await fetch(`${base}/manifest.json`);
      if (!mResp.ok) throw new Error(`Manifest fetch failed (${mResp.status})`);
      const m = await mResp.json();
      const moonCount = Number(m.moons?.daily_count || 30);
      const moons = Array.from({ length: moonCount }, (_, i) => `${base}/moons/daily/day_${String(i).padStart(2, '0')}.svg`);
      const urls = [
        `${base}/manifest.json`,
        `${base}/celestial/sun.svg`,
        ...(Array.isArray(m.scenes) ? m.scenes.map((s) => `${base}/${s}`) : []),
        ...Object.keys(m.trees || {}).map((t) => `${base}/trees/${t}.svg`),
        ...moons,
        ...(Array.isArray(m.effects) ? m.effects.map((e) => `${base}/effects/${e}.svg`) : []),
      ];
      const cache = await caches.open('weather-scenery-pack-v2');
      let done = 0;
      for (let i = 0; i < urls.length; i += 8) {
        await Promise.all(urls.slice(i, i + 8).map(async (u) => {
          const resp = await fetch(u);
          if (resp.ok) await cache.put(u, resp);
          done += 1;
        }));
      }
      this._cacheCount = (await cache.keys()).length;
      this._statusMsg = `Cached ${this._cacheCount} of ${urls.length} scenery pack assets offline (~0.37 MB).`;
    } catch (err) {
      this._statusErr = err?.message || String(err);
    } finally {
      this._caching = false;
      this._render();
    }
  }

  async _clearOfflinePack() {
    if (!('caches' in window)) return;
    await caches.delete('weather-scenery-pack-v2');
    this._cacheCount = 0;
    this._statusMsg = 'Cleared local offline scenery cache.';
    this._render();
  }

  _renderCheckRow(c) {
    const badges = {
      ok: ['OK', '#10b981', 'rgba(16,185,129,0.16)'],
      warn: ['Check', '#f59e0b', 'rgba(245,158,11,0.16)'],
      todo: ['Needs Setup', '#f87171', 'rgba(248,113,113,0.14)'],
      info: ['Optional', '#94a3b8', 'rgba(148,163,184,0.14)'],
    };
    const [txt, fg, bg] = badges[c.level] || badges.info;
    return `
      <div class="chk-row">
        <span class="badge" style="color:${fg};background:${bg};border-color:${fg}44;">${txt}</span>
        <div class="chk-body">
          <div class="chk-lbl">${esc(c.label)}</div>
          <div class="chk-det">${esc(c.detail)}</div>
        </div>
      </div>
    `;
  }

  async _sendTestCommand(kind) {
    const h = this._hass;
    const ps = this._ps();
    const slug = ps.device_slug;
    if (!h || !slug) return;
    this._statusErr = '';
    try {
      if (kind === 'wake') {
        await h.callService('notify', `mobile_app_${slug}`, { message: 'command_screen_on' });
        this._statusMsg = `Sent command_screen_on to mobile_app_${slug}.`;
      } else if (kind === 'nav') {
        const path = window.location?.pathname || '/wall-panels/lounge';
        await h.callService('notify', `mobile_app_${slug}`, {
          message: 'command_webview',
          data: { command: path },
        });
        this._statusMsg = `Sent command_webview (${path}) to mobile_app_${slug}.`;
      }
    } catch (err) {
      this._statusErr = err?.message || String(err);
    }
    this._render();
  }

  _render() {
    if (!this.shadowRoot) return;
    const ps = this._ps();
    const isAdmin = Boolean(this._hass?.user?.is_admin);
    const { roomLabel, urlPath, viewPath } = this._detectContext();
    const devices = this._discoverDevices();
    const nonAdmins = this._authUsers.filter(
      (u) => !u.system_generated && !(u.group_ids || []).includes('system-admin')
    );
    const { checks, impSt, hasNotify } = this._computeChecks();

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; color: var(--primary-text-color, #e2e8f0); font-family: var(--paper-font-body1_-_font-family, Roboto, sans-serif); }
        .stack { display: flex; flex-direction: column; gap: 12px; }
        .sec { border: 1px solid var(--divider-color, rgba(255,255,255,0.12)); border-radius: 12px; padding: 12px; background: var(--card-background-color, rgba(15,23,42,0.45)); }
        .sec-title { font-size: 12.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; opacity: 0.85; margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
        .row { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 8px; margin-top: 8px; }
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
        .btn {
          border: 1px solid var(--divider-color, rgba(255,255,255,0.18));
          background: transparent; color: inherit; border-radius: 8px;
          padding: 6px 10px; font-size: 12px; font-weight: 600; cursor: pointer;
        }
        .btn.primary { background: var(--primary-color, #03a9f4); border-color: var(--primary-color, #03a9f4); color: #fff; }
        .btn:disabled { opacity: 0.5; cursor: not-allowed; }
        .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; align-items: center; }
        .msg { padding: 8px 10px; border-radius: 8px; font-size: 12px; margin-top: 8px; }
        .msg.ok { background: rgba(16,185,129,0.14); border: 1px solid rgba(16,185,129,0.4); color: #6ee7b7; }
        .msg.err { background: rgba(239,68,68,0.14); border: 1px solid rgba(239,68,68,0.4); color: #fca5a5; }
        .msg.warn { background: rgba(245,158,11,0.14); border: 1px solid rgba(245,158,11,0.4); color: #fcd34d; }
        .creds { margin-top: 10px; padding: 10px; border-radius: 10px; background: rgba(56,189,248,0.12); border: 1px solid rgba(56,189,248,0.4); font-size: 12px; }
        .creds code { font-family: monospace; background: rgba(0,0,0,0.3); padding: 2px 6px; border-radius: 4px; }
        .chk-row { display: flex; align-items: flex-start; gap: 10px; padding: 6px 0; border-bottom: 1px solid rgba(255,255,255,0.06); }
        .chk-row:last-child { border-bottom: none; }
        .badge { flex-shrink: 0; font-size: 10.5px; font-weight: 700; padding: 2px 7px; border-radius: 999px; border: 1px solid transparent; margin-top: 2px; min-width: 72px; text-align: center; }
        .chk-lbl { font-size: 12.5px; font-weight: 600; }
        .chk-det { font-size: 11.5px; opacity: 0.78; margin-top: 2px; word-break: break-word; }
        .note-list { margin: 6px 0 0 16px; padding: 0; font-size: 12px; line-height: 1.5; opacity: 0.88; }
        .note-list li { margin-bottom: 5px; }
        .note-list code { font-family: monospace; background: rgba(0,0,0,0.28); padding: 1px 5px; border-radius: 4px; font-size: 11.5px; }
      </style>
      <div class="stack">
        <div class="sec">
          <div class="sec-title">
            <span>Panel Binding (${esc(urlPath)}${viewPath ? ` / ${esc(viewPath)}` : ''})</span>
            <span style="font-size:11px;opacity:0.7;">Room: ${esc(roomLabel)}</span>
          </div>
          <div class="row">
            <div class="field">
              <label>Companion App Device</label>
              <select id="ps-device">
                <option value="">-- Select Companion App device --</option>
                ${devices.map((d) => `<option value="${esc(d.slug)}" ${ps.device_slug === d.slug ? 'selected' : ''}>${esc(d.label)} (${esc(d.slug)})</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label>Linked Non-Admin Panel User</label>
              <select id="ps-user" ${!isAdmin ? 'disabled' : ''}>
                <option value="">-- Select panel user --</option>
                ${nonAdmins.map((u) => `<option value="${esc(u.id)}" ${ps.user_id === u.id ? 'selected' : ''}>${esc(u.name)}${u.local_only ? ' (local)' : ''}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="checks">
            <label class="chk">
              <input type="checkbox" id="ps-autopin" ${ps.auto_pin_default_panel !== false ? 'checked' : ''} />
              Auto-pin this dashboard as default when signed in as linked panel user
            </label>
            <label class="chk">
              <input type="checkbox" id="ps-offline" ${ps.offline_cache !== false ? 'checked' : ''} />
              Auto-cache scenery pack offline on panels (~0.37 MB)
            </label>
          </div>
          <div class="actions">
            <button type="button" class="btn" id="ps-cache-btn" ${this._caching ? 'disabled' : ''}>${this._caching ? 'Caching…' : 'Download & Cache Pack Now'}</button>
            <button type="button" class="btn" id="ps-uncache-btn" ${this._cacheCount === 0 ? 'disabled' : ''}>Clear Offline Cache</button>
          </div>
          <div style="font-size:11.5px;opacity:0.76;margin-top:6px;">Offline cache keeps all 5 visual layers working during Wi-Fi/Cloudflare hiccups or HA restarts; live light/climate control still needs HA (on NSPanel Pro, Zigbee/Matter switches remain local on the SONOFF home screen).</div>
        </div>

        ${isAdmin ? `
          <div class="sec">
            <div class="sec-title"><span>Create Dedicated Panel User & Lock View</span></div>
            <div class="row">
              <div class="field"><label>Display Name</label><input id="cu-name" value="${esc(this._draftName)}" /></div>
              <div class="field"><label>Username</label><input id="cu-user" value="${esc(this._draftUser)}" /></div>
              <div class="field"><label>Password (8+ chars)</label><input id="cu-pass" value="${esc(this._draftPass)}" /></div>
            </div>
            <div class="checks">
              <label class="chk"><input type="checkbox" id="cu-local" ${this._draftLocalOnly ? 'checked' : ''} /> Local access only</label>
              <label class="chk"><input type="checkbox" id="cu-lock" ${this._draftLockView ? 'checked' : ''} /> Lock view Visibility to Admins + this user</label>
              <label class="chk"><input type="checkbox" id="cu-kiosk" ${this._draftKiosk ? 'checked' : ''} /> Enable kiosk_mode for non-admins</label>
            </div>
            <div class="actions">
              <button type="button" class="btn primary" id="cu-create-btn" ${this._busy ? 'disabled' : ''}>${this._busy ? 'Working…' : 'Create Panel User & Apply'}</button>
              <button type="button" class="btn" id="cu-regen-btn">Regenerate Password</button>
              ${ps.user_id ? `<button type="button" class="btn" id="cu-apply-existing-btn" ${this._busy ? 'disabled' : ''}>Apply View Lock & Kiosk to Selected User</button>` : ''}
            </div>
            ${this._createdCreds ? `
              <div class="creds">
                <div><strong>Sign the panel into Home Assistant with:</strong></div>
                <div style="margin-top:4px;">User: <code>${esc(this._createdCreds.username)}</code> &nbsp; Password: <code>${esc(this._createdCreds.password)}</code> &nbsp; <button type="button" class="btn" id="copy-creds-btn">Copy</button></div>
                <div style="opacity:0.78;margin-top:4px;">On first sign-in to this view, the card pins this dashboard as default automatically.</div>
              </div>
            ` : ''}
            ${this._statusMsg ? `<div class="msg ok">${esc(this._statusMsg)}</div>` : ''}
            ${this._statusErr ? `<div class="msg err">${esc(this._statusErr)}</div>` : ''}
          </div>
        ` : ''}

        <div class="sec">
          <div class="sec-title">
            <span>Setup & Companion App Health (Live Polled)</span>
            <button type="button" class="btn" id="ps-refresh-btn" ${this._loading ? 'disabled' : ''}>${this._loading ? 'Refreshing…' : 'Refresh'}</button>
          </div>
          <div id="health-list">
            ${checks.map((c) => this._renderCheckRow(c)).join('')}
          </div>
          ${hasNotify ? `
            <div class="actions">
              <button type="button" class="btn" id="ps-wake-btn">Test Wake Screen</button>
              <button type="button" class="btn" id="ps-nav-btn">Push Current View</button>
            </div>
            ${impSt === 'foreground' ? `<div class="msg warn">Note: <code>${esc(ps.device_slug)}</code> is currently in foreground — on low-RAM Android WebViews (e.g. NSPanel Pro PX30), avoid sending <code>command_webview</code> while foreground unless testing.</div>` : ''}
          ` : ''}
        </div>

        <div class="sec">
          <div class="sec-title"><span>Manual On-Device Steps & Optional Extra HA Files</span></div>
          <div style="font-size:12px;font-weight:700;opacity:0.9;">2 On-Device Settings (cannot be polled from HA without ADB):</div>
          <ul class="note-list">
            <li><strong>Companion App Fullscreen & Keep Screen On:</strong> In the panel's HA Companion App open <em>Settings → Companion App</em> → enable <em>Fullscreen</em> (and <em>Keep Screen On</em> if not using Android screen timeout).</li>
            <li><strong>Android Default Home / Launcher App:</strong> Open <em>Android Settings → Apps → Default apps → Home app</em> and choose Home Assistant (or your kiosk launcher) so reboots open the panel directly.</li>
          </ul>
          <div style="font-size:12px;font-weight:700;opacity:0.9;margin-top:8px;">2 Optional Extra HA Files (only needed for Admin sessions or NSPanel Pro hardware wake/return):</div>
          <ul class="note-list">
            <li><code>www/lounge_panel_idle_return.js</code> via <code>configuration.yaml</code> (<code>frontend: extra_module_url:</code>) — returns an idle 480×480 panel back to its target room path after 30s even when logged in as an admin.</li>
            <li><code>automations.yaml</code> panel wake/restore automations — uses <code>notify.mobile_app_*</code> (<code>command_screen_on</code> and <code>command_webview</code> guarded by <code>app_importance != 'foreground'</code>) to wake on reboot and return from Android/SONOFF Settings.</li>
          </ul>
        </div>
      </div>
    `;

    this._bindEvents();
  }

  _bindEvents() {
    const r = this.shadowRoot;
    r.querySelector('#ps-device')?.addEventListener('change', (ev) => {
      this._emitSetup({ device_slug: ev.target.value });
    });
    r.querySelector('#ps-user')?.addEventListener('change', (ev) => {
      this._emitSetup({ user_id: ev.target.value });
    });
    r.querySelector('#ps-autopin')?.addEventListener('change', (ev) => {
      this._emitSetup({ auto_pin_default_panel: ev.target.checked });
    });
    r.querySelector('#ps-offline')?.addEventListener('change', (ev) => {
      this._emitSetup({ offline_cache: ev.target.checked });
    });
    r.querySelector('#ps-cache-btn')?.addEventListener('click', () => this._downloadOfflinePack());
    r.querySelector('#ps-uncache-btn')?.addEventListener('click', () => this._clearOfflinePack());
    r.querySelector('#cu-name')?.addEventListener('input', (ev) => { this._draftName = ev.target.value; });
    r.querySelector('#cu-user')?.addEventListener('input', (ev) => { this._draftUser = ev.target.value; });
    r.querySelector('#cu-pass')?.addEventListener('input', (ev) => { this._draftPass = ev.target.value; });
    r.querySelector('#cu-local')?.addEventListener('change', (ev) => { this._draftLocalOnly = ev.target.checked; });
    r.querySelector('#cu-lock')?.addEventListener('change', (ev) => { this._draftLockView = ev.target.checked; });
    r.querySelector('#cu-kiosk')?.addEventListener('change', (ev) => { this._draftKiosk = ev.target.checked; });
    r.querySelector('#cu-regen-btn')?.addEventListener('click', () => {
      this._draftPass = genPassword(16);
      this._render();
    });
    r.querySelector('#cu-create-btn')?.addEventListener('click', () => this._createUserAndApply());
    r.querySelector('#cu-apply-existing-btn')?.addEventListener('click', () => this._applyExistingUserLock());
    r.querySelector('#ps-refresh-btn')?.addEventListener('click', () => this._refreshRemote());
    r.querySelector('#ps-wake-btn')?.addEventListener('click', () => this._sendTestCommand('wake'));
    r.querySelector('#ps-nav-btn')?.addEventListener('click', () => this._sendTestCommand('nav'));
    r.querySelector('#copy-creds-btn')?.addEventListener('click', async () => {
      if (!this._createdCreds) return;
      const txt = `Username: ${this._createdCreds.username}\nPassword: ${this._createdCreds.password}`;
      try {
        await navigator.clipboard.writeText(txt);
        this._statusMsg = 'Credentials copied to clipboard.';
        this._render();
      } catch (_) {}
    });
  }
}

if (!customElements.get('weather-scenery-panel-setup')) {
  customElements.define('weather-scenery-panel-setup', WeatherSceneryPanelSetup);
}
