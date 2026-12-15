/*
 * plan.js — 목표 역산과 상승 곡선 계산 (화면 코드와 분리)
 *
 * 규칙: CLAUDE.md "계산 규칙" 3-6(목표 역산), 3-7(상승 곡선)
 * 학기당 상승폭 숫자는 data/growth.json에서 받는다. 이 파일에는 상승폭 숫자를 직접 쓰지 않는다.
 * 먼저 js/convert.js와 js/judge.js를 불러와야 한다.
 */
(function (root) {
  'use strict';

  const TOTAL_SEMESTERS = 5; // 수시 반영 학기: 1-1, 1-2, 2-1, 2-2, 3-1
  const BEST = 1.0; // 5등급제에서 가장 좋은 평균
  const WORST = 5.0;
  const EPS = 1e-9;
  const PLANS = ['keep', 'steady', 'max', 'ceiling']; // 비교표 순서 (쉬운 계획부터)

  function C() {
    if (root.GC && root.GC.convert) return root.GC.convert;
    throw new Error('js/convert.js를 plan.js보다 먼저 불러와야 합니다.');
  }

  function J() {
    if (root.GC && root.GC.judge) return root.GC.judge;
    throw new Error('js/judge.js를 plan.js보다 먼저 불러와야 합니다.');
  }

  function isNum(x) {
    return typeof x === 'number' && isFinite(x);
  }

  function sum(list) {
    return list.reduce((s, v) => s + v, 0);
  }

  /**
   * 계산 기준.
   * @param done     끝난 학기의 5등급 평균 (앞 학기부터, 0~5개)
   * @param credits  끝난 학기의 학점 수. 끝난 학기 모두에 있을 때만 쓰고, 아니면 같은 비중.
   * @returns {{done, weights, futureWeight, remaining, current}}
   *   남은 학기의 학점 수는 모르므로 끝난 학기 학점의 평균으로 본다 (학점을 안 넣었으면 모두 1).
   */
  function basis(done, credits) {
    const d = Array.isArray(done) ? done.slice() : [];
    if (d.length > TOTAL_SEMESTERS) throw new Error('학기는 최대 ' + TOTAL_SEMESTERS + '개입니다.');
    d.forEach((g, i) => {
      if (!isNum(g)) throw new TypeError((i + 1) + '번째 학기 평균이 숫자가 아닙니다: ' + g);
    });
    const useCredits = d.length > 0 && Array.isArray(credits) && credits.length === d.length &&
      credits.every((c) => isNum(c) && c > 0);
    const weights = useCredits ? credits.slice() : d.map(() => 1);
    return {
      done: d,
      weights: weights,
      futureWeight: useCredits ? sum(weights) / weights.length : 1,
      remaining: TOTAL_SEMESTERS - d.length,
      current: d.length ? C().weightedAverage(d, weights) : null,
    };
  }

  /** 끝난 학기 + 남은 학기 값으로 5학기 최종 평균 (반올림하지 않음) */
  function finalAverage(b, future) {
    if (!Array.isArray(future) || future.length !== b.remaining) {
      throw new Error('남은 학기 값은 ' + b.remaining + '개여야 합니다.');
    }
    const grades = b.done.concat(future);
    const weights = b.weights.concat(future.map(() => b.futureWeight));
    return C().weightedAverage(grades, weights);
  }

  function effortOf(growth, id) {
    const list = growth && Array.isArray(growth.efforts) ? growth.efforts : [];
    const e = list.filter((x) => x.id === id)[0];
    if (!e) throw new Error('알 수 없는 노력 수준: ' + id);
    return e;
  }

  /** 직전 학기 평균 g에서 다음 학기에 좋아지는 폭 (growth.json의 steps: min 내림차순) */
  function stepFor(steps, g) {
    if (!isNum(g)) throw new TypeError('직전 학기 평균이 숫자가 아닙니다: ' + g);
    for (let i = 0; i < steps.length; i++) {
      if (g >= steps[i].min - EPS) return steps[i].step;
    }
    return steps[steps.length - 1].step;
  }

  /**
   * 상승 곡선 (3-7). 남은 학기를 노력 수준별로 채운다.
   *   keep(유지): 지금 누적 평균 그대로
   *   그 밖: 직전 학기 g → max(1.0, g − step(g))   (step은 growth.json)
   *   ceiling: 남은 학기 전부 1.0 (이론상 최대, 비교표용)
   * 끝난 학기가 없으면 null.
   * @returns {{id, future: number[], semesters: number[], final: number}}
   */
  function curve(b, id, growth) {
    if (!b.done.length) return null;
    const future = [];
    if (id === 'ceiling') {
      for (let k = 0; k < b.remaining; k++) future.push(BEST);
    } else {
      const effort = effortOf(growth, id);
      let last = b.done[b.done.length - 1];
      for (let k = 0; k < b.remaining; k++) {
        const g = effort.steps ? Math.max(BEST, last - stepFor(effort.steps, last)) : b.current;
        future.push(g);
        last = g;
      }
    }
    return { id: id, future: future, semesters: b.done.concat(future), final: finalAverage(b, future) };
  }

  /**
   * 목표의 판정 컷 (9등급제). 결과 화면과 같은 judge.js cutFor를 쓴다.
   * dept가 있으면 그 학과의 전형 칸(g·j·j2), 없으면 대학 대표값(summary 중앙값).
   * 학생부종합 계열은 일반고 기준(3-5): 같은 학과(대학) 교과 컷보다 나쁘면 교과 컷.
   * 그 대학에 전형이 없거나 등급이 공개되지 않았으면 null.
   */
  function cutOf(univ, dept, trackId) {
    return cutInfo(univ, dept, trackId).c;
  }

  /** {c, raw, ref, capped} — raw = universities.json의 원래 컷, capped = 일반고 기준으로 교과 컷을 썼는지 */
  function cutInfo(univ, dept, trackId) {
    return J().cutFor(univ, dept || null, trackId);
  }

  /** 5학기 최종 평균 → 9등급 환산 (x = 판정에 쓰는 화면 표시값) */
  function nineOf(avg5, conv) {
    const r = C().toNine(avg5, TOTAL_SEMESTERS, conv);
    return { avg5: avg5, nine: r.nine, low: r.low, high: r.high, cum: r.cum, x: J().judgeX(r.nine) };
  }

  /** 5학기 최종 평균 avg5로 70%컷 cut과 비교 (판정은 화면에 보이는 환산값 judgeX로) */
  function judgeFinal(avg5, cut, trackId, conv) {
    const r = nineOf(avg5, conv);
    const k = J().classify(r.x, cut, trackId);
    return { avg5: avg5, nine: r.nine, low: r.low, high: r.high, cum: r.cum, x: r.x, d: k.d, level: k.level };
  }

  /** 직전 학기 평균 g에서 노력 수준별 학기당 상승폭 {steady, max} (화면 안내용) */
  function stepsAt(growth, g) {
    return {
      steady: stepFor(effortOf(growth, 'steady').steps, g),
      max: stepFor(effortOf(growth, 'max').steps, g),
    };
  }

  /**
   * 목표 경로 (3-6). 남은 학기 평균이 need가 되도록, 직전 학기에서 학기마다 같은 폭 s씩 좋아지는 길.
   *   g_k = max(1.0, 직전 − s × k),  남은 학기 평균 = need
   *   예: 직전 2.20, 남은 3학기, need 1.80 → s = 0.20 → 2.00, 1.80, 1.60
   * need가 직전 학기보다 나쁘거나 같으면 올릴 필요가 없으므로 매 학기 need (s = 0, kind 'flat').
   * need가 1.0보다 좋아야 하면(불가능) null.
   * @returns {{kind: 'rise'|'flat', step: number, future: number[]}|null}
   */
  function pathTo(b, need) {
    if (!b.done.length || !b.remaining || !isNum(need) || need < BEST - EPS) return null;
    const last = b.done[b.done.length - 1];
    const r = b.remaining;
    const build = (s) => {
      const out = [];
      for (let k = 1; k <= r; k++) out.push(Math.max(BEST, last - s * k));
      return out;
    };
    if (need >= last - EPS) {
      const g = Math.min(need, WORST);
      return { kind: 'flat', step: 0, future: build(0).map(() => g) };
    }
    // 남은 학기 평균은 s가 커질수록 좋아진다(작아진다). s = 직전 − 1.0이면 모두 1.0.
    const meanOf = (s) => sum(build(s)) / r;
    let lo = 0;
    let hi = last - BEST;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (meanOf(mid) > need) lo = mid;
      else hi = mid;
    }
    return { kind: 'rise', step: hi, future: build(hi) };
  }

  /**
   * 직접 정한 남은 학기 값으로 계획 하나 (값은 1.0~5.0).
   * cut이 없으면(목표를 안 골랐으면) 판정 없이 환산만.
   * @returns {{id: 'custom', future, final, judge}}
   */
  function customPlan(b, future, cut, trackId, conv) {
    (future || []).forEach((g, i) => {
      if (!isNum(g) || g < BEST - EPS || g > WORST + EPS) throw new RangeError((i + 1) + '번째 남은 학기 값은 1.00~5.00이어야 합니다: ' + g);
    });
    const final = finalAverage(b, future);
    const judge = isNum(cut) ? judgeFinal(final, cut, trackId, conv) : Object.assign(nineOf(final, conv), { d: null, level: null });
    return { id: 'custom', future: future.slice(), final: final, judge: judge };
  }

  /**
   * 3-6: 5학기 최종 평균이 얼마 이하이면 d = x − cut ≤ maxD 인지.
   * 환산값은 평균이 나쁠수록 커지므로(단조) 이분 탐색으로 찾는다.
   * @returns {number|null} 1.0으로도 안 되면 null, 5.0이어도 되면 5.0
   */
  function maxFinalFor(cut, maxD, conv) {
    if (!isNum(cut)) return null;
    const ok = (f) => J().judgeX(C().toNine(f, TOTAL_SEMESTERS, conv).nine) - cut <= maxD + EPS;
    if (!ok(BEST)) return null;
    if (ok(WORST)) return WORST;
    let lo = BEST;
    let hi = WORST;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (ok(mid)) lo = mid;
      else hi = mid;
    }
    // 경계에 딱 붙은 값은 소수 계산 오차(1e-16)로 반대편에 넘어갈 수 있어 아주 조금 안쪽 값을 준다.
    // 화면에는 floor2(소수 여섯째 자리 정리 후 내림)로 보이므로 표시값은 그대로다.
    return Math.max(BEST, lo - 1e-9);
  }

  /** 최종 평균이 F가 되려면 남은 학기를 모두 같은 값으로 받을 때 그 값 (남은 학기가 없으면 null) */
  function futureNeeded(b, F) {
    if (!b.remaining || !isNum(F)) return null;
    const doneSum = sum(b.done.map((g, i) => g * b.weights[i]));
    const futureW = b.futureWeight * b.remaining;
    return (F * (sum(b.weights) + futureW) - doneSum) / futureW;
  }

  /** 목표값 표시: 넘지 않게 소수 둘째 자리에서 내림 (1.2349 → 1.23, 1.23을 받으면 목표에 닿는다) */
  function floor2(x) {
    if (!isNum(x)) return x;
    return Math.floor(C().round(x * 100, 6)) / 100;
  }

  /**
   * 노력 수준별 계획 (keep·steady·max·ceiling). 끝난 학기가 없거나 남은 학기가 없으면 빈 배열.
   * cut이 숫자면 그 컷으로 판정하고, 아니면(목표 없음) 환산만 한다 (judge.d·level = null).
   * @returns {[{id, future, final, judge}]}
   */
  function plansFor(b, growth, conv, cut, trackId) {
    if (!b.done.length || !b.remaining) return [];
    return PLANS.map((id) => {
      const c = curve(b, id, growth);
      const judge = isNum(cut) ? judgeFinal(c.final, cut, trackId, conv) : Object.assign(nineOf(c.final, conv), { d: null, level: null });
      return { id: id, future: c.future, final: c.final, judge: judge };
    });
  }

  /**
   * 목표 역산 (3-6). 목표 학과의 70%컷 cut에 닿으려면 앞으로 얼마를 받아야 하는지.
   * @returns {{
   *   cut, track,
   *   targets: [{id: 'cut'|'safe', maxD, level, final, need, status, path}],
   *     final = 5학기 최종 평균 상한, need = 남은 학기 평균 상한 (둘 다 반올림 안 함)
   *     status: 'final'(남은 학기 없음) | 'impossible' | 'keep'(지금 평균이면 됨) | 'improve'
   *     path = 목표 경로 pathTo (status 'improve'일 때만)
   *     reach = 그 목표에 닿는 가장 쉬운 계획: 'done' | 'keep' | 'steady' | 'max' | 'ceiling' | 'impossible' | null
   *   plans: [{id, future, final, judge}]   // keep·steady·max·ceiling (끝난 학기가 없으면 빈 배열)
   *   reach: 컷(d ≤ 0)에 닿는 가장 쉬운 계획 (= targets[0].reach). 끝난 학기가 없으면 null.
   *   current: 지금 누적 평균을 끝까지 유지했을 때의 판정 (끝난 학기가 없으면 null)
   * }}
   */
  function goal(b, cut, trackId, conv, growth) {
    const rules = J().rulesFor(trackId); // 모르는 전형이면 오류
    const targets = [
      { id: 'cut', maxD: 0 },
      { id: 'safe', maxD: rules[0].max },
    ].map((t) => {
      const final = maxFinalFor(cut, t.maxD, conv);
      const need = futureNeeded(b, final);
      let status;
      if (!b.remaining) status = 'final';
      else if (final == null || need < BEST - EPS) status = 'impossible';
      else if (b.current != null && need >= b.current - EPS) status = 'keep';
      else status = 'improve';
      return {
        id: t.id,
        maxD: t.maxD,
        level: J().classify(cut + t.maxD, cut, trackId).level,
        final: final,
        need: need,
        status: status,
        path: status === 'improve' ? pathTo(b, need) : null,
      };
    });

    const plans = plansFor(b, growth, conv, cut, trackId);

    // 목표마다 그 목표(d ≤ maxD)에 닿는 가장 쉬운 계획
    targets.forEach((t) => {
      if (b.done.length && !b.remaining) t.reach = 'done';
      else if (!plans.length) t.reach = null;
      else {
        const first = plans.filter((p) => p.judge.d != null && p.judge.d <= t.maxD + EPS)[0];
        t.reach = first ? first.id : 'impossible';
      }
    });

    return {
      cut: cut,
      track: trackId,
      targets: targets,
      plans: plans,
      reach: targets[0].reach,
      current: b.done.length ? judgeFinal(b.current, cut, trackId, conv) : null,
    };
  }

  const api = {
    TOTAL_SEMESTERS: TOTAL_SEMESTERS,
    BEST: BEST,
    PLANS: PLANS,
    basis: basis,
    finalAverage: finalAverage,
    effortOf: effortOf,
    stepFor: stepFor,
    curve: curve,
    cutOf: cutOf,
    cutInfo: cutInfo,
    nineOf: nineOf,
    judgeFinal: judgeFinal,
    stepsAt: stepsAt,
    maxFinalFor: maxFinalFor,
    futureNeeded: futureNeeded,
    pathTo: pathTo,
    customPlan: customPlan,
    plansFor: plansFor,
    floor2: floor2,
    goal: goal,
  };

  const GC = (root.GC = root.GC || {});
  GC.plan = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
