/**
 * 🎬 ODCINKI STADA (Suweren 2026-12-26: „celujemy globalnie, więc niech też robią wersje angielskie”).
 *
 * TeOgochi piszą odcinki kina TeoQuest. MODEL PISZE SCENOPIS (kto, gdzie, co mówi, po polsku I po angielsku), a KAMERĘ, marsz, światło
 * i dźwięk układa kod GRY (`src/film/scenopis.ts`), więc mały lokalny model nie musi znać liczb. Zasady scenopisu też są w jednym pliku
 * gry (`src/film/scenopis-zasady.mjs` + `src/dane/film-plan.json`): most importuje go w chwili pracy, bliźniaka nie ma.
 *
 * Droga: raz na noc jeden odcinek (autorzy i wyspy na zmianę) albo `POST /api/teoquest/odcinki/zaproponuj {temat?, kraina?}` → JSON, do dwóch
 * poprawek z listą błędów → trzy zdjęcia z prawdziwej gry → 📥 Izba zgód (źródło `odcinki`, z całym dialogiem w dwóch językach) → ✓ wkłada
 * scenopis do gry: `public|dist/filmy/stado-<id>.json` + `stado-spis.json`. Od tej chwili widzą go też goście i następna paczka gry.
 * Szkic można obejrzeć przy Katedrze: `/apki/teoquest/?film=<id szkicu>`. Bez decyzji 14 dni = `wygasla`.
 */
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import crypto from 'crypto';
import { pathToFileURL } from 'url';
import { slug } from './LupyStada.js';

/** Kto pisze i co wnosi. Kolejność = kolejność nocy. */
export const AUTORZY = { rezyser: 'reżyser: zaczyna od jednego mocnego obrazu i kończy zaskoczeniem', kronikarz: 'kronikarz: opowiada małą legendę o miejscu', aktor: 'aktor: najważniejszy jest spór albo żart między postaciami', pionek: 'projektant gier: odcinek zachęca, żeby samemu tam pójść' };
export const WAZNOSC_DNI = 14, XP_ZA_PRZYJECIE = 20, NAJWYZEJ_CZEKA = 2, PROB = 3, ID = /^o-[0-9a-f]{8}$/;
const blad = (status, message) => Object.assign(new Error(message), { status });
const napis = (v) => String(v ?? '').replace(/[<>{}[\]*_#`]/g, '').replace(/\s+/g, ' ').trim().replace(/^["„”“]+|["„”“]+$/g, ''), dwa = (o, p) => ({ pl: napis(o?.pl ?? o?.[`${p}_pl`]), en: napis(o?.en ?? o?.[`${p}_en`]) });
const wylowJson = (t) => { const s = String(t ?? '').replace(/<think>[\s\S]*?<\/think>/gi, ''), a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; } };

/** Odpowiedź modelu → scenopis w kształcie gry. Zbędne pola giną, a nieznany gest albo zdarzenie po prostu znika. Czyste. */
export function zloz(j, { id, nr, kraina, autor, plan }) {
    const zna = (o, k) => typeof k === 'string' && Object.hasOwn(o, k), kto = (k) => { const s = slug(k); return zna(plan.glosyPostaci, s) ? s : String(k); };
    return { teoquest: 'scenopis', wersja: 1, id, nr, autor: autor.replace(/^./, (x) => x.toUpperCase()), tytul: dwa(j?.tytul ?? j, 'tytul'), opis: dwa(j?.opis ?? j, 'opis'), kraina,
        sceny: (Array.isArray(j?.sceny) ? j.sceny : []).slice(0, 8).map((c) => { const n = dwa(c?.narrator ?? c, 'narrator'), m = slug(c?.miejsce), z = slug(c?.zdarzenie), w = slug(c?.nastroj); return { miejsce: m, nastroj: w, ...(zna(plan.zdarzenia, z) && z !== 'nic' ? { zdarzenie: z } : {}), ...(n.pl && n.en ? { narrator: n } : {}), kwestie: (Array.isArray(c?.kwestie) ? c.kwestie : []).slice(0, 12).map((k) => ({ kto: kto(k?.kto), ...dwa(k, 'tekst'), ...(zna(plan.gesty, slug(k?.gest)) ? { gest: slug(k.gest) } : {}) })) }; }) };
}
export function promptOdcinka({ plan, kraina, temat, poprzednie, rola }) {
    const K = plan.krainy[kraina], l = (o) => Object.entries(o).map(([k, v]) => `${k} (${typeof v === 'string' ? v : v.opis})`).join('; '), strz = Object.values(K.miejsca).some((m) => m.straznik), g = Object.entries(plan.glosyPostaci).filter(([k]) => k !== 'straznik' || strz);
    return `Napisz krótki odcinek filmu z gry TeoQuest: Wyprawa we Mgłę. Czwórka małych Teogochi idzie przez wyspy we mgle. Film gra silnik gry, a po ostatniej klatce widz sam wchodzi do tej krainy.
Twój wkład: ${rola}.
Kraina: ${K.nazwa.pl} (${K.nazwa.en}), ${K.opis}.${temat ? `\nTemat od reżysera: ${temat}` : ''}

Bohaterowie: ${g.map(([k, v]) => `${k}: ${v}`).join('; ')}.
Po angielsku nazywają się: Krzemik = Flintling, Księżycak = Moonling, Morzyk = Tideling, Klepsydrak = Hourglassling${strz ? ', Strażnik Głazu = Boulder Guardian. Strażnik mówi tylko w miejscu „most”' : ''}.

Oddaj SAM JSON:
{"tytul":{"pl":"","en":""},"opis":{"pl":"","en":""},"sceny":[{"miejsce":"","nastroj":"","zdarzenie":"","narrator":{"pl":"","en":""},"kwestie":[{"kto":"","pl":"","en":"","gest":""}]}]}
- "sceny": 2 albo 3, razem od 6 do 10 kwestii, mówi co najmniej dwoje
- "miejsce" jedno z: ${l(K.miejsca)}
- "nastroj" jeden z: ${l(plan.nastroje)}
- "zdarzenie" jedno z: ${l(plan.zdarzenia)}
- "gest" jeden z: ${l(plan.gesty)}
- "kwestie": krótkie, żywe, każda do ${plan.znakow - 10} znaków; "narrator": jedno zdanie albo pusty tekst, najwyżej w dwóch scenach
- "tytul": od ${plan.tytul[0]} do ${plan.tytul[1]} znaków, "opis": jedno zdanie, które zachęca, a nie zdradza końca (do ${plan.opis[1]} znaków)
Angielski jest dla widzów z całego świata: naturalny, żywy, z tym samym żartem, a nie słowo w słowo.
Budowa: coś się dzieje, bohaterowie reagują różnie, na końcu puenta albo pytanie. Bez przemocy, bez nazw znanych marek i postaci, bez cyfr.${poprzednie.length ? `\nTe odcinki już są, nie powtarzaj pomysłów: ${poprzednie.map((o) => `„${o.tytul.pl}”${o.opis?.pl ? ` (${o.opis.pl})` : ''}`).join('; ')}.` : ''}`;
}
/** Dialog do przeczytania w Izbie: polski, a pod nim angielski. Czyste. */
export const dialog = (s, imiona = {}) => s.sceny.flatMap((c) => [...(c.narrator ? [`Narrator: ${c.narrator.pl} / ${c.narrator.en}`] : []), ...c.kwestie.map((k) => `${imiona[k.kto] ?? k.kto}: ${k.pl} / ${k.en}`)]).join('\n');
const IMIONA = { krzemik: 'Krzemik', ksiezycak: 'Księżycak', morzyk: 'Morzyk', klepsydrak: 'Klepsydrak', straznik: 'Strażnik' };

/** @param cfg {katalog, katalogGry, pisz({system, prompt, model}), model(agent), karta(agent), czyWyklute(agent), kadry?(id, chwile, pliki), story?: {temat(), gotowy({scenopis, temat})}, nagroda?, jajo?, teraz?} */
export function utworzOdcinkiStada(cfg) {
    const teraz = cfg.teraz ?? Date.now, PROP = path.join(cfg.katalog, 'propozycje'), ZDJECIA = path.join(cfg.katalog, 'zdjecia'), USTAW = path.join(cfg.katalog, 'ustawienia.json'), pracuje = new Set();
    let kolejka = Promise.resolve(), zajete = false; const poKolei = (f) => { const p = kolejka.then(f, f); kolejka = p.catch(() => {}); return p; };
    const czas = () => new Date(teraz()).toISOString(), czytaj = async (p, zap) => { try { return JSON.parse(await fs.readFile(p, 'utf8')); } catch { return zap; } };
    async function pisz(p, o) { await fs.mkdir(path.dirname(p), { recursive: true }); const tmp = `${p}.${process.pid}.tmp`; await fs.writeFile(tmp, JSON.stringify(o, null, 2)); await fs.rename(tmp, p); }
    async function zasady() { const p = path.join(cfg.katalogGry, 'src', 'dane', 'film-plan.json'), z = path.join(cfg.katalogGry, 'src', 'film', 'scenopis-zasady.mjs'); if (!fsSync.existsSync(p) || !fsSync.existsSync(z)) throw blad(409, 'Ta wersja gry TeoQuest nie zna jeszcze scenopisów.'); const { bledyScenopisu } = await import(`${pathToFileURL(z).href}?v=${fsSync.statSync(z).mtimeMs}`), plan = JSON.parse(await fs.readFile(p, 'utf8')); return { plan, bledy: (s) => bledyScenopisu(s, plan) }; }
    const plik = (id) => { if (!ID.test(String(id))) throw blad(400, 'Złe id odcinka.'); return path.join(PROP, `${id}.json`); };
    const miejsca = () => ['public', 'dist'].map((k) => path.join(cfg.katalogGry, k)).filter((k) => fsSync.existsSync(k)).map((k) => path.join(k, 'filmy')), spis = async (k, n) => { const l = (await czytaj(path.join(k, n), null))?.odcinki; return Array.isArray(l) ? l : []; };
    /** Odcinki, które gra już pokazuje: wbudowane i od Stada. */
    async function wGrze() { const w = new Map(); for (const k of miejsca()) for (const n of ['spis.json', 'stado-spis.json']) for (const o of await spis(k, n)) w.set(o.id, o); return [...w.values()].sort((a, b) => a.nr - b.nr); }
    async function propozycje() {
        const w = []; for (const f of (await fs.readdir(PROP).catch(() => [])).filter((x) => /^o-[0-9a-f]{8}\.json$/.test(x))) { const p = await czytaj(path.join(PROP, f), null); if (!p) continue; if (p.stan === 'robi' && !pracuje.has(p.id)) Object.assign(p, { stan: 'blad', powod: 'przerwane: most wystartował od nowa w trakcie' }); if (p.stan === 'do_zgody' && Date.parse(p.utworzono) + WAZNOSC_DNI * 864e5 < teraz()) p.stan = 'wygasla'; w.push(p); }
        return w.sort((a, b) => String(b.utworzono).localeCompare(String(a.utworzono)));
    }
    async function szkic(id) { plik(id); const p = (await propozycje()).find((x) => x.id === id); if (!p?.scenopis) throw blad(404, 'Nie ma takiego szkicu.'); return { scenopis: p.scenopis, stan: p.stan }; }
    /** Kto najdawniej nie był wybrany, ten jest następny. */
    const najdawniej = (lista, l, pole) => { const kiedy = (a) => l.find((p) => p[pole] === a)?.utworzono ?? ''; return [...lista].sort((a, b) => kiedy(a).localeCompare(kiedy(b)))[0]; };
    async function wybierzAutora(autor, l) { if (autor !== null && !Object.hasOwn(AUTORZY, autor)) throw blad(400, `Pisze jeden z: ${Object.keys(AUTORZY).join(', ')}.`); const w = []; for (const a of autor ? [autor] : Object.keys(AUTORZY)) if (await cfg.czyWyklute(a)) w.push(a); if (!w.length) throw blad(409, autor ? `TeOgochi „${autor}” nie jest jeszcze wykluty.` : `Nikt z piszących (${Object.keys(AUTORZY).join(', ')}) nie jest jeszcze wykluty.`); return najdawniej(w, l, 'autor'); }
    /** Zaczyna pracę i od razu oddaje wpis; model pisze w tle, bo lokalny potrafi myśleć kilka minut. */
    async function zacznij({ autor = null, kraina = null, temat = null } = {}) {
        if (zajete) throw blad(409, 'Stado właśnie pisze odcinek.'); zajete = true;
        try {
            const { plan, bledy } = await zasady(), l = await propozycje(), czeka = l.filter((p) => p.stan === 'do_zgody'); if (czeka.length >= NAJWYZEJ_CZEKA) throw blad(409, `Na decyzję czekają już ${czeka.length} odcinki. Najpierw zdecyduj o nich.`);
            if (kraina !== null && !Object.hasOwn(plan.krainy, kraina)) throw blad(400, `Kraina: jedna z ${Object.keys(plan.krainy).join(', ')}.`); const t = temat ? napis(temat).slice(0, 300) : '', kto = await wybierzAutora(autor, l), zStory = t ? null : await Promise.resolve(cfg.story?.temat?.()).catch(() => null) ?? null;
            const p = { id: `o-${crypto.randomBytes(4).toString('hex')}`, autor: kto, stan: 'robi', utworzono: czas(), model: cfg.model(kto), kraina: kraina ?? najdawniej(Object.keys(plan.krainy), l, 'kraina'), temat: t || (zStory ? `${zStory.tytul}. ${zStory.streszczenie ?? ''}`.trim().slice(0, 400) : null), zStory: zStory?.id ?? null, scenopis: null, trwa: null, zdjecia: [], powod: null };
            pracuje.add(p.id); await pisz(plik(p.id), p); const praca = pracuj(p, plan, bledy, [...await wGrze(), ...czeka.map((x) => x.scenopis)]).finally(() => { pracuje.delete(p.id); zajete = false; }); praca.catch(() => {}); return { propozycja: { ...p }, praca };
        } catch (e) { zajete = false; throw e; }
    }
    async function pracuj(p, plan, bledy, poprzednie) {
        try {
            const system = `${(await cfg.karta(p.autor)) ?? `Jesteś ${p.autor}, TeOgochi Katedry OtakOS.`}\n\nTERAZ PISZESZ KRÓTKI ODCINEK FILMU, po polsku i po angielsku. Odpowiadasz samym JSON-em.`, prosba = promptOdcinka({ plan, kraina: p.kraina, temat: p.temat, poprzednie, rola: AUTORZY[p.autor] }), nr = Math.max(1, ...poprzednie.map((o) => o.nr)) + 1; let zle = [], ost = null;
            for (let i = 0; i < PROB && !p.scenopis; i++) {
                const j = wylowJson(await cfg.pisz({ system, model: p.model, prompt: zle.length ? `${prosba}\n\nTWOJA POPRZEDNIA WERSJA:\n${ost}\n\nMA BŁĘDY:\n- ${zle.slice(0, 10).join('\n- ')}\nPopraw tylko je i oddaj cały JSON jeszcze raz.` : prosba })); if (!j) { zle = ['to nie był poprawny JSON']; ost = '(nieczytelna)'; continue; }
                const s = zloz(j, { id: p.id, nr, kraina: p.kraina, autor: p.autor, plan }); zle = bledy(s); if (poprzednie.some((o) => slug(o.tytul.pl) === slug(s.tytul.pl))) zle.push(`odcinek „${s.tytul.pl}” już jest, wymyśl inny`); if (zle.length) ost = JSON.stringify(j).slice(0, 5000); else p.scenopis = s;
            }
            if (!p.scenopis) throw new Error(`model ${PROB} razy nie oddał poprawnego odcinka: ${zle.slice(0, 4).join('; ')}`); await pisz(plik(p.id), p);   // gra pobiera szkic z mostu, więc musi już leżeć na dysku
            if (cfg.kadry) try { const k = await cfg.kadry(p.id, [0.16, 0.5, 0.8], [1, 2, 3].map((n) => path.join(ZDJECIA, `${p.id}-${n}.png`))); p.trwa = k.trwa; p.zdjecia = k.pliki; } catch (e) { if (/odrzuciła/.test(e.message)) throw e; p.uwaga = `bez zdjęć: ${e.message}`; }
            p.stan = 'do_zgody';
        } catch (e) { Object.assign(p, { stan: 'blad', powod: e.message }); }
        await pisz(plik(p.id), p); return p;
    }
    const zaproponuj = async (o) => (await zacznij(o)).praca;
    const zapiszSpis = async (k, l) => pisz(path.join(k, 'stado-spis.json'), { odcinki: l.sort((a, b) => a.nr - b.nr) });
    async function doGry(s) { const id = `stado-${slug(s.tytul.pl).slice(0, 32).replace(/-+$/, '')}-${s.id.slice(2, 6)}`, nr = Math.max(0, ...(await wGrze()).map((o) => o.nr)) + 1, x = { ...s, id, nr }, cele = miejsca(); if (!cele.length) throw blad(409, 'Nie ma tu gry TeoQuest.'); for (const k of cele) { await pisz(path.join(k, `${id}.json`), x); await zapiszSpis(k, [...(await spis(k, 'stado-spis.json')).filter((o) => o.id !== id), { id, nr, tytul: s.tytul, opis: s.opis, kraina: s.kraina, autor: s.autor }]); } return x; }
    /** Zdejmuje przyjęty odcinek z gry. Scenopis zostaje w propozycjach. */
    const wycofaj = (id) => poKolei(async () => { if (!/^stado-[a-z0-9-]{3,42}$/.test(String(id)) || !(await wGrze()).some((o) => o.id === id)) throw blad(404, 'Nie ma takiego odcinka od Stada.'); for (const k of miejsca()) { await zapiszSpis(k, (await spis(k, 'stado-spis.json')).filter((o) => o.id !== id)); await fs.rm(path.join(k, `${id}.json`), { force: true }); } for (const p of await propozycje()) if (p.wGrze === id) await pisz(plik(p.id), { ...p, stan: 'wycofana' }); return { id }; });
    const decyduj = (id, akcja, { powod = null } = {}) => poKolei(async () => {
        plik(id); const p = (await propozycje()).find((x) => x.id === id); if (!p) throw blad(404, 'Nie ma takiej propozycji.'); if (p.stan !== 'do_zgody') return { stan: p.stan, juz: true, wGrze: p.wGrze ?? null }; if (!['przyjmij', 'odrzuc'].includes(akcja)) throw blad(400, `Nieznana akcja „${akcja}”.`);
        const tak = akcja === 'przyjmij', s = p.scenopis; if (tak) p.wGrze = (await doGry(s)).id; Object.assign(p, { stan: tak ? 'przyjeta' : 'odrzucona', decyzja: { kiedy: czas(), powod: powod ? String(powod).slice(0, 500) : null } }); await pisz(plik(id), p);
        for (const f of [() => cfg.jajo?.decyzja?.({ zrodlo: 'odcinki', obiekt: id, tytul: `Odcinek „${s.tytul.pl}” od ${p.autor}`, werdykt: tak ? 'zatwierdz' : 'odrzuc', opis: s.opis.pl, ...(powod ? { uwagi: powod } : {}) }), ...(tak ? [() => cfg.nagroda?.({ id: p.autor, xp: XP_ZA_PRZYJECIE, klucz: `odcinki:${id}`, powod: `Odcinek TeoQuest: ${s.tytul.pl}` }), () => cfg.jajo?.wiesc?.({ tresc: `🎬 „${s.tytul.pl}” od ${p.autor} jest już w kinie TeoQuest.`, rodzaj: 'odcinki', skad: 'Odcinki Stada' }), () => cfg.story?.gotowy?.({ scenopis: s, wGrze: p.wGrze, temat: p.zStory })] : [])]) try { await f(); } catch { /* XP, JaJo i TeO Story nie mogą cofnąć decyzji */ }
        return { stan: p.stan, wGrze: p.wGrze ?? null };
    });
    const zrodloIzby = { id: 'odcinki', emoji: '🎬', nazwa: 'Odcinki Stada (TeoQuest)', czekajace: async () => { let plan = null; try { ({ plan } = await zasady()); } catch { /* gra przeniesiona: karta bez nazwy krainy */ } return (await propozycje()).filter((p) => p.stan === 'do_zgody').map((p) => ({ id: p.id, kiedy: p.utworzono, tytul: `Odcinek „${p.scenopis.tytul.pl}”, autor: ${p.scenopis.autor}`, opis: [`${plan?.krainy[p.kraina]?.nazwa.pl ?? p.kraina}${p.trwa ? `, ${Math.round(p.trwa)} s` : ''}. Po angielsku: ${p.scenopis.tytul.en}`, p.scenopis.opis.pl, dialog(p.scenopis, IMIONA), `Obejrzyj przy Katedrze: /apki/teoquest/?film=${p.id}`, p.uwaga].filter(Boolean).join('\n'), obrazy: p.zdjecia.filter((x) => fsSync.existsSync(x)), akcje: [{ id: 'przyjmij', etykieta: '✓ do kina', zdalnie: true }, { id: 'odrzuc', etykieta: '✕ odrzuć', zdalnie: true }] })); }, decyduj };
    async function lista() { const l = await propozycje(); return { odcinki: await wGrze(), propozycje: l.slice(0, 12).map((p) => ({ id: p.id, stan: p.stan, autor: p.autor, kraina: p.kraina, temat: p.temat, kiedy: p.utworzono, trwa: p.trwa, powod: p.powod, tytul: p.scenopis?.tytul ?? null, opis: p.scenopis?.opis ?? null })), pracuje: zajete }; }
    /** 🌙 Raz na noc, między 3 a 7: najwyżej jeden odcinek. */
    async function nocnyPrzebieg() { const u = { wlaczony: true, ostatniaNoc: null, ...(await czytaj(USTAW, {})) }, d = new Date(teraz()), dzis = d.toISOString().slice(0, 10); if (!u.wlaczony || u.ostatniaNoc === dzis || d.getHours() < 3 || d.getHours() >= 7) return null; await pisz(USTAW, { ...u, ostatniaNoc: dzis }); try { return await zaproponuj(); } catch (e) { return { blad: e.message }; } }
    const startPetli = () => { if (process.env.OTAKOS_ODCINKI_STADA === '0') return null; const p = setInterval(() => { nocnyPrzebieg().catch(() => {}); }, 11 * 60_000); p.unref?.(); return p; };
    return { wGrze, propozycje, szkic, zacznij, zaproponuj, decyduj, wycofaj, lista, zrodloIzby, nocnyPrzebieg, startPetli };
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
    app.get('/api/teoquest/odcinki/:id', (q, res) => odp(res, O.szkic(q.params.id)));
    app.delete('/api/teoquest/odcinki/:id', (q, res) => odp(res, O.wycofaj(q.params.id)));
}
