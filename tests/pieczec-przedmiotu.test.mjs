import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { utworzPieczecie, zamontujTrasyPieczeci, kanoniczny, trescPieczeci, skrotPrzedmiotu } from '../services/PieczecPrzedmiotu.js';

const relikt = (n, extra = {}) => ({ id: `teoquest-ruiny:${n}`, wersja: 1, rodzaj: 'relikt', nazwa: { pl: 'Zażółć', en: 'Relic' }, cecha: { efekt: 'tarcza', wartosc: 12 }, zrodlo: 'teoquest-ruiny', ...extra });
const klucze = () => { const p = crypto.generateKeyPairSync('ed25519'); return { publiczny: p.publicKey.export({ format: 'der', type: 'spki' }).toString('base64'), podpisz: async (t) => crypto.sign(null, Buffer.from(t, 'utf8'), p.privateKey).toString('base64') }; };
async function katedra(t, nick, rejestr) {
    const kat = await fs.mkdtemp(path.join(os.tmpdir(), 'pieczec-')); t.after(() => fs.rm(kat, { recursive: true, force: true }));
    const k = klucze(), apki = path.join(kat, 'apki'), plik = path.join(apki, 'teoquest', 'dist', 'grv', 'przedmioty.json');
    const wydaj = async (l) => { await fs.mkdir(path.dirname(plik), { recursive: true }); await fs.writeFile(plik, JSON.stringify({ gra: 'teoquest', wersja: 1, przedmioty: l })); };
    await wydaj([relikt('serce-geody'), relikt('kartka')]); rejestr[nick] = k.publiczny;
    return { kat, k, wydaj, P: utworzPieczecie({ katalog: path.join(kat, 'wymiar'), katalogApek: apki, nick: async () => nick, klucz: async () => k.publiczny, podpisz: k.podpisz, katedra: async (n) => { if (!rejestr[n]) throw new Error(`nie ma „${n}”`); return { nick: n, klucz: rejestr[n] }; } }) };
}

test('kanoniczna postać nie zależy od kolejności pól', () => {
    assert.equal(kanoniczny({ b: [1, { d: 'ż', c: null }], a: true }), '{"a":true,"b":[1,{"c":null,"d":"ż"}]}');
    assert.equal(kanoniczny({ a: 1, b: 2 }), kanoniczny({ b: 2, a: 1 }));
    assert.throws(() => kanoniczny({ a: NaN })); assert.throws(() => kanoniczny({ a: undefined }));
});

test('pieczęć jednej Katedry potwierdza druga; podróbki odpadają', async (t) => {
    const rej = {}, a = await katedra(t, 'teo-mas', rej), b = await katedra(t, 'druga', rej);
    const { token, nowa } = await a.P.pieczetuj({ gra: 'teoquest', id: 'teoquest-ruiny:serce-geody' }); assert.equal(nowa, true);
    const przeniesiony = JSON.parse(JSON.stringify(token));
    assert.deepEqual([(await a.P.sprawdz(przeniesiony)).skad, (await b.P.sprawdz(przeniesiony)).skad], ['ta-katedra', 'rejestr']);
    const zmien = async (f) => { const x = structuredClone(token); await f(x); return (await b.P.sprawdz(x)).stan; };
    assert.equal(await zmien((x) => { x.przedmiot.cecha.wartosc = 999; }), 'falszywy');
    assert.equal(await zmien((x) => { x.przedmiot.cecha.wartosc = 999; x.skrot = skrotPrzedmiotu(x.przedmiot); }), 'falszywy');
    for (const pole of ['gra', 'czas', 'nr']) assert.equal(await zmien((x) => { x[pole] = { gra: 'teterhia', czas: '2020-01-01T00:00:00.000Z', nr: 'grv-0000000000000000' }[pole]; }), 'falszywy', pole);
    // Oszust z własnym kluczem podaje cudzy nick: podpis się zgadza, rejestr nie.
    const o = klucze(); assert.equal(await zmien(async (x) => { x.katedra.klucz = o.publiczny; x.podpis = await o.podpisz(trescPieczeci(x)); }), 'falszywy');
    for (const smiec of [null, 7, 'x', [], {}, { rodzaj: 'grv-przedmiot', wersja: 1 }]) assert.equal((await b.P.sprawdz(smiec)).stan, 'falszywy');
    delete rej['teo-mas']; assert.equal((await b.P.sprawdz(token)).stan, 'niepotwierdzony');
});

test('ta sama treść = jedna pieczęć, także przy równoczesnych prośbach; zmieniona treść = nowa', async (t) => {
    const a = await katedra(t, 'teo-mas', {}), w = await Promise.all([1, 2, 3].map(() => a.P.pieczetuj({ gra: 'teoquest', id: 'teoquest-ruiny:kartka' })));
    assert.equal(new Set(w.map((x) => x.token.nr)).size, 1); assert.equal((await a.P.lista()).length, 1);
    await a.wydaj([relikt('kartka', { wersja: 2 })]); assert.equal((await a.P.pieczetuj({ gra: 'teoquest', id: 'teoquest-ruiny:kartka' })).nowa, true);
    assert.equal((await a.P.sprawdz(w[0].token)).stan, 'potwierdzony', 'stara wersja zostaje ważna');
});

test('katalog: obce, zepsute i zdublowane przedmioty odpadają z powodem; uszkodzony rejestr nie jest nadpisywany', async (t) => {
    const a = await katedra(t, 'teo-mas', {});
    await a.wydaj([relikt('dobry'), relikt('dobry'), { id: 'zly' }, relikt('x', { id: 'teterhia:miecz', zrodlo: 'teterhia' }), relikt('y', { nazwa: { pl: 'tylko pl' } })]);
    const k = await a.P.katalogGry('teoquest'); assert.equal(k.przedmioty.length, 1); assert.equal(k.odrzucone.length, 4);
    await assert.rejects(a.P.katalogGry('../x'), /identyfikator/); await assert.rejects(a.P.katalogGry('nie-ma'), /nie wydaje/);
    const plik = path.join(a.kat, 'wymiar', 'pieczecie-grv.json'); await fs.mkdir(path.dirname(plik), { recursive: true }); await fs.writeFile(plik, '{zepsute');
    await assert.rejects(a.P.pieczetuj({ gra: 'teoquest', id: 'teoquest-ruiny:dobry' })); assert.equal(await fs.readFile(plik, 'utf8'), '{zepsute');
});

test('trasy: wygrywają z /api/grv/:id, treść z żądania jest ignorowana, z tunelu 403', async (t) => {
    const a = await katedra(t, 'teo-mas', {}), app = express(); let lokalny = true;
    app.use(express.json()); app.use((q, _r, n) => { q.lokalny = lokalny; n(); }); zamontujTrasyPieczeci(app, a.P); app.get('/api/grv/:id', (_q, r) => r.status(404).json({ zle: true }));
    const s = http.createServer(app); await new Promise((r) => s.listen(0, '127.0.0.1', r)); t.after(() => s.close());
    const wolaj = async (sc, body) => { const r = await fetch(`http://127.0.0.1:${s.address().port}/api/grv/przedmioty${sc}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}); return { status: r.status, ...await r.json() }; };
    const p = await wolaj('/pieczec', { gra: 'teoquest', id: 'teoquest-ruiny:kartka', przedmiot: relikt('kartka', { cecha: { wartosc: 999 } }) }); assert.equal(p.token.przedmiot.cecha.wartosc, 12);
    assert.equal((await wolaj('/sprawdz', { token: p.token })).stan, 'potwierdzony');
    const l = await wolaj('?gra=teoquest'); assert.deepEqual([l.przedmioty.length, l.pieczecie.length], [2, 1]);
    assert.equal((await wolaj('/pieczec', { gra: 'teoquest', id: 'teoquest-ruiny:miecz' })).status, 404);
    lokalny = false; assert.equal((await wolaj('/pieczec', { gra: 'teoquest', id: 'teoquest-ruiny:kartka' })).status, 403);
});
