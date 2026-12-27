/**
 * ☁️ Modele chmury i klucze dla mostu — Suweren 2026-10-06: „mam włączony na Hubie cloud, a w games nie widzi kluczy,
 * choć w skarbcu w Hubie są… i są wpisane nieaktualne modele”.
 *
 * Dwie przyczyny:
 *  1. Kibel Huba trzyma klucze TYLKO w przeglądarce (localStorage) — most ich nie widzi. Most czyta
 *     `_OtakOs_Wymiar/kibel_<dostawca>.txt` (ten katalog jest w .gitignore). Udostępnienie = świadomy krok
 *     Suwerena w Kiblu („🔗 Udostępnij mostowi”), cofnięcie kasuje plik. Domyślnie nic nie wychodzi z przeglądarki.
 *  2. Nazwy modeli były wpisane na sztywno (claude-sonnet-5, gemini-2.5-flash). Teraz lista z API dostawcy
 *     (Anthropic GET /v1/models, Gemini GET v1beta/models) — z kluczem, schowek 10 min; bez klucza/sieci = zapas.
 */
import fs from 'fs/promises';
import path from 'path';

export const DOSTAWCY = {
    anthropic: { plik: 'kibel_anthropic.txt', wzor: /^sk-ant-[A-Za-z0-9_-]{20,}$/, nazwa: 'Anthropic (Claude)' },
    gemini: { plik: 'kibel_gemini.txt', wzor: /^(AIza[A-Za-z0-9_-]{30,}|AQ\.[A-Za-z0-9_-]{30,})$/, nazwa: 'Google (Gemini)' },
    // ⚖️ TypeSafe / Jev (2026-10-08) — nie czat: sędzia semantyczny (noul/choice/score), services/Jev.js.
    typesafe: { plik: 'kibel_typesafe.txt', wzor: /^apikey_[A-Za-z0-9_]{40,}$/, nazwa: 'TypeSafe (Jev)' },
    // ☁️🗿 Meshy (2026-10-09) — dopracowanie brył w chmurze (retekstura, remesh), services/ChmuraBryl.js.
    meshy: { plik: 'kibel_meshy.txt', wzor: /^msy_[A-Za-z0-9_-]{16,}$/, nazwa: 'Meshy (bryły 3D)' },
};

// ═══════════════════════════════════════════════════════════════════════════
//  ⚗️ RODZINA PIERWIASTKÓW — Gemini 4 (Google, od grudnia 2026)
// ═══════════════════════════════════════════════════════════════════════════
//
// Google przestało nazywać modele „pro/flash/lite" i przeszło na PIERWIASTKI
// (mail „MODEL DEPRECATION" z 2026-12-02 + quickstart AI Studio).
// To wywróciło KAŻDĄ heurystykę w Katedrze, która zgadywała klasę modelu po
// słowie w nazwie — bo w „gemini-4-neon" nie ma ani „flash", ani „pro".
// Dlatego klasa jest tu WYPISANA, a nie wnioskowana z napisu.

/** Szybki i tani na co dzień (mail: „faster responses and lower token spend"). */
export const GEMINI_LEKKI = 'gemini-4-neon';
/** Cięższy; mail: „can spend more tokens per turn on complex tasks". */
export const GEMINI_CIEZKI = 'gemini-4-carbon';
/**
 * Wygaszane. `gemini-4-argon` od 15.12.2026 przestaje być osobnym modelem,
 * a żądania Google przekieruje na carbon — więc nic nie pada, ale nie ma
 * powodu, żeby Katedra sama go wybierała.
 */
export const GEMINI_WYCOFANE = Object.freeze(['gemini-4-argon']);

/**
 * Klasa modelu Gemini: 1 = lekki, 0 = ciężki, 2 = nieznany.
 * ⚠️ `gemini-4-hydrogen` jest na koncie Suwerena, ale mail o nim milczy —
 * dlatego „nieznany", nie zgadnięty.
 */
export function klasaGemini(id) {
    const n = String(id || '').toLowerCase();
    if (n.includes('neon')) return 1;
    if (n.includes('carbon') || n.includes('argon')) return 0;
    return 2;
}

/**
 * Zapas, gdy nie da się zapytać API (brak klucza, brak sieci). Pierwszy = polecany do kodu.
 *
 * ⚠️ TA LISTA KŁAMIE NAJGROŹNIEJ ZE WSZYSTKICH. Wygląda identycznie jak lista
 * z konta, więc przy nieważnym kluczu Katedra pokazuje ją jako prawdę i nikt
 * nie widzi, że pracuje na atrapie (tak było 2026-12-02: Gemini miał 401,
 * a rozwijana spokojnie serwowała wycofane `gemini-2.5-*`).
 * Dlatego nazwy TUTAJ sprawdzamy na koncie, a nie dopisujemy z pamięci.
 * Sprawdzone 2026-12-03 na koncie Suwerena (`GET /api/modele/chmura`).
 */
export const ZAPAS = {
    anthropic: [
        { model: 'claude-sonnet-5-5', nazwa: 'Claude Sonnet 5.5' },
        { model: 'claude-opus-5-5', nazwa: 'Claude Opus 5.5' },
        // Było tu `claude-haiku-4-5` — konto Suwerena go NIE MA (jest 5.5).
        { model: 'claude-haiku-5-5', nazwa: 'Claude Haiku 5.5' },
        { model: 'claude-fable-5-2', nazwa: 'Claude Fable 5.2' },
    ],
    gemini: [
        { model: GEMINI_LEKKI, nazwa: 'Gemini 4 Neon' },
        { model: GEMINI_CIEZKI, nazwa: 'Gemini 4 Carbon' },
    ],
};

const koncowka = (k) => (k ? `…${String(k).slice(-4)}` : null);

/** Klucze Kibla udostępnione mostowi (pliki w katalogu Wymiaru). */
export function utworzKluczeMostu({ katalog, efektywny = {} }) {
    const sciezka = (d) => path.join(katalog, DOSTAWCY[d].plik);
    const sprawdzDostawce = (d) => { if (!DOSTAWCY[d]) throw new Error(`Nieznany dostawca „${d}” (anthropic | gemini).`); };
    return {
        /** Stan bez kluczy: czy plik mostu jest, czy most w ogóle ma klucz (env/.key/plik) — tylko końcówka. */
        async stan() {
            const wynik = {};
            for (const d of Object.keys(DOSTAWCY)) {
                let zPliku = null;
                try { zPliku = (await fs.readFile(sciezka(d), 'utf8')).trim().match(/\S+/)?.[0] ?? null; } catch { /* brak */ }
                const ma = await efektywny[d]?.().catch(() => null) ?? null;
                wynik[d] = { nazwa: DOSTAWCY[d].nazwa, udostepniony: !!zPliku, koncowka: koncowka(ma), zrodlo: !ma ? null : (zPliku && ma === zPliku ? 'kibel' : 'inne') };
            }
            return wynik;
        },
        async ustaw(dostawca, klucz) {
            sprawdzDostawce(dostawca);
            const k = String(klucz ?? '').trim();
            if (!DOSTAWCY[dostawca].wzor.test(k)) throw new Error(`To nie wygląda na klucz ${DOSTAWCY[dostawca].nazwa}.`);
            await fs.mkdir(katalog, { recursive: true });
            await fs.writeFile(sciezka(dostawca), k + '\n', { encoding: 'utf8', mode: 0o600 });
            return { dostawca, koncowka: koncowka(k) };
        },
        async usun(dostawca) {
            sprawdzDostawce(dostawca);
            try { await fs.unlink(sciezka(dostawca)); return { usunieto: true }; } catch { return { usunieto: false }; }
        },
    };
}

// ── Listy modeli ──

/** Claude z /v1/models: API zwraca od najnowszych; bierzemy pierwsze `ile`. */
export function wybierzClaude(dane, ile = 4) {
    const lista = (dane?.data || []).filter((m) => /^claude-/.test(m?.id || ''));
    return lista.slice(0, ile).map((m) => ({ model: m.id, nazwa: m.display_name || m.id }));
}

const WYKLUCZ_GEMINI = /embed|image|imagen|tts|audio|live|aqa|learnlm|robotics|computer-use|veo|native|gemma/i;
/**
 * Gemini z v1beta/models: tylko generateContent i tekst; najnowsza wersja,
 * ciężki → lekki, stabilne przed preview, a na końcu WYGASZANE.
 *
 * ⚠️ Dawniej klasa szła ze słowa w nazwie (`flash`/`pro`/`lite`). Od rodziny
 * PIERWIASTKÓW to przestało działać — „gemini-4-neon" nie ma żadnego z tych
 * słów i wszystkie modele lądowały w jednym worku. Teraz klasa pochodzi
 * z `klasaGemini`, a stare słowa zostają dla rodzin sprzed Gemini 4.
 */
export function wybierzGemini(dane, ile = 4) {
    const wersja = (id) => Number(id.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0);
    const klasa = (id) => (
        klasaGemini(id) !== 2 ? klasaGemini(id)
            : /flash-lite/.test(id) ? 2 : /flash/.test(id) ? 1 : /pro/.test(id) ? 0 : 3
    );
    // Wygaszany model nigdy nie ma być pierwszy na liście — Katedra proponuje
    // go dopiero, gdy nie ma nic innego.
    const wygasa = (id) => (GEMINI_WYCOFANE.includes(id) ? 1 : 0);
    const niestabilny = (id) => (/preview|exp|latest|\d{2}-\d{2}/.test(id) ? 1 : 0);
    const lista = (dane?.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => ({ model: String(m.name || '').replace(/^models\//, ''), nazwa: m.displayName || '' }))
        .filter((m) => /^gemini-/.test(m.model) && !WYKLUCZ_GEMINI.test(m.model));
    lista.sort((a, b) => wygasa(a.model) - wygasa(b.model) || wersja(b.model) - wersja(a.model) || niestabilny(a.model) - niestabilny(b.model) || klasa(a.model) - klasa(b.model) || a.model.localeCompare(b.model));
    return lista.slice(0, ile).map((m) => ({ model: m.model, nazwa: m.nazwa || m.model }));
}

/** Pobieranie list (z kluczem) ze schowkiem; błąd = zapas i powód. */
export function utworzListyModeli({ fetch: f = globalThis.fetch, ttlMs = 10 * 60_000, teraz = () => Date.now() } = {}) {
    const schowek = new Map();
    const zapytaj = {
        anthropic: (k) => f('https://api.anthropic.com/v1/models?limit=50', { headers: { 'x-api-key': k, 'anthropic-version': '2023-06-01' } }),
        gemini: (k) => f('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': k } }),
    };
    const wybierz = { anthropic: wybierzClaude, gemini: wybierzGemini };
    return async function modele(dostawca, klucz) {
        if (!klucz) return { modele: ZAPAS[dostawca], zApi: false, blad: null };
        const id = `${dostawca}:${klucz.slice(-6)}`;
        const s = schowek.get(id);
        if (s && teraz() - s.czas < ttlMs) return s.wynik;
        let wynik;
        try {
            const r = await zapytaj[dostawca](klucz);
            const d = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(`HTTP ${r.status}${d?.error?.message ? `: ${d.error.message}` : ''}`);
            const m = wybierz[dostawca](d);
            wynik = m.length ? { modele: m, zApi: true, blad: null } : { modele: ZAPAS[dostawca], zApi: false, blad: 'API nie zwróciło modeli do pisania' };
        } catch (e) {
            wynik = { modele: ZAPAS[dostawca], zApi: false, blad: e.message };
        }
        schowek.set(id, { czas: teraz(), wynik });
        return wynik;
    };
}

export default { DOSTAWCY, ZAPAS, utworzKluczeMostu, wybierzClaude, wybierzGemini, utworzListyModeli };
