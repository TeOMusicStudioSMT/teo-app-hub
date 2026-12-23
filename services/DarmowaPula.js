/**
 * 🆓 DARMOWA PULA KATEDRY (Suweren 2026-12-21: „darmowa pula API jako opcja zasilania dla kluczowych modułów
 * Katedry… szybkie darmowe do rozmów na żywo, a wolniejsze (Kilo bez klucza) do zadań w tle”).
 *
 * Tryb Katedry z dostawcą `darmowe` oddaje tu każde wywołanie Ollamy (czat, Stół Narad, Impresariat, stado…).
 * Pula nie ma własnych kluczy ani adresów — woła `SilnikiTowarzysza.pisz` (klucze ze Skarbca, tokeny liczone
 * przez most pod `katedra-zywo` / `katedra-tlo` → `GET /api/towarzysz/zuzycie?mecz=`).
 *
 *   • NA ŻYWO (domyślnie): NVIDIA NIM (profil szybki) → Groq → OpenRouter :free → Gemini Flash → Kilo;
 *   • W TLE (Nocna Zmiana, Stado): NVIDIA NIM (profil ciężki) → Groq → OpenRouter :free → Gemini Flash → Kilo.
 *
 * 🔁 Samoprzełączanie (2026-12-21, NVIDIA NIM na czele): 429 / limit 40 na minutę / brak odpowiedzi / awaria
 * dostawcy = zapytanie idzie do następnego silnika, a padnięty dostaje krótką przerwę (`PRZERWY`, przy 429
 * tyle, ile mówi Retry-After), żeby kolejne zapytania nie czekały na niego od nowa. Zły klucz = przerwa
 * 10 min. Każde przejęcie trafia do konsoli mostu („groq przejął pałeczkę po nvidia (429)”) i do
 * `dziennik` w `GET /api/tryb/darmowa-pula`. Robota w tle zostawia `REZERWA_ZYWO` miejsc z limitu NVIDIA
 * rozmowom na żywo — Nocna Zmiana nie zablokuje Suwerenowi czatu.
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
    zywo: ['nvidia', 'groq', 'openrouter', 'gemini', 'kilo'],
    tlo: ['nvidia', 'groq', 'openrouter', 'gemini', 'kilo'],
};
/** Profil modelu dostawcy dla trybu (SilnikiTowarzysza.PROFILE_MODELI). */
export const PROFIL_TRYBU = { zywo: 'szybki', tlo: 'ciezki' };
/** Ile zapytań z minutowego limitu (NVIDIA 40/min) robota w tle zostawia rozmowom na żywo. */
export const REZERWA_ZYWO = 10;
/** Limit czasu jednego zapytania: rozmowa nie czeka 2 minut na milczącego dostawcę, tło może. */
export const LIMIT_CZASU = { zywo: 45_000, tlo: 180_000 };
/** Przerwa dla silnika po rodzaju błędu (ms); `limit` bierze Retry-After, gdy dostawca go podał. */
export const PRZERWY = { limit: 60_000, klucz: 10 * 60_000, timeout: 30_000, awaria: 30_000 };
/** Gemini w puli = tylko Flash (szybki i tani/darmowy próg), nie najmocniejszy model konta. */
const FLASH = /flash(?!.*lite)/;

/**
 * @param {{ silniki: { stan:()=>Promise<Record<string,{ma:boolean}>>, modele:(s:string)=>Promise<{modele:string[]}>, pisz:(o:object)=>Promise<{tekst:string, model:string, zuzycie:object}> }, kolejki?: typeof KOLEJKI, teraz?: ()=>number }} cfg
 */
export function utworzDarmowaPule({ silniki, kolejki = KOLEJKI, teraz = () => Date.now(), loguj = (t) => console.log(t) }) {
    let stanSchowek = { do: 0, st: null };
    const przerwy = new Map();   // silnik → { do, powod }
    const dziennik = [];          // ostatnie przejęcia (≤ 30)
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
    const naPrzerwie = (s) => { const p = przerwy.get(s); if (p && p.do > teraz()) return p; if (p) przerwy.delete(s); return null; };
    function dajPrzerwe(s, e) {
        const ms = e?.kod === 'limit' && e.ponowZaS ? Math.min(e.ponowZaS * 1000, 10 * 60_000) : PRZERWY[e?.kod];
        if (!ms) return;   // limit lokalny (okno samo się zwalnia), złe zapytanie — bez przerwy
        przerwy.set(s, { do: teraz() + ms, powod: e.kod });
        if (e.kod === 'klucz') stanSchowek = { do: 0, st: null };
    }
    async function modelDla(s) {
        if (s !== 'gemini') return '';
        const l = await silniki.modele('gemini').catch(() => ({ modele: [] }));
        return l.modele.find((m) => FLASH.test(m)) ?? '';
    }
    const powodKrotki = (e) => (e?.kod ? { limit: '429', 'limit-lokalny': 'limit/min', klucz: 'zły klucz', timeout: 'timeout', awaria: 'awaria', zapytanie: 'odmowa' }[e.kod] ?? e.kod : 'błąd');

    /** Jedno zapytanie przez pulę. `tryb` domyślnie z kontekstu (w tle / na żywo). */
    async function pisz({ system = '', wiadomosci = [], json = false, tryb = czyWTle() ? 'tlo' : 'zywo', mecz = `katedra-${tryb}` } = {}) {
        const wszystkie = await kolejka(tryb);
        if (!wszystkie.length) throw new Error('Darmowa pula: żaden silnik nie ma klucza (Kilo też nie odpowiada) — Skarbiec 0.00G.');
        // silniki na przerwie idą na koniec — gdy wszystkie odpoczywają, i tak próbujemy (lepsze niż lokalny fallback od razu)
        const lista = [...wszystkie.filter((s) => !naPrzerwie(s)), ...wszystkie.filter((s) => naPrzerwie(s))];
        const bledy = [], padli = [];
        for (const s of lista) {
            try {
                const w = await silniki.pisz({
                    silnik: s, model: await modelDla(s), profil: PROFIL_TRYBU[tryb] ?? '', system, wiadomosci, json,
                    mecz, rezerwa: tryb === 'tlo' ? REZERWA_ZYWO : 0, limitMs: LIMIT_CZASU[tryb] ?? LIMIT_CZASU.zywo,
                });
                if (padli.length) {
                    const wpis = { kiedy: new Date(teraz()).toISOString(), tryb, przejal: s, model: w.model, po: padli.map((p) => ({ ...p })) };
                    dziennik.unshift(wpis); if (dziennik.length > 30) dziennik.length = 30;
                    loguj(`[🆓 Pula ${tryb}] ${s} (${w.model}) przejął pałeczkę po ${padli.map((p) => `${p.silnik} (${p.powod})`).join(', ')}`);
                }
                return { ...w, silnik: s, tryb, ...(padli.length ? { przejal: { po: padli } } : {}) };
            } catch (e) {
                bledy.push(`${s}: ${String(e.message).slice(0, 120)}`);
                padli.push({ silnik: s, powod: powodKrotki(e) });
                dajPrzerwe(s, e);
            }
        }
        loguj(`[🆓 Pula ${tryb}] wszystkie silniki padły — ${padli.map((p) => `${p.silnik} (${p.powod})`).join(', ')}`);
        throw new Error(`Darmowa pula (${tryb}): wszystkie silniki padły — ${bledy.join(' · ')}`);
    }

    async function stan() {
        const naPrz = Object.fromEntries([...przerwy.keys()].map((s) => [s, naPrzerwie(s)]).filter(([, p]) => p).map(([s, p]) => [s, { powod: p.powod, sekund: Math.ceil((p.do - teraz()) / 1000) }]));
        return { zywo: await kolejka('zywo'), tlo: await kolejka('tlo'), profile: PROFIL_TRYBU, rezerwaZywo: REZERWA_ZYWO, przerwy: naPrz, dziennik: dziennik.slice(0, 10) };
    }
    const api = { pisz, stan, kolejka };
    silniki.pula = api;   // 🌫️ trasa POST /api/towarzysz/pula (gry, które grają całą pulą) — te same przerwy i dziennik co Tryb Katedry
    return api;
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

export default { utworzDarmowaPule, wTle, czyWTle, zainstalujZnacznikTla, posrednikTla, KOLEJKI, PROFIL_TRYBU, REZERWA_ZYWO, LIMIT_CZASU, PRZERWY, NAGLOWEK_TLA };
