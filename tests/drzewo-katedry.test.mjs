import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs/promises'; import fsSync from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { execFile } from 'node:child_process'; import { promisify } from 'node:util'; import express from 'express';
import { DRZEWO, SEGMENTY, WROSNIETE, STARTOWE, czytajGita, dzialanie, gddMd, mozliwe, oczyscMeldunek, ustawPare, utworzDrzewo, zamontujTrasyDrzewa } from '../services/DrzewoKatedry.js';
const uruchom = promisify(execFile), jest = (p) => fsSync.existsSync(p);
const GDD = { tytul: 'TeoQuest', gatunek: 'RPG', perspektywa: 'z góry', platformy: ['przeglądarka'], zmieniono: '2026-12-25T10:00:00.000Z', sekcje: { wizja: 'Mgła i cztery stworki.' }, kamienie: [{ id: 'k1', tytul: 'Polana', opis: '', zadania: [{ tresc: 'Zapis', stan: 'gotowe' }, { tresc: 'Walki', stan: 'gotowe' }] }, { id: 'k2', tytul: 'Moce', opis: '', zadania: [{ tresc: 'Relikty', stan: 'czeka' }] }] };
async function katedra(wiecej = {}) {
    const K = await fs.mkdtemp(path.join(os.tmpdir(), 'drzewo-')), A = path.join(K, 'apki'), T = path.join(A, 'teoquest'), J = path.join(A, 'one-jo-puso', 'dist', 'muzyka'); await fs.mkdir(path.join(T, 'dist'), { recursive: true }); await fs.mkdir(path.join(T, 'public'), { recursive: true }); await fs.mkdir(J, { recursive: true }); await fs.writeFile(path.join(T, 'dist', 'index.html'), '<p>'); await fs.writeFile(path.join(J, '2026-12-25-swit.mp3'), 'utwór'); await fs.writeFile(path.join(J, 'stol.mp3'), 'stół');
    await fs.writeFile(path.join(J, 'lista.json'), JSON.stringify({ wersja: 1, utwory: [{ plik: '2026-12-25-swit.mp3', tytul: 'Świt', nastroj: 'rejs', data: '2026-12-25' }, { plik: 'stol.mp3', tytul: 'Album', nastroj: 'rejs' }, { plik: '../zly.mp3', tytul: 'Zły', nastroj: 'rejs', data: '2026-12-25' }] }));
    const git = (...a) => uruchom('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', ...a], { cwd: T }); await git('init', '-q'); await git('add', 'dist/index.html'); await git('commit', '-qm', 'feat: ⭕ krąg pod postacią');
    const film = path.join(K, 'skrot.mp4'); await fs.writeFile(film, 'film'); const prosby = [], biegi = [{ id: 'bs-20261225-000002-576dae', stan: 'zachowany', skrot: true, nazwaModelu: 'Taktyka gry (bez modelu)', start: '2026-12-25T00:00:02Z', dyscypliny: [{ gra: 'teoquest', stan: 'gotowe', punkty: 100 }] }, { id: 'bs-20261225-010002-aaaaaa', stan: 'do_decyzji', skrot: true, nazwaModelu: 'x', start: '', dyscypliny: [] }];
    const cfg = { katalog: path.join(K, 'drzewo'), katalogi: { apki: A, studia: K, most: K }, katalogPaczek: path.join(K, 'paczki'), katalogProdukcji: path.join(K, 'produkcje'), uruchom, wczytajGdd: async (g) => (g === 'teoquest' ? GDD : null), biegi: async () => biegi, filmBiegu: () => film, pula: async (p) => { prosby.push(p); return { tekst: 'Krąg pod postacią chowa się teraz za modelem. Dzięki temu drużyna wygląda czytelniej na polanie.', silnik: 'nvidia', model: 'nim' }; }, ...wiecej };
    return { K, A, T, cfg, D: utworzDrzewo(cfg), prosby, git, biegi, zebra: path.join(K, 'produkcje', 'zebrra-sports', 'montaz') };
}

test('drzewo: siedem konarów, pięć gier, bez dubli, a wrośnięte i startowe pary istnieją', () => {
    assert.equal(DRZEWO.length, 7); assert.equal(SEGMENTY.size, DRZEWO.length + DRZEWO.reduce((s, p) => s + p.galezie.length, 0)); assert.equal([...SEGMENTY.values()].filter((s) => s.gra).length, 5);
    for (const w of WROSNIETE) assert.ok(SEGMENTY.has(w.z) && SEGMENTY.has(w.do), w.id); for (const [z, d] of STARTOWE) assert.ok(dzialanie(z, d), `${z}>${d}`); assert.equal(mozliwe().length, 7);
    assert.deepEqual(ustawPare('teoquest', 'radio-latarni'), ['radio-latarni', 'teoquest']); assert.deepEqual(ustawPare('fashion', 'teoquest'), ['fashion', 'teoquest']); assert.throws(() => ustawPare('teoquest', 'teoquest')); assert.throws(() => ustawPare('teoquest', 'obcy'));
});
test('czyste: git, meldunek i GDD jako Markdown', () => {
    assert.equal(czytajGita(`${'a'.repeat(40)}\x1f2026-12-24T10:00:00+01:00\x1ffix: coś\nśmieć`)[0].kiedy, '2026-12-24T09:00:00.000Z');
    assert.equal(oczyscMeldunek('<think>hm</think>**Meldunek:** Gracz dostał nowe portale do trzech światów.'), 'Gracz dostał nowe portale do trzech światów.'); assert.throws(() => oczyscMeldunek('ok'));
    const md = gddMd(GDD); assert.match(md, /Polana \(gotowy, 2 z 2\)/); assert.match(md, /- \[ \] Relikty/); assert.match(md, /## Wizja/);
});
test('start: trzy synapsy, radio w TeoQuest, skrót biegu u Zebry; rozłączenie zdejmuje radio, a filmy zostawia', async () => {
    const { D, T, K, zebra, cfg } = await katedra(); await D.start(); assert.equal((await D.lista()).length, 3); assert.ok(jest(path.join(K, 'drzewo', 'drzewo-polaczenia.json')));
    for (const b of ['public', 'dist']) { const r = JSON.parse(await fs.readFile(path.join(T, b, 'muzyka', 'radio', 'radio.json'), 'utf8')); assert.deepEqual(r.utwory.map((u) => u.tytul), ['Świt']); assert.ok(jest(path.join(T, b, 'muzyka', 'radio', '2026-12-25-swit.mp3'))); }
    assert.deepEqual(await fs.readdir(zebra), ['bieg_taktyka-gry-bez-modelu_576dae.mp4']);
    const o = await D.polacz('teoquest', 'radio-latarni', false); assert.equal(o.polaczenie, null); assert.match(o.wynik.tekst, /zniknęło/); assert.ok(!jest(path.join(T, 'dist', 'muzyka', 'radio'))); assert.equal(await D.poUtworze(), null);
    await D.polacz('bieg-sprawnosci', 'studio-zebrra', false); assert.equal((await fs.readdir(zebra)).length, 1);
    const E = utworzDrzewo(cfg); await E.start(); assert.equal((await E.lista()).length, 1, 'rozłączone nie wraca po restarcie');
});
test('synapsa bez kodu mówi, że jest zapisem; wrośniętej nie ruszysz; zepsuty plik zostaje', async () => {
    const { D, K } = await katedra(); const o = await D.polacz('fashion', 'teterhia'); assert.equal(o.polaczenie.dziala, false); assert.match(o.polaczenie.opis, /nic nie robi/); assert.equal((await D.polacz('teterhia', 'fashion')).polaczenie.id, 'fashion>teterhia'); assert.equal((await D.lista()).length, 1);
    await assert.rejects(() => D.polacz('radio-latarni', 'one-jo-puso'), /zrośnięte/); const p = path.join(K, 'drzewo', 'drzewo-polaczenia.json'); await fs.writeFile(p, '{zepsuty'); await assert.rejects(() => D.polacz('app', 'story'), /Nic nie zmieniam/); assert.equal(await fs.readFile(p, 'utf8'), '{zepsuty');
});
test('węzeł gry: GDD, kamienie, historia z gita, wpisy, meldunek stada raz na zmianę i plik MD', async () => {
    const { D, K, T, git, prosby } = await katedra(); await D.wpis('teoquest', 'Pierwszy tester: Suweren.'); assert.match(await D.meldunek('teoquest'), /1 zmiana/); assert.match(await D.meldunek('teoquest'), /nic się nie zmieniło/); assert.equal(prosby.length, 1); assert.match(prosby[0].wiadomosci[0].content, /krąg pod postacią/);
    await fs.writeFile(path.join(T, 'n.txt'), 'x'); await git('add', 'n.txt'); await git('commit', '-qm', 'feat: nowa rzecz'); await D.meldunek('teoquest'); assert.ok(!prosby[1].wiadomosci[0].content.includes('krąg'), 'tylko nowe zmiany');
    await fs.writeFile(path.join(T, 'n.txt'), 'y'); await git('commit', '-qam', 'docs: 📜 GDD'); assert.match(await D.meldunek('teoquest'), /tylko zmiany w dokumentacji/); assert.equal(prosby.length, 2);
    const w = await D.wezel('teoquest'); assert.deepEqual(w.kamienie.map((k) => k.stan), ['gotowy', 'czeka']); assert.deepEqual(new Set(w.historia.map((h) => h.rodzaj)), new Set(['kod', 'wpis', 'stado'])); assert.equal(w.biegi[0].punkty, 100);
    const md = await fs.readFile(path.join(K, 'drzewo', 'wezly', 'teoquest.md'), 'utf8'); assert.match(md, /Suweren: Pierwszy tester/); assert.match(md, /## Kamienie milowe/);
    await D.usunWpis('teoquest', w.historia.find((h) => h.rodzaj === 'wpis').kiedy); assert.ok(!(await D.wezel('teoquest')).historia.some((h) => h.rodzaj === 'wpis')); await assert.rejects(() => D.meldunek('app'), /tylko w węzłach gier/);
});
test('padnięta pula i milcząca sonda nie psują Drzewa', async () => {
    const { D } = await katedra({ pula: async () => { throw new Error('wszystkie silniki padły'); }, sondy: { korzen: async () => ({ stan: 'dziala', tekst: 'Most działa' }), vork: async () => { throw new Error('nie wiem'); } } });
    await D.start(); await D.dzien(); const c = await D.cale(); assert.equal(c.korzen.stan, 'dziala'); assert.equal(c.pnie.flatMap((p) => p.galezie).find((g) => g.id === 'vork').stan, 'nie-wiadomo'); const s = c.polaczenia.find((x) => x.z === 'stado'); assert.equal(s.wynik.ok, false); assert.match(s.wynik.tekst, /padły/); assert.equal((await D.wezel('teoquest')).stadoPisze, false);
});
test('trasy HTTP i Straż: tylko maszyna', async () => {
    const { D } = await katedra(), app = express(); app.use(express.json()); zamontujTrasyDrzewa(app, D); const s = await new Promise((r) => { const x = app.listen(0, '127.0.0.1', () => r(x)); }), b = `http://127.0.0.1:${s.address().port}/api/drzewo`, j = async (u, o) => { const r = await fetch(b + u, o && { method: o.m ?? 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o.c ?? {}) }); return [r.status, await r.json()]; };
    try { assert.equal((await j(''))[1].pnie.length, 7); assert.equal((await j('/polaczenia', { c: { z: 'app', do: 'story' } }))[1].polaczenie.dziala, false); assert.equal((await j('/polaczenia'))[1].polaczenia.length, 1); assert.equal((await j('/polaczenia', { c: { z: 'app', do: 'story', polacz: false } }))[1].polaczenie, null); assert.equal((await j('/wezel/obcy'))[0], 404); assert.equal((await j('/wezel/app/wpis', { c: { tresc: 'x' } }))[0], 400); assert.equal((await j('/polaczenia', { c: {} }))[0], 404); } finally { s.close(); }
    const { SCIEZKI_TYLKO_LOKALNE } = await import('../services/StrazMostu.js'); assert.ok(SCIEZKI_TYLKO_LOKALNE.some((x) => '/api/drzewo'.startsWith(x)));
});
