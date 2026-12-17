/**
 * 🎭 Postacie Budowniczego — „postać tygodnia” w istniejącym pokoju RooM (Suweren 2026-12-17: „nowe postacie, które mogą się
 * pojawiać w roomach i zaczepiać kontestanta zbędnymi wskazówkami… lub prowadzić przez nowy quest”).
 *
 * Dwa rodzaje, na zmianę:
 *   🃏 zaczepiacz  — 3 krótkie kwestie: zabawnie bezużyteczne rady. Nie mówi nic o wyjściu (karta roli tego pilnuje;
 *                    kod sprawdza tylko długość, bo „czy kłamie” nie da się sprawdzić automatem — ocenia Suweren w Izbie).
 *   🧭 przewodnik  — prowadzi przez zagadki, które W POKOJU NAPRAWDĘ SĄ: każdy krok wskazuje id obiektu z akcją
 *                    (kod odrzuca krok o obiekcie, którego nie ma), kolejność kroków = kolejność questa.
 *
 * ⚠️ Gra przyjmuje postać tylko jako bryłę ze Składnicy (`skladnica:bryly/…`) — obsada = bryły postaci, które JUŻ stoją
 *    w pokojach tego świata (akcja `dialog`), więc gra na pewno je wczyta. Świat bez żadnej postaci = odmowa wprost.
 * ⚠️ Miejsce liczy `bledyMiejsca` Stada; obrys postaci jest PRZYBLIŻONY (0,6 × 0,6 wysokości — bryła postaci rzadko jest
 *    szersza), a do każdego obiektu bez akcji trzyma ≥ 1 m od środka, bo jego obrysu tu nie znamy.
 * ⚠️ Zapis po ✓: najpierw dialog do `dialogi.json` świata (public i dist — walidator pokoju sprawdza, że dialog istnieje),
 *    potem `Pokoje.zapisz` z `wersjaBazowa`; pokój zmienił się w międzyczasie (409) = dialog cofnięty, propozycja „wygasła”.
 */
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import crypto from 'crypto';
import { bledyMiejsca } from './StadoSwiatow.js';
import { podmien } from './PokojeSwiatow.js';

export const RODZAJE = ['zaczepiacz', 'przewodnik'];
const MECH = new Set(['zagadka', 'pokretlo', 'kurs', 'receptura', 'znicz', 'skarb', 'lustra', 'przejscie', 'wskazowka']);
const blad = (kod, message, dodatki = {}) => Object.assign(new Error(message), { kod, ...dodatki });
const napis = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const slug = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'postac';

/** Obiekty pokoju, przez które przewodnik może prowadzić (z akcją gry, nie rozmowy) — czyste. */
export function celeQuestu(m) {
    return (m.obiekty ?? []).filter((o) => o.akcja && MECH.has(o.akcja.rodzaj)).map((o) => ({ id: o.id, nazwa: o.nazwa, rodzaj: o.akcja.rodzaj, wymaga: o.akcja.wymaga ?? [], daje: o.akcja.daje ?? null }));
}

/** Obsada świata: bryły postaci z rozmową w pokojach świata, bez dubli — czyste. */
export function obsadaZPokojow(manifesty) {
    const mapa = new Map();
    for (const m of manifesty) for (const o of m.obiekty ?? []) if (o.akcja?.rodzaj === 'dialog' && o.bryla && !mapa.has(o.bryla)) mapa.set(o.bryla, { bryla: o.bryla, nazwa: o.nazwa, wysokosc: Number(o.wysokosc) || 1.8 });
    return [...mapa.values()];
}

export function promptPostaci({ rodzaj, m, obsada, cele }) {
    return [
        `Pokój „${m.nazwa}” gry RooM Companion. Tworzysz JEDNĄ nową postać rodzaju: ${rodzaj === 'zaczepiacz' ? '🃏 ZACZEPIACZ — zaczepia gracza zabawnie bezużytecznymi radami (nic o wyjściu, nic fałszywego o zagadkach)' : '🧭 PRZEWODNIK — prowadzi gracza przez zagadki tego pokoju po kolei'}.`,
        `WYGLĄD wybierz z listy (numer): ${obsada.map((o, i) => `${i + 1}. ${o.nazwa}`).join('; ')}`,
        rodzaj === 'przewodnik' ? `ZAGADKI POKOJU (id — nazwa — rodzaj): ${cele.map((c) => `${c.id} — ${c.nazwa} — ${c.rodzaj}${c.wymaga.length ? ` (wymaga: ${c.wymaga.join(', ')})` : ''}`).join('; ')}` : null,
        rodzaj === 'przewodnik'
            ? 'Oddaj TYLKO JSON: {"imie": "2–30 znaków", "wyglad": <numer>, "powitanie": "do 200 znaków", "kroki": [{"cel": "<id z listy zagadek>", "tekst": "do 200 znaków"}] } — 2–5 kroków w kolejności, w jakiej gracz ma je robić.'
            : 'Oddaj TYLKO JSON: {"imie": "2–30 znaków", "wyglad": <numer>, "powitanie": "do 200 znaków", "kwestie": ["do 200 znaków", "…", "…"] } — dokładnie 3 kwestie.',
    ].filter(Boolean).join('\n');
}

/** Sprawdza postać modelu — czyste (test). */
export function sprawdzPostac(s, { rodzaj, obsada, cele }) {
    const bledy = [];
    if (!s || typeof s !== 'object') return { postac: null, bledy: ['odpowiedź nie jest obiektem JSON'] };
    const imie = napis(s.imie, 30), powitanie = napis(s.powitanie, 200);
    const nr = Number(s.wyglad);
    if (imie.length < 2) bledy.push('imie: 2–30 znaków');
    if (powitanie.length < 5) bledy.push('powitanie: 5–200 znaków');
    if (!Number.isInteger(nr) || nr < 1 || nr > obsada.length) bledy.push(`wyglad: numer 1–${obsada.length}`);
    let kwestie = [], kroki = [];
    if (rodzaj === 'zaczepiacz') {
        kwestie = (Array.isArray(s.kwestie) ? s.kwestie : []).map((k) => napis(k, 200)).filter((k) => k.length >= 5);
        if (kwestie.length !== 3) bledy.push('kwestie: dokładnie 3, każda 5–200 znaków');
    } else {
        const ids = new Set(cele.map((c) => c.id));
        kroki = (Array.isArray(s.kroki) ? s.kroki : []).map((k) => ({ cel: String(k?.cel ?? ''), tekst: napis(k?.tekst, 200) }));
        if (kroki.length < 2 || kroki.length > 5) bledy.push('kroki: 2–5');
        for (const k of kroki) {
            if (!ids.has(k.cel)) bledy.push(`krok o „${k.cel}”: takiej zagadki w pokoju nie ma`);
            if (k.tekst.length < 5) bledy.push(`krok o „${k.cel}”: tekst 5–200 znaków`);
        }
    }
    if (bledy.length) return { postac: null, bledy };
    return { postac: { rodzaj, imie, powitanie, wyglad: obsada[nr - 1], kwestie, kroki }, bledy: [] };
}

/** Dialog gry z postaci — czyste. Zaczepiacz: łańcuch kwestii; przewodnik: krok po kroku. */
export function dialogPostaci(p) {
    const wezly = {};
    const lista = p.rodzaj === 'zaczepiacz' ? p.kwestie : p.kroki.map((k) => k.tekst);
    wezly.a = { tekst: p.powitanie, opcje: [{ tekst: p.rodzaj === 'zaczepiacz' ? 'No słucham…' : 'Prowadź.', dalej: 'k1' }, { tekst: 'Bywaj.', dalej: null }] };
    lista.forEach((t, i) => {
        const ostatni = i === lista.length - 1;
        wezly[`k${i + 1}`] = { tekst: t, opcje: ostatni ? [{ tekst: p.rodzaj === 'zaczepiacz' ? 'Eee… dzięki?' : 'Dzięki!', dalej: null }] : [{ tekst: p.rodzaj === 'zaczepiacz' ? 'Coś jeszcze?' : 'A potem?', dalej: `k${i + 2}` }, { tekst: 'Bywaj.', dalej: null }] };
    });
    return { kto: p.imie, start: 'a', wezly };
}

/** Wolne miejsce dla postaci: siatka od środka na zewnątrz — czyste. */
export function miejscePostaci(m, wyglad, id) {
    const h = wyglad.wysokosc;
    const obrysy = new Map([[wyglad.bryla, { min: [-0.3, 0, -0.3], max: [0.3, 1, 0.3] }]]);
    const pX = m.wymiary.x / 2 - 1, pZ = m.wymiary.z / 2 - 1;
    const punkty = [];
    for (let x = -pX; x <= pX; x += 0.5) for (let z = -pZ; z <= pZ; z += 0.5) punkty.push([Math.round(x * 100) / 100, Math.round(z * 100) / 100]);
    punkty.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    for (const [x, z] of punkty) {
        const o = { id, nazwa: id, bryla: wyglad.bryla, ksztalt: null, kolor: null, poz: [x, 0, z], obrot: Math.round(Math.atan2(m.start.x - x, m.start.z - z) * 180 / Math.PI), wysokosc: h, kolizja: true };
        if (bledyMiejsca(o, m, obrysy).length) continue;
        if ([...(m.obiekty ?? []), ...(m.skarby ?? [])].some((e) => !e.akcja && Math.hypot(e.poz[0] - x, e.poz[2] - z) < 1)) continue;
        return o;
    }
    return null;
}

/** @param {{ katalog: string, gra: string, pokoje: any, pisz: Function, pokojeSwiata: (s:string)=>Promise<string[]>, szyna?: any, teraz?: () => Date }} cfg */
export function utworzPostacie(cfg) {
    const PROP = path.join(cfg.katalog, 'postacie');
    const teraz = cfg.teraz ?? (() => new Date());
    let kolejka = Promise.resolve();
    const poKolei = (fn) => { const ta = kolejka.catch(() => {}).then(fn); kolejka = ta.catch(() => {}); return ta; };
    const czytajJson = async (p, dom) => { try { return JSON.parse(await fs.readFile(p, 'utf8')); } catch { return dom; } };
    async function zapiszJson(p, v) {
        await fs.mkdir(path.dirname(p), { recursive: true });
        const tmp = `${p}.${process.pid}.${Date.now()}.tmp`;
        await fs.writeFile(tmp, `${JSON.stringify(v, null, 2)}\n`);
        await podmien(tmp, p);
    }
    const plikProp = (id) => path.join(PROP, `${id}.json`);
    const plikiDialogow = (swiat) => [path.join(cfg.gra, 'public', 'swiaty', swiat, 'dialogi.json'), path.join(cfg.gra, 'dist', 'swiaty', swiat, 'dialogi.json')].filter((p, i) => i === 0 || fsSync.existsSync(path.dirname(p)));

    async function propozycje() {
        const out = [];
        for (const f of await fs.readdir(PROP).catch(() => [])) if (f.endsWith('.json')) { const p = await czytajJson(path.join(PROP, f), null); if (p) out.push(p); }
        return out.sort((a, b) => String(b.utworzono).localeCompare(String(a.utworzono)));
    }

    /** Nowa postać do pokoju → propozycja `do_zgody`. `rodzaj` domyślnie na zmianę. */
    async function zaproponuj({ swiat = null, pokoj = null, rodzaj = null, model, karta }) {
        const wszystkie = await propozycje();
        if (wszystkie.some((p) => p.stan === 'do_zgody')) throw blad(409, 'postać czeka już w Izbie — jedna naraz');
        const r = RODZAJE.includes(rodzaj) ? rodzaj : RODZAJE[wszystkie.length % 2];
        swiat ||= 'one-jo-puso';
        const idPokojow = await cfg.pokojeSwiata(swiat);
        if (!idPokojow.length) throw blad(404, `świat ${swiat} nie ma pokojów`);
        const manifesty = [];
        for (const id of idPokojow) { const o = await cfg.pokoje.pokoj(swiat, id).catch(() => null); if (o?.manifest) manifesty.push({ ...o.manifest, _wersja: o.wersja }); }
        const obsada = obsadaZPokojow(manifesty);
        if (!obsada.length) throw blad(409, `w świecie ${swiat} nie stoi żadna postać z bryłą — nie mam w co ubrać nowej`);
        let kandydaci = pokoj ? manifesty.filter((m) => m.id === pokoj) : manifesty;
        if (r === 'przewodnik') kandydaci = kandydaci.filter((m) => celeQuestu(m).filter((c) => c.rodzaj !== 'wskazowka').length >= 2);
        if (!kandydaci.length) throw blad(409, pokoj ? `pokój ${pokoj} nie nadaje się dla rodzaju „${r}”` : `żaden pokój świata ${swiat} nie ma 2 zagadek dla przewodnika`);
        const m = kandydaci[wszystkie.length % kandydaci.length];
        const cele = celeQuestu(m).filter((c) => c.rodzaj !== 'wskazowka');
        const id = `bp-${crypto.randomBytes(4).toString('hex')}`;
        const prop = { id, rodzaj: r, swiat, pokoj: m.id, nazwaPokoju: m.nazwa, bazaWersji: m._wersja, stan: 'robi', utworzono: teraz().toISOString(), model, postac: null, obiekt: null, dialogId: null, dialog: null, powod: null };
        await zapiszJson(plikProp(id), prop);
        try {
            let prompt = promptPostaci({ rodzaj: r, m, obsada, cele }), bledy = [];
            for (let proba = 0; proba < 2 && !prop.postac; proba++) {
                const tekst = await cfg.pisz({ system: karta, prompt, model });
                const t = String(tekst ?? '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```(?:json)?/gi, '');
                let surowy = null; const a = t.indexOf('{'), b = t.lastIndexOf('}');
                if (a >= 0 && b > a) { try { surowy = JSON.parse(t.slice(a, b + 1)); } catch { /* zły JSON */ } }
                const w = sprawdzPostac(surowy, { rodzaj: r, obsada, cele });
                if (w.postac) prop.postac = w.postac; else { bledy = w.bledy; prompt += `\n\nPOPRZEDNIA POSTAĆ ODPADŁA: ${bledy.join('; ')}. Popraw i oddaj sam JSON.`; }
            }
            if (!prop.postac) throw blad(422, `model dwa razy nie oddał dobrej postaci: ${bledy.join('; ')}`);
            const dialogId = `bud-${slug(prop.postac.imie)}-${id.slice(3, 7)}`;
            const obiekt = miejscePostaci(m, prop.postac.wyglad, dialogId);
            if (!obiekt) throw blad(409, `nie znalazłem wolnego miejsca w pokoju ${m.nazwa}`);
            Object.assign(obiekt, { nazwa: prop.postac.imie, akcja: { rodzaj: 'dialog', dialog: dialogId } });
            Object.assign(prop, { dialogId, dialog: dialogPostaci(prop.postac), obiekt, stan: 'do_zgody' });
            await cfg.szyna?.nadaj?.({ agent: 'Budowniczy Pokojów', rodzaj: 'praca', tresc: `🎭 ${r === 'zaczepiacz' ? '🃏' : '🧭'} ${prop.postac.imie} chce zamieszkać w ${m.nazwa} — czeka w 📥 Izbie zgód.` })?.catch?.(() => {});
        } catch (e) { Object.assign(prop, { stan: 'blad', powod: e.message }); }
        await zapiszJson(plikProp(id), prop);
        return { propozycja: prop };
    }

    function decyduj(id, akcja, { powod = null } = {}) {
        if (!/^bp-[a-f0-9]{8}$/.test(String(id))) throw blad(400, 'Złe id postaci.');
        return poKolei(async () => {
            const prop = await czytajJson(plikProp(id), null);
            if (!prop) throw blad(404, 'Nie ma takiej postaci.');
            if (prop.stan !== 'do_zgody') return { stan: prop.stan, juz: true };
            const decyzja = { kiedy: teraz().toISOString(), powod: powod ? String(powod).slice(0, 500) : null };
            if (akcja === 'odrzuc') Object.assign(prop, { stan: 'odrzucona', decyzja });
            else if (akcja === 'przyjmij') {
                const pliki = plikiDialogow(prop.swiat);
                const stare = await Promise.all(pliki.map((p) => czytajJson(p, {})));
                for (let i = 0; i < pliki.length; i++) await zapiszJson(pliki[i], { ...stare[i], [prop.dialogId]: prop.dialog });
                try {
                    const odczyt = await cfg.pokoje.pokoj(prop.swiat, prop.pokoj);
                    const po = { ...odczyt.manifest, obiekty: [...odczyt.manifest.obiekty, prop.obiekt] };
                    const w = await cfg.pokoje.zapisz(prop.swiat, prop.pokoj, po, { wersjaBazowa: prop.bazaWersji, autor: 'budowniczy', opis: `🎭 ${prop.postac.imie} (${prop.rodzaj})` });
                    Object.assign(prop, { stan: 'przyjeta', decyzja, wersja: w.wersja });
                } catch (e) {
                    for (let i = 0; i < pliki.length; i++) await zapiszJson(pliki[i], stare[i]);   // dialog bez postaci nie zostaje
                    Object.assign(prop, { stan: e.kod === 409 ? 'wygasla' : 'blad', powod: e.kod === 409 ? 'pokój zmienił się od propozycji — poproś o nową' : `pokój jej nie przyjął: ${e.message}`, bledy: e.bledy ?? [] });
                    await zapiszJson(plikProp(id), prop);
                    throw blad(e.kod ?? 500, prop.powod);
                }
            } else throw blad(400, `Nieznana akcja „${akcja}”.`);
            await zapiszJson(plikProp(id), prop);
            return { stan: prop.stan };
        });
    }

    const zrodloIzby = {
        id: 'budowniczy-postacie', emoji: '🎭', nazwa: 'Postacie Budowniczego',
        czekajace: async () => (await propozycje()).filter((p) => p.stan === 'do_zgody').map((p) => ({
            id: p.id, kiedy: p.utworzono, tytul: `🎭 ${p.rodzaj === 'zaczepiacz' ? '🃏 Zaczepiacz' : '🧭 Przewodnik'} ${p.postac.imie} → ${p.nazwaPokoju} (${p.swiat})`,
            opis: [p.postac.powitanie, ...(p.rodzaj === 'zaczepiacz' ? p.postac.kwestie : p.postac.kroki.map((k, i) => `${i + 1}. [${k.cel}] ${k.tekst}`))].join(' · ').slice(0, 700),
            obrazy: [],
            akcje: [{ id: 'przyjmij', etykieta: '✓ wpuść', zdalnie: true }, { id: 'odrzuc', etykieta: '✕ odrzuć', zdalnie: true }],
        })),
        decyduj: (id, akcja, o) => decyduj(id, akcja, o),
    };
    return { zaproponuj, decyduj, propozycje, zrodloIzby };
}

export default { utworzPostacie, sprawdzPostac, dialogPostaci, miejscePostaci, celeQuestu, obsadaZPokojow, promptPostaci, RODZAJE };
