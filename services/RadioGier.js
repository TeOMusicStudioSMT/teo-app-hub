/**
 * 📻 Radio Gier — stado dorzuca grze jeden utwór dziennie (Suweren 2026-12-24: „radio generowanej muzyki z listy, do której
 * dziennie będzie stado dorzucać jeden utwór… w klimatach gry”). Pierwsza gra: One Jo-Puso, Radio Latarni.
 *
 * Droga: JaJo Kompozytor (model przydziału) dostaje klimat gry, dzisiejszy nastrój i tytuły, które już były → tytuł i opis
 * brzmienia → lokalny ACE-Music Flash (`MuzykaFlash.zrobUtwor`, album gry w bibliotece Katedry) → mp3 128 kb/s do
 * `<gra>/public/muzyka` i `<gra>/dist/muzyka` + wpis w `lista.json` → gra słyszy go przy następnym starcie, gość na wyspie też.
 *
 * ⚠️ KARTA. Utwór liczy się kilkanaście minut i zajmuje 4 z 6 GB, dlatego sam rusza tylko między 2 a 7 rano. Gdy Katedra
 *    o tej porze śpi, dzień zostaje bez utworu — nikt nie dogania zaległości, gdy Suweren gra. Ręcznie: nuta z plusem w radiu gry.
 * ⚠️ Kompozytor nie dał rady (zły JSON, cisza) = opis z listy `KLIMATY`, a `autor` mówi to wprost.
 * ⚠️ W grze zostaje `MAX_W_GRZE` najnowszych utworów stada (paczka gry nie może rosnąć bez końca); album trzyma wszystkie.
 */
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';

export const MAX_W_GRZE = 30, GODZINY = [2, 7];
export const NASTROJE = ['rejs', 'rejs', 'stol', 'wyspa'];   // rejs gra najdłużej, więc dostaje co drugi utwór
/** Gry z radiem. `klimat` idzie do Kompozytora, `klimaty` = zapas, gdy model milczy (opis dla ACE-Music, po angielsku). */
export const GRY = {
    'one-jo-puso': {
        nazwa: 'One Jo-Puso: Piraci Latarni', album: 'One Jo-Puso',
        klimat: 'Mała łódź z latarnią płynie o świcie przez archipelag śpiący pod mgłą. Piraci, którzy zamieniają starcia w ciszę. Drewno, lina, mosiądz, ciepłe światło. Szanty bez słów, akordeon, skrzypce, buzuki, bębny ramowe, dzwony okrętowe, szum fal.',
        nastroje: { rejs: 'żegluga przez mgłę: kołysanie, przestrzeń, nadzieja', stol: 'stół karciany z obcą załogą: napięcie, spryt, tawerna na wodzie', wyspa: 'brzeg wyspy: ciekawość, spokój, targ i spotkanie' },
        klimaty: {
            rejs: ['gentle sea shanty without words, accordion and fiddle, frame drum, rolling 6/8 waves, dawn fog, 84 bpm, D dorian', 'adventurous sailing theme, bouzouki ostinato, low whistle melody, soft taiko, ship bells, 96 bpm, G major', 'dreamy ocean ambience, bowed strings, harmonium, distant lighthouse bell, slow swell, 70 bpm, A minor'],
            stol: ['tense tavern card game, pizzicato strings, upright bass, brushed drums, sly clarinet, 108 bpm, E minor', 'pirate duel groove, stomps and claps, hurdy-gurdy riff, hand percussion, 116 bpm, C minor'],
            wyspa: ['curious island market, marimba, nylon guitar, shakers, warm accordion, 92 bpm, F major', 'quiet shore at dawn, kalimba, soft harp, gentle hand drum, birds far away, 76 bpm, C major'],
        },
    },
};

const slug = (t) => String(t).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[łŁ]/g, 'l').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'utwor';
/** Dzień i nastrój — czyste (test): nastrój idzie po kolei, więc żaden nie czeka tygodniami. */
export const nastrojNa = (ileUtworow) => NASTROJE[ileUtworow % NASTROJE.length];
export const dzienLokalny = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Odpowiedź Kompozytora → {tytul, opis} — czyste (test). Zła = wyjątek z powodem. */
export function odczytajPomysl(tekst, znane = []) {
    const a = String(tekst).replace(/<think>[\s\S]*?<\/think>/gi, ''), i = a.indexOf('{'), j = a.lastIndexOf('}'); let o; try { o = JSON.parse(a.slice(i, j + 1)); } catch { throw new Error('to nie był obiekt JSON'); }
    const tytul = String(o?.tytul ?? '').replace(/[<>\u0000-\u001f"„”]/g, '').replace(/\s+/g, ' ').trim().slice(0, 48), opis = String(o?.opis ?? '').replace(/\s+/g, ' ').trim().slice(0, 280);
    if (tytul.length < 3) throw new Error('brak tytułu'); if (opis.length < 30) throw new Error('opis brzmienia za krótki'); if (/[ąćęłńóśźż]/i.test(opis)) throw new Error('opis brzmienia ma być po angielsku');
    if (znane.some((z) => slug(z) === slug(tytul))) throw new Error(`tytuł „${tytul}” już był`); return { tytul, opis };
}
/** Dopisuje utwór na początek listy gry i przycina utwory stada — czyste (test). Zwraca też pliki, które wypadły. */
export function dopisz(lista, u, max = MAX_W_GRZE) {
    const l = Array.isArray(lista?.utwory) ? lista.utwory : [], reszta = l.filter((x) => x?.plik !== u.plik), stada = [u, ...reszta.filter((x) => x.data)], stale = reszta.filter((x) => !x.data);
    return { lista: { wersja: 1, utwory: [...stada.slice(0, max), ...stale] }, wypadly: stada.slice(max).map((x) => x.plik) };
}

export function utworzRadioGier(cfg) {
    const teraz = cfg.teraz ?? (() => new Date()), PLIK = path.join(cfg.katalog, 'stan.json'); let praca = null, petla = null;
    const nadaj = (tresc, rodzaj = 'praca') => cfg.szyna?.nadaj?.({ agent: 'kompozytor', rodzaj, tresc })?.catch?.(() => {});
    const czytaj = async () => { try { return JSON.parse(await fs.readFile(PLIK, 'utf8')); } catch { return { wlaczone: true, gry: {} }; } };
    const zapisz = async (s) => { await fs.mkdir(cfg.katalog, { recursive: true }); await fs.writeFile(`${PLIK}.tmp`, JSON.stringify(s, null, 2)); await fs.rename(`${PLIK}.tmp`, PLIK); return s; };
    const katalogi = (gra) => ['public', 'dist'].map((b) => path.join(cfg.katalogApek, gra, b)).filter((k) => fsSync.existsSync(k)).map((k) => path.join(k, 'muzyka'));
    const listaGry = async (gra) => { for (const k of katalogi(gra)) try { return JSON.parse(await fs.readFile(path.join(k, 'lista.json'), 'utf8')); } catch { /* następny katalog */ } return { wersja: 1, utwory: [] }; };

    async function pomysl(g, nastroj, znane) {
        const system = `Jesteś JaJo Kompozytorem stada Katedry. Piszesz instrumentalną muzykę do gry „${g.nazwa}”.\nKlimat gry: ${g.klimat}\nOdpowiedz WYŁĄCZNIE obiektem JSON: {"tytul": "<krótki, obrazowy tytuł po polsku, 2–4 słowa>", "opis": "<po angielsku, dla generatora muzyki: instrumenty, rytm, nastrój, tempo w bpm i tonacja, 15–35 słów, bez nazwisk i nazw zespołów>"}`, prompt = `Dzisiejszy nastrój: ${g.nastroje[nastroj]}.\n${znane.length ? `Te tytuły już były, wymyśl inny: ${znane.slice(0, 20).join(', ')}.` : 'To pierwszy utwór stada dla tej gry.'}`; let powod = '';
        for (let i = 0; i < 2; i++) try { const w = await cfg.pisz({ system, prompt: i ? `${prompt}\nPoprzednia odpowiedź odpadła: ${powod}.` : prompt }); return { ...odczytajPomysl(w.tekst, znane), autor: 'JaJo Kompozytor', model: w.model ?? null }; } catch (e) { powod = String(e.message).slice(0, 160); }
        const l = g.klimaty[nastroj], n = znane.length; return { tytul: `${{ rejs: 'Rejs', stol: 'Stół', wyspa: 'Brzeg' }[nastroj]} nr ${n + 1}`, opis: l[n % l.length], autor: 'Katedra (Kompozytor milczał)', model: null, uwaga: powod };
    }
    /** Jeden utwór dla gry. Wraca wpis z listy albo wyjątek. */
    async function zrob(gra, reka) {
        const g = GRY[gra], d = teraz(), dzien = dzienLokalny(d), kat = katalogi(gra); if (!kat.length) throw new Error(`Gry ${gra} nie ma w Katedrze.`);
        const l = await listaGry(gra), stada = (l.utwory ?? []).filter((x) => x.data), nastroj = nastrojNa(stada.length), p = await pomysl(g, nastroj, (l.utwory ?? []).map((x) => x.tytul)); nadaj(`📻 ${g.nazwa}: stado gra „${p.tytul}” (${nastroj})`);
        const m = await cfg.muzyka.zrobUtwor({ opis: p.opis, tytul: p.tytul, sekundy: 120, album: g.album, zrodlo: { radio: gra, nastroj, reka: !!reka, autor: p.autor, model: p.model } });
        const zrodlo = path.join(cfg.katalogMuzyki, ...String(m.adres).replace(/^muzyka:/, '').split('/')), u = { plik: `${dzien}-${slug(p.tytul)}.mp3`, tytul: p.tytul, nastroj, album: g.album, data: dzien, autor: p.autor }, lekki = path.join(cfg.katalog, `${gra}.mp3`); await fs.mkdir(cfg.katalog, { recursive: true });
        await cfg.uruchom(cfg.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', zrodlo, '-map_metadata', '-1', '-vn', '-c:a', 'libmp3lame', '-b:a', '128k', lekki], { windowsHide: true });
        for (const k of kat) { await fs.mkdir(k, { recursive: true }); await fs.copyFile(lekki, path.join(k, u.plik)); const st = await fs.readFile(path.join(k, 'lista.json'), 'utf8').then(JSON.parse, () => l), w = dopisz(st, u); await fs.writeFile(path.join(k, 'lista.json.tmp'), `${JSON.stringify(w.lista, null, 2)}\n`); await fs.rename(path.join(k, 'lista.json.tmp'), path.join(k, 'lista.json')); for (const f of w.wypadly) if (/^\d{4}-\d{2}-\d{2}-[a-z0-9-]+\.mp3$/.test(f)) await fs.rm(path.join(k, f), { force: true }); }
        await fs.rm(lekki, { force: true }); nadaj(`📻 Nowy utwór w ${g.nazwa}: „${u.tytul}”`); return { ...u, opis: p.opis, ...(p.uwaga ? { uwaga: p.uwaga } : {}) };
    }
    function zlec(gra, { reka = true } = {}) {
        if (!GRY[gra]) throw Object.assign(new Error('Ta gra nie ma radia.'), { kod: 404 }); if (praca) throw Object.assign(new Error(`Stado już pisze utwór (${GRY[praca.gra].nazwa}).`), { kod: 409 }); const z = cfg.zajete?.(); if (z) throw Object.assign(new Error(`Karta zajęta: ${z}. Spróbuj później.`), { kod: 409 });
        const ja = praca = { gra, od: teraz().toISOString(), reka };
        ja.obietnica = (async () => { let wpis; try { wpis = { stan: 'gotowe', utwor: await zrob(gra, reka) }; void Promise.resolve().then(() => cfg.poUtworze?.(gra)).catch(() => {}); } catch (e) { wpis = { stan: 'blad', powod: String(e.message).slice(0, 300) }; nadaj(`📻 ⚠️ ${GRY[gra].nazwa}: ${wpis.powod}`, 'blad'); } finally { praca = null; } const s = await czytaj(); s.gry[gra] = { ...(s.gry[gra] ?? {}), ostatni: { ...wpis, kiedy: teraz().toISOString() } }; await zapisz(s); return wpis; })();
        return { gra, od: ja.od };
    }
    /** Pętla: raz na dzień, tylko w nocnym oknie. Dzień zapisany PRZED próbą, więc padnięcie nie zapętla karty. */
    async function sprawdz() { const s = await czytaj(), d = teraz(), h = d.getHours(), dzien = dzienLokalny(d); if (s.wlaczone === false || praca || h < GODZINY[0] || h >= GODZINY[1] || cfg.zajete?.()) return null; for (const gra of Object.keys(GRY)) { if (s.gry[gra]?.dzien === dzien || !katalogi(gra).length) continue; s.gry[gra] = { ...(s.gry[gra] ?? {}), dzien }; await zapisz(s); return zlec(gra, { reka: false }); } return null; }
    function startPetli(co = 10 * 60_000) { if (process.env.OTAKOS_RADIO_GIER === '0' || petla) return; petla = setInterval(() => { void sprawdz().catch(() => {}); }, co); petla.unref?.(); }
    return { zlec, sprawdz, startPetli, pracuje: () => !!praca, czekaj: () => praca?.obietnica ?? Promise.resolve(null), wlacz: async (tak) => { const s = await czytaj(); s.wlaczone = tak !== false; return zapisz(s); },
        stan: async () => { const s = await czytaj(); return { wlaczone: s.wlaczone !== false, godziny: GODZINY, pracuje: praca ? { gra: praca.gra, od: praca.od } : null, gry: await Promise.all(Object.entries(GRY).map(async ([id, g]) => ({ id, nazwa: g.nazwa, utworow: ((await listaGry(id)).utwory ?? []).length, ostatni: s.gry[id]?.ostatni ?? null }))) }; } };
}
export function zamontujTrasyRadiaGier(app, R) {
    const blad = (res, e) => res.status(e.kod ?? 400).json({ success: false, message: e.message });
    app.get('/api/radio-gier', async (_q, res) => { try { res.json({ success: true, ...(await R.stan()) }); } catch (e) { blad(res, e); } });
    app.put('/api/radio-gier', async (q, res) => { try { await R.wlacz(q.body?.wlaczone); res.json({ success: true, ...(await R.stan()) }); } catch (e) { blad(res, e); } });
    app.post('/api/radio-gier/:gra/utwor', (q, res) => { try { res.json({ success: true, zlecenie: R.zlec(q.params.gra) }); } catch (e) { blad(res, e); } });
}
export default { utworzRadioGier, zamontujTrasyRadiaGier, GRY, odczytajPomysl, dopisz, nastrojNa };
