// 🪙 Sakiewka gier: jedno saldo dla wszystkich gier, klucz raz, limit dnia, zakup i awaria w środku (prawdziwy dysk, trasy HTTP).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { utworzSakiewke, zamontujTrasySakiewki } from '../services/SakiewkaGier.js';
import { SCIEZKI_TYLKO_LOKALNE } from '../services/StrazMostu.js';

async function katedra(o = {}) {
    const kat = await fs.mkdtemp(path.join(os.tmpdir(), 'sakiewka-')); for (const g of ['teoquest', 'ach-squer']) { await fs.mkdir(path.join(kat, 'apki', g, 'dist'), { recursive: true }); await fs.writeFile(path.join(kat, 'apki', g, 'dist', 'index.html'), 'gra'); }
    const wezly = { skarbiec: 'INFINITE', wezel: 100 }, ruchy = [], zegar = { t: Date.parse('2026-12-26T12:00:00Z') };
    const cfg = { katalog: kat, katalogApek: path.join(kat, 'apki'), limit: 40, teraz: () => zegar.t, ksiega: { wlasciciel: async () => (o.bez ? null : 'wezel'), zarzadca: async () => 'skarbiec', saldo: async (w) => wezly[w], przelej: async (od, d, ile, n) => { if (o.pada?.()) throw new Error('księga zajęta'); if (od !== 'skarbiec') wezly[od] -= ile; if (d !== 'skarbiec') wezly[d] += ile; ruchy.push([od, d, ile, n]); } } };
    return { kat, wezly, ruchy, zegar, S: utworzSakiewke(cfg), nowa: () => utworzSakiewke(cfg) };
}
const zn = (n, ile) => ({ klucz: `teoquest:proba:${n}`, ile, za: 'TeoQuest: echa' });

test('znalezione GRV trafiają do salda właściciela raz, także po restarcie i przy powtórce', async () => {
    const k = await katedra(); let w = await k.S.zysk({ gra: 'teoquest', wpisy: [zn(1, 3), zn(2, 5)] }); assert.deepEqual([w.saldo, w.dodano, w.dzis, w.limit], [108, 8, 8, 40]); assert.deepEqual(k.ruchy[0].slice(0, 3), ['skarbiec', 'wezel', 8]);
    w = await k.nowa().zysk({ gra: 'teoquest', wpisy: [zn(1, 3), zn(3, 1), zn(3, 1)] }); assert.equal(w.saldo, 109); assert.deepEqual(w.przyjete, ['teoquest:proba:1', 'teoquest:proba:3', 'teoquest:proba:3']);
});
test('limit dnia jest osobny dla każdej gry, a nadwyżka czeka do jutra', async () => {
    const k = await katedra(); let w = await k.S.zysk({ gra: 'teoquest', wpisy: [zn(1, 30), zn(2, 20), zn(3, 10)] }); assert.deepEqual([w.przyjete.length, w.czekaja, w.saldo], [2, ['teoquest:proba:2'], 140]);
    assert.equal((await k.S.zysk({ gra: 'ach-squer', wpisy: [{ klucz: 'ach-squer:runda-1', ile: 7 }] })).saldo, 147); k.zegar.t += 864e5; w = await k.S.zysk({ gra: 'teoquest', wpisy: [zn(2, 20)] }); assert.deepEqual([w.saldo, w.dzis], [167, 20]); assert.deepEqual((await k.S.stan()).dzis, { teoquest: 20, 'ach-squer': 0 });
});
test('zakup schodzi z tego samego salda; za mało, zła kwota, cudza gra i brak właściciela = odmowa z powodem', async () => {
    const k = await katedra(); assert.equal((await k.S.wydaj({ gra: 'teoquest', klucz: 'teoquest:zakup:1', ile: 15, za: 'materiały' })).saldo, 85); assert.deepEqual(await k.S.wydaj({ gra: 'teoquest', klucz: 'teoquest:zakup:1', ile: 15 }), { saldo: 85, juz: true });
    await assert.rejects(k.S.wydaj({ gra: 'teoquest', klucz: 'teoquest:zakup:2', ile: 999 }), /Za mało GRV: masz 85/); for (const ile of [0, -5, 1.5, '7']) await assert.rejects(k.S.wydaj({ gra: 'teoquest', klucz: 'teoquest:zakup:3', ile }), /od 1 do/); for (const ile of [0, 51, 2.5]) await assert.rejects(k.S.zysk({ gra: 'teoquest', wpisy: [zn(9, ile)] }), /od 1 do 50/);
    await assert.rejects(k.S.zysk({ gra: '../sekrety', wpisy: [zn(1, 1)] }), /Tej gry nie ma/); await assert.rejects((await katedra({ bez: true })).S.stan(), /nie ma jeszcze właściciela/); assert.equal(k.wezly.wezel, 85);
});
test('księga odmówiła w środku: znalezisko nie przepada i nie liczy się dwa razy; uszkodzony dziennik zatrzymuje pracę', async () => {
    let pada = true; const k = await katedra({ pada: () => pada }); await assert.rejects(k.S.zysk({ gra: 'teoquest', wpisy: [zn(1, 4)] }), /księga zajęta/); assert.equal(k.wezly.wezel, 100); pada = false; assert.equal((await k.S.zysk({ gra: 'teoquest', wpisy: [zn(1, 4)] })).saldo, 104);
    await fs.writeFile(path.join(k.kat, 'sakiewka-gier.json'), '{zepsute'); await assert.rejects(k.S.zysk({ gra: 'teoquest', wpisy: [zn(2, 4)] }), /nieczytelny/); assert.equal(k.wezly.wezel, 104);
});
test('trasy HTTP oddają saldo i kod błędu, a Straż trzyma je przy maszynie', async () => {
    const k = await katedra(), app = express(); app.use(express.json()); zamontujTrasySakiewki(app, k.S); app.get('/api/grv/:id', (_q, r) => r.status(404).json({ message: 'węzeł' })); const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); }), b = `http://127.0.0.1:${srv.address().port}/api/grv/gry`;
    try { assert.equal((await (await fetch(b)).json()).saldo, 100); const r = await fetch(`${b}/zysk`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gra: 'teoquest', wpisy: [zn(1, 2)] }) }); assert.deepEqual([(await r.json()).saldo, r.status], [102, 200]); const m = await fetch(`${b}/wydaj`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gra: 'teoquest', klucz: 'teoquest:zakup:9', ile: 500 }) }); assert.deepEqual([m.status, (await m.json()).kod], [402, 'ZA_MALO']); } finally { srv.close(); }
    for (const s of ['/api/grv/gry', '/api/teoquest/']) assert.ok(SCIEZKI_TYLKO_LOKALNE.includes(s), s);
});
