// 🌍🐑 Stado Światów v0 (services/StadoSwiatow.js): limity zmiany, propozycja → Izba → ✓ przez PokojeSwiatow.zapisz.
// Kopia danych gry w katalogu tymczasowym, atrapa Składnicy (puste pliki) i modelu, prawdziwy HTTP. Plików gry test nie dotyka.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { execFileSync } from 'node:child_process';
/** Pokoje do atrap z TEGO commita gry (Etap 1 na main): żywe pokoje zmienia Suweren i Stado, a kolejne wersje
 * (zagadki, wygląd B) przestawiają latarnie i rzeczy — testy liczą na stałą treść. Brak commita = plik z dysku. */
const POKOJE_Z_COMMITA = process.env.OTAKOS_POKOJE_COMMIT || 'd582399';
import { utworzPokoje, zamontujTrasyPokojow } from '../services/PokojeSwiatow.js';
import { utworzStadoSwiatow, zamontujTrasyStada, zastosujZmiane, sprawdzZmiane, LIMITY_ZMIANY, przyklad, idDoGry, kadrZmiany, warunekZrzutu, obrysNaPodlodze, promptPokoju } from '../services/StadoSwiatow.js';
import { obrysGlb, zlozGlb } from '../services/GlbTekstury.js';
import { oczyscManifest } from '../services/SwiatyKatedry.js';

const GRA_PRAWDZIWA = path.resolve(process.cwd(), '..', '_OtakOs_Apki', 'swiaty-katedry');
const opcje = { skip: !fsSync.existsSync(path.join(GRA_PRAWDZIWA, 'public', 'swiaty')) && 'brak gry swiaty-katedry obok Katedry' };
const STATEK = 'skladnica:bryly/a-single-pirate-sailing-ship-with-a-tall/model.glb';
const CIEZKA = 'skladnica:bryly/ciezka/model.glb';

/** Czy commit atrap jest w repo gry. Jest = pokój, którego w nim nie ma, nie wchodzi do atrap (nowy pokój ma swoje
 *  drzwi w NOWSZYCH wersjach sąsiadów — sam, obok sąsiadów z commita, byłby „nie do przejścia”). Nie ma = żywe pliki. */
const COMMIT_ATRAP_JEST = (() => { try { execFileSync('git', ['cat-file', '-e', `${POKOJE_Z_COMMITA}^{commit}`], { cwd: GRA_PRAWDZIWA, stdio: 'ignore' }); return true; } catch { return false; } })();

/** Treść pokoju Z COMMITA gry (żywy pokój zmienia Suweren przez Izbę — testy nie mogą od tego zależeć). */
function pokojZRepo(swiat, plik) {
    const wzgl = `public/swiaty/${swiat}/pokoje/${plik}`;
    try { return JSON.parse(execFileSync('git', ['show', `${POKOJE_Z_COMMITA}:${wzgl}`], { cwd: GRA_PRAWDZIWA, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); }
    catch { return COMMIT_ATRAP_JEST ? null : JSON.parse(fsSync.readFileSync(path.join(GRA_PRAWDZIWA, wzgl), 'utf8')); }
}
/** Atrapa obrysu GLB {min, max}: statek 0,72 × 1 × 0,99 (jak prawdziwy), postacie i reszta ~0,9 × 1,75 × 0,45. */
const obrysAtrapa = (b) => (String(b).includes('a-single-pirate-sailing-ship') ? { min: [-0.36, 0, -0.5], max: [0.36, 1, 0.49] } : { min: [-0.45, 0, -0.22], max: [0.45, 1.75, 0.22] });

/** Dobra zmiana dla Karczmy: beczka w wolnym kącie, statek przy beczkach, ciepłe światło. */
const dobra = () => ({
    dodaj: {
        obiekty: [
            { id: 'beczka-stada', nazwa: 'Beczka rumu', ksztalt: 'beczka', kolor: '#6b4a2b', poz: [-5, 0, -1], wysokosc: 1 },
            { id: 'statek-w-butelce', nazwa: 'Statek w butelce', bryla: STATEK, poz: [5, 0, 1], wysokosc: 0.5 },
        ],
        swiatla: [{ id: 'swieca-kata', kolor: '#ffcf8a', moc: 2, poz: [-5, 2.5, -1], zasieg: 6 }],
    },
    uzasadnienie: 'Pusty kąt przy ścianie prosił się o beczkę, a statek w butelce mówi, że to karczma żeglarzy.',
});

async function przygotuj(t, { odpowiedzi = [], wyklute = true, kartaZajeta = null, bezSkladnicy = false, zrzut = undefined, teraz = () => Date.UTC(2026, 11, 14, 12) } = {}) {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'stado-swiatow-'));
    t.after(() => fs.rm(tmp, { recursive: true, force: true }));
    const gra = path.join(tmp, 'gra'), skladnica = path.join(tmp, 'skladnica');
    await fs.cp(path.join(GRA_PRAWDZIWA, 'public', 'swiaty'), path.join(gra, 'public', 'swiaty'), { recursive: true });
    const brylyPokojow = new Set([CIEZKA]);
    for (const s of await fs.readdir(path.join(gra, 'public', 'swiaty'))) for (const f of await fs.readdir(path.join(gra, 'public', 'swiaty', s, 'pokoje'))) {
        const m = pokojZRepo(s, f);
        if (!m) { await fs.rm(path.join(gra, 'public', 'swiaty', s, 'pokoje', f)); continue; }
        await fs.writeFile(path.join(gra, 'public', 'swiaty', s, 'pokoje', f), JSON.stringify(m, null, 2));
        for (const o of [...m.obiekty, ...m.skarby]) if (o.bryla) brylyPokojow.add(o.bryla);
    }
    for (const b of brylyPokojow) {
        const [, id, plik] = b.match(/^skladnica:bryly\/([^/]+)\/(.+)$/);
        await fs.mkdir(path.join(skladnica, 'bryly', id), { recursive: true });
        await fs.writeFile(path.join(skladnica, 'bryly', id, plik), '');
    }
    const pokoje = utworzPokoje({ katalogGry: gra, skladnica });
    const zapytania = [];
    const kolejka = [...odpowiedzi];
    const S = utworzStadoSwiatow({
        katalog: path.join(tmp, 'wymiar', 'stado-swiatow'), pokoje, skladnica: bezSkladnicy ? path.join(tmp, 'nie-ma') : skladnica, teraz,
        pisz: async (z) => { zapytania.push(z); const o = kolejka.shift(); return typeof o === 'string' ? o : JSON.stringify(o); },
        model: () => 'atrapa:1', karta: async () => 'Jesteś Paleta.', czyWyklute: async () => wyklute,
        kartaZajeta: async () => kartaZajeta,
        zrzut,
        liczObrys: async (p) => obrysAtrapa(p.split(path.sep).join('/')),
        liczTrojkaty: async (p) => (p.includes(`${path.sep}ciezka${path.sep}`) ? 400_000 : p.includes('scena-tanca') ? 528_000 : 7_000),
    });
    return { tmp, gra, pokoje, S, zapytania, plikPokoju: path.join(gra, 'public', 'swiaty', 'one-jo-puso', 'pokoje', 'karczma.json') };
}

/** Kanoniczny manifest Karczmy z kopii prawdziwej gry. */
async function karczma() {
    return oczyscManifest(pokojZRepo('one-jo-puso', 'karczma.json')).manifest;
}
function sprawdz(zmiana, stary, { katalog = new Map([[STATEK, { nazwa: 'statek' }], [CIEZKA, { nazwa: 'ciężka' }]]), trojkaty } = {}) {
    const w = oczyscManifest(zastosujZmiane(stary, zmiana));
    const t = trojkaty ?? new Map([...(w.manifest?.obiekty ?? []), ...(w.manifest?.skarby ?? [])].filter((e) => e.bryla).map((e) => [e.bryla, e.bryla === CIEZKA ? 400_000 : 7_000]));
    const obrysy = new Map([...(w.manifest?.obiekty ?? stary.obiekty), ...stary.skarby].filter((e) => e.bryla).map((e) => [e.bryla, obrysAtrapa(e.bryla)]));
    return [...sprawdzZmiane(zmiana, stary, w.ok ? w.manifest : null, { katalog, trojkaty: t, obrysy }), ...(w.ok ? [] : w.bledy)];
}

test('sprawdzZmiane: dobra zmiana przechodzi, nowe obiekty zawsze bez kolizji', opcje, async () => {
    const m = await karczma();
    assert.deepEqual(sprawdz(dobra(), m), []);
    const po = oczyscManifest(zastosujZmiane(m, { dodaj: { obiekty: [{ ...dobra().dodaj.obiekty[0], kolizja: true }] } })).manifest;
    assert.equal(po.obiekty.at(-1).kolizja, false);
    // model z rozpędu dopisuje `kolizja` / `rodzaj` (prawdziwa próba 2026-12-14) — przyjęte i nadpisane, nie odrzucone
    const z = dobra(); z.dodaj.obiekty[0].kolizja = true; z.dodaj.swiatla[0].rodzaj = 'kierunkowe';
    assert.deepEqual(sprawdz(z, m), []);
    const po2 = oczyscManifest(zastosujZmiane(m, z)).manifest;
    assert.equal(po2.obiekty.at(-2).kolizja, false);
    assert.equal(po2.swiatla.at(-1).rodzaj, 'punkt');
});

test('wzór w prompcie sam przechodzi sprawdzenie w każdym prawdziwym pokoju (model, który go skopiuje, nie dostanie odmowy)', opcje, async () => {
    const G = path.join(GRA_PRAWDZIWA, 'public', 'swiaty');
    for (const s of await fs.readdir(G)) for (const f of (await fs.readdir(path.join(G, s, 'pokoje'))).filter((f) => !f.endsWith('.en.json'))) {
        const m = oczyscManifest(JSON.parse(await fs.readFile(path.join(G, s, 'pokoje', f), 'utf8'))).manifest;
        const obrysy = new Map([...m.obiekty, ...m.skarby, { bryla: STATEK }].filter((e) => e.bryla).map((e) => [e.bryla, obrysAtrapa(e.bryla)]));
        const wzor = przyklad(m, new Map([[STATEK, { nazwa: 'statek', wysokosc: 0.6 }]]), obrysy);
        assert.equal(wzor.dodaj.obiekty.length, 2, `${s}/${f}: wzór znalazł miejsce dla kształtu i bryły`);
        assert.equal(wzor.dodaj.obiekty[1].obrot, 90, 'obrót w stopniach, jak w grze');
        assert.deepEqual(sprawdz(wzor, m), [], `${s}/${f}`);
    }
});

test('id z polskimi literami i spacjami → zapis gry, nazwa nietknięta (prawdziwa próba 2026-12-14)', () => {
    assert.equal(idDoGry('mapa-lądowa'), 'mapa-ladowa');
    assert.equal(idDoGry('żupan-na-wieszaku'), 'zupan-na-wieszaku');
    assert.equal(idDoGry('Drewniany Ławki!'), 'drewniany-lawki');
    assert.equal(idDoGry('ąę'), 'ae');
});

test('sprawdzZmiane: każdy limit zmiany Stada odmawia z powodem', opcje, async () => {
    const m = await karczma();
    const zle = (zmien, oczekiwane) => {
        const z = dobra(); zmien(z);
        const b = sprawdz(z, m);
        assert.ok(b.some((x) => x.includes(oczekiwane)), `brak „${oczekiwane}” w: ${b.join(' | ')}`);
    };
    zle((z) => { z.dodaj.obiekty.push(...[1, 2].map((i) => ({ id: `b-${i}`, ksztalt: 'beczka', poz: [-5, 0, i - 3], wysokosc: 1 }))); }, 'za dużo obiektów');
    zle((z) => { z.dodaj.swiatla.push({ id: 's2', kolor: '#ffffff', moc: 1, poz: [0, 2, 0] }, { id: 's3', kolor: '#ffffff', moc: 1, poz: [1, 2, 0] }); }, 'za dużo świateł');
    zle((z) => { z.dodaj.obiekty[1].bryla = 'skladnica:bryly/wiesio-lacznik-wersja-do-gry/wiesio-gra.glb'; }, 'nie ma w katalogu dozwolonych');
    zle((z) => { z.dodaj.obiekty[0].poz = [0.3, 0, 3.2]; }, 'miejscu startu');
    zle((z) => { z.dodaj.obiekty[0].poz = [-1.6, 0, -2]; }, 'zasłania „wiesio”');
    zle((z) => { z.dodaj.obiekty[0].poz = [5.8, 0, 0]; }, 'za blisko ściany');
    zle((z) => { z.dodaj.obiekty[1].bryla = CIEZKA; }, 'trójkątów (najwyżej 150000)');
    zle((z) => { z.dodaj.obiekty[0].id = 'lada'; }, 'id „lada”');   // walidator łapie dubel pierwszy
    zle((z) => { z.dodaj.obiekty[0].akcja = { rodzaj: 'opis', tekst: 'x' }; }, 'pole „akcja” niedozwolone');
    zle((z) => { z.dodaj.swiatla[0].moc = 9; }, 'moc 9 > 3');
    zle((z) => { z.dodaj.swiatla[0].zasieg = 40; }, 'zasięg 40 > 10');
    zle((z) => { z.zmien = { swiatla: [] }; }, 'nieznane pole zmiany „zmien”');
    zle((z) => { z.dodaj.skarby = []; }, 'Stado dodaje tylko obiekty i światła');
    zle((z) => { z.dodaj = { obiekty: [], swiatla: [] }; }, 'niczego nie dodaje');
    zle((z) => { z.dodaj.obiekty[0].poz = [99, 0, 0]; }, 'poza pokojem');   // walidator też pilnuje
    // suma pokoju: przy budżecie bryły trójkąty pokoju liczone z każdej bryły
    const b = sprawdz(dobra(), m, { trojkaty: new Map([[STATEK, LIMITY_ZMIANY.trojkatowPokoju]]) });
    assert.ok(b.some((x) => x.includes('pokój po zmianie miałby')), b.join(' | '));
});

test('katalog świata: rekwizyty z pokojów, bez postaci, skarbów i zbyt ciężkich', opcje, async (t) => {
    const { S } = await przygotuj(t);
    assert.deepEqual([...(await S.katalogSwiata('one-jo-puso')).keys()], [STATEK]);
    const teogochi = [...(await S.katalogSwiata('teogochi')).keys()].map((b) => b.split('/')[1]);
    assert.ok(!teogochi.some((b) => b.startsWith('jadziunia')), 'postać z dialogiem');
    assert.ok(!teogochi.some((b) => b.startsWith('scena-tanca')), '528 tys. trójkątów');
    assert.ok(teogochi.some((b) => b.startsWith('mini-teogochi-eterek')));
    await assert.rejects(S.katalogSwiata('nie-ma'), (e) => e.kod === 404);
});

test('propozycja: Paleta → do_zgody z opisem → Izba (✓/✕ zdalnie); druga naraz = 409', opcje, async (t) => {
    const { S, zapytania, pokoje } = await przygotuj(t, { odpowiedzi: [`<think>hm</think> Proszę: ${JSON.stringify(dobra())}`] });
    const p = await S.zaproponuj({ swiat: 'one-jo-puso', pokoj: 'karczma', czekaj: true });
    assert.equal(p.stan, 'do_zgody', p.powod);
    assert.equal(p.bazaWersji, (await pokoje.pokoj('one-jo-puso', 'karczma')).wersja);
    assert.equal(p.manifestPo.obiekty.length, 15);
    assert.match(p.opis, /Beczka rumu \(kształt beczka.*Statek w butelce \(bryła a-single-pirate.*światło #ffcf8a moc 2/);
    assert.match(zapytania[0].prompt, /POSTAĆ, gracz z nią rozmawia/);
    assert.match(zapytania[0].prompt, /a-single-pirate-sailing-ship/);
    assert.doesNotMatch(zapytania[0].prompt, /"skladnica:bryly\/wiesio/);
    const izba = await S.zrodloIzby.czekajace();
    assert.equal(izba.length, 1);
    assert.ok(izba[0].akcje.every((a) => a.zdalnie));
    assert.match(izba[0].opis, /karczma żeglarzy/);
    await assert.rejects(S.zaproponuj({ swiat: 'teogochi', pokoj: 'komnata-skladnicy' }), (e) => e.kod === 409 && /jedna naraz/.test(e.message));
});

test('zła odpowiedź → poprawka z listą błędów; dwie złe → blad, nic w Izbie', opcje, async (t) => {
    const z = dobra(); z.dodaj.obiekty[0].poz = [0, 0, 3.4];
    const { S, zapytania } = await przygotuj(t, { odpowiedzi: [z, dobra()] });
    const p = await S.zaproponuj({ swiat: 'one-jo-puso', pokoj: 'karczma', czekaj: true });
    assert.equal(p.stan, 'do_zgody');
    assert.equal(p.proby, 2);
    assert.match(zapytania[1].prompt, /POPRZEDNIA ODPOWIEDŹ BYŁA ZŁA:\n- beczka-stada: stoi na miejscu startu/);
    const { S: S2 } = await przygotuj(t, { odpowiedzi: ['nie wiem', 'dalej nie wiem'] });
    const p2 = await S2.zaproponuj({ swiat: 'one-jo-puso', pokoj: 'karczma', czekaj: true });
    assert.equal(p2.stan, 'blad');
    assert.match(p2.powod, /dwa razy.*to nie był JSON/);
    assert.deepEqual(await S2.zrodloIzby.czekajace(), []);
});

test('✓ = PokojeSwiatow.zapisz: v2 na dysku, kopia v0001, dziennik z autorem Stada; drugie ✓ niczego nie robi', opcje, async (t) => {
    const { S, pokoje, gra, plikPokoju } = await przygotuj(t, { odpowiedzi: [dobra()] });
    const p = await S.zaproponuj({ swiat: 'one-jo-puso', pokoj: 'karczma', czekaj: true });
    const v = p.bazaWersji;
    const w = await S.decyduj(p.id, 'przyjmij');
    assert.deepEqual(w, { stan: 'przyjeta', wersja: v + 1 });
    const naDysku = JSON.parse(await fs.readFile(plikPokoju, 'utf8'));
    assert.equal(naDysku.wersja, v + 1);
    assert.equal(naDysku.autor_zmiany, 'stado:paleta');
    assert.deepEqual({ ...naDysku, wersja: 0, autor_zmiany: null }, { ...p.manifestPo, wersja: 0, autor_zmiany: null }, 'zapisane dokładnie to, co na karcie');
    assert.ok(fsSync.existsSync(path.join(gra, 'historia', 'one-jo-puso', 'karczma', `v${String(v).padStart(4, '0')}.json`)));
    const wpis = (await pokoje.dziennik('one-jo-puso')).wpisy[0];
    assert.equal(wpis.autor, 'stado:paleta');
    assert.match(wpis.opis, /dodaje: Beczka rumu.*— Pusty kąt/);
    assert.deepEqual(await S.decyduj(p.id, 'przyjmij'), { stan: 'przyjeta', juz: true });
    assert.equal(JSON.parse(await fs.readFile(plikPokoju, 'utf8')).wersja, v + 1);
    assert.deepEqual(await S.zrodloIzby.czekajace(), []);
});

test('✓ po ręcznej zmianie pokoju → wygasla, pokój nietknięty; ✕ → odrzucona z powodem', opcje, async (t) => {
    const { S, pokoje, plikPokoju } = await przygotuj(t, { odpowiedzi: [dobra(), dobra()] });
    const p = await S.zaproponuj({ swiat: 'one-jo-puso', pokoj: 'karczma', czekaj: true });
    const { manifest } = await pokoje.pokoj('one-jo-puso', 'karczma');
    await pokoje.zapisz('one-jo-puso', 'karczma', { ...manifest, nazwa: 'Karczma Suwerena' }, { wersjaBazowa: p.bazaWersji });
    const przed = await fs.readFile(plikPokoju, 'utf8');
    await assert.rejects(S.decyduj(p.id, 'przyjmij'), (e) => e.kod === 409 && /nieaktualna/.test(e.message));
    assert.equal(await fs.readFile(plikPokoju, 'utf8'), przed);
    assert.equal((await S.propozycje())[0].stan, 'wygasla');
    const p2 = await S.zaproponuj({ swiat: 'one-jo-puso', pokoj: 'karczma', czekaj: true });
    assert.deepEqual(await S.decyduj(p2.id, 'odrzuc', { powod: 'za dużo beczek' }), { stan: 'odrzucona' });
    const zapis = (await S.propozycje()).find((x) => x.id === p2.id);
    assert.equal(zapis.decyzja.powod, 'za dużo beczek');
    await assert.rejects(S.decyduj('zle-id', 'przyjmij'), (e) => e.kod === 400);
});

test('7 dni bez decyzji → wygasla; duch po restarcie → blad (odczyt bez zapisu)', opcje, async (t) => {
    let dzis = Date.UTC(2026, 11, 14, 12);
    const { S, tmp } = await przygotuj(t, { odpowiedzi: [dobra()], teraz: () => dzis });
    const p = await S.zaproponuj({ swiat: 'one-jo-puso', pokoj: 'karczma', czekaj: true });
    dzis += 8 * 864e5;
    assert.equal((await S.propozycje())[0].stan, 'wygasla');
    assert.deepEqual(await S.zrodloIzby.czekajace(), []);
    const plik = path.join(tmp, 'wymiar', 'stado-swiatow', 'propozycje', `${p.id}.json`);
    await fs.writeFile(plik, JSON.stringify({ ...p, stan: 'robi' }));
    const nowy = (await przygotuj(t)).S;   // inny katalog — sprawdzamy duch w TEJ instancji (nie pracuje nad tym id)
    assert.ok(nowy);
    assert.equal((await S.propozycje())[0].stan, 'blad');
    assert.equal(JSON.parse(await fs.readFile(plik, 'utf8')).stan, 'robi', 'czekajace/propozycje tylko czytają');
});

test('bramka: niewykluta Paleta, zajęta karta, brak Składnicy, pokój z błędami → 409, nic nie powstaje', opcje, async (t) => {
    for (const [o, oczek] of [[{ wyklute: false }, /nie jest jeszcze wykluty/], [{ kartaZajeta: 'ComfyUI liczy render' }, /karta zajęta: ComfyUI/], [{ bezSkladnicy: true }, /nie widzę Składnicy/]]) {
        const { S } = await przygotuj(t, { odpowiedzi: [dobra()], ...o });
        await assert.rejects(S.zaproponuj({ swiat: 'one-jo-puso', pokoj: 'karczma' }), (e) => e.kod === 409 && oczek.test(e.message));
        assert.deepEqual(await S.propozycje(), []);
    }
    const { S, plikPokoju } = await przygotuj(t, { odpowiedzi: [dobra()] });
    await assert.rejects(S.zaproponuj({ swiat: 'one-jo-puso', pokoj: 'poklad' }), (e) => e.kod === 404);
    const m = JSON.parse(await fs.readFile(plikPokoju, 'utf8')); m.skrypt = 'x';
    await fs.writeFile(plikPokoju, JSON.stringify(m));
    await assert.rejects(S.zaproponuj({ swiat: 'one-jo-puso', pokoj: 'karczma' }), (e) => e.kod === 409 && /ma błędy na dysku/.test(e.message));
});

test('trasy HTTP: Stado przed pokojami, zaproponuj → propozycje → ✓', opcje, async (t) => {
    const { S, pokoje } = await przygotuj(t, { odpowiedzi: [dobra()] });
    const app = express();
    app.use(express.json());
    zamontujTrasyStada(app, S);
    zamontujTrasyPokojow(app, pokoje);
    const serwer = app.listen(0);
    t.after(() => serwer.close());
    const baza = `http://127.0.0.1:${serwer.address().port}/api/swiaty-katedry`;
    const zadaj = async (m, s, b) => { const r = await fetch(`${baza}${s}`, { method: m, headers: { 'content-type': 'application/json' }, body: b && JSON.stringify(b) }); return [r.status, await r.json()]; };
    let [st, o] = await zadaj('POST', '/stado/zaproponuj', { swiat: 'one-jo-puso', pokoj: 'karczma' });
    assert.equal(st, 200, JSON.stringify(o));
    assert.equal(o.propozycja.stan, 'robi');
    let lista;
    for (let i = 0; i < 50; i++) { [st, lista] = await zadaj('GET', '/stado/propozycje'); if (lista.propozycje[0]?.stan !== 'robi') break; await new Promise((r) => setTimeout(r, 20)); }
    assert.equal(st, 200);
    assert.equal(lista.propozycje[0].stan, 'do_zgody', 'GET /stado/propozycje nie wpadło w trasę pokoju');
    [st, o] = await zadaj('GET', '/stado/katalog/one-jo-puso');
    assert.deepEqual(o.katalog.map((k) => k.bryla), [STATEK]);
    [st, o] = await zadaj('POST', `/stado/${lista.propozycje[0].id}/przyjmij`, {});
    assert.equal(st, 200, JSON.stringify(o));
    assert.equal(o.wersja, lista.propozycje[0].bazaWersji + 1);
    [st, o] = await zadaj('POST', '/stado/zaproponuj', { swiat: 'one-jo-puso' });
    assert.equal(st, 400);
    [st, o] = await zadaj('GET', '/one-jo-puso/karczma');
    assert.equal(o.wersja, lista.propozycje[0].bazaWersji + 1, 'trasa pokoju dalej działa');
});

test('kadr zrzutu: środek i promień z nowych rzeczy + margines, r ≥ 2,5; bez pozycji = brak kadru', () => {
    assert.deepEqual(kadrZmiany(dobra()), { x: 0, z: 0, r: 6.6 });   // -5..5 i -1..1 → środek 0,0; najdalej √26 ≈ 5,1 + 1,5
    assert.deepEqual(kadrZmiany({ dodaj: { obiekty: [{ poz: [2, 0, -3] }] } }), { x: 2, z: -3, r: 2.5 });
    assert.equal(kadrZmiany({ dodaj: {} }), null);
    const w = warunekZrzutu('s-0000abcd-po');
    const ocen = (gra) => { globalThis.window = { __gra: gra }; try { return eval(w); } finally { delete globalThis.window; } };
    const gotowa = { znak: 's-0000abcd-po', stan: 'gra', elementy: [], bryly: { gotowe: 1, wszystkie: 2, bledy: ['x: 404'] } };
    assert.equal(ocen(gotowa), true);
    assert.equal(ocen({ ...gotowa, znak: null }), false, 'stara gra bez znaku = czekamy do limitu, nie zdjęcie Karczmy z pliku');
    assert.equal(ocen({ ...gotowa, elementy: undefined }), false, 'obrysy jeszcze nie gotowe');
    assert.equal(ocen({ ...gotowa, bryly: { gotowe: 0, wszystkie: 2, bledy: [] } }), false);
    assert.equal(ocen({ znak: 's-0000abcd-po', stan: 'blad' }), true, 'ekran błędu kończy czekanie od razu');
});

test('zrzuty „teraz / po”: raz, po walidacji, ten sam kadr, manifest w adresie → 2 obrazy na karcie Izby', opcje, async (t) => {
    const wolania = [];
    const zrzut = async (o) => {
        wolania.push(o);
        await fs.mkdir(path.dirname(o.plik), { recursive: true });
        await fs.writeFile(o.plik, 'png');
        return { plik: o.plik, gra: { stan: 'gra', bryly: { gotowe: 1, wszystkie: 2, bledy: o.plik.endsWith('-po.png') ? ['statek-w-butelce: 404'] : [] } } };
    };
    const z = dobra(); z.dodaj.obiekty[0].poz = [0, 0, 3.4];   // pierwsza zła → poprawka; zrzut dopiero po dobrej
    const { S } = await przygotuj(t, { odpowiedzi: [z, dobra()], zrzut });
    const p = await S.zaproponuj({ swiat: 'one-jo-puso', pokoj: 'karczma', czekaj: true });
    assert.equal(p.stan, 'do_zgody', p.powod);
    assert.equal(wolania.length, 2, 'pętla poprawek nie woła zrzutu');
    const q = wolania.map((w) => new URLSearchParams(w.zapytanie));
    assert.deepEqual(q.map((x) => x.get('kadr')), ['0,0,6.6', '0,0,6.6']);
    assert.deepEqual(q.map((x) => x.get('znak')), [`${p.id}-teraz`, `${p.id}-po`]);
    assert.equal(JSON.parse(q[0].get('probaJson')).obiekty.length, 13, '„teraz” = pokój z dysku');
    assert.equal(JSON.parse(q[1].get('probaJson')).obiekty.length, 15, '„po” = manifest propozycji');
    assert.ok(wolania[1].warunek.includes(`${p.id}-po`));
    assert.ok(wolania[0].zapytanie.length < 20_000, `adres ${wolania[0].zapytanie.length} znaków`);
    const [karta] = await S.zrodloIzby.czekajace();
    assert.equal(karta.obrazy.length, 2);
    assert.match(karta.opis, /podgląd: teraz → po/);
    assert.match(karta.opis, /⚠ bryła statek-w-butelce nie wczytała się/);
});

test('zerwany Chrome („Target closed”) → jedno ponowienie i obrazy są', opcje, async (t) => {
    let n = 0;
    const zrzut = async (o) => {
        if (n++ === 0) throw new Error('Protocol error (Page.captureScreenshot): Target closed');
        await fs.mkdir(path.dirname(o.plik), { recursive: true }); await fs.writeFile(o.plik, 'png');
        return { plik: o.plik, gra: { bryly: { bledy: [] } } };
    };
    const { S } = await przygotuj(t, { odpowiedzi: [dobra()], zrzut });
    await S.zaproponuj({ swiat: 'one-jo-puso', pokoj: 'karczma', czekaj: true });
    assert.equal(n, 3);
    assert.equal((await S.zrodloIzby.czekajace())[0].obrazy.length, 2);
});

test('zrzut padł → karta bez obrazów, z powodem; propozycja i tak w Izbie', opcje, async (t) => {
    const { S } = await przygotuj(t, { odpowiedzi: [dobra()], zrzut: async () => { throw new Error('gra nie doszła do zdjęcia w 120 s'); } });
    const p = await S.zaproponuj({ swiat: 'one-jo-puso', pokoj: 'karczma', czekaj: true });
    assert.equal(p.stan, 'do_zgody');
    const [karta] = await S.zrodloIzby.czekajace();
    assert.deepEqual(karta.obrazy, []);
    assert.match(karta.opis, /bez podglądu: gra nie doszła do zdjęcia/);
});


test('obrys GLB: narożniki min/max przez macierze węzłów (TRS, dzieci, kwantyzacja); bez min/max = null', () => {
    const json = {
        asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }],
        nodes: [{ scale: [2, 2, 2], children: [1] }, { translation: [1, 0, 0], rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2], mesh: 0 }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 } }, { attributes: { POSITION: 1 } }] }],
        accessors: [
            { componentType: 5126, count: 3, type: 'VEC3', min: [-1, 0, -0.5], max: [1, 2, 0.5] },
            { componentType: 5122, normalized: true, count: 3, type: 'VEC3', min: [0, 0, 0], max: [32767, 32767, 32767] },   // 0..1 po dekwantyzacji
        ],
    };
    const o = obrysGlb(zlozGlb(json, Buffer.alloc(0)));
    const z = (v) => v.map((n) => Math.round(n * 1000) / 1000);
    // obrót o 90° wokół y (x' = z, z' = −x): pierwsza [-0,5; 0,5] × [-1; 1], druga [0; 1] × [-1; 0]; +1 w x; skala ×2
    assert.deepEqual(z(o.min), [1, 0, -2]);
    assert.deepEqual(z(o.max), [4, 4, 2]);
    delete json.accessors[0].min;
    assert.equal(obrysGlb(zlozGlb(json, Buffer.alloc(0))), null);
});

test('obrys na podłodze: kształt rośnie z wysokością, bryła skalowana do wysokości, obrót w stopniach', () => {
    const p = obrysNaPodlodze({ ksztalt: 'lada', poz: [0, 0, 0], wysokosc: 0.5 });
    assert.deepEqual([p.szer, p.gleb].map((n) => +n.toFixed(2)), [1.65, 0.4]);
    const obrysy = new Map([[STATEK, { min: [-0.36, 0, -0.5], max: [0.36, 1, 0.49] }]]);
    const b = obrysNaPodlodze({ bryla: STATEK, poz: [2, 0, 1], wysokosc: 2 }, obrysy);
    assert.deepEqual([b.szer, b.gleb, b.x0, b.z1].map((n) => +n.toFixed(2)), [1.44, 1.98, 1.28, 1.99]);
    const o90 = obrysNaPodlodze({ bryla: STATEK, poz: [0, 0, 0], wysokosc: 2, obrot: 90 }, obrysy);
    assert.deepEqual([o90.szer, o90.gleb].map((n) => +n.toFixed(2)), [1.98, 1.44]);
    assert.equal(obrysNaPodlodze({ bryla: 'skladnica:bryly/nieznana/model.glb', poz: [0, 0, 0] }, obrysy), null);
});

test('reguły obrysu: szafa wchodząca w ścianę, w stół i w postać odpada z rozmiarem; sufit; bryła bez obrysu', opcje, async () => {
    const m = await karczma();
    // rzeczy z akcją (zagadki, wskazówki, drzwi) mają własny odstęp — tu sprawdzamy obrys, więc zostają tylko postacie
    for (const o of m.obiekty) if (o.akcja && o.akcja.rodzaj !== 'dialog') o.akcja = null;
    const zm = (o) => ({ dodaj: { obiekty: [o], swiatla: [] }, uzasadnienie: 'próba' });
    // środek 0,5 m od ściany jest OK, ale lada 3,3 m szerokości wystaje za ścianę
    const lada = sprawdz(zm({ id: 'dluga-lada', nazwa: 'Lada', ksztalt: 'lada', poz: [m.wymiary.x / 2 - 0.6, 0, 0], wysokosc: 1 }), m);
    assert.ok(lada.some((b) => /dluga-lada: ma 3,3 × 0,8 m na podłodze i wchodzi w ścianę/.test(b)), lada.join('\n'));
    // stoi tam, gdzie już stoi coś bez akcji → wchodzi w to
    const cel = m.obiekty.find((o) => !o.akcja && o.poz[1] === 0 && Math.abs(o.poz[0]) < m.wymiary.x / 2 - 1.5 && Math.abs(o.poz[2]) < m.wymiary.z / 2 - 1.5
        && Math.hypot(o.poz[0] - m.start.x, o.poz[2] - m.start.z) > 2.5 && m.obiekty.filter((a) => a.akcja).every((a) => Math.hypot(o.poz[0] - a.poz[0], o.poz[2] - a.poz[2]) > 2.5));
    assert.ok(cel, 'Karczma ma rzecz bez akcji z dala od startu i postaci');
    const wnim = sprawdz(zm({ id: 'kufer', nazwa: 'Kufer', ksztalt: 'skrzynia', poz: [cel.poz[0], 0, cel.poz[2]], wysokosc: 0.5 }), m);
    assert.ok(wnim.some((b) => b.includes(`kufer: ma 0,72 × 0,52 m na podłodze i wchodzi w „${cel.id}”`)), wnim.join('\n'));
    // duża szafa 1,3 m od postaci: środek przechodzi (≥ 1,2), obrys dotyka postaci
    const postac = m.obiekty.find((o) => o.akcja?.rodzaj === 'dialog');
    const zx = postac.poz[0] > 0 ? -1 : 1;
    const szafa = sprawdz(zm({ id: 'szafa', nazwa: 'Szafa', ksztalt: 'skrzynia', poz: [postac.poz[0] + zx * 1.3, 0, postac.poz[2]], wysokosc: 1.8 }), m);
    assert.ok(!szafa.some((b) => /szafa: zasłania/.test(b)), 'środek daleko');
    assert.ok(szafa.some((b) => new RegExp(`szafa: ma 2,59 × 1,87 m na podłodze i dotyka „${postac.id}”`).test(b)), szafa.join('\n'));
    const sufit = sprawdz(zm({ id: 'wieza', nazwa: 'Wieża', ksztalt: 'kolumna', poz: [-4, 0, -2], wysokosc: m.wymiary.wys }), m);
    assert.ok(sufit.some((b) => /wieza: sięga sufitu/.test(b)), sufit.join('\n'));
    const obca = sprawdzZmiane(zm({ id: 'statek-x', nazwa: 'S', bryla: STATEK, poz: [-4, 0, -2], wysokosc: 0.5 }), m,
        oczyscManifest(zastosujZmiane(m, zm({ id: 'statek-x', nazwa: 'S', bryla: STATEK, poz: [-4, 0, -2], wysokosc: 0.5 }))).manifest,
        { katalog: new Map([[STATEK, {}]]), trojkaty: new Map([[STATEK, 7000]]), obrysy: new Map() });
    assert.ok(obca.some((b) => /statek-x: nie umiem policzyć rozmiaru bryły/.test(b)), obca.join('\n'));
});

test('prompt: obrót w stopniach, rozmiary kształtów i brył z katalogu', opcje, async () => {
    const m = await karczma();
    const t = promptPokoju({ m, katalog: new Map([[STATEK, { nazwa: 'statek', wysokosc: 0.6 }]]), obrysy: new Map([[STATEK, obrysAtrapa(STATEK)]]) });
    assert.match(t, /"obrot" w STOPNIACH/);
    assert.doesNotMatch(t, /radian/);
    assert.match(t, /lada 3,3 × 0,8 m/);
    assert.match(t, /statek, zwykle wys\. 0\.6 \(podstawa 0,43 × 0,59 m\)/);
});
