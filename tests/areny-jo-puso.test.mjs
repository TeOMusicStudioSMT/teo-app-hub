// 🏟️ Areny Stada: model pisze i wybiera, załogę i strzały układa PRAWDZIWA gra w osobnym procesie, ✓ w Izbie otwiera arenę (atrapa modelu).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { bledySlow, bramaGry, utworzArenyJoPuso, zamontujTrasyAren } from '../services/ArenyJoPuso.js';

const GRA = process.env.ONE_JO_PUSO || path.resolve(process.cwd(), '..', '_OtakOs_Apki', 'one-jo-puso'), jest = fsSync.existsSync(path.join(GRA, 'src', 'minigames', 'abordaz', 'proba.mjs')), opcje = { skip: !jest && 'brak gry One Jo-Puso z arenami obok Katedry' };
const dobra = (o = {}) => ({ nazwa: { pl: 'Szalupa trzech wymówek', en: 'The Dinghy of Three Excuses' }, opis: { pl: 'Ktoś zjadł cały zapas sucharów, a teraz nikt nie chce się przyznać.', en: 'Someone ate all the ship’s biscuits and now nobody will own up.' }, ksztalt: 'szalupa', trudnosc: 2, ...o });
async function warsztat(odpowiedzi, o = {}) {
    const kat = await fs.mkdtemp(path.join(os.tmpdir(), 'areny-')), gra = path.join(kat, 'gra'), prosby = [], xp = [], zegar = { t: Date.parse('2026-12-28T12:00:00Z') }; let n = 0; for (const k of ['src/minigames/abordaz', 'src/swiat']) await fs.cp(path.join(GRA, k), path.join(gra, k), { recursive: true }); await fs.copyFile(path.join(GRA, 'package.json'), path.join(gra, 'package.json')); for (const k of ['public', 'dist']) await fs.mkdir(path.join(gra, k));
    return { kat, gra, prosby, xp, zegar, A: utworzArenyJoPuso({ katalog: path.join(kat, 'w'), katalogGry: gra, teraz: () => zegar.t, pisz: async (x) => { prosby.push(x); const r = odpowiedzi[Math.min(n++, odpowiedzi.length - 1)]; return typeof r === 'string' ? r : JSON.stringify(typeof r === 'function' ? r(x) : r); }, model: () => 'atrapa', karta: async () => null, czyWyklute: async (a) => (o.wykluci ?? ['pionek', 'kronikarz']).includes(a), nagroda: async (x) => xp.push(x), ...(o.brama ? { brama: o.brama } : {}), ...(o.zrzut ? { zrzut: o.zrzut } : {}) }) };
}
test('arena od Stada: błędy wracają do modelu, brama gry ją składa, a ✓ otwiera ją w grze', opcje, async () => {
    const k = await warsztat(['to nie json', dobra({ opis: { pl: 'Za krótko', en: 'Short' } }), dobra(), (x) => dobra({ nazwa: { pl: 'Inna nazwa', en: 'Another Name' }, ksztalt: x.ksztalt.properties.ksztalt.enum[0] })], { zrzut: async ({ zapytanie, plik }) => { assert.match(zapytanie, /^arena=r-[0-9a-f]{8}$/); await fs.mkdir(path.dirname(plik), { recursive: true }); await fs.writeFile(plik, 'x'); return plik; } }), p = await k.A.zaproponuj({ temat: 'suchary' });
    assert.equal(p.stan, 'do_zgody', p.powod); assert.equal(p.wolan, 3); assert.equal(p.autor, 'pionek'); assert.match(k.prosby[0].prompt, /Temat od Suwerena: suchary/); assert.match(k.prosby[2].prompt, /opis\.pl/); assert.equal(p.arena.zaloga.length, 4); assert.equal(p.arena.autor, 'Pionek'); assert.ok(p.szansa >= 0.35 && p.szansa <= 0.85); assert.equal((await k.A.szkic(p.id)).arena.id, `arena-${p.id}`); assert.equal(await k.A.dzisiejsza(), null);
    const [z] = await k.A.zrodloIzby.czekajace(); assert.match(z.tytul, /Szalupa trzech wymówek.*pionek/); assert.match(z.opis, /bot wygrywa \d+% partii/); assert.equal(z.obrazy.length, 1); assert.ok(z.akcje.every((a) => a.zdalnie)); assert.equal((await k.A.zrodloIzby.decyduj(p.id, 'przyjmij', {})).stan, 'przyjeta'); assert.equal((await k.A.decyduj(p.id, 'przyjmij')).juz, true);
    for (const x of ['public', 'dist']) assert.equal(JSON.parse(await fs.readFile(path.join(k.gra, x, 'areny', 'dzis.json'), 'utf8')).id, `arena-${p.id}`); assert.equal(k.xp[0].klucz, `arena:${p.id}`);
    k.zegar.t += 1000; const d = await k.A.zaproponuj(); assert.equal(d.stan, 'do_zgody', d.powod); assert.equal(d.autor, 'kronikarz', 'następną układa ktoś inny'); assert.ok(!k.prosby.at(-1).ksztalt.properties.ksztalt.enum.includes('szalupa'), 'wczorajszy kształt odpoczywa'); assert.match(k.prosby.at(-1).prompt, /już były.*Szalupa trzech wymówek/);
});
test('złe rozstawienie losuje kod, a model, który się upiera, kończy się czytelnym błędem', opcje, async () => {
    let n = 0; const k = await warsztat([dobra()], { brama: async (p) => (!p ? { ksztalty: { szalupa: 'mała' } } : ++n < 3 ? { arena: null, bledy: ['szansa: bot wygrywa 97% partii'] } : { arena: { ...p, poklad: ['x'], zaloga: [], strzaly: 12, nagroda: { dublony: 18 } }, bledy: [], szansa: 0.6 }) }), a = await k.A.zaproponuj(); assert.equal(a.stan, 'do_zgody', a.powod); assert.equal(a.wolan, 1); assert.equal(n, 3);
    const zly = await warsztat([dobra({ ksztalt: 'sterowiec' })]), b = await zly.A.zaproponuj(); assert.equal(b.stan, 'blad'); assert.match(b.powod, /po 3 próbach.*ksztalt/); await assert.rejects(zly.A.szkic(b.id), /Nie ma takiej/); await assert.rejects(zly.A.szkic('../x'), /Złe id/);
    assert.match(bledySlow(dobra({ opis: { pl: 'to samo', en: 'to samo' } })).join(), /kopią polskiego/); assert.match(bledySlow(dobra({ nazwa: { pl: 'a', en: 'Łódź' } })).join(), /polskich liter/); assert.match(bledySlow(dobra(), ['szalupa trzech wymówek']).join(), /już była/); assert.deepEqual(bledySlow(dobra()), []);
});
test('prawdziwa brama: lista kształtów i odmowa zamiast wywrotki', opcje, async () => {
    const kat = await fs.mkdtemp(path.join(os.tmpdir(), 'brama-')), B = bramaGry(GRA); assert.ok(Object.keys((await B()).ksztalty).length >= 6); const w = await B({ ksztalt: 'x' }, path.join(kat, 'x.json')); assert.equal(w.arena, null); assert.match(w.bledy[0], /ksztalt/); assert.ok(!fsSync.existsSync(path.join(kat, 'x.json'))); await assert.rejects(bramaGry(kat)(), /nie odpowiedziała/);
});
test('noc pracuje raz i tylko między trzecią a siódmą, a trasy mówią po HTTP', opcje, async () => {
    const k = await warsztat([dobra()]), app = express(); k.zegar.t = new Date(2026, 11, 28, 12).getTime(); assert.equal(await k.A.nocnyPrzebieg(), null); k.zegar.t = new Date(2026, 11, 28, 4).getTime(); assert.equal((await k.A.nocnyPrzebieg()).stan, 'do_zgody'); assert.equal(await k.A.nocnyPrzebieg(), null);
    app.use(express.json()); zamontujTrasyAren(app, k.A); const s = await new Promise((ok) => { const x = app.listen(0, '127.0.0.1', () => ok(x)); }), U = `http://127.0.0.1:${s.address().port}/api/jo-puso/areny`;
    try { const j = await (await fetch(U)).json(); assert.equal(j.propozycje.length, 1); assert.equal(j.dzis, null); assert.equal((await (await fetch(`${U}/${j.propozycje[0].id}`)).json()).arena.wersja, 1); assert.equal((await fetch(`${U}/r-00000000`)).status, 404); assert.equal((await fetch(`${U}/zle`)).status, 400); assert.equal((await fetch(`${U}/zaproponuj`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"autor":"nikt"}' })).status, 400); } finally { s.close(); }
    k.zegar.t += 8 * 864e5; assert.equal((await k.A.propozycje())[0].stan, 'wygasla'); await assert.rejects((await warsztat([dobra()], { wykluci: [] })).A.zaproponuj(), /nie jest jeszcze wykluty/);
});
