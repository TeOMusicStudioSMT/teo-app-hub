/** 🌳 Żywe Drzewo Katedry: podpisy, panel węzła i edytor synaps. Dane i zapis: /api/drzewo (services/DrzewoKatedry.js). */
const $ = (s) => document.querySelector(s), API = '/api/drzewo', spokojnie = matchMedia('(prefers-reduced-motion:reduce)').matches;
const STANY = { dziala: 'działa', spi: 'śpi', brak: 'brakuje', 'nie-wiadomo': 'nie wiadomo', jest: '' };
/** Element z dziećmi; tekst zawsze jako tekst, nigdy jako HTML. */
function el(t, a = {}, ...d) { const e = document.createElement(t); for (const [k, w] of Object.entries(a)) { if (w === undefined || w === false || w === null) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), w); else if (k === 'class') e.className = w; else e.setAttribute(k, w === true ? '' : w); } e.append(...d.flat().filter((x) => x !== null && x !== undefined && x !== false)); return e; }
async function api(u = '', o) { let r; try { r = await fetch(API + u, o && { method: o.metoda ?? 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o.dane ?? {}) }); } catch { throw new Error('Most nie odpowiada. Sprawdź, czy Katedra jest uruchomiona.'); } const j = await r.json().catch(() => null); if (!j) throw new Error('Most nie zna jeszcze Drzewa. Uruchom go ponownie.'); if (!j.success) throw new Error(j.message ?? 'Coś poszło nie tak.'); return j; }
let zegarWiesci; const wiesc = (t) => { const w = $('#wiesc'); w.textContent = t; w.classList.add('widac'); clearTimeout(zegarWiesci); zegarWiesci = setTimeout(() => w.classList.remove('widac'), 6500); };

let dane = null, scena = null, wybrany = null, luk = null, zrodlo = null, zakladka = 'historia', skad = null, tylkoLista = innerWidth < 760; const segmenty = new Map(), guziki = new Map(), zworniki = new Map(), mysz = { x: 0, y: 0 };
const nazwa = (id) => segmenty.get(id)?.nazwa ?? id, para = (x) => `${nazwa(x.z)} → ${nazwa(x.do)}`, zrosniete = (a, b) => dane.wrosniete.some((w) => (w.z === a && w.do === b) || (w.z === b && w.do === a));
const zadziala = (a, b) => dane.mozliwe.some((m) => (m.z === a && m.do === b) || (m.z === b && m.do === a)), polaczone = (a, b) => dane.polaczenia.some((m) => (m.z === a && m.do === b) || (m.z === b && m.do === a));

/** Para, która po połączeniu od razu coś robi. */
const dziala = (a, b) => a !== b && zadziala(a, b) && !polaczone(a, b) && !zrosniete(a, b);
async function wczytaj() { dane = await api(); segmenty.clear(); segmenty.set('korzen', { id: 'korzen', barwa: '38 82%', znak: '⛪', ...dane.korzen }); for (const p of dane.pnie) { segmenty.set(p.id, { ...p, pien: p.id }); for (const g of p.galezie) segmenty.set(g.id, { ...g, pien: p.id, barwa: p.barwa }); } pokazLegende(); if (scena) { scena.ustaw(dane); przyciski(); } lista(); odswiezWybor(); }
const pokazLegende = () => { $('#legenda .zapis').hidden = !dane.polaczenia.some((x) => !x.dziala); };
const kropka = (s) => el('i', { class: `stan ${s.stan === 'dziala' ? '' : s.stan}`, title: s.tekst || STANY[s.stan], 'aria-hidden': true });

// ── widok 3D ──
function przyciski() {
    const W = $('#wezly'); for (const s of segmenty.values()) { let b = guziki.get(s.id); if (!b) { b = el('button', { type: 'button', class: `wezel ${s.id === 'korzen' ? 'korzen' : s.galezie ? 'pien' : ''}`, onclick: () => klik(s.id) }); guziki.set(s.id, b); W.append(b); } b.replaceChildren(el('span', {}, kropka(s), s.nazwa, s.znacznik && el('small', { class: 'znacznik' }, s.znacznik))); b.setAttribute('aria-label', `${s.nazwa}${STANY[s.stan] ? `, ${STANY[s.stan]}` : ''}${s.znacznik ? `, ${s.znacznik}` : ''}`); }
    const ids = new Set(dane.polaczenia.map((x) => x.id)); for (const [id, b] of zworniki) if (!ids.has(id)) { b.remove(); zworniki.delete(id); }
    for (const x of dane.polaczenia) { let b = zworniki.get(x.id); if (!b) { b = el('button', { type: 'button', onclick: () => pokazLuk(x.id) }); zworniki.set(x.id, b); W.append(b); } b.className = `zwornik ${x.dziala ? (x.wynik?.ok === false ? 'klopot' : '') : 'zapis'}`; b.title = para(x); b.setAttribute('aria-label', `Synapsa ${para(x)}`); }
}
function naKlatke({ wezel, luk: miejsceLuku }) {
    for (const [id, b] of guziki) { const m = wezel(id); if (!m) continue; b.hidden = !m.gotowy; if (!m.gotowy) continue; b.style.transform = `translate(${m.x.toFixed(1)}px,${m.y.toFixed(1)}px)`; b.style.setProperty('--r', `${m.r.toFixed(1)}px`); const bok = id !== 'korzen' && !segmenty.get(id)?.galezie && Math.abs(m.kat) > 1.12; b.classList.toggle('lewo', bok && m.kat < 0); b.classList.toggle('prawo', bok && m.kat > 0); }
    for (const [id, b] of zworniki) { const m = miejsceLuku(id); b.hidden = !m; if (m) b.style.transform = `translate(${m.x.toFixed(1)}px,${m.y.toFixed(1)}px)`; }
    if (zrodlo) { const m = wezel(zrodlo); if (m) $('#nitka path').setAttribute('d', `M${m.x.toFixed(0)} ${m.y.toFixed(0)} Q${((m.x + mysz.x) / 2).toFixed(0)} ${((m.y + mysz.y) / 2 + 40).toFixed(0)} ${mysz.x} ${mysz.y}`); }
}
addEventListener('pointermove', (e) => { mysz.x = e.clientX; mysz.y = e.clientY; });

// ── wybór i łączenie ──
function klik(id) { if (zrodlo) { if (id === zrodlo) return koniecLaczenia(); if (id === 'korzen') return wiesc('Korzeń zasila wszystko. Wybierz któryś z segmentów.'); return void polacz(zrodlo, id); } otworz(id); }
function odswiezWybor() { for (const [id, b] of guziki) { b.classList.toggle('wybrany', id === wybrany || id === zrodlo); b.classList.toggle('cel', !!zrodlo && id !== zrodlo && id !== 'korzen' && dziala(zrodlo, id)); b.classList.toggle('cicho', !!zrodlo && (id === 'korzen' || (id !== zrodlo && zrosniete(zrodlo, id)))); } for (const [id, b] of zworniki) b.classList.toggle('wybrany', id === luk); $('#nitka').style.display = zrodlo ? '' : 'none'; scena?.wybierz(zrodlo || luk ? [] : wybrany ? [wybrany] : [], luk); }
function laczenie(id) { zrodlo = id; mysz.x = innerWidth / 2; mysz.y = innerHeight / 2; const t = $('#tryb'); t.replaceChildren(`Z czym połączyć ${nazwa(id)}? ${[...segmenty.keys()].some((x) => dziala(id, x)) ? 'Pulsujące segmenty zaczną działać od razu.' : 'Dla tej pary Drzewo zapisze zamiar.'}`, el('button', { type: 'button', onclick: koniecLaczenia }, 'Anuluj')); t.hidden = false; if (!tylkoLista) zamknij(false); odswiezWybor(); }
function koniecLaczenia() { const id = zrodlo; zrodlo = null; $('#tryb').hidden = true; odswiezWybor(); if (id && !wybrany) otworz(id); }
async function polacz(a, b, tak = true) {
    zrodlo = null; $('#tryb').hidden = true;
    try { const o = await api('/polaczenia', { dane: { z: a, do: b, polacz: tak } }); await wczytaj(); if (tak && o.polaczenie) { const wPanelu = dane.polaczenia.find((x) => x.id === o.polaczenie.id)?.wynik; if (o.wynik && !wPanelu) wiesc(o.wynik.tekst); pokazLuk(o.polaczenie.id); } else { wiesc(o.wynik?.tekst ?? 'Rozłączone.'); if (luk) zamknij(); else if (wybrany) otworz(wybrany); } }
    catch (e) { wiesc(e.message); odswiezWybor(); if (!wybrany) otworz(a); }
}

/** 🔀 Ten sam początek synapsy, inna gra na końcu. */
async function przepnij(x, cel) { try { const o = await api('/polaczenia/przepnij', { dane: { id: x.id, do: cel } }), byl = wybrany; await wczytaj(); if (o.polaczenie && luk) pokazLuk(o.polaczenie.id); else if (byl) otworz(byl); else zamknij(); wiesc(o.wynik?.tekst ?? 'Przepięte.'); } catch (e) { wiesc(e.message); } }
const wyborCelu = (x) => x.przepnij?.length ? el('div', { class: 'cele', role: 'group', 'aria-label': `Przepnij ${nazwa(x.z)}` }, el('span', { class: 'maly cichy' }, 'Przepnij na:'), x.przepnij.map((c) => el('button', { type: 'button', title: c.zrosla ? `W ${nazwa(c.id)} radio gra zawsze. Ta gra wróci do swojej muzyki.` : undefined, disabled: !c.zrosla && polaczone(x.z, c.id), onclick: (e) => { for (const b of e.currentTarget.parentElement.querySelectorAll('button')) b.disabled = true; void przepnij(x, c.id); } }, nazwa(c.id), c.zrosla && ' (tylko tam)'))) : null;

// ── panel ──
const PANEL = $('#panel'); function naPanel(b, ...d) { PANEL.style.setProperty('--b', b); PANEL.replaceChildren(el('button', { type: 'button', class: 'zamknij', 'aria-label': 'Zamknij', onclick: () => zamknij() }, '✕'), ...d.flat().filter(Boolean)); if (PANEL.hidden) skad = document.activeElement; PANEL.hidden = false; scena?.panel(innerWidth > 900 ? PANEL.offsetWidth : 0); }
function zamknij(wroc = true) { PANEL.hidden = true; wybrany = luk = null; scena?.panel(0); odswiezWybor(); if (wroc) skad?.focus?.(); }
const opisSynapsy = (x, skrot = false) => el('div', { class: `synapsa ${x.dziala ? '' : 'zapis'}` }, skrot && el('b', {}, para(x)), el('span', { class: 'maly cichy' }, x.opis), x.wynik && el('p', { class: `maly ${x.wynik.ok ? '' : 'klopot-tekst'}` }, x.wynik.tekst), wyborCelu(x), skrot && el('button', { type: 'button', class: 'rozlacz', onclick: () => polacz(x.z, x.do, false) }, 'Rozłącz'));
function pokazLuk(id) { const x = dane.polaczenia.find((y) => y.id === id); if (!x) return; wybrany = null; luk = id; naPanel('38 80%', el('h2', { tabindex: -1 }, para(x)), opisSynapsy(x), el('div', { class: 'rzad' }, el('button', { type: 'button', class: 'guzik', onclick: () => polacz(x.z, x.do, false) }, 'Rozłącz'), el('button', { type: 'button', class: 'guzik drugi', onclick: () => otworz(x.do) }, `Otwórz: ${nazwa(x.do)}`)), el('p', { class: 'maly cichy' }, `Połączone ${dzien(x.od)}.`)); odswiezWybor(); }
const dzien = (k) => new Date(k).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' }), dzienKrotko = (k) => new Date(k).toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit' });
async function otworz(id) {
    wybrany = id; luk = null; odswiezWybor(); const s = segmenty.get(id); if (id === 'korzen') return naPanel(s.barwa, el('h2', { tabindex: -1 }, s.nazwa), el('p', {}, s.opis), stan(s), el('h3', {}, 'Konary'), ...dane.pnie.map((p) => el('p', {}, kropka(p), el('b', {}, p.nazwa), ` ${p.opis}`)));
    naPanel(s.barwa, el('h2', { tabindex: -1 }, s.nazwa), el('p', { class: 'cichy' }, 'Czytam węzeł…')); PANEL.scrollTop = 0; let w; try { w = (await api(`/wezel/${id}`)).wezel; } catch (e) { if (wybrany === id) naPanel(s.barwa, el('h2', { tabindex: -1 }, s.nazwa), el('p', { class: 'klopot-tekst' }, e.message)); return; } if (wybrany !== id) return; const naTym = document.activeElement === document.body; pokazWezel(s, w); if (naTym) PANEL.querySelector('h2').focus({ preventScroll: true });
}
const stan = (s) => s.tekst || STANY[s.stan] ? el('p', { class: 'maly' }, kropka(s), s.tekst || STANY[s.stan]) : null;
function pokazWezel(s, w) {
    const wrosle = dane.wrosniete.filter((x) => x.z === s.id || x.do === s.id), T = { historia: 'Historia', ...(w.gra && !w.gdd ? {} : { kierunki: 'Kierunki' }), ...(w.gdd ? { gdd: 'GDD' } : w.brief ? { gdd: 'Brief' } : {}) }; if (!T[zakladka]) zakladka = 'historia'; const tresc = el('div', { role: 'tabpanel' });
    const taby = el('div', { class: 'zakladki', role: 'tablist' }, Object.entries(T).map(([k, n]) => el('button', { type: 'button', role: 'tab', 'aria-selected': String(k === zakladka), 'data-z': k, onclick: () => { zakladka = k; for (const b of taby.children) b.setAttribute('aria-selected', String(b.dataset.z === k)); tresc.replaceChildren(...TRESC[k](s, w)); } }, n)));
    naPanel(s.barwa, el('h2', { tabindex: -1 }, s.nazwa), el('p', {}, s.opis), stan(s),
        w.czekaNaUdostepnienie && el('p', { class: 'maly klopot-tekst' }, 'Zbudowana jest nowsza wersja niż ta, którą widzą inne Katedry. Udostępnij grę ponownie w Marketplace.'), w.gra && !w.gdd && el('p', { class: 'maly klopot-tekst' }, 'Ta gra nie ma jeszcze GDD.'),
        el('div', { class: 'rzad' }, w.link && s.stan !== 'brak' && el('a', { class: 'guzik', href: w.link, target: '_blank', rel: 'noopener' }, w.gra ? 'Zagraj' : 'Otwórz'), el('button', { type: 'button', class: 'guzik drugi', onclick: () => laczenie(s.id) }, 'Połącz z innym segmentem')),
        (w.polaczenia.length || wrosle.length) && el('h3', {}, 'Synapsy'), ...w.polaczenia.map((x) => opisSynapsy(x, true)), ...wrosle.map((x) => el('div', { class: 'synapsa wrosla' }, el('b', {}, para(x)), el('span', { class: 'maly cichy' }, x.opis))), taby, tresc);
    tresc.append(...TRESC[zakladka](s, w));
}
const TRESC = {
    historia: (s, w) => {
        const pole = el('textarea', { id: 'wpis', maxlength: 1000, 'aria-label': 'Twój wpis do historii', placeholder: 'Co warto zapamiętać o tym etapie?' }), KTO = { stado: 'Stado', wpis: 'Ty', zrobione: 'Zrobione', wydanie: 'Wydanie' }; let ile = 14; const ul = el('ul', { class: 'historia' }), wiecej = el('button', { type: 'button', class: 'guzik drugi', onclick: () => { ile += 30; rysuj(); } }, 'Pokaż starsze');
        const rysuj = () => { ul.replaceChildren(...w.historia.slice(0, ile).map((h) => el('li', {}, el('time', { datetime: h.kiedy, title: new Date(h.kiedy).toLocaleString('pl-PL') }, dzienKrotko(h.kiedy)), el('span', {}, KTO[h.rodzaj] && el('span', { class: 'kto', title: h.model }, `${KTO[h.rodzaj]}: `), h.tresc, h.rodzaj === 'wpis' && el('button', { type: 'button', onclick: () => api(`/wezel/${s.id}/wpis?kiedy=${encodeURIComponent(h.kiedy)}`, { metoda: 'DELETE' }).then(() => otworz(s.id), (e) => wiesc(e.message)) }, 'Usuń'))))); wiecej.hidden = w.historia.length <= ile; }; rysuj();
        const zapisz = el('button', { type: 'button', class: 'guzik', onclick: async () => { zapisz.disabled = true; try { await api(`/wezel/${s.id}/wpis`, { dane: { tresc: pole.value } }); await otworz(s.id); } catch (e) { wiesc(e.message); zapisz.disabled = false; } } }, 'Dopisz');
        const stado = w.gra && el('button', { type: 'button', class: 'guzik drugi', disabled: w.stadoPisze, title: 'Tytuły ostatnich zmian w kodzie idą do darmowego modelu w chmurze', onclick: async () => { stado.disabled = true; stado.textContent = 'Stado czyta zmiany…'; try { wiesc((await api(`/wezel/${s.id}/meldunek`, {})).tekst); } catch (e) { wiesc(e.message); } if (wybrany === s.id) otworz(s.id); } }, w.stadoPisze ? 'Stado pisze…' : 'Poproś stado o meldunek');
        return [el('div', { style: 'margin:14px 0' }, pole, el('div', { class: 'rzad' }, zapisz, stado)), w.historia.length ? ul : el('p', { class: 'cichy' }, 'Historia jest jeszcze pusta.'), el('div', { class: 'rzad' }, wiecej)];
    },
    kierunki: (s, w) => {
        const pole = el('textarea', { id: 'kierunek', maxlength: 700, 'aria-label': 'Nowy kierunek', placeholder: 'Co ma tu powstać albo się zmienić?' }), dodaj = el('button', { type: 'button', class: 'guzik', onclick: async () => { dodaj.disabled = true; try { await api(`/wezel/${s.id}/kierunek`, { dane: { tresc: pole.value } }); await otworz(s.id); } catch (e) { wiesc(e.message); dodaj.disabled = false; } } }, 'Dodaj kierunek');
        const zadanie = (z, usun) => { const p = el('input', { type: 'checkbox', checked: z.stan === 'gotowe', disabled: z.stan === 'trwa', onchange: async () => { p.disabled = true; try { await api(`/wezel/${s.id}/kierunek/${z.id}`, { dane: { zrobione: p.checked } }); await otworz(s.id); } catch (e) { wiesc(e.message); p.checked = !p.checked; p.disabled = false; } } }); const dlugi = z.tresc.length > 260, txt = el('span', {}, dlugi ? `${z.tresc.slice(0, 260)}…` : z.tresc); return el('li', { class: z.stan === 'gotowe' ? 'gotowe' : '' }, el('label', { title: dlugi ? z.tresc : undefined }, p, txt), usun && el('button', { type: 'button', 'aria-label': `Usuń: ${z.tresc.slice(0, 60)}`, onclick: () => api(`/wezel/${s.id}/kierunek/${z.id}`, { metoda: 'DELETE' }).then(() => otworz(s.id), (e) => wiesc(e.message)) }, 'Usuń')); };
        const gora = el('div', { style: 'margin:14px 0' }, pole, el('div', { class: 'rzad' }, dodaj), w.gra && el('p', { class: 'maly cichy' }, 'Kierunek trafia do GDD tej gry. Widzi go Reżyser w Game Studio, a Kodeks weźmie go przy realizacji planu.'));
        if (w.gra) return [gora, ...kamienie(w, zadanie)]; const otwarte = w.kierunki.filter((k) => k.stan !== 'gotowe'), zrobione = w.kierunki.filter((k) => k.stan === 'gotowe');
        return [gora, otwarte.length ? el('ul', { class: 'zadania' }, otwarte.map((k) => zadanie(k, true))) : el('p', { class: 'cichy' }, w.kierunki.length ? 'Wszystko zrobione. Dopisz następny cel.' : 'Ten węzeł nie ma jeszcze kierunku.'), zrobione.length ? el('details', {}, el('summary', { class: 'gotowy' }, 'Zrobione', el('span', {}, zrobione.length)), el('ul', { class: 'zadania' }, zrobione.map((k) => zadanie(k, true)))) : null].filter(Boolean);
    },
    gdd: (_s, w) => w.gdd ? [el('p', { class: 'maly cichy' }, `${w.gdd.gatunek}. Ostatnia zmiana: ${dzien(w.gdd.zmieniono)}.`), ...sekcje(w.gdd.sekcje)] : [el('p', { class: 'cel-studia' }, w.brief.cel), ...sekcje(w.brief.sekcje)],
};
const sekcje = (l) => l.flatMap((x) => [el('h3', {}, x.nazwa), el('p', {}, x.tekst)]);
const kamienie = (w, zadanie) => [...w.kamienie.map((k) => el('details', { open: k.stan === 'w toku' || k.zadania.some((z) => z.swoj && z.stan !== 'gotowe') }, el('summary', { class: k.stan === 'gotowy' ? 'gotowy' : '' }, k.tytul, el('span', {}, `${k.gotowe} z ${k.zadan}`)), k.opis && el('p', { class: 'maly cichy' }, k.opis), el('ul', { class: 'zadania' }, k.zadania.map((z) => zadanie(z, z.swoj))))), w.biegi.length ? el('h3', {}, 'Modele, które tu biegły') : null, ...w.biegi.map((b) => el('p', { class: 'maly' }, `${b.punkty} punktów: ${b.model}`))].filter(Boolean);

// ── lista: klawiatura, wąski ekran, brak WebGL ──
function lista() { $('#lista').replaceChildren(el('div', { class: 'lista-siatka' }, dane.pnie.map((p) => el('div', { class: 'konar', style: `--b:${p.barwa}` }, el('button', { type: 'button', class: 'glowny', onclick: () => klik(p.id) }, kropka(p), p.nazwa), p.galezie.map((g) => el('button', { type: 'button', onclick: () => klik(g.id) }, kropka(g), el('b', {}, g.nazwa), el('small', {}, g.opis))))), el('div', { class: 'konar', style: '--b:38 80%' }, el('h2', {}, 'Synapsy'), dane.polaczenia.map((x) => opisSynapsy(x, true)), !dane.polaczenia.length && el('p', { class: 'cichy' }, 'Nic nie jest połączone. Otwórz segment i wybierz „Połącz z innym segmentem”.')))); }
function widok(l) { tylkoLista = l; $('#lista').hidden = !l; $('#scena').style.visibility = l ? 'hidden' : ''; document.body.classList.toggle('z-lista', l); const b = $('#przelacz'); b.textContent = l ? 'Pokaż drzewo' : 'Pokaż listę'; b.setAttribute('aria-pressed', String(l)); }
$('#przelacz').onclick = () => widok(!tylkoLista);
addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (zrodlo) koniecLaczenia(); else if (!PANEL.hidden) zamknij(); });
addEventListener('resize', () => { if (!PANEL.hidden) scena?.panel(innerWidth > 900 ? PANEL.offsetWidth : 0); });

async function start() {
    try { const { utworzScene } = await import('./scena.js'); scena = utworzScene($('#scena canvas'), { spokojnie }); scena.naKlatke(naKlatke); } catch (e) { console.warn('Drzewo bez 3D:', e.message); $('#przelacz').hidden = true; tylkoLista = true; }
    widok(tylkoLista); try { await wczytaj(); } catch (e) { widok(true); $('#lista').replaceChildren(el('p', {}, e.message), el('button', { type: 'button', class: 'guzik', onclick: () => location.reload() }, 'Spróbuj ponownie')); return; }
    const q = new URLSearchParams(location.search).get('wezel'); if (q && segmenty.has(q)) otworz(q);
    setInterval(() => { if (!document.hidden && !zrodlo && dane) wczytaj().catch(() => {}); }, 30_000); window.__drzewo = { scena, dane: () => dane, otworz, polacz };
}
void start();
