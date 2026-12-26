/**
 * 🎬 Filmy TeoQuest — nagrywarka odcinków trybu kinowego (Suweren 2026-12-26: „tryb kinowy bezpośrednio na silniku gry…
 * podpięcie nagrywania do istniejącego modułu rejestracji mp4”). Bieg Sprawnościowy nagrywa NA ŻYWO, bo mierzy model.
 * Tu nie ma na co czekać: przeglądarka rysuje klatkę, most ją zapisuje i dopiero wtedy przesuwa zegar gry. Wolna karta
 * daje dłuższe nagrywanie, a nie szarpany film.
 *
 * Droga: gra `?film=<id>&klatki&nagranie` → klatka po klatce → ffmpeg → `produkcje/teoquest-film/montaz/teoquest_<id>_<uklad>_<jezyk>_<hex>.mp4`
 * (stamtąd Montażownia, Formaty i „📺 do publikacji” po ✓). Dźwięk przysyła gra Suwerena jako WAV, bo głosy przekute
 * w Dolinie Dźwięków żyją w jego przeglądarce. Bez niego gra składa oryginalne głosy.
 * Gotowy film dostaje klocki TeO Games Studio (`KlockiFilmu.js`): obok surowego `…_<uklad>_…` powstaje `…_<uklad>-calosc_…` ze startem i końcówką.
 * ⚠️ JEDEN NARAZ i nie razem z biegami (przeglądarka i karta). Nic nie wychodzi z Katedry samo.
 */
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import crypto from 'crypto';
import { spawn } from 'child_process';

export const PROJEKT = 'teoquest-film';
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
/** Okno strony i gęstość: razem 1920×1080 i 1080×1920. */
export const UKLADY = { poziom: { width: 1280, height: 720, deviceScaleFactor: 1.5 }, pion: { width: 540, height: 960, deviceScaleFactor: 2 }, /* zaczepka i puenta odcinka, ok. pół minuty; skraca gra (`&short`) */ short: { width: 540, height: 960, deviceScaleFactor: 2 } };
const blad = (t, status = 400) => Object.assign(new Error(t), { status });
/** Prawdziwy WAV, a nie cokolwiek z przeglądarki. Czyste. */
export const czyWav = (b) => Buffer.isBuffer(b) && b.length > 44 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WAVE';
export function oczyscZlecenie(o = {}) {
    const id = String(o.id ?? ''), uklad = String(o.uklad ?? 'poziom'), jezyk = String(o.jezyk ?? 'pl');
    if (!ID.test(id)) throw blad('Złe id odcinka.'); if (!Object.hasOwn(UKLADY, uklad)) throw blad('Układ: poziom, pion albo short.'); if (!['pl', 'en'].includes(jezyk)) throw blad('Język: pl albo en.');
    return { id, uklad, jezyk };
}

/** @param {{ katalogGry: string, katalogProdukcji: string, adresMostu: string, ffmpeg: string, uruchom: Function, otworz: () => Promise<any>, zajete?: () => string|null, szyna?: any, fps?: number, oprawa?: (o: { film: string, wyjscie: string, jezyk: string, bezStartu?: boolean }) => Promise<{ plik: string, brak: string[] } | null> }} cfg */
export function utworzFilmyTeoQuest(cfg) {
    const fps = cfg.fps ?? 30, montaz = path.join(cfg.katalogProdukcji, PROJEKT, 'montaz'); let nagranie = null;
    const nadaj = (tresc, rodzaj = 'praca') => cfg.szyna?.nadaj?.({ agent: 'Kino TeoQuest', rodzaj, tresc })?.catch?.(() => {});
    const spis = async (plik) => { try { return JSON.parse(await fs.readFile(path.join(cfg.katalogGry, 'dist', 'filmy', plik), 'utf8')).odcinki.filter((o) => ID.test(o.id)); } catch { return []; } };
    /** Wbudowane w grę i te od Stada, po ✓. */
    const odcinki = async () => [...await spis('spis.json'), ...await spis('stado-spis.json')];
    async function pliki() { return (await fs.readdir(montaz).catch(() => [])).filter((f) => /^teoquest_[a-z0-9_-]+\.mp4$/.test(f)).sort(); }
    let robiKadry = false; const trwa = () => nagranie?.stan === 'robi' || robiKadry;

    async function nagraj(zlecenie, wav = null) {
        const z = oczyscZlecenie(zlecenie); if (trwa()) throw blad('Jedno nagranie już trwa.', 409); const zaj = cfg.zajete?.(); if (zaj) throw blad(zaj, 409);
        if (!(await odcinki()).some((o) => o.id === z.id)) throw blad('Nie ma takiego odcinka w zbudowanej grze.', 404); if (wav && !czyWav(wav)) throw blad('Dźwięk musi być plikiem WAV.');
        if (trwa()) throw blad('Jedno nagranie już trwa.', 409);   // ktoś mógł zdążyć, gdy czytaliśmy spis
        const n = nagranie = { id: `tf-${crypto.randomBytes(4).toString('hex')}`, odcinek: z.id, uklad: z.uklad, jezyk: z.jezyk, stan: 'robi', procent: 0, plik: null, powod: null, start: new Date().toISOString() };
        nadaj(`🎬 nagrywam odcinek „${z.id}” (${z.uklad}, ${z.jezyk})`); n.praca = praca(n, wav).then(() => { n.stan = 'gotowe'; n.procent = 100; nadaj(`🎬 odcinek gotowy: ${n.plik}`); }, (e) => { n.stan = 'blad'; n.powod = String(e.message).slice(0, 300); nadaj(`🎬 ⚠️ ${n.powod}`, 'blad'); }); return publicznie(n);
    }
    const publicznie = (n) => { if (!n) return null; const { praca: _p, ...r } = n; return r; };

    /** Otwiera odcinek w grze i czeka, aż stanie na planie. Szkic Stada (`o-…`) gra pobiera z mostu. */
    async function plan(prz, odcinek, jezyk, okno, short = false) {
        const s = await prz.newPage(), bledy = []; s.on('pageerror', (e) => bledy.push(e.message)); await s.setViewport(okno);
        await s.goto(`${cfg.adresMostu}/apki/teoquest/?film=${odcinek}&jezyk=${jezyk}&klatki&nagranie${short ? '&short' : ''}`, { waitUntil: 'load', timeout: 90_000 });
        await s.waitForFunction(() => window.__gra?.film || window.__gra?.bladFilmu || window.__gra?.stan === 'blad', { timeout: 120_000 }).catch(() => { throw new Error(`Gra nie pokazała odcinka. ${bledy[0] ?? 'Zbudowana gra nie zna trybu kinowego?'}`); });
        const film = await s.evaluate(async () => { const f = window.__gra?.film; if (!f) return { blad: String(window.__gra?.bladFilmu ?? 'gra zgłosiła błąd przed pierwszą klatką') }; await document.fonts.ready; await f.graj(); return { trwa: f.film.trwa }; }); if (film.blad) throw new Error(`Gra odrzuciła odcinek: ${film.blad}`); return { s, bledy, film };
    }
    /** 📸 Kilka zdjęć odcinka dla Izby zgód. `chwile` = ułamki długości, rosnąco. */
    async function kadry(odcinek, chwile, pliki, jezyk = 'pl') {
        if (trwa()) throw blad('Jedno nagranie już trwa.', 409); const zaj = cfg.zajete?.(); if (zaj) throw blad(zaj, 409); robiKadry = true; let prz = null;
        try { prz = await cfg.otworz(); const { s, bledy, film } = await plan(prz, odcinek, jezyk, { width: 960, height: 540, deviceScaleFactor: 1 }); let t = 0;
            for (const [i, u] of chwile.entries()) { const cel = film.trwa * u; await s.evaluate(async (ile) => { for (let k = 0; k < ile; k++) { window.__gra.krok(1 / 20); await null; } window.__gra.rysuj(); }, Math.max(1, Math.round((cel - t) * 20))); t = cel; await fs.mkdir(path.dirname(pliki[i]), { recursive: true }); await s.screenshot({ path: pliki[i] }); }
            if (bledy.length) throw new Error(`Gra zgłosiła błąd: ${bledy[0]}`); return { trwa: film.trwa, pliki };
        } finally { robiKadry = false; await prz?.close().catch(() => {}); }
    }

    async function praca(n, wav) {
        const K = path.join(cfg.katalogProdukcji, PROJEKT, 'praca', n.id); await fs.mkdir(K, { recursive: true }); await fs.mkdir(montaz, { recursive: true }); let prz = null, ff = null;
        try {
            prz = await cfg.otworz(); const { s, bledy, film } = await plan(prz, n.odcinek, n.jezyk, UKLADY[n.uklad], n.uklad === 'short');
            const dzwiek = path.join(K, 'dzwiek.wav'); if (!wav) wav = Buffer.from(await s.evaluate(() => window.__gra.film.dzwiek()), 'base64'); if (!czyWav(wav)) throw new Error('Gra nie złożyła dźwięku.'); await fs.writeFile(dzwiek, wav);
            const ile = Math.round(film.trwa * fps), obraz = path.join(K, 'obraz.mp4'); let err = '', padl = null;
            ff = spawn(cfg.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', 'pipe:0', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2:in_range=pc:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-color_range', 'tv', obraz], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
            const koniec = new Promise((ok) => ff.once('close', (kod) => { if (kod) padl ??= `ffmpeg skończył kodem ${kod}: ${err.slice(-200)}`; ok(); })); ff.once('error', (e) => { padl = e.message; }); ff.stdin.on('error', (e) => { padl ??= e.message; }); ff.stderr.on('data', (d) => { err = (err + d).slice(-600); });
            const cdp = await s.createCDPSession();
            for (let i = 0; i < ile; i++) {
                if (padl) throw new Error(padl); await s.evaluate((dt) => { if (dt) window.__gra.krok(dt); window.__gra.rysuj(); }, i ? 1 / fps : 0);
                const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 93 }); if (!ff.stdin.write(Buffer.from(data, 'base64'))) await Promise.race([new Promise((r) => ff.stdin.once('drain', r)), koniec]); n.procent = Math.min(98, Math.floor(((i + 1) / ile) * 98));
            }
            ff.stdin.end(); await koniec; ff = null; if (padl) throw new Error(padl); if (bledy.length) throw new Error(`Gra zgłosiła błąd w trakcie: ${bledy[0]}`);
            const nazwa = `teoquest_${n.odcinek}_${n.uklad}_${n.jezyk}_${n.id.slice(3)}.mp4`, gotowy = path.join(K, nazwa);
            await cfg.uruchom(cfg.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', obraz, '-i', dzwiek, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-t', String(film.trwa), '-movflags', '+faststart', gotowy], { windowsHide: true });
            if (fsSync.statSync(gotowy).size < 20_000) throw new Error('Film wyszedł pusty.'); await fs.rename(gotowy, path.join(montaz, nazwa)); n.plik = n.surowy = nazwa;
            if (cfg.oprawa) { n.procent = 99; const calosc = nazwa.replace(`_${n.uklad}_`, `_${n.uklad}-calosc_`); try { const o = await cfg.oprawa({ film: path.join(montaz, nazwa), wyjscie: path.join(montaz, calosc), jezyk: n.jezyk, bezStartu: n.uklad === 'short' }); if (o) n.plik = calosc; n.uwaga = !o ? 'bez klocków: nie ma pasujących w „Klocki games”' : o.brak.length ? `bez klocka ${o.brak.join(' i ')}` : null; } catch (e) { n.uwaga = `klocki się nie dokleiły: ${String(e.stderr || e.message).slice(-160)}`; } }
        } finally { if (ff) { ff.stdin.destroy(); ff.kill(); } await prz?.close().catch(() => {}); await fs.rm(K, { recursive: true, force: true }).catch(() => {}); }
    }
    return { nagraj, kadry, stan: () => publicznie(nagranie), odcinki, pliki, trwa, montaz };
}
export function zamontujTrasyFilmowTeoQuest(app, F, { surowe }) {
    const odp = (res, p) => p.then((d) => res.json({ success: true, ...d })).catch((e) => res.status(e.status ?? 500).json({ success: false, message: e.message }));
    app.get('/api/teoquest/filmy', (_q, res) => odp(res, Promise.all([F.odcinki(), F.pliki()]).then(([odcinki, pliki]) => ({ odcinki, pliki, nagranie: F.stan() }))));
    app.post('/api/teoquest/filmy/:id/nagraj', surowe, (q, res) => odp(res, F.nagraj({ id: q.params.id, uklad: q.query.uklad, jezyk: q.query.jezyk }, Buffer.isBuffer(q.body) && q.body.length ? q.body : null).then((nagranie) => ({ nagranie }))));
    app.get('/api/teoquest/filmy/plik/:plik', async (q, res) => { if (!(await F.pliki()).includes(q.params.plik)) return res.status(404).json({ success: false, message: 'Nie ma takiego filmu.' }); res.sendFile(path.resolve(F.montaz, q.params.plik), { dotfiles: 'allow' }); });
}
export default { utworzFilmyTeoQuest, zamontujTrasyFilmowTeoQuest };
