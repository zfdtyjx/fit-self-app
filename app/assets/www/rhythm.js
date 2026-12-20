/* 自健 FitSelf · 节奏与运动音乐引擎（全部 WebAudio 实时合成，无版权素材、离线可用）
 * 风格：warmup 热身 / strength 力量 / hiit 燃脂 / stretch 拉伸 / run 跑步配乐 / local 本地音乐+节拍
 * 模式：music 纯音乐 / beat 纯节拍器 / both 音乐+节拍 / off 静音
 * v2.4.0：新增 run（跑步配乐，BPM 由户外步频实时驱动）；local 支持保调变速（setLocalRate）
 */
(function (global) {
  'use strict';
  var STYLES = {
    warmup: { name: '热身激活', bpm: 100 },
    strength: { name: '力量训练', bpm: 120 },
    hiit: { name: 'HIIT 燃脂', bpm: 148 },
    stretch: { name: '拉伸放松', bpm: 72 },
    run: { name: '跑步配乐', bpm: 165 },
    local: { name: '本地音乐', bpm: 120 }
  };
  var CHORDS = {
    warmup: [[45, 52, 57, 60], [41, 48, 53, 57], [48, 55, 60, 64], [43, 50, 55, 59]],
    strength: [[50, 57, 62, 65], [46, 53, 58, 62], [41, 48, 53, 57], [48, 55, 60, 64]],
    hiit: [[45, 52, 57, 60], [45, 52, 57, 60], [41, 48, 53, 57], [43, 50, 55, 59]],
    stretch: [[45, 52, 57, 64], [41, 48, 53, 60], [48, 55, 60, 64], [43, 50, 55, 62]],
    run: [[50, 57, 62, 66], [47, 54, 59, 62], [45, 52, 57, 61], [43, 50, 55, 59]]
  };
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  function RhythmEngine() {
    this.ctx = null;
    this.playing = false;
    this.style = 'strength';
    this.mode = 'both';
    this.bpm = 120;
    this.volume = 0.8;
    this.musicVol = 0.5;
    this.beatVol = 0.55;
    this.step = 0;
    this.nextStepTime = 0;
    this.timer = null;
    this.onBeat = null;
    this.lastBeatTime = 0;
    this.beatDur = 0.5;
    this.beatCount = 0;
    this.audioEl = null;
    this._srcNode = null;
    this.localRate = 1;      // 本地音乐播放倍速（1 = 原速；步频配乐时在 0.85–1.15 之间微调，保调变速）
    this.localBaseBpm = 0;   // 本地音乐“原速”对应的假设步频（0 = 不按步频对齐，用 1 倍速）
  }

  RhythmEngine.prototype.STYLES = STYLES;

  RhythmEngine.prototype.ensure = function () {
    var self = this;
    if (!self.ctx) {
      var AC = global.AudioContext || global.webkitAudioContext;
      self.ctx = new AC();
      self._buildGraph();
    }
    if (self.ctx.state === 'suspended') {
      return self.ctx.resume().then(function () { return self.ctx; });
    }
    return Promise.resolve(self.ctx);
  };

  RhythmEngine.prototype._buildGraph = function () {
    var c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.volume;
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -14; this.comp.ratio.value = 4; this.comp.attack.value = 0.005; this.comp.release.value = 0.18;
    this.master.connect(this.comp); this.comp.connect(c.destination);
    this.musicBus = c.createGain(); this.musicBus.gain.value = this.musicVol; this.musicBus.connect(this.master);
    this.beatBus = c.createGain(); this.beatBus.gain.value = this.beatVol; this.beatBus.connect(this.master);
    this.sfxBus = c.createGain(); this.sfxBus.gain.value = 0.85; this.sfxBus.connect(this.master);
    // 噪声缓冲（军鼓/踩镲/拍手共用）
    var len = Math.floor(c.sampleRate * 1.0);
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    var d = this.noiseBuf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // 音乐轻微延迟，让拨弦/铃声更立体
    this.delay = c.createDelay(1.0);
    this.delay.delayTime.value = 60 / 120 * 0.75;
    var fb = c.createGain(); fb.gain.value = 0.22;
    var wet = c.createGain(); wet.gain.value = 0.18;
    this.delay.connect(fb); fb.connect(this.delay);
    this.delay.connect(wet); wet.connect(this.musicBus);
    this.delayIn = this.delay;
  };

  RhythmEngine.prototype.setVolume = function (v) { this.volume = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03); };
  RhythmEngine.prototype.setMusicVol = function (v) { this.musicVol = v; if (this.musicBus) this.musicBus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03); };
  RhythmEngine.prototype.setBeatVol = function (v) { this.beatVol = v; if (this.beatBus) this.beatBus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03); };

  /* 本地音乐保调变速：rate 1 = 原速；步频配乐时按 目标步频 / 基准步频 微调（限制在 0.85–1.15，避免变调、变怪） */
  RhythmEngine.prototype.setLocalRate = function (rate) {
    var r = Math.max(0.85, Math.min(1.15, +rate || 1));
    this.localRate = r;
    var el = this.audioEl || (global.document && document.getElementById('bgm-audio'));
    if (el) {
      this.audioEl = el;
      try { el.preservesPitch = true; el.webkitPreservesPitch = true; el.mozPreservesPitch = true; } catch (e) {}
      try { el.playbackRate = r; } catch (e2) {}
    }
    return r;
  };

  RhythmEngine.prototype.bpmForStyle = function (style) { return (STYLES[style] || STYLES.strength).bpm; };

  /* ---------------- 合成音色 ---------------- */
  RhythmEngine.prototype._kick = function (t, gain) {
    var c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(155, t);
    o.frequency.exponentialRampToValueAtTime(44, t + 0.11);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g); g.connect(this.musicBus);
    o.start(t); o.stop(t + 0.32);
  };
  RhythmEngine.prototype._noise = function (t, dur) {
    var s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    s.start(t); s.stop(t + dur); return s;
  };
  RhythmEngine.prototype._snare = function (t, gain) {
    var c = this.ctx;
    var n = this._noise(t, 0.2), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.8;
    g.gain.setValueAtTime(gain * 0.85, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    n.connect(f); f.connect(g); g.connect(this.musicBus); g.connect(this.delayIn);
    var o = c.createOscillator(), og = c.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(110, t + 0.08);
    og.gain.setValueAtTime(gain * 0.55, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(og); og.connect(this.musicBus); o.start(t); o.stop(t + 0.1);
  };
  RhythmEngine.prototype._clap = function (t, gain) {
    var c = this.ctx;
    for (var i = 0; i < 3; i++) {
      var tt = t + i * 0.011, n = this._noise(tt, 0.13), f = c.createBiquadFilter(), g = c.createGain();
      f.type = 'bandpass'; f.frequency.value = 1350; f.Q.value = 1.1;
      var pk = gain * (0.55 + i * 0.16);
      g.gain.setValueAtTime(pk, tt); g.gain.exponentialRampToValueAtTime(0.001, tt + (i === 2 ? 0.16 : 0.035));
      n.connect(f); f.connect(g); g.connect(this.musicBus);
    }
  };
  RhythmEngine.prototype._hat = function (t, open, gain) {
    var c = this.ctx, dur = open ? 0.2 : 0.04;
    var n = this._noise(t, dur + 0.02), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'highpass'; f.frequency.value = 7600;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    n.connect(f); f.connect(g); g.connect(this.musicBus);
  };
  RhythmEngine.prototype._bass = function (t, midi, dur, gain, cutoff) {
    var c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sawtooth'; o.frequency.value = mtof(midi);
    o2.type = 'square'; o2.frequency.value = mtof(midi - 12);
    f.type = 'lowpass'; f.frequency.setValueAtTime(cutoff || 620, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(140, (cutoff || 620) * 0.35), t + dur);
    f.Q.value = 3.5;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(f); o2.connect(f); f.connect(g); g.connect(this.musicBus);
    o.start(t); o.stop(t + dur + 0.02); o2.start(t); o2.stop(t + dur + 0.02);
  };
  RhythmEngine.prototype._pluck = function (t, midi, dur, gain, delaySend) {
    var c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = 'triangle'; o.frequency.value = mtof(midi);
    o2.type = 'sawtooth'; o2.frequency.value = mtof(midi); o2.detune.value = 6;
    f.type = 'lowpass'; f.frequency.setValueAtTime(2600, t); f.frequency.exponentialRampToValueAtTime(500, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(f); o2.connect(f); f.connect(g); g.connect(this.musicBus);
    if (delaySend) g.connect(this.delayIn);
    o.start(t); o2.start(t); o.stop(t + dur + 0.02); o2.stop(t + dur + 0.02);
  };
  RhythmEngine.prototype._pad = function (t, notes, dur, gain) {
    var c = this.ctx;
    for (var i = 0; i < notes.length; i++) {
      var f0 = mtof(notes[i]);
      for (var k = 0; k < 2; k++) {
        var o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
        o.type = 'sawtooth'; o.frequency.value = f0; o.detune.value = k === 0 ? -7 : 7;
        f.type = 'lowpass'; f.frequency.value = 820; f.Q.value = 0.6;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(gain, t + Math.min(0.9, dur * 0.35));
        g.gain.setValueAtTime(gain, t + dur * 0.72);
        g.gain.linearRampToValueAtTime(0.0001, t + dur + 1.1);
        o.connect(f); f.connect(g); g.connect(this.musicBus);
        o.start(t); o.stop(t + dur + 1.2);
      }
    }
  };
  RhythmEngine.prototype._bell = function (t, midi, gain) {
    var c = this.ctx;
    [[1, 1], [2.005, 0.32], [3.01, 0.12]].forEach(function (p) {
      var o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.value = mtof(midi) * p[0];
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain * p[1], t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6 / Math.sqrt(p[0]));
      o.connect(g); g.connect(this.musicBus); g.connect(this.delayIn);
      o.start(t); o.stop(t + 1.8);
    }, this);
  };
  RhythmEngine.prototype._click = function (t, accent) {
    var c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = accent === 2 ? 'square' : 'sine';
    o.frequency.value = accent === 2 ? 2000 : (accent === 1 ? 1500 : 1180);
    var v = accent === 2 ? 0.55 : (accent === 1 ? 0.38 : 0.28);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    o.connect(g); g.connect(this.beatBus); o.start(t); o.stop(t + 0.05);
    var n = this._noise(t, 0.02), hf = c.createBiquadFilter(), ng = c.createGain();
    hf.type = 'highpass'; hf.frequency.value = 5000;
    ng.gain.setValueAtTime(accent === 2 ? 0.35 : 0.18, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
    n.connect(hf); hf.connect(ng); ng.connect(this.beatBus);
  };

  /* ---------------- 各风格编曲（16 分音符步进，每小节 16 步） ---------------- */
  RhythmEngine.prototype._scheduleMusic = function (style, bar, s, t, stepDur) {
    var chords = CHORDS[style]; if (!chords) return;
    var ch = chords[bar % chords.length], root = ch[0];
    var barDur = stepDur * 16;
    if (style === 'warmup') {
      if (s === 0) this._kick(t, 0.95); if (s === 4 || s === 8) this._kick(t, 0.78); if (s === 12) this._kick(t, 0.86);
      if (s === 2 || s === 6 || s === 10 || s === 14) this._hat(t, false, 0.4);
      if (s === 4 || s === 12) this._snare(t, 0.26);
      if (s === 0) { this._bass(t, root - 12, stepDur * 2.6, 0.5, 560); this._pad(t, [root, ch[1] + 12, ch[2] + 12], barDur, 0.045); }
      if (s === 6) this._bass(t, root - 12, stepDur * 1.6, 0.42, 520);
      if (s === 8) this._bass(t, root - 12, stepDur * 2.6, 0.5, 560);
      if (s === 14) this._bass(t, root - 5, stepDur * 1.6, 0.4, 520);
      if (s % 2 === 0) {
        var seq = [ch[1] + 12, ch[2] + 12, ch[3] + 12, ch[2] + 12];
        this._pluck(t, seq[(s / 2) % 4], stepDur * 1.8, 0.16, true);
      }
    } else if (style === 'strength') {
      if (s === 0 || s === 4 || s === 8 || s === 12) this._kick(t, 0.95);
      if (s === 10) this._kick(t, 0.45);
      if (s === 4 || s === 12) this._snare(t, 0.72);
      if (s % 2 === 0) this._hat(t, s === 14, s === 14 ? 0.42 : 0.34);
      if (s === 0) { this._bass(t, root - 12, stepDur * 2.2, 0.52, 640); this._pad(t, [root, ch[1] + 12, ch[2] + 12], barDur, 0.04); }
      if (s === 3) this._bass(t, root - 12, stepDur * 0.9, 0.4, 560);
      if (s === 6) this._bass(t, root, stepDur * 1.4, 0.44, 640);
      if (s === 8) this._bass(t, root - 12, stepDur * 2.2, 0.52, 640);
      if (s === 11) this._bass(t, root - 12, stepDur * 0.9, 0.4, 560);
      if (s === 14) this._bass(t, root - 5, stepDur * 1.6, 0.44, 600);
      if (s === 2 || s === 6 || s === 10 || s === 14) {
        var st = [ch[2] + 12, ch[3] + 12, ch[2] + 12, ch[1] + 12];
        this._pluck(t, st[(s / 4) | 0], stepDur * 1.6, 0.14, true);
      }
    } else if (style === 'hiit') {
      if (s === 0 || s === 4 || s === 8 || s === 12) this._kick(t, 1.0);
      if (s === 3 || s === 11) this._kick(t, 0.62);
      if (s === 14) this._kick(t, 0.5);
      if (s === 4 || s === 12) this._clap(t, 0.85);
      if (s === 2 || s === 6 || s === 10 || s === 14) this._hat(t, true, 0.5);
      else if (s % 2 === 1) this._hat(t, false, 0.3);
      if (s % 2 === 0) {
        var bp = [root - 12, root - 12, root, root - 12, root - 12, root, root - 5, root];
        this._bass(t, bp[(s / 2) % 8], stepDur * 1.15, 0.5, 900);
      }
      if (s === 0 || s === 2 || s === 3 || s === 6 || s === 8 || s === 10 || s === 11 || s === 14) {
        var lp = [root + 12, ch[2] + 12, ch[1] + 12, root + 24, ch[2] + 12, root + 12, ch[3] + 12, ch[1] + 12];
        var idx = [0, 2, 3, 6, 8, 10, 11, 14].indexOf(s);
        this._pluck(t, lp[idx], stepDur * 0.9, 0.13, true);
      }
    } else if (style === 'run') {
      // 跑步配乐：四拍底鼓 + 反拍拍手 + 推进贝斯 + 拨弦旋律，BPM 跟着步频走，每拍 = 一步
      if (s % 4 === 0) this._kick(t, 1.0);
      if (s === 14) this._kick(t, 0.42);
      if (s === 4 || s === 12) this._clap(t, 0.6);
      if (s % 2 === 0) this._hat(t, s === 6 || s === 14, s === 6 || s === 14 ? 0.4 : 0.3);
      else if (s % 4 === 3) this._hat(t, false, 0.2);
      if (s === 0) this._pad(t, [root, ch[1] + 12, ch[2] + 12], barDur, 0.042);
      if (s % 2 === 0) {
        var rp = [root - 12, root - 12, root, root - 12, root - 12, root, root - 5, root];
        this._bass(t, rp[(s / 2) % 8], stepDur * 1.2, 0.48, 820);
      }
      if (s === 0 || s === 3 || s === 6 || s === 8 || s === 11 || s === 14) {
        var rl = [ch[1] + 12, ch[2] + 12, ch[3] + 12, ch[2] + 12, ch[1] + 12, ch[3] + 12];
        var ri = [0, 3, 6, 8, 11, 14].indexOf(s);
        this._pluck(t, rl[ri], stepDur * 1.3, 0.13, true);
      }
    } else if (style === 'stretch') {
      if (s === 0) {
        this._pad(t, [root, ch[1], ch[2] + 12, ch[3] + 12], barDur, 0.085);
        this._bass(t, root - 12, barDur * 0.9, 0.16, 240);
      }
      if (s === 0) this._bell(t, ch[2] + 12, 0.11);
      if (s === 6) this._bell(t, ch[1] + 24, 0.085);
      if (s === 10) this._bell(t, ch[3] + 12, 0.08);
      if (s === 14) this._bell(t, ch[2] + 24, 0.07);
    }
  };

  RhythmEngine.prototype._scheduleStep = function (step, t) {
    var s = step % 16, bar = Math.floor(step / 16);
    var stepDur = 60 / this.bpm / 4;
    var mode = this.mode, style = this.style;
    var musicOn = (mode === 'music' || mode === 'both');
    var clickOn = (mode === 'beat' || mode === 'both');
    if (musicOn && style !== 'local') {
      try { this._scheduleMusic(style, bar, s, t, stepDur); } catch (e) { /* 忽略单次合成异常，保证节拍不停 */ }
    }
    if (s % 4 === 0) {
      var bidx = Math.floor(s / 4), accent = bidx === 0 ? 2 : (bidx === 2 ? 1 : 0);
      if (clickOn) this._click(t, accent);
      this._notifyBeat(bar * 4 + bidx, accent, t);
    }
  };

  RhythmEngine.prototype._notifyBeat = function (idx, accent, t) {
    this.lastBeatTime = t;
    this.beatDur = 60 / this.bpm;
    this.beatCount++;
    if (this.onBeat) {
      var self = this;
      var delay = Math.max(0, (t - this.ctx.currentTime) * 1000);
      setTimeout(function () { if (self.playing && self.onBeat) { try { self.onBeat(idx, accent); } catch (e) {} } }, delay);
    }
  };

  RhythmEngine.prototype._tick = function () {
    if (!this.playing) return;
    var now = this.ctx.currentTime;
    if (this.nextStepTime < now - 0.3) this.nextStepTime = now + 0.05; // 被系统挂起后恢复，防止补播
    var guard = 0;
    while (this.nextStepTime < now + 0.12 && guard++ < 64) {
      this._scheduleStep(this.step, this.nextStepTime);
      this.nextStepTime += 60 / this.bpm / 4;
      this.step++;
    }
  };

  RhythmEngine.prototype._musicWanted = function () { return (this.mode === 'music' || this.mode === 'both'); };

  RhythmEngine.prototype._syncLocalAudio = function (play) {
    var self = this;
    if (!self.audioEl) self.audioEl = global.document && document.getElementById('bgm-audio');
    if (!self.audioEl) return;
    if (!self._srcNode) { try { self._srcNode = self.ctx.createMediaElementSource(self.audioEl); self._srcNode.connect(self.musicBus); } catch (e) { return; } }
    if (self.style === 'local' && self._musicWanted() && play) {
      try { self.audioEl.currentTime = 0; } catch (e) {}
      try { self.audioEl.playbackRate = self.localRate || 1; } catch (e2) {}
      var p = self.audioEl.play(); if (p && p.catch) p.catch(function () {});
    } else {
      try { self.audioEl.pause(); } catch (e) {}
    }
  };

  RhythmEngine.prototype.start = function () {
    var self = this;
    return self.ensure().then(function () {
      if (self.playing) return;
      self.playing = true;
      self.step = 0;
      self.nextStepTime = self.ctx.currentTime + 0.08;
      self.lastBeatTime = self.ctx.currentTime;
      self.beatDur = 60 / self.bpm;
      self._syncLocalAudio(true);
      self._timer = setInterval(function () { self._tick(); }, 25);
    });
  };

  RhythmEngine.prototype.stop = function () {
    this.playing = false;
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
    this._syncLocalAudio(false);
    this.localRate = 1;
    if (this.audioEl) { try { this.audioEl.playbackRate = 1; } catch (e) {} }
    this.step = 0; this.beatCount = 0; this.lastBeatTime = 0;
  };

  RhythmEngine.prototype.pause = function () {
    this.playing = false;
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
    if (this.audioEl && this.style === 'local') { try { this.audioEl.pause(); } catch (e) {} }
    if (this.ctx && this.ctx.state === 'running') { try { this.ctx.suspend(); } catch (e) {} }
  };

  RhythmEngine.prototype.resume = function () {
    var self = this;
    return self.ensure().then(function () {
      if (self.playing) return;
      self.playing = true;
      self.nextStepTime = self.ctx.currentTime + 0.08;
      self.lastBeatTime = self.ctx.currentTime;
      if (self.style === 'local' && self._musicWanted()) { var p = self.audioEl && self.audioEl.play(); if (p && p.catch) p.catch(function () {}); }
      self._timer = setInterval(function () { self._tick(); }, 25);
    });
  };

  /* 播放中热切换风格/模式/速度：立即生效 */
  RhythmEngine.prototype.configure = function (cfg) {
    var needRestart = false;
    if (cfg.style !== undefined && cfg.style !== this.style) { this.style = cfg.style; needRestart = true; }
    if (cfg.mode !== undefined && cfg.mode !== this.mode) { this.mode = cfg.mode; needRestart = true; }
    if (cfg.bpm !== undefined && cfg.bpm !== this.bpm) {
      this.bpm = Math.max(40, Math.min(200, cfg.bpm));
      if (this.ctx) this.delay.delayTime.setTargetAtTime(60 / this.bpm * 0.75, this.ctx.currentTime, 0.05);
      if (this.playing) { this.nextStepTime = this.ctx.currentTime + 0.05; this.step = 0; }
    }
    if (cfg.volume !== undefined) this.setVolume(cfg.volume);
    if (cfg.musicVol !== undefined) this.setMusicVol(cfg.musicVol);
    if (cfg.beatVol !== undefined) this.setBeatVol(cfg.beatVol);
    if (needRestart && this.playing) {
      this.step = 0; this.nextStepTime = this.ctx.currentTime + 0.05;
      this._syncLocalAudio(true);
    }
  };

  /* 提示音（与音乐/节拍无关） */
  RhythmEngine.prototype.cue = function (type) {
    var self = this;
    if (!self.ctx) return;
    self.ensure().then(function () {
      var t = self.ctx.currentTime + 0.01;
      function tone(freq, start, dur, gain, wave) {
        var o = self.ctx.createOscillator(), g = self.ctx.createGain();
        o.type = wave || 'sine'; o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, t + start); g.gain.linearRampToValueAtTime(gain, t + start + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + start + dur);
        o.connect(g); g.connect(self.sfxBus); o.start(t + start); o.stop(t + start + dur + 0.02);
      }
      if (type === 'tick') tone(880, 0, 0.09, 0.5, 'sine');
      else if (type === 'go') { tone(988, 0, 0.14, 0.55); tone(1319, 0.1, 0.22, 0.55); }
      else if (type === 'rest') { tone(784, 0, 0.14, 0.45); tone(587, 0.13, 0.24, 0.45); }
      else if (type === 'next') { tone(659, 0, 0.1, 0.45); tone(880, 0.09, 0.12, 0.45); tone(1175, 0.18, 0.22, 0.5); }
      else if (type === 'done') { tone(784, 0, 0.16, 0.55); tone(988, 0.14, 0.16, 0.55); tone(1175, 0.28, 0.18, 0.55); tone(1568, 0.42, 0.4, 0.6); }
      else if (type === 'half') { tone(523, 0, 0.12, 0.4, 'triangle'); }
    });
  };

  /* 当前拍点进度 0..1，UI 用来做与声音同步的脉冲 */
  RhythmEngine.prototype.beatPhase = function () {
    if (!this.ctx || !this.playing || !this.lastBeatTime) return 0;
    var p = (this.ctx.currentTime - this.lastBeatTime) / this.beatDur;
    if (p < 0) return 0;
    return p % 1;
  };
  RhythmEngine.prototype.now = function () { return this.ctx ? this.ctx.currentTime : 0; };

  global.Rhythm = new RhythmEngine();
})(window);