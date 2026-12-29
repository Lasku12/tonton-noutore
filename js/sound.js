/*
 * 音（Web Audio API）
 *
 * 本番の音は「録音された音源ファイル」を使う方針。
 *   app/sounds/ にファイルを置き、app/sounds/manifest.json に書くと、その音が鳴る。
 *   書かれていない音だけ、下の「仮の音（合成）」で代用する。＝仮の音は差し替え前提。
 *
 * 時刻はすべて AudioContext の時計（秒）で指定する。
 */
(function (global) {
  'use strict';

  const SOUND_DIR = new URL('../sounds/', document.currentScript.src);

  let ctx = null;
  let out = null;
  let noise = null;
  let manifest = { samples: {}, bgm: {} };
  const sampleCfg = {}; // 音ごとの音量と左右の位置
  const buffers = {};
  let bgmNode = null;
  let loading = null;

  function ensure() {
    if (ctx) return ctx;
    const AC = global.AudioContext || global.webkitAudioContext;
    ctx = new AC({ latencyHint: 'interactive' });
    const mine = ctx;
    ctx.onstatechange = function () {
      if (mine === ctx && mine.state !== 'running' && mine.state !== 'suspended') stale = true; // 'interrupted' など
    };
    out = ctx.createGain();
    out.gain.value = 0.9;
    // 音割れ防止だけが目的。強くかけると、ドンが鳴った瞬間にカッや音楽が引っこんでしまう。
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -6;
    comp.knee.value = 6;
    comp.ratio.value = 4;
    comp.attack.value = 0.002;
    comp.release.value = 0.08;
    out.connect(comp);
    comp.connect(ctx.destination);

    const len = ctx.sampleRate;
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }

  /* ---- 録音音源の読みこみ ---- */

  function loadOne(key, file) {
    return fetch(new URL(file, SOUND_DIR))
      .then(function (r) {
        if (!r.ok) throw new Error(file + ' ' + r.status);
        return r.arrayBuffer();
      })
      .then(function (ab) {
        return new Promise(function (res, rej) { ctx.decodeAudioData(ab, res, rej); });
      })
      .then(function (buf) {
        buf.firstSoundSec = firstSound(buf);
        buffers[key] = buf;
      })
      .catch(function (e) { console.warn('音源を読みこめませんでした:', key, e); });
  }

  /** 最初に音が鳴りはじめる位置（秒）。形式によって頭に付く無音を見つけるために使う。 */
  function firstSound(buf) {
    const d = buf.getChannelData(0);
    let peak = 0;
    for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; }
    const thr = peak * 0.05;
    for (let i = 0; i < d.length; i++) { if (Math.abs(d[i]) > thr) return i / buf.sampleRate; }
    return 0;
  }

  /** ページを開いたときに音源を先読みする。 */
  function preload() {
    if (loading) return loading;
    ensure();
    loading = fetch(new URL('manifest.json', SOUND_DIR))
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (m) {
        manifest = { samples: m.samples || {}, bgm: m.bgm || {} };
        const jobs = [];
        Object.keys(manifest.samples).forEach(function (k) {
          // "don.wav" と書いても、{ "file": "don.wav", "volume": 0.9, "pan": -0.3 } と書いてもよい
          const e = manifest.samples[k];
          const cfg = typeof e === 'string' ? { file: e } : e;
          sampleCfg[k] = cfg;
          jobs.push(loadOne(k, cfg.file));
        });
        Object.keys(manifest.bgm).forEach(function (k) {
          jobs.push(loadOne('bgm:' + k, manifest.bgm[k].file));
        });
        return Promise.all(jobs);
      })
      .catch(function () { /* 一覧が無ければ仮の音だけで動く */ });
    return loading;
  }

  /**
   * スマホで音を出せる状態にする。かならず指でさわった瞬間（タップの処理の中）で呼ぶ。
   * - iPhone は、消音スイッチが入っているとウェブの音が出ない。「再生用」と宣言すると、
   *   対応する iOS では消音スイッチに関係なく鳴る。
   * - 無音を一瞬鳴らすことで、古い iOS でも音の出口が開く。
   */
  function unlock() {
    // アプリを離れて戻ってきたあとは、音の出口を作り直す。
    // iPhone では、戻ったあと「動いている」と表示されるのに音だけ出ない、という状態になることがあるため。
    if (stale && ctx) rebuild();
    stale = false;
    ensure();
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
      else if (IS_IOS) keepAwake(); // 古い iOS 向け：消音スイッチが入っていても鳴るようにする
    } catch (e) {
      /* 対応していない端末 */
    }
    if (ctx.state !== 'running') ctx.resume();
    try {
      const s = ctx.createBufferSource();
      s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      s.connect(ctx.destination);
      s.start(0);
    } catch (e) {
      /* 鳴らせなくても続ける */
    }
  }

  /* ---- アプリを離れて戻ったときの手当て ---- */

  let stale = false; // true なら、次にさわったとき音の出口を作り直す
  const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let silentEl = null;

  /** 音の出口（AudioContext）を新しく作り直す。読みこみ済みの音源はそのまま使える。 */
  function rebuild() {
    const old = ctx;
    ctx = null;
    out = null;
    bgmNode = null;
    try {
      if (old) old.close();
    } catch (e) {
      /* すでに閉じている */
    }
    ensure();
  }

  /**
   * 無音をくり返し流しておく。古い iOS では、これが鳴っている間は
   * 消音スイッチが入っていてもウェブの音が出る。
   */
  function keepAwake() {
    if (!silentEl) {
      const rate = 8000;
      const n = rate / 2;
      const buf = new ArrayBuffer(44 + n);
      const v = new DataView(buf);
      const str = function (o, t) { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
      str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVEfmt ');
      v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
      str(36, 'data'); v.setUint32(40, n, true);
      for (let i = 0; i < n; i++) v.setUint8(44 + i, 128); // 8bit の無音
      silentEl = new Audio(URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })));
      silentEl.loop = true;
      silentEl.setAttribute('playsinline', '');
    }
    const p = silentEl.play();
    if (p && p.catch) p.catch(function () { /* 鳴らせなくても続ける */ });
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stale = true;
  });
  global.addEventListener('pagehide', function () { stale = true; });
  global.addEventListener('pageshow', function (e) { if (e.persisted) stale = true; });

  // どこをさわっても音が出る状態に戻す（電話や別アプリから戻ったあと、音が止まったままになるのを防ぐ）
  ['pointerdown', 'touchend', 'click', 'keydown'].forEach(function (ev) {
    document.addEventListener(ev, function () {
      if (!ctx || ctx.state !== 'running' || stale) unlock();
    }, true);
  });

  /** 最初のタップ（ユーザー操作）の中で呼ぶ。スマホは操作なしでは音が出せない。 */
  function init() {
    unlock();
    preload();
    return ctx;
  }

  /** 音源の読みこみが終わるのを待つ（最長 ms ミリ秒）。待たずに始めると仮の音で鳴ってしまう。 */
  function ready(ms) {
    return Promise.race([
      preload(),
      new Promise(function (res) { setTimeout(res, ms || 8000); }),
    ]);
  }

  /** 音が出る状態か（'running' なら出る）。 */
  function state() {
    return ctx ? ctx.state : 'none';
  }

  function now() {
    return ctx ? ctx.currentTime : 0;
  }

  /** 鳴らしてから耳に届くまでの遅れ（秒）。判定のずれ補正に使う。 */
  function latency() {
    if (!ctx) return 0;
    return ctx.outputLatency || ctx.baseLatency || 0;
  }

  function at(t) {
    return Math.max(t || 0, ctx.currentTime);
  }

  /** 録音音源があれば鳴らして true を返す。 */
  function sample(name, t, vol) {
    const buf = buffers[name];
    if (!buf) return false;
    const s = ctx.createBufferSource();
    s.buffer = buf;
    const cfg = sampleCfg[name] || {};
    const g = ctx.createGain();
    g.gain.value = (vol == null ? 1 : vol) * (cfg.volume == null ? 1 : cfg.volume);
    s.connect(g);
    if (cfg.pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = cfg.pan;
      g.connect(p);
      p.connect(out);
    } else {
      g.connect(out);
    }
    s.start(t);
    return true;
  }

  /* ---- 仮の音（合成）の部品 ---- */

  function osc(type, f0, f1, t, dur, vol) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  function burst(t, dur, vol, type, freq, q) {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q || 1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(out);
    s.start(t, Math.random() * 0.5, dur + 0.03);
  }

  /* ---- たいこ ---- */

  /** ドン（低いたいこ） */
  function don(t) {
    t = at(t);
    if (sample('don', t)) return;
    osc('sine', 175, 52, t, 0.32, 1.0);
    burst(t, 0.03, 0.45, 'lowpass', 900, 1);
  }

  /** カッ（ふちをたたく高い音） */
  function ka(t) {
    t = at(t);
    if (sample('ka', t)) return;
    burst(t, 0.07, 0.75, 'bandpass', 2400, 1.6);
    osc('triangle', 1150, 820, t, 0.05, 0.3);
  }

  /* ---- 合図・効果音 ---- */

  function tick(t, accent, vol) {
    t = at(t);
    if (sample(accent ? 'tickAccent' : 'tick', t, vol) || (accent && sample('tick', t, vol))) return;
    osc('square', accent ? 1500 : 1050, accent ? 1500 : 1050, t, 0.045, 0.16);
  }

  function pop(t) {
    t = at(t);
    if (sample('pop', t)) return;
    osc('sine', 620, 940, t, 0.09, 0.28);
  }

  function ok(t) {
    t = at(t);
    if (sample('ok', t)) return;
    osc('sine', 880, 880, t, 0.13, 0.22);
    osc('sine', 1318.5, 1318.5, t + 0.09, 0.22, 0.22);
  }

  function ng(t) {
    t = at(t);
    if (sample('ng', t)) return;
    osc('sawtooth', 165, 110, t, 0.24, 0.16);
  }

  function fanfare(t) {
    t = at(t);
    if (sample('fanfare', t)) return;
    [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) {
      osc('triangle', f, f, t + i * 0.11, 0.3, 0.26);
    });
  }

  /* ---- BGM ---- */

  /**
   * 録音BGMがあれば、1拍目が時刻 t0 に来るように流して true を返す。
   * manifest.json の bgm に、はやさごと（slow / normal / fast）または "any" で書く:
   *   { "file": "bgm.mp3", "bpm": 92, "offset": 0.0, "volume": 0.6 }
   *   offset = ファイルの頭から1拍目までの秒数
   * 曲のBPMとあそびのBPMが違うときは再生速度で合わせる（音の高さも少し変わる）。
   */
  function startBgm(speedKey, t0, bpm, scale) {
    stopBgm();
    const key = buffers['bgm:' + speedKey] ? speedKey : 'any';
    const buf = buffers['bgm:' + key];
    const def = manifest.bgm[key];
    if (!buf || !def) return false;
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = def.loop !== false; // "loop": false なら1回だけ流す（1回のあそびぶんの長さの曲）
    s.loopStart = def.offset || 0;
    s.loopEnd = def.loopEnd || buf.duration;
    s.playbackRate.value = def.bpm ? bpm / def.bpm : 1;
    const g = ctx.createGain();
    g.gain.value = (def.volume == null ? 0.6 : def.volume) * (scale == null ? 1 : scale);
    s.connect(g);
    g.connect(out);
    // 圧縮形式（m4a など）は、ブラウザによって頭に数十ミリ秒の無音が付くことがある。
    // 元の音源で測った「最初の音の位置」（firstSound）との差を、その無音として読みとばす。
    let lead = 0;
    if (def.firstSound != null) lead = Math.max(0, Math.min(0.2, buf.firstSoundSec - def.firstSound));
    s.start(t0, (def.offset || 0) + lead);
    bgmNode = { src: s, gain: g };
    return true;
  }

  function stopBgm() {
    if (!bgmNode) return;
    const n = bgmNode;
    bgmNode = null;
    try {
      n.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08);
      n.src.stop(ctx.currentTime + 0.5);
    } catch (e) {
      /* すでに止まっている */
    }
  }

  // 仮の伴奏：4小節でひと回り（C → Am → F → G）
  const CHORDS = [
    { bass: 130.81, tones: [261.63, 329.63, 392.0] },
    { bass: 110.0, tones: [220.0, 261.63, 329.63] },
    { bass: 87.31, tones: [174.61, 220.0, 261.63] },
    { bass: 98.0, tones: [196.0, 246.94, 293.66] },
  ];
  const ARP = [0, 1, 2, 1];

  /**
   * 仮の伴奏。録音BGMが無いときだけ使う。n拍目（0始まり）を時刻 t に予約する。
   * style: 'full' = ベース＋アルペジオ＋ハイハット ／ 'light' = お手本を聞き取りやすいひかえめ版
   */
  function backing(n, t, spb, style) {
    const inBar = ((n % 4) + 4) % 4;
    const chord = CHORDS[Math.floor(n / 4) % CHORDS.length];

    if (style === 'light') {
      burst(t, 0.035, inBar === 0 ? 0.14 : 0.08, 'highpass', 7000, 1);
      if (inBar === 0) osc('triangle', chord.bass, chord.bass, t, spb * 1.8, 0.22);
      return;
    }

    if (inBar === 0 || inBar === 2) {
      osc('triangle', chord.bass, chord.bass, t, spb * 0.95, 0.34);
    }
    burst(t, 0.035, 0.12, 'highpass', 7000, 1);
    burst(t + spb / 2, 0.03, 0.06, 'highpass', 7000, 1);

    const a = chord.tones[ARP[inBar]];
    const b = chord.tones[ARP[(inBar + 1) % 4]];
    osc('triangle', a * 2, a * 2, t, spb * 0.45, 0.11);
    osc('triangle', b * 2, b * 2, t + spb / 2, spb * 0.4, 0.07);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', preload);
  } else {
    preload();
  }

  global.Sound = {
    init: init,
    ready: ready,
    state: state,
    /** 次にさわったとき、音の出口を作り直させる（音が出なくなったときの手当て）。 */
    refresh: function () { stale = true; },
    now: now,
    latency: latency,
    don: don,
    ka: ka,
    tick: tick,
    pop: pop,
    ok: ok,
    ng: ng,
    fanfare: fanfare,
    startBgm: startBgm,
    stopBgm: stopBgm,
    backing: backing,
  };
})(window);
