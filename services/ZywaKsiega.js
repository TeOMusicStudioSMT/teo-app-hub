/**
 * 📖 Żywa Księga (Suweren 2026-10-29: „magiczna książka… zostawiam parę słów, a stado dotworzy obrazki, filmy…
 * mogę tam dodać nagranie żywych słów z swą facjatą… pokazać się światu”). Prototyp z Gemini Canvas
 * (`_OtakOs_Components/zywa_ksi_ga_multimedialny_dziennik.tsx`) stał na Firestore Canvasa, nagranie się nie zapisywało,
 * a „media od Stada” dokładał ręcznie każdy gość — tu wszystko jest naprawdę i lokalnie.
 *
 * Wpis = katalog `<katalog>/zywa-ksiega/<id>/` {wpis.json, zdjecie.jpg?, nagranie.mp4?, ilustracja.png?}:
 *  - Iskra Suwerena (tekst ≤ 4000) + opcjonalne zdjęcie (dowolny obraz → ffmpeg → JPEG ≤ 2048 px BEZ metadanych —
 *    EXIF z GPS i aparatem nie wychodzi do świata) + nagranie twarzy (webm/mp4 → ffmpeg → mp4) + rysunki AniDoodle Suwerena;
 *  - stado dotwarza samo, po kolei, jeden wpis naraz: SŁOWO (Kronikarz, model przydziału — odpowiedź na Iskrę, nic nie
 *    dopowiada) i ILUSTRACJA (Paleta, FLUX przez ComfyUI — symboliczny obraz w stylu iluminowanego rękopisu, opis kadru
 *    pisze Kronikarz w tym samym zapytaniu). Każdy dodatek ma autora, stan (czeka/robi/gotowe/blad) i powód.
 * Restart w trakcie = „robi” → błąd z powodem (↻ ponów). Usunięcie = `_kosz/` (nigdy w nicość).
 * Publiczny odczyt (wizytówka, otakos.wtf) = krok 3, pole `publiczny` już jest.
 */
import { czystyWpis } from './CzystyWpis.js';
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { nagranieDoMp4 } from './OdcinkiStudia.js';
import { listaDlaKronikarza, znajdzStyl, sufiksStylu } from './StylePalety.js';

export const MAX_TEKSTU = 4000;
export const MAX_RYSUNKU = 300_000;   // JSON klatek AniDoodle
export const MAX_RYSUNKOW = 6;
export const MAX_ZDJECIA = 25 * 1024 * 1024;
export const BOK_ZDJECIA = 2048;
/** ffmpeg: obraz → JPEG, dłuższy bok ≤ BOK_ZDJECIA (nie powiększa), bez metadanych. Orientację EXIF ffmpeg stosuje sam. */
export const argumentyZdjecia = (we, wy) => ['-hide_banner', '-loglevel', 'error', '-y', '-i', we, '-frames:v', '1',
    '-vf', `scale='min(${BOK_ZDJECIA},iw)':'min(${BOK_ZDJECIA},ih)':force_original_aspect_ratio=decrease,format=yuvj420p`,
    '-map_metadata', '-1', '-q:v', '3', wy];
const ID = /^k-\d{8}-[0-9a-f]{6}$/;

export const SYSTEM_SLOWA = 'Jesteś Kronikarzem stada TeOgochi Katedry OtakOS. Suweren zostawił rano w Żywej Księdze kilka słów z przepływu. '
    + 'Odpowiadasz mu krótko i ciepło, w JEGO języku: 2–3 zdania, które oddają ducha jego słów — bez pouczania, bez dopowiadania faktów, '
    + 'których nie napisał, bez emoji i markdownu. Potem jedna linia z opisem ilustracji po ANGIELSKU: symboliczny obraz (światło, natura, '
    + 'przestrzeń, symbole), bez twarzy prawdziwych ludzi, bez napisów i liter.\n'
    + 'FORMAT (dokładnie dwie linie):\nSŁOWO: <2–3 zdania>\nOBRAZ: <opis ilustracji po angielsku, 20–60 słów>';
export const STYL_ILUSTRACJI = ', illuminated manuscript illustration on aged parchment, ink line and gold leaf, warm amber and deep cyan, '
    + 'soft glow, hand-drawn, no text, no letters, no watermark';

/**
 * 🎨 Z listą stylów anidoodle (services/StylePalety.js) Kronikarz dopisuje trzecią linię „STYL: <id>” — sposób robienia
 * znaku, który pasuje do nastroju Iskry. Bez listy = dawne dwie linie i stały styl Palety.
 */
export function systemSlowa(listaStylow = '') {
    if (!listaStylow) return SYSTEM_SLOWA;
    return SYSTEM_SLOWA.replace('FORMAT (dokładnie dwie linie):', 'Na koniec wybierz JEDEN styl ilustracji z listy — ten, którego medium najlepiej oddaje nastrój słów '
        + '(wpisz samo id z listy):\n' + listaStylow + '\nFORMAT (dokładnie trzy linie):')
        + '\nSTYL: <id z listy>';
}

/**
 * 🌍 Przekład dla świata (Suweren 2026-10-29: „na otakos jest język EN… nie tłumaczy Żywej Księgi”). Kronikarz przekłada
 * WIERNIE: słowa Suwerena z jego wielokropkami, wersalikami i emoji — to jego głos, nie redakcja. Tłumacz interfejsu
 * (services/Tlumacz.js) robi krótkie napisy przycisków do 600 znaków — tu potrzebny jest przekład całej Iskry.
 */
export const SYSTEM_PRZEKLADU = 'Jesteś Kronikarzem stada TeOgochi. Przekładasz wpis Żywej Księgi na angielski dla gości otakos.wtf. '
    + 'Przekład WIERNY i ludzki: zachowaj wielokropki, wersaliki, emoji, nazwy własne i rytm autora; niczego nie dopisuj, nie wygładzaj, '
    + 'nie komentuj. Gdy fragment jest już po angielsku — oddaj go bez zmian.\n'
    + 'FORMAT (dokładnie tak, znaczniki w osobnych liniach):\n=== TEKST ===\n<przekład słów Suwerena>\n=== SŁOWO ===\n<przekład odpowiedzi Kronikarza albo pusto>';

/**
 * „Przekład”, który nadal jest po polsku (na żywo 2026-10-29: teogochi_yay oddał słowa Suwerena bez zmian, a swoje
 * przełożył). Nazwy własne w nawiasie — np. „(Świadomość Chrystusowa)” — nie przeszkadzają: liczymy GĘSTOŚĆ polskich
 * liter i polskie słówka funkcyjne, nie samą obecność.
 */
export function wciazPoPolsku(tekst) {
    const t = ` ${String(tekst ?? '').toLowerCase()} `;
    const litery = (t.match(/\p{L}/gu) ?? []).length || 1;
    const diakrytyki = (t.match(/[ąćęłńóśźż]/g) ?? []).length;
    // tylko słówka JEDNOZNACZNIE polskie — „i”, „to”, „do”, „na”, „no” są też angielskie (fałszywy alarm na żywo 2026-10-29)
    const slowka = (t.match(/[\s,.;:!?„"(](się|jest|nie|że|czy|ale|lecz|jak|kto|niech|tego|iż|oraz|jestem|który|która|bo|już|tylko|jeszcze|gdy)(?=[\s,.;:!?”")])/g) ?? []).length;
    return diakrytyki / litery > 0.03 || slowka >= 3;
}

/** „=== TEKST === … === SŁOWO === …” → { tekst, slowo } albo null. */
export function odczytajPrzeklad(odp) {
    const t = String(odp ?? '').replace(/<think>[\s\S]*?<\/think>/gi, '');
    const m = t.match(/===\s*TEKST\s*===\s*([\s\S]*?)(?:===\s*S[ŁL]OWO\s*===\s*([\s\S]*))?$/i);
    const tekst = m?.[1]?.trim();
    if (!tekst || tekst.length < 2) return null;
    return { tekst: tekst.slice(0, MAX_TEKSTU), slowo: m[2]?.trim().slice(0, 900) || null };
}

/** „SŁOWO: … / OBRAZ: … / STYL: …” → { slowo, obraz, styl } albo null (styl = surowe id; listę sprawdza StylePalety). */
export function odczytajSlowo(tekst) {
    const t = String(tekst ?? '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/\*\*/g, '');
    // etykiety bywają po angielsku i w tej samej linii („… duszę. Image: a gentle flow…”) — nie mogą wejść do słowa ani opisu
    const ETYKIETA_OBRAZU = /(?:^|\s)(?:OBRAZ|IMAGE|PICTURE|KADR|STYL|STYLE)\s*:/i;
    const ETYKIETA_STYLU = /(?:^|\s)(?:STYL|STYLE)\s*:/i;
    const slowo = t.match(/S[ŁL]OWO\s*:\s*([\s\S]*)/i)?.[1]?.split(ETYKIETA_OBRAZU)[0]?.replace(/\s+/g, ' ').trim();
    const obraz = t.match(/(?:OBRAZ|IMAGE|PICTURE|KADR)\s*:\s*([\s\S]+)/i)?.[1]?.split('\n')[0]?.split(ETYKIETA_STYLU)[0]?.trim();
    const styl = t.match(/(?:^|\s)(?:STYL|STYLE)\s*:\s*([^\n]+)/i)?.[1]?.trim() || null;
    if (!slowo || slowo.length < 10) return bezEtykiet(t);
    return { slowo: slowo.slice(0, 900), obraz: obraz && obraz.length >= 10 ? obraz.slice(0, 600) : null, styl: styl ? styl.slice(0, 60) : null };
}

/**
 * Trzy linie BEZ etykiet (na żywo 2026-10-31: teogochi_yay z `think: false` oddaje słowo / opis po angielsku / id stylu
 * w osobnych liniach, ale bez „SŁOWO:”, „OBRAZ:”, „STYL:” — dwa wpisy dostały przez to błąd i ten sam zapasowy obraz).
 * Od końca: ostatnia linia = jedno słowo (id stylu), potem linia bez polskich liter i ≥ 6 słów = opis kadru, reszta = słowo.
 */
function bezEtykiet(t) {
    const linie = t.split('\n').map((l) => l.trim()).filter(Boolean);
    if (linie.length < 2) return null;
    let styl = null, obraz = null;
    if (/^[A-Za-z][A-Za-z0-9_-]{2,40}$/.test(linie.at(-1))) styl = linie.pop();
    const ost = linie.at(-1);
    if (linie.length >= 2 && !/[ąćęłńóśźż]/i.test(ost) && ost.split(/\s+/).length >= 6) obraz = linie.pop();
    const slowo = linie.join(' ').replace(/\s+/g, ' ').trim();
    if (!obraz || slowo.length < 10) return null;   // bez opisu kadru to nie jest ten format — niech zostanie błąd
    return { slowo: slowo.slice(0, 900), obraz: obraz.slice(0, 600), styl: styl ? styl.slice(0, 60) : null };
}

/** Zapasowe kadry, gdy Kronikarz nie odda opisu — różne dla różnych wpisów (dawniej jeden = ten sam obraz za każdym razem). */
export const ZAPASOWE_KADRY = [
    'a symbolic scene of warm morning light, a winding path and old roots, a quiet hopeful mood',
    'a lantern glowing on a misty shore at dawn, small boats resting, calm water reflecting soft gold',
    'an old tree with luminous leaves under a starry sky, fireflies drifting like tiny notes',
    'a window opening onto a sea of clouds at sunrise, a warm cup and a feather on the sill',
    'a spiral staircase of light rising through a quiet forest, petals floating upward',
    'a small island with a single glowing hut under an aurora, gentle waves around it',
    'two hands of light holding a seed that sprouts into a tiny galaxy, soft warm glow',
    'a mountain path at golden hour, a stone cairn and a ribbon of light leading to the summit',
];
export const zapasowyKadr = (id) => {
    let h = 0;
    for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return ZAPASOWE_KADRY[h % ZAPASOWE_KADRY.length];
};

/** Rysunek AniDoodle: { klatki: [[{ kolor, grubosc, punkty: [[x,y]…] }…]] } — współrzędne 0–1, 1–3 klatki. */
export function oczyscRysunek(r) {
    const klatki = Array.isArray(r?.klatki) ? r.klatki.slice(0, 3) : [];
    const czyste = klatki.map((k) => (Array.isArray(k) ? k : []).slice(0, 400).map((s) => ({
        kolor: /^#[0-9a-f]{6}$/i.test(String(s?.kolor)) ? s.kolor : '#5b3a1a',
        grubosc: Math.max(1, Math.min(20, Number(s?.grubosc) || 3)),
        punkty: (Array.isArray(s?.punkty) ? s.punkty : []).slice(0, 2000)
            .map((p) => [Number(p?.[0]), Number(p?.[1])]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= 1 && y >= 0 && y <= 1)
            .map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4]),
    })).filter((s) => s.punkty.length >= 2));
    if (!czyste.some((k) => k.length)) throw new Error('Rysunek jest pusty — narysuj choć jedną kreskę.');
    return { klatki: czyste.filter((k) => k.length) };
}

const dzisiaj = (d = new Date()) => d.toISOString().slice(0, 10).replace(/-/g, '');
/** `piszModelem` mostu oddaje { tekst, silnik } — przyjmujemy też goły napis. */
const tekstOdpowiedzi = (r) => (typeof r === 'string' ? r : r?.tekst ?? '');
/**
 * Podmiana pliku na Windowsie pada (EPERM/EBUSY/EACCES), gdy ktoś go akurat czyta — Hub i StoL odświeżają Księgę
 * co kilka sekund, a stado w tym czasie zapisuje. Krótkie ponowienia zamiast utraconego zapisu (złapane w testach 2026-10-29).
 */
export async function podmien(z, na, prob = 8) {
    for (let i = 0; ; i++) {
        try { return await fs.rename(z, na); }
        catch (e) {
            if (i >= prob || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
            await new Promise((r) => setTimeout(r, 15 * (i + 1)));
        }
    }
}

/** ComfyUI budzony przez most mówi „wstaje” — to nie porażka, tylko chwila czekania. */
export const MAX_FILMOW = 6;
export const COMFY_WSTAJE = /wstaje|budz|startu|starting|not ready/i;

export function utworzZywaKsiege(cfg = {}) {
    const katalog = path.join(cfg.katalog ?? path.join(process.cwd(), '_OtakOs_Wymiar'), 'zywa-ksiega');
    const kosz = path.join(katalog, '_kosz');
    const dir = (id) => path.join(katalog, id);
    // 🎨 style Palety ze skilla anidoodle (cfg.style = StylePalety.wczytajStyle()); pusta lista = dawny jeden styl
    const style = Array.isArray(cfg.style) ? cfg.style : [];
    const SYSTEM = systemSlowa(listaDlaKronikarza(style));
    const plikWpisu = (id) => path.join(dir(id), 'wpis.json');
    const kolejka = [];
    let pracuje = false;
    let zapis = Promise.resolve();

    async function czytaj(id) {
        if (!ID.test(String(id))) throw new Error('Nie ma takiego wpisu.');
        try { return JSON.parse(await fs.readFile(plikWpisu(id), 'utf8')); } catch { throw new Error('Nie ma takiego wpisu.'); }
    }
    /** Zapisy po kolei (stado i Suweren mogą pisać do tego samego wpisu). */
    function zmien(id, f) {
        const krok = zapis.then(async () => {
            const w = await czytaj(id);
            await f(w);
            w.zmieniony = new Date().toISOString();
            await fs.writeFile(`${plikWpisu(id)}.tmp`, JSON.stringify(w, null, 2), 'utf8');
            await podmien(`${plikWpisu(id)}.tmp`, plikWpisu(id));
            return w;
        });
        zapis = krok.catch(() => {});
        return krok;
    }
    const dodatek = (w, rodzaj) => w.stado.find((s) => s.rodzaj === rodzaj);
    const nowyPrzeklad = () => ({ rodzaj: 'przeklad', kto: 'kronikarz', stan: 'czeka', jezyk: 'en', tekst: null, slowo: null, powod: null });

    async function lista() {
        let nazwy = [];
        try { nazwy = (await fs.readdir(katalog)).filter((n) => ID.test(n)); } catch { /* brak katalogu = pusta Księga */ }
        const wpisy = [];
        for (const n of nazwy) { try { wpisy.push(await czytaj(n)); } catch { /* uszkodzony wpis pomijamy */ } }
        return wpisy.sort((a, b) => String(b.kiedy).localeCompare(String(a.kiedy)));
    }

    async function dodaj({ tekst, publiczny = true } = {}) {
        const t = czystyWpis(tekst);
        if (!t) throw new Error('Zostaw choć parę słów z przepływu.');
        if (t.length > MAX_TEKSTU) throw new Error(`Iskra może mieć do ${MAX_TEKSTU} znaków.`);
        const id = `k-${dzisiaj()}-${crypto.randomBytes(3).toString('hex')}`;
        const w = {
            id, kiedy: new Date().toISOString(), tekst: t, publiczny: publiczny !== false,
            zdjecie: null, nagranie: null, rysunki: [],
            stado: [
                { rodzaj: 'slowo', kto: 'kronikarz', stan: 'czeka', tekst: null, powod: null },
                { rodzaj: 'ilustracja', kto: 'paleta', stan: 'czeka', plik: null, prompt: null, powod: null },
                nowyPrzeklad(),
            ],
        };
        await fs.mkdir(dir(id), { recursive: true });
        await fs.writeFile(plikWpisu(id), JSON.stringify(w, null, 2), 'utf8');
        await cfg.szyna?.nadaj?.({ agent: 'Kronikarz', rodzaj: 'ksiega', tresc: `📖 Nowa Iskra w Żywej Księdze: „${t.slice(0, 80)}”`, dane: { wpis: id } })?.catch?.(() => {});
        zlecStado(id);
        return w;
    }

    function zlecStado(id) { if (!kolejka.includes(id)) kolejka.push(id); void pracuj(); }

    async function pracuj() {
        if (pracuje) return;
        pracuje = true;
        try {
            while (kolejka.length) {
                const id = kolejka.shift();
                try { await stado(id); } catch (e) { console.warn('📖 Żywa Księga — stado:', e.message); }
            }
        } finally { pracuje = false; }
    }

    async function stado(id) {
        let w = await czytaj(id);
        // 1. Słowo Kronikarza + opis ilustracji (jedno zapytanie)
        if (['czeka', 'blad'].includes(dodatek(w, 'slowo')?.stan)) {
            await zmien(id, (x) => { Object.assign(dodatek(x, 'slowo'), { stan: 'robi', powod: null }); });
            try {
                if (!cfg.chat) throw new Error('most nie podał modelu stada');
                const model = await cfg.modelDla?.('kronikarz');
                let s = odczytajSlowo(tekstOdpowiedzi(await cfg.chat(model, SYSTEM, `SŁOWA SUWERENA:\n${w.tekst}`)));
                if (!s) s = odczytajSlowo(tekstOdpowiedzi(await cfg.chat(model, SYSTEM, `SŁOWA SUWERENA:\n${w.tekst}\n\nPoprzednio format był zły. Linie: „SŁOWO: …”, „OBRAZ: …”${style.length ? ' i „STYL: <id z listy>”' : ''}.`)));
                if (!s) throw new Error('Kronikarz nie oddał formatu SŁOWO/OBRAZ (dwie próby)');
                w = await zmien(id, (x) => {
                    Object.assign(dodatek(x, 'slowo'), { stan: 'gotowe', tekst: s.slowo, model: model ?? null });
                    if (s.obraz) dodatek(x, 'ilustracja').prompt = s.obraz;
                    // styl spoza listy (albo bez listy) = dawny styl; nazwę widać w Hubie, StoL-u i na otakos.wtf
                    const st = znajdzStyl(style, s.styl);
                    dodatek(x, 'ilustracja').styl = st ? { id: st.id, nazwa: st.nazwa } : null;
                    // 2026-11-10: ilustracja z kadru ZASTĘPCZEGO (Kronikarz wcześniej padł — karta zajęta) nie pasuje do wpisu;
                    // teraz jest prawdziwy opis, więc Paleta rysuje od nowa, a przekład dostaje też słowo Kronikarza
                    const il = dodatek(x, 'ilustracja');
                    if (il.stan === 'gotowe' && (il.zapasowa || !il.prompt)) Object.assign(il, { stan: 'czeka', powod: 'nowy opis Kronikarza — rysuję od nowa' });
                    const pr = dodatek(x, 'przeklad');
                    if (pr?.stan === 'gotowe' && !pr.slowo) Object.assign(pr, { stan: 'czeka', powod: null });
                });
            } catch (e) {
                w = await zmien(id, (x) => { Object.assign(dodatek(x, 'slowo'), { stan: 'blad', powod: String(e.message || e).slice(0, 300) }); });
            }
        }
        // 2. Ilustracja Palety (FLUX) — z opisu Kronikarza, a bez niego z samych słów
        const il = dodatek(w, 'ilustracja');
        if (['czeka', 'blad'].includes(il?.stan)) {
            await zmien(id, (x) => { Object.assign(dodatek(x, 'ilustracja'), { stan: 'robi', powod: null }); });
            try {
                if (!cfg.rysuj) throw new Error('most nie podał rysowania (FLUX)');
                // bez opisu Kronikarza NIE wklejamy słów Suwerena — FLUX pisał je na pergaminie jako krzaki (na żywo 2026-10-29)
                const st = il.styl ? style.find((x) => x.id === il.styl.id) : null;
                const prompt = `${il.prompt || zapasowyKadr(id)}${st ? sufiksStylu(st) : STYL_ILUSTRACJI}`;
                let zrodlo = null;
                for (let proba = 0; ; proba++) {
                    try { zrodlo = await cfg.rysuj({ prompt, prefiks: `katedra/zywa-ksiega/${id}` }); break; }
                    catch (e) {
                        if (!COMFY_WSTAJE.test(String(e.message)) || proba >= (cfg.probComfy ?? 6)) throw e;
                        await new Promise((r) => setTimeout(r, cfg.czekajComfyMs ?? 30_000));
                    }
                }
                if (!zrodlo || !fsSync.existsSync(zrodlo)) throw new Error('FLUX nie oddał pliku');
                await fs.copyFile(zrodlo, path.join(dir(id), 'ilustracja.png'));
                await zmien(id, (x) => { Object.assign(dodatek(x, 'ilustracja'), { stan: 'gotowe', plik: 'ilustracja.png', promptUzyty: prompt, zapasowa: !il.prompt }); });
            } catch (e) {
                await zmien(id, (x) => { Object.assign(dodatek(x, 'ilustracja'), { stan: 'blad', powod: String(e.message || e).slice(0, 300) }); });
            }
        }
        // 3. 🌍 Przekład na angielski (Kronikarz) — dla gości otakos.wtf w języku EN; oryginał zostaje nietknięty
        w = await czytaj(id);
        if (['czeka', 'blad'].includes(dodatek(w, 'przeklad')?.stan)) {
            await zmien(id, (x) => { Object.assign(dodatek(x, 'przeklad'), { stan: 'robi', powod: null }); });
            try {
                if (!cfg.chat) throw new Error('most nie podał modelu stada');
                const model = await cfg.modelDla?.('kronikarz');
                const slowo = dodatek(w, 'slowo');
                const wejscie = `SŁOWA SUWERENA:\n${w.tekst}\n\nODPOWIEDŹ KRONIKARZA:\n${slowo?.stan === 'gotowe' ? slowo.tekst : '(brak)'}`;
                const dobry = (x) => x && !wciazPoPolsku(x.tekst) && !(x.slowo && wciazPoPolsku(x.slowo));
                let p = odczytajPrzeklad(tekstOdpowiedzi(await cfg.chat(model, SYSTEM_PRZEKLADU, wejscie)));
                if (!dobry(p)) {
                    const uwaga = p ? 'Poprzednio część została PO POLSKU. Przełóż WSZYSTKO NA ANGIELSKI — także słowa Suwerena.' : 'Poprzednio format był zły. Zacznij od linii „=== TEKST ===”.';
                    p = odczytajPrzeklad(tekstOdpowiedzi(await cfg.chat(model, SYSTEM_PRZEKLADU, `${wejscie}\n\n${uwaga}`)));
                }
                if (!p) throw new Error('Kronikarz nie oddał przekładu w formacie (dwie próby)');
                if (!dobry(p)) throw new Error('Kronikarz oddał tekst nadal po polsku (dwie próby) — ↻ spróbuje jeszcze raz');
                await zmien(id, (x) => { Object.assign(dodatek(x, 'przeklad'), { stan: 'gotowe', jezyk: 'en', tekst: p.tekst, slowo: slowo?.stan === 'gotowe' ? p.slowo : null, model: model ?? null }); });
            } catch (e) {
                await zmien(id, (x) => { Object.assign(dodatek(x, 'przeklad'), { stan: 'blad', powod: String(e.message || e).slice(0, 300) }); });
            }
        }
    }

    /** Duchy po restarcie: „robi” bez pracy w pamięci = błąd z powodem. */
    async function sprzatnijDuchy() {
        for (const w of await lista()) {
            if (!w.stado.some((s) => s.stan === 'robi')) continue;
            await zmien(w.id, (x) => { for (const s of x.stado) if (s.stan === 'robi') Object.assign(s, { stan: 'blad', powod: 'przerwane restartem mostu — ↻ ponów' }); }).catch(() => {});
        }
    }

    async function ponowStado(id) {
        // wpisy sprzed przekładu dostają brakujący dodatek — ↻ dokłada go zamiast „stado skończyło”
        if (!dodatek(await czytaj(id), 'przeklad')) await zmien(id, (x) => { if (!dodatek(x, 'przeklad')) x.stado.push(nowyPrzeklad()); });
        const w = await czytaj(id);
        if (!w.stado.some((s) => s.stan === 'blad' || s.stan === 'czeka')) throw new Error('Stado skończyło już ten wpis.');
        zlecStado(id);
        return w;
    }

    async function nagranie(id, { bufor, typ }) {
        await czytaj(id);
        const cel = path.join(dir(id), 'nagranie.mp4');
        const tymczasowy = path.join(dir(id), 'nagranie-nowe.mp4');
        await nagranieDoMp4({ bufor, typ, praca: path.join(dir(id), 'praca'), cel: tymczasowy, ffmpeg: cfg.ffmpeg ?? 'ffmpeg' });
        await fs.rename(tymczasowy, cel);   // stare nagranie zostaje, dopóki nowe nie jest gotowe
        await fs.rm(path.join(dir(id), 'praca'), { recursive: true, force: true }).catch(() => {});
        const opis = await cfg.opisz?.(cel).catch(() => null);
        return zmien(id, (x) => { x.nagranie = { plik: 'nagranie.mp4', kiedy: new Date().toISOString(), sekundy: opis?.sekundy ?? null }; });
    }

    async function zdjecie(id, { bufor, typ }) {
        await czytaj(id);
        if (!Buffer.isBuffer(bufor) || !bufor.length) throw new Error('Nie dostałem zdjęcia.');
        if (bufor.length > MAX_ZDJECIA) throw new Error(`Zdjęcie może mieć do ${MAX_ZDJECIA / 1024 / 1024} MB.`);
        if (typ && !/^image\//.test(typ)) throw new Error('To nie jest obraz.');
        const praca = path.join(dir(id), 'praca'); await fs.mkdir(praca, { recursive: true });
        const we = path.join(praca, 'zdjecie-we'), tymczasowy = path.join(dir(id), 'zdjecie-nowe.jpg');
        await fs.writeFile(we, bufor);
        try {
            await new Promise((ok, zle) => execFile(cfg.ffmpeg ?? 'ffmpeg', argumentyZdjecia(we, tymczasowy), { windowsHide: true, timeout: 60_000 },
                (e, _o, err) => (e ? zle(new Error(`ffmpeg nie przeczytał zdjęcia: ${String(err || e.message).trim().split(/\r?\n/).pop()}`)) : ok())));
            await fs.rename(tymczasowy, path.join(dir(id), 'zdjecie.jpg'));   // stare zostaje, dopóki nowe nie jest gotowe
        } finally { await fs.rm(praca, { recursive: true, force: true }).catch(() => {}); await fs.rm(tymczasowy, { force: true }).catch(() => {}); }
        return zmien(id, (x) => { x.zdjecie = { plik: 'zdjecie.jpg', kiedy: new Date().toISOString() }; });
    }

    const usunZdjecie = (id) => zmien(id, async (x) => {
        x.zdjecie = null;
        await fs.rm(path.join(dir(id), 'zdjecie.jpg'), { force: true });
    });

    async function rysunek(id, { rysunek: r, tytul }) {
        const czysty = oczyscRysunek(r);
        if (JSON.stringify(czysty).length > MAX_RYSUNKU) throw new Error('Rysunek jest za duży — mniej kresek albo klatek.');
        return zmien(id, (x) => {
            if (x.rysunki.length >= MAX_RYSUNKOW) throw new Error(`Wpis ma już ${MAX_RYSUNKOW} rysunków.`);
            x.rysunki.push({ id: crypto.randomBytes(4).toString('hex'), kto: 'suweren', tytul: String(tytul ?? '').trim().slice(0, 80) || null, kiedy: new Date().toISOString(), ...czysty });
        });
    }

    /** Same podziały linii zostawiają przekład; inne słowa → Kronikarz przekłada od nowa (słowo i obraz stada zostają). */
    const bezBialych = (t) => String(t).replace(/\s/g, '');
    async function ustaw(id, { publiczny, tekst } = {}) {
        let inne = false;
        const w = await zmien(id, (x) => {
        if (typeof publiczny === 'boolean') x.publiczny = publiczny;
        if (typeof tekst === 'string') {
            const t = czystyWpis(tekst);
            if (!t || t.length > MAX_TEKSTU) throw new Error(`Iskra: 1–${MAX_TEKSTU} znaków.`);
            inne = bezBialych(czystyWpis(x.tekst)) !== bezBialych(t);
            x.tekst = t;
            const p = x.stado.find((s) => s.rodzaj === 'przeklad');
            if (inne && p) Object.assign(p, nowyPrzeklad());
        }
        });
        if (inne) zlecStado(id);
        return w;
    }

    async function usun(id) {
        await czytaj(id);
        await fs.mkdir(kosz, { recursive: true });
        await fs.rename(dir(id), path.join(kosz, `${id}-${Date.now()}`));
        return { id };
    }

    /** Ścieżka pliku wpisu — tylko pliki, które wpis wskazuje (nie wpis.json, nic spoza katalogu). */
    async function plik(id, nazwa) {
        const w = await czytaj(id);
        const dozwolone = [w.zdjecie?.plik, w.nagranie?.plik, ...(w.filmy ?? []).flatMap(plikiFilmu), ...w.stado.map((s) => s.plik)].filter(Boolean);
        if (!dozwolone.includes(nazwa)) throw new Error('Nie ma takiego pliku we wpisie.');
        return path.join(dir(id), nazwa);
    }

    /**
     * 📎 Mini-Opowieść przypięta do wpisu: KOPIA filmu w katalogu wpisu (ponowny montaż nie zmieni tego, co widzi świat, dopóki
     * Suweren nie przypnie go jeszcze raz). Wpis 🌍 pokazuje ją od razu gościom otakos.wtf i teo.center.
     * 🌍 Druga wersja językowa (`wersjaZ`) nie jest osobnym filmem: siedzi w `wersje[jezyk]` oryginału, a strona gra tę w języku gościa.
     */
    const plikiFilmu = (f) => [f, ...Object.values(f.wersje ?? {})].flatMap((x) => [x.plik, x.okladka]).filter(Boolean);
    async function przypnijFilm(id, { manuskrypt } = {}) {
        if (!/^mk-[0-9a-f]{8}$/.test(String(manuskrypt))) throw new Error('Nie wiem, który film przypiąć.');
        const w = await czytaj(id), f = await cfg.film?.(manuskrypt);
        if (!f?.sciezka) throw new Error('Ten film nie jest gotowy.');
        const doOryginalu = !!f.wersjaZ && (w.filmy ?? []).some((x) => x.id === f.wersjaZ);
        if (!doOryginalu && (w.filmy ?? []).filter((x) => x.id !== manuskrypt && x.wersjaZ !== manuskrypt).length >= MAX_FILMOW) throw new Error(`Wpis ma już ${MAX_FILMOW} filmów — odepnij któryś.`);
        const nazwa = `film-${manuskrypt.slice(3)}.mp4`;
        await fs.copyFile(f.sciezka, path.join(dir(id), `${nazwa}.tmp`));
        await podmien(path.join(dir(id), `${nazwa}.tmp`), path.join(dir(id), nazwa));
        // okładka z tytułem (film zaczyna się od czerni); nie wyszła = odtwarzacz bez okładki
        const okladka = await new Promise((ok) => execFile(cfg.ffmpeg ?? 'ffmpeg', ['-y', '-loglevel', 'error', '-ss', '1', '-i', path.join(dir(id), nazwa), '-frames:v', '1', '-q:v', '4', path.join(dir(id), `film-${manuskrypt.slice(3)}.jpg`)], { windowsHide: true, timeout: 60_000 }, (e) => ok(e ? null : `film-${manuskrypt.slice(3)}.jpg`)));
        return zmien(id, (x) => {
            const nowy = { id: manuskrypt, plik: nazwa, okladka, tytul: String(f.tytul ?? '').slice(0, 120), jezyk: f.jezyk === 'en' ? 'en' : 'pl', sekundy: f.sekundy ?? null, kiedy: new Date().toISOString(), ...(f.wersjaZ ? { wersjaZ: f.wersjaZ } : {}) }, l = x.filmy ?? [], i = l.findIndex((y) => y.id === manuskrypt);
            const oryginal = f.wersjaZ ? l.find((y) => y.id === f.wersjaZ) : null;
            if (oryginal) { oryginal.wersje = { ...oryginal.wersje, [nowy.jezyk]: nowy }; x.filmy = l.filter((y) => y.id !== manuskrypt); return; }
            // oryginał przypięty po swojej wersji zabiera ją do siebie
            const wersje = { ...(i < 0 ? null : l[i].wersje), ...Object.fromEntries(l.filter((y) => y.wersjaZ === manuskrypt).map((y) => [y.jezyk, y])) };
            if (Object.keys(wersje).length) nowy.wersje = wersje;
            x.filmy = (i < 0 ? [...l, nowy] : l.map((y, j) => (j === i ? nowy : y))).filter((y) => y.wersjaZ !== manuskrypt);
        });
    }
    /** Odpina film (razem z jego wersjami językowymi) albo samą wersję; oryginały w Montażowni zostają. */
    async function odepnijFilm(id, manuskrypt) {
        const l = (await czytaj(id)).filmy ?? [], f = l.find((x) => x.id === manuskrypt), w = f ? null : l.flatMap((x) => Object.values(x.wersje ?? {})).find((x) => x.id === manuskrypt);
        if (!f && !w) throw new Error('Tego filmu nie ma we wpisie.');
        const wpis = await zmien(id, (x) => {
            x.filmy = (x.filmy ?? []).filter((y) => y.id !== manuskrypt);
            for (const y of x.filmy) for (const [j, v] of Object.entries(y.wersje ?? {})) if (v.id === manuskrypt) delete y.wersje[j];
        });
        for (const p of plikiFilmu(f ?? w)) await fs.rm(path.join(dir(id), p), { force: true }).catch(() => {});
        return wpis;
    }

    const stan = () => ({ pracuje, kolejka: [...kolejka] });

    const filmPubliczny = (id, f) => ({ id: f.id, tytul: f.tytul, jezyk: f.jezyk, sekundy: f.sekundy, url: `/wizytowka/ksiega/${id}/${f.plik}?v=${encodeURIComponent(f.kiedy)}`, okladka: f.okladka ? `/wizytowka/ksiega/${id}/${f.okladka}?v=${encodeURIComponent(f.kiedy)}` : null });
    /** 🌍 Dla świata (wizytówka → otakos.wtf): TYLKO wpisy `publiczny`, tylko gotowe dodatki stada, bez ścieżek i modeli. */
    async function publiczne({ ile = 30 } = {}) {
        return (await lista()).filter((w) => w.publiczny).slice(0, ile).map((w) => {
            const slowo = w.stado.find((s) => s.rodzaj === 'slowo' && s.stan === 'gotowe');
            const il = w.stado.find((s) => s.rodzaj === 'ilustracja' && s.stan === 'gotowe' && s.plik);
            const v = encodeURIComponent(w.zmieniony ?? w.kiedy);
            return {
                id: w.id, kiedy: w.kiedy, tekst: czystyWpis(w.tekst),   // starsze wpisy mają znaczniki na dysku, plik zostaje
                slowo: slowo ? { kto: slowo.kto, tekst: slowo.tekst } : null,
                przeklad: (() => { const p = w.stado.find((s) => s.rodzaj === 'przeklad' && s.stan === 'gotowe' && s.tekst); return p ? { [p.jezyk || 'en']: { tekst: czystyWpis(p.tekst), slowo: p.slowo ?? null } } : null; })(),
                ilustracja: il ? { kto: il.kto, styl: il.styl?.nazwa ?? null, url: `/wizytowka/ksiega/${w.id}/${il.plik}?v=${v}` } : null,
                zdjecie: w.zdjecie ? { url: `/wizytowka/ksiega/${w.id}/${w.zdjecie.plik}?v=${encodeURIComponent(w.zdjecie.kiedy)}` } : null,
                nagranie: w.nagranie ? { url: `/wizytowka/ksiega/${w.id}/${w.nagranie.plik}?v=${v}`, sekundy: w.nagranie.sekundy } : null,
                filmy: (w.filmy ?? []).map((f) => ({ ...filmPubliczny(w.id, f), wersje: Object.fromEntries(Object.entries(f.wersje ?? {}).map(([j, v]) => [j, filmPubliczny(w.id, v)])) })),
                rysunki: w.rysunki.map((r) => ({ id: r.id, kto: r.kto, tytul: r.tytul, klatki: r.klatki })),
            };
        });
    }
    /** Plik dla świata — tylko z wpisu publicznego. */
    async function plikPubliczny(id, nazwa) {
        const w = await czytaj(id);
        if (!w.publiczny) throw new Error('Nie ma takiego pliku we wpisie.');
        return plik(id, nazwa);
    }

    return { przypnijFilm, odepnijFilm, lista, czytaj, dodaj, ponowStado, zdjecie, usunZdjecie, nagranie, rysunek, ustaw, usun, plik, stan, sprzatnijDuchy, publiczne, plikPubliczny, katalog };
}

/** Trasy (Straż: `/api/zywa-ksiega` tylko maszyna). `raw` = express.raw z mostu (nagranie). */
export function zamontujTrasyZywejKsiegi(app, K, { raw, dostep } = {}) {
    const blad = (res, e, kod = 400) => res.status(kod).json({ success: false, message: e.message });
    // 📱 StoL: `dostep(req, res)` (most: dostepStada) — maszyna bez tokenu, telefon tylko z tokenem parowania.
    // Przed parserem surowego ciała: niesparowany nie wyśle 300 MB, zanim usłyszy „nie”.
    app.use('/api/zywa-ksiega', async (req, res, next) => {
        try {
            if (dostep && !(await dostep(req, res))) return;   // dostep odpowiedział już 401
            if (req.method === 'DELETE' && /^\/k-[^/]+\/?$/.test(req.path) && req.lokalny === false) {
                return res.status(403).json({ success: false, message: 'Wpis usuwa się przy Katedrze — z telefonu możesz go ukryć (🔒).' });
            }
            next();
        } catch (e) { blad(res, e, 500); }
    });
    app.get('/api/zywa-ksiega', async (_req, res) => { try { res.json({ success: true, wpisy: await K.lista(), stado: K.stan() }); } catch (e) { blad(res, e, 500); } });
    app.post('/api/zywa-ksiega', async (req, res) => { try { res.json({ success: true, wpis: await K.dodaj(req.body ?? {}) }); } catch (e) { blad(res, e); } });
    app.get('/api/zywa-ksiega/:id', async (req, res) => { try { res.json({ success: true, wpis: await K.czytaj(req.params.id) }); } catch (e) { blad(res, e, 404); } });
    app.post('/api/zywa-ksiega/:id/film', async (req, res) => { try { res.json({ success: true, wpis: await K.przypnijFilm(req.params.id, req.body ?? {}) }); } catch (e) { blad(res, e); } });
    app.delete('/api/zywa-ksiega/:id/film/:mk', async (req, res) => { try { res.json({ success: true, wpis: await K.odepnijFilm(req.params.id, req.params.mk) }); } catch (e) { blad(res, e); } });
    app.put('/api/zywa-ksiega/:id', async (req, res) => { try { res.json({ success: true, wpis: await K.ustaw(req.params.id, req.body ?? {}) }); } catch (e) { blad(res, e); } });
    app.delete('/api/zywa-ksiega/:id', async (req, res) => { try { res.json({ success: true, ...(await K.usun(req.params.id)) }); } catch (e) { blad(res, e); } });
    app.post('/api/zywa-ksiega/:id/stado', async (req, res) => { try { res.json({ success: true, wpis: await K.ponowStado(req.params.id) }); } catch (e) { blad(res, e); } });
    app.post('/api/zywa-ksiega/:id/rysunek', async (req, res) => { try { res.json({ success: true, wpis: await K.rysunek(req.params.id, req.body ?? {}) }); } catch (e) { blad(res, e); } });
    const surowe = raw ? raw({ type: () => true, limit: '300mb' }) : (_q, _r, n) => n();
    app.post('/api/zywa-ksiega/:id/nagranie', surowe, async (req, res) => {
        try { res.json({ success: true, wpis: await K.nagranie(req.params.id, { bufor: req.body, typ: String(req.headers['content-type'] || '').split(';')[0] }) }); } catch (e) { blad(res, e); }
    });
    const obraz = raw ? raw({ type: () => true, limit: '26mb' }) : (_q, _r, n) => n();
    app.post('/api/zywa-ksiega/:id/zdjecie', obraz, async (req, res) => {
        try { res.json({ success: true, wpis: await K.zdjecie(req.params.id, { bufor: req.body, typ: String(req.headers['content-type'] || '').split(';')[0] }) }); } catch (e) { blad(res, e); }
    });
    app.delete('/api/zywa-ksiega/:id/zdjecie', async (req, res) => { try { res.json({ success: true, wpis: await K.usunZdjecie(req.params.id) }); } catch (e) { blad(res, e); } });
    app.get('/api/zywa-ksiega/:id/plik/:plik', async (req, res) => {
        try { res.sendFile(await K.plik(req.params.id, req.params.plik)); } catch (e) { blad(res, e, 404); }
    });
    // 🌍 PUBLICZNIE (Straż: SCIEZKA_KSIEGI, tylko GET/HEAD): wpisy „dla świata” i ich pliki — strona otakos.wtf czyta z tunelu
    app.get('/wizytowka/ksiega', async (_req, res) => {
        try { res.set('Cache-Control', 'public, max-age=60').json({ success: true, wpisy: await K.publiczne() }); } catch (e) { blad(res, e, 500); }
    });
    app.get('/wizytowka/ksiega/:id/:plik', async (req, res) => {
        try { res.set('Cache-Control', 'public, max-age=3600').sendFile(await K.plikPubliczny(req.params.id, req.params.plik)); } catch (e) { blad(res, e, 404); }
    });
}

export default { utworzZywaKsiege, zamontujTrasyZywejKsiegi, odczytajSlowo, oczyscRysunek, SYSTEM_SLOWA, STYL_ILUSTRACJI };
