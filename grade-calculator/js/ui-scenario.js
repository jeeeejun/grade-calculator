/*
 * ui-scenario.js — 결과 화면의 계산 방식 탭(A·B·C)과 B·C 화면 (화면 코드)
 *
 * CLAUDE.md "화면 구성 3. 계산 방식 (탭 3개)", "계산 규칙 3-2(시나리오 결과는 n = 5)·3-4"
 * - 탭: A 지금 내신으로 보기 / B 앞으로 내신 정하기 / C 다음 학기 도전 내신 추천.
 *   마지막으로 연 탭과 B·C에서 고른 값(시나리오, 상승폭, 직접 넣은 값, 고친 목표)을 저장한다.
 * - B: 남은 학기를 시나리오로 채운 5학기 최종 평균 → 9등급. 비교표의 줄을 고르면 그 시나리오로 판정한다.
 * - C: 마지막 학기 평균 − dmax = 다음 학기 추천 목표(고칠 수 있음). '지금 → 목표 달성 시'로 비교한다.
 * - 계산은 scenario.js(compare, nextTarget, creditsFor, dmax)와 convert.js(toNine). 이 파일에는 계산 숫자를 쓰지 않는다.
 * - 판정 카드·필터·학과 선택은 결과 화면(ui-result.js) 것을 그대로 쓴다. 여기서는 판정에 쓸 환산값만 돌려주고,
 *   대학 수는 결과 화면이 넘겨준 countAt(x)로 센다(필터·고른 학과 조건 그대로).
 * - A탭 화면은 ui-result.js가 그린다.
 * 먼저 dom.js, convert.js, scenario.js, grades.js, judge.js를 불러와야 한다.
 */
(function (root) {
  'use strict';

  const GC = root.GC;
  const el = GC.dom.el;
  const setChildren = GC.dom.setChildren;
  const C = GC.convert;
  const S = GC.scenario;
  const G = GC.grades;
  const J = GC.judge;
  const fmt2 = C.fmt2;

  const TABS = [
    { id: 'A', name: '지금 내신으로 보기' },
    { id: 'B', name: '앞으로 내신 정하기' },
    { id: 'C', name: '다음 학기 도전 내신 추천' },
  ];
  const SAME = 1e-9; // 소수 계산 오차만큼은 같은 값으로 본다

  function isNum(x) {
    return typeof x === 'number' && isFinite(x);
  }

  /** 비교표에 쓰는 짧은 이름 */
  function shortName(mode) {
    return mode === 'ceiling' ? '전부 1등급' : S.MODES[mode];
  }

  function chip(level) {
    return el('span', { class: 'chip lv-' + level.id, text: level.label });
  }

  // ---------------------------------------------------------------------------
  // 저장값
  // ---------------------------------------------------------------------------
  /** '꾸준한 상승' 상승폭을 슬라이더 범위와 눈금에 맞춘다 */
  function snapStep(x) {
    const r = S.STEP_RANGE;
    if (!isNum(x)) return S.DEFAULT_STEP;
    const v = Math.min(r.max, Math.max(r.min, x));
    return C.round(r.min + Math.round((v - r.min) / r.step) * r.step, 2);
  }

  /**
   * 저장값 → 화면 상태. 모르는 값·망가진 값은 처음 값으로 바꾼다.
   * {v, tab: 'A'|'B'|'C', mode, step, custom: {'2-1': '2.30'}, target: {base, count, text}|null}
   * target은 마지막 학기 평균(base)과 끝난 학기 수(count)가 그대로일 때만 쓴다.
   */
  function normalize(saved) {
    const s = saved && typeof saved === 'object' ? saved : {};
    const custom = {};
    if (s.custom && typeof s.custom === 'object') {
      G.SEMESTERS.forEach((m) => {
        if (typeof s.custom[m.key] === 'string') custom[m.key] = s.custom[m.key].slice(0, G.LIMITS.numberLength);
      });
    }
    const t = s.target;
    const target = t && typeof t === 'object' && isNum(t.base) && isNum(t.count) && typeof t.text === 'string'
      ? { base: t.base, count: t.count, text: t.text.slice(0, G.LIMITS.numberLength) }
      : null;
    return {
      v: 1,
      tab: TABS.some((x) => x.id === s.tab) ? s.tab : 'A',
      mode: S.ORDER.indexOf(s.mode) >= 0 ? s.mode : 'keep',
      step: snapStep(s.step),
      custom: custom,
      target: target,
    };
  }

  function save(ui) {
    const s = ui.state;
    ui.onChange({
      v: 1, tab: s.tab, mode: s.mode, step: s.step,
      custom: Object.assign({}, s.custom), target: s.target ? Object.assign({}, s.target) : null,
    });
  }

  /** 1.00~5.00 평균 칸 읽기 → {value} | {error} */
  function parseGrade(text, emptyMsg) {
    const r = G.parseNumber(text);
    if (r.empty) return { error: emptyMsg };
    if (r.error || r.value < G.LIMITS.avgMin || r.value > G.LIMITS.avgMax) return { error: G.MSG.avg };
    return { value: r.value };
  }

  // ---------------------------------------------------------------------------
  // 붙이기
  // ---------------------------------------------------------------------------
  /**
   * @param {object} opts
   *   tablist  탭 버튼을 넣을 요소 (role="tablist")
   *   panel    탭 내용 요소 (role="tabpanel", id 필요)
   *   hostB    B 화면을 넣을 요소, hostC  C 화면을 넣을 요소
   *   state    저장해 둔 값 (없으면 null)
   *   onChange (state) => void — 저장할 때
   *   onUpdate () => void — 탭이나 B·C 값이 바뀌어 결과를 다시 그려야 할 때
   */
  function mount(opts) {
    const ui = {
      state: normalize(opts.state),
      onChange: opts.onChange || function () {},
      onUpdate: opts.onUpdate || function () {},
      tablist: opts.tablist,
      panel: opts.panel,
      hostB: opts.hostB,
      hostC: opts.hostC,
      tabs: {},
    };
    buildTabs(ui);
    buildB(ui);
    buildC(ui);
    syncTabs(ui);
    return {
      tab: () => ui.state.tab,
      setTab: (id) => setTab(ui, id),
      /** B·C 화면을 그리고 판정에 쓸 값을 돌려준다. A탭이면 null */
      render: (ctx) => render(ui, ctx),
      hide: () => {
        ui.hostB.hidden = true;
        ui.hostC.hidden = true;
      },
    };
  }

  function buildTabs(ui) {
    TABS.forEach((t) => {
      const tab = el('button', {
        type: 'button', class: 'tab rtab', role: 'tab', id: 'rtab-' + t.id, 'aria-controls': ui.panel.id,
      }, [el('span', { class: 'rtab-key', 'aria-hidden': 'true', text: t.id }), el('span', { class: 'rtab-name', text: t.name })]);
      tab.addEventListener('click', () => setTab(ui, t.id));
      ui.tablist.appendChild(tab);
      ui.tabs[t.id] = tab;
    });
    // ←/→, Home/End로 탭 이동 (입력 방식 탭과 같게 바로 연다)
    ui.tablist.addEventListener('keydown', (e) => {
      const ids = TABS.map((t) => t.id);
      const i = ids.indexOf(ui.state.tab);
      let next = null;
      if (e.key === 'ArrowRight') next = ids[(i + 1) % ids.length];
      else if (e.key === 'ArrowLeft') next = ids[(i + ids.length - 1) % ids.length];
      else if (e.key === 'Home') next = ids[0];
      else if (e.key === 'End') next = ids[ids.length - 1];
      if (!next) return;
      e.preventDefault();
      setTab(ui, next);
      ui.tabs[next].focus();
    });
  }

  function syncTabs(ui) {
    TABS.forEach((t) => {
      const on = ui.state.tab === t.id;
      ui.tabs[t.id].setAttribute('aria-selected', on ? 'true' : 'false');
      ui.tabs[t.id].tabIndex = on ? 0 : -1;
    });
    ui.panel.setAttribute('aria-labelledby', 'rtab-' + ui.state.tab);
  }

  function setTab(ui, id) {
    if (ui.state.tab === id) return;
    ui.state.tab = id;
    syncTabs(ui);
    save(ui);
    ui.onUpdate();
  }

  function setMode(ui, mode) {
    if (ui.state.mode === mode) return;
    ui.state.mode = mode;
    save(ui);
    ui.onUpdate();
  }

  function setStep(ui, x) {
    const v = snapStep(x);
    if (v === ui.state.step) return;
    ui.state.step = v;
    save(ui);
    ui.onUpdate();
  }

  function onCustomInput(ui, key, text) {
    // 처음 고칠 때 화면에 보이던 다른 칸 값도 함께 저장한다 (나중에 누적 평균이 바뀌어도 그대로 보이게)
    ui.b.fields.forEach((f) => {
      if (typeof ui.state.custom[f.key] !== 'string') ui.state.custom[f.key] = f.input.value;
    });
    ui.state.custom[key] = text;
    save(ui);
    ui.onUpdate();
  }

  function setTarget(ui, text) {
    const base = ui.c.base;
    if (!base) return;
    ui.state.target = { base: base.last, count: base.count, text: text };
    save(ui);
    ui.onUpdate();
  }

  // ---------------------------------------------------------------------------
  // 만들기 (입력 칸·슬라이더·표의 줄은 한 번 만들고, 그릴 때는 글자만 바꾼다 — 고치는 중에 커서가 튀지 않게)
  // ---------------------------------------------------------------------------
  function buildB(ui) {
    const b = (ui.b = { rows: {}, fields: [], fieldSig: null });
    b.notice = el('div', { class: 'scn-notice', hidden: true });
    b.intro = el('p', { class: 'small muted' });
    b.gap = el('p', { class: 'warn-line', hidden: true });

    // 시나리오 비교표 (줄을 고르면 그 시나리오로 판정)
    b.unitHead = el('th', { scope: 'colgroup', colspan: String(J.LEVELS.length), class: 'cmp-group' });
    const thead = el('thead', {}, [
      el('tr', {}, [
        el('th', { scope: 'col', rowspan: '2', class: 'cmp-first', text: '시나리오' }),
        el('th', { scope: 'col', rowspan: '2', class: 'num' }, ['최종', el('br'), '평균']),
        el('th', { scope: 'col', rowspan: '2', class: 'num' }, ['9등급', el('br'), '환산']),
        b.unitHead,
      ]),
      el('tr', {}, J.LEVELS.map((l) => el('th', { scope: 'col', class: 'num lv-h lv-' + l.id, text: l.label }))),
    ]);
    const tbody = el('tbody');
    S.ORDER.forEach((mode) => {
      const radio = el('input', { type: 'radio', name: 'scn-mode', value: mode, id: 'scn-' + mode });
      radio.addEventListener('change', () => {
        if (radio.checked) setMode(ui, mode);
      });
      const sub = el('span', { class: 'cmp-sub', hidden: true });
      const cells = { final: el('td', { class: 'num' }), nine: el('td', { class: 'num cmp-nine' }) };
      J.LEVELS.forEach((l) => {
        cells[l.id] = el('td', { class: 'num' });
      });
      const tr = el('tr', { 'data-mode': mode }, [
        el('th', { scope: 'row', class: 'cmp-first' }, [
          el('label', { class: 'cmp-pick' }, [radio, el('span', { class: 'cmp-name' }, [el('span', { text: shortName(mode) }), sub])]),
        ]),
        cells.final,
        cells.nine,
      ].concat(J.LEVELS.map((l) => cells[l.id])));
      b.rows[mode] = { tr: tr, radio: radio, sub: sub, cells: cells };
      tbody.appendChild(tr);
    });
    // 줄의 어느 칸을 눌러도 그 시나리오를 고른다 (이름 칸은 label이 라디오를 누른다)
    tbody.addEventListener('click', (e) => {
      if (e.target.closest('label')) return;
      const tr = e.target.closest('tr[data-mode]');
      if (!tr) return;
      const mode = tr.getAttribute('data-mode');
      b.rows[mode].radio.checked = true;
      setMode(ui, mode);
    });
    b.table = el('table', { class: 'cmp-table', id: 'scn-compare' }, [
      el('caption', {}, [
        el('span', { class: 'cmp-title', text: '시나리오 비교' }),
        el('span', { class: 'cmp-hint', text: '줄을 누르면 아래 판정이 그 시나리오로 바뀌어요.' }),
      ]),
      thead,
      tbody,
    ]);
    b.countNote = el('p', { class: 'small muted cmp-note' });

    // 고른 시나리오
    b.title = el('h3', { id: 'scn-title' });
    b.desc = el('p', { class: 'small' });

    const r = S.STEP_RANGE;
    b.stepOut = el('output', { class: 'step-out', for: 'scn-step' });
    b.step = el('input', {
      class: 'range', type: 'range', id: 'scn-step', min: String(r.min), max: String(r.max), step: String(r.step), value: String(ui.state.step),
    });
    b.step.addEventListener('input', () => setStep(ui, Number(b.step.value)));
    b.stepBox = el('div', { class: 'step-box', hidden: true }, [
      el('div', { class: 'step-head' }, [el('label', { class: 'filter-label', for: 'scn-step', text: '학기당 상승폭' }), b.stepOut]),
      b.step,
      el('div', { class: 'range-ends', 'aria-hidden': 'true' }, [el('span', { text: fmt2(r.min) }), el('span', { text: fmt2(r.max) })]),
    ]);

    b.fieldsEl = el('div', { class: 'custom-fields' });
    b.customReset = el('button', { type: 'button', class: 'btn-text', id: 'scn-custom-reset', text: '처음 값으로 되돌리기' });
    b.customReset.addEventListener('click', () => {
      ui.state.custom = {};
      b.fieldSig = null; // 칸을 처음 값으로 다시 만든다
      save(ui);
      ui.onUpdate();
      if (b.fields[0]) b.fields[0].input.focus();
    });
    b.customBox = el('div', { class: 'custom-box', hidden: true }, [
      el('p', { class: 'small muted', text: '남은 학기마다 받을 것 같은 5등급 평균(1.00~5.00)을 넣어 보세요. 처음 값은 ‘유지’와 같은 지금 누적 평균이에요.' }),
      b.fieldsEl,
      b.customReset,
    ]);

    b.riseList = el('ul', { class: 'rise-list' });
    b.dmax = dmaxBox();
    b.maxBox = el('div', { class: 'max-box', hidden: true }, [
      b.riseList,
      el('p', { class: 'small muted', text: '‘최대 노력’ 상승폭은 공식 통계가 없어 만든 가정값이에요. 아주 열심히 했을 때를 가정한 값이라, 누구나 이만큼 오른다는 뜻은 아니에요.' }),
      b.dmax.node,
    ]);
    b.ceilBox = el('p', {
      class: 'warn-box', hidden: true,
      text: '참고용 · 이론상 최대치예요. 목표라기보다 ‘아무리 올려도 여기까지’라는 기준으로만 보세요.',
    });

    b.strip = el('ol', { class: 'sem-strip', 'aria-label': '학기별 5등급 평균 (끝난 학기와 시나리오로 채운 학기)' });
    b.stats = el('div', { class: 'result-stats' });
    b.msg = el('p', { class: 'result-msg', hidden: true });
    b.convNote = el('p', {
      class: 'small muted',
      text: '시나리오 결과는 5학기가 모두 쌓였다고 보고 환산해요. 같은 평균도 쌓인 학기 수와 지역에 따라 달라집니다.',
    });

    b.body = el('div', { class: 'scn-body' }, [
      b.intro,
      b.gap,
      el('div', { class: 'table-wrap cmp-wrap' }, [b.table]),
      b.countNote,
      el('section', { class: 'scn-detail', 'aria-labelledby': 'scn-title' }, [
        b.title, b.desc, b.stepBox, b.customBox, b.maxBox, b.ceilBox, b.strip, b.stats, b.msg, b.convNote,
      ]),
    ]);
    setChildren(ui.hostB, [b.notice, b.body]);
  }

  function buildC(ui) {
    const c = (ui.c = { base: null });
    c.notice = el('div', { class: 'scn-notice', hidden: true });
    c.gap = el('p', { class: 'warn-line', hidden: true });
    c.eq = el('div', { class: 'target-eq' });
    c.eqNote = el('p', { class: 'small muted' });

    c.label = el('label', { class: 'filter-label', for: 'next-target' });
    c.input = el('input', {
      class: 'input target-input', id: 'next-target', type: 'text', inputmode: 'decimal', autocomplete: 'off',
      maxlength: String(G.LIMITS.numberLength), 'aria-describedby': 'next-target-msg',
    });
    c.input.addEventListener('input', () => setTarget(ui, c.input.value));
    c.err = el('p', { class: 'field-msg', id: 'next-target-msg', hidden: true });
    c.reset = el('button', { type: 'button', class: 'btn-text', id: 'next-target-reset', hidden: true });
    c.reset.addEventListener('click', () => {
      ui.state.target = null;
      save(ui);
      ui.onUpdate();
      c.input.focus();
    });
    c.field = el('div', { class: 'target-field' }, [c.label, el('div', { class: 'target-row' }, [c.input, c.reset]), c.err]);

    c.compare = el('div', { class: 'nn-wrap' });
    c.dmax = dmaxBox();
    c.assume = el('div', { class: 'assume' }, [
      el('p', { class: 'small muted', text: '‘최대 노력’ 상승폭은 공식 통계가 없어 만든 가정값이에요. 아주 열심히 했을 때를 가정한 값이라, 누구나 이만큼 오른다는 뜻은 아니에요.' }),
      c.dmax.node,
    ]);
    c.body = el('div', { class: 'scn-body' }, [c.gap, c.eq, c.eqNote, c.field, c.compare, c.assume]);
    setChildren(ui.hostC, [c.notice, c.body]);
  }

  /** dmax 표 (열고 닫은 상태가 다시 그려도 유지되도록 표의 줄만 바꾼다) */
  function dmaxBox() {
    const tbody = el('tbody');
    const node = el('details', { class: 'out-box dmax-box' }, [
      el('summary', { text: '가정한 ‘최대 노력’ 상승폭 표 보기' }),
      el('table', { class: 'step-table' }, [
        el('caption', { class: 'small muted', text: '직전 학기 평균(5등급)에 따라 다음 학기에 최대로 오를 수 있다고 가정한 폭이에요.' }),
        el('thead', {}, [el('tr', {}, [
          el('th', { scope: 'col', text: '직전 학기 평균' }),
          el('th', { scope: 'col', class: 'num', text: '상승폭' }),
        ])]),
        tbody,
      ]),
    ]);
    return {
      node: node,
      /** mark: 표에 '마지막 학기'로 표시할 평균 */
      update: (mark) => {
        const table = S.DMAX_TABLE;
        const now = isNum(mark) ? S.dmax(mark) : null;
        setChildren(tbody, table.map((row, i) => {
          const upper = i > 0 ? table[i - 1].min : null;
          const lower = isFinite(row.min) ? row.min : null;
          let range = fmt2(lower) + ' 이상';
          if (lower == null) range = fmt2(upper) + ' 미만';
          else if (upper != null) range = fmt2(lower) + ' 이상 ' + fmt2(upper) + ' 미만';
          const on = now != null && row.step === now; // 구간마다 상승폭이 달라서 상승폭으로 구간을 찾는다
          return el('tr', { class: on ? 'is-on' : null }, [
            el('td', {}, [range, on ? el('span', { class: 'tag-now', text: '마지막 학기' }) : null]),
            el('td', { class: 'num', text: fmt2(row.step) }),
          ]);
        }));
      },
    };
  }

  // ---------------------------------------------------------------------------
  // 그리기
  // ---------------------------------------------------------------------------
  /**
   * @param ctx {sum, data, deptMode, countAt(x) → {total, levels: {safe, fit, reach, challenge}}}
   * @returns null(A탭) | {state, x: null} (계산할 수 없음) | {state: 'ready', x, nine, avg5, n, tag, text, attrs}
   */
  function render(ui, ctx) {
    const tab = ui.state.tab;
    ui.hostB.hidden = tab !== 'B';
    ui.hostC.hidden = tab !== 'C';
    if (tab === 'B') return renderB(ui, ctx);
    if (tab === 'C') return renderC(ui, ctx);
    return null;
  }

  function futureKeysOf(sum) {
    return G.SEMESTERS.map((m) => m.key).filter((k) => sum.completedKeys.indexOf(k) < 0);
  }

  /** 시나리오를 계산할 수 없을 때의 안내. 계산할 수 있으면 null */
  function noticeFor(tab, sum, data) {
    if (!sum || !sum.completedCount) {
      return {
        state: 'empty',
        text: tab === 'B'
          ? '내신을 1학기 이상 넣으면, 남은 학기를 시나리오로 채워 5학기 최종 결과를 보여 드려요.'
          : '내신을 1학기 이상 넣으면, 마지막 학기 평균을 바탕으로 다음 학기 목표를 추천해 드려요.',
      };
    }
    if (sum.completedCount >= S.TOTAL_SEMESTERS) {
      return {
        state: 'final',
        toA: true,
        text: tab === 'B'
          ? '5학기를 모두 넣어서 남은 학기가 없어요. ‘A. 지금 내신으로 보기’가 최종 결과예요.'
          : '5학기를 모두 넣어서 추천할 다음 학기가 없어요. 최종 결과는 ‘A. 지금 내신으로 보기’에서 확인하세요.',
      };
    }
    if (!data) return { state: 'loading', text: '데이터를 불러오는 중…' };
    return null;
  }

  function showNotice(ui, part, notice) {
    part.notice.hidden = !notice;
    part.body.hidden = !!notice;
    if (!notice) return;
    const children = [el('p', { class: 'result-msg', text: notice.text })];
    if (notice.toA) {
      const go = el('button', { type: 'button', class: 'btn', text: 'A. 지금 내신으로 보기' });
      go.addEventListener('click', () => {
        setTab(ui, 'A');
        ui.tabs.A.focus();
      });
      children.push(go);
    }
    setChildren(part.notice, children);
  }

  function gapNote(part, sum) {
    const gaps = sum.gaps || [];
    part.gap.hidden = !gaps.length;
    part.gap.textContent = gaps.length ? gaps.join(', ') + ' 학기가 비어 있어요. 빈 학기도 앞으로 받을 학기로 보고 계산했어요.' : '';
  }

  // B. 앞으로 내신 정하기 -------------------------------------------------------
  function renderB(ui, ctx) {
    const b = ui.b;
    const sum = ctx.sum;
    const notice = noticeFor('B', sum, ctx.data);
    showNotice(ui, b, notice);
    if (notice) return { state: notice.state, x: null };

    const futureKeys = futureKeysOf(sum);
    const custom = customOf(ui, sum, futureKeys);
    const rows = S.compare(sum.done, {
      step: ui.state.step,
      custom: custom.values,
      credits: S.creditsFor(sum.doneCredits, sum.completedCount),
    });
    rows.forEach((r) => {
      if (!r.result) return;
      r.conv = C.toNine(r.result.final, S.TOTAL_SEMESTERS, ctx.data.conversion);
      r.x = J.judgeX(r.conv.nine);
      r.count = ctx.countAt(r.x);
    });
    const sel = rows.filter((r) => r.mode === ui.state.mode)[0];

    b.intro.textContent = '끝난 ' + sum.completedCount + '학기 뒤 남은 ' + futureKeys.length + '학기(' + futureKeys.join(', ') +
      ')를 시나리오로 채워, 5학기 최종 평균으로 다시 판정해요.';
    gapNote(b, sum);
    renderTable(ui, ctx, rows);
    renderDetail(ui, sum, futureKeys, custom, sel);
    if (!sel.result) return { state: 'incomplete', x: null };
    return {
      state: 'ready',
      x: sel.x,
      nine: sel.conv.nine,
      avg5: sel.result.final, // 올1 표시용: 판정값을 만든 5등급 평균과 학기 수
      n: 5,
      tag: 'B',
      text: shortName(sel.mode) + ' · 5학기 최종 9등급',
      attrs: { scenario: sel.mode, final: C.round(sel.result.final, 4) },
    };
  }

  /** 직접 설정 칸: 저장한 글자(없으면 지금 누적 평균) → 값. 하나라도 틀리면 values는 null */
  function customOf(ui, sum, futureKeys) {
    const first = fmt2(sum.current);
    const fields = futureKeys.map((k) => {
      const saved = ui.state.custom[k];
      const text = typeof saved === 'string' ? saved : first;
      const r = parseGrade(text, '이 학기 평균을 넣어 주세요.');
      return { key: k, text: text, value: r.error ? null : r.value, error: r.error || null };
    });
    return {
      fields: fields,
      values: fields.every((f) => f.value != null) ? fields.map((f) => f.value) : null,
      edited: futureKeys.some((k) => typeof ui.state.custom[k] === 'string'),
    };
  }

  function renderTable(ui, ctx, rows) {
    const b = ui.b;
    const noun = ctx.deptMode ? '학과' : '대학';
    b.unitHead.textContent = '갈 수 있는 ' + noun + ' 수';
    rows.forEach((r) => {
      const row = b.rows[r.mode];
      const on = r.mode === ui.state.mode;
      row.tr.classList.toggle('is-on', on);
      row.radio.checked = on;
      row.tr.setAttribute('data-x', r.result ? String(r.x) : '');
      setSub(row.sub, r, ui.state.step);
      row.cells.final.textContent = r.result ? fmt2(r.result.final) : '—';
      row.cells.nine.textContent = r.result ? fmt2(r.conv.nine) : '—';
      J.LEVELS.forEach((l) => {
        const v = r.count ? r.count.levels[l.id] : null;
        const cell = row.cells[l.id];
        cell.textContent = v == null ? '—' : String(v);
        cell.classList.toggle('zero', v === 0);
      });
    });
    b.countNote.textContent = noun + ' 수는 아래 ' + (ctx.deptMode ? '고른 학과와 ' : '') + '필터 조건 그대로 센 수예요. ' +
      '최종 평균은 5등급, 9등급 환산은 5학기가 쌓인 기준이에요.';
  }

  function setSub(node, r, step) {
    let text = '';
    let cls = 'cmp-sub';
    if (r.mode === 'steady') text = fmt2(step) + '씩';
    else if (r.mode === 'max') text = '가정값';
    else if (r.mode === 'ceiling') {
      text = '참고용';
      cls += ' is-ref';
    } else if (r.mode === 'custom' && !r.result) {
      text = '칸 확인';
      cls += ' is-warn';
    }
    node.textContent = text;
    node.className = cls;
    node.hidden = !text;
  }

  function descOf(mode, sum, step) {
    if (mode === 'keep') return '남은 학기마다 지금 누적 평균(' + fmt2(sum.current) + ')을 그대로 받는다고 봐요.';
    if (mode === 'steady') return '직전 학기보다 학기마다 ' + fmt2(step) + '씩 좋아진다고 봐요. 1.00보다 좋아지지는 않아요. 아래 막대로 폭을 바꿀 수 있어요.';
    if (mode === 'max') return '첫 남은 학기는 직전 학기 구간의 ‘최대 노력’ 상승폭만큼, 그다음 학기부터는 그 절반씩 좋아진다고 봐요.';
    if (mode === 'custom') return '남은 학기마다 받을 것 같은 평균을 직접 넣어요.';
    return '남은 학기를 모두 1.00으로 받는 경우예요.';
  }

  function renderDetail(ui, sum, futureKeys, custom, sel) {
    const b = ui.b;
    const mode = sel.mode;
    b.title.textContent = '고른 시나리오: ' + S.MODES[mode];
    b.desc.textContent = descOf(mode, sum, ui.state.step);

    b.stepBox.hidden = mode !== 'steady';
    b.stepOut.textContent = fmt2(ui.state.step);
    if (Number(b.step.value) !== ui.state.step) b.step.value = String(ui.state.step);
    b.step.setAttribute('aria-valuetext', '학기마다 ' + fmt2(ui.state.step) + '씩');

    b.customBox.hidden = mode !== 'custom';
    renderFields(ui, custom);
    b.customReset.hidden = !custom.edited;

    b.maxBox.hidden = mode !== 'max';
    if (mode === 'max') renderRise(ui, sum, futureKeys, sel.result);
    b.ceilBox.hidden = mode !== 'ceiling';

    setChildren(b.strip, stripItems(sum, futureKeys, sel.result));

    b.stats.hidden = !sel.result;
    b.msg.hidden = !!sel.result;
    if (!sel.result) {
      b.msg.textContent = '남은 학기 칸을 모두 1.00~5.00으로 채우면 결과와 판정이 나와요.';
      return;
    }
    const t = sel.conv;
    setChildren(b.stats, [
      el('div', { class: 'big-stat main' }, [
        el('span', { class: 'label', text: '5학기 최종 9등급 환산값' }),
        el('strong', { class: 'value', id: 'scn-nine', text: fmt2(t.nine) }),
        el('span', { class: 'sub', id: 'scn-range', text: '범위 ' + fmt2(t.low) + '~' + fmt2(t.high) }),
      ]),
      el('div', { class: 'big-stat' }, [
        el('span', { class: 'label', text: '5학기 최종 평균' }),
        el('strong', { class: 'value', id: 'scn-final', text: fmt2(sel.result.final) }),
      ]),
      el('div', { class: 'big-stat' }, [
        el('span', { class: 'label', text: '누적 상위' }),
        el('strong', { class: 'value', text: fmt2(t.cum) + '%' }),
      ]),
    ]);
  }

  function renderFields(ui, custom) {
    const b = ui.b;
    const sig = custom.fields.map((f) => f.key).join(',');
    if (sig !== b.fieldSig) {
      b.fieldSig = sig;
      b.fields = custom.fields.map((f) => {
        const id = 'scn-custom-' + f.key;
        const input = el('input', {
          class: 'input', id: id, type: 'text', inputmode: 'decimal', autocomplete: 'off',
          maxlength: String(G.LIMITS.numberLength), 'aria-describedby': id + '-msg', value: f.text,
        });
        input.addEventListener('input', () => onCustomInput(ui, f.key, input.value));
        const msg = el('span', { class: 'field-msg', id: id + '-msg', hidden: true });
        const wrap = el('div', { class: 'custom-field' }, [el('label', { class: 'filter-label', for: id, text: f.key }), input, msg]);
        return { key: f.key, input: input, msg: msg, wrap: wrap };
      });
      setChildren(b.fieldsEl, b.fields.map((f) => f.wrap));
    }
    custom.fields.forEach((f, i) => {
      const node = b.fields[i];
      if (document.activeElement !== node.input && node.input.value !== f.text) node.input.value = f.text;
      node.input.setAttribute('aria-invalid', f.error ? 'true' : 'false');
      node.msg.textContent = f.error || '';
      node.msg.hidden = !f.error;
    });
  }

  /** 최대 도전: 남은 학기마다 얼마나 올렸는지 (표의 상승폭 그대로 / 절반) */
  function renderRise(ui, sum, futureKeys, result) {
    const n = sum.completedCount;
    ui.b.dmax.update(sum.done[n - 1]);
    if (!result) return setChildren(ui.b.riseList, []);
    setChildren(ui.b.riseList, futureKeys.map((k, j) => {
      const prev = result.semesters[n + j - 1];
      const cur = result.semesters[n + j];
      const step = S.dmax(prev);
      const want = j === 0 ? step : step / 2;
      let how = j === 0 ? '표의 ' + fmt2(step) + ' 그대로' : '표의 ' + fmt2(step) + ' 절반';
      if (prev - want < S.BEST_GRADE - SAME) how += ', 1.00에서 멈춤';
      return el('li', {}, [
        el('b', { text: k }),
        el('span', { class: 'rise-v', text: fmt2(prev) + ' → ' + fmt2(cur) }),
        el('span', { class: 'muted', text: how }),
      ]);
    }));
  }

  function stripItems(sum, futureKeys, result) {
    const items = sum.completedKeys.map((k, i) => ({ key: k, v: sum.done[i], done: true }));
    futureKeys.forEach((k, j) => items.push({ key: k, v: result ? result.semesters[sum.completedCount + j] : null, done: false }));
    return items.map((it) => el('li', { class: it.done ? 'done' : 'future' }, [
      el('span', { class: 'k', text: it.key }),
      el('b', { class: 'v', text: it.v == null ? '—' : fmt2(it.v) }),
      el('span', { class: 't', text: it.done ? '끝남' : '예상' }),
    ]));
  }

  // C. 다음 학기 도전 내신 추천 ---------------------------------------------------
  function renderC(ui, ctx) {
    const c = ui.c;
    const sum = ctx.sum;
    const notice = noticeFor('C', sum, ctx.data);
    showNotice(ui, c, notice);
    if (notice) {
      c.base = null;
      return { state: notice.state, x: null };
    }

    const futureKeys = futureKeysOf(sum);
    const nextKey = futureKeys[0];
    const lastKey = sum.completedKeys[sum.completedCount - 1];
    const credits = S.creditsFor(sum.doneCredits, sum.completedCount);
    const base = S.nextTarget(sum.done, { credits: credits });
    c.base = { last: base.last, count: sum.completedCount };

    const suggested = fmt2(base.suggested);
    const saved = ui.state.target;
    const own = !!saved && saved.count === sum.completedCount && Math.abs(saved.base - base.last) < SAME;
    const text = own ? saved.text : suggested;
    const parsed = parseGrade(text, '목표 평균을 넣어 주세요.');

    gapNote(c, sum);
    setChildren(c.eq, [
      eqBox('마지막 학기 ' + lastKey, fmt2(base.last), ''),
      el('span', { class: 'eq-op', 'aria-hidden': 'true', text: '−' }),
      eqBox('최대 노력 상승폭', fmt2(base.up), 'is-assume', '가정값'),
      el('span', { class: 'eq-op', 'aria-hidden': 'true', text: '=' }),
      eqBox(nextKey + ' 추천 목표', suggested, 'is-result'),
    ]);
    c.eqNote.textContent = base.last - base.up < S.BEST_GRADE - SAME
      ? '빼면 1.00보다 좋아지지만 1.00이 가장 좋은 평균이라, 1.00을 지키는 것을 추천해요. 목표는 아래에서 고칠 수 있어요.'
      : '마지막 학기 평균에서 ‘최대 노력’ 상승폭을 빼서 추천했어요. 목표는 아래에서 고칠 수 있어요.';

    c.label.textContent = nextKey + ' 목표 평균 (5등급)';
    if (document.activeElement !== c.input && c.input.value !== text) c.input.value = text;
    c.input.setAttribute('aria-invalid', parsed.error ? 'true' : 'false');
    c.err.textContent = parsed.error || '';
    c.err.hidden = !parsed.error;
    c.reset.textContent = '추천값으로 되돌리기 (' + suggested + ')';
    c.reset.hidden = !own || text.trim() === suggested;
    c.dmax.update(base.last);

    if (parsed.error) {
      setChildren(c.compare, [el('p', { class: 'result-msg', text: '목표 칸에 1.00~5.00 사이 숫자를 넣으면 지금과 비교해 드려요.' })]);
      return { state: 'incomplete', x: null };
    }
    const r = S.nextTarget(sum.done, { credits: credits, target: parsed.value });
    const conv = ctx.data.conversion;
    const now = C.toNine(sum.current, sum.completedCount, conv);
    const next = C.toNine(r.next, r.semesters, conv);
    const nextX = J.judgeX(next.nine);
    renderNowNext(ui, ctx, {
      sum: sum, r: r, now: now, next: next, nextKey: nextKey,
      countNow: ctx.countAt(J.judgeX(now.nine)), countNext: ctx.countAt(nextX),
    });
    return {
      state: 'ready',
      x: nextX,
      nine: next.nine,
      avg5: r.next,
      n: r.semesters,
      tag: 'C',
      text: nextKey + ' 목표 ' + fmt2(parsed.value) + ' 달성 시 · ' + r.semesters + '학기 누적 9등급',
      attrs: { target: parsed.value, next: C.round(r.next, 4) },
    };
  }

  function eqBox(label, value, cls, tag) {
    return el('div', { class: 'eq-box' + (cls ? ' ' + cls : '') }, [
      el('span', { class: 'label' }, [label, tag ? el('span', { class: 'eq-tag', text: tag }) : null]),
      el('strong', { class: 'value', text: value }),
    ]);
  }

  function gradeDelta(a, b) {
    const d = C.round(b, 2) - C.round(a, 2);
    if (Math.abs(d) < 0.005) return { cls: 'same', text: '그대로' };
    return d < 0 ? { cls: 'better', text: fmt2(-d) + ' 좋아짐' } : { cls: 'worse', text: fmt2(d) + ' 나빠짐' };
  }

  function countDelta(a, b) {
    const d = b - a;
    return { cls: 'same', text: d === 0 ? '그대로' : (d > 0 ? '+' : '−') + Math.abs(d) };
  }

  function nnRow(label, now, next, delta) {
    return el('tr', {}, [
      el('th', { scope: 'row' }, label),
      el('td', { class: 'num', text: now }),
      el('td', { class: 'num to' }, [next, delta ? el('span', { class: 'delta ' + delta.cls, text: delta.text }) : null]),
    ]);
  }

  function renderNowNext(ui, ctx, v) {
    const unit = ctx.deptMode ? '개' : '곳';
    const noun = ctx.deptMode ? '학과' : '대학';
    const rows = [
      nnRow(['누적 평균', el('small', { text: '5등급' })], fmt2(v.r.current), fmt2(v.r.next), gradeDelta(v.r.current, v.r.next)),
      nnRow(['9등급 환산값'], fmt2(v.now.nine), fmt2(v.next.nine), gradeDelta(v.now.nine, v.next.nine)),
      nnRow(['환산 범위'], fmt2(v.now.low) + '~' + fmt2(v.now.high), fmt2(v.next.low) + '~' + fmt2(v.next.high), null),
    ].concat(J.LEVELS.map((l) => {
      const a = v.countNow.levels[l.id];
      const b = v.countNext.levels[l.id];
      return nnRow([chip(l), ' ' + noun], a + unit, b + unit, countDelta(a, b));
    }));
    setChildren(ui.c.compare, [
      el('table', { class: 'nn-table', id: 'next-compare' }, [
        el('caption', {}, [el('span', { class: 'cmp-title', text: '지금 → 목표 달성 시' })]),
        el('thead', {}, [el('tr', {}, [
          el('th', { scope: 'col' }, [el('span', { class: 'sr-only', text: '항목' })]),
          el('th', { scope: 'col', class: 'num' }, ['지금', el('small', { text: '끝난 ' + v.sum.completedCount + '학기' })]),
          el('th', { scope: 'col', class: 'num to' }, ['목표 달성 시', el('small', { text: v.nextKey + '까지 ' + v.r.semesters + '학기' })]),
        ])]),
        el('tbody', {}, rows),
      ]),
      el('p', {
        class: 'small muted',
        text: noun + ' 수는 아래 ' + (ctx.deptMode ? '고른 학과와 ' : '') + '필터 조건 그대로 센 수예요. 같은 평균도 쌓인 학기 수와 지역에 따라 달라집니다.',
      }),
    ]);
  }

  GC.scenarioUI = { TABS: TABS, mount: mount, normalize: normalize, snapStep: snapStep };
})(window);
