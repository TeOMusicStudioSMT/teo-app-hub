// 🤖☁️ Silniki chmury Towarzysza RooM Companion: klucz ze Skarbca, model z listy dostawcy, trasy tylko lokalne.
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { utworzSilnikiTowarzysza, zamontujTrasySilnikowTowarzysza, wybierzModelChmury } from '../services/SilnikiTowarzysza.js';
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
    assert.deepEqual(g, { tekst: '{"ruch":"uzyj","cel":"lada"}', model: 'gemini-4-neon' });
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
    assert.deepEqual(stan.gpt, { nazwa: 'GPT (OpenAI)', ma: false, zrodlo: null });
    assert.deepEqual(stan.groq, { nazwa: 'Groq', ma: true, zrodlo: 'skarbiec' });
    assert.ok(!JSON.stringify(stan).includes('klucz-'), 'stan nie niesie kluczy');
});

test('zły klucz = odmowa z nazwą dostawcy; lista modeli w schowku', async () => {
    const { f, wolania } = atrapa();
    const S = utworzSilnikiTowarzysza({ fetch: f, klucz: async () => ({ klucz: 'zly', zrodlo: 'kibel' }) });
    await assert.rejects(S.modele('gemini'), /Gemini odrzucił klucz ze Skarbca \(401\)/);
    const D = utworzSilnikiTowarzysza({ fetch: f, klucz: async () => ({ klucz: 'dobry', zrodlo: 'skarbiec' }) });
    const a = await D.modele('gpt'); await D.modele('gpt');
    assert.deepEqual(a, { silnik: 'gpt', modele: ['gpt-5', 'gpt-5-mini', 'tts-1'], domyslny: 'gpt-5-mini' });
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
