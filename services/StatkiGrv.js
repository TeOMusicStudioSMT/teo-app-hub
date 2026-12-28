/**
 * ⛵ STATKI GRV — węzeł statku w Skarbcu (Suweren 2026-12-27: „każdy zbudowany statek jest węzłem GRV… wycena rośnie z historią…
 * pływamy dokładnie tym modelem”; tantiemy twórcy projektu 10%; statek ma trzy próby, a kapitan rozbitego pływa i czeka na ratunek).
 *
 * KSIĘGA, NIE TABELA: plik trzyma podpisane wpisy jeden za drugim (jak WlasnoscPrzedmiotow.js), a węzeł statku składa się z nich od
 * nowa przy każdym odczycie. Statek jest tam, gdzie mówi ostatni wpis, więc nie pływa w dwóch grach naraz. Przerobiony plik = odmowa.
 *
 *   wodowanie   Stocznia w Teterhii oddaje gotowy statek (moduły i nazwa; historia zaczyna się pusta)
 *   portal      port → morze i z powrotem
 *   dziennik    gra dosyła nowe wpisy historii, moduły i dziury w kadłubie
 *   rozbicie    ostatnia próba przegrana: statek zostaje na dnie na zawsze, kapitan dryfuje
 *   ratunek     kapitan wyłowiony
 *
 * ⚠️ JEDNO ŹRÓDŁO ZASAD: moduły, statystyki, dorobek i wycenę liczy kod gry (`one-jo-puso/src/statek/statekGrv.ts`), nie kopia tutaj.
 * ⚠️ HISTORIA TO DEKLARACJA GRY z przeglądarki Suwerena. Dlatego most bierze najwyżej 20 wpisów naraz i 60 na godzinę na statek,
 *    a wycenę liczy sam. Wycena nie jest saldem: żaden GRV się od niej nie rusza.
 *   sprzedaz    statek odpłynął do innej Katedry (services/SklepStatkow.js); u nas zostaje ślad
 *   kupno       statek przypłynął z aktem własności; twórca projektu i jego 10% płyną razem z nim
 */
import crypto from 'crypto';
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';

export const PORT = 'teterhia-wieczna-saga', MORZE = 'one-jo-puso', TANTIEMY_PROCENT = 10;
export const NARAZ = 20, NA_GODZINE = 60, FLOTA = 12;
const RODZAJE = new Set(['wodowanie', 'portal', 'dziennik', 'rozbicie', 'ratunek', 'sprzedaz', 'kupno']), ID = /^statek-[0-9a-f]{12}$/, POLA = ['lp', 'id', 'rodzaj', 'wlasciciel', 'dane', 'czas', 'poprzedni'];
const MORZE_ID = /^[a-z0-9-]{3,40}$/;
const blad = (status, message) => Object.assign(new Error(message), { status });
export const skrotWpisu = (w) => crypto.createHash('sha256').update(JSON.stringify(POLA.map((k) => w[k])), 'utf8').digest('hex');
export const trescWpisu = (w) => `otakos-statek\n${w.skrot}`;

/** 💰 Podział ceny przy odsprzedaży. Twórca dostaje 10% w całych GRV; gdy sprzedaje sam twórca, tantiem nie ma. */
export function podzialCeny(cena, { tworca, sprzedawca, procent = TANTIEMY_PROCENT }) {
    if (!Number.isInteger(cena) || cena < 1) throw blad(400, 'Cena musi być całkowitą liczbą GRV, co najmniej 1.');
    const dlaTworcy = tworca && tworca !== sprzedawca ? Math.round((cena * procent) / 100) : 0; return { cena, tworca: dlaTworcy, sprzedawca: cena - dlaTworcy, procent };
}

/** Zasady prosto z gry. Po przebudowie gry (nowy czas pliku) czytane są od nowa. */
export async function zasadyStatku(katalogGry) {
    const plik = path.join(katalogGry, 'src', 'statek', 'statekGrv.ts'); let s; try { s = await fs.stat(plik); } catch { throw blad(404, `Nie widzę zasad statku w One Jo-Puso (${plik}).`); }
    const Z = await import(`${new URL(`file:///${path.resolve(plik).replace(/\\/g, '/').replace(/^\/+/, '')}`).href}?t=${Math.round(s.mtimeMs)}`); if (typeof Z.uszkodz !== 'function') throw blad(409, 'One Jo-Puso ma starszy format statku. Zaktualizuj grę.'); return Z;
}

/** Wpisy historii z gry dopisane do statku. Te, które Skarbiec już zna (numer), wypadają. */
function dolicz(Z, statek, wpisy) {
    let s = statek; for (const w of [...wpisy].sort((a, b) => a.nr - b.nr)) { if (w.nr <= (s.historia.wpisy.at(-1)?.nr ?? 0)) continue; s = Z.dopisz(s, w); s.historia.wpisy.at(-1).nr = w.nr; } return s;
}
const CO = (Z) => new Set([...Object.keys(Z.DOROBEK), 'modul', 'morze', 'kapitan', 'uszkodzenie', 'naprawa']);
function oczyscWpisy(Z, l, teraz) {
    if (!Array.isArray(l)) return []; if (l.length > NARAZ) throw blad(400, `Naraz najwyżej ${NARAZ} wpisów historii.`); const zna = CO(Z);
    return l.map((w) => { const t = Date.parse(w?.kiedy); if (!Number.isInteger(w?.nr) || w.nr < 2 || !zna.has(w.co) || !/^[a-z0-9-]{3,40}$/.test(w.morze ?? '') || typeof w.opis !== 'string' || Number.isNaN(t) || t > teraz + 300_000) throw blad(400, 'Wpis historii ma zły kształt.'); return { nr: w.nr, kiedy: new Date(t).toISOString(), co: w.co, morze: w.morze, opis: w.opis.replace(/[<>\u0000-\u001f]/g, '').slice(0, 140) }; });
}

/** Składa węzły z księgi i sprawdza cały łańcuch. Rzuca przy pierwszej niezgodności. */
export function zlozStatki(wpisy, Z) {
    const wezly = new Map(); let poprzedni = null;
    wpisy.forEach((w, i) => {
        const zle = (co) => blad(500, `Księga statków jest niespójna we wpisie ${i + 1}: ${co}. Nic nie zmieniam.`), n = wezly.get(w?.id), d = w?.dane;
        if (!w || w.lp !== i + 1 || w.poprzedni !== poprzedni || w.skrot !== skrotWpisu(w)) throw zle('łańcuch się nie zgadza'); if (!RODZAJE.has(w.rodzaj)) throw zle('nieznany rodzaj wpisu'); if (w.rodzaj === 'kupno' ? n && n.stan !== 'sprzedany' : (w.rodzaj === 'wodowanie') === !!n) throw zle('statek bez wodowania albo zwodowany dwa razy');
        if (w.rodzaj === 'wodowanie') wezly.set(w.id, { rodzaj: 'grv-statek-wezel', wersja: 1, wlasciciel: w.wlasciciel, projekt: { tworca_katedra: w.wlasciciel, tantiemy_procent: d.tantiemy_procent }, stan: 'w-porcie', miejsce: PORT, od: w.czas, kapitan: null, statek: Z.przelicz({ ...Z.nowyStatek({ id: w.id, nazwa: d.nazwa, morze: d.morze, kiedy: w.czas, tworca: w.wlasciciel }), moduly: d.moduly }) });
        else if (w.rodzaj === 'kupno') wezly.set(w.id, { rodzaj: 'grv-statek-wezel', wersja: 1, wlasciciel: w.wlasciciel, projekt: d.projekt, stan: 'w-porcie', miejsce: PORT, od: w.czas, kapitan: null, kupiony: { od: d.od, cena: d.cena, kiedy: w.czas }, statek: Z.przelicz(d.statek) });
        else if (w.rodzaj === 'sprzedaz') { if (n.stan !== 'w-porcie') throw zle('sprzedany statek nie stał w porcie'); Object.assign(n, { stan: 'sprzedany', miejsce: null, od: w.czas, wlasciciel: d.kupujacy, sprzedany: { oferta: d.oferta, cena: d.cena } }); }
        else if (w.rodzaj === 'portal') { if (n.stan === 'sprzedany') throw zle('ten statek jest już cudzy'); if (n.stan === 'rozbity' || n.miejsce !== d.z) throw zle('statek był gdzie indziej'); Object.assign(n, { miejsce: d.do, od: w.czas, stan: d.do === PORT ? 'w-porcie' : 'w-rejsie' }); }
        else if (w.rodzaj === 'dziennik' || w.rodzaj === 'rozbicie') { if (n.stan !== 'w-rejsie') throw zle('dziennik statku, który nie jest na morzu'); n.statek = Z.przelicz({ ...dolicz(Z, n.statek, d.wpisy), nazwa: d.nazwa, moduly: d.moduly, uszkodzenia: d.uszkodzenia }); if (w.rodzaj === 'rozbicie') Object.assign(n, { stan: 'rozbity', od: w.czas, kapitan: { stan: 'dryfuje', morze: d.morze, od: w.czas } }); }
        else { if (n.kapitan?.stan !== 'dryfuje') throw zle('nie ma kogo ratować'); n.kapitan = { ...n.kapitan, stan: 'uratowany', kiedy: w.czas, przez: d.przez ?? w.wlasciciel }; }
        const b = Z.bledyStatku(wezly.get(w.id).statek); if (b.length) throw zle(b[0]); poprzedni = w.skrot;
    }); return wezly;
}

/** @param cfg {katalog, katalogApek, katalogGry?, nick(), klucz(), podpisz(tekst), szyna, teraz?()} */
export function utworzStatki(cfg) {
    const PLIK = path.join(cfg.katalog, 'statki-grv.json'), teraz = cfg.teraz ?? (() => Date.now()), zasady = () => zasadyStatku(cfg.katalogGry ?? path.join(cfg.katalogApek, MORZE)); let kolejka = Promise.resolve();
    const poKolei = (f) => { const p = kolejka.then(f); kolejka = p.catch(() => {}); return p; };
    async function wczytaj() {
        const Z = await zasady(); let s; try { s = await fs.readFile(PLIK, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return { Z, wpisy: [], wezly: new Map() }; throw e; }
        let d; try { d = JSON.parse(s); } catch { d = null; } if (!Array.isArray(d?.wpisy)) throw blad(500, 'Księga statków (statki-grv.json) jest nieczytelna. Nic nie zmieniam.'); return { Z, wpisy: d.wpisy, wezly: zlozStatki(d.wpisy, Z) };
    }
    async function dopisz(k, id, rodzaj, dane) {
        const nick = await cfg.nick(); if (!nick) throw blad(409, 'Katedra nie ma nicku. Ustaw go w karcie Wystawy (🪪 Wizytówka), bo statek ma twórcę.');
        const w = { lp: k.wpisy.length + 1, id, rodzaj, wlasciciel: nick, dane, czas: new Date(teraz()).toISOString(), poprzedni: k.wpisy.at(-1)?.skrot ?? null }; w.skrot = skrotWpisu(w); w.podpis = await cfg.podpisz(trescWpisu(w));
        const wpisy = [...k.wpisy, w], wezly = zlozStatki(wpisy, k.Z); await fs.mkdir(cfg.katalog, { recursive: true }); const tmp = `${PLIK}.nowy`; await fs.writeFile(tmp, JSON.stringify({ wpisy }, null, 1), 'utf8'); await fs.rename(tmp, PLIK); return wezly.get(id);
    }
    const jestGra = (g) => [PORT, MORZE].includes(g) && fsSync.existsSync(path.join(cfg.katalogApek, g, 'dist', 'index.html')), wiesc = (tresc, dane) => { Promise.resolve(cfg.szyna?.nadaj?.({ agent: 'bilans', rodzaj: 'statek', tresc, dane })).catch(() => {}); };
    const wez = (k, id) => { const n = ID.test(id ?? '') ? k.wezly.get(id) : null; if (!n) throw blad(404, 'Tego statku nie ma w Skarbcu.'); return n; };
    /** Stan z gry sprawdzony zasadami gry. */
    function zGry(k, n, x) {
        const od = teraz() - 3_600_000, zGodziny = k.wpisy.filter((w) => w.id === n.statek.id && Date.parse(w.czas) > od).reduce((s, w) => s + (w.dane?.wpisy?.length ?? 0), 0), ost = n.statek.historia.wpisy.at(-1)?.nr ?? 0;
        const wpisy = oczyscWpisy(k.Z, x?.wpisy, teraz()).filter((w) => w.nr > ost); if (zGodziny + wpisy.length > NA_GODZINE) throw blad(429, 'Za dużo wpisów naraz. Skarbiec przyjmie resztę za godzinę.');
        const dane = { nazwa: x?.nazwa ?? n.statek.nazwa, moduly: Object.fromEntries(k.Z.MIEJSCA.map((m) => [m, x?.moduly?.[m] ?? n.statek.moduly[m]])), uszkodzenia: x?.uszkodzenia ?? n.statek.uszkodzenia, wpisy }, b = k.Z.bledyStatku({ ...n.statek, ...dane }); if (b.length) throw blad(400, `Statek z gry się nie zgadza: ${b[0]}.`); return dane;
    }
    return {
        async katalog() { const Z = await zasady(); return { materialy: Z.MATERIALY.map((m) => ({ id: m, nazwa: Z.nazwaMaterialu(m) })), miejsca: Z.MIEJSCA, moduly: Z.MODULY, proby: Z.PROBY, tantiemy_procent: TANTIEMY_PROCENT, flota: FLOTA }; },
        async lista({ w } = {}) { const { wezly } = await poKolei(wczytaj); return [...wezly.values()].filter((n) => n.stan !== 'sprzedany' && (!w || (n.miejsce === w && n.stan !== 'rozbity'))); },
        async wezel(id) { return wez(await poKolei(wczytaj), id); },
        /** Metryka = wpis wodowania podpisany przez twórcę. Płynie ze statkiem, więc nikt nie dopisze się jako twórca. */
        async metryka(id) { const k = await poKolei(wczytaj); wez(k, id); const w = [...k.wpisy].reverse().find((x) => x.id === id && ['wodowanie', 'kupno'].includes(x.rodzaj)); return w.rodzaj === 'wodowanie' ? w : w.dane.metryka; },
        /** Statek odchodzi do innej Katedry. Drugi raz z tą samą ofertą = nic nowego. */
        sprzedaj({ id, oferta, kupujacy, cena }) { return poKolei(async () => { const k = await wczytaj(), n = wez(k, id); if (n.stan === 'sprzedany') { if (n.sprzedany.oferta !== oferta) throw blad(409, 'Ten statek kupił już ktoś inny.'); return n; } if (n.stan !== 'w-porcie') throw blad(409, 'Sprzedać można tylko statek, który stoi w porcie.'); const w = await dopisz(k, id, 'sprzedaz', { oferta, kupujacy, cena }); wiesc(`⛵💰 „${n.statek.nazwa}” kupiła Katedra „${kupujacy}” za ${cena} GRV.`, { id }); return w; }); },
        /** Kupiony statek cumuje u nas. Akt sprawdził już Sklep Statków; tu pilnujemy kształtu statku. */
        przyjmij({ statek, projekt, metryka, od, cena, oferta }) { return poKolei(async () => { const k = await wczytaj(), jest = k.wezly.get(statek?.id); if (k.wpisy.some((w) => w.rodzaj === 'kupno' && w.dane.oferta === oferta)) return { wezel: jest, nowy: false }; if (jest && jest.stan !== 'sprzedany') return { wezel: jest, nowy: false }; const b = k.Z.bledyStatku(statek); if (b.length) throw blad(400, `Akt opisuje statek, którego nie da się wpuścić do portu: ${b[0]}.`); const w = await dopisz(k, statek.id, 'kupno', { statek: k.Z.przelicz(statek), projekt, metryka, od, cena, oferta }); wiesc(`⛵ Do portu wpłynął „${statek.nazwa}” kupiony od Katedry „${od}”.`, { id: statek.id }); return { wezel: w, nowy: true }; }); },
        /** Czy statek z tej oferty już u nas zacumował (choćby potem popłynął dalej). */
        async odebrany(oferta) { return (await poKolei(wczytaj)).wpisy.some((w) => w.rodzaj === 'kupno' && w.dane.oferta === oferta); },
        async historia(id) { const k = await poKolei(wczytaj); wez(k, id); const p = crypto.createPublicKey({ key: Buffer.from(await cfg.klucz(), 'base64'), format: 'der', type: 'spki' }); return k.wpisy.filter((w) => w.id === id).map((w) => ({ ...w, podpisZgodny: crypto.verify(null, Buffer.from(trescWpisu(w), 'utf8'), p, Buffer.from(w.podpis ?? '', 'base64')) })); },
        /** `klucz` nadaje gra: ta sama prośba drugi raz oddaje ten sam statek, zamiast budować bliźniaka. */
        zwoduj({ nazwa, moduly, klucz } = {}) { return poKolei(async () => {
            if (!/^[0-9a-f]{12}$/.test(klucz ?? '')) throw blad(400, 'Brak klucza budowy (12 znaków hex).'); const k = await wczytaj(), id = `statek-${klucz}`, jest = k.wezly.get(id); if (jest) return { wezel: jest, nowy: false }; if ([...k.wezly.values()].filter((n) => !['rozbity', 'sprzedany'].includes(n.stan)).length >= FLOTA) throw blad(409, `Flota ma już ${FLOTA} statków.`);
            const morze = 'morze-pierwszej-mgly', proba = { ...k.Z.nowyStatek({ id, nazwa: String(nazwa ?? '').trim(), morze, kiedy: new Date(teraz()).toISOString() }), moduly: Object.fromEntries(k.Z.MIEJSCA.map((m) => [m, moduly?.[m]])) }, b = k.Z.bledyStatku(proba); if (b.length) throw blad(400, `Tego statku nie da się zwodować: ${b.join('; ')}.`);
            const n = await dopisz(k, id, 'wodowanie', { nazwa: proba.nazwa, moduly: proba.moduly, morze, tantiemy_procent: TANTIEMY_PROCENT }); wiesc(`⛵ Stocznia zwodowała statek „${n.statek.nazwa}”, wycena ${n.statek.wycena_grv} GRV.`, { id }); return { wezel: n, nowy: true }; }); },
        portal({ id, z, do: cel } = {}) { return poKolei(async () => { const k = await wczytaj(), n = wez(k, id); if (!jestGra(cel)) throw blad(404, 'Gry po drugiej stronie portalu nie ma w tej Katedrze.'); if (n.stan === 'rozbity') throw blad(409, 'Ten statek leży na dnie.'); if (n.stan === 'sprzedany') throw blad(409, 'Ten statek ma już innego właściciela.'); if (await cfg.naSprzedaz?.(id)) throw blad(409, `„${n.statek.nazwa}” stoi w Sklepie Statków. Zdejmij ofertę, a wypłynie.`); if (n.miejsce === cel) return { wezel: n }; if (n.miejsce !== z) throw blad(409, 'Statek jest teraz gdzie indziej.');
            if (cel === MORZE) { const inny = [...k.wezly.values()].find((x) => x.stan === 'w-rejsie'); if (inny) throw blad(409, `Na morzu jest już „${inny.statek.nazwa}”. Najpierw wróć nim do portu.`); } const w = await dopisz(k, id, 'portal', { z, do: cel }); wiesc(cel === MORZE ? `🌀 „${n.statek.nazwa}” wypływa na morza One Jo-Puso.` : `🌀 „${n.statek.nazwa}” wraca do portu.`, { id }); return { wezel: w }; }); },
        dziennik(x = {}) { return poKolei(async () => { const k = await wczytaj(), n = wez(k, x.id); if (n.stan !== 'w-rejsie') throw blad(409, 'Tego statku nie ma teraz na morzu.'); const d = zGry(k, n, x); if (!d.wpisy.length && d.nazwa === n.statek.nazwa && d.uszkodzenia === n.statek.uszkodzenia && k.Z.MIEJSCA.every((m) => d.moduly[m] === n.statek.moduly[m])) return { wezel: n }; return { wezel: await dopisz(k, x.id, 'dziennik', d) }; }); },
        rozbij(x = {}) { return poKolei(async () => { const k = await wczytaj(), n = wez(k, x.id), ladunek = async () => { try { return await cfg.poRozbiciu?.({ id: x.id, nazwa: n.statek.nazwa, morze: x.morze, x: x.x, z: x.z }); } catch (e) { return { blad: e.message }; } }; if (n.stan === 'rozbity') return { wezel: n, ladunek: MORZE_ID.test(x.morze ?? '') ? await ladunek() : null }; if (n.stan !== 'w-rejsie') throw blad(409, 'Tego statku nie ma teraz na morzu.'); if (!MORZE_ID.test(x.morze ?? '')) throw blad(400, 'Brak morza, na którym zatonął.'); const d = zGry(k, n, x), w = await dopisz(k, x.id, 'rozbicie', { ...d, morze: x.morze }); wiesc(`🛟 „${n.statek.nazwa}” zatonął. Kapitan dryfuje gdzieś na morzu.`, { id: x.id }); return { wezel: w, ladunek: await ladunek() }; }); },
        /** `przez` podaje tylko most (CudziKapitanowie), gdy kapitana wyłowiła inna Katedra. Trasa go nie przepuszcza. */
        ratunek({ id } = {}, przez = null) { return poKolei(async () => { const k = await wczytaj(), n = wez(k, id); if (n.kapitan?.stan === 'uratowany') return { wezel: n }; if (!n.kapitan) throw blad(409, 'Kapitan tego statku nie potrzebuje ratunku.'); const w = await dopisz(k, id, 'ratunek', przez ? { przez } : {}); wiesc(`🛟 Kapitan statku „${n.statek.nazwa}” wyłowiony${przez ? ` przez Katedrę „${przez}”` : ''}.`, { id }); return { wezel: w }; }); },
    };
}

/** Trasy — PRZED `/api/grv/:id`. Tylko maszyna Suwerena: wpisy podpisuje klucz Katedry. */
export function zamontujTrasyStatkow(app, S) {
    const trasa = (f) => async (req, res) => { if (req.lokalny === false) return res.status(403).json({ success: false, message: 'Statki prowadzi tylko maszyna Suwerena.' }); try { res.json({ success: true, ...await f(req) }); } catch (e) { res.status(e.status ?? 500).json({ success: false, message: e.message }); } };
    app.get('/api/grv/statki', trasa(async (req) => ({ statki: await S.lista({ w: req.query.w && String(req.query.w) }) }))); app.get('/api/grv/statki/katalog', trasa(() => S.katalog())); app.get('/api/grv/statki/:id/historia', trasa(async (req) => ({ wpisy: await S.historia(req.params.id) })));
    for (const [t, f] of [['wodowanie', 'zwoduj'], ['portal', 'portal'], ['dziennik', 'dziennik'], ['rozbicie', 'rozbij'], ['ratunek', 'ratunek']]) app.post(`/api/grv/statki/${t}`, trasa((req) => S[f](req.body ?? {})));
}
