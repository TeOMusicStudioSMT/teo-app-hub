// 📜🔮 Arena Stada (ACH SQUER C): model (atrapa) → walidacja PRAWDZIWYM kodem gry (proces generatora) → Izba → ✓ = plik gry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { utworzArenaStada, promptPaczki, rozdzielWynik, dolozDoPliku, dobierzTworzywa } from '../services/ArenaStada.js';
import { generatorWProcesie } from '../services/BudowniczyPokojow.js';

const GRA_PRAWDZIWA = path.resolve(process.cwd(), '..', '_OtakOs_Apki', 'swiaty-katedry');
const maGre = fsSync.existsSync(path.join(GRA_PRAWDZIWA, 'src', 'arena', 'stado.ts'));
const generator = generatorWProcesie({ skrypt: path.join(process.cwd(), 'scripts', 'budowniczy', 'generator.mjs'), env: { OTAKOS_SWIATY_GRA: GRA_PRAWDZIWA } });

const zagadka = (tytul, cel, wiersz = 'Kto nosi wodę na czole, ten słyszy, jak śpiewa studnia pod Katedrą.') => ({ tytul, tytulEn: `${tytul} EN`, wiersz, wierszEn: 'Who wears water on the brow hears the well sing beneath the Cathedral.', cel });
const wrozba = (rodzaj, pl) => ({ rodzaj, pl, en: `${pl} (en)` });
const DOBRE = [zagadka('Korona Źródła', { rodzaj: 'korona', material: 'srebro', zywiol: 'woda' }), zagadka('Lampa Wiatru', { rodzaj: 'lampa', material: 'drewno', zywiol: 'powietrze' }), zagadka('Róża Płomienia', { rodzaj: 'roza', material: 'zloto', zywiol: 'ogien' })];
const WROZBY = ['podpowiedz', 'nagroda', 'pulapka', 'skrot', 'przedmiot'].map((r, i) => wrozba(r, `Posadzka szepcze cicho o ${['dzwonach', 'skrzydłach', 'popiele', 'cieniach', 'iskrach'][i]}.`));

async function srodowisko(odpowiedzi) {
    const kat = await fs.mkdtemp(path.join(os.tmpdir(), 'arena-stada-'));
    const gra = path.join(kat, 'gra');
    await fs.mkdir(path.join(gra, 'dist'), { recursive: true });
    const prompty = [];
    const A = utworzArenaStada({
        katalog: path.join(kat, 'arena-stada'), gra, generator, model: () => 'atrapa:1b',
        pisz: async ({ prompt }) => { prompty.push(prompt); return odpowiedzi.shift() ?? '{}'; },
        teraz: () => new Date('2026-12-19T10:00:00Z'),
    });
    return { A, gra, prompty };
}

test('czyste: prompt zna listy gry, rozdział wyniku, dokładanie bez dubli', () => {
    const p = promptPaczki({ katalog: { cechy: { rodzaj: ['klucz'], material: ['zloto'], zywiol: ['ogien'] }, slowa: { klucz: 'Klucz' }, rodzajeWrozb: ['nagroda'] }, tytuly: ['Stara'], dzien: '2026-12-19' });
    assert.match(p, /klucz \(Klucz\)/); assert.match(p, /Stara/); assert.match(p, /NIE nazywaj ŻADNEGO tworzywa/);
    const r = rozdzielWynik({ zagadki: [{ zagadka: { tytul: 'A' }, bledy: [] }, { zagadka: null, bledy: ['zła'] }], wrozby: [{ wrozba: null, bledy: ['krótka'] }] });
    assert.equal(r.zagadki.length, 1); assert.deepEqual(r.bledy, ['zagadka 2: zła', 'wróżba 1: krótka']);
    const { plik, dodane } = dolozDoPliku({ zagadki: [{ tytul: 'Korona źródła' }] }, { zagadki: DOBRE, wrozby: WROZBY }, { autor: 'B', zrodlo: 'as-1' });
    assert.equal(dodane.zagadki, 2); assert.equal(dodane.dubli, 1); assert.equal(plik.wrozby.length, 5); assert.equal(plik.zagadki[1].id, 'as-1-z2');
});

test('tworzywo celu: model go nie zna, most dobiera je sam i nadpisuje to od modelu', async () => {
    const kat = { cechy: { rodzaj: ['klucz'], material: ['zloto', 'srebro'], zywiol: ['ogien'] }, slowa: { zloto: 'Złoto' }, rodzajeWrozb: ['nagroda'] };
    const p = promptPaczki({ katalog: kat, dzien: '2026-12-20' });
    assert.doesNotMatch(p, /material/); assert.doesNotMatch(p, /zloto|Złoto|srebro/); assert.match(p, /tworzywo dobiera Katedra/);
    const mat = ['zloto', 'srebro', 'krysztal', 'drewno'];
    const a = dobierzTworzywa({ zagadki: [{ tytul: 'Ognisty klucz', cel: { rodzaj: 'klucz', material: 'nie-ma', zywiol: 'ogien' } }, { tytul: 'Bez celu' }], wrozby: [1] }, mat, '2026-12-20');
    assert.ok(a.zagadki.every((z) => mat.includes(z.cel.material))); assert.equal(a.zagadki[0].cel.rodzaj, 'klucz'); assert.deepEqual(a.wrozby, [1]);
    const b = dobierzTworzywa({ zagadki: [{ tytul: 'Ognisty klucz', cel: { rodzaj: 'klucz' } }] }, mat, '2026-12-20');
    assert.equal(b.zagadki[0].cel.material, a.zagadki[0].cel.material, 'ten sam dzień i tytuł = to samo tworzywo');
    assert.equal(dobierzTworzywa(null, mat, 'd'), null);
    // cała droga: model nie podaje materiału, a zagadka i tak przechodzi walidację gry
    const bezMat = DOBRE.map((z) => ({ ...z, cel: { rodzaj: z.cel.rodzaj, zywiol: z.cel.zywiol } }));
    const { A, prompty } = await srodowisko([JSON.stringify({ zagadki: bezMat, wrozby: WROZBY })]);
    const r = await A.zaproponuj({ wymus: true });
    assert.equal(r.propozycja.zagadki.length, 3); assert.ok(r.propozycja.zagadki.every((z) => kat.cechy.material.concat(mat).includes(z.cel.material)));
    assert.doesNotMatch(prompty[0], /material:/);
});

test('paczka: zła zagadka idzie w poprawkę, Izba, ✓ zapisuje plik gry i dist, raz na dzień', { skip: !maGre && 'brak gry obok mostu' }, async () => {
    const zdrada = zagadka('Srebrna Korona', { rodzaj: 'korona', material: 'srebro', zywiol: 'woda' });
    const { A, gra, prompty } = await srodowisko([
        `<think>hm</think>\`\`\`json\n${JSON.stringify({ zagadki: [DOBRE[0], DOBRE[1], zdrada], wrozby: WROZBY })}\n\`\`\``,
        JSON.stringify({ zagadki: [DOBRE[2]], wrozby: [] }),
    ]);
    const { propozycja } = await A.zaproponuj();
    assert.equal(propozycja.stan, 'do_zgody', propozycja.powod);
    assert.equal(propozycja.zagadki.length, 3); assert.equal(propozycja.wrozby.length, 5);
    assert.equal(prompty.length, 2); assert.match(prompty[1], /tworzywie/);
    assert.equal((await A.zaproponuj()).nic, true);
    const izba = await A.zrodloIzby.czekajace();
    assert.equal(izba.length, 1); assert.match(izba[0].opis, /Róża Płomienia/);
    const w = await A.zrodloIzby.decyduj(propozycja.id, 'przyjmij');
    assert.equal(w.stan, 'przyjeta'); assert.equal(w.dodane.zagadki, 3);
    const plik = JSON.parse(await fs.readFile(path.join(gra, 'public', 'arena', 'stado.json'), 'utf8'));
    assert.equal(plik.zagadki.length, 3); assert.equal(plik.wrozby.length, 5); assert.equal(plik.zagadki[0].autor, '🏗️ Budowniczy');
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(gra, 'dist', 'arena', 'stado.json'), 'utf8')), plik);
    assert.equal((await A.zrodloIzby.decyduj(propozycja.id, 'przyjmij')).juz, true);
    assert.equal((await A.zrodloIzby.czekajace()).length, 0);
});

test('paczka: model bez ani jednego dobrego wpisu = błąd, nic do Izby; ✕ nie rusza pliku', { skip: !maGre && 'brak gry obok mostu' }, async () => {
    const { A, gra } = await srodowisko(['nie umiem', JSON.stringify({ zagadki: [{ tytul: 'x' }] })]);
    const { propozycja } = await A.zaproponuj();
    assert.equal(propozycja.stan, 'blad'); assert.match(propozycja.powod, /ani jednej/);
    assert.equal((await A.zrodloIzby.czekajace()).length, 0);
    const B = await srodowisko([JSON.stringify({ zagadki: DOBRE, wrozby: WROZBY })]);
    const p2 = (await B.A.zaproponuj()).propozycja;
    assert.equal((await B.A.zrodloIzby.decyduj(p2.id, 'odrzuc', { powod: 'nie teraz' })).stan, 'odrzucona');
    assert.equal(fsSync.existsSync(path.join(B.gra, 'public', 'arena', 'stado.json')), false);
    assert.throws(() => A.decyduj('../zle', 'przyjmij'), /Złe id/);
    void gra;
});

test('wróżby: po jednej na zdarzenie Kuli — dubel odpada, brakujące idą w poprawkę; fałszywy trop i liczba odpadają', { skip: !maGre && 'brak gry obok mostu' }, async () => {
    const trop = zagadka('Klucz Zapomnianej Bramy', { rodzaj: 'klucz', material: 'drewno', zywiol: 'ziemia' }, 'Metalowe zęby pilnują dostępu do zapomnianej bramy.');
    const { A, prompty } = await srodowisko([
        JSON.stringify({ zagadki: [...DOBRE.slice(0, 2), trop], wrozby: [WROZBY[0], wrozba('podpowiedz', 'Kula mruga drugi raz z rzędu.'), WROZBY[1], wrozba('skrot', 'Cień przenosi cię dwa pola.')] }),
        JSON.stringify({ zagadki: [DOBRE[2]], wrozby: [WROZBY[2], WROZBY[3], WROZBY[4]] }),
    ]);
    const { propozycja } = await A.zaproponuj();
    assert.equal(propozycja.stan, 'do_zgody', propozycja.powod);
    assert.deepEqual(propozycja.wrozby.map((w) => w.rodzaj).sort(), ['nagroda', 'podpowiedz', 'przedmiot', 'pulapka', 'skrot']);
    assert.equal(propozycja.zagadki.length, 3);
    assert.match(prompty[1], /po jednej do każdego zdarzenia: pulapka, skrot, przedmiot/);
    assert.match(prompty[1], /tworzywie/); assert.match(prompty[1], /liczbę/); assert.match(prompty[1], /już jest/);
});
