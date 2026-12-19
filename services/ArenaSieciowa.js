/**
 * ♟️🌐 ARENA SIECIOWA — ACH SQUER B3 Multiplayer (Suweren 2026-12-19: „B3 — Multiplayer ludzi: most gospodarza jako
 * sędzia tur”).
 *
 * Rundę liczy KAŻDY gracz u siebie (apka `_OtakOs_Apki/swiaty-katedry`, zasady `src/arena/zasady.ts` — czyste,
 * deterministyczne z ziarna): to samo ziarno, ta sama lista graczy i ta sama kolejka ruchów = ta sama plansza na
 * każdym ekranie (lockstep, jak Ring taneczny). Most gospodarza jest SĘDZIĄ KOLEJKI: trzyma ziarno, opcje rundy,
 * graczy i ponumerowaną listę ruchów; przyjmuje ruch tylko od tego, czyja jest tura (`kolej`), i tylko jako
 * następny numer (`nr` = długość listy) — dwa ruchy naraz nie wejdą. Po ruchu gracz podaje, czyja tura teraz
 * (policzył ją swoimi zasadami); boty i gracze, którzy wyszli, grają z ekranu gospodarza. Wszystko w pamięci —
 * bez dysku, bez modeli.
 *
 * Pokój otwiera tylko Suweren przy swojej maszynie (`otworz` z `lokalny`); dołączyć może gracz z innej Katedry
 * przez tunel, dopóki pokój czeka (do 4 graczy na planszy razem z botami). Start daje gospodarz.
 *
 * UCZCIWIE: most nie zna zasad — nie sprawdza, czy ruch jest dozwolony ani czy podana `kolej` jest prawdziwa.
 * Pilnuje tylko, kto i w jakiej kolejności może pisać. Zły ruch odrzuci zasady na każdym ekranie (rozjazd widać).
 */

export const MAX_POKOI = 4;
export const MAX_GRACZY = 4;
export const MAX_RUCHOW = 3000;
export const ZYWOTNOSC_MS = 90_000;   // ukryta karta przeglądarki budzi się czasem raz na minutę — cisza krótsza zabrałaby gracza z sali

const ID_GRACZA = /^[a-z0-9]{8,32}$/;
const ID_POKOJU = /^a-[a-z0-9]{6,16}$/;
const ID_W_GRZE = /^(g[1-4]|bot[2-4]?)$/;
const POSTAC = /^[a-z0-9-]{2,40}$/;
const ZASADY = ['adventure', 'ruch', 'taktyczny'];
const POZIOMY = ['latwy', 'sredni', 'trudny'];
const TYPY_RUCHU = ['rzut', 'idz', 'stoj', 'wytworz', 'piec', 'poloz', 'koniec', 'postaw', 'pomocnik', 'budowla', 'sojusz', 'odpowiedz', 'przekaz', 'zerwij'];

const tekst = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);

/** Opcje rundy przycięte do tego, co zna gra. */
export function oczyscOpcje(o = {}) {
    return {
        zasady: ZASADY.includes(o.zasady) ? o.zasady : 'adventure',
        sojusze: o.sojusze === true,
        boty: Math.max(0, Math.min(MAX_GRACZY - 1, Math.round(Number(o.boty)) || 0)),
        poziom: POZIOMY.includes(o.poziom) ? o.poziom : 'sredni',
    };
}

/** Ruch: znany typ, płaskie pola (tekst ≤ 60, liczby, prawda/fałsz), całość ≤ 400 znaków. Zły = błąd z powodem. */
export function oczyscRuch(r) {
    if (!r || typeof r !== 'object' || !TYPY_RUCHU.includes(r.typ)) throw new Error('Nieznany ruch.');
    const w = {};
    for (const [k, v] of Object.entries(r).slice(0, 6)) {
        if (!/^[a-z]{1,16}$/.test(k)) continue;
        if (typeof v === 'string') w[k] = tekst(v, 60);
        else if (typeof v === 'number' && Number.isFinite(v)) w[k] = v;
        else if (typeof v === 'boolean') w[k] = v;
    }
    if (JSON.stringify(w).length > 400) throw new Error('Ruch za długi.');
    return w;
}

/**
 * @param {{ teraz?: () => number, losuj?: () => number }} o
 */
export function utworzAreneSieciowa({ teraz = () => Date.now(), losuj = Math.random } = {}) {
    const pokoje = new Map();
    const noweId = () => `a-${Math.floor(losuj() * 2 ** 40).toString(36).padStart(8, '0').slice(-8)}`;

    function sprzataj() {
        const t = teraz();
        for (const [id, p] of pokoje) {
            for (const g of p.gracze) if (!g.wyszedl && t - g.kiedy > ZYWOTNOSC_MS) g.wyszedl = true;
            if (p.gracze[0].wyszedl || t - p.utworzono > 3 * 3600_000) pokoje.delete(id);   // bez gospodarza nie ma sędziego
            else if (p.stan === 'czeka') p.gracze = p.gracze.filter((g) => !g.wyszedl);   // poczekalnia: kto wyszedł, nie gra
        }
    }

    const widok = (p, kto, od = 0) => ({
        id: p.id, stan: p.stan, ziarno: p.ziarno, opcje: p.opcje, kolej: p.kolej, teraz: teraz(),
        ja: p.gracze.find((g) => g.id === kto)?.wGrze ?? null,
        gospodarz: p.gracze[0].wGrze === p.gracze.find((g) => g.id === kto)?.wGrze,
        gracze: p.gracze.map((g) => ({ id: g.wGrze, nazwa: g.nazwa, postac: g.postac, wyszedl: !!g.wyszedl })),
        ileRuchow: p.ruchy.length,
        ruchy: p.ruchy.slice(Math.max(0, Math.min(p.ruchy.length, Math.round(Number(od)) || 0))),
    });

    const gracz = (d, wGrze, adres) => {
        if (!ID_GRACZA.test(String(d.gracz))) throw new Error('Zły identyfikator gracza (8–32 znaki a–z0–9).');
        return {
            id: d.gracz, wGrze, adres, kiedy: teraz(),
            nazwa: tekst(d.nazwa, 24) || `Gracz ${wGrze.slice(1)}`,
            postac: POSTAC.test(String(d.postac)) ? d.postac : 'miniziarna',
        };
    };

    /** Suweren otwiera pokój (tylko przy swojej maszynie — sprawdza trasa). */
    function otworz(d = {}, adres = 'maszyna') {
        sprzataj();
        if (pokoje.size >= MAX_POKOI) throw new Error(`Na arenie tej Katedry jest już ${MAX_POKOI} pokoi — zamknij któryś.`);
        const p = {
            id: noweId(), utworzono: teraz(), stan: 'czeka', kolej: null,
            ziarno: Math.floor(losuj() * 999_999) + 1, opcje: oczyscOpcje(d.opcje),
            gracze: [gracz(d, 'g1', adres)], ruchy: [],
        };
        pokoje.set(p.id, p);
        return widok(p, d.gracz);
    }

    /**
     * Meldunek: dołączenie (pokój czeka), start (gospodarz), ruch {nr, ruch, kolej, koniec}, albo samo „jestem”
     * z `od` — od którego ruchu oddać listę. `adres` przypina id gracza do adresu.
     */
    function melduj(id, adres, d = {}) {
        sprzataj();
        if (!ID_POKOJU.test(String(id))) throw new Error('Zły identyfikator pokoju.');
        const p = pokoje.get(id);
        if (!p) return { brak: true };
        let g = p.gracze.find((x) => x.id === String(d.gracz ?? ''));
        if (!g) {
            if (p.stan !== 'czeka') return { blad: 409, tekst: 'Runda w tym pokoju już trwa.', pokoj: widok(p, null) };
            if (p.gracze.length + p.opcje.boty >= MAX_GRACZY) return { blad: 409, tekst: `Pokój pełny (${MAX_GRACZY} graczy razem z botami).`, pokoj: widok(p, null) };
            const wolne = ['g2', 'g3', 'g4'].find((w) => !p.gracze.some((x) => x.wGrze === w));
            g = gracz(d, wolne, adres);
            p.gracze.push(g);
        } else if (g.adres !== adres) throw new Error('Ten gracz należy do innego adresu.');
        if (g.wyszedl) return { blad: 410, tekst: 'Wyszedłeś z tej rundy.', pokoj: widok(p, g.id) };
        g.kiedy = teraz();
        const gosp = g === p.gracze[0];
        if (d.start === true && p.stan === 'czeka') {
            if (!gosp) throw new Error('Rundę zaczyna gospodarz.');
            if (p.gracze.length + p.opcje.boty < 2) throw new Error('Potrzeba co najmniej 2 graczy (ludzi albo botów).');
            p.stan = 'gra';
            p.kolej = 'g1';
        }
        if (d.ruch !== undefined) {
            if (p.stan !== 'gra') throw new Error('Runda nie trwa.');
            if (Math.round(Number(d.nr)) !== p.ruchy.length) return { blad: 409, tekst: 'Ruch nie po kolei — pobierz brakujące.', pokoj: widok(p, g.id, d.od) };
            // tura gracza: on sam; tura bota albo gracza, który wyszedł: gra za niego gospodarz
            const zaKogo = p.gracze.find((x) => x.wGrze === p.kolej);
            const wolno = p.kolej === g.wGrze || (gosp && (!zaKogo || zaKogo.wyszedl));
            if (!wolno) return { blad: 403, tekst: 'Nie Twoja tura.', pokoj: widok(p, g.id, d.od) };
            if (p.ruchy.length >= MAX_RUCHOW) throw new Error('Za długa runda.');
            const ruch = oczyscRuch(d.ruch);
            if (!ID_W_GRZE.test(String(d.kolej))) throw new Error('Zła kolej po ruchu.');
            p.ruchy.push({ nr: p.ruchy.length, kto: p.kolej, ruch });
            p.kolej = d.kolej;
            if (d.koniec === true) p.stan = 'koniec';
        }
        return { pokoj: widok(p, g.id, d.od) };
    }

    function wyjdz(id, adres, kto) {
        const p = pokoje.get(String(id));
        const g = p?.gracze.find((x) => x.id === String(kto) && x.adres === adres);
        if (!g) return false;
        g.wyszedl = true;
        sprzataj();
        return true;
    }

    /** Pokoje czekające na graczy (publicznie — inne Katedry wybierają, gdzie dołączyć). */
    function lista() {
        sprzataj();
        return [...pokoje.values()].filter((p) => p.stan === 'czeka').map((p) => ({
            id: p.id, opcje: p.opcje, graczy: p.gracze.length, wolne: MAX_GRACZY - p.gracze.length - p.opcje.boty, gospodarz: p.gracze[0].nazwa,
        }));
    }

    return { otworz, melduj, wyjdz, lista, _pokoje: pokoje };
}

/**
 * Trasy areny (montowane z mostu; testowalne na samym Expressie).
 * Publiczne (Straż: `SCIEZKA_ARENY`): GET /wizytowka/arena (pokoje), POST /wizytowka/arena/<pokój> (meldunek),
 * POST /wizytowka/arena/<pokój>/wyjdz. Otwarcie pokoju: POST /wizytowka/arena — tylko maszyna (`req.lokalny`).
 */
export function zamontujTrasyAreny(app, { arena = utworzAreneSieciowa(), cors } = {}) {
    const kto = (req) => req.get('cf-connecting-ip') || req.ip || '?';
    const corsAreny = cors ? cors({ origin: '*', methods: ['GET', 'POST', 'OPTIONS'], allowedHeaders: ['Content-Type'] }) : (_q, _s, n) => n();
    const zaDuze = (req) => JSON.stringify(req.body ?? {}).length > 4_000;
    app.options(/^\/wizytowka\/arena(\/a-[a-z0-9]{6,16}(\/wyjdz)?)?$/, corsAreny);
    app.get('/wizytowka/arena', corsAreny, (_req, res) => res.json({ success: true, pokoje: arena.lista() }));
    app.post('/wizytowka/arena', corsAreny, (req, res) => {
        if (!req.lokalny) return res.status(403).json({ success: false, message: 'Pokój areny otwiera tylko Suweren tej Katedry przy swojej maszynie.' });
        if (zaDuze(req)) return res.status(413).json({ success: false, message: 'Za duże.' });
        try { return res.json({ success: true, pokoj: arena.otworz(req.body ?? {}, kto(req)) }); }
        catch (e) { return res.status(400).json({ success: false, message: e.message }); }
    });
    app.post(/^\/wizytowka\/arena\/(a-[a-z0-9]{6,16})$/, corsAreny, (req, res) => {
        if (zaDuze(req)) return res.status(413).json({ success: false, message: 'Meldunek za duży.' });
        try {
            const w = arena.melduj(req.params[0], kto(req), req.body ?? {});
            if (w.brak) return res.status(404).json({ success: false, message: 'Nie ma takiego pokoju (zamknięty albo gospodarz wyszedł).' });
            if (w.blad) return res.status(w.blad).json({ success: false, message: w.tekst, pokoj: w.pokoj });
            return res.json({ success: true, pokoj: w.pokoj });
        } catch (e) { return res.status(400).json({ success: false, message: e.message }); }
    });
    app.post(/^\/wizytowka\/arena\/(a-[a-z0-9]{6,16})\/wyjdz$/, corsAreny, (req, res) => res.json({ success: true, wyszedl: arena.wyjdz(req.params[0], kto(req), req.body?.gracz) }));
    return arena;
}

export default { utworzAreneSieciowa, zamontujTrasyAreny, oczyscOpcje, oczyscRuch };
