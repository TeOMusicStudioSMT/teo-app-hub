// 📻➡️🎛️ Box Muzyki jako album Jasona: prawdziwy ffmpeg, prawdziwe Boxy i paczki wydań na dysku.
// Suno i FLUX w tym teście nie biorą udziału — import pracuje WYŁĄCZNIE na plikach Katedry.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import express from 'express';
import { execFile } from 'child_process';
import { promisify } from 'util';
import ffmpegPath from 'ffmpeg-static';
import { utworzBoxy, zamontujTrasyBoxow } from '../services/BoxyMuzyki.js';
import { utworzWydaniaBoxow } from '../services/WydaniaBoxow.js';
import { ALBUM, utworzJasona, zamontujTrasyJasona, stacjaZUtworuBoxu, albumBoxu, kluczStacji, okladkaZPlikow, naglowekWav, folderWydania, idPlaylistySuno, kluczTytulu, dopasujKlipy, czystyTekst, rozdzialDlaAktu, rozdzialyProzy, odczytajKwestie, albumZPodtytulu, dubelStacji } from '../services/JasonOrchestrator.js';
import { czyDlaSparowanych } from '../services/StrazMostu.js';

const uruchom = promisify(execFile);

test('stacja z utworu Boxu: Box = album, bez wymyślonego tekstu', () => {
    const box = { id: 'box-09-proba', nazwa: 'Próba Albumu', artysci: 'TeO' };
    assert.equal(albumBoxu(box), 'Próba Albumu');
    assert.equal(albumBoxu({ id: 'box-09-proba' }), 'box-09-proba');
    const s = stacjaZUtworuBoxu({ box, u: { nr: 3, tytul: 'Onyks' }, bpm: 128.4, sekundy: 211.7 });
    assert.equal(s.nr, 3); assert.equal(s.tytul, 'Onyks'); assert.equal(s.bpm, 128);
    assert.equal(s.sekundy, 212);
    assert.equal(s.lyrics, '', 'tekstu Katedra nie zna — nie zmyślamy go');
    assert.equal(s.styl, ''); assert.equal(s.instrumental, false);
    assert.match(s.opis, /Próba Albumu/);
    assert.equal(stacjaZUtworuBoxu({ box, u: { nr: 1, tytul: 'X' }, bpm: 11 }).bpm, null, 'tempo poza zakresem = brak tempa');
    assert.equal(stacjaZUtworuBoxu({ box, u: { nr: 1, tytul: 'X' } }).sekundy, null);
    assert.throws(() => stacjaZUtworuBoxu({ box, u: { nr: 1, tytul: '  ' } }), /tytu/i);
    // numer stacji powtarza się między albumami — klucz dubla musi brać album
    assert.notEqual(kluczStacji({ album: 'Próba Albumu', stacja: { nr: 1 } }), kluczStacji({ album: 'Zero Gravity Heart', stacja: { nr: 1 } }));
    assert.equal(kluczStacji({ album: 'Próba', stacja: { nr: 2 } }), kluczStacji({ album: 'próba', stacja: { nr: 2 } }));
    // okładka z katalogu Boxu
    assert.equal(okladkaZPlikow(['01.wav', 'cover.jpg', 'inne.png']), 'cover.jpg');
    assert.equal(okladkaZPlikow(['01.wav', 'jedyny.png']), 'jedyny.png', 'jedyny obraz w katalogu też jest okładką');
    assert.equal(okladkaZPlikow(['01.wav', 'a.png', 'b.png']), null, 'dwa obrazy bez znanej nazwy = nie zgadujemy');
    assert.equal(okladkaZPlikow(['01.wav', 'opis.txt']), null);
});

test('Straż: wciągnięcie Boxu wolno zlecić ze sparowanego telefonu (nie wydaje kredytów)', () => {
    assert.ok(czyDlaSparowanych('/api/jason/boxy'));
    assert.ok(czyDlaSparowanych('/api/jason/boxy/box-03-hidengirl/import'));
    for (const p of ['/api/jason/boxy/BOX/import', '/api/jason/boxy/x/import/dalej', '/api/jason/kampanie/j-1a2b3c4d/pobierz', '/api/jason/opodyski/wystaw']) {
        assert.ok(!czyDlaSparowanych(p), p);
    }
});

/** Album na dysku: dwa prawdziwe (krótkie) WAV-y i okładka — tak jak Boxy 02/03 Suwerena. */
async function katedra({ okladka = true } = {}) {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'jason-box-'));
    const muzyka = path.join(tmp, 'muzyka'), albumy = path.join(muzyka, "OtakOS RADIO Album's");
    const kat = path.join(albumy, 'proba-albumu');
    await fs.mkdir(kat, { recursive: true });
    for (const [n, f] of [['1. Pierwsza (Orion SMT).wav', 440], ['2. Druga (Elara S.M.T.).wav', 330]]) {
        await uruchom(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${f}:duration=1`, path.join(kat, n)]);
    }
    if (okladka) await uruchom(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=orange:s=64x64', '-frames:v', '1', path.join(kat, 'cover.jpg')]);
    const wydania = path.join(tmp, 'wydania');
    await fs.mkdir(wydania, { recursive: true });
    await fs.writeFile(path.join(wydania, 'boxy.json'), JSON.stringify({ boxy: [{ id: 'proba', nazwa: 'Próba Albumu', katalog: 'proba-albumu', artysci: 'TeO · 0.00G' }] }));
    const Boxy = utworzBoxy({ katalogMuzyki: albumy, katalogWydan: wydania, ffmpeg: ffmpegPath, uruchom });
    const Wydania = utworzWydaniaBoxow({ boxy: Boxy, katalogWydan: path.join(wydania, 'paczki'), ffmpeg: ffmpegPath, uruchom });
    const wiesci = [];
    const J = utworzJasona({ katalog: tmp, katalogMuzyki: muzyka, ffmpeg: ffmpegPath, uruchom,
        boxy: () => Boxy, wydaniaBoxow: () => Wydania, autor: async () => 'Mistrz Arkadiusz', wiesc: (t) => wiesci.push(t) });
    return { tmp, muzyka, albumy, kat, Boxy, Wydania, J, wiesci };
}

test('wciągnięcie Boxu: stacje „przyjęte” z paczką wydawniczą, tempo z Opodysku Boxów', async () => {
    const { tmp, muzyka, Boxy, Wydania, J, wiesci } = await katedra();
    try {
        // Suweren zmierzył tempo pierwszego utworu w przeglądarce („Opodysk Boxów”) — import ma je wziąć
        await Wydania.ustawTempo('proba', 1, { bpm: 128, sekundy: 1.5 });

        const spis = await J.boxyDoImportu();
        assert.deepEqual(spis.boxy.map((b) => [b.id, b.utworow, b.stacji, b.album]), [['proba', 2, 0, 'Próba Albumu']]);

        const w = await J.importujBox('proba');
        assert.equal(w.zrobione.length, 2); assert.equal(w.pominiete.length, 0); assert.deepEqual(w.bledy, []);
        assert.equal(w.box.album, 'Próba Albumu');
        assert.deepEqual(w.zrobione.map((x) => [x.nr, x.tytul, x.bpm]), [[1, 'Pierwsza', 128], [2, 'Druga', null]]);
        assert.ok(w.uwagi.some((u) => /nie ma tempa/.test(u)), 'mówimy wprost, że drugi utwór nie ma tempa');
        assert.ok(w.uwagi.some((u) => /storyboardu/.test(u)), 'mówimy wprost, czego te stacje nie mają');
        assert.ok(wiesci.some((t) => /Box „Próba Albumu” wciągnięty/.test(t)));

        const kampanie = (await J.lista()).filter((k) => k.zBoxu);
        assert.equal(kampanie.length, 2);
        const k1 = kampanie.find((k) => k.stacja.nr === 1);
        assert.equal(k1.stan, 'przyjeta', 'Teatr Opodysku bierze tylko przyjęte');
        assert.equal(k1.album, 'Próba Albumu');
        assert.equal(k1.zBoxu.box, 'proba');
        assert.match(k1.zBoxu.odcisk, /^[0-9a-f]{16}$/);
        assert.equal(k1.zBoxu.nazwaPliku, '1. Pierwsza (Orion SMT).wav');
        assert.deepEqual(k1.artysci, ['Orion SMT']);
        assert.equal(k1.stacja.bpm, 128);

        // paczka wydawnicza: ten sam układ co u kampanii Suno, master.wav 44,1 kHz / 16 bit / stereo
        assert.equal(k1.spotify.folder, folderWydania(k1));
        assert.equal(k1.spotify.folder, 'Spotify_Releases/Próba Albumu/01_Pierwsza');
        const kat = path.join(muzyka, ...k1.spotify.folder.split('/'));
        const pliki = (await fs.readdir(kat)).sort();
        assert.deepEqual(pliki, ['cover_3000x3000.jpg', 'master.wav', 'original.mp3', 'spotify_metadata.json']);
        const fd = await fs.open(path.join(kat, 'master.wav'), 'r'); const g = Buffer.alloc(4096); await fd.read(g, 0, 4096, 0); await fd.close();
        assert.deepEqual(naglowekWav(g), { pcm: true, hz: 44100, bity: 16, kanaly: 2 });
        assert.equal(k1.spotify.master.zrodlo, 'wav-boxu', 'master przepisany z ORYGINAŁU Boxu, nie z rendycji mp3');
        assert.ok(k1.spotify.master.sekundy > 0.5);
        assert.ok(k1.spotify.uwagi.some((u) => /1\. Pierwsza \(Orion SMT\)\.wav/.test(u)), 'uwaga mówi, z czego powstał master');
        assert.ok(k1.spotify.uwagi.some((u) => /Bez lyrics_clean\.txt/.test(u)));
        assert.ok(!k1.spotify.pliki.includes('lyrics_clean.txt'));
        const meta = JSON.parse(await fs.readFile(path.join(kat, 'spotify_metadata.json'), 'utf8'));
        assert.equal(meta.files.lyrics, null);
        assert.equal(k1.okladka.zBoxu, 'cover.jpg', 'okładka wzięta z katalogu Boxu');
        assert.ok((await fs.stat(path.join(kat, 'cover_3000x3000.jpg'))).size > 1000);

        // Teatr Opodysku widzi obie stacje — i nie gubi ich przy numerach wspólnych z albumem Suno
        const o = await J.opodyski();
        assert.deepEqual(o.utwory.filter((x) => x.zBoxu).map((x) => [x.nr, x.tytul, x.zBoxu.box]), [[1, 'Pierwsza', 'proba'], [2, 'Druga', 'proba']]);
        assert.ok(o.utwory.every((x) => x.audio && x.audio.endsWith('/audio')));
        assert.equal(o.utwory[0].spotifyLive, null, 'stacja z Boxu nie dziedziczy adresu albumu Suno');

        // z paczki gra Teatr: `original.mp3` istnieje i to ścieżka, której szuka most
        assert.equal(J.sciezkaAudio(k1), path.join(kat, 'original.mp3'));
        assert.ok((await fs.stat(J.sciezkaAudio(k1))).size > 100);

        // POWTÓRZENIE nic nie dubluje — rozpoznanie po odcisku pliku
        const w2 = await J.importujBox('proba');
        assert.equal(w2.zrobione.length, 0);
        assert.deepEqual(w2.pominiete.map((x) => x.nr), [1, 2]);
        assert.equal((await J.lista()).filter((k) => k.zBoxu).length, 2, 'nadal dwie stacje');

        // ↻ „uzupełnij” z nadpisaniem bierze nowe tempo i zostaje przy TEJ SAMEJ kampanii
        await Wydania.ustawTempo('proba', 2, { bpm: 90, sekundy: 1.5 });
        const w3 = await J.importujBox('proba', { nadpisz: true });
        assert.equal(w3.zrobione.length, 2);
        assert.ok(w3.zrobione.every((x) => x.nadpisana));
        const po = (await J.lista()).filter((k) => k.zBoxu);
        assert.equal(po.length, 2, 'nadpisanie nie tworzy nowych kampanii');
        assert.equal(po.find((k) => k.stacja.nr === 2).stacja.bpm, 90);
        assert.deepEqual((await J.boxyDoImportu()).boxy.map((b) => [b.stacji, b.zPaczka]), [[2, 2]]);
    } finally { await fs.rm(tmp, { recursive: true, force: true }); }
});

test('Box bez okładki i Box, którego nie ma — powody wprost', async () => {
    const { tmp, J } = await katedra({ okladka: false });
    try {
        const w = await J.importujBox('proba');
        assert.equal(w.zrobione.length, 2);
        assert.ok(w.zrobione.every((x) => !x.okladka));
        assert.ok(w.uwagi.some((u) => /Przerysuj okładkę/.test(u)), 'mówimy, co zrobić, zamiast podstawiać atrapę');
        const k = (await J.lista()).find((x) => x.zBoxu);
        assert.ok(!k.spotify.pliki.includes('cover_3000x3000.jpg'));
        assert.equal(JSON.parse(await fs.readFile(path.join(tmp, 'muzyka', ...k.spotify.folder.split('/'), 'spotify_metadata.json'), 'utf8')).files.cover, null);
        await assert.rejects(() => J.importujBox('nie-ma-takiego'), /Box/i);
    } finally { await fs.rm(tmp, { recursive: true, force: true }); }
});

test('przerysowanie okładki stacji z Boxu bez promptu: ODMOWA zamiast pożyczonego klimatu cudzego albumu', async () => {
    // 2026-12-07, prawdziwa pomyłka: `przerysuj-okladke` z pustym ciałem podstawiało KLIMAT_OKLADKI
    // (nocny bar z albumu „Zero Gravity Heart”), a import z Boxu NIE ZAPISUJE promptu okładki.
    // Sześć stacji albumu świątecznego dostało przez to nocny bar. Teraz kod woli odmówić z powodem.
    const { tmp, muzyka, Boxy, Wydania } = await katedra({ okladka: false });
    // Jason z podłączoną Paletą — inaczej odmowa padłaby z powodu „brak FLUX” i o niczym by nie świadczyła
    const prompty = [];
    const J = utworzJasona({ katalog: tmp, katalogMuzyki: muzyka, ffmpeg: ffmpegPath, uruchom,
        boxy: () => Boxy, wydaniaBoxow: () => Wydania, autor: async () => 'Mistrz Arkadiusz',
        okladka: async ({ prompt }) => {
            prompty.push(prompt);
            const p = path.join(tmp, `flux-${prompty.length}.png`);
            await uruchom(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=blue:s=64x64', '-frames:v', '1', p]);
            return p;
        } });
    try {
        await J.importujBox('proba');
        const k = (await J.lista()).find((x) => x.zBoxu);
        assert.ok(!k.okladka?.prompt, 'import z Boxu nie zapisuje promptu okładki — to źródło pomyłki');
        assert.notEqual(k.album, ALBUM, 'stacja z Boxu należy do innego albumu niż domyślny');
        await assert.rejects(() => J.przerysujOkladke(k.id, {}), /nie ma własnego opisu okładki|innej płyty/,
            'bez promptu i z cudzym albumem — odmawiamy, zamiast rysować klimat z innej płyty');
        // z własnym opisem rysuje normalnie
        const k2 = await J.przerysujOkladke(k.id, { prompt: 'warm winter window, candle light, snow outside' });
        assert.equal(k2.okladka.rysuje, true);
        assert.equal(k2.okladka.prompt, 'warm winter window, candle light, snow outside');
        await J._czekajOkladki(k.id);
        assert.deepEqual(prompty, ['warm winter window, candle light, snow outside'], 'FLUX dostał TYLKO opis podany wprost — klimat cudzego albumu nigdy tam nie poszedł');
    } finally { await fs.rm(tmp, { recursive: true, force: true }); }
});

test('trasy: spis Boxów i wciągnięcie przez HTTP', async () => {
    const { tmp, J } = await katedra();
    const app = express(); app.use(express.json());
    zamontujTrasyJasona(app, J);
    const srv = app.listen(0); const baza = `http://127.0.0.1:${srv.address().port}`;
    try {
        let d = await (await fetch(`${baza}/api/jason/boxy`)).json();
        assert.equal(d.success, true);
        assert.deepEqual(d.boxy.map((b) => [b.id, b.stacji]), [['proba', 0]]);

        d = await (await fetch(`${baza}/api/jason/boxy/proba/import`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
        assert.equal(d.success, true); assert.equal(d.zrobione.length, 2);
        assert.ok(!JSON.stringify(d).includes(tmp), 'ścieżki z dysku nie wychodzą trasą');

        const r = await fetch(`${baza}/api/jason/boxy/nie-ma/import`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        assert.equal(r.status, 404);
        assert.equal((await (await fetch(`${baza}/api/jason/boxy`)).json()).boxy[0].zPaczka, 2);
    } finally { srv.close(); await fs.rm(tmp, { recursive: true, force: true }); }
});

// ── 📝 Teksty z konta Suno do stacji Boxu ──
// Utwór z Boxu to plik na dysku: tekstu Katedra nie zna, więc storyboard miał jedno ujęcie.
// Dopasowanie idzie po DŁUGOŚCI (tytuł w Suno bywa inny: „Matryca Zero” ↔ „Matrix Zero”).

test('adres playlisty, klucz tytułu i dopasowanie klipów po długości', () => {
    assert.equal(idPlaylistySuno('https://suno.com/playlist/694b5d22-a76b-4121-b5fe-f39e7075b484'), '694b5d22-a76b-4121-b5fe-f39e7075b484');
    assert.equal(idPlaylistySuno('694B5D22-A76B-4121-B5FE-F39E7075B484'), '694b5d22-a76b-4121-b5fe-f39e7075b484');
    assert.equal(idPlaylistySuno('https://suno.com/playlist/nie-uuid'), null);
    assert.equal(kluczTytulu('10. Matryca Zero'), 'matryca zero');
    assert.equal(kluczTytulu('3.The Graviton Stream'), 'the graviton stream');

    const stacje = [{ nr: 1, tytul: 'Solar Puso', sekundy: 358.5 }, { nr: 2, tytul: 'Fresh Tab', sekundy: 252.7 },
        { nr: 10, tytul: 'Matryca Zero', sekundy: 283 }, { nr: 11, tytul: 'Bez pary', sekundy: 12 }, { nr: 12, tytul: 'Bez długości', sekundy: null }];
    const klipy = [{ id: 'a', title: '1. Solar Puso', metadata: { duration: 358.52 } },
        { id: 'b', title: '2. Fresh Tab (New Session)', metadata: { duration: 252.72 } },
        { id: 'c', title: '10. Matrix Zero (I AM)', metadata: { duration: 283.0 } },
        { id: 'd', title: 'Obcy utwór', metadata: { duration: 99 } }];
    const { dopasowane, nieuzyte } = dopasujKlipy(stacje, klipy);
    assert.deepEqual(dopasowane.map((x) => [x.nr, x.klip?.id ?? null, x.po ?? null]),
        [[1, 'a', 'długości i tytule'], [2, 'b', 'długości i tytule'], [10, 'c', 'długości'], [11, null, null], [12, null, null]]);
    assert.match(dopasowane[3].powod, /nie ma w tej playli/);
    assert.match(dopasowane[4].powod, /nie ma długości/);
    assert.deepEqual(nieuzyte.map((x) => x.id), ['d'], 'obcy utwór playlisty nie wchodzi nigdzie na siłę');

    // dwa klipy RÓWNIE blisko i bez rozstrzygającego tytułu — NIE zgadujemy
    const dwa = dopasujKlipy([{ nr: 1, tytul: 'Coś', sekundy: 100 }],
        [{ id: 'x', title: 'Inny', metadata: { duration: 100 } }, { id: 'y', title: 'Jeszcze inny', metadata: { duration: 100.05 } }]);
    assert.equal(dwa.dopasowane[0].klip, null);
    assert.match(dwa.dopasowane[0].powod, /równie blisko/);
    // ale gdy jeden jest WYRAŹNIE bliżej — bierzemy go, zamiast odmawiać
    const blizej = dopasujKlipy([{ nr: 1, tytul: 'Coś', sekundy: 100 }],
        [{ id: 'x', title: 'Inny', metadata: { duration: 100 } }, { id: 'y', title: 'Jeszcze inny', metadata: { duration: 101.5 } }]);
    assert.equal(blizej.dopasowane[0].klip.id, 'x');

    // 📻 Box 03 na żywo: dwa utwory albumu dzieli 0,8 s, a KAŻDY klip w Suno ma ten sam prefiks wykonawcy.
    // Przy „wszystko w ±2 s” obie stacje były niejednoznaczne, choć każda miała swoją parę co do setnej sekundy.
    const sasiedzi = dopasujKlipy(
        [{ nr: 1, tytul: 'TeOello', sekundy: 187.6 }, { nr: 3, tytul: 'Sanctuary', sekundy: 186.8 }],
        [{ id: 'a', title: 'TeOello - TeOello (Elara S.M.T.) (B)', metadata: { duration: 187.64 } },
            { id: 'b', title: 'TeOello - Sanctuary', metadata: { duration: 186.76 } }]);
    assert.deepEqual(sasiedzi.dopasowane.map((x) => [x.nr, x.klip?.id ?? null]), [[1, 'a'], [3, 'b']]);
    assert.equal(kluczTytulu('TeOello - Onyks (Orion SMT) (C)'), 'onyks orion smt c', 'prefiks wykonawcy zdjęty — inaczej tytuł nic nie rozstrzyga');

    // 📻 Box 03 na żywo, drugi błąd: w dużej playliście INNE podejście do „Connect” trwa dokładnie tyle,
    // co „The EnD oF List”. Sama długość podstawiłaby cudzy tekst pod cudzym tytułem.
    const cudzy = dopasujKlipy([{ nr: 11, tytul: 'The EnD oF List', sekundy: 136.6 }],
        [{ id: 'zly', title: 'TeOello - Connect (Orion SMT)', metadata: { duration: 136.6 } }],
        { obceTytuly: ['Connect', 'GaMe'] });
    assert.equal(cudzy.dopasowane[0].klip, null);
    assert.match(cudzy.dopasowane[0].powod, /nazywa się jak inny utwór albumu/);
    const wlasciwy = dopasujKlipy([{ nr: 11, tytul: 'The EnD oF List', sekundy: 136.6 }],
        [{ id: 'ok', title: 'TeOello - The EnD oF List (A)', metadata: { duration: 136.6 } }], { obceTytuly: ['Connect'] });
    assert.equal(wlasciwy.dopasowane[0].klip.id, 'ok');
    // każdy klip trafia do najwyżej jednej stacji
    const raz = dopasujKlipy([{ nr: 1, tytul: 'A', sekundy: 100 }, { nr: 2, tytul: 'B', sekundy: 100 }], [{ id: 'x', title: 'A', metadata: { duration: 100 } }]);
    assert.equal(raz.dopasowane[0].klip.id, 'x');
    assert.equal(raz.dopasowane[1].klip, null);
});

test('teksty z Suno trafiają do stacji i do paczki — bez kredytów i bez pobierania dźwięku', async () => {
    const wywolania = [];
    const tekstMcp = (o) => ({ content: [{ type: 'text', text: JSON.stringify(o) }] });
    const LYRICS = '[Verse 1]\nThe concrete cracks, the flower grows\n[Chorus]\nSolar puso';
    const suno = {
        async wywolaj(nazwa, args, opcje = {}) {
            wywolania.push({ nazwa, args, opcje });
            if (nazwa === 'playlists-list-clips') {
                return { wynik: tekstMcp({ items: [
                    { id: 'k1', title: '1. Pierwsza (Solar)', metadata: { duration: 1.0, style: 'Organic House, 432Hz' } },
                    { id: 'k2', title: '2. Druga', metadata: { duration: 1.0, style: 'Downtempo' } },
                ] }), utwory: [] };
            }
            if (nazwa === 'audio-retrieve') {
                return { wynik: tekstMcp({ id: args.id, song_url: `https://suno.com/song/${args.id}`,
                    metadata: { duration: 1.0, lyrics: args.id === 'k1' ? LYRICS : '', style: args.id === 'k1' ? 'Organic House, 432Hz' : 'Downtempo' } }), utwory: [] };
            }
            throw new Error(`atrapa nie zna narzędzia ${nazwa}`);
        },
    };
    const { tmp, muzyka, Boxy, Wydania } = await katedra({ okladka: false });
    const J = utworzJasona({ katalog: tmp, katalogMuzyki: muzyka, ffmpeg: ffmpegPath, uruchom, suno,
        boxy: () => Boxy, wydaniaBoxow: () => Wydania, autor: async () => 'Mistrz Arkadiusz' });
    try {
        await J.importujBox('proba');
        const w = await J.tekstyZSuno('proba', { playlista: 'https://suno.com/playlist/694b5d22-a76b-4121-b5fe-f39e7075b484', okladki: false });
        assert.equal(w.playlista, '694b5d22-a76b-4121-b5fe-f39e7075b484');
        assert.equal(w.zrobione.length, 2, 'obie stacje dopasowane (tytuł rozstrzyga przy równej długości)');
        assert.deepEqual(w.zrobione.map((x) => [x.nr, x.tekst]), [[1, true], [2, false]]);
        assert.ok(w.uwagi.some((u) => /nie ma tekstu w Suno/.test(u)), 'o braku tekstu mówimy wprost');
        assert.ok(w.uwagi.some((u) => /storyboard/.test(u)));

        // żadne wywołanie nie wydaje kredytów ani nie pobiera dźwięku
        assert.deepEqual([...new Set(wywolania.map((x) => x.nazwa))], ['playlists-list-clips', 'audio-retrieve']);
        assert.ok(wywolania.every((x) => x.opcje.zapisz === false), 'nic nie ląduje w bibliotece mostu');

        const k1 = (await J.lista()).find((k) => k.zBoxu && k.stacja.nr === 1);
        assert.match(k1.stacja.lyrics, /concrete cracks/);
        assert.equal(k1.stacja.styl, 'Organic House, 432Hz');
        assert.equal(k1.suno.klip, 'k1');
        assert.equal(k1.suno.url, 'https://suno.com/song/k1');
        assert.equal(k1.suno.po, 'długości i tytule');

        // paczka wydawnicza: lyrics_clean.txt bez tagów produkcyjnych, metadane poprawione
        const kat = path.join(muzyka, ...k1.spotify.folder.split('/'));
        assert.ok(k1.spotify.pliki.includes('lyrics_clean.txt'));
        const czysty = await fs.readFile(path.join(kat, 'lyrics_clean.txt'), 'utf8');
        assert.ok(!czysty.includes('[Verse'), 'tagi produkcyjne zdjęte');
        assert.match(czysty, /flower grows/);
        assert.ok(JSON.parse(await fs.readFile(path.join(kat, 'spotify_metadata.json'), 'utf8')).files.lyrics, 'metadane wiedzą o tekście');

        // stacja bez tekstu: pliku nie ma i mówimy dlaczego
        const k2 = (await J.lista()).find((k) => k.zBoxu && k.stacja.nr === 2);
        assert.equal(k2.stacja.lyrics, '');
        assert.ok(!k2.spotify.pliki.includes('lyrics_clean.txt'));
        assert.ok(k2.spotify.uwagi.some((u) => /nie ma tekstu w Suno/.test(u)));

        // Teatr Opodysku niesie link do utworu w Suno; spis Boxów liczy teksty i pamięta playlistę
        const o = await J.opodyski();
        assert.equal(o.utwory.find((x) => x.zBoxu && x.nr === 1).suno, 'https://suno.com/song/k1');
        const sp = await J.boxyDoImportu();
        assert.equal(sp.boxy[0].zTekstem, 1);
        assert.equal(sp.boxy[0].playlista, '694b5d22-a76b-4121-b5fe-f39e7075b484');

        // bez adresu bierzemy zapamiętaną playlistę
        assert.equal((await J.tekstyZSuno('proba', { okladki: false })).playlista, '694b5d22-a76b-4121-b5fe-f39e7075b484');
    } finally { await fs.rm(tmp, { recursive: true, force: true }); }
});

test('czego nie ma w playliście, szukamy w bibliotece konta; zły tekst da się zdjąć', async () => {
    const tekstMcp = (o) => ({ content: [{ type: 'text', text: JSON.stringify(o) }] });
    const zapytania = [];
    const suno = {
        async wywolaj(nazwa, args, opcje = {}) {
            if (nazwa === 'playlists-list-clips') return { wynik: tekstMcp({ items: [{ id: 'k1', title: '1. Pierwsza', metadata: { duration: 1.0 } }] }), utwory: [] };
            if (nazwa === 'library-search') { zapytania.push(args.query); return { wynik: tekstMcp({ items: [{ id: 'bib', title: 'Album - Druga (A)', metadata: { duration: 1.0 } }] }), utwory: [] };
            }
            if (nazwa === 'audio-retrieve') return { wynik: tekstMcp({ id: args.id, song_url: `https://suno.com/song/${args.id}`, metadata: { duration: 1.0, lyrics: `tekst ${args.id}`, style: 'Styl' } }), utwory: [] };
            throw new Error(`atrapa nie zna ${nazwa}`);
        },
    };
    const { tmp, muzyka, Boxy, Wydania } = await katedra({ okladka: false });
    const J = utworzJasona({ katalog: tmp, katalogMuzyki: muzyka, ffmpeg: ffmpegPath, uruchom, suno, boxy: () => Boxy, wydaniaBoxow: () => Wydania });
    try {
        await J.importujBox('proba');
        const w = await J.tekstyZSuno('proba', { playlista: '694b5d22-a76b-4121-b5fe-f39e7075b484', okladki: false });
        assert.equal(w.zrobione.length, 2);
        const zBib = w.zrobione.find((x) => x.nr === 2);
        assert.match(zBib.po, /biblioteka/, 'stacja spoza playlisty znaleziona w bibliotece konta');
        assert.ok(zapytania.length, 'biblioteka naprawdę pytana');

        const k2 = (await J.lista()).find((k) => k.zBoxu && k.stacja.nr === 2);
        assert.equal(k2.stacja.lyrics, 'tekst bib');
        assert.ok(k2.spotify.pliki.includes('lyrics_clean.txt'));

        // 🧹 zdjęcie tekstu: znika tekst, styl i plik — dźwięk zostaje
        const z = await J.zdejmijTeksty('proba', [2]);
        assert.deepEqual(z.zdjete.map((x) => x.nr), [2]);
        const po = (await J.lista()).find((k) => k.zBoxu && k.stacja.nr === 2);
        assert.equal(po.stacja.lyrics, '');
        assert.equal(po.suno, undefined);
        assert.ok(!po.spotify.pliki.includes('lyrics_clean.txt'));
        assert.ok(po.spotify.master.sekundy > 0, 'dźwięk paczki nietknięty');
        await assert.rejects(() => J.zdejmijTeksty('proba', [99]), /takich numer/);
    } finally { await fs.rm(tmp, { recursive: true, force: true }); }
});

test('bez Suno i bez stacji — powody wprost', async () => {
    const { tmp, muzyka, Boxy, Wydania } = await katedra();
    const bezSuno = utworzJasona({ katalog: tmp, katalogMuzyki: muzyka, ffmpeg: ffmpegPath, uruchom, boxy: () => Boxy, wydaniaBoxow: () => Wydania });
    const zSuno = utworzJasona({ katalog: tmp, katalogMuzyki: muzyka, ffmpeg: ffmpegPath, uruchom, boxy: () => Boxy, wydaniaBoxow: () => Wydania,
        suno: { async wywolaj() { return { wynik: { content: [] }, utwory: [] }; } } });
    try {
        await assert.rejects(() => bezSuno.tekstyZSuno('proba', { playlista: 'https://suno.com/playlist/694b5d22-a76b-4121-b5fe-f39e7075b484' }), /Suno MCP/);
        await assert.rejects(() => zSuno.tekstyZSuno('proba', { playlista: 'nie-adres' }), /adres playlisty/);
        await assert.rejects(() => zSuno.tekstyZSuno('proba', { playlista: 'https://suno.com/playlist/694b5d22-a76b-4121-b5fe-f39e7075b484' }), /Wciągnij Box|nie ma jeszcze stacji/);
    } finally { await fs.rm(tmp, { recursive: true, force: true }); }
});

// ── ✍️📖 Narracja aktów z prozy Skryby ──
// Skryba tnie opowieść na SCENY, storyboard na AKTY muzyczne — wspólnego klucza nie ma,
// więc łączy je kolejność: oba ciągi biegną przez ten sam utwór od początku do końca.

test('rozdział Rękopisu dla aktu: po kolejności, bez dziur i bez wyjścia poza zakres', () => {
    const mapa = [...Array(14).keys()].map((i) => rozdzialDlaAktu(i, 14, 6));
    assert.deepEqual(mapa, [0, 0, 0, 1, 1, 2, 2, 3, 3, 3, 4, 4, 5, 5]);
    assert.ok(mapa.every((x, i) => i === 0 || x >= mapa[i - 1]), 'nigdy nie cofa się w opowieści');
    assert.deepEqual([...new Set(mapa)], [0, 1, 2, 3, 4, 5], 'żaden rozdział nie zostaje pominięty');
    assert.equal(rozdzialDlaAktu(13, 14, 1), 0, 'jeden rozdział obsługuje wszystkie akty');
    assert.equal(rozdzialDlaAktu(0, 14, 0), null, 'bez rozdziałów nie ma co przypisywać');
    assert.equal(rozdzialDlaAktu(99, 14, 6), 5, 'poza zakresem = ostatni rozdział, nigdy undefined');

    // proza Skryby: listy ujęć („scenariusz”) i krótkie notatki do narracji nie wchodzą
    const r = rozdzialyProzy([
        { tytul: '[szkic AI · scenariusz] 1. Pęknięcie', tresc: 'K'.repeat(900) },
        { tytul: '[szkic AI · proza] 1. Pęknięcie', tresc: 'P'.repeat(900) },
        { tytul: '[szkic AI · proza] 2. Ręce i Ślady', tresc: 'P'.repeat(900) },
        { tytul: 'notatka', tresc: 'za krótka' },
    ]);
    assert.deepEqual(r.map((x) => x.tytul), ['[szkic AI · proza] 1. Pęknięcie', '[szkic AI · proza] 2. Ręce i Ślady']);
    // Rękopis pisany ręcznie (bez etykiet Skryby) też jest opowieścią — bierzemy wszystko, co ma treść
    assert.deepEqual(rozdzialyProzy([{ tytul: 'Rozdział 1', tresc: 'X'.repeat(900) }]).map((x) => x.tytul), ['Rozdział 1']);
    assert.deepEqual(rozdzialyProzy([]), []);
    assert.deepEqual(rozdzialyProzy([{ tytul: 'pusty', tresc: '' }]), []);
});

// ── 🎭 Kwestie Kaela i Elary ──
// W Teatrze mówią tylko oni dwoje. Model lubi dokładać didaskalia i komentarz — przepuszczamy wyłącznie kwestie.

test('kwestie z odpowiedzi modelu: tylko Elara i Kael, bez monologu i bez zmyślania', () => {
    const o = odczytajKwestie(['Here are the lines:', 'Elara: The crack is still there.', 'Kael: I know. I stopped sweeping it.', 'Narrator: they look away'].join('\n'));
    assert.deepEqual(o, [{ postac: 'elara', tekst: 'The crack is still there.' }, { postac: 'kael', tekst: 'I know. I stopped sweeping it.' }]);
    assert.deepEqual(odczytajKwestie(['- Elara: „Slow down.”', '— Kael: "I am trying."'].join('\n')),
        [{ postac: 'elara', tekst: 'Slow down.' }, { postac: 'kael', tekst: 'I am trying.' }], 'myślnik i cudzysłowy zdjęte');
    // ta sama osoba dwa razy z rzędu = monolog pocięty na kawałki, nie wymiana zdań
    assert.deepEqual(odczytajKwestie(['Kael: Stay a little.', 'Kael: Please stay.', 'Elara: I am still here.'].join('\n')),
        [{ postac: 'kael', tekst: 'Stay a little.' }, { postac: 'elara', tekst: 'I am still here.' }]);
    // nikt inny nie mówi w tym Teatrze
    assert.deepEqual(odczytajKwestie(['Chronicler: the rain falls', 'Waiter: more coffee?'].join('\n')), []);
    assert.deepEqual(odczytajKwestie('I cannot help with that.'), []);
    assert.deepEqual(odczytajKwestie(''), []);
    assert.equal(odczytajKwestie(['Elara: aaa', 'Kael: bbb', 'Elara: ccc', 'Kael: ddd'].join('\n'), { maks: 2 }).length, 2, 'limit kwestii na akt');
    assert.ok(odczytajKwestie(`Elara: ${'x'.repeat(400)}`)[0].tekst.length <= 220, 'kwestia przycięta — to ma być zdanie, nie akapit');
    assert.deepEqual(odczytajKwestie(['<think>plan</think>', 'Elara: Here.'].join('\n')), [{ postac: 'elara', tekst: 'Here.' }], 'myślenie modelu nie wchodzi na scenę');
});

// ── 🧹 Dubel stacji w Wypożyczalni ──
// Numer stacji zaczyna się od 01 w KAŻDYM Boxie, więc sam numer nie mówi, która to karta.

test('dubel stacji: tylko ta sama stacja TEGO SAMEGO albumu; cudzej wystawionej księgi nie ruszamy', () => {
    const cel = { nr: 1, zachowaj: 'zk-opodysk-01-solar-puso', album: 'Solar Pulse' };
    const velvet = { id: 'zk-opodysk-01-velvet-booth-for-two', podtytul: 'Elara & Kael · Zero Gravity Heart (0.00G Sessions)', wystawiona: true };
    // 2026-11-20: wydanie Solar Puso zdjęło z portalu darmowy Prolog Boxu 1. Nigdy więcej.
    assert.equal(dubelStacji(velvet, cel), false, 'inny album = inna księga, choć ten sam numer stacji');
    assert.equal(dubelStacji({ id: 'opodysk-01-solar-puso', podtytul: 'TeO · 0.00G · Solar Pulse', wystawiona: true }, cel), true, 'ta sama stacja tego samego albumu, stary schemat id');
    assert.equal(dubelStacji({ id: 'zk-opodysk-01-solar-puso', podtytul: 'TeO · 0.00G · Solar Pulse', wystawiona: true }, cel), false, 'karty, którą właśnie wydaliśmy, nie wycofujemy');
    assert.equal(dubelStacji({ id: 'zk-opodysk-02-closer-than-gravity', podtytul: 'TeO · 0.00G · Solar Pulse', wystawiona: true }, cel), false, 'inna stacja tego albumu zostaje');
    assert.equal(dubelStacji({ id: 'opodysk-01-stara', podtytul: 'TeO · 0.00G · Solar Pulse', wystawiona: false }, cel), false, 'schowanej nie ma po co chować');
    assert.equal(dubelStacji({ id: 'opodysk-01-bez-podtytulu', podtytul: '', wystawiona: true }, cel), false, 'nie wiadomo z jakiego albumu = zostawiamy');
    assert.equal(dubelStacji({ id: 'opodysk-01-solar', podtytul: 'TeO · 0.00G · Solar Pulse', wystawiona: true }, { nr: 1, album: '' }), false, 'bez naszego albumu nic nie wycofujemy');
    assert.equal(dubelStacji({ id: 'alchemia-w-kuchni-0-00g', podtytul: 'TeO · 0.00G · Solar Pulse', wystawiona: true }, cel), false, 'księga spoza Opodysków w ogóle nie podlega sprzątaniu');
    assert.equal(albumZPodtytulu('Elara & Kael · Zero Gravity Heart (0.00G Sessions)'), 'Zero Gravity Heart (0.00G Sessions)');
    assert.equal(albumZPodtytulu('TeO · 0.00G · Solar Pulse'), 'Solar Pulse');
    assert.equal(albumZPodtytulu('Sama nazwa'), '', 'bez separatora albumu nie znamy');
    assert.equal(albumZPodtytulu(null), '');
});
