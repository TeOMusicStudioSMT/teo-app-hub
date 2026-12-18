// 🏗️ Budowniczy Pokojów: pokój dnia (projekt → Księga → generator → Izba), raz na dzień, dodatek dnia przez Stado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fsSync from 'node:fs';
import { fileURLToPath } from 'node:url';
import { utworzBudowniczego, sprawdzProjekt, wyciagnijJson, tydzien, ziarnoZ, generatorWProcesie, promptPokoju } from '../services/BudowniczyPokojow.js';

const TU = path.dirname(fileURLToPath(import.meta.url));
const GRA = path.resolve(TU, '..', '..', '_OtakOs_Apki', 'swiaty-katedry');
const KATALOG = { motywy: [{ id: 'latarnia', nazwa: 'Latarnia' }, { id: 'zima', nazwa: 'Zima' }], mechaniki: [{ id: 'pokretlo', nazwa: 'Pokrętła' }, { id: 'zagadka', nazwa: 'Zagadka' }] };
const tmp = () => fsSync.mkdtempSync(path.join(os.tmpdir(), 'budowniczy-'));

function atrapaKsiegi() {
    const projekty = [];
    return {
        projekty,
        stan: async () => ({ wpisy: [], projekty }),
        dodajProjekt: async ({ blueprint, ziarno, model, autor }) => { const p = { id: `p-20261217-${String(projekty.length).padStart(6, '0')}`, ...blueprint, ziarno, model, autor, kod: 'g1.x', stan: 'czeka' }; projekty.unshift(p); return { projekt: p }; },
        zbudowany: async (id, manifest) => { const p = projekty.find((x) => x.id === id); p.stan = 'zbudowany'; assert.equal(manifest.id, id); return { swiat: 'projekty-ai', pokoj: id }; },
        odrzuc: async (id) => { projekty.find((x) => x.id === id).stan = 'odrzucony'; },
    };
}
const dobry = JSON.stringify({ tytul: 'Latarnia Echa', opis: 'Mgła i światło.', motyw: 'latarnia', mechaniki: ['pokretlo'] });

function budowniczy(o = {}) {
    const ksiega = o.ksiega ?? atrapaKsiegi();
    let dzien = o.dzien ?? new Date('2026-12-17T08:00:00Z');
    const odpowiedzi = [...(o.odpowiedzi ?? [dobry])];
    const B = utworzBudowniczego({
        katalog: tmp(), ksiega, teraz: () => dzien,
        generator: { katalog: async () => KATALOG, zbuduj: async ({ id }) => ({ ok: true, manifest: { id, swiat: 'projekty-ai', nazwa: 'Latarnia Echa' } }) },
        pisz: async () => odpowiedzi.shift() ?? dobry, model: () => 'gemma4:e4b', czyWyklute: async () => o.wyklute ?? true,
        stado: o.stado, pokojeSwiata: o.pokojeSwiata,
    });
    return { B, ksiega, nastepnyDzien: () => { dzien = new Date(dzien.getTime() + 86_400_000); } };
}

test('czyste: JSON z odpowiedzi modelu, sprawdzenie projektu, tydzień, ziarno', () => {
    assert.deepEqual(wyciagnijJson('<think>hm {x}</think>```json\n{"a":1}\n```'), { a: 1 });
    assert.equal(wyciagnijJson('bez json'), null);
    assert.ok(sprawdzProjekt(JSON.parse(dobry), KATALOG, 5).blueprint);
    const zly = sprawdzProjekt({ tytul: 'Ok tytuł', opis: '', motyw: 'karczma', mechaniki: ['pokretlo'] }, KATALOG, 5);
    assert.equal(zly.blueprint, null);
    assert.match(zly.bledy.join(), /spoza listy/);
    assert.equal(tydzien(new Date('2026-12-17T10:00:00Z')), '2026-12-14');   // czwartek → poniedziałek
    assert.equal(ziarnoZ('a'), ziarnoZ('a'));
    assert.match(promptPokoju({ katalog: KATALOG, tytulyPuli: ['Stara Wieża'], dzien: '2026-12-17' }), /Stara Wieża/);
});

test('pokój dnia → Księga → Izba → ✓ do puli; drugi raz tego dnia = nic, następnego dnia znowu', async () => {
    const { B, ksiega, nastepnyDzien } = budowniczy();
    const { propozycja } = await B.pokojDnia();
    assert.equal(propozycja.stan, 'do_zgody');
    assert.equal(ksiega.projekty[0].stan, 'czeka');
    const izba = await B.zrodloIzby.czekajace();
    assert.equal(izba.length, 1);
    assert.match(izba[0].tytul, /Latarnia Echa/);
    assert.equal((await B.pokojDnia()).nic, true);
    const w = await B.zrodloIzby.decyduj(propozycja.id, 'przyjmij');
    assert.deepEqual(w, { stan: 'przyjeta', pokoj: `projekty-ai/${ksiega.projekty[0].id}` });
    assert.equal(ksiega.projekty[0].stan, 'zbudowany');
    assert.equal((await B.zrodloIzby.decyduj(propozycja.id, 'przyjmij')).juz, true);
    nastepnyDzien();
    const drugi = await B.pokojDnia();
    assert.equal(drugi.propozycja.stan, 'do_zgody');
    await B.decyduj(drugi.propozycja.id, 'odrzuc');
    assert.equal(ksiega.projekty[0].stan, 'odrzucony');
});

test('🏃 pokój z biegu: projekt z Księgi → Izba (bez limitu dnia i Jaja), dubel = ta sama propozycja, ✓ buduje', async () => {
    const ksiega = atrapaKsiegi();
    ksiega.projekty.push({ id: 'p-20261218-abc123', wpis: 'w-20261218-def456', tytul: 'Wieża Echa', opis: 'Echo.', motyw: 'latarnia', mechaniki: ['zagadka'], ziarno: 7, kod: 'g1.latarnia.zagadka.7', model: 'gemma4:e4b', stan: 'czeka' });
    ksiega.projekty.push({ id: 'p-20261217-000aaa', tytul: 'Stara Latarnia', motyw: 'latarnia', mechaniki: ['zagadka'], stan: 'zbudowany' });
    const { B } = budowniczy({ ksiega, wyklute: false });
    await B.pokojDnia().catch(() => {});   // niewykluty: pokój dnia odmawia, pokój z biegu nie
    const zBiegu = { bieg: 'nb-20261218-010203-aaaaaa', najtrudniejsze: 'Pokrętło przy drzwiach.' };
    const { propozycja } = await B.pokojZProjektu({ projekt: 'p-20261218-abc123', zBiegu });
    assert.equal(propozycja.stan, 'do_zgody');
    assert.equal(propozycja.zrodlo, 'bieg');
    assert.equal(ksiega.projekty[0].stan, 'czeka', 'bez ✓ nic się nie buduje');
    const izba = await B.zrodloIzby.czekajace();
    assert.match(izba[0].tytul, /^🏃 Pokój z biegu: Latarnia Echa/);
    assert.match(izba[0].opis, /najtrudniejsze w biegu: Pokrętło/);
    assert.match(izba[0].opis, /ten sam wygląd i zagadki co w puli: Stara Latarnia/);
    assert.equal((await B.pokojZProjektu({ projekt: 'p-20261218-abc123' })).juz, true);
    await assert.rejects(B.pokojZProjektu({ projekt: 'p-20261218-ffffff' }), /nie ma projektu/);
    await assert.rejects(B.pokojZProjektu({ projekt: '../x' }), /Złe id/);
    await B.decyduj(propozycja.id, 'przyjmij');
    assert.equal(ksiega.projekty[0].stan, 'zbudowany');
});

test('zły projekt: jedna poprawka, potem błąd wprost; niewykluty = 409', async () => {
    const zly = JSON.stringify({ tytul: 'X', motyw: 'karczma', mechaniki: [] });
    const poprawiony = budowniczy({ odpowiedzi: [zly, dobry] });
    assert.equal((await poprawiony.B.pokojDnia()).propozycja.stan, 'do_zgody');
    const nieudany = budowniczy({ odpowiedzi: [zly, zly] });
    const w = await nieudany.B.pokojDnia();
    assert.equal(w.propozycja.stan, 'blad');
    assert.match(w.propozycja.powod, /dwa razy/);
    await assert.rejects(budowniczy({ wyklute: false }).B.pokojDnia(), /nie jest jeszcze wykluty/);
});

test('dodatek dnia: Stado z autorem Budowniczym, pokoje po kolei, raz dziennie', async () => {
    const wolania = [];
    const { B, nastepnyDzien } = budowniczy({
        stado: { zaproponuj: async (o) => { wolania.push(o); return { id: `s-${wolania.length}`, stan: 'robi' }; } },
        pokojeSwiata: async (sw) => (sw === 'one-jo-puso' ? ['karczma', 'mini-katedra'] : []),
    });
    const a = await B.dodatekDnia();
    assert.deepEqual(a.cel, { swiat: 'one-jo-puso', pokoj: 'karczma' });
    assert.equal(wolania[0].autor, 'budowniczy');
    assert.equal((await B.dodatekDnia()).nic, true);
    nastepnyDzien();
    assert.deepEqual((await B.dodatekDnia()).cel, { swiat: 'one-jo-puso', pokoj: 'mini-katedra' });
});

test('generator w osobnym procesie stawia prawdziwy pokój gry', { skip: !fsSync.existsSync(path.join(GRA, 'src', 'towarzysz', 'ksiegaAI.ts')) && 'brak gry obok mostu' }, async () => {
    const g = generatorWProcesie({ skrypt: path.join(TU, '..', 'scripts', 'budowniczy', 'generator.mjs') });
    const k = await g.katalog();
    assert.ok(k.motywy.some((m) => m.id === 'latarnia'));
    const w = await g.zbuduj({ blueprint: JSON.parse(dobry), ziarno: 5, id: 'p-20261217-aaaaaa' });
    assert.equal(w.ok, true);
    assert.equal(w.manifest.id, 'p-20261217-aaaaaa');
    assert.ok(w.manifest.obiekty.some((o) => o.akcja?.rodzaj === 'pokretlo'));
    // 🌐 ten sam pokój po angielsku: nakładka zna tylko id polskiego pokoju; obcy szkielet = powód, nie zgadywanie
    const n = await g.nakladkaEn({ blueprint: JSON.parse(dobry), ziarno: 5, id: 'p-20261217-aaaaaa', pl: w.manifest });
    assert.equal(n.ok, true, n.bledy?.join('; '));
    const ids = new Set([...w.manifest.obiekty, ...w.manifest.skarby].map((o) => o.id));
    assert.ok(Object.keys(n.nakladka.elementy).length > 0 && Object.keys(n.nakladka.elementy).every((id) => ids.has(id)));
    assert.match(n.nakladka.nazwa, /^AI Room: /);   // projekt bez tytulEn — nie udajemy tłumaczenia
    const obcy = structuredClone(w.manifest); obcy.obiekty[0].poz = [0, 0, 0];
    assert.equal((await g.nakladkaEn({ blueprint: JSON.parse(dobry), ziarno: 5, id: 'p-20261217-aaaaaa', pl: obcy })).ok, false);
});
