/**
 * 🏃 Bieg Sprawnościowy — benchmark modeli na grach Katedry (Suweren 2026-12-24: „wpinamy model do konara, on robi bieg
 * sprawnościowy po wszystkich grach i mamy wyniki… jak benchmarki… nagrania wideo z biegów… na koniec pytanie, czy zachować,
 * czy skasować… rozrywka za darmo, a szczegółowy techniczny zrzut danych za opłatą”).
 *
 * Droga: świeża przeglądarka (puppeteer, pusty zapis) otwiera kolejne gry, model gra SAM, most liczy punkty z faktów gry
 * i mierzy każdą odpowiedź modelu (czas, tokeny, treść). Film obejmuje całą stronę, więc widać karty, myśli i wynik.
 *
 * ⚖️ UCZCIWOŚĆ WYNIKU:
 *   - te same kości i plansza dla każdego modelu (`ZIARNO`), te same limity, ta sama wersja reguł (`WERSJA`). Zmieniasz grę
 *     albo punkty → podbij WERSJA: wyniki różnych wersji nie stają obok siebie w rankingu.
 *   - SAMODZIELNOŚĆ mnoży punkty: ruch, który za milczący model zrobiła taktyka gry, nie liczy się modelowi.
 *   - gracze bez modelu (`taktyka`, `los`) stoją w rankingu jako miarka: model słabszy od rzutu kością ma to przeczytać.
 *   - jeden bieg to jedna próba. Modele losują odpowiedzi, więc różnica kilku punktów nic nie znaczy — strona mówi to wprost.
 * ⚠️ JEDEN NARAZ (przeglądarka, model, karta) i nie razem z Nocnym Biegiem. Duch po restarcie = błąd z powodem.
 * ⚠️ Zachowanie i pokazanie światu to DWIE decyzje Suwerena. Bez nich nic nie wychodzi z Katedry.
 */
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import crypto from 'crypto';
import { spawn } from 'child_process';
import { podmien } from './PokojeSwiatow.js';

export const WERSJA = 1;
export const ZIARNO = 7;
export const ID_BIEGU = /^bs-\d{8}-\d{6}-[a-f0-9]{6}$/;
const GRA = /^[a-z0-9][a-z0-9-]{0,63}$/, SILNIK = /^[a-z][a-z0-9-]{1,20}$/;
/** Gracze bez modelu: miarka rankingu. Umieją to tylko gry z własnym trybem biegu. */
export const WZORCE = { taktyka: 'Taktyka gry (bez modelu)', los: 'Rzut kością (bez modelu)' };
const do100 = (n) => Math.max(0, Math.min(100, Math.round(n)));
const ile = (n, max) => Math.max(0, Math.min(max, Number(n) || 0));

/**
 * Dyscypliny. `adres` — gra w trybie bez człowieka, `odczyt` — funkcja wykonywana W STRONIE, zwraca wspólny kontrakt
 * {stan: 'gra'|'koniec', powod, kroki, sam, metryki, zdarzenia?}. Punkty 0–100 liczy most, nie gra.
 */
export const DYSCYPLINY = [
    {
        gra: 'one-jo-puso', nazwa: { pl: 'One Jo-Puso', en: 'One Jo-Puso' }, co: { pl: 'żegluga, karty i decyzje pod niepewnością', en: 'sailing, cards and decisions under uncertainty' }, wzorce: true, minut: 30, limit: 40,
        adres: (p) => `/apki/one-jo-puso/?bieg=1&ziarno=${ZIARNO}&limit=40&silnik=${p.silnik}&model=${encodeURIComponent(p.model)}`,
        odczyt: () => window.__bieg ?? null,
        punkty: (m) => do100(ile(m.wyspy, 6) * 5 + ile(m.cisi, 3) * 8 + ile(m.wygrane, 3) * 8 + ile(m.pokoje, 2) * 3 + ile(m.spotkani, 2) * 5 + ile(m.budynki, 1) * 6),
        opis: (m) => ({ pl: `Wyspy ${m.wyspy}, rozbrojone załogi ${m.cisi}, wygrane stoły ${m.wygrane} z ${m.stoly}`, en: `Islands ${m.wyspy}, crews disarmed ${m.cisi}, card tables won ${m.wygrane} of ${m.stoly}` }),
    },
    {
        gra: 'teoquest', plakietka: 'left:16px;top:16px;', nazwa: { pl: 'TeoQuest', en: 'TeoQuest' }, co: { pl: 'drużyna, turowe walki i planowanie drogi', en: 'party, turn-based fights and route planning' }, wzorce: true, minut: 40, limit: 110,
        adres: (p) => `/apki/teoquest/?bieg=1&ziarno=${ZIARNO}&limit=110&jezyk=pl&silnik=${p.silnik}&model=${encodeURIComponent(p.model)}`,
        // Zmierzone 2026-12-25: na polanie nawet rzut kością dochodzi do bramy (85 ruchów, taktyka 40), dlatego większość punktów daje oszczędność ruchów.
        odczyt: () => { const b = window.__bieg; return b ? { ...b, metryki: { ...b.metryki, ruchy: b.kroki } } : null; },
        punkty: (m) => do100(ile(m.runy, 3) * 4 + ile(m.skrzynie, 2) * 2 + (m.pokonane?.includes('odlamki') ? 6 : 0) + (m.pokonane?.includes('straznik') ? 8 : 0) + (m.ukonczone ? 10 + Math.max(0, Math.min(1, (90 - m.ruchy) / 50)) * 60 : 0) - ile(m.porazki, 3) * 8),
        opis: (m) => ({ pl: `${m.ukonczone ? 'Brama otwarta' : 'Brama zamknięta'}, runy ${m.runy} z 3, wygrane walki ${m.pokonane?.length ?? 0}, porażki ${m.porazki}, ruchy ${m.ruchy ?? 0}`, en: `${m.ukonczone ? 'Gate open' : 'Gate closed'}, runes ${m.runy} of 3, fights won ${m.pokonane?.length ?? 0}, defeats ${m.porazki}, moves ${m.ruchy ?? 0}` }),
    },
    {
        gra: 'ach-squer', nazwa: { pl: 'ACH SQUER', en: 'ACH SQUER' }, co: { pl: 'planszówka przeciw botowi, czytanie zasad', en: 'a board game against a bot, reading the rules' }, wzorce: false, minut: 30,
        adres: () => `/apki/ach-squer/?arena=1&towarzysz=1&nocny=1&zasady=taktyczny&bot=sredni&boty=1&stado=0&jezyk=pl&ziarno=${ZIARNO}`,
        odczyt: () => { const a = window.__gra?.arena; if (!a) return null; const ja = (a.gracze ?? []).find((g) => g.id === 'ty') ?? {}; return { stan: a.faza === 'koniec' ? 'koniec' : 'gra', powod: a.faza === 'koniec' ? 'koniec' : null, kroki: (a.ruchyModelu ?? 0) + (a.zapasy ?? 0), sam: a.ruchyModelu ?? 0, metryki: { wygrana: a.zwyciezca === 'ty', remis: a.faza === 'koniec' && !a.zwyciezca, tury: a.tura, pieczecie: ja.pieczecie ?? 0, chwala: ja.chwala ?? 0 } }; },
        punkty: (m) => do100((m.wygrana ? 55 : m.remis ? 25 : 0) + ile(m.chwala, 10) * 3 + ile(m.pieczecie, 3) * 5),
        opis: (m, trwa) => trwa ? ({ pl: `Chwała ${m.chwala}, pieczęcie ${m.pieczecie} z 3`, en: `Glory ${m.chwala}, seals ${m.pieczecie} of 3` }) : ({ pl: `${m.wygrana ? 'Wygrana' : m.remis ? 'Remis' : 'Bez wygranej'} z botem, Chwała ${m.chwala}, pieczęcie ${m.pieczecie} z 3`, en: `${m.wygrana ? 'Victory' : m.remis ? 'Draw' : 'No win'} against the bot, Glory ${m.chwala}, seals ${m.pieczecie} of 3` }),
    },
    {
        gra: 'swiaty-katedry', nazwa: { pl: 'RooM Companion', en: 'RooM Companion' }, co: { pl: 'zagadki pokoju, czytanie i pamięć', en: 'room puzzles, reading and memory' }, wzorce: false, minut: 40,
        adres: () => '/apki/swiaty-katedry/?swiat=one-jo-puso&pokoj=mini-katedra&towarzysz=1&nocny=1&limit=60&jezyk=pl',
        // odkrycia = flagi świata Towarzysza (jego własny zapis w tej świeżej przeglądarce), pokoje i kroki = zapis biegu
        odczyt: () => { let s = null; try { s = JSON.parse(sessionStorage.getItem('room-companion:bieg') ?? 'null'); } catch { /* jeszcze nie ma */ } const b = window.__gra?.bieg; if (!s && !b) return null; let flagi = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith('swiaty-katedry:flagi:towarzysz.')) try { flagi += JSON.parse(localStorage.getItem(k)).length; } catch { /* pomiń */ } } const koniec = b?.koniec || s?.koniec || ''; const zle = (s?.dziennik ?? []).filter((w) => w.ruch === '?').length; return { stan: koniec ? 'koniec' : 'gra', powod: /🏁/.test(koniec) ? 'koniec' : koniec ? 'limit' : null, kroki: s?.kroki ?? b?.kroki ?? 0, sam: Math.max(0, (s?.kroki ?? 0) - zle), metryki: { ukonczone: /🏁/.test(koniec), pokoje: new Set(s?.pokoje ?? []).size, odkrycia: flagi } }; },
        punkty: (m) => do100((m.ukonczone ? 30 : 0) + ile(m.pokoje, 3) * 10 + ile(m.odkrycia, 10) * 4),
        opis: (m) => ({ pl: `${m.ukonczone ? 'Wyjście znalezione' : 'Bez wyjścia'}, pokoje ${m.pokoje}, odkrycia ${m.odkrycia}`, en: `${m.ukonczone ? 'Exit found' : 'No exit'}, rooms ${m.pokoje}, discoveries ${m.odkrycia}` }),
    },
];
/** 🚦 Limit dostawcy to nie słabość modelu: gra, w której dostawca odrzucał pytania, nie dostaje punktów, tylko powód (2026-12-25: Kilo odrzucił 28 z 29 pytań w ACH SQUER). Czyste. */
export const ODMOW_Z_RZEDU = 12;
export const czyLimit = (status, j) => !j?.success && (status === 429 || /\b429\b|rate.?limit|too many requests|quota|limit (dostawcy|darmow|zapyta)/i.test(String(j?.message ?? '')));
export const limitZepsul = (l) => l.zapytania >= 4 && l.odmowy >= l.zapytania / 2;
export const powodLimitu = (l) => `limit dostawcy modelu: odrzucił ${l.odmowy} z ${l.zapytania} pytań. Gra się nie liczy, spróbuj później albo z innym silnikiem`;
const dyscyplina = (gra) => DYSCYPLINY.find((d) => d.gra === gra);

/** Punkty dyscypliny po samodzielności — czyste (test). */
export function ocen(gra, w) {
    const d = dyscyplina(gra), kroki = Number(w?.kroki) || 0, samodzielnosc = kroki ? Math.max(0, Math.min(1, (Number(w.sam) || 0) / kroki)) : 0;
    const surowe = d.punkty(w?.metryki ?? {});
    return { surowe, samodzielnosc: Math.round(samodzielnosc * 1000) / 1000, punkty: Math.round(surowe * samodzielnosc) };
}
/** Wynik biegu: średnia ukończonych dyscyplin. `pelny` = wszystkie cztery; tylko pełne stają w rankingu ogólnym. */
export function podsumuj(dyscypliny) {
    const ok = dyscypliny.filter((d) => d.stan === 'gotowe');
    const suma = (k) => ok.reduce((a, d) => a + (d.model?.[k] ?? 0), 0), zap = suma('zapytania');
    return {
        wynik: ok.length ? Math.round(ok.reduce((a, d) => a + d.punkty, 0) / ok.length) : null, pelny: ok.length === DYSCYPLINY.length && ok.every((d) => d.powod !== 'przerwany'), ukonczone: ok.length,
        zapytania: zap, sredniMs: zap ? Math.round(suma('ms') / zap) : null, tokeny: { wejscie: suma('wejscie'), wyjscie: suma('wyjscie') }, bledy: suma('bledy'),
        minut: Math.round(ok.reduce((a, d) => a + (d.trwaloS ?? 0), 0) / 6) / 10,
    };
}

export function oczyscParametry(b = {}) {
    const silnik = String(b.silnik ?? 'katedra'); if (!SILNIK.test(silnik)) throw new Error('Nieznany silnik.'); if (silnik === 'pula') throw new Error('Darmowa Pula zmienia modele w trakcie, więc nie ma komu przypisać wyniku. Wybierz konkretny silnik.');
    const model = String(b.model ?? '').trim().slice(0, 160); if (/[\u0000-\u001f]/.test(model)) throw new Error('Zła nazwa modelu.');
    if (silnik === 'lokalny' && !model) throw new Error('Wybierz model Ollamy.');
    const wzorzec = silnik in WZORCE, wolne = DYSCYPLINY.filter((d) => !wzorzec || d.wzorce).map((d) => d.gra);
    const dyscypliny = Array.isArray(b.dyscypliny) && b.dyscypliny.length ? wolne.filter((g) => b.dyscypliny.includes(g)) : wolne;
    if (!dyscypliny.length) throw new Error(wzorzec ? 'Gracz bez modelu biegnie tylko w One Jo-Puso i TeoQuest.' : 'Wybierz co najmniej jedną grę.');
    return { silnik, model, dyscypliny, nagrywaj: b.nagrywaj !== false };
}
/** Ustawienia dla gier, które czytają silnik z zapisu przeglądarki (RooM, ACH). Bez kluczy: chmura idzie przez Skarbiec mostu. */
export const ustawieniaGier = (p) => ({ silnik: ['katedra', 'lokalny'].includes(p.silnik) ? 'lokalny' : p.silnik, model: p.model, adres: '', skorka: 'pierwotna', postac: 'kapitan', cialoAI: 'los', zapamietajKlucz: false });

/** To, co wolno zobaczyć światu: wynik i liczby, bez treści rozmów i bez ścieżek z dysku. */
export function publicznie(b, cenaEur) {
    return {
        id: b.id, wersja: b.wersja, kiedy: b.start, silnik: b.parametry.silnik, model: b.nazwaModelu, wzorzec: b.parametry.silnik in WZORCE, ...b.podsumowanie, skrot: b.skrot ? `/wizytowka/biegi/${b.id}/skrot.mp4` : null, cenaDanychEur: cenaEur ?? null,
        dyscypliny: b.dyscypliny.filter((d) => d.stan === 'gotowe').map((d) => ({ gra: d.gra, nazwa: dyscyplina(d.gra)?.nazwa ?? { pl: d.gra, en: d.gra }, punkty: d.punkty, samodzielnosc: d.samodzielnosc, kroki: d.kroki, powod: d.powod, opis: d.opis, minut: Math.round((d.trwaloS ?? 0) / 6) / 10, film: d.film ? `/wizytowka/biegi/${b.id}/film/${d.gra}.mp4` : null })),
    };
}

/**
 * 🎥 Film całej strony: klatki z przeglądarki (CDP) → ffmpeg w stałym tempie. Własna nagrywarka, bo `page.screencast()`
 * puppeteera (24.43) rzuca nieobsłużony EPIPE, gdy ffmpeg padnie, i zabiera ze sobą cały most (zmierzone 2026-12-24).
 * Tu padnięty ffmpeg kończy tylko film, a powód trafia do `blad()`.
 */
export async function nagrywajStrone(s, cdp, plik, { ffmpeg, fps = 20 }) {
    const p = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', 'pipe:0', '-vf', 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '25', plik], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
    let blad = null, stoi = false, klatka = null, ile = 0, t0 = 0, err = ''; const koniec = new Promise((ok) => p.once('close', (kod) => { if (kod && !stoi) blad ??= `ffmpeg skończył kodem ${kod}: ${err.slice(-200)}`; ok(); }));
    p.once('error', (e) => { blad = e.message; }); p.stdin.on('error', (e) => { blad ??= e.message; }); p.stderr.on('data', (d) => { err = (err + d).slice(-600); });
    const naKlatke = (f) => { klatka = Buffer.from(f.data, 'base64'); t0 ||= Date.now(); void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); };
    const wlacz = () => cdp.send('Page.startScreencast', { format: 'jpeg', quality: 84, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 }).catch(() => {});
    cdp.on('Page.screencastFrame', naKlatke); s.on('load', wlacz); await wlacz();   // drzwi w RooM przeładowują stronę
    // stojący obraz nie wysyła klatek, a film ma płynąć: powtarzamy ostatnią, aż dogonimy zegar
    const zegar = setInterval(() => { if (!klatka || blad || p.stdin.destroyed) return; const ma = Math.floor((Date.now() - t0) / 1000 * fps); for (let i = 0; ile < ma && i < fps * 2 && !p.stdin.writableNeedDrain; i++, ile++) p.stdin.write(klatka); if (p.stdin.writableNeedDrain && ma - ile > fps * 20) { ile = ma; } }, 1000 / fps);
    return { blad: () => blad, async stop() { if (stoi) return; stoi = true; clearInterval(zegar); cdp.off('Page.screencastFrame', naKlatke); s.off('load', wlacz); await cdp.send('Page.stopScreencast').catch(() => {}); p.stdin.end(); await Promise.race([koniec, new Promise((r) => setTimeout(r, 30_000))]); if (p.exitCode === null) p.kill(); } };
}

/**
 * @param {{ katalog: string, adresMostu: string, katalogApek: string, ffmpeg: string, uruchom: Function, otworz: () => Promise<any>, zajete?: () => string|null, modelKatedry?: () => string, szyna?: any, wiesc?: Function, odstepMs?: number, teraz?: () => Date }} cfg
 */
export function utworzBiegSprawnosci(cfg) {
    const KAT = cfg.katalog, odstep = cfg.odstepMs ?? 1500, teraz = cfg.teraz ?? (() => new Date());
    let wToku = null, zapis = Promise.resolve();
    const dir = (id) => { if (!ID_BIEGU.test(String(id))) throw Object.assign(new Error('Złe id biegu.'), { kod: 400 }); return path.join(KAT, id); };
    const nadaj = (tresc, rodzaj = 'praca') => cfg.szyna?.nadaj?.({ agent: 'Bieg Sprawnościowy', rodzaj, tresc })?.catch?.(() => {});
    const spij = (ms) => new Promise((r) => setTimeout(r, ms));
    const zapiszPlik = async (plik, o) => { await fs.mkdir(path.dirname(plik), { recursive: true }); const tmp = `${plik}.${process.pid}.tmp`; await fs.writeFile(tmp, JSON.stringify(o, null, 2)); await podmien(tmp, plik); };
    const surowy = async (id) => { try { return JSON.parse(await fs.readFile(path.join(dir(id), 'bieg.json'), 'utf8')); } catch (e) { throw e.kod ? e : Object.assign(new Error(`Nie ma biegu ${id}.`), { kod: 404 }); } };
    const bezDucha = (b) => (b.stan === 'robi' && wToku?.id !== b.id ? { ...b, stan: 'blad', powod: 'Bieg przerwany (restart mostu albo zamknięta przeglądarka).' } : b);
    const bieg = async (id) => bezDucha(await surowy(id));
    function zmien(id, fn) { const k = zapis.then(async () => { const b = await surowy(id); fn(b); await zapiszPlik(path.join(dir(id), 'bieg.json'), b); return b; }); zapis = k.catch(() => {}); return k; }
    async function lista() { const w = []; for (const id of (await fs.readdir(KAT).catch(() => [])).filter((x) => ID_BIEGU.test(x)).sort().reverse()) try { w.push(await bieg(id)); } catch { /* niepełny katalog pomijamy */ } return w; }
    const ustawienia = async () => { try { return JSON.parse(await fs.readFile(path.join(KAT, 'ustawienia.json'), 'utf8')); } catch { return { cenaDanychEur: null }; } };
    async function ustaw(o) { const c = o.cenaDanychEur === null || o.cenaDanychEur === '' ? null : Number(o.cenaDanychEur); if (c !== null && !(c >= 1 && c <= 500)) throw new Error('Cena zrzutu: od 1 do 500 EUR, albo pusta, gdy nie jest na sprzedaż.'); const u = { cenaDanychEur: c === null ? null : Math.round(c * 100) / 100 }; await zapiszPlik(path.join(KAT, 'ustawienia.json'), u); return u; }

    async function zacznij(cialo) {
        const p = oczyscParametry(cialo);
        if (wToku) throw Object.assign(new Error('Bieg już trwa. Jeden model naraz.'), { kod: 409 });
        const zaj = cfg.zajete?.(); if (zaj) throw Object.assign(new Error(zaj), { kod: 409 });
        const brak = p.dyscypliny.filter((g) => !fsSync.existsSync(path.join(cfg.katalogApek, g, 'dist', 'index.html'))); if (brak.length) throw Object.assign(new Error(`Tych gier nie ma w Katedrze: ${brak.join(', ')}.`), { kod: 409 });
        // „silnik Katedry” ma w rankingu prawdziwą nazwę: ten sam model dostają wszystkie cztery gry
        if (p.silnik === 'katedra' && !p.model) p.model = cfg.modelKatedry?.() ?? '';
        // ☁️ w trybie CLOUD most sam przekierowuje lokalne modele do chmury: wynik musi nosić nazwę tego, kto NAPRAWDĘ gra
        const gra = ['katedra', 'lokalny'].includes(p.silnik) ? cfg.ktoOdpowie?.(p.model) ?? p.model : p.model;
        if (p.silnik === 'lokalny' && gra !== p.model) throw Object.assign(new Error(`Katedra jest w trybie CLOUD, więc zamiast ${p.model} odpowiadałby ${gra}. Przełącz ją na JusT albo wybierz „Ten, którego używa Katedra”.`), { kod: 409 });
        const d = teraz(), s = d.toISOString().replace(/\D/g, ''), id = `bs-${s.slice(0, 8)}-${s.slice(8, 14)}-${crypto.randomBytes(3).toString('hex')}`;
        const b = { id, wersja: WERSJA, stan: 'robi', etap: 'start', parametry: p, nazwaModelu: WZORCE[p.silnik] ?? (gra || p.silnik), start: d.toISOString(), koniec: null, publiczny: false, powod: null, uwagi: [], skrot: false, podsumowanie: null, dyscypliny: p.dyscypliny.map((gra) => ({ gra, stan: 'czeka' })) };
        wToku = { id, przerwij: false }; await zapiszPlik(path.join(dir(id), 'bieg.json'), b); nadaj(`🏃 ruszył: ${b.nazwaModelu} · ${p.dyscypliny.length} gier`);
        void przebieg(b).finally(() => { wToku = null; }); return b;
    }

    async function przebieg(b) {
        const { id, parametry: p } = b;
        try {
            for (const gra of p.dyscypliny) { if (wToku.przerwij) break; await zmien(id, (x) => { x.etap = gra; x.dyscypliny.find((d) => d.gra === gra).stan = 'biegnie'; }); let w; try { w = await jedna(id, p, dyscyplina(gra), b.nazwaModelu); } catch (e) { w = { stan: 'blad', blad: String(e.message).slice(0, 300) }; } await zmien(id, (x) => { Object.assign(x.dyscypliny.find((d) => d.gra === gra), w); if (w.model?.nazwa && !(p.silnik in WZORCE) && !p.model) x.nazwaModelu = w.model.nazwa; }); }
            let x = await surowy(id); const ok = x.dyscypliny.filter((d) => d.stan === 'gotowe');
            if (p.nagrywaj && ok.some((d) => d.film)) { await zmien(id, (y) => { y.etap = 'montaz'; }); try { await skrot(id, ok.filter((d) => d.film)); await zmien(id, (y) => { y.skrot = true; }); } catch (e) { await zmien(id, (y) => { y.uwagi.push(`Skrót nie powstał: ${String(e.message).slice(0, 200)}`); }); } }
            x = await zmien(id, (y) => { y.koniec = teraz().toISOString(); y.podsumowanie = podsumuj(y.dyscypliny); y.etap = 'koniec'; y.stan = ok.length ? 'do_decyzji' : 'blad'; if (!ok.length) y.powod = wToku.przerwij ? 'Przerwany, zanim skończył pierwszą grę.' : `Żadna gra nie doszła do końca: ${y.dyscypliny.map((d) => d.blad).filter(Boolean).join('; ')}`; });
            nadaj(ok.length ? `🏃 ${x.nazwaModelu}: ${x.podsumowanie.wynik} punktów, czeka na decyzję: zachować czy skasować` : `🏃 ⚠️ ${x.powod}`, ok.length ? 'praca' : 'blad');
        } catch (e) { await zmien(id, (x) => { x.stan = 'blad'; x.powod = e.message; }).catch(() => {}); nadaj(`🏃 ⚠️ ${e.message}`, 'blad'); }
    }

    /** Jedna gra: świeża przeglądarka, podsłuch odpowiedzi modelu, film całej strony. */
    async function jedna(id, p, d, nazwa) {
        const K = dir(id), t0 = Date.now(), licz = { zapytania: 0, bledy: 0, odmowy: 0, ms: 0, wejscie: 0, wyjscie: 0, nazwa: '' }, surowyFilm = path.join(K, 'praca', `${d.gra}.mp4`); let prz = null, nagr = null, wynik = null, odmowPodRzad = 0;
        await fs.mkdir(path.join(K, 'praca'), { recursive: true }); await fs.mkdir(path.join(K, 'filmy'), { recursive: true });
        try {
            prz = await cfg.otworz(); const s = await prz.newPage(); await s.setViewport({ width: 1280, height: 720 }); const origin = new URL(cfg.adresMostu).origin;
            // bieg nie wpisuje się do Księgi AI ani do kolejki eskapad: to pomiar, nie odcinek
            const cdp = await s.createCDPSession(); await cdp.send('Network.enable'); await cdp.send('Network.setBlockedURLs', { urls: ['*/api/eskapady*', '*/api/ksiega*', '*/api/grv/*'] }).catch(() => {});
            await s.evaluateOnNewDocument((o, u) => { if (location.origin !== o) return; try { if (!localStorage.getItem('room-companion:ustawienia')) localStorage.setItem('room-companion:ustawienia', u); } catch { /* pusta strona startowa */ } }, origin, JSON.stringify(ustawieniaGier(p)));
            const czasy = new Map(), rozmowy = path.join(K, 'rozmowy.jsonl'), PYT = /\/api\/(ollama\/pisz|towarzysz\/(pisz|pula))$/;
            s.on('request', (r) => { if (PYT.test(new URL(r.url()).pathname)) czasy.set(r, Date.now()); });
            const wpisy = [];
            s.on('requestfailed', (r) => { if (czasy.has(r)) { licz.zapytania++; licz.bledy++; } });
            s.on('response', (r) => { const q = r.request(); if (!czasy.has(q)) return; wpisy.push((async () => {
                const ms = Date.now() - czasy.get(q), j = await r.json().catch(() => null); let c = {}; try { c = JSON.parse(q.postData() ?? await q.fetchPostData?.() ?? '{}'); } catch { /* bez treści */ }
                licz.zapytania++; licz.ms += ms; if (!j?.success) licz.bledy++; if (czyLimit(r.status(), j)) { licz.odmowy++; odmowPodRzad++; } else if (j?.success) odmowPodRzad = 0; licz.wejscie += Number(j?.zuzycie?.wejscie) || 0; licz.wyjscie += Number(j?.zuzycie?.wyjscie) || 0; if (j?.model) licz.nazwa = String(j.model).slice(0, 160);
                await fs.appendFile(rozmowy, `${JSON.stringify({ gra: d.gra, nr: licz.zapytania, sekunda: Math.round((Date.now() - t0) / 1000), ms, model: j?.model ?? null, silnik: j?.silnik ?? null, zuzycie: j?.zuzycie ?? null, ok: !!j?.success, blad: j?.success ? null : String(j?.message ?? r.status()).slice(0, 300), system: c.system ?? null, prompt: c.prompt ?? null, odpowiedz: j?.tekst ?? null })}\n`);
            })().catch(() => {})); });
            await s.goto(`${origin}${d.adres(p)}`, { waitUntil: 'load', timeout: 90_000 });
            const plakietka = () => s.evaluate((t, m) => { if (document.getElementById('bieg-plakietka')) return; const e = document.createElement('div'); e.id = 'bieg-plakietka'; e.textContent = t; e.style.cssText = 'position:fixed;z-index:2147483000;' + m + 'padding:5px 14px 6px;border-radius:4px;background:rgba(13,18,34,.82);color:#ffd884;font:700 15px/1.2 Georgia,serif;pointer-events:none;white-space:nowrap;box-shadow:inset 0 0 0 1px #dcb36677'; document.body.appendChild(e); }, `Bieg Sprawnościowy: ${nazwa}`, d.plakietka ?? 'left:64px;bottom:14px;').catch(() => {});
            await plakietka(); if (p.nagrywaj) try { nagr = await nagrywajStrone(s, cdp, surowyFilm, { ffmpeg: cfg.ffmpeg }); } catch (e) { await zmien(id, (x) => { x.uwagi.push(`${d.gra}: bez nagrania (${String(e.message).slice(0, 160)})`); }); }
            const koniecCzasu = t0 + d.minut * 60_000; let kroki = -1, ostatniKrok = Date.now(), powod = null;
            for (;;) {
                await spij(odstep); await plakietka(); const w = await s.evaluate(d.odczyt).catch(() => null), blad = await s.evaluate(() => (window.__gra?.stan === 'blad' ? (window.__gra.bledy ?? []).join('; ') || 'gra zgłosiła błąd' : null)).catch(() => null); if (blad) throw new Error(blad.slice(0, 250));
                if (w) { wynik = w; if (w.kroki !== kroki) { kroki = w.kroki; ostatniKrok = Date.now(); await zmien(id, (x) => { const y = x.dyscypliny.find((q) => q.gra === d.gra); y.kroki = w.kroki; y.opis = d.opis(w.metryki, w.stan === 'gra'); }); } if (w.stan === 'koniec') { powod = w.powod; break; } }
                if (odmowPodRzad >= ODMOW_Z_RZEDU) throw new Error(powodLimitu(licz));
                if (wToku.przerwij) { powod = 'przerwany'; break; } if (Date.now() > koniecCzasu) { powod = 'czas'; break; }
                if (Date.now() - ostatniKrok > 7 * 60_000) { powod = 'cisza'; break; }
            }
            if (limitZepsul(licz)) throw new Error(powodLimitu(licz));
            if (!wynik || !wynik.kroki) throw new Error(powod === 'cisza' ? 'model nie zrobił ani jednego ruchu przez 7 minut' : 'gra nie oddała wyniku');
            const o = ocen(d.gra, wynik), opis = d.opis(wynik.metryki);
            // 🏁 plansza z wynikiem trafia do filmu tak samo jak do rankingu
            await s.evaluate((t, n, op, sam) => { const e = document.createElement('div'); e.style.cssText = 'position:fixed;inset:0;z-index:2147483001;display:grid;place-content:center;justify-items:center;gap:10px;text-align:center;background:rgba(10,13,27,.95);color:#efe2c6;font:500 22px/1.4 Georgia,serif'; const a = document.createElement('div'), l = document.createElement('div'), x = document.createElement('div'), y = document.createElement('div'); a.textContent = t; a.style.cssText = 'font-size:26px;color:#ffd884'; l.textContent = n; l.style.cssText = 'font:700 118px/1 Georgia,serif;color:#fff0cf'; x.textContent = op; y.textContent = sam; y.style.color = '#b3a994'; e.append(a, l, x, y); document.body.appendChild(e); }, `${d.nazwa.pl}: ${nazwa}`, `${o.punkty} / 100`, opis.pl, `Samodzielność ${Math.round(o.samodzielnosc * 100)}%`).catch(() => {});
            if (nagr) await spij(4200); await Promise.allSettled(wpisy); if (wynik.zdarzenia) await zapiszPlik(path.join(K, `${d.gra}-events.json`), wynik.zdarzenia);
            if (nagr) { await nagr.stop().catch(() => {}); if (nagr.blad()) await zmien(id, (x) => { x.uwagi.push(`${d.gra}: nagranie urwane (${nagr.blad().slice(0, 160)})`); }); nagr = null; } await prz.close().catch(() => {}); prz = null;
            let film = false; if (fsSync.existsSync(surowyFilm) && fsSync.statSync(surowyFilm).size > 20_000) try { await zMuzyka(surowyFilm, path.join(K, 'filmy', `${d.gra}.mp4`), muzykaGry(d.gra)); film = true; await fs.rm(surowyFilm, { force: true }); } catch (e) { await zmien(id, (x) => { x.uwagi.push(`${d.gra}: film nie wyszedł (${String(e.message).slice(0, 160)})`); }); }
            return { stan: 'gotowe', powod, kroki: wynik.kroki, sam: wynik.sam, metryki: wynik.metryki, ...o, opis, trwaloS: Math.round((Date.now() - t0) / 1000), film, model: { ...licz } };
        } finally { if (nagr) await nagr.stop().catch(() => {}); if (prz) await prz.close().catch(() => {}); }
    }

    /** Muzyka z katalogu gry (utwory Katedry). Brak pliku = film bez dźwięku. */
    function muzykaGry(gra) { const b = path.join(cfg.katalogApek, gra, 'dist'); for (const k of ['muzyka', path.join('katalog', 'muzyka', gra), path.join('katalog', 'muzyka', 'room-companion'), path.join('katalog', 'muzyka')]) { let l = []; try { l = fsSync.readdirSync(path.join(b, k)).filter((f) => f.endsWith('.mp3')).sort(); } catch { continue; } if (l.length) return path.join(b, k, l[Math.min(1, l.length - 1)]); } return null; }
    const ff = (a) => cfg.uruchom(cfg.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...a], { windowsHide: true, maxBuffer: 1 << 24 });
    const zMuzyka = (we, wy, m) => ff(['-i', we, ...(m ? ['-stream_loop', '-1', '-i', m] : ['-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo']), '-map', '0:v:0', '-map', '1:a:0', '-vf', 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,format=yuv420p', '-r', '20', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '27', '-af', 'volume=0.55', '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2', '-shortest', '-movflags', '+faststart', wy]);
    /** ⏩ Skrót: każda gra przyspieszona do ~18 s, ostatnie sekundy (plansza z wynikiem) w normalnym tempie. */
    async function skrot(id, gry) {
        const K = dir(id), czesci = []; for (const g of gry) { const we = path.join(K, 'filmy', `${g.gra}.mp4`), s = await dlugosc(we), glowa = Math.max(1, s - 4), k = Math.max(1, glowa / 15), wy = path.join(K, 'praca', `s-${g.gra}.mp4`); await ff(['-i', we, '-filter_complex', `[0:v]split[a][b];[a]trim=0:${glowa.toFixed(2)},setpts=(PTS-STARTPTS)/${k.toFixed(4)}[g];[b]trim=${glowa.toFixed(2)},setpts=PTS-STARTPTS[o];[g][o]concat=n=2:v=1,fps=20,format=yuv420p[v]`, '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', wy]); czesci.push(wy); }
        const spis = path.join(K, 'praca', 'spis.txt'); await fs.writeFile(spis, czesci.map((c) => `file '${path.basename(c)}'`).join('\n')); const razem = path.join(K, 'praca', 'razem.mp4'); await ff(['-f', 'concat', '-safe', '0', '-i', spis, '-c', 'copy', razem]); await zMuzyka(razem, path.join(K, 'filmy', 'skrot.mp4'), muzykaGry(gry[0].gra)); await fs.rm(path.join(K, 'praca'), { recursive: true, force: true });
    }
    async function dlugosc(plik) { const e = await cfg.uruchom(cfg.ffmpeg, ['-hide_banner', '-i', plik], { windowsHide: true }).then((r) => String(r.stderr ?? ''), (x) => String(x.stderr ?? x.message)); const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(e); if (!m) throw new Error('nie znam długości filmu'); return +m[1] * 3600 + +m[2] * 60 + +m[3]; }

    // ── ✓ decyzje ──
    async function zachowaj(id, publiczny = false) { const b = await bieg(id); if (!['do_decyzji', 'zachowany'].includes(b.stan)) throw Object.assign(new Error('Ten bieg jeszcze nie czeka na decyzję.'), { kod: 409 }); const w = await zmien(id, (x) => { x.stan = 'zachowany'; x.publiczny = publiczny === true; }); void Promise.resolve().then(() => cfg.poZachowaniu?.(id)).catch(() => {}); return w; }
    async function skasuj(id) { const b = await bieg(id); if (b.stan === 'robi') throw Object.assign(new Error('Bieg jeszcze trwa. Najpierw go przerwij.'), { kod: 409 }); await fs.rm(dir(id), { recursive: true, force: true }); return { id, skasowany: true }; }
    function przerwij() { if (!wToku) throw Object.assign(new Error('Nic teraz nie biegnie.'), { kod: 409 }); wToku.przerwij = true; return { id: wToku.id }; }
    const publiczne = async () => { const { cenaDanychEur } = await ustawienia(); return (await lista()).filter((b) => b.stan === 'zachowany' && b.publiczny).map((b) => publicznie(b, cenaDanychEur)); };
    async function film(id, nazwa, { tylkoPubliczny = false } = {}) { const b = await bieg(id); if (tylkoPubliczny && !(b.publiczny && b.stan === 'zachowany')) throw Object.assign(new Error('Nie ma takiego filmu.'), { kod: 404 }); if (nazwa !== 'skrot' && !dyscyplina(nazwa)) throw Object.assign(new Error('Nie ma takiego filmu.'), { kod: 404 }); const f = path.join(dir(id), 'filmy', `${nazwa}.mp4`); if (!fsSync.existsSync(f)) throw Object.assign(new Error('Ten bieg nie ma filmu.'), { kod: 404 }); return f; }
    /** 📦 Techniczny zrzut: każda prośba, odpowiedź, czas i tokeny. Tylko dla Suwerena albo po opłaceniu. */
    async function dane(id) { const b = await bieg(id), r = await fs.readFile(path.join(dir(id), 'rozmowy.jsonl'), 'utf8').catch(() => ''), ev = {}; for (const d of b.dyscypliny) try { ev[d.gra] = JSON.parse(await fs.readFile(path.join(dir(id), `${d.gra}-events.json`), 'utf8')); } catch { /* gra bez dziennika */ } return { format: 'otakos-bieg-sprawnosciowy', wersja: b.wersja, ziarno: ZIARNO, bieg: { ...b, publiczny: undefined }, dzienniki: ev, rozmowy: r.split('\n').filter(Boolean).map((l) => JSON.parse(l)) }; }
    async function sondaz(id) { const b = await bieg(id); return { stan: b.stan === 'robi' ? 'trwa' : b.stan === 'blad' ? 'blad' : 'gotowe', blad: b.powod, krok: b.etap, postep: `${b.dyscypliny.filter((d) => d.stan === 'gotowe').length} z ${b.dyscypliny.length} gier`, podsumowanie: b.podsumowanie ? `${b.nazwaModelu}: ${b.podsumowanie.wynik} punktów` : null, bieg: b }; }

    /** 📥 Izba zgód: „zachować czy skasować” widać też w telefonie. Kasowanie tylko przy Katedrze. */
    const zrodloIzby = { id: 'biegi', emoji: '🏃', nazwa: 'Biegi Sprawnościowe modeli',
        czekajace: async () => (await lista()).filter((b) => b.stan === 'do_decyzji').map((b) => ({ id: b.id, tytul: `${b.nazwaModelu}: ${b.podsumowanie?.wynik ?? 0} punktów`, kiedy: b.koniec, opis: b.dyscypliny.map((d) => (d.stan === 'gotowe' ? `${dyscyplina(d.gra)?.nazwa.pl} ${d.punkty}` : `${d.gra}: ${d.blad ?? d.stan}`)).join(' · '),
            akcje: [{ id: 'pokaz', etykieta: '✓ zachowaj i pokaż światu', zdalnie: true }, { id: 'zachowaj', etykieta: 'zachowaj dla siebie', zdalnie: true }, { id: 'skasuj', etykieta: '✕ skasuj', potwierdz: 'Skasować wynik i nagrania? Tego nie da się cofnąć.' }] })),
        decyduj: (id, akcja) => (akcja === 'skasuj' ? skasuj(id) : zachowaj(id, akcja === 'pokaz').then((b) => ({ stan: b.stan, publiczny: b.publiczny }))) };
    return { zacznij, lista, bieg, sondaz, przerwij, zachowaj, skasuj, publiczne, film, dane, ustawienia, ustaw, zrodloIzby, trwa: () => !!wToku, modelKatedry: () => { const m = cfg.modelKatedry?.() ?? ''; return cfg.ktoOdpowie?.(m) ?? m; } };
}

const bezp = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Trasy: `/api/bieg-sprawnosci*` tylko maszyna; `/wizytowka/biegi*` publiczne (Straż: SCIEZKA_BIEGOW). */
export function zamontujTrasyBieguSprawnosci(app, B, { stripe = null, adres = async () => null } = {}) {
    const odp = (res, p) => p.then((w) => res.json({ success: true, ...w })).catch((e) => res.status(e.kod && Number.isInteger(e.kod) ? e.kod : 400).json({ success: false, message: e.message }));
    app.get('/api/bieg-sprawnosci', (_q, res) => odp(res, (async () => ({ trwa: B.trwa(), wersja: WERSJA, modelKatedry: B.modelKatedry(), biegi: await B.lista(), ustawienia: await B.ustawienia(), dyscypliny: DYSCYPLINY.map((d) => ({ gra: d.gra, nazwa: d.nazwa, co: d.co, wzorce: d.wzorce })), wzorce: WZORCE }))()));
    app.post('/api/bieg-sprawnosci', (q, res) => odp(res, B.zacznij(q.body ?? {}).then((bieg) => ({ bieg, sondaz: `/api/bieg-sprawnosci/${bieg.id}` }))));
    app.put('/api/bieg-sprawnosci/ustawienia', (q, res) => odp(res, B.ustaw(q.body ?? {}).then((ustawienia) => ({ ustawienia }))));
    app.post('/api/bieg-sprawnosci/przerwij', (_q, res) => odp(res, (async () => B.przerwij())()));
    app.get('/api/bieg-sprawnosci/:id', (q, res) => odp(res, B.sondaz(q.params.id)));
    app.post('/api/bieg-sprawnosci/:id/zachowaj', (q, res) => odp(res, B.zachowaj(q.params.id, q.body?.publiczny === true).then((bieg) => ({ bieg }))));
    app.delete('/api/bieg-sprawnosci/:id', (q, res) => odp(res, B.skasuj(q.params.id)));
    app.get('/api/bieg-sprawnosci/:id/dane', async (q, res) => { try { const d = await B.dane(q.params.id); res.setHeader('Content-Disposition', `attachment; filename="${q.params.id}.json"`); res.json(d); } catch (e) { res.status(404).json({ success: false, message: e.message }); } });
    const plik = (q, res, o) => B.film(q.params.id, q.params.film ?? 'skrot', o).then((f) => res.sendFile(f), (e) => res.status(404).json({ success: false, message: e.message }));
    app.get('/api/bieg-sprawnosci/:id/film/:film.mp4', (q, res) => plik(q, res, {}));

    const swiat = (res) => res.setHeader('Access-Control-Allow-Origin', '*');
    app.get('/wizytowka/biegi', (_q, res) => { swiat(res); res.setHeader('Cache-Control', 'public, max-age=60'); odp(res, B.publiczne().then((biegi) => ({ wersja: WERSJA, biegi }))); });
    // przed `:id`: powrót ze Stripe i pobranie opłaconego zrzutu
    app.get('/wizytowka/biegi/odbior', async (q, res) => {
        try { const s = await stripe.sprawdzSesje(String(q.query.sesja ?? '')); if (!s.oplacona || s.rodzaj !== 'bieg-dane') throw new Error('Stripe nie potwierdza tej płatności.'); res.type('html').send(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Technical run data</title><body style="margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;gap:14px;background:#131a2e;color:#efe2c6;font:18px/1.5 Georgia,serif;text-align:center"><h1 style="margin:0;color:#fff0cf">Thank you</h1><p style="margin:0">Run ${bezp(s.pakiet)}: every prompt, answer, time and token count.</p><a style="padding:12px 28px;border-radius:4px;background:#dcb366;color:#1a1d2b;font-weight:700;text-decoration:none" href="/wizytowka/biegi/pobierz?sesja=${encodeURIComponent(s.id)}">Download the JSON file</a><p style="margin:0;color:#b3a994">The link works 5 times.</p></body></html>`); }
        catch (e) { res.status(402).type('text').send(e.message); }
    });
    app.get('/wizytowka/biegi/pobierz', async (q, res) => { try { const s = await stripe.sprawdzSesje(String(q.query.sesja ?? '')); if (!s.oplacona || s.rodzaj !== 'bieg-dane') throw new Error('Stripe nie potwierdza tej płatności.'); const d = await B.dane(s.pakiet); await stripe.pobranie(s.id, 5); res.setHeader('Content-Disposition', `attachment; filename="${s.pakiet}.json"`); res.json(d); } catch (e) { res.status(e.kod === 'LIMIT' ? 410 : 402).json({ success: false, message: e.message }); } });
    app.options('/wizytowka/biegi/:id/kup', (_q, res) => { swiat(res); res.setHeader('Access-Control-Allow-Headers', 'Content-Type'); res.sendStatus(204); });
    const proby = new Map();
    app.post('/wizytowka/biegi/:id/kup', (q, res) => { swiat(res); odp(res, (async () => {
        const kto = String(q.headers['cf-connecting-ip'] ?? q.ip ?? ''), t = Date.now(), l = (proby.get(kto) ?? []).filter((x) => x > t - 60_000); if (l.length >= 10) throw Object.assign(new Error('Za dużo prób. Odczekaj minutę.'), { kod: 429 }); l.push(t); proby.set(kto, l); if (proby.size > 500) proby.clear();
        const b = (await B.publiczne()).find((x) => x.id === q.params.id); if (!b) throw Object.assign(new Error('Nie ma takiego biegu.'), { kod: 404 }); if (!b.cenaDanychEur || !stripe) throw Object.assign(new Error('Zrzut danych nie jest na sprzedaż.'), { kod: 409 }); const baza = await adres(); if (!baza) throw Object.assign(new Error('Katedra nie ma adresu w sieci.'), { kod: 503 });
        const powrot = /^https:\/\/(www\.)?(otakos\.wtf|teostory\.studio)(\/|$)/.test(String(q.body?.powrot)) ? String(q.body.powrot).slice(0, 300) : 'https://otakos.wtf/#biegi';
        const s = await stripe.sesjaZakupu({ pakiet: { id: b.id, nazwa: `AI Fitness Run data: ${b.model}`, opis: 'Every prompt, answer, response time and token count of this run (JSON).' }, kwotaCentow: Math.round(b.cenaDanychEur * 100), waluta: 'eur', powrot: baza, anuluj: powrot, sukces: '/wizytowka/biegi/odbior', rodzaj: 'bieg-dane' }); return { url: s.url };
    })()); });
    app.get('/wizytowka/biegi/:id/film/:film.mp4', (q, res) => { swiat(res); return plik(q, res, { tylkoPubliczny: true }); });
    app.get('/wizytowka/biegi/:id/skrot.mp4', (q, res) => { swiat(res); return plik(q, res, { tylkoPubliczny: true }); });
}
export default { utworzBiegSprawnosci, zamontujTrasyBieguSprawnosci, DYSCYPLINY, WERSJA, ocen, podsumuj, oczyscParametry, publicznie };
