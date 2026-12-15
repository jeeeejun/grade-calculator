/*
 * dept-search.js — 학과 검색과 학과 선택 (화면 코드와 분리)
 *
 * CLAUDE.md "화면 구성 1. 시작 화면 — 학과 선택 영역"
 * - 검색 대상: 분류 이름, 분류 키워드, 실제 학과명(departments.json의 departments)
 * - synonyms로 줄임말 처리 (예: 컴공→컴퓨터, 전전→전기전자, 데사→데이터사이언스, 의대→의예)
 * - 결과는 '분류'와 '학과명'을 나눠 돌려준다.
 * - 분류를 고르면 그 분류 전체, 학과명을 고르면 그 이름이 들어간 학과만 비교한다.
 *
 * '이름이 들어간'의 기준: 고른 이름이 학과명의 첫머리, 띄어쓰기·괄호·가운뎃점 뒤,
 * 또는 영문↔한글이 바뀌는 자리에서 시작해야 한다. 한국어는 낱말이 붙어 있어서
 * 글자만 이어 보면 '화학과'가 '역사문화학과' 속에, '약학과'가 '혁신신약학과' 속에 들어가 버리기 때문이다.
 *   경영학과 → 경영학과, 경영학과(글로벌테크노경영), Hospitality경영학과 (글로벌경영학과는 아님)
 *   약학과   → 약학과, 약학과(6년제)
 * 줄임말 그대로 찾을 때도 같은 기준을 쓴다 (기공 → 기계로 풀어 찾고, '전기공학'처럼 가운데 걸린 것은 뺌).
 *
 * 분류·키워드·줄임말·학과명은 data/departments.json, 학과 목록은 data/universities.json 그대로 쓴다.
 */
(function (root) {
  'use strict';

  /** 비교할 때 없애는 글자: 띄어쓰기, 가운뎃점, 괄호, 문장부호 */
  const SEP_RE = /[\s·•‧∙・ㆍ･&()\[\]{}\-_\/\\.,+:;'"`~!?<>|]/;
  const KO_RE = /[가-힣ㄱ-ㅎㅏ-ㅣ]/;
  const EN_RE = /[a-z0-9]/;
  /** 한글 자판으로 치는 중 끝에 남는 낱자(예: '컴ㄱ'의 ㄱ)는 빼고 찾는다 */
  const TRAILING_JAMO_RE = /[ㄱ-ㅎㅏ-ㅣ]+$/;
  /** '컴공과', '사범대', '간호학과'처럼 줄임말 뒤에 붙는 말 (긴 것부터) */
  const SUFFIXES = ['학과', '학부', '대학', '전공', '계열', '과', '대'];
  /** 한 번에 고를 수 있는 학과(분류·학과명) 수 */
  const MAX_ITEMS = 10;

  function script(ch) {
    if (KO_RE.test(ch)) return 'ko';
    if (EN_RE.test(ch)) return 'en';
    return 'etc';
  }

  /**
   * 이름 준비: 비교용 글자(norm: 소문자, 띄어쓰기·문장부호 없음)와
   * 각 글자가 낱말 첫머리인지(starts[i]: 맨 앞, 띄어쓰기·문장부호 뒤, 영문↔한글이 바뀌는 자리)
   */
  function prepare(raw) {
    const text = String(raw == null ? '' : raw).toLowerCase();
    let norm = '';
    const starts = [];
    let prev = null;
    let afterSep = true;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (SEP_RE.test(ch)) {
        afterSep = true;
        continue;
      }
      const s = script(ch);
      starts.push(afterSep || s !== prev);
      norm += ch;
      prev = s;
      afterSep = false;
    }
    return { norm: norm, starts: starts };
  }

  function normalize(raw) {
    return prepare(raw).norm;
  }

  /** q가 p(prepare 결과) 안에서 낱말 첫머리에서 시작하는 첫 위치, 없으면 -1 */
  function indexAtStart(p, q) {
    if (!q) return -1;
    let i = p.norm.indexOf(q);
    while (i >= 0) {
      if (p.starts[i]) return i;
      i = p.norm.indexOf(q, i + 1);
    }
    return -1;
  }

  /** q가 p의 맨 앞·맨 끝·낱말 첫머리에 있는지 (분류 이름·키워드 비교용: '자유전공' 속 '유전' 같은 것은 아님) */
  function atEdge(p, q) {
    if (!q || p.norm.length < q.length) return false;
    return p.norm.slice(0, q.length) === q || p.norm.slice(-q.length) === q || indexAtStart(p, q) >= 0;
  }

  // ---------------------------------------------------------------------------
  // 찾기용 목록 (데이터마다 한 번 만든다)
  // ---------------------------------------------------------------------------
  const cache = typeof WeakMap === 'function' ? new WeakMap() : null;

  function synonymList(dict) {
    const list = [];
    if (!dict || typeof dict !== 'object' || Array.isArray(dict)) return list;
    Object.keys(dict).forEach((k) => {
      const v = dict[k];
      if (typeof v !== 'string') return;
      const key = normalize(k);
      const value = normalize(v);
      if (key && value) list.push({ key: key, value: value, rawKey: k, rawValue: v });
    });
    return list;
  }

  function distinctUnivs(units, list) {
    const seen = Object.create(null);
    let n = 0;
    list.forEach((i) => {
      const u = units[i].univIndex;
      if (!seen[u]) {
        seen[u] = true;
        n++;
      }
    });
    return n;
  }

  function build(data) {
    const deps = data.departments || {};
    const univs = (data.universities && data.universities.universities) || [];

    // 모집단위 (대학 순서 → 대학 안 학과 순서)
    const units = [];
    univs.forEach((u, ui) => {
      (u.depts || []).forEach((d, di) => {
        units.push({ univIndex: ui, deptIndex: di, cat: d.cat, p: prepare(d.name) });
      });
    });

    const categories = [];
    const catById = Object.create(null);
    (deps.categories || []).forEach((c, order) => {
      const entry = {
        id: c.id,
        name: c.name,
        field: c.field || '',
        order: order,
        p: prepare(c.name),
        // 이름 조각: '교육·사범' → 교육, 사범 ('수학교육'처럼 검색어 끝에 붙은 조각도 찾으려고)
        parts: String(c.name || '').split(new RegExp(SEP_RE.source + '+')).map(normalize).filter((s) => s.length >= 2),
        keywords: (c.keywords || []).map((k) => ({ raw: k, p: prepare(k) })).filter((k) => k.p.norm),
        units: [],
        univCount: 0,
      };
      categories.push(entry);
      catById[c.id] = entry;
    });
    units.forEach((u, i) => {
      if (catById[u.cat]) catById[u.cat].units.push(i);
    });
    categories.forEach((c) => {
      c.univCount = distinctUnivs(units, c.units);
    });

    const names = [];
    const nameSet = Object.create(null);
    (deps.departments || []).forEach((n, order) => {
      if (!n || typeof n.name !== 'string' || nameSet[n.name]) return;
      const c = catById[n.cat];
      const entry = {
        name: n.name,
        cat: n.cat,
        catName: c ? c.name : '',
        field: c ? c.field : '',
        univCount: Array.isArray(n.univs) ? n.univs.length : 0, // 이름이 똑같은 학과가 있는 대학 수 (정렬용)
        order: order,
        p: prepare(n.name),
      };
      names.push(entry);
      nameSet[n.name] = entry;
    });

    const synonyms = synonymList(deps.synonyms);
    const synMap = Object.create(null);
    synonyms.forEach((s) => {
      if (!synMap[s.key]) synMap[s.key] = s;
    });

    return {
      units: units,
      categories: categories,
      catById: catById,
      names: names,
      nameSet: nameSet,
      synonyms: synonyms,
      synMap: synMap,
      nameUnits: Object.create(null), // 학과명 → 모집단위 번호들 (처음 물어볼 때 계산)
    };
  }

  function index(data) {
    if (!data || !data.universities || !data.departments) throw new Error('데이터가 없습니다.');
    const key = data.universities;
    const hit = cache ? cache.get(key) : null;
    if (hit && hit.departments === data.departments) return hit.index;
    const idx = build(data);
    if (cache) cache.set(key, { departments: data.departments, index: idx });
    return idx;
  }

  // ---------------------------------------------------------------------------
  // 검색
  // ---------------------------------------------------------------------------
  /**
   * 검색어 풀기: [원래 검색어] + (줄임말이면) [풀어 쓴 말]
   * 줄임말이 뜻이 다른 말로 풀리면(컴공→컴퓨터) 원래 검색어는 낱말 첫머리에서만 찾는다(strict).
   * 검색어 끝의 학과·학부·과·대 등은 떼고도 줄임말을 찾는다(컴공과 → 컴공 → 컴퓨터).
   */
  function expand(idx, raw) {
    const text = normalize(raw).replace(TRAILING_JAMO_RE, '');
    const out = { text: text, variants: [], synonym: null };
    if (!text) return out;
    const original = { text: text, strict: false, p: prepare(text) };
    out.variants.push(original);
    const bases = [text];
    SUFFIXES.forEach((s) => {
      if (text.length > s.length && text.slice(-s.length) === s) bases.push(text.slice(0, -s.length));
    });
    for (let i = 0; i < bases.length; i++) {
      const syn = idx.synMap[bases[i]];
      if (!syn) continue;
      if (syn.value !== syn.key) {
        original.strict = true;
        out.synonym = { from: syn.rawKey, to: syn.rawValue };
      }
      if (syn.value !== text) out.variants.push({ text: syn.value, strict: false, p: prepare(syn.value) });
      break;
    }
    return out;
  }

  /** -1: 없음, 0: 낱말 가운데에만 있음, 1: 낱말 첫머리에 있음 */
  function hit(p, v) {
    if (v.strict) return indexAtStart(p, v.text) >= 0 ? 1 : -1;
    if (p.norm.indexOf(v.text) < 0) return -1;
    return indexAtStart(p, v.text) >= 0 ? 1 : 0;
  }

  /** 분류 이름·키워드 안에 검색어가 있는지: 줄임말 그대로면 낱말 첫머리, 아니면 맨 앞·맨 끝·낱말 첫머리 */
  function inLabel(p, v) {
    return v.strict ? indexAtStart(p, v.text) >= 0 : atEdge(p, v.text);
  }

  /**
   * 분류가 검색어에 맞는지.
   * rank 0: 이름이나 키워드와 똑같음, 1: 이름에 들어 있음,
   *      2: 키워드에 들어 있음(2글자 이상) 또는 검색어 앞·뒤에 키워드·이름 조각이 붙어 있음(데이터사이언스 → 데이터, 수학교육 → 교육)
   */
  function matchCategory(cat, variants) {
    let best = null;
    const consider = (rank, by, keyword) => {
      if (!best || rank < best.rank) best = { rank: rank, by: by, keyword: keyword || null };
    };
    variants.forEach((v) => {
      if (cat.p.norm === v.text) consider(0, 'name');
      else if (inLabel(cat.p, v)) consider(1, 'name');
      else if (!v.strict && cat.parts.some((part) => atEdge(v.p, part))) consider(2, 'name');
      cat.keywords.forEach((k) => {
        if (k.p.norm === v.text) consider(0, 'keyword', k.raw);
        else if (v.text.length >= 2 && inLabel(k.p, v)) consider(2, 'keyword', k.raw);
        else if (!v.strict && atEdge(v.p, k.p.norm)) consider(2, 'keyword', k.raw);
      });
    });
    return best;
  }

  /**
   * @returns {{
   *   query, text,                 // 받은 검색어, 비교용으로 바꾼 검색어
   *   variants: [{text, strict}],  // 실제로 찾은 말
   *   synonym: {from, to}|null,    // 줄임말을 풀었으면 (화면 안내용)
   *   categories: [{id, name, field, units, univs, rank, by: 'name'|'keyword', keyword}],
   *   names: [{name, cat, catName, field, univCount, tier, catMatch}]
   * }}
   * 학과명 정렬: 이름 전체가 같음 → 낱말 첫머리에서 맞음 → 가운데에서 맞음,
   *   같은 줄에서는 검색어에 맞은 분류의 학과 먼저, 그다음 그 이름의 학과가 있는 대학이 많은 순, 짧은 이름 순.
   */
  function search(data, raw) {
    const idx = index(data);
    const q = expand(idx, raw);
    const res = {
      query: String(raw == null ? '' : raw),
      text: q.text,
      variants: q.variants,
      synonym: q.synonym,
      categories: [],
      names: [],
    };
    if (!q.text) return res;

    const catSet = Object.create(null);
    idx.categories.forEach((c) => {
      if (!c.units.length) return; // 학과가 하나도 없는 분류(기타)는 고를 게 없다
      const m = matchCategory(c, q.variants);
      if (!m) return;
      catSet[c.id] = true;
      res.categories.push({
        id: c.id, name: c.name, field: c.field, units: c.units.length, univs: c.univCount,
        rank: m.rank, by: m.by, keyword: m.keyword, order: c.order,
      });
    });
    res.categories.sort((a, b) => a.rank - b.rank || a.order - b.order);

    const found = [];
    idx.names.forEach((n) => {
      let best = -1;
      q.variants.forEach((v) => {
        best = Math.max(best, hit(n.p, v));
      });
      if (best < 0) return;
      const exact = q.variants.some((v) => n.p.norm === v.text);
      found.push({ n: n, tier: exact ? 0 : best === 1 ? 1 : 2, catMatch: !!catSet[n.cat] });
    });
    found.sort((a, b) => a.tier - b.tier ||
      Number(b.catMatch) - Number(a.catMatch) ||
      b.n.univCount - a.n.univCount ||
      a.n.p.norm.length - b.n.p.norm.length ||
      a.n.order - b.n.order);
    res.names = found.map((f) => ({
      name: f.n.name, cat: f.n.cat, catName: f.n.catName, field: f.n.field, univCount: f.n.univCount,
      tier: f.tier, catMatch: f.catMatch,
    }));
    return res;
  }

  /** 검색어가 비었을 때 보여 줄 분류 전체 (학과가 있는 분류만, 데이터 순서) */
  function browse(data) {
    return index(data).categories
      .filter((c) => c.units.length)
      .map((c) => ({ id: c.id, name: c.name, field: c.field, units: c.units.length, univs: c.univCount }));
  }

  // ---------------------------------------------------------------------------
  // 학과 선택 → 비교할 모집단위
  // ---------------------------------------------------------------------------
  /** 고른 것 하나: {type: 'cat', id} | {type: 'name', name} */
  function itemKey(item) {
    return item.type + ':' + (item.type === 'cat' ? item.id : item.name);
  }

  function unitIndices(idx, item) {
    if (item.type === 'cat') {
      const c = idx.catById[item.id];
      return c ? c.units : [];
    }
    if (item.type === 'name') {
      if (!idx.nameUnits[item.name]) {
        const q = normalize(item.name);
        const list = [];
        idx.units.forEach((u, i) => {
          if (indexAtStart(u.p, q) >= 0) list.push(i);
        });
        idx.nameUnits[item.name] = list;
      }
      return idx.nameUnits[item.name];
    }
    return [];
  }

  /**
   * 고른 것들에 들어가는 모집단위 (겹치면 한 번만, 대학 순서 → 학과 순서)
   * @returns {[{univIndex, deptIndex}]}
   */
  function unitsFor(data, items) {
    const idx = index(data);
    const seen = Object.create(null);
    const list = [];
    (items || []).forEach((it) => {
      unitIndices(idx, it).forEach((i) => {
        if (!seen[i]) {
          seen[i] = true;
          list.push(i);
        }
      });
    });
    list.sort((a, b) => a - b);
    return list.map((i) => ({ univIndex: idx.units[i].univIndex, deptIndex: idx.units[i].deptIndex }));
  }

  /** 고른 것 하나의 설명: 이름, 종류, 비교할 학과 수·대학 수 */
  function itemInfo(data, item) {
    const idx = index(data);
    const list = unitIndices(idx, item);
    const info = { key: itemKey(item), type: item.type, label: '', typeLabel: '', units: list.length, univs: distinctUnivs(idx.units, list), catName: '', field: '' };
    if (item.type === 'cat') {
      const c = idx.catById[item.id];
      info.label = c ? c.name : item.id;
      info.typeLabel = '분류';
      info.catName = info.label;
      info.field = c ? c.field : '';
    } else {
      const n = idx.nameSet[item.name];
      info.label = item.name;
      info.typeLabel = '학과명';
      info.catName = n ? n.catName : '';
      info.field = n ? n.field : '';
    }
    return info;
  }

  /** 고른 것 전체가 비교하는 학과 수·대학 수 */
  function selectionInfo(data, items) {
    const refs = unitsFor(data, items);
    const seen = Object.create(null);
    refs.forEach((r) => {
      seen[r.univIndex] = true;
    });
    return { units: refs.length, univs: Object.keys(seen).length };
  }

  function cleanItem(idx, it) {
    if (!it || typeof it !== 'object') return null;
    if (it.type === 'cat' && typeof it.id === 'string') {
      const c = idx.catById[it.id];
      return c && c.units.length ? { type: 'cat', id: c.id } : null;
    }
    if (it.type === 'name' && typeof it.name === 'string') {
      return idx.nameSet[it.name] ? { type: 'name', name: it.name } : null;
    }
    return null;
  }

  /**
   * 저장된 선택값을 쓸 수 있게 맞춘다. 비었거나 망가졌거나 데이터에 없는 것은 뺀다.
   * @returns {{v: 1, mode: 'start'|'none'|'pick', items: []}}
   *   mode: 'start' 아직 고르지 않음, 'none' 학과 없이 계산하기를 고름, 'pick' 학과를 고름(items가 있음)
   */
  function normalizeSelection(raw, data) {
    const idx = index(data);
    const r = raw && typeof raw === 'object' ? raw : {};
    const items = [];
    const seen = Object.create(null);
    (Array.isArray(r.items) ? r.items : []).forEach((it) => {
      const item = cleanItem(idx, it);
      if (!item || seen[itemKey(item)] || items.length >= MAX_ITEMS) return;
      seen[itemKey(item)] = true;
      items.push(item);
    });
    const mode = items.length ? 'pick' : r.mode === 'none' ? 'none' : 'start';
    return { v: 1, mode: mode, items: items };
  }

  /**
   * 검색어 맨 앞의 대학 이름을 떼어 낸다.
   * '연세대 통계', '연세대학교 통계', '연세대학 통계', '연세대통계', '연세 통계' → {univIndex: 연세대, rest: '통계'}
   * 대학 이름으로 시작하지 않으면 null. 두 이름이 다 맞으면 더 긴 이름.
   * 대학 이름은 모두 '대'로 끝나고 '학'으로 시작하는 학과·분류는 없어서, 이름 바로 뒤의 '학교'·'학'은 대학 이름의 일부로 본다.
   */
  function univPrefix(data, raw) {
    const text = String(raw == null ? '' : raw).trim();
    const norm = normalize(text).replace(TRAILING_JAMO_RE, '');
    const first = normalize(text.split(/\s+/)[0]).replace(TRAILING_JAMO_RE, '');
    let best = null;
    data.universities.universities.forEach((u, i) => {
      const n = normalize(u.name);
      let rest = null;
      if (n && norm.indexOf(n) === 0) rest = norm.slice(n.length).replace(/^학교?/, '');
      else if (n.length > 2 && n.slice(-1) === '대' && first === n.slice(0, -1)) rest = norm.slice(first.length);
      if (rest != null && (!best || n.length > best.len)) best = { univIndex: i, rest: rest, len: n.length };
    });
    return best ? { univIndex: best.univIndex, rest: best.rest } : null;
  }

  /**
   * 목표 학과 찾기(goal.html): 학과명에 검색어가 들어간 모집단위. 줄임말도 풀고, 맞는 기준은 search와 같다.
   * 검색어 앞에 대학 이름이 있으면(연세대 통계) 그 대학 안에서만 찾고, 대학 이름만 있으면 그 대학 학과 전부.
   * 자료(universities.json)에 있는 모집단위만 나온다.
   * @param opts {univIndex} — 숫자면 그 대학 안에서만 (검색어에 대학 이름이 있으면 그 대학이 먼저)
   * @returns {{text, univIndex, typedUniv, synonym, units: [{univIndex, deptIndex, tier}]}}
   *   text: 대학 이름을 뗀 학과 검색어(비교용 글자), univIndex: 찾은 범위의 대학(없으면 null),
   *   typedUniv: 검색어에서 대학 이름을 찾았는지
   *   tier 0: 이름 전체가 같음, 1: 낱말 첫머리에서 맞음, 2: 가운데에서 맞음 → tier, 대학 순서, 학과 순서로 정렬
   */
  function findUnits(data, raw, opts) {
    const idx = index(data);
    const typed = univPrefix(data, raw);
    const q = expand(idx, typed ? typed.rest : raw);
    let only = opts && typeof opts.univIndex === 'number' ? opts.univIndex : null;
    if (typed) only = typed.univIndex;
    const units = [];
    if (q.text) {
      idx.units.forEach((u) => {
        if (only != null && u.univIndex !== only) return;
        let best = -1;
        q.variants.forEach((v) => {
          best = Math.max(best, hit(u.p, v));
        });
        if (best < 0) return;
        const exact = q.variants.some((v) => u.p.norm === v.text);
        units.push({ univIndex: u.univIndex, deptIndex: u.deptIndex, tier: exact ? 0 : best === 1 ? 1 : 2 });
      });
      units.sort((a, b) => a.tier - b.tier || a.univIndex - b.univIndex || a.deptIndex - b.deptIndex);
    } else if (typed) {
      const depts = data.universities.universities[only].depts;
      depts.forEach((d, i) => units.push({ univIndex: only, deptIndex: i, tier: 0 }));
      units.sort((a, b) => depts[a.deptIndex].name.localeCompare(depts[b.deptIndex].name, 'ko'));
    }
    return { text: q.text, univIndex: only, typedUniv: !!typed, synonym: q.synonym, units: units };
  }

  /** 검색어 풀기 결과만 (점검용) */
  function expandQuery(data, raw) {
    return expand(index(data), raw);
  }

  const api = {
    MAX_ITEMS: MAX_ITEMS,
    SUFFIXES: SUFFIXES,
    normalize: normalize,
    prepare: prepare,
    indexAtStart: indexAtStart,
    expandQuery: expandQuery,
    search: search,
    findUnits: findUnits,
    univPrefix: univPrefix,
    browse: browse,
    itemKey: itemKey,
    itemInfo: itemInfo,
    unitsFor: unitsFor,
    selectionInfo: selectionInfo,
    normalizeSelection: normalizeSelection,
  };

  const GC = (root.GC = root.GC || {});
  GC.deptSearch = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
