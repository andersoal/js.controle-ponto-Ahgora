// ==UserScript==
// @name         Ahgora — Painel Inteligente Local
// @namespace    https://github.com/andersoal
// @version      3.1.2
// @description  Painel com totais no calendario, logger de batidas, overlay de jornada na novabatidaonline, alarmes configuraveis, tema adaptativo e diagnostico
// @author       Jonathan Fiss, Anderson Guarnier

// @match https://mirror.app.ahgora.com.br/*
// @match https://app.ahgora.com.br/externo/mirror*
// @match https://app.ahgora.com.br/novabatidaonline*

// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addStyle
// @run-at       document-idle

// @downloadURL  https://github.com/andersoal/js.controle-ponto-Ahgora/raw/refs/heads/dev/dist/ahgora-panel.user.js
// @updateURL    https://github.com/andersoal/js.controle-ponto-Ahgora/raw/refs/heads/dev/dist/ahgora-panel.user.js

// ==/UserScript==


(() => {
  // src/core/storage-adapter.js
  var STORAGE_KEYS = Object.freeze({
    PRIVACY_HIDE: "ahgora_privacy_hide_times",
    LOGGER_ALARM_CONFIG: "ahgora_logger_alarm_v1",
    LOGGER_ALARM_FIRED: "ahgora_logger_alarm_fired_v1",
    LOGGER_GCAL_AUTOPEN: "ahgora_logger_gcal_autopen_v1",
    SHARED_TRUTH: "ahgora_shared_truth_v1",
    PREV_DAY_LAST_PUNCH: "ahgora_prev_day_last_punch_v1",
    JOURNEY_PLAN: "ahgora_journey_plan_v1",
    PANEL_POSITIONS: "ahgora_panel_positions_v1",
    BANK_GOAL: "ahgora_bank_goal_v1",
    LOCAL_DAY_PUNCHES: "ahgora_local_day_punches_v1",
    LOCAL_DAY_TYPES: "ahgora_local_day_types_v1",
    PUNCH_HISTORY: "ahgora_history_v6",
    MIRROR_DAYS: "ahgora_mirror_days_v1",
    // Resumo do plano da meta de banco de horas (Mirror → Logger).
    BANK_PLAN_SNAPSHOT: "ahgora_bank_plan_snapshot_v1",
    MIRROR_TODAY: "ahgora_mirror_today",
    MIRROR_TODAY_REF: "ahgora_mirror_today_ref",
    WEEK_BALANCE_CACHE: "ahgora_saldo_semana_anterior",
    CONFIG: "@ahgora-panel/config"
  });
  function gmGetValue(key, fallback = null) {
    if (typeof GM_getValue === "function") {
      return GM_getValue(key, fallback);
    }
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : raw;
    } catch (_) {
      return fallback;
    }
  }
  function gmSetValue(key, value) {
    if (typeof GM_setValue === "function") {
      GM_setValue(key, value);
      return;
    }
    try {
      localStorage.setItem(key, String(value));
    } catch (_) {
    }
  }
  function gmGetJson(key, fallback = null) {
    const raw = gmGetValue(key, null);
    if (raw === null) return fallback;
    try {
      return JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }
  function gmSetJson(key, value) {
    try {
      gmSetValue(key, JSON.stringify(value));
    } catch (_) {
    }
  }
  function gmOnValueChange(key, callback) {
    if (typeof GM_addValueChangeListener !== "function") return null;
    try {
      const id = GM_addValueChangeListener(key, (_name, _oldValue, newValue, remote) => {
        callback(newValue, remote);
      });
      return () => {
        if (typeof GM_removeValueChangeListener === "function") {
          GM_removeValueChangeListener(id);
        }
      };
    } catch (_) {
      return null;
    }
  }
  var CROSS_ORIGIN_DOMAIN = ".ahgora.com.br";
  var CROSS_ORIGIN_MAX_AGE = 7 * 24 * 60 * 60;
  function isCrossOriginContext() {
    if (typeof window === "undefined") return false;
    const host = window.location.hostname || "";
    return host.endsWith("ahgora.com.br");
  }
  function setCrossOriginCookie(name, value, maxAge = CROSS_ORIGIN_MAX_AGE) {
    if (!isCrossOriginContext()) return false;
    try {
      const encoded = encodeURIComponent(value);
      document.cookie = `${name}=${encoded}; domain=${CROSS_ORIGIN_DOMAIN}; path=/; max-age=${maxAge}; Secure; SameSite=None`;
      return true;
    } catch (_) {
      return false;
    }
  }
  function getCrossOriginCookie(name) {
    if (typeof document === "undefined") return null;
    try {
      const match = document.cookie.match(new RegExp("(?:^|;\\s*)" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "=([^;]*)"));
      return match ? decodeURIComponent(match[1]) : null;
    } catch (_) {
      return null;
    }
  }
  function gmSetJsonCrossOrigin(key, value, maxAge) {
    const json = JSON.stringify(value);
    gmSetJson(key, value);
    setCrossOriginCookie(key, json, maxAge);
  }
  function gmGetJsonCrossOrigin(key, fallback = null) {
    const local = gmGetJson(key, null);
    if (local !== null) return local;
    const raw = getCrossOriginCookie(key);
    if (raw === null) return fallback;
    try {
      return JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  // src/core/config.js
  var CONFIG = Object.freeze({
    VERSAO: '3.1.2',
    BUILD_DATE: "2026-07-14",
    // Constantes de tempo
    MINUTES_PER_HOUR: 60,
    MINUTES_PER_DAY: 1440,
    MS_PER_MINUTE: 6e4,
    // Limites CLT
    CARGA_DIARIA: 8 * 60,
    MAX_HORAS_DIA: 10 * 60,
    MAX_HORAS_TURNO: 6 * 60,
    QUATRO_HORAS: 4 * 60,
    INTERVALO_MINIMO: 30,
    INTERVALO_MAXIMO: 3 * 60 + 30,
    MIN_TURNO_COM_INTERVALO: 2 * 60,
    DESCANSO_MINIMO: 11 * 60,
    DESCANSO_SEMANAL: 24 * 60,
    LIMITE_ABSOLUTO_CLT: 12 * 60,
    MAX_HORA_EXTRA_SEMANAL: 10 * 60,
    // Regras de batidas
    TOLERANCIA: 10,
    MAX_BATIDAS_DIA_SEM_JUSTIFICATIVA: 4,
    MAX_BATIDAS_DIA_COM_JUSTIFICATIVA: 6,
    // Notificações / alarmes
    UPDATE_INTERVAL: 1e3,
    NOTIFICAR_ANTES: 5,
    MARGEM_AVISO_LIMITE: 30,
    LOGGER_ALARM_LEAD_OPTIONS: [1, 3, 5, 10, 15],
    LOGGER_ALARM_REPEAT: ["once", "triple", "loop"],
    // Calendário
    GCAL_USER_PATH: "0",
    GCAL_TITLE_PREFIX: "\u{1F5D3}\uFE0F Ahgora - ",
    GCAL_TIMEZONE: "America/Sao_Paulo",
    GCAL_EVENT_DURATION_MIN: 1,
    QUICK_CALENDAR_OFFSET_OPTIONS: [5, 10, 15],
    // Auto-refresh
    AUTO_REFRESH_MINUTES: 15,
    URL_REFRESH: "https://app.ahgora.com.br/externo/mirror",
    // Atalho Logger -> Mirror: /externo/index/<defaultDevice> quando a URL da batida traz o código
    URL_MIRROR_FALLBACK: "https://app.ahgora.com.br/externo/mirror",
    URL_MIRROR_DEVICE_BASE: "https://app.ahgora.com.br/externo/index/"
  });
  function parseJson(text, fallback) {
    try {
      return JSON.parse(text);
    } catch (_) {
      return fallback;
    }
  }
  var ConfigStore = {
    KEY: "@ahgora-panel/config",
    _default() {
      return {
        versao: CONFIG.VERSAO,
        tema: "auto",
        alarmeAtivo: true,
        alarmes: {
          h6: { ativo: true, canal: { visual: true, som: true, desktop: false } },
          h8: { ativo: true, canal: { visual: true, som: false, desktop: false } },
          h10: { ativo: true, canal: { visual: true, som: true, desktop: true } },
          h12: { ativo: true, canal: { visual: true, som: true, desktop: true } },
          intervalo_inicio: { ativo: false, canal: { visual: true, som: false, desktop: false } },
          intervalo_fim: { ativo: true, canal: { visual: true, som: true, desktop: true } },
          interjornada: { ativo: true, canal: { visual: true, som: false, desktop: false } },
          dsr: { ativo: true, canal: { visual: true, som: false, desktop: false } }
        },
        cardsAtivos: ["interjornada", "intrajornada", "alarme", "saldo", "historico"],
        modoZen: false,
        modoMinimalista: false,
        // Hora em feriado vale N vezes no banco (convenção da empresa).
        multFeriado: 1.4,
        // Entrada habitual: sugestão de entrada de amanhã (respeitado o descanso de 11h).
        horarioEntrada: "08:00",
        // Reload periódico da página (complemento opcional ao refresh reativo) — desligado por padrão.
        autoReloadAtivo: false,
        gcalUserPath: CONFIG.GCAL_USER_PATH,
        flags: {},
        _migrated: false
      };
    },
    get() {
      const raw = gmGetJson(this.KEY, null);
      if (!raw) return this._default();
      const defaults = this._default();
      const merged = { ...defaults, ...raw };
      if (!raw._migrated) {
        this._migrateV2(merged);
        merged._migrated = true;
        this.set(merged);
      }
      return merged;
    },
    set(config) {
      gmSetJson(this.KEY, config);
    },
    patch(patch) {
      const current = this.get();
      const merged = { ...current, ...patch };
      if (patch.alarmes) merged.alarmes = { ...current.alarmes, ...patch.alarmes };
      if (patch.cardsAtivos) merged.cardsAtivos = [...patch.cardsAtivos];
      this.set(merged);
      return merged;
    },
    _migrateV2(config) {
      try {
        const alarmConfig = parseJson(
          typeof GM_getValue === "function" ? GM_getValue("ahgora_logger_alarm_v1", "{}") : "{}",
          {}
        );
        if (alarmConfig.enabled !== void 0) {
          config.alarmeAtivo = Boolean(alarmConfig.enabled);
        }
      } catch (_) {
      }
    },
    isCardAtivo(cardId) {
      const cfg = this.get();
      if (cfg.modoZen) return false;
      if (cfg.modoMinimalista) return false;
      return cfg.cardsAtivos.includes(cardId);
    },
    isFeatureEnabled(flagId) {
      const cfg = this.get();
      return cfg.flags[flagId] !== false;
    }
  };

  // src/core/event-bus.js
  var bus = /* @__PURE__ */ (() => {
    const listeners = /* @__PURE__ */ new Map();
    function on(event, cb) {
      if (!listeners.has(event)) listeners.set(event, /* @__PURE__ */ new Set());
      listeners.get(event).add(cb);
    }
    function off(event, cb) {
      listeners.get(event)?.delete(cb);
    }
    function emit(event, payload) {
      listeners.get(event)?.forEach((cb) => {
        try {
          cb(payload);
        } catch (err) {
          console.error(`[AHGORA BUS] Erro no listener de "${event}":`, err);
        }
      });
    }
    function clear(event) {
      if (event) listeners.delete(event);
      else listeners.clear();
    }
    return { on, off, emit, clear };
  })();

  // src/core/time-utils.js
  function pad2(n) {
    return String(n).padStart(2, "0");
  }
  function toMin(s) {
    if (s === null || s === void 0) return null;
    s = String(s).trim();
    if (!s) return null;
    const neg = s.startsWith("-");
    const cleaned = s.replace(/[^0-9:]/g, "");
    const parts = cleaned.split(":");
    if (parts.length !== 2) return null;
    const [h, m] = parts.map(Number);
    if (isNaN(h) || isNaN(m)) return null;
    const value = h * 60 + m;
    return neg ? -value : value;
  }
  function fmtMin(m) {
    if (m === null || m === void 0) return "--:--";
    const neg = m < 0;
    const abs = Math.abs(Math.round(m));
    return `${neg ? "-" : ""}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
  }
  function fmtHour(m) {
    if (m === null || m === void 0) return "--:--";
    const n = (Math.round(m) % 1440 + 1440) % 1440;
    return `${pad2(Math.floor(n / 60))}:${pad2(n % 60)}`;
  }
  function nowMin() {
    const d = /* @__PURE__ */ new Date();
    return d.getHours() * 60 + d.getMinutes();
  }
  function formatDateKey(date = /* @__PURE__ */ new Date()) {
    const d = new Date(date);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }
  function startOfWeek(d) {
    const date = new Date(d);
    const day = date.getDay();
    const diff = date.getDate() - day + (day === 0 ? -6 : 1);
    return new Date(date.setDate(diff));
  }
  function sameWeek(a, b) {
    const wa = startOfWeek(a);
    const wb = startOfWeek(b);
    return wa.getFullYear() === wb.getFullYear() && wa.getMonth() === wb.getMonth() && wa.getDate() === wb.getDate();
  }
  function weekCrossesMonth(date = /* @__PURE__ */ new Date()) {
    const start = startOfWeek(date);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return start.getMonth() !== date.getMonth() || end.getMonth() !== date.getMonth();
  }
  function getWeekNumber(date) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil(((d - yearStart) / 864e5 + 1) / 7);
  }
  function calcularTrabalhado(batidas, now = nowMin()) {
    let total = 0;
    for (let i = 0; i < batidas.length; i += 2) {
      const entrada = toMin(batidas[i]);
      const saida = batidas[i + 1] ? toMin(batidas[i + 1]) : now;
      if (entrada === null || saida === null) continue;
      total += saida >= entrada ? saida - entrada : saida + 1440 - entrada;
    }
    return total;
  }
  function normalizePunchTime(value) {
    const text = String(value || "").trim();
    if (!text) return null;
    const match = text.match(/(\d{1,2}):(\d{2})/);
    if (!match) return null;
    const hh = Number(match[1]);
    const mm = Number(match[2]);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
    return `${pad2(hh)}:${pad2(mm)}`;
  }
  function escapeHtml(value) {
    return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function minuteToDate(baseDate, minute) {
    if (minute === null || minute === void 0) return null;
    const date = new Date(baseDate || /* @__PURE__ */ new Date());
    date.setHours(0, Math.round(minute), 0, 0);
    return date;
  }
  function dateParts(date) {
    return {
      yyyy: date.getFullYear(),
      mm: pad2(date.getMonth() + 1),
      dd: pad2(date.getDate()),
      hh: pad2(date.getHours()),
      min: pad2(date.getMinutes()),
      ss: pad2(date.getSeconds())
    };
  }
  function fmtGoogleCalendarDate(date) {
    const { yyyy, mm, dd, hh, min, ss } = dateParts(date);
    return `${yyyy}${mm}${dd}T${hh}${min}${ss}`;
  }

  // src/core/privacy-engine.js
  var PRIVACY_MASK = "\u2022\u2022:\u2022\u2022";
  function isPrivacyHidden() {
    return gmGetValue(STORAGE_KEYS.PRIVACY_HIDE, "false") === "true";
  }
  function setPrivacyHidden(hidden) {
    gmSetValue(STORAGE_KEYS.PRIVACY_HIDE, hidden ? "true" : "false");
    applyPrivacyState();
    bus.emit("privacy:changed", hidden);
  }
  function togglePrivacyHidden() {
    const next = !isPrivacyHidden();
    setPrivacyHidden(next);
    return next;
  }
  function applyPrivacyState() {
    document.body.classList.toggle("ahg-hide-times", isPrivacyHidden());
  }
  function privacyButtonState() {
    const hidden = isPrivacyHidden();
    return {
      title: hidden ? "Privacidade ativa \u2014 clique para desativar" : "Privacidade inativa \u2014 clique para ativar",
      pressed: hidden,
      iconName: hidden ? "eye-off" : "eye"
    };
  }
  function renderClock(m) {
    if (m === null || m === void 0) return "--:--";
    return isPrivacyHidden() ? PRIVACY_MASK : fmtHour(m);
  }
  function renderMinutes(m) {
    if (m === null || m === void 0) return "--:--";
    return isPrivacyHidden() ? PRIVACY_MASK : fmtMin(m);
  }
  function renderText(text) {
    if (text === null || text === void 0) return "";
    const safe = escapeHtml(String(text));
    return isPrivacyHidden() ? safe.replace(/\b\d{1,2}:\d{2}\b/g, PRIVACY_MASK) : safe;
  }

  // src/shared/icons.js
  var PATHS = {
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    "eye-off": '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>',
    minus: '<line x1="5" y1="12" x2="19" y2="12"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    "chevron-right": '<polyline points="9 18 15 12 9 6"/>',
    dot: '<circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/>',
    circle: '<circle cx="12" cy="12" r="7"/>',
    "circle-check": '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    "triangle-alert": '<path d="m21.73 18-8-14a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    "octagon-alert": '<polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
    pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>',
    "bar-chart": '<line x1="12" y1="20" x2="12" y2="10"/><line x1="18" y1="20" x2="18" y2="4"/><line x1="6" y1="20" x2="6" y2="16"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    hourglass: '<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 18.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/>',
    pencil: '<path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    "map-pin": '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0Z"/><circle cx="12" cy="10" r="3"/>',
    save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
    "rotate-ccw": '<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
    target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    move: '<polyline points="5 9 2 12 5 15"/><polyline points="9 5 12 2 15 5"/><polyline points="15 19 12 22 9 19"/><polyline points="19 9 22 12 19 15"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="12" y1="2" x2="12" y2="22"/>'
  };
  function icon(name, { size = 12, className = "", label = null } = {}) {
    const paths = PATHS[name];
    if (!paths) return "";
    const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"';
    return `<svg class="ahg-icon${className ? ` ${className}` : ""}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${a11y} focusable="false">${paths}</svg>`;
  }

  // src/shared/ui-components.js
  var DOCK_EDGES = ["top", "right", "left", "bottom", "top-left", "top-right", "bottom-left", "bottom-right"];
  var DOCK_LABELS = {
    top: "Topo",
    right: "Direita",
    left: "Esquerda",
    bottom: "Baixo",
    "top-left": "Topo-esquerda",
    "top-right": "Topo-direita",
    "bottom-left": "Baixo-esquerda",
    "bottom-right": "Baixo-direita"
  };
  var DOCK_CLASSES = DOCK_EDGES.map((e) => `ahg-dock-${e}`);
  var EDGE_AXES = {
    top: ["top"],
    bottom: ["bottom"],
    left: ["left"],
    right: ["right"],
    "top-left": ["top", "left"],
    "top-right": ["top", "right"],
    "bottom-left": ["bottom", "left"],
    "bottom-right": ["bottom", "right"]
  };
  var DOCK_MARGIN_PROP = { top: "marginTop", bottom: "marginBottom", left: "marginLeft", right: "marginRight" };
  var DOCK_GAP = 8;
  function readPanelPositions() {
    return gmGetJson(STORAGE_KEYS.PANEL_POSITIONS, {});
  }
  function applyDockReflow(axes, barW, barH) {
    const body = document.body;
    Object.values(DOCK_MARGIN_PROP).forEach((prop) => {
      body.style[prop] = "";
    });
    if (body.dataset.ahgReflowHeight !== void 0) {
      body.style.height = body.dataset.ahgReflowHeight;
      delete body.dataset.ahgReflowHeight;
    }
    if (!axes) return;
    const fullHeightHost = isFullHeightHost();
    let vertical = 0;
    axes.forEach((axis) => {
      const isVertical = axis === "top" || axis === "bottom";
      const size = (isVertical ? barH : barW) + DOCK_GAP;
      body.style[DOCK_MARGIN_PROP[axis]] = `${size}px`;
      if (isVertical) vertical += size;
    });
    if (vertical > 0 && fullHeightHost) {
      body.dataset.ahgReflowHeight = body.style.height || "";
      body.style.height = `calc(100vh - ${Math.round(vertical)}px)`;
    }
  }
  function isFullHeightHost() {
    const vh = window.innerHeight;
    const body = document.body;
    if (!vh || !body.offsetHeight) return false;
    return Math.abs(body.offsetHeight - vh) <= 2 && document.documentElement.scrollHeight <= vh + 2;
  }
  function savePanelPosition(key, position) {
    if (!key) return;
    const all = readPanelPositions();
    all[key] = position;
    gmSetJson(STORAGE_KEYS.PANEL_POSITIONS, all);
  }
  function applySavedPanelPosition(panel, key) {
    if (!panel || !key) return false;
    const pos = readPanelPositions()[key];
    if (!pos || typeof pos.left !== "number" || typeof pos.top !== "number") return false;
    const maxLeft = Math.max(0, window.innerWidth - (panel.offsetWidth || 280));
    const maxTop = Math.max(0, window.innerHeight - 48);
    panel.style.bottom = "auto";
    panel.style.right = "auto";
    panel.style.transform = "none";
    panel.style.left = `${Math.min(Math.max(0, pos.left), maxLeft)}px`;
    panel.style.top = `${Math.min(Math.max(0, pos.top), maxTop)}px`;
    return true;
  }
  function makePanelDraggable(panel, handleSelector, options = {}) {
    const { clampToViewport = false, persistKey = null } = options;
    if (panel._ahgDragCleanup) {
      panel._ahgDragCleanup();
    }
    const handle = (typeof handleSelector === "string" ? panel.querySelector(handleSelector) : null) || panel.querySelector(".ahg-panel-title") || panel.querySelector(".a-tit") || panel.querySelector(".ahg-pe-hdr") || panel;
    handle.style.cursor = "move";
    let dragging = false;
    let moved = false;
    let startX = 0;
    let startY = 0;
    let initialLeft = 0;
    let initialTop = 0;
    const DRAG_THRESHOLD = 4;
    function onMouseDown(e) {
      if (e.target.closest("button, input, select, a, summary, .a-x")) return;
      e.preventDefault();
      dragging = true;
      moved = false;
      startX = e.clientX;
      startY = e.clientY;
      const rect = panel.getBoundingClientRect();
      initialLeft = rect.left;
      initialTop = rect.top;
      panel.style.bottom = "auto";
      panel.style.right = "auto";
      panel.style.transform = "none";
      panel.style.left = `${initialLeft}px`;
      panel.style.top = `${initialTop}px`;
    }
    function onMouseMove(e) {
      if (!dragging) return;
      if (!moved && (Math.abs(e.clientX - startX) > DRAG_THRESHOLD || Math.abs(e.clientY - startY) > DRAG_THRESHOLD)) {
        moved = true;
      }
      let left = initialLeft + (e.clientX - startX);
      let top = initialTop + (e.clientY - startY);
      if (clampToViewport) {
        left = Math.max(0, left);
        top = Math.max(0, top);
        const maxLeft = window.innerWidth - (panel.offsetWidth || 280);
        const maxTop = window.innerHeight - (panel.offsetHeight || 100);
        left = Math.min(maxLeft, left);
        top = Math.min(maxTop, top);
      }
      panel.style.bottom = "auto";
      panel.style.right = "auto";
      panel.style.left = `${left}px`;
      panel.style.top = `${top}px`;
    }
    function onMouseUp() {
      if (dragging && persistKey) {
        const rect = panel.getBoundingClientRect();
        savePanelPosition(persistKey, { left: rect.left, top: rect.top });
      }
      if (dragging && moved) panel._ahgJustDragged = true;
      dragging = false;
    }
    handle.addEventListener("mousedown", onMouseDown);
    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
    const cleanup = () => {
      handle.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
    };
    panel._ahgDragCleanup = cleanup;
    return cleanup;
  }
  function makeDraggable(element, handleSelector = null) {
    return makePanelDraggable(element, handleSelector, { clampToViewport: true });
  }
  function getDockEdge(key) {
    if (!key) return null;
    const edge = readPanelPositions()[key]?.dockEdge;
    return DOCK_EDGES.includes(edge) ? edge : null;
  }
  function setDockEdge(key, edge) {
    if (!key) return;
    const all = readPanelPositions();
    all[key] = { ...all[key], dockEdge: DOCK_EDGES.includes(edge) ? edge : null };
    gmSetJson(STORAGE_KEYS.PANEL_POSITIONS, all);
  }
  function getDockMini(key) {
    if (!key) return false;
    return !!readPanelPositions()[key]?.mini;
  }
  function setDockMini(key, mini) {
    if (!key) return;
    const all = readPanelPositions();
    all[key] = { ...all[key], mini: !!mini };
    gmSetJson(STORAGE_KEYS.PANEL_POSITIONS, all);
  }
  function measureDockFootprint(panel) {
    const rect = panel.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) return { w: rect.width, h: rect.height };
    const bar = panel.querySelector(".ahg-dock-bar");
    return { w: bar?.offsetWidth || 170, h: bar?.offsetHeight || 60 };
  }
  function layoutAnchoredDock(panel, edge, anchorEl, footprint) {
    if (!anchorEl || edge !== "left" && edge !== "right") return false;
    const a = anchorEl.getBoundingClientRect();
    if (!(a.width > 0)) return false;
    const space = edge === "right" ? window.innerWidth - a.right - DOCK_GAP * 2 : a.left - DOCK_GAP * 2;
    if (space < footprint.w) return false;
    applyDockReflow(null);
    panel.classList.add("ahg-dock-anchored");
    panel.style.right = panel.style.bottom = "auto";
    panel.style.left = edge === "right" ? `${Math.round(a.right + DOCK_GAP)}px` : `${Math.round(a.left - DOCK_GAP - footprint.w)}px`;
    const maxTop = Math.max(DOCK_GAP, window.innerHeight - footprint.h - DOCK_GAP);
    panel.style.top = `${Math.round(Math.min(Math.max(DOCK_GAP, a.top), maxTop))}px`;
    return true;
  }
  function layoutPanelDock(panel) {
    const state = panel?._ahgDockState;
    if (!state) return;
    if (!panel.isConnected) {
      teardownPanelDock(panel);
      return;
    }
    const { edge, key } = state;
    const axes = EDGE_AXES[edge];
    const anchorEl = typeof state.anchor === "function" ? state.anchor() : null;
    if (state.observer && anchorEl !== state.observedAnchor) {
      if (state.observedAnchor) state.observer.unobserve(state.observedAnchor);
      if (anchorEl) state.observer.observe(anchorEl);
      state.observedAnchor = anchorEl;
    }
    reassertDockSnapshot(panel, state);
    const current = measureDockFootprint(panel);
    const layoutKey = [
      edge,
      panel.classList.contains("ahg-dock-expanded"),
      window.innerWidth,
      window.innerHeight,
      Math.round(current.w),
      Math.round(current.h),
      !!anchorEl
    ].join("|");
    if (layoutKey === state.layoutKey) {
      if (state.mode === "anchored") {
        if (!layoutAnchoredDock(panel, edge, anchorEl, current)) {
          state.layoutKey = null;
          layoutPanelDock(panel);
          return;
        }
        snapshotDock(panel, state);
      }
      return;
    }
    state.layoutKey = layoutKey;
    applyDockReflow(null);
    panel.classList.remove("ahg-dock-anchored");
    placePanelOnEdge(panel, axes, key);
    const footprint = measureDockFootprint(panel);
    if (layoutAnchoredDock(panel, edge, anchorEl, footprint)) {
      state.mode = "anchored";
      restoreHiddenOverlap(state);
    } else {
      state.mode = "edge";
      applyDockReflow(axes, footprint.w, footprint.h);
      applyHiddenOverlap(state);
    }
    snapshotDock(panel, state);
  }
  function applyHiddenOverlap(state) {
    if (typeof state.hideOverlap !== "function") return;
    const el2 = state.hideOverlap();
    if (state.hiddenEl && state.hiddenEl !== el2) restoreHiddenOverlap(state);
    if (el2 && !state.hiddenEl) {
      state.hiddenDisplay = el2.style.display;
      el2.style.display = "none";
      state.hiddenEl = el2;
    }
  }
  function restoreHiddenOverlap(state) {
    if (state.hiddenEl) {
      state.hiddenEl.style.display = state.hiddenDisplay || "";
      state.hiddenEl = null;
    }
  }
  var DOCK_POS_PROPS = ["left", "right", "top", "bottom"];
  var DOCK_LAYOUT_CLASSES = ["ahg-dock-anchored", "ahg-dock-strip"];
  function snapshotDock(panel, state) {
    state.snapshot = {
      styles: Object.fromEntries(DOCK_POS_PROPS.map((p) => [p, panel.style[p]])),
      classes: DOCK_LAYOUT_CLASSES.filter((c) => panel.classList.contains(c))
    };
  }
  function reassertDockSnapshot(panel, state) {
    const snap = state.snapshot;
    if (!snap) return;
    DOCK_POS_PROPS.forEach((p) => {
      if (panel.style[p] !== snap.styles[p]) panel.style[p] = snap.styles[p];
    });
    DOCK_LAYOUT_CLASSES.forEach((c) => {
      const want = snap.classes.includes(c);
      if (panel.classList.contains(c) !== want) panel.classList.toggle(c, want);
    });
    if (panel.style.transform !== "none") panel.style.transform = "none";
  }
  function placePanelOnEdge(panel, axes, key) {
    panel.classList.remove("ahg-dock-strip");
    panel.style.left = panel.style.right = panel.style.top = panel.style.bottom = "auto";
    axes.forEach((axis) => {
      panel.style[axis] = "0px";
    });
    if (axes.length === 1) {
      const axis = axes[0];
      const pos = readPanelPositions()[key] || {};
      const horizontal = axis === "top" || axis === "bottom";
      const strip = horizontal && panel.classList.contains("ahg-dock-expanded");
      panel.classList.toggle("ahg-dock-strip", strip);
      if (strip) {
        panel.style.left = `${DOCK_GAP}px`;
        panel.style.right = `${DOCK_GAP}px`;
      } else if (horizontal) {
        const maxLeft = Math.max(0, window.innerWidth - (panel.offsetWidth || 280));
        const freeLeft = typeof pos.left === "number" ? pos.left : 20;
        panel.style.left = `${Math.min(Math.max(0, freeLeft), maxLeft)}px`;
      } else {
        const maxTop = Math.max(0, window.innerHeight - (panel.offsetHeight || 48));
        const freeTop = typeof pos.top === "number" ? pos.top : 20;
        panel.style.top = `${Math.min(Math.max(0, freeTop), maxTop)}px`;
      }
    }
  }
  function ensureDockObservers(panel, state) {
    if (state.onWindowChange) return;
    let frame = 0;
    state.onWindowChange = () => {
      if (frame) return;
      const raf = window.requestAnimationFrame || ((cb) => setTimeout(cb, 16));
      frame = raf(() => {
        frame = 0;
        layoutPanelDock(panel);
      });
    };
    window.addEventListener("resize", state.onWindowChange);
    window.addEventListener("scroll", state.onWindowChange, { passive: true, capture: true });
    if (typeof ResizeObserver === "function") {
      state.observer = new ResizeObserver(state.onWindowChange);
      state.observer.observe(panel);
    }
  }
  function teardownPanelDock(panel) {
    const state = panel._ahgDockState;
    if (!state) return;
    if (state.onWindowChange) {
      window.removeEventListener("resize", state.onWindowChange);
      window.removeEventListener("scroll", state.onWindowChange, { capture: true });
    }
    state.observer?.disconnect();
    restoreHiddenOverlap(state);
    delete panel._ahgDockState;
    panel.classList.remove("ahg-dock-anchored", "ahg-dock-strip");
  }
  function applyPanelDock(panel, key, options = {}) {
    if (!panel || !key) return false;
    const edge = getDockEdge(key);
    const mini = getDockMini(key);
    panel.classList.remove(...DOCK_CLASSES);
    if (!edge) {
      teardownPanelDock(panel);
      panel.classList.remove("ahg-docked");
      applyDockReflow(null);
      if (mini) {
        if (!panel.classList.contains("ahg-dock-collapsed") && !panel.classList.contains("ahg-dock-expanded")) {
          panel.classList.add("ahg-dock-collapsed");
        }
      } else {
        panel.classList.remove("ahg-dock-collapsed", "ahg-dock-expanded");
      }
      return false;
    }
    if (panel._ahgDragCleanup) panel._ahgDragCleanup();
    panel.classList.add("ahg-docked", `ahg-dock-${edge}`);
    const hadState = panel.classList.contains("ahg-dock-collapsed") || panel.classList.contains("ahg-dock-expanded");
    if (!hadState) panel.classList.add("ahg-dock-expanded");
    panel.style.transform = "none";
    const state = panel._ahgDockState || {};
    state.edge = edge;
    state.key = key;
    state.anchor = typeof options.anchor === "function" ? options.anchor : null;
    state.hideOverlap = typeof options.hideOverlap === "function" ? options.hideOverlap : null;
    panel._ahgDockState = state;
    ensureDockObservers(panel, state);
    layoutPanelDock(panel);
    return true;
  }
  function buildDockMenuHtml(currentEdge, currentMini = false, zen = ConfigStore.get().modoZen) {
    const options = DOCK_EDGES.map((edge) => {
      const active = currentEdge === edge;
      return `<button type="button" class="ahg-dock-option${active ? " active" : ""}" data-dock-edge="${edge}"${active ? ' aria-current="true"' : ""}>${active ? icon("check", { size: 12 }) : ""}${DOCK_LABELS[edge]}</button>`;
    }).join("");
    const livreActive = !currentEdge && !currentMini;
    const miniActive = !currentEdge && currentMini;
    return `
    <div class="ahg-dock-menu-wrap">
        <button type="button" class="a-x ahg-dock-trigger" data-dock-trigger title="Ancorar o painel numa borda" aria-label="Ancorar o painel numa borda" aria-haspopup="true" aria-expanded="false" aria-controls="ahg-dock-menu">${icon("map-pin", { size: 14 })}</button>
        <div class="ahg-dock-menu" id="ahg-dock-menu" hidden>
            <button type="button" class="ahg-dock-option${livreActive ? " active" : ""}" data-dock-edge=""${livreActive ? ' aria-current="true"' : ""}>${icon("move", { size: 12 })} Livre</button>
            <button type="button" class="ahg-dock-option${miniActive ? " active" : ""}" data-dock-edge="" data-dock-mini="1"${miniActive ? ' aria-current="true"' : ""}>${icon("dot", { size: 12 })} Minimalista</button>
            ${options}
            <button type="button" class="ahg-dock-option ahg-dock-option--toggle${zen ? " active" : ""}" data-dock-zen aria-pressed="${zen ? "true" : "false"}" title="Painel enxuto e p\xEDlula s\xF3 com o pr\xF3ximo hor\xE1rio (desligado: painel completo e os pr\xF3ximos da jornada)">${zen ? icon("check", { size: 12 }) : icon("eye-off", { size: 12 })} Modo Zen</button>
        </div>
    </div>`;
  }
  function positionDockMenu(trigger, menu) {
    const t = trigger.getBoundingClientRect();
    const m = menu.getBoundingClientRect();
    const left = Math.max(4, Math.min(t.right - m.width, window.innerWidth - m.width - 4));
    const belowTop = t.bottom + 4;
    const fitsBelow = belowTop + m.height <= window.innerHeight - 4;
    const top = fitsBelow ? belowTop : Math.max(4, t.top - m.height - 4);
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
  }
  function bindDockMenu(panel, key, onChange) {
    const trigger = panel.querySelector("[data-dock-trigger]");
    const menu = panel.querySelector(".ahg-dock-menu");
    if (!trigger || !menu) return;
    const onResize = () => positionDockMenu(trigger, menu);
    const closeMenu = () => {
      menu.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
      document.removeEventListener("click", onDocClick);
      window.removeEventListener("resize", onResize);
    };
    const onDocClick = (e) => {
      if (menu.contains(e.target) || e.target === trigger) return;
      closeMenu();
    };
    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!menu.hidden) {
        closeMenu();
        return;
      }
      menu.hidden = false;
      trigger.setAttribute("aria-expanded", "true");
      positionDockMenu(trigger, menu);
      document.addEventListener("click", onDocClick);
      window.addEventListener("resize", onResize);
    });
    menu.querySelector("[data-dock-zen]")?.addEventListener("click", () => {
      ConfigStore.patch({ modoZen: !ConfigStore.get().modoZen });
      closeMenu();
      onChange?.(getDockEdge(key));
    });
    menu.querySelectorAll("[data-dock-edge]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const edge = btn.dataset.dockEdge || null;
        const mini = btn.dataset.dockMini === "1";
        setDockEdge(key, edge);
        setDockMini(key, mini);
        if (mini) panel.classList.remove("ahg-dock-collapsed", "ahg-dock-expanded");
        closeMenu();
        onChange?.(edge);
      });
    });
  }
  function toggleDockExpanded(panel) {
    if (!panel) return;
    const expand = panel.classList.contains("ahg-dock-collapsed");
    panel.classList.toggle("ahg-dock-collapsed", !expand);
    panel.classList.toggle("ahg-dock-expanded", expand);
    layoutPanelDock(panel);
  }
  function setFloatingPanelVisible(panel, fab, visible) {
    const pinned = panel?.classList.contains("ahg-docked") || panel?.classList.contains("ahg-dock-collapsed") || panel?.classList.contains("ahg-dock-expanded");
    const effectiveVisible = pinned || visible;
    if (panel) panel.classList.toggle("active", effectiveVisible);
    if (fab) {
      fab.classList.toggle("hidden", effectiveVisible);
    }
  }
  function bindDockBarExpand(panel) {
    const dockBar = panel.querySelector("#ahg-dock-bar");
    if (!dockBar) return;
    const expand = () => toggleDockExpanded(panel);
    dockBar.addEventListener("click", () => {
      if (panel._ahgJustDragged) {
        delete panel._ahgJustDragged;
        return;
      }
      expand();
    });
    dockBar.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        expand();
      }
    });
  }
  function bindDockMinimizeButton(panel, fab, minBtnSelector) {
    const minBtn = panel.querySelector(minBtnSelector);
    if (!minBtn) return;
    minBtn.addEventListener("click", () => {
      if (panel.classList.contains("ahg-docked") || panel.classList.contains("ahg-dock-expanded")) {
        panel.classList.add("ahg-dock-collapsed");
        panel.classList.remove("ahg-dock-expanded");
        layoutPanelDock(panel);
      } else {
        setFloatingPanelVisible(panel, fab, false);
      }
    });
  }
  function createFab({ id, icon: icon2, bottom = "20px", left, right, onClick, title = "" }) {
    if (document.getElementById(id)) return document.getElementById(id);
    const btn = document.createElement("button");
    btn.id = id;
    btn.className = "ahg-fab";
    if (typeof icon2 === "string" && icon2.trim().startsWith("<svg")) {
      btn.innerHTML = icon2;
    } else {
      btn.textContent = icon2;
    }
    btn.title = title;
    if (title) btn.setAttribute("aria-label", title);
    btn.style.bottom = bottom;
    if (left !== void 0) btn.style.left = left;
    if (right !== void 0) btn.style.right = right;
    btn.addEventListener("click", onClick);
    document.body.appendChild(btn);
    return btn;
  }
  var toastAnchorProvider = null;
  var TOAST_ANCHOR_GAP = 10;
  function setToastAnchor(provider) {
    toastAnchorProvider = typeof provider === "function" ? provider : null;
    const region = document.getElementById("ahg-toast-region");
    if (region) positionToastRegion(region);
  }
  function positionToastRegion(region) {
    const anchorEl = toastAnchorProvider ? toastAnchorProvider() : null;
    const rect = anchorEl?.getBoundingClientRect();
    const visible = rect && rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight;
    region.classList.remove("ahg-toast-region--anchored", "ahg-toast-region--above", "ahg-toast-region--below");
    region.style.left = region.style.top = region.style.right = region.style.bottom = "";
    region.style.maxWidth = "";
    if (!visible) return false;
    const regionH = region.offsetHeight || 0;
    const above = rect.top - TOAST_ANCHOR_GAP - regionH >= 4;
    const maxWidth = Math.max(220, Math.min(420, window.innerWidth - 16));
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - maxWidth - 8));
    region.classList.add("ahg-toast-region--anchored", above ? "ahg-toast-region--above" : "ahg-toast-region--below");
    region.style.right = "auto";
    region.style.left = `${Math.round(left)}px`;
    region.style.maxWidth = `${Math.round(maxWidth)}px`;
    region.style.setProperty("--ahg-toast-arrow-x", `${Math.round(Math.max(12, Math.min(rect.left + 24 - left, maxWidth - 24)))}px`);
    if (above) {
      region.style.top = "auto";
      region.style.bottom = `${Math.round(window.innerHeight - rect.top + TOAST_ANCHOR_GAP)}px`;
    } else {
      region.style.bottom = "auto";
      region.style.top = `${Math.round(rect.bottom + TOAST_ANCHOR_GAP)}px`;
    }
    return true;
  }
  function ensureToastRegion() {
    let region = document.getElementById("ahg-toast-region");
    if (!region) {
      region = document.createElement("div");
      region.id = "ahg-toast-region";
      region.className = "ahg-toast-region";
      region.setAttribute("role", "status");
      region.setAttribute("aria-live", "polite");
      document.body.appendChild(region);
      window.addEventListener("resize", () => positionToastRegion(region));
    }
    return region;
  }
  function showLoggerToast(message, options = {}) {
    const opts = typeof options === "number" ? { durationMs: options } : options || {};
    const { durationMs = 2200, action = null } = opts;
    const toast = document.createElement("div");
    toast.className = "ahg-toast";
    const msg = document.createElement("span");
    msg.textContent = message;
    toast.appendChild(msg);
    let timeout = durationMs;
    if (action && typeof action.onClick === "function") {
      timeout = Math.max(durationMs, 6e3);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ahg-btn ahg-btn-sm ahg-toast-action";
      btn.textContent = action.label || "Desfazer";
      btn.addEventListener("click", () => {
        toast.remove();
        action.onClick();
      });
      toast.appendChild(btn);
    }
    const region = ensureToastRegion();
    region.appendChild(toast);
    positionToastRegion(region);
    setTimeout(() => {
      toast.remove();
      if (region.childElementCount) positionToastRegion(region);
    }, timeout);
  }
  function openInNewTab(url) {
    const win = window.open(url, "_blank", "noopener,noreferrer");
    if (win) win.opener = null;
  }
  function ensureDayChild(dayEl, className, tag = "div") {
    let child = dayEl.querySelector(`.${className}`);
    if (!child) {
      child = document.createElement(tag);
      child.className = className;
      dayEl.appendChild(child);
    }
    return child;
  }

  // src/mirror/calendar-decorator.js
  function removeDayChild(dayEl, className) {
    const child = dayEl.querySelector(`.${className}`);
    if (child) child.remove();
  }
  function updateDayTotalsDisplay(dayEl, trabalhado, violations = []) {
    if (!dayEl) return;
    if (trabalhado > 0) {
      const totalEl = ensureDayChild(dayEl, "ahg-day-total");
      totalEl.textContent = renderMinutes(trabalhado);
      totalEl.title = "Total trabalhado no dia";
    } else {
      removeDayChild(dayEl, "ahg-day-total");
    }
    removeDayChild(dayEl, "ahg-day-total-rounded");
  }
  function updateDayViolationBadge(dayEl, violations = []) {
    if (!dayEl) return;
    if (violations.length === 0) {
      removeDayChild(dayEl, "ahg-day-violations");
      return;
    }
    const codes = violations.map((v) => v.code).join(" \xB7 ");
    const isCritical = violations.some((v) => v.code === "TUR" || v.code === "DIA" || v.code === "ABS");
    const isWarning = violations.some((v) => v.code === "INT" || v.code === "INT_MIN") && !isCritical;
    const badge = ensureDayChild(dayEl, "ahg-day-violations");
    badge.textContent = codes;
    badge.classList.toggle("is-critical", isCritical);
    badge.classList.toggle("is-warning", isWarning);
    badge.title = violations.map((v) => `${v.label}: ${v.detail}`).join("\n");
  }
  function updateDayEditButton(dayEl, facts, localOverrides, onOpenEditor) {
    if (!dayEl || !facts || facts.isFuture || !facts.isBusinessDay) {
      removeDayChild(dayEl, "ahg-day-edit-btn");
      return;
    }
    const hasOverrides = Boolean(localOverrides && localOverrides.length > 0);
    dayEl.classList.toggle("ahg-day-pending", hasOverrides);
    const btn = ensureDayChild(dayEl, "ahg-day-edit-btn", "button");
    btn.innerHTML = icon("pencil", { size: 11 });
    btn.title = hasOverrides ? `Batidas ajustadas localmente (${localOverrides.length}) \u2014 clique para editar` : "Editar batidas";
    btn.setAttribute("aria-label", btn.title);
    btn.classList.toggle("has-overrides", hasOverrides);
    btn.onclick = (e) => {
      e.stopPropagation();
      if (typeof onOpenEditor === "function") onOpenEditor(facts);
    };
  }
  function updateDayInconsistencyBadge(dayEl, dia) {
    if (!dayEl || !dia) return;
    const count = dia.batidas?.length || 0;
    const inconsistent = !dia.isFuture && count > 0 && count % 2 !== 0;
    if (!inconsistent) {
      removeDayChild(dayEl, "ahg-day-inconsistency");
      return;
    }
    const badge = ensureDayChild(dayEl, "ahg-day-inconsistency", "span");
    badge.innerHTML = icon("triangle-alert", { size: 12 });
    badge.title = dia.isToday ? `${count} batidas: jornada aberta, precisa fechar com quantidade par` : `${count} batidas: registro inconsistente (esperado n\xFAmero par)`;
  }
  function updateDayToleranceMark(dayEl, dia) {
    if (!dayEl || !dia) return;
    const saldo = dia.saldo || 0;
    const isClosedBusinessDay = dia.isBusinessDay && !dia.isToday && !dia.isFuture && (dia.batidas?.length || 0) > 0;
    const inTolerance = isClosedBusinessDay && saldo !== 0 && Math.abs(saldo) <= CONFIG.TOLERANCIA;
    if (!inTolerance) {
      removeDayChild(dayEl, "ahg-day-tolerance");
      dayEl.classList.remove("ahg-day-in-tolerance");
      return;
    }
    const mark = ensureDayChild(dayEl, "ahg-day-tolerance", "span");
    mark.innerHTML = icon("circle", { size: 9 });
    mark.title = `Saldo de ${fmtMin(dia.saldo)} dentro da toler\xE2ncia (\xB1${CONFIG.TOLERANCIA}min): conta zero na semana/m\xEAs`;
    dayEl.classList.add("ahg-day-in-tolerance");
  }
  var REQUEST_BADGE_LABELS = {
    inclusao: "+",
    exclusao: "\u2212",
    ambos: "\xB1",
    solicitacao: "!"
  };
  var REQUEST_BADGE_TITLES = {
    inclusao: "Solicita\xE7\xE3o de inclus\xE3o de batida",
    exclusao: "Solicita\xE7\xE3o de exclus\xE3o de batida",
    ambos: "Solicita\xE7\xF5es de inclus\xE3o e exclus\xE3o",
    solicitacao: "Solicita\xE7\xE3o de ajuste pendente"
  };
  function updateDayRequestBadge(dayEl, requestType, manualBatidas = [], pendingRequests = null) {
    if (!dayEl) return;
    if (!requestType) {
      removeDayChild(dayEl, "ahg-day-request-badge");
      return;
    }
    const badge = ensureDayChild(dayEl, "ahg-day-request-badge");
    badge.textContent = REQUEST_BADGE_LABELS[requestType] || "!";
    badge.className = `ahg-day-request-badge ${requestType}`;
    badge.title = REQUEST_BADGE_TITLES[requestType] || "";
    const parts = [];
    if (pendingRequests?.add?.length > 0) parts.push(`incluir: ${pendingRequests.add.join(", ")}`);
    if (pendingRequests?.remove?.length > 0) parts.push(`desconsiderar: ${pendingRequests.remove.join(", ")}`);
    if (parts.length > 0) {
      badge.title += ` \u2014 ${parts.join(" | ")}`;
    } else if (manualBatidas.length > 0) {
      badge.title += ` \u2014 inclus\xF5es: ${manualBatidas.join(", ")}`;
    }
  }
  function updateDayManualPunchHighlight(dayEl, manualBatidas = []) {
    if (!dayEl) return;
    const manualSet = new Set(manualBatidas);
    dayEl.querySelectorAll(".batida").forEach((el2) => {
      const text = el2.textContent.trim();
      el2.classList.toggle("ahg-day-punch-manual", manualSet.has(text));
    });
  }
  function decorateCalendarDays(dias, localOverridesByDay = {}, onOpenEditor) {
    dias.forEach((dia) => {
      if (!dia.dayEl) return;
      updateDayTotalsDisplay(dia.dayEl, dia.trabalhado, dia.violations);
      updateDayViolationBadge(dia.dayEl, dia.isFuture ? [] : dia.violations);
      updateDayInconsistencyBadge(dia.dayEl, dia);
      updateDayToleranceMark(dia.dayEl, dia);
      updateDayRequestBadge(dia.dayEl, dia.requestType, dia.manualBatidas, dia.pendingRequests);
      updateDayManualPunchHighlight(dia.dayEl, dia.manualBatidas);
      updateDayEditButton(dia.dayEl, dia, localOverridesByDay[dia.dateKey], onOpenEditor);
    });
  }

  // src/mirror/calculator.js
  function saldoComTolerancia(dia) {
    if (!dia || !dia.isBusinessDay) return 0;
    if (dia.batidas.length > 0 && Math.abs(dia.saldo) <= CONFIG.TOLERANCIA) return 0;
    return dia.saldo;
  }
  function computePeriodAggregates(dias, hoje = /* @__PURE__ */ new Date()) {
    const semana = dias.filter(
      (x) => sameWeek(x.data, hoje) && !x.isFuture && x.isBusinessDay
    );
    const mes = dias.filter(
      (x) => x.data.getMonth() === hoje.getMonth() && !x.isFuture && x.isBusinessDay
    );
    const saldoSemanaSemHoje = semana.filter((x) => !x.isToday).reduce((a, b) => a + saldoComTolerancia(b), 0);
    const saldoSemana = semana.reduce((a, b) => a + saldoComTolerancia(b), 0);
    const totalSemana = semana.reduce((a, b) => a + b.trabalhado, 0);
    const saldoMes = mes.reduce((a, b) => a + saldoComTolerancia(b), 0);
    const totalMes = mes.reduce((a, b) => a + b.trabalhado, 0);
    const diasRestantesMes = dias.filter((x) => x.isFuture && x.isBusinessDay).length;
    const diasRegistrados = dias.filter((x) => x.batidas.length > 0 && !x.isFuture).length;
    return {
      saldoSemana,
      saldoSemanaSemHoje,
      totalSemana,
      saldoMes,
      totalMes,
      diasRestantesMes,
      diasRegistrados
    };
  }
  function computeExitMilestones(batidas, now = nowMin()) {
    if (!batidas || batidas.length === 0) return { h6: null, h8: null, h10: null };
    const entrada = toMin(batidas[0]);
    let h6 = null;
    let h8 = null;
    let h10 = null;
    if (batidas.length >= 3) {
      const entrada2 = toMin(batidas[2]);
      h6 = entrada2 + CONFIG.MAX_HORAS_TURNO;
    } else if (entrada !== null) {
      h6 = entrada + CONFIG.MAX_HORAS_TURNO;
    }
    if (batidas.length >= 2) {
      const saida1 = toMin(batidas[1]);
      const trabalhadoTurno1 = saida1 - entrada;
      const inicioTurno2 = batidas[2] ? toMin(batidas[2]) : now;
      h8 = inicioTurno2 + (CONFIG.CARGA_DIARIA - trabalhadoTurno1);
      h10 = inicioTurno2 + (CONFIG.MAX_HORAS_DIA - trabalhadoTurno1);
    } else if (entrada !== null) {
      h8 = entrada + CONFIG.CARGA_DIARIA;
      h10 = entrada + CONFIG.MAX_HORAS_DIA;
    }
    return { h6, h8, h10 };
  }
  function computeReturnWindow(batidas) {
    if (!batidas || batidas.length !== 2) return { retornoMinimo: null, retornoMaximo: null };
    const saida1 = toMin(batidas[1]);
    if (saida1 === null) return { retornoMinimo: null, retornoMaximo: null };
    return {
      retornoMinimo: saida1 + CONFIG.INTERVALO_MINIMO,
      retornoMaximo: saida1 + CONFIG.INTERVALO_MAXIMO
    };
  }
  function computeDailyAlert(hoje) {
    if (!hoje || !hoje.batidas) return null;
    if (hoje.trabalhado > CONFIG.LIMITE_ABSOLUTO_CLT) {
      return "\u26D4 Dia acima de 12h \u2014 limite absoluto CLT. Consulte seu RH.";
    }
    if (hoje.batidas.length >= 2) {
      const entrada1 = toMin(hoje.batidas[0]);
      const saida1 = toMin(hoje.batidas[1]);
      if (saida1 - entrada1 > CONFIG.MAX_HORAS_TURNO) {
        return "\u26A0\uFE0F Primeiro turno excedeu 6h";
      }
    }
    if (hoje.trabalhado > CONFIG.MAX_HORAS_DIA) {
      return "\u26A0\uFE0F Limite di\xE1rio excedido";
    }
    return null;
  }
  function calcularInterjornadaMirror(ultimaBatidaHoje, primeiraBatidaAmanha) {
    if (!ultimaBatidaHoje) {
      return {
        podeBater: true,
        texto: "\u2139\uFE0F Sem batida hoje",
        proximaPermitida: null,
        restanteMin: null
      };
    }
    const ultimaSaida = toMin(ultimaBatidaHoje);
    if (ultimaSaida === null) {
      return {
        podeBater: true,
        texto: "\u2139\uFE0F Sem batida v\xE1lida hoje",
        proximaPermitida: null,
        restanteMin: null
      };
    }
    if (primeiraBatidaAmanha) {
      const base = toMin(primeiraBatidaAmanha);
      const diffReal = base >= ultimaSaida ? base - ultimaSaida : base + 1440 - ultimaSaida;
      const pode = diffReal >= CONFIG.DESCANSO_MINIMO;
      return {
        podeBater: pode,
        texto: pode ? "\u2705 Interjornada OK" : `\u23F3 ${fmtHour(CONFIG.DESCANSO_MINIMO - diffReal)}`,
        proximaPermitida: fmtHour(ultimaSaida + CONFIG.DESCANSO_MINIMO),
        restanteMin: Math.max(0, CONFIG.DESCANSO_MINIMO - diffReal)
      };
    }
    const proxima = ultimaSaida + CONFIG.DESCANSO_MINIMO;
    return {
      podeBater: false,
      texto: `\u23F3 A partir de ${fmtHour(proxima)}`,
      proximaPermitida: fmtHour(proxima),
      restanteMin: CONFIG.DESCANSO_MINIMO
    };
  }
  function holidayMultiplier() {
    const m = Number(ConfigStore.get().multFeriado);
    return Number.isFinite(m) && m >= 1 ? m : 1;
  }
  function dayBalanceOptions(dia) {
    return {
      restDay: !!dia?.isRestDay,
      multiplier: dia?.isHoliday ? holidayMultiplier() : 1
    };
  }
  function computeDayBalance(batidas, isBusinessDay, now = nowMin(), { restDay = false, multiplier = 1 } = {}) {
    const trabalhado = batidas.length > 0 ? calcularTrabalhado(batidas, now) : 0;
    const carga = restDay ? 0 : CONFIG.CARGA_DIARIA;
    const creditado = restDay ? Math.round(trabalhado * multiplier) : trabalhado;
    const saldo = isBusinessDay ? creditado - carga : 0;
    return { trabalhado, saldo };
  }

  // src/mirror/compliance-engine.js
  function findPunchPairViolations(batidas, firstPairIndex, maxDuration) {
    const violations = [];
    for (let i = firstPairIndex; i + 1 < batidas.length; i += 2) {
      const start = toMin(batidas[i]);
      const end = toMin(batidas[i + 1]);
      if (start === null || end === null) continue;
      const duration = end - start;
      if (duration > maxDuration) {
        violations.push({
          start: batidas[i],
          end: batidas[i + 1],
          duration,
          excess: duration - maxDuration
        });
      }
    }
    return violations;
  }
  function getIntrajornadaMaxViolations(batidas) {
    return findPunchPairViolations(batidas, 1, CONFIG.INTERVALO_MAXIMO);
  }
  function getIntrajornadaMinViolations(batidas) {
    const violations = [];
    for (let i = 1; i + 1 < batidas.length; i += 2) {
      const start = toMin(batidas[i]);
      const end = toMin(batidas[i + 1]);
      if (start === null || end === null) continue;
      const previousStart = toMin(batidas[i - 1]);
      const previousEnd = start;
      if (previousStart === null) continue;
      const previousShift = previousEnd - previousStart;
      const interval = end - start;
      if (previousShift > CONFIG.MAX_HORAS_TURNO && interval < CONFIG.INTERVALO_MINIMO) {
        violations.push({
          start: batidas[i],
          end: batidas[i + 1],
          interval,
          deficit: CONFIG.INTERVALO_MINIMO - interval,
          previousShift
        });
      }
    }
    return violations;
  }
  function getMaxShiftViolations(batidas) {
    return findPunchPairViolations(batidas, 0, CONFIG.MAX_HORAS_TURNO);
  }
  function classifyShiftDuration(duration) {
    if (duration > CONFIG.MAX_HORAS_TURNO) return "danger";
    if (duration > CONFIG.MAX_HORAS_TURNO - 30) return "warn";
    return "ok";
  }
  function getDayRuleViolations({ batidas, trabalhado }) {
    const violations = [];
    const intMax = getIntrajornadaMaxViolations(batidas);
    if (intMax.length > 0) {
      violations.push({
        code: "INT",
        label: "Intervalo > 3h30",
        detail: `Intervalo de ${fmtMin(intMax[0].duration)}`
      });
    }
    const intMin = getIntrajornadaMinViolations(batidas);
    if (intMin.length > 0) {
      violations.push({
        code: "INT_MIN",
        label: "Intervalo < 30min",
        detail: `Intervalo de ${fmtMin(intMin[0].interval)} ap\xF3s turno > 6h`
      });
    }
    const tur = getMaxShiftViolations(batidas);
    if (tur.length > 0) {
      violations.push({
        code: "TUR",
        label: "Turno > 6h",
        detail: `Turno de ${fmtMin(tur[0].duration)}`
      });
    }
    if (trabalhado > CONFIG.MAX_HORAS_DIA) {
      violations.push({
        code: "DIA",
        label: "Dia > 10h",
        detail: `Jornada de ${fmtMin(trabalhado)}`
      });
    }
    if (trabalhado > CONFIG.LIMITE_ABSOLUTO_CLT) {
      violations.push({
        code: "ABS",
        label: "Dia > 12h \u2014 limite absoluto CLT",
        detail: "Acima de 12h pode configurar infra\xE7\xE3o grave \xE0 CLT. Consulte seu RH."
      });
    }
    return violations;
  }
  function getPunchCountHealth(count, { isToday = false } = {}) {
    if (count === 0) {
      return { level: "ok", short: "sem batidas", text: "Sem batidas registradas" };
    }
    if (count > CONFIG.MAX_BATIDAS_DIA_COM_JUSTIFICATIVA) {
      return {
        level: "neg",
        short: `${count} batidas`,
        text: `${count} batidas: acima do limite de ${CONFIG.MAX_BATIDAS_DIA_COM_JUSTIFICATIVA}`
      };
    }
    if (count === CONFIG.MAX_BATIDAS_DIA_COM_JUSTIFICATIVA) {
      return {
        level: "warn",
        short: "6 batidas",
        text: "6 batidas: permitido com justificativa"
      };
    }
    if (count === 5) {
      return {
        level: "warn",
        short: "5 batidas",
        text: "5 batidas: justificativa necess\xE1ria"
      };
    }
    if (count % 2 !== 0) {
      return {
        level: isToday ? "warn" : "neg",
        short: `${count} batidas`,
        text: isToday ? `${count} batidas: jornada aberta, precisa fechar com quantidade par` : `${count} batidas: registro inconsistente (esperado n\xFAmero par)`
      };
    }
    if (count >= 2 && count <= CONFIG.MAX_BATIDAS_DIA_SEM_JUSTIFICATIVA) {
      return { level: "ok", short: `${count} batidas`, text: `${count} batidas: padr\xE3o v\xE1lido` };
    }
    return { level: "warn", short: `${count} batidas`, text: `${count} batidas: fora do padr\xE3o esperado` };
  }
  function getWeeklyRestWarning(dias, hoje = /* @__PURE__ */ new Date()) {
    if (!dias || !hoje) return null;
    const currentWeekDays = dias.filter((d) => !d.isFuture && sameWeek(d.data, hoje));
    const hasRestDay = currentWeekDays.some((d) => d.batidas.length === 0 || d.isHoliday || d.isAbono);
    if (hasRestDay) return null;
    const workedDays = currentWeekDays.filter((d) => d.batidas.length > 0);
    if (workedDays.length === 0) return null;
    return "\u26A0\uFE0F Ainda n\xE3o h\xE1 registro de 24h de descanso nesta semana.";
  }
  function getWeeklyOvertimeWarning(saldoSemana) {
    const maxOvertime = CONFIG.MAX_HORA_EXTRA_SEMANAL;
    if (saldoSemana > maxOvertime) {
      return `\u26A0\uFE0F Saldo semanal excede +10h (${fmtMin(saldoSemana)}). Hora extra deve ser aprovada pela lideran\xE7a.`;
    }
    return null;
  }
  function getMonthlySundayRestWarning(dias, hoje = /* @__PURE__ */ new Date()) {
    if (!dias || !hoje) return null;
    const currentMonth = hoje.getMonth();
    const currentYear = hoje.getFullYear();
    const sundays = dias.filter((d) => {
      const date = d.data;
      return !d.isFuture && date.getMonth() === currentMonth && date.getFullYear() === currentYear && date.getDay() === 0;
    });
    if (sundays.length === 0) return null;
    const hasRestSunday = sundays.some((d) => d.batidas.length === 0 || d.isHoliday || d.isAbono);
    if (hasRestSunday) return null;
    return "\u26A0\uFE0F Nenhum domingo de descanso registrado no m\xEAs.";
  }
  function getAbonoNotice(hojeDia) {
    if (!hojeDia?.isAbono) return null;
    return "\u2139\uFE0F Hoje marcado como abono/folga \u2014 n\xE3o conta como falta.";
  }
  function getMonthlyAbsenceWarning(dias, hoje = /* @__PURE__ */ new Date()) {
    if (!dias || !hoje) return null;
    const currentMonth = hoje.getMonth();
    const currentYear = hoje.getFullYear();
    const faltas = dias.filter(
      (d) => !d.isFuture && d.isFalta && d.data.getMonth() === currentMonth && d.data.getFullYear() === currentYear
    );
    if (faltas.length === 0) return null;
    return `\u2139\uFE0F ${faltas.length} falta${faltas.length > 1 ? "s" : ""} registrada${faltas.length > 1 ? "s" : ""} este m\xEAs.`;
  }
  function collectComplianceDays(dias) {
    const punchAnomalyDays = dias.filter((x) => !x.isFuture && x.batidas.length > 0).map((x) => ({
      date: x.data,
      count: x.batidas.length,
      health: getPunchCountHealth(x.batidas.length, { isToday: x.isToday })
    })).filter((x) => x.health.level !== "ok");
    const intrajornadaMaxViolationDays = dias.filter((x) => !x.isFuture && x.batidas.length >= 3).map((x) => ({ date: x.data, intervals: getIntrajornadaMaxViolations(x.batidas) })).filter((x) => x.intervals.length > 0);
    const intrajornadaMinViolationDays = dias.filter((x) => !x.isFuture && x.batidas.length >= 3).map((x) => ({ date: x.data, intervals: getIntrajornadaMinViolations(x.batidas) })).filter((x) => x.intervals.length > 0);
    const maxShiftViolationDays = dias.filter((x) => !x.isFuture && x.batidas.length >= 2).map((x) => ({ date: x.data, shifts: getMaxShiftViolations(x.batidas) })).filter((x) => x.shifts.length > 0);
    const maxDailyViolationDays = dias.filter((x) => !x.isFuture && x.batidas.length > 0 && x.trabalhado > CONFIG.MAX_HORAS_DIA).map((x) => ({ date: x.data, worked: x.trabalhado, excess: x.trabalhado - CONFIG.MAX_HORAS_DIA }));
    return {
      punchAnomalyDays,
      intrajornadaMaxViolationDays,
      intrajornadaMinViolationDays,
      maxShiftViolationDays,
      maxDailyViolationDays
    };
  }

  // src/mirror/dom-scraper.js
  function readDayCellPunches(dayEl) {
    if (!dayEl) return [];
    const batidas = [];
    dayEl.querySelectorAll(".batida").forEach((el2) => {
      if (el2.classList.contains("prevista")) return;
      const text = el2.textContent.trim();
      const time = text.match(/(\d{1,2}):(\d{2})/);
      if (time) batidas.push(`${String(Number(time[1])).padStart(2, "0")}:${time[2]}`);
    });
    return batidas;
  }
  function readDayCellManualPunches(dayEl) {
    if (!dayEl) return [];
    const batidas = [];
    dayEl.querySelectorAll(".batida.manual").forEach((el2) => {
      const text = el2.textContent.trim();
      const time = text.match(/(\d{1,2}):(\d{2})/);
      if (time) batidas.push(`${String(Number(time[1])).padStart(2, "0")}:${time[2]}`);
    });
    return batidas;
  }
  function readDayCellRequestType(dayEl) {
    if (!dayEl) return null;
    const attachIcon = dayEl.querySelector(".icon-attach i");
    if (!attachIcon || attachIcon.textContent.trim() !== "mode_comment") return null;
    const iconClass = attachIcon.className || "";
    const hasManual = readDayCellManualPunches(dayEl).length > 0;
    const looksLikeExclusion = iconClass.includes("warning--text") || iconClass.includes("error--text");
    const looksLikeInclusion = iconClass.includes("success--text") || iconClass.includes("primary--text");
    if (hasManual && looksLikeExclusion) return "ambos";
    if (hasManual || looksLikeInclusion) return "inclusao";
    if (looksLikeExclusion) return "exclusao";
    return "solicitacao";
  }
  function extrairSolicitacoes(doc = document) {
    try {
      const appEl = doc?.querySelector?.(".application");
      const ap = appEl?.__vue__?.$apuracao;
      const raw = ap?._data?.solicitacoes || ap?.solicitacoes;
      return raw && typeof raw === "object" ? raw : {};
    } catch {
      return {};
    }
  }
  function parsePendingPunchRequests(requests = []) {
    if (!Array.isArray(requests)) return { add: [], remove: [] };
    const add = [];
    const remove = [];
    for (const req of requests) {
      if (!req || typeof req !== "object") continue;
      const estado = req.estado ? String(req.estado).toUpperCase() : "PENDENTE";
      if (estado !== "PENDENTE") continue;
      if (req.tipo === "addPunch") {
        const hora = normalizePunchTime(req.addPunch?.hora);
        if (hora) add.push(hora);
      } else if (req.tipo === "removePunch") {
        const hora = normalizePunchTime(req.removePunch?.hora);
        if (hora) remove.push(hora);
      }
    }
    return { add, remove };
  }
  function applyPendingPunchRequests(batidas = [], pendingRequests = { add: [], remove: [] }) {
    const add = pendingRequests?.add || [];
    const remove = pendingRequests?.remove || [];
    if (add.length === 0 && remove.length === 0) return [...batidas];
    const adjusted = [...batidas];
    for (const hora of remove) {
      const idx = adjusted.indexOf(hora);
      if (idx !== -1) adjusted.splice(idx, 1);
    }
    for (const hora of add) {
      if (!adjusted.includes(hora)) adjusted.push(hora);
    }
    return adjusted.sort((a, b) => (toMin(a) ?? 0) - (toMin(b) ?? 0));
  }
  function isDayCellHoliday(dayEl) {
    if (!dayEl) return false;
    const icon2 = dayEl.querySelector(".material-icons");
    return icon2 ? icon2.textContent.trim() === "star" : false;
  }
  function parseCalendarDayCell(dayEl, hoje = /* @__PURE__ */ new Date(), solicitacoesByDay = {}) {
    if (!dayEl) return null;
    const dataAttr = dayEl.getAttribute("data-date");
    let data;
    if (dataAttr) {
      const [y, m, d] = dataAttr.split("-").map(Number);
      data = new Date(y, m - 1, d);
    } else {
      const dayNumber = dayEl.querySelector(".v-btn__content, .v-calendar-weekly__day-label");
      let diaText = dayNumber ? dayNumber.textContent.trim() : "";
      if (!diaText) {
        const innerNumber = dayEl.querySelector(".flex.d-flex.align-center.justify-center");
        diaText = innerNumber ? innerNumber.textContent.trim() : "";
      }
      const dia = diaText ? Number(diaText) : NaN;
      if (isNaN(dia)) return null;
      data = new Date(hoje.getFullYear(), hoje.getMonth(), dia);
    }
    const dateKey = formatDateKey(data);
    const isToday = dateKey === formatDateKey(hoje);
    const isFuture = data > hoje;
    const isOutside = dayEl.classList.contains("v-outside");
    if (isOutside) return null;
    const weekDay = data.getDay();
    const isHoliday = isDayCellHoliday(dayEl);
    const rawBatidas = readDayCellPunches(dayEl);
    const manualBatidas = readDayCellManualPunches(dayEl);
    const pendingRequests = parsePendingPunchRequests(solicitacoesByDay?.[dateKey]);
    const batidas = applyPendingPunchRequests(rawBatidas, pendingRequests);
    let requestType = readDayCellRequestType(dayEl);
    if (pendingRequests.add.length > 0 && pendingRequests.remove.length > 0) {
      requestType = "ambos";
    } else if (pendingRequests.add.length > 0) {
      requestType = requestType === "exclusao" || requestType === "ambos" ? "ambos" : "inclusao";
    } else if (pendingRequests.remove.length > 0) {
      requestType = requestType === "inclusao" || requestType === "ambos" ? "ambos" : "exclusao";
    }
    const isRestDay = weekDay === 0 || weekDay === 6 || isHoliday;
    const isBusinessDay = !isRestDay || batidas.length > 0;
    return {
      data,
      dateKey,
      isToday,
      isFuture,
      isHoliday,
      isRestDay,
      isBusinessDay,
      batidas,
      manualBatidas,
      pendingRequests,
      requestType,
      dayEl
    };
  }
  function extrairDados(hoje = /* @__PURE__ */ new Date()) {
    const dias = [];
    const solicitacoesByDay = extrairSolicitacoes();
    document.querySelectorAll(".v-calendar-weekly__day").forEach((dayEl) => {
      const dia = parseCalendarDayCell(dayEl, hoje, solicitacoesByDay);
      if (dia) dias.push(dia);
    });
    const dateKeys = new Set(dias.map((d) => d.dateKey));
    if (dateKeys.size !== dias.length) return [];
    return dias;
  }
  function extrairBancoHoras() {
    const saldoEl = document.querySelector(".espelho-saldo .value");
    if (!saldoEl) return null;
    const texto = saldoEl.textContent.trim();
    const min = toMin(texto);
    return min;
  }

  // src/mirror/bank-plan.js
  var DEFAULT_FLOOR_MINUTES = CONFIG.CARGA_DIARIA / 2;
  var WEEKDAY_LABELS = ["dom", "seg", "ter", "qua", "qui", "sex", "s\xE1b"];
  function isWeekdayBusiness(date) {
    const day = date.getDay();
    return day !== 0 && day !== 6;
  }
  function readStore() {
    return gmGetJson(STORAGE_KEYS.BANK_GOAL, null) || { manualBalance: null, goal: null };
  }
  function writeStore(store) {
    gmSetJson(STORAGE_KEYS.BANK_GOAL, store);
  }
  function getManualBalance() {
    return readStore().manualBalance || null;
  }
  function setManualBalance(valueMinutes) {
    const store = readStore();
    store.manualBalance = { value: Number(valueMinutes), updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
    writeStore(store);
    return store.manualBalance;
  }
  function normalizeBankGoal(raw) {
    if (!raw) return null;
    const mode = ["amount", "target"].includes(raw.mode) ? raw.mode : "zero";
    const target = Number(raw.targetMinutes);
    const deadlineType = raw.deadlineType === "date" ? "date" : "days";
    return {
      mode,
      amountMinutes: mode === "amount" ? Math.max(0, Number(raw.amountMinutes) || 0) : null,
      // Saldo-alvo (com sinal): +10:00 para acumular, -2:00 para gastar até lá.
      targetMinutes: mode === "target" && Number.isFinite(target) ? Math.round(target) : null,
      deadlineType,
      deadlineDays: deadlineType === "days" ? Math.max(1, Math.round(Number(raw.deadlineDays) || 1)) : null,
      deadlineDate: deadlineType === "date" ? raw.deadlineDate || null : null,
      floorMinutes: Math.max(0, Number(raw.floorMinutes) || DEFAULT_FLOOR_MINUTES),
      // Parte do saldo mantida fora da meta (ex.: horas já combinadas para
      // pagamento) — não some no "zerar"/"reduzir em", prazo nenhum a afeta.
      reserveMinutes: Math.max(0, Number(raw.reserveMinutes) || 0),
      startBalance: raw.startBalance ?? null,
      createdAt: raw.createdAt || (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  function getBankGoal() {
    const raw = readStore().goal;
    return raw ? normalizeBankGoal(raw) : null;
  }
  function setBankGoal(goalInput, startBalance) {
    const store = readStore();
    store.goal = normalizeBankGoal({ ...goalInput, startBalance });
    writeStore(store);
    return store.goal;
  }
  function clearBankGoal() {
    const store = readStore();
    store.goal = null;
    writeStore(store);
  }
  function workedHolidayCredits(dias = [], hoje = /* @__PURE__ */ new Date(), multiplier = holidayMultiplier()) {
    return (dias || []).filter((d) => d.isHoliday && !d.isFuture && d.data <= hoje && (d.batidas?.length || 0) > 0).map((d) => ({
      dateKey: d.dateKey,
      trabalhado: d.trabalhado || 0,
      creditado: Math.round((d.trabalhado || 0) * multiplier),
      multiplier
    }));
  }
  function computeTodayBankExit({
    todayPlannedExit = null,
    direction = null,
    adjustmentMinutes = null,
    planMinutes = CONFIG.CARGA_DIARIA,
    now = null
  } = {}) {
    if (todayPlannedExit === null || todayPlannedExit === void 0) return null;
    if (planMinutes > CONFIG.CARGA_DIARIA) return null;
    if (!direction || adjustmentMinutes === null || adjustmentMinutes === void 0) return null;
    if (direction === "early") {
      const target = todayPlannedExit - adjustmentMinutes;
      return now !== null && now !== void 0 ? Math.max(now, target) : target;
    }
    return todayPlannedExit + adjustmentMinutes;
  }
  function effectiveBalance({ officialBalance = null, manualBalance = null, dias = [], hoje = /* @__PURE__ */ new Date() } = {}) {
    if (officialBalance !== null && officialBalance !== void 0) {
      return { value: officialBalance, source: "oficial" };
    }
    if (!manualBalance) return { value: null, source: "indisponivel" };
    const sinceKey = formatDateKey(new Date(manualBalance.updatedAt));
    const accrued = (dias || []).filter((d) => d.isBusinessDay && !d.isFuture && d.dateKey > sinceKey && d.data <= hoje).reduce((acc, d) => acc + saldoComTolerancia(d), 0);
    return { value: manualBalance.value + accrued, source: "manual" };
  }
  function businessDaysWindow(goal, dias, hoje) {
    const scraped = new Map((dias || []).map((d) => [d.dateKey, d]));
    const days = [];
    const cursor = new Date(hoje);
    cursor.setHours(0, 0, 0, 0);
    const deadlineDate = goal.deadlineType === "date" && goal.deadlineDate ? new Date(goal.deadlineDate) : null;
    const maxIterations = 365;
    for (let i = 0; i < maxIterations; i++) {
      const dateKey = formatDateKey(cursor);
      const scrapedDay = scraped.get(dateKey);
      const isBusiness = scrapedDay ? scrapedDay.isBusinessDay : isWeekdayBusiness(cursor);
      const isHoliday = scrapedDay?.isHoliday === true;
      if (isBusiness && !isHoliday) {
        days.push({
          dateKey,
          weekdayLabel: WEEKDAY_LABELS[cursor.getDay()],
          isToday: dateKey === formatDateKey(hoje)
        });
      }
      if (goal.deadlineType === "days" && days.length >= goal.deadlineDays) break;
      if (deadlineDate && cursor >= deadlineDate && days.length > 0) break;
      cursor.setDate(cursor.getDate() + 1);
      if (deadlineDate && cursor > deadlineDate) break;
    }
    return days;
  }
  function buildBankPlan({
    officialBalance = null,
    manualBalance = null,
    goal = null,
    dias = [],
    hoje = /* @__PURE__ */ new Date(),
    planMinutes = CONFIG.CARGA_DIARIA,
    now = nowMin(),
    todayPlannedExit = null
  } = {}) {
    const balanceInfo = effectiveBalance({ officialBalance, manualBalance, dias, hoje });
    const holidayCredits = workedHolidayCredits(dias, hoje);
    if (!goal) return { active: false, balanceInfo, holidayCredits };
    if (balanceInfo.value === null) return { active: true, feasible: false, balanceInfo, noBalance: true };
    const balance = balanceInfo.value;
    const reserve = goal.reserveMinutes || 0;
    let delta;
    if (goal.mode === "target") delta = (goal.targetMinutes ?? 0) - balance;
    else if (goal.mode === "amount") delta = -Math.sign(balance - reserve) * Math.min(goal.amountMinutes, Math.abs(balance - reserve));
    else delta = reserve - balance;
    const targetReduction = Math.abs(delta);
    const targetBalance = balance + delta;
    if (targetReduction <= CONFIG.TOLERANCIA) {
      return { active: true, completed: true, balanceInfo, remaining: 0, targetReduction: 0, targetBalance, reserveMinutes: reserve, holidayCredits };
    }
    const direction = delta < 0 ? "early" : "late";
    const window2 = businessDaysWindow(goal, dias, hoje);
    const capacity = direction === "early" ? Math.max(0, planMinutes - goal.floorMinutes) : Math.max(0, CONFIG.MAX_HORAS_DIA - planMinutes);
    const numDays = window2.length;
    const totalCapacity = capacity * numDays;
    const achievableMinutes = Math.min(targetReduction, totalCapacity);
    const base = numDays > 0 ? Math.floor(achievableMinutes / numDays) : 0;
    let remainder = numDays > 0 ? Math.round(achievableMinutes - base * numDays) : 0;
    const days = window2.map((day) => {
      const allocation = Math.min(capacity, base + (remainder > 0 ? 1 : 0));
      if (remainder > 0) remainder--;
      let suggestedExit = null;
      if (day.isToday) {
        suggestedExit = computeTodayBankExit({
          todayPlannedExit,
          direction,
          adjustmentMinutes: allocation,
          planMinutes,
          now
        });
      }
      return { ...day, adjustmentMinutes: allocation, suggestedExit };
    });
    return {
      active: true,
      completed: false,
      balanceInfo,
      direction,
      targetReduction,
      targetBalance,
      achievableMinutes,
      shortfallMinutes: Math.max(0, targetReduction - achievableMinutes),
      feasible: achievableMinutes >= targetReduction,
      reserveMinutes: reserve,
      days,
      holidayCredits
    };
  }
  function buildBankPlanSnapshot(bankPlan, dateKey, planMinutes = null, todayPlannedExit = null) {
    if (!bankPlan?.active) return { dateKey, active: false };
    const today = bankPlan.days?.find((d) => d.isToday) || null;
    return {
      dateKey,
      planMinutes,
      todayPlannedExit,
      active: true,
      completed: !!bankPlan.completed,
      noBalance: !!bankPlan.noBalance,
      balance: bankPlan.balanceInfo?.value ?? null,
      balanceSource: bankPlan.balanceInfo?.source || "indisponivel",
      targetBalance: bankPlan.targetBalance ?? null,
      direction: bankPlan.direction || null,
      targetReduction: bankPlan.targetReduction ?? 0,
      achievableMinutes: bankPlan.achievableMinutes ?? 0,
      feasible: bankPlan.feasible !== false,
      todayExit: today?.suggestedExit ?? null,
      todayAdjustment: today?.adjustmentMinutes ?? null,
      days: (bankPlan.days || []).map((d) => ({
        dateKey: d.dateKey,
        weekdayLabel: d.weekdayLabel,
        isToday: !!d.isToday,
        adjustmentMinutes: d.adjustmentMinutes
      }))
    };
  }
  function buildBankSummaryLabel(balanceInfo, bankPlan) {
    if (!bankPlan?.active || !bankPlan.days) {
      return renderMinutes(balanceInfo?.value ?? null);
    }
    const verbo = bankPlan.direction === "early" ? "reduzindo" : "acumulando";
    return `${verbo} ${renderMinutes(bankPlan.achievableMinutes)} em ${bankPlan.days.length} dia${bankPlan.days.length > 1 ? "s" : ""}`;
  }
  function buildManualBalanceFormHtml() {
    return `
    <div class="ahg-bank-manual">
        <span class="ahg-bank-hint">${icon("triangle-alert", { size: 11 })} Sem leitura oficial do Ahgora \u2014 informe o saldo para usar o planejador.</span>
        <div class="ahg-bank-form-row">
            <input type="text" id="ahg-bank-manual-input" class="ahg-bank-input" placeholder="ex.: 5:30 ou -2:00" aria-label="Saldo do banco de horas">
            <button type="button" class="ahg-btn ahg-btn-sm" id="ahg-bank-manual-save">Salvar</button>
        </div>
    </div>`;
  }
  function buildGoalFormHtml() {
    return `
    <div class="ahg-bank-goal-form">
        <div class="ahg-bank-form-row">
            <div class="ahg-as-presets" id="ahg-bank-mode-toggle" role="group" aria-label="Tipo de meta">
                <button type="button" class="ahg-as-preset active" data-bank-mode="zero" aria-pressed="true" title="Levar o banco a 0">Zerar</button>
                <button type="button" class="ahg-as-preset" data-bank-mode="amount" aria-pressed="false" title="Diminuir o saldo em X (aproxima de zero)">Reduzir em</button>
                <button type="button" class="ahg-as-preset" data-bank-mode="target" aria-pressed="false" title="Saldo final desejado: positivo para acumular, negativo para gastar">Chegar a</button>
            </div>
        </div>
        <div class="ahg-bank-form-row" id="ahg-bank-amount-row" hidden>
            <span class="ahg-config-label">Reduzir</span>
            <input type="text" id="ahg-bank-amount" class="ahg-bank-input ahg-bank-input-sm" placeholder="2:00" aria-label="Quantidade a reduzir">
        </div>
        <div class="ahg-bank-form-row" id="ahg-bank-target-row" hidden>
            <span class="ahg-config-label">Saldo final</span>
            <input type="text" id="ahg-bank-target" class="ahg-bank-input" placeholder="+10:00 ou -2:00" aria-label="Saldo-alvo do banco de horas">
        </div>
        <div class="ahg-bank-form-row">
            <div class="ahg-as-presets" id="ahg-bank-deadline-toggle" role="group" aria-label="Formato do prazo">
                <button type="button" class="ahg-as-preset active" data-deadline-type="days">Dias \xFAteis</button>
                <button type="button" class="ahg-as-preset" data-deadline-type="date">Data</button>
            </div>
        </div>
        <div class="ahg-bank-form-row" id="ahg-bank-deadline-days">
            <span class="ahg-config-label">Em</span>
            <input type="number" id="ahg-bank-days" class="ahg-bank-input ahg-bank-input-sm" min="1" value="5">
            <span class="ahg-config-label">dias \xFAteis</span>
        </div>
        <div class="ahg-bank-form-row" id="ahg-bank-deadline-date" hidden>
            <span class="ahg-config-label">At\xE9</span>
            <input type="date" id="ahg-bank-date" class="ahg-bank-input">
        </div>
        <div class="ahg-bank-form-row">
            <span class="ahg-config-label">Piso m\xEDnimo por dia</span>
            <input type="text" id="ahg-bank-floor" class="ahg-bank-input ahg-bank-input-sm" placeholder="4:00" value="4:00">
        </div>
        <div class="ahg-bank-form-row">
            <span class="ahg-config-label" title="Horas j\xE1 combinadas para pagamento \u2014 ficam fora da meta, sem prazo, complementando o resto">Manter no banco</span>
            <input type="text" id="ahg-bank-reserve" class="ahg-bank-input ahg-bank-input-sm" placeholder="0:00">
        </div>
        <button type="button" class="ahg-btn ahg-btn-sm" id="ahg-bank-goal-create">${icon("target", { size: 11 })} Criar meta</button>
    </div>`;
  }
  function buildDayRowHtml(day) {
    const label = day.suggestedExit !== null ? `Saia at\xE9 <b>${renderClock(day.suggestedExit)}</b>` : `${day.adjustmentMinutes > 0 ? "\u2212" : ""}${renderMinutes(day.adjustmentMinutes)} no dia`;
    return `
    <div class="ahg-bank-day ${day.isToday ? "today" : ""}">
        <span class="ahg-bank-day-lbl">${day.isToday ? "Hoje" : `${escapeHtml(day.weekdayLabel)} ${escapeHtml(day.dateKey.slice(8, 10))}/${escapeHtml(day.dateKey.slice(5, 7))}`}</span>
        <span class="ahg-bank-day-val">${label}</span>
    </div>`;
  }
  function buildActivePlanHtml(bankPlan) {
    const rows = bankPlan.days.map(buildDayRowHtml).join("");
    const shortfall = !bankPlan.feasible ? `<div class="ahg-bank-hint ahg-bank-hint--warn">${icon("triangle-alert", { size: 11 })} Dentro do prazo e do piso informados, chega a reduzir ${renderMinutes(bankPlan.achievableMinutes)} de ${renderMinutes(bankPlan.targetReduction)} \u2014 faltam ${renderMinutes(bankPlan.shortfallMinutes)}.</div>` : "";
    const verbo = bankPlan.direction === "early" ? "sair mais cedo" : "ficar a mais";
    const objetivo = `<div class="ahg-bank-hint">${icon("target", { size: 11 })} Objetivo: banco em <b>${renderMinutes(bankPlan.targetBalance)}</b> \u2014 ${verbo} ${renderMinutes(bankPlan.targetReduction)} no total</div>`;
    const reserva = bankPlan.reserveMinutes > 0 ? `<div class="ahg-bank-hint">${icon("lock", { size: 11 })} Mantendo <b>${renderMinutes(bankPlan.reserveMinutes)}</b> \xE0 parte (j\xE1 combinado p/ pagamento) \u2014 sem prazo</div>` : "";
    return `
    <div class="ahg-bank-plan">
        ${objetivo}
        ${reserva}
        ${shortfall}
        <div class="ahg-bank-days">${rows}</div>
        <button type="button" class="ahg-btn ahg-btn-sm ahg-btn-danger" id="ahg-bank-goal-cancel">Cancelar meta</button>
    </div>`;
  }
  function buildHolidayCreditsHtml(credits = []) {
    if (!credits.length) return "";
    return credits.map((c) => {
      const mult = String(c.multiplier).replace(".", ",");
      const date = `${c.dateKey.slice(8, 10)}/${c.dateKey.slice(5, 7)}`;
      return `<div class="ahg-bank-hint" title="Feriado trabalhado em car\xE1ter especial \u2014 cada hora vale \xD7${mult} no banco (Configura\xE7\xF5es)">${icon("calendar", { size: 11 })} Feriado ${date} trabalhado: ${renderMinutes(c.trabalhado)} \xD7 ${mult} = <b>+${renderMinutes(c.creditado)}</b> no banco</div>`;
    }).join("");
  }
  function buildBankPlanHtml(bankPlan) {
    return buildHolidayCreditsHtml(bankPlan.holidayCredits) + buildBankPlanBodyHtml(bankPlan);
  }
  function buildBankPlanBodyHtml(bankPlan) {
    if (bankPlan.completed) {
      return `<div class="ahg-bank-hint ahg-bank-hint--ok">${icon("circle-check", { size: 11 })} Meta de banco de horas conclu\xEDda.</div>`;
    }
    if (!bankPlan.active) {
      return buildGoalFormHtml();
    }
    if (bankPlan.noBalance) {
      return buildManualBalanceFormHtml();
    }
    return buildActivePlanHtml(bankPlan);
  }

  // src/mirror/shift-windows.js
  function exitAtBudget(anchor, workedBefore, budgetMinutes) {
    return anchor + (budgetMinutes - workedBefore);
  }
  function shiftExitWindow(entrada) {
    return {
      min: entrada + CONFIG.MIN_TURNO_COM_INTERVALO,
      max: entrada + CONFIG.MAX_HORAS_TURNO
    };
  }
  function returnWindow(saida) {
    return {
      min: saida + CONFIG.INTERVALO_MINIMO,
      max: saida + CONFIG.INTERVALO_MAXIMO
    };
  }

  // src/mirror/guidance-engine.js
  function buildPunchGuidance(batidas, saldoSemana = 0) {
    const guidance = {
      stage: "entry",
      title: "Entrar",
      summary: "Aguardar 1\xAA batida",
      minTime: null,
      maxTime: null,
      idealTime: null,
      firstTurn4h: null,
      firstTurn6h: null,
      secondTurn4h: null,
      secondTurn6h: null,
      day8h: null,
      day10h: null,
      day8WithIntervalMin: null,
      day8WithIntervalMax: null,
      day10WithIntervalMin: null,
      day10WithIntervalMax: null,
      intervalMin: null,
      intervalMax: null,
      firstExitMin: null,
      firstExitMax: null,
      secondEntryMin: null,
      secondEntryMax: null,
      firstExitMinPause30: null,
      firstExitMinPause210: null,
      firstExitMaxPause30: null,
      firstExitMaxPause210: null,
      copyTarget: null,
      copyLabel: null
    };
    if (!batidas || batidas.length === 0) return guidance;
    if (batidas.length === 1) {
      const entrada = toMin(batidas[0]);
      const exitWindow = shiftExitWindow(entrada);
      guidance.stage = "interval";
      guidance.title = "Intervalo";
      guidance.firstExitMin = exitWindow.min;
      guidance.firstExitMax = exitWindow.max;
      guidance.firstTurn4h = entrada + 4 * 60;
      guidance.firstTurn6h = entrada + CONFIG.MAX_HORAS_TURNO;
      guidance.day8h = exitAtBudget(entrada, 0, CONFIG.CARGA_DIARIA);
      guidance.day10h = exitAtBudget(entrada, 0, CONFIG.MAX_HORAS_DIA);
      guidance.idealTime = guidance.day8h - saldoSemana;
      guidance.minTime = guidance.firstExitMin;
      guidance.maxTime = guidance.firstExitMax;
      guidance.summary = `Sa\xEDda entre ${fmtHour(guidance.firstExitMin)} e ${fmtHour(guidance.firstExitMax)}`;
      guidance.copyTarget = guidance.firstExitMin;
      guidance.copyLabel = "Copiar sa\xEDda m\xEDnima";
    } else if (batidas.length === 2) {
      const saida1 = toMin(batidas[1]);
      const entrada = toMin(batidas[0]);
      const trabalhadoTurno1 = saida1 - entrada;
      guidance.stage = "return";
      guidance.title = "Retorno";
      const retorno = returnWindow(saida1);
      guidance.intervalMin = retorno.min;
      guidance.intervalMax = retorno.max;
      guidance.secondEntryMin = guidance.intervalMin;
      guidance.secondEntryMax = guidance.intervalMax;
      guidance.minTime = guidance.intervalMin;
      guidance.maxTime = guidance.intervalMax;
      guidance.day8h = exitAtBudget(saida1, trabalhadoTurno1, CONFIG.CARGA_DIARIA);
      guidance.day10h = exitAtBudget(saida1, trabalhadoTurno1, CONFIG.MAX_HORAS_DIA);
      guidance.idealTime = guidance.day8h - saldoSemana;
      guidance.summary = `Retorno entre ${fmtHour(guidance.intervalMin)} e ${fmtHour(guidance.intervalMax)}`;
      guidance.copyTarget = guidance.intervalMin;
      guidance.copyLabel = "Copiar retorno m\xEDnimo";
    } else if (batidas.length === 3) {
      const entrada2 = toMin(batidas[2]);
      const trabalhadoTurno1 = toMin(batidas[1]) - toMin(batidas[0]);
      guidance.stage = "exit";
      guidance.title = "Sa\xEDda";
      guidance.day8h = exitAtBudget(entrada2, trabalhadoTurno1, CONFIG.CARGA_DIARIA);
      guidance.day10h = exitAtBudget(entrada2, trabalhadoTurno1, CONFIG.MAX_HORAS_DIA);
      guidance.idealTime = guidance.day8h - saldoSemana;
      const exitWindow3 = shiftExitWindow(entrada2);
      guidance.minTime = exitWindow3.min;
      guidance.maxTime = exitWindow3.max;
      guidance.secondTurn4h = entrada2 + 4 * 60;
      guidance.secondTurn6h = entrada2 + CONFIG.MAX_HORAS_TURNO;
      guidance.summary = `Sa\xEDda 8h: ${fmtHour(guidance.day8h)} \xB7 10h: ${fmtHour(guidance.day10h)}`;
      guidance.copyTarget = guidance.idealTime;
      guidance.copyLabel = "Copiar sa\xEDda ideal";
    } else if (batidas.length === 4) {
      guidance.stage = "done";
      guidance.title = "Jornada encerrada";
      guidance.summary = "4 batidas registradas";
    } else if (batidas.length === 5) {
      const entrada3 = toMin(batidas[4]);
      guidance.stage = "extra-turn";
      guidance.title = "Ajuste com justificativa";
      guidance.minTime = entrada3 + CONFIG.MIN_TURNO_COM_INTERVALO;
      guidance.maxTime = entrada3 + CONFIG.MAX_HORAS_TURNO;
      guidance.summary = `${batidas.length} batidas: registre justificativa`;
    } else {
      guidance.stage = "done";
      guidance.title = "Jornada encerrada";
      guidance.summary = `${batidas.length} batidas registradas`;
    }
    return guidance;
  }

  // src/mirror/shift-pairs.js
  var MAX_CROSS_DAY_SHIFT = 12 * 60;
  var DAY = 1440;
  function addDaysKey(date, n) {
    const d = new Date(date);
    d.setDate(d.getDate() + n);
    return formatDateKey(d);
  }
  function linkCrossDayShifts(dias = []) {
    const byKey = new Map(dias.map((d) => [d.dateKey, d]));
    dias.forEach((d) => {
      delete d.carryIn;
      delete d.carryOut;
    });
    [...dias].sort((a, b) => a.data - b.data).forEach((d) => {
      const own = ownPunches(d);
      if (d.isToday || own.length % 2 === 0) return;
      const next = byKey.get(addDaysKey(d.data, 1));
      const first = next?.batidas?.[0];
      if (!first) return;
      const entrada = toMin(own[own.length - 1]);
      const saida = toMin(first);
      if (entrada === null || saida === null) return;
      const duration = DAY - entrada + saida;
      if (duration <= 0 || duration > MAX_CROSS_DAY_SHIFT) return;
      d.carryOut = first;
      next.carryIn = own[own.length - 1];
    });
    return dias;
  }
  function ownPunches(dia) {
    const base = dia?.batidas || [];
    return dia?.carryIn ? base.slice(1) : base;
  }
  function effectivePunches(dia) {
    const own = ownPunches(dia);
    return dia?.carryOut ? [...own, dia.carryOut] : own;
  }
  function makePair(entrada, saida, now, extra = {}) {
    const e = toMin(entrada);
    if (e === null) return null;
    let s = saida ? toMin(saida) : now;
    if (s === null || s === void 0) return null;
    const aberto = !saida;
    const saidaNextDay = s < e || !!extra.saidaNextDay;
    if (s < e) s += DAY;
    const total = s - e;
    const severity = classifyShiftDuration(total);
    return {
      entrada,
      saida: saida || "agora",
      aberto,
      total,
      saidaNextDay,
      entradaPrevDay: !!extra.entradaPrevDay,
      countsForPrevDay: !!extra.countsForPrevDay,
      classe: severity === "ok" ? "infos" : severity
    };
  }
  function buildShiftPairs(dia, now) {
    if (!dia) return [];
    const pairs = [];
    if (dia.carryIn) {
      pairs.push(makePair(dia.carryIn, dia.batidas[0], now, { entradaPrevDay: true, saidaNextDay: true, countsForPrevDay: true }));
    }
    const own = ownPunches(dia);
    for (let i = 0; i < own.length; i += 2) {
      const isLast = i + 1 >= own.length;
      const saida = own[i + 1] || isLast && dia.carryOut || null;
      pairs.push(makePair(own[i], saida, now, { saidaNextDay: isLast && !!dia.carryOut }));
    }
    return pairs.filter(Boolean);
  }

  // src/mirror/mirror-summary.js
  function buildStatus(batidas) {
    const q = batidas.length;
    if (q === 0) return "\u{1F6EC} N\xE3o iniciado";
    if (q === 1) return "\u{1F947} Primeiro turno";
    if (q === 2) return "\u23F8 Intervalo";
    if (q === 3) return "\u{1F948} Segundo turno";
    if (q >= 4) return "\u{1F6EB} Encerrado";
    return "--";
  }
  function buildMirrorSummary(dias, hoje, { yesterdayLastPunchFallback = null } = {}) {
    const hojeDia = dias.find((x) => x.isToday);
    if (!hojeDia) return null;
    const agora = nowMin();
    linkCrossDayShifts(dias);
    const { trabalhado, saldo } = computeDayBalance(effectivePunches(hojeDia), hojeDia.isBusinessDay, agora, dayBalanceOptions(hojeDia));
    hojeDia.trabalhado = trabalhado;
    hojeDia.saldo = saldo;
    dias.forEach((dia) => {
      if (dia === hojeDia) return;
      const balance = computeDayBalance(effectivePunches(dia), dia.isBusinessDay, agora, dayBalanceOptions(dia));
      dia.trabalhado = balance.trabalhado;
      dia.saldo = balance.saldo;
      dia.violations = getDayRuleViolations(dia);
    });
    hojeDia.violations = getDayRuleViolations(hojeDia);
    const aggregates = computePeriodAggregates(dias, hoje);
    const bancoHoras = extrairBancoHoras();
    const jornada = effectivePunches(hojeDia);
    hojeDia.batidasJornada = jornada;
    const guidance = buildPunchGuidance(jornada, aggregates.saldoSemanaSemHoje);
    const milestones = computeExitMilestones(jornada, agora);
    const retorno = computeReturnWindow(jornada);
    const alerta = computeDailyAlert(hojeDia);
    const turnos = buildShiftPairs(hojeDia, agora);
    const amanha = new Date(hojeDia.data);
    amanha.setDate(amanha.getDate() + 1);
    const diaAmanha = dias.find((d) => d.dateKey === formatDateKey(amanha));
    const primeiraBatidaAmanha = diaAmanha?.batidas?.[0] || null;
    const interjornada = calcularInterjornadaMirror(
      hojeDia.batidas[hojeDia.batidas.length - 1] || null,
      primeiraBatidaAmanha
    );
    const ontem = new Date(hojeDia.data);
    ontem.setDate(ontem.getDate() - 1);
    const diaOntem = dias.find((d) => d.dateKey === formatDateKey(ontem));
    const yesterdayLastPunch = diaOntem?.batidas?.[diaOntem.batidas.length - 1] || yesterdayLastPunchFallback || null;
    const hojePunchHealth = getPunchCountHealth(jornada.length, { isToday: true });
    const weeklyRestWarning = getWeeklyRestWarning(dias, hoje);
    const weeklyOvertimeWarning = getWeeklyOvertimeWarning(aggregates.saldoSemana);
    const monthlySundayRestWarning = getMonthlySundayRestWarning(dias, hoje);
    const abonoNotice = getAbonoNotice(hojeDia);
    const monthlyAbsenceWarning = getMonthlyAbsenceWarning(dias, hoje);
    const compliance = collectComplianceDays(dias);
    const bankBalance = effectiveBalance({ officialBalance: bancoHoras, manualBalance: getManualBalance(), dias, hoje });
    return {
      hoje: hojeDia,
      dias,
      bancoHoras,
      bankBalance,
      ...aggregates,
      ...milestones,
      ...compliance,
      retornoMinimo: retorno.retornoMinimo,
      retornoMaximo: retorno.retornoMaximo,
      alerta,
      guidance,
      turnos,
      status: buildStatus(jornada),
      restStartToday: hojeDia.carryIn ? hojeDia.batidas[0] : null,
      interjornada,
      yesterdayLastPunch,
      hojePunchHealth,
      weeklyRestWarning,
      weeklyOvertimeWarning,
      monthlySundayRestWarning,
      abonoNotice,
      monthlyAbsenceWarning,
      saidaIdeal: milestones.h8 !== null ? milestones.h8 - aggregates.saldoSemanaSemHoje : null
    };
  }

  // src/shared/css-injector.js
  var CSS_ID = "ahg-css-v8";
  var CSS_TOKENS = `
:root {
    --ahg-primary: #7a6cff;
    --ahg-bg: #0f0f1e;
    --ahg-bg-card: #16162a;
    --ahg-text: #dde;
    --ahg-text-label: #7880aa;
    --ahg-border: #252545;
    --ahg-shadow: rgba(0,0,0,.5);
    --ahg-radius: 8px;
    --ahg-radius-lg: 12px;

    /* Paleta sem\xE2ntica \u2014 tokenizada e reajustada por tema (ver override light) */
    --ahg-ok: #22c55e;
    --ahg-warn: #f59e0b;
    --ahg-danger: #ef4444;
    --ahg-info: #60a5fa;

    /* Overlay neutro semi-transparente \u2014 leg\xEDvel sobre dark e light sem override */
    --ahg-hover-bg: rgba(128,128,128,.05);

    /* Preenchimentos s\xF3lidos para texto branco: >=4.5:1 com #fff em ambos os
       temas e leg\xEDveis sobre a p\xE1gina host (clara). \xDAnicos tokens v\xE1lidos como
       background de elementos com texto branco. */
    --ahg-primary-strong: #4f46e5;
    --ahg-ok-strong: #15803d;
    --ahg-warn-strong: #b45309;
    --ahg-danger-strong: #b91c1c;
    --ahg-neutral-strong: #475569;

    --z-panel-base: 99990;
    --z-fab: 99990;
    --z-panel: 99990;
    /* Dropdown que escapa do painel via position:fixed (ex.: menu de ancoragem) \u2014 acima do painel, abaixo de modais. */
    --z-dropdown: 100000;
    --z-modal-overlay: 100010;
    --z-modal-content: 100020;
    --z-detail-modal: 100010;
    --z-punch-editor: 100020;
    /* Editor em foco entre m\xFAltiplos abertos \u2014 sempre abaixo do toast */
    --z-punch-editor-front: 100021;
    /* Toast \xE9 feedback ef\xEAmero: sempre acima de qualquer superf\xEDcie do painel */
    --z-toast: 100030;
}

:root[data-theme="light"] {
    --ahg-bg: #f8fafc;
    --ahg-bg-card: #ffffff;
    --ahg-text: #1e293b;
    --ahg-text-label: #64748b;
    --ahg-border: #e2e8f0;
    --ahg-shadow: rgba(0,0,0,.12);

    /* Tons escurecidos para atingir >=4.5:1 sobre superf\xEDcies claras */
    --ahg-primary: #4f46e5;
    --ahg-ok: #15803d;
    --ahg-warn: #b45309;
    --ahg-danger: #b91c1c;
    --ahg-info: #1d4ed8;
}
`;
  var CSS_COMPONENTS = `
.ahg-fab {
    position: fixed; bottom: 20px; right: 20px; z-index: var(--z-fab);
    width: 52px; height: 52px; border-radius: 50%;
    background: var(--ahg-primary); border: none;
    display: flex; align-items: center; justify-content: center;
    font-size: 22px; cursor: pointer; color: #fff;
    box-shadow: 0 4px 14px var(--ahg-shadow);
    opacity: .9; transition: opacity .2s, transform .2s;
}
.ahg-fab:hover { opacity: 1; transform: scale(1.05); }
.ahg-fab.hidden { opacity: 0; pointer-events: none; transform: scale(0.8); }

/* Foco vis\xEDvel \u2014 controles reestilizados perdem o anel nativo do navegador */
.ahg-fab:focus-visible,
.ahg-btn:focus-visible,
.ahg-privacy-btn:focus-visible,
.a-x:focus-visible,
.ahg-as-preset:focus-visible,
.ahg-as-cal:focus-visible,
.ahg-config-select:focus-visible,
.ahg-day-edit-btn:focus-visible,
.ahg-day-request-badge:focus-visible,
.ahg-pe-inline-input:focus-visible,
.ahg-pe-add-row input:focus-visible,
.ahg-details summary.a-sec:focus-visible,
.a-row.clickable:focus-visible,
#ahg-dock-bar:focus-visible,
.ahg-punch-editor .ahg-pe-punch-time.ahg-pe-edit-time:focus-visible {
    outline: 2px solid var(--ahg-primary);
    outline-offset: 2px;
}

/* Dentro de cont\xEAineres rol\xE1veis (overflow) o anel externo seria cortado \u2014 desenha por dentro */
.ahg-details summary.a-sec:focus-visible,
.a-row.clickable:focus-visible {
    outline-offset: -2px;
}

.ahg-v3-batida-panel,
.ahg-floating-panel {
    position: fixed;
    display: flex; flex-direction: column;
    opacity: 0;
    transform: translateY(20px);
    pointer-events: none;
    transition: opacity 0.3s ease, transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1);
}
.ahg-v3-batida-panel.active,
.ahg-floating-panel.active {
    opacity: 1;
    transform: translateY(0);
    pointer-events: auto;
}

#ahg-panel {
    bottom: 20px; right: 20px; z-index: var(--z-panel);
    background: var(--ahg-bg); border: 1px solid var(--ahg-border);
    border-radius: var(--ahg-radius-lg); min-width: 280px; max-width: 320px;
    font-family: 'Segoe UI', system-ui, sans-serif; color: var(--ahg-text);
    box-shadow: 0 8px 32px var(--ahg-shadow);
    max-height: calc(100vh - 40px); overflow: hidden;
}

#ahg-batida-panel {
    bottom: 84px; right: 20px; z-index: var(--z-panel);
    min-width: 300px; max-width: 360px; max-height: calc(100vh - 120px);
    background: var(--ahg-bg); border: 1px solid var(--ahg-border);
    border-radius: var(--ahg-radius-lg);
    font-family: 'Segoe UI', system-ui, sans-serif; color: var(--ahg-text);
    box-shadow: 0 8px 32px var(--ahg-shadow);
    overflow: hidden;
}

.ahg-panel {
    background: var(--ahg-bg); color: var(--ahg-text);
    border: 1px solid var(--ahg-border); border-radius: var(--ahg-radius-lg);
    font-family: 'Segoe UI', system-ui, sans-serif;
    box-shadow: 0 8px 32px var(--ahg-shadow);
}

.a-tit {
    background: transparent; color: var(--ahg-text-label); font-weight: 700;
    font-size: 11px; letter-spacing: .5px; text-transform: uppercase;
    padding: 12px 14px 10px; border-radius: var(--ahg-radius-lg) var(--ahg-radius-lg) 0 0;
    display: flex; align-items: center; gap: 6px; cursor: grab;
    border-bottom: 1px solid var(--ahg-border); user-select: none;
}
.a-body { padding: 10px 14px; display: flex; flex-direction: column; gap: 4px; overflow-y: auto; flex: 1; }
.a-row {
    display: flex; justify-content: space-between; align-items: center;
    padding: 7px 10px; border-radius: var(--ahg-radius); background: transparent;
    border: 1px solid var(--ahg-border); gap: 8px;
}
.a-row.ok { border-color: color-mix(in srgb, var(--ahg-ok) 35%, transparent); background: color-mix(in srgb, var(--ahg-ok) 8%, transparent); }
.a-row.warn { border-color: color-mix(in srgb, var(--ahg-warn) 35%, transparent); background: color-mix(in srgb, var(--ahg-warn) 8%, transparent); }
.a-row.danger { border-color: color-mix(in srgb, var(--ahg-danger) 40%, transparent); background: color-mix(in srgb, var(--ahg-danger) 10%, transparent); }
.a-row.infos { border-color: color-mix(in srgb, var(--ahg-primary) 30%, transparent); background: color-mix(in srgb, var(--ahg-primary) 6%, transparent); }
.a-row.neu { border-color: var(--ahg-border); background: var(--ahg-hover-bg); }
.a-lbl { color: var(--ahg-text-label); font-size: 10px; font-weight: 600; white-space: nowrap; display: inline-flex; align-items: center; gap: 4px; }
.a-val { font-weight: 700; font-size: 12px; text-align: right; }
.a-val.pos { color: var(--ahg-ok); } .a-val.neg { color: var(--ahg-danger); }
.a-val.warn { color: var(--ahg-warn); } .a-val.neu { color: var(--ahg-primary); }
/* <small> sem classe \xC9 o valor da linha (avisos): herda a cor sem\xE2ntica. */
.a-val small { display: block; font-size: 9px; font-weight: 600; }
/* .a-cap \xE9 legenda sob um valor: linha pr\xF3pria e cor neutra, para n\xE3o competir
   com o n\xFAmero nem duplicar o alarme da cor sem\xE2ntica. */
.a-val small.a-cap { margin-top: 3px; color: var(--ahg-text-label); }
.a-foot { font-size: 9px; font-weight: 600; color: var(--ahg-text-label); text-align: right; padding: 6px 14px; }

.ahg-btn {
    border: 1px solid var(--ahg-primary); background: color-mix(in srgb, var(--ahg-primary) 12%, transparent);
    color: var(--ahg-text); border-radius: var(--ahg-radius); padding: 6px 12px;
    cursor: pointer; font-size: 11px; font-weight: 700; white-space: nowrap;
    display: inline-flex; align-items: center; justify-content: center; gap: 4px;
    transition: background .15s, transform .1s;
}
.ahg-btn:hover { background: color-mix(in srgb, var(--ahg-primary) 18%, transparent); }
.ahg-btn:active { transform: translateY(1px); }
.ahg-btn-sm { padding: 2px 7px; font-size: 11px; min-width: 28px; min-height: 28px; line-height: 1; }

.ahg-day-total {
    position: absolute; top: 4px; left: 50%; transform: translateX(-50%);
    background: var(--ahg-primary-strong); color: #fff; padding: 2px 6px; border-radius: 4px;
    font-size: 10px; font-weight: 700; box-shadow: 0 2px 4px rgba(0,0,0,.2);
    z-index: 10; pointer-events: none; white-space: nowrap;
}
/* A m\xE1scara real \xE9 a substitui\xE7\xE3o de texto (privacy-engine.js: renderText/
   renderMinutes) \u2014 o \xFAnico mecanismo vis\xEDvel a leitor de tela e c\xF3pia de
   texto. O blur abaixo \xE9 s\xF3 refor\xE7o visual instant\xE2neo pro intervalo entre
   o toggle e o pr\xF3ximo re-render daquela superf\xEDcie (ex.: badge do
   calend\xE1rio host, que n\xE3o reage ao toggle sozinho). Viola\xE7\xF5es nunca
   carregam hor\xE1rio (labels fixos do compliance-engine) \u2014 nada a mascarar. */
.ahg-hide-times .ahg-day-total { opacity: .3; filter: blur(1px); }
.ahg-hide-times .ahg-pe-punch-time,
.ahg-hide-times .ahg-pe-total-val { filter: blur(4px); user-select: none; }

.ahg-privacy-btn {
    margin-left: auto;
    display: inline-flex; align-items: center; justify-content: center;
    width: 32px; height: 32px; border-radius: 50%;
    border: 1px solid var(--ahg-border); background: transparent;
    color: var(--ahg-text); cursor: pointer; opacity: .6;
    font-size: 16px; transition: opacity .15s, background .15s;
}
.ahg-privacy-btn:hover { opacity: 1; background: color-mix(in srgb, var(--ahg-primary) 8%, transparent); }

.a-x {
    margin-left: 6px;
    display: inline-flex; align-items: center; justify-content: center;
    min-width: 32px; min-height: 32px;
    background: transparent; border: none; padding: 0; color: inherit;
    cursor: pointer; opacity: .6; font-size: 16px; transition: opacity .15s;
}
.a-x:hover { opacity: 1; }

.a-div { border: none; border-top: 1px solid var(--ahg-border); margin: 4px 0; }
.a-sec { font-size: 9px; letter-spacing: .5px; text-transform: uppercase; color: var(--ahg-text-label); padding: 6px 0 2px; font-weight: 700; }
.a-row.clickable { cursor: pointer; }
.a-row.clickable:hover { background: var(--ahg-hover-bg); }

.ahg-btn-success { border-color: color-mix(in srgb, var(--ahg-ok) 45%, transparent); background: color-mix(in srgb, var(--ahg-ok) 12%, transparent); color: var(--ahg-ok); }
.ahg-btn-danger { border-color: color-mix(in srgb, var(--ahg-danger) 45%, transparent); background: color-mix(in srgb, var(--ahg-danger) 12%, transparent); color: var(--ahg-danger); }
.ahg-btn-active { background: var(--ahg-primary-strong); color: #fff; }

.ahg-pe-day-type { display: flex; gap: 4px; margin: 2px 0 6px; }
.ahg-pe-day-type .ahg-btn { flex: 1; }

.ahg-toggle { display: flex; align-items: center; gap: 8px; cursor: pointer; font-size: 11px; }
.ahg-toggle input { position: absolute; opacity: 0; width: 1px; height: 1px; margin: 0; }
.ahg-toggle-track {
    width: 36px; height: 20px; background: var(--ahg-border); border-radius: 10px;
    position: relative; transition: background .2s; flex-shrink: 0;
}
.ahg-toggle input:checked + .ahg-toggle-track { background: var(--ahg-primary); }
.ahg-toggle input:focus-visible + .ahg-toggle-track { outline: 2px solid var(--ahg-primary); outline-offset: 2px; }
.ahg-toggle-thumb {
    width: 16px; height: 16px; background: #fff; border-radius: 50%;
    position: absolute; top: 2px; left: 2px; transition: transform .2s;
}
.ahg-toggle input:checked + .ahg-toggle-track .ahg-toggle-thumb { transform: translateX(16px); }

.ahg-config-grid { display: grid; gap: 8px; padding: 4px 0; }
.ahg-config-item { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.ahg-config-label { font-size: 11px; color: var(--ahg-text-label); }
.ahg-config-select {
    background: var(--ahg-bg-card); color: var(--ahg-text);
    border: 1px solid var(--ahg-border); border-radius: var(--ahg-radius);
    padding: 4px 8px; font-size: 11px; font-family: inherit;
}

.ahg-punch-editor {
    position: fixed;
    z-index: var(--z-punch-editor);
    min-width: 230px;
    max-width: 270px;
    max-height: 80vh;
    overflow: auto;
    background: var(--ahg-bg);
    border: 1px solid var(--ahg-border);
    border-radius: var(--ahg-radius-lg);
    font-family: 'Segoe UI', system-ui, sans-serif;
    color: var(--ahg-text);
    box-shadow: 0 8px 32px var(--ahg-shadow);
    display: flex;
    flex-direction: column;
}

.ahg-punch-editor .ahg-pe-hdr {
    background: transparent; color: var(--ahg-text-label); font-weight: 700;
    font-size: 11px; letter-spacing: .5px; text-transform: uppercase;
    padding: 10px 12px; border-radius: var(--ahg-radius-lg) var(--ahg-radius-lg) 0 0;
    display: flex; align-items: center; gap: 5px; cursor: grab;
    border-bottom: 1px solid var(--ahg-border); user-select: none;
}

.ahg-punch-editor .ahg-pe-body {
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 4px;
}

.ahg-punch-editor .ahg-pe-meta {
    font-size: 9px;
    color: var(--ahg-text-label);
    margin-bottom: 2px;
}

.ahg-punch-editor .ahg-pe-empty {
    font-size: 10px;
    color: var(--ahg-text-label);
    padding: 4px 0;
}

.ahg-punch-editor .ahg-pe-punch {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 12px;
    padding: 2px 0;
}

.ahg-punch-editor .ahg-pe-punch-time {
    font-weight: 700;
    min-width: 42px;
}

.ahg-punch-editor .ahg-pe-punch-time.ahg-pe-edit-time {
    cursor: pointer;
    text-decoration: underline dotted color-mix(in srgb, var(--ahg-primary) 55%, transparent);
}

.ahg-punch-editor .ahg-pe-punch-src {
    font-size: 9px;
    color: var(--ahg-text-label);
    flex: 1;
}

.ahg-punch-editor .ahg-pe-inline-input {
    width: 54px;
    font-size: 12px;
    font-weight: 700;
    background: var(--ahg-bg-card);
    color: var(--ahg-text);
    border: 1px solid var(--ahg-primary);
    border-radius: var(--ahg-radius);
    padding: 2px 5px;
    font-family: inherit;
}

.ahg-punch-editor .ahg-pe-hint {
    font-size: 9px;
    padding: 0 2px 4px 6px;
    color: var(--ahg-text-label);
}
.ahg-punch-editor .ahg-pe-hint--ok { color: var(--ahg-ok); }
.ahg-punch-editor .ahg-pe-hint--warn { color: var(--ahg-warn); }
.ahg-punch-editor .ahg-pe-hint--error { color: var(--ahg-danger); }

.ahg-punch-editor .ahg-pe-add-row {
    display: flex;
    gap: 4px;
    margin-top: 4px;
}

.ahg-punch-editor .ahg-pe-add-row input {
    flex: 1;
    background: var(--ahg-bg-card);
    color: var(--ahg-text);
    border: 1px solid var(--ahg-border);
    border-radius: var(--ahg-radius);
    padding: 4px 8px;
    font-family: inherit;
    font-size: 12px;
}

.ahg-punch-editor .ahg-pe-totals {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px;
    padding: 6px 0 0;
    border-top: 1px solid var(--ahg-border);
    margin-top: 2px;
}

.ahg-punch-editor .ahg-pe-total-item {
    text-align: center;
    padding: 4px;
    border-radius: var(--ahg-radius);
    background: var(--ahg-hover-bg);
}

.ahg-punch-editor .ahg-pe-total-lbl {
    font-size: 9px;
    color: var(--ahg-text-label);
    text-transform: uppercase;
    letter-spacing: .3px;
}

.ahg-punch-editor .ahg-pe-total-val {
    font-size: 13px;
    font-weight: 700;
    margin-top: 1px;
}

.ahg-punch-editor .ahg-pe-violations {
    font-size: 9px;
    color: var(--ahg-warn);
    margin-top: 2px;
}

.ahg-punch-editor .ahg-pe-actions {
    display: flex;
    gap: 6px;
    margin-top: 6px;
}

/* Guarda de descarte: fechar com edi\xE7\xF5es n\xE3o salvas pede confirma\xE7\xE3o inline */
.ahg-pe-confirm-bar {
    display: flex; align-items: center; justify-content: space-between; gap: 6px;
    padding: 6px 8px; margin-top: 4px;
    border: 1px solid color-mix(in srgb, var(--ahg-warn) 40%, transparent);
    background: color-mix(in srgb, var(--ahg-warn) 8%, transparent);
    border-radius: var(--ahg-radius);
    font-size: 10px;
}
.ahg-pe-confirm-bar .ahg-pe-confirm-msg { color: var(--ahg-warn); font-weight: 600; }
.ahg-pe-confirm-bar .ahg-pe-bar-actions { display: flex; gap: 4px; flex-shrink: 0; }

.ahg-day-edit-btn {
    position: absolute;
    top: 35px;
    left: 50%;
    transform: translateX(-50%);
    background: transparent;
    border: 1px solid transparent;
    color: var(--ahg-primary-strong);
    font-size: 9px;
    cursor: pointer;
    z-index: 12;
    opacity: .35;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 28px;
    min-width: 28px;
    padding: 3px 6px;
    line-height: 1;
    border-radius: 3px;
    transition: opacity .15s;
    pointer-events: auto;
    white-space: nowrap;
}
/* Sem :hover em touch \u2014 mant\xE9m o bot\xE3o leg\xEDvel por padr\xE3o em vez de s\xF3 no mouseover. */
@media (hover: none) {
    .ahg-day-edit-btn { opacity: .6; }
}

.v-calendar-weekly__day:hover .ahg-day-edit-btn {
    opacity: .75;
}

.ahg-day-edit-btn:focus-visible {
    opacity: 1;
}

.ahg-day-edit-btn:hover {
    opacity: 1 !important;
    background: color-mix(in srgb, var(--ahg-primary) 15%, transparent);
    border-color: color-mix(in srgb, var(--ahg-primary) 40%, transparent);
}

.ahg-day-edit-btn.has-overrides {
    opacity: .85;
    color: var(--ahg-warn);
    border-color: color-mix(in srgb, var(--ahg-warn) 35%, transparent);
    background: color-mix(in srgb, var(--ahg-warn) 8%, transparent);
}

.v-calendar-weekly__day.ahg-day-pending {
    outline: 2px solid color-mix(in srgb, var(--ahg-warn) 45%, transparent);
    outline-offset: -2px;
}

.ahg-day-request-badge {
    position: absolute; top: 4px; right: 4px;
    width: 16px; height: 16px; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    font-size: 11px; font-weight: 800; color: #fff;
    z-index: 11; pointer-events: auto; cursor: help;
    box-shadow: 0 1px 3px rgba(0,0,0,.3);
}
.ahg-day-request-badge.inclusao { background: var(--ahg-ok-strong); }
.ahg-day-request-badge.exclusao { background: var(--ahg-danger-strong); }
.ahg-day-request-badge.ambos { background: var(--ahg-warn-strong); }
.ahg-day-request-badge.solicitacao { background: var(--ahg-primary-strong); }

.ahg-day-punch-manual {
    color: var(--ahg-ok-strong) !important;
    font-weight: 700;
}

/* C\xF3digos de viola\xE7\xE3o (TUR \xB7 DIA \xB7 ...) \u2014 canto inferior esquerdo da c\xE9lula */
.ahg-day-violations {
    position: absolute; bottom: 4px; left: 4px;
    background: var(--ahg-neutral-strong); color: #fff;
    padding: 1px 5px; border-radius: 4px;
    font-size: 9px; font-weight: 800; letter-spacing: .3px;
    box-shadow: 0 1px 3px rgba(0,0,0,.2);
    z-index: 11; pointer-events: auto; cursor: help;
    white-space: nowrap; max-width: calc(100% - 8px);
    overflow: hidden; text-overflow: ellipsis;
}
.ahg-day-violations.is-warning { background: var(--ahg-warn-strong); }
.ahg-day-violations.is-critical { background: var(--ahg-danger-strong); }

#ahg-detail-modal {
    position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%);
    z-index: var(--z-detail-modal); max-height: 80vh; overflow: auto;
    background: var(--ahg-bg); border: 1px solid var(--ahg-border);
    border-radius: var(--ahg-radius-lg); min-width: 300px; max-width: 520px;
    font-family: 'Segoe UI', system-ui, sans-serif; color: var(--ahg-text);
    box-shadow: 0 8px 32px var(--ahg-shadow);
    display: flex; flex-direction: column;
}

.ahg-toast-region {
    position: fixed; bottom: 20px; right: 20px; z-index: var(--z-toast);
    display: flex; flex-direction: column; align-items: flex-end; gap: 8px;
    pointer-events: none;
}
.ahg-toast {
    background: var(--ahg-bg-card); color: var(--ahg-text);
    border: 1px solid var(--ahg-border); border-radius: var(--ahg-radius);
    padding: 12px 16px;
    box-shadow: 0 8px 32px var(--ahg-shadow);
    font-size: 13px;
    display: flex; align-items: center; gap: 10px;
    pointer-events: auto;
    animation: ahg-fadein .3s ease;
}
.ahg-toast-action { flex-shrink: 0; }
/* Bal\xE3o alinhado a um elemento do host (ex.: bot\xE3o de bater ponto): a regi\xE3o
   \xE9 posicionada via JS (positionToastRegion) e a seta aponta para a \xE2ncora. */
.ahg-toast-region--anchored { align-items: stretch; }
.ahg-toast-region--anchored .ahg-toast { position: relative; }
.ahg-toast-region--above .ahg-toast:last-child::after,
.ahg-toast-region--below .ahg-toast:first-child::before {
    content: ''; position: absolute; left: var(--ahg-toast-arrow-x, 24px);
    width: 10px; height: 10px; background: var(--ahg-bg-card);
    border: 1px solid var(--ahg-border); transform: rotate(45deg);
}
.ahg-toast-region--above .ahg-toast:last-child::after { bottom: -6px; border-top: none; border-left: none; }
.ahg-toast-region--below .ahg-toast:first-child::before { top: -6px; border-bottom: none; border-right: none; }
@keyframes ahg-fadein { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }

/* Assistente de fluxo de batidas */
.ahg-assistant {
    border: 1px solid color-mix(in srgb, var(--ahg-primary) 30%, var(--ahg-border));
    border-radius: var(--ahg-radius); padding: 10px; margin-bottom: 4px;
    background: color-mix(in srgb, var(--ahg-primary) 6%, transparent);
    display: flex; flex-direction: column; gap: 8px;
}
.ahg-as-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.ahg-as-title { font-size: 10px; font-weight: 700; letter-spacing: .5px; text-transform: uppercase; color: var(--ahg-text-label); display: inline-flex; align-items: center; gap: 4px; }
.ahg-as-presets { display: inline-flex; border: 1px solid var(--ahg-border); border-radius: 999px; overflow: hidden; flex-shrink: 0; }
.ahg-as-preset {
    border: none; background: transparent; color: var(--ahg-text-label);
    font-size: 10px; font-weight: 700; padding: 3px 10px; cursor: pointer;
    display: inline-flex; align-items: center; justify-content: center; min-height: 24px;
    transition: background .15s, color .15s;
}
.ahg-as-preset:hover { color: var(--ahg-text); }
.ahg-as-preset.active { background: var(--ahg-primary-strong); color: #fff; }
.ahg-as-next { display: flex; align-items: center; gap: 10px; }
.ahg-as-next-time { font-size: 30px; font-weight: 800; color: var(--ahg-primary); line-height: 1; }
.ahg-as-next-time.done { color: var(--ahg-ok); display: inline-flex; align-items: center; }
.ahg-as-next-info { display: flex; flex-direction: column; gap: 2px; }
.ahg-as-next-label { font-size: 11px; font-weight: 700; }
.ahg-as-next-window { font-size: 10px; color: var(--ahg-text-label); }
.ahg-as-alerts { display: flex; flex-direction: column; gap: 3px; }
.ahg-as-alert { display: flex; gap: 6px; align-items: baseline; font-size: 10px; }
.ahg-as-alert-badge { border-radius: 4px; padding: 0 5px; font-weight: 800; font-size: 9px; white-space: nowrap; }
.ahg-as-alert-badge.danger { background: color-mix(in srgb, var(--ahg-danger) 16%, transparent); color: var(--ahg-danger); }
.ahg-as-alert-badge.warn { background: color-mix(in srgb, var(--ahg-warn) 16%, transparent); color: var(--ahg-warn); }
.ahg-as-alert-badge.infos { background: color-mix(in srgb, var(--ahg-primary) 14%, transparent); color: var(--ahg-primary); }
.ahg-as-alert-msg { color: var(--ahg-text-label); }
.ahg-as-schedule { display: flex; flex-direction: column; gap: 2px; }
.ahg-as-step { display: flex; align-items: center; gap: 6px; font-size: 11px; padding: 2px 4px; border-radius: 4px; }
/* Esmaecer por cor (n\xE3o por opacity): mant\xE9m >=4.5:1 nos dois temas */
.ahg-as-step.done { color: var(--ahg-text-label); }
.ahg-as-step.done .ahg-as-step-time { font-weight: 400; color: var(--ahg-text-label); }
.ahg-as-step.done .ahg-as-step-icon { color: var(--ahg-ok); }
.ahg-as-step.next { background: color-mix(in srgb, var(--ahg-primary) 10%, transparent); font-weight: 700; }
.ahg-as-step-icon { width: 12px; text-align: center; color: var(--ahg-primary); }
.ahg-as-step-label { flex: 1; color: var(--ahg-text-label); }
.ahg-as-step-bound {
    display: flex; align-items: center; gap: 6px; font-size: 10px;
    padding: 1px 4px 1px 12px; border-radius: 4px; color: var(--ahg-text-label);
}
.ahg-as-step-bound .ahg-as-step-icon { color: var(--ahg-text-label); font-size: 10px; }
.ahg-as-step-bound .ahg-as-step-time { font-weight: 600; color: var(--ahg-text); }
.ahg-as-step-time { font-weight: 700; }
.ahg-as-step-cal { display: inline-flex; gap: 2px; min-width: 24px; }
.ahg-as-cal {
    text-decoration: none; color: var(--ahg-text-label); opacity: .75;
    display: inline-flex; align-items: center; justify-content: center; gap: 1px;
    min-width: 24px; min-height: 24px; border-radius: 4px;
    transition: opacity .15s, background .15s;
}
.ahg-as-cal:hover { opacity: 1; background: color-mix(in srgb, var(--ahg-primary) 10%, transparent); }
.ahg-as-cal-tag { font-size: 8px; font-weight: 800; line-height: 1; }
.ahg-as-ideal { font-size: 10px; color: var(--ahg-text-label); display: inline-flex; align-items: center; gap: 4px; }
.ahg-as-ideal b { color: var(--ahg-text); }

/* Vis\xE3o semanal (meta vs. trabalhado) */
.ahg-week { display: flex; flex-direction: column; gap: 3px; padding: 4px 0; }
.ahg-week-day { display: flex; align-items: center; gap: 6px; font-size: 10px; }
.ahg-week-day.today .ahg-week-lbl { color: var(--ahg-primary); font-weight: 800; }
.ahg-week-day.future { color: var(--ahg-text-label); }
.ahg-week-day.future .ahg-week-val { font-weight: 400; color: var(--ahg-text-label); }
.ahg-week-lbl { width: 24px; color: var(--ahg-text-label); font-weight: 700; }
.ahg-week-bar { flex: 1; height: 6px; border-radius: 3px; background: var(--ahg-border); overflow: hidden; }
.ahg-week-fill { height: 100%; background: var(--ahg-primary); border-radius: 3px; }
.ahg-week-val { min-width: 40px; text-align: right; font-weight: 700; }
.ahg-week-delta { min-width: 40px; text-align: right; }
.ahg-week-delta.pos { color: var(--ahg-ok); }
.ahg-week-delta.neg { color: var(--ahg-danger); }
.ahg-week-balance { font-size: 10px; color: var(--ahg-text-label); padding-top: 2px; }
.ahg-week-balance .pos { color: var(--ahg-ok); }
.ahg-week-balance .neg { color: var(--ahg-danger); }

/* Badge de inconsist\xEAncia (batidas \xEDmpares) \u2014 apenas passado/presente */
.ahg-day-inconsistency {
    position: absolute; top: 4px; left: 4px; line-height: 0;
    color: var(--ahg-warn-strong);
    z-index: 11; pointer-events: auto; cursor: help;
}

/* Marca discreta de dia em toler\xE2ncia (\xB110min) \u2014 quieta mas leg\xEDvel (>=3:1 sobre a p\xE1gina host clara) */
.ahg-day-tolerance {
    position: absolute; bottom: 4px; right: 4px; line-height: 0;
    color: var(--ahg-neutral-strong);
    opacity: .8; z-index: 11; pointer-events: auto; cursor: help;
}

/* \xCDcones SVG inline \u2014 herdam a cor do texto */
.ahg-icon { flex-shrink: 0; vertical-align: -2px; }
.ahg-pe-hint, .ahg-pe-violations { display: flex; align-items: center; gap: 3px; flex-wrap: wrap; }

/* Expans\xE3o de dados densos */
.ahg-details { display: block; }
.ahg-details summary.a-sec { cursor: pointer; list-style: none; user-select: none; }
.ahg-details summary.a-sec::-webkit-details-marker { display: none; }
.ahg-details summary.a-sec::before { content: '\u25B8 '; }
.ahg-details[open] summary.a-sec::before { content: '\u25BE '; }

.ahg-time-display { font-size: 28px; }
.ahg-items-center { align-items: center; }
.ahg-flex-wrap { flex-wrap: wrap; }
.ahg-flex-1 { flex: 1; }
.ahg-gap-4 { gap: 4px; }
.ahg-gap-8 { gap: 8px; }
.ahg-text-right { text-align: right; }
.ahg-color-pos { color: var(--ahg-ok); }
.ahg-color-neg { color: var(--ahg-danger); }
.ahg-pe-row--warn { border: 1px solid color-mix(in srgb, var(--ahg-warn) 40%, transparent); border-radius: var(--ahg-radius); background: color-mix(in srgb, var(--ahg-warn) 8%, transparent); padding: 2px 4px; }
.ahg-pe-row--error { border: 1px solid color-mix(in srgb, var(--ahg-danger) 45%, transparent); border-radius: var(--ahg-radius); background: color-mix(in srgb, var(--ahg-danger) 10%, transparent); padding: 2px 4px; }
.ahg-label-inline { font-size: 13px; cursor: pointer; }
.ahg-modal-hint { font-size: 12px; margin: 6px 0; }
.ahg-modal-hint--info { color: var(--ahg-info); }
.ahg-modal-hint--error { color: var(--ahg-danger); }
.ahg-modal-hint--ok { color: var(--ahg-ok); }
/* Banner de cabe\xE7alho dentro do modal do host (fundo claro do MUI): o texto
   herda a cor do host (contraste garantido) e o estado vem da faixa + tinta. */
.ahg-modal-hint--banner {
    --ahg-hint-c: var(--ahg-info);
    display: block; box-sizing: border-box; width: 100%;
    margin: 0 0 12px; padding: 10px 14px;
    border-radius: 8px; border-left: 4px solid var(--ahg-hint-c);
    background: color-mix(in srgb, var(--ahg-hint-c) 12%, transparent);
    color: inherit; font-size: 14px; font-weight: 600; line-height: 1.35; text-align: left;
}
.ahg-modal-hint--banner.ahg-modal-hint--ok { --ahg-hint-c: var(--ahg-ok); }
.ahg-modal-hint--banner.ahg-modal-hint--error { --ahg-hint-c: var(--ahg-danger); }
.ahg-modal-hint--banner.ahg-modal-hint--info { --ahg-hint-c: var(--ahg-info); }

/* Ancoragem em borda \u2014 "importante para quando est\xE1 com janela reduzida":
   o painel fica colado numa borda e nunca cai fora da tela. Vira uma barra
   compacta por padr\xE3o; expande por clique como overlay na mesma borda. */
.ahg-dock-menu-wrap { position: relative; display: inline-flex; }
.ahg-dock-trigger { opacity: .6; }
.ahg-dock-trigger:hover { opacity: 1; }
.ahg-dock-menu {
    /* position: fixed (n\xE3o absolute) \u2014 escapa do overflow:hidden do painel,
       que sen\xE3o corta as op\xE7\xF5es de baixo quando o conte\xFAdo acima \xE9 curto.
       top/left s\xE3o calculados em JS a partir do gatilho (bindDockMenu). */
    position: fixed;
    display: flex; flex-direction: column; min-width: 120px;
    background: var(--ahg-bg-card); border: 1px solid var(--ahg-border);
    border-radius: var(--ahg-radius); box-shadow: 0 8px 32px var(--ahg-shadow);
    padding: 4px; z-index: var(--z-dropdown);
}
.ahg-dock-menu[hidden] { display: none; }
.ahg-dock-option {
    display: flex; align-items: center; gap: 6px;
    border: none; background: transparent; color: var(--ahg-text);
    font-size: 11px; font-weight: 600; text-align: left;
    padding: 6px 8px; border-radius: var(--ahg-radius); cursor: pointer;
    min-height: 28px; font-family: inherit;
}
.ahg-dock-option:hover { background: var(--ahg-hover-bg); }
.ahg-dock-option.active { color: var(--ahg-primary); font-weight: 800; }

.ahg-dock-bar {
    display: none; align-items: center; gap: 8px; cursor: pointer;
    padding: 10px 14px; border-radius: var(--ahg-radius-lg);
    font-size: 11px; font-weight: 700; color: var(--ahg-text);
    background: var(--ahg-bg); border: 1px solid var(--ahg-border);
    box-shadow: 0 8px 32px var(--ahg-shadow); white-space: nowrap;
    transition: background .15s;
}
.ahg-dock-bar:hover { background: var(--ahg-hover-bg); }
.ahg-dock-bar-time { font-size: 16px; font-weight: 800; color: var(--ahg-primary); }
.ahg-dock-bar-label { color: var(--ahg-text-label); font-size: 9px; text-transform: uppercase; letter-spacing: .4px; }

/* .ahg-dock-collapsed funciona ancorado (borda/canto) OU livre (variante
   minimalista flutuante) \u2014 o pino/reflow \xE9 s\xF3 do modo ancorado. */
.ahg-panel.ahg-dock-collapsed .ahg-dock-bar { display: flex; }
#ahg-panel.ahg-dock-collapsed,
#ahg-batida-panel.ahg-dock-collapsed {
    background: transparent; border: none; box-shadow: none;
    min-width: 0; max-width: none; max-height: none; overflow: visible;
}
.ahg-panel.ahg-dock-collapsed > .a-tit,
.ahg-panel.ahg-dock-collapsed > .a-body,
.ahg-panel.ahg-dock-collapsed > .a-foot { display: none; }

#ahg-panel.ahg-docked.ahg-dock-expanded,
#ahg-batida-panel.ahg-docked.ahg-dock-expanded { max-height: calc(100vh - 16px); }

/* Topo/rodap\xE9 expandido: faixa horizontal de largura total (left/right via JS).
   O conte\xFAdo, que \xE9 uma lista plana de se\xE7\xF5es e linhas, vira colunas lado a
   lado \u2014 a altura cai e o reflow empurra a p\xE1gina bem menos. */
#ahg-panel.ahg-dock-strip,
#ahg-batida-panel.ahg-dock-strip {
    min-width: 0; max-width: none; width: auto;
    max-height: min(50vh, 420px);
}
.ahg-panel.ahg-dock-strip > .a-body {
    display: block;
    column-width: 250px; column-gap: 24px;
    column-rule: 1px solid var(--ahg-border);
}
.ahg-panel.ahg-dock-strip > .a-body > * {
    break-inside: avoid; margin-bottom: 4px;
}
.ahg-panel.ahg-dock-strip > .a-body > .a-sec { break-after: avoid; }
/* Divis\xF3rias horizontais n\xE3o fazem sentido entre colunas \u2014 o column-rule separa. */
.ahg-panel.ahg-dock-strip > .a-body > hr.a-div { display: none; }
.ahg-panel.ahg-dock-strip > .a-body > .a-sec:not(:first-child) { margin-top: 8px; }

/* P\xEDlula minimalista com a sequ\xEAncia dos pr\xF3ximos hor\xE1rios (Zen desligado) */
.ahg-dock-bar--seq { gap: 8px; flex-wrap: nowrap; white-space: nowrap; }
.ahg-dock-step { display: inline-flex; align-items: baseline; gap: 4px; }
.ahg-dock-step:not(.is-next) .ahg-dock-bar-time { font-size: 13px; color: var(--ahg-text); opacity: .8; }
.ahg-dock-sep { color: var(--ahg-text-label); }
.ahg-dock-step.is-done { opacity: .5; }
.ahg-dock-step.is-done .ahg-dock-bar-time { text-decoration: line-through; text-decoration-thickness: 1px; }
.ahg-dock-step.is-goal .ahg-dock-bar-time { color: var(--ahg-warn); }
.ahg-dock-bar--stack { flex-direction: column; align-items: flex-start; gap: 2px; }
.ahg-dock-bar--stack .ahg-dock-step { gap: 6px; }
.ahg-dock-option--toggle { border-top: 1px solid var(--ahg-border); margin-top: 4px; padding-top: 8px; }

/* Logger \u2014 atalho do espelho com o estado da sincroniza\xE7\xE3o embutido */
/* Link compacto ao lado do t\xEDtulo "\xDAltima batida" */
.ahg-sec-action { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.ahg-mirror-link {
    display: inline-flex; align-items: center; gap: 5px;
    font-size: 10px; font-weight: 600; letter-spacing: 0; text-transform: none;
    color: var(--ahg-primary); text-decoration: none;
    padding: 2px 8px; border: 1px solid var(--ahg-border); border-radius: 999px;
}
.ahg-mirror-link:hover, .ahg-mirror-link:focus-visible { background: var(--ahg-hover-bg); text-decoration: underline; }
.ahg-sync-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; background: var(--ahg-ok); }
.ahg-sync--cache .ahg-sync-dot { background: var(--ahg-info); }
.ahg-sync--stale .ahg-sync-dot,
.ahg-sync--none .ahg-sync-dot { background: var(--ahg-warn); }
.ahg-sync-label { font-size: 10px; font-weight: 600; color: var(--ahg-text-label); text-transform: uppercase; letter-spacing: .3px; }

/* Logger \u2014 hist\xF3rico do m\xEAs atual + anterior com ajuste manual */
.ahg-hist-month { margin: 2px 0 6px; }
.ahg-hist-month-title {
    cursor: pointer; list-style: none; user-select: none;
    font-size: 11px; font-weight: 700; text-transform: capitalize; color: var(--ahg-text);
    padding: 4px 0;
}
.ahg-hist-month-title::-webkit-details-marker { display: none; }
.ahg-hist-month-title::before { content: '\u25B8 '; color: var(--ahg-text-label); }
.ahg-hist-month[open] > .ahg-hist-month-title::before { content: '\u25BE '; }
.ahg-hist-month-title small { font-weight: 500; color: var(--ahg-text-label); text-transform: none; }
.ahg-hist-list { list-style: none; margin: 0; padding: 0; max-height: 260px; overflow-y: auto; }
.ahg-hist-day {
    display: grid; grid-template-columns: max-content minmax(0, 1fr) auto auto; align-items: center; gap: 4px 10px;
    padding: 4px 6px; border-radius: var(--ahg-radius); font-size: 11px;
}
.ahg-hist-day:hover { background: var(--ahg-hover-bg); }
.ahg-hist-day.is-today { background: color-mix(in srgb, var(--ahg-primary) 8%, transparent); }
.ahg-hist-day.is-today .ahg-hist-date,
.ahg-hist-day.is-today .ahg-hist-punch { color: var(--ahg-primary); font-weight: 700; }
.ahg-hist-day.is-manual { box-shadow: inset 3px 0 0 var(--ahg-warn); }
.ahg-hist-date { color: var(--ahg-text-label); white-space: nowrap; }
.ahg-hist-punches { display: grid; grid-template-columns: repeat(4, minmax(0, 5ch)); gap: 2px 6px; font-variant-numeric: tabular-nums; min-width: 0; }
.ahg-hist-punch { font-weight: 600; white-space: nowrap; }
.ahg-hist-empty { grid-column: 1 / -1; }
.ahg-hist-more {
    justify-self: start; white-space: nowrap; cursor: help; font-size: 10px; font-weight: 700;
    color: var(--ahg-primary); border: 1px solid color-mix(in srgb, var(--ahg-primary) 40%, transparent);
    border-radius: 999px; padding: 0 5px; line-height: 15px;
}
.ahg-hist-badge-slot { width: 17px; }
.ahg-hist-empty { color: var(--ahg-text-label); font-style: italic; }
.ahg-hist-badge {
    display: inline-flex; align-items: center; gap: 3px; white-space: nowrap;
    font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: .3px;
    color: var(--ahg-warn); border: 1px solid color-mix(in srgb, var(--ahg-warn) 45%, transparent);
    border-radius: 999px; padding: 1px 6px;
}
.ahg-hist-edit {
    grid-column: 4; background: none; border: 1px solid transparent; border-radius: var(--ahg-radius);
    color: var(--ahg-text-label); cursor: pointer; padding: 3px 5px; line-height: 0;
}
.ahg-hist-edit:hover, .ahg-hist-edit:focus-visible { color: var(--ahg-primary); border-color: var(--ahg-border); }

/* Prazo/piso do planejador de banco de horas */
.ahg-bank-goal-form, .ahg-bank-plan, .ahg-bank-manual { display: flex; flex-direction: column; gap: 8px; padding: 4px 0; }
.ahg-bank-form-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 11px; }
.ahg-bank-input {
    background: var(--ahg-bg-card); color: var(--ahg-text);
    border: 1px solid var(--ahg-border); border-radius: var(--ahg-radius);
    padding: 4px 8px; font-size: 11px; font-family: inherit;
}
.ahg-bank-input-sm { width: 56px; }
.ahg-bank-hint { font-size: 10px; color: var(--ahg-text-label); display: flex; align-items: center; gap: 4px; }
.ahg-bank-hint--warn { color: var(--ahg-warn); }
.ahg-bank-hint--ok { color: var(--ahg-ok); }
.ahg-bank-days { display: flex; flex-direction: column; gap: 3px; }
.ahg-bank-day { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 11px; padding: 4px 6px; border-radius: var(--ahg-radius); }
.ahg-bank-day.today { background: color-mix(in srgb, var(--ahg-primary) 10%, transparent); font-weight: 700; }
.ahg-bank-day-lbl { color: var(--ahg-text-label); }
.ahg-bank-day-val b { color: var(--ahg-primary); }

@media (max-width: 480px) {
    #ahg-panel { min-width: auto; width: calc(100vw - 40px); right: 10px; left: 10px; }
    #ahg-batida-panel { min-width: auto; max-width: none; left: 10px; right: 10px; }
    #ahg-detail-modal { min-width: auto; width: calc(100vw - 20px); max-width: none; }
    .ahg-punch-editor { min-width: auto; width: calc(100vw - 20px); max-width: none; }
    #ahg-fab { right: 10px !important; bottom: 10px !important; }
    /* R\xF3tulos longos n\xE3o cabem numa linha ao lado do valor em telas estreitas. */
    .a-lbl { white-space: normal; }
}

/* Movimento reduzido \u2014 respeitado em todos os elementos do painel (convidado discreto: n\xE3o afeta a p\xE1gina host) */
@media (prefers-reduced-motion: reduce) {
    .ahg-fab, .ahg-floating-panel, .ahg-btn,
    .ahg-privacy-btn, .a-x, .ahg-as-preset, .ahg-as-cal,
    .ahg-toggle-track, .ahg-toggle-thumb, .ahg-day-edit-btn {
        transition-duration: .01ms !important;
    }
    .ahg-toast { animation: none !important; }
}
`;
  function injectCSS() {
    if (document.getElementById(CSS_ID)) return;
    const style = document.createElement("style");
    style.id = CSS_ID;
    style.textContent = CSS_TOKENS + CSS_COMPONENTS;
    document.head.appendChild(style);
  }
  function applyTheme(theme) {
    const root = document.documentElement;
    if (!root) return;
    if (theme === "auto") {
      const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
      root.setAttribute("data-theme", prefersDark ? "dark" : "light");
    } else if (theme === "light") {
      root.setAttribute("data-theme", "light");
    } else {
      root.setAttribute("data-theme", "dark");
    }
  }

  // src/shared/dom-builder.js
  function el(tag, options = {}) {
    const {
      id,
      className,
      classes,
      attrs,
      style,
      text,
      html,
      children,
      on,
      dataset
    } = options;
    const element = document.createElement(tag);
    if (id) element.id = id;
    if (className) element.className = className;
    if (classes) element.classList.add(...classes.filter(Boolean));
    if (attrs) {
      Object.entries(attrs).forEach(([key, value]) => {
        if (value !== void 0 && value !== null) {
          element.setAttribute(key, String(value));
        }
      });
    }
    if (style) {
      Object.entries(style).forEach(([key, value]) => {
        if (value !== void 0 && value !== null) {
          element.style[key] = value;
        }
      });
    }
    if (dataset) {
      Object.entries(dataset).forEach(([key, value]) => {
        element.dataset[key] = value;
      });
    }
    if (text !== void 0) element.textContent = text;
    if (html !== void 0) element.innerHTML = html;
    if (children) {
      children.forEach((child) => {
        if (child == null) return;
        if (typeof child === "string") {
          element.appendChild(document.createTextNode(child));
        } else if (child instanceof Node) {
          element.appendChild(child);
        } else if (Array.isArray(child)) {
          child.forEach((c) => {
            if (c == null) return;
            element.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
          });
        }
      });
    }
    if (on) {
      Object.entries(on).forEach(([event, handler]) => {
        element.addEventListener(event, handler);
      });
    }
    return element;
  }

  // src/mirror/details-modal.js
  function abrirDetalhes(dias) {
    const existing = document.getElementById("ahg-detail-modal");
    if (existing) {
      existing.remove();
      return;
    }
    const modal = el("div", {
      id: "ahg-detail-modal",
      className: "ahg-panel",
      // region (não dialog): sem backdrop nem focus trap, mesmo raciocínio do Punch Editor.
      attrs: { tabindex: "-1", role: "region", "aria-label": "Detalhes do m\xEAs" }
    });
    const registros = dias.filter((x) => !x.isFuture && x.data.getMonth() === (/* @__PURE__ */ new Date()).getMonth()).sort((a, b) => a.data - b.data);
    const bodyChildren = [];
    let saldoSemAcum = 0;
    let semanaAnterior = null;
    registros.forEach((d) => {
      const semana = getWeekNumber(d.data);
      if (semana !== semanaAnterior) {
        if (semanaAnterior !== null) {
          bodyChildren.push(el("div", { className: "a-div" }));
        }
        bodyChildren.push(el("div", { className: "a-sec", text: `Semana ${semana}` }));
        semanaAnterior = semana;
        saldoSemAcum = 0;
      }
      const saldoEfetivo = saldoComTolerancia(d);
      saldoSemAcum += saldoEfetivo;
      const diaSem = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "S\xE1b"][d.data.getDay()];
      const dentroTolerancia = d.batidas.length > 0 && Math.abs(d.saldo) <= CONFIG.TOLERANCIA;
      const row = el("div", {
        className: `a-row ${d.isBusinessDay ? "infos" : "neu"}`,
        children: [
          el("span", {
            className: "a-lbl",
            text: `${diaSem} ${String(d.data.getDate()).padStart(2, "0")}/${String(d.data.getMonth() + 1).padStart(2, "0")}`
          }),
          el("span", {
            className: `a-val ${d.saldo >= 0 ? "pos" : "neg"}`,
            // html (não text): renderText já escapa — exportação CSV
            // continua com os valores reais de propósito (ver exportarCsvMensal).
            html: `${renderText(d.batidas.join(" ") || "-")} ${dentroTolerancia ? "\u26AA" : ""} `,
            children: [
              el("small", { text: `${renderMinutes(d.trabalhado)} / saldo ${renderMinutes(d.saldo)} / sem ${renderMinutes(saldoSemAcum)}` })
            ]
          })
        ]
      });
      bodyChildren.push(row);
    });
    const closeBtn = el("button", {
      id: "ahg-detail-close",
      className: "a-x",
      attrs: { type: "button", title: "Fechar", "aria-label": "Fechar detalhes do m\xEAs" },
      html: icon("x", { size: 14 })
    });
    closeBtn.addEventListener("click", () => modal.remove());
    const header = el("div", {
      className: "a-tit",
      children: [
        el("span", { html: `${icon("calendar", { size: 14 })} Detalhes do M\xEAs` }),
        closeBtn
      ]
    });
    const body = el("div", {
      className: "a-body",
      children: bodyChildren
    });
    modal.append(header, body);
    document.body.appendChild(modal);
    makeDraggable(modal, ".a-tit");
    modal.addEventListener("click", (e) => {
      if (e.target === modal) modal.remove();
    });
    modal.addEventListener("keydown", (e) => {
      if (e.key === "Escape") modal.remove();
    });
    modal.focus();
  }
  function describeShifts(dia, now = dia?.isToday ? nowMin() : 1440) {
    const pairs = buildShiftPairs(dia, now).filter((p) => !p.countsForPrevDay);
    const turnos = pairs.map((p) => {
      const saida = p.aberto ? "aberto" : `${p.saida}${p.saidaNextDay ? " +1d" : ""}`;
      return `${p.entrada}\u2192${saida} (${fmtMin(p.total)})`;
    }).join(" | ");
    let intervalo = null;
    for (let i = 1; i < pairs.length; i++) {
      const prev = pairs[i - 1];
      if (prev.aberto) break;
      const gap = (toMin(pairs[i].entrada) - toMin(prev.saida) + 1440) % 1440;
      intervalo = (intervalo || 0) + gap;
    }
    return { turnos, intervalo };
  }
  function exportarCsvMensal(dias) {
    const hoje = /* @__PURE__ */ new Date();
    const diasSemana = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "S\xE1b"];
    const registros = dias.filter((x) => !x.isFuture && x.data.getMonth() === hoje.getMonth()).sort((a, b) => a.data - b.data);
    const comBatidas = registros.filter((x) => x.batidas.length > 0);
    const uteis = registros.filter((x) => x.isBusinessDay);
    const totalMes = uteis.reduce((a, b) => a + b.trabalhado, 0);
    const saldoMes = uteis.reduce((a, b) => a + saldoComTolerancia(b), 0);
    const media = comBatidas.length > 0 ? totalMes / comBatidas.length : 0;
    const sep = ";";
    const cabecalhoResumo = [
      ["Per\xEDodo", `${String(hoje.getMonth() + 1).padStart(2, "0")}/${hoje.getFullYear()}`],
      ["Gerado em", formatDateKey(hoje)],
      ["Carga di\xE1ria", fmtMin(CONFIG.CARGA_DIARIA)],
      ["M\xE1x. turno", fmtMin(CONFIG.MAX_HORAS_TURNO)],
      ["M\xE1x. dia", fmtMin(CONFIG.MAX_HORAS_DIA)],
      ["Toler\xE2ncia (min)", CONFIG.TOLERANCIA],
      ["Horas realizadas", fmtMin(totalMes)],
      ["Saldo mensal", fmtMin(saldoMes)],
      ["Dias registrados", comBatidas.length],
      ["Dias \xFAteis", uteis.length],
      ["M\xE9dia di\xE1ria", fmtMin(media)]
    ].map(([k, v]) => `"${k}"${sep}"${v}"`);
    const cabecalhoDados = [
      "Data",
      "Dia",
      "Semana",
      "\xDAtil",
      "Feriado",
      "Qtd. batidas",
      "Turnos",
      "Intervalo",
      "Trabalhado",
      "Saldo dia",
      "Saldo semana",
      "Saldo m\xEAs"
    ].map((v) => `"${v}"`).join(sep);
    let saldoMesAcum = 0;
    let saldoSemAcum = 0;
    let semanaAnterior = null;
    const linhas = registros.map((d) => {
      const semana = getWeekNumber(d.data);
      if (semana !== semanaAnterior) {
        saldoSemAcum = 0;
        semanaAnterior = semana;
      }
      const b = d.batidas;
      const { turnos, intervalo } = describeShifts(d);
      const saldoEfetivo = saldoComTolerancia(d);
      saldoMesAcum += saldoEfetivo;
      saldoSemAcum += saldoEfetivo;
      return [
        d.data.toLocaleDateString("pt-BR"),
        diasSemana[d.data.getDay()],
        semana,
        d.isBusinessDay ? "Sim" : "N\xE3o",
        d.isHoliday ? `Sim (\xD7${String(holidayMultiplier()).replace(".", ",")})` : "N\xE3o",
        b.length,
        turnos,
        intervalo !== null ? fmtMin(intervalo) : "",
        b.length > 0 ? fmtMin(d.trabalhado) : "",
        d.isBusinessDay ? fmtMin(d.saldo) : "",
        fmtMin(saldoSemAcum),
        fmtMin(saldoMesAcum)
      ].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(sep);
    });
    const secaoBatidas = ['"Batidas"', buildCsvBatidasVertical(dias, hoje)];
    const conteudo = [...cabecalhoResumo, "", cabecalhoDados, ...linhas, "", ...secaoBatidas].join("\r\n");
    downloadCsv(conteudo, `Ahgora_${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}.csv`);
  }
  var csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  function buildCsvBatidasVertical(dias, hoje = /* @__PURE__ */ new Date()) {
    const diasSemana = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "S\xE1b"];
    const header = ["Data", "Dia", "Semana", "\xDAtil", "Feriado", "Batida", "Num.Batida"].map(csvCell).join(";");
    const linhas = [];
    (dias || []).filter((x) => !x.isFuture && x.data.getMonth() === hoje.getMonth()).sort((a, b) => a.data - b.data).forEach((d) => {
      const base = [
        d.data.toLocaleDateString("pt-BR"),
        diasSemana[d.data.getDay()],
        getWeekNumber(d.data),
        d.isBusinessDay ? "Sim" : "N\xE3o",
        d.isHoliday ? "Sim" : "N\xE3o"
      ];
      const batidas = d.batidas || [];
      if (!batidas.length) {
        linhas.push([...base, "", ""].map(csvCell).join(";"));
        return;
      }
      batidas.forEach((b, i) => linhas.push([...base, b, i + 1].map(csvCell).join(";")));
    });
    return [header, ...linhas].join("\r\n");
  }
  function exportarCsvBatidas(dias) {
    const hoje = /* @__PURE__ */ new Date();
    downloadCsv(
      buildCsvBatidasVertical(dias, hoje),
      `Ahgora_batidas_${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}.csv`
    );
  }
  function downloadCsv(conteudo, filename) {
    const blob = new Blob(["\uFEFF" + conteudo], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 5e3);
  }

  // src/logger/punch-history.js
  var LOGGER_HISTORY_MAX_ENTRIES = 100;
  function getPunchHistory() {
    return gmGetJson(STORAGE_KEYS.PUNCH_HISTORY, []);
  }
  function setPunchHistory(history) {
    gmSetJson(STORAGE_KEYS.PUNCH_HISTORY, history.slice(0, LOGGER_HISTORY_MAX_ENTRIES));
    bus.emit("punch-history:changed");
  }
  function savePunch(time, date = /* @__PURE__ */ new Date(), timestamp = Date.now()) {
    const normalized = normalizePunchTime(time);
    if (!normalized) return false;
    const dateKey = formatDateKey(date);
    const history = getPunchHistory();
    const exists = history.some(
      (entry) => entry.dateKey === dateKey && entry.time === normalized
    );
    if (exists) return false;
    history.unshift({ time: normalized, dateKey, timestamp });
    setPunchHistory(history);
    return true;
  }
  function findTodayLocalPunchIndex(history, time, startMs, endMs) {
    return history.findIndex((entry) => {
      const ts = entry.timestamp;
      return entry.time === time && ts >= startMs && ts <= endMs;
    });
  }
  function removeTodayLocalPunch(time, startMs, endMs) {
    const history = getPunchHistory();
    const idx = findTodayLocalPunchIndex(history, time, startMs, endMs);
    if (idx === -1) return { ok: false, message: "Batida n\xE3o encontrada" };
    history.splice(idx, 1);
    setPunchHistory(history);
    return { ok: true, message: "Batida removida" };
  }
  function syncDayLocalHistory(dateKey, targetPunches = []) {
    if (!dateKey) return false;
    const keepSet = new Set((targetPunches || []).map((t) => normalizePunchTime(t)).filter(Boolean));
    const history = getPunchHistory();
    const filtered = history.filter((entry) => {
      const entryDateKey = entry.dateKey || (Number.isFinite(entry.timestamp) ? formatDateKey(new Date(entry.timestamp)) : "");
      if (entryDateKey !== dateKey) return true;
      return keepSet.has(entry.time);
    });
    if (filtered.length === history.length) return false;
    setPunchHistory(filtered);
    return true;
  }
  function clearDayLocalHistory(dateKey = formatDateKey()) {
    if (!dateKey) return [];
    const history = getPunchHistory();
    const removed = [];
    const kept = [];
    history.forEach((entry) => {
      const entryDateKey = entry.dateKey || (Number.isFinite(entry.timestamp) ? formatDateKey(new Date(entry.timestamp)) : "");
      if (entryDateKey === dateKey) removed.push(entry);
      else kept.push(entry);
    });
    if (removed.length === 0) return [];
    setPunchHistory(kept);
    return removed;
  }
  function reconcileTodayLocalHistoryWithMirror(history, mirrorPunches, todayStartMs, todayEndMs, { mirrorSyncedAtMs = null } = {}) {
    const mirrorSet = new Set(mirrorPunches || []);
    const hasFreshMirrorSync = Number.isFinite(mirrorSyncedAtMs);
    const kept = [];
    let removedCount = 0;
    (history || []).forEach((entry) => {
      const ts = entry.timestamp;
      const isToday = ts >= todayStartMs && ts <= todayEndMs;
      if (isToday && (mirrorSet.has(entry.time) || hasFreshMirrorSync && ts <= mirrorSyncedAtMs)) {
        removedCount++;
        return;
      }
      kept.push(entry);
    });
    return { history: kept, removedCount };
  }

  // src/mirror/punch-editor.js
  var openEditors = /* @__PURE__ */ new Map();
  bus.on("privacy:changed", () => {
    openEditors.forEach((render) => render());
  });
  function getLocalDayPunches() {
    return gmGetJson(STORAGE_KEYS.LOCAL_DAY_PUNCHES, {});
  }
  function setLocalDayPunches(overrides) {
    gmSetJson(STORAGE_KEYS.LOCAL_DAY_PUNCHES, overrides);
  }
  function getOverridesForDay(dateKey) {
    return getLocalDayPunches()[dateKey] || [];
  }
  function saveOverridesForDay(dateKey, punches) {
    const overrides = getLocalDayPunches();
    if (punches && punches.length > 0) {
      overrides[dateKey] = punches;
    } else {
      delete overrides[dateKey];
    }
    setLocalDayPunches(overrides);
  }
  function getLocalDayTypes() {
    return gmGetJson(STORAGE_KEYS.LOCAL_DAY_TYPES, {});
  }
  function getDayType(dateKey) {
    return getLocalDayTypes()[dateKey] || "normal";
  }
  function saveDayType(dateKey, type) {
    const types = getLocalDayTypes();
    if (type === "abono" || type === "falta") {
      types[dateKey] = type;
    } else {
      delete types[dateKey];
    }
    gmSetJson(STORAGE_KEYS.LOCAL_DAY_TYPES, types);
  }
  function bringEditorToFront(editor) {
    document.querySelectorAll(".ahg-punch-editor").forEach((p) => {
      p.style.zIndex = "";
    });
    editor.style.zIndex = "var(--z-punch-editor-front)";
  }
  function openPunchEditor({ dateKey, dateLabel, mirrorPunches = [], localPunches = [], onSave, targetEl }) {
    let dayType = getDayType(dateKey);
    const editorId = `ahg-punch-editor-${dateKey}`;
    let existing = document.getElementById(editorId);
    if (existing) {
      if (existing._ahgDragCleanup) existing._ahgDragCleanup();
      existing.remove();
    }
    const editor = el("div", {
      id: editorId,
      className: "ahg-panel ahg-punch-editor",
      // region (não dialog): não há backdrop nem focus trap, e vários
      // editores ficam abertos ao mesmo tempo — o rótulo é o que diferencia
      // um do outro pro leitor de tela.
      attrs: { "data-date-key": dateKey, tabindex: "-1", role: "region", "aria-label": `Editor de batidas \u2014 ${dateLabel || dateKey}` }
    });
    editor.style.top = "80px";
    editor.style.left = "50%";
    editor.style.transform = "translateX(-50%)";
    if (targetEl) {
      const dayEl = targetEl.closest(".v-calendar-weekly__day") || targetEl;
      const rect = dayEl.getBoundingClientRect();
      const panelW = 270;
      const leftCandidate = rect.right + 10;
      const left = leftCandidate + panelW + 10 > window.innerWidth ? Math.max(rect.left - panelW - 10, 10) : leftCandidate;
      editor.style.transform = "none";
      editor.style.left = `${left}px`;
      editor.style.top = `${Math.max(rect.top, 10)}px`;
    }
    let working = localPunches.length > 0 ? [...localPunches] : [...mirrorPunches];
    let committed = [...working];
    let editingIdx = null;
    let confirmingClose = false;
    const isDirty = () => JSON.stringify(working) !== JSON.stringify(committed);
    function clampEditorToViewport() {
      const rect = editor.getBoundingClientRect();
      const maxLeft = Math.max(0, window.innerWidth - rect.width);
      const maxTop = Math.max(0, window.innerHeight - rect.height);
      editor.style.transform = "none";
      editor.style.left = `${Math.min(Math.max(0, rect.left), maxLeft)}px`;
      editor.style.top = `${Math.min(Math.max(0, rect.top), maxTop)}px`;
    }
    window.addEventListener("resize", clampEditorToViewport);
    function closeEditor({ force = false } = {}) {
      if (!force && isDirty()) {
        confirmingClose = true;
        render();
        return;
      }
      if (editor._ahgDragCleanup) editor._ahgDragCleanup();
      window.removeEventListener("resize", clampEditorToViewport);
      openEditors.delete(dateKey);
      editor.remove();
    }
    function getPunchHint(batidas, idx) {
      if (!batidas || idx < 0 || idx >= batidas.length) return null;
      const total = batidas.length;
      if (idx % 2 === 0) {
        if (idx === total - 1 && total % 2 !== 0) {
          return { level: "ok", text: "turno aberto" };
        }
        return { level: "ok", text: "entrada" };
      }
      const entrada = toMin(batidas[idx - 1]);
      const saida = toMin(batidas[idx]);
      if (entrada === null || saida === null) return null;
      const duracao = saida - entrada;
      const severity = classifyShiftDuration(duracao);
      if (severity === "danger") {
        return { level: "error", text: `turno ${fmtMin(duracao)} > 6h` };
      }
      return { level: severity, text: `turno ${fmtMin(duracao)}` };
    }
    function renderHint(hint) {
      if (!hint) return null;
      const hintIcon = hint.level === "ok" ? icon("check", { size: 10 }) : icon("triangle-alert", { size: 10 });
      return el("div", {
        className: `ahg-pe-hint ahg-pe-hint--${hint.level}`,
        html: `${hintIcon} ${escapeHtml(hint.text)}`
      });
    }
    function renderPunchRow(time, idx, { hasOverrides, mirrorSet }) {
      const isMirror = mirrorSet.has(time) && !hasOverrides;
      const isEditing = editingIdx === idx && !isMirror;
      const hint = getPunchHint(working, idx);
      const rowClasses = ["ahg-pe-punch"];
      if (hint?.level === "error") rowClasses.push("ahg-pe-row--error");
      else if (hint?.level === "warn") rowClasses.push("ahg-pe-row--warn");
      const row = el("div", { className: rowClasses.join(" ") });
      if (isEditing) {
        const input = el("input", {
          className: "ahg-pe-inline-input",
          attrs: { type: "text", value: time, maxlength: "5", placeholder: "HH:MM", "aria-label": "Hor\xE1rio (HH:MM)" },
          dataset: { idx: String(idx) }
        });
        const confirmBtn = el("button", {
          className: "ahg-btn ahg-btn-sm ahg-pe-confirm",
          attrs: { type: "button", title: "Confirmar (Enter)", "aria-label": "Confirmar hor\xE1rio" },
          dataset: { idx: String(idx) },
          html: icon("check", { size: 11 })
        });
        const cancelBtn = el("button", {
          className: "ahg-btn ahg-btn-sm ahg-pe-cancel",
          attrs: { type: "button", title: "Cancelar (Esc)", "aria-label": "Cancelar edi\xE7\xE3o" },
          dataset: { idx: String(idx) },
          html: icon("x", { size: 11 }),
          on: { click: () => {
            editingIdx = null;
            render();
          } }
        });
        confirmBtn.addEventListener("click", () => confirmInlineEdit(idx));
        input.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            confirmInlineEdit(idx);
          }
          if (e.key === "Escape") {
            editingIdx = null;
            render();
          }
        });
        row.append(input, confirmBtn, cancelBtn);
      } else {
        const timeSpan = el("span", {
          className: isMirror ? "ahg-pe-punch-time" : "ahg-pe-punch-time ahg-pe-edit-time",
          dataset: isMirror ? {} : { idx: String(idx) },
          attrs: isMirror ? {} : { title: "Clique para editar" },
          html: renderText(time)
        });
        if (!isMirror) {
          timeSpan.addEventListener("click", () => startInlineEdit(idx));
        }
        const srcSpan = el("span", {
          className: "ahg-pe-punch-src",
          html: `${isMirror ? icon("lock", { size: 9 }) : icon("map-pin", { size: 9 })} ${isMirror ? "mirror" : "local"}`
        });
        row.append(timeSpan, srcSpan);
        const maskedTime = renderText(time);
        if (!isMirror) {
          const editBtn = el("button", {
            className: "ahg-btn ahg-btn-sm ahg-pe-edit-inline",
            attrs: { type: "button", title: "Editar", "aria-label": `Editar batida ${maskedTime}` },
            dataset: { idx: String(idx) },
            html: icon("pencil", { size: 11 })
          });
          editBtn.addEventListener("click", () => startInlineEdit(idx));
          row.appendChild(editBtn);
        }
        const removeBtn = el("button", {
          className: "ahg-btn ahg-btn-sm ahg-btn-danger ahg-pe-remove",
          attrs: { type: "button", title: "Remover", "aria-label": `Remover batida ${maskedTime}` },
          dataset: { idx: String(idx) },
          html: icon("trash", { size: 11 })
        });
        removeBtn.addEventListener("click", () => {
          if (editingIdx === idx) editingIdx = null;
          confirmingClose = false;
          working = working.filter((_, i) => i !== idx);
          render();
        });
        row.appendChild(removeBtn);
      }
      return [row, renderHint(hint)];
    }
    function renderDayTypeRow() {
      const options = [
        { value: "normal", label: "Normal" },
        { value: "abono", label: "Abono/Folga" },
        { value: "falta", label: "Falta" }
      ];
      return el("div", {
        className: "ahg-pe-day-type",
        children: options.map((opt) => el("button", {
          className: `ahg-btn ahg-btn-sm${dayType === opt.value ? " ahg-btn-active" : ""}`,
          attrs: { type: "button", "aria-pressed": String(dayType === opt.value) },
          text: opt.label,
          on: {
            click: () => {
              dayType = opt.value;
              saveDayType(dateKey, dayType);
              if (typeof onSave === "function") onSave(working);
              render();
            }
          }
        }))
      });
    }
    function renderTotals({ trabalhado, saldo }) {
      const colorClass = saldo >= 0 ? "ahg-color-pos" : "ahg-color-neg";
      return el("div", {
        className: "ahg-pe-totals",
        children: [
          el("div", {
            className: "ahg-pe-total-item",
            children: [
              el("div", { className: "ahg-pe-total-lbl", text: "Trabalhado" }),
              el("div", { className: `ahg-pe-total-val ${colorClass}`, text: renderMinutes(trabalhado) })
            ]
          }),
          el("div", {
            className: "ahg-pe-total-item",
            children: [
              el("div", { className: "ahg-pe-total-lbl", text: "Saldo" }),
              el("div", { className: `ahg-pe-total-val ${colorClass}`, text: renderMinutes(saldo) })
            ]
          })
        ]
      });
    }
    function renderViolations(violations) {
      if (!violations.length) return null;
      return el("div", {
        className: "ahg-pe-violations",
        html: violations.map((v) => `${icon("triangle-alert", { size: 10 })} ${escapeHtml(v.label)}`).join(" \xB7 ")
      });
    }
    function renderActions({ hasOverrides }) {
      const saveBtn = el("button", {
        id: `ahg-pe-save-${dateKey}`,
        className: "ahg-btn ahg-btn-success ahg-flex-1",
        attrs: { type: "button" },
        html: `${icon("save", { size: 11 })} Salvar`
      });
      saveBtn.addEventListener("click", () => {
        syncDayLocalHistory(dateKey, working);
        if (JSON.stringify(working) === JSON.stringify(mirrorPunches)) {
          saveOverridesForDay(dateKey, []);
        } else {
          saveOverridesForDay(dateKey, working);
        }
        if (working.length === 0) working = [...mirrorPunches];
        committed = [...working];
        confirmingClose = false;
        showLoggerToast(`Batidas de ${dateLabel || dateKey} salvas.`);
        if (typeof onSave === "function") onSave(working);
        render();
      });
      const children = [saveBtn];
      if (hasOverrides) {
        const resetBtn = el("button", {
          id: `ahg-pe-reset-${dateKey}`,
          className: "ahg-btn ahg-btn-danger",
          attrs: { type: "button", title: "Resetar para dados do mirror" },
          html: `${icon("rotate-ccw", { size: 11 })} Reset`
        });
        resetBtn.addEventListener("click", () => {
          const previous = getOverridesForDay(dateKey);
          syncDayLocalHistory(dateKey, mirrorPunches);
          saveOverridesForDay(dateKey, []);
          working = [...mirrorPunches];
          committed = [...working];
          editingIdx = null;
          confirmingClose = false;
          showLoggerToast(`${dateLabel || dateKey}: resetado para dados do mirror.`, {
            action: {
              label: "Desfazer",
              onClick: () => {
                saveOverridesForDay(dateKey, previous);
                working = [...previous];
                committed = [...working];
                if (typeof onSave === "function") onSave(previous);
                if (document.body.contains(editor)) render();
              }
            }
          });
          if (typeof onSave === "function") onSave([]);
          render();
        });
        children.push(resetBtn);
      }
      return el("div", { className: "ahg-pe-actions", children });
    }
    function startInlineEdit(idx) {
      editingIdx = idx;
      confirmingClose = false;
      render();
      setTimeout(() => {
        const input = editor.querySelector(`.ahg-pe-inline-input[data-idx="${idx}"]`);
        if (input) {
          input.focus();
          input.select();
        }
      }, 0);
    }
    function confirmInlineEdit(idx) {
      const input = editor.querySelector(`.ahg-pe-inline-input[data-idx="${idx}"]`);
      const newTime = normalizePunchTime(input?.value || "");
      if (!newTime) {
        showLoggerToast("Hor\xE1rio inv\xE1lido (HH:MM).");
        return;
      }
      const others = working.filter((_, i) => i !== idx);
      if (others.includes(newTime)) {
        showLoggerToast(`Batida ${newTime} j\xE1 existe.`);
        return;
      }
      working[idx] = newTime;
      working = [...working].sort((a, b) => toMin(a) - toMin(b));
      editingIdx = null;
      render();
    }
    function render() {
      const active = document.activeElement;
      let focusSelector = null;
      if (active && editor.contains(active) && active !== editor) {
        if (active.id) {
          const escapedId = typeof CSS !== "undefined" && typeof CSS.escape === "function" ? CSS.escape(active.id) : active.id;
          focusSelector = `#${escapedId}`;
        } else if (active.dataset && active.dataset.idx !== void 0) {
          const cls = [...active.classList].find((c) => c.startsWith("ahg-pe-"));
          if (cls) focusSelector = `.${cls}[data-idx="${active.dataset.idx}"]`;
        }
      }
      const hasOverrides = getOverridesForDay(dateKey).length > 0;
      const mirrorSet = new Set(mirrorPunches);
      const agoraMin = (/* @__PURE__ */ new Date()).getHours() * 60 + (/* @__PURE__ */ new Date()).getMinutes();
      const { trabalhado, saldo } = computeDayBalance(working, true, agoraMin);
      const violations = getDayRuleViolations({ batidas: working, trabalhado });
      const header = el("div", {
        className: "ahg-pe-hdr",
        children: [
          el("span", { html: `${icon("pencil", { size: 11 })} ${escapeHtml(dateLabel || dateKey)}` }),
          el("span", { className: "ahg-flex-1" }),
          el("button", {
            id: `ahg-pe-close-${dateKey}`,
            className: "ahg-btn ahg-btn-sm",
            attrs: { type: "button", title: "Fechar (Esc)", "aria-label": "Fechar editor" },
            html: icon("x", { size: 11 }),
            on: { click: () => closeEditor() }
          })
        ]
      });
      const punchRows = working.length ? working.flatMap((t, i) => renderPunchRow(t, i, { hasOverrides, mirrorSet })) : [el("div", { className: "ahg-pe-empty", text: "Nenhuma batida" })];
      const addInput = el("input", {
        id: `ahg-pe-add-input-${dateKey}`,
        attrs: { type: "text", placeholder: "HH:MM", maxlength: "5", "aria-label": "Adicionar hor\xE1rio (HH:MM)" }
      });
      addInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") addBtn.click();
      });
      const addBtn = el("button", {
        id: `ahg-pe-add-btn-${dateKey}`,
        className: "ahg-btn ahg-btn-success",
        attrs: { type: "button", title: "Adicionar", "aria-label": "Adicionar batida" },
        html: icon("plus", { size: 11 })
      });
      addBtn.addEventListener("click", () => {
        const time = normalizePunchTime(addInput.value || "");
        if (!time) {
          showLoggerToast("Hor\xE1rio inv\xE1lido (HH:MM).");
          return;
        }
        if (working.includes(time)) {
          showLoggerToast(`Batida ${time} j\xE1 existe.`);
          return;
        }
        working = [...working, time].sort((a, b) => toMin(a) - toMin(b));
        editingIdx = null;
        confirmingClose = false;
        render();
        editor.querySelector(`#ahg-pe-add-input-${dateKey}`)?.focus();
      });
      const confirmBar = confirmingClose ? el("div", {
        className: "ahg-pe-confirm-bar",
        children: [
          el("span", { className: "ahg-pe-confirm-msg", text: "Descartar altera\xE7\xF5es n\xE3o salvas?" }),
          el("div", {
            className: "ahg-pe-bar-actions",
            children: [
              el("button", {
                id: `ahg-pe-discard-${dateKey}`,
                className: "ahg-btn ahg-btn-sm ahg-btn-danger",
                attrs: { type: "button" },
                text: "Descartar",
                on: { click: () => closeEditor({ force: true }) }
              }),
              el("button", {
                id: `ahg-pe-keep-${dateKey}`,
                className: "ahg-btn ahg-btn-sm",
                attrs: { type: "button" },
                text: "Continuar editando",
                on: { click: () => {
                  confirmingClose = false;
                  render();
                } }
              })
            ]
          })
        ]
      }) : null;
      const body = el("div", {
        className: "ahg-pe-body",
        children: [
          el("div", {
            className: "ahg-pe-meta",
            text: `${mirrorPunches.length} no mirror${hasOverrides ? " \xB7 ajustado localmente" : ""}`
          }),
          renderDayTypeRow(),
          ...punchRows,
          el("div", { className: "ahg-pe-add-row", children: [addInput, addBtn] }),
          renderTotals({ trabalhado, saldo }),
          renderViolations(violations),
          renderActions({ hasOverrides }),
          confirmBar
        ]
      });
      editor.innerHTML = "";
      editor.append(header, body);
      if (confirmingClose) {
        editor.querySelector(`#ahg-pe-keep-${dateKey}`)?.focus();
      } else if (focusSelector) {
        editor.querySelector(focusSelector)?.focus();
      }
    }
    editor.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (e.target.closest(".ahg-pe-inline-input")) return;
      closeEditor();
    });
    editor.addEventListener("mousedown", () => bringEditorToFront(editor));
    document.body.appendChild(editor);
    bringEditorToFront(editor);
    makePanelDraggable(editor, ".ahg-pe-hdr", { clampToViewport: true });
    openEditors.set(dateKey, render);
    render();
    editor.focus();
  }

  // src/shared/notification-api.js
  var _fired = /* @__PURE__ */ new Set();
  function pedirNotif() {
    if (typeof Notification === "undefined") return Promise.resolve("unsupported");
    if (Notification.permission === "default") {
      return Notification.requestPermission();
    }
    return Promise.resolve(Notification.permission);
  }
  function notif(id, title, body, urgente = false) {
    if (typeof Notification === "undefined") return false;
    if (Notification.permission !== "granted") return false;
    if (_fired.has(id)) return false;
    _fired.add(id);
    try {
      new Notification(title, {
        body,
        requireInteraction: urgente,
        icon: ""
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  // src/logger/sound-engine.js
  var ALARM_BEEP = {
    COUNT_BY_REPEAT: { once: 1, triple: 3, loop: 8 },
    SPACING_S: 0.42,
    ATTACK_S: 0.02,
    DECAY_S: 0.28,
    DURATION_S: 0.32,
    HIGH_FREQ_HZ: 880,
    LOW_FREQ_HZ: 740,
    PEAK_GAIN: 0.15,
    SILENT_GAIN: 1e-4,
    CLOSE_SLACK_MS: 500
  };
  function scheduleAlarmBeep(context, beepIndex) {
    const t0 = context.currentTime + beepIndex * ALARM_BEEP.SPACING_S;
    const freq = beepIndex % 2 === 0 ? ALARM_BEEP.HIGH_FREQ_HZ : ALARM_BEEP.LOW_FREQ_HZ;
    const osc = context.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq;
    const gain = context.createGain();
    gain.gain.setValueAtTime(ALARM_BEEP.SILENT_GAIN, t0);
    gain.gain.exponentialRampToValueAtTime(ALARM_BEEP.PEAK_GAIN, t0 + ALARM_BEEP.ATTACK_S);
    gain.gain.exponentialRampToValueAtTime(ALARM_BEEP.SILENT_GAIN, t0 + ALARM_BEEP.DURATION_S);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(t0);
    osc.stop(t0 + ALARM_BEEP.DURATION_S);
    return { osc, gain };
  }
  async function playAlarmSequence(context, repeatMode = "once") {
    const count = ALARM_BEEP.COUNT_BY_REPEAT[repeatMode] || 1;
    for (let i = 0; i < count; i++) {
      scheduleAlarmBeep(context, i);
    }
    const totalDuration = (count - 1) * ALARM_BEEP.SPACING_S + ALARM_BEEP.DURATION_S;
    return new Promise((resolve) => setTimeout(resolve, totalDuration * 1e3 + ALARM_BEEP.CLOSE_SLACK_MS));
  }
  async function playLoggerAlarmSound(repeatMode = "once") {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return false;
    let context;
    try {
      context = new AudioContext();
      await playAlarmSequence(context, repeatMode);
      if (context.state !== "closed") {
        await context.close();
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  // src/logger/alarm-engine.js
  var LOGGER_ALARM_CHECK_MS = 1e4;
  var DEFAULT_ALARM_CONFIG = {
    enabled: true,
    mode: "complete",
    leadMinutes: 5,
    channels: { sound: true, desktop: true },
    soundRepeat: "once",
    gcalUserPath: CONFIG.GCAL_USER_PATH,
    quickGcalEnabled: true,
    quickCalendarProvider: "both",
    quickGcalOffsetMinutes: 5,
    quickGcalAutoOpenEnabled: false,
    quickGcalAutoOpenStage: "off"
  };
  function getAlarmConfig() {
    return gmGetJson(STORAGE_KEYS.LOGGER_ALARM_CONFIG, DEFAULT_ALARM_CONFIG);
  }
  function setAlarmConfig(config) {
    gmSetJson(STORAGE_KEYS.LOGGER_ALARM_CONFIG, { ...DEFAULT_ALARM_CONFIG, ...config });
  }
  function getAlarmFiredState() {
    return gmGetJson(STORAGE_KEYS.LOGGER_ALARM_FIRED, {});
  }
  function setAlarmFiredState(state) {
    gmSetJson(STORAGE_KEYS.LOGGER_ALARM_FIRED, state);
  }
  function hasLoggerAlarmFired(todayKey, id) {
    const state = getAlarmFiredState();
    return Array.isArray(state[todayKey]) && state[todayKey].includes(id);
  }
  function markLoggerAlarmFired(todayKey, id) {
    const state = getAlarmFiredState();
    if (!Array.isArray(state[todayKey])) state[todayKey] = [];
    if (!state[todayKey].includes(id)) state[todayKey].push(id);
    const keys = Object.keys(state).sort();
    if (keys.length > 30) delete state[keys[0]];
    setAlarmFiredState(state);
  }
  function buildLoggerAlarmTargets(guidance, mode = "complete") {
    if (!guidance) return [];
    const targets = [];
    const add = (id, label, minute, urgent = false) => {
      if (minute === null || minute === void 0) return;
      targets.push({ id: `${id}:${minute}`, label, minute, urgent });
    };
    if (mode === "10h") {
      add("h10", "Limite 10h", guidance.day10h, true);
      add("h10-interval-min", "10h (intervalo m\xEDn)", guidance.day10WithIntervalMin, true);
    } else if (mode === "interval") {
      add("first-exit-min", "Sa\xEDda 1\xBA turno m\xEDn", guidance.firstExitMin);
      add("first-exit-max", "Sa\xEDda 1\xBA turno m\xE1x", guidance.firstExitMax);
      add("interval-min", "Retorno m\xEDn", guidance.intervalMin);
      add("interval-max", "Retorno m\xE1x", guidance.intervalMax);
    } else {
      add("first-exit-min", "Sa\xEDda 1\xBA turno m\xEDn", guidance.firstExitMin);
      add("first-exit-max", "Sa\xEDda 1\xBA turno m\xE1x", guidance.firstExitMax);
      add("interval-min", "Retorno m\xEDn", guidance.intervalMin);
      add("interval-max", "Retorno m\xE1x", guidance.intervalMax);
      add("h8", "Sa\xEDda 8h", guidance.day8h);
      add("h10", "Limite 10h", guidance.day10h, true);
    }
    return targets;
  }
  function evaluateLoggerAlarms(guidance, alarmConfig, nowMinute = null) {
    const now = nowMinute ?? (/* @__PURE__ */ new Date()).getHours() * 60 + (/* @__PURE__ */ new Date()).getMinutes();
    const cfg = { ...DEFAULT_ALARM_CONFIG, ...alarmConfig || {} };
    if (!cfg.enabled) return [];
    const todayKey = formatDateKey();
    const targets = buildLoggerAlarmTargets(guidance, cfg.mode);
    const lead = cfg.leadMinutes || 5;
    const fired = [];
    targets.forEach((target) => {
      if (hasLoggerAlarmFired(todayKey, target.id)) return;
      const diff = target.minute - now;
      if (diff >= lead - 1 && diff <= lead + 1) {
        fired.push(target);
        markLoggerAlarmFired(todayKey, target.id);
        const title = `\u23F0 ${target.label}`;
        const body = target.urgent ? `Faltam ~${lead} minutos para ${target.label}.` : `${target.label} em ~${lead} minutos.`;
        if (cfg.channels.sound) playLoggerAlarmSound(cfg.soundRepeat);
        if (cfg.channels.desktop) {
          pedirNotif().then(() => notif(target.id, title, body, target.urgent));
        }
        showLoggerToast(`${title} \xB7 ${body}`);
      }
    });
    return fired;
  }

  // src/core/journey-plan.js
  var JOURNEY_PRESETS = Object.freeze([
    Object.freeze({ id: "p8", label: "8h", minutes: 8 * 60 }),
    Object.freeze({ id: "p10", label: "10h", minutes: 10 * 60 })
  ]);
  var DEFAULT_PRESET = JOURNEY_PRESETS[0];
  function findPreset(presetId) {
    return JOURNEY_PRESETS.find((p) => p.id === presetId) || null;
  }
  function normalizeJourneyPlan(raw) {
    const preset = findPreset(raw?.presetId) || DEFAULT_PRESET;
    return {
      presetId: preset.id,
      minutes: preset.minutes,
      updatedAt: raw?.updatedAt || null
    };
  }
  function getJourneyPlan() {
    return normalizeJourneyPlan(gmGetJsonCrossOrigin(STORAGE_KEYS.JOURNEY_PLAN, null));
  }
  function setJourneyPlan(presetId) {
    const preset = findPreset(presetId) || DEFAULT_PRESET;
    const plan = {
      presetId: preset.id,
      minutes: preset.minutes,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    gmSetJsonCrossOrigin(STORAGE_KEYS.JOURNEY_PLAN, plan);
    return plan;
  }

  // src/mirror/assistant-engine.js
  var WEEKDAY_LABELS2 = ["dom", "seg", "ter", "qua", "qui", "sex", "s\xE1b"];
  var SUGGESTION_LABELS = {
    entry: "Entrada",
    exit1: "Sa\xEDda p/ intervalo",
    return: "Retorno",
    exitFinal: "\xDAltima sa\xEDda"
  };
  function clamp(value, min, max) {
    if (min !== null && value < min) return min;
    if (max !== null && value > max) return max;
    return value;
  }
  function rule(ruleId, level, message, appliesTo) {
    return { ruleId, level, message, appliesTo };
  }
  function balancedFirstShift(planMinutes) {
    return Math.min(Math.round(planMinutes / 2), CONFIG.MAX_HORAS_TURNO);
  }
  function interjornadaEarliestEntry(yesterdayLastPunch, restStartToday = null) {
    const todayStart = toMin(restStartToday);
    if (todayStart !== null) return todayStart + CONFIG.DESCANSO_MINIMO;
    const last = toMin(yesterdayLastPunch);
    if (last === null) return null;
    const earliest = last + CONFIG.DESCANSO_MINIMO - CONFIG.MINUTES_PER_DAY;
    return earliest > 0 ? earliest : null;
  }
  function suggestion(id, time, status, windowMin = null, windowMax = null) {
    return { id, label: SUGGESTION_LABELS[id], time, status, windowMin, windowMax };
  }
  function buildAssistantPlan({
    batidas = [],
    planMinutes = CONFIG.CARGA_DIARIA,
    saldoSemana = 0,
    now = nowMin(),
    yesterdayLastPunch = null,
    restStartToday = null,
    intervalMinutes = 60,
    // Horário de entrada configurado ('HH:MM'); vazio/null = rotina (entrada de hoje).
    entryTime = ConfigStore.get().horarioEntrada
  } = {}) {
    const enforcement = [];
    const schedule = [];
    let stage = "entry";
    let next = null;
    let idealExit = null;
    let workedPlanned = null;
    let nextDayEntry = null;
    let nextEntryForecast = null;
    const count = batidas.length;
    const interval = clamp(intervalMinutes, CONFIG.INTERVALO_MINIMO, null);
    if (intervalMinutes < CONFIG.INTERVALO_MINIMO) {
      enforcement.push(rule(
        "BR-002",
        "hard-block",
        `Intervalo m\xEDnimo de ${CONFIG.INTERVALO_MINIMO}min aplicado \xE0 sugest\xE3o de retorno.`,
        "return"
      ));
    }
    if (intervalMinutes > CONFIG.INTERVALO_MAXIMO) {
      enforcement.push(rule(
        "BR-003",
        "warning-only",
        "Intervalo acima de 3h30 \u2014 risco destacado, c\xE1lculo mantido.",
        "return"
      ));
    }
    function capExit(desired, shiftStart, workedBefore, appliesTo) {
      const shiftCap = exitAtBudget(shiftStart, 0, CONFIG.MAX_HORAS_TURNO);
      const dayCap = exitAtBudget(shiftStart, workedBefore, CONFIG.MAX_HORAS_DIA);
      const capped = Math.min(desired, shiftCap, dayCap);
      if (capped < desired) {
        const binding = dayCap <= shiftCap ? "BR-005" : "BR-004";
        const message = binding === "BR-005" ? "Sugest\xE3o limitada ao dia m\xE1ximo de 10h." : "Sugest\xE3o limitada ao turno cont\xEDnuo m\xE1ximo de 6h.";
        if (!enforcement.some((e) => e.ruleId === binding)) {
          enforcement.push(rule(binding, "hard-block", message, appliesTo));
        }
      }
      return capped;
    }
    if (count === 0) {
      stage = "entry";
      const earliest = interjornadaEarliestEntry(yesterdayLastPunch, restStartToday);
      const configuredEntry = toMin(entryTime);
      let entryAt = configuredEntry !== null && now < configuredEntry ? configuredEntry : now;
      if (earliest !== null && now < earliest) {
        entryAt = Math.max(entryAt, earliest);
        enforcement.push(rule(
          "BR-001",
          "hard-block",
          "Interjornada de 11h: entrada liberada apenas ap\xF3s o descanso m\xEDnimo.",
          "entry"
        ));
      }
      next = suggestion("entry", entryAt, "next", earliest, null);
      schedule.push({ ...next });
      const shift1 = balancedFirstShift(planMinutes);
      const exit1 = entryAt + shift1;
      const returnTime = exit1 + interval;
      const exitFinal = returnTime + (planMinutes - shift1);
      schedule.push(suggestion("exit1", exit1, "planned"));
      schedule.push(suggestion("return", returnTime, "planned"));
      schedule.push(suggestion("exitFinal", exitFinal, "planned"));
      workedPlanned = planMinutes;
      idealExit = capExit(exitFinal - saldoSemana, returnTime, shift1, "idealExit");
    } else if (count === 1) {
      stage = "interval";
      const entrada = toMin(batidas[0]);
      const shift1 = balancedFirstShift(planMinutes);
      const { min: windowMin, max: windowMax } = shiftExitWindow(entrada);
      const exit1 = clamp(entrada + shift1, windowMin, windowMax);
      const returnTime = exit1 + interval;
      let exitFinal = returnTime + (planMinutes - shift1);
      exitFinal = capExit(exitFinal, returnTime, shift1, "exitFinal");
      schedule.push(suggestion("entry", entrada, "done"));
      next = suggestion("exit1", exit1, "next", windowMin, windowMax);
      schedule.push({ ...next });
      schedule.push(suggestion("return", returnTime, "planned"));
      schedule.push(suggestion("exitFinal", exitFinal, "planned"));
      workedPlanned = shift1 + (exitFinal - returnTime);
      idealExit = capExit(exitFinal - saldoSemana, returnTime, shift1, "idealExit");
    } else if (count === 2) {
      stage = "return";
      const entrada = toMin(batidas[0]);
      const saida1 = toMin(batidas[1]);
      const turno1 = saida1 - entrada;
      const { min: windowMin, max: windowMax } = returnWindow(saida1);
      const returnTime = Math.max(saida1 + interval, windowMin);
      let exitFinal = returnTime + (planMinutes - turno1);
      const beforeCap = exitFinal;
      exitFinal = capExit(exitFinal, returnTime, turno1, "exitFinal");
      if (exitFinal < beforeCap) {
        enforcement.push(rule(
          "BR-006",
          "warning-only",
          "Plano s\xF3 fecha com um 3\xBA turno \u2014 acima de 2 turnos exige justificativa.",
          "exitFinal"
        ));
      }
      schedule.push(suggestion("entry", entrada, "done"));
      schedule.push(suggestion("exit1", saida1, "done"));
      next = suggestion("return", returnTime, "next", windowMin, windowMax);
      schedule.push({ ...next });
      schedule.push(suggestion("exitFinal", exitFinal, "planned"));
      workedPlanned = turno1 + (exitFinal - returnTime);
      idealExit = capExit(exitFinal - saldoSemana, returnTime, turno1, "idealExit");
    } else if (count === 3) {
      stage = "exit";
      const turno1 = toMin(batidas[1]) - toMin(batidas[0]);
      const entrada2 = toMin(batidas[2]);
      const windowMin = entrada2;
      const windowMax = entrada2 + CONFIG.MAX_HORAS_TURNO;
      const desired = entrada2 + (planMinutes - turno1);
      const exitFinal = capExit(desired, entrada2, turno1, "exitFinal");
      schedule.push(suggestion("entry", batidas[0] ? toMin(batidas[0]) : null, "done"));
      schedule.push(suggestion("exit1", toMin(batidas[1]), "done"));
      schedule.push(suggestion("return", entrada2, "done"));
      next = suggestion("exitFinal", exitFinal, "next", windowMin, windowMax);
      schedule.push({ ...next });
      workedPlanned = turno1 + (exitFinal - entrada2);
      idealExit = capExit(exitFinal - saldoSemana, entrada2, turno1, "idealExit");
    } else {
      stage = count % 2 === 0 ? "done" : "extra-turn";
      if (count === 4) {
        const ids = ["entry", "exit1", "return", "exitFinal"];
        for (let i = 0; i < 4; i++) {
          schedule.push(suggestion(ids[i], toMin(batidas[i]), "done"));
        }
      } else {
        for (let i = 0; i < count; i++) {
          const turno = Math.floor(i / 2) + 1;
          const label = i % 2 === 0 ? `Entrada ${turno}\xBA turno` : `Sa\xEDda ${turno}\xBA turno`;
          schedule.push({ id: `p${i}`, label, time: toMin(batidas[i]), status: "done", windowMin: null, windowMax: null });
        }
      }
      if (count > 4) {
        enforcement.push(rule(
          "BR-006",
          stage === "extra-turn" ? "hard-block" : "warning-only",
          `${count} batidas: acima de 2 turnos exige justificativa.`,
          "day"
        ));
      }
      if (stage === "extra-turn") {
        const entradaAberta = toMin(batidas[count - 1]);
        let workedBefore = 0;
        for (let i = 0; i + 1 < count; i += 2) {
          workedBefore += toMin(batidas[i + 1]) - toMin(batidas[i]);
        }
        const desired = entradaAberta + Math.max(planMinutes - workedBefore, 0);
        const exitFinal = capExit(desired, entradaAberta, workedBefore, "exitFinal");
        next = {
          id: "exitFinal",
          label: SUGGESTION_LABELS.exitFinal,
          time: exitFinal,
          status: "next",
          windowMin: entradaAberta,
          windowMax: entradaAberta + CONFIG.MAX_HORAS_TURNO
        };
        schedule.push({ ...next });
        workedPlanned = workedBefore + (exitFinal - entradaAberta);
        idealExit = capExit(exitFinal - saldoSemana, entradaAberta, workedBefore, "idealExit");
      } else {
        const lastPunch = toMin(batidas[count - 1]);
        if (lastPunch !== null) {
          const restEnd = lastPunch + CONFIG.DESCANSO_MINIMO;
          nextDayEntry = restEnd >= CONFIG.MINUTES_PER_DAY ? restEnd : null;
          const configured = toMin(entryTime);
          const firstEntry = toMin(batidas[0]);
          const preferred = configured !== null ? configured + CONFIG.MINUTES_PER_DAY : firstEntry !== null ? firstEntry + CONFIG.MINUTES_PER_DAY : null;
          nextEntryForecast = preferred !== null && preferred >= restEnd ? { time: preferred, reason: configured !== null ? "configured" : "routine" } : { time: Math.max(restEnd, CONFIG.MINUTES_PER_DAY), reason: "rest" };
        }
      }
    }
    if (workedPlanned !== null && workedPlanned >= CONFIG.MAX_HORAS_DIA && !enforcement.some((e) => e.ruleId === "BR-005")) {
      enforcement.push(rule(
        "BR-005",
        "informational",
        "Plano usa o dia m\xE1ximo de 10h \u2014 sem margem para atrasos.",
        "day"
      ));
    }
    return {
      stage,
      planMinutes,
      next,
      schedule,
      enforcement,
      idealExit,
      workedPlanned,
      nextDayEntry,
      nextEntryForecast,
      intervalGuide: {
        recommended: interval,
        min: CONFIG.INTERVALO_MINIMO,
        max: CONFIG.INTERVALO_MAXIMO
      }
    };
  }
  function buildWeekPlan({ dias = [], hoje = /* @__PURE__ */ new Date(), planMinutes = CONFIG.CARGA_DIARIA } = {}) {
    const weekDays = dias.filter((d) => d.isBusinessDay && sameWeek(d.data, hoje)).sort((a, b) => a.data - b.data);
    const days = weekDays.map((d) => {
      const target = d.isRestDay ? 0 : d.isToday ? planMinutes : CONFIG.CARGA_DIARIA;
      return {
        dateKey: d.dateKey,
        weekdayLabel: WEEKDAY_LABELS2[d.data.getDay()],
        isToday: !!d.isToday,
        isFuture: !!d.isFuture,
        worked: d.trabalhado || 0,
        target,
        delta: d.isFuture ? null : (d.trabalhado || 0) - target
      };
    });
    const closed = weekDays.filter((d) => !d.isFuture && !d.isToday);
    const balance = closed.reduce((acc, d) => acc + saldoComTolerancia(d), 0);
    const workedTotal = weekDays.reduce((acc, d) => acc + (d.trabalhado || 0), 0);
    const targetTotal = days.reduce((acc, d) => acc + d.target, 0);
    return { days, balance, workedTotal, targetTotal, remaining: Math.max(0, targetTotal - workedTotal) };
  }

  // src/logger/calendar-links.js
  function normalizeGoogleCalendarUserPath(value) {
    if (value === null || value === void 0 || value === "") return "0";
    const str = String(value).trim();
    if (/^\d+$/.test(str)) return str;
    const match = str.match(/\/u\/(\d+)\//);
    if (match) return match[1];
    return "0";
  }
  function resolveCalendarEventWindow(startMinute, endMinute, baseDate = /* @__PURE__ */ new Date()) {
    const startDate = minuteToDate(baseDate, startMinute);
    if (!startDate) return null;
    const endDate = minuteToDate(baseDate, endMinute) || new Date(startDate.getTime() + CONFIG.GCAL_EVENT_DURATION_MIN * 6e4);
    return { startDate, endDate };
  }
  function buildCalendarEventTitle(title) {
    return `${CONFIG.GCAL_TITLE_PREFIX}${title || ""}`;
  }
  function buildGoogleCalendarUrl({ title, details, startMinute, endMinute, baseDate, userPath }) {
    const path = normalizeGoogleCalendarUserPath(userPath);
    const window2 = resolveCalendarEventWindow(startMinute, endMinute, baseDate);
    if (!window2) return null;
    const dates = `${fmtGoogleCalendarDate(window2.startDate)}/${fmtGoogleCalendarDate(window2.endDate)}`;
    const params = new URLSearchParams({
      action: "TEMPLATE",
      text: buildCalendarEventTitle(title),
      details: details || "",
      ctz: CONFIG.GCAL_TIMEZONE,
      dates
    });
    return `https://calendar.google.com/calendar/u/${path}/event?${params.toString()}`;
  }
  function fmtOutlookCalendarDate(date) {
    const { yyyy, mm, dd, hh, min, ss } = dateParts(date);
    return `${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}`;
  }
  function buildOutlookCalendarUrl({ title, details, startMinute, endMinute, baseDate }) {
    const window2 = resolveCalendarEventWindow(startMinute, endMinute, baseDate);
    if (!window2) return null;
    const params = new URLSearchParams({
      path: "/calendar/action/compose",
      rru: "addevent",
      subject: buildCalendarEventTitle(title),
      body: details || "",
      startdt: fmtOutlookCalendarDate(window2.startDate),
      enddt: fmtOutlookCalendarDate(window2.endDate),
      allday: "false"
    });
    return `https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`;
  }

  // src/shared/assistant-card.js
  function interjornadaLabel(minutes = CONFIG.DESCANSO_MINIMO) {
    const amount = minutes % 60 === 0 ? `${minutes / 60}h` : fmtMin(minutes);
    return `Intervalo ${amount}`;
  }
  function formatIntervalDuration(minutes) {
    if (minutes < 60) return `${minutes}min`;
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
  }
  function resolveIntervalBounds(assistant) {
    return {
      recommended: formatIntervalDuration(assistant?.intervalGuide?.recommended ?? 60),
      min: formatIntervalDuration(assistant?.intervalGuide?.min ?? CONFIG.INTERVALO_MINIMO),
      max: formatIntervalDuration(assistant?.intervalGuide?.max ?? CONFIG.INTERVALO_MAXIMO)
    };
  }
  var STAGE_TITLES = {
    entry: "Pr\xF3xima batida \u2014 Entrada",
    interval: "Pr\xF3xima batida \u2014 Sa\xEDda p/ intervalo",
    return: "Pr\xF3xima batida \u2014 Retorno",
    exit: "Pr\xF3xima batida \u2014 \xDAltima sa\xEDda",
    done: "Jornada encerrada",
    "extra-turn": "Ajuste com justificativa"
  };
  var ALERT_CLASSES = {
    "hard-block": "danger",
    "warning-only": "warn",
    informational: "infos"
  };
  function buildPresetButtonsHtml(plan) {
    const buttons = JOURNEY_PRESETS.map((preset) => {
      const active = plan?.presetId === preset.id ? " active" : "";
      return `<button type="button" class="ahg-as-preset${active}" data-preset="${preset.id}" title="Planejar o dia como ${preset.label}">${preset.label}</button>`;
    }).join("");
    return `<div class="ahg-as-presets" role="group" aria-label="Plano de jornada">${buttons}</div>`;
  }
  function buildCalendarLinksHtml(step, alarmConfig) {
    if (!alarmConfig?.quickGcalEnabled || step.time === null || step.time === void 0) return "";
    const provider = alarmConfig.quickCalendarProvider || "google";
    const offset = alarmConfig.quickGcalOffsetMinutes ?? 5;
    const baseDate = /* @__PURE__ */ new Date();
    const title = step.label;
    const details = `Evento criado pelo Ahgora Panel - ${step.label}`;
    const params = {
      title,
      details,
      startMinute: step.time - offset,
      endMinute: step.time,
      baseDate,
      userPath: alarmConfig.gcalUserPath
    };
    let html = "";
    if (provider === "google" || provider === "both") {
      const url = buildGoogleCalendarUrl(params);
      if (url) html += `<a class="ahg-as-cal" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" title="Adicionar ao Google Calendar" aria-label="Adicionar ao Google Calendar">${icon("calendar")}<span class="ahg-as-cal-tag">G</span></a>`;
    }
    if (provider === "outlook" || provider === "both") {
      const url = buildOutlookCalendarUrl(params);
      if (url) html += `<a class="ahg-as-cal" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" title="Adicionar ao Outlook" aria-label="Adicionar ao Outlook">${icon("calendar")}<span class="ahg-as-cal-tag">O</span></a>`;
    }
    return html;
  }
  function buildNextDayEntryHtml(assistant, alarmConfig) {
    const restEnd = assistant.nextDayEntry ?? null;
    const forecast = assistant.nextEntryForecast || null;
    if (restEnd === null && !forecast) return "";
    const suggested = forecast ? forecast.time : restEnd;
    const restText = restEnd !== null ? `amanh\xE3 a partir de ${renderClock(restEnd)} (${interjornadaLabel()})` : "";
    const suggestedText = forecast && (restEnd === null || suggested !== restEnd) ? `${restText ? " \xB7 " : "amanh\xE3 "}entrada ${renderClock(suggested)}` : "";
    const calLabel = forecast?.reason === "rest" || suggested === restEnd ? `Entrada liberada (${interjornadaLabel()})` : "Entrada";
    const calendar = buildCalendarLinksHtml({ label: calLabel, time: suggested }, alarmConfig);
    return `<div class="ahg-as-next-window" title="Descanso m\xEDnimo entre jornadas (interjornada, CLT art. 66); entrada sugerida pelo hor\xE1rio configurado">${restText}${suggestedText}
        <span class="ahg-as-step-cal">${calendar}</span></div>`;
  }
  function buildScheduleHtml(assistant, alarmConfig) {
    if (!assistant.schedule?.length) return "";
    const bounds = resolveIntervalBounds(assistant);
    const steps = assistant.schedule.map((step) => {
      const stepIcon = step.status === "done" ? icon("check", { size: 11 }) : step.status === "next" ? icon("chevron-right", { size: 11 }) : icon("dot", { size: 11 });
      const isActiveReturn = step.id === "return" && step.status === "next";
      const stepLabel = isActiveReturn ? `${step.label} \xB7 ${bounds.recommended}` : step.label;
      const calendar = step.status === "done" ? "" : buildCalendarLinksHtml(isActiveReturn ? { ...step, label: `${step.label} (${bounds.recommended})` } : step, alarmConfig);
      let boundsRowsHtml = "";
      if (isActiveReturn && step.windowMin !== null && step.windowMax !== null) {
        const minCal = buildCalendarLinksHtml({ label: `Retorno m\xEDn (${bounds.min})`, time: step.windowMin }, alarmConfig);
        const maxCal = buildCalendarLinksHtml({ label: `Retorno m\xE1x (${bounds.max})`, time: step.windowMax }, alarmConfig);
        boundsRowsHtml = `
        <div class="ahg-as-step-bound" data-bound="min" title="Intervalo m\xEDnimo intrajornada (${escapeHtml(bounds.min)} \u2014 BR-002)">
            <span class="ahg-as-step-icon" aria-hidden="true">\u21B3</span>
            <span class="ahg-as-step-label">m\xEDn ${escapeHtml(bounds.min)}</span>
            <span class="ahg-as-step-time">${renderClock(step.windowMin)}</span>
            <span class="ahg-as-step-cal">${minCal}</span>
        </div>
        <div class="ahg-as-step-bound" data-bound="max" title="Intervalo m\xE1ximo intrajornada (${escapeHtml(bounds.max)} \u2014 BR-003)">
            <span class="ahg-as-step-icon" aria-hidden="true">\u21B3</span>
            <span class="ahg-as-step-label">m\xE1x ${escapeHtml(bounds.max)}</span>
            <span class="ahg-as-step-time">${renderClock(step.windowMax)}</span>
            <span class="ahg-as-step-cal">${maxCal}</span>
        </div>`;
      }
      return `
        <div class="ahg-as-step ${step.status}">
            <span class="ahg-as-step-icon">${stepIcon}</span>
            <span class="ahg-as-step-label">${escapeHtml(stepLabel)}</span>
            <span class="ahg-as-step-time">${renderClock(step.time)}</span>
            <span class="ahg-as-step-cal">${calendar}</span>
        </div>${boundsRowsHtml}`;
    }).join("");
    return `<div class="ahg-as-schedule">${steps}</div>`;
  }
  function buildAlertsHtml(assistant) {
    if (!assistant.enforcement?.length) return "";
    const alerts = assistant.enforcement.map((e) => `
        <div class="ahg-as-alert ${e.level}" data-rule="${escapeHtml(e.ruleId)}">
            <span class="ahg-as-alert-badge ${ALERT_CLASSES[e.level] || "infos"}">${escapeHtml(e.ruleId)}</span>
            <span class="ahg-as-alert-msg">${escapeHtml(e.message)}</span>
        </div>`).join("");
    return `<div class="ahg-as-alerts">${alerts}</div>`;
  }
  function buildAssistantCardHtml(assistant, plan, opts = {}) {
    if (!assistant) return "";
    const { alarmConfig = null, bankExit = null } = opts;
    const title = STAGE_TITLES[assistant.stage] || "Pr\xF3xima batida";
    const hasBankOverride = assistant.next?.id === "exitFinal" && bankExit !== null && bankExit !== void 0 && bankExit !== assistant.next.time;
    const headlineNext = hasBankOverride ? { ...assistant.next, time: bankExit } : assistant.next;
    let body = "";
    if (headlineNext) {
      const isReturnStage = headlineNext.id === "return";
      const bounds = isReturnStage ? resolveIntervalBounds(assistant) : null;
      const labelSuffix = hasBankOverride ? " \xB7 meta" : isReturnStage ? ` ${bounds.recommended} \xB7 m\xEDn ${bounds.min} \xB7 m\xE1x ${bounds.max}` : "";
      const windowHtml = headlineNext.windowMin !== null || headlineNext.windowMax !== null ? `<div class="ahg-as-next-window">janela ${renderClock(headlineNext.windowMin)} \u2013 ${renderClock(headlineNext.windowMax)}</div>` : "";
      const normalHtml = hasBankOverride ? `<div class="ahg-as-next-window">normal <b>${renderClock(assistant.next.time)}</b> <small>respeita turno/dia</small></div>` : "";
      body = `
        <div class="ahg-as-next">
            <div class="ahg-as-next-time">${renderClock(headlineNext.time)}</div>
            <div class="ahg-as-next-info">
                <span class="ahg-as-next-label">${escapeHtml(headlineNext.label)}${escapeHtml(labelSuffix)}</span>
                ${windowHtml}
                ${normalHtml}
            </div>
        </div>`;
    } else {
      const nextDay = buildNextDayEntryHtml(assistant, alarmConfig);
      body = `
        <div class="ahg-as-next">
            <div class="ahg-as-next-time done">${icon("circle-check", { size: 30 })}</div>
            <div class="ahg-as-next-info">
                <span class="ahg-as-next-label">Jornada encerrada</span>
                ${nextDay}
            </div>
        </div>`;
    }
    const ideal = assistant.idealExit !== null && assistant.idealExit !== void 0 ? `<div class="ahg-as-ideal">${icon("flag", { size: 11 })} Sa\xEDda ideal <b>${renderClock(assistant.idealExit)}</b> <small>compensa o saldo da semana</small></div>` : "";
    const bankIdeal = bankExit !== null && bankExit !== void 0 ? `<div class="ahg-as-ideal">${icon("hourglass", { size: 11 })} Sa\xEDda ideal <b>${renderClock(bankExit)}</b> <small>compensa a meta do banco de horas</small><span class="ahg-as-step-cal">${buildCalendarLinksHtml({ label: "Sa\xEDda ideal \xB7 meta banco", time: bankExit }, alarmConfig)}</span></div>` : "";
    return `
    <div class="ahg-assistant" id="ahg-assistant" data-stage="${escapeHtml(assistant.stage)}">
        <div class="ahg-as-head">
            <span class="ahg-as-title">${icon("target", { size: 11 })} ${escapeHtml(title)}</span>
            ${buildPresetButtonsHtml(plan)}
        </div>
        ${body}
        ${buildAlertsHtml(assistant)}
        ${buildScheduleHtml(assistant, alarmConfig)}
        ${ideal}
        ${bankIdeal}
    </div>`;
  }
  var DOCK_SHORT_LABELS = { entry: "Entrada", exit1: "Sa\xEDda", return: "Retorno", exitFinal: "Sa\xEDda" };
  var DOCK_MAX_STEPS = 4;
  function buildDockBarHtml(assistant, fallbackLabel = "", { zen = ConfigStore.get().modoZen, full = false, edge = null, exitOverride = null } = {}) {
    if (full && !zen) {
      const html = buildFullDayDockBarHtml(assistant, { edge, exitOverride });
      if (html) return html;
    }
    const upcoming = (assistant?.schedule || []).filter((s) => s.status !== "done" && s.time !== null && s.time !== void 0);
    if (!zen && upcoming.length > 1) {
      const steps = upcoming.slice(0, DOCK_MAX_STEPS).map((s) => `
            <span class="ahg-dock-step${s.status === "next" ? " is-next" : ""}"><span class="ahg-dock-bar-time">${renderClock(s.time)}</span><span class="ahg-dock-bar-label">${escapeHtml(DOCK_SHORT_LABELS[s.id] || s.label || "")}</span></span>`).join('<span class="ahg-dock-sep" aria-hidden="true">\xB7</span>');
      return `
    <div class="ahg-dock-bar ahg-dock-bar--seq" id="ahg-dock-bar" role="button" tabindex="0" aria-label="Expandir painel ancorado">
        ${icon("clock", { size: 14 })}
        ${steps}
    </div>`;
    }
    return buildSingleDockBarHtml(assistant, fallbackLabel);
  }
  function buildFullDayDockBarHtml(assistant, { edge = null, exitOverride = null } = {}) {
    const schedule = (assistant?.schedule || []).filter((s) => s.time !== null && s.time !== void 0);
    if (!schedule.length) return "";
    const steps = schedule.slice(0, DOCK_MAX_STEPS).map((s) => {
      const goal = s.id === "exitFinal" && s.status !== "done" && exitOverride?.time !== null && exitOverride?.time !== void 0;
      const time = goal ? exitOverride.time : s.time;
      const cls = ["ahg-dock-step", s.status === "next" ? "is-next" : "", s.status === "done" ? "is-done" : "", goal ? "is-goal" : ""].filter(Boolean).join(" ");
      const title = goal ? ` title="Sa\xEDda sugerida pela meta do banco de horas (sem a meta: ${renderClock(s.time)})"` : s.status === "done" ? ' title="Batida feita"' : "";
      const label = `${DOCK_SHORT_LABELS[s.id] || s.label || ""}${goal ? " \xB7 meta" : ""}`;
      return `<span class="${cls}"${title}><span class="ahg-dock-bar-time">${renderClock(time)}</span><span class="ahg-dock-bar-label">${escapeHtml(label)}</span></span>`;
    });
    const forecast = !assistant?.next && assistant?.nextEntryForecast;
    if (forecast) {
      steps.push(`<span class="ahg-dock-step is-next" title="Previs\xE3o da pr\xF3xima entrada"><span class="ahg-dock-bar-time">${renderClock(forecast.time)}</span><span class="ahg-dock-bar-label">Amanh\xE3</span></span>`);
    }
    const stack = edge === "left" || edge === "right";
    return `
    <div class="ahg-dock-bar ahg-dock-bar--seq ahg-dock-bar--full${stack ? " ahg-dock-bar--stack" : ""}" id="ahg-dock-bar" role="button" tabindex="0" aria-label="Expandir painel ancorado">
        ${icon("clock", { size: 14 })}
        ${steps.join(stack ? "" : '<span class="ahg-dock-sep" aria-hidden="true">\xB7</span>')}
    </div>`;
  }
  function buildSingleDockBarHtml(assistant, fallbackLabel) {
    let label = assistant?.next?.label || fallbackLabel || "Painel";
    let time = assistant?.next ? renderClock(assistant.next.time) : "--:--";
    let title = "";
    if (!assistant?.next && assistant?.nextEntryForecast) {
      const { time: forecast, reason } = assistant.nextEntryForecast;
      time = renderClock(forecast);
      label = reason === "rest" ? `Entrada amanh\xE3 \xB7 ${interjornadaLabel()}` : "Entrada amanh\xE3";
      title = {
        rest: "Previs\xE3o da pr\xF3xima entrada: fim do descanso m\xEDnimo entre jornadas",
        configured: "Previs\xE3o da pr\xF3xima entrada: hor\xE1rio de entrada configurado (descanso de 11h respeitado)",
        routine: "Previs\xE3o da pr\xF3xima entrada: mesmo hor\xE1rio da entrada de hoje"
      }[reason] || "";
    }
    return `
    <div class="ahg-dock-bar" id="ahg-dock-bar" role="button" tabindex="0" aria-label="Expandir painel ancorado"${title ? ` title="${escapeHtml(title)}"` : ""}>
        ${icon("clock", { size: 14 })}
        <span class="ahg-dock-bar-time">${time}</span>
        <span class="ahg-dock-bar-label">${escapeHtml(label)}</span>
    </div>`;
  }
  function bindAssistantCard(rootEl, { onPresetSelect } = {}) {
    if (!rootEl || typeof onPresetSelect !== "function") return;
    rootEl.querySelectorAll(".ahg-as-preset[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => onPresetSelect(btn.dataset.preset));
    });
  }
  function buildWeekViewHtml(weekPlan) {
    if (!weekPlan || !weekPlan.days?.length) return "";
    const rows = weekPlan.days.map((day) => {
      const cls = day.isToday ? "today" : day.isFuture ? "future" : "past";
      const pct = day.target > 0 ? Math.min(100, Math.round(day.worked / day.target * 100)) : 0;
      const deltaHtml = day.delta === null ? "" : `<span class="ahg-week-delta ${day.delta >= 0 ? "pos" : "neg"}">${renderMinutes(day.delta)}</span>`;
      return `
        <div class="ahg-week-day ${cls}" data-date="${escapeHtml(day.dateKey)}">
            <span class="ahg-week-lbl">${escapeHtml(day.weekdayLabel)}</span>
            <div class="ahg-week-bar" title="${renderMinutes(day.worked)} de ${renderMinutes(day.target)}"><div class="ahg-week-fill" style="width:${pct}%"></div></div>
            <span class="ahg-week-val">${renderMinutes(day.worked)}</span>
            ${deltaHtml}
        </div>`;
    }).join("");
    return `
    <div class="ahg-week" id="ahg-week-view">
        ${rows}
        <div class="ahg-week-balance">Saldo fechado da semana: <b class="${weekPlan.balance >= 0 ? "pos" : "neg"}">${renderMinutes(weekPlan.balance)}</b></div>
    </div>`;
  }

  // src/mirror/panel-renderer.js
  var PERSIST_KEY = "mirror-panel";
  function ensurePanelContainer() {
    let panel = document.getElementById("ahg-panel");
    let fab = document.getElementById("ahg-fab");
    if (!panel) {
      panel = document.createElement("div");
      panel.id = "ahg-panel";
      panel.className = "ahg-panel ahg-floating-panel";
      document.body.appendChild(panel);
    }
    if (!fab) {
      fab = createFab({
        id: "ahg-fab",
        icon: icon("clock", { size: 22 }),
        bottom: "20px",
        right: "20px",
        title: "Abrir painel Ahgora",
        onClick: () => setFloatingPanelVisible(panel, fab, true)
      });
    }
    return { panel, fab };
  }
  function buildHolidayRowHtml(hoje) {
    if (!hoje?.isHoliday || !(hoje.batidas?.length > 0)) return "";
    const mult = holidayMultiplier();
    const multLabel = `\xD7${String(mult).replace(".", ",")}`;
    const creditado = Math.round((hoje.trabalhado || 0) * mult);
    return `<div class="a-row infos" title="Feriado trabalhado em car\xE1ter especial \u2014 cada hora vale ${multLabel} no banco (Configura\xE7\xF5es)">
        <span class="a-lbl">${icon("calendar")} Feriado ${multLabel}</span>
        <span class="a-val pos">${renderMinutes(hoje.trabalhado || 0)} \u2192 +${renderMinutes(creditado)}<small class="a-cap">car\xE1ter especial \xB7 pr\xE9via do banco</small></span></div>`;
  }
  function buildShiftPairsHtml(turnos = []) {
    let n = 0;
    return (turnos || []).map((t) => {
      const label = t.countsForPrevDay ? "Turno de ontem" : `${++n}\xBA turno`;
      const entrada = `${renderText(t.entrada)}${t.entradaPrevDay ? ' <small class="a-cap">ontem</small>' : ""}`;
      const saida = `${renderText(t.saida)}${t.saidaNextDay ? ' <small class="a-cap">+1 dia</small>' : ""}`;
      const notas = [renderMinutes(t.total)];
      if (t.aberto) notas.push("em andamento");
      if (t.countsForPrevDay) notas.push("conta em ontem");
      return `<div class="a-row ${t.classe}"><span class="a-lbl">${label}</span><span class="a-val neu">${entrada} \u2192 ${saida}<small class="a-cap">${notas.join(" \xB7 ")}</small></span></div>`;
    }).join("");
  }
  function buildPanelHtml(resumo, cfg, view = {}) {
    const r = resumo;
    const state = privacyButtonState();
    const fmtAnomalyDay = (x) => {
      const d = x.date instanceof Date ? x.date : new Date(x.date);
      return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} (${x.count})`;
    };
    const anomalyExtra = (r.punchAnomalyDays?.length || 0) > 4 ? ` +${r.punchAnomalyDays.length - 4}` : "";
    const anomalyLabel = r.punchAnomalyDays?.length ? r.punchAnomalyDays.slice(0, 4).map(fmtAnomalyDay).join(" \xB7 ") + anomalyExtra : "Sem inconsist\xEAncias";
    const HEALTH_STYLES = {
      neg: { icon: "octagon-alert", row: "danger", val: "neg" },
      warn: { icon: "triangle-alert", row: "warn", val: "warn" }
    };
    const health = HEALTH_STYLES[r.hojePunchHealth?.level] || { icon: "circle-check", row: "ok", val: "pos" };
    let html = `
    ${view.dockBarHtml || ""}
    <div class="a-tit">
        ${icon("clock")} Painel Inteligente v${CONFIG.VERSAO}
        <button class="ahg-privacy-btn" id="ahg-privacy-toggle" title="${state.title}" aria-label="${state.title}" aria-pressed="${state.pressed}">${icon(state.iconName, { size: 14 })}</button>
        ${view.dockMenuHtml || ""}
        <button class="a-x" id="ahg-min" title="Minimizar" aria-label="Minimizar painel">${icon("minus", { size: 14 })}</button>
    </div>
    <div class="a-body">
        ${view.assistantHtml || ""}
        <div class="a-sec">Status atual</div>
        <div class="a-row infos"><span class="a-lbl">Situa\xE7\xE3o</span><span class="a-val neu">${renderText(r.status)}</span></div>
        <div class="a-row ${health.row}">
            <span class="a-lbl">${icon(health.icon)} Batidas hoje</span>
            <span class="a-val ${health.val}">${r.hoje.batidas.length} \xB7 ${renderText(r.hojePunchHealth?.short || "")}</span>
        </div>
        <div class="a-row infos"><span class="a-lbl">Trabalhado</span><span class="a-val ${r.hoje.saldo >= 0 ? "pos" : "warn"}">${renderMinutes(r.hoje.trabalhado)}</span></div>
        <div class="a-row infos"><span class="a-lbl">Saldo do dia</span><span class="a-val ${r.hoje.saldo >= 0 ? "pos" : "neg"}">${renderMinutes(r.hoje.saldo)}</span></div>
        ${buildHolidayRowHtml(r.hoje)}
    `;
    if (cfg.modoZen) {
      html += `</div><div class="a-foot">Modo Zen \xB7 Atualizado ${fmtHour(nowMin())}</div>`;
      return html;
    }
    if (cfg.flags?.F006_inconsistencias !== false && r.punchAnomalyDays?.length > 0) {
      html += `<div class="a-row warn"><span class="a-lbl">${icon("triangle-alert")} Aten\xE7\xE3o</span><span class="a-val warn"><small>${renderText(anomalyLabel)}</small></span></div>`;
    }
    if (r.alerta) {
      html += `<div class="a-row danger"><span class="a-lbl">Alerta</span><span class="a-val neg">${renderText(r.alerta)}</span></div>`;
    }
    html += `<hr class="a-div"><div class="a-sec">Semanal \u2014 sem. ${getWeekNumber(/* @__PURE__ */ new Date())}</div>
        <div class="a-row ${r.saldoSemana >= 0 ? "ok" : "warn"}"><span class="a-lbl">Saldo semanal</span>
        <span class="a-val ${r.saldoSemana >= 0 ? "pos" : "neg"}">${renderMinutes(r.saldoSemana)}<small class="a-cap">${renderMinutes(r.totalSemana)} trabalhadas \xB7 ${r.diasRegistrados} dias</small></span></div>
        ${view.weekHtml || ""}`;
    if (r.weeklyRestWarning) {
      html += `<div class="a-row warn"><span class="a-lbl">Descanso semanal</span><span class="a-val warn"><small>${renderText(r.weeklyRestWarning)}</small></span></div>`;
    }
    if (r.weeklyOvertimeWarning) {
      html += `<div class="a-row warn"><span class="a-lbl">Limite semanal</span><span class="a-val warn"><small>${renderText(r.weeklyOvertimeWarning)}</small></span></div>`;
    }
    if (r.monthlySundayRestWarning) {
      html += `<div class="a-row warn"><span class="a-lbl">Descanso mensal</span><span class="a-val warn"><small>${renderText(r.monthlySundayRestWarning)}</small></span></div>`;
    }
    if (r.abonoNotice) {
      html += `<div class="a-row infos"><span class="a-lbl">Abono/Folga</span><span class="a-val neu"><small>${renderText(r.abonoNotice)}</small></span></div>`;
    }
    if (r.monthlyAbsenceWarning) {
      html += `<div class="a-row infos"><span class="a-lbl">Aus\xEAncias</span><span class="a-val neu"><small>${renderText(r.monthlyAbsenceWarning)}</small></span></div>`;
    }
    html += `<hr class="a-div"><details class="ahg-details" id="ahg-day-details"><summary class="a-sec">Hoje em detalhe</summary>`;
    html += buildShiftPairsHtml(r.turnos);
    if (r.retornoMinimo) {
      html += `<div class="a-row infos"><span class="a-lbl">${icon("pause")} Intrajornada</span><span class="a-val neu">${renderClock(r.retornoMinimo)} \u2192 ${renderClock(r.retornoMaximo)}<small class="a-cap">m\xEDn ${formatIntervalDuration(CONFIG.INTERVALO_MINIMO)} \xB7 rec 1h \xB7 m\xE1x ${formatIntervalDuration(CONFIG.INTERVALO_MAXIMO)}</small></span></div>`;
    }
    html += `<div class="a-row ${r.interjornada?.podeBater ? "ok" : "warn"}"><span class="a-lbl">${icon("moon")} Interjornada</span><span class="a-val ${r.interjornada?.podeBater ? "pos" : "warn"}">${renderText(r.interjornada?.texto)}<small class="a-cap">${r.interjornada?.proximaPermitida ? "m\xEDnimo: " + renderText(r.interjornada.proximaPermitida) : ""}</small></span></div>`;
    html += `<div class="a-sec">Marcos do dia</div>
        <div class="a-row warn"><span class="a-lbl">${icon("triangle-alert")} 6h turno</span><span class="a-val warn">${renderClock(r.h6)}</span></div>
        <div class="a-row ok"><span class="a-lbl">${icon("circle-check")} 8h dia</span><span class="a-val pos">${renderClock(r.h8)}</span></div>
        <div class="a-row danger"><span class="a-lbl">${icon("octagon-alert")} 10h limite</span><span class="a-val neg">${renderClock(r.h10)}</span></div>
        <div class="a-row infos"><span class="a-lbl">${icon("flag")} Sa\xEDda ideal</span><span class="a-val neu">${renderClock(r.saidaIdeal)}</span></div>
    </details>`;
    html += `<hr class="a-div"><details class="ahg-details" id="ahg-month-details"><summary class="a-sec">Mensal \xB7 <span class="${r.saldoMes >= 0 ? "ahg-color-pos" : "ahg-color-neg"}">${renderMinutes(r.saldoMes)}</span></summary>
        <div class="a-row ${r.saldoMes >= 0 ? "ok" : "warn"}"><span class="a-lbl">Saldo mensal</span>
        <span class="a-val ${r.saldoMes >= 0 ? "pos" : "neg"}">${renderMinutes(r.saldoMes)}<small class="a-cap">${r.diasRestantesMes} \xFAteis restantes</small></span></div>
        <div class="a-row infos clickable" id="ahg-open-details" role="button" tabindex="0"><span class="a-lbl">${icon("bar-chart")} Horas realizadas</span><span class="a-val neu">${renderMinutes(r.totalMes)}</span></div>
        <div class="a-row infos clickable" id="ahg-export-csv" role="button" tabindex="0"><span class="a-lbl">${icon("download")} Exportar CSV</span><span class="a-val neu"><small>relat\xF3rio do m\xEAs</small></span></div>
        <div class="a-row infos clickable" id="ahg-export-csv-vertical" role="button" tabindex="0"><span class="a-lbl">${icon("download")} Exportar batidas</span><span class="a-val neu"><small>uma linha por batida</small></span></div>
    </details>`;
    if (cfg.flags?.F009_banco_horas !== false) {
      const bankPlan = view.bankPlan || buildBankPlan({ officialBalance: r.bancoHoras ?? null });
      const balanceValue = bankPlan.balanceInfo?.value ?? null;
      const summaryLabel = buildBankSummaryLabel(bankPlan.balanceInfo, bankPlan);
      html += `<hr class="a-div"><details class="ahg-details" id="ahg-bank-details"><summary class="a-sec">Banco de Horas \xB7 <span class="${balanceValue === null || balanceValue >= 0 ? "ahg-color-pos" : "ahg-color-neg"}">${summaryLabel}</span></summary>
            ${balanceValue !== null ? `<div class="a-row ${balanceValue >= 0 ? "ok" : "warn"}"><span class="a-lbl">${icon("hourglass")} Saldo ${bankPlan.balanceInfo?.source === "manual" ? "informado" : "acumulado"}</span>
            <span class="a-val ${balanceValue >= 0 ? "pos" : "neg"}">${renderMinutes(balanceValue)}</span></div>` : ""}
            ${buildBankPlanHtml(bankPlan)}
        </details>`;
    }
    html += `<hr class="a-div"><details class="ahg-details" id="ahg-config-details"><summary class="a-sec">Configura\xE7\xF5es</summary>
        <div class="ahg-config-grid">
            <div class="ahg-config-item"><span class="ahg-config-label">Tema</span>
                <select class="ahg-config-select" id="ahg-tema-select">
                    <option value="auto" ${cfg.tema === "auto" ? "selected" : ""}>Auto</option>
                    <option value="light" ${cfg.tema === "light" ? "selected" : ""}>Claro</option>
                    <option value="dark" ${cfg.tema === "dark" ? "selected" : ""}>Escuro</option>
                </select>
            </div>
            <div class="ahg-config-item"><span class="ahg-config-label">Hor\xE1rio de entrada</span>
                <input class="ahg-config-select" type="time" id="ahg-horario-entrada" value="${escapeHtml(cfg.horarioEntrada || "")}" title="Entrada habitual: a sugest\xE3o de entrada de amanh\xE3 usa este hor\xE1rio quando o descanso de 11h j\xE1 acabou">
            </div>
            <div class="ahg-config-item"><span class="ahg-config-label">Hora em feriado vale</span>
                <input class="ahg-config-select" type="number" id="ahg-mult-feriado" min="1" max="3" step="0.1" value="${Number(cfg.multFeriado) || 1.4}" title="Multiplicador do banco para horas trabalhadas em feriado (ex.: 1,4)">
            </div>
            <div class="ahg-config-item ahg-items-center ahg-gap-8"><span class="ahg-config-label">Recarregar p\xE1gina a cada ${CONFIG.AUTO_REFRESH_MINUTES}min</span>
                <input type="checkbox" id="ahg-auto-reload-toggle" ${cfg.autoReloadAtivo ? "checked" : ""} title="Complemento opcional ao refresh reativo: recarrega a aba periodicamente. Desligado por padr\xE3o.">
            </div>
        </div>
    </details>`;
    html += `</div><div class="a-foot">Atualizado ${fmtHour(nowMin())}</div>`;
    return html;
  }
  function renderMirrorPanel(resumo) {
    if (!resumo) return;
    const cfg = ConfigStore.get();
    const { panel, fab } = ensurePanelContainer();
    const alarmConfig = getAlarmConfig();
    const plan = getJourneyPlan();
    const assistant = buildAssistantPlan({
      batidas: resumo.hoje.batidasJornada || resumo.hoje.batidas,
      restStartToday: resumo.restStartToday || null,
      planMinutes: plan.minutes,
      saldoSemana: resumo.saldoSemanaSemHoje,
      yesterdayLastPunch: resumo.yesterdayLastPunch || null
    });
    const weekPlan = buildWeekPlan({ dias: resumo.dias, planMinutes: plan.minutes });
    const exitFinalStep = assistant.schedule?.find((s) => s.id === "exitFinal");
    const todayPlannedExit = exitFinalStep && exitFinalStep.status !== "done" ? exitFinalStep.time : null;
    const bankPlan = buildBankPlan({
      officialBalance: resumo.bancoHoras ?? null,
      manualBalance: getManualBalance(),
      goal: getBankGoal(),
      dias: resumo.dias,
      hoje: /* @__PURE__ */ new Date(),
      planMinutes: plan.minutes,
      now: nowMin(),
      todayPlannedExit
    });
    if (bankPlan.completed) clearBankGoal();
    const bankTodayExit = bankPlan.days?.find((d) => d.isToday)?.suggestedExit ?? null;
    gmSetJsonCrossOrigin(STORAGE_KEYS.BANK_PLAN_SNAPSHOT, buildBankPlanSnapshot(bankPlan, resumo.hoje?.dateKey || null, plan.minutes, todayPlannedExit));
    const view = {
      assistantHtml: buildAssistantCardHtml(assistant, plan, { alarmConfig, bankExit: bankTodayExit }),
      weekHtml: buildWeekViewHtml(weekPlan),
      // Fixado numa borda: pílula com os 4 horários; a saída final segue a
      // meta de banco de horas, se houver.
      dockBarHtml: buildDockBarHtml(assistant, resumo.status, {
        full: !!getDockEdge(PERSIST_KEY),
        edge: getDockEdge(PERSIST_KEY),
        exitOverride: { time: bankTodayExit }
      }),
      dockMenuHtml: buildDockMenuHtml(getDockEdge(PERSIST_KEY), getDockMini(PERSIST_KEY)),
      bankPlan
    };
    const keepMinimized = panel.dataset.ahgRendered === "true" && !panel.classList.contains("active");
    panel.dataset.ahgRendered = "true";
    const openDetailIds = [...panel.querySelectorAll("details[open]")].map((d) => d.id).filter(Boolean);
    const bodyScroll = panel.querySelector(".a-body")?.scrollTop || 0;
    const active = document.activeElement;
    let focusSelector = null;
    if (active && panel.contains(active)) {
      if (active.id) focusSelector = `#${CSS.escape(active.id)}`;
      else if (active.dataset?.preset) focusSelector = `.ahg-as-preset[data-preset="${active.dataset.preset}"]`;
    }
    panel.innerHTML = buildPanelHtml(resumo, cfg, view);
    setFloatingPanelVisible(panel, fab, !keepMinimized);
    openDetailIds.forEach((id) => {
      const details = panel.querySelector(`#${CSS.escape(id)}`);
      if (details) details.open = true;
    });
    const bodyEl = panel.querySelector(".a-body");
    if (bodyEl && bodyScroll) bodyEl.scrollTop = bodyScroll;
    if (focusSelector) panel.querySelector(focusSelector)?.focus();
    bindAssistantCard(panel, {
      onPresetSelect: (presetId) => {
        setJourneyPlan(presetId);
        renderMirrorPanel(resumo);
      }
    });
    applyTheme(cfg.tema);
    const dragHandle = getDockMini(PERSIST_KEY) ? "#ahg-dock-bar" : ".a-tit";
    makePanelDraggable(panel, dragHandle, { persistKey: PERSIST_KEY });
    applySavedPanelPosition(panel, PERSIST_KEY);
    applyPanelDock(panel, PERSIST_KEY);
    applyPrivacyState();
    bindDockMenu(panel, PERSIST_KEY, () => renderMirrorPanel(resumo));
    bindDockBarExpand(panel);
    bindDockMinimizeButton(panel, fab, "#ahg-min");
    const bankManualSave = panel.querySelector("#ahg-bank-manual-save");
    if (bankManualSave) {
      bankManualSave.addEventListener("click", () => {
        const value = toMin(panel.querySelector("#ahg-bank-manual-input")?.value);
        if (value === null) {
          showLoggerToast("Informe um saldo v\xE1lido (ex.: 5:30 ou -2:00)");
          return;
        }
        setManualBalance(value);
        renderMirrorPanel(resumo);
      });
    }
    const bankModeToggle = panel.querySelector("#ahg-bank-mode-toggle");
    if (bankModeToggle) {
      bankModeToggle.querySelectorAll("[data-bank-mode]").forEach((btn) => {
        btn.addEventListener("click", () => {
          bankModeToggle.querySelectorAll("[data-bank-mode]").forEach((b) => {
            b.classList.toggle("active", b === btn);
            b.setAttribute("aria-pressed", b === btn ? "true" : "false");
          });
          const mode = btn.dataset.bankMode;
          const amountRow = panel.querySelector("#ahg-bank-amount-row");
          const targetRow = panel.querySelector("#ahg-bank-target-row");
          if (amountRow) amountRow.hidden = mode !== "amount";
          if (targetRow) targetRow.hidden = mode !== "target";
          panel.querySelector(mode === "amount" ? "#ahg-bank-amount" : "#ahg-bank-target")?.focus();
        });
      });
    }
    const bankDeadlineToggle = panel.querySelector("#ahg-bank-deadline-toggle");
    if (bankDeadlineToggle) {
      bankDeadlineToggle.querySelectorAll("[data-deadline-type]").forEach((btn) => {
        btn.addEventListener("click", () => {
          bankDeadlineToggle.querySelectorAll("[data-deadline-type]").forEach((b) => b.classList.toggle("active", b === btn));
          const isDays = btn.dataset.deadlineType === "days";
          const daysRow = panel.querySelector("#ahg-bank-deadline-days");
          const dateRow = panel.querySelector("#ahg-bank-deadline-date");
          if (daysRow) daysRow.hidden = !isDays;
          if (dateRow) dateRow.hidden = isDays;
        });
      });
    }
    const bankGoalCreate = panel.querySelector("#ahg-bank-goal-create");
    if (bankGoalCreate) {
      bankGoalCreate.addEventListener("click", () => {
        const mode = panel.querySelector("#ahg-bank-mode-toggle [data-bank-mode].active")?.dataset.bankMode || "zero";
        const amountMinutes = mode === "amount" ? toMin(panel.querySelector("#ahg-bank-amount")?.value) : null;
        const targetRaw = String(panel.querySelector("#ahg-bank-target")?.value || "").trim().replace(/^\+/, "");
        const targetMinutes = mode === "target" ? toMin(targetRaw) : null;
        const deadlineType = panel.querySelector("#ahg-bank-deadline-toggle [data-deadline-type].active")?.dataset.deadlineType || "days";
        const deadlineDays = Number(panel.querySelector("#ahg-bank-days")?.value) || 5;
        const deadlineDate = panel.querySelector("#ahg-bank-date")?.value || null;
        const floorMinutes = toMin(panel.querySelector("#ahg-bank-floor")?.value) ?? DEFAULT_FLOOR_MINUTES;
        const reserveMinutes = toMin(panel.querySelector("#ahg-bank-reserve")?.value) ?? 0;
        if (mode === "amount" && (amountMinutes === null || amountMinutes <= 0)) {
          showLoggerToast("Informe quanto reduzir (ex.: 2:00)");
          return;
        }
        if (mode === "target" && targetMinutes === null) {
          showLoggerToast("Informe o saldo-alvo (ex.: +10:00 ou -2:00)");
          return;
        }
        if (deadlineType === "date" && !deadlineDate) {
          showLoggerToast("Informe a data do prazo");
          return;
        }
        setBankGoal(
          { mode, amountMinutes, targetMinutes, deadlineType, deadlineDays, deadlineDate, floorMinutes, reserveMinutes },
          bankPlan.balanceInfo?.value ?? resumo.bancoHoras ?? 0
        );
        renderMirrorPanel(resumo);
      });
    }
    const bankGoalCancel = panel.querySelector("#ahg-bank-goal-cancel");
    if (bankGoalCancel) {
      bankGoalCancel.addEventListener("click", () => {
        clearBankGoal();
        renderMirrorPanel(resumo);
      });
    }
    const privacyBtn = panel.querySelector("#ahg-privacy-toggle");
    if (privacyBtn) {
      privacyBtn.addEventListener("click", () => {
        togglePrivacyHidden();
      });
    }
    const bindActivate = (el2, fn) => {
      if (!el2) return;
      el2.addEventListener("click", fn);
      el2.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          fn();
        }
      });
    };
    bindActivate(panel.querySelector("#ahg-open-details"), () => abrirDetalhes(resumo.dias));
    bindActivate(panel.querySelector("#ahg-export-csv"), () => exportarCsvMensal(resumo.dias));
    bindActivate(panel.querySelector("#ahg-export-csv-vertical"), () => exportarCsvBatidas(resumo.dias));
    const themeSelect = panel.querySelector("#ahg-tema-select");
    if (themeSelect) {
      themeSelect.addEventListener("change", (e) => {
        ConfigStore.patch({ tema: e.target.value });
        applyTheme(e.target.value);
        renderMirrorPanel(resumo);
      });
    }
    const entryInput = panel.querySelector("#ahg-horario-entrada");
    if (entryInput) {
      entryInput.addEventListener("change", () => {
        const value = entryInput.value ? normalizePunchTime(entryInput.value) : "";
        if (value === null) {
          showLoggerToast("Hor\xE1rio de entrada inv\xE1lido (ex.: 08:00)");
          return;
        }
        ConfigStore.patch({ horarioEntrada: value });
        renderMirrorPanel(resumo);
      });
    }
    const multInput = panel.querySelector("#ahg-mult-feriado");
    if (multInput) {
      multInput.addEventListener("change", () => {
        const value = Number(String(multInput.value).replace(",", "."));
        if (!Number.isFinite(value) || value < 1 || value > 3) {
          showLoggerToast("Multiplicador inv\xE1lido (entre 1 e 3, ex.: 1,4)");
          return;
        }
        ConfigStore.patch({ multFeriado: Math.round(value * 100) / 100 });
        bus.emit("config:holiday-multiplier");
      });
    }
    const autoReloadToggle = panel.querySelector("#ahg-auto-reload-toggle");
    if (autoReloadToggle) {
      autoReloadToggle.addEventListener("change", () => {
        ConfigStore.patch({ autoReloadAtivo: autoReloadToggle.checked });
      });
    }
    bus.emit("panel:rendered", { page: "mirror" });
  }

  // src/logger/month-history.js
  var WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "s\xE1b"];
  var MONTHS = [
    "janeiro",
    "fevereiro",
    "mar\xE7o",
    "abril",
    "maio",
    "junho",
    "julho",
    "agosto",
    "setembro",
    "outubro",
    "novembro",
    "dezembro"
  ];
  function monthKey(date) {
    return formatDateKey(date).slice(0, 7);
  }
  function historyWindowStartKey(hoje = /* @__PURE__ */ new Date()) {
    return formatDateKey(new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1));
  }
  function sortPunches(punches) {
    return [...new Set(punches)].sort((a, b) => (toMin(a) ?? 0) - (toMin(b) ?? 0));
  }
  function getMirrorDays() {
    return gmGetJson(STORAGE_KEYS.MIRROR_DAYS, {}) || {};
  }
  function persistMirrorDays(dias, hoje = /* @__PURE__ */ new Date()) {
    if (!Array.isArray(dias) || !dias.some((d) => d.isToday)) return false;
    const store = getMirrorDays();
    dias.forEach((d) => {
      if (!d?.dateKey || d.isFuture) return;
      if (d.batidas?.length) store[d.dateKey] = [...d.batidas];
      else delete store[d.dateKey];
    });
    const startKey = historyWindowStartKey(hoje);
    Object.keys(store).forEach((k) => {
      if (k < startKey) delete store[k];
    });
    gmSetJson(STORAGE_KEYS.MIRROR_DAYS, store);
    return true;
  }
  function dayLabel(dateKey) {
    const [y, m, d] = dateKey.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    return `${WEEKDAYS[date.getDay()]} ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
  }
  function monthLabel(key) {
    const [y, m] = key.split("-").map(Number);
    return `${MONTHS[m - 1]} ${y}`;
  }
  function buildMonthHistory({
    hoje = /* @__PURE__ */ new Date(),
    mirrorDays = {},
    overrides = {},
    history = [],
    todayPunches = null,
    todayMirrorPunches = null
  } = {}) {
    const startKey = historyWindowStartKey(hoje);
    const todayKey = formatDateKey(hoje);
    const inWindow = (k) => k >= startKey && k <= todayKey;
    const localByDay = {};
    (history || []).forEach((e) => {
      var _a;
      if (!e?.dateKey || !e.time || !inWindow(e.dateKey)) return;
      (localByDay[_a = e.dateKey] || (localByDay[_a] = [])).push(e.time);
    });
    const keys = /* @__PURE__ */ new Set([todayKey]);
    [mirrorDays, overrides, localByDay].forEach((src) => {
      Object.keys(src || {}).forEach((k) => {
        if (inWindow(k)) keys.add(k);
      });
    });
    const days = [...keys].sort().reverse().map((dateKey) => {
      const isToday = dateKey === todayKey;
      const rawMirror = mirrorDays?.[dateKey] || [];
      const mirror = isToday && Array.isArray(todayMirrorPunches) && todayMirrorPunches.length ? sortPunches(todayMirrorPunches) : sortPunches(rawMirror);
      const local = sortPunches(localByDay[dateKey] || []);
      const base = isToday && todayPunches?.length ? sortPunches(todayPunches) : mirror.length ? mirror : local;
      const manualPunches = overrides?.[dateKey] || [];
      const manual = manualPunches.length > 0;
      const source = manual ? "manual" : mirror.length ? "mirror" : "local";
      return {
        dateKey,
        label: dayLabel(dateKey),
        isToday,
        punches: manual ? sortPunches(manualPunches) : base,
        basePunches: base,
        mirrorPunches: mirror,
        localPunches: local,
        manual,
        source
      };
    }).filter((d) => d.isToday || d.punches.length > 0);
    const currentKey = monthKey(hoje);
    const prevKey = startKey.slice(0, 7);
    const months = [currentKey, prevKey].map((key) => ({
      key,
      label: monthLabel(key),
      isCurrent: key === currentKey,
      days: days.filter((d) => d.dateKey.startsWith(key))
    }));
    return { months };
  }

  // src/logger/live-refresh.js
  var LOGGER_TRUTH_POLL_MS = 5e3;
  var LOGGER_CLOCK_REFRESH_MS = 6e4;
  function startLoggerLiveRefresh(rerender, {
    truthPollMs = LOGGER_TRUTH_POLL_MS,
    clockRefreshMs = LOGGER_CLOCK_REFRESH_MS
  } = {}) {
    const timers = [];
    const onHistoryChange = () => rerender();
    bus.on("punch-history:changed", onHistoryChange);
    const unsubscribeGm = gmOnValueChange(STORAGE_KEYS.SHARED_TRUTH, () => rerender());
    if (!unsubscribeGm) {
      let lastSeen = gmGetJsonCrossOrigin(STORAGE_KEYS.SHARED_TRUTH, null)?.updatedAt || null;
      timers.push(setInterval(() => {
        const updatedAt = gmGetJsonCrossOrigin(STORAGE_KEYS.SHARED_TRUTH, null)?.updatedAt || null;
        if (updatedAt !== lastSeen) {
          lastSeen = updatedAt;
          rerender();
        }
      }, truthPollMs));
    }
    timers.push(setInterval(() => rerender(), clockRefreshMs));
    return function stopLoggerLiveRefresh() {
      bus.off("punch-history:changed", onHistoryChange);
      unsubscribeGm?.();
      timers.forEach(clearInterval);
    };
  }

  // src/logger/mirror-sync.js
  function getTodayBounds(date = /* @__PURE__ */ new Date()) {
    const start = new Date(date);
    start.setHours(0, 0, 0, 0);
    const end = new Date(date);
    end.setHours(23, 59, 59, 999);
    return {
      todayKey: formatDateKey(date),
      startMs: start.getTime(),
      endMs: end.getTime()
    };
  }
  function getMirrorTodayContext(sharedTruth, todayKey) {
    const mirrorToday = gmGetJsonCrossOrigin(STORAGE_KEYS.MIRROR_TODAY, []);
    const mirrorTodayRef = gmGetJsonCrossOrigin(STORAGE_KEYS.MIRROR_TODAY_REF, "");
    const fromTruth = sharedTruth?.todayPunches && sharedTruth?.todayKey === todayKey ? sharedTruth.todayPunches : null;
    const fromCache = mirrorTodayRef === todayKey ? mirrorToday : null;
    const mirrorPunches = fromTruth || fromCache || [];
    const mirrorSource = fromTruth ? "truth" : fromCache ? "cache" : null;
    const hasMirrorData = mirrorPunches.length > 0;
    const hasSharedStaleCache = sharedTruth?.todayKey && sharedTruth.todayKey !== todayKey;
    const hasMirrorStaleCache = mirrorTodayRef && mirrorTodayRef !== todayKey;
    const parsedUpdatedAt = fromTruth && sharedTruth?.updatedAt ? Date.parse(sharedTruth.updatedAt) : NaN;
    const mirrorSyncedAtMs = Number.isFinite(parsedUpdatedAt) ? parsedUpdatedAt : null;
    return {
      sharedTodayKey: sharedTruth?.todayKey || null,
      mirrorTodayKey: mirrorTodayRef || null,
      mirrorPunches,
      mirrorSource,
      mirrorSyncedAtMs,
      hasMirrorData,
      hasSharedStaleCache,
      hasMirrorStaleCache
    };
  }
  function getYesterdayContext(sharedTruth, todayDate = /* @__PURE__ */ new Date()) {
    const ontem = new Date(todayDate);
    ontem.setDate(ontem.getDate() - 1);
    const yesterdayKey = formatDateKey(ontem);
    const candidates = [];
    const stored = gmGetJsonCrossOrigin(STORAGE_KEYS.PREV_DAY_LAST_PUNCH, null);
    if (stored?.dateKey === yesterdayKey && stored.lastPunch) {
      candidates.push(stored.lastPunch);
    }
    if (sharedTruth?.todayKey === yesterdayKey) {
      const punches = sharedTruth.todayPunches || [];
      if (punches.length) candidates.push(punches[punches.length - 1]);
    }
    getPunchHistory().forEach((entry) => {
      if (entry.dateKey === yesterdayKey && entry.time) candidates.push(entry.time);
    });
    if (!candidates.length) return { yesterdayLastPunch: null };
    const yesterdayLastPunch = candidates.reduce((a, b) => toMin(b) > toMin(a) ? b : a);
    return { yesterdayLastPunch };
  }
  function buildLoggerPunchTimeline(history, mirrorPunches, startMs, endMs) {
    const todayHistory = (history || []).filter((entry) => entry.timestamp >= startMs && entry.timestamp <= endMs);
    const mirrorSet = new Set(mirrorPunches || []);
    const reconciled = todayHistory.filter((entry) => !mirrorSet.has(entry.time));
    const localOnlyPunches = reconciled.map((entry) => entry.time);
    const combined = [
      ...mirrorPunches || [],
      ...localOnlyPunches.filter((t) => !(mirrorPunches || []).includes(t))
    ].sort((a, b) => toMin(a) - toMin(b));
    const combinedLastPunch = combined[combined.length - 1] || null;
    const pendingLocalHistoryEntries = reconciled;
    const historyTimelineEntries = (history || []).map((entry) => ({
      ...entry,
      isToday: entry.timestamp >= startMs && entry.timestamp <= endMs
    }));
    return {
      localOnlyPunches,
      combinedPunches: combined,
      combinedLastPunch,
      pendingLocalHistoryEntries,
      historyTimelineEntries
    };
  }
  function buildSharedTruth(resumo) {
    return {
      source: "mirror",
      updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      todayKey: resumo.hoje?.dateKey || formatDateKey(),
      todayPunches: resumo.hoje?.batidas || [],
      workedToday: resumo.hoje?.trabalhado || 0,
      dayBalance: resumo.hoje?.saldo || 0,
      // Contexto para o Logger recalcular trabalhado/saldo do dia ao vivo
      // (o valor acima congela no instante da última publicação do Mirror).
      isBusinessDay: resumo.hoje?.isBusinessDay !== false,
      isRestDay: !!resumo.hoje?.isRestDay,
      isHoliday: !!resumo.hoje?.isHoliday,
      weekWorked: resumo.totalSemana || 0,
      weekBalance: resumo.saldoSemana || 0,
      monthWorked: resumo.totalMes || 0,
      monthBalance: resumo.saldoMes || 0,
      bankBalance: resumo.bankBalance?.value ?? null,
      bankSource: resumo.bankBalance?.source || "indisponivel",
      status: resumo.status || "",
      guidance: resumo.guidance || null,
      idealExit: resumo.saidaIdeal || null,
      h6: resumo.h6 || null,
      h8: resumo.h8 || null,
      h10: resumo.h10 || null
    };
  }

  // src/logger/logger-vm.js
  function getLoggerGuidance() {
    const bounds = getTodayBounds();
    const sharedTruth = gmGetJsonCrossOrigin(STORAGE_KEYS.SHARED_TRUTH, null);
    const isTruthFresh = sharedTruth?.todayKey === bounds.todayKey;
    return isTruthFresh && sharedTruth?.guidance || null;
  }
  function getLoggerVm() {
    const bounds = getTodayBounds();
    const sharedTruth = gmGetJsonCrossOrigin(STORAGE_KEYS.SHARED_TRUTH, null);
    const mirrorCtx = getMirrorTodayContext(sharedTruth, bounds.todayKey);
    const yesterdayCtx = getYesterdayContext(sharedTruth);
    const rawHistory = getPunchHistory();
    const { history, removedCount } = reconcileTodayLocalHistoryWithMirror(
      rawHistory,
      mirrorCtx.mirrorPunches,
      bounds.startMs,
      bounds.endMs
    );
    if (removedCount > 0) {
      gmSetJson(STORAGE_KEYS.PUNCH_HISTORY, history);
    }
    const timeline = buildLoggerPunchTimeline(
      history,
      mirrorCtx.mirrorPunches,
      bounds.startMs,
      bounds.endMs
    );
    const overrides = gmGetJson(STORAGE_KEYS.LOCAL_DAY_PUNCHES, {}) || {};
    const todayOverride = overrides[bounds.todayKey] || [];
    const monthHistory = buildMonthHistory({
      mirrorDays: getMirrorDays(),
      overrides,
      history,
      todayPunches: timeline.combinedPunches,
      todayMirrorPunches: mirrorCtx.mirrorPunches
    });
    if (todayOverride.length) {
      timeline.combinedPunches = [...todayOverride];
      timeline.combinedLastPunch = todayOverride[todayOverride.length - 1];
    }
    const isTruthFresh = sharedTruth?.todayKey === bounds.todayKey;
    const liveDayBalance = isTruthFresh ? computeDayBalance(timeline.combinedPunches, sharedTruth.isBusinessDay !== false, nowMin(), dayBalanceOptions(sharedTruth)) : { trabalhado: 0, saldo: 0 };
    const liveWeekBalance = isTruthFresh ? (sharedTruth.weekBalance || 0) - (sharedTruth.dayBalance || 0) + liveDayBalance.saldo : 0;
    const liveMonthBalance = isTruthFresh ? (sharedTruth.monthBalance || 0) - (sharedTruth.dayBalance || 0) + liveDayBalance.saldo : 0;
    const alarmConfig = getAlarmConfig();
    return {
      ...timeline,
      ...mirrorCtx,
      ...yesterdayCtx,
      todayManual: todayOverride.length > 0,
      monthHistory,
      workedToday: liveDayBalance.trabalhado,
      dayBalance: liveDayBalance.saldo,
      weekBalance: liveWeekBalance,
      monthBalance: liveMonthBalance,
      // Semana ISO às vezes pega dia(s) de outro mês — por isso "Saldo
      // semana" e "Saldo mês" podem não bater, sem ser bug (fato do calendário).
      weekCrossesMonth: weekCrossesMonth(),
      // Banco total muda devagar: o último publicado vale mesmo de outro dia.
      // bankBalancePreview soma o saldo ao vivo de hoje por cima do oficial
      // (que só reflete o trabalho de hoje depois, no fechamento do dia).
      bankBalance: sharedTruth?.bankBalance ?? null,
      bankBalancePreview: isTruthFresh && sharedTruth?.bankBalance != null ? sharedTruth.bankBalance + liveDayBalance.saldo : null,
      bankSource: sharedTruth?.bankSource || "indisponivel",
      status: isTruthFresh && sharedTruth?.status || "",
      guidance: isTruthFresh && sharedTruth?.guidance || null,
      alarmEnabled: alarmConfig?.enabled ?? true,
      alarmConfig
    };
  }

  // src/logger/quick-actions.js
  var LOGGER_GCAL_AUTOPEN_MAX_ENTRIES = 120;
  var DEFAULT_DEVICE_PATTERN = /^[A-Za-z0-9_-]+$/;
  function readDefaultDevice(href) {
    if (!href) return null;
    try {
      const value = new URL(href).searchParams.get("defaultDevice");
      const code = (value || "").trim();
      return DEFAULT_DEVICE_PATTERN.test(code) ? code : null;
    } catch {
      return null;
    }
  }
  function buildMirrorUrl(href = typeof window !== "undefined" ? window.location.href : "") {
    const code = readDefaultDevice(href);
    return code ? `${CONFIG.URL_MIRROR_DEVICE_BASE}${code}` : CONFIG.URL_MIRROR_FALLBACK;
  }
  function readLoggerGcalAutoOpenState() {
    return gmGetJson(STORAGE_KEYS.LOGGER_GCAL_AUTOPEN, {});
  }
  function hasLoggerGcalAutoOpenToken(token) {
    const state = readLoggerGcalAutoOpenState();
    return !!state[token];
  }
  function markLoggerGcalAutoOpenToken(token, status) {
    const state = readLoggerGcalAutoOpenState();
    state[token] = { status, at: (/* @__PURE__ */ new Date()).toISOString() };
    const keys = Object.keys(state).sort();
    while (keys.length > LOGGER_GCAL_AUTOPEN_MAX_ENTRIES) {
      delete state[keys.shift()];
    }
    gmSetJson(STORAGE_KEYS.LOGGER_GCAL_AUTOPEN, state);
  }
  function buildAutoGcalMaxMinusLink(guidance, alarmConfig) {
    if (!guidance || !alarmConfig) return null;
    const cfg = { ...DEFAULT_ALARM_CONFIG, ...alarmConfig || {} };
    if (!cfg.quickGcalEnabled) return null;
    const stage = guidance.stage || "entry";
    let maxMinute = null;
    let maxLabel = "";
    if (stage === "interval") {
      maxMinute = guidance.firstExitMax;
      maxLabel = "Sa\xEDda m\xE1xima";
    } else if (stage === "return") {
      maxMinute = guidance.intervalMax;
      maxLabel = "Retorno m\xE1ximo";
    } else if (stage === "exit") {
      maxMinute = guidance.day10h;
      maxLabel = "Sa\xEDda 10h";
    } else {
      return null;
    }
    if (maxMinute === null || maxMinute === void 0) return null;
    const lead = cfg.quickGcalOffsetMinutes ?? DEFAULT_ALARM_CONFIG.quickGcalOffsetMinutes;
    const startMinute = maxMinute - lead;
    const baseDate = /* @__PURE__ */ new Date();
    const title = maxLabel;
    const details = `Evento criado pelo Ahgora Panel - ${maxLabel}`;
    const userPath = cfg.gcalUserPath;
    const gcal = buildGoogleCalendarUrl({ title, details, startMinute, endMinute: maxMinute, baseDate, userPath });
    const outlook = buildOutlookCalendarUrl({ title, details, startMinute, endMinute: maxMinute, baseDate });
    return {
      gcal,
      outlook,
      leadMinutes: lead,
      startMinute,
      maxMinute,
      maxLabel,
      stage
    };
  }
  function canAutoOpenQuickGcal(autoLink, alarmConfig) {
    if (!autoLink || !autoLink.gcal) return false;
    const cfg = { ...DEFAULT_ALARM_CONFIG, ...alarmConfig || {} };
    if (!cfg.quickGcalAutoOpenEnabled) return false;
    if (cfg.quickCalendarProvider === "outlook") return false;
    const desiredStage = cfg.quickGcalAutoOpenStage || "off";
    if (desiredStage === "off") return false;
    if (desiredStage !== "any" && desiredStage !== autoLink.stage) return false;
    return true;
  }
  function maybeAutoOpenQuickCalendar(vm, autoLink) {
    if (!canAutoOpenQuickGcal(autoLink, vm?.alarmConfig)) return false;
    const todayKey = formatDateKey();
    const token = `${todayKey}:${autoLink.stage}:${vm.alarmConfig.quickGcalAutoOpenStage}:${autoLink.maxMinute}:${autoLink.leadMinutes}`;
    if (hasLoggerGcalAutoOpenToken(token)) return false;
    const message = `Abrir Google Calendar para "${autoLink.maxLabel}" (${fmtHour(autoLink.startMinute)}\u2013${fmtHour(autoLink.maxMinute)})?`;
    if (typeof window !== "undefined" && window.confirm(message)) {
      openInNewTab(autoLink.gcal);
      markLoggerGcalAutoOpenToken(token, "accepted");
      return true;
    }
    markLoggerGcalAutoOpenToken(token, "dismissed");
    return false;
  }

  // src/logger/host-anchors.js
  var PUNCH_CTA_TEXT_RE = /punch-?in|registr\w*\s+(seu\s+)?ponto|bater\s+ponto|marcar\s+ponto/i;
  var EXCLUDED_SCOPES = '[role="presentation"], [role="dialog"], .ahg-panel, .ahg-toast-region';
  function findPunchCta(root = document) {
    for (const btn of root.querySelectorAll("button")) {
      if (btn.closest(EXCLUDED_SCOPES)) continue;
      if (PUNCH_CTA_TEXT_RE.test((btn.textContent || "").trim())) return btn;
    }
    return null;
  }
  function findLoggerContentAnchor(root = document) {
    const cta = findPunchCta(root);
    if (!cta) return null;
    const container = cta.closest(".MuiGrid-container");
    if (!container) return null;
    return container.parentElement?.closest(".MuiGrid-item") || container;
  }
  var PROMO_CTA_TEXT_RE = /i want to know more|quero saber mais|saiba\s+mais/i;
  function findPromoBanner(root = document) {
    for (const btn of root.querySelectorAll("button, a")) {
      if (btn.closest(EXCLUDED_SCOPES)) continue;
      if (!PROMO_CTA_TEXT_RE.test((btn.textContent || "").trim())) continue;
      let el2 = btn;
      for (let i = 0; i < 5 && el2.parentElement; i++) {
        el2 = el2.parentElement;
        const rect = el2.getBoundingClientRect();
        const bg = getComputedStyle(el2).backgroundColor;
        if (rect.width > 300 && bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent") return el2;
      }
      return btn.parentElement || btn;
    }
    return null;
  }

  // src/logger/logger-renderer.js
  var PERSIST_KEY2 = "logger-panel";
  function ensureLoggerContainer() {
    let panel = document.getElementById("ahg-batida-panel");
    let fab = document.getElementById("ahg-batida-fab") || document.getElementById("ahg-v3-batida-fab");
    if (!panel) {
      panel = document.createElement("div");
      panel.id = "ahg-batida-panel";
      panel.className = "ahg-panel ahg-floating-panel ahg-v3-batida-panel";
      document.body.appendChild(panel);
    }
    if (!fab) {
      fab = createFab({
        id: "ahg-batida-fab",
        icon: icon("clock", { size: 22 }),
        bottom: "20px",
        right: "20px",
        title: "Abrir logger Ahgora",
        onClick: () => setFloatingPanelVisible(panel, fab, true)
      });
    }
    return { panel, fab };
  }
  function resolveDataSource(state) {
    if (state.mirrorSource === "truth") {
      return { key: "ok", label: "Mirror sincronizado", short: "" };
    }
    if (state.mirrorSource === "cache") {
      return { key: "cache", label: "Cache local do Mirror", short: "cache" };
    }
    if (state.hasSharedStaleCache || state.hasMirrorStaleCache) {
      return { key: "stale", label: "Cache de outro dia", short: "outro dia" };
    }
    return { key: "none", label: "Sem dados do Mirror", short: "sem dados" };
  }
  function buildMirrorLinkHtml(source, mirrorUrl) {
    const shortHtml = source.short ? `<span class="ahg-sync-label">${escapeHtml(source.short)}</span>` : "";
    return `<a class="ahg-mirror-link ahg-sync--${source.key}" id="ahg-logger-open-mirror" href="${escapeHtml(mirrorUrl)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(source.label)} \u2014 abrir espelho em nova aba" aria-label="Abrir espelho (${escapeHtml(source.label)})"><span class="ahg-sync-dot" aria-hidden="true"></span>Abrir espelho${shortHtml}</a>`;
  }
  var HIST_SLOTS = 4;
  function buildHistoryPunchesHtml(punches) {
    if (!punches.length) return '<span class="ahg-hist-empty">sem batidas</span>';
    const overflow = punches.length > HIST_SLOTS;
    const visible = overflow ? punches.slice(0, HIST_SLOTS - 1) : punches;
    let html = visible.map((t) => `<span class="ahg-hist-punch">${renderText(t)}</span>`).join("");
    if (overflow) {
      const all = punches.map((t) => renderText(t)).join(" \xB7 ");
      const rest = punches.length - visible.length;
      html += `<span class="ahg-hist-more" tabindex="0" title="${all}" aria-label="Todas as batidas: ${all}">+${rest}</span>`;
    }
    return html;
  }
  function buildHistoryHtml(monthHistory) {
    const months = monthHistory?.months || [];
    const total = months.reduce((n, m) => n + m.days.length, 0);
    let html = `<hr class="a-div"><details class="ahg-details" id="ahg-logger-history" open><summary class="a-sec">Hist\xF3rico</summary>`;
    if (total === 0) {
      html += '<div class="a-row neu"><span class="a-lbl">Sem registros</span></div>';
    }
    months.forEach((m) => {
      if (!m.days.length) return;
      html += `<details class="ahg-hist-month" id="ahg-logger-hist-${m.key}"${m.isCurrent ? " open" : ""}>
            <summary class="ahg-hist-month-title">${escapeHtml(m.label)} <small>${m.days.length} ${m.days.length === 1 ? "dia" : "dias"}</small></summary>
            <ul class="ahg-hist-list">`;
      m.days.forEach((d) => {
        const punches = buildHistoryPunchesHtml(d.punches);
        const badge = d.manual ? `<span class="ahg-hist-badge" title="Ajustado manualmente \u2014 vale no lugar do espelho neste painel" aria-label="Ajustado manualmente">${icon("pencil", { size: 9 })}</span>` : '<span class="ahg-hist-badge-slot"></span>';
        html += `<li class="ahg-hist-day${d.manual ? " is-manual" : ""}${d.isToday ? " is-today" : ""}">
                <span class="ahg-hist-date"${d.isToday ? ' title="Hoje"' : ""}>${escapeHtml(d.label)}</span>
                <span class="ahg-hist-punches">${punches}</span>
                ${badge}
                <button type="button" class="ahg-hist-edit" data-date-key="${escapeHtml(d.dateKey)}" title="Ajustar batidas manualmente" aria-label="Ajustar batidas de ${escapeHtml(d.label)}">${icon("pencil", { size: 11 })}</button>
            </li>`;
      });
      html += "</ul></details>";
    });
    return `${html}</details>`;
  }
  function captureDetailsState(panel) {
    const state = {};
    panel.querySelectorAll("details[id]").forEach((d) => {
      state[d.id] = d.open;
    });
    return state;
  }
  function restoreDetailsState(panel, state) {
    panel.querySelectorAll("details[id]").forEach((d) => {
      if (d.id in state) d.open = state[d.id];
    });
  }
  function findHistoryDay(vm, dateKey) {
    for (const m of vm.monthHistory?.months || []) {
      const day = m.days.find((d) => d.dateKey === dateKey);
      if (day) return day;
    }
    return null;
  }
  function buildLoggerHtml(vm, view = {}) {
    const state = vm;
    const lastPunch = state.combinedLastPunch;
    const pendingCount = state.pendingLocalHistoryEntries?.length || 0;
    const privacyState = privacyButtonState();
    const source = resolveDataSource(state);
    let html = `
    ${view.dockBarHtml || ""}
    <div class="a-tit">
        ${icon("clock")} Logger v${CONFIG.VERSAO}
        <button class="ahg-privacy-btn" id="ahg-logger-privacy-toggle" title="${privacyState.title}" aria-label="${privacyState.title}" aria-pressed="${privacyState.pressed}">${icon(privacyState.iconName, { size: 14 })}</button>
        ${view.dockMenuHtml || ""}
        <button class="a-x" id="ahg-logger-min" title="Minimizar" aria-label="Minimizar painel">${icon("minus", { size: 14 })}</button>
    </div>
    <div class="a-body">
        ${view.assistantHtml || ""}
        <div class="a-sec ahg-sec-action">\xDAltima batida ${buildMirrorLinkHtml(source, view.mirrorUrl || buildMirrorUrl())}</div>
        <div class="a-row infos"><span class="a-lbl">Hor\xE1rio</span><span class="a-val neu ahg-time-display">${lastPunch ? renderClock(toMin(lastPunch)) : "--:--"}</span></div>
    `;
    if (pendingCount > 0) {
      const pendingTimes = state.pendingLocalHistoryEntries.map((e) => renderText(e.time)).filter(Boolean).join(", ");
      const titleHint = pendingTimes ? ` (${escapeHtml(pendingTimes)})` : "";
      html += `<div class="a-row warn"><span class="a-lbl" title="Batidas locais ainda n\xE3o confirmadas no espelho${titleHint}">Pendentes</span><span class="a-val warn ahg-items-center ahg-gap-4" style="display:inline-flex"><span>${pendingCount} local</span><button type="button" class="ahg-btn ahg-btn-sm ahg-btn-danger" id="ahg-logger-clear-pending" title="Descartar batida(s) local(is) pendente(s)${titleHint}" aria-label="Descartar pendentes locais">${icon("trash", { size: 11 })}</button></span></div>`;
    }
    if (view.zen) {
      html += `</div><div class="a-foot">Modo Zen \xB7 Atualizado ${fmtHour((/* @__PURE__ */ new Date()).getHours() * 60 + (/* @__PURE__ */ new Date()).getMinutes())}</div>`;
      return html;
    }
    html += `<hr class="a-div"><div class="a-sec">Saldos</div>
        <div class="a-row infos"><span class="a-lbl">Trabalhado</span><span class="a-val neu">${renderMinutes(state.workedToday || 0)}</span></div>
        <div class="a-row infos"><span class="a-lbl">Saldo dia</span><span class="a-val ${(state.dayBalance || 0) >= 0 ? "pos" : "neg"}">${renderMinutes(state.dayBalance || 0)}</span></div>
        <div class="a-row infos"${state.weekCrossesMonth ? ` title="Semana cruza a virada do m\xEAs \u2014 ela pode somar um dia que 'Saldo m\xEAs' n\xE3o conta, por isso os dois podem n\xE3o bater"` : ""}><span class="a-lbl">Saldo semana</span><span class="a-val ${(state.weekBalance || 0) >= 0 ? "pos" : "neg"}">${renderMinutes(state.weekBalance || 0)}${state.weekCrossesMonth ? '<small class="a-cap">semana cruza o m\xEAs</small>' : ""}</span></div>
        <div class="a-row infos"><span class="a-lbl">Saldo m\xEAs</span><span class="a-val ${(state.monthBalance || 0) >= 0 ? "pos" : "neg"}">${renderMinutes(state.monthBalance || 0)}</span></div>`;
    if (state.bankBalance !== null && state.bankBalance !== void 0) {
      const bankHint = state.bankSource === "manual" ? "informado + acumulado" : "oficial Ahgora";
      const preview = state.bankBalancePreview;
      const previewHtml = preview !== null && preview !== void 0 && preview !== state.bankBalance ? ` \xB7 previsto hoje ${renderMinutes(preview)}` : "";
      html += `<div class="a-row infos" title="Banco de horas total (inclui meses anteriores) \u2014 ${bankHint}"><span class="a-lbl">Banco total</span><span class="a-val ${state.bankBalance >= 0 ? "pos" : "neg"}">${renderMinutes(state.bankBalance)}<small class="a-cap">${bankHint}${previewHtml}</small></span></div>`;
    }
    html += buildBankGoalHtml(readBankPlanSnapshot(), view.mirrorUrl || buildMirrorUrl(), view.planMinutes, view.bankTodayExit);
    html += buildHistoryHtml(state.monthHistory);
    html += `<hr class="a-div"><div class="a-sec">Alarme</div>
        <div class="a-row infos ahg-items-center ahg-gap-8">
            <input type="checkbox" id="ahg-logger-alarm-toggle" ${state.alarmEnabled ? "checked" : ""}>
            <label for="ahg-logger-alarm-toggle" class="ahg-label-inline">Ativar alarmes</label>
        </div>`;
    html += `</div><div class="a-foot">Atualizado ${fmtHour((/* @__PURE__ */ new Date()).getHours() * 60 + (/* @__PURE__ */ new Date()).getMinutes())}</div>`;
    return html;
  }
  function readBankPlanSnapshot() {
    return gmGetJsonCrossOrigin(STORAGE_KEYS.BANK_PLAN_SNAPSHOT, null);
  }
  function isBankSnapshotFresh(snap, planMinutes) {
    if (!snap?.active || snap.dateKey !== formatDateKey()) return false;
    return snap.planMinutes === planMinutes;
  }
  function resolveBankTodayExit(snap, planMinutes, todayPlannedExit, punchesCount = 0) {
    if (!isBankSnapshotFresh(snap, planMinutes)) return null;
    if (todayPlannedExit === null || todayPlannedExit === void 0) return null;
    const plannedChanged = snap.todayPlannedExit !== void 0 && snap.todayPlannedExit !== null ? snap.todayPlannedExit !== todayPlannedExit : punchesCount >= 2;
    if (plannedChanged && snap.direction && snap.todayAdjustment !== null && snap.todayAdjustment !== void 0) {
      return computeTodayBankExit({
        todayPlannedExit,
        direction: snap.direction,
        adjustmentMinutes: snap.todayAdjustment,
        planMinutes
      });
    }
    return snap.todayExit ?? null;
  }
  function buildBankGoalHtml(snap, mirrorUrl, planMinutes, bankTodayExit) {
    if (!snap?.active) return "";
    const fresh = isBankSnapshotFresh(snap, planMinutes);
    let html = `<hr class="a-div"><div class="a-sec ahg-sec-action">Meta do banco</div>`;
    if (snap.completed) {
      return html + `<div class="a-row ok"><span class="a-lbl">${icon("circle-check")} Meta conclu\xEDda</span></div>`;
    }
    if (snap.noBalance) {
      return html + `<div class="a-row warn"><span class="a-lbl">Informe o saldo no espelho</span><span class="a-val"><a class="ahg-mirror-link" href="${escapeHtml(mirrorUrl)}" target="_blank" rel="noopener noreferrer">abrir</a></span></div>`;
    }
    const verbo = snap.direction === "early" ? "sair mais cedo" : "ficar a mais";
    html += `<div class="a-row infos"><span class="a-lbl">${icon("target")} Objetivo</span><span class="a-val ${(snap.targetBalance ?? 0) >= 0 ? "pos" : "neg"}">${renderMinutes(snap.targetBalance)}<small class="a-cap">${verbo} ${renderMinutes(snap.targetReduction)} \xB7 ${snap.days.length} dia${snap.days.length === 1 ? "" : "s"}</small></span></div>`;
    const effectiveTodayExit = bankTodayExit !== void 0 ? bankTodayExit : snap.todayExit;
    if (fresh && effectiveTodayExit !== null && effectiveTodayExit !== void 0) {
      html += `<div class="a-row warn"><span class="a-lbl">Hoje</span><span class="a-val warn">Saia at\xE9 ${renderClock(effectiveTodayExit)}<small class="a-cap">${snap.direction === "early" ? "\u2212" : "+"}${renderMinutes(snap.todayAdjustment || 0)} no dia</small></span></div>`;
    } else if (fresh && snap.todayAdjustment) {
      html += `<div class="a-row infos"><span class="a-lbl">Hoje</span><span class="a-val neu">${snap.direction === "early" ? "\u2212" : "+"}${renderMinutes(snap.todayAdjustment)} no dia</span></div>`;
    }
    if (!snap.feasible) {
      html += `<div class="a-row warn"><span class="a-lbl">${icon("triangle-alert")} Prazo curto</span><span class="a-val warn"><small>chega a ${renderMinutes(snap.achievableMinutes)} de ${renderMinutes(snap.targetReduction)}</small></span></div>`;
    }
    if (!fresh) {
      html += `<div class="a-row neu"><span class="a-lbl">Plano desatualizado</span><span class="a-val"><a class="ahg-mirror-link" href="${escapeHtml(mirrorUrl)}" target="_blank" rel="noopener noreferrer">atualizar no espelho</a></span></div>`;
    }
    return html;
  }
  function renderLoggerContainer(vm) {
    const { panel, fab } = ensureLoggerContainer();
    const rerender = () => renderLoggerContainer(vm);
    const alarmConfig = getAlarmConfig();
    const plan = getJourneyPlan();
    const punches = vm.combinedPunches || [];
    const assistant = buildAssistantPlan({
      batidas: punches,
      planMinutes: plan.minutes,
      saldoSemana: vm.weekBalance || 0,
      yesterdayLastPunch: vm.yesterdayLastPunch || null
    });
    const exitFinalStep = assistant.schedule?.find((s) => s.id === "exitFinal");
    const todayPlannedExit = exitFinalStep && exitFinalStep.status !== "done" ? exitFinalStep.time : null;
    const bankTodayExit = resolveBankTodayExit(readBankPlanSnapshot(), plan.minutes, todayPlannedExit, punches.length);
    const view = {
      assistantHtml: buildAssistantCardHtml(assistant, plan, { alarmConfig, bankExit: bankTodayExit }),
      // Fixado numa borda: os 4 horários do dia; a saída final segue a meta
      // de banco de horas publicada pelo Mirror (só vale a de hoje, e só se
      // ainda for do mesmo preset 8h/10h usado aqui).
      dockBarHtml: buildDockBarHtml(assistant, "", {
        full: !!getDockEdge(PERSIST_KEY2),
        edge: getDockEdge(PERSIST_KEY2),
        exitOverride: { time: bankTodayExit }
      }),
      dockMenuHtml: buildDockMenuHtml(getDockEdge(PERSIST_KEY2), getDockMini(PERSIST_KEY2)),
      planMinutes: plan.minutes,
      bankTodayExit,
      zen: !!ConfigStore.get().modoZen
    };
    const keepMinimized = panel.dataset.ahgRendered === "true" && !panel.classList.contains("active");
    panel.dataset.ahgRendered = "true";
    const detailsState = captureDetailsState(panel);
    panel.innerHTML = buildLoggerHtml(vm, view);
    restoreDetailsState(panel, detailsState);
    setFloatingPanelVisible(panel, fab, !keepMinimized);
    bindAssistantCard(panel, {
      onPresetSelect: (presetId) => {
        setJourneyPlan(presetId);
        rerender();
      }
    });
    panel.querySelectorAll(".ahg-hist-edit").forEach((btn) => {
      btn.addEventListener("click", () => {
        const day = findHistoryDay(vm, btn.dataset.dateKey);
        if (!day) return;
        openPunchEditor({
          dateKey: day.dateKey,
          dateLabel: day.label,
          mirrorPunches: day.mirrorPunches ?? day.basePunches ?? [],
          localPunches: day.manual ? day.punches : day.punches || [],
          targetEl: btn.closest(".ahg-hist-day"),
          // O live-refresh escuta este evento e re-renderiza com VM novo.
          onSave: () => bus.emit("punch-history:changed")
        });
      });
    });
    const clearPendingBtn = panel.querySelector("#ahg-logger-clear-pending");
    if (clearPendingBtn) {
      clearPendingBtn.addEventListener("click", () => {
        const previousHistory = getPunchHistory();
        const removed = clearDayLocalHistory(formatDateKey());
        if (!removed.length) return;
        const removedLabel = removed.map((e) => renderText(e.time)).join(", ");
        showLoggerToast(`Batida local descartada (${removedLabel}).`, {
          action: {
            label: "Desfazer",
            onClick: () => {
              setPunchHistory(previousHistory);
            }
          }
        });
      });
    }
    const dragHandle = getDockMini(PERSIST_KEY2) ? "#ahg-dock-bar" : ".a-tit";
    makePanelDraggable(panel, dragHandle, { persistKey: PERSIST_KEY2 });
    applySavedPanelPosition(panel, PERSIST_KEY2);
    applyPanelDock(panel, PERSIST_KEY2, { anchor: () => findLoggerContentAnchor(), hideOverlap: () => findPromoBanner() });
    bindDockMenu(panel, PERSIST_KEY2, rerender);
    bindDockBarExpand(panel);
    bindDockMinimizeButton(panel, fab, "#ahg-logger-min");
    const alarmToggle = panel.querySelector("#ahg-logger-alarm-toggle");
    if (alarmToggle) {
      alarmToggle.addEventListener("change", () => {
        const current = getAlarmConfig();
        setAlarmConfig({ ...current, enabled: alarmToggle.checked });
      });
    }
    const privacyBtn = panel.querySelector("#ahg-logger-privacy-toggle");
    if (privacyBtn) {
      privacyBtn.addEventListener("click", () => {
        togglePrivacyHidden();
        rerender();
      });
    }
    applyPrivacyState();
    bus.emit("panel:rendered", { page: "logger" });
  }

  // src/logger/modal-guard.js
  var LOGGER_MONITOR_INTERVAL_MS = 500;
  function getLatestTodayKnownPunchMinute(timeline) {
    const combined = timeline?.combinedPunches || [];
    if (combined.length === 0) return null;
    return toMin(combined[combined.length - 1]);
  }
  function isLatestPunchLocalOnly(timeline) {
    const combined = timeline?.combinedPunches || [];
    if (combined.length === 0 || timeline?.todayManual) return false;
    const lastPunch = combined[combined.length - 1];
    const localOnly = timeline?.localOnlyPunches || [];
    return localOnly.includes(lastPunch);
  }
  function getClockingInIntervalState(nextTime, lastMinute) {
    const nextMinute = toMin(nextTime);
    if (nextMinute === null) return null;
    if (lastMinute === null || lastMinute === void 0) {
      return { nextMinute, lastMinute: null, minMinute: null, diff: null, isBlocked: false, noReference: true };
    }
    const minMinute = lastMinute + CONFIG.INTERVALO_MINIMO;
    const diff = nextMinute - lastMinute;
    const isBlocked = diff < CONFIG.INTERVALO_MINIMO;
    return { nextMinute, lastMinute, minMinute, diff, isBlocked, noReference: false };
  }
  function findModalBannerSlot(modal, confirmBtn) {
    const title = modal?.querySelector?.('[id$="modal-title"], h1, h2, h3, .v-card__title');
    if (title?.parentElement) return { parent: title.parentElement, before: title };
    return { parent: confirmBtn.parentElement, before: confirmBtn };
  }
  function upsertClockingInModalHint(confirmBtn, state, options = {}) {
    if (!confirmBtn || !state) return;
    const modal = confirmBtn.closest('[role="dialog"]') || confirmBtn.closest(".v-dialog--active") || confirmBtn.closest('[role="presentation"]') || document.body;
    const slot = findModalBannerSlot(modal, confirmBtn);
    let hint = modal.querySelector(".ahg-modal-hint");
    if (!hint) {
      hint = document.createElement("div");
      hint.setAttribute("role", "status");
    }
    if (hint.parentElement !== slot.parent || hint.nextSibling !== slot.before) {
      slot.parent.insertBefore(hint, slot.before);
    }
    const canDiscardLocal = !!(state.isBlocked && options.isLastPunchLocalOnly && typeof options.onDiscardLocalPunch === "function");
    const lastPunchLabel = options.lastPunchTime ? renderText(options.lastPunchTime) : "";
    const stateKey = `${state.noReference}:${state.isBlocked}:${state.minMinute}:${state.diff}:${canDiscardLocal}:${lastPunchLabel}`;
    if (state.noReference) {
      if (hint.dataset.ahgStateKey !== stateKey) {
        hint.textContent = "\u26A0\uFE0F Sem refer\xEAncia de \xFAltima batida";
        hint.dataset.ahgStateKey = stateKey;
      }
      hint.className = "ahg-modal-hint ahg-modal-hint--banner ahg-modal-hint--info";
      confirmBtn.style.pointerEvents = "";
      confirmBtn.style.opacity = "";
      confirmBtn.removeAttribute("aria-disabled");
    } else if (state.isBlocked) {
      if (hint.dataset.ahgStateKey !== stateKey) {
        const waitUntil = `${String(Math.floor(state.minMinute / 60)).padStart(2, "0")}:${String(state.minMinute % 60).padStart(2, "0")}`;
        hint.textContent = `\u26D4 Intervalo m\xEDnimo de 30min n\xE3o atingido. Aguarde at\xE9 ${waitUntil}.`;
        if (canDiscardLocal) {
          const discardBtn = document.createElement("button");
          discardBtn.type = "button";
          discardBtn.className = "ahg-btn ahg-btn-sm ahg-btn-danger ahg-modal-discard-local";
          discardBtn.style.marginLeft = "8px";
          discardBtn.textContent = lastPunchLabel ? `Descartar ${lastPunchLabel} (local)` : "Descartar batida local";
          discardBtn.title = "A batida anterior foi salva apenas localmente e ainda n\xE3o consta no espelho. Clique para descart\xE1-la se a batida falhou.";
          discardBtn.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            options.onDiscardLocalPunch();
          });
          hint.appendChild(discardBtn);
        }
        hint.dataset.ahgStateKey = stateKey;
      }
      hint.className = "ahg-modal-hint ahg-modal-hint--banner ahg-modal-hint--error";
      confirmBtn.style.pointerEvents = "none";
      confirmBtn.style.opacity = "0.55";
      confirmBtn.setAttribute("aria-disabled", "true");
    } else {
      if (hint.dataset.ahgStateKey !== stateKey) {
        hint.textContent = `\u2705 Intervalo OK (${state.diff}min)`;
        hint.dataset.ahgStateKey = stateKey;
      }
      hint.className = "ahg-modal-hint ahg-modal-hint--banner ahg-modal-hint--ok";
      confirmBtn.style.pointerEvents = "";
      confirmBtn.style.opacity = "";
      confirmBtn.removeAttribute("aria-disabled");
    }
  }
  var PUNCH_MODAL_TEXT_RE = /punch-?in|batida|ponto|successfully\s+registered|registrad[oa]\s+com\s+sucesso/i;
  var CONFIRM_BTN_TEXT_RE = /confirmar|bater|registrar|clocking\s*in|confirm|punch/i;
  var CANCEL_BTN_TEXT_RE = /^\s*cancel(?:ar)?\s*$/i;
  var OK_CONFIRM_BTN_TEXT_RE = /^\s*(?:ok|okay|confirmar|confirm|fechar|close|entendi|concluir)\s*$/i;
  var PUNCH_SUCCESS_TEXT_RE = /successfully\s+registered|registrad[oa]\s+com\s+sucesso|batida\s+registrada|ponto\s+registrado|realizada\s+com\s+sucesso/i;
  function findPunchModal(root = document) {
    const direct = root.querySelector('[role="dialog"], .v-dialog--active');
    if (direct) return direct;
    for (const el2 of root.querySelectorAll('[role="presentation"]')) {
      const text = el2.textContent || "";
      if (PUNCH_MODAL_TEXT_RE.test(text) && el2.querySelector("button")) return el2;
    }
    return null;
  }
  function findConfirmButton(modal = null) {
    const scope = modal || document;
    const candidates = modal ? scope.querySelectorAll("button") : scope.querySelectorAll('[role="dialog"] button, .v-dialog--active button, [role="presentation"] button');
    for (const btn of candidates) {
      const text = (btn.textContent || "").trim();
      if (CANCEL_BTN_TEXT_RE.test(text)) continue;
      if (CONFIRM_BTN_TEXT_RE.test(text)) return btn;
    }
    const selectors = [
      '[role="dialog"] button.v-btn--primary',
      '[role="dialog"] button.primary',
      ".v-dialog--active button"
    ];
    for (const s of selectors) {
      const btn = document.querySelector(s);
      if (btn && !CANCEL_BTN_TEXT_RE.test(btn.textContent || "")) return btn;
    }
    return null;
  }
  var HOST_ERROR_TEXT_RE = /colaborador\s+n[aã]o\s+cadastrado|n[aã]o\s+cadastrado\s+no\s+dispositivo|dispositivo\s+n[aã]o\s+(?:cadastrado|autorizado|habilitado)|employee\s+not\s+registered|not\s+registered\s+(?:on|in)\s+(?:this\s+)?device|erro\s+ao\s+registrar|falha\s+ao\s+registrar|n[aã]o\s+foi\s+poss[ií]vel|error\s+registering|failed\s+to\s+register|unable\s+to\s+register|sess[aã]o\s+expirada|session\s+expired|unauthorized|tente\s+novamente/i;
  function hasHostPunchError(modal = null, root = document) {
    const candidates = root.querySelectorAll(
      '[role="alert"], [role="dialog"], [role="presentation"], .v-dialog--active, .MuiDialog-root, .MuiAlert-standardError, .MuiSnackbarContent-root, .v-snack--active'
    );
    for (const el2 of candidates) {
      if (el2.classList.contains("ahg-modal-hint") || el2.closest(".ahg-panel, .ahg-toast-region")) continue;
      const clone = el2.cloneNode(true);
      clone.querySelectorAll?.(".ahg-modal-hint, .ahg-panel, .ahg-toast-region").forEach((n) => n.remove());
      const text = (clone.textContent || "").trim();
      if (HOST_ERROR_TEXT_RE.test(text) || el2.classList.contains("MuiAlert-standardError")) {
        return true;
      }
    }
    if (modal) {
      const clone = modal.cloneNode(true);
      clone.querySelectorAll(".ahg-modal-hint").forEach((h) => h.remove());
      if (HOST_ERROR_TEXT_RE.test(clone.textContent || "")) return true;
    }
    return false;
  }
  function isPunchSuccessModal(modal = null, root = document) {
    if (hasHostPunchError(modal, root)) return false;
    if (modal) {
      const clone = modal.cloneNode(true);
      clone.querySelectorAll?.(".ahg-modal-hint").forEach((h) => h.remove());
      if (PUNCH_SUCCESS_TEXT_RE.test(clone.textContent || "")) return true;
    }
    const candidates = root.querySelectorAll('[role="dialog"], [role="presentation"], .v-dialog--active, .MuiDialog-root, [role="alert"], .MuiSnackbarContent-root');
    for (const el2 of candidates) {
      if (el2.classList.contains("ahg-modal-hint") || el2.closest(".ahg-panel, .ahg-toast-region")) continue;
      const clone = el2.cloneNode(true);
      clone.querySelectorAll?.(".ahg-modal-hint, .ahg-panel, .ahg-toast-region").forEach((n) => n.remove());
      if (PUNCH_SUCCESS_TEXT_RE.test(clone.textContent || "")) return true;
    }
    return false;
  }
  function parsePunchTimeFromText(text) {
    if (!text) return null;
    let m = text.match(/(\d{1,2}):(\d{2})/);
    if (!m) m = text.match(/(\d{1,2})\s*h\s*(\d{1,2})\s*m?/i);
    if (!m) return null;
    const hh = Number(m[1]);
    const mm = Number(m[2]);
    if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh > 23 || mm > 59) return null;
    return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  }
  function findModalTime(modal = null) {
    const scope = modal || document;
    const selectors = [".v-time-picker-clock__item--active", 'input[type="time"]'];
    for (const s of selectors) {
      const el2 = scope.querySelector(s);
      if (el2) {
        const raw = (el2.value || el2.textContent || "").trim();
        const parsed = parsePunchTimeFromText(raw);
        if (parsed) return parsed;
      }
    }
    const container = modal || document.querySelector('[role="dialog"], .v-dialog--active');
    return parsePunchTimeFromText(container ? container.textContent : null);
  }
  function removeHint() {
    document.querySelectorAll(".ahg-modal-hint").forEach((el2) => el2.remove());
  }
  function monitorModal(timelineGetter, intervalMs = LOGGER_MONITOR_INTERVAL_MS) {
    let pendingAttemptTime = null;
    let pendingAttemptEvent = null;
    function commitPendingAttempt() {
      if (!pendingAttemptTime) return false;
      const timeToSave = pendingAttemptTime;
      pendingAttemptTime = null;
      pendingAttemptEvent = null;
      return savePunch(timeToSave);
    }
    function clearPendingAttempt(reasonToast = null) {
      if (!pendingAttemptTime) return;
      pendingAttemptTime = null;
      pendingAttemptEvent = null;
      if (reasonToast) showLoggerToast(reasonToast);
    }
    function hookModalContainer(modal) {
      if (!modal || modal.dataset.ahgModalClickHooked) return;
      modal.dataset.ahgModalClickHooked = "true";
      modal.addEventListener("click", (e) => {
        if (!pendingAttemptTime || e === pendingAttemptEvent) return;
        const btn = e.target?.closest?.("button");
        if (!btn || btn.closest(".ahg-modal-hint, .ahg-panel, .ahg-toast-region")) return;
        const btnText = (btn.textContent || "").trim();
        if (CANCEL_BTN_TEXT_RE.test(btnText)) {
          clearPendingAttempt();
          return;
        }
        if (hasHostPunchError(modal)) {
          clearPendingAttempt("Batida n\xE3o registrada no Ahgora \u2014 ignorada pelo painel.");
          return;
        }
        if (isPunchSuccessModal(modal) || OK_CONFIRM_BTN_TEXT_RE.test(btnText) && !findModalTime(modal)) {
          commitPendingAttempt();
        }
      }, true);
    }
    function refreshModalState(modal, confirmBtn) {
      const nextTime = findModalTime(modal);
      if (!nextTime) return;
      const timeline = timelineGetter();
      const lastMinute = getLatestTodayKnownPunchMinute(timeline);
      const state = getClockingInIntervalState(nextTime, lastMinute);
      const localOnly = isLatestPunchLocalOnly(timeline);
      const combined = timeline?.combinedPunches || [];
      const lastPunchTime = combined[combined.length - 1] || null;
      upsertClockingInModalHint(confirmBtn, state, {
        isLastPunchLocalOnly: localOnly,
        lastPunchTime,
        onDiscardLocalPunch: () => {
          if (!lastPunchTime) return;
          const bounds = getTodayBounds();
          const res = removeTodayLocalPunch(lastPunchTime, bounds.startMs, bounds.endMs);
          if (res.ok) {
            if (pendingAttemptTime === lastPunchTime) pendingAttemptTime = null;
            showLoggerToast(`Batida local ${renderText(lastPunchTime)} descartada.`);
            refreshModalState(modal, confirmBtn);
          }
        }
      });
    }
    return setInterval(() => {
      const modal = findPunchModal();
      if (pendingAttemptTime) {
        if (hasHostPunchError(modal)) {
          clearPendingAttempt("Batida n\xE3o registrada no Ahgora \u2014 ignorada pelo painel.");
          removeHint();
          return;
        }
        if (isPunchSuccessModal(modal)) {
          commitPendingAttempt();
          removeHint();
          return;
        }
      }
      if (!modal) {
        removeHint();
        return;
      }
      hookModalContainer(modal);
      const confirmBtn = findConfirmButton(modal);
      if (!confirmBtn) return;
      const nextTime = findModalTime(modal);
      if (!nextTime) {
        removeHint();
        return;
      }
      refreshModalState(modal, confirmBtn);
      if (!confirmBtn.dataset.ahgHooked) {
        confirmBtn.dataset.ahgHooked = "true";
        confirmBtn.addEventListener("click", (e) => {
          const btnText = (confirmBtn.textContent || "").trim();
          if (pendingAttemptTime && !findModalTime(findPunchModal())) {
            if (!hasHostPunchError(findPunchModal()) && (isPunchSuccessModal(findPunchModal()) || OK_CONFIRM_BTN_TEXT_RE.test(btnText))) {
              commitPendingAttempt();
            }
            return;
          }
          const liveModal = findPunchModal();
          hookModalContainer(liveModal);
          const liveTime = findModalTime(liveModal);
          if (!liveTime) return;
          const currentState = getClockingInIntervalState(liveTime, getLatestTodayKnownPunchMinute(timelineGetter()));
          if (currentState && currentState.isBlocked) {
            e.preventDefault();
            e.stopImmediatePropagation();
            window.alert("Intervalo m\xEDnimo de 30min n\xE3o atingido.");
            showLoggerToast("Intervalo m\xEDnimo de 30min n\xE3o atingido.");
          } else {
            pendingAttemptTime = liveTime;
            pendingAttemptEvent = e;
          }
        }, true);
      }
    }, intervalMs);
  }

  // src/main.js
  var AHG_PANEL_VERSION = CONFIG.VERSAO;
  function preventDuplicate() {
    if (window.__ahgPanelV3 && window.__ahgPanelV3 >= AHG_PANEL_VERSION) {
      console.log("[AHGORA PANEL] Instancia mais recente ja ativa. Abortando duplicata.");
      return false;
    }
    window.__ahgPanelV3 = AHG_PANEL_VERSION;
    return true;
  }
  function detectPage() {
    const href = window.location.href;
    if (href.includes("novabatidaonline")) return "logger";
    if (href.includes("mirror") || href.includes("v-calendar-weekly")) return "mirror";
    return "unknown";
  }
  function persistMirrorSnapshot(resumo) {
    gmSetJsonCrossOrigin(STORAGE_KEYS.MIRROR_TODAY, resumo.hoje.batidas || []);
    gmSetJsonCrossOrigin(STORAGE_KEYS.MIRROR_TODAY_REF, resumo.hoje.dateKey);
    gmSetJsonCrossOrigin(STORAGE_KEYS.WEEK_BALANCE_CACHE, resumo.saldoSemana);
    gmSetJsonCrossOrigin(STORAGE_KEYS.SHARED_TRUTH, buildSharedTruth(resumo));
    if (resumo.yesterdayLastPunch) {
      const ontem = new Date(resumo.hoje.data);
      ontem.setDate(ontem.getDate() - 1);
      gmSetJsonCrossOrigin(STORAGE_KEYS.PREV_DAY_LAST_PUNCH, {
        dateKey: formatDateKey(ontem),
        lastPunch: resumo.yesterdayLastPunch
      });
    }
  }
  function applyLocalOverrides(dias, overridesByDay) {
    dias.forEach((dia) => {
      const overrides = overridesByDay[dia.dateKey];
      if (!overrides || !overrides.length) return;
      if (dia.isFuture) return;
      dia.batidas = [...overrides];
      const agora = dia.isToday ? nowMin() : 1440;
      const balance = computeDayBalance(dia.batidas, dia.isBusinessDay, agora, dayBalanceOptions(dia));
      dia.trabalhado = balance.trabalhado;
      dia.saldo = balance.saldo;
      dia.violations = getDayRuleViolations(dia);
    });
  }
  function applyLocalDayTypes(dias, dayTypesByDay) {
    dias.forEach((dia) => {
      const type = dayTypesByDay[dia.dateKey];
      if (!type || type === "normal") return;
      dia.isAbono = type === "abono";
      dia.isFalta = type === "falta";
      if (dia.isAbono) {
        dia.isRestDay = true;
        dia.isBusinessDay = !dia.isRestDay || dia.batidas.length > 0;
      }
      const agora = dia.isToday ? nowMin() : 1440;
      const balance = computeDayBalance(dia.batidas, dia.isBusinessDay, agora, dayBalanceOptions(dia));
      dia.trabalhado = balance.trabalhado;
      dia.saldo = balance.saldo;
      dia.violations = getDayRuleViolations(dia);
    });
  }
  function handleOpenPunchEditor(dia, hoje = /* @__PURE__ */ new Date()) {
    const overridesByDay = getLocalDayPunches();
    openPunchEditor({
      dateKey: dia.dateKey,
      dateLabel: dia.dateKey,
      mirrorPunches: dia.batidas,
      localPunches: overridesByDay[dia.dateKey] || [],
      targetEl: dia.dayEl,
      onSave: () => {
        tryRenderMirror(hoje);
      }
    });
  }
  function tryRenderMirror(hoje = /* @__PURE__ */ new Date()) {
    const dias = extrairDados(hoje);
    if (!dias.length) return null;
    persistMirrorDays(dias, hoje);
    const overridesByDay = getLocalDayPunches();
    applyLocalOverrides(dias, overridesByDay);
    applyLocalDayTypes(dias, getLocalDayTypes());
    const sharedTruthPrev = gmGetJsonCrossOrigin(STORAGE_KEYS.SHARED_TRUTH, null);
    const { yesterdayLastPunch: yesterdayLastPunchFallback } = getYesterdayContext(sharedTruthPrev, hoje);
    const resumo = buildMirrorSummary(dias, hoje, { yesterdayLastPunchFallback });
    if (!resumo) return null;
    persistMirrorSnapshot(resumo);
    decorateCalendarDays(dias, overridesByDay, (dia) => handleOpenPunchEditor(dia, hoje));
    renderMirrorPanel(resumo);
    bus.emit("mirror:updated", resumo);
    return resumo;
  }
  function waitForMirrorCalendar(callback, options = {}) {
    const { timeoutMs = 15e3, intervalMs = 250 } = options;
    const hoje = /* @__PURE__ */ new Date();
    if (tryRenderMirror(hoje)) {
      callback(true);
      return () => {
      };
    }
    let timer = null;
    let observer = null;
    let resolved = false;
    function attempt() {
      if (resolved) return;
      if (tryRenderMirror(/* @__PURE__ */ new Date())) {
        resolved = true;
        cleanup();
        callback(true);
      }
    }
    function cleanup() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      if (observer) {
        observer.disconnect();
        observer = null;
      }
    }
    const calendarEl = document.querySelector(".v-calendar-weekly");
    const target = calendarEl || document.body;
    if (window.MutationObserver) {
      observer = new MutationObserver(() => attempt());
      observer.observe(target, { childList: true, subtree: true });
    }
    timer = setInterval(attempt, intervalMs);
    setTimeout(() => {
      if (!resolved) {
        resolved = true;
        cleanup();
        const lastDias = extrairDados(/* @__PURE__ */ new Date());
        if (lastDias.length) {
          tryRenderMirror(/* @__PURE__ */ new Date());
        }
        callback(false);
      }
    }, timeoutMs);
    return cleanup;
  }
  function startMirror() {
    injectCSS();
    applyTheme(ConfigStore.get().tema);
    waitForMirrorCalendar((ready) => {
      bus.emit("app:ready", { page: "mirror", version: AHG_PANEL_VERSION });
      console.log("[AHGORA PANEL] Mirror module ready.", ready);
    });
    window.addEventListener("hashchange", () => {
      if (window.location.hash.includes("/dashboard/")) {
        waitForMirrorCalendar(() => {
        }, { timeoutMs: 15e3 });
      }
    });
    bus.on("privacy:changed", () => tryRenderMirror());
    bus.on("config:holiday-multiplier", () => tryRenderMirror());
    setInterval(() => {
      if (ConfigStore.get().autoReloadAtivo) {
        console.log("[AHGORA PANEL] auto-reload periodico (configuravel) executando.");
        window.location.reload();
      }
    }, CONFIG.AUTO_REFRESH_MINUTES * CONFIG.MS_PER_MINUTE);
  }
  function renderLogger(vm) {
    renderLoggerContainer(vm);
  }
  function startLogger() {
    injectCSS();
    applyTheme(ConfigStore.get().tema);
    setToastAnchor(() => findPunchCta());
    const vm = getLoggerVm();
    renderLogger(vm);
    const autoLink = buildAutoGcalMaxMinusLink(vm.guidance, vm.alarmConfig);
    maybeAutoOpenQuickCalendar(vm, autoLink);
    monitorModal(() => getLoggerVm());
    startLoggerLiveRefresh(() => renderLogger(getLoggerVm()));
    setInterval(() => {
      evaluateLoggerAlarms(getLoggerGuidance(), getAlarmConfig());
    }, LOGGER_ALARM_CHECK_MS);
    bus.emit("logger:ready", vm);
    bus.emit("app:ready", { page: "logger", version: AHG_PANEL_VERSION });
    console.log("[AHGORA PANEL] Logger module ready.", vm);
  }
  function main() {
    if (!preventDuplicate()) return;
    const page = detectPage();
    if (page === "mirror") startMirror();
    else if (page === "logger") startLogger();
    else console.log("[AHGORA PANEL] Pagina nao reconhecida.");
  }
  window.ahgDiagnostico = function ahgDiagnostico() {
    return {
      versao: AHG_PANEL_VERSION,
      pagina: detectPage(),
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    };
  };
  if (document.readyState !== "loading") {
    main();
  } else {
    document.addEventListener("DOMContentLoaded", main);
  }
})();
