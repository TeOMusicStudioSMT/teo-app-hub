/**
 * Straż Mostu — kto jest „maszyną Suwerena", a kto tylko udaje.
 * Każdy scenariusz to prawdziwa droga, którą żądanie dociera do mostu.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { zrodloZadania, strazMostu } from '../services/StrazMostu.js';

const KLUCZ = 'k'.repeat(48);

/** Udawane żądanie Expressa: nagłówki małymi literami, IP gniazda, metoda, ścieżka, ciało. */
function zadanie({ ip = '127.0.0.1', naglowki = {}, method = 'GET', path = '/api/stado/stan', body = {} } = {}) {
    const h = Object.fromEntries(Object.entries({ host: '127.0.0.1:3001', ...naglowki }).map(([k, v]) => [k.toLowerCase(), v]));
    return { ip, method, path, body, query: {}, get: (n) => h[n.toLowerCase()] };
}
function przepusc(req) {
    let status = null, dalej = false;
    const res = { status(s) { status = s; return this; }, json() { return this; } };
    strazMostu({ klucz: () => KLUCZ, zaufane: ['https://teo.center'] })(req, res, () => { dalej = true; });
    return dalej ? 'dalej' : status;
}

describe('zrodloZadania', () => {
    const przypadki = [
        ['Hub z vite (fetch, Origin localhost:5176)', { naglowki: { origin: 'http://localhost:5176' } }, 'maszyna'],
        ['substrona podana przez most (ten sam origin)', { naglowki: { origin: 'http://127.0.0.1:3001' } }, 'maszyna'],
        ['<audio src> z Huba (bez Origin, Referer z localhost)', { naglowki: { referer: 'http://localhost:5176/radio', 'sec-fetch-site': 'cross-site' } }, 'maszyna'],
        ['curl / serwis Node (bez Origin i bez Sec-Fetch)', {}, 'maszyna'],
        ['obca strona: fetch', { naglowki: { origin: 'https://zla-strona.example' } }, 'obce'],
        ['obca strona: formularz POST', { method: 'POST', naglowki: { origin: 'https://zla-strona.example', 'content-type': 'application/x-www-form-urlencoded' } }, 'obce'],
        ['obca strona: <img> bez Referera', { naglowki: { 'sec-fetch-site': 'cross-site' } }, 'obce'],
        ['origin „null" (file://, sandbox)', { naglowki: { origin: 'null' } }, 'obce'],
        ['DNS rebinding: Host obcej domeny na 127.0.0.1', { naglowki: { host: 'zla-strona.example:3001', origin: 'http://zla-strona.example:3001' } }, 'obce'],
        ['zaufana strona publiczna Suwerena', { naglowki: { origin: 'https://teo.center' } }, 'publiczne'],
        ['tunel Cloudflare (gniazdo 127.0.0.1, nagłówki CF)', { naglowki: { 'cf-connecting-ip': '1.2.3.4', origin: 'http://localhost:5176' } }, 'zdalne'],
        ['sieć lokalna', { ip: '192.168.1.20' }, 'zdalne'],
    ];
    for (const [opis, z, oczekiwane] of przypadki) {
        test(opis, () => assert.equal(zrodloZadania(zadanie(z), { zaufane: ['https://teo.center'] }), oczekiwane));
    }
});

describe('strazMostu (middleware)', () => {
    test('maszyna przechodzi bez klucza, także z komendą systemową', () => {
        assert.equal(przepusc(zadanie({ method: 'POST', path: '/api/bridge/execute', body: { action: 'EXEC_SYSTEM_CMD' }, naglowki: { origin: 'http://localhost:5176' } })), 'dalej');
    });
    test('obca strona bez klucza → 401 (nawet GET)', () => {
        assert.equal(przepusc(zadanie({ naglowki: { origin: 'https://zla-strona.example' } })), 401);
        assert.equal(przepusc(zadanie({ method: 'POST', path: '/api/bridge/execute', body: { action: 'EXEC_SYSTEM_CMD' }, naglowki: { origin: 'https://zla-strona.example' } })), 401);
    });
    test('strona publiczna: odczyt i playlista tak, komendy i zapis nie', () => {
        const pub = { origin: 'https://teo.center' };
        assert.equal(przepusc(zadanie({ naglowki: pub, path: '/api/studio/pokoje' })), 'dalej');
        assert.equal(przepusc(zadanie({ naglowki: pub, method: 'POST', path: '/api/bridge/execute', body: { action: 'GET_LOCAL_PLAYLIST' } })), 'dalej');
        assert.equal(przepusc(zadanie({ naglowki: pub, method: 'POST', path: '/api/bridge/execute', body: { action: 'EXEC_SYSTEM_CMD' } })), 403);
        assert.equal(przepusc(zadanie({ naglowki: pub, method: 'POST', path: '/api/market/create', body: {} })), 403);
        assert.equal(przepusc(zadanie({ naglowki: pub, path: '/api/straz/klucz' })), 403);
    });
    test('tunel z kluczem: czyta, ale komendy dalej tylko lokalnie', () => {
        const tunel = { 'cf-connecting-ip': '1.2.3.4', 'x-teo-klucz': KLUCZ };
        assert.equal(przepusc(zadanie({ naglowki: tunel })), 'dalej');
        assert.equal(przepusc(zadanie({ naglowki: tunel, method: 'POST', path: '/api/bridge/execute', body: { action: 'EXEC_SYSTEM_CMD' } })), 403);
        // Zwalnianie pamięci: Straż przepuszcza tunel z kluczem, trasa żąda tokenu sparowania i PID-ów.
        assert.equal(przepusc(zadanie({ naglowki: tunel, method: 'POST', path: '/api/system/free', body: { pidy: [1] } })), 'dalej');
        assert.equal(przepusc(zadanie({ naglowki: { 'cf-connecting-ip': '1.2.3.4' }, method: 'POST', path: '/api/system/free' })), 401);
        assert.equal(przepusc(zadanie({ naglowki: { origin: 'https://teo.center' }, method: 'POST', path: '/api/system/free' })), 403);
    });
    test('telefon: nowy projekt stada przez tunel z kluczem (token sprawdza trasa); reszta projektu i silniki lokalnie', () => {
        const tunel = { 'cf-connecting-ip': '1.2.3.4', 'x-teo-klucz': KLUCZ };
        assert.equal(przepusc(zadanie({ naglowki: tunel, method: 'POST', path: '/api/stado/projekt/nowy' })), 'dalej');
        assert.equal(przepusc(zadanie({ naglowki: { 'cf-connecting-ip': '1.2.3.4' }, method: 'POST', path: '/api/stado/projekt/nowy' })), 401);
        assert.equal(przepusc(zadanie({ naglowki: { origin: 'https://teo.center' }, method: 'POST', path: '/api/stado/projekt/nowy' })), 403);
        assert.equal(przepusc(zadanie({ naglowki: tunel, method: 'POST', path: '/api/stado/projekt/x-1/zlec' })), 403);
        assert.equal(przepusc(zadanie({ naglowki: tunel, method: 'POST', path: '/api/stado/projekt/nowy/../x' })), 403);
        assert.equal(przepusc(zadanie({ naglowki: tunel, method: 'POST', path: '/api/stado/model' })), 403);
    });
});

describe('📺 powrót z ekranu zgody Google', () => {
    const zwrot = '/api/impresario/youtube/zwrot';
    test('przeglądarka na tej maszynie wraca z accounts.google.com → przepuszczone (chroni state)', () => {
        assert.equal(przepusc(zadanie({ path: zwrot, naglowki: { referer: 'https://accounts.google.com/', 'sec-fetch-site': 'cross-site' } })), 'dalej');
    });
    test('z tunelu, z sieci, z obcym Host albo POST — nie', () => {
        assert.equal(przepusc(zadanie({ path: zwrot, naglowki: { 'cf-connecting-ip': '1.2.3.4' } })), 401);
        assert.equal(przepusc(zadanie({ path: zwrot, ip: '192.168.1.20' })), 401);
        assert.equal(przepusc(zadanie({ path: zwrot, naglowki: { host: 'zla-strona.example:3001', referer: 'https://accounts.google.com/' } })), 401);
        assert.equal(przepusc(zadanie({ path: zwrot, method: 'POST', naglowki: { referer: 'https://accounts.google.com/' } })), 401);
    });
    test('łączenie konta i skarbiec — nie z tunelu, nawet z kluczem; publikacje (Izba) — tak', () => {
        const tunel = { 'cf-connecting-ip': '1.2.3.4', 'x-teo-klucz': KLUCZ };
        assert.equal(przepusc(zadanie({ naglowki: tunel, path: '/api/impresario/youtube/polacz' })), 403);
        assert.equal(przepusc(zadanie({ naglowki: tunel, method: 'POST', path: '/api/impresario/secrets/youtube' })), 403);
        assert.equal(przepusc(zadanie({ naglowki: tunel, method: 'POST', path: '/api/youtube/publikacje/yt_1/zatwierdz' })), 'dalej');
    });
});

describe('🏝️ paczki gier przez tunel', () => {
    const gosc = { 'cf-connecting-ip': '5.6.7.8' };
    test('gość bez klucza: manifest, zip i pliki gry (z podkatalogami) — tylko GET', () => {
        assert.equal(przepusc(zadanie({ naglowki: gosc, path: '/wizytowka/gra/teterhia-wieczna-saga.json' })), 'dalej');
        assert.equal(przepusc(zadanie({ naglowki: gosc, path: '/wizytowka/gra/teterhia-wieczna-saga.zip' })), 'dalej');
        assert.equal(przepusc(zadanie({ naglowki: gosc, path: '/wizytowka/gra/teterhia-wieczna-saga/assets/index-abc.js' })), 'dalej');
        assert.equal(przepusc(zadanie({ naglowki: gosc, method: 'POST', path: '/wizytowka/gra/teterhia-wieczna-saga/index.html' })), 401);
        assert.equal(przepusc(zadanie({ naglowki: gosc, path: '/wizytowka/gra/x/../../api/grv/ja' })), 401);
    });
    test('gość nie dostanie /api mostu (Mistrz, Kustosz, rozmowa) ani instalacji', () => {
        assert.equal(przepusc(zadanie({ naglowki: gosc, method: 'POST', path: '/api/mistrz-gry/kwestia' })), 401);
        assert.equal(przepusc(zadanie({ naglowki: gosc, method: 'POST', path: '/api/tgs/quest' })), 401);
        assert.equal(przepusc(zadanie({ naglowki: { ...gosc, 'x-teo-klucz': KLUCZ }, method: 'POST', path: '/api/gry/instaluj' })), 403);
        assert.equal(przepusc(zadanie({ naglowki: { origin: 'https://teo.center' }, method: 'POST', path: '/api/gry/udostepnij' })), 403);
    });
});

describe('🔒 tylko maszyna — bez furtek', () => {
    const tunel = { 'cf-connecting-ip': '1.2.3.4', 'x-teo-klucz': KLUCZ };
    test('wielkość liter i kodowanie adresu nie omijają listy (Express dopasowuje trasy bez rozróżniania)', () => {
        for (const path of ['/Api/aktualizacja/zastosuj', '/API/gry/instaluj', '/api/VAULT/set', '/api/%61ktualizacja/zastosuj'])
            assert.equal(przepusc(zadanie({ naglowki: tunel, method: 'POST', path })), 403, path);
        assert.equal(przepusc(zadanie({ naglowki: { origin: 'https://teo.center' }, path: '/Api/brief' })), 403, 'strona publiczna też nie');
        assert.equal(przepusc(zadanie({ naglowki: tunel, method: 'POST', path: '/API/stado/projekt/nowy' })), 403, 'wyjątek dla telefonu tylko w dokładnym zapisie');
    });
    test('/api/gry bez ukośnika — tylko maszyna', () => {
        assert.equal(przepusc(zadanie({ naglowki: tunel, path: '/api/gry' })), 403);
        assert.equal(przepusc(zadanie({ naglowki: { origin: 'https://teo.center' }, path: '/api/gry' })), 403);
        assert.equal(przepusc(zadanie({ path: '/api/gry' })), 'dalej');
    });
    test('Wideopodcast: telefon steruje i czyta stan, klucz transmisji zapisuje tylko maszyna', () => {
        for (const [method, path] of [['POST', '/api/studio/pilot'], ['GET', '/api/studio/stan'], ['GET', '/api/studio/kanaly']])
            assert.equal(przepusc(zadanie({ naglowki: tunel, method, path })), 'dalej', path);
        for (const [method, path] of [['POST', '/api/studio/kanaly'], ['DELETE', '/api/studio/kanaly/yt'], ['POST', '/api/studio/rtmp-key'], ['GET', '/api/studio/pilot/strumien'], ['POST', '/api/studio/pilot/stan']])
            assert.equal(przepusc(zadanie({ naglowki: tunel, method, path })), 403, `${method} ${path}`);
        assert.equal(przepusc(zadanie({ method: 'POST', path: '/api/studio/kanaly' })), 'dalej');
    });
    test('Drukarnia otwarta z portalu jako karta — tak; ramka, fetch, tunel i sam druk — nie', () => {
        const karta = { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' };
        const path = '/api/galezie-ksiag/drukarnia';
        assert.equal(przepusc(zadanie({ path, naglowki: karta })), 'dalej');
        assert.equal(przepusc(zadanie({ path, naglowki: { ...karta, 'sec-fetch-dest': 'iframe' } })), 401);
        assert.equal(przepusc(zadanie({ path, naglowki: { ...karta, 'sec-fetch-mode': 'cors', origin: 'https://zla-strona.example' } })), 401);
        assert.equal(przepusc(zadanie({ path, naglowki: { ...karta, 'cf-connecting-ip': '1.2.3.4' } })), 401);
        assert.equal(przepusc(zadanie({ path: '/api/galezie-ksiag/drukuj', method: 'POST', naglowki: karta })), 401);
    });
});

test('🔌 gniazda transmisji i nagrywania: tunel, obca i publiczna strona = 403, karta Katedry wchodzi', async () => {
    const [{ createServer }, { WebSocket }, fs, os, path] = await Promise.all([import('node:http'), import('ws'), import('node:fs'), import('node:os'), import('node:path')]);
    const kat = fs.mkdtempSync(path.join(os.tmpdir(), 'straz-ws-')), bylo = process.cwd();
    process.chdir(kat);   // nagrywarka pisze względem katalogu pracy — test nie dotyka Katedry
    const serwer = createServer();
    try {
        const { attachStudioRelay } = await import('../services/StudioRelayService.js?straz');
        attachStudioRelay(serwer);
        await new Promise((r) => serwer.listen(0, '127.0.0.1', r));
        const proba = (sciezka, headers) => new Promise((ok) => {
            const ws = new WebSocket(`ws://127.0.0.1:${serwer.address().port}${sciezka}`, { headers });
            ws.on('open', () => { ok('otwarte'); ws.close(); }); ws.on('unexpected-response', (_q, r) => { ok(r.statusCode); ws.terminate(); }); ws.on('error', () => ok('blad'));
        });
        for (const sciezka of ['/api/rtmp-relay', '/api/recorder']) {
            assert.equal(await proba(sciezka, { 'cf-connecting-ip': '1.2.3.4' }), 403, sciezka);
            assert.equal(await proba(sciezka, { origin: 'https://zla-strona.example' }), 403, sciezka);
            assert.equal(await proba(sciezka, { origin: 'https://otakos.wtf' }), 403, sciezka);
        }
        assert.equal(await proba('/api/recorder', { origin: 'http://localhost:5176' }), 'otwarte');
    } finally {
        serwer.closeAllConnections(); await new Promise((r) => serwer.close(r));
        process.chdir(bylo); fs.rmSync(kat, { recursive: true, force: true });
    }
});
