import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs/promises'; import path from 'node:path'; import os from 'node:os'; import express from 'express';
import { ocen, podsumuj, oczyscParametry, publicznie, utworzBiegSprawnosci, zamontujTrasyBieguSprawnosci, DYSCYPLINY } from '../services/BiegSprawnosci.js';
import { SCIEZKA_BIEGOW, SCIEZKA_KUPNA_BIEGU, czyWizytowka } from '../services/StrazMostu.js';
const ID = 'bs-20261225-030000-a1b2c3';

test('punkty: liczy się tylko to, co model zrobił sam', () => {
    const m = { wygrana: true, remis: false, tury: 10, pieczecie: 3, chwala: 11 }, pelny = ocen('ach-squer', { kroki: 30, sam: 30, metryki: m }), polowa = ocen('ach-squer', { kroki: 30, sam: 15, metryki: m });
    assert.equal(pelny.punkty, pelny.surowe); assert.equal(polowa.punkty, Math.round(pelny.surowe / 2)); assert.equal(ocen('teoquest', { kroki: 0, sam: 0, metryki: {} }).punkty, 0); for (const d of DYSCYPLINY) { const o = ocen(d.gra, { kroki: 1, sam: 1, metryki: {} }); assert.ok(o.punkty >= 0 && o.punkty <= 100, `${d.gra}: ${o.punkty}`); }
    const p = podsumuj([{ stan: 'gotowe', punkty: 40, model: { zapytania: 2, ms: 3000 } }, { stan: 'blad' }]); assert.deepEqual([p.wynik, p.pelny, p.sredniMs], [40, false, 1500]);
});
test('miarka: taktyka wyraźnie nad rzutem kością (liczby z prawdziwych przebiegów 2026-12-25)', () => {
    const b = (ruchy) => ocen('teoquest', { kroki: ruchy, sam: ruchy, metryki: { runy: 3, skrzynie: 2, pokonane: ['odlamki', 'straznik'], porazki: 0, ukonczone: true, ruchy } }).punkty, m = (o) => ocen('one-jo-puso', { kroki: 40, sam: 40, metryki: { pokoje: 0, budynki: 0, ...o } }).punkty;
    assert.deepEqual([b(40), b(85)], [100, 46]); assert.deepEqual([m({ wyspy: 2, cisi: 3, wygrane: 1, spotkani: 1 }), m({ wyspy: 2, cisi: 1, wygrane: 0, spotkani: 0 })], [47, 18]);
});
test('parametry: pula odpada, gracz bez modelu biegnie tam, gdzie umie', () => {
    assert.throws(() => oczyscParametry({ silnik: 'pula' }), /Pula/); assert.throws(() => oczyscParametry({ silnik: 'lokalny' }), /model/); assert.equal(oczyscParametry({}).dyscypliny.length, 4); assert.deepEqual(oczyscParametry({ silnik: 'los' }).dyscypliny.sort(), ['one-jo-puso', 'teoquest']); assert.throws(() => oczyscParametry({ silnik: '../x' }));
});
test('Straż: świat czyta wynik i film, a danych i panelu nie', () => {
    for (const s of ['/wizytowka/biegi', `/wizytowka/biegi/${ID}/skrot.mp4`, `/wizytowka/biegi/${ID}/film/teoquest.mp4`]) assert.ok(SCIEZKA_BIEGOW.test(s) && czyWizytowka({ method: 'GET', path: s }), s);
    for (const s of [`/wizytowka/biegi/${ID}/dane`, `/wizytowka/biegi/${ID}/film/../x.mp4`, '/api/bieg-sprawnosci']) assert.ok(!SCIEZKA_BIEGOW.test(s), s); assert.ok(SCIEZKA_KUPNA_BIEGU.test(`/wizytowka/biegi/${ID}/kup`)); assert.ok(!czyWizytowka({ method: 'POST', path: '/wizytowka/biegi' }));
});
test('decyzja i świat: publiczny dopiero po ✓, bez rozmów, zrzut tylko opłacony', async (t) => {
    const k = await fs.mkdtemp(path.join(os.tmpdir(), 'biegi-')), app = express(); app.use(express.json()); let kwota = null;
    const wpis = { id: ID, wersja: 1, stan: 'do_decyzji', etap: null, start: '2026-12-25T02:00:00Z', koniec: '2026-12-25T03:00:00Z', parametry: { silnik: 'katedra', model: '', dyscypliny: ['ach-squer'] }, nazwaModelu: 'gemma4:e2b', publiczny: false, skrot: true, uwagi: ['F:\\tajna\\sciezka'], dyscypliny: [{ gra: 'ach-squer', stan: 'gotowe', kroki: 10, sam: 10, punkty: 50, samodzielnosc: 1, film: true, opis: { pl: 'a', en: 'b' }, trwaloS: 60, model: { zapytania: 1, ms: 10, wejscie: 5, wyjscie: 5 } }] }; wpis.podsumowanie = podsumuj(wpis.dyscypliny);
    await fs.mkdir(path.join(k, ID, 'filmy'), { recursive: true }); await fs.writeFile(path.join(k, ID, 'bieg.json'), JSON.stringify(wpis)); await fs.writeFile(path.join(k, ID, 'filmy', 'skrot.mp4'), 'x'); await fs.writeFile(path.join(k, ID, 'rozmowy.jsonl'), '{"gra":"ach-squer","prosba":"sekret"}\n');
    const B = utworzBiegSprawnosci({ katalog: k, adresMostu: 'http://127.0.0.1:1', katalogApek: k, ffmpeg: 'x', uruchom: async () => ({}), modelKatedry: () => 'gemma4:e2b', otworz: async () => { throw new Error('nie tu'); } }), stripe = { sesjaZakupu: async (o) => { kwota = o.kwotaCentow; return { url: 'https://checkout.stripe.com/x' }; }, sprawdzSesje: async (s) => ({ id: s, oplacona: s === 'cs_ok', rodzaj: 'bieg-dane', pakiet: ID }), pobranie: async () => {} };
    zamontujTrasyBieguSprawnosci(app, B, { stripe, adres: async () => 'https://katedra.example' }); const srv = app.listen(0); t.after(async () => { srv.close(); await fs.rm(k, { recursive: true, force: true }); }); await new Promise((r) => srv.once('listening', r)); const u = `http://127.0.0.1:${srv.address().port}`, j = async (s, o = {}) => { const r = await fetch(u + s, { ...o, headers: { 'Content-Type': 'application/json' } }); return [r.status, await r.json().catch(() => null)]; };
    assert.deepEqual((await j('/wizytowka/biegi'))[1].biegi, []); assert.equal((await j(`/wizytowka/biegi/${ID}/skrot.mp4`))[0], 404); assert.equal((await B.zrodloIzby.czekajace()).length, 1);
    await B.zrodloIzby.decyduj(ID, 'pokaz'); const [, w] = await j('/wizytowka/biegi'); assert.equal(w.biegi.length, 1); assert.ok(!/sekret|tajna/.test(JSON.stringify(w))); assert.equal(w.biegi[0].cenaDanychEur, null); assert.equal((await fetch(`${u}/wizytowka/biegi/${ID}/skrot.mp4`)).status, 200);
    assert.equal((await j(`/wizytowka/biegi/${ID}/kup`, { method: 'POST', body: '{}' }))[0], 409, 'bez ceny nikt nie kupi'); await B.ustaw({ cenaDanychEur: 9 }); assert.equal((await j(`/wizytowka/biegi/${ID}/kup`, { method: 'POST', body: '{"powrot":"https://zlo.example"}' }))[1].url, 'https://checkout.stripe.com/x'); assert.equal(kwota, 900);
    assert.equal((await j('/wizytowka/biegi/pobierz?sesja=cs_nie'))[0], 402); assert.equal((await j('/wizytowka/biegi/pobierz?sesja=cs_ok'))[1].rozmowy[0].prosba, 'sekret'); await B.skasuj(ID); assert.deepEqual(await B.lista(), []);
});
test('tryb CLOUD: wynik nosi nazwę tego, kto gra, a lokalnego modelu nie da się podszyć', async () => {
    const k = await fs.mkdtemp(path.join(os.tmpdir(), 'biegi-')), B = utworzBiegSprawnosci({ katalog: path.join(k, 'biegi'), adresMostu: 'http://127.0.0.1:1', katalogApek: k, ffmpeg: 'x', uruchom: async () => ({}), modelKatedry: () => 'gemma4:e2b', ktoOdpowie: () => 'claude:sonnet', otworz: async () => { throw new Error('bez przeglądarki'); } });
    await fs.mkdir(path.join(k, 'ach-squer', 'dist'), { recursive: true }); await fs.writeFile(path.join(k, 'ach-squer', 'dist', 'index.html'), 'x'); await assert.rejects(B.zacznij({ silnik: 'lokalny', model: 'gemma4:e4b', dyscypliny: ['ach-squer'] }), /CLOUD/); assert.equal(B.modelKatedry(), 'claude:sonnet'); const b = await B.zacznij({ dyscypliny: ['ach-squer'] }); assert.equal(b.nazwaModelu, 'claude:sonnet'); for (let i = 0; i < 50 && B.trwa(); i++) await new Promise((r) => setTimeout(r, 50)); assert.equal((await B.bieg(b.id)).stan, 'blad'); await fs.rm(k, { recursive: true, force: true });
});

test('limit dostawcy (429) nie obniża wyniku modelu', async () => {
    const { czyLimit, limitZepsul, powodLimitu } = await import('../services/BiegSprawnosci.js');
    assert.ok(czyLimit(200, { success: false, message: 'Kilo (darmowe): limit zapytań (429) — darmowy próg wyczerpany na teraz.' })); assert.ok(czyLimit(429, null));
    assert.ok(!czyLimit(200, { success: true, message: '429' })); assert.ok(!czyLimit(500, { success: false, message: 'model nie odpowiedział' }));
    assert.ok(limitZepsul({ zapytania: 29, odmowy: 28 })); assert.ok(!limitZepsul({ zapytania: 30, odmowy: 5 })); assert.ok(!limitZepsul({ zapytania: 2, odmowy: 2 }));
    assert.match(powodLimitu({ zapytania: 29, odmowy: 28 }), /28 z 29/);
});
