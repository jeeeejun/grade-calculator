/*
 * test.js — test.html에서 쓰는 검증 (CLAUDE.md "검증 기준" 표)
 *
 * run(data)는 화면과 상관없이 결과만 계산한다. render는 그 결과를 표로 그린다.
 * 먼저 js/dom.js, data.js, convert.js, scenario.js, grades.js, storage.js, judge.js, plan.js, dept-search.js, ui-scenario.js를 불러와야 한다.
 * (6단계 점검은 화면 코드 ui-scenario.js를 페이지에 붙이지 않고 만들어 보므로 브라우저에서만 돈다)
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
    let noted = 0;
    let odd = 0;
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
        // 전형별 비고는 값이 있는 칸에만, 이례적 입결(odd)은 모두 설명이 있어야 한다
        const notes = d.notes || {};
        Object.keys(notes).forEach((k) => {
          noted++;
          if (['g', 'j', 'j2'].indexOf(k) < 0 || d[k] == null || !notes[k]) problems.push(u.name + ' ' + d.name + ': 비고 칸 잘못됨 ' + k);
        });
        (d.odd || []).forEach((k) => {
          odd++;
          if (!notes[k]) problems.push(u.name + ' ' + d.name + ': 이례적 입결(' + k + ')에 설명 없음');
        });
      });
      // 대학 대표값은 이례적 입결까지 모든 학과 값으로 (값을 빼지 않는다)
      [['gyogwa', 'g'], ['jonghap', 'j'], ['jonghap2', 'j2']].forEach((p) => {
        const n = u.depts.filter((d) => d[p[1]] != null).length;
        const s = u.summary ? u.summary[p[0]] : null;
        if ((s ? s.n : 0) !== n) problems.push(u.name + ' ' + p[0] + ' 대표값 학과 수 ' + (s ? s.n : 0) + ' ≠ ' + n);
      });
    });
    const head = '대학 ' + univs.length + '개 · 모집단위 ' + units.toLocaleString('ko-KR') + '개 · 비고 ' + noted + '개(이례적 입결 ' + odd + '개)';
    return {
      name: '대학 데이터',
      pass: problems.length === 0,
      detail: problems.length
        ? head + ' — ' + problems.slice(0, 5).join(' / ') + (problems.length > 5 ? ' 외 ' + (problems.length - 5) + '건' : '')
        : head + ': 대학 id 중복 없음, 대학 안 학과명 중복 없음, 70%컷 모두 1~9, 학과 분류 모두 있음, 비고는 값이 있는 칸에만, 이례적 입결은 모두 설명 있음, 대표값은 모든 학과 값으로.',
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

  /**
   * 교과 탭에서 이 대학이 읽는 칸: 교과전형이 없고 두 번째 종합 전형이 있으면(서울대 지역균형) 그 칸을 교과 대용으로 쓴다.
   * judge.js와 따로, 데이터만 보고 다시 적은 것(서로 맞는지 비교용)
   */
  function gyogwaCut(u, d) {
    return u.gyogwaName == null && u.jonghap2Name ? d.j2 : d.g;
  }
  function gyogwaSummary(u) {
    return u.gyogwaName == null && u.jonghap2Name ? u.summary.jonghap2 : u.summary.gyogwa;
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
      name: '학과를 고르지 않으면 대학 대표값 = summary.gyogwa.median (교과전형이 없는 서울대는 지역균형 summary.jonghap2.median)',
      run: (data) => {
        const items = allJudged(JG().judgeUniversities(data, 3.0, {}));
        const bad = items.filter((it) => it.basis !== 'summary' || it.c !== gyogwaSummary(it.univ).median);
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
        const expected = data.universities.universities.filter((u) => !gyogwaSummary(u)).map((u) => u.name);
        const got = r.undisclosed.map((it) => it.name);
        const reasonsOk = r.undisclosed.every((it) => it.reason === (it.univ.gyogwaName == null && !it.univ.jonghap2Name ? 'no-track' : 'undisclosed'));
        // 서울대: 교과전형이 없어 지역균형 컷을 교과 대용으로 판정하고, 그렇다고 표시(substitute)
        const snu = allJudged(r).filter((it) => it.name === '서울대')[0];
        const snuOk = !!snu && snu.substitute === true && snu.c === snu.univ.summary.jonghap2.median &&
          allJudged(r).filter((it) => it.name !== '서울대').every((it) => it.substitute === false);
        return {
          pass: got.join() === expected.join() && reasonsOk && snuOk,
          detail: '판정 안 함: ' + r.undisclosed.map((it) => it.name + '(' + (it.reason === 'no-track' ? '교과전형 없음' : '등급 미공개') + ')').join(', ') +
            ' · 서울대는 지역균형 컷 ' + (snu ? f2(snu.c) : '없음') + '으로 판정(교과 대용)',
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
          const cuts = it.univ.depts.filter((d) => fm[d.cat] === '의약').map((d) => gyogwaCut(it.univ, d));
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
    {
      name: '원자료 대조로 고치거나 채운 값(docs/research.md 5-1): 홍익대 건축학전공 교과 2.60, 영남대 환경공학과 교과 4.47, ' +
        '강원대 분자생명과학과 교과 3.92, 충남대 7개 학과 종합(일반 유형), 부산대 정보컴퓨터공학부(인공지능) 종합 6.48',
      run: (data) => {
        const find = (id, name) => {
          const u = data.universities.universities.find((x) => x.id === id);
          return u ? u.depts.find((d) => d.name === name) : null;
        };
        const expect = [
          ['hongik', '건축학전공', 'g', 2.6], ['yu', '환경공학과', 'g', 4.47], ['kangwon', '분자생명과학과', 'g', 3.92],
          ['cnu', '간호학과', 'j', 2.6], ['cnu', '신소재공학과', 'j', 3.05], ['cnu', '기계공학부', 'j', 3.07],
          ['cnu', '반도체융합학과', 'j', 3.39], ['cnu', '행정학부', 'j', 3.26], ['cnu', '컴퓨터인공지능학부', 'j', 3.16],
          ['cnu', '정보통신융합학부', 'j', 3.57], ['pusan', '정보컴퓨터공학부(인공지능)', 'j', 6.48],
        ];
        const wrong = expect.filter((e) => {
          const d = find(e[0], e[1]);
          return !d || d[e[2]] !== e[3];
        });
        return {
          pass: wrong.length === 0,
          detail: wrong.length ? '다름: ' + wrong.map((e) => e[0] + ' ' + e[1] + ' ' + e[2]).join(', ') : expect.length + '개 모두 출처 값과 같음',
        };
      },
    },
    {
      name: '이례적 입결 후보(의약계열인데 같은 대학·같은 전형 중앙값보다 나쁘거나, 어느 학과든 중앙값보다 3등급 이상 나쁜 값)는 ' +
        '모두 출처로 확인해 표시돼 있다 (build_data.py와 같은 기준)',
      run: (data) => {
        const MED = ['med', 'dent', 'kmed', 'vet', 'pharm'];
        const found = [];
        data.universities.universities.forEach((u) => {
          ['g', 'j', 'j2'].forEach((k) => {
            const vals = u.depts.map((d) => d[k]).filter((v) => v != null);
            if (vals.length < 5) return;
            const m = JG().median(vals);
            u.depts.forEach((d) => {
              const v = d[k];
              if (v == null || !((MED.indexOf(d.cat) >= 0 && v > m) || v - m >= 3 - 1e-9)) return;
              found.push({ name: u.name + ' ' + d.name + ' ' + k + ' ' + f2(v), marked: (d.odd || []).indexOf(k) >= 0 });
            });
          });
        });
        const open = found.filter((x) => !x.marked);
        return {
          pass: found.length > 0 && open.length === 0,
          detail: '후보 ' + found.length + '개: ' + found.map((x) => x.name + (x.marked ? '' : '(표시 없음)')).join(' · '),
        };
      },
    },
    {
      name: '이례적 입결(연세대 약학과 교과 1.78): 값은 그대로 3-5 규칙으로 판정하고 판정 항목에 경고·비고가 붙는다. 그 칸만 경고하고 대학 대표값에서도 빼지 않는다',
      run: (data) => {
        const U = data.universities.universities;
        const ui = U.findIndex((u) => u.id === 'yonsei');
        const di = ui < 0 ? -1 : U[ui].depts.findIndex((d) => d.name === '약학과');
        if (di < 0) return { pass: false, detail: '연세대 약학과가 데이터에 없음' };
        const ref = [{ univIndex: ui, deptIndex: di }];
        const x = 1.9;
        const expect = JG().classify(x, 1.78, 'gyogwa').level;
        const g = allUnitItems(JG().judgeUnits(data, ref, x, {}))[0];
        const row = JG().judgeDepartments(data, U[ui], x, {}).judged.find((d) => d.index === di);
        const j = allUnitItems(JG().judgeUnits(data, ref, x, { track: 'jonghap' }))[0];
        const s = U[ui].summary.gyogwa;
        const n = U[ui].depts.filter((d) => d.g != null).length;
        const pass = !!g && g.c === 1.78 && g.level === expect && g.odd === true && !!g.deptNote
          && !!row && row.odd === true && row.level === expect && row.deptNote === g.deptNote
          && !!j && j.odd === false && j.deptNote === null
          && s.n === n && s.max >= 1.78;
        return {
          pass: pass,
          detail: 'x ' + f2(x) + ' → 교과 ' + (g ? f2(g.c) + ' ' + LV_KO(g.level) + ', 경고 ' + (g.odd ? '있음' : '없음') : '없음') +
            ' · 종합 칸 경고 ' + (j && j.odd ? '있음' : '없음') + ' · 대표값 학과 ' + s.n + '/' + n + '개',
        };
      },
    },
    {
      name: '이례적 입결 종합 칸도 일반고 기준으로 판정: 서울시립대 교통공학과·부산대 정보컴퓨터공학부(인공지능) 종합은 같은 학과 교과 컷으로 판정하고, 이례적 입결 경고와 원래 컷은 그대로 남김',
      run: (data) => {
        const U = data.universities.universities;
        const refOf = (id, name) => {
          const ui = U.findIndex((u) => u.id === id);
          const di = ui < 0 ? -1 : U[ui].depts.findIndex((d) => d.name === name);
          return di < 0 ? null : { univIndex: ui, deptIndex: di };
        };
        const refs = [refOf('uos', '교통공학과'), refOf('pusan', '정보컴퓨터공학부(인공지능)')];
        if (refs.some((r) => !r)) return { pass: false, detail: '학과가 데이터에 없음' };
        const odd = allUnitItems(JG().judgeUnits(data, refs, 2.93, { track: 'jonghap' }));
        const pass = odd.length === 2 && odd.every((it) => it.odd && !!it.deptNote && it.capped && it.c === it.dept.g && it.cRaw === it.dept.j && it.cRaw > 6);
        return {
          pass: pass,
          detail: odd.map((it) => it.univName + ' ' + it.name + ' 종합 ' + f2(it.cRaw) + ' → 판정 컷 ' + f2(it.c) + (it.odd ? ' (이례적 입결 경고 유지)' : '')).join(' · '),
        };
      },
    },
    {
      name: '올1 판정값: 5등급 1.00을 n학기 받았을 때의 x — 2·3·5학기는 검증표 1.41·1.26·1.19와 같고, 학기가 늘수록 같거나 좋아짐',
      run: (data) => {
        const conv = data.conversion;
        const xs = [1, 2, 3, 4, 5].map((n) => JG().topX(conv, n));
        const table = { 2: 1.41, 3: 1.26, 5: 1.19 }; // CLAUDE.md 검증표 (1.000의 2·3·5학기)
        const okTable = Object.keys(table).every((n) => near(xs[n - 1], table[n], 0.02));
        const mono = xs.every((v, i) => i === 0 || v <= xs[i - 1]);
        return { pass: okTable && mono, detail: xs.map((v, i) => (i + 1) + '학기 ' + f2(v)).join(' · ') };
      },
    },
    {
      name: '올1 표시: 컷이 5학기 올1보다 좋으면 ‘올1 영역’, 올1 학생이 남은 학기도 올1이면 닿는 컷은 ‘올1 유지’, 그 밖은 표시 없음 (판정 묶음은 3-5 그대로)',
      run: (data) => {
        const conv = data.conversion;
        const top5 = JG().topX(conv, 5);
        const t2 = JG().topInfo(1.0, 2, conv); // 2학기 올1
        const x2 = t2.topN;
        const n2 = JG().topInfo(1.5, 2, conv); // 올1 아님
        const x15 = JG().judgeX(C().toNine(1.5, 2, conv).nine);
        const t5 = JG().topInfo(1.0, 5, conv); // 5학기 올1
        const cases = [
          [1.0, x2, t2, 'beyond'], [top5 - 0.01, x2, t2, 'beyond'], [top5, x2, t2, 'keep'], [x2 - 0.01, x2, t2, 'keep'],
          [x2, x2, t2, null], [x2 + 0.1, x2, t2, null],
          [1.0, x15, n2, 'beyond'], [top5, x15, n2, null],
          [top5 - 0.01, top5, t5, 'beyond'], [top5, top5, t5, null], [null, x2, t2, null],
        ];
        const bad = cases.filter((c) => JG().topKind(c[0], c[1], c[2]) !== c[3]);
        const lv = JG().classify(x2, 1.0, 'gyogwa').level; // 올1 영역 컷도 판정은 규칙대로 (2학기 올1 1.41 vs 1.00 → 도전)
        let nb = 0;
        data.universities.universities.forEach((u) => u.depts.forEach((d) => {
          if (JG().topKind(d.g, 9, t5) === 'beyond') nb++;
        }));
        return {
          // 올1은 평균이 정확히 1.00일 때만 (1.01은 올1이 아님)
          pass: bad.length === 0 && lv === 'challenge' && t2.top && !n2.top && t5.top && !JG().topInfo(1.01, 2, conv).top,
          detail: bad.length ? '안 맞음: ' + bad.map((c) => '컷 ' + c[0] + ' · x ' + c[1] + ' → ' + JG().topKind(c[0], c[1], c[2])).join(', ')
            : '5학기 올1 ' + f2(top5) + ' · 2학기 올1 ' + f2(x2) + '에서 컷 1.00 → 올1 영역(판정은 ' + LV_KO(lv) + '), 컷 ' + f2(top5) + ' → 올1 유지 · 교과 컷 중 올1 영역 ' + nb + '개',
        };
      },
    },
    {
      name: '학생부종합 ‘일반고 기준’: 판정 컷 = min(종합 컷, 같은 학과 교과 컷)(대학 카드는 같은 범위 대표값, 서울대는 지역균형), 원래 컷은 cRaw, 종합 컷이 없으면 채우지 않음, 교과 탭은 그대로',
      run: (data) => {
        const S = (c, g, t) => JG().strictCut(c, g, t);
        const fnOk = S(3.09, 1.53, 'jonghap').c === 1.53 && S(3.09, 1.53, 'jonghap').capped && S(3.09, 1.53, 'jonghap').raw === 3.09 &&
          S(1.4, 1.53, 'jonghap').c === 1.4 && !S(1.4, 1.53, 'jonghap').capped && !S(1.53, 1.53, 'jonghap').capped &&
          S(3.09, 1.53, 'gyogwa').c === 3.09 && S(null, 1.53, 'jonghap').c === null && S(3.09, null, 'jonghap').c === 3.09 &&
          S(2.58, 1.42, 'jonghap2').c === 1.42 && JG().strictCut(3.09, 1.53, 'jonghap', false).c === 3.09;
        const U = data.universities.universities;
        const minOr = (a, b) => (typeof b === 'number' && b < a ? b : a);
        // 대학 카드: 대표값과 같은 범위의 교과(대용) 대표값 중 좋은 쪽
        const r = JG().judgeUniversities(data, 2.93, { track: 'jonghap' });
        const items = allJudged(r);
        const univOk = items.every((it) => {
          const gt = JG().trackOf(it.univ, 'gyogwa');
          const g = it.univ.summary[gt.summary] ? it.univ.summary[gt.summary].median : null;
          const raw = it.univ.summary.jonghap.median;
          return it.cRaw === raw && it.c === minOr(raw, g) && it.capped === (it.c !== raw) && JG().classify(2.93, it.c, 'jonghap').level === it.level;
        });
        // 학과 카드
        const all = U.map((u, ui) => u.depts.map((d, di) => ({ univIndex: ui, deptIndex: di }))).reduce((a, b) => a.concat(b), []);
        const units = JG().judgeUnits(data, all, 2.93, { track: 'jonghap' });
        const unitItems = allJudged(units);
        const unitOk = unitItems.every((it) => {
          const ref = it.dept[JG().trackOf(it.univ, 'gyogwa').cut];
          return it.cRaw === it.dept.j && it.c === minOr(it.dept.j, typeof ref === 'number' ? ref : null);
        });
        const capped = unitItems.filter((it) => it.capped).length;
        const noFill = units.undisclosed.every((it) => it.c === null);
        // 서울대 일반전형 종합은 지역균형 컷 기준, 서강대는 교과 컷 기준
        const snu = items.filter((it) => it.id === 'snu')[0];
        const sg = items.filter((it) => it.name === '서강대')[0];
        const snuOk = !snu || (snu.capped && snu.c === U.filter((u) => u.id === 'snu')[0].summary.jonghap2.median);
        const sgOk = !!sg && sg.capped && sg.c === sg.univ.summary.gyogwa.median;
        // 교과 탭은 그대로, strict false면 원래 컷
        const g = allJudged(JG().judgeUnits(data, all, 2.93, {}));
        const gOk = g.every((it) => !it.capped && it.c === it.cRaw);
        const raw = allJudged(JG().judgeUnits(data, all, 2.93, { track: 'jonghap', strict: false }));
        const rawOk = raw.every((it) => !it.capped && it.c === it.dept.j);
        const pass = fnOk && univOk && unitOk && capped > 0 && noFill && snuOk && sgOk && gOk && rawOk;
        return {
          pass: pass,
          detail: '대학 카드 ' + items.length + '곳 중 일반고 기준 ' + items.filter((it) => it.capped).length + '곳 · 학과 칸 ' + unitItems.length + '개 중 ' + capped + '개' +
            (sg ? ' · 서강대 ' + f2(sg.cRaw) + ' → ' + f2(sg.c) : '') + (snu ? ' · 서울대 ' + f2(snu.cRaw) + ' → ' + f2(snu.c) + '(지역균형)' : '') +
            (fnOk ? '' : ' · strictCut 계산 틀림') + (univOk ? '' : ' · 대학 카드 틀림') + (unitOk ? '' : ' · 학과 칸 틀림') + (gOk && rawOk ? '' : ' · 교과/원래 컷 틀림'),
        };
      },
    },
    {
      name: '사관학교 참고 데이터(data/academies.json): 육사·공사, 내신 추정 범위는 1~9 사이 숫자, 쓰인 출처가 모두 있고 ‘비공식·추정’ 안내, 대학 판정(universities.json)에는 섞지 않음',
      run: (data) => {
        const a = data.academies;
        if (!a) return { pass: false, detail: 'academies.json을 읽지 못했어요' };
        const list = a.academies || [];
        const ids = (a.sources || []).map((s) => s.id);
        const problems = [];
        if (JSON.stringify(list.map((x) => x.short)) !== '["육사","공사"]') problems.push('육사·공사가 아님');
        list.forEach((x) => {
          const e = x.estimate;
          if (!e || !(e.low >= 1 && e.high <= 9 && e.low <= e.high)) problems.push(x.short + ': 추정 범위');
          if (!e || !e.caution || !e.text) problems.push(x.short + ': 안내 문구');
          [x.quotaSources, x.competitionSources, x.selectionSources, e && e.sources].forEach((l) => {
            if (!Array.isArray(l) || !l.length || l.some((id) => ids.indexOf(id) < 0)) problems.push(x.short + ': 출처');
          });
        });
        if (!/공식으로 공개하지 않아요/.test(a.meta.notice || '') || !/비공식/.test(a.meta.notice || '')) problems.push('비공식 안내');
        if (data.universities.universities.some((u) => /사관/.test(u.name))) problems.push('대학 판정 데이터에 사관학교가 섞임');
        return {
          pass: problems.length === 0,
          detail: problems.length ? problems.join(' / ') : list.map((x) => x.short + ' ' + x.estimate.text).join(' · '),
        };
      },
    },
    {
      name: '사관학교 참고 판정: 내 환산값이 추정 범위보다 좋음 · 범위 안 · 범위보다 낮음 (공사 2.1~2.6: 2.09 좋음, 2.10·2.60 안, 2.61 낮음)',
      run: (data) => {
        const est = { low: 2.1, high: 2.6 };
        const xs = [2.09, 2.1, 2.6, 2.61];
        const expect = ['better', 'within', 'within', 'worse'];
        const got = xs.map((x) => JG().estimateLevel(x, est));
        const kma = data.academies ? data.academies.academies.filter((x) => x.id === 'kma')[0] : null;
        const nullOk = JG().estimateLevel(2.0, null) === null && JG().estimateLevel(null, est) === null;
        const kmaOk = !!kma && JG().estimateLevel(2.93, kma.estimate) === 'better' && JG().estimateLevel(3.5, kma.estimate) === 'within';
        const ko = { better: '좋음', within: '안', worse: '낮음' };
        return {
          pass: got.every((g, i) => g === expect[i]) && nullOk && kmaOk,
          detail: xs.map((x, i) => f2(x) + ' ' + ko[got[i]]).join(' · ') + ' · 육사(합격선 3~4등급대)에 2.93이면 좋음, 3.50이면 안',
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
              if (it.c !== gyogwaCut(it.univ, it.dept) || gyogwaByHand(x - it.c) !== l.id) problems.push('x ' + x + ' ' + it.univName + ' ' + it.name);
            });
          });
          r.hidden.forEach((it) => {
            if (gyogwaByHand(x - it.c) !== null) problems.push('x ' + x + ' ' + it.name + ': 숨기면 안 됨');
          });
          r.undisclosed.forEach((it) => {
            const reason = it.univ.gyogwaName == null && !it.univ.jonghap2Name ? 'no-track' : 'undisclosed';
            if (gyogwaCut(it.univ, it.dept) != null || it.reason !== reason) problems.push('x ' + x + ' ' + it.univName + ' ' + it.name + ': 미공개');
          });
        });
        return {
          pass: problems.length === 0,
          detail: problems.length ? problems.slice(0, 4).join(' / ') : '고른 학과 ' + refs.length + '개 × 환산값 ' + xs.length + '가지 모두 규칙대로 (서울대는 교과전형이 없어 지역균형 컷을 교과 대용으로 씀)',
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

  // ---------------------------------------------------------------------------
  // 5단계: 목표 계획 (goal.html)
  // js/plan.js(목표 역산·상승 곡선), data/growth.json(상승폭 추정), js/dept-search.js findUnits(목표 찾기),
  // js/storage.js(두 페이지가 같은 내신을 씀). CLAUDE.md 3-6, 3-7
  // ---------------------------------------------------------------------------
  const P = () => root.GC.plan;
  const f3 = (x) => C().fmt(x, 3);
  const f2s = (list) => list.map((v) => C().fmt2(v)).join(' → ');

  function sameList(xs, ys) {
    return xs.length === ys.length && xs.every((x, i) => near(x, ys[i], EXACT));
  }

  /** 자료에서 대학(·학과) 찾기. 없으면 오류를 던져 그 점검이 실패로 보이게 한다. */
  function unitByName(data, univName, deptName) {
    const U = data.universities.universities;
    const u = U.findIndex((x) => x.name === univName);
    if (u < 0) throw new Error('자료에 ' + univName + '이(가) 없음');
    if (deptName == null) return { u: u, univ: U[u], d: null, dept: null };
    const d = U[u].depts.findIndex((x) => x.name === deptName);
    if (d < 0) throw new Error('자료에 ' + univName + ' ' + deptName + '이(가) 없음');
    return { u: u, univ: U[u], d: d, dept: U[u].depts[d] };
  }

  /** 점검이 따로 계산한 상승 곡선: 직전 g → max(1.0, g − 폭), 폭은 growth.json에서 g가 min 이상인 첫 칸 */
  function curveByHand(last, n, steps) {
    const out = [];
    let g = last;
    for (let k = 0; k < n; k++) {
      const row = steps.filter((s) => g >= s.min - EPS)[0] || steps[steps.length - 1];
      g = Math.max(1, g - row.step);
      out.push(g);
    }
    return out;
  }

  function planName(growth, id) {
    const fixed = { ceiling: '남은 학기 전부 1.0', done: '이미 끝남', impossible: '닿는 계획 없음' };
    return fixed[id] || P().effortOf(growth, id).label;
  }

  /** 전형마다 자료에 나오는 70%컷 값 (같은 값은 한 번만) */
  function cutValues(data, trackId) {
    const field = JG().getTrack(trackId).cut;
    const seen = {};
    data.universities.universities.forEach((u) => {
      u.depts.forEach((d) => {
        if (typeof d[field] === 'number') seen[d[field]] = true;
      });
    });
    return Object.keys(seen).map(Number).sort((a, b) => a - b);
  }

  const GOAL_TRACKS = ['gyogwa', 'jonghap', 'jonghap2'];

  const STEP5_CASES = [
    {
      name: '남은 학기에 받아야 할 평균(손 계산): 2.0·2.0이 끝나고 최종 1.60이 목표면 남은 3학기 1.333 · 학점 10·30으로 2.0·1.0이면 최종 1.20까지 남은 학기 1.167',
      run: () => {
        const b1 = P().basis([2.0, 2.0]);
        const n1 = P().futureNeeded(b1, 1.6);
        const b2 = P().basis([2.0, 1.0], [10, 30]);
        const n2 = P().futureNeeded(b2, 1.2);
        const back = P().finalAverage(b2, [n2, n2, n2]);
        const finished = P().futureNeeded(P().basis([1.2, 1.2, 1.2, 1.2, 1.2]), 1.2);
        const pass = near(n1, 4 / 3, EXACT) && near(b2.current, 1.25, EXACT) && near(b2.futureWeight, 20, EXACT) &&
          near(n2, 70 / 60, EXACT) && near(back, 1.2, EXACT) && finished === null;
        return {
          pass: pass,
          detail: '남은 3학기 ' + f3(n1) + ' · 학점 반영 누적 ' + f3(b2.current) + ', 남은 학기도 ' + b2.futureWeight + '학점으로 보고 ' + f3(n2) +
            ' (그대로 받으면 최종 ' + f3(back) + ') · 5학기가 다 끝나면 ' + (finished === null ? '계산 안 함' : f3(finished)),
        };
      },
    },
    {
      name: '목표값은 넘지 않게 내림: 1.2349 → 1.23, 1.13 → 1.13 (소수 계산 오차 112.999…로 1.12가 되지 않음)',
      run: () => {
        const a = P().floor2(1.2349);
        const b = P().floor2(1.13);
        const c = P().floor2(0.29 + 1);
        return { pass: a === 1.23 && b === 1.13 && c === 1.29, detail: '1.2349 → ' + a + ' · 1.13 → ' + b + ' · 1.29 → ' + c };
      },
    },
    {
      name: '목표 경로(3-6 예시): 직전 2.20, 남은 3학기, 필요 1.80 → 학기마다 0.20씩 2.00 → 1.80 → 1.60 · 1.0 아래로는 안 내려감 · 1.0보다 좋아야 하면 경로 없음',
      run: () => {
        const b = P().basis([2.3, 2.2]);
        const a = P().pathTo(b, 1.8);
        const flat = P().pathTo(b, 2.5);
        const clamp = P().pathTo(P().basis([1.5, 1.4]), 1.05);
        const none = P().pathTo(b, 0.9);
        const pass = !!a && a.kind === 'rise' && near(a.step, 0.2, EXACT) && sameList(a.future, [2.0, 1.8, 1.6]) &&
          !!flat && flat.kind === 'flat' && sameList(flat.future, [2.5, 2.5, 2.5]) &&
          !!clamp && near(clamp.step, 0.25, EXACT) && sameList(clamp.future, [1.15, 1.0, 1.0]) && none === null;
        return {
          pass: pass,
          detail: '필요 1.80 → ' + (a ? f2s(a.future) + ' (학기당 ' + f2(a.step) + ')' : '없음') +
            ' · 필요 2.50(직전보다 나빠도 됨) → ' + (flat ? f2s(flat.future) : '없음') +
            ' · 직전 1.40, 필요 1.05 → ' + (clamp ? f2s(clamp.future) + ' (학기당 ' + f2(clamp.step) + ')' : '없음') +
            ' · 필요 0.90 → ' + (none === null ? '경로 없음' : '경로가 나옴'),
        };
      },
    },
    {
      name: '목표 역산(실제 학과): 서울시립대 통계학과 교과 70%컷 1.97, 1-1 1.50 · 1-2 1.45 · 2-1 1.40 → 남은 두 학기 평균 1.28 이하, ‘꾸준한 노력’(1.32 → 1.24)이면 컷에 닿음',
      run: (data, growth) => {
        const t = unitByName(data, '서울시립대', '통계학과');
        const sum = G().summarize(avgState({ '1-1': ['1.50'], '1-2': ['1.45'], '2-1': ['1.40'] }));
        const b = P().basis(sum.done, sum.doneCredits);
        const cut = P().cutOf(t.univ, t.dept, 'gyogwa');
        const g = P().goal(b, cut, 'gyogwa', data.conversion, growth);
        const t0 = g.targets[0];
        const steady = g.plans.filter((p) => p.id === 'steady')[0];
        const pass = cut === t.dept.g && cut === 1.97 && b.remaining === 2 && t0.status === 'improve' &&
          P().floor2(t0.need) === 1.28 && g.reach === 'steady' && t0.reach === 'steady' &&
          steady.future.map(P().floor2).join() === '1.32,1.24' && steady.judge.d <= EPS;
        return {
          pass: pass,
          detail: '70%컷 ' + f2(cut) + ' → 5학기 최종 ' + f3(t0.final) + ' 이하 → 남은 학기 평균 ' + C().fmt2(P().floor2(t0.need)) +
            ' 이하 · 닿는 가장 쉬운 계획: ' + planName(growth, g.reach) + ' (' + f2s(steady.future) + ', 환산 ' + f2(steady.judge.x) + ')',
        };
      },
    },
    {
      name: '안 되는 목표는 안 된다고 함: 같은 학과에서 1.60 · 1.50 · 1.40이면 ‘안정’은 남은 학기를 1.0보다 좋게 받아야 해서 불가능, ‘컷’은 최대 노력으로 닿음',
      run: (data, growth) => {
        const t = unitByName(data, '서울시립대', '통계학과');
        const b = P().basis([1.6, 1.5, 1.4]);
        const g = P().goal(b, t.dept.g, 'gyogwa', data.conversion, growth);
        const t0 = g.targets[0];
        const t1 = g.targets[1];
        const pass = t0.status === 'improve' && t0.reach === 'max' && t1.status === 'impossible' && t1.need < 1 && t1.path === null &&
          t1.reach === 'impossible' && t1.level === 'safe' && t0.level === 'fit';
        return {
          pass: pass,
          detail: JG().levelLabel(t0.level) + '(컷): 남은 학기 ' + f3(t0.need) + ' 이하, ' + planName(growth, t0.reach) + ' · ' +
            JG().levelLabel(t1.level) + ': 남은 학기 ' + f3(t1.need) + ' 이하 → ' + (t1.status === 'impossible' ? '불가능' : t1.status) + ', ' + planName(growth, t1.reach),
        };
      },
    },
    {
      name: '목표선 경계: 계산한 5학기 최종 평균 상한까지는 목표 안, 0.000001만 나빠도 밖 (자료의 모든 70%컷 · 교과·종합·종합 2)',
      run: (data) => {
        const conv = data.conversion;
        const bad = [];
        let checked = 0;
        GOAL_TRACKS.forEach((trackId) => {
          const maxDs = [0, JG().rulesFor(trackId)[0].max];
          cutValues(data, trackId).forEach((cut) => {
            maxDs.forEach((maxD) => {
              const F = P().maxFinalFor(cut, maxD, conv);
              const d = (f) => P().judgeFinal(f, cut, trackId, conv).d;
              let ok;
              if (F === null) ok = d(1) > maxD + EPS;
              else if (F >= 5 - EPS) ok = d(5) <= maxD + EPS;
              else ok = d(F) <= maxD + EPS && d(F + 1e-6) > maxD + EPS;
              checked++;
              if (!ok) bad.push(trackId + ' 컷 ' + f2(cut) + ' d ≤ ' + f2(maxD));
            });
          });
        });
        return { pass: checked > 0 && bad.length === 0, detail: bad.length ? '안 맞음: ' + bad.slice(0, 5).join(', ') : '컷 × 목표선 ' + checked + '가지 모두 맞음' };
      },
    },
    {
      name: '화면에 보이는 값(소수 둘째 자리 내림)을 그대로 받아도 목표에 닿음: 목표 경로 · 남은 학기 평균 모두',
      run: (data, growth) => {
        const conv = data.conversion;
        const doneList = [[2.4], [2.1, 1.9], [1.8, 1.7, 1.6], [1.6, 1.5, 1.45, 1.4], [3.2, 2.9]];
        const bad = [];
        let checked = 0;
        GOAL_TRACKS.forEach((trackId) => {
          const cuts = cutValues(data, trackId).filter((c, i) => i % 11 === 0);
          cuts.forEach((cut) => {
            doneList.forEach((done) => {
              const b = P().basis(done);
              P().goal(b, cut, trackId, conv, growth).targets.forEach((t) => {
                if (t.status !== 'improve') return;
                const shown = t.path.future.map(P().floor2);
                const viaPath = P().customPlan(b, shown, cut, trackId, conv).judge.d;
                const flatNeed = done.length < 5 ? P().customPlan(b, shown.map(() => P().floor2(t.need)), cut, trackId, conv).judge.d : null;
                checked++;
                if (viaPath > t.maxD + EPS || (flatNeed !== null && flatNeed > t.maxD + EPS)) bad.push(trackId + ' 컷 ' + f2(cut) + ' [' + done.join(', ') + ']');
              });
            });
          });
        });
        return { pass: checked > 0 && bad.length === 0, detail: bad.length ? '안 맞음: ' + bad.slice(0, 5).join(', ') : '올려야 하는 목표 ' + checked + '가지 모두 닿음' };
      },
    },
    {
      name: '상승 곡선(3-7): 유지는 지금 누적 평균, 꾸준한·최대 노력은 직전 학기에서 growth.json 폭만큼, 이론상 최대는 모두 1.0',
      run: (data, growth) => {
        const b = P().basis([2.3, 2.2]);
        const keep = P().curve(b, 'keep', growth);
        const steady = P().curve(b, 'steady', growth);
        const max = P().curve(b, 'max', growth);
        const ceil = P().curve(b, 'ceiling', growth);
        const pass = sameList(keep.future, [2.25, 2.25, 2.25]) &&
          sameList(steady.future, curveByHand(2.2, 3, P().effortOf(growth, 'steady').steps)) &&
          sameList(max.future, curveByHand(2.2, 3, P().effortOf(growth, 'max').steps)) &&
          sameList(ceil.future, [1, 1, 1]) && near(steady.final, P().finalAverage(b, steady.future), EXACT) &&
          P().curve(P().basis([]), 'steady', growth) === null;
        return {
          pass: pass,
          detail: '1-1 2.30 · 1-2 2.20 → 유지 ' + f2s(keep.future) + ' · 꾸준한 노력 ' + f2s(steady.future) + ' · 최대 노력 ' + f2s(max.future) + ' · 이론상 최대 ' + f2s(ceil.future),
        };
      },
    },
    {
      name: '상승 곡선은 나빠지지 않음: 직전 학기 1.0~5.0(0.1 간격) × 남은 1~4학기 모두 1.0 이상, 학기마다 같거나 좋아지고, 최대 노력이 꾸준한 노력보다 나쁘지 않음',
      run: (data, growth) => {
        const bad = [];
        let checked = 0;
        for (let r = 1; r <= 4; r++) {
          for (let i = 0; i <= 40; i++) {
            const last = C().round(1 + i * 0.1, 6);
            const done = [];
            for (let k = 0; k < 5 - r; k++) done.push(last);
            const b = P().basis(done);
            const s = P().curve(b, 'steady', growth).future;
            const m = P().curve(b, 'max', growth).future;
            const rising = (list) => list.every((g, k) => g >= 1 - EPS && g <= (k ? list[k - 1] : last) + EPS);
            checked++;
            if (!rising(s) || !rising(m) || m.some((g, k) => g > s[k] + EPS)) bad.push(f2(last) + '(남은 ' + r + '학기)');
          }
        }
        return { pass: bad.length === 0, detail: bad.length ? '안 맞음: ' + bad.slice(0, 5).join(', ') : checked + '가지 모두 맞음' };
      },
    },
    {
      name: 'growth.json: 노력 수준 3가지, 폭은 0~1이고 1등급에 가까울수록 작음, 최대 노력 ≥ 꾸준한 노력 · 추정치라는 안내와 근거(출처 링크)가 있음',
      run: (data, growth) => {
        const st = P().effortOf(growth, 'steady').steps;
        const mx = P().effortOf(growth, 'max').steps;
        const ordered = (steps) => steps.length > 0 && steps[steps.length - 1].min === 0 &&
          steps.every((s, i) => s.step > 0 && s.step < 1 && (i === 0 || (s.min < steps[i - 1].min && s.step <= steps[i - 1].step)));
        const sameBands = st.length === mx.length && st.every((s, i) => s.min === mx[i].min && mx[i].step >= s.step);
        const meta = growth.meta || {};
        const ev = Array.isArray(growth.evidence) ? growth.evidence : [];
        const evOk = ev.length > 0 && ev.every((x) => x.who && x.finding && /^https:\/\//.test(x.url || ''));
        const pass = P().effortOf(growth, 'keep').steps === null && ordered(st) && ordered(mx) && sameBands &&
          typeof meta.warning === 'string' && meta.warning.length > 0 && evOk;
        return {
          pass: pass,
          detail: '직전 학기 ' + st.map((s) => s.min).join('/') + ' 이상일 때 꾸준한 노력 ' + st.map((s) => f2(s.step)).join('/') +
            ' · 최대 노력 ' + mx.map((s) => f2(s.step)).join('/') + ' · 근거 ' + ev.length + '개' + (meta.warning ? ' · 안내 있음' : ' · 안내 없음'),
        };
      },
    },
    {
      name: '두 번째 종합 전형(j2): 서울대 지역균형·고려대 계열적합에만 있고, 판정 기준과 계산은 학생부종합과 같음',
      run: (data, growth) => {
        const U = data.universities.universities;
        const withJ2 = U.filter((u) => u.depts.some((d) => typeof d.j2 === 'number')).map((u) => u.name);
        const named = U.filter((u) => u.jonghap2Name).map((u) => u.name);
        const sameRules = JSON.stringify(JG().rulesFor('jonghap2')) === JSON.stringify(JG().rulesFor('jonghap'));
        const b = P().basis([2.0, 1.9]);
        const strip = (g) => JSON.stringify(Object.assign({}, g, { track: null }));
        const a = P().goal(b, 2.16, 'jonghap', data.conversion, growth);
        const c = P().goal(b, 2.16, 'jonghap2', data.conversion, growth);
        const t = unitByName(data, '서울대', '통계학과');
        const cutJ2 = P().cutOf(t.univ, t.dept, 'jonghap2');
        const pass = withJ2.join() === named.join() && named.slice().sort().join() === ['고려대', '서울대'].sort().join() && sameRules &&
          strip(a) === strip(c) && c.targets.map((x) => x.level).join() === 'reach,fit' &&
          cutJ2 === t.dept.j2 && P().cutOf(t.univ, t.dept, 'jonghap') === null;
        return {
          pass: pass,
          detail: 'j2가 있는 대학: ' + withJ2.map((n) => n + ' ' + U.filter((u) => u.name === n)[0].jonghap2Name).join(', ') + ' · 판정 기준 ' + (sameRules ? '종합과 같음' : '다름') +
            ' · 목표선 ' + c.targets.map((x) => JG().levelLabel(x.level) + ' d ≤ ' + f2(x.maxD)).join(', ') +
            ' · 서울대 통계학과 종합 2 컷 ' + f2(cutJ2) + '(종합 컷은 ' + (t.dept.j == null ? '없음' : f2(t.dept.j)) + ')',
        };
      },
    },
    {
      name: '두 번째 종합 전형으로 학과 추천: 서울대·고려대 학과만 판정하고, 그 전형이 없는 대학 학과는 ‘전형 없음’으로 뺌',
      run: (data) => {
        const refs = DS().unitsFor(data, [{ type: 'cat', id: 'data' }]);
        const r = JG().judgeUnits(data, refs, 1.5, { track: 'jonghap2' });
        const judged = allUnitItems(r);
        const noTrack = r.undisclosed.filter((it) => it.reason === 'no-track');
        const pass = judged.length > 0 && judged.every((it) => it.univ.jonghap2Name && typeof it.dept.j2 === 'number') &&
          noTrack.length > 0 && noTrack.every((it) => !it.univ.jonghap2Name) && judged.length + r.undisclosed.length === r.total;
        return {
          pass: pass,
          detail: '데이터·통계 학과 ' + r.total + '개 → 판정 ' + judged.length + '개(' + uniq(judged.map((it) => it.univName)).join(', ') + ') · 전형 없음 ' + noTrack.length + '개',
        };
      },
    },
    {
      name: '대학 이름을 붙인 목표 찾기: ‘연세대 통계’·‘연세대학교 통계’·‘연세대학 통계’·‘연세대통계’·‘연세 통계’는 모두 연세대 안에서 ‘통계’를 찾음',
      run: (data) => {
        const yon = unitByName(data, '연세대').u;
        const qs = ['연세대 통계', '연세대학교 통계', '연세대학 통계', '연세대통계', '연세 통계'];
        const bad = qs.filter((q) => {
          const r = DS().findUnits(data, q);
          return !(r.typedUniv && r.univIndex === yon && r.text === nz('통계'));
        });
        return { pass: bad.length === 0, detail: bad.length ? '안 맞음: ' + bad.join(', ') : qs.length + '가지 모두 연세대 · 학과 검색어 ‘통계’' };
      },
    },
    {
      name: '대학 이름 + 학과: ‘서울시립대 통계’ → 서울시립대 통계학과(서울대로 헷갈리지 않음) · ‘고려대 데이터’ → 고려대 학과만 · 대학 이름만 치면 그 대학 학과 전부',
      run: (data) => {
        const U = data.universities.universities;
        const name = (x) => U[x.univIndex].name + ' ' + U[x.univIndex].depts[x.deptIndex].name;
        const ku = unitByName(data, '고려대');
        const a = DS().findUnits(data, '서울시립대 통계');
        const b = DS().findUnits(data, '서울시립대학교 통계학과');
        const c = DS().findUnits(data, '고려대 데이터');
        const d = DS().findUnits(data, '고려대');
        const e = DS().findUnits(data, '통계', { univIndex: ku.u });
        const pass = a.units.length === 1 && name(a.units[0]) === '서울시립대 통계학과' &&
          b.units.length === 1 && b.units[0].tier === 0 && name(b.units[0]) === '서울시립대 통계학과' &&
          c.units.length > 0 && c.units.every((x) => x.univIndex === ku.u) && c.units.some((x) => name(x) === '고려대 데이터과학과') &&
          d.typedUniv && d.text === '' && d.units.length === ku.univ.depts.length &&
          e.units.length > 0 && e.units.every((x) => x.univIndex === ku.u);
        return {
          pass: pass,
          detail: '서울시립대 통계 → ' + a.units.map(name).join(', ') + ' · 고려대 데이터 → ' + c.units.map(name).join(', ') +
            ' · 고려대 → 학과 ' + d.units.length + '개 · 고려대로 범위를 정하고 ‘통계’ → ' + e.units.map(name).join(', '),
        };
      },
    },
    {
      name: '자료에 없는 학과는 만들지 않음: ‘연세대 한의예’ → 0개 · 전체 대학 ‘한의예’ → 이름에 한의예가 든 수록 모집단위만',
      run: (data) => {
        const U = data.universities.universities;
        const yon = unitByName(data, '연세대').u;
        const a = DS().findUnits(data, '연세대 한의예');
        const b = DS().findUnits(data, '한의예');
        const names = b.units.map((x) => {
          const d = U[x.univIndex] ? U[x.univIndex].depts[x.deptIndex] : null;
          return d ? U[x.univIndex].name + ' ' + d.name : null;
        });
        const pass = a.typedUniv && a.univIndex === yon && a.units.length === 0 &&
          !b.typedUniv && b.units.length > 0 && names.every((n) => n !== null && nz(n).indexOf(nz('한의예')) >= 0) &&
          b.units.every((x) => x.univIndex !== yon);
        return { pass: pass, detail: '연세대 한의예 → ' + a.units.length + '개 · 전체 ‘한의예’ → ' + names.join(', ') };
      },
    },
    {
      name: '두 페이지가 같은 내신을 씀: 계산기와 목표 페이지의 저장 이름이 같고, 다른 페이지에서 바꾸면 알아챔',
      run: () => {
        const mem = memoryStore();
        const goalPage = ST().create(() => mem);
        const calcPage = ST().create(() => mem);
        const K = ST().KEYS;
        const names = Object.keys(K).map((k) => K[k]);
        const keysOk = K.input === 'grade-calculator:v1:input' && uniq(names).length === names.length;
        goalPage.save(K.input, { v: 1 });
        const before = goalPage.changedOutside([K.input, K.goal]);
        calcPage.save(K.input, { v: 2 });
        const after = goalPage.changedOutside([K.input, K.goal]);
        const read = goalPage.load(K.input, null);
        const settled = goalPage.changedOutside([K.input, K.goal]);
        const pass = keysOk && before === false && after === true && !!read && read.v === 2 && settled === false;
        return {
          pass: pass,
          detail: '저장 이름 ' + K.input + ' · 저장 직후 ' + (before ? '바뀜' : '그대로') + ' → 다른 페이지가 저장 ' + (after ? '바뀜' : '그대로') +
            ' → 다시 읽으면 ' + (read ? 'v' + read.v : '없음') + ', ' + (settled ? '바뀜' : '그대로'),
        };
      },
    },
  ];

  // ---------------------------------------------------------------------------
  // 6단계: 계산기 결과의 계산 방식 탭 (B 앞으로 내신 정하기 · C 다음 학기 도전 내신 추천)
  // ---------------------------------------------------------------------------
  const SUI = () => root.GC.scenarioUI;

  /** CLAUDE.md 3-4의 dmax 표 그대로 (직전 학기 평균이 min 이상이면 step) */
  const DMAX_EXPECT = [
    { min: 3.0, step: 0.8 },
    { min: 2.5, step: 0.7 },
    { min: 2.0, step: 0.5 },
    { min: 1.5, step: 0.35 },
    { min: 1.2, step: 0.2 },
    { min: -Infinity, step: 0.1 },
  ];

  function listNear(a, b) {
    return Array.isArray(a) && a.length === b.length && a.every((v, i) => near(v, b[i], EXACT));
  }

  function rowOf(rows, mode) {
    return rows.filter((r) => r.mode === mode)[0];
  }

  const STEP6_CASES = [
    {
      name: 'dmax 표가 CLAUDE.md 3-4와 같음 (6구간)',
      run: () => {
        const t = S().DMAX_TABLE;
        const pass = t.length === DMAX_EXPECT.length && t.every((r, i) => r.min === DMAX_EXPECT[i].min && r.step === DMAX_EXPECT[i].step);
        return { pass: pass, detail: t.map((r) => (isFinite(r.min) ? r.min.toFixed(1) + ' 이상' : '그 아래') + ' → ' + r.step).join(' · ') };
      },
    },
    {
      name: 'dmax 구간 경계: 경계값은 위 구간, 0.001 아래는 아래 구간',
      run: () => {
        const f3 = (v) => C().fmt(v, 3);
        const problems = [];
        const shown = [];
        for (let i = 0; i < DMAX_EXPECT.length - 1; i++) {
          const b = DMAX_EXPECT[i].min;
          const below = C().round(b - 0.001, 3);
          const at = S().dmax(b);
          const under = S().dmax(below);
          const over = S().dmax(C().round(b + 0.001, 3));
          if (at !== DMAX_EXPECT[i].step || over !== DMAX_EXPECT[i].step) problems.push(f3(b) + ' → ' + at + '(기대 ' + DMAX_EXPECT[i].step + ')');
          if (under !== DMAX_EXPECT[i + 1].step) problems.push(f3(below) + ' → ' + under + '(기대 ' + DMAX_EXPECT[i + 1].step + ')');
          shown.push(f3(b) + '→' + at + ', ' + f3(below) + '→' + under);
        }
        const ends = S().dmax(5) === 0.8 && S().dmax(1) === 0.1;
        if (!ends) problems.push('양 끝(5.00·1.00)');
        return { pass: !problems.length, detail: problems.length ? '틀림: ' + problems.join(' / ') : shown.join(' · ') + ' · 5.000→0.8, 1.000→0.1' };
      },
    },
    {
      name: 'dmax 경계: 빼기의 소수 오차(1.9999…)가 구간을 바꾸지 않음',
      run: () => {
        // 2.3 − 0.3 = 1.9999999999999998, 2.01 − 0.51 = 1.4999999999999998, 1.88 − 0.68 = 1.1999999999999997
        const cases = [[2.7 - 0.7, 0.5], [2.3 - 0.3, 0.5], [2.01 - 0.51, 0.35], [1.88 - 0.68, 0.2]];
        const bad = cases.filter((c) => S().dmax(c[0]) !== c[1]);
        return {
          pass: !bad.length,
          detail: cases.map((c) => String(c[0]) + ' → ' + S().dmax(c[0])).join(' · ') + (bad.length ? ' (틀림 ' + bad.length + '개)' : ''),
        };
      },
    },
    {
      name: '시나리오 비교표 예시: [2.7, 2.7] 완료 → 순서·학기 값·최종 평균·9등급',
      run: (data) => {
        const conv = data.conversion;
        const rows = S().compare([2.7, 2.7], {});
        const want = {
          keep: { sem: [2.7, 2.7, 2.7], final: 2.7 },
          steady: { sem: [2.55, 2.4, 2.25], final: 2.52 },
          max: { sem: [2.0, 1.75, 1.575], final: 2.145, nine: 3.41 }, // CLAUDE.md 검증표
          ceiling: { sem: [1, 1, 1], final: 1.68 },
        };
        const order = rows.map((r) => r.mode).join(',');
        const problems = [];
        if (order !== 'keep,steady,max,custom,ceiling') problems.push('순서 ' + order);
        rows.forEach((r) => {
          const w = want[r.mode];
          if (!w) {
            if (r.result !== null) problems.push('직접 설정 값이 없는데 계산함');
            return;
          }
          if (!listNear(r.result.semesters.slice(2), w.sem)) problems.push(r.mode + ' 학기 ' + list3(r.result.semesters));
          if (!near(r.result.final, w.final, EXACT)) problems.push(r.mode + ' 최종 ' + r.result.final);
          if (w.nine != null && !near(C().toNine(r.result.final, 5, conv).nine, w.nine, 0.02)) problems.push(r.mode + ' 9등급');
        });
        return {
          pass: !problems.length,
          detail: (problems.length ? '틀림: ' + problems.join(' / ') + ' · ' : '') + rows.map((r) => r.label.split(' (')[0] + ' ' +
            (r.result ? C().fmt(r.result.final, 3) + '→' + C().fmt2(C().toNine(r.result.final, 5, conv).nine) : '값 없음')).join(' · '),
        };
      },
    },
    {
      name: '직접 설정: 남은 학기 값이 모두 있어야 계산 (2.00·1.80·1.60 → 최종 2.16)',
      run: () => {
        const part = rowOf(S().compare([2.7, 2.7], { custom: [2.0, 1.8] }), 'custom');
        const full = rowOf(S().compare([2.7, 2.7], { custom: [2.0, 1.8, 1.6] }), 'custom');
        const pass = part.result === null && !!full.result && near(full.result.final, 2.16, EXACT) &&
          listNear(full.result.semesters, [2.7, 2.7, 2.0, 1.8, 1.6]);
        return {
          pass: pass,
          detail: '두 칸만 → ' + (part.result ? '계산함(틀림)' : '계산 안 함') + ' · 세 칸 → 최종 ' + (full.result ? C().fmt(full.result.final, 3) : '없음'),
        };
      },
    },
    {
      name: '꾸준한 상승 상승폭: 0.05~0.50을 0.05 눈금으로, 1.00보다 좋아지지 않음',
      run: () => {
        const snap = SUI().snapStep;
        const r = S().STEP_RANGE;
        const stops = [];
        for (let i = 1; i <= 10; i++) stops.push(C().round(i * 0.05, 2));
        const stopsOk = stops.every((v) => snap(v) === v);
        const cases = [[0, 0.05], [0.01, 0.05], [0.9, 0.5], [0.17, 0.15], [0.33, 0.35], [NaN, 0.15], ['0.2', 0.15]];
        const bad = cases.filter((c) => snap(c[0]) !== c[1]);
        const p = S().project([1.2], { mode: 'steady', step: 0.5 });
        const floorOk = listNear(p.semesters, [1.2, 1.0, 1.0, 1.0, 1.0]);
        const pass = stopsOk && !bad.length && floorOk && r.min === 0.05 && r.max === 0.5 && r.step === 0.05 && S().DEFAULT_STEP === 0.15;
        return {
          pass: pass,
          detail: '눈금 ' + stops.length + '개 ' + (stopsOk ? '그대로' : '틀림') + ' · ' + cases.map((c) => String(c[0]) + '→' + snap(c[0])).join(', ') +
            ' · 1.20에서 0.50씩 → ' + list3(p.semesters),
        };
      },
    },
    {
      name: '다음 학기 추천 목표(C) = 마지막 학기 − dmax, 구간 경계와 1.00 바닥',
      run: () => {
        const cases = [
          { done: [2.7, 2.7], want: 2.0 },
          { done: [3.0], want: 2.2 }, // 3.0 이상 → 0.8
          { done: [2.99], want: 2.29 }, // 2.5~3.0 → 0.7
          { done: [2.0], want: 1.5 }, // 2.0~2.5 → 0.5
          { done: [1.99], want: 1.64 }, // 1.5~2.0 → 0.35
          { done: [1.2], want: 1.0 }, // 1.2~1.5 → 0.2
          { done: [1.19], want: 1.09 }, // 1.2 미만 → 0.1
          { done: [1.05], want: 1.0 }, // 0.95가 되지만 1.00에서 멈춤
        ];
        const got = cases.map((c) => S().nextTarget(c.done).suggested);
        const bad = cases.filter((c, i) => !near(got[i], c.want, EXACT));
        let blocked = false;
        try {
          S().nextTarget([2, 2, 2, 2, 2]);
        } catch (e) {
          blocked = true;
        }
        return {
          pass: !bad.length && blocked,
          detail: cases.map((c, i) => C().fmt2(c.done[c.done.length - 1]) + '→' + C().fmt2(got[i])).join(' · ') +
            ' · 5학기를 모두 넣으면 ' + (blocked ? '추천 안 함' : '추천함(틀림)'),
        };
      },
    },
    {
      name: 'C 목표 달성 시: [2.7, 2.7] + 2.00 → 누적 2.4667을 3학기로 환산, 목표를 2.30으로 고치면 2.5667',
      run: (data) => {
        const a = S().nextTarget([2.7, 2.7]);
        const b = S().nextTarget([2.7, 2.7], { target: 2.3 });
        const nine = C().toNine(a.next, a.semesters, data.conversion).nine;
        const pass = a.current === 2.7 && a.up === 0.7 && a.suggested === 2.0 && a.semesters === 3 && near(a.next, 7.4 / 3, EXACT) &&
          b.suggested === 2.0 && b.target === 2.3 && near(b.next, 7.7 / 3, EXACT);
        return {
          pass: pass,
          detail: '2.70 − ' + C().fmt2(a.up) + ' = ' + C().fmt2(a.suggested) + ' → 누적 ' + C().fmt(a.next, 4) + ', ' + a.semesters + '학기 9등급 ' +
            C().fmt2(nine) + ' · 목표 2.30 → 누적 ' + C().fmt(b.next, 4),
        };
      },
    },
    {
      name: '학점을 넣으면 남은 학기 학점 = 끝난 학기 학점의 평균 (B·C 같음)',
      run: () => {
        const cr = S().creditsFor([20, 30], 2);
        const w = S().creditsFor([10, 30], 2);
        const keep = S().project([2.0, 1.0], { mode: 'keep', credits: w });
        const next = S().nextTarget([2.0, 1.0], { credits: w, target: 1.0 });
        // 지금 (2.0×10 + 1.0×30) ÷ 40 = 1.25 · 다음 학기 학점 20 → (20 + 30 + 20) ÷ 60 = 1.1667
        const pass = listNear(cr, [20, 30, 25, 25, 25]) && S().creditsFor([20, null], 2) === null && S().creditsFor(null, 2) === null &&
          near(keep.current, 1.25, EXACT) && near(keep.final, 1.25, EXACT) && near(next.next, 70 / 60, EXACT);
        return {
          pass: pass,
          detail: '학점 [20, 30] → ' + JSON.stringify(cr) + ' · 한 칸 비면 같은 비중 · [2.0×10, 1.0×30] 유지 → ' + C().fmt(keep.final, 4) +
            ' · 다음 학기 1.00 → 누적 ' + C().fmt(next.next, 4),
        };
      },
    },
    {
      name: '저장값 정리: 모르는 탭·시나리오, 망가진 상승폭·직접 값·목표는 처음 값으로',
      run: () => {
        const n = SUI().normalize;
        const a = n(null);
        const b = n({ tab: 'Z', mode: 'boost', step: 0.33, custom: { '2-1': '2.0', '9-9': '1.0', '2-2': 5 }, target: { base: 2.7, count: 2, text: '2.30' } });
        const c = n({ tab: 'C', mode: 'max', step: 'x', target: { base: '2.7', count: 2, text: '2.3' } });
        const pass = a.tab === 'A' && a.mode === 'keep' && a.step === 0.15 && !Object.keys(a.custom).length && a.target === null &&
          b.tab === 'A' && b.mode === 'keep' && b.step === 0.35 && JSON.stringify(b.custom) === '{"2-1":"2.0"}' && !!b.target && b.target.text === '2.30' &&
          c.tab === 'C' && c.mode === 'max' && c.step === 0.15 && c.target === null;
        return {
          pass: pass,
          detail: '빈 값 → ' + a.tab + '·' + a.mode + '·' + a.step + ' · 모르는 값 → ' + b.tab + '·' + b.mode + '·' + b.step + '·' + JSON.stringify(b.custom) +
            ' · 목표 기준이 글자 → ' + (c.target ? '씀(틀림)' : '버림'),
        };
      },
    },
    {
      name: 'B·C 화면이 판정에 넘기는 값: A는 결과 화면이, B는 5학기 최종, C는 목표 달성 시 누적',
      run: (data) => {
        // 실제 화면 코드(ui-scenario.js)를 페이지에 붙이지 않고 만들어 돌려 본다
        const box = (id) => {
          const e = document.createElement('div');
          if (id) e.id = id;
          return e;
        };
        const mk = (state) => SUI().mount({ tablist: box(), panel: box('test-scn-panel'), hostB: box(), hostC: box(), state: state });
        const counted = [];
        const ctx = (sum) => ({
          sum: sum, data: data, deptMode: false,
          countAt: (x) => {
            counted.push(x);
            return { total: 0, shown: 0, levels: { safe: 0, fit: 0, reach: 0, challenge: 0 } };
          },
        });
        const two = G().summarize(avgState({ '1-1': ['2.7'], '1-2': ['2.7'] }));
        const five = G().summarize(avgState({ '1-1': ['2'], '1-2': ['2'], '2-1': ['2'], '2-2': ['2'], '3-1': ['2'] }));
        const a = mk({ tab: 'A' }).render(ctx(two));
        const b = mk({ tab: 'B', mode: 'max' }).render(ctx(two));
        const c = mk({ tab: 'C' }).render(ctx(two));
        const empty = mk({ tab: 'B' }).render(ctx(G().summarize(G().emptyState())));
        const full = mk({ tab: 'C' }).render(ctx(five));
        const conv = data.conversion;
        const bx = JG().judgeX(C().toNine(2.145, 5, conv).nine);
        const cx = JG().judgeX(C().toNine(7.4 / 3, 3, conv).nine);
        const pass = a === null && b.state === 'ready' && b.x === bx && near(b.x, 3.41, 0.02) && b.attrs.scenario === 'max' &&
          c.state === 'ready' && c.x === cx && empty.state === 'empty' && empty.x === null && full.state === 'final' && full.x === null &&
          counted.length === 7;
        return {
          pass: pass,
          detail: 'A → ' + (a === null ? '결과 화면이 그림' : '틀림') + ' · B 최대 도전 → ' + (b.x == null ? '없음' : C().fmt2(b.x)) +
            ' · C 2-1 목표 2.00 → ' + (c.x == null ? '없음' : C().fmt2(c.x)) + ' · 빈 입력 → ' + empty.state + ' · 5학기 → ' + full.state +
            ' · 대학 수를 ' + counted.length + '번 셈 (B 다섯 줄 + C 지금·목표)',
        };
      },
    },
  ];

  /** 점검 목록 실행 (각 점검은 data·growth를 받아도 되고 안 받아도 된다) */
  function runCases(cases, data, growth) {
    return cases.map((c) => {
      try {
        const r = c.run(data, growth);
        return { name: c.name, pass: !!r.pass, detail: r.detail };
      } catch (e) {
        return { name: c.name, pass: false, detail: '점검 중 오류: ' + e.message };
      }
    });
  }

  /** 모든 검증을 실행하고 결과만 돌려준다. growth = data/growth.json (5단계 점검용) */
  function run(data, growth) {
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
    const step5 = runCases(STEP5_CASES, data, growth);
    const step6 = runCases(STEP6_CASES, data);
    const passed = rows.filter((r) => r.pass).length;
    const extraPassed = extras.filter((x) => x.pass).length;
    const step2Passed = step2.filter((x) => x.pass).length;
    const step3Passed = step3.filter((x) => x.pass).length;
    const step4Passed = step4.filter((x) => x.pass).length;
    const step5Passed = step5.filter((x) => x.pass).length;
    const step6Passed = step6.filter((x) => x.pass).length;
    return {
      rows: rows,
      extras: extras,
      step2: step2,
      step3: step3,
      step4: step4,
      step5: step5,
      step6: step6,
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
      step5Passed: step5Passed,
      step5Total: step5.length,
      step6Passed: step6Passed,
      step6Total: step6.length,
      allPass: passed === rows.length && extraPassed === extras.length && step2Passed === step2.length &&
        step3Passed === step3.length && step4Passed === step4.length && step5Passed === step5.length && step6Passed === step6.length,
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
    summaryEl.setAttribute('data-step5', res.step5Passed + '/' + res.step5Total);
    summaryEl.setAttribute('data-step6', res.step6Passed + '/' + res.step6Total);
    setChildren(summaryEl, [
      el('p', {
        class: 'banner-title',
        text: (res.allPass ? '✓ ' : '✕ ') + '검증표 ' + res.passed + '/' + res.total + ' 통과 · 추가 점검 ' +
          res.extraPassed + '/' + res.extraTotal + ' 통과 · 2단계 점검 ' + res.step2Passed + '/' + res.step2Total + ' 통과 · 3단계 점검 ' +
          res.step3Passed + '/' + res.step3Total + ' 통과 · 4단계 점검 ' + res.step4Passed + '/' + res.step4Total + ' 통과 · 5단계 점검 ' +
          res.step5Passed + '/' + res.step5Total + ' 통과 · 6단계 점검 ' + res.step6Passed + '/' + res.step6Total + ' 통과',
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
    setChildren(document.getElementById('step5'), res.step5.map(checkItem));
    setChildren(document.getElementById('step6'), res.step6.map(checkItem));
  }

  function showError(message) {
    const summaryEl = document.getElementById('summary');
    summaryEl.className = 'card banner fail';
    summaryEl.setAttribute('data-result', 'error');
    setChildren(summaryEl, [el('p', { class: 'banner-title', text: '✕ 검증을 실행하지 못했습니다' }), el('p', { text: message })]);
  }

  function start() {
    Promise.all([root.GC.data.loadAll(), root.GC.data.loadGrowth(), root.GC.data.loadAcademies()]).then(
      (list) => {
        const data = list[0];
        data.academies = list[2]; // 사관학교 참고 정보 (3단계 점검에서 확인)
        try {
          render(run(data, list[1]), data);
        } catch (e) {
          showError('검증 중 오류: ' + e.message);
        }
      },
      (err) => showError(root.GC.data.errorMessage(err))
    );
  }

  const api = {
    CONVERT_CASES: CONVERT_CASES, SCENARIO_CASE: SCENARIO_CASE,
    STEP2_CASES: STEP2_CASES, STEP3_CASES: STEP3_CASES, STEP4_CASES: STEP4_CASES, STEP5_CASES: STEP5_CASES, STEP6_CASES: STEP6_CASES, run: run,
  };
  const GC = (root.GC = root.GC || {});
  GC.tests = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
  }
})(typeof window !== 'undefined' ? window : globalThis);
