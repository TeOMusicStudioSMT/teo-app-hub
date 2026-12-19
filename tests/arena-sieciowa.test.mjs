// ♟️🌐 Arena ACH SQUER B3 — sędzia kolejki w pamięci: otwarcie, dołączanie do 4 graczy z botami, start tylko gospodarz,
// ruch tylko w swojej turze i jako następny numer, boty i gracz, który wyszedł — gra gospodarz; trasy za Strażą.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import cors from 'cors';
import { utworzAreneSieciowa, zamontujTrasyAreny, oczyscRuch, oczyscOpcje, ZYWOTNOSC_MS } from '../services/ArenaSieciowa.js';

test('arena: poczekalnia, start, kolejka ruchów pilnowana przez sędziego', () => {
    let t = 10_000;
    const A = utworzAreneSieciowa({ teraz: () => t, losuj: () => 0.5 });
    const p = A.otworz({ gracz: 'aaaaaaaa', nazwa: 'Mistrz<b>', postac: 'szronik', opcje: { zasady: 'taktyczny', boty: 1, sojusze: true, poziom: 'zly' } });
    assert.equal(p.stan, 'czeka');
    assert.equal(p.ja, 'g1'); assert.equal(p.gospodarz, true);
    assert.deepEqual(p.opcje, { zasady: 'taktyczny', sojusze: true, boty: 1, poziom: 'sredni' });
    assert.equal(p.gracze[0].nazwa, 'Mistrzb', 'bez znaczników');
    assert.equal(A.lista()[0].wolne, 2);
    const b = A.melduj(p.id, '2.2.2.2', { gracz: 'bbbbbbbb', nazwa: 'Ola', postac: 'mroznik' });
    assert.equal(b.pokoj.ja, 'g2'); assert.equal(b.pokoj.gospodarz, false);
    A.melduj(p.id, '3.3.3.3', { gracz: 'cccccccc' });
    assert.equal(A.melduj(p.id, '4.4.4.4', { gracz: 'dddddddd' }).blad, 409, '3 ludzi + 1 bot = pełny');
    assert.throws(() => A.melduj(p.id, '2.2.2.2', { gracz: 'bbbbbbbb', start: true }), /gospodarz/);
    assert.throws(() => A.melduj(p.id, '9.9.9.9', { gracz: 'bbbbbbbb' }), /innego adresu/);
    const s = A.melduj(p.id, 'maszyna', { gracz: 'aaaaaaaa', start: true }).pokoj;
    assert.equal(s.stan, 'gra'); assert.equal(s.kolej, 'g1');
    assert.equal(A.melduj(p.id, '5.5.5.5', { gracz: 'eeeeeeee' }).blad, 409, 'po starcie nikt nie dochodzi');
    assert.equal(A.lista().length, 0);
    // nie moja tura / zły numer
    assert.equal(A.melduj(p.id, '2.2.2.2', { gracz: 'bbbbbbbb', nr: 0, ruch: { typ: 'rzut' }, kolej: 'g1' }).blad, 403);
    assert.equal(A.melduj(p.id, 'maszyna', { gracz: 'aaaaaaaa', nr: 3, ruch: { typ: 'rzut' }, kolej: 'g1' }).blad, 409);
    assert.throws(() => A.melduj(p.id, 'maszyna', { gracz: 'aaaaaaaa', nr: 0, ruch: { typ: 'kasuj' }, kolej: 'g1' }), /Nieznany/);
    A.melduj(p.id, 'maszyna', { gracz: 'aaaaaaaa', nr: 0, ruch: { typ: 'rzut' }, kolej: 'g1' });
    A.melduj(p.id, 'maszyna', { gracz: 'aaaaaaaa', nr: 1, ruch: { typ: 'idz', pole: 'C3', zly: { x: 1 } }, kolej: 'g2' });
    const r = A.melduj(p.id, '2.2.2.2', { gracz: 'bbbbbbbb', od: 1 }).pokoj;
    assert.equal(r.kolej, 'g2'); assert.equal(r.ileRuchow, 2);
    assert.deepEqual(r.ruchy, [{ nr: 1, kto: 'g1', ruch: { typ: 'idz', pole: 'C3' } }], 'od 1, pola zagnieżdżone odrzucone');
    // g2 → kolej bota: ruch bota wysyła tylko gospodarz
    A.melduj(p.id, '2.2.2.2', { gracz: 'bbbbbbbb', nr: 2, ruch: { typ: 'odpowiedz', tak: true }, kolej: 'bot' });
    assert.equal(A.melduj(p.id, '3.3.3.3', { gracz: 'cccccccc', nr: 3, ruch: { typ: 'rzut' }, kolej: 'g3' }).blad, 403);
    A.melduj(p.id, 'maszyna', { gracz: 'aaaaaaaa', nr: 3, ruch: { typ: 'koniec' }, kolej: 'g3' });
    // g3 milknie → po ciszy gra za niego gospodarz
    t += ZYWOTNOSC_MS - 1000;
    A.melduj(p.id, 'maszyna', { gracz: 'aaaaaaaa' }); A.melduj(p.id, '2.2.2.2', { gracz: 'bbbbbbbb' });
    assert.equal(A.melduj(p.id, 'maszyna', { gracz: 'aaaaaaaa', nr: 4, ruch: { typ: 'rzut' }, kolej: 'g3' }).blad, 403, 'g3 jeszcze żyje');
    t += 2000;
    const k = A.melduj(p.id, 'maszyna', { gracz: 'aaaaaaaa', nr: 4, ruch: { typ: 'koniec' }, kolej: 'g1', koniec: true }).pokoj;
    assert.equal(k.gracze[2].wyszedl, true); assert.equal(k.stan, 'koniec');
    assert.throws(() => A.melduj(p.id, 'maszyna', { gracz: 'aaaaaaaa', nr: 5, ruch: { typ: 'rzut' }, kolej: 'g1' }), /nie trwa/);
    // gospodarz wychodzi = pokój znika
    assert.equal(A.wyjdz(p.id, 'maszyna', 'aaaaaaaa'), true);
    assert.equal(A.melduj(p.id, '2.2.2.2', { gracz: 'bbbbbbbb' }).brak, true);
});

test('arena: czyszczenie opcji i ruchów', () => {
    assert.deepEqual(oczyscOpcje({ boty: 9, zasady: 'x' }), { zasady: 'adventure', sojusze: false, boty: 3, poziom: 'sredni' });
    assert.deepEqual(oczyscRuch({ typ: 'piec', cecha: 'material', wartosc: 'zloto' }), { typ: 'piec', cecha: 'material', wartosc: 'zloto' });
    assert.deepEqual(oczyscRuch({ typ: 'budowla', nr: 2, udana: true, Zle: 1 }), { typ: 'budowla', nr: 2, udana: true });
    assert.throws(() => oczyscRuch(null), /Nieznany/);
    const A = utworzAreneSieciowa();
    const p = A.otworz({ gracz: 'aaaaaaaa', opcje: {} });
    assert.throws(() => A.melduj(p.id, 'maszyna', { gracz: 'aaaaaaaa', start: true }), /2 graczy/);
});

test('trasy areny za Strażą: lista i meldunek publicznie, otwarcie tylko z maszyny', async () => {
    const { default: express } = await import('express');
    const { strazMostu } = await import('../services/StrazMostu.js');
    const app = express();
    app.use(express.json());
    app.use(strazMostu({ klucz: () => 'k'.repeat(48) }));
    zamontujTrasyAreny(app, { cors });
    const srv = app.listen(0);
    const adres = `http://127.0.0.1:${srv.address().port}`;
    const post = (sciezka, cialo, ip) => fetch(`${adres}${sciezka}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(ip ? { 'cf-connecting-ip': ip, origin: 'https://inna.example' } : {}) }, body: JSON.stringify(cialo) });
    try {
        assert.equal((await post('/wizytowka/arena', { gracz: 'zzzzzzzz' }, '7.7.7.7')).status, 403, 'gość nie otwiera pokoju');
        const p = (await (await post('/wizytowka/arena', { gracz: 'aaaaaaaa', nazwa: 'Mistrz', opcje: { boty: 1 } })).json()).pokoj;
        assert.match(p.id, /^a-[a-z0-9]{6,16}$/);
        const lista = await (await fetch(`${adres}/wizytowka/arena`, { headers: { 'cf-connecting-ip': '7.7.7.7', origin: 'https://inna.example' } })).json();
        assert.equal(lista.pokoje[0].gospodarz, 'Mistrz');
        const r = await post(`/wizytowka/arena/${p.id}`, { gracz: 'bbbbbbbb', nazwa: 'Gość' }, '7.7.7.7');
        assert.equal(r.status, 200);
        assert.equal(r.headers.get('access-control-allow-origin'), '*');
        assert.equal((await r.json()).pokoj.ja, 'g2');
        assert.equal((await post(`/wizytowka/arena/${p.id}`, { gracz: 'bbbbbbbb', nr: 0, ruch: { typ: 'rzut' }, kolej: 'g1' }, '7.7.7.7')).status, 400, 'runda nie trwa');
        assert.equal((await post('/wizytowka/arena/a-nieistnieje', { gracz: 'bbbbbbbb' }, '7.7.7.7')).status, 404);
        assert.equal((await post(`/wizytowka/arena/${p.id}`, { gracz: 'bbbbbbbb', smiec: 'x'.repeat(5000) }, '7.7.7.7')).status, 413);
        assert.equal((await post(`/wizytowka/arena/${p.id}/inne`, {}, '7.7.7.7')).status, 401, 'inne ścieżki dalej za kluczem');
        assert.equal((await (await post(`/wizytowka/arena/${p.id}/wyjdz`, { gracz: 'bbbbbbbb' }, '7.7.7.7')).json()).wyszedl, true);
    } finally { srv.close(); }
});
