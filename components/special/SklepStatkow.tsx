/**
 * ⛵ Sklep Statków — odsprzedaż statków GRV między Katedrami (services/SklepStatkow.js). Suweren 2026-12-27: „automatyczny podział
 * 10% tantiem dla Katedry-twórcy projektu przy każdej odsprzedaży”. Przed zakupem widać cenę, stan statku i to, kto dostanie tantiemy.
 */
import React, { useCallback, useEffect, useState } from 'react';

const BRIDGE = 'http://127.0.0.1:3001';
interface Statek { id: string; nazwa: string; wycena_grv: number; uszkodzenia: number; statystyki: Record<string, number> }
interface Projekt { tworca_katedra: string; tantiemy_procent: number }
interface MojStatek { stan: 'w-porcie' | 'w-rejsie' | 'rozbity'; projekt: Projekt; kupiony?: { od: string; cena: number }; statek: Statek & { historia: { morza: string[]; dorobek: Record<string, number> } }; oferta: { oferta: string; cena: number } | null }
interface Oferta { katedra: string; oferta: string; cena: number; projekt: Projekt; statek: Statek & { morza: number; dorobek: Record<string, number> } }
interface Stan { nick: string | null; minimum: number; flota: MojStatek[]; tantiemy: { czekaja: { tworca: string; kwota: number; nazwa: string; blad?: string }[]; oddane: { oferta: string; tworca: string; kwota: number; nazwa: string }[]; dostane: { od: string; kwota: number; kiedy: string }[] }; zakupy: { id: string; do: string; kwota: number; stan: string; blad?: string | null; akt: boolean }[] }

const wolaj = async (s: string, body?: unknown) => {
    const r = await fetch(`${BRIDGE}/api/sklep-statkow${s}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
    if (!(r.headers.get('content-type') ?? '').includes('json')) throw new Error('Most nie zna jeszcze Sklepu Statków. Zrestartuj go.');
    const d = await r.json(); if (!d.success) throw new Error(d.message || 'Most odmówił.'); return d;
};
const bitwy = (d: Record<string, number>) => (d.bitwy ?? 0) + (d.abordaze ?? 0) + (d.okrety ?? 0);
const tantiemy = (cena: number, p: Projekt, sprzedawca: string | null) => (p.tworca_katedra === sprzedawca ? 0 : Math.round((cena * p.tantiemy_procent) / 100));
const karta = 'rounded-lg border border-cyan-500/20 bg-black/40 p-3 space-y-2', guzik = 'px-3 py-1.5 rounded text-xs font-bold border disabled:opacity-40';

export default function SklepStatkow() {
    const [stan, setStan] = useState<Stan | null>(null), [siec, setSiec] = useState<{ katedr: number; statki: Oferta[]; milcza: string[] } | null>(null), [ceny, setCeny] = useState<Record<string, string>>({}), [praca, setPraca] = useState(''), [info, setInfo] = useState(''), [bladSieci, setBladSieci] = useState(''), [potwierdz, setPotwierdz] = useState<Oferta | null>(null);
    const wczytaj = useCallback(async () => { try { setStan(await wolaj('')); } catch (e) { setInfo(e instanceof TypeError ? 'Most nie odpowiada.' : (e as Error).message); } }, []);
    const szukaj = useCallback(async () => { setBladSieci(''); try { setSiec(await wolaj('/siec')); } catch (e) { setBladSieci((e as Error).message); } }, []);
    useEffect(() => { void wczytaj(); void szukaj(); }, [wczytaj, szukaj]);
    const rob = async (id: string, f: () => Promise<string>) => { setPraca(id); setInfo(''); try { setInfo(await f()); } catch (e) { setInfo((e as Error).message); } setPraca(''); await wczytaj(); };
    const wystaw = (n: MojStatek) => rob(n.statek.id, async () => { const cena = Number(ceny[n.statek.id] ?? n.statek.wycena_grv), d = await wolaj('/wystaw', { id: n.statek.id, cena }); return `„${n.statek.nazwa}” stoi w sklepie za ${cena} GRV. Dostaniesz ${d.podzial.sprzedawca} GRV${d.podzial.tworca ? `, a ${d.podzial.tworca} GRV pójdzie do twórcy projektu` : ''}.`; });
    const kup = (o: Oferta) => { setPotwierdz(null); void rob(o.oferta, async () => { await wolaj('/kup', { katedra: o.katedra, oferta: o.oferta, cena: o.cena }); void szukaj(); return `„${o.statek.nazwa}” cumuje w Twoim porcie. Wypłyniesz nim ze Stoczni w Teterhii.`; }); };
    const opis = (s: Statek, morza: number, d: Record<string, number>) => <p className="text-xs text-slate-300">Kadłub +{s.statystyki.kadlub}, prędkość +{s.statystyki.predkosc}, działa +{s.statystyki.dziala}. Morza: {morza}, wygrane walki: {bitwy(d)}{s.uszkodzenia ? `, dziury w kadłubie: ${s.uszkodzenia}` : ''}.</p>;

    return (
        <div className="space-y-6">
            <p className="text-sm text-slate-300 max-w-2xl">Statek kupiony tutaj przechodzi do Twojego Skarbca z całą historią. Przy każdej odsprzedaży twórca projektu dostaje swoje tantiemy automatycznie.</p>
            {info && <p role="status" className="text-sm text-amber-200 border-l-2 border-amber-400 pl-3">{info}</p>}

            <section className="space-y-3">
                <h3 className="text-base font-bold text-cyan-200">Twoja flota</h3>
                {stan && !stan.flota.length && <p className="text-sm text-slate-400">Nie masz jeszcze statku. Zbudujesz go w Stoczni w Teterhii.</p>}
                <div className="grid gap-3 md:grid-cols-2">{stan?.flota.map((n) => { const cena = Number(ceny[n.statek.id] ?? n.statek.wycena_grv), t = tantiemy(cena, n.projekt, stan.nick); return (
                    <div key={n.statek.id} className={karta}>
                        <div className="flex justify-between gap-3"><b className="text-white" translate="no">{n.statek.nazwa}</b><span className="text-xs text-amber-200">wycena {n.statek.wycena_grv} GRV</span></div>
                        {opis(n.statek, n.statek.historia.morza.length, n.statek.historia.dorobek)}
                        <p className="text-xs text-slate-400">Projekt: {n.projekt.tworca_katedra}{n.kupiony ? `. Kupiony od ${n.kupiony.od} za ${n.kupiony.cena} GRV` : ''}</p>
                        {n.oferta ? <div className="flex items-center justify-between"><span className="text-sm text-emerald-300">W sklepie za {n.oferta.cena} GRV</span><button className={`${guzik} border-slate-500 text-slate-200`} disabled={!!praca} onClick={() => rob(n.statek.id, async () => { await wolaj('/wycofaj', { id: n.statek.id }); return `„${n.statek.nazwa}” zdjęty ze sklepu.`; })}>Zdejmij ofertę</button></div>
                            : n.stan === 'w-porcie' ? <><div className="flex gap-2"><input type="number" min={stan.minimum} step={1} aria-label={`Cena statku ${n.statek.nazwa} w GRV`} value={ceny[n.statek.id] ?? String(n.statek.wycena_grv)} onChange={(e) => setCeny((c) => ({ ...c, [n.statek.id]: e.target.value }))} className="w-28 bg-black/60 border border-slate-600 rounded px-2 py-1 text-sm text-white" /><button className={`${guzik} border-amber-400 bg-amber-400/15 text-amber-100`} disabled={!!praca || !(cena >= stan.minimum) || !Number.isInteger(cena)} onClick={() => wystaw(n)}>Wystaw na sprzedaż</button></div>
                                <p className="text-xs text-slate-400">{cena >= stan.minimum ? `Dla Ciebie ${cena - t} GRV${t ? `, dla twórcy ${t} GRV` : ''}.` : `Najniższa cena to ${stan.minimum} GRV.`}</p></>
                            : <p className="text-xs text-slate-400">{n.stan === 'w-rejsie' ? 'Jest na morzu. Sprzedasz go, gdy wróci do portu.' : 'Leży na dnie, więc nie można go sprzedać.'}</p>}
                    </div>); })}</div>
            </section>

            <section className="space-y-3">
                <div className="flex items-center gap-3"><h3 className="text-base font-bold text-cyan-200">Statki innych Katedr</h3><button className={`${guzik} border-cyan-500/40 text-cyan-200`} onClick={() => { setSiec(null); void szukaj(); }}>Odśwież</button></div>
                {bladSieci ? <p className="text-sm text-rose-300">{bladSieci}</p> : !siec ? <p className="text-sm text-slate-400">Pytam porty innych Katedr…</p> : !siec.statki.length && <p className="text-sm text-slate-400">{siec.katedr ? 'Żadna Katedra online nie sprzedaje teraz statku.' : 'Żadna inna Katedra nie jest teraz online.'}</p>}
                <div className="grid gap-3 md:grid-cols-2">{siec?.statki.map((o) => (
                    <div key={o.oferta} className={karta}>
                        <div className="flex justify-between gap-3"><b className="text-white" translate="no">{o.statek.nazwa}</b><span className="text-sm font-bold text-amber-200">{o.cena} GRV</span></div>
                        {opis(o.statek, o.statek.morza, o.statek.dorobek)}
                        <p className="text-xs text-slate-400">Sprzedaje {o.katedra}. Projekt: {o.projekt.tworca_katedra}. Wycena {o.statek.wycena_grv} GRV.</p>
                        {potwierdz?.oferta === o.oferta ? <div className="space-y-2 border-t border-slate-700 pt-2"><p className="text-sm text-slate-200">Zapłacisz {o.cena} GRV Katedrze {o.katedra}.{tantiemy(o.cena, o.projekt, o.katedra) ? ` Z tego ${tantiemy(o.cena, o.projekt, o.katedra)} GRV sprzedający odda twórcy projektu.` : ''}</p><div className="flex gap-2"><button className={`${guzik} border-amber-400 bg-amber-400/20 text-amber-100`} onClick={() => kup(o)}>Zapłać {o.cena} GRV</button><button className={`${guzik} border-slate-500 text-slate-200`} onClick={() => setPotwierdz(null)}>Jeszcze nie</button></div></div>
                            : <button className={`${guzik} border-amber-400 bg-amber-400/15 text-amber-100`} disabled={!!praca} onClick={() => setPotwierdz(o)}>{praca === o.oferta ? 'Płacę…' : 'Kup statek'}</button>}
                    </div>))}</div>
            </section>

            {stan && (stan.tantiemy.czekaja.length > 0 || stan.tantiemy.oddane.length > 0 || stan.tantiemy.dostane.length > 0 || stan.zakupy.some((z) => z.blad)) && <section className="space-y-2">
                <h3 className="text-base font-bold text-cyan-200">Rozliczenia</h3>
                <ul className="text-sm text-slate-300 space-y-1">
                    {stan.tantiemy.dostane.map((x) => <li key={x.kiedy + x.od}>Dostałeś {x.kwota} GRV tantiem od Katedry {x.od}.</li>)}
                    {stan.tantiemy.oddane.map((x) => <li key={x.oferta}>{x.kwota} GRV tantiem za „{x.nazwa}” poszło do Katedry {x.tworca}.</li>)}
                    {stan.tantiemy.czekaja.map((x) => <li key={x.nazwa + x.tworca} className="text-amber-200">{x.kwota} GRV dla Katedry {x.tworca} czeka, aż będzie online.</li>)}
                    {stan.zakupy.filter((z) => z.blad).map((z) => <li key={z.id} className="text-rose-300">Zakup od {z.do} za {z.kwota} GRV: {z.blad}</li>)}
                </ul>
                {(stan.tantiemy.czekaja.length > 0 || stan.zakupy.some((z) => z.stan === 'wyslana')) && <button className={`${guzik} border-cyan-500/40 text-cyan-200`} disabled={!!praca} onClick={() => rob('dopilnuj', async () => { await wolaj('/dopilnuj', {}); return 'Sprawdzone jeszcze raz.'; })}>Ponów teraz</button>}
            </section>}
        </div>
    );
}
