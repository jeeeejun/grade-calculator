/*
 * judge.js — 대학 판정 (화면 코드와 분리)
 *
 * 규칙: CLAUDE.md "계산 규칙 3-5", "화면 구성 4. 결과"
 *   x = 내 9등급 환산값, c = 70%컷, d = x − c (9등급은 숫자가 작을수록 좋다)
 *   학생부교과: d ≤ −0.20 안정 · −0.20 < d ≤ 0 적정 · 0 < d ≤ 0.25 소신 · 0.25 < d ≤ 0.50 도전 · 그 밖은 숨김
 *   학생부종합(참고): d ≤ −0.40 적정 · −0.40 < d ≤ 0 소신 · 0 < d ≤ 0.30 도전 · 그 밖은 숨김
 *   c가 null이면 그 전형 판정에서 빼고 '등급 미공개'로 알린다.
 *   x는 화면에 보이는 환산값(소수 둘째 자리)을 쓴다 → judgeX (기준 구현 scripts/check_model.py와 같음)
 * 학과를 고르지 않았으면 대학별 대표값(교과 summary.gyogwa.median)으로 대학 단위 판정을 한다.
 * 계열 필터를 고르면 그 계열 학과들의 70%컷 중앙값을 대표값으로 쓴다(summary의 중앙값과 같은 방법).
 * 학과를 골랐으면(4단계) 고른 학과마다 자기 70%컷으로 판정한다 → judgeUnits.
 * 컷 숫자는 data/universities.json 값을 그대로 쓰고, 이 파일에는 판정 경계(3-5)만 둔다.
 */
(function (root) {
  'use strict';

  const LEVELS = [
    { id: 'safe', label: '안정' },
    { id: 'fit', label: '적정' },
    { id: 'reach', label: '소신' },
    { id: 'challenge', label: '도전' },
  ];

  /** CLAUDE.md 3-5: d가 max 이하인 첫 줄의 판정. 마지막 줄보다 크면 숨김. */
  const RULES = {
    gyogwa: [
      { level: 'safe', max: -0.2 },
      { level: 'fit', max: 0 },
      { level: 'reach', max: 0.25 },
      { level: 'challenge', max: 0.5 },
    ],
    jonghap: [
      { level: 'fit', max: -0.4 },
      { level: 'reach', max: 0 },
      { level: 'challenge', max: 0.3 },
    ],
  };

  /** 전형마다 universities.json에서 읽을 칸과 판정 기준(rules) */
  const TRACKS = {
    gyogwa: { id: 'gyogwa', label: '학생부교과', cut: 'g', summary: 'gyogwa', nameField: 'gyogwaName', rules: 'gyogwa' },
    jonghap: { id: 'jonghap', label: '학생부종합', cut: 'j', summary: 'jonghap', nameField: 'jonghapName', rules: 'jonghap' },
    // 두 번째 종합 전형(서울대 지역균형, 고려대 계열적합). 목표 학과 계획(goal.html)에서만 고를 수 있고, 판정 기준은 종합과 같다.
    jonghap2: { id: 'jonghap2', label: '학생부종합 2', cut: 'j2', summary: 'jonghap2', nameField: 'jonghap2Name', rules: 'jonghap' },
  };

  /** 계열 필터를 보여 줄 순서(이름만). 목록에 없는 계열이 데이터에 생기면 뒤에 붙인다. */
  const FIELD_ORDER = ['인문', '사회', '교육', '자연', '공학', '의약', '예체능', '자유전공', '기타'];

  // 1.80 − 2.00 = −0.19999999999999996 같은 소수 계산 오차만 흡수한다 (경계값은 규칙대로 판정)
  const EPS = 1e-9;

  function isNum(x) {
    return typeof x === 'number' && isFinite(x);
  }

  function convertApi() {
    if (root.GC && root.GC.convert) return root.GC.convert;
    throw new Error('js/convert.js를 judge.js보다 먼저 불러와야 합니다.');
  }

  /**
   * 판정에 쓰는 x = 화면에 보이는 9등급 환산값(소수 둘째 자리, 3-1 표시 규칙).
   * 기준 구현 scripts/check_model.py의 judge도 반올림한 환산값(to_nine의 nine)으로 판정한다.
   * 그래서 '내 환산값 3.41, 컷 3.41'이 보이면 판정도 차이 0(적정)이 된다.
   */
  function judgeX(nine) {
    if (!isNum(nine)) throw new TypeError('9등급 환산값이 숫자가 아닙니다: ' + nine);
    return convertApi().round(nine, 2);
  }

  // ---------------------------------------------------------------------------
  // 올1 표시 (판정 묶음은 3-5 그대로, 보여 주는 말만 다르게)
  // 5등급제에서 가장 좋은 평균은 1.00(올1)이다. 그런데 9등급제 70%컷 중에는 올1을 9등급으로 바꾼 값보다
  // 좋은 컷(예: 1.00)이 있어서, 올1 학생도 ‘소신·도전’이 된다. 이런 곳은 내신 평균으로는 더 가를 수 없다.
  // ---------------------------------------------------------------------------
  /** 5등급 평균 1.00을 n학기 받았을 때의 판정값 x. 5등급제로는 이보다 좋은 x가 나오지 않는다 */
  function topX(conv, n) {
    return judgeX(convertApi().toNine(1.0, n, conv).nine);
  }

  /**
   * 올1 기준값.
   * @param avg5 판정값을 만든 5등급 평균(누적·최종), n 그 평균의 학기 수(시나리오 최종은 5)
   * @returns {{n, top: boolean, topN, top5}}
   *   top: 내 평균이 1.00(올1), topN: n학기 올1의 x, top5: 5학기 올1의 x(5등급제로 닿을 수 있는 가장 좋은 x)
   */
  function topInfo(avg5, n, conv) {
    return { n: n, top: isNum(avg5) && avg5 <= 1 + EPS, topN: topX(conv, n), top5: topX(conv, 5) };
  }

  /**
   * 카드 하나의 올1 표시.
   * @returns 'beyond' | 'keep' | null
   *   beyond: 컷이 5학기 올1의 x보다 좋다 → ‘올1 영역’(올1로도 내신 평균만으로는 닿지 않는다)
   *   keep:   내가 올1이고 아직 못 닿았지만, 남은 학기도 올1이면 닿는 컷 → ‘올1 유지’
   *   null:   그 밖 (컷이 없음, 이미 닿음, 내신을 올리면 닿는 보통의 경우)
   */
  function topKind(c, x, info) {
    if (!info || !isNum(c) || !isNum(x)) return null;
    if (c < info.top5 - EPS) return 'beyond';
    if (info.top && x - c > EPS) return 'keep';
    return null;
  }

  // ---------------------------------------------------------------------------
  // 사관학교 참고 판정 (data/academies.json)
  // 사관학교는 학생부 70%컷을 공개하지 않아 안정~도전 판정을 하지 않는다. 비공식 추정 범위 [low, high](9등급)와
  // 내 판정값 x를 비교해 범위보다 좋은지·안인지·낮은지만 ‘참고’로 알려 준다.
  // ---------------------------------------------------------------------------
  /** @returns 'better' | 'within' | 'worse' | null */
  function estimateLevel(x, est) {
    if (!est || !isNum(x) || !isNum(est.low) || !isNum(est.high)) return null;
    if (x < est.low - EPS) return 'better';
    if (x <= est.high + EPS) return 'within';
    return 'worse';
  }

  // ---------------------------------------------------------------------------
  // 학생부종합 ‘후한 컷’ 경고 (판정은 3-5 그대로, 경고만 붙인다)
  // 서류 위주 종합 전형은 내신이 낮은 특목·자사고 합격생 때문에 내신 70%컷이 높게(후하게) 잡힌다.
  // 같은 학과(대학 카드는 같은 범위의 대표값)의 교과 컷보다 LENIENT_GAP 이상 나쁘면 경고한다.
  // ---------------------------------------------------------------------------
  const LENIENT_GAP = 1.0;

  /**
   * @param c 종합 전형 컷, g 같은 학과·대학의 교과 컷, trackId 전형
   * @returns {gap, g}|null — 종합 계열 전형이고 c − g ≥ LENIENT_GAP이면 경고
   */
  function lenientCut(c, g, trackId) {
    if (getTrack(trackId).rules !== 'jonghap' || !isNum(c) || !isNum(g)) return null;
    const gap = c - g;
    return gap >= LENIENT_GAP - EPS ? { gap: gap, g: g } : null;
  }

  /**
   * 학과 칸(judgeUnits·judgeDepartments 항목)의 ‘후한 컷 주의’.
   * 출처로 확인한 이례적 입결 칸은 그 설명에 같은 학과 교과 컷과의 비교가 들어 있어 따로 달지 않는다.
   */
  function lenientUnit(item, trackId) {
    return item && !item.odd ? lenientCut(item.c, item.gRef, trackId) : null;
  }

  function getTrack(id) {
    const t = TRACKS[id || 'gyogwa'];
    if (!t) throw new Error('알 수 없는 전형: ' + id);
    return t;
  }

  /**
   * 이 대학에서 실제로 읽을 전형.
   * 교과전형이 없고 두 번째 종합 전형(서울대 지역균형)이 있으면, 교과 탭에서는 그 컷을 교과 대용값으로 쓴다(substitute: true).
   * 판정 기준은 교과 그대로, 컷·전형 이름·대학 대표값만 두 번째 종합 전형 칸에서 읽는다. 데이터 숫자는 바꾸지 않는다.
   */
  function trackOf(univ, id) {
    const t = getTrack(id);
    const alt = TRACKS.jonghap2;
    if (t.id === 'gyogwa' && univ && !univ[t.nameField] && univ[alt.nameField]) {
      return { id: t.id, label: t.label, cut: alt.cut, summary: alt.summary, nameField: alt.nameField, rules: t.rules, substitute: true };
    }
    return t;
  }

  /** 그 전형의 판정 기준 (CLAUDE.md 3-5 표) */
  function rulesFor(trackId) {
    return RULES[getTrack(trackId).rules];
  }

  function levelLabel(id) {
    const l = LEVELS.filter((x) => x.id === id)[0];
    return l ? l.label : '';
  }

  /**
   * 판정 하나. x = 내 9등급 환산값, c = 70%컷.
   * @returns {{d: number|null, level: string|null, undisclosed: boolean}}
   *   undisclosed: 컷이 없음(등급 미공개) / level이 null이고 undisclosed가 false면 숨김(판정 범위 밖)
   */
  function classify(x, c, trackId) {
    if (!isNum(x)) throw new TypeError('내 환산값이 숫자가 아닙니다: ' + x);
    const rules = rulesFor(trackId);
    if (!isNum(c)) return { d: null, level: null, undisclosed: true };
    const d = x - c;
    for (let i = 0; i < rules.length; i++) {
      if (d <= rules[i].max + EPS) return { d: d, level: rules[i].level, undisclosed: false };
    }
    return { d: d, level: null, undisclosed: false };
  }

  /**
   * 화면에 보일 차이: 여유(컷보다 좋음) 또는 부족(컷보다 나쁨), 소수 둘째 자리.
   * 판정 경계를 넘지 않는 쪽으로 자른다 — 여유는 내림, 부족은 올림.
   * (여유 0.1996은 '적정'이므로 0.20이 아니라 0.19로, 부족 0.2501은 '도전'이므로 0.26으로 보인다)
   * @returns {{kind: 'margin'|'short', value: number}}
   */
  function gap(d) {
    if (!isNum(d)) return null;
    if (d <= EPS) return { kind: 'margin', value: Math.floor(Math.max(0, -d) * 100 + EPS * 100) / 100 };
    return { kind: 'short', value: Math.ceil(d * 100 - EPS * 100) / 100 };
  }

  /** 판정 기준 설명: [{level, label, text}] + 숨김 기준. 숫자는 RULES에서 만든다. */
  function describeRules(trackId) {
    const rules = rulesFor(trackId);
    const f = (v) => Math.abs(v).toFixed(2);
    const list = rules.map((r, i) => {
      const prev = i ? rules[i - 1].max : null;
      let text;
      if (r.max < 0) text = prev == null ? '여유 ' + f(r.max) + ' 이상' : '여유 ' + f(r.max) + ' 이상 ' + f(prev) + ' 미만';
      else if (r.max === 0) text = prev == null ? '컷과 같거나 더 좋음' : '여유 ' + f(prev) + ' 미만';
      else text = prev == null || prev <= 0 ? '부족 ' + f(r.max) + ' 이하' : '부족 ' + f(prev) + ' 초과 ' + f(r.max) + ' 이하';
      return { level: r.level, label: levelLabel(r.level), text: text };
    });
    return { levels: list, hiddenText: '부족 ' + f(rules[rules.length - 1].max) + ' 초과' };
  }

  /** 중앙값 (개수가 짝수면 가운데 두 값의 평균). 반올림하지 않는다. 값이 없으면 null. */
  function median(values) {
    const v = (values || []).filter(isNum).slice().sort((a, b) => a - b);
    if (!v.length) return null;
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  }

  // ---------------------------------------------------------------------------
  // 데이터 도우미
  // ---------------------------------------------------------------------------
  const catCache = typeof WeakMap === 'function' ? new WeakMap() : null;

  /** 학과 분류 id → {id, name, field, ...} */
  function categoryIndex(data) {
    const key = data.departments;
    if (catCache && catCache.has(key)) return catCache.get(key);
    const map = {};
    (data.departments.categories || []).forEach((c) => {
      map[c.id] = c;
    });
    if (catCache) catCache.set(key, map);
    return map;
  }

  function fieldOf(cats, dept) {
    const c = cats[dept.cat];
    return c ? c.field : '';
  }

  /** 학과의 그 전형 칸 비고 (원자료 다섯째 칸, 없으면 null). univ를 주면 실제로 읽는 칸(서울대 교과 대용 = j2)을 본다 */
  function deptNote(dept, trackId, univ) {
    const k = trackOf(univ, trackId).cut;
    return dept && dept.notes && dept.notes[k] ? dept.notes[k] : null;
  }

  /** 그 전형 값이 출처로 확인한 이례적 입결인가 (값은 그대로 판정에 쓰고 화면에 경고만 붙인다). univ는 deptNote와 같다 */
  function isOdd(dept, trackId, univ) {
    const k = trackOf(univ, trackId).cut;
    return !!(dept && Array.isArray(dept.odd) && dept.odd.indexOf(k) >= 0);
  }

  /**
   * 필터에 쓸 목록 (데이터에서 만든다)
   * regions: 지역 (데이터에 나오는 순서), groups: [{id, regions[]}], fields: 계열
   */
  function filterOptions(data) {
    const univs = data.universities.universities;
    const cats = categoryIndex(data);
    const regions = [];
    const groups = [];
    const byGroup = {};
    const present = {};
    univs.forEach((u) => {
      if (regions.indexOf(u.region) < 0) regions.push(u.region);
      if (!byGroup[u.group]) {
        byGroup[u.group] = { id: u.group, regions: [] };
        groups.push(byGroup[u.group]);
      }
      if (byGroup[u.group].regions.indexOf(u.region) < 0) byGroup[u.group].regions.push(u.region);
      (u.depts || []).forEach((d) => {
        const f = fieldOf(cats, d);
        if (f) present[f] = true;
      });
    });
    const fields = FIELD_ORDER.filter((f) => present[f])
      .concat(Object.keys(present).filter((f) => FIELD_ORDER.indexOf(f) < 0));
    return { regions: regions, groups: groups, fields: fields };
  }

  /** 필터 값을 목록에 있는 값으로 맞춘다. 없는 값·지역에 없는 그룹은 ''(전체)로. */
  function normalizeFilters(raw, options) {
    const f = raw && typeof raw === 'object' ? raw : {};
    const out = { region: '', group: '', field: '' };
    if (options.regions.indexOf(f.region) >= 0) out.region = f.region;
    const g = options.groups.filter((x) => x.id === f.group)[0];
    if (g && (!out.region || g.regions.indexOf(out.region) >= 0)) out.group = g.id;
    if (options.fields.indexOf(f.field) >= 0) out.field = f.field;
    return out;
  }

  // ---------------------------------------------------------------------------
  // 대학 단위 판정
  // ---------------------------------------------------------------------------
  /**
   * @param data  {conversion, universities, departments}
   * @param x     판정에 쓰는 내 9등급 환산값 (judgeX로 만든 값)
   * @param opts  {track: 'gyogwa'|'jonghap', region, group, field} — 빈 값이면 전체
   * @returns {{
   *   track, x, total,                 // total: 필터에 맞는 대학 수
   *   levels: {safe: [], fit: [], reach: [], challenge: []},   // 각각 컷 오름차순
   *   hidden: [],                      // 판정 범위 밖(숨김)
   *   undisclosed: [],                 // 대표값 없음: reason 'no-track'(전형 없음) | 'undisclosed'(등급 미공개)
   *   shown                            // 안정~도전 대학 수
   * }}
   * 항목: {univ, index, id, name, region, group, trackName, note, c, n, deptCount, basis, d, level, reason}
   *   basis 'summary' = summary 중앙값, 'field' = 고른 계열 학과들의 중앙값, n = 중앙값에 쓴 학과 수
   */
  function judgeUniversities(data, x, opts) {
    const o = opts || {};
    const t = getTrack(o.track);
    const cats = categoryIndex(data);
    const out = { track: t.id, x: x, total: 0, levels: {}, hidden: [], undisclosed: [], shown: 0 };
    LEVELS.forEach((l) => {
      out.levels[l.id] = [];
    });

    data.universities.universities.forEach((u, index) => {
      if (o.region && u.region !== o.region) return;
      if (o.group && u.group !== o.group) return;
      const depts = u.depts || [];
      const ut = trackOf(u, t.id);
      let c;
      let n;
      let deptCount;
      let gRef; // 같은 범위의 교과 대표값 (종합 ‘후한 컷’ 경고용)
      if (o.field) {
        const inField = depts.filter((d) => fieldOf(cats, d) === o.field);
        if (!inField.length) return; // 그 계열 학과가 없는 대학은 결과에서 뺀다
        const cuts = inField.map((d) => d[ut.cut]).filter(isNum);
        c = median(cuts);
        n = cuts.length;
        deptCount = inField.length;
        gRef = median(inField.map((d) => d.g).filter(isNum));
      } else {
        const s = u.summary ? u.summary[ut.summary] : null;
        c = s && isNum(s.median) ? s.median : null;
        n = s ? s.n : 0;
        deptCount = depts.length;
        const sg = u.summary ? u.summary.gyogwa : null;
        gRef = sg && isNum(sg.median) ? sg.median : null;
      }
      out.total++;
      const r = classify(x, c, t.id);
      const item = {
        univ: u,
        index: index,
        id: u.id,
        name: u.name,
        region: u.region,
        group: u.group,
        trackName: u[ut.nameField] || null,
        substitute: !!ut.substitute,
        note: u.note || null,
        c: c,
        gRef: gRef,
        n: n,
        deptCount: deptCount,
        basis: o.field ? 'field' : 'summary',
        d: r.d,
        level: r.level,
        reason: null,
      };
      if (r.undisclosed) {
        item.reason = u[ut.nameField] == null ? 'no-track' : 'undisclosed';
        out.undisclosed.push(item);
      } else if (r.level) {
        out.levels[r.level].push(item);
      } else {
        out.hidden.push(item);
      }
    });

    const byCut = (a, b) => a.c - b.c || a.index - b.index;
    LEVELS.forEach((l) => out.levels[l.id].sort(byCut));
    out.hidden.sort(byCut);
    out.shown = LEVELS.reduce((s, l) => s + out.levels[l.id].length, 0);
    return out;
  }

  /**
   * 한 대학의 학과별 판정 (대학 카드를 펼쳤을 때)
   * @param opts {track, field} — field가 있으면 그 계열 학과만
   * @returns {{judged: [], undisclosed: []}} judged는 컷 오름차순, level null = 판정 범위 밖
   *   항목: {name, cat, catName, field, c, gRef, d, level, index, deptNote, odd}
   */
  function judgeDepartments(data, univ, x, opts) {
    const o = opts || {};
    const t = getTrack(o.track);
    const ut = trackOf(univ, t.id);
    const cats = categoryIndex(data);
    const judged = [];
    const undisclosed = [];
    (univ.depts || []).forEach((dept, index) => {
      const cat = cats[dept.cat];
      const field = cat ? cat.field : '';
      if (o.field && field !== o.field) return;
      const c = isNum(dept[ut.cut]) ? dept[ut.cut] : null;
      const r = classify(x, c, t.id);
      const item = {
        name: dept.name, cat: dept.cat, catName: cat ? cat.name : '', field: field, c: c, gRef: isNum(dept.g) ? dept.g : null,
        d: r.d, level: r.level, index: index, deptNote: deptNote(dept, t.id, univ), odd: isOdd(dept, t.id, univ),
      };
      (r.undisclosed ? undisclosed : judged).push(item);
    });
    judged.sort((a, b) => a.c - b.c || a.index - b.index);
    return { judged: judged, undisclosed: undisclosed };
  }

  // ---------------------------------------------------------------------------
  // 학과 단위 판정 (시작 화면에서 학과를 골랐을 때)
  // ---------------------------------------------------------------------------
  /**
   * 고른 학과(모집단위)마다 그 학과의 70%컷으로 판정한다.
   * @param refs  [{univIndex, deptIndex}] — dept-search.js의 unitsFor 결과
   * @param x     판정에 쓰는 내 9등급 환산값 (judgeX로 만든 값)
   * @param opts  {track, region, group, field} — 빈 값이면 전체
   * @returns {{
   *   track, x, total, univCount,      // total: 필터에 맞는 학과 수, univCount: 그 학과들의 대학 수
   *   levels: {safe: [], fit: [], reach: [], challenge: []},   // 각각 컷 오름차순
   *   hidden: [],                      // 판정 범위 밖(숨김)
   *   undisclosed: [],                 // 컷 없음: reason 'no-track'(그 대학에 전형 없음) | 'undisclosed'(등급 미공개)
   *   shown
   * }}
   * 항목: {univ, dept, univIndex, deptIndex, id, univName, name, cat, catName, field, region, group, trackName, substitute, note, deptNote, odd, c, gRef, d, level, reason}
   * (note = 대학 비고, deptNote = 그 학과·전형 비고, odd = 출처로 확인한 이례적 입결)
   */
  function judgeUnits(data, refs, x, opts) {
    const o = opts || {};
    const t = getTrack(o.track);
    const cats = categoryIndex(data);
    const univs = data.universities.universities;
    const out = { track: t.id, x: x, total: 0, univCount: 0, levels: {}, hidden: [], undisclosed: [], shown: 0 };
    LEVELS.forEach((l) => {
      out.levels[l.id] = [];
    });
    const seenUniv = {};

    (refs || []).forEach((ref) => {
      const u = univs[ref.univIndex];
      const dept = u && u.depts ? u.depts[ref.deptIndex] : null;
      if (!dept) return;
      const ut = trackOf(u, t.id);
      if (o.region && u.region !== o.region) return;
      if (o.group && u.group !== o.group) return;
      const cat = cats[dept.cat];
      const field = cat ? cat.field : '';
      if (o.field && field !== o.field) return;
      out.total++;
      if (!seenUniv[ref.univIndex]) {
        seenUniv[ref.univIndex] = true;
        out.univCount++;
      }
      const c = isNum(dept[ut.cut]) ? dept[ut.cut] : null;
      const r = classify(x, c, t.id);
      const item = {
        univ: u,
        dept: dept,
        univIndex: ref.univIndex,
        deptIndex: ref.deptIndex,
        id: u.id + '/' + ref.deptIndex,
        univName: u.name,
        name: dept.name,
        cat: dept.cat,
        catName: cat ? cat.name : '',
        field: field,
        region: u.region,
        group: u.group,
        trackName: u[ut.nameField] || null,
        substitute: !!ut.substitute,
        note: u.note || null,
        deptNote: deptNote(dept, t.id, u),
        odd: isOdd(dept, t.id, u),
        c: c,
        gRef: isNum(dept.g) ? dept.g : null, // 같은 학과의 교과 컷 (종합 ‘후한 컷’ 경고용)
        d: r.d,
        level: r.level,
        reason: null,
      };
      if (r.undisclosed) {
        item.reason = u[ut.nameField] == null ? 'no-track' : 'undisclosed';
        out.undisclosed.push(item);
      } else if (r.level) {
        out.levels[r.level].push(item);
      } else {
        out.hidden.push(item);
      }
    });

    const byCut = (a, b) => a.c - b.c || a.univIndex - b.univIndex || a.deptIndex - b.deptIndex;
    LEVELS.forEach((l) => out.levels[l.id].sort(byCut));
    out.hidden.sort(byCut);
    out.undisclosed.sort((a, b) => a.univIndex - b.univIndex || a.deptIndex - b.deptIndex);
    out.shown = LEVELS.reduce((s, l) => s + out.levels[l.id].length, 0);
    return out;
  }

  const api = {
    LEVELS: LEVELS,
    RULES: RULES,
    TRACKS: TRACKS,
    FIELD_ORDER: FIELD_ORDER,
    EPS: EPS,
    judgeX: judgeX,
    topX: topX,
    topInfo: topInfo,
    topKind: topKind,
    LENIENT_GAP: LENIENT_GAP,
    estimateLevel: estimateLevel,
    lenientCut: lenientCut,
    lenientUnit: lenientUnit,
    getTrack: getTrack,
    trackOf: trackOf,
    rulesFor: rulesFor,
    levelLabel: levelLabel,
    classify: classify,
    deptNote: deptNote,
    isOdd: isOdd,
    gap: gap,
    describeRules: describeRules,
    median: median,
    filterOptions: filterOptions,
    normalizeFilters: normalizeFilters,
    judgeUniversities: judgeUniversities,
    judgeDepartments: judgeDepartments,
    judgeUnits: judgeUnits,
  };

  const GC = (root.GC = root.GC || {});
  GC.judge = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
