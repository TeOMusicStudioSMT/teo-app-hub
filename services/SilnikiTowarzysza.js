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
 */
import Anthropic from '@anthropic-ai/sdk';

/** Silnik gry → dostawca: kafelek Skarbca, zmienna środowiskowa, plik Kibla, adres API. */
export const SILNIKI_CHMURY = {
    gemini: { skarbiec: 'gemini', env: 'GEMINI_API_KEY', kibel: 'kibel_gemini.txt', nazwa: 'Gemini' },
    groq: { skarbiec: 'groq', env: 'GROQ_API_KEY', kibel: 'kibel_groq.txt', nazwa: 'Groq', baza: 'https://api.groq.com/openai/v1' },
    gpt: { skarbiec: 'openai', env: 'OPENAI_API_KEY', kibel: 'kibel_openai.txt', nazwa: 'GPT (OpenAI)', baza: 'https://api.openai.com/v1' },
    claude: { skarbiec: 'anthropic', env: 'ANTHROPIC_API_KEY', kibel: 'kibel_anthropic.txt', nazwa: 'Claude (Anthropic)' },
};
/** Claude: modele z `effort` (rodzina 5 i Opus/Sonnet 4.6+) i z serwerowym zapasem przy odmowie. */
const Z_WYSILKIEM = /^claude-(opus|sonnet|fable|haiku|mythos)-(5|4-[6-9])/;
const Z_ZAPASEM = /^claude-(fable-5|mythos-5|opus-5|sonnet-5-5)/;
const PROSBA_JSON = 'Odpowiadasz WYŁĄCZNIE jednym obiektem JSON — bez bloków kodu i bez tekstu przed nim ani po nim.';

const GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta';
/** Nie do gry: obrazy, mowa, embeddingi, moderacja, strażnicy. */
const NIE_DO_GRY = /(embed|image|imagen|veo|tts|whisper|transcri|audio|realtime|speech|moderation|guard|dall-e|sora|search|computer-use|aqa|learnlm|native-audio|live)/i;
/** Kolejność wyboru domyślnego modelu: szybki i rozsądny najpierw. */
const ULUBIONE = {
    gemini: [/^gemini-4-neon$/, /^gemini-4-/, /flash(?!.*lite)/, /^gemini-/],
    groq: [/llama-3\.3-70b/, /gpt-oss-120b/, /qwen.*32b/, /llama.*70b/, /gpt-oss/, /llama/],
    gpt: [/^gpt-[\d.]+-mini$/, /^gpt-[\d.]+o?-mini$/, /^gpt-.*mini/, /^gpt-[\d.]+$/, /^gpt-/],
    claude: [/^claude-opus-5-5$/, /^claude-opus-/, /^claude-sonnet-/, /^claude-/],
};

export function sprawdzSilnik(s) {
    if (!SILNIKI_CHMURY[s]) throw new Error(`Nieznany silnik chmury „${s}” (gemini | groq | gpt | claude).`);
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
 * @param {{ klucz:(silnik:string)=>Promise<{klucz:string, zrodlo:string}|null>, fetch?:typeof fetch, ttlMs?:number, teraz?:()=>number }} cfg
 */
export function utworzSilnikiTowarzysza(cfg) {
    const f = cfg.fetch ?? globalThis.fetch;
    const teraz = cfg.teraz ?? (() => Date.now());
    const ttl = cfg.ttlMs ?? 10 * 60_000;
    const schowek = new Map();   // silnik → { do, modele }

    async function kluczDla(s) {
        sprawdzSilnik(s);
        const k = await cfg.klucz(s).catch(() => null);
        if (!k?.klucz) throw new Error(`Brak klucza ${SILNIKI_CHMURY[s].nazwa} — wklej go w Skarbcu 0.00G (kafelek „${SILNIKI_CHMURY[s].nazwa}”).`);
        return k;
    }

    const claudeKlient = (klucz) => new Anthropic({ apiKey: klucz, authToken: null, baseURL: 'https://api.anthropic.com', fetch: f, timeout: 120_000, maxRetries: 2 });
    /** Błąd SDK po ludzku — klasa błędu, nie tekst. */
    function bladClaude(e) {
        if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return new Error(`Claude odrzucił klucz ze Skarbca (${e.status}).`);
        if (e instanceof Anthropic.RateLimitError) return new Error('Claude: limit zapytań — chwila przerwy i ponów.');
        if (e instanceof Anthropic.APIError) return new Error(`Claude: błąd ${e.status ?? ''}: ${String(e.message).slice(0, 200)}`);
        return e;
    }

    async function odpowiedz(r, s) {
        if (r.status === 401 || r.status === 403) throw new Error(`${SILNIKI_CHMURY[s].nazwa} odrzucił klucz ze Skarbca (${r.status}).`);
        if (!r.ok) { const b = await r.text().catch(() => ''); throw new Error(`${SILNIKI_CHMURY[s].nazwa}: błąd ${r.status}${b ? `: ${b.slice(0, 200)}` : ''}`); }
        return r.json();
    }

    /** Które silniki mają klucz i skąd — bez klucza. */
    async function stan() {
        const out = {};
        for (const s of Object.keys(SILNIKI_CHMURY)) {
            const k = await cfg.klucz(s).catch(() => null);
            out[s] = { nazwa: SILNIKI_CHMURY[s].nazwa, ma: !!k?.klucz, zrodlo: k?.klucz ? k.zrodlo : null };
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
            }
            const r = s === 'claude' ? null : s === 'gemini'
                ? await f(`${GEMINI_API}/models?pageSize=200`, { headers: { 'x-goog-api-key': klucz }, signal: AbortSignal.timeout(15_000) })
                : await f(`${d.baza}/models`, { headers: { Authorization: `Bearer ${klucz}` }, signal: AbortSignal.timeout(15_000) });
            const j = r ? await odpowiedz(r, s) : null;
            lista = s === 'claude' ? lista : s === 'gemini'
                ? (j.models ?? []).filter((m) => (m.supportedGenerationMethods ?? ['generateContent']).includes('generateContent')).map((m) => String(m.name ?? '').replace(/^models\//, ''))
                : (j.data ?? []).map((m) => String(m.id ?? ''));
            lista = lista.filter(Boolean).sort();
            schowek.set(s, { do: teraz() + ttl, modele: lista });
        }
        return { silnik: s, modele: lista, domyslny: wybierzModelChmury(s, lista) };
    }

    /** Jedno zapytanie: zły albo pusty model = domyślny z listy dostawcy (np. po przełączeniu z Ollamy). */
    async function pisz({ silnik: s, model = '', system = '', prompt = '', json = true } = {}) {
        const { klucz } = await kluczDla(s);
        if (!String(prompt).trim()) throw new Error('Pusta prośba.');
        const l = await modele(s);
        const m = wybierzModelChmury(s, l.modele, String(model));
        if (!m) throw new Error(`${SILNIKI_CHMURY[s].nazwa} nie podał żadnego modelu do gry.`);
        if (s === 'claude') {
            let w;
            try {
                w = await claudeKlient(klucz).beta.messages.create({
                    model: m, max_tokens: 16000,
                    system: [system, json ? PROSBA_JSON : ''].filter(Boolean).join('\n\n') || undefined,
                    messages: [{ role: 'user', content: String(prompt) }],
                    ...(Z_WYSILKIEM.test(m) ? { output_config: { effort: 'low' } } : {}),
                    ...(Z_ZAPASEM.test(m) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}),
                });
            } catch (e) { throw bladClaude(e); }
            if (w.stop_reason === 'refusal') throw new Error(`Claude odmówił odpowiedzi${w.stop_details?.category ? ` (${w.stop_details.category})` : ''}.`);
            const tekst = (w.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('');
            return { tekst, model: w.model ?? m };
        }
        if (s === 'gemini') {
            const j = await odpowiedz(await f(`${GEMINI_API}/models/${encodeURIComponent(m)}:generateContent`, {
                method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': klucz }, signal: AbortSignal.timeout(120_000),
                body: JSON.stringify({ ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}), contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.4, ...(json ? { responseMimeType: 'application/json' } : {}) } }),
            }), s);
            return { tekst: j.candidates?.[0]?.content?.parts?.map((x) => x.text ?? '').join('') ?? '', model: m };
        }
        const j = await odpowiedz(await f(`${SILNIKI_CHMURY[s].baza}/chat/completions`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${klucz}` }, signal: AbortSignal.timeout(120_000),
            body: JSON.stringify({ model: m, ...(s === 'gpt' ? {} : { temperature: 0.4 }), messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: prompt }], ...(json ? { response_format: { type: 'json_object' } } : {}) }),
        }), s);
        return { tekst: j.choices?.[0]?.message?.content ?? '', model: m };
    }

    return { stan, modele, pisz };
}

export function zamontujTrasySilnikowTowarzysza(app, S) {
    const odp = (res, p) => p.then((w) => res.json({ success: true, ...w })).catch((e) => res.status(/^Nieznany|^Pusta/.test(e.message) ? 400 : 502).json({ success: false, message: e.message }));
    app.get('/api/towarzysz/silniki', (_req, res) => odp(res, S.stan().then((silniki) => ({ silniki }))));
    app.get('/api/towarzysz/modele/:silnik', (req, res) => odp(res, S.modele(req.params.silnik)));
    app.post('/api/towarzysz/pisz', (req, res) => odp(res, S.pisz(req.body ?? {})));
}

export default { SILNIKI_CHMURY, wybierzModelChmury, utworzSilnikiTowarzysza, zamontujTrasySilnikowTowarzysza };
