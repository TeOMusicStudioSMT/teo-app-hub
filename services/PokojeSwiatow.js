/**
 * 🌍🗄️ Pokoje Światów Katedry — odczyt i zapis manifestów pokojów (docs/designs/swiaty-katedry.md, Etap 1 krok 4).
 *
 * Gra `_OtakOs_Apki/swiaty-katedry` czyta pokoje z `public/swiaty/<swiat>/pokoje/<pokoj>.json`. Tu jest JEDYNA
 * droga, którą most je zmienia — dziś ręka Suwerena, w kroku 5 Stado po ✓ w Izbie zgód. Zasady:
 *
 * ⚠️ WERSJA BAZOWA OBOWIĄZKOWA. Zapis mówi, którą wersję widział (`wersjaBazowa`). Inna na dysku = 409, nic nie
 *    zapisane: dwie ręce (Suweren w Hubie, Stado w nocy) nie nadpiszą się po cichu.
 * ⚠️ KOPIA PRZED KAŻDĄ ZMIANĄ. Bieżący plik idzie do `historia/<swiat>/<pokoj>/v0007.json` ZANIM powstanie nowy.
 *    Historia leży poza `public`, więc nie trafia do paczki gry.
 * ⚠️ WALIDATOR + SPÓJNOŚĆ. Manifest przechodzi bliźniaka z gry (`oczyscManifest`), a potem fakty z dysku:
 *    bryły w Składnicy, muzyka w bibliotece, dialogi w dialogi.json świata, przejścia do istniejących pokojów.
 *    Na dysk idzie postać KANONICZNA (z wartościami domyślnymi), czyli dokładnie to, co gra zobaczy.
 * ⚠️ NUMERY NIE WRACAJĄ. Cofnięcie przywraca TREŚĆ starej wersji jako NOWĄ wersję (v5 = treść v3), więc historia
 *    tylko rośnie i każdy numer znaczy zawsze to samo.
 * ⚠️ DIST TEŻ. Most serwuje grę z `dist/`, więc zapis trafia i do `public` (źródło), i do `dist` (gdy gra zbudowana) —
 *    zmiana widać po odświeżeniu strony, bez przebudowy.
 * Każda zmiana i cofnięcie zostawia wpis w `dziennik/<swiat>.json` („co nowego”) i wieść na szynie.
 */
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { oczyscManifest, sprawdzLancuch } from './SwiatyKatedry.js';

const TU = path.dirname(fileURLToPath(import.meta.url));
const ID = /^[a-z0-9][a-z0-9-]{0,47}$/;
const PLIK_WERSJI = /^v(\d{4,7})\.json$/;
export const WPISOW_DZIENNIKA = 500;

/** Gdzie leży gra. `OTAKOS_SWIATY_KATEDRY` nadpisuje. */
export const KATALOG_GRY = () =>
    process.env.OTAKOS_SWIATY_KATEDRY || path.resolve(TU, '..', '..', '_OtakOs_Apki', 'swiaty-katedry');

export const nazwaWersji = (n) => `v${String(n).padStart(4, '0')}.json`;

const blad = (kod, message, dodatki = {}) => Object.assign(new Error(message), { kod, ...dodatki });

/** Windows potrafi chwilę trzymać plik czytany przez przeglądarkę — rename ponawiamy. */
export async function podmien(z, na, prob = 8) {
    for (let i = 0; ; i++) {
        try { return await fs.rename(z, na); }
        catch (e) {
            if (i >= prob || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
            await new Promise((r) => setTimeout(r, 15 * (i + 1)));
        }
    }
}

async function zapiszAtomowo(plik, tresc) {
    await fs.mkdir(path.dirname(plik), { recursive: true });
    const tmp = `${plik}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmp, tresc, 'utf8');
    await podmien(tmp, plik);
}

const czytajJson = async (plik) => JSON.parse(await fs.readFile(plik, 'utf8'));

/** Treść manifestu bez metryczki zmiany — do sprawdzenia, czy zapis cokolwiek zmienia. */
const tresc = (m) => JSON.stringify({ ...m, wersja: 0, autor_zmiany: null });

export function utworzPokoje(cfg = {}) {
    const gra = cfg.katalogGry ?? KATALOG_GRY();
    const skladnica = cfg.skladnica ?? null;   // katalog Składnicy (null = bez sprawdzania brył)
    const muzyka = cfg.muzyka ?? null;         // katalog biblioteki muzyki (null = bez sprawdzania)
    const szyna = cfg.szyna ?? null;
    const teraz = cfg.teraz ?? (() => new Date());
    const swiatyNowe = cfg.swiatyNowe ?? ['projekty-ai'];   // 📜 gdzie wolno ZAKŁADAĆ pokoje (utworz)

    const pSwiata = (s) => path.join(gra, 'public', 'swiaty', s);
    const pPokoju = (s, p) => path.join(pSwiata(s), 'pokoje', `${p}.json`);
    const pDist = (s, p) => path.join(gra, 'dist', 'swiaty', s, 'pokoje', `${p}.json`);
    const pHistorii = (s, p) => path.join(gra, 'historia', s, p);
    const pDziennika = (s) => path.join(gra, 'dziennik', `${s}.json`);

    const sprawdzId = (swiat, pokoj) => {
        if (!ID.test(String(swiat ?? ''))) throw blad(400, `zły id świata: „${swiat}”`);
        if (pokoj !== undefined && !ID.test(String(pokoj ?? ''))) throw blad(400, `zły id pokoju: „${pokoj}”`);
    };

    // Jeden zapis naraz na pokój: odczyt wersji → kopia → zapis to jedna całość.
    const zamki = new Map();
    const poKolei = (klucz, praca) => {
        const poprzednia = zamki.get(klucz) ?? Promise.resolve();
        const ta = poprzednia.catch(() => {}).then(praca);
        // ⚠️ .catch przed sprzątaniem: samo .finally(...) to NOWA obietnica, która przy odmowie (409, 400) leciałaby
        // jako nieobsłużony błąd do siatki mostu — odmowę i tak dostaje wołający przez `ta`.
        const sprzatnij = () => { if (zamki.get(klucz) === ta) zamki.delete(klucz); };
        zamki.set(klucz, ta.then(sprzatnij, sprzatnij));
        return ta;
    };

    async function biezacy(swiat, pokoj) {
        sprawdzId(swiat, pokoj);
        const plik = pPokoju(swiat, pokoj);
        let tekst;
        try { tekst = await fs.readFile(plik, 'utf8'); }
        catch { throw blad(404, `nie ma pokoju „${pokoj}” w świecie „${swiat}” (szukałem ${plik})`); }
        let surowy;
        try { surowy = JSON.parse(tekst); } catch (e) { throw blad(500, `pokój ${swiat}/${pokoj} to nie JSON: ${e.message}`); }
        if (!Number.isInteger(surowy?.wersja)) throw blad(500, `pokój ${swiat}/${pokoj} nie ma całkowitej „wersja”`);
        return { tekst, surowy, wersja: surowy.wersja };
    }

    /** Fakty z dysku, których sam walidator nie zna. Pusta lista = spójny. */
    async function spojnosc(m) {
        const bledy = [];
        const dialogi = await czytajJson(path.join(pSwiata(m.swiat), 'dialogi.json')).catch(() => ({}));
        for (const o of m.obiekty) {
            const a = o.akcja;
            if (a?.rodzaj === 'dialog') {
                const d = dialogi[a.dialog];
                if (!d?.wezly?.[d.start]) bledy.push(`obiekt ${o.id}: dialogu „${a.dialog}” nie ma w dialogi.json świata ${m.swiat} (albo brak węzła startowego)`);
            }
            if (a?.rodzaj === 'wskazowka' && a.obraz && !fsSync.existsSync(path.join(pSwiata(m.swiat), a.obraz))) bledy.push(`obiekt ${o.id}: obrazu wskazówki nie ma (public/swiaty/${m.swiat}/${a.obraz})`);
            const doPokoju = (swiatCelu, pokojCelu, co) => {
                const samDoSiebie = swiatCelu === m.swiat && pokojCelu === m.id;
                if (!samDoSiebie && !fsSync.existsSync(pPokoju(swiatCelu, pokojCelu))) bledy.push(`obiekt ${o.id}: ${co} do pokoju, którego nie ma (${swiatCelu}/${pokojCelu})`);
            };
            if (a?.rodzaj === 'przejscie') doPokoju(a.swiat ?? m.swiat, a.pokoj, 'przejście');
            // 🌀 brama: cel-pokój jak przejście, cel-apka = zbudowana gra pod mostem (`_OtakOs_Apki/<id>/dist/index.html`)
            if (a?.rodzaj === 'brama') for (const c of a.cele) {
                if (c.pokoj) doPokoju(c.swiat ?? m.swiat, c.pokoj, `brama „${c.nazwa}”`);
                if (c.apka && !fsSync.existsSync(path.join(path.dirname(gra), c.apka, 'dist', 'index.html'))) bledy.push(`obiekt ${o.id}: brama „${c.nazwa}” prowadzi do gry ${c.apka}, której nie ma zbudowanej (_OtakOs_Apki/${c.apka}/dist/index.html)`);
            }
        }
        if (skladnica && fsSync.existsSync(path.join(skladnica, 'bryly'))) {
            for (const o of [...m.obiekty, ...m.skarby]) {
                if (!o.bryla) continue;
                const [, id, plik] = o.bryla.match(/^skladnica:bryly\/([^/]+)\/(.+)$/);
                if (!fsSync.existsSync(path.join(skladnica, 'bryly', id, plik))) bledy.push(`${o.id}: bryły nie ma w Składnicy (${o.bryla})`);
            }
        }
        if (muzyka && m.muzyka && fsSync.existsSync(muzyka)) {
            const rel = m.muzyka.plik.replace(/^muzyka:/, '');
            if (!fsSync.existsSync(path.join(muzyka, rel))) bledy.push(`muzyki nie ma w bibliotece (${m.muzyka.plik})`);
        }
        return bledy;
    }

    /**
     * 🗝️ Łańcuch zagadek świata z plików na dysku (`podmiana` = manifest, który dopiero ma zostać zapisany).
     * Pokój, którego walidator nie przyjmuje, nie bierze udziału — jego błędy pokazuje `pokoj()`.
     */
    async function lancuch(swiat, podmiana = null) {
        const info = await czytajJson(path.join(pSwiata(swiat), 'swiat.json')).catch(() => ({}));
        const pokoje = new Map();
        for (const f of (await fs.readdir(path.join(pSwiata(swiat), 'pokoje')).catch(() => [])).filter((f) => f.endsWith('.json'))) {
            const w = oczyscManifest(await czytajJson(path.join(pSwiata(swiat), 'pokoje', f)).catch(() => null));
            if (w.ok && w.manifest.swiat === swiat) pokoje.set(w.manifest.id, w.manifest);
        }
        if (podmiana) pokoje.set(podmiana.id, podmiana);
        const wejscia = await wejsciaZInnychSwiatow(swiat);
        return { swiat, start: info.start ?? null, wejscia, ...sprawdzLancuch({ start: info.start, pokoje, wejscia }) };
    }
    /** Pokoje świata, do których prowadzą drzwi z innych światów (drugi start łańcucha — patrz sprawdzLancuch). */
    async function wejsciaZInnychSwiatow(swiat) {
        const wynik = new Set();
        const katalogi = await fs.readdir(path.join(gra, 'public', 'swiaty'), { withFileTypes: true }).catch(() => []);
        for (const k of katalogi.filter((d) => d.isDirectory() && ID.test(d.name) && d.name !== swiat)) {
            for (const f of (await fs.readdir(path.join(pSwiata(k.name), 'pokoje')).catch(() => [])).filter((f) => f.endsWith('.json'))) {
                const w = oczyscManifest(await czytajJson(path.join(pSwiata(k.name), 'pokoje', f)).catch(() => null));
                if (w.ok) for (const o of w.manifest.obiekty) {
                    if (o.akcja?.rodzaj === 'przejscie' && o.akcja.swiat === swiat) wynik.add(o.akcja.pokoj);
                    if (o.akcja?.rodzaj === 'brama') for (const c of o.akcja.cele) if (c.pokoj && c.swiat === swiat) wynik.add(c.pokoj);
                }
            }
        }
        return [...wynik].sort();
    }
    /** Problemy łańcucha, których przed zmianą nie było (cudze, stare usterki nie blokują niezwiązanej zmiany). */
    async function nowePrzeszkody(m) {
        const przed = new Set((await lancuch(m.swiat)).problemy);
        return (await lancuch(m.swiat, m)).problemy.filter((p) => !przed.has(p));
    }

    async function wersjeWHistorii(swiat, pokoj) {
        const pliki = await fs.readdir(pHistorii(swiat, pokoj)).catch(() => []);
        return pliki.map((f) => f.match(PLIK_WERSJI)).filter(Boolean).map((r) => Number(r[1])).sort((a, b) => b - a);
    }

    async function dopiszDziennik(swiat, wpis) {
        const plik = pDziennika(swiat);
        const d = await czytajJson(plik).catch(() => ({ swiat, wpisy: [] }));
        d.wpisy = [wpis, ...(Array.isArray(d.wpisy) ? d.wpisy : [])].slice(0, WPISOW_DZIENNIKA);
        await zapiszAtomowo(plik, JSON.stringify(d, null, 2));
    }

    /** Wspólny koniec zapisu i cofnięcia: kopia bieżącego → nowy plik (public i dist) → dziennik → szyna. */
    async function zatwierdz(swiat, pokoj, b, manifest, wpis) {
        const kopia = path.join(pHistorii(swiat, pokoj), nazwaWersji(b.wersja));
        if (!fsSync.existsSync(kopia)) await zapiszAtomowo(kopia, b.tekst);   // numery nie wracają, więc istniejąca kopia to ta sama treść
        const json = `${JSON.stringify(manifest, null, 2)}\n`;
        await zapiszAtomowo(pPokoju(swiat, pokoj), json);
        const dist = pDist(swiat, pokoj);
        const wDist = fsSync.existsSync(path.dirname(path.dirname(dist)));
        if (wDist) await zapiszAtomowo(dist, json);
        const pelny = { czas: teraz().toISOString(), pokoj, nazwa: manifest.nazwa, z: b.wersja, na: manifest.wersja, autor: manifest.autor_zmiany, ...wpis };
        await dopiszDziennik(swiat, pelny);
        try {
            await szyna?.nadaj?.({
                agent: 'swiaty', rodzaj: 'pokoj',
                tresc: `🌍 ${manifest.nazwa} (${swiat}): ${wpis.rodzaj === 'cofniecie' ? `cofnięty do treści v${wpis.przywrocono}` : 'zmieniony'} → v${manifest.wersja}${wpis.opis ? `. ${wpis.opis}` : ''}`,
            });
        } catch { /* szyna to wieść, nie warunek zapisu */ }
        return { manifest, wersja: manifest.wersja, kopia: path.relative(gra, kopia).replace(/\\/g, '/'), dist: wDist, wpis: pelny };
    }

    const opisZmiany = (v) => (typeof v === 'string' ? v.trim().slice(0, 400) : '');

    return {
        katalog: () => gra,
        /** Fakty z dysku dla gotowego (kanonicznego) manifestu — Stado Światów sprawdza nimi propozycję przed Izbą. */
        spojnosc,
        /** 🗝️ Czy zagadki świata da się przejść: flagi do zdobycia, pokoje osiągalne, problemy. */
        lancuch: (swiat) => { sprawdzId(swiat); return lancuch(swiat); },

        /** Światy z pokojami (id, nazwa, wersja) — z plików, bez zgadywania. */
        async swiaty() {
            const katalogi = await fs.readdir(path.join(gra, 'public', 'swiaty'), { withFileTypes: true }).catch(() => null);
            if (!katalogi) throw blad(404, `nie widzę gry Światy Katedry — szukałem ${path.join(gra, 'public', 'swiaty')} (ustaw OTAKOS_SWIATY_KATEDRY)`);
            const wynik = [];
            for (const k of katalogi.filter((d) => d.isDirectory() && ID.test(d.name))) {
                const swiat = await czytajJson(path.join(pSwiata(k.name), 'swiat.json')).catch(() => ({}));
                const pliki = await fs.readdir(path.join(pSwiata(k.name), 'pokoje')).catch(() => []);
                const pokoje = [];
                for (const f of pliki.filter((f) => f.endsWith('.json'))) {
                    const id = f.slice(0, -5);
                    if (!ID.test(id)) continue;
                    const m = await czytajJson(pPokoju(k.name, id)).catch(() => null);
                    pokoje.push({ id, nazwa: m?.nazwa ?? id, wersja: Number.isInteger(m?.wersja) ? m.wersja : null, historia: (await wersjeWHistorii(k.name, id)).length });
                }
                wynik.push({ id: k.name, nazwa: swiat.nazwa ?? k.name, start: swiat.start ?? null, pokoje });
            }
            return wynik;
        },

        /** Bieżący manifest pokoju (kanoniczny) + uwagi walidatora i spójności, gdyby plik ktoś zepsuł ręcznie. */
        async pokoj(swiat, pokoj) {
            const b = await biezacy(swiat, pokoj);
            const w = oczyscManifest(b.surowy);
            return { wersja: b.wersja, manifest: w.ok ? w.manifest : b.surowy, bledy: w.bledy, spojnosc: w.ok ? await spojnosc(w.manifest) : [] };
        },

        /**
         * Zapis nowej treści pokoju. `wersjaBazowa` = wersja, którą piszący widział. Nowa wersja = bazowa + 1.
         * Odmowy: 400 (walidator/spójność, z listą `bledy`), 404 (brak pokoju), 409 (ktoś zapisał w międzyczasie).
         */
        async zapisz(swiat, pokoj, surowy, { wersjaBazowa, autor, opis } = {}) {
            sprawdzId(swiat, pokoj);
            if (!Number.isInteger(wersjaBazowa)) throw blad(400, 'podaj wersjaBazowa — wersję pokoju, którą widziałeś');
            if (surowy === null || typeof surowy !== 'object' || Array.isArray(surowy)) throw blad(400, 'manifest ma być obiektem JSON');
            return poKolei(`${swiat}/${pokoj}`, async () => {
                const b = await biezacy(swiat, pokoj);
                if (b.wersja !== wersjaBazowa) throw blad(409, `pokój ma już wersję ${b.wersja}, a zapis był liczony od ${wersjaBazowa} — wczytaj go ponownie`, { aktualna: b.wersja });
                const autorZmiany = typeof autor === 'string' && autor.trim() ? autor.trim() : (surowy.autor_zmiany ?? null);
                const w = oczyscManifest({ ...surowy, wersja: b.wersja + 1, autor_zmiany: autorZmiany });
                if (!w.ok) throw blad(400, 'manifest nie przeszedł walidatora', { bledy: w.bledy });
                if (w.manifest.swiat !== swiat || w.manifest.id !== pokoj) throw blad(400, `manifest mówi „${w.manifest.swiat}/${w.manifest.id}”, a zapis idzie do „${swiat}/${pokoj}”`);
                const niespojne = await spojnosc(w.manifest);
                if (niespojne.length) throw blad(400, 'manifest nie zgadza się z dyskiem', { bledy: niespojne });
                const przeszkody = await nowePrzeszkody(w.manifest);
                if (przeszkody.length) throw blad(400, 'po tej zmianie zagadek świata nie da się przejść', { bledy: przeszkody });
                const stary = oczyscManifest(b.surowy);
                if (stary.ok && tresc(stary.manifest) === tresc(w.manifest)) return { zmiana: false, wersja: b.wersja, manifest: stary.manifest };
                return { zmiana: true, ...(await zatwierdz(swiat, pokoj, b, w.manifest, { rodzaj: 'zmiana', opis: opisZmiany(opis) })) };
            });
        },

        /**
         * 📜 NOWY pokój (Księga Projektów AI, Suweren 2026-12-17) — jedyna droga, która zakłada plik, a nie zmienia
         * istniejący. Tylko w świecie `swiatyNowe` (domyślnie `projekty-ai`), bo pokoje Katedry rodzą się ręką
         * Suwerena. Ten sam walidator i ta sama spójność z dyskiem co `zapisz`; łańcuch zagadek liczony dla SAMEGO
         * pokoju (stoi osobno — wchodzi się linkiem z Księgi, a jego drzwi wracają do Mini Katedry), jak pokój gracza.
         * Świat bez `swiat.json` dostaje go tu (z nazwą z `swiatInfo`); lista `pokoje` dopisywana. Plik jest → 409.
         */
        async utworz(swiat, pokoj, surowy, { autor, opis, swiatInfo, nakladkaEn } = {}) {
            sprawdzId(swiat, pokoj);
            if (!swiatyNowe.includes(swiat)) throw blad(403, `nowe pokoje zakłada się tylko w: ${swiatyNowe.join(', ')}`);
            if (surowy === null || typeof surowy !== 'object' || Array.isArray(surowy)) throw blad(400, 'manifest ma być obiektem JSON');
            return poKolei(`${swiat}/${pokoj}`, async () => {
                if (fsSync.existsSync(pPokoju(swiat, pokoj))) throw blad(409, `pokój ${swiat}/${pokoj} już jest`);
                const autorZmiany = typeof autor === 'string' && autor.trim() ? autor.trim() : (surowy.autor_zmiany ?? null);
                const w = oczyscManifest({ ...surowy, wersja: 1, autor_zmiany: autorZmiany });
                if (!w.ok) throw blad(400, 'manifest nie przeszedł walidatora', { bledy: w.bledy });
                if (w.manifest.swiat !== swiat || w.manifest.id !== pokoj) throw blad(400, `manifest mówi „${w.manifest.swiat}/${w.manifest.id}”, a zapis idzie do „${swiat}/${pokoj}”`);
                const bledy = [...await spojnosc(w.manifest), ...sprawdzLancuch({ start: pokoj, pokoje: new Map([[pokoj, w.manifest]]) }).problemy];
                if (bledy.length) throw blad(400, 'pokoju nie da się postawić', { bledy: bledy.slice(0, 20) });
                const json = `${JSON.stringify(w.manifest, null, 2)}\n`;
                // świat: swiat.json (public i dist), lista pokojów; pierwszy pokój zostaje startem świata
                const plikSwiata = path.join(pSwiata(swiat), 'swiat.json');
                const info = await czytajJson(plikSwiata).catch(() => ({ id: swiat, nazwa: swiatInfo?.nazwa ?? swiat, opis: swiatInfo?.opis ?? '', start: pokoj, pokoje: [] }));
                info.pokoje = [...new Set([...(Array.isArray(info.pokoje) ? info.pokoje : []), pokoj])];
                info.start ??= pokoj;
                const distSwiaty = path.join(gra, 'dist', 'swiaty');
                const wDist = fsSync.existsSync(distSwiaty);
                await zapiszAtomowo(pPokoju(swiat, pokoj), json);
                if (wDist) await zapiszAtomowo(pDist(swiat, pokoj), json);
                // 🌐 nakładka EN obok (`<pokój>.en.json`) — same napisy po tych samych id (gra: silnik/tlumaczenie.ts)
                if (nakladkaEn && typeof nakladkaEn === 'object' && !Array.isArray(nakladkaEn)) {
                    const en = `${JSON.stringify(nakladkaEn, null, 2)}\n`;
                    await zapiszAtomowo(path.join(pSwiata(swiat), 'pokoje', `${pokoj}.en.json`), en);
                    if (wDist) await zapiszAtomowo(path.join(distSwiaty, swiat, 'pokoje', `${pokoj}.en.json`), en);
                }
                const infoJson = `${JSON.stringify(info, null, 2)}\n`;
                await zapiszAtomowo(plikSwiata, infoJson);
                if (wDist) await zapiszAtomowo(path.join(distSwiaty, swiat, 'swiat.json'), infoJson);
                if (!fsSync.existsSync(path.join(pSwiata(swiat), 'dialogi.json'))) {   // świat bez rozmów — pusty plik zamiast 404 w konsoli gry
                    await zapiszAtomowo(path.join(pSwiata(swiat), 'dialogi.json'), '{}\n');
                    if (wDist) await zapiszAtomowo(path.join(distSwiaty, swiat, 'dialogi.json'), '{}\n');
                }
                if (swiatInfo?.en && !fsSync.existsSync(path.join(pSwiata(swiat), 'swiat.en.json'))) {
                    const en = `${JSON.stringify(swiatInfo.en, null, 2)}\n`;
                    await zapiszAtomowo(path.join(pSwiata(swiat), 'swiat.en.json'), en);
                    if (wDist) await zapiszAtomowo(path.join(distSwiaty, swiat, 'swiat.en.json'), en);
                }
                const wpis = { czas: teraz().toISOString(), pokoj, nazwa: w.manifest.nazwa, z: 0, na: 1, autor: w.manifest.autor_zmiany, rodzaj: 'nowy', opis: opisZmiany(opis) };
                await dopiszDziennik(swiat, wpis);
                try { await szyna?.nadaj?.({ agent: 'swiaty', rodzaj: 'pokoj', tresc: `🌍 Nowy pokój ${w.manifest.nazwa} (${swiat})${wpis.opis ? `. ${wpis.opis}` : ''}` }); } catch { /* wieść */ }
                return { manifest: w.manifest, wersja: 1, dist: wDist, wpis };
            });
        },

        /** Lista wersji w historii, najnowsza pierwsza. */
        async historia(swiat, pokoj) {
            const b = await biezacy(swiat, pokoj);
            const wersje = await wersjeWHistorii(swiat, pokoj);
            const lista = [];
            for (const n of wersje) {
                const st = await fs.stat(path.join(pHistorii(swiat, pokoj), nazwaWersji(n)));
                lista.push({ wersja: n, bajtow: st.size, czas: st.mtime.toISOString() });
            }
            return { biezaca: b.wersja, wersje: lista };
        },

        async wersja(swiat, pokoj, n) {
            sprawdzId(swiat, pokoj);
            if (!Number.isInteger(n) || n < 1) throw blad(400, 'numer wersji: liczba całkowita od 1');
            const plik = path.join(pHistorii(swiat, pokoj), nazwaWersji(n));
            try { return { wersja: n, manifest: await czytajJson(plik) }; }
            catch { throw blad(404, `w historii pokoju ${swiat}/${pokoj} nie ma wersji ${n}`); }
        },

        /**
         * Cofnięcie: treść wersji `doWersji` (domyślnie bieżąca − 1) wraca jako NOWA wersja. Wymaga `wersjaBazowa`,
         * żeby podwójne kliknięcie nie cofnęło dwa razy. Stary plik przechodzi walidator; braki na dysku (np. bryła
         * usunięta ze Składnicy) NIE blokują powrotu — wracają jako `uwagi`, bo gra pokaże w tym miejscu ramkę błędu.
         */
        async cofnij(swiat, pokoj, { wersjaBazowa, doWersji, autor } = {}) {
            sprawdzId(swiat, pokoj);
            if (!Number.isInteger(wersjaBazowa)) throw blad(400, 'podaj wersjaBazowa — wersję pokoju, którą widziałeś');
            return poKolei(`${swiat}/${pokoj}`, async () => {
                const b = await biezacy(swiat, pokoj);
                if (b.wersja !== wersjaBazowa) throw blad(409, `pokój ma już wersję ${b.wersja}, a cofnięcie było liczone od ${wersjaBazowa} — wczytaj go ponownie`, { aktualna: b.wersja });
                const cel = doWersji ?? b.wersja - 1;
                if (!Number.isInteger(cel) || cel < 1 || cel >= b.wersja) throw blad(400, `cofnąć można do wersji 1…${b.wersja - 1} (podano ${doWersji ?? cel})`);
                const plik = path.join(pHistorii(swiat, pokoj), nazwaWersji(cel));
                let stary;
                try { stary = await czytajJson(plik); } catch { throw blad(404, `w historii pokoju ${swiat}/${pokoj} nie ma wersji ${cel}`); }
                const w = oczyscManifest({ ...stary, wersja: b.wersja + 1, autor_zmiany: typeof autor === 'string' && autor.trim() ? autor.trim() : 'cofnij' });
                if (!w.ok) throw blad(400, `wersja ${cel} nie przechodzi dzisiejszego walidatora`, { bledy: w.bledy });
                if (w.manifest.swiat !== swiat || w.manifest.id !== pokoj) throw blad(400, `wersja ${cel} należy do innego pokoju (${w.manifest.swiat}/${w.manifest.id})`);
                const uwagi = [...await spojnosc(w.manifest), ...await nowePrzeszkody(w.manifest)];
                return { ...(await zatwierdz(swiat, pokoj, b, w.manifest, { rodzaj: 'cofniecie', przywrocono: cel, opis: '' })), uwagi };
            });
        },

        async dziennik(swiat, { limit = 50 } = {}) {
            sprawdzId(swiat);
            const d = await czytajJson(pDziennika(swiat)).catch(() => ({ wpisy: [] }));
            const n = Math.max(1, Math.min(WPISOW_DZIENNIKA, Number(limit) || 50));
            return { swiat, wpisy: (Array.isArray(d.wpisy) ? d.wpisy : []).slice(0, n) };
        },
    };
}

export function zamontujTrasyPokojow(app, P) {
    const nieudane = (res, e) => res.status(Number.isInteger(e.kod) ? e.kod : 500).json({
        success: false, message: e.message, ...(e.bledy ? { bledy: e.bledy } : {}), ...(e.aktualna !== undefined ? { aktualna: e.aktualna } : {}),
    });
    const ok = (res, praca) => Promise.resolve().then(praca).then((w) => res.json({ success: true, ...w })).catch((e) => nieudane(res, e));
    const liczba = (v) => (v === undefined || v === null || v === '' ? undefined : Number(v));

    app.get('/api/swiaty-katedry', (_req, res) => ok(res, async () => ({ gra: P.katalog(), swiaty: await P.swiaty() })));
    // dziennik przed /:swiat/:pokoj — inaczej pokój o id „dziennik” przesłoniłby trasę
    app.get('/api/swiaty-katedry/lancuch/:swiat', (req, res) => ok(res, () => P.lancuch(req.params.swiat)));
    app.get('/api/swiaty-katedry/dziennik/:swiat', (req, res) => ok(res, () => P.dziennik(req.params.swiat, { limit: req.query.limit })));
    app.get('/api/swiaty-katedry/:swiat/:pokoj', (req, res) => ok(res, () => P.pokoj(req.params.swiat, req.params.pokoj)));
    app.put('/api/swiaty-katedry/:swiat/:pokoj', (req, res) => ok(res, () => P.zapisz(req.params.swiat, req.params.pokoj, req.body?.manifest, {
        wersjaBazowa: liczba(req.body?.wersjaBazowa), autor: req.body?.autor, opis: req.body?.opis,
    })));
    app.get('/api/swiaty-katedry/:swiat/:pokoj/historia', (req, res) => ok(res, () => P.historia(req.params.swiat, req.params.pokoj)));
    app.get('/api/swiaty-katedry/:swiat/:pokoj/historia/:wersja', (req, res) => ok(res, () => P.wersja(req.params.swiat, req.params.pokoj, liczba(req.params.wersja))));
    app.post('/api/swiaty-katedry/:swiat/:pokoj/cofnij', (req, res) => ok(res, () => P.cofnij(req.params.swiat, req.params.pokoj, {
        wersjaBazowa: liczba(req.body?.wersjaBazowa), doWersji: liczba(req.body?.doWersji), autor: req.body?.autor,
    })));
}

export default { utworzPokoje, zamontujTrasyPokojow, KATALOG_GRY, nazwaWersji, WPISOW_DZIENNIKA };
