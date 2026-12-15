/*
 * goal-app.js — 목표 학과 계획 페이지(goal.html) 연결 (화면 코드)
 *
 * - 2. 내 내신: 내신 입력(ui-input.js)을 '내신 넣기·고치기' 안에 붙인다. 저장 이름이 내신 계산기(index.html)와
 *   같아서(GC.storage.KEYS.input) 한쪽에서 넣은 내신이 다른 쪽에도 그대로 나온다.
 * - 1·3·4·5: 목표 화면(ui-goal.js)을 붙이고, 고른 목표·전형·계획을 따로 저장한다(GC.storage.KEYS.goal).
 * - data/*.json과 data/growth.json을 함께 불러와 목표 화면에 넘긴다. 입력은 데이터 로딩과 상관없이 바로 쓸 수 있다.
 */
(function (root) {
  'use strict';

  const GC = (root.GC = root.GC || {});
  const KEYS = GC.storage.KEYS;
  const SHARED_HINT = '내신 계산기와 같은 내신을 써요. 여기서 고치면 내신 계산기에도 그대로 나와요.';

  function count(x) {
    return x.toLocaleString('ko-KR') + '개';
  }

  function renderDataReady(data) {
    const s = GC.data.summary(data);
    const status = document.getElementById('data-status');
    status.setAttribute('data-state', 'ready');
    status.textContent = '✓ 데이터 준비됨 · 대학 ' + count(s.univCount) + ' · 모집단위 ' + count(s.unitCount) + ' · 2026학년도 70%컷';
  }

  function renderDataError(message) {
    const status = document.getElementById('data-status');
    status.setAttribute('data-state', 'error');
    status.textContent = '✕ ' + message;
  }

  function start() {
    const storageOk = GC.storage.isAvailable();

    const goal = GC.goalUI.mount({
      target: document.getElementById('target-section'),
      need: document.getElementById('need-section'),
      curve: document.getElementById('curve-section'),
      rec: document.getElementById('rec-section'),
      state: GC.storage.load(KEYS.goal, null),
      onChange: (state) => {
        GC.goalApp.goal = state;
        if (storageOk) GC.storage.save(KEYS.goal, state);
      },
    });

    const input = GC.inputUI.mount({
      section: document.getElementById('input-section'),
      summaryEl: document.getElementById('mine-summary'),
      state: GC.storage.load(KEYS.input, null),
      storageOk: storageOk,
      embedded: true,
      hint: SHARED_HINT,
      onChange: (state, summary) => {
        GC.goalApp.input = summary;
        if (storageOk) GC.storage.save(KEYS.input, state);
        goal.setInput(summary);
      },
    });
    GC.goalApp.input = input.getSummary();
    goal.setInput(GC.goalApp.input);

    // 아직 넣은 학기가 없으면 입력 칸을 펼쳐 둔다
    const box = document.getElementById('input-box');
    if (box && !GC.goalApp.input.completedCount) box.open = true;

    Promise.all([GC.data.loadAll(), GC.data.loadGrowth()]).then(
      (list) => {
        GC.goalApp.data = list[0];
        GC.goalApp.growth = list[1];
        renderDataReady(list[0]);
        goal.setData(list[0], list[1]);
      },
      (err) => {
        const message = GC.data.errorMessage(err);
        renderDataError(message);
        goal.setError(message);
      }
    );

    GC.storage.watchOutside([KEYS.input, KEYS.goal]);
  }

  GC.goalApp = { data: null, growth: null, input: null, goal: null, start: start };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})(window);
