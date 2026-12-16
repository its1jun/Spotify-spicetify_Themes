// ------------------------------------------------------------
// 70 가사 줄 상태 표시
//    가사 줄의 클래스가 바뀌는 순간 지난/현재/다음 줄에 data-lyric-state 속성을 붙인다.
//    클래스 이름(해시)은 쓰지 않고, 상태 클래스 덩어리가 지난 → 현재 → 다음 순서로
//    위에서 아래로 이어지는 구조를 보고 역할을 알아낸다. (90-lyrics.css 에서 이 속성으로 꾸밈)
//    현재 줄이 바뀌면 72-lyrics-scroll.js 에 위치 맞춤을 맡긴다.
//
//    가사 목록은 주기적으로 찾지 않고, 목록이 나타날 만한 이벤트(곡 변경, 페이지 이동, 버튼 클릭) 뒤에만 찾는다.
//    가사는 화면이 바뀐 뒤 늦게 도착할 수 있어, 이벤트 뒤 몇 초 동안만 몇 번 더 찾아본다.
//    (이벤트로 알 수 없는 경우를 위해 아주 느린 안전망만 남긴다)
// ------------------------------------------------------------
window.__theme.run('70-lyrics-state', function (theme) {
  'use strict';
  const { waitFor, rafOnce, SEL, every } = theme;

  const CONFIG = {
    attrName: 'data-lyric-state',
    findMinGapMs: 250, // 가사 목록을 다시 찾는 최소 간격 (찾기는 무거워서 너무 자주 하지 않음)
    burstMs: [400, 1200, 3000], // 곡 변경·페이지 이동 뒤 목록을 다시 찾아보는 시각 (가사가 늦게 도착하는 경우)
    clickBurstMs: [500, 1500], // 버튼 클릭 뒤 (자주 일어나므로 횟수를 줄임)
    safetyPollMs: 15000, // 이벤트로 알 수 없는 경우를 위한 아주 느린 안전망 (0 이면 끔)
    minLines: 8, // 이보다 줄이 적은 요소는 가사 목록으로 보지 않음
    baseShare: 0.8, // 줄 중 이 비율 이상이 공유하는 클래스를 공통 클래스로 봄
    maxLearnedRoles: 200, // 기억해 둔 클래스가 이 개수를 넘으면 비우고 다시 배움
  };

  const learnedRoles = {}; // 3덩어리로 확정된 "클래스 → 역할" 기억
  let cachedList = null;
  let cachedBase = null;
  let listObserver = null; // 가사 목록 안의 변화를 지켜보는 관찰자
  let findTimer = null;
  let lastFindAt = 0;

  let lastCurrent = null; // 마지막으로 위치를 맞추도록 넘긴 현재 줄

  // main 안에서 줄이 가장 많고 대부분 같은 클래스를 공유하는 요소를 가사 목록으로 판단한다
  function findLyricsList() {
    let best = null;
    document.querySelectorAll(SEL.lyricsScanRoot).forEach((el) => {
      // 자식 수를 먼저 확인해서, 대부분의 div는 배열을 만들지 않고 바로 건너뜀
      if (el.childElementCount < CONFIG.minLines) return;
      if (best && el.childElementCount <= best.list.childElementCount) return;
      const kids = [...el.children];
      const freq = {};
      kids.forEach((kid) => kid.classList.forEach((cls) => { freq[cls] = (freq[cls] || 0) + 1; }));
      const base = Object.keys(freq).find((cls) => freq[cls] >= kids.length * CONFIG.baseShare);
      if (!base) return;
      best = { list: el, base };
    });
    return best;
  }

  // 줄들을 상태 클래스 덩어리로 묶고, 덩어리 순서로 지난/현재/다음 역할을 정한다 (못 정하면 roles = null)
  function resolveRoles(lines, base) {
    const classIdx = {};
    lines.forEach((line, i) => line.classList.forEach((cls) => {
      if (cls !== base) (classIdx[cls] = classIdx[cls] || []).push(i);
    }));
    // 한 덩어리로 이어진 클래스만 상태 클래스로 본다 (빈 줄 표시처럼 흩어진 클래스는 제외)
    const stateClasses = new Set(Object.keys(classIdx).filter((cls) => {
      const idx = classIdx[cls];
      return idx[idx.length - 1] - idx[0] + 1 === idx.length;
    }));
    const keys = lines.map((line) => {
      // 줄이 가진 상태 클래스 중 가장 많은 줄에 쓰인 것을 고른다
      let pick = '';
      line.classList.forEach((cls) => {
        if (!stateClasses.has(cls)) return;
        if (!pick || classIdx[cls].length > classIdx[pick].length) pick = cls;
      });
      return pick;
    });
    const runs = [];
    keys.forEach((key, i) => {
      if (!key) return;
      const last = runs[runs.length - 1];
      if (last && last.key === key) last.end = i;
      else runs.push({ key, start: i, end: i });
    });

    const nextRole = { past: 'current', current: 'upcoming' };
    const prevRole = { current: 'past', upcoming: 'current' };
    const len = runs.map((run) => run.end - run.start + 1);
    let roles = null;
    if (runs.length === 3) {
      roles = ['past', 'current', 'upcoming'];
      // 곡마다 새 클래스가 쌓이지 않도록 너무 많아지면 비운다
      if (Object.keys(learnedRoles).length > CONFIG.maxLearnedRoles) {
        Object.keys(learnedRoles).forEach((key) => delete learnedRoles[key]);
      }
      runs.forEach((run, i) => { learnedRoles[run.key] = roles[i]; });
    } else if (runs.length === 2) {
      const known = runs.map((run) => learnedRoles[run.key]);
      if (known[0] && nextRole[known[0]]) roles = [known[0], nextRole[known[0]]];
      else if (known[1] && prevRole[known[1]]) roles = [prevRole[known[1]], known[1]];
      else if (len[0] === 1) roles = ['current', 'upcoming']; // 노래 시작 쪽
      else if (len[1] === 1) roles = ['past', 'current']; // 노래 끝 쪽
    } else if (runs.length === 1 && learnedRoles[runs[0].key]) {
      roles = [learnedRoles[runs[0].key]];
    }
    return { runs, roles };
  }

  // 가사 목록 안의 변화(클래스 변경, 줄 교체)를 지켜보기 시작한다
  function watchList(list) {
    if (listObserver) listObserver.disconnect();
    listObserver = new MutationObserver(schedule);
    listObserver.observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }

  // 현재 가사 목록을 잊고 관찰을 멈춘다 (다음 변화 때 다시 찾음)
  function forgetList() {
    cachedList = null;
    lastCurrent = null;
    if (theme.lyricsScroll) theme.lyricsScroll.release();
    if (listObserver) {
      listObserver.disconnect();
      listObserver = null;
    }
  }

  // 목록을 확인하고 줄마다 속성을 맞춘다 (값이 같으면 건드리지 않음). 현재 줄이 바뀌면 위치도 맞춘다
  function apply() {
    let isFresh = false; // 방금 가사 목록을 찾았는지 (처음 열 때는 애니메이션 없이 바로 이동)
    if (!cachedList || !cachedList.isConnected) {
      forgetList();
      const wait = CONFIG.findMinGapMs - (performance.now() - lastFindAt);
      if (wait > 0) {
        // 방금 찾았으면 간격이 지난 뒤 한 번 더 시도
        if (!findTimer) findTimer = setTimeout(() => { findTimer = null; schedule(); }, wait);
        return;
      }
      lastFindAt = performance.now();
      const found = findLyricsList();
      if (!found) return;
      cachedList = found.list;
      cachedBase = found.base;
      watchList(cachedList);
      isFresh = true;
    }
    const lines = [...cachedList.children].filter((el) => el.classList.contains(cachedBase));
    const { runs, roles } = resolveRoles(lines, cachedBase);
    if (!roles) {
      forgetList(); // 가사 목록이 아니거나 판단 불가 → 다음 변화 때 다시 찾음
      return;
    }
    // 판별까지 성공한 뒤에만 남은 재시도를 취소한다 (실패하면 재시도가 다시 찾아야 함)
    if (isFresh) retryTimers.forEach(clearTimeout);
    // 이번 판별에서 어느 덩어리에도 속하지 않는 줄의 이전 상태는 지운다
    lines.forEach((line, n) => {
      if (!runs.some((run) => n >= run.start && n <= run.end)) line.removeAttribute(CONFIG.attrName);
    });
    let current = null;
    runs.forEach((run, i) => {
      if (roles[i] === 'current') current = lines[run.start];
      for (let n = run.start; n <= run.end; n++) {
        if (lines[n].getAttribute(CONFIG.attrName) !== roles[i]) lines[n].setAttribute(CONFIG.attrName, roles[i]);
      }
    });
    if (current && current !== lastCurrent) {
      lastCurrent = current;
      if (theme.lyricsScroll) theme.lyricsScroll.alignTo(cachedList, current, isFresh);
    }
  }

  // 한 프레임에 한 번만 apply 하도록 모은다
  const schedule = rafOnce(apply);

  // 이벤트 뒤에 바로 한 번 찾고, 가사가 늦게 도착할 때를 위해 정해진 시각에 몇 번 더 찾아본다.
  // (이미 목록을 찾았으면 다시 찾지 않는다. 새 이벤트가 오면 이전 재시도는 취소한다)
  let retryTimers = [];
  function retryAfter(delays) {
    schedule();
    retryTimers.forEach(clearTimeout);
    retryTimers = delays.map((ms) =>
      setTimeout(() => {
        if (!(cachedList && cachedList.isConnected)) schedule();
      }, ms)
    );
  }

  waitFor(() => document.body, 100).then(schedule);
  theme.onRouteSettled(() => retryAfter(CONFIG.burstMs));
  theme.onSongChange(() => retryAfter(CONFIG.burstMs));
  theme.onButtonClick(() => retryAfter(CONFIG.clickBurstMs));

  // 안전망: 이벤트로 알 수 없는 경우(단축키로 가사를 여는 등)를 위해 아주 가끔만 확인한다.
  // 목록이 이미 있으면 아무것도 하지 않는다. (창이 숨겨진 동안은 멈춘다)
  if (CONFIG.safetyPollMs > 0) {
    every(CONFIG.safetyPollMs, () => {
      if (!(cachedList && cachedList.isConnected)) schedule();
    });
  }
});
