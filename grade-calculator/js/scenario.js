/*
 * scenario.js — 앞으로의 내신 시나리오 계산 (화면 코드와 분리)
 *
 * 규칙: CLAUDE.md "계산 규칙" 3-4
 * 기준 구현: scripts/check_model.py 의 dmax / project (결과가 같아야 한다)
 * 먼저 js/convert.js를 불러와야 한다 (학점 가중 평균을 같이 쓴다).
 *
 * 시나리오 화면(B·C 탭)은 js/ui-scenario.js에 있다. 비교표는 compare, 다음 학기 추천은 nextTarget.
 */
(function (root) {
  'use strict';

  /**
   * 다음 학기 '최대 노력' 상승폭 dmax (5등급 기준).
   * 직전 학기 평균이 min 이상이면 step만큼 올릴 수 있다고 본다.
   * 공식 통계가 없어 만든 가정값이다 (CLAUDE.md 3-4, docs/research.md 9장). 화면에도 '가정값'이라고 표시한다.
   */
  const DMAX_TABLE = [
    { min: 3.0, step: 0.8 },
    { min: 2.5, step: 0.7 },
    { min: 2.0, step: 0.5 },
    { min: 1.5, step: 0.35 },
    { min: 1.2, step: 0.2 },
    { min: -Infinity, step: 0.1 },
  ];

  const BEST_GRADE = 1.0; // 5등급제에서 가장 좋은 평균
  const TOTAL_SEMESTERS = 5; // 수시 반영 학기: 1-1, 1-2, 2-1, 2-2, 3-1
  const DEFAULT_STEP = 0.15; // '꾸준한 상승' 기본 학기당 상승폭
  const STEP_RANGE = { min: 0.05, max: 0.5, step: 0.05 }; // '꾸준한 상승' 슬라이더 범위와 눈금
  // 2.7 − 0.7 같은 계산이 1.9999999…가 되어 표의 칸이 바뀌는 일을 막는 아주 작은 여유
  const EPS = 1e-9;

  const MODES = {
    keep: '유지',
    steady: '꾸준한 상승',
    max: '최대 도전',
    ceiling: '남은 학기 전부 1등급 (이론상 최대)',
    custom: '직접 설정',
  };
  const ORDER = ['keep', 'steady', 'max', 'custom', 'ceiling']; // 화면과 비교표의 순서

  function convertApi() {
    if (root.GC && root.GC.convert) return root.GC.convert;
    throw new Error('js/convert.js를 scenario.js보다 먼저 불러와야 합니다.');
  }

  function isNum(x) {
    return typeof x === 'number' && isFinite(x);
  }

  /** 직전 학기 평균 g에서 다음 학기에 '최대로' 올릴 수 있는 폭 */
  function dmax(g) {
    if (!isNum(g)) throw new TypeError('직전 학기 평균이 숫자가 아닙니다: ' + g);
    for (const row of DMAX_TABLE) {
      if (g >= row.min - EPS) return row.step;
    }
    return DMAX_TABLE[DMAX_TABLE.length - 1].step;
  }

  /**
   * 남은 학기를 시나리오로 채워 5학기 최종 평균을 낸다.
   *
   * @param {number[]} done  완료한 학기의 5등급 평균 (앞 학기부터, 1개 이상)
   * @param {object}   [opts]
   *   mode    'keep' | 'steady' | 'max' | 'ceiling' | 'custom'  (기본 'keep')
   *   step    'steady'의 학기당 상승폭 (기본 0.15)
   *   custom  'custom'일 때 남은 학기 평균 배열 (남은 학기 수만큼)
   *   credits 학기별 학점 수 (5칸, 생략·빈칸이면 같은 비중)
   * @returns {{mode, completed, current, semesters: number[], final: number}}
   *   current = 지금까지 누적 평균, final = 5학기 최종 평균 (둘 다 반올림하지 않음)
   */
  function project(done, opts) {
    const o = opts || {};
    const mode = o.mode || 'keep';
    const step = o.step == null ? DEFAULT_STEP : o.step;
    const credits = o.credits || [];
    const C = convertApi();

    if (!Object.prototype.hasOwnProperty.call(MODES, mode)) {
      throw new Error('알 수 없는 시나리오: ' + mode);
    }
    if (!Array.isArray(done) || done.length === 0) {
      throw new Error('완료한 학기가 1개 이상 있어야 시나리오를 계산할 수 있습니다.');
    }
    if (done.length > TOTAL_SEMESTERS) {
      throw new Error('학기는 최대 ' + TOTAL_SEMESTERS + '개입니다.');
    }
    done.forEach((g, i) => {
      if (!isNum(g)) throw new TypeError((i + 1) + '번째 학기 평균이 숫자가 아닙니다: ' + g);
    });
    if (mode === 'steady' && (!isNum(step) || step < 0)) {
      throw new RangeError('상승폭은 0 이상의 숫자여야 합니다: ' + step);
    }
    const remaining = TOTAL_SEMESTERS - done.length;
    if (mode === 'custom') {
      const custom = o.custom || [];
      for (let i = 0; i < remaining; i++) {
        if (!isNum(custom[i])) throw new TypeError('직접 설정: ' + (done.length + i + 1) + '번째 학기 값이 없습니다.');
      }
    }

    const current = C.weightedAverage(done, credits.slice(0, done.length));
    const semesters = done.slice();
    let last = done[done.length - 1];

    for (let k = done.length; k < TOTAL_SEMESTERS; k++) {
      let g;
      if (mode === 'keep') {
        g = current;
      } else if (mode === 'steady') {
        g = Math.max(BEST_GRADE, last - step);
      } else if (mode === 'max') {
        const up = k === done.length ? dmax(last) : dmax(last) / 2;
        g = Math.max(BEST_GRADE, last - up);
      } else if (mode === 'ceiling') {
        g = BEST_GRADE;
      } else {
        g = o.custom[k - done.length];
      }
      semesters.push(g);
      last = g;
    }

    return {
      mode: mode,
      completed: done.length,
      current: current,
      semesters: semesters,
      final: C.weightedAverage(semesters, credits.slice(0, semesters.length)),
    };
  }

  /**
   * project에 넘길 5학기 학점 칸.
   * 끝난 학기 모두에 학점이 있을 때만 쓰고, 남은 학기는 끝난 학기 학점의 평균으로 본다 (CLAUDE.md 3-4, 3-6과 같은 약속).
   * 하나라도 없으면 null = 모든 학기를 같은 비중으로.
   */
  function creditsFor(doneCredits, doneCount) {
    if (!Array.isArray(doneCredits) || doneCount < 1 || doneCredits.length !== doneCount) return null;
    if (!doneCredits.every((c) => isNum(c) && c > 0)) return null;
    const avg = doneCredits.reduce((s, c) => s + c, 0) / doneCount;
    const out = doneCredits.slice();
    while (out.length < TOTAL_SEMESTERS) out.push(avg);
    return out;
  }

  function customReady(done, custom) {
    if (!Array.isArray(custom)) return false;
    for (let i = 0; i < TOTAL_SEMESTERS - done.length; i++) {
      if (!isNum(custom[i])) return false;
    }
    return true;
  }

  /**
   * 시나리오 비교표: ORDER 순서로 시나리오마다 project 결과를 낸다.
   * 직접 설정 값이 남은 학기 수만큼 다 있지 않으면 그 줄의 result는 null이다.
   *
   * @param {number[]} done  완료한 학기의 5등급 평균
   * @param {object}   [opts] project와 같다 (step, custom, credits). mode는 쓰지 않는다.
   * @returns {Array<{mode: string, label: string, result: object|null}>}
   */
  function compare(done, opts) {
    const o = opts || {};
    return ORDER.map((mode) => ({
      mode: mode,
      label: MODES[mode],
      result: mode === 'custom' && !customReady(done, o.custom) ? null : project(done, Object.assign({}, o, { mode: mode })),
    }));
  }

  /**
   * 다음 학기 도전 내신 (C탭).
   * 추천 목표 = 최대 도전의 첫 남은 학기 = max(1.0, 마지막 학기 − dmax(마지막 학기)).
   * target(사용자가 고친 목표, 생략하면 추천 목표)을 받았을 때의 누적 평균도 낸다.
   *
   * @param {number[]} done  완료한 학기의 5등급 평균 (1~4개)
   * @param {object}   [opts] target, credits(creditsFor의 5칸, 생략하면 같은 비중)
   * @returns {{last, up, suggested, target, current, next, semesters}}
   *   up = dmax(마지막 학기), semesters = 목표 학기까지 쌓인 학기 수(환산의 n). 평균은 반올림하지 않는다.
   */
  function nextTarget(done, opts) {
    const o = opts || {};
    const credits = o.credits || [];
    if (Array.isArray(done) && done.length >= TOTAL_SEMESTERS) {
      throw new Error('남은 학기가 없어 다음 학기 목표를 정할 수 없습니다.');
    }
    const max = project(done, { mode: 'max', credits: credits }); // 완료 학기 검사도 여기서 한다
    const n = done.length;
    const target = o.target == null ? max.semesters[n] : o.target;
    if (!isNum(target)) throw new TypeError('다음 학기 목표가 숫자가 아닙니다: ' + target);
    return {
      last: done[n - 1],
      up: dmax(done[n - 1]),
      suggested: max.semesters[n],
      target: target,
      current: max.current,
      next: convertApi().weightedAverage(done.concat([target]), credits.slice(0, n + 1)),
      semesters: n + 1,
    };
  }

  const api = {
    DMAX_TABLE: DMAX_TABLE,
    TOTAL_SEMESTERS: TOTAL_SEMESTERS,
    BEST_GRADE: BEST_GRADE,
    DEFAULT_STEP: DEFAULT_STEP,
    STEP_RANGE: STEP_RANGE,
    MODES: MODES,
    ORDER: ORDER,
    dmax: dmax,
    project: project,
    creditsFor: creditsFor,
    compare: compare,
    nextTarget: nextTarget,
  };

  const GC = (root.GC = root.GC || {});
  GC.scenario = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
