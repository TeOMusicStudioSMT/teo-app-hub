// 🎭 Postacie Budowniczego: zaczepiacz i przewodnik na PRAWDZIWYM świecie gry (kopia w katalogu tymczasowym),
// zapis przez prawdziwe PokojeSwiatow — dialog trafia do dialogi.json, postać do pokoju, ✕ niczego nie rusza.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fsSync from 'node:fs';
import { fileURLToPath } from 'node:url';
import { utworzPokoje } from '../services/PokojeSwiatow.js';
import { utworzPostacie, sprawdzPostac, dialogPostaci, celeQuestu, obsadaZPokojow } from '../services/PostacieBudowniczego.js';

const TU = path.dirname(fileURLToPath(import.meta.url));
const SWIATY = path.resolve(TU, '..', '..', '_OtakOs_Apki', 'swiaty-katedry', 'public', 'swiaty');
const ZRODLO = path.join(SWIATY, 'one-jo-puso');
const brak = !fsSync.existsSync(path.join(ZRODLO, 'pokoje')) && 'brak gry obok mostu';

function swiat() {
    const kat = fsSync.mkdtempSync(path.join(os.tmpdir(), 'postacie-'));
    const gra = path.join(kat, 'gra');
    // wszystkie światy — drzwi pokojów prowadzą też do innych światów (spójność to sprawdza)
    fsSync.cpSync(SWIATY, path.join(gra, 'public', 'swiaty'), { recursive: true });
    fsSync.writeFileSync(path.join(gra, 'public', 'katalog.json'), '{}');
    return { kat, gra, pokoje: utworzPokoje({ katalogGry: gra }) };
}

test('czyste: sprawdzenie postaci i dialog', () => {
    const obsada = [{ bryla: 'skladnica:bryly/a/a.glb', nazwa: 'Wiesio', wysokosc: 1.8 }];
    const cele = [{ id: 'pokretlo-1', nazwa: 'Lewe', rodzaj: 'pokretlo', wymaga: [] }];
    const z = sprawdzPostac({ imie: 'Pan Bzdurek', wyglad: 1, powitanie: 'Ej, ty! Mam radę!', kwestie: ['Kurz lubi kąty.', 'Lampy świecą w górę.', 'Podłoga jest pod tobą.'] }, { rodzaj: 'zaczepiacz', obsada, cele });
    assert.ok(z.postac);
    const d = dialogPostaci(z.postac);
    assert.equal(d.start, 'a');
    assert.equal(Object.keys(d.wezly).length, 4);
    const p = sprawdzPostac({ imie: 'Lia', wyglad: 1, powitanie: 'Chodź za mną.', kroki: [{ cel: 'pokretlo-1', tekst: 'Najpierw lewe pokrętło.' }, { cel: 'drzwi-ktorych-nie-ma', tekst: 'Potem drzwi.' }] }, { rodzaj: 'przewodnik', obsada, cele });
    assert.equal(p.postac, null);
    assert.match(p.bledy.join(), /takiej zagadki w pokoju nie ma/);
    assert.equal(sprawdzPostac({ imie: 'X', wyglad: 9 }, { rodzaj: 'zaczepiacz', obsada, cele }).postac, null);
});

test('zaczepiacz na prawdziwym świecie → Izba → ✓ dialog + postać w pokoju; ✕ nic nie zmienia', { skip: brak }, async () => {
    const { kat, gra, pokoje } = swiat();
    const idPokojow = async (s) => ((await pokoje.swiaty()).find((x) => x.id === s)?.pokoje ?? []).map((x) => x.id);
    const manifesty = await Promise.all((await idPokojow('one-jo-puso')).map(async (id) => (await pokoje.pokoj('one-jo-puso', id)).manifest));
    assert.ok(obsadaZPokojow(manifesty).length >= 1, 'świat ma postacie z bryłą');
    const odp = (prompt) => (/PRZEWODNIK/.test(prompt)
        ? JSON.stringify({ imie: 'Lia Latarniczka', wyglad: 1, powitanie: 'Chodź, pokażę ci po kolei.', kroki: celeQuestu(manifesty.find((m) => prompt.includes(`„${m.nazwa}”`))).filter((c) => c.rodzaj !== 'wskazowka').slice(0, 2).map((c) => ({ cel: c.id, tekst: `Teraz ${c.nazwa}.` })) })
        : JSON.stringify({ imie: 'Pan Bzdurek', wyglad: 1, powitanie: 'Ej! Mam dla ciebie radę!', kwestie: ['Kurz lubi kąty.', 'Lampy świecą w górę.', 'Podłoga jest pod tobą.'] }));
    const P = utworzPostacie({ katalog: kat, gra, pokoje, pokojeSwiata: idPokojow, pisz: async ({ prompt }) => odp(prompt) });

    const { propozycja: z } = await P.zaproponuj({ model: 'atrapa', karta: 'karta' });
    assert.equal(z.stan, 'do_zgody', z.powod);
    assert.equal(z.rodzaj, 'zaczepiacz');
    await assert.rejects(P.zaproponuj({ model: 'atrapa', karta: 'k' }), /jedna naraz/);
    assert.equal((await P.zrodloIzby.czekajace()).length, 1);
    assert.deepEqual(await P.zrodloIzby.decyduj(z.id, 'przyjmij'), { stan: 'przyjeta' });
    const dialogi = JSON.parse(fsSync.readFileSync(path.join(gra, 'public', 'swiaty', 'one-jo-puso', 'dialogi.json'), 'utf8'));
    assert.equal(dialogi[z.dialogId].kto, 'Pan Bzdurek');
    const po = (await pokoje.pokoj('one-jo-puso', z.pokoj)).manifest;
    assert.ok(po.obiekty.some((o) => o.id === z.dialogId && o.akcja.dialog === z.dialogId));

    const { propozycja: p } = await P.zaproponuj({ model: 'atrapa', karta: 'k' });
    assert.equal(p.rodzaj, 'przewodnik');
    assert.equal(p.stan, 'do_zgody', p.powod);
    const przed = (await pokoje.pokoj('one-jo-puso', p.pokoj)).wersja;
    await P.decyduj(p.id, 'odrzuc');
    assert.equal((await pokoje.pokoj('one-jo-puso', p.pokoj)).wersja, przed);
    assert.ok(!JSON.parse(fsSync.readFileSync(path.join(gra, 'public', 'swiaty', 'one-jo-puso', 'dialogi.json'), 'utf8'))[p.dialogId]);
});
