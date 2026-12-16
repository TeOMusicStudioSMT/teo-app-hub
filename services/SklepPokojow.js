/**
 * 🛒 SKLEP POKOJÓW — pokoje graczy Światów Katedry (RooM Companion) za GRV (Opcja B, Suweren 2026-12-16).
 *
 * Darmowe linki pokojów (#p= / #g=) zostają jak są. Sklep sprzedaje POKÓJ W OPAKOWANIU:
 *   ▸ TWÓRCA wystawia pokój ze swoich „Moich Pokojów” → oferta = KARTA (nazwa, opis, mechaniki, cena, prowizja,
 *     wydawca, sha256 manifestu) podpisana ed25519 wizytówki. Manifest zostaje u twórcy — w katalogu widać tylko kartę.
 *     Karta idzie zgłoszeniem do KATEDRY-WYDAWCY (`OTAKOS_WYDAWCA_POKOJOW`, dziś `teo-mas`).
 *   ▸ WYDAWCA sprawdza podpis kluczem twórcy Z REJESTRU otakos.wtf i trzyma katalog wszystkich Katedr:
 *     publiczne `GET /wizytowka/pokoje` (czyta go kiosk gry, portal teostory.studio i Teterhia).
 *   ▸ KUPUJĄCY płaci DWA przelewy istniejącymi Rozliczeniami Katedr (podpisane zlecenie → pokwitowanie):
 *     najpierw prowizję wydawcy, potem cenę twórcy. Pokój wydaje się dopiero po obu: twórca sprawdza swoją sprzedaż
 *     ORAZ pokwitowanie prowizji podpisane kluczem wydawcy z rejestru. Kupujący dostaje manifest i sprawdza,
 *     że jego sha256 = sha z karty podpisanej przez twórcę → zapis w `kupione/` (gra wkłada go do Moich Pokojów).
 *   ▸ Twórca = wydawca albo kupujący = wydawca → bez prowizji (Katedra nie płaci sama sobie). Cena 0 = za darmo.
 * ⚠️ UCZCIWIE: księgi GRV są osobne — przelew to dwie połowy spięte podpisami (jak za grę). Kupiony manifest da się
 *    skopiować dalej jak każdy plik; sklep sprzedaje dostęp i metkę twórcy, nie DRM.
 */
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { sprawdzPodpis, oczyscZlecenie, trescPokwitowania, trescPobrania } from './RozliczeniaKatedr.js';

export const ID_OFERTY = /^po-[0-9a-f]{12}$/;
const NICK = /^[a-z0-9][a-z0-9-]{2,31}$/;
const MAKS_MANIFESTU = 256 * 1024;
const MAKS_OFERT_AUTORA = 30;
const MAKS_CENY = 100_000;
const SWIEZOSC_MS = 60 * 60_000;
const POBRANIE_MS = 10 * 60_000;

export const sha = (t) => crypto.createHash('sha256').update(String(t), 'utf8').digest('hex');
/** Prowizja wydawcy: `proc` % ceny, co najmniej 1 GRV przy płatnym pokoju; darmowy = 0. */
export const liczProwizje = (cena, proc) => (cena > 0 ? Math.max(1, Math.round((cena * proc) / 100)) : 0);

const napis = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** Karta z sieci albo od gry: tylko znane pola, typy i granice — inaczej null. */
export function oczyscKarte(k) {
    if (!k || typeof k !== 'object') return null;
    const cena = Number(k.cena), prowizja = Number(k.prowizja);
    const mechaniki = Array.isArray(k.mechaniki) ? k.mechaniki.slice(0, 12).map((m) => napis(m, 40)).filter(Boolean) : [];
    const c = {
        id: String(k.id ?? ''), autor: String(k.autor ?? ''), wydawca: String(k.wydawca ?? ''),
        nazwa: napis(k.nazwa, 80), opis: napis(k.opis, 400), mechaniki, jezyk: k.jezyk === 'en' ? 'en' : 'pl',
        cena, prowizja, sha: String(k.sha ?? ''), czas: String(k.czas ?? ''),
    };
    if (!ID_OFERTY.test(c.id) || !NICK.test(c.autor) || !NICK.test(c.wydawca) || !c.nazwa) return null;
    if (!Number.isInteger(cena) || cena < 0 || cena > MAKS_CENY || !Number.isInteger(prowizja) || prowizja < 0 || prowizja > cena) return null;
    if (!/^[0-9a-f]{64}$/.test(c.sha) || !Number.isFinite(Date.parse(c.czas))) return null;
    return c;
}
/** To, co twórca podpisuje: każde pole karty w stałej kolejności. */
export const trescKarty = (k) => `otakos-pokoj\n${JSON.stringify([k.id, k.autor, k.wydawca, k.nazwa, k.opis, k.mechaniki, k.jezyk, k.cena, k.prowizja, k.sha, k.czas])}`;
export const trescWycofania = (id, autor, czas) => `otakos-pokoj-wycofaj\n${id}\n${autor}\n${czas}`;

/**
 * @param {{ katalog: string, nick: () => Promise<string|null>, podpisz: (t: string) => Promise<string>,
 *           katedra: (nick: string) => Promise<{ nick: string, adres: string, klucz: string }>,
 *           wydawca?: string, prowizjaProc?: number, saldo?: () => Promise<number|'INFINITE'>, fetch?: Function, teraz?: () => number, szyna?: object }} o
 * `rozliczenia` podpinamy po utworzeniu (`ustawRozliczenia`), bo ich `cena` pyta ten sklep.
 */
export function utworzSklepPokojow({ katalog, nick, podpisz, katedra, wydawca = 'teo-mas', prowizjaProc = 10, saldo = null, fetch: f = globalThis.fetch, teraz = () => Date.now(), szyna = null }) {
    const PLIK = path.join(katalog, 'sklep-pokojow.json');
    const KUPIONE = path.join(katalog, 'kupione');
    let rozliczenia = null;
    let kolejka = Promise.resolve();
    const poKolei = (fn) => { const p = kolejka.then(fn, fn); kolejka = p.catch(() => {}); return p; };
    const czytaj = async () => { try { const d = JSON.parse(await fs.readFile(PLIK, 'utf8')); return { oferty: d.oferty ?? [], katalog: d.katalog ?? [] }; } catch { return { oferty: [], katalog: [] }; } };
    const zapisz = async (d) => { await fs.mkdir(katalog, { recursive: true }); const t = `${PLIK}.${process.pid}.tmp`; await fs.writeFile(t, JSON.stringify(d, null, 2), 'utf8'); await fs.rename(t, PLIK); };
    const wiesc = (tresc) => szyna?.nadaj?.({ agent: 'kupiec', rodzaj: 'praca', tresc })?.catch?.(() => {});
    const ja = async () => { const n = await nick(); if (!n) throw new Error('Ta Katedra nie ma nicka wizytówki — bez niego nie podpisze oferty ani zlecenia.'); return n; };
    const karta = (o) => { const { manifest, podpis, zgloszenie, ...k } = o; return k; };
    const json = async (r) => { const t = await r.text(); try { return JSON.parse(t); } catch { return { blad: t.slice(0, 200) }; } };

    // ── TWÓRCA ──
    /** Wystaw pokój: manifest (obiekt pokoju gracza), cena GRV, opis, mechaniki → podpisana karta, zgłoszenie u wydawcy. */
    function wystaw({ manifest, cena, opis, mechaniki, jezyk } = {}) {
        return poKolei(async () => {
            const autor = await ja();
            if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw new Error('Brak manifestu pokoju.');
            const tekst = JSON.stringify(manifest);
            if (tekst.length > MAKS_MANIFESTU) throw new Error('Manifest pokoju jest za duży (ponad 256 KB).');
            if (manifest.format !== 'pokoj-1' || !manifest.id || !manifest.nazwa) throw new Error('To nie jest manifest pokoju (format pokoj-1 z id i nazwą).');
            cena = Number(cena);
            if (!Number.isInteger(cena) || cena < 0 || cena > MAKS_CENY) throw new Error(`Cena to liczba całkowita GRV od 0 do ${MAKS_CENY}.`);
            const d = await czytaj();
            if (d.oferty.length >= MAKS_OFERT_AUTORA) throw new Error(`Masz już ${MAKS_OFERT_AUTORA} ofert — wycofaj którąś.`);
            const ten = d.oferty.find((o) => o.sha === sha(tekst));
            if (ten) throw new Error(`Ten pokój jest już wystawiony („${ten.nazwa}”).`);
            const k = oczyscKarte({
                id: `po-${crypto.randomBytes(6).toString('hex')}`, autor, wydawca, nazwa: manifest.nazwa, opis, mechaniki, jezyk,
                cena, prowizja: autor === wydawca ? 0 : liczProwizje(cena, prowizjaProc), sha: sha(tekst), czas: new Date(teraz()).toISOString(),
            });
            if (!k) throw new Error('Nie złożę karty oferty (nazwa pokoju albo dane poza granicami).');
            const oferta = { ...k, podpis: await podpisz(trescKarty(k)), manifest: tekst, zgloszenie: null };
            d.oferty.unshift(oferta);
            await zapisz(d);
            oferta.zgloszenie = await zglos(oferta);
            const d2 = await czytaj();
            const w = d2.oferty.find((o) => o.id === oferta.id);
            if (w) { w.zgloszenie = oferta.zgloszenie; await zapisz(d2); }
            await wiesc(`🛒 Wystawiony pokój „${k.nazwa}” za ${k.cena} GRV (prowizja wydawcy ${k.prowizja}).`);
            return { karta: karta(oferta), zgloszenie: oferta.zgloszenie };
        });
    }

    /** Zgłoszenie karty u wydawcy (u siebie, gdy ta Katedra jest wydawcą — wtedy oferta i tak jest w katalogu). */
    async function zglos(o) {
        if (o.autor === o.wydawca) return { stan: 'w-katalogu', czas: new Date(teraz()).toISOString() };
        try {
            const w = await katedra(o.wydawca);
            const r = await f(`${w.adres}/wizytowka/pokoje/zgloszenie`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ karta: karta(o), podpis: o.podpis }), signal: AbortSignal.timeout(20_000), redirect: 'error' });
            const odp = await json(r);
            if (!r.ok || !odp?.ok) return { stan: 'odrzucone', blad: String(odp?.powod ?? odp?.blad ?? `HTTP ${r.status}`).slice(0, 300), czas: new Date(teraz()).toISOString() };
            return { stan: 'w-katalogu', czas: new Date(teraz()).toISOString() };
        } catch (e) { return { stan: 'czeka', blad: `Wydawca „${o.wydawca}” nie odpowiedział (${e.message}) — ponów zgłoszenie później.`, czas: new Date(teraz()).toISOString() }; }
    }
    /** Ponów zgłoszenie oferty, która czeka albo została odrzucona. */
    function zglosPonownie(id) {
        return poKolei(async () => {
            const d = await czytaj();
            const o = d.oferty.find((x) => x.id === id);
            if (!o) throw new Error('Nie ma takiej oferty.');
            o.zgloszenie = await zglos(o);
            await zapisz(d);
            return { karta: karta(o), zgloszenie: o.zgloszenie };
        });
    }

    /** Wycofaj ofertę: zdjęta u siebie i (podpisanym wycofaniem) u wydawcy. Kupione kopie zostają u kupujących. */
    function wycofaj(id) {
        return poKolei(async () => {
            const d = await czytaj();
            const o = d.oferty.find((x) => x.id === id);
            if (!o) throw new Error('Nie ma takiej oferty.');
            d.oferty = d.oferty.filter((x) => x.id !== id);
            await zapisz(d);
            let uWydawcy = o.autor === o.wydawca ? 'zdjete' : 'nieznane';
            if (o.autor !== o.wydawca) {
                try {
                    const w = await katedra(o.wydawca);
                    const czas = new Date(teraz()).toISOString();
                    const r = await f(`${w.adres}/wizytowka/pokoje/zgloszenie`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ wycofaj: { id, autor: o.autor, czas }, podpis: await podpisz(trescWycofania(id, o.autor, czas)) }), signal: AbortSignal.timeout(20_000), redirect: 'error' });
                    uWydawcy = r.ok ? 'zdjete' : `HTTP ${r.status}`;
                } catch (e) { uWydawcy = `wydawca nie odpowiedział (${e.message})`; }
            }
            return { id, uWydawcy };
        });
    }

    // ── WYDAWCA ──
    /** Zgłoszenie (albo wycofanie) od Katedry twórcy — publiczny POST, podpis kluczem z rejestru. */
    function przyjmijZgloszenie(cialo) {
        return poKolei(async () => {
            const odmowa = (powod) => ({ ok: false, powod });
            const jaNick = await nick();
            if (!jaNick) return odmowa('Ta Katedra nie ma nicka wizytówki.');
            if (cialo?.wycofaj) {
                const { id, autor, czas } = cialo.wycofaj;
                if (!ID_OFERTY.test(String(id)) || !NICK.test(String(autor)) || Math.abs(teraz() - Date.parse(czas)) > SWIEZOSC_MS) return odmowa('Wycofanie niepełne albo nieświeże.');
                let k; try { k = await katedra(autor); } catch (e) { return odmowa(`Twórcy nie ma w rejestrze (${e.message}).`); }
                if (!sprawdzPodpis(trescWycofania(id, autor, czas), k.klucz, cialo.podpis)) return odmowa('Podpis wycofania nie zgadza się z kluczem twórcy z rejestru.');
                const d = await czytaj();
                d.katalog = d.katalog.filter((x) => !(x.id === id && x.autor === autor));
                await zapisz(d);
                return { ok: true, wycofane: id };
            }
            const k = oczyscKarte(cialo?.karta);
            if (!k) return odmowa('Karta oferty niepełna albo złe pola.');
            if (k.wydawca !== jaNick) return odmowa(`Karta jest do wydawcy „${k.wydawca}”, nie do tej Katedry.`);
            if (k.autor === jaNick) return odmowa('Własne oferty wydawca ma w katalogu od razu.');
            if (k.prowizja !== liczProwizje(k.cena, prowizjaProc)) return odmowa(`Prowizja tego wydawcy to ${prowizjaProc}% ceny (${liczProwizje(k.cena, prowizjaProc)} GRV), a karta mówi ${k.prowizja}.`);
            let kt; try { kt = await katedra(k.autor); } catch (e) { return odmowa(`Twórcy nie ma w rejestrze otakos.wtf (${e.message}).`); }
            if (!sprawdzPodpis(trescKarty(k), kt.klucz, cialo.podpis)) return odmowa('Podpis karty nie zgadza się z kluczem twórcy z rejestru.');
            const d = await czytaj();
            const byla = d.katalog.find((x) => x.id === k.id);
            if (byla && byla.autor !== k.autor) return odmowa('To id oferty należy do innego twórcy.');
            if (!byla && d.katalog.filter((x) => x.autor === k.autor).length >= MAKS_OFERT_AUTORA) return odmowa(`Twórca ma już ${MAKS_OFERT_AUTORA} pokojów w katalogu.`);
            d.katalog = [{ ...k, podpis: cialo.podpis, przyjeto: new Date(teraz()).toISOString() }, ...d.katalog.filter((x) => x.id !== k.id)];
            await zapisz(d);
            await wiesc(`🛒 Katedra „${k.autor}” wystawiła pokój „${k.nazwa}” (${k.cena} GRV) w katalogu.`);
            return { ok: true, id: k.id };
        });
    }

    /** Publiczny katalog: własne oferty, gdy ta Katedra jest wydawcą, i przyjęte od innych. */
    async function katalogPubliczny() {
        const jaNick = await nick();
        const d = await czytaj();
        const wlasne = d.oferty.filter((o) => o.wydawca === jaNick).map((o) => ({ ...karta(o), podpis: o.podpis }));
        return { wydawca: jaNick, prowizjaProc, pokoje: [...wlasne, ...d.katalog.map(({ przyjeto, ...k }) => k)] };
    }

    /** Cena dla Rozliczeń: mój pokój → cena; pokój innego twórcy w moim katalogu → prowizja; inaczej null. */
    async function cena(id) {
        const jaNick = await nick();
        const d = await czytaj();
        const moja = d.oferty.find((o) => o.id === id);
        if (moja) return moja.cena;
        const cudza = d.katalog.find((o) => o.id === id && o.wydawca === jaNick);
        return cudza ? cudza.prowizja : null;
    }

    /** Wydanie manifestu (publiczny POST od Katedry kupującego): zapłacona cena + pokwitowanie prowizji. */
    async function wydaj(id, cialo = {}) {
        const d = await czytaj();
        const o = d.oferty.find((x) => x.id === id);
        if (!o) return { status: 404, powod: 'Ta Katedra nie ma takiego pokoju w sprzedaży.' };
        const kto = String(cialo.nick ?? ''), czas = String(cialo.czas ?? '');
        if (!NICK.test(kto) || !Number.isFinite(Date.parse(czas)) || Math.abs(teraz() - Date.parse(czas)) > POBRANIE_MS) return { status: 403, powod: 'Odbiór pokoju wymaga świeżego żądania podpisanego kluczem Katedry kupującego.' };
        let kk; try { kk = await katedra(kto); } catch { return { status: 403, powod: 'Kupującego nie ma w rejestrze.' }; }
        if (!sprawdzPodpis(trescPobrania(id, kto, czas), kk.klucz, cialo.podpis)) return { status: 403, powod: 'Podpis żądania nie zgadza się z kluczem Katedry z rejestru.' };
        if (o.cena > 0) {
            const m = await rozliczenia?.mozePobrac(id, { nick: kto, czas, podpis: cialo.podpis });
            if (!m?.tak) return { status: 402, powod: m?.powod ?? `Pokój kosztuje ${o.cena} GRV — najpierw zapłata.` };
        }
        if (o.prowizja > 0 && kto !== o.wydawca) {
            const z = oczyscZlecenie(cialo.prowizja?.zlecenie);
            const p = cialo.prowizja?.pokwitowanie;
            if (!z || z.od !== kto || z.do !== o.wydawca || z.gra !== id || z.kwota !== o.prowizja || !p?.podpis) return { status: 402, powod: `Brak pokwitowania prowizji ${o.prowizja} GRV od wydawcy „${o.wydawca}”.` };
            let kw; try { kw = await katedra(o.wydawca); } catch { return { status: 402, powod: 'Wydawcy nie ma teraz w rejestrze — nie sprawdzę pokwitowania prowizji.' }; }
            if (!sprawdzPodpis(trescPokwitowania(z, p.czas), kw.klucz, p.podpis)) return { status: 402, powod: 'Pokwitowanie prowizji nie zgadza się z kluczem wydawcy z rejestru.' };
        }
        await wiesc(`🛒 Wydany pokój „${o.nazwa}” Katedrze „${kto}”.`);
        return { status: 200, karta: karta(o), podpis: o.podpis, manifest: o.manifest };
    }

    // ── KUPUJĄCY ──
    /** Katalog wydawcy (z tunelu; gdy to ja jestem wydawcą — z dysku). */
    async function katalogWydawcy() {
        const jaNick = await nick();
        if (jaNick && jaNick === wydawca) return katalogPubliczny();
        const w = await katedra(wydawca);
        const r = await f(`${w.adres}/wizytowka/pokoje`, { signal: AbortSignal.timeout(15_000), redirect: 'error' });
        if (!r.ok) throw new Error(`Wydawca „${wydawca}” odpowiedział HTTP ${r.status}.`);
        const k = await r.json();
        return { wydawca: k?.wydawca ?? wydawca, prowizjaProc: k?.prowizjaProc ?? null, pokoje: (Array.isArray(k?.pokoje) ? k.pokoje : []).flatMap((x) => { const c = oczyscKarte(x); return c ? [{ ...c, podpis: String(x.podpis ?? '') }] : []; }) };
    }

    const plikKupionego = (id) => path.join(KUPIONE, `${id}.json`);
    async function kupione() {
        try {
            const pliki = (await fs.readdir(KUPIONE)).filter((p) => /^po-[0-9a-f]{12}\.json$/.test(p));
            const l = [];
            for (const p of pliki) { try { const k = JSON.parse(await fs.readFile(path.join(KUPIONE, p), 'utf8')); l.push({ ...k.karta, kupiono: k.kupiono }); } catch { /* uszkodzony = pomijamy */ } }
            return l.sort((a, b) => String(b.kupiono).localeCompare(String(a.kupiono)));
        } catch { return []; }
    }
    async function kupiony(id) {
        if (!ID_OFERTY.test(String(id))) return null;
        try { const k = JSON.parse(await fs.readFile(plikKupionego(id), 'utf8')); return { karta: k.karta, manifest: JSON.parse(k.manifest), kupiono: k.kupiono }; } catch { return null; }
    }

    /**
     * Kup pokój `id` z katalogu wydawcy. `cena` i `prowizja` = kwoty, które Suweren widział i potwierdził —
     * inne niż na karcie = odmowa (karta mogła się zmienić). Prowizja → cena → odbiór → sprawdzenie sha.
     */
    async function kup({ id, cena: widzianaCena, prowizja: widzianaProwizja } = {}) {
        if (!rozliczenia) throw new Error('Rozliczenia sklepu nie są podpięte.');
        const jaNick = await ja();
        if (!ID_OFERTY.test(String(id))) throw new Error('Złe id pokoju.');
        const juz = await kupiony(id);
        if (juz) return { ...juz, juz: true };
        const kat = await katalogWydawcy();
        const k = kat.pokoje.find((x) => x.id === id);
        if (!k) throw new Error('Tego pokoju nie ma w katalogu wydawcy.');
        if (k.autor === jaNick) throw new Error('To Twój własny pokój.');
        if (Number(widzianaCena) !== k.cena || Number(widzianaProwizja) !== k.prowizja) throw new Error(`Cena się zmieniła: teraz ${k.cena} GRV + prowizja ${k.prowizja} GRV. Potwierdź jeszcze raz.`);
        const kt = await katedra(k.autor);
        if (!sprawdzPodpis(trescKarty(k), kt.klucz, k.podpis)) throw new Error('Karta w katalogu nie jest podpisana kluczem twórcy z rejestru — nie kupuję.');
        // saldo na OBA przelewy sprawdzone z góry — inaczej prowizja przeszłaby, a cena już nie
        const razem = k.cena + (jaNick === k.wydawca ? 0 : k.prowizja);
        const mam = saldo ? await saldo() : 'INFINITE';
        if (mam !== 'INFINITE' && Number(mam) < razem) throw new Error(`Za mało GRV: masz ${mam}, pokój z prowizją kosztuje ${razem}.`);
        let prowizja = null;
        if (k.prowizja > 0 && jaNick !== k.wydawca) {
            const w = await rozliczenia.zaplac({ sprzedawca: k.wydawca, gra: id, kwota: k.prowizja });
            if (w.stan !== 'potwierdzona') return { stan: w.stan, krok: 'prowizja', blad: w.blad ?? 'Prowizja nie potwierdzona.' };
            prowizja = { zlecenie: oczyscZlecenie(w), pokwitowanie: w.pokwitowanie };
        }
        if (k.cena > 0) {
            const w = await rozliczenia.zaplac({ sprzedawca: k.autor, gra: id, kwota: k.cena });
            if (w.stan !== 'potwierdzona') return { stan: w.stan, krok: 'cena', blad: w.blad ?? 'Zapłata twórcy nie potwierdzona.' };
        }
        return odbierz(k, kt, prowizja);
    }

    /** Odbiór manifestu od twórcy (też ponowiony, gdy zapłata już przeszła, a łącze padło przy odbiorze). */
    async function odbierz(k, kt, prowizja) {
        const jaNick = await ja();
        const czas = new Date(teraz()).toISOString();
        const r = await f(`${kt.adres}/wizytowka/pokoj/${k.id}/odbior`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nick: jaNick, czas, podpis: await podpisz(trescPobrania(k.id, jaNick, czas)), prowizja }), signal: AbortSignal.timeout(30_000), redirect: 'error' });
        const odp = await json(r);
        if (!r.ok) return { stan: 'zaplacone', krok: 'odbior', blad: `Twórca nie wydał pokoju (HTTP ${r.status}: ${String(odp?.powod ?? odp?.blad ?? '').slice(0, 200)}) — GRV przeszły, ponów odbiór.` };
        const kk = oczyscKarte(odp?.karta);
        if (!kk || kk.id !== k.id || kk.autor !== k.autor || typeof odp.manifest !== 'string') return { stan: 'zaplacone', krok: 'odbior', blad: 'Twórca odesłał coś innego niż kupiony pokój.' };
        if (!sprawdzPodpis(trescKarty(kk), kt.klucz, odp.podpis) || sha(odp.manifest) !== kk.sha) return { stan: 'zaplacone', krok: 'odbior', blad: 'Manifest nie zgadza się z kartą podpisaną przez twórcę — nie zapisuję.' };
        let m; try { m = JSON.parse(odp.manifest); } catch { return { stan: 'zaplacone', krok: 'odbior', blad: 'Manifest od twórcy nie jest JSON-em.' }; }
        await fs.mkdir(KUPIONE, { recursive: true });
        const kupiono = new Date(teraz()).toISOString();
        await fs.writeFile(plikKupionego(k.id), JSON.stringify({ karta: kk, podpis: odp.podpis, manifest: odp.manifest, kupiono }, null, 2), 'utf8');
        await wiesc(`🛒 Kupiony pokój „${kk.nazwa}” od Katedry „${kk.autor}”.`);
        return { stan: 'kupiony', karta: kk, manifest: m, kupiono };
    }
    /** Ponów sam odbiór (zapłacone, łącze padło). Prowizję bierze z zapisanych rozliczeń. */
    async function ponowOdbior(id) {
        const kat = await katalogWydawcy();
        const k = kat.pokoje.find((x) => x.id === id);
        if (!k) throw new Error('Tego pokoju nie ma już w katalogu wydawcy.');
        const kt = await katedra(k.autor);
        const z = (await rozliczenia.stan()).zakupy.find((x) => x.gra === id && x.do === k.wydawca && x.stan === 'potwierdzona');
        return odbierz(k, kt, z ? { zlecenie: oczyscZlecenie(z), pokwitowanie: z.pokwitowanie } : null);
    }

    async function moje() { return (await czytaj()).oferty.map((o) => ({ ...karta(o), zgloszenie: o.zgloszenie })); }
    async function stan() { return { wydawca, prowizjaProc, nick: await nick(), moje: await moje(), kupione: await kupione(), rozliczenia: rozliczenia ? await rozliczenia.stan() : null }; }

    return { wystaw, zglosPonownie, wycofaj, przyjmijZgloszenie, katalogPubliczny, cena, wydaj, katalogWydawcy, kup, ponowOdbior, kupione, kupiony, moje, stan, ustawRozliczenia: (r) => { rozliczenia = r; } };
}

/** Trasy: publiczne `/wizytowka/pokoje…` (Straż `SCIEZKA_POKOJOW`) i `/api/sklep-pokojow…` (Straż: tylko maszyna). */
export function zamontujTrasySklepuPokojow(app, { sklep, rozliczenia }) {
    const cors = (res) => { res.set('Access-Control-Allow-Origin', '*'); res.set('Access-Control-Allow-Headers', 'Content-Type'); };
    const blad = (res, e, s = 400) => res.status(s).json({ success: false, error: e?.message ?? String(e) });
    app.options(/^\/wizytowka\/pokoj(e|e\/zgloszenie|\/po-[0-9a-f]{12}\/(platnosc|odbior))$/, (req, res) => { cors(res); res.sendStatus(204); });
    app.get('/wizytowka/pokoje', async (req, res) => { cors(res); try { res.json(await sklep.katalogPubliczny()); } catch (e) { blad(res, e, 500); } });
    app.post('/wizytowka/pokoje/zgloszenie', async (req, res) => { cors(res); try { const w = await sklep.przyjmijZgloszenie(req.body); res.status(w.ok ? 200 : 403).json(w); } catch (e) { blad(res, e, 500); } });
    app.post('/wizytowka/pokoj/:id/platnosc', async (req, res) => {
        cors(res);
        if (!ID_OFERTY.test(req.params.id) || req.body?.zlecenie?.gra !== req.params.id) return res.status(400).json({ odrzucone: true, powod: 'Zlecenie nie dotyczy tego pokoju.' });
        try { res.json(await rozliczenia.przyjmij(req.body)); } catch (e) { blad(res, e, 500); }
    });
    app.post('/wizytowka/pokoj/:id/odbior', async (req, res) => {
        cors(res);
        if (!ID_OFERTY.test(req.params.id)) return res.status(404).json({ powod: 'Złe id pokoju.' });
        try { const { status, ...w } = await sklep.wydaj(req.params.id, req.body); res.status(status).json(w); } catch (e) { blad(res, e, 500); }
    });

    app.get('/api/sklep-pokojow', async (req, res) => { try { res.json({ success: true, ...(await sklep.stan()) }); } catch (e) { blad(res, e, 500); } });
    app.get('/api/sklep-pokojow/katalog', async (req, res) => { try { res.json({ success: true, ...(await sklep.katalogWydawcy()) }); } catch (e) { blad(res, e, 502); } });
    app.post('/api/sklep-pokojow/wystaw', async (req, res) => { try { res.json({ success: true, ...(await sklep.wystaw(req.body ?? {})) }); } catch (e) { blad(res, e); } });
    app.post('/api/sklep-pokojow/wystaw/:id/zglos', async (req, res) => { try { res.json({ success: true, ...(await sklep.zglosPonownie(req.params.id)) }); } catch (e) { blad(res, e); } });
    app.delete('/api/sklep-pokojow/wystaw/:id', async (req, res) => { try { res.json({ success: true, ...(await sklep.wycofaj(req.params.id)) }); } catch (e) { blad(res, e); } });
    app.post('/api/sklep-pokojow/kup', async (req, res) => { try { const w = await sklep.kup(req.body ?? {}); res.status(w.stan === 'kupiony' || w.juz ? 200 : 202).json({ success: w.stan === 'kupiony' || !!w.juz, ...w }); } catch (e) { blad(res, e); } });
    app.post('/api/sklep-pokojow/kup/:id/odbior', async (req, res) => { try { const w = await sklep.ponowOdbior(req.params.id); res.status(w.stan === 'kupiony' ? 200 : 202).json({ success: w.stan === 'kupiony', ...w }); } catch (e) { blad(res, e); } });
    app.get('/api/sklep-pokojow/kupione/:id', async (req, res) => { const k = await sklep.kupiony(req.params.id); return k ? res.json({ success: true, ...k }) : res.status(404).json({ success: false, error: 'Nie ma takiego kupionego pokoju.' }); });
}

export default { utworzSklepPokojow, zamontujTrasySklepuPokojow, oczyscKarte, trescKarty, trescWycofania, liczProwizje, ID_OFERTY };
