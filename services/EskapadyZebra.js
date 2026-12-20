/**
 * 🦓🎬 Studio Eskapad AI, etap R2 (Suweren 2026-12-16): Zebra Studio komentuje eskapadę i składa ją z bloków.
 *
 * Wejście: paczka R1 w stanie `gotowa` (services/Eskapady.js: nagranie.webm + events.json z biegu Towarzysza w jednym
 * pokoju). Łańcuch, jedna eskapada naraz (model i karta):
 *   1. MOMENTY — z events.json wybieramy najciekawsze chwile (ruch + jego wynik, postęp, pauzy z powodem), ≤ 8.
 *   2. KOMENTARZ — prowadzący Studia Zebrra (Gol Donna 🦓, Zlat Kadabra 🦁, Jai Lampart 🐆; `NARRATORZY` z Gola Dnia)
 *      piszą INTRO / MOMENT n / OUTRO TYLKO z faktów biegu; każda liczba musi być w faktach (`liczbyPozaFaktami`),
 *      inaczej jedna poprawka z błędem w prośbie, potem błąd wprost.
 *   3. GŁOSY — każda kwestia głosem prowadzącego (Głosy Stada → `Wywiady.mowa`, `glosKwestii` z pamięcią). Brak
 *      silnika głosu = film z samymi napisami i `uwaga` (nie udajemy lektora).
 *   4. MONTAŻ Z BLOKÓW — `planMontazu`: każda kwestia dostaje blok nagrania wokół swojej chwili, martwe odcinki
 *      (Towarzysz czeka na model) wypadają, sąsiednie bloki się sklejają, a gdy głos wychodzi poza koniec nagrania —
 *      ostatnia klatka stoi. ffmpeg: baza (bloki + głosy) → 16:9 1920×1080 (YouTube / X) i 9:16 1080×1920
 *      (TikTok / Shorts / Reels), rozmyte tło, tytuł, imię mówiącego i napis kwestii.
 *   Filmy lądują w katalogu montaży projektu `eskapady-ai` (widzi go Montażownia i 📱 Formaty), a paczka dostaje
 *   `zebra` (stan, komentarz, filmy) i `kolejka.zebra|montaz = 'gotowe'`. R3 (Impresariat) bierze stąd filmy.
 */
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { NARRATORZY, PROWADZACY } from './GolDnia.js';
import { liczbyPozaFaktami, bezpNazwa, glosKwestii } from './OdcinkiStudia.js';
import { CZCIONKI, zawin } from './PowitanieDnia.js';
import { czystyNapis } from './Formaty.js';
import { filtrSpawania, zestawKlockow } from './Spawacz.js';
import { ETAPY_ESKAPADY } from './Eskapady.js';

export const PROJEKT = 'eskapady-ai';
export const MAX_MOMENTOW = 8;
export const MAX_WSPOL = 2;
export const FORMATY = {
    poziomy: { szer: 1920, wys: 1080, nazwa: '16x9', opis: 'YouTube / X' },
    pionowy: { szer: 1080, wys: 1920, nazwa: '9x16', opis: 'TikTok / Shorts / Reels' },
};
const FPS = 30;

const sek = (ms) => Math.round((Number(ms) || 0) / 100) / 10;
const liczbyZTekstu = (t) => [...String(t ?? '').matchAll(/\d+(?:[.,]\d+)?/g)].flatMap((m) => [m[0].replace(',', '.'), ...m[0].split(/[.,]/)]);

/**
 * Momenty biegu: ruch Towarzysza spięty z wynikiem tego samego kroku, plus pauzy z powodem. Gdy więcej niż `max` —
 * zostają te z postępem i nieudane, pierwszy i ostatni, a resztę wybieramy równo po czasie. Kolejność = czas.
 */
export function momentyBiegu(ev, { max = MAX_MOMENTOW } = {}) {
    const zd = Array.isArray(ev?.zdarzenia) ? ev.zdarzenia : [];
    const wszystkie = [];
    for (const z of zd) {
        if (z.typ === 'ruch') wszystkie.push({ t: z.t, krok: z.krok ?? null, ruch: z.ruch ?? '', mysl: z.mysl ?? '', cel: z.cel ?? '', wynik: '', ok: null, postep: false, rodzaj: 'ruch' });
        else if (z.typ === 'wynik') {
            const m = [...wszystkie].reverse().find((x) => x.rodzaj === 'ruch' && x.krok === z.krok && !x.wynik);
            if (m) Object.assign(m, { wynik: z.tekst ?? '', ok: z.ok ?? null, postep: !!z.postep });
        } else if (z.typ === 'odkrycie') wszystkie.push({ t: z.t, krok: z.krok ?? null, ruch: '', mysl: '', cel: z.cel ?? '', wynik: z.tekst ?? '', ok: true, postep: true, rodzaj: 'odkrycie' });
        else if (z.typ === 'pauza' && z.powod) wszystkie.push({ t: z.t, krok: null, ruch: '', mysl: '', cel: '', wynik: z.powod, ok: false, postep: false, rodzaj: 'pauza' });
    }
    if (wszystkie.length <= max) return wszystkie;
    const wazne = new Set([0, wszystkie.length - 1]);
    wszystkie.forEach((m, i) => { if (m.postep || m.ok === false) wazne.add(i); });
    let wybrane = [...wazne].sort((a, b) => a - b);
    if (wybrane.length > max) {
        // za dużo ważnych: pierwszy, ostatni i równo po drodze
        const srodek = wybrane.slice(1, -1);
        const ile = max - 2;
        wybrane = [wybrane[0], ...Array.from({ length: ile }, (_, i) => srodek[Math.floor((i + 0.5) * srodek.length / ile)]), wybrane.at(-1)];
    } else {
        const reszta = wszystkie.map((_, i) => i).filter((i) => !wazne.has(i));
        const ile = max - wybrane.length;
        for (let i = 0; i < ile; i++) wybrane.push(reszta[Math.floor((i + 0.5) * reszta.length / ile)]);
    }
    return [...new Set(wybrane)].sort((a, b) => a - b).map((i) => wszystkie[i]);
}

/** Liczby, które wolno wypowiedzieć: z wyniku biegu, kroków, numerów momentów i słów samego Towarzysza. */
export function liczbyEskapady(ev, momenty) {
    const w = ev?.wynik ?? {};
    const out = [w.kroki ?? 0, w.odkrycia ?? 0, sek(w.dlugoscMs), Math.round((w.dlugoscMs ?? 0) / 1000), momenty.length, 1];
    momenty.forEach((m, i) => out.push(i + 1, m.krok ?? 0, sek(m.t), Math.round(m.t / 1000), ...liczbyZTekstu(`${m.ruch} ${m.mysl} ${m.cel} ${m.wynik}`)));
    const b = ev?.bieg ?? {};
    out.push(...liczbyZTekstu(`${b.nazwaPokoju} ${b.model} ${b.cialo} ${w.opis}`));
    return out;
}

const OPIS_KONCA = { koniec: 'bieg skończony', wyjscie: 'wyszedł z pokoju drzwiami', stop: 'zatrzymany ręcznie', limit: 'skończył się limit kroków' };
const OPIS_KONCA_EN = { koniec: 'the run ended', wyjscie: 'left the room through a door', stop: 'stopped by hand', limit: 'hit the step limit' };

/** Kto mówi: prowadzący intro i outro, momenty na zmianę z współprowadzącymi. */
export function ktoMowi(typ, i, z) {
    const sklad = [z.narrator, ...(z.wspolprowadzacy ?? [])];
    if (typ !== 'moment') return z.narrator;
    return sklad[i % sklad.length];
}

export function promptKomentarza({ ev, momenty, narrator, wspolprowadzacy = [], jezyk = 'pl' }) {
    const en = jezyk === 'en';
    const z = { narrator, wspolprowadzacy };
    const sklad = [narrator, ...wspolprowadzacy].map((k) => NARRATORZY[k]).filter(Boolean);
    const b = ev?.bieg ?? {}, w = ev?.wynik ?? {};
    const fakty = [
        `POKÓJ: „${b.nazwaPokoju || b.pokoj || '?'}” (świat ${b.swiat || '?'})`,
        `TOWARZYSZ AI: ciało „${b.cialo || 'domyślne'}”, model ${b.model || b.silnik || '?'} (${b.silnik === 'lokalny' ? 'lokalny, na Katedrze Suwerena' : b.silnik || '?'})`,
        `WYNIK: ${(en ? OPIS_KONCA_EN : OPIS_KONCA)[w.powod] ?? w.powod ?? '?'}; kroków ${w.kroki ?? 0}, odkryć ${w.odkrycia ?? 0}, czas ${sek(w.dlugoscMs)} s${w.opis ? `; ${w.opis}` : ''}`,
        ...momenty.map((m, i) => `MOMENT ${i + 1} (${sek(m.t)} s${m.krok ? `, krok ${m.krok}` : ''}): ${m.rodzaj === 'pauza' ? `pauza — ${m.wynik}`
            : `${m.ruch ? `ruch „${m.ruch}”` : 'odkrycie'}${m.mysl ? `; myśl Towarzysza: „${m.mysl}”` : ''}${m.wynik ? `; wynik: ${m.wynik}` : ''}${m.ok === false ? ' (nie wyszło)' : m.postep ? ' (postęp)' : ''}`}`),
    ].join('\n');
    const role = momenty.length && wspolprowadzacy.length ? momenty.map((_, i) => `MOMENT ${i + 1} → ${NARRATORZY[ktoMowi('moment', i, z)]?.imie}`).join('; ') : '';
    const system = [
        `Jesteś ${sklad.length > 1 ? 'składem prowadzących' : 'prowadzącym'} Studia Zebrra (kanał Katedry OtakOS). Dziś format ESKAPADA AI: komentujecie na żywo, jak Towarzysz AI — model językowy grający sam — przechodzi jeden pokój gry RooM Companion. Widz widzi nagranie biegu.`,
        ...sklad.map((n) => `- ${n.imie}: ${en ? n.temperamentEn : n.temperament}`),
        'ŻELAZNE ZASADY:',
        '1. Mówisz TYLKO o faktach z listy. Nie wymyślasz przedmiotów, postaci, publiczności ani rekordów. Myśli Towarzysza możesz cytować i komentować.',
        '2. Każda liczba, którą wypowiesz, musi być w faktach. Żadnych innych liczb, dat ani rankingów.',
        '3. Krótko: każda linia 1–2 zdania (do 220 znaków), mówione na głos jak komentarz sportowy. Bez emoji i markdown.',
        `4. Język: ${en ? 'English' : 'polski'}.`,
        'FORMAT (każda linia od etykiety, nic poza tym). Etykieta to NAZWA CZĘŚCI, nie imię mówiącego:',
        'INTRO: … (pokój i kto gra)',
        ...momenty.map((_, i) => `MOMENT ${i + 1}: … (co się dzieje w tej chwili)`),
        'OUTRO: … (jak się skończyło)',
        role ? `Kto mówi: INTRO i OUTRO — ${NARRATORZY[narrator]?.imie}; ${role}. Pisz linię głosem tej osoby.` : '',
    ].filter(Boolean).join('\n');
    return { system, user: `FAKTY BIEGU:\n${fakty}` };
}

/** Odczyt komentarza: INTRO / MOMENT n / OUTRO — wszystkie obowiązkowe; linie podpisane imionami = po kolei, gdy liczba się zgadza. */
export function odczytajKomentarz(tekst, ileMomentow, imiona = []) {
    let t = String(tekst ?? '').replace(/\r/g, '');
    if (imiona.length && !/^[\s*#>-]*(INTRO|OUTRO|MOMENT)\s*\d*\s*[:：]/im.test(t)) {
        const nazwy = imiona.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
        const wzor = new RegExp(`^[\\s*#>-]*(?:${nazwy})\\s*[:：]\\s*(.+)$`, 'i');
        const linie = t.split('\n').map((l) => wzor.exec(l.replace(/\*\*/g, '').trim())?.[1]?.trim()).filter(Boolean);
        if (linie.length === 2 + ileMomentow) t = [`INTRO: ${linie[0]}`, ...linie.slice(1, -1).map((l, i) => `MOMENT ${i + 1}: ${l}`), `OUTRO: ${linie.at(-1)}`].join('\n');
    }
    const k = { intro: '', momenty: Array.from({ length: ileMomentow }, () => ''), outro: '' };
    let biez = null;
    for (const surowa of t.split('\n')) {
        const l = surowa.replace(/^[\s*#>-]+/, '').replace(/\*\*/g, '').trim();
        if (!l) continue;
        const m = /^(INTRO|OUTRO|MOMENT)\s*(\d+)?\s*[:：]\s*(.*)$/i.exec(l);
        if (m) {
            const et = m[1].toUpperCase();
            if (et !== 'MOMENT') { biez = { k: et.toLowerCase() }; k[biez.k] = m[3].trim(); continue; }
            const n = Number(m[2]);
            if (!(n >= 1 && n <= ileMomentow)) { biez = null; continue; }
            biez = { n: n - 1 }; k.momenty[n - 1] = m[3].trim();
        } else if (biez) {
            if ('n' in biez) k.momenty[biez.n] = `${k.momenty[biez.n]} ${l}`.trim(); else k[biez.k] = `${k[biez.k]} ${l}`.trim();
        }
    }
    const braki = [];
    if (!k.intro) braki.push('INTRO');
    k.momenty.forEach((x, i) => { if (!x) braki.push(`MOMENT ${i + 1}`); });
    if (!k.outro) braki.push('OUTRO');
    if (braki.length) throw new Error(`Komentarz bez linii: ${braki.join(', ')}.`);
    const tnij = (x) => x.slice(0, 400);
    return { intro: tnij(k.intro), momenty: k.momenty.map(tnij), outro: tnij(k.outro) };
}

export function sprawdzLiczbyKomentarza(k, dozwolone) {
    const linie = [['INTRO', k.intro], ...k.momenty.map((x, i) => [`MOMENT ${i + 1}`, x]), ['OUTRO', k.outro]];
    const zle = linie.map(([et, t]) => [et, liczbyPozaFaktami(t, dozwolone)]).filter(([, z]) => z.length);
    return zle.length ? `liczby spoza faktów: ${zle.map(([et, z]) => `${et} (${z.join(', ')})`).join('; ')}` : null;
}

/** Kwestie po kolei z kotwicą w czasie nagrania (sekundy): intro na początku, moment w swojej chwili, outro na końcu. */
export function kwestieKomentarza(z, dlugoscS) {
    const k = z.komentarz;
    if (!k) return [];
    const out = [{ nr: 1, typ: 'intro', kto: z.narrator, tekst: k.intro, kotwica: 0 }];
    k.momenty.forEach((tekst, i) => out.push({ nr: out.length + 1, typ: 'moment', kto: ktoMowi('moment', i, z), tekst, kotwica: Math.min(dlugoscS, (z.momenty?.[i]?.t ?? 0) / 1000) }));
    out.push({ nr: out.length + 1, typ: 'outro', kto: z.narrator, tekst: k.outro, kotwica: dlugoscS });
    return out;
}

/** Czas czytania bez głosu (napis): ~15 znaków na sekundę, co najmniej 2,5 s. */
export const czasCzytania = (tekst) => Math.max(2.5, Math.round(String(tekst ?? '').length / 15 * 10) / 10);

/**
 * 🧱 Montaż z bloków (czyste). `kwestie[i].d` = sekundy głosu (albo czytania). Każda kwestia dostaje blok nagrania od
 * `PRZED` s przed swoją chwilą do końca swojego głosu + `PO`; blok bliżej niż `SKLEJ` s od poprzedniego — doklejony
 * (bez cięcia), dalej — cięcie (martwy czas wypada). Głos nie wchodzi na poprzedni (odstęp `ODDECH`). Gdy nagranie się
 * kończy, a głos jeszcze trwa — ostatnia klatka stoi (`zamrozenie`).
 * → { segmenty [{od, do, zamrozenie}], kwestie [{nr, kto, tekst, od, do}] (czas wyjścia), dlugosc }
 */
export function planMontazu(kwestie, dlugoscS, { PRZED = 1.2, PO = 0.6, SKLEJ = 3, MIN = 3, ODDECH = 0.3 } = {}) {
    const rec = Math.max(0.1, Number(dlugoscS) || 0.1);
    const segmenty = [];
    const wyj = [];
    let kursor = 0, outT = 0, koniecGlosu = -Infinity;
    for (const k of kwestie) {
        const a = Math.min(rec, Math.max(0, Number(k.kotwica) || 0));
        let s = segmenty.length ? Math.max(a - PRZED, kursor) : 0;
        const sklej = segmenty.length && s - kursor <= SKLEJ;
        if (sklej) s = kursor;
        if (s >= rec) s = Math.max(0, rec - 0.05);
        const startBloku = sklej ? outT : outT;
        const glosOd = Math.max(startBloku + Math.max(0, a - s), koniecGlosu + ODDECH);
        const d = Math.max(0.5, Number(k.d) || czasCzytania(k.tekst));
        const koniec = Math.max(glosOd + d + PO, startBloku + MIN);
        const L = koniec - startBloku;
        const wez = Math.max(0, Math.min(L, rec - s));
        const zamroz = Math.round((L - wez) * 1000) / 1000;
        const ost = segmenty.at(-1);
        if (sklej && ost && !ost.zamrozenie && Math.abs(ost.do - s) < 1e-6) { ost.do = s + wez; ost.zamrozenie = zamroz; } else segmenty.push({ od: s, do: s + wez, zamrozenie: zamroz });
        kursor = s + wez; outT = koniec; koniecGlosu = glosOd + d;
        wyj.push({ nr: k.nr, kto: k.kto, typ: k.typ, tekst: k.tekst, od: Math.round(glosOd * 1000) / 1000, do: Math.round((glosOd + d) * 1000) / 1000 });
    }
    // blok z samym zamrożeniem (start za końcem nagrania): co najmniej 1 klatka obrazu
    for (const s of segmenty) if (s.do - s.od < 1 / FPS) { s.od = Math.max(0, Math.min(s.od, rec - 1 / FPS)); s.do = s.od + 1 / FPS; }
    const r = (x) => Math.round(x * 1000) / 1000;
    return { segmenty: segmenty.map((s) => ({ od: r(s.od), do: r(s.do), zamrozenie: r(s.zamrozenie) })), kwestie: wyj, dlugosc: r(outT) };
}

/**
 * 📐 Stały kadr nagrania (Suweren 2026-12-17, Winter Nave: „Error reinitializing filters! Failed to inject frame…”).
 * MediaRecorder zmienia rozmiar klatki, gdy okno gry zmieni rozmiar w trakcie biegu (Zimowa Nawa: 1920×868 →
 * 967×760 → 1920×868 → 1920×1080) — `concat` i dalsze warstwy chcą jednego rozmiaru. Każda klatka trafia więc do
 * kadru pierwszej klatki (nagłówek pliku): zmniejszona z zachowaniem proporcji i dopełniona czernią.
 * Bez rozmiaru — jak dawniej (wymiary tylko parzyste).
 *
 * ⚠️ Sam kadr NIE WYSTARCZY w bazie: przy zmianie rozmiaru ffmpeg domyślnie BUDUJE GRAF OD NOWA, a to zeruje
 * cięcia (`trim`) i `concat` — Zimowa Nawa po poprawce kadru wisiała w nieskończoność (wideo stanęło na 51 s,
 * dźwięk doszedł do końca, 2,8 GB w pamięci). `-reinit_filter 0` NIE jest wyjściem: graf zostaje, ale `scale`
 * się nie przestawia i klatki 1920×1080 wychodziły z ZIELONYM pasem (sprawdzone na kadrze z 104 s).
 * Dlatego montaż najpierw wyrównuje całe nagranie (`argumentyKadru` → `kadr.mp4`: jeden rozmiar, stałe 30 kl/s —
 * prosty łańcuch bez cięć przebudowę grafu znosi), a dopiero na nim tnie bazę. Zimowa Nawa: 229 s w 11 s.
 */
export function filtrKadru(rozmiar) {
    const W = Math.round((rozmiar?.szer ?? 0) / 2) * 2, H = Math.round((rozmiar?.wys ?? 0) / 2) * 2;
    if (!(W >= 2 && H >= 2)) return 'scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1';
    return `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1`;
}

/** 📐 Wyrównanie nagrania przed cięciem: sam obraz, stałe 30 kl/s, jeden kadr (patrz `filtrKadru`). Plik roboczy, prawie bezstratny. */
export function argumentyKadru({ wejscie, wyjscie, rozmiar }) {
    return ['-hide_banner', '-loglevel', 'error', '-y', '-i', wejscie, '-map', '0:v:0', '-vf', `fps=${FPS},${filtrKadru(rozmiar)}`,
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-an', wyjscie];
}

/** Argumenty ffmpeg bazy: bloki nagrania + głosy w swoich chwilach (wejścia głosów po kolei od 1). */
export function argumentyBazy({ wejscie, plan, glosy = [], wyjscie, rozmiar = null }) {
    const kadr = filtrKadru(rozmiar);
    // ⏪ ROZBIEG (Zimowa Nawa 2026-12-17): MediaRecorder nagrywa ze ZMIENNĄ liczbą klatek — pod koniec klatka co 80 ms.
    // Blok stopklatki ma 0,05 s i mógł nie złapać ŻADNEJ klatki → pusty → tpad nie miał czego powielić (−11,6 s obrazu).
    // Tniemy więc od `ROZBIEG` s wcześniej, `fps` wyrównuje do 30 kl/s (powiela ostatnią klatkę), a dopiero potem drugi
    // `trim` odcina rozbieg i tnie DOKŁADNIE długość bloku — każdy blok ma klatki od pierwszej do ostatniej chwili,
    // niezależnie od tempa nagrania.
    const ROZBIEG = 1;
    const seg = plan.segmenty.map((s, i) => { const od = Math.max(0, s.od - ROZBIEG), rozb = s.od - od;
        // `tpad` +1 s: `fps` kładzie klatki tylko do OSTATNIEJ klatki wejścia — bez dopełnienia okno bez klatki dalej byłoby puste
        return `[0:v]trim=start=${od.toFixed(3)}:end=${s.do.toFixed(3)},setpts=PTS-STARTPTS,fps=${FPS},tpad=stop_mode=clone:stop_duration=1`
            + `,trim=start=${rozb.toFixed(3)}:duration=${Math.max(1 / FPS, s.do - s.od).toFixed(3)},setpts=PTS-STARTPTS,${kadr}`
        + `${s.zamrozenie > 0 ? `,tpad=stop_mode=clone:stop_duration=${s.zamrozenie.toFixed(3)}` : ''}[v${i}]`; });
    let filtr = `${seg.join(';')};${plan.segmenty.map((_, i) => `[v${i}]`).join('')}concat=n=${plan.segmenty.length}:v=1:a=0,format=yuv420p[v]`;
    const D = plan.dlugosc.toFixed(3);
    const wej = ['-i', wejscie];
    if (glosy.length) {
        glosy.forEach((g, j) => { wej.push('-i', g.plik); filtr += `;[${j + 1}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${Math.round(g.od * 1000)}:all=1[a${j}]`; });
        filtr += `;${glosy.map((_, j) => `[a${j}]`).join('')}amix=inputs=${glosy.length}:normalize=0:dropout_transition=0,apad,atrim=duration=${D}[a]`;
    } else {
        wej.push('-f', 'lavfi', '-t', D, '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000');
        filtr += `;[1:a]atrim=duration=${D}[a]`;
    }
    return ['-hide_banner', '-loglevel', 'error', '-y', ...wej, '-filter_complex', filtr, '-map', '[v]', '-map', '[a]', '-t', D, '-r', String(FPS),
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-movflags', '+faststart', wyjscie];
}

/**
 * Układ z rozmytym tłem: obraz gry (4:3) cały w środku, tło = ten sam obraz rozmyty. Rozmycie liczone na klatce
 * pomniejszonej 4× (zmierzone 2026-12-16: 20 s 1080p — 18,6 s z boxblur na pełnej klatce, 9,5 s tak).
 */
export const filtrRozmyty = (W, H) => `split=2[tlo0][przod0];[tlo0]scale=${W / 4}:${H / 4}:force_original_aspect_ratio=increase,crop=${W / 4}:${H / 4},boxblur=7:2,eq=brightness=-0.12,scale=${W}:${H}[tlo];`
    + `[przod0]scale=${W}:${H}:force_original_aspect_ratio=decrease[przod];[tlo][przod]overlay=(W-w)/2:(H-h)/2,setsar=1`;

/**
 * Argumenty formatu: baza → układ + tytuł + imię mówiącego + napis kwestii (pliki tekstowe względne do cwd = praca).
 * `napisy` [{od, do, kolor, imiePlik, pliki[]}]
 */
export function argumentyFormatu({ format, tytulPliki = [], napisy = [], czcionka = null, wejscie = 'baza.mp4', wyjscie }) {
    const F = FORMATY[format];
    if (!F) throw new Error(`Nieznany format: ${format}`);
    const pion = format === 'pionowy';
    const uklad = filtrRozmyty(F.szer, F.wys);
    const rozmiar = pion ? 54 : 44, linia = pion ? 74 : 58, imieR = pion ? 44 : 36;
    const tekst = (plik, y, r, kolor, wlacz = null, x = '(w-text_w)/2') => `,drawtext=fontfile=${czcionka}:textfile=${plik}:expansion=none:fontsize=${r}:fontcolor=${kolor}:x=${x}:y=${y}`
        + `:box=1:boxcolor=black@0.55:boxborderw=14:shadowcolor=black@0.8:shadowx=2:shadowy=2${wlacz ? `:enable='between(t,${wlacz[0].toFixed(2)},${wlacz[1].toFixed(2)})'` : ''}`;
    let warstwy = '';
    if (czcionka) {
        tytulPliki.forEach((p, i) => { warstwy += tekst(p, (pion ? 170 : 34) + i * (pion ? 80 : 60), pion ? 60 : 46, '0xffd166'); });
        for (const n of napisy) {
            const dol = pion ? 1330 : F.wys - 70 - n.pliki.length * linia;
            if (n.imiePlik) warstwy += tekst(n.imiePlik, dol - imieR - 34, imieR, n.kolor ?? 'white', [n.od, n.do]);
            n.pliki.forEach((p, i) => { warstwy += tekst(p, dol + i * linia, rozmiar, 'white', [n.od, n.do]); });
        }
    }
    return ['-hide_banner', '-loglevel', 'error', '-y', '-i', wejscie, '-filter_complex', `[0:v]${uklad}${warstwy},format=yuv420p[v]`, '-map', '[v]', '-map', '0:a',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-profile:v', 'high', '-c:a', 'copy', '-movflags', '+faststart', wyjscie];
}

/**
 * 🧱 OPRAWA RooM (Krok 2, Suweren 2026-12-16): Short eskapady = wstęp → film → zakończenie.
 * Klocki Suwerena z `_OtakOs_Klocki/Klocki do RooM/Start|End` (Spawacz, format `RooM`) wygrywają;
 * katalog pusty = klocek składany ffmpegiem: noc Katedry, złote listwy, nazwa gry i pokoju, cisza.
 */
export const OPRAWA_S = { start: 2.5, end: 3 };

/** Teksty klocka (każdy wiersz osobno; zawijane przez wołającego). */
export function tekstyOprawy(rodzaj, jezyk, pokoj) {
    const en = jezyk === 'en';
    if (rodzaj === 'start') return [{ tekst: 'RooM Companion', rola: 'tytul' }, { tekst: pokoj || 'RooM', rola: 'pokoj' }, { tekst: en ? 'AI Escapade' : 'Eskapada AI', rola: 'dopisek' }];
    if (rodzaj === 'end') return [{ tekst: en ? 'Thanks for escaping with us' : 'Dziękujemy za wspólną eskapadę', rola: 'pokoj' }, { tekst: 'otakos.wtf · teostory.studio', rola: 'dopisek' }];
    throw new Error(`Nieznany klocek: ${rodzaj}`);
}

/** Klocek oprawy: `linie` [{plik, rola}] — pliki tekstowe względne do cwd (praca). */
export function argumentyKlocka({ format, rodzaj, linie = [], czcionka = null, wyjscie }) {
    const F = FORMATY[format];
    if (!F) throw new Error(`Nieznany format: ${format}`);
    const S = OPRAWA_S[rodzaj];
    if (!S) throw new Error(`Nieznany klocek: ${rodzaj}`);
    const W = F.szer, H = F.wys, pion = format === 'pionowy';
    const ROZ = { tytul: pion ? 96 : 92, pokoj: pion ? 54 : 58, dopisek: pion ? 40 : 36 };
    const KOL = { tytul: '0xd4af37', pokoj: 'white', dopisek: '0xc9b37e' };
    const wys = linie.map((l) => Math.round((ROZ[l.rola] ?? ROZ.pokoj) * 1.45));
    let y = Math.round(H / 2 - wys.reduce((a, b) => a + b, 0) / 2);
    const listwa = (yy) => `,drawbox=x=${Math.round(W * 0.12)}:y=${yy}:w=${Math.round(W * 0.76)}:h=3:color=0xd4af37@0.8:t=fill`;
    let v = `format=yuv420p,vignette=PI/4${listwa(Math.round(H * (pion ? 0.36 : 0.26)))}${listwa(Math.round(H * (pion ? 0.64 : 0.74)))}`;
    if (czcionka) {
        linie.forEach((l, i) => {
            const r = ROZ[l.rola] ?? ROZ.pokoj;
            v += `,drawtext=fontfile=${czcionka}:textfile=${l.plik}:expansion=none:fontsize=${r}:fontcolor=${KOL[l.rola] ?? 'white'}:x=(w-text_w)/2:y=${y}`
                + ':shadowcolor=black@0.8:shadowx=2:shadowy=2';
            y += wys[i];
        });
    }
    v += `,fade=t=in:st=0:d=0.4,fade=t=out:st=${(S - 0.5).toFixed(2)}:d=0.5`;
    return ['-hide_banner', '-loglevel', 'error', '-y',
        '-f', 'lavfi', '-i', `color=c=0x0b0710:s=${W}x${H}:r=${FPS}:d=${S}`,
        '-f', 'lavfi', '-t', String(S), '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000',
        '-vf', v, '-map', '0:v', '-map', '1:a', '-t', String(S), '-r', String(FPS),
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-movflags', '+faststart', wyjscie];
}

/**
 * 🎞️ PEŁNE NAGRANIE (Krok 2, K2b): cały bieg bez cięć → baza 30 kl/s; dźwięk gry, gdy nagranie go ma, inaczej cisza.
 * Długość z events.json (`dlugoscS`) — WebM z MediaRecordera nie niesie jej w nagłówku.
 */
export function argumentyPelnego({ wejscie, dlugoscS, maAudio = false, wyjscie, rozmiar = null }) {
    const D = Math.max(0.5, Number(dlugoscS) || 0).toFixed(3);
    const wej = ['-i', wejscie, ...(maAudio ? [] : ['-f', 'lavfi', '-t', D, '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000'])];
    const audio = maAudio ? '[0:a]aresample=48000,aformat=channel_layouts=stereo,apad[a]' : '[1:a]anull[a]';
    return ['-hide_banner', '-loglevel', 'error', '-y', ...wej, '-filter_complex', `[0:v]fps=${FPS},${filtrKadru(rozmiar)},tpad=stop_mode=clone:stop_duration=2,format=yuv420p[v];${audio}`,
        '-map', '[v]', '-map', '[a]', '-t', D, '-r', String(FPS), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-movflags', '+faststart', wyjscie];
}

/** Fakty dla Kronikarza: opis pełnego nagrania — tylko z paczki, nic spoza niej. */
/**
 * 📋 Playlista odcinków (Suweren 2026-12-16: „playlista dedykowana tym produkcjom… odcinki numerowane od pierwszego”).
 * Link (także z `&si=…` z „Udostępnij”) albo samo ID → ID. Długość bywa różna (playlista serii ma PL + 11 znaków), więc
 * sprawdzamy tylko kształt: PL + co najmniej 10 znaków base64url.
 */
export function idPlaylisty(x) {
    const s = String(x ?? '').trim();
    const id = /[?&]list=([A-Za-z0-9_-]+)/.exec(s)?.[1] ?? s;
    return /^PL[A-Za-z0-9_-]{10,64}$/.test(id) ? id : null;
}

/** Tytuł odcinka na YouTube — z faktów, nie od Kronikarza: numer, pokój, model, podejście (≤ 100 znaków). */
export function tytulOdcinka({ nr, pokoj, model, podejscie, jezyk = 'pl' }) {
    const en = jezyk === 'en';
    return `${en ? 'AI Escapade' : 'Eskapada AI'} #${nr} · ${pokoj} · ${model || (en ? 'AI Companion' : 'Towarzysz AI')} · ${en ? 'attempt' : 'podejście'} ${podejscie}`.slice(0, 100);
}

/** 🌍 Język odcinka = język filmu (pełne → komentarz → bieg). Czyste (test). */
export const jezykOdcinka = (p) => ((p?.pelne?.jezyk ?? p?.zebra?.jezyk ?? p?.jezyk) === 'en' ? 'en' : 'pl');

/**
 * Numer odcinka (raz nadany zostaje) i podejście = która to eskapada tego modelu w tym pokoju (po kolei, id rosną z czasem).
 * 🌍 Seria PL i seria EN liczą się OSOBNO (Suweren 2026-12-19: osobna playlista EN, „AI Escapade #1” od początku).
 */
export function numeracjaOdcinka(p, wszystkie) {
    const j = jezykOdcinka(p);
    const seria = wszystkie.filter((x) => jezykOdcinka(x) === j);
    const nr = p.odcinek ?? Math.max(0, ...seria.map((x) => Number(x.odcinek) || 0)) + 1;
    const model = (x) => x.model || x.silnik || '';
    const podejscie = p.podejscie ?? seria.filter((x) => x.pokoj === p.pokoj && model(x) === model(p) && x.id <= p.id).length;
    return { nr, podejscie: Math.max(1, podejscie) };
}

export function kontekstPelnego(p) {
    const w = p.wynik ?? {};
    const KON = { koniec: 'bieg skończony', wyjscie: 'Towarzysz wyszedł drzwiami', stop: 'bieg zatrzymany', limit: 'limit kroków' };
    return [
        'Format: ESKAPADA AI — pełne nagranie (bez cięć) jednego pokoju gry RooM Companion; Towarzysz AI (model językowy) gra sam.',
        `Pokój: ${p.nazwaPokoju || p.pokoj}`,
        p.odcinek ? `Odcinek serii nr ${p.odcinek}; to podejście nr ${p.podejscie ?? 1} tego modelu do tego pokoju` : null,
        p.model || p.silnik ? `Model Towarzysza: ${p.model || p.silnik}` : null,
        p.cialo ? `Ciało Towarzysza: ${p.cialo}` : null,
        w.powod ? `Wynik: ${KON[w.powod] ?? w.powod} · kroków ${w.kroki ?? 0} · odkryć ${w.odkrycia ?? 0}` : null,
        w.dlugoscMs ? `Długość nagrania: ${Math.round(w.dlugoscMs / 1000)} s` : null,
        w.opis ? `Opis biegu z gry: ${w.opis}` : null,
        p.zebra?.komentarz ? `Skrót z komentarzem Studia Zebrra (osobny film) — intro: ${p.zebra.komentarz.intro}` : null,
    ].filter(Boolean).join('\n');
}

/**
 * 🎟️ Eskapada jako pozycja Wypożyczalni teostory.studio (Krok 2, K2c). Strony = komentarz Studia Zebrra
 * (intro, momenty, outro) z kadrem z nagrania w chwili momentu; pełny bieg = film YouTube (niepubliczny) grany
 * w Sali Kinowej za wypożyczeniem; Short = darmowy zwiastun (MEDIA_WOLNE Wypożyczalni).
 * `kadry` [dataURL] w kolejności stron (wołający wycina je ffmpegiem).
 */
/**
 * 📖 Księga eskapady. Strona = kwestia komentarza: `speaker` / `speakerLabel` = prowadzący, który ją mówi (ten sam
 * przydział co w Shorcie — `kwestieKomentarza`). Głos strony = TO SAMO nagranie z montażu (Suweren 2026-12-17: „ten
 * sam lokalny głos narratora”) — dokłada je `naTeostory` po publikacji (`dodajAudioStrony`).
 */
/**
 * 🎞️ Nakładka Sali Kinowej (Suweren 2026-12-17): nagranie łapie samo płótno 3D, bez warstw HTML gry — więc to, co
 * Towarzysz MYŚLAŁ (💭 `ruch.mysl`), co PRZECZYTAŁ i USŁYSZAŁ (karty z `wynik.tekst`) oraz komentarz Zebry (w chwili
 * swojego momentu) jadą obok filmu i portal rysuje je nad odtwarzaczem według czasu filmu. Czasy w sekundach FILMU:
 * `przesuniecie` = wstęp oprawy przed biegiem. Tylko fakty z events.json i komentarza — nic nie dopisujemy.
 */
export function nakladkaEskapady(p, ev, przesuniecie = 0) {
    const z = Array.isArray(ev?.zdarzenia) ? [...ev.zdarzenia].filter((x) => Number.isFinite(x?.t)).sort((a, b) => a.t - b.t) : [];
    const o = Math.max(0, Number(przesuniecie) || 0);
    const sek = (ms) => Math.round((o + ms / 1000) * 10) / 10;
    const tnij = (t, n = 300) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
    const dlS = Math.max(0.5, (p.wynik?.dlugoscMs ?? z.at(-1)?.t ?? 0) / 1000);
    const nastepny = (i, typy) => z.slice(i + 1).find((x) => typy.includes(x.typ))?.t ?? null;
    const mysli = [], karty = [];
    z.forEach((x, i) => {
        if (x.typ === 'ruch' && tnij(x.mysl)) {
            const dalej = nastepny(i, ['ruch']);
            const d = Math.min(9, Math.max(2.5, dalej != null ? (dalej - x.t) / 1000 : 6));
            mysli.push({ t: sek(x.t), d: Math.round(d * 10) / 10, tekst: tnij(x.mysl), ruch: tnij(x.ruch, 80) || null });
        }
        if (x.typ === 'wynik' && tnij(x.tekst)) {
            const tekst = tnij(x.tekst);
            karty.push({ t: sek(x.t), d: Math.min(10, Math.max(3.5, tekst.length / 14)), tekst, ok: x.ok !== false, postep: !!x.postep });
        }
    });
    const imie = (kto) => ((p.zebra?.jezyk ?? p.jezyk) === 'en' ? NARRATORZY[kto]?.imieEn : NARRATORZY[kto]?.imie) ?? NARRATORZY[kto]?.imie ?? kto;
    const komentarz = p.zebra?.komentarz ? kwestieKomentarza(p.zebra, dlS).map((k) => ({
        t: Math.round((o + Math.max(0, Math.min(dlS - 1, k.kotwica))) * 10) / 10, d: czasCzytania(k.tekst), kto: k.kto, imie: imie(k.kto), tekst: tnij(k.tekst, 420),
    })) : [];
    return { wersja: 1, przesuniecie: o, mysli: mysli.slice(0, 600), karty: karty.slice(0, 600), komentarz };
}

/** Wstęp oprawy przed biegiem w pełnym nagraniu: zapisany przy montażu; starsze — z oprawy generowanej (2,5 s). */
export function przesunieciePelnego(p) {
    const x = Number(p.pelne?.przesuniecie);
    if (Number.isFinite(x) && x >= 0) return x;
    if (p.pelne?.oprawa?.start === 'generowany') return OPRAWA_S.start;
    const dl = (p.wynik?.dlugoscMs ?? 0) / 1000, cale = Number(p.pelne?.sekundy);
    if (p.pelne?.oprawa?.end === 'generowany' && cale > dl) return Math.max(0, Math.round((cale - dl - OPRAWA_S.end) * 10) / 10);
    return 0;
}

/** 🖼️ Portrety prowadzących (wycięte z kadrów FLUX Gola Dnia, 256 px) — `<kto>.jpg`; brak = portal pokazuje emoji. */
export const KATALOG_PORTRETOW = path.join(path.dirname(fileURLToPath(import.meta.url)), 'zebra-portrety');

export function ksiegaEskapady(p, { youtube, kadry = [], sekundy = null, portrety = {}, wpisAI = null }) {
    const z = p.zebra ?? {};
    const k = z.komentarz;
    if (!k) throw new Error('Eskapada nie ma komentarza Studia Zebrra.');
    const en = (z.jezyk ?? p.jezyk) === 'en';
    const pokoj = p.nazwaPokoju || p.pokoj;
    const prowadzi = [z.narrator, ...(z.wspolprowadzacy ?? [])].filter(Boolean).map((x) => NARRATORZY[x]?.imie ?? x);
    const strony = [
        { chapterTitle: 'Intro', imageCaption: pokoj, narrativeText: k.intro },
        ...k.momenty.map((m, i) => ({ chapterTitle: `${en ? 'Moment' : 'Moment'} ${i + 1}`, imageCaption: z.momenty?.[i]?.ruch || pokoj, narrativeText: m })),
        { chapterTitle: 'Outro', imageCaption: pokoj, narrativeText: k.outro },
    ].map((s, i) => ({ ...s, ...(kadry[i] ? { imageUrl: kadry[i] } : {}) }));
    const kwestie = kwestieKomentarza(z, 0);
    const imie = (kto) => (en ? NARRATORZY[kto]?.imieEn : NARRATORZY[kto]?.imie) ?? NARRATORZY[kto]?.imie ?? kto;
    strony.forEach((s, i) => {
        const kto = kwestie[i]?.kto;
        if (kto && NARRATORZY[kto]) Object.assign(s, { speaker: kto, speakerLabel: imie(kto) });
    });
    // 📜 Ostatnia karta: wpis Towarzysza z Księgi Wpisów AI (gdy ten bieg się nim zamknął) — jego słowa, fakty z gry
    if (wpisAI?.wrazenia) {
        const kiedy = String(wpisAI.czas ?? '').slice(0, 10);
        strony.push({
            chapterTitle: en ? '✍️ Companion’s entry' : '✍️ Wpis Towarzysza',
            imageCaption: `${wpisAI.model} · ${en ? `${wpisAI.kroki} steps` : `${wpisAI.kroki} kroków`}${kiedy ? ` · ${kiedy}` : ''}`,
            narrativeText: [wpisAI.wrazenia, wpisAI.najciekawsze && `✨ ${wpisAI.najciekawsze}`, wpisAI.najtrudniejsze && `🧗 ${wpisAI.najtrudniejsze}`].filter(Boolean).join('\n'),
            ...(kadry.at(-1) ? { imageUrl: kadry.at(-1) } : {}),
        });
    }
    const obsada = [...new Set(strony.map((s) => s.speaker).filter(Boolean))].map((kto) => ({
        id: kto, name: imie(kto), role: 'Studio Zebrra', emoji: NARRATORZY[kto].emoji ?? null, color: NARRATORZY[kto].kolor ?? null,
        ...(portrety[kto] ? { avatarCutoutUrl: portrety[kto] } : {}),
    }));
    return {
        id: `eskapada-${bezpNazwa(p.pokoj, 28)}-${String(p.id).slice(-6)}`,
        title: `${en ? 'AI Escapade' : 'Eskapada AI'} · ${pokoj}`,
        subtitle: `RooM Companion · ${p.model || p.silnik || 'Towarzysz AI'}`,
        author: `Studio Zebrra${prowadzi.length ? ` · ${prowadzi.join(' & ')}` : ''}`,
        narrator: prowadzi[0] ?? null,
        language: en ? 'en' : 'pl',
        sourceType: 'eskapada',
        characters: obsada,
        description: en
            ? `An AI companion plays ${pokoj} on its own — the full, uncut run in the Cinema Hall. Free trailer: the Short with Studio Zebrra commentary.`
            : `Towarzysz AI sam przechodzi pokój „${pokoj}” — pełny bieg bez cięć w Sali Kinowej. Za darmo: zwiastun, czyli Short z komentarzem Studia Zebrra.`,
        pages: strony,
        opodysk: { tytul: `${en ? 'AI Escapade' : 'Eskapada AI'} · ${pokoj}`, media: [], film: { youtube, sekundy },
            // 🎮 „Zagraj w ten pokój” w Księdze: gra pod /apki/swiaty-katedry/ Katedry autora, tryb ksiega-solo (tylko ten pokój, jako człowiek)
            // 🧍 `cialo` = ciało Towarzysza z TEGO biegu — czytelnik gra nim, nie wybiera innego (Suweren 2026-12-19: „trzymać się historii”)
            // ♟️ mecz ACH SQUER (swiat `ach-squer`, D4) to nie pokój RooM — bez linku „zagraj ten pokój”
            ...(p.swiat !== 'ach-squer' && /^[a-z0-9-]{1,60}$/.test(String(p.swiat ?? '')) && /^[a-z0-9-]{1,60}$/.test(String(p.pokoj ?? ''))
                ? { gra: { swiat: p.swiat, pokoj: p.pokoj, tryb: 'ksiega-solo', ...(/^[a-z0-9-]{1,40}$/.test(String(p.cialo ?? '')) ? { cialo: p.cialo } : {}) } } : {}) },
    };
}

/** Sklejenie wstęp → film → zakończenie z wyrównaniem (klocki Suwerena bywają innego rozmiaru i bez dźwięku). */
export function argumentyOprawy({ klipy, format, wyjscie }) {
    const F = FORMATY[format];
    if (!F) throw new Error(`Nieznany format: ${format}`);
    const filtr = filtrSpawania(klipy, { W: F.szer, H: F.wys, fps: FPS });
    return ['-hide_banner', '-loglevel', 'error', '-y', ...klipy.flatMap((k) => ['-i', k.plik]), '-filter_complex', filtr, '-map', '[outv]', '-map', '[outa]',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-movflags', '+faststart', wyjscie];
}

const kolorProwadzacego = (k) => {
    const c = NARRATORZY[k]?.kolor;
    return /^#[0-9a-f]{6}$/i.test(c ?? '') ? `0x${c.slice(1)}` : 'white';
};

/**
 * @param {{ eskapady: any, katalogMontazy: (projekt: string) => Promise<string>,
 *   chat?: (model: string|null, system: string, user: string) => Promise<{ tekst: string }>, modelDla?: (id: string) => Promise<string|null>,
 *   mow?: (o: { tekst: string, glos: string, jezyk: string }) => Promise<{ audio: Buffer, ext: string }>,
 *   ffmpeg?: string, szyna?: any, teraz?: () => number, czcionki?: string[] }} o
 */
/**
 * 📁 Etap odcinka z FAKTÓW (Suweren 2026-12-19: podkatalogi wg produkcji i publikacji) — czyste (test).
 * `p` z publikacją świeżą z Izby (`zPublikacja`). Odrzucona / błędna publikacja wraca do „pełne gotowe”.
 */
export function etapEskapady(p) {
    if (p.stan === 'porzucona') return '00-porzucone';
    if (p.stan !== 'gotowa') return '01-nagrywane';
    if (p.teostory?.id) return '07-teostory';
    const pub = p.pelne?.publikacja;
    if (pub?.url || ['prywatna', 'opublikowana'].includes(pub?.etap)) return '06-youtube';
    if (pub && !['odrzucona', 'blad'].includes(pub.etap)) return '05-izba';
    if (p.pelne?.stan === 'gotowe') return '04-pelne';
    if (p.zebra?.stan === 'gotowe') return '03-zmontowane';
    return '02-surowe';
}

export function utworzEskapadyZebry(o) {
    const cfg = { ffmpeg: 'ffmpeg', teraz: () => Date.now(), modelDla: async () => null, czcionki: CZCIONKI, katalogKlockow: path.join(process.cwd(), '_OtakOs_Klocki'), oprawa: true, ...o };
    const E = cfg.eskapady;
    const wRobocie = new Set();
    let kolejka = Promise.resolve();
    const czas = () => new Date(cfg.teraz()).toISOString();
    const nadaj = (tresc) => cfg.szyna?.nadaj?.({ agent: 'Gol Donna', rodzaj: 'praca', tresc: `🦓🎬 ${tresc}` })?.catch?.(() => {});

    const ffmpeg = (args, cwd) => new Promise((ok, zle) => execFile(cfg.ffmpeg, args, { cwd, windowsHide: true, timeout: 30 * 60_000, maxBuffer: 16 * 1024 * 1024 },
        (e, _o, err) => (e ? zle(new Error(`ffmpeg: ${String(err || e.message).trim().split('\n').slice(-3).join(' | ').slice(0, 500)}`)) : ok())));
    /** Długość pliku z nagłówka (ffmpeg -i); WebM z MediaRecordera jej nie ma — dla nagrania bierzemy czas z events.json. */
    const sekundy = (plik) => new Promise((ok) => execFile(cfg.ffmpeg, ['-hide_banner', '-i', plik], { windowsHide: true, timeout: 60_000 }, (_e, _o, err) => {
        const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(String(err));
        ok(m ? +m[1] * 3600 + +m[2] * 60 + parseFloat(m[3]) : null);
    }));
    /**
     * ⏱️ Gdzie NAPRAWDĘ kończy się obraz nagrania (ostatni pakiet wideo, `-c copy` — bez dekodowania, ~0,2 s na 4 min).
     * MediaRecorder kończy 0,15–0,6 s PRZED długością biegu z gry (`wynik.dlugoscMs`; zmierzone 2026-12-17 na trzech
     * eskapadach). Plan montażu kładł ostatni blok (outro ze stopklatką) za ostatnią klatką → blok wychodził pusty,
     * `tpad` nie miał czego powielić i znikała cała stopklatka (Pracownia Alchemika: 97 s obrazu na 137 s dźwięku).
     */
    const koniecObrazu = (plik) => new Promise((ok) => execFile(cfg.ffmpeg, ['-hide_banner', '-i', plik, '-map', '0:v:0', '-c', 'copy', '-f', 'null', '-'],
        { windowsHide: true, timeout: 120_000, maxBuffer: 16 * 1024 * 1024 }, (_e, _o, err) => {
            const t = [...String(err).matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)].at(-1);
            ok(t ? +t[1] * 3600 + +t[2] * 60 + parseFloat(t[3]) : null);
        }));
    /** Klocek Suwerena: długość i czy ma dźwięk (ffmpeg -i, bez ffprobe). */
    const opiszKlip = (plik) => new Promise((ok) => execFile(cfg.ffmpeg, ['-hide_banner', '-i', plik], { windowsHide: true, timeout: 60_000 }, (_e, _o, err) => {
        const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(String(err));
        const v = /Stream #.*Video:.*?\b(\d{2,5})x(\d{2,5})\b/.exec(String(err));
        ok({ sekundy: m ? +m[1] * 3600 + +m[2] * 60 + parseFloat(m[3]) : null, maAudio: /Stream #.*Audio:/.test(String(err)),
            rozmiar: v ? { szer: +v[1], wys: +v[2] } : null });
    }));

    /** Oprawa RooM jednego formatu → `short-<format>.mp4` w pracy; zwraca długość i skąd wzięto klocki. */
    async function oprawRoom({ format, praca, jezyk, pokoj, sekundyFilmu, film = `film-${format}.mp4`, wyjscie = `short-${format}.mp4` }) {
        const wlasne = cfg.katalogKlockow ? await zestawKlockow(cfg.katalogKlockow, 'RooM').catch(() => null) : null;
        const pion = format === 'pionowy';
        const czesci = { start: [], end: [] }, zrodla = {};
        for (const rodzaj of ['start', 'end']) {
            for (const plik of wlasne?.[rodzaj] ?? []) {
                const o = await opiszKlip(plik);
                if (o.sekundy > 0) czesci[rodzaj].push({ plik, sekundy: o.sekundy, maAudio: o.maAudio });
            }
            if (czesci[rodzaj].length) { zrodla[rodzaj] = czesci[rodzaj].map((k) => path.basename(k.plik)); continue; }
            const linie = [];
            for (const [i, t] of tekstyOprawy(rodzaj, jezyk, pokoj).entries()) {
                const tekst = zawin(czystyNapis(t.tekst), pion ? 30 : 48, 1)[0] ?? '';   // jedna linia — długa nazwa pokoju nie wyjdzie poza kadr
                const n = `${format}-${rodzaj}-${i}.txt`;
                await fs.writeFile(path.join(praca, n), tekst, 'utf8');
                linie.push({ plik: n, rola: t.rola });
            }
            const wy = `klocek-${format}-${rodzaj}.mp4`;
            await ffmpeg(argumentyKlocka({ format, rodzaj, linie, czcionka: 'czcionka.ttf', wyjscie: wy }), praca);
            czesci[rodzaj].push({ plik: path.join(praca, wy), sekundy: OPRAWA_S[rodzaj], maAudio: true });
            zrodla[rodzaj] = 'generowany';
        }
        const klipy = [...czesci.start, { plik: path.join(praca, film), sekundy: sekundyFilmu, maAudio: true }, ...czesci.end];
        await ffmpeg(argumentyOprawy({ klipy, format, wyjscie }), praca);
        return { plik: wyjscie, sekundy: Math.round(klipy.reduce((a, k) => a + k.sekundy, 0) * 10) / 10, zrodla,
            przesuniecie: Math.round(czesci.start.reduce((a, k) => a + k.sekundy, 0) * 1000) / 1000 };
    }

    /** Paczka z prawdą o duchu: `robi` bez pracy w pamięci (most restartowany) = błąd z powodem. */
    async function paczka(id) {
        const p = await E.paczka(id);
        if (p.zebra?.stan === 'robi' && !wRobocie.has(id)) {
            return E.zmien(id, (q) => { Object.assign(q.zebra, { stan: 'blad', powod: 'Przerwane — most był restartowany. „↻ Ponów” zrobi komentarz od nowa.' }); q.kolejka.zebra = 'blad'; });
        }
        if (p.pelne?.stan === 'robi' && !wRobocie.has(id)) {
            return E.zmien(id, (q) => { Object.assign(q.pelne, { stan: 'blad', powod: 'Przerwane — most był restartowany. Zrób pełne nagranie jeszcze raz.' }); });
        }
        return p;
    }

    async function napiszKomentarz(z, ev) {
        const model = (await cfg.modelDla(z.narrator).catch(() => null)) ?? (await cfg.modelDla('zebra').catch(() => null));
        const { system, user } = promptKomentarza({ ev, momenty: z.momenty, narrator: z.narrator, wspolprowadzacy: z.wspolprowadzacy, jezyk: z.jezyk });
        const dozwolone = liczbyEskapady(ev, z.momenty);
        const imiona = [z.narrator, ...z.wspolprowadzacy].flatMap((k) => [NARRATORZY[k]?.imie, NARRATORZY[k]?.imieEn]).filter(Boolean);
        const wzor = ['INTRO: …', ...z.momenty.map((_, i) => `MOMENT ${i + 1}: …`), 'OUTRO: …'].join('\n');
        let blad = null;
        for (let proba = 0; proba < 2; proba++) {
            const r = await cfg.chat(model, system, proba ? `${user}\n\nPOPRZEDNIA WERSJA ODRZUCONA: ${blad}. Napisz całość od nowa, trzymając się faktów. Linie zaczynaj DOKŁADNIE od tych etykiet:\n${wzor}` : user);
            try {
                const k = odczytajKomentarz(r.tekst, z.momenty.length, imiona);
                const zle = sprawdzLiczbyKomentarza(k, dozwolone);
                if (zle) throw new Error(zle);
                return { k, model, proby: proba + 1 };
            } catch (e) { blad = e.message; }
        }
        throw new Error(`Komentarz odrzucony dwa razy — ${blad}`);
    }

    /** Głosy kwestii; brak silnika albo błąd = napis z czasem czytania (uczciwie w `uwaga`). */
    async function glosy(id, z, kwestie) {
        const praca = E.plik(id, 'praca');
        const out = [];
        let bledy = 0, ostatni = null;
        for (const k of kwestie) {
            let plik = null, d = null;
            if (cfg.mow) {
                try { plik = await glosKwestii({ praca, kwestia: k, glos: k.kto, jezyk: z.jezyk, mow: cfg.mow }); d = await sekundy(plik); } catch (e) { bledy++; ostatni = e.message; plik = null; }
                if (plik && !(d > 0)) { bledy++; ostatni = 'plik głosu bez długości'; plik = null; }
            }
            out.push({ ...k, plik, d: plik ? d : czasCzytania(k.tekst) });
        }
        const uwaga = !cfg.mow ? 'Katedra nie ma silnika głosu — film ma same napisy.' : bledy ? `${bledy} z ${kwestie.length} kwestii bez głosu (napis): ${String(ostatni).slice(0, 200)}` : null;
        return { kwestie: out, uwaga };
    }

    async function montaz(id, p, z, kwestieZGlosem) {
        const praca = path.join(E.plik(id, 'praca'), 'montaz');
        await fs.rm(praca, { recursive: true, force: true });
        await fs.mkdir(praca, { recursive: true });
        const obraz = await koniecObrazu(E.plik(id, 'nagranie.webm'));
        // ⚠️ obraz bywa krótszy niż bieg z gry — plan kroimy do ostatniej klatki (zapas 0,1 s), inaczej stopklatka końca znika
        const dlugoscS = Math.max(0.5, Math.min((p.wynik?.dlugoscMs ?? 0) / 1000, obraz > 0.2 ? obraz - 0.1 : Infinity));
        const plan = planMontazu(kwestieZGlosem, dlugoscS);
        const glosyNaOsi = plan.kwestie.map((k, i) => ({ od: k.od, plik: kwestieZGlosem[i].plik })).filter((g) => g.plik);
        const { rozmiar } = await opiszKlip(E.plik(id, 'nagranie.webm'));
        // 📐 najpierw jeden kadr i stałe 30 kl/s (patrz filtrKadru), dopiero na tym cięcia; plik roboczy znika po bazie
        let zrodlo = E.plik(id, 'nagranie.webm');
        if (rozmiar) { await ffmpeg(argumentyKadru({ wejscie: zrodlo, wyjscie: 'kadr.mp4', rozmiar }), praca); zrodlo = path.join(praca, 'kadr.mp4'); }
        await ffmpeg(argumentyBazy({ wejscie: zrodlo, plan, glosy: glosyNaOsi, wyjscie: 'baza.mp4', rozmiar }), praca);
        if (rozmiar) await fs.rm(zrodlo, { force: true });
        const zrodloCz = cfg.czcionki.find((c) => c && fsSync.existsSync(c));
        if (!zrodloCz) throw new Error('Nie znalazłem czcionki z polskimi znakami (OTAKOS_POWITANIE_CZCIONKA).');
        await fs.copyFile(zrodloCz, path.join(praca, 'czcionka.ttf'));
        const kat = await cfg.katalogMontazy(PROJEKT);
        await fs.mkdir(kat, { recursive: true });
        const kto = [z.narrator, ...z.wspolprowadzacy].join('+');
        const filmy = {};
        for (const [format, F] of Object.entries(FORMATY)) {
            const pion = format === 'pionowy';
            const tytul = czystyNapis(`${z.jezyk === 'en' ? 'AI Escapade' : 'Eskapada AI'} · ${p.nazwaPokoju || p.pokoj}`);
            const tytulPliki = [];
            for (const [i, l] of zawin(tytul, pion ? 26 : 60, 2).entries()) { const n = `${format}-t-${i}.txt`; await fs.writeFile(path.join(praca, n), l, 'utf8'); tytulPliki.push(n); }
            const napisy = [];
            for (const k of plan.kwestie) {
                const pliki = [];
                for (const [i, l] of zawin(czystyNapis(k.tekst), pion ? 30 : 64, pion ? 5 : 3).entries()) { const n = `${format}-n${k.nr}-${i}.txt`; await fs.writeFile(path.join(praca, n), l, 'utf8'); pliki.push(n); }
                const imiePlik = `${format}-i${k.nr}.txt`;
                await fs.writeFile(path.join(praca, imiePlik), czystyNapis(NARRATORZY[k.kto]?.imie ?? k.kto), 'utf8');
                napisy.push({ od: k.od, do: k.do, kolor: kolorProwadzacego(k.kto), imiePlik, pliki });
            }
            const nazwa = `eskapada_${bezpNazwa(p.pokoj, 28)}_${kto}_${F.nazwa}_${z.jezyk}_${id.slice(-6)}.mp4`;
            await ffmpeg(argumentyFormatu({ format, tytulPliki, napisy, czcionka: 'czcionka.ttf', wyjscie: `film-${format}.mp4` }), praca);
            const op = cfg.oprawa ? await oprawRoom({ format, praca, jezyk: z.jezyk, pokoj: p.nazwaPokoju || p.pokoj, sekundyFilmu: plan.dlugosc }) : null;
            const cel = path.join(kat, nazwa);
            await fs.copyFile(path.join(praca, op ? op.plik : `film-${format}.mp4`), cel);
            filmy[format] = { plik: cel, nazwa, szer: F.szer, wys: F.wys, sekundy: op ? op.sekundy : plan.dlugosc, opis: F.opis, ...(op ? { oprawa: op.zrodla } : {}) };
        }
        return { filmy, plan: { bloki: plan.segmenty.length, sekundy: plan.dlugosc, nagranieS: Math.round(dlugoscS * 10) / 10 }, kwestie: plan.kwestie };
    }

    async function przebieg(id, { odKomentarza = true } = {}) {
        const etap = (e) => E.zmien(id, (q) => { q.zebra.etap = e; });
        try {
            let p = await E.paczka(id);
            const z = p.zebra;
            const ev = JSON.parse(await fs.readFile(E.plik(id, 'events.json'), 'utf8'));
            if (odKomentarza) {
                if (!cfg.chat) throw new Error('Most nie ma modelu do komentarza.');
                await etap('komentarz');
                const { k, model, proby } = await napiszKomentarz(z, ev);
                p = await E.zmien(id, (q) => Object.assign(q.zebra, { komentarz: k, model, proby, napisano: czas() }));
            }
            const dlugoscS = Math.max(0.5, (p.wynik?.dlugoscMs ?? 0) / 1000);
            await etap('glosy');
            const g = await glosy(id, p.zebra, kwestieKomentarza(p.zebra, dlugoscS));
            await etap('montaz');
            const m = await montaz(id, p, p.zebra, g.kwestie);
            await E.zmien(id, (q) => {
                Object.assign(q.zebra, { stan: 'gotowe', etap: null, powod: null, uwaga: g.uwaga, glosow: g.kwestie.filter((x) => x.plik).length, filmy: m.filmy, plan: m.plan, os: m.kwestie, gotowe: czas() });
                q.kolejka.zebra = 'gotowe'; q.kolejka.montaz = 'gotowe';
            });
            nadaj(`eskapada „${p.nazwaPokoju || p.pokoj}” skomentowana i zmontowana (16:9 i 9:16, ${m.plan.sekundy} s) — czeka na Impresariat`);
        } catch (e) {
            await E.zmien(id, (q) => { Object.assign(q.zebra, { stan: 'blad', powod: String(e.message || e).slice(0, 600) }); q.kolejka.zebra = 'blad'; }).catch(() => {});
        }
    }

    function zakolejkuj(id, fn) {
        wRobocie.add(id);
        kolejka = kolejka.then(fn).catch(() => {}).finally(() => wRobocie.delete(id));
        return kolejka;
    }

    async function zlec(id, { narrator = 'zebra', wspolprowadzacy = [], jezyk = null } = {}) {
        const p = await paczka(id);
        if (wRobocie.has(id)) throw new Error('Ta eskapada właśnie się robi.');
        if (p.stan !== 'gotowa') throw new Error(`Eskapada nie jest gotowa (stan: ${p.stan}) — potrzebne nagranie i events.json.`);
        if (!PROWADZACY.includes(narrator)) throw new Error(`Prowadzący: ${PROWADZACY.join(', ')}.`);
        const wsp = (Array.isArray(wspolprowadzacy) ? wspolprowadzacy : []).filter((k, i, a) => PROWADZACY.includes(k) && k !== narrator && a.indexOf(k) === i).slice(0, MAX_WSPOL);
        const ev = JSON.parse(await fs.readFile(E.plik(id, 'events.json'), 'utf8'));
        const momenty = momentyBiegu(ev);
        const j = ['pl', 'en'].includes(jezyk) ? jezyk : (p.jezyk === 'en' ? 'en' : 'pl');
        const q = await E.zmien(id, (x) => {
            x.zebra = { stan: 'robi', etap: 'czeka', narrator, wspolprowadzacy: wsp, jezyk: j, momenty, komentarz: null, filmy: null, powod: null, uwaga: null, zlecono: czas() };
            x.kolejka.zebra = 'robi'; x.kolejka.montaz = 'czeka';
        });
        zakolejkuj(id, () => przebieg(id));
        return q;
    }

    /** ✎ Poprawka Suwerena: jego słowo jest faktem (bez sprawdzania liczb); głosy i montaż od nowa. */
    async function popraw(id, komentarz) {
        const p = await paczka(id);
        if (wRobocie.has(id)) throw new Error('Ta eskapada właśnie się robi.');
        if (!p.zebra?.komentarz) throw new Error('Eskapada nie ma jeszcze komentarza.');
        const t = (x, dom) => (typeof x === 'string' && x.trim() ? x.trim().slice(0, 400) : dom);
        const k = p.zebra.komentarz;
        const n = { intro: t(komentarz?.intro, k.intro), momenty: k.momenty.map((m, i) => t(komentarz?.momenty?.[i], m)), outro: t(komentarz?.outro, k.outro) };
        const q = await E.zmien(id, (x) => { Object.assign(x.zebra, { komentarz: n, poprawiono: czas(), stan: 'robi', etap: 'czeka', powod: null, filmy: null }); x.kolejka.zebra = 'robi'; x.kolejka.montaz = 'czeka'; });
        zakolejkuj(id, () => przebieg(id, { odKomentarza: false }));
        return q;
    }

    /** Pełne nagranie: cały bieg 16:9 (układ z rozmytym tłem, tytuł) + oprawa RooM → katalog montaży `eskapady-ai`. */
    async function zrobPelne(id) {
        try {
            const p = await E.paczka(id);
            const jezyk = p.zebra?.jezyk ?? (p.jezyk === 'en' ? 'en' : 'pl');
            const praca = path.join(E.plik(id, 'praca'), 'pelne');
            await fs.rm(praca, { recursive: true, force: true });
            await fs.mkdir(praca, { recursive: true });
            const dlugoscS = Math.max(0.5, (p.wynik?.dlugoscMs ?? 0) / 1000);
            const wejscie = E.plik(id, 'nagranie.webm');
            const { maAudio, rozmiar } = await opiszKlip(wejscie);
            await ffmpeg(argumentyPelnego({ wejscie, dlugoscS, maAudio, wyjscie: 'baza-pelna.mp4', rozmiar }), praca);
            const zrodloCz = cfg.czcionki.find((c) => c && fsSync.existsSync(c));
            if (!zrodloCz) throw new Error('Nie znalazłem czcionki z polskimi znakami (OTAKOS_POWITANIE_CZCIONKA).');
            await fs.copyFile(zrodloCz, path.join(praca, 'czcionka.ttf'));
            const tytul = czystyNapis(`${jezyk === 'en' ? 'AI Escapade · full run' : 'Eskapada AI · pełne nagranie'} · ${p.nazwaPokoju || p.pokoj}`);
            const tytulPliki = [];
            for (const [i, l] of zawin(tytul, 60, 2).entries()) { const n = `pelne-t-${i}.txt`; await fs.writeFile(path.join(praca, n), l, 'utf8'); tytulPliki.push(n); }
            await ffmpeg(argumentyFormatu({ format: 'poziomy', tytulPliki, czcionka: 'czcionka.ttf', wejscie: 'baza-pelna.mp4', wyjscie: 'pelne-poziomy.mp4' }), praca);
            const op = cfg.oprawa ? await oprawRoom({ format: 'poziomy', praca, jezyk, pokoj: p.nazwaPokoju || p.pokoj, sekundyFilmu: dlugoscS, film: 'pelne-poziomy.mp4', wyjscie: 'pelne-oprawione.mp4' }) : null;
            const kat = await cfg.katalogMontazy(PROJEKT);
            await fs.mkdir(kat, { recursive: true });
            const nazwa = `eskapada_${bezpNazwa(p.pokoj, 28)}_pelne_${FORMATY.poziomy.nazwa}_${jezyk}_${id.slice(-6)}.mp4`;
            const cel = path.join(kat, nazwa);
            await fs.copyFile(path.join(praca, op ? op.plik : 'pelne-poziomy.mp4'), cel);
            await E.zmien(id, (q) => {
                q.pelne = { stan: 'gotowe', plik: cel, nazwa, jezyk, szer: FORMATY.poziomy.szer, wys: FORMATY.poziomy.wys, sekundy: op ? op.sekundy : Math.round(dlugoscS * 10) / 10,
                    dzwiekGry: maAudio, ...(op ? { oprawa: op.zrodla } : {}), przesuniecie: op ? op.przesuniecie : 0, publikacja: null, powod: null, gotowe: czas() };
            });
            nadaj(`pełne nagranie eskapady „${p.nazwaPokoju || p.pokoj}” gotowe (16:9${maAudio ? '' : ', bez dźwięku gry'})`);
        } catch (e) {
            await E.zmien(id, (q) => { q.pelne = { ...(q.pelne ?? {}), stan: 'blad', powod: String(e.message || e).slice(0, 600) }; }).catch(() => {});
        }
    }

    async function pelne(id) {
        const p = await paczka(id);
        if (wRobocie.has(id)) throw new Error('Ta eskapada właśnie się robi.');
        if (p.stan !== 'gotowa') throw new Error(`Eskapada nie jest gotowa (stan: ${p.stan}) — potrzebne nagranie i events.json.`);
        const q = await E.zmien(id, (x) => { x.pelne = { stan: 'robi', zlecono: czas(), powod: null, publikacja: null }; });
        zakolejkuj(id, () => zrobPelne(id));
        return q;
    }

    /**
     * 📺 Pełne nagranie do YouTube: publikacja stada (Kronikarz pisze tytuł i opis z faktów paczki) → ✓ Suwerena
     * w Izbie → Impresariat wysyła jako NIEPUBLICZNY (to pełny film do wypożyczenia, nie do przeglądania kanału).
     */
    async function doYouTube(id, { kanalId = null } = {}) {
        if (!cfg.publikuj) throw new Error('Most nie podał publikacji YouTube (PublikacjeYouTube).');
        let p = await paczka(id);
        if (p.pelne?.stan !== 'gotowe' || !p.pelne.plik || !fsSync.existsSync(p.pelne.plik)) throw new Error('Najpierw zrób pełne nagranie.');
        // 🔢 numer odcinka nadany raz, przy pierwszym zgłoszeniu (ponowne zgłoszenie zostawia ten sam)
        const { nr, podejscie } = numeracjaOdcinka(p, await E.lista());
        if (p.odcinek !== nr || p.podejscie !== podejscie) p = await E.zmien(id, (q) => { q.odcinek = nr; q.podejscie = podejscie; });
        const pub = await cfg.publikuj({
            plik: p.pelne.plik, jezyk: p.pelne.jezyk, kanalId: kanalId || undefined,
            nazwa: `${p.pelne.jezyk === 'en' ? 'AI Escapade — full run' : 'Eskapada AI — pełne nagranie'}: ${p.nazwaPokoju || p.pokoj}`,
            tytul: tytulOdcinka({ nr, pokoj: p.nazwaPokoju || p.pokoj, model: p.model || p.silnik, podejscie, jezyk: p.pelne.jezyk }),
            zrodlo: { projekt: PROJEKT, eskapadaId: id, rodzaj: 'pelne' }, kontekst: kontekstPelnego(p),
        });
        return E.zmien(id, (q) => { q.pelne.publikacja = { id: pub.id, etap: pub.etap, tytul: pub.tytul ?? null, blad: pub.blad ?? null, zgloszono: czas() }; });
    }

    /**
     * 🎙️ Głosy stron Księgi = nagrania kwestii z montażu Shorta (`glosKwestii` bez silnika czyta tylko pamięć —
     * nic nie nagrywa od nowa) → mp3 w `praca/teostory/glos-N.mp3`. Brak nagrania albo błąd = null dla tej strony.
     */
    async function glosyKsiegi(id, p, praca) {
        const z = p.zebra ?? {};
        const out = [];
        for (const [i, k] of kwestieKomentarza(z, 0).entries()) {
            try {
                const zrodlo = await glosKwestii({ praca: E.plik(id, 'praca'), kwestia: k, glos: k.kto, jezyk: z.jezyk, mow: null });
                const wy = path.join(praca, `glos-${i + 1}.mp3`);
                await ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', zrodlo, '-vn', '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '128k', wy], praca);
                out.push(wy);
            } catch { out.push(null); }
        }
        return out;
    }

    /** Kadr z nagrania (jpg 1280 px) jako dataURL; nie wyszedł = null (strona bez obrazu, nie błąd). */
    async function kadr(id, sekunda, praca, nr) {
        const wy = path.join(praca, `kadr-${nr}.jpg`);
        try {
            await ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-ss', Math.max(0, sekunda).toFixed(2), '-i', E.plik(id, 'nagranie.webm'), '-frames:v', '1', '-vf', 'scale=1280:-2', '-q:v', '4', wy], praca);
            return `data:image/jpeg;base64,${(await fs.readFile(wy)).toString('base64')}`;
        } catch { return null; }
    }

    /**
     * 🎟️ Wystaw na teostory.studio: pełne nagranie MUSI już być na YouTube (link z publikacji po ✓), Short idzie
     * jako darmowy zwiastun. Wypożyczenie 48 h, cena domyślnie 0,99 €.
     */
    async function naTeostory(id, { cenaEur = 0.99, zwiastun = 'pionowy' } = {}) {
        if (!cfg.wypozyczalnia) throw new Error('Most nie podał Wypożyczalni teostory.studio.');
        const p = await zPublikacja(await paczka(id));
        if (wRobocie.has(id)) throw new Error('Ta eskapada właśnie się robi.');
        if (p.zebra?.stan !== 'gotowe') throw new Error('Najpierw komentarz i montaż Studia Zebrra (Short).');
        const url = p.pelne?.publikacja?.url;
        if (!url) throw new Error('Pełne nagranie nie jest jeszcze na YouTube — zgłoś je i zatwierdź w Izbie; link przyjdzie po wysyłce.');
        const short = plikFilmu(p, zwiastun === 'poziomy' ? 'poziomy' : 'pionowy') ?? plikFilmu(p, 'poziomy');
        if (!short) throw new Error('Nie ma pliku Shorta na dysku — zmontuj od nowa.');
        const praca = path.join(E.plik(id, 'praca'), 'teostory');
        await fs.rm(praca, { recursive: true, force: true });
        await fs.mkdir(praca, { recursive: true });
        const dl = Math.max(0.5, (p.wynik?.dlugoscMs ?? 0) / 1000);
        const chwile = [Math.min(1, dl / 2), ...(p.zebra.momenty ?? []).map((m) => (m.t ?? 0) / 1000), Math.max(0, dl - 0.5)];
        const kadry = [];
        for (const [i, t] of chwile.entries()) kadry.push(await kadr(id, t, praca, i));
        const glosy = await glosyKsiegi(id, p, praca);
        const portrety = {};
        for (const kto of new Set(kwestieKomentarza(p.zebra, 0).map((k) => k.kto))) {
            const b = await fs.readFile(path.join(cfg.portrety ?? KATALOG_PORTRETOW, `${kto}.jpg`)).catch(() => null);
            if (b) portrety[kto] = `data:image/jpeg;base64,${b.toString('base64')}`;
        }
        const wpisAI = await Promise.resolve(cfg.wpisAI?.(id)).catch(() => null);   // 📜 Księga Wpisów AI (brak = bez karty)
        const book = ksiegaEskapady(p, { youtube: url, kadry, sekundy: p.pelne?.sekundy ?? null, portrety, wpisAI });
        const ev = JSON.parse(await fs.readFile(E.plik(id, 'events.json'), 'utf8').catch(() => '{}'));
        book.opodysk.nakladka = nakladkaEskapady(p, ev, przesunieciePelnego(p));
        const wpis = await cfg.wypozyczalnia.publikuj({ book, rentalTier: 'rental_48h', cenaEur, media: { 'zwiastun.mp4': short }, wystaw: true });
        for (const [strona, plik] of glosy.entries()) if (plik) await cfg.wypozyczalnia.dodajAudioStrony(wpis.id, { strona, plik });
        if (!wpis.wystawiona) await cfg.wypozyczalnia.wystaw(wpis.id);
        nadaj(`eskapada „${p.nazwaPokoju || p.pokoj}” wystawiona na teostory.studio (${wpis.cenaEur} € / 48 h, zwiastun za darmo)`);
        return E.zmien(id, (q) => { q.teostory = { id: wpis.id, cenaEur: wpis.cenaEur, kadrow: kadry.filter(Boolean).length, glosow: glosy.filter(Boolean).length, wystawiono: czas() }; });
    }

    /** Świeży etap publikacji (Izba, wysyłka, link) — bez zapisu, tylko do odpowiedzi. */
    async function zPublikacja(p) {
        const pid = p.pelne?.publikacja?.id;
        if (!pid || !cfg.stanPublikacji) return p;
        const s = await Promise.resolve(cfg.stanPublikacji(pid)).catch(() => null);
        if (!s) return p;
        return { ...p, pelne: { ...p.pelne, publikacja: { ...p.pelne.publikacja, etap: s.etap, tytul: s.tytul ?? p.pelne.publikacja.tytul, url: s.url ?? null, blad: s.blad ?? null } } };
    }

    /**
     * 📋 Ustawienia serii — `zebra-ustawienia.json` obok paczek eskapad: `playlista` (seria PL), `playlistaEn` (seria EN)
     * i `playlistaOgolna` (wszystkie odcinki, oba języki). Zapis zmienia tylko podane pole. Odcinek EN bez playlisty EN
     * nie idzie na polską — tylko na ogólną, jeśli jest.
     */
    const plikUstawien = () => path.join(E.katalog, 'zebra-ustawienia.json');
    async function ustawienia() {
        const u = await fs.readFile(plikUstawien(), 'utf8').then((t) => JSON.parse(t), () => ({}));
        return { playlista: idPlaylisty(u.playlista), playlistaEn: idPlaylisty(u.playlistaEn), playlistaOgolna: idPlaylisty(u.playlistaOgolna) };
    }
    async function ustaw(b = {}) {
        const u = await ustawienia();
        for (const k of ['playlista', 'playlistaEn', 'playlistaOgolna']) {
            if (!(k in b)) continue;
            const pusta = b[k] === null || String(b[k] ?? '').trim() === '';
            const id = pusta ? null : idPlaylisty(b[k]);
            if (!pusta && !id) throw new Error('To nie wygląda na playlistę YouTube — wklej link z „list=PL…”.');
            u[k] = id;
        }
        await fs.mkdir(E.katalog, { recursive: true });
        await fs.writeFile(plikUstawien(), JSON.stringify(u, null, 2));
        return u;
    }
    /** 📋 Playlista serii dla języka filmu (Impresariat po wysyłce). */
    async function playlistaSerii(jezyk) {
        const u = await ustawienia();
        return (jezyk === 'en' ? u.playlistaEn : u.playlista) ?? null;
    }
    /** 📋 Wszystkie playlisty odcinka: języka, potem ogólna (bez powtórzeń). */
    async function playlistyOdcinka(jezyk) {
        const u = await ustawienia();
        return [...new Set([await playlistaSerii(jezyk), u.playlistaOgolna].filter(Boolean))];
    }

    async function lista() {
        const out = [];
        for (const p of await E.lista()) out.push(await uporzadkuj(await zPublikacja(p.zebra?.stan === 'robi' || p.pelne?.stan === 'robi' ? await paczka(p.id) : p)));
        return out;
    }

    /**
     * 📁 Odcinek do katalogu swojego etapu. Nie rusza tego, co się robi (ffmpeg pisze w `praca/`), ani gdy `E` nie umie
     * przenosić (stary serwis w testach). Odpowiedź niesie `folder` po przeniesieniu.
     */
    async function uporzadkuj(p) {
        const etap = etapEskapady(p);
        if (!E.przenies || p.folder === etap || wRobocie.has(p.id) || p.zebra?.stan === 'robi' || p.pelne?.stan === 'robi') return { ...p, etap };
        const w = await E.przenies(p.id, etap).catch((e) => ({ przeniesiono: false, powod: e.message }));
        if (w.przeniesiono && p.folder) nadaj(`📁 „${p.nazwaPokoju || p.pokoj}” → ${etap}`);
        return { ...p, etap, folder: w.przeniesiono ? etap : p.folder };
    }

    function plikPelnego(p) {
        return p.pelne?.plik && fsSync.existsSync(p.pelne.plik) ? p.pelne.plik : null;
    }

    function plikFilmu(p, format) {
        const f = p.zebra?.filmy?.[format];
        return f?.plik && fsSync.existsSync(f.plik) ? f.plik : null;
    }

    return { zlec, popraw, pelne, doYouTube, naTeostory, ustawienia, ustaw, playlistaSerii, playlistyOdcinka, paczka, lista, plikFilmu, plikPelnego, wRobocie, czekaj: () => kolejka };
}

export function zamontujTrasyEskapadZebry(app, Z) {
    const odp = (res, p) => p.then((w) => res.json({ success: true, ...w })).catch((e) => res.status(/^Nie ma eskapady/.test(e.message) ? 404 : 400).json({ success: false, message: e.message }));
    app.get('/api/eskapady-zebra', (_req, res) => odp(res, (async () => ({
        prowadzacy: PROWADZACY.map((k) => ({ id: k, imie: NARRATORZY[k].imie, emoji: NARRATORZY[k].emoji })),
        etapy: ETAPY_ESKAPADY,
        formaty: FORMATY, eskapady: await Z.lista(),
    }))()));
    app.get('/api/eskapady-zebra/ustawienia', (_req, res) => odp(res, Z.ustawienia()));
    app.put('/api/eskapady-zebra/ustawienia', (req, res) => odp(res, Z.ustaw(req.body ?? {})));
    app.post('/api/eskapady-zebra/:id', (req, res) => odp(res, Z.zlec(req.params.id, req.body ?? {}).then((paczka) => ({ paczka }))));
    app.put('/api/eskapady-zebra/:id/komentarz', (req, res) => odp(res, Z.popraw(req.params.id, req.body ?? {}).then((paczka) => ({ paczka }))));
    app.post('/api/eskapady-zebra/:id/pelne', (req, res) => odp(res, Z.pelne(req.params.id).then((paczka) => ({ paczka }))));
    app.post('/api/eskapady-zebra/:id/pelne/youtube', (req, res) => odp(res, Z.doYouTube(req.params.id, req.body ?? {}).then((paczka) => ({ paczka }))));
    app.post('/api/eskapady-zebra/:id/teostory', (req, res) => odp(res, Z.naTeostory(req.params.id, req.body ?? {}).then((paczka) => ({ paczka }))));
    app.get('/api/eskapady-zebra/:id/pelne/film', async (req, res) => {
        try { const f = Z.plikPelnego(await Z.paczka(req.params.id)); return f ? res.sendFile(f) : res.status(404).end(); } catch { return res.status(404).end(); }
    });
    app.get('/api/eskapady-zebra/:id/film/:format', async (req, res) => {
        try { const p = await Z.paczka(req.params.id); const f = Z.plikFilmu(p, req.params.format); return f ? res.sendFile(f) : res.status(404).end(); } catch { return res.status(404).end(); }
    });
}

export default { etapEskapady, jezykOdcinka, idPlaylisty, tytulOdcinka, numeracjaOdcinka, ksiegaEskapady, argumentyPelnego, kontekstPelnego, argumentyKlocka, argumentyOprawy, tekstyOprawy, utworzEskapadyZebry, zamontujTrasyEskapadZebry, momentyBiegu, planMontazu, odczytajKomentarz, promptKomentarza, kwestieKomentarza };
