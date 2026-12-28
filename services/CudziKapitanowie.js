/**
 * 🛟🌍 KAPITANOWIE Z INNYCH KATEDR (Suweren 2026-12-27: „kapitan rozbitego statku pływa po morzach i czeka na ratunek”).
 *
 * Kapitan, którego przez dobę nikt u siebie nie wyłowił, może wypłynąć na morzu innej Katedry:
 *   TRATWA   nasz most prosi inną Katedrę o jednego rozbitka. Ona zapisuje, komu go użyczyła. U siebie dalej można go wyłowić.
 *   RATUNEK  gracz go wyławia, a most melduje to podpisem. Tamta Katedra dopisuje `ratunek` z nickiem ratownika do księgi statku,
 *            a jej gracz przy następnym wejściu do gry dostaje kapitana z powrotem, razem z tym, co ocalił.
 * Prośby podpisuje klucz wizytówki (ProsbyKatedr.js). Kto pierwszy, ten ratuje. GRV się tu nie ruszają.
 * ⚠️ UCZCIWIE: „wyłowiłem” to słowo tamtej Katedry. Najgorsze, co może się stać, to że kapitan wróci do domu bez wyławiania.
 */
import fs from 'fs/promises';
import path from 'path';
import { czystaNazwa, kogoPytac, utworzProsby, zamontujProsby } from './ProsbyKatedr.js';

const ID = /^statek-[0-9a-f]{12}$/, MORZE = /^[a-z0-9-]{3,40}$/, DOBA = 86_400_000, GOSCI_MS = 7 * DOBA, PYTAJ_CO = 3_600_000;
export const SCIEZKA = '/wizytowka/kapitan';

/** @param o {katalog, statki(): StatkiGrv, nick(), podpisz(t), katedra(nick), katedry(), szyna, fetch?, teraz?(), los?()} */
export function utworzKapitanow({ katalog, statki, nick, podpisz, katedra, katedry, szyna = null, fetch = globalThis.fetch, teraz = () => Date.now(), los = Math.random }) {
    const PLIK = path.join(katalog, 'cudzy-kapitanowie.json'), { popros, kto } = utworzProsby({ sciezka: SCIEZKA, nick, podpisz, katedra, fetch, teraz }); let kolejka = Promise.resolve();
    const wiesc = (tresc) => { Promise.resolve(szyna?.nadaj?.({ agent: 'bilans', rodzaj: 'statek', tresc })).catch(() => {}); };
    /** Jedyne miejsce, które pisze plik. Bez zmian nic nie zapisuje. */
    const plik = (f) => { const p = kolejka.then(async () => { let s = null; try { s = await fs.readFile(PLIK, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; } const d = s ? JSON.parse(s) : { uzyczeni: {}, goscie: [], pytane: 0 }, byl = JSON.stringify(d), w = await f(d); if (JSON.stringify(d) !== byl) { await fs.mkdir(katalog, { recursive: true }); await fs.writeFile(`${PLIK}.nowy`, JSON.stringify(d, null, 1), 'utf8'); await fs.rename(`${PLIK}.nowy`, PLIK); } return w; }); kolejka = p.catch(() => {}); return p; };

    // ── nasz kapitan, cudze morze ──
    async function uzycz(b) {
        const od = await kto('tratwa', b); if (!od) return { odrzucone: true, powod: 'Podpis albo czas prośby się nie zgadza.' }; const l = (await statki().lista()).filter((n) => n.kapitan?.stan === 'dryfuje' && teraz() - Date.parse(n.kapitan.od) > DOBA);
        const n = await plik((d) => { const w = l.find((x) => { const u = d.uzyczeni[x.statek.id]; return !u || teraz() - u.t > GOSCI_MS + DOBA; }); if (w) d.uzyczeni[w.statek.id] = { dla: od, t: teraz() }; return w; });
        return n ? { kapitan: { id: n.statek.id, nazwa: n.statek.nazwa } } : { odrzucone: true, powod: 'Nikt teraz nie dryfuje.' };
    }
    async function uratowany(b) {
        const od = await kto('ratunek', b); if (!od || !ID.test(b.skarb ?? '')) return { odrzucone: true, powod: 'Podpis albo czas meldunku się nie zgadza.' }; const u = await plik((d) => d.uzyczeni[b.skarb]); if (u?.dla !== od) return { odrzucone: true, wygasla: true, powod: 'Ten kapitan jest już gdzie indziej.' };
        const { wezel: n } = await statki().ratunek({ id: b.skarb }, od); return n.kapitan.przez === od ? { nazwa: n.statek.nazwa } : { odrzucone: true, wygasla: true, powod: 'Ktoś wyłowił go wcześniej.' };
    }

    // ── cudzy kapitan, nasze morze ──
    let pyta = null;
    const poszukaj = () => (pyta ??= (async () => { const ja = await nick(); if (!ja) return; for (const n of await kogoPytac(katedry, ja, los)) { const k = (await popros('tratwa', n).catch(() => null))?.kapitan; if (k && ID.test(k.id)) { await plik((d) => { if (!d.goscie.some((g) => g.id === k.id && g.od === n)) d.goscie.push({ id: k.id, od: n, nazwa: czystaNazwa(k.nazwa), morze: null, stan: 'dryfuje', t: teraz() }); }); return; } } })().catch(() => {}).finally(() => { pyta = null; }));
    /** Kto teraz dryfuje u nas. Pierwsze pytanie z morza zostawia go właśnie tam. Nowego gościa szukamy w tle, najwyżej raz na godzinę. */
    async function gosc({ morze } = {}) {
        if (!MORZE.test(morze ?? '')) throw Object.assign(new Error('Nie wiem, które to morze.'), { status: 400 });
        const w = await plik((d) => { d.goscie = d.goscie.filter((g) => g.stan === 'melduje' || teraz() - g.t < GOSCI_MS).slice(-20); const g = d.goscie.find((x) => x.stan === 'dryfuje'); if (g) { g.morze ??= morze; return { g: { ...g } }; } if (teraz() - d.pytane < PYTAJ_CO) return {}; d.pytane = teraz(); return { szukaj: true }; }); if (w.szukaj) void poszukaj(); return { gosc: w.g ? { id: w.g.id, od: w.g.od, nazwa: w.g.nazwa, morze: w.g.morze } : null };
    }
    async function zamelduj(g) { const w = await popros('ratunek', g.od, g.id).catch(() => null); if (!w || (w.odrzucone && !w.wygasla)) return false; await plik((d) => { const x = d.goscie.find((q) => q.id === g.id && q.od === g.od); if (x) x.stan = w.wygasla ? 'spozniony' : 'uratowany'; }); if (!w.wygasla) wiesc(`🛟 Kapitan statku „${g.nazwa}” wraca do Katedry „${g.od}”.`); return true; }
    async function wylow({ id, od } = {}) { const g = await plik((d) => { const x = d.goscie.find((q) => q.id === id && q.od === od && q.stan === 'dryfuje'); if (x) x.stan = 'melduje'; return x && { ...x }; }); if (!g) throw Object.assign(new Error('Tego kapitana już tu nie ma.'), { status: 409 }); return { zameldowane: await zamelduj(g) }; }
    /** Meldunki, które czekały na śpiącą Katedrę. */
    async function dopilnuj() { for (const g of await plik((d) => d.goscie.filter((x) => x.stan === 'melduje').map((x) => ({ ...x })))) await zamelduj(g); }
    return { uzycz, uratowany, gosc, wylow, dopilnuj, poszukaj };
}

/** Publicznie (Straż `SCIEZKA_KAPITANA`): tratwa i ratunek. Reszta tylko z maszyny, PRZED `/api/grv/:id`. */
export function zamontujTrasyKapitanow(app, K) {
    zamontujProsby(app, SCIEZKA, { tratwa: (b) => K.uzycz(b), ratunek: (b) => K.uratowany(b) });
    const trasa = (f) => async (req, res) => { if (req.lokalny === false) return res.status(403).json({ success: false, message: 'Rozbitków prowadzi tylko maszyna Suwerena.' }); try { res.json({ success: true, ...await f(req) }); } catch (e) { res.status(e.status ?? 500).json({ success: false, message: e.message }); } };
    app.get('/api/grv/kapitanowie', trasa((req) => K.gosc({ morze: String(req.query.morze ?? '') }))); app.post('/api/grv/kapitanowie/wylow', trasa((req) => K.wylow(req.body ?? {})));
}
