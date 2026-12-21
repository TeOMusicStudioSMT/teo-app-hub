// 🤖☁️ Silniki chmury Towarzysza RooM Companion: klucz ze Skarbca, model z listy dostawcy, trasy tylko lokalne.
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { utworzSilnikiTowarzysza, zamontujTrasySilnikowTowarzysza, wybierzModelChmury, rozlozKluczCloudflare, zuzycieOdpowiedzi, DARMOWE_SILNIKI } from '../services/SilnikiTowarzysza.js';
import { SCIEZKI_TYLKO_LOKALNE } from '../services/StrazMostu.js';

/** Atrapa trzech dostawców w kształcie prawdziwych odpowiedzi; zapisuje, co dostała. */
function atrapa() {
    const wolania = [];
    const json = (j, status = 200) => new Response(JSON.stringify(j), { status, headers: { 'Content-Type': 'application/json' } });
    const f = async (url, init = {}) => {
        const u = String(url);
        wolania.push({ url: u, naglowki: init.headers ?? {}, cialo: init.body ? JSON.parse(init.body) : null });
        if ((init.headers?.['x-goog-api-key'] ?? '') === 'zly' || init.headers?.Authorization === 'Bearer zly') return json({ error: 'bad key' }, 401);
        if (u.includes('generativelanguage') && u.includes('/models?')) return json({ models: [
            { name: 'models/gemini-4-neon', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-4-carbon', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/text-embedding-005', supportedGenerationMethods: ['embedContent'] },
            { name: 'models/imagen-5', supportedGenerationMethods: ['generateContent'] },
        ] });
        if (u.includes(':generateContent')) return json({ candidates: [{ content: { parts: [{ text: '{"ruch":"uzyj","cel":"lada"}' }] } }] });
        if (u.endsWith('/models')) return json({ data: u.includes('groq') ? [{ id: 'whisper-large-v3' }, { id: 'llama-3.3-70b-versatile' }, { id: 'llama-guard-4-12b' }] : [{ id: 'gpt-5-mini' }, { id: 'gpt-5' }, { id: 'tts-1' }] });
        if (u.endsWith('/chat/completions')) return json({ choices: [{ message: { content: '{"ruch":"podpowiedz"}' } }] });
        return json({}, 404);
    };
    return { f, wolania };
}

test('wybór modelu: Ollama-owa nazwa po przełączeniu = domyślny dostawcy, model spoza gry odpada', () => {
    assert.equal(wybierzModelChmury('gemini', ['gemini-4-carbon', 'gemini-4-neon'], 'teogochi_yay:latest'), 'gemini-4-neon');
    assert.equal(wybierzModelChmury('gemini', ['gemini-4-carbon', 'gemini-4-neon'], 'gemini-4-carbon'), 'gemini-4-carbon', 'podany z listy zostaje');
    assert.equal(wybierzModelChmury('groq', ['whisper-large-v3', 'llama-3.3-70b-versatile']), 'llama-3.3-70b-versatile');
    assert.equal(wybierzModelChmury('gpt', ['tts-1', 'gpt-5', 'gpt-5-mini']), 'gpt-5-mini');
    assert.equal(wybierzModelChmury('groq', ['whisper-large-v3']), '', 'same mowy = brak modelu do gry');
});

test('pisz: klucz ze Skarbca nagłówkiem, zły model z Ollamy podmieniony, odpowiedź bez klucza', async () => {
    const { f, wolania } = atrapa();
    const S = utworzSilnikiTowarzysza({ fetch: f, klucz: async (s) => (s === 'gpt' ? null : { klucz: `klucz-${s}`, zrodlo: 'skarbiec' }) });
    const g = await S.pisz({ silnik: 'gemini', model: 'teogochi_yay:latest', system: 'sys', prompt: 'ruch?' });
    assert.deepEqual(g, { tekst: '{"ruch":"uzyj","cel":"lada"}', model: 'gemini-4-neon', zuzycie: { wejscie: 0, wyjscie: 0, razem: 0, znane: false, darmowy: false } });
    const gen = wolania.find((w) => w.url.includes(':generateContent'));
    assert.match(gen.url, /models\/gemini-4-neon:generateContent$/);
    assert.equal(gen.naglowki['x-goog-api-key'], 'klucz-gemini');
    assert.ok(!gen.url.includes('klucz-'), 'klucz nigdy w adresie');
    assert.equal(gen.cialo.generationConfig.responseMimeType, 'application/json');

    const q = await S.pisz({ silnik: 'groq', model: '', system: 's', prompt: 'p' });
    assert.equal(q.model, 'llama-3.3-70b-versatile');
    const czat = wolania.find((w) => w.url.endsWith('/chat/completions'));
    assert.equal(czat.naglowki.Authorization, 'Bearer klucz-groq');
    assert.deepEqual(czat.cialo.response_format, { type: 'json_object' });

    await assert.rejects(S.pisz({ silnik: 'gpt', prompt: 'p' }), /Brak klucza GPT \(OpenAI\).*Skarbcu/);
    await assert.rejects(S.pisz({ silnik: 'mistral', prompt: 'p' }), /Nieznany silnik/);
    const stan = await S.stan();
    assert.deepEqual(stan.gpt, { nazwa: 'GPT (OpenAI)', ma: false, zrodlo: null, darmowy: false });
    assert.deepEqual(stan.groq, { nazwa: 'Groq', ma: true, zrodlo: 'skarbiec', darmowy: false });
    assert.ok(!JSON.stringify(stan).includes('klucz-'), 'stan nie niesie kluczy');
});

test('zły klucz = odmowa z nazwą dostawcy; lista modeli w schowku', async () => {
    const { f, wolania } = atrapa();
    const S = utworzSilnikiTowarzysza({ fetch: f, klucz: async () => ({ klucz: 'zly', zrodlo: 'kibel' }) });
    await assert.rejects(S.modele('gemini'), /Gemini odrzucił klucz ze Skarbca \(401\)/);
    const D = utworzSilnikiTowarzysza({ fetch: f, klucz: async () => ({ klucz: 'dobry', zrodlo: 'skarbiec' }) });
    const a = await D.modele('gpt'); await D.modele('gpt');
    assert.deepEqual(a, { silnik: 'gpt', modele: ['gpt-5', 'gpt-5-mini', 'tts-1'], domyslny: 'gpt-5-mini', darmowy: false });
    assert.equal(wolania.filter((w) => w.url === 'https://api.openai.com/v1/models').length, 1, 'drugie pytanie ze schowka');
});

test('trasy HTTP i Straż: /api/towarzysz/ tylko lokalnie', async () => {
    assert.ok(SCIEZKI_TYLKO_LOKALNE.includes('/api/towarzysz/'));
    const { f } = atrapa();
    const app = express(); app.use(express.json());
    zamontujTrasySilnikowTowarzysza(app, utworzSilnikiTowarzysza({ fetch: f, klucz: async (s) => (s === 'gemini' ? { klucz: 'k', zrodlo: 'skarbiec' } : null) }));
    const srv = app.listen(0); const baza = `http://127.0.0.1:${srv.address().port}`;
    try {
        const s = await (await fetch(`${baza}/api/towarzysz/silniki`)).json();
        assert.equal(s.silniki.gemini.ma, true);
        const m = await (await fetch(`${baza}/api/towarzysz/modele/gemini`)).json();
        assert.equal(m.domyslny, 'gemini-4-neon');
        const p = await fetch(`${baza}/api/towarzysz/pisz`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ silnik: 'gemini', prompt: 'x' }) });
        assert.equal((await p.json()).tekst, '{"ruch":"uzyj","cel":"lada"}');
        const brak = await fetch(`${baza}/api/towarzysz/pisz`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ silnik: 'groq', prompt: 'x' }) });
        assert.equal(brak.status, 502);
        assert.match((await brak.json()).message, /Brak klucza Groq/);
        const zly = await fetch(`${baza}/api/towarzysz/modele/mistral`);
        assert.equal(zly.status, 400);
    } finally { srv.close(); }
});

// ☁️🧠 D5 (2026-12-20): Claude przez oficjalne SDK — atrapa w kształcie API Anthropic (models + messages).
function atrapaClaude({ odmowa = false } = {}) {
    const wolania = [];
    const json = (j, status = 200) => new Response(JSON.stringify(j), { status, headers: { 'Content-Type': 'application/json', 'request-id': 'req_test' } });
    const f = async (url, init = {}) => {
        const u = String(url);
        const h = new Headers(init.headers ?? {});
        const klucz = h.get('x-api-key') ?? (h.get('authorization') ?? '').replace(/^Bearer /, '');
        wolania.push({ url: u, klucz, beta: h.get('anthropic-beta'), cialo: init.body ? JSON.parse(String(init.body)) : null });
        if (klucz === 'zly') return json({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, 401);
        if (u.includes('/v1/models')) return json({ data: [{ id: 'claude-haiku-5-5', type: 'model' }, { id: 'claude-opus-5-5', type: 'model' }, { id: 'claude-sonnet-5-5', type: 'model' }], has_more: false, first_id: 'claude-haiku-5-5', last_id: 'claude-sonnet-5-5' });
        if (u.includes('/v1/messages')) return json({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5',
            content: odmowa ? [] : [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text: '{"akcja":"rzut"}' }],
            stop_reason: odmowa ? 'refusal' : 'end_turn', stop_details: odmowa ? { type: 'refusal', category: 'cyber', explanation: '' } : null,
            usage: { input_tokens: 10, output_tokens: 5 } });
        return json({}, 404);
    };
    return { f, wolania };
}

test('Claude: lista modeli i domyślny Opus 5.5, ruch jako JSON, klucz tylko w nagłówku', async () => {
    const { f, wolania } = atrapaClaude();
    const S = utworzSilnikiTowarzysza({ fetch: f, klucz: async (s) => (s === 'claude' ? { klucz: 'sk-ant-test', zrodlo: 'skarbiec' } : null) });
    const l = await S.modele('claude');
    assert.equal(l.domyslny, 'claude-opus-5-5');
    assert.deepEqual(l.modele, ['claude-haiku-5-5', 'claude-opus-5-5', 'claude-sonnet-5-5']);
    const w = await S.pisz({ silnik: 'claude', model: 'teogochi:latest', system: 'Grasz w ACH SQUER.', prompt: 'Twoja tura', json: true });
    assert.deepEqual(w, { tekst: '{"akcja":"rzut"}', model: 'claude-opus-5-5', zuzycie: { wejscie: 10, wyjscie: 5, razem: 15, znane: true, darmowy: false } });
    const m = wolania.find((x) => x.url.includes('/v1/messages'));
    assert.equal(m.klucz, 'sk-ant-test');
    assert.match(m.url, /^https:\/\/api\.anthropic\.com\/v1\/messages/, 'adres API na sztywno, nie z ANTHROPIC_BASE_URL');
    assert.equal(m.cialo.model, 'claude-opus-5-5', 'model z Ollamy podmieniony na domyślny');
    assert.match(m.cialo.system, /Grasz w ACH SQUER\.[\s\S]*WYŁĄCZNIE jednym obiektem JSON/);
    assert.deepEqual(m.cialo.output_config, { effort: 'low' });
    assert.equal(m.cialo.fallbacks, 'default');
    assert.match(m.beta ?? '', /server-side-fallback-2026-07-01/);
    assert.equal(m.cialo.temperature, undefined, 'bez temperatury (nowsze API odrzuca)');
    assert.equal(m.cialo.thinking, undefined, 'myślenia nie wyłączamy — tych modeli nie da się');
    const st = await S.stan();
    assert.deepEqual(st.claude, { nazwa: 'Claude (Anthropic)', ma: true, zrodlo: 'skarbiec', darmowy: false });
});

test('Claude: odmowa i zły klucz = błąd po polsku, bez udawanej odpowiedzi', async () => {
    const o = atrapaClaude({ odmowa: true });
    const S = utworzSilnikiTowarzysza({ fetch: o.f, klucz: async () => ({ klucz: 'sk-ant-test', zrodlo: 'skarbiec' }) });
    await assert.rejects(S.pisz({ silnik: 'claude', prompt: 'x' }), /Claude odmówił odpowiedzi \(cyber\)/);
    const z = atrapaClaude();
    const S2 = utworzSilnikiTowarzysza({ fetch: z.f, klucz: async () => ({ klucz: 'zly', zrodlo: 'skarbiec' }) });
    await assert.rejects(S2.modele('claude'), /Claude odrzucił klucz ze Skarbca \(401\)/);
    const S3 = utworzSilnikiTowarzysza({ fetch: z.f, klucz: async () => null });
    await assert.rejects(S3.pisz({ silnik: 'claude', prompt: 'x' }), /Brak klucza Claude \(Anthropic\)/);
});

// ☁️🆓 Turniej 4 chmur (2026-12-21): darmowi dostawcy zgodni z OpenAI + licznik tokenów meczu.
function atrapaDarmowych() {
    const wolania = [];
    const json = (j, status = 200) => new Response(JSON.stringify(j), { status, headers: { 'Content-Type': 'application/json' } });
    const f = async (url, init = {}) => {
        const u = String(url);
        wolania.push({ url: u, naglowki: init.headers ?? {}, cialo: init.body ? JSON.parse(init.body) : null });
        if (u === 'https://openrouter.ai/api/v1/models') return json({ data: [{ id: 'openai/gpt-5' }, { id: 'meta-llama/llama-3.3-70b-instruct:free' }, { id: 'openai/gpt-oss-120b:free' }, { id: 'google/gemma-4-26b-a4b-it:free' }] });
        if (u === 'https://api.kilo.ai/api/gateway/models') return json({ data: [{ id: 'anthropic/claude-opus-5-5' }, { id: 'kilo-auto/free' }, { id: 'nvidia/nemotron-3-ultra-550b-a55b:free' }] });
        if (u.startsWith('https://api.cloudflare.com/') && u.endsWith('/models')) return json({ errors: [{ message: 'No route' }] }, 404);
        if (u === 'https://integrate.api.nvidia.com/v1/models') return json({ data: [{ id: 'nvidia/nv-embedqa-e5-v5' }, { id: 'meta/llama-3.3-70b-instruct' }] });
        if (u.endsWith('/chat/completions')) {
            if (u.includes('openrouter') && wolania.filter((w) => w.url.endsWith('/chat/completions')).length > 3) return json({ error: { message: 'Rate limit' } }, 429);
            return json({ model: JSON.parse(init.body).model, choices: [{ message: { content: '{"ruch":"rzuc"}' } }], usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 } });
        }
        return json({}, 404);
    };
    return { f, wolania };
}

test('OpenRouter i Kilo: tylko modele :free, bez response_format, JSON w prośbie systemowej; Kilo bez klucza', async () => {
    const { f, wolania } = atrapaDarmowych();
    const S = utworzSilnikiTowarzysza({ fetch: f, klucz: async (s) => (s === 'openrouter' ? { klucz: 'sk-or-test', zrodlo: 'skarbiec' } : null) });
    const or = await S.modele('openrouter');
    assert.deepEqual(or.modele, ['google/gemma-4-26b-a4b-it:free', 'meta-llama/llama-3.3-70b-instruct:free', 'openai/gpt-oss-120b:free']);
    assert.equal(or.domyslny, 'openai/gpt-oss-120b:free');
    assert.equal(or.darmowy, true);
    const w = await S.pisz({ silnik: 'openrouter', model: 'openai/gpt-5', system: 'Grasz.', prompt: 'tura' });
    const czat = wolania.findLast((x) => x.url.endsWith('/chat/completions'));
    assert.equal(czat.cialo.model, 'openai/gpt-oss-120b:free', 'płatny model z adresu podmieniony na darmowy');
    assert.equal(czat.cialo.response_format, undefined);
    assert.match(czat.cialo.messages[0].content, /Grasz\.[\s\S]*WYŁĄCZNIE jednym obiektem JSON/);
    assert.equal(czat.naglowki.Authorization, 'Bearer sk-or-test');
    assert.deepEqual(w.zuzycie, { wejscie: 120, wyjscie: 30, razem: 150, znane: true, darmowy: true });

    const k = await S.pisz({ silnik: 'kilo', prompt: 'tura' });
    assert.equal(k.model, 'kilo-auto/free');
    const kc = wolania.findLast((x) => x.url.endsWith('/chat/completions'));
    assert.equal(kc.url, 'https://api.kilo.ai/api/gateway/chat/completions');
    assert.equal(kc.naglowki.Authorization, undefined, 'Kilo bez klucza = bez nagłówka');
    const st = await S.stan();
    assert.deepEqual(st.kilo, { nazwa: 'Kilo (darmowe)', ma: true, zrodlo: 'bez-klucza', darmowy: true });
    assert.equal(st.nvidia.ma, false);
    assert.deepEqual(DARMOWE_SILNIKI.sort(), ['kilo', 'nvidia', 'openrouter']);
    await assert.rejects(S.pisz({ silnik: 'nvidia', prompt: 'x' }), /Brak klucza NVIDIA NIM/);
});

test('Cloudflare: id konta z klucza albo z otoczenia, lista zapasowa przy 404 /models; NVIDIA bez embeddingów', async () => {
    const id = 'a'.repeat(32);
    assert.deepEqual(rozlozKluczCloudflare(`${id}:tok-1`, {}), { konto: id, token: 'tok-1' });
    assert.deepEqual(rozlozKluczCloudflare('tok-2', { CLOUDFLARE_ACCOUNT_ID: 'b'.repeat(32) }), { konto: 'b'.repeat(32), token: 'tok-2' });
    const { f, wolania } = atrapaDarmowych();
    const S = utworzSilnikiTowarzysza({ fetch: f, env: {}, klucz: async (s) => (s === 'cloudflare' ? { klucz: `${id}:tok-1`, zrodlo: 'kibel' } : { klucz: 'nv', zrodlo: 'env' }) });
    const w = await S.pisz({ silnik: 'cloudflare', prompt: 'tura' });
    assert.equal(w.model, '@cf/meta/llama-3.3-70b-instruct-fp8-fast');
    const c = wolania.findLast((x) => x.url.endsWith('/chat/completions'));
    assert.equal(c.url, `https://api.cloudflare.com/client/v4/accounts/${id}/ai/v1/chat/completions`);
    assert.equal(c.naglowki.Authorization, 'Bearer tok-1', 'token bez id konta');
    const bezKonta = utworzSilnikiTowarzysza({ fetch: f, env: {}, klucz: async () => ({ klucz: 'sam-token', zrodlo: 'kibel' }) });
    await assert.rejects(bezKonta.pisz({ silnik: 'cloudflare', prompt: 'x' }), /CLOUDFLARE_ACCOUNT_ID/);
    const nv = await S.modele('nvidia');
    assert.equal(nv.domyslny, 'meta/llama-3.3-70b-instruct');
});

test('licznik tokenów: suma meczu i od startu, kształty Claude/Gemini/OpenAI, 429 darmowego progu', async () => {
    assert.deepEqual(zuzycieOdpowiedzi('claude', { usage: { input_tokens: 10, cache_read_input_tokens: 90, output_tokens: 7 } }), { wejscie: 100, wyjscie: 7, razem: 107, znane: true });
    assert.deepEqual(zuzycieOdpowiedzi('gemini', { usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 5, thoughtsTokenCount: 20 } }), { wejscie: 50, wyjscie: 25, razem: 75, znane: true });
    assert.deepEqual(zuzycieOdpowiedzi('groq', {}), { wejscie: 0, wyjscie: 0, razem: 0, znane: false });
    const { f } = atrapaDarmowych();
    const app = express(); app.use(express.json());
    zamontujTrasySilnikowTowarzysza(app, utworzSilnikiTowarzysza({ fetch: f, klucz: async () => ({ klucz: 'k', zrodlo: 'skarbiec' }) }));
    const srv = app.listen(0); const baza = `http://127.0.0.1:${srv.address().port}`;
    const pisz = (b) => fetch(`${baza}/api/towarzysz/pisz`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
    try {
        for (const s of ['openrouter', 'openrouter', 'kilo']) assert.equal((await pisz({ silnik: s, prompt: 'x', mecz: 'ach-7-1' })).status, 200);
        assert.equal((await pisz({ silnik: 'kilo', prompt: 'x', mecz: 'ach-8-2' })).status, 200);
        const limit = await pisz({ silnik: 'openrouter', prompt: 'x', mecz: 'ach-7-1' });
        assert.equal(limit.status, 502);
        assert.match((await limit.json()).message, /limit zapytań \(429\).*darmowy próg/);
        const m = await (await fetch(`${baza}/api/towarzysz/zuzycie?mecz=ach-7-1`)).json();
        assert.deepEqual(m.razem, { zapytania: 3, wejscie: 360, wyjscie: 90, razem: 450, bezDanych: 0 });
        assert.deepEqual(m.modele.map((x) => [x.silnik, x.model, x.zapytania, x.darmowy]), [['openrouter', 'openai/gpt-oss-120b:free', 2, true], ['kilo', 'kilo-auto/free', 1, true]]);
        const wsz = await (await fetch(`${baza}/api/towarzysz/zuzycie`)).json();
        assert.equal(wsz.razem.zapytania, 4);
        assert.deepEqual(wsz.mecze, ['ach-7-1', 'ach-8-2']);
        const obcy = await (await fetch(`${baza}/api/towarzysz/zuzycie?mecz=nie-ma`)).json();
        assert.equal(obcy.razem.zapytania, 0);
    } finally { srv.close(); }
});

// 🟩 NVIDIA NIM w Darmowej Puli (2026-12-21): profile modeli z PRAWDZIWEJ listy, limiter 40/min, rodzaje błędów.
function atrapaNvidia({ status = 200, retryAfter = null } = {}) {
    const wolania = [];
    const json = (j, st = 200, h = {}) => new Response(JSON.stringify(j), { status: st, headers: { 'Content-Type': 'application/json', ...h } });
    const f = async (url, init = {}) => {
        const u = String(url);
        wolania.push({ url: u, naglowki: init.headers ?? {}, cialo: init.body ? JSON.parse(init.body) : null });
        if (u.endsWith('/models')) return json({ data: ['nvidia/nemotron-3-ultra-550b-a55b', 'moonshotai/kimi-k3.1-pro', 'deepseek-ai/deepseek-v4.1-flash', 'qwen/qwen3.5-35b-a3b', 'nvidia/nv-embedqa-e5-v5'].map((id) => ({ id })) });
        if (u.endsWith('/chat/completions')) return status === 200 ? json({ model: JSON.parse(init.body).model, choices: [{ message: { content: '{"ok":1}' } }], usage: { prompt_tokens: 4, completion_tokens: 2 } }) : json({ error: 'x' }, status, retryAfter ? { 'retry-after': String(retryAfter) } : {});
        return json({}, 404);
    };
    return { f, wolania };
}

test('NVIDIA: darmowa, profil ciężki/szybki z listy konta, klucz nvapi tylko w nagłówku', async () => {
    assert.ok(DARMOWE_SILNIKI.includes('nvidia'));
    const { f, wolania } = atrapaNvidia();
    const S = utworzSilnikiTowarzysza({ klucz: async () => ({ klucz: 'nvapi-test', zrodlo: 'skarbiec' }), fetch: f });
    const l = await S.modele('nvidia');
    assert.deepEqual(l.profile, { ciezki: 'nvidia/nemotron-3-ultra-550b-a55b', szybki: 'deepseek-ai/deepseek-v4.1-flash' });
    assert.equal(l.domyslny, 'deepseek-ai/deepseek-v4.1-flash');
    assert.equal((await S.pisz({ silnik: 'nvidia', profil: 'ciezki', prompt: 'x' })).model, 'nvidia/nemotron-3-ultra-550b-a55b');
    assert.equal((await S.pisz({ silnik: 'nvidia', profil: 'szybki', prompt: 'x' })).model, 'deepseek-ai/deepseek-v4.1-flash');
    // podany model z listy wygrywa z profilem
    assert.equal((await S.pisz({ silnik: 'nvidia', profil: 'ciezki', model: 'qwen/qwen3.5-35b-a3b', prompt: 'x' })).model, 'qwen/qwen3.5-35b-a3b');
    const czat = wolania.filter((w) => w.url.endsWith('/chat/completions'));
    assert.equal(czat[0].naglowki.Authorization, 'Bearer nvapi-test');
    assert.equal(czat[0].cialo.response_format, undefined);
});

test('NVIDIA: limiter 40/min — tło zostawia rezerwę żywym, okno się zwalnia', async () => {
    let t = 0;
    const { f } = atrapaNvidia();
    const S = utworzSilnikiTowarzysza({ klucz: async () => ({ klucz: 'nvapi-test', zrodlo: 'skarbiec' }), fetch: f, teraz: () => t });
    for (let i = 0; i < 30; i++) await S.pisz({ silnik: 'nvidia', prompt: 'x', rezerwa: 10 });
    await assert.rejects(S.pisz({ silnik: 'nvidia', prompt: 'x', rezerwa: 10 }), (e) => e.kod === 'limit-lokalny' && /rezerwa 10/.test(e.message));
    for (let i = 0; i < 10; i++) await S.pisz({ silnik: 'nvidia', prompt: 'x' });   // żywe biorą rezerwę
    await assert.rejects(S.pisz({ silnik: 'nvidia', prompt: 'x' }), (e) => e.kod === 'limit-lokalny');
    assert.equal(S.wolne('nvidia'), 0);
    t += 60_001;
    assert.equal(S.wolne('nvidia'), 40);
    assert.equal((await S.stan()).nvidia.limitRpm, 40);
});

test('rodzaje błędów: 429 z Retry-After, 5xx = awaria, 401 = klucz', async () => {
    const k = async () => ({ klucz: 'nvapi-test', zrodlo: 'skarbiec' });
    await assert.rejects(utworzSilnikiTowarzysza({ klucz: k, fetch: atrapaNvidia({ status: 429, retryAfter: 17 }).f }).pisz({ silnik: 'nvidia', prompt: 'x' }), (e) => e.kod === 'limit' && e.ponowZaS === 17);
    await assert.rejects(utworzSilnikiTowarzysza({ klucz: k, fetch: atrapaNvidia({ status: 503 }).f }).pisz({ silnik: 'nvidia', prompt: 'x' }), (e) => e.kod === 'awaria');
    await assert.rejects(utworzSilnikiTowarzysza({ klucz: k, fetch: atrapaNvidia({ status: 401 }).f }).pisz({ silnik: 'nvidia', prompt: 'x' }), (e) => e.kod === 'klucz');
});
