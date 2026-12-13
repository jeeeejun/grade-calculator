/*
 * app.js — 화면 연결 (화면 코드)
 *
 * - data/*.json을 불러와 상태 한 줄을 보여 준다.
 * - 내신 입력 화면(ui-input.js)을 붙이고, 값이 바뀔 때마다 localStorage에 저장한다.
 * - 결과 화면(ui-result.js)에 입력 요약과 데이터를 넘긴다. 필터 값도 따로 저장한다.
 * - 입력은 데이터 로딩과 상관없이 바로 쓸 수 있다.
 */
(function (root) {
  'use strict';

  const GC = (root.GC = root.GC || {});

  const STORAGE_KEY = 'grade-calculator:v1:input';
  const FILTER_KEY = 'grade-calculator:v1:filters';

  function count(x) {
    return x.toLocaleString('ko-KR') + '개';
  }

  function renderDataReady(data) {
    const s = GC.data.summary(data);
    const status = document.getElementById('data-status');
    status.setAttribute('data-state', 'ready');
    status.textContent = '✓ 데이터 준비됨 · 대학 ' + count(s.univCount) + ' · 모집단위 ' + count(s.unitCount) +
      ' · 학과 분류 ' + count(s.categoryCount) + ' · 학과명 ' + count(s.deptNameCount);
  }

  function renderDataError(message) {
    const status = document.getElementById('data-status');
    status.setAttribute('data-state', 'error');
    status.textContent = '✕ ' + message;
  }

  function start() {
    const storageOk = GC.storage.isAvailable();

    const result = GC.resultUI.mount({
      section: document.getElementById('result-section'),
      filters: GC.storage.load(FILTER_KEY, null),
      onFiltersChange: (filters) => {
        if (storageOk) GC.storage.save(FILTER_KEY, filters);
      },
    });

    const input = GC.inputUI.mount({
      section: document.getElementById('input-section'),
      summaryEl: document.getElementById('input-summary'),
      state: GC.storage.load(STORAGE_KEY, null),
      storageOk: storageOk,
      onChange: (state, summary) => {
        GC.app.input = summary;
        if (storageOk) GC.storage.save(STORAGE_KEY, state);
        result.setInput(summary);
      },
    });
    GC.app.input = input.getSummary();
    result.setInput(GC.app.input);

    GC.data.loadAll().then(
      (data) => {
        GC.app.data = data;
        renderDataReady(data);
        result.setData(data);
      },
      (err) => {
        const message = GC.data.errorMessage(err);
        renderDataError(message);
        result.setError(message);
      }
    );
  }

  GC.app = { data: null, input: null, STORAGE_KEY: STORAGE_KEY, FILTER_KEY: FILTER_KEY, start: start };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})(window);
