/**
 * 📚 Wypożyczalnia Żywych Ksiąg — teostory.studio (Suweren 2026-11-05: „Netflix dla interaktywnych książek… do wypożyczenia”).
 * Silnik czytnika (TeO Story Studio, moduł produkcyjny) PUBLIKUJE księgę do Katedry; portal teostory.studio czyta katalog
 * i wypożycza przez tunel Katedry — jak Sklep Mini (services/SklepMini.js), bez własnego serwera z danymi.
 *
 * Księga = JSON silnika (Storybook: title, subtitle, author, pages[{narrativeText, dialogueLines, imageUrl…}]) →
 * `_OtakOs_Wymiar/teostory/ksiegi/<id>.json` + wpis w `katalog.json`. Poziom (`tier`): `demo` = czytanie za darmo,
 * `rental_48h` = Stripe Checkout (cena liczona TU, nie w przeglądarce) → dostęp 48 h od pierwszego odbioru opłaconej sesji.
 * Dostęp = identyfikator opłaconej sesji Stripe (sprawdzany u Stripe, schowek w services/Stripe.js) + `wypozyczenia.json`.
 * NIE ma tu portfela mGRV dla gości — goście strony nie są węzłami księgi GRV (przelew GRV między Katedrami = 🏝️ Gry).
 */
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const TIERY = ['demo', 'rental_48h'];
export const GODZIN_WYPOZYCZENIA = 48;
export const DOMYSLNA_CENA_EUR = 1.99;
export const MAX_BAJTOW_KSIEGI = 40 * 1024 * 1024;
export const MAX_STRON = 300;
const ID = /^[a-z0-9][a-z0-9-]{2,63}$/;
/** 🌍 Języki dzieł teostory.studio (Suweren 2026-11-09: „nasze dzieła z automatycznym tłumaczem… PL/EN/DE”). */
export const JEZYKI_KSIAG = { pl: 'Polish', en: 'English', de: 'German' };
/** Krótsza księga = „Darmowy Prolog / Hörprobe” w portalu (Suweren: za 2,99 € czytelnik dostaje pełną opowieść). */
export const MIN_KWESTII_PELNEJ = 20;
/** 🔁 „Ponowne otwarcie wrót / Wiederkehr”: kto miał opłacone wypożyczenie tej księgi i 48 h minęło, wraca za połowę (2,99 → 1,49 €). */
export const cenaPowrotu = (cena) => Math.max(0.5, Math.floor(Number(cena) * 50) / 100);
/** Styl Palety dla ilustracji ksiąg: malowany storybook, świecki (bez aureoli, krzyży, ołtarzy). */
export const STYL_ILUSTRACJI_KSIEGI = 'painterly storybook illustration, rich gouache and oil textures, cinematic soft light, warm and deep colours, wide establishing shot, magical but secular, no text, no letters, no captions, no halos, no crosses, no religious symbols, no altars';
const ORIGINY = (process.env.OTAKOS_TEOSTORY_ORIGINY || 'https://teostory.studio,https://www.teostory.studio').split(',').map((x) => x.trim()).filter(Boolean);

const tekst = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export function idKsiegi(wej) {
    const z = String(wej ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 56);
    return ID.test(z) ? z : `ks-${crypto.randomBytes(4).toString('hex')}`;
}
/** Adres powrotu po płatności — tylko portal teostory.studio (albo `OTAKOS_TEOSTORY_ORIGINY`), inaczej strona odbioru mostu. */
export function dozwolonyPowrot(u, originy = ORIGINY) {
    try { const x = new URL(String(u)); return x.protocol === 'https:' && originy.includes(x.origin) ? x.origin + x.pathname : null; } catch { return null; }
}

/** 🎭 Pliki Opodysku dołączone do księgi (utwór, Canvas, pergamin, manuskrypt, teledysk) — te same nazwy co w trasie `/media/:plik`. */
// `film.mp4` to PEŁNOMETRAŻOWY spektakl z Tablicy Reżysera (odcinki + muzyka), osobny od `teledysk.mp4`
// — teledysk jest do utworu, film jest do opowieści. Jedno nie zastępuje drugiego.
export const MEDIA_KSIEGI = ['piesn.mp3', 'tlo.mp3', 'canvas-fuzja.mp4', 'pergamin.pdf', 'manuskrypt.pdf', 'teledysk.mp4', 'film.mp4', 'zwiastun.mp4'];
/** 🎬 Media BEZ bramki wypożyczenia (Krok 2, K2c): zwiastun = Short eskapady, za darmo dla każdego — tylko z wystawionej księgi. */
export const MEDIA_WOLNE = ['zwiastun.mp4'];

/** 🟢 Adres open.spotify.com (utwór, album, playlista) → {url, embed} do odznaki „LIVE ON SPOTIFY” i ramki odtwarzacza; inny adres = null. */
export function spotifyZAdresu(adres) {
    const a = typeof adres === 'string' ? adres : adres?.url;
    const m = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z]{2,5}\/)?(track|album|playlist)\/([A-Za-z0-9]{10,40})(?:[/?#][^\s]*)?$/.exec(String(a ?? '').trim());
    return m ? { url: `https://open.spotify.com/${m[1]}/${m[2]}`, embed: `https://open.spotify.com/embed/${m[1]}/${m[2]}` } : null;
}

/** Sprawdza księgę silnika i robi wpis katalogu. Rzuca z powodem. */
/**
 * 🌌 Universa sklepu teostory.studio (Suweren 2026-12-07): „0.00G, Teterhia, Klasyka".
 * Hierarchia półek: Universum → Album → Stacja. Album bierzemy z `book.opodysk.album`
 * (już tam był), Universum z tabel poniżej albo z `book.universum`, gdy księga je nosi.
 *
 * ⚠️ Czego nie ma w żadnej tabeli, zostaje BEZ Universum — pozycja NIE znika z katalogu,
 * po prostu nie trafia na półkę świata. Tak jest celowo: wymyślone Universum byłoby
 * gorsze niż jego brak, bo nikt by nie wiedział, skąd się wzięło.
 */
export const UNIWERSA = ['0.00G', 'Teterhia', 'Klasyka'];
export const UNIWERSUM_ALBUMU = {
    '0.00G Christmas': '0.00G',
    'Zero Gravity Heart (0.00G Sessions)': '0.00G',
    'Solar Pulse': '0.00G',                       // Suweren 2026-12-07: „tak do 000g"
};
export const UNIWERSUM_KSIEGI = {
    'alchemia-w-kuchni-0-00g': '0.00G',
    'die-legende-von-0-00g': '0.00G',
    'teterhia-das-tor-der-sieben-noten': 'Teterhia',
};
/** Universum księgi: jawne pole księgi → tabela albumu → tabela księgi → null. */
export function uniwersumKsiegi(book, { album = null, id = null } = {}) {
    const jawne = typeof book?.universum === 'string' ? book.universum.trim() : '';
    if (UNIWERSA.includes(jawne)) return jawne;
    if (album && UNIWERSUM_ALBUMU[album]) return UNIWERSUM_ALBUMU[album];
    const i = id ?? idKsiegi(book?.id || book?.title);
    return UNIWERSUM_KSIEGI[i] ?? null;
}

export function sprawdzKsiege(book, { tier = 'rental_48h', cenaEur = DOMYSLNA_CENA_EUR } = {}) {
    if (!book || typeof book !== 'object') throw new Error('Brak księgi (pole „book”).');
    const tytul = tekst(book.title, 200);
    if (!tytul) throw new Error('Księga nie ma tytułu.');
    const strony = Array.isArray(book.pages) ? book.pages : [];
    if (!strony.length) throw new Error('Księga nie ma stron.');
    if (strony.length > MAX_STRON) throw new Error(`Za dużo stron (${strony.length} > ${MAX_STRON}).`);
    if (!strony.some((s) => tekst(s?.narrativeText, 10))) throw new Error('Żadna strona nie ma tekstu narracji.');
    if (!TIERY.includes(tier)) throw new Error(`Poziom: ${TIERY.join(', ')} (vip_full jeszcze nie ma).`);
    const cena = Math.round(Number(cenaEur) * 100) / 100;
    if (tier === 'rental_48h' && !(cena >= 0.5 && cena <= 100)) throw new Error('Cena wypożyczenia: 0,50–100 €.');
    const bajtow = Buffer.byteLength(JSON.stringify(book));
    if (bajtow > MAX_BAJTOW_KSIEGI) throw new Error(`Księga za duża (${Math.round(bajtow / 1e6)} MB > ${MAX_BAJTOW_KSIEGI / 1e6} MB) — obrazy jako adresy, nie dataURL.`);
    const jezyk = JEZYKI_KSIAG[String(book.language ?? '').slice(0, 2)] ? String(book.language).slice(0, 2) : null;
    const przeklady = przekladyKsiegi(book);
    const spotify = spotifyZAdresu(book.spotify);
    const media = (Array.isArray(book.opodysk?.media) ? book.opodysk.media : []).map((m) => (typeof m === 'string' ? m : m?.nazwa)).filter((n) => MEDIA_KSIEGI.includes(n));
    // 🌌 Universum i Album: półki portalu grupują po nich (Universum → Album → Stacja).
    // Wyprowadzamy je przy KAŻDYM złożeniu, bo `publikuj` przebudowuje wpis katalogu od zera —
    // wartość dopisana do katalogu z ręki zniknęłaby przy następnej publikacji stacji.
    const album = tekst(book.opodysk?.album, 120) || null;
    const universum = uniwersumKsiegi(book, { album });
    return {
        ...(spotify ? { spotify } : {}),
        ...(media.length ? { opodysk: { media } } : {}),
        // 🎬 Eskapada AI (Studio Eskapad, K2c): pełny bieg w Sali Kinowej za wypożyczeniem, Short jako darmowy zwiastun
        ...(book.sourceType === 'eskapada' ? { rodzaj: 'eskapada' } : {}),
        ...(media.includes('zwiastun.mp4') ? { zwiastun: true } : {}),
        ...(universum ? { universum } : {}),
        ...(album ? { album } : {}),
        tytul, podtytul: tekst(book.subtitle, 200), autor: tekst(book.author, 120), stron: strony.length, tier,
        cenaEur: tier === 'demo' ? 0 : cena, bajtow,
        opis: tekst(book.description, 280) || tekst(strony.find((s) => s?.narrativeText)?.narrativeText, 280),
        narrator: tekst(book.narrator ?? book.modelsUsed?.narrator, 80) || null,
        kwestii: liczKwestie(book), jezyk,
        // 🎭 Opodysk (spektakl muzyczny Jasona): portal pokazuje go jako spektakl, nie „prolog”, i nie dogrywa własnego podkładu
        ...(book.sourceType === 'opodysk' ? { rodzaj: 'opodysk' } : {}),
        // 🎭 Księga CAŁEGO albumu (`JasonOrchestrator.wydajAlbum`) niesie liczbę stacji; pojedyncza stacja nie.
        // Portal po tym poznaje kartę albumu — inaczej spektakl albumu stanąłby na półce jako jeszcze jedna
        // „stacja" obok swoich własnych stacji. Rozpoznawanie po przedrostku id byłoby zgadywaniem.
        ...(Number(book.opodysk?.stacji) > 0 ? { stacjiWAlbumie: Number(book.opodysk.stacji) } : {}),
        jezyki: [...new Set([jezyk, ...Object.keys(przeklady)].filter(Boolean))],
        // tytuł, podtytuł i opis w każdym języku przekładu — karta w portalu mówi językiem strony
        przeklady: Object.fromEntries(Object.entries(przeklady).map(([j, p]) => [j, { tytul: tekst(p.title, 200) || tytul, podtytul: tekst(p.subtitle, 200), opis: tekst(p.description, 280) || tekst(p.pages?.find((s) => s?.narrativeText)?.narrativeText, 280) }])),
        muzyka: typeof book.musicUrl === 'string' && !!book.musicUrl ? { tytul: tekst(book.music?.title, 120) || null, autor: tekst(book.music?.author, 120) || null } : null,
    };
}

/** Kwestie Teatru = narracja strony + każda linia dialogu (tak liczy portal). */
export function liczKwestie(book) {
    return (book?.pages ?? []).reduce((n, s) => n + (tekst(s?.narrativeText, 10) ? 1 : 0) + (s?.dialogueLines ?? []).filter((l) => tekst(l?.text, 2)).length, 0);
}
/** Przekłady zapisane w księdze: tylko języki z listy i z tyloma stronami, co oryginał. */
export function przekladyKsiegi(book) {
    const t = book?.translations && typeof book.translations === 'object' ? book.translations : {};
    return Object.fromEntries(Object.entries(t).filter(([j, p]) => JEZYKI_KSIAG[j] && Array.isArray(p?.pages) && p.pages.length === (book.pages ?? []).length));
}

/** Skrót treści do przekładu (strony bez obrazów/nagrań): przekład „stary” po zmianie tekstu źródła nie jedzie dalej. */
export const skrotZrodla = (book) => crypto.createHash('sha1').update(JSON.stringify((book?.pages ?? []).map((s) => ({ c: s?.chapterTitle ?? '', i: s?.imageCaption ?? '', n: s?.narrativeText ?? '', l: (s?.dialogueLines ?? []).map((l) => String(l?.text ?? '')) })))).digest('hex').slice(0, 16);

/** Strona → kawałek do przekładu (bez obrazów i nagrań). */
export const stronaDoPrzekladu = (s) => ({ chapterTitle: s?.chapterTitle ?? '', imageCaption: s?.imageCaption ?? '', narrativeText: s?.narrativeText ?? '', lines: (s?.dialogueLines ?? []).map((l) => String(l?.text ?? '')) });
/** Sprawdza przekład strony od modelu: te same pola, tyle samo kwestii, długość w granicach rozsądku. Rzuca z powodem. */
export function sprawdzPrzekladStrony(zrodlo, odp) {
    let d = odp;
    if (typeof d === 'string') { const m = /\{[\s\S]*\}/.exec(d.replace(/<think>[\s\S]*?<\/think>/g, '')); if (!m) throw new Error('brak JSON-a'); d = JSON.parse(m[0]); }
    if (!d || typeof d !== 'object') throw new Error('brak obiektu');
    // strona bez kwestii: model czasem dorzuca „kwestie” (zdania narracji) — ignorujemy je zamiast odrzucać cały przekład
    const lines = zrodlo.lines.length === 0 ? [] : Array.isArray(d.lines) ? d.lines.map((x) => String(x ?? '').trim()) : [];
    if (lines.length !== zrodlo.lines.length) throw new Error(`kwestii ${lines.length} zamiast ${zrodlo.lines.length}`);
    // etykiety (np. „Akt 6 · Verse 2”) bez odpowiedzi modelu zostają jak w źródle; narracja musi być przetłumaczona
    const pole = (k) => { const v = String(d[k] ?? '').trim(); return !v && (k === 'chapterTitle' || k === 'imageCaption') ? String(zrodlo[k] ?? '').trim() : v; };
    for (const k of ['chapterTitle', 'imageCaption', 'narrativeText']) if (zrodlo[k].trim() && !pole(k)) throw new Error(`puste pole ${k}`);
    const dl = (a, b) => !a.trim() || (b.length >= a.length * 0.35 && b.length <= a.length * 2.8 + 20);
    if (!dl(zrodlo.narrativeText, pole('narrativeText'))) throw new Error('narracja o podejrzanej długości');
    zrodlo.lines.forEach((l, i) => { if (!dl(l, lines[i])) throw new Error(`kwestia ${i + 1} o podejrzanej długości`); });
    return { chapterTitle: pole('chapterTitle'), imageCaption: pole('imageCaption'), narrativeText: pole('narrativeText'), lines };
}

/**
 * @param {{ katalog: string, stripe?: object|null, adres?: () => Promise<string|null>, teraz?: () => number }} o
 */
export function utworzWypozyczalnie({ katalog, stripe = null, adres = async () => null, obrazLokalny = () => null, teraz = () => Date.now(), pisz = null, rysuj = null, muzykaLokalna = () => null, naStale = async () => false }) {
    const KAT = path.join(katalog, 'katalog.json'), KS = path.join(katalog, 'ksiegi'), WYP = path.join(katalog, 'wypozyczenia.json');
    let kolejka = Promise.resolve();
    const poKolei = (fn) => { const p = kolejka.then(fn); kolejka = p.catch(() => {}); return p; };
    async function czytaj(p, zap) { try { return JSON.parse(await fs.readFile(p, 'utf8')); } catch { return zap; } }
    async function zapisz(p, o) { await fs.mkdir(path.dirname(p), { recursive: true }); const t = `${p}.${process.pid}.tmp`; await fs.writeFile(t, JSON.stringify(o, null, 2)); await fs.rename(t, p); }
    // 👑 Klucz Suwerena Katedry: sekret w `teostory/klucz-suwerena.json` (tworzony przy pierwszym użyciu). Kto go zna, czyta wszystkie księgi bez płatności —
    // czytelnik z zewnątrz klucza nie ma, więc bramka Stripe zostaje. Klucz NIE jest wartością zgadywalną („1”): 24 losowe bajty.
    const PLIK_KLUCZA = path.join(katalog, 'klucz-suwerena.json');
    async function kluczSuwerena() {
        const d = await czytaj(PLIK_KLUCZA, null);
        if (typeof d?.klucz === 'string' && /^[0-9a-f]{48}$/.test(d.klucz)) return d.klucz;
        const klucz = crypto.randomBytes(24).toString('hex');
        await fs.mkdir(katalog, { recursive: true }); await zapisz(PLIK_KLUCZA, { klucz, utworzono: new Date(teraz()).toISOString() });
        return klucz;
    }
    async function czySuweren(podany) {
        const p = typeof podany === 'string' ? podany : '';
        if (!/^[0-9a-f]{48}$/.test(p)) return false;
        const k = await kluczSuwerena();
        return crypto.timingSafeEqual(Buffer.from(p), Buffer.from(k));
    }
    const plikKsiegi = (id) => (ID.test(String(id)) ? path.join(KS, `${id}.json`) : null);

    /** Okładka: pierwszy obraz strony z adresem http(s) — dataURL zapisujemy jako plik obok księgi. */
    async function okladka(id, book) {
        const url = (book.pages ?? []).map((s) => s?.imageUrl ?? s?.plates?.[0]?.imageUrl).find((u) => typeof u === 'string' && u);
        if (!url) return null;
        const m = /^data:image\/(png|jpe?g|webp);base64,(.+)$/.exec(url);
        if (m) { const roz = m[1].replace('jpeg', 'jpg'); await fs.writeFile(path.join(KS, `${id}-okladka.${roz}`), Buffer.from(m[2], 'base64')); return `plik:${roz}`; }
        if (url.startsWith(`/wizytowka/teostory/${id}/obraz/`)) return url;
        return /^https:\/\//.test(url) ? url.slice(0, 1000) : null;
    }

    /** Obrazy księgi (Silnik Ksiąg Katedry albo dataURL) → pliki Wypożyczalni + adres publiczny; obce https zostaje, reszta znika. */
    async function przeniesObrazy(id, book) {
        const kat = path.join(KS, id);
        await fs.mkdir(kat, { recursive: true });
        /**
         * 🧾 Co już tu leży i skąd przyszło — żeby KAŻDE złożenie księgi nie kopiowało tych samych plików od nowa.
         *
         * Zmierzone (2026-11-20): po trzech złożeniach Solar Puso katalog miał 46 obrazów na 14 stron.
         * Klucz = ścieżka źródła + rozmiar + czas zapisu, więc podmieniony plik dostaje nową nazwę,
         * a nietknięty wraca pod starą. Mapa jest podręczna: gdy jej nie ma albo plik zniknął, kopiujemy jak dawniej.
         */
        const plikMapy = path.join(kat, 'zrodla.json');
        const mapa = await fs.readFile(plikMapy, 'utf8').then((t) => JSON.parse(t), () => ({}));
        const przedMapa = JSON.stringify(mapa);
        const kluczZrodla = async (lok) => { const st = await fs.stat(lok).catch(() => null); return st ? `${lok}|${st.size}|${Math.round(st.mtimeMs)}` : null; };
        // Okładka bywa podana jako dataURL (nie ma pliku na dysku) — wtedy kluczem jest jej treść,
        // inaczej KAŻDE wydanie dokładałoby ten sam obrazek pod nową nazwą.
        const kluczData = (b64) => `data|${crypto.createHash('sha1').update(String(b64)).digest('hex')}`;
        const zMapy = async (klucz) => { const n = klucz ? mapa[klucz] : null; return n && await fs.access(path.join(kat, n)).then(() => true, () => false) ? n : null; };
        let n = 0;
        const swoje = (url) => typeof url === 'string' && url.startsWith(`/wizytowka/teostory/${id}/`);
        for (const f of await fs.readdir(kat).catch(() => [])) { const m = /^obraz-(\d+)\./.exec(f); if (m) n = Math.max(n, Number(m[1])); }
        const juz = new Map();   // ten sam adres (np. okładka stacji w wielu aktach) = jeden plik
        const przenies = async (url) => {
            if (swoje(url)) return url;
            if (typeof url !== 'string' || !url) return url;
            if (juz.has(url)) return juz.get(url);
            const lok = obrazLokalny(url);
            const m = /^data:image\/(png|jpe?g|webp);base64,(.+)$/.exec(url);
            if (!lok && !m) return /^https:\/\//.test(url) ? url : undefined;
            const klucz = lok ? await kluczZrodla(lok) : kluczData(m[2]), stara = await zMapy(klucz);
            if (stara) { const a = `/wizytowka/teostory/${id}/obraz/${stara}`; juz.set(url, a); return a; }
            const nazwa = `obraz-${++n}.${lok ? path.extname(lok).slice(1) || 'png' : m[1].replace('jpeg', 'jpg')}`;
            if (lok) await fs.copyFile(lok, path.join(kat, nazwa)); else await fs.writeFile(path.join(kat, nazwa), Buffer.from(m[2], 'base64'));
            if (klucz) mapa[klucz] = nazwa;
            const adres = `/wizytowka/teostory/${id}/obraz/${nazwa}`;
            juz.set(url, adres);
            return adres;
        };
        // 🎙️ dźwięk strony (Własny Manuskrypt: lektor Głosek) → audio-N.mp3; obcy adres https zostaje, reszta znika
        let a = 0;
        for (const f of await fs.readdir(kat).catch(() => [])) { const m = /^audio-(\d+)\.mp3$/.exec(f); if (m) a = Math.max(a, Number(m[1])); }
        const przeniesDzwiek = async (url) => {
            if (swoje(url)) return url;
            if (typeof url !== 'string' || !url) return undefined;
            const lok = obrazLokalny(url);
            if (!lok || !/\.mp3$/i.test(lok)) return /^https:\/\//.test(url) ? url : undefined;
            const klucz = await kluczZrodla(lok), stara = await zMapy(klucz);
            if (stara) return `/wizytowka/teostory/${id}/audio/${stara}`;
            const nazwa = `audio-${++a}.mp3`;
            await fs.copyFile(lok, path.join(kat, nazwa));
            if (klucz) mapa[klucz] = nazwa;
            return `/wizytowka/teostory/${id}/audio/${nazwa}`;
        };
        const pages = [];
        for (const s of book.pages ?? []) pages.push({ ...s, imageUrl: await przenies(s?.imageUrl), audioUrl: await przeniesDzwiek(s?.audioUrl), plates: undefined,
            dialogueLines: Array.isArray(s?.dialogueLines) ? await Promise.all(s.dialogueLines.map(async (l) => (l?.audioUrl ? { ...l, audioUrl: await przeniesDzwiek(l.audioUrl) } : l))) : s?.dialogueLines });
        // 🎵 podkład księgi (np. utwór Joanny z _OtakOs_Muzyka) → muzyka.mp3 obok nagrań, ten sam dostęp co audiobook
        let musicUrl = book.musicUrl;
        if (typeof musicUrl === 'string' && musicUrl && !swoje(musicUrl)) {
            const lok = muzykaLokalna(musicUrl);
            if (lok && /\.mp3$/i.test(lok)) { await fs.copyFile(lok, path.join(kat, 'muzyka.mp3')); musicUrl = `/wizytowka/teostory/${id}/audio/muzyka.mp3`; }
            else musicUrl = /^https:\/\//.test(musicUrl) ? musicUrl : undefined;
        }
        const characters = [];
        for (const c of book.characters ?? []) characters.push({ ...c, avatarCutoutUrl: await przenies(c?.avatarCutoutUrl) });
        if (JSON.stringify(mapa) !== przedMapa) await fs.writeFile(plikMapy, JSON.stringify(mapa, null, 1)).catch(() => {});
        // 🎭 Opodysk: kadry aktów i okładka też jadą do Wypożyczalni (portal rysuje z nich Fuzję i skaner TeOfonu)
        const opodysk = book.opodysk && typeof book.opodysk === 'object' ? { ...book.opodysk, okladka: await przenies(book.opodysk.okladka) ?? null, akty: await Promise.all((Array.isArray(book.opodysk.akty) ? book.opodysk.akty : []).map(async (a) => ({ ...a, obraz: (await przenies(a?.obraz)) ?? null }))) } : undefined;
        return { ...book, id, pages, characters, musicUrl, ...(opodysk ? { opodysk } : {}) };
    }
    function plikDzwieku(id, nazwa) {
        if (!ID.test(String(id)) || !/^(audio-\d{1,4}|muzyka)\.mp3$/.test(String(nazwa))) return null;
        const p = path.join(KS, id, nazwa);
        return fsSync.existsSync(p) ? p : null;
    }
    function plikObrazu(id, nazwa) {
        if (!ID.test(String(id)) || !/^obraz-\d{1,3}\.(png|jpg|webp)$/.test(String(nazwa))) return null;
        const p = path.join(KS, id, nazwa);
        return fsSync.existsSync(p) ? p : null;
    }

    /** Pliki Opodysku → `ksiegi/<id>/media/<nazwa>`; plik o tym samym rozmiarze zostaje (teledysk ma ~100 MB). Zwraca listę {nazwa, bajtow}. */
    async function wstawMedia(id, media) {
        const kat = path.join(KS, id, 'media'), lista = [];
        await fs.mkdir(kat, { recursive: true });
        for (const [nazwa, zrodlo] of Object.entries(media ?? {})) {
            if (!MEDIA_KSIEGI.includes(nazwa) || !zrodlo) continue;
            const st = await fs.stat(zrodlo).catch(() => null);
            if (!st?.isFile()) continue;
            const cel = path.join(kat, nazwa), jest = await fs.stat(cel).catch(() => null);
            if (!jest || jest.size !== st.size) await fs.copyFile(zrodlo, cel);
            lista.push({ nazwa, bajtow: st.size });
        }
        return lista;
    }
    function plikMedia(id, nazwa) {
        if (!ID.test(String(id)) || !MEDIA_KSIEGI.includes(String(nazwa))) return null;
        const p = path.join(KS, id, 'media', nazwa);
        return fsSync.existsSync(p) ? p : null;
    }
    /**
     * `autorKonto` (Stripe Connect `acct_…`) = księga NIE jest Suwerena: wypożyczenie płaci prosto autorowi,
     * Katedrze zostaje prowizja. Pieniądze nie przechodzą przez Katedrę, więc nie ma nikomu nic do wypłacenia.
     */
    function publikuj({ book, rentalTier = 'rental_48h', cenaEur = DOMYSLNA_CENA_EUR, pieczec = null, wystaw = true, media = null, autorKonto = null, prowizjaProc = 0 } = {}) {
        return poKolei(async () => {
            const idPre = idKsiegi(book.id || book.title);
            if (media && book.opodysk) { await fs.mkdir(KS, { recursive: true }); book = { ...book, opodysk: { ...book.opodysk, media: await wstawMedia(idPre, media) } }; }
            const wpis = sprawdzKsiege(book, { tier: rentalTier, cenaEur });
            const id = idKsiegi(book.id || book.title);
            await fs.mkdir(KS, { recursive: true });
            book = await przeniesObrazy(id, book);
            // 🌍 przekłady (i ich nagrania) przeżywają ponowne złożenie księgi, o ile tekst źródła się nie zmienił
            const stara = await czytaj(path.join(KS, `${id}.json`), null);
            if (stara?.translations && typeof stara.translations === 'object') {
                const zachowane = Object.fromEntries(Object.entries(stara.translations).filter(([, p]) => p?.zrodloHash && p.zrodloHash === skrotZrodla(book) && Array.isArray(p.pages) && p.pages.length === (book.pages ?? []).length));
                if (Object.keys(zachowane).length) book = { ...book, translations: zachowane };
            }
            await zapisz(path.join(KS, `${id}.json`), book);
            const k = await czytaj(KAT, { ksiegi: [] });
            const stary = k.ksiegi.find((x) => x.id === id);
            const konto = /^acct_[A-Za-z0-9]{8,64}$/.test(String(autorKonto ?? '')) ? String(autorKonto) : (autorKonto === null ? stary?.autorKonto ?? null : null);
            // Universum/Album wyprowadza `sprawdzKsiege`; gdy księga ich nie zdradza, zostaje to,
            // co wpis miał wcześniej — ponowne złożenie stacji nie gubi jej miejsca na półce.
            const nowy = { id, ...wpis, ...(wpis.universum ? {} : stary?.universum ? { universum: stary.universum } : {}),
                ...(wpis.album ? {} : stary?.album ? { album: stary.album } : {}),
                okladka: await okladka(id, book), pieczec: pieczec ? tekst(pieczec, 120) : null,
                ...(konto ? { autorKonto: konto, prowizjaProc: Math.max(0, Math.min(Number(prowizjaProc) || Number(stary?.prowizjaProc) || 0, 90)) } : {}),
                wystawiona: stary?.wystawiona ?? wystaw !== false, opublikowano: stary?.opublikowano ?? new Date(teraz()).toISOString(), zmieniono: new Date(teraz()).toISOString() };
            k.ksiegi = [nowy, ...k.ksiegi.filter((x) => x.id !== id)].slice(0, 500);
            await zapisz(KAT, k);
            return nowy;
        });
    }
    const ustawWystawienie = (id, tak) => poKolei(async () => {
        const k = await czytaj(KAT, { ksiegi: [] });
        const x = k.ksiegi.find((q) => q.id === id);
        if (!x) throw Object.assign(new Error('Nie ma takiej księgi.'), { kod: 404 });
        x.wystawiona = !!tak; await zapisz(KAT, k); return x;
    });
    /** 🟢 Odznaka Spotify na istniejącym wpisie katalogu (Suweren wkleił adres albumu/utworu po publikacji księgi); null zdejmuje. */
    const ustawSpotify = (id, adres) => poKolei(async () => {
        const k = await czytaj(KAT, { ksiegi: [] });
        const x = k.ksiegi.find((q) => q.id === id);
        if (!x) return null;
        const sp = spotifyZAdresu(adres);
        if (sp) x.spotify = sp; else delete x.spotify;
        await zapisz(KAT, k);
        return x;
    });
    const katalogPelny = async () => (await czytaj(KAT, { ksiegi: [] })).ksiegi;
    /** Publiczny katalog: tylko wystawione, bez ścieżek z dysku. */
    async function katalogPubliczny() {
        return (await katalogPelny()).filter((k) => k.wystawiona).map(({ okladka: o, bajtow: _b, wystawiona: _w, ...k }) => ({
            ...k, okladka: o?.startsWith('plik:') ? `/wizytowka/teostory/${k.id}/okladka` : o ?? null, godzinWypozyczenia: k.tier === 'demo' ? null : GODZIN_WYPOZYCZENIA,
        }));
    }
    async function plikOkladki(id) {
        const k = (await katalogPelny()).find((x) => x.id === id && x.wystawiona);
        if (!k?.okladka?.startsWith('plik:')) return null;
        const p = path.join(KS, `${id}-okladka.${k.okladka.slice(5)}`);
        return fsSync.existsSync(p) ? p : null;
    }

    /**
     * Cena dla czytelnika: pełna, a z `poprzednia` (identyfikator opłaconej wcześniej sesji TEJ księgi, której 48 h już minęło)
     * — cena powrotu. Sesję sprawdza Stripe (opłacona, ta księga), wygaśnięcie liczymy z naszego zapisu wypożyczeń.
     * Zła / obca / jeszcze ważna sesja = pełna cena z powodem (nie błąd — czytelnik i tak może wypożyczyć).
     */
    async function cenaDla(k, poprzednia) {
        if (!poprzednia) return { cena: k.cenaEur, powrot: false };
        try {
            const o = await odbierz(String(poprzednia));
            if (o.ksiega !== k.id) return { cena: k.cenaEur, powrot: false, powod: 'to wypożyczenie dotyczy innej księgi' };
            if (Date.parse(o.do) > teraz()) return { cena: k.cenaEur, powrot: false, powod: 'poprzednie wypożyczenie jeszcze trwa' };
            return { cena: cenaPowrotu(k.cenaEur), powrot: true };
        } catch (e) { return { cena: k.cenaEur, powrot: false, powod: String(e.message || e).slice(0, 120) }; }
    }
    async function wypozycz(id, { powrot = null, poprzednia = null } = {}) {
        const k = (await katalogPelny()).find((x) => x.id === id && x.wystawiona);
        if (!k) throw Object.assign(new Error('Tej księgi nie ma w wypożyczalni.'), { kod: 404 });
        if (k.tier === 'demo') return { darmowa: true };
        if (!stripe) throw Object.assign(new Error('Katedra nie przyjmuje teraz płatności.'), { kod: 503 });
        const c = await cenaDla(k, poprzednia);
        const s = await stripe.sesjaZakupu({ pakiet: { id: k.id, nazwa: `📚 ${k.tytul} — ${c.powrot ? 'powrót do księgi' : 'wypożyczenie'} ${GODZIN_WYPOZYCZENIA} h`, opis: k.opis || k.podtytul || 'Żywa Księga teostory.studio' },
            kwotaCentow: Math.round(c.cena * 100), waluta: 'eur', powrot: await adres(), anuluj: dozwolonyPowrot(powrot),
            sukces: '/wizytowka/teostory/odbior', rodzaj: 'ksiega-48h', metadane: { powrot: dozwolonyPowrot(powrot) ?? '', ...(c.powrot ? { powrotZ: String(poprzednia).slice(0, 80) } : {}) },
            // 🤝 cudza księga: wpłata idzie na konto autora, Katedra bierze tylko umówioną prowizję
            ...(k.autorKonto ? { naKonto: k.autorKonto, prowizjaCentow: Math.round(c.cena * 100 * (Number(k.prowizjaProc) || 0) / 100) } : {}) });
        return { url: s.url, cenaEur: c.cena, powrotDoKsiegi: c.powrot, ...(k.autorKonto ? { autorowi: true } : {}), ...(c.powod ? { powod: c.powod } : {}) };
    }
    /** Podgląd ceny bez zakładania płatności (portal pokazuje „1,49 € — Wiederkehr” zanim czytelnik kliknie). */
    async function oferta(id, { poprzednia = null } = {}) {
        const k = (await katalogPelny()).find((x) => x.id === id && x.wystawiona);
        if (!k) throw Object.assign(new Error('Tej księgi nie ma w wypożyczalni.'), { kod: 404 });
        if (k.tier === 'demo') return { cenaEur: 0, powrotDoKsiegi: false };
        const c = await cenaDla(k, poprzednia);
        return { cenaEur: c.cena, pelnaEur: k.cenaEur, powrotDoKsiegi: c.powrot, ...(c.powod ? { powod: c.powod } : {}) };
    }

    /** Opłacona sesja → wypożyczenie (start przy pierwszym odbiorze) → {ksiega, do, powrot}. Rzuca z powodem. */
    async function odbierz(sesja) {
        if (!stripe) throw Object.assign(new Error('Katedra nie przyjmuje teraz płatności.'), { kod: 503 });
        const s = await stripe.sprawdzSesje(String(sesja ?? ''));
        if (!s.oplacona) throw Object.assign(new Error('Płatność jeszcze nie przeszła.'), { kod: 402 });
        if (s.rodzaj !== 'ksiega-48h' || !s.pakiet) throw Object.assign(new Error('To nie jest wypożyczenie księgi.'), { kod: 400 });
        const w = await poKolei(async () => {
            const d = await czytaj(WYP, { wypozyczenia: [] });
            let x = d.wypozyczenia.find((q) => q.sesja === s.id);
            if (!x) { x = { sesja: s.id, ksiega: s.pakiet, od: new Date(teraz()).toISOString(), kwota: s.kwota, waluta: s.waluta, tryb: s.tryb }; d.wypozyczenia = [x, ...d.wypozyczenia].slice(0, 5000); await zapisz(WYP, d); }
            return x;
        });
        return { ksiega: w.ksiega, do: new Date(Date.parse(w.od) + GODZIN_WYPOZYCZENIA * 3600e3).toISOString(), powrot: dozwolonyPowrot(s.powrot) };
    }

    /**
     * Pełna księga do czytania: demo bez niczego, wypożyczenie = opłacona sesja tej księgi w ciągu 48 h,
     * 🌟 NA STAŁE = trzy różne opłacone wypożyczenia tej księgi (`sesje`, sprawdza services/KsiegaWielowymiarowa.js u Stripe).
     */
    async function czytaj_(id, { sesja = null, sesje = [], suweren = null } = {}) {
        const k = (await katalogPelny()).find((x) => x.id === id && x.wystawiona);
        if (!k) throw Object.assign(new Error('Tej księgi nie ma w wypożyczalni.'), { kod: 404 });
        let doKiedy = null, staly = false;
        const wlasciciel = suweren ? await czySuweren(String(suweren)) : false;   // 👑 właściciel Katedry: pełny dostęp bez płatności
        if (k.tier !== 'demo' && !wlasciciel && Array.isArray(sesje) && sesje.length >= 3) staly = await Promise.resolve(naStale(id, sesje)).catch(() => false);
        if (k.tier !== 'demo' && !staly && !wlasciciel) {
            if (!sesja) throw Object.assign(new Error('Ta księga jest do wypożyczenia — najpierw płatność.'), { kod: 402 });
            const o = await odbierz(sesja);
            if (o.ksiega !== id) throw Object.assign(new Error('To wypożyczenie dotyczy innej księgi.'), { kod: 403 });
            if (Date.parse(o.do) < teraz()) throw Object.assign(new Error(`Wypożyczenie wygasło (${GODZIN_WYPOZYCZENIA} h minęło).`), { kod: 410 });
            doKiedy = o.do;
        }
        const p = plikKsiegi(id);
        const book = p ? await czytaj(p, null) : null;
        if (!book) throw Object.assign(new Error('Księgi nie ma na dysku Katedry.'), { kod: 404 });
        return { ksiega: book, dostepDo: doKiedy, naStale: staly };
    }

    /**
     * 📖 Pełna księga dla MASZYNY Suwerena (czytnik Żywych Ksiąg w TeO Story) — bez bramki wypożyczenia
     * i bez wymogu wystawienia: u siebie Suweren czyta też to, czego jeszcze nie wystawił.
     * Bramka Stripe żyje w `czytaj_` i dotyczy świata, nie gospodarza.
     */
    async function ksiegaPelna(id) {
        const wpis = (await katalogPelny()).find((x) => x.id === String(id));
        if (!wpis) throw Object.assign(new Error('Nie ma takiej księgi w Katedrze.'), { kod: 404 });
        const p = plikKsiegi(String(id));
        const book = p ? await czytaj(p, null) : null;
        if (!book) throw Object.assign(new Error('Księgi nie ma na dysku Katedry.'), { kod: 404 });
        return { ksiega: book, wpis };
    }

    // ── 🌍 Przekład, 🎨 ilustracje Palety, 🎵 podkład — prace w tle (jedna naraz na księgę), stan w pamięci ──
    const prace = new Map();
    const stanPracy = (id) => prace.get(id) ?? null;
    function wTle(id, rodzaj, fn) {
        const b = prace.get(id);
        if (b && b.stan === 'robi') throw Object.assign(new Error(`Księga już pracuje (${b.rodzaj}) — poczekaj.`), { kod: 409 });
        const p = { rodzaj, stan: 'robi', postep: 0, z: 0, od: new Date(teraz()).toISOString(), blad: null, uwagi: [] };
        prace.set(id, p);
        Promise.resolve().then(() => fn(p)).then(() => { p.stan = 'gotowe'; }, (e) => { p.stan = 'blad'; p.blad = String(e?.message || e).slice(0, 400); });
        return p;
    }
    /** Zapis księgi + odświeżenie wpisu katalogu (języki, tytuły przekładów, okładka) — po kolei z publikacjami. */
    const zapiszKsiege = (id, zmien) => poKolei(async () => {
        const p = plikKsiegi(id); const book = p ? await czytaj(p, null) : null;
        if (!book) throw Object.assign(new Error('Księgi nie ma na dysku Katedry.'), { kod: 404 });
        const nowa = await zmien(book);
        await zapisz(p, nowa);
        const k = await czytaj(KAT, { ksiegi: [] });
        const x = k.ksiegi.find((q) => q.id === id);
        if (x) { const w = sprawdzKsiege(nowa, { tier: x.tier, cenaEur: x.cenaEur || DOMYSLNA_CENA_EUR }); Object.assign(x, { kwestii: w.kwestii, jezyk: w.jezyk, jezyki: w.jezyki, przeklady: w.przeklady, muzyka: w.muzyka, okladka: (await okladka(id, nowa)) ?? x.okladka, zmieniono: new Date(teraz()).toISOString() }); await zapisz(KAT, k); }
        return nowa;
    });

    /** Opis karty (`book.description`) → przekład jednym zapytaniem; pusty wynik = brak (karta użyje tekstu pierwszej strony). */
    async function przelozOpisKarty(opis, jezyk) {
        if (!pisz || !opis) return '';
        const cel = JEZYKI_KSIAG[jezyk];
        const system = `You translate a two-sentence blurb of an illustrated audio storybook into ${cel}. Natural, enticing ${cel}; keep names unchanged. Answer with JSON {"chapterTitle":"","imageCaption":"","narrativeText":"<translation>","lines":[]}.`;
        try { const o = await pisz(system, JSON.stringify({ chapterTitle: '', imageCaption: '', narrativeText: opis, lines: [] })); const d = typeof o === 'string' ? JSON.parse(/\{[\s\S]*\}/.exec(o.replace(/<think>[\s\S]*?<\/think>/g, ''))?.[0] ?? 'null') : o; return tekst(d?.narrativeText, 300); } catch { return ''; }
    }
    /** Dopisuje przekład opisu karty do już istniejącego przekładu księgi (po zmianie opisu — bez tłumaczenia całych stron). */
    async function przelozOpis(id, jezyk) {
        let wynik = '';
        await zapiszKsiege(id, async (b) => {
            if (!b.translations?.[jezyk]) throw Object.assign(new Error(`Księga nie ma przekładu ${jezyk}.`), { kod: 404 });
            wynik = await przelozOpisKarty(b.description, jezyk);
            return wynik ? { ...b, translations: { ...b.translations, [jezyk]: { ...b.translations[jezyk], description: wynik } } } : b;
        });
        return wynik;
    }

    /** 🌍 Przekład księgi na język z listy: strona po stronie modelem Katedry, każda sprawdzona (jedna poprawka z powodem). */
    async function przeloz(id, jezyk) {
        if (!pisz) throw new Error('Tłumacz ksiąg niedostępny (brak modelu).');
        if (!JEZYKI_KSIAG[jezyk]) throw new Error(`Język: ${Object.keys(JEZYKI_KSIAG).join(', ')}.`);
        const p = plikKsiegi(id); const book = p ? await czytaj(p, null) : null;
        if (!book) throw Object.assign(new Error('Księgi nie ma na dysku Katedry.'), { kod: 404 });
        const zrodlowy = JEZYKI_KSIAG[String(book.language ?? '').slice(0, 2)] ?? 'the source language';
        if (String(book.language ?? '').slice(0, 2) === jezyk) throw new Error('To jest język oryginału.');
        const cel = JEZYKI_KSIAG[jezyk];
        // 🏷️ Podtytuł opodysku to linijka kredytowa z samych nazw własnych („TeO · 0.00G · 0.00G Christmas”,
        //    „Elara · Zero Gravity Heart (0.00G Sessions)”) — wykonawca · album, nic do tłumaczenia.
        //    Podtytuł zwykłej księgi to zajawka prozą („Przypowieść Suwerena w czterech aktach…”) i ma być przełożony.
        //    Rozstrzyga kształt: separator ` · `. Bez tego gemma tłumaczyła nazwę albumu (Christmas → Boże Narodzenie).
        const linijkaKredytowa = typeof book.subtitle === 'string' && book.subtitle.includes(' · ');
        const system = `You are a literary translator of illustrated audio storybooks. Translate from ${zrodlowy} into ${cel}. Keep the meaning, tone, rhythm and warmth; write natural, publishable ${cel} prose, never word-by-word. Keep proper names unchanged (Teterhia, TeOgochi, 0.00G, Katedra OtakOS, Iskra, Echo, Mira and other character names). Use the quotation marks customary in ${cel}. Answer ONLY with a JSON object with exactly the same keys; "lines" must have exactly the same number of items in the same order.`;
        return wTle(id, `przekład ${jezyk}`, async (praca) => {
            const kawalki = (book.pages ?? []).map(stronaDoPrzekladu);
            praca.z = kawalki.length + 1;
            // nagłówek (tytuł → chapterTitle, podtytuł → imageCaption): kwestii nie ma, więc liczba linii nie gra roli
            let glowa = { chapterTitle: '', imageCaption: '' };
            for (let proba = 0; proba < 2 && !glowa.chapterTitle; proba++) {
                try {
                    const z = { chapterTitle: book.title ?? '', imageCaption: linijkaKredytowa ? '' : (book.subtitle ?? ''), narrativeText: '', lines: [] };
                    const o = await pisz(system, JSON.stringify(z));
                    const d = typeof o === 'string' ? JSON.parse(/\{[\s\S]*\}/.exec(o.replace(/<think>[\s\S]*?<\/think>/g, ''))?.[0] ?? 'null') : o;
                    glowa = sprawdzPrzekladStrony(z, { ...d, lines: [] });
                } catch (e) { praca.uwagi.push(`tytuł: ${String(e.message || e).slice(0, 120)}`); }
            }
            praca.postep = 1;
            const strony = [];
            for (const k of kawalki) {
                let wynik = null, powod = '';
                for (let proba = 0; proba < 2 && !wynik; proba++) {
                    try { wynik = sprawdzPrzekladStrony(k, await pisz(system, JSON.stringify(k) + (powod ? `\n\nThe previous answer was rejected: ${powod}. Fix it.` : ''))); }
                    catch (e) { powod = String(e.message || e).slice(0, 200); }
                }
                if (!wynik) throw new Error(`Strona ${strony.length + 1}: ${powod}`);
                strony.push(wynik);
                praca.postep++;
            }
            const opisPrzekl = await przelozOpisKarty(book.description, jezyk);
            await zapiszKsiege(id, async (b) => ({ ...b, translations: { ...(b.translations ?? {}), [jezyk]: {
                ...(opisPrzekl ? { description: opisPrzekl } : {}), title: glowa.chapterTitle || b.title, subtitle: linijkaKredytowa ? (b.subtitle ?? '') : glowa.imageCaption, przelozono: new Date(teraz()).toISOString(), automatycznie: true, zrodloHash: skrotZrodla(b),
                pages: strony.map((s) => ({ chapterTitle: s.chapterTitle, imageCaption: s.imageCaption, narrativeText: s.narrativeText, dialogueLines: s.lines.map((text) => ({ text })) })),
            } } }));
        });
    }

    /**
     * 🎙️ Nagranie do strony księgi (oryginał albo przekład `jezyk`) albo do jej wersu (`wers`): plik mp3 z dysku Katedry → `audio-N.mp3` księgi.
     * Strona i wers muszą istnieć; w przekładzie wersów jest tyle samo co w oryginale.
     */
    async function dodajAudioStrony(id, { jezyk = null, strona, wers = null, plik }) {
        if (!plik || !/\.mp3$/i.test(String(plik))) throw new Error('Nagranie strony to plik mp3.');
        const kat = path.join(KS, id);
        let n = 0;
        for (const f of await fs.readdir(kat).catch(() => [])) { const m = /^audio-(\d+)\.mp3$/.exec(f); if (m) n = Math.max(n, Number(m[1])); }
        const nazwa = `audio-${n + 1}.mp3`;
        await fs.copyFile(plik, path.join(kat, nazwa));
        const adres = `/wizytowka/teostory/${id}/audio/${nazwa}`, i = Number(strona), w = wers == null ? null : Number(wers);
        await zapiszKsiege(id, async (b) => {
            const cel = jezyk ? b.translations?.[jezyk]?.pages : b.pages;
            if (!Array.isArray(cel) || !Number.isInteger(i) || !cel[i]) throw Object.assign(new Error('Nie ma takiej strony (albo przekładu).'), { kod: 404 });
            const kopia = [...cel];
            if (w == null) kopia[i] = { ...kopia[i], audioUrl: adres };
            else {
                const linie = [...(kopia[i].dialogueLines ?? [])];
                if (!linie[w]) throw Object.assign(new Error('Nie ma takiego wersu.'), { kod: 404 });
                linie[w] = { ...linie[w], audioUrl: adres }; kopia[i] = { ...kopia[i], dialogueLines: linie };
            }
            return jezyk ? { ...b, translations: { ...b.translations, [jezyk]: { ...b.translations[jezyk], pages: kopia } } } : { ...b, pages: kopia };
        });
        return adres;
    }

    /** 🎨 Ilustracje Palety: każda strona bez obrazu (albo wszystkie z `nadpisz`) dostaje malowany kadr FLUX z opisu sceny. */
    async function ilustruj(id, { nadpisz = false, ile = 300 } = {}) {
        if (!rysuj) throw new Error('Paleta (FLUX) niedostępna.');
        const p = plikKsiegi(id); const book = p ? await czytaj(p, null) : null;
        if (!book) throw Object.assign(new Error('Księgi nie ma na dysku Katedry.'), { kod: 404 });
        const doZrobienia = (book.pages ?? []).map((s, i) => ({ s, i })).filter(({ s }) => nadpisz || !s?.imageUrl).slice(0, ile);
        if (!doZrobienia.length) throw new Error('Każda strona ma już ilustrację (nadpisz: true = narysuj od nowa).');
        return wTle(id, 'ilustracje', async (praca) => {
            praca.z = doZrobienia.length;
            const kat = path.join(KS, id); await fs.mkdir(kat, { recursive: true });
            for (const { s, i } of doZrobienia) {
                let scena = [s?.imageCaption, s?.chapterTitle].filter(Boolean).join(' — ');
                if (pisz) {   // opis kadru po angielsku z treści strony (FLUX rozumie angielski), bez modelu = sam podpis sceny
                    try {
                        const o = await pisz('You write one short English prompt (max 60 words) for a painted storybook illustration of this page: setting, light, mood, characters as secular cinematic figures (no halos, no crosses, no church interiors). Answer ONLY JSON {"prompt": "..."}.',
                            JSON.stringify({ book: book.title, chapter: s?.chapterTitle ?? '', caption: s?.imageCaption ?? '', text: String(s?.narrativeText ?? '').slice(0, 600) }));
                        const m = /\{[\s\S]*\}/.exec(String(o)); const pr = m ? String(JSON.parse(m[0]).prompt ?? '').trim() : '';
                        if (pr.length >= 15) scena = pr.slice(0, 600);
                    } catch (e) { praca.uwagi.push(`strona ${i + 1}: opis kadru z podpisu (${String(e.message || e).slice(0, 80)})`); }
                }
                const plik = await rysuj({ prompt: `${scena}. ${STYL_ILUSTRACJI_KSIEGI}`, szer: 1280, wys: 720 });
                let n = 0; for (const f of await fs.readdir(kat)) { const m = /^obraz-(\d+)\./.exec(f); if (m) n = Math.max(n, Number(m[1])); }
                const nazwa = `obraz-${n + 1}${path.extname(plik) || '.png'}`;
                await fs.copyFile(plik, path.join(kat, nazwa));
                await zapiszKsiege(id, async (b) => { const pages = [...b.pages]; pages[i] = { ...pages[i], imageUrl: `/wizytowka/teostory/${id}/obraz/${nazwa}` }; return { ...b, pages }; });
                praca.postep++;
            }
        });
    }

    /** 🎵 Podkład księgi z biblioteki Katedry (_OtakOs_Muzyka, mp3) — np. aranż Joanny. */
    async function ustawMuzyke(id, { plik, tytul = null, autor = null } = {}) {
        const lok = muzykaLokalna(String(plik ?? ''));
        if (!lok || !/\.mp3$/i.test(lok)) throw new Error('Podkład: plik mp3 z biblioteki muzyki Katedry.');
        await fs.mkdir(path.join(KS, id), { recursive: true });
        await fs.copyFile(lok, path.join(KS, id, 'muzyka.mp3'));
        return zapiszKsiege(id, async (b) => ({ ...b, musicUrl: `/wizytowka/teostory/${id}/audio/muzyka.mp3`, music: { title: tekst(tytul, 120) || path.basename(lok, '.mp3'), author: tekst(autor, 120) || null } })).then((b) => ({ musicUrl: b.musicUrl, music: b.music }));
    }

    return { kluczSuwerena, czySuweren, przelozOpis, plikZAdresu: (u) => obrazLokalny(u), plikObrazu, plikDzwieku, plikMedia, dodajAudioStrony, publikuj, przeloz, ilustruj, ustawMuzyke, stanPracy, oferta, ustawSpotify, wystaw: (id) => ustawWystawienie(id, true), wycofaj: (id) => ustawWystawienie(id, false), katalogPelny, katalogPubliczny, ksiegaPelna, plikOkladki, wypozycz, odbierz, czytaj: czytaj_,
        wypozyczenia: async () => (await czytaj(WYP, { wypozyczenia: [] })).wypozyczenia };
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Trasy: Hub (Straż `/api/books`: maszyna) i publiczne `/wizytowka/teostory/…` (Straż: SCIEZKA_TEOSTORY / SCIEZKA_WYPOZYCZENIA). */
export function zamontujTrasyWypozyczalni(app, W, { limitNaMinute = 10, federacja = null, nick = async () => null } = {}) {
    const odp = (res, p) => p.then((d) => res.json({ success: true, ...d })).catch((e) => res.status(typeof e.kod === 'number' ? e.kod : 400).json({ success: false, message: e.message }));
    const cors = (res) => { res.set('Access-Control-Allow-Origin', '*'); res.set('Access-Control-Allow-Headers', 'Content-Type'); res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS'); };
    // Hub
    app.get('/api/books/catalog', (_req, res) => odp(res, W.katalogPelny().then((ksiegi) => ({ ksiegi }))));
    app.post('/api/books/publish', (req, res) => odp(res, W.publikuj(req.body ?? {}).then((wpis) => ({ wpis }))));
    app.post('/api/books/:id/wystaw', (req, res) => odp(res, W.wystaw(req.params.id).then((wpis) => ({ wpis }))));
    app.post('/api/books/:id/przeloz-opis', (req, res) => odp(res, W.przelozOpis(req.params.id, String(req.body?.jezyk ?? '')).then((opis) => ({ opis }))));
    // 🎙️ nagranie (mp3 z dysku Katedry, np. głos ElevenLabs z paczki stacji) do strony / wersu księgi albo jej przekładu
    app.post('/api/books/:id/audio-strony', (req, res) => odp(res, (async () => {
        const p = W.plikZAdresu(String(req.body?.adres ?? ''));
        if (!p) throw Object.assign(new Error('Nie znam tego nagrania w Katedrze.'), { kod: 400 });
        return { adres: await W.dodajAudioStrony(req.params.id, { jezyk: req.body?.jezyk ?? null, strona: req.body?.strona, wers: req.body?.wers ?? null, plik: p }) };
    })()));
    app.post('/api/books/:id/wycofaj', (req, res) => odp(res, W.wycofaj(req.params.id).then((wpis) => ({ wpis }))));
    app.post('/api/books/rent', (req, res) => odp(res, W.wypozycz(String(req.body?.id ?? ''), { powrot: req.body?.powrot })));
    app.get('/api/books/rentals', (_req, res) => odp(res, W.wypozyczenia().then((wypozyczenia) => ({ wypozyczenia }))));
    // 🌍 przekład (PL/EN/DE), 🎨 ilustracje Palety, 🎵 podkład — prace w tle; stan: GET /api/books/:id/praca
    app.post('/api/books/:id/przeloz', (req, res) => odp(res, (async () => {
        const jezyki = (Array.isArray(req.body?.jezyki) ? req.body.jezyki : [req.body?.jezyk]).filter(Boolean);
        if (jezyki.length !== 1) throw new Error('Jeden język na raz: {"jezyk": "de"} (pl, en, de).');
        return { praca: await W.przeloz(req.params.id, String(jezyki[0])) };
    })()));
    app.post('/api/books/:id/ilustruj', (req, res) => odp(res, W.ilustruj(req.params.id, { nadpisz: req.body?.nadpisz === true, ile: Number(req.body?.ile) || 300 }).then((praca) => ({ praca }))));
    app.post('/api/books/:id/muzyka', (req, res) => odp(res, W.ustawMuzyke(req.params.id, req.body ?? {})));
    // 📖 pełna księga u gospodarza (czytnik Żywych Ksiąg) — także NIEWYSTAWIONA; Straż trzyma `/api/books` przy maszynie
    app.get('/api/books/:id/pelna', (req, res) => odp(res, W.ksiegaPelna(req.params.id)));
    // 🖼️ strony niewystawionej księgi: publiczna trasa obrazów wydaje tylko wystawione (i słusznie — to świat),
    // a czytnik u gospodarza musi je widzieć od razu po złożeniu.
    app.get('/api/books/:id/obraz/:plik', async (req, res) => {
        try {
            const p = await W.plikObrazu(req.params.id, req.params.plik);
            if (!p) return res.status(404).json({ success: false, message: 'Nie ma takiego obrazu w tej księdze.' });
            return res.sendFile(p);
        } catch (e) { return res.status(typeof e.kod === 'number' ? e.kod : 400).json({ success: false, message: e.message }); }
    });
    // 🎙️ nagrania niewystawionej księgi — ta sama racja co przy obrazach: publiczna trasa dźwięku ma bramkę
    // wypożyczenia (audiobook nie wycieka za darmo), a gospodarz słucha swojego Teatru zaraz po złożeniu.
    app.get('/api/books/:id/dzwiek/:plik', (req, res) => {
        const p = W.plikDzwieku(req.params.id, req.params.plik);
        return p ? res.sendFile(p) : res.status(404).json({ success: false, message: 'Nie ma takiego nagrania w tej księdze.' });
    });
    app.get('/api/books/:id/praca', (req, res) => res.json({ success: true, praca: W.stanPracy(req.params.id) }));
    // Publiczne (portal teostory.studio przez tunel Katedry)
    const proby = new Map();
    // 📚🏛️ katalog wydawcy = własne + przyjęte z innych Katedr (`katedra {nick, adres}`); `?tylko=moje` = tylko własne (weryfikacja wydawcy)
    app.get('/wizytowka/teostory', (req, res) => {
        cors(res);
        odp(res, (async () => {
            const wlasne = (await W.katalogPubliczny()).map((k) => ({ ...k, katedra: null }));
            const obce = req.query.tylko === 'moje' || !federacja ? [] : await federacja().catch(() => []);
            return { ksiegi: [...wlasne, ...obce], wydawca: { nick: await nick().catch(() => null) } };
        })());
    });
    app.get('/wizytowka/teostory/:id/obraz/:plik', async (req, res) => {
        cors(res);
        const k = (await W.katalogPubliczny()).find((x) => x.id === req.params.id);
        const p = k ? W.plikObrazu(req.params.id, req.params.plik) : null;
        return p ? res.sendFile(p) : res.status(404).end();
    });
    // 🎙️ dźwięk strony: demo za darmo, wypożyczenie = ta sama opłacona sesja co czytanie (audiobook nie wycieka za darmo)
    app.get('/wizytowka/teostory/:id/audio/:plik', async (req, res) => {
        cors(res);
        try {
            await W.czytaj(req.params.id, { sesja: req.query.sesja ? String(req.query.sesja) : null, suweren: req.query.suweren ? String(req.query.suweren).slice(0, 64) : null, sesje: String(req.query.sesje ?? '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 8) });
            const p = W.plikDzwieku(req.params.id, req.params.plik);
            return p ? res.sendFile(p) : res.status(404).end();
        } catch (e) { return res.status(typeof e.kod === 'number' ? e.kod : 400).json({ success: false, message: e.message }); }
    });
    // 🎭 pliki Opodysku (utwór, Canvas Fuzja, pergamin PDF, manuskrypt PDF, teledysk): ta sama bramka co audiobook — demo za darmo, wypożyczenie = opłacona sesja
    app.get('/wizytowka/teostory/:id/media/:plik', async (req, res) => {
        cors(res);
        try {
            if (MEDIA_WOLNE.includes(req.params.plik)) {   // 🎬 zwiastun: bez płatności, ale tylko z wystawionej księgi
                const wystawiona = (await W.katalogPubliczny()).some((k) => k.id === req.params.id);
                const p = wystawiona ? W.plikMedia(req.params.id, req.params.plik) : null;
                return p ? res.sendFile(p) : res.status(404).end();
            }
            await W.czytaj(req.params.id, { sesja: req.query.sesja ? String(req.query.sesja) : null, suweren: req.query.suweren ? String(req.query.suweren).slice(0, 64) : null, sesje: String(req.query.sesje ?? '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 8) });
            const p = W.plikMedia(req.params.id, req.params.plik);
            return p ? res.sendFile(p) : res.status(404).end();
        } catch (e) { return res.status(typeof e.kod === 'number' ? e.kod : 400).json({ success: false, message: e.message }); }
    });
    // 👑 sprawdzenie klucza Suwerena przez portal (≤ 10 prób/min z adresu; klucz ma 192 bity)
    app.get('/wizytowka/teostory/suweren', async (req, res) => {
        cors(res);
        const ip = req.ip || '?', t = Date.now(), l = (proby.get(`s:${ip}`) ?? []).filter((x) => t - x < 60_000);
        if (l.length >= 10) return res.status(429).json({ success: false, message: 'Za dużo prób — spróbuj za minutę.' });
        proby.set(`s:${ip}`, [...l, t]);
        const ok = await W.czySuweren(String(req.query.klucz ?? '').slice(0, 64));
        return ok ? res.json({ success: true }) : res.status(403).json({ success: false, message: 'To nie jest klucz tej Katedry.' });
    });
    // klucz i gotowy adres portalu — tylko maszyna (Straż: /api/books)
    app.get('/api/books/klucz-suwerena', async (_req, res) => { const klucz = await W.kluczSuwerena(); res.json({ success: true, klucz, adres: `https://teostory.studio/?suweren=${klucz}` }); });
    app.get('/wizytowka/teostory/:id/okladka', async (req, res) => { const p = await W.plikOkladki(req.params.id); return p ? res.sendFile(p) : res.status(404).end(); });
    app.get('/wizytowka/teostory/:id/czytaj', (req, res) => { cors(res); odp(res, W.czytaj(req.params.id, { sesja: req.query.sesja ? String(req.query.sesja) : null, suweren: req.query.suweren ? String(req.query.suweren).slice(0, 64) : null, sesje: String(req.query.sesje ?? '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 8) })); });
    app.options('/wizytowka/teostory/:id/wypozycz', (_req, res) => { cors(res); res.sendStatus(204); });
    app.post('/wizytowka/teostory/:id/wypozycz', (req, res) => {
        cors(res);
        const ip = req.ip || '?', t = Date.now(), l = (proby.get(ip) ?? []).filter((x) => t - x < 60_000);
        if (l.length >= limitNaMinute) return res.status(429).json({ success: false, message: 'Za dużo prób — spróbuj za minutę.' });
        proby.set(ip, [...l, t]);
        return odp(res, W.wypozycz(req.params.id, { powrot: req.body?.powrot, poprzednia: req.body?.poprzednia ? String(req.body.poprzednia).slice(0, 200) : null }));
    });
    // 🔁 cena dla czytelnika (pełna albo powrót do księgi) — bez zakładania płatności
    app.options('/wizytowka/teostory/:id/oferta', (_req, res) => { cors(res); res.sendStatus(204); });
    app.post('/wizytowka/teostory/:id/oferta', (req, res) => {
        cors(res);
        const ip = req.ip || '?', t = Date.now(), l = (proby.get(`o:${ip}`) ?? []).filter((x) => t - x < 60_000);
        if (l.length >= limitNaMinute * 3) return res.status(429).json({ success: false, message: 'Za dużo zapytań — spróbuj za minutę.' });
        proby.set(`o:${ip}`, [...l, t]);
        return odp(res, W.oferta(req.params.id, { poprzednia: req.body?.poprzednia ? String(req.body.poprzednia).slice(0, 200) : null }));
    });
    app.get('/wizytowka/teostory/odbior', async (req, res) => {
        try {
            const o = await W.odbierz(String(req.query.sesja ?? ''));
            const n = await nick().catch(() => null);   // portal wydawcy rozpozna, z której Katedry wraca wypożyczenie
            if (o.powrot) return res.redirect(302, `${o.powrot}?ksiega=${encodeURIComponent(o.ksiega)}&sesja=${encodeURIComponent(String(req.query.sesja))}${n ? `&katedra=${encodeURIComponent(n)}` : ''}`);
            return res.type('html').send(`<!doctype html><meta charset="utf-8"><title>Wypożyczone</title><body style="font-family:Georgia;background:#F6F2EA;padding:40px"><h1>📚 Wypożyczone na ${GODZIN_WYPOZYCZENIA} h</h1><p>Dostęp do: ${esc(o.do)}. Wróć do teostory.studio — księga czeka na Twojej półce.</p></body>`);
        } catch (e) { return res.status(typeof e.kod === 'number' ? e.kod : 400).type('html').send(`<!doctype html><meta charset="utf-8"><body style="font-family:Georgia;padding:40px"><h1>Nie rozpoznaję tej płatności</h1><p>${esc(e.message)}</p></body>`); }
    });
}

export default { utworzWypozyczalnie, zamontujTrasyWypozyczalni, sprawdzKsiege, idKsiegi, dozwolonyPowrot, TIERY, JEZYKI_KSIAG, liczKwestie, przekladyKsiegi, sprawdzPrzekladStrony };
