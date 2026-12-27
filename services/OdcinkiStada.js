/**
 * 🎬 ODCINKI STADA (Suweren 2026-12-26: „celujemy globalnie, więc niech też robią wersje angielskie”).
 *
 * TeOgochi piszą odcinki kina TeoQuest. MODEL PISZE SCENOPIS (kto, gdzie, co mówi, po polsku I po angielsku), a KAMERĘ, marsz, światło
 * i dźwięk układa kod GRY (`src/film/scenopis.ts`), więc mały lokalny model nie musi znać liczb. Zasady scenopisu też są w jednym pliku
 * gry (`src/film/scenopis-zasady.mjs` + `src/dane/film-plan.json`): most importuje go w chwili pracy, bliźniaka nie ma.
 *
 * Droga: raz na noc jeden odcinek (autorzy i wyspy na zmianę) albo `POST /api/teoquest/odcinki/zaproponuj {temat?, kraina?}` → JSON według
 * schematu, a poprawki tylko w zepsutych liniach (`services/PioroOdcinkow.js`) → trzy zdjęcia z prawdziwej gry → 📥 Izba zgód (źródło `odcinki`, z całym dialogiem w dwóch językach) → ✓ wkłada
 * scenopis do gry: `public|dist/filmy/stado-<id>.json` + `stado-spis.json`. Od tej chwili widzą go też goście i następna paczka gry.
 *
 * 📚 SERIAL (Suweren 2026-12-26: „niech stado zrobi dla każdej krainy film… potem odcinki serialu, odcinek → poziom gry → odcinek… niech
 * stado zachowuje spójność historii”). Kolejność i plan fabuły zna GRA (`src/film/serial.mjs` + `src/dane/kanon.json`): najpierw filmy ośmiu
 * krain, potem odcinki po kolejnych walkach, a na końcu poziomy Mgły Wraca. Spójność trzymają trzy rzeczy: kanon i fakty z przyjętych odcinków
 * w prośbie, sprawdzenie kodem (tajemnice, imiona w dwóch językach) i korekta Kronikarza linia po linii. Dalszy ciąg krainy powstaje dopiero,
 * gdy poprzedni odcinek jest przyjęty, żeby nie opierał się na czymś, co może wypaść.
 *
 * Szkic można obejrzeć przy Katedrze: `/apki/teoquest/?film=<id szkicu>`. Bez decyzji 14 dni = `wygasla`.
 */
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import crypto from 'crypto';
import { pathToFileURL } from 'url';
import { slug } from './LupyStada.js';
import { IMIONA, dialog, dialogPL, ksztaltKorekty, napis, napiszOdcinek, promptKorekty, wnies, wylowJson } from './PioroOdcinkow.js';
export { dialog, linie, promptKorekty, promptOdcinka, wnies, zloz } from './PioroOdcinkow.js';

/** Kto pisze i co wnosi. Kolejność = kolejność nocy. */
export const AUTORZY = { rezyser: 'reżyser: zaczyna od jednego mocnego obrazu i kończy zaskoczeniem', kronikarz: 'kronikarz: opowiada małą legendę o miejscu', aktor: 'aktor: najważniejszy jest spór albo żart między postaciami', pionek: 'projektant gier: odcinek zachęca, żeby samemu tam pójść' };
export const WAZNOSC_DNI = 14, XP_ZA_PRZYJECIE = 20, NAJWYZEJ_CZEKA = 10, NOCA_CZEKA = 3, ID = /^o-[0-9a-f]{8}$/;
const blad = (status, message) => Object.assign(new Error(message), { status });
/** Kolejne odcinki tej krainy czyta się w kolejności serialu. */
const poKolejnosci = (l, kroki) => [...l].sort((a, b) => kroki.indexOf(a.krok) - kroki.indexOf(b.krok));
/** @param cfg {muzyka?: {poSzkicu(id), przyjety(id, wGrze), dla(id), stan()},
 *  pioro?() → model, którym Stado pisze odcinki zamiast własnego, katalog, katalogGry, pisz({system, prompt, model, ksztalt}), model(agent), karta(agent), czyWyklute(agent), kadry?(id, chwile, pliki), story?: {temat(), gotowy({scenopis, temat})}, nagroda?, jajo?, teraz?} */
export function utworzOdcinkiStada(cfg) {
    const teraz = cfg.teraz ?? Date.now, PROP = path.join(cfg.katalog, 'propozycje'), ZDJECIA = path.join(cfg.katalog, 'zdjecia'), USTAW = path.join(cfg.katalog, 'ustawienia.json'), pracuje = new Set();
    let kolejka = Promise.resolve(), zajete = false; const poKolei = (f) => { const p = kolejka.then(f, f); kolejka = p.catch(() => {}); return p; };
    const czas = () => new Date(teraz()).toISOString(), czytaj = async (p, zap) => { try { return JSON.parse(await fs.readFile(p, 'utf8')); } catch { return zap; } };
    async function pisz(p, o) { await fs.mkdir(path.dirname(p), { recursive: true }); const tmp = `${p}.${process.pid}.tmp`; await fs.writeFile(tmp, JSON.stringify(o, null, 2)); await fs.rename(tmp, p); }
    async function zasady() { const p = path.join(cfg.katalogGry, 'src', 'dane', 'film-plan.json'), z = path.join(cfg.katalogGry, 'src', 'film', 'scenopis-zasady.mjs'); if (!fsSync.existsSync(p) || !fsSync.existsSync(z)) throw blad(409, 'Ta wersja gry TeoQuest nie zna jeszcze scenopisów.'); const wez = (x) => import(`${pathToFileURL(x).href}?v=${fsSync.statSync(x).mtimeMs}`), { bledyScenopisu } = await wez(z), plan = JSON.parse(await fs.readFile(p, 'utf8')), ser = path.join(cfg.katalogGry, 'src', 'film', 'serial.mjs'), kan = path.join(cfg.katalogGry, 'src', 'dane', 'kanon.json'); if (!fsSync.existsSync(ser) || !fsSync.existsSync(kan)) throw blad(409, 'Ta wersja gry TeoQuest nie zna jeszcze serialu.'); const S = await wez(ser), kanon = JSON.parse(await fs.readFile(kan, 'utf8')); return { plan, kanon, S, bledy: (s) => { const b = bledyScenopisu(s, plan); return b.length ? b : S.bledyKanonu(s, kanon); } }; }
    const plik = (id) => { if (!ID.test(String(id))) throw blad(400, 'Złe id odcinka.'); return path.join(PROP, `${id}.json`); };
    const miejsca = () => ['public', 'dist'].map((k) => path.join(cfg.katalogGry, k)).filter((k) => fsSync.existsSync(k)).map((k) => path.join(k, 'filmy')), spis = async (k, n) => { const l = (await czytaj(path.join(k, n), null))?.odcinki; return Array.isArray(l) ? l : []; };
    /** Odcinki, które gra już pokazuje: wbudowane i od Stada. */
    async function wGrze() { const w = new Map(); for (const k of miejsca()) for (const n of ['spis.json', 'stado-spis.json']) for (const o of await spis(k, n)) w.set(o.id, o); return [...w.values()].sort((a, b) => a.nr - b.nr); }
    const scenopisGry = async (id) => { for (const k of miejsca()) { const s = await czytaj(path.join(k, `${id}.json`), null); if (s) return s; } return null; };
    /** Zajęte miejsca w serialu: odcinki z gry i te, które czekają na decyzję albo właśnie powstają. */
    const zajeteMiejsca = async (l) => [...(await wGrze()).filter((o) => o.krok).map((o) => ({ kraina: o.kraina, krok: o.krok })), ...l.filter((p) => ['do_zgody', 'robi'].includes(p.stan) && p.krok).map((p) => ({ kraina: p.kraina, krok: p.krok, czeka: true }))];
    /** Wszystko, co autor musi wiedzieć, żeby nie zgubić historii. */
    async function kontekst({ plan, kanon, S }, kraina, krok) {
        const kroki = S.krokiKrainy(kanon, kraina), gra = await wGrze(), moje = poKolejnosci(gra.filter((o) => o.kraina === kraina && o.krok && kroki.indexOf(o.krok) < kroki.indexOf(krok)), kroki), fakty = []; for (const o of [...gra.filter((x) => x.kraina !== kraina), ...gra.filter((x) => x.kraina === kraina && !x.krok), ...moje]) { const f = kanon.odcinki[o.id] ?? (await scenopisGry(o.id))?.fakty ?? []; fakty.push(...f.map((t) => `${plan.krainy[o.kraina]?.nazwa.pl ?? o.kraina}: ${t}`)); }
        const ost = moje.length ? await scenopisGry(moje.at(-1).id) : null, wzor = await scenopisGry(krok === 'wejscie' ? 'nikt-go-nie-odwolal' : 'muszla-ktora-klamie');
        return { krok, zadanie: S.zadanieKroku(kanon, kraina, krok), historia: kanon.krainy[kraina].historia, swiat: S.faktySwiata(kanon, kraina), postacie: kanon.postacie, fakty: fakty.slice(-14), wczesniej: ost?.teoquest === 'scenopis' ? dialogPL(ost) : null, wzor: wzor && wzor.kraina !== kraina ? dialog(wzor, IMIONA).split('\n').slice(0, 8).join('\n') : null };
    }
    async function propozycje() {
        const w = []; for (const f of (await fs.readdir(PROP).catch(() => [])).filter((x) => /^o-[0-9a-f]{8}\.json$/.test(x))) { const p = await czytaj(path.join(PROP, f), null); if (!p) continue; if (p.stan === 'robi' && !pracuje.has(p.id)) Object.assign(p, { stan: 'blad', powod: 'przerwane: most wystartował od nowa w trakcie' }); if (p.stan === 'do_zgody' && Date.parse(p.utworzono) + WAZNOSC_DNI * 864e5 < teraz()) p.stan = 'wygasla'; w.push(p); }
        return w.sort((a, b) => String(b.utworzono).localeCompare(String(a.utworzono)));
    }
    async function szkic(id) { plik(id); const p = (await propozycje()).find((x) => x.id === id); if (!p?.scenopis) throw blad(404, 'Nie ma takiego szkicu.'); return { scenopis: p.scenopis, stan: p.stan, muzyka: await cfg.muzyka?.dla?.(id) ?? null }; }
    /** Kto najdawniej nie był wybrany, ten jest następny. */
    const najdawniej = (lista, l, pole) => { const kiedy = (a) => l.find((p) => p[pole] === a)?.utworzono ?? ''; return [...lista].sort((a, b) => kiedy(a).localeCompare(kiedy(b)))[0]; };
    async function wybierzAutora(autor, l) { if (autor !== null && !Object.hasOwn(AUTORZY, autor)) throw blad(400, `Pisze jeden z: ${Object.keys(AUTORZY).join(', ')}.`); const w = []; for (const a of autor ? [autor] : Object.keys(AUTORZY)) if (await cfg.czyWyklute(a)) w.push(a); if (!w.length) throw blad(409, autor ? `TeOgochi „${autor}” nie jest jeszcze wykluty.` : `Nikt z piszących (${Object.keys(AUTORZY).join(', ')}) nie jest jeszcze wykluty.`); return najdawniej(w, l, 'autor'); }
    /** Zaczyna pracę i od razu oddaje wpis; model pisze w tle, bo lokalny potrafi myśleć kilka minut. */
    async function zacznij({ autor = null, kraina = null, temat = null } = {}) {
        if (zajete) throw blad(409, 'Stado właśnie pisze odcinek.'); zajete = true;
        try {
            const Z = await zasady(), { plan, kanon, S } = Z, l = await propozycje(), czeka = l.filter((p) => p.stan === 'do_zgody'); if (czeka.length >= NAJWYZEJ_CZEKA) throw blad(409, `Na decyzję czekają już ${czeka.length} odcinki. Najpierw zdecyduj o nich.`);
            if (kraina !== null && !Object.hasOwn(plan.krainy, kraina)) throw blad(400, `Kraina: jedna z ${Object.keys(plan.krainy).join(', ')}.`); const m = S.nastepnyOdcinek(kanon, await zajeteMiejsca(l), kraina); if (!m.kraina && m.czeka) throw blad(409, `Dalszy ciąg czeka na Twoją decyzję: ${plan.krainy[m.czeka.kraina].nazwa.pl}, ${S.nazwaKroku(kanon, m.czeka.krok).pl.toLowerCase()}. Najpierw przyjmij albo odrzuć tamten szkic.`);
            const t = temat ? napis(temat).slice(0, 300) : '', kto = await wybierzAutora(autor ?? (m.krok === 'wejscie' && await cfg.czyWyklute('kronikarz') ? 'kronikarz' : null), l), zStory = t ? null : await Promise.resolve(cfg.story?.temat?.()).catch(() => null) ?? null;
            /* pióro = wspólny, większy model do pisania; bez niego każdy pisze swoim */ const pioro = await Promise.resolve(cfg.pioro?.()).catch(() => null) ?? null;
            const p = { id: `o-${crypto.randomBytes(4).toString('hex')}`, autor: kto, stan: 'robi', utworzono: czas(), model: pioro ?? cfg.model(kto), pioro, kraina: m.kraina ?? kraina ?? najdawniej(Object.keys(plan.krainy), l, 'kraina'), krok: m.krok, temat: t || (zStory ? `${zStory.tytul}. ${zStory.streszczenie ?? ''}`.trim().slice(0, 400) : null), zStory: zStory?.id ?? null, scenopis: null, trwa: null, zdjecia: [], powod: null };
            pracuje.add(p.id); await pisz(plik(p.id), p); const praca = pracuj(p, Z, [...await wGrze(), ...czeka.map((x) => x.scenopis)]).finally(() => { pracuje.delete(p.id); zajete = false; }); praca.catch(() => {}); return { propozycja: { ...p }, praca };
        } catch (e) { zajete = false; throw e; }
    }
    async function pracuj(p, Z, poprzednie) {
        const { plan, bledy, S, kanon } = Z; try {
            const serial = p.krok ? await kontekst(Z, p.kraina, p.krok) : { krok: null, zadanie: null, historia: kanon.krainy[p.kraina].historia, swiat: S.faktySwiata(kanon, p.kraina), postacie: kanon.postacie, fakty: [], wczesniej: null, wzor: null };
            const system = `${(await cfg.karta(p.autor)) ?? `Jesteś ${p.autor}, TeOgochi Katedry OtakOS.`}\n\nTERAZ PISZESZ KRÓTKI ODCINEK FILMU, po polsku i po angielsku. Odpowiadasz samym JSON-em.`, nr = Math.max(1, ...poprzednie.map((o) => o.nr)) + 1;
            const n = await napiszOdcinek({ plan, bledy, kraina: p.kraina, krok: p.krok, temat: p.temat, poprzednie, rola: AUTORZY[p.autor], serial, id: p.id, nr, autor: p.autor, pisz: (o) => cfg.pisz({ system, model: p.model, ...o }) }); p.wolan = n.wolan; if (!n.scenopis) throw new Error(`model po ${n.wolan} próbach nie oddał poprawnego odcinka: ${n.bledy.slice(0, 4).join('; ')}`); p.scenopis = n.scenopis;
            /* korekta: Kronikarz (albo autor, gdy Kronikarz jeszcze śpi) czyta linia po linii; brak korekty nie zatrzymuje odcinka */ try { const kor = await cfg.czyWyklute('kronikarz') ? 'kronikarz' : p.autor, w = wnies(p.scenopis, wylowJson(await cfg.pisz({ system: 'Jesteś uważnym redaktorem dwujęzycznym. Odpowiadasz samym JSON-em.', model: p.pioro ?? cfg.model(kor), ksztalt: ksztaltKorekty(p.scenopis), prompt: promptKorekty({ scenopis: p.scenopis, historia: serial.historia, fakty: serial.fakty }) }))?.poprawki, bledy); p.scenopis = w.scenopis; p.korekta = w.poprawki; } catch (e) { p.korekta = null; p.uwaga = `bez korekty: ${e.message}`; }
            await pisz(plik(p.id), p);   // gra pobiera szkic z mostu, więc musi już leżeć na dysku
            if (cfg.kadry) try { const k = await cfg.kadry(p.id, [0.16, 0.5, 0.8], [1, 2, 3].map((n) => path.join(ZDJECIA, `${p.id}-${n}.png`))); p.trwa = k.trwa; p.zdjecia = k.pliki; } catch (e) { if (/odrzuciła/.test(e.message)) throw e; p.uwaga = [p.uwaga, `bez zdjęć: ${e.message}`].filter(Boolean).join('; '); }
            p.stan = 'do_zgody';
        } catch (e) { Object.assign(p, { stan: 'blad', powod: e.message }); }
        await pisz(plik(p.id), p); if (p.stan === 'do_zgody') await Promise.resolve(cfg.muzyka?.poSzkicu?.(p.id)).catch(() => {}); return p;
    }
    /** 🎞️ Filmy wszystkich krain, jeden po drugim. Każda kraina ma jedną szansę na przebieg, żeby zły dzień modelu nie zapętlił karty. */
    let seria = null;
    async function filmyKrain() {
        if (seria || zajete) throw blad(409, 'Stado właśnie pisze.'); const { plan, kanon, S } = await zasady(), sa = await zajeteMiejsca(await propozycje()), brak = Object.keys(plan.krainy).filter((k) => S.nastepnyOdcinek(kanon, sa, k).krok === 'wejscie'); if (!brak.length) throw blad(409, 'Każda kraina ma już swój film albo szkic.');
        const pierwszy = await zacznij({ kraina: brak[0] }); seria = { zostalo: brak.length - 1 }; const praca = (async () => { try { await pierwszy.praca; for (const k of brak.slice(1)) { seria.zostalo--; await zaproponuj({ kraina: k }); } } catch { /* limit czekających: reszta następnym razem */ } finally { seria = null; } })(); return { propozycja: pierwszy.propozycja, razem: brak.length, praca };
    }
    const zaproponuj = async (o) => (await zacznij(o)).praca;
    const zapiszSpis = async (k, l) => pisz(path.join(k, 'stado-spis.json'), { odcinki: l.sort((a, b) => a.nr - b.nr) });
    async function doGry(s) { const id = `stado-${slug(s.tytul.pl).slice(0, 32).replace(/-+$/, '')}-${s.id.slice(2, 6)}`, nr = Math.max(0, ...(await wGrze()).map((o) => o.nr)) + 1, x = { ...s, id, nr }, cele = miejsca(); if (!cele.length) throw blad(409, 'Nie ma tu gry TeoQuest.'); for (const k of cele) { await pisz(path.join(k, `${id}.json`), x); await zapiszSpis(k, [...(await spis(k, 'stado-spis.json')).filter((o) => o.id !== id), { id, nr, tytul: s.tytul, opis: s.opis, kraina: s.kraina, autor: s.autor, ...(s.rodzaj ? { rodzaj: s.rodzaj } : {}), ...(s.krok ? { krok: s.krok } : {}) }]); } await Promise.resolve(cfg.muzyka?.przyjety?.(s.id, id)).catch(() => {}); return x; }
    /** Zdejmuje przyjęty odcinek z gry. Scenopis zostaje w propozycjach. */
    const wycofaj = (id) => poKolei(async () => { if (!/^stado-[a-z0-9-]{3,42}$/.test(String(id)) || !(await wGrze()).some((o) => o.id === id)) throw blad(404, 'Nie ma takiego odcinka od Stada.'); for (const k of miejsca()) { await zapiszSpis(k, (await spis(k, 'stado-spis.json')).filter((o) => o.id !== id)); await fs.rm(path.join(k, `${id}.json`), { force: true }); } for (const p of await propozycje()) if (p.wGrze === id) await pisz(plik(p.id), { ...p, stan: 'wycofana' }); return { id }; });
    const decyduj = (id, akcja, { powod = null } = {}) => poKolei(async () => {
        plik(id); const p = (await propozycje()).find((x) => x.id === id); if (!p) throw blad(404, 'Nie ma takiej propozycji.'); if (p.stan !== 'do_zgody') return { stan: p.stan, juz: true, wGrze: p.wGrze ?? null }; if (!['przyjmij', 'odrzuc'].includes(akcja)) throw blad(400, `Nieznana akcja „${akcja}”.`);
        const tak = akcja === 'przyjmij', s = p.scenopis; if (tak) p.wGrze = (await doGry(s)).id; Object.assign(p, { stan: tak ? 'przyjeta' : 'odrzucona', decyzja: { kiedy: czas(), powod: powod ? String(powod).slice(0, 500) : null } }); await pisz(plik(id), p);
        for (const f of [() => cfg.jajo?.decyzja?.({ zrodlo: 'odcinki', obiekt: id, tytul: `Odcinek „${s.tytul.pl}” od ${p.autor}`, werdykt: tak ? 'zatwierdz' : 'odrzuc', opis: s.opis.pl, ...(powod ? { uwagi: powod } : {}) }), ...(tak ? [() => cfg.nagroda?.({ id: p.autor, xp: XP_ZA_PRZYJECIE, klucz: `odcinki:${id}`, powod: `Odcinek TeoQuest: ${s.tytul.pl}` }), () => cfg.jajo?.wiesc?.({ tresc: `🎬 „${s.tytul.pl}” od ${p.autor} jest już w kinie TeoQuest.`, rodzaj: 'odcinki', skad: 'Odcinki Stada' }), () => cfg.story?.gotowy?.({ scenopis: s, wGrze: p.wGrze, temat: p.zStory })] : [])]) try { await f(); } catch { /* XP, JaJo i TeO Story nie mogą cofnąć decyzji */ }
        return { stan: p.stan, wGrze: p.wGrze ?? null };
    });
    const zrodloIzby = { id: 'odcinki', emoji: '🎬', nazwa: 'Odcinki Stada (TeoQuest)', czekajace: async () => { let plan = null, nazwa = (k) => k; try { const Z = await zasady(); plan = Z.plan; nazwa = (k) => Z.S.nazwaKroku(Z.kanon, k)?.pl.toLowerCase() ?? k; } catch { /* gra przeniesiona: karta bez nazwy krainy */ } return (await propozycje()).filter((p) => p.stan === 'do_zgody').map((p) => ({ id: p.id, kiedy: p.utworzono, tytul: `${p.krok === 'wejscie' ? 'Film krainy' : 'Odcinek'} „${p.scenopis.tytul.pl}”, autor: ${p.scenopis.autor}`, opis: [`${plan?.krainy[p.kraina]?.nazwa.pl ?? p.kraina}${p.krok ? `, ${nazwa(p.krok)}` : ''}${p.trwa ? `, ${Math.round(p.trwa)} s` : ''}. Po angielsku: ${p.scenopis.tytul.en}`, p.scenopis.opis.pl, dialog(p.scenopis, IMIONA), p.scenopis.fakty?.length ? `Od teraz prawdą będzie: ${p.scenopis.fakty.join(' ')}` : null, p.korekta?.length ? `Korekta poprawiła ${p.korekta.length === 1 ? 'jedną linię' : `linie: ${p.korekta.map((k) => k.nr).join(', ')}`}.` : null, `Obejrzyj przy Katedrze: /apki/teoquest/?film=${p.id}`, p.uwaga].filter(Boolean).join('\n'), obrazy: p.zdjecia.filter((x) => fsSync.existsSync(x)), akcje: [{ id: 'przyjmij', etykieta: '✓ do kina', zdalnie: true }, { id: 'odrzuc', etykieta: '✕ odrzuć', zdalnie: true }] })); }, decyduj };
    async function lista() { const l = await propozycje(); let brakFilmow = 0; try { const { kanon, S } = await zasady(), sa = await zajeteMiejsca(l); brakFilmow = Object.keys(kanon.krainy).filter((k) => !sa.some((o) => o.kraina === k && o.krok === 'wejscie')).length; } catch { /* starsza gra */ } const m = {}; for (const p of l.slice(0, 16)) m[p.id] = (await cfg.muzyka?.dla?.(p.id))?.tytul ?? null; return { brakFilmow, muzyka: await cfg.muzyka?.stan?.() ?? null, odcinki: await wGrze(), propozycje: l.slice(0, 16).map((p) => ({ id: p.id, stan: p.stan, autor: p.autor, kraina: p.kraina, krok: p.krok ?? null, muzyka: m[p.id], temat: p.temat, kiedy: p.utworzono, trwa: p.trwa, powod: p.powod, tytul: p.scenopis?.tytul ?? null, opis: p.scenopis?.opis ?? null })), pracuje: zajete || !!seria }; }
    /** 🌙 Raz na noc, między 3 a 7: najwyżej jeden odcinek. */
    async function nocnyPrzebieg() { const u = { wlaczony: true, ostatniaNoc: null, ...(await czytaj(USTAW, {})) }, d = new Date(teraz()), dzis = d.toISOString().slice(0, 10); if (!u.wlaczony || u.ostatniaNoc === dzis || d.getHours() < 3 || d.getHours() >= 7) return null; await pisz(USTAW, { ...u, ostatniaNoc: dzis }); if ((await propozycje()).filter((p) => p.stan === 'do_zgody').length >= NOCA_CZEKA) return null; try { return await zaproponuj(); } catch (e) { return { blad: e.message }; } }
    const startPetli = () => { if (process.env.OTAKOS_ODCINKI_STADA === '0') return null; const p = setInterval(() => { nocnyPrzebieg().catch(() => {}); }, 11 * 60_000); p.unref?.(); return p; };
    return { wGrze, scenopisGry, filmyKrain, pracuje: () => zajete || !!seria, zasady, propozycje, szkic, zacznij, zaproponuj, decyduj, wycofaj, lista, zrodloIzby, nocnyPrzebieg, startPetli };
}
/** 🎬↔📖 Synapsa TeO Story ↔ TeoQuest: serial u Reżysera. Bez połączenia na Drzewie nic nie czyta i nic nie pisze. */
export const SERIAL = 'Kino TeoQuest';
export function zeStory({ polaczone, pamiec, zaloz, dodaj, zmien }) {
    const wpis = (o) => ({ tytul: o.tytul.pl, streszczenie: `${o.opis?.pl || `Odcinek kina TeoQuest: ${o.tytul.pl}.`} (${o.tytul.en})`, status: 'zrealizowany' }), jest = (p, o) => p.odcinki.find((x) => slug(x.tytul) === slug(o.tytul.pl));
    return {
        temat: async () => { if (!(await polaczone())) return null; const o = (await pamiec(SERIAL)).odcinki.filter((x) => x.status === 'plan').sort((a, b) => a.numer - b.numer)[0]; return o ? { id: o.id, tytul: o.tytul, streszczenie: o.streszczenie } : null; },
        gotowy: async ({ scenopis, temat }) => { if (!(await polaczone())) return; const p = await pamiec(SERIAL), stary = p.odcinki.find((x) => x.id === temat) ?? jest(p, scenopis); if (stary) await zmien(SERIAL, stary.id, wpis(scenopis)); else await dodaj(SERIAL, wpis(scenopis)); },
        polacz: async (tak, wGrze) => { if (!tak) return 'Stado nie bierze już tematów z TeO Story. Serial i odcinki zostają.'; await zaloz(SERIAL, 'Krótkie odcinki grane na silniku gry TeoQuest. Pisze je Stado, a Ty możesz tu zaplanować następny.'); const p = await pamiec(SERIAL); let nowe = 0; for (const o of wGrze) if (!jest(p, o)) { await dodaj(SERIAL, wpis(o)); nowe++; } const plan = p.odcinki.filter((x) => x.status === 'plan').length; return `Serial „${SERIAL}” w TeO Story: odcinków w kinie ${wGrze.length}${nowe ? `, dopisane teraz: ${nowe}` : ''}${plan ? `, zaplanowane: ${plan}` : '. Zaplanuj tam odcinek, a Stado weźmie go jako temat'}.`; },
    };
}
/** Trasy (Straż `/api/teoquest/`: maszyna; z telefonu decyzje idą przez Izbę zgód). */
export function zamontujTrasyOdcinkow(app, O) {
    const odp = (res, p) => p.then((d) => res.json({ success: true, ...d })).catch((e) => res.status(e.status ?? 500).json({ success: false, message: e.message }));
    app.get('/api/teoquest/odcinki', (_q, res) => odp(res, O.lista()));
    app.post('/api/teoquest/odcinki/zaproponuj', (q, res) => odp(res, O.zacznij({ autor: q.body?.autor ?? null, kraina: q.body?.kraina ?? null, temat: q.body?.temat ?? null }).then(({ propozycja }) => ({ propozycja }))));
    app.post('/api/teoquest/odcinki/filmy-krain', (_q, res) => odp(res, O.filmyKrain().then(({ propozycja, razem }) => ({ propozycja, razem }))));
    app.get('/api/teoquest/odcinki/:id', (q, res) => odp(res, O.szkic(q.params.id)));
    app.delete('/api/teoquest/odcinki/:id', (q, res) => odp(res, O.wycofaj(q.params.id)));
}
