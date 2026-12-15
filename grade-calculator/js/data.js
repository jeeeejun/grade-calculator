/*
 * data.js — data/*.json 불러오기
 *
 * 세 파일을 fetch로 한꺼번에 읽는다. 숫자는 손대지 않고 그대로 넘긴다.
 * 목표 계획 페이지(goal.html)는 상승폭 추정(growth.json)을 loadGrowth로 따로 읽는다.
 * 계산기 결과의 사관학교 참고 카드는 academies.json을 loadAcademies로 따로 읽는다(못 읽어도 계산기는 그대로).
 * 브라우저는 파일을 더블클릭해서 연 페이지(file://)의 fetch를 막으므로,
 * GitHub Pages 주소나 로컬 서버로 열어야 한다. 실패하면 그 안내를 보여 준다.
 */
(function (root) {
  'use strict';

  const FILES = {
    conversion: 'data/conversion.json',
    universities: 'data/universities.json',
    departments: 'data/departments.json',
  };
  const GROWTH_FILE = 'data/growth.json';
  const ACADEMY_FILE = 'data/academies.json'; // 사관학교 참고 정보(비공식 추정 포함)

  function fetchJson(path) {
    return fetch(path, { cache: 'no-cache' }).then((res) => {
      if (!res.ok) throw new Error(path + ' 파일을 읽지 못했습니다 (응답 ' + res.status + ')');
      return res.json();
    });
  }

  /** 필요한 항목이 있는지만 확인한다 (값은 검사·수정하지 않음). */
  function checkShape(data) {
    const c = data.conversion;
    const missing = [];
    if (!c || !c.fiveToCum || !c.semesterRatio || !c.cumToNine) missing.push('conversion.json');
    if (!data.universities || !Array.isArray(data.universities.universities)) missing.push('universities.json');
    if (!data.departments || !Array.isArray(data.departments.categories)) missing.push('departments.json');
    if (missing.length) throw new Error(missing.join(', ') + ' 형식이 예상과 다릅니다');
    return data;
  }

  /** @returns {Promise<{conversion, universities, departments}>} */
  function loadAll() {
    const keys = Object.keys(FILES);
    return Promise.all(keys.map((k) => fetchJson(FILES[k])))
      .then((list) => {
        const data = {};
        keys.forEach((k, i) => {
          data[k] = list[i];
        });
        return checkShape(data);
      });
  }

  /** 목표 계획 페이지용 상승폭 추정 (data/growth.json). 형식만 확인한다. */
  function loadGrowth() {
    return fetchJson(GROWTH_FILE).then((g) => {
      const efforts = g && Array.isArray(g.efforts) ? g.efforts : [];
      const ok = ['keep', 'steady', 'max'].every((id) => efforts.some((e) => e.id === id)) &&
        efforts.every((e) => e.steps === null || (Array.isArray(e.steps) && e.steps.length > 0));
      if (!ok) throw new Error('growth.json 형식이 예상과 다릅니다');
      return g;
    });
  }

  /**
   * 사관학교 참고 정보 (data/academies.json). 형식만 확인한다.
   * 계산기 결과의 ‘사관학교(참고)’ 카드에만 쓰고, 대학 판정(universities.json)과 섞지 않는다.
   */
  function loadAcademies() {
    return fetchJson(ACADEMY_FILE).then((a) => {
      const list = a && Array.isArray(a.academies) ? a.academies : [];
      const ids = (a && Array.isArray(a.sources) ? a.sources : []).map((s) => s.id);
      const ok = list.length > 0 && list.every((x) => x.id && x.name && Array.isArray(x.selection) &&
        (x.estimate === null || (x.estimate && typeof x.estimate.low === 'number' && typeof x.estimate.high === 'number' &&
          (x.estimate.sources || []).every((id) => ids.indexOf(id) >= 0))));
      if (!ok) throw new Error('academies.json 형식이 예상과 다릅니다');
      return a;
    });
  }

  /** 화면에 보여 줄 실패 안내 */
  function errorMessage(err) {
    if (root.location && root.location.protocol === 'file:') {
      return '파일을 더블클릭해서 열면(file://) 브라우저가 데이터 읽기를 막습니다. ' +
        'GitHub Pages 주소나 로컬 서버(python3 -m http.server)로 열어 주세요.';
    }
    return '데이터를 불러오지 못했습니다: ' + (err && err.message ? err.message : err);
  }

  /** 개수 요약: 대학 수, 모집단위 수, 학과 분류 수, 학과명 수, 기준 정보 */
  function summary(data) {
    const univs = data.universities.universities;
    const meta = data.universities.meta || {};
    return {
      univCount: univs.length,
      unitCount: univs.reduce((n, u) => n + (u.depts ? u.depts.length : 0), 0),
      categoryCount: data.departments.categories.length,
      deptNameCount: (data.departments.departments || []).length,
      source: meta.source || '',
      collectedAt: meta.collectedAt || '',
      warning: meta.warning || '',
    };
  }

  const api = {
    FILES: FILES, GROWTH_FILE: GROWTH_FILE, ACADEMY_FILE: ACADEMY_FILE,
    loadAll: loadAll, loadGrowth: loadGrowth, loadAcademies: loadAcademies, errorMessage: errorMessage, summary: summary,
  };

  const GC = (root.GC = root.GC || {});
  GC.data = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
