// 🎼 MuzykaFlash — atrapa usługi ACE-Music (te same trasy co docs/API.md), prawdziwy dysk.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { utworzMuzykeFlash, zamontujTrasyMuzykiFlash, katalogUtworu, captionUtworu, czytajAlbum, dopiszDoListyAch, ALBUM, ALBUM_ACH } from '../services/MuzykaFlash.js';

const json = (o, status = 200) => ({ ok: status < 400, status, json: async () => o, arrayBuffer: async () => new ArrayBuffer(0) });

function atrapa({ zyje = true, readiness = ['ready'], status = ['running', 'complete'] } = {}) {
    const st = { zyje, readiness: [...readiness], status: [...status], wywolania: [], sesje: [] };
    st.fetch = async (url, o = {}) => {
        const u = new URL(url);
        if (u.pathname === '/api/info') {
            if (!st.zyje) throw new Error('ECONNREFUSED');
            return json({ readiness: st.readiness.length > 1 ? st.readiness.shift() : st.readiness[0] });
        }
        if (u.pathname === '/api/sessions' && o.method === 'POST') { st.sesje.push(JSON.parse(o.body)); return json({ id: 's1', status: 'queued' }, 201); }
        if (u.pathname === '/api/sessions/s1') return json({ id: 's1', status: st.status.length > 1 ? st.status.shift() : st.status[0], error: 'oom' });
        if (u.pathname === '/api/sessions/s1/mp3') return { ok: true, status: 200, arrayBuffer: async () => new TextEncoder().encode('ID3mp3').buffer };
        return json({ error: 'nie ma' }, 404);
    };
    st.uruchom = async (args) => { st.wywolania.push(args.join(' ')); if (args[1] === 'start') st.zyje = true; if (args[1] === 'stop') st.zyje = false; };
    return st;
}

async function katalogi() {
    const d = await fs.mkdtemp(path.join(os.tmpdir(), 'muzyka-flash-'));
    const muz = path.join(d, 'muzyka'), gra = path.join(d, 'gra');
    await fs.mkdir(path.join(gra, 'public', 'katalog'), { recursive: true });
    await fs.writeFile(path.join(gra, 'public', 'katalog', 'pliki.json'), JSON.stringify({ bryly: { a: 'b' }, muzyka: { 'muzyka:x.mp3': 'muzyka/01.mp3' } }));
    return { d, muz, gra };
}

test('czyste: katalog utworu i caption', () => {
    assert.equal(katalogUtworu(7, 'Zimowa Nawa: Świt!'), '007_Zimowa Nawa Swit');
    assert.equal(katalogUtworu(12, ''), '012_Utwor');
    assert.equal(captionUtworu('krótko'), null);
    assert.equal(captionUtworu('ambient, soft piano, 70 bpm'), 'instrumental, ambient, soft piano, 70 bpm');
    assert.equal(captionUtworu('Instrumental lofi beat, warm'), 'Instrumental lofi beat, warm');
});

test('usługa śpi → most ją włącza, robi utwór do albumu i katalogu gry, potem wyłącza', async () => {
    const { muz, gra } = await katalogi();
    const a = atrapa({ zyje: false, readiness: ['warming', 'ready'] });
    const karta = [];
    const m = utworzMuzykeFlash({ katalogMuzyki: muz, katalogGry: gra, fetch: a.fetch, uruchom: a.uruchom, spij: async () => {}, oddajKarte: async (p) => karta.push(p) });
    const w = await m.zrobUtwor({ opis: 'calm ambient pads, cathedral reverb', tytul: 'Nawa', sekundy: 60, seed: 7, zrodlo: { bieg: 'b-1' } });
    assert.deepEqual(a.wywolania, ['service start --staged --quiet', 'service stop --quiet']);
    assert.equal(karta.length, 1);
    assert.deepEqual(a.sesje[0], { caption: 'instrumental, calm ambient pads, cathedral reverb', lyrics: '', duration: 60, seed: 7 });
    assert.equal(w.adres, `muzyka:${ALBUM}/001_Nawa/original.mp3`);
    assert.equal(await fs.readFile(path.join(muz, ALBUM, '001_Nawa', 'original.mp3'), 'utf8'), 'ID3mp3');
    const meta = JSON.parse(await fs.readFile(path.join(muz, ALBUM, '001_Nawa', 'meta.json'), 'utf8'));
    assert.equal(meta.seed, 7); assert.match(meta.licencja, /Flash/); assert.deepEqual(meta.zrodlo, { bieg: 'b-1' });
    assert.equal(w.katalogGry, 'muzyka/room-companion/001.mp3');
    const pj = JSON.parse(await fs.readFile(path.join(gra, 'public', 'katalog', 'pliki.json'), 'utf8'));
    assert.equal(pj.muzyka[w.adres], 'muzyka/room-companion/001.mp3');
    assert.equal(pj.muzyka['muzyka:x.mp3'], 'muzyka/01.mp3');   // stare wpisy zostają
    assert.deepEqual(pj.bryly, { a: 'b' });
    // drugi utwór = następny numer
    const w2 = await m.zrobUtwor({ opis: 'calm ambient pads again', tytul: 'Nawa', seed: 8 });
    assert.equal(w2.nr, 2);
});

test('usługę włączoną ręką zostawiamy; błąd utworu = odrzucenie, bez wpisu w albumie', async () => {
    const { muz } = await katalogi();
    const a = atrapa({ zyje: true, status: ['running', 'failed'] });
    const m = utworzMuzykeFlash({ katalogMuzyki: muz, fetch: a.fetch, uruchom: a.uruchom, spij: async () => {} });
    await assert.rejects(m.zrobUtwor({ opis: 'calm ambient pads, cathedral', tytul: 'X' }), /failed/);
    assert.deepEqual(a.wywolania, []);
    await assert.rejects(fs.readdir(path.join(muz, ALBUM)));
});

test('modele nie wstały → błąd i wyłączenie usługi, którą włączyliśmy', async () => {
    const { muz } = await katalogi();
    const a = atrapa({ zyje: false, readiness: ['failed'] });
    const m = utworzMuzykeFlash({ katalogMuzyki: muz, fetch: a.fetch, uruchom: a.uruchom, spij: async () => {} });
    await assert.rejects(m.zrobUtwor({ opis: 'calm ambient pads, cathedral' }), /failed/);
    assert.deepEqual(a.wywolania, ['service start --staged --quiet', 'service stop --quiet']);
});

test('start zgłosił błąd, ale usługa wstała → utwór powstaje, a usługę i tak wyłączamy', async () => {
    const { muz } = await katalogi();
    const a = atrapa({ zyje: false, readiness: ['ready'] });
    const m = utworzMuzykeFlash({ katalogMuzyki: muz, fetch: a.fetch, spij: async () => {}, uruchom: async (x) => { await a.uruchom(x); if (x[1] === 'start') throw new Error('could not reach the ACE Music service: timeout'); } });
    await m.zrobUtwor({ opis: 'calm ambient pads, cathedral', tytul: 'Mimo błędu' });
    assert.deepEqual(a.wywolania, ['service start --staged --quiet', 'service stop --quiet']);
});

test('🧟 usługa stoi w „failed” → most stawia ją od nowa i robi utwór', async () => {
    const { muz } = await katalogi();
    const a = atrapa({ zyje: true, readiness: ['failed', 'warming', 'ready'] });
    const m = utworzMuzykeFlash({ katalogMuzyki: muz, fetch: a.fetch, uruchom: a.uruchom, spij: async () => {} });
    await m.zrobUtwor({ opis: 'calm ambient pads, cathedral', tytul: 'Po trupie' });
    assert.deepEqual(a.wywolania, ['service stop --quiet', 'service start --staged --quiet', 'service stop --quiet']);
});

test('za krótki opis = odmowa bez dotykania usługi', async () => {
    const a = atrapa();
    const m = utworzMuzykeFlash({ katalogMuzyki: os.tmpdir(), fetch: a.fetch, uruchom: a.uruchom });
    await assert.rejects(m.zrobUtwor({ opis: 'abc' }), /za krótki/);
    assert.equal(a.sesje.length, 0);
});

test('trasy: zlecenie w tle, stan, za krótki opis = 400', async () => {
    const { muz } = await katalogi();
    const a = atrapa();
    const M = utworzMuzykeFlash({ katalogMuzyki: muz, fetch: a.fetch, uruchom: a.uruchom, spij: async () => {} });
    const app = express(); app.use(express.json()); zamontujTrasyMuzykiFlash(app, M);
    const serwer = app.listen(0); const adres = `http://127.0.0.1:${serwer.address().port}`;
    try {
        const zle = await fetch(`${adres}/api/muzyka-flash/utwor`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"opis":"abc"}' });
        assert.equal(zle.status, 400);
        const r = await (await fetch(`${adres}/api/muzyka-flash/utwor`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ opis: 'calm harp and strings', tytul: 'Harfa', sekundy: 5 }) })).json();
        assert.equal(r.zlecenie.stan, 'robi');
        await new Promise((ok) => setTimeout(ok, 50));
        const s = await (await fetch(`${adres}/api/muzyka-flash`)).json();
        assert.equal(s.zlecenia[0].stan, 'gotowe', s.zlecenia[0].powod);
        assert.equal(s.zlecenia[0].utwor.sekundy, 10);   // dolna granica
        assert.equal(s.usluga.readiness, 'ready');
    } finally { serwer.close(); }
});

test('🎼 D3: album ACH SQUER — utwór do albumu Katedry i do listy areny obu gier (public i dist), RooM nietknięty', async () => {
    assert.equal(czytajAlbum(undefined), ALBUM); assert.equal(czytajAlbum('ACH SQUER'), ALBUM_ACH); assert.equal(czytajAlbum('../x'), null);
    assert.deepEqual(dopiszDoListyAch({ menu: { plik: '01.mp3' }, arena: [{ plik: '02.mp3' }, { plik: '05.mp3', tytul: 'stary' }] }, { plik: '05.mp3', tytul: 'nowy' }),
        { menu: { plik: '01.mp3' }, arena: [{ plik: '02.mp3' }, { plik: '05.mp3', tytul: 'nowy' }] });
    assert.deepEqual(dopiszDoListyAch(null, { plik: '01.mp3', tytul: 'a' }), { menu: null, arena: [{ plik: '01.mp3', tytul: 'a' }] });
    const { d, muz, gra } = await katalogi();
    const ach = path.join(d, 'ach-squer');
    await fs.mkdir(path.join(ach, 'public', 'katalog', 'muzyka', 'ach-squer'), { recursive: true });
    await fs.mkdir(path.join(ach, 'dist'), { recursive: true });
    await fs.writeFile(path.join(ach, 'public', 'katalog', 'muzyka', 'ach-squer', 'lista.json'), JSON.stringify({ menu: { plik: '01.mp3', tytul: 'Lobby' }, arena: [] }));
    await fs.mkdir(path.join(muz, ALBUM_ACH, '004_Piedestal'), { recursive: true });
    const a = atrapa();
    const m = utworzMuzykeFlash({ katalogMuzyki: muz, katalogGry: gra, katalogiGryAch: [ach, path.join(d, 'nie-ma')], fetch: a.fetch, uruchom: a.uruchom, spij: async () => {} });
    const w = await m.zrobUtwor({ opis: 'dark forge groove, hand drums', tytul: 'Kuźnia Nocą', sekundy: 60, album: ALBUM_ACH, zrodlo: { reka: 'pracownia-dzwieku' } });
    assert.equal(w.nr, 5); assert.equal(w.album, ALBUM_ACH); assert.equal(w.rola, 'arena'); assert.equal(w.tytulPokaz, 'Kuźnia Nocą');
    assert.equal(w.adres, 'muzyka:ACH SQUER/005_Kuznia Noca/original.mp3');
    assert.equal(w.katalogGry.plik, '05.mp3'); assert.equal(w.katalogGry.gdzie.length, 2);
    for (const baza of ['public', 'dist']) {
        const l = JSON.parse(await fs.readFile(path.join(ach, baza, 'katalog', 'muzyka', 'ach-squer', 'lista.json'), 'utf8'));
        assert.deepEqual(l.arena.at(-1), { plik: '05.mp3', tytul: 'Kuźnia Nocą' });
        assert.equal(await fs.readFile(path.join(ach, baza, 'katalog', 'muzyka', 'ach-squer', '05.mp3'), 'utf8'), 'ID3mp3');
    }
    assert.equal(JSON.parse(await fs.readFile(path.join(ach, 'public', 'katalog', 'muzyka', 'ach-squer', 'lista.json'), 'utf8')).menu.tytul, 'Lobby');
    const pj = JSON.parse(await fs.readFile(path.join(gra, 'public', 'katalog', 'pliki.json'), 'utf8'));
    assert.equal(Object.keys(pj.muzyka).length, 1, 'spis RooM bez zmian');
    await assert.rejects(m.zrobUtwor({ opis: 'calm ambient pads', album: 'Inny' }), /Nieznany album/);
});

test('🎼 D3 trasy: zły album = 400, kolejka najwyżej 3 utwory', async () => {
    const { muz } = await katalogi();
    const a = atrapa({ status: ['running'] });
    const M = utworzMuzykeFlash({ katalogMuzyki: muz, fetch: a.fetch, uruchom: a.uruchom, spij: () => new Promise((ok) => setTimeout(ok, 5)), limitUtworuMs: 200 });
    const app = express(); app.use(express.json()); zamontujTrasyMuzykiFlash(app, M);
    const serwer = app.listen(0); const adres = `http://127.0.0.1:${serwer.address().port}`;
    const post = (b) => fetch(`${adres}/api/muzyka-flash/utwor`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
    try {
        assert.equal((await post({ opis: 'calm harp and strings', album: 'zly' })).status, 400);
        for (let i = 0; i < 3; i++) assert.equal((await post({ opis: 'calm harp and strings', album: 'ACH SQUER', zrodlo: 'pracownia' })).status, 200);
        assert.equal((await post({ opis: 'calm harp and strings', album: 'ACH SQUER' })).status, 429);
        const s = await (await fetch(`${adres}/api/muzyka-flash`)).json();
        assert.deepEqual(s.albumy, ['RooM Companion', 'ACH SQUER', 'One Jo-Puso', 'Kino TeoQuest']); assert.equal(s.zlecenia[0].album, 'ACH SQUER');
    } finally { serwer.close(); await new Promise((ok) => setTimeout(ok, 700)); }
});
