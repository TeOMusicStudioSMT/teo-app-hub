// 🦓🎬 Studio Eskapad AI, R2: komentarz Zebra Studio z events.json + montaż z bloków 16:9 i 9:16.
// Prawdziwy ffmpeg i dysk; atrapy: model (komentarz) i silnik głosu (ton z ffmpeg).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import fsSync from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { Readable } from 'node:stream';
import ffmpegPath from 'ffmpeg-static';
import express from 'express';
import { utworzEskapady } from '../services/Eskapady.js';
import { utworzWypozyczalnie, zamontujTrasyWypozyczalni } from '../services/WypozyczalniaKsiag.js';
import { utworzEskapadyZebry, zamontujTrasyEskapadZebry, argumentyKlocka, OPRAWA_S, momentyBiegu, planMontazu, odczytajKomentarz, liczbyEskapady, sprawdzLiczbyKomentarza, idPlaylisty, tytulOdcinka, numeracjaOdcinka, argumentyBazy, argumentyPelnego, argumentyKadru, filtrKadru } from '../services/EskapadyZebra.js';

const scenariusz = (n = 8) => ({
    wersja: 1,
    bieg: { swiat: 'one-jo-puso', pokoj: 'mini-katedra', nazwaPokoju: 'Mini Katedra', silnik: 'lokalny', model: 'gemma4:e4b', cialo: 'ziemiak', jezyk: 'pl', start: '2026-12-16T13:00:00.000Z' },
    zdarzenia: [
        { t: 0, typ: 'start' },
        ...Array.from({ length: n }, (_, i) => [
            { t: 400 + i * 700, typ: 'ruch', krok: i + 1, ruch: `podejdź: obiekt ${i + 1}`, mysl: i === 2 ? 'Zobaczę, co mówi ołtarz.' : '' },
            { t: 700 + i * 700, typ: 'wynik', krok: i + 1, ok: i !== 4, postep: i === 2, tekst: i === 4 ? 'Nie ma tu przejścia.' : 'Podchodzisz.' },
        ]).flat(),
        { t: 6000, typ: 'wyjscie', tekst: 'Drzwi do Sali Portalu' },
    ],
    wynik: { powod: 'wyjscie', kroki: n, odkrycia: 1, dlugoscMs: 6000, opis: 'Towarzysz wyszedł drzwiami.' },
});

/** Odpowiedź „modelu” z poprawnymi etykietami; `zlaLiczba` w pierwszej próbie = liczba spoza faktów. */
function atrapaModelu({ zlaLiczba = false } = {}) {
    const wolania = [];
    return {
        wolania,
        chat: async (model, system, user) => {
            wolania.push({ model, system, user });
            const n = (system.match(/^MOMENT \d+:/gm) ?? []).length;
            const pierwsze = wolania.length === 1;
            return { tekst: ['INTRO: Witajcie w Mini Katedrze, gra Ziemiak.', ...Array.from({ length: n }, (_, i) => `MOMENT ${i + 1}: ${zlaLiczba && pierwsze && i === 0 ? 'To już 999 rekord!' : `Krok ${i + 1}, idzie śmiało.`}`), 'OUTRO: I wychodzi drzwiami.'].join('\n') };
        },
    };
}

const atrapaGlosu = (kat) => async ({ tekst }) => {
    const p = path.join(kat, `ton-${Math.random().toString(16).slice(2)}.wav`);
    execFileSync(ffmpegPath, ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=440:duration=${Math.min(2, 0.6 + tekst.length / 60).toFixed(2)}`, '-ar', '48000', p]);
    return { audio: await fs.readFile(p), ext: 'wav' };
};

async function gotowaEskapada(katalog, { sekundyWideo = 6 } = {}) {
    const E = utworzEskapady({ katalog });
    const p = await E.zaloz({ swiat: 'one-jo-puso', pokoj: 'mini-katedra', nazwaPokoju: 'Mini Katedra', silnik: 'lokalny', model: 'gemma4:e4b', cialo: 'ziemiak' });
    const webm = path.join(katalog, 'nagr.webm');
    execFileSync(ffmpegPath, ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=s=320x240:r=30:d=${sekundyWideo}`, '-c:v', 'libvpx', '-b:v', '300k', webm]);
    await E.nagranie(p.id, Readable.from([await fs.readFile(webm)]), { typ: 'video/webm;codecs=vp8' });
    await E.zdarzenia(p.id, scenariusz());
    return { E, id: p.id };
}

const probuj = (plik) => {
    let err = '';
    try { execFileSync(ffmpegPath, ['-hide_banner', '-i', plik], { stdio: 'pipe' }); } catch (e) { err = String(e.stderr); }
    const d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(err);
    const w = /Video:.*?(\d{3,4})x(\d{3,4})/.exec(err);
    return { sekundy: d ? +d[1] * 3600 + +d[2] * 60 + parseFloat(d[3]) : null, szer: w ? +w[1] : null, wys: w ? +w[2] : null, audio: /Audio:/.test(err) };
};

test('momenty: ruch spięty z wynikiem, ≤ 8, postęp i porażka zostają, kolejność po czasie', () => {
    const m = momentyBiegu(scenariusz(12));
    assert.equal(m.length, 8);
    assert.ok(m.some((x) => x.postep && x.mysl === 'Zobaczę, co mówi ołtarz.'), 'moment z postępem i myślą');
    assert.ok(m.some((x) => x.ok === false && x.wynik === 'Nie ma tu przejścia.'), 'porażka zostaje');
    assert.deepEqual(m.map((x) => x.t), [...m.map((x) => x.t)].sort((a, b) => a - b));
    assert.equal(m[0].krok, 1); assert.equal(m.at(-1).krok, 12);
});

test('montaż z bloków: martwy czas wypada, głosy się nie nakładają, koniec nagrania = stopklatka', () => {
    const k = [{ nr: 1, typ: 'intro', kto: 'zebra', tekst: 'a', kotwica: 0, d: 2 }, { nr: 2, typ: 'moment', kto: 'lew', tekst: 'b', kotwica: 30, d: 3 },
        { nr: 3, typ: 'moment', kto: 'zebra', tekst: 'c', kotwica: 31, d: 2 }, { nr: 4, typ: 'outro', kto: 'zebra', tekst: 'd', kotwica: 40, d: 4 }];
    const p = planMontazu(k, 40);
    assert.equal(p.segmenty.length, 2, 'cięcie między intro a akcją');
    assert.ok(p.dlugosc < 20, `40 s nagrania → ${p.dlugosc} s filmu`);
    for (let i = 1; i < p.kwestie.length; i++) assert.ok(p.kwestie[i].od >= p.kwestie[i - 1].do, 'głos nie wchodzi na poprzedni');
    assert.equal(p.segmenty.at(-1).do, 40);
    assert.ok(p.segmenty.at(-1).zamrozenie > 0, 'outro dłuższe niż reszta nagrania');
    const suma = p.segmenty.reduce((s, x) => s + (x.do - x.od) + x.zamrozenie, 0);
    assert.ok(Math.abs(suma - p.dlugosc) < 0.01, 'obraz = długość filmu');
});

test('komentarz: etykiety albo imiona, braki i liczby spoza faktów odrzucone', () => {
    assert.deepEqual(odczytajKomentarz('INTRO: a\nMOMENT 1: b\nciąg dalszy\nOUTRO: c', 1), { intro: 'a', momenty: ['b ciąg dalszy'], outro: 'c' });
    assert.deepEqual(odczytajKomentarz('Gol Donna: a\nZlat Kadabra: b\nGol Donna: c', 1, ['Gol Donna', 'Zlat Kadabra']).momenty, ['b']);
    assert.throws(() => odczytajKomentarz('INTRO: a\nOUTRO: c', 2), /MOMENT 1, MOMENT 2/);
    const ev = scenariusz(3);
    const m = momentyBiegu(ev);
    const ok = liczbyEskapady(ev, m);
    assert.equal(sprawdzLiczbyKomentarza({ intro: 'Model gemma4 i 3 kroki w 6 sekund.', momenty: ['krok 2'], outro: 'x' }, ok), null);
    assert.match(sprawdzLiczbyKomentarza({ intro: 'To 77 rekord.', momenty: ['x'], outro: 'x' }, ok), /INTRO \(77\)/);
});

test('cała droga: zlecenie → komentarz (poprawka liczby) → głosy → filmy 16:9 i 9:16 w katalogu montaży; trasy', async () => {
    const katalog = await fs.mkdtemp(path.join(os.tmpdir(), 'eskapady-zebra-'));
    try {
        const { E, id } = await gotowaEskapada(katalog);
        const model = atrapaModelu({ zlaLiczba: true });
        const wiesci = [];
        const montaze = path.join(katalog, 'montaz');
        const Z = utworzEskapadyZebry({ eskapady: E, katalogMontazy: async () => montaze, chat: model.chat, modelDla: async (k) => `model-${k}`,
            mow: atrapaGlosu(katalog), ffmpeg: ffmpegPath, katalogKlockow: path.join(katalog, 'brak-klockow'), szyna: { nadaj: async (x) => { wiesci.push(x); } } });
        const app = express(); app.use(express.json());
        zamontujTrasyEskapadZebry(app, Z);
        const serwer = await new Promise((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
        const adres = `http://127.0.0.1:${serwer.address().port}`;
        try {
            const r = await (await fetch(`${adres}/api/eskapady-zebra/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ narrator: 'zebra', wspolprowadzacy: ['lew', 'zebra', 'xx'] }) })).json();
            assert.equal(r.success, true, r.message);
            assert.deepEqual(r.paczka.zebra.wspolprowadzacy, ['lew']);
            assert.equal((await (await fetch(`${adres}/api/eskapady-zebra/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json()).success, false, 'druga praca naraz odmówiona');
            await Z.czekaj();
            const p = await E.paczka(id);
            assert.equal(p.zebra.stan, 'gotowe', p.zebra.powod);
            assert.equal(model.wolania.length, 2, 'pierwszy komentarz miał 999 — jedna poprawka');
            assert.match(model.wolania[1].user, /999/);
            assert.equal(model.wolania[0].model, 'model-zebra');
            assert.equal(p.zebra.glosow, p.zebra.momenty.length + 2);
            assert.equal(p.zebra.uwaga, null);
            assert.deepEqual(p.kolejka, { zebra: 'gotowe', montaz: 'gotowe', impresariat: 'czeka' });
            assert.equal(p.zebra.os.find((k) => k.typ === 'moment').kto, 'zebra', 'moment 1 → prowadzący');
            assert.equal(p.zebra.os.filter((k) => k.typ === 'moment')[1].kto, 'lew', 'moment 2 → współprowadzący');
            for (const [f, szer, wys] of [['poziomy', 1920, 1080], ['pionowy', 1080, 1920]]) {
                const film = p.zebra.filmy[f];
                assert.equal(path.dirname(film.plik), montaze);
                assert.match(film.nazwa, new RegExp(`^eskapada_mini-katedra_zebra\\+lew_${f === 'poziomy' ? '16x9' : '9x16'}_pl_[0-9a-f]{6}\\.mp4$`));
                const o = probuj(film.plik);
                assert.deepEqual([o.szer, o.wys, o.audio], [szer, wys, true]);
                const zOprawa = p.zebra.plan.sekundy + OPRAWA_S.start + OPRAWA_S.end;
                assert.ok(Math.abs(o.sekundy - zOprawa) < 0.4, `${f}: ${o.sekundy} s vs plan ${p.zebra.plan.sekundy} s + oprawa`);
                assert.deepEqual(film.oprawa, { start: 'generowany', end: 'generowany' });
                assert.ok(Math.abs(film.sekundy - zOprawa) < 0.2);
                const pobrane = await fetch(`${adres}/api/eskapady-zebra/${id}/film/${f}`);
                assert.equal(pobrane.status, 200);
                assert.equal((await pobrane.arrayBuffer()).byteLength, (await fs.stat(film.plik)).size, 'plik bajt w bajt');
            }
            assert.equal((await fetch(`${adres}/api/eskapady-zebra/${id}/film/zly`)).status, 404);
            assert.equal(wiesci.length, 1);

            // ✎ poprawka Suwerena: tylko głosy i montaż, bez modelu
            const r2 = await (await fetch(`${adres}/api/eskapady-zebra/${id}/komentarz`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ intro: 'Moje słowo: 12345 i już.' }) })).json();
            assert.equal(r2.success, true, r2.message);
            await Z.czekaj();
            const p2 = await E.paczka(id);
            assert.equal(p2.zebra.stan, 'gotowe', p2.zebra.powod);
            assert.equal(p2.zebra.komentarz.intro, 'Moje słowo: 12345 i już.');
            assert.equal(model.wolania.length, 2, 'poprawka nie woła modelu');
            const lista = await (await fetch(`${adres}/api/eskapady-zebra`)).json();
            assert.deepEqual(lista.prowadzacy.map((x) => x.id), ['zebra', 'lew', 'lampart']);
        } finally { serwer.closeAllConnections(); serwer.close(); }
    } finally { await fs.rm(katalog, { recursive: true, force: true }); }
});

test('bez silnika głosu: film z napisami i uczciwa uwaga; eskapada niegotowa = odmowa; zły prowadzący = odmowa', async () => {
    const katalog = await fs.mkdtemp(path.join(os.tmpdir(), 'eskapady-zebra2-'));
    try {
        const { E, id } = await gotowaEskapada(katalog);
        // klocek wstępu Suwerena: inny rozmiar, bez dźwięku → wyrównany; końca brak → generowany
        const klocki = path.join(katalog, 'klocki');
        await fs.mkdir(path.join(klocki, 'Klocki do RooM', 'Start'), { recursive: true });
        execFileSync(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=640x360:r=25:d=1.5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
            path.join(klocki, 'Klocki do RooM', 'Start', 'wstep.mp4')]);
        const Z = utworzEskapadyZebry({ eskapady: E, katalogMontazy: async () => path.join(katalog, 'm'), chat: atrapaModelu().chat, ffmpeg: ffmpegPath, katalogKlockow: klocki });
        await assert.rejects(Z.zlec(id, { narrator: 'pilkarka' }), /Prowadzący/);
        const surowa = await E.zaloz({ pokoj: 'karczma' });
        await assert.rejects(Z.zlec(surowa.id), /nie jest gotowa/);
        await Z.zlec(id, { jezyk: 'en' });
        await Z.czekaj();
        const p = await E.paczka(id);
        assert.equal(p.zebra.stan, 'gotowe', p.zebra.powod);
        assert.equal(p.zebra.glosow, 0);
        assert.match(p.zebra.uwaga, /same napisy/);
        assert.match(p.zebra.filmy.pionowy.nazwa, /_9x16_en_/);
        assert.equal(probuj(p.zebra.filmy.pionowy.plik).audio, true, 'cisza jako ścieżka audio');
        assert.deepEqual(p.zebra.filmy.pionowy.oprawa, { start: ['wstep.mp4'], end: 'generowany' });
        const o = probuj(p.zebra.filmy.pionowy.plik);
        assert.deepEqual([o.szer, o.wys], [1080, 1920]);
        assert.ok(Math.abs(o.sekundy - (p.zebra.plan.sekundy + 1.5 + OPRAWA_S.end)) < 0.4, `${o.sekundy}`);
    } finally { await fs.rm(katalog, { recursive: true, force: true }); }
});

test('duch: robi bez pracy w pamięci (restart mostu) = błąd z powodem', async () => {
    const katalog = await fs.mkdtemp(path.join(os.tmpdir(), 'eskapady-zebra3-'));
    try {
        const { E, id } = await gotowaEskapada(katalog);
        await E.zmien(id, (q) => { q.zebra = { stan: 'robi', etap: 'glosy' }; });
        const Z = utworzEskapadyZebry({ eskapady: E, katalogMontazy: async () => katalog, ffmpeg: ffmpegPath });
        const p = await Z.paczka(id);
        assert.equal(p.zebra.stan, 'blad');
        assert.match(p.zebra.powod, /restartowany/);
    } finally { await fs.rm(katalog, { recursive: true, force: true }); }
});

test('kadr zmienia rozmiar w trakcie nagrania (Winter Nave): baza i pełne mają stały kadr, bez rozmiaru — błąd jak dawniej', async () => {
    const kat = await fs.mkdtemp(path.join(os.tmpdir(), 'esk-kadr-'));
    try {
        const czesc = (s, n) => { const p = path.join(kat, n); execFileSync(ffmpegPath, ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=s=${s}:r=30:d=1.5`, '-c:v', 'libvpx', '-b:v', '200k', p]); return p; };
        const lista = path.join(kat, 'lista.txt');
        await fs.writeFile(lista, [czesc('320x240', 'a.webm'), czesc('161x120', 'b.webm'), czesc('320x180', 'c.webm')].map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'));
        const webm = path.join(kat, 'nagranie.webm');
        execFileSync(ffmpegPath, ['-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lista, '-c', 'copy', webm]);
        const plan = { segmenty: [{ od: 1, do: 2, zamrozenie: 0 }, { od: 2.5, do: 4.2, zamrozenie: 0.5 }], dlugosc: 3.2 };
        assert.throws(() => execFileSync(ffmpegPath, argumentyBazy({ wejscie: webm, plan, wyjscie: path.join(kat, 'zla.mp4') }), { stdio: 'pipe' }), 'bez rozmiaru concat pada — test odtwarza błąd');
        assert.equal(filtrKadru(null), 'scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1');
        assert.match(filtrKadru({ szer: 967, wys: 760 }), /scale=968:760:force_original_aspect_ratio=decrease,pad=968:760/);
        const rozmiar = { szer: 320, wys: 240 };
        // ⚠️ cięcia idą po WYRÓWNANYM nagraniu (jeden kadr, 30 kl/s) — na surowym długi bieg wisiał, a `-reinit_filter 0` dawał zielony pas
        const kadr = path.join(kat, 'kadr.mp4');
        execFileSync(ffmpegPath, argumentyKadru({ wejscie: webm, wyjscie: kadr, rozmiar }), { stdio: 'pipe', timeout: 60000 });
        assert.deepEqual([probuj(kadr).szer, probuj(kadr).wys], [320, 240]);
        const arg = argumentyBazy({ wejscie: kadr, plan, wyjscie: path.join(kat, 'baza.mp4'), rozmiar });
        assert.ok(!arg.includes('-reinit_filter'));
        execFileSync(ffmpegPath, arg, { stdio: 'pipe', timeout: 60000 });
        const b = probuj(path.join(kat, 'baza.mp4'));
        assert.deepEqual([b.szer, b.wys], [320, 240]);
        assert.ok(Math.abs(b.sekundy - 3.2) < 0.15, `baza ${b.sekundy} s`);
        execFileSync(ffmpegPath, argumentyPelnego({ wejscie: webm, dlugoscS: 4.5, wyjscie: path.join(kat, 'pelne.mp4'), rozmiar }), { stdio: 'pipe' });
        const c = probuj(path.join(kat, 'pelne.mp4'));
        assert.deepEqual([c.szer, c.wys], [320, 240]);
    } finally { await fs.rm(kat, { recursive: true, force: true }); }
});

test('nagranie krótsze niż bieg z gry (MediaRecorder kończy 0,15–0,6 s wcześniej): stopklatka końca zostaje, obraz = dźwięk', async () => {
    const katalog = await fs.mkdtemp(path.join(os.tmpdir(), 'eskapady-zebra-krotkie-'));
    try {
        const { E, id } = await gotowaEskapada(katalog, { sekundyWideo: 5.4 });
        const Z = utworzEskapadyZebry({ eskapady: E, katalogMontazy: async () => path.join(katalog, 'montaz'), chat: atrapaModelu().chat, modelDla: async () => 'm',
            mow: atrapaGlosu(katalog), ffmpeg: ffmpegPath, katalogKlockow: path.join(katalog, 'brak-klockow') });
        await Z.zlec(id, { narrator: 'zebra' });
        await Z.czekaj();
        const p = await E.paczka(id);
        assert.equal(p.zebra.stan, 'gotowe', p.zebra.powod);
        const baza = path.join(E.plik(id, 'praca'), 'montaz', 'baza.mp4');
        // długość ścieżki z ostatniego pakietu (ffmpeg -c copy; bez ffprobe)
        const dl = (typ) => { const r = spawnSync(ffmpegPath, ['-hide_banner', '-i', baza, '-map', `0:${typ}`, '-c', 'copy', '-f', 'null', '-']);
            const t = [...String(r.stderr).matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)].at(-1); return t ? +t[1] * 3600 + +t[2] * 60 + parseFloat(t[3]) : NaN; };
        const v = dl('v'), a = dl('a');
        assert.ok(Math.abs(v - a) < 0.2, `obraz ${v} s, dźwięk ${a} s — stopklatka outro zgubiona`);
    } finally { await fs.rm(katalog, { recursive: true, force: true }); }
});

test('nagranie o zmiennej liczbie klatek (koniec Zimowej Nawy: klatka co 80 ms): krótki blok stopklatki nie wychodzi pusty', () => {
    const kat = fsSync.mkdtempSync(path.join(os.tmpdir(), 'esk-vfr-'));
    try {
        const webm = path.join(kat, 'n.webm');
        // 10 kl/s = klatka co 100 ms; okno 2,92–2,97 s nie zawiera żadnej klatki
        execFileSync(ffmpegPath, ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=320x240:r=10:d=3', '-c:v', 'libvpx', '-b:v', '200k', webm]);
        const plan = { segmenty: [{ od: 0.4, do: 1.4, zamrozenie: 0 }, { od: 2.92, do: 2.97, zamrozenie: 2 }], dlugosc: 3.05 };
        const wy = path.join(kat, 'b.mp4');
        execFileSync(ffmpegPath, argumentyBazy({ wejscie: webm, plan, wyjscie: wy, rozmiar: { szer: 320, wys: 240 } }), { stdio: 'pipe', timeout: 60000 });
        const r = spawnSync(ffmpegPath, ['-hide_banner', '-i', wy, '-map', '0:v', '-c', 'copy', '-f', 'null', '-']);
        const t = [...String(r.stderr).matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)].at(-1);
        const v = +t[1] * 3600 + +t[2] * 60 + parseFloat(t[3]);
        assert.ok(Math.abs(v - 3.05) < 0.15, `obraz ${v} s zamiast 3,05 s — blok stopklatki zgubiony`);
    } finally { fsSync.rmSync(kat, { recursive: true, force: true }); }
});

test('klocek oprawy: rozmiar formatu, czas, cisza, złe wejście = odmowa', () => {
    const a = argumentyKlocka({ format: 'pionowy', rodzaj: 'end', linie: [{ plik: 'a.txt', rola: 'pokoj' }], czcionka: 'c.ttf', wyjscie: 'k.mp4' });
    assert.ok(a.some((x) => x.includes('s=1080x1920') && x.includes(`d=${OPRAWA_S.end}`)));
    assert.ok(a.includes('anullsrc=channel_layout=stereo:sample_rate=48000'));
    assert.ok(a.find((x) => x.includes('drawtext')).includes('textfile=a.txt'));
    assert.throws(() => argumentyKlocka({ format: 'kwadrat', rodzaj: 'start', wyjscie: 'k.mp4' }), /format/);
    assert.throws(() => argumentyKlocka({ format: 'poziomy', rodzaj: 'srodek', wyjscie: 'k.mp4' }), /klocek/);
});

test('pełne nagranie (K2b): cały bieg 16:9 z oprawą → publikacja stada z faktów → etap z Izby; duch; trasy', async () => {
    const katalog = await fs.mkdtemp(path.join(os.tmpdir(), 'eskapady-zebra4-'));
    try {
        const { E, id } = await gotowaEskapada(katalog);
        const montaze = path.join(katalog, 'montaz');
        const zgloszone = [];
        const publikacje = new Map();
        const Z = utworzEskapadyZebry({ eskapady: E, katalogMontazy: async () => montaze, ffmpeg: ffmpegPath, katalogKlockow: path.join(katalog, 'brak'),
            publikuj: async (z) => { zgloszone.push(z); const p = { id: 'yt_test1', etap: 'do_akceptacji', tytul: 'Eskapada w Mini Katedrze' }; publikacje.set(p.id, p); return p; },
            stanPublikacji: async (pid) => publikacje.get(pid) ?? null });
        await assert.rejects(Z.doYouTube(id), /Najpierw zrób pełne nagranie/);
        const app = express(); app.use(express.json());
        zamontujTrasyEskapadZebry(app, Z);
        const serwer = await new Promise((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
        const adres = `http://127.0.0.1:${serwer.address().port}`;
        try {
            const r = await (await fetch(`${adres}/api/eskapady-zebra/${id}/pelne`, { method: 'POST' })).json();
            assert.equal(r.success, true, r.message);
            assert.equal(r.paczka.pelne.stan, 'robi');
            await Z.czekaj();
            const p = await E.paczka(id);
            assert.equal(p.pelne.stan, 'gotowe', p.pelne.powod);
            assert.equal(path.dirname(p.pelne.plik), montaze);
            assert.match(p.pelne.nazwa, /^eskapada_mini-katedra_pelne_16x9_pl_[0-9a-f]{6}\.mp4$/);
            assert.equal(p.pelne.dzwiekGry, false, 'nagranie testowe nie ma dźwięku — uczciwie zapisane');
            assert.deepEqual(p.pelne.oprawa, { start: 'generowany', end: 'generowany' });
            const o = probuj(p.pelne.plik);
            assert.deepEqual([o.szer, o.wys, o.audio], [1920, 1080, true]);
            assert.ok(Math.abs(o.sekundy - (6 + OPRAWA_S.start + OPRAWA_S.end)) < 0.4, `${o.sekundy} s`);
            const film = await fetch(`${adres}/api/eskapady-zebra/${id}/pelne/film`);
            assert.equal(film.status, 200);
            assert.equal((await film.arrayBuffer()).byteLength, (await fs.stat(p.pelne.plik)).size);

            const y = await (await fetch(`${adres}/api/eskapady-zebra/${id}/pelne/youtube`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
            assert.equal(y.success, true, y.message);
            assert.equal(zgloszone.length, 1);
            assert.equal(zgloszone[0].plik, p.pelne.plik);
            assert.deepEqual(zgloszone[0].zrodlo, { projekt: 'eskapady-ai', eskapadaId: id, rodzaj: 'pelne' });
            assert.match(zgloszone[0].kontekst, /Pokój: Mini Katedra/);
            assert.match(zgloszone[0].kontekst, /kroków 8 · odkryć 1/);
            assert.equal(y.paczka.pelne.publikacja.etap, 'do_akceptacji');
            publikacje.get('yt_test1').etap = 'opublikowana';
            publikacje.get('yt_test1').url = 'https://youtu.be/abc';
            const lista = await (await fetch(`${adres}/api/eskapady-zebra`)).json();
            const z = lista.eskapady.find((x) => x.id === id);
            assert.equal(z.pelne.publikacja.etap, 'opublikowana', 'etap świeży z publikacji');
            assert.equal(z.pelne.publikacja.url, 'https://youtu.be/abc');
        } finally { serwer.closeAllConnections(); serwer.close(); }

        await E.zmien(id, (q) => { q.pelne = { stan: 'robi' }; });
        const duch = await Z.paczka(id);
        assert.equal(duch.pelne.stan, 'blad');
        assert.match(duch.pelne.powod, /restartowany/);
        const bez = utworzEskapadyZebry({ eskapady: E, katalogMontazy: async () => montaze, ffmpeg: ffmpegPath });
        await assert.rejects(bez.doYouTube(id), /publikacji YouTube/);
    } finally { await fs.rm(katalog, { recursive: true, force: true }); }
});

test('teostory (K2c): eskapada w Wypożyczalni — kadry, Sala Kinowa za wypożyczeniem, zwiastun za darmo', async () => {
    const katalog = await fs.mkdtemp(path.join(os.tmpdir(), 'eskapady-zebra5-'));
    try {
        const { E, id } = await gotowaEskapada(katalog);
        const W = utworzWypozyczalnie({ katalog: path.join(katalog, 'teostory') });
        const pub = { id: 'yt_k2c', etap: 'do_akceptacji', tytul: 'Pełna eskapada' };
        const Z = utworzEskapadyZebry({ eskapady: E, katalogMontazy: async () => path.join(katalog, 'm'), chat: atrapaModelu().chat, ffmpeg: ffmpegPath, mow: atrapaGlosu(katalog),
            katalogKlockow: path.join(katalog, 'brak'), wypozyczalnia: W, publikuj: async () => pub, stanPublikacji: async () => pub });
        await Z.zlec(id, {});
        await Z.czekaj();
        await assert.rejects(Z.naTeostory(id), /nie jest jeszcze na YouTube/);
        await Z.pelne(id);
        await Z.czekaj();
        await Z.doYouTube(id);
        await assert.rejects(Z.naTeostory(id), /nie jest jeszcze na YouTube/, 'link dopiero po wysyłce');
        Object.assign(pub, { etap: 'opublikowana', url: 'https://youtu.be/AbCdEfGh123' });
        const p = await Z.naTeostory(id);
        assert.equal(p.teostory.id, 'eskapada-mini-katedra-' + id.slice(-6));
        assert.equal(p.teostory.cenaEur, 0.99);
        assert.equal(p.teostory.kadrow, p.zebra.momenty.length + 2, 'kadr na każdą stronę');
        const wpis = (await W.katalogPubliczny()).find((k) => k.id === p.teostory.id);
        assert.equal(wpis.rodzaj, 'eskapada');
        assert.equal(wpis.zwiastun, true);
        assert.equal(wpis.tier, 'rental_48h');
        assert.match(wpis.tytul, /Eskapada AI · Mini Katedra/);
        const ksiega = await W.ksiegaPelna(p.teostory.id);
        const b = ksiega.ksiega ?? ksiega;
        assert.equal(b.opodysk.film.youtube, 'https://youtu.be/AbCdEfGh123');
        assert.equal(b.pages.length, p.zebra.momenty.length + 2);
        assert.ok(b.pages.every((s) => /^\/wizytowka\/teostory\/.+\/obraz\/obraz-\d+\.jpg$/.test(s.imageUrl)), 'kadry przeniesione do plików');
        // 🎙️ głos z montażu i prowadzący każdej strony
        assert.equal(p.teostory.glosow, b.pages.length, 'każda strona z nagraniem Shorta');
        assert.ok(b.pages.every((s) => /^\/wizytowka\/teostory\/.+\/audio\/audio-\d+\.mp3$/.test(s.audioUrl)), 'mp3 w Wypożyczalni');
        assert.ok(b.pages.every((s) => s.speaker && s.speakerLabel), 'mówca na każdej stronie');
        assert.equal(b.pages[0].speaker, p.zebra.narrator);
        assert.deepEqual(b.characters.map((c) => c.id), [...new Set(b.pages.map((s) => s.speaker))]);
        assert.ok(b.characters.filter((c) => ['zebra', 'lew', 'lampart', 'byk'].includes(c.id)).every((c) => /^\/wizytowka\/teostory\/.+\/obraz\//.test(c.avatarCutoutUrl)), 'portret prowadzącego jako plik księgi');
        assert.ok(b.characters.some((c) => c.avatarCutoutUrl), 'co najmniej jeden portret');
        // 🎞️ nakładka Sali Kinowej: myśli, karty, komentarz — czasy filmu (wstęp oprawy 2,5 s)
        assert.deepEqual(b.opodysk.gra, { swiat: 'one-jo-puso', pokoj: 'mini-katedra', tryb: 'ksiega-solo', cialo: 'ziemiak' });   // 🧍 czytelnik gra ciałem Towarzysza z biegu
        const nk = b.opodysk.nakladka;
        assert.equal(nk.przesuniecie, 2.5);
        assert.deepEqual(nk.mysli.map((m) => m.tekst), ['Zobaczę, co mówi ołtarz.']);
        assert.equal(nk.mysli[0].t, 2.5 + 1.8);
        assert.equal(nk.karty.length, 8);
        assert.equal(nk.karty.find((k) => !k.ok).tekst, 'Nie ma tu przejścia.');
        assert.equal(nk.komentarz.length, b.pages.length);
        assert.equal(nk.komentarz[0].t, 2.5);
        assert.ok(nk.komentarz.every((k) => k.imie && k.tekst));

        const app = express(); app.use(express.json());
        zamontujTrasyWypozyczalni(app, W);
        const serwer = await new Promise((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
        const adres = `http://127.0.0.1:${serwer.address().port}`;
        try {
            const zw = await fetch(`${adres}/wizytowka/teostory/${p.teostory.id}/media/zwiastun.mp4`);
            assert.equal(zw.status, 200, 'zwiastun bez płatności');
            assert.equal((await zw.arrayBuffer()).byteLength, (await fs.stat(p.zebra.filmy.pionowy.plik)).size);
            assert.equal((await fetch(`${adres}/wizytowka/teostory/${p.teostory.id}/czytaj`)).status, 402, 'pełny bieg za wypożyczeniem');
            await W.wycofaj(p.teostory.id);
            assert.equal((await fetch(`${adres}/wizytowka/teostory/${p.teostory.id}/media/zwiastun.mp4`)).status, 404, 'wycofana = bez zwiastuna');
        } finally { serwer.closeAllConnections(); serwer.close(); }
    } finally { await fs.rm(katalog, { recursive: true, force: true }); }
});

test('seria na YouTube: playlista, numer odcinka, podejście i tytuł z faktów', async () => {
    const pelne = 'PL' + 'a'.repeat(32), stare = 'PL' + 'B'.repeat(16);
    assert.equal(idPlaylisty(`https://www.youtube.com/playlist?list=${pelne}`), pelne);
    assert.equal(idPlaylisty(stare), stare);
    assert.equal(idPlaylisty('https://youtube.com/playlist?list=PLZgRu8G1cgPs&si=S6mZKA09o6wTphbj'), 'PLZgRu8G1cgPs', 'krótkie ID z linku „Udostępnij”');
    assert.equal(idPlaylisty('PLabc'), null, 'za krótkie = odmowa');
    assert.equal(idPlaylisty('https://www.youtube.com/watch?v=abc'), null);
    assert.equal(tytulOdcinka({ nr: 1, pokoj: 'Karczma Latarników', model: 'gemma4:e4b', podejscie: 2 }), 'Eskapada AI #1 · Karczma Latarników · gemma4:e4b · podejście 2');
    assert.match(tytulOdcinka({ nr: 3, pokoj: 'Tavern', model: 'm', podejscie: 1, jezyk: 'en' }), /^AI Escapade #3 · Tavern · m · attempt 1$/);
    const w = [
        { id: 'esk-20261216-200732-karczma-aaaaaa', pokoj: 'karczma', model: 'gemma4:e4b' },
        { id: 'esk-20261216-201358-karczma-bbbbbb', pokoj: 'karczma', model: 'gemma4:e4b', odcinek: 1 },
        { id: 'esk-20261216-202000-karczma-cccccc', pokoj: 'karczma', model: 'gemma4:12B' },
        { id: 'esk-20261216-203000-karczma-dddddd', pokoj: 'karczma', model: 'gemma4:e4b' },
    ];
    assert.deepEqual(numeracjaOdcinka(w[3], w), { nr: 2, podejscie: 3 }, 'następny numer serii, trzecie podejście e4b do karczmy');
    assert.deepEqual(numeracjaOdcinka(w[2], w), { nr: 2, podejscie: 1 }, 'inny model = własne podejścia');
    assert.deepEqual(numeracjaOdcinka(w[1], w), { nr: 1, podejscie: 2 }, 'nadany numer zostaje');
    // 🌍 seria EN liczy się od 1 i ma własne podejścia (polskie odcinki jej nie podbijają)
    const en = { id: 'esk-20261219-100000-karczma-eeeeee', pokoj: 'karczma', model: 'gemma4:e4b', jezyk: 'en', pelne: { jezyk: 'en' } };
    assert.deepEqual(numeracjaOdcinka(en, [...w, en]), { nr: 1, podejscie: 1 });
    assert.deepEqual(numeracjaOdcinka(w[3], [...w, { ...en, odcinek: 7 }]), { nr: 2, podejscie: 3 }, 'EN #7 nie przesuwa polskiej serii');
    const katalog = await fs.mkdtemp(path.join(os.tmpdir(), 'eskapady-zebra6-'));
    try {
        const Z = utworzEskapadyZebry({ eskapady: utworzEskapady({ katalog }), katalogMontazy: async () => katalog, chat: atrapaModelu().chat, ffmpeg: ffmpegPath });
        assert.deepEqual(await Z.ustawienia(), { playlista: null, playlistaEn: null, playlistaOgolna: null });
        await assert.rejects(Z.ustaw({ playlista: 'https://www.youtube.com/watch?v=abc' }), /playlistę YouTube/);
        assert.deepEqual(await Z.ustaw({ playlista: `https://www.youtube.com/playlist?list=${pelne}` }), { playlista: pelne, playlistaEn: null, playlistaOgolna: null });
        assert.deepEqual(await Z.ustawienia(), { playlista: pelne, playlistaEn: null, playlistaOgolna: null });
        // 🌍 seria EN: osobne pole, zapis jednego nie rusza drugiego; odcinek EN bez playlisty EN nie idzie na polską
        assert.equal(await Z.playlistaSerii('en'), null, 'EN bez własnej playlisty = żadna');
        assert.deepEqual(await Z.ustaw({ playlistaEn: 'PLZgRu8G1cgEn' }), { playlista: pelne, playlistaEn: 'PLZgRu8G1cgEn', playlistaOgolna: null });
        assert.equal(await Z.playlistaSerii('en'), 'PLZgRu8G1cgEn');
        assert.equal(await Z.playlistaSerii('pl'), pelne);
        await Z.ustaw({ playlistaOgolna: 'PLZgRu8G1cgPs' });
        assert.deepEqual(await Z.playlistyOdcinka('en'), ['PLZgRu8G1cgEn', 'PLZgRu8G1cgPs'], 'język + ogólna');
        assert.deepEqual(await Z.playlistyOdcinka('pl'), [pelne, 'PLZgRu8G1cgPs']);
        await Z.ustaw({ playlistaOgolna: null });
        assert.deepEqual(await Z.ustaw({ playlista: '' }), { playlista: null, playlistaEn: 'PLZgRu8G1cgEn', playlistaOgolna: null });
    } finally { await fs.rm(katalog, { recursive: true, force: true }); }
});
