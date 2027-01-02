// Prawdziwe zasady Złotej Pauzy, gdy gra leży obok (ZLOTA_PAUZA albo ../_OtakOs_Apki/zlota-pauza); bez niej te testy są pomijane.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { pathToFileURL } from 'node:url'; import express from 'express';
import { utworzOdciski, zamontujTrasyOdciskow } from '../services/OdciskPartii.js'; import { SCIEZKI_TYLKO_LOKALNE } from '../services/StrazMostu.js';
const GRA = path.resolve(process.env.ZLOTA_PAUZA ?? path.join('..', '_OtakOs_Apki', 'zlota-pauza')), jest = fs.existsSync(path.join(GRA, 'src/rdzen/odcisk.ts')), skip = jest ? false : `nie ma gry w ${GRA}`;
const apki = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'odcisk-')); fs.cpSync(path.join(GRA, 'src/rdzen'), path.join(d, 'zlota-pauza/src/rdzen'), { recursive: true }); return d; };
/** Najprostsza wygrana: wejścia z autopilota gry. Jego plik też musi dać się wczytać bez kompilacji albo test bierze zapis z pliku. */
const zapis = () => JSON.parse(fs.readFileSync(path.join(GRA, 'testy/wzorcowa-partia.json'), 'utf8'));

test('most liczy ten sam odcisk co gra i odrzuca przerobiony', { skip }, async () => {
    const O = utworzOdciski({ katalogApek: apki() }), z = zapis(), Z = await import(pathToFileURL(path.join(GRA, 'src/rdzen/odcisk.ts')).href), zGry = Z.odciskPartii(z.zapis);
    assert.equal(zGry.skrot, z.skrot, 'wzorcowa partia ma stały odcisk'); const w = await O.sprawdz({ zapis: z.zapis, odcisk: zGry, wzor: true }); assert.equal(w.zgodny, true); assert.deepEqual(w.odcisk, zGry); assert.equal(w.wzor, Z.wzorOdcisku(zGry));
    assert.equal((await O.sprawdz({ zapis: z.zapis, odcisk: { ...zGry, cechy: { ...zGry.cechy, pudla: 0, idealne: 3 } } })).zgodny, false);
    await assert.rejects(O.sprawdz({ zapis: { ...z.zapis, koniec: z.zapis.koniec - 200 } }), { status: 422 }); await assert.rejects(O.sprawdz({ zapis: 'x' }), { status: 400 }); await assert.rejects(O.sprawdz({ gra: '../sekret', zapis: {} }), { status: 404 });
});
test('zmienione zasady gry działają od razu, bez restartu mostu, a zepsute mówią powód', { skip }, async () => {
    const d = apki(), O = utworzOdciski({ katalogApek: d }), z = zapis(), f = path.join(d, 'zlota-pauza/src/rdzen/gra.ts'); await O.sprawdz({ zapis: z.zapis }); const t = fs.readFileSync(f, 'utf8'); fs.writeFileSync(f, t.replace('PAUZA = [4, 6, 8]', 'PAUZA = [4, 6, 80]')); await assert.rejects(O.sprawdz({ zapis: z.zapis }), { status: 422 });
    fs.writeFileSync(f, 'to nie jest kod'); await assert.rejects(O.sprawdz({ zapis: z.zapis }), /Nie umiem wczytać zasad/); fs.rmSync(path.join(d, 'zlota-pauza'), { recursive: true }); await assert.rejects(O.sprawdz({ zapis: z.zapis }), { status: 404 });
});
test('za długie odtwarzanie jest przerywane', async () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'odcisk-')), k = path.join(d, 'zlota-pauza/src/rdzen'); fs.mkdirSync(k, { recursive: true }); fs.writeFileSync(path.join(k, 'odcisk.ts'), 'export const odciskPartii = (x: unknown) => { for (;;) { /* pętla bez końca */ } }; export const tenSam = () => true;'); await assert.rejects(utworzOdciski({ katalogApek: d, limitMs: 400 }).sprawdz({ zapis: {} }), { status: 408 }); });
test('trasa odpowiada przez HTTP, a z sieci jest zamknięta', async () => {
    assert.ok(SCIEZKI_TYLKO_LOKALNE.includes('/api/grv/odcisk')); const app = express(); let lokalny = true; app.use(express.json()); app.use((q, _r, n) => { q.lokalny = lokalny; n(); }); zamontujTrasyOdciskow(app, { sprawdz: async (x) => ({ odcisk: x.zapis }) }); const s = app.listen(0), u = `http://127.0.0.1:${s.address().port}/api/grv/odcisk`, p = () => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"zapis":{"a":1}}' });
    try { assert.deepEqual(await (await p()).json(), { success: true, odcisk: { a: 1 } }); lokalny = false; assert.equal((await p()).status, 403); } finally { s.close(); }
});
