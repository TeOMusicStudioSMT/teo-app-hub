/**
 * ✍️ PROŚBY MIĘDZY KATEDRAMI: jedna Katedra prosi drugą o coś drobnego, a druga wie na pewno, kto prosi.
 * Prośba {co, od, do, skarb, czas} jest podpisana kluczem wizytówki, a klucz bierzemy z rejestru otakos.wtf. Ważna 10 minut.
 * Używają: WspolnaPula.js (skarby) i CudziKapitanowie.js (rozbitkowie). Pole `skarb` niesie id rzeczy, o którą chodzi.
 */
import { sprawdzPodpis } from './RozliczeniaKatedr.js';

export const NICK = /^[a-z0-9][a-z0-9-]{2,31}$/, trescProsby = (p) => `otakos-skarb\n${p.co}|${p.od}|${p.do}|${p.skarb ?? ''}|${p.czas}`;
const SWIEZE = 10 * 60_000;
/** Imię statku z cudzej Katedry: tylko litery, cyfry i zwykła interpunkcja. */
export const czystaNazwa = (t) => String(t ?? '').replace(/[^\p{L}\p{N} '’.-]/gu, '').trim().slice(0, 32) || 'nieznany statek';

/** @param o {sciezka: '/wizytowka/…', nick(), podpisz(t), katedra(nick), fetch, teraz()} */
export function utworzProsby({ sciezka, nick, podpisz, katedra, fetch: f, teraz }) {
    async function popros(co, doKogo, skarb = null) { const od = await nick(); if (!od) throw new Error('Katedra nie ma nicku.'); const k = await katedra(doKogo), p = { co, od, do: doKogo, skarb, czas: new Date(teraz()).toISOString() }, r = await f(`${k.adres}${sciezka}/${co}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...p, podpis: await podpisz(trescProsby(p)) }), signal: AbortSignal.timeout(20_000), redirect: 'error' }), d = await r.json().catch(() => null); if (!d) throw new Error(`HTTP ${r.status}`); return d; }
    /** Kto prosi i czy naprawdę on. */
    async function kto(co, b) { const ja = await nick(); if (!ja || b?.co !== co || b.do !== ja || !NICK.test(b.od ?? '') || b.od === ja || !(Math.abs(teraz() - Date.parse(b.czas)) < SWIEZE)) return null; const k = await katedra(b.od).catch(() => null); return k && sprawdzPodpis(trescProsby(b), k.klucz, b.podpis) ? b.od : null; }
    return { popros, kto };
}
/** Do pięciu losowych Katedr z rejestru, bez naszej. */
export const kogoPytac = async (katedry, ja, los) => (await katedry()).map((k) => k.nick).filter((n) => NICK.test(n ?? '') && n !== ja).map((n) => [los(), n]).sort((a, b) => a[0] - b[0]).slice(0, 5).map((x) => x[1]);
/** Publiczne trasy z limitem 20 prób na minutę z jednego adresu. Odmowa to 409 z powodem. */
export function zamontujProsby(app, sciezka, F) {
    const licz = new Map();
    for (const [co, f] of Object.entries(F)) app.post(`${sciezka}/${co}`, async (req, res) => { const k = `${req.ip}|${Math.floor(Date.now() / 60_000)}`; if (licz.size > 500) licz.clear(); licz.set(k, (licz.get(k) ?? 0) + 1); if (licz.get(k) > 20) return res.status(429).json({ odrzucone: false, powod: 'Za dużo prób, odczekaj minutę.' }); try { const w = await f(req.body ?? {}); res.status(w.odrzucone ? 409 : 200).json({ success: !w.odrzucone, ...w }); } catch (e) { res.status(500).json({ success: false, powod: e.message }); } });
}
