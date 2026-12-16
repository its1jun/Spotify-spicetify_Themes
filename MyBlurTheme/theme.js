/* ==== 00-banner.js ==== */
// ============================================================
// theme.js — Spotify(Spicetify) 투명 테마 스크립트
//
// ※ 자동 생성 파일입니다. 직접 고치지 말고 src/js/*.js 를 수정한 뒤
//   build.bat 으로 다시 만드세요. build.bat 은 파일을 "이름순"으로 그대로 이어 붙일 뿐이라
//   (감싸기 없음, 문법 검사는 Node.js 가 있을 때만) 아래 규칙으로 각 파일이 스스로를 보호합니다.
//
// 구조 규칙
//   - 00-helpers.js 가 window.__theme 하나만 전역에 만든다. (그 밖의 전역 이름은 만들지 않는다)
//     공용 도구는 같은 theme 객체에 붙고, 목록은 각 도구 파일(00, 02, 04, 06)의 머리말에 있다.
//     변화는 주기 확인보다 이벤트로 알아채고(04-events.js), 반복 작업이 꼭 필요하면 setInterval 대신
//     theme.every 를 쓴다. (이벤트로 알 수 없는 경우의 느린 안전망 용도. 창이 숨겨진 동안 멈춘다)
//   - 모듈끼리는 theme 에 붙은 것으로만 주고받는다. (예: theme.artwork.onReady, theme.lyricsScroll)
//     한쪽 모듈이 실패해도 상대는 있는지 확인하고 쓰므로 계속 동작한다.
//   - 나머지 파일은 모두 아래 모양이다. 이름이 겹치지 않고, strict 모드이고,
//     한 모듈이 실패해도 콘솔에 경고만 남기고 나머지는 계속 실행된다.
//         window.__theme.run('이름', function (theme) {
//           'use strict';
//           const { SEL, rafOnce } = theme;   // 필요한 공용 도구만 꺼내 쓴다
//           ...
//         });
//   - 파일 번호는 반드시 두 자리로 쓴다. (이름순 정렬이라 100 이 20 보다 앞에 오기 때문)
//
// user.css와 이름으로 연결되는 항목 (한쪽만 바꾸면 깨짐)
//   #custom-loading-screen, .custom-loading-logo, .fade-out, --custom-loading-image
//   #blur-bg-layer, .blur-bg-img, --blur-img, --text-bright-accent, data-accent-anim
//   #custom-wc, html.custom-wc-active
//   #custom-header-clone, .is-on, --custom-mask-cut
//   --custom-mask-strength
//   data-lyric-state (past / current / upcoming)
//   custom-pip-*, pip-btn* (PiP 창 스타일은 85-pip-css.js 안에 있음)
//
// 구성 (파일 이름과 같은 순서)
//   00 이 설명 / 핵심 도구 (window.__theme)
//   02 DOM 도구
//   04 이벤트·반복 작업·알림 도구
//   06 이미지 주소 도구
//   10 로딩 화면
//   20 시작할 때 홈으로 이동
//   30 배경 이미지 (아트워크 불러오기 + 블러 배경 층 + 크로스페이드)
//   32 강조색 (아트워크 대표색 추출)
//   35 음량 5% 단위 (휠·방향키·드래그)
//   40 커스텀 창 컨트롤
//   50 고정 헤더 복사본
//   60 탑바 제목 투명도 → 마스크 세기
//   70 가사 줄 상태 표시
//   72 가사 현재 줄 위치 맞춤
//   80 우측 패널 이미지 주소 보정
//   85 PiP 창 전용 스타일 (문자열)
//   90 미니 플레이어(PiP) 버튼
// ============================================================

/* ==== 00-helpers.js ==== */
// ------------------------------------------------------------
// 00 핵심 도구 (모든 모듈이 공유한다)
//   이 파일은 전체가 하나의 IIFE 안에 있고, 전역에는 window.__theme 하나만 만든다.
//   다른 모듈은 theme 객체로 아래 도구를 받아 쓴다. (window.__theme.run 참고)
//
//   theme.waitFor / whenSpicetify / rafOnce   기본 도구
//   theme.SEL                          깨지기 쉬운 선택자 모음 (스포티파이 업데이트 때 여기만 고친다)
//   theme.run(name, fn)                모듈 실행기: fn(theme) 을 try/catch 로 실행해 실패를 격리
//
//   나머지 공용 도구는 파일을 나눠 두었고 같은 theme 객체에 붙는다. 목록은 각 파일 머리말에 있다. (여기에 다시 적지 않는다)
//     02-dom.js (DOM), 04-events.js (이벤트·반복 작업·알림), 06-image.js (이미지 주소)
// ------------------------------------------------------------

(function () {
  'use strict';

  const theme = (window.__theme = window.__theme || {});

  /**
   * test()가 참 같은 값을 돌려줄 때까지 intervalMs마다 확인한다. (첫 확인은 즉시)
   * 성공하면 그 값으로, timeoutMs가 지나면 null로 resolve된다. 생략하면 무한 대기.
   */
  function waitFor(test, intervalMs, timeoutMs = Infinity) {
    return new Promise((resolve) => {
      const started = Date.now();
      const check = () => {
        let result = null;
        try {
          result = test();
        } catch (e) {
          // 아직 준비되지 않음 (Spicetify 객체가 없는 등) → 다음 확인으로
        }
        if (result) return resolve(result);
        if (Date.now() - started > timeoutMs) return resolve(null);
        setTimeout(check, intervalMs);
      };
      check();
    });
  }

  // Spicetify 준비를 기다리는 기본 제한 시간. 스포티파이 업데이트로 API 가 바뀌어 영영 준비되지 않아도
  // 100~300ms 간격의 확인이 끝없이 이어지지 않게 한다.
  const SPICETIFY_WAIT_MS = 120000;

  /**
   * window.Spicetify가 생기고 check(Spicetify)가 참을 돌려줄 때까지 기다린다. (check 생략 가능)
   * 제한 시간 안에 준비되지 않으면 콘솔에 한 번 경고하고 확인을 멈춘다. 이때 반환한 Promise 는 끝내 resolve 되지 않으므로
   * 뒤따르는 .then(...) 코드는 준비되지 않은 상태에서 실행되지 않는다.
   */
  function whenSpicetify(check, intervalMs = 100, timeoutMs = SPICETIFY_WAIT_MS) {
    return waitFor(() => window.Spicetify && (!check || check(window.Spicetify)), intervalMs, timeoutMs).then((result) => {
      if (result) return result;
      const what = check ? String(check).replace(/\s+/g, ' ').slice(0, 100) : 'window.Spicetify';
      console.warn('[theme] Spicetify 가 ' + Math.round(timeoutMs / 1000) + '초 안에 준비되지 않아 기다리기를 멈췄습니다. 조건: ' + what +
        ' (스포티파이 업데이트로 API 가 바뀌었는지 확인하세요)');
      return new Promise(() => {});
    });
  }

  /** fn을 한 프레임에 최대 한 번만 실행하도록 모아 주는 함수를 돌려준다. */
  function rafOnce(fn) {
    let queued = false;
    return () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        fn();
      });
    };
  }

  // 스포티파이 화면 구조에 의존하는 선택자는 전부 여기에 둔다.
  const SEL = Object.freeze({
    mainView: '.Root__main-view',
    navBar: '.Root__nav-bar',
    scrollNode: '.main-view-container__scroll-node',
    scrollViewport: '[data-overlayscrollbars-viewport]',
    trackListHeader: '.main-trackList-trackListHeader',
    // 주의: e-10860-text 는 스포티파이가 만드는 해시형 클래스라 업데이트 때 바뀔 수 있음
    topbarTitle: '.main-topBar-container .e-10860-text.encore-text-title-small',
    // aria-label은 UI 언어에 따라 달라질 수 있어, 언어와 무관한 클래스를 대체 후보로 둔다
    nowPlayingPanel: 'aside[aria-label="Now playing view"], .main-nowPlayingView-mainWrapper',
    pipToggle: 'button[data-testid="pip-toggle-button"]',
    volumeBar: '.main-nowPlayingBar-volumeBar, .volume-bar, [data-testid="volume-bar"]',
    volumeTrack: '.progress-bar', // 볼륨바 안의 실제 슬라이더
    lyricsScanRoot: 'main div',
    loadingContent: [
      '.main-trackList-trackList',
      '.main-card-card',
      '.main-entityHeader-container',
      '.main-home-homeHeader',
      '.main-gridContainer-gridContainer',
    ].join(', '),
  });

  // ---- 다른 모듈에 내보내기 ----
  theme.waitFor = waitFor;
  theme.whenSpicetify = whenSpicetify;
  theme.rafOnce = rafOnce;
  theme.SEL = SEL;

  // 모듈 실행기: 한 모듈이 던지는 오류가 다른 모듈을 막지 않도록 격리한다.
  theme.run = function run(name, fn) {
    try {
      fn(theme);
    } catch (e) {
      console.warn('[theme] 모듈 실행 실패:', name, e);
    }
  };
})();

/* ==== 02-dom.js ==== */
// ------------------------------------------------------------
// 02 DOM 도구
//   theme.query(sel)                   캐시되는 querySelector (끊어진 요소는 다시 찾음)
//   theme.vars.set / remove / refresh  CSS 변수를 메인 뷰에 쓴다
//                                      (루트에 쓰면 상속 때문에 문서 전체가 재계산 대상이 됨)
// ------------------------------------------------------------
window.__theme.run('02-dom', function (theme) {
  'use strict';
  const { SEL } = theme;

  // ---- 캐시되는 querySelector ----
  theme.query = (function () {
    const cache = new Map();
    return (selector) => {
      const hit = cache.get(selector);
      if (hit && hit.isConnected) return hit;
      const found = document.querySelector(selector);
      if (found) cache.set(selector, found);
      else cache.delete(selector);
      return found;
    };
  })();

  // ---- CSS 변수를 메인 뷰에 쓰기 ----
  // 커스텀 속성은 상속되므로 루트에 쓰면 값이 바뀔 때마다 문서 전체가 스타일 재계산 대상이 된다.
  // 이 변수들은 메인 뷰 안에서만 쓰이므로 메인 뷰에 쓴다. (메인 뷰가 아직 없으면 루트에 임시로 쓰고 옮긴다)
  theme.vars = (function () {
    const values = new Map();
    let target = null;

    function resolve() {
      if (target && target.isConnected && target !== document.documentElement) return target;
      const next = theme.query(SEL.mainView) || document.documentElement;
      if (next === target) return target;
      const previous = target;
      target = next;
      if (previous && previous.isConnected) values.forEach((_, name) => previous.style.removeProperty(name));
      values.forEach((value, name) => target.style.setProperty(name, value));
      return target;
    }

    return {
      set(name, value) {
        values.set(name, String(value));
        resolve().style.setProperty(name, String(value));
      },
      remove(name) {
        values.delete(name);
        resolve().style.removeProperty(name);
      },
      /** 메인 뷰가 새로 만들어졌다면 기억해 둔 값을 다시 써 준다. */
      refresh() {
        resolve();
      },
    };
  })();
});

/* ==== 04-events.js ==== */
// ------------------------------------------------------------
// 04 이벤트와 반복 작업 도구
//   theme.createEmitter(label)    구독자 목록 + 예외 격리 알림 { add(fn), emit(...args) }. 아래 on… 도구들이 모두 이것으로 만들어졌다
//   theme.every(ms, fn)           반복 작업. 창이 숨겨지면 멈추고, 돌아오면 한 번 실행한 뒤 다시 시작한다.
//                                 ms 자리에 함수를 넣으면 매번 그 함수가 돌려주는 간격을 쓴다.
//   theme.onScroll(run, opts)     document 스크롤 리스너 하나를 모두가 공유. { mainViewOnly: true } 면 메인 뷰 안만
//   theme.isInMainView(el)        메인 뷰 안의 요소인가
//   theme.onRouteChange(fn)       페이지 이동 알림 (History.listen, 없으면 느린 폴링)
//   theme.onRouteSettled(fn)      이동 직후 화면이 그려지는 동안 몇 번 더 알림 (모든 구독자가 타이머를 같이 씀)
//   theme.onVisible(fn)           창이 다시 보일 때 (숨겨진 동안 놓친 것을 한 번 확인하는 용도)
//   theme.onButtonClick(fn)       버튼/링크를 눌렀을 때 (패널을 여는 조작 뒤 화면이 바뀌는 것을 알아채는 용도)
//   theme.onSongChange(fn)        곡이 바뀔 때 ('songchange'). Spicetify 연결은 하나만 만들어 모두에게 나눠 준다
//   theme.onPlayPause(fn)         재생/일시정지가 바뀔 때 ('onplaypause')
// ------------------------------------------------------------
window.__theme.run('04-events', function (theme) {
  'use strict';
  const { SEL, whenSpicetify } = theme;

  // ---- 반복 작업 ----
  // setInterval 은 창이 숨겨져도 계속 돈다. Spotify 는 최소화된 채 오래 켜 두는 경우가 많아서,
  // 숨겨진 동안은 타이머를 아예 멈추고(깨어나는 횟수 0) 돌아오면 한 번 실행해 그 사이의 변화를 따라잡는다.
  // (브라우저가 숨김 상태를 알리지 않으면 예전처럼 계속 돈다)
  theme.every = (function () {
    const tasks = [];

    function fire(task) {
      try {
        task.fn();
      } catch (e) {
        console.warn('[theme] 반복 작업 오류:', e);
      }
    }

    function arm(task) {
      if (task.timer || document.hidden) return;
      const ms = typeof task.interval === 'function' ? task.interval() : task.interval;
      task.timer = setTimeout(() => {
        task.timer = 0;
        fire(task);
        arm(task);
      }, ms);
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        tasks.forEach((task) => {
          clearTimeout(task.timer);
          task.timer = 0;
        });
        return;
      }
      tasks.forEach((task) => {
        fire(task);
        arm(task);
      });
    });

    return (interval, fn) => {
      const task = { interval, fn, timer: 0 };
      tasks.push(task);
      arm(task);
    };
  })();

  // ---- 스크롤 리스너 공유 ----
  // scroll 이벤트는 버블링되지 않아 캡처로 받아야 한다. 모듈마다 따로 달지 않고 하나만 단다.
  theme.isInMainView = (el) => {
    const main = theme.query(SEL.mainView);
    return !!main && main.contains(el);
  };

  theme.onScroll = (function () {
    const subscribers = [];
    let attached = false;

    function attach() {
      if (attached) return;
      attached = true;
      document.addEventListener(
        'scroll',
        (event) => {
          const target = event.target;
          if (!target || target.nodeType !== 1) return;
          let inMain; // 메인 뷰 안인지는 이벤트 하나당 한 번만 계산한다
          for (const sub of subscribers) {
            if (sub.mainViewOnly) {
              if (inMain === undefined) inMain = theme.isInMainView(target);
              if (!inMain) continue;
            }
            sub.run();
          }
        },
        { capture: true, passive: true }
      );
    }

    return (run, options) => {
      subscribers.push({ run, mainViewOnly: !!(options && options.mainViewOnly) });
      attach();
    };
  })();

  // ---- 알림 도구 ----
  // createEmitter(label)             구독자 목록 + 예외 격리 알림. 한 구독자가 던져도 나머지는 계속 알림을 받는다.
  // createSubscription(label, attach) 구독 함수를 돌려준다. 첫 구독자가 생길 때 한 번만 attach(emit) 으로 이벤트 원본에 연결한다.
  function createEmitter(label) {
    const subscribers = [];
    return {
      add(fn) {
        subscribers.push(fn);
      },
      emit(...args) {
        subscribers.forEach((sub) => {
          try {
            sub(...args);
          } catch (e) {
            console.warn('[theme] ' + label + ' 오류:', e);
          }
        });
      },
    };
  }

  function createSubscription(label, attach) {
    const emitter = createEmitter(label);
    let started = false;
    return (fn) => {
      emitter.add(fn);
      if (started) return;
      started = true;
      attach(emitter.emit);
    };
  }

  theme.createEmitter = createEmitter;

  // ---- 페이지 이동 알림 ----
  theme.onRouteChange = (function () {
    let lastPath = '';
    const currentPath = () => {
      const loc = Spicetify.Platform.History.location;
      return loc.pathname + (loc.search || '');
    };

    return createSubscription('이동 알림', (emit) => {
      const notifyIfChanged = () => {
        const path = currentPath();
        if (path === lastPath) return;
        lastPath = path;
        emit();
      };
      whenSpicetify((S) => S.Platform && S.Platform.History && S.Platform.History.location).then(() => {
        lastPath = currentPath();
        const history = Spicetify.Platform.History;
        if (typeof history.listen === 'function') history.listen(notifyIfChanged);
        else theme.every(500, notifyIfChanged); // listen이 없는 버전을 위한 대체 수단
      });
    });
  })();

  // 이동 직후에는 새 화면이 몇 단계에 걸쳐 그려지므로, 한 번 알리고 잠시 뒤에 몇 번 더 알린다.
  // 구독자가 몇 개든 타이머는 이동 한 번에 4개만 만들고, 연달아 이동하면 이전 이동의 남은 타이머는 취소한다.
  theme.onRouteSettled = (function () {
    const DELAYS_MS = [0, 150, 500, 1200];
    let timers = [];

    return createSubscription('이동 후 알림', (emit) => {
      theme.onRouteChange(() => {
        timers.forEach(clearTimeout);
        timers = DELAYS_MS.map((delay) => setTimeout(emit, delay));
      });
    });
  })();

  // ---- 창이 다시 보일 때 ----
  theme.onVisible = createSubscription('창 표시 알림', (emit) => {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) emit();
    });
  });

  // ---- 버튼 클릭 ----
  // 클릭 리스너를 하나만 달고, 버튼/링크 안에서 일어난 클릭만 구독자에게 알린다. (클릭이 있을 때만 closest 한 번)
  const BUTTON_SELECTOR = 'button, a, [role="button"]';
  theme.onButtonClick = createSubscription('버튼 클릭 알림', (emit) => {
    document.addEventListener(
      'click',
      (event) => {
        const target = event.target;
        if (!target || !target.closest || !target.closest(BUTTON_SELECTOR)) return;
        emit(event);
      },
      { capture: true, passive: true }
    );
  });

  // ---- 플레이어 이벤트 ----
  // 모듈마다 whenSpicetify 로 기다렸다가 따로 연결하지 않도록, 이벤트마다 연결을 하나만 만들어 구독자에게 나눠 준다.
  // (PiP 창처럼 창이 닫힐 때 연결을 풀어야 하는 곳은 직접 연결한다)
  function playerEvent(name) {
    return createSubscription('플레이어 이벤트(' + name + ')', (emit) => {
      whenSpicetify((S) => S.Player && S.Player.addEventListener).then(() => {
        Spicetify.Player.addEventListener(name, emit);
      });
    });
  }

  theme.onSongChange = playerEvent('songchange');
  theme.onPlayPause = playerEvent('onplaypause');
});

/* ==== 06-image.js ==== */
// ------------------------------------------------------------
// 06 이미지 주소 도구
//   theme.image.resolve(raw)     'spotify:image:<id>' 는 https://i.scdn.co/image/<id> 로 바꾸고,
//                                http(s) 주소는 그대로 돌려준다. 쓸 수 없는 값이면 ''
//   theme.image.toMedium(url)    앨범 커버 640px 주소를 300px 주소로 바꾼다. (앨범 커버 형식이 아니면 그대로)
//   (30 배경 이미지, 80 우측 패널 이미지가 함께 쓴다. 주소 규칙은 여기에만 둔다)
// ------------------------------------------------------------
window.__theme.run('06-image', function (theme) {
  'use strict';

  const BASE_URL = 'https://i.scdn.co/image/';
  const URI_PREFIX = 'spotify:image:';
  // 앨범 커버 주소의 크기 식별자: b273 = 640px, 1e02 = 300px
  const ALBUM_LARGE_PREFIX = BASE_URL + 'ab67616d0000b273';
  const ALBUM_MEDIUM_PREFIX = BASE_URL + 'ab67616d00001e02';

  function resolve(raw) {
    if (!raw) return '';
    if (raw.indexOf(URI_PREFIX) === 0) return BASE_URL + raw.slice(URI_PREFIX.length);
    return /^https?:\/\//.test(raw) ? raw : '';
  }

  function toMedium(url) {
    return url.indexOf(ALBUM_LARGE_PREFIX) === 0
      ? ALBUM_MEDIUM_PREFIX + url.slice(ALBUM_LARGE_PREFIX.length)
      : url;
  }

  theme.image = { resolve, toMedium };
});

/* ==== 10-loading-screen.js ==== */
// ------------------------------------------------------------
// 10 로딩 화면
//    앱이 뜨는 동안 로고 화면으로 덮고, 메인 UI가 준비되면 페이드아웃한다.
// ------------------------------------------------------------
window.__theme.run('10-loading-screen', function (theme) {
  'use strict';
  const { waitFor, SEL } = theme;

  const CONFIG = {
    screenId: 'custom-loading-screen',
    logoClass: 'custom-loading-logo',
    fadeClass: 'fade-out',
    imageVar: '--custom-loading-image',
    uiReadyPollMs: 100,
    hideDelayMs: 500, // UI가 준비된 뒤 이 시간만큼 더 보여 주고 숨김
    timeoutMs: 10000, // UI가 끝내 준비되지 않아도 이 시간이 지나면 숨김
    removeFallbackMs: 1000, // 페이드가 끝났어야 할 시간(0.5s)보다 넉넉히 길게
  };

  function hide() {
    const screen = document.getElementById(CONFIG.screenId);
    if (!screen || screen.classList.contains(CONFIG.fadeClass)) return;

    // 시작 상태(opacity 1)를 먼저 확정해야 CSS 전환이 건너뛰어지지 않는다
    void screen.offsetWidth;
    screen.classList.add(CONFIG.fadeClass);

    // 로딩 화면 자신의 opacity 전환이 끝났을 때만 제거한다. (자식·다른 속성의 transitionend 로 일찍 지워지는 것 방지)
    const remove = () => screen.remove(); // 이미 지워졌으면 아무 일도 하지 않는다
    screen.addEventListener('transitionend', (event) => {
      if (event.target === screen && event.propertyName === 'opacity') remove();
    });
    setTimeout(remove, CONFIG.removeFallbackMs); // transitionend가 안 오는 경우(창 최소화 등)의 안전망
  }

  // 다른 곳(콘솔, 다른 스크립트)에서도 직접 숨길 수 있게 공개
  theme.hideLoadingScreen = hide;
  window.hideLoadingScreen = hide; // 예전 이름도 유지

  function isUiReady() {
    // 앞 조건이 거짓이면 뒤의 검색(과 레이아웃 계산)은 하지 않는다
    const mainView = document.querySelector(SEL.mainView);
    if (!mainView || !document.querySelector(SEL.navBar)) return false;
    if (mainView.clientHeight <= 100) return false;
    return !!document.querySelector(SEL.loadingContent);
  }

  // 로딩 화면 요소에 정의된 CSS 변수의 url("...")에서 주소만 꺼낸다
  // (변수는 #custom-loading-screen 에만 있어서, 긴 base64 값이 다른 모든 요소로 상속되지 않는다)
  function readLogoUrl(screen) {
    const raw = getComputedStyle(screen).getPropertyValue(CONFIG.imageVar).trim();
    return raw.replace(/^url\(["']?/, '').replace(/["']?\)$/, '');
  }

  function create() {
    if (document.getElementById(CONFIG.screenId)) return;

    const screen = document.createElement('div');
    screen.id = CONFIG.screenId;

    document.body.appendChild(screen); // 변수를 읽으려면 먼저 문서에 붙어 있어야 한다

    const logo = document.createElement('img');
    logo.className = CONFIG.logoClass;
    logo.src = readLogoUrl(screen);
    screen.appendChild(logo);

    waitFor(isUiReady, CONFIG.uiReadyPollMs, CONFIG.timeoutMs).then((ready) => {
      if (ready) setTimeout(hide, CONFIG.hideDelayMs);
      else hide();
    });
  }

  function whenBodyReady(callback) {
    if (document.body) return callback();
    const observer = new MutationObserver(() => {
      if (!document.body) return;
      observer.disconnect();
      callback();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  whenBodyReady(create);
});

/* ==== 20-start-at-home.js ==== */
// ------------------------------------------------------------
// 20 시작할 때 홈으로 이동 (앱 시작 시 한 번만)
//    replace를 써서 뒤로가기 기록에 이전 페이지가 남지 않게 한다.
// ------------------------------------------------------------
window.__theme.run('20-start-at-home', function (theme) {
  'use strict';
  const { waitFor } = theme;

  const CONFIG = { homePath: '/', pollMs: 100, timeoutMs: 15000 };

  function getHistory() {
    const history = window.Spicetify && Spicetify.Platform && Spicetify.Platform.History;
    return history && history.location && typeof history.replace === 'function' ? history : null;
  }

  waitFor(getHistory, CONFIG.pollMs, CONFIG.timeoutMs).then((history) => {
    if (history && history.location.pathname !== CONFIG.homePath) {
      history.replace(CONFIG.homePath);
    }
  });
});

/* ==== 30-artwork-theme.js ==== */
// ------------------------------------------------------------
// 30 배경 이미지 (아트워크 불러오기 + 블러 배경 층)
//    재생 중인 곡의 아트워크를 한 번 불러와 (a) 블러 배경 이미지로 쓰고, (b) 준비됐다고 알린다.
//    강조색 추출은 이 알림을 받는 32-accent.js 가 맡는다. (theme.artwork.onReady)
//    이미지를 먼저 불러와 디코딩을 마친 뒤에 배경을 바꾸므로, 큰 이미지가 늦게 도착해 배경이 툭 튀어나오지 않는다.
//    블러 배경과 대표색에는 300px 이미지로 충분하므로 앨범 커버 주소는 640px 대신 300px 변형을 쓴다.
//    (300px 가 없으면 원래 주소로 한 번 더 시도한다)
//
//    곡이 바뀌면 새 이미지 층(.blur-bg-img)을 위에 얹고 투명도 0 → 1 로 서서히 나타나게 한다.
//    다 나타나면 그 아래 층을 지운다. 곡을 빠르게 넘기면 층이 잠깐 여러 장 쌓이지만 가장 위 층이
//    끝나는 순간 정리된다. (첫 이미지는 애니메이션 없이 바로 보인다)
//    속도는 20-variables.css 의 --blur-bg-fade-duration 으로 조절한다.
// ------------------------------------------------------------
window.__theme.run('30-artwork-theme', function (theme) {
  'use strict';
  const { waitFor, whenSpicetify } = theme;

  const CONFIG = {
    layerId: 'blur-bg-layer', // 이미지 층을 담는 래퍼
    layerClass: 'blur-bg-img', // 곡마다 하나씩 쌓이는 이미지 층
    layerVar: '--blur-img', // 이미지 층에 이미지 주소를 넣는 변수
    fadeDurationVar: '--blur-bg-fade-duration',
    fadeEasingVar: '--blur-bg-fade-easing',
    defaultFadeMs: 1000, // CSS 변수를 못 읽을 때의 기본값
    maxLayers: 3, // 곡을 아주 빠르게 넘길 때 쌓이는 층의 최대 개수 (층마다 큰 블러 레이어라 GPU 메모리를 쓴다)
    readyPollMs: 300,
    artworkRetryMs: 30000, // 시작 직후 곡 정보가 늦게 올 때 아트워크를 기다리는 최대 시간
  };

  let currentUrl = null; // 마지막으로 적용한 아트워크 URL (null = 아직 적용 전)
  const ready = theme.createEmitter('아트워크 알림'); // 아트워크가 준비되면 알려 줄 곳 (32-accent.js 등)

  // ---- 아트워크 URL ----

  // 메타데이터 후보를 순서대로 훑어 첫 번째 유효한 이미지 URL을 돌려준다
  function getArtworkUrl() {
    const data = Spicetify.Player.data;
    if (!data) return '';
    const item = data.item || data.track;
    if (!item) return '';

    const candidates = [
      item.metadata,
      item.album && item.album.images && item.album.images[0],
      item.images && item.images[0],
    ];

    for (const meta of candidates) {
      if (!meta) continue;
      const raw = meta.image_xlarge_url || meta.image_large_url || meta.image_url || meta.url || '';
      const url = theme.image.resolve(raw); // spotify:image: 주소 변환은 06-image.js
      if (url) return url;
    }
    return '';
  }
  theme.getArtworkUrl = getArtworkUrl; // PiP 등 다른 모듈과 공유

  // 아트워크가 준비됐을 때 알림을 받는다. fn(img): 이미지를 불러오지 못했으면 img 는 null
  theme.artwork = {
    onReady(fn) {
      ready.add(fn);
    },
  };

  // ---- 배경 ----

  function ensureLayer() {
    if (document.getElementById(CONFIG.layerId)) return;
    const layer = document.createElement('div');
    layer.id = CONFIG.layerId;
    document.body.appendChild(layer);
  }

  // "1000ms", "1s" 같은 CSS 시간 값을 ms 숫자로 바꾼다. 읽을 수 없으면 fallback
  function parseTimeMs(raw, fallback) {
    const m = /^\s*(-?[\d.]+)\s*(ms|s)\s*$/.exec(raw || '');
    if (!m) return fallback;
    const value = parseFloat(m[1]) * (m[2] === 's' ? 1000 : 1);
    return value >= 0 ? value : fallback;
  }

  function readFade() {
    const style = getComputedStyle(document.documentElement);
    return {
      duration: parseTimeMs(style.getPropertyValue(CONFIG.fadeDurationVar), CONFIG.defaultFadeMs),
      easing: style.getPropertyValue(CONFIG.fadeEasingVar).trim() || 'ease',
    };
  }

  // 이 층 아래에 있는 층을 모두 지운다 (이 층이 완전히 보이게 된 뒤에 부른다)
  function removeLayersBelow(layer) {
    while (layer.previousElementSibling) layer.previousElementSibling.remove();
  }

  function setBackground(url) {
    const wrapper = document.getElementById(CONFIG.layerId);
    if (!wrapper) return;

    if (!url) {
      wrapper.replaceChildren(); // 아트워크가 없으면 배경을 바로 비운다
      return;
    }

    const hadLayers = wrapper.childElementCount > 0;
    const layer = document.createElement('div');
    layer.className = CONFIG.layerClass;
    layer.style.setProperty(CONFIG.layerVar, 'url("' + url + '")');
    wrapper.appendChild(layer); // 나중에 붙인 층이 위에 온다

    // 첫 이미지, 시간이 0, 애니메이션 미지원이면 전환 없이 바로 보인다
    const { duration, easing } = readFade();
    let animation = null;
    if (hadLayers && duration > 0 && typeof layer.animate === 'function') {
      try {
        animation = layer.animate([{ opacity: 0 }, { opacity: 1 }], { duration, easing });
      } catch (e) {
        animation = null; // easing 값이 잘못된 경우 등
      }
    }
    if (!animation) {
      removeLayersBelow(layer);
      return;
    }
    animation.onfinish = () => removeLayersBelow(layer);

    // 곡을 아주 빠르게 넘겨 층이 너무 쌓이면 가장 아래부터 정리
    while (wrapper.childElementCount > CONFIG.maxLayers) wrapper.firstElementChild.remove();
  }

  // ---- 갱신 ----

  // 이미지를 불러온다. 실패(CORS, 네트워크 등)하면 null
  function loadImage(url) {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous'; // 픽셀을 읽으려면 필요
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }

  async function applyArtwork(url) {
    // 작은 이미지를 먼저 시도하고, 없으면 원래 주소로 한 번 더 시도한다
    const mediumUrl = theme.image.toMedium(url); // 앨범 커버 640px → 300px
    let usedUrl = mediumUrl;
    let img = await loadImage(mediumUrl);
    if (!img && mediumUrl !== url && url === currentUrl) {
      usedUrl = url;
      img = await loadImage(url);
    }
    if (url !== currentUrl) return; // 불러오는 사이 곡이 바뀌었으면 결과를 버린다
    if (img && typeof img.decode === 'function') {
      try {
        await img.decode();
      } catch (e) {
        // 디코딩 실패는 무시하고 그대로 진행
      }
      if (url !== currentUrl) return;
    }
    setBackground(usedUrl);

    ready.emit(img);
  }

  function update() {
    const url = getArtworkUrl();
    if (url === currentUrl) return;
    currentUrl = url;
    if (!url) {
      setBackground(''); // 아트워크가 없으면 배경만 지우고 강조색은 이전 값을 유지
      return;
    }
    applyArtwork(url);
  }

  whenSpicetify((S) => S.Player && S.Player.addEventListener && document.body, CONFIG.readyPollMs).then(() => {
    ensureLayer();
    update();
    theme.onSongChange(update);
    theme.onPlayPause(update);

    // 시작 직후에는 곡 정보가 늦게 올 수 있어, 아트워크가 잡힐 때까지 기다렸다가 한 번 더 갱신
    waitFor(getArtworkUrl, CONFIG.readyPollMs, CONFIG.artworkRetryMs).then(update);
  });
});

/* ==== 32-accent.js ==== */
// ------------------------------------------------------------
// 32 강조색
//    30-artwork-theme.js 가 아트워크 이미지를 불러오면(theme.artwork.onReady) 그 이미지의
//    대표색을 뽑아 --text-bright-accent 로 쓴다. CSS 쪽 @property 전환으로 부드럽게 이어진다.
//    속도는 20-variables.css 의 --accent-fade-duration 으로 조절한다.
//    (이미지를 못 불러왔거나 쓸 픽셀이 없으면 기본 강조색을 쓴다)
// ------------------------------------------------------------
window.__theme.run('32-accent', function (theme) {
  'use strict';

  const CONFIG = {
    accentVar: '--text-bright-accent',
    accentAnimAttr: 'data-accent-anim', // 첫 적용 뒤에 켜서 강조색 전환을 허용하는 속성
    defaultAccent: '#1ed760',

    // 대표색 추출
    sampleSize: 64, // 이 크기로 줄여서 샘플링
    brightnessMin: 40, // 너무 어둡거나 밝은 픽셀은 평균에서 제외
    brightnessMax: 220,
    lowSaturation: 0.3, // 이보다 채도가 낮으면 밝기를 키워서 칙칙함을 줄임
    lowSaturationBoost: 1.4,
  };

  let ctx = null; // 대표색 추출용 캔버스 (한 번 만들어 계속 쓴다)

  // 첫 적용은 바로, 그 뒤부터는 부드럽게 바뀌도록 한다.
  // (전환을 허용하는 속성을 다음 프레임에 켜므로 첫 값은 전환 없이 들어간다)
  function setAccent(color) {
    const root = document.documentElement;
    root.style.setProperty(CONFIG.accentVar, color);
    if (!root.hasAttribute(CONFIG.accentAnimAttr)) {
      requestAnimationFrame(() => root.setAttribute(CONFIG.accentAnimAttr, ''));
    }
  }

  function rgbToHex(r, g, b) {
    return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  // 이미지의 (너무 어둡거나 밝지 않은) 픽셀 평균색. 쓸 픽셀이 없으면 null
  function averageColor(img) {
    const size = CONFIG.sampleSize;
    if (!ctx) {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      ctx = canvas.getContext('2d', { willReadFrequently: true }); // 픽셀을 읽을 캔버스라는 힌트
    }
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(img, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;

    let r = 0, g = 0, b = 0, count = 0;
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3];
      if (alpha < 128) continue;
      const brightness = (data[i] + data[i + 1] + data[i + 2]) / 3;
      if (brightness < CONFIG.brightnessMin || brightness > CONFIG.brightnessMax) continue;
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      count++;
    }
    if (count === 0) return null;

    r = Math.round(r / count);
    g = Math.round(g / count);
    b = Math.round(b / count);

    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const saturation = max === 0 ? 0 : (max - min) / max;
    if (saturation < CONFIG.lowSaturation) {
      const boost = (v) => Math.min(255, Math.round(v * CONFIG.lowSaturationBoost));
      r = boost(r);
      g = boost(g);
      b = boost(b);
    }
    return rgbToHex(r, g, b);
  }

  // 아트워크가 준비될 때마다 (img 는 불러오지 못했으면 null)
  theme.artwork.onReady((img) => {
    let color = null;
    if (img) {
      try {
        color = averageColor(img);
      } catch (e) {
        color = null;
      }
    }
    setAccent(color || CONFIG.defaultAccent);
  });
});

/* ==== 35-volume-step.js ==== */
// ------------------------------------------------------------
// 35 음량 5% 단위
//    - 휠 / 방향키: 5% 단위로 변경 (휠은 볼륨바 요소에만 연결한다)
//    - 변화 감지는 이벤트로 한다: 음량 이벤트, 볼륨바 드래그(포인터 이벤트), 휠/키 조작 직후.
//      주기 확인은 놓친 변화를 위한 안전망이다. (음량 이벤트를 못 쓰면 예전처럼 200ms 간격)
//    - 드래그 / 클릭: 가장 가까운 5% 단위로 보정
//    - 음량 변경 시 현재 퍼센트 표시
//    - 표시 디자인은 62-volume-percent.css 에서 관리
// ------------------------------------------------------------
window.__theme.run('35-volume-step', function (theme) {
  'use strict';

  const { whenSpicetify, SEL, every } = theme;

  const CONFIG = {
    stepPercent: 5,
    wheelNotchDelta: 50,
    pollMs: 200, // 음량 이벤트를 쓸 수 없을 때의 확인 주기, 볼륨바를 드래그하는 동안의 확인 주기
    safetyPollMs: 2000, // 음량 이벤트가 있을 때 놓친 변화(다른 기기, 미디어 키)와 볼륨바 재생성을 확인하는 안전망
    settleChecksMs: [60, 250], // 조작 직후 음량이 실제로 반영된 것을 확인하는 시각
    snapTolerance: 0.3,
    badgeDuration: 850,
    keyDirections: {
      ArrowUp: 1,
      ArrowRight: 1,
      PageUp: 1,
      ArrowDown: -1,
      ArrowLeft: -1,
      PageDown: -1,
    },
  };

  const STEP = CONFIG.stepPercent;

  const getPlayer = () =>
    window.Spicetify && window.Spicetify.Player;

  const clamp = (n) =>
    Math.max(0, Math.min(100, n));

  // ---- 음량 읽기 ----
  function readVolume() {
    const P = getPlayer();

    if (!P || typeof P.getVolume !== 'function') {
      return null;
    }

    try {
      const value = P.getVolume();

      return (
        typeof value === 'number' &&
        Number.isFinite(value) &&
        value >= 0 &&
        value <= 1
      ) ? value : null;
    } catch (_) {
      return null;
    }
  }

  function percent() {
    const value = readVolume();
    return value === null ? null : value * 100;
  }

  // ---- 음량 설정 ----
  function setPercent(value) {
    const P = getPlayer();

    if (
      !P ||
      typeof P.setVolume !== 'function' ||
      !Number.isFinite(value)
    ) {
      return false;
    }

    try {
      P.setVolume(clamp(value) / 100);
      return true;
    } catch (error) {
      console.warn(
        '[theme] 35-volume-step: 음량 변경 실패',
        error
      );
      return false;
    }
  }

  // ---- 5%씩 변경 ----
  function stepBy(direction) {
    const current = percent();

    if (current === null) return;

    const units = current / STEP;

    const next = direction > 0
      ? Math.floor(units + 1e-6) + 1
      : Math.ceil(units - 1e-6) - 1;

    setPercent(next * STEP);
    settleCheck(); // 음량이 반영된 뒤 퍼센트 표시를 갱신한다
  }

  // ============================================================
  // 음량 퍼센트 표시
  // ============================================================

  let lastObservedVolume = null;
  let percentBadge = null;
  let badgeHideTimer = null;
  let missingTrackWarned = false;

  // 실제 음량 슬라이더 찾기
  // (선택자는 00-helpers.js 의 SEL 에서 관리한다. 문서 순서상 가장 바깥 볼륨바가 먼저 잡힌다)
  function findVolumeTrack() {
    const volumeRoot = theme.query(SEL.volumeBar);

    if (!volumeRoot) return null;

    if (volumeRoot.matches(SEL.volumeTrack)) {
      return volumeRoot;
    }

    return volumeRoot.querySelector(SEL.volumeTrack) || volumeRoot;
  }

  // 표시 요소 생성
  function ensurePercentBadge() {
    const track = findVolumeTrack();

    if (!track) {
      if (!missingTrackWarned) {
        console.warn(
          '[theme] 35-volume-step: 음량 표시 영역을 찾지 못했습니다.',
          SEL.volumeBar
        );
        missingTrackWarned = true;
      }
      return null;
    }

    missingTrackWarned = false;

    track.classList.add('theme-volume-percent-anchor');

    if (
      percentBadge &&
      percentBadge.parentElement === track
    ) {
      return percentBadge;
    }

    if (percentBadge) {
      percentBadge.remove();
    }

    percentBadge = document.createElement('span');
    percentBadge.className = 'theme-volume-percent-indicator';

    track.appendChild(percentBadge);

    return percentBadge;
  }

  // 퍼센트 표시 및 자동 숨김
  function showPercentBadge(value) {
    const badge = ensurePercentBadge();

    if (!badge) return;

    const applied = clamp(
      Math.round(value / STEP) * STEP
    );

    badge.textContent = `${applied}%`;
    badge.classList.add('is-visible');

    if (badgeHideTimer !== null) {
      clearTimeout(badgeHideTimer);
    }

    badgeHideTimer = setTimeout(() => {
      badge.classList.remove('is-visible');
      badgeHideTimer = null;
    }, CONFIG.badgeDuration);
  }

  // ---- 음량 변경 감시 및 5% 보정 ----
  let snapping = false;

  function monitorVolume() {
    const current = percent();

    if (current === null) return;

    if (lastObservedVolume === null) {
      lastObservedVolume = current;
      return;
    }

    const target = clamp(
      Math.round(current / STEP) * STEP
    );

    // 5% 눈금에서 벗어났다면 보정
    if (
      !snapping &&
      Math.abs(current - target) > CONFIG.snapTolerance
    ) {
      const changed =
        Math.abs(current - lastObservedVolume) >
        CONFIG.snapTolerance;

      snapping = true;
      const success = setPercent(target);
      snapping = false;

      if (success && changed) {
        lastObservedVolume = target;
        showPercentBadge(target);
      }

      return;
    }

    // 실제 음량 변경 감지
    if (
      Math.abs(current - lastObservedVolume) >
      CONFIG.snapTolerance
    ) {
      lastObservedVolume = current;
      showPercentBadge(current);
    }
  }

  // ============================================================
  // 휠 조작
  // ============================================================

  const inVolumeBar = (element) =>
    element &&
    element.closest &&
    element.closest(SEL.volumeBar);

  let wheelAcc = 0;

  // 휠 리스너는 문서 전체가 아니라 볼륨바 요소에만 건다.
  // (passive:false 리스너가 문서에 있으면 앱 어디서든 휠 스크롤이 메인 스레드의 처리를 기다리게 된다)
  const barRoots = new Map(); // 볼륨바 요소 → 그 요소에 단 리스너를 한 번에 푸는 AbortController

  function onWheel(event) {
    if (percent() === null) return;

    event.preventDefault();
    event.stopPropagation();

    if (event.deltaY === 0) return;

    const direction = event.deltaY < 0 ? 1 : -1;

    if (
      wheelAcc !== 0 &&
      Math.sign(wheelAcc) !== direction
    ) {
      wheelAcc = 0;
    }

    wheelAcc += Math.abs(event.deltaY) * direction;

    if (
      Math.abs(wheelAcc) >=
      CONFIG.wheelNotchDelta
    ) {
      stepBy(direction);
      wheelAcc = 0;
    }
  }

  // ---- 볼륨바 조작을 이벤트로 알아채기 ----
  // 주기적으로 음량을 읽는 대신, 볼륨바를 누르고 끄는 동안과 놓은 직후, 휠/키로 바꾼 직후에만 확인한다.
  let dragTimer = 0;
  let settleTimers = [];

  // 드래그 중에는 pollMs 간격으로만 확인한다. (예전 주기 확인과 같은 박자로 5% 보정이 따라간다)
  function onDragMove() {
    if (dragTimer) return;
    dragTimer = setTimeout(() => {
      dragTimer = 0;
      monitorVolume();
    }, CONFIG.pollMs);
  }

  // 음량이 실제로 반영되기까지 잠깐 걸릴 수 있어, 조작 직후 짧은 간격으로 몇 번 확인한다
  function settleCheck() {
    settleTimers.forEach(clearTimeout);
    settleTimers = CONFIG.settleChecksMs.map((ms) => setTimeout(monitorVolume, ms));
  }

  let dragAbort = null; // 드래그 중에 문서에 단 리스너를 한 번에 푸는 컨트롤러

  function onDragEnd() {
    if (dragAbort) dragAbort.abort();
    dragAbort = null;
    clearTimeout(dragTimer);
    dragTimer = 0;
    settleCheck();
  }

  // 볼륨바를 누르면 드래그가 끝날 때까지만 문서 리스너를 단다
  function onPointerDown() {
    if (dragAbort) dragAbort.abort(); // 이전 드래그의 리스너가 남아 있지 않게
    dragAbort = new AbortController();
    const options = { capture: true, passive: true, signal: dragAbort.signal };
    document.addEventListener('pointermove', onDragMove, options);
    document.addEventListener('pointerup', onDragEnd, options);
    document.addEventListener('pointercancel', onDragEnd, options);
  }

  // 볼륨바가 다시 그려져 요소가 바뀌었으면 새 요소에 다시 연결한다. (이미 연결한 요소는 건너뜀)
  function bindVolumeBar() {
    for (const [el, controller] of barRoots) {
      if (!el.isConnected) {
        controller.abort(); // 이 요소에 단 리스너를 모두 푼다
        barRoots.delete(el);
      }
    }

    document.querySelectorAll(SEL.volumeBar).forEach((el) => {
      if (barRoots.has(el)) return;
      const controller = new AbortController();
      el.addEventListener('wheel', onWheel, { capture: true, passive: false, signal: controller.signal });
      el.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true, signal: controller.signal });
      barRoots.set(el, controller);
    });
  }

  // ============================================================
  // 키보드 조작
  // ============================================================

  document.addEventListener(
    'keydown',
    (event) => {
      const direction =
        CONFIG.keyDirections[event.key];

      if (
        !direction ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      ) {
        return;
      }

      if (
        !inVolumeBar(event.target) ||
        percent() === null
      ) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      stepBy(direction);
    },
    true
  );

  // ============================================================
  // Spotify 초기화 대기
  // ============================================================

  whenSpicetify((S) => {
    const P = S && S.Player;

    return !!P && typeof P.setVolume === 'function' && readVolume() !== null;
  }).then(() => {
    const S = window.Spicetify;

    if (!S || !S.Player) return;

    // 음량 변경 이벤트 연결
    let hasEvent = false;

    try {
      const events =
        S.Platform &&
        S.Platform.PlaybackAPI &&
        S.Platform.PlaybackAPI._events;

      if (
        events &&
        typeof events.addListener === 'function'
      ) {
        events.addListener('volume', monitorVolume);
        hasEvent = true;
      }
    } catch (error) {
      console.warn(
        '[theme] 35-volume-step: 이벤트 연결 실패',
        error
      );
    }

    lastObservedVolume = percent();

    // 변화는 이벤트로 알아챈다 (음량 이벤트, 볼륨바 드래그, 휠/키 조작 직후).
    // 주기 확인은 놓친 변화(다른 기기, 미디어 키)와 볼륨바 재생성을 확인하는 안전망이다.
    // 음량 이벤트를 쓸 수 없을 때만 예전처럼 촘촘하게(200ms) 확인한다.
    bindVolumeBar();
    every(hasEvent ? CONFIG.safetyPollMs : CONFIG.pollMs, () => {
      bindVolumeBar();
      monitorVolume();
    });

    console.info(
      '[theme] 35-volume-step 시작',
      '음량 이벤트:', hasEvent,
      '현재 음량(%):', lastObservedVolume
    );

    monitorVolume();
  });
});

/* ==== 40-window-controls.js ==== */
// ------------------------------------------------------------
// 40 커스텀 창 컨트롤
//    기본 창 버튼을 숨기고 #custom-wc(최소화/최대화/닫기)를 대신 보여 준다.
// ------------------------------------------------------------
window.__theme.run('40-window-controls', function (theme) {
  'use strict';
  const { waitFor } = theme;

  const CONFIG = {
    wrapId: 'custom-wc',
    activeClass: 'custom-wc-active',
    pollMs: 300,
    timeoutMs: 30000,
    titlebarHeight: 1,
    reapplyDelayMs: 300, // resize/focus 뒤 기본 창 버튼을 다시 숨기기까지의 지연
  };
  const STATE = { NORMAL: 1, MAXIMIZED: 2, MINIMIZED: 3 };

  const ICONS = {
    minimize: '<svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><path d="M0 5.5h10" stroke="currentColor" fill="none"/></svg>',
    maximize: '<svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><rect x="0.5" y="0.5" width="9" height="9" stroke="currentColor" fill="none"/></svg>',
    restore: '<svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><path d="M2.5 2.5v-2h7v7h-2M0.5 2.5h7v7h-7z" stroke="currentColor" fill="none"/></svg>',
    close: '<svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><path d="M0 0l10 10M10 0L0 10" stroke="currentColor" fill="none"/></svg>',
  };

  let client = null; // 창 상태 클라이언트 (최소화/최대화/닫기)
  let nativeApi = null;
  let titlebar = null;
  let maxButton = null;
  let maxShown = false; // 최대화 버튼이 지금 '복원' 아이콘을 보여 주는가

  function findClient() {
    const api = Spicetify.Platform.FocusMainWindowAPI;
    if (!api) return null;
    if (api._windowStateClient && typeof api._windowStateClient.setWindowState === 'function') {
      return api._windowStateClient;
    }
    for (const key of Object.keys(api)) {
      const v = api[key];
      if (v && typeof v.setWindowState === 'function') return v;
    }
    return null;
  }

  async function refreshMaxIcon() {
    if (!maxButton || typeof client.getWindowState !== 'function') return;
    try {
      const isMax = (await client.getWindowState({})).state === STATE.MAXIMIZED;
      if (isMax === maxShown) return; // 아이콘이 이미 맞으면 DOM 을 다시 쓰지 않는다
      maxShown = isMax;
      maxButton.innerHTML = isMax ? ICONS.restore : ICONS.maximize;
      maxButton.title = isMax ? 'Restore' : 'Maximize';
    } catch (e) {
      // 상태를 못 읽으면 아이콘은 그대로 둔다
    }
  }

  async function runAction(kind) {
    try {
      if (kind === 'minimize') {
        await client.setWindowState({ state: STATE.MINIMIZED });
      } else if (kind === 'close') {
        if (typeof client.closeWindow === 'function') await client.closeWindow({});
        else window.close();
      } else {
        const current = (await client.getWindowState({})).state;
        await client.setWindowState({ state: current === STATE.MAXIMIZED ? STATE.NORMAL : STATE.MAXIMIZED });
        refreshMaxIcon();
      }
    } catch (e) {
      if (kind === 'close') window.close();
    }
  }

  function makeButton(kind, label, icon) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.wc = kind;
    button.title = label;
    button.setAttribute('aria-label', label);
    button.innerHTML = icon;
    button.addEventListener('click', (ev) => {
      ev.stopPropagation();
      runAction(kind);
    });
    return button;
  }

  function buildButtons() {
    if (document.getElementById(CONFIG.wrapId)) return;
    const wrap = document.createElement('div');
    wrap.id = CONFIG.wrapId;
    maxButton = makeButton('maximize', 'Maximize', ICONS.maximize);
    maxShown = false;
    wrap.appendChild(makeButton('minimize', 'Minimize', ICONS.minimize));
    wrap.appendChild(maxButton);
    wrap.appendChild(makeButton('close', 'Close', ICONS.close));
    document.body.appendChild(wrap);
    refreshMaxIcon();
  }

  function removeButtons() {
    const wrap = document.getElementById(CONFIG.wrapId);
    if (wrap) wrap.remove();
    document.documentElement.classList.remove(CONFIG.activeClass);
  }

  async function activate() {
    nativeApi = Spicetify.Platform.NativeAPI;
    client = findClient();
    if (!nativeApi || typeof nativeApi.setWindowButtonsVisibility !== 'function') throw new Error('native api missing');
    if (!client || typeof client.setWindowState !== 'function') throw new Error('window state client missing');
    titlebar = Spicetify.Platform.ControlMessageAPI;
    if (!titlebar || typeof titlebar.setTitlebarHeight !== 'function') throw new Error('titlebar service missing');

    buildButtons();
    try {
      await nativeApi.setWindowButtonsVisibility(false);
      // 스포티파이가 타이틀바 높이를 되돌리지 못하게 고정
      const original = titlebar.setTitlebarHeight.bind(titlebar);
      await original(CONFIG.titlebarHeight);
      titlebar.setTitlebarHeight = () => original(CONFIG.titlebarHeight);
    } catch (e) {
      // 실패하면 기본 창 버튼을 되살리고 커스텀 버튼은 제거
      try { await nativeApi.setWindowButtonsVisibility(true); } catch (e2) { /* 무시 */ }
      removeButtons();
      throw e;
    }
    document.documentElement.classList.add(CONFIG.activeClass);

    // 창 크기가 바뀌거나 포커스를 받으면 기본 창 버튼이 다시 나타날 수 있어 매번 다시 숨긴다
    let timer = null;
    const reapply = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        nativeApi.setWindowButtonsVisibility(false).catch(() => {});
        refreshMaxIcon();
      }, CONFIG.reapplyDelayMs);
    };
    window.addEventListener('resize', reapply);
    window.addEventListener('focus', reapply);
  }

  const isNativeReady = () => window.Spicetify && Spicetify.Platform && Spicetify.Platform.NativeAPI && document.body;

  waitFor(isNativeReady, CONFIG.pollMs, CONFIG.timeoutMs).then((ready) => {
    if (!ready) return;
    activate().catch((e) => console.warn('[theme] 커스텀 창 컨트롤을 켜지 못했습니다:', e));
  });
});

/* ==== 50-sticky-header.js ==== */
// ------------------------------------------------------------
// 50 고정 헤더 복사본
//    트랙리스트 헤더가 상단에 붙는(sticky) 동안 그 복사본(#custom-header-clone)을 띄우고,
//    마스크가 가릴 높이(--custom-mask-cut)를 CSS에 알려 준다.
//    (헤더 밑으로 지나가는 곡 목록이 비치지 않게 하기 위함)
//
//    - 스크롤은 공용 리스너(theme.onScroll)로 받고, 메인 뷰 안의 스크롤만 처리한다.
//    - 스크롤·리사이즈 때는 이미 찾아 둔 헤더의 위치만 맞춘다. 헤더를 다시 찾는 전체 검색은
//      페이지 이동 직후, 창이 다시 보일 때, 헤더가 떨어져 나갔을 때만 한다. (주기 확인은 하지 않는다:
//      복사본은 스크롤해서 헤더가 붙을 때만 필요하고, 그때는 스크롤 이벤트가 오므로 늦게 생긴 헤더도 그때 찾는다)
//    - 원본 헤더 안의 변화는 "복사본이 낡았다"고만 표시하고, 실제로 붙어서 보여야 할 때 한 번 다시 만든다.
//    - 값이 이전과 같으면 스타일을 다시 쓰지 않는다.
//    - 마스크 높이는 루트가 아니라 메인 뷰에 쓴다. (theme.vars)
// ------------------------------------------------------------
window.__theme.run('50-sticky-header', function (theme) {
  'use strict';
  const { rafOnce, SEL } = theme;

  const CONFIG = {
    cloneId: 'custom-header-clone',
    onClass: 'is-on',
    maskVar: '--custom-mask-cut',
  };

  let header = null; // 원본 헤더
  let clone = null; // 복사본
  let mutationObserver = null;
  let resizeObserver = null;
  let stickyTop = null; // 헤더의 sticky top 값 (null이면 다음에 한 번 읽음)
  let shown = false; // 복사본에 is-on 클래스가 붙어 있는가
  let maskSet = false; // 마스크 높이 변수를 써 둔 상태인가
  let cloneDirty = false; // 원본 헤더가 바뀌어 복사본이 낡았는가 (보여야 할 때 다시 만든다)
  let needFull = false; // 다음 프레임에 헤더를 다시 찾아야 하는가
  const last = {}; // 마지막으로 쓴 값 (같으면 쓰기를 건너뜀)

  function resetLast() {
    last.left = last.top = last.width = last.height = last.cut = NaN;
  }
  resetLast();

  function hide() {
    if (shown) {
      shown = false;
      if (clone) clone.classList.remove(CONFIG.onClass);
    }
    if (maskSet) {
      maskSet = false;
      last.cut = NaN;
      theme.vars.remove(CONFIG.maskVar);
    }
  }

  // 헤더가 스크롤 영역 상단에 실제로 붙어 있는가 (h는 헤더의 getBoundingClientRect 결과)
  function isStuck(h) {
    const viewport = header.closest(SEL.scrollViewport) || theme.query(SEL.scrollNode);
    if (!viewport) return false;
    if (stickyTop === null) stickyTop = parseFloat(getComputedStyle(header).top) || 0;
    return Math.abs(h.top - (viewport.getBoundingClientRect().top + stickyTop)) <= 1;
  }

  function rebuildClone() {
    const main = theme.query(SEL.mainView);
    const grid = header && header.parentElement;
    if (!main || !grid) return;

    if (!clone) {
      clone = document.createElement('div');
      clone.id = CONFIG.cloneId;
      clone.setAttribute('aria-hidden', 'true');
      clone.inert = true;
    }
    clone.className = grid.className; // 클래스를 덮어쓰므로 is-on 도 사라진다
    clone.setAttribute('style', grid.getAttribute('style') || '');
    shown = false;
    cloneDirty = false;
    resetLast();

    const copy = header.cloneNode(true);
    copy.style.setProperty('position', 'static', 'important');
    copy.style.setProperty('top', 'auto', 'important');
    clone.replaceChildren(copy);

    if (clone.parentElement !== main) main.appendChild(clone);
  }

  function setPx(prop, value) {
    if (last[prop] === value) return;
    last[prop] = value;
    clone.style[prop] = value + 'px';
  }

  // 복사본을 원본 헤더 위치에 맞추고 마스크 높이를 갱신. 붙어 있지 않으면 숨김
  function place() {
    const main = theme.query(SEL.mainView);
    const scrollNode = theme.query(SEL.scrollNode);
    if (!header || !clone || !clone.isConnected || !main || !scrollNode) {
      hide();
      return;
    }
    const h = header.getBoundingClientRect();
    if (!isStuck(h)) {
      hide();
      return;
    }
    // 복사본은 실제로 보일 때만 다시 만든다. (붙어 있지 않은 동안의 헤더 변화는 표시만 해 둔다)
    if (cloneDirty) rebuildClone();
    const m = main.getBoundingClientRect();
    setPx('left', h.left - m.left);
    setPx('top', h.top - m.top);
    setPx('width', h.width);
    setPx('height', h.height);

    const cut = h.bottom - scrollNode.getBoundingClientRect().top;
    if (cut !== last.cut || !maskSet) {
      last.cut = cut;
      maskSet = true;
      theme.vars.set(CONFIG.maskVar, cut + 'px');
    }
    if (!shown) {
      shown = true;
      clone.classList.add(CONFIG.onClass);
    }
  }

  // 한 프레임에 한 번만 갱신하도록 모은다. 기본은 위치만 맞추고, needFull 이 켜져 있으면 헤더를 다시 찾는다.
  const flush = rafOnce(() => {
    const full = needFull;
    needFull = false;
    if (full) sync();
    else syncLight();
  });
  const scheduleLight = flush; // 스크롤, 리사이즈: 위치만
  function scheduleFull() {
    // 페이지 이동, 창이 다시 보일 때: 헤더를 다시 찾음
    needFull = true;
    flush();
  }

  // 원본 헤더가 바뀌었다: 복사본을 낡은 것으로 표시하고 위치를 다시 맞춘다
  function markDirty() {
    stickyTop = null;
    cloneDirty = true;
    scheduleLight();
  }

  // 새 원본 헤더에 관찰자를 다시 연결
  function bind(found) {
    if (mutationObserver) mutationObserver.disconnect();
    if (resizeObserver) resizeObserver.disconnect();
    header = found;
    stickyTop = null;
    if (!header) {
      hide();
      return;
    }
    rebuildClone();

    mutationObserver = new MutationObserver(markDirty);
    mutationObserver.observe(header, { subtree: true, childList: true, attributes: true, characterData: true });
    if (header.parentElement) {
      mutationObserver.observe(header.parentElement, { attributes: true, attributeFilter: ['style', 'class'] });
    }

    resizeObserver = new ResizeObserver(scheduleLight);
    resizeObserver.observe(header);
  }

  // 원본 헤더를 찾는다. 복사본 안에도 같은 클래스의 헤더 사본이 들어 있으므로 그것은 건너뛴다.
  // (건너뛰지 않으면 원본이 사라졌을 때 복사본이 자기 사본을 새 헤더로 착각해 계속 켜져 있을 수 있다)
  function findHeader() {
    // 보통 첫 일치가 원본이다. (복사본은 메인 뷰의 맨 끝에 붙어 있다)
    const first = document.querySelector(SEL.trackListHeader);
    if (!first || !(clone && clone.contains(first))) return first;

    // 첫 일치가 복사본 안의 사본이면 원본이 없거나 뒤에 있는 경우다. 전부 훑어 확인한다.
    for (const el of document.querySelectorAll(SEL.trackListHeader)) {
      if (!clone.contains(el)) return el;
    }
    return null;
  }

  function sync() {
    const found = findHeader(); // 페이지가 바뀌면 달라질 수 있어 캐시하지 않음
    if (found !== header) bind(found);
    else if (header && (!clone || !clone.isConnected)) rebuildClone();
    place();
  }

  // 스크롤·리사이즈용: 헤더와 복사본이 그대로 붙어 있으면 위치만 맞추고, 아니면 전체 동기화로 넘긴다
  function syncLight() {
    if (header && header.isConnected && clone && clone.isConnected) place();
    else sync();
  }

  theme.onScroll(scheduleLight, { mainViewOnly: true });
  window.addEventListener('resize', scheduleLight);
  theme.onRouteSettled(scheduleFull);
  theme.onVisible(scheduleFull);
  scheduleFull();
});

/* ==== 60-mask-sync.js ==== */
// ------------------------------------------------------------
// 60 탑바 제목 투명도 → 마스크 세기
//    탑바 제목이 스크롤에 따라 나타나는 정도(opacity)를 --custom-mask-strength 로 복사한다.
//    (CSS 쪽에서 마스크 농도와 액션 바 투명도가 이 값을 따라간다)
//
//    마스크는 제목과 다른 요소에 있고, CSS 로는 다른 요소의 투명도를 읽을 수 없어 값을 복사해야 한다.
//    복사가 제목보다 늦거나 한 번 놓치면 "제목은 사라졌는데 마스크는 남는" 어긋남이 생기므로, 아래 신호를 모두 쓴다.
//      1. 제목 요소의 style/class 변경을 직접 지켜본다 (MutationObserver, 요소 하나). 스포티파이가 제목 투명도를 바꾸는
//         순간 같은 프레임 안에서 바로 복사한다. 주기 확인 없이 제목과 같은 시점에 움직이게 하는 핵심이다.
//      2. 스크롤, 페이지 이동, 창이 다시 보일 때 확인을 시작한다.
//      3. 확인을 시작하면 프레임마다 읽다가, 값이 더 바뀌지 않은 채 settleFrames 프레임이 지나면 멈춘다.
//         (스포티파이가 투명도를 한두 프레임 늦게 바꾸거나 부모의 클래스로 바꾸는 경우)
//         제목에 CSS 전환/애니메이션이 돌고 있으면 끝날 때까지 계속 읽는다. (최대 maxMs)
//    값은 루트가 아니라 메인 뷰에 써서 스타일 재계산 범위를 좁힌다. (theme.vars)
// ------------------------------------------------------------
window.__theme.run('60-mask-sync', function (theme) {
  'use strict';
  const { SEL } = theme;

  const CONFIG = {
    strengthVar: '--custom-mask-strength',
    settleFrames: 8, // 값이 바뀌지 않은 뒤에도 이만큼의 프레임은 더 읽는다 (60fps 에서 약 130ms)
    maxMs: 3000, // 한 번 시작한 확인의 최대 길이. 끝나지 않는 애니메이션이 있어도 영원히 돌지 않게 한다
  };

  let lastValue = -1;
  let observedTitle = null;

  // 제목의 style/class 가 바뀌면 바로 읽고, 전환이 이어질 수 있으니 확인도 시작한다
  const titleObserver = new MutationObserver(() => {
    sample();
    kick();
  });

  // 제목 투명도를 읽어 값이 바뀌었으면 마스크 세기로 쓴다. 바뀌었으면 true
  function sample() {
    theme.vars.refresh(); // 메인 뷰가 새로 만들어졌으면 기억해 둔 값을 다시 써 준다
    const title = theme.query(SEL.topbarTitle);

    if (title !== observedTitle) {
      // 제목 요소가 바뀌었으면 새 요소를 지켜본다
      titleObserver.disconnect();
      observedTitle = title;
      if (title) titleObserver.observe(title, { attributes: true, attributeFilter: ['style', 'class'] });
    }
    if (!title) return false;

    const value = Math.round(parseFloat(getComputedStyle(title).opacity) * 100) / 100;
    if (Number.isNaN(value) || value === lastValue) return false;
    lastValue = value;
    theme.vars.set(CONFIG.strengthVar, value);
    return true;
  }

  // 제목에 CSS 전환/애니메이션이 진행 중인가 (이 동안은 속성 변경 없이도 값이 계속 바뀐다)
  function isAnimating(title) {
    if (typeof title.getAnimations !== 'function') return false;
    return title.getAnimations().some((a) => a.playState === 'running' || a.playState === 'pending');
  }

  let running = false;
  let stableFrames = 0;
  let startedAt = 0;

  function frame() {
    stableFrames = sample() ? 0 : stableFrames + 1;
    const keepGoing = stableFrames < CONFIG.settleFrames || (observedTitle && isAnimating(observedTitle));
    if (keepGoing && performance.now() - startedAt < CONFIG.maxMs) requestAnimationFrame(frame);
    else running = false;
  }

  // 확인을 시작한다 (이미 돌고 있으면 "값이 바뀌지 않은 프레임 수"만 다시 센다)
  function kick() {
    stableFrames = 0;
    if (running) return;
    startedAt = performance.now();
    running = true;
    requestAnimationFrame(frame);
  }

  theme.onScroll(kick, { mainViewOnly: true });
  theme.onRouteSettled(kick);
  theme.onVisible(kick);
  kick();
});

/* ==== 70-lyrics-state.js ==== */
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

/* ==== 72-lyrics-scroll.js ==== */
// ------------------------------------------------------------
// 72 가사 현재 줄 위치 맞춤
//    현재 줄이 바뀌면 그 줄이 스크롤 영역의 정해진 높이에 오도록 scrollTop을 직접 움직인다.
//    (처음엔 빠르게, 갈수록 천천히). 사용자가 직접 스크롤하면 잠시 멈춘다.
//    70-lyrics-state.js 가 현재 줄을 알아낼 때마다 theme.lyricsScroll.alignTo(...) 로 부른다.
// ------------------------------------------------------------
window.__theme.run('72-lyrics-scroll', function (theme) {
  'use strict';

  const CONFIG = {
    enabled: true, // false면 위치 맞춤을 끔
    durationMs: 600, // 현재 줄로 이동하는 시간 (클수록 느림)
    position: 0.5, // 현재 줄 중심이 스크롤 영역 높이의 이 비율 위치에 오게 함 (0 = 맨 위, 0.5 = 가운데)
    userScrollPauseMs: 3000, // 사용자가 직접 스크롤한 뒤 자동 이동을 멈추는 시간
  };

  let scroller = null; // 가사 목록을 담은 스크롤 영역
  let listenerAbort = null; // 스크롤 영역에 단 리스너를 한 번에 푸는 컨트롤러
  let frame = 0; // 진행 중인 이동 애니메이션 번호 (0 = 없음)
  let pausedUntil = 0; // 이 시각(ms)까지는 자동 이동을 하지 않음

  // 진행 중인 이동 애니메이션을 멈춘다
  function cancel() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }

  // 사용자가 휠/터치로 직접 스크롤하면 자동 이동을 잠시 멈춘다
  function onUserScroll() {
    pausedUntil = performance.now() + CONFIG.userScrollPauseMs;
    cancel();
  }

  // 가사 목록에서 위로 올라가며 실제로 스크롤되는 요소를 찾는다 (없으면 null)
  function findScroller(list) {
    for (let el = list; el && el !== document.body; el = el.parentElement) {
      const overflowY = getComputedStyle(el).overflowY;
      if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight) return el;
    }
    return null;
  }

  // 스크롤 영역에 사용자 스크롤 감지를 붙이고 기본 부드러운 스크롤은 꺼 둔다 (직접 움직이는 것과 겹치지 않게)
  function bind(el) {
    unbind();
    scroller = el;
    if (!scroller) return;
    scroller.style.setProperty('scroll-behavior', 'auto', 'important');
    listenerAbort = new AbortController();
    const options = { passive: true, signal: listenerAbort.signal };
    scroller.addEventListener('wheel', onUserScroll, options);
    scroller.addEventListener('touchmove', onUserScroll, options);
  }

  function unbind() {
    if (scroller) scroller.style.removeProperty('scroll-behavior'); // bind 에서 넣은 값을 되돌림
    cancel();
    if (listenerAbort) listenerAbort.abort();
    listenerAbort = null;
    scroller = null;
  }

  // 현재 줄이 스크롤 영역의 정해진 높이에 오도록 이동한다 (instant가 참이면 애니메이션 없이 바로)
  function alignTo(list, line, instant) {
    if (!CONFIG.enabled || performance.now() < pausedUntil) return;
    if (!scroller || !scroller.isConnected) bind(findScroller(list));
    if (!scroller) return;
    cancel();

    const box = scroller.getBoundingClientRect();
    const rect = line.getBoundingClientRect();
    const from = scroller.scrollTop;
    const max = scroller.scrollHeight - scroller.clientHeight;
    const wanted = from + (rect.top + rect.height / 2) - (box.top + box.height * CONFIG.position);
    const to = Math.max(0, Math.min(max, wanted));
    if (Math.abs(to - from) < 1) return;
    if (instant) {
      scroller.scrollTop = to;
      return;
    }

    const start = performance.now();
    const step = (now) => {
      const t = Math.max(0, Math.min(1, (now - start) / CONFIG.durationMs));
      scroller.scrollTop = from + (to - from) * (1 - Math.pow(1 - t, 3)); // ease-out: 처음엔 빠르게, 갈수록 천천히
      frame = t < 1 ? requestAnimationFrame(step) : 0;
    };
    frame = requestAnimationFrame(step);
  }

  theme.lyricsScroll = {
    alignTo, // alignTo(가사 목록, 현재 줄, 애니메이션 없이 바로 이동할지)
    release: unbind, // 가사 목록을 잃었을 때 스크롤 감지를 풀어 준다
  };
});

/* ==== 80-restore-nowplaying-images.js ==== */
// ------------------------------------------------------------
// 80 우측 '지금 재생 중' 패널의 이미지 주소 보정
//    <img src="spotify:image:..."> 는 브라우저가 못 불러오므로 실제 주소(https://i.scdn.co/image/...)로 바꿔 준다.
//
//    이미지가 생기는 순간을 이벤트로 알아챈다. 주기적으로 훑지 않는다.
//      - 이미지 로드 실패(error 이벤트): 못 불러온 spotify:image: 이미지가 생기는 즉시 고친다
//      - 곡 변경, 페이지 이동: 패널을 한 번 훑는다
//      - 버튼 클릭 뒤: 패널을 여는 조작 뒤 화면이 바뀌길 잠깐 기다렸다가 한 번 훑는다
//      - 아주 느린 안전망: 위 이벤트로 알 수 없는 경우를 위해 가끔만 확인한다 (0 이면 끔)
//
//    예전에는 이 모듈이 전역 투명 규칙이 지워 버린 인라인 배경 이미지(아티스트 사진)도 !important 로 되살렸다.
//    지금은 10-global-transparent.css 가 인라인 url( 이 있는 요소를 아예 예외로 두고,
//    94-nowplaying-artist.css 가 크기와 위치를 맞추므로 그 부분은 필요 없어서 뺐다.
//    (만약 아티스트 사진이 안 보이면 이 파일의 이전 버전을 되살려 보세요)
// ------------------------------------------------------------
window.__theme.run('80-restore-nowplaying-images', function (theme) {
  'use strict';
  const { SEL, every } = theme;

  const CONFIG = {
    clickSettleMs: 300, // 버튼 클릭 뒤 화면이 바뀌길 기다리는 시간
    safetyPollMs: 30000, // 아주 느린 안전망 (0 이면 끔)
  };
  const URI_PREFIX = 'spotify:image:';

  function restoreImage(img) {
    const url = theme.image.resolve(img.src); // 06-image.js
    if (!url) return;
    img.src = url;
    img.style.setProperty('opacity', '1', 'important');
    img.style.setProperty('display', 'block', 'important');
  }

  function restoreImages() {
    const panel = document.querySelector(SEL.nowPlayingPanel);
    if (!panel) return;
    panel.querySelectorAll('img[src^="' + URI_PREFIX + '"]').forEach(restoreImage);
  }

  // 1. 이미지를 못 불러왔을 때. error 이벤트는 버블링되지 않아 캡처로 받는다. (실패가 있을 때만 실행된다)
  document.addEventListener(
    'error',
    (event) => {
      const img = event.target;
      if (!img || img.tagName !== 'IMG' || String(img.getAttribute('src')).indexOf(URI_PREFIX) !== 0) return;
      if (img.closest(SEL.nowPlayingPanel)) restoreImage(img);
    },
    true
  );

  // 2. 곡이 바뀔 때, 페이지를 옮길 때
  theme.onSongChange(restoreImages);
  theme.onRouteSettled(restoreImages);

  // 3. 버튼을 누른 뒤 (패널을 여는 조작). 연달아 누르면 마지막 클릭 기준으로 한 번만 확인한다.
  let clickTimer = 0;
  theme.onButtonClick(() => {
    clearTimeout(clickTimer);
    clickTimer = setTimeout(restoreImages, CONFIG.clickSettleMs);
  });

  // 4. 아주 느린 안전망 (창이 숨겨진 동안은 멈춘다)
  if (CONFIG.safetyPollMs > 0) every(CONFIG.safetyPollMs, restoreImages);

  // 5. 초기 실행
  restoreImages();
});

/* ==== 85-pip-css.js ==== */
// ------------------------------------------------------------
// 85 PiP 창 전용 스타일
//    PiP 는 별도의 창이라 user.css 가 적용되지 않는다. 90-pip-button.js 가 이 문자열을 그 창에 넣는다.
//    (CSS 를 고칠 땐 아래 백틱 안쪽만 고치면 된다. 백틱, ${, 역슬래시는 쓰지 말 것)
// ------------------------------------------------------------
window.__theme.pipCss = `
/* ============================================================
   PiP 창 전용 스타일 (빌드 때 theme.js 의 PIP_CSS 로 내장됨. user.css 에는 들어가지 않음)
   ============================================================ */
#custom-pip-panel {
  position: absolute !important;
  inset: 0 !important;
  display: flex !important;
  flex-direction: column !important;
  overflow: hidden !important;
  background: #222 !important;
  border-radius: 8px !important;
  cursor: grab !important;
}
#custom-pip-panel:active {
  cursor: grabbing !important;
}
.custom-pip-bg {
  position: absolute !important; inset: 0 !important;
  background-size: cover !important;
  background-position: center !important;
}
.custom-pip-overlay {
  position: absolute !important; inset: 0 !important;
  background: linear-gradient(to top, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.2) 60%, transparent 100%) !important;
}
.custom-pip-ui {
  position: absolute !important; bottom: 8px !important; left: 12px !important;
  width: calc(100% - 90px) !important;
  color: white !important; display: flex !important; flex-direction: column !important; gap: 2px !important;
  pointer-events: none !important;
}
.custom-pip-title {
  font-size: 13px !important; font-weight: bold !important;
  white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important;
  line-height: 1.2 !important;
}
.custom-pip-artist {
  font-size: 10px !important; opacity: 0.7 !important;
  white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important;
  line-height: 1.2 !important;
}

/* [수정 1] 버튼 공통 스타일 (반투명 하얀색) */
.pip-btn {
  background: rgba(255, 255, 255, 0.1) !important; /* 반투명 하얀색 */
  color: #ffffff !important; /* 아이콘 흰색 */
  border: none !important;
  width: 20px !important; height: 20px !important; border-radius: 50% !important;
  display: flex !important; align-items: center !important; justify-content: center !important;
  cursor: pointer !important; padding: 0 !important; box-sizing: border-box !important;
}
.pip-btn svg {
  width: 12px !important; height: 12px !important; fill: currentColor !important;
}
.pip-btn:hover {
  background: rgba(255, 255, 255, 0.2) !important;
}

/* [수정 2] 컨트롤 및 닫기 버튼 컨테이너 (호버 영역 30px 확장) */
.custom-pip-controls {
  position: absolute !important; bottom: 6px !important; right: 6px !important;
  display: flex !important; gap: 4px !important; z-index: 10 !important;
  opacity: 0 !important; transition: opacity 0.2s !important;

  /* 버튼 위치는 그대로 두고, 마우스 감지 영역만 사방 30px 확장 */
  padding: 30px !important;
  margin: -30px !important;
  box-sizing: content-box !important;
}
.custom-pip-close {
  position: absolute !important; top: 6px !important; right: 6px !important;
  z-index: 10 !important; opacity: 0 !important; transition: opacity 0.2s !important;
}

/* 투명한 가상 요소를 만들어서 호버 영역만 30px씩 넓힘 (동그라미 크기는 그대로 유지) */
.custom-pip-close::before {
  content: '' !important;
  position: absolute !important;
  top: -30px !important;
  left: -30px !important;
  right: -30px !important;
  bottom: -30px !important;
}

/* [수정 2] 버튼 주변 30px 영역에 마우스가 들어오면 나타남 */
.custom-pip-controls:hover,
.custom-pip-close:hover {
  opacity: 1 !important;
}
`;

/* ==== 90-pip-button.js ==== */
// ------------------------------------------------------------
// 90 미니 플레이어(PiP) 버튼 교체 및 커스텀 패널 띄우기
//
//    PiP 창에 넣을 스타일은 85-pip-css.js 의 문자열을 쓴다.
//    (예전에는 PiP를 열 때마다 모든 스타일시트의 모든 규칙을 훑어서 골라냈다)
//
//    기본 PiP 버튼은 노드를 바꿔치지 않고, 문서의 캡처 단계 클릭 리스너 하나로 가로챈다.
//    (스포티파이가 버튼을 다시 그려도 상관없고, 주기적으로 확인할 필요가 없다)
// ------------------------------------------------------------
window.__theme.run('90-pip-button', function (theme) {
  'use strict';
  const { SEL } = theme;

  // 스포티파이 기본 PiP 종료 호출이 이 커스텀 PiP와 겹치지 않게 막는다. (원래 코드에 이유가 적혀 있지 않아 의도는 추정)
  if (document.pictureInPictureEnabled) {
    document.exitPictureInPicture = () => Promise.resolve();
  }

  const PIP_WIDTH = 200;
  const PIP_HEIGHT = 80;

  const PIP_CSS = theme.pipCss || ''; // 85-pip-css.js 에서 받는다
  const PIP_BASE_CSS =
    'body { margin: 0; padding: 0; overflow: hidden; background: transparent; ' +
    'font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }\n';

  const ICONS = {
    prev: '<svg viewBox="0 0 24 24"><path d="M6 6h2v12H6zm3.5 6l8.5 6V6z"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>',
  };

  const PIP_HTML = `
    <div id="custom-pip-panel">
      <div class="custom-pip-bg"></div>
      <div class="custom-pip-overlay"></div>
      <div class="custom-pip-ui">
        <div class="custom-pip-title"></div>
        <div class="custom-pip-artist"></div>
      </div>
      <div class="custom-pip-controls">
        <button class="pip-btn" id="pip-btn-prev">${ICONS.prev}</button>
        <button class="pip-btn" id="pip-btn-play">${ICONS.pause}</button>
        <button class="pip-btn" id="pip-btn-next">${ICONS.next}</button>
      </div>
      <button class="pip-btn custom-pip-close" id="pip-btn-close">${ICONS.close}</button>
    </div>
  `;

  async function openPip() {
    const pipWindow = await documentPictureInPicture.requestWindow({ width: PIP_WIDTH, height: PIP_HEIGHT });
    theme.pipWindow = pipWindow;
    const doc = pipWindow.document;

    const pipStyle = doc.createElement('style');
    pipStyle.textContent = PIP_BASE_CSS + PIP_CSS;
    doc.head.appendChild(pipStyle);
    doc.body.innerHTML = PIP_HTML;

    const panel = doc.getElementById('custom-pip-panel');
    const bgLayer = doc.querySelector('.custom-pip-bg');
    const titleEl = doc.querySelector('.custom-pip-title');
    const artistEl = doc.querySelector('.custom-pip-artist');
    const playBtn = doc.getElementById('pip-btn-play');

    // 정보 업데이트 (바뀐 것만 DOM에 쓴다)
    let lastArt = null;
    let lastTitle = null;
    let lastArtist = null;
    let lastPlaying = null;
    const updateTrackInfo = () => {
      const data = Spicetify.Player.data;
      const item = data && (data.item || data.track);
      if (!item) return;

      const art = theme.getArtworkUrl ? theme.getArtworkUrl() : '';
      if (art !== lastArt) {
        lastArt = art;
        if (art) bgLayer.style.setProperty('background-image', `url("${art}")`, 'important');
        else bgLayer.style.removeProperty('background-image');
      }

      const title = item.name || 'Unknown Track';
      if (title !== lastTitle) {
        lastTitle = title;
        titleEl.textContent = title; // innerText는 레이아웃을 강제하므로 textContent를 쓴다
      }
      const artist = item.artists ? item.artists.map((a) => a.name).join(', ') : 'Unknown Artist';
      if (artist !== lastArtist) {
        lastArtist = artist;
        artistEl.textContent = artist;
      }

      const isPlaying = Spicetify.Player.isPlaying();
      if (isPlaying !== lastPlaying) {
        lastPlaying = isPlaying;
        playBtn.innerHTML = isPlaying ? ICONS.pause : ICONS.play;
      }
    };

    updateTrackInfo();
    Spicetify.Player.addEventListener('songchange', updateTrackInfo);
    Spicetify.Player.addEventListener('onplaypause', updateTrackInfo);

    // 버튼 이벤트
    const onClick = (id, action) =>
      doc.getElementById(id).addEventListener('click', (ev) => {
        ev.stopPropagation();
        action();
      });
    onClick('pip-btn-close', () => pipWindow.close());
    onClick('pip-btn-prev', () => Spicetify.Player.back());
    onClick('pip-btn-play', () => Spicetify.Player.togglePlay());
    onClick('pip-btn-next', () => Spicetify.Player.next());

    // 드래그 이동 (mousemove는 초당 여러 번 오므로 프레임당 한 번만 창을 옮긴다)
    let isDragging = false;
    let startX, startY, startWinX, startWinY;
    let moveFrame = 0;
    let pendingX = 0;
    let pendingY = 0;
    panel.addEventListener('mousedown', (ev) => {
      if (ev.target.closest('.pip-btn')) return;
      isDragging = true;
      panel.style.cursor = 'grabbing';
      startX = ev.screenX;
      startY = ev.screenY;
      startWinX = pipWindow.screenX;
      startWinY = pipWindow.screenY;
    });
    doc.addEventListener('mousemove', (ev) => {
      if (!isDragging) return;
      pendingX = startWinX + (ev.screenX - startX);
      pendingY = startWinY + (ev.screenY - startY);
      if (moveFrame) return;
      moveFrame = pipWindow.requestAnimationFrame(() => {
        moveFrame = 0;
        pipWindow.moveTo(pendingX, pendingY);
      });
    });
    doc.addEventListener('mouseup', () => {
      isDragging = false;
      panel.style.cursor = 'grab';
    });

    // 창 닫힐 때 이벤트 정리
    pipWindow.addEventListener('pagehide', () => {
      Spicetify.Player.removeEventListener('songchange', updateTrackInfo);
      Spicetify.Player.removeEventListener('onplaypause', updateTrackInfo);
      theme.pipWindow = null;
    });
  }

  let opening = false; // 창이 열리는 중의 반복 클릭 무시

  async function togglePip() {
    if (opening) return;
    if (theme.pipWindow && !theme.pipWindow.closed) {
      theme.pipWindow.close();
      return;
    }
    if (!('documentPictureInPicture' in window)) {
      return alert('Document PiP is not supported in this environment.');
    }
    opening = true;
    try {
      await openPip();
    } catch (err) {
      console.error('Failed to create PiP window:', err);
    } finally {
      opening = false;
    }
  }

  // 스포티파이 기본 PiP 버튼 클릭을 가로채 커스텀 PiP 를 연다.
  // 캡처 단계에서 막으므로 스포티파이(React)의 핸들러까지 가지 않는다. 클릭이 일어날 때만 closest 한 번이 든다.
  document.addEventListener(
    'click',
    (e) => {
      const target = e.target;
      if (!target || !target.closest || !target.closest(SEL.pipToggle)) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      togglePip();
    },
    true
  );
});

