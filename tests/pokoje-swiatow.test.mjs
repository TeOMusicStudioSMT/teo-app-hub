// 🌍🗄️ Pokoje Światów Katedry (services/PokojeSwiatow.js): zapis z wersją bazową, kopia przed zmianą, cofnięcie, dziennik.
// Prawdziwy dysk (kopia danych gry w katalogu tymczasowym), prawdziwy HTTP, Straż. Plików gry test nie dotyka.
import { test, before, after } from 'node:test';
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
import { utworzPokoje, zamontujTrasyPokojow, nazwaWersji } from '../services/PokojeSwiatow.js';
import { strazMostu } from '../services/StrazMostu.js';

const GRA_PRAWDZIWA = path.resolve(process.cwd(), '..', '_OtakOs_Apki', 'swiaty-katedry');
const jestGra = fsSync.existsSync(path.join(GRA_PRAWDZIWA, 'public', 'swiaty'));
const opcje = { skip: !jestGra && 'brak gry swiaty-katedry obok Katedry' };

let tmp, gra, skladnica, muzyka, wiesci, P;
const pokojPlik = () => path.join(gra, 'public', 'swiaty', 'one-jo-puso', 'pokoje', 'karczma.json');
const czytaj = async (p) => JSON.parse(await fs.readFile(p, 'utf8'));

/** Czy commit atrap jest w repo gry. Jest = pokój, którego w nim nie ma, nie wchodzi do atrap (nowy pokój ma swoje
 *  drzwi w NOWSZYCH wersjach sąsiadów — sam, obok sąsiadów z commita, byłby „nie do przejścia”). Nie ma = żywe pliki. */
const COMMIT_ATRAP_JEST = (() => { try { execFileSync('git', ['cat-file', '-e', `${POKOJE_Z_COMMITA}^{commit}`], { cwd: GRA_PRAWDZIWA, stdio: 'ignore' }); return true; } catch { return false; } })();

/** Świeża kopia danych gry i atrapa Składnicy/muzyki (puste pliki w miejscach, na które wskazują pokoje). */
async function przygotuj() {
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'pokoje-swiatow-'));
    gra = path.join(tmp, 'gra');
    skladnica = path.join(tmp, 'skladnica');
    muzyka = path.join(tmp, 'muzyka');
    await fs.cp(path.join(GRA_PRAWDZIWA, 'public', 'swiaty'), path.join(gra, 'public', 'swiaty'), { recursive: true });
    await fs.mkdir(path.join(gra, 'dist', 'swiaty', 'one-jo-puso', 'pokoje'), { recursive: true });   // gra „zbudowana” tylko dla jednego świata
    for (const s of await fs.readdir(path.join(gra, 'public', 'swiaty'))) {
        for (const f of await fs.readdir(path.join(gra, 'public', 'swiaty', s, 'pokoje'))) {
            // treść z COMMITA gry: żywy pokój zmienia Suweren (Izba, zagadki) — testy nie mogą od tego zależeć
            const wzgl = `public/swiaty/${s}/pokoje/${f}`;
            let m;
            try { m = JSON.parse(execFileSync('git', ['show', `${POKOJE_Z_COMMITA}:${wzgl}`], { cwd: GRA_PRAWDZIWA, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); }
            catch {
                if (COMMIT_ATRAP_JEST) { await fs.rm(path.join(gra, 'public', 'swiaty', s, 'pokoje', f)); continue; }
                m = await czytaj(path.join(gra, 'public', 'swiaty', s, 'pokoje', f));
            }
            // kopia zaczyna od v1 — prawdziwa gra mogła już przejść zmiany (np. próba 5a na żywym moście)
            Object.assign(m, { wersja: 1, autor_zmiany: null });
            await fs.writeFile(path.join(gra, 'public', 'swiaty', s, 'pokoje', f), JSON.stringify(m, null, 2));
            for (const o of [...m.obiekty, ...m.skarby].filter((o) => o.bryla)) {
                const [, id, plik] = o.bryla.match(/^skladnica:bryly\/([^/]+)\/(.+)$/);
                await fs.mkdir(path.join(skladnica, 'bryly', id), { recursive: true });
                await fs.writeFile(path.join(skladnica, 'bryly', id, plik), '');
            }
            if (m.muzyka) {
                const p = path.join(muzyka, m.muzyka.plik.replace(/^muzyka:/, ''));
                await fs.mkdir(path.dirname(p), { recursive: true });
                await fs.writeFile(p, '');
            }
        }
    }
    wiesci = [];
    let t = 0;
    P = utworzPokoje({ katalogGry: gra, skladnica, muzyka, szyna: { nadaj: async (w) => { wiesci.push(w); } }, teraz: () => new Date(Date.UTC(2026, 11, 14, 12, 0, t++)) });
}
const sprzataj = () => fs.rm(tmp, { recursive: true, force: true });

/** Karczma z mocniejszą latarnią — najprostsza prawdziwa zmiana. */
async function karczmaZmieniona(moc = 7) {
    const { manifest } = await P.pokoj('one-jo-puso', 'karczma');
    const m = structuredClone(manifest);
    m.swiatla.find((s) => s.id === 'latarnia-lady').moc = moc;
    return m;
}

test('lista światów: trzy światy z pokojami i wersjami z plików', opcje, async (t) => {
    await przygotuj(); t.after(sprzataj);
    const swiaty = await P.swiaty();
    assert.deepEqual(swiaty.map((s) => s.id).sort(), ['katedra-000g', 'one-jo-puso', 'teogochi']);
    const karczma = swiaty.find((s) => s.id === 'one-jo-puso').pokoje.find((p) => p.id === 'karczma');
    assert.equal(karczma.wersja, 1);
    assert.equal(karczma.historia, 0);
});

test('zapis: wersja +1, kopia starego PRZED zmianą, public i dist, dziennik, wieść', opcje, async (t) => {
    await przygotuj(); t.after(sprzataj);
    const przed = await fs.readFile(pokojPlik(), 'utf8');
    const w = await P.zapisz('one-jo-puso', 'karczma', await karczmaZmieniona(), { wersjaBazowa: 1, autor: 'suweren', opis: 'jaśniej przy ladzie' });
    assert.equal(w.zmiana, true);
    assert.equal(w.wersja, 2);
    assert.equal(w.kopia, 'historia/one-jo-puso/karczma/v0001.json');
    assert.equal(await fs.readFile(path.join(gra, w.kopia), 'utf8'), przed, 'kopia = bajt w bajt stary plik');
    const nowy = await czytaj(pokojPlik());
    assert.equal(nowy.wersja, 2);
    assert.equal(nowy.autor_zmiany, 'suweren');
    assert.equal(nowy.swiatla.find((s) => s.id === 'latarnia-lady').moc, 7);
    assert.equal(w.dist, true);
    assert.deepEqual(await czytaj(path.join(gra, 'dist', 'swiaty', 'one-jo-puso', 'pokoje', 'karczma.json')), nowy, 'dist = public');
    const d = await P.dziennik('one-jo-puso');
    assert.equal(d.wpisy.length, 1);
    assert.deepEqual({ ...d.wpisy[0], czas: undefined }, { czas: undefined, pokoj: 'karczma', nazwa: 'Karczma Latarników', z: 1, na: 2, autor: 'suweren', rodzaj: 'zmiana', opis: 'jaśniej przy ladzie' });
    assert.equal(wiesci.length, 1);
    assert.match(wiesci[0].tresc, /Karczma Latarników.*v2.*jaśniej/);
    // świat bez dist: zapis tylko do public, dist nie powstaje
    const { manifest: nawa } = await P.pokoj('katedra-000g', 'zimowa-nawa');
    const w2 = await P.zapisz('katedra-000g', 'zimowa-nawa', { ...nawa, nazwa: 'Zimowa Nawa Północy' }, { wersjaBazowa: 1 });
    assert.equal(w2.dist, false);
    assert.equal(fsSync.existsSync(path.join(gra, 'dist', 'swiaty', 'katedra-000g')), false);
});

test('409: zapis liczony od starej wersji niczego nie rusza', opcje, async (t) => {
    await przygotuj(); t.after(sprzataj);
    await P.zapisz('one-jo-puso', 'karczma', await karczmaZmieniona(7), { wersjaBazowa: 1 });
    const przed = await fs.readFile(pokojPlik(), 'utf8');
    await assert.rejects(P.zapisz('one-jo-puso', 'karczma', await karczmaZmieniona(9), { wersjaBazowa: 1 }), (e) => e.kod === 409 && e.aktualna === 2);
    assert.equal(await fs.readFile(pokojPlik(), 'utf8'), przed);
    assert.deepEqual((await P.historia('one-jo-puso', 'karczma')).wersje.map((v) => v.wersja), [1]);
});

test('dwa zapisy naraz od tej samej wersji: jeden wchodzi, drugi dostaje 409', opcje, async (t) => {
    await przygotuj(); t.after(sprzataj);
    const wyniki = await Promise.allSettled([
        P.zapisz('one-jo-puso', 'karczma', await karczmaZmieniona(7), { wersjaBazowa: 1 }),
        P.zapisz('one-jo-puso', 'karczma', await karczmaZmieniona(9), { wersjaBazowa: 1 }),
    ]);
    assert.equal(wyniki.filter((w) => w.status === 'fulfilled').length, 1);
    assert.equal(wyniki.find((w) => w.status === 'rejected').reason.kod, 409);
    assert.equal((await czytaj(pokojPlik())).wersja, 2);
});

test('400: walidator i spójność z dyskiem — plik nietknięty, historia pusta', opcje, async (t) => {
    await przygotuj(); t.after(sprzataj);
    const przed = await fs.readFile(pokojPlik(), 'utf8');
    const zle = async (zmien, oczekiwane) => {
        const m = await karczmaZmieniona();
        zmien(m);
        await assert.rejects(P.zapisz('one-jo-puso', 'karczma', m, { wersjaBazowa: 1 }), (e) => {
            assert.equal(e.kod, 400, e.message);
            assert.ok([e.message, ...(e.bledy ?? [])].some((b) => b.includes(oczekiwane)), `brak „${oczekiwane}” w: ${e.message} | ${(e.bledy ?? []).join(' | ')}`);
            return true;
        });
    };
    await zle((m) => { m.obiekty[0].poz = [99, 0, 0]; }, 'poza pokojem');
    await zle((m) => { m.skrypt = 'x'; }, 'nieznane pole „skrypt”');
    await zle((m) => { m.obiekty[1].bryla = 'skladnica:bryly/nie-ma-takiej/model.glb'; }, 'bryły nie ma w Składnicy');
    await zle((m) => { m.obiekty[1].akcja = { rodzaj: 'dialog', dialog: 'zmyslony' }; }, 'dialogu „zmyslony” nie ma');
    await zle((m) => { m.obiekty[0].akcja = { rodzaj: 'przejscie', pokoj: 'poklad' }; }, 'przejście do pokoju, którego nie ma');
    await zle((m) => { m.obiekty[0].akcja = { rodzaj: 'brama', cele: [{ nazwa: 'Pokład', pokoj: 'poklad' }, { nazwa: 'Dom', pokoj: 'karczma' }] }; }, 'brama „Pokład” do pokoju, którego nie ma');
    await zle((m) => { m.obiekty[0].akcja = { rodzaj: 'brama', cele: [{ nazwa: 'Wyspy', apka: 'nie-ma-takiej-gry' }, { nazwa: 'Dom', pokoj: 'karczma' }] }; }, 'prowadzi do gry nie-ma-takiej-gry, której nie ma zbudowanej');
    await zle((m) => { m.muzyka = { plik: 'muzyka:nie-ma.mp3' }; }, 'muzyki nie ma w bibliotece');
    await zle((m) => { m.id = 'inny-pokoj'; }, 'zapis idzie do „one-jo-puso/karczma”');
    await assert.rejects(P.zapisz('one-jo-puso', 'karczma', await karczmaZmieniona(), {}), (e) => e.kod === 400 && /wersjaBazowa/.test(e.message));
    await assert.rejects(P.zapisz('one-jo-puso', 'karczma', [], { wersjaBazowa: 1 }), (e) => e.kod === 400);
    assert.equal(await fs.readFile(pokojPlik(), 'utf8'), przed);
    assert.deepEqual((await P.historia('one-jo-puso', 'karczma')).wersje, []);
});

test('złe id (wyjście w górę, wielkie litery) i brak pokoju', opcje, async (t) => {
    await przygotuj(); t.after(sprzataj);
    await assert.rejects(P.pokoj('..', 'karczma'), (e) => e.kod === 400);
    await assert.rejects(P.pokoj('one-jo-puso', '../../x'), (e) => e.kod === 400);
    await assert.rejects(P.pokoj('one-jo-puso', 'Karczma'), (e) => e.kod === 400);
    await assert.rejects(P.pokoj('one-jo-puso', 'poklad'), (e) => e.kod === 404);
});

test('zapis bez zmiany treści nie robi nowej wersji', opcje, async (t) => {
    await przygotuj(); t.after(sprzataj);
    const { manifest } = await P.pokoj('one-jo-puso', 'karczma');
    const w = await P.zapisz('one-jo-puso', 'karczma', manifest, { wersjaBazowa: 1, autor: 'ktoś' });
    assert.equal(w.zmiana, false);
    assert.equal((await czytaj(pokojPlik())).wersja, 1);
    assert.deepEqual((await P.dziennik('one-jo-puso')).wpisy, []);
});

test('cofnij: treść poprzedniej wersji wraca jako NOWA wersja, numery nie wracają; podwójne kliknięcie = 409', opcje, async (t) => {
    await przygotuj(); t.after(sprzataj);
    const v1 = (await P.pokoj('one-jo-puso', 'karczma')).manifest;
    await P.zapisz('one-jo-puso', 'karczma', await karczmaZmieniona(7), { wersjaBazowa: 1 });
    const c = await P.cofnij('one-jo-puso', 'karczma', { wersjaBazowa: 2 });
    assert.equal(c.wersja, 3);
    assert.deepEqual(c.uwagi, []);
    const v3 = await czytaj(pokojPlik());
    assert.deepEqual({ ...v3, wersja: 0, autor_zmiany: null }, { ...v1, wersja: 0, autor_zmiany: null }, 'treść v3 = treść v1');
    assert.equal(v3.autor_zmiany, 'cofnij');
    assert.deepEqual((await P.historia('one-jo-puso', 'karczma')).wersje.map((v) => v.wersja), [2, 1]);
    assert.equal((await P.wersja('one-jo-puso', 'karczma', 2)).manifest.swiatla.find((s) => s.id === 'latarnia-lady').moc, 7);
    const wpis = (await P.dziennik('one-jo-puso')).wpisy[0];
    assert.equal(wpis.rodzaj, 'cofniecie');
    assert.equal(wpis.przywrocono, 2 - 1);
    assert.equal(wpis.na, 3);
    await assert.rejects(P.cofnij('one-jo-puso', 'karczma', { wersjaBazowa: 2 }), (e) => e.kod === 409);
    // jawny cel: z powrotem do treści v2
    const c2 = await P.cofnij('one-jo-puso', 'karczma', { wersjaBazowa: 3, doWersji: 2 });
    assert.equal(c2.wersja, 4);
    assert.equal((await czytaj(pokojPlik())).swiatla.find((s) => s.id === 'latarnia-lady').moc, 7);
    await assert.rejects(P.cofnij('one-jo-puso', 'karczma', { wersjaBazowa: 4, doWersji: 4 }), (e) => e.kod === 400);
    await assert.rejects(P.cofnij('one-jo-puso', 'karczma', { wersjaBazowa: 4, doWersji: 0 }), (e) => e.kod === 400);
});

test('cofnij do wersji, której bryła zniknęła ze Składnicy: przechodzi z uwagą (gra pokaże ramkę)', opcje, async (t) => {
    await przygotuj(); t.after(sprzataj);
    await P.zapisz('one-jo-puso', 'karczma', await karczmaZmieniona(7), { wersjaBazowa: 1 });
    await fs.rm(path.join(skladnica, 'bryly', 'skrzynia'), { recursive: true });
    const c = await P.cofnij('one-jo-puso', 'karczma', { wersjaBazowa: 2 });
    assert.equal(c.wersja, 3);
    assert.ok(c.uwagi.some((u) => u.includes('skrzynia')), c.uwagi.join(' | '));
});

test('nazwy plików historii', () => {
    assert.equal(nazwaWersji(7), 'v0007.json');
    assert.equal(nazwaWersji(12345), 'v12345.json');
});

test('trasy HTTP: lista, odczyt, zapis, 409 z aktualną, historia, cofnij, dziennik', opcje, async (t) => {
    await przygotuj(); t.after(sprzataj);
    const app = express();
    app.use(express.json({ limit: '2mb' }));
    zamontujTrasyPokojow(app, P);
    const serwer = app.listen(0);
    t.after(() => serwer.close());
    const baza = `http://127.0.0.1:${serwer.address().port}/api/swiaty-katedry`;
    const zadaj = async (metoda, sciezka, body) => {
        const r = await fetch(`${baza}${sciezka}`, { method: metoda, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
        return { status: r.status, json: await r.json() };
    };
    const lista = await zadaj('GET', '');
    assert.equal(lista.status, 200);
    assert.equal(lista.json.swiaty.length, 3);
    const odczyt = await zadaj('GET', '/one-jo-puso/karczma');
    assert.equal(odczyt.json.wersja, 1);
    assert.deepEqual(odczyt.json.bledy, []);
    assert.deepEqual(odczyt.json.spojnosc, []);
    const m = structuredClone(odczyt.json.manifest);
    m.swiatla[0].moc = 1.2;
    const zapis = await zadaj('PUT', '/one-jo-puso/karczma', { manifest: m, wersjaBazowa: 1, autor: 'suweren', opis: 'jaśniej' });
    assert.equal(zapis.status, 200, JSON.stringify(zapis.json));
    assert.equal(zapis.json.wersja, 2);
    const konflikt = await zadaj('PUT', '/one-jo-puso/karczma', { manifest: m, wersjaBazowa: 1 });
    assert.equal(konflikt.status, 409);
    assert.equal(konflikt.json.aktualna, 2);
    const zly = await zadaj('PUT', '/one-jo-puso/karczma', { manifest: { ...m, wymiary: { x: 999, z: 9, wys: 4 } }, wersjaBazowa: 2 });
    assert.equal(zly.status, 400);
    assert.ok(zly.json.bledy.some((b) => b.startsWith('wymiary.x')));
    assert.deepEqual((await zadaj('GET', '/one-jo-puso/karczma/historia')).json.wersje.map((v) => v.wersja), [1]);
    assert.equal((await zadaj('GET', '/one-jo-puso/karczma/historia/1')).json.manifest.wersja, 1);
    assert.equal((await zadaj('GET', '/one-jo-puso/karczma/historia/9')).status, 404);
    const cof = await zadaj('POST', '/one-jo-puso/karczma/cofnij', { wersjaBazowa: 2 });
    assert.equal(cof.status, 200, JSON.stringify(cof.json));
    assert.equal(cof.json.wersja, 3);
    const d = await zadaj('GET', '/dziennik/one-jo-puso?limit=1');
    assert.equal(d.json.wpisy.length, 1);
    assert.equal(d.json.wpisy[0].rodzaj, 'cofniecie');
    assert.equal((await zadaj('GET', '/one-jo-puso/..%2F..%2Fx')).status, 400);
});

test('Straż: zapis pokoju tylko przy maszynie — z tunelu nawet z kluczem 403', () => {
    const KLUCZ = 'k'.repeat(48);
    const przepusc = (naglowki, method = 'PUT') => {
        const h = Object.fromEntries(Object.entries({ host: '127.0.0.1:3001', ...naglowki }).map(([k, v]) => [k.toLowerCase(), v]));
        const req = { ip: '127.0.0.1', method, path: '/api/swiaty-katedry/one-jo-puso/karczma', body: {}, query: {}, get: (n) => h[n.toLowerCase()] };
        let status = null, dalej = false;
        const res = { status(s) { status = s; return this; }, json() { return this; } };
        strazMostu({ klucz: () => KLUCZ, zaufane: [] })(req, res, () => { dalej = true; });
        return dalej ? 'dalej' : status;
    };
    assert.equal(przepusc({}), 'dalej', 'curl / narzędzie na maszynie');
    assert.equal(przepusc({ origin: 'http://127.0.0.1:3001' }), 'dalej', 'gra podana przez most');
    assert.equal(przepusc({ 'cf-connecting-ip': '1.2.3.4', 'x-teo-klucz': KLUCZ }), 403, 'tunel z kluczem');
    assert.equal(przepusc({ 'cf-connecting-ip': '1.2.3.4', 'x-teo-klucz': KLUCZ }, 'GET'), 403, 'odczyt z tunelu też nie');
    assert.notEqual(przepusc({ origin: 'https://zla-strona.example' }), 'dalej', 'obca strona');
});

test('🗝️ zagadki: zapis zamykający łańcuch na zawsze = 400 z powodem; dobry łańcuch przechodzi; obraz wskazówki musi istnieć', opcje, async (t) => {
    await przygotuj(); t.after(sprzataj);
    const { manifest } = await P.pokoj('one-jo-puso', 'karczma');
    const m = structuredClone(manifest);
    // Karczma z commita gry może już mieć łańcuch zagadek — test zaczyna od pokoju bez nich
    for (const o of m.obiekty) {
        if (!o.akcja) continue;
        delete o.akcja.wymaga; delete o.akcja.zamkniete; delete o.akcja.daje;
        if (o.akcja.rodzaj === 'zagadka' || o.akcja.rodzaj === 'wskazowka') o.akcja = { rodzaj: 'opis', tekst: 'Nic tu nie ma.' };
    }
    const drzwi = m.obiekty.find((o) => o.akcja?.rodzaj === 'opis' && o.id.startsWith('drzwi'));
    drzwi.akcja = { ...drzwi.akcja, wymaga: ['klucz-pokladu'], zamkniete: 'Zamknięte na kłódkę.' };
    await assert.rejects(P.zapisz('one-jo-puso', 'karczma', m, { wersjaBazowa: 1 }), (e) => e.kod === 400 && /nie da się przejść/.test(e.message) && e.bledy.some((b) => b.includes('karczma/drzwi-poklad: wymaga „klucz-pokladu”')));
    // kufer z zagadką daje klucz → przechodzi
    const kufer = m.obiekty.find((o) => o.id === 'stol-kapitana');
    kufer.akcja = { rodzaj: 'zagadka', pytanie: 'Ile?', odpowiedzi: ['3'], daje: 'klucz-pokladu' };
    const w = await P.zapisz('one-jo-puso', 'karczma', m, { wersjaBazowa: 1 });
    assert.equal(w.wersja, 2);
    const l = await P.lancuch('one-jo-puso');
    assert.deepEqual(l.problemy, []);
    assert.ok(l.flagi.includes('klucz-pokladu'));
    // wskazówka z obrazem, którego nie ma
    const m2 = structuredClone(w.manifest);
    m2.obiekty.find((o) => o.id === 'model-statku').akcja = { rodzaj: 'wskazowka', tekst: 'Burta.', obraz: 'obrazy/burta.png' };
    await assert.rejects(P.zapisz('one-jo-puso', 'karczma', m2, { wersjaBazowa: 2 }), (e) => e.kod === 400 && e.bledy.some((b) => b.includes('obrazu wskazówki nie ma')));
    await fs.mkdir(path.join(gra, 'public', 'swiaty', 'one-jo-puso', 'obrazy'), { recursive: true });
    await fs.writeFile(path.join(gra, 'public', 'swiaty', 'one-jo-puso', 'obrazy', 'burta.png'), '');
    assert.equal((await P.zapisz('one-jo-puso', 'karczma', m2, { wersjaBazowa: 2 })).wersja, 3);
    // cofnięcie do v1 łańcucha nie łamie (v1 bez zagadek) → bez uwag; cofnięcie, które łamie, mówi to w uwagach
    const c = await P.cofnij('one-jo-puso', 'karczma', { wersjaBazowa: 3, doWersji: 1 });
    assert.deepEqual(c.uwagi, []);
});
