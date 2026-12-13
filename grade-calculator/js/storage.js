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
        st.setItem(key, JSON.stringify(value));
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
        return true;
      } catch (e) {
        return false;
      }
    }

    return { isAvailable: isAvailable, load: load, save: save, remove: remove };
  }

  const api = create(() => root.localStorage);
  api.create = create;

  const GC = (root.GC = root.GC || {});
  GC.storage = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
