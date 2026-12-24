import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs/promises'; import path from 'node:path'; import os from 'node:os'; import { execFile } from 'node:child_process'; import { promisify } from 'node:util'; import ffmpeg from 'ffmpeg-static';
import { utworzRadioGier, odczytajPomysl, dopisz, nastrojNa, NASTROJE } from '../services/RadioGier.js';
const uruchom = promisify(execFile), OPIS = 'gentle sea shanty without words, accordion, fiddle, frame drum, 84 bpm, D dorian';

test('pomysł Kompozytora: JSON, tytuł nowy, opis po angielsku', () => {
    assert.deepEqual(odczytajPomysl(`<think>hm {</think>{"tytul":"Lina i sól","opis":"${OPIS}"}`), { tytul: 'Lina i sól', opis: OPIS });
    assert.throws(() => odczytajPomysl('Płyniemy!'), /JSON/); assert.throws(() => odczytajPomysl(`{"tytul":"Lina i Sól","opis":"${OPIS}"}`, ['Lina i sól']), /już był/); assert.throws(() => odczytajPomysl('{"tytul":"Mgła","opis":"spokojna szanta z akordeonem, żagle i świt nad wodą"}'), /angielsku/);
});
test('lista: najnowszy pierwszy, utwory stałe zostają, stare utwory stada wypadają', () => {
    let l = { wersja: 1, utwory: [{ plik: 'staly.mp3', tytul: 'Stały', nastroj: 'rejs' }] }, w; for (let i = 1; i <= 4; i++) { w = dopisz(l, { plik: `2026-01-0${i}-a.mp3`, data: `2026-01-0${i}` }, 3); l = w.lista; }
    assert.deepEqual(l.utwory.map((x) => x.plik), ['2026-01-04-a.mp3', '2026-01-03-a.mp3', '2026-01-02-a.mp3', 'staly.mp3']); assert.deepEqual(w.wypadly, ['2026-01-01-a.mp3']); assert.equal(new Set([0, 1, 2, 3].map(nastrojNa)).size, new Set(NASTROJE).size);
});
test('dzień radia: raz na dobę, tylko w nocy, plik w public i dist, awaria nie zapętla karty', async () => {
    const k = await fs.mkdtemp(path.join(os.tmpdir(), 'radio-')), gra = path.join(k, 'apki', 'one-jo-puso'), muz = path.join(k, 'muz'); for (const b of ['public', 'dist']) await fs.mkdir(path.join(gra, b, 'muzyka'), { recursive: true }); await fs.mkdir(muz); await fs.writeFile(path.join(gra, 'dist', 'muzyka', 'lista.json'), '{"wersja":1,"utwory":[{"plik":"staly.mp3","tytul":"Stały","nastroj":"rejs"}]}'); await fs.copyFile(path.join(gra, 'dist', 'muzyka', 'lista.json'), path.join(gra, 'public', 'muzyka', 'lista.json'));
    let godz = new Date(2026, 11, 25, 12), zamowien = 0, pada = false, odp = `{"tytul":"Świt nad rafą","opis":"${OPIS}"}`; const R = utworzRadioGier({ katalog: path.join(k, 'stan'), katalogApek: path.join(k, 'apki'), katalogMuzyki: muz, ffmpeg, uruchom, teraz: () => godz, pisz: async () => ({ tekst: odp, model: 'x' }), zajete: () => null,
        muzyka: { zrobUtwor: async (z) => { zamowien++; assert.equal(z.album, 'One Jo-Puso'); if (pada) throw new Error('karta padła'); await uruchom(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=d=2', path.join(muz, 'a.mp3')]); return { adres: 'muzyka:a.mp3' }; } } });
    assert.equal(await R.sprawdz(), null, 'w południe stado nie zajmuje karty'); godz = new Date(2026, 11, 25, 3); assert.ok(await R.sprawdz()); assert.throws(() => R.zlec('one-jo-puso'), /już pisze/); const w = await R.czekaj(); assert.equal(w.stan, 'gotowe', w.powod); assert.equal(w.utwor.plik, '2026-12-25-swit-nad-rafa.mp3');
    for (const b of ['public', 'dist']) { const l = JSON.parse(await fs.readFile(path.join(gra, b, 'muzyka', 'lista.json'), 'utf8')); assert.deepEqual(l.utwory.map((x) => x.plik), [w.utwor.plik, 'staly.mp3']); assert.ok((await fs.stat(path.join(gra, b, 'muzyka', w.utwor.plik))).size > 5000); }
    assert.equal(await R.sprawdz(), null, 'tej samej nocy drugi raz nie'); godz = new Date(2026, 11, 26, 3); pada = true; odp = 'nie wiem'; await R.sprawdz(); assert.equal((await R.czekaj()).powod, 'karta padła'); assert.equal(await R.sprawdz(), null, 'padnięcie nie ponawia tej samej nocy'); assert.equal(zamowien, 2); assert.equal((await R.stan()).gry[0].ostatni.stan, 'blad'); assert.throws(() => R.zlec('tetris'), /nie ma radia/);
    await fs.rm(k, { recursive: true, force: true });
});
