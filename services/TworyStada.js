/**
 * 📎 TWORY STADA (Suweren 2027-01-02: „Spinacz = Stado Katedry”; projekt `docs/designs/twor-stada-asset-grv.md`, krok 2).
 *
 * Wygrana partia → odcisk (services/OdciskPartii.js, most sam odtwarza zapis) → jeden artefakt:
 *   METRYKA   liczy KOD z cech partii: przedmiot, tworzywo, rozmiar, skaza, cechy 0–10, rzadkość, barwy. Ten sam odcisk = ta sama metryka.
 *   NAZWA     i dwa zdania historii pisze Pionek (lokalny model), tylko z faktów metryki. Zła odpowiedź = jedna poprawka z listą błędów.
 *   OBRAZ     maluje Paleta (FLUX lokalnie); prośbę układa kod, ziarno bierze się z odcisku. Gdy się nie uda, twór czeka bez obrazu.
 *   ✓         Suwerena w 📥 Izbie zgód (źródło `twory`, też z telefonu) → wpis `narodziny` w podpisanej księdze `twory-grv.json`.
 *
 * Najwyżej 3 dziennie, jeden na odcisk, bez kosztu w GRV. Odrzucony odcisk nie wraca. Księga to łańcuch skrótów z podpisem ed25519,
 * jak `StatkiGrv.js`; przerobiony plik = odmowa. Twór przyjęty bez obrazu można domalować: wpis `obraz`, raz. Sprzedaż (akt własności, 10% tantiem) to krok 3.
 */
import crypto from 'crypto';
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';

export const DZIENNIE = 3, TANTIEMY_PROCENT = 10, XP = { pionek: 15, paleta: 10 }, ID = /^twor-[0-9a-f]{12}$/;
const blad = (status, message, kod) => Object.assign(new Error(message), { status, ...(kod ? { kod } : {}) });
const w2 = (pl, en) => ({ pl, en });

/** Listy zamknięte. Potem opis dla pędzla, a przy przedmiotach jeszcze rdzeń słowa, który musi paść w nazwie. */
const PRZEDMIOTY = {
    sprezyna: [[w2('zegarek na sprężynie', 'spring-driven watch'), 'an ornate spring-driven pocket watch with its coil showing', 'zegar'], [w2('pozytywka', 'music box'), 'a small wind-up music box with a brass key', 'pozytywk'], [w2('skaczący guzik', 'jumping button'), 'a round brass button sitting on a tiny coiled spring', 'guzik']],
    magnes: [[w2('kompas', 'compass'), 'an old explorer compass with a horseshoe magnet instead of a needle', 'kompas'], [w2('podkowa', 'horseshoe'), 'a lucky horseshoe magnet with painted red tips', 'podk'], [w2('latarnia', 'lantern'), 'a hand lantern whose light is held between two magnet poles', 'latar']],
    katapulta: [[w2('łyżka miotacza', 'launcher’s spoon'), 'a ceremonial silver catapult spoon with a carved wooden handle', 'łyż'], [w2('kieszonkowa proca', 'pocket slingshot'), 'a tiny folding slingshot made like a jewel', 'proc'], [w2('gwizdek startowy', 'launch whistle'), 'a launch whistle shaped like a small catapult', 'gwizd']],
    zapadnia: [[w2('szkatułka bez dna', 'bottomless casket'), 'a small open casket with a starry night sky inside instead of a bottom', 'szkatuł'], [w2('klucz do podłogi', 'floor key'), 'an old key whose bow is a tiny trapdoor', 'klucz'], [w2('dzwonek ciszy', 'bell of silence'), 'a hand bell with a little hinged trapdoor instead of a clapper', 'dzwon']],
};
const TWORZYWA = { warsztat: [w2('mosiądz i orzech', 'brass and walnut'), 'polished brass and dark walnut wood'], kanion: [[w2('mosiądz i turkusowy mech', 'brass and turquoise moss'), 'brass overgrown with turquoise moss and violet rock'], [w2('mosiądz i zielony mech', 'brass and green moss'), 'brass overgrown with green moss and purple rock'], [w2('mosiądz i bursztynowy mech', 'brass and amber moss'), 'brass overgrown with amber moss and rose rock']] };
const SKAZY = { samowystrzal: [w2('wgniecenie po locie', 'a dent from a flight'), 'one dent on its side'], przejechany: [w2('ślad małego czerwonego buta', 'a small red boot mark'), 'a faint small red boot print on it'], sklejony: [w2('zawsze ciągnie w jedną stronę', 'always pulls to one side'), 'leaning slightly to one side'], oberwal: [w2('drzazga ze skrzyni', 'a splinter from a crate'), 'a wooden splinter stuck in its edge'], wpadl: [w2('pył z drugiej strony dziury', 'dust from the far side of the hole'), 'a dusting of glowing star dust'], stracony: [w2('przygięty czubek', 'a bent tip'), 'a bent tip'], zerwana: [w2('pęknięcie zalane złotem', 'a crack filled with gold'), 'a thin crack repaired with gold'], pudlo: [w2('rysa', 'a scratch'), 'one long scratch'], brak: [w2('bez skazy', 'flawless'), 'flawless surface'] };
const ROZMIARY = [[15, w2('drobiazg', 'trinket')], [27, w2('podręczny', 'handheld')], [Infinity, w2('spory', 'hefty')]];
export const RZADKOSCI = { pospolity: w2('pospolity', 'common'), rzadki: w2('rzadki', 'rare'), epicki: w2('epicki', 'epic'), legendarny: w2('legendarny', 'legendary') };
const BARWY = { warsztat: ['#ffcf6b', '#e39a3c', '#c7633a'], kanion: ['#46c9b0', '#7fce74', '#f0a848'] };
const zacisk = (x, a, b) => Math.min(b, Math.max(a, x));

/** Cechy partii → metryka tworu. Czysta funkcja: bez modelu i losowości. */
export function metryka(o) {
    const c = o.cechy, n = (i) => parseInt(o.skrot.slice(i * 2, i * 2 + 2), 16), wpadek = Object.values(c.wpadki).reduce((a, b) => a + b, 0), zabawki = c.skrzynka.filter((x) => x !== 'sprezyna'), glowna = zabawki.length ? zabawki[n(20) % zabawki.length] : 'sprezyna';
    const [przedmiot, pedzelP, rdzen] = PRZEDMIOTY[glowna][n(21) % 3], ost = c.pietra.at(-1) ?? 0, [tworzywo, pedzelT] = c.plansza === 'kanion' ? TWORZYWA.kanion[ost] : TWORZYWA.warsztat;
    const [skaza, pedzelS] = SKAZY[Object.keys(SKAZY).find((k) => c.wpadki[k]) ?? (c.zerwane ? 'zerwana' : c.pudla ? 'pudlo' : 'brak')];
    const punkty = (c.spokoj === 100 ? 2 : 0) + (c.pudla === 0 ? 2 : 0) + (wpadek === 0 ? 1 : 0) + Math.min(3, c.polaczone) + Math.min(3, c.idealne);
    return { rodzaj: 'artefakt', przedmiot, tworzywo, skaza, rozmiar: ROZMIARY.find(([x]) => c.zadania <= x)[1], rzadkosc: punkty >= 9 ? 'legendarny' : punkty >= 7 ? 'epicki' : punkty >= 4 ? 'rzadki' : 'pospolity',
        cechy: { spokoj: Math.round(c.spokoj / 10), spryt: zacisk(1 + c.polaczone * 2 + c.idealne, 1, 10), hart: zacisk(1 + (c.pudla + wpadek) * 2 + c.zerwane, 1, 10) },
        barwy: c.pietra.map((p, i) => BARWY[c.plansza][c.plansza === 'kanion' ? p : i]), pedzel: [pedzelP, pedzelT, pedzelS].join(', '), rdzen };
}
export const ksztaltOpisu = { type: 'object', properties: Object.fromEntries(['nazwa_pl', 'nazwa_en', 'historia_pl', 'historia_en'].map((k) => [k, { type: 'string' }])), required: ['nazwa_pl', 'nazwa_en', 'historia_pl', 'historia_en'] };
const GDZIE = { warsztat: 'warsztat na wyspie nad kanionem', kanion: 'kanion bez grawitacji, trzy piętra dryfujących skał' }, PULAPKI = { sprezyna: 'sprężyna', magnes: 'magnes', katapulta: 'katapulta', zapadnia: 'zapadnia' };
const PRZYGODY = { samowystrzal: 'Robot wystrzelił sam siebie', przejechany: 'Pętla przebiegła po Robocie', sklejony: 'Robot przykleił się do magnesu', oberwal: 'na Robota spadła skrzynia', wpadl: 'Robot wpadł we własną dziurę', stracony: 'Pętla wylądowała Robotowi na głowie' };
export function promptOpisu({ m, cechy, znane }) {
    const przygody = Object.keys(cechy.wpadki).map((k) => PRZYGODY[k]).filter(Boolean);
    return `Złota Pauza to gra o Robocie, który łapie zabiegany wielki spinacz zwany Pętlą, a potem siada i nic nie robi. Po wygranej partii zostaje jedna mała rzecz. Nadaj jej nazwę i napisz o niej dwa krótkie zdania, jak na karteczce w muzeum.

FAKTY:
- rzecz: ${m.przedmiot.pl} (${m.przedmiot.en})
- zrobiona z: ${m.tworzywo.pl} (${m.tworzywo.en})
- znak szczególny: ${m.skaza.pl} (${m.skaza.en})
- znaleziona: ${GDZIE[cechy.plansza]}
- co się działo w partii: ${przygody.length ? przygody.join(', ') : 'poszło gładko'}

PRZYKŁAD dla innej rzeczy (naparstek z cyny, przypalony brzeg, partia z pożarem czajnika):
{"nazwa_pl": "Naparstek Gorącej Herbaty", "nazwa_en": "Thimble of Hot Tea", "historia_pl": "Leżał obok czajnika, kiedy wszystko się przypaliło. Od tamtej pory jest zawsze trochę ciepły.", "historia_en": "It lay beside the kettle when everything got burnt. It has been slightly warm ever since."}

Oddaj SAM JSON z tymi samymi czterema polami, o rzeczy z FAKTÓW:
- w nazwie ma paść, co to za rzecz, i jedno zaskakujące słowo; najwyżej cztery słowa
- pierwsze zdanie: jeden fakt z partii; drugie: jedna drobna dziwność tej rzeczy, lekko i z uśmiechem
- każde zdanie do piętnastu słów, zwykłym językiem; angielski znaczy to samo co polski
Bez cyfr, bez marek i znanych postaci, bez obietnic, że rzecz coś daje w grze.${znane.length ? ` Te nazwy są już zajęte: ${znane.join(', ')}.` : ''}`;
}
/** Odpowiedź modelu → nazwa i historia albo lista błędów, którą model dostaje z powrotem. */
const zdan = (t) => t.split(/[.!?…]+(?:\s|$)/).filter((x) => x.trim()).length;
export function zlozOpis(j, { znane = [], rdzen = null } = {}) {
    if (!j || typeof j !== 'object') return { bledy: ['to nie był obiekt JSON'] }; const b = [], t = (v) => String(v ?? '').replace(/[<>&]/g, '').replace(/\s+/g, ' ').trim(), nazwa = w2(t(j.nazwa_pl), t(j.nazwa_en)), historia = w2(t(j.historia_pl), t(j.historia_en));
    for (const [k, v, od, doo] of [['nazwa_pl', nazwa.pl, 4, 40], ['nazwa_en', nazwa.en, 4, 40], ['historia_pl', historia.pl, 40, 210], ['historia_en', historia.en, 40, 210]]) if (v.length < od || v.length > doo) b.push(`${k} ma mieć od ${od} do ${doo} znaków (jest ${v.length})`);
    if (/[ąćęłńóśźż]/i.test(nazwa.en + historia.en)) b.push('pola _en mają być po angielsku'); if (zdan(historia.pl) > 2 || zdan(historia.en) > 2) b.push('historia ma mieć najwyżej dwa krótkie zdania'); if (rdzen && !nazwa.pl.toLowerCase().includes(rdzen)) b.push(`nazwa_pl ma mówić, co to za rzecz (słowo na „${rdzen}…”)`); if (/\d/.test(nazwa.pl + nazwa.en + historia.pl + historia.en)) b.push('bez cyfr'); if (znane.some((x) => x.toLowerCase() === nazwa.pl.toLowerCase())) b.push(`nazwa „${nazwa.pl}” jest już zajęta`);
    return b.length ? { bledy: b } : { opis: { nazwa, historia } };
}
export const promptObrazu = (m) => `Single object, product illustration: ${m.pedzel}. A tiny golden paperclip is hidden in its ornament. Toon-shaded 3D cartoon with thick dark navy outlines, warm amber light, floating weightless against a deep indigo night sky with soft stars, accent colours ${[...new Set(m.barwy)].join(' and ')}, centred, whole object visible, no people, no hands, no text, no letters, no numbers, no logo.`;
const wylowJson = (t) => { const s = String(t ?? '').replace(/<think>[\s\S]*?<\/think>/gi, ''), a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; } };

// ── księga ──
const POLA = ['lp', 'id', 'rodzaj', 'wlasciciel', 'dane', 'czas', 'poprzedni'];
export const skrotWpisu = (w) => crypto.createHash('sha256').update(JSON.stringify(POLA.map((k) => w[k])), 'utf8').digest('hex');
export const trescWpisu = (w) => `otakos-twor\n${w.skrot}`;
/** Składa twory z księgi i sprawdza cały łańcuch. Rzuca przy pierwszej niezgodności. */
export function zlozTwory(wpisy) {
    const m = new Map(), odciski = new Set(); let poprzedni = null;
    wpisy.forEach((w, i) => {
        const zle = (co) => blad(500, `Księga tworów jest niespójna we wpisie ${i + 1}: ${co}. Nic nie zmieniam.`); if (!w || w.lp !== i + 1 || w.poprzedni !== poprzedni || w.skrot !== skrotWpisu(w)) throw zle('łańcuch się nie zgadza'); if (w.rodzaj === 'obraz') { const t = m.get(w.id); if (!t || t.obraz || !w.dane?.obraz?.sha256) throw zle('obraz bez tworu albo drugi raz'); t.obraz = w.dane.obraz; poprzedni = w.skrot; return; } if (w.rodzaj !== 'narodziny') throw zle('nieznany rodzaj wpisu'); if (!ID.test(w.id) || m.has(w.id) || odciski.has(w.dane?.odcisk?.skrot)) throw zle('twór urodzony drugi raz');
        odciski.add(w.dane.odcisk.skrot); m.set(w.id, { id: w.id, wlasciciel: w.wlasciciel, tworca: w.wlasciciel, tantiemy_procent: w.dane.tantiemy_procent, urodzony: w.czas, ...w.dane }); poprzedni = w.skrot;
    }); return m;
}

/** @param cfg {katalog, odciski {sprawdz}, pisz({system, prompt, model, ksztalt}), model(agent), karta(agent), rysuj({prompt, ziarno}) → ścieżka, nick(), klucz(), podpisz(t), nagroda?, jajo?, teraz?} */
export function utworzTwory(cfg) {
    const teraz = cfg.teraz ?? Date.now, PROP = path.join(cfg.katalog, 'propozycje'), OBRAZY = path.join(cfg.katalog, 'obrazy'), KSIEGA = path.join(cfg.katalog, 'twory-grv.json'), pracuje = new Set(); let kolejka = Promise.resolve(), praca = Promise.resolve();
    const poKolei = (f) => { const p = kolejka.then(f, f); kolejka = p.catch(() => {}); return p; }, czas = () => new Date(teraz()).toISOString(), dzien = (t) => new Date(t).toLocaleDateString('sv');
    const pisz = async (p, o) => { await fs.mkdir(path.dirname(p), { recursive: true }); const t = `${p}.${process.pid}.tmp`; await fs.writeFile(t, JSON.stringify(o, null, 1), 'utf8'); await fs.rename(t, p); };
    const plik = (id) => { if (!ID.test(String(id))) throw blad(400, 'Złe id tworu.'); return path.join(PROP, `${id}.json`); };
    async function ksiega() { let s; try { s = await fs.readFile(KSIEGA, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return { wpisy: [], twory: new Map() }; throw e; } let d; try { d = JSON.parse(s); } catch { d = null; } if (!Array.isArray(d?.wpisy)) throw blad(500, 'Księga tworów jest nieczytelna. Nic nie zmieniam.'); return { wpisy: d.wpisy, twory: zlozTwory(d.wpisy) }; }
    async function propozycje() { const w = []; for (const f of (await fs.readdir(PROP).catch(() => [])).filter((x) => /^twor-[0-9a-f]{12}\.json$/.test(x))) { let p; try { p = JSON.parse(await fs.readFile(path.join(PROP, f), 'utf8')); } catch { continue; } if (['kolejka', 'robi'].includes(p.stan) && !pracuje.has(p.id)) Object.assign(p, { stan: 'blad', powod: 'Most wystartował od nowa w trakcie pracy. Ponów.' }); w.push(p); } return w.sort((a, b) => b.utworzono.localeCompare(a.utworzono)); }
    const wez = async (id) => { plik(id); const p = (await propozycje()).find((x) => x.id === id); if (!p) throw blad(404, 'Nie ma takiego tworu.'); return p; };

    async function opisz(p) {
        const zajete = (await propozycje()).filter((x) => x.opis && x.stan !== 'odrzucony').map((x) => x.opis.nazwa.pl), prosba = promptOpisu({ m: p.metryka, cechy: p.odcisk.cechy, znane: zajete.slice(0, 20) }), model = cfg.model('pionek'), system = `${(await cfg.karta('pionek')) ?? 'Jesteś Pionek, TeOgochi Katedry OtakOS.'}\n\nTERAZ NADAJESZ NAZWĘ RZECZY, KTÓRA ZOSTAŁA PO GRZE. Odpowiadasz samym JSON-em.`; let bledy = [];
        for (let i = 0; i < 2; i++) { const w = zlozOpis(wylowJson(await cfg.pisz({ system, model, ksztalt: ksztaltOpisu, prompt: bledy.length ? `${prosba}\n\nPOPRZEDNIA ODPOWIEDŹ MIAŁA BŁĘDY: ${bledy.join('; ')}. Popraw je i oddaj cały JSON jeszcze raz.` : prosba })), { znane: zajete, rdzen: p.metryka.rdzen }); if (w.opis) return Object.assign(p, { opis: w.opis, model }); bledy = w.bledy; }
        throw new Error(`Pionek dwa razy nie oddał poprawnego opisu: ${bledy.join('; ')}`);
    }
    async function maluj(p) {
        try { const z = await cfg.rysuj({ prompt: promptObrazu(p.metryka), ziarno: (parseInt(p.odcisk.skrot.slice(8, 15), 16) + (p.prob ?? 0) * 7919) % 1e9 }), cel = path.join(OBRAZY, `${p.id}${path.extname(z).toLowerCase() || '.png'}`); await fs.mkdir(OBRAZY, { recursive: true }); await fs.copyFile(z, cel); p.obraz = { plik: path.basename(cel), sha256: crypto.createHash('sha256').update(await fs.readFile(cel)).digest('hex') }; p.uwagaObrazu = null; }
        catch (e) { p.uwagaObrazu = `Paleta nie namalowała obrazu: ${e.message}`.slice(0, 300); }
        p.prob = (p.prob ?? 0) + 1;
    }
    async function dopisz(id, rodzaj, dane) { const k = await ksiega(), nick = await cfg.nick(); if (!nick) throw blad(409, 'Katedra nie ma nicku. Ustaw go w karcie Wystawy (🪪 Wizytówka), bo twór ma twórcę.'); const w = { lp: k.wpisy.length + 1, id, rodzaj, wlasciciel: nick, dane, czas: czas(), poprzedni: k.wpisy.at(-1)?.skrot ?? null }; w.skrot = skrotWpisu(w); w.podpis = await cfg.podpisz(trescWpisu(w)); const wpisy = [...k.wpisy, w]; zlozTwory(wpisy); await pisz(KSIEGA, { wpisy }); }
    /** Twór przyjęty, zanim Paleta zdążyła: obraz dochodzi osobnym wpisem w księdze. */
    const domaluj = (id) => poKolei(async () => { const p = await wez(id); if (p.stan !== 'przyjety' || p.obraz) throw blad(409, 'Ten twór nie czeka na obraz.'); if (pracuje.has(id)) return { twor: p }; pracuje.add(id); praca = praca.then(async () => { try { await maluj(p); if (p.obraz) await poKolei(() => dopisz(id, 'obraz', { obraz: p.obraz })); } catch (e) { Object.assign(p, { obraz: null, uwagaObrazu: e.message }); } finally { pracuje.delete(id); await pisz(plik(id), p).catch(() => {}); } }); return { twor: p }; });
    /** Jeden twór naraz, w tle. */
    function zlec(p, co) {
        pracuje.add(p.id); praca = praca.then(async () => { try { p.stan = 'robi'; p.powod = null; await pisz(plik(p.id), p); if (co === 'opis' || !p.opis) try { await opisz(p); } catch (e) { if (!p.opis) throw e; /* stara nazwa zostaje */ } if (co === 'obraz' || (co === 'calosc' && !p.obraz)) await maluj(p); p.stan = 'do_zgody'; } catch (e) { Object.assign(p, { stan: 'blad', powod: e.message }); } finally { pracuje.delete(p.id); await pisz(plik(p.id), p).catch(() => {}); } }); return p;
    }
    /** Partia trafia do Stada. Ten sam odcisk drugi raz oddaje ten sam twór. */
    const oddaj = ({ gra = 'zlota-pauza', zapis } = {}) => poKolei(async () => {
        const { odcisk, wzor } = await cfg.odciski.sprawdz({ gra, zapis, wzor: true }), id = `twor-${odcisk.skrot.slice(0, 12)}`, l = await propozycje(), jest = l.find((p) => p.id === id); if (jest) return { twor: jest, nowy: false };
        if (!(await cfg.nick())) throw blad(409, 'Katedra nie ma nicku. Ustaw go w karcie Wystawy (🪪 Wizytówka), bo twór ma twórcę.', 'NICK'); if (l.filter((p) => dzien(p.utworzono) === dzien(teraz())).length >= DZIENNIE) throw blad(429, `Stado robi najwyżej ${DZIENNIE} twory dziennie. Zapisz partię i oddaj ją jutro.`, 'LIMIT');
        const p = { id, stan: 'kolejka', utworzono: czas(), odcisk, metryka: metryka(odcisk), opis: null, obraz: null, uwagaObrazu: null, powod: null, decyzja: null }; await fs.mkdir(OBRAZY, { recursive: true }); await fs.writeFile(path.join(OBRAZY, `${id}.wzor.svg`), wzor, 'utf8'); await pisz(plik(id), p); return { twor: { ...zlec(p, 'calosc') }, nowy: true };
    });
    const ponow = (id, co = 'calosc') => poKolei(async () => { const p = await wez(id); if (!(p.stan === 'blad' || (co !== 'calosc' && p.stan === 'do_zgody'))) throw blad(409, 'Ten twór nie czeka na ponowienie.'); return { twor: { ...zlec(p, co) } }; });
    const decyduj = (id, akcja, { powod = null } = {}) => poKolei(async () => {
        const p = await wez(id); if (p.stan !== 'do_zgody') return { stan: p.stan, juz: true }; if (!['przyjmij', 'odrzuc'].includes(akcja)) throw blad(400, `Nieznana akcja „${akcja}”.`); const tak = akcja === 'przyjmij';
        if (tak) { if (!(await ksiega()).twory.has(id)) { const { pedzel: _p, rdzen: _r, ...m } = p.metryka; await dopisz(id, 'narodziny', { ...p.opis, metryka: m, odcisk: p.odcisk, obraz: p.obraz, tantiemy_procent: TANTIEMY_PROCENT }); } }
        Object.assign(p, { stan: tak ? 'przyjety' : 'odrzucony', decyzja: { kiedy: czas(), powod: powod ? String(powod).slice(0, 500) : null } }); await pisz(plik(id), p);
        try { await cfg.jajo?.decyzja?.({ zrodlo: 'twory', obiekt: id, tytul: `Twór „${p.opis.nazwa.pl}”`, werdykt: tak ? 'zatwierdz' : 'odrzuc', opis: p.opis.historia.pl, ...(powod ? { uwagi: powod } : {}) }); if (tak) { for (const [a, xp] of Object.entries(XP)) if (a !== 'paleta' || p.obraz) await cfg.nagroda?.({ id: a, xp, klucz: `twor:${id}:${a}`, powod: `Twór Stada: ${p.opis.nazwa.pl}` }); await cfg.jajo?.wiesc?.({ tresc: `📎 Narodził się twór „${p.opis.nazwa.pl}” (${RZADKOSCI[p.metryka.rzadkosc].pl}).`, rodzaj: 'twory', skad: 'Twory Stada' }); } } catch { /* JaJo i XP są opcjonalne */ }
        return { stan: p.stan };
    });
    const obraz = (p) => (p.obraz ? path.join(OBRAZY, path.basename(p.obraz.plik)) : null), wzorPlik = (id) => { plik(id); return path.join(OBRAZY, `${id}.wzor.svg`); };
    const zrodloIzby = { id: 'twory', emoji: '📎', nazwa: 'Twory Stada', czekajace: async () => (await propozycje()).filter((p) => p.stan === 'do_zgody').map((p) => ({ id: p.id, kiedy: p.utworzono, tytul: `Twór „${p.opis.nazwa.pl}” (${RZADKOSCI[p.metryka.rzadkosc].pl})`, opis: [p.opis.historia.pl, `${p.metryka.przedmiot.pl}, ${p.metryka.tworzywo.pl}, skaza: ${p.metryka.skaza.pl}`, `z partii ${p.odcisk.kod}`, `po angielsku: ${p.opis.nazwa.en}`, p.uwagaObrazu].filter(Boolean).join(' · '), obrazy: [obraz(p)].filter((x) => x && fsSync.existsSync(x)), akcje: [{ id: 'przyjmij', etykieta: '✓ niech się narodzi', zdalnie: true }, { id: 'odrzuc', etykieta: '✕ odrzuć', zdalnie: true }, { id: 'nazwij', etykieta: '↻ nazwij od nowa' }, { id: 'maluj', etykieta: '↻ namaluj od nowa' }] })), decyduj: (id, akcja, o) => (['maluj', 'nazwij'].includes(akcja) ? ponow(id, akcja === 'maluj' ? 'obraz' : 'opis').then(({ twor }) => ({ stan: twor.stan })) : decyduj(id, akcja, o)) };
    return { oddaj, ponow, domaluj, decyduj, propozycje, zrodloIzby, dziennie: DZIENNIE,
        async lista() { const l = await propozycje(); return [...(await ksiega()).twory.values()].reverse().map((t) => ({ ...t, maluje: pracuje.has(t.id), uwagaObrazu: t.obraz ? null : l.find((p) => p.id === t.id)?.uwagaObrazu ?? null })); },
        async dzis() { return (await propozycje()).filter((p) => dzien(p.utworzono) === dzien(teraz())).length; },
        async pliki(id) { const p = await wez(id); return { obraz: obraz(p), wzor: wzorPlik(id) }; },
        async metrykaNarodzin(id) { const w = (await ksiega()).wpisy.find((x) => x.id === id); if (!w) throw blad(404, 'Tego tworu nie ma w księdze.'); const k = crypto.createPublicKey({ key: Buffer.from(await cfg.klucz(), 'base64'), format: 'der', type: 'spki' }); return { wpis: w, podpisZgodny: crypto.verify(null, Buffer.from(trescWpisu(w), 'utf8'), k, Buffer.from(w.podpis ?? '', 'base64')) }; },
        /** Dla testów: czeka, aż Stado skończy. */ cisza: () => praca };
}
/** Trasy (Straż `/api/twory`: maszyna; z telefonu decyzje idą przez Izbę zgód). */
export function zamontujTrasyTworow(app, T) {
    const odp = (f) => async (req, res) => { if (req.lokalny === false) return res.status(403).json({ success: false, message: 'Twory Stada prowadzi tylko maszyna Suwerena.' }); try { res.json({ success: true, ...await f(req) }); } catch (e) { res.status(e.status ?? 500).json({ success: false, message: e.message, ...(e.kod ? { kod: e.kod } : {}) }); } };
    const plik = (co) => async (req, res) => { if (req.lokalny === false) return res.status(403).end(); try { const p = (await T.pliki(req.params.id))[co]; if (!p || !fsSync.existsSync(p)) return res.status(404).end(); if (co === 'wzor') res.type('image/svg+xml'); res.sendFile(path.resolve(p)); } catch (e) { res.status(e.status ?? 500).end(); } };
    app.get('/api/twory', odp(async () => ({ twory: await T.lista(), propozycje: (await T.propozycje()).filter((p) => p.stan !== 'przyjety'), dzis: await T.dzis(), dziennie: T.dziennie })));
    app.post('/api/twory/oddaj', odp(async (req) => T.oddaj(req.body ?? {}))); app.post('/api/twory/:id/ponow', odp((req) => T.ponow(req.params.id, ['obraz', 'opis'].includes(req.body?.co) ? req.body.co : 'calosc')));
    app.post('/api/twory/:id/domaluj', odp((req) => T.domaluj(req.params.id)));
    app.get('/api/twory/:id/obraz', plik('obraz')); app.get('/api/twory/:id/wzor', plik('wzor')); app.get('/api/twory/:id/metryka', odp((req) => T.metrykaNarodzin(req.params.id)));
}
