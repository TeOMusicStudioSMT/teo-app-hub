// ✨ Ołtarz Słowa: słowo → przepis .sculta → GLB (services/SlowoSculty.js). Atrapa programu + jeden prawdziwy przebieg Sculty,
// gdy warsztat ma ją zainstalowaną (inaczej ten jeden test jest pomijany — z powodem).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { utworzSlowoSculty, zamontujTrasySlowa, naSlowo } from '../services/SlowoSculty.js';
import { strazMostu } from '../services/StrazMostu.js';

const GLB = Buffer.from('glTF\u0002\u0000\u0000\u0000atrapa', 'latin1');

async function warsztat(t) {
    const k = await fs.mkdtemp(path.join(os.tmpdir(), 'slowo-sculty-'));
    t.after(() => fs.rm(k, { recursive: true, force: true }));
    const przepisy = path.join(k, 'slowa');
    await fs.mkdir(przepisy);
    for (const s of ['klucz', 'kielich']) await fs.writeFile(path.join(przepisy, `${s}.sculta`), `# ${s}\nx = cyl(0.1, 0.2)\n`);
    await fs.writeFile(path.join(przepisy, 'notatka.txt'), 'nie przepis');
    const wywolania = [];
    const uruchom = async (przepis, wyjscie) => { wywolania.push(path.basename(przepis)); await new Promise((r) => setTimeout(r, 30)); await fs.writeFile(wyjscie, GLB); };
    return { k, przepisy, pamiec: path.join(k, 'pamiec'), wywolania, uruchom };
}

test('naSlowo: wielkie litery, spacje i polskie znaki; złe kształty = null', () => {
    assert.equal(naSlowo('  Kielich '), 'kielich');
    assert.equal(naSlowo('ŁÓDŹ'), 'lodz');
    assert.equal(naSlowo('złoty klucz'), 'zloty-klucz');
    for (const zle of ['', '   ', '../klucz', 'a/b', 'klucz.sculta', 'x'.repeat(40), 5, null]) assert.equal(naSlowo(zle), null, String(zle));
});

test('stwórz: liczy raz, drugi raz z pamięci; poprawiony przepis = nowa bryła', async (t) => {
    const w = await warsztat(t);
    const S = utworzSlowoSculty({ przepisy: w.przepisy, pamiec: w.pamiec, uruchom: w.uruchom });
    assert.deepEqual((await S.stan()).slowa, ['kielich', 'klucz']);
    const a = await S.stworz('Klucz');
    assert.equal(a.slowo, 'klucz');
    assert.equal(a.zPamieci, false);
    assert.deepEqual(await fs.readFile(a.plik), GLB);
    const b = await S.stworz('klucz');
    assert.equal(b.zPamieci, true);
    assert.equal(b.plik, a.plik);
    assert.deepEqual(w.wywolania, ['klucz.sculta']);
    await fs.appendFile(path.join(w.przepisy, 'klucz.sculta'), '# poprawka\n');
    const c = await S.stworz('klucz');
    assert.equal(c.zPamieci, false);
    assert.notEqual(c.plik, a.plik);
    assert.equal(w.wywolania.length, 2);
    assert.equal((await fs.readdir(w.pamiec)).filter((f) => f.includes('.tmp')).length, 0, 'bez plików tymczasowych');
});

test('dwa zapytania o to samo słowo naraz = jedno liczenie; różne słowa po kolei', async (t) => {
    const w = await warsztat(t);
    let naraz = 0, max = 0;
    const uruchom = async (p, o) => { naraz++; max = Math.max(max, naraz); await w.uruchom(p, o); naraz--; };
    const S = utworzSlowoSculty({ przepisy: w.przepisy, pamiec: w.pamiec, uruchom });
    const [x, y, z] = await Promise.all([S.stworz('klucz'), S.stworz('klucz'), S.stworz('kielich')]);
    assert.equal(x.plik, y.plik);
    assert.equal(z.slowo, 'kielich');
    assert.deepEqual(w.wywolania.sort(), ['kielich.sculta', 'klucz.sculta']);
    assert.equal(max, 1, 'Sculta liczy jedna naraz');
});

test('odmowy: nieznane słowo 404 z listą, złe 400, brak programu 503, padnięta Sculta 500 bez śmieci', async (t) => {
    const w = await warsztat(t);
    const S = utworzSlowoSculty({ przepisy: w.przepisy, pamiec: w.pamiec, uruchom: w.uruchom });
    await assert.rejects(S.stworz('smok'), (e) => e.kod === 404 && /Nie znam słowa „smok”/.test(e.message) && e.slowa.join() === 'kielich,klucz');
    await assert.rejects(S.stworz('../klucz'), (e) => e.kod === 400);
    const bezProgramu = utworzSlowoSculty({ przepisy: w.przepisy, pamiec: w.pamiec, program: path.join(w.k, 'nie-ma.mjs') });
    assert.equal((await bezProgramu.stan()).program, false);
    await assert.rejects(bezProgramu.stworz('klucz'), (e) => e.kod === 503 && /nie ma programu Sculty/.test(e.message));
    const pada = utworzSlowoSculty({ przepisy: w.przepisy, pamiec: w.pamiec, uruchom: async () => { throw new Error('Sculta: składnia w linii 2'); } });
    await assert.rejects(pada.stworz('kielich'), (e) => e.kod === 500 && /linii 2/.test(e.message));
    const pusta = utworzSlowoSculty({ przepisy: w.przepisy, pamiec: w.pamiec, uruchom: async (_p, o) => { await fs.writeFile(o, ''); } });
    await assert.rejects(pusta.stworz('kielich'), (e) => e.kod === 500 && /nie oddała pliku/.test(e.message));
    assert.deepEqual(await fs.readdir(w.pamiec), [], 'nic nie zostało po porażkach');
});

test('trasy HTTP: lista, stworzenie, plik GLB; obca nazwa pliku = 404', async (t) => {
    const w = await warsztat(t);
    const S = utworzSlowoSculty({ przepisy: w.przepisy, pamiec: w.pamiec, uruchom: w.uruchom });
    const app = express();
    app.use(express.json());
    zamontujTrasySlowa(app, S);
    const serwer = app.listen(0);
    t.after(() => serwer.close());
    const baza = `http://127.0.0.1:${serwer.address().port}`;
    const stan = await (await fetch(`${baza}/api/swiaty-katedry/slowa`)).json();
    assert.deepEqual(stan.slowa, ['kielich', 'klucz']);
    const r = await fetch(`${baza}/api/swiaty-katedry/slowo`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slowo: 'Kielich' }) });
    const j = await r.json();
    assert.equal(r.status, 200);
    assert.match(j.adres, /^\/api\/swiaty-katedry\/slowo\/kielich-[0-9a-f]{8}\.glb$/);
    const plik = await fetch(`${baza}${j.adres}`);
    assert.equal(plik.status, 200);
    assert.equal(plik.headers.get('content-type'), 'model/gltf-binary');
    assert.deepEqual(Buffer.from(await plik.arrayBuffer()), GLB);
    const nieznane = await fetch(`${baza}/api/swiaty-katedry/slowo`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slowo: 'smok' }) });
    assert.equal(nieznane.status, 404);
    assert.deepEqual((await nieznane.json()).slowa, ['kielich', 'klucz']);
    for (const zla of ['..%2F..%2Fsekret.glb', 'kielich.glb', 'kielich-zzzzzzzz.glb']) assert.equal((await fetch(`${baza}/api/swiaty-katedry/slowo/${zla}`)).status, 404, zla);
});

test('Straż: Ołtarz Słowa tylko przy maszynie — z tunelu nawet z kluczem 403', () => {
    const KLUCZ = 'k'.repeat(48);
    const przepusc = (naglowki) => {
        const h = Object.fromEntries(Object.entries({ host: '127.0.0.1:3001', ...naglowki }).map(([k, v]) => [k.toLowerCase(), v]));
        const req = { ip: '127.0.0.1', method: 'POST', path: '/api/swiaty-katedry/slowo', body: {}, query: {}, get: (n) => h[n.toLowerCase()] };
        let status = null, dalej = false;
        const res = { status(s) { status = s; return this; }, json() { return this; } };
        strazMostu({ klucz: () => KLUCZ, zaufane: [] })(req, res, () => { dalej = true; });
        return dalej ? 'dalej' : status;
    };
    assert.equal(przepusc({ origin: 'http://127.0.0.1:3001' }), 'dalej', 'gra podana przez most');
    assert.equal(przepusc({ 'cf-connecting-ip': '1.2.3.4', 'x-teo-klucz': KLUCZ }), 403, 'tunel z kluczem');
});

const WARSZTAT = path.resolve('..', '_OtakOs_AI', 'sculta-warsztat');
const PROGRAM = path.join(WARSZTAT, 'node_modules', 'sculta-3d', 'bin', 'sculta.mjs');
test('prawdziwa Sculta z warsztatu: pięć słów Ołtarza daje GLB', { skip: fsSync.existsSync(PROGRAM) ? false : `nie ma Sculty w warsztacie (${PROGRAM})` }, async (t) => {
    const pamiec = await fs.mkdtemp(path.join(os.tmpdir(), 'slowo-prawdziwe-'));
    t.after(() => fs.rm(pamiec, { recursive: true, force: true }));
    const S = utworzSlowoSculty({ przepisy: path.join(WARSZTAT, 'slowa'), program: PROGRAM, pamiec });
    assert.deepEqual((await S.stan()).slowa, ['dzwon', 'kielich', 'klucz', 'latarnia', 'tron']);
    for (const s of ['klucz', 'kielich', 'dzwon', 'latarnia', 'tron']) {
        const w = await S.stworz(s);
        const b = await fs.readFile(w.plik);
        assert.equal(b.subarray(0, 4).toString('latin1'), 'glTF', s);
        assert.ok(b.length > 10_000, `${s}: ${b.length} B`);
    }
});
