/*
 * test.js — test.html에서 쓰는 검증 (CLAUDE.md "검증 기준" 표)
 *
 * run(data)는 화면과 상관없이 결과만 계산한다. render는 그 결과를 표로 그린다.
 * 먼저 js/data.js, js/convert.js, js/scenario.js를 불러와야 한다.
 */
(function (root) {
  'use strict';

  // CLAUDE.md "검증 기준" 표 그대로
  const CONVERT_CASES = [
    { avg5: 1.000, semesters: 2, expect: 1.41, tol: 0.02 },
    { avg5: 1.583, semesters: 2, expect: 2.54, tol: 0.02 },
    { avg5: 2.000, semesters: 2, expect: 3.30, tol: 0.02 },
    { avg5: 2.700, semesters: 2, expect: 4.43, tol: 0.02 },
    { avg5: 1.000, semesters: 3, expect: 1.26, tol: 0.02 },
    { avg5: 1.000, semesters: 5, expect: 1.19, tol: 0.02 },
  ];
  const SCENARIO_CASE = {
    done: [2.7, 2.7],
    mode: 'max',
    expectSemesters: [2.7, 2.7, 2.0, 1.75, 1.575],
    expectFinal: 2.145,
    expectNine: 3.41,
    tol: 0.02,
  };
  const EXACT = 1e-6; // 학기 값·최종 평균은 표의 값과 같아야 한다 (소수 계산 오차만 허용)
  const EPS = 1e-9;

  const C = () => root.GC.convert;
  const S = () => root.GC.scenario;

  function near(a, b, tol) {
    return Math.abs(a - b) <= tol + EPS;
  }

  // ---------------------------------------------------------------------------
  // 검증표
  // ---------------------------------------------------------------------------
  function runConvertCase(c, conv) {
    try {
      const r = C().toNine(c.avg5, c.semesters, conv);
      return { type: 'convert', c: c, r: r, pass: near(r.nine, c.expect, c.tol) };
    } catch (e) {
      return { type: 'convert', c: c, error: e.message, pass: false };
    }
  }

  function runScenarioCase(s, conv) {
    try {
      const p = S().project(s.done, { mode: s.mode });
      const r = C().toNine(p.final, 5, conv);
      const semOk = p.semesters.length === s.expectSemesters.length &&
        p.semesters.every((v, i) => near(v, s.expectSemesters[i], EXACT));
      const pass = semOk && near(p.final, s.expectFinal, EXACT) && near(r.nine, s.expectNine, s.tol);
      return { type: 'scenario', c: s, p: p, r: r, pass: pass };
    } catch (e) {
      return { type: 'scenario', c: s, error: e.message, pass: false };
    }
  }

  // ---------------------------------------------------------------------------
  // 추가 점검
  // ---------------------------------------------------------------------------
  function eachPoint(fn) {
    // 1~5학기 × 5등급 평균 1.00~5.00 (0.01 간격)
    for (let n = 1; n <= 5; n++) {
      for (let i = 100; i <= 500; i++) {
        const msg = fn(i / 100, n);
        if (msg) return msg;
      }
    }
    return null;
  }

  function checkMonotonic(conv) {
    let prev = -Infinity;
    let prevN = 0;
    const problem = eachPoint((avg5, n) => {
      if (n !== prevN) {
        prev = -Infinity;
        prevN = n;
      }
      const v = C().toNine(avg5, n, conv).nine;
      if (v < prev - EPS) return n + '학기 ' + C().fmt2(avg5) + '에서 환산값이 오히려 좋아짐 (' + C().fmt2(prev) + ' → ' + C().fmt2(v) + ')';
      prev = v;
      return null;
    });
    return {
      name: '단조성',
      pass: !problem,
      detail: problem || '1~5학기, 5등급 평균 1.00~5.00(0.01 간격) 전 구간에서 평균이 나빠지면 9등급 환산도 나빠집니다.',
    };
  }

  function checkRange(conv) {
    const problem = eachPoint((avg5, n) => {
      const r = C().toNine(avg5, n, conv);
      if (!(r.low - EPS <= r.nine && r.nine <= r.high + EPS)) return n + '학기 ' + C().fmt2(avg5) + ': 환산값이 범위 밖';
      if (!(r.nine >= 1 && r.nine <= 9)) return n + '학기 ' + C().fmt2(avg5) + ': 9등급 값이 1~9 밖 (' + r.nine + ')';
      if (!(r.cum >= 0 && r.cum <= 100)) return n + '학기 ' + C().fmt2(avg5) + ': 누적 %가 0~100 밖 (' + r.cum + ')';
      return null;
    });
    return {
      name: '범위',
      pass: !problem,
      detail: problem || '모든 점에서 범위 최솟값 ≤ 환산값 ≤ 범위 최댓값, 9등급 값 1~9, 누적 0~100%입니다.',
    };
  }

  function checkConversionTables(conv) {
    const problems = [];
    const ascending = (name, table) => {
      for (let i = 0; i < table.length; i++) {
        const row = table[i];
        if (!Array.isArray(row) || typeof row[0] !== 'number' || typeof row[1] !== 'number') {
          problems.push(name + ' ' + (i + 1) + '번째 칸 형식 오류');
          return;
        }
        if (i > 0 && !(row[0] > table[i - 1][0])) {
          problems.push(name + '의 x값이 오름차순이 아님 (' + table[i - 1][0] + ' → ' + row[0] + ')');
          return;
        }
      }
    };
    ascending('fiveToCum', conv.fiveToCum.points.concat(conv.fiveToCum.extrapolated));
    ascending('cumToNine.A_gyeonggi', conv.cumToNine.A_gyeonggi);
    ascending('cumToNine.B_busan', conv.cumToNine.B_busan);
    const anchors = conv.semesterRatio.anchors;
    ascending('semesterRatio.anchors', anchors.map((a) => [a, 0]));
    for (let n = 1; n <= 5; n++) {
      const r = conv.semesterRatio.ratios[String(n)];
      if (!Array.isArray(r) || r.length !== anchors.length) problems.push(n + '학기 보정 배율이 없거나 칸 수가 다름');
    }
    return {
      name: '환산표 형식',
      pass: problems.length === 0,
      detail: problems.length ? problems.join(' / ') : '보간표 4개 모두 x값 오름차순, 1~5학기 보정 배율이 모두 있습니다.',
    };
  }

  function checkUniversities(data) {
    const univs = data.universities.universities;
    const catIds = new Set(data.departments.categories.map((c) => c.id));
    const problems = [];
    const seenIds = new Set();
    let units = 0;
    univs.forEach((u) => {
      if (seenIds.has(u.id)) problems.push('대학 id 중복: ' + u.id);
      seenIds.add(u.id);
      if (!u.depts || !u.depts.length) {
        problems.push(u.name + ': 학과 없음');
        return;
      }
      const names = new Set();
      u.depts.forEach((d) => {
        units++;
        if (names.has(d.name)) problems.push(u.name + ' 학과명 중복: ' + d.name);
        names.add(d.name);
        if (!catIds.has(d.cat)) problems.push(u.name + ' ' + d.name + ': 없는 분류 ' + d.cat);
        const cuts = [d.g, d.j, d.j2];
        if (cuts.every((v) => v == null)) problems.push(u.name + ' ' + d.name + ': 70%컷이 하나도 없음');
        cuts.forEach((v) => {
          if (v != null && !(typeof v === 'number' && v >= 1 && v <= 9)) problems.push(u.name + ' ' + d.name + ': 70%컷 범위 밖 ' + v);
        });
      });
    });
    const head = '대학 ' + univs.length + '개 · 모집단위 ' + units.toLocaleString('ko-KR') + '개';
    return {
      name: '대학 데이터',
      pass: problems.length === 0,
      detail: problems.length
        ? head + ' — ' + problems.slice(0, 5).join(' / ') + (problems.length > 5 ? ' 외 ' + (problems.length - 5) + '건' : '')
        : head + ': 대학 id 중복 없음, 대학 안 학과명 중복 없음, 70%컷 모두 1~9, 학과 분류 모두 있음.',
    };
  }

  function safeCheck(name, fn) {
    try {
      return fn();
    } catch (e) {
      return { name: name, pass: false, detail: '점검 중 오류: ' + e.message };
    }
  }

  /** 모든 검증을 실행하고 결과만 돌려준다. */
  function run(data) {
    const conv = data.conversion;
    const rows = CONVERT_CASES.map((c) => runConvertCase(c, conv));
    rows.push(runScenarioCase(SCENARIO_CASE, conv));
    const extras = [
      safeCheck('단조성', () => checkMonotonic(conv)),
      safeCheck('범위', () => checkRange(conv)),
      safeCheck('환산표 형식', () => checkConversionTables(conv)),
      safeCheck('대학 데이터', () => checkUniversities(data)),
    ];
    const passed = rows.filter((r) => r.pass).length;
    const extraPassed = extras.filter((x) => x.pass).length;
    return {
      rows: rows,
      extras: extras,
      passed: passed,
      total: rows.length,
      extraPassed: extraPassed,
      extraTotal: extras.length,
      allPass: passed === rows.length && extraPassed === extras.length,
    };
  }

  // ---------------------------------------------------------------------------
  // 화면
  // ---------------------------------------------------------------------------
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    Object.keys(attrs || {}).forEach((k) => {
      if (k === 'class') node.className = attrs[k];
      else if (k === 'text') node.textContent = attrs[k];
      else node.setAttribute(k, attrs[k]);
    });
    (children || []).forEach((ch) => {
      node.appendChild(typeof ch === 'string' ? document.createTextNode(ch) : ch);
    });
    return node;
  }

  function setChildren(node, children) {
    node.textContent = '';
    children.forEach((ch) => node.appendChild(ch));
  }

  /** 칸 안의 여러 줄을 한 덩어리로 묶는다 (좁은 화면에서 '이름 | 내용' 두 칸으로 보이도록) */
  function lines(list) {
    return [el('div', { class: 'cell' }, list.map((t) => el('div', { text: t })))];
  }

  function badge(pass) {
    return el('span', { class: 'badge ' + (pass ? 'pass' : 'fail'), text: pass ? '✓ 통과' : '✕ 실패' });
  }

  const list3 = (arr) => '[' + arr.map((v) => C().fmt(v, 3)).join(', ') + ']';

  function rowCells(row) {
    const f2 = C().fmt2;
    const f3 = (v) => C().fmt(v, 3);
    const c = row.c;
    if (row.type === 'convert') {
      return {
        input: ['5등급 평균 ' + f3(c.avg5), c.semesters + '학기 쌓임'],
        expect: ['9등급 ' + f2(c.expect), '(±' + f2(c.tol) + ')'],
        result: row.error
          ? ['오류: ' + row.error]
          : ['9등급 ' + f2(row.r.nine), '범위 ' + f2(row.r.low) + '~' + f2(row.r.high), '누적 상위 ' + f2(row.r.cum) + '%'],
      };
    }
    return {
      input: ['시나리오: ' + list3(c.done) + ' 완료', '최대 도전 → 5학기'],
      expect: ['학기 ' + list3(c.expectSemesters), '최종 ' + f3(c.expectFinal), '9등급 ' + f2(c.expectNine) + ' (±' + f2(c.tol) + ')'],
      result: row.error
        ? ['오류: ' + row.error]
        : ['학기 ' + list3(row.p.semesters), '최종 ' + f3(row.p.final),
          '9등급 ' + f2(row.r.nine) + ' (범위 ' + f2(row.r.low) + '~' + f2(row.r.high) + ')'],
    };
  }

  function render(res, data) {
    const s = root.GC.data.summary(data);
    const summaryEl = document.getElementById('summary');
    summaryEl.className = 'card banner ' + (res.allPass ? 'pass' : 'fail');
    summaryEl.setAttribute('data-result', res.allPass ? 'pass' : 'fail');
    summaryEl.setAttribute('data-passed', String(res.passed));
    summaryEl.setAttribute('data-total', String(res.total));
    setChildren(summaryEl, [
      el('p', { class: 'banner-title', text: (res.allPass ? '✓ ' : '✕ ') + '검증표 ' + res.passed + '/' + res.total + ' 통과 · 추가 점검 ' + res.extraPassed + '/' + res.extraTotal + ' 통과' }),
      el('p', { class: 'small muted', text: '데이터: 대학 ' + s.univCount + '개 · 모집단위 ' + s.unitCount.toLocaleString('ko-KR') + '개 · 학과 분류 ' + s.categoryCount + '개 (수집일 ' + s.collectedAt + ')' }),
    ]);

    const tbody = document.querySelector('#table-main tbody');
    tbody.textContent = '';
    res.rows.forEach((row, i) => {
      const cells = rowCells(row);
      tbody.appendChild(el('tr', { 'data-pass': String(row.pass), class: row.pass ? '' : 'row-fail' }, [
        el('td', { 'data-label': '#', class: 'num' }, [String(i + 1)]),
        el('td', { 'data-label': '입력' }, lines(cells.input)),
        el('td', { 'data-label': '기대' }, lines(cells.expect)),
        el('td', { 'data-label': '계산', class: 'num' }, lines(cells.result)),
        el('td', { 'data-label': '결과' }, [badge(row.pass)]),
      ]));
    });

    const extraEl = document.getElementById('extra');
    extraEl.textContent = '';
    res.extras.forEach((x) => {
      extraEl.appendChild(el('li', { 'data-pass': String(x.pass) }, [
        badge(x.pass), ' ', el('strong', { text: x.name }), el('div', { class: 'small muted', text: x.detail }),
      ]));
    });
  }

  function showError(message) {
    const summaryEl = document.getElementById('summary');
    summaryEl.className = 'card banner fail';
    summaryEl.setAttribute('data-result', 'error');
    setChildren(summaryEl, [el('p', { class: 'banner-title', text: '✕ 검증을 실행하지 못했습니다' }), el('p', { text: message })]);
  }

  function start() {
    root.GC.data.loadAll().then(
      (data) => {
        try {
          render(run(data), data);
        } catch (e) {
          showError('검증 중 오류: ' + e.message);
        }
      },
      (err) => showError(root.GC.data.errorMessage(err))
    );
  }

  const api = { CONVERT_CASES: CONVERT_CASES, SCENARIO_CASE: SCENARIO_CASE, run: run };
  const GC = (root.GC = root.GC || {});
  GC.tests = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
  }
})(typeof window !== 'undefined' ? window : globalThis);
