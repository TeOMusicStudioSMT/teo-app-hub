/**
 * 🧱 Klocki TeO Games Studio wokół filmu (Suweren 2026-12-26: „przygotowałem asset do montażu klocków… gotowe do automatycznego doklejania na koniec
 * każdego odcinka”): `_OtakOs_Klocki/Klocki games/Start|End` → Start + film + End, w jednym układzie i języku.
 *
 * Nazwa pliku mówi, do czego klocek pasuje: `9x16` / `pion` = pionowy, inaczej poziomy; końcówka `_en` / `_pl` = język. Klocek bez języka jest
 * polski albo wspólny (`TGS start.mp4`), więc film angielski bierze go tylko wtedy, gdy nie ma wersji `_en`. Pionowy film nie dostaje poziomego klocka.
 * Klocki bywają nagrane ciszej albo głośniej niż film, dlatego każdy jest mierzony i wyrównany do filmu. Oryginały zostają.
 */
import fs from 'fs/promises';
import path from 'path';
import { spawn } from 'child_process';

const rdzen = (f) => path.basename(f).replace(/\.[^.]+$/, '').toLowerCase();
export const ukladKlocka = (f) => (/(^|[\s_.-])(9x16|pion)([\s_.-]|$)/.test(rdzen(f)) ? 'pion' : 'poziom');
export const jezykKlocka = (f) => rdzen(f).match(/[\s_.-](pl|en)$/)?.[1] ?? null;
/** Klocki pasujące do filmu. Czyste. */
export function klockiDla(pliki = [], { uklad = 'poziom', jezyk = 'pl' } = {}) { const l = pliki.filter((f) => ukladKlocka(f) === uklad), swoje = l.filter((f) => jezykKlocka(f) === jezyk); return swoje.length ? swoje : l.filter((f) => !jezykKlocka(f)); }
export const ukladFilmu = (o) => (Number(o?.wysokosc) > Number(o?.szerokosc) ? 'pion' : 'poziom');

/** Głośność całego pliku w LUFS albo null (cisza, brak dźwięku). */
export function zmierzGlosnosc(ffmpeg, plik) { return new Promise((ok) => { let s = ''; const p = spawn(ffmpeg, ['-hide_banner', '-nostats', '-i', plik, '-map', '0:a:0?', '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true }); p.stderr.on('data', (d) => { s = (s + d).slice(-6000); }); p.once('error', () => ok(null)); p.once('close', () => { const m = [...s.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1), v = m ? Number(m[1]) : NaN; ok(Number.isFinite(v) && v > -60 ? v : null); }); }); }

/**
 * @param {{ film:string, wyjscie:string, klocki:{start:string[], end:string[]}, jezyk?:string, bezStartu?:boolean, ffmpeg:string, uruchom:Function, opisz:Function, spawaj:Function }} o
 * @returns {Promise<{plik:string, start:string[], end:string[], brak:string[]}|null>} null = nie ma ani jednego pasującego klocka
 */
export async function opraw({ film, wyjscie, klocki, jezyk = 'pl', bezStartu = false, ffmpeg, uruchom, opisz, spawaj }) {
    const uklad = ukladFilmu(await opisz(film)), /* Short zaczyna się od razu od filmu */ start = bezStartu ? [] : klockiDla(klocki?.start, { uklad, jezyk }), end = klockiDla(klocki?.end, { uklad, jezyk }); if (!start.length && !end.length) return null;
    const klipy = [...start, film, ...end], nr = start.length, G = await Promise.all(klipy.map((k) => zmierzGlosnosc(ffmpeg, k))), cel = G[nr] ?? -16, tmp = `${wyjscie}.robi.mp4`;
    /* końcówka i czołówka mają być o włos cichsze od filmu, nigdy głośniejsze */ const wzmocnienia = G.map((g, i) => (i === nr || g === null ? 0 : Math.round(Math.max(-14, Math.min(14, cel - 1 - g)) * 10) / 10));
    try { await spawaj({ klipy, wyjscie: tmp, opisz, uruchom, ffmpeg, celWedlug: nr, wzmocnienia }); await fs.rename(tmp, wyjscie); } catch (e) { await fs.rm(tmp, { force: true }).catch(() => {}); throw e; }
    const n = (l) => l.map((f) => path.basename(f)); return { plik: wyjscie, start: n(start), end: n(end), brak: [!start.length && !bezStartu && 'Start', !end.length && 'End'].filter(Boolean) };
}
export default { klockiDla, opraw, ukladFilmu, zmierzGlosnosc };
