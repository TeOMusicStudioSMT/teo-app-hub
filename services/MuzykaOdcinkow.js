/**
 * 🎼 MUZYKA ODCINKÓW (Suweren 2026-12-26: „na wszystkich jest ta sama muzyka… niech od razu Joanna tam skomponuje muzykę, do każdego”).
 *
 * Każdy odcinek kina TeoQuest dostaje własny utwór. Joanna (model przydziału) czyta scenopis, klimat krainy i tytuły, które już były,
 * i pisze tytuł oraz opis brzmienia, a gra lokalny ACE-Music (`MuzykaFlash`, album „Kino TeoQuest”). Długość = długość odcinka.
 * Szkic Stada trafia do kolejki sam. Do odcinków, które już są w kinie, komponuje na prośbę Suwerena z Kina.
 *
 * Plik szkicu leży u mostu (`<katalog>/<id>.mp3`), a po ✓ kopia idzie do gry: `public|dist/filmy/stado-muzyka-<odcinek>.mp3` i wpis
 * w `stado-muzyka.json`, więc słyszą ją też goście i nagrywarka. Zanim utwór powstanie, gra partyturę liczoną z nut (`src/film/partytura.ts`).
 * 🏝️ KRAINY (Suweren 2026-12-27: „do zadań Joanny kreacja 3 utworów na krainę… puścimy w pętli”): gdy żaden odcinek nie czeka, Joanna pisze
 * po trzy dłuższe utwory do wędrówki (`CHWILE`) po każdej krainie. Idą prosto do gry: `public|dist/muzyka/krainy/<kraina>-<nr>.mp3` + `krainy.json`,
 * a gra puszcza je po kolei w pętli (`src/muzyka.ts`). Utwór, który padł 3 razy, czeka na ponowną prośbę (`POST /api/teoquest/krainy/muzyka`).
 * ⚠️ KARTA. Utwór zajmuje ją na kilkanaście minut, więc czeka, aż skończą się biegi, nagrania, zdjęcia i pisanie Stada. Kolejka żyje na dysku.
 * ⚠️ Joanna milczy = opis z klimatu krainy, a `autor` mówi to wprost. ACE-Music padło = powód w Kinie i do trzech prób.
 */
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import { odczytajPomysl } from './RadioGier.js';

export const ALBUM_KINA = 'Kino TeoQuest', PROB = 3;
const ID = /^(o-[0-9a-f]{8}|[a-z0-9][a-z0-9-]{2,47})$/, blad = (status, m) => Object.assign(new Error(m), { status });
const NASTROJ = { dzien: 'sunlit and open', zmierzch: 'golden and tender', mgla: 'hushed and foggy', noc: 'dark, quiet, mysterious' };
const TEMPA = [66, 72, 78, 84, 90, 96, 104], TONY = ['D major', 'A minor', 'F major', 'E minor', 'G major', 'C minor', 'B-flat major'];
/** Trzy utwory krainy: ta sama okolica o trzech porach, żeby pętla nie nużyła. */
export const CHWILE = [
    { nazwa: 'Wędrówka', nastroj: 'dzien', opis: 'spokojny marsz przez krainę, równy puls kroków, otwarta przestrzeń' },
    { nazwa: 'Odkrycie', nastroj: 'mgla', opis: 'szukanie i zagadka, więcej ciszy między dźwiękami, ciekawość zamiast strachu' },
    { nazwa: 'Wspomnienie', nastroj: 'zmierzch', opis: 'wieczór, ciepło i trochę tęsknoty, melodia, którą chce się nucić' },
];
export const SEKUND_KRAINY = 120, idKrainy = (k, nr) => `kraina-${k}-${nr}`;
/** `kraina-serce-mgly-2` → kraina i numer; coś innego → null. Czyste. */
export function czytajIdKrainy(id) { const m = /^kraina-([a-z-]+)-([1-3])$/.exec(String(id)); return m ? { kraina: m[1], nr: +m[2] } : null; }
/** Ta sama długość co odcinek, z zapasem na wybrzmienie. Czyste. */
export const sekundy = (trwa) => Math.min(120, Math.max(40, Math.ceil((Number(trwa) || 88) + 2)));
/** Zapas, gdy Joanna milczy: klimat krainy, nastrój scen, tempo i tonacja z id odcinka. Czyste. */
export function opisZapasowy(id, brzmienie, nastroje = []) { const h = [...id].reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) >>> 0, 7), n = [...new Set(nastroje)].map((x) => NASTROJ[x]).filter(Boolean); return `${brzmienie}, ${n.length ? `from ${n.join(' to ')}` : 'gentle and curious'}, ${TEMPA[h % TEMPA.length]} bpm, ${TONY[(h >>> 4) % TONY.length]}`; }
export function promptJoanny({ tytul, opis, kraina, brzmienie, sceny, znane }) {
    return `Skomponuj muzykę do krótkiego filmu.
Tytuł: „${tytul}”. ${opis}
Kraina: ${kraina}. Jej brzmienie: ${brzmienie}.
Sceny po kolei:\n${sceny.map((s, i) => `${i + 1}. ${s}`).join('\n')}
${znane.length ? `Te utwory już są w kinie. Twój ma brzmieć WYRAŹNIE inaczej (inny instrument prowadzący, inne tempo):\n${znane.map((z) => `- „${z.tytul}”: ${z.opis}`).join('\n')}` : ''}
Pod muzyką mówią postacie, więc zostaw miejsce na głos: bez śpiewu, bez gęstej perkusji. Początek cichy, w środku rośnie, na końcu się domyka.
Oddaj SAM JSON: {"tytul":"<krótki, obrazowy tytuł po polsku, 2–4 słowa>","opis":"<po angielsku, dla generatora muzyki: instrument prowadzący, reszta składu, rytm, nastrój, tempo w bpm i tonacja, 15–35 słów, bez nazwisk>"}`;
}

export function promptKrainy({ kraina, opis, brzmienie, chwila, historia, znane }) {
    return `Skomponuj muzykę, która gra w tle, gdy drużyna wędruje po krainie w grze przygodowej.
Kraina: ${kraina}. ${opis}.
Jej historia: ${historia.join(' ')}
Jej brzmienie: ${brzmienie}.
Ten utwór to „${chwila.nazwa}”: ${chwila.opis}.
${znane.length ? `Te utwory już są w grze. Twój ma brzmieć WYRAŹNIE inaczej (inny instrument prowadzący, inne tempo), ale zostać w brzmieniu krainy:\n${znane.map((z) => `- „${z.tytul}”: ${z.opis}`).join('\n')}` : ''}
Gra w pętli przez wiele minut: bez śpiewu, bez nagłych uderzeń, koniec ma łagodnie wracać do początku.
Oddaj SAM JSON: {"tytul":"<krótki, obrazowy tytuł po polsku, 2–4 słowa>","opis":"<po angielsku, dla generatora muzyki: instrument prowadzący, reszta składu, rytm, nastrój, tempo w bpm i tonacja, 15–35 słów, bez nazwisk>"}`;
}

/** @param cfg {katalog, katalogGry, katalogMuzyki, muzyka: MuzykaFlash, pisz({system, prompt}) → {tekst, model}, karta?(), ffmpeg, uruchom, zajete?(), odcinki: OdcinkiStada, krainy?: true, szyna?, teraz?} */
export function utworzMuzykeOdcinkow(cfg) {
    const PLIK = path.join(cfg.katalog, 'stan.json'), czas = () => new Date(cfg.teraz?.() ?? Date.now()).toISOString(); let praca = null, petla = null, zapisy = Promise.resolve();
    const nadaj = (tresc, rodzaj = 'praca') => cfg.szyna?.nadaj?.({ agent: 'joanna', rodzaj, tresc })?.catch?.(() => {});
    const czytajPlik = async (p, z) => { try { return JSON.parse(await fs.readFile(p, 'utf8')); } catch { return z; } }, czytaj = async () => ({ kolejka: [], utwory: {}, proby: {}, odpuszczone: [], powod: null, ...(await czytajPlik(PLIK, {})) });
    async function pisz(p, o) { await fs.mkdir(path.dirname(p), { recursive: true }); const t = `${p}.${process.pid}.tmp`; await fs.writeFile(t, JSON.stringify(o, null, 2)); await fs.rename(t, p); }
    /** Zmiany stanu po kolei: kolejkę dokłada trasa, a w tym samym czasie kończy się utwór. */
    const zmien = (f) => { const p = zapisy.then(async () => { const s = await czytaj(); await f(s); await pisz(PLIK, s); return s; }); zapisy = p.catch(() => {}); return p; };
    const naDysku = (id) => path.join(cfg.katalog, `${id}.mp3`), miejsca = () => ['public', 'dist'].map((k) => path.join(cfg.katalogGry, k)).filter((k) => fsSync.existsSync(k)).map((k) => path.join(k, 'filmy'));
    const wKinie = async () => { for (const k of miejsca()) { const m = await czytajPlik(path.join(k, 'stado-muzyka.json'), null); if (m) return m; } return {}; };
    async function doGry(id, u) { const plik = `stado-muzyka-${id}.mp3`; for (const k of miejsca()) { await fs.mkdir(k, { recursive: true }); await fs.copyFile(u.sciezka, path.join(k, plik)); await pisz(path.join(k, 'stado-muzyka.json'), { ...(await czytajPlik(path.join(k, 'stado-muzyka.json'), {})), [id]: { plik, tytul: u.tytul, autor: u.autor } }); } }
    // ── 🏝️ Utwory krain ─────────────────────────────────────────────────────────────────────────────────────────────
    const krainyW = () => miejsca().map((k) => path.join(path.dirname(k), 'muzyka', 'krainy')), spisKrain = async () => { for (const k of krainyW()) { const m = await czytajPlik(path.join(k, 'krainy.json'), null); if (m) return m; } return {}; };
    async function krainaDoGry({ kraina, nr }, u) { const plik = `${kraina}-${nr}.mp3`; for (const k of krainyW()) { await fs.mkdir(k, { recursive: true }); await fs.copyFile(u.sciezka, path.join(k, plik)); const s = await czytajPlik(path.join(k, 'krainy.json'), {}), l = (s[kraina] ?? []).filter((x) => x.plik !== plik); await pisz(path.join(k, 'krainy.json'), { ...s, [kraina]: [...l, { plik, tytul: u.tytul, autor: u.autor }].sort((a, b) => a.plik.localeCompare(b.plik)) }); } }
    /** Wszystkie utwory krain, których gra jeszcze nie ma: najpierw po jednym dla każdej krainy, potem drugi i trzeci. */
    async function brakKrain() { if (!cfg.krainy) return []; const { plan, kanon } = await cfg.odcinki.zasady(), m = await spisKrain(), K = Object.keys(plan.krainy).filter((k) => kanon.krainy[k]?.brzmienie); return CHWILE.flatMap((_c, i) => K.filter((k) => !(m[k] ?? []).some((u) => u.plik === `${k}-${i + 1}.mp3`)).map((k) => idKrainy(k, i + 1))); }
    async function krainaO({ kraina, nr }) { const { plan, kanon } = await cfg.odcinki.zasady(), K = plan.krainy[kraina], c = CHWILE[nr - 1]; if (!K || !kanon.krainy[kraina]) return null; return { id: idKrainy(kraina, nr), stan: 'w-grze', wGrze: null, wKrainie: { kraina, nr }, tytul: { pl: `${K.nazwa.pl}: ${c.nazwa}`, en: `${K.nazwa.en ?? K.nazwa.pl} ${nr}` }, kraina: K.nazwa.pl, opis: K.opis ?? '', historia: kanon.krainy[kraina].historia ?? [], brzmienie: kanon.krainy[kraina].brzmienie, chwila: c, nastroje: [c.nastroj], sceny: [], trwa: SEKUND_KRAINY - 2 }; }
    /** Co wiemy o odcinku: szkic Stada albo coś, co już jest w kinie. */
    async function odcinek(id) {
        const kr = czytajIdKrainy(id); if (kr) return krainaO(kr);
        const p = /^o-/.test(id) ? (await cfg.odcinki.propozycje()).find((x) => x.id === id) : null, s = p ? p.scenopis : await cfg.odcinki.scenopisGry(id); if (!s) return null; const { plan, kanon } = await cfg.odcinki.zasady(), K = plan.krainy[s.kraina];
        const sceny = s.sceny ? s.sceny.map((c) => `${K.miejsca[c.miejsce]?.nazwa.pl ?? c.miejsce}, ${plan.nastroje[c.nastroj]?.opis ?? c.nastroj}: ${(c.opowiesc?.[0] ?? c.narrator ?? c.kwestie[0])?.pl ?? ''}`) : (s.kwestie ?? []).slice(0, 6).map((k) => k.pl);
        return { id, stan: p?.stan ?? 'w-grze', wGrze: p ? p.wGrze ?? null : id, tytul: s.tytul, opis: s.opis.pl, kraina: K.nazwa.pl, brzmienie: kanon.krainy[s.kraina].brzmienie, nastroje: s.sceny?.map((c) => c.nastroj) ?? [], sceny, trwa: p?.trwa ?? s.trwa ?? null };
    }
    async function pomysl(o, znane) {
        const system = `${(await cfg.karta?.()) ?? 'Jesteś Joanna, TeOgochi od muzyki w Katedrze OtakOS.'}\n\nTERAZ KOMPONUJESZ MUZYKĘ DO ${o.wKrainie ? 'GRY' : 'FILMU'}. Odpowiadasz samym JSON-em.`, prompt = o.wKrainie ? promptKrainy({ ...o, znane: znane.slice(-6) }) : promptJoanny({ ...o, tytul: o.tytul.pl, znane: znane.slice(-6) }); let powod = '';
        for (let i = 0; i < 2; i++) try { const w = await cfg.pisz({ system, prompt: powod ? `${prompt}\nPoprzednia odpowiedź odpadła: ${powod}.` : prompt }); return { ...odczytajPomysl(w.tekst, znane.map((z) => z.tytul)), autor: 'Joanna', model: w.model ?? null }; } catch (e) { powod = String(e.message).slice(0, 160); }
        return { tytul: o.tytul.pl.slice(0, 48), opis: opisZapasowy(o.id, o.brzmienie, o.nastroje), autor: 'Katedra (Joanna milczała)', model: null, uwaga: powod };
    }
    async function skomponuj(id) {
        const o = await odcinek(id); if (!o || ['odrzucona', 'wygasla', 'blad', 'wycofana'].includes(o.stan)) return null; praca.tytul = o.tytul; const znane = Object.values((await czytaj()).utwory).map(({ tytul, opis }) => ({ tytul, opis })), p = await pomysl(o, znane); nadaj(`🎼 Joanna komponuje „${p.tytul}” do „${o.tytul.pl}”`);
        const m = await cfg.muzyka.zrobUtwor({ opis: p.opis, tytul: p.tytul, sekundy: sekundy(o.trwa), album: ALBUM_KINA, zrodlo: { odcinek: id, autor: p.autor, model: p.model } }), zrodlo = path.join(cfg.katalogMuzyki, ...String(m.adres).replace(/^muzyka:/, '').split('/')), sciezka = naDysku(id);
        await fs.mkdir(cfg.katalog, { recursive: true }); await cfg.uruchom(cfg.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', zrodlo, '-map_metadata', '-1', '-vn', '-c:a', 'libmp3lame', '-b:a', '128k', sciezka], { windowsHide: true });
        const u = { tytul: p.tytul, opis: p.opis, autor: p.autor, model: p.model, kiedy: czas(), ...(p.uwaga ? { uwaga: p.uwaga } : {}) }; await zmien((s) => { s.utwory[id] = u; });
        /* szkic mógł zostać przyjęty, gdy muzyka jeszcze grała się w piecu */ const teraz = await odcinek(id); if (o.wKrainie) await krainaDoGry(o.wKrainie, { ...u, sciezka }); else if (teraz?.wGrze) await doGry(teraz.wGrze, { ...u, sciezka }); nadaj(`🎼 „${p.tytul}” gotowe, gra w „${o.tytul.pl}”`); return u;
    }
    /** Gdy nie wstał sam silnik, to nie wina utworu: próba się nie liczy, a pętla czeka. */
    const PAUZA_SILNIKA = 60 * 60_000; let silnikDo = 0;
    /** Jeden utwór z kolejki, jeśli karta jest wolna. */
    function krok() {
        if (praca) return praca.obietnica; if (cfg.zajete?.() || Date.now() < silnikDo) return Promise.resolve(null); const ja = praca = { id: null, tytul: null };
        ja.obietnica = (async () => { let s0 = await czytaj(); if (s0.odpuszczone.length && /modele nie wstały/.test(s0.powod ?? '')) { await zmien((s) => { s.odpuszczone = []; s.powod = null; }); s0 = await czytaj(); } const id = s0.kolejka[0] ?? (await brakKrain().catch(() => [])).find((x) => !s0.odpuszczone.includes(x)); if (!id) return null; ja.id = id; try { const u = await skomponuj(id); await zmien((s) => { s.kolejka = s.kolejka.filter((x) => x !== id); delete s.proby[id]; s.powod = null; }); return u; } catch (e) { const powod = String(e.message).slice(0, 240); if (e.silnik) { silnikDo = Date.now() + PAUZA_SILNIKA; await zmien((s) => { s.powod = `Silnik muzyki nie wstał, następna próba za godzinę. ${powod}`; }); nadaj(`🎼 ⚠️ ${powod}`, 'blad'); return null; } await zmien((s) => { const n = (s.proby[id] ?? 0) + 1; s.kolejka = s.kolejka.filter((x) => x !== id); if (n < PROB) { if (!czytajIdKrainy(id)) s.kolejka.push(id); s.proby[id] = n; } else { delete s.proby[id]; if (czytajIdKrainy(id)) s.odpuszczone.push(id); } s.powod = `Muzyka do „${ja.tytul?.pl ?? id}” nie wyszła: ${powod}`; }); nadaj(`🎼 ⚠️ ${powod}`, 'blad'); return null; } })().finally(() => { if (praca === ja) praca = null; });
        return ja.obietnica;
    }
    const dodaj = (ids) => zmien((s) => { for (const id of ids) if (ID.test(id) && !s.kolejka.includes(id)) { s.kolejka.push(id); delete s.proby[id]; } s.powod = null; });
    async function bez() { const m = await wKinie(), s = await czytaj(); return (await cfg.odcinki.wGrze()).map((o) => o.id).filter((id) => !m[id] && !s.kolejka.includes(id)); }
    return {
        krok, bez, pracuje: () => !!praca?.id,
        poSzkicu: async (id) => { await dodaj([id]); /* chwilę później, bo Stado właśnie odkłada pióro */ setTimeout(() => { void krok().catch(() => {}); }, 3000).unref?.(); },
        /** Prośba z Kina: wszystkie odcinki, które grają jeszcze bez utworu Joanny. */
        async popros() { const l = await bez(); if (!l.length) throw blad(409, 'Każdy odcinek ma już swoją muzykę albo czeka w kolejce.'); await dodaj(l); void krok(); return { dodane: l.length, zajete: cfg.zajete?.() ?? null }; },
        /** Prośba o krainy: rusza od razu i daje drugą szansę utworom, które wcześniej padły. */
        async poprosKrainy() { silnikDo = 0; const l = await brakKrain(); if (!l.length) throw blad(409, 'Każda kraina ma już trzy utwory.'); await zmien((s) => { s.odpuszczone = []; s.powod = null; }); void krok(); return { brakuje: l.length, zajete: cfg.zajete?.() ?? null }; },
        /** ✓ Suwerena: utwór szkicu idzie do gry razem z odcinkiem. */
        async przyjety(id, wGrze) { const u = (await czytaj()).utwory[id]; if (u && fsSync.existsSync(naDysku(id))) await doGry(wGrze, { ...u, sciezka: naDysku(id) }); },
        dla: async (id) => { const u = (await czytaj()).utwory[id]; return u && fsSync.existsSync(naDysku(id)) ? { tytul: u.tytul, autor: u.autor } : null; }, plik: (id) => (ID.test(String(id)) && fsSync.existsSync(naDysku(id)) ? naDysku(id) : null),
        async stan() { const s = await czytaj(), o = praca?.id ? praca : null; return { robi: o ? o.tytul ?? { pl: '…', en: '…' } : null, kolejka: s.kolejka.length, bez: (await bez()).length, krainy: cfg.krainy ? { gotowe: Object.values(await spisKrain()).reduce((n, l) => n + l.length, 0), brakuje: (await brakKrain().catch(() => [])).length } : null, powod: s.powod ?? (s.kolejka.length && !o && cfg.zajete?.() ? `Joanna czeka na wolną kartę: ${cfg.zajete()}` : null) }; },
        startPetli(co = 3 * 60_000) { if (process.env.OTAKOS_MUZYKA_ODCINKOW === '0' || petla) return; petla = setInterval(() => { void krok().catch(() => {}); }, co); petla.unref?.(); },
    };
}
export function zamontujTrasyMuzykiOdcinkow(app, M) {
    app.post('/api/teoquest/odcinki/muzyka', (_q, res) => M.popros().then((d) => res.json({ success: true, ...d })).catch((e) => res.status(e.status ?? 500).json({ success: false, message: e.message })));
    app.post('/api/teoquest/krainy/muzyka', (_q, res) => M.poprosKrainy().then((d) => res.json({ success: true, ...d })).catch((e) => res.status(e.status ?? 500).json({ success: false, message: e.message })));
    app.get('/api/teoquest/odcinki/:id/muzyka', (q, res) => { const p = M.plik(q.params.id); if (!p) return res.status(404).json({ success: false, message: 'Do tego odcinka nie ma jeszcze utworu.' }); res.sendFile(path.resolve(p), { dotfiles: 'allow' }); });
}
export default { utworzMuzykeOdcinkow, zamontujTrasyMuzykiOdcinkow };
