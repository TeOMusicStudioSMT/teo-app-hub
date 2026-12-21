/**
 * 🆓 DARMOWA PULA KATEDRY (Suweren 2026-12-21: „darmowa pula API jako opcja zasilania dla kluczowych modułów
 * Katedry… szybkie darmowe do rozmów na żywo, a wolniejsze (Kilo bez klucza) do zadań w tle”).
 *
 * Tryb Katedry z dostawcą `darmowe` oddaje tu każde wywołanie Ollamy (czat, Stół Narad, Impresariat, stado…).
 * Pula nie ma własnych kluczy ani adresów — woła `SilnikiTowarzysza.pisz` (klucze ze Skarbca, tokeny liczone
 * przez most pod `katedra-zywo` / `katedra-tlo` → `GET /api/towarzysz/zuzycie?mecz=`).
 *
 *   • NA ŻYWO (domyślnie): Groq → OpenRouter :free → Gemini Flash → Kilo — szybkie odpowiedzi do rozmowy;
 *   • W TLE (Nocna Zmiana): Kilo → OpenRouter :free → Groq — wolniej, ale bez klucza i bez pośpiechu.
 *
 * „W tle” niesie AsyncLocalStorage: `wTle(fn)` oznacza robotę (Nocna Zmiana), a `zainstalujZnacznikTla`
 * dokleja nagłówek do wywołań mostu przez HTTP z tej roboty, więc trasa po drugiej stronie też liczy się w tle
 * (`posrednikTla` w moście). Silnik bez klucza jest pomijany; padł = następny; wszystkie padły = błąd
 * (Tryb Katedry wraca wtedy do lokalnej Ollamy, jak przy Claude/Gemini).
 */
import { AsyncLocalStorage } from 'node:async_hooks';

const tlo = new AsyncLocalStorage();
export const NAGLOWEK_TLA = 'x-katedra-tlo';
/** Uruchom robotę „w tle” — każde wywołanie modelu w niej idzie kolejką tła. */
export const wTle = (fn) => tlo.run(true, fn);
export const czyWTle = () => tlo.getStore() === true;

export const KOLEJKI = {
    zywo: ['groq', 'openrouter', 'gemini', 'kilo'],
    tlo: ['kilo', 'openrouter', 'groq'],
};
/** Gemini w puli = tylko Flash (szybki i tani/darmowy próg), nie najmocniejszy model konta. */
const FLASH = /flash(?!.*lite)/;

/**
 * @param {{ silniki: { stan:()=>Promise<Record<string,{ma:boolean}>>, modele:(s:string)=>Promise<{modele:string[]}>, pisz:(o:object)=>Promise<{tekst:string, model:string, zuzycie:object}> }, kolejki?: typeof KOLEJKI, teraz?: ()=>number }} cfg
 */
export function utworzDarmowaPule({ silniki, kolejki = KOLEJKI, teraz = () => Date.now() }) {
    let stanSchowek = { do: 0, st: null };
    async function stanSilnikow() {
        if (stanSchowek.st && stanSchowek.do > teraz()) return stanSchowek.st;
        const st = await silniki.stan().catch(() => ({}));
        stanSchowek = { do: teraz() + 60_000, st };
        return st;
    }
    /** Silniki tej kolejki, które mają klucz (Kilo nie potrzebuje). */
    async function kolejka(tryb) {
        const st = await stanSilnikow();
        return (kolejki[tryb] ?? kolejki.zywo).filter((s) => st[s]?.ma);
    }
    async function modelDla(s) {
        if (s !== 'gemini') return '';
        const l = await silniki.modele('gemini').catch(() => ({ modele: [] }));
        return l.modele.find((m) => FLASH.test(m)) ?? '';
    }

    /** Jedno zapytanie przez pulę. `tryb` domyślnie z kontekstu (w tle / na żywo). */
    async function pisz({ system = '', wiadomosci = [], json = false, tryb = czyWTle() ? 'tlo' : 'zywo' } = {}) {
        const lista = await kolejka(tryb);
        if (!lista.length) throw new Error('Darmowa pula: żaden silnik nie ma klucza (Kilo też nie odpowiada) — Skarbiec 0.00G.');
        const bledy = [];
        for (const s of lista) {
            try {
                const w = await silniki.pisz({ silnik: s, model: await modelDla(s), system, wiadomosci, json, mecz: `katedra-${tryb}` });
                return { ...w, silnik: s, tryb };
            } catch (e) { bledy.push(`${s}: ${String(e.message).slice(0, 120)}`); }
        }
        throw new Error(`Darmowa pula (${tryb}): wszystkie silniki padły — ${bledy.join(' · ')}`);
    }

    async function stan() {
        return { zywo: await kolejka('zywo'), tlo: await kolejka('tlo') };
    }
    return { pisz, stan, kolejka };
}

/**
 * Wywołania mostu do samego siebie z roboty w tle niosą nagłówek tła (trasa po drugiej stronie też liczy w tle).
 * Owija bieżący globalny fetch — instalować PO Trybie Katedry.
 */
export function zainstalujZnacznikTla(port) {
    const wewnetrzny = globalThis.fetch;
    const swoje = [`http://127.0.0.1:${port}/`, `http://localhost:${port}/`];
    globalThis.fetch = (url, init) => {
        const adres = String(url instanceof Request ? url.url : url);
        if (!czyWTle() || !swoje.some((b) => adres.startsWith(b))) return wewnetrzny(url, init);
        const naglowki = new Headers(init?.headers ?? (url instanceof Request ? url.headers : undefined));
        naglowki.set(NAGLOWEK_TLA, '1');
        return wewnetrzny(url, { ...init, headers: naglowki });
    };
    return wewnetrzny;
}

/** Pośrednik Expressa: zapytanie z nagłówkiem tła z tej maszyny = cała trasa liczy się w tle. */
export function posrednikTla(req, _res, next) {
    const lokalny = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket?.remoteAddress ?? '');
    if (lokalny && req.get?.(NAGLOWEK_TLA) === '1') return wTle(() => next());
    return next();
}

export default { utworzDarmowaPule, wTle, czyWTle, zainstalujZnacznikTla, posrednikTla, KOLEJKI, NAGLOWEK_TLA };
