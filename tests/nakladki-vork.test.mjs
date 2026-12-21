// ⚡ Nakładki vork: sceny z danych biegu (czyste), belka na żywo (prawdziwy vork, gdy jest), trasy i Straż.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { scenaBiegu, scenaBelki, podsumowanieBiegu, tokenyBiegu, czystyTekst, utworzNakladkiVork, zamontujTrasyNakladekVork, znajdzVork } from '../services/NakladkiVork.js';
import { SCIEZKI_TYLKO_LOKALNE } from '../services/StrazMostu.js';

const dane = {
    mysli: [{ t: 3, d: 6, tekst: 'Najpierw zajrzę na ladę 🤔', ruch: 'podejdz(lada)' }, { t: 7, d: 6, tekst: 'Teraz stół.', ruch: 'uzyj(stol)' }, { t: 500, d: 5, tekst: 'poza wycinkiem' }],
    karty: [{ t: 4, d: 4, tekst: 'Mini-Sklep: zakupy GRV robi człowiek.', ok: true, postep: false }, { t: 9, d: 4, tekst: 'Nie zrozumiałem', ok: false }],
    komentarz: [{ t: 5, d: 4, kto: 'zebra', imie: 'Gol Donna', tekst: 'Patrzcie, lada!', kolor: '#f5f5f5' }],
};

test('czystyTekst: bez emoji i sterujących, polskie znaki zostają', () => {
    assert.equal(czystyTekst('Zażółć 🤔 gęślą\n jaźń ✨'), 'Zażółć gęślą jaźń');
});

test('scenaBiegu: myśli, karty, komentarz w oknach czasu, nachodzące skrócone, poza wycinkiem odpada', () => {
    const s = scenaBiegu(dane, { tytul: 'Mini Katedra', podtytul: 'RooM Companion · gemma', podsumowanie: '15 kroków', sekundy: 20, plyta: 'plyta.mp4' });
    assert.equal(s.render.duration, 20); assert.equal(s.images.plyta.file, 'plyta.mp4'); assert.equal(s.render.background, '#000000');
    const nazwy = s.nodes.map((n) => n.name).filter(Boolean);
    assert.deepEqual(nazwy.filter((n) => n.startsWith('mysl')).length, 2);
    const m0 = s.nodes.find((n) => n.name === 'mysl-0');
    assert.deepEqual(m0.active, [3, 6.85]);   // skrócona do następnej myśli − 0,15 s
    assert.equal(m0.children[3].content, 'Najpierw zajrzę na ladę');
    assert.match(m0.children[2].content, /MYŚL AI · podejdz\(lada\)/);
    const zla = s.nodes.find((n) => n.name?.startsWith('karta') && n.children[2].content === 'WIDZI · SŁYSZY' && n.children[1].fill === '#ff8a7a');
    assert.ok(zla, 'porażka rysowana na czerwono');
    assert.ok(nazwy.includes('tytul') && nazwy.includes('podsumowanie'));
    // wycinek od 5 s: czasy przesunięte, przezroczyste bez płyty
    const w = scenaBiegu(dane, { sekundy: 10, od: 5 });
    assert.equal(w.render.background, 'transparent'); assert.equal(w.images, undefined);
    assert.deepEqual(w.nodes.find((n) => n.name?.startsWith('mysl')).active, [-2, 1.85]);
});

test('tokeny: tylko z zapisu biegu; podsumowanie mówi uczciwie o braku licznika', () => {
    const ev = { bieg: { model: 'gemma4:e4b' }, wynik: { kroki: 15, odkrycia: 0, dlugoscMs: 1103490 } };
    assert.equal(tokenyBiegu(ev), null);
    assert.equal(podsumowanieBiegu(ev), '15 kroków · 0 odkryć · 18 min 23 s · gemma4:e4b · ten bieg nie liczył tokenów');
    const zl = { ...ev, zdarzenia: [{ zuzycie: { wejscie: 1000, wyjscie: 500 } }, { zuzycie: { wejscie: 3596, wyjscie: 2268 } }] };
    assert.deepEqual(tokenyBiegu(zl), { wejscie: 4596, wyjscie: 2768, razem: 7364 });
    assert.match(podsumowanieBiegu(zl), /7 364 tokenów \(4 596 wejście \/ 2 768 wyjście\)/);
    assert.match(podsumowanieBiegu({ ...ev, wynik: { ...ev.wynik, zuzycie: { wejscie: 10, wyjscie: 5 } } }, { en: true }), /15 tokens/);
});

test('scenaBelki: przezroczysta, podpis wielkimi, pusty tekst = odmowa', () => {
    const s = scenaBelki({ tekst: 'Pytanie z czatu?', kto: 'Rada', podpis: 'czat' });
    assert.equal(s.render.background, 'transparent');
    assert.equal(s.nodes[0].children[2].content, 'RADA · CZAT');
    assert.throws(() => scenaBelki({ tekst: '🤔' }), /bez tekstu/);
});

test('trasy: bez vork 503 z powodem; zły format 400; Straż trzyma /api/vork przy maszynie', async () => {
    const katalog = await fs.mkdtemp(path.join(os.tmpdir(), 'vork-'));
    const app = express(); app.use(express.json());
    zamontujTrasyNakladekVork(app, utworzNakladkiVork({ vork: null, katalog }));
    const srv = app.listen(0); const baza = `http://127.0.0.1:${srv.address().port}`;
    try {
        const st = await (await fetch(`${baza}/api/vork/stan`)).json();
        assert.equal(st.vork, false); assert.match(st.powod, /Brak vork/);
        const r = await fetch(`${baza}/api/vork/belka`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tekst: 'x' }) });
        assert.equal(r.status, 503);
        const z = await fetch(`${baza}/api/vork/belka`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tekst: 'x', format: 'gif' }) });
        assert.equal(z.status, 400);
        assert.equal((await fetch(`${baza}/api/vork/belka/..%2F..%2Fsekret.png`)).status, 404);
    } finally { srv.close(); }
    assert.ok(SCIEZKI_TYLKO_LOKALNE.some((p) => '/api/vork/belka'.startsWith(p)));
});

const vork = znajdzVork();
test('prawdziwy vork: belka PNG z alfą i drugi raz ze schowka', { skip: !vork && 'brak vork w _OtakOs_AI/vork' }, async () => {
    const katalog = await fs.mkdtemp(path.join(os.tmpdir(), 'vork-'));
    const N = utworzNakladkiVork({ vork, katalog });
    const a = await N.belka({ tekst: 'Zażółć gęślą jaźń', kto: 'Test' });
    assert.equal(a.zeSchowka, false);
    const png = await fs.readFile(N.plikBelki(a.plik));
    assert.equal(png.subarray(1, 4).toString(), 'PNG'); assert.equal(png[25], 6, 'RGBA (kolor typu 6)');
    const b = await N.belka({ tekst: 'Zażółć gęślą jaźń', kto: 'Test' });
    assert.equal(b.zeSchowka, true); assert.equal(b.plik, a.plik);
});

test('🧮 tokeny z gry przechodzą przez events.json do podsumowania nakładki; śmieci odpadają', async () => {
    const { oczyscZdarzenia } = await import('../services/Eskapady.js');
    const ev = oczyscZdarzenia({
        wersja: 1, bieg: { model: 'gemma4:e4b' },
        zdarzenia: [{ t: 0, typ: 'start' }, { t: 10, typ: 'ruch', krok: 1, ruch: 'idz(a)', zuzycie: { wejscie: 1200, wyjscie: 80, zapytania: 2 } }, { t: 20, typ: 'ruch', krok: 2, ruch: 'idz(b)', zuzycie: { wejscie: -5, wyjscie: 'x' } }],
        wynik: { powod: 'stop', kroki: 2, odkrycia: 0, dlugoscMs: 30000, zuzycie: { wejscie: 2400, wyjscie: 160, zapytania: 3 } },
    });
    assert.deepEqual(ev.zdarzenia[1].zuzycie, { wejscie: 1200, wyjscie: 80, zapytania: 2 });
    assert.equal(ev.zdarzenia[2].zuzycie, undefined);
    assert.deepEqual(ev.wynik.zuzycie, { wejscie: 2400, wyjscie: 160, zapytania: 3 });
    assert.deepEqual(tokenyBiegu(ev), { wejscie: 2400, wyjscie: 160, razem: 2560 });
    assert.match(podsumowanieBiegu(ev), /2 560 tokenów \(2 400 wejście \/ 160 wyjście\)/);
});
