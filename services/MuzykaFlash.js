/**
 * 🎼 MuzykaFlash — lokalny silnik ACE-Music V1 Flash + album „RooM Companion” (Suweren 2026-12-19, Krok M1:
 * „lokalny generator oryginalnych utworów, 0 kredytów… sztafeta muzyczna w biegach AI”).
 *
 * Silnik to usługa `acemusic` (127.0.0.1:23765, docs/API.md): POST /api/sessions {caption, lyrics, duration, seed}
 * → GET /api/sessions/:id aż `complete` → GET /api/sessions/:id/mp3 (48 kHz, -16 LUFS).
 *
 * ⚠️ USŁUGA NA ŻĄDANIE. W spoczynku trzyma ~1,2 GB karty, a ta karta ma 6 GB i dzieli się z modelem Towarzysza,
 *    grą i ComfyUI. Most ją włącza tylko na czas utworu i wyłącza po nim — ale TYLKO gdy sam ją włączył (usługę
 *    odpaloną ręką Suwerena zostawia w spokoju).
 * ⚠️ ZMIERZONE 2026-12-19 (RTX 3060 Laptop 6 GB, `--staged` + ACEMUSIC_LOW_VRAM=1): zimny start 10 min 49 s,
 *    60 s muzyki w 326 s, szczyt 4,3 GB. Stąd długie limity niżej — to nie zawieszenie, to ta maszyna.
 * 🎼 ALBUMY (D3, Suweren 2026-12-20: „budynek gdzie zadaniem będzie stworzenie nowego utworu do tła rozgrywki i to pójdzie
 *    do katalogu własnej katedry”): `RooM Companion` (sztafeta biegów, spis pliki.json gry) i `ACH SQUER` (Pracownia Dźwięku
 *    areny: utwór wpada do albumu Katedry, a kopia do `katalog/muzyka/ach-squer/NN.mp3` + lista.json gry → rotacja areny).
 * ⚠️ LICENCJA (ACE Music v1 Flash Community License): utwory wolno używać komercyjnie, licencjodawca nie rości do nich
 *    praw; nie wolno naśladować głosu prawdziwego artysty ani trenować na nich innych modeli. Zapisane w meta.json.
 */
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';

export const ALBUM = 'RooM Companion';
export const ALBUM_ACH = 'ACH SQUER';
export const ALBUM_OJP = 'One Jo-Puso';   // 📻 Radio Latarni (services/RadioGier.js): jeden utwór dziennie, kopię do gry robi RadioGier
export const ALBUM_KINA = 'Kino TeoQuest';   // 🎬 muzyka odcinków (services/MuzykaOdcinkow.js): kopię do gry robi MuzykaOdcinkow
export const ALBUMY = [ALBUM, ALBUM_ACH, ALBUM_OJP, ALBUM_KINA];
/** Album z zapytania — czyste (test): tylko znane, domyślnie RooM Companion. */
export const czytajAlbum = (a) => (a === undefined || a === null || a === '' ? ALBUM : ALBUMY.includes(a) ? a : null);

/** Wpis utworu na liście muzyki ACH (lista.json gry) — czyste (test): dopisuje do areny, bez dubli tego samego pliku. */
export function dopiszDoListyAch(lista, utwor) {
    const l = lista && typeof lista === 'object' ? lista : {};
    const arena = (Array.isArray(l.arena) ? l.arena : []).filter((u) => u?.plik !== utwor.plik);
    return { menu: l.menu ?? null, arena: [...arena, utwor] };
}
export const LICENCJA = 'ACE Music v1 Flash Community License — komercyjnie dozwolone, bez praw licencjodawcy do utworu; bez naśladowania prawdziwych artystów';
export const ADRES_FLASH = 'http://127.0.0.1:23765';
export const EXE_FLASH = path.join(os.homedir(), '.local', 'bin', 'acemusic.exe');

/** Nazwa katalogu utworu — czyste (test): numer + tytuł bez znaków, których Windows i `muzyka:` nie lubią. */
export function katalogUtworu(nr, tytul) {
    const t = String(tytul ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[ł]/g, 'l').replace(/[Ł]/g, 'L')
        .replace(/[^A-Za-z0-9 _-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 48) || 'Utwor';
    return `${String(nr).padStart(3, '0')}_${t}`;
}

/** Opis brzmienia z modelu → caption dla Flasha — czyste (test). Zawsze instrumental, bez imion artystów z zewnątrz. */
export function captionUtworu(opis) {
    const o = String(opis ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (o.length < 10) return null;
    return /instrumental/i.test(o) ? o : `instrumental, ${o}`;
}

/**
 * @param {{ katalogMuzyki: string, katalogGry?: string|null, katalogiGryAch?: string[], exe?: string, adres?: string, fetch?: typeof fetch,
 *   uruchom?: (args: string[]) => Promise<void>, oddajKarte?: (poCo:string)=>Promise<unknown>, spij?: (ms:number)=>Promise<void>, teraz?: () => Date,
 *   limitStartuMs?: number, limitUtworuMs?: number, sekundy?: number }} cfg
 */
export function utworzMuzykeFlash(cfg) {
    const f = cfg.fetch ?? fetch;
    const adres = cfg.adres ?? ADRES_FLASH;
    const exe = cfg.exe ?? EXE_FLASH;
    const spij = cfg.spij ?? ((ms) => new Promise((ok) => setTimeout(ok, ms)));
    const teraz = cfg.teraz ?? (() => new Date());
    const limitStartu = cfg.limitStartuMs ?? 25 * 60_000, limitUtworu = cfg.limitUtworuMs ?? 45 * 60_000;
    const uruchom = cfg.uruchom ?? ((args) => new Promise((ok, zle) => {
        if (!fsSync.existsSync(exe)) return zle(new Error(`Nie ma ACE-Music (${exe}) — zainstaluj acemusic.`));
        execFile(exe, args, { windowsHide: true, timeout: limitStartu, env: { ...process.env, ACEMUSIC_LOW_VRAM: '1' } },
            (e, _o, err) => (e ? zle(new Error(`acemusic ${args.join(' ')}: ${String(err || e.message).trim().slice(-300)}`)) : ok()));
    }));
    let kolejka = Promise.resolve();

    const info = async () => { try { const r = await f(`${adres}/api/info`, { signal: AbortSignal.timeout(5000) }); return r.ok || r.status === 503 ? await r.json() : null; } catch { return null; } };

    /** Usługa gotowa; zwraca true, gdy to MY ją włączyliśmy (wtedy po utworze ją wyłączamy). */
    async function gotowa() {
        let i = await info();
        let wlaczona = false;
        if (!i) {
            // „Nie doczekałem się” ze startu nie znaczy, że usługa nie wstała: 2027-01-02 zgłosiła błąd, wstała chwilę później i do południa nikt jej nie wyłączył.
            try { await uruchom(['service', 'start', '--staged', '--quiet']); } catch (e) { i = await info(); if (!i) { await uruchom(['service', 'stop', '--quiet']).catch(() => {}); throw e; } }
            wlaczona = true; i = await info();
        }
        // 🧟 Usługa, której modele kiedyś nie wstały, stoi dalej i odpowiada „failed” na zawsze. Sama się nie podniesie, więc stawiamy ją od nowa
        //    (2026-12-27: trzy utwory krain przepadły na jednym takim trupie). Nieżywa nikomu nie służy, także gdy włączył ją Suweren.
        else if (i.readiness === 'failed') { await uruchom(['service', 'stop', '--quiet']).catch(() => {}); await uruchom(['service', 'start', '--staged', '--quiet']); wlaczona = true; i = await info(); }
        const koniec = Date.now() + limitStartu;
        try {
            while (i?.readiness !== 'ready') {
                if (i?.readiness === 'failed') throw Object.assign(new Error('ACE-Music: modele nie wstały (readiness: failed).'), { silnik: true });
                if (Date.now() > koniec) throw Object.assign(new Error('ACE-Music: usługa nie była gotowa w limicie startu.'), { silnik: true });
                await spij(15_000); i = await info();
            }
        } catch (e) {
            if (wlaczona) await uruchom(['service', 'stop', '--quiet']).catch(() => {});   // nie zostawiamy 1,2 GB na karcie
            throw e;
        }
        return wlaczona;
    }

    /** Jeden utwór → bufor mp3. */
    async function utwor({ caption, sekundy, seed }) {
        const r = await f(`${adres}/api/sessions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ caption, lyrics: '', duration: sekundy, seed }) });
        const s0 = await r.json().catch(() => ({}));
        const id = s0.id ?? s0.session?.id;
        if (!r.ok || !id) throw new Error(`ACE-Music odmówił: ${s0.error ?? `HTTP ${r.status}`}`);
        const koniec = Date.now() + limitUtworu;
        for (;;) {
            await spij(5000);
            const s = await (await f(`${adres}/api/sessions/${id}`)).json().catch(() => ({}));
            const st = s.status ?? s.session?.status;
            if (st === 'complete') break;
            if (st === 'failed' || st === 'stopped') throw new Error(`ACE-Music: utwór ${st}${s.error ? ` (${s.error})` : ''}`);
            if (Date.now() > koniec) { await f(`${adres}/api/sessions/${id}/stop`, { method: 'POST' }).catch(() => {}); throw new Error('ACE-Music: utwór nie skończył się w limicie.'); }
        }
        const mp3 = await f(`${adres}/api/sessions/${id}/mp3`);
        if (!mp3.ok) throw new Error(`ACE-Music: pobranie mp3 HTTP ${mp3.status}`);
        return { bufor: Buffer.from(await mp3.arrayBuffer()), sesja: id };
    }

    /** Następny numer albumu (po istniejących katalogach NNN_*). */
    async function nastepnyNumer(album = ALBUM) {
        const dir = path.join(cfg.katalogMuzyki, album);
        const n = (await fs.readdir(dir).catch(() => [])).map((d) => Number(/^(\d{3})_/.exec(d)?.[1] ?? 0));
        return Math.max(0, ...n) + 1;
    }

    /** 🎮 Kopia do lekkiego katalogu gry (gość przez tunel nie dostanie /music/ bez klucza). Brak gry = pomijamy. */
    async function doKataloguGry(adresMuzyki, bufor, nr) {
        if (!cfg.katalogGry) return null;
        const wzgl = `muzyka/room-companion/${String(nr).padStart(3, '0')}.mp3`;
        for (const baza of ['public', 'dist']) {
            const kat = path.join(cfg.katalogGry, baza, 'katalog');
            if (!fsSync.existsSync(kat)) continue;
            await fs.mkdir(path.join(kat, 'muzyka', 'room-companion'), { recursive: true });
            await fs.writeFile(path.join(kat, wzgl), bufor);
            const pj = path.join(kat, 'pliki.json');
            const d = JSON.parse(await fs.readFile(pj, 'utf8').catch(() => '{"bryly":{},"muzyka":{}}'));
            d.muzyka = { ...(d.muzyka ?? {}), [adresMuzyki]: wzgl };
            await fs.writeFile(pj, `${JSON.stringify(d, null, 2)}\n`);
        }
        return wzgl;
    }

    /** ♟️ Kopia do katalogu gier z ACH SQUER (samodzielna gra + strona ACH w RooM): NN.mp3 = numer albumu, wpis w lista.json. */
    async function doKataloguAch(bufor, nr, tytul) {
        const plik = `${String(nr).padStart(2, '0')}.mp3`;
        const gdzie = [];
        for (const gra of cfg.katalogiGryAch ?? []) {
            for (const baza of ['public', 'dist']) {
                if (!fsSync.existsSync(path.join(gra, baza))) continue;
                const kat = path.join(gra, baza, 'katalog', 'muzyka', 'ach-squer');
                await fs.mkdir(kat, { recursive: true });
                await fs.writeFile(path.join(kat, plik), bufor);
                const lj = path.join(kat, 'lista.json');
                const l = dopiszDoListyAch(JSON.parse(await fs.readFile(lj, 'utf8').catch(() => '{}')), { plik, tytul });
                await fs.writeFile(lj, `${JSON.stringify(l, null, 2)}\n`);
                gdzie.push(path.relative(path.dirname(gra), kat));
            }
        }
        return gdzie.length ? { plik, gdzie } : null;
    }

    /**
     * 🎵 Utwór sztafety: opis brzmienia → mp3 w albumie `RooM Companion/NNN_<tytuł>/original.mp3` + meta.json
     * → adres `muzyka:…` (manifest pokoju, `?muzyka=` następnego biegu). Jeden naraz (karta).
     */
    function zrobUtwor({ opis, tytul, sekundy = cfg.sekundy ?? 120, seed = null, zrodlo = null, album = ALBUM }) {
        if (!ALBUMY.includes(album)) return Promise.reject(new Error(`Nieznany album: ${album}`));
        const caption = captionUtworu(opis);
        if (!caption) return Promise.reject(new Error('Opis muzyki za krótki (co najmniej 10 znaków).'));
        const praca = async () => {
            const t0 = Date.now();
            try { await cfg.oddajKarte?.('utworem ACE-Music Flash'); } catch { /* karta nie jest powodem */ }   // 🚦 Towarzysz, głos, ComfyUI — oddają kartę
            const wlaczona = await gotowa();
            try {
                const ziarno = Number.isInteger(seed) ? seed : Math.floor(Math.random() * 2 ** 31);
                const { bufor, sesja } = await utwor({ caption, sekundy, seed: ziarno });
                const nr = await nastepnyNumer(album);
                const nazwa = katalogUtworu(nr, tytul);
                const dir = path.join(cfg.katalogMuzyki, album, nazwa);
                await fs.mkdir(dir, { recursive: true });
                await fs.writeFile(path.join(dir, 'original.mp3'), bufor);
                const adresMuzyki = `muzyka:${album}/${nazwa}/original.mp3`;
                const tytulPokaz = String(tytul ?? '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 60) || null;
                const meta = { nr, album, tytul: tytulPokaz, ...(album === ALBUM_ACH ? { tytulPokaz, rola: 'arena' } : {}), caption, sekundy, seed: ziarno, silnik: 'ACE-Music V1 Flash', sesja, licencja: LICENCJA, zrodlo, adres: adresMuzyki, czas: teraz().toISOString(), liczylS: Math.round((Date.now() - t0) / 1000) };
                await fs.writeFile(path.join(dir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
                meta.katalogGry = album === ALBUM_ACH
                    ? await doKataloguAch(bufor, nr, tytulPokaz ?? nazwa.slice(4)).catch((e) => `błąd: ${e.message}`)
                    : album === ALBUM_OJP || album === ALBUM_KINA ? null
                    : await doKataloguGry(adresMuzyki, bufor, nr).catch((e) => `błąd: ${e.message}`);
                return meta;
            } finally {
                if (wlaczona) await uruchom(['service', 'stop', '--quiet']).catch(() => {});
            }
        };
        const w = kolejka.then(praca, praca);
        kolejka = w.catch(() => {});
        return w;
    }

    /** Zlecenie w tle (trasa): utwór liczy się minutami, HTTP nie czeka. Pamięć procesu, ≤ 20 ostatnich. */
    const zlecenia = [];
    function zlec(o) {
        if (!captionUtworu(o?.opis)) throw Object.assign(new Error('Opis muzyki za krótki (co najmniej 10 znaków).'), { kod: 400 });
        const album = czytajAlbum(o?.album);
        if (!album) throw Object.assign(new Error(`Nieznany album (są: ${ALBUMY.join(', ')}).`), { kod: 400 });
        if (zlecenia.filter((x) => x.stan === 'robi').length >= 3) throw Object.assign(new Error('W kolejce są już 3 utwory — poczekaj, aż któryś się skończy.'), { kod: 429 });
        const s = Math.round(Number(o.sekundy));
        const z = { id: `mf-${Date.now().toString(36)}`, album, stan: 'robi', opis: String(o.opis).slice(0, 300), tytul: String(o.tytul ?? '').slice(0, 60) || null, start: teraz().toISOString(), utwor: null, powod: null };
        zlecenia.unshift(z); zlecenia.length = Math.min(zlecenia.length, 20);
        zrobUtwor({ opis: z.opis, tytul: z.tytul, sekundy: Number.isFinite(s) ? Math.min(240, Math.max(10, s)) : undefined, zrodlo: { reka: o?.zrodlo === 'pracownia' ? 'pracownia-dzwieku' : 'trasa' }, album })
            .then((m) => { z.stan = 'gotowe'; z.utwor = m; }, (e) => { z.stan = 'blad'; z.powod = e.message; });
        return z;
    }

    return { zrobUtwor, zlec, zlecenia: () => zlecenia, info };
}

/** Trasy (Straż `/api/muzyka-flash`: tylko maszyna). */
export function zamontujTrasyMuzykiFlash(app, M) {
    app.get('/api/muzyka-flash', async (_req, res) => res.json({ success: true, usluga: await M.info(), album: ALBUM, albumy: ALBUMY, zlecenia: M.zlecenia() }));
    app.post('/api/muzyka-flash/utwor', (req, res) => {
        try { res.json({ success: true, zlecenie: M.zlec(req.body ?? {}) }); } catch (e) { res.status(e.kod ?? 500).json({ success: false, message: e.message }); }
    });
}

export default { zamontujTrasyMuzykiFlash, utworzMuzykeFlash, katalogUtworu, captionUtworu, czytajAlbum, dopiszDoListyAch, ALBUM, ALBUM_ACH, ALBUM_OJP, ALBUMY, LICENCJA };
