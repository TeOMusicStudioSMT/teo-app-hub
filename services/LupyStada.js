/**
 * 🎁 ŁUPY STADA (Suweren 2026-12-26: „niech stado też przygotowuje przedmioty do lootu”).
 *
 * TeOgochi wymyślają talizmany do gry TeoQuest. MODEL PISZE I WYBIERA Z LIST (nazwa, opis, kształt, barwy, cechy, materiał), a LICZBY
 * LICZY GRA: ile daje cecha, wynika z rzadkości i poziomu w jednej tabeli `src/dane/lupy-zasady.json` GRY, którą most czyta w chwili
 * pracy. Rzadkość losuje kod, nie model, więc Stado nie zasypie gry legendami.
 *
 * Droga: raz na noc jeden talizman (autorzy na zmianę, tylko wykluci) albo `POST /api/teoquest/lupy/zaproponuj` → JSON, jedna poprawka
 * z listą błędów → podgląd z prawdziwej gry (`?talizman=`) → 📥 Izba zgód (źródło `lupy`, ✓/✕ także z telefonu) → ✓ dopisuje do
 * `_OtakOs_Wymiar/lupy-stada/talizmany.json` → `GET /api/teoquest/lupy`, które gra czyta przy starcie. Przyjęty talizman wypada z wrogów
 * jak każdy inny. Bez decyzji 14 dni = `wygasla`.
 */
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import crypto from 'crypto';

/** Kto projektuje i co wnosi. Kolejność = kolejność nocy. */
export const AUTORZY = { paleta: 'malarka: patrzy na kształt i barwę', pionek: 'projektant gier: myśli, komu i kiedy talizman pomoże', kronikarz: 'opowiada, skąd rzecz się wzięła', aktor: 'nadaje rzeczy charakter, jakby była postacią' };
export const WAZNOSC_DNI = 14, XP_ZA_PRZYJECIE = 15, NAJWYZEJ_CZEKA = 3;
const blad = (status, message) => Object.assign(new Error(message), { status });
const PL = /[ąćęłńóśźż]/i, HEX = /^#[0-9a-f]{6}$/i;
export const slug = (s) => String(s).toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

/** Odpowiedź modelu → talizman w kształcie gry albo lista błędów, którą model dostaje z powrotem. */
export function zlozTalizman(j, { zasady, rzadkosc, autor, znane }) {
    const b = [], ile = zasady.rzadkosci[rzadkosc].cech, napis = (v) => String(v ?? '').replace(/[<>&"]/g, '').replace(/\s+/g, ' ').trim();
    if (!j || typeof j !== 'object') return { bledy: ['to nie był obiekt JSON'] };
    const n = { pl: napis(j.nazwa_pl), en: napis(j.nazwa_en) }, o = { pl: napis(j.opis_pl), en: napis(j.opis_en) };
    for (const [k, v, od, doo] of [['nazwa_pl', n.pl, 4, 34], ['nazwa_en', n.en, 4, 34], ['opis_pl', o.pl, 15, 110], ['opis_en', o.en, 15, 110]]) if (v.length < od || v.length > doo) b.push(`${k} ma mieć od ${od} do ${doo} znaków (jest ${v.length})`);
    if (PL.test(n.en) || PL.test(o.en)) b.push('nazwa_en i opis_en mają być po angielsku'); if (/\d/.test(n.pl + o.pl + n.en + o.en)) b.push('bez cyfr: liczby liczy gra');
    if (!Object.hasOwn(zasady.ksztalty, j.ksztalt)) b.push(`ksztalt tylko z listy: ${Object.keys(zasady.ksztalty).join(', ')}`); if (!Object.hasOwn(zasady.materialy, j.material)) b.push(`material tylko z listy: ${Object.keys(zasady.materialy).join(', ')}`);
    for (const k of ['barwa', 'blask']) if (!HEX.test(String(j[k]))) b.push(`${k} ma być barwą #rrggbb`);
    const cechy = [...new Set(Array.isArray(j.cechy) ? j.cechy : [])]; if (cechy.length !== ile || cechy.some((c) => !Object.hasOwn(zasady.cechy, c))) b.push(`cechy: dokładnie ${ile} z listy: ${Object.keys(zasady.cechy).join(', ')}`);
    const id = `teoquest-stado:${slug(n.pl)}`; if (slug(n.pl).length < 3) b.push('nazwa_pl musi mieć litery'); if (znane.some((x) => x.id.split(':')[1] === slug(n.pl) || x.nazwa.pl.toLowerCase() === n.pl.toLowerCase())) b.push(`talizman „${n.pl}” już jest, wymyśl inny`);
    return b.length ? { bledy: b } : { talizman: { id, wersja: 1, rodzaj: 'talizman', nazwa: n, opis: o, rzadkosc, wyglad: { ksztalt: j.ksztalt, barwa: String(j.barwa).toLowerCase(), blask: String(j.blask).toLowerCase() }, cechy, material: j.material, zrodlo: 'stado', autor: autor.replace(/^./, (x) => x.toUpperCase()) } };
}
/** Kształt odpowiedzi dla modelu: listy zamknięte pilnuje już samo pisanie (Ollama `format`), a małemu modelowi zostaje to, co umie, czyli nazwa i opis. */
export function ksztaltTalizmanu(zasady, rzadkosc) { const s = { type: 'string' }, jeden = (o) => ({ type: 'string', enum: Object.keys(o) }), hex = { type: 'string', pattern: '^#[0-9a-f]{6}$' }, ile = zasady.rzadkosci[rzadkosc].cech, p = { nazwa_pl: s, nazwa_en: s, opis_pl: s, opis_en: s, ksztalt: jeden(zasady.ksztalty), barwa: hex, blask: hex, cechy: { type: 'array', items: jeden(zasady.cechy), minItems: ile, maxItems: ile }, material: jeden(zasady.materialy) }; return { type: 'object', properties: p, required: Object.keys(p) }; }
export function losujRzadkosc(zasady, los = Math.random) { const l = Object.entries(zasady.rzadkosci); let r = los() * l.reduce((a, [, x]) => a + x.waga, 0); return (l.find(([, x]) => (r -= x.waga) <= 0) ?? l[0])[0]; }
export function promptTalizmanu({ zasady, rzadkosc, znane, rola }) {
    const nazwy = (o) => Object.entries(o).map(([k, v]) => `${k} (${typeof v === 'string' ? v : v.nazwa.pl})`).join(', '), ile = zasady.rzadkosci[rzadkosc].cech;
    return `Wymyśl jeden talizman do gry TeoQuest: Wyprawa we Mgłę. Cztery małe Teogochi idą przez wyspy we mgle: kryształowa grań, zatoka dwóch księżyców, perłowa rafa, piaski, w których stoi czas, ruiny katedry i jej korzenie. Talizman wypada z pokonanego wroga, a stworek nosi go przy ramieniu.
Twój wkład: ${rola}.
Rzadkość jest już wylosowana: ${zasady.rzadkosci[rzadkosc].nazwa.pl}.

Oddaj SAM JSON z polami:
- "nazwa_pl": 2 do 4 słów, konkretna rzecz, nie ogólnik; "nazwa_en": ta sama nazwa po angielsku
- "opis_pl": jedno krótkie zdanie, najlepiej z małą historią albo uśmiechem; "opis_en": to samo po angielsku
- "ksztalt": jeden z: ${nazwy(zasady.ksztalty)}
- "barwa": barwa oprawy #rrggbb; "blask": barwa części, która świeci, #rrggbb, wyraźnie inna
- "cechy": lista, dokładnie ${ile} z: ${nazwy(zasady.cechy)}
- "material": z czego się go ulepsza, jeden z: ${nazwy(zasady.materialy)}
Bez cyfr w tekstach i bez nazw znanych marek i postaci. Te talizmany już są, nie powtarzaj ich: ${znane.map((x) => x.nazwa.pl).join(', ')}.`;
}
const wylowJson = (t) => { const s = String(t ?? '').replace(/<think>[\s\S]*?<\/think>/gi, ''), a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; } };

/** @param cfg {katalog, katalogGry, pisz({system, prompt, model}), model(agent), karta(agent), czyWyklute(agent), zrzut?({zapytanie, plik}), nagroda?, jajo?, teraz?, los?} */
export function utworzLupyStada(cfg) {
    const teraz = cfg.teraz ?? Date.now, PROP = path.join(cfg.katalog, 'propozycje'), ZRZUTY = path.join(cfg.katalog, 'zrzuty'), LISTA = path.join(cfg.katalog, 'talizmany.json'), USTAW = path.join(cfg.katalog, 'ustawienia.json'), pracuje = new Set();
    let kolejka = Promise.resolve(), zajete = false; const poKolei = (f) => { const p = kolejka.then(f, f); kolejka = p.catch(() => {}); return p; };
    const czas = () => new Date(teraz()).toISOString(), czytaj = async (p, zap) => { try { return JSON.parse(await fs.readFile(p, 'utf8')); } catch { return zap; } };
    async function pisz(p, o) { await fs.mkdir(path.dirname(p), { recursive: true }); const tmp = `${p}.${process.pid}.tmp`; await fs.writeFile(tmp, JSON.stringify(o, null, 2)); await fs.rename(tmp, p); }
    const zGry = (n) => { const p = path.join(cfg.katalogGry, 'src', 'dane', n); if (!fsSync.existsSync(p)) throw blad(409, `Gra TeoQuest nie ma jeszcze pliku ${n}.`); return JSON.parse(fsSync.readFileSync(p, 'utf8')); };
    const plik = (id) => { if (!/^l-[0-9a-f]{8}$/.test(String(id))) throw blad(400, 'Złe id propozycji.'); return path.join(PROP, `${id}.json`); };
    /** Przyjęte talizmany, które czyta gra. */
    const talizmany = async () => { const l = await czytaj(LISTA, []); return Array.isArray(l) ? l : []; };
    async function propozycje() {
        const w = []; for (const f of (await fs.readdir(PROP).catch(() => [])).filter((x) => /^l-[0-9a-f]{8}\.json$/.test(x))) { const p = await czytaj(path.join(PROP, f), null); if (!p) continue; if (p.stan === 'robi' && !pracuje.has(p.id)) Object.assign(p, { stan: 'blad', powod: 'przerwane: most wystartował od nowa w trakcie' }); if (p.stan === 'do_zgody' && Date.parse(p.utworzono) + WAZNOSC_DNI * 864e5 < teraz()) p.stan = 'wygasla'; w.push(p); }
        return w.sort((a, b) => String(b.utworzono).localeCompare(String(a.utworzono)));
    }
    /** Następny autor: wykluty, i taki, który najdawniej (albo wcale) nic nie zaprojektował. */
    async function nastepny(l) { const w = []; for (const a of Object.keys(AUTORZY)) if (await cfg.czyWyklute(a)) w.push(a); if (!w.length) throw blad(409, `Żaden z projektantów (${Object.keys(AUTORZY).join(', ')}) nie jest jeszcze wykluty.`); const kiedy = (a) => l.find((p) => p.autor === a)?.utworzono ?? ''; return w.sort((a, b) => kiedy(a).localeCompare(kiedy(b)))[0]; }
    async function zaproponuj({ autor = null } = {}) {
        if (zajete) throw blad(409, 'Stado właśnie projektuje talizman.'); zajete = true;
        try {
            const zasady = zGry('lupy-zasady.json'), l = await propozycje(), czekaja = l.filter((p) => p.stan === 'do_zgody'); if (czekaja.length >= NAJWYZEJ_CZEKA) throw blad(409, `W Izbie zgód czekają już ${czekaja.length} talizmany. Najpierw zdecyduj o nich.`);
            if (autor !== null && !Object.hasOwn(AUTORZY, autor)) throw blad(400, `Projektuje jeden z: ${Object.keys(AUTORZY).join(', ')}.`); const kto = autor ?? await nastepny(l); if (!(await cfg.czyWyklute(kto))) throw blad(409, `TeOgochi „${kto}” nie jest jeszcze wykluty.`);
            const znane = [...zGry('talizmany.json'), ...(await talizmany()), ...czekaja.map((p) => p.talizman)], rzadkosc = losujRzadkosc(zasady, cfg.los), id = `l-${crypto.randomBytes(4).toString('hex')}`, model = cfg.model(kto), prop = { id, autor: kto, stan: 'robi', utworzono: czas(), model, rzadkosc, talizman: null, zrzuty: [], powod: null };
            pracuje.add(id); await pisz(plik(id), prop);
            try {
                const system = `${(await cfg.karta(kto)) ?? `Jesteś ${kto}, TeOgochi Katedry OtakOS.`}\n\nTERAZ PROJEKTUJESZ PRZEDMIOT DO GRY. Odpowiadasz samym JSON-em.`, prosba = promptTalizmanu({ zasady, rzadkosc, znane, rola: AUTORZY[kto] }); let bledy = [];
                for (let i = 0; i < 2 && !prop.talizman; i++) { const w = zlozTalizman(wylowJson(await cfg.pisz({ system, model, ksztalt: ksztaltTalizmanu(zasady, rzadkosc), prompt: bledy.length ? `${prosba}\n\nPOPRZEDNIA ODPOWIEDŹ MIAŁA BŁĘDY: ${bledy.join('; ')}. Popraw je i oddaj cały JSON jeszcze raz.` : prosba })), { zasady, rzadkosc, autor: kto, znane }); if (w.talizman) prop.talizman = w.talizman; else bledy = w.bledy; }
                if (!prop.talizman) throw new Error(`model dwa razy nie oddał poprawnego talizmanu: ${bledy.join('; ')}`);
                if (cfg.zrzut) try { prop.zrzuty = [await cfg.zrzut({ zapytanie: `talizman=${encodeURIComponent(JSON.stringify(prop.talizman))}`, plik: path.join(ZRZUTY, `${id}.png`) })]; } catch (e) { prop.uwagaZrzutu = `bez podglądu: ${e.message}`; }
                prop.stan = 'do_zgody';
            } catch (e) { Object.assign(prop, { stan: 'blad', powod: e.message }); } finally { pracuje.delete(id); }
            await pisz(plik(id), prop); return prop;
        } finally { zajete = false; }
    }
    const decyduj = (id, akcja, { powod = null } = {}) => poKolei(async () => {
        const prop = (await propozycje()).find((p) => p.id === id); plik(id); if (!prop) throw blad(404, 'Nie ma takiej propozycji.'); if (prop.stan !== 'do_zgody') return { stan: prop.stan, juz: true }; if (!['przyjmij', 'odrzuc'].includes(akcja)) throw blad(400, `Nieznana akcja „${akcja}”.`);
        const tak = akcja === 'przyjmij', o = prop.talizman; if (tak) { const l = await talizmany(); if (!l.some((x) => x.id === o.id)) await pisz(LISTA, [...l, o]); } Object.assign(prop, { stan: tak ? 'przyjeta' : 'odrzucona', decyzja: { kiedy: czas(), powod: powod ? String(powod).slice(0, 500) : null } }); await pisz(plik(id), prop);
        try { await cfg.jajo?.decyzja?.({ zrodlo: 'lupy', obiekt: id, tytul: `Talizman „${o.nazwa.pl}” od ${prop.autor}`, werdykt: tak ? 'zatwierdz' : 'odrzuc', opis: o.opis.pl, ...(powod ? { uwagi: powod } : {}) }); if (tak) { await cfg.nagroda?.({ id: prop.autor, xp: XP_ZA_PRZYJECIE, klucz: `lupy:${id}`, powod: `Talizman do TeoQuest: ${o.nazwa.pl}` }); await cfg.jajo?.wiesc?.({ tresc: `🎁 „${o.nazwa.pl}” od ${prop.autor} trafia do łupów TeoQuest.`, rodzaj: 'lupy', skad: 'Łupy Stada' }); } } catch { /* JaJo i XP są opcjonalne */ }
        return { stan: prop.stan };
    });
    const zrodloIzby = { id: 'lupy', emoji: '🎁', nazwa: 'Łupy Stada (TeoQuest)', czekajace: async () => { let z = null; try { z = zGry('lupy-zasady.json'); } catch { /* gra przeniesiona: karta bez opisów cech */ } return (await propozycje()).filter((p) => p.stan === 'do_zgody').map((p) => ({ id: p.id, kiedy: p.utworzono, tytul: `Talizman „${p.talizman.nazwa.pl}” od ${p.autor}`, opis: [`${z?.rzadkosci[p.rzadkosc]?.nazwa.pl ?? p.rzadkosc}: ${p.talizman.cechy.map((c) => z?.cechy[c]?.nazwa.pl ?? c).join(', ')}`, p.talizman.opis.pl, `po angielsku: ${p.talizman.nazwa.en}`, p.uwagaZrzutu].filter(Boolean).join(' · '), obrazy: p.zrzuty.filter((x) => fsSync.existsSync(x)), akcje: [{ id: 'przyjmij', etykieta: '✓ do łupów', zdalnie: true }, { id: 'odrzuc', etykieta: '✕ odrzuć', zdalnie: true }] })); }, decyduj };
    /** 🌙 Raz na noc, między 3 a 7: najwyżej jeden talizman. */
    async function nocnyPrzebieg() { const u = { wlaczony: true, ostatniaNoc: null, ...(await czytaj(USTAW, {})) }, d = new Date(teraz()), dzis = d.toISOString().slice(0, 10); if (!u.wlaczony || u.ostatniaNoc === dzis || d.getHours() < 3 || d.getHours() >= 7) return null; await pisz(USTAW, { ...u, ostatniaNoc: dzis }); try { return await zaproponuj(); } catch (e) { return { blad: e.message }; } }
    const startPetli = () => (process.env.OTAKOS_LUPY_STADA === '0' ? null : setInterval(() => { nocnyPrzebieg().catch(() => {}); }, 10 * 60_000));
    /** Przyjęte talizmany w kształcie, który Katedra pieczętuje (portal do innej gry). */
    const przedmioty = async () => (await talizmany()).map((x) => ({ ...x, zrodlo: 'teoquest-stado' }));
    return { talizmany, przedmioty, propozycje, zaproponuj, decyduj, zrodloIzby, nocnyPrzebieg, startPetli };
}
/** Trasy (Straż `/api/teoquest/`: maszyna; z telefonu decyzje idą przez Izbę zgód). */
export function zamontujTrasyLupow(app, L) {
    const odp = (res, p) => p.then((d) => res.json({ success: true, ...d })).catch((e) => res.status(e.status ?? 500).json({ success: false, message: e.message }));
    app.get('/api/teoquest/lupy', (_req, res) => odp(res, L.talizmany().then((talizmany) => ({ talizmany }))));
    app.get('/api/teoquest/lupy/propozycje', (_req, res) => odp(res, L.propozycje().then((propozycje) => ({ propozycje }))));
    app.post('/api/teoquest/lupy/zaproponuj', (req, res) => odp(res, L.zaproponuj({ autor: req.body?.autor ?? null }).then((propozycja) => ({ propozycja }))));
}
