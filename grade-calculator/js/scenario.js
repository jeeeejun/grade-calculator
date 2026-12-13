/*
 * scenario.js — 앞으로의 내신 시나리오 계산 (화면 코드와 분리)
 *
 * 규칙: CLAUDE.md "계산 규칙" 3-4
 * 기준 구현: scripts/check_model.py 의 dmax / project (결과가 같아야 한다)
 * 먼저 js/convert.js를 불러와야 한다 (학점 가중 평균을 같이 쓴다).
 *
 * 1단계에서는 계산만 만든다. 시나리오 화면(B·C 탭)은 5단계에서 붙인다.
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
  // 2.7 − 0.7 같은 계산이 1.9999999…가 되어 표의 칸이 바뀌는 일을 막는 아주 작은 여유
  const EPS = 1e-9;

  const MODES = {
    keep: '유지',
    steady: '꾸준한 상승',
    max: '최대 도전',
    ceiling: '남은 학기 전부 1등급 (이론상 최대)',
    custom: '직접 설정',
  };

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

  const api = {
    DMAX_TABLE: DMAX_TABLE,
    TOTAL_SEMESTERS: TOTAL_SEMESTERS,
    DEFAULT_STEP: DEFAULT_STEP,
    MODES: MODES,
    dmax: dmax,
    project: project,
  };

  const GC = (root.GC = root.GC || {});
  GC.scenario = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
