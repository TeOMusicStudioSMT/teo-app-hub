/**
 * 🪙 SAKIEWKA GIER (Suweren 2026-12-26: „samo GRV będzie można używać w całym ekosystemie gier i Katedry”).
 *
 * Jedno GRV dla wszystkich gier: to samo saldo właściciela w księdze Katedry (`grv_ledger.json`), którym płaci się na
 * Marketplace. Gra nie prowadzi własnej waluty. Zgłasza znalezione GRV (skarbiec → właściciel) i prosi o wydanie
 * (właściciel → skarbiec); każdy ruch dostaje w łańcuchu pieczęć `gra` z nazwą gry i powodem.
 *
 * BEZPIECZNIKI: `klucz` znaleziska działa raz (powtórka po zerwanym łączu niczego nie dodaje), jeden wpis to najwyżej
 * NAJWYZSZY_WPIS GRV, a jedna gra może wpisać dziennie `OTAKOS_GRV_GIER_LIMIT` (domyślnie 40; doba UTC). Wpis ponad limit
 * zostaje w grze i wejdzie następnego dnia. Dziennik `_OtakOs_Wymiar/sakiewka-gier.json` powstaje PRZED przelewem, więc awaria
 * w środku może najwyżej nie dodać znaleziska, nigdy nie dodać go dwa razy.
 *
 * GRANICA: gra liczy się w przeglądarce Suwerena i most wierzy jej na słowo. Dlatego trasy są tylko przy maszynie (Straż),
 * a limit dnia pilnuje, żeby zabawa nie rozdmuchała ekonomii.
 */
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';

const ID_GRY = /^[a-z0-9][a-z0-9-]{1,47}$/, KLUCZ = /^[a-z0-9:-]{8,80}$/;
export const NAJWYZSZY_WPIS = 50, LIMIT_DOMYSLNY = 40;
const blad = (status, message, kod) => Object.assign(new Error(message), { status, ...(kod ? { kod } : {}) });

/** @param cfg {katalog, katalogApek, limit?, teraz?, szyna?, ksiega: {wlasciciel(), zarzadca(), saldo(w), przelej(od, do, ile, notatka)}} */
export function utworzSakiewke(cfg) {
    const PLIK = path.join(cfg.katalog, 'sakiewka-gier.json'), teraz = cfg.teraz ?? Date.now;
    const limit = Math.max(0, Number(cfg.limit ?? process.env.OTAKOS_GRV_GIER_LIMIT ?? LIMIT_DOMYSLNY) || 0);
    let kolejka = Promise.resolve();
    const poKolei = (f) => { const p = kolejka.then(f); kolejka = p.catch(() => {}); return p; };
    async function wczytaj() {
        let s; try { s = await fs.readFile(PLIK, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
        try { const d = JSON.parse(s); if (Array.isArray(d?.wpisy)) return d.wpisy; } catch { /* niżej */ }
        throw blad(500, 'Dziennik sakiewki gier (sakiewka-gier.json) jest nieczytelny. Nic nie zmieniam.');
    }
    async function zapisz(wpisy) { await fs.mkdir(cfg.katalog, { recursive: true }); const tmp = `${PLIK}.nowy`; await fs.writeFile(tmp, JSON.stringify({ wpisy }, null, 1), 'utf8'); await fs.rename(tmp, PLIK); }
    const dzien = () => new Date(teraz()).toISOString().slice(0, 10);
    const dzis = (wpisy, gra) => wpisy.filter((w) => w.gra === gra && w.kierunek === 'zysk' && w.kiedy.startsWith(dzien())).reduce((a, w) => a + w.ile, 0);
    async function kto() { const w = await cfg.ksiega.wlasciciel(); if (!w) throw blad(409, 'Ta Katedra nie ma jeszcze właściciela w księdze GRV. Wpisz imię przy pierwszym wejściu do Huba.', 'BEZ_WLASCICIELA'); return w; }
    function sprawdzGre(gra) { if (!ID_GRY.test(gra ?? '') || !fsSync.existsSync(path.join(cfg.katalogApek, gra, 'dist', 'index.html'))) throw blad(404, 'Tej gry nie ma w tej Katedrze.'); }
    const napis = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

    /** Saldo i dzisiejsze wpisy każdej gry. */
    async function stan() { const w = await kto(), wpisy = await wczytaj(), gry = [...new Set(wpisy.map((x) => x.gra))]; return { saldo: await cfg.ksiega.saldo(w), limit, dzis: Object.fromEntries(gry.map((g) => [g, dzis(wpisy, g)])), ostatnie: wpisy.slice(-20).reverse() }; }

    /** @param {{gra: string, wpisy: {klucz: string, ile: number, za?: string}[]}} o */
    const zysk = (o) => poKolei(async () => {
        const gra = o?.gra; sprawdzGre(gra); const w = await kto(), l = Array.isArray(o.wpisy) ? o.wpisy : [];
        if (!l.length || l.length > 40) throw blad(400, 'Podaj od 1 do 40 znalezisk.');
        for (const x of l) if (!KLUCZ.test(String(x?.klucz)) || !Number.isInteger(x?.ile) || x.ile < 1 || x.ile > NAJWYZSZY_WPIS) throw blad(400, `Znalezisko musi mieć klucz i od 1 do ${NAJWYZSZY_WPIS} GRV.`);
        const wpisy = await wczytaj(), znane = new Set(wpisy.map((x) => x.klucz)), przyjete = [], czekaja = [], nowe = []; let zostalo = limit - dzis(wpisy, gra);
        for (const x of l) { if (znane.has(x.klucz)) { przyjete.push(x.klucz); continue; } if (x.ile > zostalo) { czekaja.push(x.klucz); continue; } znane.add(x.klucz); zostalo -= x.ile; przyjete.push(x.klucz); nowe.push({ klucz: x.klucz, gra, kierunek: 'zysk', ile: x.ile, za: napis(x.za, 60), kiedy: new Date(teraz()).toISOString() }); }
        const razem = nowe.reduce((a, x) => a + x.ile, 0);
        if (razem) {
            await zapisz([...wpisy, ...nowe]);
            try { await cfg.ksiega.przelej(await cfg.ksiega.zarzadca(), w, razem, { gra, kierunek: 'zysk', kluczy: nowe.length }); } catch (e) { await zapisz(wpisy); throw e; }
            cfg.szyna?.({ tresc: `🪙 ${gra}: +${razem} GRV z gry`, dane: { gra, razem } });
        }
        return { saldo: await cfg.ksiega.saldo(w), przyjete, czekaja, dodano: razem, dzis: limit - zostalo, limit };
    });

    /** @param {{gra: string, klucz: string, ile: number, za?: string}} o */
    const wydaj = (o) => poKolei(async () => {
        const { gra, klucz, ile } = o ?? {}; sprawdzGre(gra); const w = await kto();
        if (!KLUCZ.test(String(klucz)) || !Number.isInteger(ile) || ile < 1 || ile > 10_000) throw blad(400, 'Zakup musi mieć klucz i całkowitą liczbę GRV od 1 do 10 000.');
        const wpisy = await wczytaj(), saldo = await cfg.ksiega.saldo(w); if (wpisy.some((x) => x.klucz === klucz)) return { saldo, juz: true };
        if (Number(saldo) < ile) throw blad(402, `Za mało GRV: masz ${saldo}, potrzeba ${ile}.`, 'ZA_MALO');
        await cfg.ksiega.przelej(w, await cfg.ksiega.zarzadca(), ile, { gra, kierunek: 'zakup', za: napis(o.za, 60) });
        await zapisz([...wpisy, { klucz, gra, kierunek: 'zakup', ile, za: napis(o.za, 60), kiedy: new Date(teraz()).toISOString() }]);
        return { saldo: await cfg.ksiega.saldo(w) };
    });
    return { stan, zysk, wydaj };
}

/** Trasy (Straż `/api/grv/gry`: tylko maszyna). Muszą stać PRZED `/api/grv/:id`. */
export function zamontujTrasySakiewki(app, S) {
    const odp = (res, p) => p.then((d) => res.json({ success: true, ...d })).catch((e) => res.status(e.status ?? 500).json({ success: false, message: e.message, ...(e.kod ? { kod: e.kod } : {}) }));
    app.get('/api/grv/gry', (_req, res) => odp(res, S.stan()));
    app.post('/api/grv/gry/zysk', (req, res) => odp(res, S.zysk(req.body)));
    app.post('/api/grv/gry/wydaj', (req, res) => odp(res, S.wydaj(req.body)));
}
