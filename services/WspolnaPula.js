/**
 * 🌍🗺️ WSPÓLNA PULA SKARBÓW (Suweren 2026-12-27: „połowa zatopionego ładunku trafia do wspólnej Puli Ukrytych Skarbów”).
 *
 * Statek Oli zatonął u Oli. Połowa GRV leży na koncie `pula-skarbow` w JEJ księdze, a mapę może poskładać ktoś w innej Katedrze:
 *   MAPA     nasz most prosi inną Katedrę o jeden skarb. Ona odkłada go dla nas i podaje miejsce, ale NIE kwotę.
 *   WYKOP    gracz ma całą mapę i kopie. Nasz most zgłasza to podpisem, a tamta Katedra wypłaca skarb ze swojej puli.
 *   WYPŁATA  zwykłe Rozliczenia Katedr: podpisane zlecenie i pokwitowanie. Odmowa oddaje GRV do puli.
 *
 * Każda prośba jest podpisana kluczem wizytówki z rejestru i ważna 10 minut. Limity trzyma LadowniaStatkow (2 skarby naraz i 3 na dobę
 * na Katedrę, po 8 dniach skarb wraca). ⚠️ UCZCIWIE: „wykopałem” to słowo tamtej Katedry. Ryzykuje się tylko to, co i tak już zatonęło.
 */
import { czystaNazwa, kogoPytac, utworzProsby, zamontujProsby } from './ProsbyKatedr.js';

const SKARB = /^skarb-[a-z0-9][a-z0-9-]{3,40}$/, MORZE = /^[a-z0-9-]{3,40}$/, NAJWIECEJ = 300, SCIEZKA = '/wizytowka/skarby';

/** @param o {ladownia, nick(), podpisz(t), katedra(nick), katedry(), szyna, fetch?, teraz?(), los?()} */
export function utworzWspolnaPule({ ladownia: L, nick, podpisz, katedra, katedry, szyna = null, fetch = globalThis.fetch, teraz = () => Date.now(), los = Math.random }) {
    let wyplaty = null; const wiesc = (tresc) => { Promise.resolve(szyna?.nadaj?.({ agent: 'bilans', rodzaj: 'statek', tresc })).catch(() => {}); };
    const { popros, kto } = utworzProsby({ sciezka: SCIEZKA, nick, podpisz, katedra, fetch, teraz });

    // ── mój skarb, cudza mapa ──
    async function uzycz(b) { const od = await kto('mapa', b); if (!od) return { odrzucone: true, powod: 'Podpis albo czas prośby się nie zgadza.' }; const s = await L.uzycz(od); return s ? { skarb: s } : { odrzucone: true, powod: 'Nie mam teraz skarbu do odkrycia.' }; }
    async function wyplac(b) {
        const od = await kto('wykop', b); if (!od || !SKARB.test(b.skarb ?? '')) return { odrzucone: true, powod: 'Podpis albo czas zgłoszenia się nie zgadza.' }; const s = await L.wydaj(b.skarb, od); if (!s) return { odrzucone: true, wygasla: true, powod: 'Ta mapa wygasła, a skarb wrócił do puli.' };
        const z = await wyplaty.zaplac({ sprzedawca: od, gra: b.skarb, kwota: s.grv }); if (z.stan === 'zwrot') { await L.cofnijWydanie(b.skarb); return { odrzucone: true, powod: z.blad }; } if (z.stan === 'potwierdzona' && !z.juz) wiesc(`🌍 Katedra „${od}” wykopała skarb z „${s.zeStatku}”: ${s.grv} GRV z naszej puli.`); return { grv: s.grv, zeStatku: s.zeStatku, wyplacone: z.stan === 'potwierdzona' };
    }

    // ── cudzy skarb, moja mapa ──
    /** Rozliczenia pytają, czy tej wypłaty się spodziewamy. Kwotę zna tylko płacący, więc pilnujemy samej górnej granicy. */
    async function cena(gra, { zlecenie: z } = {}) { const c = z && (await L.cudzeOdczyt()).find((q) => q.od === z.od && q.skarb === gra && q.stan === 'zgloszony'); return c && z.kwota <= NAJWIECEJ ? z.kwota : null; }
    async function wyplacony(w) { await L.zamknijCudzy(`cudzy-${w.od}-${w.gra}`, { stan: 'wyplacony', grv: w.kwota }); return { ok: true }; }
    /** Zgłasza wykopanie. Gdy tamta Katedra śpi, zgłoszenie czeka i idzie samo. */
    async function zglos(c) {
        let d; try { d = await popros('wykop', c.od, c.skarb); } catch (e) { return { czeka: true, od: c.od, powod: e.message }; }
        if (d.odrzucone) { if (d.wygasla) { await L.zamknijCudzy(c.id, { stan: 'wygasly' }); throw Object.assign(new Error(`Ktoś był szybszy: ${d.powod}`), { status: 409 }); } return { czeka: true, od: c.od, powod: d.powod }; }
        const jest = (await L.cudzeOdczyt()).find((q) => q.id === c.id); if (jest?.stan !== 'wyplacony') return { czeka: true, od: c.od, powod: 'Wypłata jest w drodze.' }; const zeStatku = czystaNazwa(d.zeStatku); wiesc(`🌍 Wykopany skarb Katedry „${c.od}”: ${jest.grv} GRV.`); return { grv: jest.grv, zeStatku, od: c.od };
    }

    /** 🔁 Co 10 minut i po każdej znalezionej mapie: domyka zgłoszenia i wypłaty, a graczowi, który szuka skarbów, dobiera jeden cudzy. */
    let pilnuje = null;
    const dopilnuj = () => (pilnuje ??= (async () => {
        for (const c of (await L.cudze()).filter((q) => q.stan === 'zgloszony')) await zglos(c).catch(() => {});
        for (const w of (await wyplaty.stan()).zakupy) if (w.stan === 'wyslana') { const z = await wyplaty.ponow(w.id).catch(() => null); if (z?.stan === 'zwrot') await L.cofnijWydanie(w.gra); }
        if (!await L.wspolna() || !await L.czySzukal() || (await L.cudzeOdczyt()).some((c) => c.stan === 'ukryty')) return; const ja = await nick(); if (!ja) return;
        for (const n of await kogoPytac(katedry, ja, los)) { const s = (await popros('mapa', n).catch(() => null))?.skarb; if (s && SKARB.test(s.skarb) && MORZE.test(s.morze) && [s.x, s.z].every((v) => Number.isFinite(v) && Math.abs(v) <= 80)) { await L.przyjmijCudzy(n, s); return; } }
    })().catch(() => {}).finally(() => { pilnuje = null; }));
    return { ustawRozliczenia(w) { wyplaty = w; }, uzycz, wyplac, cena, wyplacony, zglos, dopilnuj };
}

/** Publicznie (Straż `SCIEZKA_SKARBOW`): mapa, wykop, platnosc. Przełącznik puli tylko z maszyny. */
export function zamontujTrasyPuli(app, { pula, znalezione, ladownia }) {
    zamontujProsby(app, SCIEZKA, { mapa: (b) => pula.uzycz(b), wykop: (b) => pula.wyplac(b), platnosc: (b) => znalezione.przyjmij(b) });
    app.post('/api/grv/ladownia/wspolna', async (req, res) => { if (req.lokalny === false) return res.status(403).json({ success: false, message: 'Pulę ustawia tylko maszyna Suwerena.' }); try { res.json({ success: true, ...await ladownia.ustawWspolna(req.body ?? {}) }); } catch (e) { res.status(400).json({ success: false, message: e.message }); } });
}
