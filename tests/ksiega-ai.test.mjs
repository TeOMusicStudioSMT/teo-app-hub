// 📜 Księga Wpisów i Projektów AI: wpis + projekt z gry, budowa pokoju z blueprintu (prawdziwy generator gry),
// nowy pokój w świecie projekty-ai (PokojeSwiatow.utworz), trasy po prawdziwym HTTP, odrzucenie, wpis eskapady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fsSync from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import express from 'express';
import { utworzPokoje } from '../services/PokojeSwiatow.js';
import { utworzKsiegeAI, zamontujTrasyKsiegiAI, oczyscZgloszenie, oczyscMuzyke, oczyscArene, SWIAT_PROJEKTOW } from '../services/KsiegaAI.js';

const TU = path.dirname(fileURLToPath(import.meta.url));
const GRA = path.resolve(TU, '..', '..', '_OtakOs_Apki', 'swiaty-katedry');
globalThis.location ??= { search: '', hash: '', pathname: '/' };
const gra = fsSync.existsSync(path.join(GRA, 'src', 'towarzysz', 'ksiegaAI.ts')) ? await import(pathToFileURL(path.join(GRA, 'src', 'towarzysz', 'ksiegaAI.ts')).href) : null;

const zgloszenie = (o = {}) => ({
    fakty: { model: 'Lokalny · gemma4', kroki: 42, odkrycia: 3, koniec: '🏁 Brama', pokoje: ['Zimowa Nawa'] },
    wpis: { wrazenia: 'Zimowa Nawa była cicha, a lustra długo nie chciały mi się poddać.', najciekawsze: 'Promień.', najtrudniejsze: 'Kule.' },
    blueprint: { tytul: 'Komnata Szronu', opis: 'Lodowe kolumny.', tytulEn: 'Frost Chamber', opisEn: 'Ice columns.', motyw: 'karczma', mechaniki: ['lustra', 'znicz'] },
    ziarno: 123456, swiat: 'katedra-000g', pokoj: 'zimowa-nawa', eskapada: 'esk-20261217-1-zimowa-nawa-1', jezyk: 'pl', ...o,
});

function swiatGry({ zMuzyka = false } = {}) {
    const kat = fsSync.mkdtempSync(path.join(os.tmpdir(), 'ksiega-ai-'));
    const mini = path.join(kat, 'gra', 'public', 'swiaty', 'one-jo-puso', 'pokoje');
    fsSync.mkdirSync(mini, { recursive: true });
    fsSync.copyFileSync(path.join(GRA, 'public', 'swiaty', 'one-jo-puso', 'pokoje', 'mini-katedra.json'), path.join(mini, 'mini-katedra.json'));
    fsSync.mkdirSync(path.join(kat, 'gra', 'dist', 'swiaty'), { recursive: true });
    const muzyka = path.join(kat, 'muzyka');
    fsSync.mkdirSync(path.join(muzyka, 'RooM Companion', '001_Echo'), { recursive: true });
    fsSync.writeFileSync(path.join(muzyka, 'RooM Companion', '001_Echo', 'original.mp3'), 'ID3');
    const pokoje = utworzPokoje({ katalogGry: path.join(kat, 'gra'), ...(zMuzyka ? { muzyka } : {}) });
    const wBibliotece = (adres) => { if (!adres) return; const f = path.join(muzyka, adres.plik.replace(/^muzyka:/, '')); fsSync.mkdirSync(path.dirname(f), { recursive: true }); fsSync.writeFileSync(f, 'ID3'); };
    const K = utworzKsiegeAI({ katalog: path.join(kat, 'ksiega'), pokoje });
    return { kat, pokoje, K, wBibliotece };
}

test('oczyscZgloszenie: fakty z gry, zły blueprint = 400 z powodem', () => {
    const z = oczyscZgloszenie(zgloszenie());
    assert.equal(z.blueprint.motyw, 'karczma');
    assert.throws(() => oczyscZgloszenie(zgloszenie({ blueprint: { ...zgloszenie().blueprint, mechaniki: ['lot'] } })), (e) => e.kod === 400 && e.bledy.some((b) => b.includes('mechaniki')));
    assert.throws(() => oczyscZgloszenie(zgloszenie({ fakty: { kroki: 1 } })), (e) => e.kod === 400);
    assert.throws(() => oczyscZgloszenie(zgloszenie({ eskapada: '../x' })), (e) => e.kod === 400);
    assert.equal(oczyscZgloszenie(zgloszenie({ blueprint: null, uwagaBlueprintu: 'model nie zostawił' })).blueprint, null);
    // 🌐 słowa EN: zostają, ale „angielski” z polskimi literami odpada (pokój dostanie „AI Room: …”)
    assert.equal(z.blueprint.tytulEn, 'Frost Chamber');
    assert.equal(oczyscZgloszenie(zgloszenie({ blueprint: { ...zgloszenie().blueprint, tytulEn: 'Komnata Szronu z łabędziem' } })).blueprint.tytulEn, undefined);
});

test('♟️ fakty.arena (ACH SQUER A3): wynik areny zostaje w faktach, zły kształt odpada bez psucia wpisu', () => {
    const arena = { wynik: 'wygrana', zasady: 'adventure', ziarno: 4242, tury: 9, cel: 'Lampa Wiatru', przedmiot: 'Lampa · srebro · powietrze', ruchyModelu: 21, zapasy: 2 };
    assert.deepEqual(oczyscZgloszenie(zgloszenie({ fakty: { ...zgloszenie().fakty, arena } })).fakty.arena, arena);
    assert.equal(oczyscZgloszenie(zgloszenie()).fakty.arena, undefined);
    assert.equal(oczyscZgloszenie(zgloszenie({ fakty: { ...zgloszenie().fakty, arena: { wynik: 'cud' } } })).fakty.arena, undefined);
    assert.deepEqual(oczyscArene({ wynik: 'wygrana', zasady: 'taktyczny', tury: 12, chwala: 14, miejsce: 1, budowle: 9, wzorzec: '↑ ← →', ruchyModelu: 9 }),
        { wynik: 'wygrana', zasady: 'taktyczny', ziarno: 0, tury: 12, cel: '', przedmiot: '', ruchyModelu: 9, zapasy: 0, chwala: 14, miejsce: 1, budowle: 0, wzorzec: '↑ ← →' });
    assert.deepEqual(oczyscArene({ wynik: 'remis', zasady: 'x', tury: -3, cel: 'a'.repeat(99), ziarno: 'z' }), { wynik: 'remis', zasady: 'adventure', ziarno: 0, tury: 0, cel: 'a'.repeat(60), przedmiot: '', ruchyModelu: 0, zapasy: 0 });
});

test('wpis + projekt → budowa przez HTTP (generator gry) → pokój w świecie projekty-ai; drugi raz 409, cudzy manifest 400', { skip: !gra && 'brak gry obok mostu' }, async () => {
    const { kat, K } = swiatGry();
    const app = express(); app.use(express.json({ limit: '2mb' })); zamontujTrasyKsiegiAI(app, K);
    const serwer = app.listen(0); const adres = `http://127.0.0.1:${serwer.address().port}`;
    const post = async (u, b) => { const r = await fetch(adres + u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, ...(await r.json()) }; };
    try {
        const z = await post('/api/swiaty-katedry/ksiega', zgloszenie());
        assert.equal(z.success, true, z.message);
        assert.equal(z.projekt.stan, 'czeka');
        assert.equal(z.projekt.kod, 'g1.karczma.lustra+znicz.123456');
        assert.equal(z.wpis.projekt, z.projekt.id);
        const b = gra.zbudujZBlueprintu(z.projekt, z.projekt.ziarno, z.projekt.id);
        assert.equal(b.ok, true, JSON.stringify(b.bledy));
        const zle = await post(`/api/swiaty-katedry/ksiega/projekt/${z.projekt.id}/zbudowany`, { manifest: { ...b.manifest, autor_zmiany: 'Kreator g1.karczma.zagadka.1' } });
        assert.equal(zle.status, 400);
        const ok = await post(`/api/swiaty-katedry/ksiega/projekt/${z.projekt.id}/zbudowany`, { manifest: b.manifest });
        assert.equal(ok.success, true, `${ok.message} ${JSON.stringify(ok.bledy)}`);
        const plik = path.join(kat, 'gra', 'public', 'swiaty', SWIAT_PROJEKTOW, 'pokoje', `${z.projekt.id}.json`);
        assert.equal(JSON.parse(fsSync.readFileSync(plik, 'utf8')).nazwa, 'Komnata Szronu');
        assert.ok(fsSync.existsSync(path.join(kat, 'gra', 'dist', 'swiaty', SWIAT_PROJEKTOW, 'pokoje', `${z.projekt.id}.json`)), 'dist dla mostu');
        const swiat = JSON.parse(fsSync.readFileSync(path.join(kat, 'gra', 'public', 'swiaty', SWIAT_PROJEKTOW, 'swiat.json'), 'utf8'));
        assert.deepEqual(swiat.pokoje, [z.projekt.id]); assert.equal(swiat.start, z.projekt.id);
        assert.ok(fsSync.existsSync(path.join(kat, 'gra', 'dist', 'swiaty', SWIAT_PROJEKTOW, 'swiat.en.json')));
        assert.ok(fsSync.existsSync(path.join(kat, 'gra', 'dist', 'swiaty', SWIAT_PROJEKTOW, 'dialogi.json')), 'pusty dialogi.json zamiast 404');
        // 🌐 nakładka EN pokoju (generator gry w procesie EN): public i dist, tytuł z blueprintu, napisy bez polskich liter
        for (const g of ['public', 'dist']) {
            const en = JSON.parse(fsSync.readFileSync(path.join(kat, 'gra', g, 'swiaty', SWIAT_PROJEKTOW, 'pokoje', `${z.projekt.id}.en.json`), 'utf8'));
            assert.equal(en.nazwa, 'Frost Chamber');
            assert.ok(Object.keys(en.elementy).length >= 3);
            assert.ok(!/[ąćęłńóśźż]/i.test(JSON.stringify(en)), 'nakładka po angielsku');
        }
        assert.equal((await post(`/api/swiaty-katedry/ksiega/projekt/${z.projekt.id}/zbudowany`, { manifest: b.manifest })).status, 409);
        const stan = await (await fetch(`${adres}/api/swiaty-katedry/ksiega`)).json();
        assert.equal(stan.projekty[0].stan, 'zbudowany'); assert.equal(stan.wpisy.length, 1);
        const e = await (await fetch(`${adres}/api/swiaty-katedry/ksiega/eskapada/esk-20261217-1-zimowa-nawa-1`)).json();
        assert.equal(e.wpis.id, z.wpis.id);
        assert.equal((await (await fetch(`${adres}/api/swiaty-katedry/ksiega/eskapada/esk-x`)).json()).wpis, null);
    } finally { serwer.close(); fsSync.rmSync(kat, { recursive: true, force: true }); }
});

test('odrzucenie, wpis bez projektu, utworz tylko w świecie projektów', { skip: !gra && 'brak gry obok mostu' }, async () => {
    const { kat, K, pokoje } = swiatGry();
    try {
        const z = await K.dodaj(zgloszenie());
        assert.equal((await K.odrzuc(z.projekt.id)).projekt.stan, 'odrzucony');
        await assert.rejects(K.odrzuc(z.projekt.id), (e) => e.kod === 409);
        const bez = await K.dodaj(zgloszenie({ blueprint: null, uwagaBlueprintu: 'wygląd spoza listy' }));
        assert.equal(bez.projekt, null); assert.equal(bez.wpis.uwagaBlueprintu, 'wygląd spoza listy');
        await assert.rejects(pokoje.utworz('one-jo-puso', 'nowy', {}), (e) => e.kod === 403);
        await assert.rejects(K.zbudowany('p-nie-ma', {}), (e) => e.kod === 404);
    } finally { fsSync.rmSync(kat, { recursive: true, force: true }); }
});

test('Żywa Księga eskapady: wpis Towarzysza = ostatnia karta (bez wpisu — jak dawniej)', async () => {
    const { ksiegaEskapady } = await import('../services/EskapadyZebra.js');
    const p = { id: 'esk-20261217-1-zimowa-nawa-1', swiat: 'katedra-000g', pokoj: 'zimowa-nawa', nazwaPokoju: 'Zimowa Nawa', model: 'gemma4', wynik: { dlugoscMs: 6000 },
        zebra: { jezyk: 'pl', narrator: 'gol-donna', komentarz: { intro: 'Wstęp.', momenty: ['Raz.'], outro: 'Koniec.' }, momenty: [{ t: 1000, ruch: 'idź' }] } };
    const bez = ksiegaEskapady(p, { youtube: 'https://youtu.be/x', kadry: ['a', 'b', 'c'] });
    assert.equal(bez.pages.length, 3);
    const z = ksiegaEskapady(p, { youtube: 'https://youtu.be/x', kadry: ['a', 'b', 'c'], wpisAI: { czas: '2026-12-17T10:00:00Z', model: 'Lokalny · gemma4', kroki: 42, wrazenia: 'Było cicho i pięknie.', najciekawsze: 'Promień.', najtrudniejsze: '' } });
    const ost = z.pages.at(-1);
    assert.equal(z.pages.length, 4);
    assert.equal(ost.chapterTitle, '✍️ Wpis Towarzysza');
    assert.match(ost.imageCaption, /Lokalny · gemma4 · 42 kroków · 2026-12-17/);
    assert.equal(ost.narrativeText, 'Było cicho i pięknie.\n✨ Promień.');
    assert.equal(ost.imageUrl, 'c');
});

test('🎼 sztafeta: muzyka w zgłoszeniu, utwór przed budową trafia do manifestu, po budowie — nową wersją pokoju', { skip: !gra && 'brak gry obok mostu' }, async () => {
    assert.equal(oczyscMuzyke({ opis: 'lofi' }), null);
    assert.equal(oczyscMuzyke([1]), null);
    assert.deepEqual(oczyscMuzyke({ tytul: 'Echo', opis: 'dark ambient, choir, 60 bpm' }), { tytul: 'Echo', opis: 'dark ambient, choir, 60 bpm' });
    const { kat, K, pokoje, wBibliotece } = swiatGry({ zMuzyka: true });
    const zbuduj = async (pr) => { const m = gra.zbudujZBlueprintu(pr, pr.ziarno, pr.id).manifest; wBibliotece(m.muzyka); return K.zbudowany(pr.id, m); };
    const ADRES = 'muzyka:RooM Companion/001_Echo/original.mp3';
    try {
        const z = await K.dodaj(zgloszenie({ muzyka: { tytul: 'Echo Nawy', opis: 'dark ambient, slow choir pads' } }));
        assert.deepEqual(z.wpis.muzyka, { tytul: 'Echo Nawy', opis: 'dark ambient, slow choir pads' });
        assert.deepEqual(z.projekt.muzyka, z.wpis.muzyka);
        await assert.rejects(K.ustawUtwor(z.wpis.id, 'C:/x.mp3'), (e) => e.kod === 400);
        await assert.rejects(K.ustawUtwor('w-nie-ma', ADRES), (e) => e.kod === 404);
        const u = await K.ustawUtwor(z.wpis.id, ADRES);
        assert.equal(u.wpis.utwor, ADRES); assert.equal(u.projekt.utwor, ADRES); assert.equal(u.uwaga, null);
        await zbuduj(z.projekt);
        assert.equal((await pokoje.pokoj(SWIAT_PROJEKTOW, z.projekt.id)).manifest.muzyka.plik, ADRES);
        // drugi bieg: pokój zbudowany PRZED utworem → most dopisuje muzykę nową wersją
        const z2 = await K.dodaj(zgloszenie({ ziarno: 777, muzyka: { opis: 'warm harp and strings' } }));
        await zbuduj(z2.projekt);
        const przed = await pokoje.pokoj(SWIAT_PROJEKTOW, z2.projekt.id);
        assert.notEqual(przed.manifest.muzyka?.plik, ADRES);
        const u2 = await K.ustawUtwor(z2.wpis.id, ADRES);
        assert.equal(u2.uwaga, null);
        const po = await pokoje.pokoj(SWIAT_PROJEKTOW, z2.projekt.id);
        assert.equal(po.wersja, przed.wersja + 1);
        assert.equal(po.manifest.muzyka.plik, ADRES);
        // utworu nie ma w bibliotece → pokój odmawia, wpis i tak ma utwór, powód w uwadze
        const z3 = await K.dodaj(zgloszenie({ ziarno: 778 }));
        await zbuduj(z3.projekt);
        const u3 = await K.ustawUtwor(z3.wpis.id, 'muzyka:RooM Companion/999_Brak/original.mp3');
        assert.equal(u3.wpis.utwor, 'muzyka:RooM Companion/999_Brak/original.mp3');
        assert.match(u3.uwaga, /pokój nie przyjął/);
    } finally { fsSync.rmSync(kat, { recursive: true, force: true }); }
});
