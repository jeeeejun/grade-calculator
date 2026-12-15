/*
 * ui-goal.js — 목표 학과 계획 화면 (화면 코드)
 *
 * CLAUDE.md "화면 구성 5. 목표 학과 계획(goal.html)", 계산 규칙 3-6(목표 역산)·3-7(상승 곡선)
 *   1. 목표 고르기: 대학 고르기 + 학과 찾기(dept-search.js findUnits — 자료에 있는 모집단위만) → 전형 고르기
 *   3. 앞으로 필요한 내신: plan.goal
 *   4. 상승 곡선: plan.goal의 계획들 + 목표 경로 + 직접 정하기(plan.customPlan), 근거는 data/growth.json
 *   5. 노려 볼 학과: 고른 계획의 환산값으로 judge.judgeUnits (내신 계산기와 같은 판정)
 * 계산은 plan.js·judge.js가 하고 이 파일은 그리기만 한다. 2. 내 내신은 ui-input.js가 그린다.
 * 먼저 dom.js, convert.js, grades.js, scenario.js, judge.js, plan.js, dept-search.js를 불러와야 한다.
 */
(function (root) {
  'use strict';

  const GC = root.GC;
  const el = GC.dom.el;
  const setChildren = GC.dom.setChildren;
  const fmt2 = GC.convert.fmt2;
  const G = GC.grades;
  const J = GC.judge;
  const P = GC.plan;
  const DS = GC.deptSearch;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const TRACK_IDS = ['gyogwa', 'jonghap', 'jonghap2'];
  const TRACK_SHORT = { gyogwa: '교과', jonghap: '종합', jonghap2: '종합2' };
  const REC_PLANS = ['keep', 'steady', 'max', 'custom']; // 노려 볼 학과에서 고를 수 있는 계획
  const RESULT_FIRST = 8; // 학과 찾기 결과를 처음에 보여 줄 수
  const RESULT_STEP = 20;
  const CARD_FIRST = 5; // 노려 볼 학과: 판정 묶음마다 처음 보여 줄 카드 수
  const CARD_STEP = 10;
  const EXAMPLES = ['통계', '데이터', '경영', '컴공', '간호'];
  const RESEARCH_URL = 'docs/research.html';
  /** 노력 수준이 아닌 계획 이름 (노력 수준 이름·설명은 growth.json의 label·share) */
  const PLAN_LABEL = { ceiling: '이론상 최대', target: '목표 경로', custom: '직접 정한 값' };
  const PLAN_NOTE = { keep: '지금 누적 평균 그대로', ceiling: '남은 학기 전부 1.00', target: '목표에 딱 닿는 길', custom: '내가 넣은 값' };
  const JONGHAP_NOTICE = '학생부종합은 서류·면접 비중이 커서 내신만으로 판단할 수 없어요. 어디가 컷에는 자사고·특목고 합격자가 섞여 있어서, ' +
    '종합 컷이 같은 학과 교과 컷보다 나쁘면 교과 컷을 목표로 잡아요(일반고 기준). 그래도 참고로만 보세요.';
  const EMPTY_INPUT = { done: [], doneCredits: null, completedKeys: [], completedCount: 0, current: null, gaps: [], weighting: null };

  function isNum(x) {
    return typeof x === 'number' && isFinite(x);
  }

  function count(n) {
    return n.toLocaleString('ko-KR');
  }

  function chip(level) {
    return el('span', { class: 'chip lv-' + (level || 'out'), text: level ? J.levelLabel(level) : '범위 밖' });
  }

  function gapEl(d) {
    const g = J.gap(d);
    if (!g) return null;
    return el('b', { class: 'uc-gap nowrap ' + g.kind, text: (g.kind === 'margin' ? '여유 ' : '부족 ') + g.value.toFixed(2) });
  }

  /** 학과·전형 비고: 이례적 입결이면 눈에 띄는 경고, 아니면 작은 안내 (내신 계산기 카드와 같은 모양) */
  function deptNoteEl(item) {
    if (!item.deptNote) return null;
    if (item.odd) return el('span', { class: 'uc-odd' }, [el('b', { text: '이례적 입결' }), ' ' + item.deptNote]);
    return el('span', { class: 'uc-note', text: '※ ' + item.deptNote });
  }

  /** 목표값(이하로 받아야 하는 값): 넘지 않게 내림해서 보여 준다 (plan.floor2) */
  function fmtTarget(x) {
    return P.floor2(x).toFixed(2);
  }

  /** @returns {boolean} 그 요소가 있어서 포커스를 옮겼으면 true */
  function focusSel(selector) {
    const node = document.querySelector(selector);
    if (node) node.focus();
    return !!node;
  }

  function reducedMotion() {
    try {
      return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
      return true;
    }
  }

  // ---------------------------------------------------------------------------
  // 저장값
  // ---------------------------------------------------------------------------
  /** {v, univ: 대학 id, dept: 학과명|null, kind: 'dept'|'univ', track, plan, scope: 'cat'|'univ', custom: {'2-1': '1.80'}} */
  function normalizeState(raw) {
    const s = raw && typeof raw === 'object' ? raw : {};
    const str = (v) => (typeof v === 'string' && v ? v : null);
    const custom = {};
    if (s.custom && typeof s.custom === 'object') {
      G.KEYS.forEach((k) => {
        if (typeof s.custom[k] === 'string') custom[k] = s.custom[k].slice(0, 8);
      });
    }
    return {
      v: 1,
      univ: str(s.univ),
      dept: str(s.dept),
      kind: s.kind === 'univ' ? 'univ' : 'dept',
      track: TRACK_IDS.indexOf(s.track) >= 0 ? s.track : 'gyogwa',
      plan: REC_PLANS.indexOf(s.plan) >= 0 ? s.plan : null, // null이면 알아서 고른다
      scope: s.scope === 'univ' ? 'univ' : 'cat',
      custom: custom,
    };
  }

  function save(ui) {
    ui.onChange(Object.assign({}, ui.state, { custom: Object.assign({}, ui.state.custom) }));
  }

  // ---------------------------------------------------------------------------
  // 만들기
  // ---------------------------------------------------------------------------
  /**
   * @param {object} opts
   *   target, need, curve, rec   goal.html의 1·3·4·5번 영역 요소
   *   state      저장된 목표 상태 (비었거나 망가져도 됨)
   *   onChange   (state) => void — 목표·전형·계획을 바꿀 때마다
   */
  function mount(opts) {
    const ui = {
      els: { target: opts.target, need: opts.need, curve: opts.curve, rec: opts.rec },
      state: normalizeState(opts.state),
      onChange: opts.onChange || function () {},
      data: null,
      growth: null,
      input: null,
      target: null, // {univIndex, deptIndex|null}
      picking: true,
      query: '',
      univFilter: -1,
      limit: RESULT_FIRST,
      more: {},
      ctx: null,
    };
    return {
      setData: (data, growth) => {
        ui.data = data;
        ui.growth = growth;
        ui.catNames = {};
        (data.departments.categories || []).forEach((c) => {
          ui.catNames[c.id] = c.name;
        });
        ui.target = resolveTarget(ui);
        ui.picking = !ui.target;
        if (ui.target) ui.univFilter = ui.target.univIndex;
        renderTarget(ui);
        renderPlan(ui);
      },
      setInput: (summary) => {
        ui.input = summary;
        if (ui.data) renderPlan(ui);
      },
      setError: (message) => {
        const msg = () => el('p', { class: 'result-msg error', text: message });
        setChildren(ui.els.target, [el('h2', { id: 'target-title', text: '1. 목표 고르기' }), msg()]);
        [['need', '3. 앞으로 필요한 내신'], ['curve', '4. 상승 곡선'], ['rec', '5. 이 계획으로 노려 볼 학과']].forEach((x) => {
          ui.els[x[0]].setAttribute('data-state', 'error');
          setChildren(ui.els[x[0]], [el('h2', { id: x[0] + '-title', text: x[1] }), msg()]);
        });
      },
    };
  }

  function univList(ui) {
    return ui.data.universities.universities;
  }

  function resolveTarget(ui) {
    const s = ui.state;
    if (!s.univ) return null;
    const univs = univList(ui);
    const u = univs.findIndex((x) => x.id === s.univ);
    if (u < 0) return null;
    if (s.kind === 'univ') return { univIndex: u, deptIndex: null };
    const d = univs[u].depts.findIndex((x) => x.name === s.dept);
    return d < 0 ? null : { univIndex: u, deptIndex: d };
  }

  /** 그 대학에 있는 전형과 목표의 70%컷 (컷이 없으면 cut null) */
  function trackOptions(univ, dept) {
    return TRACK_IDS.map((id) => {
      const t = J.trackOf(univ, id);
      if (!univ[t.nameField]) return null;
      const ci = P.cutInfo(univ, dept, id); // 학생부종합 계열은 일반고 기준(교과 컷 상한)
      return { id: id, label: t.label, name: univ[t.nameField], cut: ci.c, raw: ci.raw, capped: ci.capped, substitute: !!t.substitute, odd: dept ? J.isOdd(dept, id, univ) : false };
    }).filter(Boolean);
  }

  function defaultTrack(univ, dept, preferred) {
    const opts = trackOptions(univ, dept);
    const ok = opts.filter((o) => o.cut != null);
    if (ok.some((o) => o.id === preferred)) return preferred;
    if (ok.length) return ok[0].id;
    return opts.length ? opts[0].id : 'gyogwa';
  }

  function pickTarget(ui, univIndex, deptIndex) {
    const univ = univList(ui)[univIndex];
    const dept = deptIndex == null ? null : univ.depts[deptIndex];
    ui.target = { univIndex: univIndex, deptIndex: deptIndex };
    ui.state.univ = univ.id;
    ui.state.dept = dept ? dept.name : null;
    ui.state.kind = dept ? 'dept' : 'univ';
    ui.state.track = defaultTrack(univ, dept, ui.state.track);
    ui.picking = false;
    ui.univFilter = univIndex;
    ui.more = {};
    save(ui);
    renderTarget(ui);
    renderPlan(ui);
  }

  // ---------------------------------------------------------------------------
  // 1. 목표 고르기
  // ---------------------------------------------------------------------------
  function renderTarget(ui) {
    if (ui.picking || !ui.target) renderPicker(ui);
    else renderPicked(ui);
  }

  function renderPicker(ui) {
    const univs = univList(ui);
    const s = GC.data.summary(ui.data);
    const regions = [];
    univs.forEach((u) => {
      if (regions.indexOf(u.region) < 0) regions.push(u.region);
    });
    ui.univSelect = el('select', { class: 'input', id: 'goal-univ' }, [
      el('option', { value: '-1', text: '전체 대학' }),
    ].concat(regions.map((rg) => el('optgroup', { label: rg }, univs.map((u, i) => (u.region === rg ? el('option', { value: String(i), text: u.name }) : null))))));
    ui.univSelect.value = String(ui.univFilter);
    ui.univSelect.addEventListener('change', () => {
      ui.univFilter = Number(ui.univSelect.value);
      ui.limit = RESULT_FIRST;
      renderResults(ui);
    });

    ui.qInput = el('input', {
      type: 'search', class: 'input', id: 'goal-q', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
      enterkeyhint: 'search', maxlength: 30, placeholder: '예: 통계, 경영, 컴공', 'aria-controls': 'goal-results', value: ui.query,
    });
    ui.qInput.addEventListener('input', () => {
      ui.query = ui.qInput.value;
      ui.limit = RESULT_FIRST;
      renderResults(ui);
    });
    ui.qInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && ui.qInput.value) {
        e.preventDefault();
        ui.qInput.value = '';
        ui.query = '';
        renderResults(ui);
      }
    });

    ui.countEl = el('p', { class: 'search-count small', id: 'goal-count', 'aria-live': 'polite' });
    ui.resultsEl = el('div', { class: 'goal-results', id: 'goal-results' });

    let cancel = null;
    if (ui.target) {
      cancel = el('button', { type: 'button', class: 'btn', id: 'goal-cancel', text: '바꾸지 않고 닫기' });
      cancel.addEventListener('click', () => {
        ui.picking = false;
        renderTarget(ui);
        focusSel('#goal-change');
      });
    }

    setChildren(ui.els.target, [
      el('h2', { id: 'target-title', text: '1. 목표 고르기' }),
      el('p', {
        class: 'small muted',
        text: '2026학년도 70%컷이 있는 대학 ' + s.univCount + '곳 · 모집단위 ' + count(s.unitCount) + '개 중에서 골라요. 자료에 없는 학과는 계산하지 않아요.',
      }),
      el('div', { class: 'goal-form' }, [
        el('div', { class: 'filter-field' }, [el('label', { class: 'filter-label', for: 'goal-univ', text: '대학' }), ui.univSelect]),
        el('div', { class: 'filter-field' }, [el('label', { class: 'filter-label', for: 'goal-q', text: '학과 이름' }), ui.qInput]),
      ]),
      ui.countEl,
      ui.resultsEl,
      cancel ? el('div', { class: 'dept-actions' }, [cancel]) : null,
    ]);
    renderResults(ui);
  }

  /** 사관학교를 찾으면: 70%컷이 공개되지 않아 목표 계획을 만들 수 없다 → 계산기의 참고 카드로 안내 */
  function academyHint(ui) {
    if (!/사관|육사|공사/.test(ui.query)) return null;
    return el('p', { class: 'result-msg academy-hint' }, [
      '사관학교(육사·공사)는 학생부 70%컷을 공개하지 않아 목표 계획을 만들 수 없어요. ',
      el('a', { href: 'index.html#academy-section', text: '계산기 결과 맨 아래 ‘사관학교 (참고)’ 카드' }),
      '에서 선발 방식과 비공식 내신 추정을 볼 수 있어요.',
    ]);
  }

  function renderResults(ui) {
    const univs = univList(ui);
    let only = ui.univFilter >= 0 ? ui.univFilter : null;
    let q = ui.query.trim();
    const children = [];
    let units;
    if (q) {
      // 검색어 앞에 대학 이름이 있으면(연세대 통계) 그 대학 안에서 나머지 말로 찾는다
      const r = DS.findUnits(ui.data, q, { univIndex: only });
      units = r.units;
      only = r.univIndex;
      if (r.typedUniv) q = r.text;
      if (r.synonym && units.length) {
        children.push(el('p', { class: 'small muted', text: '‘' + r.synonym.from + '’를 ‘' + r.synonym.to + '’로도 찾았어요.' }));
      }
      const hint = academyHint(ui);
      if (hint) children.push(hint);
    } else if (only != null) {
      units = univs[only].depts
        .map((d, i) => ({ univIndex: only, deptIndex: i, name: d.name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    } else {
      ui.countEl.textContent = '';
      const chips = EXAMPLES.map((w) => {
        const b = el('button', { type: 'button', class: 'btn example-btn', text: w });
        b.addEventListener('click', () => {
          ui.qInput.value = w;
          ui.query = w;
          ui.limit = RESULT_FIRST;
          renderResults(ui);
          ui.qInput.focus();
        });
        return b;
      });
      setChildren(ui.resultsEl, [
        el('p', { class: 'small muted', text: '대학을 고르면 그 대학 학과가 모두 나와요. 학과 이름이나 줄임말로 찾아도 돼요.' }),
        el('div', { class: 'example-chips', role: 'group', 'aria-label': '검색 예시' }, chips),
      ]);
      return;
    }

    if (!units.length) {
      renderNotFound(ui, q, only);
      const hint = academyHint(ui);
      if (hint) ui.resultsEl.insertBefore(hint, ui.resultsEl.firstChild);
      return;
    }

    ui.countEl.textContent = (only != null ? univs[only].name + ' ' : '전체 대학 ') + (q ? '‘' + q + '’ ' : '') + '학과 ' + count(units.length) + '개';
    const visible = units.slice(0, ui.limit);
    children.push(el('ul', { class: 'opt-list names' }, visible.map((u) => el('li', {}, [unitOption(ui, u, only != null)]))));
    const rest = units.length - visible.length;
    if (rest > 0) {
      const add = Math.min(RESULT_STEP, rest);
      const more = el('button', {
        type: 'button', class: 'btn more-btn', text: '학과 ' + add + '개 더 보기' + (rest > add ? ' (남은 ' + count(rest) + '개)' : ''),
      });
      more.addEventListener('click', () => {
        const before = ui.limit;
        ui.limit += RESULT_STEP;
        renderResults(ui);
        const btn = ui.resultsEl.querySelectorAll('.opt-list .opt')[before];
        if (btn) btn.focus();
      });
      children.push(more);
    }
    if (only != null) children.push(univMedianLine(ui, only));
    setChildren(ui.resultsEl, children);
  }

  /** 학과 고르기 버튼: 대학, 학과, 분류, 전형별 70%컷 */
  function unitOption(ui, ref, withinUniv) {
    const univ = univList(ui)[ref.univIndex];
    const dept = univ.depts[ref.deptIndex];
    const cuts = trackOptions(univ, dept).map((o) => TRACK_SHORT[o.id] + ' ' + (o.cut == null ? '미공개' : fmt2(o.cut) + (o.capped ? '(일반고 기준)' : '') + (o.odd ? '(이례적 입결)' : '')));
    const btn = el('button', { type: 'button', class: 'opt', 'data-u': String(ref.univIndex), 'data-d': String(ref.deptIndex) }, [
      el('span', { class: 'opt-check', 'aria-hidden': 'true', text: '+' }),
      el('span', { class: 'opt-text' }, [
        el('span', { class: 'opt-label' }, withinUniv ? [dept.name] : [el('span', { class: 'uc-univ', text: univ.name }), ' ' + dept.name]),
        el('span', { class: 'opt-meta', text: [withinUniv ? null : univ.region, ui.catNames[dept.cat] || null].concat(cuts).filter(Boolean).join(' · ') }),
      ]),
    ]);
    btn.addEventListener('click', () => {
      pickTarget(ui, ref.univIndex, ref.deptIndex);
      focusSel('#target-section [aria-pressed="true"]') || focusSel('#goal-change');
    });
    return btn;
  }

  /** 학과 대신 대학 대표값(그 대학 학과 70%컷 중앙값)으로 목표 잡기 */
  function univMedianLine(ui, univIndex) {
    const univ = univList(ui)[univIndex];
    const parts = TRACK_IDS.map((id) => {
      const ci = P.cutInfo(univ, null, id);
      return ci.c != null && univ[J.trackOf(univ, id).nameField] ? TRACK_SHORT[id] + ' ' + fmt2(ci.c) + (ci.capped ? '(일반고 기준)' : '') : null;
    }).filter(Boolean);
    if (!parts.length) return null;
    const btn = el('button', { type: 'button', class: 'btn-text', id: 'goal-univ-median', text: '학과 대신 ' + univ.name + ' 대표값으로 보기' });
    btn.addEventListener('click', () => {
      pickTarget(ui, univIndex, null);
      focusSel('#target-section [aria-pressed="true"]') || focusSel('#goal-change');
    });
    return el('p', { class: 'small muted median-line' }, [btn, el('span', { text: ' 학과들 70%컷의 중앙값 (' + parts.join(' · ') + ')' })]);
  }

  function renderNotFound(ui, q, only) {
    const univs = univList(ui);
    const children = [];
    ui.countEl.textContent = '찾은 학과 0개';
    if (only == null) {
      children.push(el('p', { class: 'result-msg', text: '‘' + q + '’가 들어간 학과가 자료에 없어요. 다른 이름이나 줄임말로 찾아보세요.' }));
      setChildren(ui.resultsEl, children);
      return;
    }
    const elsewhere = DS.findUnits(ui.data, q).units;
    const seen = {};
    elsewhere.forEach((u) => {
      seen[u.univIndex] = true;
    });
    children.push(
      el('p', { class: 'result-msg' }, [el('b', { text: univs[only].name }), ' 자료에는 ‘' + q + '’가 들어간 학과가 없어요.']),
      el('p', {
        class: 'small muted',
        text: '이 계산기는 2026학년도 70%컷이 공개된 모집단위만 담고 있어서, 자료에 없는 학과는 만들어 계산하지 않아요. 학과 이름이 다르게 불릴 수도 있으니 다른 이름으로도 찾아보세요.',
      })
    );
    const actions = [];
    if (elsewhere.length) {
      const all = el('button', {
        type: 'button', class: 'btn', id: 'goal-search-all',
        text: '전체 대학에서 ‘' + q + '’ 찾기 (' + Object.keys(seen).length + '곳 ' + elsewhere.length + '개)',
      });
      all.addEventListener('click', () => {
        ui.univFilter = -1;
        ui.univSelect.value = '-1';
        ui.query = q; // '연세대 응용통계'처럼 대학 이름을 쳤으면 그 이름은 빼고 찾는다
        ui.qInput.value = q;
        ui.limit = RESULT_FIRST;
        renderResults(ui);
        const first = ui.resultsEl.querySelector('.opt');
        if (first) first.focus();
      });
      actions.push(all);
    }
    if (actions.length) children.push(el('div', { class: 'dept-actions' }, actions));
    children.push(univMedianLine(ui, only));
    setChildren(ui.resultsEl, children);
  }

  function renderPicked(ui) {
    const univ = univList(ui)[ui.target.univIndex];
    const dept = ui.target.deptIndex == null ? null : univ.depts[ui.target.deptIndex];
    const opts = trackOptions(univ, dept);
    const track = J.getTrack(ui.state.track);

    const change = el('button', { type: 'button', class: 'btn', id: 'goal-change', text: '목표 바꾸기' });
    change.addEventListener('click', () => {
      ui.picking = true;
      ui.query = '';
      ui.limit = RESULT_FIRST;
      renderTarget(ui);
      ui.qInput.focus();
    });

    const n = (id) => {
      const v = univ.summary ? univ.summary[J.trackOf(univ, id).summary] : null;
      return v ? v.n : 0;
    };
    const meta = dept
      ? [univ.region, univ.group, ui.catNames[dept.cat]].filter(Boolean).join(' · ')
      : univ.region + ' · ' + univ.group + ' · 학과 70%컷 중앙값';

    const list = el('ul', { class: 'opt-list names track-list', 'aria-labelledby': 'track-label' }, opts.map((o) => {
      const on = o.id === track.id;
      const btn = el('button', {
        type: 'button', class: 'opt', 'aria-pressed': on ? 'true' : 'false', 'data-track': o.id, disabled: o.cut == null ? true : null,
      }, [
        el('span', { class: 'opt-check', 'aria-hidden': 'true', text: on ? '✓' : '' }),
        el('span', { class: 'opt-text' }, [
          el('span', { class: 'opt-label', text: o.label + ' · ' + o.name + (o.substitute ? ' (교과 대용)' : '') }),
          el('span', {
            class: 'opt-meta',
            text: o.cut == null
              ? '이 학과는 등급이 공개되지 않아 고를 수 없어요'
              : '70%컷 ' + fmt2(o.cut) + ' (9등급제)' + (dept ? '' : ' · 학과 ' + n(o.id) + '개 중앙값') +
                (o.capped ? ' · 일반고 기준(원래 ' + fmt2(o.raw) + ')' : '') +
                (o.substitute ? ' · 교과전형이 없어 지역균형 컷으로 봐요' : '') + (o.odd ? ' · 이례적 입결' : ''),
          }),
        ]),
      ]);
      btn.addEventListener('click', () => {
        if (ui.state.track === o.id) return;
        ui.state.track = o.id;
        ui.more = {};
        save(ui);
        renderPicked(ui);
        renderPlan(ui);
        focusSel('#target-section [data-track="' + o.id + '"]');
      });
      return el('li', {}, [btn]);
    }));

    const notes = [];
    if (!opts.length || opts.every((o) => o.cut == null)) notes.push(['warn', '이 목표는 공개된 70%컷이 없어 계산할 수 없어요. 다른 학과를 골라 주세요.']);
    const dNote = dept ? J.deptNote(dept, track.id, univ) : null;
    const dOdd = dept ? J.isOdd(dept, track.id, univ) : false;
    if (dNote && dOdd) notes.push(['warn', '이례적 입결: ' + dNote + ' 이 컷을 목표로 잡으면 실제보다 쉬워 보일 수 있어요.']);
    if (track.rules === 'jonghap') notes.push(['warn', JONGHAP_NOTICE]);
    if (univ.note) notes.push(['info', '※ ' + univ.note]);
    if (dNote && !dOdd) notes.push(['info', '※ ' + dNote]);
    if (!dept) notes.push(['info', '학과를 정하지 않아서 그 대학 학과들의 70%컷 중앙값을 목표로 해요. 실제 컷은 학과마다 달라요.']);

    setChildren(ui.els.target, [
      el('h2', { id: 'target-title', text: '1. 목표 고르기' }),
      el('div', { class: 'target-card' }, [
        el('div', { class: 'tc-text' }, [
          el('p', { class: 'tc-name' }, [el('span', { class: 'uc-univ', text: univ.name }), ' ', dept ? dept.name : '대표값']),
          el('p', { class: 'small muted', text: meta }),
        ]),
        change,
      ]),
      el('p', { class: 'filter-label', id: 'track-label', text: '전형' }),
      list,
      notes.length ? el('ul', { class: 'notes' }, notes.map((x) => el('li', { class: x[0], text: x[1] }))) : null,
    ]);
  }

  // ---------------------------------------------------------------------------
  // 계산 (plan.js) — 화면 세 곳이 같이 쓴다
  // ---------------------------------------------------------------------------
  function compute(ui) {
    if (!ui.target) return { kind: 'no-target' };
    const univ = univList(ui)[ui.target.univIndex];
    const dept = ui.target.deptIndex == null ? null : univ.depts[ui.target.deptIndex];
    const track = J.getTrack(ui.state.track);
    const cutInfo = P.cutInfo(univ, dept, track.id);
    const cut = cutInfo.c;
    const sum = ui.input || EMPTY_INPUT;
    const b = P.basis(sum.done, sum.doneCredits);
    const futureKeys = G.KEYS.filter((k) => sum.completedKeys.indexOf(k) < 0);
    const ctx = {
      kind: 'ok', univ: univ, dept: dept, track: track, cut: cut, cutInfo: cutInfo, b: b, sum: sum, odd: dept ? J.isOdd(dept, track.id, univ) : false,
      futureKeys: futureKeys, labels: sum.completedKeys.concat(futureKeys),
    };
    if (cut == null) {
      ctx.kind = 'no-cut';
      return ctx;
    }
    const conv = ui.data.conversion;
    ctx.goal = P.goal(b, cut, track.id, conv, ui.growth);
    const t0 = ctx.goal.targets[0];
    // 목표 경로: 화면에 보이는 값(내림)을 그대로 받았을 때의 결과
    ctx.pathPlan = t0.path ? Object.assign(P.customPlan(b, t0.path.future.map(P.floor2), cut, track.id, conv), { id: 'target' }) : null;
    ctx.custom = customOf(ui, ctx);
    return ctx;
  }

  /** 직접 정하기: 남은 학기마다 글자(저장값, 없으면 목표 경로·꾸준한 노력 값) → 계획. 틀린 칸이 있으면 plan null */
  function customOf(ui, ctx) {
    const b = ctx.b;
    if (!b.done.length || !b.remaining) return null;
    const base = ctx.pathPlan || ctx.goal.plans.filter((p) => p.id === 'steady')[0];
    const fields = ctx.futureKeys.map((k, i) => {
      const saved = ui.state.custom[k];
      const text = typeof saved === 'string' ? saved : fmt2(base.future[i]);
      const r = G.parseNumber(text);
      let error = null;
      let value = null;
      if (r.empty) error = '남은 학기 값을 넣어 주세요.';
      else if (r.error || r.value < G.LIMITS.avgMin || r.value > G.LIMITS.avgMax) error = G.MSG.avg;
      else value = r.value;
      return { key: k, text: text, value: value, error: error };
    });
    const ok = fields.every((f) => f.value != null);
    const plan = ok ? Object.assign(P.customPlan(b, fields.map((f) => f.value), ctx.cut, ctx.track.id, ui.data.conversion), { id: 'custom' }) : null;
    return { fields: fields, plan: plan, baseId: base.id };
  }

  function renderPlan(ui) {
    if (!ui.data) return;
    const ctx = compute(ui);
    ui.ctx = ctx;
    renderNeed(ui, ctx);
    renderCurve(ui, ctx);
    renderRec(ui, ctx);
  }

  function planLabel(ui, id) {
    return PLAN_LABEL[id] || P.effortOf(ui.growth, id).label;
  }

  function planNote(ui, id) {
    if (PLAN_NOTE[id]) return PLAN_NOTE[id];
    const e = P.effortOf(ui.growth, id);
    return e.share ? e.share + ' 속도' : '';
  }

  function targetName(ctx) {
    return ctx.univ.name + ' ' + (ctx.dept ? ctx.dept.name : '대표값');
  }

  /** 전형 이름: 두 번째 종합 전형은 '학생부종합 2' 대신 그 대학의 전형 이름으로 */
  function trackLabel(ctx) {
    return ctx.track.id === 'jonghap2' && ctx.univ.jonghap2Name ? '학생부종합 ' + ctx.univ.jonghap2Name : ctx.track.label;
  }

  /** 직접 정하기 칸을 한 번이라도 고쳤는지 (안 고쳤으면 처음 값과 같은 계획이라 비교표·그래프에 따로 넣지 않는다) */
  function customEdited(ui) {
    return Object.keys(ui.state.custom).length > 0;
  }

  /** 목표를 아직 안 골랐거나 컷이 없을 때 */
  function waitMsg(ctx, what) {
    if (ctx.kind === 'no-target') return el('p', { class: 'muted', text: '위 1번에서 목표 학과를 고르면 ' + what + '.' });
    return el('p', { class: 'result-msg', text: '‘' + targetName(ctx) + '’의 ' + trackLabel(ctx) + ' 70%컷이 자료에 없어서 계산할 수 없어요. 1번에서 다른 전형이나 학과를 골라 주세요.' });
  }

  function targetLine(ctx) {
    return el('p', { class: 'target-line' }, [
      el('b', { text: targetName(ctx) }),
      ' · ' + trackLabel(ctx) + ' 70%컷 ',
      el('b', { class: 'nowrap', text: fmt2(ctx.cut) }),
      el('span', { class: 'muted', text: ' (9등급제)' }),
      ctx.odd ? el('span', { class: 'tag-odd', text: '이례적 입결' }) : null,
      ctx.cutInfo && ctx.cutInfo.capped
        ? el('span', { class: 'small muted target-strict' }, [
          el('br'),
          '일반고 기준: 어디가 컷(' + fmt2(ctx.cutInfo.raw) + ')은 자사고·특목고 합격자가 섞여 후하게 잡혀서, ' +
            (ctx.dept ? '같은 학과' : '이 대학') + ' 교과' + (J.trackOf(ctx.univ, 'gyogwa').substitute ? ' 대용(지역균형)' : '') +
            (ctx.dept ? ' 컷(' : ' 대표값(') + fmt2(ctx.cut) + ')을 목표로 잡았어요.',
        ])
        : null,
    ]);
  }

  function stat(cls, label, value, sub, extra) {
    const isText = !/^[\d.]+$/.test(value); // '닿기 어려워요'처럼 글자면 숫자보다 작게
    return el('div', { class: 'big-stat' + (cls ? ' ' + cls : '') + (isText ? ' is-text' : '') }, [
      el('span', { class: 'label' }, [label, extra ? ' ' : null, extra || null]),
      el('strong', { class: 'value', text: value }),
      sub ? el('span', { class: 'sub', text: sub }) : null,
    ]);
  }

  // ---------------------------------------------------------------------------
  // 3. 앞으로 필요한 내신
  // ---------------------------------------------------------------------------
  function renderNeed(ui, ctx) {
    const sec = ui.els.need;
    const h = el('h2', { id: 'need-title', text: '3. 앞으로 필요한 내신' });
    if (ctx.kind !== 'ok') {
      sec.setAttribute('data-state', ctx.kind);
      setChildren(sec, [h, waitMsg(ctx, '목표까지 필요한 내신을 계산해요')]);
      return;
    }
    const g = ctx.goal;
    const b = ctx.b;
    const t0 = g.targets[0];
    const t1 = g.targets[1];
    const safeLabel = J.levelLabel(t1.level) + '권까지';
    // 목표선이 5학기 올1의 환산값보다 좋으면 ‘올1 영역’: 누구도 내신 평균만으로는 닿지 않는다 (CLAUDE.md 3-5 올1 표시)
    const beyond = (t) => isBeyond(ui, ctx, t);
    const BEYOND_VALUE = '올1 영역';
    const BEYOND_SUB = '올1로도 내신 평균만으로는 못 닿아요';
    sec.setAttribute('data-state', b.done.length ? t0.status : 'no-input');
    sec.setAttribute('data-beyond', beyond(t0) ? '1' : '0');
    const children = [h, targetLine(ctx), el('p', { class: 'small muted', text: '내 5등급 평균을 5학기 기준 9등급으로 바꿔 이 컷과 비교해요.' })];

    if (!b.done.length) {
      children.push(
        el('div', { class: 'result-stats need-stats' }, [
          stat('main', '70%컷까지', t0.final == null ? BEYOND_VALUE : fmtTarget(t0.final), t0.final == null ? BEYOND_SUB : '5학기 평균 이하', chip(t0.level)),
          stat('', safeLabel, t1.final == null ? BEYOND_VALUE : fmtTarget(t1.final), t1.final == null ? BEYOND_SUB : '5학기 평균 이하', chip(t1.level)),
        ]),
        el('p', { class: 'verdict' }, ['아직 넣은 학기가 없어서 5학기 전체 평균으로 보여 줘요. 2번에서 내신을 넣으면 남은 학기 목표와 상승 곡선이 나와요.'])
      );
    } else if (t0.status === 'final') {
      const cur = g.current;
      children.push(
        el('div', { class: 'result-stats need-stats' }, [
          stat('main', '5학기 최종 평균', fmt2(b.current), '9등급 ' + fmt2(cur.nine) + ' (범위 ' + fmt2(cur.low) + '~' + fmt2(cur.high) + ')'),
          stat('', '목표 학과 판정', cur.level ? J.levelLabel(cur.level) : '범위 밖', null),
        ]),
        el('p', { class: 'verdict' }, ['5학기를 모두 넣어서 최종 평균으로 판정했어요. 컷과 비교하면 ', gapEl(cur.d), '예요.'])
      );
    } else {
      const needValue = (t) => {
        if (t.status === 'impossible') return beyond(t) ? BEYOND_VALUE : '닿기 어려워요';
        return t.need >= 5 ? '5.00' : fmtTarget(t.need);
      };
      const needSub = (t) => {
        if (t.status === 'impossible') return beyond(t) ? BEYOND_SUB : '남은 학기를 1.00으로 받아도 모자라요';
        if (t.need >= 5) return '남은 학기에 어떤 성적이어도 닿아요';
        return '남은 ' + b.remaining + '학기 평균 이하';
      };
      children.push(
        el('div', { class: 'result-stats need-stats' }, [
          stat('main', '70%컷까지', needValue(t0), needSub(t0), chip(t0.level)),
          stat('', safeLabel, needValue(t1), needSub(t1), chip(t1.level)),
          stat('', '지금 누적 평균', fmt2(b.current), '끝난 ' + b.done.length + '학기'),
        ]),
        verdictEl(ui, ctx)
      );
      if (t0.status === 'improve' && t0.path) children.push(pathBox(ctx));
    }

    const notes = [];
    if (ctx.odd) notes.push(['warn', '목표 컷이 이례적으로 낮게 나온 값이에요. 이 계획대로 받아도 실제 합격선에는 모자랄 수 있어요(1번 안내 참고).']);
    if (ctx.sum.gaps && ctx.sum.gaps.length) notes.push(['warn', ctx.sum.gaps.join(', ') + ' 학기가 비어 있어요. 빈 학기도 앞으로 받을 학기로 보고 계산했어요.']);
    if (b.remaining && ctx.sum.weighting === 'credits') {
      notes.push(['info', '남은 학기 학점은 끝난 학기 학점의 평균(' + GC.convert.round(b.futureWeight, 1) + '학점)으로 봤어요.']);
    }
    if (notes.length) children.push(el('ul', { class: 'notes' }, notes.map((x) => el('li', { class: x[0], text: x[1] }))));
    setChildren(sec, children);
  }

  /** 목표선(컷 + maxD)이 5학기 올1의 판정값보다 좋은지: ‘올1 영역’ */
  function isBeyond(ui, ctx, t) {
    return ctx.cut + t.maxD < J.topX(ui.data.conversion, 5) - J.EPS;
  }

  /** 목표에 닿는 가장 쉬운 계획을 한 문장으로 */
  function verdictEl(ui, ctx) {
    const g = ctx.goal;
    const b = ctx.b;
    const t0 = g.targets[0];
    const q = (id) => '‘' + planLabel(ui, id) + '’';
    const share = (id) => P.effortOf(ui.growth, id).share;
    let kind = 'good';
    let text;
    if (t0.status === 'impossible' && isBeyond(ui, ctx, t0)) {
      // 올1 영역: 내신이 모자라서가 아니라, 5등급제 올1로는 닿지 않는 컷
      kind = 'top';
      const top5 = J.topX(ui.data.conversion, 5);
      text = '이 컷(' + fmt2(ctx.cut) + ')은 5학기 올1의 9등급 환산값(' + fmt2(top5) + ')보다 좋아서, 남은 학기를 모두 1.00으로 받아도 ' +
        '내신 평균만으로는 닿지 않는 ‘올1 영역’이에요. 합격자 대부분이 올1 수준이라 서류·면접·수능 최저 같은 다른 요소로 갈려요. ' +
        '내신 목표는 남은 학기 올1이고, 나머지는 다른 준비로 채워야 해요.';
    } else if (t0.status === 'impossible') {
      const top = g.plans.filter((p) => p.id === 'ceiling')[0];
      kind = 'bad';
      text = '남은 학기를 모두 1.00으로 받아도 5학기 최종 ' + fmt2(top.final) + ' → 9등급 ' + fmt2(top.judge.nine) +
        '이라 컷보다 ' + J.gap(top.judge.d).value.toFixed(2) + ' 부족해요. 지금 내신으로는 닿기 어려운 목표예요. 아래 5번에서 닿을 만한 학과를 찾아보세요.';
    } else if (t0.status === 'keep' || t0.reach === 'keep') {
      text = '지금 누적 평균(' + fmt2(b.current) + ')을 유지하면 닿아요.';
    } else if (t0.reach === 'steady') {
      text = q('steady') + '(전체 학생 중 ' + share('steady') + '가 보인 속도)으로 올리면 닿아요.';
    } else if (t0.reach === 'max') {
      kind = 'mid';
      text = q('steady') + '으로는 모자라고, ' + q('max') + '(전체 학생 중 ' + share('max') + '가 보인 속도)이 필요해요.';
    } else {
      kind = 'hard';
      text = q('max') + ' 속도로도 모자라요. 남은 학기를 거의 다 1.00 가까이 받아야 닿는, 아주 어려운 목표예요.';
    }
    return el('p', { class: 'verdict ' + kind, 'data-reach': t0.reach || '' }, [text]);
  }

  function pathBox(ctx) {
    const t0 = ctx.goal.targets[0];
    const path = t0.path;
    const keys = ctx.sum.completedKeys;
    const last = ctx.b.done[ctx.b.done.length - 1];
    const lastText = '직전 학기(' + keys[keys.length - 1] + ' ' + fmt2(last) + ')';
    const intro = path.kind === 'flat'
      ? '남은 학기마다 ' + fmtTarget(t0.need) + ' 이하면 돼요. ' + lastText + '만큼만 해도 충분해요.'
      : lastText + '에서 학기마다 약 ' + fmt2(path.step) + '씩 좋아지는 길이에요.';
    return el('div', { class: 'path-box' }, [
      el('h3', { text: '학기별 목표' }),
      el('ol', { class: 'path-list' }, ctx.futureKeys.map((k, i) => el('li', {}, [
        el('span', { class: 'k', text: k }),
        el('b', { class: 'v', text: fmtTarget(path.future[i]) }),
        el('span', { class: 'u', text: '이하' }),
      ]))),
      el('p', { class: 'small muted', text: intro + ' 이 값을 받으면 5학기 최종이 ' + fmtTarget(t0.final) + ' 이하가 돼서 컷에 닿아요.' }),
    ]);
  }

  // ---------------------------------------------------------------------------
  // 4. 상승 곡선
  // ---------------------------------------------------------------------------
  function renderCurve(ui, ctx) {
    const sec = ui.els.curve;
    const h = el('h2', { id: 'curve-title', text: '4. 상승 곡선' });
    if (ctx.kind !== 'ok') {
      sec.setAttribute('data-state', ctx.kind);
      setChildren(sec, [h, waitMsg(ctx, '노력 수준별 상승 곡선을 그려요')]);
      return;
    }
    const b = ctx.b;
    if (!b.done.length || !b.remaining) {
      sec.setAttribute('data-state', b.done.length ? 'final' : 'no-input');
      setChildren(sec, [
        h,
        el('p', { class: 'muted', text: b.done.length ? '5학기를 모두 넣어서 앞으로 남은 학기가 없어요.' : '2번에서 내신을 1학기 이상 넣으면 남은 학기의 상승 곡선을 그려요.' }),
        evidenceBox(ui),
      ]);
      return;
    }
    sec.setAttribute('data-state', 'ready');
    ui.chartBox = el('div', { class: 'chart-box' });
    ui.planList = el('ul', { class: 'plan-list' });
    ui.customOut = el('div', { class: 'custom-out', id: 'custom-out', 'aria-live': 'polite' });
    setChildren(sec, [
      h,
      el('p', { class: 'small muted', text: '직전 학기에서 한 학기에 얼마나 좋아지는지를 노력 수준별로 추정해 남은 학기를 채웠어요. 숫자가 작을수록 좋은 성적이에요.' }),
      ui.chartBox,
      el('h3', { class: 'sub-title', text: '계획별 비교' }),
      ui.planList,
      el('h3', { class: 'sub-title', text: '직접 정해 보기' }),
      customForm(ui, ctx),
      ui.customOut,
      el('p', { class: 'small muted', text: '‘유지’도 5학기를 다 채운 기준으로 환산해서, 내신 계산기의 ‘지금 내신으로 보기’ 환산값과 조금 다를 수 있어요.' }),
      evidenceBox(ui),
    ]);
    paintCurve(ui, ctx);
  }

  /** 그래프·계획 비교·직접 정하기 결과 (직접 정하기 칸은 그대로 두고 다시 그린다) */
  function paintCurve(ui, ctx) {
    const g = ctx.goal;
    const b = ctx.b;
    const byId = {};
    g.plans.forEach((p) => {
      byId[p.id] = p;
    });
    const n = b.done.length;
    const last = b.done[n - 1];
    const future = (p) => [{ i: n - 1, v: last }].concat(p.future.map((v, k) => ({ i: n + k, v: v })));
    const series = [
      { cls: 'keep', label: planLabel(ui, 'keep'), points: future(byId.keep) },
      { cls: 'steady', label: planLabel(ui, 'steady'), points: future(byId.steady) },
      { cls: 'max', label: planLabel(ui, 'max'), points: future(byId.max) },
    ];
    if (ctx.custom && ctx.custom.plan && customEdited(ui)) series.push({ cls: 'custom', label: planLabel(ui, 'custom'), points: future(ctx.custom.plan), dots: true });
    if (ctx.pathPlan) series.push({ cls: 'target', label: planLabel(ui, 'target'), points: future(ctx.pathPlan), dots: true });
    series.push({ cls: 'done', label: '지금까지', points: b.done.map((v, i) => ({ i: i, v: v })), dots: true });

    setChildren(ui.chartBox, [
      el('p', { class: 'chart-cap small muted', text: '5등급 학기 평균 (위로 갈수록 좋은 성적)' }),
      chartSvg(ctx, series),
      el('ul', { class: 'line-legend small' }, series.slice().reverse().map((s) => el('li', {}, [el('span', { class: 'sw sw-' + s.cls, 'aria-hidden': 'true' }), s.label]))),
    ]);

    const rows = ['keep', 'steady', 'max', 'ceiling'].map((id) => planRow(ui, ctx, byId[id], g.reach === id));
    if (ctx.pathPlan) rows.push(planRow(ui, ctx, ctx.pathPlan, false));
    if (ctx.custom && ctx.custom.plan && customEdited(ui)) rows.push(planRow(ui, ctx, ctx.custom.plan, false));
    setChildren(ui.planList, rows);

    const c = ctx.custom;
    if (!c.plan) {
      setChildren(ui.customOut, [el('p', { class: 'small muted', text: '칸을 모두 1.00~5.00으로 채우면 결과가 나와요.' })]);
    } else {
      const j = c.plan.judge;
      setChildren(ui.customOut, [
        el('p', { class: 'custom-result' }, [
          '5학기 최종 ', el('b', { text: fmt2(c.plan.final) }),
          ' · 9등급 ', el('b', { text: fmt2(j.nine) }),
          ' · 목표 학과 ', chip(j.level), ' ', gapEl(j.d),
        ]),
      ]);
    }
  }

  function planRow(ui, ctx, p, isReach) {
    const id = p.id;
    const show = id === 'target' ? fmtTarget : fmt2; // 목표 경로는 '이하로 받을 값'이라 내림
    const sems = [];
    ctx.futureKeys.forEach((k, i) => {
      if (i) sems.push(' · ');
      sems.push(el('span', { class: 'nowrap' }, [k + ' ', el('b', { text: show(p.future[i]) })]));
    });
    return el('li', { class: 'plan-row' + (isReach ? ' is-reach' : ''), 'data-plan': id }, [
      el('div', { class: 'pr-top' }, [
        el('span', { class: 'pr-name' }, [
          el('span', { class: 'sw sw-' + (id === 'ceiling' ? 'ceiling' : id), 'aria-hidden': 'true' }),
          el('b', { text: planLabel(ui, id) }),
          el('span', { class: 'pr-note', text: planNote(ui, id) }),
        ]),
        chip(p.judge.level),
      ]),
      el('p', { class: 'pr-sems' }, sems),
      el('p', { class: 'pr-line' }, [
        '5학기 최종 ', el('b', { text: show(p.final) }),
        ' · 9등급 ', el('b', { text: fmt2(p.judge.nine) }),
        ' · ', gapEl(p.judge.d),
      ]),
      isReach ? el('p', { class: 'pr-flag', text: '목표 컷에 닿는 가장 쉬운 계획이에요' }) : null,
    ]);
  }

  function svg(tag, attrs, children) {
    const node = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs || {}).forEach((k) => {
      if (attrs[k] != null) node.setAttribute(k, String(attrs[k]));
    });
    (children || []).forEach((ch) => {
      if (ch == null) return;
      node.appendChild(typeof ch === 'string' ? document.createTextNode(ch) : ch);
    });
    return node;
  }

  /** 학기(가로) × 5등급 평균(세로, 1.0이 위) 꺾은선 그래프 */
  function chartSvg(ctx, series) {
    const W = 320; // 폭 360px 휴대폰에서 글자가 너무 작아지지 않게 좁게 그리고 늘려 쓴다
    const H = 200;
    const L = 32;
    const R = 12;
    const T = 10;
    const B = 26;
    const all = [];
    series.forEach((s) => s.points.forEach((p) => all.push(p.v)));
    const worst = Math.max.apply(null, all.concat([2]));
    const yMax = Math.min(5, Math.ceil(worst * 2 - 1e-9) / 2); // 0.5 단위로 올림
    const xOf = (i) => L + (i * (W - L - R)) / (P.TOTAL_SEMESTERS - 1);
    const yOf = (v) => T + ((v - 1) / (yMax - 1)) * (H - T - B);
    const nodes = [];
    for (let v = 1; v <= yMax + 1e-9; v += 0.5) {
      nodes.push(svg('line', { class: 'grid', x1: L, x2: W - R, y1: yOf(v).toFixed(1), y2: yOf(v).toFixed(1) }));
      nodes.push(svg('text', { class: 'tick', x: L - 6, y: (yOf(v) + 4).toFixed(1), 'text-anchor': 'end' }, [v.toFixed(1)]));
    }
    ctx.labels.forEach((k, i) => {
      nodes.push(svg('text', { class: 'tick' + (i < ctx.b.done.length ? ' done' : ''), x: xOf(i).toFixed(1), y: H - 8, 'text-anchor': 'middle' }, [k]));
    });
    series.forEach((s) => {
      const pts = s.points.map((p) => xOf(p.i).toFixed(1) + ',' + yOf(p.v).toFixed(1)).join(' ');
      const g = svg('g', { class: 'ser ser-' + s.cls }, [svg('polyline', { points: pts })]);
      if (s.dots) {
        s.points.forEach((p, k) => {
          if (s.cls !== 'done' && k === 0) return; // 시작점은 '지금까지'의 마지막 점과 같다
          g.appendChild(svg('circle', { cx: xOf(p.i).toFixed(1), cy: yOf(p.v).toFixed(1), r: 3.5 }));
        });
      }
      nodes.push(g);
    });
    return svg('svg', {
      class: 'chart', viewBox: '0 0 ' + W + ' ' + H, role: 'img',
      'aria-label': '학기별 5등급 평균 꺾은선 그래프. 계획별 값은 아래 ‘계획별 비교’에 글로 나와요.',
    }, nodes);
  }

  function customForm(ui, ctx) {
    const c = ctx.custom;
    const fields = c.fields.map((f) => {
      const id = 'plan-custom-' + f.key;
      const input = el('input', {
        class: 'input', id: id, type: 'text', inputmode: 'decimal', autocomplete: 'off', maxlength: 4, value: f.text,
        'aria-describedby': id + '-msg', 'aria-invalid': f.error ? 'true' : null,
      });
      input.addEventListener('input', () => onCustomInput(ui, f.key, input.value));
      return el('div', { class: 'custom-field' }, [
        el('label', { class: 'filter-label', for: id, text: f.key }),
        input,
        el('span', { class: 'field-msg', id: id + '-msg', hidden: f.error ? null : true, text: f.error || '' }),
      ]);
    });
    const reset = el('button', { type: 'button', class: 'btn-text', id: 'custom-reset', text: '처음 값으로 되돌리기' });
    reset.addEventListener('click', () => {
      ui.state.custom = {};
      save(ui);
      renderPlan(ui);
      focusSel('#plan-custom-' + ui.ctx.futureKeys[0]);
    });
    return el('div', { class: 'custom-box' }, [
      el('p', {
        class: 'small muted',
        text: '남은 학기마다 받을 것 같은 5등급 평균을 넣어 보세요. 처음 값은 ‘' + planLabel(ui, c.baseId) + '’이에요.',
      }),
      el('div', { class: 'custom-fields' }, fields),
      reset,
    ]);
  }

  function onCustomInput(ui, key, text) {
    // 처음 고칠 때 화면에 보이던 나머지 칸 값도 함께 저장한다 (나중에 처음 값이 바뀌어도 그대로 보이게)
    ui.ctx.custom.fields.forEach((f) => {
      if (typeof ui.state.custom[f.key] !== 'string') ui.state.custom[f.key] = f.text;
    });
    ui.state.custom[key] = text;
    save(ui);
    const ctx = compute(ui);
    ui.ctx = ctx;
    ctx.custom.fields.forEach((f) => {
      const input = document.getElementById('plan-custom-' + f.key);
      const msg = document.getElementById('plan-custom-' + f.key + '-msg');
      if (!input || !msg) return;
      if (f.error) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
      msg.textContent = f.error || '';
      msg.hidden = !f.error;
    });
    paintCurve(ui, ctx);
    renderRec(ui, ctx);
  }

  /** 상승폭 근거와 한계 (data/growth.json) */
  function evidenceBox(ui) {
    const gr = ui.growth;
    const steady = P.effortOf(gr, 'steady');
    const max = P.effortOf(gr, 'max');
    const rows = steady.steps.map((s, i) => {
      const prev = i ? steady.steps[i - 1].min : null;
      let label;
      if (i === 0) label = s.min.toFixed(1) + ' 이상';
      else if (i === steady.steps.length - 1) label = prev.toFixed(1) + ' 미만';
      else label = s.min.toFixed(1) + '~' + prev.toFixed(1);
      return el('tr', {}, [
        el('th', { scope: 'row', text: label }),
        el('td', { class: 'num', text: s.step.toFixed(2) }),
        el('td', { class: 'num', text: P.stepFor(max.steps, s.min).toFixed(2) }),
      ]);
    });
    let compare = null;
    if (GC.scenario) {
      const top = steady.steps[0].min;
      compare = el('p', {
        class: 'small muted',
        text: '내신 계산기의 시나리오 계산(‘최대 도전’: 직전 학기 ' + top.toFixed(1) + ' 이상이면 한 학기에 ' + GC.scenario.dmax(top).toFixed(1) +
          ' 상승 등)은 근거 자료 없이 정한 가정값이라 이 페이지에서는 쓰지 않아요. 여기 상승폭은 실제로 내신을 올린 학생 비율 자료로 만든 추정치라 그보다 작아요.',
      });
    }
    return el('details', { class: 'out-box evidence' }, [
      el('summary', { text: '상승폭은 어떻게 정했나요? (근거와 한계)' }),
      el('p', { class: 'warn-box', text: gr.meta.warning }),
      el('div', { class: 'table-wrap' }, [
        el('table', { class: 'step-table' }, [
          el('caption', { class: 'small muted', text: '직전 학기 평균에 따라 다음 학기에 좋아지는 폭 (5등급 기준, 1.00보다 좋아질 수는 없어요)' }),
          el('thead', {}, [el('tr', {}, [
            el('th', { scope: 'col', text: '직전 학기 평균' }),
            el('th', { scope: 'col', text: steady.label + ' (' + steady.share + ')' }),
            el('th', { scope: 'col', text: max.label + ' (' + max.share + ')' }),
          ])]),
          el('tbody', {}, rows),
        ]),
      ]),
      el('h4', { text: '어떻게 만들었나요' }),
      el('ul', { class: 'source-list small' }, gr.meta.method.map((m) => el('li', { text: m }))),
      el('h4', { text: '근거 자료' }),
      el('ul', { class: 'source-list small' }, gr.evidence.map((e) => el('li', {}, [
        el('b', { text: e.who + ' (' + e.year + ')' }), ' ' + e.finding + ' ',
        el('a', { href: e.url, target: '_blank', rel: 'noopener noreferrer', text: e.via }),
      ]))),
      compare,
    ]);
  }

  // ---------------------------------------------------------------------------
  // 5. 이 계획으로 노려 볼 학과
  // ---------------------------------------------------------------------------
  function renderRec(ui, ctx) {
    const sec = ui.els.rec;
    const h = el('h2', { id: 'rec-title', text: '5. 이 계획으로 노려 볼 학과' });
    if (ctx.kind !== 'ok') {
      sec.setAttribute('data-state', ctx.kind);
      setChildren(sec, [h, waitMsg(ctx, '계획마다 노려 볼 학과를 보여 줘요')]);
      return;
    }
    const b = ctx.b;
    if (!b.done.length) {
      sec.setAttribute('data-state', 'no-input');
      setChildren(sec, [h, el('p', { class: 'muted', text: '2번에서 내신을 넣으면 계획마다 노려 볼 학과가 나와요.' }), recFoot(ui)]);
      return;
    }
    sec.setAttribute('data-state', 'ready');

    // 어떤 계획의 성적으로 볼지
    let chosen;
    let planSeg = null;
    if (!b.remaining) {
      chosen = { id: 'final', final: b.current, judge: ctx.goal.current };
    } else {
      const byId = {};
      ctx.goal.plans.forEach((p) => {
        byId[p.id] = p;
      });
      if (ctx.custom && ctx.custom.plan) byId.custom = ctx.custom.plan;
      const want = ui.state.plan;
      const id = want && byId[want] ? want : ctx.goal.reach === 'keep' ? 'keep' : 'steady';
      chosen = byId[id];
      planSeg = el('div', { class: 'seg seg-plan', role: 'group', 'aria-labelledby': 'rec-plan-label' }, REC_PLANS.map((pid) => {
        const btn = el('button', {
          type: 'button', class: 'seg-btn', 'data-plan': pid, 'aria-pressed': pid === id ? 'true' : 'false',
          disabled: byId[pid] ? null : true, text: planLabel(ui, pid),
        });
        btn.addEventListener('click', () => {
          ui.state.plan = pid;
          ui.more = {};
          save(ui);
          renderRec(ui, ui.ctx);
          focusSel('#rec-section [data-plan="' + pid + '"]');
        });
        return btn;
      }));
    }
    const x = chosen.judge.x;

    // 어디서 고를지: 같은 분류 / 같은 대학
    const scope = ctx.dept ? ui.state.scope : 'univ';
    const catName = ctx.dept ? ui.catNames[ctx.dept.cat] || '같은 분류' : null;
    let scopeSeg = null;
    if (ctx.dept) {
      scopeSeg = el('div', { class: 'seg seg-2', role: 'group', 'aria-labelledby': 'rec-scope-label' }, [
        ['cat', '같은 분류 · ' + catName],
        ['univ', '같은 대학 · ' + ctx.univ.name],
      ].map((o) => {
        const btn = el('button', { type: 'button', class: 'seg-btn', 'data-scope': o[0], 'aria-pressed': o[0] === scope ? 'true' : 'false', text: o[1] });
        btn.addEventListener('click', () => {
          ui.state.scope = o[0];
          ui.more = {};
          save(ui);
          renderRec(ui, ui.ctx);
          focusSel('#rec-section [data-scope="' + o[0] + '"]');
        });
        return btn;
      }));
    }
    const refs = scope === 'cat'
      ? DS.unitsFor(ui.data, [{ type: 'cat', id: ctx.dept.cat }])
      : ctx.univ.depts.map((d, i) => ({ univIndex: ui.target.univIndex, deptIndex: i }));
    const r = J.judgeUnits(ui.data, refs, x, { track: ctx.track.id });

    const children = [h];
    if (planSeg) children.push(el('p', { class: 'filter-label', id: 'rec-plan-label', text: '어떤 계획으로 볼까요?' }), planSeg);
    if (scopeSeg) children.push(el('p', { class: 'filter-label', id: 'rec-scope-label', text: '어디서 찾을까요?' }), scopeSeg);
    children.push(el('p', { class: 'rec-basis' }, [
      chosen.id === 'final' ? '5학기 최종 평균 ' : '‘' + planLabel(ui, chosen.id) + '’이면 5학기 최종 ',
      el('b', { text: fmt2(chosen.final) }),
      ' → 9등급 ',
      el('b', { text: fmt2(chosen.judge.nine) }),
      '로, ' + trackLabel(ctx) + ' 70%컷과 비교했어요.',
    ]));

    const notes = [];
    if (ctx.track.rules === 'jonghap') notes.push(['warn', JONGHAP_NOTICE]);
    if (ctx.track.id === 'jonghap2') {
      const names = univList(ui).filter((u) => u.jonghap2Name).map((u) => u.name + ' ' + u.jonghap2Name);
      notes.push(['info', '두 번째 종합 전형은 ' + names.join(', ') + '에만 있어서 다른 대학 학과는 판정하지 않아요.']);
    }
    if (notes.length) children.push(el('ul', { class: 'notes' }, notes.map((n) => el('li', { class: n[0], text: n[1] }))));

    const rules = J.describeRules(ctx.track.id);
    children.push(el('ul', { class: 'legend', 'aria-label': '판정 기준' }, rules.levels.map((l) => el('li', {}, [chip(l.level), ' ' + l.text]))));

    const levelText = J.LEVELS.filter((l) => J.rulesFor(ctx.track.id).some((x) => x.level === l.id))
      .map((l) => l.label + ' ' + r.levels[l.id].length).join(' · ');
    children.push(el('p', { class: 'result-count', id: 'rec-count', 'data-shown': String(r.shown) }, [
      (scope === 'cat' ? catName + ' 학과 ' : ctx.univ.name + ' 학과 ') + count(r.total) + '개 중 ' + count(r.shown) + '개',
      el('span', { class: 'small muted', text: ' (' + levelText + ')' }),
    ]));

    if (!r.shown) {
      children.push(el('p', { class: 'result-msg', text: '이 계획으로는 안정~도전 범위에 드는 학과가 없어요. 더 높은 노력 수준이나 다른 범위를 골라 보세요.' }));
    }
    J.LEVELS.forEach((l) => {
      if (r.levels[l.id].length) children.push(recGroup(ui, l, r.levels[l.id]));
    });

    const noTrack = r.undisclosed.filter((it) => it.reason === 'no-track').length;
    const hidden = r.undisclosed.length - noTrack;
    const out = [];
    if (r.hidden.length) out.push('범위 밖(' + rules.hiddenText + ') ' + r.hidden.length + '개');
    if (hidden) out.push('등급 미공개 ' + hidden + '개');
    if (noTrack) out.push('그 대학에 전형이 없는 ' + noTrack + '개');
    if (out.length) children.push(el('p', { class: 'notes-line', text: out.join(' · ') + '는 목록에서 뺐어요.' }));

    children.push(recFoot(ui));
    setChildren(sec, children);
  }

  function recGroup(ui, level, items) {
    const limit = Math.max(CARD_FIRST, ui.more[level.id] || 0);
    const visible = items.slice(0, limit);
    const group = el('section', {
      class: 'level-group lv-' + level.id, 'data-level': level.id, 'aria-label': level.label + ' ' + items.length + '개',
    }, [
      el('h4', {}, [chip(level.id), el('span', { text: count(items.length) + '개' })]),
      el('div', { class: 'cards' }, visible.map((it) => recCard(ui, it))),
    ]);
    const rest = items.length - visible.length;
    if (rest > 0) {
      const add = Math.min(CARD_STEP, rest);
      const more = el('button', {
        type: 'button', class: 'btn more-btn', text: level.label + ' ' + add + '개 더 보기' + (rest > add ? ' (남은 ' + count(rest) + '개)' : ''),
      });
      more.addEventListener('click', () => {
        ui.more[level.id] = limit + CARD_STEP;
        renderRec(ui, ui.ctx);
        const card = ui.els.rec.querySelectorAll('[data-level="' + level.id + '"] .cards > *')[limit];
        if (card) card.focus();
      });
      group.appendChild(more);
    }
    return group;
  }

  /** 학과 카드 (내신 계산기 결과 카드와 같은 모양) + 목표로 정하기 */
  function recCard(ui, item) {
    const isTarget = ui.target && ui.target.deptIndex != null && item.univIndex === ui.target.univIndex && item.deptIndex === ui.target.deptIndex;
    let pick = null;
    if (!isTarget) {
      pick = el('button', { type: 'button', class: 'btn-text uc-pick', text: '이 학과를 목표로' });
      pick.addEventListener('click', () => {
        pickTarget(ui, item.univIndex, item.deptIndex);
        const sec = document.getElementById('need-section');
        const title = document.getElementById('need-title');
        if (title) {
          title.setAttribute('tabindex', '-1');
          title.focus({ preventScroll: true });
        }
        if (sec) sec.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
      });
    }
    return el('article', { class: 'unit-card lv-' + item.level + (isTarget ? ' is-target' : ''), 'data-id': item.id, tabindex: '-1' }, [
      el('div', { class: 'uc-top' }, [
        el('span', { class: 'uc-name' }, [
          el('span', { class: 'uc-univ', text: item.univName }), ' ', el('span', { class: 'uc-dept', text: item.name }),
          isTarget ? el('span', { class: 'tag-target', text: '목표' }) : null,
        ]),
        chip(item.level),
      ]),
      el('span', { class: 'uc-meta', text: item.region + ' · ' + item.group + (item.trackName ? ' · ' + item.trackName : '') }),
      el('span', { class: 'uc-line' }, [el('span', { class: 'nowrap' }, ['70%컷 ', el('b', { text: fmt2(item.c) }),
        item.capped ? el('span', { class: 'muted', text: ' (일반고 기준 · 원래 ' + fmt2(item.cRaw) + ')' }) : null]), ' · ', gapEl(item.d)]),
      deptNoteEl(item),
      item.note ? el('span', { class: 'uc-note', text: '※ ' + item.note }) : null,
      pick,
    ]);
  }

  function recFoot(ui) {
    const meta = ui.data.universities.meta || {};
    return el('div', { class: 'result-foot' }, [
      el('p', { class: 'disclaimer-strong', text: '이 결과는 예상치이며 실제 합격을 보장하지 않습니다.' }),
      el('h3', { text: '데이터 출처와 한계' }),
      el('ul', { class: 'source-list small muted' }, [
        meta.source ? el('li', { text: '대학 70%컷: ' + meta.source + (meta.collectedAt ? ' (수집일 ' + meta.collectedAt + ')' : '') }) : null,
        el('li', { text: '상승 곡선: ' + ui.growth.meta.warning }),
        el('li', { text: '판정 기준은 내신 계산기와 같아요. 같은 평균도 쌓인 학기 수와 지역에 따라 환산값이 달라져요.' }),
        el('li', { text: '2028학년도부터 성취도(A~E) 반영, 교과전형의 서류·정성평가 확대 등이 있어 2026학년도 컷이 그대로 반복된다는 보장은 없어요.' }),
      ]),
      el('p', { class: 'small' }, [el('a', { href: RESEARCH_URL, text: '조사 근거 전체 보기 (docs/research)' })]),
    ]);
  }

  GC.goalUI = { mount: mount, normalizeState: normalizeState };
})(window);
