/*
 * grades.js — 내신 입력값 → 학기 평균·누적 평균 (화면 코드와 분리)
 *
 * 규칙: CLAUDE.md "화면 구성 2. 내신 입력", "계산 규칙 3-1"
 * - 학기 칸 5개 (1-1, 1-2, 2-1, 2-2, 3-1). 값을 넣은 학기 = 완료 학기, 완료 학기 수가 환산의 semesters.
 * - 학기 평균 입력: 학기별 5등급 평균(1.00~5.00), 선택으로 학기 학점 수(기본은 같은 비중)
 * - 과목별 입력: 과목명·학점·등급(1~5) → 학기 평균 = Σ(등급×학점) / Σ학점
 * - 학기 평균·누적 평균은 학점 가중 평균, 내부는 반올림하지 않는다 (표시는 convert.fmt2)
 *
 * 입력값은 사용자가 친 글자(문자열) 그대로 보관하고, 계산할 때만 숫자로 바꾼다.
 * 먼저 js/convert.js를 불러와야 한다 (학점 가중 평균을 같이 쓴다).
 */
(function (root) {
  'use strict';

  const SEMESTERS = [
    { key: '1-1', label: '1학년 1학기' },
    { key: '1-2', label: '1학년 2학기' },
    { key: '2-1', label: '2학년 1학기' },
    { key: '2-2', label: '2학년 2학기' },
    { key: '3-1', label: '3학년 1학기' },
  ];
  const KEYS = SEMESTERS.map((s) => s.key);
  const MODES = ['avg', 'subject']; // 학기 평균 입력 / 과목별 입력

  // 입력할 수 있는 범위 (5등급제)
  const LIMITS = {
    avgMin: 1, // 학기 평균
    avgMax: 5,
    semCreditsMax: 60, // 학기 학점 수 (선택)
    subjCreditsMax: 10, // 과목 학점
    grades: ['1', '2', '3', '4', '5'], // 과목 등급
    maxSubjects: 20, // 한 학기 과목 수
    nameLength: 20, // 과목명 글자 수
    numberLength: 8, // 숫자 칸 글자 수
  };

  const MSG = {
    avg: '1.00~5.00 사이 숫자로 넣어 주세요.',
    semCredits: '학점 수는 0보다 크고 ' + LIMITS.semCreditsMax + ' 이하인 숫자로 넣어 주세요.',
    subjCredits: '학점은 0보다 크고 ' + LIMITS.subjCreditsMax + ' 이하인 숫자로 넣어 주세요.',
    grade: '등급은 1~5 중에서 골라 주세요.',
  };

  function convertApi() {
    if (root.GC && root.GC.convert) return root.GC.convert;
    throw new Error('js/convert.js를 grades.js보다 먼저 불러와야 합니다.');
  }

  // ---------------------------------------------------------------------------
  // 숫자 읽기
  // ---------------------------------------------------------------------------
  const NUMBER_RE = /^(\d+\.?\d*|\.\d+)$/;

  /**
   * 사용자가 친 글자를 숫자로 읽는다. 쉼표는 소수점으로 본다("2,5" → 2.5).
   * @returns {{empty: true} | {error: true} | {value: number}}
   */
  function parseNumber(text) {
    if (text == null) return { empty: true };
    const s = String(text).trim().replace(/,/g, '.');
    if (s === '') return { empty: true };
    if (!NUMBER_RE.test(s)) return { error: true };
    return { value: Number(s) };
  }

  function isBlank(text) {
    return text == null || String(text).trim() === '';
  }

  // ---------------------------------------------------------------------------
  // 학기 평균 입력
  // ---------------------------------------------------------------------------
  /**
   * 한 학기의 {avg, credits} 입력을 검사한다.
   * status: 'empty'(비어 있음) | 'ok'(완료 학기) | 'invalid'(평균이 잘못됨)
   * 학점 수가 잘못되면 평균은 쓰고 학점 수만 뺀다(errors.credits로 알림).
   */
  function checkAvgEntry(entry) {
    const e = entry || {};
    const a = parseNumber(e.avg);
    const c = parseNumber(e.credits);
    const errors = {};
    let avg = null;
    let credits = null;
    if (!a.empty) {
      if (a.error || a.value < LIMITS.avgMin || a.value > LIMITS.avgMax) errors.avg = MSG.avg;
      else avg = a.value;
    }
    if (!c.empty) {
      if (c.error || !(c.value > 0 && c.value <= LIMITS.semCreditsMax)) errors.credits = MSG.semCredits;
      else credits = c.value;
    }
    return {
      status: avg != null ? 'ok' : errors.avg ? 'invalid' : 'empty',
      avg: avg,
      credits: avg != null ? credits : null,
      errors: errors,
      problems: Object.keys(errors).length,
      incomplete: 0,
    };
  }

  // ---------------------------------------------------------------------------
  // 과목별 입력
  // ---------------------------------------------------------------------------
  function blankRow() {
    return { name: '', credits: '', grade: '' };
  }

  /**
   * 과목 한 줄을 검사한다.
   * status: 'blank'(아무것도 안 씀) | 'incomplete'(학점이나 등급이 빠짐) | 'invalid'(값이 잘못됨) | 'ok'
   */
  function checkSubjectRow(row) {
    const r = row || {};
    const c = parseNumber(r.credits);
    const g = isBlank(r.grade) ? '' : String(r.grade).trim();
    if (isBlank(r.name) && c.empty && g === '') return { status: 'blank', errors: {} };

    const errors = {};
    let credits = null;
    let grade = null;
    if (!c.empty) {
      if (c.error || !(c.value > 0 && c.value <= LIMITS.subjCreditsMax)) errors.credits = MSG.subjCredits;
      else credits = c.value;
    }
    if (g !== '') {
      if (LIMITS.grades.indexOf(g) < 0) errors.grade = MSG.grade;
      else grade = Number(g);
    }
    if (errors.credits || errors.grade) return { status: 'invalid', errors: errors };
    if (credits == null || grade == null) {
      const missing = [];
      if (credits == null) missing.push('학점');
      if (grade == null) missing.push('등급');
      return { status: 'incomplete', errors: errors, missing: missing };
    }
    return { status: 'ok', errors: errors, credits: credits, grade: grade };
  }

  /**
   * 한 학기의 과목 목록 → 학기 평균 = Σ(등급×학점) / Σ학점 (제대로 채운 과목만).
   * status: 'ok' | 'invalid' | 'incomplete' | 'empty'
   */
  function checkSubjectSemester(rows) {
    const list = (rows || []).map(checkSubjectRow);
    const ok = list.filter((r) => r.status === 'ok');
    const invalid = list.filter((r) => r.status === 'invalid').length;
    const incomplete = list.filter((r) => r.status === 'incomplete').length;
    let status;
    let avg = null;
    let credits = null;
    if (ok.length) {
      status = 'ok';
      credits = ok.reduce((n, r) => n + r.credits, 0);
      avg = convertApi().weightedAverage(ok.map((r) => r.grade), ok.map((r) => r.credits));
    } else {
      status = invalid ? 'invalid' : incomplete ? 'incomplete' : 'empty';
    }
    return {
      status: status,
      avg: avg,
      credits: credits,
      rows: list,
      subjectCount: ok.length,
      problems: invalid,
      incomplete: incomplete,
    };
  }

  // ---------------------------------------------------------------------------
  // 상태 (localStorage에 그대로 저장하는 모양)
  // ---------------------------------------------------------------------------
  function emptyState() {
    const avg = {};
    const subjects = {};
    KEYS.forEach((k) => {
      avg[k] = { avg: '', credits: '' };
      subjects[k] = [];
    });
    return { v: 1, mode: 'avg', avg: avg, subjects: subjects, subjectSem: KEYS[0] };
  }

  function text(x, max) {
    return typeof x === 'string' || typeof x === 'number' ? String(x).slice(0, max) : '';
  }

  /** 저장값이 비었거나 망가져도 항상 올바른 모양의 상태를 돌려준다. */
  function normalizeState(raw) {
    const s = emptyState();
    if (!raw || typeof raw !== 'object') return s;
    if (MODES.indexOf(raw.mode) >= 0) s.mode = raw.mode;
    if (KEYS.indexOf(raw.subjectSem) >= 0) s.subjectSem = raw.subjectSem;
    KEYS.forEach((k) => {
      const a = raw.avg && typeof raw.avg === 'object' ? raw.avg[k] : null;
      if (a && typeof a === 'object') {
        s.avg[k] = { avg: text(a.avg, LIMITS.numberLength), credits: text(a.credits, LIMITS.numberLength) };
      }
      const rows = raw.subjects && typeof raw.subjects === 'object' ? raw.subjects[k] : null;
      if (Array.isArray(rows)) {
        s.subjects[k] = rows
          .filter((r) => r && typeof r === 'object')
          .slice(0, LIMITS.maxSubjects)
          .map((r) => ({
            name: text(r.name, LIMITS.nameLength),
            credits: text(r.credits, LIMITS.numberLength),
            grade: text(r.grade, 2),
          }));
      }
    });
    return s;
  }

  /** 그 입력 방식에 무엇이라도 넣었는지 */
  function hasData(state, mode) {
    const s = normalizeState(state);
    if (mode === 'avg') return KEYS.some((k) => !isBlank(s.avg[k].avg) || !isBlank(s.avg[k].credits));
    return KEYS.some((k) => s.subjects[k].some((r) => checkSubjectRow(r).status !== 'blank'));
  }

  // ---------------------------------------------------------------------------
  // 요약: 지금 고른 입력 방식으로 계산
  // ---------------------------------------------------------------------------
  /**
   * @returns {{
   *   mode, semesters[{key,label,status,avg,credits,errors|rows,...}],
   *   completedKeys, completedCount, done: number[], doneCredits: number[]|null,
   *   current: number|null,          // 5등급 누적 평균 (반올림 안 함)
   *   weighting: 'credits'|'equal'|'equal-partial'|null,
   *   gaps: string[],                // 완료 학기 사이에 빈 학기
   *   problems, incomplete, otherModeHasData
   * }}
   * weighting: 끝난 학기 모두에 학점 수가 있으면 학점 가중, 하나도 없으면 같은 비중,
   *            일부만 있으면 같은 비중으로 계산하고 'equal-partial'로 알린다.
   *            (과목별 입력은 학기 학점 = 과목 학점의 합이라 항상 학점 가중)
   */
  function summarize(state) {
    const s = normalizeState(state);
    const semesters = SEMESTERS.map((meta) => {
      const r = s.mode === 'avg' ? checkAvgEntry(s.avg[meta.key]) : checkSubjectSemester(s.subjects[meta.key]);
      return Object.assign({ key: meta.key, label: meta.label }, r);
    });
    const done = semesters.filter((x) => x.status === 'ok');
    const withCredits = done.filter((x) => x.credits != null).length;

    let weighting = null;
    let current = null;
    let doneCredits = null;
    if (done.length) {
      if (withCredits === done.length) {
        weighting = 'credits';
        doneCredits = done.map((x) => x.credits);
      } else {
        weighting = withCredits ? 'equal-partial' : 'equal';
      }
      current = convertApi().weightedAverage(done.map((x) => x.avg), doneCredits);
    }

    let last = -1;
    semesters.forEach((x, i) => {
      if (x.status === 'ok') last = i;
    });
    const gaps = semesters.slice(0, Math.max(0, last)).filter((x) => x.status !== 'ok').map((x) => x.key);

    return {
      mode: s.mode,
      semesters: semesters,
      completedKeys: done.map((x) => x.key),
      completedCount: done.length,
      done: done.map((x) => x.avg),
      doneCredits: doneCredits,
      current: current,
      weighting: weighting,
      gaps: gaps,
      problems: semesters.reduce((n, x) => n + x.problems, 0),
      incomplete: semesters.reduce((n, x) => n + x.incomplete, 0),
      otherModeHasData: hasData(s, s.mode === 'avg' ? 'subject' : 'avg'),
    };
  }

  const api = {
    SEMESTERS: SEMESTERS,
    KEYS: KEYS,
    MODES: MODES,
    LIMITS: LIMITS,
    MSG: MSG,
    parseNumber: parseNumber,
    checkAvgEntry: checkAvgEntry,
    blankRow: blankRow,
    checkSubjectRow: checkSubjectRow,
    checkSubjectSemester: checkSubjectSemester,
    emptyState: emptyState,
    normalizeState: normalizeState,
    hasData: hasData,
    summarize: summarize,
  };

  const GC = (root.GC = root.GC || {});
  GC.grades = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
