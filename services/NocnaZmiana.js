/**
 * 🌙 NOCNA ZMIANA — Katedra pracuje, gdy Suweren nie pracuje.
 *
 * Suweren (2026-09-12) o prime-agent: „do zadań agentycznych lokalnej Katedry na
 * długie zadania… by się włączał, jak nic nie robię na kompie". Repo odpadło
 * (wymaga klucza API, bez Ollamy), pomysł został i tu jest — lokalnie.
 *
 * ⚠️ TRZY BRAMY, WSZYSTKIE MUSZĄ BYĆ OTWARTE, ŻEBY RUSZYĆ ZADANIE:
 *   1. BEZCZYNNOŚĆ — od ostatniego klawisza/ruchu myszy minęło ≥ PROG_BEZCZYNNOSCI
 *      (Windows: GetLastInputInfo przez PowerShell; bez zgadywania po CPU).
 *   2. KARTA WOLNA — ComfyUI nic nie liczy i VRAM ma miejsce. Render, który
 *      Suweren zostawił na noc, ma pierwszeństwo — Zmiana mu nie przeszkadza.
 *   3. RAM — wolnego ≥ MIN_RAM_GB. Noc 2026-09-11 nauczyła, co robi model
 *      wciśnięty w pełną pamięć.
 *   Zadanie już rozpoczęte KOŃCZY SIĘ nawet, gdy Suweren wróci — przerywanie
 *      renderu w połowie marnuje więcej niż dokończenie. Nowe nie startuje.
 *
 * ⚠️ ZADANIE = ODŁOŻONE WYWOŁANIE MOSTU, WYŁĄCZNIE Z BIAŁEJ LISTY. Kolejka to plik
 * na dysku, panel bywa wystawiony przez Kwantowy Tunel na telefon — gdyby przyjąć
 * dowolną ścieżkę, Zmiana byłaby zdalnym pilotem do całego mostu. Lista niżej
 * to zamknięty zbiór długich, bezpiecznych robót.
 *
 * ⚠️ NIC NIE DZIEJE SIĘ PO CICHU: każde uruchomienie i wynik idzie na Szynę
 * zdarzeń i do dziennika kolejki, z czasem i powodem. Rano widać, co zrobiono.
 */

import { wTle } from './DarmowaPula.js';
import fs from 'fs/promises';
import fsSync from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

// ⚠️ `??`, nie `||`: zero z env to legalna wartość (test), a `Number('0') || 600` daje 600.
const zEnv = (nazwa, domyslnie) => { const v = process.env[nazwa]; const n = v === undefined || v === '' ? NaN : Number(v); return Number.isFinite(n) ? n : domyslnie; };
export const PROG_BEZCZYNNOSCI_S = zEnv('OTAKOS_NOCNA_BEZCZYNNOSC_S', 10 * 60);
export const MIN_RAM_GB = zEnv('OTAKOS_NOCNA_MIN_RAM_GB', 8);
export const MIN_VRAM_MIB = zEnv('OTAKOS_NOCNA_MIN_VRAM_MIB', 2500);
export const CO_ILE_MS = 60_000;

/**
 * Biała lista robót. Klucz = `rodzaj` zadania; wartość opisuje, jak wywołać most.
 * `body` z zadania jest przepuszczany tylko przez `pola` — reszta wypada.
 */
/**
 * ⚠️ POLA Z WYBOREM (2026-09-12). Suweren: „wybór realizacji zadania musi mieć
 * wybór projektu z bazy danych, inaczej nie wie, co ma robić". Każde pole roboty
 * ma teraz opis: `wybor` mówi karcie, skąd wziąć listę (trasa mostu), `wymagane`
 * blokuje dodanie bez wskazania. Bez tego JSON „{"projekt": …}" w karcie był
 * loterią — a Produkcja bez projektu robiłaby to, co akurat ma w pamięci.
 *
 * Źródła list (`wybor`):
 *   projekt-story   /api/rezyser/projekty          nazwa projektu Story (serial)
 *   odcinek         /api/rezyser/pamiec?serial=    odcinek TEGO projektu (zależy od pola projekt/serial)
 *   rezyser         /api/rezyserzy                 styl reżysera
 *   silnik-obrazu   /api/silniki-obrazu            silnik obrazu do kadrów
 *   lab-apka        /api/lab/apki                  apka do piaskownicy
 *   lab-chip        /api/lab/chipy                 projekt chipu
 *   biznes          /api/latarnik/biznesy          pilnowany biznes
 *   projekt-stada   /api/stado/projekty            wspólny projekt TeOgochi (rundy doskonalenia)
 *   teogochi        /api/stado/stan                wykluty TeOgochi (Kuźnia Soup)
 *   opcje           lista wpisana tu, na miejscu
 */
/** 🌍 Język biegu: „na-zmiane” = PL i EN na przemian (Nocny Bieg patrzy na ostatni bieg). */
const JEZYK_BIEGU = { etykieta: 'język biegu i filmu', wybor: 'opcje', opcje: ['na-zmiane', 'pl', 'en'] };
const MUZYKA_BIEGU = { etykieta: '🎼 sztafeta muzyczna (nowy utwór ACE-Music Flash po biegu, ~6–15 min karty)', wybor: 'opcje', opcje: ['tak', 'nie'] };

export const POLA = {
    zapytania:     { etykieta: 'słowa zwiadu HF (po przecinku, np. polish,coder)', typ: 'tekst' },
    projekt:       { etykieta: 'projekt Story',   wybor: 'projekt-story' },
    serial:        { etykieta: 'serial Story',    wybor: 'projekt-story' },
    odcinekId:     { etykieta: 'odcinek',         wybor: 'odcinek', zalezyOd: ['projekt', 'serial'] },
    rezyser:       { etykieta: 'reżyser (styl)',  wybor: 'rezyser' },
    silnikObrazu:  { etykieta: 'silnik obrazu',   wybor: 'silnik-obrazu' },
    apka:          { etykieta: 'apka',            wybor: 'lab-apka' },
    projektKodeksa:{ etykieta: 'projekt Kodeksa (gra/apka)', wybor: 'kodeks-projekt' },
    zadanie:       { etykieta: 'zadanie dla Kodeksa', typ: 'tekst' },
    biznes:        { etykieta: 'biznes',          wybor: 'biznes' },
    co:            { etykieta: 'co spisać',       wybor: 'opcje', opcje: ['oba', 'scenariusz', 'proza'] },
    sekundy:       { etykieta: 'sekund na kadr',  typ: 'liczba' },
    kroki:         { etykieta: 'kroki',           typ: 'liczba' },
    ileScen:       { etykieta: 'ile scen',        typ: 'liczba' },
    rundy:         { etykieta: 'rundy',           typ: 'liczba' },
    klatek:        { etykieta: 'klatek',          typ: 'liczba' },
    szerokosc:     { etykieta: 'szerokość',       typ: 'liczba' },
    wysokosc:      { etykieta: 'wysokość',        typ: 'liczba' },
    ziarno:        { etykieta: 'ziarno',          typ: 'liczba' },
    model:         { etykieta: 'model (Ollama)',  typ: 'tekst' },
    prompt:        { etykieta: 'prompt',          typ: 'tekst' },
    silnik:        { etykieta: 'silnik',          wybor: 'silnik-obrazu' },
    plik:          { etykieta: 'plik (ścieżka)',  typ: 'tekst' },
    tylko:         { etykieta: 'tylko stem',      typ: 'tekst' },
    nazwa:         { etykieta: 'nazwa kreacji',   typ: 'tekst' },
    pod:           { etykieta: 'pod (katalog)',   typ: 'tekst' },
    opis:          { etykieta: 'opis',            typ: 'tekst' },
    cel:           { etykieta: 'cel',             typ: 'tekst' },
    pytanieId:     { etykieta: 'pytanie (id)',    typ: 'tekst' },
    uczestnicy:    { etykieta: 'uczestnicy (id, po przecinku)', typ: 'lista' },
    projektStada:  { etykieta: 'projekt stada',   wybor: 'projekt-stada' },
    petla:         { etykieta: 'pętla kreatywna na punkt planu (0–3)', typ: 'liczba' },
    agent:         { etykieta: 'TeOgochi',        wybor: 'teogochi' },
    baza:          { etykieta: 'model bazowy HF (id albo ścieżka wag)', typ: 'tekst' },
    prog:          { etykieta: 'próg oceny Sędziego (domyślnie 7)', typ: 'liczba' },
    swiat:         { etykieta: 'świat RooM (np. one-jo-puso)', typ: 'tekst' },
    pokoj:         { etykieta: 'pokój startowy (np. mini-katedra)', typ: 'tekst' },
    limit:         { etykieta: 'limit kroków biegu (10–250, domyślnie 120)', typ: 'liczba' },
    jezyk:         { etykieta: 'język odcinka', wybor: 'opcje', opcje: ['pl', 'en'] },
};

/** Ile razy zadanie może się powtórzyć (każde powtórzenie po pełnym przejściu przez bramy). */
export const MAX_POWTORZEN = 20;

export const ROBOTY = {
    'mechanik':        { opis: 'Mechanik przerabia kolejkę łatek',              metoda: 'POST', sciezka: '/api/mechanic/process',       pola: [] },
    'skryba':          { opis: 'Skryba spisuje scenariusz i prozę z Opowieści', metoda: 'POST', sciezka: '/api/rekopis/z-opowiesci',    pola: ['projekt', 'co', 'ileScen', 'model'], wymagane: ['projekt'], czekajNa: 'skryba' },
    'graf-wiedzy':     { opis: 'Przeliczenie grafu wiedzy Katedry (AST)',       metoda: 'POST', sciezka: '/api/wiedza/buduj',           pola: [] },
    'stemy':           { opis: 'Rozdzielenie utworu na stemy (Demucs, CPU)',    metoda: 'POST', sciezka: '/api/stemy/rozdziel',         pola: ['plik', 'tylko'], wymagane: ['plik'] },
    'obraz':           { opis: 'Policzenie jednego obrazu wybranym silnikiem',  metoda: 'POST', sciezka: '/api/obraz/policz',           pola: ['prompt', 'silnik', 'szerokosc', 'wysokosc', 'kroki', 'ziarno'], wymagane: ['prompt'] },
    'obrot-kreacji':   { opis: 'Obrót kreacji (Wan, i2v)',                       metoda: 'POST', sciezka: '/api/moda/obrot',             pola: ['nazwa', 'pod', 'klatek', 'opis'], wymagane: ['nazwa'] },
    'latarnik':        { opis: 'Latarnik sprawdza spójność danych biznesu',      metoda: 'GET',  sciezka: '/api/latarnik/przeglad',      pola: ['biznes'] },
    // 🧪 TeO Lab: bez pól bierze pierwsze otwarte zlecenie (apka+plik+cel) i labuje je w piaskownicy — rano decyzja Suwerena.
    'lab-eksperyment': { opis: 'Lab: eksperyment w piaskownicy z kolejki zleceń', metoda: 'POST', sciezka: '/api/lab/eksperyment',         pola: ['apka', 'plik', 'cel', 'model'] },
    // 🛠️ Kodeks (App/Games Studio 2.0): analiza + następne zadanie, albo konkretne zlecenie. Ścieżka ma :id —
    // wstawiamy go z parametru (patrz wykonaj). Zmiana czeka sondażem, aż pętla Kodeksa skończy.
    'kodeks-rozwin':   { opis: 'Kodeks: przeanalizuj grę/apkę i zrób następny krok rozwoju', metoda: 'POST', sciezka: '/api/appstudio/projekty/:projektKodeksa/rozwin', pola: ['projektKodeksa', 'model'], wymagane: ['projektKodeksa'], czekajNa: 'sondaz' },
    'kodeks-zadanie':  { opis: 'Kodeks: wykonaj zadanie w grze/apce',                          metoda: 'POST', sciezka: '/api/appstudio/projekty/:projektKodeksa/buduj-w-tle', pola: ['projektKodeksa', 'zadanie', 'model'], wymagane: ['projektKodeksa', 'zadanie'], czekajNa: 'sondaz' },
    // 🔬 TeO Lab: TeOgochi badają otwarte pytanie projektu chipu (Arena z kontekstem → dziennik projektu).
    'lab-badanie':     { opis: 'Lab: TeOgochi badają otwarte pytanie projektu chipu', metoda: 'POST', sciezka: '/api/lab/badaj',              pola: ['projekt', 'pytanieId', 'uczestnicy', 'rundy', 'model'], polaInaczej: { projekt: { etykieta: 'projekt chipu', wybor: 'lab-chip' } }, czekajNa: 'sondaz' },
    // 🎬 Story (2026-09-12). Produkcja = kadry → ruch → montaż → plik w katalogu projektu/odcinka → GOTOWE (Klatka).
    // Tablica = każdy niezrealizowany odcinek po kolei, z osobna: Reżyser pisze kadry, potem produkcja, potem status.
    // Oba trwają godzinami — most oddaje `sondaz`, a Zmiana czeka, aż stan przestanie być „trwa".
    'produkcja':       { opis: 'Zrealizuj zaplanowaną Produkcję (Klatka): kadry → ruch → montaż → GOTOWE', metoda: 'POST', sciezka: '/api/produkcja/zrealizuj', pola: ['projekt', 'odcinekId', 'sekundy', 'silnikObrazu', 'rezyser', 'kroki'], wymagane: ['projekt'], czekajNa: 'sondaz' },
    'tablica-rezysera': { opis: 'Zrealizuj Tablicę Reżysera (Reżyser): odcinki po kolei, z osobna',        metoda: 'POST', sciezka: '/api/rezyser/tablica/zrealizuj', pola: ['serial', 'sekundy', 'silnikObrazu', 'rezyser', 'kroki', 'model'], wymagane: ['serial'], czekajNa: 'sondaz' },
    // 🧩 Projekt Stada (2026-09-27): kolejne rundy doskonalenia — stado dokłada cegiełki do Biblii na brakach Sędziego,
    // aż wizja będzie spełniona (Sędzia ≥ 9/10 kończy wcześniej). Małe lokalne modele potrzebują wielu przejść — to robota na noc.
    // ⚒️ Kuźnia Soup (2026-09-28): własny model TeOgochi z jego ocenionej pracy — trening LoRA → GGUF → Ollama. Godziny GPU.
    'kuznia-soup':     { opis: 'Kuźnia Soup: wykuj własny model TeOgochi z jego pracy (trening → GGUF → Ollama)', metoda: 'POST', sciezka: '/api/kuznia-soup/:agent/wykuj', pola: ['agent', 'baza', 'prog'], wymagane: ['agent'], czekajNa: 'sondaz' },
    // 🎮 Studio Gier: produkcja z planu GDD (zadanie po zadaniu do Kodeksa) — np. dokończenie tego, co stanęło w dzień.
    'gra-produkcja':   { opis: 'Studio Gier: realizuj plan GDD gry (Kodeks, zadanie po zadaniu)', metoda: 'POST', sciezka: '/api/gdd/:projektKodeksa/realizuj', pola: ['projektKodeksa', 'model'], wymagane: ['projektKodeksa'], czekajNa: 'sondaz' },
    // 🔭 Zwiadowca HF (2026-09-29): zwiad nowych modeli na HuggingFace — rano kandydaci czekają na akceptację Suwerena.
    'zwiadowca-hf':    { opis: 'Zwiadowca: poszukaj nowych modeli na HuggingFace (raport dla Dyrygenta, bez pobierania)', metoda: 'POST', sciezka: '/api/zwiadowca/szukaj', pola: ['zapytania'], czekajNa: 'sondaz' },
    // 🌙 RooM Companion: Towarzysz gra sam w świeżej przeglądarce (nagrywa), Zebra montuje odcinki; Księga dostaje wpis i projekt pokoju.
    'nocny-bieg':      { opis: 'Nocny Bieg RooM: Towarzysz gra i nagrywa, Zebra montuje odcinki', metoda: 'POST', sciezka: '/api/nocny-bieg', pola: ['swiat', 'pokoj', 'silnik', 'model', 'limit', 'jezyk', 'muzyka'], polaInaczej: { silnik: { etykieta: 'silnik Towarzysza', wybor: 'opcje', opcje: ['lokalny', 'gemini', 'groq', 'gpt'] }, jezyk: JEZYK_BIEGU, muzyka: MUZYKA_BIEGU }, czekajNa: 'sondaz' },
    // 🏃 Pokój z biegu (playbook services/PLAYBOOK_POKOJ_Z_BIEGU.md): bieg (start sam wybiera, też pokoje z projekty-ai) → projekt
    // z danych biegu → 📥 Izba zgód. Nic się nie buduje bez ✓ Suwerena. Świat+pokój tylko razem (ręczny start).
    'bieg-sprawnosci': { opis: 'Bieg Sprawnościowy: model gra w cztery gry Katedry, wynik i filmy czekają na decyzję', metoda: 'POST', sciezka: '/api/bieg-sprawnosci', pola: ['silnik', 'model'], polaInaczej: { silnik: { etykieta: 'silnik', wybor: 'opcje', opcje: ['katedra', 'lokalny', 'nvidia', 'gemini', 'groq', 'gpt', 'claude'] } }, czekajNa: 'sondaz' },
    'pokoj-z-biegu':   { opis: 'Pokój z biegu: Nocny Bieg → projekt pokoju z danych biegu → Izba zgód', metoda: 'POST', sciezka: '/api/pokoj-z-biegu', pola: ['silnik', 'model', 'limit', 'jezyk', 'muzyka', 'swiat', 'pokoj'], polaInaczej: { silnik: { etykieta: 'silnik Towarzysza', wybor: 'opcje', opcje: ['lokalny', 'gemini', 'groq', 'gpt'] }, jezyk: JEZYK_BIEGU, muzyka: MUZYKA_BIEGU, swiat: { etykieta: 'świat startu (puste = łańcuch wybiera sam)', typ: 'tekst' }, pokoj: { etykieta: 'pokój startu (puste = łańcuch wybiera sam)', typ: 'tekst' } }, czekajNa: 'sondaz' },
    // 🏗️ Budowniczy Pokojów: raz na dzień / tydzień liczy sam most — drugi raz = „nic” (nie błąd); wynik czeka w 📥 Izbie zgód
    'budowniczy-pokoj':   { opis: 'Budowniczy: pokój dnia do puli RooM (generator gry → Izba zgód)', metoda: 'POST', sciezka: '/api/budowniczy/pokoj', pola: [] },
    'budowniczy-dodatek': { opis: 'Budowniczy: dodatek dnia do istniejącego pokoju (Stado Światów → Izba zgód)', metoda: 'POST', sciezka: '/api/budowniczy/dodatek', pola: ['swiat', 'pokoj'] },
    'arena-stado':        { opis: 'Arena Stada: zagadki i wróżby Kuli dla ACH SQUER (Budowniczy → Izba zgód)', metoda: 'POST', sciezka: '/api/arena-stado/zaproponuj', pola: [] },
    'budowniczy-postac':  { opis: 'Budowniczy: postać tygodnia — zaczepiacz albo przewodnik questa (Izba zgód)', metoda: 'POST', sciezka: '/api/budowniczy/postac', pola: ['swiat', 'pokoj'] },
    'projekt-stada-rundy': { opis: 'Projekt Stada: rundy doskonalenia (stado dokłada cegiełki, Sędzia ocenia)', metoda: 'POST', sciezka: '/api/stado/projekt/:projektStada/runda', pola: ['projektStada', 'rundy', 'petla'], wymagane: ['projektStada'], polaInaczej: { rundy: { etykieta: 'rund doskonalenia (1–5)', typ: 'liczba' } }, czekajNa: 'sondaz' },
};

let plikKolejki = null;
let mostBase = 'http://127.0.0.1:3001';
let szyna = null;
let comfyBase = 'http://127.0.0.1:8188';

/** Stan w pamięci — zwierciadło pliku, żeby /stan nie czytało dysku co sekundę. */
const stan = {
    wlaczona: false,
    bezczynnySek: null,
    bramy: { bezczynnosc: false, karta: false, ram: false },
    powody: [],
    trwa: null,           // { id, rodzaj, od }
    ostatnieSprawdzenie: null,
    ostatniWynik: null,
};

let tik = null;
let wTrakcie = false;

export function skonfiguruj({ katalogKatedry, portMostu, szynaZdarzen, comfy }) {
    plikKolejki = path.join(katalogKatedry, 'nocna-zmiana.json');
    mostBase = `http://127.0.0.1:${portMostu}`;
    szyna = szynaZdarzen;
    if (comfy) comfyBase = comfy;
}

// ─────────────────────────────────────────────────────────────────────────────
// PLIK KOLEJKI (atomowo)
// ─────────────────────────────────────────────────────────────────────────────

async function wczytaj() {
    try {
        const j = JSON.parse(await fs.readFile(plikKolejki, 'utf8'));
        return { wlaczona: !!j.wlaczona, zadania: Array.isArray(j.zadania) ? j.zadania : [], dziennik: Array.isArray(j.dziennik) ? j.dziennik : [] };
    } catch {
        return { wlaczona: false, zadania: [], dziennik: [] };
    }
}

async function zapisz(d) {
    await fs.mkdir(path.dirname(plikKolejki), { recursive: true });
    const tmp = `${plikKolejki}.${Date.now()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(d, null, 2), 'utf8');
    await fs.rename(tmp, plikKolejki);
}

const id = () => `nz-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

// ─────────────────────────────────────────────────────────────────────────────
// BRAMY
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Sekundy od ostatniego klawisza/myszy. Windows: GetLastInputInfo (user32).
 * Poza Windows: null — Zmiana nie zgaduje i nie rusza (bezczynność nieznana).
 */
export async function sekundyBezczynnosci() {
    if (process.platform !== 'win32') return null;
    const skrypt = [
        "Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public static class Idle{[StructLayout(LayoutKind.Sequential)]struct LII{public uint cbSize;public uint dwTime;}[DllImport(\"user32.dll\")]static extern bool GetLastInputInfo(ref LII p);public static uint Sec(){var i=new LII();i.cbSize=(uint)Marshal.SizeOf(i);GetLastInputInfo(ref i);return ((uint)Environment.TickCount-i.dwTime)/1000;}}';",
        '[Idle]::Sec()',
    ].join(' ');
    try {
        const { stdout } = await execFileAsync('powershell', ['-NoProfile', '-NonInteractive', '-Command', skrypt], { timeout: 15000, windowsHide: true });
        const n = Number(String(stdout).trim());
        return Number.isFinite(n) ? n : null;
    } catch {
        return null;
    }
}

async function kartaWolna() {
    const powody = [];
    try {
        const q = await fetch(`${comfyBase}/queue`, { signal: AbortSignal.timeout(5000) }).then((r) => r.json());
        const biegnie = (q.queue_running ?? []).length;
        const czeka = (q.queue_pending ?? []).length;
        if (biegnie + czeka > 0) powody.push(`ComfyUI liczy (${biegnie} biegnie, ${czeka} czeka)`);
    } catch { /* ComfyUI śpi — karta z tej strony wolna */ }
    try {
        const { stdout } = await execFileAsync('nvidia-smi', ['--query-gpu=memory.free,utilization.gpu', '--format=csv,noheader,nounits'], { timeout: 8000, windowsHide: true });
        const [wolneMiB, util] = String(stdout).trim().split(',').map((s) => Number(s.trim()));
        if (wolneMiB < MIN_VRAM_MIB) powody.push(`VRAM wolne ${wolneMiB} MiB < ${MIN_VRAM_MIB}`);
        if (util >= 50) powody.push(`GPU zajęte w ${util} %`);
    } catch { /* bez nvidia-smi nie blokujemy — roboty CPU mają sens */ }
    return { ok: powody.length === 0, powody };
}

function ramWolny() {
    const gb = os.freemem() / 1e9;
    return { ok: gb >= MIN_RAM_GB, gb: +gb.toFixed(1) };
}

async function sprawdzBramy() {
    const [bez, karta] = await Promise.all([sekundyBezczynnosci(), kartaWolna()]);
    const ram = ramWolny();
    const powody = [];
    const bezOk = bez !== null && bez >= PROG_BEZCZYNNOSCI_S;
    if (bez === null) powody.push('bezczynność nieznana (nie Windows albo błąd odczytu)');
    else if (!bezOk) powody.push(`Suweren aktywny ${bez} s temu (próg ${PROG_BEZCZYNNOSCI_S} s)`);
    if (!karta.ok) powody.push(...karta.powody);
    if (!ram.ok) powody.push(`RAM wolne ${ram.gb} GB < ${MIN_RAM_GB} GB`);
    stan.bezczynnySek = bez;
    stan.bramy = { bezczynnosc: bezOk, karta: karta.ok, ram: ram.ok };
    stan.powody = powody;
    stan.ostatnieSprawdzenie = Date.now();
    return powody.length === 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// WYKONANIE
// ─────────────────────────────────────────────────────────────────────────────

async function wykonaj(zadanie) {
    let robota = ROBOTY[zadanie.rodzaj];
    if (!robota) throw new Error(`Rodzaj „${zadanie.rodzaj}" nie jest na białej liście.`);
    const body = {};
    for (const k of robota.pola) if (zadanie.parametry && zadanie.parametry[k] !== undefined) body[k] = zadanie.parametry[k];
    // Ścieżki z :parametrem (np. /projekty/:projektKodeksa/rozwin) — podstawiamy z parametrów zadania.
    robota = { ...robota, sciezka: robota.sciezka.replace(/:([a-zA-Z]+)/g, (_, k) => encodeURIComponent(String(body[k] ?? zadanie.parametry?.[k] ?? ''))) };

    const url = robota.metoda === 'GET'
        ? `${mostBase}${robota.sciezka}${Object.keys(body).length ? '?' + new URLSearchParams(Object.entries(body).map(([k, v]) => [k, String(v)])).toString() : ''}`
        : `${mostBase}${robota.sciezka}`;
    const r = await fetch(url, {
        method: robota.metoda,
        headers: { 'Content-Type': 'application/json' },
        body: robota.metoda === 'GET' ? undefined : JSON.stringify(body),
        // Roboty bywają długie (Demucs 30 min, Skryba kilkanaście minut).
        signal: AbortSignal.timeout(45 * 60 * 1000),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.success === false) throw new Error(d.message || d.error || `HTTP ${r.status}`);

    // Skryba zwraca id zadania w tle — czekamy, aż skończy, żeby dziennik mówił prawdę.
    if (robota.czekajNa === 'skryba' && d.zadanie) {
        for (let i = 0; i < 180; i++) {
            await new Promise((res) => setTimeout(res, 10_000));
            const s = await fetch(`${mostBase}/api/rekopis/z-opowiesci/${encodeURIComponent(d.zadanie)}`).then((x) => x.json()).catch(() => null);
            if (!s) continue;
            if (s.stan === 'gotowe') return { ...d, rozdzialow: s.rozdzialy?.length ?? 0, sekund: s.sekund };
            if (s.stan === 'blad') throw new Error(s.blad || 'Skryba przerwał');
        }
        throw new Error('Skryba nie skończył w 30 minut');
    }
    if (d.nic) return d;
    // Realizacja Nocna oddaje `sondaz` — czekamy, aż stan przestanie być „trwa" (to są godziny).
    if (robota.czekajNa === 'sondaz' && d.sondaz) {
        let bezRuchu = 0, odcisk = '';
        for (let i = 0; i < SONDAZE_SUFIT; i++) {
            await new Promise((res) => setTimeout(res, 30_000));
            const s = await fetch(`${mostBase}${d.sondaz}`).then((x) => x.json()).catch(() => null);
            const teraz = odciskPostepu(s);
            // Niepobrany sondaż to nie postęp — most mógł paść i wtedy właśnie mamy przestać czekać.
            if (s && teraz !== odcisk) { odcisk = teraz; bezRuchu = 0; } else bezRuchu += 1;
            if (!s || s.stan === 'trwa') {
                if (bezRuchu > SONDAZE_BEZ_RUCHU) throw new Error(`Realizacja stoi w miejscu od ${Math.round(SONDAZE_BEZ_RUCHU / 120)} h — przestaję czekać.`);
                continue;
            }
            if (s.stan === 'blad' || s.stan === 'padla') throw new Error(s.blad || 'zadanie padło');
            return { ...d, stan: s.stan, podsumowanie: s.podsumowanie ?? null, film: s.film ?? null, odcinki: s.odcinki?.map((o) => `#${o.numer} ${o.stan}`) ?? undefined };
        }
        throw new Error(`Realizacja nie skończyła się w ${Math.round(SONDAZE_SUFIT / 120)} godzin`);
    }
    return d;
}

/**
 * ⏳ Jak długo Zmiana czeka na robotę oddaną przez sondaż.
 *
 * Było: twarde 12 h i „Realizacja nie skończyła się w 12 godzin". Zmierzone (2026-11-21): Tablica Reżysera
 * rysuje jeden odcinek 2,19 h, więc dziewięć to ~20 h. Zmiana wpisała do dziennika BŁĄD, podczas gdy tablica
 * spokojnie kończyła piąty film i robiła szósty. Panel pokazywał porażkę, a na dysku leżało pięć filmów.
 *
 * Jest: liczy się RUCH, nie zegar. Dopóki sondaż się zmienia, czekamy (do 48 h). Gdy przez 12 h nie drgnie
 * nic — ani stan, ani podsumowanie, ani liczba ujęć — to jest zawieszenie i wtedy przestajemy czekać.
 * Robota milcząca z natury (trening, budowa) ma więc tyle samo czasu co dotąd, a robota, którą widać, ma tyle,
 * ile jej trzeba. Liczymy w sondażach (co 30 s), nie w minutach zegara — tak samo mierzy to test.
 */
const SONDAZE_SUFIT = 48 * 60 * 2;
const SONDAZE_BEZ_RUCHU = 12 * 60 * 2;
/** Co w sondażu znaczy „coś się dzieje" — stan, podsumowanie, bieżący odcinek, ujęcia na etapach, gotowy film. */
export const odciskPostepu = (s) => (!s ? '' : JSON.stringify([
    s.stan ?? null, s.podsumowanie ?? null, s.biezacy ?? null, s.film ?? null, s.postep ?? null, s.krok ?? null,
    (s.odcinki ?? []).map((o) => `${o?.numer}:${o?.stan}`),
    (s.etapy ?? []).map((e) => `${e?.etap}:${e?.stan}:${e?.ujec ?? 0}:${e?.bledow ?? 0}`),
]));

/**
 * Koniec jednego przebiegu zadania. Z powtórzeniami (×N) udany przebieg wraca do kolejki jako „czeka"
 * — następny ruszy przy kolejnym otwarciu bram (Suweren śpi dalej, karta wolna). Błąd przerywa serię:
 * powtarzanie czegoś, co pada, tylko pali noc. Zwraca „k/N" dla dziennika albo null (bez powtórzeń).
 */
function zakoncz(z, { blad, wynik, t0 }) {
    z.koniec = new Date().toISOString();
    z.sekund = Math.round((Date.now() - t0) / 1000);
    z.blad = blad;
    z.wynik = wynik ? JSON.stringify(wynik).slice(0, 600) : null;
    const razy = Math.max(1, Number(z.powtorzenia) || 1);
    z.wykonane = (z.wykonane ?? 0) + 1;
    z.stan = blad ? 'blad' : z.wykonane < razy ? 'czeka' : 'gotowe';
    return razy > 1 ? `${z.wykonane}/${razy}` : null;
}

async function cykl() {
    if (wTrakcie) return;
    wTrakcie = true;
    try {
        const d = await wczytaj();
        stan.wlaczona = d.wlaczona;
        if (!d.wlaczona) return;
        const czeka = d.zadania.find((z) => z.stan === 'czeka');
        if (!czeka) { stan.powody = ['kolejka pusta']; return; }
        if (!(await sprawdzBramy())) return;

        czeka.stan = 'trwa';
        czeka.od = new Date().toISOString();
        stan.trwa = { id: czeka.id, rodzaj: czeka.rodzaj, od: czeka.od };
        await zapisz(d);
        await szyna?.nadaj?.({ agent: 'Nocna Zmiana', rodzaj: 'praca', tresc: `ruszyła: ${ROBOTY[czeka.rodzaj]?.opis ?? czeka.rodzaj} (bezczynność ${stan.bezczynnySek} s)` }).catch(() => {});

        const t0 = Date.now();
        let wynik = null, blad = null;
        try { wynik = await wTle(() => wykonaj(czeka)); } catch (e) { blad = e.message; }   // 🆓 w tle = kolejka tła Darmowej Puli

        const d2 = await wczytaj();
        const z = d2.zadania.find((x) => x.id === czeka.id);
        const powtorka = z ? zakoncz(z, { blad, wynik, t0 }) : null;
        d2.dziennik.unshift({ kiedy: new Date().toISOString(), id: czeka.id, rodzaj: czeka.rodzaj, stan: blad ? 'blad' : 'gotowe', sekund: Math.round((Date.now() - t0) / 1000), blad, ...(powtorka ? { powtorzenie: powtorka } : {}) });
        d2.dziennik = d2.dziennik.slice(0, 200);
        await zapisz(d2);
        stan.trwa = null;
        stan.ostatniWynik = { id: czeka.id, rodzaj: czeka.rodzaj, stan: blad ? 'blad' : 'gotowe', blad };
        await szyna?.nadaj?.({ agent: 'Nocna Zmiana', rodzaj: blad ? 'blad' : 'praca', tresc: blad ? `padło: ${czeka.rodzaj} — ${blad}` : `skończyła: ${czeka.rodzaj} w ${Math.round((Date.now() - t0) / 1000)} s${powtorka ? ` (powtórzenie ${powtorka})` : ''}` }).catch(() => {});
    } catch (e) {
        stan.powody = [`cykl: ${e.message}`];
    } finally {
        wTrakcie = false;
    }
}

/**
 * Pogrzeb sierot po restarcie. Zadanie „trwa" żyje tylko w procesie mostu — jeśli most
 * wstaje i widzi „trwa" w pliku, to znaczy, że poprzedni proces zginął w trakcie
 * (Suweren 2026-09-15: Windows zaktualizował się w nocy, Tablica Reżysera została
 * „trwa" na zawsze — nie szła do usunięcia ani ponownego startu). Oznaczamy jako błąd
 * z jasnym powodem; człowiek może odpalić ponownie albo usunąć.
 */
async function pogrzebSieroty() {
    const d = await wczytaj();
    const sieroty = d.zadania.filter((z) => z.stan === 'trwa');
    if (!sieroty.length) return 0;
    for (const z of sieroty) {
        z.stan = 'blad';
        z.koniec = new Date().toISOString();
        z.blad = `Przerwane restartem mostu (ruszyło ${z.od ?? '?'}; most lub komputer wyłączył się w trakcie). Uruchom ponownie albo usuń.`;
        d.dziennik.unshift({ kiedy: z.koniec, id: z.id, rodzaj: z.rodzaj, stan: 'blad', sekund: z.od ? Math.round((Date.now() - Date.parse(z.od)) / 1000) : 0, blad: z.blad, przerwane: true });
    }
    d.dziennik = d.dziennik.slice(0, 200);
    await zapisz(d);
    await szyna?.nadaj?.({ agent: 'Nocna Zmiana', rodzaj: 'blad', tresc: `po restarcie mostu: ${sieroty.length} zadanie/a zastałem „w trakcie" — oznaczam jako przerwane (${sieroty.map((z) => z.rodzaj).join(', ')})` }).catch(() => {});
    return sieroty.length;
}

export function uruchomPetle() {
    if (tik) return;
    pogrzebSieroty().catch(() => {});
    tik = setInterval(() => { cykl().catch(() => {}); }, CO_ILE_MS);
    tik.unref?.();
}

// ─────────────────────────────────────────────────────────────────────────────
// API DLA TRAS
// ─────────────────────────────────────────────────────────────────────────────

export async function stanZmiany() {
    const d = await wczytaj();
    stan.wlaczona = d.wlaczona;
    return {
        ...stan,
        prog: { bezczynnoscS: PROG_BEZCZYNNOSCI_S, minRamGb: MIN_RAM_GB, minVramMiB: MIN_VRAM_MIB, coIleS: CO_ILE_MS / 1000, maxPowtorzen: MAX_POWTORZEN },
        zadania: d.zadania,
        dziennik: d.dziennik.slice(0, 30),
        roboty: Object.entries(ROBOTY).map(([rodzaj, r]) => ({
            rodzaj, opis: r.opis, pola: r.pola, wymagane: r.wymagane ?? [],
            // Opis każdego pola: skąd lista, czy liczba, czy wymagane — karta buduje z tego formularz.
            opisPol: r.pola.map((p) => ({ nazwa: p, ...(POLA[p] ?? { etykieta: p, typ: 'tekst' }), ...(r.polaInaczej?.[p] ?? {}), wymagane: (r.wymagane ?? []).includes(p) })),
        })),
    };
}

export async function przelacz(wlaczona) {
    const d = await wczytaj();
    d.wlaczona = !!wlaczona;
    await zapisz(d);
    stan.wlaczona = d.wlaczona;
    return d.wlaczona;
}

export async function dodaj({ rodzaj, parametry = {}, notatka = '', powtorzenia = 1 }) {
    if (!ROBOTY[rodzaj]) throw new Error(`Nie znam roboty „${rodzaj}". Znane: ${Object.keys(ROBOTY).join(', ')}`);
    // Bez wskazania celu robota nie wie, co ma robić — odmawiamy od razu, nie o 3 w nocy.
    const brak = (ROBOTY[rodzaj].wymagane ?? []).filter((p) => parametry[p] === undefined || parametry[p] === null || String(parametry[p]).trim() === '');
    if (brak.length) throw new Error(`Robota „${ROBOTY[rodzaj].opis}" wymaga wskazania: ${brak.map((p) => POLA[p]?.etykieta ?? p).join(', ')}.`);
    const d = await wczytaj();
    const razy = Math.round(Number(powtorzenia));
    if (!Number.isFinite(razy) || razy < 1 || razy > MAX_POWTORZEN) throw new Error(`Powtórzeń może być od 1 do ${MAX_POWTORZEN}.`);
    const z = { id: id(), rodzaj, parametry, notatka: String(notatka).slice(0, 200), stan: 'czeka', dodano: new Date().toISOString(), powtorzenia: razy, wykonane: 0 };
    d.zadania.push(z);
    await zapisz(d);
    return z;
}

export async function usun(idZadania) {
    const d = await wczytaj();
    const przed = d.zadania.length;
    // „trwa" chroni tylko zadanie, które NAPRAWDĘ biegnie w tym procesie (stan.trwa);
    // „trwa" z pliku bez biegu w pamięci to sierota po restarcie — wolno ją usunąć.
    d.zadania = d.zadania.filter((z) => z.id !== idZadania || (z.stan === 'trwa' && stan.trwa?.id === z.id));
    await zapisz(d);
    return przed - d.zadania.length;
}

/**
 * Uruchom zadanie TERAZ, z pominięciem bram — świadoma decyzja człowieka, nie automatu.
 * Zapis do dziennika taki sam jak z pętli, z dopiskiem „ręcznie".
 */
export async function uruchomTeraz(idZadania) {
    const d = await wczytaj();
    const z = d.zadania.find((x) => x.id === idZadania);
    if (!z) throw new Error('Nie ma takiego zadania.');
    if (z.stan === 'trwa' && stan.trwa?.id === z.id) throw new Error('To zadanie już trwa.');
    if (stan.trwa) throw new Error(`Inne zadanie właśnie biegnie (${stan.trwa.rodzaj}) — jedno naraz.`);
    z.stan = 'trwa'; z.od = new Date().toISOString(); z.recznie = true; z.blad = null; z.koniec = undefined;
    await zapisz(d);
    stan.trwa = { id: z.id, rodzaj: z.rodzaj, od: z.od };
    const t0 = Date.now();
    let wynik = null, blad = null;
    try { wynik = await wTle(() => wykonaj(z)); } catch (e) { blad = e.message; }
    const d2 = await wczytaj();
    const z2 = d2.zadania.find((x) => x.id === idZadania);
    const powtorka = z2 ? zakoncz(z2, { blad, wynik, t0 }) : null;
    d2.dziennik.unshift({ kiedy: new Date().toISOString(), id: idZadania, rodzaj: z.rodzaj, stan: blad ? 'blad' : 'gotowe', sekund: Math.round((Date.now() - t0) / 1000), blad, recznie: true, ...(powtorka ? { powtorzenie: powtorka } : {}) });
    d2.dziennik = d2.dziennik.slice(0, 200);
    await zapisz(d2);
    stan.trwa = null;
    stan.ostatniWynik = { id: idZadania, rodzaj: z.rodzaj, stan: blad ? 'blad' : 'gotowe', blad };
    await szyna?.nadaj?.({ agent: 'Nocna Zmiana', rodzaj: blad ? 'blad' : 'praca', tresc: `${blad ? 'padło' : 'skończyła'} (ręcznie): ${z.rodzaj}${blad ? ' — ' + blad : ''}` }).catch(() => {});
    if (blad) throw new Error(blad);
    return { id: idZadania, sekund: Math.round((Date.now() - t0) / 1000), wynik };
}

/** Sprawdzenie bram na żądanie — panel pokazuje, dlaczego Zmiana (nie) rusza. */
export async function sprawdzTeraz() {
    await sprawdzBramy();
    return { bezczynnySek: stan.bezczynnySek, bramy: stan.bramy, powody: stan.powody };
}

export default { skonfiguruj, uruchomPetle, stanZmiany, przelacz, dodaj, usun, uruchomTeraz, sprawdzTeraz, sekundyBezczynnosci, ROBOTY };
