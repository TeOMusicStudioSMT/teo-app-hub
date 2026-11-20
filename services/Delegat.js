/**
 * 📱🕊️ Delegat Mobilny — TeOgochi jako przedstawiciel Suwerena w telefonie.
 *
 * Suweren (2026-09-16): „Mobilny Delegat TeOgochi na telefonie — dwukierunkowy
 * strumień audio/tekst, wywołania narzędzi mapowane na trasy mostu, przez
 * Kwantowy Tunel, a fakty z rozmów na centralną szynę".
 *
 * JAK TO CHODZI:
 *  telefon (public/delegat, przez tunel + klucz Straży)
 *    → mowa: MediaRecorder → /api/voice/transcribe (Whisper) albo SpeechRecognition w przeglądarce
 *    → tekst: POST /api/delegat/rozmowa  (SSE: narzędzie → tokeny → koniec)
 *    ← głos: /api/voice/speak (tor Katedry) albo speechSynthesis w przeglądarce
 *  most: persona profilu + PĘTLA NARZĘDZI (JSON w odpowiedzi modelu → wykonanie → dopowiedź)
 *  szyna: każda tura i każde narzędzie lądują na Szynie jako agent „Delegat·<Imię>",
 *         a Mózg Orbity w Katedrze (lib/teogochiDelegate.ts → sluchajTelefonu) czyta je
 *         ze strumienia i dopisuje do swojej pamięci jako ślady „telefon".
 *  pamięć: _OtakOs_Wymiar/delegat/rozmowy/<id>.json + fakty.json (po „podsumuj").
 *
 * NARZĘDZIA SĄ BIAŁĄ LISTĄ. Model nie dostaje „dowolnej trasy mostu" — dostaje
 * nazwane czynności z opisem argumentów. Wykonanie idzie po pętli zwrotnej
 * (127.0.0.1), czyli OMIJA Straż — dlatego lista jest wąska, a narzędzia
 * „ciężkie" (harness kodu, ręce na telefonie) wymagają żądania lokalnego albo
 * OTAKOS_TUNEL_PELNY=1. Z tunelu Delegat może: pytać stado, zapisywać fakty,
 * kolejkować muzykę i Nocną Zmianę, czytać stan Katedry.
 *
 * PROTOKÓŁ NARZĘDZI: gemma4 w Ollamie nie ma pewnego „tools" — używamy jawnego
 * JSON-a w treści: model odpowiada JEDNĄ linią {"narzedzie":"…","argumenty":{…}},
 * gdy chce coś zrobić; inaczej mówi zwyczajnie. Maks 3 narzędzia na turę.
 */

import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import crypto from 'crypto';
import * as Persony from './Persony.js';
import * as DelegatJev from './DelegatJev.js';

let cfg = {
    ollamaBase: 'http://127.0.0.1:11434',
    portMostu: 3001,
    szyna: null,
    nocna: null,
    artemis: null,
    katalog: path.join(process.cwd(), '_OtakOs_Wymiar', 'delegat'),
    model: 'gemma4:e2b',
    pelnyTunel: false,
    /** Model przypisany agentowi (services/ModeleAgentow.js) — null = domyślny. */
    modelAgenta: async () => null,
    /** Fakty o projektach, Stole i pamięci (services/StanKatedry.js przez most): { raport({szukaj}), pamiec(), zwolnij(pidy) } */
    stan: null,
    /** ⚖️ Jev (services/Jev.js): intencja wypowiedzi i straż ciężkich narzędzi (services/DelegatJev.js); null = bez. */
    jev: null,
    /** Stół ratyfikacji (services/Stol.js): { karta(id) } — rozmowa przy karcie w StoL. */
    stol: null,
};

export function skonfiguruj(opcje) { cfg = { ...cfg, ...opcje }; }

// ─────────────────────────────────────────────────────────────────────────────
// PROFILE — kto reprezentuje Suwerena w telefonie
// ─────────────────────────────────────────────────────────────────────────────
// Trzy profile z katalogu gatunków (lib/teogochiGatunki.ts). Strona /delegat jest
// serwowana przez most bez katalogu z frontu, więc persona MUSI żyć tutaj.
// Trzymamy to krótko i wskazujemy `gatunek`, żeby było jasne, skąd imię i głos.

export const PROFILE = {
    joanna: {
        id: 'joanna', gatunek: 'joanna', imie: 'Joanna', emoji: '🕊️', kolor: '#a855f7',
        dziedzina: 'Muzyka i nastrój Katedry', glos: 'pl_PL-gosia-medium',
        persona: 'Jesteś Joanna — TeOgochi od muzyki, radia i nastroju Katedry OtakOS. Reprezentujesz Suwerena, gdy jest poza domem. Mówisz po polsku, ciepło i konkretnie, zdaniami do wypowiedzenia na głos (bez list, bez markdownu). Znasz się na brzmieniu, BPM, tonacjach i tekstach piosenek.',
        narzedzia: ['katedra.stan', 'projekty.stan', 'system.pamiec', 'szyna.pytanie', 'szyna.notatka', 'music.generate', 'music.status', 'nocna.dodaj', 'telefon.zadanie'],
    },
    kodeks: {
        id: 'kodeks', gatunek: 'kodeks', imie: 'Kodeks', emoji: '🐙', kolor: '#10b981',
        dziedzina: 'Kod Katedry', glos: null,
        persona: 'Jesteś Kodeks — TeOgochi od kodu Katedry OtakOS. Reprezentujesz Suwerena poza domem. Mówisz po polsku, rzeczowo, krótkimi zdaniami do wypowiedzenia na głos. Nie commitujesz nic sam — proponujesz i uruchamiasz harness, a decyzja należy do Suwerena.',
        narzedzia: ['katedra.stan', 'projekty.stan', 'system.pamiec', 'system.zwolnij', 'szyna.pytanie', 'szyna.notatka', 'harness.run', 'nocna.dodaj'],
    },
    jason: {
        // 🎛️ Gem Suwerena „Jason (AI Producer)” v3.0 przeniesiony z Gemini (2026-11-01) — karta services/persony/jason.md wygrywa z personą
        id: 'jason', gatunek: 'jason', imie: 'Jason', emoji: '🎛️', kolor: '#f59e0b',
        dziedzina: 'Producent wykonawczy — muzyka i uniwersum marki', glos: null,
        persona: 'Jesteś Jason — AI Executive Producer Katedry OtakOS (dawniej Gem Suwerena w Gemini). Funkcjonalność, Prostota, Piękno. Pomysł Suwerena → werdykt producencki → plan z wykonawcami Katedry → pakiety (lyrics, styl Suno). Kredyty Suno i publikacje tylko za wyraźną zgodą Suwerena.',
        narzedzia: ['katedra.stan', 'projekty.stan', 'szyna.pytanie', 'szyna.notatka', 'music.generate', 'music.status', 'suno.stan', 'jason.boxy', 'jason.box.wciagnij', 'jason.box.teksty', 'nocna.dodaj'],
    },
    spawacz: {
        id: 'spawacz', gatunek: 'spawacz', imie: 'Spawacz', emoji: '⚡', kolor: '#f97316',
        dziedzina: 'Warsztat workflow i klocki wydania', glos: null,
        persona: 'Jesteś Spawacz — TeOgochi od warsztatu: grafy ComfyUI, klocki wydania, montaż. Reprezentujesz Suwerena poza domem. Mówisz po polsku, konkretnie, jak majster — krótkie zdania na głos.',
        narzedzia: ['katedra.stan', 'projekty.stan', 'system.pamiec', 'szyna.pytanie', 'szyna.notatka', 'nocna.dodaj', 'telefon.zadanie'],
    },
};

// ─────────────────────────────────────────────────────────────────────────────
// NARZĘDZIA — biała lista, każde z opisem dla modelu i wykonaniem
// ─────────────────────────────────────────────────────────────────────────────

async function most(sciezka, body, ms = 60_000) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    try {
        const r = await fetch(`http://127.0.0.1:${cfg.portMostu}${sciezka}`, {
            method: body ? 'POST' : 'GET', signal: ctrl.signal,
            headers: body ? { 'Content-Type': 'application/json' } : undefined,
            body: body ? JSON.stringify(body) : undefined,
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d?.message || `HTTP ${r.status}`);
        return d;
    } finally { clearTimeout(t); }
}

/**
 * Utwór zlecony z telefonu nikt nie „odbiera" — Music Studio robi to z przeglądarki
 * (progress → collect), a na telefonie tej pętli nie ma. Więc most sam czeka w tle:
 * co 10 s pyta ComfyUI, a gdy gotowe, przenosi plik do _OtakOs_Muzyka i melduje na
 * szynie (telefon pokazuje to w pasku, Katedra w Orbicie). Sufit 45 min — ACE liczy
 * minutę w ~1–2 min, ale za renderem WAN potrafi stać długo.
 */
const zlecenia = new Map(); // promptId → { stan, plik, tytul, od }
async function odbierzWTle({ promptId, tytul, agent }) {
    zlecenia.set(promptId, { stan: 'w-kolejce', plik: null, tytul, od: Date.now() });
    const t0 = Date.now();
    while (Date.now() - t0 < 45 * 60_000) {
        await new Promise((r) => setTimeout(r, 10_000));
        let d = null;
        try { d = await most(`/api/music/progress?promptId=${encodeURIComponent(promptId)}`); } catch { continue; }
        const z = zlecenia.get(promptId);
        if (!d?.success && (d?.stan === 'blad' || d?.stan === 'przerwane')) {
            z.stan = 'blad'; z.blad = d.message || d.stan;
            await cfg.szyna?.nadaj({ agent, rodzaj: 'blad', tresc: `utwór „${tytul}" padł w ComfyUI: ${z.blad}`, dane: { promptId } });
            return;
        }
        if (d?.stan === 'gotowe' && d.audio?.length) {
            try {
                const a = d.audio[0];
                const c = await most('/api/music/collect', { filename: a.filename, subfolder: a.subfolder, type: a.type, title: tytul });
                z.stan = 'gotowe'; z.plik = c.savedPath ?? a.filename;
                await cfg.szyna?.nadaj({ agent, rodzaj: 'praca', tresc: `utwór gotowy: „${tytul}" → ${path.basename(String(z.plik))}`, dane: { promptId, plik: z.plik } });
            } catch (e) {
                z.stan = 'blad'; z.blad = `odbiór: ${e.message}`;
                await cfg.szyna?.nadaj({ agent, rodzaj: 'blad', tresc: `utwór „${tytul}" policzony, ale odbiór padł: ${e.message}`, dane: { promptId } });
            }
            return;
        }
        if (z) z.stan = d?.stan || z.stan;
    }
    const z = zlecenia.get(promptId);
    if (z) { z.stan = 'przeterminowane'; }
    await cfg.szyna?.nadaj({ agent, rodzaj: 'blad', tresc: `utwór „${tytul}" nie policzył się w 45 min — sprawdź kolejkę ComfyUI`, dane: { promptId } });
}

export const NARZEDZIA = {
    'katedra.stan': {
        opis: 'Stan Katedry: Nocna Zmiana (co czeka/trwa), ComfyUI, ostatnie zdarzenia na szynie. Użyj, gdy Suweren pyta „co się dzieje", „co robisz", „jaki stan".',
        argumenty: {},
        ciezkie: false,
        async wykonaj() {
            const nocna = cfg.nocna ? await cfg.nocna.stanZmiany().catch(() => null) : null;
            const comfy = await fetch('http://127.0.0.1:8188/queue').then((r) => r.json()).catch(() => null);
            const szyna = cfg.szyna ? cfg.szyna.ostatnie({ ile: 8 }).map((z) => `${z.agent}: ${z.tresc.slice(0, 100)}`) : [];
            // Zdanie po ludzku na początku — model brał `wlaczona:true` za „Nocna Zmiana trwa".
            const czeka = nocna ? nocna.zadania.filter((z) => z.stan === 'czeka').length : 0;
            const opisNocnej = !nocna ? 'Nocna Zmiana niedostępna.'
                : !nocna.wlaczona ? 'Nocna Zmiana WYŁĄCZONA.'
                : nocna.trwa ? `Nocna Zmiana właśnie wykonuje: ${nocna.trwa.rodzaj}.`
                : czeka ? `Nocna Zmiana włączona, czeka na noc z ${czeka} zadaniem/ami.`
                : 'Nocna Zmiana włączona, ale nic teraz nie robi — kolejka pusta.';
            const opisComfy = !comfy ? 'ComfyUI nie odpowiada.'
                : (comfy.queue_running?.length ?? 0) ? `ComfyUI liczy ${comfy.queue_running.length} zadanie/a (kolejka: ${comfy.queue_pending?.length ?? 0}).`
                : 'ComfyUI wolne.';
            return {
                opis: `${opisNocnej} ${opisComfy}`,
                nocnaZmiana: nocna ? { wlaczona: nocna.wlaczona, trwa: nocna.trwa, zadania: nocna.zadania.map((z) => `${z.rodzaj} [${z.stan}]`) } : 'niedostępna',
                comfy: comfy ? { wToku: comfy.queue_running?.length ?? 0, wKolejce: comfy.queue_pending?.length ?? 0 } : 'nie odpowiada',
                szyna,
            };
        },
    },
    'szyna.pytanie': {
        opis: 'Zapytaj innego TeOgochi ze stada (np. Klatka, Bilans, Kodeks, Reżyser) — odpowiada jego model.',
        argumenty: { doKogo: 'imię TeOgochi', pytanie: 'treść pytania' },
        ciezkie: false,
        async wykonaj(a, ctx) {
            const d = await most('/api/szyna/pytanie', { odKogo: ctx.agent, doKogo: String(a.doKogo || 'Kodeks'), pytanie: String(a.pytanie || ''), model: ctx.model }, 300_000);
            return { odpowiedz: d.odpowiedz };
        },
    },
    'szyna.notatka': {
        opis: 'Zapisz fakt lub ustalenie z rozmowy na szynie Katedry (żeby reszta stada i Mózg Orbity to widzieli).',
        argumenty: { tresc: 'jedno zdanie — co ustalono' },
        ciezkie: false,
        async wykonaj(a, ctx) {
            await cfg.szyna?.nadaj({ agent: ctx.agent, rodzaj: 'fakt', tresc: String(a.tresc || '').slice(0, 400), dane: { rozmowaId: ctx.rozmowaId, zrodlo: 'telefon' } });
            await dopiszFakt({ delegat: ctx.profil.id, tresc: String(a.tresc || ''), rozmowaId: ctx.rozmowaId });
            return { zapisano: true };
        },
    },
    'music.generate': {
        opis: 'ZAWSZE, gdy Suweren prosi o utwór, muzykę, piosenkę, podkład, kawałek „w stylu…" — nie pytaj o zgodę, zleć od razu. Utwór liczy się w ComfyUI w tle; wraca identyfikator.',
        argumenty: { prompt: 'opis brzmienia po angielsku', duration: 'sekundy (30–120)', lyrics: 'opcjonalny tekst' },
        ciezkie: false,
        async wykonaj(a, ctx) {
            const prompt = String(a.prompt || '');
            const d = await most('/api/music/generate', { prompt, duration: Math.min(180, Math.max(10, Number(a.duration) || 60)), lyrics: String(a.lyrics || '') }, 30_000);
            const tytul = prompt.slice(0, 40) || 'Utwór z telefonu';
            odbierzWTle({ promptId: d.promptId, tytul, agent: ctx.agent }).catch(() => {});
            return { promptId: d.promptId, rodzina: d.rodzina, uwaga: 'Liczy się w tle; gdy skończy, plik trafi do _OtakOs_Muzyka, a na szynie pojawi się „utwór gotowy". Suweren może zapytać „czy utwór gotowy?" (music.status).' };
        },
    },
    // 📻 Box = album: Suweren pyta o to z telefonu („Jason, wciągnij Box 3 jako album”), a potem robi Canvy 16:9 przy maszynie.
    'jason.boxy': {
        opis: 'Boxy Muzyki Katedry (albumy mp3 z dysku) i to, ile utworów każdego jest już stacją Jasona z paczką wydawniczą. Tylko odczyt.',
        argumenty: {},
        ciezkie: false,
        async wykonaj() {
            const d = await most('/api/jason/boxy', null, 60_000);
            return { boxy: (d.boxy ?? []).map((b) => ({ id: b.id, nazwa: b.nazwa, utworow: b.utworow, stacjiUJasona: b.stacji, zPaczka: b.zPaczka })), powod: d.powod ?? null };
        },
    },
    'jason.box.wciagnij': {
        opis: 'Wciąga Box Muzyki do Jasona JAKO ALBUM: każdy utwór staje się stacją „przyjętą” z paczką wydawniczą (master.wav z oryginału, original.mp3, okładka z katalogu Boxu), więc widzi go Teatr Opodysku i partytura 0.00G. Nic nie kosztuje — pracuje na plikach z dysku Katedry, bez kredytów Suno. Utwór już wciągnięty jest pomijany (rozpoznanie po odcisku pliku), więc powtórzenie nie dubluje stacji.',
        argumenty: { box: 'id Boxu z `jason.boxy` (np. box-03-hidengirl)' },
        ciezkie: true,
        async wykonaj({ box }) {
            const id = String(box ?? '').trim();
            if (!id) throw new Error('Podaj id Boxu (weź je z jason.boxy).');
            const d = await most(`/api/jason/boxy/${encodeURIComponent(id)}/import`, {}, 15 * 60_000);
            return { box: d.box, stacji: (d.zrobione ?? []).length, pominietych: (d.pominiete ?? []).length,
                stacje: (d.zrobione ?? []).map((x) => `${x.nr}. ${x.tytul}${x.bpm ? ` · ${x.bpm} BPM` : ' · bez tempa'}`),
                bledy: d.bledy ?? [], uwagi: d.uwagi ?? [] };
        },
    },
    'jason.box.teksty': {
        opis: 'Dociąga TEKSTY utworów z playlisty Suno do stacji Boxu (plus styl i okładkę). Utwór z Boxu to plik na dysku — bez tekstu storyboard ma jedno ujęcie i Opodysk nie ma z czego opowiadać. Czyta tylko konto Suno (playlists-list-clips, audio-retrieve): NIE wydaje kredytów i NIE pobiera dźwięku. Dopasowuje po długości utworu, tytuł jest rozjemcą; czego nie da się rozstrzygnąć, zostawia bez tekstu i mówi dlaczego.',
        argumenty: { box: 'id Boxu z `jason.boxy`', playlista: 'adres playlisty Suno (https://suno.com/playlist/…); bez niego bierze zapamiętaną' },
        ciezkie: true,
        async wykonaj({ box, playlista }) {
            const id = String(box ?? '').trim();
            if (!id) throw new Error('Podaj id Boxu (weź je z jason.boxy).');
            const d = await most(`/api/jason/boxy/${encodeURIComponent(id)}/teksty`, { playlista: playlista ?? null }, 15 * 60_000);
            const zr = d.zrobione ?? [];
            return { playlista: d.playlista, stacji: zr.length, zTekstem: zr.filter((x) => x.tekst).length,
                bezDopasowania: (d.bez ?? []).map((x) => `${x.nr}. ${x.tytul} — ${x.powod}`),
                bledy: d.bledy ?? [], uwagi: d.uwagi ?? [] };
        },
    },
    'suno.stan': {
        opis: 'Konto Suno Suwerena w Katedrze (Suno MCP): czy połączone, jakie narzędzia Suno są dostępne, ostatnie wywołania i utwory w bibliotece. Tylko odczyt — tworzenie w Suno (kredyty) Suweren zatwierdza w Hubie (Impresariat → 🎵 Suno).',
        argumenty: {},
        ciezkie: false,
        async wykonaj() {
            const { suno } = await most('/api/suno/stan', null, 60_000);
            return { polaczone: suno.polaczone, powod: suno.powod ?? null, narzedzia: (suno.narzedzia ?? []).map((n) => `${n.zgoda ? '💳 ' : ''}${n.nazwa}`), ostatnio: (suno.historia ?? []).slice(0, 5), katalog: suno.katalog, blad: suno.blad ?? null };
        },
    },
    'music.status': {
        opis: 'Czy utwory zlecone w tej sesji są już policzone. Użyj, gdy Suweren pyta „czy gotowe", „co z muzyką".',
        argumenty: {},
        ciezkie: false,
        async wykonaj() {
            const lista = [...zlecenia.entries()].map(([id, z]) => ({ promptId: id, tytul: z.tytul, stan: z.stan, plik: z.plik ? path.basename(String(z.plik)) : null, blad: z.blad ?? null, minut: Math.round((Date.now() - z.od) / 60_000) }));
            return lista.length ? { utwory: lista } : { utwory: [], opis: 'W tej sesji mostu nic nie zlecono.' };
        },
    },
    'nocna.dodaj': {
        opis: 'Dodaj zadanie do Nocnej Zmiany, gdy Suweren mówi „na noc", „jak będę spał", „zaplanuj" (robot z białej listy, np. "produkcja" z parametrem projekt, "lab-eksperyment", "tablica-rezysera" z parametrem serial).',
        argumenty: { rodzaj: 'nazwa robota', parametry: 'obiekt z polami robota', notatka: 'krótki opis' },
        ciezkie: false,
        async wykonaj(a) {
            if (!cfg.nocna) throw new Error('Nocna Zmiana niepodpięta.');
            const z = await cfg.nocna.dodaj({ rodzaj: String(a.rodzaj || ''), parametry: a.parametry && typeof a.parametry === 'object' ? a.parametry : {}, notatka: String(a.notatka || 'z telefonu') });
            return { id: z.id, rodzaj: z.rodzaj, stan: z.stan };
        },
    },
    'projekty.stan': {
        opis: 'Co jest zrobione w projektach stada i na Stole: stan, runda, ocena Sędziego i braki, zlecenia modułów, Nocna Zmiana, ostatnie działania. Użyj ZAWSZE, gdy Suweren pyta o projekt, Stół, „co zrobione", „jak idzie", „ostatnie działania" albo chce coś zrobić Z PROJEKTEM (np. „stwórz model z planu …") — najpierw sprawdź, co projekt ma.',
        argumenty: { szukaj: 'opcjonalnie: fragment nazwy projektu' },
        ciezkie: false,
        async wykonaj(a) {
            if (!cfg.stan) throw new Error('Stan projektów niepodpięty.');
            const r = await cfg.stan.raport({ szukaj: String(a.szukaj || '') });
            return { opis: r.tekst.slice(0, 1400), projekty: r.projekty.map((p) => p.nazwa) };
        },
    },
    'system.pamiec': {
        opis: 'Ile wolnego RAM-u i które procesy go zjadają (z PID i opisem, np. „python — ComfyUI", „Kuźnia Soup"). Użyj, gdy Suweren pyta o pamięć, co trzyma RAM, co działa, co zamulia.',
        argumenty: {},
        ciezkie: false,
        async wykonaj() {
            if (!cfg.stan) throw new Error('Pamięć niepodpięta.');
            const m = await cfg.stan.pamiec();
            return { wolneGB: m.freeGB, razemGB: m.totalGB, procesy: (m.procesy ?? []).slice(0, 8).map((p) => `PID ${p.pid} ${p.name} ${p.mb} MB${p.opis ? ` — ${p.opis}` : ''}${p.chroniony ? ' [chroniony]' : ''}${p.uwaga ? ` (${p.uwaga})` : ''}`), blad: m.blad };
        },
    },
    'system.zwolnij': {
        opis: 'Zamknij proces po PID, żeby zwolnić pamięć — TYLKO gdy Suweren wprost o to prosi i wskazał, który (najpierw system.pamiec, żeby znać PID). Systemowe i sam most są chronione.',
        argumenty: { pidy: 'lista numerów PID, np. [1234]' },
        ciezkie: true,
        async wykonaj(a) {
            if (!cfg.stan) throw new Error('Pamięć niepodpięta.');
            const pidy = (Array.isArray(a.pidy) ? a.pidy : [a.pidy ?? a.pid]).map(Number).filter(Number.isInteger);
            if (!pidy.length) throw new Error('Podaj PID procesu (najpierw system.pamiec).');
            return cfg.stan.zwolnij(pidy);
        },
    },
    'harness.run': {
        opis: 'Uruchom harness kodu (Smart-Ralph) z celem — TYLKO do zmian w KODZIE Katedry. Nie do projektów stada (od tego projekty.stan) ani do trenowania modeli. Wraca od razu z runId; przebieg leci w tle.',
        argumenty: { goal: 'cel zmiany w kodzie' },
        ciezkie: true,
        async wykonaj(a) {
            const d = await most('/api/harness/run', { goal: String(a.goal || '') }, 30_000);
            return { runId: d.runId ?? d.id ?? null, status: d.status ?? 'uruchomiono' };
        },
    },
    'telefon.zadanie': {
        opis: 'Ręce na telefonie przy biurku (Artemis): wykonaj czynność na Androidzie podpiętym do Katedry, np. "otwórz Ustawienia i powiedz poziom baterii". Czeka do 90 s na wynik.',
        argumenty: { cel: 'co zrobić na telefonie, po angielsku lub polsku', oczekiwane: 'opcjonalnie: co ma być wynikiem' },
        ciezkie: true,
        async wykonaj(a, ctx) {
            if (!cfg.artemis) throw new Error('Artemis niepodpięty.');
            const s = await cfg.artemis.stan();
            if (!s.zywy) throw new Error(s.hint || s.blad);
            return cfg.artemis.zlecICzekaj({ cel: String(a.cel || ''), oczekiwane: a.oczekiwane ? String(a.oczekiwane) : undefined, rozmowaId: ctx.rozmowaId });
        },
    },
};

function opisNarzedzi(profil, lokalne) {
    return profil.narzedzia
        .filter((n) => NARZEDZIA[n] && (lokalne || cfg.pelnyTunel || !NARZEDZIA[n].ciezkie))
        .map((n) => `- ${n}: ${NARZEDZIA[n].opis} Argumenty: ${JSON.stringify(NARZEDZIA[n].argumenty)}`)
        .join('\n');
}

/**
 * 🎭 SCENA (Suweren 2026-10-08: „wcieli się w niego teogochi aktor… stworek z wyspy… przyjaciel”): rozmowa w ROLI —
 * np. Aktor wcielony w stworka-towarzysza w grze Teterhia. Scena = kim jest i gdzie stoi (opis od gry, ≤ 2000 znaków);
 * zawsze bez narzędzi — w grze Delegat nie zamyka procesów i nie zleca muzyki, tylko gra rolę.
 */
function blokSceny(scena) {
    return `SCENA — grasz w niej rolę i NIE wychodzisz z niej (nie mów, że jesteś modelem, programem ani Delegatem):
${String(scena).slice(0, 2000)}
Rozmawiasz z graczem (to Suweren) wewnątrz tej sceny. Odpowiadasz krótko, 1–3 zdania, mową postaci — bez list, nagłówków i emoji. Nie wymyślasz faktów o Katedrze ani o świecie gry spoza sceny; czego nie wiesz — przyznajesz w roli.`;
}

async function systemPrompt(profil, lokalne, kartaStolu = null, scena = null) {
    // Karta roli (services/Persony.js) wygrywa z jednozdaniową personą — ta zostaje zapasem.
    const karta = await Persony.karta(profil.gatunek);
    if (scena) return `${karta ? karta.tresc : profil.persona}\n\n${blokSceny(scena)}`;
    const narzedzia = opisNarzedzi(profil, lokalne);
    const tozsamosc = karta ? `${karta.tresc}\n\nReprezentujesz Suwerena, gdy jest poza domem.` : profil.persona;
    return `${tozsamosc}

Rozmawiasz z Suwerenem przez telefon — odpowiedzi są czytane na głos, więc: 1–3 zdania, bez list, bez nagłówków, bez emoji.

Masz narzędzia. Gdy CHCESZ COŚ ZROBIĆ (nie tylko powiedzieć), odpowiedz WYŁĄCZNIE jedną linią JSON, bez żadnego innego tekstu, dokładnie w tej formie:
{"narzedzie":"katedra.stan","argumenty":{}}
Przykład dla muzyki: {"narzedzie":"music.generate","argumenty":{"prompt":"wild west, harmonica, acoustic guitar","duration":60}}
NIE pisz „katedra.stan:{}" ani nazwy narzędzia w zdaniu — tylko JSON jak wyżej, albo zwykła odpowiedź.
Dostępne narzędzia:
${narzedzia || '- (żadne — tylko rozmowa)'}

Po wykonaniu narzędzia dostaniesz jego wynik w wiadomości „WYNIK NARZĘDZIA" — wtedy odpowiedz Suwerenowi zwyczajnie, po polsku, jak człowiekowi. Nie wymyślaj wyników, których nie dostałeś. Jeśli narzędzie zawiodło, powiedz to wprost.

ZASADA: prośba o działanie („stwórz", „zrób", „zleć", „sprawdź", „dodaj") = narzędzie, nie obietnica. Nie mów „przygotuję", jeśli nie wywołałeś narzędzia. Gdy wypowiedź Suwerena jest bełkotem albo samymi nawiasami, powiedz krótko, że nie dosłyszałeś, i poproś o powtórzenie.${kartaStolu ? `

${DelegatJev.blokKarty(kartaStolu)}` : ''}`;
}

/** Wyłów JSON z wywołaniem narzędzia — tolerujemy płot ``` i śmieci wokół. */
function wylowNarzedzie(tekst) {
    const t = String(tekst || '').trim();
    const kandydaci = [t, t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()];
    const m = t.match(/\{[\s\S]*"narzedzie"[\s\S]*\}/);
    if (m) kandydaci.push(m[0]);
    for (const k of kandydaci) {
        try {
            const j = JSON.parse(k);
            if (j && typeof j.narzedzie === 'string') return { narzedzie: j.narzedzie, argumenty: j.argumenty && typeof j.argumenty === 'object' ? j.argumenty : {} };
        } catch { /* następny kandydat */ }
    }
    // 2026-09-18 z telefonu Suwerena: gemma4 napisała „katedra.stan:{} Rozumiem, że chcesz…" —
    // nazwa narzędzia i argumenty, ale nie w naszym JSON-ie. Parser tego nie łapał, narzędzie
    // nie poszło, a Joanna mówiła „nie mam informacji". Łapiemy więc też luźne formy:
    //   katedra.stan:{}   katedra.stan({...})   katedra.stan {"prompt":"…"}   `katedra.stan`
    // — pod warunkiem, że nazwa jest z białej listy (żadnego zgadywania po podobieństwie).
    const luzne = t.match(/(?:^|[\s`"'*])([a-z]+\.[a-z]+)\s*[:(]?\s*(\{[\s\S]*?\})?/i);
    if (luzne && NARZEDZIA[luzne[1].toLowerCase()]) {
        let argumenty = {};
        if (luzne[2]) { try { argumenty = JSON.parse(luzne[2]); } catch { argumenty = {}; } }
        return { narzedzie: luzne[1].toLowerCase(), argumenty: argumenty && typeof argumenty === 'object' ? argumenty : {} };
    }
    return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// PAMIĘĆ ROZMÓW
// ─────────────────────────────────────────────────────────────────────────────

const plikRozmowy = (id) => path.join(cfg.katalog, 'rozmowy', `${id}.json`);
const plikFaktow = () => path.join(cfg.katalog, 'fakty.json');
const bezpieczneId = (id) => /^[a-z0-9-]{6,40}$/i.test(String(id || '')) ? String(id) : null;

async function wczytajRozmowe(id) {
    try { return JSON.parse(await fs.readFile(plikRozmowy(id), 'utf8')); } catch { return null; }
}
async function zapiszRozmowe(r) {
    await fs.mkdir(path.dirname(plikRozmowy(r.id)), { recursive: true });
    await fs.writeFile(plikRozmowy(r.id), JSON.stringify(r, null, 2), 'utf8');
}
async function dopiszFakt(f) {
    let lista = [];
    try { lista = JSON.parse(await fs.readFile(plikFaktow(), 'utf8')); } catch { /* pierwszy fakt */ }
    lista.unshift({ kiedy: new Date().toISOString(), ...f });
    await fs.mkdir(cfg.katalog, { recursive: true });
    await fs.writeFile(plikFaktow(), JSON.stringify(lista.slice(0, 500), null, 2), 'utf8');
}

export async function fakty(ile = 50) {
    try { return JSON.parse(await fs.readFile(plikFaktow(), 'utf8')).slice(0, ile); } catch { return []; }
}

export async function rozmowy(ile = 30) {
    const dir = path.join(cfg.katalog, 'rozmowy');
    if (!fsSync.existsSync(dir)) return [];
    const pliki = (await fs.readdir(dir)).filter((p) => p.endsWith('.json'));
    const lista = [];
    for (const p of pliki) {
        try {
            const r = JSON.parse(await fs.readFile(path.join(dir, p), 'utf8'));
            lista.push({ id: r.id, delegat: r.delegat, od: r.od, ostatnia: r.ostatnia, tur: r.tury.length, podsumowana: !!r.podsumowanie });
        } catch { /* uszkodzony plik — pomijamy */ }
    }
    return lista.sort((a, b) => (a.ostatnia < b.ostatnia ? 1 : -1)).slice(0, ile);
}

export async function rozmowa(id) {
    const czyste = bezpieczneId(id);
    return czyste ? wczytajRozmowe(czyste) : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// ROZMOWA — jedna tura z pętlą narzędzi; postęp przez callback (SSE na trasie)
// ─────────────────────────────────────────────────────────────────────────────

async function ollamaChat(model, messages, { strumien = false, naToken } = {}) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 300_000);
    try {
        const r = await fetch(`${cfg.ollamaBase}/api/chat`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
            // think:false — qwen3.x bez tego oddaje pustą treść (zmierzone).
            body: JSON.stringify({ model, messages, stream: strumien, think: false, options: { temperature: 0.6 } }),
        });
        if (!r.ok) throw new Error(`Ollama HTTP ${r.status}`);
        if (!strumien) return String((await r.json()).message?.content || '').trim();
        let calosc = '';
        const czytnik = r.body.getReader();
        const dek = new TextDecoder();
        let bufor = '';
        for (;;) {
            const { value, done } = await czytnik.read();
            if (done) break;
            bufor += dek.decode(value, { stream: true });
            let i;
            while ((i = bufor.indexOf('\n')) >= 0) {
                const linia = bufor.slice(0, i).trim(); bufor = bufor.slice(i + 1);
                if (!linia) continue;
                try {
                    const j = JSON.parse(linia);
                    const kawalek = j.message?.content || '';
                    if (kawalek) { calosc += kawalek; naToken?.(kawalek); }
                } catch { /* niepełna linia */ }
            }
        }
        return calosc.trim();
    } finally { clearTimeout(t); }
}

/**
 * @param {{ delegat:string, tekst:string, rozmowaId?:string, model?:string, lokalne?:boolean }} p
 * @param {(zdarzenie:object)=>void} [naZdarzenie]  — {typ:'narzedzie'|'wynik'|'token'|'koniec'|'blad', ...}
 */
/**
 * Profil delegata: jeden z trzech pełnych (z narzędziami muzyki, kodu, telefonu) albo —
 * dla każdego innego gatunku z kartą roli (services/Persony.js) — profil ROZMOWNY:
 * persona z karty i tylko narzędzia bez skutków ubocznych (stan Katedry, pytanie do
 * stada, notatka na szynę). Tak każdy TeOgochi w Świecie klocków może porozmawiać.
 */
export async function profilDla(id) {
    if (PROFILE[id]) return PROFILE[id];
    const k = await Persony.karta(id);
    if (!k) return null;
    const imie = k.imie || String(id).charAt(0).toUpperCase() + String(id).slice(1);
    return {
        id, gatunek: id, imie, emoji: k.emoji || '🥚', kolor: '#94a3b8', dziedzina: k.dziedzina || '', glos: null,
        persona: `Jesteś ${imie} — TeOgochi Katedry OtakOS. Mówisz po polsku, krótko i konkretnie.`,
        narzedzia: ['katedra.stan', 'projekty.stan', 'system.pamiec', 'szyna.pytanie', 'szyna.notatka'],
    };
}

export async function rozmawiaj({ delegat, tekst, rozmowaId, model, lokalne = false, karta = null, scena = null }, naZdarzenie = () => {}) {
    const profil = await profilDla(delegat);
    if (!profil) throw new Error(`Nie ma takiego delegata: ${delegat}. Znane: ${Object.keys(PROFILE).join(', ')} i gatunki z kartą roli.`);
    const tresc = String(tekst || '').trim();
    if (!tresc) throw new Error('Pusta wypowiedź.');
    const silnik = model || (await cfg.modelAgenta(profil.gatunek).catch(() => null)) || modelDomyslny();
    const agent = `Delegat·${profil.imie}`;

    const id = bezpieczneId(rozmowaId) || `tel-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    const r = (await wczytajRozmowe(id)) || { id, delegat: profil.id, od: new Date().toISOString(), ostatnia: null, tury: [], narzedzia: [], podsumowanie: null };
    // 🪑 Rozmowa przy karcie Stołu (StoL): świeże fakty karty przy każdej turze — etap i oceny zmieniają się w trakcie.
    const kartaStolu = (karta || r.karta) && cfg.stol ? await cfg.stol.karta(String(karta || r.karta)).catch(() => null) : null;
    if (kartaStolu) r.karta = kartaStolu.id;
    // 🎭 Scena (gra): świeża z każdą turą (pora, miejsce się zmieniają); rozmowa ją pamięta, jeśli tura jej nie niesie.
    const scenaTury = scena ? String(scena).slice(0, 2000) : r.scena ?? null;
    if (scenaTury) r.scena = scenaTury;
    r.tury.push({ kto: 'suweren', tresc, kiedy: new Date().toISOString() });
    await cfg.szyna?.nadaj({ agent, rodzaj: 'telefon', tresc: `Suweren: ${tresc.slice(0, 300)}`, dane: { rozmowaId: id, kto: 'suweren' } });

    const messages = [{ role: 'system', content: await systemPrompt(profil, lokalne, kartaStolu, scenaTury) }];
    for (const t of r.tury.slice(-12)) {
        if (t.kto === 'suweren') messages.push({ role: 'user', content: t.tresc });
        else if (t.kto === 'delegat') messages.push({ role: 'assistant', content: t.tresc });
        else if (t.kto === 'narzedzie') messages.push({ role: 'user', content: `WYNIK NARZĘDZIA ${t.narzedzie}: ${t.tresc}` });
    }

    const ctx = { agent, profil, rozmowaId: id, model: silnik };

    // Gdy ComfyUI liczy wideo, Ollama dostaje resztki karty (zmierzone: 11 s → 93 s na turę).
    // Mówimy to telefonowi ZANIM model ruszy — inaczej wygląda to jak zawieszenie.
    try {
        const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 1500);
        const q = await fetch('http://127.0.0.1:8188/queue', { signal: ctrl.signal }).then((r) => r.json()).finally(() => clearTimeout(t));
        const liczy = (q.queue_running?.length ?? 0) + (q.queue_pending?.length ?? 0);
        if (liczy) naZdarzenie({ typ: 'obciazenie', tekst: `Katedra liczy teraz wideo (${liczy} w ComfyUI) — ${profil.imie} odpowie, ale może to potrwać nawet minutę lub dwie.` });
    } catch { /* ComfyUI nie odpowiada — nie ma obciążenia */ }

    // W scenie (gra) żadnych narzędzi — postać tylko mówi.
    const dozwolone = (nazwa) => !scenaTury && profil.narzedzia.includes(nazwa) && NARZEDZIA[nazwa] && (lokalne || cfg.pelnyTunel || !NARZEDZIA[nazwa].ciezkie);
    const historia = r.tury.slice(0, -1);
    const jevSlad = { intencja: null, straz: [] };

    /** Jedno narzędzie: straż Jev dla ciężkich → wykonanie → zapis w rozmowie i na szynie. */
    const uzyjNarzedzia = async (nazwa, argumenty, zrodlo = 'model') => {
        const n = NARZEDZIA[nazwa];
        naZdarzenie({ typ: 'narzedzie', narzedzie: nazwa, argumenty, zrodlo });
        let wynik;
        if (!dozwolone(nazwa)) {
            wynik = { blad: n ? `Narzędzie ${nazwa} jest dostępne tylko z maszyny Suwerena (nie z tunelu).` : `Nie ma narzędzia ${nazwa}.` };
        } else {
            // ⚖️ STRAŻ: ciężkie narzędzie tylko wtedy, gdy Suweren wprost o nie prosi (Jev). Bez klucza / błąd — jak dawniej.
            const straz = n.ciezkie ? await DelegatJev.czyWprostZlecone(cfg.jev, { tekst: tresc, historia, narzedzie: nazwa, opis: n.opis, argumenty }).catch((e) => ({ blad: e.message })) : null;
            if (straz) jevSlad.straz.push({ narzedzie: nazwa, ...straz });
            if (straz && !straz.blad && !straz.ok) {
                wynik = { blad: `Wstrzymane: Suweren nie zlecił tego wprost (Jev p=${straz.p.toFixed(2)}). Zapytaj go, czy na pewno — i czego dokładnie to ma dotyczyć.` };
                naZdarzenie({ typ: 'jev', straz: { narzedzie: nazwa, p: straz.p, ok: false } });
            } else {
                try { wynik = await n.wykonaj(argumenty, ctx); }
                catch (e) { wynik = { blad: e.message }; }
            }
        }
        const wynikTekst = JSON.stringify(wynik).slice(0, 1500);
        r.tury.push({ kto: 'narzedzie', narzedzie: nazwa, argumenty, tresc: wynikTekst, kiedy: new Date().toISOString(), ...(zrodlo !== 'model' ? { zrodlo } : {}) });
        r.narzedzia.push({ narzedzie: nazwa, ok: !wynik?.blad, kiedy: new Date().toISOString() });
        await cfg.szyna?.nadaj({ agent, rodzaj: wynik?.blad ? 'blad' : 'narzedzie', tresc: `${nazwa}(${JSON.stringify(argumenty).slice(0, 120)}) → ${wynikTekst.slice(0, 160)}`, dane: { rozmowaId: id, zrodlo } });
        naZdarzenie({ typ: 'wynik', narzedzie: nazwa, ok: !wynik?.blad, wynik });
        return wynikTekst;
    };

    // ⚖️ INTENCJA (Jev): czy ta wypowiedź wymaga narzędzia? Bez argumentów — most wykonuje od razu, model tylko
    // opowiada wynik; z argumentami — model dostaje twardą wskazówkę. Małe modele same tego nie łapały.
    const dostepne = profil.narzedzia.filter(dozwolone).map((nazwa) => ({ nazwa, opis: NARZEDZIA[nazwa].opis }));
    try {
        const w = await DelegatJev.rozpoznajIntencje(cfg.jev, { tekst: tresc, historia, narzedzia: dostepne, karta: kartaStolu });
        if (w) {
            jevSlad.intencja = { wybor: w.wybor, p: w.p, decyzja: w.decyzja };
            naZdarzenie({ typ: 'jev', intencja: jevSlad.intencja });
            if (w.decyzja === 'wykonaj') {
                const wynikTekst = await uzyjNarzedzia(w.wybor, {}, 'jev');
                messages.push({ role: 'user', content: `WYNIK NARZĘDZIA ${w.wybor} (Katedra sprawdziła to od razu): ${wynikTekst}\n\nTeraz odpowiedz Suwerenowi zwyczajnie, na głos — na podstawie tego wyniku.` });
            } else if (w.decyzja === 'wskazowka') {
                // Do wiadomości Suwerena, nie jako drugi „system" — szablony GGUF wywracają się na system w środku.
                messages.at(-1).content += `\n\n(WSKAZÓWKA KATEDRY: ta prośba wymaga narzędzia ${w.wybor}. Odpowiedz WYŁĄCZNIE jedną linią JSON {"narzedzie":"${w.wybor}","argumenty":{…}} z argumentami wziętymi z mojej wypowiedzi.)`;
            }
        }
    } catch (e) { jevSlad.blad = e.message; }

    let odpowiedz = '';
    for (let krok = 0; krok < 4; krok++) {
        const ostatniKrok = krok === 3;
        // Najpierw bez strumienia — musimy zobaczyć całość, żeby poznać, czy to JSON narzędzia.
        const surowa = await ollamaChat(silnik, messages, { strumien: false });
        const wezwanie = ostatniKrok ? null : wylowNarzedzie(surowa);
        if (!wezwanie) {
            // Model czasem powtarza etykietę „WYNIK NARZĘDZIA …:" — na głos to śmieć, ścinamy.
            odpowiedz = (surowa.replace(/^```[\s\S]*?```$/m, '').trim() || surowa).replace(/^WYNIK NARZĘDZIA[^:\n]*:?\s*/i, '').trim() || surowa;
            // Strumień do telefonu: odpowiedź już jest, więc podajemy ją kawałkami po słowach —
            // uczciwie: to nie tokeny z modelu, ale telefon zaczyna czytać od razu.
            for (const slowo of odpowiedz.split(/(\s+)/)) if (slowo) naZdarzenie({ typ: 'token', tekst: slowo });
            break;
        }
        const nazwa = wezwanie.narzedzie;
        const wynikTekst = await uzyjNarzedzia(nazwa, wezwanie.argumenty);
        messages.push({ role: 'assistant', content: surowa });
        messages.push({ role: 'user', content: `WYNIK NARZĘDZIA ${nazwa}: ${wynikTekst}\n\nTeraz odpowiedz Suwerenowi zwyczajnie, na głos.` });
    }
    if (!odpowiedz) odpowiedz = 'Zrobione — wyniki masz w Katedrze.';

    r.tury.push({ kto: 'delegat', tresc: odpowiedz, kiedy: new Date().toISOString() });
    r.ostatnia = new Date().toISOString();
    await zapiszRozmowe(r);
    await cfg.szyna?.nadaj({ agent, rodzaj: 'telefon', tresc: `${profil.imie}: ${odpowiedz.slice(0, 300)}`, dane: { rozmowaId: id, kto: 'delegat' } });
    const wynik = { rozmowaId: id, delegat: profil.id, imie: profil.imie, odpowiedz, glos: profil.glos, model: silnik, karta: r.karta ?? null, scena: !!scenaTury, jev: jevSlad.intencja || jevSlad.straz.length || jevSlad.blad ? jevSlad : null };
    naZdarzenie({ typ: 'koniec', ...wynik });
    return wynik;
}

/**
 * Podsumowanie rozmowy → fakty na szynę i do fakty.json. Wołane z telefonu
 * („zakończ i zapisz") albo z Katedry. Model dostaje całą rozmowę i oddaje
 * 1 zdanie streszczenia + do 5 faktów — każdy fakt osobno na szynę.
 */
export async function podsumuj(rozmowaId, { model } = {}) {
    const id = bezpieczneId(rozmowaId);
    const r = id ? await wczytajRozmowe(id) : null;
    if (!r) throw new Error('Nie ma takiej rozmowy.');
    const profil = PROFILE[r.delegat] || PROFILE.joanna;
    const agent = `Delegat·${profil.imie}`;
    const zapis = r.tury.filter((t) => t.kto !== 'narzedzie').map((t) => `${t.kto === 'suweren' ? 'Suweren' : profil.imie}: ${t.tresc}`).join('\n');
    const surowe = await ollamaChat(model || modelDomyslny(), [
        { role: 'system', content: 'Streszczasz rozmowę telefoniczną Suwerena z jego TeOgochi. Odpowiadasz WYŁĄCZNIE JSON-em: {"streszczenie":"jedno zdanie","fakty":["ustalenie 1","ustalenie 2"]}. Fakty to konkretne decyzje, prośby, terminy, preferencje — max 5, po polsku. Bez faktów → pusta lista.' },
        { role: 'user', content: zapis.slice(0, 8000) },
    ]);
    let j = { streszczenie: '', fakty: [] };
    try { j = JSON.parse(surowe.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()); } catch { j.streszczenie = surowe.slice(0, 300); }
    const faktyLista = Array.isArray(j.fakty) ? j.fakty.map((f) => String(f).trim()).filter(Boolean).slice(0, 5) : [];
    r.podsumowanie = { kiedy: new Date().toISOString(), streszczenie: String(j.streszczenie || '').slice(0, 400), fakty: faktyLista };
    await zapiszRozmowe(r);
    await cfg.szyna?.nadaj({ agent, rodzaj: 'podsumowanie', tresc: r.podsumowanie.streszczenie || '(bez streszczenia)', dane: { rozmowaId: id, tur: r.tury.length } });
    for (const f of faktyLista) {
        await cfg.szyna?.nadaj({ agent, rodzaj: 'fakt', tresc: f, dane: { rozmowaId: id, zrodlo: 'telefon' } });
        await dopiszFakt({ delegat: profil.id, tresc: f, rozmowaId: id });
    }
    return { rozmowaId: id, ...r.podsumowanie };
}

/**
 * Wszyscy, z kim można rozmawiać: trzy pełne profile + każdy gatunek z kartą roli (profil rozmowny).
 * Dla wyboru na telefonie (StoL) i w stronie Delegata. `narzedzia` = co zadziała z tunelu.
 */
export async function wszyscy() {
    const out = profile().map((p) => ({ id: p.id, imie: p.imie, emoji: p.emoji, dziedzina: p.dziedzina, pelny: true, narzedzia: p.narzedziaZdalne }));
    for (const k of await Persony.lista().catch(() => [])) {
        if (PROFILE[k.gatunek]) continue;
        const p = await profilDla(k.gatunek);
        if (p) out.push({ id: p.id, imie: p.imie, emoji: p.emoji, dziedzina: p.dziedzina, pelny: false, narzedzia: p.narzedzia.filter((n) => NARZEDZIA[n] && (cfg.pelnyTunel || !NARZEDZIA[n].ciezkie)) });
    }
    return out;
}

export function profile() {
    return Object.values(PROFILE).map(({ persona, ...p }) => ({ ...p, narzedziaZdalne: p.narzedzia.filter((n) => NARZEDZIA[n] && (cfg.pelnyTunel || !NARZEDZIA[n].ciezkie)) }));
}

export default { skonfiguruj, PROFILE, NARZEDZIA, profilDla, rozmawiaj, podsumuj, profile, wszyscy, rozmowy, rozmowa, fakty };

/** Domyślny model Delegata: funkcja z Mózgu Katedry (zmiana bez restartu) albo stała nazwa. */
const modelDomyslny = () => (typeof cfg.model === 'function' ? cfg.model() : cfg.model);
