// 📖 Żywa Księga: Iskra Suwerena → stado (słowo Kronikarza + ilustracja FLUX), nagranie twarzy przez prawdziwy ffmpeg, trasy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import express from 'express';
import ffmpegPath from 'ffmpeg-static';
import { utworzZywaKsiege, zamontujTrasyZywejKsiegi, odczytajSlowo, oczyscRysunek, odczytajPrzeklad, SYSTEM_PRZEKLADU, zapasowyKadr } from '../services/ZywaKsiega.js';
import { SCIEZKI_TYLKO_LOKALNE, SCIEZKA_KSIEGI, czyDlaSparowanych } from '../services/StrazMostu.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ksiega-'));
const czekaj = async (f) => { for (let i = 0; i < 500 && !(await f()); i++) await new Promise((r) => setTimeout(r, 10)); };

function atrapy(kat, { slowo = 'SŁOWO: Twoje słowa niosą poranne światło. Stado czuje ten spokój.\nOBRAZ: a golden sunrise over a quiet sea with a glowing open book' } = {}) {
    const wolania = { chat: [], rysuj: [], przeklad: [] };
    const png = path.join(kat, 'comfy-out.png');
    execFileSync(ffmpegPath, ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=gold:s=64x64', '-frames:v', '1', png]);
    return {
        wolania,
        cfg: {
            katalog: kat, ffmpeg: ffmpegPath,
            modelDla: async (id) => `model-${id}`,
            // jak piszModelem mostu: { tekst, silnik } (2026-10-29: goły napis w atrapie ukrył, że Księga czytała obiekt jako tekst)
            chat: async (model, system, user) => {
                // 🌍 przekład to osobna rozmowa Kronikarza — liczona osobno, żeby testy słowa liczyły tylko słowo
                if (system === SYSTEM_PRZEKLADU) { wolania.przeklad.push({ model, user }); return { tekst: '=== TEKST ===\nI am. Today I flow lightly.\n=== SŁOWO ===\nYour words carry the morning light.', silnik: model }; }
                wolania.chat.push({ model, system, user }); return { tekst: typeof slowo === 'function' ? slowo(wolania.chat.length) : slowo, silnik: model }; },
            rysuj: async ({ prompt, prefiks }) => { wolania.rysuj.push({ prompt, prefiks }); return png; },
        },
    };
}

test('odczyt słowa stada i rysunku AniDoodle', () => {
    assert.deepEqual(odczytajSlowo('<think>x</think>**SŁOWO:** Ciepłe słowa\nna dwa wiersze.\nOBRAZ: a calm forest of light and stars'), { slowo: 'Ciepłe słowa na dwa wiersze.', obraz: 'a calm forest of light and stars', styl: null });
    assert.equal(odczytajSlowo('bez formatu'), null);
    // trzy linie BEZ etykiet — prawdziwa odpowiedź teogochi_yay z think:false (2026-10-31)
    assert.deepEqual(odczytajSlowo('Dziś poranek rozbrzmiał tak, jakby światło samo zagrało melodię. Niech ten blask towarzyszy nam cały dzień.\nAn ethereal glow emanates from abstract floating islands connected by luminous pathways.\ndreamGlaze'),
        { slowo: 'Dziś poranek rozbrzmiał tak, jakby światło samo zagrało melodię. Niech ten blask towarzyszy nam cały dzień.', obraz: 'An ethereal glow emanates from abstract floating islands connected by luminous pathways.', styl: 'dreamGlaze' });
    assert.equal(odczytajSlowo('Czuję blask tej porannej chwili i ciepło Twoich wspomnień.\nA glowing path leading towards floating islands under a soft sky.').obraz, 'A glowing path leading towards floating islands under a soft sky.');
    // dwie polskie linie bez opisu kadru — to nie ten format
    assert.equal(odczytajSlowo('Pierwsza linia po polsku jest tutaj.\nDruga linia też jest po polsku, ćma.'), null);
    // zapas: różne wpisy → różne kadry, ten sam wpis → ten sam
    assert.equal(zapasowyKadr('k-20261031-2f4dc1'), zapasowyKadr('k-20261031-2f4dc1'));
    assert.ok(new Set(['k-1', 'k-2', 'k-3', 'k-4', 'k-5', 'k-6'].map(zapasowyKadr)).size > 1);
    // na żywo 2026-10-29: etykieta po angielsku w tej samej linii wpadała do słowa
    assert.deepEqual(odczytajSlowo('SŁOWO: Wspólne ciepło koi duszę. Image: A gentle flow of light.'), { slowo: 'Wspólne ciepło koi duszę.', obraz: 'A gentle flow of light.', styl: null });
    assert.equal(odczytajSlowo('SŁOWO: Obraz świata jest jasny dla nas.').slowo, 'Obraz świata jest jasny dla nas.');
    assert.equal(odczytajSlowo('SŁOWO: Dosyć długie zdanie bez obrazu.').obraz, null);
    const r = oczyscRysunek({ klatki: [[{ kolor: '#aa0000', grubosc: 99, punkty: [[0.1, 0.1], [0.5, 0.5], [2, 2]] }, { punkty: [[0.3, 0.3]] }], [], [], []] });
    assert.deepEqual(r, { klatki: [[{ kolor: '#aa0000', grubosc: 20, punkty: [[0.1, 0.1], [0.5, 0.5]] }]] }, 'poza 0–1 i kreski z 1 punktu odpadają, ≤ 3 klatki');
    assert.throws(() => oczyscRysunek({ klatki: [[]] }), /pusty/);
});

test('Iskra → stado: Kronikarz pisze słowo i opis kadru, Paleta rysuje FLUX-em; pliki tylko z wpisu', async () => {
    const kat = tmp(); const a = atrapy(kat);
    const K = utworzZywaKsiege(a.cfg);
    await assert.rejects(K.dodaj({ tekst: '   ' }), /parę słów/);
    const w = await K.dodaj({ tekst: 'Jestem. Dziś płynę lekko.' });
    assert.match(w.id, /^k-\d{8}-[0-9a-f]{6}$/);
    await czekaj(async () => (await K.czytaj(w.id)).stado.every((s) => s.stan === 'gotowe' || s.stan === 'blad'));
    const g = await K.czytaj(w.id);
    assert.deepEqual(g.stado.map((s) => [s.rodzaj, s.kto, s.stan]), [['slowo', 'kronikarz', 'gotowe'], ['ilustracja', 'paleta', 'gotowe'], ['przeklad', 'kronikarz', 'gotowe']]);
    // 🌍 przekład: słowa Suwerena i odpowiedź Kronikarza idą do przekładu; świat dostaje je pod kluczem języka
    assert.match(a.wolania.przeklad[0].user, /Dziś płynę lekko[\s\S]*ODPOWIEDŹ KRONIKARZA:\nTwoje słowa niosą poranne światło/);
    assert.deepEqual(g.stado[2].tekst, 'I am. Today I flow lightly.');
    assert.equal((await K.publiczne())[0].przeklad.en.slowo, 'Your words carry the morning light.');
    assert.deepEqual(odczytajPrzeklad('=== TEKST ===\nOnly text'), { tekst: 'Only text', slowo: null });
    assert.equal(odczytajPrzeklad('bez znaczników'), null);
    assert.match(g.stado[0].tekst, /poranne światło/);
    assert.equal(a.wolania.chat[0].model, 'model-kronikarz');
    assert.match(a.wolania.chat[0].user, /Dziś płynę lekko/);
    assert.match(a.wolania.rysuj[0].prompt, /^a golden sunrise.*illuminated manuscript/);
    assert.equal(a.wolania.rysuj[0].prefiks, `katedra/zywa-ksiega/${w.id}`);
    assert.ok(fs.existsSync(await K.plik(w.id, 'ilustracja.png')));
    await assert.rejects(K.plik(w.id, 'wpis.json'), /Nie ma takiego pliku/);
    await assert.rejects(K.czytaj('../x'), /Nie ma takiego wpisu/);
});

test('zły format Kronikarza → jedna poprawka; FLUX padł → błąd z powodem, ↻ ponów rysuje ponownie', async () => {
    const kat = tmp();
    const a = atrapy(kat, { slowo: (n) => (n === 1 ? 'coś obok formatu' : 'SŁOWO: Druga próba trzyma format, dziękuję.\nOBRAZ: a lantern glowing in the misty garden') });
    let padnij = true;
    const rysuj = a.cfg.rysuj;
    a.cfg.rysuj = async (o) => { if (padnij) throw new Error('ComfyUI śpi'); return rysuj(o); };
    const K = utworzZywaKsiege(a.cfg);
    const w = await K.dodaj({ tekst: 'Mgła i latarnia.' });
    await czekaj(async () => (await K.czytaj(w.id)).stado[1].stan === 'blad');
    let g = await K.czytaj(w.id);
    assert.equal(a.wolania.chat.length, 2);
    assert.match(a.wolania.chat[1].user, /format był zły/);
    assert.equal(g.stado[0].stan, 'gotowe');
    assert.equal(g.stado[1].powod, 'ComfyUI śpi');
    padnij = false;
    await K.ponowStado(w.id);
    await czekaj(async () => (await K.czytaj(w.id)).stado[1].stan === 'gotowe');
    g = await K.czytaj(w.id);
    assert.equal(a.wolania.chat.length, 2, 'gotowe słowo nie liczy się drugi raz');
    assert.match(a.wolania.rysuj[0].prompt, /lantern/);
    await assert.rejects(K.ponowStado(w.id), /skończyło/);
});

test('ComfyUI dopiero wstaje → Paleta czeka i rysuje, zamiast od razu się poddać', async () => {
    const kat = tmp(); const a = atrapy(kat);
    let razy = 0; const rysuj = a.cfg.rysuj;
    a.cfg.rysuj = async (o) => { if (++razy < 3) throw new Error('ComfyUI właśnie wstaje (~30 s od startu). Spróbuj ponownie za chwilę.'); return rysuj(o); };
    const K = utworzZywaKsiege({ ...a.cfg, czekajComfyMs: 5 });
    const w = await K.dodaj({ tekst: 'Ranek z budzącym się ComfyUI.' });
    await czekaj(async () => (await K.czytaj(w.id)).stado[1].stan === 'gotowe');
    assert.equal(razy, 3);
});

test('🧽 wklejony wpis: znaczniki Markdown i LaTeX znikają, linie zostają; stary wpis świat dostaje czysty, plik nietknięty', async () => {
    const katalog = tmp(), K = utworzZywaKsiege(atrapy(katalog).cfg);
    const w = await K.dodaj({ tekst: '**Iskra** $\\rightarrow$ Słowo\r\nDruga linia\r\n\r\nNowy akapit' });
    assert.equal(w.tekst, 'Iskra → Słowo\nDruga linia\n\nNowy akapit');
    await czekaj(async () => (await K.czytaj(w.id)).stado.every((d) => d.stan === 'gotowe'));   // stado też zapisuje ten plik
    await K.ustaw(w.id, { tekst: '## Tytuł\n*cicho*' });
    const p = path.join(K.katalog, w.id, 'wpis.json'), stary = JSON.parse(fs.readFileSync(p, 'utf8'));
    assert.equal(stary.tekst, 'Tytuł\ncicho');
    stary.tekst = '**stary** wpis'; fs.writeFileSync(p, JSON.stringify(stary));
    assert.equal((await K.publiczne())[0].tekst, 'stary wpis');
    assert.equal(JSON.parse(fs.readFileSync(p, 'utf8')).tekst, '**stary** wpis');
});

test('✎ poprawka wpisu: same akapity zostawiają przekład, inne słowa zlecają nowy; słowo i obraz stada zostają', async () => {
    const kat = tmp(), a = atrapy(kat), K = utworzZywaKsiege(a.cfg), w = await K.dodaj({ tekst: 'Raz dwa. Trzy cztery.' }), gotowe = async () => (await K.czytaj(w.id)).stado.every((d) => d.stan === 'gotowe');
    await czekaj(gotowe); const przed = [a.wolania.chat.length, a.wolania.rysuj.length, a.wolania.przeklad.length];
    let x = await K.ustaw(w.id, { tekst: 'Raz dwa.\n\nTrzy cztery.' }); assert.equal(x.stado[2].stan, 'gotowe'); assert.equal(x.tekst, 'Raz dwa.\n\nTrzy cztery.');
    x = await K.ustaw(w.id, { tekst: 'Raz dwa.\n\nPięć.' }); assert.equal(x.stado[2].stan, 'czeka'); await czekaj(gotowe);
    assert.deepEqual([a.wolania.chat.length, a.wolania.rysuj.length, a.wolania.przeklad.length], [przed[0], przed[1], przed[2] + 1]); assert.equal((await K.ustaw(w.id, { publiczny: false })).publiczny, false);
});

test('🌍 wersja EN siedzi w oryginale: świat dostaje ją w `wersje`, kolejność przypinania obojętna, ponowne przypięcie jej nie gubi, odpięcie sprząta pliki', async () => {
    const kat = fs.mkdtempSync(path.join(os.tmpdir(), 'ksiega-wersje-')), zr = path.join(kat, 'z.mp4'); fs.writeFileSync(zr, 'F');
    const F = { 'mk-aaaaaaaa': { tytul: 'Pauza', jezyk: 'pl' }, 'mk-bbbbbbbb': { tytul: 'The Pause', jezyk: 'en', wersjaZ: 'mk-aaaaaaaa' } };
    const K = utworzZywaKsiege({ ...atrapy(kat).cfg, film: async (mk) => ({ sciezka: zr, sekundy: 9, ...F[mk] }) });
    for (const kolejnosc of [['mk-aaaaaaaa', 'mk-bbbbbbbb', 'mk-aaaaaaaa'], ['mk-bbbbbbbb', 'mk-aaaaaaaa']]) {
        const w = await K.dodaj({ tekst: 'Wpis z filmem.' });
        for (const mk of kolejnosc) await K.przypnijFilm(w.id, { manuskrypt: mk });
        const [f, ...reszta] = (await K.publiczne()).find((x) => x.id === w.id).filmy;
        assert.equal(reszta.length, 0); assert.equal(f.tytul, 'Pauza'); assert.equal(f.wersje.en.tytul, 'The Pause'); assert.match(f.wersje.en.url, /film-bbbbbbbb\.mp4/);
        assert.ok(fs.existsSync(await K.plikPubliczny(w.id, 'film-bbbbbbbb.mp4')));
        await K.odepnijFilm(w.id, 'mk-bbbbbbbb'); assert.deepEqual((await K.publiczne()).find((x) => x.id === w.id).filmy[0].wersje, {}); await assert.rejects(K.plik(w.id, 'film-bbbbbbbb.mp4'));
        await K.przypnijFilm(w.id, { manuskrypt: 'mk-bbbbbbbb' }); const p = await K.plik(w.id, 'film-bbbbbbbb.mp4');
        await K.odepnijFilm(w.id, 'mk-aaaaaaaa'); assert.deepEqual((await K.czytaj(w.id)).filmy, []); assert.ok(!fs.existsSync(p));
    }
});

test('📎 film Mini-Opowieści przypięty do wpisu: kopia, publicznie tylko z wpisu 🌍, odpięcie zostawia oryginał; Straż zna tylko taką nazwę', async () => {
    const kat = tmp(), zrodlo = path.join(kat, 'montaz.mp4'); fs.writeFileSync(zrodlo, 'FILM-1');
    const prawdziwy = path.join(kat, 'p.mp4'); execFileSync(ffmpegPath, ['-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=s=160x90:d=3', '-pix_fmt', 'yuv420p', prawdziwy]);
    const K = utworzZywaKsiege({ ...atrapy(kat).cfg, film: async (mk) => ({ sciezka: { 'mk-8df02268': zrodlo, 'mk-0000beef': prawdziwy }[mk] ?? null, tytul: 'Złota Pauza', jezyk: 'pl', sekundy: 81 }) }), w = await K.dodaj({ tekst: 'Wpis z filmem.' });
    await assert.rejects(K.przypnijFilm(w.id, { manuskrypt: '../x' }), /który film/); await assert.rejects(K.przypnijFilm(w.id, { manuskrypt: 'mk-00000000' }), /nie jest gotowy/);
    await K.przypnijFilm(w.id, { manuskrypt: 'mk-8df02268' }); fs.writeFileSync(zrodlo, 'FILM-2');
    const [p] = await K.publiczne(); assert.equal(p.filmy.length, 1); assert.match(p.filmy[0].url, /\/film-8df02268\.mp4\?v=/); assert.equal(fs.readFileSync(await K.plikPubliczny(w.id, 'film-8df02268.mp4'), 'utf8'), 'FILM-1');
    await K.przypnijFilm(w.id, { manuskrypt: 'mk-8df02268' }); assert.equal((await K.czytaj(w.id)).filmy.length, 1); assert.equal(fs.readFileSync(await K.plik(w.id, 'film-8df02268.mp4'), 'utf8'), 'FILM-2');
    assert.ok(SCIEZKA_KSIEGI.test(`/wizytowka/ksiega/${w.id}/film-8df02268.mp4`)); assert.ok(!SCIEZKA_KSIEGI.test(`/wizytowka/ksiega/${w.id}/film-..%2Fwpis.mp4`)); assert.ok(!SCIEZKA_KSIEGI.test(`/wizytowka/ksiega/${w.id}/wpis.json`));
    await K.przypnijFilm(w.id, { manuskrypt: 'mk-0000beef' }); const f2 = (await K.publiczne())[0].filmy; assert.equal(f2[0].okladka, null); assert.match(f2[1].okladka, /film-0000beef\.jpg/); assert.ok(fs.statSync(await K.plikPubliczny(w.id, 'film-0000beef.jpg')).size > 500); await K.odepnijFilm(w.id, 'mk-0000beef');
    await K.ustaw(w.id, { publiczny: false }); await assert.rejects(K.plikPubliczny(w.id, 'film-8df02268.mp4'));
    await K.odepnijFilm(w.id, 'mk-8df02268'); assert.deepEqual((await K.czytaj(w.id)).filmy, []); assert.ok(fs.existsSync(zrodlo)); await assert.rejects(K.plik(w.id, 'film-8df02268.mp4'));
});

test('duch po restarcie: „robi” bez pracy → błąd z powodem', async () => {
    const kat = tmp(); const a = atrapy(kat);
    a.cfg.chat = () => new Promise(() => {});   // wisi jak model przy restarcie
    const K1 = utworzZywaKsiege(a.cfg);
    const w = await K1.dodaj({ tekst: 'Zaraz restart.' });
    await czekaj(async () => (await K1.czytaj(w.id)).stado[0].stan === 'robi');
    const K2 = utworzZywaKsiege({ ...a.cfg, chat: undefined });
    await K2.sprzatnijDuchy();
    assert.match((await K2.czytaj(w.id)).stado[0].powod, /restartem/);
});

test('trasy: nagranie twarzy (prawdziwy webm → mp4), rysunek, publiczny, usunięcie do kosza; Straż = tylko maszyna', async () => {
    assert.ok(SCIEZKI_TYLKO_LOKALNE.includes('/api/zywa-ksiega'));
    const kat = tmp(); const a = atrapy(kat);
    const K = utworzZywaKsiege(a.cfg);
    const app = express(); app.use(express.json({ limit: '2mb' }));
    zamontujTrasyZywejKsiegi(app, K, { raw: express.raw });
    const srv = app.listen(0); const url = `http://127.0.0.1:${srv.address().port}`;
    try {
        const j = async (p, init) => { const r = await fetch(url + p, init); return { s: r.status, d: await r.json().catch(() => null), r }; };
        const nowy = await j('/api/zywa-ksiega', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tekst: 'Twarz przy stole.' }) });
        const id = nowy.d.wpis.id;
        const webm = path.join(kat, 'twarz.webm');
        execFileSync(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=320x240:r=30:d=2', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=2', '-c:v', 'libvpx', '-b:v', '400k', '-c:a', 'libopus', '-shortest', webm]);
        const nag = await j(`/api/zywa-ksiega/${id}/nagranie`, { method: 'POST', headers: { 'Content-Type': 'video/webm' }, body: fs.readFileSync(webm) });
        assert.equal(nag.s, 200, JSON.stringify(nag.d));
        assert.equal(nag.d.wpis.nagranie.plik, 'nagranie.mp4');
        const mp4 = await fetch(`${url}/api/zywa-ksiega/${id}/plik/nagranie.mp4`);
        assert.equal(mp4.status, 200);
        assert.ok((await mp4.arrayBuffer()).byteLength > 5000);
        const rys = await j(`/api/zywa-ksiega/${id}/rysunek`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tytul: 'Słońce', rysunek: { klatki: [[{ kolor: '#c9a24a', grubosc: 3, punkty: [[0.2, 0.2], [0.8, 0.8]] }]] } }) });
        assert.equal(rys.d.wpis.rysunki[0].kto, 'suweren');
        assert.equal((await j(`/api/zywa-ksiega/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ publiczny: false }) })).d.wpis.publiczny, false);
        assert.equal((await j(`/api/zywa-ksiega/${id}/plik/wpis.json`)).s, 404);
        await czekaj(async () => !K.stan().pracuje);
        assert.equal((await j(`/api/zywa-ksiega/${id}`, { method: 'DELETE' })).s, 200);
        assert.equal((await j('/api/zywa-ksiega')).d.wpisy.length, 0);
        assert.equal(fs.readdirSync(path.join(kat, 'zywa-ksiega', '_kosz')).length, 1, 'usunięte leży w koszu');
    } finally { srv.close(); }
});

test('🌍 dla świata: tylko wpisy publiczne i gotowe dodatki; plik prywatnego = 404; Straż wpuszcza tylko odczyt', async () => {
    const { czyWizytowka } = await import('../services/StrazMostu.js');
    const kat = tmp(); const a = atrapy(kat);
    const K = utworzZywaKsiege(a.cfg);
    const jawny = await K.dodaj({ tekst: 'Dla świata.' });
    const tajny = await K.dodaj({ tekst: 'Tylko dla mnie.', publiczny: false });
    await czekaj(async () => (await K.lista()).every((w) => w.stado.every((s) => s.stan === 'gotowe')));
    const app = express(); zamontujTrasyZywejKsiegi(app, K, { raw: express.raw });
    const srv = app.listen(0); const url = `http://127.0.0.1:${srv.address().port}`;
    try {
        const d = await (await fetch(`${url}/wizytowka/ksiega`)).json();
        assert.deepEqual(d.wpisy.map((w) => w.tekst), ['Dla świata.']);
        assert.match(d.wpisy[0].slowo.tekst, /poranne światło/);
        assert.equal(JSON.stringify(d).includes('model-'), false, 'bez nazw modeli i ścieżek z dysku');
        assert.equal((await fetch(url + d.wpisy[0].ilustracja.url)).status, 200);
        assert.equal((await fetch(`${url}/wizytowka/ksiega/${tajny.id}/ilustracja.png`)).status, 404);
        assert.equal((await fetch(`${url}/wizytowka/ksiega/${jawny.id}/wpis.json`)).status, 404);
    } finally { srv.close(); }
    const req = (method, p) => ({ method, path: p });
    assert.ok(czyWizytowka(req('GET', '/wizytowka/ksiega')));
    assert.ok(czyWizytowka(req('GET', `/wizytowka/ksiega/${jawny.id}/nagranie.mp4`)));
    assert.ok(!czyWizytowka(req('POST', '/wizytowka/ksiega')));
    assert.ok(!czyWizytowka(req('GET', `/wizytowka/ksiega/${jawny.id}/wpis.json`)));
    assert.ok(!czyWizytowka(req('GET', '/api/zywa-ksiega')));
});

test('zdjęcie we wpisie: obraz → JPEG ≤ 2048 px bez metadanych, trasa HTTP, publicznie tylko z wpisu „dla świata”', async () => {
    const kat = tmp(); const a = atrapy(kat);
    const K = utworzZywaKsiege(a.cfg);
    const app = express(); app.use(express.json()); zamontujTrasyZywejKsiegi(app, K, { raw: express.raw });
    const srv = app.listen(0); const url = `http://127.0.0.1:${srv.address().port}`;
    try {
        const w = await K.dodaj({ tekst: 'Moje zdjęcie z facjatą.' });
        const we = path.join(kat, 'duze.png');
        execFileSync(ffmpegPath, ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=teal:s=3000x1500', '-frames:v', '1', '-metadata', 'comment=GPS 52.1 4.3', we]);
        const r = await fetch(`${url}/api/zywa-ksiega/${w.id}/zdjecie`, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: fs.readFileSync(we) });
        const j = await r.json();
        assert.equal(j.success, true, j.message);
        assert.equal(j.wpis.zdjecie.plik, 'zdjecie.jpg');
        const jpg = path.join(kat, 'zywa-ksiega', w.id, 'zdjecie.jpg');
        const info = (() => { try { execFileSync(ffmpegPath, ['-hide_banner', '-i', jpg]); } catch (e) { return String(e.stderr); } })();
        assert.match(info, /mjpeg.*2048x1024/);
        assert.doesNotMatch(info, /GPS/);
        assert.equal(fs.existsSync(path.join(kat, 'zywa-ksiega', w.id, 'praca')), false);
        const zle = await fetch(`${url}/api/zywa-ksiega/${w.id}/zdjecie`, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: Buffer.from('to nie obraz') });
        assert.equal(zle.status, 400);
        assert.equal((await K.czytaj(w.id)).zdjecie.plik, 'zdjecie.jpg');   // stare zostaje
        const pub = await (await fetch(`${url}/wizytowka/ksiega`)).json();
        assert.ok(pub.wpisy[0].zdjecie.url.startsWith(`/wizytowka/ksiega/${w.id}/zdjecie.jpg?v=`), pub.wpisy[0].zdjecie.url);
        assert.equal((await fetch(`${url}/wizytowka/ksiega/${w.id}/zdjecie.jpg`)).status, 200);
        await K.ustaw(w.id, { publiczny: false });
        assert.equal((await fetch(`${url}/wizytowka/ksiega/${w.id}/zdjecie.jpg`)).status, 404);
        assert.equal((await (await fetch(`${url}/api/zywa-ksiega/${w.id}/zdjecie`, { method: 'DELETE' })).json()).wpis.zdjecie, null);
        assert.equal(fs.existsSync(jpg), false);
    } finally { srv.close(); }
});

test('📱 StoL: Straż wpuszcza trasy Księgi dla sparowanych, trasa żąda tokenu (przed ciałem), wpisu z telefonu nie usunie', async () => {
    assert.equal(czyDlaSparowanych('/api/zywa-ksiega'), true);
    assert.equal(czyDlaSparowanych('/api/zywa-ksiega/k-20261029-087b8c/zdjecie'), true);
    assert.equal(czyDlaSparowanych('/api/zywa-ksiega/k-20261029-087b8c/plik/ilustracja.png'), true);
    assert.equal(czyDlaSparowanych('/api/zywa-ksiega/k-20261029-087b8c/plik/wpis.json'), false);
    assert.equal(czyDlaSparowanych('/api/zywa-ksiega/../stado.json'), false);
    assert.equal(czyDlaSparowanych('/api/stado/projekt/nowy'), true);

    const kat = tmp(); const a = atrapy(kat);
    const K = utworzZywaKsiege(a.cfg);
    const app = express(); app.use(express.json());
    app.use((req, _res, next) => { req.lokalny = req.get('x-test-zdalny') !== '1'; next(); });
    const dostep = async (req, res) => {
        if (req.lokalny && req.get('X-Stado-Token') === undefined) return true;
        if (req.get('X-Stado-Token') === 'dobry') return true;
        res.status(401).json({ success: false, message: 'Brak sparowania.' }); return false;
    };
    zamontujTrasyZywejKsiegi(app, K, { raw: express.raw, dostep });
    const srv = app.listen(0); const url = `http://127.0.0.1:${srv.address().port}`;
    try {
        const tel = { 'x-test-zdalny': '1', 'X-Stado-Token': 'dobry' };
        assert.equal((await fetch(`${url}/api/zywa-ksiega`, { headers: { 'x-test-zdalny': '1' } })).status, 401);
        const nowy = await (await fetch(`${url}/api/zywa-ksiega`, { method: 'POST', headers: { ...tel, 'Content-Type': 'application/json' }, body: JSON.stringify({ tekst: 'Iskra z telefonu.' }) })).json();
        assert.equal(nowy.success, true);
        const bez = await fetch(`${url}/api/zywa-ksiega/${nowy.wpis.id}/zdjecie`, { method: 'POST', headers: { 'x-test-zdalny': '1', 'Content-Type': 'image/png' }, body: Buffer.alloc(1000) });
        assert.equal(bez.status, 401);
        const usun = await fetch(`${url}/api/zywa-ksiega/${nowy.wpis.id}`, { method: 'DELETE', headers: tel });
        assert.equal(usun.status, 403);
        assert.equal((await fetch(`${url}/api/zywa-ksiega/${nowy.wpis.id}`, { method: 'PUT', headers: { ...tel, 'Content-Type': 'application/json' }, body: JSON.stringify({ publiczny: false }) })).status, 200);
        assert.equal((await fetch(`${url}/api/zywa-ksiega/${nowy.wpis.id}`, { method: 'DELETE' })).status, 200);   // przy maszynie wolno
    } finally { srv.close(); }
});

test('Kronikarz padł (karta zajęta) → kadr zastępczy; ↻ ponów daje słowo → Paleta rysuje od nowa z opisu, przekład dostaje słowo', async () => {
    const kat = tmp();
    let padnij = true;
    const a = atrapy(kat);
    const chat = a.cfg.chat;
    a.cfg.chat = async (m, s, u) => { if (padnij && s !== SYSTEM_PRZEKLADU) throw new Error('fetch failed'); return chat(m, s, u); };
    const K = utworzZywaKsiege(a.cfg);
    const w = await K.dodaj({ tekst: 'Galareta pojednania i kod LIBE.' });
    await czekaj(async () => (await K.czytaj(w.id)).stado.every((s) => s.stan !== 'czeka' && s.stan !== 'robi'));
    let g = await K.czytaj(w.id);
    assert.equal(g.stado[0].stan, 'blad');
    assert.equal(g.stado[1].stan, 'gotowe'); assert.equal(g.stado[1].zapasowa, true, 'kadr zastępczy jest oznaczony');
    padnij = false;
    await K.ponowStado(w.id);
    await czekaj(async () => { const x = await K.czytaj(w.id); return x.stado[0].stan === 'gotowe' && x.stado[1].stan === 'gotowe' && x.stado[2].stan === 'gotowe' && a.wolania.rysuj.length === 2; });
    g = await K.czytaj(w.id);
    assert.match(a.wolania.rysuj[1].prompt, /golden sunrise/, 'drugi kadr z opisu Kronikarza');
    assert.equal(g.stado[1].zapasowa, false);
    assert.ok(g.stado[2].slowo, 'przekład ma teraz słowo Kronikarza');
});
