/*
 * test.js — test.html에서 쓰는 검증 (CLAUDE.md "검증 기준" 표)
 *
 * run(data)는 화면과 상관없이 결과만 계산한다. render는 그 결과를 표로 그린다.
 * 먼저 js/dom.js, data.js, convert.js, scenario.js, grades.js, storage.js, judge.js, dept-search.js를 불러와야 한다.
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

  // ---------------------------------------------------------------------------
  // 2단계 점검: 내신 입력 계산(js/grades.js)과 이 기기 저장(js/storage.js)
  // ---------------------------------------------------------------------------
  const G = () => root.GC.grades;
  const ST = () => root.GC.storage;
  const f2 = (x) => C().fmt2(x);

  /** {'1-1': ['2.7', '30'], ...} → 학기 평균 입력 상태 */
  function avgState(entries) {
    const s = G().emptyState();
    Object.keys(entries).forEach((k) => {
      s.avg[k] = { avg: entries[k][0] || '', credits: entries[k][1] || '' };
    });
    return s;
  }

  /** {'1-1': [['국어', '4', '2'], ...]} → 과목별 입력 상태 */
  function subjectState(map) {
    const s = G().emptyState();
    s.mode = 'subject';
    Object.keys(map).forEach((k) => {
      s.subjects[k] = map[k].map((r) => ({ name: r[0], credits: r[1], grade: r[2] }));
    });
    return s;
  }

  /** localStorage 흉내 (테스트가 실제 저장값을 건드리지 않게) */
  function memoryStore() {
    const m = {};
    return {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null),
      setItem: (k, v) => {
        m[k] = String(v);
      },
      removeItem: (k) => {
        delete m[k];
      },
    };
  }

  const WEIGHTING_KO = { credits: '학점 가중', equal: '같은 비중', 'equal-partial': '같은 비중(학점 수 일부만 있음)' };
  const ROW_KO = { blank: '빈 줄', incomplete: '덜 채움', invalid: '잘못됨', ok: '정상' };
  const brief = (r) => '완료 ' + r.completedCount + '학기 · 누적 ' + f2(r.current) + ' · ' + WEIGHTING_KO[r.weighting];

  const STEP2_CASES = [
    {
      name: '학기 평균 2.7, 2.7 (학점 없음) → 완료 2학기, 누적 2.70, 같은 비중',
      run: () => {
        const r = G().summarize(avgState({ '1-1': ['2.7'], '1-2': ['2.7'] }));
        return { pass: r.completedCount === 2 && near(r.current, 2.7, EXACT) && r.weighting === 'equal', detail: brief(r) };
      },
    },
    {
      name: '학기 평균 2.0(30학점), 3.0(10학점) → 학점 가중 2.25',
      run: () => {
        const r = G().summarize(avgState({ '1-1': ['2.0', '30'], '1-2': ['3.0', '10'] }));
        return { pass: near(r.current, 2.25, EXACT) && r.weighting === 'credits', detail: brief(r) };
      },
    },
    {
      name: '학점 수를 한 학기에만 넣으면 → 같은 비중 2.50 + 안내',
      run: () => {
        const r = G().summarize(avgState({ '1-1': ['2.0', '30'], '1-2': ['3.0'] }));
        return { pass: near(r.current, 2.5, EXACT) && r.weighting === 'equal-partial', detail: brief(r) };
      },
    },
    {
      name: '과목별 1-1: 국어 4학점 2등급, 수학 4학점 1등급, 영어 3학점 3등급 → 1.91 (21÷11)',
      run: () => {
        const r = G().summarize(subjectState({ '1-1': [['국어', '4', '2'], ['수학', '4', '1'], ['영어', '3', '3']] }));
        const sem = r.semesters[0];
        return {
          pass: near(sem.avg, 21 / 11, EXACT) && sem.credits === 11 && f2(r.current) === '1.91',
          detail: '1-1 평균 ' + f2(sem.avg) + ' · ' + sem.credits + '학점',
        };
      },
    },
    {
      name: '과목별 2학기: 1-2에 4학점 1등급, 2학점 2등급 추가 → 누적 1.71 (29÷17, 전체 학점 가중)',
      run: () => {
        const r = G().summarize(subjectState({
          '1-1': [['국어', '4', '2'], ['수학', '4', '1'], ['영어', '3', '3']],
          '1-2': [['', '4', '1'], ['', '2', '2']],
        }));
        return { pass: r.completedCount === 2 && near(r.current, 29 / 17, EXACT) && r.weighting === 'credits', detail: brief(r) };
      },
    },
    {
      name: '잘못된 값 5.5·0.9·abc는 계산에서 빼고, "2,5"는 2.5로 읽음',
      run: () => {
        const r = G().summarize(avgState({ '1-1': ['5.5'], '1-2': ['0.9'], '2-1': ['abc'], '2-2': ['2,5'] }));
        return {
          pass: r.completedKeys.join() === '2-2' && near(r.current, 2.5, EXACT) && r.problems === 3,
          detail: '완료 ' + r.completedKeys.join(', ') + ' · 누적 ' + f2(r.current) + ' · 잘못된 값 ' + r.problems + '개',
        };
      },
    },
    {
      name: '1-1·2-1만 넣으면 → 완료 2학기, 1-2를 빈 학기로 알림',
      run: () => {
        const r = G().summarize(avgState({ '1-1': ['2'], '2-1': ['3'] }));
        return { pass: r.completedCount === 2 && r.gaps.join() === '1-2', detail: '완료 ' + r.completedCount + '학기 · 빈 학기 ' + r.gaps.join(', ') };
      },
    },
    {
      name: '과목 줄: 등급이 빠진 줄과 등급 6인 줄은 계산에서 뺌',
      run: () => {
        const r = G().summarize(subjectState({ '1-1': [['국어', '4', ''], ['', '4', '6'], ['수학', '4', '2']] }));
        const sem = r.semesters[0];
        const kinds = sem.rows.map((x) => x.status).join(', ');
        return {
          pass: kinds === 'incomplete, invalid, ok' && near(sem.avg, 2, EXACT) && r.incomplete === 1 && r.problems === 1,
          detail: '줄 상태: ' + sem.rows.map((x) => ROW_KO[x.status]).join(', ') + ' → 학기 평균 ' + f2(sem.avg),
        };
      },
    },
    {
      name: '저장값이 비었거나 망가져도 빈 입력으로 시작, 과목은 학기당 20개까지',
      run: () => {
        const empty = JSON.stringify(G().emptyState());
        const broken = [null, 'garbage', 42, { mode: 'x', avg: 5, subjects: { '1-1': 'abc' } }];
        const allEmpty = broken.every((x) => JSON.stringify(G().normalizeState(x)) === empty);
        const many = G().normalizeState({ subjects: { '1-1': new Array(30).fill({ credits: '4', grade: '1' }) } }).subjects['1-1'].length;
        return {
          pass: allEmpty && many === G().LIMITS.maxSubjects,
          detail: '망가진 값 ' + broken.length + '가지 → 빈 상태, 과목 30개 → ' + many + '개',
        };
      },
    },
    {
      name: '저장 → 불러오기 하면 입력값이 그대로 돌아옴',
      run: () => {
        const mem = memoryStore();
        const st = ST().create(() => mem);
        const state = subjectState({ '1-1': [['국어', '4', '2']] });
        state.avg['1-2'] = { avg: '2.35', credits: '30' };
        const saved = st.save('k', state);
        const back = st.load('k', null);
        return {
          pass: st.isAvailable() && saved && JSON.stringify(back) === JSON.stringify(state),
          detail: saved ? '저장 ' + JSON.stringify(state).length + '글자 → 똑같이 불러옴' : '저장 실패',
        };
      },
    },
    {
      name: '저장소가 막히거나(사생활 보호 모드·용량 부족) 값이 망가져도 멈추지 않음',
      run: () => {
        const blocked = ST().create(() => {
          throw new Error('SecurityError');
        });
        const full = ST().create(() => ({
          getItem: () => null,
          setItem: () => {
            throw new Error('QuotaExceededError');
          },
          removeItem: () => {},
        }));
        const mem = memoryStore();
        mem.setItem('k', '{망가진');
        const broken = ST().create(() => mem);
        const pass = blocked.isAvailable() === false && blocked.save('k', 1) === false && blocked.load('k', 'FB') === 'FB' &&
          blocked.remove('k') === false && full.isAvailable() === false && full.save('k', 1) === false && broken.load('k', 'FB') === 'FB';
        return { pass: pass, detail: '접근 차단·용량 부족·망가진 JSON 모두 오류 없이 "저장 안 됨"으로 처리' };
      },
    },
  ];

  // ---------------------------------------------------------------------------
  // 3단계 점검: 대학 판정(js/judge.js) — CLAUDE.md 3-5, 화면 구성 4
  // ---------------------------------------------------------------------------
  const JG = () => root.GC.judge;
  const LV_KO = (id) => (id ? JG().levelLabel(id) : '숨김');

  /** 3-5 학생부교과 규칙을 judge.js와 따로, if문으로 다시 적은 것 (서로 맞는지 비교용) */
  function gyogwaByHand(d) {
    if (d <= -0.2 + EPS) return 'safe';
    if (d <= 0 + EPS) return 'fit';
    if (d <= 0.25 + EPS) return 'reach';
    if (d <= 0.5 + EPS) return 'challenge';
    return null;
  }

  function allJudged(r) {
    return JG().LEVELS.reduce((list, l) => list.concat(r.levels[l.id]), []).concat(r.hidden);
  }

  function fieldMap(data) {
    const m = {};
    data.departments.categories.forEach((c) => {
      m[c.id] = c.field;
    });
    return m;
  }

  function sortedByCut(list) {
    return list.every((it, i) => i === 0 || list[i - 1].c <= it.c);
  }

  const STEP3_CASES = [
    {
      name: '학생부교과 경계(컷 2.00): 1.80 안정 · 1.81 적정 · 2.00 적정 · 2.01 소신 · 2.25 소신 · 2.26 도전 · 2.50 도전 · 2.51 숨김',
      run: () => {
        const xs = [1.8, 1.81, 2.0, 2.01, 2.25, 2.26, 2.5, 2.51];
        const expect = ['safe', 'fit', 'fit', 'reach', 'reach', 'challenge', 'challenge', null];
        const got = xs.map((x) => JG().classify(x, 2.0, 'gyogwa').level);
        return { pass: got.every((g, i) => g === expect[i]), detail: xs.map((x, i) => f2(x) + ' ' + LV_KO(got[i])).join(' · ') };
      },
    },
    {
      name: '학생부종합(참고) 경계(컷 2.00): 1.60 적정 · 1.61 소신 · 2.00 소신 · 2.30 도전 · 2.31 숨김',
      run: () => {
        const xs = [1.6, 1.61, 2.0, 2.3, 2.31];
        const expect = ['fit', 'reach', 'reach', 'challenge', null];
        const got = xs.map((x) => JG().classify(x, 2.0, 'jonghap').level);
        return { pass: got.every((g, i) => g === expect[i]), detail: xs.map((x, i) => f2(x) + ' ' + LV_KO(got[i])).join(' · ') };
      },
    },
    {
      name: '컷이 없으면(null) 판정에서 빼고 ‘등급 미공개’로 표시',
      run: () => {
        const r = JG().classify(3.0, null, 'gyogwa');
        return { pass: r.undisclosed === true && r.level === null && r.d === null, detail: '컷 null → 판정 없음, 등급 미공개' };
      },
    },
    {
      name: '차이 표시가 판정과 어긋나지 않음: 여유 0.1996 → 0.19(적정), 여유 0.20 → 0.20(안정), 부족 0.2501 → 0.26(도전)',
      run: () => {
        const cases = [[-0.1996, 'margin', 0.19], [1.8 - 2.0, 'margin', 0.2], [0.2501, 'short', 0.26], [0.25, 'short', 0.25], [0, 'margin', 0]];
        const got = cases.map((c) => JG().gap(c[0]));
        const pass = got.every((g, i) => g.kind === cases[i][1] && near(g.value, cases[i][2], EXACT));
        return { pass: pass, detail: got.map((g) => (g.kind === 'margin' ? '여유 ' : '부족 ') + g.value.toFixed(2)).join(' · ') };
      },
    },
    {
      name: '학과를 고르지 않으면 대학 대표값 = summary.gyogwa.median',
      run: (data) => {
        const items = allJudged(JG().judgeUniversities(data, 3.0, {}));
        const bad = items.filter((it) => it.basis !== 'summary' || it.c !== it.univ.summary.gyogwa.median);
        return {
          pass: items.length > 0 && bad.length === 0,
          detail: bad.length ? '다른 대학: ' + bad.map((it) => it.name).join(', ') : '판정한 대학 ' + items.length + '곳 모두 summary 중앙값을 그대로 씀',
        };
      },
    },
    {
      name: '교과전형이 없거나 교과 등급이 없는 대학은 판정하지 않고 따로 표시',
      run: (data) => {
        const r = JG().judgeUniversities(data, 3.0, {});
        const expected = data.universities.universities.filter((u) => !u.summary.gyogwa).map((u) => u.name);
        const got = r.undisclosed.map((it) => it.name);
        const reasonsOk = r.undisclosed.every((it) => it.reason === (it.univ.gyogwaName == null ? 'no-track' : 'undisclosed'));
        return {
          pass: got.join() === expected.join() && reasonsOk,
          detail: r.undisclosed.map((it) => it.name + '(' + (it.reason === 'no-track' ? '교과전형 없음' : '등급 미공개') + ')').join(', '),
        };
      },
    },
    {
      name: '중앙값 계산이 데이터의 summary 중앙값과 같은 방법 (계열 필터에서 씀)',
      run: (data) => {
        const basic = JG().median([1, 3, 2]) === 2 && JG().median([1, 2, 3, 4]) === 2.5 && JG().median([]) === null;
        const univs = data.universities.universities.filter((u) => u.summary.gyogwa);
        const bad = univs.filter((u) => !near(JG().median(u.depts.map((d) => d.g)), u.summary.gyogwa.median, 0.005));
        return {
          pass: basic && bad.length === 0,
          detail: bad.length ? '다른 대학: ' + bad.map((u) => u.name).join(', ')
            : '대학 ' + univs.length + '곳 모두 학과 컷의 중앙값 = summary 중앙값 (데이터는 소수 둘째 자리로 반올림)',
        };
      },
    },
    {
      name: '판정 묶음이 규칙(3-5)과 맞고, 묶음 안은 컷이 좋은 순, 빠지는 대학 없음',
      run: (data) => {
        const xs = [1.19, 1.5, 2.0, 2.5, 3.0, 3.3, 4.0, 5.0, 6.5];
        const n = data.universities.universities.length;
        const problems = [];
        xs.forEach((x) => {
          const r = JG().judgeUniversities(data, x, {});
          if (r.total !== n || r.shown + r.hidden.length + r.undisclosed.length !== n) problems.push('x ' + x + ': 대학 수가 맞지 않음');
          JG().LEVELS.forEach((l) => {
            const list = r.levels[l.id];
            if (!sortedByCut(list)) problems.push('x ' + x + ' ' + l.label + ': 정렬');
            list.forEach((it) => {
              if (gyogwaByHand(x - it.c) !== l.id) problems.push('x ' + x + ' ' + it.name + ': ' + l.label + '이 아님');
            });
          });
          r.hidden.forEach((it) => {
            if (gyogwaByHand(x - it.c) !== null) problems.push('x ' + x + ' ' + it.name + ': 숨기면 안 됨');
          });
        });
        return {
          pass: problems.length === 0,
          detail: problems.length ? problems.slice(0, 4).join(' / ') : '환산값 ' + xs.length + '가지 × 대학 ' + n + '곳 모두 규칙대로 묶임',
        };
      },
    },
    {
      name: '필터: 지역 · 대학 그룹 · 계열 (계열을 고르면 그 계열 학과들의 중앙값으로 판정)',
      run: (data) => {
        const U = data.universities.universities;
        const fm = fieldMap(data);
        const items = (o) => {
          const r = JG().judgeUniversities(data, 3.0, o);
          return { r: r, list: allJudged(r).concat(r.undisclosed) };
        };
        const seoul = items({ region: '서울' });
        const geo = items({ group: '지거국' });
        const geo2 = items({ region: '지방', group: '지거국' });
        const med = items({ field: '의약' });
        const medUnivs = U.filter((u) => u.depts.some((d) => fm[d.cat] === '의약'));
        const medOk = med.list.every((it) => {
          const cuts = it.univ.depts.filter((d) => fm[d.cat] === '의약').map((d) => d.g);
          const m = JG().median(cuts);
          return it.basis === 'field' && (m === null ? it.c === null : near(it.c, m, EXACT));
        });
        const opts = JG().filterOptions(data);
        const fixed = JG().normalizeFilters({ region: '서울', group: '지거국', field: '없는계열' }, opts);
        const pass = seoul.r.total === U.filter((u) => u.region === '서울').length && seoul.list.every((it) => it.region === '서울') &&
          geo.r.total === U.filter((u) => u.group === '지거국').length && geo2.r.total === geo.r.total &&
          med.r.total === medUnivs.length && medOk &&
          fixed.region === '서울' && fixed.group === '' && fixed.field === '';
        return {
          pass: pass,
          detail: '서울 ' + seoul.r.total + '곳 · 지거국 ' + geo.r.total + '곳 · 의약 계열 학과가 있는 대학 ' + med.r.total +
            '곳 · 서울+지거국처럼 맞지 않는 조합은 그룹을 ‘전체’로',
        };
      },
    },
    {
      name: '학과별 판정(카드를 펼쳤을 때): 학과마다 자기 컷으로 판정, 컷이 좋은 순, 등급 미공개 학과는 따로',
      run: (data) => {
        const fm = fieldMap(data);
        const univs = data.universities.universities;
        const problems = [];
        let deptTotal = 0;
        univs.forEach((u) => {
          const x = 2.5;
          const r = JG().judgeDepartments(data, u, x, {});
          deptTotal += r.judged.length + r.undisclosed.length;
          if (r.judged.length + r.undisclosed.length !== u.depts.length) problems.push(u.name + ': 학과 수');
          if (!sortedByCut(r.judged)) problems.push(u.name + ': 정렬');
          if (r.undisclosed.some((d) => u.depts[d.index].g != null)) problems.push(u.name + ': 미공개 아님');
          r.judged.forEach((d) => {
            if (gyogwaByHand(x - d.c) !== d.level) problems.push(u.name + ' ' + d.name + ': 판정');
          });
          const eng = JG().judgeDepartments(data, u, x, { field: '공학' });
          if (eng.judged.concat(eng.undisclosed).some((d) => fm[d.cat] !== '공학')) problems.push(u.name + ': 계열 필터');
        });
        return {
          pass: problems.length === 0,
          detail: problems.length ? problems.slice(0, 4).join(' / ') : '대학 ' + univs.length + '곳 · 모집단위 ' + deptTotal.toLocaleString('ko-KR') + '개 확인',
        };
      },
    },
    {
      name: '판정에 쓰는 환산값 = 화면에 보이는 값(소수 둘째 자리): 3.4104 → 3.41, 컷 3.41이면 적정 (check_model.py와 같음)',
      run: () => {
        const x = JG().judgeX(3.4104);
        const r = JG().classify(x, 3.41, 'gyogwa');
        return { pass: x === 3.41 && r.level === 'fit' && JG().judgeX(2.145) === 2.15, detail: '3.4104 → ' + x + ' · 컷 3.41 → ' + LV_KO(r.level) };
      },
    },
    {
      name: 'scripts/check_model.py 예시와 같음: [2.7, 2.7] 최대 도전 → 9등급 3.41, 컴퓨터·AI 학과 교과 적정 이상 앞 12개',
      run: (data) => {
        // check_model.py가 출력하는 목록 (대학, 학과, 70%컷, 판정)
        const expect = [
          ['강원대', 'AI융합학과', 3.41, 'fit'], ['경북대', '전자공학부(인공지능)', 3.42, 'fit'], ['덕성여대', '가상현실융합학과', 3.44, 'fit'],
          ['경북대', '컴퓨터학부(첨단컴퓨팅연구)', 3.49, 'fit'], ['강원대', '컴퓨터공학과', 3.65, 'safe'], ['영남대', '컴퓨터공학전공', 3.7, 'safe'],
          ['부산대', 'IT응용공학과', 3.74, 'safe'], ['동아대', '컴퓨터공학과', 3.75, 'safe'], ['동덕여대', '컴퓨터학전공', 3.84, 'safe'],
          ['부경대', '위성정보융합공학전공', 3.85, 'safe'], ['경상국립대', '소프트웨어공학과', 3.9, 'safe'], ['울산대', 'ICT융합학부', 4.0, 'safe'],
        ];
        const p = root.GC.scenario.project(SCENARIO_CASE.done, { mode: 'max' });
        const x = JG().judgeX(C().toNine(p.final, 5, data.conversion).nine);
        const rows = [];
        data.universities.universities.forEach((u) => {
          JG().judgeDepartments(data, u, x, {}).judged.forEach((d) => {
            if (d.cat === 'ai' && (d.level === 'safe' || d.level === 'fit')) rows.push([u.name, d.name, d.c, d.level]);
          });
        });
        rows.sort((a, b) => a[2] - b[2]); // 파이썬 sorted(key=컷)와 같은 안정 정렬
        const got = rows.slice(0, 12);
        return {
          pass: x === 3.41 && JSON.stringify(got) === JSON.stringify(expect),
          detail: '9등급 ' + x + ' → ' + got.slice(0, 4).map((r) => r[0] + ' ' + r[1] + ' ' + r[2] + ' ' + LV_KO(r[3])).join(', ') + ' … (' + got.length + '개 일치)',
        };
      },
    },
    {
      name: '검증표 예: 5등급 2.00 · 2학기 → 9등급 3.30으로 학생부교과 판정',
      run: (data) => {
        const x = JG().judgeX(C().toNine(2.0, 2, data.conversion).nine);
        const r = JG().judgeUniversities(data, x, {});
        const counts = JG().LEVELS.map((l) => l.label + ' ' + r.levels[l.id].length).join(' · ');
        return {
          pass: x === 3.3 && r.total === data.universities.universities.length,
          detail: '9등급 ' + f2(x) + ' → ' + counts + ' · 숨김 ' + r.hidden.length + ' · 판정 안 함 ' + r.undisclosed.length,
        };
      },
    },
  ];

  // ---------------------------------------------------------------------------
  // 4단계 점검: 학과 검색·선택(js/dept-search.js)과 학과별 판정(judge.js의 judgeUnits)
  // CLAUDE.md "화면 구성 1. 시작 화면", "4. 결과", 3-5
  // ---------------------------------------------------------------------------
  const DS = () => root.GC.deptSearch;
  const nz = (s) => DS().normalize(s);

  /** 모든 모집단위 [{u, d, univ, dept}] */
  function allUnits(data) {
    const list = [];
    data.universities.universities.forEach((univ, u) => {
      univ.depts.forEach((dept, d) => list.push({ u: u, d: d, univ: univ, dept: dept }));
    });
    return list;
  }

  function refsToNames(data, refs) {
    const U = data.universities.universities;
    return refs.map((r) => U[r.univIndex].depts[r.deptIndex].name);
  }

  function uniq(list) {
    return list.filter((x, i) => list.indexOf(x) === i);
  }

  function allUnitItems(r) {
    return JG().LEVELS.reduce((list, l) => list.concat(r.levels[l.id]), []).concat(r.hidden);
  }

  const STEP4_CASES = [
    {
      name: '줄임말(CLAUDE.md 예시): 컴공→컴퓨터, 전전→전기전자, 데사→데이터사이언스, 의대→의예',
      run: (data) => {
        const cases = [
          ['컴공', '컴퓨터', 'ai', '컴퓨터공학과'],
          ['전전', '전기전자', 'elec', '전기전자공학부'],
          ['데사', '데이터사이언스', 'data', '데이터사이언스학과'],
          ['의대', '의예', 'med', '의예과'],
        ];
        const bad = [];
        const out = cases.map((c) => {
          const r = DS().search(data, c[0]);
          const expanded = r.variants.some((v) => v.text === nz(c[1]));
          const catOk = r.categories.length > 0 && r.categories[0].id === c[2];
          const nameOk = r.names.some((n) => n.name === c[3]);
          if (!expanded || !catOk || !nameOk) bad.push(c[0]);
          return c[0] + '→' + c[1] + ' (분류 ' + (r.categories[0] ? r.categories[0].name : '없음') + ', 학과명 ' + r.names.length + '개)';
        });
        return { pass: bad.length === 0, detail: bad.length ? '안 맞음: ' + bad.join(', ') : out.join(' · ') };
      },
    },
    {
      name: '줄임말 뒤에 ‘과’·‘대’·‘학과’를 붙여도 찾음: 컴공과 → 컴퓨터, 사범대 → 교육, 간호학과 → 간호학부·간호대학도',
      run: (data) => {
        const a = DS().search(data, '컴공과');
        const b = DS().search(data, '사범대');
        const c = DS().search(data, '간호학과');
        const has = (r, name) => r.names.some((n) => n.name === name);
        const pass = a.variants.some((v) => v.text === nz('컴퓨터')) && has(a, '컴퓨터공학과') &&
          b.variants.some((v) => v.text === nz('교육')) && b.categories[0] && b.categories[0].id === 'edu' && has(b, '수학교육과') &&
          has(c, '간호학과') && has(c, '간호학부') && has(c, '간호대학');
        return {
          pass: pass,
          detail: '컴공과 → 학과명 ' + a.names.length + '개 · 사범대 → ' + (b.categories[0] ? b.categories[0].name : '분류 없음') + ', 학과명 ' + b.names.length + '개 · 간호학과 → ' + c.names.map((n) => n.name).join(', '),
        };
      },
    },
    {
      name: '검색 대상: 분류 이름 · 분류 키워드 · 실제 학과명',
      run: (data) => {
        // 분류 이름: 분류마다 자기 이름 그대로 찾으면 그 분류가 맨 위(이름과 똑같음), 이름 일부(의료기사)로도 찾음
        const cats = DS().browse(data);
        const badName = cats.filter((c) => {
          const top = DS().search(data, c.name).categories[0];
          return !top || top.id !== c.id || top.rank !== 0 || top.by !== 'name';
        }).map((c) => c.name);
        const part = DS().search(data, '의료기사').categories.some((c) => c.id === 'health');
        const byKeyword = DS().search(data, '보험수리');
        const byDept = DS().search(data, '문헌정보학과');
        const kw = byKeyword.categories.filter((c) => c.id === 'data')[0];
        const pass = badName.length === 0 && part && kw && kw.by === 'keyword' && byDept.names[0] && byDept.names[0].name === '문헌정보학과';
        return {
          pass: !!pass,
          detail: badName.length ? '이름으로 안 찾아지는 분류: ' + badName.join(', ')
            : '분류 ' + cats.length + '개 모두 이름으로 찾음(‘컴퓨터·소프트웨어·AI’ 등), ‘의료기사’ → ' + (part ? '보건·의료기사' : '없음') +
              ' · ‘보험수리’ → ' + (kw ? kw.name + '(키워드)' : '없음') + ' · ‘문헌정보학과’ → 학과명 ' + (byDept.names[0] ? byDept.names[0].name : '없음'),
        };
      },
    },
    {
      name: '결과는 ‘분류’와 ‘학과명’으로 나뉘고, 학과명은 모두 departments.json의 이름이며 검색어(또는 풀어 쓴 말)를 품고 있음',
      run: (data) => {
        const names = new Set((data.departments.departments || []).map((n) => n.name));
        const queries = ['컴공', '경영', '간호', '의대', '화학', 'AI', '교육', '사범대', '국문', '데이터', '로봇', '건축'];
        const problems = [];
        let total = 0;
        queries.forEach((q) => {
          const r = DS().search(data, q);
          total += r.names.length;
          if (!Array.isArray(r.categories) || !Array.isArray(r.names)) problems.push(q + ': 형식');
          if (uniq(r.names.map((n) => n.name)).length !== r.names.length) problems.push(q + ': 학과명 중복');
          if (uniq(r.categories.map((c) => c.id)).length !== r.categories.length) problems.push(q + ': 분류 중복');
          r.categories.forEach((c) => {
            if (!(c.units > 0)) problems.push(q + ': 학과 없는 분류 ' + c.name);
          });
          r.names.forEach((n) => {
            if (!names.has(n.name)) problems.push(q + ': 없는 학과명 ' + n.name);
            if (!r.variants.some((v) => nz(n.name).indexOf(v.text) >= 0)) problems.push(q + ': 검색어가 없는 학과명 ' + n.name);
          });
        });
        const empty = DS().search(data, '');
        if (empty.categories.length || empty.names.length) problems.push('빈 검색어에 결과');
        return {
          pass: problems.length === 0,
          detail: problems.length ? problems.slice(0, 4).join(' / ') : '검색어 ' + queries.length + '개 · 학과명 결과 ' + total + '개 모두 확인 (빈 검색어는 결과 없음 → 화면에서 분류 전체를 보여 줌)',
        };
      },
    },
    {
      name: '줄임말이 낱말 가운데 걸린 학과는 빼고 찾음: 기공 ↛ 전기공학과, 수교 ↛ 특수교육과, 자전 ↛ 전자전기공학과 / AI → AI융합학과·컴퓨터·AI학부',
      run: (data) => {
        const has = (q, name) => DS().search(data, q).names.some((n) => n.name === name);
        const checks = [
          ['기공', '전기공학과', false], ['기공', '기계공학과', true],
          ['수교', '특수교육과', false], ['수교', '수학교육과', true],
          ['자전', '전자전기공학과', false], ['자전', '자유전공학부', true],
          ['AI', 'AI융합학과', true], ['AI', '컴퓨터·AI학부', true], ['AI', '인공지능학과', true],
        ];
        const bad = checks.filter((c) => has(c[0], c[1]) !== c[2]);
        return {
          pass: bad.length === 0,
          detail: bad.length ? '안 맞음: ' + bad.map((c) => c[0] + '→' + c[1]).join(', ')
            : checks.map((c) => c[0] + (c[2] ? ' → ' : ' ↛ ') + c[1]).join(' · '),
        };
      },
    },
    {
      name: '분류는 이름·키워드의 낱말 첫머리에서만 맞춤: ‘자유전공’에 생명 분류(키워드 ‘유전’)가, ‘유전’에 자유전공 분류가 딸려 나오지 않음',
      run: (data) => {
        const ids = (q) => DS().search(data, q).categories.map((c) => c.id);
        const lib = ids('자유전공');
        const gene = ids('유전');
        const pass = lib.indexOf('liberal') === 0 && lib.indexOf('bio') < 0 && gene.indexOf('bio') === 0 && gene.indexOf('liberal') < 0;
        const names = (list) => list.map((id) => DS().browse(data).filter((c) => c.id === id).map((c) => c.name)[0] || id).join(', ');
        return { pass: pass, detail: '자유전공 → ' + names(lib) + ' · 유전 → ' + names(gene) };
      },
    },
    {
      name: '분류를 고르면 그 분류 전체: 분류마다 비교할 학과 = universities.json에서 그 분류인 학과 전부',
      run: (data) => {
        const units = allUnits(data);
        const cats = DS().browse(data);
        const bad = [];
        cats.forEach((c) => {
          const refs = DS().unitsFor(data, [{ type: 'cat', id: c.id }]);
          const expect = units.filter((x) => x.dept.cat === c.id).length;
          const U = data.universities.universities;
          if (refs.length !== expect || refs.some((r) => U[r.univIndex].depts[r.deptIndex].cat !== c.id)) bad.push(c.name);
        });
        const n = cats.reduce((s, c) => s + c.units, 0);
        // 학과가 하나도 없는 분류(기타)만 목록에서 빠져야 한다
        const empty = data.departments.categories.filter((c) => !units.some((x) => x.dept.cat === c.id)).map((c) => c.name);
        const listed = cats.length + empty.length === data.departments.categories.length;
        return {
          pass: bad.length === 0 && n === units.length && listed,
          detail: bad.length ? '안 맞는 분류: ' + bad.join(', ')
            : '분류 ' + cats.length + '개' + (empty.length ? '(학과가 없는 ‘' + empty.join('’, ‘') + '’ 빼고)' : '') +
              ' · 학과 ' + n.toLocaleString('ko-KR') + '개 (전체 모집단위와 같음)',
        };
      },
    },
    {
      name: '학과명을 고르면 그 이름이 들어간 학과만 (이름 첫머리·괄호·띄어쓰기 뒤에서 시작)',
      run: (data) => {
        const names = (n) => uniq(refsToNames(data, DS().unitsFor(data, [{ type: 'name', name: n }])));
        const biz = names('경영학과');
        const pharm = names('약학과');
        const chem = names('화학과');
        const ok = biz.indexOf('경영학과(글로벌테크노경영)') >= 0 && biz.indexOf('Hospitality경영학과') >= 0 &&
          biz.indexOf('글로벌경영학과') < 0 && biz.indexOf('기술경영학과') < 0 &&
          pharm.indexOf('약학과(6년제)') >= 0 && pharm.indexOf('혁신신약학과') < 0 && pharm.indexOf('한약학과') < 0 &&
          chem.indexOf('역사문화학과') < 0 && chem.indexOf('응용화학과') < 0;
        // 학과명 1,110개 모두: 이름이 똑같은 학과는 빠짐없이, 들어간 학과는 모두 그 이름을 품고 있음
        const units = allUnits(data);
        const bad = [];
        (data.departments.departments || []).forEach((n) => {
          const refs = DS().unitsFor(data, [{ type: 'name', name: n.name }]);
          const got = refsToNames(data, refs);
          const exact = units.filter((x) => x.dept.name === n.name).length;
          if (got.filter((g) => g === n.name).length !== exact || got.some((g) => nz(g).indexOf(nz(n.name)) < 0)) bad.push(n.name);
        });
        return {
          pass: ok && bad.length === 0,
          detail: bad.length ? '안 맞는 학과명: ' + bad.slice(0, 5).join(', ')
            : '경영학과 → ' + biz.join(', ') + ' · 약학과 → ' + pharm.join(', ') + ' · 화학과 → ' + chem.join(', ') +
              ' · 학과명 ' + (data.departments.departments || []).length.toLocaleString('ko-KR') + '개 모두 확인',
        };
      },
    },
    {
      name: '여러 개를 고르면 합쳐서 비교, 겹치는 학과는 한 번만 (컴퓨터 분류 + 컴퓨터공학과 + 경영학과)',
      run: (data) => {
        const items = [{ type: 'cat', id: 'ai' }, { type: 'name', name: '컴퓨터공학과' }, { type: 'name', name: '경영학과' }];
        const key = (r) => r.univIndex + '/' + r.deptIndex;
        const each = items.map((it) => DS().unitsFor(data, [it]).map(key));
        const union = uniq([].concat.apply([], each));
        const refs = DS().unitsFor(data, items).map(key);
        const info = DS().selectionInfo(data, items);
        const pass = refs.length === union.length && uniq(refs).length === refs.length && union.every((k) => refs.indexOf(k) >= 0) && info.units === refs.length;
        return { pass: pass, detail: each.map((e) => e.length).join(' + ') + ' → 겹침 빼고 ' + refs.length + '개 (대학 ' + info.univs + '곳)' };
      },
    },
    {
      name: '학과별 판정: 고른 학과마다 자기 70%컷으로 3-5 규칙대로, 묶음 안은 컷이 좋은 순, 빠지는 학과 없음',
      run: (data) => {
        const items = [{ type: 'cat', id: 'ai' }, { type: 'cat', id: 'med' }, { type: 'name', name: '경영학과' }, { type: 'cat', id: 'nurse' }];
        const refs = DS().unitsFor(data, items);
        const xs = [1.19, 2.0, 2.5, 3.3, 4.0, 5.5];
        const problems = [];
        xs.forEach((x) => {
          const r = JG().judgeUnits(data, refs, x, {});
          if (r.total !== refs.length || r.shown + r.hidden.length + r.undisclosed.length !== refs.length) problems.push('x ' + x + ': 학과 수');
          JG().LEVELS.forEach((l) => {
            const list = r.levels[l.id];
            if (!sortedByCut(list)) problems.push('x ' + x + ' ' + l.label + ': 정렬');
            list.forEach((it) => {
              if (it.c !== it.dept.g || gyogwaByHand(x - it.c) !== l.id) problems.push('x ' + x + ' ' + it.univName + ' ' + it.name);
            });
          });
          r.hidden.forEach((it) => {
            if (gyogwaByHand(x - it.c) !== null) problems.push('x ' + x + ' ' + it.name + ': 숨기면 안 됨');
          });
          r.undisclosed.forEach((it) => {
            const reason = it.univ.gyogwaName == null ? 'no-track' : 'undisclosed';
            if (it.dept.g != null || it.reason !== reason) problems.push('x ' + x + ' ' + it.univName + ' ' + it.name + ': 미공개');
          });
        });
        return {
          pass: problems.length === 0,
          detail: problems.length ? problems.slice(0, 4).join(' / ') : '고른 학과 ' + refs.length + '개 × 환산값 ' + xs.length + '가지 모두 규칙대로 (서울대처럼 교과전형이 없는 대학은 ‘교과전형 없음’)',
        };
      },
    },
    {
      name: '학과별 판정에도 필터 적용: 지역 · 대학 그룹 · 계열',
      run: (data) => {
        const fm = fieldMap(data);
        const refs = DS().unitsFor(data, [{ type: 'cat', id: 'ai' }, { type: 'name', name: '경영학과' }]);
        const U = data.universities.universities;
        const count = (pred) => refs.filter((r) => pred(U[r.univIndex], U[r.univIndex].depts[r.deptIndex])).length;
        const all = (r) => allUnitItems(r).concat(r.undisclosed);
        const seoul = JG().judgeUnits(data, refs, 3.0, { region: '서울' });
        const sky = JG().judgeUnits(data, refs, 3.0, { group: 'SKY' });
        const eng = JG().judgeUnits(data, refs, 3.0, { field: '공학' });
        const pass = seoul.total === count((u) => u.region === '서울') && all(seoul).every((it) => it.region === '서울') &&
          sky.total === count((u) => u.group === 'SKY') && all(sky).every((it) => it.group === 'SKY') &&
          eng.total === count((u, d) => fm[d.cat] === '공학') && all(eng).every((it) => it.field === '공학');
        return { pass: pass, detail: '컴퓨터 분류 + 경영학과 ' + refs.length + '개 → 서울 ' + seoul.total + ' · SKY ' + sky.total + ' · 공학 계열 ' + eng.total };
      },
    },
    {
      name: '저장된 학과 선택값이 망가졌거나 없는 학과면 빼고 시작, 10개까지',
      run: (data) => {
        const norm = (x) => DS().normalizeSelection(x, data);
        const a = norm({ mode: 'pick', items: [{ type: 'cat', id: 'ai' }, { type: 'cat', id: 'ai' }, { type: 'cat', id: 'other' }, { type: 'name', name: '없는학과' }, { type: 'name', name: '경영학과' }, null, 'x', { type: 'cat' }] });
        const broken = [null, 'garbage', 42, [], { items: 'x' }].map(norm);
        const none = norm({ mode: 'none', items: [] });
        const many = norm({ items: DS().browse(data).map((c) => ({ type: 'cat', id: c.id })) });
        const pass = JSON.stringify(a.items) === JSON.stringify([{ type: 'cat', id: 'ai' }, { type: 'name', name: '경영학과' }]) && a.mode === 'pick' &&
          broken.every((b) => b.mode === 'start' && b.items.length === 0) && none.mode === 'none' &&
          many.items.length === DS().MAX_ITEMS;
        return { pass: pass, detail: '항목 8개 중 쓸 수 있는 2개만 남김 · 망가진 값 ' + broken.length + '가지 → 처음 상태 · 분류 ' + DS().browse(data).length + '개 → ' + many.items.length + '개' };
      },
    },
    {
      name: '학과 분류 데이터: ‘…문화학과’는 물리·화학 분류가 아니고, 의예 분류에는 의대(의예과·의학과·의학부)만',
      run: (data) => {
        const units = allUnits(data);
        const sci = units.filter((x) => x.dept.cat === 'natsci' && x.dept.name.indexOf('문화') >= 0).map((x) => x.dept.name);
        const med = units.filter((x) => x.dept.cat === 'med');
        const notMed = med.filter((x) => !/^의(예|학)/.test(x.dept.name)).map((x) => x.dept.name);
        return {
          pass: sci.length === 0 && notMed.length === 0 && med.length > 0,
          detail: sci.length || notMed.length ? '잘못 분류: ' + uniq(sci.concat(notMed)).join(', ')
            : '의예 분류 ' + med.length + '개: ' + uniq(med.map((x) => x.dept.name)).join(', '),
        };
      },
    },
    {
      name: '검증표 예: 5등급 2.00 · 2학기(9등급 3.30)로 컴퓨터·소프트웨어·AI 분류를 고르면',
      run: (data) => {
        const x = JG().judgeX(C().toNine(2.0, 2, data.conversion).nine);
        const refs = DS().unitsFor(data, [{ type: 'cat', id: 'ai' }]);
        const r = JG().judgeUnits(data, refs, x, {});
        const counts = JG().LEVELS.map((l) => l.label + ' ' + r.levels[l.id].length).join(' · ');
        return {
          pass: x === 3.3 && r.total === refs.length && r.shown > 0,
          detail: '학과 ' + r.total + '개(대학 ' + r.univCount + '곳) → ' + counts + ' · 숨김 ' + r.hidden.length + ' · 판정 안 함 ' + r.undisclosed.length,
        };
      },
    },
  ];

  /** 점검 목록 실행 (각 점검은 data를 받아도 되고 안 받아도 된다) */
  function runCases(cases, data) {
    return cases.map((c) => {
      try {
        const r = c.run(data);
        return { name: c.name, pass: !!r.pass, detail: r.detail };
      } catch (e) {
        return { name: c.name, pass: false, detail: '점검 중 오류: ' + e.message };
      }
    });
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
    const step2 = runCases(STEP2_CASES, data);
    const step3 = runCases(STEP3_CASES, data);
    const step4 = runCases(STEP4_CASES, data);
    const passed = rows.filter((r) => r.pass).length;
    const extraPassed = extras.filter((x) => x.pass).length;
    const step2Passed = step2.filter((x) => x.pass).length;
    const step3Passed = step3.filter((x) => x.pass).length;
    const step4Passed = step4.filter((x) => x.pass).length;
    return {
      rows: rows,
      extras: extras,
      step2: step2,
      step3: step3,
      step4: step4,
      passed: passed,
      total: rows.length,
      extraPassed: extraPassed,
      extraTotal: extras.length,
      step2Passed: step2Passed,
      step2Total: step2.length,
      step3Passed: step3Passed,
      step3Total: step3.length,
      step4Passed: step4Passed,
      step4Total: step4.length,
      allPass: passed === rows.length && extraPassed === extras.length && step2Passed === step2.length &&
        step3Passed === step3.length && step4Passed === step4.length,
    };
  }

  // ---------------------------------------------------------------------------
  // 화면 (js/dom.js의 도우미를 쓴다)
  // ---------------------------------------------------------------------------
  function el(tag, attrs, children) {
    return root.GC.dom.el(tag, attrs, children);
  }

  function setChildren(node, children) {
    root.GC.dom.setChildren(node, children);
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
    summaryEl.setAttribute('data-step2', res.step2Passed + '/' + res.step2Total);
    summaryEl.setAttribute('data-step3', res.step3Passed + '/' + res.step3Total);
    summaryEl.setAttribute('data-step4', res.step4Passed + '/' + res.step4Total);
    setChildren(summaryEl, [
      el('p', {
        class: 'banner-title',
        text: (res.allPass ? '✓ ' : '✕ ') + '검증표 ' + res.passed + '/' + res.total + ' 통과 · 추가 점검 ' +
          res.extraPassed + '/' + res.extraTotal + ' 통과 · 2단계 점검 ' + res.step2Passed + '/' + res.step2Total + ' 통과 · 3단계 점검 ' +
          res.step3Passed + '/' + res.step3Total + ' 통과 · 4단계 점검 ' + res.step4Passed + '/' + res.step4Total + ' 통과',
      }),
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

    const checkItem = (x) => el('li', { 'data-pass': String(x.pass) }, [
      badge(x.pass), ' ', el('strong', { text: x.name }), el('div', { class: 'small muted', text: x.detail }),
    ]);
    setChildren(document.getElementById('extra'), res.extras.map(checkItem));
    setChildren(document.getElementById('step2'), res.step2.map(checkItem));
    setChildren(document.getElementById('step3'), res.step3.map(checkItem));
    setChildren(document.getElementById('step4'), res.step4.map(checkItem));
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

  const api = {
    CONVERT_CASES: CONVERT_CASES, SCENARIO_CASE: SCENARIO_CASE,
    STEP2_CASES: STEP2_CASES, STEP3_CASES: STEP3_CASES, STEP4_CASES: STEP4_CASES, run: run,
  };
  const GC = (root.GC = root.GC || {});
  GC.tests = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
  }
})(typeof window !== 'undefined' ? window : globalThis);
