// 📦 Brama paczek dnia One Jo-Puso: szkic z rejestru gry, widełki SAMEJ GRY, Izba zgód, plik w grze.
// Prawdziwe zasady gry (kopia `src/karty/*.ts` do katalogu tymczasowego — ten sam kod, co w grze),
// prawdziwy dysk. Atrapy: żadnej.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { utworzPaczkeJoPuso, szkic, sprawdz, zasadyGry, nazwaPliku, miejscaDoNapisania, DO_NAPISANIA, KATALOG_GRY } from '../services/PaczkaJoPuso.js';
import { utworzIzbe } from '../services/IzbaZgod.js';
import { zamontujTrasyPaczki } from '../services/PaczkaJoPuso.js';
import express from 'express';

const TU = path.dirname(fileURLToPath(import.meta.url));
const GRA = KATALOG_GRY();

/** Kopia zasad gry w katalogu tymczasowym: sprawdzamy TEN SAM kod, ale plików gry nie dotykamy. */
async function atrapaGry() {
    const kat = await fs.mkdtemp(path.join(os.tmpdir(), 'jo-puso-'));
    await fs.mkdir(path.join(kat, 'src', 'karty'), { recursive: true });
    await fs.mkdir(path.join(kat, 'src', 'dane'), { recursive: true });
    for (const plik of ['pakiet.ts', 'model.ts']) {
        await fs.copyFile(path.join(GRA, 'src', 'karty', plik), path.join(kat, 'src', 'karty', plik));
    }
    return kat;
}

let budowy = 0;
const brama = async (kat) => utworzPaczkeJoPuso({ katalog: kat, budujGre: async (k) => { assert.equal(k, kat); budowy++; await new Promise((r) => setTimeout(r, 20)); return { ogon: 'gotowe' }; }, plik: path.join(kat, 'wnioski.json') });
const sprzatnij = (kat) => fs.rm(kat, { recursive: true, force: true });

/** Szkic → paczka gotowa do wejścia: dopisujemy słowa, bo tylko ich w szkicu nie ma. */
function zapisanaPaczka(p, packId = 'proba_dnia') {
    return {
        ...p, packId,
        opis: 'Paczka na próbę: sześć kart o tym, co zostaje po ciszy.',
        cards: p.cards.map((k, i) => ({ ...k, id: `${packId}_${i + 1}`, name: `Karta Próby ${i + 1}`, opis: 'Jedno zdanie, które gracz czyta na karcie.', en: { name: `Trial Card ${i + 1}`, opis: 'One sentence the player reads on the card.' } })),
    };
}

test('zasady czytamy z GRY, nie z kopii — a gdy gry nie ma, brama odmawia', async () => {
    const z = await zasadyGry(GRA);
    assert.ok(z.zasady, z.odmowa);
    assert.ok(Object.keys(z.zasady.EFEKTY).length >= 30, 'rejestr efektów prosto z gry');

    // ⚠️ Brama bez gry NIE sprawdza „na oko" — mówi, czego szukała
    const bezGry = await zasadyGry(path.join(os.tmpdir(), 'nie-ma-takiej-gry-jo-puso'));
    assert.ok(bezGry.odmowa?.includes('nie widzę gry'), bezGry.odmowa);
    assert.ok(bezGry.odmowa.includes('pakiet.ts'), 'odmowa mówi, jakiego pliku szukała');
    assert.ok((await szkic({ katalog: '/nie/ma/gry' })).odmowa);
    assert.ok((await sprawdz({ packId: 'x' }, { katalog: '/nie/ma/gry' })).odmowa);
});

test('szkic przechodzi widełki gry, ale NIE udaje paczki', async () => {
    const kat = await atrapaGry();
    const P = await brama(kat);
    const { paczka } = await P.szkic({ dzien: '2026-11-28', packId: 'szkic_proby', ile: 6 });

    const z = await zasadyGry(kat);
    assert.deepEqual(z.zasady.sprawdzPakiet(paczka), [], 'szkielet jest POPRAWNY — inaczej nikt by go nie dokończył');
    assert.equal(paczka.cards.length, 6);
    // każde odbicie istnieje i nie jest słabsze od poprzedniego
    for (const k of paczka.cards) {
        let poprzednia = -1;
        for (const r of z.zasady.RZADKOSCI) {
            const w = k.versions[r];
            assert.ok(w, `${k.id}: brak odbicia ${r}`);
            assert.ok(w.power >= poprzednia, `${k.id}: ${r} słabsze od poprzedniego`);
            poprzednia = w.power;
            // ⚠️ tylko efekty, które gra NAPRAWDĘ wykonuje — szkic nie każe pisać karty pod śpiący kod
            if (w.effect) assert.ok(z.zasady.EFEKTY[w.effect]?.dziala, `${k.id}.${r}: ${w.effect} nie działa`);
        }
    }
    // 🤫 cisza NIE BIJE
    const cisza = paczka.cards.find((k) => k.element === 'cisza');
    assert.equal(cisza.versions.zwykla.power, 0);

    // ...a mimo poprawności NIE WEJDZIE do gry, bo nie ma w nim ani jednego własnego słowa
    const w = await P.sprawdz(paczka);
    assert.ok(w.powody.some((p) => p.includes(DO_NAPISANIA)), JSON.stringify(w));
    assert.ok(miejscaDoNapisania(paczka).length > paczka.cards.length, 'znacznik w nazwach i opisach');
    await assert.rejects(() => P.zloz(paczka), /widełek gry/);

    // ten sam szkic z tego samego ziarna = ten sam szkic
    const drugi = await P.szkic({ dzien: '2026-11-28', packId: 'szkic_proby', ile: 6 });
    assert.deepEqual(drugi.paczka, paczka);
    await sprzatnij(kat);
});

test('zła paczka nie wchodzi nawet do poczekalni — i mówi, co jest nie tak', async () => {
    const kat = await atrapaGry();
    const P = await brama(kat);
    const { paczka } = await P.szkic({ dzien: '2026-11-28', ile: 3 });
    const dobra = zapisanaPaczka(paczka);

    // efekt spoza zamkniętego rejestru gry
    const zmyslony = { ...dobra, cards: dobra.cards.map((k, i) => (i ? k : { ...k, versions: { ...k.versions, suwerenna: { power: 8, effect: 'natychmiast_wygrywasz' } } })) };
    await assert.rejects(() => P.zloz(zmyslony), (e) => e.powody.some((p) => p.includes('natychmiast_wygrywasz')));

    // mocniejsze odbicie słabsze od poprzedniego
    const odwrotnie = { ...dobra, cards: dobra.cards.map((k, i) => (i ? k : { ...k, versions: { ...k.versions, suwerenna: { power: 0, effect: null } } })) };
    await assert.rejects(() => P.zloz(odwrotnie), (e) => e.powody.some((p) => p.includes('słabsza')));

    assert.deepEqual(await P.lista(), [], 'odrzucona paczka nie zostawia wniosku');
    await sprzatnij(kat);
});

test('droga paczki: złożenie → Izba zgód → ✓ → plik w grze', async () => {
    const kat = await atrapaGry();
    const P = await brama(kat);
    const { paczka } = await P.szkic({ dzien: '2026-11-28', ile: 4 });
    const dobra = zapisanaPaczka(paczka);

    const wniosek = await P.zloz(dobra, { kto: 'Stado' });
    assert.equal(wniosek.stan, 'do_zgody');
    assert.equal(wniosek.kart, 4);

    // ⚠️ ta sama paczka drugi raz NIE staje w kolejce dwa razy
    await assert.rejects(() => P.zloz(dobra), /już czeka/);

    // 📥 widać ją w Izbie zgód, a nie na własnym ekranie
    const I = utworzIzbe();
    I.zarejestruj(P.zrodloIzby);
    const { pozycje, liczby } = await I.czekajace();
    assert.equal(liczby['jo-puso'], 1);
    assert.equal(pozycje[0].zrodlo, 'jo-puso');
    assert.ok(pozycje[0].tytul.includes('proba_dnia'));
    assert.ok(pozycje[0].akcje.every((a) => a.zdalnie), 'decyzja wolna także z telefonu — nie wydaje GPU ani kredytu');
    assert.ok(pozycje[0].akcje.find((a) => a.id === 'przyjmij').potwierdz.includes('folderze gry'));

    // ✓ przez Izbę — nie przez osobny ekran modułu
    const wynik = await I.decyduj('jo-puso', wniosek.id, 'przyjmij', { lokalny: true });
    const plik = wynik.plik ?? (await P.wniosek(wniosek.id)).plik;
    assert.equal(path.basename(plik), nazwaPliku(1, 'proba_dnia'));
    assert.deepEqual(JSON.parse(await fs.readFile(plik, 'utf8')), dobra, 'w grze leży DOKŁADNIE to, co Suweren przyjął');

    const po = await P.lista();
    assert.equal(po[0].stan, 'przyjeta');
    assert.ok(po[0].kiedy);
    assert.deepEqual((await I.czekajace()).pozycje, [], 'przyjęta znika z Izby');
    // druga decyzja o tym samym wniosku = odmowa, nie drugi plik
    await assert.rejects(() => P.decyduj(wniosek.id, 'przyjmij'), /już przyjeta/);

    // ⚠️ i druga paczka o tym samym packId już nie wejdzie — gra wczytałaby jeden z dwóch plików
    await assert.rejects(() => P.zloz({ ...dobra, dzien: '2026-11-29' }), (e) => e.powody.some((p) => p.includes('już leży w grze')));
    await sprzatnij(kat);
});

test('✕ zostawia ślad, a ✓ sprawdza paczkę OD NOWA', async () => {
    const kat = await atrapaGry();
    const P = await brama(kat);
    const { paczka } = await P.szkic({ dzien: '2026-11-28', ile: 2 });

    const odrzucona = await P.zloz(zapisanaPaczka(paczka, 'do_odrzucenia'));
    await P.decyduj(odrzucona.id, 'odrzuc', { powod: 'za mocne karty na jeden dzień' });
    const slad = (await P.lista()).find((w) => w.id === odrzucona.id);
    assert.equal(slad.stan, 'odrzucona');
    assert.equal(slad.powod, 'za mocne karty na jeden dzień');
    assert.deepEqual(await fs.readdir(path.join(kat, 'src', 'dane')), [], 'odrzucona nie zostawia pliku w grze');

    // ⚠️ ZGODA SPRZED TYGODNIA NIE JEST ZGODĄ NA DZISIEJSZY STAN GRY: w międzyczasie ktoś wstawił
    // do gry paczkę o tym samym packId — przyjęcie ma odmówić, a nie dopisać drugi plik.
    const czeka = await P.zloz(zapisanaPaczka(paczka, 'spozniona'));
    await fs.writeFile(path.join(kat, 'src', 'dane', 'pakiet-01-spozniona.json'), '{}', 'utf8');
    await assert.rejects(() => P.decyduj(czeka.id, 'przyjmij'), (e) => e.powody.some((p) => p.includes('już leży w grze')));
    assert.equal((await P.lista()).find((w) => w.id === czeka.id).stan, 'do_zgody', 'odmowa zostawia wniosek w kolejce');
    await sprzatnij(kat);
});


test('trasy mostu: szkic, sprawdzenie, złożenie i ✓ po prawdziwym HTTP', async () => {
    const kat = await atrapaGry();
    const P = await brama(kat);
    const app = express();
    app.use(express.json({ limit: '4mb' }));
    zamontujTrasyPaczki(app, P);
    const serwer = app.listen(0);
    await new Promise((r) => serwer.once('listening', r));
    const adres = `http://127.0.0.1:${serwer.address().port}`;
    const we = async (sciezka, cialo) => {
        const o = await fetch(adres + sciezka, cialo ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cialo) } : {});
        return { kod: o.status, ...(await o.json()) };
    };

    const stan = await we('/api/jo-puso');
    assert.ok(stan.success);
    assert.ok(stan.zasady.efektow >= 30, 'most widzi rejestr efektów gry');
    assert.deepEqual(stan.wnioski, []);

    const { paczka } = await we('/api/jo-puso/szkic', { dzien: '2026-11-28', ile: 3 });
    assert.equal(paczka.cards.length, 3);
    assert.ok((await we('/api/jo-puso/sprawdz', { paczka })).powody.length, 'szkic nie przechodzi — i trasa to mówi');

    const dobra = zapisanaPaczka(paczka, 'przez_most');
    const odmowa = await we('/api/jo-puso/zloz', { paczka: { ...dobra, dzien: 'wczoraj' } });
    assert.equal(odmowa.kod, 422);
    assert.ok(odmowa.powody.some((x) => x.includes('dzien')), JSON.stringify(odmowa));

    const zlozony = await we('/api/jo-puso/zloz', { paczka: dobra, kto: 'Stado' });
    assert.equal(zlozony.wniosek.stan, 'do_zgody');
    const przyjety = await we(`/api/jo-puso/wniosek/${zlozony.wniosek.id}/przyjmij`, {});
    assert.ok(przyjety.plik.endsWith(nazwaPliku(1, 'przez_most')));
    assert.deepEqual(JSON.parse(await fs.readFile(przyjety.plik, 'utf8')), dobra);
    assert.equal((await we(`/api/jo-puso/wniosek/${zlozony.wniosek.id}/przyjmij`, {})).kod, 409, 'drugie ✓ = odmowa, nie drugi plik');
    assert.equal((await we('/api/jo-puso/wniosek/jp-nie-ma/przyjmij', {})).kod, 404);
    // karta bez angielskiego i karta o zajętym id nie przechodzą: gra by je pominęła albo nie dała się zbudować
    const bezEn = await we('/api/jo-puso/sprawdz', { paczka: { ...zapisanaPaczka(paczka, 'bez_en'), cards: zapisanaPaczka(paczka, 'bez_en').cards.map(({ en, ...k }) => k) } }); assert.ok(bezEn.powody.some((p) => p.includes('angielskiej')));
    assert.ok((await we('/api/jo-puso/sprawdz', { paczka: { ...dobra, packId: 'inna' } })).powody.some((p) => p.includes('są już w grze')));
    const po = await we('/api/jo-puso'); assert.ok(po.zasady.efekty.length > 5 && po.zasady.rzadkosci.length === 4); assert.equal(po.paczki.at(-1).karty.length, dobra.cards.length);
    const [b1, b2] = await Promise.all([we('/api/jo-puso/zbuduj', {}), we('/api/jo-puso/zbuduj', {})]); assert.ok(b1.success && b2.success); assert.equal(budowy, 1, 'dwa kliki to jeden build');

    serwer.close();
    await sprzatnij(kat);
});

test('nazwa pliku w grze nie przyjmie niczego obcego ze ścieżki', () => {
    assert.equal(nazwaPliku(1, 'przebudzenie_latarni'), 'pakiet-01-przebudzenie-latarni.json');
    assert.equal(nazwaPliku(12, 'A..\\..\\sekret'), 'pakiet-12-a-sekret.json');
    assert.ok(!nazwaPliku(3, '../../etc/passwd').includes('/'));
});
