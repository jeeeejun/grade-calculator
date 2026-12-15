/*
 * ui-input.js — 내신 입력 화면과 입력 요약 (화면 코드)
 *
 * CLAUDE.md "화면 구성 2. 내신 입력"
 * - 입력 방식 탭 2개: 학기 평균 입력 / 과목별 입력
 * - 상태(state)는 사용자가 친 글자 그대로 보관하고, 바뀔 때마다 onChange(state, summary)를 부른다.
 * - 계산은 GC.grades.summarize, 표시 반올림은 GC.convert.fmt2. 이 파일은 그리기만 한다.
 * 먼저 dom.js, convert.js, grades.js를 불러와야 한다.
 */
(function (root) {
  'use strict';

  const GC = root.GC;
  const el = GC.dom.el;
  const setChildren = GC.dom.setChildren;
  const G = GC.grades;
  const fmt2 = GC.convert.fmt2;

  const TAB_LABEL = { avg: '학기 평균 입력', subject: '과목별 입력' };

  const WEIGHT_NOTE = {
    credits: {
      avg: '학기마다 넣은 학점 수로 가중 평균했어요.',
      subject: '과목 학점으로 가중 평균했어요. (Σ등급×학점 ÷ Σ학점)',
    },
    equal: '학점 수를 넣지 않아서 학기마다 같은 비중으로 평균했어요.',
    'equal-partial': '학점 수를 일부 학기에만 넣어서 학기마다 같은 비중으로 평균했어요. ' +
      '학점 가중 평균을 원하면 끝난 학기 모두에 학점 수를 넣어 주세요.',
  };

  function semLabel(key) {
    const s = G.SEMESTERS.filter((x) => x.key === key)[0];
    return s ? s.label : key;
  }

  /** 학점 표시: 30 → "30", 3.5 → "3.5" */
  function num(x) {
    return String(GC.convert.round(x, 2));
  }

  function setInvalid(input, bad) {
    if (bad) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }

  /** kind: 'error'(빨강) | 'hint'(회색) */
  function showMsg(node, text, kind) {
    node.textContent = text || '';
    node.hidden = !text;
    node.className = 'field-msg' + (kind === 'hint' ? ' hint' : '');
  }

  // ---------------------------------------------------------------------------
  // 만들기
  // ---------------------------------------------------------------------------
  /**
   * @param {object} opts
   *   section    입력 영역 요소
   *   summaryEl  입력 요약 요소
   *   state      처음 상태 (저장값, 비었거나 망가져도 됨)
   *   storageOk  localStorage를 쓸 수 있는지
   *   onChange   (state, summary) => void — 사용자가 값을 바꿀 때마다
   *   embedded   true면 다른 페이지(goal.html) 안에 넣는 모양: 입력·요약의 제목(h2)을 빼고 요약 끝 안내를 hint로 바꾼다
   *   hint       embedded일 때 요약 맨 끝 안내 문구 (없으면 뺀다)
   */
  function mount(opts) {
    const ui = {
      state: G.normalizeState(opts.state),
      section: opts.section,
      summaryEl: opts.summaryEl,
      storageOk: opts.storageOk !== false,
      onChange: opts.onChange || function () {},
      embedded: !!opts.embedded,
      hint: opts.hint || null,
      summary: null,
    };
    build(ui);
    update(ui, false);
    return {
      getState: () => ui.state,
      getSummary: () => ui.summary,
    };
  }

  function build(ui) {
    ui.tabs = {};
    ui.panels = {};
    const tablist = el('div', { class: 'tabs', role: 'tablist', 'aria-label': '입력 방식' });
    G.MODES.forEach((mode) => {
      const tab = el('button', {
        type: 'button', class: 'tab', role: 'tab', id: 'tab-' + mode, 'aria-controls': 'panel-' + mode, text: TAB_LABEL[mode],
      });
      tab.addEventListener('click', () => setMode(ui, mode));
      tablist.appendChild(tab);
      ui.tabs[mode] = tab;
      ui.panels[mode] = el('div', { class: 'panel', role: 'tabpanel', id: 'panel-' + mode, 'aria-labelledby': 'tab-' + mode });
    });
    // 탭에서 ←/→ 키로 이동
    tablist.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const i = G.MODES.indexOf(ui.state.mode);
      const next = G.MODES[(i + (e.key === 'ArrowRight' ? 1 : G.MODES.length - 1)) % G.MODES.length];
      setMode(ui, next);
      ui.tabs[next].focus();
      e.preventDefault();
    });

    const reset = el('button', { type: 'button', class: 'btn-text', text: '입력 모두 지우기' });
    reset.addEventListener('click', () => resetAll(ui));

    setChildren(ui.section, [
      ui.embedded ? null : el('h2', { id: 'input-title', text: '내신 입력' }),
      el('p', {
        class: 'small muted',
        text: '5등급제 성적을 넣어 주세요. 값을 넣은 학기를 끝난 학기로 봅니다.' +
          (ui.storageOk ? ' 입력값은 이 기기(브라우저)에만 저장되고 다른 곳으로 보내지 않아요.' : ''),
      }),
      tablist,
      ui.panels.avg,
      ui.panels.subject,
      el('div', { class: 'input-actions' }, [reset]),
    ]);
    buildAvgPanel(ui);
    buildSubjectPanel(ui);
  }

  // 학기 평균 입력 탭 ------------------------------------------------------------
  function buildAvgPanel(ui) {
    const panel = ui.panels.avg;
    ui.avgRows = {};
    const rows = G.SEMESTERS.map((sem) => {
      const entry = ui.state.avg[sem.key];
      const msgId = 'avg-msg-' + sem.key;
      const field = (name, placeholder, label, value) => el('input', {
        type: 'text', inputmode: 'decimal', autocomplete: 'off', class: 'input',
        id: (name === 'avg' ? 'avg-' : 'avg-credits-') + sem.key,
        maxlength: G.LIMITS.numberLength, placeholder: placeholder,
        'aria-label': label, 'aria-describedby': msgId,
        'data-sem': sem.key, 'data-field': name, value: value,
      });
      const avgInput = field('avg', '예: 2.35', sem.label + ' 5등급 평균', entry.avg);
      const crInput = field('credits', '예: 30', sem.label + ' 학점 수 (선택)', entry.credits);
      const msg = el('p', { class: 'field-msg', id: msgId, hidden: true });
      const row = el('div', { class: 'avg-row' }, [
        el('label', { class: 'sem-label', for: 'avg-' + sem.key }, [
          el('span', { class: 'sem-key', text: sem.key }),
          el('span', { class: 'sem-name', text: sem.label }),
        ]),
        avgInput,
        crInput,
        msg,
      ]);
      ui.avgRows[sem.key] = { row: row, avgInput: avgInput, crInput: crInput, msg: msg };
      return row;
    });

    panel.addEventListener('input', (e) => {
      const t = e.target;
      const key = t.getAttribute('data-sem');
      const name = t.getAttribute('data-field');
      if (!key || !name || !ui.state.avg[key]) return;
      ui.state.avg[key][name] = t.value;
      update(ui, true);
    });

    setChildren(panel, [
      el('p', {
        class: 'small muted',
        text: '학기마다 5등급제 평균(1.00~5.00)을 넣어 주세요. 학점 수는 선택이에요. ' +
          '끝난 학기 모두에 학점 수를 넣으면 학점 가중 평균, 아니면 같은 비중으로 평균해요.',
      }),
      el('div', { class: 'avg-head', 'aria-hidden': 'true' }, [
        el('span', { text: '학기' }),
        el('span', { text: '5등급 평균' }),
        el('span', {}, ['학점 수 ', el('small', { text: '(선택)' })]),
      ]),
    ].concat(rows));
  }

  // 과목별 입력 탭 ---------------------------------------------------------------
  function buildSubjectPanel(ui) {
    const panel = ui.panels.subject;
    ui.semButtons = {};
    const picker = el('div', { class: 'sem-picker', role: 'group', 'aria-label': '학기 고르기' });
    G.SEMESTERS.forEach((sem) => {
      const value = el('span', { class: 'v', text: '–' });
      const btn = el('button', { type: 'button', class: 'sem-pick', 'aria-pressed': 'false', 'data-sem': sem.key }, [
        el('span', { class: 'k', text: sem.key }),
        value,
      ]);
      btn.addEventListener('click', () => selectSemester(ui, sem.key));
      picker.appendChild(btn);
      ui.semButtons[sem.key] = { btn: btn, value: value };
    });
    ui.subjTitle = el('h3', { class: 'subj-title' });
    ui.subjRows = el('div', { class: 'subj-rows' });
    ui.addBtn = el('button', { type: 'button', class: 'btn add-row', text: '+ 과목 추가' });
    ui.semAvg = el('p', { class: 'sem-avg' });

    ui.subjRows.addEventListener('input', (e) => onRowEdit(ui, e));
    ui.subjRows.addEventListener('change', (e) => onRowEdit(ui, e));
    ui.subjRows.addEventListener('click', (e) => onRowDelete(ui, e));
    ui.addBtn.addEventListener('click', () => addRow(ui));

    setChildren(panel, [
      el('p', {
        class: 'small muted',
        text: '학기를 고르고 과목마다 학점과 등급(1~5)을 넣어 주세요. 학기 평균 = Σ(등급×학점) ÷ Σ학점. 과목명은 비워 둬도 돼요.',
      }),
      picker,
      ui.subjTitle,
      el('div', { class: 'subj-head', 'aria-hidden': 'true' }, [
        el('span', { text: '과목명' }),
        el('span', { text: '학점' }),
        el('span', { text: '등급' }),
        el('span'),
      ]),
      ui.subjRows,
      ui.addBtn,
      ui.semAvg,
    ]);
    renderRows(ui);
  }

  function renderRows(ui) {
    const key = ui.state.subjectSem;
    const rows = ui.state.subjects[key];
    // 빈 학기는 빈 줄 하나를 화면에만 보여 준다 (글자를 넣는 순간 상태에 들어간다)
    const shown = rows.length ? rows : [G.blankRow()];
    ui.subjTitle.textContent = semLabel(key) + ' 과목';
    ui.rowEls = shown.map((r, i) => buildRow(r, i));
    setChildren(ui.subjRows, ui.rowEls.map((x) => x.row));
  }

  /** 화면에만 있던 빈 줄을 상태에 채워 넣는다 */
  function syncRows(ui) {
    const rows = ui.state.subjects[ui.state.subjectSem];
    while (rows.length < ui.rowEls.length) rows.push(G.blankRow());
    return rows;
  }

  function buildRow(r, i) {
    const n = i + 1;
    const msgId = 'subj-msg-' + i;
    const common = { autocomplete: 'off', 'data-index': i, 'aria-describedby': msgId };
    const name = el('input', Object.assign({
      type: 'text', class: 'input', maxlength: G.LIMITS.nameLength, placeholder: '예: 국어',
      'aria-label': n + '번째 과목명', 'data-field': 'name', value: r.name,
    }, common));
    const credits = el('input', Object.assign({
      type: 'text', inputmode: 'decimal', class: 'input', maxlength: 4, placeholder: '학점',
      'aria-label': n + '번째 과목 학점', 'data-field': 'credits', value: r.credits,
    }, common));
    const grade = el('select', Object.assign({
      class: 'input', 'aria-label': n + '번째 과목 등급', 'data-field': 'grade', value: r.grade,
    }, common), [el('option', { value: '', text: '등급' })].concat(
      G.LIMITS.grades.map((g) => el('option', { value: g, text: g + '등급' }))
    ));
    const del = el('button', {
      type: 'button', class: 'icon-btn', 'data-action': 'delete', 'data-index': i,
      'aria-label': n + '번째 과목 지우기', title: '이 과목 지우기', text: '✕',
    });
    const msg = el('p', { class: 'field-msg', id: msgId, hidden: true });
    return { row: el('div', { class: 'subj-row' }, [name, credits, grade, del, msg]), name: name, credits: credits, grade: grade, msg: msg };
  }

  // ---------------------------------------------------------------------------
  // 사용자 동작
  // ---------------------------------------------------------------------------
  function onRowEdit(ui, e) {
    const t = e.target;
    const name = t.getAttribute('data-field');
    if (!name) return;
    // 글자 칸은 input, 고르기 칸(select)은 change로만 받는다 (두 번 처리하지 않게)
    if ((e.type === 'change') !== (t.tagName === 'SELECT')) return;
    const row = syncRows(ui)[Number(t.getAttribute('data-index'))];
    if (!row) return;
    row[name] = t.value;
    update(ui, true);
  }

  function onRowDelete(ui, e) {
    const btn = e.target.closest ? e.target.closest('[data-action="delete"]') : null;
    if (!btn) return;
    const i = Number(btn.getAttribute('data-index'));
    ui.state.subjects[ui.state.subjectSem].splice(i, 1);
    renderRows(ui);
    update(ui, true);
    const next = ui.rowEls[Math.min(i, ui.rowEls.length - 1)];
    (next ? next.name : ui.addBtn).focus();
  }

  function addRow(ui) {
    const rows = syncRows(ui);
    if (rows.length >= G.LIMITS.maxSubjects) return;
    rows.push(G.blankRow());
    renderRows(ui);
    update(ui, true);
    ui.rowEls[ui.rowEls.length - 1].name.focus();
  }

  function selectSemester(ui, key) {
    if (ui.state.subjectSem === key) return;
    ui.state.subjectSem = key;
    renderRows(ui);
    update(ui, true);
  }

  function setMode(ui, mode) {
    if (ui.state.mode === mode) return;
    ui.state.mode = mode;
    update(ui, true);
  }

  function resetAll(ui) {
    if (!G.hasData(ui.state, 'avg') && !G.hasData(ui.state, 'subject')) return;
    if (typeof root.confirm === 'function' && !root.confirm('입력한 내신을 모두 지울까요? 이 기기에 저장된 값도 지워져요.')) return;
    const mode = ui.state.mode;
    ui.state = G.emptyState();
    ui.state.mode = mode;
    build(ui);
    update(ui, true);
    (mode === 'avg' ? ui.avgRows[G.KEYS[0]].avgInput : ui.rowEls[0].name).focus();
  }

  // ---------------------------------------------------------------------------
  // 다시 그리기 (입력 칸은 그대로 두고 표시만 바꾼다 — 입력 중 커서가 튀지 않게)
  // ---------------------------------------------------------------------------
  function update(ui, changed) {
    const sum = G.summarize(ui.state);
    ui.summary = sum;
    G.MODES.forEach((mode) => {
      const on = ui.state.mode === mode;
      ui.tabs[mode].setAttribute('aria-selected', on ? 'true' : 'false');
      ui.tabs[mode].tabIndex = on ? 0 : -1;
      ui.panels[mode].hidden = !on;
    });
    if (sum.mode === 'avg') refreshAvg(ui, sum);
    else refreshSubject(ui, sum);
    renderSummary(ui, sum);
    if (changed) ui.onChange(ui.state, sum);
  }

  function refreshAvg(ui, sum) {
    sum.semesters.forEach((s) => {
      const r = ui.avgRows[s.key];
      setInvalid(r.avgInput, !!s.errors.avg);
      setInvalid(r.crInput, !!s.errors.credits);
      showMsg(r.msg, [s.errors.avg, s.errors.credits].filter(Boolean).join(' '), 'error');
      r.row.classList.toggle('done', s.status === 'ok');
    });
  }

  function refreshSubject(ui, sum) {
    sum.semesters.forEach((s) => {
      const b = ui.semButtons[s.key];
      const bad = s.status === 'invalid' || s.status === 'incomplete' || s.problems > 0;
      b.btn.setAttribute('aria-pressed', s.key === ui.state.subjectSem ? 'true' : 'false');
      b.btn.classList.toggle('done', s.status === 'ok');
      b.btn.classList.toggle('warn', bad);
      b.value.textContent = s.status === 'ok' ? fmt2(s.avg) : bad ? '확인' : '–';
      b.btn.setAttribute('aria-label', s.label + (s.status === 'ok' ? ', 평균 ' + fmt2(s.avg) : bad ? ', 확인 필요' : ', 비어 있음'));
    });

    const cur = sum.semesters.filter((s) => s.key === ui.state.subjectSem)[0];
    cur.rows.forEach((r, i) => {
      const e = ui.rowEls[i];
      if (!e) return;
      setInvalid(e.credits, !!r.errors.credits);
      setInvalid(e.grade, !!r.errors.grade);
      if (r.status === 'invalid') showMsg(e.msg, [r.errors.credits, r.errors.grade].filter(Boolean).join(' '), 'error');
      else if (r.status === 'incomplete') showMsg(e.msg, r.missing.join('과 ') + '을 넣으면 계산에 들어가요.', 'hint');
      else showMsg(e.msg, '', 'error');
    });

    const full = ui.state.subjects[ui.state.subjectSem].length >= G.LIMITS.maxSubjects;
    ui.addBtn.disabled = full;
    ui.addBtn.textContent = full ? '과목은 ' + G.LIMITS.maxSubjects + '개까지 넣을 수 있어요' : '+ 과목 추가';
    ui.semAvg.textContent = cur.status === 'ok'
      ? cur.label + ' 평균 ' + fmt2(cur.avg) + ' · ' + num(cur.credits) + '학점 · 과목 ' + cur.subjectCount + '개'
      : cur.label + ': 과목의 학점과 등급을 넣으면 학기 평균이 나와요.';
  }

  function weightNote(sum) {
    const note = WEIGHT_NOTE[sum.weighting];
    return typeof note === 'string' ? note : note[sum.mode];
  }

  function renderSummary(ui, sum) {
    const notes = [];
    if (sum.gaps.length) {
      notes.push(['warn', sum.gaps.join(', ') + ' 학기가 비어 있어요. 앞 학기부터 차례로 넣어 주세요. (지금은 넣은 학기만으로 계산했어요)']);
    }
    if (sum.problems) notes.push(['warn', '잘못 넣은 값 ' + sum.problems + '개는 계산에서 뺐어요. 빨간 칸을 확인해 주세요.']);
    if (sum.incomplete) notes.push(['warn', '학점이나 등급이 빠진 과목 ' + sum.incomplete + '개는 계산에서 뺐어요.']);
    if (sum.otherModeHasData) {
      const other = TAB_LABEL[sum.mode === 'avg' ? 'subject' : 'avg'];
      notes.push(['info', '‘' + other + '’ 탭에 넣은 값은 지금 계산에 쓰지 않아요. 지금 보이는 탭의 값으로 계산해요.']);
    }
    if (!ui.storageOk) notes.push(['info', '이 브라우저에서는 입력값을 저장할 수 없어요(사생활 보호 모드 등). 페이지를 닫으면 사라져요.']);

    const children = ui.embedded ? [] : [el('h2', { text: '입력 요약' })];
    if (!sum.completedCount) {
      children.push(el('p', {
        class: 'muted',
        text: '아직 넣은 학기가 없어요. ' + (ui.embedded ? '아래 ‘내신 넣기·고치기’를 열어' : '위에서') + ' 1학년 1학기부터 넣어 주세요.',
      }));
    } else {
      const unit = (s) => (s.credits != null ? ' (' + num(s.credits) + '학점)' : '');
      children.push(
        el('div', { class: 'summary-main' }, [
          el('div', { class: 'big-stat' }, [
            el('span', { class: 'label', text: '5등급 누적 평균' }),
            el('strong', { class: 'value', id: 'current-avg', text: fmt2(sum.current) }),
          ]),
          el('div', { class: 'big-stat' }, [
            el('span', { class: 'label', text: '끝난 학기' }),
            el('strong', { class: 'value', text: sum.completedCount + '개' }),
            el('span', { class: 'sub', text: sum.completedKeys.join(', ') }),
          ]),
        ]),
        el('ul', { class: 'sem-list', 'aria-label': '학기별 평균' }, sum.semesters
          .filter((s) => s.status === 'ok')
          .map((s) => el('li', {}, [s.key + ' ', el('b', { text: fmt2(s.avg) }), unit(s)]))),
        el('p', { class: 'small muted', text: weightNote(sum) }),
        ui.embedded
          ? (ui.hint ? el('p', { class: 'small muted', text: ui.hint }) : null)
          : el('p', {
            class: 'small muted',
            text: '9등급 환산은 끝난 학기 수(' + sum.completedCount + '학기)를 기준으로 해요. 환산값과 갈 수 있는 대학은 아래 ‘결과’에 나와요.',
          })
      );
    }
    if (notes.length) children.push(el('ul', { class: 'notes' }, notes.map((n) => el('li', { class: n[0], text: n[1] }))));
    setChildren(ui.summaryEl, children);
    ui.summaryEl.setAttribute('data-completed', String(sum.completedCount));
    ui.summaryEl.setAttribute('data-current', sum.current == null ? '' : String(sum.current));
  }

  GC.inputUI = { mount: mount };
})(window);
