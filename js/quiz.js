/*
 * 「10問えらぶ」形のあそびの共通部品と、よく使う小道具。
 *
 * Quiz.run({
 *   id, emoji, title, lead, rules[],
 *   total,                      … 問題の数（既定 10）
 *   choiceClass,                … えらぶボタンに付けるクラス（任意）
 *   make(level) → {
 *     html,                     … 問題の表示（HTML）
 *     choices: [html, ...],     … えらぶもの（2つか4つ）
 *     answer: 番号,             … 正解の位置
 *     after: [html, ...],       … 答えたあとにボタンへ出す表示（任意。式の答えを見せる、など）
 *     wrongSay,                 … まちがえたときのひとこと（任意）
 *   }
 * })
 */
(function (global) {
  'use strict';

  const Util = {
    rnd: function (a, b) {
      return a + Math.floor(Math.random() * (b - a + 1));
    },
    pick: function (a) {
      return a[Math.floor(Math.random() * a.length)];
    },
    shuffle: function (a) {
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = a[i]; a[i] = a[j]; a[j] = t;
      }
      return a;
    },
    /** 秒 → 「1分 5秒」 */
    time: function (sec) {
      const t = Math.round(sec);
      return Math.floor(t / 60) + '分 ' + (t % 60) + '秒';
    },
  };

  function run(def) {
    const TOTAL = def.total || 10;

    global.Game.simple({
      id: def.id,
      emoji: def.emoji,
      title: def.title,
      lead: def.lead,
      rules: def.rules,

      build: function (stage, api) {
        const st = api.state;
        st.n = 0;
        st.correct = 0;
        st.lock = false;

        stage.innerHTML =
          '<div class="hud"><b id="qn">1</b> / ' + TOTAL + ' もんめ　せいかい <b id="ok">0</b></div>' +
          '<div class="q-card"><div class="q-rich" id="q"></div></div>' +
          '<div class="choices4 ' + (def.choiceClass || '') + '"></div>';
        const qEl = stage.querySelector('#q');
        const qnEl = stage.querySelector('#qn');
        const okEl = stage.querySelector('#ok');
        const box = stage.querySelector('.choices4');
        let btns = [];

        function next() {
          if (st.n >= TOTAL) {
            st.time = api.elapsed();
            api.finish();
            return;
          }
          const q = def.make(api.level);
          st.q = q;
          st.n++;
          st.lock = false;
          qnEl.textContent = st.n;
          qEl.innerHTML = q.html;
          box.innerHTML = '';
          btns = q.choices.map(function (c, i) {
            const b = document.createElement('button');
            b.type = 'button';
            b.innerHTML = c;
            b.addEventListener('click', function () { answer(i); });
            box.appendChild(b);
            return b;
          });
          api.sound.pop();
        }

        function answer(i) {
          if (st.lock) return;
          st.lock = true;
          const q = st.q;
          const right = i === q.answer;
          btns.forEach(function (b, k) {
            b.disabled = true;
            if (q.after) b.innerHTML = q.after[k];
          });
          btns[q.answer].classList.add('right');
          api.progress(st.n / TOTAL);
          if (right) {
            st.correct++;
            okEl.textContent = st.correct;
            api.sound.ok();
            api.say('せいかい！', 'good');
            setTimeout(next, q.after ? 1400 : 800);
          } else {
            btns[i].classList.add('wrong');
            api.sound.ng();
            api.say(q.wrongSay || 'おしい！', 'miss');
            setTimeout(next, 2000);
          }
        }

        next();
      },

      result: function (api) {
        const st = api.state;
        const t = Math.round(st.time || api.elapsed());
        return {
          rate: st.correct / TOTAL,
          // 正解が多いほど良い。同じなら早いほう。
          record: { score: st.correct * 100000 - t, text: st.correct + ' / ' + TOTAL + ' 問・' + Util.time(t) },
          rows: [
            ['せいかい', st.correct + ' / ' + TOTAL + ' 問'],
            ['かかった時間', Util.time(t)],
          ],
        };
      },
    });
  }

  global.Util = Util;
  global.Quiz = { run: run };
})(window);
