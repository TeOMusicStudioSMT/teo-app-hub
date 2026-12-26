/**
 * ⚓ PRZYSTAŃ GRV — wita drużynę po drugiej stronie portalu. Most dokleja ten plik do gier spod /apki/ (services/
 * WlasnoscPrzedmiotow.js `wstrzyknijPrzystan`); kod gry zostaje nietknięty, a wszystko mieszka w zamkniętym cieniu (Shadow DOM).
 * Pokazuje się tylko, gdy ktoś przyszedł portalem (`?portal=<gra>`) albo w tej grze są przedmioty z innej.
 * Karta sama szuka wolnego miejsca (z prawej, w rogach, na dole). Gdy w małym oknie zasłoniłaby menu gry, nie otwiera się
 * sama: zostaje podpisana zakładka przy krawędzi. Raz otwarta ręcznie stoi tam, gdzie przeszkadza najmniej.
 * Dla gier, które dają przedmiotom moc: `window.__grv.przedmioty` i zdarzenie `grv:ekwipunek`; gra odpowiada listą `window.__grvMoce` [{pl, en}]. Gość i tunel: cisza.
 */
const gra = location.pathname.match(/^\/apki\/([a-z0-9-]+)\//)?.[1], q = new URLSearchParams(location.search);
const EN = (q.get('jezyk') ?? sesja('jezyk') ?? '') === 'en', t = (pl, en) => (EN ? en : pl);
const NAZWY = { teoquest: 'TeoQuest', 'ach-squer': 'ACH SQUER', 'swiaty-katedry': 'RooM Companion', 'teterhia-wieczna-saga': 'Teterhia', 'one-jo-puso': 'One Jo-Puso' }, nazwa = (g) => NAZWY[g] ?? g;
function sesja(k, v) { try { const p = `grv:${gra}:${k}`; if (v !== undefined) sessionStorage.setItem(p, v); return sessionStorage.getItem(p); } catch { return null; } }
const el = (tag, klasa, tekst) => { const e = document.createElement(tag); if (klasa) e.className = klasa; if (tekst !== undefined) e.textContent = tekst; return e; };
async function api(sciezka, cialo) { const r = await fetch(`/api/grv/wlasnosc${sciezka}`, cialo ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cialo) } : {}), j = await r.json(); if (!j.success) throw new Error(j.message); return j; }

const STYL = `
:host { all: initial; } * { box-sizing: border-box; font-family: Alegreya, Georgia, 'Times New Roman', serif; }
button { font: inherit; cursor: pointer; border: 0; color: inherit; } button:focus-visible { outline: 2px solid #fff3d8; outline-offset: 2px; }
.znak { position: fixed; right: 0; top: 42%; z-index: 2147483000; padding: 11px 13px 11px 15px; border-radius: 10px 0 0 10px; background: #18213af2; color: #ffd884; box-shadow: inset 0 0 0 1px #dcb366, 0 6px 22px #0008; display: flex; gap: 8px; align-items: center; font-size: 17px; }
.znak i, .luk { display: block; background: linear-gradient(180deg, #6fe6ff, #7a7cff); clip-path: path('M0 24V11Q1 3 9 0 17 3 18 11V24Z'); width: 18px; height: 24px; }
.karta { position: fixed; right: 14px; top: 50%; transform: translateY(-50%); z-index: 2147483001; width: min(370px, calc(100vw - 28px)); max-height: calc(100vh - 28px); overflow: auto; padding: 20px 22px 22px; border-radius: 6px; color: #efe6d2; background: linear-gradient(180deg, #1d2743fa, #131a2efc); box-shadow: inset 0 0 0 1px #dcb366, 0 18px 60px #000a; }
.karta h2 { margin: 0 34px 4px 0; font-size: 25px; line-height: 1.1; color: #fff3d8; font-weight: 700; } .karta p { margin: 0 0 14px; font-size: 15px; line-height: 1.4; color: #cfc4ad; }
ul { list-style: none; margin: 0 0 14px; padding: 0; display: grid; gap: 8px; } li { padding: 9px 12px; border-radius: 3px; background: #dcb36618; box-shadow: inset 0 0 0 1px #dcb36699; } li b { display: block; font-size: 16.5px; color: #ffd884; } li span { display: block; margin-top: 2px; font-size: 14px; line-height: 1.3; color: #dcd0b6; }
.moce li { background: #58d98718; box-shadow: inset 0 0 0 1px #58d98788; font-size: 15px; line-height: 1.3; color: #e2f6e4; }
.wroc { width: 100%; padding: 12px 14px; border-radius: 4px; background: linear-gradient(180deg, #f0cd84, #cf9d48); color: #14192b; font-size: 17px; font-weight: 700; } .wroc:hover { filter: brightness(1.08); } .wroc:disabled { filter: grayscale(.7); cursor: default; }
.karta.dol { top: auto; bottom: 14px; transform: none; } .karta.gora { top: 14px; transform: none; } .karta.pas { top: auto; bottom: 14px; right: auto; left: 50%; transform: translateX(-50%); width: min(620px, calc(100vw - 28px)); }
.znak b { font-size: 16px; font-weight: 700; } .znak { cursor: pointer; }
.x { position: absolute; right: 12px; top: 12px; width: 32px; height: 32px; border-radius: 50%; background: #56607c55; font-size: 18px; line-height: 1; } .karta p.blad { color: #ffb3a0; margin: 12px 0 0; }
.wejscie { position: fixed; inset: 0; z-index: 2147482999; pointer-events: none; display: grid; place-items: center; background: #0a0f20; animation: gasnie 2.4s ease-in forwards; } .wejscie .luk { width: 18px; height: 24px; transform: scale(9); animation: rosnie 2.4s cubic-bezier(.6, 0, .9, .4) forwards; filter: brightness(1.3); }
@keyframes gasnie { 0%, 45% { opacity: 1; } 100% { opacity: 0; } } @keyframes rosnie { 0% { transform: scale(5); } 40% { transform: scale(7); } 100% { transform: scale(90); } }
@media (prefers-reduced-motion: reduce) { .wejscie { display: none; } }`;

if (gra) {
  const skad = q.get('portal'), portal = /^[a-z0-9-]{2,48}$/.test(skad ?? '') && skad !== gra ? skad : null; if (portal) sesja('portal', portal); if (q.get('jezyk')) sesja('jezyk', q.get('jezyk'));
  // `portal` znika z adresu: odświeżenie strony to nie drugie przejście.
  if (portal) { q.delete('portal'); history.replaceState(history.state, '', `${location.pathname}${q.size ? `?${q}` : ''}${location.hash}`); }
  const gosp = el('div'); gosp.setAttribute('translate', 'no'); const cien = gosp.attachShadow({ mode: 'open' }), st = el('style'); st.textContent = STYL; cien.append(st);
  // Klawisze i kliknięcia w karcie nie sterują grą pod spodem.
  for (const z of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'mousedown', 'click', 'wheel', 'touchstart', 'touchend']) gosp.addEventListener(z, (e) => e.stopPropagation());
  let przedmioty = [], karta = null, znak = null, podpisany = false;
  const dom = () => sesja('portal') ?? przedmioty[0]?.gra ?? null;
  // ── wolne miejsce: ile pikseli przycisków, pól i nagłówków gry leży pod prostokątem ──
  const tresc = () => { const l = []; for (const e of document.querySelectorAll('button, a[href], input, select, textarea, summary, label, h1, h2, [role="button"]')) { const r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue; if (e.checkVisibility && !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue; l.push(r); } return l; };
  const zakrywa = (e, l) => { const a = e.getBoundingClientRect(), m = 6; let s = 0; for (const r of l) s += Math.max(0, Math.min(a.right + m, r.right) - Math.max(a.left - m, r.left)) * Math.max(0, Math.min(a.bottom + m, r.bottom) - Math.max(a.top - m, r.top)); return s; };
  const UKLADY = ['', 'dol', 'gora', 'pas'];
  /** Ustawia kartę tam, gdzie zasłania najmniej; oddaje, ile zasłania. */
  function ustawKarte() { const l = tresc(); let naj = null; for (const u of UKLADY) { karta.className = `karta ${u}`; const s = zakrywa(karta, l); if (!naj || s < naj.s) naj = { u, s }; if (!s) break; } karta.className = `karta ${naj.u}`; return naj.s; }
  function ustawZnak() { if (!znak) return; const l = tresc(); let naj = null; for (const y of [42, 28, 60, 74, 14, 86]) { znak.style.top = `${y}%`; const s = zakrywa(znak, l); if (!naj || s < naj.s) naj = { y, s }; if (!s) break; } znak.style.top = `${naj.y}%`; }
  let zegarOkna = 0; addEventListener('resize', () => { clearTimeout(zegarOkna); zegarOkna = setTimeout(() => (karta ? ustawKarte() : ustawZnak()), 150); });
  const zamknij = () => { karta?.remove(); karta = null; rysuj(); znak?.focus(); };
  function rysuj() {
    znak?.remove(); znak = null; if (karta || !dom()) return; znak = el('button', 'znak'); znak.append(el('i')); if (podpisany) znak.append(el('b', '', t('Portal', 'Portal'))); if (przedmioty.length) znak.append(el('span', '', String(przedmioty.length))); znak.title = przedmioty.length ? t(`Ekwipunek z portalu: ${przedmioty.length}`, `Gear from the portal: ${przedmioty.length}`) : t('Portal powrotny', 'The way back'); znak.setAttribute('aria-label', znak.title); znak.onclick = () => { podpisany = false; otworz(); }; cien.append(znak); ustawZnak();
  }
  /** `samo` = po przejściu portalem: zasłoniłaby menu → zostaje zakładka z podpisem. */
  function otworz(samo = false) {
    karta?.remove(); znak?.remove(); znak = null; const g = dom(); karta = el('section', 'karta'); karta.setAttribute('role', 'dialog'); const h = el('h2', '', przedmioty.length ? t('Ekwipunek z portalu', 'Gear from the portal') : t('Portal powrotny', 'The way back')); karta.setAttribute('aria-label', h.textContent);
    const x = el('button', 'x', '×'); x.setAttribute('aria-label', t('Zamknij', 'Close')); x.onclick = zamknij; const nick = przedmioty[0]?.token?.katedra?.nick, moce = (Array.isArray(window.__grvMoce) ? window.__grvMoce : []).filter((m) => typeof m?.pl === 'string' && typeof m?.en === 'string');
    karta.append(h, x, el('p', '', przedmioty.length ? t(`Drużyna przyniosła to z ${nazwa(przedmioty[0].gra)}.${nick ? ` Pieczęć: Katedra ${nick}.` : ''} ${moce.length ? 'Dopóki tu są, działają:' : 'W tej grze przedmioty nie mają mocy, ale są bezpieczne i czekają na powrót.'}`, `The party brought this from ${nazwa(przedmioty[0].gra)}.${nick ? ` Seal: Cathedral ${nick}.` : ''} ${moce.length ? 'While they are here, they give you:' : 'These items have no powers in this game, but they are safe and ready to go back.'}`) : t('Drużyna przeszła bez ekwipunku.', 'The party came through without gear.')));
    if (przedmioty.length && moce.length) { const l = el('ul', 'moce'); for (const m of moce) l.append(el('li', '', EN ? m.en : m.pl)); karta.append(l); }
    if (przedmioty.length) { const l = el('ul'); for (const p of przedmioty) { const li = el('li'), o = p.token?.przedmiot; li.append(el('b', '', o ? (EN ? o.nazwa.en : o.nazwa.pl) : p.id)); const opis = o?.opis && (EN ? o.opis.en : o.opis.pl); if (opis && !moce.length) li.append(el('span', '', opis)); l.append(li); } karta.append(l); }
    const w = el('button', 'wroc', przedmioty.length ? t(`Wróć do ${nazwa(g)} z ekwipunkiem`, `Return to ${nazwa(g)} with the gear`) : t(`Wróć do ${nazwa(g)}`, `Return to ${nazwa(g)}`)), blad = el('p', 'blad'); blad.hidden = true; blad.setAttribute('role', 'alert');
    w.onclick = async () => { w.disabled = true; blad.hidden = true; try { if (przedmioty.some((p) => p.gra === g)) await api('/przywolaj', { gra: g }); location.href = `/apki/${g}/index.html${EN ? '?jezyk=en' : ''}`; } catch (e) { w.disabled = false; blad.textContent = e.message || t('Most nie odpowiada. Ekwipunek zostaje tutaj.', 'The Bridge is silent. The gear stays here.'); blad.hidden = false; } };
    karta.append(w, blad); karta.addEventListener('keydown', (e) => { if (e.key === 'Escape') zamknij(); }); cien.append(karta); if (ustawKarte() > 0 && samo === true) { karta.remove(); karta = null; podpisany = true; rysuj(); return; } w.focus({ preventScroll: true });
  }
  // Gracz zajął się grą (klik poza kartą) → karta zwija się do zakładki i nie odbiera mu fokusu.
  addEventListener('pointerdown', (e) => { if (karta && e.target !== gosp) { karta.remove(); karta = null; rysuj(); } }, true);
  async function odswiez() {
    let l; try { l = (await api(`?w=${gra}`)).przedmioty.filter((p) => p.gra !== gra); } catch { return; }
    const zmiana = JSON.stringify(l.map((p) => p.nr)) !== JSON.stringify(przedmioty.map((p) => p.nr)); przedmioty = l; window.__grv = { gra, przedmioty: l.map((p) => ({ nr: p.nr, id: p.id, z: p.gra, przedmiot: p.token?.przedmiot ?? null })) }; if (zmiana) window.dispatchEvent(new CustomEvent('grv:ekwipunek', { detail: window.__grv })); if (zmiana && karta) otworz(); else rysuj();
  }
  const start = async () => {
    document.body.append(gosp); if (portal) { const w = el('div', 'wejscie'); w.append(el('div', 'luk')); w.addEventListener('animationend', (e) => { if (e.target === w) w.remove(); }); cien.append(w); }
    await odswiez(); if (portal) setTimeout(() => otworz(true), matchMedia('(prefers-reduced-motion: reduce)').matches ? 200 : 2300);
  };
  if (document.body) void start(); else addEventListener('DOMContentLoaded', start);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void odswiez(); }); addEventListener('focus', () => void odswiez());
}
