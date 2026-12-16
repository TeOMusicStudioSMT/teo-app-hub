// 🎬 Studio Eskapad AI, R1: paczka biegu Towarzysza (nagranie.webm + events.json) w kolejce mostu.
// Prawdziwy dysk (katalog tymczasowy) i prawdziwy HTTP (Express); bez modelu, ffmpeg i sieci.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import express from 'express';
import { utworzEskapady, zamontujTrasyEskapad, oczyscZdarzenia, ID_ESKAPADY } from '../services/Eskapady.js';
import { SCIEZKI_TYLKO_LOKALNE } from '../services/StrazMostu.js';

const zdarzeniaBiegu = () => ({
    wersja: 1,
    bieg: { swiat: 'one-jo-puso', pokoj: 'mini-katedra', nazwaPokoju: 'Mini Katedra', silnik: 'lokalny', model: 'gemma4:e4b', cialo: 'fungibulba', jezyk: 'pl', start: '2026-12-16T13:00:00.000Z' },
    zdarzenia: [
        { t: 0, typ: 'start' },
        { t: 1200, typ: 'mysli' },
        { t: 3400, typ: 'ruch', krok: 1, ruch: 'podejdź: Ołtarz Słowa', mysl: 'Zobaczę, co mówi ołtarz.' },
        { t: 9100, typ: 'wynik', krok: 1, ok: true, postep: true, tekst: 'Podchodzisz do ołtarza.' },
        { t: 12000, typ: 'wyjscie', tekst: 'Drzwi do Sali Portalu' },
    ],
    wynik: { powod: 'wyjscie', kroki: 1, odkrycia: 1, dlugoscMs: 12000, opis: 'Towarzysz wyszedł drzwiami.' },
});

async function proba() {
    const katalog = await fs.mkdtemp(path.join(os.tmpdir(), 'eskapady-'));
    const wiesci = [];
    const E = utworzEskapady({ katalog, szyna: { nadaj: async (z) => { wiesci.push(z); } } });
    const app = express();
    app.use(express.json({ limit: '5mb' }));
    zamontujTrasyEskapad(app, E, { maxNagraniaMb: 1 });
    const serwer = await new Promise((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
    const adres = `http://127.0.0.1:${serwer.address().port}`;
    return { katalog, E, wiesci, adres, koniec: async () => { serwer.close(); await fs.rm(katalog, { recursive: true, force: true }); } };
}

test('pełna droga: załóż → nagranie (strumień) → events.json → paczka gotowa w kolejce', async () => {
    const p = await proba();
    try {
        const r1 = await (await fetch(`${p.adres}/api/eskapady`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ swiat: 'one-jo-puso', pokoj: 'mini-katedra', nazwaPokoju: 'Mini Katedra', silnik: 'lokalny', model: 'gemma4:e4b', cialo: 'fungibulba' }) })).json();
        assert.equal(r1.success, true);
        const id = r1.paczka.id;
        assert.match(id, ID_ESKAPADY);
        assert.equal(r1.paczka.stan, 'nagrywa');

        const webm = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(200_000, 7)]);
        const r2 = await (await fetch(`${p.adres}/api/eskapady/${id}/nagranie`, { method: 'PUT', headers: { 'Content-Type': 'video/webm;codecs=vp9' }, body: webm })).json();
        assert.equal(r2.success, true, r2.message);
        assert.equal(r2.paczka.pliki.nagranie.bajty, webm.length);
        assert.equal(r2.paczka.stan, 'nagrywa', 'bez scenariusza jeszcze nie gotowa');

        const r3 = await (await fetch(`${p.adres}/api/eskapady/${id}/zdarzenia`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(zdarzeniaBiegu()) })).json();
        assert.equal(r3.success, true, r3.message);
        assert.equal(r3.paczka.stan, 'gotowa');
        assert.deepEqual(r3.paczka.kolejka, { zebra: 'czeka', montaz: 'czeka', impresariat: 'czeka' });
        assert.equal(r3.paczka.wynik.powod, 'wyjscie');

        const dir = path.join(p.katalog, 'eskapady', id);
        assert.deepEqual((await fs.readdir(dir)).sort(), ['events.json', 'nagranie.webm', 'paczka.json']);
        assert.equal((await fs.readFile(path.join(dir, 'nagranie.webm'))).equals(webm), true, 'plik bajt w bajt');
        const ev = JSON.parse(await fs.readFile(path.join(dir, 'events.json'), 'utf8'));
        assert.equal(ev.zdarzenia[2].mysl, 'Zobaczę, co mówi ołtarz.');
        assert.equal(p.wiesci.length, 1, 'jedna wieść na szynie, gdy paczka gotowa');

        const lista = await (await fetch(`${p.adres}/api/eskapady`)).json();
        assert.equal(lista.eskapady[0].id, id);
    } finally { await p.koniec(); }
});

test('odmowy: zły typ, za duże, puste, złe id, nieznana eskapada, śmieci w events.json', async () => {
    const p = await proba();
    try {
        const { paczka } = await (await fetch(`${p.adres}/api/eskapady`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pokoj: 'karczma' }) })).json();
        const put = (sciezka, typ, body) => fetch(`${p.adres}/api/eskapady/${sciezka}`, { method: 'PUT', headers: { 'Content-Type': typ }, body });
        assert.equal((await put(`${paczka.id}/nagranie`, 'video/mp4', Buffer.alloc(5000))).status, 400);
        assert.equal((await put(`${paczka.id}/nagranie`, 'video/webm', Buffer.alloc(2 * 1024 * 1024))).status, 413, 'ponad limit 1 MB');
        assert.equal((await put(`${paczka.id}/nagranie`, 'video/webm', Buffer.alloc(100))).status, 400, 'puste');
        assert.equal((await put('..%2F..%2Fetc/nagranie', 'video/webm', Buffer.alloc(5000))).status, 400);
        assert.equal((await put('esk-20261216-130000-x-abcdef/zdarzenia', 'application/json', JSON.stringify(zdarzeniaBiegu()))).status, 404);
        const zle = zdarzeniaBiegu(); zle.zdarzenia.push({ t: 5, typ: 'wynik' });
        assert.equal((await put(`${paczka.id}/zdarzenia`, 'application/json', JSON.stringify(zle))).status, 400, 'czas się cofa');
        assert.deepEqual((await fs.readdir(path.join(p.katalog, 'eskapady', paczka.id))).sort(), ['paczka.json'], 'po odmowach nic nie zostało (bez .tmp)');
    } finally { await p.koniec(); }
});

test('oczyscZdarzenia: tnie długie teksty i nieznane pola, zna typy', () => {
    const w = zdarzeniaBiegu();
    w.zdarzenia[2].mysl = 'x'.repeat(2000);
    w.zdarzenia[2].sekret = 'nie';
    w.bieg.pokoj = '../zly';
    const c = oczyscZdarzenia(w);
    assert.equal(c.zdarzenia[2].mysl.length, 500);
    assert.equal('sekret' in c.zdarzenia[2], false);
    assert.equal(c.bieg.pokoj, '');
    assert.throws(() => oczyscZdarzenia({ wersja: 1, zdarzenia: [{ t: 0, typ: 'eval' }] }), /nieznany typ/);
    assert.throws(() => oczyscZdarzenia({ wersja: 2, zdarzenia: [] }), /wersja/);
});

test('Straż: eskapady tylko przy maszynie', () => {
    assert.equal(SCIEZKI_TYLKO_LOKALNE.some((x) => '/api/eskapady/esk-1/nagranie'.startsWith(x)), true);
    assert.equal(SCIEZKI_TYLKO_LOKALNE.some((x) => '/api/eskapady-zebra/esk-1/film/pionowy'.startsWith(x)), true, 'R2: komentarz i filmy też');
});

test('duch: odcinek bez nagrania po 6 h = porzucona (z powodem), nagranie już nie wejdzie; świeży i gotowy nietknięte', async () => {
    const katalog = await fs.mkdtemp(path.join(os.tmpdir(), 'eskapady-duch-'));
    try {
        let zegar = new Date('2026-12-16T10:00:00Z');
        const E = utworzEskapady({ katalog, teraz: () => zegar });
        const duch = await E.zaloz({ pokoj: 'karczma' });
        const zywy = await E.zaloz({ pokoj: 'latarnia' });
        zegar = new Date('2026-12-16T15:59:00Z');
        assert.equal((await E.paczka(duch.id)).stan, 'nagrywa', 'przed 6 h jeszcze może dojść');
        zegar = new Date('2026-12-16T16:01:00Z');
        const p = await E.paczka(duch.id);
        assert.equal(p.stan, 'porzucona');
        assert.match(p.powod, /nie dotarło/);
        assert.equal(JSON.parse(await fs.readFile(path.join(katalog, 'eskapady', duch.id, 'paczka.json'), 'utf8')).stan, 'porzucona', 'zapisane na dysku');
        const { Readable } = await import('node:stream');
        await assert.rejects(E.nagranie(duch.id, Readable.from([Buffer.alloc(4000)]), { typ: 'video/webm' }), /porzucona/);
        assert.deepEqual((await E.lista()).map((x) => x.stan).sort(), ['porzucona', 'porzucona'], 'drugi też minął 6 h bez nagrania');
        void zywy;
    } finally { await fs.rm(katalog, { recursive: true, force: true }); }
});
