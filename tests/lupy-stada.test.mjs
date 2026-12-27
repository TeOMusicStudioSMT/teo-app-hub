// 🎁 Łupy Stada: model wybiera z list gry, zła odpowiedź = jedna poprawka, ✓ w Izbie wkłada talizman do gry (prawdziwy dysk, atrapa modelu).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { losujRzadkosc, promptTalizmanu, slug, utworzLupyStada, zlozTalizman } from '../services/LupyStada.js';

const GRA = process.env.TEOQUEST_DIR || path.resolve(process.cwd(), '..', '_OtakOs_Apki', 'teoquest'), DANE = path.join(GRA, 'src', 'dane'), jest = fsSync.existsSync(path.join(DANE, 'lupy-zasady.json')), opcje = { skip: !jest && 'brak gry TeoQuest z łupami obok Katedry' };
const DOBRY = { nazwa_pl: 'Latarnia Świerszcza', nazwa_en: 'Cricket Lantern', opis_pl: 'Świeci tak długo, jak ktoś przy niej nuci.', opis_en: 'It glows for as long as someone hums beside it.', ksztalt: 'dzwonek', barwa: '#c08a3a', blask: '#B8FF9A', cechy: ['iskra'], material: 'zywy-korzen' };
async function warsztat(odpowiedzi, o = {}) {
    const kat = await fs.mkdtemp(path.join(os.tmpdir(), 'lupy-')), prosby = [], xp = [], zegar = { t: Date.parse('2026-12-26T12:00:00Z') };
    return { kat, prosby, xp, zegar, L: utworzLupyStada({ katalog: kat, katalogGry: GRA, los: () => o.los ?? 0, teraz: () => zegar.t, pisz: async (x) => { prosby.push(x.prompt); return odpowiedzi.shift() ?? '{}'; }, model: () => 'atrapa', karta: async () => null, czyWyklute: async (a) => (o.wykluci ?? ['paleta', 'pionek']).includes(a), nagroda: async (n) => xp.push(n), ...(o.zrzut ? { zrzut: o.zrzut } : {}) }) };
}
test('talizman ze Stada przechodzi przez sito PRAWDZIWEJ gry', opcje, async () => {
    const zasady = JSON.parse(await fs.readFile(path.join(DANE, 'lupy-zasady.json'), 'utf8')), w = zlozTalizman(DOBRY, { zasady, rzadkosc: 'pospolity', autor: 'paleta', znane: [] }); assert.deepEqual(w.bledy, undefined);
    const { oczyscTalizman } = await import(pathToFileURL(path.join(GRA, 'src', 'postep', 'lupy.ts')).href); assert.deepEqual(oczyscTalizman(w.talizman), w.talizman); assert.equal(w.talizman.id, 'teoquest-stado:latarnia-swierszcza');
    for (const [pole, zle, re] of [['cechy', ['iskra', 'moc'], /dokładnie 1/], ['cechy', ['niesmiertelnosc'], /z listy/], ['ksztalt', 'miecz', /ksztalt tylko/], ['barwa', 'złota', /#rrggbb/], ['nazwa_en', 'Świerszcz', /po angielsku/], ['opis_pl', 'Daje +50 do siły na zawsze.', /bez cyfr/], ['material', 'zloto', /material tylko/]]) assert.match(zlozTalizman({ ...DOBRY, [pole]: zle }, { zasady, rzadkosc: 'pospolity', autor: 'paleta', znane: [] }).bledy.join('; '), re, pole);
    assert.equal(losujRzadkosc(zasady, () => 0), 'pospolity'); assert.equal(losujRzadkosc(zasady, () => 0.999), 'legendarny'); assert.equal(slug('Żółta Łza!'), 'zolta-lza'); assert.ok(!/undefined/.test(promptTalizmanu({ zasady, rzadkosc: 'epicki', znane: [w.talizman], rola: 'x' })));
});
test('zła odpowiedź wraca z błędem, dobra czeka w Izbie, a ✓ oddaje ją grze i płaci XP raz', opcje, async () => {
    const k = await warsztat([JSON.stringify({ ...DOBRY, cechy: [] }), `<think>hm</think>\n${JSON.stringify(DOBRY)}`], { zrzut: async ({ plik, zapytanie }) => { assert.match(decodeURIComponent(zapytanie), /Latarnia/); await fs.mkdir(path.dirname(plik), { recursive: true }); await fs.writeFile(plik, 'x'); return plik; } }), p = await k.L.zaproponuj(); assert.equal(p.stan, 'do_zgody', p.powod); assert.match(k.prosby[1], /MIAŁA BŁĘDY: cechy: dokładnie 1/);
    assert.deepEqual(await k.L.talizmany(), []); const [z] = await k.L.zrodloIzby.czekajace(); assert.match(z.tytul, /Latarnia Świerszcza.*paleta/); assert.equal(z.obrazy.length, 1); assert.ok(z.akcje.every((a) => a.zdalnie)); assert.equal((await k.L.zrodloIzby.decyduj(p.id, 'przyjmij', {})).stan, 'przyjeta'); assert.equal((await k.L.decyduj(p.id, 'przyjmij')).juz, true); assert.equal((await k.L.talizmany()).length, 1); assert.deepEqual(k.xp.map((x) => x.klucz), [`lupy:${p.id}`]);
});
test('autorzy na zmianę, dubel odpada, trzy czekające zatrzymują nowe, a stara propozycja wygasa', opcje, async () => {
    const inny = (n, e) => JSON.stringify({ ...DOBRY, nazwa_pl: n, nazwa_en: e }), k = await warsztat([inny('Latarnia Świerszcza', 'Cricket Lantern'), inny('Latarnia Świerszcza', 'Cricket Lantern'), inny('Guzik Olbrzyma', 'Giant Button'), inny('Ziarno Ciszy', 'Seed of Silence')]);
    const a = await k.L.zaproponuj(); k.zegar.t += 1000; const b = await k.L.zaproponuj(); assert.deepEqual([a.autor, b.autor, b.talizman?.nazwa.pl], ['paleta', 'pionek', 'Guzik Olbrzyma']); k.zegar.t += 1000; assert.equal((await k.L.zaproponuj()).autor, 'paleta'); await assert.rejects(k.L.zaproponuj(), /czekają już 3/);
    k.zegar.t += 15 * 864e5; assert.ok((await k.L.propozycje()).every((x) => x.stan === 'wygasla')); await assert.rejects((await warsztat([], { wykluci: [] })).L.zaproponuj(), /nie jest jeszcze wykluty/); const z = await (await warsztat(['nic', '{}'])).L.zaproponuj(); assert.equal(z.stan, 'blad'); assert.match(z.powod, /dwa razy/);
});

test('przyjęty talizman ma kształt, który Katedra umie opieczętować', opcje, async () => {
    const { wadaPrzedmiotu } = await import('../services/PieczecPrzedmiotu.js'), k = await warsztat([JSON.stringify(DOBRY)]), p = await k.L.zaproponuj(); assert.deepEqual(await k.L.przedmioty(), []); await k.L.decyduj(p.id, 'przyjmij'); const [x] = await k.L.przedmioty(); assert.equal(wadaPrzedmiotu(x), null); assert.equal(x.zrodlo, 'teoquest-stado'); assert.equal((await k.L.talizmany())[0].zrodlo, 'stado', 'gra dostaje to, co dawniej');
});
