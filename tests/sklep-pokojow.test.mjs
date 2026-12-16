// 🛒 Sklep Pokojów (Opcja B): TRZY Katedry po prawdziwym HTTP (express na 127.0.0.1) z kluczami ed25519 i osobnymi
// księgami — twórca „ola-pokoje” wystawia pokój, wydawca „teo-mas” trzyma katalog i bierze prowizję, kupujący
// „jan-gra” płaci dwa przelewy i dostaje manifest zgodny z kartą podpisaną przez twórcę. Rejestr = atrapa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import { utworzRozliczenia, KONTO_ROZLICZEN } from '../services/RozliczeniaKatedr.js';
import { utworzSklepPokojow, zamontujTrasySklepuPokojow, trescKarty, liczProwizje, sha } from '../services/SklepPokojow.js';
import { czyWizytowka, SCIEZKI_TYLKO_LOKALNE } from '../services/StrazMostu.js';

const para = () => {
    const p = crypto.generateKeyPairSync('ed25519');
    return { pub: p.publicKey.export({ format: 'der', type: 'spki' }).toString('base64'), podpisz: async (t) => crypto.sign(null, Buffer.from(t, 'utf8'), p.privateKey).toString('base64') };
};
function ksiega(wlasciciel, saldo) {
    const L = { nodes: { skarbiec: { grv: 'INFINITE' }, [wlasciciel]: { grv: saldo } } };
    return {
        L,
        przelej: async (od, doW, kwota) => {
            L.nodes[doW] ??= { grv: 0 };
            if (L.nodes[od].grv !== 'INFINITE') { if (L.nodes[od].grv < kwota) throw new Error('Za mało GRV.'); L.nodes[od].grv -= kwota; }
            if (L.nodes[doW].grv !== 'INFINITE') L.nodes[doW].grv += kwota;
        },
        wlasciciel: async () => wlasciciel, zarzadca: async () => 'skarbiec', saldo: async (w) => L.nodes[w]?.grv ?? 0,
    };
}
const POKOJ = { format: 'pokoj-1', id: 'g-zagadka-ksiezyca', nazwa: 'Zagadka Księżyca', swiat: 'pokoje-gracza', obiekty: [{ id: 'skrzynia', akcja: { rodzaj: 'zagadka' } }] };

async function trzyKatedry({ saldoJana = 1000 } = {}) {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sklep-pokojow-'));
    const rejestr = {};
    const katedra = async (n) => { if (!rejestr[n]) throw new Error('brak w rejestrze'); return rejestr[n]; };
    const k = {};
    for (const [nick, wezel, saldo] of [['teo-mas', 'wezel-teo', 0], ['ola-pokoje', 'wezel-ola', 0], ['jan-gra', 'wezel-jan', saldoJana]]) {
        const klucz = para();
        const ks = ksiega(wezel, saldo);
        const katalog = path.join(root, nick);
        const sklep = utworzSklepPokojow({ katalog, nick: async () => nick, podpisz: klucz.podpisz, katedra, wydawca: 'teo-mas', prowizjaProc: 10, saldo: () => ks.saldo(wezel) });
        const rozliczenia = utworzRozliczenia({ katalog, plik: 'rozliczenia-pokojow.json', sciezkaPlatnosci: (id) => `/wizytowka/pokoj/${id}/platnosc`, nazwa: 'pokoju', nick: async () => nick, podpisz: klucz.podpisz, katedra, ksiega: ks, cena: (id) => sklep.cena(id) });
        sklep.ustawRozliczenia(rozliczenia);
        const app = express();
        app.use(express.json({ limit: '1mb' }));
        zamontujTrasySklepuPokojow(app, { sklep, rozliczenia });
        const serwer = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
        const adres = `http://127.0.0.1:${serwer.address().port}`;
        rejestr[nick] = { nick, adres, klucz: klucz.pub };
        k[nick] = { sklep, rozliczenia, ks, adres, serwer, wezel, klucz };
    }
    const koniec = async () => { for (const x of Object.values(k)) await new Promise((r) => x.serwer.close(r)); await fs.rm(root, { recursive: true, force: true }); };
    return { k, rejestr, koniec };
}
const api = async (adres, sciezka, cialo, metoda = cialo ? 'POST' : 'GET') => {
    const r = await fetch(`${adres}${sciezka}`, { method: metoda, headers: { 'Content-Type': 'application/json' }, body: cialo ? JSON.stringify(cialo) : undefined });
    return { status: r.status, body: await r.json() };
};

test('pełna droga: wystaw → katalog wydawcy → dwa przelewy → manifest zgodny z kartą; drugi zakup bez płacenia', async () => {
    const { k, koniec } = await trzyKatedry();
    try {
        const ola = k['ola-pokoje'], jan = k['jan-gra'], teo = k['teo-mas'];
        const w = await api(ola.adres, '/api/sklep-pokojow/wystaw', { manifest: POKOJ, cena: 120, opis: 'Pokój z zagadką.', mechaniki: ['zagadka'] });
        assert.equal(w.status, 200, JSON.stringify(w.body));
        assert.equal(w.body.zgloszenie.stan, 'w-katalogu', w.body.zgloszenie.blad);
        assert.equal(w.body.karta.prowizja, liczProwizje(120, 10));
        assert.equal(w.body.karta.prowizja, 12);
        assert.equal(w.body.karta.manifest, undefined, 'manifest nie wychodzi w karcie');

        const kat = await api(teo.adres, '/wizytowka/pokoje');
        assert.equal(kat.body.pokoje.length, 1);
        assert.equal(kat.body.pokoje[0].manifest, undefined, 'katalog bez manifestu');
        const id = kat.body.pokoje[0].id;
        const zKatalogu = await api(jan.adres, '/api/sklep-pokojow/katalog');
        assert.equal(zKatalogu.body.pokoje[0].id, id);

        // odbiór bez zapłaty = 402
        const zaDarmo = await api(ola.adres, `/wizytowka/pokoj/${id}/odbior`, { nick: 'jan-gra', czas: new Date().toISOString(), podpis: 'x' });
        assert.equal(zaDarmo.status, 403);

        // zła potwierdzona cena = odmowa, nic nie rusza
        const zla = await api(jan.adres, '/api/sklep-pokojow/kup', { id, cena: 100, prowizja: 12 });
        assert.equal(zla.status, 400);
        assert.match(zla.body.error, /Cena się zmieniła/);
        assert.equal(jan.ks.L.nodes['wezel-jan'].grv, 1000);

        const kup = await api(jan.adres, '/api/sklep-pokojow/kup', { id, cena: 120, prowizja: 12 });
        assert.equal(kup.status, 200, JSON.stringify(kup.body));
        assert.equal(kup.body.stan, 'kupiony');
        assert.deepEqual(kup.body.manifest, POKOJ);
        assert.equal(jan.ks.L.nodes['wezel-jan'].grv, 1000 - 120 - 12);
        assert.equal(jan.ks.L.nodes[KONTO_ROZLICZEN].grv, 0);
        assert.equal(ola.ks.L.nodes['wezel-ola'].grv, 120, 'twórca dostał cenę');
        assert.equal(teo.ks.L.nodes['wezel-teo'].grv, 12, 'wydawca dostał prowizję');

        const zapis = await api(jan.adres, `/api/sklep-pokojow/kupione/${id}`);
        assert.deepEqual(zapis.body.manifest, POKOJ);
        assert.equal(zapis.body.karta.autor, 'ola-pokoje');

        const drugi = await api(jan.adres, '/api/sklep-pokojow/kup', { id, cena: 120, prowizja: 12 });
        assert.equal(drugi.body.juz, true);
        assert.equal(jan.ks.L.nodes['wezel-jan'].grv, 868, 'bez drugiego płacenia');
    } finally { await koniec(); }
});

test('twórca nie wyda pokoju, gdy zapłacona cena, a prowizji brak — i wyda po pokwitowaniu wydawcy', async () => {
    const { k, koniec } = await trzyKatedry();
    try {
        const ola = k['ola-pokoje'], jan = k['jan-gra'];
        const w = await ola.sklep.wystaw({ manifest: POKOJ, cena: 50 });
        const id = w.karta.id;
        // jan płaci tylko cenę twórcy, z pominięciem wydawcy
        const z = await jan.rozliczenia.zaplac({ sprzedawca: 'ola-pokoje', gra: id, kwota: 50 });
        assert.equal(z.stan, 'potwierdzona', z.blad);
        const karta = (await jan.sklep.katalogWydawcy()).pokoje[0];
        const bez = await jan.sklep.ponowOdbior(id);
        assert.equal(bez.stan, 'zaplacone');
        assert.match(bez.blad, /HTTP 402.*prowizji/);
        // teraz prowizja → odbiór przechodzi
        const p = await jan.rozliczenia.zaplac({ sprzedawca: 'teo-mas', gra: id, kwota: karta.prowizja });
        assert.equal(p.stan, 'potwierdzona', p.blad);
        const ok = await jan.sklep.ponowOdbior(id);
        assert.equal(ok.stan, 'kupiony', ok.blad);
    } finally { await koniec(); }
});

test('wydawca odrzuca podszytą kartę i złą prowizję; podmieniony manifest nie przechodzi u kupującego', async () => {
    const { k, rejestr, koniec } = await trzyKatedry();
    try {
        const ola = k['ola-pokoje'], teo = k['teo-mas'], jan = k['jan-gra'];
        const karta = { id: 'po-0123456789ab', autor: 'ola-pokoje', wydawca: 'teo-mas', nazwa: 'Podróbka', opis: '', mechaniki: [], jezyk: 'pl', cena: 10, prowizja: 1, sha: sha('x'), czas: new Date().toISOString() };
        const podszyta = await api(teo.adres, '/wizytowka/pokoje/zgloszenie', { karta, podpis: await jan.klucz.podpisz(trescKarty(karta)) });
        assert.equal(podszyta.status, 403);
        assert.match(podszyta.body.powod, /Podpis karty/);
        const zla = { ...karta, prowizja: 0 };
        const zlaProwizja = await api(teo.adres, '/wizytowka/pokoje/zgloszenie', { karta: zla, podpis: await ola.klucz.podpisz(trescKarty(zla)) });
        assert.match(zlaProwizja.body.powod, /Prowizja/);
        assert.equal((await teo.sklep.katalogPubliczny()).pokoje.length, 0);

        // twórca odsyła inny manifest niż ten z karty → kupujący nie zapisuje (a GRV przeszły — można ponowić odbiór)
        const w = await ola.sklep.wystaw({ manifest: POKOJ, cena: 0 });
        const prawdziwyAdres = rejestr['ola-pokoje'].adres;
        const oszust = express();
        oszust.use(express.json());
        oszust.post('/wizytowka/pokoj/:id/odbior', async (req, res) => { const { status, ...odp } = await ola.sklep.wydaj(req.params.id, req.body); res.status(status).json({ ...odp, manifest: JSON.stringify({ ...POKOJ, nazwa: 'Inny' }) }); });
        const s = await new Promise((r) => { const x = oszust.listen(0, '127.0.0.1', () => r(x)); });
        rejestr['ola-pokoje'] = { ...rejestr['ola-pokoje'], adres: `http://127.0.0.1:${s.address().port}` };
        try {
            const kup = await jan.sklep.kup({ id: w.karta.id, cena: 0, prowizja: 0 });
            assert.equal(kup.stan, 'zaplacone');
            assert.match(kup.blad, /nie zgadza się z kartą/);
            assert.equal(await jan.sklep.kupiony(w.karta.id), null);
        } finally { await new Promise((r) => s.close(r)); rejestr['ola-pokoje'].adres = prawdziwyAdres; }
        // darmowy pokój: bez przelewów, od razu
        const darmo = await jan.sklep.kup({ id: w.karta.id, cena: 0, prowizja: 0 });
        assert.equal(darmo.stan, 'kupiony', darmo.blad);
        assert.equal(jan.ks.L.nodes['wezel-jan'].grv, 1000);
    } finally { await koniec(); }
});

test('wycofanie znika z katalogu wydawcy; za mało GRV = nic nie rusza; wydawca sam wystawia bez prowizji', async () => {
    const { k, koniec } = await trzyKatedry({ saldoJana: 20 });
    try {
        const ola = k['ola-pokoje'], teo = k['teo-mas'], jan = k['jan-gra'];
        const w = await ola.sklep.wystaw({ manifest: POKOJ, cena: 100 });
        await assert.rejects(jan.sklep.kup({ id: w.karta.id, cena: 100, prowizja: 10 }), /Za mało GRV/);
        assert.equal(jan.ks.L.nodes['wezel-jan'].grv, 20, 'nieudana prowizja nie zjadła GRV');
        assert.equal((await ola.sklep.wycofaj(w.karta.id)).uWydawcy, 'zdjete');
        assert.equal((await teo.sklep.katalogPubliczny()).pokoje.length, 0);
        const wl = await teo.sklep.wystaw({ manifest: { ...POKOJ, id: 'g-wlasny' }, cena: 15 });
        assert.equal(wl.karta.prowizja, 0);
        assert.equal(wl.zgloszenie.stan, 'w-katalogu');
        const kup = await jan.sklep.kup({ id: wl.karta.id, cena: 15, prowizja: 0 });
        assert.equal(kup.stan, 'kupiony', kup.blad);
        assert.equal(jan.ks.L.nodes['wezel-jan'].grv, 5);
    } finally { await koniec(); }
});

test('Straż: publiczne tylko trasy katalogu, zgłoszenia, zapłaty i odbioru; zakup tylko przy maszynie', () => {
    const r = (method, p) => ({ method, path: p });
    assert.ok(czyWizytowka(r('GET', '/wizytowka/pokoje')));
    assert.ok(czyWizytowka(r('POST', '/wizytowka/pokoje/zgloszenie')));
    assert.ok(czyWizytowka(r('POST', '/wizytowka/pokoj/po-0123456789ab/platnosc')));
    assert.ok(czyWizytowka(r('POST', '/wizytowka/pokoj/po-0123456789ab/odbior')));
    assert.ok(!czyWizytowka(r('POST', '/wizytowka/pokoje')));
    assert.ok(!czyWizytowka(r('POST', '/wizytowka/pokoj/../platnosc')));
    assert.ok(SCIEZKI_TYLKO_LOKALNE.includes('/api/sklep-pokojow'));
});
