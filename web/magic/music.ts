// The reading music, bound per edition to the markup Reader.tsx renders: the note button and its
// notice with volume. One <audio>, outside React, keeps playing across chapters and worlds because
// the app never reloads between them. reading-music.ts owns autoplay, toggling and the preference.
import { musicCopy, musicHints } from '../i18n.ts';
import type { Language } from '../languages.ts';
import { bindReadingMusic, storedVolume } from '../reading-music.ts';
import type { MusicNoticeState } from '../reading-music.ts';
import type { Prefs, World } from './prefs.ts';

const music = document.createElement('audio');
music.id = 'music';
music.src = '/audio/forest-breath.mp3';
music.loop = true;
music.preload = 'none';
try { music.volume = storedVolume(localStorage, music.volume); } catch {}
document.body.append(music);

/** Starts the music inside the click that chooses the magic world, the only moment every browser
 * lets a page start sound; bindMusic takes over once the chapter is rendered. */
export function startMusic() {
  void music.play().catch(() => {});
}

/** Binds the music controls; the result enters a world's music and tears the controls down. */
export function bindMusic(lang: Language, prefs: Prefs, save: () => void): { enter(world: World): void; dispose(): void } {
  const controller = new AbortController();
  const signal = controller.signal;
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const musicButton = $<HTMLButtonElement>('music-toggle');
  const notice = $('music-notice'), copy = musicCopy[lang];
  /** Anchors the music controls to their note button, inside the viewport. */
  function placeMusicNotice() {
    if (notice.hidden) return;
    const button = musicButton.getBoundingClientRect(), bounds = notice.getBoundingClientRect();
    notice.style.left = Math.max(12, Math.min(innerWidth - bounds.width - 12, button.right - bounds.width)) + 'px';
    notice.style.top = Math.max(12, Math.min(innerHeight - bounds.height - 12, button.bottom + 8)) + 'px';
  }
  /** Updates the existing hint without reopening a notice the reader dismissed. */
  function updateMusicNotice(state: MusicNoticeState) {
    $('music-notice-hint').textContent = musicHints[lang][state.playing ? 0 : 1]!;
    $<HTMLInputElement>('music-volume').value = String(music.volume);
    $('music-volume-value').textContent = Math.round(music.volume * 100) + '%';
  }
  // The controller names the button whenever playback changes; until then it says what it does.
  musicButton.title = music.paused ? copy.on : copy.off;
  musicButton.setAttribute('aria-label', musicButton.title);
  $('music-volume-label').textContent = copy.volume;
  $('music-notice-close').setAttribute('aria-label', copy.close);
  notice.setAttribute('aria-label', copy.music);
  const readingMusic = bindReadingMusic({
    audio: music, button: musicButton, prefs, save, keepPlayingOnPageHide: true,
    isGateway: () => document.documentElement.hasAttribute('data-gateway'), labels: { play: copy.on, pause: copy.off },
    notice: {
      show(state) { notice.hidden = false; updateMusicNotice(state); placeMusicNotice(); },
      update: updateMusicNotice,
      hide() { notice.hidden = true; },
    },
  });
  $('music-notice-close').addEventListener('click', () => readingMusic.closeNotice(), { signal });
  $('music-volume').addEventListener('input', () => readingMusic.setVolume(Number($<HTMLInputElement>('music-volume').value)), { signal });
  document.addEventListener('click', (event) => {
    if (!(event.target as Element).closest('#music-notice, #music-toggle, .world-choice, #world-toggle')) readingMusic.closeNotice();
  }, { signal });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') readingMusic.closeNotice(); }, { signal });
  addEventListener('resize', placeMusicNotice, { signal });
  addEventListener('scroll', placeMusicNotice, { passive: true, signal });
  // The toolbar's labels move the note button once their fonts arrive.
  document.fonts.addEventListener('loadingdone', placeMusicNotice, { signal });
  return {
    enter(world) {
      readingMusic.enter(world);
      // The notice greets a change of world in this tab, not every page opened in it.
      try {
        if (sessionStorage.getItem('alux-music-world') === world) readingMusic.closeNotice();
        sessionStorage.setItem('alux-music-world', world);
      } catch {}
    },
    dispose() { controller.abort(); readingMusic.dispose(); },
  };
}
