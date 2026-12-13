/*
 * dom.js — 화면 코드에서 같이 쓰는 작은 도우미 (계산은 하지 않음)
 */
(function (root) {
  'use strict';

  function append(node, ch) {
    if (ch == null || ch === false) return;
    node.appendChild(typeof ch === 'string' || typeof ch === 'number' ? document.createTextNode(String(ch)) : ch);
  }

  /**
   * 요소 만들기. el('p', {class: 'small', text: '글자'}), el('div', {}, [자식, ...])
   * attrs: class, text, hidden, value(자식을 붙인 뒤에 넣음 — select용), 나머지는 속성.
   * 값이 null·undefined·false인 속성은 건너뛴다 (aria-pressed처럼 "false" 글자가 필요하면 문자열로).
   */
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    const a = attrs || {};
    Object.keys(a).forEach((k) => {
      const v = a[k];
      if (v == null || v === false || k === 'value') return;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k === 'hidden') node.hidden = true;
      else node.setAttribute(k, v === true ? '' : String(v));
    });
    (children || []).forEach((ch) => append(node, ch));
    if (a.value != null) node.value = a.value;
    return node;
  }

  /** node의 자식을 모두 바꾼다 */
  function setChildren(node, children) {
    node.textContent = '';
    (children || []).forEach((ch) => append(node, ch));
  }

  const api = { el: el, setChildren: setChildren };
  const GC = (root.GC = root.GC || {});
  GC.dom = api;
})(typeof window !== 'undefined' ? window : globalThis);
