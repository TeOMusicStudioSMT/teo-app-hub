/**
 * 🎬 Eskapady — Studio Eskapad AI, Etap R1 (Suweren 2026-12-16): bieg Towarzysza AI w JEDNYM pokoju RooM Companion
 * = jeden odcinek. Gra (sparowana z Katedrą) nagrywa canvas (MediaRecorder, .webm) i zapisuje `events.json`
 * (znaczniki czasu: myśli, ruchy, wyniki, model). Tu paczka ląduje w kolejce:
 *
 *   _OtakOs_Wymiar/eskapady/<etap>/<id>/   (📁 etap = ETAPY_ESKAPADY; dawne odcinki w korzeniu są czytane i przenoszone)
 *     paczka.json   — stan i metadane (pokój, model, ciało, długość, pliki, kolejka dalszych etapów)
 *     nagranie.webm — obraz biegu (bez dźwięku: komentarz dokłada Zebra Studio w R2)
 *     events.json   — scenariusz dla komentarza (R2) i auto-montażu (R2/R3)
 *
 * Kolejka `paczka.kolejka`: zebra / montaz / impresariat = 'czeka'. R1 tylko KŁADZIE paczkę — niczego nie
 * komentuje, nie montuje ani nie publikuje (to R2 i R3). Trasy są tylko przy maszynie (StrazMostu,
 * SCIEZKI_TYLKO_LOKALNE '/api/eskapady'): nagranie biegu nie przychodzi z tunelu.
 *
 * 📁 Podkatalogi etapów (Suweren 2026-12-19: „projekty w tym katalogu migrowały do podkatalogów w zależności od etapu
 * produkcji jak i publikacji na YT i teostory.studio”): KATALOG odcinka mówi, gdzie jest w produkcji. Tu tylko
 * znajdujemy odcinek, gdziekolwiek leży (`dir`), i przenosimy go (`przenies`) w tej samej kolejce co zmiany paczki.
 * O etapie decyduje EskapadyZebra (`etapEskapady` — zna stan publikacji z Izby). Nowy odcinek ląduje w `01-nagrywane`.
 * Ścieżki do odcinka nikt nie zapisuje (paczka trzyma nazwy plików, filmy montażu leżą w katalogu montaży), więc
 * przeniesienie niczego nie zrywa. Windows nie przeniesie katalogu z otwartym plikiem — wtedy zostaje na następny raz.
 */
import path from 'node:path';
import fsSync, { promises as fs, createWriteStream } from 'node:fs';
import { randomBytes } from 'node:crypto';

export const ID_ESKAPADY = /^esk-[0-9]{8}-[0-9]{6}-[a-z0-9-]{1,48}-[a-f0-9]{6}$/;
const SLOWO = /^[a-z0-9][a-z0-9-]{0,47}$/;
export const MAX_NAGRANIA_MB = 600;
export const MAX_ZDARZEN = 5000;
const TYPY_ZDARZEN = new Set(['start', 'mysli', 'ruch', 'wynik', 'pauza', 'wznowienie', 'odkrycie', 'koniec', 'wyjscie', 'stop', 'notatka']);

/** 📁 Etapy = podkatalogi `eskapady/` w kolejności produkcji. */
export const ETAPY_ESKAPADY = [
    { katalog: '00-porzucone', nazwa: '✕ Porzucone' },
    { katalog: '01-nagrywane', nazwa: '⏺ Nagrywane' },
    { katalog: '02-surowe', nazwa: '🎞️ Surowe — czekają na komentarz' },
    { katalog: '03-zmontowane', nazwa: '🦓 Skomentowane i zmontowane (Short)' },
    { katalog: '04-pelne', nazwa: '🎬 Pełne nagranie gotowe' },
    { katalog: '05-izba', nazwa: '📥 W drodze na YouTube (Izba, wysyłka)' },
    { katalog: '06-youtube', nazwa: '📺 Na YouTube' },
    { katalog: '07-teostory', nazwa: '🎟️ Na teostory.studio' },
];
const KATALOGI_ETAPOW = new Set(ETAPY_ESKAPADY.map((e) => e.katalog));
const NOWY = '01-nagrywane';

const tekst = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Czyści events.json od gry — czyste (test). Zła struktura = wyjątek z powodem. */
/** 🧮 Tokeny z gry (przy ruchu i w wyniku): tylko liczby całkowite ≥ 0 w rozsądnej granicy — inaczej brak. */
export function tokenyZapisu(z) {
    if (!z || typeof z !== 'object') return null;
    const n = (x) => (Number.isInteger(x) && x >= 0 && x <= 1e9 ? x : null);
    const we = n(z.wejscie), wy = n(z.wyjscie);
    if (we === null || wy === null) return null;
    return { wejscie: we, wyjscie: wy, ...(n(z.zapytania) !== null ? { zapytania: n(z.zapytania) } : {}) };
}

export function oczyscZdarzenia(w) {
    if (!w || typeof w !== 'object') throw new Error('events.json: oczekuję obiektu.');
    if (w.wersja !== 1) throw new Error('events.json: nieznana wersja (oczekuję 1).');
    if (!Array.isArray(w.zdarzenia)) throw new Error('events.json: brak listy „zdarzenia”.');
    if (w.zdarzenia.length > MAX_ZDARZEN) throw new Error(`events.json: najwyżej ${MAX_ZDARZEN} zdarzeń.`);
    const zdarzenia = [];
    let poprzedni = 0;
    for (const z of w.zdarzenia) {
        if (!z || typeof z !== 'object' || !TYPY_ZDARZEN.has(z.typ)) throw new Error(`events.json: nieznany typ zdarzenia „${String(z?.typ).slice(0, 20)}”.`);
        const t = Number(z.t);
        if (!Number.isFinite(t) || t < 0 || t > 6 * 3600_000) throw new Error('events.json: czas zdarzenia „t” w ms od startu (0–6 h).');
        if (t + 1 < poprzedni) throw new Error('events.json: zdarzenia nie po kolei w czasie.');
        poprzedni = t;
        const c = { t: Math.round(t), typ: z.typ };
        for (const [k, max] of [['mysl', 500], ['ruch', 200], ['tekst', 500], ['cel', 80], ['powod', 300]]) if (typeof z[k] === 'string' && z[k]) c[k] = tekst(z[k], max);
        if (Number.isInteger(z.krok) && z.krok >= 0) c.krok = z.krok;
        if (typeof z.ok === 'boolean') c.ok = z.ok;
        if (typeof z.postep === 'boolean') c.postep = z.postep;
        const zu = tokenyZapisu(z.zuzycie);
        if (zu) c.zuzycie = zu;
        zdarzenia.push(c);
    }
    const g = w.bieg ?? {};
    const bieg = {
        swiat: SLOWO.test(g.swiat ?? '') ? g.swiat : '', pokoj: SLOWO.test(g.pokoj ?? '') ? g.pokoj : '',
        nazwaPokoju: tekst(g.nazwaPokoju, 120), silnik: tekst(g.silnik, 40), model: tekst(g.model, 120), cialo: tekst(g.cialo, 40),
        jezyk: g.jezyk === 'en' ? 'en' : 'pl', start: tekst(g.start, 40),
    };
    const wynik = w.wynik && typeof w.wynik === 'object' ? {
        powod: ['koniec', 'wyjscie', 'stop', 'limit'].includes(w.wynik.powod) ? w.wynik.powod : 'stop',
        kroki: Number.isInteger(w.wynik.kroki) ? w.wynik.kroki : 0, odkrycia: Number.isInteger(w.wynik.odkrycia) ? w.wynik.odkrycia : 0,
        dlugoscMs: Number.isFinite(w.wynik.dlugoscMs) ? Math.round(w.wynik.dlugoscMs) : poprzedni, opis: tekst(w.wynik.opis, 300),
        ...(tokenyZapisu(w.wynik.zuzycie) ? { zuzycie: tokenyZapisu(w.wynik.zuzycie) } : {}),
    } : null;
    return { wersja: 1, bieg, zdarzenia, wynik };
}

/** Odcinek bez nagrania po tylu ms = karta zamknięta / strona przeładowana w trakcie: nagranie żyło tylko w przeglądarce. */
export const PORZUCONA_PO_MS = 6 * 60 * 60 * 1000;

export function utworzEskapady({ katalog, teraz = () => new Date(), szyna = null }) {
    const KAT = path.join(katalog, 'eskapady');
    /** id → podkatalog etapu ('' = dawny korzeń). Pamięć tylko przyspiesza: gdy katalogu tam nie ma, szukamy od nowa. */
    const polozenie = new Map();
    const szukaj = (id) => {
        for (const k of ['', ...KATALOGI_ETAPOW]) if (fsSync.existsSync(path.join(KAT, k, id, 'paczka.json'))) { polozenie.set(id, k); return k; }
        return null;
    };
    const dir = (id) => {
        if (!ID_ESKAPADY.test(String(id))) throw new Error('Złe id eskapady.');
        const k = polozenie.has(id) && fsSync.existsSync(path.join(KAT, polozenie.get(id), id)) ? polozenie.get(id) : szukaj(id);
        return path.join(KAT, k ?? NOWY, id);
    };
    const folder = (id) => { dir(id); return polozenie.get(id) ?? null; };
    const surowa = async (id) => { try { return { ...JSON.parse(await fs.readFile(path.join(dir(id), 'paczka.json'), 'utf8')), folder: folder(id) }; } catch (e) { if (e.message === 'Złe id eskapady.') throw e; throw new Error(`Nie ma eskapady ${id}.`); } };
    /** Odczyt z prawdą o duchach: „nagrywa” bez nagrania dłużej niż odcinek może trwać → porzucona (zapisane, z powodem). */
    const czytaj = async (id) => {
        const p = await surowa(id);
        if (p.stan === 'nagrywa' && !p.pliki?.nagranie && teraz() - new Date(p.utworzono) > PORZUCONA_PO_MS) {
            p.stan = 'porzucona';
            p.powod = 'Nagranie nie dotarło do Mostu (karta zamknięta albo strona przeładowana w trakcie odcinka) — nagranie było tylko w przeglądarce.';
            await zapisz(p);
        }
        return p;
    };
    const zapisz = async (p) => {
        const plik = path.join(dir(p.id), 'paczka.json');
        const { folder: _f, ...naDysk } = p;   // 📁 położenie wynika z katalogu, nie z paczki
        await fs.writeFile(`${plik}.tmp`, JSON.stringify(naDysk, null, 2)); await fs.rename(`${plik}.tmp`, plik);
        p.folder = folder(p.id);
        return p;
    };
    let kolejkaZmian = Promise.resolve();
    const wiesc = (tresc) => szyna?.nadaj?.({ agent: 'impresario', rodzaj: 'praca', tresc })?.catch?.(() => {});
    /** Gotowa = jest i nagranie, i scenariusz. */
    const domknij = async (p) => {
        if (p.pliki.nagranie && p.pliki.zdarzenia && p.stan !== 'gotowa') {
            p.stan = 'gotowa'; p.gotowa = teraz().toISOString();
            await wiesc(`🎬 Eskapada gotowa: ${p.nazwaPokoju || p.pokoj} (${p.model || p.silnik}) — czeka na komentarz Zebra Studio i montaż.`);
        }
        return zapisz(p);
    };

    return {
        katalog: KAT,
        async zaloz(o = {}) {
            const d = teraz();
            const pokoj = SLOWO.test(o.pokoj ?? '') ? o.pokoj : 'pokoj';
            const stempel = d.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
            const id = `esk-${stempel}-${pokoj.slice(0, 48)}-${randomBytes(3).toString('hex')}`;
            await fs.mkdir(path.join(KAT, NOWY, id), { recursive: true });
            polozenie.set(id, NOWY);
            const p = {
                id, stan: 'nagrywa', utworzono: d.toISOString(),
                swiat: SLOWO.test(o.swiat ?? '') ? o.swiat : '', pokoj, nazwaPokoju: tekst(o.nazwaPokoju, 120),
                silnik: tekst(o.silnik, 40), model: tekst(o.model, 120), cialo: tekst(o.cialo, 40), jezyk: o.jezyk === 'en' ? 'en' : 'pl',
                pliki: {}, kolejka: { zebra: 'czeka', montaz: 'czeka', impresariat: 'czeka' },
            };
            return zapisz(p);
        },
        /** Strumień .webm (req) → nagranie.webm; nadmiar ponad limit = przerwane i usunięte. */
        async nagranie(id, strumien, { typ = '', maxMb = MAX_NAGRANIA_MB } = {}) {
            if (!/^video\/webm\b/i.test(typ)) throw new Error('Nagranie: oczekuję video/webm.');
            const p = await czytaj(id);
            if (p.stan === 'porzucona') throw new Error('Eskapada porzucona — załóż nowy odcinek.');
            const cel = path.join(dir(id), 'nagranie.webm'), tmp = `${cel}.tmp`;
            const max = maxMb * 1024 * 1024;
            let bajty = 0;
            await new Promise((ok, zle) => {
                const wy = createWriteStream(tmp);
                const przerwij = (e) => { strumien.unpipe?.(wy); wy.destroy(); zle(e); };
                strumien.on('data', (k) => { bajty += k.length; if (bajty > max) przerwij(new Error(`Nagranie większe niż ${maxMb} MB.`)); });
                strumien.on('error', przerwij);
                strumien.on('aborted', () => przerwij(new Error('Wysyłanie nagrania przerwane.')));
                wy.on('error', zle);
                wy.on('finish', ok);
                strumien.pipe(wy);
            }).catch(async (e) => { await fs.rm(tmp, { force: true }); throw e; });
            if (bajty < 1024) { await fs.rm(tmp, { force: true }); throw new Error('Nagranie puste (mniej niż 1 KB).'); }
            await fs.rename(tmp, cel);
            p.pliki.nagranie = { plik: 'nagranie.webm', bajty, typ: typ.slice(0, 80) };
            return domknij(p);
        },
        async zdarzenia(id, json) {
            const p = await czytaj(id);
            const z = oczyscZdarzenia(json);
            await fs.writeFile(path.join(dir(id), 'events.json'), JSON.stringify(z, null, 2));
            p.pliki.zdarzenia = { plik: 'events.json', liczba: z.zdarzenia.length };
            if (z.wynik) p.wynik = z.wynik;
            if (z.bieg.model && !p.model) p.model = z.bieg.model;
            return domknij(p);
        },
        paczka: czytaj,
        /** Ścieżka pliku odcinka (tylko znane nazwy) — dla Zebra Studio i montażu. */
        plik(id, nazwa) {
            if (!['nagranie.webm', 'events.json', 'praca'].includes(nazwa)) throw new Error('Nieznany plik eskapady.');
            return path.join(dir(id), nazwa);
        },
        /** Zmiana paczki po kolei (jedna naraz w procesie): `fn(p)` zmienia obiekt, wynik zapisany atomowo. */
        zmien(id, fn) {
            const zrob = async () => { const p = await czytaj(id); await fn(p); return zapisz(p); };
            const w = kolejkaZmian.then(zrob, zrob);
            kolejkaZmian = w.catch(() => {});
            return w;
        },
        /**
         * 📁 Przenosi odcinek do podkatalogu etapu (w kolejce zmian — nic nie pisze do paczki w trakcie).
         * → { z, na, przeniesiono }; katalog z otwartym plikiem (Windows: EPERM/EBUSY/EACCES) = przeniesiono false + powod.
         */
        przenies(id, etap) {
            if (!KATALOGI_ETAPOW.has(etap)) return Promise.reject(new Error(`Nieznany etap: ${etap}.`));
            const zrob = async () => {
                const z = dir(id), skad = polozenie.get(id) ?? null;
                if (!fsSync.existsSync(path.join(z, 'paczka.json'))) throw new Error(`Nie ma eskapady ${id}.`);
                if (skad === etap) return { z: skad, na: etap, przeniesiono: false };
                const cel = path.join(KAT, etap, id);
                if (fsSync.existsSync(cel)) throw new Error(`W ${etap} już leży katalog ${id} — nie nadpisuję.`);
                await fs.mkdir(path.join(KAT, etap), { recursive: true });
                try { await fs.rename(z, cel); } catch (e) {
                    if (['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) return { z: skad, na: etap, przeniesiono: false, powod: `plik odcinka otwarty (${e.code}) — spróbuję później` };
                    throw e;
                }
                polozenie.set(id, etap);
                return { z: skad, na: etap, przeniesiono: true };
            };
            const w = kolejkaZmian.then(zrob, zrob);
            kolejkaZmian = w.catch(() => {});
            return w;
        },
        async lista() {
            const ids = [];
            for (const k of ['', ...KATALOGI_ETAPOW]) {
                for (const x of await fs.readdir(path.join(KAT, k)).catch(() => [])) if (ID_ESKAPADY.test(x) && !ids.includes(x)) ids.push(x);
            }
            const w = [];
            for (const id of ids) { try { w.push(await czytaj(id)); } catch { /* uszkodzona — pomijamy */ } }
            return w.sort((a, b) => String(b.utworzono).localeCompare(String(a.utworzono)));
        },
    };
}

export function zamontujTrasyEskapad(app, E, { maxNagraniaMb = MAX_NAGRANIA_MB } = {}) {
    const odp = (res, p) => p.then((w) => res.json({ success: true, ...w })).catch((e) => res.status(/^Nie ma eskapady/.test(e.message) ? 404 : 400).json({ success: false, message: e.message }));
    app.get('/api/eskapady/stan', (_req, res) => res.json({ success: true, gotowe: true, maxNagraniaMb }));
    app.get('/api/eskapady', (_req, res) => odp(res, E.lista().then((eskapady) => ({ eskapady }))));
    app.get('/api/eskapady/:id', (req, res) => odp(res, E.paczka(req.params.id).then((paczka) => ({ paczka }))));
    app.post('/api/eskapady', (req, res) => odp(res, E.zaloz(req.body ?? {}).then((paczka) => ({ paczka }))));
    // strumień prosto na dysk (bez buforowania setek MB w pamięci); express.json nie rusza video/webm
    app.put('/api/eskapady/:id/nagranie', (req, res) => {
        if (Number(req.headers['content-length'] ?? 0) > maxNagraniaMb * 1024 * 1024) return res.status(413).json({ success: false, message: `Nagranie większe niż ${maxNagraniaMb} MB.` });
        return odp(res, E.nagranie(req.params.id, req, { typ: String(req.get('content-type') || ''), maxMb: maxNagraniaMb }).then((paczka) => ({ paczka })));
    });
    app.put('/api/eskapady/:id/zdarzenia', (req, res) => odp(res, E.zdarzenia(req.params.id, req.body).then((paczka) => ({ paczka }))));
}

export default { utworzEskapady, zamontujTrasyEskapad, oczyscZdarzenia, ID_ESKAPADY, ETAPY_ESKAPADY };
