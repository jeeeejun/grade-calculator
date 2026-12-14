/*
 * ui-result.js — 결과 화면 (화면 코드)
 *
 * CLAUDE.md "화면 구성 3-A. 지금 내신으로 보기", "4. 결과", "계산 규칙 3-3·3-5"
 * - 5등급 평균, 누적 상위 %, 9등급 환산값과 범위 (계산은 convert.js)
 * - 학생부교과 판정: 안정·적정·소신·도전 카드 (계산은 judge.js)
 * - 필터: 지역, 대학 그룹, 계열
 * - 학과를 고르지 않았으면 대학 대표값으로 대학 단위 판정, 카드를 누르면 학과별 판정이 펼쳐진다
 * - 학과를 골랐으면(시작 화면) 고른 학과마다 카드: 대학, 학과, 전형명, 70%컷, 내 환산값과의 차이, note
 * - 맨 아래: 면책 문구와 데이터 출처·한계 요약(docs/research.md)
 * - 계산 방식 탭(A·B·C, ui-scenario.js): 탭마다 판정에 쓰는 환산값만 바뀌고, 학과 선택·필터·판정 카드는 그대로 쓴다.
 *   B·C 비교표의 대학·학과 수는 countAt(x)로 센다 (지금 필터·고른 학과 조건 그대로).
 * 먼저 dom.js, data.js, convert.js, scenario.js, grades.js, judge.js, dept-search.js, ui-scenario.js를 불러와야 한다.
 */
(function (root) {
  'use strict';

  const GC = root.GC;
  const el = GC.dom.el;
  const setChildren = GC.dom.setChildren;
  const C = GC.convert;
  const J = GC.judge;
  const DS = GC.deptSearch;
  const fmt2 = C.fmt2;

  // 전형 탭: 학생부교과 · 학생부종합(참고) · 학생부종합 2(서울대 지역균형·고려대 계열적합)
  const TRACK_IDS = ['gyogwa', 'jonghap', 'jonghap2'];
  const TRACK_SHORT = { gyogwa: '교과', jonghap: '종합', jonghap2: '종합 2' };
  const TRACK_TAB = { gyogwa: '학생부교과', jonghap: '학생부종합', jonghap2: '종합 2' };
  const TRACK_NOTE = {
    gyogwa: '서울대는 교과전형이 없어서 지역균형(종합) 컷을 교과 대용으로 써요. 지역균형은 교과만 보는 전형이 아니라 참고로만 보세요.',
    jonghap: '(참고) 서류·면접 비중이 커서 내신만으로 판단할 수 없어요. ' + 'STRICT_NOTE',
    jonghap2: '(지역균형) 서울대 지역균형, 고려대 계열적합처럼 두 번째 종합 전형이 있는 대학만 나와요. 판정 기준은 학생부종합과 같고, 내신만으로 판단할 수 없어요. ' + 'STRICT_NOTE ' +
      '다른 대학의 지역균형·농어촌(기회균형) 전형은 공개된 70%컷 자료를 찾지 못해 아직 넣지 못했어요.',
  };
  // 학생부종합 계열 ‘일반고 기준’ 안내 (judge.js strictCut)
  const STRICT_TEXT = '어디가 70%컷에는 내신이 낮은 자사고·특목고 합격자가 섞여 있어서, 일반고 기준으로 더 엄격하게 판정해요: ' +
    '종합 컷이 같은 학과 교과 컷(대학은 교과 대표값)보다 나쁘면 교과 컷으로 판정하고 ‘일반고 기준’으로 표시해요. ' +
    '학과별 일반고만의 컷은 공개되지 않아 교과 컷으로 대신한 거라, 실제 일반고 합격선보다 조금 빡빡할 수 있어요.';
  Object.keys(TRACK_NOTE).forEach((k) => {
    TRACK_NOTE[k] = TRACK_NOTE[k].replace('STRICT_NOTE', STRICT_TEXT);
  });
  const CARD_FIRST = 8; // 판정 묶음마다 처음에 보여 줄 카드 수
  const CARD_STEP = 20; // '더 보기'를 누를 때마다 더 보여 줄 카드 수
  function reasonText(ui, key) {
    return key === 'no-track' ? TRACK_SHORT[ui.track] + '전형 없음' : '등급 미공개';
  }
  /** 이 전형에 없는 대학(no-track)을 목록에서 뺄지: 종합 2는 두 대학만 있어서 나머지를 줄줄이 적지 않는다 */
  function hideNoTrack(ui) {
    return ui.track === 'jonghap2';
  }
  function visibleUndisclosed(ui, list) {
    return hideNoTrack(ui) ? list.filter((it) => it.reason !== 'no-track') : list;
  }
  const RESEARCH_URL = 'docs/research.html'; // GitHub Pages가 docs/research.md를 이 주소로 보여 준다

  function count(n) {
    return n.toLocaleString('ko-KR');
  }

  function chip(level) {
    return el('span', { class: 'chip lv-' + (level || 'out'), text: level ? J.levelLabel(level) : '범위 밖' });
  }

  /** 판정 배지 + 추가 배지(올1 표시·일반고 기준) */
  function chips(level, extras) {
    const more = (extras || []).filter(Boolean);
    if (!more.length) return chip(level);
    return el('span', { class: 'uc-chips' }, [chip(level)].concat(more));
  }

  /** 학생부종합 ‘일반고 기준’: 종합 컷 대신 같은 학과(대학) 교과 컷으로 판정한 칸 */
  function strictChip() {
    return el('span', { class: 'chip warn-chip strict-chip', text: '일반고 기준' });
  }

  function refName(item, isUniv) {
    const sub = item.univ && J.trackOf(item.univ, 'gyogwa').substitute;
    if (isUniv) return sub ? '이 대학 교과 대용(지역균형) 대표값' : '이 대학 교과 대표값';
    return sub ? '같은 학과 교과 대용(지역균형) 컷' : '같은 학과 교과 컷';
  }

  function strictLine(item, isUniv) {
    if (!item.capped) return null;
    return el('span', {
      class: 'uc-note warn-line',
      text: '※ 일반고 기준: 어디가 ' + (isUniv ? '대표값' : '컷') + '(' + fmt2(item.cRaw) + ')은 자사고·특목고 합격자가 섞여 후하게 잡혀서, ' +
        refName(item, isUniv) + '(' + fmt2(item.c) + ')을 기준으로 판정했어요.',
    });
  }

  function cutEl(item) {
    return el('span', { class: 'nowrap' }, ['70%컷 ', el('b', { class: 'uc-cut', text: fmt2(item.c) }),
      item.capped ? el('span', { class: 'uc-raw muted', text: ' (원래 ' + fmt2(item.cRaw) + ')' }) : null]);
  }

  function gapText(d) {
    const g = J.gap(d);
    if (!g) return '';
    return (g.kind === 'margin' ? '여유 ' : '부족 ') + g.value.toFixed(2);
  }

  function gapEl(d) {
    return el('b', { class: 'uc-gap nowrap ' + J.gap(d).kind, text: gapText(d) });
  }

  /** 학과·전형 비고: 이례적 입결이면 눈에 띄는 경고, 아니면 작은 안내. withName이면 학과 이름을 앞에 붙인다 */
  function deptNoteEl(item, withName) {
    if (!item.deptNote) return null;
    if (item.odd) return el('span', { class: 'uc-odd' }, [el('b', { text: (withName ? item.name + ' · ' : '') + '이례적 입결' }), ' ' + item.deptNote]);
    return el('span', { class: 'uc-note' }, [withName ? el('b', { text: item.name }) : '※', ' ' + item.deptNote]);
  }

  // ---------------------------------------------------------------------------
  // 만들기
  // ---------------------------------------------------------------------------
  /**
   * @param {object} opts
   *   section          결과 영역 요소
   *   filters          처음 필터 값(저장값, 비었거나 망가져도 됨)
   *   onFiltersChange  (filters) => void — 사용자가 필터를 바꿀 때마다
   *   track            처음 전형(저장값): 'gyogwa' | 'jonghap' | 'jonghap2'
   *   onTrackChange    (track) => void — 전형 탭을 바꿀 때마다
   *   onEditSelection  () => void — '학과 바꾸기'·'학과 고르기'를 누를 때 (시작 화면의 학과 선택으로)
   *   scenario         계산 방식 탭과 B·C 값의 저장값 (없거나 망가져도 됨)
   *   onScenarioChange (state) => void — 탭이나 B·C 값을 바꿀 때마다
   */
  function mount(opts) {
    const ui = {
      section: opts.section,
      track: TRACK_IDS.indexOf(opts.track) >= 0 ? opts.track : 'gyogwa',
      onTrackChange: opts.onTrackChange || function () {},
      savedFilters: opts.filters || null,
      onFiltersChange: opts.onFiltersChange || function () {},
      onEditSelection: opts.onEditSelection || function () {},
      savedScenario: opts.scenario || null,
      onScenarioChange: opts.onScenarioChange || function () {},
      counts: {}, // countAt 결과 (환산값·필터·고른 학과가 같으면 다시 세지 않는다)
      countSize: 0,
      data: null,
      error: null,
      input: null,
      items: [], // 시작 화면에서 고른 학과 ({type:'cat', id} | {type:'name', name})
      academies: null, // 사관학교 참고 정보 (data/academies.json)
      options: null,
      filters: { region: '', group: '', field: '' },
      open: {}, // 펼친 대학 카드 (id → true)
      more: {}, // '더 보기'로 늘린 판정 묶음 (level → 보여 줄 카드 수)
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
        ui.counts = {};
        ui.countSize = 0;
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
      setSelection: (items) => {
        ui.items = Array.isArray(items) ? items.slice() : [];
        ui.more = {};
        render(ui);
      },
      /** 사관학교 참고 정보 (data/academies.json, 못 읽었으면 null) */
      setAcademies: (info) => {
        ui.academies = info || null;
        render(ui);
      },
      getFilters: () => Object.assign({}, ui.filters),
    };
  }

  function build(ui) {
    ui.head = el('div', { class: 'result-head' });
    ui.judgeTitle = el('h3', { id: 'judge-title' });
    ui.selLine = el('div', { class: 'sel-line' });
    ui.modeNote = el('p', { class: 'small muted' });
    ui.filtersEl = el('div', { class: 'filters' });
    ui.countEl = el('p', { class: 'result-count', 'aria-live': 'polite' });
    ui.listEl = el('div', { class: 'result-list' });
    ui.academyEl = el('section', { class: 'academy-area', id: 'academy-section', 'aria-labelledby': 'academy-title', hidden: true });
    ui.basisEl = el('p', { class: 'basis-line', id: 'judge-basis' });
    ui.topNote = el('div', { class: 'top-note', id: 'top-note', hidden: true });
    ui.trackBar = el('div', { class: 'seg track-seg', role: 'group', 'aria-label': '전형' });
    ui.trackBtns = {};
    TRACK_IDS.forEach((id) => {
      const b = el('button', { type: 'button', class: 'seg-btn', 'aria-pressed': 'false', 'data-track': id, text: TRACK_TAB[id] });
      b.addEventListener('click', () => setTrack(ui, id));
      ui.trackBar.appendChild(b);
      ui.trackBtns[id] = b;
    });
    ui.trackNote = el('p', { class: 'small track-note', id: 'track-note', hidden: true });
    ui.legendEl = el('ul', { class: 'legend', 'aria-label': '판정 기준' });
    ui.judgeArea = el('div', { class: 'judge-area', hidden: true }, [
      ui.trackBar,
      ui.trackNote,
      ui.judgeTitle,
      ui.basisEl,
      ui.topNote,
      el('p', {
        class: 'small muted',
        text: '2026학년도 수시 최종등록자 70%컷(9등급제)과 내 환산값을 비교해요. 9등급은 숫자가 작을수록 좋아요. ' +
          '여유 = 컷 − 내 환산값, 부족 = 내 환산값 − 컷.',
      }),
      ui.legendEl,
      ui.selLine,
      ui.modeNote,
      ui.filtersEl,
      ui.countEl,
      ui.listEl,
      ui.academyEl,
    ]);
    ui.foot = el('div', { class: 'result-foot' });

    // 계산 방식 탭: A는 이 파일이 그리고(ui.head), B·C는 ui-scenario.js가 hostB·hostC에 그린다
    ui.tablist = el('div', { class: 'tabs rtabs', role: 'tablist', 'aria-label': '계산 방식' });
    ui.hostB = el('div', { class: 'scn', id: 'scn-b', hidden: true });
    ui.hostC = el('div', { class: 'scn', id: 'scn-c', hidden: true });
    ui.panel = el('div', { class: 'rpanel', role: 'tabpanel', id: 'result-panel' }, [ui.head, ui.hostB, ui.hostC, ui.judgeArea]);
    setChildren(ui.section, [el('h2', { id: 'result-title', text: '결과' }), ui.tablist, ui.panel, ui.foot]);
    ui.scn = GC.scenarioUI.mount({
      tablist: ui.tablist,
      panel: ui.panel,
      hostB: ui.hostB,
      hostC: ui.hostC,
      state: ui.savedScenario,
      onChange: ui.onScenarioChange,
      onUpdate: () => render(ui),
    });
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
    ui.more = {};
    syncFilters(ui);
    ui.onFiltersChange(Object.assign({}, ui.filters));
    render(ui);
  }

  function hasFilter(ui) {
    const f = ui.filters;
    return !!(f.region || f.group || f.field);
  }

  // ---------------------------------------------------------------------------
  // 그리기
  // ---------------------------------------------------------------------------
  // 결과 영역에 붙이는 data-* (검증과 브라우저 점검용). 그릴 때마다 지우고 다시 붙인다
  const DATA_ATTRS = ['nine', 'x', 'tab', 'scenario', 'final', 'target', 'next', 'top'];

  function render(ui) {
    const sum = ui.input;
    DATA_ATTRS.forEach((k) => ui.section.removeAttribute('data-' + k));
    if (ui.error) {
      ui.tablist.hidden = true;
      ui.scn.hide();
      ui.head.hidden = false;
      return showOnly(ui, 'error', [el('p', { class: 'result-msg error', text: '결과를 계산하지 못했어요. ' + ui.error })]);
    }
    const tab = ui.scn.tab();
    ui.tablist.hidden = false;
    ui.head.hidden = tab !== 'A';
    ui.section.setAttribute('data-tab', tab);

    // B·C: 시나리오 화면이 판정에 쓸 환산값을 돌려준다 (A면 null)
    const scn = ui.scn.render({ sum: sum, data: ui.data, deptMode: ui.items.length > 0, countAt: (x) => countAt(ui, x) });
    if (scn) {
      setChildren(ui.head, []);
      if (scn.x == null) {
        ui.judgeArea.hidden = true;
        ui.section.setAttribute('data-state', scn.state);
        return;
      }
      Object.keys(scn.attrs || {}).forEach((k) => ui.section.setAttribute('data-' + k, String(scn.attrs[k])));
      return showJudge(ui, scn.x, scn.nine, scn.tag, scn.text, scn.avg5, scn.n);
    }

    if (!sum || !sum.completedCount) {
      return showOnly(ui, 'empty', [el('p', { class: 'muted', text: '내신을 넣으면 이곳에 9등급 환산값과 학생부교과로 갈 수 있는 대학·학과가 나와요.' })]);
    }
    if (!ui.data) return showOnly(ui, 'loading', [el('p', { class: 'muted', text: '데이터를 불러오는 중…' })]);

    const conv = C.toNine(sum.current, sum.completedCount, ui.data.conversion);
    const x = J.judgeX(conv.nine); // 판정은 화면에 보이는 환산값(소수 둘째 자리)으로
    renderHead(ui, sum, conv);
    showJudge(ui, x, conv.nine, 'A', '지금 내신 · 끝난 ' + sum.completedCount + '학기 누적 9등급', sum.current, sum.completedCount);
  }

  /** 판정 영역을 환산값 x로 그린다. 맨 위 한 줄에 어느 탭의 어떤 값으로 판정했는지 적는다 */
  function showJudge(ui, x, nine, tag, text, avg5, n) {
    // 올1 표시 기준: 판정값을 만든 5등급 평균이 1.00인지, 5학기 올1의 x는 얼마인지
    ui.x = x;
    ui.top = J.topInfo(avg5, n, ui.data.conversion);
    ui.section.setAttribute('data-top', ui.top.top ? '1' : '0');
    setChildren(ui.basisEl, [
      el('span', { class: 'basis-label', text: '판정에 쓴 값' }),
      el('span', { class: 'basis-text' }, [el('span', { class: 'rtab-key', 'aria-hidden': 'true', text: tag }), ' ' + text + ' ', el('b', { text: fmt2(x) })]),
    ]);
    ui.judgeArea.hidden = false;
    renderJudge(ui, x);
    ui.section.setAttribute('data-state', 'ready');
    ui.section.setAttribute('data-nine', String(nine));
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

  function setTrack(ui, id) {
    if (id === ui.track) return;
    ui.track = id;
    ui.more = {};
    ui.open = {};
    ui.counts = {};
    ui.countSize = 0;
    ui.onTrackChange(id);
    render(ui);
  }

  /** 내 평균이 올1이면: 내신은 최고점이고, 소신·도전은 내신이 모자라서가 아니라는 안내 */
  function renderTopNote(ui) {
    const t = ui.top;
    ui.topNote.hidden = !(t && t.top);
    if (ui.topNote.hidden) return;
    const top5 = fmt2(t.top5);
    setChildren(ui.topNote, [
      el('p', { class: 'top-title' }, [topChip('top'), ' 평균 1.00 — 내신은 이미 최고점이에요.']),
      el('p', {
        text: (t.n < 5 ? '남은 학기도 올1을 지키면 5학기 환산값이 ' + top5 + '까지 좋아져요(카드의 ‘올1 유지’). ' : '') +
          '컷이 ' + top5 + '보다 좋은 곳(‘올1 영역’)은 올1이어도 내신 평균만으로는 닿지 않아요. 그런 곳의 소신·도전은 ‘내신이 모자라다’는 뜻이 아니라, ' +
          '합격자 대부분이 올1 수준이라 서류·면접·수능 최저 같은 다른 요소로 갈린다는 뜻이에요.',
      }),
    ]);
  }

  /** 올1 표시 배지: top(내가 올1) · beyond(올1 영역) · keep(올1 유지) */
  function topChip(kind) {
    const text = { top: '올1', beyond: '올1 영역', keep: '올1 유지' }[kind];
    return el('span', { class: 'chip top-chip top-' + kind, text: text });
  }

  function topKindOf(ui, c) {
    return J.topKind(c, ui.x, ui.top);
  }

  /** 카드의 올1 설명 한 줄 */
  function topLine(ui, kind) {
    if (!kind) return null;
    const top5 = fmt2(ui.top.top5);
    const text = kind === 'beyond'
      ? '※ 올1 영역: 5학기 올1(9등급 ' + top5 + ')보다 좋은 컷이라 내신 평균만으로는 닿지 않아요. 서류·면접·수능 최저 같은 다른 요소로 갈려요.'
      : '※ 남은 학기도 올1이면 5학기 환산 ' + top5 + '로 이 컷에 닿아요.';
    return el('span', { class: 'uc-note top-line', text: text });
  }

  /** 차이: 내가 올1이고 올1 표시가 붙은 카드는 ‘부족’ 대신 ‘컷과 차이’ (내신으로는 더 줄일 수 없는 차이라서) */
  function gapFor(ui, d, kind) {
    if (kind && ui.top && ui.top.top) {
      const g = J.gap(d);
      return el('b', { class: 'uc-gap nowrap top-gap', text: '컷과 차이 ' + g.value.toFixed(2) });
    }
    return gapEl(d);
  }

  /** 범위 밖 목록·학과 줄에 붙이는 짧은 표시 */
  function topSuffix(kind) {
    return kind === 'beyond' ? ' · 올1 영역' : kind === 'keep' ? ' · 올1 유지' : '';
  }

  /** 전형 탭 표시·판정 기준표·안내 문구 */
  function renderTrack(ui) {
    TRACK_IDS.forEach((id) => ui.trackBtns[id].setAttribute('aria-pressed', id === ui.track ? 'true' : 'false'));
    ui.section.setAttribute('data-track', ui.track);
    const note = TRACK_NOTE[ui.track];
    ui.trackNote.textContent = note;
    ui.trackNote.hidden = !note;
    const rules = J.describeRules(ui.track);
    setChildren(ui.legendEl, rules.levels.map((r) => el('li', {}, [chip(r.level), ' ' + r.text]))
      .concat([el('li', {}, [chip(null), ' ' + rules.hiddenText])]));
  }

  function renderJudge(ui, x) {
    const deptMode = ui.items.length > 0;
    ui.section.setAttribute('data-mode', deptMode ? 'dept' : 'univ');
    renderTrack(ui);
    renderTopNote(ui);
    ui.judgeTitle.textContent = J.TRACKS[ui.track].label + (deptMode ? ' 학과 판정' : ' 대학 판정');
    renderSelLine(ui, deptMode);
    if (deptMode) renderUnits(ui, x);
    else renderUnivs(ui, x);
    // 사관학교 참고 카드: 안정~도전 판정과 따로, 같은 환산값으로
    if (GC.academyUI) GC.academyUI.render(ui.academyEl, ui.academies, x);
  }

  /** 고른 학과 한 줄 + [학과 바꾸기] (학과를 고르지 않았으면 [학과 고르기] 안내) */
  function renderSelLine(ui, deptMode) {
    const edit = el('button', { type: 'button', class: 'btn-text', id: 'sel-edit', text: deptMode ? '학과 바꾸기' : '학과 고르기' });
    edit.addEventListener('click', () => ui.onEditSelection());
    if (!deptMode) {
      ui.modeNote.textContent = '대학 카드는 그 대학 학과들의 70%컷 중앙값으로 판정해요. 카드를 누르면 학과마다 다시 판정한 목록이 나와요.';
      setChildren(ui.selLine, [el('p', { class: 'small muted' }, ['학과를 고르면 그 학과만 모아서 판정해요. ', edit])]);
      return;
    }
    ui.modeNote.textContent = '고른 학과마다 그 학과의 70%컷으로 판정해요. 같은 학과라도 대학마다 컷이 달라요.';
    const labels = ui.items.map((it) => {
      const info = DS.itemInfo(ui.data, it);
      return info.label + (info.type === 'cat' ? '(분류)' : '');
    });
    // 학과 이름 하나하나는 되도록 한 줄에 (자리가 모자라면 이름 단위로 다음 줄)
    const names = [];
    labels.forEach((label, i) => {
      if (i) names.push(', ');
      names.push(el('span', { class: 'sel-item', text: label }));
    });
    setChildren(ui.selLine, [
      el('div', { class: 'sel-text' }, [el('p', {}, [el('b', { text: '고른 학과: ' })].concat(names)), edit]),
    ]);
  }

  // 대학 단위 판정 (학과를 고르지 않았을 때) -------------------------------------
  function renderUnivs(ui, x) {
    const f = ui.filters;
    const res = judgeAt(ui, x);

    const parts = J.LEVELS.map((l) => l.label + ' ' + res.levels[l.id].length);
    ui.countEl.textContent = '조건에 맞는 대학 ' + res.total + '곳 · ' + parts.join(' · ');

    const children = [];
    if (f.field) {
      children.push(el('p', { class: 'notes-line', text: '‘' + f.field + '’ 계열을 골라서 대학마다 그 계열 학과들의 70%컷 중앙값으로 판정했어요.' }));
    }
    if (!res.total) {
      children.push(el('p', { class: 'result-msg', text: '조건에 맞는 대학이 없어요. 필터를 바꿔 보세요.' }));
    } else if (!res.shown) {
      children.push(el('p', { class: 'result-msg', text: '이 환산값으로는 판정 범위에 드는 대학이 없어요.' }));
    }
    J.LEVELS.forEach((l) => {
      const items = res.levels[l.id];
      if (items.length) children.push(levelGroup(ui, l, items, '곳', (it) => uniCard(ui, it, x)));
    });
    if (res.hidden.length) {
      children.push(outBox('판정 범위 밖(' + J.describeRules(ui.track).hiddenText + ') 대학 ' + res.hidden.length + '곳', res.hidden,
        (it) => [el('b', { text: it.name }), ' ' + fmt2(it.c) + ' · ' + gapText(it.d) + topSuffix(topKindOf(ui, it.c))]));
    }
    if (res.undisclosed.length) children.push(undisclosedUnivs(ui, res.undisclosed));
    setChildren(ui.listEl, children);
    setCounts(ui, res);
  }

  // 학과 단위 판정 (시작 화면에서 학과를 골랐을 때) --------------------------------
  function renderUnits(ui, x) {
    const res = judgeAt(ui, x);

    const parts = J.LEVELS.map((l) => l.label + ' ' + res.levels[l.id].length);
    ui.countEl.textContent = '조건에 맞는 학과 ' + count(res.total) + '개(대학 ' + res.univCount + '곳) · ' + parts.join(' · ');

    const children = [];
    if (!res.total) {
      children.push(el('p', {
        class: 'result-msg',
        text: hasFilter(ui) ? '고른 학과 중 필터 조건에 맞는 학과가 없어요. 필터를 바꿔 보세요.' : '고른 학과가 자료에 없어요. 학과를 다시 골라 주세요.',
      }));
    } else if (!res.shown) {
      children.push(el('p', { class: 'result-msg', text: '이 환산값으로는 고른 학과 중 판정 범위에 드는 학과가 없어요.' }));
    }
    J.LEVELS.forEach((l) => {
      const items = res.levels[l.id];
      if (items.length) children.push(levelGroup(ui, l, items, '개', (it) => unitCard(ui, it)));
    });
    if (res.hidden.length) {
      children.push(outBox('판정 범위 밖(' + J.describeRules(ui.track).hiddenText + ') 학과 ' + count(res.hidden.length) + '개', res.hidden,
        (it) => [el('b', { text: it.univName }), ' ' + it.name + ' ' + fmt2(it.c) + ' · ' + gapText(it.d) + topSuffix(topKindOf(ui, it.c)) + (it.odd ? ' · 이례적 입결' : '')]));
    }
    if (res.undisclosed.length) children.push(undisclosedUnits(ui, res.undisclosed));
    setChildren(ui.listEl, children);
    setCounts(ui, res);
  }

  /** 환산값 x로 판정 (학과를 골랐으면 고른 학과, 아니면 대학 대표값). 지금 필터 그대로 */
  function judgeAt(ui, x) {
    const f = ui.filters;
    const opts = { track: ui.track, region: f.region, group: f.group, field: f.field };
    const res = ui.items.length ? J.judgeUnits(ui.data, DS.unitsFor(ui.data, ui.items), x, opts) : J.judgeUniversities(ui.data, x, opts);
    if (hideNoTrack(ui)) {
      // 이 전형이 없는 대학은 세지도 적지도 않는다
      const keep = visibleUndisclosed(ui, res.undisclosed);
      res.total -= res.undisclosed.length - keep.length;
      res.undisclosed = keep;
      if (res.univCount != null) {
        const seen = {};
        J.LEVELS.forEach((l) => res.levels[l.id].forEach((it) => { seen[it.univIndex] = true; }));
        res.hidden.concat(keep).forEach((it) => { seen[it.univIndex] = true; });
        res.univCount = Object.keys(seen).length;
      }
    }
    return res;
  }

  /** B·C 비교표용: 환산값 x일 때 판정 묶음별 대학(학과) 수. 아래 판정 카드와 같은 조건으로 센다 */
  function countAt(ui, x) {
    const key = JSON.stringify([ui.track, x, ui.filters, ui.items]);
    if (Object.prototype.hasOwnProperty.call(ui.counts, key)) return ui.counts[key];
    const res = judgeAt(ui, x);
    const levels = {};
    J.LEVELS.forEach((l) => {
      levels[l.id] = res.levels[l.id].length;
    });
    if (++ui.countSize > 200) {
      ui.counts = {};
      ui.countSize = 1;
    }
    return (ui.counts[key] = { total: res.total, shown: res.shown, levels: levels });
  }

  function setCounts(ui, res) {
    ui.section.setAttribute('data-total', String(res.total));
    J.LEVELS.forEach((l) => ui.section.setAttribute('data-' + l.id, String(res.levels[l.id].length)));
    ui.section.setAttribute('data-hidden', String(res.hidden.length));
    ui.section.setAttribute('data-undisclosed', String(res.undisclosed.length));
  }

  /** 판정 묶음: 처음 CARD_FIRST개, '더 보기'마다 CARD_STEP개씩 */
  function levelGroup(ui, level, items, unit, makeCard) {
    const limit = Math.max(CARD_FIRST, ui.more[level.id] || 0);
    const visible = items.slice(0, limit);
    const group = el('section', {
      class: 'level-group lv-' + level.id, id: 'lv-' + level.id, 'data-level': level.id,
      'aria-label': level.label + ' ' + items.length + unit,
    }, [
      el('h4', {}, [chip(level.id), el('span', { text: count(items.length) + unit })]),
      el('div', { class: 'cards' }, visible.map(makeCard)),
    ]);
    const rest = items.length - visible.length;
    if (rest > 0) {
      const add = Math.min(CARD_STEP, rest);
      const more = el('button', {
        type: 'button', class: 'btn more-btn',
        text: level.label + ' ' + add + unit + ' 더 보기' + (rest > add ? ' (남은 ' + count(rest) + unit + ')' : ''),
      });
      more.addEventListener('click', () => {
        ui.more[level.id] = limit + CARD_STEP;
        render(ui);
        // 새로 나온 첫 카드로 (대학 카드는 펼치기 버튼, 학과 카드는 카드 자체)
        const card = ui.listEl.querySelectorAll('#lv-' + level.id + ' .cards > *')[limit];
        const target = card ? card.querySelector('summary') || card : null;
        if (target) target.focus();
      });
      group.appendChild(more);
    }
    return group;
  }

  function basisText(item) {
    return (item.basis === 'field' ? '계열 학과 ' : '학과 ') + item.n + '개 중앙값';
  }

  function uniCard(ui, item, x) {
    const kind = topKindOf(ui, item.c);
    const details = el('details', {
      class: 'uni-card lv-' + item.level, 'data-id': item.id, 'data-topkind': kind || null, 'data-capped': item.capped ? '1' : null,
      open: ui.open[item.id] ? true : null,
    });
    const summary = el('summary', {}, [
      el('span', { class: 'uc-top' }, [el('span', { class: 'uc-name', text: item.name }), chips(item.level, [kind ? topChip(kind) : null, item.capped ? strictChip() : null])]),
      el('span', { class: 'uc-meta', text: item.region + ' · ' + item.group + (item.trackName ? ' · ' + item.trackName : '') }),
      el('span', { class: 'uc-line' }, [
        cutEl(item),
        ' · ',
        gapFor(ui, item.d, kind),
        ' ',
        el('span', { class: 'uc-basis nowrap', text: '(' + basisText(item) + ')' }),
      ]),
      topLine(ui, kind),
      strictLine(item, true),
      item.substitute ? el('span', { class: 'uc-note uc-sub', text: '※ 교과전형이 없어 지역균형(종합) 컷으로 판정해요' }) : null,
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

  /** 학과 카드: 대학, 학과, 전형명, 70%컷, 내 환산값과의 차이, 학과·전형 비고(이례적 입결 경고), 대학 note */
  function unitCard(ui, item) {
    const kind = topKindOf(ui, item.c);
    return el('article', {
      class: 'unit-card lv-' + item.level, 'data-id': item.id, 'data-topkind': kind || null, 'data-capped': item.capped ? '1' : null, tabindex: '-1',
    }, [
      el('div', { class: 'uc-top' }, [
        el('span', { class: 'uc-name' }, [el('span', { class: 'uc-univ', text: item.univName }), ' ', el('span', { class: 'uc-dept', text: item.name })]),
        chips(item.level, [kind ? topChip(kind) : null, item.capped ? strictChip() : null]),
      ]),
      el('span', { class: 'uc-meta', text: item.region + ' · ' + item.group + (item.trackName ? ' · ' + TRACK_SHORT[ui.track] + ' ' + item.trackName : '') }),
      el('span', { class: 'uc-line' }, [
        cutEl(item),
        ' · ',
        gapFor(ui, item.d, kind),
      ]),
      topLine(ui, kind),
      strictLine(item, false),
      deptNoteEl(item),
      item.substitute ? el('span', { class: 'uc-note uc-sub', text: '※ 교과전형이 없어 지역균형(종합) 컷으로 판정해요' }) : null,
      item.note ? el('span', { class: 'uc-note', text: '※ ' + item.note }) : null,
    ]);
  }

  /**
   * 대학 카드를 펼쳤을 때: 학과마다 자기 70%컷으로 판정.
   * 안정~도전 학과는 줄로 보여 주고, 판정 범위 밖(대학 목록에서 숨기는 기준과 같음)·등급 미공개 학과는 한 줄로 모은다.
   */
  function fillDepartments(ui, body, item, x) {
    const field = ui.filters.field;
    const r = J.judgeDepartments(ui.data, item.univ, x, { track: ui.track, field: field });
    const inRange = r.judged.filter((d) => d.level);
    const outRange = r.judged.filter((d) => !d.level);
    const rows = inRange.map((d) => {
      const kind = topKindOf(ui, d.c);
      return el('li', { class: 'dept-row', 'data-level': d.level, 'data-topkind': kind || null, 'data-capped': d.capped ? '1' : null }, [
        el('span', { class: 'dept-name' }, [
          d.name, d.odd ? el('span', { class: 'tag-odd', text: '이례적 입결' }) : null,
          kind ? ' ' : null, kind ? topChip(kind) : null, d.capped ? ' ' : null, d.capped ? strictChip() : null,
        ]),
        el('span', { class: 'dept-gap', text: gapText(d.d) }),
        el('span', { class: 'dept-cut', text: fmt2(d.c), title: d.capped ? '원래 70%컷 ' + fmt2(d.cRaw) + ' → 교과 컷 ' + fmt2(d.c) : null }),
        chip(d.level),
      ]);
    });
    setChildren(body, [
      el('p', { class: 'small muted', text: '학과마다 각자의 70%컷으로 다시 판정했어요' + (field ? ' (' + field + ' 계열만)' : '') + '. 숫자는 70%컷이에요.' +
        (rows.length && inRange.some((d) => d.capped) ? ' ‘일반고 기준’ 학과는 원래 종합 컷 대신 같은 학과 교과 컷으로 판정한 값이에요.' : '') }),
      rows.length ? el('ul', { class: 'dept-list' }, rows) : el('p', { class: 'small muted', text: '판정 범위(안정~도전)에 드는 학과가 없어요.' }),
      inRange.some((d) => d.deptNote) ? el('div', { class: 'dept-notes' }, inRange.map((d) => deptNoteEl(d, true))) : null,
      outRange.length
        ? el('details', { class: 'dept-out small' }, [
          el('summary', { text: '판정 범위 밖 학과 ' + outRange.length + '개 (' + J.describeRules(ui.track).hiddenText + ')' }),
          el('p', { class: 'muted', text: outRange.map((d) => d.name + ' ' + fmt2(d.c) + (d.capped ? '(원래 ' + fmt2(d.cRaw) + ')' : '') + topSuffix(topKindOf(ui, d.c)) + (d.odd ? '(이례적 입결)' : '')).join(' · ') }),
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

  /** 판정 범위 밖이라 카드에서 뺀 것들: 접어 두고, 열면 목록을 그린다 */
  function outBox(title, items, line) {
    const list = el('ul', { class: 'out-list' });
    const box = el('details', { class: 'out-box small' }, [el('summary', { text: title }), list]);
    box.addEventListener('toggle', () => {
      if (box.open && !list.firstChild) setChildren(list, items.map((it) => el('li', {}, line(it))));
    });
    return box;
  }

  /** 대표값이 없어 판정하지 않은 대학 (교과전형 없음·등급 미공개) */
  function undisclosedUnivs(ui, items) {
    return el('details', { class: 'excluded' }, [
      el('summary', { text: '판정하지 않은 대학 ' + items.length + '곳 (' + TRACK_SHORT[ui.track] + '전형 없음·등급 미공개)' }),
      el('ul', {}, items.map((it) => el('li', {}, [
        el('b', { text: it.name }),
        ' ',
        el('span', { class: 'chip lv-out', text: reasonText(ui, it.reason) }),
        it.note ? el('span', { class: 'small muted', text: ' ' + it.note }) : null,
      ]))),
    ]);
  }

  /** 컷이 없어 판정하지 않은 학과: 대학별로 모은다 */
  function undisclosedUnits(ui, items) {
    const groups = [];
    const byUniv = {};
    items.forEach((it) => {
      if (!byUniv[it.univIndex]) {
        byUniv[it.univIndex] = { name: it.univName, reason: it.reason, note: it.note, names: [] };
        groups.push(byUniv[it.univIndex]);
      }
      byUniv[it.univIndex].names.push(it.name);
    });
    return el('details', { class: 'excluded' }, [
      el('summary', { text: '판정하지 않은 학과 ' + count(items.length) + '개 (' + TRACK_SHORT[ui.track] + '전형 없음·등급 미공개)' }),
      el('ul', {}, groups.map((g) => el('li', {}, [
        el('b', { text: g.name }),
        ' ',
        el('span', { class: 'chip lv-out', text: reasonText(ui, g.reason) }),
        ' ' + g.names.join(', '),
        g.note ? el('span', { class: 'small muted', text: ' — ' + g.note }) : null,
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
        meta.checkedAt ? el('li', {
          text: '학과별 값은 ' + meta.checkedAt + '에 대학별 공개 자료와 다시 맞춰 보고 잘못 옮긴 값을 고쳤어요. ' +
            '숫자는 출처와 같지만 같은 대학의 다른 학과와 크게 동떨어진 값은 지우지 않고 카드에 ‘이례적 입결’로 표시해요.',
        }) : null,
        el('li', {
          text: '9등급 환산: 두 제도 사이에 공식 환산표가 없어요. 5등급 평균을 같은 학년 안 누적 상위 %로 바꾼 뒤, ' +
            '같은 누적 %에 있던 9등급제 선배들의 평균으로 바꿨어요(경기진학지도협의회·부산진로진학지원센터 실측 자료).',
        }),
        el('li', { text: '수록 범위: 대학 ' + count(s.univCount) + '곳 · 모집단위 ' + count(s.unitCount) + '개. 과학기술원·교대와 많은 지방 사립대는 빠져 있어요.' }),
        el('li', { text: '학과 분류는 학과명에 든 낱말로 정했어요. 대학마다 학과 이름과 모집 단위가 달라 분류가 꼭 맞지 않을 수 있어요.' }),
        el('li', { text: '대학 컷은 대학마다 반영하는 교과 기준이지만, 이 계산기는 넣은 평균을 그대로 비교해요. 4·5학기 보정과 5등급 3.0 초과 구간은 실측이 없는 추정치예요.' }),
        meta.warning ? el('li', { text: meta.warning }) : null,
        el('li', { text: '2028학년도부터 성취도(A~E) 반영, 교과전형의 서류·정성평가 확대 등이 있어 2026학년도 컷이 그대로 반복된다는 보장은 없어요.' }),
      ]),
      el('p', { class: 'small' }, [el('a', { href: RESEARCH_URL, text: '조사 근거 전체 보기 (docs/research)' })]),
    ]);
  }

  GC.resultUI = { mount: mount };
})(window);
