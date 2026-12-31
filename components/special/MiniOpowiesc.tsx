/**
 * 🎬 Mini-Opowieść (Suweren 2026-12-31): krótki tekst → Reżyser pisze 5–8 scen → tu Suweren je poprawia, przestawia, losuje od nowa
 * i przyjmuje → Paleta, Głosek, podkład i film. Bez przyjęcia nic nie rusza karty graficznej. Most: services/WlasnyManuskrypt.js.
 */
import React, { useEffect, useState } from 'react';
import { MOST, naDataUrl, zMostu, type Scena, type Zadanie } from './WlasnyManuskrypt';

const RUCHY: Record<string, string> = { najazd: '🔍 najazd', odjazd: '🔭 odjazd', 'w-lewo': '⬅ w lewo', 'w-prawo': '➡ w prawo', 'w-gore': '⬆ w górę', staly: '⏸ prawie stoi' };
const pole = 'w-full rounded-lg border border-amber-700/40 bg-black/40 p-2 text-sm text-amber-50 placeholder:text-amber-200/30';
const maly = 'rounded-lg border border-amber-600/50 px-2 py-1 disabled:opacity-30';

export function NowaOpowiesc({ zajete, zlec }: { zajete: boolean; zlec: (cialo: object) => void }) {
    const [tekst, setTekst] = useState(''), [plik, setPlik] = useState<File | null>(null), [jezyk, setJezyk] = useState<'pl' | 'en'>('pl'), [ile, setIle] = useState(6), [autor, setAutor] = useState('');
    const start = async () => zlec({ ...(plik ? { dane: await naDataUrl(plik), nazwa: plik.name } : { tekst }), jezyk, ile, autor });
    return (
        <section className="space-y-3 rounded-3xl border border-amber-500/30 bg-gradient-to-b from-slate-950 to-[#160f08] p-4">
            <div className="text-sm font-bold text-amber-200">🎬 Krótki tekst, z którego ma powstać film</div>
            <textarea value={tekst} onChange={(e) => setTekst(e.target.value)} disabled={!!plik} rows={6} maxLength={6000} placeholder="Wklej wpis albo akapit. Reżyser weźmie go jako esencję i rozpisze na sceny." className={`${pole} font-serif text-base disabled:opacity-40`} />
            <label className="block text-xs text-amber-200/80">albo plik (TXT, DOCX, PDF): <input type="file" accept=".txt,.docx,.pdf" onChange={(e) => setPlik(e.target.files?.[0] ?? null)} />{plik && <button type="button" onClick={(e) => { e.preventDefault(); setPlik(null); }} className="ml-1 underline">wróć do wklejania</button>}</label>
            <div className="flex flex-wrap items-center gap-3 text-xs">
                <label>Narracja: <select value={jezyk} onChange={(e) => setJezyk(e.target.value as 'pl' | 'en')} className="rounded bg-black/50 p-1"><option value="pl">po polsku</option><option value="en">po angielsku</option></select></label>
                <label>Scen: <select value={ile} onChange={(e) => setIle(Number(e.target.value))} className="rounded bg-black/50 p-1">{[5, 6, 7, 8].map((n) => <option key={n}>{n}</option>)}</select></label>
                <input value={autor} onChange={(e) => setAutor(e.target.value)} placeholder="Autor (opcjonalnie, czytany po tytule)" className="min-w-[220px] flex-1 rounded-lg border border-amber-700/40 bg-black/40 p-2" />
                <button disabled={zajete || (!plik && tekst.trim().length < 40)} onClick={() => void start()} className="ml-auto rounded-xl bg-gradient-to-r from-amber-500 to-amber-300 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-40">✍️ Napisz scenariusz</button>
            </div>
        </section>
    );
}

interface Szkic { nr: number | null; naglowek: string; tekst: string; kadr: string; ruch: string; zBohaterem: boolean; obrazUrl: string | null; audioUrl: string | null }
const szkicuj = (s: Scena): Szkic => ({ nr: s.nr, naglowek: s.naglowek ?? '', tekst: s.tekst, kadr: s.kadr ?? '', ruch: s.ruch ?? 'najazd', zBohaterem: s.zBohaterem !== false, obrazUrl: s.obrazUrl, audioUrl: s.audioUrl });
const slow = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

export function EdytorOpowiesci({ z, zajete, ustaw, rob, podmien }: { z: Zadanie; zajete: boolean; ustaw: (z: Zadanie) => void; rob: (opis: string, fn: () => Promise<void>) => Promise<void>; podmien: (nr: number, f: File) => Promise<void> }) {
    const [sceny, setSceny] = useState<Szkic[]>([]), [tytul, setTytul] = useState(''), [bohater, setBohater] = useState(''), [aktor, setAktor] = useState(''), [zmienione, setZmienione] = useState(false);
    const [obsada, setObsada] = useState<{ id: string; imie: string }[]>([]), [utwory, setUtwory] = useState<{ plik: string; tytul: string; url: string }[]>([]);
    const [podklad, setPodklad] = useState(() => { if (z.wersjaZ) return z.podklad ?? ''; try { return localStorage.getItem('otakos_opowiesc_podklad') ?? 'joanna'; } catch { return 'joanna'; } }), [glosnosc, setGlosnosc] = useState(0.25), [napisy, setNapisy] = useState(true), [nowaMuzyka, setNowaMuzyka] = useState(false);
    const [lektor, setLektor] = useState(() => { if (z.lektor) return z.lektor; try { return localStorage.getItem('otakos_opowiesc_lektor') ?? 'glosek'; } catch { return 'glosek'; } }), [glosy, setGlosy] = useState<{ id: string; nazwa: string }[]>([]), [proba, setProba] = useState<string | null>(null);
    const wolny = ['sceny', 'gotowe', 'blad'].includes(z.stan) && !zajete;

    // świeży stan z mostu wchodzi do pól tylko, gdy Suweren nie ma tu niezapisanych poprawek
    useEffect(() => { if (zmienione) return; setSceny(z.sceny.map(szkicuj)); setTytul(z.tytul); setBohater(z.bohater ?? ''); setAktor(z.aktor ?? ''); }, [z, zmienione]);
    useEffect(() => {
        zMostu<{ aktorzy?: { id: string; imie: string; stan: string }[] }>('/api/obsada').then((d) => setObsada((d.aktorzy ?? []).filter((a) => a.stan === 'zatwierdzony'))).catch(() => { /* bez obsady zostaje opis postaci */ });
        zMostu<{ katedra?: { id: string; nazwa: string; probkaIstnieje: boolean }[]; voicestudio?: { profile?: { id: string; nazwa: string }[] } }>('/api/glos/glosy').then((d) => setGlosy([...(d.katedra ?? []).filter((g) => g.probkaIstnieje).map((g) => ({ id: `profil:${g.id}`, nazwa: g.nazwa })), ...(d.voicestudio?.profile ?? []).map((g) => ({ id: `vs:${g.id}`, nazwa: `${g.nazwa} (VoiceStudio)` }))])).catch(() => { /* bez listy czyta Głosek */ });
        zMostu<{ utwory: { plik: string; tytul: string; url: string }[] }>('/api/rytm/utwory').then((d) => setUtwory(d.utwory)).catch(() => { /* bez biblioteki film powstanie bez muzyki */ });
    }, []);
    const zmien = (i: number, co: Partial<Szkic>) => { setZmienione(true); setSceny((p) => p.map((s, j) => (j === i ? { ...s, ...co } : s))); };
    const przestaw = (i: number, o: number) => { const j = i + o; if (j < 0 || j >= sceny.length) return; setZmienione(true); setSceny((p) => { const n = [...p]; [n[i], n[j]] = [n[j], n[i]]; return n; }); };
    const zapisz = async () => {
        const { zadanie } = await zMostu<{ zadanie: Zadanie }>(`/api/manuskrypt/${z.id}/scenariusz`, { method: 'PUT', body: JSON.stringify({ tytul, bohater, aktor: aktor || null, sceny }) });
        setZmienione(false); ustaw(zadanie);
    };
    const wyslij = (sciezka: string, cialo: object, opis: string) => rob(opis, async () => {
        if (zmienione && sceny.length) await zapisz();
        ustaw((await zMostu<{ zadanie: Zadanie }>(`/api/manuskrypt/${z.id}${sciezka}`, { method: 'POST', body: JSON.stringify(cialo) })).zadanie);
    });
    const posluchaj = () => rob('nagrywam próbkę lektora…', async () => {
        setProba(null);
        const r = await fetch(`${MOST}/api/manuskrypt/${z.id}/proba-glosu`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ glos: lektor }) });
        if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.message || `Most odpowiedział HTTP ${r.status}`);
        setProba(URL.createObjectURL(await r.blob()));
    });
    const utwor = utwory.find((u) => u.plik === podklad);
    const sekund = Math.round(sceny.reduce((a, s) => a + s.tekst.length / 14 + 0.7, 0) + 7);

    return (
        <div className="space-y-3">
            <details className="text-xs text-amber-200/70"><summary className="cursor-pointer">Esencja, z której pisał Reżyser</summary><p className="mt-1 max-h-48 overflow-y-auto whitespace-pre-wrap font-serif">{z.esencja}</p></details>
            {sceny.length > 0 && <>
                <div className="grid gap-2 sm:grid-cols-2">
                    <label className="text-xs text-amber-200/80">Tytuł filmu<input value={tytul} disabled={!wolny} onChange={(e) => { setTytul(e.target.value); setZmienione(true); }} className={pole} /></label>
                    <label className="text-xs text-amber-200/80">Główna postać<select value={aktor} disabled={!wolny} onChange={(e) => { setAktor(e.target.value); setZmienione(true); }} className={pole}><option value="">z opisu poniżej (pierwszy kadr będzie wzorem)</option>{obsada.map((a) => <option key={a.id} value={a.id}>🎭 {a.imie} ze Stałej Obsady</option>)}</select></label>
                </div>
                {!aktor && <label className="block text-xs text-amber-200/80">Wygląd postaci (po angielsku, dla Palety)<textarea value={bohater} disabled={!wolny} rows={2} onChange={(e) => { setBohater(e.target.value); setZmienione(true); }} className={pole} /></label>}
                <ol className="grid gap-3 sm:grid-cols-2">
                    {sceny.map((s, i) => (
                        <li key={s.nr ?? `n${i}`} className="space-y-2 rounded-2xl border border-amber-800/40 bg-[#1b130a] p-3">
                            <div className="flex items-center gap-1 text-xs text-amber-300">
                                <b>Scena {i + 1}</b>
                                <input value={s.naglowek} disabled={!wolny} aria-label={`Tytuł sceny ${i + 1}`} onChange={(e) => zmien(i, { naglowek: e.target.value })} className="min-w-0 flex-1 bg-transparent px-1 text-amber-200/80" />
                                <button disabled={!wolny || i === 0} onClick={() => przestaw(i, -1)} aria-label="Wcześniej" title="wcześniej" className={maly}>↑</button>
                                <button disabled={!wolny || i === sceny.length - 1} onClick={() => przestaw(i, 1)} aria-label="Później" title="później" className={maly}>↓</button>
                                <button disabled={!wolny || sceny.length < 2} onClick={() => { setZmienione(true); setSceny((p) => p.filter((_, j) => j !== i)); }} aria-label="Usuń scenę" title="usuń scenę" className={maly}>✕</button>
                            </div>
                            {s.obrazUrl && <img src={`${MOST}${s.obrazUrl}`} alt={`Kadr sceny ${i + 1}`} className="aspect-video w-full rounded-lg object-cover" />}
                            <label className="block text-[11px] text-amber-200/70">Narracja ({slow(s.tekst)} słów)<textarea value={s.tekst} disabled={!wolny} rows={4} maxLength={900} onChange={(e) => zmien(i, { tekst: e.target.value })} className={`${pole} font-serif`} /></label>
                            <label className="block text-[11px] text-amber-200/70">Kadr dla Palety (po angielsku)<textarea value={s.kadr} disabled={!wolny} rows={3} maxLength={600} onChange={(e) => zmien(i, { kadr: e.target.value })} className={`${pole} text-xs`} /></label>
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                <select value={s.ruch} disabled={!wolny} aria-label="Ruch kamery" onChange={(e) => zmien(i, { ruch: e.target.value })} className="rounded bg-black/50 p-1">{Object.entries(RUCHY).map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
                                <label className="flex items-center gap-1"><input type="checkbox" checked={s.zBohaterem} disabled={!wolny} onChange={(e) => zmien(i, { zBohaterem: e.target.checked })} /> postać w kadrze</label>
                                <button disabled={!wolny || zmienione || s.nr === null || !!z.wersjaZ} title={zmienione ? 'najpierw zapisz poprawki' : 'Reżyser napisze tylko tę scenę od nowa'} onClick={() => void wyslij(`/scena/${s.nr}/losuj`, {}, `scena ${i + 1} od nowa…`)} className={maly}>🎲 od nowa</button>
                                <label className={`cursor-pointer ${!wolny || zmienione ? 'pointer-events-none opacity-30' : ''}`}>🖼️ własny obraz<input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f && s.nr) void podmien(s.nr, f); }} /></label>
                            </div>
                            {s.audioUrl && <audio controls preload="none" className="h-7 w-full" src={`${MOST}${s.audioUrl}`} />}
                        </li>
                    ))}
                </ol>
            </>}
            {['sceny', 'gotowe', 'blad'].includes(z.stan) && <div className="space-y-2 rounded-2xl border border-teal-500/30 bg-teal-950/20 p-3 text-xs">
                {sceny.length > 0 && <div className="flex flex-wrap items-center gap-3">
                    <label className="flex min-w-[200px] max-w-full flex-1 items-center gap-1">🎙️ Czyta: <select value={lektor} onChange={(e) => { setLektor(e.target.value); setProba(null); try { localStorage.setItem('otakos_opowiesc_lektor', e.target.value); } catch { /* bez pamięci */ } }} className="min-w-0 flex-1 rounded bg-black/50 p-1"><option value="glosek">Głosek (bez własnej barwy mówi głosem Suwerena)</option>{lektor !== 'glosek' && !glosy.some((g) => g.id === lektor) && <option value={lektor}>{lektor}</option>}{glosy.map((g) => <option key={g.id} value={g.id}>{g.nazwa}</option>)}</select></label>
                    <button disabled={!wolny} onClick={() => void posluchaj()} className={maly}>▶ posłuchaj próbki</button>
                    {proba && <audio controls autoPlay className="h-7" src={proba} />}
                </div>}
                {sceny.length > 0 && <div className="flex flex-wrap items-center gap-3">
                    <label className="flex min-w-[200px] max-w-full flex-1 items-center gap-1">🎵 Podkład: <select value={utwor || podklad === 'joanna' ? podklad : ''} onChange={(e) => { setPodklad(e.target.value); if (!z.wersjaZ) try { localStorage.setItem('otakos_opowiesc_podklad', e.target.value); } catch { /* bez pamięci */ } }} className="min-w-0 flex-1 rounded bg-black/50 p-1"><option value="joanna">🎼 Joanna skomponuje nowy utwór do tej opowieści</option><option value="">bez muzyki (zostaje głos Głoska)</option>{utwory.map((u) => <option key={u.plik} value={u.plik}>{u.plik.includes('/') ? `${u.plik.split('/')[0]} · ` : ''}{u.tytul}</option>)}</select></label>
                    {utwor && <audio controls preload="none" className="h-7" src={`${MOST}${utwor.url}`} />}
                    {podklad === 'joanna' && z.muzyka && <label className="flex items-center gap-1"><input type="checkbox" checked={nowaMuzyka} onChange={(e) => setNowaMuzyka(e.target.checked)} /> skomponuj inny niż poprzednio</label>}
                    {(utwor || podklad === 'joanna') && <label>głośność <input type="range" min={0.05} max={0.6} step={0.05} value={glosnosc} onChange={(e) => setGlosnosc(Number(e.target.value))} /></label>}
                    <label className="flex items-center gap-1"><input type="checkbox" checked={napisy} onChange={(e) => setNapisy(e.target.checked)} /> napisy z narracją</label>
                </div>}
                <div className="flex flex-wrap items-center gap-2">
                    <button disabled={!wolny} onClick={() => { if (!sceny.length || confirm(z.wersjaZ ? 'Reżyser przełoży oryginał jeszcze raz. Twoje poprawki w tej wersji znikną.' : 'Reżyser napisze cały scenariusz od nowa. Obecne sceny i ich kadry znikną.')) { setZmienione(false); void rob('Reżyser pisze od nowa…', async () => ustaw((await zMostu<{ zadanie: Zadanie }>(`/api/manuskrypt/${z.id}/napisz`, { method: 'POST', body: '{}' })).zadanie)); } }} className={maly}>↻ {z.wersjaZ ? 'przekład' : 'cały scenariusz'} od nowa</button>
                    {zmienione && <button disabled={!wolny} onClick={() => void rob('zapisuję poprawki…', zapisz)} className="rounded-lg bg-amber-400 px-3 py-1 font-bold text-slate-950">💾 Zapisz poprawki</button>}
                    {sceny.length > 0 && <span className="text-amber-200/60">film: około {sekund >= 60 ? `${Math.floor(sekund / 60)} min ${sekund % 60} s` : `${sekund} s`}</span>}
                    {sceny.length > 0 && <button disabled={!wolny} onClick={() => void wyslij('/produkuj', { glos: lektor, podklad: utwor || podklad === 'joanna' ? podklad : null, nowaMuzyka, glosnosc, napisy }, 'scenariusz przyjęty, zlecam film…')} className="ml-auto rounded-xl bg-gradient-to-r from-teal-500 to-emerald-300 px-4 py-2 font-bold text-slate-950 disabled:opacity-40">✓ Przyjmuję scenariusz, rób film</button>}
                </div>
                <p className="text-amber-200/50">Na końcu filmu jest plansza: rozwinięte przez Stado AI, a ilustracje, głos i muzyka są od AI.</p>
            </div>}
        </div>
    );
}
