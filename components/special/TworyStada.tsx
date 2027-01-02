/**
 * 📎 Twory Stada — artefakty z wygranych partii Złotej Pauzy (services/TworyStada.js). Suweren 2027-01-02: „Spinacz = Stado Katedry”.
 * Warsztat (co Stado robi i co czeka na ✓), galeria narodzonych i oddanie partii zapisanej wcześniej do pliku.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { otworzApke } from '../../lib/pierscien';

const BRIDGE = 'http://127.0.0.1:3001';
interface Dwa { pl: string; en: string }
interface Metryka { przedmiot: Dwa; tworzywo: Dwa; skaza: Dwa; rozmiar: Dwa; rzadkosc: 'pospolity' | 'rzadki' | 'epicki' | 'legendarny'; cechy: { spokoj: number; spryt: number; hart: number } }
interface Obraz { plik: string; sha256: string }
interface Propozycja { id: string; stan: 'kolejka' | 'robi' | 'do_zgody' | 'blad' | 'odrzucony'; odcisk: { kod: string }; metryka: Metryka; opis: { nazwa: Dwa; historia: Dwa } | null; obraz: Obraz | null; uwagaObrazu: string | null; powod: string | null }
interface Twor { id: string; tworca: string; urodzony: string; nazwa: Dwa; historia: Dwa; metryka: Metryka; odcisk: { kod: string }; obraz: Obraz | null; maluje?: boolean; uwagaObrazu?: string | null }
interface Stan { twory: Twor[]; propozycje: Propozycja[]; dzis: number; dziennie: number }

const wolaj = async (sciezka: string, body?: unknown) => {
    const r = await fetch(`${BRIDGE}${sciezka}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
    if (!(r.headers.get('content-type') ?? '').includes('json')) throw new Error('Most nie zna jeszcze Tworów Stada. Zrestartuj go.');
    const d = await r.json(); if (!d.success) throw new Error(d.message || 'Most odmówił.'); return d;
};
const BARWA = { pospolity: 'text-zinc-300', rzadki: 'text-cyan-300', epicki: 'text-fuchsia-300', legendarny: 'text-amber-300' };
const guzik = 'px-3 py-1.5 rounded text-xs font-bold border disabled:opacity-40';
const pracuje = (p: Propozycja) => p.stan === 'kolejka' || p.stan === 'robi';

function Obrazek({ id, obraz, nazwa }: { id: string; obraz: Obraz | null; nazwa: string }) {
    return <img src={obraz ? `${BRIDGE}/api/twory/${id}/obraz?v=${obraz.sha256.slice(0, 8)}` : `${BRIDGE}/api/twory/${id}/wzor`} alt={obraz ? nazwa : 'Wzór odcisku partii'} loading="lazy" className="w-full aspect-square object-cover rounded bg-indigo-950/60" />;
}
function Cechy({ m }: { m: Metryka }) {
    return <p className="text-xs text-slate-400">{m.przedmiot.pl}, {m.tworzywo.pl}. Skaza: {m.skaza.pl}.<br />Spokój {m.cechy.spokoj}, spryt {m.cechy.spryt}, hart {m.cechy.hart}</p>;
}

export default function TworyStada() {
    const [stan, setStan] = useState<Stan | null>(null), [info, setInfo] = useState(''), [praca, setPraca] = useState(''), plik = useRef<HTMLInputElement>(null);
    const wczytaj = useCallback(async () => { try { setStan(await wolaj('/api/twory')); } catch (e) { setInfo(e instanceof TypeError ? 'Most nie odpowiada.' : (e as Error).message); } }, []);
    const wTrakcie = !!stan?.propozycje.some(pracuje) || !!stan?.twory.some((t) => t.maluje);
    useEffect(() => { void wczytaj(); }, [wczytaj]);
    useEffect(() => { if (!wTrakcie) return; const i = setInterval(() => void wczytaj(), 5000); return () => clearInterval(i); }, [wTrakcie, wczytaj]);
    const rob = async (id: string, f: () => Promise<string>) => { setPraca(id); setInfo(''); try { setInfo(await f()); } catch (e) { setInfo((e as Error).message); } setPraca(''); await wczytaj(); };
    const izba = (p: Propozycja, akcja: string, tekst: string) => rob(p.id, async () => { await wolaj(`/api/izba/twory/${p.id}/${akcja}`, {}); return tekst; });
    const zPliku = (f?: File) => { if (!f) return; void rob('plik', async () => {
        let d: { gra?: string; zapis?: unknown }; try { d = JSON.parse(await f.text()); } catch { throw new Error('To nie jest plik zapisanej partii.'); } if (!d?.zapis) throw new Error('W tym pliku nie ma zapisu partii.');
        const w = await wolaj('/api/twory/oddaj', { gra: d.gra, zapis: d.zapis }); return w.nowy ? 'Stado pracuje nad Twoją partią.' : 'Z tej partii powstał już twór.'; }); if (plik.current) plik.current.value = ''; };
    const widoczne = stan?.propozycje.filter((p) => p.stan !== 'odrzucony') ?? [];

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-300 max-w-2xl">Z każdej wygranej partii Złotej Pauzy Stado może zrobić jedną rzecz. Cechy biorą się z tego, jak grałeś, nazwę wymyśla Pionek, a maluje Paleta.</p>
                <div className="flex items-center gap-3">
                    {stan && <span className="text-xs text-slate-400">Dziś {stan.dzis} z {stan.dziennie}</span>}
                    <input ref={plik} type="file" accept="application/json,.json" className="hidden" aria-label="Plik zapisanej partii" onChange={(e) => zPliku(e.target.files?.[0])} />
                    <button className={`${guzik} border-amber-400 bg-amber-400/15 text-amber-100`} disabled={!!praca || !stan} onClick={() => plik.current?.click()}>Oddaj zapisaną partię</button>
                </div>
            </div>
            {info && <p role="status" className="text-sm text-amber-200 border-l-2 border-amber-400 pl-3">{info}</p>}

            {!!widoczne.length && <section className="space-y-3">
                <h3 className="text-base font-bold text-amber-200">W warsztacie Stada</h3>
                <div className="grid gap-4 md:grid-cols-2">{widoczne.map((p) => (
                    <div key={p.id} className="flex gap-3 rounded-lg border border-amber-500/25 bg-black/40 p-3">
                        <div className="w-32 shrink-0"><Obrazek id={p.id} obraz={p.obraz} nazwa={p.opis?.nazwa.pl ?? ''} /></div>
                        <div className="min-w-0 space-y-2">
                            <b className="block text-white" translate="no">{p.opis?.nazwa.pl ?? `Partia ${p.odcisk.kod}`}</b>
                            {pracuje(p) ? <p className="text-sm text-cyan-200">Stado pracuje, daj mu chwilę.</p> : p.stan === 'blad' ? <p className="text-sm text-rose-300">{p.powod}</p> : <p className="text-sm text-slate-200">{p.opis?.historia.pl}</p>}
                            <p className={`text-xs font-bold ${BARWA[p.metryka.rzadkosc]}`}>{p.metryka.rzadkosc}</p><Cechy m={p.metryka} />
                            {p.uwagaObrazu && <p className="text-xs text-rose-300">{p.uwagaObrazu}</p>}
                            {p.stan === 'do_zgody' && <div className="flex flex-wrap gap-2">
                                <button className={`${guzik} border-emerald-400 bg-emerald-400/15 text-emerald-100`} disabled={!!praca} onClick={() => izba(p, 'przyjmij', `„${p.opis!.nazwa.pl}” jest w księdze GRV.`)}>✓ Niech się narodzi</button>
                                <button className={`${guzik} border-slate-500 text-slate-200`} disabled={!!praca} onClick={() => izba(p, 'nazwij', 'Pionek szuka innej nazwy.')}>Nazwij od nowa</button>
                                <button className={`${guzik} border-slate-500 text-slate-200`} disabled={!!praca} onClick={() => izba(p, 'maluj', 'Paleta maluje jeszcze raz.')}>Namaluj od nowa</button>
                                <button className={`${guzik} border-rose-500/50 text-rose-200`} disabled={!!praca} onClick={() => izba(p, 'odrzuc', 'Odrzucony. Z tej partii nic już nie powstanie.')}>✕ Odrzuć</button></div>}
                            {p.stan === 'blad' && <button className={`${guzik} border-cyan-500/50 text-cyan-200`} disabled={!!praca} onClick={() => rob(p.id, async () => { await wolaj(`/api/twory/${p.id}/ponow`, {}); return 'Stado próbuje jeszcze raz.'; })}>Spróbuj jeszcze raz</button>}
                        </div>
                    </div>))}</div>
            </section>}

            <section className="space-y-3">
                <h3 className="text-base font-bold text-amber-200">Narodzone</h3>
                {stan && !stan.twory.length && <p className="text-sm text-slate-400">Jeszcze nic się nie narodziło. Wygraj partię Złotej Pauzy i na ekranie końca wybierz „Oddaj Stadu”.</p>}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{stan?.twory.map((t) => (
                    <article key={t.id} className="rounded-lg border border-zinc-700/60 bg-black/40 p-3 space-y-2">
                        <Obrazek id={t.id} obraz={t.obraz} nazwa={t.nazwa.pl} />
                        <div className="flex justify-between gap-2"><b className="text-white" translate="no">{t.nazwa.pl}</b><span className={`text-xs font-bold ${BARWA[t.metryka.rzadkosc]}`}>{t.metryka.rzadkosc}</span></div>
                        <p className="text-sm text-slate-200">{t.historia.pl}</p><Cechy m={t.metryka} />
                        <p className="text-xs text-slate-500">Partia {t.odcisk.kod}, twórca {t.tworca}, {new Date(t.urodzony).toLocaleDateString('pl-PL')}</p>
                        {t.uwagaObrazu && !t.maluje && <p className="text-xs text-rose-300">Na razie widać sam wzór partii. {t.uwagaObrazu}</p>}
                        <div className="flex flex-wrap gap-2">
                            <button className={`${guzik} border-amber-400 bg-amber-400/15 text-amber-100`} onClick={() => otworzApke({ id: 'maszyna-wzorow', tytul: 'Maszyna Wzorów', url: `${BRIDGE}/apki/maszyna-wzorow/?bilet=${t.id}`, znak: '🎰', kolor: '#46c9b0' })}>🎰 Włóż do Maszyny</button>
                            {!t.obraz && <button className={`${guzik} border-slate-500 text-slate-200`} disabled={!!praca || t.maluje} onClick={() => rob(t.id, async () => { await wolaj(`/api/twory/${t.id}/domaluj`, {}); return 'Paleta maluje. Jeśli ComfyUI śpi, najpierw wstanie.'; })}>{t.maluje ? 'Paleta maluje' : 'Namaluj obraz'}</button>}</div>
                    </article>))}</div>
            </section>
        </div>
    );
}
