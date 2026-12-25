// The entrance: localized welcome narration, the edition picker and the choice between worlds, in the
// approved gateway markup that reader.css styles. App.tsx shows it at the site root, on an edition's
// first page once per tab, at #worlds and at /magic/<lang>/. While it is shown, <html data-gateway>
// is set. The narration starts by itself, or with the visitor's first interaction where the browser
// blocks autoplay (entrance.ts), and leaving the entrance stops it.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { bindWelcome, chooseEntranceLanguage } from '../entrance.ts';
import { languages, readerName } from '../languages.ts';
import type { Language } from '../languages.ts';
import { loadBook } from './book.ts';
import { startMusic } from './music.ts';
import { chooseWorld, enter, loadPrefs, savePrefs, worldUrl } from './prefs.ts';
import type { World } from './prefs.ts';
import { t } from './t.ts';

/** Sets the document's language, direction and title for an edition. */
export function useEdition(lang: Language) {
  useLayoutEffect(() => {
    const html = document.documentElement;
    // Shows the page: theme/index.css hides mdBook's plain chapter until the app has rendered.
    html.classList.add('js');
    html.lang = lang;
    html.dir = languages.some((l) => l.code === lang && 'rtl' in l && l.rtl) ? 'rtl' : 'ltr';
    document.title = readerName(lang);
  }, [lang]);
}

/** The entrance at the site root, in the visitor's edition: saved choice, country, browser. It shows
 * in English until that is known, unless the visitor chooses an edition or a world before. */
export function ChooseEdition() {
  const [edition, setEdition] = useState<{ lang: Language; settled: boolean }>({ lang: 'en', settled: false });
  useEffect(() => {
    let live = true;
    void chooseEntranceLanguage(loadPrefs().language).then((lang) => {
      if (!live) return;
      savePrefs({ ...loadPrefs(), language: loadPrefs().language ?? lang });
      setEdition((shown) => shown.settled ? shown : { lang, settled: true });
    });
    return () => { live = false; };
  }, []);
  // Picking another edition here keeps the entrance at the root.
  return <Gateway world="real" {...edition} onPick={(lang) => setEdition({ lang, settled: true })} />;
}

/** The entrance of one edition, at that edition's address in `world`; the site root passes `onPick`
 * to show another edition in place, and is `settled` once its edition is the visitor's. */
export function Gateway({ world, lang, settled = true, onPick }: {
  world: World; lang: Language; settled?: boolean; onPick?: (code: Language) => void;
}) {
  const navigate = useNavigate();
  const welcome = useRef<HTMLAudioElement>(null);
  useEdition(lang);
  // Before paint: reader.css shows the gateway only under html[data-gateway].
  useLayoutEffect(() => {
    const html = document.documentElement;
    html.dataset.gateway = '';
    const audio = welcome.current!;
    return () => { delete html.dataset.gateway; audio.pause(); };
  }, [lang]);

  // The narration waits for the edition it speaks.
  useEffect(() => {
    if (settled) return bindWelcome(welcome.current!, () => document.documentElement.hasAttribute('data-gateway'));
  }, [settled, lang]);
  // Fetched ahead, so the chosen world opens at once.
  useEffect(() => { loadBook(lang).catch(() => {}); }, [lang]);

  const choose = (chosen: World) => {
    enter();
    // Choosing here greets the world with its music notice again.
    try { sessionStorage.removeItem('alux-music-world'); } catch {}
    chooseWorld(loadPrefs(), chosen);
    if (chosen === 'magic') startMusic();
    navigate(worldUrl(chosen, lang, 'index.html'), { replace: true });
  };
  const pick = (code: Language) => {
    const prefs = loadPrefs();
    prefs.language = code;
    savePrefs(prefs);
    if (onPick) onPick(code);
    else navigate(worldUrl(world, code) + location.hash);
  };

  return (
    <section id="gateway" className="gateway" aria-label={t(lang, 'Choose your world')}>
      <button id="welcome-play" className="gateway-welcome" type="button"
        onClick={() => { if (welcome.current!.paused) welcome.current!.play().catch(() => {}); }}>
        <i className="fa fa-play" aria-hidden="true"></i> <span>{t(lang, 'Listen to the welcome')}</span>
      </button>
      <label className="language">
        <i className="fa fa-globe" aria-hidden="true"></i>
        <select className="language-picker" title={t(lang, 'Language')} aria-label={t(lang, 'Language')} value={lang}
          onChange={(e) => pick(e.target.value as Language)}>
          {languages.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
        </select>
      </label>
      <button className="world-choice magic" type="button" data-world="magic" onClick={() => choose('magic')}>
        <i className="fa fa-magic" aria-hidden="true"></i>
        <strong>{t(lang, 'Magic world')}</strong>
        <span className="world-enter"><span>{t(lang, 'Click to enter')}</span> ↗</span>
      </button>
      <img className="gateway-wizard" src="/wizard-standing.webp" alt="" />
      <button className="world-choice real" type="button" data-world="real" onClick={() => choose('real')}>
        <i className="fa fa-code" aria-hidden="true"></i>
        <strong>{t(lang, 'Real world')}</strong>
        <span className="world-enter"><span>{t(lang, 'Click to enter')}</span> ↗</span>
      </button>
      <audio id="welcome-audio" ref={welcome} src={`/audio/welcome/${lang}.mp3`} preload="none"></audio>
    </section>
  );
}
