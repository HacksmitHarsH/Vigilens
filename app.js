/**
 * Vigilens — Shared Application JavaScript (app.js)
 * Vanilla ES6+ · No framework dependencies
 */

"use strict";

// ═══════════════════════════════════════════════════════════════
// CONFIGURATION
// ═══════════════════════════════════════════════════════════════
const VG_CONFIG = {
  API_BASE: 'http://localhost:8000',
  TOKEN_KEY: 'vg_auth_token',
  VERSION: '1.0.0',
  WATER_GOAL_ML: 2500,
  CALORIE_GOAL: 2000,
};

// ═══════════════════════════════════════════════════════════════
// AUTH TOKEN HELPERS
// ═══════════════════════════════════════════════════════════════
const Auth = {
  getToken: () => sessionStorage.getItem(VG_CONFIG.TOKEN_KEY),
  setToken: (t) => sessionStorage.setItem(VG_CONFIG.TOKEN_KEY, t),
  clearToken: () => sessionStorage.removeItem(VG_CONFIG.TOKEN_KEY),
  isLoggedIn: () => !!sessionStorage.getItem(VG_CONFIG.TOKEN_KEY),

  /** Guard: redirect to login if not authenticated */
  requireAuth() {
    if (!this.isLoggedIn()) {
      window.location.href = 'index.html';
      return false;
    }
    return true;
  }
};

// ═══════════════════════════════════════════════════════════════
// API LAYER — wraps fetch() with JWT auth headers
// ═══════════════════════════════════════════════════════════════
const API = {
  async request(method, endpoint, body = null) {
    const headers = {
      'Content-Type': 'application/json',
      ...(Auth.getToken() ? { Authorization: `Bearer ${Auth.getToken()}` } : {})
    };
    const options = { method, headers };
    if (body && method !== 'GET') options.body = JSON.stringify(body);

    try {
      const res = await fetch(`${VG_CONFIG.API_BASE}${endpoint}`, options);

      if (res.status === 401) { Auth.clearToken(); window.location.href = 'index.html'; return; }
      if (res.status === 429) { showToast('Rate limit reached. Please wait and try again.', 'warn'); return null; }
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: `HTTP Error ${res.status}` }));
        throw new Error(err.detail || 'Unknown API error');
      }
      return await res.json();
    } catch (err) {
      if (err.name === 'TypeError') {
        // Network error — likely backend not running
        console.warn('[Vigilens] Backend not reachable. Running in demo mode.');
        return null;
      }
      throw err;
    }
  },

  get:    (ep)         => API.request('GET', ep),
  post:   (ep, body)   => API.request('POST', ep, body),
  put:    (ep, body)   => API.request('PUT', ep, body),
  delete: (ep)         => API.request('DELETE', ep),

  // ── Auth endpoints ──────────────────────────────────────────
  async login(email, password) {
    const data = await this.post('/api/auth/login', { email, password });
    if (data?.access_token) Auth.setToken(data.access_token);
    return data;
  },

  async signup(full_name, email, password) {
    const data = await this.post('/api/auth/signup', { full_name, email, password });
    if (data?.access_token) Auth.setToken(data.access_token);
    return data;
  },

  async deleteAccount(password) {
    return this.post('/api/account/delete', { password });
  },

  // ── Vitals endpoints ────────────────────────────────────────
  async getVitals(days = 7) {
    return this.get(`/api/vitals?days=${days}`);
  },

  async postVital(type, value, context = null) {
    return this.post('/api/vitals', { type, value, context, timestamp: new Date().toISOString() });
  },

  // ── Tracking endpoints ──────────────────────────────────────
  async postWorkout(payload) {
    return this.post('/api/tracking/workout', payload);
  },

  async postFood(payload) {
    return this.post('/api/tracking/food', payload);
  },

  async postWater(ml) {
    return this.post('/api/tracking/water', { volume_ml: ml, timestamp: new Date().toISOString() });
  },

  // ── Medical upload ──────────────────────────────────────────
  async uploadMedicalReport(file) {
    const formData = new FormData();
    formData.append('file', file);
    const token = Auth.getToken();
    const res = await fetch(`${VG_CONFIG.API_BASE}/api/medical/upload`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || 'Upload failed');
    return res.json();
  },

  // ── Navigation telemetry ────────────────────────────────────
  async logNavigation(route) {
    return this.post('/api/telemetry/navigation', { route, timestamp: new Date().toISOString() });
  },

  async getTopRoutes(limit = 3) {
    return this.get(`/api/telemetry/top-routes?limit=${limit}`);
  }
};

// ═══════════════════════════════════════════════════════════════
// TOAST NOTIFICATION SYSTEM
// ═══════════════════════════════════════════════════════════════
let _toastId = 0;

const TOAST_ICONS = {
  error:   'x-circle',
  success: 'check-circle-2',
  warn:    'alert-triangle',
  info:    'info',
};

const TOAST_COLORS = {
  error:   'rgba(255,107,107,0.4)',
  success: 'rgba(0,255,179,0.4)',
  warn:    'rgba(255,179,71,0.4)',
  info:    'rgba(0,212,255,0.4)',
};

const TOAST_ICON_COLORS = {
  error: '#FF6B6B', success: '#00FFB3', warn: '#FFB347', info: '#00D4FF'
};

/**
 * Show a toast notification.
 * @param {string} message - The toast message.
 * @param {'error'|'success'|'warn'|'info'} type - Toast type.
 * @param {number} duration - Auto-dismiss duration in ms (0 = manual).
 */
function showToast(message, type = 'error', duration = 4000) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const id = `toast-${++_toastId}`;
  const toast = document.createElement('div');
  toast.id = id;
  toast.className = `toast toast-${type}`;
  toast.setAttribute('role', 'alert');
  toast.style.borderColor = TOAST_COLORS[type] || TOAST_COLORS.error;

  toast.innerHTML = `
    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="${TOAST_ICON_COLORS[type]}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="toast-icon" aria-hidden="true">
      ${_toastSvgPath(type)}
    </svg>
    <span class="toast-msg">${_escapeHtml(message)}</span>
    <button onclick="dismissToast('${id}')" aria-label="Dismiss notification" style="background:none;border:none;cursor:pointer;color:var(--text-secondary);margin-left:auto;padding:0;display:flex;">
      <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
    </button>
  `;

  container.appendChild(toast);
  if (duration > 0) setTimeout(() => dismissToast(id), duration);
}

function dismissToast(id) {
  const t = document.getElementById(id);
  if (!t) return;
  t.classList.add('out');
  setTimeout(() => t?.remove(), 320);
}

function _toastSvgPath(type) {
  const paths = {
    error:   '<circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>',
    success: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
    warn:    '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    info:    '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
  };
  return paths[type] || paths.info;
}

function _escapeHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ═══════════════════════════════════════════════════════════════
// RATE LIMITER (client-side brute force protection)
// ═══════════════════════════════════════════════════════════════
const RateLimiter = {
  _store: {},

  check(key, maxAttempts = 5, windowMs = 30000) {
    const now = Date.now();
    if (!this._store[key]) this._store[key] = { count: 0, resetAt: now + windowMs };
    if (now > this._store[key].resetAt) { this._store[key] = { count: 0, resetAt: now + windowMs }; }
    this._store[key].count++;

    if (this._store[key].count > maxAttempts) {
      const waitSecs = Math.ceil((this._store[key].resetAt - now) / 1000);
      showToast(`429 Too Many Requests — retry in ${waitSecs}s.`, 'warn');
      return false;
    }
    return true;
  },

  reset(key) { delete this._store[key]; }
};

// ═══════════════════════════════════════════════════════════════
// NAVIGATION TELEMETRY (client-side, syncs to server if available)
// ═══════════════════════════════════════════════════════════════
const Telemetry = {
  _key: 'vg_nav_telemetry',
  _data: null,

  _load() {
    if (!this._data) {
      try { this._data = JSON.parse(localStorage.getItem(this._key) || '{}'); }
      catch { this._data = {}; }
    }
    return this._data;
  },

  _save() { localStorage.setItem(this._key, JSON.stringify(this._data)); },

  track(route) {
    this._load();
    this._data[route] = (this._data[route] || 0) + 1;
    this._save();
    // Non-blocking server sync
    API.logNavigation(route).catch(() => {});
  },

  getTopRoutes(n = 3) {
    return Object.entries(this._load())
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([route, count]) => ({ route, count }));
  },

  reset() { this._data = {}; this._save(); }
};

// ═══════════════════════════════════════════════════════════════
// CALORIE ESTIMATION ENGINE
// ═══════════════════════════════════════════════════════════════
const CalorieEngine = {
  // MET values × body weight (70kg default)
  MET: {
    running: 9.8, cycling: 7.5, swimming: 8.3,
    weightlifting: 5.0, yoga: 3.0, hiit: 11.0,
    walking: 4.5, other: 5.0,
  },
  INTENSITY_MULT: { low: 0.7, moderate: 1.0, high: 1.3, max: 1.5 },

  estimate(activityType, durationMin, intensity = 'moderate', weightKg = 70) {
    const met = this.MET[activityType] || 5.0;
    const mult = this.INTENSITY_MULT[intensity] || 1.0;
    return Math.round(met * mult * (durationMin / 60) * weightKg);
  }
};

// ═══════════════════════════════════════════════════════════════
// WATER RING RENDERER
// ═══════════════════════════════════════════════════════════════
function updateWaterRing(totalMl, goalMl = VG_CONFIG.WATER_GOAL_ML) {
  const pct = Math.min(totalMl / goalMl, 1);
  const r = 50, circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - pct);

  const circle = document.getElementById('water-ring-circle');
  if (circle) {
    circle.style.strokeDasharray = circumference;
    circle.style.strokeDashoffset = offset;
  }
  const rv = document.getElementById('water-ring-val');
  if (rv) rv.textContent = Math.round(pct * 100) + '%';

  const tv = document.getElementById('water-total-ml');
  if (tv) tv.textContent = totalMl + ' ml';

  const rem = document.getElementById('water-remaining');
  if (rem) rem.textContent = Math.max(goalMl - totalMl, 0) + ' ml remaining';
}

// ═══════════════════════════════════════════════════════════════
// DATE / TIME HELPERS
// ═══════════════════════════════════════════════════════════════
const DateUtils = {
  today: () => new Date().toISOString().split('T')[0],
  timeNow: () => new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),

  friendlyDate(iso) {
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  },

  daysAgo(n) {
    const d = new Date(); d.setDate(d.getDate() - n);
    return d.toISOString().split('T')[0];
  }
};

// ═══════════════════════════════════════════════════════════════
// ROLLING AVERAGE CALCULATOR
// ═══════════════════════════════════════════════════════════════
function rollingAverage(values) {
  if (!values || !values.length) return 0;
  const sum = values.reduce((s, v) => s + (parseFloat(v) || 0), 0);
  return parseFloat((sum / values.length).toFixed(2));
}

// ═══════════════════════════════════════════════════════════════
// MACRO DATABASE (mock nutrition API)
// ═══════════════════════════════════════════════════════════════
const NutritionDB = {
  data: {
    'brown rice':       { cal: 130, protein: 2.7,  carbs: 28,   fat: 0.9, fiber: 1.8 },
    'white rice':       { cal: 130, protein: 2.4,  carbs: 28.2, fat: 0.3, fiber: 0.4 },
    'chicken breast':   { cal: 165, protein: 31,   carbs: 0,    fat: 3.6, fiber: 0   },
    'oatmeal':          { cal: 71,  protein: 2.5,  carbs: 12,   fat: 1.4, fiber: 1.7 },
    'banana':           { cal: 89,  protein: 1.1,  carbs: 23,   fat: 0.3, fiber: 2.6 },
    'eggs':             { cal: 155, protein: 13,   carbs: 1.1,  fat: 11,  fiber: 0   },
    'salad':            { cal: 20,  protein: 1.5,  carbs: 3.5,  fat: 0.3, fiber: 2   },
    'milk':             { cal: 42,  protein: 3.4,  carbs: 5,    fat: 1,   fiber: 0   },
    'almonds':          { cal: 579, protein: 21,   carbs: 22,   fat: 50,  fiber: 12  },
    'salmon':           { cal: 208, protein: 20,   carbs: 0,    fat: 13,  fiber: 0   },
    'broccoli':         { cal: 34,  protein: 2.8,  carbs: 7,    fat: 0.4, fiber: 2.6 },
    'sweet potato':     { cal: 86,  protein: 1.6,  carbs: 20,   fat: 0.1, fiber: 3   },
    'greek yogurt':     { cal: 59,  protein: 10,   carbs: 3.6,  fat: 0.4, fiber: 0   },
    'whole wheat bread':{ cal: 247, protein: 13,   carbs: 41,   fat: 4.2, fiber: 7   },
    'avocado':          { cal: 160, protein: 2,    carbs: 9,    fat: 15,  fiber: 7   },
    'apple':            { cal: 52,  protein: 0.3,  carbs: 14,   fat: 0.2, fiber: 2.4 },
  },

  lookup(name, quantityG = 100) {
    const key = name.toLowerCase().trim();
    const base = this.data[key] || { cal: 50, protein: 2, carbs: 8, fat: 1.5, fiber: 1 };
    const scale = quantityG / 100;
    return {
      cal:     Math.round(base.cal     * scale),
      protein: Math.round(base.protein * scale * 10) / 10,
      carbs:   Math.round(base.carbs   * scale * 10) / 10,
      fat:     Math.round(base.fat     * scale * 10) / 10,
      fiber:   Math.round(base.fiber   * scale * 10) / 10,
    };
  }
};

// ═══════════════════════════════════════════════════════════════
// CHART FACTORY — returns default Chart.js config for Vigilens
// ═══════════════════════════════════════════════════════════════
function createChartConfig(type, labels, datasets, extraOptions = {}) {
  return {
    type,
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0F1D35',
          borderColor: 'rgba(0,212,255,0.3)',
          borderWidth: 1,
          titleColor: '#E8F4FD',
          bodyColor: '#7A9CC4',
          padding: 10,
          cornerRadius: 8,
        }
      },
      scales: {
        x: {
          grid: { color: 'rgba(0,212,255,0.05)', drawBorder: false },
          ticks: { font: { family: 'Space Mono', size: 10 }, color: '#7A9CC4' }
        },
        y: {
          grid: { color: 'rgba(0,212,255,0.05)', drawBorder: false },
          ticks: { font: { family: 'Space Mono', size: 10 }, color: '#7A9CC4' }
        }
      },
      elements: { point: { radius: 4, hoverRadius: 6, borderWidth: 2 }, line: { tension: 0.4 } },
      animation: { duration: 800, easing: 'easeInOutQuart' },
      ...extraOptions,
    }
  };
}

// ═══════════════════════════════════════════════════════════════
// PASSWORD VALIDATION
// ═══════════════════════════════════════════════════════════════
const PasswordValidator = {
  check(pwd) {
    return {
      length:   pwd.length >= 8,
      number:   /\d/.test(pwd),
      symbol:   /[^a-zA-Z0-9]/.test(pwd),
      upper:    /[A-Z]/.test(pwd),
    };
  },

  score(pwd) {
    return Object.values(this.check(pwd)).filter(Boolean).length;
  },

  isStrong(pwd) {
    return this.score(pwd) >= 3;
  },

  label(score) {
    return ['', 'Very Weak', 'Fair', 'Good', 'Strong'][score] || 'Enter password';
  }
};

// ═══════════════════════════════════════════════════════════════
// LOCAL STATE PERSISTENCE
// ═══════════════════════════════════════════════════════════════
const Store = {
  _key: 'vg_state_v2',

  get() {
    try { return JSON.parse(localStorage.getItem(this._key) || '{}'); }
    catch { return {}; }
  },

  set(data) {
    try { localStorage.setItem(this._key, JSON.stringify(data)); }
    catch (e) { console.warn('[Vigilens] Storage full:', e); }
  },

  merge(partial) {
    this.set({ ...this.get(), ...partial });
  },

  clear() { localStorage.removeItem(this._key); }
};

// ═══════════════════════════════════════════════════════════════
// BIOMARKER STATUS CLASSIFIER
// ═══════════════════════════════════════════════════════════════
const BiomarkerClassifier = {
  ranges: {
    'LDL Cholesterol':  { optimal: [0, 100],   borderline: [100, 129], high: [130, 999], unit: 'mg/dL' },
    'HDL Cholesterol':  { low: [0, 40],        normal: [40, 999],                        unit: 'mg/dL' },
    'Triglycerides':    { normal: [0, 150],    borderline: [150, 199], high: [200, 999], unit: 'mg/dL' },
    'HbA1c':            { normal: [0, 5.7],    prediabetic: [5.7, 6.4], diabetic: [6.5, 999], unit: '%' },
    'Fasting Glucose':  { normal: [70, 99],    prediabetic: [100, 125], diabetic: [126, 999], unit: 'mg/dL' },
  },

  classify(name, value) {
    const r = this.ranges[name];
    if (!r) return { status: 'normal', label: 'Within Range' };
    const v = parseFloat(value);
    if (name === 'LDL Cholesterol') {
      if (v < 100) return { status: 'normal', label: 'Optimal' };
      if (v < 130) return { status: 'borderline', label: 'Borderline High' };
      return { status: 'high', label: 'High' };
    }
    if (name === 'HbA1c') {
      if (v < 5.7) return { status: 'normal', label: 'Normal' };
      if (v < 6.5) return { status: 'borderline', label: 'Pre-diabetic' };
      return { status: 'high', label: 'Diabetic Range' };
    }
    return { status: 'normal', label: 'Within Range' };
  }
};

// ═══════════════════════════════════════════════════════════════
// THEME MANAGEMENT (dark/light)
// ═══════════════════════════════════════════════════════════════
const Theme = {
  _key: 'vg_theme',

  get() {
    const stored = localStorage.getItem(this._key);
    if (stored) return stored;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  },

  set(mode) {
    localStorage.setItem(this._key, mode);
    document.documentElement.setAttribute('data-theme', mode);
    document.documentElement.classList.toggle('dark', mode === 'dark');
    document.documentElement.classList.toggle('light', mode === 'light');
  },

  toggle() {
    const current = this.get();
    this.set(current === 'dark' ? 'light' : 'dark');
  },

  init() {
    this.set(this.get());
    // Watch system preference
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
      if (!localStorage.getItem(this._key)) this.set(e.matches ? 'dark' : 'light');
    });
  }
};

// ═══════════════════════════════════════════════════════════════
// ACCESSIBILITY HELPERS
// ═══════════════════════════════════════════════════════════════
const A11y = {
  /** Trap focus within a modal element */
  trapFocus(el) {
    const focusable = el.querySelectorAll('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])');
    if (!focusable.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      if (e.shiftKey) { if (document.activeElement === first) { e.preventDefault(); last.focus(); } }
      else { if (document.activeElement === last) { e.preventDefault(); first.focus(); } }
    });
    first.focus();
  },

  /** Announce message to screen readers */
  announce(msg) {
    const region = document.getElementById('sr-announcer') || (() => {
      const el = document.createElement('div');
      el.id = 'sr-announcer'; el.setAttribute('aria-live', 'polite');
      el.setAttribute('aria-atomic', 'true');
      Object.assign(el.style, { position:'absolute', left:'-9999px', width:'1px', height:'1px', overflow:'hidden' });
      document.body.appendChild(el);
      return el;
    })();
    region.textContent = '';
    requestAnimationFrame(() => { region.textContent = msg; });
  }
};

// ═══════════════════════════════════════════════════════════════
// INIT — runs when DOM is ready if not on a specific page
// ═══════════════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
  Theme.init();
  // Expose globals for inline handlers
  window.showToast   = showToast;
  window.dismissToast = dismissToast;
  window.Auth        = Auth;
  window.API         = API;
  window.Telemetry   = Telemetry;
  window.Store       = Store;
  window.DateUtils   = DateUtils;
  window.rollingAverage = rollingAverage;
  window.NutritionDB = NutritionDB;
  window.CalorieEngine = CalorieEngine;
  window.BiomarkerClassifier = BiomarkerClassifier;
  window.Theme       = Theme;
  window.A11y        = A11y;
  window.PasswordValidator = PasswordValidator;
  window.VG_CONFIG   = VG_CONFIG;
});
