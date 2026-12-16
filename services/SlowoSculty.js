/**
 * ✨ Słowo w bryłę (Światy Katedry, Ołtarz Słowa w Mini Katedrze): gracz wpisuje słowo-klucz, most oddaje gotowy GLB.
 *
 * Bryła NIE powstaje z samego słowa: każde słowo to przepis `.sculta` w warsztacie (`<przepisy>/<slowo>.sculta`),
 * napisany i obejrzany jak bryły pokoi. Nieznane słowo = 404 z listą słów, które most zna (żadnego zgadywania).
 *
 * ⚖️ Sculta jest na GPL-3.0 (CLAUDE.md: tylko warsztat, nigdy w kodzie gry). Dlatego most NICZEGO z niej nie importuje:
 * uruchamia ZAINSTALOWANY program jako osobny proces (`OTAKOS_SCULTA`, domyślnie `_OtakOs_AI/sculta-warsztat/node_modules/
 * sculta-3d/bin/sculta.mjs`), a przepisy leżą poza repozytoriami. Brak programu = 503 z powodem.
 *
 * Pamięć: `<pamiec>/<slowo>-<sha8 przepisu>.glb` — poprawiony przepis to nowa bryła, to samo słowo drugi raz = plik od razu.
 * Sculta liczy jedna naraz (limit czasu), dwa zapytania o to samo słowo czekają na jedno liczenie.
 * Zmierzone 2026-12-15 (lokalna instalacja 0.4.7, bez npx): 0,4 s na słowo; przez npx ~1,4 s.
 *
 * 🆕 Wolne słowo (Fala 1, F1b, 2026-12-16): nieznane słowo = 404 z `nowe: true`; gra pyta model AI gracza (w przeglądarce
 * — klucz chmury nie trafia do mostu) o przepis JSON i odsyła `{slowo, przepis}`. Most sprawdza go ściśle
 * (services/PrzepisSlowa.js), SAM składa `.sculta` i zapamiętuje przepis w `<wlasne>/<slowo>.json` — to samo słowo drugi
 * raz bierze się stąd, bez modelu. Zły przepis = 422 z listą błędów (gra daje modelowi jedną poprawkę), a gdy i ta
 * zawiedzie: `{slowo, zalazek: true}` = kryształ z hasza słowa (nie zapisywany — następnym razem model spróbuje znowu).
 * Nowe rzeźby (przepis, zalążek): najwyżej `naMinute` (6) na minutę → 429; własnych słów najwyżej `maksWlasnych` (500).
 * Słowa z warsztatu zawsze wygrywają z przepisem od modelu.
 */
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { sprawdzPrzepis, skompiluj, zalazek } from './PrzepisSlowa.js';

export const WZOR_SLOWA = /^[a-z0-9][a-z0-9-]{0,31}$/;
const POLSKIE = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };

/** „  Kielich ” → `kielich`; polskie litery bez ogonków („Łódź” → `lodz`). Zły kształt = null. */
export function naSlowo(v) {
    if (typeof v !== 'string') return null;
    const s = v.trim().toLowerCase().replace(/[ąćęłńóśźż]/g, (z) => POLSKIE[z]).replace(/\s+/g, '-');
    return WZOR_SLOWA.test(s) ? s : null;
}

const blad = (kod, message, extra = {}) => Object.assign(new Error(message), { kod, ...extra });

export function utworzSlowoSculty(cfg = {}) {
    const przepisy = cfg.przepisy;
    const program = cfg.program;
    const pamiec = cfg.pamiec;
    const limitMs = cfg.limitMs ?? 20_000;
    const wlasne = cfg.wlasne ?? (pamiec ? path.join(pamiec, 'wlasne') : null);
    const naMinute = cfg.naMinute ?? 6;
    const maksWlasnych = cfg.maksWlasnych ?? 500;
    const zegar = cfg.zegar ?? (() => Date.now());
    const rzezby = [];
    const uruchom = cfg.uruchom ?? ((przepis, wyjscie) => new Promise((ok, zle) => {
        execFile(process.execPath, [program, 'eval', '--scene', '--out', wyjscie, przepis], { timeout: limitMs, windowsHide: true }, (e, _out, err) => {
            if (e) zle(new Error(`Sculta: ${e.killed ? `przekroczony limit ${limitMs / 1000} s` : (String(err || e.message).trim().split('\n').slice(-3).join(' ') || e.message)}`));
            else ok();
        });
    }));
    let kolejka = Promise.resolve();
    const wToku = new Map();

    const programJest = () => !!cfg.uruchom || (!!program && fsSync.existsSync(program));

    async function slowa() {
        const pliki = await fs.readdir(przepisy).catch(() => []);
        return pliki.filter((f) => f.endsWith('.sculta')).map((f) => f.slice(0, -7)).filter((s) => WZOR_SLOWA.test(s)).sort();
    }

    async function slowaWlasne() {
        if (!wlasne) return [];
        const pliki = await fs.readdir(wlasne).catch(() => []);
        return pliki.filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).filter((s) => WZOR_SLOWA.test(s)).sort();
    }

    async function stan() {
        return { slowa: await slowa(), wlasne: await slowaWlasne(), program: programJest(), powod: programJest() ? null : `nie ma programu Sculty (${program ?? 'OTAKOS_SCULTA'})` };
    }

    /** Nowa rzeźba (przepis od modelu albo zalążek) — limit na minutę. */
    function wolnoRzezbic() {
        const teraz = zegar();
        while (rzezby.length && teraz - rzezby[0] > 60_000) rzezby.shift();
        if (rzezby.length >= naMinute) throw blad(429, `Ołtarz odpoczywa: najwyżej ${naMinute} nowych brył na minutę.`);
        rzezby.push(teraz);
    }

    /** Tekst `.sculta` → GLB w pamięci (ten sam tekst = ten sam plik). `plikPrzepisu` = gotowy plik warsztatu. */
    async function wyrzezb(slowo, tresc, plikPrzepisu, przed) {
        const sha = crypto.createHash('sha256').update(tresc).digest('hex').slice(0, 8);
        const plik = path.join(pamiec, `${slowo}-${sha}.glb`);
        if (fsSync.existsSync(plik)) return { slowo, plik, sha, ms: 0, zPamieci: true };
        if (!programJest()) throw blad(503, `Ołtarz milczy: nie ma programu Sculty (${program ?? 'OTAKOS_SCULTA'}).`);
        if (wToku.has(plik)) return wToku.get(plik);
        przed?.();
        const praca = (kolejka = kolejka.catch(() => {}).then(async () => {
            await fs.mkdir(pamiec, { recursive: true });
            let zrodlo = plikPrzepisu;
            if (!zrodlo) {
                const katalog = path.join(pamiec, 'przepisy');
                await fs.mkdir(katalog, { recursive: true });
                zrodlo = path.join(katalog, `${slowo}-${sha}.sculta`);
                await fs.writeFile(zrodlo, tresc);
            }
            const tymczasowy = `${plik}.${process.pid}.tmp.glb`;
            const t0 = Date.now();
            try {
                await uruchom(zrodlo, tymczasowy);
                const st = await fs.stat(tymczasowy).catch(() => null);
                if (!st?.size) throw new Error('Sculta nie oddała pliku GLB');
                await fs.rename(tymczasowy, plik);
            } catch (e) {
                await fs.rm(tymczasowy, { force: true });
                throw blad(500, e.message);
            }
            return { slowo, plik, sha, ms: Date.now() - t0, zPamieci: false };
        }));
        wToku.set(plik, praca);
        try { return await praca; } finally { wToku.delete(plik); }
    }

    /**
     * Słowo → { slowo, plik, sha, ms, zPamieci, zrodlo: warsztat|wlasne|model|zalazek }.
     * `opcje.przepis` = przepis JSON od modelu (tylko dla słowa, którego warsztat ani pamięć nie znają),
     * `opcje.zalazek` = kryształ zamiast przepisu.
     */
    async function stworz(surowe, opcje = {}) {
        const slowo = naSlowo(surowe);
        if (!slowo) throw blad(400, 'słowo: litery i cyfry, do 32 znaków');
        const znane = await slowa();
        if (znane.includes(slowo)) {
            const plikPrzepisu = path.join(przepisy, `${slowo}.sculta`);
            return { ...(await wyrzezb(slowo, await fs.readFile(plikPrzepisu), plikPrzepisu)), zrodlo: 'warsztat' };
        }
        const plikWlasny = wlasne ? path.join(wlasne, `${slowo}.json`) : null;
        const zapisany = plikWlasny ? await fs.readFile(plikWlasny, 'utf8').then((t) => JSON.parse(t)).catch(() => null) : null;
        const sprawdzony = zapisany ? sprawdzPrzepis(zapisany.przepis) : null;
        if (sprawdzony?.ok) return { ...(await wyrzezb(slowo, skompiluj(sprawdzony.przepis, slowo), null, wolnoRzezbic)), zrodlo: 'wlasne' };
        if (opcje.przepis !== undefined && opcje.przepis !== null) {
            if (!wlasne) throw blad(503, 'Ołtarz nie ma gdzie zapisać nowego słowa.');
            const w = sprawdzPrzepis(opcje.przepis, { czesciowo: opcje.czesciowo === true });
            if (!w.ok) throw blad(422, `Przepis „${slowo}” nie przeszedł sprawdzianu.`, { bledy: w.bledy });
            if ((await slowaWlasne()).length >= maksWlasnych) throw blad(507, `Ołtarz pamięta już ${maksWlasnych} nowych słów — więcej nie zmieści.`);
            const wynik = await wyrzezb(slowo, skompiluj(w.przepis, slowo), null, wolnoRzezbic);
            await fs.mkdir(wlasne, { recursive: true });
            const tymczasowy = `${plikWlasny}.${process.pid}.tmp`;
            await fs.writeFile(tymczasowy, JSON.stringify({ slowo, czas: new Date(zegar()).toISOString(), opis: typeof opcje.opis === 'string' ? opcje.opis.slice(0, 80) : null, przepis: w.przepis }, null, 2));
            await fs.rename(tymczasowy, plikWlasny);
            return { ...wynik, zrodlo: 'model', pominiete: w.pominiete };
        }
        if (opcje.zalazek) return { ...(await wyrzezb(slowo, skompiluj(zalazek(slowo), `zalazek ${slowo}`), null, wolnoRzezbic)), zrodlo: 'zalazek' };
        throw blad(404, `Nie znam słowa „${slowo}”.`, { slowa: znane, nowe: true });
    }

    /** Ścieżka GLB z pamięci dla nazwy `<slowo>-<sha8>.glb` (tylko taki kształt — bez wyjścia z katalogu). */
    function plikZPamieci(nazwa) {
        if (!/^[a-z0-9][a-z0-9-]{0,31}-[0-9a-f]{8}\.glb$/.test(nazwa)) return null;
        const p = path.join(pamiec, nazwa);
        return fsSync.existsSync(p) ? p : null;
    }

    return { stan, stworz, plikZPamieci, slowa, slowaWlasne };
}

/** Trasy (Straż: `/api/swiaty-katedry` = tylko maszyna). Montuj PRZED trasami pokojów (`/:swiat/:pokoj` by je przesłoniło). */
export function zamontujTrasySlowa(app, S) {
    const odp = (res, pr) => pr.then((d) => res.json({ success: true, ...d })).catch((e) => res.status(Number.isInteger(e.kod) ? e.kod : 500).json({
        success: false, message: e.message, ...(e.slowa ? { slowa: e.slowa } : {}), ...(e.nowe ? { nowe: true } : {}), ...(e.bledy ? { bledy: e.bledy } : {}),
    }));
    app.get('/api/swiaty-katedry/slowa', (_req, res) => odp(res, S.stan()));
    app.post('/api/swiaty-katedry/slowo', (req, res) => odp(res, S.stworz(req.body?.slowo, { przepis: req.body?.przepis, zalazek: req.body?.zalazek === true, czesciowo: req.body?.czesciowo === true, opis: req.body?.opis }).then((w) => ({
        slowo: w.slowo, ms: w.ms, zPamieci: w.zPamieci, zrodlo: w.zrodlo, ...(w.pominiete ? { pominiete: w.pominiete } : {}), adres: `/api/swiaty-katedry/slowo/${w.slowo}-${w.sha}.glb`,
    }))));
    app.get('/api/swiaty-katedry/slowo/:plik', (req, res) => {
        const p = S.plikZPamieci(req.params.plik);
        if (!p) return res.status(404).json({ success: false, message: 'nie ma takiej bryły słowa' });
        res.set('Cache-Control', 'public, max-age=31536000, immutable').type('model/gltf-binary').sendFile(p);
    });
}

export default { utworzSlowoSculty, zamontujTrasySlowa, naSlowo, WZOR_SLOWA };
