/**
 * ⛵🛒 SKLEP STATKÓW — odsprzedaż statków GRV między Katedrami (Suweren 2026-12-27: „transfer GRV między Katedrami i automatyczny
 * podział 10% tantiem dla Katedry-twórcy projektu przy każdej odsprzedaży”).
 *
 * Pieniądze idą istniejącymi Rozliczeniami Katedr (podpisane zlecenie → pokwitowanie), dwiema osobnymi drogami:
 *   ZAPŁATA    kupujący → sprzedający, pełna cena; z pokwitowaniem wraca AKT WŁASNOŚCI podpisany przez sprzedającego
 *   TANTIEMY   sprzedający → twórca, 10% ceny, od razu po sprzedaży; dowodem jest zlecenie podpisane przez kupującego
 * Statek ma METRYKĘ: wpis wodowania podpisany przez twórcę. Płynie z nim z portu do portu, więc sprzedający nie może podać innego
 * twórcy, żeby ominąć tantiemy: kupujący sprawdza metrykę kluczem twórcy z rejestru, zanim wpuści statek do Skarbca.
 *
 * Numer oferty jest jednorazowy (`statek-…-<8 hex>`): statek może wrócić i być sprzedany jeszcze raz, a oferta nie.
 * ⚠️ UCZCIWIE: księgi są osobne. Gdy twórca śpi, tantiemy czekają odłożone i idą same, kiedy wróci (co 10 minut). Sprzedający,
 *    który przerobi własną Katedrę, może ich nie wysłać. Kupujący i twórca mają wtedy podpisany dowód sprzedaży, nie blokadę.
 */
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { oczyscZlecenie, sprawdzPodpis, trescZlecenia } from './RozliczeniaKatedr.js';
import { podzialCeny, skrotWpisu, trescWpisu } from './StatkiGrv.js';

export const ID_OFERTY = /^(statek-[0-9a-f]{12})-[0-9a-f]{8}$/, MIN_CENA = 10, MAKS_CENA = 1_000_000, NICK = /^[a-z0-9][a-z0-9-]{2,31}$/;
const blad = (status, message) => Object.assign(new Error(message), { status });
/** To podpisuje sprzedający: cały akt w stałej kolejności pól. */
export const trescAktu = (a) => `otakos-akt-statku\n${JSON.stringify([a.oferta, a.sprzedawca, a.kupujacy, a.cena, a.czas, a.projekt, a.statek, a.metryka])}`;
/** Tantiemy z podpisanego zlecenia sprzedaży. `null`, gdy dowód nie pasuje. */
const zDowodu = (z, x) => { const s = oczyscZlecenie(x?.zlecenie); return s && ID_OFERTY.test(s.gra) && s.do === z.od && s.gra === z.gra.slice('tantiemy-'.length) ? s : null; };

/** @param o {katalog, nick(), podpisz(t), katedra(nick), katedry(), statki, szyna, fetch?, teraz?()} — rozliczenia dochodzą przez `ustawRozliczenia`. */
export function utworzSklepStatkow({ katalog, nick, podpisz, katedra, katedry, statki, ladunek = null, szyna = null, fetch: f = globalThis.fetch, teraz = () => Date.now() }) {
    const PLIK = path.join(katalog, 'sklep-statkow.json'); let zaplata = null, tantiemy = null, kolejka = Promise.resolve();
    const poKolei = (fn) => { const p = kolejka.then(fn, fn); kolejka = p.catch(() => {}); return p; };
    const czytaj = async () => { try { return { oferty: {}, akty: {}, ...JSON.parse(await fs.readFile(PLIK, 'utf8')) }; } catch (e) { if (e.code === 'ENOENT') return { oferty: {}, akty: {} }; throw blad(500, 'Plik Sklepu Statków jest nieczytelny. Nic nie zmieniam.'); } };
    const zapisz = async (d) => { await fs.mkdir(katalog, { recursive: true }); const t = `${PLIK}.nowy`; await fs.writeFile(t, JSON.stringify(d, null, 1), 'utf8'); await fs.rename(t, PLIK); };
    const wiesc = (tresc) => { Promise.resolve(szyna?.nadaj?.({ agent: 'kupiec', rodzaj: 'statek', tresc })).catch(() => {}); };
    const ja = async () => { const n = await nick(); if (!n) throw blad(409, 'Katedra nie ma nicku. Ustaw go w karcie Wystawy (🪪 Wizytówka).'); return n; };
    const karta = (o, n) => ({ oferta: o.oferta, cena: o.cena, kiedy: o.kiedy, projekt: n.projekt, statek: { id: n.statek.id, nazwa: n.statek.nazwa, moduly: n.statek.moduly, statystyki: n.statek.statystyki, wycena_grv: n.statek.wycena_grv, uszkodzenia: n.statek.uszkodzenia, morza: n.statek.historia.morza.length, dorobek: n.statek.historia.dorobek } });

    // ── sprzedający ──
    const wystaw = ({ id, cena } = {}) => poKolei(async () => {
        const jaNick = await ja(), n = await statki.wezel(id); if (n.stan !== 'w-porcie') throw blad(409, 'Wystawić można tylko statek, który stoi w porcie.');
        if (await ladunek?.(id)) throw blad(409, 'W ładowni leżą GRV. Wyładuj je w Stoczni, zanim wystawisz statek.');
        if (!Number.isInteger(cena) || cena < MIN_CENA || cena > MAKS_CENA) throw blad(400, `Cena to całe GRV, od ${MIN_CENA} do ${MAKS_CENA}.`);
        const d = await czytaj(); d.oferty[id] = { oferta: `${id}-${crypto.randomBytes(4).toString('hex')}`, cena, kiedy: new Date(teraz()).toISOString() }; await zapisz(d); return { oferta: karta(d.oferty[id], n), podzial: podzialCeny(cena, { tworca: n.projekt.tworca_katedra, sprzedawca: jaNick, procent: n.projekt.tantiemy_procent }) };
    });
    const wycofaj = ({ id } = {}) => poKolei(async () => { const d = await czytaj(); if (!d.oferty[id]) throw blad(404, 'Tego statku nie ma w Sklepie.'); if (await zaplata.sprzedane(d.oferty[id].oferta)) throw blad(409, 'Za ten statek ktoś już zapłacił.'); delete d.oferty[id]; await zapisz(d); return { id }; });
    const naSprzedaz = async (id) => !!(await czytaj()).oferty[id];
    async function oferty() { const d = await czytaj(), l = []; for (const [id, o] of Object.entries(d.oferty)) { const n = await statki.wezel(id).catch(() => null); if (n?.stan === 'w-porcie') l.push(karta(o, n)); } return l; }
    /** Cena oferty dla Rozliczeń. Zapłacona, zdjęta albo z innym statkiem = `null`. */
    async function cenaOferty(oferta) { const id = ID_OFERTY.exec(oferta)?.[1], o = id && (await czytaj()).oferty[id]; if (!o || o.oferta !== oferta || await zaplata.sprzedane(oferta)) return null; return (await statki.wezel(id).catch(() => null))?.stan === 'w-porcie' ? o.cena : null; }
    /** Po zapłacie: statek schodzi z naszej floty, powstaje podpisany akt, a tantiemy ruszają do twórcy. Powtórka oddaje ten sam akt. */
    const wydaj = (wpis) => poKolei(async () => {
        const d = await czytaj(), byl = d.akty[wpis.gra]; if (byl) return byl; const id = ID_OFERTY.exec(wpis.gra)[1], jaNick = await ja(), n = await statki.wezel(id), metryka = await statki.metryka(id);
        const akt = { oferta: wpis.gra, sprzedawca: jaNick, kupujacy: wpis.od, cena: wpis.kwota, czas: new Date(teraz()).toISOString(), projekt: n.projekt, statek: n.statek, metryka }, podpis = await podpisz(trescAktu(akt));
        await statki.sprzedaj({ id, oferta: wpis.gra, kupujacy: wpis.od, cena: wpis.kwota });
        const t = podzialCeny(wpis.kwota, { tworca: n.projekt.tworca_katedra, sprzedawca: jaNick, procent: n.projekt.tantiemy_procent }).tworca;
        d.akty[wpis.gra] = { akt, podpis }; delete d.oferty[id]; if (t) (d.doTworcy ??= {})[wpis.gra] = { tworca: n.projekt.tworca_katedra, kwota: t, nazwa: n.statek.nazwa, zalacznik: { zlecenie: oczyscZlecenie(wpis), podpis: wpis.podpisZlecenia } }; await zapisz(d); void dopilnuj(); return d.akty[wpis.gra];
    });

    // ── twórca ──
    /** Ile mają wynosić tantiemy, które ktoś właśnie przysyła: 10% ze zlecenia podpisanego przez kupującego, za statek naszego projektu. */
    async function cenaTantiem(gra, { zlecenie: z, zalacznik: x } = {}) {
        const s = z && gra.startsWith('tantiemy-') ? zDowodu(z, x) : null; if (!s) return null; const m = await statki.metryka(ID_OFERTY.exec(s.gra)[1]).catch(() => null), jaNick = await nick(); if (m?.wlasciciel !== jaNick) return null;
        const k = await katedra(s.od).catch(() => null); return k && sprawdzPodpis(trescZlecenia(s), k.klucz, x.podpis) ? podzialCeny(s.kwota, { tworca: jaNick, sprzedawca: z.od, procent: m.dane.tantiemy_procent }).tworca || null : null;
    }

    // ── kupujący ──
    async function zKatedry(n) { const k = await katedra(n), r = await f(`${k.adres}/wizytowka/statki`, { signal: AbortSignal.timeout(12_000), redirect: 'error' }), d = await r.json().catch(() => null); if (!r.ok || d?.nick !== n || !Array.isArray(d.statki)) throw blad(502, `Katedra „${n}” nie ma jeszcze Sklepu Statków.`); return d.statki.filter((o) => ID_OFERTY.test(o?.oferta) && Number.isInteger(o.cena) && typeof o.statek?.nazwa === 'string').slice(0, 24).map((o) => ({ ...o, katedra: n })); }
    async function siec() { const jaNick = await nick(), l = (await katedry()).filter((k) => NICK.test(k.nick ?? '') && k.nick !== jaNick).slice(0, 30), w = await Promise.allSettled(l.map((k) => zKatedry(k.nick))); return { katedr: l.length, statki: w.flatMap((x) => (x.status === 'fulfilled' ? x.value : [])), milcza: l.filter((_, i) => w[i].status === 'rejected').map((k) => k.nick) }; }
    /** Akt od sprzedającego: jego podpis, my jako kupujący i metryka podpisana kluczem twórcy z rejestru. */
    async function odbierz(z) {
        const { akt: a, podpis } = z.dodatek ?? {}, zle = (co) => blad(409, `Akt własności się nie zgadza: ${co}. Statku nie wpuszczam do Skarbca, a pokwitowanie zapłaty masz w rozliczeniach.`), id = ID_OFERTY.exec(z.gra)[1]; if (!a) throw blad(502, 'Zapłata przeszła, ale akt własności jeszcze nie dotarł. Dopytam sam za kilka minut.');
        if (a.oferta !== z.gra || a.sprzedawca !== z.do || a.kupujacy !== z.od || a.cena !== z.kwota || a.statek?.id !== id) throw zle('dotyczy innej sprzedaży'); if (!sprawdzPodpis(trescAktu(a), (await katedra(z.do)).klucz, podpis)) throw zle('podpis sprzedającego');
        const m = a.metryka, t = m?.wlasciciel; if (m?.id !== id || m.rodzaj !== 'wodowanie' || m.skrot !== skrotWpisu(m) || a.projekt?.tworca_katedra !== t || a.projekt.tantiemy_procent !== m.dane?.tantiemy_procent || a.statek.tworca_katedra !== t) throw zle('metryka mówi co innego o twórcy'); if (!sprawdzPodpis(trescWpisu(m), (await katedra(t)).klucz, m.podpis)) throw zle('podpis twórcy na metryce');
        return statki.przyjmij({ statek: a.statek, projekt: { tworca_katedra: t, tantiemy_procent: m.dane.tantiemy_procent }, metryka: m, od: z.do, cena: z.kwota, oferta: z.gra });
    }
    async function kup({ katedra: od, oferta, cena } = {}) {
        if (!NICK.test(od ?? '') || !ID_OFERTY.test(oferta ?? '')) throw blad(400, 'Nie wiem, który statek kupujesz.'); const o = (await zKatedry(od)).find((x) => x.oferta === oferta); if (!o) throw blad(404, 'Tej oferty już nie ma.'); if (o.cena !== cena) throw blad(409, `Cena zmieniła się na ${o.cena} GRV. Potwierdź ją jeszcze raz.`);
        const z = await zaplata.zaplac({ sprzedawca: od, gra: oferta, kwota: cena }); if (z.stan !== 'potwierdzona') throw blad(409, z.blad ?? 'Zapłata nie przeszła.'); try { return { ...await odbierz(z), zaplacone: cena }; } catch (e) { throw e.status ? e : blad(409, `Zapłacone ${cena} GRV. Statek wpłynie sam, gdy sprawdzę podpisy: ${e.message}`); }
    }

    /** 🔁 Co zostało niedomknięte przez uśpioną Katedrę: tantiemy do wysłania, zapłaty do ponowienia i akty do odebrania. */
    let pilnuje = null;
    function dopilnuj() { return (pilnuje ??= (async () => {
        const d = await poKolei(czytaj); for (const [oferta, t] of Object.entries(d.doTworcy ?? {})) { let w; try { w = await tantiemy.zaplac({ sprzedawca: t.tworca, gra: `tantiemy-${oferta}`, kwota: t.kwota, zalacznik: t.zalacznik }); } catch (e) { w = { stan: 'blad', blad: e.message }; } await poKolei(async () => { const q = await czytaj(), x = q.doTworcy?.[oferta]; if (!x) return; if (w.stan === 'potwierdzona') { delete q.doTworcy[oferta]; (q.oddane ??= []).push({ oferta, tworca: x.tworca, kwota: x.kwota, nazwa: x.nazwa, kiedy: new Date(teraz()).toISOString() }); wiesc(`💰 Tantiemy ${x.kwota} GRV za „${x.nazwa}” poszły do twórcy projektu, Katedry „${x.tworca}”.`); } else x.blad = w.blad ?? w.stan; await zapisz(q); }); }
        for (const z of (await zaplata.stan()).zakupy) { if (!['wyslana', 'potwierdzona'].includes(z.stan)) continue; if (await statki.odebrany(z.gra)) continue; if (z.dodatek) { await odbierz(z).catch(() => {}); continue; } const w = await zaplata.ponow(z.id, { poDodatek: true }).catch(() => null); if (w?.stan === 'potwierdzona' && w.dodatek) await odbierz(w).catch(() => {}); }
    })().catch(() => {}).finally(() => { pilnuje = null; })); }

    return {
        ustawRozliczenia(z, t) { zaplata = z; tantiemy = t; }, wystaw, wycofaj, naSprzedaz, oferty, cenaOferty, cenaTantiem, wydaj, siec, kup, dopilnuj, odbierz,
        async publiczne() { const n = await nick(); return { nick: n, statki: n ? await oferty() : [] }; },
        async stan() { const d = await czytaj(), mam = await statki.lista(), jaNick = await nick(); return { nick: jaNick, flota: mam.map((n) => ({ ...n, oferta: d.oferty[n.statek.id] ?? null })), tantiemy: { czekaja: Object.values(d.doTworcy ?? {}).map(({ zalacznik, ...t }) => t), oddane: (d.oddane ?? []).slice(-20).reverse(), dostane: (await tantiemy.stan()).sprzedaz.map((x) => ({ od: x.od, kwota: x.kwota, kiedy: x.kiedy })) }, zakupy: (await zaplata.stan()).zakupy.map(({ dodatek, ...z }) => ({ ...z, akt: !!dodatek })), minimum: MIN_CENA }; },
    };
}

/** Trasy: `/api/sklep-statkow*` tylko maszyna, `/wizytowka/statki` i zapłaty publiczne (podpisy z rejestru). */
export function zamontujTrasySklepuStatkow(app, { sklep: S, zaplata, tantiemy }) {
    const trasa = (f) => async (req, res) => { if (req.lokalny === false) return res.status(403).json({ success: false, message: 'Statkami handluje tylko maszyna Suwerena.' }); try { res.json({ success: true, ...await f(req.body ?? {}) }); } catch (e) { res.status(e.status ?? 400).json({ success: false, message: e.message }); } };
    app.get('/api/sklep-statkow', trasa(() => S.stan())); app.get('/api/sklep-statkow/siec', trasa(() => S.siec())); app.post('/api/sklep-statkow/wystaw', trasa((c) => S.wystaw(c))); app.post('/api/sklep-statkow/wycofaj', trasa((c) => S.wycofaj(c))); app.post('/api/sklep-statkow/kup', trasa((c) => S.kup(c))); app.post('/api/sklep-statkow/dopilnuj', trasa(async () => { await S.dopilnuj(); return S.stan(); }));
    const cors = (_q, r, n) => { r.set('Access-Control-Allow-Origin', '*'); n(); }, licz = new Map();
    app.get('/wizytowka/statki', cors, async (_q, r) => { try { r.json(await S.publiczne()); } catch (e) { r.status(500).json({ success: false, message: e.message }); } });
    app.post(/^\/wizytowka\/statek\/(statek-[0-9a-f]{12}-[0-9a-f]{8}|tantiemy)\/platnosc$/, cors, async (req, res) => {
        const m = Math.floor(Date.now() / 60_000), kto = `${req.ip}|${m}`; if (licz.size > 500) licz.clear(); licz.set(kto, (licz.get(kto) ?? 0) + 1); if (licz.get(kto) > 20) return res.status(429).json({ success: false, powod: 'Za dużo prób, odczekaj minutę.' });
        try { const w = await (req.params[0] === 'tantiemy' ? tantiemy : zaplata).przyjmij(req.body ?? {}); res.status(w.odrzucone ? 409 : 200).json({ success: !w.odrzucone, ...w }); } catch (e) { res.status(500).json({ success: false, powod: e.message }); }
    });
}
