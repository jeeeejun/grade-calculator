/*
 * ui-result.js — 결과 화면 (화면 코드)
 *
 * CLAUDE.md "화면 구성 3-A. 지금 내신으로 보기", "4. 결과", "계산 규칙 3-3·3-5"
 * - 5등급 평균, 누적 상위 %, 9등급 환산값과 범위 (계산은 convert.js)
 * - 학생부교과 대학 판정: 안정·적정·소신·도전 카드 (계산은 judge.js)
 * - 필터: 지역, 대학 그룹, 계열
 * - 학과를 고르지 않았으면 대학 대표값으로 대학 단위 판정, 카드를 누르면 학과별 판정이 펼쳐진다
 * - 맨 아래: 면책 문구와 데이터 출처·한계 요약(docs/research.md)
 * 먼저 dom.js, data.js, convert.js, judge.js를 불러와야 한다.
 */
(function (root) {
  'use strict';

  const GC = root.GC;
  const el = GC.dom.el;
  const setChildren = GC.dom.setChildren;
  const C = GC.convert;
  const J = GC.judge;
  const fmt2 = C.fmt2;

  const TRACK = 'gyogwa'; // 이번 화면은 학생부교과만 (학생부종합 탭은 따로 붙인다)
  const CARD_LIMIT = 8; // 판정 묶음마다 처음에 보여 줄 카드 수 (나머지는 '더 보기')
  const REASON = { 'no-track': '교과전형 없음', undisclosed: '등급 미공개' };
  const RESEARCH_URL = 'docs/research.html'; // GitHub Pages가 docs/research.md를 이 주소로 보여 준다

  function count(n) {
    return n.toLocaleString('ko-KR');
  }

  function chip(level) {
    return el('span', { class: 'chip lv-' + (level || 'out'), text: level ? J.levelLabel(level) : '범위 밖' });
  }

  function gapText(d) {
    const g = J.gap(d);
    if (!g) return '';
    return (g.kind === 'margin' ? '여유 ' : '부족 ') + g.value.toFixed(2);
  }

  // ---------------------------------------------------------------------------
  // 만들기
  // ---------------------------------------------------------------------------
  /**
   * @param {object} opts
   *   section          결과 영역 요소
   *   filters          처음 필터 값(저장값, 비었거나 망가져도 됨)
   *   onFiltersChange  (filters) => void — 사용자가 필터를 바꿀 때마다
   */
  function mount(opts) {
    const ui = {
      section: opts.section,
      savedFilters: opts.filters || null,
      onFiltersChange: opts.onFiltersChange || function () {},
      data: null,
      error: null,
      input: null,
      options: null,
      filters: { region: '', group: '', field: '' },
      open: {}, // 펼친 대학 카드 (id → true)
      more: {}, // '더 보기'를 누른 판정 묶음 (level → true)
    };
    build(ui);
    render(ui);
    return {
      setInput: (summary) => {
        ui.input = summary;
        render(ui);
      },
      setData: (data) => {
        ui.data = data;
        ui.error = null;
        ui.options = J.filterOptions(data);
        ui.filters = J.normalizeFilters(ui.savedFilters, ui.options);
        buildFilters(ui);
        buildFoot(ui);
        render(ui);
      },
      setError: (message) => {
        ui.error = message;
        render(ui);
      },
      getFilters: () => Object.assign({}, ui.filters),
    };
  }

  function build(ui) {
    const rules = J.describeRules(TRACK);
    ui.head = el('div', { class: 'result-head' });
    ui.filtersEl = el('div', { class: 'filters' });
    ui.countEl = el('p', { class: 'result-count', 'aria-live': 'polite' });
    ui.listEl = el('div', { class: 'result-list' });
    ui.judgeArea = el('div', { class: 'judge-area', hidden: true }, [
      el('h3', { id: 'judge-title', text: '학생부교과 대학 판정' }),
      el('p', {
        class: 'small muted',
        text: '2026학년도 수시 최종등록자 70%컷(9등급제)과 내 환산값을 비교해요. 9등급은 숫자가 작을수록 좋아요. ' +
          '여유 = 컷 − 내 환산값, 부족 = 내 환산값 − 컷.',
      }),
      el('ul', { class: 'legend', 'aria-label': '판정 기준' }, rules.levels.map((r) => el('li', {}, [chip(r.level), ' ' + r.text]))
        .concat([el('li', {}, [chip(null), ' ' + rules.hiddenText])])),
      el('p', {
        class: 'small muted',
        text: '대학 카드는 그 대학 학과들의 70%컷 중앙값으로 판정해요. 카드를 누르면 학과마다 다시 판정한 목록이 나와요.',
      }),
      ui.filtersEl,
      ui.countEl,
      ui.listEl,
    ]);
    ui.foot = el('div', { class: 'result-foot' });
    setChildren(ui.section, [el('h2', { id: 'result-title', text: '결과' }), ui.head, ui.judgeArea, ui.foot]);
  }

  // ---------------------------------------------------------------------------
  // 필터
  // ---------------------------------------------------------------------------
  function buildFilters(ui) {
    const o = ui.options;
    ui.regionBtns = {};
    const seg = el('div', { class: 'seg', role: 'group', 'aria-labelledby': 'f-region-label' });
    [''].concat(o.regions).forEach((r) => {
      const b = el('button', { type: 'button', class: 'seg-btn', 'aria-pressed': 'false', 'data-region': r, text: r || '전체' });
      b.addEventListener('click', () => setFilter(ui, { region: r }));
      seg.appendChild(b);
      ui.regionBtns[r] = b;
    });
    ui.groupSel = el('select', { class: 'input', id: 'f-group' });
    ui.groupSel.addEventListener('change', () => setFilter(ui, { group: ui.groupSel.value }));
    ui.fieldSel = el('select', { class: 'input', id: 'f-field' },
      [el('option', { value: '', text: '전체' })].concat(o.fields.map((f) => el('option', { value: f, text: f }))));
    ui.fieldSel.addEventListener('change', () => setFilter(ui, { field: ui.fieldSel.value }));
    ui.resetBtn = el('button', { type: 'button', class: 'btn-text', id: 'f-reset', text: '필터 초기화' });
    ui.resetBtn.addEventListener('click', () => {
      setFilter(ui, { region: '', group: '', field: '' });
      ui.regionBtns[''].focus();
    });

    setChildren(ui.filtersEl, [
      el('span', { class: 'filter-label', id: 'f-region-label', text: '지역' }),
      seg,
      el('div', { class: 'filter-selects' }, [
        el('label', { class: 'filter-field' }, [el('span', { class: 'filter-label', text: '대학 그룹' }), ui.groupSel]),
        el('label', { class: 'filter-field' }, [el('span', { class: 'filter-label', text: '계열' }), ui.fieldSel]),
      ]),
      ui.resetBtn,
    ]);
    syncFilters(ui);
  }

  /** 필터 칸을 지금 값에 맞춘다 (대학 그룹은 고른 지역에 있는 것만) */
  function syncFilters(ui) {
    const f = ui.filters;
    Object.keys(ui.regionBtns).forEach((r) => ui.regionBtns[r].setAttribute('aria-pressed', r === f.region ? 'true' : 'false'));
    const groups = ui.options.groups.filter((g) => !f.region || g.regions.indexOf(f.region) >= 0);
    setChildren(ui.groupSel, [el('option', { value: '', text: '전체' })].concat(groups.map((g) => el('option', { value: g.id, text: g.id }))));
    ui.groupSel.value = f.group;
    ui.fieldSel.value = f.field;
    ui.resetBtn.hidden = !(f.region || f.group || f.field);
  }

  function setFilter(ui, patch) {
    ui.filters = J.normalizeFilters(Object.assign({}, ui.filters, patch), ui.options);
    syncFilters(ui);
    ui.onFiltersChange(Object.assign({}, ui.filters));
    render(ui);
  }

  // ---------------------------------------------------------------------------
  // 그리기
  // ---------------------------------------------------------------------------
  function render(ui) {
    const sum = ui.input;
    ui.section.removeAttribute('data-nine');
    ui.section.removeAttribute('data-x');
    if (ui.error) return showOnly(ui, 'error', [el('p', { class: 'result-msg error', text: '결과를 계산하지 못했어요. ' + ui.error })]);
    if (!sum || !sum.completedCount) {
      return showOnly(ui, 'empty', [el('p', { class: 'muted', text: '내신을 넣으면 이곳에 9등급 환산값과 학생부교과로 갈 수 있는 대학이 나와요.' })]);
    }
    if (!ui.data) return showOnly(ui, 'loading', [el('p', { class: 'muted', text: '데이터를 불러오는 중…' })]);

    const conv = C.toNine(sum.current, sum.completedCount, ui.data.conversion);
    const x = J.judgeX(conv.nine); // 판정은 화면에 보이는 환산값(소수 둘째 자리)으로
    renderHead(ui, sum, conv);
    ui.judgeArea.hidden = false;
    renderJudge(ui, x);
    ui.section.setAttribute('data-state', 'ready');
    ui.section.setAttribute('data-nine', String(conv.nine));
    ui.section.setAttribute('data-x', String(x));
  }

  function showOnly(ui, state, children) {
    setChildren(ui.head, children);
    ui.judgeArea.hidden = true;
    ui.section.setAttribute('data-state', state);
  }

  function renderHead(ui, sum, conv) {
    setChildren(ui.head, [
      el('p', { class: 'small muted', text: '지금 내신으로 보기 · 끝난 ' + sum.completedCount + '학기(' + sum.completedKeys.join(', ') + ') 기준' }),
      el('div', { class: 'result-stats' }, [
        el('div', { class: 'big-stat main' }, [
          el('span', { class: 'label', text: '9등급 환산값' }),
          el('strong', { class: 'value', id: 'nine-value', text: fmt2(conv.nine) }),
          el('span', { class: 'sub', id: 'nine-range', text: '범위 ' + fmt2(conv.low) + '~' + fmt2(conv.high) }),
        ]),
        el('div', { class: 'big-stat' }, [
          el('span', { class: 'label', text: '5등급 평균' }),
          el('strong', { class: 'value', id: 'five-value', text: fmt2(sum.current) }),
        ]),
        el('div', { class: 'big-stat' }, [
          el('span', { class: 'label', text: '누적 상위' }),
          el('strong', { class: 'value', id: 'cum-value', text: fmt2(conv.cum) + '%' }),
        ]),
      ]),
      el('p', {
        class: 'small muted',
        text: '같은 평균도 쌓인 학기 수와 지역에 따라 달라집니다. 환산값은 경기·부산 두 자료로 바꾼 값의 평균이고, 범위는 그 두 값이에요.',
      }),
    ]);
  }

  function renderJudge(ui, x) {
    const f = ui.filters;
    const res = J.judgeUniversities(ui.data, x, { track: TRACK, region: f.region, group: f.group, field: f.field });

    const parts = J.LEVELS.map((l) => l.label + ' ' + res.levels[l.id].length);
    ui.countEl.textContent = '조건에 맞는 대학 ' + res.total + '곳 · ' + parts.join(' · ');

    const children = [];
    if (f.field) {
      children.push(el('p', { class: 'notes-line', text: '‘' + f.field + '’ 계열을 골라서 대학마다 그 계열 학과들의 70%컷 중앙값으로 판정했어요.' }));
    }
    if (!res.total) {
      children.push(el('p', { class: 'result-msg', text: '조건에 맞는 대학이 없어요. 필터를 바꿔 보세요.' }));
    } else if (!res.shown) {
      children.push(el('p', { class: 'result-msg', text: '지금 환산값으로는 판정 범위에 드는 대학이 없어요.' }));
    }
    J.LEVELS.forEach((l) => {
      const items = res.levels[l.id];
      if (items.length) children.push(levelGroup(ui, l, items, x));
    });
    if (res.hidden.length) {
      children.push(el('p', {
        class: 'small muted hidden-note',
        text: '판정 범위 밖(' + J.describeRules(TRACK).hiddenText + ')이라 숨긴 대학 ' + res.hidden.length + '곳',
      }));
    }
    if (res.undisclosed.length) children.push(undisclosedBox(res.undisclosed));
    setChildren(ui.listEl, children);

    ui.section.setAttribute('data-total', String(res.total));
    J.LEVELS.forEach((l) => ui.section.setAttribute('data-' + l.id, String(res.levels[l.id].length)));
    ui.section.setAttribute('data-hidden', String(res.hidden.length));
  }

  function levelGroup(ui, level, items, x) {
    const showAll = ui.more[level.id] || items.length <= CARD_LIMIT;
    const visible = showAll ? items : items.slice(0, CARD_LIMIT);
    const cards = el('div', { class: 'cards' }, visible.map((it) => uniCard(ui, it, x)));
    const group = el('section', { class: 'level-group lv-' + level.id, id: 'lv-' + level.id, 'data-level': level.id, 'aria-label': level.label + ' ' + items.length + '곳' }, [
      el('h4', {}, [chip(level.id), el('span', { text: items.length + '곳' })]),
      cards,
    ]);
    if (!showAll) {
      const more = el('button', { type: 'button', class: 'btn more-btn', text: level.label + ' ' + (items.length - CARD_LIMIT) + '곳 더 보기' });
      more.addEventListener('click', () => {
        ui.more[level.id] = true;
        render(ui);
        const next = ui.listEl.querySelector('#lv-' + level.id + ' .uni-card:nth-child(' + (CARD_LIMIT + 1) + ') > summary');
        if (next) next.focus();
      });
      group.appendChild(more);
    }
    return group;
  }

  function basisText(item) {
    return (item.basis === 'field' ? '계열 학과 ' : '학과 ') + item.n + '개 중앙값';
  }

  function uniCard(ui, item, x) {
    const details = el('details', { class: 'uni-card lv-' + item.level, 'data-id': item.id, open: ui.open[item.id] ? true : null });
    const summary = el('summary', {}, [
      el('span', { class: 'uc-top' }, [el('span', { class: 'uc-name', text: item.name }), chip(item.level)]),
      el('span', { class: 'uc-meta', text: item.region + ' · ' + item.group + (item.trackName ? ' · ' + item.trackName : '') }),
      el('span', { class: 'uc-line' }, [
        el('span', { class: 'nowrap' }, ['70%컷 ', el('b', { class: 'uc-cut', text: fmt2(item.c) })]),
        ' · ',
        el('b', { class: 'uc-gap nowrap ' + J.gap(item.d).kind, text: gapText(item.d) }),
        ' ',
        el('span', { class: 'uc-basis nowrap', text: '(' + basisText(item) + ')' }),
      ]),
      item.note ? el('span', { class: 'uc-note', text: '※ ' + item.note }) : null,
      el('span', { class: 'uc-more', text: '학과별 판정 보기' }),
    ]);
    const body = el('div', { class: 'uc-body' });
    details.appendChild(summary);
    details.appendChild(body);
    if (ui.open[item.id]) fillDepartments(ui, body, item, x);
    details.addEventListener('toggle', () => {
      if (details.open) {
        ui.open[item.id] = true;
        if (!body.firstChild) fillDepartments(ui, body, item, x);
      } else {
        delete ui.open[item.id];
      }
    });
    return details;
  }

  /**
   * 대학 카드를 펼쳤을 때: 학과마다 자기 70%컷으로 판정.
   * 안정~도전 학과는 줄로 보여 주고, 판정 범위 밖(대학 목록에서 숨기는 기준과 같음)·등급 미공개 학과는 한 줄로 모은다.
   */
  function fillDepartments(ui, body, item, x) {
    const field = ui.filters.field;
    const r = J.judgeDepartments(ui.data, item.univ, x, { track: TRACK, field: field });
    const inRange = r.judged.filter((d) => d.level);
    const outRange = r.judged.filter((d) => !d.level);
    const rows = inRange.map((d) => el('li', { class: 'dept-row', 'data-level': d.level }, [
      el('span', { class: 'dept-name', text: d.name }),
      el('span', { class: 'dept-gap', text: gapText(d.d) }),
      el('span', { class: 'dept-cut', text: fmt2(d.c) }),
      chip(d.level),
    ]));
    setChildren(body, [
      el('p', { class: 'small muted', text: '학과마다 각자의 70%컷으로 다시 판정했어요' + (field ? ' (' + field + ' 계열만)' : '') + '. 숫자는 70%컷이에요.' }),
      rows.length ? el('ul', { class: 'dept-list' }, rows) : el('p', { class: 'small muted', text: '판정 범위(안정~도전)에 드는 학과가 없어요.' }),
      outRange.length
        ? el('details', { class: 'dept-out small' }, [
          el('summary', { text: '판정 범위 밖 학과 ' + outRange.length + '개 (' + J.describeRules(TRACK).hiddenText + ')' }),
          el('p', { class: 'muted', text: outRange.map((d) => d.name + ' ' + fmt2(d.c)).join(' · ') }),
        ])
        : null,
      r.undisclosed.length
        ? el('p', { class: 'small muted dept-undisclosed' }, [
          el('b', { text: '등급 미공개 ' + r.undisclosed.length + '개' }),
          ': ' + r.undisclosed.map((d) => d.name).join(', ') + ' — 이 전형의 70%컷이 자료에 없는 학과예요.',
        ])
        : null,
    ]);
  }

  /** 대표값이 없어 판정하지 않은 대학 (교과전형 없음·등급 미공개) */
  function undisclosedBox(items) {
    return el('details', { class: 'excluded' }, [
      el('summary', { text: '판정하지 않은 대학 ' + items.length + '곳 (교과전형 없음·등급 미공개)' }),
      el('ul', {}, items.map((it) => el('li', {}, [
        el('b', { text: it.name }),
        ' ',
        el('span', { class: 'chip lv-out', text: REASON[it.reason] }),
        it.note ? el('span', { class: 'small muted', text: ' ' + it.note }) : null,
      ]))),
    ]);
  }

  // ---------------------------------------------------------------------------
  // 맨 아래: 면책 문구 + 데이터 출처·한계 (docs/research.md 요약)
  // ---------------------------------------------------------------------------
  function buildFoot(ui) {
    const meta = ui.data.universities.meta || {};
    const s = GC.data.summary(ui.data);
    setChildren(ui.foot, [
      el('p', { class: 'disclaimer-strong', text: '이 결과는 예상치이며 실제 합격을 보장하지 않습니다.' }),
      el('h3', { text: '데이터 출처와 한계' }),
      el('ul', { class: 'source-list small muted' }, [
        meta.source ? el('li', { text: '대학 70%컷: ' + meta.source + (meta.collectedAt ? ' (수집일 ' + meta.collectedAt + ')' : '') }) : null,
        el('li', { text: '70%컷은 최종 등록자를 성적순으로 세웠을 때 상위 70%에 해당하는 학생의 등급이에요(10명이면 7등).' }),
        el('li', {
          text: '9등급 환산: 두 제도 사이에 공식 환산표가 없어요. 5등급 평균을 같은 학년 안 누적 상위 %로 바꾼 뒤, ' +
            '같은 누적 %에 있던 9등급제 선배들의 평균으로 바꿨어요(경기진학지도협의회·부산진로진학지원센터 실측 자료).',
        }),
        el('li', { text: '수록 범위: 대학 ' + count(s.univCount) + '곳 · 모집단위 ' + count(s.unitCount) + '개. 과학기술원·교대와 많은 지방 사립대는 빠져 있어요.' }),
        el('li', { text: '대학 컷은 대학마다 반영하는 교과 기준이지만, 이 계산기는 넣은 평균을 그대로 비교해요. 4·5학기 보정과 5등급 3.0 초과 구간은 실측이 없는 추정치예요.' }),
        meta.warning ? el('li', { text: meta.warning }) : null,
        el('li', { text: '2028학년도부터 성취도(A~E) 반영, 교과전형의 서류·정성평가 확대 등이 있어 2026학년도 컷이 그대로 반복된다는 보장은 없어요.' }),
      ]),
      el('p', { class: 'small' }, [el('a', { href: RESEARCH_URL, text: '조사 근거 전체 보기 (docs/research)' })]),
    ]);
  }

  GC.resultUI = { mount: mount };
})(window);
