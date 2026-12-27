/**
 * 🔮 Testy ORBA: maszyna stanów + pamięć.
 *
 * Prawdziwy dysk (katalog tymczasowy) i prawdziwy HTTP na Expressie —
 * bez atrap, bo i jedno, i drugie jest nasze i tanie w uruchomieniu.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

import Stan, { STANY, LIMITY_MS, nastepny, przeterminowany, migawka, czyStan, czyHaslo, bezHasla, formyHasla } from '../services/OrbStan.js';
import { utworzPamiecOrba, zamontujTrasyPamieciOrba, MAX_WYMIAN } from '../services/PamiecOrba.js';
import { czyDlaSparowanych } from '../services/StrazMostu.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'orb-test-'));

// ═══════════════════════════════════════════════════════════════════════════════
//  MASZYNA STANÓW
// ═══════════════════════════════════════════════════════════════════════════════

test('orb: pięć stanów i nic poza nimi', () => {
    assert.deepEqual([...STANY], ['idle', 'listening', 'thinking', 'speaking', 'error']);
    assert.equal(czyStan('thinking'), true);
    assert.equal(czyStan('tancze'), false);
});

test('orb: droga pytanie → odpowiedź → cisza', () => {
    let s = 'idle';
    s = nastepny(s, 'sluchaj');   assert.equal(s, 'listening');
    s = nastepny(s, 'pytanie');   assert.equal(s, 'thinking');
    s = nastepny(s, 'odpowiedz'); assert.equal(s, 'speaking');
    s = nastepny(s, 'koniec-mowy'); assert.equal(s, 'idle');
});

test('orb: spóźniony koniec mowy NIE gasi nowego pytania', () => {
    // Synteza poprzedniej wypowiedzi kończy się, gdy ORB już myśli nad następną.
    // Gdyby `koniec-mowy` działało zawsze, odpowiedź przepadałaby bez śladu.
    assert.equal(nastepny('thinking', 'koniec-mowy'), 'thinking');
    assert.equal(nastepny('listening', 'koniec-mowy'), 'listening');
    assert.equal(nastepny('speaking', 'koniec-mowy'), 'idle');
});

test('orb: stop i błąd działają z każdego stanu', () => {
    for (const s of STANY) {
        assert.equal(nastepny(s, 'stop'), 'idle', `stop z ${s}`);
        assert.equal(nastepny(s, 'blad'), 'error', `błąd z ${s}`);
    }
});

test('orb: nieznane zdarzenie niczego nie rusza', () => {
    assert.equal(nastepny('thinking', 'tanczymy'), 'thinking');
    assert.equal(nastepny('bzdura', 'tanczymy'), 'idle', 'nieznany stan traktujemy jak ciszę');
});

test('orb: watchdog wyciąga z każdego stanu poza idle', () => {
    const t0 = 1_000_000;
    // `idle` to stan docelowy — nie wygasa, bo cisza nie jest awarią.
    assert.equal(LIMITY_MS.idle, null);
    assert.equal(przeterminowany('idle', t0, t0 + 10 ** 9), false);

    for (const s of ['listening', 'thinking', 'speaking', 'error']) {
        assert.equal(przeterminowany(s, t0, t0 + LIMITY_MS[s] - 1), false, `${s}: tuż przed limitem jeszcze żyje`);
        assert.equal(przeterminowany(s, t0, t0 + LIMITY_MS[s]), true, `${s}: na limicie wraca do idle`);
    }
});

test('orb: migawka niesie opis i wiek, a zepsute dane nie wywracają', () => {
    const m = migawka('thinking', 1000, 4500);
    assert.equal(m.stan, 'thinking');
    assert.equal(m.odSekund, 4);
    assert.equal(typeof m.opis, 'string');
    assert.equal(m.przeterminowany, false);

    const puste = migawka(undefined, undefined, undefined);
    assert.equal(puste.stan, 'idle');
    assert.equal(puste.odSekund, 0);
});

// ═══════════════════════════════════════════════════════════════════════════════
//  HASŁO WYWOŁAWCZE
// ═══════════════════════════════════════════════════════════════════════════════

test('hasło: słyszy „Zero One" i oddaje SAMO pytanie', () => {
    assert.equal(czyHaslo('Zero One, co to jest 0.00G?'), true);
    // Pytanie wraca z ogonkami i znakiem zapytania — nie spłaszczone.
    assert.equal(bezHasla('Zero One, co to jest 0.00G?'), 'co to jest 0.00G?');
    assert.equal(bezHasla('Powiedz zero one czemu świeci'), 'czemu świeci');
    assert.equal(bezHasla('zero  one   a co z tym'), 'a co z tym');
});

test('hasło: warianty, które Whisper potrafi usłyszeć zamiast „one"', () => {
    // ⚠️ HEURYSTYKA: polska wymowa angielskiego „one”. Lista do poprawienia
    // po pierwszym teście na prawdziwym głosie.
    assert.equal(bezHasla('zero łan — opowiedz o Teterhii'), 'opowiedz o Teterhii');
    assert.equal(bezHasla('ZERO JEDEN jak leci'), 'jak leci');
});

test('hasło: samo wołanie to NIE pytanie', () => {
    assert.equal(czyHaslo('zero one'), true);
    assert.equal(bezHasla('zero one'), '', 'puste pytanie — ORB ma nie ruszać mostu');
});

test('hasło: NIE łapie się w środku wyrazu ani na odwróconej kolejności', () => {
    // „zerowanie” zawiera wariant „zerowan” — granica słowa ma to odciąć.
    assert.equal(czyHaslo('zerowanie dysku'), false);
    assert.equal(czyHaslo('jeden zero nic'), false);
    assert.equal(czyHaslo('Dzień dobry'), false);
    assert.equal(czyHaslo(''), false);
});

test('hasło: bez hasła tekst wraca nietknięty', () => {
    assert.equal(bezHasla('Co u Ciebie?'), 'Co u Ciebie?');
    assert.equal(formyHasla('').length, 0, 'puste hasło = ORB nie nasłuchuje');
});

// ═══════════════════════════════════════════════════════════════════════════════
//  PAMIĘĆ
// ═══════════════════════════════════════════════════════════════════════════════

test('pamięć ORBA: wymiana wraca w kontekście, pusta odpada', async () => {
    const plik = path.join(tmp(), 'pamiec.json');
    const p = utworzPamiecOrba({ plik });

    assert.equal(p.stan().wymian, 0);
    assert.equal(p.kontekst(), '', 'pusta pamięć NIE dokłada nagłówka do promptu');

    await p.dopisz({ pytanie: 'Co to 0.00G?', odpowiedz: 'Stan zerowej grawitacji.', mozg: 'LOCAL' });
    assert.equal(p.stan().wymian, 1);
    assert.match(p.kontekst(), /Co to 0\.00G\?/);
    assert.match(p.kontekst(), /Stan zerowej grawitacji\./);

    const pusta = await p.dopisz({ pytanie: '   ', odpowiedz: 'cokolwiek' });
    assert.equal(pusta.zapisano, false);
    assert.equal(p.stan().wymian, 1, 'pusta wymiana nie zaśmieca pamięci');
});

test('pamięć ORBA: historia nie rośnie bez końca', async () => {
    const plik = path.join(tmp(), 'pamiec.json');
    const p = utworzPamiecOrba({ plik });
    for (let i = 0; i < MAX_WYMIAN + 5; i += 1) {
        await p.dopisz({ pytanie: `pytanie ${i}`, odpowiedz: `odpowiedź ${i}` });
    }
    const s = p.stan();
    assert.equal(s.wymian, MAX_WYMIAN);
    // Zostają NAJNOWSZE — stare wypadają z początku.
    assert.match(JSON.stringify(s.ostatnie), new RegExp(`pytanie ${MAX_WYMIAN + 4}`));
});

test('pamięć ORBA: ustalenia bez dubli, czyszczenie rozdzielone', async () => {
    const plik = path.join(tmp(), 'pamiec.json');
    const p = utworzPamiecOrba({ plik });

    await p.dodajFakt('Suweren woli krótkie odpowiedzi.');
    const dubel = await p.dodajFakt('Suweren woli krótkie odpowiedzi.');
    assert.equal(dubel.zapisano, false, 'to samo ustalenie nie wchodzi dwa razy');
    assert.equal(p.stan().faktow, 1);

    await p.dopisz({ pytanie: 'a', odpowiedz: 'b' });

    // Domyślne czyszczenie zdejmuje ROZMOWĘ, a ustalenia zostawia —
    // kosztowały więcej niż jedno zdanie w okienku.
    await p.wyczysc();
    assert.equal(p.stan().wymian, 0);
    assert.equal(p.stan().faktow, 1);

    await p.wyczysc('wszystko');
    assert.equal(p.stan().faktow, 0);
});

test('pamięć ORBA: uszkodzony plik nie wywraca mostu', () => {
    const plik = path.join(tmp(), 'pamiec.json');
    fs.mkdirSync(path.dirname(plik), { recursive: true });
    fs.writeFileSync(plik, '{to nie jest json', 'utf8');
    const p = utworzPamiecOrba({ plik });
    assert.equal(p.stan().wymian, 0);
    assert.equal(p.kontekst(), '');
});

test('pamięć ORBA: trasy mostu po prawdziwym HTTP', async () => {
    const plik = path.join(tmp(), 'pamiec.json');
    const app = express();
    app.use(express.json());
    zamontujTrasyPamieciOrba(app, utworzPamiecOrba({ plik }));

    const serwer = app.listen(0);
    await new Promise((r) => serwer.once('listening', r));
    const baza = `http://127.0.0.1:${serwer.address().port}`;
    const pisz = (sciezka, ciało, metoda = 'POST') => fetch(`${baza}${sciezka}`, {
        method: metoda,
        headers: { 'Content-Type': 'application/json' },
        body: ciało ? JSON.stringify(ciało) : undefined,
    });

    try {
        let r = await fetch(`${baza}/api/orb/pamiec`);
        assert.deepEqual((await r.json()).wymian, 0);

        r = await pisz('/api/orb/pamiec/wymiana', { pytanie: 'Kim jesteś?', odpowiedz: 'AI Orbem.' });
        assert.equal(r.status, 200);

        r = await pisz('/api/orb/pamiec/wymiana', { pytanie: '', odpowiedz: '' });
        assert.equal(r.status, 400, 'pusta wymiana to 400, nie ciche 200');

        r = await pisz('/api/orb/pamiec/fakt', { tekst: 'Podcast nagrywamy po polsku.' });
        assert.equal(r.status, 200);

        r = await fetch(`${baza}/api/orb/pamiec/kontekst`);
        assert.match((await r.json()).kontekst, /Podcast nagrywamy po polsku/);

        r = await pisz('/api/orb/pamiec?co=wszystko', null, 'DELETE');
        const po = await r.json();
        assert.equal(po.wymian, 0);
        assert.equal(po.faktow, 0);
    } finally {
        serwer.closeAllConnections?.();
        await new Promise((r) => serwer.close(r));
    }
});

test('Straż: pamięć ORBA zostaje przy maszynie', () => {
    // Zapis rozmów Suwerena nie ma prawa wyjść przez tunel do telefonu.
    assert.equal(czyDlaSparowanych('/api/orb/pamiec'), false);
    assert.equal(czyDlaSparowanych('/api/orb/pamiec/fakt'), false);
});
