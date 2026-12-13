/*
 * app.js — 시작 화면 연결 (화면 코드)
 *
 * - data/*.json을 불러와 상태 한 줄과 출처를 보여 준다.
 * - 내신 입력 화면(ui-input.js)을 붙이고, 값이 바뀔 때마다 localStorage에 저장한다.
 * - 입력은 데이터 로딩과 상관없이 바로 쓸 수 있다.
 * 학과 선택·결과 화면은 다음 단계에서 이 파일에 붙인다.
 */
(function (root) {
  'use strict';

  const GC = (root.GC = root.GC || {});
  const el = GC.dom.el;
  const setChildren = GC.dom.setChildren;

  const STORAGE_KEY = 'grade-calculator:v1:input';

  function count(x) {
    return x.toLocaleString('ko-KR') + '개';
  }

  function renderDataReady(data) {
    const s = GC.data.summary(data);
    const status = document.getElementById('data-status');
    status.setAttribute('data-state', 'ready');
    status.textContent = '✓ 데이터 준비됨 · 대학 ' + count(s.univCount) + ' · 모집단위 ' + count(s.unitCount) +
      ' · 학과 분류 ' + count(s.categoryCount) + ' · 학과명 ' + count(s.deptNameCount);
    setChildren(document.getElementById('data-source'), [
      s.source ? el('p', { text: '데이터 출처: ' + s.source + (s.collectedAt ? ' (수집일 ' + s.collectedAt + ')' : '') }) : null,
      s.warning ? el('p', { text: s.warning }) : null,
    ]);
  }

  function renderDataError(err) {
    const status = document.getElementById('data-status');
    status.setAttribute('data-state', 'error');
    status.textContent = '✕ ' + GC.data.errorMessage(err);
  }

  function start() {
    GC.data.loadAll().then(
      (data) => {
        GC.app.data = data;
        renderDataReady(data);
      },
      renderDataError
    );

    const storageOk = GC.storage.isAvailable();
    const input = GC.inputUI.mount({
      section: document.getElementById('input-section'),
      summaryEl: document.getElementById('input-summary'),
      state: GC.storage.load(STORAGE_KEY, null),
      storageOk: storageOk,
      onChange: (state, summary) => {
        GC.app.input = summary;
        if (storageOk) GC.storage.save(STORAGE_KEY, state);
      },
    });
    GC.app.input = input.getSummary();
  }

  GC.app = { data: null, input: null, STORAGE_KEY: STORAGE_KEY, start: start };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})(window);
