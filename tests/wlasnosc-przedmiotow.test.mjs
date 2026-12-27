import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { utworzPieczecie, zamontujTrasyPieczeci } from '../services/PieczecPrzedmiotu.js';
import { utworzWlasnosc, zamontujTrasyWlasnosci, wstrzyknijPrzystan, zlozKsiege } from '../services/WlasnoscPrzedmiotow.js';

const R = (n, wersja = 1) => ({ id: `teoquest-ruiny:${n}`, wersja, rodzaj: 'relikt', nazwa: { pl: n, en: n }, zrodlo: 'teoquest-ruiny' }), A = 'teoquest-ruiny:serce', B = 'teoquest-ruiny:kartka';
/** Talizman od Stada: przyjęty w Katedrze po wydaniu gry, więc nie ma go w jej katalogu. */
const STADO = [{ id: 'teoquest-stado:latarnia', wersja: 1, rodzaj: 'talizman', nazwa: { pl: 'Latarnia', en: 'Lantern' }, rzadkosc: 'rzadki', cechy: ['iskra', 'moc'], zrodlo: 'teoquest-stado' }, { id: 'obca-gra:miecz', wersja: 1, rodzaj: 'talizman', nazwa: { pl: 'Miecz', en: 'Sword' }, zrodlo: 'obca-gra' }];
async function katedra(t) {
    const kat = await fs.mkdtemp(path.join(os.tmpdir(), 'wlasnosc-')); t.after(() => fs.rm(kat, { recursive: true, force: true }));
    const p = crypto.generateKeyPairSync('ed25519'), pub = p.publicKey.export({ format: 'der', type: 'spki' }).toString('base64'), apki = path.join(kat, 'apki'), wymiar = path.join(kat, 'wymiar');
    for (const g of ['teoquest', 'ach-squer', 'swiaty-katedry']) { await fs.mkdir(path.join(apki, g, 'dist', 'grv'), { recursive: true }); await fs.writeFile(path.join(apki, g, 'dist', 'index.html'), '<head></head>'); }
    const wydaj = (l) => fs.writeFile(path.join(apki, 'teoquest', 'dist', 'grv', 'przedmioty.json'), JSON.stringify({ gra: 'teoquest', wersja: 1, przedmioty: l })); await wydaj([R('serce'), R('kartka')]);
    const cfg = { katalog: wymiar, katalogApek: apki, nick: async () => 'teo-mas', klucz: async () => pub, podpisz: async (x) => crypto.sign(null, Buffer.from(x, 'utf8'), p.privateKey).toString('base64'), katedra: async () => { throw new Error('offline'); }, dodatki: async (gra) => (gra === 'teoquest' ? STADO : []) };
    const pieczecie = utworzPieczecie(cfg); return { W: utworzWlasnosc({ ...cfg, pieczecie }), nowy: () => utworzWlasnosc({ ...cfg, pieczecie }), P: pieczecie, wydaj, plik: path.join(wymiar, 'wlasnosc-grv.json') };
}
const gdzie = async (W) => Object.fromEntries((await W.lista()).map((x) => [x.id.split(':')[1], x.miejsce]));

test('przedmiot przechodzi portalem i wraca; w każdej chwili jest w jednym miejscu', async (t) => {
    const { W, nowy } = await katedra(t), { nowe, przedmioty } = await W.zdobyte({ gra: 'teoquest', ids: [A, B, 'teoquest-ruiny:nie-ma'] });
    assert.deepEqual(nowe, [A, B]); assert.equal(przedmioty[0].token.katedra.nick, 'teo-mas'); const nry = przedmioty.map((x) => x.nr);
    await W.przenies({ z: 'teoquest', do: 'ach-squer', nry }); assert.deepEqual(await gdzie(nowy()), { serce: 'ach-squer', kartka: 'ach-squer' });
    assert.equal((await W.lista({ w: 'teoquest' })).length, 0); assert.equal((await W.lista({ w: 'ach-squer' })).length, 2);
    await W.przenies({ z: 'ach-squer', do: 'swiaty-katedry', nry: [nry[0]] }); assert.deepEqual(await gdzie(W), { serce: 'swiaty-katedry', kartka: 'ach-squer' });
    assert.equal((await W.przywolaj({ gra: 'teoquest' })).przeniesione, 2); assert.deepEqual(await gdzie(W), { serce: 'teoquest', kartka: 'teoquest' }); assert.equal((await W.przywolaj({ gra: 'teoquest' })).przeniesione, 0);
    const h = await W.historia(nry[0]); assert.deepEqual(h.map((r) => r.rodzaj), ['narodziny', 'portal', 'portal', 'przywolanie']); assert.ok(h.every((r) => r.podpisZgodny));
});

test('nie da się powielić: wyścig portali, ponowne zdobycie, nowa wersja katalogu', async (t) => {
    const { W, wydaj } = await katedra(t), nry = (await W.zdobyte({ gra: 'teoquest', ids: [A, B] })).przedmioty.map((x) => x.nr);
    const w = await Promise.allSettled([W.przenies({ z: 'teoquest', do: 'ach-squer', nry }), W.przenies({ z: 'teoquest', do: 'swiaty-katedry', nry })]);
    assert.deepEqual(w.map((x) => x.status).sort(), ['fulfilled', 'rejected']); assert.equal(w.find((x) => x.reason).reason.status, 409);
    await wydaj([R('serce', 2), R('kartka', 2)]); const z = await W.zdobyte({ gra: 'teoquest', ids: [A, B] }); assert.deepEqual(z.nowe, []); assert.equal((await W.lista()).length, 2); assert.ok(z.przedmioty.every((x) => x.miejsce === 'ach-squer'));
    assert.equal((await W.przenies({ z: 'teoquest', do: 'ach-squer', nry })).przeniesione, 0, 'powtórzona prośba nic nie zmienia');
});

test('wszystko albo nic, a błędne prośby nie ruszają księgi', async (t) => {
    const { W, plik } = await katedra(t), nry = (await W.zdobyte({ gra: 'teoquest', ids: [A, B] })).przedmioty.map((x) => x.nr); await W.przenies({ z: 'teoquest', do: 'ach-squer', nry: [nry[0]] }); const przed = await fs.readFile(plik, 'utf8');
    for (const [p, s] of [[{ z: 'teoquest', do: 'swiaty-katedry', nry }, 409], [{ z: 'teoquest', do: 'nie-ma', nry }, 404], [{ z: 'teoquest', do: '../x', nry }, 404], [{ z: 'teoquest', do: 'teoquest', nry }, 400], [{ z: 'teoquest', do: 'ach-squer', nry: [] }, 400], [{ z: 'teoquest', do: 'ach-squer', nry: ['grv-obcy'] }, 404]]) await assert.rejects(W.przenies(p), (e) => e.status === s, JSON.stringify(p));
    assert.equal(await fs.readFile(plik, 'utf8'), przed);
});

test('przerobiona księga: most odmawia i zostawia plik', async (t) => {
    const { W, plik } = await katedra(t), nry = (await W.zdobyte({ gra: 'teoquest', ids: [A] })).przedmioty.map((x) => x.nr); await W.przenies({ z: 'teoquest', do: 'ach-squer', nry });
    const d = JSON.parse(await fs.readFile(plik, 'utf8')); d.ruchy[1].do = 'teoquest'; const zly = JSON.stringify(d); await fs.writeFile(plik, zly);
    await assert.rejects(W.lista(), /niespójna/); await assert.rejects(W.przywolaj({ gra: 'teoquest' }), /niespójna/); assert.equal(await fs.readFile(plik, 'utf8'), zly); assert.throws(() => zlozKsiege([{}]));
    await fs.writeFile(plik, '{'); await assert.rejects(W.zdobyte({ gra: 'teoquest', ids: [B] }), /nieczytelna/); assert.equal(await fs.readFile(plik, 'utf8'), '{');
});

test('trasy i przystań', async (t) => {
    const { W, P } = await katedra(t), app = express(); let lokalny = true; app.use(express.json()); app.use((q, _r, n) => { q.lokalny = lokalny; n(); }); zamontujTrasyPieczeci(app, P); zamontujTrasyWlasnosci(app, W); app.get('/api/grv/:id', (_q, r) => r.status(404).json({}));
    const s = http.createServer(app); await new Promise((r) => s.listen(0, '127.0.0.1', r)); t.after(() => s.close()); const f = async (sc, b) => { const r = await fetch(`http://127.0.0.1:${s.address().port}/api/grv/wlasnosc${sc}`, b ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) } : {}); return { kod: r.status, ...await r.json() }; };
    const z = await f('/zdobyte', { gra: 'teoquest', ids: [A] }), nry = [z.przedmioty[0].nr]; assert.equal((await f('/przenies', { z: 'teoquest', do: 'ach-squer', nry })).przeniesione, 1); const k = await f('/przenies', { z: 'teoquest', do: 'swiaty-katedry', nry }); assert.equal(k.kod, 409); assert.equal(k.gdzieIndziej[0].miejsce, 'ach-squer');
    assert.equal((await f('?w=ach-squer')).przedmioty.length, 1); assert.equal((await f(`/historia/${nry[0]}`)).ruchy.length, 2); lokalny = false; assert.equal((await f('')).kod, 403);
    assert.match(wstrzyknijPrzystan('<head></head>'), /przystan-grv\.js"><\/script><\/head>/); const w = '<head><meta name="grv" content="wlasna"></head>'; assert.equal(wstrzyknijPrzystan(w), w); const raz = wstrzyknijPrzystan('<head></head>'); assert.equal(wstrzyknijPrzystan(raz), raz);
});

test('talizman od Stada dostaje pieczęć i przechodzi portalem; obcy przedmiot z dodatków odpada', async (t) => {
    const { W, P } = await katedra(t), w = await W.zdobyte({ gra: 'teoquest', ids: ['teoquest-stado:latarnia', 'obca-gra:miecz'] }); assert.deepEqual(w.nowe, ['teoquest-stado:latarnia']); assert.equal(w.pominiete[0].id, 'obca-gra:miecz'); assert.match((await P.katalogGry('teoquest')).odrzucone[0].powod, /źródło z innej gry/);
    await W.przenies({ z: 'teoquest', do: 'swiaty-katedry', nry: [w.przedmioty[0].nr] }); const [x] = await W.lista({ w: 'swiaty-katedry' }); assert.deepEqual(x.token.przedmiot.cechy, ['iskra', 'moc'], 'druga gra czyta cechy z pieczęci');
});
