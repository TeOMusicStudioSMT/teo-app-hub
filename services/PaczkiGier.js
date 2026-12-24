/**
 * 🏝️ PACZKI GIER — gra Katedry jako podpisana paczka dla innych Katedr (2026-10-11).
 *
 * Suweren: „inni mogą zagrać w Teterhię i pojawić się na wyspie Suwerena, a jego komputer nie płonie —
 * gra liczy się u GRAJĄCEGO”.
 *
 * AUTOR (ta Katedra, gdy udostępnia):
 *   · `udostepnij(gra)` — `dist/` gry z `_OtakOs_Apki/<gra>` (z public/assety, filmy) → zip w `_OtakOs_Wymiar/gry-paczki/<gra>/`
 *     + manifest {gra, nazwa, wersja, sha256, bajtow, autor (nick wizytówki), klucz, podpis}. Podpis ed25519 kluczem
 *     wizytówki nad `trescManifestu` — tej samej, którą sprawdza Katedra kupującego.
 *   · Publicznie (Straż: `czyWizytowka`) tylko odczyt: `/wizytowka/gra/<gra>.json|.zip` i pliki gry dla gościa
 *     `/wizytowka/gra/<gra>/…` — wyłącznie gier z listy `gry-udostepnione.json`. Paczka idzie z ograniczoną
 *     przepustowością i ograniczoną liczbą pobrań naraz; gości wyspy jest najwyżej `OTAKOS_GOSCIE_MAX` (8).
 *
 * KUPUJĄCY (inna Katedra, tylko przy maszynie):
 *   · `instaluj({nick, gra})` — adres i klucz autora z rejestru otakos.wtf → manifest → podpis kluczem Z REJESTRU
 *     (nie z manifestu) → zip z limitem rozmiaru i SHA-256 → rozpakowanie TYLKO do `_OtakOs_Apki/<gra>-<nick>/dist`
 *     (ścieżki sprawdzane, bez dowiązań). Katalogu, który nie jest zainstalowaną paczką, nie nadpisuje nigdy.
 *
 * ⚠️ UCZCIWIE: przelewu GRV między Katedrami jeszcze nie ma (etap 4). Paczka nie pobiera i nie udaje płatności.
 */

import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import crypto from 'crypto';
import zlib from 'zlib';
import { promisify } from 'util';
import { Transform } from 'stream';
import cors from 'cors';
import { utworzPlac } from './PlacObecnosci.js';

const deflateRaw = promisify(zlib.deflateRaw);
export const ID_GRY = /^[a-z0-9][a-z0-9-]{1,47}$/;
const NICK = /^[a-z0-9][a-z0-9-]{2,31}$/;
const MB = 1024 * 1024;
export const MAX_BAJTOW = Number(process.env.OTAKOS_GRA_MAX_MB || 1536) * MB;
const MAX_PLIKOW = 5000;
/** Tych plików nie ściskamy — już skompresowane albo binarne (szkoda procesora autora). */
const BEZ_KOMPRESJI = /\.(glb|gltf|bin|mp4|webm|mov|png|jpe?g|webp|gif|avif|wav|mp3|ogg|m4a|flac|zip|gz|ktx2|basis|woff2?)$/i;

/** Treść podpisu manifestu — ta sama funkcja po stronie autora i kupującego. */
export const trescManifestu = (m) => `otakos-gra\n${m.gra}\n${m.wersja}\n${m.sha256}\n${m.bajtow}\n${m.autor}`;

/**
 * 📋 Podpisana lista plików gry (aktualizacje bez ponownego pobierania całej paczki): każdy plik `dist/` z SHA-256
 * i rozmiarem. Podpis osobny od podpisu paczki (`podpisListy` nad `trescListy`) — starsze manifesty weryfikują się dalej.
 * Skrót listy = SHA-256 z linii `<sha256> <bajtow> <sciezka>` w kolejności ścieżek.
 */
export const skrotListy = (pliki) => crypto.createHash('sha256').update(pliki.map((p) => `${p.sha256} ${p.bajtow} ${p.sciezka}`).join('\n'), 'utf8').digest('hex');
export const trescListy = (m) => `otakos-lista\n${m.gra}\n${m.wersja}\n${m.autor}\n${m.pliki.length}\n${skrotListy(m.pliki)}`;
/** Lista z sieci: ścieżki względne bez „..”, „\\”, „/” na początku; sumy i rozmiary poprawne; posortowana, bez dubli. */
export function oczyscListe(pliki) {
    if (!Array.isArray(pliki) || !pliki.length || pliki.length > MAX_PLIKOW) return null;
    const out = [];
    let suma = 0;
    for (const p of pliki) {
        const s = String(p?.sciezka ?? '');
        if (!s || s.length > 300 || s.startsWith('/') || s.includes('\\') || /^[a-z]:/i.test(s) || s.split('/').some((x) => !x || x === '..' || x === '.')) return null;
        if (!/^[0-9a-f]{64}$/.test(String(p.sha256)) || !Number.isInteger(p.bajtow) || p.bajtow < 0) return null;
        suma += p.bajtow;
        out.push({ sciezka: s, sha256: p.sha256, bajtow: p.bajtow });
    }
    if (suma > MAX_BAJTOW) return null;
    const posort = [...out].sort((a, b) => (a.sciezka < b.sciezka ? -1 : a.sciezka > b.sciezka ? 1 : 0));
    if (posort.some((p, i) => i && p.sciezka === posort[i - 1].sciezka)) return null;
    return posort.every((p, i) => p === out[i]) ? out : null;   // lista musi przyjść w kolejności ścieżek (tak liczy się skrót)
}

/** Wersja jak w paczce Katedry: yyyy.MM.dd.HHmm (UTC). */
export function wersjaZDaty(t = Date.now()) {
    const d = new Date(t), p = (n) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}.${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())}.${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
}

/** Katalog instalacji u kupującego: `<gra>-<nick>` (musi mieścić się w identyfikatorze /apki/:id). */
export function katalogInstalacji(gra, nick) {
    const id = `${gra}-${nick}`;
    if (!ID_GRY.test(gra) || !NICK.test(nick) || id.length > 48) throw new Error(`Nazwa katalogu „${id}” jest za długa albo zła (do 48 znaków a–z, 0–9, „-”).`);
    return id;
}

// ── zip (bez zależności; store/deflate, bez zip64 — limit < 4 GB) ─────────────
async function plikiKatalogu(kat, baza = kat, wynik = []) {
    for (const e of await fs.readdir(kat, { withFileTypes: true })) {
        const p = path.join(kat, e.name);
        if (e.isSymbolicLink()) continue;
        if (e.isDirectory()) await plikiKatalogu(p, baza, wynik);
        else if (e.isFile()) wynik.push(path.relative(baza, p).split(path.sep).join('/'));
    }
    return wynik;
}

/** Pakuje katalog do zipa (strumieniowo, plik po pliku). Zwraca { sha256, bajtow, plikow }. */
export async function spakujKatalog(kat, docelowy) {
    const nazwy = (await plikiKatalogu(kat)).sort();
    if (nazwy.length > MAX_PLIKOW) throw new Error(`Gra ma ${nazwy.length} plików — limit paczki to ${MAX_PLIKOW}.`);
    await fs.mkdir(path.dirname(docelowy), { recursive: true });
    const out = fsSync.createWriteStream(docelowy);
    const hash = crypto.createHash('sha256');
    let offset = 0;
    const pisz = (buf) => new Promise((ok, zle) => {
        hash.update(buf); offset += buf.length;
        if (offset > MAX_BAJTOW) return zle(new Error(`Paczka przekracza limit ${Math.round(MAX_BAJTOW / MB)} MB (OTAKOS_GRA_MAX_MB).`));
        out.write(buf, (e) => (e ? zle(e) : ok()));
    });
    const centralne = [];
    const pliki = [];
    try {
        for (const nazwa of nazwy) {
            const dane = await fs.readFile(path.join(kat, ...nazwa.split('/')));
            pliki.push({ sciezka: nazwa, sha256: crypto.createHash('sha256').update(dane).digest('hex'), bajtow: dane.length });
            const crc = zlib.crc32(dane);
            const scisk = !BEZ_KOMPRESJI.test(nazwa) && dane.length > 64;
            const tresc = scisk ? await deflateRaw(dane, { level: 6 }) : dane;
            const metoda = scisk && tresc.length < dane.length ? 8 : 0;
            const zapis = metoda === 8 ? tresc : dane;
            const imie = Buffer.from(nazwa, 'utf8');
            const lh = Buffer.alloc(30);
            lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(metoda, 8);
            lh.writeUInt16LE(0, 10); lh.writeUInt16LE(0x21, 12);   // czas 00:00, data 1980-01-01 — paczka powtarzalna
            lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(zapis.length, 18); lh.writeUInt32LE(dane.length, 22);
            lh.writeUInt16LE(imie.length, 26); lh.writeUInt16LE(0, 28);
            centralne.push({ imie, crc, metoda, skomp: zapis.length, rozm: dane.length, offset });
            await pisz(lh); await pisz(imie); await pisz(zapis);
        }
        const start = offset;
        for (const c of centralne) {
            const ch = Buffer.alloc(46);
            ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8);
            ch.writeUInt16LE(c.metoda, 10); ch.writeUInt16LE(0, 12); ch.writeUInt16LE(0x21, 14);
            ch.writeUInt32LE(c.crc, 16); ch.writeUInt32LE(c.skomp, 20); ch.writeUInt32LE(c.rozm, 24);
            ch.writeUInt16LE(c.imie.length, 28); ch.writeUInt32LE(0, 38); ch.writeUInt32LE(c.offset, 42);
            await pisz(ch); await pisz(c.imie);
        }
        const koniec = Buffer.alloc(22);
        koniec.writeUInt32LE(0x06054b50, 0); koniec.writeUInt16LE(centralne.length, 8); koniec.writeUInt16LE(centralne.length, 10);
        koniec.writeUInt32LE(offset - start, 12); koniec.writeUInt32LE(start, 16);
        await pisz(koniec);
        await new Promise((ok, zle) => out.end((e) => (e ? zle(e) : ok())));
    } catch (e) {
        out.destroy();
        await fs.rm(docelowy, { force: true });
        throw e;
    }
    return { sha256: hash.digest('hex'), bajtow: offset, plikow: nazwy.length, pliki };
}

/**
 * Rozpakowanie zipa TYLKO do `dokad`: ścieżki względne bez „..”, bez dowiązań, suma rozmiarów i liczba plików w limicie.
 * Najpierw przegląd wpisów (nic nie zapisujemy, gdy coś jest nie tak), potem zapis. `wymagaj` = plik, który musi być w korzeniu
 * (gra: index.html; Aktualizator: null). Też Aktualizator Katedry (2026-10-22: zamiast extract-zip — luka z dowiązaniami).
 */
export async function rozpakujBezpiecznie(zip, dokad, { maxBajtow = MAX_BAJTOW, maxPlikow = MAX_PLIKOW, wymagaj = 'index.html' } = {}) {
    const yauzl = (await import('yauzl')).default;
    const otworz = () => new Promise((ok, zle) => yauzl.open(zip, { lazyEntries: true, decodeStrings: true, validateEntrySizes: true }, (e, z) => (e ? zle(e) : ok(z))));
    const baza = path.resolve(dokad);
    const wpisy = await new Promise(async (ok, zle) => {
        const z = await otworz().catch(zle); if (!z) return;
        const lista = []; let suma = 0;
        z.on('error', zle);
        z.on('entry', (e) => {
            const nazwa = e.fileName;
            const tryb = (e.externalFileAttributes >>> 16) & 0o170000;
            if (tryb === 0o120000) { z.close(); return zle(new Error(`Paczka ma dowiązanie „${nazwa}” — odrzucona.`)); }
            if (nazwa.includes('\\') || nazwa.startsWith('/') || nazwa.split('/').includes('..') || /^[a-z]:/i.test(nazwa)) { z.close(); return zle(new Error(`Zła ścieżka w paczce: „${nazwa}”.`)); }
            const cel = path.resolve(baza, ...nazwa.split('/'));
            if (cel !== baza && !cel.startsWith(baza + path.sep)) { z.close(); return zle(new Error(`Ścieżka „${nazwa}” wychodzi poza katalog docelowy.`)); }
            if (!nazwa.endsWith('/')) {
                suma += e.uncompressedSize;
                lista.push(nazwa);
                if (lista.length > maxPlikow) { z.close(); return zle(new Error(`Paczka ma ponad ${maxPlikow} plików.`)); }
                if (suma > maxBajtow) { z.close(); return zle(new Error(`Paczka po rozpakowaniu przekracza ${Math.round(maxBajtow / MB)} MB.`)); }
            }
            z.readEntry();
        });
        z.on('end', () => ok(lista));
        z.readEntry();
    });
    if (wymagaj && !wpisy.includes(wymagaj)) throw new Error(wymagaj === 'index.html' ? 'Paczka nie ma index.html w korzeniu — to nie jest zbudowana gra.' : `Paczka nie ma ${wymagaj} w korzeniu.`);
    await fs.mkdir(baza, { recursive: true });
    const z = await otworz();
    await new Promise((ok, zle) => {
        z.on('error', zle);
        z.on('entry', (e) => {
            if (e.fileName.endsWith('/')) return z.readEntry();
            const cel = path.resolve(baza, ...e.fileName.split('/'));
            fs.mkdir(path.dirname(cel), { recursive: true }).then(() => z.openReadStream(e, (err, rs) => {
                if (err) return zle(err);
                const ws = fsSync.createWriteStream(cel);
                rs.on('error', zle); ws.on('error', zle);
                ws.on('finish', () => z.readEntry());
                rs.pipe(ws);
            }), zle);
        });
        z.on('end', ok);
        z.readEntry();
    });
    return { plikow: wpisy.length };
}

// ── ochrona komputera gospodarza ─────────────────────────────────────────────
/** Strumień z ograniczeniem przepustowości (bajtów/s) — paczka i pliki gościa nie zapychają łącza Suwerena. */
export function dlawik(bajtowNaS) {
    let okno = Date.now(), wyslane = 0;
    return new Transform({
        transform(chunk, _enc, cb) {
            const idz = () => {
                const t = Date.now();
                if (t - okno >= 1000) { okno = t; wyslane = 0; }
                if (wyslane >= bajtowNaS) return void setTimeout(idz, 1000 - (t - okno));
                wyslane += chunk.length;
                cb(null, chunk);
            };
            idz();
        },
    });
}

/**
 * Limit gości wyspy: gość = adres (cf-connecting-ip) widziany w ostatnich `oknoMs`. Znany gość przechodzi zawsze,
 * nowy — tylko gdy jest miejsce. Czyste (zegar wstrzykiwany) — testowalne.
 */
export function utworzLimitGosci({ max = Number(process.env.OTAKOS_GOSCIE_MAX || 8), oknoMs = 3 * 60_000, teraz = () => Date.now() } = {}) {
    const goscie = new Map();
    const sprzataj = () => { const g = teraz() - oknoMs; for (const [k, t] of goscie) if (t < g) goscie.delete(k); };
    return {
        max,
        wpusc(kto) {
            sprzataj();
            const k = String(kto || '?');
            if (!goscie.has(k) && goscie.size >= max) return false;
            goscie.set(k, teraz());
            return true;
        },
        aktywni() { sprzataj(); return goscie.size; },
    };
}

/**
 * @param {{ katalog: string, katalogApek: string, nick: () => Promise<string>, klucz: () => Promise<string>,
 *           podpisz: (t: string) => Promise<string>, rejestr: string, fetch?: Function, teraz?: () => number, szyna?: object }} o
 */
export function utworzPaczkiGier({ katalog, katalogApek, nick, klucz, podpisz, rejestr, fetch: f = globalThis.fetch, teraz = () => Date.now(), szyna = null, odchudz = null, ustawieniaLekkich = '', naglowkiPobrania = async () => ({}) }) {
    const PLIK = path.join(katalog, 'gry-udostepnione.json');
    const kat = (gra) => path.join(katalog, 'gry-paczki', gra);
    const czytaj = async () => { try { return JSON.parse(await fs.readFile(PLIK, 'utf8')); } catch { return { gry: {} }; } };
    const zapisz = async (d) => { await fs.mkdir(katalog, { recursive: true }); await fs.writeFile(PLIK, JSON.stringify(d, null, 2), 'utf8'); };
    const sprawdzId = (gra) => { if (!ID_GRY.test(String(gra ?? ''))) throw new Error('Zły identyfikator gry (a–z, 0–9, „-”, do 48 znaków).'); return gra; };
    const nazwaGry = async (gra) => {
        for (const p of ['projekt.json', 'gdd.json']) {
            try { const d = JSON.parse(await fs.readFile(path.join(katalogApek, gra, p), 'utf8')); const n = d.nazwa || d.tytul || d.name; if (n) return String(n).slice(0, 80); } catch { /* brak */ }
        }
        return gra;
    };

    /** Gry tej Katedry, które da się udostępnić (zbudowany dist z index.html) — i co już udostępnione. */
    async function lista() {
        const d = await czytaj();
        const gry = [];
        let wpisy = [];
        try { wpisy = await fs.readdir(katalogApek, { withFileTypes: true }); } catch { /* brak katalogu */ }
        for (const e of wpisy) {
            if (!e.isDirectory() || !ID_GRY.test(e.name)) continue;
            if (!fsSync.existsSync(path.join(katalogApek, e.name, 'dist', 'index.html'))) continue;
            const zrodlo = await czytajZrodlo(e.name);
            gry.push({ id: e.name, nazwa: await nazwaGry(e.name), zainstalowana: zrodlo, udostepniona: d.gry[e.name] ?? null });
        }
        return gry;
    }
    // ── 📱 lekkie bryły dla telefonu (services/LekkieBryly.js przez `odchudz`) — kopie obok, pełne zostają ──
    /** Lekkie kopie GLB z `dist/assety` → `gry-paczki/<gra>/lekkie/assety/`; robi tylko zmienione (rozmiar + czas pliku). */
    async function zrobLekkie(gra) {
        const zrodla = path.join(katalogApek, gra, 'dist', 'assety');
        const cel = path.join(kat(gra), 'lekkie', 'assety');
        const PLIK_INDEKSU = path.join(kat(gra), 'lekkie', 'indeks.json');
        let indeks = {}; try { indeks = JSON.parse(await fs.readFile(PLIK_INDEKSU, 'utf8')); } catch { /* pierwszy raz */ }
        let pliki = []; try { pliki = (await fs.readdir(zrodla)).filter((x) => /\.glb$/i.test(x)); } catch { /* gra bez assetów */ }
        await fs.mkdir(cel, { recursive: true });
        const nowy = {}; const bledy = []; let zrobione = 0;
        for (const plik of pliki) {
            const st = await fs.stat(path.join(zrodla, plik));
            const klucz = `${st.size}|${Math.round(st.mtimeMs)}|${ustawieniaLekkich}`;   // zmiana celu odchudzania = nowe kopie
            if (indeks[plik]?.zrodlo === klucz && (!indeks[plik].lekki || fsSync.existsSync(path.join(cel, plik)))) { nowy[plik] = indeks[plik]; continue; }
            try {
                const w = await odchudz(await fs.readFile(path.join(zrodla, plik)));
                const lekki = w.po < st.size * 0.9;
                if (lekki) await fs.writeFile(path.join(cel, plik), w.glb); else await fs.rm(path.join(cel, plik), { force: true });
                nowy[plik] = { zrodlo: klucz, pelny: st.size, bajtow: lekki ? w.po : st.size, lekki, trojkaty: w.trojkaty, rig: w.rig };
                zrobione++;
            } catch (e) { bledy.push(`${plik}: ${e.message}`); nowy[plik] = { zrodlo: '', pelny: st.size, bajtow: st.size, lekki: false }; await fs.rm(path.join(cel, plik), { force: true }); }
        }
        for (const plik of Object.keys(indeks)) if (!nowy[plik]) await fs.rm(path.join(cel, plik), { force: true });
        await fs.writeFile(PLIK_INDEKSU, JSON.stringify(nowy, null, 2), 'utf8');
        const wpisy = Object.values(nowy);
        return { plikow: wpisy.length, lekkich: wpisy.filter((x) => x.lekki).length, zrobione, bledy, pelne: wpisy.reduce((s, x) => s + x.pelny, 0), lekkie: wpisy.reduce((s, x) => s + x.bajtow, 0) };
    }
    /** Rozmiar całej gry (dist) — pełnej i z lekkimi bryłami. */
    async function rozmiaryGry(gra, lekkie) {
        const dist = path.join(katalogApek, gra, 'dist');
        let razem = 0;
        for (const rel of await plikiKatalogu(dist)) razem += (await fs.stat(path.join(dist, ...rel.split('/')))).size;
        return { pelna: razem, lekka: lekkie ? razem - lekkie.pelne + lekkie.lekkie : razem };
    }
    /** Lekka kopia dowolnego pliku GLB (np. postać Katedry) — w `gry-paczki/_lekkie/`, po rozmiarze i czasie pliku. */
    const sciezkaLekkiej = (pelna, st) => path.join(katalog, 'gry-paczki', '_lekkie', `${path.basename(pelna, '.glb')}-${st.size}-${Math.round(st.mtimeMs)}.glb`);
    async function odchudzPlik(pelna) {
        if (!odchudz || !pelna) return null;
        const st = await fs.stat(pelna);
        const cel = sciezkaLekkiej(pelna, st);
        if (fsSync.existsSync(cel)) return cel;
        const w = await odchudz(await fs.readFile(pelna));
        if (w.po >= st.size * 0.9) return null;
        await fs.mkdir(path.dirname(cel), { recursive: true });
        for (const stary of await fs.readdir(path.dirname(cel))) if (stary.startsWith(`${path.basename(pelna, '.glb')}-`)) await fs.rm(path.join(path.dirname(cel), stary), { force: true });
        await fs.writeFile(cel, w.glb);
        return cel;
    }
    async function lekkiPlik(pelna) { try { const p = sciezkaLekkiej(pelna, await fs.stat(pelna)); return fsSync.existsSync(p) ? p : null; } catch { return null; } }

    async function czytajZrodlo(id) { try { return JSON.parse(await fs.readFile(path.join(katalogApek, id, 'zrodlo-paczki.json'), 'utf8')); } catch { return null; } }

    async function udostepnij(gra, { cenaGRV = 333 } = {}) {
        sprawdzId(gra);
        const autor = await nick();
        if (!autor) throw new Error('Ta Katedra nie ma nicka wizytówki — ustaw go w karcie Wystawy (🪪), bo paczkę podpisuje Katedra z nickiem.');
        const dist = path.join(katalogApek, gra, 'dist');
        if (!fsSync.existsSync(path.join(dist, 'index.html'))) throw new Error(`Gra „${gra}” nie jest zbudowana (brak dist/index.html) — zbuduj ją najpierw.`);
        if (await czytajZrodlo(gra)) throw new Error('To gra zainstalowana z cudzej paczki — udostępnia ją jej autor, nie ta Katedra.');
        const tmp = path.join(kat(gra), `paczka-${teraz()}.zip`);
        const { sha256, bajtow, plikow, pliki } = await spakujKatalog(dist, tmp);
        await fs.rename(tmp, path.join(kat(gra), 'paczka.zip'));
        const lekkie = odchudz ? await zrobLekkie(gra) : null;
        const m = { gra, nazwa: await nazwaGry(gra), wersja: wersjaZDaty(teraz()), sha256, bajtow, plikow, autor, klucz: await klucz(), utworzono: new Date(teraz()).toISOString() };
        m.podpis = await podpisz(trescManifestu(m));
        m.pliki = pliki;   // 📋 lista plików z sumami — aktualizacja pobiera tylko zmienione
        m.podpisListy = await podpisz(trescListy(m));
        // rozmiary (poza podpisem — informacja): cała gra pełna i z lekkimi bryłami, które dostaje telefon gościa
        m.rozmiary = { ...(await rozmiaryGry(gra, lekkie)), lekkichBryl: lekkie?.lekkich ?? 0, bryl: lekkie?.plikow ?? 0 };
        if (lekkie?.bledy.length) m.rozmiary.bledy = lekkie.bledy.slice(0, 5);
        await fs.writeFile(path.join(kat(gra), 'manifest.json'), JSON.stringify(m, null, 2), 'utf8');
        const d = await czytaj();
        d.gry[gra] = { ...(d.gry[gra] ?? {}), nazwa: m.nazwa, wersja: m.wersja, bajtow, lekka: m.rozmiary.lekka, udostepniono: m.utworzono, cenaGRV: Math.max(0, Math.floor(Number(cenaGRV) || 0)) };
        await zapisz(d);
        await szyna?.nadaj?.({ agent: 'kodeks', rodzaj: 'praca', tresc: `🏝️ Gra „${m.nazwa}” udostępniona jako paczka ${m.wersja} (${Math.round(bajtow / MB)} MB, podpisana).` })?.catch?.(() => {});
        return { manifest: m, wpis: d.gry[gra] };
    }

    async function ustawProdukt(gra, produkt) { const d = await czytaj(); if (d.gry[gra]) { d.gry[gra].produkt = produkt; await zapisz(d); } }

    async function wycofaj(gra) {
        sprawdzId(gra);
        const d = await czytaj();
        const byl = d.gry[gra] ?? null;
        delete d.gry[gra];
        await zapisz(d);
        await fs.rm(kat(gra), { recursive: true, force: true });
        return byl;
    }

    /** Czy gra jest udostępniona (tylko takie wychodzą publicznie). */
    async function udostepniona(gra) { return ID_GRY.test(String(gra ?? '')) && !!(await czytaj()).gry[gra]; }
    async function manifest(gra) {
        if (!(await udostepniona(gra))) return null;
        try { return JSON.parse(await fs.readFile(path.join(kat(gra), 'manifest.json'), 'utf8')); } catch { return null; }
    }
    async function sciezkaZip(gra) { if (!(await udostepniona(gra))) return null; const p = path.join(kat(gra), 'paczka.zip'); return fsSync.existsSync(p) ? p : null; }
    /** Pliki gry dla gościa (bieżący build udostępnionej gry) — ścieżka tylko wewnątrz dist. */
    async function plikGoscia(gra, rel) {
        if (!(await udostepniona(gra))) return null;
        const dist = path.resolve(katalogApek, gra, 'dist');
        let r; try { r = decodeURIComponent(String(rel || 'index.html')); } catch { return null; }
        if (!r || r.endsWith('/')) r += 'index.html';
        // 📱 lekka bryła dla telefonu: `lekkie/assety/<plik>.glb` → kopia odchudzona, a gdy jej nie ma — pełna
        const lekka = r.match(/^lekkie\/assety\/([^/\\]+\.glb)$/i);
        if (lekka) {
            const pl = path.join(kat(gra), 'lekkie', 'assety', lekka[1]);
            if (!lekka[1].includes('..') && fsSync.existsSync(pl)) return pl;
            r = `assety/${lekka[1]}`;
        }
        const p = path.resolve(dist, ...r.split('/'));
        if (!p.startsWith(dist + path.sep)) return null;
        try { return (await fs.stat(p)).isFile() ? p : null; } catch { return null; }
    }
    /** Do publicznej wizytówki: co ta Katedra daje do zagrania (rejestr podaje to dalej). ≤ 12 — bliźniak limitu w OtakOS-DeeP server/rejestr.mjs. */
    async function publiczne() {
        const d = await czytaj();
        return Object.entries(d.gry).filter(([id]) => fsSync.existsSync(path.join(kat(id), 'manifest.json'))).slice(0, 12)
            .map(([id, w]) => ({ id, nazwa: w.nazwa, wersja: w.wersja, bajtow: w.bajtow }));
    }

    // ── kupujący ──
    async function katedraZRejestru(n) {
        const r = await f(rejestr, { signal: AbortSignal.timeout(10_000), headers: { 'User-Agent': 'otakos-katedra' } });
        if (!r.ok) throw new Error(`Rejestr otakos.wtf odpowiedział HTTP ${r.status}.`);
        const k = ((await r.json())?.katedry ?? []).find((x) => x?.nick === n);
        if (!k) throw new Error(`Katedry „${n}” nie ma teraz w rejestrze (offline albo niezatwierdzona).`);
        if (!/^https:\/\/[a-z0-9.-]+$/i.test(String(k.adres ?? '')) || !k.klucz) throw new Error(`Rejestr nie podał adresu https i klucza Katedry „${n}”.`);
        return k;
    }

    /**
     * 💳 Oferta gry innej Katedry: manifest z JEJ tunelu, podpis kluczem z rejestru, rozmiar w limicie, cena (pole
     * poza podpisem — kwotę i tak sprawdza sprzedający przy zapłacie). Wspólne dla „kup” i „instaluj”.
     */
    async function oferta(n, gra) {
        n = String(n ?? '').trim().toLowerCase(); gra = String(gra ?? '').trim();
        if (!NICK.test(n)) throw new Error('Zły nick Katedry autora.');
        sprawdzId(gra);
        const k = await katedraZRejestru(n);
        const rm = await f(`${k.adres}/wizytowka/gra/${gra}.json`, { signal: AbortSignal.timeout(15_000), redirect: 'error' });
        if (!rm.ok) throw new Error(`Katedra „${n}” nie udostępnia gry „${gra}” (HTTP ${rm.status}).`);
        const m = await rm.json();
        if (m?.gra !== gra || m?.autor !== n) throw new Error('Manifest mówi o innej grze albo innym autorze — odrzucony.');
        if (!/^[0-9a-f]{64}$/.test(String(m.sha256)) || !Number.isInteger(m.bajtow) || m.bajtow <= 0) throw new Error('Manifest bez poprawnej sumy SHA-256 i rozmiaru — odrzucony.');
        if (m.bajtow > MAX_BAJTOW) throw new Error(`Paczka ma ${Math.round(m.bajtow / MB)} MB — limit tej Katedry to ${Math.round(MAX_BAJTOW / MB)} MB (OTAKOS_GRA_MAX_MB).`);
        let ok = false;
        try { ok = crypto.verify(null, Buffer.from(trescManifestu(m), 'utf8'), crypto.createPublicKey({ key: Buffer.from(k.klucz, 'base64'), format: 'der', type: 'spki' }), Buffer.from(String(m.podpis ?? ''), 'base64')); } catch { ok = false; }
        if (!ok) throw new Error(`Podpis manifestu nie zgadza się z kluczem Katedry „${n}” z rejestru — paczka odrzucona (podszyta albo uszkodzona).`);
        const cena = Number.isInteger(m.cenaGRV) && m.cenaGRV >= 0 ? m.cenaGRV : null;
        // 📋 lista plików: tylko gdy podpis kluczem z rejestru się zgadza (inaczej aktualizacja = cała paczka)
        let lista = null, listaBlad = null;
        if (m.pliki || m.podpisListy) {
            const czysta = oczyscListe(m.pliki);
            let okL = false;
            if (czysta) { try { okL = crypto.verify(null, Buffer.from(trescListy({ ...m, pliki: czysta }), 'utf8'), crypto.createPublicKey({ key: Buffer.from(k.klucz, 'base64'), format: 'der', type: 'spki' }), Buffer.from(String(m.podpisListy ?? ''), 'base64')); } catch { okL = false; } }
            if (okL) lista = czysta; else listaBlad = czysta ? 'podpis listy plików nie zgadza się z kluczem z rejestru' : 'lista plików niepoprawna';
        }
        return { k, m, cena, lista, listaBlad };
    }
    /** Suma SHA-256 pliku strumieniem (gra bywa ponad 1 GB — nie wczytujemy całych plików naraz). */
    const shaPliku = (p) => new Promise((ok, zle) => { const h = crypto.createHash('sha256'); fsSync.createReadStream(p).on('data', (d) => h.update(d)).on('end', () => ok(h.digest('hex'))).on('error', zle); });

    /**
     * 📋 Aktualizacja zainstalowanej gry po podpisanej liście: sumy plików u nas vs lista → pobieramy TYLKO zmienione
     * i nowe (z tunelu autora: `/wizytowka/gra/<gra>/<plik>`), każdy sprawdzony z listą (rozmiar i SHA-256), najpierw
     * do katalogu roboczego obok gry, dopiero gdy wszystkie się zgadzają — podmiana i usunięcie plików spoza listy.
     * Autor przebudował grę bez nowej paczki (pliki na żywo ≠ lista) = błąd → wołający bierze całą paczkę.
     */
    async function aktualizujPlikami({ id, cel, n, gra, k, m, lista }) {
        const dist = path.resolve(cel, 'dist');
        const u = new Map();
        for (const rel of await plikiKatalogu(dist)) u.set(rel, await shaPliku(path.join(dist, ...rel.split('/'))));
        const doPobrania = lista.filter((p) => u.get(p.sciezka) !== p.sha256);
        const wLiscie = new Set(lista.map((p) => p.sciezka));
        const doUsuniecia = [...u.keys()].filter((rel) => !wLiscie.has(rel));
        const robocze = path.join(katalogApek, `.${id}-aktualizacja`);
        await fs.rm(robocze, { recursive: true, force: true });
        let pobrano = 0;
        try {
            for (const p of doPobrania) {
                const adres = `${k.adres}/wizytowka/gra/${gra}/${p.sciezka.split('/').map(encodeURIComponent).join('/')}`;
                const r = await f(adres, { headers: await naglowkiPobrania(gra), signal: AbortSignal.timeout(30 * 60_000), redirect: 'error' });
                if (!r.ok) throw new Error(`plik ${p.sciezka}: HTTP ${r.status}`);
                const dane = Buffer.from(await r.arrayBuffer());
                if (dane.length !== p.bajtow || crypto.createHash('sha256').update(dane).digest('hex') !== p.sha256) throw new Error(`plik ${p.sciezka} różni się od podpisanej listy (autor przebudował grę bez nowej paczki?)`);
                const cz = path.resolve(robocze, ...p.sciezka.split('/'));
                if (!cz.startsWith(path.resolve(robocze) + path.sep)) throw new Error(`zła ścieżka ${p.sciezka}`);
                await fs.mkdir(path.dirname(cz), { recursive: true });
                await fs.writeFile(cz, dane);
                pobrano += dane.length;
            }
            // wszystko pobrane i zgodne — podmiana
            for (const p of doPobrania) {
                const docel = path.resolve(dist, ...p.sciezka.split('/'));
                if (!docel.startsWith(dist + path.sep)) throw new Error(`zła ścieżka ${p.sciezka}`);
                await fs.mkdir(path.dirname(docel), { recursive: true });
                await fs.rename(path.resolve(robocze, ...p.sciezka.split('/')), docel);
            }
            for (const rel of doUsuniecia) await fs.rm(path.join(dist, ...rel.split('/')), { force: true });
        } finally { await fs.rm(robocze, { recursive: true, force: true }); }
        const zrodlo = { nick: n, gra, nazwa: String(m.nazwa ?? gra).slice(0, 80), wersja: m.wersja, sha256: m.sha256, bajtow: m.bajtow, klucz: k.klucz, adres: k.adres, zainstalowano: new Date(teraz()).toISOString(), tryb: 'pliki', pobrano, zmienione: doPobrania.length, usuniete: doUsuniecia.length };
        await fs.writeFile(path.join(cel, 'zrodlo-paczki.json'), JSON.stringify(zrodlo, null, 2), 'utf8');
        await szyna?.nadaj?.({ agent: 'kodeks', rodzaj: 'praca', tresc: `🏝️ Zaktualizowana gra „${zrodlo.nazwa}” od Katedry „${n}” do ${m.wersja}: ${doPobrania.length} plików (${Math.round(pobrano / MB)} MB z ${Math.round(m.bajtow / MB)} MB paczki), usunięte ${doUsuniecia.length} — lista podpisana, sumy sprawdzone.` })?.catch?.(() => {});
        return { id, url: `/apki/${id}/`, ...zrodlo };
    }

    /** Cena gry tej Katedry (null = nieudostępniona). */
    async function cena(gra) { const w = ID_GRY.test(String(gra ?? '')) ? (await czytaj()).gry[gra] : null; return w ? Math.max(0, Math.floor(Number(w.cenaGRV) || 0)) : null; }

    async function instaluj({ nick: n, gra } = {}) {
        n = String(n ?? '').trim().toLowerCase(); gra = String(gra ?? '').trim();
        if (!NICK.test(n)) throw new Error('Zły nick Katedry autora.');
        sprawdzId(gra);
        const id = katalogInstalacji(gra, n);
        if (n === await nick()) throw new Error('To Twoja własna gra — gra już jest w tej Katedrze.');
        const cel = path.join(katalogApek, id);
        if (fsSync.existsSync(cel) && !(await czytajZrodlo(id))) throw new Error(`Katalog „${id}” istnieje i nie jest zainstalowaną paczką — nie nadpisuję cudzej pracy.`);
        const { k, m, lista, listaBlad } = await oferta(n, gra);
        const zrodloByle = fsSync.existsSync(cel) ? await czytajZrodlo(id) : null;
        // 📋 gra już zainstalowana + podpisana lista → pobieramy tylko zmienione pliki; coś nie gra → cała paczka
        let powodPaczki = !zrodloByle ? 'pierwsza instalacja' : !lista ? (listaBlad ?? 'manifest bez listy plików (starszy most autora)') : null;
        if (zrodloByle && lista) {
            try { return await aktualizujPlikami({ id, cel, n, gra, k, m, lista }); }
            catch (e) { powodPaczki = `aktualizacja plikami nie wyszła (${e.message})`; }
        }

        const robocze = path.join(katalog, 'gry-pobrane', `${id}-${teraz()}`);
        await fs.mkdir(robocze, { recursive: true });
        try {
            const zip = path.join(robocze, 'paczka.zip');
            const rz = await f(`${k.adres}/wizytowka/gra/${gra}.zip`, { headers: await naglowkiPobrania(gra), signal: AbortSignal.timeout(60 * 60_000), redirect: 'error' });
            if (rz.status === 402) throw new Error((await rz.json().catch(() => ({})))?.message || `Katedra „${n}” wydaje paczkę dopiero po zapłacie.`);
            if (!rz.ok) throw new Error(`Pobranie paczki: HTTP ${rz.status}.`);
            const hash = crypto.createHash('sha256');
            let ile = 0;
            const ws = fsSync.createWriteStream(zip);
            const zapiszKawalek = (b) => new Promise((ok2, zle) => {
                ile += b.length;
                if (ile > m.bajtow) return zle(new Error('Paczka większa, niż mówi manifest — przerwane.'));
                hash.update(b); ws.write(b, (e) => (e ? zle(e) : ok2()));
            });
            try {
                if (rz.body?.getReader) { const r = rz.body.getReader(); for (;;) { const { done, value } = await r.read(); if (done) break; await zapiszKawalek(Buffer.from(value)); } }
                else await zapiszKawalek(Buffer.from(await rz.arrayBuffer()));
            } finally { await new Promise((x) => ws.end(x)); }
            if (ile !== m.bajtow) throw new Error(`Paczka ma ${ile} B, manifest mówi ${m.bajtow} B — odrzucona.`);
            if (hash.digest('hex') !== m.sha256) throw new Error('Suma SHA-256 paczki nie zgadza się z podpisanym manifestem — odrzucona.');
            const nowy = path.join(robocze, 'gra');
            await rozpakujBezpiecznie(zip, path.join(nowy, 'dist'));
            const zrodlo = { nick: n, gra, nazwa: String(m.nazwa ?? gra).slice(0, 80), wersja: m.wersja, sha256: m.sha256, bajtow: m.bajtow, klucz: k.klucz, adres: k.adres, zainstalowano: new Date(teraz()).toISOString(), tryb: 'paczka', pobrano: m.bajtow, powod: powodPaczki };
            await fs.writeFile(path.join(nowy, 'zrodlo-paczki.json'), JSON.stringify(zrodlo, null, 2), 'utf8');
            await fs.rm(cel, { recursive: true, force: true });
            await fs.mkdir(katalogApek, { recursive: true });
            await fs.rename(nowy, cel);
            await szyna?.nadaj?.({ agent: 'kodeks', rodzaj: 'praca', tresc: `🏝️ Zainstalowana gra „${zrodlo.nazwa}” od Katedry „${n}” (${m.wersja}, podpis i SHA-256 sprawdzone).` })?.catch?.(() => {});
            return { id, url: `/apki/${id}/`, ...zrodlo };
        } finally {
            await fs.rm(robocze, { recursive: true, force: true });
        }
    }

    /** Gry do zagrania w sieci: Katedry online z rejestru, które coś udostępniają (pole `paczkiGier`). */
    async function wSieci() {
        const r = await f(rejestr, { signal: AbortSignal.timeout(10_000), headers: { 'User-Agent': 'otakos-katedra' } });
        if (!r.ok) throw new Error(`Rejestr otakos.wtf odpowiedział HTTP ${r.status}.`);
        const ja = await nick();
        return ((await r.json())?.katedry ?? []).filter((k) => k?.nick !== ja && Array.isArray(k?.paczkiGier) && k.paczkiGier.length)
            .map((k) => ({ nick: k.nick, adres: k.adres, gry: k.paczkiGier }));
    }

    /**
     * 🏝️ Wyspa gospodarza dla gry gracza (`?katedra=<nick>`): tylko adresy PLIKÓW statycznych z tunelu gospodarza
     * (postać, assety udostępnionej gry) i event dnia z rejestru — żadnego wywołania /api gospodarza.
     */
    async function gospodarz(n, { gra = null } = {}) {
        if (!NICK.test(String(n ?? ''))) throw new Error('Zły nick.');
        const k = await katedraZRejestru(n);
        const paczki = Array.isArray(k.paczkiGier) ? k.paczkiGier : [];
        const p = (gra && paczki.find((x) => x.id === gra)) || paczki.find((x) => /teterhia/.test(x.id)) || paczki[0] || null;
        return {
            nick: k.nick, adres: k.adres, motto: k.motto ?? '', wlasna: k.nick === await nick(),
            postac: k.postac?.glb ? { imie: k.postac.imie, plec: k.postac.plec, opis: k.postac.opis, ruch: k.postac.ruch ?? null, glb: k.postac.glb } : null,
            mistrz: k.mistrz?.teterhia ? { event: String(k.mistrz.teterhia).slice(0, 80), etap: k.mistrz.etap ?? null } : null,
            gra: p ? { id: p.id, nazwa: p.nazwa, baza: `${k.adres}/wizytowka/gra/${p.id}/` } : null,
        };
    }

    return { lista, udostepnij, wycofaj, ustawProdukt, udostepniona, manifest, sciezkaZip, plikGoscia, publiczne, oferta, cena, instaluj, wSieci, gospodarz, odchudzPlik, lekkiPlik, katedraZRejestru };
}

/**
 * Trasy paczek gier w moście (wiesio-bridge.js). Publiczne `/wizytowka/gra/…` przepuszcza Straż (`czyWizytowka`),
 * `/api/gry/*` — tylko maszyna (SCIEZKI_TYLKO_LOKALNE). Osobno od mostu, żeby test sprawdzał prawdziwe trasy na Expressie.
 * @param {import('express').Express} app
 * @param {{ paczki: ReturnType<typeof utworzPaczkiGier>, nick: () => Promise<string|null>, wczytajRynek: () => Promise<{products: object[]}>,
 *           zapiszRynek: () => Promise<void>, limit?: ReturnType<typeof utworzLimitGosci>, bps?: number, maxPobran?: number }} o
 */
export function zamontujTrasyGier(app, { paczki, nick, wczytajRynek, zapiszRynek, limit = utworzLimitGosci(), bps = Number(process.env.OTAKOS_PACZKA_KBPS || 2048) * 1024, maxPobran = Number(process.env.OTAKOS_PACZKA_POBRANIA || 2), plac = null, poUdostepnieniu = null, rozliczenia = null }) {
    const odp = (res, p, kod = 400) => p.then((d) => res.json({ success: true, ...d })).catch((e) => res.status(kod).json({ success: false, message: e.message }));
    const GoscieWyspy = limit;
    const PACZKA_BPS = bps;
    const MAX_POBRAN_PACZKI = maxPobran;
    let pobieraniaPaczki = 0;
    const ktoGosc = (req) => req.get('cf-connecting-ip') || req.ip || '?';
    const WYSPA_PELNA = (max) => `<!doctype html><html lang="pl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Wyspa pełna</title>
    <body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1220;color:#e2e8f0;font:16px system-ui;text-align:center;padding:16px">
    <div><div style="font-size:48px">🏝️</div><h1 style="font-size:22px">Wyspa pełna</h1><p>Na tej wyspie gra już ${max} gości — komputer Suwerena nie przyjmie więcej naraz.</p><p>Spróbuj za chwilę.</p>
    <button onclick="location.reload()" style="padding:10px 18px;border-radius:10px;border:1px solid #34d399;background:#064e3b;color:#ecfdf5;font-size:16px">↻ Spróbuj ponownie</button></div></body></html>`;
    /** Plik z ograniczoną przepustowością (Range dla nagłówków GLB, reszta strumieniem przez dławik). */
    async function wyslijDlawiony(req, res, plik, { cache = 'public, max-age=600' } = {}) {
        const st = await fs.stat(plik);
        res.type(path.extname(plik) || 'application/octet-stream');
        res.set('Cache-Control', cache); res.set('Accept-Ranges', 'bytes'); res.set('Last-Modified', st.mtime.toUTCString());
        let start = 0, koniec = st.size - 1;
        const zakres = /^bytes=(\d*)-(\d*)$/.exec(String(req.get('range') || ''));
        if (zakres && (zakres[1] || zakres[2])) {
            start = zakres[1] ? Number(zakres[1]) : Math.max(0, st.size - Number(zakres[2]));
            koniec = zakres[1] && zakres[2] ? Math.min(Number(zakres[2]), st.size - 1) : st.size - 1;
            if (start > koniec || start >= st.size) { res.set('Content-Range', `bytes */${st.size}`); return res.status(416).end(); }
            res.status(206).set('Content-Range', `bytes ${start}-${koniec}/${st.size}`);
        }
        res.set('Content-Length', String(koniec - start + 1));
        if (req.method === 'HEAD') return res.end();
        const strumien = fsSync.createReadStream(plik, { start, end: koniec });
        res.on('close', () => strumien.destroy());
        strumien.pipe(dlawik(PACZKA_BPS)).pipe(res);
    }
    app.get(/^\/wizytowka\/gra\/([a-z0-9-]{2,48})\.json$/, cors({ origin: '*' }), async (req, res) => {
        const m = await paczki.manifest(req.params[0]).catch(() => null);
        if (!m) return res.status(404).json({ success: false, message: 'Ta Katedra nie udostępnia takiej gry.' });
        // 💳 cena poza podpisem manifestu — kwotę i tak sprawdza ta Katedra przy przyjęciu zapłaty
        res.set('Cache-Control', 'no-cache'); return res.json({ ...m, cenaGRV: await paczki.cena(req.params[0]) });
    });
    app.get(/^\/wizytowka\/gra\/([a-z0-9-]{2,48})\.zip$/, cors({ origin: '*' }), async (req, res) => {
        const zip = await paczki.sciezkaZip(req.params[0]).catch(() => null);
        if (!zip) return res.status(404).json({ success: false, message: 'Ta Katedra nie udostępnia takiej gry.' });
        // 💳 paczkę płatnej gry dostaje Katedra po zapłacie — żądanie podpisane jej kluczem (RozliczeniaKatedr.mozePobrac)
        if (rozliczenia && !req.lokalny) {
            const zgoda = await rozliczenia.mozePobrac(req.params[0], { nick: req.get('x-katedra-nick'), czas: req.get('x-katedra-czas'), podpis: req.get('x-katedra-podpis') }).catch((e) => ({ tak: false, powod: e.message }));
            if (!zgoda.tak) return res.status(402).json({ success: false, message: zgoda.powod });
        }
        if (pobieraniaPaczki >= MAX_POBRAN_PACZKI) { res.set('Retry-After', '60'); return res.status(503).json({ success: false, message: `Paczkę pobiera teraz ${pobieraniaPaczki} Katedr — spróbuj za minutę (ochrona łącza Suwerena).` }); }
        pobieraniaPaczki++;
        let zwolnione = false; const zwolnij = () => { if (!zwolnione) { zwolnione = true; pobieraniaPaczki--; } };
        res.on('close', zwolnij);
        try { await wyslijDlawiony(req, res, zip, { cache: 'no-cache' }); } catch (e) { zwolnij(); if (!res.headersSent) res.status(500).json({ success: false, message: e.message }); }
    });
    app.get(/^\/wizytowka\/gra\/([a-z0-9-]{2,48})$/, (req, res) => res.redirect(301, `/wizytowka/gra/${req.params[0]}/`));
    // 🎮 Gość z telefonu (otakos.wtf → „Zagraj na tej wyspie”): sama gra, statycznie; w trybie gościa gra nie woła /api tej Katedry.
    app.get(/^\/wizytowka\/gra\/([a-z0-9-]{2,48})\/(.*)$/, cors({ origin: '*' }), async (req, res) => {
        const plik = await paczki.plikGoscia(req.params[0], req.params[1]).catch(() => null);
        if (!plik) return res.status(404).json({ success: false, message: 'Nie ma takiego pliku w udostępnionej grze.' });
        if (!req.lokalny && !GoscieWyspy.wpusc(ktoGosc(req))) { res.set('Retry-After', '60'); return res.status(503).type('html').send(WYSPA_PELNA(GoscieWyspy.max)); }
        if (/\.html$/i.test(plik)) { res.set('Cache-Control', 'no-cache'); return res.sendFile(plik); }
        try { return await wyslijDlawiony(req, res, plik); } catch (e) { if (!res.headersSent) res.status(500).json({ success: false, message: e.message }); }
    });
    // 👥 Plac obecności (services/PlacObecnosci.js): meldunki pozycji graczy udostępnionej gry — w pamięci, bez modeli.
    const Plac = plac ?? utworzPlac({ max: GoscieWyspy.max + 1, czyCialo: async (gra, plik) => !!(await paczki.plikGoscia(gra, `assety/${plik}`)) });
    const corsPlacu = cors({ origin: '*', methods: ['POST', 'OPTIONS'], allowedHeaders: ['Content-Type'] });
    app.options(/^\/wizytowka\/plac\/([a-z0-9-]{2,48})(\/wyjdz)?$/, corsPlacu);
    app.post(/^\/wizytowka\/plac\/([a-z0-9-]{2,48})$/, corsPlacu, async (req, res) => {
        if (!(await paczki.udostepniona(req.params[0]).catch(() => false))) return res.status(404).json({ success: false, message: 'Ta Katedra nie udostępnia takiej gry — placu nie ma.' });
        if (JSON.stringify(req.body ?? {}).length > 2000) return res.status(413).json({ success: false, message: 'Meldunek za duży.' });
        try { const w = await Plac.melduj(req.params[0], ktoGosc(req), req.body ?? {}); return res.status(w.pelny ? 503 : 200).json({ success: !w.pelny, ...w }); }
        catch (e) { return res.status(400).json({ success: false, message: e.message }); }
    });
    app.post(/^\/wizytowka\/plac\/([a-z0-9-]{2,48})\/wyjdz$/, corsPlacu, (req, res) => res.json({ success: true, wyszedl: Plac.wyjdz(req.params[0], ktoGosc(req), req.body?.id) }));
    app.get('/api/gry', async (_req, res) => {
        try { res.json({ success: true, nick: await nick(), gry: await paczki.lista(), goscie: { aktywni: GoscieWyspy.aktywni(), max: GoscieWyspy.max }, plac: Plac.stan(), paczka: { kbps: PACZKA_BPS / 1024, pobrania: MAX_POBRAN_PACZKI } }); }
        catch (e) { res.status(500).json({ success: false, message: e.message }); }
    });
    app.post('/api/gry/udostepnij', async (req, res) => {
        try {
            const gra = String(req.body?.gra ?? '');
            const { manifest: m, wpis } = await paczki.udostepnij(gra, { cenaGRV: req.body?.cenaGRV ?? 333 });
            // 🛒 wpis w Marketplace tej Katedry — UCZCIWIE: przelewu GRV między Katedrami jeszcze nie ma (etap 4)
            const rynek = await wczytajRynek();
            const opis = `Gra Katedry „${m.autor}” jako podpisana paczka (${m.wersja}, ${Math.round(m.bajtow / 1048576)} MB). Instaluje się w Katedrze grającego i tam się liczy. Płatność: przelew GRV między Katedrami z pokwitowaniami podpisanymi przez obie (Marketplace → 🏝️ Gry → Kup i zainstaluj).`;
            const payload = { gra, nick: m.autor, wersja: m.wersja, paczka: `/wizytowka/gra/${gra}.zip`, manifest: `/wizytowka/gra/${gra}.json`, instaluj: { nick: m.autor, gra }, platnosc: 'przelew-katedr' };
            let produkt = rynek.products.find((p) => p.module === 'teterhia' && p.type === 'gra' && p.payload?.gra === gra && p.payload?.nick === m.autor);
            if (produkt) Object.assign(produkt, { name: m.nazwa, desc: opis, priceGrv: wpis.cenaGRV, payload });
            else { produkt = { id: `teterhia-gra-${gra}-${Date.now().toString(36)}`.slice(0, 60), module: 'teterhia', type: 'gra', name: m.nazwa, desc: opis, priceGrv: wpis.cenaGRV, creator: m.autor, votes: 0, createdAt: Date.now(), payload }; rynek.products.push(produkt); }
            await zapiszRynek();
            await paczki.ustawProdukt(gra, produkt.id);
            if (poUdostepnieniu) void Promise.resolve().then(poUdostepnieniu).catch((e) => console.warn('[Gry] po udostępnieniu:', e.message));
            res.json({ success: true, manifest: m, wpis: { ...wpis, produkt: produkt.id }, produkt });
        } catch (e) { res.status(400).json({ success: false, message: e.message }); }
    });
    app.delete('/api/gry/udostepnij/:gra', async (req, res) => {
        try {
            const byl = await paczki.wycofaj(req.params.gra);
            if (byl?.produkt) { const rynek = await wczytajRynek(); rynek.products = rynek.products.filter((p) => p.id !== byl.produkt); await zapiszRynek(); }
            res.json({ success: true, wycofano: byl });
        } catch (e) { res.status(400).json({ success: false, message: e.message }); }
    });
    app.get('/api/gry/siec', (_req, res) => odp(res, paczki.wSieci().then((katedry) => ({ katedry })), 502));
    // ── 💳 krok 4: przelew GRV między Katedrami (services/RozliczeniaKatedr.js) ──
    // publicznie (Straż: SCIEZKA_PLATNOSCI): zlecenie innej Katedry → pokwitowanie albo odmowa z powodem
    app.options(/^\/wizytowka\/gra\/([a-z0-9-]{2,48})\/platnosc$/, corsPlacu);
    app.post(/^\/wizytowka\/gra\/([a-z0-9-]{2,48})\/platnosc$/, corsPlacu, async (req, res) => {
        if (!rozliczenia) return res.status(404).json({ success: false, odrzucone: true, powod: 'Ta Katedra nie przyjmuje płatności.' });
        if (JSON.stringify(req.body ?? {}).length > 4000) return res.status(413).json({ success: false, odrzucone: true, powod: 'Zlecenie za duże.' });
        if (req.body?.zlecenie?.gra !== req.params[0]) return res.status(409).json({ success: false, odrzucone: true, powod: 'Zlecenie dotyczy innej gry niż adres.' });
        try { const w = await rozliczenia.przyjmij(req.body ?? {}); return res.status(w.odrzucone ? 409 : 200).json({ success: !w.odrzucone, ...w }); }
        catch (e) { return res.status(500).json({ success: false, message: e.message }); }
    });
    // przy maszynie: oferta (cena, czy zapłacone), kup = zapłać i zainstaluj, stan rozliczeń, ponowienie
    app.get('/api/gry/oferta', (req, res) => odp(res, paczki.oferta(req.query.nick, req.query.gra).then(async ({ m, cena }) => ({ oferta: { gra: m.gra, nazwa: m.nazwa, wersja: m.wersja, bajtow: m.bajtow, rozmiary: m.rozmiary ?? null, autor: m.autor, cenaGRV: cena, zaplacone: rozliczenia ? await rozliczenia.zaplacone(m.autor, m.gra) : false } })), 502));
    app.post('/api/gry/kup', async (req, res) => {
        try {
            const { m, cena } = await paczki.oferta(req.body?.nick, req.body?.gra);
            if (cena == null) throw new Error('Manifest nie podaje ceny — ta Katedra ma starszą wersję mostu.');
            let zakup = null;
            if (cena > 0) {
                if (Number(req.body?.kwota) !== cena) throw new Error(`Cena to ${cena} GRV (potwierdziłeś ${req.body?.kwota}) — potwierdź jeszcze raz.`);
                if (!rozliczenia) throw new Error('Rozliczenia nie są włączone w tej Katedrze.');
                zakup = await rozliczenia.zaplac({ sprzedawca: m.autor, gra: m.gra, kwota: cena });
                if (zakup.stan !== 'potwierdzona') return res.status(zakup.stan === 'zwrot' ? 409 : 202).json({ success: false, zakup, message: zakup.blad });
            }
            res.json({ success: true, zakup, gra: await paczki.instaluj({ nick: m.autor, gra: m.gra }) });
        } catch (e) { res.status(400).json({ success: false, message: e.message }); }
    });
    app.get('/api/gry/rozliczenia', (_req, res) => odp(res, rozliczenia ? rozliczenia.stan() : Promise.resolve({ zakupy: [], sprzedaz: [] }), 500));
    app.post('/api/gry/rozliczenia/:id/ponow', (req, res) => odp(res, rozliczenia ? rozliczenia.ponow(req.params.id).then((zakup) => ({ zakup })) : Promise.reject(new Error('Rozliczenia wyłączone.'))));
    app.post('/api/gry/instaluj', async (req, res) => {
        try { res.json({ success: true, gra: await paczki.instaluj({ nick: req.body?.nick, gra: req.body?.gra }) }); }
        catch (e) { res.status(400).json({ success: false, message: e.message }); }
    });
    // 🏝️ Wyspa gospodarza dla gry gracza (?katedra=<nick>): adresy plików z tunelu gospodarza + event z rejestru — bez /api gospodarza
    app.get('/api/gry/gospodarz/:nick', (req, res) => odp(res, paczki.gospodarz(String(req.params.nick).toLowerCase(), { gra: req.query.gra ? String(req.query.gra) : null }).then((gospodarz) => ({ gospodarz })), 502));
}

export default { utworzPaczkiGier, zamontujTrasyGier, skrotListy, trescListy, oczyscListe, utworzLimitGosci, spakujKatalog, rozpakujBezpiecznie, trescManifestu, wersjaZDaty, katalogInstalacji, dlawik, ID_GRY, MAX_BAJTOW };
