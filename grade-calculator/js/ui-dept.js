/*
 * ui-dept.js — 시작 화면의 학과 선택 영역 (화면 코드)
 *
 * CLAUDE.md "화면 구성 1. 시작 화면"
 * - 처음에는 안내 문구와 버튼 2개([학과 선택하기], [학과 없이 바로 계산하기])만 보인다.
 * - [학과 선택하기] → 검색창이 열린다. 입력할 때마다 결과 목록을 새로 그리고, '분류'와 '학과명'을 나눠 보여 준다.
 *   분류를 고르면 그 분류 전체, 학과명을 고르면 그 이름이 들어간 학과만 비교한다.
 * - 고른 학과는 칩으로 보여 주고 ✕로 뺀다.
 * - [학과 없이 바로 계산하기] → 학과 조건 없이 다음 단계(내신 입력)로.
 * 검색·선택 계산은 dept-search.js. 이 파일은 그리기만 한다.
 * 먼저 dom.js, judge.js(계열 순서), dept-search.js를 불러와야 한다.
 */
(function (root) {
  'use strict';

  const GC = root.GC;
  const el = GC.dom.el;
  const setChildren = GC.dom.setChildren;
  const DS = GC.deptSearch;

  const NAME_FIRST = 10; // 학과명 결과를 처음에 보여 줄 개수
  const NAME_STEP = 20; // '더 보기'를 누를 때마다 더 보여 줄 개수
  const EXAMPLES = ['컴공', '전전', '데사', '의대', '경영', '간호'];

  function count(n) {
    return n.toLocaleString('ko-KR');
  }

  /** "학과 19개 · 대학 18곳" (둘이 같으면 대학만) */
  function sizeText(info) {
    return info.units === info.univs ? '대학 ' + count(info.univs) + '곳' : '학과 ' + count(info.units) + '개 · 대학 ' + count(info.univs) + '곳';
  }

  // ---------------------------------------------------------------------------
  // 만들기
  // ---------------------------------------------------------------------------
  /**
   * @param {object} opts
   *   section    학과 선택 영역 요소
   *   selection  처음 선택값(저장값, 비었거나 망가져도 됨)
   *   onChange   (selection) => void — 고른 학과나 '학과 없이'가 바뀔 때마다 ({v, mode, items})
   *   onNext     () => void — 고르기를 마치고 다음 단계로 갈 때
   */
  function mount(opts) {
    const raw = opts.selection && typeof opts.selection === 'object' ? opts.selection : {};
    const ui = {
      section: opts.section,
      onChange: opts.onChange || function () {},
      onNext: opts.onNext || function () {},
      data: null,
      error: null,
      raw: raw,
      sel: { v: 1, mode: raw.mode === 'none' ? 'none' : 'start', items: [] },
      view: raw.mode === 'none' ? 'none' : Array.isArray(raw.items) && raw.items.length ? 'picked' : 'start',
      query: '',
      nameLimit: NAME_FIRST,
    };
    ui.section.setAttribute('data-view', ui.view);
    render(ui);
    return {
      setData: (data) => {
        ui.data = data;
        ui.error = null;
        ui.sel = DS.normalizeSelection(ui.raw, data);
        if (ui.view === 'search' && ui.input) {
          // 검색창을 연 채로 데이터가 도착하면 글자 칸은 그대로 두고 칩·결과만 그린다 (치던 글자·초점 유지)
          renderChips(ui);
          renderResults(ui);
          return;
        }
        ui.view = ui.sel.mode === 'pick' ? 'picked' : ui.sel.mode === 'none' ? 'none' : 'start';
        render(ui);
      },
      setError: (message) => {
        ui.error = message;
        render(ui);
      },
      getSelection: () => copySel(ui.sel),
      /** 결과 화면의 '학과 바꾸기'에서: 검색창을 열고 글자 칸으로 */
      openSearch: () => openSearch(ui, true),
    };
  }

  function copySel(sel) {
    return { v: 1, mode: sel.mode, items: sel.items.map((it) => Object.assign({}, it)) };
  }

  function emit(ui) {
    ui.sel.mode = ui.sel.items.length ? 'pick' : ui.sel.mode === 'none' ? 'none' : 'start';
    ui.raw = copySel(ui.sel); // 데이터가 오기 전에 고른 것('학과 없이')도 데이터가 온 뒤 그대로 쓰도록
    ui.onChange(copySel(ui.sel));
  }

  function setView(ui, view) {
    ui.view = view;
    ui.section.setAttribute('data-view', view);
    render(ui);
  }

  function heading() {
    return el('h2', { id: 'dept-title', text: '학과 선택' });
  }

  function render(ui) {
    ui.section.setAttribute('data-view', ui.view);
    ui.section.setAttribute('data-picked', String(ui.sel.items.length));
    if (ui.view === 'search') return renderSearch(ui);
    if (ui.view === 'picked') return renderPicked(ui);
    if (ui.view === 'none') return renderNone(ui);
    return renderStart(ui);
  }

  // ---------------------------------------------------------------------------
  // 처음: 안내 문구 + 버튼 2개
  // ---------------------------------------------------------------------------
  function renderStart(ui) {
    const pick = el('button', { type: 'button', class: 'btn btn-primary', id: 'dept-open', text: '학과 선택하기' });
    const skip = el('button', { type: 'button', class: 'btn', id: 'dept-skip', text: '학과 없이 바로 계산하기' });
    pick.addEventListener('click', () => openSearch(ui, true));
    skip.addEventListener('click', () => {
      ui.sel.items = [];
      ui.sel.mode = 'none';
      emit(ui);
      setView(ui, 'none');
      ui.onNext();
    });
    setChildren(ui.section, [
      heading(),
      el('p', { class: 'muted', text: '가고 싶은 학과를 고르면 그 학과들만 모아서 판정해요. 고르지 않으면 대학 단위로 판정해요.' }),
      el('div', { class: 'dept-actions' }, [pick, skip]),
    ]);
  }

  // ---------------------------------------------------------------------------
  // '학과 없이'를 고른 뒤: 한 줄 + [학과 고르기]
  // ---------------------------------------------------------------------------
  function renderNone(ui) {
    const pick = el('button', { type: 'button', class: 'btn', id: 'dept-open', text: '학과 고르기' });
    pick.addEventListener('click', () => openSearch(ui, true));
    setChildren(ui.section, [
      heading(),
      el('div', { class: 'dept-line' }, [
        el('p', { class: 'muted', text: '학과 조건 없이 대학 단위로 판정해요.' }),
        pick,
      ]),
    ]);
  }

  // ---------------------------------------------------------------------------
  // 고른 뒤(검색창 닫힘): 칩 + [학과 더 고르기] [모두 지우기]
  // ---------------------------------------------------------------------------
  function renderPicked(ui) {
    if (!ui.data) {
      setChildren(ui.section, [heading(), el('p', { class: 'muted', text: ui.error ? '학과 목록을 불러오지 못했어요.' : '고른 학과를 불러오는 중…' })]);
      return;
    }
    const more = el('button', { type: 'button', class: 'btn', id: 'dept-open', text: '학과 더 고르기' });
    more.addEventListener('click', () => openSearch(ui, true));
    const clear = el('button', { type: 'button', class: 'btn-text', id: 'dept-clear', text: '모두 지우기' });
    clear.addEventListener('click', () => {
      ui.sel.items = [];
      ui.sel.mode = 'start';
      emit(ui);
      setView(ui, 'start');
      focusById('dept-open');
    });
    ui.chipsEl = el('div', { class: 'chips-wrap' });
    setChildren(ui.section, [
      heading(),
      ui.chipsEl,
      el('div', { class: 'dept-actions' }, [more, clear]),
    ]);
    renderChips(ui);
  }

  // ---------------------------------------------------------------------------
  // 검색창
  // ---------------------------------------------------------------------------
  function openSearch(ui, focus) {
    if (ui.view !== 'search') {
      ui.query = '';
      ui.nameLimit = NAME_FIRST;
      setView(ui, 'search');
    }
    if (focus && ui.input) {
      ui.input.focus({ preventScroll: true });
      if (ui.section.scrollIntoView) ui.section.scrollIntoView({ block: 'start', behavior: smooth() });
    }
  }

  function closeSearch(ui) {
    const hasItems = ui.sel.items.length > 0;
    setView(ui, hasItems ? 'picked' : ui.sel.mode === 'none' ? 'none' : 'start');
    if (hasItems) ui.onNext();
    else focusById('dept-open');
  }

  function renderSearch(ui) {
    ui.input = el('input', {
      type: 'search', class: 'input', id: 'dept-q', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
      enterkeyhint: 'search', maxlength: 30, placeholder: '예: 컴공, 경영, 간호, 의대', 'aria-describedby': 'dept-q-hint',
      'aria-controls': 'dept-results', value: ui.query,
    });
    ui.input.addEventListener('input', () => {
      ui.query = ui.input.value;
      ui.nameLimit = NAME_FIRST;
      renderResults(ui);
    });
    ui.input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (ui.input.value) {
          ui.input.value = '';
          ui.query = '';
          renderResults(ui);
        } else {
          closeSearch(ui);
        }
      }
    });
    ui.chipsEl = el('div', { class: 'chips-wrap' });
    ui.countEl = el('p', { class: 'search-count small', id: 'dept-count', 'aria-live': 'polite' });
    ui.resultsEl = el('div', { class: 'search-results', id: 'dept-results' });
    ui.doneBtn = el('button', { type: 'button', class: 'btn btn-primary', id: 'dept-done' });
    ui.doneBtn.addEventListener('click', () => closeSearch(ui));

    setChildren(ui.section, [
      heading(),
      el('label', { class: 'filter-label', for: 'dept-q', text: '학과·분류 검색' }),
      ui.input,
      el('p', { class: 'small muted', id: 'dept-q-hint', text: '학과 이름이나 줄임말을 넣어 보세요. 예: ' + EXAMPLES.join(', ') }),
      ui.chipsEl,
      ui.countEl,
      ui.resultsEl,
      el('div', { class: 'dept-actions sticky-actions' }, [ui.doneBtn]),
    ]);
    renderChips(ui);
    renderResults(ui);
  }

  function updateDone(ui) {
    if (!ui.doneBtn) return;
    const n = ui.sel.items.length;
    ui.doneBtn.textContent = n ? '고른 학과 ' + n + '개로 계산하기' : '검색 닫기';
  }

  // ---------------------------------------------------------------------------
  // 고른 학과 칩
  // ---------------------------------------------------------------------------
  function renderChips(ui) {
    const items = ui.sel.items;
    ui.section.setAttribute('data-picked', String(items.length));
    updateDone(ui);
    if (!ui.chipsEl) return;
    if (!items.length || !ui.data) {
      setChildren(ui.chipsEl, ui.view === 'search' ? [] : [el('p', { class: 'muted', text: '고른 학과가 없어요.' })]);
      return;
    }
    const total = DS.selectionInfo(ui.data, items);
    const chips = items.map((it) => {
      const info = DS.itemInfo(ui.data, it);
      const x = el('button', {
        type: 'button', class: 'chip-x', 'data-key': info.key, 'aria-label': info.label + ' 빼기', title: '빼기', text: '✕',
      });
      x.addEventListener('click', () => removeItem(ui, info.key));
      return el('li', { class: 'pick-chip', 'data-key': info.key }, [
        el('span', { class: 'pick-label' }, [
          info.label,
          ' ',
          el('small', { text: info.type === 'cat' ? '분류 · ' + count(info.units) + '개' : count(info.units) + '개' }),
        ]),
        x,
      ]);
    });
    const children = [
      el('p', { class: 'small picked-sum', id: 'dept-picked-sum' }, [
        el('b', { text: '고른 학과 ' + items.length + '개' }),
        ' → 비교할 학과 ' + count(total.units) + '개 (대학 ' + count(total.univs) + '곳)',
      ]),
      el('ul', { class: 'pick-chips', 'aria-label': '고른 학과' }, chips),
    ];
    if (items.length >= DS.MAX_ITEMS) children.push(el('p', { class: 'small warn-text', text: '학과는 ' + DS.MAX_ITEMS + '개까지 고를 수 있어요.' }));
    setChildren(ui.chipsEl, children);
  }

  function removeItem(ui, key) {
    const i = ui.sel.items.findIndex((it) => DS.itemKey(it) === key);
    if (i < 0) return;
    ui.sel.items.splice(i, 1);
    emit(ui);
    if (ui.view === 'picked' && !ui.sel.items.length) {
      setView(ui, 'start');
      focusById('dept-open');
      return;
    }
    renderChips(ui);
    if (ui.view === 'search') renderResults(ui);
    // 다음 칩의 ✕ → 앞 칩의 ✕ → 검색 칸(또는 '학과 더 고르기')
    const xs = ui.chipsEl.querySelectorAll('.chip-x');
    const next = xs[Math.min(i, xs.length - 1)];
    if (next) next.focus();
    else if (ui.view === 'search' && ui.input) ui.input.focus();
    else focusById('dept-open');
  }

  function toggleItem(ui, item) {
    const key = DS.itemKey(item);
    const i = ui.sel.items.findIndex((it) => DS.itemKey(it) === key);
    if (i >= 0) {
      ui.sel.items.splice(i, 1);
    } else {
      if (ui.sel.items.length >= DS.MAX_ITEMS) {
        ui.countEl.textContent = '학과는 ' + DS.MAX_ITEMS + '개까지 고를 수 있어요. 칩의 ✕로 빼고 다시 골라 주세요.';
        return;
      }
      ui.sel.items.push(item);
    }
    emit(ui);
    renderChips(ui);
    renderResults(ui, key);
  }

  // ---------------------------------------------------------------------------
  // 검색 결과: 분류 / 학과명
  // ---------------------------------------------------------------------------
  function isPicked(ui, key) {
    return ui.sel.items.some((it) => DS.itemKey(it) === key);
  }

  function optionButton(ui, item, label, meta) {
    const key = DS.itemKey(item);
    const on = isPicked(ui, key);
    const btn = el('button', {
      type: 'button', class: 'opt' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', 'data-key': key,
    }, [
      el('span', { class: 'opt-check', 'aria-hidden': 'true', text: on ? '✓' : '+' }),
      el('span', { class: 'opt-text' }, [el('span', { class: 'opt-label', text: label }), meta ? el('span', { class: 'opt-meta', text: meta }) : null]),
    ]);
    btn.addEventListener('click', () => toggleItem(ui, item));
    return btn;
  }

  /** 분류 버튼. withField: 계열 이름도 붙일지 (분류 전체 목록은 계열별로 묶어 보여 주므로 뺀다) */
  function catButton(ui, c, withField, extra) {
    return optionButton(ui, { type: 'cat', id: c.id }, c.name, (withField ? c.field + ' · ' : '') + count(c.units) + '개' + (extra || ''));
  }

  function renderResults(ui, focusKey) {
    if (!ui.resultsEl) return;
    if (ui.error) {
      ui.countEl.textContent = '';
      setChildren(ui.resultsEl, [el('p', { class: 'result-msg error', text: '학과 목록을 불러오지 못했어요. ' + ui.error })]);
      return;
    }
    if (!ui.data) {
      ui.countEl.textContent = '';
      setChildren(ui.resultsEl, [el('p', { class: 'muted', text: '학과 목록을 불러오는 중…' })]);
      return;
    }
    const res = DS.search(ui.data, ui.query);
    const children = [];

    if (!res.text) {
      // 검색어가 없으면 분류 전체를 계열별로 보여 준다
      const all = DS.browse(ui.data);
      const fields = GC.judge.filterOptions(ui.data).fields;
      ui.countEl.textContent = '아래 분류에서 바로 골라도 돼요.';
      children.push(el('h3', { class: 'res-title' }, ['분류 전체 ', el('small', { text: '고르면 그 분류의 학과 전체를 비교해요' })]));
      fields.forEach((f) => {
        const cats = all.filter((c) => c.field === f);
        if (!cats.length) return;
        children.push(el('p', { class: 'res-field', text: f }));
        children.push(el('ul', { class: 'opt-list cats' }, cats.map((c) => el('li', {}, [catButton(ui, c, false)]))));
      });
    } else {
      const parts = [];
      if (res.synonym) parts.push('줄임말 풀이: ' + res.synonym.from + ' → ' + res.synonym.to);
      parts.push('분류 ' + res.categories.length + '개 · 학과명 ' + res.names.length + '개');
      ui.countEl.textContent = parts.join(' · ');

      if (/사관|육사|공사/.test(ui.query)) {
        // 사관학교는 학과로 고르지 않는다 → 결과 맨 아래 참고 카드로 안내
        children.push(el('p', {
          class: 'result-msg academy-hint',
          text: '사관학교(육사·공사)는 학과로 고르지 않아요. 내신을 넣으면 결과 맨 아래 ‘사관학교 (참고)’ 카드에서 선발 방식과 비공식 내신 추정을 볼 수 있어요.',
        }));
      }
      if (!res.categories.length && !res.names.length) {
        children.push(el('p', { class: 'result-msg', text: '‘' + ui.query.trim() + '’에 맞는 분류·학과명이 없어요. 줄임말이나 다른 이름으로 찾아보세요.' }));
      }
      if (res.categories.length) {
        children.push(el('h3', { class: 'res-title' }, ['분류 ', el('small', { text: '고르면 그 분류의 학과 전체' })]));
        children.push(el('ul', { class: 'opt-list cats' }, res.categories.map((c) => el('li', {}, [
          catButton(ui, c, true, c.by === 'keyword' && c.keyword ? ' · 키워드 ‘' + c.keyword + '’' : ''),
        ]))));
      }
      if (res.names.length) {
        children.push(el('h3', { class: 'res-title' }, ['학과명 ', el('small', { text: '고르면 그 이름이 들어간 학과만' })]));
        const shown = res.names.slice(0, ui.nameLimit);
        children.push(el('ul', { class: 'opt-list names' }, shown.map((n) => {
          const item = { type: 'name', name: n.name };
          const info = DS.itemInfo(ui.data, item);
          return el('li', {}, [optionButton(ui, item, n.name, sizeText(info) + (n.catName ? ' · ' + n.catName : ''))]);
        })));
        const rest = res.names.length - shown.length;
        if (rest > 0) {
          const add = Math.min(NAME_STEP, rest);
          const more = el('button', {
            type: 'button', class: 'btn more-btn', id: 'dept-more',
            text: '학과명 ' + add + '개 더 보기' + (rest > add ? ' (남은 ' + rest + '개)' : ''),
          });
          more.addEventListener('click', () => {
            const firstNew = ui.nameLimit;
            ui.nameLimit += NAME_STEP;
            renderResults(ui);
            const btns = ui.resultsEl.querySelectorAll('.opt-list.names .opt');
            if (btns[firstNew]) btns[firstNew].focus();
          });
          children.push(more);
        }
      }
    }
    setChildren(ui.resultsEl, children);
    ui.section.setAttribute('data-cats', String(ui.resultsEl.querySelectorAll('.opt-list.cats .opt').length));
    ui.section.setAttribute('data-names', String(res.names.length));
    if (focusKey) {
      const again = ui.resultsEl.querySelector('.opt[data-key="' + cssEscape(focusKey) + '"]');
      if (again) again.focus();
    }
  }

  // ---------------------------------------------------------------------------
  // 도우미
  // ---------------------------------------------------------------------------
  function cssEscape(s) {
    if (root.CSS && typeof root.CSS.escape === 'function') return root.CSS.escape(s);
    return String(s).replace(/["\\]/g, '\\$&');
  }

  function focusById(id) {
    const node = document.getElementById(id);
    if (node) node.focus();
  }

  function smooth() {
    try {
      return root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    } catch (e) {
      return 'auto';
    }
  }

  GC.deptUI = { mount: mount };
})(window);
