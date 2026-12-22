/* 自健 FitSelf v2.7 · 主程序（纯原生 JS，无框架依赖，离线可用）
 * 界面仿华为运动健康：首页三环 / 运动（计划+动作库+户外跑）/ 数据（周统计+热力图+体重）/ 我的（勋章+设置+更新）
 */
(function () {
  'use strict';

  /* ======================= 常量与状态 ======================= */
  var LS = {
    ex: 'fss_exercises_v1', dv: 'fss_data_version', plans: 'fss_plans_v1', logs: 'fss_logs_v1',
    set: 'fss_settings_v1', last: 'fss_last_plan_v1', body: 'fss_body_v1', upd: 'fss_update_log_v1'
  };
  var BUNDLED_DATA_VERSION = 1;
  var APP_VERSION_FALLBACK = '2.8.1';
  // 更新源：GitHub raw 优先；连不上时自动回退到 jsDelivr 镜像（安哥拉等网络访问 raw 不稳时用）
  var UPDATE_SOURCES = [
    { name: 'GitHub raw', base: 'https://raw.githubusercontent.com/zfdtyjx/fit-self-app/main/static/' },
    { name: 'jsDelivr CDN', base: 'https://cdn.jsdelivr.net/gh/zfdtyjx/fit-self-app@main/static/' },
    { name: 'jsDelivr Fastly', base: 'https://fastly.jsdelivr.net/gh/zfdtyjx/fit-self-app@main/static/' },
    { name: 'jsDelivr Gcore', base: 'https://gcore.jsdelivr.net/gh/zfdtyjx/fit-self-app@main/static/' }
  ];
  var UPDATE_BASE = UPDATE_SOURCES[0].base;
  var AI_COACH_NAME = '小健';
  var REPO_URL = 'https://github.com/zfdtyjx/fit-self-app';
  var STYLE_NAMES = { warmup: '热身激活', strength: '力量训练', hiit: 'HIIT 燃脂', stretch: '拉伸放松', run: '跑步配乐', local: '本地音乐' };
  var STYLE_SHORT = { warmup: '热身', strength: '力量', hiit: 'HIIT', stretch: '拉伸', run: '跑步', local: '自选' };
  var STYLE_META = {
    warmup: { ch: '热', name: '热身激活' }, strength: { ch: '力', name: '力量训练' },
    hiit: { ch: 'HIIT', name: 'HIIT 燃脂' }, stretch: { ch: '伸', name: '拉伸放松' }, run: { ch: '跑', name: '跑步配乐' }, local: { ch: '乐', name: '本地音乐' }
  };
  // 消耗估算用的 MET 值（运动当量，强度越高 MET 越大；按 MET × 体重kg × 小时 估算千卡）
  var STYLE_MET = { warmup: 4.0, strength: 5.0, hiit: 8.0, stretch: 2.3, run: 7.0, local: 5.0 };
  var MODE_NAMES = { music: '纯音乐', both: '音乐+节拍', beat: '节拍器', off: '静音' };
  var STYLE_CYCLE = ['warmup', 'strength', 'hiit', 'stretch'];
  var STYLES_BPM = { warmup: 100, strength: 120, hiit: 148, stretch: 72 };
  var GROUP_CHARS = { '胸': '胸', '背': '背', '腿': '腿', '肩': '肩', '手臂': '臂', '核心': '核', '有氧': '氧', '拉伸': '拉' };
  var GROUP_ORDER = ['胸', '背', '腿', '肩', '手臂', '核心', '有氧', '拉伸'];
  var EQUIPS = ['全部', '徒手', '哑铃', '杠铃', '器械', '绳索', '其他'];
  var DEFAULT_SETTINGS = {
    style: 'plan', mode: 'both', bpm: 120, volume: 0.8, musicVol: 0.5, beatVol: 0.55,
    follow: true, tempo: 'normal', cues: true, vibrate: true, autoRest: true, keepOn: true, aiDemo: true, aiVoice: true, breathCue: true, notifyDone: true, musicName: '', musicSize: 0, cadenceMusic: true,
    sitOn: true, sitInterval: 60, sitQuietStart: 22, sitQuietEnd: 8, metBpm: 120,
    nickname: '自健', height: 180, weight: 91, dailyMin: 30, dailyKcal: 300, dailySets: 15, restDefault: 60
  };
  /* v2.3.1 训练节奏：次数型动作“跟拍计数”的最慢间隔（秒），避免节拍太快导致 1 组几秒就数完 */
  var TEMPO_MODES = {
    slow: { name: '慢速', sec: 3.2 },
    normal: { name: '标准', sec: 2.2 },
    fast: { name: '快速', sec: 1.5 }
  };
  var TEMPO_AI_T = { slow: 1.5, normal: 1, fast: 0.8 };
  function tempoInfo() { return TEMPO_MODES[state.settings && state.settings.tempo] || TEMPO_MODES.normal; }
  function tempoBpr(bpm, baseBpr) { var t = tempoInfo(), b = Math.max(60, Math.min(180, +bpm || 110)); var need = Math.ceil((t.sec * b) / 60 - 1e-6); return Math.max(1, +baseBpr || 1, need); }
  function tempoRepSec(bpr, bpm) { return Math.round(bpr * 60 / Math.max(60, Math.min(180, +bpm || 110)) * 10) / 10; }
  function applyTempoVisual() { try { document.documentElement.style.setProperty('--ai-t', String((TEMPO_AI_T[state.settings.tempo] || 1))); } catch (e) {} }
  /* v2.4.0 步频自动配乐：户外跑/健走时把配乐 BPM 对齐到当前步频（每分钟步数）
   * 跑步步频 130–195、健走 80–145；本地音乐没有原曲 BPM 信息，按基准步频（跑 165 / 走 115）做 0.85–1.15 倍保调变速，只是贴近步频，不是精确对齐 */
  var CADENCE_RANGE = { run: { min: 130, max: 195, base: 165 }, walk: { min: 80, max: 145, base: 115 } };
  function cadenceRange(mode) { return CADENCE_RANGE[mode] || CADENCE_RANGE.run; }
  function cadenceTarget(spm, mode) { var r = cadenceRange(mode); return Math.max(r.min, Math.min(r.max, Math.round(spm))); }
  function cadenceRatio(target, mode) { var r = cadenceRange(mode); return Math.max(0.85, Math.min(1.15, Math.round((target / r.base) * 100) / 100)); }
  var Bridge = window.FitApp || {};
  (function () {
    var fb = {
      getVersionName: function () { return APP_VERSION_FALLBACK; }, getVersionCode: function () { return 12; },
      getLiteInfo: function () { return '{"supported":false,"nativeBaseline":0,"active":false}'; },
      downloadAppLite: function () { toast('请在手机 App 内使用轻量更新'); }, reloadApp: function () { location.reload(); },
      openUrl: function (u) { window.open(u, '_blank'); }, vibrate: function () {},
      setKeepScreenOn: function () {}, downloadAndInstall: function () { toast('请在手机 App 内使用一键更新'); },
      installPending: function () {}, speak: function () {}, stopSpeak: function () {},
      getPermissionStatus: function () { return ''; }, requestPermission: function () {},
      openAppSettings: function () {}, getSteps: function () { return -1; }, notifyDone: function () {},
      setSitReminder: function () {}, setSitMuted: function () {}, getSitInfo: function () { return '{"supported":false}'; }, sitTest: function () { toast('请在手机 App 内接收久坐提醒'); }
    };
    for (var k in fb) { if (typeof Bridge[k] !== 'function') Bridge[k] = fb[k]; }
  })();

  var state = {
    exercises: [], plans: [], logs: [], body: [], settings: {}, dataVersion: BUNDLED_DATA_VERSION,
    appVersion: APP_VERSION_FALLBACK, nativeVersion: APP_VERSION_FALLBACK, nativeCode: 12, nativeBaseline: 0,
    liteActive: false, liteBase: APP_VERSION_FALLBACK, liteSize: 0,
    tab: 'home', sportSeg: 'plans', remote: null, update: null, updateLite: null, forceFull: false, checking: false, lastCheck: 0,
    install: null, dataNote: false, exFrame: 0, editing: null, sheet: null, pickerQ: '', logOpen: null,
    updateError: '', updateSource: '', lastCheckOk: false, dataError: '', lastPatchCount: 0, demoRefreshing: false,
    updateModal: null, promptedKey: '', lwInfo: null, checkStage: '', checkPromise: null, lastCheckBytes: 0, lastCheckMs: 0,
    perms: {}, steps: { ok: false, raw: -1, today: 0 }
  };
  var LIB = { q: '', group: '全部', equip: '全部' };

  /* ======================= 工具函数 ======================= */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function fmtClock(sec) {
    sec = Math.max(0, Math.floor(sec));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return h > 0 ? h + ':' + pad2(m) + ':' + pad2(s) : pad2(m) + ':' + pad2(s);
  }
  function fmtMin(sec) { var m = Math.round(sec / 60); return m >= 60 ? (Math.floor(m / 60) + ' 小时 ' + (m % 60) + ' 分') : (m + ' 分钟'); }
  function dayKey(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function fmtDate(ts) { var d = new Date(ts); return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function fmtShort(ts) { var d = new Date(ts); return (d.getMonth() + 1) + '月' + d.getDate() + '日'; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function clampInt(v, min, max, dft) { var n = parseInt(v, 10); if (isNaN(n)) n = dft; return Math.max(min, Math.min(max, n)); }
  function clampNum(v, min, max, dft) { var n = parseFloat(v); if (isNaN(n)) n = dft; return Math.round(Math.max(min, Math.min(max, n)) * 10) / 10; }
  function cmpVer(a, b) {
    var pa = String(a || '0').split(/[.\-+]/).map(function (x) { return parseInt(x, 10) || 0; });
    var pb = String(b || '0').split(/[.\-+]/).map(function (x) { return parseInt(x, 10) || 0; });
    for (var i = 0; i < Math.max(pa.length, pb.length); i++) { var d = (pa[i] || 0) - (pb[i] || 0); if (d) return d > 0 ? 1 : -1; }
    return 0;
  }
  var toastTimer = null;
  function toast(msg, ms) {
    var t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, ms || 2200);
  }
  function vibrate(ms) { try { if (state.settings.vibrate) Bridge.vibrate(ms); } catch (e) {} }
  function vibrateForce(ms) { try { Bridge.vibrate(ms); } catch (e) {} }
  /* ======================= 权限与计步（原生桥接） ======================= */
  var PERM_LABELS = { location: '定位', activity: '运动与健身（计步）', notification: '通知' };
  function readPerms() {
    try {
      var raw = Bridge.getPermissionStatus ? Bridge.getPermissionStatus() : '';
      if (raw) { var o = JSON.parse(raw); if (o && typeof o === 'object') return o; }
    } catch (e) {}
    return {};
  }
  function refreshPermsState() { state.perms = readPerms(); }
  function permGranted(name) { var p = state.perms || {}; return p[name] === 'granted'; }
  function askPerm(name) {
    if (window.FitApp && Bridge.requestPermission) { try { Bridge.requestPermission(name); return; } catch (e) {} }
    toast('请在手机 App 内开启“' + (PERM_LABELS[name] || name) + '”权限');
  }
  // 计步：传感器给的是开机以来的累计步数，这里按天存一个起点基准，算出今日步数
  function refreshSteps() {
    var raw = -1;
    try { raw = +Bridge.getSteps(); } catch (e) { raw = -1; }
    if (!(raw >= 0)) { state.steps = { ok: false, raw: raw, today: 0 }; return; }
    var today = dayKey(new Date()), store = null;
    try { store = JSON.parse(localStorage.getItem('fss_step_v1') || 'null'); } catch (e0) { store = null; }
    if (!store || store.day !== today || raw < (+store.base || 0)) store = { day: today, base: raw };
    store.last = raw;
    try { localStorage.setItem('fss_step_v1', JSON.stringify(store)); } catch (e1) {}
    state.steps = { ok: true, raw: raw, today: Math.max(0, Math.round(raw - (+store.base || 0))) };
  }
  function saveEx() { localStorage.setItem(LS.ex, JSON.stringify(state.exercises)); localStorage.setItem(LS.dv, String(state.dataVersion)); }
  function savePlans() { localStorage.setItem(LS.plans, JSON.stringify(state.plans)); }
  function saveLogs() { localStorage.setItem(LS.logs, JSON.stringify(state.logs)); }
  function saveSettings() { localStorage.setItem(LS.set, JSON.stringify(state.settings)); }
  function saveBody() { localStorage.setItem(LS.body, JSON.stringify(state.body)); }
  function fetchJSON(url, timeoutMs) {
    timeoutMs = timeoutMs || 8000;
    return new Promise(function (resolve, reject) {
      var done = false, ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      var timer = setTimeout(function () {
        if (done) return; done = true;
        if (ctrl) { try { ctrl.abort(); } catch (e) {} }
        reject(new Error('请求超时 ' + Math.round(timeoutMs / 1000) + ' 秒'));
      }, timeoutMs);
      var opts = { cache: 'no-store' };
      if (ctrl) opts.signal = ctrl.signal;
      fetch(url + (url.indexOf('?') >= 0 ? '&' : '?') + 't=' + Date.now(), opts).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).then(function (j) {
        if (done) return; done = true; clearTimeout(timer); resolve(j);
      }).catch(function (e) {
        if (done) return; done = true; clearTimeout(timer);
        reject(new Error(e && e.name === 'AbortError' ? '请求超时' : (e && e.message || String(e))));
      });
    });
  }
  // 拉取 JSON 同时记录下载字节数（用于展示“轻量更新只下载了 xx KB”）
  function fetchJSONMeta(url, timeoutMs) {
    timeoutMs = timeoutMs || 8000;
    return new Promise(function (resolve, reject) {
      var done = false, ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      var timer = setTimeout(function () {
        if (done) return; done = true;
        if (ctrl) { try { ctrl.abort(); } catch (e) {} }
        reject(new Error('请求超时 ' + Math.round(timeoutMs / 1000) + ' 秒'));
      }, timeoutMs);
      var opts = { cache: 'no-store' };
      if (ctrl) opts.signal = ctrl.signal;
      fetch(url + (url.indexOf('?') >= 0 ? '&' : '?') + 't=' + Date.now(), opts).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
      }).then(function (txt) {
        if (done) return; done = true; clearTimeout(timer);
        var data; try { data = JSON.parse(txt); } catch (e) { reject(new Error('返回内容不是 JSON')); return; }
        var bytes = txt.length;
        try { if (typeof TextEncoder !== 'undefined') bytes = new TextEncoder().encode(txt).length; } catch (e2) {}
        resolve({ data: data, bytes: bytes });
      }).catch(function (e) {
        if (done) return; done = true; clearTimeout(timer);
        reject(new Error(e && e.name === 'AbortError' ? '请求超时' : (e && e.message || String(e))));
      });
    });
  }
  // 依次尝试多个更新源（raw 优先，失败自动切 jsDelivr 镜像），避免单一源被网络卡住；onTry 用于实时显示正在连接哪个源
  function fetchFromSources(relPath, timeoutMs, onTry) {
    var i = 0, errs = [];
    function next() {
      if (i >= UPDATE_SOURCES.length) return Promise.reject(new Error(errs.join('；') || '全部更新源不可用'));
      var src = UPDATE_SOURCES[i++];
      if (typeof onTry === 'function') { try { onTry(src.name, i); } catch (e0) {} }
      return fetchJSONMeta(src.base + relPath, timeoutMs).then(function (r) {
        return { data: r.data, bytes: r.bytes, source: src.name, base: src.base };
      }).catch(function (e) {
        errs.push(src.name + ' ' + (e.message || e));
        return next();
      });
    }
    return next();
  }
  function exOf(id) { for (var i = 0; i < state.exercises.length; i++) if (state.exercises[i].id === id) return state.exercises[i]; return null; }
  function planOf(id) { for (var i = 0; i < state.plans.length; i++) if (state.plans[i].id === id) return state.plans[i]; return null; }
  function styleMeta(s) { return STYLE_META[s] || STYLE_META.strength; }

  /* ======================= 图片：动作示意图 & 计划封面（全部内置在 App 内，离线可用） ======================= */
  var PLAN_COVER_IDS = { fullbody_beginner: 1, hiit_burn: 1, push_day: 1, pull_day: 1, leg_day: 1, core_abs: 1, stretch_cooldown: 1, morning_warmup: 1 };
  function exHasLocalImg(ex) { return !!(ex && ex.source === 'free-exercise-db' && ex.images && ex.images.length); }
  function exImgCount(ex) { return exHasLocalImg(ex) ? Math.min(2, ex.images.length) : 0; }
  // 优先用打包在 App 里的本地图 img/ex/<id>_<i>.jpg；本地缺失时自动回退到开源原始地址
  function exImgTag(ex, i, onerrTail, noLazy) {
    if (!exHasLocalImg(ex)) return '';
    i = (i || 0) % exImgCount(ex);
    var local = 'img/ex/' + ex.id + '_' + i + '.jpg', remote = (ex.images || [])[i] || '';
    var err = "var f=this.getAttribute('data-fb');if(f){this.removeAttribute('data-fb');this.src=f;}else{" + (onerrTail || 'this.remove();') + "}";
    return '<img ' + (noLazy ? '' : 'loading="lazy" ') + 'decoding="async" src="' + esc(local) + '" alt="' + esc(ex.name) + '" data-fb="' + esc(remote) + '" onerror="' + esc(err) + '">';
  }
  function planCoverImg(p, lazy) {
    if (!PLAN_COVER_IDS[p.id]) return '';
    return '<img class="cover-img"' + (lazy ? ' loading="lazy"' : '') + ' decoding="async" src="img/plans/' + esc(p.id) + '.jpg" alt="" onerror="this.remove();this.parentNode.classList.remove(\'hasphoto\');">';
  }

  /* ======================= 设置 → 节奏引擎 ======================= */
  function applySettingsToRhythm() {
    var s = state.settings;
    Rhythm.configure({
      volume: +s.volume, musicVol: +s.musicVol, beatVol: +s.beatVol,
      style: (s.style === 'local' ? 'warmup' : (s.style === 'plan' ? 'strength' : s.style)),
      mode: s.mode, bpm: +s.bpm
    });
  }

  /* ======================= v2.8.0 久坐提醒（原生后台通知） ======================= */
  function sitCfg() {
    var s = state.settings || {};
    return { on: s.sitOn !== false, interval: clampInt(s.sitInterval, 15, 240, 60), qs: clampInt(s.sitQuietStart, 0, 23, 22), qe: clampInt(s.sitQuietEnd, 0, 23, 8) };
  }
  function applySitReminder() {
    if (!window.FitApp || !Bridge.setSitReminder) return;
    try { var c = sitCfg(); Bridge.setSitReminder(c.on, c.interval, c.qs, c.qe); } catch (e) {}
  }
  function setSitMuted(muted) {
    if (!window.FitApp || !Bridge.setSitMuted) return;
    try { Bridge.setSitMuted(!!muted); } catch (e) {}
  }
  function padHour(h) { h = Math.max(0, Math.min(23, +h || 0)); return pad2(h) + ':00'; }

  /* ======================= v2.8.0 独立节奏器（节拍器） ======================= */
  var MET = { on: false, raf: 0 };
  function metStop(keepState) {
    MET.on = false;
    try { cancelAnimationFrame(MET.raf); } catch (e) {}
    try { Rhythm.stop(); Rhythm.onBeat = null; } catch (e2) {}
    if (!keepState && state.tab === 'mine') render();
  }
  function metStart() {
    if (state.previewing) stopPreview();
    Rhythm.stop(); Rhythm.onBeat = null;
    var s = state.settings;
    MET.on = true;
    Rhythm.configure({ style: 'strength', mode: 'beat', bpm: clampInt(s.metBpm, 40, 200, 120), volume: +s.volume || 0.8, beatVol: Math.max(0.6, +s.beatVol || 0.55) });
    Rhythm.start();
    try { cancelAnimationFrame(MET.raf); } catch (e) {}
    MET.raf = requestAnimationFrame(metLoop);
    if (state.tab === 'mine') render();
  }
  function metLoop() {
    if (!MET.on) return;
    MET.raf = requestAnimationFrame(metLoop);
    var pulse = document.getElementById('met-pulse'); if (!pulse) return;
    pulse.style.setProperty('--beat', String(Math.max(0, 1 - Rhythm.beatPhase())));
    var bi = (Rhythm.playing ? Rhythm.beatCount % 4 : -1);
    var dots = document.querySelectorAll('#met-dots i');
    for (var i = 0; i < dots.length; i++) dots[i].className = i === bi ? (i === 0 ? 'on acc' : 'on') : '';
    var ph = document.getElementById('met-phase');
    if (ph) ph.textContent = bi === 0 ? '强拍' : (bi > 0 ? '第 ' + (bi + 1) + ' 拍' : '准备');
  }
  function metSetBpm(v, rerender) {
    var bpm = clampInt(v, 40, 200, 120);
    state.settings.metBpm = bpm; saveSettings();
    var lab = document.getElementById('met-bpm-val'); if (lab) lab.textContent = bpm;
    var sl = document.getElementById('met-bpm'); if (sl && +sl.value !== bpm) sl.value = bpm;
    if (MET.on) { Rhythm.configure({ bpm: bpm }); }
    if (rerender) { if (state.tab === 'mine') render(); }
  }

  /* ======================= 本地音乐（IndexedDB 持久化） ======================= */
  function idbOpen() {
    return new Promise(function (res, rej) {
      var r = indexedDB.open('fitself_media', 1);
      r.onupgradeneeded = function () { if (!r.result.objectStoreNames.contains('files')) r.result.createObjectStore('files'); };
      r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
    });
  }
  function idbPut(key, blob) { return idbOpen().then(function (db) { return new Promise(function (res, rej) { var tx = db.transaction('files', 'readwrite'); tx.objectStore('files').put(blob, key); tx.oncomplete = function () { res(); }; tx.onerror = function () { rej(tx.error); }; }); }); }
  function idbGet(key) { return idbOpen().then(function (db) { return new Promise(function (res, rej) { var tx = db.transaction('files', 'readonly'); var rq = tx.objectStore('files').get(key); rq.onsuccess = function () { res(rq.result || null); }; rq.onerror = function () { rej(rq.error); }; }); }); }
  function idbDel(key) { return idbOpen().then(function (db) { return new Promise(function (res) { var tx = db.transaction('files', 'readwrite'); tx.objectStore('files').delete(key); tx.oncomplete = function () { res(); }; }); }); }
  var localUrl = null;
  function initLocalAudio() {
    var audio = $('#bgm-audio');
    if (!state.settings.musicName) { audio.removeAttribute('src'); localUrl = null; return Promise.resolve(); }
    return idbGet('bgm').then(function (blob) {
      if (!blob) return;
      if (localUrl) { try { URL.revokeObjectURL(localUrl); } catch (e) {} }
      localUrl = URL.createObjectURL(blob); audio.src = localUrl; audio.load();
    }).catch(function () {});
  }

  /* ======================= 消耗估算与训练统计 ======================= */
  function kcalOfLog(l) {
    if (l && l.kcal != null) return Math.round(l.kcal);
    var met = STYLE_MET[(l && l.style) || 'strength'] || 5.0;
    return Math.round(met * (+state.settings.weight || 91) * ((l && l.durationSec) || 0) / 3600);
  }
  function planMinutes(plan) {
    var sec = 0;
    (plan.items || []).forEach(function (it) {
      var ex = exOf(it.ex); if (!ex) return;
      var sets = Math.max(1, +it.sets || 1), target = Math.max(1, +it.target || 10), rest = it.rest != null ? +it.rest : (ex.rest || 0);
      var bpm = it.bpm || ex.bpm || 110, bpr = ex.beatsPerRep || 1;
      for (var s = 0; s < sets; s++) {
        sec += ex.mode === 'time' ? target : Math.round(target * bpr * 60 / bpm);
        sec += rest;
      }
      sec += 5;
    });
    return Math.max(1, Math.round(sec / 60));
  }
  function planKcal(plan) {
    var met = STYLE_MET[plan.style] || 5.0;
    return Math.round(met * (+state.settings.weight || 91) * planMinutes(plan) / 60);
  }
  function computeStats() {
    var logs = state.logs, totalSec = 0, totalKcal = 0, byDay = {}, byDayKcal = {}, byDaySets = {};
    var todayK = dayKey(new Date()), todaySec = 0, todayKcal = 0, todaySets = 0;
    logs.forEach(function (l) {
      var sec = l.durationSec || 0, kc = kcalOfLog(l), k = dayKey(new Date(l.start));
      totalSec += sec; totalKcal += kc;
      byDay[k] = (byDay[k] || 0) + sec;
      byDayKcal[k] = (byDayKcal[k] || 0) + kc;
      byDaySets[k] = (byDaySets[k] || 0) + (l.setsDone || 0);
      if (k === todayK) { todaySec += sec; todayKcal += kc; todaySets += (l.setsDone || 0); }
    });
    var streak = 0, d = new Date();
    if (!byDay[dayKey(d)]) d.setDate(d.getDate() - 1);
    while (byDay[dayKey(d)]) { streak++; d.setDate(d.getDate() - 1); }
    var now = new Date(), mon = new Date(now); mon.setDate(now.getDate() - ((now.getDay() + 6) % 7)); mon.setHours(0, 0, 0, 0);
    var weekLogs = logs.filter(function (l) { return new Date(l.start) >= mon; });
    var weekSec = weekLogs.reduce(function (a, l) { return a + (l.durationSec || 0); }, 0);
    var weekKcal = weekLogs.reduce(function (a, l) { return a + kcalOfLog(l); }, 0);
    return {
      count: logs.length, totalSec: totalSec, totalKcal: totalKcal, streak: streak,
      weekCount: weekLogs.length, weekSec: weekSec, weekKcal: weekKcal,
      byDay: byDay, byDayKcal: byDayKcal, byDaySets: byDaySets,
      todaySec: todaySec, todayKcal: todayKcal, todaySets: todaySets
    };
  }
  function computeMedals(st) {
    var anyLong = state.logs.some(function (l) { return (l.durationSec || 0) >= 1800; });
    return [
      { id: 'first', ch: '初', name: '初次打卡', desc: '完成第一次训练', on: st.count >= 1, c: '#e8402a' },
      { id: 's3', ch: '3', name: '连续 3 天', desc: '连续打卡 3 天', on: st.streak >= 3, c: '#ff9f1a' },
      { id: 's7', ch: '7', name: '连续 7 天', desc: '连续打卡 7 天', on: st.streak >= 7, c: '#2f7cf6' },
      { id: 's14', ch: '14', name: '连续 14 天', desc: '连续打卡 14 天', on: st.streak >= 14, c: '#7c5cff' },
      { id: 'c10', ch: '10', name: '训练 10 次', desc: '累计训练 10 次', on: st.count >= 10, c: '#12b76a' },
      { id: 'c30', ch: '30', name: '训练 30 次', desc: '累计训练 30 次', on: st.count >= 30, c: '#0e9aa7' },
      { id: 'm100', ch: '百', name: '累计 100 分钟', desc: '累计训练 100 分钟', on: st.totalSec >= 6000, c: '#ff9f1a' },
      { id: 'm500', ch: '500', name: '累计 500 分钟', desc: '累计训练 500 分钟', on: st.totalSec >= 30000, c: '#e8402a' },
      { id: 'k1000', ch: '千', name: '消耗 1000 千卡', desc: '累计活动消耗 1000 千卡', on: st.totalKcal >= 1000, c: '#7c5cff' },
      { id: 'long', ch: '长', name: '单次 30 分钟', desc: '单次训练达到 30 分钟', on: anyLong, c: '#12b76a' }
    ];
  }

  /* ======================= 热更新（应用更新提醒 + 轻量更新） ======================= */
  /* v2.7.0：App 整包轻量更新——手机端不管落后多少个版本，都只看线上最新版清单，
   * 拉最新版对应的累计轻量包（相对原生壳基线只含变更文件），一步到最新，绝不逐级升级；
   * 轻量清单不满足（改了安卓原生壳 / 清单版本对不上 / 校验值缺失）才回退下载最新完整 APK。 */
  function readLiteInfo() {
    var li = null;
    try {
      if (window.FitApp && typeof Bridge.getLiteInfo === 'function') li = JSON.parse(Bridge.getLiteInfo() || 'null');
    } catch (e) { li = null; }
    return li && typeof li === 'object' ? li : null;
  }
  function initAppVersion() {
    var li = readLiteInfo();
    state.liteInfo = li;
    var nv = (li && li.nativeVersion) || (window.FitApp && Bridge.getVersionName && Bridge.getVersionName()) || APP_VERSION_FALLBACK;
    var nc = (li && +li.nativeCode) || (window.FitApp && Bridge.getVersionCode ? +Bridge.getVersionCode() : 0) || 10;
    state.nativeVersion = String(nv);
    state.nativeCode = nc;
    state.nativeBaseline = li ? (+li.nativeBaseline || 0) : 0;
    state.liteActive = !!(li && li.active && li.version);
    if (state.liteActive) {
      state.appVersion = String(li.version);
      state.liteBase = String(li.baseContent || state.nativeVersion);
      state.liteSize = +li.liteSize || 0;
    } else {
      state.appVersion = state.nativeVersion;
      state.liteBase = state.nativeVersion;
      state.liteSize = 0;
    }
  }
  function litePlan(v) {
    var l = v && v.lite;
    if (!l || l.enabled === false) return null;
    var li = state.liteInfo;
    if (!li || !li.supported) return null;
    if (!(window.FitApp && Bridge.downloadAppLite)) return null;
    if (!l.url || !l.sha256 || !(l.size > 0)) return null;
    // 1) 轻量清单版本必须等于线上最新安装包版本（不能用旧版轻量包凑数）
    if (String(l.version || '') !== String(v.app_version || '')) return null;
    // 2) 当前安卓原生壳基线必须与轻量包基线一致（改过原生壳就回退完整包）
    var nb = +state.nativeBaseline || 0;
    if (!nb || nb !== (+l.native_code || 0) || nb < (+l.min_native_code || 0)) return null;
    // 3) 当前内容版本必须 ≥ 轻量包的累计基线（同一原生壳下任意旧版本可一步直达最新）
    if (cmpVer(state.liteBase || state.nativeVersion, l.base_content || '0') < 0) return null;
    return l;
  }
  function appVerLabel() {
    return 'v' + state.appVersion + (state.liteActive ? '（轻量更新，安装包 v' + state.nativeVersion + '）' : '');
  }
  function patchRelPath(ver) { return 'patches/patch_v' + ver + '.json'; }
  function relPatchPath(v, ver) {
    if (+ver === (+v.data_version || 0) && v.patch_url) {
      var u = String(v.patch_url || '');
      var idx = u.indexOf('/static/');
      if (idx >= 0) return u.slice(idx + 8);
    }
    return patchRelPath(ver);
  }
  function fmtSize(n) {
    n = +n || 0;
    if (n < 1024) return Math.round(n) + ' B';
    if (n < 1048576) return (Math.round(n / 1024 * 10) / 10) + ' KB';
    return (n / 1048576).toFixed(1) + ' MB';
  }
  function updateLogRead() { try { return JSON.parse(localStorage.getItem(LS.upd) || '[]') || []; } catch (e) { return []; } }
  function updateLogPush(rec) { var a = updateLogRead(); a.unshift(rec); if (a.length > 12) a.length = 12; try { localStorage.setItem(LS.upd, JSON.stringify(a)); } catch (e) {} }
  function updateLogHTML() {
    var a = updateLogRead();
    if (!a.length) return '';
    return '<div class="ulog"><div class="ulog-h">最近更新记录（自动保存）</div>' + a.slice(0, 4).map(function (r) {
      return '<div class="ulog-row"><span class="ulog-t">' + fmtCheckTime(r.ts) + '</span><div class="ulog-m"><b>' + esc(r.title) + '</b><span>' + esc(r.detail) + '</span></div></div>';
    }).join('') + '</div>';
  }
  function demoNameOf(id) { var ex = exOf(id); return ex ? ex.name : id; }
  // 轻量补丁：从本机 dataVersion 逐级叠加到远端 data_version（v1→v2→v3…每级只下一个十几 KB 的增量补丁），不重装 App
  function applyPatchesTo(v, lw) {
    var target = +v.data_version || state.dataVersion;
    if (target <= state.dataVersion) return Promise.resolve();
    function step(nv) {
      if (nv > target) return Promise.resolve();
      return fetchFromSources(relPatchPath(v, nv), 14000, function (name, n) {
        state.checkStage = '正在下载轻量补丁 v' + nv + '（' + name + ' 第 ' + n + '/' + UPDATE_SOURCES.length + ' 个源）…';
        refreshCheckUI();
      }).then(function (res) {
        var p = res.data || {};
        lw.bytes += res.bytes || 0; lw.patchBytes = (lw.patchBytes || 0) + (res.bytes || 0);
        var ex = state.exercises.slice();
        if (p.exercises_delete && p.exercises_delete.length) {
          ex = ex.filter(function (e) { if (p.exercises_delete.indexOf(e.id) >= 0) { lw.exDeleted++; return false; } return true; });
        }
        (p.exercises_upsert || []).forEach(function (item) {
          var i = -1; for (var k = 0; k < ex.length; k++) if (ex[k].id === item.id) { i = k; break; }
          if (i >= 0) { if (JSON.stringify(ex[i]) !== JSON.stringify(item)) { ex[i] = item; lw.exUpdated++; } }
          else { ex.push(item); lw.exAdded++; }
        });
        state.exercises = ex;
        if (p.plans_delete && p.plans_delete.length) state.plans = state.plans.filter(function (pl) { return p.plans_delete.indexOf(pl.id) < 0; });
        if (p.plans_upsert && p.plans_upsert.length) {
          var savedIds = [];
          try { savedIds = JSON.parse(localStorage.getItem('fss_deleted_plans_v1') || '[]'); } catch (e0) {}
          p.plans_upsert.forEach(function (pl) {
            var i = -1; for (var k = 0; k < state.plans.length; k++) if (state.plans[k].id === pl.id) { i = k; break; }
            if (i >= 0) { if (state.plans[i].builtin && JSON.stringify(state.plans[i]) !== JSON.stringify(pl)) state.plans[i] = pl; }
            else if (savedIds.indexOf(pl.id) < 0) { state.plans.push(pl); lw.plansAdded++; }
          });
        }
        state.dataVersion = nv; lw.toDv = nv; saveEx(); savePlans(); refreshTopBadges();
        state.checkStage = '轻量补丁 v' + nv + ' 已合并（' + fmtSize(res.bytes || 0) + '），继续检查…';
        refreshCheckUI();
        return step(nv + 1);
      }).catch(function (e) { throw new Error('轻量补丁 v' + nv + ' 下载失败：' + (e.message || e)); });
    }
    return step(state.dataVersion + 1);
  }
  // mode: 'auto' 每次启动/回到前台自动检查 | 'manual' 用户点「检查更新」
  function checkUpdate(mode) {
    if (mode === true) mode = 'manual';
    if (!mode) mode = 'auto';
    if (state.checking) return state.checkPromise || Promise.resolve();
    var manual = mode === 'manual';
    state.checking = true; state.checkStage = '正在连接 GitHub raw（第 1/' + UPDATE_SOURCES.length + ' 个源）…';
    state.dataNote = false; state.lwInfo = null; state.lastCheckBytes = 0; state.lastCheckMs = 0;
    if (manual) { state.updateError = ''; state.dataError = ''; }
    refreshCheckUI();
    var prevDv = state.dataVersion;
    var lw = { fromDv: prevDv, toDv: prevDv, exAdded: 0, exUpdated: 0, exDeleted: 0, plansAdded: 0, patchBytes: 0, bytes: 0, videosAdded: [], changed: false, summary: '', sizeText: '' };
    var t0 = Date.now();
    var p = fetchFromSources('version.json', manual ? 8000 : 6500, function (name, n) {
      state.checkStage = '正在连接 ' + name + '（第 ' + n + '/' + UPDATE_SOURCES.length + ' 个源）…';
      refreshCheckUI();
    }).then(function (res) {
      var v = res.data || {};
      if (!v.app_version && !(+v.data_version)) throw new Error('返回内容不是有效的版本信息');
      state.remote = v; state.lastCheck = Date.now(); state.lastCheckOk = true;
      state.updateSource = res.source; state.updateError = ''; state.lastCheckBytes = res.bytes || 0; state.lastCheckMs = Date.now() - t0;
      lw.bytes += res.bytes || 0;
      return applyPatchesTo(v, lw).catch(function (e) {
        state.dataError = '动作库补丁更新失败：' + (e.message || e);
      }).then(function () { return refreshDemoIndex(false); }).then(function (added) {
        // 取走本次启动以来新发现的视频（启动时 loadDemoIndex 可能已经先拉到索引，统一在这里提示）
        var pend = Object.keys(demoPendingNew); demoPendingNew = {};
        (added || []).forEach(function (k) { if (pend.indexOf(k) < 0) pend.push(k); });
        lw.videosAdded = pend;
        lw.changed = (lw.exAdded + lw.exUpdated + lw.exDeleted + lw.plansAdded + lw.videosAdded.length) > 0;
        if (lw.changed) {
          var parts = [];
          if (lw.toDv > lw.fromDv) {
            var sub = [];
            if (lw.exAdded) sub.push('新增 ' + lw.exAdded + ' 个动作');
            if (lw.exUpdated) sub.push('更新 ' + lw.exUpdated + ' 个动作');
            if (lw.exDeleted) sub.push('删除 ' + lw.exDeleted + ' 个动作');
            parts.push('动作库 v' + lw.fromDv + ' → v' + lw.toDv + (sub.length ? '：' + sub.join('、') : ''));
          }
          if (lw.plansAdded) parts.push('新增 ' + lw.plansAdded + ' 套训练计划');
          if (lw.videosAdded.length) parts.push('新增 ' + lw.videosAdded.length + ' 个 AI 示范视频（' + lw.videosAdded.map(demoNameOf).join('、') + '）');
          lw.summary = parts.join('；');
          lw.sizeText = lw.patchBytes ? ('约 ' + fmtSize(lw.patchBytes)) : fmtSize(lw.bytes);
          state.dataNote = true; state.lwInfo = lw; state.lastPatchCount = lw.exAdded + lw.exUpdated;
          updateLogPush({ ts: Date.now(), type: 'data', title: '轻量更新（不用重装 App）', detail: lw.summary + '，只下载了 ' + lw.sizeText + '（来源 ' + res.source + '）' });
        }
        state.update = (v.app_version && cmpVer(v.app_version, state.appVersion) > 0) ? v : null;
        state.updateLite = state.update ? litePlan(state.update) : null;
        state.forceFull = false;
        if (state.update) {
          if (state.updateLite) updateLogPush({ ts: Date.now(), type: 'app', title: '发现新版本 v' + state.update.app_version, detail: '支持 App 轻量更新，只下载约 ' + fmtSize(state.updateLite.size || 0) + ' 的变更资源（不用重装完整安装包）' });
          else updateLogPush({ ts: Date.now(), type: 'app', title: '发现新版本 v' + state.update.app_version, detail: '需要下载完整安装包（' + fmtSize(state.update.apk_size || 0) + '），下载后自动校验并调起安装' });
        }
        state.checking = false; state.checkStage = '';
        refreshCheckUI(); refreshTopBadges();
        // 首页刷新横幅；「我的」页用 refreshCheckUI 原地更新更新框，不整页重绘（避免打断正在操作的开关/滑块）
        if (!P.active && state.tab === 'home') render();
        if (manual) {
          if (state.dataError) toast(state.dataError + '（已尝试全部 ' + UPDATE_SOURCES.length + ' 个源）', 3400);
          else if (lw.changed) toast('轻量更新完成：' + lw.summary + '，只下载了 ' + lw.sizeText, 3200);
          else if (state.update) toast('发现新版本 App v' + state.update.app_version + (state.updateLite ? '，可轻量更新（约 ' + fmtSize(state.updateLite.size || 0) + '）' : '，需下载完整安装包'), 2800);
          else toast('已是最新版本：App ' + appVerLabel() + ' · 动作库 v' + state.dataVersion + '（' + state.exercises.length + ' 个动作 · ' + demoCount() + ' 个示范视频）', 3000);
        }
        maybePromptUpdate(manual);
      });
    }).catch(function (e) {
      state.checking = false; state.checkStage = '';
      state.lastCheck = Date.now(); state.lastCheckOk = false;
      state.updateError = '更新源都连不上：' + (e && e.message || e);
      refreshCheckUI();
      if (manual) toast('检查更新失败：' + (e && e.message || e) + '（已尝试全部 ' + UPDATE_SOURCES.length + ' 个源）', 3600);
    });
    state.checkPromise = p;
    return p;
  }
  // 弹出更新提醒：有新版本 App → 每次启动都弹窗并列出更新内容；只有轻量更新 → 弹窗列出本次轻量更新内容
  function maybePromptUpdate(manual) {
    if (state.update) {
      var key = 'app:' + state.update.app_version;
      if (manual || state.promptedKey !== key) { state.promptedKey = key; openUpdateModal('app'); }
      return;
    }
    if (state.lwInfo && state.lwInfo.changed) {
      var k2 = 'data:' + state.lwInfo.summary;
      if (manual || state.promptedKey !== k2) { state.promptedKey = k2; openUpdateModal('data'); }
    }
  }
  function changelogHTML(txt) {
    var lines = String(txt || '常规更新').split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!lines.length) return '<div class="ul-log-li"><i></i><span>常规更新</span></div>';
    return lines.map(function (ln) {
      var t = ln.replace(/^[·•\-*]\s*/, '');
      var head = t.match(/^([^：:]{1,16})[：:]\s*(.+)$/);
      var body = head ? ('<b>' + esc(head[1]) + '</b>：' + esc(head[2])) : esc(t);
      return '<div class="ul-log-li"><i></i><span>' + body + '</span></div>';
    }).join('');
  }
  function appUpdateModalHTML() {
    var v = state.update || {}, ins = state.install, lite = state.updateLite;
    var ver = esc(v.app_version || '');
    var html = '<button class="upd-x" data-act="close-upd" aria-label="关闭">✕</button>';
    html += '<div class="upd-ic"><svg viewBox="0 0 24 24"><path d="M12 4v10M8 10l4 4 4-4M5 19h14"/></svg></div>';
    html += '<div class="upd-title">发现新版本 v' + ver + '</div>';
    if (lite) {
      html += '<div class="upd-sub">当前 v' + esc(state.appVersion) + ' · 轻量更新约 ' + fmtSize(lite.size || 0) + '（不用下载 ' + (v.apk_size ? (v.apk_size / 1048576).toFixed(1) + ' MB 安装包' : '完整安装包') + '）</div>';
    } else {
      html += '<div class="upd-sub">当前 v' + esc(state.appVersion) + (v.apk_size ? ' · 安装包 ' + (v.apk_size / 1048576).toFixed(1) + ' MB' : '') + ' · 来自 GitHub Release</div>';
    }
    if (ins && ins.status === 'downloading') {
      if (ins.mode === 'lite') {
        return html + '<div class="upd-prog"><div class="upd-prog-t">正在下载轻量包 v' + ver + '… <b class="num">' + ins.pct + '%</b></div><div class="progress"><i style="width:' + ins.pct + '%"></i></div><div class="upd-note">' + (ins.stage === 'unzip' ? '已校验 SHA-256，正在解压并检查文件清单…' : '只下变更文件；校验 SHA-256 → 解压 → 自动应用并重启，不用重装 App') + '</div></div>';
      }
      return html + '<div class="upd-prog"><div class="upd-prog-t">正在下载 v' + ver + '… <b class="num">' + ins.pct + '%</b></div><div class="progress"><i style="width:' + ins.pct + '%"></i></div><div class="upd-note">下载完成后自动校验 SHA-256 并调起系统安装器</div></div>';
    }
    if (ins && ins.status === 'applying') {
      return html + '<div class="upd-prog"><div class="upd-prog-t">轻量更新已应用，正在重启 App…</div><div class="upd-note">新版本 v' + ver + ' 的网页资源已切换完成，重启后生效；训练记录和设置不受影响。</div></div>';
    }
    if (ins && ins.status === 'permission') {
      return html + '<div class="upd-prog"><div class="upd-prog-t">需要允许“安装未知应用”</div><div class="upd-note">安装包已下载并校验完成。请在系统设置里为本应用打开“允许安装未知应用”，返回后点下面按钮继续。</div></div><div class="upd-btns"><button class="btn primary lg" data-act="install">继续安装</button></div>';
    }
    if (ins && ins.status === 'installing') {
      return html + '<div class="upd-prog"><div class="upd-prog-t">正在调起系统安装器…</div><div class="upd-note">如果没有弹出安装界面，请回到桌面通知栏点击下载完成的 APK。</div></div><div class="upd-btns"><button class="btn ghost lg" data-act="close-upd">关闭</button></div>';
    }
    if (ins && ins.status === 'error') {
      var fullBtn = (ins.mode === 'lite' && lite && v.apk_url) ? '<button class="btn soft lg" data-act="install-full">下载完整包</button>' : '';
      return html + '<div class="upd-prog"><div class="upd-prog-t" style="color:var(--danger)">更新失败</div><div class="upd-note">' + esc(ins.msg || '未知错误') + '</div></div><div class="upd-btns"><button class="btn primary lg" data-act="install">重试</button>' + fullBtn + '<button class="btn ghost lg" data-act="close-upd">稍后再说</button></div>';
    }
    html += '<div class="upd-log-h">更新内容</div><div class="ul-log">' + changelogHTML(v.changelog) + '</div>';
    if (lite) {
      html += '<div class="upd-btns"><button class="btn primary lg" data-act="install">立即轻量更新（约 ' + fmtSize(lite.size || 0) + '）</button><button class="btn ghost lg" data-act="close-upd">稍后再说</button></div>';
      html += '<div class="upd-note">只下载相对原生壳基线变更的文件，校验 SHA-256 和文件清单后自动应用并重启，不用重装 App；训练记录和设置不受影响</div>';
    } else {
      var why = (v.lite && v.lite.enabled !== false) ? '当前安装包不满足轻量更新条件（原生壳或基线版本不一致），本次下载最新完整安装包。' : '';
      html += '<div class="upd-btns"><button class="btn primary lg" data-act="install">立即更新（下载并安装）</button><button class="btn ghost lg" data-act="close-upd">稍后再说</button></div>';
      html += '<div class="upd-note">' + why + '下载后自动校验 SHA-256；安装包来自 GitHub Release，训练记录和设置不受影响</div>';
    }
    return html;
  }
  function dataUpdateModalHTML() {
    var lw = state.lwInfo || {}, rows = [];
    if (lw.toDv > lw.fromDv) {
      var sub = [];
      if (lw.exAdded) sub.push('新增 ' + lw.exAdded + ' 个动作');
      if (lw.exUpdated) sub.push('更新 ' + lw.exUpdated + ' 个动作');
      if (lw.exDeleted) sub.push('删除 ' + lw.exDeleted + ' 个动作');
      rows.push(['动作库 v' + lw.fromDv + ' → v' + lw.toDv, sub.join('，') || '数据已更新']);
    }
    if (lw.plansAdded) rows.push(['训练计划', '新增 ' + lw.plansAdded + ' 套内置计划']);
    if (lw.videosAdded && lw.videosAdded.length) rows.push(['AI 示范视频', '新增 ' + lw.videosAdded.length + ' 个：' + lw.videosAdded.map(demoNameOf).join('、')]);
    var html = '<button class="upd-x" data-act="close-upd" aria-label="关闭">✕</button>';
    html += '<div class="upd-ic ok"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>';
    html += '<div class="upd-title">已自动完成轻量更新</div>';
    html += '<div class="upd-sub">不用重装 App，只下载了 ' + esc(lw.sizeText || fmtSize(lw.bytes)) + ' 的增量内容</div>';
    html += '<div class="upd-rows">' + rows.map(function (r) { return '<div class="upd-row"><b>' + esc(r[0]) + '</b><span>' + esc(r[1]) + '</span></div>'; }).join('') + '</div>';
    html += '<div class="upd-note">当前：App v' + esc(state.appVersion) + ' · 动作库 v' + esc(state.dataVersion) + '（' + state.exercises.length + ' 个动作）· ' + demoCount() + ' 个 AI 示范视频</div>';
    html += '<div class="upd-btns"><button class="btn primary lg" data-act="close-upd">知道了</button></div>';
    return html;
  }
  function openUpdateModal(kind) { state.updateModal = kind; refreshUpdateModal(); }
  function closeUpdateModal() { state.updateModal = null; var m = $('#upd-modal'); if (m) m.classList.add('hidden'); }
  function refreshUpdateModal() {
    var m = $('#upd-modal'), b = $('#upd-dialog-body');
    if (!m || !b) return;
    if (!state.updateModal) { m.classList.add('hidden'); return; }
    b.innerHTML = state.updateModal === 'app' ? appUpdateModalHTML() : dataUpdateModalHTML();
    m.classList.remove('hidden');
  }
  function startInstall() {
    var v = state.update; if (!v) return;
    if (state.install && state.install.status === 'permission') { Bridge.installPending(); return; }
    var lite = state.updateLite;
    var forceFull = state.forceFull || (state.install && state.install.mode === 'full' && state.install.status === 'error');
    if (lite && !forceFull) {
      state.install = { status: 'downloading', pct: 0, mode: 'lite' };
      refreshUpdateBox(); refreshUpdateModal();
      try { Bridge.downloadAppLite(lite.url, lite.sha256, lite.size || 0, lite.version || v.app_version); }
      catch (e) { state.install = { status: 'error', msg: String(e.message || e), mode: 'lite' }; refreshUpdateBox(); refreshUpdateModal(); }
      return;
    }
    startInstallFull();
  }
  function startInstallFull() {
    var v = state.update; if (!v) return;
    state.forceFull = true;
    state.install = { status: 'downloading', pct: 0, mode: 'full' };
    refreshUpdateBox(); refreshUpdateModal();
    var name = v.apk_name || ('fit-self-v' + v.app_version + '.apk');
    try { Bridge.downloadAndInstall(v.apk_url, v.apk_sha256 || '', name); }
    catch (e) { state.install = { status: 'error', msg: String(e.message || e), mode: 'full' }; refreshUpdateBox(); refreshUpdateModal(); }
  }
  window.__updateEvent = function (ev) {
    if (!ev) return;
    if (ev.type === 'progress') { state.install = { status: 'downloading', pct: ev.pct, mode: (state.install && state.install.mode) || 'full' }; refreshUpdateBox(); refreshUpdateModal(); }
    else if (ev.type === 'lite_progress') { state.install = { status: 'downloading', pct: Math.max(0, Math.min(100, +ev.pct || 0)), mode: 'lite' }; refreshUpdateBox(); refreshUpdateModal(); }
    else if (ev.type === 'lite_stage') { state.install = { status: 'downloading', pct: 100, mode: 'lite', stage: ev.stage || 'unzip' }; refreshUpdateBox(); refreshUpdateModal(); }
    else if (ev.type === 'lite_done') {
      state.install = { status: 'applying', mode: 'lite', version: ev.version || (state.update && state.update.app_version) };
      updateLogPush({ ts: Date.now(), type: 'app', title: '已完成 App 轻量更新 v' + (ev.version || ''), detail: '只下载了 ' + fmtSize(ev.size || 0) + ' 的增量，校验通过并自动应用到本机（不用重装 APK）' });
      refreshUpdateBox(); refreshUpdateModal();
      toast('轻量更新完成，正在重启 App…', 2600);
      setTimeout(function () { try { Bridge.reloadApp(); } catch (e) { location.reload(); } }, 700);
    }
    else if (ev.type === 'lite_error') {
      state.install = { status: 'error', msg: ev.msg || '轻量更新失败', mode: 'lite' };
      refreshUpdateBox(); refreshUpdateModal(); toast('轻量更新失败：' + (ev.msg || '未知错误'), 3200);
    }
    else if (ev.type === 'error') { state.install = { status: 'error', msg: ev.msg || '未知错误', mode: (state.install && state.install.mode) || 'full' }; refreshUpdateBox(); refreshUpdateModal(); toast('更新失败：' + (ev.msg || '未知错误'), 3000); }
    else if (ev.type === 'need_permission') { state.install = { status: 'permission', mode: 'full' }; refreshUpdateBox(); refreshUpdateModal(); toast('请允许“安装未知应用”，返回后点“继续安装”', 3600); }
    else if (ev.type === 'installing') { state.install = { status: 'installing', mode: 'full' }; refreshUpdateBox(); refreshUpdateModal(); }
    else if (ev.type === 'saved') { /* 下载并校验完成，等待系统安装器 */ }
    else if (ev.type === 'permission') {
      if (ev.status && typeof ev.status === 'object') state.perms = ev.status; else refreshPermsState();
      var pnm = PERM_LABELS[ev.name] || '权限';
      if (ev.granted) toast(pnm + '权限已开启'); else toast(pnm + '权限未开启，可再点“去开启”，或在系统设置里手动允许', 3400);
      if (ev.name === 'activity') refreshSteps();
      if (ev.name === 'location' && ev.granted && O.waitingPerm && !O.active) { O.waitingPerm = false; beginOutdoorSession(); return; }
      if (state.tab === 'sport' && state.sportSeg === 'outdoor') renderOutdoor();
      else if (state.tab === 'mine' || state.tab === 'home') render();
    }
  };
  function refreshTopBadges() {
    var tv = $('#top-ver'), td = $('#top-data');
    if (tv) tv.innerHTML = 'v<b>' + esc(state.appVersion) + '</b>';
    if (td) td.innerHTML = '数据 <b>v' + esc(state.dataVersion) + '</b>' + (state.update ? ' · 有新版本' : '');
    var tb = $('#tabbar button[data-tab="mine"]');
    if (tb) { var old = tb.querySelector('.dot'); if (old) old.remove(); if (state.update) { var d = document.createElement('i'); d.className = 'dot'; tb.appendChild(d); } }
  }
  function refreshUpdateBox() { var b = $('#update-box'); if (b) b.innerHTML = updateBoxHTML(); }
  // 点「检查更新」后立即刷新按钮状态 + 更新框里的实时阶段文字，保证每次点击都有可见反应
  function refreshCheckUI() {
    var btn = $('#btn-check-update');
    if (btn) { btn.disabled = !!state.checking; btn.textContent = state.checking ? '检查中…' : '检查更新'; }
    refreshUpdateBox();
  }

  /* ======================= 渲染：路由 ======================= */
  var ICON_PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>';
  var ICON_CHECK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  function render() {
    refreshTopBadges();
    var page = $('#page');
    if (state.tab === 'home') page.innerHTML = pageHome();
    else if (state.tab === 'sport') page.innerHTML = pageSport();
    else if (state.tab === 'data') page.innerHTML = pageData();
    else page.innerHTML = pageMine();
    $$('#tabbar button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === state.tab); });
    window.scrollTo(0, 0);
    if (state.tab === 'sport' && state.sportSeg === 'library') bindLibrary();
    if (state.tab === 'sport' && state.sportSeg === 'outdoor') updateOutdoorUI();
    if (state.tab === 'mine') bindSettings();
  }
  function switchTab(tab) { if (MET.on) metStop(true); if (state.previewing) stopPreview(); state.tab = tab; render(); }

  /* ======================= 页面：首页（仿华为运动健康三环） ======================= */
  function ringsHTML(st) {
    var s = state.settings;
    var gMin = Math.max(1, +s.dailyMin || 30), gKcal = Math.max(1, +s.dailyKcal || 300), gSets = Math.max(1, +s.dailySets || 15);
    var todayMin = st.todaySec / 60;
    var rows = [
      { color: 'var(--ring1)', label: '训练时长', val: Math.round(todayMin) + ' / ' + gMin + ' 分钟', ratio: todayMin / gMin, pct: Math.round(todayMin / gMin * 100) },
      { color: 'var(--ring2)', label: '活动消耗', val: st.todayKcal + ' / ' + gKcal + ' 千卡', ratio: st.todayKcal / gKcal, pct: Math.round(st.todayKcal / gKcal * 100) },
      { color: 'var(--ring3)', label: '完成组数', val: st.todaySets + ' / ' + gSets + ' 组', ratio: st.todaySets / gSets, pct: Math.round(st.todaySets / gSets * 100) }
    ];
    function circle(r, color, ratio) {
      var c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(1, ratio)));
      return '<circle class="ring-track" cx="80" cy="80" r="' + r + '" stroke="' + color + '" stroke-opacity="0.15" stroke-width="10"/>' +
        '<circle class="ring-bar" cx="80" cy="80" r="' + r + '" stroke="' + color + '" stroke-width="10" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '" transform="rotate(-90 80 80)"/>';
    }
    var svg = '<svg viewBox="0 0 160 160" aria-label="今日目标三环">' + circle(66, 'var(--ring1)', rows[0].ratio) + circle(50, 'var(--ring2)', rows[1].ratio) + circle(34, 'var(--ring3)', rows[2].ratio) + '</svg>';
    var list = rows.map(function (r) {
      return '<div class="ring-row"><i style="background:' + r.color + '"></i><div class="rr-main"><b>' + r.label + '</b><span>' + r.val + '</span></div><em class="num">' + r.pct + '%</em></div>';
    }).join('');
    return '<div class="card act-card"><div class="rings-wrap">' + svg + '<div class="rings-center"><span class="rc-num num">' + st.todayKcal + '</span><span class="rc-lab">千卡 · 今日消耗</span></div></div><div class="ring-list">' + list + '</div></div>';
  }
  function planCardHTML(p) {
    var nm = planMinutes(p), meta = styleMeta(p.style), n = (p.items || []).length;
    var hasPhoto = !!PLAN_COVER_IDS[p.id];
    return '<button class="plan-card" data-act="open-plan" data-id="' + esc(p.id) + '">' +
      '<div class="pc-cover style-' + esc(p.style || 'strength') + (hasPhoto ? ' hasphoto' : '') + '">' + planCoverImg(p, false) +
      '<span class="pc-ch">' + esc(meta.ch) + '</span><i class="pc-tag">' + esc(meta.name) + '</i></div>' +
      '<div class="pc-name">' + esc(p.name) + '</div>' +
      '<div class="pc-desc">' + esc(p.desc || '') + '</div>' +
      '<div class="pc-meta">' + n + ' 动作 · ' + nm + ' 分钟 · ' + planKcal(p) + ' 千卡</div>' +
      '</button>';
  }
  function pageHome() {
    var st = computeStats();
    var s = state.settings;
    var now = new Date(), h = now.getHours();
    var hi = (h < 6 ? '夜深了' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好') + '，' + (s.nickname || '自健');
    var html = '<div class="page-head hero"><div><div class="ph-hi">' + esc(hi) + '</div><div class="ph-date">' + (now.getMonth() + 1) + '月' + now.getDate() + '日 · 星期' + '日一二三四五六'[now.getDay()] + '</div></div>' +
      '<button class="avatar" data-act="go-tab" data-id="mine">' + esc((s.nickname || '自健').slice(0, 1)) + '</button></div>';
    if (state.update) {
      var cl1 = String(state.update.changelog || '').split(/\n/)[0].replace(/^[·•\-*]\s*/, '');
      html += '<div class="banner upd" data-act="open-upd" data-id="app"><span><b>发现新版本 v' + esc(state.update.app_version) + '</b>' + (state.updateLite ? '（可轻量更新，约 ' + fmtSize(state.updateLite.size || 0) + '）' : '') + (cl1 ? '：' + esc(cl1.slice(0, 28)) + (cl1.length > 28 ? '…' : '') : '') + '</span><button class="btn primary sm" data-act="open-upd" data-id="app">查看更新内容</button></div>';
    }
    if (state.dataNote) {
      html += '<div class="banner data" data-act="open-upd" data-id="data"><span>已自动轻量更新' + (state.lwInfo ? '：' + esc(state.lwInfo.summary) + '（只下载了 ' + esc(state.lwInfo.sizeText) + '）' : '：动作库 v' + esc(state.dataVersion) + '，共 ' + state.exercises.length + ' 个动作') + '</span><button class="btn ghost sm" data-act="open-upd" data-id="data">详情</button></div>';
    }
    html += ringsHTML(st);
    html += '<button class="ah-card" data-act="open-ai-follow"><span class="ah-ic"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg></span><span class="ah-main"><b>AI 跟练</b><span>教练' + AI_COACH_NAME + '全程带练：AI 示范 + 要领讲解插播 + 跟拍计数 + 配乐节奏</span></span><span class="ah-go">选课 ›</span></button>';
    refreshSteps();
    if (state.steps.ok) {
      html += '<button class="card step-card" data-act="go-outdoor"><span class="sc-ic">👟</span><div class="sc-main"><div class="sc-val num">' + state.steps.today + '<small> 步</small></div><div class="sc-sub">今日步数 · 手机计步传感器（打开 App 后累计）</div></div><span class="sc-go">户外跑 ›</span></button>';
    }
    html += '<div class="quick-grid">' +
      '<button class="quick-btn" data-act="go-sport"><i class="qb-ic qb-red"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg></i><span>开始训练</span></button>' +
      '<button class="quick-btn" data-act="start-plan" data-id="hiit_burn"><i class="qb-ic qb-orange"><svg viewBox="0 0 24 24"><path d="M13 3L5 13h5l-1 8 8-10h-5z"/></svg></i><span>燃脂 HIIT</span></button>' +
      '<button class="quick-btn" data-act="start-plan" data-id="stretch_cooldown"><i class="qb-ic qb-green"><svg viewBox="0 0 24 24"><path d="M12 4v5M12 9c-3.5 0-6 2.5-6 6M12 9c3.5 0 6 2.5 6 6M7 20h10"/></svg></i><span>拉伸放松</span></button>' +
      '<button class="quick-btn" data-act="go-lib"><i class="qb-ic qb-blue"><svg viewBox="0 0 24 24"><rect x="4" y="4" width="7" height="7" rx="1.6"/><rect x="13" y="4" width="7" height="7" rx="1.6"/><rect x="4" y="13" width="7" height="7" rx="1.6"/><rect x="13" y="13" width="7" height="7" rx="1.6"/></svg></i><span>动作库</span></button>' +
      '</div>';
    html += '<div class="sec-title">推荐训练<span>跟着练就行，节奏自动匹配</span><a class="more" data-act="go-sport">全部 ' + state.plans.length + ' 个 →</a></div>';
    var quick = state.plans.filter(function (p) { return ['hiit_burn', 'fullbody_beginner', 'push_day', 'pull_day', 'leg_day', 'stretch_cooldown'].indexOf(p.id) >= 0; });
    state.plans.forEach(function (p) { if (quick.length < 6 && quick.indexOf(p) < 0) quick.push(p); });
    html += '<div class="hscroll">' + quick.slice(0, 6).map(planCardHTML).join('') + '</div>';
    var last = null; try { last = planOf(localStorage.getItem(LS.last) || ''); } catch (e) {}
    if (last) {
      var lm = styleMeta(last.style), lastPhoto = !!PLAN_COVER_IDS[last.id];
      html += '<div class="sec-title">继续上次</div>' +
        '<div class="card plan-row" data-act="open-plan" data-id="' + esc(last.id) + '" style="cursor:pointer">' +
        '<div class="pr-cover sm style-' + esc(last.style || 'strength') + (lastPhoto ? ' hasphoto' : '') + '">' + planCoverImg(last, true) + '<span class="pr-ch">' + esc(lm.ch) + '</span></div>' +
        '<div class="pr-main"><div class="pr-name">' + esc(last.name) + '</div><div class="pr-sub">' + planMinutes(last) + ' 分钟 · ' + (STYLE_NAMES[last.style] || '力量训练') + ' ' + (last.bpm || 120) + ' BPM · 约 ' + planKcal(last) + ' 千卡</div></div>' +
        '<div class="pr-actions"><button class="btn primary sm" data-act="start-plan" data-id="' + esc(last.id) + '">开始</button></div></div>';
    }
    if (state.logs.length) {
      var l = state.logs[0];
      html += '<div class="sec-title">最近一次<span>' + esc(fmtDate(l.start)) + '</span><a class="more" data-act="go-tab" data-id="data">全部记录 →</a></div>' +
        '<div class="card last-row"><div class="lr-ic"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div><div class="lr-main"><div class="lr-name">' + esc(l.planName) + '</div><div class="lr-sub">耗时 ' + fmtMin(l.durationSec) + ' · 消耗 ' + kcalOfLog(l) + ' 千卡 · 完成 ' + l.setsDone + ' 组</div></div></div>';
    }
    return html;
  }

  /* ======================= 页面：运动（训练计划 + 动作库） ======================= */
  function planRowHTML(p) {
    var own = !p.builtin, meta = styleMeta(p.style);
    var hasPhoto = !!PLAN_COVER_IDS[p.id];
    return '<div class="card plan-row" data-act="open-plan" data-id="' + esc(p.id) + '" style="cursor:pointer">' +
      '<div class="pr-cover style-' + esc(p.style || 'strength') + (hasPhoto ? ' hasphoto' : '') + '">' + planCoverImg(p, false) + '<span class="pr-ch">' + esc(meta.ch) + '</span></div>' +
      '<div class="pr-main"><div class="pr-name">' + esc(p.name) + (own ? ' <span class="badge own">自建</span>' : '') + '</div>' +
      '<div class="pr-sub">' + esc(p.desc || '') + '</div>' +
      '<div class="pr-tags"><span>' + (p.items || []).length + ' 动作</span><span>' + planMinutes(p) + ' 分钟</span><span>' + planKcal(p) + ' 千卡</span><span>' + (STYLE_SHORT[p.style] || '力量') + '</span></div></div>' +
      '<div class="pr-actions"><button class="btn primary sm" data-act="start-plan" data-id="' + esc(p.id) + '">开始</button></div></div>';
  }
  function pageSport() {
    var segSub = state.sportSeg === 'library' ? '开源动作库 · 按肌群与器械筛选' : (state.sportSeg === 'outdoor' ? 'GPS 轨迹 · 距离 · 配速 · 计步' : '训练计划与动作库');
    var html = '<div class="page-head"><div><div class="ph-title">运动</div><div class="ph-sub">' + segSub + '</div></div>' +
      (state.sportSeg === 'plans' ? '<button class="btn primary sm" data-act="new-plan">＋ 新建计划</button>' : '') + '</div>';
    html += '<div class="seg" id="sport-seg">' +
      '<button class="seg-btn' + (state.sportSeg === 'plans' ? ' on' : '') + '" data-act="seg" data-id="plans">训练计划</button>' +
      '<button class="seg-btn' + (state.sportSeg === 'library' ? ' on' : '') + '" data-act="seg" data-id="library">动作库</button>' +
      '<button class="seg-btn' + (state.sportSeg === 'outdoor' ? ' on' : '') + '" data-act="seg" data-id="outdoor">户外跑</button></div>';
    if (state.sportSeg === 'outdoor') {
      html += '<div id="outdoor-box">' + outdoorHTML() + '</div>';
    } else if (state.sportSeg === 'plans') {
      html += '<div class="seg-count"><span>共 ' + state.plans.length + ' 个计划 · 每个计划自带配乐与节奏</span></div><div class="plan-list">';
      state.plans.forEach(function (p) { html += planRowHTML(p); });
      html += '</div><div class="empty" style="margin-top:12px">点「新建计划」把自己常练的动作串成一套，<br>每个动作会自动匹配节奏，整套用同一首配乐。</div>';
    } else {
      html += libraryHTML();
    }
    return html;
  }

  /* ======================= 动作库 ======================= */
  function filteredExercises() {
    var q = LIB.q.trim().toLowerCase();
    return state.exercises.filter(function (ex) {
      if (LIB.group !== '全部' && ex.groupName !== LIB.group) return false;
      if (LIB.equip !== '全部' && ex.equipmentName !== LIB.equip) return false;
      if (!q) return true;
      var hay = (ex.name + ' ' + (ex.nameEn || '') + ' ' + (ex.muscles || []).join(' ') + ' ' + ex.groupName + ' ' + ex.equipmentName).toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function exItemHTML(ex) {
    var img = exImgTag(ex, 0, "this.parentNode.classList.remove('hasimg');this.remove();", false);
    var ch = GROUP_CHARS[ex.groupName] || '练';
    return '<button class="ex-item" data-act="open-ex" data-id="' + esc(ex.id) + '">' +
      '<div class="ex-thumb ' + (img ? 'hasimg' : '') + '"><span class="ph">' + ch + '</span>' + img + (ex.douyin ? '<span class="dy-dot">抖音</span>' : '') + '</div>' +
      '<div class="ex-info"><div class="ex-name">' + esc(ex.name) + '</div>' +
      '<div class="ex-sub">' + esc(ex.groupName) + ' · ' + esc(ex.equipmentName) + ' · ' + esc(ex.levelName || '入门') + ' · ' + esc(ex.muscles && ex.muscles[0] || '') + '</div>' +
      '<div class="ex-bpm">节奏 ' + ex.bpm + ' BPM · ' + (ex.mode === 'time' ? ex.target + ' 秒/组' : ex.target + ' 次/组') + ' · 组间 ' + ex.rest + ' 秒</div></div>' +
      '<span class="ex-arrow">›</span></button>';
  }
  function libraryHTML() {
    var groups = ['全部'].concat(GROUP_ORDER);
    var html = '<div class="searchbox"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input id="lib-q" type="search" placeholder="搜索动作名、肌群、器械…" value="' + esc(LIB.q) + '"></div>';
    html += '<div class="chips" id="lib-groups">' + groups.map(function (g) { return '<button class="chip' + (LIB.group === g ? ' on' : '') + '" data-act="lib-group" data-id="' + esc(g) + '">' + esc(g) + '</button>'; }).join('') + '</div>';
    html += '<div class="chips" id="lib-equips">' + EQUIPS.map(function (g) { return '<button class="chip' + (LIB.equip === g ? ' on' : '') + '" data-act="lib-equip" data-id="' + esc(g) + '">' + esc(g) + '</button>'; }).join('') + '</div>';
    html += '<div class="lib-meta"><span id="lib-count"></span><span>数据 v' + esc(state.dataVersion) + ' · 开源 ' + state.exercises.filter(function (e) { return e.source === 'free-exercise-db'; }).length + ' / 自建 ' + state.exercises.filter(function (e) { return e.source === 'builtin'; }).length + '</span></div>';
    html += '<div class="ex-list" id="lib-list">' + filteredExercises().map(exItemHTML).join('') + '</div>';
    return html;
  }
  function bindLibrary() {
    var q = $('#lib-q');
    if (q) q.addEventListener('input', function () { LIB.q = this.value; var list = $('#lib-list'); var arr = filteredExercises(); list.innerHTML = arr.length ? arr.map(exItemHTML).join('') : '<div class="empty"><b>没有匹配的动作</b>换个关键词或清除筛选试试</div>'; var c = $('#lib-count'); if (c) c.textContent = '共 ' + arr.length + ' 个动作'; });
    var c = $('#lib-count'); if (c) c.textContent = '共 ' + filteredExercises().length + ' 个动作';
  }

  /* ======================= 页面：数据 ======================= */
  function pageData() {
    var st = computeStats(), now = new Date();
    var html = '<div class="page-head"><div><div class="ph-title">数据</div><div class="ph-sub">训练统计 · 只存在这台手机</div></div></div>';
    // 本周柱状图（周一到周日）
    var mon = new Date(now); mon.setDate(now.getDate() - ((now.getDay() + 6) % 7)); mon.setHours(0, 0, 0, 0);
    var days = [];
    for (var i = 0; i < 7; i++) {
      var d = new Date(mon); d.setDate(mon.getDate() + i); var k = dayKey(d);
      days.push({ label: '一二三四五六日'[i], min: Math.round((st.byDay[k] || 0) / 60), today: k === dayKey(now), future: d.getTime() > now.getTime() });
    }
    var maxMin = Math.max(10, Math.max.apply(null, days.map(function (x) { return x.min; })));
    html += '<div class="card week-card"><div class="wc-head"><div><b>本周训练</b><span>周一至周日 · 单位分钟</span></div>' +
      '<div class="wc-total"><b class="num">' + Math.round(st.weekSec / 60) + '</b> 分钟<br><b class="num">' + st.weekKcal + '</b> 千卡</div></div>' +
      '<div class="week-chart">' + days.map(function (x) {
        return '<div class="wc-col' + (x.today ? ' today' : '') + '"><span class="wc-val">' + (x.min || '') + '</span><div class="wc-bar' + (x.min ? '' : ' zero') + '" style="height:' + Math.max(3, Math.round(x.min / maxMin * 64)) + 'px"></div><span class="wc-lab">' + x.label + '</span></div>';
      }).join('') + '</div></div>';
    // 本月统计
    var monthStart = new Date(now.getFullYear(), now.getMonth(), 1), mCount = 0, mSec = 0, mKcal = 0;
    state.logs.forEach(function (l) { if (new Date(l.start) >= monthStart) { mCount++; mSec += l.durationSec || 0; mKcal += kcalOfLog(l); } });
    html += '<div class="stat-grid two">' +
      '<div class="stat-box"><b class="num">' + mCount + '<small>次</small></b><span>本月训练</span></div>' +
      '<div class="stat-box"><b class="num">' + Math.round(mSec / 60) + '<small>分钟</small></b><span>本月时长</span></div>' +
      '<div class="stat-box"><b class="num">' + mKcal + '<small>千卡</small></b><span>本月消耗</span></div>' +
      '<div class="stat-box"><b class="num">' + st.streak + '<small>天</small></b><span>连续打卡</span></div></div>';
    // 近 12 周热力图
    var gs = new Date(mon); gs.setDate(gs.getDate() - 77);
    var cells = '';
    for (var w = 0; w < 12; w++) {
      for (var dd = 0; dd < 7; dd++) {
        var day = new Date(gs); day.setDate(gs.getDate() + w * 7 + dd);
        var key = dayKey(day), secD = st.byDay[key] || 0, m = secD > 0 ? Math.max(1, Math.round(secD / 60)) : 0;
        var lv = m <= 0 ? 0 : (m < 10 ? 1 : (m < 20 ? 2 : (m < 35 ? 3 : 4)));
        var cls = 'heat-cell l' + lv + (key === dayKey(now) ? ' today' : '') + (day.getTime() > now.getTime() ? ' future' : '');
        cells += '<i class="' + cls + '" title="' + (day.getMonth() + 1) + '月' + day.getDate() + '日 ' + m + ' 分钟"></i>';
      }
    }
    html += '<div class="card heat-card"><div class="heat-title">训练热力图<span>近 12 周</span></div><div class="heat-grid">' + cells + '</div>' +
      '<div class="heat-legend">少 <i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i> 多</div></div>';
    // 体重卡片
    var weight = +state.settings.weight || 91;
    html += '<div class="card weight-card"><div class="weight-top"><div class="wt-main"><span>体重</span><b class="num">' + weight.toFixed(1) + '</b><em>kg</em></div><button class="btn soft sm" data-act="weight-open">记录体重</button></div>';
    if (state.body.length) {
      html += '<div class="weight-list">' + state.body.slice(0, 4).map(function (r) { return '<div class="wl-row"><span>' + esc(fmtShort(r.ts)) + '</span><b class="num">' + (+r.kg).toFixed(1) + ' kg</b></div>'; }).join('') + '</div>';
    } else {
      html += '<div class="dim" style="font-size:12px;margin-top:6px">记录体重后，消耗千卡估算会更准（MET × 体重 × 时长）</div>';
    }
    html += '</div>';
    // 历史记录
    if (!state.logs.length) {
      html += '<div class="empty" style="margin-top:14px"><b>还没有训练记录</b>去「运动」开一套计划，练完会自动记录</div>';
      return html;
    }
    html += '<div class="sec-title">历史记录<span>共 ' + state.logs.length + ' 条</span></div><div class="plan-list">';
    state.logs.slice(0, 60).forEach(function (l) {
      var open = state.logOpen === l.id;
      html += '<div class="card log-card"><div class="log-top"><span class="log-name">' + esc(l.planName) + '</span><span class="log-date">' + fmtDate(l.start) + '</span></div>' +
        (l.outdoor
          ? '<div class="log-meta"><span>距离 <b>' + ((l.distanceM || 0) / 1000).toFixed(2) + ' 公里</b></span><span>用时 <b>' + fmtMin(l.durationSec) + '</b></span>' + (l.pace && l.pace !== '--' ? '<span>配速 <b>' + esc(l.pace) + ' /公里</b></span>' : '') + (l.cadence ? '<span>步频 <b>' + l.cadence + ' 步/分</b></span>' : '') + '<span>消耗 <b>' + kcalOfLog(l) + ' 千卡</b></span></div>' +
            '<div style="display:flex;justify-content:flex-end"><button class="log-del" data-act="del-log" data-id="' + esc(l.id) + '">删除</button></div></div>'
          : '<div class="log-meta"><span>用时 <b>' + fmtMin(l.durationSec) + '</b></span><span>消耗 <b>' + kcalOfLog(l) + ' 千卡</b></span><span>完成 <b>' + l.setsDone + '/' + l.totalSets + '</b> 组</span>' + (l.reps ? '<span>累计 <b>' + l.reps + '</b> 次</span>' : '') + '</div>' +
            (open ? '<div class="log-items">' + (l.results || []).map(function (r) { return esc(r.name) + ' 第' + r.set + '组：' + r.done + (r.mode === 'time' ? ' 秒' : ' 次') + (r.mode === 'reps' && r.target ? ' / 目标 ' + r.target : ''); }).join('<br>') + '</div>' : '') +
            '<div style="display:flex;justify-content:space-between"><button class="log-del" data-act="toggle-log" data-id="' + esc(l.id) + '">' + (open ? '收起明细 ▲' : '查看明细 ▼') + '</button><button class="log-del" data-act="del-log" data-id="' + esc(l.id) + '">删除</button></div></div>');
    });
    html += '</div>';
    return html;
  }

  /* ======================= 页面：我的 ======================= */
  function fmtCheckTime(t) { var d = new Date(t); return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function updateBoxHTML() {
    var ins = state.install, v = state.update;
    var nowLw = (state.lwInfo && state.lwInfo.changed && !state.checking)
      ? '<div class="lw-now"><b>✅ 本次已轻量更新</b><span>' + esc(state.lwInfo.summary) + '，只下载了 ' + esc(state.lwInfo.sizeText) + '，不用重装 App</span></div>' : '';
    if (state.checking) {
      return nowLw + '<div class="ub-title">正在检查更新…</div><div class="muted">' + esc(state.checkStage || '正在连接更新源…') + '</div><div class="dim" style="font-size:11.5px;margin-top:4px">依次尝试 GitHub raw / jsDelivr 等 ' + UPDATE_SOURCES.length + ' 个更新源，每个最多等 6–8 秒；发现新版会弹出更新内容</div><div class="dim" style="font-size:11.5px;margin-top:2px">当前 App v' + esc(state.appVersion) + ' · 动作库 v' + esc(state.dataVersion) + '（' + state.exercises.length + ' 个动作）</div>';
    }
    if (ins && ins.status === 'downloading') {
      if (ins.mode === 'lite') {
        return '<div class="ub-title">正在下载 App 轻量包 v' + esc(v.app_version) + '…</div><div class="progress"><i style="width:' + ins.pct + '%"></i></div><div class="muted num">' + ins.pct + '% · ' + (ins.stage === 'unzip' ? '校验通过，正在解压应用…' : '校验 SHA-256 后自动应用并重启，不用重装 App') + '</div>';
      }
      return '<div class="ub-title">正在下载 v' + esc(v.app_version) + '…</div><div class="progress"><i style="width:' + ins.pct + '%"></i></div><div class="muted num">' + ins.pct + '% · 下载完成后自动调起系统安装，请点“安装”</div>';
    }
    if (ins && ins.status === 'applying') {
      return '<div class="ub-title">轻量更新已应用，正在重启 App…</div><div class="muted">新版本 v' + esc(v.app_version) + ' 的资源已切换完成，重启后生效。</div>';
    }
    if (ins && ins.status === 'permission') {
      return '<div class="ub-title">需要允许安装未知应用</div><div class="muted" style="margin-bottom:8px">安装包已下载并校验完成。请在系统设置里为本应用打开“允许安装未知应用”，返回后点下面按钮继续。</div><button class="btn primary sm" data-act="install">继续安装</button>';
    }
    if (ins && ins.status === 'installing') {
      return '<div class="ub-title">正在调起系统安装器…</div><div class="muted">如果没有弹出安装界面，请回到桌面通知栏点击下载完成的 APK。</div>';
    }
    if (ins && ins.status === 'error') {
      var fullBtn2 = (ins.mode === 'lite' && state.updateLite && v && v.apk_url) ? '<button class="btn soft sm" data-act="install-full" style="margin-left:8px">下载完整包</button>' : '';
      return '<div class="ub-title" style="color:var(--danger)">更新失败</div><div class="muted" style="margin-bottom:8px">' + esc(ins.msg) + '</div><button class="btn primary sm" data-act="install">重试</button>' + fullBtn2;
    }
    if (v) {
      if (state.updateLite) {
        return nowLw + '<div class="ub-title">发现新版本 v' + esc(v.app_version) + '（支持轻量更新）</div>' +
          '<div class="muted">当前 v' + esc(state.appVersion) + ' · 只下载约 ' + fmtSize(state.updateLite.size || 0) + ' 的变更资源，不用下载 ' + (v.apk_size ? (v.apk_size / 1048576).toFixed(1) + ' MB 完整安装包' : '完整安装包') + '</div>' +
          '<div class="ul-log">' + changelogHTML(v.changelog) + '</div>' +
          '<button class="btn primary" data-act="install" style="width:100%">立即轻量更新（约 ' + fmtSize(state.updateLite.size || 0) + '）</button>' +
          '<div class="dim" style="font-size:11px;margin-top:6px">校验 SHA-256 和文件清单后自动应用并重启；不需要重新安装 APK，数据不受影响</div>' + updateLogHTML();
      }
      return nowLw + '<div class="ub-title">发现新版本 v' + esc(v.app_version) + '</div>' +
        '<div class="muted">当前 v' + esc(state.appVersion) + (v.apk_size ? ' · 安装包 ' + (v.apk_size / 1048576).toFixed(1) + ' MB' : '') + '</div>' +
        '<div class="ul-log">' + changelogHTML(v.changelog) + '</div>' +
        '<button class="btn primary" data-act="install" style="width:100%">立即更新（下载并安装）</button>' +
        '<div class="dim" style="font-size:11px;margin-top:6px">下载后自动校验 SHA-256；安装包来自 GitHub Release，数据不受影响</div>' + updateLogHTML();
    }
    if (state.updateError) {
      return '<div class="ub-title" style="color:var(--danger)">上次检查失败</div><div class="muted">' + esc(state.updateError) + '</div>' + (state.lastCheck ? '<div class="dim" style="font-size:11.5px;margin-top:4px">上次检查：' + fmtCheckTime(state.lastCheck) + ' · 当前 App v' + esc(state.appVersion) + ' · 动作库 v' + esc(state.dataVersion) + '（' + state.exercises.length + ' 个动作）</div>' : '') + updateLogHTML();
    }
    if (!state.lastCheck) {
      return '<div class="ub-title">等待检查更新</div><div class="muted">App v' + esc(state.appVersion) + ' · 动作库 v' + esc(state.dataVersion) + '（' + state.exercises.length + ' 个动作）</div>';
    }
    return nowLw + '<div class="ub-title" style="color:var(--ok)">✓ 已是最新版本</div><div class="muted">App ' + esc(appVerLabel()) + ' · 动作库 v' + esc(state.dataVersion) + '（' + state.exercises.length + ' 个动作）· AI 示范视频 ' + demoCount() + ' 个</div>' + (state.dataError ? '<div class="dim" style="font-size:11.5px;margin-top:4px;color:var(--danger)">' + esc(state.dataError) + '</div>' : '') +
      '<div class="dim" style="font-size:11.5px;margin-top:4px">上次检查：' + fmtCheckTime(state.lastCheck) + (state.updateSource ? ' · 更新源：' + esc(state.updateSource) : '') + (state.lastCheckMs ? ' · 耗时 ' + (state.lastCheckMs < 1000 ? state.lastCheckMs + ' 毫秒' : (state.lastCheckMs / 1000).toFixed(1) + ' 秒') : '') + (state.lastCheckBytes ? ' · 版本信息 ' + fmtSize(state.lastCheckBytes) : '') + '</div>' + updateLogHTML();
  }
  function pageMine() {
    var s = state.settings, st = computeStats(), medals = computeMedals(st);
    var onCount = medals.filter(function (m) { return m.on; }).length;
    var html = '<div class="page-head"><div><div class="ph-title">我的</div></div></div>';
    html += '<div class="card profile-card"><div class="avatar lg">' + esc((s.nickname || '自健').slice(0, 1)) + '</div>' +
      '<div class="pf-main"><div class="pf-name">' + esc(s.nickname || '自健') + '</div>' +
      '<div class="pf-sub">身高 ' + (+s.height || 180) + ' cm · 体重 ' + (+s.weight || 91).toFixed(1) + ' kg</div>' +
      '<div class="pf-goal">每日目标 ' + (+s.dailyMin || 30) + ' 分钟 · ' + (+s.dailyKcal || 300) + ' 千卡 · ' + (+s.dailySets || 15) + ' 组</div></div>' +
      '<button class="btn soft sm" data-act="edit-profile">编辑</button></div>';
    html += '<div class="sec-title">我的勋章<span>已点亮 ' + onCount + ' / ' + medals.length + '</span></div>';
    html += '<div class="badge-grid">' + medals.map(function (m) {
      return '<div class="medal ' + (m.on ? 'on' : 'off') + '" title="' + esc(m.desc) + '"><div class="medal-ic" style="background:' + m.c + '">' + esc(m.ch) + '</div><div class="medal-name">' + esc(m.name) + '</div></div>';
    }).join('') + '</div>';

    html += '<div class="set-block"><h3>节奏与音乐</h3><div class="card set-card">';
    var styleOpts = [['plan', '跟随计划'], ['warmup', '热身激活 100'], ['strength', '力量训练 120'], ['hiit', 'HIIT 燃脂 148'], ['stretch', '拉伸放松 72'], ['local', '本地音乐']];
    html += '<div style="padding:12px 0;border-bottom:1px solid var(--line)"><div class="sr-title" style="font-size:14.5px;font-weight:700">配乐风格</div><div class="sr-desc" style="font-size:12px;color:var(--muted);margin:1px 0 8px">' + (s.style === 'local' ? ('本地音乐：' + esc(s.musicName || '未选择文件')) : '默认跟随每个计划自带的配乐；也可以固定一种，或用自己的本地音乐') + '</div>' +
      '<div class="chips">' + styleOpts.map(function (o) { return '<button class="chip' + (s.style === o[0] ? ' on' : '') + '" data-act="set-style" data-id="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div></div>';
    html += '<div style="padding:12px 0;border-bottom:1px solid var(--line)"><div class="sr-title" style="font-size:14.5px;font-weight:700">节拍模式</div><div class="sr-desc" style="font-size:12px;color:var(--muted);margin:1px 0 8px">“音乐+节拍”会在音乐之上叠加清晰的每拍提示音</div><div class="chips">' +
      ['music', 'both', 'beat', 'off'].map(function (m) { return '<button class="chip' + (s.mode === m ? ' on' : '') + '" data-act="set-mode" data-id="' + m + '">' + MODE_NAMES[m] + '</button>'; }).join('') + '</div></div>';
    html += '<div class="slider-row"><div class="sl-top"><label>节拍速度</label><span id="bpm-val" class="num">' + s.bpm + ' BPM</span></div><input type="range" id="set-bpm" min="60" max="180" step="1" value="' + s.bpm + '"><div class="dim" style="font-size:11.5px">训练时每个动作会自动切换到它自己的推荐 BPM（例如深蹲 100、HIIT 148）</div></div>';
    var metBpm = clampInt(s.metBpm, 40, 200, 120);
    html += '<div class="met-box" id="met-box"><div class="met-head"><div><div class="sr-title" style="font-size:14.5px;font-weight:700">节奏器（节拍器）</div><div class="sr-desc" style="font-size:12px;color:var(--muted);margin-top:1px">独立节拍器：点开始跟着“哒、哒、哒、哒”练；也可边练边点「跟着点」测自己的速度（连点 2 下以上）</div></div></div>' +
      '<div class="met-pulse' + (MET.on ? ' on' : '') + '" id="met-pulse"><span id="met-phase">' + (MET.on ? '准备' : '待机') + '</span><b id="met-bpm-val" class="num">' + metBpm + '</b><small>BPM</small></div>' +
      '<div class="met-dots" id="met-dots"><i></i><i></i><i></i><i></i></div>' +
      '<div class="met-ctl"><button class="btn soft sm" data-act="met-minus">−5</button><input type="range" id="met-bpm" min="40" max="200" step="1" value="' + metBpm + '"><button class="btn soft sm" data-act="met-plus">＋5</button></div>' +
      '<div class="met-actions"><button class="btn ' + (MET.on ? 'danger' : 'primary') + ' sm" data-act="met-toggle">' + (MET.on ? '■ 停止节奏器' : '▶ 开始节奏器') + '</button><button class="btn soft sm" data-act="met-tap">跟着点（测速度）</button></div></div>';
    html += '<div class="slider-row"><div class="sl-top"><label>总音量</label><span id="vol-val" class="num">' + Math.round(s.volume * 100) + '%</span></div><input type="range" id="set-vol" min="0" max="1" step="0.05" value="' + s.volume + '"></div>';
    html += '<div class="slider-row"><div class="sl-top"><label>音乐音量</label><span id="mvol-val" class="num">' + Math.round(s.musicVol * 100) + '%</span></div><input type="range" id="set-mvol" min="0" max="1" step="0.05" value="' + s.musicVol + '"></div>';
    html += '<div class="slider-row" style="padding-bottom:10px"><div class="sl-top"><label>节拍音量</label><span id="bvol-val" class="num">' + Math.round(s.beatVol * 100) + '%</span></div><input type="range" id="set-bvol" min="0" max="1" step="0.05" value="' + s.beatVol + '"></div>';
    html += '<div class="set-row"><div class="sr-main"><div class="sr-title">跟拍自动计数</div><div class="sr-desc">做次数型动作时，按下面的“训练节奏”每隔几拍自动记 1 次，做满目标次数自动进入休息（不是每拍都算 1 次）</div></div><div class="switch' + (s.follow ? ' on' : '') + '" data-act="toggle" data-id="follow"></div></div>';
    var tNow = tempoInfo();
    html += '<div style="padding:12px 0;border-bottom:1px solid var(--line)"><div class="sr-title" style="font-size:14.5px;font-weight:700">训练节奏（跟拍计数速度）</div><div class="sr-desc" style="font-size:12px;color:var(--muted);margin:1px 0 8px">觉得数得太快就选“慢速”：次数型动作至少隔这么久才自动记 1 次，音乐节拍和时长型动作不受影响。当前：' + tNow.name + '，约 ' + tNow.sec + ' 秒 1 次</div><div class="chips">' +
      ['slow', 'normal', 'fast'].map(function (k) { var t = TEMPO_MODES[k]; return '<button class="chip' + (s.tempo === k ? ' on' : '') + '" data-act="set-tempo" data-id="' + k + '">' + t.name + ' · 约 ' + t.sec + ' 秒/次</button>'; }).join('') + '</div></div>';
    html += '<div class="set-row"><div class="sr-main"><div class="sr-title">步频自动配乐（户外跑 / 健走）</div><div class="sr-desc">运动中用“运动与健身”计步传感器测你的实时步频（每分钟多少步），配乐速度自动跟着步频走：跑步对齐 130–195、健走对齐 80–145 BPM，每拍正好踩一步；步频变了音乐跟着变。选了本地音乐时按比例保调变速（基准：跑 165 / 走 115 步/分，微调 0.85–1.15 倍，只是贴近步频，不是精确对齐原曲）；没开计步权限时用 GPS 速度粗估</div></div><div class="switch' + (s.cadenceMusic ? ' on' : '') + '" data-act="toggle" data-id="cadenceMusic"></div></div>';
    html += '<div class="set-row"><div class="sr-main"><div class="sr-title">倒计时与提示音</div><div class="sr-desc">最后 3 秒“滴”声，开始/休息/结束有提示音</div></div><div class="switch' + (s.cues ? ' on' : '') + '" data-act="toggle" data-id="cues"></div></div>';
    html += '<div class="set-row"><div class="sr-main"><div class="sr-title">震动反馈</div><div class="sr-desc">开始、完成一组、结束时震动</div></div><div class="switch' + (s.vibrate ? ' on' : '') + '" data-act="toggle" data-id="vibrate"></div></div>';
    html += '<div class="set-row"><div class="sr-main"><div class="sr-title">AI 人物示范动作</div><div class="sr-desc">动作详情和训练中优先显示 AI 真人示范视频（高清竖屏、分步讲解，首次在线加载约 1–2 MB 后存到本机，离线可看；可 0.5× 慢放、点步骤跳转）；还没出视频的动作继续用 AI 教练「' + AI_COACH_NAME + '」矢量示范兜底。关闭后两样都不显示</div></div><div class="switch' + (s.aiDemo ? ' on' : '') + '" data-act="toggle" data-id="aiDemo"></div></div>';
    html += '<div class="set-row"><div class="sr-main"><div class="sr-title">AI 要领语音讲解（插播）</div><div class="sr-desc">每个动作只在开始时讲一次动作要领和呼吸方法；训练中不反复念叨、不逐组重复（调用手机系统中文语音；没装语音引擎时只显示文字）</div></div><div class="switch' + (s.aiVoice ? ' on' : '') + '" data-act="toggle" data-id="aiVoice"></div></div>';
    html += '<div class="set-row"><div class="sr-main"><div class="sr-title">运动时呼吸方法提醒</div><div class="sr-desc">训练中一直显示当前动作的呼吸方法（例如“下放时吸气，起身发力时呼气”）和吸/呼节奏提示；开始动作时语音里也会讲一次呼吸方法，不频繁打断</div></div><div class="switch' + (s.breathCue !== false ? ' on' : '') + '" data-act="toggle" data-id="breathCue"></div></div>';
    html += '<div class="set-row"><div class="sr-main"><div class="sr-title">试听当前节奏</div><div class="sr-desc">播放 8 秒音乐并叠加节拍，确认音量和速度</div></div><button class="btn ghost sm" data-act="preview">' + (state.previewing ? '停止试听' : '试听') + '</button></div>';
    html += '</div></div>';

    html += '<div class="set-block"><h3>本地音乐</h3><div class="card set-card">';
    html += '<div class="set-row"><div class="sr-main"><div class="sr-title">' + (s.musicName ? esc(s.musicName) : '未选择音乐文件') + '</div><div class="sr-desc">' + (s.musicName ? ('已存到 App 内部 · ' + (s.musicSize / 1048576).toFixed(1) + ' MB，训练时循环播放并叠加节拍') : '可以从手机里挑一首 MP3 / M4A，离线播放，只在本机保存') + '</div></div><button class="btn ghost sm" data-act="pick-music">' + (s.musicName ? '更换' : '选择') + '</button></div>';
    if (s.musicName) html += '<div class="set-row"><div class="sr-main"><div class="sr-title" style="color:var(--danger)">移除本地音乐</div></div><button class="btn danger sm" data-act="remove-music">移除</button></div>';
    html += '</div></div>';

    html += '<div class="set-block"><h3>训练偏好</h3><div class="card set-card">';
    html += '<div class="set-row"><div class="sr-main"><div class="sr-title">默认组间休息</div><div class="sr-desc">新建计划时的默认休息秒数</div></div><input type="number" class="set-select" id="set-rest" min="0" max="600" step="5" value="' + (s.restDefault || 60) + '" style="width:86px;text-align:center"></div>';
    html += '<div class="set-row"><div class="sr-main"><div class="sr-title">训练时屏幕常亮</div><div class="sr-desc">进入训练页自动保持亮屏，退出后恢复</div></div><div class="switch' + (s.keepOn ? ' on' : '') + '" data-act="toggle" data-id="keepOn"></div></div>';
    html += '</div></div>';

    // v2.8.0 久坐提醒
    refreshPermsState(); refreshSteps();
    var sc = sitCfg(), sitPerm = permGranted('notification');
    html += '<div class="set-block"><h3>久坐提醒</h3><div class="card set-card">';
    html += '<div class="set-row"><div class="sr-main"><div class="sr-title">久坐提醒</div><div class="sr-desc">每隔一段时间发系统通知，提醒你起身活动 2 分钟（原生后台闹钟，App 退到后台也会提醒；训练和户外运动进行中自动静音；夜间安静时段不发）</div></div><div class="switch' + (sc.on ? ' on' : '') + '" data-act="toggle" data-id="sitOn"></div></div>';
    if (sc.on) {
      html += '<div style="padding:12px 0;border-bottom:1px solid var(--line)"><div class="sr-title" style="font-size:14.5px;font-weight:700">提醒间隔</div><div class="sr-desc" style="font-size:12px;color:var(--muted);margin:1px 0 8px">坐着的提醒间隔，当前每 ' + sc.interval + ' 分钟提醒一次</div><div class="chips">' +
        [30, 45, 60, 90, 120].map(function (m) { return '<button class="chip' + (sc.interval === m ? ' on' : '') + '" data-act="sit-interval" data-id="' + m + '">每 ' + m + ' 分钟</button>'; }).join('') + '</div></div>';
      var hourOpts = function (sel) { var o = ''; for (var h = 0; h < 24; h++) o += '<option value="' + h + '"' + (h === sel ? ' selected' : '') + '>' + padHour(h) + '</option>'; return o; };
      html += '<div class="set-row"><div class="sr-main"><div class="sr-title">夜间安静时段</div><div class="sr-desc">这段时间不发提醒，避免睡觉被吵到；到结束时间后自动恢复</div></div><div class="sit-quiet"><select id="sit-qs" class="set-select">' + hourOpts(sc.qs) + '</select><span>至</span><select id="sit-qe" class="set-select">' + hourOpts(sc.qe) + '</select></div></div>';
      if (!sitPerm) html += '<div class="set-row"><div class="sr-main"><div class="sr-title">通知权限未开启<span class="sit-warn">未开启</span></div><div class="sr-desc">没有通知权限收不到久坐提醒，点右边去开启</div></div><button class="btn primary sm" data-act="perm-ask" data-id="notification">去开启</button></div>';
      html += '<div class="set-row"><div class="sr-main"><div class="sr-title">测试久坐提醒</div><div class="sr-desc">立刻发一条系统通知，确认手机能收到（手机需允许自健发通知）</div></div><button class="btn ghost sm" data-act="sit-test">发测试通知</button></div>';
    }
    html += '</div></div>';

    html += '<div class="set-block"><h3>权限与传感器</h3><div class="card set-card">';
    refreshPermsState();
    var permRows = [
      ['location', '定位', '户外跑的 GPS 轨迹、距离和配速（仅使用 App 时定位，位置只存本机）'],
      ['activity', '运动与健身', '读取手机计步传感器，首页/户外页显示今日步数（Android 10 及以上需要）'],
      ['notification', '通知', '训练或户外运动完成后发一条系统通知提醒']
    ];
    permRows.forEach(function (r) {
      var on = permGranted(r[0]);
      html += '<div class="perm-row"><div class="prm-main"><div class="sr-title">' + r[1] + '<span class="perm-badge ' + (on ? 'on' : 'off') + '">' + (on ? '已开启' : '未开启') + '</span></div><div class="sr-desc">' + r[2] + '</div></div>' + (on ? '' : '<button class="btn primary sm" data-act="perm-ask" data-id="' + r[0] + '">去开启</button>') + '</div>';
    });
    html += '<div class="set-row"><div class="sr-main"><div class="sr-title">系统应用设置</div><div class="sr-desc">如果点“去开启”后系统不再弹窗（之前选过拒绝），到这里手动打开权限</div></div><button class="btn ghost sm" data-act="open-app-settings">打开</button></div>';
    html += '<div class="set-row"><div class="sr-main"><div class="sr-title">训练完成发通知</div><div class="sr-desc">完成训练或户外运动后发系统通知（需要上面的通知权限）</div></div><div class="switch' + (s.notifyDone ? ' on' : '') + '" data-act="toggle" data-id="notifyDone"></div></div>';
    html += '</div></div>';

    html += '<div class="set-block"><h3>版本与更新</h3><div class="card set-card">';
    html += '<div class="kv"><span>App 版本</span><b>v' + esc(state.appVersion) + (state.liteActive ? '（轻量更新，安装包 v' + esc(state.nativeVersion) + '）' : '') + '</b></div>';
    html += '<div class="kv"><span>动作库数据版本</span><b>v' + esc(state.dataVersion) + ' · ' + state.exercises.length + ' 个动作</b></div>';
    html += '<div class="kv"><span>AI 真人示范视频</span><b>已上线 ' + demoCount() + ' 个动作 · 本机已缓存 ' + Object.keys(demoUrls).length + ' 个</b></div>';
    html += '<div class="kv"><span>开源动作（free-exercise-db）</span><b>' + state.exercises.filter(function (e) { return e.source === 'free-exercise-db'; }).length + ' 个</b></div>';
    html += '<div class="kv"><span>抖音教学链接（仅元信息）</span><b>' + state.exercises.filter(function (e) { return e.douyin; }).length + ' 个</b></div>';
    html += '<div class="set-row" style="padding-top:12px"><div class="sr-main"><div class="sr-title">检查更新</div><div class="sr-desc">每次启动 App 自动检查：发现新版 App 会弹窗列出更新内容，可一键下载安装；动作库、训练计划、AI 示范视频走「轻量更新」，只下十几 KB 的增量内容，不用重装。手动点下面按钮也会立即显示进度和结果</div></div><button class="btn primary sm" id="btn-check-update" data-act="check-update"' + (state.checking ? ' disabled' : '') + '>' + (state.checking ? '检查中…' : '检查更新') + '</button></div>';
    html += '<div class="update-box" id="update-box">' + updateBoxHTML() + '</div>';
    html += '<div class="dim" style="font-size:11.5px;line-height:1.6;padding:8px 0 6px">更新源（按顺序自动尝试）：GitHub raw → jsDelivr CDN → jsDelivr Fastly → jsDelivr Gcore<br>APK 下载：GitHub Release 直链<br>轻量更新：轻量补丁（动作库 / 训练计划）+ AI 示范视频索引与视频按需下载，都不重装 App<br>每个源最多等 6–8 秒；全部失败会显示「上次检查失败」和原因，不会再说“已是最新”。</div>';
    html += '</div></div>';

    html += '<div class="set-block"><h3>关于</h3><div class="card set-card"><div style="padding:12px 0;font-size:13px;line-height:1.7;color:var(--muted)">自健 FitSelf 是个人自用的运动健康工具（界面仿华为运动健康）：动作数据来自开源 free-exercise-db，抖音仅保存标题和原视频链接、不下载视频，点击跳转抖音观看；训练记录、体重和设置只保存在本机，不上传任何服务器。消耗千卡为按 MET × 体重 × 时长的估算值，仅供参考。<br><br>配乐与节拍全部由手机实时合成，无版权素材，断网也能用。动作示意图来自开源 free-exercise-db，训练封面为内置图片，全部打包在 App 内，离线可见。</div></div></div>';
    return html;
  }
  function bindSettings() {
    var bpm = $('#set-bpm'); if (bpm) bpm.addEventListener('input', function () { $('#bpm-val').textContent = this.value + ' BPM'; });
    if (bpm) bpm.addEventListener('change', function () { state.settings.bpm = +this.value; saveSettings(); applySettingsToRhythm(); });
    var vol = $('#set-vol'); if (vol) vol.addEventListener('input', function () { $('#vol-val').textContent = Math.round(this.value * 100) + '%'; state.settings.volume = +this.value; Rhythm.setVolume(+this.value); });
    if (vol) vol.addEventListener('change', function () { saveSettings(); });
    var mvol = $('#set-mvol'); if (mvol) mvol.addEventListener('input', function () { $('#mvol-val').textContent = Math.round(this.value * 100) + '%'; state.settings.musicVol = +this.value; Rhythm.setMusicVol(+this.value); });
    if (mvol) mvol.addEventListener('change', function () { saveSettings(); });
    var bvol = $('#set-bvol'); if (bvol) bvol.addEventListener('input', function () { $('#bvol-val').textContent = Math.round(this.value * 100) + '%'; state.settings.beatVol = +this.value; Rhythm.setBeatVol(+this.value); });
    if (bvol) bvol.addEventListener('change', function () { saveSettings(); });
    var rest = $('#set-rest'); if (rest) rest.addEventListener('change', function () { state.settings.restDefault = Math.max(0, Math.min(600, +this.value || 60)); saveSettings(); });
    var mb = $('#met-bpm'); if (mb) mb.addEventListener('input', function () { metSetBpm(this.value, false); });
    if (mb) mb.addEventListener('change', function () { metSetBpm(this.value, false); });
    var sqs = $('#sit-qs'); if (sqs) sqs.addEventListener('change', function () { state.settings.sitQuietStart = clampInt(this.value, 0, 23, 22); saveSettings(); applySitReminder(); });
    var sqe = $('#sit-qe'); if (sqe) sqe.addEventListener('change', function () { state.settings.sitQuietEnd = clampInt(this.value, 0, 23, 8); saveSettings(); applySitReminder(); });
  }

  /* ======================= 底部弹层：计划详情 / 动作详情 / 编辑器 / 资料 / 体重 ======================= */
  function openSheetHTML(html) { $('#sheet-body').innerHTML = '<div class="sheet-bar"></div><button class="sheet-close" data-act="close-sheet">✕</button>' + html; $('#sheet').classList.remove('hidden'); $('#sheet-body').scrollTop = 0; }
  function closeSheet() { $('#sheet').classList.add('hidden'); state.editing = null; state.sheet = null; }
  function renderPlanSheet(planId) {
    var p = planOf(planId); if (!p) { closeSheet(); return; }
    state.sheet = { type: 'plan', id: planId };
    var own = !p.builtin, html = '';
    html += '<div class="sheet-title">' + esc(p.name) + (own ? ' <span class="badge own">自建</span>' : '') + '</div>';
    html += '<div class="sheet-sub">' + esc(p.desc || '') + '</div>';
    html += '<div class="tag-row"><span class="chip accent">约 ' + planMinutes(p) + ' 分钟</span><span class="chip">' + (p.items || []).length + ' 个动作</span><span class="chip">约 ' + planKcal(p) + ' 千卡</span><span class="chip acid">配乐 ' + (STYLE_NAMES[p.style] || '力量训练') + ' ' + (p.bpm || 120) + ' BPM</span></div>';
    html += '<div class="section-label">动作清单</div><div class="plan-items">';
    (p.items || []).forEach(function (it, i) {
      var ex = exOf(it.ex); if (!ex) return;
      html += '<div class="pi-row"><span class="pi-idx">' + (i + 1) + '</span><span class="pi-name">' + esc(ex.name) + '</span><span class="pi-spec">' + it.sets + ' 组 × ' + it.target + (ex.mode === 'time' ? ' 秒' : ' 次') + ' · 休 ' + (it.rest != null ? it.rest : ex.rest) + 's</span></div>';
    });
    html += '</div>';
    html += '<div class="sheet-actions"><button class="btn primary lg" data-act="start-ai-follow" data-id="' + esc(p.id) + '" style="flex-basis:100%">🎯 AI 跟练（' + AI_COACH_NAME + '带练）</button><button class="btn soft lg" data-act="start-plan" data-id="' + esc(p.id) + '" style="flex-basis:100%">▶ 普通训练（自己按节拍）</button>';
    if (p.douyinUrl) html += '<button class="btn ghost" data-act="open-url" data-id="' + esc(p.douyinUrl) + '">抖音跟练视频</button>';
    if (own) html += '<button class="btn ghost" data-act="edit-plan" data-id="' + esc(p.id) + '">编辑计划</button><button class="btn danger" data-act="del-plan" data-id="' + esc(p.id) + '">删除</button>';
    html += '</div><div style="height:8px"></div>';
    openSheetHTML(html);
  }
  function renderExSheet(exId) {
    var ex = exOf(exId); if (!ex) { closeSheet(); return; }
    state.sheet = { type: 'ex', id: exId };
    var cnt = exImgCount(ex), fi = cnt ? (state.exFrame % cnt) : 0;
    var html = '<div class="sheet-title">' + esc(ex.name) + '</div><div class="sheet-sub">' + esc(ex.nameEn || '') + ' · 来源：' + (ex.source === 'builtin' ? '自建动作' : 'free-exercise-db 开源库') + '</div>';
    html += '<div class="sheet-hero ' + (cnt ? 'hasimg' : '') + '" data-act="frame" data-id="' + exId + '"><span class="ph">' + (GROUP_CHARS[ex.groupName] || '练') + '</span>' + (cnt ? exImgTag(ex, fi, "this.parentNode.classList.remove('hasimg');this.remove();", true) : '') + (cnt > 1 ? '<span class="frame-tag">' + (fi + 1) + '/' + cnt + ' · 点图切换</span>' : '') + '</div>';
    html += '<div class="tag-row"><span class="chip accent">' + esc(ex.groupName) + '</span><span class="chip">' + esc(ex.equipmentName) + '</span><span class="chip">' + esc(ex.levelName || '入门') + '</span><span class="chip acid">节奏 ' + ex.bpm + ' BPM</span><span class="chip">每 ' + tempoBpr(ex.bpm, ex.beatsPerRep || 1) + ' 拍 1 次（约 ' + tempoRepSec(tempoBpr(ex.bpm, ex.beatsPerRep || 1), ex.bpm) + ' 秒）</span></div>';
    var vcfg = state.settings.aiDemo ? demoCfg(exId) : null;
    if (vcfg) html += '<div class="section-label">AI 真人示范 · 分步讲解</div>' + videoDemoHTML(ex);
    else html += '<div class="section-label">AI 人物示范 · 动作要领</div>' + aiDemoHTML(ex, false);
    html += '<div class="section-label">目标肌群</div><div class="tag-row">' + (ex.muscles || []).map(function (m) { return '<span class="chip">' + esc(m) + '</span>'; }).join('') + '</div>';
    html += '<div class="section-label">节奏与组次建议</div><div class="card" style="padding:11px 12px;font-size:13.5px;box-shadow:none;background:var(--panel2)">按 <b class="accent">' + ex.bpm + ' BPM</b> 的节拍做，当前训练节奏“' + tempoInfo().name + '”：每 <b>' + tempoBpr(ex.bpm, ex.beatsPerRep || 1) + '</b> 拍（约 ' + tempoRepSec(tempoBpr(ex.bpm, ex.beatsPerRep || 1), ex.bpm) + ' 秒）完成 1 次；建议 <b>' + ex.sets + ' 组 × ' + ex.target + (ex.mode === 'time' ? ' 秒' : ' 次') + '</b>，组间休息 <b>' + ex.rest + ' 秒</b>。嫌快可在「我的 → 设置 → 训练节奏」里改慢速。</div>';
    html += '<div class="section-label">呼吸方法</div><div class="breath-card"><b>呼吸</b><span>' + esc(exBreath(ex)) + '</span><em>跟着动作节奏，全程不憋气</em></div>';
    html += '<div class="section-label">动作要点</div><ol class="steps">' + String(ex.steps || '').split('；').filter(Boolean).map(function (s, i) { return '<li><i>' + (i + 1) + '</i><span>' + esc(s.replace(/。$/, '')) + '</span></li>'; }).join('') + '</ol>';
    if (ex.tips) html += '<div class="section-label">常见错误 / 提醒</div><div class="tip-box">' + esc(ex.tips) + '</div>';
    if (ex.douyin) html += '<div class="section-label">抖音动作教学</div><div class="card" style="padding:11px 12px;box-shadow:none;background:var(--panel2)"><div style="font-size:13.5px;line-height:1.5">' + esc(ex.douyin.title) + '</div><button class="btn ghost sm" style="margin-top:8px" data-act="open-url" data-id="' + esc(ex.douyin.url) + '">在抖音打开原视频 ↗</button></div>';
    html += '<div class="sheet-actions"><button class="btn primary" data-act="single-ai-follow" data-id="' + esc(ex.id) + '">🎯 AI 跟练这个动作</button><button class="btn soft" data-act="single-start" data-id="' + esc(ex.id) + '">▶ 单练这个动作</button>';
    if (ex.douyin) html += '<button class="btn ghost" data-act="open-url" data-id="' + esc(ex.douyin.url) + '">抖音教学</button>';
    if (ex.sourceUrl) html += '<button class="btn ghost" data-act="open-url" data-id="' + esc(ex.sourceUrl) + '">开源原始条目</button>';
    html += '</div><div style="height:8px"></div>';
    openSheetHTML(html);
    if (vcfg) initVideoDemo(exId);
  }

  /* ---------- 资料编辑 / 体重记录 ---------- */
  function renderProfileSheet() {
    var s = state.settings; state.sheet = { type: 'profile' };
    var html = '<div class="sheet-title">编辑资料</div><div class="sheet-sub">身高、体重用于估算消耗千卡；每日目标用于首页三环</div>';
    html += '<div class="field"><label>昵称</label><input type="text" id="pf-nick" maxlength="12" value="' + esc(s.nickname || '自健') + '"></div>';
    html += '<div class="field-row"><div class="field"><label>身高（cm）</label><input type="number" id="pf-height" min="100" max="250" value="' + (+s.height || 180) + '"></div>' +
      '<div class="field"><label>体重（kg）</label><input type="number" id="pf-weight" min="30" max="250" step="0.1" value="' + (+s.weight || 91) + '"></div></div>';
    html += '<div class="field-row"><div class="field"><label>每日训练（分钟）</label><input type="number" id="pf-min" min="5" max="600" value="' + (+s.dailyMin || 30) + '"></div>' +
      '<div class="field"><label>每日消耗（千卡）</label><input type="number" id="pf-kcal" min="20" max="5000" step="10" value="' + (+s.dailyKcal || 300) + '"></div></div>';
    html += '<div class="field"><label>每日完成组数</label><input type="number" id="pf-sets" min="1" max="200" value="' + (+s.dailySets || 15) + '"></div>';
    html += '<div class="sheet-actions"><button class="btn ghost" data-act="close-sheet">取消</button><button class="btn primary" data-act="profile-save">保存</button></div><div style="height:8px"></div>';
    openSheetHTML(html);
  }
  function renderWeightSheet() {
    state.sheet = { type: 'weight' };
    var html = '<div class="sheet-title">记录体重</div><div class="sheet-sub">当前 ' + (+state.settings.weight || 91).toFixed(1) + ' kg</div>';
    html += '<div class="field"><label>体重（kg）</label><input type="number" id="w-kg" min="30" max="250" step="0.1" value="' + (+state.settings.weight || 91).toFixed(1) + '"></div>';
    html += '<div class="sheet-actions"><button class="btn ghost" data-act="close-sheet">取消</button><button class="btn primary" data-act="weight-save">保存</button></div><div style="height:8px"></div>';
    openSheetHTML(html);
  }

  /* ---------- 计划编辑器 ---------- */
  function newPlanDraft() {
    return { id: 'u_' + Date.now(), name: '', desc: '', style: 'strength', bpm: 120, builtin: false, items: [], _new: true };
  }
  function renderEditor() {
    var p = state.editing; if (!p) { closeSheet(); return; }
    state.sheet = { type: 'editor' };
    var html = '<div class="sheet-title">' + (p._new ? '新建训练计划' : '编辑训练计划') + '</div>';
    html += '<div class="field"><label>计划名称</label><input type="text" id="ed-name" maxlength="20" placeholder="例如：周三胸肩训练" value="' + esc(p.name) + '"></div>';
    html += '<div class="field"><label>一句话说明（可选）</label><input type="text" id="ed-desc" maxlength="40" placeholder="例如：卧推为主，40 分钟" value="' + esc(p.desc || '') + '"></div>';
    html += '<div class="field"><label>配乐风格</label><select id="ed-style">' + [['warmup', '热身激活（默认 100 BPM）'], ['strength', '力量训练（默认 120 BPM）'], ['hiit', 'HIIT 燃脂（默认 148 BPM）'], ['stretch', '拉伸放松（默认 72 BPM）']].map(function (o) { return '<option value="' + o[0] + '"' + (p.style === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>';
    html += '<div class="field"><label>整套计划的节拍速度（BPM）</label><input type="number" id="ed-bpm" min="60" max="180" value="' + (p.bpm || 120) + '"></div>';
    html += '<div class="section-label">动作清单（' + p.items.length + ' 个）</div>';
    if (!p.items.length) html += '<div class="empty" style="padding:18px">还没有动作，点下面「添加动作」</div>';
    p.items.forEach(function (it, i) {
      var ex = exOf(it.ex); if (!ex) return;
      html += '<div class="edit-item"><span class="ei-name">' + (i + 1) + '. ' + esc(ex.name) + '</span><small>组</small><input type="number" min="1" max="20" value="' + it.sets + '" data-ed="sets" data-i="' + i + '"><small>' + (ex.mode === 'time' ? '秒' : '次') + '</small><input type="number" min="1" max="600" value="' + it.target + '" data-ed="target" data-i="' + i + '"><small>休(秒)</small><input type="number" min="0" max="600" value="' + (it.rest != null ? it.rest : ex.rest) + '" data-ed="rest" data-i="' + i + '"><button class="ei-x" data-act="ed-remove-item" data-id="' + i + '">×</button></div>';
    });
    html += '<div class="sheet-actions"><button class="btn soft" data-act="ed-add-ex">＋ 添加动作</button><button class="btn ghost" data-act="close-sheet">取消</button><button class="btn primary" data-act="ed-save">保存计划</button></div><div style="height:8px"></div>';
    openSheetHTML(html);
  }
  function syncEditingForm() {
    var ed = state.editing; if (!ed) return;
    var n = $('#ed-name'); if (n) ed.name = n.value;
    var d = $('#ed-desc'); if (d) ed.desc = d.value;
    var st = $('#ed-style'); if (st) ed.style = st.value;
    var b = $('#ed-bpm'); if (b) ed.bpm = Math.max(60, Math.min(180, +b.value || 120));
  }
  function renderPicker() {
    state.sheet = { type: 'picker' };
    var html = '<div class="sheet-title">选择动作</div><div class="searchbox"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input id="pick-q" type="search" placeholder="搜索动作名…" value="' + esc(state.pickerQ) + '"></div><div id="pick-list"></div>';
    openSheetHTML(html);
    drawPickerList();
    var q = $('#pick-q'); if (q) { q.addEventListener('input', function () { state.pickerQ = this.value; drawPickerList(); }); }
  }
  function drawPickerList() {
    var q = state.pickerQ.trim().toLowerCase(), box = $('#pick-list'); if (!box) return;
    var arr = state.exercises.filter(function (ex) { return !q || (ex.name + ' ' + (ex.nameEn || '') + ' ' + ex.groupName).toLowerCase().indexOf(q) >= 0; }).slice(0, 60);
    box.innerHTML = '<div class="ex-list">' + arr.map(function (ex) { return '<button class="ex-item" data-act="ed-pick" data-id="' + esc(ex.id) + '" style="padding:8px 10px"><div class="ex-info"><div class="ex-name" style="font-size:14px">' + esc(ex.name) + '</div><div class="ex-sub">' + esc(ex.groupName) + ' · ' + esc(ex.equipmentName) + ' · ' + esc(ex.levelName) + ' · ' + ex.bpm + ' BPM</div></div><span class="ex-arrow">＋</span></button>'; }).join('') + '</div>';
  }

  /* ======================= v2.5.0 AI 真人示范视频：索引 / 下载缓存 / 兜底 ======================= */
  // 示范视频不打包进 APK（保持安装包轻量）：放仓库 static/videos/，App 打开动作详情时按需从 GitHub raw / jsDelivr 下载，
  // 存进本机 IndexedDB（缓存 key：demo:<动作 id>），之后离线也能播。没出视频的动作继续用 AI 教练「小健」矢量示范兜底。
  var DEMO_LS = 'fss_demo_index_v1';
  var demoIndex = { version: 0, videos: {} };   // 动作 id → { src, poster, dur, chapters:[{t,label,tip}] }
  var demoUrls = {};                            // 动作 id → 本机 Blob URL（已就绪，video 直接用）
  var demoLoading = {};                         // 动作 id → 下载中的 Promise
  var demoErr = {};                             // 动作 id → 失败原因（详情页展示 + 重试）
  var demoFromCache = {};                       // 动作 id → true 表示来自本机缓存
  var demoSlow = {};                            // 动作 id → true 表示 0.5 倍慢放
  var demoBaseline = null;                      // 本次启动时的示范视频索引 key（用于判断远端 index 新增了哪些视频）
  var demoPendingNew = {};                      // 本次启动新发现、还没在更新弹窗里提示过的视频 key
  function demoCfg(id) { return (demoIndex.videos && demoIndex.videos[id]) || null; }
  function demoCount() { return Object.keys(demoIndex.videos || {}).length; }
  function demoMergeIndex(j) {
    if (!j || !j.videos) return false;
    var changed = false;
    for (var k in j.videos) { if (Object.prototype.hasOwnProperty.call(j.videos, k) && j.videos[k]) { demoIndex.videos[k] = j.videos[k]; changed = true; } }
    demoIndex.version = Math.max(demoIndex.version || 0, +j.version || 0);
    return changed;
  }
  // 启动时：先读内置 data/demos.json + 本机缓存索引，再异步拉远端 static/videos/index.json（以后新增视频只改仓库，旧版 App 也能直接用）
  function loadDemoIndex() {
    try { var stored = JSON.parse(localStorage.getItem(DEMO_LS) || 'null'); if (stored) demoMergeIndex(stored); } catch (e) {}
    // v2.8.1：内置清单优先于本机旧索引（否则旧缓存索引会盖掉修复后的视频清单）；远端索引最后再覆盖
    return fetchJSON('data/demos.json', 6000).then(function (j) { demoMergeIndex(j); }).catch(function () {}).then(function () {
      if (!demoBaseline) { demoBaseline = {}; Object.keys(demoIndex.videos || {}).forEach(function (k) { demoBaseline[k] = 1; }); }
      return refreshDemoIndex(false);
    });
  }
  function refreshDemoIndex(manual) {
    if (state.demoRefreshing) return state.demoRefreshPromise || Promise.resolve([]);
    state.demoRefreshing = true;
    var had = {};
    if (demoBaseline) Object.keys(demoBaseline).forEach(function (k) { had[k] = 1; });
    var dp = fetchFromSources('videos/index.json', manual ? 8000 : 6000).then(function (res) {
      state.demoRefreshing = false;
      var prev = JSON.stringify(demoIndex.videos);
      var got = demoMergeIndex(res.data);
      var now = JSON.stringify(demoIndex.videos);
      try { if (got) localStorage.setItem(DEMO_LS, JSON.stringify({ version: demoIndex.version, videos: demoIndex.videos })); } catch (e) {}
      var fresh = Object.keys(demoIndex.videos).filter(function (k) { return !had[k] && !demoPendingNew[k]; });
      fresh.forEach(function (k) { demoPendingNew[k] = 1; });
      if (now !== prev) {
        if (state.sheet && state.sheet.type === 'ex') renderExSheet(state.sheet.id);
        if (state.tab === 'mine' && !P.active && !state.checking) render();
      }
      return fresh;
    }).catch(function () { state.demoRefreshing = false; return []; });
    state.demoRefreshPromise = dp;
    return dp;
  }
  // 依次尝试全部更新源下载二进制（GitHub raw 优先，失败自动切 jsDelivr 镜像），带超时
  function fetchBlobFromSources(relPath, timeoutMs) {
    timeoutMs = timeoutMs || 60000;
    var i = 0, errs = [];
    function next() {
      if (i >= UPDATE_SOURCES.length) return Promise.reject(new Error(errs.join('；') || '全部更新源不可用'));
      var src = UPDATE_SOURCES[i++];
      return new Promise(function (resolve, reject) {
        var done = false, ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        var timer = setTimeout(function () { if (done) return; done = true; if (ctrl) { try { ctrl.abort(); } catch (e) {} } reject(new Error('下载超时')); }, timeoutMs);
        var opts = { cache: 'no-store' }; if (ctrl) opts.signal = ctrl.signal;
        fetch(src.base + relPath + '?t=' + Date.now(), opts).then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.blob();
        }).then(function (b) {
          if (done) return; done = true; clearTimeout(timer);
          if (!b || b.size < 1000) { reject(new Error('文件为空')); return; }
          resolve({ blob: b, source: src.name });
        }).catch(function (e) {
          if (done) return; done = true; clearTimeout(timer);
          reject(new Error(e && e.name === 'AbortError' ? '下载超时' : (e && e.message || String(e))));
        });
      }).catch(function (e) { errs.push(src.name + ' ' + (e.message || e)); return next(); });
    }
    return next();
  }
  // 确保某动作的示范视频可用：本机缓存优先（离线可播），没有则下载并写入 IndexedDB
  function demoEnsure(id) {
    if (demoUrls[id]) return Promise.resolve(demoUrls[id]);
    if (demoLoading[id]) return demoLoading[id];
    var cfg = demoCfg(id); if (!cfg) return Promise.reject(new Error('该动作暂无 AI 示范视频'));
    // v2.8.1：缓存键带上视频清单里的 sha256，视频修复/替换后自动弃用旧缓存并重新下载，不会一直播旧卡顿片
    var ver = cfg.sha256 ? String(cfg.sha256).slice(0, 16) : String(cfg.size || 'v1');
    var key = 'demo:' + id + ':' + ver;
    var legacyKey = 'demo:' + id;
    var p = idbGet(key).catch(function () { return null; }).then(function (blob) {
      if (blob && blob.size > 1000 && (!cfg.size || Math.abs(blob.size - cfg.size) <= 16)) { demoFromCache[id] = true; return blob; }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('当前没有网络，本机也没缓存过这条示范视频');
      return fetchBlobFromSources(cfg.src, 60000).then(function (r) {
        demoFromCache[id] = false;
        return idbPut(key, r.blob).catch(function () {}).then(function () { try { idbDel(legacyKey); } catch (e0) {} return r.blob; });
      });
    }).then(function (blob) {
      delete demoLoading[id]; delete demoErr[id];
      demoUrls[id] = URL.createObjectURL(blob);
      onDemoReady(id);
      return demoUrls[id];
    }).catch(function (e) {
      delete demoLoading[id];
      demoErr[id] = (e && e.message) || String(e);
      onDemoReady(id, true);
      throw e;
    });
    demoLoading[id] = p;
    return p;
  }
  // 视频就绪（或失败）后刷新正在显示该动作的界面：动作详情弹层 / 训练播放器的准备与休息页
  function onDemoReady(id, failed) {
    if (state.sheet && state.sheet.type === 'ex' && state.sheet.id === id) { renderExSheet(id); return; }
    // 播放器里下载失败时本来显示的就是矢量兜底，不需要重绘（避免训练中页面被反复刷新）
    if (failed) return;
    if (P.active && !P.finished && P.phase !== 'work') {
      var cur = P.steps[P.idx]; if (!cur) return;
      if (P.phase === 'rest') { var nx = P.steps[P.idx + 1]; if (nx && nx.itemIdx !== cur.itemIdx) cur = nx; }
      if (cur.ex && cur.ex.id === id) renderPlayer();
    }
  }
  function demoPosterURL(cfg) { return (cfg && cfg.poster) ? (UPDATE_SOURCES[0].base + cfg.poster) : ''; }

  /* ======================= AI 教练示范与要领讲解 ======================= */
  var DEMO_NAMES = {
    squat: '深蹲 / 腿臀模式', pushup: '推撑 / 胸肩模式', plank: '支撑 / 核心稳定', cardio: '跳跃 / 有氧模式',
    crunch: '卷腹 / 核心屈伸', row: '划船 / 背部拉动', press: '推举 / 上肢推', curl: '弯举 / 手臂',
    stretch: '拉伸 / 放松模式', hinge: '髋铰链 / 后链模式'
  };
  var DEMO_CUES = {
    squat: '屈髋屈膝下蹲，膝盖对齐脚尖；起身用腿臀发力',
    pushup: '身体成一条直线，核心收紧，肘部约 45° 下放再推起',
    plank: '头肩髋踝一条直线，腹部收紧，不塌腰不撅臀',
    cardio: '前脚掌轻落地，膝盖微屈缓冲，保持呼吸节奏',
    crunch: '下背贴地，腹部发力卷起肩胛骨，避免用手拉脖子',
    row: '先沉肩，再用手肘向后拉，背部收紧，身体别大幅晃',
    press: '核心收紧，手臂沿发力方向推起，肘部不完全锁死',
    curl: '大臂夹紧身体不动，前臂弯曲发力，下放控制速度',
    stretch: '动作放慢，拉伸到轻微牵拉感即可，保持均匀呼吸',
    hinge: '屈髋向后坐，背部挺直，臀腿后侧发力站起'
  };
  function demoPattern(ex) {
    var id = String(ex && ex.id || ''), g = ex && ex.group || '';
    if (g === 'stretch') return 'stretch';
    if (/Jumping_Jacks|High_Knees|Burpee|Jump_Squat|Rope_Jumping|Jog_In_Place|Running_Treadmill|Mountain_Climbers/i.test(id)) return 'cardio';
    if (/Plank|Side_Bridge|Bear_Crawl/i.test(id)) return 'plank';
    if (/Squat|Lunge|Leg_Press|Calf_Raises|Wall_Sit/i.test(id)) return 'squat';
    if (/Pushup|Push-Up|Dips|Bench_Press|Fly|Flyes/i.test(id)) return 'pushup';
    if (/Deadlift|Hip_Thrust|Butt_Lift_Bridge|Glute_Kickback|Leg_Curls|Leg_Extensions|Superman/i.test(id)) return 'hinge';
    if (/Row|Pulldown|Pullup|Shrug|Face_Pull/i.test(id)) return 'row';
    if (/Curl|Triceps|Pushdown|Extension/i.test(id)) return 'curl';
    if (/Press|Raise|Overhead/i.test(id) || g === 'shoulder') return 'press';
    if (g === 'core') return 'crunch';
    if (g === 'chest' || g === 'back') return 'pushup';
    if (g === 'arm') return 'curl';
    return 'squat';
  }
  function exCueList(ex) {
    var arr = [];
    String(ex && ex.steps || '').split(/[；。]/).forEach(function (x) { x = x.trim(); if (x.length >= 4) arr.push(x); });
    if (ex && ex.tips) { var t = String(ex.tips).split(/[；。]/)[0].trim(); if (t) arr.push('提醒：' + t); }
    return arr.length ? arr : [DEMO_CUES[demoPattern(ex)]];
  }
  /* v2.8.0 呼吸方法：按动作模式给出简单可执行的呼吸节奏（不憋气；发力呼气、还原吸气） */
  function exBreath(ex) {
    var pat = demoPattern(ex || {});
    var map = {
      squat: '下放时吸气，起身发力时呼气，全程不憋气',
      hinge: '屈髋下放时吸气，伸髋站起时呼气',
      pushup: '下放时吸气，推起发力时呼气',
      press: '推起时呼气，缓慢下放时吸气',
      row: '拉回发力时呼气，缓慢还原时吸气',
      curl: '弯举发力时呼气，下放还原时吸气',
      crunch: '卷起时呼气（肚子收紧），躺下时吸气',
      plank: '保持均匀呼吸，别憋气；收紧发力时缓缓呼气',
      cardio: '两步一吸、两步一呼，用鼻子吸气、嘴呼气',
      stretch: '动作放慢，保持均匀呼吸，呼气时把肌肉放松'
    };
    if (ex && ex.mode === 'time' && pat !== 'cardio' && pat !== 'stretch' && pat !== 'plank') return '保持均匀呼吸，别憋气；发力时缓缓呼气';
    return map[pat] || '发力时呼气，还原时吸气，全程不憋气';
  }
  function coachSpeakText(ex) { return ex.name + '。动作要领：' + exCueList(ex).slice(0, 3).join('。') + '。呼吸方法：' + exBreath(ex) + '。'; }
  function speakCoach(text) {
    if (!text) return;
    try { if (Bridge.speak) Bridge.speak(text); } catch (e) {}
  }
  function coachSVG() {
    return '<svg viewBox="0 0 120 150" aria-hidden="true">' +
      '<ellipse class="ai-shadow" cx="60" cy="141" rx="28" ry="4.5" fill="rgba(20,30,50,.14)"/>' +
      '<g class="ai-fig">' +
        '<g class="limb leg-l"><path d="M52 88 L50 112 L50 132" fill="none" stroke="#2b3a55" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="50" cy="135" rx="9" ry="4.5" fill="#16181d"/></g>' +
        '<g class="limb leg-r"><path d="M68 88 L70 112 L70 132" fill="none" stroke="#2b3a55" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="70" cy="135" rx="9" ry="4.5" fill="#16181d"/></g>' +
        '<path d="M46 53 Q60 47 74 53 L72 88 Q60 94 48 88 Z" fill="#e8402a"/>' +
        '<path d="M54 52 L66 52 L64 59 L56 59 Z" fill="#f6c7a5"/>' +
        '<circle cx="60" cy="34" r="11.5" fill="#f6c7a5"/>' +
        '<path d="M48.5 33 Q49 19.5 60 19.5 Q71 19.5 71.5 33 Q65 26.5 60 28 Q54 26.5 48.5 33 Z" fill="#222a36"/>' +
        '<circle cx="56" cy="34.5" r="1.3" fill="#1c232e"/><circle cx="64" cy="34.5" r="1.3" fill="#1c232e"/>' +
        '<path d="M56.5 39.5 Q60 42.5 63.5 39.5" fill="none" stroke="#8a4b3a" stroke-width="1.5" stroke-linecap="round"/>' +
        '<text x="60" y="78" font-size="11" font-weight="800" fill="#fff" text-anchor="middle" font-family="sans-serif">AI</text>' +
        '<g class="limb arm-l"><path d="M49 56 L40 76 L43 92" fill="none" stroke="#f6c7a5" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="43" cy="93" r="4.4" fill="#f6c7a5"/><circle cx="48" cy="57" r="6" fill="#e8402a"/></g>' +
        '<g class="limb arm-r"><path d="M71 56 L80 76 L77 92" fill="none" stroke="#f6c7a5" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="77" cy="93" r="4.4" fill="#f6c7a5"/><circle cx="72" cy="57" r="6" fill="#e8402a"/></g>' +
      '</g></svg>';
  }
  function aiDemoHTML(ex, compact, force) {
    if (!state.settings.aiDemo && !force) return '';
    var pat = demoPattern(ex), cues = exCueList(ex);
    return '<div class="ai-demo' + (compact ? ' compact' : '') + '" data-pattern="' + pat + '">' +
      '<div class="ai-fig-box">' + coachSVG() + '<span class="ai-tag">AI 教练 ' + AI_COACH_NAME + '</span></div>' +
      '<div class="ai-cue"><div class="ai-cue-t"><b>' + esc(DEMO_NAMES[pat] || '动作示范') + '</b><span>AI 人物示范 · 循环演示</span></div>' +
      '<div class="ai-cue-b">' + esc(cues[0]) + (cues[1] ? '<br>' + esc(cues[1]) : '') + '</div>' +
      '<button class="btn soft sm ai-speak-btn" data-act="ai-speak" data-id="' + esc(ex.id) + '">🔊 听讲解</button></div></div>';
  }
  /* ---------- v2.5.0 AI 真人示范视频：详情页大图播放器（分步章节 + 慢放） ---------- */
  function videoDemoHTML(ex) {
    var cfg = demoCfg(ex.id); if (!cfg) return '';
    var id = ex.id, ready = !!demoUrls[id];
    if (demoErr[id] && !ready) {
      return '<div class="ai-video failed" data-id="' + esc(id) + '"><div class="vd-fail"><b>AI 示范视频暂时没加载出来</b><span>' + esc(demoErr[id]) + '</span><button class="btn soft sm" data-act="vd-retry" data-id="' + esc(id) + '">重试</button></div></div>' + aiDemoHTML(ex, false, true);
    }
    var chs = cfg.chapters || [];
    var poster = demoPosterURL(cfg);
    var html = '<div class="ai-video" id="vd-wrap" data-id="' + esc(id) + '">';
    html += '<div class="vd-stage"><video id="vd-el" class="vd-el" muted loop playsinline webkit-playsinline preload="auto"' + (ready ? ' src="' + esc(demoUrls[id]) + '"' : '') + (poster ? ' poster="' + esc(poster) + '"' : '') + '></video>';
    html += '<span class="vd-badge">AI 真人示范 · 高清</span><span class="vd-state" id="vd-state">' + (ready ? (demoFromCache[id] ? '已缓存 · 离线可看' : '已下载并缓存 · 离线可看') : '正在加载…') + '</span>';
    html += '<div class="vd-loading" id="vd-loading"' + (ready ? ' style="display:none"' : '') + '><i class="vd-spin"></i><b>正在加载高清示范视频</b><small>首次约 1–2 MB，从 GitHub / jsDelivr 下载后存到本机，之后离线也能看</small></div>';
    html += '</div>';
    if (chs.length) {
      html += '<div class="vd-chaps" id="vd-chaps">' + chs.map(function (c, i) { return '<button class="vd-chap" data-act="vd-chap" data-id="' + esc(id) + '" data-i="' + i + '"><em>' + (i + 1) + '</em>' + esc(c.label) + '</button>'; }).join('') + '</div>';
      html += '<div class="vd-tip" id="vd-tip"><b>' + esc(chs[0].label) + '</b><span>' + esc(chs[0].tip || '') + '</span></div>';
    } else {
      html += '<div class="vd-tip" id="vd-tip"><b>动作示范</b><span>' + esc(exCueList(ex)[0] || '') + '</span></div>';
    }
    html += '<div class="vd-tools"><button class="btn soft sm' + (demoSlow[id] ? ' on' : '') + '" id="vd-slow" data-act="vd-slow" data-id="' + esc(id) + '">' + (demoSlow[id] ? '正常 1×' : '慢放 0.5×') + '</button><button class="btn soft sm" data-act="vd-replay" data-id="' + esc(id) + '">↻ 从头播放</button><button class="btn soft sm ai-speak-btn" data-act="ai-speak" data-id="' + esc(id) + '">🔊 听讲解</button></div>';
    html += '</div>';
    return html;
  }
  // 详情页视频初始化：还没缓存就触发下载；已就绪则自动循环播放，并随播放进度高亮当前分解步骤
  function initVideoDemo(exId) {
    var vd = document.getElementById('vd-el'); if (!vd) return;
    var cfg = demoCfg(exId); if (!cfg) return;
    if (!demoUrls[exId]) { demoEnsure(exId).catch(function () {}); return; }
    var chs = cfg.chapters || [], lastI = -1;
    vd.playbackRate = demoSlow[exId] ? 0.5 : 1;
    function sync() {
      var t = vd.currentTime || 0, i = 0;
      for (var k = 0; k < chs.length; k++) { if (t + 0.06 >= chs[k].t) i = k; }
      if (i === lastI) return;
      lastI = i;
      var chips = document.querySelectorAll('#vd-chaps .vd-chap');
      for (var c = 0; c < chips.length; c++) chips[c].classList.toggle('on', c === i);
      var tip = document.getElementById('vd-tip');
      if (tip && chs[i]) tip.innerHTML = '<b>' + esc(chs[i].label) + '</b><span>' + esc(chs[i].tip || '') + '</span>';
    }
    vd.addEventListener('timeupdate', sync);
    vd.addEventListener('seeked', sync);
    vd.addEventListener('loadedmetadata', sync);
    vd.addEventListener('click', function () { if (vd.paused) { var pr0 = vd.play(); if (pr0 && pr0.catch) pr0.catch(function () {}); } });
    sync();
    var pr = vd.play(); if (pr && pr.catch) pr.catch(function () {});
  }
  // 训练播放器（准备 / 休息页）用的紧凑版：有缓存就循环播视频，没有就用「小健」矢量示范兜底（同时在后台下载）
  function demoCompactHTML(ex) {
    if (!state.settings.aiDemo) return '';
    var cfg = ex && demoCfg(ex.id);
    if (cfg && demoUrls[ex.id]) {
      return '<div class="ai-video compact" data-id="' + esc(ex.id) + '"><video class="vd-el" muted loop playsinline webkit-playsinline preload="auto" src="' + esc(demoUrls[ex.id]) + '"></video><span class="ai-tag">AI 真人示范</span></div>';
    }
    // 只自动尝试一次：失败过就不再重试（避免每次重绘都重新下载），详情页会给出失败原因和「重试」按钮
    if (cfg && !demoErr[ex.id] && !demoLoading[ex.id]) demoEnsure(ex.id).catch(function () {});
    return aiDemoHTML(ex, true);
  }
  /* ======================= v2.7.0 AI 跟练：教练小健全程带练 ======================= */
  function followOn() { return !!(P.aiFollow || (state.settings && state.settings.follow)); }
  function afCues(ex) { return exCueList(ex || {}); }
  function breathHTML(ex, phase) {
    if (state.settings.breathCue === false) return '';
    var txt = phase === 'rest' ? '休息时鼻吸口呼，慢慢深呼吸，别憋气' : (phase === 'prepare' ? '先深呼吸放松；开始时 ' + exBreath(ex) : exBreath(ex));
    var lab = phase === 'rest' ? '休息呼吸' : '呼吸方法';
    return '<div class="breath-chip" id="breath-chip"><span class="breath-tag">' + lab + '</span><span class="breath-txt">' + esc(txt) + '</span>' + (phase === 'work' ? '<em class="breath-phase" data-breath-phase>吸</em>' : '') + '</div>';
  }
  function aiFollowStageHTML(ex, phase, opt) {
    opt = opt || {};
    var cues = afCues(ex), ci = Math.max(0, Math.min(cues.length - 1, +opt.cueIdx || 0));
    var pat = demoPattern(ex || {}), media = '', cfg = ex && demoCfg(ex.id);
    if (state.settings.aiDemo && cfg && demoUrls[ex.id]) {
      media = '<div class="ai-video compact af-video" data-id="' + esc(ex.id) + '"><video class="vd-el" muted loop playsinline webkit-playsinline preload="auto" src="' + esc(demoUrls[ex.id]) + '"></video><span class="ai-tag">AI 真人示范</span></div>';
    } else {
      if (state.settings.aiDemo && cfg && !demoErr[ex.id] && !demoLoading[ex.id]) demoEnsure(ex.id).catch(function () {});
      media = '<div class="ai-demo compact af-vec" data-pattern="' + pat + '"><div class="ai-fig-box">' + coachSVG() + '<span class="ai-tag">AI 教练 ' + AI_COACH_NAME + '</span></div></div>';
    }
    var coachLine = phase === 'work' ? '正在带练' : (phase === 'rest' ? '陪你休息' : '热身准备');
    var head = '<div class="af-head"><span class="af-badge">AI 跟练</span><span class="af-coach">教练 ' + AI_COACH_NAME + ' · ' + coachLine + '</span>' + (opt.meta ? '<span class="af-meta">' + esc(opt.meta) + '</span>' : '') + '</div>';
    var dots = '';
    if (cues.length > 1) dots = '<div class="af-cue-dots" id="af-cue-dots">' + cues.slice(0, 6).map(function (c, i) { return '<i' + (i === ci ? ' class="on"' : '') + '></i>'; }).join('') + '</div>';
    var bubble = '<div class="af-bubble" id="af-bubble"><div class="af-b-label" id="af-b-label">' + esc(opt.label || '动作要领') + (cues.length > 1 ? ' ' + (ci + 1) + '/' + cues.length : '') + '</div><div class="af-b-text" id="af-b-text">' + esc(cues[ci] || '') + '</div>' + dots + '</div>';
    var breathTxt = phase === 'rest' ? '休息：鼻吸口呼，慢慢深呼吸，别憋气' : (phase === 'prepare' ? '先深呼吸放松；开始时 ' + exBreath(ex) : exBreath(ex));
    var breath = state.settings.breathCue === false ? '' : '<div class="af-breath" id="af-breath"><b>呼吸</b><span id="af-breath-t">' + esc(breathTxt) + '</span>' + (phase === 'work' ? '<em class="breath-phase" data-breath-phase>吸</em>' : '') + '</div>';
    return '<div class="af-stage' + (opt.cls ? ' ' + opt.cls : '') + '" data-phase="' + phase + '" data-ex="' + esc(ex && ex.id || '') + '">' + head + '<div class="af-body"><div class="af-media">' + media + '</div>' + bubble + breath + '</div></div>';
  }
  /* v2.8.0 动作要领不再随次数频繁轮换、不反复语音插播：整组固定显示核心要领；只在每个动作开始时讲一次 */
  function afWorkCueIdx(step) { return 0; }
  function afUpdateCue(step) { return; }
  // 呼吸节奏提示（吸/呼）：次数型按一次动作时长交替，时间型按 4 秒一吸一呼；只做视觉提示，不语音打断
  function afUpdateBreath(step) {
    if (state.settings.breathCue === false) return;
    var els = document.querySelectorAll('[data-breath-phase]'); if (!els.length) return;
    var tm = 4;
    if (step && step.mode === 'reps') tm = Math.max(1.6, tempoRepSec(step.bpr, step.bpm));
    var pos = ((performance.now() - P.phaseStart) / 1000) % tm / tm;
    var ph = pos < 0.5 ? '吸' : '呼';
    if (P.breathShown === ph) return;
    P.breathShown = ph;
    for (var i = 0; i < els.length; i++) { els[i].textContent = ph; els[i].className = 'breath-phase ' + (ph === '吸' ? 'inhale' : 'exhale'); }
  }
  function aiFollowSheetHTML() {
    var html = '<div class="sheet-title">AI 跟练 · 教练' + AI_COACH_NAME + '带练</div><div class="sheet-sub">AI 示范占大屏，全程跟着练：每个动作开始时语音讲一次动作要领和呼吸方法，训练中不反复念叨；呼吸吸/呼提示 + 按节拍自动计数 + 配乐节奏同步；有真人示范视频的动作自动播视频，没有的用 AI 教练示范。</div>';
    html += '<div class="af-list">';
    state.plans.forEach(function (p) {
      html += '<div class="af-row"><div class="af-row-main"><div class="af-row-name">' + esc(p.name) + '</div><div class="af-row-sub">' + ((p.items || []).length) + ' 个动作 · ' + planMinutes(p) + ' 分钟 · ' + (STYLE_NAMES[p.style] || '力量训练') + ' ' + (p.bpm || 120) + ' BPM</div></div><button class="btn primary sm" data-act="start-ai-follow" data-id="' + esc(p.id) + '">▶ 跟练</button></div>';
    });
    html += '</div><div class="dim" style="font-size:12px;margin:8px 2px 4px">想单练一个动作：到「运动 → 动作库」点开动作，选「AI 跟练这个动作」。</div><div style="height:8px"></div>';
    return html;
  }
  function renderAiFollowSheet() { state.sheet = { type: 'aifollow' }; openSheetHTML(aiFollowSheetHTML()); }
  function maybeSpeakStep(step) {
    if (!state.settings.aiVoice || !step || !step.ex) return;
    if (P.spokenEx[step.ex.id]) return;
    P.spokenEx[step.ex.id] = true;
    speakCoach(coachSpeakText(step.ex));
  }

  /* ======================= 训练播放器 ======================= */
  var P = {
    active: false, plan: null, steps: [], idx: 0, phase: '', phaseStart: 0, phaseDur: 0,
    paused: false, pauseAt: 0, pausedTotal: 0, setsDone: 0, totalSets: 0, repsDone: 0, beatInSet: 0, repTotalDone: 0,
    repTotalTarget: 0, startedAt: 0, startedPerf: 0, elapsedMs: 0, style: 'strength', mode: 'both', bpmNow: 120,
    results: [], lastTickSec: null, rafId: 0, finished: false, confirmEnd: false, logSaved: false, early: false, beatDots: -1, kcal: 0, spokenEx: {},
    aiFollow: false, cueKey: '', breathShown: ''
  };
  function planBpm() { return Math.max(50, Math.min(180, +(P.plan && P.plan.bpm) || 120)); }
  function buildSteps(plan) {
    var steps = [];
    (plan.items || []).forEach(function (it, ii) {
      var ex = exOf(it.ex); if (!ex) return;
      var sets = Math.max(1, Math.min(20, +it.sets || 1));
      var target = Math.max(1, +it.target || (ex.mode === 'time' ? 30 : 10));
      var rest = it.rest != null ? Math.max(0, +it.rest) : (ex.rest || 0);
      var bpmV = Math.max(60, Math.min(180, +(it.bpm || ex.bpm) || 110));
      var ebpr = ex.mode === 'reps' ? tempoBpr(bpmV, ex.beatsPerRep || 1) : 1;
      for (var s = 1; s <= sets; s++) steps.push({ itemIdx: ii, set: s, sets: sets, ex: ex, target: target, rest: rest, mode: ex.mode, bpm: bpmV, bpr: ebpr, baseBpr: Math.max(1, +ex.beatsPerRep || 1) });
    });
    return steps;
  }
  function startSession(plan, singleEx, aiFollow) {
    var p;
    if (singleEx) {
      p = { id: 'single_' + singleEx.id, name: singleEx.name, desc: '单练', style: (singleEx.group === 'stretch' ? 'stretch' : (singleEx.group === 'cardio' ? 'hiit' : 'strength')), bpm: singleEx.bpm || 110, items: [{ ex: singleEx.id, sets: singleEx.sets, target: singleEx.target, rest: singleEx.rest }] };
    } else { p = clone(plan); }
    var steps = buildSteps(p);
    if (!steps.length) { toast('这套计划里没有可用动作'); return; }
    if (state.previewing) stopPreview();
    if (MET.on) metStop(true);
    setSitMuted(true);
    closeSheet();
    P.active = true; P.plan = p; P.steps = steps; P.idx = 0; P.setsDone = 0; P.repsDone = 0; P.repTotalDone = 0; P.repTotalTarget = steps.reduce(function (a, s) { return a + (s.mode === 'reps' ? s.target : 0); }, 0);
    P.results = []; P.paused = false; P.pausedTotal = 0; P.finished = false; P.confirmEnd = false; P.logSaved = false; P.early = false; P.kcal = 0; P.spokenEx = {};
    P.aiFollow = !!aiFollow; P.cueKey = ''; P.breathShown = '';
    P.totalSets = steps.length; P.startedAt = Date.now(); P.startedPerf = performance.now(); P.elapsedMs = 0;
    var st = state.settings.style;
    P.style = (st === 'local' && state.settings.musicName) ? 'local' : ((st === 'plan' || st === 'local') ? (p.style || 'strength') : st);
    P.mode = state.settings.mode || 'both';
    P.bpmNow = steps[0].bpm;
    Rhythm.onBeat = onBeat;
    Rhythm.stop();
    Rhythm.configure({ style: P.style === 'local' ? 'local' : P.style, mode: P.mode, bpm: P.bpmNow, volume: +state.settings.volume, musicVol: +state.settings.musicVol, beatVol: +state.settings.beatVol });
    Rhythm.start();
    if (state.settings.keepOn) { try { Bridge.setKeepScreenOn(true); } catch (e) {} }
    P.phase = 'prepare'; P.phaseStart = performance.now(); P.phaseDur = 5000; P.lastTickSec = null;
    renderPlayer();
    maybeSpeakStep(steps[0]);
    cancelAnimationFrame(P.rafId); P.rafId = requestAnimationFrame(playerLoop);
  }
  function specText(step) { return step.target + (step.mode === 'time' ? ' 秒' : ' 次'); }
  function onBeat() {
    if (!P.active || P.paused || P.finished || P.confirmEnd || P.phase !== 'work') return;
    var step = P.steps[P.idx]; if (!step) return;
    if (step.mode === 'reps' && followOn()) {
      P.beatInSet++;
      if (P.beatInSet % step.bpr === 0) {
        P.repsDone++; P.repTotalDone++;
        setBigText(P.repsDone);
        if (P.repsDone >= step.target) completeSet(true);
      }
    }
  }
  function enterRestOrFinish(step) {
    if (P.idx >= P.steps.length - 1) { finishSession(false); return; }
    P.idx++;
    var rest = Math.max(0, +step.rest || 0);
    if (rest <= 0) { startWork(); return; }
    P.phase = 'rest'; P.phaseStart = performance.now(); P.phaseDur = rest * 1000; P.lastTickSec = null; P.bpmNow = planBpm();
    Rhythm.configure({ bpm: P.bpmNow });
    if (state.settings.cues) Rhythm.cue('rest');
    renderPlayer();
  }
  function completeSet() {
    if (P.phase !== 'work' || P.finished) return;
    var step = P.steps[P.idx];
    P.results.push({ name: step.ex.name, set: step.set, mode: step.mode, done: step.mode === 'reps' ? P.repsDone : step.target, target: step.target });
    P.setsDone++;
    vibrate(70);
    enterRestOrFinish(step);
  }
  function startWork() {
    if (!P.steps[P.idx]) return;
    var step = P.steps[P.idx];
    P.phase = 'work'; P.phaseStart = performance.now(); P.phaseDur = step.mode === 'time' ? step.target * 1000 : 0;
    P.repsDone = 0; P.beatInSet = 0; P.lastTickSec = null; P.bpmNow = step.bpm; P.cueKey = ''; P.breathShown = '';
    Rhythm.configure({ bpm: P.bpmNow });
    if (!Rhythm.playing) Rhythm.start();
    if (state.settings.cues) Rhythm.cue('go');
    vibrate(40);
    maybeSpeakStep(step);
    if (P.aiFollow && state.settings.aiVoice && step.set > 1) speakCoach('第 ' + step.set + ' 组，' + step.ex.name + '，开始');
    renderPlayer();
  }
  function skipRestOrPrepare() {
    if (P.phase === 'prepare' || P.phase === 'rest') { P.lastTickSec = null; startWork(); }
  }
  function addTime() {
    if (P.phase === 'rest' || P.phase === 'prepare') { P.phaseDur += 15000; toast('+15 秒'); }
    else if (P.phase === 'work') {
      var step = P.steps[P.idx];
      if (step.mode === 'time') { P.phaseDur += 15000; P.lastTickSec = null; toast('+15 秒'); }
    }
  }
  function addRep() {
    if (P.phase !== 'work') return;
    var step = P.steps[P.idx]; if (step.mode !== 'reps') return;
    P.repsDone++; P.repTotalDone++; setBigText(P.repsDone); vibrate(20);
    if (followOn() && P.repsDone >= step.target) completeSet(true);
  }
  function skipExercise() {
    if (!P.active || P.finished) return;
    var cur = P.steps[P.idx], j = P.idx + 1;
    while (j < P.steps.length && P.steps[j].itemIdx === cur.itemIdx) j++;
    if (j >= P.steps.length) { finishSession(true); return; }
    P.idx = j; P.phase = 'rest'; P.phaseStart = performance.now(); P.phaseDur = Math.min(25, Math.max(5, +cur.rest || 8)) * 1000; P.lastTickSec = null; P.bpmNow = planBpm();
    Rhythm.configure({ bpm: P.bpmNow });
    renderPlayer();
    toast('已跳过剩余组');
  }
  function togglePause() {
    if (!P.active || P.finished) return;
    if (!P.paused) {
      P.paused = true; P.pauseAt = performance.now(); Rhythm.pause();
    } else {
      var now = performance.now(), dt = now - P.pauseAt; P.pausedTotal += dt; P.phaseStart += dt; P.paused = false; Rhythm.resume();
      if (P.style === 'local' && state.settings.musicName) { var a = $('#bgm-audio'); if (a && a.src) { var pr = a.play(); if (pr && pr.catch) pr.catch(function () {}); } }
    }
    renderPlayer();
  }
  function finishSession(early) {
    P.finished = true; P.early = !!early; P.phase = 'done'; P.paused = false;
    P.elapsedMs = Math.max(0, performance.now() - P.startedPerf - P.pausedTotal);
    Rhythm.stop(); Rhythm.onBeat = null;
    setSitMuted(false);
    try { Bridge.setKeepScreenOn(false); } catch (e) {}
    if (state.settings.cues) Rhythm.cue('done');
    vibrateForce(120);
    if (P.setsDone > 0 && !P.logSaved) {
      var planStyle = (P.plan && P.plan.style) || 'strength';
      var kcal = Math.round((STYLE_MET[planStyle] || 5.0) * (+state.settings.weight || 91) * (P.elapsedMs / 3600000));
      P.kcal = kcal;
      var log = {
        id: 'log_' + Date.now(), planId: P.plan.id, planName: P.plan.name, start: new Date(P.startedAt).toISOString(), end: new Date().toISOString(),
        durationSec: Math.round(P.elapsedMs / 1000), setsDone: P.setsDone, totalSets: P.totalSets, reps: P.repTotalDone, results: P.results.slice(),
        style: planStyle, kcal: kcal, aiFollow: !!P.aiFollow
      };
      state.logs.unshift(log); if (state.logs.length > 300) state.logs.length = 300; saveLogs();
      try { localStorage.setItem(LS.last, P.plan.id); } catch (e) {}
      P.logSaved = true;
      try { if (state.settings.notifyDone) Bridge.notifyDone('训练完成', P.plan.name + ' · 用时 ' + fmtClock(P.elapsedMs / 1000) + ' · ' + kcal + ' 千卡'); } catch (e1) {}
    }
    renderPlayer();
  }
  function closePlayer() {
    try { if (Bridge.stopSpeak) Bridge.stopSpeak(); } catch (e0) {}
    if (P.active && !P.finished) { P.confirmEnd = true; renderPlayer(); return; }
    P.active = false; P.finished = false; P.confirmEnd = false; Rhythm.stop(); Rhythm.onBeat = null;
    setSitMuted(false);
    try { Bridge.setKeepScreenOn(false); } catch (e) {}
    cancelAnimationFrame(P.rafId);
    var el = $('#player'); el.classList.add('hidden'); el.innerHTML = '';
    state.dataNote = false;
    render();
  }
  function cycleStyle() {
    if (!P.active || P.finished) return;
    var list = STYLE_CYCLE.slice(); if (state.settings.musicName) list.push('local');
    var i = list.indexOf(P.style); P.style = list[(i + 1) % list.length];
    Rhythm.configure({ style: P.style, mode: P.mode });
    if (P.style === 'local') { Rhythm._syncLocalAudio(true); }
    toast('本局配乐：' + STYLE_NAMES[P.style]);
    renderPlayer();
  }
  function rhythmLineHTML(pausedCls) {
    var clickOn = (P.mode === 'both' || P.mode === 'beat');
    return '<div class="p-rhythm' + (pausedCls ? ' paused' : '') + '"><span class="eq"><i></i><i></i><i></i></span><b class="num">' + P.bpmNow + ' BPM</b><span>· ' + (STYLE_NAMES[P.style] || '力量训练') + ' · ' + (MODE_NAMES[P.mode] || '音乐+节拍') + (followOn() ? (P.aiFollow ? ' · AI 跟拍计数' : ' · 跟拍计数') : '') + '</span><button class="p-met-toggle' + (clickOn ? ' on' : '') + '" data-act="toggle-metronome">节奏器 ' + (clickOn ? '开' : '关') + '</button></div>';
  }
  function renderPlayer() {
    var el = $('#player');
    if (!P.active) { el.classList.add('hidden'); el.innerHTML = ''; return; }
    el.classList.remove('hidden');
    if (P.finished) { el.innerHTML = summaryHTML(); return; }
    var step = P.steps[P.idx], next = P.steps[P.idx + 1];
    var chName, chCls, exName = step.ex.name, img = exImgTag(step.ex, 0, '', true);
    var setLine, bigHTML, unitText, primaryAct, primaryTxt, subs = '', nextText = '', midHTML = '';
    if (P.phase === 'prepare') {
      chName = (P.aiFollow ? 'AI 跟练 · ' : '') + '准备开始'; chCls = 'prepare';
      setLine = '第 <b>' + step.set + ' / ' + step.sets + '</b> 组 · 目标 ' + specText(step) + ' · 组间休息 ' + step.rest + ' 秒' + (step.mode === 'reps' && followOn() ? ' · ' + tempoInfo().name + '节奏 ' + tempoRepSec(step.bpr, step.bpm) + ' 秒/次' : '');
      bigHTML = '<span id="p-big">' + Math.ceil(P.phaseDur / 1000) + '</span>'; unitText = '秒后开始';
      primaryAct = 'skip-rest'; primaryTxt = '立即开始';
      nextText = '<b>' + esc(step.ex.name) + '</b>';
      midHTML = P.aiFollow ? aiFollowStageHTML(step.ex, 'prepare', { label: '准备 · 先看要领', cueIdx: 0, meta: '第 ' + step.set + '/' + step.sets + ' 组' }) : demoCompactHTML(step.ex);
    } else if (P.phase === 'work') {
      chName = (P.aiFollow ? 'AI 跟练 · ' : '') + '训练中'; chCls = 'work';
      if (step.mode === 'reps') {
        setLine = '第 <b>' + step.set + ' / ' + step.sets + '</b> 组 · 目标 <b>' + step.target + '</b> 次' + (followOn() ? ' · 每 ' + step.bpr + ' 拍 1 次（约 ' + tempoRepSec(step.bpr, step.bpm) + ' 秒 1 次）' : ' · 手动计数');
        bigHTML = '<span id="p-big">' + P.repsDone + '</span><small>/' + step.target + '</small>'; unitText = '次';
        primaryAct = 'done-set'; primaryTxt = '完成本组';
        subs = '<button class="btn soft" data-act="add-rep">＋1 次（手动计数）</button>';
        if (P.aiFollow) midHTML = aiFollowStageHTML(step.ex, 'work', { label: '核心要领', cueIdx: 0, meta: '第 ' + step.set + '/' + step.sets + ' 组 · 跟拍计数' });
        else if (state.settings.aiDemo) midHTML = '<div class="ai-live"><span class="ai-live-tag">AI 教练</span><span>' + esc(exCueList(step.ex)[0]) + '</span><button class="ai-live-btn" data-act="ai-speak" data-id="' + esc(step.ex.id) + '">🔊</button></div>';
      } else {
        setLine = '第 <b>' + step.set + ' / ' + step.sets + '</b> 组 · 保持 ' + step.target + ' 秒';
        bigHTML = '<span id="p-big">' + Math.ceil(Math.max(0, P.phaseDur - (performance.now() - P.phaseStart)) / 1000) + '</span>'; unitText = '秒';
        primaryAct = 'done-set'; primaryTxt = '提前完成本组';
        subs = '<button class="btn soft" data-act="add-time">＋15 秒</button><button class="btn soft" data-act="done-set">完成本组</button>';
        if (P.aiFollow) midHTML = aiFollowStageHTML(step.ex, 'work', { label: '核心要领', cueIdx: 0, meta: '第 ' + step.set + '/' + step.sets + ' 组 · 保持 ' + step.target + ' 秒' });
        else if (state.settings.aiDemo) midHTML = '<div class="ai-live"><span class="ai-live-tag">AI 教练</span><span>' + esc(exCueList(step.ex)[0]) + '</span><button class="ai-live-btn" data-act="ai-speak" data-id="' + esc(step.ex.id) + '">🔊</button></div>';
      }
    } else { // rest
      chName = (P.aiFollow ? 'AI 跟练 · ' : '') + '组间休息'; chCls = 'rest';
      exName = step.ex.name;
      img = exImgTag(step.ex, 0, '', true);
      setLine = '接下来：第 <b>' + step.set + ' / ' + step.sets + '</b> 组 · ' + specText(step);
      bigHTML = '<span id="p-big">' + Math.ceil(P.phaseDur / 1000) + '</span>'; unitText = '秒';
      primaryAct = 'skip-rest'; primaryTxt = '跳过休息，开始下一组';
      var demoEx = (next && next.itemIdx !== step.itemIdx) ? next.ex : step.ex;
      subs = '<button class="btn soft" data-act="add-time">＋15 秒</button>';
      midHTML = P.aiFollow ? aiFollowStageHTML(demoEx, 'rest', { label: (next && next.itemIdx !== step.itemIdx) ? '下一个动作 · 先看要领' : '下一组 · 记住要领', cueIdx: 0, meta: '休息 ' + Math.max(0, Math.round(step.rest)) + ' 秒' }) : demoCompactHTML(demoEx);
      nextText = '下一' + (next ? (next.itemIdx !== step.itemIdx ? '动作' : '组') + '：' + esc(next.ex.name) + ' · 第 ' + next.set + '/' + next.sets + ' 组' : '');
    }
    var pct = P.totalSets ? Math.round(P.setsDone / P.totalSets * 100) : 0;
    var html = '<div class="p-wrap' + (P.aiFollow ? ' ai-follow' : '') + '" style="position:relative">';
    html += '<div class="p-top"><button class="p-close" data-act="close-player">✕</button><div class="p-title">' + esc(P.plan.name) + '</div><div class="p-elapsed num" id="p-elapsed">' + fmtClock(0) + '</div></div>';
    html += '<div class="p-progress"><i id="p-bar" style="width:' + pct + '%"></i></div>';
    html += '<div class="p-body"><div class="p-phase ' + chCls + '">' + chName + '</div>' +
      '<div class="p-ex">' + img + '<div class="p-exname">' + esc(exName) + '</div></div>' +
      '<div class="p-set">' + setLine + '</div>' + midHTML + (P.aiFollow ? '' : breathHTML(P.phase === 'rest' && next && next.itemIdx !== step.itemIdx ? next.ex : step.ex, P.phase)) +
      '<div class="p-stage"><div class="beat-ring" id="p-ring"><div class="beat-core">' + bigHTML + '</div><div class="beat-unit">' + unitText + '</div><div class="beat-dots" id="p-dots"><i></i><i></i><i></i><i></i></div></div></div>' +
      rhythmLineHTML(P.paused) +
      (nextText ? '<div class="p-next">' + nextText + '</div>' : '') +
      '</div>';
    html += '<div class="p-controls"><button class="btn primary" data-act="' + primaryAct + '">' + primaryTxt + '</button><div class="p-sub-controls">' + subs + '</div></div>';
    html += '<div class="p-footer">' +
      '<button class="btn soft" data-act="pause">' + (P.paused ? '继续训练' : '暂停') + '</button>' +
      '<button class="btn soft" data-act="skip-ex">跳过动作</button>' +
      '<button class="btn soft" data-act="cycle-style">切歌</button>' +
      '<button class="btn soft" data-act="end">结束</button></div>';
    if (P.paused) html += '<div class="p-pause-mask"><div class="beat-core" style="font-size:44px">已暂停</div><button class="btn primary lg" style="width:auto;padding:14px 34px" data-act="pause">继续训练</button></div>';
    if (P.confirmEnd) html += '<div class="p-pause-mask"><div class="confirm-box"><p>结束本次训练？<br>已完成的 <b class="accent">' + P.setsDone + '</b> 组会保存到训练记录。</p><div class="row"><button class="btn ghost" data-act="cancel-end">继续训练</button><button class="btn danger" data-act="confirm-end">结束并保存</button></div></div></div>';
    html += '</div>';
    el.innerHTML = html;
    P.lastBig = null; P.lastElapsedTxt = ''; P.lastPaint = 0; P.beatDots = -1;
    var pv = el.querySelector('.ai-video.compact video');
    if (pv) { var pr2 = pv.play(); if (pr2 && pr2.catch) pr2.catch(function () {}); }
    P.beatDots = -1;
    updateElapsedUI();
  }
  function summaryHTML() {
    var m = Math.round(P.elapsedMs / 60000);
    return '<div class="p-wrap"><div class="p-top"><button class="p-close" data-act="close-player">✕</button><div class="p-title">训练总结</div><div class="p-elapsed"></div></div>' +
      '<div class="p-summary"><div class="sum-check">' + ICON_CHECK + '</div><h2>' + (P.early ? (P.aiFollow ? 'AI 跟练已结束并保存' : '已结束并保存') : (P.aiFollow ? 'AI 跟练完成' : '训练完成')) + '</h2><div class="sum-plan">' + esc(P.plan.name) + '</div>' +
      '<div class="sum-grid"><div class="stat-box"><b class="num">' + (P.elapsedMs >= 60000 ? m + '<small style="font-size:12px;color:var(--muted)">分</small>' : Math.round(P.elapsedMs / 1000) + '<small style="font-size:12px;color:var(--muted)">秒</small>') + '</b><span>用时</span></div>' +
      '<div class="stat-box"><b class="num">' + P.kcal + '<small style="font-size:12px;color:var(--muted)">千卡</small></b><span>消耗（估算）</span></div>' +
      '<div class="stat-box"><b class="num">' + P.setsDone + '<small style="font-size:12px;color:var(--muted)">/' + P.totalSets + '</small></b><span>完成组数</span></div>' +
      '<div class="stat-box"><b class="num">' + P.repTotalDone + '</b><span>累计次数</span></div></div>' +
      (P.logSaved ? '<div class="muted" style="font-size:12.5px;margin-bottom:14px">已写入训练记录 · 连续打卡别断</div>' : '<div class="muted" style="font-size:12.5px;margin-bottom:14px">没有完成任何一组，本次不计入记录</div>') +
      '<div style="display:flex;gap:9px;width:100%"><button class="btn ghost" style="flex:1" data-act="restart-plan">再来一次</button><button class="btn primary" style="flex:1" data-act="close-player">完成</button></div></div></div>';
  }
  function setBigText(v) { var sv = String(v); if (P.lastBig === sv) return; P.lastBig = sv; var el = document.getElementById('p-big'); if (el && el.textContent !== sv) el.textContent = sv; }
  function updateElapsedUI() {
    var el = document.getElementById('p-elapsed'); if (!el) return;
    var ms = P.paused ? (P.pauseAt - P.startedPerf - P.pausedTotal) : (performance.now() - P.startedPerf - P.pausedTotal);
    var txt = fmtClock(ms / 1000); if (P.lastElapsedTxt === txt) return; P.lastElapsedTxt = txt;
    el.textContent = txt;
  }
  function playerLoop() {
    if (!P.active) return;
    P.rafId = requestAnimationFrame(playerLoop);
    if (P.finished) return;
    var now = performance.now();
    // v2.8.1：界面刷新限到约 33fps 并跳过无变化的文字写入，把 GPU/主线程留给示范视频解码，避免大屏视频掉帧
    if (now - (P.lastPaint || 0) < 30) return;
    P.lastPaint = now;
    updateElapsedUI();
    var ring = document.getElementById('p-ring');
    if (P.paused || P.confirmEnd) { if (ring) ring.style.setProperty('--beat', '0'); return; }
    // 节拍脉冲
    if (ring) ring.style.setProperty('--beat', String(Math.max(0, 1 - Rhythm.beatPhase())));
    var dots = document.getElementById('p-dots');
    if (dots) {
      var bi = (Rhythm.playing ? Rhythm.beatCount % 4 : -1);
      if (bi !== P.beatDots) {
        P.beatDots = bi;
        var ds = dots.children;
        for (var i = 0; i < ds.length; i++) { ds[i].className = i === bi ? (i === 0 ? 'on acc' : 'on') : ''; }
      }
    }
    if (P.phase === 'work' && P.steps[P.idx]) afUpdateBreath(P.steps[P.idx]);
    var el = now - P.phaseStart;
    if (P.phase === 'prepare' || P.phase === 'rest' || (P.phase === 'work' && P.steps[P.idx] && P.steps[P.idx].mode === 'time')) {
      var remain = Math.max(0, P.phaseDur - el), sec = Math.ceil(remain / 1000);
      setBigText(sec);
      if (remain <= 3200 && sec >= 1 && sec <= 3 && P.lastTickSec !== sec) {
        P.lastTickSec = sec;
        if (state.settings.cues) Rhythm.cue('tick');
        vibrate(25);
      }
      if (remain <= 0) {
        if (P.phase === 'work') completeSet(true);
        else { P.lastTickSec = null; startWork(); }
      }
    } else if (P.phase === 'work') {
      var step = P.steps[P.idx];
      if (step && step.mode === 'reps') setBigText(P.repsDone);
      if (P.aiFollow && step) afUpdateCue(step);
    }
  }
  /* 试听 */
  function startPreview() {
    if (MET.on) { MET.on = false; try { cancelAnimationFrame(MET.raf); } catch (e0) {} }
    Rhythm.stop(); Rhythm.onBeat = null;
    var s = state.settings;
    var style = s.style === 'local' ? (s.musicName ? 'local' : 'strength') : (s.style === 'plan' ? 'strength' : s.style);
    Rhythm.configure({ style: style, mode: s.mode, bpm: +s.bpm, volume: +s.volume, musicVol: +s.musicVol, beatVol: +s.beatVol });
    Rhythm.start();
    state.previewing = true;
    if (s.style === 'local' && s.musicName) Rhythm._syncLocalAudio(true);
    state.previewTimer = setTimeout(stopPreview, 8000);
    render();
  }
  function stopPreview() {
    Rhythm.stop(); Rhythm.onBeat = null; state.previewing = false; clearTimeout(state.previewTimer);
    if (state.tab === 'mine') render();
  }

  /* ======================= 户外跑（GPS 定位 + 轨迹 + 步频自动配乐） ======================= */
  var O = {
    active: false, running: false, waitingPerm: false, mode: 'run',
    startAt: 0, endAt: 0, elapsedMs: 0, lastResume: 0, watchId: null, timer: 0,
    lastPos: null, lat: null, lng: null, acc: null, distM: 0, points: [], result: null, err: '', gpsText: '',
    // v2.4.0 步频配乐
    musicStyle: '', cadSamples: [], cadSpm: 0, cadSrc: '', cadApplied: 0, cadRatio: 1, cadNextAt: 0,
    cadSum: 0, cadN: 0, cadLastSensorT: 0, cadSensorN: -1
  };
  var OD_MODE = { run: { name: '户外跑', met: 7.0 }, walk: { name: '户外健走', met: 3.5 } };
  function odMode() { return OD_MODE[O.mode] || OD_MODE.run; }
  /* ---- 步频测量：计步传感器优先（开机累计步数采样求每分钟步数），没有传感器时用 GPS 速度粗估 ---- */
  function cadenceReset() {
    O.musicStyle = ''; O.cadSamples = []; O.cadSpm = 0; O.cadSrc = ''; O.cadApplied = 0; O.cadRatio = 1;
    O.cadSum = 0; O.cadN = 0; O.cadLastSensorT = 0; O.cadSensorN = -1;
  }
  function outdoorMusicStyle() {
    var s = state.settings;
    if (s.mode === 'off') return '';
    return (s.style === 'local' && s.musicName) ? 'local' : 'run';
  }
  function startOutdoorMusic() {
    var s = state.settings;
    cadenceReset();
    O.musicStyle = outdoorMusicStyle();
    if (!O.musicStyle) return;
    if (state.previewing) stopPreview();
    Rhythm.onBeat = null;
    Rhythm.setVolume(+s.volume || 0.8); Rhythm.setMusicVol(+s.musicVol || 0.5); Rhythm.setBeatVol(+s.beatVol || 0.55);
    O.cadApplied = cadenceRange(O.mode).base;
    if (O.musicStyle === 'local') Rhythm.setLocalRate(1);
    Rhythm.configure({ style: O.musicStyle, mode: s.mode, bpm: O.cadApplied });
    Rhythm.start();
  }
  function stopOutdoorMusic() {
    try { Rhythm.stop(); } catch (e) {}
    Rhythm.onBeat = null;
    O.musicStyle = '';
  }
  // 每 500ms 采一次：返回 {spm, src} 或 null（还在攒数据）
  function sampleCadence(now) {
    var raw = -1;
    try { raw = +Bridge.getSteps(); } catch (e) { raw = -1; }
    if (raw >= 0) {
      var arr = O.cadSamples;
      if (O.cadSensorN < 0 || raw < O.cadSensorN) { arr.length = 0; O.cadSensorN = raw; }
      O.cadSensorN = raw;
      arr.push({ t: now, n: raw });
      while (arr.length > 2 && now - arr[0].t > 10000) arr.shift();
      var a = arr[0], b = arr[arr.length - 1], dt = (b.t - a.t) / 1000, dn = b.n - a.n;
      if (dt >= 6 && dn >= 4) {
        var r = cadenceRange(O.mode), spmS = dn / dt * 60;
        if (spmS >= r.min * 0.6 && spmS <= r.max * 1.15) return { spm: spmS, src: 'sensor' };
      }
      // 有计步传感器但窗口还没攒满，先不切 GPS 估算
      return null;
    }
    // 无计步传感器/权限：用最近一段 GPS 轨迹的平均速度粗估（步幅按跑步 1.05 米、健走 0.68 米）
    var pts = O.points; if (pts.length < 3) return null;
    var last = pts[pts.length - 1], first = last;
    for (var i = pts.length - 2; i >= 0; i--) { if (last.t - pts[i].t >= 4000) { first = pts[i]; break; } }
    var dts = (last.t - first.t) / 1000; if (dts < 4) return null;
    var d = haversine(first.lat, first.lng, last.lat, last.lng), spd = d / dts;
    if (spd < 0.4) return null;
    var stride = O.mode === 'run' ? 1.05 : 0.68;
    return { spm: spd * 60 / stride, src: 'gps' };
  }
  function applyCadence(spm, src, now) {
    // v2.5.0：目标步频改用平滑后的步频（0.5 一次指数平滑）来算，避免 10 秒窗口边界的抖动让配乐 BPM 在 174↔186 之间来回跳
    O.cadSpm = Math.round(O.cadSpm ? (O.cadSpm * 0.5 + spm * 0.5) : spm);
    O.cadSrc = src;
    O.cadSum += O.cadSpm; O.cadN++;
    if (!O.musicStyle || !state.settings.cadenceMusic) return;
    var target = cadenceTarget(O.cadSpm, O.mode);
    if (O.cadApplied && Math.abs(target - O.cadApplied) < 3) return;
    if (O.cadApplied && now < O.cadNextAt) return;
    O.cadNextAt = now + 5000;
    O.cadApplied = target;
    var local = O.musicStyle === 'local';
    if (local) { O.cadRatio = cadenceRatio(target, O.mode); Rhythm.setLocalRate(O.cadRatio); }
    Rhythm.configure({ bpm: target });
  }
  function cadenceHTML() {
    var s = state.settings, r = cadenceRange(O.mode);
    if (!s.cadenceMusic) return '<span class="oc-ic">🎵</span><div class="oc-main"><b>步频自动配乐已关闭</b><span>在「我的 → 设置 → 步频自动配乐」打开后，户外运动会按步频自动换配乐速度</span></div>';
    if (s.mode === 'off') return '<span class="oc-ic">🔇</span><div class="oc-main"><b>节拍模式是“静音”，没有配乐</b><span>到「我的 → 设置 → 节拍模式」选纯音乐 / 音乐+节拍后，跑步时按步频自动配乐</span></div>';
    var srcTxt = O.cadSrc === 'sensor' ? '计步传感器' : (O.cadSrc === 'gps' ? 'GPS 速度估算' : '');
    if (!O.cadSpm) return '<span class="oc-ic">🎵</span><div class="oc-main"><b>步频测量中… 起始 ' + r.base + ' BPM</b><span>先走/跑 6–10 秒测出步频，音乐自动对齐到你的步频（跑 ' + r.min + '–' + r.max + ' 步/分）</span></div>';
    var music = O.musicStyle === 'local'
      ? ('本地音乐 ' + O.cadRatio.toFixed(2) + '× 保调变速（基准 ' + r.base + ' 步/分）')
      : ('跑步配乐 ' + O.cadApplied + ' BPM · 每拍一步');
    return '<span class="oc-ic">👟</span><div class="oc-main"><b>步频 ' + O.cadSpm + ' 步/分<span class="oc-src">' + srcTxt + '</span></b><span>' + music + ' · 步频变了音乐跟着变</span></div>';
  }
  function outdoorElapsed() {
    if (!O.active) return O.elapsedMs;
    return O.running ? O.elapsedMs + (Date.now() - O.lastResume) : O.elapsedMs;
  }
  function outdoorKcal(elMs) { return Math.round(odMode().met * (+state.settings.weight || 91) * (elMs / 3600000)); }
  function paceStr(durSec, distM) {
    if (!(distM > 30)) return '--';
    var spk = Math.round(durSec / (distM / 1000));
    return Math.floor(spk / 60) + "'" + pad2(spk % 60) + '"';
  }
  function haversine(lat1, lng1, lat2, lng2) {
    var R = 6371000, toR = Math.PI / 180;
    var dLat = (lat2 - lat1) * toR, dLng = (lng2 - lng1) * toR;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * toR) * Math.cos(lat2 * toR) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  }
  function outdoorPermBox() {
    var ok = permGranted('location');
    return '<div class="perm-box' + (ok ? ' ok' : '') + '"><div class="pb-main"><b>' + (ok ? '定位权限已开启' : '需要定位权限') + '</b><span>' + (ok ? '开始后记录 GPS 轨迹、距离、配速，位置只存本机' : '户外跑要用 GPS 记录轨迹、距离和配速。点“去开启”，在系统弹窗里选“仅在使用时允许”') + '</span></div>' + (ok ? '' : '<button class="btn primary sm" data-act="perm-ask" data-id="location">去开启</button>') + '</div>';
  }
  function outdoorHTML() {
    var html = '<div class="card od-card">';
    if (O.result) {
      var r = O.result;
      html += '<div class="od-done-t">✓ 已保存到训练记录</div><div class="od-done-n">' + esc(r.name) + '</div>' +
        '<div class="stat-grid two"><div class="stat-box"><b class="num">' + (r.distM / 1000).toFixed(2) + '<small>公里</small></b><span>距离</span></div>' +
        '<div class="stat-box"><b class="num">' + fmtClock(r.durationSec) + '</b><span>用时</span></div>' +
        '<div class="stat-box"><b class="num">' + paceStr(r.durationSec, r.distM) + '</b><span>平均配速 /公里</span></div>' +
        '<div class="stat-box"><b class="num">' + r.kcal + '<small>千卡</small></b><span>消耗（估算）</span></div></div>' +
        (r.cadence ? '<div class="od-cad-done">👟 平均步频 ' + r.cadence + ' 步/分（已写入训练记录）</div>' : '') +
        '<div style="display:flex;gap:8px;margin-top:10px"><button class="btn ghost" style="flex:1" data-act="od-clear">收起</button><button class="btn primary" style="flex:1" data-act="od-start">再运动一次</button></div></div>';
    } else if (O.active) {
      var el = outdoorElapsed(), km = O.distM / 1000;
      html += '<div class="od-head"><div><b>' + odMode().name + ' · GPS 轨迹</b><span>只在本机计算和保存，不上传位置</span></div></div>';
      html += '<div class="od-metrics"><div class="od-m"><b class="num" id="od-dist">' + km.toFixed(2) + '</b><span>公里</span></div>' +
        '<div class="od-m"><b class="num" id="od-time">' + fmtClock(el / 1000) + '</b><span>用时</span></div>' +
        '<div class="od-m"><b class="num" id="od-pace">' + paceStr(el / 1000, O.distM) + '</b><span>配速 /公里</span></div>' +
        '<div class="od-m"><b class="num" id="od-kcal">' + outdoorKcal(el) + '</b><span>千卡</span></div></div>';
      html += '<div class="od-map"><canvas id="od-canvas" width="600" height="360"></canvas><span class="od-gps' + (O.err ? ' err' : (O.lat != null ? ' on' : '')) + '" id="od-gps">' + esc(O.gpsText || (O.lat != null ? 'GPS 已定位 ±' + Math.round(O.acc || 0) + ' 米' : '正在定位…')) + '</span></div>';
      html += '<div class="od-cad" id="od-cad">' + cadenceHTML() + '</div>';
      if (state.settings.breathCue !== false) html += '<div class="breath-chip od-breath"><span class="breath-tag">呼吸方法</span><span class="breath-txt">' + (O.mode === 'walk' ? '健走：能说话就行，两步一吸、两步一呼，别憋气' : '跑步：两步一吸、两步一呼，用鼻子吸气、嘴呼气，别憋气') + '</span></div>';
      html += '<div class="od-mode-row"><button class="chip' + (O.mode === 'run' ? ' on' : '') + '" data-act="od-mode" data-id="run">跑步 7 MET</button><button class="chip' + (O.mode === 'walk' ? ' on' : '') + '" data-act="od-mode" data-id="walk">健走 3.5 MET</button></div>';
      html += '<div class="od-actions">' + (O.running ? '<button class="btn soft" data-act="od-pause">暂停</button>' : '<button class="btn primary" data-act="od-resume">继续</button>') + '<button class="btn danger" data-act="od-stop">结束并保存</button></div>';
      if (O.err) html += '<div class="dim" style="font-size:11.5px;margin-top:8px;color:var(--danger)">' + esc(O.err) + '</div>';
    } else {
      html += '<div class="od-head"><div><b>' + odMode().name + ' · GPS 轨迹</b><span>只在本机计算和保存，不上传位置</span></div></div>';
      html += outdoorPermBox();
      html += '<div class="od-mode-row"><button class="chip' + (O.mode === 'run' ? ' on' : '') + '" data-act="od-mode" data-id="run">跑步 7 MET</button><button class="chip' + (O.mode === 'walk' ? ' on' : '') + '" data-act="od-mode" data-id="walk">健走 3.5 MET</button></div>';
      html += '<div class="dim" style="font-size:12px;line-height:1.6;margin-top:8px">开始后手机实时定位，记录距离、用时、平均配速、估算千卡，并在下方画出轨迹；结束后写入“数据 → 训练记录”，同时计入首页三环。户外运动请留意路面与车辆。</div>';
      html += '<button class="btn primary lg" data-act="od-start" style="width:100%;margin-top:10px">▶ 开始' + esc(odMode().name) + '</button>';
      var om = outdoorMusicStyle();
      html += '<div class="od-tip">' + (!state.settings.cadenceMusic ? '🎵 步频自动配乐已关闭（在「我的 → 设置」里打开）'
        : (!om ? '🔇 节拍模式是“静音”，本次不配乐（可在「我的 → 设置 → 节拍模式」改成纯音乐 / 音乐+节拍）'
          : '🎵 开始后自动播放' + (om === 'local' ? '本地音乐（按步频保调变速）' : '「跑步配乐」（实时合成，无版权素材）') + '，速度自动跟着你的步频（' + (O.mode === 'run' ? '跑步' : '健走') + ' ' + cadenceRange(O.mode).min + '–' + cadenceRange(O.mode).max + ' 步/分），每拍踩一步')) + '</div>';
    }
    html += '</div>';
    refreshSteps();
    html += '<div class="card step-card static"><span class="sc-ic">👟</span><div class="sc-main"><div class="sc-val num">' + (state.steps.ok ? state.steps.today + '<small> 步</small>' : '--<small> 步</small>') + '</div><div class="sc-sub">' + (state.steps.ok ? '今日步数 · 手机计步传感器（打开 App 后累计）' : '计步未开启：需要“运动与健身”权限，且手机要有计步传感器') + '</div></div>' + (state.steps.ok ? '' : '<button class="btn soft sm" data-act="perm-ask" data-id="activity">去开启</button>') + '</div>';
    return html;
  }
  function renderOutdoor() {
    if (state.tab !== 'sport' || state.sportSeg !== 'outdoor') return;
    var box = document.getElementById('outdoor-box');
    if (!box) { render(); return; }
    box.innerHTML = outdoorHTML();
    updateOutdoorUI();
  }
  function stopGeoWatch() {
    try { if (O.watchId != null && navigator.geolocation) navigator.geolocation.clearWatch(O.watchId); } catch (e) {}
    O.watchId = null;
  }
  function startGeoWatch() {
    if (!navigator.geolocation) { O.err = '此设备不支持定位'; return; }
    stopGeoWatch();
    try {
      O.watchId = navigator.geolocation.watchPosition(onGeoPos, onGeoErr, { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 });
    } catch (e) { O.err = '定位启动失败：' + (e.message || e); }
  }
  function onGeoPos(pos) {
    if (!O.active || !pos || !pos.coords) return;
    var lat = +pos.coords.latitude, lng = +pos.coords.longitude, acc = Math.round(+pos.coords.accuracy || 0);
    O.lat = lat; O.lng = lng; O.acc = acc; O.err = '';
    O.gpsText = 'GPS 已定位 ±' + acc + ' 米';
    if (!O.running) { O.lastPos = null; updateOutdoorUI(); return; }
    var p = { lat: lat, lng: lng, acc: acc, t: Date.now() };
    if (O.lastPos) {
      var d = haversine(O.lastPos.lat, O.lastPos.lng, lat, lng);
      if (d >= 1.5 && d <= 300 && acc <= 80) { O.distM += d; O.points.push(p); O.lastPos = p; }
      else if (d > 300) { /* GPS 跳点，忽略不计距离 */ }
    } else if (acc <= 100) { O.lastPos = p; O.points.push(p); }
    updateOutdoorUI();
  }
  function onGeoErr(err) {
    var m = '';
    if (err) {
      if (err.code === 1) m = '定位权限被拒绝，请在系统设置里允许本应用使用位置信息';
      else if (err.code === 2) m = '暂时定位不到（室内或信号弱），请到室外开阔处';
      else if (err.code === 3) m = 'GPS 定位超时，正在重试…';
    }
    O.err = m || '定位失败'; O.gpsText = O.err;
    updateOutdoorUI();
  }
  function drawOutdoorCanvas() {
    var cv = document.getElementById('od-canvas'); if (!cv || !cv.getContext) return;
    var ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(20,30,50,.06)'; ctx.lineWidth = 1;
    for (var gx = 60; gx < W; gx += 60) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke(); }
    for (var gy = 60; gy < H; gy += 60) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }
    var pts = O.points.filter(function (p) { return p.acc <= 100; });
    if (!pts.length) {
      ctx.fillStyle = '#a0a8b3'; ctx.font = '24px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('等待 GPS 信号…', W / 2, H / 2 + 6);
      return;
    }
    var minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
    var kx = Math.cos((O.lat != null ? O.lat : pts[0].lat) * Math.PI / 180);
    pts.forEach(function (p) { var x = p.lng * kx; if (x < minLng) minLng = x; if (x > maxLng) maxLng = x; if (p.lat < minLat) minLat = p.lat; if (p.lat > maxLat) maxLat = p.lat; });
    var spanX = Math.max(maxLng - minLng, 1e-6), spanY = Math.max(maxLat - minLat, 1e-6), pad = 36;
    var sc = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanY, 500000);
    var cx = (minLng + maxLng) / 2, cy = (minLat + maxLat) / 2;
    function mp(p) { return [W / 2 + ((p.lng * kx) - cx) * sc, H / 2 - (p.lat - cy) * sc]; }
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = '#e8402a'; ctx.lineWidth = 8;
    ctx.beginPath();
    pts.forEach(function (p, i) { var m = mp(p); if (i === 0) ctx.moveTo(m[0], m[1]); else ctx.lineTo(m[0], m[1]); });
    ctx.stroke();
    var s0 = mp(pts[0]), e0 = mp(pts[pts.length - 1]);
    ctx.fillStyle = '#12b76a'; ctx.beginPath(); ctx.arc(s0[0], s0[1], 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(e0[0], e0[1], 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8402a'; ctx.beginPath(); ctx.arc(e0[0], e0[1], 7, 0, Math.PI * 2); ctx.fill();
  }
  function updateOutdoorUI() {
    if (!O.active) return;
    var el = outdoorElapsed();
    var d = document.getElementById('od-dist'); if (d) d.textContent = (O.distM / 1000).toFixed(2);
    var t = document.getElementById('od-time'); if (t) t.textContent = fmtClock(el / 1000);
    var p = document.getElementById('od-pace'); if (p) p.textContent = paceStr(el / 1000, O.distM);
    var k = document.getElementById('od-kcal'); if (k) k.textContent = String(outdoorKcal(el));
    var g = document.getElementById('od-gps');
    if (g) {
      g.textContent = O.gpsText || (O.lat != null ? 'GPS 已定位 ±' + Math.round(O.acc || 0) + ' 米' : '正在定位…');
      g.className = 'od-gps' + (O.err ? ' err' : (O.lat != null ? ' on' : ''));
    }
    var c = document.getElementById('od-cad'); if (c) c.innerHTML = cadenceHTML();
    drawOutdoorCanvas();
  }
  function beginOutdoorSession() {
    if (O.active) return;
    O.result = null; O.active = true; O.running = true; O.waitingPerm = false; O.paused = false;
    O.startAt = Date.now(); O.lastResume = Date.now(); O.elapsedMs = 0;
    O.lastPos = null; O.lat = null; O.lng = null; O.acc = null; O.distM = 0; O.points = []; O.err = ''; O.gpsText = '';
    cadenceReset();
    setSitMuted(true);
    try { if (state.settings.keepOn) Bridge.setKeepScreenOn(true); } catch (e) {}
    startOutdoorMusic();
    startGeoWatch();
    clearInterval(O.timer); O.timer = setInterval(outdoorTick, 500);
    renderOutdoor();
    toast('开始' + odMode().name + (O.musicStyle ? '，步频配乐已开启' : '') + '，正在定位…', 2400);
  }
  function outdoorTick() {
    if (!O.active) return;
    var now = Date.now();
    if (O.running) {
      var cad = sampleCadence(now);
      if (cad) applyCadence(cad.spm, cad.src, now);
    }
    updateOutdoorUI();
  }
  function startOutdoor() {
    O.result = null; O.err = ''; O.gpsText = '';
    if (!permGranted('location')) { O.waitingPerm = true; askPerm('location'); return; }
    beginOutdoorSession();
  }
  function pauseOutdoor() {
    if (!O.active || !O.running) return;
    O.elapsedMs += Date.now() - O.lastResume; O.running = false; O.lastPos = null;
    try { Rhythm.pause(); } catch (e) {}
    renderOutdoor();
  }
  function resumeOutdoor() {
    if (!O.active || O.running) return;
    O.running = true; O.lastResume = Date.now(); O.lastPos = null;
    // 暂停期间不算步频：清空采样窗口，恢复后重新攒 6–10 秒
    O.cadSamples = []; O.cadSensorN = -1;
    if (O.musicStyle) { try { Rhythm.resume(); } catch (e2) {} }
    renderOutdoor();
  }
  function stopOutdoor() {
    if (!O.active) return;
    if (O.running) { O.elapsedMs += Date.now() - O.lastResume; O.running = false; }
    O.endAt = Date.now();
    stopGeoWatch(); clearInterval(O.timer); O.timer = 0;
    stopOutdoorMusic();
    setSitMuted(false);
    try { Bridge.setKeepScreenOn(false); } catch (e) {}
    var durSec = Math.max(1, Math.round(O.elapsedMs / 1000));
    var kcal = outdoorKcal(O.elapsedMs), km = O.distM / 1000, mode = odMode();
    var name = mode.name + (km >= 0.05 ? ' ' + km.toFixed(2) + ' 公里' : '');
    var avgCad = O.cadN ? Math.round(O.cadSum / O.cadN) : 0;
    var saved = false;
    if (O.elapsedMs >= 10000) {
      var log = {
        id: 'log_' + Date.now(), planId: 'outdoor', planName: name, start: new Date(O.startAt).toISOString(), end: new Date(O.endAt).toISOString(),
        durationSec: durSec, setsDone: 0, totalSets: 0, reps: 0, results: [], style: O.mode === 'run' ? 'hiit' : 'warmup', kcal: kcal,
        outdoor: true, distanceM: Math.round(O.distM), pace: paceStr(durSec, O.distM), cadence: avgCad
      };
      state.logs.unshift(log); if (state.logs.length > 300) state.logs.length = 300; saveLogs();
      saved = true;
      try { if (state.settings.notifyDone) Bridge.notifyDone('户外运动完成', name + ' · 用时 ' + fmtClock(durSec) + ' · ' + kcal + ' 千卡' + (avgCad ? ' · 步频 ' + avgCad + ' 步/分' : '')); } catch (e2) {}
    }
    O.result = { name: name, distM: O.distM, durationSec: durSec, kcal: kcal, saved: saved, cadence: avgCad };
    O.active = false; O.points = []; O.lastPos = null; O.cadSamples = []; O.cadSpm = 0; O.cadApplied = 0;
    renderOutdoor();
    if (!saved) toast('运动时间太短（不足 10 秒），未记入训练记录', 2800);
  }

  /* ======================= 事件委托 ======================= */
  function onClick(e) {
    var tb = e.target.closest('#tabbar button[data-tab]');
    if (tb) { if (state.previewing) stopPreview(); if (tb.dataset.tab === 'sport' && !O.active) state.sportSeg = 'plans'; switchTab(tb.dataset.tab); return; }
    if (e.target && e.target.id === 'sheet') { closeSheet(); return; }
    var el = e.target.closest('[data-act]'); if (!el) return;
    var act = el.dataset.act, id = el.dataset.id;
    switch (act) {
      case 'go-tab': switchTab(id); break;
      case 'go-sport': state.sportSeg = 'plans'; switchTab('sport'); break;
      case 'go-lib': state.sportSeg = 'library'; switchTab('sport'); break;
      case 'go-outdoor': state.sportSeg = 'outdoor'; switchTab('sport'); break;
      case 'perm-ask': askPerm(id); break;
      case 'open-app-settings': Bridge.openAppSettings(); break;
      case 'od-start': startOutdoor(); break;
      case 'od-pause': pauseOutdoor(); break;
      case 'od-resume': resumeOutdoor(); break;
      case 'od-stop': stopOutdoor(); break;
      case 'od-clear': O.result = null; renderOutdoor(); break;
      case 'od-mode': if (O.active) { toast('运动中不能切换，先结束本次'); break; } O.mode = id; renderOutdoor(); break;
      case 'seg': state.sportSeg = id; render(); break;
      case 'goto-settings': switchTab('mine'); break;
      case 'open-plan': if (e.target.closest('[data-act="start-plan"]')) break; renderPlanSheet(id); break;
      case 'start-plan': e.stopPropagation(); startSession(planOf(id)); break;
      case 'start-ai-follow': e.stopPropagation(); startSession(planOf(id), null, true); break;
      case 'open-ai-follow': renderAiFollowSheet(); break;
      case 'single-ai-follow': startSession(null, exOf(id), true); break;
      case 'single-start': startSession(null, exOf(id)); break;
      case 'open-ex': state.exFrame = 0; renderExSheet(id); break;
      case 'frame': state.exFrame = (state.exFrame + 1) % (exImgCount(exOf(id)) || 1); renderExSheet(id); break;
      case 'close-sheet': closeSheet(); break;
      case 'close-player': closePlayer(); break;
      case 'open-url': Bridge.openUrl(id); break;
      case 'lib-group': LIB.group = id; render(); break;
      case 'lib-equip': LIB.equip = id; render(); break;
      case 'toggle-log': state.logOpen = state.logOpen === id ? null : id; render(); break;
      case 'del-log': if (confirm('删除这条训练记录？')) { state.logs = state.logs.filter(function (l) { return l.id !== id; }); saveLogs(); render(); } break;
      // 资料与体重
      case 'edit-profile': renderProfileSheet(); break;
      case 'profile-save': {
        var s = state.settings;
        var nick = $('#pf-nick'); if (nick && nick.value.trim()) s.nickname = nick.value.trim().slice(0, 12);
        s.height = clampInt($('#pf-height').value, 100, 250, 180);
        var oldW = +s.weight || 91, nw = clampNum($('#pf-weight').value, 30, 250, 91);
        if (Math.abs(nw - oldW) >= 0.05) {
          s.weight = nw; state.body.unshift({ ts: Date.now(), kg: nw }); if (state.body.length > 60) state.body.length = 60; saveBody();
        }
        s.dailyMin = clampInt($('#pf-min').value, 5, 600, 30);
        s.dailyKcal = clampInt($('#pf-kcal').value, 20, 5000, 300);
        s.dailySets = clampInt($('#pf-sets').value, 1, 200, 15);
        saveSettings(); closeSheet(); toast('资料已保存'); render(); break;
      }
      case 'weight-open': renderWeightSheet(); break;
      case 'weight-save': {
        var wEl = $('#w-kg'); var kg = wEl ? parseFloat(wEl.value) : NaN;
        if (!(kg >= 30 && kg <= 250)) { toast('请输入 30–250 之间的体重'); break; }
        kg = Math.round(kg * 10) / 10;
        state.settings.weight = kg; saveSettings();
        state.body.unshift({ ts: Date.now(), kg: kg }); if (state.body.length > 60) state.body.length = 60; saveBody();
        closeSheet(); toast('已记录体重 ' + kg.toFixed(1) + ' kg'); render(); break;
      }
      // 设置
      case 'set-style':
        if (id === 'local' && !state.settings.musicName) { toast('先选择一首本地音乐文件'); $('#music-file').click(); break; }
        state.settings.style = id;
        if (id !== 'plan' && id !== 'local' && STYLES_BPM[id]) { state.settings.bpm = STYLES_BPM[id]; }
        saveSettings(); applySettingsToRhythm(); render(); break;
      case 'set-mode': state.settings.mode = id; saveSettings(); applySettingsToRhythm(); render(); break;
      case 'set-tempo': if (TEMPO_MODES[id]) { state.settings.tempo = id; saveSettings(); applyTempoVisual(); render(); toast('训练节奏：' + tempoInfo().name + '（约 ' + tempoInfo().sec + ' 秒 1 次）'); } break;
      case 'toggle':
        state.settings[id] = !state.settings[id]; saveSettings();
        if (id === 'sitOn') { applySitReminder(); if (state.settings[id] && !permGranted('notification')) toast('请允许通知权限，才能收到久坐提醒', 2600); }
        if (id === 'breathCue') P.breathShown = '';
        render(); break;
      case 'sit-interval': state.settings.sitInterval = clampInt(id, 15, 240, 60); saveSettings(); applySitReminder(); render(); break;
      case 'sit-test': try { Bridge.sitTest(); } catch (e) {} break;
      case 'met-toggle': if (MET.on) metStop(); else metStart(); break;
      case 'met-minus': metSetBpm((+state.settings.metBpm || 120) - 5, true); break;
      case 'met-plus': metSetBpm((+state.settings.metBpm || 120) + 5, true); break;
      case 'met-tap': {
        var tnow = Date.now();
        if (!MET.taps || !MET.lastTap || tnow - MET.lastTap > 2000) MET.taps = [];
        MET.lastTap = tnow; MET.taps.push(tnow); if (MET.taps.length > 5) MET.taps.shift();
        if (MET.taps.length >= 2) {
          var sum = 0; for (var ti = 1; ti < MET.taps.length; ti++) sum += MET.taps[ti] - MET.taps[ti - 1];
          var bpm = clampInt(Math.round(60000 / (sum / (MET.taps.length - 1))), 40, 200, 120);
          metSetBpm(bpm, true); toast('测得速度：' + bpm + ' BPM');
        } else toast('再点一下（连点 2–4 下测速度）');
        break;
      }
      case 'preview': if (state.previewing) stopPreview(); else startPreview(); break;
      case 'pick-music': $('#music-file').click(); break;
      case 'remove-music': idbDel('bgm'); state.settings.musicName = ''; state.settings.musicSize = 0; if (state.settings.style === 'local') state.settings.style = 'plan'; saveSettings(); initLocalAudio(); toast('已移除本地音乐'); render(); break;
      case 'check-update': checkUpdate('manual'); break;
      case 'close-upd': closeUpdateModal(); break;
      case 'open-upd': openUpdateModal(id === 'data' ? 'data' : 'app'); break;
      case 'ai-speak': { var aiEx = exOf(id); if (aiEx) speakCoach(coachSpeakText(aiEx)); break; }
      // v2.5.0 AI 真人示范视频
      case 'vd-chap': {
        var vdEl = document.getElementById('vd-el'), vcfg2 = demoCfg(id);
        if (vdEl && vcfg2) {
          var vch = (vcfg2.chapters || [])[+el.dataset.i];
          if (vch) { try { vdEl.currentTime = vch.t + 0.01; } catch (e) {} vdEl.dispatchEvent(new Event('timeupdate')); var vp = vdEl.play(); if (vp && vp.catch) vp.catch(function () {}); }
        }
        break;
      }
      case 'vd-slow': {
        var vsEl = document.getElementById('vd-el');
        demoSlow[id] = !demoSlow[id];
        if (vsEl) vsEl.playbackRate = demoSlow[id] ? 0.5 : 1;
        el.textContent = demoSlow[id] ? '正常 1×' : '慢放 0.5×';
        el.classList.toggle('on', !!demoSlow[id]);
        toast(demoSlow[id] ? '已切到 0.5 倍慢放，看清分解动作' : '已恢复正常速度');
        break;
      }
      case 'vd-replay': {
        var vrEl = document.getElementById('vd-el');
        if (vrEl) { try { vrEl.currentTime = 0; } catch (e) {} var vrp = vrEl.play(); if (vrp && vrp.catch) vrp.catch(function () {}); }
        break;
      }
      case 'vd-retry': delete demoErr[id]; renderExSheet(id); break;
      case 'install': startInstall(); break;
      case 'install-full': startInstallFull(); break;
      // 编辑器
      case 'new-plan': state.editing = newPlanDraft(); state.pickerQ = ''; renderEditor(); break;
      case 'edit-plan': state.editing = clone(planOf(id)); state.pickerQ = ''; renderEditor(); break;
      case 'del-plan': if (confirm('删除这个自建计划？')) {
        try { var del = JSON.parse(localStorage.getItem('fss_deleted_plans_v1') || '[]'); if (del.indexOf(id) < 0) del.push(id); localStorage.setItem('fss_deleted_plans_v1', JSON.stringify(del)); } catch (e2) {}
        state.plans = state.plans.filter(function (p) { return p.id !== id; }); savePlans(); closeSheet(); render();
      } break;
      case 'ed-add-ex': syncEditingForm(); state.pickerQ = ''; renderPicker(); break;
      case 'ed-pick': {
        var ex = exOf(id); if (!state.editing || !ex) break;
        state.editing.items.push({ ex: ex.id, sets: ex.sets || 3, target: ex.target || 10, rest: ex.rest != null ? ex.rest : 60 });
        renderEditor(); break;
      }
      case 'ed-remove-item': syncEditingForm(); if (state.editing) { state.editing.items.splice(+id, 1); renderEditor(); } break;
      case 'ed-save': {
        var ed = state.editing; if (!ed) break;
        syncEditingForm();
        ed.name = (ed.name || '').trim(); ed.desc = (ed.desc || '').trim();
        if (!ed.name) { toast('请填写计划名称'); break; }
        if (!ed.items.length) { toast('至少添加一个动作'); break; }
        delete ed._new;
        var i = -1; for (var k = 0; k < state.plans.length; k++) if (state.plans[k].id === ed.id) { i = k; break; }
        if (i >= 0) state.plans[i] = ed; else state.plans.push(ed);
        savePlans(); state.editing = null; closeSheet(); toast('计划已保存'); state.sportSeg = 'plans'; switchTab('sport'); break;
      }
      // 播放器
      case 'skip-rest': skipRestOrPrepare(); break;
      case 'add-time': addTime(); break;
      case 'done-set': completeSet(); break;
      case 'add-rep': addRep(); break;
      case 'skip-ex': skipExercise(); break;
      case 'pause': togglePause(); break;
      case 'cycle-style': cycleStyle(); break;
      case 'toggle-metronome': {
        if (P.mode === 'both' || P.mode === 'beat') P.mode = (P.mode === 'beat' ? 'off' : 'music');
        else P.mode = 'both';
        Rhythm.configure({ mode: P.mode });
        toast('节奏器（节拍提示音）：' + ((P.mode === 'both' || P.mode === 'beat') ? '开' : '关'));
        renderPlayer(); break;
      }
      case 'end': P.confirmEnd = true; renderPlayer(); break;
      case 'cancel-end': P.confirmEnd = false; renderPlayer(); break;
      case 'confirm-end': finishSession(true); break;
      case 'restart-plan': {
        var pl = P.plan; var real = planOf(pl.id); var single = null;
        if (!real) { single = exOf(pl.items[0].ex); }
        P.active = false; cancelAnimationFrame(P.rafId);
        if (real) startSession(real); else if (single) startSession(null, single); break;
      }
    }
  }

  document.addEventListener('click', onClick);
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t && state.editing && (t.id === 'ed-name' || t.id === 'ed-desc')) { state.editing[t.id === 'ed-name' ? 'name' : 'desc'] = t.value; }
    if (t && t.dataset && t.dataset.ed && state.editing) {
      var i = +t.dataset.i, f = t.dataset.ed, v = Math.max(0, parseInt(t.value, 10) || 0);
      if (f === 'sets') state.editing.items[i].sets = Math.max(1, Math.min(20, v || 1));
      else if (f === 'target') state.editing.items[i].target = Math.max(1, v || 1);
      else if (f === 'rest') state.editing.items[i].rest = Math.min(600, v);
    }
  });

  /* 本地音乐选择 */
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t && t.id === 'music-file' && t.files && t.files[0]) {
      var f = t.files[0];
      if (f.size > 120 * 1024 * 1024) { toast('文件太大（超过 120MB），请换一首'); t.value = ''; return; }
      idbPut('bgm', f).then(function () {
        state.settings.musicName = f.name; state.settings.musicSize = f.size; state.settings.style = 'local'; saveSettings();
        return initLocalAudio();
      }).then(function () { toast('已设为本地音乐：' + f.name); if (state.tab === 'mine') render(); })
        .catch(function (err) { toast('保存失败：' + (err && err.message || err)); });
      t.value = '';
    }
    if (t && t.tagName === 'SELECT' && t.id === 'ed-style' && state.editing) { state.editing.style = t.value; if (STYLES_BPM[t.value]) { state.editing.bpm = STYLES_BPM[t.value]; var b = $('#ed-bpm'); if (b) b.value = state.editing.bpm; } }
  });

  /* 安卓返回键：由原生调用，返回 true 表示页面已处理 */
  window.__onBack = function () {
    if (state.updateModal) { closeUpdateModal(); return true; }
    if (!$('#sheet').classList.contains('hidden')) { closeSheet(); return true; }
    if (P.active) { if (P.finished) closePlayer(); else { P.confirmEnd = true; renderPlayer(); } return true; }
    if (state.previewing) { stopPreview(); return true; }
    if (MET.on) { metStop(); return true; }
    if (state.tab === 'sport' && state.sportSeg === 'outdoor') {
      if (O.active) { toast('户外运动进行中，点“结束并保存”才停止记录'); return true; }
      O.result = null; state.sportSeg = 'plans'; render(); return true;
    }
    if (state.tab === 'sport' && state.sportSeg === 'library') { state.sportSeg = 'plans'; render(); return true; }
    if (state.tab !== 'home') { switchTab('home'); return true; }
    return false;
  };

  /* ======================= 启动 ======================= */
  function boot() {
    initAppVersion();
    Promise.all([fetchJSON('data/exercises.json'), fetchJSON('data/plans.json')]).then(function (res) {
      var bundledEx = res[0], bundledPlans = res[1];
      var storedEx = null, storedDv = 0;
      try { storedEx = JSON.parse(localStorage.getItem(LS.ex) || 'null'); storedDv = +(localStorage.getItem(LS.dv) || 0); } catch (e) {}
      if (storedEx && storedEx.length && storedDv >= BUNDLED_DATA_VERSION) { state.exercises = storedEx; state.dataVersion = storedDv; }
      else { state.exercises = bundledEx; state.dataVersion = BUNDLED_DATA_VERSION; saveEx(); }
      try { state.plans = JSON.parse(localStorage.getItem(LS.plans) || 'null') || bundledPlans; } catch (e) { state.plans = bundledPlans; }
      // 合并内置计划里新增的（版本升级时）
      bundledPlans.forEach(function (bp) { if (!planOf(bp.id)) state.plans.push(bp); });
      savePlans();
      try { state.logs = JSON.parse(localStorage.getItem(LS.logs) || '[]'); } catch (e) { state.logs = []; }
      try { state.body = JSON.parse(localStorage.getItem(LS.body) || '[]'); } catch (e) { state.body = []; }
      try { state.settings = Object.assign({}, DEFAULT_SETTINGS, JSON.parse(localStorage.getItem(LS.set) || '{}')); } catch (e) { state.settings = Object.assign({}, DEFAULT_SETTINGS); }
      initLocalAudio();
      applyTempoVisual();
      applySitReminder();
      refreshPermsState(); refreshSteps();
      render();
      loadDemoIndex();
      state.promptedKey = '';
      // v2.6.0：每次启动（登录）自动检查更新；发现新版立刻弹窗列出更新内容，轻量更新也弹窗说明
      setTimeout(function () { checkUpdate('auto'); }, 250);
    }).catch(function (e) {
      $('#page').innerHTML = '<div class="empty"><b>数据加载失败</b>' + esc(e && e.message || e) + '</div>';
    });
    // 切回前台时顺手检查一次（每 30 分钟最多一次）
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      refreshPermsState(); refreshSteps();
      if (!P.active && (state.tab === 'mine' || state.tab === 'home')) render();
      if (state.tab === 'sport' && state.sportSeg === 'outdoor') renderOutdoor();
      if (Date.now() - state.lastCheck > 30 * 60 * 1000 && !P.active) checkUpdate('auto');
    });
  }
  boot();
})();