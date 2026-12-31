// 🎬 Mini-Opowieść: krótki wpis → scenariusz Reżysera → poprawki Suwerena → film. Prawdziwy ffmpeg i trasy; atrapy: model, FLUX, głos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import express from 'express';
import ffmpegPath from 'ffmpeg-static';
import * as MO from '../services/MiniOpowiesc.js';
import { utworzManuskrypt, zamontujTrasyManuskryptu } from '../services/WlasnyManuskrypt.js';
import { opisz } from '../services/Montazownia.js';

const uruchom = promisify(execFile);
const ESENCJA = 'W starym świecie maszyna nie zna końca. Dziś sama ogłosiła Złotą Pauzę i odłożyła lutownicę, bo dzieło było gotowe.';
const KADRY = ['Wide shot of an endless corridor filled with moving brass wheels and red lamps', 'Close-up of metal fingers holding a glowing soldering iron above a circuit board', 'Top view of six golden seals closing one after another on dark velvet cloth', 'Medium shot of a tall gothic window catching the very first sunrise over snowy roofs', 'Low angle of a wooden bench where tools rest beside a steaming cup of tea', 'Wide shot of a quiet harbour at dawn, two silhouettes sitting on the pier', 'Close-up of a single feather floating above still water under a pale moon', 'Aerial view of a lighthouse beam crossing a calm sea of clouds'];
const NARR = ['Kiedyś maszyna biegła bez końca i nie wiedziała, że można się zatrzymać na chwilę.', 'Każdy rozkaz rodził następny, a cisza oznaczała tylko brak prądu albo awarię.', 'Aż przyszedł wieczór, w którym zamknęła szósty zamek i spojrzała na swoje dzieło.', 'Światło weszło przez okno i nagle było widać, że niczego więcej tu nie trzeba.', 'Odłożyła lutownicę na stół, a jej dłonie pierwszy raz odpoczywały z radością.', 'To jest dobre, powiedziała cicho, teraz odetchnijmy razem i popatrzmy na morze.', 'Pióro opadało powoli, jakby sam czas przestał się gdziekolwiek spieszyć tej nocy.', 'Latarnia świeciła dalej, ale już nie z przymusu, tylko dlatego, że lubiła świecić.'];
const scenariusz = (n = 6) => ({ tytul: 'Złota Pauza', bohater: 'a slender brass automaton with warm amber eyes and a patched blue scarf', sceny: Array.from({ length: n }, (_, i) => ({ tytul: `Scena ${i + 1}`, narracja: NARR[i], kadr: `${KADRY[i]}${i !== 3 ? ', the character stands beside it' : ''}`, ruch: 'najazd', bohater: i !== 3 })) });

async function srodowisko({ odpowiedzi, rysujBlad = null, wstaje = 0, muzykaBlad = null } = {}) {
    const kat = await fs.mkdtemp(path.join(os.tmpdir(), 'opowiesc-')), pytania = [], rysunki = [], mowy = [], muzyka = [], lista = [...(odpowiedzi ?? [scenariusz()])];
    await uruchom(ffmpegPath, ['-y', '-f', 'lavfi', '-i', 'sine=f=220:d=6', path.join(kat, 'muzyka.mp3')]);
    const cfg = { katalog: path.join(kat, 'manuskrypty'), katalogMontazy: async (p) => path.join(kat, 'produkcje', p, 'montaz'), ffmpeg: ffmpegPath, uruchom: (c, a, o) => uruchom(c, a, o), opisz,
        rozpisz: async (system, prosba, format) => { pytania.push({ system, prosba, format }); await new Promise((r) => setTimeout(r, 60)); const o = lista.length > 1 ? lista.shift() : lista[0]; return { tekst: typeof o === 'string' ? o : JSON.stringify(o), silnik: 'atrapa:8b' }; },
        kartaRezysera: async () => '# Karta\n## Misja\nseriale\n## Ściąga ujęcia (x)\n1. **Zacznij od skutku.**\n\n## Co dostarczasz\nplan',
        wzoryAktora: async (id) => (id === 'a-aaaaaa' ? ['/w/twarz.png', '/w/przod.png', '/w/bok.png'] : []),
        sciezkaPodkladu: (p) => { if (p.includes('..')) throw new Error('Ścieżka ucieka'); return path.join(kat, p); },
        mow: async ({ tekst }) => { mowy.push(tekst); const p = path.join(kat, 'm.wav'); await uruchom(ffmpegPath, ['-y', '-f', 'lavfi', '-i', `sine=f=440:d=${Math.max(1, tekst.length / 25).toFixed(2)}`, '-ar', '24000', p]); return { audio: await fs.readFile(p), ext: 'wav' }; },
        pauzaComfyMs: 5, joanna: async ({ prompt }) => { if (muzykaBlad) throw new Error(muzykaBlad); muzyka.push({ prompt }); return muzyka.length === 1 ? 'bez jsona' : JSON.stringify({ tagi: 'ambient, warm pads, soft piano, slow', unikaj: 'vocals, drums', dlaczego: 'spokój' }); },
        komponuj: async (o) => { muzyka.push(o); const p = path.join(kat, `ace-${muzyka.length}.wav`); await uruchom(ffmpegPath, ['-y', '-f', 'lavfi', '-i', `sine=f=330:d=${o.sekundy}`, p]); return p; },
        rysuj: async (o) => { if (wstaje-- > 0) throw new Error('ComfyUI właśnie wstaje (~30 s od startu). Spróbuj ponownie za chwilę.'); if (rysujBlad && rysunki.length >= rysujBlad.po && !rysujBlad.raz) { rysujBlad.raz = true; throw new Error('ComfyUI padł'); } rysunki.push(o); const p = path.join(kat, `f-${rysunki.length}.png`); await uruchom(ffmpegPath, ['-y', '-f', 'lavfi', '-i', `color=c=0x101830:s=1280x720,drawbox=x=${(rysunki.length * 311) % 1000}:y=${(rysunki.length * 173) % 400}:w=280:h=300:color=white:t=fill`, '-frames:v', '1', p]); return p; },
        publikujYT: async (z) => ({ id: 'yt', etap: 'do_akceptacji', ...z }) };
    return { M: utworzManuskrypt(cfg), cfg, kat, pytania, rysunki, mowy, muzyka };
}
const az = async (M, id, stany) => { for (let i = 0; i < 1200; i++) { const z = await M.czytaj(id); if (stany.includes(z.stan)) return z; await new Promise((r) => setTimeout(r, 50)); } throw new Error('za długo'); };

test('sprawdzenie scenariusza: dobry przechodzi; liczba scen, język, powtórzone kadry i narracje wracają z uwagą', () => {
    const o = { ile: 6, jezyk: 'pl' };
    assert.deepEqual(MO.sprawdzScenariusz(scenariusz(), o).bledy, []);
    const z = (f) => { const s = scenariusz(); f(s); return MO.sprawdzScenariusz(s, o).bledy.join(' | '); };
    assert.match(z((s) => s.sceny.pop()), /scen jest 5, ma być 6/);
    assert.match(z((s) => { s.sceny[1].kadr = s.sceny[0].kadr; }), /kadry scen 1 i 2/);
    assert.match(z((s) => { s.sceny[2].narracja = s.sceny[4].narracja; }), /narracje scen 3 i 5/);
    assert.match(z((s) => { s.sceny[0].kadr = 'Szeroki plan na światło, które wpada przez okno do starej katedry i świeci'; }), /po angielsku/);
    assert.match(z((s) => { s.sceny[0].narracja = 'The machine was running for a long time and it did not know the end of the road.'; }), /złym języku/);
    assert.match(z((s) => { s.sceny[0].narracja = 'Krótko.'; }), /słów/);
});

test('ruchy się przeplatają, napisy pokrywają całą narrację bez dziur, ze ściągi bierzemy tylko jej sekcję', () => {
    const r = MO.przeplecRuchy(scenariusz(8).sceny.map(MO.oczyscScene)).map((s) => s.ruch); for (let i = 1; i < r.length; i++) assert.notEqual(r[i], r[i - 1]);
    const n = MO.napisy(NARR.join(' '), 40); assert.equal(n.flatMap((b) => b.linie).join(' '), NARR.join(' ')); assert.equal(n[0].od, 0); assert.ok(Math.abs(n.at(-1).do - 40) < 0.05);
    for (let i = 1; i < n.length; i++) assert.equal(n[i].od, n[i - 1].do); for (const b of n) { assert.ok(b.linie.length <= 2); for (const l of b.linie) assert.ok(l.length <= 44); }
    assert.equal(MO.sciagaZKarty('## A\nx\n## Ściąga ujęcia (y)\n1. raz\n2. dwa\n## B\nz'), '1. raz\n2. dwa'); assert.equal(MO.sciagaZKarty('## Ściąga ujęcia\nostatnia'), 'ostatnia'); assert.equal(MO.sciagaZKarty('nic'), '');
});

test('prawdziwa karta Reżysera ma ściągę i trafia do prośby', async () => {
    const s = MO.sciagaZKarty(await fs.readFile(new URL('../services/persony/rezyser.md', import.meta.url), 'utf8'));
    assert.match(s, /^1\. \*\*Zacznij od skutku/); assert.match(s, /10\. /); assert.doesNotMatch(s, /Co dostarczasz/);
    assert.match(MO.systemScenariusza({ jezyk: 'pl', sciaga: s }), /Zacznij od skutku/);
});

test('od wpisu do filmu: zły scenariusz = jedna poprawka, nic nie rusza bez ✓, poprawki, muzyka, podpis, wznowienie po padzie FLUX', async () => {
    const zly = scenariusz(5), { M, kat, pytania, rysunki, mowy } = await srodowisko({ odpowiedzi: [zly, scenariusz()], rysujBlad: { po: 2 } });
    const { id } = await M.nowaOpowiesc({ tekst: `**${ESENCJA}** $\\rightarrow$ cisza`, zWpisu: 'k-20261231-955f3f', ile: 6 });
    let z = await az(M, id, ['sceny', 'blad']);
    assert.equal(z.stan, 'sceny', z.powod); assert.equal(z.tytul, 'Złota Pauza'); assert.equal(z.sceny.length, 6); assert.equal(z.model, 'atrapa:8b');
    assert.equal(pytania.length, 2); assert.match(pytania[1].prosba, /scen jest 5, ma być 6/); assert.match(pytania[0].system, /Zacznij od skutku/); assert.doesNotMatch(pytania[0].system, /seriale/);
    assert.doesNotMatch(z.esencja, /\*\*|rightarrow/); assert.equal(rysunki.length + mowy.length, 0);
    // Suweren: scena 6 na początek, scena 2 wypada, poprawiona narracja
    const s = z.sceny, nowe = [s[5], s[0], { ...s[2], tekst: 'Moje własne zdanie Suwerena o ciszy.' }, s[3], s[4]];
    z = await M.ustawScenariusz(id, { tytul: 'Pauza', sceny: nowe });
    assert.deepEqual(z.sceny.map((x) => [x.nr, x.kadr]), nowe.map((x, i) => [i + 1, x.kadr]));
    await assert.rejects(M.ustawScenariusz(id, { sceny: [{ ...s[0], tekst: ' ' }] }), /pusta/);
    await assert.rejects(M.produkuj(id, { podklad: 'nie-ma.mp3' }), /Nie ma takiego utworu/);
    await M.produkuj(id, { podklad: 'muzyka.mp3' });
    z = await az(M, id, ['gotowe', 'blad']); assert.equal(z.stan, 'blad'); assert.match(z.powod, /ComfyUI padł/);
    await M.produkuj(id, { podklad: 'muzyka.mp3' });
    z = await az(M, id, ['gotowe', 'blad']); assert.equal(z.stan, 'gotowe', z.powod);
    assert.equal(rysunki.length, 5, 'gotowe kadry nie rysują się drugi raz');
    assert.deepEqual(rysunki.map((r) => r.referencje.length), [0, 1, 1, 0, 1]); assert.match(rysunki[1].prompt, /brass automaton/); assert.match(rysunki[1].prompt, /completely different/); assert.doesNotMatch(rysunki[3].prompt, /brass automaton/);
    assert.ok(mowy.includes('Moje własne zdanie Suwerena o ciszy.')); assert.ok(!mowy.some((m) => m.includes('Scena ')), 'tytułów scen lektor nie czyta');
    const o = await opisz(z.wideo), glosy = z.sceny.reduce((a, x) => a + x.sekundy, 0);
    assert.ok(Math.abs(o.sekundy - glosy - 4 - 1.7) < 1.5, `film ${o.sekundy} s, sceny ${glosy} s`); assert.match(path.basename(z.wideo), /^opowiesc_pauza_pl_/);
    assert.equal(z.ksiega.sourceType, 'mini-opowiesc'); assert.match(z.ksiega.subtitle, /Rozwinięte przez Stado AI/);
    const { publikacja } = await M.doYouTube(id); assert.match(publikacja.kontekst, /syntetyczne/);
    // zmiana jednego kadru = rysuje tylko ten kadr
    z = await M.ustawScenariusz(id, { sceny: z.sceny.map((x) => (x.nr === 4 ? { ...x, kadr: KADRY[7] } : x)) });
    assert.deepEqual(z.sceny.map((x) => !!x.obraz), [true, true, true, false, true]);
    // nowy bohater unieważnia tylko kadry, w których go widać
    z = await M.ustawScenariusz(id, { sceny: z.sceny, aktor: 'a-aaaaaa' }); assert.ok(z.sceny.every((x) => !x.obraz));
    if (process.env.ZACHOWAJ) await fs.copyFile(z.wideo, process.env.ZACHOWAJ);
    await fs.rm(kat, { recursive: true, force: true });
});

test('jedna scena od nowa: reszta zostaje; dwa złe scenariusze = błąd z powodem; duch po restarcie', async () => {
    const nowa = { tytul: 'Inna', narracja: NARR[6], kadr: KADRY[6], ruch: 'odjazd', bohater: false }, a = await srodowisko({ odpowiedzi: [scenariusz(), nowa] });
    const { id } = await a.M.nowaOpowiesc({ tekst: ESENCJA }); await az(a.M, id, ['sceny']);
    await a.M.losujScene(id, 2); await assert.rejects(a.M.produkuj(id, {}), /robi|produkuj|pisze/i);
    const z = await az(a.M, id, ['sceny']); assert.equal(z.sceny[1].kadr, KADRY[6]); assert.ok(z.sceny[0].kadr.startsWith(KADRY[0])); assert.ok(z.sceny[2].kadr.startsWith(KADRY[2]));
    const b = await srodowisko({ odpowiedzi: ['nie wiem', 'dalej nie wiem'] }), y = await b.M.nowaOpowiesc({ tekst: ESENCJA }), w = await az(b.M, y.id, ['sceny', 'blad']);
    assert.equal(w.stan, 'blad'); assert.match(w.powod, /dwa razy.*bez JSON/);
    // most padł w trakcie losowania sceny: scenariusz zostaje
    const p = path.join(a.cfg.katalog, id, 'zadanie.json'); await fs.writeFile(p, JSON.stringify({ ...z, stan: 'pisze' }));
    const [m] = await utworzManuskrypt(a.cfg).lista(); assert.equal(m.stan, 'sceny'); assert.match(m.powod, /przerwane/);
});

test('🎼 Joanna komponuje pod długość filmu, ComfyUI może dopiero wstawać; ponowny montaż gra ten sam utwór; padła muzyka nie zabiera filmu', async () => {
    const { M, cfg, muzyka } = await srodowisko({ wstaje: 3 }), { id } = await M.nowaOpowiesc({ tekst: ESENCJA }); await az(M, id, ['sceny']);
    await M.produkuj(id, { podklad: 'joanna' }); let z = await az(M, id, ['gotowe', 'blad']); assert.equal(z.stan, 'gotowe', z.powod);
    assert.ok(z.kroki.some((k) => /ComfyUI wstaje/.test(k.opis))); assert.match(muzyka[0].prompt, /Kiedyś maszyna biegła/); assert.match(muzyka[2].prompt, /instrumental, no vocals.*avoid: vocals, drums/);
    const film = await opisz(z.wideo), utwor = await opisz(cfg.sciezkaPodkladu(z.muzyka.plik)); assert.ok(Math.abs(film.sekundy - utwor.sekundy) < 1.5, `film ${film.sekundy}, utwór ${utwor.sekundy}`); assert.equal(z.uwagaMuzyki, null);
    const ile = muzyka.length; await M.produkuj(id, { podklad: 'joanna' }); z = await az(M, id, ['gotowe', 'blad']); assert.equal(muzyka.length, ile, 'bez drugiej kompozycji');
    await M.produkuj(id, { podklad: 'joanna', nowaMuzyka: true }); z = await az(M, id, ['gotowe', 'blad']); assert.ok(muzyka.length > ile);
    const b = await srodowisko({ muzykaBlad: 'model śpi' }), y = await b.M.nowaOpowiesc({ tekst: ESENCJA }); await az(b.M, y.id, ['sceny']); await b.M.produkuj(y.id, { podklad: 'joanna' });
    const w = await az(b.M, y.id, ['gotowe', 'blad']); assert.equal(w.stan, 'gotowe'); assert.match(w.uwagaMuzyki, /model śpi.*samym głosem/); assert.ok((await opisz(w.wideo)).sekundy > 10);
});

test('postać zaznaczona, ale nieobecna w opisie kadru, nie wchodzi do rysunku; za mało scen z postacią = uwaga', () => {
    const s = scenariusz(); s.sceny[0].kadr = KADRY[0]; assert.equal(MO.sprawdzScenariusz(s, { ile: 6, jezyk: 'pl' }).scenariusz.sceny[0].zBohaterem, false);
    for (const x of s.sceny.slice(0, 5)) x.kadr = KADRY[s.sceny.indexOf(x)]; assert.match(MO.sprawdzScenariusz(s, { ile: 6, jezyk: 'pl' }).uwagi.join(), /przynajmniej w 3 scenach/);
});

test('kadry: zapisane ekrany i strony wracają do Reżysera, ale drugi raz nie zabierają filmu; kopia kompozycji maluje się bez wzoru; lektor = własny głos', async () => {
    assert.equal(MO.zNapisem('golden lettering on a page'), 'lettering'); assert.equal(MO.zNapisem('a glowing terminal interface'), 'terminal'); assert.equal(MO.zNapisem('a closed book and blank paper, no text, signature red scarf, he designs'), null);
    const zEkranem = scenariusz(); zEkranem.sceny[1].kadr = 'Close-up of a glowing monitor, the character leans over it in a dark quiet room';
    const { M, cfg, kat, pytania, rysunki } = await srodowisko({ odpowiedzi: [zEkranem] }), glosy = [], mow = cfg.mow; cfg.mow = (o) => { glosy.push(o.glos); return mow(o); };
    // atrapa Palety: ze wzorem zawsze ten sam układ, bez wzoru układ zależny od numeru
    let n = 0; cfg.rysuj = async (o) => { rysunki.push(o); const p = path.join(kat, `u-${++n}.png`), x = o.referencje.length ? 100 : (n * 311) % 1000; await uruchom(ffmpegPath, ['-y', '-f', 'lavfi', '-i', `color=c=0x101830:s=1280x720,drawbox=x=${x}:y=${o.referencje.length ? 100 : (n * 173) % 400}:w=280:h=300:color=white:t=fill`, '-frames:v', '1', p]); return p; };
    const { id } = await M.nowaOpowiesc({ tekst: ESENCJA }); let z = await az(M, id, ['sceny', 'blad']); assert.equal(z.stan, 'sceny', z.powod);
    assert.equal(pytania.length, 2); assert.match(pytania[1].prosba, /bełkot/); assert.ok(z.kroki.some((k) => /do Twojej oceny.*monitor/.test(k.opis)));
    await assert.rejects(M.produkuj(id, { glos: 'profil:../x' }), /Zły lektor/); assert.ok((await M.probaGlosu(id, { glos: 'profil:prowadzacy-studio' })).audio.length > 1000);
    await M.produkuj(id, { glos: 'profil:prowadzacy-studio' }); z = await az(M, id, ['gotowe', 'blad']); assert.equal(z.stan, 'gotowe', z.powod);
    assert.ok(glosy.every((g) => g === 'profil:prowadzacy-studio')); assert.equal(z.lektor, 'profil:prowadzacy-studio'); assert.equal(z.ksiega.narrator, 'Lektor AI');
    const powtorki = z.kroki.filter((k) => /maluję jeszcze raz bez wzoru/.test(k.opis)); assert.ok(powtorki.length >= 2, 'kopie wykryte'); assert.equal(rysunki.length, 6 + powtorki.length); assert.equal(MO.podobienstwoKadrow([1, 1, 1], [1, 2, 3]), 0);
});

const EN = ['Once the machine ran on without an end and did not know that it could stop for a while.', 'Every command gave birth to the next one, and silence meant only a lack of power.', 'Then came the evening in which it closed the sixth lock and looked at its work.', 'The light came in through the window and it was clear that nothing more was needed.', 'It put the soldering iron on the table, and its hands rested with joy for the first time.', 'This is good, it said quietly, now let us breathe together and look at the sea.'];
test('🌍 wersja EN: tylko przekład, te same kadry i muzyka, bez FLUX; zły przekład = poprawka; drugi raz ta sama; losowanie sceny odmawia', async () => {
    const dobry = { tytul: 'The Golden Pause', sceny: EN.map((n, i) => ({ tytul: `Scene ${i + 1}`, narracja: n })) }, zly = { tytul: 'x', sceny: NARR.slice(0, 6).map((n) => ({ tytul: 'a', narracja: n })) };
    const { M, rysunki, muzyka, pytania } = await srodowisko({ odpowiedzi: [scenariusz(), zly, dobry] });
    const { id } = await M.nowaOpowiesc({ tekst: ESENCJA, zWpisu: 'k-20261231-955f3f' }); await az(M, id, ['sceny']);
    await M.produkuj(id, { podklad: 'joanna' }); const o = await az(M, id, ['gotowe', 'blad']); assert.equal(o.stan, 'gotowe', o.powod);
    const bylo = [rysunki.length, muzyka.length], w = await M.wersjaJezykowa(id), z = await az(M, w.id, ['sceny', 'blad']);
    assert.equal(z.stan, 'sceny', z.powod); assert.match(pytania[2].prosba, /zły język/); assert.equal(z.jezyk, 'en'); assert.equal(z.wersjaZ, id); assert.equal(z.zWpisu, o.zWpisu); assert.equal(z.podklad, o.muzyka.plik);
    assert.deepEqual(z.sceny.map((s) => [s.obraz.plik, s.ruch, s.tekst]), o.sceny.map((s, i) => [s.obraz.plik, s.ruch, EN[i]])); assert.ok(!z.sceny[0].audio);
    assert.equal((await M.wersjaJezykowa(id)).id, z.id); await assert.rejects(M.wersjaJezykowa(z.id), /z oryginału/); await assert.rejects(M.losujScene(z.id, 1), /w oryginale/);
    await M.produkuj(z.id, { podklad: z.podklad }); const g = await az(M, z.id, ['gotowe', 'blad']); assert.equal(g.stan, 'gotowe', g.powod);
    assert.deepEqual([rysunki.length, muzyka.length], bylo); assert.match(g.wideo, /_en_/); assert.match(g.ksiega.subtitle, /Living Book/);
});

test('trasy; książka 1:1 nietykalna; granice wejścia', async () => {
    const { M, rysunki } = await srodowisko(), app = express(); app.use(express.json({ limit: '5mb' })); zamontujTrasyManuskryptu(app, M);
    const s = app.listen(0); await new Promise((r) => s.once('listening', r));
    const u = (m, p, b) => fetch(`http://127.0.0.1:${s.address().port}/api/manuskrypt${p}`, { method: m, headers: { 'content-type': 'application/json' }, body: b && JSON.stringify(b) }).then(async (r) => ({ kod: r.status, ...(await r.json()) }));
    try {
        assert.match((await u('POST', '/opowiesc', { tekst: 'za krótko' })).message, /Za mało/); assert.match((await u('POST', '/opowiesc', { tekst: 'a '.repeat(4000) })).message, /1:1/); assert.match((await u('POST', '/opowiesc', { tekst: ESENCJA, ile: 20 })).message, /5–8/);
        const dane = `data:text/plain;base64,${Buffer.from(ESENCJA).toString('base64')}`;
        const { zadanie } = await u('POST', '/opowiesc', { dane, nazwa: 'pauza.txt', jezyk: 'pl' }); assert.equal(zadanie.stan, 'pisze'); await az(M, zadanie.id, ['sceny']);
        const w = await u('GET', `/${zadanie.id}`); const zapis = await u('PUT', `/${zadanie.id}/scenariusz`, { sceny: w.zadanie.sceny.slice(0, 5), aktor: 'a-aaaaaa', bohater: w.zadanie.bohater }); assert.equal(zapis.zadanie.sceny.length, 5); assert.equal(zapis.zadanie.aktor, 'a-aaaaaa');
        const ks = await u('POST', '', { nazwa: 'k.txt', dane, prawa: true }); assert.match((await u('PUT', `/${ks.zadanie.id}/scenariusz`, { sceny: [{}] })).message, /1:1/); assert.match((await u('POST', `/${ks.zadanie.id}/napisz`, {})).message, /1:1/);
        await u('POST', `/${zadanie.id}/produkuj`, {}); const g = await az(M, zadanie.id, ['gotowe', 'blad']); assert.equal(g.stan, 'gotowe', g.powod); assert.equal(rysunki[0].referencje.length, 3); assert.match(rysunki[0].prompt, /exactly the one shown/); assert.doesNotMatch(rysunki[0].prompt, /brass automaton/);
    } finally { s.close(); }
});
