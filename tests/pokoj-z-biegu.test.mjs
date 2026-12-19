// 🏃 Pokój z biegu (most): wybór startu, łańcuch bieg → projekt → Izba (atrapy Nocnego Biegu, Księgi, Budowniczego), trasy, robota Nocnej Zmiany.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { utworzPokojZBiegu, zamontujTrasyPokojuZBiegu, wybierzStart, oczyscParametry, policzOdwiedziny } from '../services/PokojZBiegu.js';
import { ROBOTY } from '../services/NocnaZmiana.js';

const tmp = () => fsSync.mkdtempSync(path.join(os.tmpdir(), 'pokoj-z-biegu-'));

test('start: nowy pokój z puli pierwszy, potem na zmianę Mini Katedra i najrzadszy; pusta pula = dom', () => {
    assert.deepEqual(wybierzStart({ numer: 3, pokojeProjektow: [] }).pokoj, 'mini-katedra');
    const nowy = wybierzStart({ numer: 0, pokojeProjektow: ['p-a', 'p-b'], odwiedziny: { 'p-a': 2 } });
    assert.deepEqual([nowy.swiat, nowy.pokoj], ['projekty-ai', 'p-b']);
    assert.equal(wybierzStart({ numer: 4, pokojeProjektow: ['p-a', 'p-b'], odwiedziny: { 'p-a': 2, 'p-b': 1 } }).pokoj, 'mini-katedra');
    const rzadki = wybierzStart({ numer: 5, pokojeProjektow: ['p-a', 'p-b'], odwiedziny: { 'p-a': 2, 'p-b': 1 } });
    assert.deepEqual([rzadki.swiat, rzadki.pokoj], ['projekty-ai', 'p-b']);
    assert.equal(wybierzStart({ pokojeProjektow: ['../zle'] }).pokoj, 'mini-katedra');
});

test('parametry i odwiedziny: świat+pokój tylko razem, puste pola wypadają, błędne łańcuchy się nie liczą', () => {
    assert.deepEqual(oczyscParametry({ model: 'gemma4:e4b', limit: 60, silnik: '' }), { bieg: { model: 'gemma4:e4b', limit: 60 }, start: null });
    assert.equal(oczyscParametry({ swiat: 'projekty-ai', pokoj: 'p-x' }).start.pokoj, 'p-x');
    assert.throws(() => oczyscParametry({ swiat: 'projekty-ai' }), /razem/);
    assert.throws(() => oczyscParametry({ swiat: 'A', pokoj: 'b' }), /małe litery/);
    assert.deepEqual(policzOdwiedziny([
        { start: { swiat: 'projekty-ai', pokoj: 'p-a' }, stan: 'gotowe' }, { start: { swiat: 'projekty-ai', pokoj: 'p-a' }, stan: 'blad' },
        { start: { swiat: 'one-jo-puso', pokoj: 'mini-katedra' }, stan: 'gotowe' },
    ]), { 'p-a': 1 });
});

/** Atrapa Nocnego Biegu: każdy bieg kończy się po `odczytow` sondażach z danym wynikiem. */
function atrapy({ wynik, pula = [] } = {}) {
    const biegi = new Map(), zapis = { starty: [], propozycje: [] };
    let n = 0;
    const bieg = {
        zacznij: async (p) => {
            if ([...biegi.values()].some((b) => b.stan === 'robi')) throw Object.assign(new Error('Nocny Bieg już trwa — jeden naraz.'), { kod: 409 });
            const id = `nb-20261218-1000${String(n++).padStart(2, '0')}-aaaaaa`;
            zapis.starty.push(p);
            biegi.set(id, { id, stan: 'robi', etap: 'bieg', parametry: p, kroki: 0, odcinki: [], montaze: [], odczyt: 0 });
            return biegi.get(id);
        },
        bieg: async (id) => {
            const b = biegi.get(id);
            if (++b.odczyt >= 2) Object.assign(b, { etap: 'koniec', kroki: 60, odcinki: ['esk-1', 'esk-2'], montaze: [{ id: 'esk-1', stan: 'gotowe' }, { id: 'esk-2', stan: 'gotowe' }] }, wynik(b));
            return { ...b };
        },
    };
    const ksiega = { stan: async () => ({ wpisy: [{ id: 'w-20261218-def456', najciekawsze: 'Lustra.', najtrudniejsze: 'Pokrętło.' }], projekty: [] }) };
    const budowniczy = { pokojZProjektu: async (o) => { zapis.propozycje.push(o); return { propozycja: { id: 'b-12345678', stan: o.projekt === 'p-zly' ? 'blad' : 'do_zgody', powod: o.projekt === 'p-zly' ? 'generator padł' : null } }; } };
    return { bieg, ksiega, budowniczy, zapis, pokojeSwiata: async () => pula };
}

async function czekajNa(P, id) {
    for (let i = 0; i < 400; i++) { const s = await P.sondaz(id); if (s.stan !== 'trwa') return s; await new Promise((r) => setTimeout(r, 10)); }
    throw new Error('łańcuch się nie skończył');
}

test('łańcuch: bieg z projektem → propozycja w Izbie z danymi biegu; start w nowym pokoju z puli', async () => {
    const a = atrapy({ pula: ['p-20261217-6885e6'], wynik: () => ({ stan: 'gotowe', wpis: 'w-20261218-def456', projekt: { id: 'p-20261218-abc123', tytul: 'Wieża Echa' } }) });
    const P = utworzPokojZBiegu({ katalog: tmp(), ...a, odstepMs: 1 });
    const x = await P.zacznij({ model: 'gemma4:e4b', limit: 60 });
    assert.deepEqual(a.zapis.starty[0], { model: 'gemma4:e4b', limit: 60, swiat: 'projekty-ai', pokoj: 'p-20261217-6885e6' });
    await assert.rejects(P.zacznij({ model: 'x' }), /jeden naraz/);
    const s = await czekajNa(P, x.id);
    assert.equal(s.stan, 'gotowe');
    assert.match(s.podsumowanie, /2\/2 odcinków zmontowanych.*Wieża Echa.*Izbie zgód \(b-12345678\)/);
    assert.equal(a.zapis.propozycje[0].projekt, 'p-20261218-abc123');
    assert.equal(a.zapis.propozycje[0].zBiegu.najtrudniejsze, 'Pokrętło.');
    // drugi łańcuch: pokój z puli już odwiedzony, numer 1 = nieparzysty → znowu najrzadszy z puli; trzeci = dom
    const y = await P.zacznij({ model: 'x' }); await czekajNa(P, y.id);
    assert.equal(a.zapis.starty[1].pokoj, 'p-20261217-6885e6');
    const z = await P.zacznij({ model: 'x' }); await czekajNa(P, z.id);
    assert.equal(a.zapis.starty[2].pokoj, 'mini-katedra');
    assert.equal((await P.lista()).length, 3);
});

test('łańcuch: bieg bez projektu = gotowe z powodem; padnięty bieg i odrzucony generator = błąd', async () => {
    const bez = atrapy({ wynik: () => ({ stan: 'gotowe', wpis: 'w-1', projekt: null, status: 'zagadka spoza listy' }) });
    const P1 = utworzPokojZBiegu({ katalog: tmp(), ...bez, odstepMs: 1 });
    const s1 = await czekajNa(P1, (await P1.zacznij({ model: 'x' })).id);
    assert.equal(s1.stan, 'gotowe');
    assert.match(s1.podsumowanie, /wpis bez projektu \(zagadka spoza listy\)/);
    assert.equal(bez.zapis.propozycje.length, 0);

    const padl = atrapy({ wynik: () => ({ stan: 'blad', powod: 'przeglądarka padła' }) });
    const P2 = utworzPokojZBiegu({ katalog: tmp(), ...padl, odstepMs: 1 });
    const s2 = await czekajNa(P2, (await P2.zacznij({ model: 'x' })).id);
    assert.equal(s2.stan, 'blad'); assert.match(s2.blad, /przeglądarka padła/);

    const zly = atrapy({ wynik: () => ({ stan: 'gotowe', wpis: 'w-1', projekt: { id: 'p-zly', tytul: 'Zły' } }) });
    const P3 = utworzPokojZBiegu({ katalog: tmp(), ...zly, odstepMs: 1 });
    const s3 = await czekajNa(P3, (await P3.zacznij({ model: 'x' })).id);
    assert.equal(s3.stan, 'blad'); assert.match(s3.blad, /nie trafił do Izby: generator padł/);
});

test('duch po restarcie: „robi” bez pracy w pamięci = błąd z powodem', async () => {
    const kat = tmp();
    fsSync.writeFileSync(path.join(kat, 'lancuchy.json'), JSON.stringify([{ id: 'pzb-20261218-100000-abcdef', stan: 'robi', etap: 'bieg' }]));
    const P = utworzPokojZBiegu({ katalog: kat, ...atrapy({ wynik: () => ({}) }) });
    const s = await P.sondaz('pzb-20261218-100000-abcdef');
    assert.equal(s.stan, 'blad'); assert.match(s.blad, /restart/);
});

test('trasy HTTP i robota Nocnej Zmiany', async () => {
    const a = atrapy({ wynik: () => ({ stan: 'gotowe', wpis: 'w-1', projekt: null }) });
    const P = utworzPokojZBiegu({ katalog: tmp(), ...a, odstepMs: 1 });
    const app = express(); app.use(express.json()); zamontujTrasyPokojuZBiegu(app, P);
    const srv = app.listen(0); const url = `http://127.0.0.1:${srv.address().port}`;
    try {
        const r = await fetch(`${url}/api/pokoj-z-biegu`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'gemma4:e4b' }) }).then((x) => x.json());
        assert.equal(r.success, true); assert.equal(r.sondaz, `/api/pokoj-z-biegu/${r.lancuch.id}`);
        await czekajNa(P, r.lancuch.id);
        const s = await fetch(`${url}${r.sondaz}`).then((x) => x.json());
        assert.equal(s.stan, 'gotowe');
        assert.equal((await fetch(`${url}/api/pokoj-z-biegu/zle`)).status, 400);
        assert.equal((await fetch(`${url}/api/pokoj-z-biegu`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ swiat: 'x' }) })).status, 400);
        assert.equal((await fetch(`${url}/api/pokoj-z-biegu`).then((x) => x.json())).lancuchy.length, 1);
    } finally { srv.close(); }
    const robota = ROBOTY['pokoj-z-biegu'];
    assert.equal(robota.sciezka, '/api/pokoj-z-biegu');
    assert.equal(robota.czekajNa, 'sondaz');
    assert.deepEqual(robota.pola, ['silnik', 'model', 'limit', 'jezyk', 'muzyka', 'swiat', 'pokoj']);
});
