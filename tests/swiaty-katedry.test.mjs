// 🌍 Światy Katedry (docs/designs/swiaty-katedry.md): walidator manifestu pokoju i jego bliźniak w grze.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { oczyscManifest, LIMITY } from '../services/SwiatyKatedry.js';

const GRA = path.resolve(process.cwd(), '..', '_OtakOs_Apki', 'swiaty-katedry');
const PLIK_GRY = path.join(GRA, 'src', 'silnik', 'manifest.ts');
const KARCZMA = path.join(GRA, 'public', 'swiaty', 'one-jo-puso', 'pokoje', 'karczma.json');
const jestGra = fsSync.existsSync(PLIK_GRY) && fsSync.existsSync(KARCZMA);
const SKLADNICA = process.env.OTAKOS_SKLADNICA || path.join(process.cwd(), '_OtakOs_Assety');

/** Najmniejszy poprawny pokój — z niego budujemy złe warianty. */
const maly = () => ({
    format: 'pokoj-1', id: 'proba', swiat: 'test', nazwa: 'Próba', wersja: 3,
    wymiary: { x: 10, z: 8, wys: 4 },
    wyglad: { podloga: '#112233', sciany: '#445566', tlo: '#000000' },
    start: { x: 0, z: 2 },
    swiatla: [{ id: 'sw', rodzaj: 'punkt', kolor: '#FFAA00', moc: 3, poz: [0, 3, 0], zasieg: 8 }],
    obiekty: [{ id: 'stol', ksztalt: 'stol', poz: [1, 0, 1], wysokosc: 0.8 }],
    skarby: [{ id: 'nuta', nazwa: 'Nuta', ksztalt: 'kula', poz: [-2, 0.5, -2], wysokosc: 0.3, ukryty: true }],
});
const zmien = (f) => { const m = maly(); f(m); return m; };

const ZLE = {
    'nie obiekt': [null, 'manifest'],
    'lista zamiast obiektu': [[], 'manifest'],
    'zły format': [zmien((m) => { m.format = 'pokoj-2'; }), 'format'],
    'nieznane pole na wierzchu': [zmien((m) => { m.skrypt = 'alert(1)'; }), 'nieznane pole „skrypt”'],
    'nieznane pole w obiekcie': [zmien((m) => { m.obiekty[0].kod = 1; }), 'obiekty[0]: nieznane pole „kod”'],
    'pokój za duży': [zmien((m) => { m.wymiary.x = 61; }), 'wymiary.x'],
    'obiekt poza pokojem': [zmien((m) => { m.obiekty[0].poz = [5.5, 0, 0]; }), 'obiekty[0].poz: poza pokojem'],
    'obiekt pod podłogą': [zmien((m) => { m.obiekty[0].poz = [0, -1, 0]; }), 'wysokość y'],
    'start poza pokojem': [zmien((m) => { m.start.z = 4.5; }), 'start: poza pokojem'],
    'bryła i kształt naraz': [zmien((m) => { m.obiekty[0].bryla = 'skladnica:bryly/a/b.glb'; }), 'dokładnie jedno'],
    'ani bryły, ani kształtu': [zmien((m) => { delete m.obiekty[0].ksztalt; }), 'dokładnie jedno'],
    'bryła spoza Składnicy': [zmien((m) => { delete m.obiekty[0].ksztalt; m.obiekty[0].bryla = 'https://zly.pl/x.glb'; }), 'obiekty[0].bryla'],
    'bryła z wyjściem w górę': [zmien((m) => { delete m.obiekty[0].ksztalt; m.obiekty[0].bryla = 'skladnica:bryly/a/../../x.glb'; }), 'obiekty[0].bryla'],
    'nieznany kształt': [zmien((m) => { m.obiekty[0].ksztalt = 'smok'; }), 'obiekty[0].ksztalt'],
    'zły kolor': [zmien((m) => { m.wyglad.podloga = 'red'; }), 'wyglad.podloga'],
    'pozycja dla otoczenia': [zmien((m) => { m.swiatla[0] = { id: 'o', rodzaj: 'otoczenie', kolor: '#ffffff', moc: 1, poz: [0, 1, 0] }; }), 'nie ma pozycji'],
    'zasięg dla kierunkowego': [zmien((m) => { m.swiatla[0].rodzaj = 'kierunkowe'; }), 'zasięg ma tylko'],
    'światło za mocne': [zmien((m) => { m.swiatla[0].moc = 99; }), 'swiatla[0].moc'],
    'powtórzone id obiektu i skarbu': [zmien((m) => { m.skarby[0].id = 'stol'; }), 'id „stol” powtórzone'],
    'skarb bez nazwy': [zmien((m) => { m.skarby[0].nazwa = '  '; }), 'skarb musi mieć nazwę'],
    'liczba jako tekst': [zmien((m) => { m.obiekty[0].wysokosc = '0.8'; }), 'ma być liczbą'],
    'nieskończoność': [zmien((m) => { m.obiekty[0].obrot = Infinity; }), 'ma być liczbą'],
    'wersja ułamkowa': [zmien((m) => { m.wersja = 1.5; }), 'wersja'],
    'zła akcja': [zmien((m) => { m.obiekty[0].akcja = { rodzaj: 'skrypt', kod: 'x' }; }), 'akcja.rodzaj'],
    'pole obce w akcji': [zmien((m) => { m.obiekty[0].akcja = { rodzaj: 'opis', tekst: 'a', dialog: 'b' }; }), 'nieznane pole „dialog”'],
    'muzyka z wyjściem w górę': [zmien((m) => { m.muzyka = { plik: 'muzyka:../../sekret.mp3' }; }), 'muzyka.plik'],
    'muzyka nie dźwiękiem': [zmien((m) => { m.muzyka = { plik: 'muzyka:a.exe' }; }), 'muzyka.plik'],
    'za dużo obiektów': [zmien((m) => { m.obiekty = Array.from({ length: LIMITY.obiektow + 1 }, (_, i) => ({ id: `o${i}`, ksztalt: 'kula', poz: [0, 0, 0], wysokosc: 0.2 })); }), `najwyżej ${LIMITY.obiektow}`],
    'bez nazwy': [zmien((m) => { m.nazwa = ''; }), 'pokój musi mieć nazwę'],
};

test('mały pokój przechodzi i dostaje wartości domyślne', () => {
    const w = oczyscManifest(maly());
    assert.equal(w.ok, true, w.bledy.join('\n'));
    assert.equal(w.manifest.swiatla[0].kolor, '#ffaa00', 'kolor sprowadzony do małych liter');
    assert.deepEqual(w.manifest.obiekty[0], { id: 'stol', nazwa: '', bryla: null, ksztalt: 'stol', kolor: null, poz: [1, 0, 1], obrot: 0, wysokosc: 0.8, kolizja: true, akcja: null });
    assert.equal(w.manifest.wyglad.sufit, null);
    assert.equal(w.manifest.muzyka, null);
    assert.deepEqual(oczyscManifest(w.manifest).manifest, w.manifest, 'kanoniczny: drugie czyszczenie nic nie zmienia');
});

for (const [nazwa, [wejscie, oczekiwane]] of Object.entries(ZLE)) {
    test(`odrzuca: ${nazwa}`, () => {
        const w = oczyscManifest(wejscie);
        assert.equal(w.ok, false);
        assert.equal(w.manifest, null);
        assert.ok(w.bledy.some((b) => b.includes(oczekiwane)), `brak „${oczekiwane}” w: ${w.bledy.join(' | ')}`);
        assert.ok(w.bledy.length <= LIMITY.bledow);
    });
}

test('bliźniak: oczyscManifest mostu = oczyscManifest gry (wynik i komunikaty)', { skip: !jestGra && 'brak gry swiaty-katedry obok Katedry' }, async () => {
    const gra = await import(pathToFileURL(PLIK_GRY).href);   // Node 25: TypeScript bez typów
    const karczma = JSON.parse(await fs.readFile(KARCZMA, 'utf8'));
    const inne = [];
    for (const s of fsSync.readdirSync(path.join(GRA, 'public', 'swiaty'))) for (const f of fsSync.readdirSync(path.join(GRA, 'public', 'swiaty', s, 'pokoje'))) inne.push(JSON.parse(fsSync.readFileSync(path.join(GRA, 'public', 'swiaty', s, 'pokoje', f), 'utf8')));
    const wejscia = [maly(), karczma, ...inne, ...Object.values(ZLE).map(([w]) => w), undefined, 42, { format: 'pokoj-1' }];
    for (const w of wejscia) assert.deepEqual(oczyscManifest(w), gra.oczyscManifest(w), JSON.stringify(w)?.slice(0, 200));
    for (const k of ['FORMAT', 'LIMITY', 'KSZTALTY', 'RODZAJE_SWIATLA', 'RODZAJE_AKCJI']) {
        assert.deepEqual(gra[k], (await import('../services/SwiatyKatedry.js'))[k], `stała ${k}`);
    }
});

const SWIATY = path.join(GRA, 'public', 'swiaty');
const MUZYKA = process.env.OTAKOS_MUZYKA || path.join(process.cwd(), '_OtakOs_Muzyka');
const czytaj = async (p) => JSON.parse(await fs.readFile(p, 'utf8'));

test('każdy pokój każdego świata: manifest przechodzi, dialogi, przejścia, bryły i muzyka istnieją', { skip: !jestGra && 'brak gry swiaty-katedry obok Katedry' }, async () => {
    const swiaty = (await fs.readdir(SWIATY, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
    assert.ok(swiaty.length >= 3, `światy: ${swiaty.join(', ')}`);
    const pokoje = new Map();   // "swiat/pokoj" → manifest
    for (const s of swiaty) {
        const swiat = await czytaj(path.join(SWIATY, s, 'swiat.json'));
        assert.equal(swiat.id, s, `${s}/swiat.json: id`);
        for (const plik of await fs.readdir(path.join(SWIATY, s, 'pokoje'))) {
            const w = oczyscManifest(await czytaj(path.join(SWIATY, s, 'pokoje', plik)));
            assert.equal(w.ok, true, `${s}/${plik}:\n${w.bledy.join('\n')}`);
            assert.equal(`${w.manifest.swiat}/${w.manifest.id}.json`, `${s}/${plik}`, 'manifest zgodny z położeniem pliku');
            pokoje.set(`${s}/${w.manifest.id}`, w.manifest);
        }
        assert.ok(pokoje.has(`${s}/${swiat.start}`), `${s}: pokój startowy ${swiat.start}`);
        for (const p of swiat.pokoje ?? []) assert.ok(pokoje.has(`${s}/${p}`), `${s}: pokój z listy ${p}`);
    }
    const jestSkladnica = fsSync.existsSync(path.join(SKLADNICA, 'bryly'));
    const jestMuzyka = fsSync.existsSync(MUZYKA);
    for (const [gdzie, m] of pokoje) {
        const dialogi = await czytaj(path.join(SWIATY, m.swiat, 'dialogi.json')).catch(() => ({}));
        for (const o of m.obiekty) {
            const a = o.akcja;
            if (a?.rodzaj === 'dialog') {
                const d = dialogi[a.dialog];
                assert.ok(d?.wezly?.[d.start], `${gdzie}/${o.id}: dialog „${a.dialog}” z węzłem startowym`);
                for (const [n, wezel] of Object.entries(d.wezly)) for (const op of wezel.opcje ?? []) {
                    assert.ok(op.dalej === null || d.wezly[op.dalej], `${gdzie}: dialog ${a.dialog}/${n} → „${op.dalej}” nie istnieje`);
                }
            }
            if (a?.rodzaj === 'przejscie') assert.ok(pokoje.has(`${a.swiat ?? m.swiat}/${a.pokoj}`), `${gdzie}/${o.id}: przejście donikąd (${a.swiat ?? m.swiat}/${a.pokoj})`);
        }
        if (jestSkladnica) for (const b of [...m.obiekty, ...m.skarby].map((o) => o.bryla).filter(Boolean)) {
            const [, id, plik] = b.match(/^skladnica:bryly\/([^/]+)\/(.+)$/);
            assert.ok(fsSync.existsSync(path.join(SKLADNICA, 'bryly', id, plik)), `${gdzie}: brak w Składnicy: ${b}`);
        }
        if (jestMuzyka && m.muzyka) assert.ok(fsSync.existsSync(path.join(MUZYKA, m.muzyka.plik.replace(/^muzyka:/, ''))), `${gdzie}: brak muzyki ${m.muzyka.plik}`);
    }
});
