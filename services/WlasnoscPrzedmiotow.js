/**
 * 🧭 WŁASNOŚĆ PRZEDMIOTÓW GRV (Suweren 2026-12-24: „jeden przedmiot miał jednego właściciela / jedno aktywne miejsce
 * i przechodził z gry do gry bez duplikowania”).
 *
 * KSIĘGA RUCHÓW zamiast tabeli stanów: przedmiot jest tam, gdzie mówi jego OSTATNI wpis, więc nie może być w dwóch grach.
 * Wpisy: `narodziny` (gra zgłasza zdobycie), `portal` (gra → gra), `przywolanie` (z dowolnej gry do domu, czyli do gry,
 * z której przedmiot pochodzi). Każdy wpis niesie skrót poprzedniego i podpis ed25519 Katedry; przerwany łańcuch = most
 * odmawia pracy i niczego nie nadpisuje. Przejście kilku przedmiotów to jeden zapis pliku: przechodzą wszystkie albo żaden.
 *
 * Jedność pilnuje para (gra, id przedmiotu), nie numer pieczęci: nowa wersja katalogu dałaby nowy numer, a to dalej ten sam
 * relikt. Drugie „zdobycie” (nowa wyprawa, stary zapis gry) nic nie dokłada.
 *
 * GRANICE: właścicielem jest ta Katedra (nick wizytówki); przekazanie innej Katedrze to osobny krok. Most wierzy grze na
 * słowo, że gracz przedmiot zdobył — gra liczy się w przeglądarce Suwerena i nikt inny tych tras nie woła (Straż: maszyna).
 */
import crypto from 'crypto';
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';

const ID_GRY = /^[a-z0-9][a-z0-9-]{1,47}$/;
const RODZAJE = new Set(['narodziny', 'portal', 'przywolanie']);
const NAJWYZEJ = 64;
const blad = (status, message, dane = {}) => Object.assign(new Error(message), { status, ...dane });
const POLA = ['lp', 'nr', 'gra', 'id', 'wlasciciel', 'rodzaj', 'z', 'do', 'czas', 'poprzedni'];
export const skrotRuchu = (r) => crypto.createHash('sha256').update(JSON.stringify(POLA.map((k) => r[k])), 'utf8').digest('hex');
export const trescRuchu = (r) => `otakos-ruch-przedmiotu\n${r.skrot}`;
const klucz = (gra, id) => `${gra}|${id}`;

/** Sprawdza cały łańcuch i składa z niego miejsca. Rzuca przy pierwszej niezgodności. */
export function zlozKsiege(ruchy) {
    const miejsca = new Map(); let poprzedni = null;
    ruchy.forEach((r, i) => {
        const zle = (co) => blad(500, `Księga przedmiotów jest niespójna we wpisie ${i + 1}: ${co}. Nic nie zmieniam.`);
        if (!r || r.lp !== i + 1 || r.poprzedni !== poprzedni || r.skrot !== skrotRuchu(r)) throw zle('łańcuch się nie zgadza');
        if (!RODZAJE.has(r.rodzaj)) throw zle('nieznany rodzaj ruchu');
        const k = klucz(r.gra, r.id), teraz = miejsca.get(k);
        if (r.rodzaj === 'narodziny' ? teraz : !teraz || teraz.do !== r.z || teraz.nr !== r.nr) throw zle('przedmiot był gdzie indziej');
        miejsca.set(k, r); poprzedni = r.skrot;
    });
    return miejsca;
}

/** @param cfg {katalog, katalogApek, nick(), klucz(), podpisz(tekst), pieczecie (utworzPieczecie), szyna} */
export function utworzWlasnosc(cfg) {
    const PLIK = path.join(cfg.katalog, 'wlasnosc-grv.json');
    let kolejka = Promise.resolve();
    const poKolei = (f) => { const p = kolejka.then(f); kolejka = p.catch(() => {}); return p; };
    async function wczytaj() {
        let s; try { s = await fs.readFile(PLIK, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return { ruchy: [], miejsca: new Map() }; throw e; }
        let d; try { d = JSON.parse(s); } catch { throw blad(500, 'Księga przedmiotów (wlasnosc-grv.json) jest nieczytelna. Nic nie zmieniam.'); }
        if (!Array.isArray(d?.ruchy)) throw blad(500, 'Księga przedmiotów (wlasnosc-grv.json) jest nieczytelna. Nic nie zmieniam.');
        return { ruchy: d.ruchy, miejsca: zlozKsiege(d.ruchy) };
    }
    async function dopisz(k, nowe) {
        const nick = await cfg.nick(); if (!nick) throw blad(409, 'Katedra nie ma nicku. Ustaw go w karcie Wystawy (🪪 Wizytówka).');
        const czas = new Date().toISOString(), ruchy = [...k.ruchy];
        for (const n of nowe) {
            const r = { lp: ruchy.length + 1, wlasciciel: nick, czas, poprzedni: ruchy.at(-1)?.skrot ?? null, ...n };
            r.skrot = skrotRuchu(r); r.podpis = await cfg.podpisz(trescRuchu(r)); ruchy.push(r);
        }
        const miejsca = zlozKsiege(ruchy);
        await fs.mkdir(cfg.katalog, { recursive: true }); const tmp = `${PLIK}.nowy`;
        await fs.writeFile(tmp, JSON.stringify({ ruchy }, null, 1), 'utf8'); await fs.rename(tmp, PLIK);
        return { ruchy, miejsca };
    }
    const jestGra = (gra) => ID_GRY.test(gra ?? '') && fsSync.existsSync(path.join(cfg.katalogApek, gra, 'dist', 'index.html'));
    const listaId = (l) => { const w = [...new Set((Array.isArray(l) ? l : []).map(String))]; if (w.length > NAJWYZEJ) throw blad(400, `Naraz najwyżej ${NAJWYZEJ} przedmiotów.`); return w; };
    async function opisz(miejsca, filtr) {
        const pieczecie = new Map((await cfg.pieczecie.lista()).map((t) => [t.nr, t]));
        return [...miejsca.values()].filter(filtr).map((r) => ({ nr: r.nr, gra: r.gra, id: r.id, wlasciciel: r.wlasciciel, miejsce: r.do, od: r.czas, token: pieczecie.get(r.nr) ?? null }));
    }
    const wiesc = (tresc, dane) => cfg.szyna?.nadaj?.({ agent: 'bilans', rodzaj: 'wlasnosc', tresc, dane })?.catch?.(() => {});

    return {
        /** Przedmioty, które są teraz w grze `w` albo z gry `z` pochodzą (bez filtra: wszystkie). */
        async lista({ w, z } = {}) { const { miejsca } = await poKolei(wczytaj); return opisz(miejsca, (r) => (!w || r.do === w) && (!z || r.gra === z)); },
        async historia(nr) {
            const { ruchy } = await poKolei(wczytaj), k = crypto.createPublicKey({ key: Buffer.from(await cfg.klucz(), 'base64'), format: 'der', type: 'spki' });
            return ruchy.filter((r) => r.nr === nr).map((r) => ({ ...r, podpisZgodny: crypto.verify(null, Buffer.from(trescRuchu(r), 'utf8'), k, Buffer.from(r.podpis ?? '', 'base64')) }));
        },
        /** Gra zgłasza, co gracz w niej zdobył. Nowe dostają pieczęć i miejsce, znane zostają tam, gdzie są. */
        zdobyte({ gra, ids } = {}) {
            return poKolei(async () => {
                if (!jestGra(gra)) throw blad(404, 'Tej gry nie ma w Katedrze.');
                let k = await wczytaj(); const nowe = [], pominiete = [];
                for (const id of listaId(ids)) {
                    if (k.miejsca.has(klucz(gra, id))) continue;
                    try { const { token } = await cfg.pieczecie.pieczetuj({ gra, id }); nowe.push({ nr: token.nr, gra, id, rodzaj: 'narodziny', z: null, do: gra }); }
                    catch (e) { if (e.status !== 404) throw e; pominiete.push({ id, powod: e.message }); }
                }
                if (nowe.length) k = await dopisz(k, nowe);
                return { nowe: nowe.map((n) => n.id), pominiete, przedmioty: await opisz(k.miejsca, (r) => r.gra === gra) };
            });
        },
        /** Portal: wszystkie wskazane przedmioty przechodzą razem z gry `z` do `do`, albo nie przechodzi żaden. */
        przenies({ z, do: cel, nry } = {}) {
            return poKolei(async () => {
                if (!jestGra(cel)) throw blad(404, 'Gry po drugiej stronie portalu nie ma w tej Katedrze.');
                if (z === cel) throw blad(400, 'Portal musi prowadzić do innej gry.');
                const k = await wczytaj(), l = listaId(nry), poNr = new Map([...k.miejsca.values()].map((r) => [r.nr, r]));
                if (!l.length) throw blad(400, 'Nie ma czego przenieść.');
                const obce = l.filter((nr) => !poNr.has(nr)); if (obce.length) throw blad(404, 'Tego przedmiotu nie ma w księdze.', { nry: obce });
                // Powtórzona prośba (zerwane łącze, podwójne kliknięcie): wszystko już jest po drugiej stronie.
                if (l.every((nr) => poNr.get(nr).do === cel && poNr.get(nr).z === z)) return { przeniesione: 0, przedmioty: await opisz(k.miejsca, (r) => l.includes(r.nr)) };
                const gdzie = l.filter((nr) => poNr.get(nr).do !== z); if (gdzie.length) throw blad(409, 'Część ekwipunku jest już w innej grze.', { gdzieIndziej: gdzie.map((nr) => ({ nr, miejsce: poNr.get(nr).do })) });
                const n = await dopisz(k, l.map((nr) => { const r = poNr.get(nr); return { nr, gra: r.gra, id: r.id, rodzaj: 'portal', z, do: cel }; }));
                void wiesc(`🌀 Portal ${z} → ${cel}: przeszło przedmiotów ${l.length}.`, { z, do: cel, nry: l });
                return { przeniesione: l.length, przedmioty: await opisz(n.miejsca, (r) => l.includes(r.nr)) };
            });
        },
        /** Ściąga do domu wszystko, co z tej gry wyszło. Druga gra traci to w tej samej chwili. */
        przywolaj({ gra } = {}) {
            return poKolei(async () => {
                if (!jestGra(gra)) throw blad(404, 'Tej gry nie ma w Katedrze.');
                let k = await wczytaj(); const poza = [...k.miejsca.values()].filter((r) => r.gra === gra && r.do !== gra);
                if (poza.length) { k = await dopisz(k, poza.map((r) => ({ nr: r.nr, gra, id: r.id, rodzaj: 'przywolanie', z: r.do, do: gra }))); void wiesc(`🌀 Przywołano do ${gra} przedmiotów: ${poza.length}.`, { gra, nry: poza.map((r) => r.nr) }); }
                return { przeniesione: poza.length, przedmioty: await opisz(k.miejsca, (r) => r.gra === gra) };
            });
        },
    };
}

/** Przystań: most dokleja ją do gier spod /apki/. Gra z własną obsługą mówi o tym w `<meta name="grv" content="wlasna">`. */
export function wstrzyknijPrzystan(html) {
    const s = String(html ?? ''); if (/<meta[^>]+name=["']grv["']/i.test(s) || s.includes('/przystan-grv.js')) return s;
    const tag = '<script type="module" src="/przystan-grv.js"></script>';
    return /<\/head>/i.test(s) ? s.replace(/<\/head>/i, `${tag}</head>`) : s;
}

export function zamontujTrasyWlasnosci(app, W) {
    const trasa = (f) => async (req, res) => {
        if (req.lokalny === false) return res.status(403).json({ success: false, message: 'Własność przedmiotów prowadzi tylko maszyna Suwerena.' });
        try { res.json({ success: true, ...await f(req) }); } catch (e) { const { status = 500, message, nry, gdzieIndziej } = e; res.status(status).json({ success: false, message, ...(nry ? { nry } : {}), ...(gdzieIndziej ? { gdzieIndziej } : {}) }); }
    };
    app.get('/api/grv/wlasnosc', trasa(async (req) => ({ przedmioty: await W.lista({ w: req.query.w && String(req.query.w), z: req.query.z && String(req.query.z) }) })));
    app.get('/api/grv/wlasnosc/historia/:nr', trasa(async (req) => ({ ruchy: await W.historia(req.params.nr) })));
    app.post('/api/grv/wlasnosc/zdobyte', trasa((req) => W.zdobyte(req.body)));
    app.post('/api/grv/wlasnosc/przenies', trasa((req) => W.przenies(req.body)));
    app.post('/api/grv/wlasnosc/przywolaj', trasa((req) => W.przywolaj(req.body)));
}
