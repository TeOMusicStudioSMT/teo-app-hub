// 📎 Twory Stada: prawdziwe zasady Złotej Pauzy, prawdziwy dysk, podpis ed25519 i HTTP; model i pędzel to atrapy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { utworzOdciski } from '../services/OdciskPartii.js';
import { DZIENNIE, metryka, promptObrazu, promptOpisu, skrotWpisu, utworzTwory, zamontujTrasyTworow, zlozOpis, zlozTwory } from '../services/TworyStada.js';

const GRA = process.env.ZLOTA_PAUZA || path.resolve(process.cwd(), '..', '_OtakOs_Apki', 'zlota-pauza'), WZORCOWA = path.join(GRA, 'testy', 'wzorcowa-partia.json'), opcje = { skip: !fsSync.existsSync(WZORCOWA) && 'brak Złotej Pauzy obok Katedry' };
const zapis = () => JSON.parse(fsSync.readFileSync(WZORCOWA, 'utf8')).zapis, OPIS = { nazwa_pl: 'Gwizdek Ostatniego Lotu', nazwa_en: 'Last Flight Whistle', historia_pl: 'Spadł z najwyższej skały, kiedy Pętla wreszcie stanęła. Gwiżdże tylko wtedy, gdy nikt się nie spieszy.', historia_en: 'It fell from the highest rock when the Loop finally stopped. It whistles only when nobody is in a hurry.' };
const apki = () => { const d = fsSync.mkdtempSync(path.join(os.tmpdir(), 'apki-')); fsSync.cpSync(path.join(GRA, 'src/rdzen'), path.join(d, 'zlota-pauza/src/rdzen'), { recursive: true }); return d; };
const para = crypto.generateKeyPairSync('ed25519');
/** Odcisk bez gry: do sprawdzania limitu i metryki. */
const sztuczny = (i, cechy = {}) => ({ gra: 'zlota-pauza', wersja: 1, /* 21. bajt = 2: gwizdek, o którym mówi OPIS */ skrot: crypto.createHash('sha256').update(`p${i}`).digest('hex').replace(/^(.{42})../, '$102'), kod: 'AAAA-BBBB', slady: [], cechy: { plansza: 'warsztat', skrzynka: ['sprezyna', 'katapulta'], pietra: [0, 1, 2], zadania: 20, pudla: 1, wpadki: {}, zerwane: 0, polaczone: 1, idealne: 1, czas: 900, spokoj: 100, ...cechy } });
async function stado(o = {}) {
    const kat = o.kat ?? await fs.mkdtemp(path.join(os.tmpdir(), 'twory-')), zegar = { t: Date.parse('2027-01-02T12:00:00Z') }, prosby = [], ziarna = [], xp = [], odp = [...(o.odpowiedzi ?? [])];
    const T = utworzTwory({ katalog: path.join(kat, 'k'), odciski: o.odciski ?? utworzOdciski({ katalogApek: apki() }), teraz: () => zegar.t, model: () => 'atrapa', karta: async () => null, pisz: async (x) => { prosby.push(x.prompt); return odp.shift() ?? JSON.stringify(OPIS); },
        rysuj: async ({ ziarno, prompt }) => { ziarna.push(ziarno); assert.match(prompt, /no text/); if (o.bezPedzla) throw new Error('karta zajęta'); const p = path.join(kat, `flux-${ziarna.length}.png`); await fs.writeFile(p, `obraz ${ziarna.length}`); return p; },
        nick: async () => (o.nick === undefined ? 'teo-mas' : o.nick), klucz: async () => para.publicKey.export({ format: 'der', type: 'spki' }).toString('base64'), podpisz: async (t) => crypto.sign(null, Buffer.from(t, 'utf8'), para.privateKey).toString('base64'), nagroda: async (n) => xp.push(n) });
    return { kat, zegar, prosby, ziarna, xp, T };
}
const atrapaOdciskow = () => { const k = { o: sztuczny(0) }; return { k, sprawdz: async () => ({ odcisk: k.o, wzor: '<svg/>' }) }; };

test('metryka: liczona z cech, powtarzalna, w zakresach, bez „undefined” dla każdej planszy, pułapki i skazy', () => {
    assert.deepEqual(metryka(sztuczny(1)), metryka(sztuczny(1)));
    let i = 0; const rzadkosci = new Set();
    for (const plansza of ['warsztat', 'kanion']) for (const s of ['sprezyna', 'magnes', 'katapulta', 'zapadnia']) for (const wpadki of [{}, { samowystrzal: 1 }, { przejechany: 2 }, { sklejony: 1 }, { oberwal: 1 }, { wpadl: 1 }, { stracony: 1 }]) for (const reszta of [{}, { pudla: 0, polaczone: 9, idealne: 9 }, { polaczone: 3, idealne: 1 }, { pudla: 30, zerwane: 9, polaczone: 0, idealne: 0, spokoj: 0, zadania: 60 }]) {
        const o = sztuczny(i++, { plansza, skrzynka: ['sprezyna', s], wpadki, ...reszta }), m = metryka(o); rzadkosci.add(m.rzadkosc); for (const v of Object.values(m.cechy)) assert.ok(Number.isInteger(v) && v >= 0 && v <= 10); assert.equal(m.barwy.length, 3);
        assert.ok(!/undefined|null|NaN/.test(JSON.stringify(m) + promptObrazu(m) + promptOpisu({ m, cechy: o.cechy, znane: ['A'] })));
    }
    assert.deepEqual([...rzadkosci].sort(), ['epicki', 'legendarny', 'pospolity', 'rzadki']);
});
test('sito opisu: długość, cyfry, polszczyzna w angielskim i zajęta nazwa wracają jako błędy', () => {
    assert.equal(zlozOpis(OPIS).opis.nazwa.pl, OPIS.nazwa_pl);
    for (const [pole, zle, re] of [['nazwa_pl', 'Ot', /nazwa_pl ma mieć/], ['historia_en', `${OPIS.historia_en} 7`, /bez cyfr/], ['nazwa_en', 'Ostatni Świst', /po angielsku/], ['historia_pl', 'Krótko.', /historia_pl ma mieć/], ['historia_pl', 'Spadł ze skały. Potoczył się dalej. I już tam został.', /dwa krótkie/]]) assert.match(zlozOpis({ ...OPIS, [pole]: zle }).bledy.join(), re);
    assert.match(zlozOpis(OPIS, { znane: ['gwizdek ostatniego lotu'] }).bledy.join(), /zajęta/); assert.match(zlozOpis(OPIS, { rdzen: 'klucz' }).bledy.join(), /co to za rzecz/); assert.ok(zlozOpis(OPIS, { rdzen: 'gwizd' }).opis); assert.match(zlozOpis(null).bledy[0], /JSON/);
});
test('wygrana partia → poprawka modelu → obraz → ✓ → podpisane narodziny; ten sam odcisk nie rodzi drugi raz', opcje, async () => {
    const s = await stado({ odpowiedzi: ['{}'] }), a = await s.T.oddaj({ zapis: zapis() }); assert.equal(a.nowy, true); assert.deepEqual(await s.T.zrodloIzby.czekajace(), []); assert.equal((await s.T.oddaj({ zapis: zapis() })).nowy, false); await s.T.cisza();
    const [p] = await s.T.propozycje(); assert.equal(p.stan, 'do_zgody', p.powod); assert.match(s.prosby[1], /MIAŁA BŁĘDY/); assert.equal(p.odcisk.kod, '278C-DDAF'); assert.equal(s.ziarna.length, 1);
    const [z] = await s.T.zrodloIzby.czekajace(); assert.match(z.tytul, /Gwizdek Ostatniego Lotu/); assert.equal(z.obrazy.length, 1); assert.deepEqual(z.akcje.filter((x) => x.zdalnie).map((x) => x.id), ['przyjmij', 'odrzuc']); assert.deepEqual(await s.T.lista(), []);
    await s.T.zrodloIzby.decyduj(p.id, 'maluj'); await s.T.cisza(); assert.notEqual(s.ziarna[0], s.ziarna[1]);
    await s.T.zrodloIzby.decyduj(p.id, 'nazwij'); await s.T.cisza(); let [q] = await s.T.propozycje(); assert.deepEqual([q.stan, q.opis.nazwa.pl, s.ziarna.length], ['do_zgody', OPIS.nazwa_pl, 2], 'ta sama nazwa drugi raz jest zajęta, więc stara zostaje'); assert.match(s.prosby.at(-1), /zajęta/);
    assert.equal((await s.T.zrodloIzby.decyduj(p.id, 'przyjmij', {})).stan, 'przyjety'); assert.equal((await s.T.decyduj(p.id, 'przyjmij')).juz, true);
    const [t] = await s.T.lista(); assert.equal(t.tworca, 'teo-mas'); assert.equal(t.tantiemy_procent, 10); assert.equal(t.odcisk.skrot, p.odcisk.skrot); assert.ok(!t.metryka.pedzel); assert.equal((await s.T.metrykaNarodzin(p.id)).podpisZgodny, true); assert.deepEqual(s.xp.map((x) => x.id), ['pionek', 'paleta']); assert.equal((await s.T.oddaj({ zapis: zapis() })).twor.stan, 'przyjety');
    const k = path.join(s.kat, 'k', 'twory-grv.json'), d = JSON.parse(await fs.readFile(k, 'utf8')); d.wpisy[0].dane.nazwa.pl = 'Podmieniony'; assert.throws(() => zlozTwory(d.wpisy), /łańcuch/); await fs.writeFile(k, JSON.stringify(d)); await assert.rejects(s.T.lista(), /niespójna/);
    const w = { ...d.wpisy[0], lp: 2, poprzedni: d.wpisy[0].skrot }; d.wpisy[0].skrot = skrotWpisu(d.wpisy[0]); w.poprzedni = d.wpisy[0].skrot; w.skrot = skrotWpisu(w); assert.throws(() => zlozTwory([d.wpisy[0], w]), /drugi raz/);
});
test('trzy dziennie, potem jutro; bez nicku i bez wygranej nic nie powstaje', async () => {
    const o = atrapaOdciskow(), s = await stado({ odciski: o, odpowiedzi: [1, 2, 3, 4].map((i) => JSON.stringify({ ...OPIS, nazwa_pl: `${OPIS.nazwa_pl} ${'abcd'[i - 1]}` })) }); for (let i = 1; i <= DZIENNIE; i++) { o.k.o = sztuczny(i); await s.T.oddaj({}); } o.k.o = sztuczny(9); await assert.rejects(s.T.oddaj({}), (e) => e.status === 429 && /jutro/.test(e.message)); await s.T.cisza();
    const l = await s.T.propozycje(); assert.ok(l.every((p) => p.stan === 'do_zgody')); await s.T.decyduj(l[0].id, 'odrzuc', { powod: 'nudny' }); await assert.rejects(s.T.oddaj({}), /jutro/); s.zegar.t += 864e5; assert.equal((await s.T.oddaj({})).nowy, true); await s.T.cisza(); assert.deepEqual(await s.T.lista(), []);
    await assert.rejects((await stado({ odciski: o, nick: null })).T.oddaj({}), /nicku/); await assert.rejects((await stado({ odciski: { sprawdz: async () => { throw Object.assign(new Error('to nie wygrana'), { status: 422 }); } } })).T.oddaj({}), /wygrana/);
});
test('pędzel padł = twór czeka bez obrazu; model padł albo restart = błąd i ponowienie', async () => {
    const o = atrapaOdciskow(), s = await stado({ odciski: o, bezPedzla: true }); await s.T.oddaj({}); await s.T.cisza(); const [p] = await s.T.propozycje(); assert.equal(p.stan, 'do_zgody'); assert.match(p.uwagaObrazu, /karta zajęta/); assert.equal((await s.T.zrodloIzby.czekajace())[0].obrazy.length, 0);
    const z = await stado({ odciski: o, odpowiedzi: ['nic', 'nic'] }); await z.T.oddaj({}); await z.T.cisza(); const [q] = await z.T.propozycje(); assert.equal(q.stan, 'blad'); assert.match(q.powod, /dwa razy/); await z.T.ponow(q.id); await z.T.cisza(); assert.equal((await z.T.propozycje())[0].stan, 'do_zgody'); await assert.rejects(z.T.ponow(q.id), /nie czeka/);
    const f = path.join(z.kat, 'k', 'propozycje', `${q.id}.json`), d = JSON.parse(await fs.readFile(f, 'utf8')); await fs.writeFile(f, JSON.stringify({ ...d, stan: 'robi' })); const [r] = await (await stado({ kat: z.kat, odciski: o })).T.propozycje(); assert.equal(r.stan, 'blad'); assert.match(r.powod, /od nowa/);
});
test('trasy: oddanie, obraz, wzór i metryka; obcy i złe id odbijają się', async () => {
    const o = atrapaOdciskow(), s = await stado({ odciski: o }), app = express(); let lokalny = true; app.use(express.json()); app.use((q, _r, n) => { q.lokalny = lokalny; n(); }); zamontujTrasyTworow(app, s.T); const srv = app.listen(0), u = `http://127.0.0.1:${srv.address().port}/api/twory`;
    try {
        const d = await (await fetch(`${u}/oddaj`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json(); assert.equal(d.success, true); await s.T.cisza(); const id = d.twor.id, l = await (await fetch(u)).json(); assert.deepEqual([l.dzis, l.dziennie, l.propozycje.length], [1, 3, 1]);
        assert.equal(await (await fetch(`${u}/${id}/obraz`)).text(), 'obraz 1'); const w = await fetch(`${u}/${id}/wzor`); assert.match(w.headers.get('content-type'), /svg/); assert.equal((await fetch(`${u}/${id}/metryka`)).status, 404); await s.T.decyduj(id, 'przyjmij'); assert.equal((await (await fetch(`${u}/${id}/metryka`)).json()).podpisZgodny, true); assert.equal((await fetch(`${u}/..%2f..%2fx/obraz`)).status, 400);
        lokalny = false; assert.equal((await fetch(u)).status, 403); assert.equal((await fetch(`${u}/${id}/obraz`)).status, 403);
    } finally { srv.close(); }
});
test('przyjęty bez obrazu: domalowanie dochodzi drugim podpisanym wpisem, ale tylko raz', async () => {
    const o = atrapaOdciskow(), s = await stado({ odciski: o, bezPedzla: true }); await s.T.oddaj({}); await s.T.cisza(); const [p] = await s.T.propozycje(); await assert.rejects(s.T.domaluj(p.id), /nie czeka/); await s.T.decyduj(p.id, 'przyjmij'); assert.match((await s.T.lista())[0].uwagaObrazu, /karta zajęta/);
    await s.T.domaluj(p.id); await s.T.cisza(); assert.equal((await s.T.lista())[0].obraz, null, 'pędzel dalej padnięty: księga bez zmian');
    const z = await stado({ kat: s.kat, odciski: o }); await z.T.domaluj(p.id); assert.equal((await z.T.lista())[0].maluje, true); await z.T.cisza(); const [t] = await z.T.lista(); assert.match(t.obraz.sha256, /^[0-9a-f]{64}$/); assert.equal(t.uwagaObrazu, null); await assert.rejects(z.T.domaluj(p.id), /nie czeka/); assert.equal((await z.T.metrykaNarodzin(p.id)).podpisZgodny, true);
});
