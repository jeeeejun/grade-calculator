/*
 * convert.js — 내신 환산 계산 (화면 코드와 분리)
 *
 * 5등급제 평균 → (학기 수 보정) 누적 상위 % → 9등급제 평균
 * 규칙: CLAUDE.md "계산 규칙" 3-1 ~ 3-3
 * 숫자: 모두 data/conversion.json에서 받는다. 이 파일에 환산표 숫자를 직접 쓰지 않는다.
 * 기준 구현: scripts/build_data.py 의 interp / five_to_cum / to_nine (결과가 같아야 한다)
 */
(function (root) {
  'use strict';

  function assertNumber(x, name) {
    if (typeof x !== 'number' || !isFinite(x)) {
      throw new TypeError(name + ' 값이 숫자가 아닙니다: ' + x);
    }
  }

  /** 선형 보간. table = [[x, y], ...] (x 오름차순). 범위 밖이면 끝값을 쓴다. */
  function interp(table, x) {
    assertNumber(x, 'x');
    if (x <= table[0][0]) return table[0][1];
    for (let i = 1; i < table.length; i++) {
      const [x0, y0] = table[i - 1];
      const [x1, y1] = table[i];
      if (x <= x1) return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
    }
    return table[table.length - 1][1];
  }

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  /**
   * 학점 가중 평균 (3-1): Σ(등급×학점) / Σ학점.
   * credits를 생략하거나 칸이 비어 있으면(null) 같은 비중(1)으로 본다. 반올림하지 않는다.
   * 값이 하나도 없거나 학점 합이 0이면 null.
   */
  function weightedAverage(grades, credits) {
    let sum = 0;
    let weight = 0;
    for (let i = 0; i < grades.length; i++) {
      const c = credits && credits[i] != null ? credits[i] : 1;
      assertNumber(grades[i], '등급[' + i + ']');
      assertNumber(c, '학점[' + i + ']');
      if (c < 0) throw new RangeError('학점은 0 이상이어야 합니다: ' + c);
      sum += grades[i] * c;
      weight += c;
    }
    return weight > 0 ? sum / weight : null;
  }

  /** 학기 수 보정표의 n (3-2의 2): clamp(완료 학기 수, 1, 5) */
  function semesterKey(semesters) {
    assertNumber(semesters, '학기 수');
    return clamp(Math.trunc(semesters), 1, 5);
  }

  /**
   * 5등급 평균 → 누적 상위 % (3-2)
   *   base  = interp(fiveToCum.points + fiveToCum.extrapolated, avg5)
   *   ratio = interp(semesterRatio.anchors ↔ ratios[n], avg5)   (3.0 초과는 끝값 1)
   *   cum   = min(100, base × ratio)
   */
  function fiveToCum(avg5, semesters, conv) {
    assertNumber(avg5, '5등급 평균');
    const f = conv.fiveToCum;
    const base = interp(f.points.concat(f.extrapolated), avg5);
    const sr = conv.semesterRatio;
    const ratios = sr.ratios[String(semesterKey(semesters))];
    const ratio = interp(sr.anchors.map((a, i) => [a, ratios[i]]), avg5);
    return Math.min(100, base * ratio);
  }

  /**
   * 누적 상위 % → 9등급 평균 (3-3)
   * 환산값 = (경기 A + 부산 B) / 2, 범위 = [min(A,B), max(A,B)]
   */
  function cumToNine(cum, conv) {
    const t = conv.cumToNine;
    const a = interp(t.A_gyeonggi, cum);
    const b = interp(t.B_busan, cum);
    return { a: a, b: b, nine: (a + b) / 2, low: Math.min(a, b), high: Math.max(a, b) };
  }

  /**
   * 5등급 평균 → 9등급 환산 결과. 시나리오 최종값은 semesters = 5로 부른다.
   * 반환값은 반올림하지 않은 값이다. 화면에 보일 때만 fmt2를 쓴다.
   */
  function toNine(avg5, semesters, conv) {
    const cum = fiveToCum(avg5, semesters, conv);
    const r = cumToNine(cum, conv);
    return {
      avg5: avg5,
      semesters: semesterKey(semesters),
      cum: cum,
      a: r.a,
      b: r.b,
      nine: r.nine,
      low: r.low,
      high: r.high,
    };
  }

  /**
   * 반올림 (3-1: 소수 셋째 자리에서 반올림해 둘째 자리까지).
   * 2.145 같은 값이 이진 소수 오차로 2.14가 되지 않도록 15자리로 정리한 뒤 반올림한다.
   * 음수는 절댓값 기준으로 반올림한다(−0.205 → −0.21).
   */
  function round(x, digits) {
    const d = digits == null ? 2 : digits;
    if (typeof x !== 'number' || !isFinite(x)) return x;
    const abs = Math.abs(x);
    if (abs < 1e-6) return 0;
    const r = Number(Math.round(Number(abs.toPrecision(15) + 'e' + d)) + 'e-' + d);
    return x < 0 ? -r : r;
  }

  /** 표시용 문자열. fmt(1.005, 2) → "1.01" */
  function fmt(x, digits) {
    const d = digits == null ? 2 : digits;
    if (typeof x !== 'number' || !isFinite(x)) return '-';
    return round(x, d).toFixed(d);
  }

  function fmt2(x) {
    return fmt(x, 2);
  }

  const api = {
    interp: interp,
    clamp: clamp,
    weightedAverage: weightedAverage,
    semesterKey: semesterKey,
    fiveToCum: fiveToCum,
    cumToNine: cumToNine,
    toNine: toNine,
    round: round,
    fmt: fmt,
    fmt2: fmt2,
  };

  const GC = (root.GC = root.GC || {});
  GC.convert = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
