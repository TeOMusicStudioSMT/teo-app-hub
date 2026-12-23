/**
 * 🤖☁️ Silniki chmury dla Towarzysza RooM Companion (Suweren 2026-12-16: „niech najlepiej bierze ze skarbca katedry…
 * czy z kibla… w tedy w grze automatycznie bierze”).
 *
 * Gra nie trzyma klucza: woła most, a most dzwoni do dostawcy kluczem ze Skarbca 0.00G (kafelki Gemini / Groq / GPT),
 * potem ze zmiennej środowiskowej, potem z pliku Kibla udostępnionego mostowi (`kibel_<dostawca>.txt`).
 * Klucz nie wraca do przeglądarki — odpowiedzi mówią tylko „jest / skąd”. Trasy są tylko lokalne (StrazMostu),
 * bo każde wywołanie płaci kluczem Suwerena.
 *
 * ☁️🧠 Claude (D5 ACH SQUER, Suweren 2026-12-20: „gra Claude kontra Gemini”): oficjalne SDK `@anthropic-ai/sdk`
 * (`fetch` z cfg — test podstawia atrapę; adres API na sztywno — ANTHROPIC_BASE_URL/AUTH_TOKEN z otoczenia mostu nie przekierują klucza), klucz z kafelka Skarbca „Klaudiusz (Anthropic)”, potem ANTHROPIC_API_KEY,
 * potem kibel_anthropic.txt. Domyślnie `claude-opus-5-5`; myślenie zostaje włączone (tych modeli nie da się go
 * wyłączyć), `effort: low` = szybka tura. JSON wymusza prośba systemowa (gra i tak czyta pierwszy obiekt JSON),
 * `fallbacks: "default"` przejmuje zapytanie, gdy model odmówi; odmowa całego łańcucha = błąd z kategorią.
 *
 * 🆓 Turniej 4 chmur (2026-12-21): darmowi dostawcy zgodni z OpenAI z listy awesome-free-llm-apis — OpenRouter
 * (tylko `:free`), Kilo Gateway (bez klucza), NVIDIA NIM, Cloudflare Workers AI (id konta w adresie). 🧮 Każda
 * odpowiedź `pisz` niesie `zuzycie` (tokeny z odpowiedzi dostawcy), most sumuje je per mecz (`mecz` w ciele)
 * i od startu → `GET /api/towarzysz/zuzycie[?mecz=]`. Licznik żyje w pamięci (restart mostu = od zera).
 */
import Anthropic from '@anthropic-ai/sdk';

/** Silnik gry → dostawca: kafelek Skarbca, zmienna środowiskowa, plik Kibla, adres API. */
export const SILNIKI_CHMURY = {
    gemini: { skarbiec: 'gemini', env: 'GEMINI_API_KEY', kibel: 'kibel_gemini.txt', nazwa: 'Gemini' },
    groq: { skarbiec: 'groq', env: 'GROQ_API_KEY', kibel: 'kibel_groq.txt', nazwa: 'Groq', baza: 'https://api.groq.com/openai/v1' },
    gpt: { skarbiec: 'openai', env: 'OPENAI_API_KEY', kibel: 'kibel_openai.txt', nazwa: 'GPT (OpenAI)', baza: 'https://api.openai.com/v1' },
    claude: { skarbiec: 'anthropic', env: 'ANTHROPIC_API_KEY', kibel: 'kibel_anthropic.txt', nazwa: 'Claude (Anthropic)' },
    // ☁️🆓 Turniej 4 chmur (Suweren 2026-12-21: „darmowych dostawców z awesome-free-llm-apis… zgodnych z OpenAI”):
    //   `darmowe` = do gry tylko modele z tym wzorem (OpenRouter i Kilo mają też płatne), `bezJsonFormat` = bez
    //   `response_format` (darmowe modele go często nie znają → 400), JSON wymusza prośba systemowa jak u Claude.
    openrouter: { skarbiec: 'openrouter', env: 'OPENROUTER_API_KEY', kibel: 'kibel_openrouter.txt', nazwa: 'OpenRouter (darmowe)', baza: 'https://openrouter.ai/api/v1', darmowe: /:free$/, bezJsonFormat: true },
    // Kilo Gateway: klucz niepotrzebny (limit ~200 zapytań/h z adresu); wpisany w Skarbiec — pójdzie nagłówkiem
    kilo: { skarbiec: 'kilo', env: 'KILO_API_KEY', kibel: 'kibel_kilo.txt', nazwa: 'Kilo (darmowe)', baza: 'https://api.kilo.ai/api/gateway', darmowe: /(:free|\/free)$/, bezKlucza: true, bezJsonFormat: true, zapasModele: ['kilo-auto/free'] },
    // NVIDIA NIM (2026-12-21): klucz `nvapi-…`, darmowe „Free Endpoint” z limitem 40 zapytań/min na konto —
    //   `limitRpm` liczy most SAM (okno 60 s), więc pula oddaje zapytanie dalej, zanim NVIDIA odpowie 429.
    nvidia: { skarbiec: 'nvidia', env: 'NVIDIA_API_KEY', kibel: 'kibel_nvidia.txt', nazwa: 'NVIDIA NIM', baza: 'https://integrate.api.nvidia.com/v1', bezJsonFormat: true, bezplatny: true, limitRpm: 40 },
    // Cloudflare Workers AI: adres niesie id konta — `CLOUDFLARE_ACCOUNT_ID` albo klucz w postaci `<id konta>:<token>`
    cloudflare: { skarbiec: 'cloudflare', env: 'CLOUDFLARE_API_TOKEN', kibel: 'kibel_cloudflare.txt', nazwa: 'Cloudflare Workers AI', baza: 'https://api.cloudflare.com/client/v4/accounts/{konto}/ai/v1', bezJsonFormat: true, zapasModele: ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/openai/gpt-oss-120b'] },
};
/** Silniki darmowe (do turnieju bez rachunku) — gra pokazuje je jako 🆓. */
export const DARMOWE_SILNIKI = Object.keys(SILNIKI_CHMURY).filter((s) => SILNIKI_CHMURY[s].darmowe || SILNIKI_CHMURY[s].bezplatny || s === 'kilo');

/**
 * 🎚️ Profile modeli NVIDIA NIM (Suweren 2026-12-21): ciężki = tworzenie, strategia, Stado w tle; szybki = tury na żywo.
 * Identyfikatory NIM mają przedrostek dostawcy (`nvidia/…`, `moonshotai/…`, `deepseek-ai/…`, `qwen/…`) i zmieniają
 * się z wydaniami — dlatego wzory, dopasowane do PRAWDZIWEJ listy `/models` konta; brak = następny wzór, potem
 * domyślny wybór gry. Nic nie jest wpisane na sztywno.
 */
export const PROFILE_MODELI = {
    nvidia: {
        ciezki: [/nemotron-3-ultra-550b/, /kimi-k3\.?1-pro/, /nemotron-3-ultra/, /kimi-k3/, /nemotron.*ultra/, /deepseek-v4(?!.*flash)/, /qwen3\.5-(2|3)\d\db/],
        szybki: [/deepseek-v4\.?1-flash/, /qwen3\.5-35b-a3b/, /deepseek-v4.*flash/, /qwen3\.5-\d+b-a\d+b/, /nemotron.*(nano|super)/, /llama-3\.3-70b/],
    },
};
/** Model profilu z listy dostawcy (pusty = brak dopasowania). */
export function modelProfilu(silnik, modele, profil = 'szybki') {
    const wzory = PROFILE_MODELI[silnik]?.[profil] ?? [];
    for (const w of wzory) { const m = modele.find((x) => w.test(x) && !NIE_DO_GRY.test(x)); if (m) return m; }
    return '';
}
/** Błąd z rodzajem (pula po nim decyduje: przerwa, pominięcie, następny). */
export function bladRodzaju(tekst, kod, extra = {}) { return Object.assign(new Error(tekst), { kod, ...extra }); }

/** Cloudflare: `<32 hex id konta>:<token>` w jednym kluczu albo id z otoczenia mostu. */
export function rozlozKluczCloudflare(klucz, env = process.env) {
    const m = String(klucz ?? '').trim().match(/^([0-9a-f]{32})[:\s]+(\S+)$/i);
    if (m) return { konto: m[1], token: m[2] };
    return { konto: String(env.CLOUDFLARE_ACCOUNT_ID ?? '').trim(), token: String(klucz ?? '').trim() };
}

/** Tokeny jednej odpowiedzi dostawcy w jednym kształcie (brak liczb = 0 i `znane: false`). */
export function zuzycieOdpowiedzi(silnik, j) {
    const u = silnik === 'claude' ? { we: (j?.usage?.input_tokens ?? 0) + (j?.usage?.cache_read_input_tokens ?? 0) + (j?.usage?.cache_creation_input_tokens ?? 0), wy: j?.usage?.output_tokens, jest: !!j?.usage }
        : silnik === 'gemini' ? { we: j?.usageMetadata?.promptTokenCount, wy: (j?.usageMetadata?.candidatesTokenCount ?? 0) + (j?.usageMetadata?.thoughtsTokenCount ?? 0), jest: !!j?.usageMetadata }
            : { we: j?.usage?.prompt_tokens, wy: j?.usage?.completion_tokens, jest: !!j?.usage };
    const wejscie = Number(u.we) || 0, wyjscie = Number(u.wy) || 0;
    return { wejscie, wyjscie, razem: wejscie + wyjscie, znane: u.jest && wejscie + wyjscie > 0 };
}
/** Claude: modele z `effort` (rodzina 5 i Opus/Sonnet 4.6+) i z serwerowym zapasem przy odmowie. */
const Z_WYSILKIEM = /^claude-(opus|sonnet|fable|haiku|mythos)-(5|4-[6-9])/;
const Z_ZAPASEM = /^claude-(fable-5|mythos-5|opus-5|sonnet-5-5)/;
const PROSBA_JSON = 'Odpowiadasz WYŁĄCZNIE jednym obiektem JSON — bez bloków kodu i bez tekstu przed nim ani po nim.';

const GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta';
/** Nie do gry: obrazy, mowa, embeddingi, moderacja, strażnicy. */
const NIE_DO_GRY = /(embed|image|imagen|veo|tts|whisper|transcri|audio|realtime|speech|moderation|guard|dall-e|sora|search|computer-use|aqa|learnlm|native-audio|live|rerank|reward|retriever|parse|ocr|safety|flux|stable-diffusion|vision-?only)/i;
/** Kolejność wyboru domyślnego modelu: szybki i rozsądny najpierw. */
const ULUBIONE = {
    gemini: [/^gemini-4-neon$/, /^gemini-4-/, /flash(?!.*lite)/, /^gemini-/],
    groq: [/llama-3\.3-70b/, /gpt-oss-120b/, /qwen.*32b/, /llama.*70b/, /gpt-oss/, /llama/],
    gpt: [/^gpt-[\d.]+-mini$/, /^gpt-[\d.]+o?-mini$/, /^gpt-.*mini/, /^gpt-[\d.]+$/, /^gpt-/],
    claude: [/^claude-opus-5-5$/, /^claude-opus-/, /^claude-sonnet-/, /^claude-/],
    openrouter: [/gpt-oss-120b:free$/, /llama-3\.3-70b.*:free$/, /qwen3.*:free$/, /gemma-4.*:free$/, /deepseek.*:free$/, /:free$/],
    kilo: [/^kilo-auto\/free$/, /:free$/, /\/free$/],
    nvidia: [/deepseek-v4\.?1-flash/, /qwen3\.5-35b-a3b/, /deepseek-v4.*flash/, /llama-3\.3-70b/, /gpt-oss-120b/, /nemotron.*(super|ultra)/, /qwen3/, /llama/],
    cloudflare: [/llama-3\.3-70b/, /gpt-oss-120b/, /qwen/, /llama/, /^@cf\//],
};

export function sprawdzSilnik(s) {
    if (!SILNIKI_CHMURY[s]) throw new Error(`Nieznany silnik chmury „${s}” (${Object.keys(SILNIKI_CHMURY).join(' | ')}).`);
    return SILNIKI_CHMURY[s];
}

/** Model do gry z listy dostawcy: podany, jeśli jest na liście; inaczej pierwszy z ulubionych; inaczej pierwszy dobry. */
export function wybierzModelChmury(silnik, modele, podany = '') {
    const dobre = modele.filter((m) => !NIE_DO_GRY.test(m));
    if (podany && dobre.includes(podany)) return podany;
    for (const w of ULUBIONE[silnik] ?? []) { const m = dobre.find((x) => w.test(x)); if (m) return m; }
    return dobre[0] ?? '';
}

/**
 * @param {{ klucz:(silnik:string)=>Promise<{klucz:string, zrodlo:string}|null>, fetch?:typeof fetch, ttlMs?:number, teraz?:()=>number, env?:Record<string,string|undefined> }} cfg
 */
export function utworzSilnikiTowarzysza(cfg) {
    const f = cfg.fetch ?? globalThis.fetch;
    const teraz = cfg.teraz ?? (() => Date.now());
    const ttl = cfg.ttlMs ?? 10 * 60_000;
    const env = cfg.env ?? process.env;
    const schowek = new Map();   // silnik → { do, modele }

    async function kluczDla(s) {
        const d = sprawdzSilnik(s);
        const k = await cfg.klucz(s).catch(() => null);
        if (!k?.klucz) {
            if (d.bezKlucza) return { klucz: '', zrodlo: 'bez-klucza' };
            throw new Error(`Brak klucza ${d.nazwa} — wklej go w Skarbcu 0.00G (kafelek „${d.nazwa}”).`);
        }
        return k;
    }
    /** Adres i nagłówek dostawcy zgodnego z OpenAI (Cloudflare: id konta w adresie). */
    function dostep(s, klucz) {
        const d = SILNIKI_CHMURY[s];
        if (s !== 'cloudflare') return { baza: d.baza, token: klucz };
        const { konto, token } = rozlozKluczCloudflare(klucz, env);
        if (!konto) throw new Error('Cloudflare Workers AI potrzebuje id konta — ustaw CLOUDFLARE_ACCOUNT_ID albo wpisz klucz jako „<id konta>:<token>”.');
        return { baza: d.baza.replace('{konto}', konto), token };
    }
    const naglowki = (token) => ({ 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) });

    const claudeKlient = (klucz) => new Anthropic({ apiKey: klucz, authToken: null, baseURL: 'https://api.anthropic.com', fetch: f, timeout: 120_000, maxRetries: 2 });
    /** Błąd SDK po ludzku — klasa błędu, nie tekst. */
    function bladClaude(e) {
        if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return new Error(`Claude odrzucił klucz ze Skarbca (${e.status}).`);
        if (e instanceof Anthropic.RateLimitError) return bladRodzaju('Claude: limit zapytań — chwila przerwy i ponów.', 'limit');
        if (e instanceof Anthropic.APIError) return new Error(`Claude: błąd ${e.status ?? ''}: ${String(e.message).slice(0, 200)}`);
        return e;
    }

    async function odpowiedz(r, s) {
        const d = SILNIKI_CHMURY[s];
        if (r.status === 401 || r.status === 403) throw bladRodzaju(`${d.nazwa} odrzucił klucz ze Skarbca (${r.status}).`, 'klucz');
        if (r.status === 429) {
            const ponowZaS = Number(r.headers?.get?.('retry-after')) || null;
            throw bladRodzaju(`${d.nazwa}: limit zapytań (429)${d.darmowe || d.bezKlucza || d.bezplatny ? ' — darmowy próg wyczerpany na teraz' : ''}.`, 'limit', { ponowZaS });
        }
        if (!r.ok) { const b = await r.text().catch(() => ''); throw bladRodzaju(`${d.nazwa}: błąd ${r.status}${b ? `: ${b.slice(0, 200)}` : ''}`, r.status >= 500 ? 'awaria' : 'zapytanie'); }
        return r.json();
    }
    /** fetch z limitem czasu — przekroczenie = błąd rodzaju „timeout” (pula oddaje dalej). */
    async function zCzasem(s, adres, init, ms) {
        try { return await f(adres, { ...init, signal: AbortSignal.timeout(ms) }); } catch (e) {
            if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw bladRodzaju(`${SILNIKI_CHMURY[s].nazwa}: brak odpowiedzi w ${Math.round(ms / 1000)} s.`, 'timeout');
            throw bladRodzaju(`${SILNIKI_CHMURY[s].nazwa}: sieć — ${String(e?.message ?? e).slice(0, 120)}`, 'awaria');
        }
    }

    // ── ⏱️ Limiter zapytań na minutę (NVIDIA NIM: 40/min). Okno przesuwne 60 s, liczone przy wysłaniu.
    //    `rezerwa` = ile miejsc zostaje dla rozmów na żywo (robota w tle bierze tylko resztę).
    const okna = new Map();   // silnik → [znaczniki czasu]
    function okno(s) { const t = teraz(); const w = (okna.get(s) ?? []).filter((x) => x > t - 60_000); okna.set(s, w); return w; }
    function zajmij(s, rezerwa = 0) {
        const lim = SILNIKI_CHMURY[s].limitRpm;
        if (!lim) return;
        const w = okno(s);
        if (w.length >= lim - Math.max(0, rezerwa)) {
            const zwolniZaS = Math.max(1, Math.ceil((w[0] + 60_000 - teraz()) / 1000));
            throw bladRodzaju(`${SILNIKI_CHMURY[s].nazwa}: limit ${lim}/min wykorzystany${rezerwa ? ` (rezerwa ${rezerwa} dla rozmów na żywo)` : ''} — wolne za ${zwolniZaS} s.`, 'limit-lokalny', { ponowZaS: zwolniZaS });
        }
        w.push(teraz());
    }
    /** Ile zapytań z limitu zostało w tej minucie (null = silnik bez limitu). */
    function wolne(s) { const lim = SILNIKI_CHMURY[s]?.limitRpm; return lim ? Math.max(0, lim - okno(s).length) : null; }

    // ── 🧮 Licznik tokenów (D5 domknięte 2026-12-21): każda odpowiedź `pisz` niesie `zuzycie`, a most sumuje je
    //    w pamięci — razem od startu mostu i osobno dla meczu (`mecz` w ciele zapytania, np. `ach-7-<czas>`).
    //    Tylko liczby z odpowiedzi dostawcy; czego dostawca nie podał, liczymy jako „bez danych”, nie zgadujemy.
    const nowyLicznik = () => ({ od: new Date(teraz()).toISOString(), do: null, wpisy: new Map() });
    const lacznie = nowyLicznik();
    const mecze = new Map();   // mecz → licznik (≤ 100, najstarszy wypada)
    const MECZ = /^[a-z0-9][a-z0-9:_.-]{0,79}$/i;
    function dopisz(l, s, model, z) {
        const k = `${s}|${model}`;
        const w = l.wpisy.get(k) ?? { silnik: s, model, darmowy: DARMOWE_SILNIKI.includes(s), zapytania: 0, wejscie: 0, wyjscie: 0, bezDanych: 0 };
        w.zapytania++; w.wejscie += z.wejscie; w.wyjscie += z.wyjscie; if (!z.znane) w.bezDanych++;
        l.wpisy.set(k, w); l.do = new Date(teraz()).toISOString();
    }
    function zapiszZuzycie(mecz, s, model, z) {
        dopisz(lacznie, s, model, z);
        if (!mecz || !MECZ.test(mecz)) return;
        if (!mecze.has(mecz)) { mecze.set(mecz, nowyLicznik()); if (mecze.size > 100) mecze.delete(mecze.keys().next().value); }
        dopisz(mecze.get(mecz), s, model, z);
    }
    function obraz(l) {
        const modele = [...l.wpisy.values()].map((w) => ({ ...w, razem: w.wejscie + w.wyjscie }));
        const suma = (k) => modele.reduce((a, w) => a + w[k], 0);
        return { od: l.od, do: l.do, razem: { zapytania: suma('zapytania'), wejscie: suma('wejscie'), wyjscie: suma('wyjscie'), razem: suma('razem'), bezDanych: suma('bezDanych') }, modele };
    }
    /** Zużycie: `mecz` podany = ten mecz (nieznany = zera), inaczej wszystko od startu mostu + lista meczów. */
    async function zuzycie({ mecz = '' } = {}) {
        if (mecz) return { mecz, ...obraz(mecze.get(mecz) ?? nowyLicznik()) };
        return { ...obraz(lacznie), mecze: [...mecze.keys()] };
    }

    /** Które silniki mają klucz i skąd — bez klucza. */
    async function stan() {
        const out = {};
        for (const s of Object.keys(SILNIKI_CHMURY)) {
            const d = SILNIKI_CHMURY[s];
            const k = await cfg.klucz(s).catch(() => null);
            out[s] = { nazwa: d.nazwa, ma: !!k?.klucz || !!d.bezKlucza, zrodlo: k?.klucz ? k.zrodlo : d.bezKlucza ? 'bez-klucza' : null, darmowy: DARMOWE_SILNIKI.includes(s), ...(d.limitRpm ? { limitRpm: d.limitRpm, wolne: wolne(s) } : {}) };
        }
        return out;
    }

    /** Lista modeli dostawcy (schowek 10 min) i model domyślny do gry. */
    async function modele(s) {
        const { klucz } = await kluczDla(s);
        const w = schowek.get(s);
        let lista = w && w.do > teraz() ? w.modele : null;
        if (!lista) {
            const d = SILNIKI_CHMURY[s];
            if (s === 'claude') {
                lista = [];
                try { for await (const m of claudeKlient(klucz).models.list({ limit: 100 })) lista.push(String(m.id ?? '')); } catch (e) { throw bladClaude(e); }
            } else if (s === 'gemini') {
                const j = await odpowiedz(await f(`${GEMINI_API}/models?pageSize=200`, { headers: { 'x-goog-api-key': klucz }, signal: AbortSignal.timeout(15_000) }), s);
                lista = (j.models ?? []).filter((m) => (m.supportedGenerationMethods ?? ['generateContent']).includes('generateContent')).map((m) => String(m.name ?? '').replace(/^models\//, ''));
            } else {
                const { baza, token } = dostep(s, klucz);
                try {
                    const r = await f(`${baza}/models`, { headers: naglowki(token), signal: AbortSignal.timeout(15_000) });
                    // zapasowa lista tylko gdy dostawca nie ma `/models` (404) — zły klucz dalej jest błędem
                    if (r.status === 404 && d.zapasModele) lista = [...d.zapasModele];
                    else lista = ((await odpowiedz(r, s)).data ?? []).map((m) => String(m.id ?? m.name ?? ''));
                } catch (e) {
                    if (!d.zapasModele || /odrzucił klucz|limit zapytań/.test(e.message)) throw e;
                    lista = [...d.zapasModele];
                }
                if (d.darmowe) lista = lista.filter((m) => d.darmowe.test(m));
            }
            lista = lista.filter(Boolean).sort();
            schowek.set(s, { do: teraz() + ttl, modele: lista });
        }
        const profile = PROFILE_MODELI[s] ? Object.fromEntries(Object.keys(PROFILE_MODELI[s]).map((p) => [p, modelProfilu(s, lista, p) || null])) : undefined;
        return { silnik: s, modele: lista, domyslny: wybierzModelChmury(s, lista), darmowy: DARMOWE_SILNIKI.includes(s), ...(profile ? { profile } : {}) };
    }

    /** Jedno zapytanie: zły albo pusty model = domyślny z listy dostawcy (np. po przełączeniu z Ollamy). */
    async function pisz({ silnik: s, model = '', profil = '', system = '', prompt = '', wiadomosci = null, json = true, mecz = '', rezerwa = 0, limitMs = 120_000 } = {}) {
        const { klucz } = await kluczDla(s);
        // 🆓 Darmowa pula Katedry niesie całą rozmowę (role user/assistant); gra — jedną prośbę
        const rozmowa = Array.isArray(wiadomosci) && wiadomosci.length
            ? wiadomosci.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content ?? '') }))
            : [{ role: 'user', content: String(prompt) }];
        if (!rozmowa.some((m) => m.content.trim())) throw new Error('Pusta prośba.');
        const d = SILNIKI_CHMURY[s];
        const l = await modele(s);
        // profil (ciężki/szybki) wybiera model, gdy nie podano konkretnego — podany i obecny na liście wygrywa
        const m = (model && l.modele.includes(String(model)) ? String(model) : '') || (profil ? modelProfilu(s, l.modele, profil) : '') || wybierzModelChmury(s, l.modele, String(model));
        if (!m) throw new Error(`${d.nazwa} nie podał żadnego modelu do gry${d.darmowe ? ' (darmowych)' : ''}.`);
        zajmij(s, rezerwa);
        const wynik = (tekst, uzyty, z) => { zapiszZuzycie(String(mecz ?? ''), s, uzyty, z); return { tekst, model: uzyty, zuzycie: { ...z, darmowy: DARMOWE_SILNIKI.includes(s) } }; };
        if (s === 'claude') {
            let w;
            try {
                w = await claudeKlient(klucz).beta.messages.create({
                    model: m, max_tokens: 16000,
                    system: [system, json ? PROSBA_JSON : ''].filter(Boolean).join('\n\n') || undefined,
                    messages: rozmowa,
                    ...(Z_WYSILKIEM.test(m) ? { output_config: { effort: 'low' } } : {}),
                    ...(Z_ZAPASEM.test(m) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}),
                });
            } catch (e) { throw bladClaude(e); }
            if (w.stop_reason === 'refusal') throw new Error(`Claude odmówił odpowiedzi${w.stop_details?.category ? ` (${w.stop_details.category})` : ''}.`);
            const tekst = (w.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('');
            return wynik(tekst, w.model ?? m, zuzycieOdpowiedzi(s, w));
        }
        if (s === 'gemini') {
            const j = await odpowiedz(await zCzasem(s, `${GEMINI_API}/models/${encodeURIComponent(m)}:generateContent`, {
                method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': klucz },
                body: JSON.stringify({ ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}), contents: rozmowa.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })), generationConfig: { temperature: 0.4, ...(json ? { responseMimeType: 'application/json' } : {}) } }),
            }, limitMs), s);
            return wynik(j.candidates?.[0]?.content?.parts?.map((x) => x.text ?? '').join('') ?? '', m, zuzycieOdpowiedzi(s, j));
        }
        const { baza, token } = dostep(s, klucz);
        const sys = [system, json && d.bezJsonFormat ? PROSBA_JSON : ''].filter(Boolean).join('\n\n');
        const j = await odpowiedz(await zCzasem(s, `${baza}/chat/completions`, {
            method: 'POST', headers: naglowki(token),
            body: JSON.stringify({ model: m, ...(s === 'gpt' ? {} : { temperature: 0.4 }), messages: [...(sys ? [{ role: 'system', content: sys }] : []), ...rozmowa], ...(json && !d.bezJsonFormat ? { response_format: { type: 'json_object' } } : {}) }),
        }, limitMs), s);
        return wynik(j.choices?.[0]?.message?.content ?? '', String(j.model || m), zuzycieOdpowiedzi(s, j));
    }

    return { stan, modele, pisz, zuzycie, wolne };
}

export function zamontujTrasySilnikowTowarzysza(app, S) {
    const odp = (res, p) => p.then((w) => res.json({ success: true, ...w })).catch((e) => res.status(/^Nieznany|^Pusta/.test(e.message) ? 400 : 502).json({ success: false, message: e.message }));
    app.get('/api/towarzysz/silniki', (_req, res) => odp(res, S.stan().then((silniki) => ({ silniki }))));
    app.get('/api/towarzysz/modele/:silnik', (req, res) => odp(res, S.modele(req.params.silnik)));
    app.post('/api/towarzysz/pisz', (req, res) => odp(res, S.pisz(req.body ?? {})));
    // 🌫️ Gra bez wyboru silnika (TeoQuest, 2026-12-23): cała Darmowa Pula z samoprzełączaniem. `pula` dokłada utworzDarmowaPule.
    app.post('/api/towarzysz/pula', (req, res) => {
        const b = req.body ?? {}, prompt = String(b.prompt ?? '').slice(0, 16_000), mecz = String(b.mecz ?? '');
        if (!prompt.trim()) return res.status(400).json({ success: false, message: 'Pusta prośba.' });
        if (!S.pula) return res.status(503).json({ success: false, message: 'Darmowa Pula nie wstała.' });
        return odp(res, S.pula.pisz({ system: String(b.system ?? '').slice(0, 8000), wiadomosci: [{ role: 'user', content: prompt }], json: b.json !== false, tryb: 'zywo', ...(/^[a-z0-9][a-z0-9:_.-]{0,79}$/i.test(mecz) ? { mecz } : {}) }));
    });
    app.get('/api/towarzysz/zuzycie', (req, res) => odp(res, S.zuzycie({ mecz: String(req.query.mecz ?? '').slice(0, 80) })));
}

export default { SILNIKI_CHMURY, DARMOWE_SILNIKI, PROFILE_MODELI, modelProfilu, bladRodzaju, wybierzModelChmury, rozlozKluczCloudflare, zuzycieOdpowiedzi, utworzSilnikiTowarzysza, zamontujTrasySilnikowTowarzysza };
