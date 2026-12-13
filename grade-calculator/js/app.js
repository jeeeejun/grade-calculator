/*
 * app.js — 시작 화면 (화면 코드)
 *
 * 1단계: data/*.json을 불러와 개수와 출처를 보여 준다.
 * 학과 선택·내신 입력·결과 화면은 다음 단계에서 이 파일에 붙인다.
 * 계산은 여기서 하지 않고 js/convert.js, js/scenario.js를 부른다.
 */
(function (root) {
  'use strict';

  const GC = (root.GC = root.GC || {});

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    Object.keys(attrs || {}).forEach((k) => {
      if (k === 'class') node.className = attrs[k];
      else if (k === 'text') node.textContent = attrs[k];
      else node.setAttribute(k, attrs[k]);
    });
    (children || []).forEach((ch) => {
      if (ch != null) node.appendChild(typeof ch === 'string' ? document.createTextNode(ch) : ch);
    });
    return node;
  }

  function setChildren(node, children) {
    node.textContent = '';
    children.forEach((ch) => {
      if (ch != null) node.appendChild(ch);
    });
  }

  function stat(label, value) {
    return el('div', { class: 'stat' }, [el('dt', { text: label }), el('dd', { text: value })]);
  }

  function renderReady(box, data) {
    const s = GC.data.summary(data);
    const n = (x) => x.toLocaleString('ko-KR') + '개';
    box.className = 'card status ok';
    box.setAttribute('data-state', 'ready');
    setChildren(box, [
      el('p', { class: 'status-title', text: '✓ 데이터를 불러왔어요' }),
      el('dl', { class: 'stats' }, [
        stat('대학', n(s.univCount)),
        stat('모집단위', n(s.unitCount)),
        stat('학과 분류', n(s.categoryCount)),
        stat('학과명', n(s.deptNameCount)),
      ]),
      s.source ? el('p', { class: 'small muted', text: '출처: ' + s.source + (s.collectedAt ? ' (수집일 ' + s.collectedAt + ')' : '') }) : null,
      s.warning ? el('p', { class: 'small muted', text: s.warning }) : null,
    ]);
  }

  function renderError(box, err) {
    box.className = 'card status error';
    box.setAttribute('data-state', 'error');
    setChildren(box, [
      el('p', { class: 'status-title', text: '✕ 데이터를 불러오지 못했어요' }),
      el('p', { text: GC.data.errorMessage(err) }),
    ]);
  }

  function start() {
    const box = document.getElementById('status');
    GC.data.loadAll().then(
      (data) => {
        GC.app.data = data;
        renderReady(box, data);
      },
      (err) => renderError(box, err)
    );
  }

  GC.app = { data: null, start: start };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})(window);
