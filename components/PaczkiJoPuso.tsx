/**
 * 📦 Paczki kart One Jo-Puso: warsztat na szkic, brama z widełkami gry i ✓, po którym karty wchodzą do puli (services/PaczkaJoPuso.js).
 *
 * Panel niczego nie rozstrzyga. Efekty, żywioły, rzadkości i widełki przychodzą z mostu, a most czyta je z kodu gry.
 * Szkic żyje w tej przeglądarce, dopóki nie odda się go do Izby zgód.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';

const MOST = 'http://127.0.0.1:3001', KLUCZ = 'otakos_jopuso_szkic', DO_NAPISANIA = 'DO NAPISANIA';
const ZYWIOLY: [string, string][] = [['woda', '💧 woda'], ['ogien', '🔥 ogień'], ['powietrze', '💨 powietrze'], ['ziemia', '⛰️ ziemia'], ['cisza', '🌙 cisza']];
const RODZAJ: Record<string, string> = { postac: 'postać', ekwipunek: 'ekwipunek', statek: 'statek', budynek: 'budynek', skarb: 'skarb', mapa: 'mapa', owoc: 'owoc' };
const STAN: Record<string, string> = { do_zgody: 'czeka na ✓', przyjeta: 'w grze', odrzucona: 'odrzucona' };

interface Wersja { power: number; effect: string | null }
interface Karta { id: string; name: string; element: string; rodzaj?: string; opis?: string; en?: { name: string; opis: string }; obraz?: string | null; versions: Record<string, Wersja> }
interface Paczka { packId: string; dzien: string; opis?: string; cards: Karta[]; doUstalenia?: string[] }
interface Efekt { kod: string; opis: string; gdzie: string; dziala: boolean }
interface Zasady { maksKart: number; maksSila: number; kartWPaczce: number; rodzaje: string[]; rzadkosci: { id: string; nazwa: string; szansa: number | null }[]; efekty: Efekt[] }
interface Wniosek { id: string; packId: string; dzien: string; kart: number; stan: string; zlozono: string; kiedy?: string; powod?: string; uwagi?: string[] }
interface Stan { gra: string; zasady: Zasady | null; odmowa: string | null; paczki: { plik: string; packId: string | null; karty: { id: string; nazwa: string }[] }[]; wnioski: Wniosek[] }

class BladMostu extends Error { powody: string[] = []; }
async function zMostu<T>(sciezka: string, body?: unknown): Promise<T> {
    const r = await fetch(`${MOST}${sciezka}`, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => null);
    if (!r.ok || d?.success === false) { const e = new BladMostu(d?.message || `HTTP ${r.status}`); e.powody = d?.powody ?? []; throw e; }
    return d as T;
}
const dzisiaj = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** „Żagiel z Mgły” → `zagiel_z_mgly`: id karty liczy się z nazwy, więc nikt nie musi go wymyślać. */
export const idZNazwy = (t: string) => t.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48);
const bezZnacznika = (t?: string) => ((t ?? '').includes(DO_NAPISANIA) ? '' : t ?? '');
const pole = 'w-full rounded-lg border border-slate-600/70 bg-slate-950/60 px-2.5 py-1.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none';
const guzik = 'rounded-lg px-3 py-1.5 text-sm font-bold disabled:opacity-50';

const EdytorKarty: React.FC<{ karta: Karta; nr: number; zasady: Zasady; zmien: (k: Karta) => void; usun: () => void }> = ({ karta, nr, zasady, zmien, usun }) => {
    const wersja = (r: string, z: Partial<Wersja>) => zmien({ ...karta, versions: { ...karta.versions, [r]: { ...karta.versions[r], ...z } } });
    const en = karta.en ?? { name: '', opis: '' };
    return (
        <div className="space-y-2.5 rounded-xl border border-slate-700/70 bg-slate-900/50 p-3">
            <div className="flex items-center justify-between gap-2">
                <b className="text-sm text-amber-100">Karta {nr}{karta.name ? `: ${karta.name}` : ''}</b>
                <button onClick={usun} className="text-xs text-slate-400 hover:text-rose-300">usuń kartę</button>
            </div>
            <div className="grid gap-2 md:grid-cols-2">
                <input aria-label="Nazwa po polsku" className={pole} placeholder="Nazwa po polsku" value={karta.name} onChange={(e) => zmien({ ...karta, name: e.target.value })} />
                <input aria-label="Nazwa po angielsku" className={pole} placeholder="Nazwa po angielsku" value={en.name} onChange={(e) => zmien({ ...karta, en: { ...en, name: e.target.value } })} />
                <textarea aria-label="Opis po polsku" rows={2} className={pole} placeholder="Opis: jedno, dwa zdania" value={karta.opis ?? ''} onChange={(e) => zmien({ ...karta, opis: e.target.value })} />
                <textarea aria-label="Opis po angielsku" rows={2} className={pole} placeholder="Ten sam opis po angielsku" value={en.opis} onChange={(e) => zmien({ ...karta, en: { ...en, opis: e.target.value } })} />
                <select aria-label="Żywioł" className={pole} value={karta.element} onChange={(e) => zmien({ ...karta, element: e.target.value })}>{ZYWIOLY.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
                <select aria-label="Rodzaj karty" className={pole} value={karta.rodzaj ?? 'ekwipunek'} onChange={(e) => zmien({ ...karta, rodzaj: e.target.value })}>{zasady.rodzaje.map((r) => <option key={r} value={r}>{RODZAJ[r] ?? r}</option>)}</select>
            </div>
            <div className="space-y-1.5">
                {zasady.rzadkosci.map((r) => { const w = karta.versions[r.id] ?? { power: 0, effect: null }, ef = zasady.efekty.find((e) => e.kod === w.effect); return (
                    <div key={r.id} className="grid grid-cols-[6.5rem_3.5rem_1fr] items-center gap-2 text-sm">
                        <span className="text-slate-300">{r.nazwa}{r.szansa !== null && <span className="ml-1 text-xs text-slate-500">{r.szansa}%</span>}</span>
                        <input aria-label={`Siła, ${r.nazwa}`} type="number" min={0} max={zasady.maksSila} className={`${pole} px-1.5 text-center`} value={w.power} onChange={(e) => wersja(r.id, { power: Math.max(0, Math.min(zasady.maksSila, Number(e.target.value) || 0)) })} />
                        <select aria-label={`Efekt, ${r.nazwa}`} title={ef?.opis} className={pole} value={w.effect ?? ''} onChange={(e) => wersja(r.id, { effect: e.target.value || null })}>
                            <option value="">sama siła, bez efektu</option>
                            {zasady.efekty.map((e) => <option key={e.kod} value={e.kod}>{e.dziala ? '' : '(jeszcze śpi) '}{e.opis}</option>)}
                        </select>
                    </div>); })}
            </div>
        </div>
    );
};

export const PaczkiJoPusoView: React.FC = () => {
    const [stan, setStan] = useState<Stan | null>(null), [blad, setBlad] = useState<string | null>(null), [ile, setIle] = useState(6);
    const [szkic, setSzkic] = useState<Paczka | null>(() => { try { return JSON.parse(localStorage.getItem(KLUCZ) ?? 'null'); } catch { return null; } });
    const [powody, setPowody] = useState<string[] | null>(null), [wiesc, setWiesc] = useState<string | null>(null), [robi, setRobi] = useState<string | null>(null), [podglad, setPodglad] = useState<Record<string, Paczka>>({});
    const wczytaj = useCallback(async () => { try { setStan(await zMostu<Stan>('/api/jo-puso')); setBlad(null); } catch (e: any) { setBlad(e.message.includes('fetch') ? 'Most Katedry nie odpowiada.' : e.message); } }, []);
    useEffect(() => { void wczytaj(); }, [wczytaj]);
    useEffect(() => { try { if (szkic) localStorage.setItem(KLUCZ, JSON.stringify(szkic)); else localStorage.removeItem(KLUCZ); } catch { /* bez pamięci */ } }, [szkic]);

    const rob = async (co: string, f: () => Promise<void>) => { setRobi(co); setWiesc(null); setBlad(null); try { await f(); } catch (e: any) { setBlad(e.message); if (e.powody?.length) setPowody(e.powody); } finally { setRobi(null); } };
    /** Id paczki i kart liczymy z nazw przy każdej wysyłce: szkic nosi id robocze, a w grze ma zostać to, co mówi nazwa. */
    const gotowa = useMemo<Paczka | null>(() => { if (!szkic) return null; const { doUstalenia: _bez, ...reszta } = szkic; return { ...reszta, packId: idZNazwy(szkic.packId), cards: szkic.cards.map((k) => ({ ...k, id: idZNazwy(k.name) || k.id })) }; }, [szkic]);
    const zmien = (z: Partial<Paczka>) => { setSzkic((s) => (s ? { ...s, ...z } : s)); setPowody(null); };

    const nowy = () => rob('szkic', async () => {
        const d = await zMostu<{ paczka?: Paczka; odmowa?: string }>('/api/jo-puso/szkic', { dzien: dzisiaj(), ile }); if (!d.paczka) throw new Error(d.odmowa ?? 'Most nie oddał szkicu.');
        setPowody(null); setSzkic({ ...d.paczka, packId: '', opis: '', cards: d.paczka.cards.map((k) => ({ ...k, name: bezZnacznika(k.name), opis: bezZnacznika(k.opis), en: { name: bezZnacznika(k.en?.name), opis: bezZnacznika(k.en?.opis) } })) });
    });
    const sprawdz = () => rob('sprawdz', async () => { const d = await zMostu<{ powody?: string[]; uwagi?: string[]; odmowa?: string }>('/api/jo-puso/sprawdz', { paczka: gotowa }); if (d.odmowa) throw new Error(d.odmowa); setPowody(d.powody ?? []); if (!d.powody?.length) setWiesc(d.uwagi?.length ? `Paczka przechodzi. ${d.uwagi.join(' ')}` : 'Paczka przechodzi przez widełki gry.'); });
    const zloz = () => rob('zloz', async () => { const d = await zMostu<{ wniosek: Wniosek }>('/api/jo-puso/zloz', { paczka: gotowa, kto: 'Suweren' }); setSzkic(null); setPowody(null); setWiesc(`Paczka „${d.wniosek.packId}” czeka na Twoje ✓.`); await wczytaj(); });
    const decyzja = (w: Wniosek, akcja: 'przyjmij' | 'odrzuc') => rob(w.id, async () => {
        const powod = akcja === 'odrzuc' ? window.prompt('Dlaczego nie? (można zostawić puste)') : ''; if (powod === null) return;
        await zMostu(`/api/jo-puso/wniosek/${w.id}/${akcja}`, { powod }); setWiesc(akcja === 'przyjmij' ? `„${w.packId}” leży w folderze gry. Przebuduj grę, żeby karty weszły do puli.` : `„${w.packId}” odrzucona.`); await wczytaj();
    });
    const obejrzyj = (w: Wniosek) => rob(w.id, async () => { if (podglad[w.id]) { setPodglad(({ [w.id]: _, ...r }) => r); return; } const d = await zMostu<{ wniosek: { paczka: Paczka } }>(`/api/jo-puso/wniosek/${w.id}`); setPodglad((p) => ({ ...p, [w.id]: d.wniosek.paczka })); });
    const zbuduj = () => rob('zbuduj', async () => { await zMostu('/api/jo-puso/zbuduj', {}); setWiesc('Gra przebudowana. Odśwież jej kartę, a nowe karty będą w paczkach.'); });

    const z = stan?.zasady ?? null, czeka = stan?.wnioski.filter((w) => w.stan === 'do_zgody') ?? [], dawne = (stan?.wnioski.filter((w) => w.stan !== 'do_zgody') ?? []).slice().reverse();
    return (
        <div className="mx-auto max-w-4xl space-y-5 p-4 text-slate-200">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="max-w-xl">
                    <h2 className="text-lg font-bold text-amber-200">📦 Paczki kart One Jo-Puso</h2>
                    <p className="text-sm text-slate-400">Napisz karty, sprawdź je widełkami gry i wpuść do puli. Gracz losuje z niej {z?.kartWPaczce ?? 3} karty za każdą zdobytą paczkę.</p>
                </div>
                <button onClick={zbuduj} disabled={!!robi || !z} className={`${guzik} border border-amber-600/60 text-amber-100 hover:bg-amber-900/40`}>{robi === 'zbuduj' ? 'Buduję, to potrwa chwilę…' : 'Przebuduj grę'}</button>
            </div>
            {blad && <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-sm text-rose-200">{blad}</div>}
            {stan?.odmowa && <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-sm text-rose-200">{stan.odmowa}</div>}
            {wiesc && <div role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-sm text-emerald-100">{wiesc}</div>}

            {czeka.length > 0 && <section className="space-y-2"><h3 className="font-bold text-amber-100">Czeka na Twoje ✓</h3>
                {czeka.map((w) => <div key={w.id} className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-950/20 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2"><span><b>{w.packId}</b> <span className="text-sm text-slate-400">kart: {w.kart}, dzień {w.dzien}</span></span>
                        <span className="flex gap-2"><button onClick={() => obejrzyj(w)} className={`${guzik} border border-slate-600 hover:bg-slate-800`}>{podglad[w.id] ? 'Zwiń' : 'Zobacz karty'}</button><button disabled={!!robi} onClick={() => decyzja(w, 'odrzuc')} className={`${guzik} border border-slate-600 hover:bg-slate-800`}>✕ Odrzuć</button><button disabled={!!robi} onClick={() => decyzja(w, 'przyjmij')} className={`${guzik} bg-amber-700/90 hover:bg-amber-600`}>✓ Wpuść do gry</button></span></div>
                    {w.uwagi?.map((u) => <p key={u} className="text-sm text-amber-200">{u}</p>)}
                    {podglad[w.id] && <ul className="space-y-1 text-sm">{podglad[w.id].cards.map((k) => <li key={k.id}><b>{k.name}</b> <span className="text-slate-400">/ {k.en?.name}</span><br /><span className="text-slate-300">{k.opis}</span></li>)}</ul>}
                </div>)}
            </section>}

            <section className="space-y-3">
                <h3 className="font-bold text-amber-100">Warsztat</h3>
                {!szkic && z && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-700/70 bg-slate-900/50 p-3 text-sm">
                    <label className="flex items-center gap-2 whitespace-nowrap">Ile kart <input type="number" min={1} max={z.maksKart} value={ile} onChange={(e) => setIle(Math.max(1, Math.min(z.maksKart, Number(e.target.value) || 1)))} className={`${pole} w-16 text-center`} /></label>
                    <button onClick={nowy} disabled={!!robi} className={`${guzik} bg-amber-700/90 hover:bg-amber-600`}>Zacznij nową paczkę</button>
                    <span className="text-slate-400">Siły i efekty rozda most, słowa piszesz Ty.</span>
                </div>}
                {szkic && z && <>
                    <div className="grid gap-2 md:grid-cols-2">
                        <label className="text-sm text-slate-300">Nazwa paczki<input className={pole} placeholder="np. Zimowe światła" value={szkic.packId} onChange={(e) => zmien({ packId: e.target.value })} /></label>
                        <label className="text-sm text-slate-300">Co wnosi (dla Ciebie, gracz tego nie widzi)<input className={pole} value={szkic.opis ?? ''} onChange={(e) => zmien({ opis: e.target.value })} /></label>
                    </div>
                    {szkic.cards.map((k, i) => <EdytorKarty key={i} karta={k} nr={i + 1} zasady={z} zmien={(n) => zmien({ cards: szkic.cards.map((x, j) => (j === i ? n : x)) })} usun={() => zmien({ cards: szkic.cards.filter((_, j) => j !== i) })} />)}
                    {!!powody?.length && <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-sm text-rose-100"><b>Do poprawienia: {powody.length}</b><ul className="mt-1 list-disc space-y-0.5 pl-5">{powody.map((p) => <li key={p}>{p}</li>)}</ul></div>}
                    <div className="flex flex-wrap gap-2">
                        <button onClick={sprawdz} disabled={!!robi} className={`${guzik} border border-slate-600 hover:bg-slate-800`}>{robi === 'sprawdz' ? 'Sprawdzam…' : 'Sprawdź'}</button>
                        <button onClick={zloz} disabled={!!robi} className={`${guzik} bg-amber-700/90 hover:bg-amber-600`}>Oddaj do Izby zgód</button>
                        <button onClick={() => { if (window.confirm('Wyrzucić ten szkic? Nie da się go odzyskać.')) { setSzkic(null); setPowody(null); } }} className={`${guzik} text-slate-400 hover:text-rose-300`}>Wyrzuć szkic</button>
                    </div>
                </>}
            </section>

            {!!stan?.paczki?.length && <section className="space-y-2"><h3 className="font-bold text-amber-100">W grze</h3>
                {stan.paczki.map((p) => <div key={p.plik} className="rounded-xl border border-slate-700/60 bg-slate-900/40 px-3 py-2 text-sm"><b>{p.packId ?? p.plik}</b> <span className="text-slate-400">kart: {p.karty.length}</span><p className="text-slate-300">{p.karty.map((k) => k.nazwa).join(', ')}</p></div>)}
            </section>}
            {dawne.length > 0 && <section className="space-y-1 text-sm"><h3 className="font-bold text-amber-100">Dawne decyzje</h3>{dawne.map((w) => <p key={w.id} className="text-slate-400">{w.packId}: {STAN[w.stan] ?? w.stan}{w.powod ? ` (${w.powod})` : ''}</p>)}</section>}
        </div>
    );
};

export default PaczkiJoPusoView;
