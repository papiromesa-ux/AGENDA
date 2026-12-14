/* ==========================================================================
   CodeAgenda v2.1 — bloques y terminal de descargas.
   Aquí no se mete HTML de nadie: todo va con textContent y así dormimos tranquilos.
   ========================================================================== */
'use strict';

(function () {
  /* ============================== CONSTANTES ============================== */

  const STORE_KEY = 'codeagenda.v2';
  const LEGACY_KEY = 'codeagenda_blocks';
  const SETTINGS_KEY = 'codeagenda.settings.v2';
  const SHARED_CACHE = 'codeagenda-shared';
  const SHARED_KEY = '__shared__';

  const MAX_CODE = 400000;          // ~400 KB por bloque
  const MAX_BLOCKS = 2000;
  const APP_VERSION = '2.1.0';
  // Pages es lo normal; raw es el paracaídas si Pages tarda o falla.
  const UPDATE_INFO_URLS = [
    'https://papiromesa-ux.github.io/AGENDA/version.json',
    'https://raw.githubusercontent.com/papiromesa-ux/AGENDA/main/version.json'
  ];
  const UPDATE_CACHE_KEY = 'codeagenda.update.cache.v1';
  const UPDATE_SKIP_KEY = 'codeagenda.update.skip.v1';
  const UPDATE_CHECK_MS = 6 * 60 * 60 * 1000;

  const PAGE = 24;
  const HIGHLIGHT_LIMIT = 25000;
  const PREVIEW_CHARS = 4000;
  const PREVIEW_LINES = 70;
  const PBKDF2_ITERATIONS = 250000;

  const THEMES = ['noche', 'dia'];
  const THEME_ALIASES = { phosphor: 'noche', amber: 'noche', ice: 'dia', dark: 'noche', light: 'dia', smoke: 'noche' };
  const SMOKES = ['full', 'low', 'off'];

  const FILE_DB = 'codeagenda.files.v1';
  const FILE_STORE = 'files';
  const FILE_LIMIT = 120 * 1024 * 1024;   // 120 MB por archivo, para no ahogar el teléfono
  const TEXT_PREVIEW = 14000;

  const EXT_LANG = {
    js: 'js', mjs: 'js', cjs: 'js', jsx: 'js', ts: 'ts', tsx: 'ts',
    json: 'json', jsonc: 'json',
    html: 'html', htm: 'html', xml: 'html', svg: 'html', vue: 'html',
    css: 'css', scss: 'css', sass: 'css', less: 'css',
    py: 'py', pyw: 'py',
    sh: 'sh', bash: 'sh', zsh: 'sh', fish: 'sh', env: 'sh', conf: 'sh',
    rs: 'rs', go: 'go', c: 'c', h: 'c', cpp: 'c', cc: 'c', hpp: 'c',
    java: 'java', kt: 'java', cs: 'java', php: 'php', swift: 'swift',
    sql: 'sql', rb: 'rb', md: 'md', markdown: 'md', txt: 'txt'
  };

  const LANG_LABEL = {
    js: 'js', ts: 'ts', json: 'json', html: 'html', css: 'css',
    py: 'py', sh: 'sh', rs: 'rs', go: 'go', c: 'c', java: 'java',
    php: 'php', swift: 'swift', sql: 'sql', rb: 'rb', md: 'md', txt: 'txt'
  };

  const MIME = {
    '.js': 'text/javascript;charset=utf-8',
    '.mjs': 'text/javascript;charset=utf-8',
    '.json': 'application/json;charset=utf-8',
    '.html': 'text/html;charset=utf-8',
    '.htm': 'text/html;charset=utf-8',
    '.css': 'text/css;charset=utf-8',
    '.svg': 'image/svg+xml;charset=utf-8',
    '.md': 'text/markdown;charset=utf-8',
    '.py': 'text/x-python;charset=utf-8',
    '.sh': 'text/x-shellscript;charset=utf-8',
    '.sql': 'application/sql;charset=utf-8'
  };

  /* ================================ UTILES ================================ */

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function uid() {
    try {
      if (window.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    } catch (_) { /* noop */ }
    return 'b-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function now() { return Date.now(); }

  function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }

  function debounce(fn, ms) {
    let t;
    return function () {
      const args = arguments;
      clearTimeout(t);
      t = setTimeout(() => fn.apply(null, args), ms);
    };
  }

  function fmtBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
    return (n / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function fmtAgo(ts) {
    const t = Number(ts);
    if (!isFinite(t) || t <= 0) return '';
    const diff = Date.now() - t;
    if (diff < 45000) return 'ahora';
    const m = Math.floor(diff / 60000);
    if (m < 60) return 'hace ' + m + ' min';
    const h = Math.floor(m / 60);
    if (h < 24) return 'hace ' + h + ' h';
    const d = Math.floor(h / 24);
    if (d < 7) return 'hace ' + d + ' d';
    const date = new Date(t);
    const dd = String(date.getDate()).padStart(2, '0');
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    return dd + '/' + mm + '/' + String(date.getFullYear()).slice(2);
  }

  function stampForFile() {
    const d = new Date();
    const p = (v) => String(v).padStart(2, '0');
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  }

  function isTyping(target) {
    if (!target) return false;
    const tag = (target.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
  }

  function normalizeExt(value) {
    let v = String(value == null ? '' : value).trim().toLowerCase();
    v = v.replace(/^\.+/, '');
    if (!v) return '.txt';
    if (!/^[a-z0-9]{1,10}$/.test(v)) return '.txt';
    return '.' + v;
  }

  function langOf(block) {
    if (!block) return 'txt';
    const ext = normalizeExt(block.ext).slice(1);
    return EXT_LANG[ext] || 'txt';
  }

  function safeBase(title) {
    let s = String(title == null ? '' : title);
    try { s = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, ''); } catch (_) { /* noop */ }
    s = s
      .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^[._-]+/, '')
      .replace(/[._-]+$/, '')
      .slice(0, 80);
    return s || 'bloque';
  }

  function fileNameFor(block) {
    const ext = normalizeExt(block.ext);
    let base = safeBase(block.title);
    if (base.toLowerCase().slice(-ext.length) === ext.toLowerCase()) {
      base = base.slice(0, -ext.length).replace(/[._-]+$/, '') || 'bloque';
    }
    return base + ext;
  }

  // Limpia controles/bidi y colapsa espacios (títulos y tags, nunca el código).
  function cleanText(value, max) {
    let s = String(value == null ? '' : value)
      .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (max) s = s.slice(0, max);
    return s;
  }

  function countLines(code) {
    if (!code) return 0;
    let n = 1;
    for (let i = 0; i < code.length; i++) if (code.charCodeAt(i) === 10) n++;
    return n;
  }

  const linesCache = new WeakMap();
  function blockLines(block) {
    if (!block) return 0;
    const cached = linesCache.get(block);
    // El código puede cambiar al editar: validamos antes de reusar el conteo.
    if (cached && cached.code === block.code) return cached.lines;
    const lines = countLines(block.code);
    linesCache.set(block, { code: block.code, lines: lines });
    return lines;
  }

  /* ================================ ESTADO ================================ */

  const state = {
    blocks: [],
    query: '',
    lang: 'all',
    sort: 'recent',
    limit: PAGE,
    editingId: null,
    viewerId: null,
    visible: [],
    chipSig: '',
    storeBytes: 0,
    loadWarning: '',
    persistError: false,
    cmdHistory: [],
    cmdIndex: -1,
    busy: false
  };

  let settings = { theme: 'noche', smoke: 'full', haptics: true, lock: false, mini: false };

  /* ============================== NATIVO ================================ */

  // Todo esto es opcional: en la web `isNative()` es false y la app sigue igual.
  function isNative() {
    try {
      return !!(window.Capacitor &&
        typeof window.Capacitor.isNativePlatform === 'function' &&
        window.Capacitor.isNativePlatform());
    } catch (_) {
      return false;
    }
  }

  function nativePlugin(name) {
    try {
      const plugins = window.Capacitor && window.Capacitor.Plugins;
      return plugins && plugins[name] ? plugins[name] : null;
    } catch (_) {
      return null;
    }
  }

  async function nativeCall(name, method, options) {
    const plugin = nativePlugin(name);
    if (!plugin || typeof plugin[method] !== 'function') {
      throw new Error('nativo no disponible: ' + name + '.' + method);
    }
    return plugin[method](options || {});
  }

  function nativeListener(plugin, event, handler) {
    if (!plugin || typeof plugin.addListener !== 'function') return null;
    try {
      const result = plugin.addListener(event, handler);
      if (result && typeof result.catch === 'function') result.catch(() => {});
      return result;
    } catch (_) {
      return null;
    }
  }

  function haptic(kind) {
    if (!isNative() || settings.haptics === false) return;
    try {
      const H = nativePlugin('Haptics');
      if (!H) return;
      if (kind === 'err') Promise.resolve(H.notification({ type: 'ERROR' })).catch(() => {});
      else if (kind === 'ok') Promise.resolve(H.notification({ type: 'SUCCESS' })).catch(() => {});
      else Promise.resolve(H.impact({ style: 'LIGHT' })).catch(() => {});
    } catch (_) { /* noop */ }
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      try {
        const fr = new FileReader();
        fr.onload = () => {
          const value = String(fr.result || '');
          const comma = value.indexOf(',');
          resolve(comma === -1 ? '' : value.slice(comma + 1));
        };
        fr.onerror = () => reject(fr.error || new Error('no se pudo leer el archivo'));
        fr.readAsDataURL(blob);
      } catch (err) {
        reject(err);
      }
    });
  }

  function syncNativeChrome() {
    if (!isNative()) return;

    // Capacitor 8: SystemBars es el plugin recomendado para Android 16+.
    const Bars = nativePlugin('SystemBars');
    if (Bars && typeof Bars.setStyle === 'function') {
      const barStyle = settings.theme === 'dia' ? 'LIGHT' : 'DARK';
      try {
        Promise.resolve(Bars.setStyle({ bar: 'StatusBar', style: barStyle })).catch(() => {});
        Promise.resolve(Bars.setStyle({ bar: 'NavigationBar', style: barStyle })).catch(() => {});
      } catch (_) { /* noop */ }
    }

    // Compatibilidad con el plugin StatusBar en Android < 16.
    const backgrounds = { noche: '#0a0a0a', dia: '#f4f4f4' };
    const bg = backgrounds[settings.theme] || '#0a0a0a';
    const SB = nativePlugin('StatusBar');
    if (!SB) return;
    try {
      if (typeof SB.setBackgroundColor === 'function') Promise.resolve(SB.setBackgroundColor({ color: bg })).catch(() => {});
      if (typeof SB.setStyle === 'function') Promise.resolve(SB.setStyle({ style: settings.theme === 'dia' ? 'LIGHT' : 'DARK' })).catch(() => {});
    } catch (_) { /* noop */ }
  }

  /* ============================ LOCALSTORAGE ============================= */

  function lsGet(key) {
    try { return window.localStorage.getItem(key); } catch (_) { return null; }
  }
  function lsSet(key, value) {
    try { window.localStorage.setItem(key, value); return true; } catch (_) { return false; }
  }
  function lsRemove(key) {
    try { window.localStorage.removeItem(key); } catch (_) { /* noop */ }
  }

  function parseTags(raw) {
    let list = [];
    if (Array.isArray(raw)) list = raw;
    else list = String(raw == null ? '' : raw).split(/[,;]/);
    const out = [];
    list.forEach((t) => {
      const tag = cleanText(String(t == null ? '' : t).replace(/^#+/, ''), 24).toLowerCase();
      if (tag && out.indexOf(tag) === -1 && out.length < 8) out.push(tag);
    });
    return out;
  }

  function normalizeBlock(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const code = String(raw.code == null ? '' : raw.code).slice(0, MAX_CODE);
    const title = cleanText(raw.title == null ? (raw.name == null ? '' : raw.name) : raw.title, 120) || 'sin_titulo';
    const ext = normalizeExt(raw.ext == null ? raw.extension : raw.ext);
    const tags = parseTags(raw.tags);
    const created = Number(raw.createdAt);
    const updated = Number(raw.updatedAt);
    const t = now();
    const id = (typeof raw.id === 'string' && /^[A-Za-z0-9_-]{4,80}$/.test(raw.id)) ? raw.id : uid();
    return {
      id: id,
      title: title,
      ext: ext,
      tags: tags,
      code: code,
      pinned: raw.pinned === true,
      createdAt: isFinite(created) && created > 0 ? created : t,
      updatedAt: isFinite(updated) && updated > 0 ? updated : t
    };
  }

  function dedupeIds(list) {
    const seen = new Set();
    list.forEach((b) => {
      if (seen.has(b.id)) b.id = uid();
      seen.add(b.id);
    });
    return list;
  }

  function loadBlocks() {
    const raw = lsGet(STORE_KEY);
    if (raw != null) {
      try {
        const parsed = JSON.parse(raw);
        const arr = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.blocks) ? parsed.blocks : []);
        const list = arr.map(normalizeBlock).filter(Boolean).slice(0, MAX_BLOCKS);
        return dedupeIds(list);
      } catch (_) {
        state.loadWarning = 'El almacenamiento local está dañado. Se conservó una copia cruda; exportá lo que puedas antes de borrar.';
        try { lsSet('codeagenda.corrupt.' + Date.now(), raw.slice(0, 400000)); } catch (__) { /* noop */ }
      }
    }

    // Migración desde la versión vieja (clave codeagenda_blocks).
    const legacy = lsGet(LEGACY_KEY);
    if (legacy != null) {
      try {
        const arr = JSON.parse(legacy);
        if (Array.isArray(arr)) {
          const base = now();
          const migrated = arr.map((item, i) => normalizeBlock({
            title: item && item.title,
            extension: item && item.extension,
            code: item && item.code,
            createdAt: base - (arr.length - i) * 1000,
            updatedAt: base - (arr.length - i) * 1000
          })).filter(Boolean);
          if (migrated.length) {
            migrated.forEach((b) => { b.tags = []; });
            return dedupeIds(migrated.slice(0, MAX_BLOCKS));
          }
        }
      } catch (_) {
        state.loadWarning = 'No se pudo migrar la agenda anterior.';
      }
    }
    return [];
  }

  function themeName(raw) {
    // Acepta “día” con tilde y los nombres viejos; si no, devuelve vacío.
    const name = String(raw == null ? '' : raw).toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    if (THEMES.indexOf(name) !== -1) return name;
    return THEME_ALIASES[name] || '';
  }

  function loadSettings() {
    const fallback = { theme: 'noche', smoke: 'full', haptics: true, lock: false, mini: false };
    const raw = lsGet(SETTINGS_KEY);
    if (!raw) return fallback;
    try {
      const s = JSON.parse(raw);
      return {
        theme: themeName(s.theme) || 'noche',
        smoke: SMOKES.indexOf(s.smoke) !== -1 ? s.smoke : 'full',
        haptics: s.haptics !== false,
        lock: s.lock === true,
        mini: s.mini === true
      };
    } catch (_) {
      return fallback;
    }
  }

  function persist(silent) {
    state.blocks = state.blocks.slice(0, MAX_BLOCKS);
    const json = JSON.stringify(state.blocks);
    state.storeBytes = json.length;
    if (!lsSet(STORE_KEY, json)) {
      state.persistError = true;
      if (!silent) toast('No se pudo guardar: almacenamiento lleno. Exportá un backup y borrá algo.', 'err', 9000);
      return false;
    }
    state.persistError = false;
    return true;
  }

  function persistSettings() {
    lsSet(SETTINGS_KEY, JSON.stringify(settings));
  }

  /* ============================ ARCHIVOS BAJADOS ========================= */
  // Los archivos van a IndexedDB, no a localStorage: así una descarga grande no
  // te revienta la agenda ni borra los bloques cuando se llena la cuota.

  let fileDbPromise = null;
  let fileFallback = [];

  function fileDb() {
    if (fileDbPromise) return fileDbPromise;
    fileDbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) { reject(new Error('este navegador no tiene IndexedDB')); return; }
      const req = window.indexedDB.open(FILE_DB, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(FILE_STORE)) {
          const store = db.createObjectStore(FILE_STORE, { keyPath: 'id' });
          store.createIndex('at', 'at');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('no se pudo abrir la bodega de archivos'));
    });
    return fileDbPromise;
  }

  function dbRequest(mode, run) {
    return fileDb().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(FILE_STORE, mode);
      const store = tx.objectStore(FILE_STORE);
      let req;
      try { req = run(store); } catch (err) { reject(err); return; }
      tx.oncomplete = () => resolve(req && 'result' in req ? req.result : undefined);
      tx.onerror = () => reject(tx.error || new Error('falló la bodega de archivos'));
      tx.onabort = () => reject(tx.error || new Error('se canceló la bodega de archivos'));
    }));
  }

  async function filePut(record) {
    try {
      await dbRequest('readwrite', (store) => store.put(record));
    } catch (_) {
      // Si IndexedDB no está disponible, al menos funciona mientras la app siga abierta.
      fileFallback = fileFallback.filter((f) => f.id !== record.id);
      fileFallback.unshift(record);
    }
  }

  async function fileAll() {
    try {
      const list = await dbRequest('readonly', (store) => store.getAll());
      return (list || []).sort((a, b) => (b.at || 0) - (a.at || 0));
    } catch (_) {
      return fileFallback.slice().sort((a, b) => (b.at || 0) - (a.at || 0));
    }
  }

  async function fileGet(id) {
    try {
      return await dbRequest('readonly', (store) => store.get(id));
    } catch (_) {
      return fileFallback.find((f) => f.id === id) || null;
    }
  }

  async function fileDelete(id) {
    try {
      await dbRequest('readwrite', (store) => store.delete(id));
    } catch (_) {
      fileFallback = fileFallback.filter((f) => f.id !== id);
    }
  }

  async function fileClear() {
    try {
      await dbRequest('readwrite', (store) => store.clear());
    } catch (_) {
      /* la bodega ya estaba vacía o no existe */
    }
    fileFallback = [];
  }

  function fileNameFromUrl(url, fallback) {
    try {
      const u = new URL(url, location.href);
      const raw = decodeURIComponent((u.pathname.split('/').pop() || '').trim());
      const clean = safeBase(raw || fallback || 'descarga');
      return clean || fallback || 'descarga';
    } catch (_) {
      return safeBase(fallback || 'descarga') || 'descarga';
    }
  }

  function nameFromDisposition(value) {
    if (!value) return '';
    const star = /filename\*=UTF-8''([^;]+)/i.exec(value);
    if (star) {
      try { return decodeURIComponent(star[1].replace(/["']/g, '')); } catch (_) { /* noop */ }
    }
    const plain = /filename="?([^";]+)"?/i.exec(value);
    return plain ? plain[1].trim() : '';
  }

  function parseDownloadArgs(text) {
    const parts = String(text || '').match(/"[^"]*"|'[^']*'|\S+/g) || [];
    let url = '';
    let name = '';
    let autoSave = false;
    for (let i = 0; i < parts.length; i++) {
      const raw = parts[i];
      const p = raw.replace(/^['"]|['"]$/g, '');
      if (p === '-O' || p === '--output') {
        name = String(parts[++i] || '').replace(/^['"]|['"]$/g, '');
      } else if (p === '--save' || p === '-s') {
        autoSave = true;
      } else if (!url && /^https?:\/\/\S+$/i.test(p)) {
        url = p;
      } else if (!name && !p.startsWith('-')) {
        name = p;
      }
    }
    return { url: url, name: name, autoSave: autoSave };
  }

  async function fetchFile(url, onProgress) {
    if (!/^https:\/\//i.test(url)) {
      throw new Error('solo bajo enlaces https:// (por seguridad)');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 180000);
    try {
      const res = await fetch(url, {
        method: 'GET',
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'follow',
        signal: controller.signal
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const declared = Number(res.headers.get('content-length')) || 0;
      if (declared > FILE_LIMIT) throw new Error('el archivo pasa de 120 MB');

      const type = res.headers.get('content-type') || 'application/octet-stream';
      let blob;
      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const chunks = [];
        let received = 0;
        while (true) {
          const step = await reader.read();
          if (step.done) break;
          received += step.value.length;
          if (received > FILE_LIMIT) {
            try { controller.abort(); } catch (_) { /* noop */ }
            throw new Error('el archivo pasa de 120 MB');
          }
          chunks.push(step.value);
          if (onProgress) onProgress(received, declared);
        }
        blob = new Blob(chunks, { type: type });
      } else {
        blob = await res.blob();
        if (blob.size > FILE_LIMIT) throw new Error('el archivo pasa de 120 MB');
        if (onProgress) onProgress(blob.size, declared);
      }

      const disposition = nameFromDisposition(res.headers.get('content-disposition'));
      return { blob: blob, type: type, name: disposition, size: blob.size };
    } finally {
      clearTimeout(timer);
    }
  }

  async function saveDownloadedFile(url, wantedName, autoSave) {
    const fallbackName = fileNameFromUrl(url, 'descarga');
    printOut('bajando ' + (wantedName || fallbackName) + '…', 'dim');
    setTermStatus('conectando…');
    let lastPaint = 0;
    const got = await fetchFile(url, (received, total) => {
      const t = Date.now();
      if (t - lastPaint < 120) return;
      lastPaint = t;
      setTermStatus(total
        ? 'bajando ' + fmtBytes(received) + ' de ' + fmtBytes(total)
        : 'bajando ' + fmtBytes(received));
    });

    const name = safeBase(wantedName || got.name || fallbackName) || fallbackName;
    const record = {
      id: uid(),
      name: name,
      type: got.type || 'application/octet-stream',
      size: got.size,
      at: Date.now(),
      blob: got.blob
    };
    await filePut(record);
    setTermStatus('listo');
    printOut('ok · ' + name + ' · ' + fmtBytes(got.size), 'ok');
    printOut('quedó en archivos. usá "save ' + name + '" para guardarlo en el teléfono.', 'dim');

    if (autoSave) {
      const mode = await saveBlob(name, got.blob);
      printOut(mode === 'native' ? 'guardado con el menú de compartir.' : 'descarga del navegador lista.', 'ok');
    }
    return record;
  }

  function explainDownloadError(err) {
    if (!navigator.onLine) return 'no hay internet.';
    if (err && err.name === 'AbortError') return 'se tardó más de 3 minutos y lo corté.';
    if (err && /HTTP \d+/.test(err.message)) return err.message + '.';
    return 'no se pudo bajar. Puede ser CORS del servidor o que el enlace no sea directo. En el APK funciona mejor; en el navegador probá raw.githubusercontent.com.';
  }

  /* ================================ AVISOS =============================== */

  // La app es muda a propósito: solo vibra si el usuario lo tiene activo.
  function beep(kind) {
    if (kind === 'ok' || kind === 'err') haptic(kind);
  }

  /* ================================ TOASTS =============================== */

  const toastsEl = $('#toasts');

  function toast(message, kind, ms, action) {
    if (!toastsEl) return;
    kind = kind || 'ok';
    ms = ms || (kind === 'err' ? 6500 : 3400);

    while (toastsEl.children.length >= 3) toastsEl.firstElementChild.remove();

    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    const msg = document.createElement('span');
    msg.className = 'msg';
    msg.textContent = message;
    el.appendChild(msg);

    if (action && typeof action.onClick === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'act';
      btn.textContent = action.label || 'ok';
      btn.addEventListener('click', () => {
        removeToast(el);
        try { action.onClick(); } catch (_) { /* noop */ }
      });
      el.appendChild(btn);
    }

    toastsEl.appendChild(el);
    let timer = setTimeout(() => removeToast(el), ms);
    el.addEventListener('mouseenter', () => clearTimeout(timer));
    el.addEventListener('mouseleave', () => {
      clearTimeout(timer);
      timer = setTimeout(() => removeToast(el), 1600);
    });
  }

  function removeToast(el) {
    if (!el || !el.parentNode) return;
    el.classList.add('out');
    setTimeout(() => el.remove(), 220);
  }

  /* ============================ TEMA / AJUSTES =========================== */

  function applySettings() {
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.dataset.smoke = settings.smoke;
    document.body.classList.toggle('window-mode', settings.mini === true);

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      const colors = { noche: '#0a0a0a', dia: '#f4f4f4' };
      meta.setAttribute('content', colors[settings.theme] || '#0a0a0a');
    }

    const mt = $('#menu-theme');
    if (mt) mt.textContent = settings.theme === 'dia' ? 'día' : 'noche';
    const ms = $('#menu-smoke');
    if (ms) ms.textContent = settings.smoke;
    const mwin = $('#menu-window');
    if (mwin) mwin.textContent = settings.mini ? 'on' : 'off';
    const mhaptics = $('#menu-haptics');
    if (mhaptics) mhaptics.textContent = settings.haptics === false ? 'off' : 'on';
    const mlock = $('#menu-lock');
    if (mlock) mlock.textContent = settings.lock ? 'on' : 'off';
    const winBtn = $('#btn-window');
    if (winBtn) winBtn.setAttribute('aria-pressed', settings.mini ? 'true' : 'false');

    syncNativeChrome();
  }

  function setTheme(name) {
    const next = themeName(name);
    if (!next) throw new Error('tema inválido');
    settings.theme = next;
    persistSettings();
    applySettings();
  }

  function cycleTheme() {
    const i = THEMES.indexOf(settings.theme);
    setTheme(THEMES[(i + 1) % THEMES.length]);
    beep('tick');
    toast('tema: ' + (settings.theme === 'dia' ? 'día' : 'noche'));
  }

  function toggleTheme() {
    setTheme(settings.theme === 'dia' ? 'noche' : 'dia');
    toast(settings.theme === 'dia' ? 'tema día: fondo blanco, letra negra.' : 'tema noche: fondo negro, letra blanca.');
  }

  function setSmoke(name) {
    if (SMOKES.indexOf(name) === -1) throw new Error('humo inválido: ' + name);
    settings.smoke = name;
    persistSettings();
    applySettings();
  }

  function cycleSmoke() {
    const i = SMOKES.indexOf(settings.smoke);
    setSmoke(SMOKES[(i + 1) % SMOKES.length]);
    beep('tick');
    toast('humo: ' + settings.smoke);
  }

  function toggleMiniWindow(force) {
    settings.mini = typeof force === 'boolean' ? force : !settings.mini;
    persistSettings();
    applySettings();
    beep('tick');
    toast(settings.mini ? 'modo ventana: pantalla chiquita.' : 'pantalla completa.', 'ok');
  }

  function toggleHaptics() {
    settings.haptics = settings.haptics === false;
    persistSettings();
    applySettings();
    if (settings.haptics) haptic('ok');
    toast('vibración: ' + (settings.haptics ? 'on' : 'off'), settings.haptics ? 'ok' : 'warn');
  }

  /* ============================== RESALTADO ============================== */

  function makeDef(source, flags, classes) {
    return { source: source, flags: flags || 'g', classes: classes, re: null };
  }

  const DEFS = {
    js: makeDef(
      '(\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/)|("(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\'|`(?:\\\\.|[^`\\\\])*`)|\\b(?:const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|class|extends|new|this|super|try|catch|finally|throw|typeof|instanceof|await|async|import|export|from|default|delete|in|of|yield|static|void|debugger)\\b|\\b(?:true|false|null|undefined|NaN|Infinity)\\b|\\b(?:0x[\\da-f]+|\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?)\\b|([A-Za-z_$][\\w$]*)(?=\\s*\\()',
      'gi',
      ['', 'tok-com', 'tok-str', 'tok-kw', 'tok-num', 'tok-num', 'tok-fn']
    ),
    ts: makeDef(
      '(\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/)|("(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\'|`(?:\\\\.|[^`\\\\])*`)|\\b(?:const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|class|extends|implements|interface|type|enum|namespace|public|private|protected|readonly|as|new|this|super|try|catch|finally|throw|typeof|keyof|await|async|import|export|from|default|delete|in|of|yield|static|void)\\b|\\b(?:true|false|null|undefined|NaN|Infinity)\\b|\\b(?:0x[\\da-f]+|\\d+(?:\\.\\d+)?)\\b|([A-Za-z_$][\\w$]*)(?=\\s*\\()',
      'gi',
      ['', 'tok-com', 'tok-str', 'tok-kw', 'tok-num', 'tok-num', 'tok-fn']
    ),
    json: makeDef(
      '("(?:\\\\.|[^"\\\\])*")(\\s*:)?|\\b(true|false|null)\\b|(-?\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?)',
      'gi',
      ['', 'tok-str', 'tok-punc', 'tok-kw', 'tok-num']
    ),
    html: makeDef(
      '(<!--[\\s\\S]*?-->)|(<\\/?[A-Za-z][\\w:-]*|\\/?>)|("(?:[^"]*)"|\'(?:[^\']*)\')|(\\b[A-Za-z_:][\\w:.-]*)(?=\\s*=)',
      'g',
      ['', 'tok-com', 'tok-tag', 'tok-str', 'tok-attr']
    ),
    css: makeDef(
      '(\\/\\*[\\s\\S]*?\\*\\/)|("(?:\\\\.|[^"\\\\])*"|\'(?:\\\\.|[^\'\\\\])*\')|(@[\\w-]+)|(#[0-9a-fA-F]{3,8}\\b)|\\b(\\d+(?:\\.\\d+)?(?:px|rem|em|%|vh|vw|dvh|s|ms|deg|fr)?)\\b|([a-zA-Z-]+)(?=\\s*:)',
      'g',
      ['', 'tok-com', 'tok-str', 'tok-kw', 'tok-num', 'tok-num', 'tok-attr']
    ),
    py: makeDef(
      '(#[^\\n]*)|("""[\\s\\S]*?"""|\'\'\'[\\s\\S]*?\'\'\'|"(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\')|\\b(?:def|class|return|if|elif|else|for|while|import|from|as|with|try|except|finally|raise|pass|break|continue|lambda|yield|global|nonlocal|assert|del|in|is|not|and|or|None|True|False|async|await)\\b|\\b(\\d+(?:\\.\\d+)?)\\b',
      'g',
      ['', 'tok-com', 'tok-str', 'tok-kw', 'tok-num']
    ),
    sh: makeDef(
      '(#[^\\n]*)|("(?:\\\\.|[^"\\\\])*"|\'[^\']*\')|(\\$\\{?[\\w@#?*!-]+\\}?)|\\b(?:if|then|else|elif|fi|for|do|done|while|until|case|esac|function|export|local|readonly|return|echo|printf|cd|sudo|apt|apt-get|chmod|chown|curl|wget|grep|awk|sed|cat|rm|cp|mv|mkdir|touch|source|alias|set|unset|read|exit|systemctl|docker|git|npm|node|python3)\\b',
      'g',
      ['', 'tok-com', 'tok-str', 'tok-var', 'tok-kw']
    ),
    md: makeDef(
      '^(#{1,6}\\s.*)$|(```[\\s\\S]*?```)|(`[^`\\n]+`)|(\\*\\*[^*]+\\*\\*)|(\\[[^\\]]+\\]\\([^)]+\\))',
      'gm',
      ['', 'tok-head', 'tok-str', 'tok-fn', 'tok-kw', 'tok-attr']
    ),
    generic: makeDef(
      '(\\/\\/[^\\n]*|#[^\\n]*)|("(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\')|\\b(\\d+(?:\\.\\d+)?)\\b',
      'g',
      ['', 'tok-com', 'tok-str', 'tok-num']
    )
  };

  function defFor(lang) {
    return DEFS[lang] || DEFS.generic;
  }

  function highlightFragment(text, lang) {
    const def = defFor(lang);
    if (!def.re) def.re = new RegExp(def.source, def.flags);
    const re = def.re;
    re.lastIndex = 0;

    const frag = document.createDocumentFragment();
    let last = 0;
    let guard = 0;
    let match;

    while ((match = re.exec(text)) !== null && guard++ < 200000) {
      if (match[0].length === 0) { re.lastIndex++; continue; }
      if (match.index > last) frag.appendChild(document.createTextNode(text.slice(last, match.index)));

      let cls = '';
      for (let i = 1; i < match.length; i++) {
        if (match[i] != null && match[i] !== '') { cls = def.classes[i] || ''; break; }
      }

      const span = document.createElement('span');
      if (cls) span.className = cls;
      span.textContent = match[0];
      frag.appendChild(span);
      last = match.index + match[0].length;
    }

    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    return frag;
  }

  function renderCodeInto(el, code, lang) {
    el.textContent = '';
    if (!code) {
      const empty = document.createElement('span');
      empty.className = 'tok-com';
      empty.textContent = '// vacío';
      el.appendChild(empty);
      return;
    }
    if (code.length <= HIGHLIGHT_LIMIT) {
      el.appendChild(highlightFragment(code, lang));
    } else {
      el.textContent = code;
    }
  }

  /* =============================== RENDER =============================== */

  const blocksEl = $('#blocks');
  const emptyEl = $('#empty');
  const loadMoreEl = $('#load-more');
  const chipsEl = $('#chips');
  const searchEl = $('#search');
  const sortEl = $('#sort');

  function visibleBlocks() {
    const q = state.query.trim().toLowerCase();
    let list = state.blocks.filter((b) => {
      if (state.lang !== 'all' && langOf(b) !== state.lang) return false;
      if (!q) return true;
      if (b.title.toLowerCase().indexOf(q) !== -1) return true;
      if (b.tags.some((t) => t.indexOf(q) !== -1)) return true;
      if (b.code.length <= 200000 && b.code.toLowerCase().indexOf(q) !== -1) return true;
      return false;
    });

    const pinned = (b) => (b.pinned ? 0 : 1);
    list.sort((a, b) => {
      const p = pinned(a) - pinned(b);
      if (p !== 0) return p;
      if (state.sort === 'name') return a.title.localeCompare(b.title, 'es');
      if (state.sort === 'size') return b.code.length - a.code.length;
      if (state.sort === 'oldest') return (a.createdAt || 0) - (b.createdAt || 0);
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
    return list;
  }

  function updateStats() {
    $('#st-blocks').textContent = String(state.blocks.length);

    let lines = 0;
    let chars = 0;
    state.blocks.forEach((b) => {
      lines += blockLines(b);
      chars += b.code.length;
    });

    $('#st-lines').textContent = String(lines);
    $('#st-size').textContent = fmtBytes(state.storeBytes || chars);

    const st = $('#st-state');
    const persisted = lsGet(STORE_KEY) !== null;
    if (state.loadWarning) {
      st.textContent = 'revisar';
      st.className = 'warn';
    } else if (state.persistError || (!persisted && state.blocks.length)) {
      st.textContent = 'sin guardar';
      st.className = 'warn';
    } else {
      st.textContent = navigator.onLine ? 'local' : 'offline';
      st.className = 'ok';
    }

    const pill = $('#conn-pill');
    if (pill) {
      const offline = !navigator.onLine;
      pill.textContent = isNative() ? 'apk' : (offline ? 'offline' : 'local');
      pill.classList.toggle('offline', offline && !isNative());
    }
  }

  function renderChips() {
    const counts = new Map();
    state.blocks.forEach((b) => {
      const l = langOf(b);
      counts.set(l, (counts.get(l) || 0) + 1);
    });

    const sig = state.lang + '|' + Array.from(counts.entries()).sort().map((e) => e.join(':')).join(',');
    if (sig === state.chipSig && chipsEl.children.length) return;
    state.chipSig = sig;

    const frag = document.createDocumentFragment();

    const all = document.createElement('button');
    all.type = 'button';
    all.className = 'chip';
    all.dataset.lang = 'all';
    all.setAttribute('aria-pressed', state.lang === 'all' ? 'true' : 'false');
    all.textContent = 'todos ';
    const allN = document.createElement('span');
    allN.className = 'n';
    allN.textContent = String(state.blocks.length);
    all.appendChild(allN);
    frag.appendChild(all);

    Array.from(counts.keys()).sort().forEach((lang) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      btn.dataset.lang = lang;
      btn.setAttribute('aria-pressed', state.lang === lang ? 'true' : 'false');
      btn.textContent = LANG_LABEL[lang] || lang;
      const n = document.createElement('span');
      n.className = 'n';
      n.textContent = String(counts.get(lang));
      btn.appendChild(n);
      frag.appendChild(btn);
    });

    chipsEl.replaceChildren(frag);
  }

  function buildCard(block, index) {
    const tpl = $('#tpl-card');
    const card = tpl.content.firstElementChild.cloneNode(true);
    card.dataset.id = block.id;
    card.style.setProperty('--i', String(Math.min(index, 12)));
    if (block.pinned) card.classList.add('pinned');

    const path = $('.card-path', card);
    path.title = 'Abrir ~/blocks/' + fileNameFor(block);
    path.setAttribute('aria-label', 'Abrir ' + fileNameFor(block));
    $('.name', card).textContent = block.title;
    $('.ext', card).textContent = normalizeExt(block.ext);

    const pin = $('.pin', card);
    pin.setAttribute('aria-pressed', block.pinned ? 'true' : 'false');
    pin.title = block.pinned ? 'Desfijar' : 'Fijar arriba';

    $('.lang', card).textContent = LANG_LABEL[langOf(block)] || langOf(block);

    const tagsEl = $('.tags', card);
    if (block.tags.length) {
      block.tags.forEach((tag) => {
        const t = document.createElement('button');
        t.type = 'button';
        t.className = 'tag';
        t.dataset.tag = tag;
        t.title = 'Filtrar por #' + tag;
        t.textContent = '#' + tag;
        tagsEl.appendChild(t);
      });
    }

    const when = $('.when', card);
    when.dateTime = new Date(block.updatedAt || now()).toISOString();
    when.textContent = fmtAgo(block.updatedAt);

    // Preview acotado: evita congelar la UI con archivos enormes.
    const rawLines = block.code.split('\n');
    const truncated = block.code.length > PREVIEW_CHARS || rawLines.length > PREVIEW_LINES;
    let preview = truncated ? rawLines.slice(0, PREVIEW_LINES).join('\n').slice(0, PREVIEW_CHARS) : block.code;
    if (truncated && preview.length < block.code.length) preview = preview.replace(/\s+$/, '') + '\n…';

    const pre = $('.code', card);
    renderCodeInto(pre, preview, langOf(block));

    const shownLines = Math.min(rawLines.length, PREVIEW_LINES);
    const gutter = $('.gutter', card);
    let nums = '';
    for (let i = 1; i <= shownLines; i++) nums += i + (i < shownLines ? '\n' : '');
    gutter.textContent = nums || '1';

    if (truncated) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'code-more';
      more.dataset.action = 'open';
      more.textContent = 'ver completo ↓';
      $('.code-shell', card).after(more);
    }

    return card;
  }

  function render() {
    renderChips();
    updateStats();

    const vis = visibleBlocks();
    state.visible = vis;

    const slice = vis.slice(0, state.limit);
    const frag = document.createDocumentFragment();
    slice.forEach((b, i) => frag.appendChild(buildCard(b, i)));
    blocksEl.replaceChildren(frag);

    emptyEl.hidden = vis.length > 0;
    loadMoreEl.hidden = vis.length <= state.limit;

    if (!vis.length) {
      const titleEl = $('.empty-title', emptyEl);
      const subEl = $('.empty-sub', emptyEl);
      const clearBtn = $('#btn-empty-clear');
      if (state.blocks.length) {
        titleEl.textContent = 'sin resultados.';
        subEl.textContent = 'No hay bloques que coincidan con “' + state.query + '” o el filtro actual. Probá con otra búsqueda.';
      } else {
        titleEl.textContent = 'todavía no hay nada acá.';
        subEl.textContent = 'Creá tu primer bloque, importá un archivo o pegá código desde el portapapeles.';
      }
      if (clearBtn) clearBtn.hidden = !(state.blocks.length && (state.query || state.lang !== 'all'));
    }
  }

  function clearFilters() {
    state.query = '';
    state.lang = 'all';
    state.limit = PAGE;
    searchEl.value = '';
    render();
  }

  /* ================================ CRUD ================================ */

  function findBlock(id) {
    return state.blocks.find((b) => b.id === id) || null;
  }

  function addBlock(data) {
    if (state.blocks.length >= MAX_BLOCKS) {
      toast('Llegaste al límite de ' + MAX_BLOCKS + ' bloques.', 'warn');
      return null;
    }
    const t = now();
    const block = normalizeBlock(Object.assign({}, data, {
      id: uid(),
      createdAt: t,
      updatedAt: t
    }));
    if (!block) return null;
    state.blocks.unshift(block);
    return block;
  }

  function duplicateBlock(block) {
    const copy = addBlock({
      title: (block.title + ' copia').slice(0, 120),
      ext: block.ext,
      tags: block.tags,
      code: block.code,
      pinned: false
    });
    if (!copy) return;
    persist();
    render();
    beep('ok');
    toast('duplicado: ' + fileNameFor(copy));
  }

  async function deleteBlock(block) {
    const ok = await askConfirm({
      title: 'borrar bloque',
      body: 'Se va a borrar “' + block.title + normalizeExt(block.ext) + '” de este dispositivo. Podés deshacerlo desde el aviso.',
      yes: 'borrar'
    });
    if (!ok) return;

    const index = state.blocks.findIndex((b) => b.id === block.id);
    if (index === -1) return;
    const removed = state.blocks.splice(index, 1)[0];
    persist();
    render();
    beep('err');
    toast('borrado: ' + fileNameFor(removed), 'warn', 7000, {
      label: 'deshacer',
      onClick: () => {
        state.blocks.splice(Math.min(index, state.blocks.length), 0, removed);
        persist();
        render();
        beep('ok');
        toast('restaurado: ' + fileNameFor(removed));
      }
    });
  }

  async function copyText(text) {
    if (!text) return false;
    if (isNative()) {
      try {
        await nativeCall('Clipboard', 'write', { string: text });
        return true;
      } catch (_) { /* sigue el fallback web */ }
    }
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) { /* sigue el fallback */ }

    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.className = 'sr-only';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  async function copyBlock(block) {
    const ok = await copyText(block.code);
    beep(ok ? 'ok' : 'err');
    toast(ok ? 'copiado: ' + fileNameFor(block) : 'no se pudo copiar. Seleccioná el texto y copiá a mano.', ok ? 'ok' : 'err');
  }

  function downloadBlob(name, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function stageCacheFile(name, blob) {
    const data = await blobToBase64(blob);
    const written = await nativeCall('Filesystem', 'writeFile', {
      path: name,
      data: data,
      directory: 'CACHE',
      recursive: true
    });
    const uri = written && written.uri ? written.uri : null;
    if (!uri) throw new Error('no se pudo escribir el archivo');
    return uri;
  }

  async function saveBlob(name, blob) {
    if (!isNative()) { downloadBlob(name, blob); return 'web'; }
    try {
      const uri = await stageCacheFile(name, blob);
      await nativeCall('Share', 'share', {
        title: name,
        url: uri,
        dialogTitle: 'Guardar o compartir ' + name
      });
      return 'native';
    } catch (err) {
      console.warn('[codeagenda] guardado nativo:', err);
      downloadBlob(name, blob);
      return 'web';
    }
  }

  async function downloadBlock(block) {
    const name = fileNameFor(block);
    const type = MIME[normalizeExt(block.ext)] || 'text/plain;charset=utf-8';
    const mode = await saveBlob(name, new Blob([block.code], { type: type }));
    beep('ok');
    toast(mode === 'native' ? 'listo para guardar o compartir: ' + name : 'descargado: ' + name);
  }

  async function shareBlock(block) {
    if (!block) return;
    const name = fileNameFor(block);
    const type = MIME[normalizeExt(block.ext)] || 'text/plain;charset=utf-8';
    if (isNative()) {
      try {
        // Archivo real (mejor que pegar 400 KB de texto en el binder de Android).
        const uri = await stageCacheFile(name, new Blob([block.code], { type: type }));
        await nativeCall('Share', 'share', {
          title: name,
          url: uri,
          dialogTitle: 'Compartir ' + name
        });
        beep('ok');
        return;
      } catch (_) { /* fallback a texto */ }
      try {
        await nativeCall('Share', 'share', {
          title: name,
          text: block.code.slice(0, 120000),
          dialogTitle: 'Compartir ' + name
        });
        beep('ok');
        return;
      } catch (_) { /* fallback web */ }
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: name, text: block.code });
        beep('ok');
        return;
      } catch (_) { /* el usuario canceló o no está disponible */ }
    }
    await copyBlock(block);
  }

  async function shareApp() {
    const text = 'CodeAgenda: agenda local de bloques de código. Offline, sin nube y sin cuentas.';
    try {
      await nativeCall('Share', 'share', { title: 'CodeAgenda', text: text, dialogTitle: 'Compartir CodeAgenda' });
    } catch (_) {
      if (navigator.share) {
        try { await navigator.share({ title: 'CodeAgenda', text: text }); return; } catch (_) { /* noop */ }
      }
      const ok = await copyText(text);
      toast(ok ? 'texto copiado.' : 'no se pudo compartir.', ok ? 'ok' : 'err');
    }
  }

  /* ================================ VISOR =============================== */

  const dlgViewer = $('#dlg-viewer');
  const vCode = $('#v-code');

  function openViewer(block) {
    if (!block) return;
    state.viewerId = block.id;
    $('#v-title').textContent = fileNameFor(block);

    const meta = $('#v-meta');
    meta.replaceChildren();
    const items = [
      ['lenguaje', LANG_LABEL[langOf(block)] || langOf(block)],
      ['líneas', String(blockLines(block))],
      ['tamaño', fmtBytes(block.code.length)],
      ['actualizado', fmtAgo(block.updatedAt)]
    ];
    items.forEach((pair) => {
      const span = document.createElement('span');
      const label = document.createElement('span');
      label.textContent = pair[0] + ': ';
      const b = document.createElement('b');
      b.textContent = pair[1];
      span.appendChild(label);
      span.appendChild(b);
      meta.appendChild(span);
    });

    renderCodeInto(vCode, block.code, langOf(block));
    showSheet(dlgViewer);
  }

  /* ================================ EDITOR =============================== */

  const dlgEditor = $('#dlg-editor');
  const formEditor = $('#editor-form');
  const fTitle = $('#f-title');
  const fExt = $('#f-ext');
  const fTags = $('#f-tags');
  const fCode = $('#f-code');
  const fCount = $('#f-count');
  const fLang = $('#f-lang');
  const fSave = $('#f-save');

  function updateEditorCount() {
    const code = fCode.value;
    fCount.textContent = countLines(code) + ' líneas · ' + fmtBytes(code.length);
    fLang.textContent = LANG_LABEL[langOf({ ext: fExt.value })] || langOf({ ext: fExt.value });
  }

  function editorError(msg) {
    let el = $('#f-err');
    if (!el) {
      el = document.createElement('p');
      el.id = 'f-err';
      el.className = 'field-err';
      const foot = $('.editor-foot', formEditor);
      foot.before(el);
    }
    el.textContent = msg || '';
    el.hidden = !msg;
  }

  function openEditor(block) {
    state.editingId = block ? block.id : null;
    const isEdit = !!block;
    $('#editor-heading').textContent = isEdit ? 'editar bloque' : 'nuevo bloque';
    fSave.textContent = isEdit ? 'guardar cambios' : 'guardar';
    fTitle.value = isEdit ? block.title : '';
    fExt.value = isEdit ? normalizeExt(block.ext) : '.js';
    fTags.value = isEdit ? block.tags.join(', ') : '';
    fCode.value = isEdit ? block.code : '';
    editorError('');
    updateEditorCount();
    showSheet(dlgEditor);
    setTimeout(() => {
      if (isEdit) {
        fCode.focus();
        fCode.setSelectionRange(fCode.value.length, fCode.value.length);
      } else {
        fTitle.focus();
      }
    }, 40);
  }

  function saveEditor() {
    const title = cleanText(fTitle.value, 120);
    const code = fCode.value;
    const ext = normalizeExt(fExt.value);

    if (!title) { editorError('Poné un nombre, aunque sea corto.'); fTitle.focus(); beep('err'); return; }
    if (!code.trim()) { editorError('El bloque está vacío. Pegá o escribí algo.'); fCode.focus(); beep('err'); return; }
    if (code.length > MAX_CODE) { editorError('Muy grande: máximo ' + fmtBytes(MAX_CODE) + '.'); beep('err'); return; }

    const data = {
      title: title,
      ext: ext,
      tags: parseTags(fTags.value),
      code: code,
      updatedAt: now()
    };

    if (state.editingId) {
      const block = findBlock(state.editingId);
      if (!block) { editorError('Ese bloque ya no existe.'); return; }
      Object.assign(block, data);
    } else {
      const block = normalizeBlock(Object.assign({ id: uid(), createdAt: now() }, data));
      if (!block) { editorError('No se pudo crear el bloque.'); return; }
      state.blocks.unshift(block);
    }

    const saved = persist();
    render();
    dlgEditor.close();
    beep(saved ? 'ok' : 'err');
    toast(saved ? 'guardado: ' + fileNameFor(data) : 'guardado en memoria, pero falló el disco. Exportá un backup.', saved ? 'ok' : 'err');
  }

  /* ============================ CONFIRM / PASS =========================== */

  const dlgConfirm = $('#dlg-confirm');
  let confirmResolve = null;

  function askConfirm(opts) {
    return new Promise((resolve) => {
      confirmResolve = resolve;
      $('#c-title').textContent = opts.title || 'confirmar';
      $('#c-body').textContent = opts.body || '';
      const yes = $('#c-yes');
      yes.textContent = opts.yes || 'confirmar';
      showSheet(dlgConfirm);
      setTimeout(() => yes.focus(), 40);
    });
  }

  const dlgPass = $('#dlg-pass');
  const passForm = $('#pass-form');
  let passResolve = null;
  let passConfig = { confirm: false, min: 1 };

  function askPass(opts) {
    return new Promise((resolve) => {
      passResolve = resolve;
      passConfig = { confirm: !!opts.confirm, min: opts.min || 1 };
      $('#p-title').textContent = opts.title || 'contraseña';
      $('#p-body').textContent = opts.body || '';
      $('#p-confirm-wrap').hidden = !passConfig.confirm;
      $('#p-pass').value = '';
      $('#p-pass2').value = '';
      $('#p-err').hidden = true;
      showSheet(dlgPass);
      setTimeout(() => $('#p-pass').focus(), 40);
    });
  }

  function passError(msg) {
    const el = $('#p-err');
    el.textContent = msg;
    el.hidden = !msg;
  }

  /* ============================== CIFRADO =============================== */

  function cryptoAvailable() {
    return !!(window.crypto && window.crypto.subtle && typeof window.crypto.subtle.encrypt === 'function');
  }

  function bytesToB64(bytes) {
    let s = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(s);
  }

  function b64ToBytes(str) {
    const bin = atob(str);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function deriveKey(pass, salt, iterations) {
    const base = await window.crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(pass),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return window.crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: salt, iterations: iterations, hash: 'SHA-256' },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  function buildBackup() {
    return {
      format: 'codeagenda.backup',
      version: 2,
      exportedAt: new Date().toISOString(),
      blocks: state.blocks
    };
  }

  function exportJSON() {
    if (!state.blocks.length) { toast('no hay nada para exportar.', 'warn'); return; }
    const blob = new Blob([JSON.stringify(buildBackup(), null, 2)], { type: 'application/json;charset=utf-8' });
    saveBlob('codeagenda-backup-' + stampForFile() + '.json', blob);
    beep('ok');
    toast('backup exportado (' + state.blocks.length + ' bloques).');
  }

  async function exportEncrypted() {
    if (!state.blocks.length) { toast('no hay nada para exportar.', 'warn'); return; }
    if (!cryptoAvailable()) {
      toast('Este navegador no expone cifrado (hace falta HTTPS). Probá desde GitHub Pages o localhost.', 'err', 8000);
      return;
    }

    const pass = await askPass({
      title: 'exportar cifrado',
      body: 'Elegí una contraseña de al menos 8 caracteres. Sin ella, el backup no se puede abrir. No se guarda en ningún lado.',
      confirm: true,
      min: 8
    });
    if (pass === null) return;

    try {
      const salt = window.crypto.getRandomValues(new Uint8Array(16));
      const iv = window.crypto.getRandomValues(new Uint8Array(12));
      const key = await deriveKey(pass, salt, PBKDF2_ITERATIONS);
      const plain = new TextEncoder().encode(JSON.stringify(buildBackup()));
      const cipher = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, plain);

      const envelope = {
        format: 'codeagenda.cagx',
        version: 1,
        createdAt: new Date().toISOString(),
        kdf: {
          name: 'PBKDF2',
          hash: 'SHA-256',
          iterations: PBKDF2_ITERATIONS,
          salt: bytesToB64(salt)
        },
        cipher: { name: 'AES-GCM', iv: bytesToB64(iv) },
        data: bytesToB64(new Uint8Array(cipher))
      };

      const blob = new Blob([JSON.stringify(envelope)], { type: 'application/json;charset=utf-8' });
      saveBlob('codeagenda-cifrado-' + stampForFile() + '.cagx', blob);
      beep('ok');
      toast('backup cifrado listo. Guardá la contraseña: no hay recuperación.', 'ok', 7000);
    } catch (err) {
      console.error(err);
      toast('no se pudo cifrar el backup.', 'err');
    }
  }

  async function decryptEnvelope(env) {
    if (!env || env.format !== 'codeagenda.cagx') throw new Error('formato cifrado desconocido');

    const iterations = Number(env.kdf && env.kdf.iterations);
    if (!isFinite(iterations) || iterations < 100000 || iterations > 1000000) {
      throw new Error('parámetros de cifrado inválidos');
    }
    if (!env.kdf || env.kdf.hash !== 'SHA-256' || !env.kdf.salt) throw new Error('kdf inválido');
    if (!env.cipher || env.cipher.name !== 'AES-GCM' || !env.cipher.iv) throw new Error('cifrado inválido');

    const salt = b64ToBytes(env.kdf.salt);
    const iv = b64ToBytes(env.cipher.iv);
    const data = b64ToBytes(env.data || '');
    if (salt.length < 8 || salt.length > 64) throw new Error('salt inválido');
    if (iv.length < 12 || iv.length > 16) throw new Error('iv inválido');
    if (!data.length || data.length > 32 * 1024 * 1024) throw new Error('datos inválidos');

    const pass = await askPass({
      title: 'backup cifrado',
      body: 'Ingresá la contraseña con la que se exportó este backup.',
      confirm: false,
      min: 1
    });
    if (pass === null) throw new Error('cancelado');
    if (!cryptoAvailable()) throw new Error('este navegador no soporta descifrado');

    const key = await deriveKey(pass, salt, iterations);
    const plain = await window.crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, data);
    return JSON.parse(new TextDecoder().decode(plain));
  }

  /* ============================== IMPORTAR ============================== */

  const fileImport = $('#file-import');

  function addImportedBlock(name, text) {
    if (state.blocks.length >= MAX_BLOCKS) return false;
    const dot = String(name).lastIndexOf('.');
    const base = dot > 0 ? String(name).slice(0, dot) : String(name || 'archivo');
    const ext = dot > 0 ? String(name).slice(dot) : '.txt';
    const block = normalizeBlock({
      id: uid(),
      title: base.slice(0, 120),
      ext: normalizeExt(ext),
      tags: [],
      code: String(text).slice(0, MAX_CODE),
      pinned: false,
      createdAt: now(),
      updatedAt: now()
    });
    if (!block) return false;
    state.blocks.push(block);
    return true;
  }

  function looksLikeBackup(obj) {
    if (!obj) return false;
    if (Array.isArray(obj)) {
      return obj.some((item) => item && typeof item === 'object' && ('code' in item || 'title' in item));
    }
    if (typeof obj !== 'object') return false;
    return obj.format === 'codeagenda.backup' ||
      obj.format === 'codeagenda.cagx' ||
      Array.isArray(obj.blocks);
  }

  async function importBackupObject(obj, sourceName) {
    if (obj && obj.format === 'codeagenda.cagx') {
      obj = await decryptEnvelope(obj);
    }

    let list = null;
    if (Array.isArray(obj)) list = obj;
    else if (obj && Array.isArray(obj.blocks)) list = obj.blocks;

    if (!list) throw new Error('formato de backup no reconocido');

    let added = 0;
    let skipped = 0;

    for (let i = 0; i < list.length; i++) {
      const block = normalizeBlock(list[i]);
      if (!block) { skipped++; continue; }
      if (state.blocks.length >= MAX_BLOCKS) break;

      const duplicate = state.blocks.some((b) => b.title === block.title && b.code === block.code && b.ext === block.ext);
      if (duplicate) { skipped++; continue; }

      if (state.blocks.some((b) => b.id === block.id)) block.id = uid();
      state.blocks.push(block);
      added++;
    }

    persist();
    render();

    if (added) {
      beep('ok');
      toast('importado' + (sourceName ? ' ' + sourceName : '') + ': ' + added + ' bloque(s)' + (skipped ? ' · ' + skipped + ' duplicado(s) omitido(s)' : '') + '.', 'ok', 6000);
    } else {
      toast('no se agregó nada nuevo' + (skipped ? ' (' + skipped + ' duplicados)' : '') + '.', 'warn');
    }
  }

  async function importFiles(files) {
    const arr = Array.from(files || []);
    if (!arr.length || state.busy) return;
    state.busy = true;

    let opened = 0;
    for (let i = 0; i < arr.length; i++) {
      const file = arr[i];
      if (!file) continue;
      if (file.size > 12 * 1024 * 1024) {
        toast('salteado ' + file.name + ': supera 12 MB.', 'warn');
        continue;
      }

      const name = file.name || 'archivo.txt';
      const isBackup = /\.(json|cagx)$/i.test(name) || file.type === 'application/json';

      try {
        const text = await file.text();

        if (isBackup) {
          let parsed;
          try {
            parsed = JSON.parse(text);
          } catch (_) {
            // Un .json que no es backup se importa como bloque de código.
            if (addImportedBlock(name, text)) opened++;
            continue;
          }
          if (!looksLikeBackup(parsed)) {
            // JSON válido pero no es un backup: se guarda tal cual como bloque.
            if (addImportedBlock(name, text)) opened++;
            continue;
          }
          await importBackupObject(parsed, name);
        } else {
          if (addImportedBlock(name, text)) opened++;
        }
      } catch (err) {
        if (err && err.message === 'cancelado') {
          toast('importación cancelada.', 'warn');
        } else {
          console.error(err);
          toast('no se pudo importar ' + name + ': ' + (err && err.message ? err.message : 'error'), 'err', 7000);
        }
      }
    }

    if (opened) {
      persist();
      render();
      beep('ok');
      toast('importados ' + opened + ' archivo(s) como bloques.');
    }

    state.busy = false;
  }

  /* ================================ ZIP ================================= */

  function exportZip() {
    if (!state.blocks.length) { toast('no hay nada para descargar.', 'warn'); return; }
    if (!window.CodeAgendaZip) { toast('el generador de ZIP no cargó. Recargá la app.', 'err'); return; }

    try {
      const entries = state.blocks.map((b) => ({
        name: fileNameFor(b),
        data: b.code,
        date: new Date(b.updatedAt || Date.now())
      }));
      const bytes = window.CodeAgendaZip.buildZip(entries);
      saveBlob('codeagenda-' + stampForFile() + '.zip', new Blob([bytes], { type: 'application/zip' }));
      beep('ok');
      toast('ZIP listo: ' + entries.length + ' archivo(s).');
    } catch (err) {
      console.error(err);
      toast('no se pudo armar el ZIP.', 'err');
    }
  }

  /* =============================== BORRAR TODO ========================== */

  async function wipeAll() {
    let files = 0;
    try { files = (await fileAll()).length; } catch (_) { files = 0; }
    if (!state.blocks.length && !files) { toast('ya está vacío.', 'warn'); return; }
    const ok = await askConfirm({
      title: 'borrar todo',
      body: 'Se van a borrar ' + state.blocks.length + ' bloque(s) y ' + files + ' descarga(s) de este teléfono. No hay papelera. Exportá un backup antes si los necesitás.',
      yes: 'borrar todo'
    });
    if (!ok) return;

    await fileClear();
    state.blocks = [];
    state.storeBytes = 0;
    state.loadWarning = '';
    state.persistError = false;
    state.chipSig = '';
    lsRemove(STORE_KEY);
    lsRemove(LEGACY_KEY);
    try {
      const cache = await caches.open(SHARED_CACHE);
      await cache.delete(new URL(SHARED_KEY, location.href).href);
    } catch (_) { /* noop */ }
    render();
    beep('err');
    toast('todo borrado. Empezás de cero.', 'warn', 6000);
  }

  /* ============================== DIÁLOGOS ============================== */

  function showSheet(dlg) {
    $$('dialog[open]').forEach((d) => { if (d !== dlg) d.close(); });
    if (!dlg.open) dlg.showModal();
  }

  function bindDialogBasics(dlg) {
    if (!dlg) return;
    dlg.addEventListener('click', (e) => {
      // Si el clic cae en el fondo del diálogo (no en el contenido), se cierra.
      if (e.target === dlg) dlg.close();
    });
    $$('[data-close]', dlg).forEach((btn) => {
      btn.addEventListener('click', () => dlg.close());
    });
  }

  [dlgEditor, dlgViewer, dlgConfirm, dlgPass, $('#dlg-menu'), $('#dlg-console'), $('#dlg-remind'), $('#dlg-update')].forEach(bindDialogBasics);

  /* ============================== TERMINAL ============================== */

  const dlgConsole = $('#dlg-console');
  const consoleOut = $('#console-out');
  const consoleForm = $('#console-form');
  const consoleIn = $('#console-in');
  const consoleStatus = $('#console-status');
  let consoleBooted = false;

  const COMMANDS = [
    'help', 'wget', 'curl', 'descargar', 'traer', 'files', 'cat', 'save', 'cp', 'rm',
    'df', 'ls', 'find', 'open', 'new', 'import', 'export', 'zip', 'theme', 'smoke',
    'window', 'haptics', 'lock', 'share', 'update', 'stats', 'wipe', 'clear', 'exit'
  ];

  function setTermStatus(text) {
    if (consoleStatus) consoleStatus.textContent = text || 'listo';
  }

  function printOut(text, cls) {
    const line = document.createElement('div');
    line.className = 'out-line' + (cls ? ' ' + cls : '');
    line.textContent = text;
    consoleOut.appendChild(line);
    while (consoleOut.children.length > 500) consoleOut.firstElementChild.remove();
    consoleOut.scrollTop = consoleOut.scrollHeight;
  }

  function printHelp() {
    printOut([
      'terminal de descargas y bloques:',
      '',
      '  wget <url> [nombre]     baja a ~/descargas',
      '  wget <url> --save       baja y abre el guardado',
      '  traer <url>             baja texto y lo hace bloque',
      '  files                   lista lo bajado',
      '  cat <n> · save <n>      ver o guardar una descarga',
      '  cp <n> · rm <n>         copiar o borrar una descarga',
      '  df                      cuánto espacio queda',
      '',
      '  ls · find <texto> · open <n>',
      '  new · import · export · zip',
      '  theme [noche|dia] · smoke [full|low|off]',
      '  window · update · stats · wipe · clear · exit',
      '',
      'pegá una URL con el botón “pegar” y dale enter.'
    ].join('\n'), 'dim');
  }

  function openConsole(preset) {
    if (!dlgConsole.open) {
      showSheet(dlgConsole);
      if (!consoleBooted) {
        printOut('terminal lista · ~/descargas', 'ok');
        printOut('wget <url> baja un archivo. help para ver todo.', 'dim');
        consoleBooted = true;
      }
    }
    setTimeout(() => {
      consoleIn.focus();
      if (preset) {
        consoleIn.value = preset;
        consoleForm.requestSubmit();
      }
    }, 60);
  }

  async function readClipboard() {
    if (isNative()) {
      try {
        const res = await nativeCall('Clipboard', 'read');
        if (res && typeof res.value === 'string') return res.value;
      } catch (_) { /* sigue el camino web */ }
    }
    try {
      if (navigator.clipboard && window.isSecureContext) return await navigator.clipboard.readText();
    } catch (_) { /* el navegador puede pedir permiso */ }
    return '';
  }

  async function pasteIntoConsole() {
    const raw = await readClipboard();
    const text = String(raw || '').replace(/\r/g, '').trim();
    if (!text) {
      printOut('no pude leer el portapapeles. Pegá con el teclado.', 'warn');
      return;
    }
    const first = text.split('\n').find((line) => line.trim()) || '';
    consoleIn.value = text.length <= 600 && text.indexOf('\n') === -1 ? text : first.trim();
    consoleIn.focus();
    setTermStatus('pegado · enter para correr');
  }

  async function copyConsole() {
    const text = Array.from(consoleOut.children).map((line) => line.textContent).join('\n');
    if (!text.trim()) { toast('no hay nada que copiar.', 'warn'); return; }
    const ok = await copyText(text);
    toast(ok ? 'salida copiada.' : 'no se pudo copiar la salida.', ok ? 'ok' : 'err');
  }

  async function fileLine(file) {
    return file.name + '  ' + fmtBytes(file.size || (file.blob && file.blob.size) || 0) + '  ' + fmtAgo(file.at);
  }

  async function listDownloads(verbose) {
    const list = await fileAll();
    if (!list.length) {
      printOut('no hay archivos bajados todavía.', 'dim');
      return list;
    }
    for (let i = 0; i < list.length; i++) {
      printOut(String(i + 1).padStart(2, ' ') + '  ' + await fileLine(list[i]), '');
    }
    if (verbose) {
      printOut('usá cat <n>, save <n>, cp <n> o rm <n>.', 'dim');
    }
    return list;
  }

  async function pickDownload(arg) {
    const list = await fileAll();
    if (!list.length) {
      printOut('no hay archivos bajados. primero usá wget <url>.', 'warn');
      return null;
    }
    const text = String(arg || '').trim();
    if (!text) {
      printOut('decime cuál: usá el número o el nombre. probá files.', 'warn');
      return null;
    }
    if (/^\d+$/.test(text)) {
      const n = parseInt(text, 10);
      if (n >= 1 && n <= list.length) return list[n - 1];
    }
    const q = text.toLowerCase();
    const exact = list.find((f) => f.name.toLowerCase() === q);
    if (exact) return exact;
    const partial = list.find((f) => f.name.toLowerCase().indexOf(q) !== -1);
    if (partial) return partial;
    printOut('no encontré “' + text + '”. usá files para ver la lista.', 'warn');
    return null;
  }

  async function importFromUrl(url, name) {
    if (!/^https:\/\//i.test(url)) throw new Error('solo enlaces https://');
    printOut('trayendo texto…', 'dim');
    setTermStatus('bajando…');
    const got = await fetchFile(url, (received, total) => {
      setTermStatus(total ? 'bajando ' + fmtBytes(received) + ' / ' + fmtBytes(total) : 'bajando ' + fmtBytes(received));
    });
    if (got.size > MAX_CODE) throw new Error('el texto pasa de 400 KB');
    const type = String(got.type || '').toLowerCase();
    const look = (name || got.name || '').toLowerCase();
    const textual = /^text\//.test(type) || /json|javascript|xml|x-sh|x-httpd|sql/.test(type) ||
      /\.(txt|md|markdown|js|mjs|cjs|ts|tsx|jsx|json|css|html|htm|xml|svg|py|sh|bash|yml|yaml|conf|env|sql|rs|go|c|h|cpp|java|php|rb|log)$/.test(look);
    if (!textual) throw new Error('eso no parece texto; usá wget para guardarlo como archivo');
    const text = await got.blob.text();
    const base = safeBase(name || got.name || fileNameFromUrl(url, 'descarga.txt'));
    if (!addImportedBlock(base, text)) throw new Error('no se pudo crear el bloque (¿llegaste al límite?)');
    persist();
    render();
    setTermStatus('listo');
    printOut('ok · bloque creado: ' + base + ' · ' + fmtBytes(text.length), 'ok');
  }

  async function statsReport() {
    let chars = 0;
    let lines = 0;
    state.blocks.forEach((b) => { chars += b.code.length; lines += blockLines(b); });
    let files = [];
    try { files = await fileAll(); } catch (_) { files = []; }
    const fileBytes = files.reduce((sum, f) => sum + (Number(f.size) || 0), 0);
    const sw = navigator.serviceWorker && navigator.serviceWorker.controller ? 'activo' : 'no registrado';
    return [
      'bloques:        ' + state.blocks.length,
      'líneas:         ' + lines,
      'almacenamiento: ' + fmtBytes(state.storeBytes || chars),
      'descargas:      ' + files.length + ' archivo(s) · ' + fmtBytes(fileBytes),
      'conexión:       ' + (navigator.onLine ? 'online' : 'offline'),
      'service worker: ' + sw,
      'versión:        ' + APP_VERSION,
      'plataforma:     ' + (isNative() ? 'APK nativa' : 'web'),
      'cifrado:        ' + (cryptoAvailable() ? 'WebCrypto' : 'no disponible'),
      'tema/humo:      ' + settings.theme + ' / ' + settings.smoke,
      'ventana:        ' + (settings.mini ? 'chiquita' : 'completa'),
      'vibración:      ' + (settings.haptics === false ? 'off' : 'on'),
      'bloqueo:        ' + (settings.lock ? 'on' : 'off')
    ].join('\n');
  }

  async function runCommand(raw) {
    const input = String(raw || '').trim();
    if (!input) return;
    printOut('$ ' + input, 'cmd');

    const parts = input.match(/"[^"]*"|'[^']*'|\S+/g) || [];
    const cmd = (parts.shift() || '').toLowerCase();
    const args = parts.map((p) => p.replace(/^['"]|['"]$/g, ''));
    const arg = args.join(' ').trim();
    const rest = input.replace(/^\S+\s*/, '').trim();

    try {
      switch (cmd) {
        case 'help':
        case '?':
          printHelp();
          return;

        case 'wget':
        case 'curl':
        case 'descargar': {
          const parsed = parseDownloadArgs(rest);
          if (!parsed.url) { printOut('uso: wget <https://…> [nombre] [--save]', 'warn'); return; }
          const record = await saveDownloadedFile(parsed.url, parsed.name, parsed.autoSave);
          setTermStatus('listo · ' + record.name);
          return;
        }

        case 'traer':
        case 'grab':
        case 'importar-url': {
          const parsed = parseDownloadArgs(rest);
          if (!parsed.url) { printOut('uso: traer <https://…> [nombre]', 'warn'); return; }
          await importFromUrl(parsed.url, parsed.name);
          return;
        }

        case 'files':
        case 'archivos':
        case 'ls-files':
          await listDownloads(true);
          return;

        case 'cat':
        case 'ver': {
          const file = await pickDownload(arg);
          if (!file) return;
          const text = await file.blob.text();
          const cut = text.length > TEXT_PREVIEW;
          printOut(text.slice(0, TEXT_PREVIEW) + (cut ? '\n… (cortado)' : ''), '');
          printOut(file.name + ' · ' + fmtBytes(file.size), 'dim');
          return;
        }

        case 'save':
        case 'guardar':
        case 'bajar': {
          const file = await pickDownload(arg);
          if (!file) return;
          const mode = await saveBlob(file.name, file.blob);
          printOut(mode === 'native' ? 'listo para guardar o compartir.' : 'descarga del navegador lista.', 'ok');
          return;
        }

        case 'cp':
        case 'copiar': {
          if (!arg) { await copyConsole(); return; }
          const file = await pickDownload(arg);
          if (!file) return;
          const text = await file.blob.text();
          const ok = await copyText(text);
          printOut(ok ? 'copiado: ' + file.name : 'no se pudo copiar.', ok ? 'ok' : 'err');
          return;
        }

        case 'rm':
        case 'borrar-archivo': {
          if (arg === 'all' || arg === 'todo') {
            const list = await fileAll();
            if (!list.length) { printOut('ya está vacío.', 'dim'); return; }
            printOut('para confirmar escribí: rm all --si', 'warn');
            return;
          }
          if (arg === 'all --si' || arg === 'todo --si') {
            await fileClear();
            printOut('archivos borrados.', 'ok');
            return;
          }
          const file = await pickDownload(arg);
          if (!file) return;
          await fileDelete(file.id);
          printOut('borrado: ' + file.name, 'ok');
          return;
        }

        case 'df':
        case 'espacio': {
          const files = await fileAll();
          const used = files.reduce((sum, f) => sum + (Number(f.size) || 0), 0);
          let quotaText = 'no disponible';
          try {
            if (navigator.storage && navigator.storage.estimate) {
              const est = await navigator.storage.estimate();
              const q = Number(est.quota) || 0;
              const u = Number(est.usage) || 0;
              quotaText = fmtBytes(q) + ' total · ' + fmtBytes(u) + ' usados (' + (q ? Math.round(u / q * 100) : 0) + '%)';
            }
          } catch (_) { /* noop */ }
          printOut('descargas: ' + files.length + ' · ' + fmtBytes(used), '');
          printOut('cuota del navegador: ' + quotaText, 'dim');
          return;
        }

        case 'new':
        case 'nuevo':
          dlgConsole.close();
          openEditor(null);
          return;

        case 'ls':
        case 'list':
          if (arg === '-f' || arg === '--files') { await listDownloads(true); return; }
          if (!state.visible.length) { printOut('no hay bloques visibles.', 'dim'); return; }
          state.visible.slice(0, 25).forEach((b, i) => {
            printOut(String(i + 1).padStart(2, ' ') + '  ' + b.title + normalizeExt(b.ext) + '  [' + LANG_LABEL[langOf(b)] + ']', '');
          });
          if (state.visible.length > 25) printOut('… y ' + (state.visible.length - 25) + ' más', 'dim');
          return;

        case 'find':
        case 'buscar':
          if (!arg) { printOut('uso: find <texto>', 'warn'); return; }
          state.query = arg;
          state.lang = 'all';
          state.limit = PAGE;
          searchEl.value = arg;
          render();
          printOut('resultados: ' + state.visible.length, 'ok');
          return;

        case 'open':
        case 'abrir': {
          const n = parseInt(arg, 10);
          if (!isFinite(n) || n < 1 || n > state.visible.length) { printOut('uso: open <n> (1..' + state.visible.length + ')', 'warn'); return; }
          const block = state.visible[n - 1];
          dlgConsole.close();
          openViewer(block);
          return;
        }

        case 'export':
          dlgConsole.close();
          if (arg === 'encrypt' || arg === 'cifrado' || arg === '--encrypt') await exportEncrypted();
          else exportJSON();
          return;

        case 'import':
        case 'importar':
          dlgConsole.close();
          fileImport.click();
          return;

        case 'zip':
          exportZip();
          printOut('generando zip…', 'dim');
          return;

        case 'theme':
        case 'tema':
          if (!arg) { cycleTheme(); printOut('tema: ' + settings.theme, 'ok'); return; }
          try { setTheme(arg); printOut('tema: ' + settings.theme, 'ok'); } catch (e) { printOut(e.message + ' (usá: noche | dia)', 'err'); }
          return;

        case 'smoke':
        case 'humo':
          if (!arg) { cycleSmoke(); printOut('humo: ' + settings.smoke, 'ok'); return; }
          try { setSmoke(arg); printOut('humo: ' + settings.smoke, 'ok'); } catch (e) { printOut(e.message + ' (usá: full | low | off)', 'err'); }
          return;

        case 'window':
        case 'ventana':
          toggleMiniWindow(arg === 'on' ? true : arg === 'off' ? false : undefined);
          printOut('ventana: ' + (settings.mini ? 'chiquita' : 'completa'), 'ok');
          return;

        case 'haptics':
        case 'vibrar':
          if (arg === 'on') { settings.haptics = true; persistSettings(); applySettings(); haptic('ok'); }
          else if (arg === 'off') { settings.haptics = false; persistSettings(); applySettings(); }
          else if (!arg) toggleHaptics();
          else { printOut('uso: haptics on|off', 'warn'); return; }
          printOut('vibración: ' + (settings.haptics === false ? 'off' : 'on'), 'ok');
          return;

        case 'lock':
        case 'bloqueo':
          await toggleLock();
          printOut('bloqueo: ' + (settings.lock ? 'on' : 'off'), 'ok');
          return;

        case 'share':
        case 'compartir':
          dlgConsole.close();
          await shareApp();
          return;

        case 'stats':
        case 'stat':
        case 'diag':
          printOut(await statsReport(), '');
          return;

        case 'wipe':
        case 'borrar':
          dlgConsole.close();
          await wipeAll();
          return;

        case 'install':
        case 'instalar':
          await promptInstall();
          return;

        case 'update':
        case 'actualizar':
          if (isNative()) await checkRelease(true);
          else await checkForUpdate(true);
          return;

        case 'clear':
        case 'cls':
          consoleOut.replaceChildren();
          setTermStatus('listo');
          return;

        case 'exit':
        case 'quit':
        case 'q':
          dlgConsole.close();
          return;

        case 'sound':
        case 'sonido':
          printOut('la app ya no hace ruido. solo vibra si querés.', 'dim');
          return;

        default:
          printOut('no conozco “' + cmd + '”. escribí help.', 'err');
      }
    } catch (err) {
      console.error(err);
      setTermStatus('error');
      const message = err && err.name === 'TypeError' ? explainDownloadError(err) : (err && err.message ? err.message : 'salió mal');
      printOut('error: ' + message, 'err');
    }
  }

  consoleForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const value = consoleIn.value;
    if (!value.trim()) return;
    state.cmdHistory.push(value);
    if (state.cmdHistory.length > 50) state.cmdHistory.shift();
    state.cmdIndex = state.cmdHistory.length;
    consoleIn.value = '';
    runCommand(value).catch((err) => {
      console.error(err);
      printOut('error: ' + (err && err.message ? err.message : 'desconocido'), 'err');
    });
  });

  consoleIn.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!state.cmdHistory.length) return;
      state.cmdIndex = Math.max(0, state.cmdIndex - 1);
      consoleIn.value = state.cmdHistory[state.cmdIndex] || '';
      consoleIn.setSelectionRange(consoleIn.value.length, consoleIn.value.length);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      state.cmdIndex = Math.min(state.cmdHistory.length, state.cmdIndex + 1);
      consoleIn.value = state.cmdHistory[state.cmdIndex] || '';
      consoleIn.setSelectionRange(consoleIn.value.length, consoleIn.value.length);
    } else if (e.key === 'Tab') {
      const partial = consoleIn.value.trim();
      if (!partial || partial.indexOf(' ') !== -1) return;
      const match = COMMANDS.find((c) => c.indexOf(partial) === 0);
      if (!match) return;
      e.preventDefault();
      consoleIn.value = match + ' ';
    } else if ((e.ctrlKey || e.metaKey) && (e.key || '').toLowerCase() === 'l') {
      e.preventDefault();
      consoleOut.replaceChildren();
      setTermStatus('listo');
    }
  });

  $('#term-paste').addEventListener('click', () => {
    pasteIntoConsole().catch(() => printOut('no se pudo pegar.', 'warn'));
  });
  $('#term-copy').addEventListener('click', () => {
    copyConsole().catch(() => toast('no se pudo copiar la salida.', 'err'));
  });
  $('#term-files').addEventListener('click', () => {
    runCommand('files').catch(() => {});
  });
  $('#term-clear').addEventListener('click', () => {
    consoleOut.replaceChildren();
    setTermStatus('listo');
    consoleIn.focus();
  });

  /* ================================ MENÚ ================================ */

  const dlgMenu = $('#dlg-menu');

  async function menuAction(cmd) {
    switch (cmd) {
      case 'new':
        dlgMenu.close();
        openEditor(null);
        break;
      case 'import':
        dlgMenu.close();
        fileImport.click();
        break;
      case 'export':
        dlgMenu.close();
        exportJSON();
        break;
      case 'export-enc':
        dlgMenu.close();
        await exportEncrypted();
        break;
      case 'zip':
        dlgMenu.close();
        exportZip();
        break;
      case 'terminal':
        dlgMenu.close();
        openConsole();
        break;
      case 'theme':
        cycleTheme();
        break;
      case 'smoke':
        cycleSmoke();
        break;
      case 'window':
        toggleMiniWindow();
        break;
      case 'haptics':
        toggleHaptics();
        break;
      case 'lock':
        await toggleLock();
        break;
      case 'share-app':
        dlgMenu.close();
        await shareApp();
        break;
      case 'install':
        dlgMenu.close();
        await promptInstall();
        break;
      case 'update':
        dlgMenu.close();
        if (isNative()) await checkRelease(true);
        else await checkForUpdate(true);
        break;
      case 'stats':
        dlgMenu.close();
        openConsole('stats');
        break;
      case 'help':
        dlgMenu.close();
        openConsole('help');
        break;
      case 'wipe':
        dlgMenu.close();
        await wipeAll();
        break;
      default:
        break;
    }
  }

  /* ============================ INSTALAR / SW =========================== */

  let deferredPrompt = null;
  let refreshing = false;
  let swReg = null;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
  });

  async function promptInstall() {
    if (isNative()) {
      toast('ya estás usando la app nativa: no hace falta instalar nada.');
      return;
    }
    if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) {
      toast('ya estás usando CodeAgenda como app instalada.');
      return;
    }
    if (deferredPrompt) {
      try {
        deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        toast(choice && choice.outcome === 'accepted' ? 'instalando…' : 'instalación cancelada.', choice && choice.outcome === 'accepted' ? 'ok' : 'warn');
      } catch (_) {
        toast('el navegador no permitió abrir el instalador.', 'warn');
      }
      deferredPrompt = null;
      return;
    }
    toast('Para instalar: Android → menú ⋮ → “Instalar app”. iPhone → Compartir → “Añadir a pantalla de inicio”.', 'warn', 9000);
  }

  /* =========================== ACTUALIZACIÓN ============================ */
  // El APK no se actualiza solo: pregunta por version.json y avisa con un panel.
  // La 2.0 instalada no trae este chequeo, así que esa gente tiene que instalar
  // la 2.1 una vez a mano; de ahí en adelante el aviso sale solito.

  const dlgUpdate = $('#dlg-update');
  let lastUpdateTag = '';

  function versionParts(value) {
    return String(value || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  }

  function versionNewer(candidate, current) {
    const a = versionParts(candidate);
    const b = versionParts(current);
    const total = Math.max(a.length, b.length);
    for (let i = 0; i < total; i++) {
      const x = a[i] || 0;
      const y = b[i] || 0;
      if (x > y) return true;
      if (x < y) return false;
    }
    return false;
  }

  async function fetchUpdateInfo(force) {
    if (!force) {
      const raw = lsGet(UPDATE_CACHE_KEY);
      if (raw) {
        try {
          const cached = JSON.parse(raw);
          if (cached && cached.info && Date.now() - (cached.at || 0) < UPDATE_CHECK_MS) {
            return cached.info;
          }
        } catch (_) { /* caché rota: seguimos */ }
      }
    }
    let lastError = null;
    for (const base of UPDATE_INFO_URLS) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const res = await fetch(base + '?t=' + Date.now(), {
          method: 'GET',
          credentials: 'omit',
          cache: 'no-store',
          redirect: 'follow',
          signal: controller.signal
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const info = await res.json();
        const link = String(info && (info.apk || info.page) || '');
        if (!info || !info.version || !/^https:\/\//i.test(link)) {
          throw new Error('respuesta inválida');
        }
        lsSet(UPDATE_CACHE_KEY, JSON.stringify({ at: Date.now(), info: info }));
        return info;
      } catch (err) {
        lastError = err;
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastError || new Error('sin respuesta');
  }

  function markUpdateSeen() {
    if (lastUpdateTag) lsSet(UPDATE_SKIP_KEY, lastUpdateTag);
  }

  function showUpdatePanel(info) {
    if (!dlgUpdate) return;
    lastUpdateTag = String(info.tag || info.version || '');
    $('#u-version').textContent = 'versión ' + String(info.version).replace(/^v/i, '');
    $('#u-current').textContent = 'tenés instalada la ' + APP_VERSION + '.';
    $('#u-notes').textContent = String(info.notes || 'Hay una versión nueva lista para instalar.');
    const page = String(info.page || info.apk || '');
    const apk = String(info.apk || page);
    $('#u-link').textContent = page;
    $('#u-link').dataset.url = page;
    $('#u-download').dataset.apk = apk;
    showSheet(dlgUpdate);
  }

  async function openExternal(url) {
    if (!/^https:\/\//i.test(String(url || ''))) {
      toast('el enlace de descarga no es seguro.', 'warn');
      return;
    }
    if (isNative()) {
      try {
        await nativeCall('CodeAgendaNative', 'openUrl', { url: url });
        return;
      } catch (_) { /* seguimos con el navegador web */ }
    }
    try {
      const win = window.open(url, '_blank', 'noopener');
      if (!win) location.href = url;
    } catch (_) {
      location.href = url;
    }
  }

  async function checkRelease(manual) {
    if (!navigator.onLine) {
      if (manual) toast('no hay internet para revisar.', 'warn');
      return;
    }
    if (manual) toast('buscando actualización…');
    try {
      const info = await fetchUpdateInfo(!!manual);
      if (!versionNewer(info.version, APP_VERSION)) {
        if (manual) toast('ya estás al día: ' + APP_VERSION, 'ok');
        return;
      }
      const tag = String(info.tag || info.version || '');
      if (!manual && lsGet(UPDATE_SKIP_KEY) === tag) return;
      // El aviso automático no interrumpe el editor ni la terminal.
      if (!manual && document.querySelector('dialog[open]')) return;
      showUpdatePanel(info);
    } catch (err) {
      console.warn('[codeagenda] actualización:', err);
      if (manual) toast('no pude revisar la actualización. Probá más tarde.', 'warn');
    }
  }

  function maybeAutoUpdate() {
    if (!isNative() || lockVisible() || !navigator.onLine) return;
    if (document.querySelector('dialog[open]')) return;
    checkRelease(false).catch(() => {});
  }

  if (dlgUpdate) {
    dlgUpdate.addEventListener('close', markUpdateSeen);
    const uDownload = $('#u-download');
    if (uDownload) uDownload.addEventListener('click', () => {
      openExternal(uDownload.dataset.apk || '').catch(() => toast('no pude abrir el navegador.', 'warn'));
    });
    const uPage = $('#u-page');
    if (uPage) uPage.addEventListener('click', () => {
      const url = $('#u-link') && $('#u-link').dataset.url;
      openExternal(url || '').catch(() => toast('no pude abrir el navegador.', 'warn'));
    });
    const uCopy = $('#u-copy');
    if (uCopy) uCopy.addEventListener('click', async () => {
      const url = ($('#u-link') && $('#u-link').dataset.url) || ($('#u-download') && $('#u-download').dataset.apk) || '';
      const ok = await copyText(url);
      toast(ok ? 'enlace copiado.' : 'no pude copiar el enlace.', ok ? 'ok' : 'err');
    });
  }

  /* ======================= ACTUALIZACIÓN DE LA WEB ====================== */

  function showUpdateBar() {
    const bar = $('#update-bar');
    if (bar) bar.hidden = false;
  }

  async function checkForUpdate(manual) {
    if (!swReg) {
      if (manual) toast('el service worker no está activo (¿file:// o HTTP?).', 'warn', 6000);
      return;
    }
    if (swReg.waiting) {
      showUpdateBar();
      if (manual) toast('hay una actualización lista. Tocá “actualizar”.', 'warn');
      return;
    }
    try {
      await swReg.update();
      if (manual) toast('buscando actualización…');
    } catch (_) {
      if (manual) toast('no se pudo buscar actualización.', 'err');
    }
  }

  async function initSW() {
    if (isNative()) return; // el APK trae los assets adentro: no hay SW
    if (!('serviceWorker' in navigator) || !navigator.serviceWorker ||
        typeof navigator.serviceWorker.register !== 'function' ||
        !/^https?:$/.test(location.protocol)) return;
    try {
      swReg = await navigator.serviceWorker.register('sw.js', { scope: './', updateViaCache: 'none' });
      if (swReg.waiting && navigator.serviceWorker.controller) showUpdateBar();

      swReg.addEventListener('updatefound', () => {
        const worker = swReg.installing;
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) showUpdateBar();
        });
      });

      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshing) return;
        refreshing = true;
        location.reload();
      });
    } catch (err) {
      console.warn('SW:', err);
    }
  }

  /* =========================== SHARE / FILES =========================== */

  async function consumeShared() {
    if (isNative()) return;
    if (!('caches' in window)) return;
    try {
      const cache = await caches.open(SHARED_CACHE);
      const key = new URL(SHARED_KEY, location.href).href;
      const res = await cache.match(key);
      if (!res) return;
      await cache.delete(key);

      const payload = await res.json();
      const title = String(payload && payload.title ? payload.title : 'compartido').slice(0, 120);
      const code = String((payload && (payload.code || payload.text || payload.url)) || '');
      if (!code.trim()) return;

      addImportedBlock(title, code);
      persist();
      render();
      beep('ok');
      toast('contenido compartido agregado: ' + title);
    } catch (err) {
      console.warn('share:', err);
    }
  }

  function initLaunchQueue() {
    if (isNative()) return;
    try {
      if (!('launchQueue' in window)) return;
      if (typeof LaunchParams === 'undefined' || !('files' in LaunchParams.prototype)) return;
      window.launchQueue.setConsumer(async (params) => {
        if (!params || !params.files || !params.files.length) return;
        await importFiles(params.files);
      });
    } catch (_) { /* noop */ }
  }

  /* ============================ APK / NATIVO ============================ */

  let lockBusy = false;
  let lastHiddenAt = 0;
  let remindId = null;
  const dlgRemind = $('#dlg-remind');

  function lockVisible() {
    const el = $('#lock');
    return !!(el && !el.hidden);
  }

  async function biometricReady() {
    try {
      const res = await nativeCall('CodeAgendaNative', 'biometricAvailable');
      return !!(res && res.available);
    } catch (_) {
      return false;
    }
  }

  async function requestUnlock() {
    try {
      await nativeCall('CodeAgendaNative', 'authenticate', {
        title: 'CodeAgenda',
        subtitle: 'Desbloqueá para ver tus bloques',
        cancel: 'Cancelar'
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  async function lockNow() {
    if (!isNative() || !settings.lock || lockBusy) return;
    const el = $('#lock');
    if (!el) return;

    const ready = await biometricReady();
    if (!ready) {
      settings.lock = false;
      persistSettings();
      applySettings();
      toast('bloqueo desactivado: no hay huella/rostro disponible.', 'warn', 8000);
      return;
    }

    lockBusy = true;
    el.hidden = false;
    const msg = $('#lock-msg');
    if (msg) msg.textContent = 'Confirmá tu identidad para ver tus bloques.';

    try {
      const ok = await requestUnlock();
      if (ok) {
        el.hidden = true;
        beep('ok');
        setTimeout(maybeAutoUpdate, 1200);
      } else if (msg) {
        msg.textContent = 'No se pudo verificar. Probá de nuevo.';
      }
    } finally {
      lockBusy = false;
    }
  }

  async function toggleLock() {
    if (!isNative()) {
      toast('el bloqueo biométrico solo funciona en el APK.', 'warn', 6000);
      return;
    }
    if (!(await biometricReady())) {
      toast('Este dispositivo no tiene huella/rostro configurado. Configuralo en Ajustes de Android.', 'warn', 9000);
      return;
    }

    const ok = await requestUnlock();
    if (!ok) return;

    settings.lock = !settings.lock;
    persistSettings();
    applySettings();
    haptic('ok');
    toast('bloqueo biométrico: ' + (settings.lock ? 'on' : 'off'));
  }

  async function ensureNotificationPermission() {
    const LN = nativePlugin('LocalNotifications');
    if (!LN) return false;
    try {
      if (typeof LN.checkPermissions === 'function') {
        const current = await LN.checkPermissions();
        if (current && current.display === 'granted') return true;
      }
      if (typeof LN.requestPermissions === 'function') {
        const asked = await LN.requestPermissions();
        return !!(asked && asked.display === 'granted');
      }
    } catch (_) { /* noop */ }
    return false;
  }

  async function scheduleReminder(block, minutes) {
    if (!isNative() || !block) return;
    if (!(await ensureNotificationPermission())) {
      toast('Permití las notificaciones para usar recordatorios.', 'warn', 8000);
      return;
    }

    const when = new Date(Date.now() + Math.max(1, minutes) * 60000);
    try {
      await nativeCall('LocalNotifications', 'schedule', {
        notifications: [{
          id: Math.floor(Math.random() * 2147483000) + 1,
          title: 'CodeAgenda · recordatorio',
          body: 'Abrí para revisar: ' + fileNameFor(block),
          schedule: { at: when, allowWhileIdle: true },
          smallIcon: 'ic_stat_codeagenda',
          iconColor: '#ffffff',
          extra: { blockId: block.id }
        }]
      });
      haptic('ok');
      toast('recordatorio para ' + fileNameFor(block) + ' en ' + minutes + ' min.');
    } catch (err) {
      console.warn('[codeagenda] notificación:', err);
      toast('no se pudo programar el recordatorio.', 'err');
    }
  }

  function initNativeReminders() {
    const LN = nativePlugin('LocalNotifications');
    if (!LN) return;
    nativeListener(LN, 'localNotificationActionPerformed', (event) => {
      const extra = event && event.notification && event.notification.extra;
      const id = extra && extra.blockId;
      if (!id) return;
      const block = findBlock(String(id));
      if (block) {
        finishBoot();
        openViewer(block);
      }
    });
  }

  async function consumeNativeShared() {
    if (!isNative()) return;
    try {
      const res = await nativeCall('CodeAgendaNative', 'consumeShared');
      const items = (res && res.items) || [];
      let added = 0;
      let skipped = 0;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (!item) { skipped++; continue; }
        const text = item.text == null ? '' : String(item.text);
        if (!text.trim()) { skipped++; continue; }
        const name = item.name || (item.type === 'text' ? 'compartido.txt' : 'archivo.txt');
        if (addImportedBlock(name, text)) added++;
        else skipped++;
      }

      if (added) {
        persist();
        render();
        beep('ok');
        toast('compartido con CodeAgenda: ' + added + ' bloque(s)' + (skipped ? ' · ' + skipped + ' omitido(s)' : ''));
      } else if (skipped && state.blocks.length < MAX_BLOCKS) {
        toast('no se pudo importar lo compartido (¿archivo binario o vacío?).', 'warn', 7000);
      }
    } catch (err) {
      console.warn('[codeagenda] compartido nativo:', err);
    }
  }

  function initNative() {
    if (!isNative()) return;
    document.body.classList.add('native');

    // Elementos exclusivos del APK.
    $$('.native-only').forEach((el) => { el.hidden = false; });
    const installItem = $('#menu-install');
    if (installItem) installItem.hidden = true;
    const pill = $('#conn-pill');
    if (pill) pill.textContent = 'apk';

    syncNativeChrome();

    const App = nativePlugin('App');
    if (App) {
      nativeListener(App, 'backButton', () => {
        const open = Array.from(document.querySelectorAll('dialog[open]')).pop();
        if (open) { open.close(); return; }
        if (lockVisible()) {
          if (typeof App.exitApp === 'function') App.exitApp();
          return;
        }
        if (typeof App.minimizeApp === 'function') App.minimizeApp();
        else if (typeof App.exitApp === 'function') App.exitApp();
      });

      nativeListener(App, 'appStateChange', (info) => {
        const active = !!(info && info.isActive);
        if (!active) {
          lastHiddenAt = Date.now();
          try { if (state.blocks.length) persist(true); } catch (_) { /* noop */ }
          return;
        }
        if (settings.lock && lastHiddenAt && Date.now() - lastHiddenAt > 30000) lockNow();
      });
    }

    const Native = nativePlugin('CodeAgendaNative');
    nativeListener(Native, 'shared', () => { consumeNativeShared(); });

    initNativeReminders();
    consumeNativeShared();
    lockNow();
    // Damos tiempo a que termine el arranque y revisamos una vez cada 6 horas.
    setTimeout(maybeAutoUpdate, 3000);
  }

  /* ============================== DIAGNÓSTICO =========================== */

  function initDiagnostics() {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      navigator.storage.persist().catch(() => {});
    }
    window.addEventListener('online', () => {
      updateStats();
      toast('conexión recuperada.');
    });
    window.addEventListener('offline', () => {
      updateStats();
      toast('sin conexión. Todo sigue funcionando local.', 'warn');
    });
  }

  /* ================================ BOOT ================================ */

  const bootEl = $('#boot');
  const BOOT_LINES = [
    ['[ok]', 'cargando tus cosas', 'ok'],
    ['[ok]', 'humo listo', 'ok'],
    ['[ok]', 'terminal lista', 'ok']
  ];

  function finishBoot() {
    if (!bootEl || bootEl.classList.contains('gone')) return;
    bootEl.classList.add('gone');
    setTimeout(() => { if (bootEl.parentNode) bootEl.remove(); }, 700);
  }

  function runBoot() {
    if (!bootEl) return;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const log = $('#boot-log');
    const skip = $('#boot-skip');

    if (skip) skip.addEventListener('click', finishBoot);
    if (reduce) { finishBoot(); return; }

    let i = 0;
    const timer = setInterval(() => {
      if (i >= BOOT_LINES.length) {
        clearInterval(timer);
        setTimeout(finishBoot, 260);
        return;
      }
      const item = BOOT_LINES[i++];
      if (!log) return;
      // Tres líneas y ya: no queremos tener a nadie esperando el show.
      const line = document.createElement('div');
      line.className = 'boot-line';
      const tag = document.createElement('span');
      tag.className = item[2];
      tag.textContent = item[0] + ' ';
      const text = document.createElement('span');
      text.textContent = item[1];
      line.appendChild(tag);
      line.appendChild(text);
      log.appendChild(line);
    }, 170);

    setTimeout(finishBoot, 1250);
  }

  /* ============================== EVENTOS =============================== */

  function bindUI() {
    $('#btn-new').addEventListener('click', () => { beep('tick'); openEditor(null); });
    $('#btn-empty-new').addEventListener('click', () => { beep('tick'); openEditor(null); });
    $('#btn-empty-import').addEventListener('click', () => fileImport.click());
    $('#btn-empty-clear').addEventListener('click', () => { beep('tick'); clearFilters(); });
    $('#btn-empty-terminal').addEventListener('click', () => { beep('tick'); openConsole(); });
    $('#btn-console').addEventListener('click', () => { beep('tick'); openConsole(); });
    $('#btn-menu').addEventListener('click', () => { beep('tick'); showSheet(dlgMenu); });
    $('#btn-window').addEventListener('click', () => toggleMiniWindow());
    $('#btn-theme').addEventListener('click', () => toggleTheme());

    $('#btn-update').addEventListener('click', () => {
      if (swReg && swReg.waiting) swReg.waiting.postMessage({ type: 'SKIP_WAITING' });
      else checkForUpdate(true);
    });
    $('#btn-update-x').addEventListener('click', () => { $('#update-bar').hidden = true; });

    searchEl.addEventListener('input', debounce(() => {
      state.query = searchEl.value;
      state.limit = PAGE;
      render();
    }, 140));

    sortEl.addEventListener('change', () => {
      state.sort = sortEl.value;
      state.limit = PAGE;
      render();
    });

    chipsEl.addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      state.lang = chip.dataset.lang || 'all';
      state.limit = PAGE;
      beep('tick');
      render();
    });

    blocksEl.addEventListener('click', (e) => {
      const tag = e.target.closest('.tag');
      if (tag) {
        state.query = tag.dataset.tag || '';
        state.lang = 'all';
        state.limit = PAGE;
        searchEl.value = state.query;
        render();
        return;
      }

      const actionEl = e.target.closest('[data-action]');
      if (!actionEl) return;
      const card = actionEl.closest('.card');
      if (!card) return;
      const block = findBlock(card.dataset.id);
      if (!block) return;

      const action = actionEl.dataset.action;
      if (action === 'pin') {
        block.pinned = !block.pinned;
        block.updatedAt = now();
        persist();
        render();
        beep('tick');
      } else if (action === 'edit') {
        beep('tick');
        openEditor(block);
      } else if (action === 'copy') {
        copyBlock(block);
      } else if (action === 'download') {
        downloadBlock(block);
      } else if (action === 'duplicate') {
        duplicateBlock(block);
      } else if (action === 'delete') {
        beep('tick');
        deleteBlock(block);
      } else if (action === 'open') {
        openViewer(block);
      }
    });

    loadMoreEl.addEventListener('click', () => {
      state.limit += PAGE;
      render();
    });

    // Editor
    formEditor.addEventListener('submit', (e) => { e.preventDefault(); saveEditor(); });
    fCode.addEventListener('input', updateEditorCount);
    fExt.addEventListener('input', updateEditorCount);
    fExt.addEventListener('blur', () => { fExt.value = normalizeExt(fExt.value); updateEditorCount(); });
    fTitle.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); fCode.focus(); }
    });
    const pasteBtn = $('#f-paste');
    if (pasteBtn) {
      pasteBtn.addEventListener('click', async () => {
        const text = await readClipboard();
        if (!text) { toast('no pude leer el portapapeles.', 'warn'); return; }
        try {
          fCode.setRangeText(text, fCode.selectionStart, fCode.selectionEnd, 'end');
        } catch (_) {
          fCode.value += text;
        }
        fCode.focus();
        updateEditorCount();
      });
    }
    fCode.addEventListener('keydown', (e) => {
      if (e.key === 'Tab' && !e.shiftKey) {
        e.preventDefault();
        try { fCode.setRangeText('  ', fCode.selectionStart, fCode.selectionEnd, 'end'); } catch (_) { fCode.value += '  '; }
        updateEditorCount();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        formEditor.requestSubmit();
      }
    });
    dlgEditor.addEventListener('close', () => {
      state.editingId = null;
      editorError('');
    });

    // Visor
    $('#v-copy').addEventListener('click', () => {
      const block = findBlock(state.viewerId);
      if (block) copyBlock(block);
    });
    $('#v-download').addEventListener('click', () => {
      const block = findBlock(state.viewerId);
      if (block) downloadBlock(block);
    });
    const vShare = $('#v-share');
    if (vShare) vShare.addEventListener('click', () => {
      const block = findBlock(state.viewerId);
      if (block) shareBlock(block);
    });
    const vRemind = $('#v-remind');
    if (vRemind) vRemind.addEventListener('click', () => {
      const block = findBlock(state.viewerId);
      if (!block || !dlgRemind) return;
      remindId = block.id;
      const body = $('#r-body');
      if (body) body.textContent = 'Programar un aviso para “' + fileNameFor(block) + '”.';
      showSheet(dlgRemind);
    });
    const rGo = $('#r-go');
    if (rGo) rGo.addEventListener('click', () => {
      const block = findBlock(remindId);
      const minutes = Number($('#r-min') ? $('#r-min').value : 15) || 15;
      if (dlgRemind) dlgRemind.close();
      if (block) scheduleReminder(block, minutes);
    });
    const lockRetry = $('#lock-retry');
    if (lockRetry) lockRetry.addEventListener('click', () => { lockNow(); });
    const lockExit = $('#lock-exit');
    if (lockExit) lockExit.addEventListener('click', () => {
      const App = nativePlugin('App');
      try {
        if (App && typeof App.exitApp === 'function') App.exitApp();
      } catch (_) { /* noop */ }
    });
    $('#v-edit').addEventListener('click', () => {
      const block = findBlock(state.viewerId);
      if (!block) return;
      dlgViewer.close();
      openEditor(block);
    });

    // Confirm
    $('#c-yes').addEventListener('click', () => {
      const resolve = confirmResolve;
      confirmResolve = null;
      dlgConfirm.close();
      if (resolve) resolve(true);
    });
    $('#c-no').addEventListener('click', () => dlgConfirm.close());
    dlgConfirm.addEventListener('close', () => {
      if (!confirmResolve) return;
      const resolve = confirmResolve;
      confirmResolve = null;
      resolve(false);
    });

    // Passphrase
    passForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const pass = $('#p-pass').value;
      if (pass.length < passConfig.min) {
        passError('La contraseña necesita al menos ' + passConfig.min + ' caracteres.');
        return;
      }
      if (passConfig.confirm && pass !== $('#p-pass2').value) {
        passError('Las contraseñas no coinciden.');
        return;
      }
      const resolve = passResolve;
      passResolve = null;
      dlgPass.close();
      if (resolve) resolve(pass);
    });
    dlgPass.addEventListener('close', () => {
      if (!passResolve) return;
      const resolve = passResolve;
      passResolve = null;
      resolve(null);
    });

    // Menú
    dlgMenu.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cmd]');
      if (!btn) return;
      menuAction(btn.dataset.cmd).catch((err) => {
        console.error(err);
        toast(err && err.message ? err.message : 'error al ejecutar la acción.', 'err');
      });
    });

    // Import
    fileImport.addEventListener('change', () => {
      const files = fileImport.files;
      fileImport.value = '';
      importFiles(files);
    });

    // Atajos globales
    document.addEventListener('keydown', (e) => {
      const meta = e.ctrlKey || e.metaKey;

      if (meta && (e.key || '').toLowerCase() === 'k') {
        const openDlg = document.querySelector('dialog[open]');
        if (openDlg && openDlg.id !== 'dlg-console') {
          if (openDlg.id === 'dlg-editor' && (fTitle.value.trim() || fCode.value.trim())) {
            toast('Terminá o cancelá la edición antes de abrir la consola.', 'warn');
          }
          return;
        }
        e.preventDefault();
        openConsole();
        return;
      }

      if (meta && (e.key || '').toLowerCase() === 's') {
        if (dlgEditor.open) { e.preventDefault(); formEditor.requestSubmit(); }
        return;
      }

      if (e.key === 'Escape' && dlgEditor.open) {
        // El cierre nativo ya funciona; evitamos que se propague al resto.
        return;
      }

      const anyDialog = !!document.querySelector('dialog[open]');
      if (!anyDialog && !isTyping(e.target)) {
        if (e.key === '/') { e.preventDefault(); searchEl.focus(); }
        else if ((e.key || '').toLowerCase() === 'n') { e.preventDefault(); beep('tick'); openEditor(null); }
        else if ((e.key || '').toLowerCase() === 'w') { e.preventDefault(); toggleMiniWindow(); }
        else if (e.key === '?') { e.preventDefault(); openConsole('help'); }
      }
    });

    // Drag & drop de archivos
    let dragDepth = 0;
    window.addEventListener('dragenter', (e) => {
      if (!e.dataTransfer || Array.from(e.dataTransfer.types || []).indexOf('Files') === -1) return;
      dragDepth++;
      document.body.classList.add('drag-over');
    });
    window.addEventListener('dragover', (e) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf('Files') !== -1) e.preventDefault();
    });
    window.addEventListener('dragleave', () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) document.body.classList.remove('drag-over');
    });
    window.addEventListener('drop', (e) => {
      if (!e.dataTransfer) return;
      const hasFiles = Array.from(e.dataTransfer.types || []).indexOf('Files') !== -1;
      if (!hasFiles) return; // dejar pasar texto arrastrado al editor
      e.preventDefault();
      dragDepth = 0;
      document.body.classList.remove('drag-over');
      if (e.dataTransfer.files && e.dataTransfer.files.length) importFiles(e.dataTransfer.files);
    });
  }

  /* ================================ INIT ================================ */

  function init() {
    try {
      settings = loadSettings();
      applySettings();

      state.blocks = loadBlocks();
      try { state.storeBytes = JSON.stringify(state.blocks).length; } catch (_) { state.storeBytes = 0; }
      // Guarda la migración una sola vez.
      if (state.blocks.length && lsGet(STORE_KEY) === null) persist(true);

      bindUI();
      render();
      runBoot();
      initSW();
      initLaunchQueue();
      initNative();
      initDiagnostics();

      if (state.loadWarning) toast(state.loadWarning, 'err', 10000);

      const params = new URLSearchParams(location.search);
      const cleanUrl = () => {
        try { history.replaceState(null, '', location.pathname); } catch (_) { /* noop */ }
      };

      if (params.get('shared') === '1') {
        consumeShared().finally(cleanUrl);
      } else if (params.get('action') === 'new') {
        openEditor(null);
        cleanUrl();
      } else if (params.get('action') === 'terminal') {
        openConsole();
        cleanUrl();
      }

      // Si el archivo se abrió desde el sistema, launchQueue se encarga.
    } catch (err) {
      console.error('[codeagenda] fallo de inicio:', err);
      finishBoot();
      toast('No se pudo iniciar del todo. Recargá; si sigue, exportá el almacenamiento desde otro navegador.', 'err', 12000);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  // Diagnóstico silencioso: nunca romper la UI por un error aislado.
  window.addEventListener('error', (event) => {
    console.error('[codeagenda]', event.error || event.message);
    try { finishBoot(); } catch (_) { /* noop */ }
  });
  window.addEventListener('unhandledrejection', (event) => {
    console.error('[codeagenda] promesa rechazada:', event.reason);
  });
})();
