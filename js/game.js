/*
 * 共通ゲームエンジン
 * 各あそび（games/*.html）は Game.run({...}) に定義を渡すだけで、
 * 説明画面 → カウント → プレイ → 結果・感想 の流れと、拍の時計・伴奏・入力が使える。
 *
 * 定義（def）に書くもの:
 *   id, emoji, title, lead, rules[]      … 説明画面の内容
 *   beats                                … 全体の長さ（拍数。既定 64）
 *   backing                              … 'full'（既定）か 'light'（音楽をひかえめにする）
 *   guide                                … 拍の合図の音量（既定 0.3、0 で鳴らさない）
 *   build(stage, api)                    … プレイ画面の中身を作る
 *   schedule(n, t, api)                  … n拍目の音を時刻 t に予約したいときに使う（任意）
 *   frame(b, api)                        … 毎フレーム呼ばれる。b は現在の拍位置（小数）
 *   result(api)                          … { rate: 0〜1, rows: [[見出し, 値], ...] } を返す
 */
(function (global) {
  'use strict';

  const S = global.Sound;

  const SPEEDS = [
    { key: 'slow', label: 'ゆっくり', bpm: 72 },
    { key: 'normal', label: 'ふつう', bpm: 92 },
    { key: 'fast', label: 'はやい', bpm: 112 },
  ];

  // 判定の幅（秒）。やさしめに取ってある。
  const WINDOW = { perfect: 0.09, good: 0.18 };
  const GRADE_TEXT = { perfect: 'ぴったり！', good: 'いいね' };
  const COUNT_IN = 4;

  const store = {
    get: function (k, d) {
      try {
        const v = localStorage.getItem('tonton.' + k);
        return v == null ? d : JSON.parse(v);
      } catch (e) {
        return d;
      }
    },
    set: function (k, v) {
      try {
        localStorage.setItem('tonton.' + k, JSON.stringify(v));
      } catch (e) {
        /* 保存できなくても遊べる */
      }
    },
  };

  function clamp01(v) {
    return Math.max(0, Math.min(1, v || 0));
  }

  /* ---------- 結果と感想（リズムのあそびも、それ以外も共通） ---------- */

  /* ---------- 最高記録 ----------
   * はやさ・むずかしさごとに、いちばん良かった記録をその端末におぼえておく。
   * 各あそびの result() が record: { score: 数, text: '表示', low: true（小さいほど良い場合） } を返す。
   */
  const KEY_LABEL = { slow: 'ゆっくり', normal: 'ふつう', fast: 'はやい', easy: 'やさしい', hard: 'むずかしい' };

  /** 最高記録の入れ物を読む。こわれた形（以前の不具合で文字列になったもの）は、空として扱って直す。 */
  function bestAll() {
    const v = store.get('best', {});
    if (v && typeof v === 'object' && !Array.isArray(v)) return v;
    if (typeof v === 'string' && v && !store.get('favorite', '')) store.set('favorite', v); // お気に入りだった値は移す
    store.set('best', {});
    return {};
  }

  function getBest(id, key) {
    return (bestAll()[id] || {})[key] || null;
  }

  /** 記録を保存して、{ best, isNew, first } を返す。 */
  function saveRecord(id, key, rec) {
    const all = bestAll();
    const mine = all[id] || {};
    const prev = mine[key];
    const better = !prev || (rec.low ? rec.score < prev.score : rec.score > prev.score);
    if (better) {
      mine[key] = { score: rec.score, text: rec.text, at: Date.now() };
      all[id] = mine;
      store.set('best', all);
    }
    return { best: mine[key], isNew: better && !!prev, first: !prev };
  }

  function showBest(app, id, key) {
    const el = app.querySelector('#best');
    if (!el) return;
    const b = getBest(id, key);
    // 記録の部分は、数字の途中で折れないように1かたまりにする
    el.innerHTML = b ? '🏆 いままでの最高（' + KEY_LABEL[key] + '）：<b>' + b.text + '</b>' : '';
  }

  function showResult(app, def, res, levelKey, onAgain) {
    const rec = res.record ? saveRecord(def.id, levelKey, res.record) : null;
    const rate = clamp01(res.rate);
    const stars = rate >= 0.85 ? 3 : rate >= 0.55 ? 2 : 1;
    const msg = ['よくがんばりました！', 'いい調子！', 'すばらしい！'][stars - 1];
    S.fanfare(S.now() + 0.05);

    const plays = store.get('plays', {});
    const prev = plays[def.id] || { count: 0 };
    plays[def.id] = { count: prev.count + 1, rate: rate, stars: stars, speed: levelKey, at: Date.now() };
    store.set('plays', plays);

    const fbAll = store.get('fb', {});
    const fb = fbAll[def.id] || {};

    const group = function (name, items) {
      return '<div class="seg wide" data-q="' + name + '">' +
        items.map(function (it) {
          const on = fb[name] === it[0];
          return '<button type="button" data-v="' + it[0] + '" class="' + (on ? 'on' : '') +
            '" aria-pressed="' + on + '">' + it[1] + '</button>';
        }).join('') + '</div>';
    };

    app.innerHTML =
      '<header class="bar">' +
      '<a class="back" href="../index.html">‹ もどる</a>' +
      '<h1>' + def.emoji + ' ' + def.title + '</h1>' +
      '</header>' +
      '<main class="screen result">' +
      '<div class="stars" aria-label="星' + stars + 'つ">' +
      '<span class="on">★</span>' +
      '<span class="' + (stars >= 2 ? 'on' : '') + '">★</span>' +
      '<span class="' + (stars >= 3 ? 'on' : '') + '">★</span>' +
      '</div>' +
      '<p class="result-msg">' + msg + '</p>' +
      '<dl class="rows">' +
      res.rows.map(function (r) { return '<div><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></div>'; }).join('') +
      '</dl>' +
      (rec
        ? '<div class="record' + (rec.isNew ? ' new' : '') + '">' +
          (rec.isNew ? '<b class="record-new">🎉 新記録！</b>' : '') +
          '<span>🏆 最高記録（' + KEY_LABEL[levelKey] + '）</span>' +
          '<strong>' + rec.best.text + '</strong>' +
          (rec.first ? '<small>はじめての記録です</small>' : '') +
          '</div>'
        : '') +
      '<div class="actions">' +
      '<button type="button" class="primary" id="again">もういちど</button>' +
      '<a class="secondary" href="../index.html">ほかのあそびへ</a>' +
      '</div>' +
      '<section class="fb">' +
      '<h2>このあそび、どうでしたか？</h2>' +
      group('fun', [['like', '😊 すき'], ['ok', '😐 ふつう'], ['no', '😣 にがて']]) +
      '<h2>むずかしさは？</h2>' +
      group('level', [['easy', 'かんたん'], ['fit', 'ちょうどいい'], ['hard', 'むずかしい']]) +
      '<p class="fb-saved" id="saved" hidden>✓ おぼえました。ありがとう！</p>' +
      '</section>' +
      '</main>';

    app.querySelectorAll('.fb .seg').forEach(function (seg) {
      seg.querySelectorAll('button').forEach(function (b) {
        b.addEventListener('click', function () {
          const all = store.get('fb', {});
          const cur = all[def.id] || {};
          cur[seg.dataset.q] = b.dataset.v;
          cur.speed = levelKey;
          cur.stars = stars;
          cur.at = Date.now();
          all[def.id] = cur;
          store.set('fb', all);
          seg.querySelectorAll('button').forEach(function (x) {
            const on = x === b;
            x.classList.toggle('on', on);
            x.setAttribute('aria-pressed', on);
          });
          app.querySelector('#saved').hidden = false;
        });
      });
    });
    app.querySelector('#again').addEventListener('click', onAgain);
  }

  /*
   * リズムを使わないあそび用（記憶・計算など）。
   * Game.simple({ id, emoji, title, lead, rules[], build(stage, api), result(api) })
   *   api.level   … 'easy' / 'normal' / 'hard'
   *   api.finish()… あそびが終わったら呼ぶ（結果画面へ）
   *   api.elapsed()… 始めてからの秒数
   *   api.say(), api.sound, api.state は run と同じ
   */
  const LEVELS = [
    { key: 'easy', label: 'やさしい' },
    { key: 'normal', label: 'ふつう' },
    { key: 'hard', label: 'むずかしい' },
  ];

  function simple(def) {
    const app = document.getElementById('app');
    // むずかしさは、あそびごとにおぼえる（1つで「むずかしい」を選んでも、はじめてのあそびは「やさしい」から）
    let levelKey = store.get('level.' + def.id, 'easy');
    document.title = def.title + '｜トントン脳トレ';

    function intro() {
      app.innerHTML =
        '<header class="bar">' +
        '<a class="back" href="../index.html">‹ もどる</a>' +
        '<h1>' + def.emoji + ' ' + def.title + '</h1>' +
        '</header>' +
        '<main class="screen intro">' +
        '<p class="lead">' + def.lead + '</p>' +
        '<ol class="rules">' + def.rules.map(function (r) { return '<li>' + r + '</li>'; }).join('') + '</ol>' +
        '<div class="speed"><div class="speed-title">むずかしさ</div>' +
        '<div class="seg" role="group" aria-label="むずかしさ">' +
        LEVELS.map(function (l) {
          const on = l.key === levelKey;
          return '<button type="button" data-k="' + l.key + '" class="' + (on ? 'on' : '') +
            '" aria-pressed="' + on + '">' + l.label + '</button>';
        }).join('') +
        '</div></div>' +
        '<p class="bestline" id="best"></p>' +
        '<button type="button" class="primary" id="go">▶ はじめる</button>' +
        '<p class="hint">音が出ないときは、<b>音量</b>を上げて、iPhone は本体の横の<b>消音スイッチ</b>をもどしてね。</p>' +
        '</main>';
      showBest(app, def.id, levelKey);
      app.querySelectorAll('.seg button').forEach(function (b) {
        b.addEventListener('click', function () {
          levelKey = b.dataset.k;
          store.set('level', levelKey);
          store.set('level.' + def.id, levelKey);
          showBest(app, def.id, levelKey);
          app.querySelectorAll('.seg button').forEach(function (x) {
            const on = x === b;
            x.classList.toggle('on', on);
            x.setAttribute('aria-pressed', on);
          });
        });
      });
      app.querySelector('#go').addEventListener('click', function () {
        const b = this;
        S.init();
        b.disabled = true;
        b.textContent = '音のじゅんび中…';
        S.ready().then(play, play);
      });
    }

    function play() {
      app.innerHTML =
        '<header class="bar slim">' +
        '<button type="button" class="back" id="quit">✕ やめる</button>' +
        '<div class="progress" aria-hidden="true"><i id="prog"></i></div>' +
        '</header>' +
        '<main class="screen play">' +
        '<div class="stage" id="stage"></div>' +
        '<div class="say" id="say" aria-live="polite"></div>' +
        '</main>';
      const sayEl = app.querySelector('#say');
      const progEl = app.querySelector('#prog');
      const started = Date.now();
      let over = false;
      const api = {
        level: levelKey,
        sound: S,
        stage: app.querySelector('#stage'),
        state: {},
        elapsed: function () { return (Date.now() - started) / 1000; },
        progress: function (v) { progEl.style.width = clamp01(v) * 100 + '%'; },
        say: function (text, kind) {
          sayEl.textContent = text;
          sayEl.className = 'say ' + (kind || 'info');
          void sayEl.offsetWidth;
          sayEl.classList.add('show');
        },
        finish: function () {
          if (over) return;
          over = true;
          showResult(app, def, def.result(api), levelKey, intro);
        },
      };
      app.querySelector('#quit').addEventListener('click', function () { over = true; intro(); });
      def.build(api.stage, api);
    }

    intro();
  }

  function run(def) {
    const app = document.getElementById('app');
    let speedKey = store.get('speed', 'slow');
    let session = null;

    document.title = def.title + '｜トントン脳トレ';

    function teardown() {
      if (!session) return;
      session.stopped = true;
      clearInterval(session.timer);
      cancelAnimationFrame(session.raf);
      S.stopBgm();
      document.removeEventListener('keydown', session.onKey);
      session = null;
    }

    // 開発用：URL に ?nopause=1 を付けると、画面が隠れても止めない（自動テスト・撮影用）
    const noPause = new URLSearchParams(location.search).has('nopause');
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && session && !noPause) {
        intro('画面が切りかわったので、いったん止めました。');
      }
    });

    /* ---------- 説明画面 ---------- */

    function intro(notice) {
      teardown();
      app.innerHTML =
        '<header class="bar">' +
        '<a class="back" href="../index.html">‹ もどる</a>' +
        '<h1>' + def.emoji + ' ' + def.title + '</h1>' +
        '</header>' +
        '<main class="screen intro">' +
        (notice ? '<p class="notice">' + notice + '</p>' : '') +
        '<p class="lead">' + def.lead + '</p>' +
        '<ol class="rules">' +
        def.rules.map(function (r) { return '<li>' + r + '</li>'; }).join('') +
        '</ol>' +
        '<div class="speed">' +
        '<div class="speed-title">はやさ</div>' +
        '<div class="seg" role="group" aria-label="はやさ">' +
        SPEEDS.map(function (s) {
          const on = s.key === speedKey;
          return '<button type="button" data-k="' + s.key + '" class="' + (on ? 'on' : '') +
            '" aria-pressed="' + on + '">' + s.label + '</button>';
        }).join('') +
        '</div></div>' +
        '<p class="bestline" id="best"></p>' +
        '<button type="button" class="primary" id="go">▶ はじめる</button>' +
        '<button type="button" class="secondary" id="test">🔊 音が出るか ためす</button>' +
        '<p class="hint" id="soundhint">音が出ないときは、<b>音量</b>を上げて、iPhone は本体の横の<b>消音スイッチ</b>をもどしてね。<br>' +
        'パソコンでは <kbd>F</kbd> と <kbd>J</kbd> のキーでもたたけます。</p>' +
        '</main>';

      showBest(app, def.id, speedKey);
      app.querySelectorAll('.seg button').forEach(function (b) {
        b.addEventListener('click', function () {
          speedKey = b.dataset.k;
          store.set('speed', speedKey);
          showBest(app, def.id, speedKey);
          app.querySelectorAll('.seg button').forEach(function (x) {
            const on = x === b;
            x.classList.toggle('on', on);
            x.setAttribute('aria-pressed', on);
          });
        });
      });
      // 音源の読みこみを待ってから始める（待たないと、最初の1回だけ仮の音で鳴ってしまう）
      app.querySelector('#go').addEventListener('click', function () {
        const b = this;
        S.init(); // さわった瞬間に音の出口を開く
        b.disabled = true;
        b.textContent = '音のじゅんび中…';
        S.ready().then(play, play);
      });
      app.querySelector('#test').addEventListener('click', function () {
        const b = this;
        S.init();
        b.textContent = '🔊 じゅんび中…';
        S.ready(5000).then(function () {
          S.don();
          setTimeout(function () { S.ka(); }, 350);
          b.textContent = '🔊 ドン・カッと聞こえた？';
        });
      });
    }

    /* ---------- プレイ ---------- */

    function play() {
      teardown();
      S.init();

      const sp = SPEEDS.filter(function (s) { return s.key === speedKey; })[0] || SPEEDS[0];
      const spb = 60 / sp.bpm;
      // 開発用：URL に ?beats=16 を付けると短く試せる（8の倍数で）
      const debugBeats = Number(new URLSearchParams(location.search).get('beats'));
      const total = debugBeats > 0 ? debugBeats : def.beats || 64;

      app.innerHTML =
        '<header class="bar slim">' +
        '<button type="button" class="back" id="quit">✕ やめる</button>' +
        '<div class="progress" aria-hidden="true"><i id="prog"></i></div>' +
        '</header>' +
        '<main class="screen play">' +
        '<div class="stage" id="stage"></div>' +
        '<div class="say" id="say" aria-live="polite"></div>' +
        '<div class="count" id="count"></div>' +
        '</main>';

      const stage = app.querySelector('#stage');
      const sayEl = app.querySelector('#say');
      const countEl = app.querySelector('#count');
      const progEl = app.querySelector('#prog');

      // 0拍目が鳴る時刻（AudioContext の時計）
      const t0 = S.now() + 0.5 + COUNT_IN * spb;
      // 録音BGMがあればそれを流す。無ければ仮の伴奏を1拍ずつ予約する。
      const recorded = S.startBgm(sp.key, t0, sp.bpm, def.backing === 'light' ? 0.55 : 1);
      // 拍ぴったりに鳴る合図。音楽の音が拍からずれていても、これを頼りにたたける。
      const guide = def.guide == null ? 0.3 : def.guide;
      // 「タイミング合わせ」で測った、その人・その端末のたたき遅れ（秒）。判定のときだけ差し引く。
      const inputOffset = Number(store.get('offset', 0)) || 0;
      const keys = {};
      const me = { stopped: false, timer: 0, raf: 0, onKey: null };
      session = me;

      const api = {
        speed: sp.key,
        bpm: sp.bpm,
        spb: spb,
        total: total,
        sound: S,
        stage: stage,
        window: WINDOW,
        state: {},

        /** 曲の中での現在時刻（秒）。0 が1拍目。耳に届く遅れを差し引いてある。 */
        time: function () {
          return S.now() - t0 - S.latency();
        },

        /** ずれ（秒）から判定を返す。範囲外は null。 */
        grade: function (dt) {
          const d = Math.abs(dt);
          return d <= WINDOW.perfect ? 'perfect' : d <= WINDOW.good ? 'good' : null;
        },
        gradeText: function (g) {
          return GRADE_TEXT[g] || '';
        },

        /** 画面中央に短いひとことを出す。kind: perfect / good / miss / info */
        say: function (text, kind) {
          sayEl.textContent = text;
          sayEl.className = 'say ' + (kind || 'info');
          void sayEl.offsetWidth; // アニメーションをやり直す
          sayEl.classList.add('show');
        },

        /**
         * たたくボタンを作る。
         * opts: { cls, label, sub, keys: ['f'], onHit(t) }  t は曲の中の時刻（秒）
         */
        pad: function (opts) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'pad ' + (opts.cls || '');
          b.innerHTML =
            '<span class="pad-label">' + opts.label + '</span>' +
            (opts.sub ? '<span class="pad-sub">' + opts.sub + '</span>' : '');
          const fire = function (e) {
            if (e) e.preventDefault();
            if (me.stopped) return;
            b.classList.add('hit');
            setTimeout(function () { b.classList.remove('hit'); }, 90);
            if (navigator.vibrate) navigator.vibrate(8); // 対応する端末では指先に小さく返す
            opts.onHit(api.time() - inputOffset);
          };
          b.addEventListener('pointerdown', fire);
          b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
          (opts.keys || []).forEach(function (k) { keys[k] = fire; });
          return b;
        },

        /** キーボードのキーに動作を割り当てる（選択肢ボタンなど）。 */
        key: function (k, fn) {
          keys[k] = fn;
        },
      };

      me.onKey = function (e) {
        if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
        const fn = keys[e.key.toLowerCase()];
        if (fn) {
          e.preventDefault();
          fn();
        }
      };
      document.addEventListener('keydown', me.onKey);
      app.querySelector('#quit').addEventListener('click', function () { intro(); });

      def.build(stage, api);

      // 伴奏の予約係：少し先（0.2秒）までの拍を、AudioContext の時計で予約していく
      let next = -COUNT_IN;
      const pump = function () {
        while (next < total && t0 + next * spb < S.now() + 0.2) {
          const t = t0 + next * spb;
          if (next < 0) S.tick(t, next === -COUNT_IN);
          else if (!recorded) S.backing(next, t, spb, def.backing || 'full');
          if (next >= 0 && guide > 0) S.tick(t, next % 4 === 0, guide);
          if (def.schedule) def.schedule(next, t, api);
          next++;
        }
      };
      pump();
      me.timer = setInterval(pump, 25);

      const loop = function () {
        if (me.stopped) return;
        const b = api.time() / spb;

        if (b < 0) {
          const left = Math.ceil(-b);
          countEl.textContent = left <= COUNT_IN ? String(left) : '';
        } else if (countEl.textContent) {
          countEl.textContent = '';
        }
        progEl.style.width = clamp01(b / total) * 100 + '%';

        if (def.frame) def.frame(b, api);

        if (b >= total + 0.75) {
          finish(api);
          return;
        }
        me.raf = requestAnimationFrame(loop);
      };
      me.raf = requestAnimationFrame(loop);
    }

    /* ---------- 結果と感想 ---------- */

    function finish(api) {
      teardown();
      const res = def.result(api);
      // 開発用に短くして遊んだとき（?beats=）は、記録に残さない
      if (new URLSearchParams(location.search).has('beats')) res.record = null;
      showResult(app, def, res, api.speed, function () { intro(); });
    }

    intro();
  }

  global.Game = { run: run, simple: simple, store: store, SPEEDS: SPEEDS, KEY_LABEL: KEY_LABEL };
})(window);
