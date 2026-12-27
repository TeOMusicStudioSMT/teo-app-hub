/**
 * 🔏 PODPIS KATEDRY DLA PRZEDMIOTÓW GRV (Suweren 2026-12-24: „prosty mechanizm Podpisu Katedry… pieczętuje taki przedmiot
 * jako gotowy token sieci GRV do przenoszenia między grami”).
 *
 * Przedmiot (relikt, komplet, rezonans) to samoopisujący się obiekt JSON z KATALOGU gry: `dist/grv/przedmioty.json`
 * {gra, wersja, przedmioty: [{id, wersja, rodzaj, nazwa, …}]}. Most bierze treść z tego pliku, nigdy z żądania — gra prosi
 * o pieczęć po `id`, więc nikt nie podpisze sobie wymyślonego miecza.
 *
 * PIECZĘĆ = skrót SHA-256 kanonicznej postaci przedmiotu + podpis ed25519 kluczem wizytówki tej Katedry (ten sam, którym
 * podpisuje meldunek, paczki gier i przelewy GRV; prywatny nie wychodzi z maszyny). Skrót mówi „nikt nie zmienił treści”,
 * podpis razem z kluczem Z REJESTRU otakos.wtf mówi „to naprawdę ta Katedra”.
 *
 * CZEGO PIECZĘĆ NIE MÓWI: kto przedmiot posiada i czy nie ma kopii. Plik da się skopiować, więc własność i wyłączność to
 * osobny krok (przelew jak w RozliczeniaKatedr.js). Pieczęć nie rusza sald w księdze GRV.
 */
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';

const ID_GRY = /^[a-z0-9][a-z0-9-]{1,47}$/;
const ID_PRZEDMIOTU = /^[a-z0-9][a-z0-9-]{1,47}:[a-z0-9][a-z0-9-]{1,63}$/;
const NICK = /^[a-z0-9][a-z0-9-]{2,31}$/;
const MAKS_PRZEDMIOT = 8_000, MAKS_GLEBOKOSC = 8;

/** Ta sama treść = ten sam napis, niezależnie od kolejności pól. Rzuca na wartościach, których JSON nie odda wiernie. */
export function kanoniczny(x, g = 0) {
    if (g > MAKS_GLEBOKOSC) throw new Error('Przedmiot jest zbyt głęboko zagnieżdżony.');
    if (x === null || typeof x === 'boolean' || typeof x === 'string') return JSON.stringify(x);
    if (typeof x === 'number') { if (!Number.isFinite(x)) throw new Error('Przedmiot ma liczbę, której nie da się zapisać.'); return JSON.stringify(x); }
    if (Array.isArray(x)) return `[${x.map((y) => kanoniczny(y, g + 1)).join(',')}]`;
    if (typeof x === 'object') return `{${Object.keys(x).sort().map((k) => `${JSON.stringify(k)}:${kanoniczny(x[k], g + 1)}`).join(',')}}`;
    throw new Error('Przedmiot ma pole, którego JSON nie zna.');
}
export const skrotPrzedmiotu = (p) => crypto.createHash('sha256').update(kanoniczny(p), 'utf8').digest('hex');
/** Treść podpisu — każda gra i Katedra musi składać ją tak samo (wzór: tests/pieczec-przedmiotu.test.mjs). */
export const trescPieczeci = (t) => ['otakos-przedmiot', t.wersja, t.nr, t.katedra.nick, t.gra, t.przedmiot.id, t.skrot, t.czas].join('\n');

/** Przedmiot z katalogu: id z przestrzenią nazw, wersja, rodzaj, nazwa pl/en, źródło. Zwraca powód albo null. */
export function wadaPrzedmiotu(p) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return 'to nie jest obiekt';
    if (!ID_PRZEDMIOTU.test(p.id ?? '')) return 'id musi mieć postać „gra:nazwa”';
    if (!Number.isInteger(p.wersja) || p.wersja < 1) return 'brak wersji (liczba od 1)';
    if (!/^[a-z-]{2,24}$/.test(p.rodzaj ?? '')) return 'brak rodzaju';
    if (!p.nazwa?.pl || !p.nazwa?.en) return 'nazwa musi być po polsku i angielsku';
    if (typeof p.zrodlo !== 'string' || !p.id.startsWith(`${p.zrodlo}:`)) return 'źródło nie zgadza się z id';
    try { if (kanoniczny(p).length > MAKS_PRZEDMIOT) return `treść dłuższa niż ${MAKS_PRZEDMIOT} znaków`; } catch (e) { return e.message; }
    return null;
}

/** Kształt tokenu — bez sprawdzania podpisu. Zwraca powód albo null. */
function wadaTokenu(t) {
    if (!t || typeof t !== 'object' || t.rodzaj !== 'grv-przedmiot') return 'To nie jest token przedmiotu GRV.';
    if (t.wersja !== 1) return `Nieznana wersja pieczęci: ${String(t.wersja).slice(0, 10)}.`;
    if (!/^grv-[0-9a-f]{16}$/.test(t.nr ?? '')) return 'Zły numer pieczęci.';
    if (!ID_GRY.test(t.gra ?? '')) return 'Zły identyfikator gry.';
    if (!NICK.test(t.katedra?.nick ?? '') || typeof t.katedra?.klucz !== 'string' || t.katedra.klucz.length > 200) return 'Brak Katedry pochodzenia.';
    if (typeof t.czas !== 'string' || t.czas.length > 30 || Number.isNaN(Date.parse(t.czas))) return 'Zły czas pieczęci.';
    if (typeof t.podpis !== 'string' || t.podpis.length > 200) return 'Brak podpisu.';
    const w = wadaPrzedmiotu(t.przedmiot); return w ? `Przedmiot w tokenie: ${w}.` : null;
}

function podpisZgodny(t) {
    try {
        const k = crypto.createPublicKey({ key: Buffer.from(t.katedra.klucz, 'base64'), format: 'der', type: 'spki' });
        return k.asymmetricKeyType === 'ed25519' && crypto.verify(null, Buffer.from(trescPieczeci(t), 'utf8'), k, Buffer.from(t.podpis, 'base64'));
    } catch { return false; }
}

/**
 * @param cfg {katalog (_OtakOs_Wymiar), katalogApek, dodatki?(gra) przedmioty przyjęte w Katedrze po wydaniu gry, nick(), klucz() publiczny base64 spki, podpisz(tekst), katedra(nick) z rejestru, szyna}
 */
export function utworzPieczecie(cfg) {
    const PLIK = path.join(cfg.katalog, 'pieczecie-grv.json');
    let kolejka = Promise.resolve();
    async function wczytaj() {
        let s; try { s = await fs.readFile(PLIK, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return { pieczecie: [] }; throw e; }
        const d = JSON.parse(s); if (!Array.isArray(d?.pieczecie)) throw new Error('Rejestr pieczęci jest uszkodzony (pieczecie-grv.json) — nic nie nadpisuję.'); return d;
    }
    async function zapisz(d) { await fs.mkdir(cfg.katalog, { recursive: true }); const tmp = `${PLIK}.nowy`; await fs.writeFile(tmp, JSON.stringify(d, null, 2), 'utf8'); await fs.rename(tmp, PLIK); }

    async function katalogGry(gra) {
        if (!ID_GRY.test(gra ?? '')) throw Object.assign(new Error('Zły identyfikator gry.'), { status: 400 });
        let d; try { d = JSON.parse(await fs.readFile(path.join(cfg.katalogApek, gra, 'dist', 'grv', 'przedmioty.json'), 'utf8')); }
        catch (e) { throw Object.assign(new Error(e.code === 'ENOENT' ? `Gra „${gra}” nie wydaje katalogu przedmiotów (dist/grv/przedmioty.json).` : `Katalog przedmiotów gry „${gra}” jest nieczytelny.`), { status: 404 }); }
        if (d?.gra !== gra || !Array.isArray(d.przedmioty)) throw Object.assign(new Error(`Katalog przedmiotów gry „${gra}” jest nieczytelny.`), { status: 404 });
        const dobre = [], odrzucone = [], byly = new Set();
        // Talizmany od Stada (✓ w Izbie) żyją w Katedrze, a nie w wydanej grze: przechodzą te same sprawdziany co katalog.
        const dodatki = await Promise.resolve(cfg.dodatki?.(gra)).catch(() => null);
        for (const p of [...d.przedmioty, ...(Array.isArray(dodatki) ? dodatki : [])]) {
            const wada = wadaPrzedmiotu(p) ?? (byly.has(p.id) ? 'powtórzone id' : p.zrodlo !== gra && !p.zrodlo.startsWith(`${gra}-`) ? 'źródło z innej gry' : null);
            if (wada) odrzucone.push({ id: String(p?.id ?? '?').slice(0, 80), powod: wada }); else { byly.add(p.id); dobre.push(p); }
        }
        return { przedmioty: dobre, odrzucone };
    }

    /** Pieczętuje przedmiot z katalogu gry. Ta sama treść i ten sam klucz = ta sama pieczęć (drugi raz nic nie dokłada). */
    function pieczetuj({ gra, id } = {}) {
        const praca = kolejka.then(async () => {
            const nick = await cfg.nick(), klucz = await cfg.klucz();
            if (!nick) throw Object.assign(new Error('Katedra nie ma nicku. Ustaw go w karcie Wystawy (🪪 Wizytówka), bo pieczęć mówi, skąd pochodzi przedmiot.'), { status: 409 });
            const przedmiot = (await katalogGry(gra)).przedmioty.find((p) => p.id === id);
            if (!przedmiot) throw Object.assign(new Error('Tego przedmiotu nie ma w katalogu gry.'), { status: 404 });
            const skrot = skrotPrzedmiotu(przedmiot), d = await wczytaj();
            const jest = d.pieczecie.find((t) => t.gra === gra && t.skrot === skrot && t.katedra.nick === nick && t.katedra.klucz === klucz);
            if (jest) return { token: jest, nowa: false };
            const token = { rodzaj: 'grv-przedmiot', wersja: 1, nr: `grv-${crypto.randomBytes(8).toString('hex')}`, gra, przedmiot, katedra: { nick, klucz }, czas: new Date().toISOString(), skrot };
            token.podpis = await cfg.podpisz(trescPieczeci(token));
            if (!podpisZgodny(token)) throw new Error('Podpis nie zgadza się z kluczem publicznym tej Katedry.');
            d.pieczecie.push(token); await zapisz(d);
            await cfg.szyna?.nadaj?.({ agent: 'bilans', rodzaj: 'pieczec', tresc: `🔏 Pieczęć Katedry „${nick}”: ${przedmiot.nazwa.pl} (${gra}).`, dane: { nr: token.nr, gra, id } })?.catch?.(() => {});
            return { token, nowa: true };
        });
        kolejka = praca.catch(() => {}); return praca;
    }

    /**
     * stan: `potwierdzony` (treść cała, klucz = klucz tej Katedry w rejestrze albo nasz własny), `niepotwierdzony` (treść cała, ale
     * rejestr teraz tej Katedry nie pokazuje — gra NIE powinna go wpuszczać), `falszywy` (zmieniona treść, zły podpis, cudzy klucz).
     */
    async function sprawdz(t) {
        const falsz = (powod) => ({ stan: 'falszywy', powod });
        const wada = wadaTokenu(t); if (wada) return falsz(wada);
        if (skrotPrzedmiotu(t.przedmiot) !== t.skrot) return falsz('Treść przedmiotu zmieniono po opieczętowaniu.');
        if (!podpisZgodny(t)) return falsz('Podpis nie pasuje do pieczęci.');
        const dane = { nr: t.nr, gra: t.gra, id: t.przedmiot.id, katedra: t.katedra.nick };
        const ja = await cfg.nick();
        if (ja && t.katedra.nick === ja) return t.katedra.klucz === await cfg.klucz() ? { stan: 'potwierdzony', skad: 'ta-katedra', ...dane } : falsz('Pieczęć podaje nick tej Katedry, ale nie jej klucz.');
        let k; try { k = await cfg.katedra(t.katedra.nick); } catch (e) { return { stan: 'niepotwierdzony', powod: `Treść i podpis są zgodne, ale rejestr nie potwierdził Katedry: ${e.message}`, ...dane }; }
        return k?.klucz === t.katedra.klucz ? { stan: 'potwierdzony', skad: 'rejestr', ...dane } : falsz(`Klucz nie należy do Katedry „${t.katedra.nick}”.`);
    }

    return { katalogGry, pieczetuj, sprawdz, lista: async () => (await wczytaj()).pieczecie };
}

/** Trasy — PRZED `/api/grv/:id`. Tylko maszyna Suwerena: pieczęć to podpis Katedry. */
export function zamontujTrasyPieczeci(app, P) {
    const trasa = (f) => async (req, res) => {
        if (req.lokalny === false) return res.status(403).json({ success: false, message: 'Pieczęć Katedry działa tylko na maszynie Suwerena.' });
        try { res.json({ success: true, ...await f(req) }); } catch (e) { res.status(e.status ?? 500).json({ success: false, message: e.message }); }
    };
    app.get('/api/grv/przedmioty', trasa(async (req) => {
        const pieczecie = await P.lista(); if (!req.query.gra) return { pieczecie };
        const gra = String(req.query.gra); return { ...await P.katalogGry(gra), pieczecie: pieczecie.filter((t) => t.gra === gra) };
    }));
    app.post('/api/grv/przedmioty/pieczec', trasa((req) => P.pieczetuj({ gra: String(req.body?.gra ?? ''), id: String(req.body?.id ?? '') })));
    app.post('/api/grv/przedmioty/sprawdz', trasa((req) => P.sprawdz(req.body?.token)));
}
