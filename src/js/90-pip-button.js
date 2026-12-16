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
