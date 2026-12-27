// 🎛️ Pilot Wideopodcastu 1/1 + 📡 multistream (ffmpeg tee).
//
// UCZCIWIE, co ten plik sprawdza, a czego NIE:
//   ✅ walidację poleceń, listonosza SSE i meldunki stanu — na PRAWDZIWYM HTTP;
//   ✅ warstwę kanałów skarbca (migracja ze starego klucza, maski, cele) — na PRAWDZIWYM dysku;
//   ✅ to, że żaden jawny klucz nie wychodzi do UI;
//   ❌ NIE sprawdza wiring-u tras w `wiesio-bridge.js` (trasy są tam wpisane wprost,
//      nie przez `zamontuj…`) — tu stoją ich wierne odpowiedniki;
//   ❌ NIE nadaje niczego na prawdziwy RTMP: budowane argumenty ffmpeg są
//      porównywane tekstem, bo YouTube/Twitch nie są częścią testu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

import Pilot, { POLECENIA } from '../services/PilotStudiaService.js';
import { czyDlaSparowanych } from '../services/StrazMostu.js';

// ═══════════════════════════════════════════════════════════════════════════════
//  POLECENIA — co most w ogóle przepuści
// ═══════════════════════════════════════════════════════════════════════════════

test('pilot: polecenie spoza listy odpada', () => {
    const w = Pilot.sprawdzPolecenie({ polecenie: 'sformatuj-dysk' });
    assert.equal(w.ok, false);
    assert.match(w.blad, /Nie znam polecenia/);
});

test('pilot: scena, program, reżyser i mikrofon tylko z zamkniętych list', () => {
    assert.equal(Pilot.sprawdzPolecenie({ polecenie: 'scena', wartosc: 'QUAD' }).polecenie.wartosc, 'QUAD');
    assert.equal(Pilot.sprawdzPolecenie({ polecenie: 'scena', wartosc: 'quad' }).polecenie.wartosc, 'QUAD', 'małe litery mają przejść');
    assert.equal(Pilot.sprawdzPolecenie({ polecenie: 'scena', wartosc: 'KOSMOS' }).ok, false);

    assert.equal(Pilot.sprawdzPolecenie({ polecenie: 'program', wartosc: 'ORB' }).polecenie.wartosc, 'ORB');
    assert.equal(Pilot.sprawdzPolecenie({ polecenie: 'program', wartosc: 'CAM_9' }).ok, false);

    assert.equal(Pilot.sprawdzPolecenie({ polecenie: 'rezyser', wartosc: 'MANUAL' }).polecenie.wartosc, 'MANUAL');
    assert.equal(Pilot.sprawdzPolecenie({ polecenie: 'mikrofon', wartosc: 'wylacz' }).polecenie.wartosc, 'wylacz');
    assert.equal(Pilot.sprawdzPolecenie({ polecenie: 'mikrofon', wartosc: 'moze' }).ok, false);
});

test('pilot: kamera bierze tylko gniazda CAM, nigdy ORB', () => {
    const ok = Pilot.sprawdzPolecenie({ polecenie: 'kamera', gniazdo: 'CAM_1_SONY_4K', urzadzenie: 'abc123' });
    assert.equal(ok.ok, true);
    assert.equal(ok.polecenie.gniazdo, 'CAM_1_SONY_4K');
    assert.equal(ok.polecenie.urzadzenie, 'abc123');

    // ORB to rysunek na kanwie, nie urządzenie — nie da się w niego nic wsadzić.
    assert.equal(Pilot.sprawdzPolecenie({ polecenie: 'kamera', gniazdo: 'ORB', urzadzenie: 'x' }).ok, false);
    assert.equal(Pilot.sprawdzPolecenie({ polecenie: 'kamera', gniazdo: 'CAM_9', urzadzenie: 'x' }).ok, false);
    assert.equal(Pilot.sprawdzPolecenie({ polecenie: 'kamera' }).ok, false, 'bez gniazda nie ma czego ustawiać');

    // Małe litery w nazwie gniazda mają przejść — telefon nie jest maszyną do pisania.
    assert.equal(Pilot.sprawdzPolecenie({ polecenie: 'kamera', gniazdo: 'cam_2_phone_a', urzadzenie: '' }).polecenie.gniazdo, 'CAM_2_PHONE_A');
});

test('pilot: puste urządzenie znaczy „wróć do domyślnego", a nie błąd', () => {
    const w = Pilot.sprawdzPolecenie({ polecenie: 'kamera', gniazdo: 'CAM_4_WEBBY', urzadzenie: '' });
    assert.equal(w.ok, true);
    assert.equal(w.polecenie.urzadzenie, '');

    // Brak pola też znaczy „domyślne" — telefon starszej wersji nie wywraca mostu.
    const bez = Pilot.sprawdzPolecenie({ polecenie: 'kamera', gniazdo: 'CAM_4_WEBBY' });
    assert.equal(bez.ok, true);
    assert.equal(bez.polecenie.urzadzenie, '');

    // Id urządzenia nadaje przeglądarka; most tnie tylko długość, nie zgaduje treści.
    const dlugie = Pilot.sprawdzPolecenie({ polecenie: 'kamera', gniazdo: 'CAM_1_SONY_4K', urzadzenie: 'z'.repeat(400) });
    assert.equal(dlugie.polecenie.urzadzenie.length, 200);
});

test('pilot: wybór mikrofonu — jedno urządzenie albo powrót do kamery', () => {
    const w = Pilot.sprawdzPolecenie({ polecenie: 'mikrofon-urzadzenie', urzadzenie: 'm1' });
    assert.equal(w.ok, true);
    assert.equal(w.polecenie.urzadzenie, 'm1');

    // Puste = dźwięk z gniazda kamery. To wybór, nie błąd.
    assert.equal(Pilot.sprawdzPolecenie({ polecenie: 'mikrofon-urzadzenie', urzadzenie: '' }).polecenie.urzadzenie, '');
    assert.equal(Pilot.sprawdzPolecenie({ polecenie: 'mikrofon-urzadzenie' }).polecenie.urzadzenie, '');

    // Id nadaje przeglądarka — most tnie tylko długość.
    const dlugie = Pilot.sprawdzPolecenie({ polecenie: 'mikrofon-urzadzenie', urzadzenie: 'z'.repeat(400) });
    assert.equal(dlugie.polecenie.urzadzenie.length, 200);
});

test('pilot: mózg ORBA tylko LOCAL albo CLOUD', () => {
    assert.equal(Pilot.sprawdzPolecenie({ polecenie: 'orb-mozg', wartosc: 'CLOUD' }).polecenie.wartosc, 'CLOUD');
    assert.equal(Pilot.sprawdzPolecenie({ polecenie: 'orb-mozg', wartosc: 'local' }).polecenie.wartosc, 'LOCAL');
    assert.equal(Pilot.sprawdzPolecenie({ polecenie: 'orb-mozg', wartosc: 'ANTHROPIC' }).ok, false);
    assert.equal(Pilot.sprawdzPolecenie({ polecenie: 'orb-mozg' }).ok, false);
});

test('pilot: ORB bez pytania odpada, a długie pytanie jest przycinane', () => {
    assert.equal(Pilot.sprawdzPolecenie({ polecenie: 'orb', tekst: '   ' }).ok, false);
    const dlugie = Pilot.sprawdzPolecenie({ polecenie: 'orb', tekst: 'x'.repeat(900) });
    assert.equal(dlugie.polecenie.tekst.length, 500);
});

test('pilot: tytuł nagrania jest opcjonalny, mp4 tylko jawnym true', () => {
    const bez = Pilot.sprawdzPolecenie({ polecenie: 'start-nagranie' });
    assert.equal(bez.ok, true);
    assert.equal(bez.polecenie.tytul, undefined);
    assert.equal(bez.polecenie.mp4, false);

    const z = Pilot.sprawdzPolecenie({ polecenie: 'start-nagranie', tytul: 'Odcinek 7', mp4: true });
    assert.equal(z.polecenie.tytul, 'Odcinek 7');
    assert.equal(z.polecenie.mp4, true);
});

test('pilot: każde polecenie dostaje własny identyfikator', () => {
    const a = Pilot.sprawdzPolecenie({ polecenie: 'stop-transmisje' }).polecenie;
    const b = Pilot.sprawdzPolecenie({ polecenie: 'stop-transmisje' }).polecenie;
    assert.notEqual(a.id, b.id);
});

// ═══════════════════════════════════════════════════════════════════════════════
//  STAN — most nie widzi kanwy, więc wierzy wyłącznie meldunkom
// ═══════════════════════════════════════════════════════════════════════════════

test('pilot: bez podłączonej Katedry stan jest pusty, nie zamrożony', () => {
    Pilot.przyjmijStan({ live: true, nagrywa: true, scena: 'PIP' });
    const s = Pilot.stanPilota();
    assert.equal(s.katedraSlucha, false, 'nikt nie słucha');
    assert.equal(s.stan, null, 'lepiej „cisza" niż nieaktualne „● LIVE"');
});

test('pilot: meldunek przycina i prostuje to, co przyszło', () => {
    const s = Pilot.przyjmijStan({
        live: 'tak',             // nie-boolean → false
        nagrywa: true,
        scena: 'pip',
        program: 'cam_4_webby',
        rezyser: 'KOSMOS',       // spoza listy → null
        recSekundy: 12.7,
        kamery: Array.from({ length: 20 }, (_, i) => `CAM_${i}`),
        komunikat: 'y'.repeat(500),
    });
    assert.equal(s.live, false);
    assert.equal(s.nagrywa, true);
    assert.equal(s.scena, 'PIP');
    assert.equal(s.program, 'CAM_4_WEBBY');
    assert.equal(s.rezyser, null);
    assert.equal(s.recSekundy, 13);
    assert.equal(s.kamery.length, 8);
    assert.equal(s.komunikat.length, 200);
});

// ═══════════════════════════════════════════════════════════════════════════════
//  LISTONOSZ — prawdziwy HTTP: SSE do przeglądarki, 409 gdy nikt nie słucha
// ═══════════════════════════════════════════════════════════════════════════════

function mostProbnik() {
    const app = express();
    app.use(express.json());
    app.get('/api/studio/pilot/strumien', (req, res) => Pilot.podlacz(req, res));
    app.post('/api/studio/pilot/stan', (req, res) => res.json({ success: true, stan: Pilot.przyjmijStan(req.body ?? {}) }));
    app.get('/api/studio/stan', (req, res) => res.json({ success: true, ...Pilot.stanPilota() }));
    app.post('/api/studio/pilot', (req, res) => {
        const w = Pilot.sprawdzPolecenie(req.body ?? {});
        if (!w.ok) return res.status(400).json({ success: false, message: w.blad });
        if (Pilot.sluchaczy() === 0) return res.status(409).json({ success: false, katedraSlucha: false });
        res.json({ success: true, katedraSlucha: true, doszlo: Pilot.rozeslij(w.polecenie) });
    });
    return app;
}

const czekaj = async (f, ile = 400) => { for (let i = 0; i < ile && !(await f()); i++) await new Promise((r) => setTimeout(r, 10)); };

test('pilot przez prawdziwy HTTP: 409 bez Katedry, polecenie dochodzi po podłączeniu', async () => {
    const serwer = mostProbnik().listen(0);
    await new Promise((r) => serwer.once('listening', r));
    const baza = `http://127.0.0.1:${serwer.address().port}`;

    try {
        // 1. Nikt nie słucha — most mówi to WPROST, zamiast udawać, że wysłał.
        const bezKatedry = await fetch(`${baza}/api/studio/pilot`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ polecenie: 'start-transmisje' }),
        });
        assert.equal(bezKatedry.status, 409);
        assert.equal((await bezKatedry.json()).katedraSlucha, false);

        // 2. „Przeglądarka Katedry" wisi na SSE.
        const sterowanie = new AbortController();
        const strumien = await fetch(`${baza}/api/studio/pilot/strumien`, { signal: sterowanie.signal });
        const czytnik = strumien.body.getReader();
        const dekoder = new TextDecoder();
        let bufor = '';
        const czytajDalej = (async () => {
            try {
                for (;;) {
                    const { done, value } = await czytnik.read();
                    if (done) break;
                    bufor += dekoder.decode(value, { stream: true });
                }
            } catch { /* przerwane na końcu testu */ }
        })();

        await czekaj(() => bufor.includes('event: witaj'));
        assert.match(bufor, /event: witaj/, 'powitanie na starcie strumienia');
        assert.equal(Pilot.sluchaczy(), 1);

        // 3. Polecenie z „telefonu" → do przeglądarki.
        const wyslane = await fetch(`${baza}/api/studio/pilot`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ polecenie: 'scena', wartosc: 'PIP' }),
        });
        const wynik = await wyslane.json();
        assert.equal(wynik.success, true);
        assert.equal(wynik.doszlo, 1);

        await czekaj(() => bufor.includes('event: polecenie'));
        // Uwaga: ramka „witaj" też wylicza nazwy poleceń, więc szukanie po samym
        // słowie „scena" trafiłoby w nią. Bierzemy linię, która PARSUJE SIĘ na polecenie.
        const doszlo = bufor.split('\n')
            .filter((l) => l.startsWith('data: '))
            .map((l) => { try { return JSON.parse(l.slice(6)); } catch { return null; } })
            .find((o) => o && o.polecenie === 'scena');
        assert.ok(doszlo, 'polecenie doszło jako zdarzenie SSE');
        assert.equal(doszlo.wartosc, 'PIP');

        // 4. Meldunek z przeglądarki = jedyne źródło prawdy dla telefonu.
        await fetch(`${baza}/api/studio/pilot/stan`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ live: true, nagrywa: false, scena: 'PIP', program: 'ORB', recSekundy: 0 }),
        });
        const widok = await (await fetch(`${baza}/api/studio/stan`)).json();
        assert.equal(widok.katedraSlucha, true);
        assert.equal(widok.stan.live, true);
        assert.equal(widok.stan.program, 'ORB');

        // 5. Przeglądarka znika → stan WRACA do „cisza", żeby telefon nie kłamał.
        //    `abort()` po stronie klienta nie zawsze zrywa gniazdo keep-alive, więc
        //    zamykamy je po stronie serwera — tak samo wygląda to przy restarcie Mostu.
        sterowanie.abort();
        serwer.closeAllConnections();
        await czytajDalej;
        await czekaj(() => Pilot.sluchaczy() === 0);
        assert.equal(Pilot.sluchaczy(), 0, 'most zauważył, że Katedra zniknęła');
        assert.equal(Pilot.stanPilota().stan, null);
    } finally {
        serwer.closeAllConnections();
        await new Promise((r) => serwer.close(r));
    }
});

test('Straż: pilot, stan i spis kanałów wolno telefonowi, zapis klucza NIE', () => {
    assert.equal(czyDlaSparowanych('/api/studio/pilot'), true);
    assert.equal(czyDlaSparowanych('/api/studio/stan'), true);
    assert.equal(czyDlaSparowanych('/api/studio/kanaly'), true);
    // Sekret zostaje przy maszynie Suwerena.
    assert.equal(czyDlaSparowanych('/api/studio/kanaly/yt'), false);
    assert.equal(czyDlaSparowanych('/api/studio/rtmp-key'), false);
    assert.equal(czyDlaSparowanych('/api/studio/pilot/strumien'), false);
});

test('pilot: lista poleceń jest zamknięta i opisana', () => {
    assert.deepEqual(Object.keys(POLECENIA).sort(), [
        'kamera', 'mikrofon', 'mikrofon-urzadzenie', 'orb', 'orb-mozg', 'program', 'rezyser', 'scena',
        'start-nagranie', 'start-transmisje', 'stop-nagranie', 'stop-transmisje',
    ]);
});

// ═══════════════════════════════════════════════════════════════════════════════
//  📡 MULTISTREAM — kanały w skarbcu i argumenty ffmpeg
// ═══════════════════════════════════════════════════════════════════════════════
//
// `StudioRelayService` czyta skarbiec z `process.cwd()`, więc test przenosi się
// do katalogu tymczasowego i ładuje moduł DOPIERO wtedy. Prawdziwy skarbiec
// Suwerena nie jest ani czytany, ani dotykany.

test('multistream: skarbiec, maski i argumenty ffmpeg', async () => {
    const kat = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-relay-'));
    const bylo = process.cwd();
    process.chdir(kat);

    try {
        const m = await import(`../services/StudioRelayService.js?t=${Date.now()}`);

        // ── Stary skarbiec (sprzed multistreamu) nadal nadaje ──
        fs.mkdirSync(path.join(kat, '_OtakOs_Wymiar', 'media'), { recursive: true });
        fs.writeFileSync(
            path.join(kat, '_OtakOs_Wymiar', 'media', 'media_secrets.json'),
            JSON.stringify({ rtmp: { URL: 'rtmp://a.rtmp.youtube.com/live2', STREAM_KEY: 'stary-klucz-4321' } }),
            'utf8',
        );
        const zeStarego = await m.readKanaly();
        assert.equal(zeStarego.length, 1, 'stary klucz przebiera się w jeden kanał');
        assert.equal(zeStarego[0].id, 'yt');
        assert.equal(zeStarego[0].klucz, 'stary-klucz-4321');

        // ── Dopisanie kanałów ──
        await m.zapiszKanal({ nazwa: 'Twitch', url: 'rtmp://live.twitch.tv/app', klucz: 'tw-tajne-5678', wlaczony: true });
        await m.zapiszKanal({ nazwa: 'Kick', url: 'rtmps://x.live-video.net/app', klucz: 'kick-9999', wlaczony: false });

        const cele = await m.celeRtmp();
        assert.equal(cele.length, 2, 'wyłączony Kick nie idzie na antenę');
        assert.deepEqual(cele.map((c) => c.nazwa), ['YouTube Live', 'Twitch']);

        // ── Klucz NIE wychodzi do przeglądarki ──
        const dlaUi = JSON.stringify(m.kanalyDlaUI(await m.readKanaly()));
        assert.ok(!dlaUi.includes('tajne') && !dlaUi.includes('stary-klucz'), 'żaden jawny klucz w widoku UI');
        assert.match(dlaUi, /••••-5678/, 'za to maska jest');

        const status = await m.getStudioStatus();
        assert.equal(status.rtmpConfigured, true);
        assert.equal(status.kanalyCzynne, 2);
        assert.ok(!JSON.stringify(status).includes('tajne'), 'status też bez sekretów');

        // ── Zmiana nazwy BEZ klucza nie kasuje klucza ──
        await m.zapiszKanal({ id: 'yt', nazwa: 'YT główny' });
        const yt = (await m.readKanaly()).find((k) => k.id === 'yt');
        assert.equal(yt.klucz, 'stary-klucz-4321', 'klucz przeżył zmianę nazwy');
        assert.equal(yt.nazwa, 'YT główny');

        // ── Jeden cel: zwykły flv. Wiele: tee z onfail=ignore ──
        const jeden = m.buildRtmpArgs([{ nazwa: 'YT', url: 'rtmp://a/live2/k1' }], { videoKbps: 4500, fps: 30 });
        assert.deepEqual(jeden.slice(-2), ['-f', 'flv', ].concat(['rtmp://a/live2/k1']).slice(1), 'jeden kanał → flv');
        assert.equal(jeden.at(-1), 'rtmp://a/live2/k1');

        const trzy = m.buildRtmpArgs([
            { nazwa: 'YT', url: 'rtmp://a/live2/k1' },
            { nazwa: 'Twitch', url: 'rtmp://b/app/k2' },
            { nazwa: 'Kick', url: 'rtmps://c/app/k3?t=x|y' },
        ], { videoKbps: 4500, fps: 30 });
        assert.equal(trzy.at(-2), 'tee');
        const spec = trzy.at(-1);
        assert.equal(spec.split('[f=flv:onfail=ignore]').length - 1, 3, 'trzy wyjścia');
        assert.match(spec, /rtmps:\/\/c\/app\/k3\?t=x\\\|y/, 'pionowa kreska w adresie uciekła — inaczej rozsypałaby listę');

        // Jedno kodowanie na wszystkie cele (nie trzy komplety libx264 na jednym CPU).
        assert.equal(trzy.filter((a) => a === 'libx264').length, 1);
        // Audio opcjonalne — bez `?` ffmpeg padłby, gdy AudioContext był zawieszony.
        assert.ok(trzy.includes('0:a:0?'));

        // ── Usuwanie ──
        const po = await m.usunKanal('yt');
        assert.ok(!po.some((k) => k.id === 'yt'));
        await assert.rejects(() => m.usunKanal('nie-ma-takiego'), /Nie ma kana/);
    } finally {
        process.chdir(bylo);
        fs.rmSync(kat, { recursive: true, force: true });
    }
});
