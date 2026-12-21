/**
 * 🎞️⚡ NAKŁADKI VORK (Suweren 2026-12-21: „wepnijmy vork w nasz przepływ wideo” — dymki „co AI mówiło” z events.json
 * i szybka belka na żywo pod OBS / TeO Story Studio).
 *
 * vork (github.com/voyager-so/vork, MIT/Apache-2.0) to renderer scen JSON na karcie (Vulkan). Katedra trzyma go w
 * `_OtakOs_AI/vork/vork.exe` (`OTAKOS_VORK` wygrywa) — instaluje Suweren, most go tylko woła; nie ma = odmowa z powodem.
 *
 *  1. NAKŁADKA BIEGU — `scenaBiegu` z danych, które Zebra JUŻ liczy z events.json (`nakladkaEskapady`: 💭 myśli AI,
 *     co Towarzysz zobaczył/usłyszał, komentarz prowadzących) + tytuł i podsumowanie z `wynik` biegu. vork wkleja
 *     to na nagranie (pełny film, a bez niego surowe nagranie.webm), ffmpeg dokłada dźwięk źródła → katalog montaży.
 *     Tokeny pokazujemy TYLKO, gdy bieg je zapisał (`wynik.zuzycie` albo `zuzycie` przy zdarzeniach) — inaczej
 *     belka mówi wprost, że licznika nie było. Nic nie dopisujemy poza faktami.
 *  2. BELKA NA ŻYWO — `scenaBelki`: cytat z czatu / głos Rady → PNG (przezroczysty), MOV ProRes 4444 z alfą (OBS)
 *     albo WebM VP9 z alfą (przeglądarka, TeO Story). Plik nazywany skrótem treści: ta sama belka drugi raz = od ręki.
 *
 * Czcionka: Aileron Bold z paczki vork (ma polskie znaki); emoji jej brakuje, więc znaki obrazkowe wypadają z tekstu.
 */
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';

export const CZCIONKA = 'Aileron-Bold.otf';
export const FORMATY_BELKI = ['png', 'mov', 'webm'];
const ZLOTO = '#e6c068', TLO = 'rgba(16,13,24,0.86)', BIEL = '#f7efd8';

/** Bez emoji i znaków sterujących (czcionka ich nie ma), białe znaki zwinięte. */
export const czystyTekst = (t, n = 400) => String(t ?? '')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

/** Ile linii zajmie tekst (Aileron Bold: średnio ~0,52 wielkości czcionki na znak). */
export const linii = (tekst, szer, rozmiar) => Math.max(1, Math.ceil(String(tekst).length * rozmiar * 0.52 / Math.max(40, szer)));

const zaokr = (x) => Math.round(x * 100) / 100;

/** Pudełko z etykietą i tekstem, które pojawia się w oknie [t, t+d] (sekundy filmu) z płynnym wejściem i zejściem. */
function pudelko({ nazwa, t, d, x, y, szer, etykieta, kolorEtykiety = ZLOTO, tekst, rozmiar = 30, wsuniecie = 24, akcent = ZLOTO }) {
    const wiersze = linii(tekst, szer - 48, rozmiar);
    const wys = 64 + wiersze * Math.round(rozmiar * 1.3) + 18;
    const dd = Math.max(0.8, d);
    const fade = Math.min(0.35, dd / 4);
    return {
        wys,
        wezel: {
            name: nazwa, active: [zaokr(t), zaokr(t + dd)], opacity: 0, translation: [x, y, 0],
            animation: [{ tracks: [
                { path: ['opacity'], keys: [[0, 0], [fade, 1], [zaokr(dd - fade), 1], [zaokr(dd), 0]] },
                { path: ['translation'], interpolation: 'CUBICSPLINE', keys: [[0, [x + wsuniecie, y, 0]], [0.45, [x, y, 0]]] },
            ] }],
            children: [
                { type: 'path', d: `M0 0h${szer}v${wys}H0Z`, fill: TLO },
                { type: 'path', d: `M0 0h8v${wys}H0Z`, fill: akcent },
                { type: 'text', content: etykieta, font: CZCIONKA, 'font-size': 22, 'letter-spacing': 2, fill: kolorEtykiety, translation: [26, 16, 0] },
                { type: 'text', content: tekst, width: szer - 48, font: CZCIONKA, 'font-size': rozmiar, 'line-height': 1.3, fill: BIEL, translation: [26, 52, 0] },
            ],
        },
    };
}

/** Tokeny zapisane przez bieg (wynik albo suma przy zdarzeniach) — null, gdy biegu nikt nie liczył. */
export function tokenyBiegu(ev) {
    const w = ev?.wynik?.zuzycie;
    if (w && Number.isFinite(Number(w.razem ?? (Number(w.wejscie) + Number(w.wyjscie))))) {
        return { wejscie: Number(w.wejscie) || 0, wyjscie: Number(w.wyjscie) || 0, razem: Number(w.razem ?? (Number(w.wejscie) + Number(w.wyjscie))) || 0 };
    }
    const z = (ev?.zdarzenia ?? []).map((x) => x?.zuzycie).filter((x) => x && Number.isFinite(Number(x.wejscie)));
    if (!z.length) return null;
    const wej = z.reduce((s, x) => s + (Number(x.wejscie) || 0), 0), wyj = z.reduce((s, x) => s + (Number(x.wyjscie) || 0), 0);
    return { wejscie: wej, wyjscie: wyj, razem: wej + wyj };
}

const liczba = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/**
 * Scena vork nakładki biegu. `dane` = wynik `nakladkaEskapady` (czasy w sekundach FILMU), `od`/`do` = wycinek filmu
 * (wszystko przesunięte o `od`), `plyta` = nazwa pliku filmu w katalogu sceny (null = przezroczyste tło).
 */
export function scenaBiegu(dane, { tytul = '', podtytul = '', podsumowanie = '', sekundy, od = 0, plyta = null, szer = 1920, wys = 1080, fps = 30, en = false } = {}) {
    const dl = Math.max(1, Number(sekundy) || 1);
    const w = (t, d) => ({ t: t - od, d });
    const widac = (t, d) => t + d > 0 && t < dl;
    const wezly = [];
    let n = 0;
    // 💭 myśli AI — prawy górny róg; nachodzące skracamy do początku następnej
    const mysli = [...(dane?.mysli ?? [])].sort((a, b) => a.t - b.t);
    mysli.forEach((m, i) => {
        const { t } = w(m.t, 0);
        const nast = mysli[i + 1] ? mysli[i + 1].t - od : Infinity;
        const d = Math.min(m.d, nast - t - 0.15);
        const tekst = czystyTekst(m.tekst, 260);
        if (!tekst || d < 0.8 || !widac(t, d)) return;
        const etyk = `${en ? 'AI THOUGHT' : 'MYŚL AI'}${m.ruch ? ` · ${czystyTekst(m.ruch, 40)}` : ''}`;
        wezly.push(pudelko({ nazwa: `mysl-${n++}`, t, d, x: szer - 60 - 760, y: 130, szer: 760, etykieta: etyk, tekst, rozmiar: 30 }).wezel);
    });
    // 👁️ co zobaczył / usłyszał — lewy dół
    const karty = [...(dane?.karty ?? [])].sort((a, b) => a.t - b.t);
    karty.forEach((k, i) => {
        const { t } = w(k.t, 0);
        const nast = karty[i + 1] ? karty[i + 1].t - od : Infinity;
        const d = Math.min(k.d, nast - t - 0.15);
        const tekst = czystyTekst(k.tekst, 300);
        if (!tekst || d < 0.8 || !widac(t, d)) return;
        const p = pudelko({ nazwa: `karta-${n++}`, t, d, x: 60, y: 0, szer: 820, etykieta: k.postep ? (en ? 'PROGRESS' : 'POSTĘP') : (en ? 'SEES · HEARS' : 'WIDZI · SŁYSZY'), kolorEtykiety: k.ok === false ? '#ff8a7a' : (k.postep ? '#8ff0a4' : ZLOTO), akcent: k.ok === false ? '#ff8a7a' : (k.postep ? '#8ff0a4' : ZLOTO), tekst, rozmiar: 28, wsuniecie: -24 });
        p.wezel.translation[1] = wys - 60 - p.wys;
        p.wezel.animation[0].tracks[1].keys = [[0, [36, wys - 60 - p.wys, 0]], [0.45, [60, wys - 60 - p.wys, 0]]];
        wezly.push(p.wezel);
    });
    // 🦓 komentarz prowadzących — prawy dół, imię w kolorze prowadzącego
    for (const k of dane?.komentarz ?? []) {
        const { t } = w(k.t, 0);
        const tekst = czystyTekst(k.tekst, 420);
        if (!tekst || !widac(t, k.d)) continue;
        const p = pudelko({ nazwa: `komentarz-${n++}`, t, d: k.d, x: szer - 60 - 820, y: 0, szer: 820, etykieta: czystyTekst(k.imie || k.kto, 40).toUpperCase(), kolorEtykiety: k.kolor || ZLOTO, akcent: k.kolor || ZLOTO, tekst, rozmiar: 28 });
        p.wezel.translation[1] = wys - 60 - p.wys;
        p.wezel.animation[0].tracks[1].keys = [[0, [szer - 60 - 820 + 24, wys - 60 - p.wys, 0]], [0.45, [szer - 60 - 820, wys - 60 - p.wys, 0]]];
        wezly.push(p.wezel);
    }
    // tytuł na starcie wycinka i podsumowanie na końcu
    if (tytul) wezly.push(pudelko({ nazwa: 'tytul', t: 0, d: Math.min(5, dl), x: 60, y: 130, szer: 900, etykieta: czystyTekst(podtytul, 80).toUpperCase() || 'ROOM COMPANION', tekst: czystyTekst(tytul, 120), rozmiar: 44 }).wezel);
    if (podsumowanie) {
        const dd = Math.min(7, dl);
        const p = pudelko({ nazwa: 'podsumowanie', t: dl - dd, d: dd, x: (szer - 1100) / 2, y: 0, szer: 1100, etykieta: en ? 'RUN SUMMARY' : 'PODSUMOWANIE BIEGU', tekst: czystyTekst(podsumowanie, 300), rozmiar: 34, wsuniecie: 0 });
        p.wezel.translation[1] = Math.round((wys - p.wys) / 2);
        p.wezel.animation[0].tracks[1].keys = [[0, [(szer - 1100) / 2, Math.round((wys - p.wys) / 2) + 20, 0]], [0.45, [(szer - 1100) / 2, Math.round((wys - p.wys) / 2), 0]]];
        wezly.push(p.wezel);
    }
    const scena = {
        version: 2,
        composition: { space: '2d' },
        render: { resolution: [szer, wys], fps, duration: zaokr(dl), background: plyta ? '#000000' : 'transparent' },
        nodes: [...(plyta ? [{ type: 'path', d: `M0 0h${szer}v${wys}H0Z`, fill: { image: 'plyta', fit: 'contain' } }] : []), ...wezly],
    };
    if (plyta) scena.images = { plyta: { file: plyta } };
    return scena;
}

/** Zdanie podsumowania z faktów biegu (kroki, odkrycia, czas, model, tokeny albo uczciwy brak licznika). */
export function podsumowanieBiegu(ev, { en = false } = {}) {
    const w = ev?.wynik ?? {}, b = ev?.bieg ?? {};
    const min = Math.floor((w.dlugoscMs ?? 0) / 60000), s = Math.round(((w.dlugoscMs ?? 0) % 60000) / 1000);
    const tok = tokenyBiegu(ev);
    const czesci = en
        ? [`${w.kroki ?? 0} steps`, `${w.odkrycia ?? 0} discoveries`, `${min} min ${s} s`, b.model || b.silnik, tok ? `${liczba(tok.razem)} tokens (${liczba(tok.wejscie)} in / ${liczba(tok.wyjscie)} out)` : 'no token counter in this run']
        : [`${w.kroki ?? 0} kroków`, `${w.odkrycia ?? 0} odkryć`, `${min} min ${s} s`, b.model || b.silnik, tok ? `${liczba(tok.razem)} tokenów (${liczba(tok.wejscie)} wejście / ${liczba(tok.wyjscie)} wyjście)` : 'ten bieg nie liczył tokenów'];
    return czesci.filter(Boolean).join(' · ');
}

/** Scena belki na żywo: cytat + podpis (kto mówi), przezroczyste tło, wejście z boku. */
export function scenaBelki({ tekst, kto = '', podpis = '', sekundy = 4, szer = 1920, wys = 1080, kolor = ZLOTO, pozycja = 'dol' } = {}) {
    const t = czystyTekst(tekst, 280);
    if (!t) throw new Error('Belka bez tekstu.');
    const etykieta = [czystyTekst(kto, 40), czystyTekst(podpis, 60)].filter(Boolean).join(' · ').toUpperCase() || 'KATEDRA OTAKOS';
    const dl = Math.min(20, Math.max(1, Number(sekundy) || 4));
    const p = pudelko({ nazwa: 'belka', t: 0, d: dl, x: 80, y: 0, szer: Math.min(1400, szer - 160), etykieta, kolorEtykiety: kolor, akcent: kolor, tekst: t, rozmiar: 42, wsuniecie: -60 });
    const y = pozycja === 'gora' ? 80 : wys - 90 - p.wys;
    p.wezel.translation[1] = y;
    // belka zostaje do końca (bez zejścia) — w OBS znika razem ze źródłem
    p.wezel.animation[0].tracks = [
        { path: ['opacity'], keys: [[0, 0], [0.3, 1], [dl, 1]] },
        { path: ['translation'], interpolation: 'CUBICSPLINE', keys: [[0, [20, y, 0]], [0.5, [80, y, 0]]] },
    ];
    return { version: 2, composition: { space: '2d' }, render: { resolution: [szer, wys], fps: 30, duration: dl, background: 'transparent' }, nodes: [p.wezel] };
}

/** vork Katedry: `OTAKOS_VORK` → `_OtakOs_AI/vork/vork.exe` (obok repo) → null. */
export function znajdzVork({ env = process.env, korzen = process.cwd() } = {}) {
    const kandydaci = [env.OTAKOS_VORK, path.join(korzen, '..', '_OtakOs_AI', 'vork', process.platform === 'win32' ? 'vork.exe' : 'vork'), path.join(korzen, '_OtakOs_AI', 'vork', 'vork.exe')].filter(Boolean);
    return kandydaci.find((p) => fsSync.existsSync(p)) ?? null;
}

/**
 * @param {{ vork: string|null, katalog: string, ffmpeg?: string, eskapady?: object, nakladka?: (p, ev, przes) => object, przesuniecie?: (p) => number, katalogMontazy?: (projekt:string)=>string, kolory?: Record<string,string>, szyna?: object, uruchom?: Function }} cfg
 */
export function utworzNakladkiVork(cfg) {
    const ffmpeg = cfg.ffmpeg ?? 'ffmpeg';
    const katBelek = path.join(cfg.katalog, 'belki');
    const uruchom = cfg.uruchom ?? ((plik, args, opcje) => new Promise((ok, zle) => execFile(plik, args, { maxBuffer: 32 * 1024 * 1024, windowsHide: true, ...opcje }, (e, out, err) => (e ? zle(new Error(`${path.basename(plik)}: ${String(err || e.message).trim().split('\n').slice(-4).join(' | ').slice(0, 600)}`)) : ok(out)))));
    const czcionkaZrodlo = () => (cfg.vork ? path.join(path.dirname(cfg.vork), 'examples', '2d', 'assets', CZCIONKA) : null);
    const prace = new Map();   // id eskapady → stan pracy (jedna naraz na eskapadę, w pamięci)
    let biegnie = null;        // jedna nakładka biegu naraz (karta)

    function wymagaj() { if (!cfg.vork) throw new Error('Brak vork — zainstaluj do _OtakOs_AI/vork (albo ustaw OTAKOS_VORK).'); }

    /** Render sceny w katalogu `praca` (czcionka obok sceny). `at` = jedna klatka. */
    async function renderuj(scena, praca, wyjscia, { at = null } = {}) {
        wymagaj();
        await fs.mkdir(praca, { recursive: true });
        const cz = path.join(praca, CZCIONKA);
        if (!fsSync.existsSync(cz)) await fs.copyFile(czcionkaZrodlo(), cz);
        await fs.writeFile(path.join(praca, 'scena.json'), JSON.stringify(scena), 'utf8');
        const args = ['render', 'scena.json', ...wyjscia.flatMap((o) => ['--out', o]), ...(at != null ? ['--at', String(at)] : [])];
        await uruchom(cfg.vork, args, { cwd: praca, timeout: 6 * 3600_000 });
    }

    async function stan() {
        return { vork: !!cfg.vork, plik: cfg.vork ? path.basename(cfg.vork) : null, formaty: FORMATY_BELKI, biegnie: biegnie ? { id: biegnie } : null, powod: cfg.vork ? null : 'Brak vork w _OtakOs_AI/vork.' };
    }

    /** Belka na żywo → plik w schowku (skrót treści); ten sam tekst i format = bez renderu. */
    async function belka({ tekst, kto = '', podpis = '', format = 'png', sekundy = 4, pozycja = 'dol', kolor } = {}) {
        if (!FORMATY_BELKI.includes(format)) throw new Error(`Format belki: ${FORMATY_BELKI.join(', ')}.`);
        const scena = scenaBelki({ tekst, kto, podpis, sekundy, pozycja, ...(kolor && /^#[0-9a-f]{6}$/i.test(kolor) ? { kolor } : {}) });
        const klucz = crypto.createHash('sha1').update(JSON.stringify([scena, format])).digest('hex').slice(0, 16);
        const nazwa = `belka-${klucz}.${format}`;
        const cel = path.join(katBelek, nazwa);
        const start = Date.now();
        if (fsSync.existsSync(cel)) return { plik: nazwa, ms: 0, zeSchowka: true };
        const praca = path.join(katBelek, `.praca-${klucz}`);
        try {
            if (format === 'png') await renderuj(scena, praca, ['belka.png'], { at: Math.min(1, scena.render.duration) });
            else await renderuj(scena, praca, ['belka.mov']);
            const wynik = path.join(praca, format === 'png' ? 'belka.png' : 'belka.mov');
            if (format === 'webm') await uruchom(ffmpeg, ['-v', 'error', '-y', '-i', wynik, '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '30', '-auto-alt-ref', '0', '-deadline', 'realtime', '-cpu-used', '8', cel]);
            else await fs.rename(wynik, cel);
        } finally { await fs.rm(praca, { recursive: true, force: true }).catch(() => {}); }
        return { plik: nazwa, ms: Date.now() - start, zeSchowka: false };
    }

    const plikBelki = (nazwa) => {
        if (!/^belka-[0-9a-f]{16}\.(png|mov|webm)$/.test(String(nazwa))) return null;
        const p = path.join(katBelek, nazwa);
        return fsSync.existsSync(p) ? p : null;
    };

    /**
     * Nakładka biegu na nagranie eskapady. `od`/`do` w sekundach filmu (wycinek, np. próba) — bez nich cały film.
     * W tle; stan: `pracaBiegu(id)`. Film: katalog montaży projektu eskapad, `*_vork_16x9_*.mp4`.
     */
    async function nakladkaBiegu(id, { od = null, do: doS = null } = {}) {
        wymagaj();
        if (!cfg.eskapady) throw new Error('Nakładki biegu potrzebują Studia Eskapad.');
        if (biegnie) throw new Error(`Trwa nakładka innej eskapady (${biegnie}) — jedna naraz.`);
        const p = await cfg.eskapady.paczka(id);
        const ev = JSON.parse(await fs.readFile(cfg.eskapady.plik(id, 'events.json'), 'utf8'));
        const pelny = p.pelne?.stan === 'gotowe' && p.pelne?.plik && fsSync.existsSync(p.pelne.plik) ? p.pelne.plik : null;
        const zrodlo = pelny ?? cfg.eskapady.plik(id, 'nagranie.webm');
        if (!fsSync.existsSync(zrodlo)) throw new Error('Eskapada nie ma nagrania (ani pełnego filmu, ani nagranie.webm).');
        const przes = pelny ? (cfg.przesuniecie?.(p) ?? 0) : 0;
        const calosc = pelny ? Number(p.pelne.sekundy) || null : (ev?.wynik?.dlugoscMs ?? 0) / 1000;
        const a = Math.max(0, Number(od) || 0);
        const b = doS != null ? Math.min(Number(doS), calosc ?? Number(doS)) : calosc;
        if (!b || b - a < 1) throw new Error('Wycinek krótszy niż 1 s albo nieznana długość filmu.');
        biegnie = id;
        prace.set(id, { stan: 'robi', etap: 'scena', od: a, do: b, zrodlo: pelny ? 'pelne' : 'nagranie', start: new Date().toISOString() });
        const zadanie = (async () => {
            const praca = path.join(cfg.katalog, 'biegi', String(id).replace(/[^a-z0-9-]/gi, '_'));
            const t0 = Date.now();
            try {
                await fs.rm(praca, { recursive: true, force: true });
                await fs.mkdir(praca, { recursive: true });
                const en = (p.jezyk ?? ev?.bieg?.jezyk) === 'en';
                const dane = cfg.nakladka(p, ev, przes);
                const kolory = cfg.kolory ?? {};
                dane.komentarz = (dane.komentarz ?? []).map((k) => ({ ...k, kolor: kolory[k.kto] ?? null }));
                // płyta: wycinek źródła (cały film = sam plik; wycinek — szybkie przekodowanie, żeby czas szedł od 0)
                prace.get(id).etap = 'plyta';
                let plyta = zrodlo;
                if (a > 0 || (calosc && b < calosc - 0.05)) {
                    plyta = path.join(praca, 'plyta.mp4');
                    await uruchom(ffmpeg, ['-v', 'error', '-y', '-ss', String(a), '-t', String(b - a), '-i', zrodlo, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '18', '-c:a', 'aac', plyta], { timeout: 3600_000 });
                } else {
                    await fs.copyFile(zrodlo, path.join(praca, `plyta${path.extname(zrodlo)}`));
                    plyta = path.join(praca, `plyta${path.extname(zrodlo)}`);
                }
                const scena = scenaBiegu(dane, {
                    tytul: `${p.nazwaPokoju || p.pokoj || ev?.bieg?.nazwaPokoju || ''}`, podtytul: `RooM Companion · ${ev?.bieg?.model || p.model || ''}`,
                    podsumowanie: podsumowanieBiegu(ev, { en }), sekundy: b - a, od: a, plyta: path.basename(plyta), en,
                });
                prace.get(id).etap = 'vork';
                prace.get(id).warstw = scena.nodes.length - 1;
                await renderuj(scena, praca, ['obraz.mp4']);
                prace.get(id).etap = 'dzwiek';
                const katalogWyj = cfg.katalogMontazy?.('eskapady-ai') ?? path.join(cfg.katalog, 'filmy');
                await fs.mkdir(katalogWyj, { recursive: true });
                const nazwa = `eskapada_${String(p.pokoj || 'bieg').replace(/[^a-z0-9-]/gi, '-').slice(0, 30)}_vork_16x9_${en ? 'en' : 'pl'}_${String(id).slice(-6)}${a > 0 || b < (calosc ?? b) ? `_${Math.round(a)}-${Math.round(b)}s` : ''}.mp4`;
                const cel = path.join(katalogWyj, nazwa);
                await uruchom(ffmpeg, ['-v', 'error', '-y', '-i', path.join(praca, 'obraz.mp4'), '-i', plyta, '-map', '0:v:0', '-map', '1:a:0?', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', cel], { timeout: 3600_000 });
                prace.set(id, { ...prace.get(id), stan: 'gotowe', etap: null, plik: cel, nazwa, sekundy: Math.round((b - a) * 10) / 10, renderS: Math.round((Date.now() - t0) / 100) / 10, gotowe: new Date().toISOString() });
                cfg.szyna?.publikuj?.({ typ: 'vork', tekst: `🎞️ Nakładka vork gotowa: ${nazwa}`, dane: { id, nazwa } });
                await fs.rm(praca, { recursive: true, force: true }).catch(() => {});
            } catch (e) {
                prace.set(id, { ...prace.get(id), stan: 'blad', powod: String(e.message || e).slice(0, 600) });
            } finally { biegnie = null; }
        })();
        if (cfg.czekaj) await zadanie;
        return prace.get(id);
    }

    const pracaBiegu = (id) => prace.get(id) ?? null;
    const plikBiegu = (id) => { const w = prace.get(id); return w?.stan === 'gotowe' && w.plik && fsSync.existsSync(w.plik) ? w.plik : null; };

    return { stan, belka, plikBelki, nakladkaBiegu, pracaBiegu, plikBiegu, renderuj };
}

/** Trasy (Straż: `/api/vork` i `/api/eskapady…` — tylko maszyna). */
export function zamontujTrasyNakladekVork(app, N) {
    const odp = (res, p) => p.then((w) => res.json({ success: true, ...w })).catch((e) => res.status(/^Brak vork/.test(e.message) ? 503 : (/^Nie ma eskapady/.test(e.message) ? 404 : 400)).json({ success: false, message: e.message }));
    app.get('/api/vork/stan', (_req, res) => odp(res, N.stan()));
    app.post('/api/vork/belka', (req, res) => odp(res, N.belka(req.body ?? {}).then((w) => ({ ...w, adres: `/api/vork/belka/${w.plik}` }))));
    app.get('/api/vork/belka/:plik', (req, res) => {
        const p = N.plikBelki(req.params.plik);
        if (!p) return res.status(404).json({ success: false, message: 'Nie ma takiej belki.' });
        return res.sendFile(p);
    });
    app.post('/api/eskapady-zebra/:id/vork', (req, res) => odp(res, N.nakladkaBiegu(req.params.id, { od: req.body?.od ?? null, do: req.body?.do ?? null }).then((praca) => ({ praca }))));
    app.get('/api/eskapady-zebra/:id/vork', (req, res) => res.json({ success: true, praca: N.pracaBiegu(req.params.id) }));
    app.get('/api/eskapady-zebra/:id/vork/film', (req, res) => {
        const p = N.plikBiegu(req.params.id);
        if (!p) return res.status(404).json({ success: false, message: 'Nakładka vork tej eskapady nie jest gotowa.' });
        return res.sendFile(p);
    });
}

export default { utworzNakladkiVork, zamontujTrasyNakladekVork, scenaBiegu, scenaBelki, podsumowanieBiegu, tokenyBiegu, znajdzVork, czystyTekst };
