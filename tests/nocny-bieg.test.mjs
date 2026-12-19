// 🌙 Nocny Bieg (most): parametry, adres gry, przeglądarka-atrapa grająca bieg, Księga, montaż Zebry, sondaż, trasy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { utworzNocnyBieg, zamontujTrasyNocnegoBiegu, oczyscParametry, zapytanieGry, ustawieniaGry, biegDomkniety, jezykNaZmiane, utworSztafety } from '../services/NocnyBieg.js';

test('parametry: domyślne, granice, odmowy', () => {
    const p = oczyscParametry({ model: 'gemma4:e4b' });
    assert.equal(p.swiat, 'one-jo-puso'); assert.equal(p.pokoj, 'mini-katedra'); assert.equal(p.limit, 120); assert.equal(p.montuj, true); assert.equal(p.okno, false);
    assert.equal(oczyscParametry({ model: 'x', limit: 1 }).limit, 10);
    assert.equal(oczyscParametry({ model: 'x', limit: 999 }).limit, 250);
    assert.equal(oczyscParametry({ silnik: 'gemini' }).model, '');
    assert.throws(() => oczyscParametry({}), /modelu Ollamy/);
    assert.throws(() => oczyscParametry({ silnik: 'claude' }), /Silnik/);
    assert.throws(() => oczyscParametry({ model: 'x', swiat: '../etc' }), /małe litery/);
});

test('adres gry i ustawienia: tryb nocny, bez kluczy', () => {
    const p = oczyscParametry({ model: 'gemma4:e4b', limit: 40, jezyk: 'en' });
    const a = zapytanieGry(p);
    assert.match(a, /^\/apki\/swiaty-katedry\/\?/);
    for (const s of ['towarzysz=1', 'nocny=1', 'limit=40', 'jezyk=en', 'swiat=one-jo-puso']) assert.ok(a.includes(s), s);
    const u = ustawieniaGry(p, new Date('2026-12-17T10:00:00Z'));
    assert.equal(u.silnik, 'lokalny'); assert.equal(u.model, 'gemma4:e4b'); assert.equal(u.sparowano, '2026-12-17T10:00:00.000Z');
    assert.ok(!JSON.stringify(u).toLowerCase().includes('klucz":"'), 'bez klucza');
});

test('bieg domknięty dopiero po Księdze i wysłaniu odcinka', () => {
    assert.equal(biegDomkniety({ koniec: '', final: null, nagrywa: true }), false);
    assert.equal(biegDomkniety({ koniec: '🏁', final: 'robi', nagrywa: false }), false);
    assert.equal(biegDomkniety({ koniec: '🏁', final: 'gotowe', nagrywa: true }), false);
    assert.equal(biegDomkniety({ koniec: '🏁', final: 'gotowe', nagrywa: false }), true);
    assert.equal(biegDomkniety({ koniec: '⚠️', final: 'blad', nagrywa: false }), true);
});

/** Przeglądarka-atrapa: gra „przechodzi” bieg w kilku odczytach __gra. */
function atrapaPrzegladarki(klatki, zapis) {
    return async (o) => {
        zapis.otwarta = o; let i = 0;
        return {
            close: async () => { zapis.zamknieta = true; },
            newPage: async () => ({
                setViewport: async () => {},
                evaluateOnNewDocument: async (_fn, origin, ust) => { zapis.origin = origin; zapis.ustawienia = JSON.parse(ust); },
                goto: async (url) => { zapis.url = url; },
                evaluate: async () => { const k = klatki[Math.min(i++, klatki.length - 1)]; if (k === 'nawigacja') throw new Error('Execution context was destroyed'); return k; },
            }),
        };
    };
}

const ESK = 'esk-20261217-100000-mini-katedra-abc123';

async function czekajNa(N, id) {
    for (let i = 0; i < 400; i++) { const s = await N.sondaz(id); if (s.stan !== 'trwa') return s; await new Promise((r) => setTimeout(r, 10)); }
    throw new Error('bieg się nie skończył');
}

test('pełny przebieg: bieg → Księga → montaż Zebry → gotowe; drugi naraz = 409', async () => {
    const kat = await fs.mkdtemp(path.join(os.tmpdir(), 'nocny-'));
    const zapis = {};
    const gra = (b) => ({ stan: 'gra', bledy: [], bieg: b });
    const klatki = [
        gra({ kroki: 3, koniec: '', final: null, nagrywa: true, odcinki: [] }),
        'nawigacja',
        gra({ kroki: 9, koniec: '🏁 bieg ukończony', final: 'robi', nagrywa: false, odcinki: [ESK] }),
        gra({ kroki: 9, koniec: '🏁 bieg ukończony', final: 'gotowe', nagrywa: false, odcinki: [ESK] }),
    ];
    const paczki = new Map([[ESK, { stan: 'gotowa', zebra: null }]]);
    const zlecone = [];
    const zebra = {
        paczka: async (e) => { const p = paczki.get(e); if (p.zebra?.stan === 'robi') p.zebra = { stan: 'gotowe' }; return p; },
        zlec: async (e, o) => { zlecone.push([e, o]); paczki.get(e).zebra = { stan: 'robi' }; },
    };
    const ksiega = { stan: async () => ({ wpisy: [{ id: 'w-1', eskapada: ESK }], projekty: [{ id: 'p-1', wpis: 'w-1', tytul: 'Latarnia Echa' }] }) };
    const N = utworzNocnyBieg({ katalog: kat, adresMostu: 'http://127.0.0.1:3001', otworz: atrapaPrzegladarki(klatki, zapis), zebra, ksiega, odstepMs: 1 });
    const b = await N.zacznij({ model: 'gemma4:e4b', limit: 30 });
    await assert.rejects(N.zacznij({ model: 'gemma4:e4b' }), (e) => e.kod === 409);
    const s = await czekajNa(N, b.id);
    assert.equal(s.stan, 'gotowe', s.blad);
    assert.equal(s.bieg.kroki, 9);
    assert.deepEqual(s.bieg.odcinki, [ESK]);
    assert.equal(s.bieg.wpis, 'w-1');
    assert.deepEqual(s.bieg.projekt, { id: 'p-1', tytul: 'Latarnia Echa' });
    assert.equal(s.bieg.montaze[0].stan, 'gotowe');
    assert.deepEqual(zlecone, [[ESK, { narrator: 'zebra', jezyk: 'pl' }]]);
    assert.match(s.podsumowanie, /zmontowane 1\/1/);
    assert.equal(zapis.origin, 'http://127.0.0.1:3001');
    assert.equal(zapis.ustawienia.model, 'gemma4:e4b');
    assert.match(zapis.url, /nocny=1/);
    assert.equal(zapis.zamknieta, true);
    assert.equal(N.trwa(), false);
});

test('gra z błędem = bieg z błędem; bieg bez odcinka i wpisu = błąd z powodem', async () => {
    const kat = await fs.mkdtemp(path.join(os.tmpdir(), 'nocny-'));
    const N = utworzNocnyBieg({ katalog: kat, adresMostu: 'http://127.0.0.1:3001', otworz: atrapaPrzegladarki([{ stan: 'blad', bledy: ['brak pokoju'] }], {}), odstepMs: 1 });
    const s = await czekajNa(N, (await N.zacznij({ model: 'm' })).id);
    assert.equal(s.stan, 'blad'); assert.match(s.blad, /brak pokoju/);

    const N2 = utworzNocnyBieg({ katalog: kat, adresMostu: 'http://127.0.0.1:3001', otworz: atrapaPrzegladarki([{ stan: 'gra', bieg: { kroki: 2, koniec: '⚠️ Model milczy', final: 'blad', nagrywa: false, odcinki: [] } }], {}), odstepMs: 1 });
    const s2 = await czekajNa(N2, (await N2.zacznij({ model: 'm', montuj: false })).id);
    assert.equal(s2.stan, 'blad'); assert.match(s2.blad, /ani odcinka, ani wpisu/);
});

test('duch po restarcie: „robi” bez pracy w pamięci = błąd', async () => {
    const kat = await fs.mkdtemp(path.join(os.tmpdir(), 'nocny-'));
    await fs.writeFile(path.join(kat, 'biegi.json'), JSON.stringify([{ id: 'nb-20261217-100000-abcdef', stan: 'robi', etap: 'bieg', kroki: 4, odcinki: [], montaze: [] }]));
    const N = utworzNocnyBieg({ katalog: kat, adresMostu: 'http://127.0.0.1:3001', otworz: async () => { throw new Error('nie'); } });
    const s = await N.sondaz('nb-20261217-100000-abcdef');
    assert.equal(s.stan, 'blad'); assert.match(s.blad, /przerwany/);
});

test('trasy: start, sondaż, 404, zły body', async () => {
    const kat = await fs.mkdtemp(path.join(os.tmpdir(), 'nocny-'));
    const N = utworzNocnyBieg({ katalog: kat, adresMostu: 'http://127.0.0.1:3001', otworz: atrapaPrzegladarki([{ stan: 'gra', bieg: { kroki: 1, koniec: '🏁', final: 'gotowe', nagrywa: false, odcinki: [] } }], {}), ksiega: { stan: async () => ({ wpisy: [], projekty: [] }) }, odstepMs: 1 });
    const app = express(); app.use(express.json()); zamontujTrasyNocnegoBiegu(app, N);
    const srv = app.listen(0); const baza = `http://127.0.0.1:${srv.address().port}`;
    try {
        const zly = await fetch(`${baza}/api/nocny-bieg`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ silnik: 'xx' }) });
        assert.equal(zly.status, 400);
        const r = await (await fetch(`${baza}/api/nocny-bieg`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'm' }) })).json();
        assert.equal(r.success, true); assert.equal(r.sondaz, `/api/nocny-bieg/${r.bieg.id}`);
        await czekajNa(N, r.bieg.id);
        const s = await (await fetch(`${baza}${r.sondaz}`)).json();
        assert.ok(['gotowe', 'blad'].includes(s.stan));
        assert.equal((await fetch(`${baza}/api/nocny-bieg/nb-20991231-000000-000000`)).status, 404);
        const l = await (await fetch(`${baza}/api/nocny-bieg`)).json();
        assert.equal(l.biegi.length, 1);
    } finally { srv.close(); }
});

test('🌍 język na zmianę: przeciwny do ostatniego biegu, bez historii EN; zapisany w parametrach biegu', async () => {
    assert.equal(jezykNaZmiane([]), 'en');
    assert.equal(jezykNaZmiane([{ parametry: { jezyk: 'en' } }, { parametry: { jezyk: 'pl' } }]), 'en');
    assert.equal(jezykNaZmiane([{ parametry: { jezyk: 'pl' } }, { parametry: { jezyk: 'en' } }, {}]), 'pl', 'bieg bez parametrów pominięty');
    const kat = await fs.mkdtemp(path.join(os.tmpdir(), 'nocny-'));
    await fs.writeFile(path.join(kat, 'biegi.json'), JSON.stringify([{ id: 'nb-20261218-100000-abcdef', stan: 'gotowe', parametry: { jezyk: 'pl' } }]));
    const N = utworzNocnyBieg({ katalog: kat, adresMostu: 'http://127.0.0.1:3001', otworz: atrapaPrzegladarki([{ stan: 'blad', bledy: ['koniec testu'] }], {}), odstepMs: 1 });
    const b = await N.zacznij({ model: 'm', jezyk: 'na-zmiane' });
    assert.equal(b.parametry.jezyk, 'en'); assert.equal(b.parametry.jezykNaZmiane, true);
    assert.ok(zapytanieGry(b.parametry).includes('jezyk=en'));
    await czekajNa(N, b.id);
    const b2 = await N.zacznij({ model: 'm', jezyk: 'na-zmiane' });
    assert.equal(b2.parametry.jezyk, 'pl', 'następny wraca do PL');
    await czekajNa(N, b2.id);
    await fs.rm(kat, { recursive: true, force: true });
});

test('🎼 sztafeta: utwór z zamówienia wpisu → ustawUtwor → następny bieg gra go w adresie gry', async () => {
    const ADR = 'muzyka:RooM Companion/001_Echo Nawy/original.mp3';
    assert.equal(utworSztafety([{ utwor: { adres: ADR } }, { utwor: null }]), ADR);
    assert.equal(utworSztafety([{ utwor: { adres: 'C:/zly.mp3' } }]), null);
    assert.equal(oczyscParametry({ model: 'm', muzykaSztafety: '../x.mp3' }).muzykaSztafety, null);
    assert.equal(oczyscParametry({ model: 'm' }).muzyka, true);
    assert.equal(oczyscParametry({ model: 'm', muzyka: false }).muzyka, false);
    assert.match(zapytanieGry({ ...oczyscParametry({ model: 'm' }), muzykaSztafety: ADR }), /muzyka=muzyka%3ARooM\+Companion%2F001_Echo\+Nawy%2Foriginal\.mp3/);
    assert.doesNotMatch(zapytanieGry(oczyscParametry({ model: 'm' })), /muzyka=/);

    const kat = await fs.mkdtemp(path.join(os.tmpdir(), 'nocny-muz-'));
    const gotowy = { stan: 'gra', bledy: [], bieg: { kroki: 4, koniec: '🏁', final: 'gotowe', nagrywa: false, odcinki: [] } };
    const zamowienia = [], ustawione = [];
    const ksiega = {
        stan: async () => ({ wpisy: [{ id: 'w-1', czas: '2099-01-01', kroki: 4, muzyka: { tytul: 'Echo Nawy', opis: 'dark ambient, choir pads' } }], projekty: [] }),
        ustawUtwor: async (w, a) => { ustawione.push([w, a]); return { uwaga: null }; },
    };
    const muzyka = { zrobUtwor: async (o) => { zamowienia.push(o); return { adres: ADR, tytul: o.tytul, nr: 1, liczylS: 330 }; } };
    const zapis1 = {};
    const N = utworzNocnyBieg({ katalog: kat, adresMostu: 'http://127.0.0.1:3001', otworz: atrapaPrzegladarki([gotowy], zapis1), ksiega, muzyka, odstepMs: 1 });
    const b1 = await N.zacznij({ model: 'gemma4:e4b' });
    const s1 = await czekajNa(N, b1.id);
    assert.equal(s1.stan, 'gotowe', s1.blad);
    assert.doesNotMatch(zapis1.url, /muzyka=/);   // pierwszy bieg: nic jeszcze nie ma
    assert.deepEqual(zamowienia[0], { opis: 'dark ambient, choir pads', tytul: 'Echo Nawy', zrodlo: { bieg: b1.id, wpis: 'w-1', model: 'gemma4:e4b' } });
    assert.deepEqual(ustawione, [['w-1', ADR]]);
    assert.deepEqual(s1.bieg.utwor, { adres: ADR, tytul: 'Echo Nawy', nr: 1, liczylS: 330 });
    assert.match(s1.podsumowanie, /🎼 nowy utwór #1 „Echo Nawy” \(330 s\)/);

    // drugi bieg: dostaje utwór pierwszego; muzyka: false = bez nowego utworu
    const zapis2 = {};
    const N2 = utworzNocnyBieg({ katalog: kat, adresMostu: 'http://127.0.0.1:3001', otworz: atrapaPrzegladarki([gotowy], zapis2), ksiega, muzyka, odstepMs: 1 });
    const b2 = await N2.zacznij({ model: 'gemma4:e4b', muzyka: false });
    const s2 = await czekajNa(N2, b2.id);
    assert.match(zapis2.url, /muzyka=muzyka%3ARooM/);
    assert.equal(zamowienia.length, 1);
    assert.match(s2.podsumowanie, /grał utwór sztafety/);

    // utwór padł → bieg i tak gotowy, powód w uwadze
    const N3 = utworzNocnyBieg({ katalog: kat, adresMostu: 'http://127.0.0.1:3001', otworz: atrapaPrzegladarki([gotowy], {}), ksiega, muzyka: { zrobUtwor: async () => { throw new Error('ACE-Music: modele nie wstały'); } }, odstepMs: 1 });
    const s3 = await czekajNa(N3, (await N3.zacznij({ model: 'gemma4:e4b' })).id);
    assert.equal(s3.stan, 'gotowe');
    assert.equal(s3.bieg.uwagaMuzyki, 'ACE-Music: modele nie wstały');
    assert.match(s3.podsumowanie, /🎼 ⚠️ ACE-Music/);

    // wpis bez zamówienia
    const N4 = utworzNocnyBieg({ katalog: kat, adresMostu: 'http://127.0.0.1:3001', otworz: atrapaPrzegladarki([gotowy], {}), ksiega: { stan: async () => ({ wpisy: [{ id: 'w-2', czas: '2099-01-01', kroki: 4 }], projekty: [] }) }, muzyka, odstepMs: 1 });
    const s4 = await czekajNa(N4, (await N4.zacznij({ model: 'gemma4:e4b' })).id);
    assert.equal(s4.bieg.uwagaMuzyki, 'Towarzysz nie zamówił muzyki w wpisie');
    assert.equal(zamowienia.length, 1);
});
