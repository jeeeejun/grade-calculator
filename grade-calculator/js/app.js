/*
 * app.js — 화면 연결 (화면 코드)
 *
 * - data/*.json을 불러와 상태 한 줄을 보여 준다.
 * - 시작 화면의 학과 선택(ui-dept.js)을 붙이고, 고른 학과를 localStorage에 저장한다.
 * - 내신 입력 화면(ui-input.js)을 붙이고, 값이 바뀔 때마다 localStorage에 저장한다.
 * - 결과 화면(ui-result.js)에 입력 요약·고른 학과·데이터를 넘긴다. 필터 값과 계산 방식 탭(A·B·C)·B·C 값도 따로 저장한다.
 * - 입력은 데이터 로딩과 상관없이 바로 쓸 수 있다.
 */
(function (root) {
  'use strict';

  const GC = (root.GC = root.GC || {});

  const STORAGE_KEY = GC.storage.KEYS.input;
  const FILTER_KEY = GC.storage.KEYS.filters;
  const DEPT_KEY = GC.storage.KEYS.depts;
  const SCENARIO_KEY = GC.storage.KEYS.scenario;
  const TRACK_KEY = GC.storage.KEYS.track;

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

  function reducedMotion() {
    try {
      return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
      return true;
    }
  }

  /** 학과 고르기를 마치면 다음 단계로: 내신을 아직 안 넣었으면 내신 입력, 넣었으면 결과 */
  function goNext() {
    const done = GC.app.input && GC.app.input.completedCount > 0;
    const section = document.getElementById(done ? 'result-section' : 'input-section');
    if (!section) return;
    const title = section.querySelector('h2');
    if (title) {
      title.setAttribute('tabindex', '-1');
      title.focus({ preventScroll: true });
    }
    section.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
  }

  function start() {
    const storageOk = GC.storage.isAvailable();
    let dept = null;

    const result = GC.resultUI.mount({
      section: document.getElementById('result-section'),
      filters: GC.storage.load(FILTER_KEY, null),
      onFiltersChange: (filters) => {
        if (storageOk) GC.storage.save(FILTER_KEY, filters);
      },
      onEditSelection: () => {
        if (dept) dept.openSearch();
      },
      track: GC.storage.load(TRACK_KEY, null),
      onTrackChange: (track) => {
        if (storageOk) GC.storage.save(TRACK_KEY, track);
      },
      scenario: GC.storage.load(SCENARIO_KEY, null),
      onScenarioChange: (state) => {
        if (storageOk) GC.storage.save(SCENARIO_KEY, state);
      },
    });

    dept = GC.deptUI.mount({
      section: document.getElementById('dept-section'),
      selection: GC.storage.load(DEPT_KEY, null),
      onChange: (selection) => {
        GC.app.selection = selection;
        if (storageOk) GC.storage.save(DEPT_KEY, selection);
        result.setSelection(selection.items);
      },
      onNext: goNext,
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

    // 사관학교 참고 카드: 따로 읽고, 못 읽어도 계산기는 그대로 쓴다
    GC.data.loadAcademies().then(
      (info) => {
        GC.app.academies = info;
        result.setAcademies(info);
      },
      () => {}
    );

    GC.data.loadAll().then(
      (data) => {
        GC.app.data = data;
        renderDataReady(data);
        dept.setData(data);
        // 저장된 선택값 중 데이터에 없는 학과는 빼고 다시 저장한다
        const selection = dept.getSelection();
        GC.app.selection = selection;
        if (storageOk && GC.storage.load(DEPT_KEY, null) !== null) GC.storage.save(DEPT_KEY, selection);
        result.setSelection(selection.items);
        result.setData(data);
      },
      (err) => {
        const message = GC.data.errorMessage(err);
        renderDataError(message);
        dept.setError(message);
        result.setError(message);
      }
    );

    // 목표 학과 계획(goal.html)도 같은 내신을 쓴다. 거기서 고친 뒤 돌아오면 새로 읽는다.
    GC.storage.watchOutside([STORAGE_KEY, FILTER_KEY, DEPT_KEY, SCENARIO_KEY]);
  }

  GC.app = {
    data: null, input: null, selection: null,
    STORAGE_KEY: STORAGE_KEY, FILTER_KEY: FILTER_KEY, DEPT_KEY: DEPT_KEY, SCENARIO_KEY: SCENARIO_KEY, start: start,
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})(window);
