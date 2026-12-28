/**
 * 💰 ŁADOWNIA STATKÓW, WRAKI I PULA SKARBÓW (Suweren 2026-12-27). Statek wiezie prawdziwe GRV: gdy zatonie, połowa czeka we wraku,
 * a połowa zasila Pulę Ukrytych Skarbów, do której prowadzą mapy.
 *
 * Trzy konta w Księdze GRV: `ladownia-statkow`, `wraki-statkow`, `pula-skarbow`. Każdy ruch to przelew między kontami, nigdy emisja.
 * Kto, ile i gdzie trzyma `_OtakOs_Wymiar/ladownia-statkow.json`, a liczy to kod gry (`one-jo-puso/src/statek/ladownia.ts`), nie kopia tutaj.
 *
 * ⚠️ MIEJSCA SKARBÓW I LOSOWANIE ZOSTAJĄ TUTAJ. Gra dostaje `widokMapy`: niepełna mapa nie zdradza ani punktu, ani kwoty.
 * ⚠️ Wynik wyławiania i miejsce kopania to deklaracje gry z przeglądarki Suwerena. Oszust odzyska najwyżej własną połowę wraku.
 * 🌍 WSPÓLNA PULA: `cudze` to skarby użyczone przez inne Katedry (services/WspolnaPula.js). Leżą na naszym morzu, a GRV czekają w cudzej
 *    księdze i przychodzą dopiero po wykopaniu. Nasz skarb użyczony komuś ma `dla` i u nas nikt go nie znajdzie.
 */
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';

export const KONTA = { ladownia: 'ladownia-statkow', wraki: 'wraki-statkow', pula: 'pula-skarbow' }, MAP_NA_DOBE = 6, WYZWAN_NA_DOBE = 3, TYDZIEN = 7 * 86_400_000;
const blad = (status, message) => Object.assign(new Error(message), { status }), MORZE = /^[a-z0-9-]{3,40}$/;

/** @param o {katalog, katalogGry, statki(): StatkiGrv, ksiega: {przelej, wlasciciel, saldo}, naSprzedaz(id), szyna, teraz?(), los?()} */
export function utworzLadownie(o) {
    const PLIK = path.join(o.katalog, 'ladownia-statkow.json'), teraz = o.teraz ?? (() => Date.now()), los = o.los ?? (() => crypto.randomInt(1_000_000) / 1_000_000); let kolejka = Promise.resolve();
    const poKolei = (f) => { const p = kolejka.then(f, f); kolejka = p.catch(() => {}); return p; }, czas = () => new Date(teraz()).toISOString();
    async function zasady() { const plik = path.join(o.katalogGry, 'src', 'statek', 'ladownia.ts'); let s; try { s = await fs.stat(plik); } catch { throw blad(404, 'One Jo-Puso nie zna jeszcze Ładowni. Zaktualizuj grę.'); } return import(`${new URL(`file:///${path.resolve(plik).replace(/\\/g, '/').replace(/^\/+/, '')}`).href}?t=${Math.round(s.mtimeMs)}`); }
    async function czytaj(Z) { try { const d = JSON.parse(await fs.readFile(PLIK, 'utf8')); return { ladownie: {}, mapy: [], cudze: [], ...d, morze: d.morze ?? Z.pusteMorze() }; } catch (e) { if (e.code === 'ENOENT') return { ladownie: {}, mapy: [], cudze: [], morze: Z.pusteMorze() }; throw blad(500, 'Plik Ładowni jest nieczytelny. Nic nie zmieniam.'); } }
    const zapisz = async (d) => { await fs.mkdir(o.katalog, { recursive: true }); const t = `${PLIK}.nowy`; await fs.writeFile(t, JSON.stringify(d, null, 1), 'utf8'); await fs.rename(t, PLIK); };
    const wiesc = (tresc) => { Promise.resolve(o.szyna?.nadaj?.({ agent: 'bilans', rodzaj: 'statek', tresc })).catch(() => {}); }, ok = (w) => { if (!w.ok) throw blad(409, w.powod); return w; };
    const kapitan = async () => { const w = await o.ksiega.wlasciciel(); if (!w) throw blad(409, 'Księga tej Katedry nie ma jeszcze właściciela.'); return w; };
    const naWodzie = (Z, morze) => () => { const r = () => Math.round((los() * 2 - 1) * Z.ZASIEG_MORZA); return { morze, x: r(), z: r() }; };
    const ladowniaStatku = (Z, d, n) => ({ ...Z.pustaLadownia(['z-desek', 'klepkowy', 'debowy', 'okuty'].findIndex((k) => n.statek.moduly.kadlub === `kadlub-${k}`)), grv: d.ladownie[n.statek.id] ?? 0 });
    /** Najpierw Księga, potem nasz plik. Gdy most padnie pomiędzy, `stan().zgodne` pokaże różnicę zamiast ją ukryć. */
    const ruch = (od, doK, ile, notatka) => (ile > 0 ? o.ksiega.przelej(od, doK, ile, notatka) : null);
    const statekW = async (id, stan, powod) => { const n = await o.statki().wezel(id); if (n.stan !== stan) throw blad(409, powod); return n; };

    /** Morze oczami map: nasze skarby i cudze, które mamy do odkrycia. Kwoty cudzych nie znamy, więc stoi tam 1 i nigdzie nie jest liczona. */
    const wszystkie = (d) => ({ ...d.morze, skarby: [...d.morze.skarby, ...d.cudze.filter((c) => c.stan === 'ukryty').map((c) => ({ id: c.id, morze: c.morze, x: c.x, z: c.z, kawalki: c.kawalki, grv: 1, stan: 'ukryty', od: '', zeStatku: '' }))] });
    const wPuli = (d, id, f) => poKolei(async () => { const Z = await zasady(), x = await czytaj(Z), byl = JSON.stringify(x), w = await f(x, x.morze.skarby.find((s) => s.id === id), Z); if (JSON.stringify(x) !== byl) await zapisz(x); return w; });

    const przeladunek = (id, ile, tam) => poKolei(async () => {
        const Z = await zasady(), d = await czytaj(Z), n = await statekW(id, 'w-porcie', 'Ładunek zmienia się tylko w porcie.'), l = ladowniaStatku(Z, d, n), kto = await kapitan();
        if (tam) { if (await o.naSprzedaz?.(id)) throw blad(409, 'Ten statek stoi w Sklepie. Zdejmij ofertę, zanim go załadujesz.'); const s = await o.ksiega.saldo(kto); if (s !== 'INFINITE' && Number(s) < ile) throw blad(409, `Masz ${s} GRV.`); }
        const w = ok(tam ? Z.zaladuj(l, ile) : Z.wyladuj(l, ile)); await (tam ? ruch(kto, KONTA.ladownia, ile, { co: 'zaladunek', statek: id }) : ruch(KONTA.ladownia, kto, ile, { co: 'wyladunek', statek: id })); d.ladownie[id] = w.ladownia.grv; await zapisz(d); return { ladownia: w.ladownia };
    });
    const L = {
        konta: KONTA, ladunek: async (id) => (await czytaj(await zasady())).ladownie[id] ?? 0,
        zaladuj: ({ id, ile } = {}) => przeladunek(id, ile, true), wyladuj: ({ id, ile } = {}) => przeladunek(id, ile, false),
        /** Przeprawa udana: opłata schodzi z ładowni i zasila pulę na nowym morzu. Każde morze raz na statek. */
        oplata: ({ id, nr, morze } = {}) => poKolei(async () => { const Z = await zasady(), d = await czytaj(Z), n = await statekW(id, 'w-rejsie', 'Tego statku nie ma na morzu.'); if (!Number.isInteger(nr) || nr < 1 || nr > 9 || !MORZE.test(morze ?? '')) throw blad(400, 'Nie wiem, na które morze.'); d.oplacone ??= {}; const k = `${id}|${nr}`; if (d.oplacone[k]) return { ladownia: ladowniaStatku(Z, d, n), oplata: 0 };
            const w = ok(Z.oplac(ladowniaStatku(Z, d, n), d.morze, nr, { id: `${id.slice(7)}w${nr}`, od: czas(), miejsce: naWodzie(Z, morze) })); await ruch(KONTA.ladownia, KONTA.pula, w.oplata, { co: 'wstep', statek: id, morze }); d.ladownie[id] = w.ladownia.grv; d.morze = w.morze; d.oplacone[k] = czas(); await zapisz(d); return { ladownia: w.ladownia, oplata: w.oplata }; }),
        /** Woła StatkiGrv po wpisie `rozbicie`. Drugi raz dla tego samego statku nic nie robi. */
        zatop: ({ id, nazwa, morze, x, z }) => poKolei(async () => { const Z = await zasady(), d = await czytaj(Z), grv = d.ladownie[id] ?? 0; if (!grv) return { wrak: 0, pula: 0 }; const g = (v) => Math.max(-80, Math.min(80, Number.isFinite(v) ? v : 0));
            const w = Z.zatop({ wersja: 1, grv, pojemnosc: grv }, d.morze, { id: id.slice(7), statek: id, nazwa, gdzie: { morze, x: g(x), z: g(z) }, kiedy: czas(), miejsce: naWodzie(Z, morze) }); await ruch(KONTA.ladownia, KONTA.wraki, w.wrak, { co: 'zatoniecie', statek: id }); await ruch(KONTA.ladownia, KONTA.pula, w.pula, { co: 'zatoniecie', statek: id }); delete d.ladownie[id]; d.morze = w.morze; await zapisz(d); wiesc(`🌊 Z „${nazwa}” poszło na dno ${grv} GRV: ${w.wrak} czeka we wraku, ${w.pula} w Puli Skarbów.`); return { wrak: w.wrak, pula: w.pula }; }),
        wylow: ({ wrak, czesc } = {}) => poKolei(async () => { const Z = await zasady(), d = await czytaj(Z), k = d.morze.wraki.find((q) => q.id === wrak), w = ok(Z.wylow(d.morze, wrak, czesc, { kiedy: czas(), miejsce: naWodzie(Z, k?.morze) })); await ruch(KONTA.wraki, await kapitan(), w.odzyskane, { co: 'wylowione', wrak }); await ruch(KONTA.wraki, KONTA.pula, w.doPuli, { co: 'prad', wrak }); d.morze = w.morze; await zapisz(d); wiesc(`🪝 Hak wyciągnął ${w.odzyskane} GRV z wraku „${k.nazwa}”.`); return { odzyskane: w.odzyskane, doPuli: w.doPuli }; }),
        mapa: ({ zrodlo } = {}) => poKolei(async () => { const Z = await zasady(), d = await czytaj(Z); if (!Object.hasOwn(Z.ZRODLA_MAP, zrodlo ?? '')) throw blad(400, 'Nie wiem, skąd ta mapa.'); d.mapy = d.mapy.filter((t) => teraz() - t < 86_400_000); if (zrodlo === 'proba') { if (!d.wyzwanie) throw blad(409, 'Ta mapa jest za wygrane wyzwanie, a żadne nie jest opłacone.'); d.wyzwanie = false; } else { if (d.mapy.length >= MAP_NA_DOBE) throw blad(429, 'Dziś morze nie odda już żadnej mapy.'); d.mapy.push(teraz()); }
            d.szukal = teraz(); const w = Z.znajdzKawalek(wszystkie(d), zrodlo, los()); if (!w.ok) { if (zrodlo !== 'proba') d.mapy.pop(); await zapisz(d); void o.poMapie?.(); throw blad(409, w.powod); } const s = w.morze.skarby.find((q) => q.id === w.skarb), c = d.cudze.find((q) => q.id === w.skarb); if (c) c.kawalki = s.kawalki; else d.morze = { ...d.morze, skarby: d.morze.skarby.map((q) => (q.id === s.id ? s : q)) }; await zapisz(d); void o.poMapie?.(); return { mapa: { ...Z.widokMapy(s), od: c?.od ?? null } }; }),
        /** Wyzwanie na arenie za opłatą z ładowni. Wygrana daje mapę ze źródła `proba`. */
        wyzwanie: ({ id, morze } = {}) => poKolei(async () => { const Z = await zasady(), d = await czytaj(Z), n = await statekW(id, 'w-rejsie', 'Wyzwania opłaca statek ze Skarbca, który jest na morzu.'); if (!MORZE.test(morze ?? '')) throw blad(400, 'Nie wiem, które to morze.'); d.wyzwania = (d.wyzwania ?? []).filter((t) => teraz() - t < 86_400_000); if (d.wyzwania.length >= WYZWAN_NA_DOBE) throw blad(429, `Wyzwania za GRV: ${WYZWAN_NA_DOBE} na dobę. Wróć jutro.`);
            const w = ok(Z.oplacWyzwanie(ladowniaStatku(Z, d, n), d.morze, { id: `${id.slice(7)}q${Math.round(teraz()).toString(36)}`, od: czas(), miejsce: naWodzie(Z, morze) })); await ruch(KONTA.ladownia, KONTA.pula, w.oplata, { co: 'wyzwanie', statek: id }); d.ladownie[id] = w.ladownia.grv; d.morze = w.morze; d.wyzwania.push(teraz()); d.wyzwanie = true; await zapisz(d); return { ladownia: w.ladownia, oplata: w.oplata }; }),
        wykop: (c = {}) => (String(c.skarb).startsWith('cudzy-') ? L.wykopCudzy(c) : L.wykopSwoj(c)),
        async wykopCudzy({ skarb, morze, x, z }) { const c = await poKolei(async () => { const Z = await zasady(), d = await czytaj(Z), q = d.cudze.find((s) => s.id === skarb); if (q?.stan !== 'zgloszony') { ok(Z.wykop(wszystkie(d), skarb, { gdzie: { morze, x: Number(x), z: Number(z) }, znalazca: await kapitan() })); q.stan = 'zgloszony'; await zapisz(d); } return q; }); return o.zglosCudzy(c); },
        wykopSwoj: ({ skarb, morze, x, z } = {}) => poKolei(async () => { const Z = await zasady(), d = await czytaj(Z), kto = await kapitan(), w = ok(Z.wykop(d.morze, skarb, { gdzie: { morze, x: Number(x), z: Number(z) }, znalazca: kto })), s = d.morze.skarby.find((q) => q.id === skarb); await ruch(KONTA.pula, kto, w.grv, { co: 'skarb', skarb }); d.morze = w.morze; await zapisz(d); wiesc(`🗺️ Wykopany skarb: ${w.grv} GRV. Kiedyś wiózł je „${s.zeStatku}”.`); return { grv: w.grv, zeStatku: s.zeStatku }; }),
        async stan() { const Z = await zasady(), d = await poKolei(() => czytaj(Z)), kto = await o.ksiega.wlasciciel(), S = async (k) => Number(await o.ksiega.saldo(k)) || 0, naDnie = d.morze.wraki.filter((w) => w.stan === 'na-dnie'), ukryte = d.morze.skarby.filter((s) => s.stan === 'ukryty'), suma = (l) => l.reduce((a, b) => a + b, 0);
            const flota = (await o.statki().lista()).filter((n) => n.stan !== 'rozbity').map((n) => ({ id: n.statek.id, ...ladowniaStatku(Z, d, n) }));
            return { saldo: kto ? await o.ksiega.saldo(kto) : 0, ladownie: flota, wraki: naDnie.map(({ id, nazwa, grv, morze, x, z }) => ({ id, nazwa, grv, morze, x, z })), mapy: wszystkie(d).skarby.filter((s) => s.stan === 'ukryty' && s.kawalki).map((s) => ({ ...Z.widokMapy(s), od: d.cudze.find((c) => c.id === s.id)?.od ?? null })), wyzwanie: { oplata: Z.OPLATA_WYZWANIA, zostalo: WYZWAN_NA_DOBE - (d.wyzwania ?? []).filter((t) => teraz() - t < 86_400_000).length }, wspolna: { wlaczona: d.wspolna !== false, uzyczone: ukryte.filter((s) => s.dla).length, cudze: d.cudze.map(({ x, z, ...c }) => c).slice(-20) }, pula: { skarbow: ukryte.length, grv: suma(ukryte.map((s) => s.grv)) }, oplaty: Z.OPLATA_MORZA, oplacone: Object.keys(d.oplacone ?? {}), zgodne: await S(KONTA.ladownia) === suma(Object.values(d.ladownie)) && await S(KONTA.wraki) === suma(naDnie.map((w) => w.grv)) && await S(KONTA.pula) === suma(ukryte.map((s) => s.grv)) }; },
        // ── 🌍 dla WspolnaPula.js: jedno miejsce, które pisze plik ──
        wspolna: async () => (await czytaj(await zasady())).wspolna !== false, czySzukal: async () => teraz() - ((await czytaj(await zasady())).szukal ?? 0) < TYDZIEN,
        ustawWspolna: ({ wlacz } = {}) => wPuli(null, null, (d) => { d.wspolna = !!wlacz; return { wlaczona: d.wspolna }; }),
        /** Użycza Katedrze jednego skarbu bez zaczętej mapy. Najwyżej 2 naraz i 3 na dobę, a po 8 dniach skarb wraca do nas. */
        uzycz: (dla) => wPuli(null, null, (d) => { d.uzyczenia = (d.uzyczenia ?? []).filter((u) => teraz() - u.t < 86_400_000); for (const s of d.morze.skarby) if (s.dla && s.stan === 'ukryty' && teraz() - s.uzyczony > TYDZIEN + 86_400_000) { delete s.dla; delete s.uzyczony; } if (d.wspolna === false) return null; if (d.morze.skarby.filter((s) => s.dla === dla && s.stan === 'ukryty').length >= 2 || d.uzyczenia.filter((u) => u.dla === dla).length >= 3) return null; const l = d.morze.skarby.filter((s) => s.stan === 'ukryty' && !s.dla && !s.kawalki), s = l[Math.floor(los() * l.length)]; if (!s) return null; s.dla = dla; s.uzyczony = teraz(); d.uzyczenia.push({ dla, t: teraz() }); return { skarb: s.id, morze: s.morze, x: s.x, z: s.z }; }),
        /** Ktoś wykopał nasz użyczony skarb. Skarb schodzi z puli, a przelew robi WspolnaPula. Powtórka oddaje to samo. */
        wydaj: (id, dla) => wPuli(null, id, (_d, s) => { if (!s || s.dla !== dla || !['ukryty', 'wydany'].includes(s.stan)) return null; s.stan = 'wydany'; s.znalazca = dla; return { grv: s.grv, zeStatku: s.zeStatku }; }),
        cofnijWydanie: (id) => wPuli(null, id, (_d, s) => { if (s?.stan === 'wydany') { s.stan = 'ukryty'; delete s.dla; delete s.znalazca; } }),
        przyjmijCudzy: (od, c) => wPuli(null, null, (d) => { const id = `cudzy-${od}-${c.skarb}`; if (d.cudze.some((q) => q.id === id)) return; d.cudze.push({ id, od, skarb: c.skarb, morze: c.morze, x: c.x, z: c.z, kawalki: 0, stan: 'ukryty', t: teraz() }); }),
        cudze: () => wPuli(null, null, (d) => { d.cudze = d.cudze.filter((c) => c.stan === 'zgloszony' || teraz() - c.t < TYDZIEN).slice(-40); return d.cudze; }), cudzeOdczyt: async () => (await czytaj(await zasady())).cudze,
        zamknijCudzy: (id, pola) => wPuli(null, null, (d) => { const c = d.cudze.find((q) => q.id === id); if (c) Object.assign(c, pola); }),
    };
    return L;
}

/** Trasy — PRZED `/api/grv/:id`. Tylko maszyna Suwerena. */
export function zamontujTrasyLadowni(app, L) {
    const trasa = (f) => async (req, res) => { if (req.lokalny === false) return res.status(403).json({ success: false, message: 'Ładownię prowadzi tylko maszyna Suwerena.' }); try { res.json({ success: true, ...await f(req.body ?? {}) }); } catch (e) { res.status(e.status ?? 500).json({ success: false, message: e.message }); } };
    app.get('/api/grv/ladownia', trasa(() => L.stan())); for (const t of ['zaladuj', 'wyladuj', 'oplata', 'wyzwanie', 'wylow', 'mapa', 'wykop']) app.post(`/api/grv/ladownia/${t}`, trasa((c) => L[t](c)));
}
