/*
 * storage.js — 입력값을 이 기기(브라우저)의 localStorage에만 저장
 *
 * CLAUDE.md 기술 규칙: 입력값은 localStorage에만 저장, try/catch로 감싸기.
 * 사생활 보호 모드·저장 공간 부족·쿠키 차단 등으로 localStorage가 막혀도
 * 오류를 내지 않고 '저장 안 됨'으로만 처리한다. 이름·학번 같은 개인정보는 다루지 않는다.
 */
(function (root) {
  'use strict';

  /**
   * getStore: 저장소 객체(getItem/setItem/removeItem)를 돌려주는 함수.
   * 테스트에서는 가짜 저장소를 넣어 쓴다.
   */
  function create(getStore) {
    const seen = {}; // 이 페이지가 마지막으로 읽거나 쓴 글자 그대로 (다른 탭·페이지에서 바뀌었는지 보려고)

    function store() {
      try {
        return getStore() || null; // localStorage에 손대는 순간 오류가 나는 브라우저도 있다
      } catch (e) {
        return null;
      }
    }

    /** 실제로 쓰고 지울 수 있는지 확인 */
    function isAvailable() {
      const st = store();
      if (!st) return false;
      try {
        const k = '__grade_calculator_test__';
        st.setItem(k, '1');
        st.removeItem(k);
        return true;
      } catch (e) {
        return false;
      }
    }

    /** 저장된 값(JSON)을 읽는다. 없거나 망가졌으면 fallback */
    function load(key, fallback) {
      const st = store();
      if (!st) return fallback;
      try {
        const raw = st.getItem(key);
        seen[key] = raw;
        return raw == null ? fallback : JSON.parse(raw);
      } catch (e) {
        return fallback;
      }
    }

    /** @returns {boolean} 저장했으면 true */
    function save(key, value) {
      const st = store();
      if (!st) return false;
      try {
        const raw = JSON.stringify(value);
        st.setItem(key, raw);
        seen[key] = raw;
        return true;
      } catch (e) {
        return false;
      }
    }

    /** @returns {boolean} 지웠으면 true */
    function remove(key) {
      const st = store();
      if (!st) return false;
      try {
        st.removeItem(key);
        seen[key] = null;
        return true;
      } catch (e) {
        return false;
      }
    }

    /**
     * 이 페이지가 읽거나 쓴 뒤에 다른 탭·다른 페이지가 값을 바꿨는지.
     * (내신 계산기에서 내신을 고치고 '뒤로 가기'로 목표 페이지에 돌아온 경우 등)
     */
    function changedOutside(keys) {
      const st = store();
      if (!st) return false;
      try {
        return keys.some((k) => Object.prototype.hasOwnProperty.call(seen, k) && st.getItem(k) !== seen[k]);
      } catch (e) {
        return false;
      }
    }

    return { isAvailable: isAvailable, load: load, save: save, remove: remove, changedOutside: changedOutside };
  }

  /**
   * 두 페이지가 같은 내신을 쓰므로, 다른 탭에서 고쳤거나 '뒤로 가기'로 예전 화면이 다시 보일 때
   * 저장값이 바뀌었으면 페이지를 새로 읽는다. 그러지 않으면 예전 화면의 값으로 새 값을 덮어쓸 수 있다.
   * (브라우저 전용, 화면 코드에서 부른다)
   */
  function watchOutside(api, keys) {
    const doc = root.document;
    if (!doc || !root.addEventListener) return;
    const check = () => {
      if (doc.visibilityState !== 'hidden' && api.changedOutside(keys)) root.location.reload();
    };
    root.addEventListener('pageshow', (e) => {
      if (e.persisted) check();
    });
    root.addEventListener('storage', check);
    doc.addEventListener('visibilitychange', check);
  }

  const api = create(() => root.localStorage);
  api.create = create;
  api.watchOutside = (keys) => watchOutside(api, keys);
  /** 두 페이지(index.html 계산기, goal.html 목표 계획)가 같이 쓰는 저장 이름 */
  api.KEYS = {
    input: 'grade-calculator:v1:input',
    filters: 'grade-calculator:v1:filters',
    depts: 'grade-calculator:v1:depts',
    goal: 'grade-calculator:v1:goal',
    scenario: 'grade-calculator:v1:scenario', // 계산기 결과의 계산 방식 탭(A·B·C)과 B·C 값
    track: 'grade-calculator:v1:track', // 계산기 결과의 전형 탭(교과·종합·종합 2)
  };

  const GC = (root.GC = root.GC || {});
  GC.storage = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
