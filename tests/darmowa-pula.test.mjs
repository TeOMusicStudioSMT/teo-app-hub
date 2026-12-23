// 🆓 Darmowa Pula Katedry: kolejki żywo/tło, Tryb Katedry z dostawcą „darmowe”, rozmowa wieloturowa w silnikach.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { utworzDarmowaPule, wTle, czyWTle, posrednikTla, NAGLOWEK_TLA } from '../services/DarmowaPula.js';
import { utworzTryb } from '../services/TrybKatedry.js';
import { utworzSilnikiTowarzysza } from '../services/SilnikiTowarzysza.js';

const atrapaSilnikow = ({ ma = ['groq', 'kilo', 'gemini', 'openrouter'], padaja = [] } = {}) => {
    const wolania = [];
    return {
        wolania,
        stan: async () => Object.fromEntries(['gemini', 'groq', 'gpt', 'claude', 'openrouter', 'kilo', 'nvidia', 'cloudflare'].map((s) => [s, { ma: ma.includes(s) }])),
        modele: async (s) => ({ modele: s === 'gemini' ? ['gemini-4-pro', 'gemini-4-flash-lite', 'gemini-4-flash'] : [] }),
        pisz: async (o) => { wolania.push(o); if (padaja.includes(o.silnik)) throw new Error(`${o.silnik} 429`); return { tekst: `od ${o.silnik}`, model: o.model || `${o.silnik}-m`, zuzycie: { wejscie: 3, wyjscie: 5, razem: 8, znane: true, darmowy: true } }; },
    };
};

test('na żywo bez NVIDIA: Groq pierwszy; padł → OpenRouter; tylko silniki z kluczem', async () => {
    const s = atrapaSilnikow({ padaja: ['groq'] });
    const p = utworzDarmowaPule({ silniki: s, loguj: () => {} });
    assert.deepEqual((await p.stan()).zywo, ['groq', 'openrouter', 'gemini', 'kilo']);
    const w = await p.pisz({ system: 'sys', wiadomosci: [{ role: 'user', content: 'hej' }] });
    assert.equal(w.silnik, 'openrouter'); assert.equal(w.tryb, 'zywo');
    assert.deepEqual(s.wolania.map((x) => [x.silnik, x.mecz]), [['groq', 'katedra-zywo'], ['openrouter', 'katedra-zywo']]);
});

test('Gemini w puli = Flash (nie lite, nie pro)', async () => {
    const s = atrapaSilnikow({ ma: ['gemini'] });
    await utworzDarmowaPule({ silniki: s }).pisz({ wiadomosci: [{ role: 'user', content: 'x' }] });
    assert.equal(s.wolania[0].model, 'gemini-4-flash');
});

test('w tle (Nocna Zmiana, Stado): NVIDIA z profilem ciężkim i rezerwą dla żywych; kontekst przez await', async () => {
    const s = atrapaSilnikow({ ma: ['nvidia', 'groq', 'kilo'] });
    const p = utworzDarmowaPule({ silniki: s, loguj: () => {} });
    assert.equal(czyWTle(), false);
    const w = await wTle(async () => { await new Promise((r) => setTimeout(r, 5)); return p.pisz({ wiadomosci: [{ role: 'user', content: 'noc' }] }); });
    assert.equal(w.silnik, 'nvidia'); assert.equal(w.tryb, 'tlo');
    assert.equal(s.wolania[0].mecz, 'katedra-tlo'); assert.equal(s.wolania[0].profil, 'ciezki'); assert.equal(s.wolania[0].rezerwa, 10);
});

test('na żywo: NVIDIA pierwsza z profilem szybkim; 429 → Groq przejmuje, przerwa wg Retry-After, wpis w dzienniku', async () => {
    let t = 1_000_000;
    const logi = [];
    const s = atrapaSilnikow({ ma: ['nvidia', 'groq', 'kilo'] });
    const pisz = s.pisz;
    let nvidiaPada = true;
    s.pisz = async (o) => { if (o.silnik === 'nvidia' && nvidiaPada) { s.wolania.push(o); throw Object.assign(new Error('NVIDIA NIM: limit zapytań (429)'), { kod: 'limit', ponowZaS: 20 }); } return pisz(o); };
    const p = utworzDarmowaPule({ silniki: s, teraz: () => t, loguj: (x) => logi.push(x) });
    const w = await p.pisz({ wiadomosci: [{ role: 'user', content: 'hej' }] });
    assert.equal(w.silnik, 'groq'); assert.deepEqual(w.przejal.po, [{ silnik: 'nvidia', powod: '429' }]);
    assert.equal(s.wolania[0].profil, 'szybki'); assert.equal(s.wolania[0].rezerwa, 0);
    assert.match(logi[0], /groq .*przejął pałeczkę po nvidia \(429\)/);
    const st = await p.stan();
    assert.equal(st.przerwy.nvidia.powod, 'limit'); assert.equal(st.przerwy.nvidia.sekund, 20); assert.equal(st.dziennik[0].przejal, 'groq');
    // w czasie przerwy NVIDIA idzie na koniec kolejki — Groq od razu, bez czekania na nią
    s.wolania.length = 0; nvidiaPada = false;
    assert.equal((await p.pisz({ wiadomosci: [{ role: 'user', content: 'x' }] })).silnik, 'groq');
    assert.deepEqual(s.wolania.map((x) => x.silnik), ['groq']);
    // po przerwie wraca na czoło
    t += 21_000; s.wolania.length = 0;
    assert.equal((await p.pisz({ wiadomosci: [{ role: 'user', content: 'x' }] })).silnik, 'nvidia');
});

test('limit lokalny (40/min) nie daje przerwy; timeout i awaria — krótka przerwa; zły klucz — 10 min', async () => {
    const t = 5_000_000;
    for (const [kod, sekund] of [['limit-lokalny', null], ['timeout', 30], ['awaria', 30], ['klucz', 600]]) {
        const s = atrapaSilnikow({ ma: ['nvidia', 'kilo'] });
        const pisz = s.pisz;
        s.pisz = async (o) => { if (o.silnik === 'nvidia') throw Object.assign(new Error(kod), { kod }); return pisz(o); };
        const p = utworzDarmowaPule({ silniki: s, teraz: () => t, loguj: () => {} });
        assert.equal((await p.pisz({ wiadomosci: [{ role: 'user', content: 'x' }] })).silnik, 'kilo');
        assert.equal((await p.stan()).przerwy.nvidia?.sekund ?? null, sekund, kod);
    }
});

test('wszyscy padli = błąd z powodami; bez kluczy = błąd wprost', async () => {
    await assert.rejects(utworzDarmowaPule({ silniki: atrapaSilnikow({ padaja: ['groq', 'openrouter', 'gemini', 'kilo'] }), loguj: () => {} }).pisz({ wiadomosci: [{ role: 'user', content: 'x' }] }), /wszystkie silniki padły.*groq: groq 429/);
    await assert.rejects(utworzDarmowaPule({ silniki: atrapaSilnikow({ ma: [] }) }).pisz({ wiadomosci: [{ role: 'user', content: 'x' }] }), /żaden silnik nie ma klucza/);
});

test('pośrednik tła: tylko z tej maszyny i z nagłówkiem', async () => {
    const zapytanie = (adres, naglowek) => ({ socket: { remoteAddress: adres }, get: (n) => (n === NAGLOWEK_TLA ? naglowek : undefined) });
    const sprawdz = (req) => new Promise((r) => posrednikTla(req, null, () => r(czyWTle())));
    assert.equal(await sprawdz(zapytanie('127.0.0.1', '1')), true);
    assert.equal(await sprawdz(zapytanie('10.0.0.7', '1')), false);
    assert.equal(await sprawdz(zapytanie('::1', undefined)), false);
});

test('Tryb Katedry „darmowe”: wywołanie Ollamy idzie do puli w kształcie Ollamy, bez płatnego licznika', async () => {
    const katalog = await fs.mkdtemp(path.join(os.tmpdir(), 'pula-'));
    const s = atrapaSilnikow();
    const pula = utworzDarmowaPule({ silniki: s });
    const t = utworzTryb({ katalog, klucz: () => null, ollamaBase: 'http://127.0.0.1:11434', pula: () => pula });
    t.ustaw({ tryb: 'chmura', dostawca: 'darmowe' });
    assert.equal(t.stan().chmuraAktywna, true); assert.equal(t.stan().wybrany, 'darmowe:pula');
    assert.equal(t.modelDla('gemma4:e4b'), 'gemma4:e4b');
    const r = await t.przechwyc('http://127.0.0.1:11434/api/chat', { method: 'POST', body: JSON.stringify({ model: 'gemma4', stream: false, messages: [{ role: 'system', content: 'S' }, { role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }, { role: 'user', content: 'c' }] }) });
    const j = await r.json();
    assert.equal(j.message.content, 'od groq'); assert.match(j.model, /^darmowe:groq:/); assert.equal(j.eval_count, 5);
    assert.deepEqual(s.wolania[0].wiadomosci.map((m) => m.role), ['user', 'assistant', 'user']);
    assert.equal(s.wolania[0].system, 'S');
    assert.equal(t.stan().dzis.tokeny, 0);
    // obrazy zostają lokalnie; pula padła = null (lokalna Ollama) + ostatniBlad
    assert.equal(await t.przechwyc('http://127.0.0.1:11434/api/generate', { method: 'POST', body: JSON.stringify({ prompt: 'x', images: ['aGk='] }) }), null);
    const t2 = utworzTryb({ katalog, klucz: () => null, ollamaBase: 'http://127.0.0.1:11434', pula: () => utworzDarmowaPule({ silniki: atrapaSilnikow({ ma: [] }) }) });
    t2.ustaw({ tryb: 'chmura', dostawca: 'darmowe' });
    assert.equal(await t2.przechwyc('http://127.0.0.1:11434/api/generate', { method: 'POST', body: JSON.stringify({ prompt: 'x', stream: false }) }), null);
    assert.match(t2.stan().ostatniBlad.tekst, /nie ma klucza/);
    // bez puli tryb mówi powód
    const t3 = utworzTryb({ katalog, klucz: () => null, ollamaBase: 'http://127.0.0.1:11434' });
    t3.ustaw({ tryb: 'chmura', dostawca: 'darmowe' });
    assert.match(t3.stan().powod, /Darmowa Pula nie wstała/);
});

test('silniki: rozmowa wieloturowa trafia do OpenAI-zgodnego i Gemini', async () => {
    const ciala = [];
    const f = async (url, init) => { if (!init?.body) return new Response(JSON.stringify({ data: [{ id: 'x:free' }], models: [{ name: 'models/gemini-4-flash', supportedGenerationMethods: ['generateContent'] }] }), { status: 200, headers: { 'content-type': 'application/json' } });
        ciala.push({ url: String(url), body: JSON.parse(init.body) });
        return new Response(JSON.stringify(String(url).includes('generativelanguage') ? { candidates: [{ content: { parts: [{ text: 'ok' }] } }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1 } } : { model: 'm', choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }), { status: 200, headers: { 'content-type': 'application/json' } }); };
    const S = utworzSilnikiTowarzysza({ klucz: async () => ({ klucz: 'k', zrodlo: 'test' }), fetch: f });
    const wiadomosci = [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }, { role: 'user', content: 'c' }];
    await S.pisz({ silnik: 'kilo', model: 'x:free', system: 'S', wiadomosci, json: false });
    assert.deepEqual(ciala[0].body.messages.map((m) => m.role), ['system', 'user', 'assistant', 'user']);
    await S.pisz({ silnik: 'gemini', model: 'gemini-4-flash', wiadomosci, json: false });
    assert.deepEqual(ciala[1].body.contents.map((c) => c.role), ['user', 'model', 'user']);
});

test('trasa /api/towarzysz/pula: gra pyta całą pulę, licznik pod swoim meczem, zła prośba = 400', async () => {
    const { default: express } = await import('express');
    const { zamontujTrasySilnikowTowarzysza } = await import('../services/SilnikiTowarzysza.js');
    const s = atrapaSilnikow({ ma: ['nvidia', 'groq'], padaja: ['nvidia'] });
    utworzDarmowaPule({ silniki: s, loguj: () => {} });
    const app = express(); app.use(express.json()); zamontujTrasySilnikowTowarzysza(app, s);
    const srv = app.listen(0, '127.0.0.1'); await new Promise((r) => srv.once('listening', r));
    try {
        const pytaj = (b) => fetch(`http://127.0.0.1:${srv.address().port}/api/towarzysz/pula`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
        const w = await (await pytaj({ system: 'sys', prompt: 'ruch?', mecz: 'teoquest-1' })).json();
        assert.equal(w.success, true); assert.equal(w.silnik, 'groq'); assert.equal(w.tekst, 'od groq');
        assert.deepEqual(s.wolania.map((x) => [x.silnik, x.mecz, x.profil, x.json]), [['nvidia', 'teoquest-1', 'szybki', true], ['groq', 'teoquest-1', 'szybki', true]]);
        assert.equal((await pytaj({ prompt: '  ' })).status, 400);
    } finally { srv.close(); }
});
