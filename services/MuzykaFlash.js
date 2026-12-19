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
 * ⚠️ LICENCJA (ACE Music v1 Flash Community License): utwory wolno używać komercyjnie, licencjodawca nie rości do nich
 *    praw; nie wolno naśladować głosu prawdziwego artysty ani trenować na nich innych modeli. Zapisane w meta.json.
 */
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';

export const ALBUM = 'RooM Companion';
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
 * @param {{ katalogMuzyki: string, katalogGry?: string|null, exe?: string, adres?: string, fetch?: typeof fetch,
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
        if (!i) { await uruchom(['service', 'start', '--staged', '--quiet']); wlaczona = true; i = await info(); }
        const koniec = Date.now() + limitStartu;
        try {
            while (i?.readiness !== 'ready') {
                if (i?.readiness === 'failed') throw new Error('ACE-Music: modele nie wstały (readiness: failed).');
                if (Date.now() > koniec) throw new Error('ACE-Music: usługa nie była gotowa w limicie startu.');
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
    async function nastepnyNumer() {
        const dir = path.join(cfg.katalogMuzyki, ALBUM);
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

    /**
     * 🎵 Utwór sztafety: opis brzmienia → mp3 w albumie `RooM Companion/NNN_<tytuł>/original.mp3` + meta.json
     * → adres `muzyka:…` (manifest pokoju, `?muzyka=` następnego biegu). Jeden naraz (karta).
     */
    function zrobUtwor({ opis, tytul, sekundy = cfg.sekundy ?? 120, seed = null, zrodlo = null }) {
        const caption = captionUtworu(opis);
        if (!caption) return Promise.reject(new Error('Opis muzyki za krótki (co najmniej 10 znaków).'));
        const praca = async () => {
            const t0 = Date.now();
            try { await cfg.oddajKarte?.('utworem ACE-Music Flash'); } catch { /* karta nie jest powodem */ }   // 🚦 Towarzysz, głos, ComfyUI — oddają kartę
            const wlaczona = await gotowa();
            try {
                const ziarno = Number.isInteger(seed) ? seed : Math.floor(Math.random() * 2 ** 31);
                const { bufor, sesja } = await utwor({ caption, sekundy, seed: ziarno });
                const nr = await nastepnyNumer();
                const nazwa = katalogUtworu(nr, tytul);
                const dir = path.join(cfg.katalogMuzyki, ALBUM, nazwa);
                await fs.mkdir(dir, { recursive: true });
                await fs.writeFile(path.join(dir, 'original.mp3'), bufor);
                const adresMuzyki = `muzyka:${ALBUM}/${nazwa}/original.mp3`;
                const meta = { nr, tytul: String(tytul ?? '').slice(0, 60) || null, caption, sekundy, seed: ziarno, silnik: 'ACE-Music V1 Flash', sesja, licencja: LICENCJA, zrodlo, adres: adresMuzyki, czas: teraz().toISOString(), liczylS: Math.round((Date.now() - t0) / 1000) };
                await fs.writeFile(path.join(dir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
                meta.katalogGry = await doKataloguGry(adresMuzyki, bufor, nr).catch((e) => `błąd: ${e.message}`);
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
        const s = Math.round(Number(o.sekundy));
        const z = { id: `mf-${Date.now().toString(36)}`, stan: 'robi', opis: String(o.opis).slice(0, 300), tytul: String(o.tytul ?? '').slice(0, 60) || null, start: teraz().toISOString(), utwor: null, powod: null };
        zlecenia.unshift(z); zlecenia.length = Math.min(zlecenia.length, 20);
        zrobUtwor({ opis: z.opis, tytul: z.tytul, sekundy: Number.isFinite(s) ? Math.min(240, Math.max(10, s)) : undefined, zrodlo: { reka: 'trasa' } })
            .then((m) => { z.stan = 'gotowe'; z.utwor = m; }, (e) => { z.stan = 'blad'; z.powod = e.message; });
        return z;
    }

    return { zrobUtwor, zlec, zlecenia: () => zlecenia, info };
}

/** Trasy (Straż `/api/muzyka-flash`: tylko maszyna). */
export function zamontujTrasyMuzykiFlash(app, M) {
    app.get('/api/muzyka-flash', async (_req, res) => res.json({ success: true, usluga: await M.info(), album: ALBUM, zlecenia: M.zlecenia() }));
    app.post('/api/muzyka-flash/utwor', (req, res) => {
        try { res.json({ success: true, zlecenie: M.zlec(req.body ?? {}) }); } catch (e) { res.status(e.kod ?? 500).json({ success: false, message: e.message }); }
    });
}

export default { zamontujTrasyMuzykiFlash, utworzMuzykeFlash, katalogUtworu, captionUtworu, ALBUM, LICENCJA };
