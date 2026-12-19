/* 自健 FitSelf · 主程序（纯原生 JS，无框架依赖，离线可用） */
(function () {
  'use strict';

  /* ======================= 常量与状态 ======================= */
  var LS = {
    ex: 'fss_exercises_v1', dv: 'fss_data_version', plans: 'fss_plans_v1', logs: 'fss_logs_v1',
    set: 'fss_settings_v1', last: 'fss_last_plan_v1'
  };
  var BUNDLED_DATA_VERSION = 1;
  var UPDATE_BASE = 'https://raw.githubusercontent.com/zfdtyjx/fit-self-app/main/static/';
  var REPO_URL = 'https://github.com/zfdtyjx/fit-self-app';
  var STYLE_NAMES = { warmup: '热身激活', strength: '力量训练', hiit: 'HIIT 燃脂', stretch: '拉伸放松', local: '本地音乐' };
  var MODE_NAMES = { music: '纯音乐', both: '音乐+节拍', beat: '节拍器', off: '静音' };
  var STYLE_CYCLE = ['warmup', 'strength', 'hiit', 'stretch'];
  var GROUP_CHARS = { '胸': '胸', '背': '背', '腿': '腿', '肩': '肩', '手臂': '臂', '核心': '核', '有氧': '氧', '拉伸': '拉' };
  var GROUP_ORDER = ['胸', '背', '腿', '肩', '手臂', '核心', '有氧', '拉伸'];
  var EQUIPS = ['全部', '徒手', '哑铃', '杠铃', '器械', '绳索', '其他'];
  var DEFAULT_SETTINGS = {
    style: 'plan', mode: 'both', bpm: 120, volume: 0.8, musicVol: 0.5, beatVol: 0.55,
    follow: true, cues: true, vibrate: true, autoRest: true, keepOn: true, musicName: '', musicSize: 0
  };
  var Bridge = window.FitApp || {
    getVersionName: function () { return '1.0.0'; }, getVersionCode: function () { return 1; },
    openUrl: function (u) { window.open(u, '_blank'); }, vibrate: function () {},
    setKeepScreenOn: function () {}, downloadAndInstall: function () { toast('请在手机 App 内使用一键更新'); },
    installPending: function () {}
  };

  var state = {
    exercises: [], plans: [], logs: [], settings: {}, dataVersion: BUNDLED_DATA_VERSION,
    appVersion: '1.0.0', tab: 'home', remote: null, update: null, checking: false, lastCheck: 0,
    install: null, dataNote: false, exFrame: 0, editing: null, sheet: null, pickerQ: '', logOpen: null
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
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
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
  function saveEx() { localStorage.setItem(LS.ex, JSON.stringify(state.exercises)); localStorage.setItem(LS.dv, String(state.dataVersion)); }
  function savePlans() { localStorage.setItem(LS.plans, JSON.stringify(state.plans)); }
  function saveLogs() { localStorage.setItem(LS.logs, JSON.stringify(state.logs)); }
  function saveSettings() { localStorage.setItem(LS.set, JSON.stringify(state.settings)); }
  function fetchJSON(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  function exOf(id) { for (var i = 0; i < state.exercises.length; i++) if (state.exercises[i].id === id) return state.exercises[i]; return null; }
  function planOf(id) { for (var i = 0; i < state.plans.length; i++) if (state.plans[i].id === id) return state.plans[i]; return null; }

  /* ======================= 设置 → 节奏引擎 ======================= */
  function applySettingsToRhythm() {
    var s = state.settings;
    Rhythm.configure({
      volume: +s.volume, musicVol: +s.musicVol, beatVol: +s.beatVol,
      style: (s.style === 'local' ? 'warmup' : (s.style === 'plan' ? 'strength' : s.style)),
      mode: s.mode, bpm: +s.bpm
    });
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

  /* ======================= 训练统计 ======================= */
  function computeStats() {
    var logs = state.logs, totalSec = 0, byDay = {};
    logs.forEach(function (l) { totalSec += l.durationSec || 0; var k = dayKey(new Date(l.start)); byDay[k] = (byDay[k] || 0) + (l.durationSec || 0); });
    var streak = 0, d = new Date();
    if (!byDay[dayKey(d)]) d.setDate(d.getDate() - 1);
    while (byDay[dayKey(d)]) { streak++; d.setDate(d.getDate() - 1); }
    var now = new Date(), mon = new Date(now); mon.setDate(now.getDate() - ((now.getDay() + 6) % 7)); mon.setHours(0, 0, 0, 0);
    var weekLogs = logs.filter(function (l) { return new Date(l.start) >= mon; });
    var weekSec = weekLogs.reduce(function (a, l) { return a + (l.durationSec || 0); }, 0);
    return { count: logs.length, totalSec: totalSec, streak: streak, weekCount: weekLogs.length, weekSec: weekSec, byDay: byDay };
  }

  /* ======================= 热更新 ======================= */
  function checkUpdate(manual) {
    if (state.checking) return Promise.resolve();
    state.checking = true;
    if (state.tab === 'settings') refreshUpdateBox();
    var url = UPDATE_BASE + 'version.json?t=' + Date.now();
    return fetchJSON(url).then(function (v) {
      state.remote = v; state.lastCheck = Date.now();
      var p;
      if ((+v.data_version || 1) > state.dataVersion) {
        p = applyPatch(v).then(function () { state.dataNote = true; if (manual) toast('动作库已热更新到 v' + state.dataVersion); })
          .catch(function (e) { if (manual) toast('动作库补丁更新失败：' + e.message); });
      } else { p = Promise.resolve(); }
      return p.then(function () {
        state.update = (v.app_version && cmpVer(v.app_version, state.appVersion) > 0) ? v : null;
        state.checking = false;
        if (manual && !state.dataNote) toast(state.update ? ('发现新版本 v' + state.update.app_version) : '已是最新版本');
        refreshTopBadges(); if (state.tab === 'settings') render(); else refreshUpdateBox();
      });
    }).catch(function (e) {
      state.checking = false;
      if (manual) toast('检查更新失败：' + (e.message || e) + '（GitHub 访问可能受限）', 3200);
      if (state.tab === 'settings') refreshUpdateBox();
    });
  }
  function applyPatch(v) {
    var purl = v.patch_url || (UPDATE_BASE + 'patches/patch_v' + v.data_version + '.json');
    return fetchJSON(purl + (purl.indexOf('?') >= 0 ? '&' : '?') + 't=' + Date.now()).then(function (p) {
      var ex = state.exercises.filter(function (e) { return (p.exercises_delete || []).indexOf(e.id) < 0; });
      (p.exercises_upsert || []).forEach(function (item) {
        var i = -1; for (var k = 0; k < ex.length; k++) if (ex[k].id === item.id) { i = k; break; }
        if (i >= 0) ex[i] = item; else ex.push(item);
      });
      state.exercises = ex; state.dataVersion = +v.data_version; saveEx();
      if (p.plans_upsert && p.plans_upsert.length) {
        var savedIds = JSON.parse(localStorage.getItem('fss_deleted_plans_v1') || '[]');
        p.plans_upsert.forEach(function (pl) {
          var i = -1; for (var k = 0; k < state.plans.length; k++) if (state.plans[k].id === pl.id) { i = k; break; }
          if (i >= 0) { if (state.plans[i].builtin) state.plans[i] = pl; } else if (savedIds.indexOf(pl.id) < 0) state.plans.push(pl);
        });
        savePlans();
      }
      refreshTopBadges();
      if (state.tab === 'library' || state.tab === 'home' || state.tab === 'plans') render();
      return true;
    });
  }
  function startInstall() {
    var v = state.update; if (!v) return;
    if (state.install && state.install.status === 'permission') { Bridge.installPending(); return; }
    state.install = { status: 'downloading', pct: 0 };
    refreshUpdateBox();
    var name = v.apk_name || ('fit-self-v' + v.app_version + '.apk');
    try { Bridge.downloadAndInstall(v.apk_url, v.apk_sha256 || '', name); }
    catch (e) { state.install = { status: 'error', msg: String(e.message || e) }; refreshUpdateBox(); }
  }
  window.__updateEvent = function (ev) {
    if (!ev) return;
    if (ev.type === 'progress') { state.install = { status: 'downloading', pct: ev.pct }; refreshUpdateBox(); }
    else if (ev.type === 'error') { state.install = { status: 'error', msg: ev.msg || '未知错误' }; refreshUpdateBox(); toast('更新失败：' + (ev.msg || '未知错误'), 3000); }
    else if (ev.type === 'need_permission') { state.install = { status: 'permission' }; refreshUpdateBox(); toast('请允许“安装未知应用”，返回后点“继续安装”', 3600); }
    else if (ev.type === 'installing') { state.install = { status: 'installing' }; refreshUpdateBox(); }
    else if (ev.type === 'saved') { /* 下载并校验完成，等待系统安装器 */ }
  };
  function refreshTopBadges() {
    var tv = $('#top-ver'), td = $('#top-data');
    if (tv) tv.innerHTML = 'v<b>' + esc(state.appVersion) + '</b>';
    if (td) td.innerHTML = '数据 <b>v' + esc(state.dataVersion) + '</b>' + (state.update ? ' · 有新版本' : '');
    var tb = $('#tabbar button[data-tab="settings"]');
    if (tb) { var old = tb.querySelector('.dot'); if (old) old.remove(); if (state.update) { var d = document.createElement('i'); d.className = 'dot'; tb.appendChild(d); } }
  }
  function refreshUpdateBox() { var b = $('#update-box'); if (b) b.innerHTML = updateBoxHTML(); }

  /* ======================= 渲染：路由 ======================= */
  var ICON_PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>';
  var ICON_CHECK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  function render() {
    refreshTopBadges();
    var page = $('#page');
    if (state.tab === 'home') page.innerHTML = pageHome();
    else if (state.tab === 'plans') page.innerHTML = pagePlans();
    else if (state.tab === 'library') page.innerHTML = pageLibrary();
    else if (state.tab === 'logs') page.innerHTML = pageLogs();
    else page.innerHTML = pageSettings();
    $$('#tabbar button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === state.tab); });
    window.scrollTo(0, 0);
    if (state.tab === 'library') bindLibrary();
    if (state.tab === 'settings') bindSettings();
  }
  function switchTab(tab) { state.tab = tab; render(); }

  /* ======================= 页面：首页 ======================= */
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
  function planCardHTML(p) {
    var nm = planMinutes(p), n = (p.items || []).length;
    return '<button class="plan-card" data-act="open-plan" data-id="' + esc(p.id) + '">' +
      '<span class="pc-go">' + ICON_PLAY + '</span>' +
      '<div class="pc-name">' + esc(p.name) + '</div>' +
      '<div class="pc-desc">' + esc(p.desc || '') + '</div>' +
      '<div class="pc-foot"><i class="pc-style style-' + esc(p.style || 'strength') + '"></i>' + n + ' 个动作 · 约 ' + nm + ' 分钟</div>' +
      '</button>';
  }
  function pageHome() {
    var st = computeStats();
    var html = '';
    html += '<div class="hero card">' +
      '<div class="hero-kicker">FIT SELF · 自用训练台</div>' +
      '<div class="hero-title">今天，练就完了。</div>' +
      '<div class="hero-stats"><span>本周 <b class="num">' + st.weekCount + '</b>次</span><span>本周 <b class="num">' + Math.round(st.weekSec / 60) + '</b>分钟</span><span>连续 <b class="num">' + st.streak + '</b>天</span></div>' +
      '</div>';
    if (state.update) {
      html += '<div class="banner" data-act="goto-settings"><span>发现新版本 v' + esc(state.update.app_version) + '，支持应用内一键更新</span><button class="btn primary sm" data-act="install">更新</button></div>';
    }
    if (state.dataNote) {
      html += '<div class="banner data"><span>动作库已热更新到 v' + esc(state.dataVersion) + '，共 ' + state.exercises.length + ' 个动作</span></div>';
    }
    html += '<div class="sec-title">快速开始<span>计划自带配乐与节奏</span><a class="more" data-act="go-tab" data-id="plans">全部 ' + state.plans.length + ' 个计划 →</a></div>';
    var quick = state.plans.filter(function (p) { return ['hiit_burn', 'fullbody_beginner', 'push_day', 'pull_day', 'leg_day', 'stretch_cooldown'].indexOf(p.id) >= 0; });
    state.plans.forEach(function (p) { if (quick.length < 6 && quick.indexOf(p) < 0) quick.push(p); });
    html += '<div class="plan-grid">' + quick.slice(0, 6).map(planCardHTML).join('') + '</div>';
    var last = null; try { last = planOf(localStorage.getItem(LS.last) || ''); } catch (e) {}
    if (last) {
      html += '<div class="sec-title">继续上次</div><div class="card plan-row" data-act="open-plan" data-id="' + esc(last.id) + '" style="cursor:pointer"><div class="pr-main"><div class="pr-name">' + esc(last.name) + '</div><div class="pr-sub">' + planMinutes(last) + ' 分钟 · ' + (STYLE_NAMES[last.style] || '力量训练') + ' ' + (last.bpm || 120) + ' BPM</div></div><div class="pr-actions"><button class="btn primary sm" data-act="start-plan" data-id="' + esc(last.id) + '">开始</button></div></div>';
    }
    if (state.logs.length) {
      var l = state.logs[0];
      html += '<div class="sec-title">最近一次<span>' + esc(fmtDate(l.start)) + '</span><a class="more" data-act="go-tab" data-id="logs">全部记录 →</a></div>' +
        '<div class="card plan-row"><div class="pr-main"><div class="pr-name">' + esc(l.planName) + '</div><div class="pr-sub">耗时 ' + fmtMin(l.durationSec) + ' · 完成 ' + l.setsDone + ' 组</div></div></div>';
    }
    return html;
  }

  /* ======================= 页面：计划 ======================= */
  function pagePlans() {
    var html = '<div class="sec-title">训练计划<span>共 ' + state.plans.length + ' 个</span><a class="more" data-act="new-plan">＋ 新建计划</a></div><div class="plan-list">';
    state.plans.forEach(function (p) {
      var own = !p.builtin;
      html += '<div class="card plan-row" data-act="open-plan" data-id="' + esc(p.id) + '" style="cursor:pointer">' +
        '<div class="pr-main"><div class="pr-name">' + esc(p.name) + (own ? ' <span class="badge own">自建</span>' : '') + '</div>' +
        '<div class="pr-sub">' + (p.items || []).length + ' 个动作 · 约 ' + planMinutes(p) + ' 分钟 · ' + (STYLE_NAMES[p.style] || '力量训练') + ' ' + (p.bpm || 120) + ' BPM</div></div>' +
        '<div class="pr-actions"><button class="btn primary sm" data-act="start-plan" data-id="' + esc(p.id) + '">开始</button></div></div>';
    });
    html += '</div><div class="empty" style="margin-top:12px">点「新建计划」把自己常练的动作串成一套，<br>每个动作会自动匹配节奏，整套用同一首配乐。</div>';
    return html;
  }

  /* ======================= 页面：动作库 ======================= */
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
    var img = (ex.images && ex.images[0]) ? '<img loading="lazy" src="' + esc(ex.images[0]) + '" alt="" onerror="this.parentNode.classList.remove(\'hasimg\');this.remove()">' : '';
    var ch = GROUP_CHARS[ex.groupName] || '练';
    return '<button class="ex-item" data-act="open-ex" data-id="' + esc(ex.id) + '">' +
      '<div class="ex-thumb ' + (img ? 'hasimg' : '') + '"><span class="ph">' + ch + '</span>' + img + (ex.douyin ? '<span class="dy-dot">抖音</span>' : '') + '</div>' +
      '<div class="ex-info"><div class="ex-name">' + esc(ex.name) + '</div>' +
      '<div class="ex-sub">' + esc(ex.groupName) + ' · ' + esc(ex.equipmentName) + ' · ' + esc(ex.levelName || '入门') + ' · ' + esc(ex.muscles && ex.muscles[0] || '') + '</div>' +
      '<div class="ex-bpm">节奏 ' + ex.bpm + ' BPM · ' + (ex.mode === 'time' ? ex.target + ' 秒/组' : ex.target + ' 次/组') + ' · 组间 ' + ex.rest + ' 秒</div></div>' +
      '<span class="ex-arrow">›</span></button>';
  }
  function pageLibrary() {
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

  /* ======================= 页面：记录 ======================= */
  function pageLogs() {
    var st = computeStats();
    var html = '<div class="sec-title">训练记录<span>数据只存在这台手机</span></div>';
    html += '<div class="stat-grid">' +
      '<div class="stat-box"><b class="num">' + st.count + '</b><span>总次数</span></div>' +
      '<div class="stat-box"><b class="num">' + Math.round(st.totalSec / 60) + '</b><span>总分钟</span></div>' +
      '<div class="stat-box"><b class="num">' + st.streak + '</b><span>连续天数</span></div>' +
      '<div class="stat-box"><b class="num">' + st.weekCount + '</b><span>本周次数</span></div></div>';
    // 最近 7 天
    var days = [], now = new Date(), mon = new Date(now); mon.setDate(now.getDate() - 6); mon.setHours(0, 0, 0, 0);
    for (var i = 0; i < 7; i++) { var d = new Date(mon); d.setDate(mon.getDate() + i); var k = dayKey(d); days.push({ label: '日一二三四五六'[d.getDay()], min: Math.round((st.byDay[k] || 0) / 60), today: k === dayKey(now) }); }
    var maxMin = Math.max(10, Math.max.apply(null, days.map(function (x) { return x.min; })));
    html += '<div class="card" style="margin-top:10px;padding:10px 12px 8px"><div class="muted" style="font-size:12px">最近 7 天训练时长（分钟）</div><div class="week-chart">' +
      days.map(function (x) { return '<div class="wc-col' + (x.today ? ' today' : '') + '"><span class="wc-val">' + (x.min || '') + '</span><div class="wc-bar' + (x.min ? '' : ' zero') + '" style="height:' + Math.max(3, Math.round(x.min / maxMin * 62)) + 'px"></div><span class="wc-lab">' + x.label + '</span></div>'; }).join('') + '</div></div>';
    if (!state.logs.length) { html += '<div class="empty" style="margin-top:14px"><b>还没有训练记录</b>去「训练」开一套计划，练完会自动记录</div>'; return html; }
    html += '<div class="sec-title">历史<span>共 ' + state.logs.length + ' 条</span></div><div class="plan-list">';
    state.logs.slice(0, 60).forEach(function (l) {
      var open = state.logOpen === l.id;
      html += '<div class="card log-card"><div class="log-top"><span class="log-name">' + esc(l.planName) + '</span><span class="log-date">' + fmtDate(l.start) + '</span></div>' +
        '<div class="log-meta"><span>用时 <b>' + fmtMin(l.durationSec) + '</b></span><span>完成 <b>' + l.setsDone + '/' + l.totalSets + '</b> 组</span>' + (l.reps ? '<span>累计 <b>' + l.reps + '</b> 次</span>' : '') + '</div>' +
        (open ? '<div class="log-items">' + (l.results || []).map(function (r) { return esc(r.name) + ' 第' + r.set + '组：' + r.done + (r.mode === 'time' ? ' 秒' : ' 次') + (r.mode === 'reps' && r.target ? ' / 目标 ' + r.target : ''); }).join('<br>') + '</div>' : '') +
        '<div style="display:flex;justify-content:space-between"><button class="log-del" data-act="toggle-log" data-id="' + esc(l.id) + '">' + (open ? '收起明细 ▲' : '查看明细 ▼') + '</button><button class="log-del" data-act="del-log" data-id="' + esc(l.id) + '">删除</button></div></div>';
    });
    html += '</div>';
    return html;
  }

  /* ======================= 页面：设置 ======================= */
  function updateBoxHTML() {
    var ins = state.install, v = state.update;
    if (!ins && !v) {
      return '<div class="ub-title" style="color:var(--ok)">✓ 已是最新版本</div><div class="muted">App v' + esc(state.appVersion) + ' · 动作库 v' + esc(state.dataVersion) + '（' + state.exercises.length + ' 个动作）</div>' + (state.lastCheck ? '<div class="dim" style="font-size:11.5px;margin-top:4px">上次检查：' + fmtDate(state.lastCheck) + '</div>' : '');
    }
    if (ins && ins.status === 'downloading') {
      return '<div class="ub-title">正在下载 v' + esc(v.app_version) + '…</div><div class="progress"><i style="width:' + ins.pct + '%"></i></div><div class="muted num">' + ins.pct + '% · 下载完成后自动调起系统安装，请点“安装”</div>';
    }
    if (ins && ins.status === 'permission') {
      return '<div class="ub-title">需要允许安装未知应用</div><div class="muted" style="margin-bottom:8px">安装包已下载并校验完成。请在系统设置里为本应用打开“允许安装未知应用”，返回后点下面按钮继续。</div><button class="btn primary sm" data-act="install">继续安装</button>';
    }
    if (ins && ins.status === 'installing') {
      return '<div class="ub-title">正在调起系统安装器…</div><div class="muted">如果没有弹出安装界面，请回到桌面通知栏点击下载完成的 APK。</div>';
    }
    if (ins && ins.status === 'error') {
      return '<div class="ub-title" style="color:var(--danger)">更新失败</div><div class="muted" style="margin-bottom:8px">' + esc(ins.msg) + '</div><button class="btn primary sm" data-act="install">重试</button>';
    }
    return '<div class="ub-title">发现新版本 v' + esc(v.app_version) + '</div>' +
      '<div class="muted">当前 v' + esc(state.appVersion) + (v.apk_size ? ' · 安装包 ' + (v.apk_size / 1048576).toFixed(1) + ' MB' : '') + '</div>' +
      '<div class="ub-log">' + esc(v.changelog || '常规更新') + '</div>' +
      '<button class="btn primary" data-act="install" style="width:100%">立即更新（下载并安装）</button>' +
      '<div class="dim" style="font-size:11px;margin-top:6px">下载后自动校验 SHA-256；安装包来自 GitHub Release，数据不受影响</div>';
  }
  function pageSettings() {
    var s = state.settings;
    var html = '<div class="sec-title">设置<span>节奏 · 音乐 · 更新</span></div>';

    html += '<div class="set-block"><h3>节奏与音乐</h3><div class="card set-card">';
    // 配乐风格
    var styleOpts = [['plan', '跟随计划'], ['warmup', '热身激活 100'], ['strength', '力量训练 120'], ['hiit', 'HIIT 燃脂 148'], ['stretch', '拉伸放松 72'], ['local', '本地音乐']];
    html += '<div style="padding:12px 0;border-bottom:1px solid var(--line)"><div class="sr-title" style="font-size:14.5px;font-weight:700">配乐风格</div><div class="sr-desc" style="font-size:12px;color:var(--muted);margin:1px 0 8px">' + (s.style === 'local' ? ('本地音乐：' + esc(s.musicName || '未选择文件')) : '默认跟随每个计划自带的配乐；也可以固定一种，或用自己的本地音乐') + '</div>' +
      '<div class="chips">' + styleOpts.map(function (o) { return '<button class="chip' + (s.style === o[0] ? ' on' : '') + '" data-act="set-style" data-id="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div></div>';
    // 节拍模式
    html += '<div style="padding:12px 0;border-bottom:1px solid var(--line)"><div class="sr-title" style="font-size:14.5px;font-weight:700">节拍模式</div><div class="sr-desc" style="font-size:12px;color:var(--muted);margin:1px 0 8px">“音乐+节拍”会在音乐之上叠加清晰的每拍提示音</div><div class="chips">' +
      ['music', 'both', 'beat', 'off'].map(function (m) { return '<button class="chip' + (s.mode === m ? ' on' : '') + '" data-act="set-mode" data-id="' + m + '">' + MODE_NAMES[m] + '</button>'; }).join('') + '</div></div>';
    // BPM
    html += '<div class="slider-row"><div class="sl-top"><label>节拍速度</label><span id="bpm-val" class="num">' + s.bpm + ' BPM</span></div><input type="range" id="set-bpm" min="60" max="180" step="1" value="' + s.bpm + '"' + (s.style === 'plan' ? '' : '') + '><div class="dim" style="font-size:11.5px">训练时每个动作会自动切换到它自己的推荐 BPM（例如深蹲 100、HIIT 148）</div></div>';
    // 音量
    html += '<div class="slider-row"><div class="sl-top"><label>总音量</label><span id="vol-val" class="num">' + Math.round(s.volume * 100) + '%</span></div><input type="range" id="set-vol" min="0" max="1" step="0.05" value="' + s.volume + '"></div>';
    html += '<div class="slider-row"><div class="sl-top"><label>音乐音量</label><span id="mvol-val" class="num">' + Math.round(s.musicVol * 100) + '%</span></div><input type="range" id="set-mvol" min="0" max="1" step="0.05" value="' + s.musicVol + '"></div>';
    html += '<div class="slider-row" style="padding-bottom:10px"><div class="sl-top"><label>节拍音量</label><span id="bvol-val" class="num">' + Math.round(s.beatVol * 100) + '%</span></div><input type="range" id="set-bvol" min="0" max="1" step="0.05" value="' + s.beatVol + '"></div>';
    html += '<div class="set-row"><div class="sr-main"><div class="sr-title">跟拍自动计数</div><div class="sr-desc">做次数型动作时，每完成一个节拍自动记 1 次，做满目标次数自动进入休息</div></div><div class="switch' + (s.follow ? ' on' : '') + '" data-act="toggle" data-id="follow"></div></div>';
    html += '<div class="set-row"><div class="sr-main"><div class="sr-title">倒计时与提示音</div><div class="sr-desc">最后 3 秒“滴”声，开始/休息/结束有提示音</div></div><div class="switch' + (s.cues ? ' on' : '') + '" data-act="toggle" data-id="cues"></div></div>';
    html += '<div class="set-row"><div class="sr-main"><div class="sr-title">震动反馈</div><div class="sr-desc">开始、完成一组、结束时震动</div></div><div class="switch' + (s.vibrate ? ' on' : '') + '" data-act="toggle" data-id="vibrate"></div></div>';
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

    html += '<div class="set-block"><h3>版本与更新</h3><div class="card set-card">';
    html += '<div class="kv"><span>App 版本</span><b>v' + esc(state.appVersion) + '</b></div>';
    html += '<div class="kv"><span>动作库数据版本</span><b>v' + esc(state.dataVersion) + ' · ' + state.exercises.length + ' 个动作</b></div>';
    html += '<div class="kv"><span>开源动作（free-exercise-db）</span><b>' + state.exercises.filter(function (e) { return e.source === 'free-exercise-db'; }).length + ' 个</b></div>';
    html += '<div class="kv"><span>抖音教学链接（仅元信息）</span><b>' + state.exercises.filter(function (e) { return e.douyin; }).length + ' 个</b></div>';
    html += '<div class="set-row" style="padding-top:12px"><div class="sr-main"><div class="sr-title">检查更新</div><div class="sr-desc">动作库热更新：只下增量补丁，不重装 App；App 更新：从 GitHub Release 下载 APK 并校验安装</div></div><button class="btn primary sm" data-act="check-update"' + (state.checking ? ' disabled' : '') + '>' + (state.checking ? '检查中…' : '检查更新') + '</button></div>';
    html += '<div class="update-box" id="update-box">' + updateBoxHTML() + '</div>';
    html += '<div class="dim" style="font-size:11.5px;line-height:1.6;padding:8px 0 6px">更新源：raw.githubusercontent.com/zfdtyjx/fit-self-app/main/static/version.json<br>APK 下载：GitHub Release 直链<br>如果在安哥拉网络打不开 GitHub，可稍后重试或手动在浏览器打开仓库下载新版 APK。</div>';
    html += '</div></div>';

    html += '<div class="set-block"><h3>关于</h3><div class="card set-card"><div style="padding:12px 0;font-size:13px;line-height:1.7;color:var(--muted)">自健 FitSelf 是个人自用训练工具：动作数据来自开源 free-exercise-db，抖音仅保存标题和原视频链接、不下载视频，点击跳转抖音观看；训练记录和设置只保存在本机，不上传任何服务器。<br><br>配乐与节拍全部由手机实时合成，无版权素材，断网也能用。</div></div></div>';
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
  }

  /* ======================= 底部弹层：计划详情 / 动作详情 / 编辑器 ======================= */
  function openSheetHTML(html) { $('#sheet-body').innerHTML = '<div class="sheet-bar"></div><button class="sheet-close" data-act="close-sheet">✕</button>' + html; $('#sheet').classList.remove('hidden'); $('#sheet-body').scrollTop = 0; }
  function closeSheet() { $('#sheet').classList.add('hidden'); state.editing = null; state.sheet = null; }
  function renderPlanSheet(planId) {
    var p = planOf(planId); if (!p) { closeSheet(); return; }
    state.sheet = { type: 'plan', id: planId };
    var own = !p.builtin, html = '';
    html += '<div class="sheet-title">' + esc(p.name) + (own ? ' <span class="badge own">自建</span>' : '') + '</div>';
    html += '<div class="sheet-sub">' + esc(p.desc || '') + '</div>';
    html += '<div class="tag-row"><span class="chip accent">约 ' + planMinutes(p) + ' 分钟</span><span class="chip">' + (p.items || []).length + ' 个动作</span><span class="chip acid">配乐 ' + (STYLE_NAMES[p.style] || '力量训练') + ' ' + (p.bpm || 120) + ' BPM</span></div>';
    html += '<div class="section-label">动作清单</div><div class="plan-items">';
    (p.items || []).forEach(function (it, i) {
      var ex = exOf(it.ex); if (!ex) return;
      html += '<div class="pi-row"><span class="pi-idx">' + (i + 1) + '</span><span class="pi-name">' + esc(ex.name) + '</span><span class="pi-spec">' + it.sets + ' 组 × ' + it.target + (ex.mode === 'time' ? ' 秒' : ' 次') + ' · 休 ' + (it.rest != null ? it.rest : ex.rest) + 's</span></div>';
    });
    html += '</div>';
    html += '<div class="sheet-actions"><button class="btn primary lg" data-act="start-plan" data-id="' + esc(p.id) + '" style="flex-basis:100%">▶ 开始训练</button>';
    if (p.douyinUrl) html += '<button class="btn ghost" data-act="open-url" data-id="' + esc(p.douyinUrl) + '">抖音跟练视频</button>';
    if (own) html += '<button class="btn ghost" data-act="edit-plan" data-id="' + esc(p.id) + '">编辑计划</button><button class="btn danger" data-act="del-plan" data-id="' + esc(p.id) + '">删除</button>';
    html += '</div><div style="height:8px"></div>';
    openSheetHTML(html);
  }
  function renderExSheet(exId) {
    var ex = exOf(exId); if (!ex) { closeSheet(); return; }
    state.sheet = { type: 'ex', id: exId };
    var imgs = ex.images || [], fi = imgs.length ? (state.exFrame % imgs.length) : 0;
    var html = '<div class="sheet-title">' + esc(ex.name) + '</div><div class="sheet-sub">' + esc(ex.nameEn || '') + ' · 来源：' + (ex.source === 'builtin' ? '自建动作' : 'free-exercise-db 开源库') + '</div>';
    html += '<div class="sheet-hero" data-act="frame" data-id="' + exId + '">' + (imgs.length ? '<img src="' + esc(imgs[fi]) + '" alt="动作示意图" onerror="this.outerHTML=\'<span class=&quot;ph&quot;>' + (GROUP_CHARS[ex.groupName] || '练') + '</span>\'">' : '<span class="ph">' + (GROUP_CHARS[ex.groupName] || '练') + '</span>') + (imgs.length > 1 ? '<span class="frame-tag">' + (fi + 1) + '/' + imgs.length + ' · 点图切换</span>' : '') + '</div>';
    html += '<div class="tag-row"><span class="chip accent">' + esc(ex.groupName) + '</span><span class="chip">' + esc(ex.equipmentName) + '</span><span class="chip">' + esc(ex.levelName || '入门') + '</span><span class="chip acid">节奏 ' + ex.bpm + ' BPM</span><span class="chip">每 ' + (ex.beatsPerRep || 1) + ' 拍 1 次</span></div>';
    html += '<div class="section-label">目标肌群</div><div class="tag-row">' + (ex.muscles || []).map(function (m) { return '<span class="chip">' + esc(m) + '</span>'; }).join('') + '</div>';
    html += '<div class="section-label">节奏与组次建议</div><div class="card" style="padding:11px 12px;font-size:13.5px">按 <b class="accent">' + ex.bpm + ' BPM</b> 的节拍做，每 ' + (ex.beatsPerRep || 1) + ' 拍完成 1 次；建议 <b>' + ex.sets + ' 组 × ' + ex.target + (ex.mode === 'time' ? ' 秒' : ' 次') + '</b>，组间休息 <b>' + ex.rest + ' 秒</b>。</div>';
    html += '<div class="section-label">动作要点</div><ol class="steps">' + String(ex.steps || '').split('；').filter(Boolean).map(function (s, i) { return '<li><i>' + (i + 1) + '</i><span>' + esc(s.replace(/。$/, '')) + '</span></li>'; }).join('') + '</ol>';
    if (ex.tips) html += '<div class="section-label">常见错误 / 提醒</div><div class="tip-box">' + esc(ex.tips) + '</div>';
    if (ex.douyin) html += '<div class="section-label">抖音动作教学</div><div class="card" style="padding:11px 12px"><div style="font-size:13.5px;line-height:1.5">' + esc(ex.douyin.title) + '</div><button class="btn ghost sm" style="margin-top:8px" data-act="open-url" data-id="' + esc(ex.douyin.url) + '">在抖音打开原视频 ↗</button></div>';
    html += '<div class="sheet-actions"><button class="btn primary" data-act="single-start" data-id="' + esc(ex.id) + '">▶ 单练这个动作</button>';
    if (ex.douyin) html += '<button class="btn ghost" data-act="open-url" data-id="' + esc(ex.douyin.url) + '">抖音教学</button>';
    if (ex.sourceUrl) html += '<button class="btn ghost" data-act="open-url" data-id="' + esc(ex.sourceUrl) + '">开源原始条目</button>';
    html += '</div><div style="height:8px"></div>';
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

  /* ======================= 训练播放器 ======================= */
  var P = {
    active: false, plan: null, steps: [], idx: 0, phase: '', phaseStart: 0, phaseDur: 0,
    paused: false, pauseAt: 0, pausedTotal: 0, setsDone: 0, totalSets: 0, repsDone: 0, beatInSet: 0, repTotalDone: 0,
    repTotalTarget: 0, startedAt: 0, startedPerf: 0, elapsedMs: 0, style: 'strength', mode: 'both', bpmNow: 120,
    results: [], lastTickSec: null, rafId: 0, finished: false, confirmEnd: false, logSaved: false, early: false, beatDots: -1
  };
  function planBpm() { return Math.max(50, Math.min(180, +(P.plan && P.plan.bpm) || 120)); }
  function buildSteps(plan) {
    var steps = [];
    (plan.items || []).forEach(function (it, ii) {
      var ex = exOf(it.ex); if (!ex) return;
      var sets = Math.max(1, Math.min(20, +it.sets || 1));
      var target = Math.max(1, +it.target || (ex.mode === 'time' ? 30 : 10));
      var rest = it.rest != null ? Math.max(0, +it.rest) : (ex.rest || 0);
      for (var s = 1; s <= sets; s++) steps.push({ itemIdx: ii, set: s, sets: sets, ex: ex, target: target, rest: rest, mode: ex.mode, bpm: Math.max(60, Math.min(180, +(it.bpm || ex.bpm) || 110)), bpr: Math.max(1, +ex.beatsPerRep || 1) });
    });
    return steps;
  }
  function startSession(plan, singleEx) {
    var p;
    if (singleEx) {
      p = { id: 'single_' + singleEx.id, name: singleEx.name, desc: '单练', style: (singleEx.group === 'stretch' ? 'stretch' : (singleEx.group === 'cardio' ? 'hiit' : 'strength')), bpm: singleEx.bpm || 110, items: [{ ex: singleEx.id, sets: singleEx.sets, target: singleEx.target, rest: singleEx.rest }] };
    } else { p = clone(plan); }
    var steps = buildSteps(p);
    if (!steps.length) { toast('这套计划里没有可用动作'); return; }
    if (state.previewing) stopPreview();
    closeSheet();
    P.active = true; P.plan = p; P.steps = steps; P.idx = 0; P.setsDone = 0; P.repsDone = 0; P.repTotalDone = 0; P.repTotalTarget = steps.reduce(function (a, s) { return a + (s.mode === 'reps' ? s.target : 0); }, 0);
    P.results = []; P.paused = false; P.pausedTotal = 0; P.finished = false; P.confirmEnd = false; P.logSaved = false; P.early = false;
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
    cancelAnimationFrame(P.rafId); P.rafId = requestAnimationFrame(playerLoop);
  }
  function specText(step) { return step.target + (step.mode === 'time' ? ' 秒' : ' 次'); }
  function onBeat() {
    if (!P.active || P.paused || P.finished || P.confirmEnd || P.phase !== 'work') return;
    var step = P.steps[P.idx]; if (!step) return;
    if (step.mode === 'reps' && state.settings.follow) {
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
    P.repsDone = 0; P.beatInSet = 0; P.lastTickSec = null; P.bpmNow = step.bpm;
    Rhythm.configure({ bpm: P.bpmNow });
    if (!Rhythm.playing) Rhythm.start();
    if (state.settings.cues) Rhythm.cue('go');
    vibrate(40);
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
    if (state.settings.follow && P.repsDone >= step.target) completeSet(true);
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
    try { Bridge.setKeepScreenOn(false); } catch (e) {}
    if (state.settings.cues) Rhythm.cue('done');
    vibrateForce(120);
    if (P.setsDone > 0 && !P.logSaved) {
      var log = {
        id: 'log_' + Date.now(), planId: P.plan.id, planName: P.plan.name, start: new Date(P.startedAt).toISOString(), end: new Date().toISOString(),
        durationSec: Math.round(P.elapsedMs / 1000), setsDone: P.setsDone, totalSets: P.totalSets, reps: P.repTotalDone, results: P.results.slice()
      };
      state.logs.unshift(log); if (state.logs.length > 300) state.logs.length = 300; saveLogs();
      try { localStorage.setItem(LS.last, P.plan.id); } catch (e) {}
      P.logSaved = true;
    }
    renderPlayer();
  }
  function closePlayer() {
    if (P.active && !P.finished) { P.confirmEnd = true; renderPlayer(); return; }
    P.active = false; P.finished = false; P.confirmEnd = false; Rhythm.stop(); Rhythm.onBeat = null;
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
    return '<div class="p-rhythm' + (pausedCls ? ' paused' : '') + '"><span class="eq"><i></i><i></i><i></i></span><b class="num">' + P.bpmNow + ' BPM</b><span>· ' + (STYLE_NAMES[P.style] || '力量训练') + ' · ' + (MODE_NAMES[P.mode] || '音乐+节拍') + (state.settings.follow ? ' · 跟拍计数' : '') + '</span></div>';
  }
  function renderPlayer() {
    var el = $('#player');
    if (!P.active) { el.classList.add('hidden'); el.innerHTML = ''; return; }
    el.classList.remove('hidden');
    if (P.finished) { el.innerHTML = summaryHTML(); return; }
    var step = P.steps[P.idx], next = P.steps[P.idx + 1];
    var chName, chCls, exName = step.ex.name, img = (step.ex.images && step.ex.images[0]) ? '<img src="' + esc(step.ex.images[0]) + '" alt="" onerror="this.remove()">' : '';
    var setLine, bigHTML, unitText, primaryAct, primaryTxt, subs = '', nextText = '';
    if (P.phase === 'prepare') {
      chName = '准备开始'; chCls = 'prepare';
      setLine = '第 <b>' + step.set + ' / ' + step.sets + '</b> 组 · 目标 ' + specText(step) + ' · 组间休息 ' + step.rest + ' 秒';
      bigHTML = '<span id="p-big">' + Math.ceil(P.phaseDur / 1000) + '</span>'; unitText = '秒后开始';
      primaryAct = 'skip-rest'; primaryTxt = '立即开始';
      nextText = '<b>' + esc(step.ex.name) + '</b>';
    } else if (P.phase === 'work') {
      chName = '训练中'; chCls = 'work';
      if (step.mode === 'reps') {
        setLine = '第 <b>' + step.set + ' / ' + step.sets + '</b> 组 · 目标 <b>' + step.target + '</b> 次' + (state.settings.follow ? ' · 每 ' + step.bpr + ' 拍 1 次' : ' · 手动计数');
        bigHTML = '<span id="p-big">' + P.repsDone + '</span><small>/' + step.target + '</small>'; unitText = '次';
        primaryAct = 'done-set'; primaryTxt = '完成本组';
        subs = '<button class="btn soft" data-act="add-rep">＋1 次（手动计数）</button>';
      } else {
        setLine = '第 <b>' + step.set + ' / ' + step.sets + '</b> 组 · 保持 ' + step.target + ' 秒';
        bigHTML = '<span id="p-big">' + Math.ceil(Math.max(0, P.phaseDur - (performance.now() - P.phaseStart)) / 1000) + '</span>'; unitText = '秒';
        primaryAct = 'done-set'; primaryTxt = '提前完成本组';
        subs = '<button class="btn soft" data-act="add-time">＋15 秒</button><button class="btn soft" data-act="done-set">完成本组</button>';
      }
    } else { // rest
      chName = '组间休息'; chCls = 'rest';
      exName = step.ex.name;
      img = (step.ex.images && step.ex.images[0]) ? '<img src="' + esc(step.ex.images[0]) + '" alt="" onerror="this.remove()">' : '';
      setLine = '接下来：第 <b>' + step.set + ' / ' + step.sets + '</b> 组 · ' + specText(step);
      bigHTML = '<span id="p-big">' + Math.ceil(P.phaseDur / 1000) + '</span>'; unitText = '秒';
      primaryAct = 'skip-rest'; primaryTxt = '跳过休息，开始下一组';
      subs = '<button class="btn soft" data-act="add-time">＋15 秒</button>';
      nextText = '下一' + (next ? (next.itemIdx !== step.itemIdx ? '动作' : '组') + '：' + esc(next.ex.name) + ' · 第 ' + next.set + '/' + next.sets + ' 组' : '');
    }
    var pct = P.totalSets ? Math.round(P.setsDone / P.totalSets * 100) : 0;
    var html = '<div class="p-wrap" style="position:relative">';
    html += '<div class="p-top"><button class="p-close" data-act="close-player">✕</button><div class="p-title">' + esc(P.plan.name) + '</div><div class="p-elapsed num" id="p-elapsed">' + fmtClock(0) + '</div></div>';
    html += '<div class="p-progress"><i id="p-bar" style="width:' + pct + '%"></i></div>';
    html += '<div class="p-body"><div class="p-phase ' + chCls + '">' + chName + '</div>' +
      '<div class="p-ex">' + img + '<div class="p-exname">' + esc(exName) + '</div></div>' +
      '<div class="p-set">' + setLine + '</div>' +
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
    P.beatDots = -1;
    updateElapsedUI();
  }
  function summaryHTML() {
    var m = Math.round(P.elapsedMs / 60000);
    return '<div class="p-wrap"><div class="p-top"><button class="p-close" data-act="close-player">✕</button><div class="p-title">训练总结</div><div class="p-elapsed"></div></div>' +
      '<div class="p-summary"><div class="sum-check">' + ICON_CHECK + '</div><h2>' + (P.early ? '已结束并保存' : '训练完成') + '</h2><div class="sum-plan">' + esc(P.plan.name) + '</div>' +
      '<div class="sum-grid"><div class="stat-box"><b class="num">' + (P.elapsedMs >= 60000 ? m + '<small style="font-size:12px;color:var(--muted)">分</small>' : Math.round(P.elapsedMs / 1000) + '<small style="font-size:12px;color:var(--muted)">秒</small>') + '</b><span>用时</span></div>' +
      '<div class="stat-box"><b class="num">' + P.setsDone + '<small style="font-size:12px;color:var(--muted)">/' + P.totalSets + '</small></b><span>完成组数</span></div>' +
      '<div class="stat-box"><b class="num">' + P.repTotalDone + '</b><span>累计次数</span></div></div>' +
      (P.logSaved ? '<div class="muted" style="font-size:12.5px;margin-bottom:14px">已写入训练记录 · 连续打卡别断</div>' : '<div class="muted" style="font-size:12.5px;margin-bottom:14px">没有完成任何一组，本次不计入记录</div>') +
      '<div style="display:flex;gap:9px;width:100%"><button class="btn ghost" style="flex:1" data-act="restart-plan">再来一次</button><button class="btn primary" style="flex:1" data-act="close-player">完成</button></div></div></div>';
  }
  function setBigText(v) { var el = document.getElementById('p-big'); if (el) el.textContent = v; }
  function updateElapsedUI() {
    var el = document.getElementById('p-elapsed'); if (!el) return;
    var ms = P.paused ? (P.pauseAt - P.startedPerf - P.pausedTotal) : (performance.now() - P.startedPerf - P.pausedTotal);
    el.textContent = fmtClock(ms / 1000);
  }
  function playerLoop() {
    if (!P.active) return;
    P.rafId = requestAnimationFrame(playerLoop);
    if (P.finished) return;
    updateElapsedUI();
    var now = performance.now();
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
    }
  }
  /* 试听 */
  function startPreview() {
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
    if (state.tab === 'settings') render();
  }

  /* ======================= 事件委托 ======================= */
  function onClick(e) {
    var tb = e.target.closest('#tabbar button[data-tab]');
    if (tb) { if (state.previewing) stopPreview(); switchTab(tb.dataset.tab); return; }
    if (e.target && e.target.id === 'sheet') { closeSheet(); return; }
    var el = e.target.closest('[data-act]'); if (!el) return;
    var act = el.dataset.act, id = el.dataset.id;
    switch (act) {
      case 'go-tab': switchTab(id); break;
      case 'goto-settings': switchTab('settings'); break;
      case 'open-plan': if (e.target.closest('[data-act="start-plan"]')) break; renderPlanSheet(id); break;
      case 'start-plan': e.stopPropagation(); startSession(planOf(id)); break;
      case 'single-start': startSession(null, exOf(id)); break;
      case 'open-ex': state.exFrame = 0; renderExSheet(id); break;
      case 'frame': state.exFrame = (state.exFrame + 1) % ((exOf(id) && exOf(id).images && exOf(id).images.length) || 1); renderExSheet(id); break;
      case 'close-sheet': closeSheet(); break;
      case 'close-player': closePlayer(); break;
      case 'open-url': Bridge.openUrl(id); break;
      case 'lib-group': LIB.group = id; render(); break;
      case 'lib-equip': LIB.equip = id; render(); break;
      case 'toggle-log': state.logOpen = state.logOpen === id ? null : id; render(); break;
      case 'del-log': if (confirm('删除这条训练记录？')) { state.logs = state.logs.filter(function (l) { return l.id !== id; }); saveLogs(); render(); } break;
      // 设置
      case 'set-style':
        if (id === 'local' && !state.settings.musicName) { toast('先选择一首本地音乐文件'); $('#music-file').click(); break; }
        state.settings.style = id;
        if (id !== 'plan' && id !== 'local' && STYLES_BPM[id]) { state.settings.bpm = STYLES_BPM[id]; }
        saveSettings(); applySettingsToRhythm(); render(); break;
      case 'set-mode': state.settings.mode = id; saveSettings(); applySettingsToRhythm(); render(); break;
      case 'toggle': state.settings[id] = !state.settings[id]; saveSettings(); render(); break;
      case 'preview': if (state.previewing) stopPreview(); else startPreview(); break;
      case 'pick-music': $('#music-file').click(); break;
      case 'remove-music': idbDel('bgm'); state.settings.musicName = ''; state.settings.musicSize = 0; if (state.settings.style === 'local') state.settings.style = 'plan'; saveSettings(); initLocalAudio(); toast('已移除本地音乐'); render(); break;
      case 'check-update': checkUpdate(true); break;
      case 'install': startInstall(); break;
      // 编辑器
      case 'new-plan': state.editing = newPlanDraft(); state.pickerQ = ''; renderEditor(); break;
      case 'edit-plan': state.editing = clone(planOf(id)); state.pickerQ = ''; renderEditor(); break;
      case 'del-plan': if (confirm('删除这个自建计划？')) { state.plans = state.plans.filter(function (p) { return p.id !== id; }); savePlans(); closeSheet(); render(); } break;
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
        savePlans(); state.editing = null; closeSheet(); toast('计划已保存'); switchTab('plans'); break;
      }
      // 播放器
      case 'skip-rest': skipRestOrPrepare(); break;
      case 'add-time': addTime(); break;
      case 'done-set': completeSet(); break;
      case 'add-rep': addRep(); break;
      case 'skip-ex': skipExercise(); break;
      case 'pause': togglePause(); break;
      case 'cycle-style': cycleStyle(); break;
      case 'end': P.confirmEnd = true; renderPlayer(); break;
      case 'cancel-end': P.confirmEnd = false; renderPlayer(); break;
      case 'confirm-end': finishSession(true); break;
      case 'restart-plan': { var pl = P.plan; if (pl.id === 'single_' + (pl.id || '').replace('single_', '')) {} var real = planOf(pl.id); var single = null; if (!real) { real = null; var ex0 = exOf(pl.items[0].ex); single = ex0; } P.active = false; cancelAnimationFrame(P.rafId); if (real) startSession(real); else if (single) startSession(null, single); break; }
    }
  }
  var STYLES_BPM = { warmup: 100, strength: 120, hiit: 148, stretch: 72 };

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
      }).then(function () { toast('已设为本地音乐：' + f.name); if (state.tab === 'settings') render(); })
        .catch(function (err) { toast('保存失败：' + (err && err.message || err)); });
      t.value = '';
    }
    if (t && t.tagName === 'SELECT' && t.id === 'ed-style' && state.editing) { state.editing.style = t.value; if (STYLES_BPM[t.value]) { state.editing.bpm = STYLES_BPM[t.value]; var b = $('#ed-bpm'); if (b) b.value = state.editing.bpm; } }
  });

  /* 安卓返回键：由原生调用，返回 true 表示页面已处理 */
  window.__onBack = function () {
    if (!$('#sheet').classList.contains('hidden')) { closeSheet(); return true; }
    if (P.active) { if (P.finished) closePlayer(); else { P.confirmEnd = true; renderPlayer(); } return true; }
    if (state.previewing) { stopPreview(); return true; }
    if (state.tab !== 'home') { switchTab('home'); return true; }
    return false;
  };

  /* ======================= 启动 ======================= */
  function boot() {
    state.appVersion = (window.FitApp && Bridge.getVersionName && Bridge.getVersionName()) || '1.0.0';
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
      try { state.settings = Object.assign({}, DEFAULT_SETTINGS, JSON.parse(localStorage.getItem(LS.set) || '{}')); } catch (e) { state.settings = Object.assign({}, DEFAULT_SETTINGS); }
      initLocalAudio();
      render();
      setTimeout(function () { checkUpdate(false); }, 800);
    }).catch(function (e) {
      $('#page').innerHTML = '<div class="empty"><b>数据加载失败</b>' + esc(e && e.message || e) + '</div>';
    });
    // 切回前台时顺手检查一次（每 30 分钟最多一次）
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && Date.now() - state.lastCheck > 30 * 60 * 1000 && !P.active) checkUpdate(false);
      if (!document.hidden && P.active && P.paused && !P.finished) { /* 保持暂停，由用户继续 */ }
    });
  }
  boot();
})();