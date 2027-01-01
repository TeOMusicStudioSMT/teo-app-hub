/**
 * 🎥✨ LIVE + ANIMACJA (TeO Story, Etap B): zwykłe nagranie z telefonu, a na nim Robot, iskry, dym i komiksowe wstawki.
 *
 * Most robi to, czego nie umie przeglądarka:
 *   1. WEJŚCIE: nagranie ≤ 60 s → stałe 30 kl./s, obrót wpalony w obraz, dźwięk zachowany, kolory BT.709 (HDR z iPhone'a schodzi do SDR).
 *   2. SKŁADANIE: edytor w TeO Story rysuje przezroczystą warstwę klatka po klatce (Three.js + płótno) i przysyła PNG-i paczkami;
 *      ffmpeg kładzie je na nagraniu i zapisuje film w `produkcje/live-animacja/montaz/` (stąd Montażownia i „📺 do publikacji”).
 * Wszystko lokalnie, bez modeli i bez karty graficznej. Oryginał nagrania zostaje nietknięty u Suwerena: tu leży kopia robocza.
 */
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import { randomBytes } from 'crypto';
import { execFile, spawn } from 'child_process';
import { once } from 'events';

export const PROJEKT = 'live-animacja', FPS = 30, MAX_SEKUND = 60, MAX_MB = 600, MAX_BOK = 1920, CISZA_MS = 120_000;
const ID = /^l-[0-9a-f]{8}$/;
const blad = (kod, status, tekst) => Object.assign(new Error(tekst), { kod, status });
const sedno = (e) => String(e ?? '').trim().split('\n').slice(-3).join(' | ').slice(0, 400);
const uruchom = (program, argumenty, ms = 15 * 60_000) => new Promise((ok, zle) => execFile(program, argumenty, { windowsHide: true, timeout: ms, maxBuffer: 32 * 1024 * 1024 }, (e, o, err) => (e ? zle(new Error(sedno(err || e.message))) : ok(String(o) + String(err)))));
export const bezpiecznaNazwa = (x) => String(x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 48).toLowerCase() || 'nagranie';

/** Wymiary po wyrównaniu: obrót już uwzględniony, dłuższy bok ≤ 1920, oba parzyste. Małych nagrań nie powiększamy. */
export function wymiary(szer, wys, maks = MAX_BOK) { const k = Math.min(1, maks / Math.max(szer, wys)), p = (x) => Math.max(2, Math.round(x * k / 2) * 2); return { szer: p(szer), wys: p(wys) }; }

/** Opis nagrania z ffprobe (JSON) → to, czego potrzebujemy. */
export function opisNagrania(d) {
    const v = d?.streams?.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic); if (!v) throw blad('BEZ_OBRAZU', 400, 'W tym pliku nie ma obrazu.');
    const obrot = Math.round(Number(v.side_data_list?.find((x) => x.rotation !== undefined)?.rotation ?? v.tags?.rotate ?? 0)), bokiem = Math.abs(obrot) % 180 === 90;
    return { szer: bokiem ? v.height : v.width, wys: bokiem ? v.width : v.height, sekundy: Number(d.format?.duration ?? v.duration) || 0, dzwiek: d.streams.some((s) => s.codec_type === 'audio'), hdr: ['arib-std-b67', 'smpte2084'].includes(v.color_transfer), obrot };
}

/** ffmpeg: nagranie → robocze wejście 30 kl./s. ffmpeg sam obraca obraz według metadanych. */
export function argumentyWejscia(we, wy, o, { zscale = false } = {}) {
    const { szer, wys } = wymiary(o.szer, o.wys), hdr = o.hdr && zscale ? 'zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=mobius:desat=0,zscale=t=bt709:m=bt709:r=tv,' : '';
    return ['-hide_banner', '-loglevel', 'error', '-y', '-i', we, '-t', String(MAX_SEKUND), '-map', '0:v:0', '-map', '0:a:0?', '-vf', `${hdr}fps=${FPS},scale=${szer}:${wys}:flags=lanczos:out_color_matrix=bt709:out_range=tv,setsar=1,format=yuv420p`,
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-g', '15', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-metadata:s:v', 'rotate=0', '-map_metadata', '-1', '-movflags', '+faststart', wy];
}
/** ffmpeg: nagranie + przezroczyste PNG ze strumienia → gotowy film. */
export const argumentySkladania = (we, wy) => ['-hide_banner', '-loglevel', 'error', '-y', '-i', we, '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(FPS), '-i', 'pipe:0',
    '-filter_complex', '[1:v]scale=out_color_matrix=bt709:out_range=tv,format=yuva420p[n];[0:v][n]overlay=format=yuv420:eof_action=pass,format=yuv420p[v]', '-map', '[v]', '-map', '0:a:0?',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'copy', '-movflags', '+faststart', wy];

/** Ile pełnych obrazów PNG jest w paczce; paczka ucięta w środku obrazu = błąd. */
export function policzPng(b) {
    let i = 0, n = 0; while (i < b.length) { if (b.length - i < 8 || b.readUInt32BE(i) !== 0x89504e47) throw blad('ZLA_PACZKA', 400, 'Paczka klatek jest uszkodzona.'); i += 8; for (;;) { if (i + 12 > b.length) throw blad('ZLA_PACZKA', 400, 'Paczka klatek jest ucięta.'); const d = b.readUInt32BE(i), typ = b.toString('latin1', i + 4, i + 8); i += 12 + d; if (typ === 'IEND') break; } if (i > b.length) throw blad('ZLA_PACZKA', 400, 'Paczka klatek jest ucięta.'); n++; }
    return n;
}

export function utworzLiveAnimacje({ katalog, produkcje, ffmpeg = 'ffmpeg', ffprobe = 'ffprobe', szyna = null, teraz = () => Date.now() }) {
    const kat = (id) => { if (!ID.test(id)) throw blad('ZLE_ID', 400, 'Nieprawidłowy numer nagrania.'); return path.join(katalog, id); }, plik = (id, n) => path.join(kat(id), n);
    let render = null, zscale = null; const wRobocie = new Set();
    const czytaj = async (id) => { let d; try { d = JSON.parse(await fs.readFile(plik(id, 'live.json'), 'utf8')); } catch { throw blad('BRAK', 404, 'Nie ma takiego nagrania.'); } if (d.stan === 'przygotowuje' && !wRobocie.has(id)) { d.stan = 'blad'; d.powod = 'Przygotowanie przerwał restart mostu. Wgraj nagranie jeszcze raz.'; await zapisz(d); } return d; };
    const zapisz = async (d) => { const p = plik(d.id, 'live.json'), t = `${p}.${randomBytes(3).toString('hex')}.tmp`; await fs.writeFile(t, JSON.stringify(d, null, 1), 'utf8'); for (let i = 0; ; i++) { try { await fs.rename(t, p); return d; } catch (e) { if (i > 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e; await new Promise((ok) => setTimeout(ok, 60 * (i + 1))); } } };
    const zbadaj = async (p) => opisNagrania(JSON.parse(await uruchom(ffprobe, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', p], 60_000)));
    const maZscale = async () => (zscale ??= await uruchom(ffmpeg, ['-hide_banner', '-filters'], 30_000).then((x) => / zscale /.test(x) && / tonemap /.test(x), () => false));

    async function przygotuj(d, surowe) {
        try {
            const o = await zbadaj(surowe), z = o.hdr && await maZscale(), uwagi = [];
            if (o.sekundy > MAX_SEKUND + 0.5) uwagi.push(`Nagranie ma ${Math.round(o.sekundy)} s, biorę pierwsze ${MAX_SEKUND} s.`); if (!o.dzwiek) uwagi.push('Nagranie nie ma dźwięku.'); if (o.hdr && !z) uwagi.push('Nagranie jest w HDR, a ten ffmpeg go nie przelicza: kolory mogą być blade.');
            await uruchom(ffmpeg, argumentyWejscia(surowe, plik(d.id, 'wejscie.mp4'), o, { zscale: z })); const w = await zbadaj(plik(d.id, 'wejscie.mp4'));
            await uruchom(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(Math.min(1, w.sekundy / 2)), '-i', plik(d.id, 'wejscie.mp4'), '-frames:v', '1', '-vf', 'scale=480:-2', plik(d.id, 'okladka.jpg')]);
            const klatek = Number((await uruchom(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', plik(d.id, 'wejscie.mp4')])).trim().replace(/\D+$/, ''));
            Object.assign(d, { stan: 'gotowe', szer: w.szer, wys: w.wys, sekundy: klatek / FPS, klatek, fps: FPS, dzwiek: w.dzwiek, uwagi });
        } catch (e) { d.stan = 'blad'; d.powod = e.kod ? e.message : `Nie udało się przygotować nagrania: ${e.message}`; } finally { await fs.rm(surowe, { force: true }).catch(() => {}); await zapisz(d); wRobocie.delete(d.id); }
        return d;
    }
    async function wgraj({ bufor, nazwa }) {
        if (!Buffer.isBuffer(bufor) || bufor.length < 2000) throw blad('PUSTE', 400, 'Nagranie jest puste.'); const id = `l-${randomBytes(4).toString('hex')}`; await fs.mkdir(kat(id), { recursive: true }); const surowe = plik(id, 'surowe.bin'); await fs.writeFile(surowe, bufor);
        const d = { id, nazwa: String(nazwa ?? '').replace(/[\\/<>:"|?*\u0000-\u001f]/g, ' ').trim().slice(0, 80) || 'nagranie', kiedy: new Date(teraz()).toISOString(), stan: 'przygotowuje', powod: null, uwagi: [], plan: null, filmy: [] }; wRobocie.add(id); await zapisz(d); return { d, koniec: przygotuj(structuredClone(d), surowe) };
    }
    const lista = async () => { const n = (await fs.readdir(katalog).catch(() => [])).filter((x) => ID.test(x)), l = []; for (const id of n) { try { const { plan, ...d } = await czytaj(id); l.push({ ...d, elementow: plan?.elementy?.length ?? 0 }); } catch { /* katalog bez opisu */ } } return l.sort((a, b) => b.kiedy.localeCompare(a.kiedy)); };
    const zapiszPlan = async (id, plan) => { const t = JSON.stringify(plan ?? null); if (!plan || typeof plan !== 'object' || Array.isArray(plan) || t.length > 200_000) throw blad('ZLY_PLAN', 400, 'Nieprawidłowy plan animacji.'); const d = await czytaj(id); d.plan = plan; return zapisz(d); };
    const usun = async (id) => { await czytaj(id); if (render?.id === id || wRobocie.has(id)) throw blad('ZAJETE', 409, 'To nagranie jest teraz w robocie.'); const k = path.join(katalog, '_kosz'); await fs.mkdir(k, { recursive: true }); await fs.rename(kat(id), path.join(k, `${id}-${teraz()}`)); };

    // ── składanie: jedno naraz, klatki przychodzą po kolei ──
    const porzuc = async (powod) => { const r = render; if (!r) return; render = null; clearTimeout(r.zegar); r.proc.stdin.destroy(); r.proc.kill('SIGKILL'); await r.koniec.catch(() => {}); await fs.rm(r.robocze, { force: true }).catch(() => {}); return powod; };
    const pilnuj = () => { clearTimeout(render.zegar); render.zegar = setTimeout(() => void porzuc('cisza'), CISZA_MS); render.zegar.unref?.(); };
    async function zacznij(id) {
        const d = await czytaj(id); if (d.stan !== 'gotowe') throw blad('NIEGOTOWE', 409, 'Nagranie nie jest jeszcze gotowe.'); if (render) throw blad('ZAJETE', 409, render.id === id ? 'Ten film już się składa.' : 'Składa się inny film. Poczekaj albo go przerwij.');
        const robocze = plik(id, 'skladanie.mp4'), proc = spawn(ffmpeg, argumentySkladania(plik(id, 'wejscie.mp4'), robocze), { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] }); let err = ''; proc.stderr.on('data', (x) => { err = (err + x).slice(-4000); }); proc.stdin.on('error', () => {});
        const koniec = new Promise((ok, zle) => { proc.on('error', zle); proc.on('close', (k) => (k === 0 ? ok() : zle(new Error(sedno(err) || `ffmpeg zakończył się kodem ${k}`)))); }); koniec.catch(() => {}); render = { id, proc, koniec, robocze, nr: 0, klatek: d.klatek, zegar: null }; pilnuj(); return { klatek: d.klatek, fps: FPS };
    }
    const tenRender = (id) => { kat(id); if (!render || render.id !== id) throw blad('NIE_SKLADA', 409, 'Ten film się teraz nie składa. Zacznij od nowa.'); return render; };
    async function klatki(id, nr, bufor) {
        const r = tenRender(id); if (nr !== r.nr) throw blad('KOLEJNOSC', 409, `Czekam na klatkę ${r.nr}, przyszła ${nr}.`); const n = policzPng(bufor); if (!n || r.nr + n > r.klatek) throw blad('ZA_DUZO', 400, 'Zła liczba klatek w paczce.'); r.nr += n; pilnuj();
        try { if (!r.proc.stdin.write(bufor)) await Promise.race([once(r.proc.stdin, 'drain'), r.koniec]); } catch (e) { await porzuc(); throw blad('FFMPEG', 500, `ffmpeg przerwał składanie: ${e.message}`); } return { nr: r.nr, klatek: r.klatek };
    }
    async function zakoncz(id) {
        const r = tenRender(id); if (r.nr !== r.klatek) throw blad('ZA_MALO', 409, `Brakuje klatek: ${r.nr} z ${r.klatek}.`); clearTimeout(r.zegar); r.proc.stdin.end();
        try { await r.koniec; } catch (e) { await fs.rm(r.robocze, { force: true }).catch(() => {}); throw blad('FFMPEG', 500, `ffmpeg: ${e.message}`); } finally { render = null; }
        const d = await czytaj(id), cel = path.join(produkcje, PROJEKT, 'montaz'); await fs.mkdir(cel, { recursive: true }); let nazwa; for (let v = 1; ; v++) { nazwa = `live_${bezpiecznaNazwa(d.nazwa)}_${id.slice(2)}${v > 1 ? `_v${v}` : ''}.mp4`; if (!fsSync.existsSync(path.join(cel, nazwa))) break; }
        await fs.copyFile(r.robocze, path.join(cel, nazwa)); await fs.rm(r.robocze, { force: true }); d.filmy.push({ plik: nazwa, kiedy: new Date(teraz()).toISOString(), bajtow: (await fs.stat(path.join(cel, nazwa))).size }); await zapisz(d);
        await szyna?.nadaj?.({ agent: 'rezyser', rodzaj: 'praca', tresc: `🎥✨ Film „${d.nazwa}” z naszymi postaciami gotowy: ${nazwa}` })?.catch?.(() => {}); return { film: nazwa, nagranie: d };
    }
    const przerwij = async (id) => { tenRender(id); await porzuc('przerwane'); };
    const sciezka = async (id, co) => { const d = await czytaj(id); if (co === 'wejscie') return plik(id, 'wejscie.mp4'); if (co === 'okladka') return plik(id, 'okladka.jpg'); const f = d.filmy.find((x) => x.plik === co); if (!f) throw blad('BRAK', 404, 'Nie ma takiego filmu.'); return path.join(produkcje, PROJEKT, 'montaz', f.plik); };
    return { wgraj, lista, czytaj, zapiszPlan, usun, zacznij, klatki, zakoncz, przerwij, sciezka, stan: () => ({ sklada: render ? { id: render.id, nr: render.nr, klatek: render.klatek } : null }) };
}

export function zamontujTrasyLive(app, Live, { raw }) {
    const t = (f) => async (req, res) => { try { await f(req, res); } catch (e) { if (!res.headersSent) res.status(e.status ?? 500).json({ success: false, kod: e.kod, error: e.message }); } }, B = '/api/live-animacja';
    app.get(B, t(async (_q, res) => res.json({ success: true, nagrania: await Live.lista(), limity: { sekundy: MAX_SEKUND, mb: MAX_MB, fps: FPS }, ...Live.stan() })));
    app.post(B, raw({ type: () => true, limit: `${MAX_MB}mb` }), t(async (req, res) => { const { d } = await Live.wgraj({ bufor: req.body, nazwa: req.query.nazwa }); res.json({ success: true, nagranie: d }); }));
    app.get(`${B}/:id`, t(async (req, res) => res.json({ success: true, nagranie: await Live.czytaj(req.params.id) })));
    app.put(`${B}/:id/plan`, t(async (req, res) => res.json({ success: true, nagranie: await Live.zapiszPlan(req.params.id, req.body?.plan) })));
    app.delete(`${B}/:id`, t(async (req, res) => { await Live.usun(req.params.id); res.json({ success: true }); }));
    app.post(`${B}/:id/skladaj`, t(async (req, res) => res.json({ success: true, ...(await Live.zacznij(req.params.id)) })));
    app.post(`${B}/:id/klatki`, raw({ type: () => true, limit: '400mb' }), t(async (req, res) => res.json({ success: true, ...(await Live.klatki(req.params.id, Number(req.query.nr), req.body)) })));
    app.post(`${B}/:id/koniec`, t(async (req, res) => res.json({ success: true, ...(await Live.zakoncz(req.params.id)) })));
    app.post(`${B}/:id/przerwij`, t(async (req, res) => { await Live.przerwij(req.params.id); res.json({ success: true }); }));
    app.get(`${B}/:id/plik/:co`, t(async (req, res) => { const p = await Live.sciezka(req.params.id, req.params.co); if (!fsSync.existsSync(p)) throw blad('BRAK', 404, 'Nie ma tego pliku.'); res.sendFile(p); }));
}
