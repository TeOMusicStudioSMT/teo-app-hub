// ✨ Wolne słowo na Ołtarzu (Fala 1, F1b): przepis JSON od modelu → walidacja → .sculta składany przez most → GLB.
// Atrapa programu dla przepływu + prawdziwa Sculta z warsztatu (gdy jest) dla skompilowanego przepisu i zalążka.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { sprawdzPrzepis, skompiluj, zalazek, MAKS_CZESCI } from '../services/PrzepisSlowa.js';
import { utworzSlowoSculty, zamontujTrasySlowa } from '../services/SlowoSculty.js';

const DOBRY = {
    czesci: [
        { ksztalt: 'box', wym: [0.3, 0.3, 0.05], poz: [0, 0, 0.025], kolor: [0.5, 0.3, 0.2] },
        { ksztalt: 'cyl', wym: [0.05, 0.4], poz: [0, 0, 0.25], obrot: [0, 0, 30], kolor: [0.9, 0.8, 0.2], metal: 0.9, szorstkosc: 0.3 },
        { ksztalt: 'cone', wym: [0.08, 0, 0.2], poz: [0, 0, 0.55], kolor: [1, 0.4, 0.1], blask: 0.8 },
        { ksztalt: 'torus', wym: [0.12, 0.02], poz: [0, 0, 0.45], obrot: [90, 0, 0], kolor: [1, 1, 1] },
        { ksztalt: 'sphere', wym: [0.06], poz: [0, 0, 0.7] },
    ],
};

test('sprawdzPrzepis: dobry przechodzi, liczby przycięte, tylko znane pola', () => {
    const w = sprawdzPrzepis({ ...DOBRY, load: 'sekret.glb', czesci: [{ ...DOBRY.czesci[0], kod: 'load("x")', wym: [0.30004, 0.3, 0.05] }, ...DOBRY.czesci.slice(1)] });
    assert.equal(w.ok, true, w.bledy.join('; '));
    assert.deepEqual(Object.keys(w.przepis), ['czesci']);
    assert.deepEqual(w.przepis.czesci[0].wym, [0.3, 0.3, 0.05]);
    assert.equal(w.przepis.czesci[0].kod, undefined);
    assert.equal(w.przepis.czesci[4].szorstkosc, 0.5, 'domyślne wartości');
    assert.equal(sprawdzPrzepis(JSON.stringify(DOBRY)).ok, true, 'tekst JSON też');
    assert.equal(sprawdzPrzepis({ czesci: DOBRY.czesci.map((c) => JSON.stringify(c)) }).ok, true, 'części jako napisy JSON (gemma4:e4b)');
    assert.match(sprawdzPrzepis({ czesci: ['kula'] }).bledy[0], /obiektem/);
});

test('sprawdzPrzepis: odmowy z powodem', () => {
    const zle = (c) => sprawdzPrzepis({ czesci: [{ ...DOBRY.czesci[0], ...c }] });
    assert.match(sprawdzPrzepis('nie json').bledy[0], /nie JSON/);
    assert.match(sprawdzPrzepis([]).bledy[0], /obiektem/);
    assert.match(sprawdzPrzepis({ czesci: [] }).bledy[0], /1–16/);
    assert.match(sprawdzPrzepis({ czesci: Array(MAKS_CZESCI + 1).fill(DOBRY.czesci[0]) }).bledy[0], /najwyżej 16/);
    assert.match(zle({ ksztalt: 'load' }).bledy[0], /ksztalt/);
    assert.match(zle({ ksztalt: 'extrude' }).bledy[0], /ksztalt/);
    assert.match(zle({ wym: [0.3, 0.3] }).bledy[0], /box ma 3/);
    assert.deepEqual(sprawdzPrzepis({ czesci: [{ ksztalt: 'cyl', wym: [0.08, 0.3, 0.08] }] }).przepis.czesci[0].wym, [0.08, 0.3], 'nadmiar ucięty (gemma4:e4b)');
    assert.equal(sprawdzPrzepis({ czesci: [{ ksztalt: 'cyl', wym: [0.15, 0.2, 'box'] }] }).ok, true, 'śmieci w nadmiarze też ucięte — liczą się pierwsze');
    assert.match(sprawdzPrzepis({ czesci: [{ ksztalt: 'cyl', wym: ['box', 0.2, 0.1] }] }).bledy[0], /cyl ma 2/);
    assert.match(zle({ wym: [3, 0.3, 0.3] }).bledy[0], /0.005–1.5/);
    assert.match(zle({ wym: [0.3, '0.3', 0.3] }).bledy[0], /box ma 3/);
    assert.match(zle({ poz: [0, 0, 9] }).bledy[0], /poz/);
    assert.match(zle({ obrot: [0, 400, 0] }).bledy[0], /obrot/);
    assert.match(zle({ kolor: [1, 2, 0] }).bledy[0], /kolor/);
    assert.match(zle({ metal: 1.5 }).bledy[0], /metal/);
    assert.match(sprawdzPrzepis({ czesci: [{ ksztalt: 'torus', wym: [0.1, 0.2], poz: [0, 0, 0] }] }).bledy[0], /grubość/);
    assert.equal(sprawdzPrzepis({ czesci: [{ ksztalt: 'cone', wym: [0.1, 0, 0.2] }] }).ok, true, 'szpic stożka (r1 = 0) wolno');
});

test('częściowo: dobre części zostają (≥ 2), złe pominięte z powodem; bez tej opcji odmowa', () => {
    const p = { czesci: [DOBRY.czesci[0], { ksztalt: 'smok' }, DOBRY.czesci[1]] };
    assert.equal(sprawdzPrzepis(p).ok, false);
    const w = sprawdzPrzepis(p, { czesciowo: true });
    assert.equal(w.ok, true);
    assert.equal(w.przepis.czesci.length, 2);
    assert.equal(w.pominiete, 1);
    assert.match(w.bledy[0], /czesci\[1\]/);
    assert.equal(sprawdzPrzepis({ czesci: [DOBRY.czesci[0], { ksztalt: 'smok' }] }, { czesciowo: true }).ok, false, 'jedna dobra część to za mało');
});

test('skompiluj: same liczby i nasze nazwy — bez load i bez tekstu modelu', () => {
    const tekst = skompiluj(sprawdzPrzepis(DOBRY).przepis, 'złoty") | load("x');
    assert.doesNotMatch(tekst, /load\(|"\)/);
    const linie = tekst.trim().split('\n');
    assert.equal(linie.length, 1 + DOBRY.czesci.length);
    for (const l of linie.slice(1)) assert.match(l, /^c\d+ = (box|cyl|cone|sphere|torus)\([\d., =a-z]+\)( \| rot\([-\d., ]+\))? \| move\([-\d., ]+\) \| mat\("m\d+", [a-z=(),.\d ]+\)$/, l);
    assert.match(linie[3], /emissive=\(0\.8,0\.32,0\.08\)/, 'blask = kolor × siła');
});

test('zalążek: ten sam dla tego samego słowa, inny dla innego, przechodzi walidator', () => {
    assert.deepEqual(zalazek('smok'), zalazek('smok'));
    assert.notDeepEqual(zalazek('smok').czesci[1].kolor, zalazek('feniks').czesci[1].kolor);
    assert.equal(sprawdzPrzepis(zalazek('smok')).ok, true);
});

async function warsztat(t, cfg = {}) {
    const k = await fs.mkdtemp(path.join(os.tmpdir(), 'slowo-wolne-'));
    t.after(() => fs.rm(k, { recursive: true, force: true }));
    const przepisy = path.join(k, 'slowa');
    await fs.mkdir(przepisy);
    await fs.writeFile(path.join(przepisy, 'klucz.sculta'), 'x = cyl(0.1, 0.2)\n');
    const wywolania = [];
    const uruchom = async (przepis, wyjscie) => { wywolania.push(await fs.readFile(przepis, 'utf8')); await fs.writeFile(wyjscie, 'glTF-atrapa'); };
    const pamiec = path.join(k, 'pamiec');
    return { pamiec, wywolania, S: utworzSlowoSculty({ przepisy, pamiec, uruchom, ...cfg }) };
}

test('przepływ: nieznane → 404 nowe; zły przepis 422; dobry zapisany; drugi raz bez modelu', async (t) => {
    const { S, pamiec, wywolania } = await warsztat(t);
    await assert.rejects(S.stworz('Złoty Smok'), (e) => e.kod === 404 && e.nowe === true && e.slowa.includes('klucz'));
    await assert.rejects(S.stworz('zloty smok', { przepis: { czesci: [{ ksztalt: 'load' }] } }), (e) => e.kod === 422 && /ksztalt/.test(e.bledy[0]));
    assert.equal(wywolania.length, 0, 'zły przepis nie dochodzi do Sculty');
    const a = await S.stworz('Złoty smok', { przepis: DOBRY, opis: 'złoty smok' });
    assert.equal(a.slowo, 'zloty-smok');
    assert.equal(a.zrodlo, 'model');
    assert.match(wywolania[0], /^c1 = box\(/m);
    const zapis = JSON.parse(await fs.readFile(path.join(pamiec, 'wlasne', 'zloty-smok.json'), 'utf8'));
    assert.equal(zapis.przepis.czesci.length, 5);
    assert.deepEqual((await S.stan()).wlasne, ['zloty-smok']);
    const b = await S.stworz('zloty-smok');
    assert.equal(b.zrodlo, 'wlasne');
    assert.equal(b.zPamieci, true);
    assert.equal(b.sha, a.sha);
    const c = await S.stworz('zloty-smok', { przepis: { czesci: [DOBRY.czesci[0]] } });
    assert.equal(c.sha, a.sha, 'zapamiętany przepis wygrywa z nowym');
    assert.equal(wywolania.length, 1);
});

test('warsztat wygrywa; zalążek nie zapisuje słowa; limit na minutę i liczba słów', async (t) => {
    let teraz = 1_000_000;
    const { S, pamiec } = await warsztat(t, { naMinute: 2, maksWlasnych: 1, zegar: () => teraz });
    assert.equal((await S.stworz('klucz', { przepis: DOBRY })).zrodlo, 'warsztat');
    const z = await S.stworz('feniks', { zalazek: true });
    assert.equal(z.zrodlo, 'zalazek');
    assert.equal(fsSync.existsSync(path.join(pamiec, 'wlasne', 'feniks.json')), false);
    await assert.rejects(S.stworz('feniks'), (e) => e.kod === 404, 'zalążek nie zostaje słowem');
    assert.equal((await S.stworz('feniks', { zalazek: true })).zPamieci, true, 'ten sam zalążek z pamięci nie liczy się do limitu');
    await S.stworz('smok', { przepis: DOBRY });
    await assert.rejects(S.stworz('wilk', { zalazek: true }), (e) => e.kod === 429);
    teraz += 61_000;
    await assert.rejects(S.stworz('wilk', { przepis: DOBRY }), (e) => e.kod === 507);
});

test('trasa HTTP: 404 z nowe, 422 z błędami, 200 ze źródłem', async (t) => {
    const { S } = await warsztat(t);
    const app = express();
    app.use(express.json());
    zamontujTrasySlowa(app, S);
    const serwer = app.listen(0);
    t.after(() => serwer.close());
    const wyslij = (body) => fetch(`http://127.0.0.1:${serwer.address().port}/api/swiaty-katedry/slowo`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const r404 = await wyslij({ slowo: 'smok' });
    assert.equal(r404.status, 404);
    assert.equal((await r404.json()).nowe, true);
    const r422 = await wyslij({ slowo: 'smok', przepis: { czesci: 'nic' } });
    assert.equal(r422.status, 422);
    assert.ok((await r422.json()).bledy.length);
    const r200 = await wyslij({ slowo: 'smok', przepis: DOBRY });
    const j = await r200.json();
    assert.equal(r200.status, 200);
    assert.equal(j.zrodlo, 'model');
    assert.match(j.adres, /^\/api\/swiaty-katedry\/slowo\/smok-[0-9a-f]{8}\.glb$/);
    assert.equal((await (await wyslij({ slowo: 'feniks', zalazek: true })).json()).zrodlo, 'zalazek');
});

const PROGRAM = path.resolve('..', '_OtakOs_AI', 'sculta-warsztat', 'node_modules', 'sculta-3d', 'bin', 'sculta.mjs');
test('prawdziwa Sculta: skompilowany przepis i zalążek dają GLB', { skip: fsSync.existsSync(PROGRAM) ? false : `nie ma Sculty (${PROGRAM})` }, async (t) => {
    const k = await fs.mkdtemp(path.join(os.tmpdir(), 'slowo-wolne-prawdziwe-'));
    t.after(() => fs.rm(k, { recursive: true, force: true }));
    await fs.mkdir(path.join(k, 'slowa'));
    const S = utworzSlowoSculty({ przepisy: path.join(k, 'slowa'), program: PROGRAM, pamiec: path.join(k, 'pamiec') });
    for (const w of [await S.stworz('smok', { przepis: DOBRY }), await S.stworz('feniks', { zalazek: true })]) {
        const b = await fs.readFile(w.plik);
        assert.equal(b.subarray(0, 4).toString('latin1'), 'glTF', w.slowo);
        assert.ok(b.length > 5_000, `${w.slowo}: ${b.length} B`);
    }
});
