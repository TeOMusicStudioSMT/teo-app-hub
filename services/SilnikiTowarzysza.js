/**
 * 🤖☁️ Silniki chmury dla Towarzysza RooM Companion (Suweren 2026-12-16: „niech najlepiej bierze ze skarbca katedry…
 * czy z kibla… w tedy w grze automatycznie bierze”).
 *
 * Gra nie trzyma klucza: woła most, a most dzwoni do dostawcy kluczem ze Skarbca 0.00G (kafelki Gemini / Groq / GPT),
 * potem ze zmiennej środowiskowej, potem z pliku Kibla udostępnionego mostowi (`kibel_<dostawca>.txt`).
 * Klucz nie wraca do przeglądarki — odpowiedzi mówią tylko „jest / skąd”. Trasy są tylko lokalne (StrazMostu),
 * bo każde wywołanie płaci kluczem Suwerena.
 */

/** Silnik gry → dostawca: kafelek Skarbca, zmienna środowiskowa, plik Kibla, adres API. */
export const SILNIKI_CHMURY = {
    gemini: { skarbiec: 'gemini', env: 'GEMINI_API_KEY', kibel: 'kibel_gemini.txt', nazwa: 'Gemini' },
    groq: { skarbiec: 'groq', env: 'GROQ_API_KEY', kibel: 'kibel_groq.txt', nazwa: 'Groq', baza: 'https://api.groq.com/openai/v1' },
    gpt: { skarbiec: 'openai', env: 'OPENAI_API_KEY', kibel: 'kibel_openai.txt', nazwa: 'GPT (OpenAI)', baza: 'https://api.openai.com/v1' },
};

const GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta';
/** Nie do gry: obrazy, mowa, embeddingi, moderacja, strażnicy. */
const NIE_DO_GRY = /(embed|image|imagen|veo|tts|whisper|transcri|audio|realtime|speech|moderation|guard|dall-e|sora|search|computer-use|aqa|learnlm|native-audio|live)/i;
/** Kolejność wyboru domyślnego modelu: szybki i rozsądny najpierw. */
const ULUBIONE = {
    gemini: [/^gemini-4-neon$/, /^gemini-4-/, /flash(?!.*lite)/, /^gemini-/],
    groq: [/llama-3\.3-70b/, /gpt-oss-120b/, /qwen.*32b/, /llama.*70b/, /gpt-oss/, /llama/],
    gpt: [/^gpt-[\d.]+-mini$/, /^gpt-[\d.]+o?-mini$/, /^gpt-.*mini/, /^gpt-[\d.]+$/, /^gpt-/],
};

export function sprawdzSilnik(s) {
    if (!SILNIKI_CHMURY[s]) throw new Error(`Nieznany silnik chmury „${s}” (gemini | groq | gpt).`);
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
            const r = s === 'gemini'
                ? await f(`${GEMINI_API}/models?pageSize=200`, { headers: { 'x-goog-api-key': klucz }, signal: AbortSignal.timeout(15_000) })
                : await f(`${d.baza}/models`, { headers: { Authorization: `Bearer ${klucz}` }, signal: AbortSignal.timeout(15_000) });
            const j = await odpowiedz(r, s);
            lista = s === 'gemini'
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
