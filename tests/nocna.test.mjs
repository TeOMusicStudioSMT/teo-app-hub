/** Nocna Zmiana: powtórzenia ×N i robota rund Projektu Stada (sondaż do końca pracy stada). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import * as NocnaZmiana from '../services/NocnaZmiana.js';
import { odciskPostepu } from '../services/NocnaZmiana.js';
import * as RealizacjaNocna from '../services/RealizacjaNocna.js';

/** Most na niby: /api/wiedza/buduj (albo błąd), runda projektu + sondaż „trwa" → „gotowe". */
async function mostNaNiby() {
    const wolania = [];
    let pada = false, sondaze = 0;
    const serwer = http.createServer((req, res) => {
        let cialo = '';
        req.on('data', (c) => { cialo += c; });
        req.on('end', () => {
            wolania.push({ metoda: req.method, sciezka: req.url, cialo: cialo ? JSON.parse(cialo) : null });
            res.setHeader('Content-Type', 'application/json');
            if (req.url === '/api/wiedza/buduj') {
                if (pada) { res.statusCode = 500; return res.end(JSON.stringify({ success: false, message: 'Ollama milczy' })); }
                return res.end(JSON.stringify({ success: true, plikow: 3 }));
            }
            if (req.url === '/api/stado/projekt/forge-ab12/runda') return res.end(JSON.stringify({ success: true, sondaz: '/api/stado/projekt/forge-ab12/sondaz' }));
            if (req.url === '/api/stado/projekt/forge-ab12/sondaz') return res.end(JSON.stringify(++sondaze < 2 ? { success: true, stan: 'trwa' } : { success: true, stan: 'gotowe', podsumowanie: 'Forge: runda 3/3, zgodność 9/10' }));
            res.statusCode = 404; res.end('{}');
        });
    });
    await new Promise((r) => serwer.listen(0, '127.0.0.1', r));
    NocnaZmiana.skonfiguruj({ katalogKatedry: fs.mkdtempSync(path.join(os.tmpdir(), 'nocna-')), portMostu: serwer.address().port, szynaZdarzen: null });
    return { wolania, serwer, psuj: () => { pada = true; } };
}

test('powtórzenia ×N: udany przebieg wraca do kolejki, po N — gotowe; błąd przerywa serię', async () => {
    const m = await mostNaNiby();
    try {
        await assert.rejects(NocnaZmiana.dodaj({ rodzaj: 'graf-wiedzy', powtorzenia: 0 }), /od 1 do 20/);
        await assert.rejects(NocnaZmiana.dodaj({ rodzaj: 'graf-wiedzy', powtorzenia: 21 }), /od 1 do 20/);
        const z = await NocnaZmiana.dodaj({ rodzaj: 'graf-wiedzy', powtorzenia: 3 });
        const stanZ = async () => (await NocnaZmiana.stanZmiany()).zadania.find((x) => x.id === z.id);
        await NocnaZmiana.uruchomTeraz(z.id);
        assert.deepEqual([(await stanZ()).stan, (await stanZ()).wykonane], ['czeka', 1]);
        await NocnaZmiana.uruchomTeraz(z.id);
        await NocnaZmiana.uruchomTeraz(z.id);
        assert.deepEqual([(await stanZ()).stan, (await stanZ()).wykonane], ['gotowe', 3]);
        const dziennik = (await NocnaZmiana.stanZmiany()).dziennik;
        assert.deepEqual(dziennik.slice(0, 3).map((w) => w.powtorzenie), ['3/3', '2/3', '1/3']);

        const z2 = await NocnaZmiana.dodaj({ rodzaj: 'graf-wiedzy', powtorzenia: 5 });
        m.psuj();
        await assert.rejects(NocnaZmiana.uruchomTeraz(z2.id), /Ollama milczy/);
        const po = (await NocnaZmiana.stanZmiany()).zadania.find((x) => x.id === z2.id);
        assert.deepEqual([po.stan, po.wykonane], ['blad', 1]);

        const stare = await NocnaZmiana.dodaj({ rodzaj: 'graf-wiedzy' });
        assert.equal(stare.powtorzenia, 1);
    } finally { m.serwer.close(); }
});

test('robota rund Projektu Stada: wymaga projektu, woła rundę i czeka na sondażu, aż stado skończy', async () => {
    const m = await mostNaNiby();
    try {
        await assert.rejects(NocnaZmiana.dodaj({ rodzaj: 'projekt-stada-rundy', parametry: {} }), /projekt stada/);
        const robota = (await NocnaZmiana.stanZmiany()).roboty.find((r) => r.rodzaj === 'projekt-stada-rundy');
        assert.deepEqual(robota.opisPol.map((o) => [o.nazwa, o.wybor ?? o.typ]), [['projektStada', 'projekt-stada'], ['rundy', 'liczba'], ['petla', 'liczba']]);
        const z = await NocnaZmiana.dodaj({ rodzaj: 'projekt-stada-rundy', parametry: { projektStada: 'forge-ab12', rundy: 2, petla: 1 } });
        // Sondaż co 30 s w prawdziwej nocy — tu skracamy czekanie podmianą setTimeout.
        const stary = globalThis.setTimeout;
        globalThis.setTimeout = (fn, ms, ...a) => stary(fn, ms === 30_000 ? 1 : ms, ...a);
        let wynik;
        try { wynik = await NocnaZmiana.uruchomTeraz(z.id); } finally { globalThis.setTimeout = stary; }
        assert.deepEqual(m.wolania[0], { metoda: 'POST', sciezka: '/api/stado/projekt/forge-ab12/runda', cialo: { projektStada: 'forge-ab12', rundy: 2, petla: 1 } });
        assert.equal(wynik.wynik.podsumowanie, 'Forge: runda 3/3, zgodność 9/10');
        assert.equal(m.wolania.filter((w) => w.sciezka.endsWith('/sondaz')).length, 2);
    } finally { m.serwer.close(); }
});

// ── 🖼️ Silnik obrazu sprawdzony na wejściu ──
// 2026-11-20: zlecenie z `silnikObrazu: "flux"` przeszło przez całą noc i dopiero kolejka mówiła,
// że takiego silnika nie ma — pięć razy, po jednym na odcinek. Rano 0/9 i 25 minut karty w błoto.

test('silnik obrazu: literówka pada od razu, nieznana lista nie blokuje nocy', async () => {
    let pytano = 0, oddawaj = true;
    const serwer = http.createServer((req, res) => {
        pytano += 1;
        res.setHeader('Content-Type', 'application/json');
        if (!oddawaj) { res.statusCode = 500; return res.end(JSON.stringify({ success: false, message: 'most śpi' })); }
        res.end(JSON.stringify({ success: true, silniki: [{ id: 'flux2-klein-4b', nazwa: 'FLUX.2 [klein] 4B' }, { id: 'wan22-klatka', nazwa: 'Wan 2.2' }] }));
    });
    await new Promise((r) => serwer.listen(0, r));
    const mostBase = `http://127.0.0.1:${serwer.address().port}`;
    try {
        RealizacjaNocna.skonfiguruj({ mostBase, katalogKatedry: fs.mkdtempSync(path.join(os.tmpdir(), 'nz-')) });

        const zly = await RealizacjaNocna.czegoNieZnamWSilniku('flux');
        assert.match(zly ?? '', /flux/, 'powód nazywa silnik, którego nie ma');
        assert.match(zly ?? '', /flux2-klein-4b/, 'i podaje, co Katedra naprawdę ma');

        assert.equal(await RealizacjaNocna.czegoNieZnamWSilniku('flux2-klein-4b'), null, 'znany silnik przechodzi');
        assert.equal(await RealizacjaNocna.czegoNieZnamWSilniku(''), null, 'bez wskazania most bierze swój domyślny');
        assert.equal(await RealizacjaNocna.czegoNieZnamWSilniku(null), null);

        const przed = pytano;
        oddawaj = false;
        assert.equal(await RealizacjaNocna.czegoNieZnamWSilniku('cokolwiek'), null, 'nie znam listy = nie blokuję nocy tym, czego nie wiem na pewno');
        assert.ok(pytano > przed, 'ale pytać próbowałem');
    } finally {
        await new Promise((r) => serwer.close(r));
    }
});

// ── ⏳ Czekanie na sondaż: liczy się RUCH, nie zegar ──
// 2026-11-21: Tablica Reżysera rysowała 9 odcinków po 2,19 h. Zmiana poddała się po 12 h i wpisała BŁĄD,
// a tablica kończyła wtedy piąty film. Panel pokazywał porażkę, na dysku leżało pięć filmów.

test('odcisk postępu: widzi ruch tam, gdzie on naprawdę jest', () => {
    const stoi = { stan: 'trwa', podsumowanie: null, biezacy: 'odc-1', etapy: [{ etap: 'KADR', stan: 'trwa', ujec: 7, bledow: 0 }] };
    assert.equal(odciskPostepu(stoi), odciskPostepu({ ...stoi }), 'ten sam sondaż = brak ruchu');
    assert.notEqual(odciskPostepu(stoi), odciskPostepu({ ...stoi, etapy: [{ etap: 'KADR', stan: 'trwa', ujec: 8, bledow: 0 }] }), 'jedno ujęcie więcej to już ruch');
    assert.notEqual(odciskPostepu(stoi), odciskPostepu({ ...stoi, biezacy: 'odc-2' }), 'następny odcinek to ruch');
    assert.notEqual(odciskPostepu(stoi), odciskPostepu({ ...stoi, odcinki: [{ numer: 1, stan: 'zrealizowany' }] }), 'odcinek zrealizowany to ruch');
    assert.notEqual(odciskPostepu(stoi), odciskPostepu({ ...stoi, podsumowanie: 'kadry: gotowy' }), 'zmiana podsumowania to ruch');
    assert.equal(odciskPostepu(null), '', 'brak odpowiedzi to nie jest postęp');
});

test('sondaż: robota, którą widać, czeka dłużej niż dawny sufit 12 h', async () => {
    // Tablica melduje „trwa" przez 1500 sondaży (ponad 12 h), ale za każdym razem przybywa ujęć.
    let ujec = 0;
    const serwer = http.createServer((req, res) => {
        res.setHeader('Content-Type', 'application/json');
        if (req.url === '/api/rezyser/tablica/zrealizuj') return res.end(JSON.stringify({ success: true, sondaz: '/api/realizacja-nocna/t1' }));
        ujec += 1;
        if (ujec <= 1500) return res.end(JSON.stringify({ success: true, stan: 'trwa', etapy: [{ etap: 'KADR', stan: 'trwa', ujec, bledow: 0 }] }));
        return res.end(JSON.stringify({ success: true, stan: 'gotowe', podsumowanie: '9/9 odcinków zrealizowanych' }));
    });
    await new Promise((r) => serwer.listen(0, r));
    const katalog = fs.mkdtempSync(path.join(os.tmpdir(), 'nz-sufit-'));
    const stary = globalThis.setTimeout;
    globalThis.setTimeout = (fn, ms, ...a) => stary(fn, ms === 30_000 ? 0 : ms, ...a);
    try {
        NocnaZmiana.skonfiguruj({ katalogKatedry: katalog, portMostu: serwer.address().port, comfy: 'http://127.0.0.1:1' });
        const z = await NocnaZmiana.dodaj({ rodzaj: 'tablica-rezysera', parametry: { serial: 'Proba' } });
        const w = await NocnaZmiana.uruchomTeraz(z.id);
        assert.equal(w.wynik?.stan ?? w.stan, 'gotowe', 'doczekaliśmy końca, choć minęło więcej niż 12 h sondaży');
        assert.ok(ujec > 12 * 60 * 2, `sondaży było ${ujec} — więcej niż dawny sufit`);
    } finally {
        globalThis.setTimeout = stary;
        await new Promise((r) => serwer.close(r));
    }
});

// ── 🔌 Zerwane połączenie z mostem ──
// 2026-11-23: w serialu „Fresh Tab" odcinki 1 i 2 przepadły na „fetch failed" w pierwszych minutach doby
// liczenia. Most stał, nic nie padło — po prostu jedno wywołanie nie doszło, a kosztowało cały odcinek.

test('most: urwane połączenie ponawiamy, a gdy nie wraca — oddajemy powód zamiast wyjątku', async () => {
    let prob = 0;
    const serwer = http.createServer((req, res) => {
        prob += 1;
        if (prob <= 2) { req.socket.destroy(); return; }   // dwa pierwsze wywołania urywają się jak u Suwerena
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ success: true, stan: 'gotowe' }));
    });
    await new Promise((r) => serwer.listen(0, r));
    const stary = globalThis.setTimeout;
    globalThis.setTimeout = (fn, ms, ...a) => stary(fn, ms >= 5_000 ? 0 : ms, ...a);
    try {
        RealizacjaNocna.skonfiguruj({ mostBase: `http://127.0.0.1:${serwer.address().port}`, katalogKatedry: fs.mkdtempSync(path.join(os.tmpdir(), 'nz-most-')) });
        const w = await RealizacjaNocna.most('/api/cokolwiek');
        assert.equal(w.ok, true, 'trzecie podejście doszło — odcinek nie przepada przez jedno zerwane połączenie');
        assert.equal(prob, 3);
        assert.equal(w.d.stan, 'gotowe');
    } finally {
        globalThis.setTimeout = stary;
        await new Promise((r) => serwer.close(r));
    }
});

test('most: gdy nie wraca wcale — { ok: false, zerwane: true } z powodem, bez wyjątku', async () => {
    const serwer = http.createServer((req) => req.socket.destroy());
    await new Promise((r) => serwer.listen(0, r));
    const stary = globalThis.setTimeout;
    globalThis.setTimeout = (fn, ms, ...a) => stary(fn, ms >= 5_000 ? 0 : ms, ...a);
    try {
        RealizacjaNocna.skonfiguruj({ mostBase: `http://127.0.0.1:${serwer.address().port}`, katalogKatedry: fs.mkdtempSync(path.join(os.tmpdir(), 'nz-most2-')) });
        const w = await RealizacjaNocna.most('/api/cokolwiek');
        assert.equal(w.ok, false);
        assert.equal(w.zerwane, true, 'miejsce wywołania ma czym odróżnić ciszę od odmowy');
        assert.match(w.d.message, /Most nie odpowiedział/);
    } finally {
        globalThis.setTimeout = stary;
        await new Promise((r) => serwer.close(r));
    }
});
