/*
 * ui-academy.js — 결과 화면의 ‘사관학교(참고)’ 카드 (화면 코드)
 *
 * 사관학교(육사·공사)는 학생부 70%컷이나 합격자 내신 평균을 공식으로 공개하지 않아서,
 * 안정~도전 판정(3-5)에는 넣지 않는다. data/academies.json의 선발 정보와 비공식 내신 추정 범위를 보여 주고,
 * 내 9등급 환산값이 그 범위보다 좋은지·안인지·낮은지만 ‘참고’로 알려 준다 (계산은 judge.js estimateLevel).
 * 먼저 dom.js, convert.js, judge.js를 불러와야 한다.
 */
(function (root) {
  'use strict';

  const GC = root.GC;
  const el = GC.dom.el;
  const setChildren = GC.dom.setChildren;
  const J = GC.judge;
  const fmt2 = GC.convert.fmt2;

  const CHIP = { better: '범위보다 좋음', within: '범위 안', worse: '범위보다 낮음' };

  function verdictText(level, kindLabel) {
    if (level === 'better') return '추정 ' + kindLabel + '보다 좋아요';
    if (level === 'within') return '추정 ' + kindLabel + ' 범위 안이에요';
    return '추정 ' + kindLabel + '보다 낮아요';
  }

  /** 카드 하나에 쓰인 출처(중복 없이, 처음 나온 순서) */
  function usedSources(a) {
    const ids = [];
    [a.quotaSources, a.competitionSources, a.selectionSources, a.estimate ? a.estimate.sources : null].forEach((list) => {
      (list || []).forEach((id) => {
        if (ids.indexOf(id) < 0) ids.push(id);
      });
    });
    return ids;
  }

  function card(a, x, meta, byId) {
    const est = a.estimate || null;
    const level = est ? J.estimateLevel(x, est) : null;
    const kindLabel = est ? (meta.kinds && meta.kinds[est.kind]) || '내신' : '';
    const links = usedSources(a).map((id) => byId[id]).filter(Boolean);
    return el('article', { class: 'academy-card', 'data-id': a.id, 'data-level': level || null }, [
      el('div', { class: 'uc-top' }, [
        el('span', { class: 'uc-name', text: a.name }),
        el('span', { class: 'uc-chips' }, [
          el('span', { class: 'chip est-chip', text: '참고 추정' }),
          level ? el('span', { class: 'chip est-level est-' + level, text: CHIP[level] }) : null,
        ]),
      ]),
      el('span', { class: 'uc-meta', text: a.region + ' · ' + a.year + ' 모집 ' + a.quota }),
      el('span', { class: 'uc-meta', text: '경쟁률 ' + a.competition }),
      est
        ? el('p', { class: 'academy-est' }, [el('span', { class: 'nowrap' }, ['내 환산값 ', el('b', { text: fmt2(x) })]), ' · ', est.text])
        : el('p', { class: 'academy-est', text: '내신 추정치를 찾지 못해 참고 판정을 하지 않아요.' }),
      level ? el('p', { class: 'academy-verdict est-' + level, text: '→ ' + verdictText(level, kindLabel) + ' (참고)' }) : null,
      est && est.caution ? el('span', { class: 'uc-note', text: '※ ' + est.caution }) : null,
      el('details', { class: 'academy-more' }, [
        el('summary', { text: '선발 방식 보기' }),
        el('ul', {}, (a.selection || []).map((s) => el('li', { text: s }))),
      ]),
      links.length
        ? el('p', { class: 'small academy-src' }, ['출처: '].concat(links.reduce((acc, s, i) => {
          if (i) acc.push(' · ');
          acc.push(el('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', text: s.publisher + ' ' + s.date }));
          return acc;
        }, [])))
        : null,
      a.link
        ? el('p', { class: 'small' }, [el('a', { href: a.link.url, target: '_blank', rel: 'noopener noreferrer', text: a.link.label + ' (공식 누리집)' })])
        : null,
    ]);
  }

  /**
   * @param section 카드를 그릴 영역
   * @param info    academies.json (없으면 영역을 숨긴다)
   * @param x       내 판정값 (결과 화면이 지금 판정에 쓰는 9등급 환산값)
   */
  function render(section, info, x) {
    if (!section) return;
    const list = info && Array.isArray(info.academies) ? info.academies : [];
    if (!list.length) {
      section.hidden = true;
      setChildren(section, []);
      return;
    }
    const meta = info.meta || {};
    const byId = {};
    (info.sources || []).forEach((s) => {
      byId[s.id] = s;
    });
    section.hidden = false;
    setChildren(section, [
      el('h3', { id: 'academy-title', text: '사관학교 (참고 · 비공식 추정)' }),
      meta.notice ? el('p', { class: 'small academy-notice', text: meta.notice }) : null,
      el('div', { class: 'academy-list' }, list.map((a) => card(a, x, meta, byId))),
      meta.scale ? el('p', { class: 'small muted', text: meta.scale + ' 학과 선택·필터와 상관없이 보여 줘요.' }) : null,
    ]);
  }

  GC.academyUI = { render: render };
})(window);
