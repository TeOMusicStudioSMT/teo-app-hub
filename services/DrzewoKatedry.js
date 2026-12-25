/**
 * 🌳 Żywe Drzewo Katedry (Suweren 2026-12-25): Korzeń = most, siedem konarów = studia, liście = segmenty. Drzewo pamięta
 * (węzeł produkcyjny: GDD, kamienie, historia) i łączy (synapsy między segmentami). Widok: `/drzewo/`.
 *
 * ZASADY
 *  - Historia nie jest przepisywana ręcznie: zmiany kodu czytamy z gita, wydania z paczek gier, wyniki z Biegów. Plik węzła
 *    (`wezly/<id>.json`) trzyma tylko to, czego nikt inny nie wie: wpisy Suwerena i meldunki stada. Obok leży czytelny `<id>.md`.
 *  - GDD ma jedno źródło prawdy: `_OtakOs_Apki/<gra>/gdd.json` (Reżyser w Game Studio). Tu go tylko czytamy.
 *  - Synapsa działa tylko wtedy, gdy ma kod w `DZIALANIA`. Każdą inną parę można narysować, ale `dziala: false` mówi wprost,
 *    że to na razie zapis zamiaru.
 *  - Rozłączenie zatrzymuje działanie. Radio znika z TeoQuest; filmy już skopiowane do Zebrry zostają, bo mogły pójść dalej.
 */
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';

const APKI = (id) => ({ katalog: 'apki', id });
/** Drzewo jako dane. `repo` + `sciezki` = skąd czytać historię; `link` = dokąd prowadzi „Otwórz”. */
export const DRZEWO = [
    { id: 'game-studio', nazwa: 'TeO Game Studio', znak: '🎮', barwa: '150 62%', opis: 'Gry Katedry. Każda ma swój węzeł produkcyjny: GDD, kamienie milowe i historię.', link: '/apps/games/', repo: { katalog: 'studia', id: 'TeO_Games_Studio' }, galezie: [
        { id: 'teoquest', nazwa: 'TeoQuest', znak: '🌫️', gra: 'teoquest', opis: 'Drużynowe RPG w mgle: polana, Ruiny Katedry, relikty i portale.' },
        { id: 'ach-squer', nazwa: 'ACH SQUER', znak: '♟️', gra: 'ach-squer', opis: 'Arena 8×8: zagadka rundy, Piec Alchemiczny i Piedestał.' },
        { id: 'teterhia', nazwa: 'Teterhia', znak: '🏝️', gra: 'teterhia-wieczna-saga', opis: 'Świat z ziarna: wyspa, questy Kustosza, kopanie i budowanie.' },
        { id: 'room-companion', nazwa: 'RooM Companion', znak: '🗝️', gra: 'swiaty-katedry', opis: 'Pokoje zagadek, które przechodzi człowiek albo Towarzysz AI.' },
        { id: 'one-jo-puso', nazwa: 'One Jo-Puso', znak: '⛵', gra: 'one-jo-puso', opis: 'Piraci Latarni: archipelag pod mgłą i stół karciany.' },
    ] },
    { id: 'story', nazwa: 'TeO Story', znak: '🎬', barwa: '274 62%', opis: 'Opowieści i obraz: Reżyser, Tablica Produkcji, Montażownia i Żywe Księgi.', link: '/apps/story/', repo: { katalog: 'studia', id: 'TeO_Story_Studio' }, galezie: [
        { id: 'studio-zebrra', nazwa: 'Zebra Studio', znak: '🦓', opis: 'Studio sportu, tańca i wiadomości z prowadzącymi 3D.', link: '/apki/studio-zebrra/', repo: APKI('studio-zebrra') },
        { id: 'vork', nazwa: 'vork', znak: '⚡', opis: 'Nakładki i ruch graficzny na nagraniach. Pracuje w tle, bez własnego okna.', repo: { katalog: 'most' }, sciezki: ['services/NakladkiVork.js'] },
        { id: 'wideopodcast', nazwa: 'Wideopodcast', znak: '🎙️', opis: 'Studio na żywo: kamery, goście, nadawanie na kilka kanałów i pilot w telefonie.', repo: { katalog: 'most' }, sciezki: ['services/StudioRelayService.js', 'services/PilotStudiaService.js', 'components/PodcastCore.tsx'] },
        { id: 'bieg-sprawnosci', nazwa: 'Bieg Sprawnościowy', znak: '🏃', opis: 'Model gra sam w gry Katedry. Zostają wyniki i filmy.', link: '/bieg/', repo: { katalog: 'most' }, sciezki: ['services/BiegSprawnosci.js', 'public/bieg'] },
    ] },
    { id: 'music', nazwa: 'TeO Music', znak: '🎵', barwa: '330 66%', opis: 'Muzyka Katedry: kompozycja, jam z Joanną, mastering i biblioteka.', link: '/apps/music/', repo: { katalog: 'studia', id: 'TeO_Music_Studio' }, galezie: [
        { id: 'teofon', nazwa: 'TeOfon Studio', znak: '📜', opis: 'Świetlista partytura i Rolowany Pergamin: utwór, który widać.', link: '/apps/story/#szafa', repo: { katalog: 'studia', id: 'TeO_Story_Studio' }, sciezki: ['src/lib/pergamin000g.ts', 'src/lib/partytura000g.ts', 'src/components/SzafaGrajaca.tsx'] },
        { id: 'jukebox', nazwa: 'Jukebox', znak: '📻', opis: 'Albumy Katedry w Boxach, do słuchania na teostory.studio.', link: 'https://teostory.studio/', repo: { katalog: 'studia', id: 'TeOStory.studio-on-demaind' }, sciezki: ['src/jukebox'] },
        { id: 'radio-latarni', nazwa: 'Radio Latarni', znak: '🔦', opis: 'Stado dorzuca jeden utwór dziennie, w klimacie gry.', link: '/apki/one-jo-puso/', repo: { katalog: 'most' }, sciezki: ['services/RadioGier.js'] },
    ] },
    { id: 'fashion', nazwa: 'TeO Fashion', znak: '👗', barwa: '12 72%', opis: 'Kolekcje postaci, nadruki i paczki do sklepu.', link: 'http://localhost:3000/', repo: { katalog: 'studia', id: 'TeO_Fashion_Studio' }, galezie: [] },
    { id: 'app', nazwa: 'TeO App', znak: '🛠️', barwa: '190 70%', opis: 'Narzędzia i aplikacje pisane przez Kodeksa.', link: '/apps/app/', repo: { katalog: 'studia', id: 'TeO_App_Studio' }, galezie: [] },
    { id: 'stado', nazwa: 'Stado AI', znak: '🐣', barwa: '46 78%', opis: 'TeOgochi i modele, które pracują, gdy Ty odpoczywasz.', link: '/swiat/', repo: { katalog: 'most' }, sciezki: ['services/Stado.js', 'services/ProjektStada.js', 'services/ModeleAgentow.js'], galezie: [
        { id: 'darmowa-pula', nazwa: 'Darmowa pula NIM', znak: '☁️', opis: 'NVIDIA NIM na czele, potem reszta darmowych dostawców. Bez rachunku, z limitami.', repo: { katalog: 'most' }, sciezki: ['services/DarmowaPula.js', 'services/SilnikiTowarzysza.js'] },
        { id: 'nocna-zmiana', nazwa: 'Nocna Zmiana', znak: '🌙', opis: 'Kolejka zadań, które Katedra robi nocą.', repo: { katalog: 'most' }, sciezki: ['services/NocnaZmiana.js'] },
    ] },
    { id: 'skarbiec', nazwa: 'Skarbiec GRV', znak: '🔏', barwa: '222 74%', opis: 'Księga, własność przedmiotów i podpis Katedry.', repo: { katalog: 'most' }, sciezki: ['services/KsiegaTozsamosc.js', 'services/VaultService.js'], galezie: [
        { id: 'ksiega-wlasnosci', nazwa: 'Księga Własności', znak: '📖', opis: 'Każdy przedmiot z gry ma jeden egzemplarz i jedno miejsce naraz.', repo: { katalog: 'most' }, sciezki: ['services/WlasnoscPrzedmiotow.js'] },
        { id: 'podpis-katedry', nazwa: 'Podpis Katedry', znak: '✒️', opis: 'Pieczęć ed25519, po której inna Katedra pozna, że przedmiot jest nasz.', repo: { katalog: 'most' }, sciezki: ['services/PieczecPrzedmiotu.js', 'services/Wizytowka.js'] },
    ] },
];
export const SEGMENTY = new Map(DRZEWO.flatMap((p) => [[p.id, { ...p, pien: p.id }], ...p.galezie.map((g) => [g.id, { ...g, barwa: p.barwa, pien: p.id }])]));
const GRY = [...SEGMENTY.values()].filter((s) => s.gra);
/** Połączenia, które są częścią kodu gier i mostu: widać je, ale nie da się ich rozpiąć jednym kliknięciem. */
export const WROSNIETE = [
    ['radio-latarni', 'one-jo-puso', 'Radio gra na pokładzie'], ...['teoquest', 'ach-squer', 'room-companion', 'one-jo-puso'].map((g) => ['bieg-sprawnosci', g, 'Dyscyplina Biegu']),
    ['podpis-katedry', 'ksiega-wlasnosci', 'Pieczęć pod każdym przedmiotem'], ['ksiega-wlasnosci', 'teoquest', 'Relikty drużyny'], ['ksiega-wlasnosci', 'one-jo-puso', 'Karty jako przedmioty'],
].map(([z, d, opis]) => ({ id: `${z}>${d}`, z, do: d, opis }));
export const STARTOWE = [['radio-latarni', 'teoquest'], ['bieg-sprawnosci', 'studio-zebrra'], ['stado', 'teoquest']];
export const MAX_POLACZEN = 60, UTWOROW_W_TEOQUEST = 6;

/** Która synapsa coś robi (czyste). Zwraca opis dla człowieka albo null. */
export function dzialanie(z, d) {
    if (z === 'radio-latarni' && d === 'teoquest') return { typ: 'radio', opis: 'Utwory dnia z Radia Latarni grają też podczas wyprawy w TeoQuest.' };
    if (z === 'bieg-sprawnosci' && d === 'studio-zebrra') return { typ: 'bieg', opis: 'Skrót każdego zachowanego biegu trafia do materiałów Zebry w Montażowni TeO Story.' };
    if (z === 'stado' && SEGMENTY.get(d)?.gra) return { typ: 'meldunek', opis: `Raz dziennie, gdy w kodzie coś się zmieniło, stado dopisuje meldunek do historii ${SEGMENTY.get(d).nazwa}. Do chmury idą tylko tytuły zmian.` };
    return null;
}
/** Para z kliknięć → synapsa w dobrą stronę (gdy działa tylko odwrotnie, odwracamy). Czyste. */
export function ustawPare(a, b) {
    if (!SEGMENTY.has(a) || !SEGMENTY.has(b)) throw Object.assign(new Error('Nie ma takiego segmentu na Drzewie.'), { kod: 404 });
    if (a === b) throw Object.assign(new Error('Segment nie łączy się sam ze sobą.'), { kod: 400 });
    if (!dzialanie(a, b) && dzialanie(b, a)) return [b, a]; return [a, b];
}
export function mozliwe() { const w = []; for (const a of SEGMENTY.keys()) for (const b of SEGMENTY.keys()) { const d = a !== b && dzialanie(a, b); if (d) w.push({ z: a, do: b, opis: d.opis }); } return w; }

/** Wyjście `git log --format=%H%x1f%aI%x1f%s` → wpisy historii. Czyste. */
export const czytajGita = (t) => String(t).split('\n').map((l) => l.split('\x1f')).filter((x) => x.length === 3 && /^[0-9a-f]{40}$/.test(x[0])).map(([h, kiedy, tresc]) => ({ rodzaj: 'kod', kiedy: new Date(kiedy).toISOString(), tresc: tresc.slice(0, 240), hash: h.slice(0, 7) }));
const wykonane = (k) => (k.zadania ?? []).filter((z) => z.stan === 'gotowe').length;
export const stanKamienia = (k) => { const n = (k.zadania ?? []).length, g = wykonane(k); return n && g === n ? 'gotowy' : g ? 'w toku' : 'czeka'; };
const NAZWY_SEKCJI = { wizja: 'Wizja', mechanika: 'Mechanika', fabula: 'Fabuła', postacie: 'Postacie', wizual: 'Wygląd', audio: 'Dźwięk', technika: 'Technika' };
const duza = (t) => String(t ?? '').replace(/^./u, (z) => z.toUpperCase());
/** GDD jako czytelny Markdown (węzeł i `docs/GDD.md` w repo gry). Czyste. */
export function gddMd(g) {
    const l = [`# ${g.tytul}`, '', `${duza(g.gatunek)}. ${duza(g.perspektywa)}. Platformy: ${(g.platformy ?? []).join(', ')}.`, ''];
    for (const [k, n] of Object.entries(NAZWY_SEKCJI)) if (g.sekcje?.[k]) l.push(`## ${n}`, '', g.sekcje[k], '');
    if (g.kamienie?.length) { l.push('## Kamienie milowe', ''); for (const k of g.kamienie) { l.push(`### ${k.tytul} (${stanKamienia(k)}, ${wykonane(k)} z ${k.zadania.length})`, ''); if (k.opis) l.push(k.opis, ''); for (const z of k.zadania) l.push(`- [${z.stan === 'gotowe' ? 'x' : ' '}] ${z.tresc.replace(/\s+/g, ' ')}`); l.push(''); } }
    return `${l.join('\n').trim()}\n`;
}
/** Odpowiedź stada → zdania do historii. Zła = wyjątek. Czyste. */
export function oczyscMeldunek(t) {
    const a = String(t ?? '').replace(/<think>[\s\S]*?(<\/think>|$)/gi, '').replace(/```[\s\S]*?```/g, '').replace(/[*_#`>]/g, '').replace(/\s+/g, ' ').trim().replace(/^(meldunek|raport)\s*:\s*/i, '');
    if (a.length < 30) throw new Error('stado odpowiedziało za krótko'); if (a.length <= 600) return a; const c = a.slice(0, 600), k = Math.max(c.lastIndexOf('. '), c.lastIndexOf('! '), c.lastIndexOf('? ')); return k > 200 ? c.slice(0, k + 1) : `${c.trimEnd()}…`;
}
/** Zmiana, której gracz nie zobaczy (dokumentacja, testy, porządki) — do meldunku nie idzie. Czyste. */
export const dlaGracza = (tresc) => !/^(docs|test|tests|chore|ci|style|build|merge)\b[^:]*:/i.test(String(tresc).trim());
const slug = (t) => String(t).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[łŁ]/g, 'l').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'model';

/**
 * cfg: { katalog, katalogi: {apki, studia, most}, katalogPaczek, katalogProdukcji, uruchom (execFile), wczytajGdd(gra), biegi(), filmBiegu(id), pula({system, wiadomosci}), sondy: {[id]: async () => ({stan, tekst})}, szyna?, teraz? }
 */
export function utworzDrzewo(cfg) {
    const teraz = cfg.teraz ?? (() => new Date()), PLIK = path.join(cfg.katalog, 'drzewo-polaczenia.json'), WEZLY = path.join(cfg.katalog, 'wezly'); let kolejka = Promise.resolve(), petla = null; const wyniki = new Map(), schowek = new Map(), pisza = new Set();
    const poKolei = (f) => { const p = kolejka.then(f, f); kolejka = p.catch(() => {}); return p; };
    const zapiszPlik = async (p, t) => { await fs.mkdir(path.dirname(p), { recursive: true }); const tmp = `${p}.${process.pid}.tmp`; await fs.writeFile(tmp, t); await fs.rename(tmp, p); };
    const nadaj = (tresc) => cfg.szyna?.nadaj?.({ agent: 'drzewo', rodzaj: 'praca', tresc })?.catch?.(() => {});
    const segment = (id) => { const s = SEGMENTY.get(id); if (!s) throw Object.assign(new Error('Nie ma takiego segmentu na Drzewie.'), { kod: 404 }); return s; };

    // ── synapsy ──
    async function polaczenia() { try { const d = JSON.parse(await fs.readFile(PLIK, 'utf8')); return (Array.isArray(d?.polaczenia) ? d.polaczenia : []).filter((x) => SEGMENTY.has(x?.z) && SEGMENTY.has(x?.do)); } catch (e) { if (e.code === 'ENOENT') return null; throw Object.assign(new Error(`Nie umiem odczytać drzewo-polaczenia.json (${e.message}). Nic nie zmieniam, popraw plik.`), { kod: 500 }); } }
    const zapiszPolaczenia = (l) => zapiszPlik(PLIK, `${JSON.stringify({ wersja: 1, zmieniono: teraz().toISOString(), polaczenia: l }, null, 2)}\n`);
    const opisz = (x) => { const d = dzialanie(x.z, x.do), w = wyniki.get(x.id); return { ...x, dziala: !!d, opis: d?.opis ?? 'Zapisane na Drzewie. Na razie nic nie robi, bo ta para nie ma jeszcze kodu.', ...(w ? { wynik: w } : {}) }; };
    const lista = async () => ((await polaczenia()) ?? []).map(opisz);
    const polaczone = async (z, d) => ((await polaczenia()) ?? []).some((x) => x.z === z && x.do === d);
    /** Wykonuje działanie synapsy i zapamiętuje wynik (dobry albo powód). */
    async function uruchomDzialanie(x, wlacz) {
        const d = dzialanie(x.z, x.do); if (!d) return null; let w;
        try { w = { ok: true, tekst: await { radio: synchronizujRadio, bieg: synchronizujBiegi, meldunek: (tak) => (tak ? meldunek(x.do) : 'Stado już tu nie pisze.') }[d.typ](wlacz) }; } catch (e) { w = { ok: false, tekst: String(e.message).slice(0, 260) }; }
        w.kiedy = teraz().toISOString(); if (wlacz) wyniki.set(x.id, w); else wyniki.delete(x.id); return w;
    }
    async function polacz(a, b, tak = true) {
        const [z, d] = ustawPare(a, b), id = `${z}>${d}`; if (WROSNIETE.some((w) => w.id === id || w.id === `${d}>${z}`)) throw Object.assign(new Error('Te segmenty są już zrośnięte w kodzie.'), { kod: 409 });
        const zmiana = await poKolei(async () => { const l = (await polaczenia()) ?? [], jest = l.filter((x) => x.id === id || x.id === `${d}>${z}`); if (tak) { if (jest.length) return { x: jest[0], nowe: false }; if (l.length >= MAX_POLACZEN) throw Object.assign(new Error(`Drzewo trzyma najwyżej ${MAX_POLACZEN} synaps. Rozłącz którąś.`), { kod: 409 }); const x = { id, z, do: d, od: teraz().toISOString() }; await zapiszPolaczenia([...l, x]); return { x, nowe: true }; } if (!jest.length) return null; await zapiszPolaczenia(l.filter((x) => !jest.includes(x))); return { x: jest[0], nowe: true }; });
        if (!zmiana) return { polaczenie: null, wynik: null }; if (zmiana.nowe) nadaj(`🌳 ${tak ? 'Nowa synapsa' : 'Rozłączone'}: ${segment(z).nazwa} → ${segment(d).nazwa}`);
        // meldunek czeka na model w chmurze: leci w tle, Drzewo pokaże go w historii węzła
        const wolne = tak && dzialanie(z, d)?.typ === 'meldunek'; let wynik = null; if (zmiana.nowe) { const p = uruchomDzialanie(zmiana.x, tak); if (wolne) wynik = { ok: true, tekst: 'Stado czyta ostatnie zmiany. Meldunek pojawi się w historii węzła.' }; else wynik = await p; }
        return { polaczenie: tak ? opisz(zmiana.x) : null, wynik };
    }

    // ── działania synaps ──
    /** 📻 utwory stada (`data`) z One Jo-Puso → `<teoquest>/public|dist/muzyka/radio/` + `radio.json`. */
    async function synchronizujRadio(tak) {
        const A = cfg.katalogi.apki, zrodlo = ['dist', 'public'].map((b) => path.join(A, 'one-jo-puso', b, 'muzyka')).find((k) => fsSync.existsSync(path.join(k, 'lista.json'))), cele = ['public', 'dist'].map((b) => path.join(A, 'teoquest', b)).filter((k) => fsSync.existsSync(k)).map((k) => path.join(k, 'muzyka', 'radio')); if (!cele.length) throw new Error('Nie ma tu gry TeoQuest.');
        if (!tak) { for (const k of cele) await fs.rm(k, { recursive: true, force: true }); return 'Radio zniknęło z TeoQuest.'; }
        if (!zrodlo) throw new Error('Radio Latarni nie ma jeszcze listy utworów.');
        const l = JSON.parse(await fs.readFile(path.join(zrodlo, 'lista.json'), 'utf8')), u = (l.utwory ?? []).filter((x) => x.data && x.nastroj !== 'stol' && /^[a-z0-9-]+\.mp3$/.test(x.plik) && fsSync.existsSync(path.join(zrodlo, x.plik))).slice(0, UTWOROW_W_TEOQUEST);
        for (const k of cele) { await fs.mkdir(k, { recursive: true }); for (const x of u) { const c = path.join(k, x.plik); if (!fsSync.existsSync(c) || fsSync.statSync(c).size !== fsSync.statSync(path.join(zrodlo, x.plik)).size) await fs.copyFile(path.join(zrodlo, x.plik), c); } await zapiszPlik(path.join(k, 'radio.json'), `${JSON.stringify({ wersja: 1, utwory: u.map(({ plik, tytul, data }) => ({ plik, tytul, data })) }, null, 2)}\n`); for (const f of await fs.readdir(k)) if (/\.mp3$/.test(f) && !u.some((x) => x.plik === f)) await fs.rm(path.join(k, f), { force: true }); }
        return u.length ? `W TeoQuest gra teraz: ${u.map((x) => x.tytul).join(', ')}.` : 'Połączone. Pierwszy utwór pojawi się, gdy stado go nagra.';
    }
    /** 🏃 skróty zachowanych biegów → `produkcje/zebrra-sports/montaz/bieg_<model>_<id>.mp4` (Montażownia, Formaty). Nic nie kasuje. */
    async function synchronizujBiegi(tak) {
        if (!tak) return 'Nowe biegi nie trafią już do Zebry. Skopiowane filmy zostają.'; const cel = path.join(cfg.katalogProdukcji, 'zebrra-sports', 'montaz'); let nowe = 0, razem = 0;
        for (const b of (await cfg.biegi()).filter((x) => x.stan === 'zachowany' && x.skrot)) { const p = cfg.filmBiegu(b.id); if (!fsSync.existsSync(p)) continue; razem++; const c = path.join(cel, `bieg_${slug(b.nazwaModelu)}_${b.id.slice(-6)}.mp4`); if (fsSync.existsSync(c)) continue; await fs.mkdir(cel, { recursive: true }); await fs.copyFile(p, `${c}.tmp`); await fs.rename(`${c}.tmp`, c); nowe++; }
        if (nowe) nadaj(`🌳 Bieg → Zebra: ${nowe} nowych skrótów w Montażowni`); return razem ? `W materiałach Zebry: ${razem} ${razem === 1 ? 'skrót' : razem < 5 ? 'skróty' : 'skrótów'} z biegów.` : 'Połączone. Film pojawi się, gdy zachowasz pierwszy bieg.';
    }

    // ── węzły ──
    const katalogRepo = (s) => { if (s.gra) return path.join(cfg.katalogi.apki, s.gra); const r = s.repo; if (!r) return null; return r.katalog === 'most' ? cfg.katalogi.most : path.join(cfg.katalogi[r.katalog], r.id); };
    async function zGita(s, ile = 60) { const k = katalogRepo(s); if (!k || !fsSync.existsSync(k)) return []; try { const { stdout } = await cfg.uruchom('git', ['-c', 'safe.directory=*', 'log', `-${ile}`, '--no-merges', '--format=%H%x1f%aI%x1f%s', '--', ...(s.sciezki ?? ['.'])], { cwd: k, windowsHide: true, timeout: 15_000, maxBuffer: 4e6 }); return czytajGita(stdout); } catch { return []; } }
    const plikWezla = (id) => path.join(WEZLY, `${id}.json`);
    async function pamiec(id) { try { const d = JSON.parse(await fs.readFile(plikWezla(id), 'utf8')); return { wersja: 1, historia: Array.isArray(d.historia) ? d.historia : [] }; } catch (e) { if (e.code === 'ENOENT') return { wersja: 1, historia: [] }; throw Object.assign(new Error(`Nie umiem odczytać historii węzła (${e.message}). Nic nie nadpisuję.`), { kod: 500 }); } }
    const paczka = async (gra) => { try { const k = path.join(cfg.katalogPaczek, gra), p = (await fs.readdir(k)).find((f) => f.endsWith('.json') && f !== 'indeks.json'); const m = JSON.parse(await fs.readFile(path.join(k, p), 'utf8')); return m.wersja && m.utworzono ? { wersja: m.wersja, kiedy: m.utworzono } : null; } catch { return null; } };
    async function wezel(id) {
        const s = segment(id), [git, mem, g, p, biegi, syn] = await Promise.all([zGita(s), pamiec(id), s.gra ? cfg.wczytajGdd(s.gra) : null, s.gra ? paczka(s.gra) : null, s.gra ? Promise.resolve(cfg.biegi()).catch(() => []) : [], lista()]);
        let czeka = false; if (p) try { czeka = fsSync.statSync(path.join(cfg.katalogi.apki, s.gra, 'dist', 'index.html')).mtimeMs > Date.parse(p.kiedy) + 5000; } catch { /* bez dist */ }
        const wyn = biegi.filter((b) => b.stan === 'zachowany').flatMap((b) => b.dyscypliny.filter((d) => d.gra === s.gra && d.stan === 'gotowe').map((d) => ({ model: b.nazwaModelu, punkty: d.punkty, kiedy: b.start }))).sort((a, b) => b.punkty - a.punkty).slice(0, 5);
        const historia = [...mem.historia, ...git, ...(p ? [{ rodzaj: 'wydanie', kiedy: p.kiedy, tresc: `Paczka gry ${p.wersja} udostępniona innym Katedrom` }] : [])].sort((a, b) => b.kiedy.localeCompare(a.kiedy));
        const kamienie = (g?.kamienie ?? []).map((k) => ({ id: k.id, tytul: k.tytul, opis: k.opis, stan: stanKamienia(k), gotowe: wykonane(k), zadan: k.zadania.length, zadania: k.zadania.map((z) => ({ tresc: z.tresc, stan: z.stan })) }));
        const w = { id, nazwa: s.nazwa, znak: s.znak, opis: s.opis, pien: s.pien, link: s.gra ? `/apki/${s.gra}/` : s.link ?? null, gra: s.gra ?? null, gdd: g ? { tytul: g.tytul, gatunek: g.gatunek, zmieniono: g.zmieniono, sekcje: Object.entries(NAZWY_SEKCJI).filter(([k]) => g.sekcje?.[k]).map(([k, nazwa]) => ({ nazwa, tekst: g.sekcje[k] })) } : null, kamienie, historia, paczka: p, czekaNaUdostepnienie: czeka, biegi: wyn, polaczenia: syn.filter((x) => x.z === id || x.do === id), stadoPisze: pisza.has(id) };
        await zapiszMd(w, g).catch(() => {}); return w;
    }
    /** Czytelna kopia dla człowieka. Zapis tylko przy zmianie treści. */
    async function zapiszMd(w, g) {
        const t = [`<!-- Pisze most (services/DrzewoKatedry.js). Własne wpisy dodawaj na Drzewie: ${w.id}.json. -->`, g ? gddMd(g) : `# ${w.nazwa}\n\n${w.opis}\n`, ...(w.paczka ? [`Udostępniona paczka: ${w.paczka.wersja}${w.czekaNaUdostepnienie ? '. W dist czeka nowsza wersja.' : '.'}`, ''] : []), '## Historia', '', ...w.historia.map((h) => `- ${h.kiedy.slice(0, 10)} ${{ kod: `\`${h.hash}\``, stado: 'Stado:', wpis: 'Suweren:', wydanie: 'Wydanie:' }[h.rodzaj]} ${h.tresc.replace(/\s+/g, ' ')}`), ''].join('\n');
        const p = path.join(WEZLY, `${w.id}.md`); if ((await fs.readFile(p, 'utf8').catch(() => '')) !== t) await zapiszPlik(p, t);
    }
    const dopisz = (id, h) => poKolei(async () => { const m = await pamiec(id); m.historia = [h, ...m.historia].slice(0, 500); await zapiszPlik(plikWezla(id), `${JSON.stringify(m, null, 2)}\n`); return h; });
    async function wpis(id, tresc) { segment(id); const t = String(tresc ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim(); if (t.length < 3) throw Object.assign(new Error('Napisz choć kilka słów.'), { kod: 400 }); return dopisz(id, { rodzaj: 'wpis', kiedy: teraz().toISOString(), tresc: t.slice(0, 1000) }); }
    async function usunWpis(id, kiedy) { segment(id); return poKolei(async () => { const m = await pamiec(id), n = m.historia.filter((h) => h.kiedy !== kiedy); if (n.length === m.historia.length) throw Object.assign(new Error('Nie ma takiego wpisu.'), { kod: 404 }); m.historia = n; await zapiszPlik(plikWezla(id), `${JSON.stringify(m, null, 2)}\n`); return true; }); }
    /** ☁️ Stado czyta tytuły zmian od ostatniego meldunku i dopisuje 2–3 zdania. */
    async function meldunek(id) {
        const s = segment(id); if (!s.gra) throw Object.assign(new Error('Stado pisze tylko w węzłach gier.'), { kod: 400 }); if (pisza.has(id)) return 'Stado już pisze.'; pisza.add(id);
        try {
            const [git, m, g] = await Promise.all([zGita(s, 40), pamiec(id), cfg.wczytajGdd(s.gra)]), ost = m.historia.find((h) => h.rodzaj === 'stado')?.do, i = ost ? git.findIndex((c) => c.hash === ost) : -1, swieze = i < 0 ? git.slice(0, 8) : git.slice(0, i), nowe = swieze.filter((c) => dlaGracza(c.tresc)).slice(0, 15); if (!nowe.length) return swieze.length ? 'Doszły tylko zmiany w dokumentacji albo testach. Gracz ich nie zobaczy, więc stado nie pisze.' : 'Od ostatniego meldunku nic się nie zmieniło.';
            const k = g?.kamienie ?? [], w = await cfg.pula({ system: 'Jesteś kronikarzem stada TeOgochi. Piszesz po polsku, prosto i konkretnie, bez list, nagłówków i emoji. Opierasz się TYLKO na podanych faktach i niczego nie dopowiadasz. Pomijasz dokumentację, GDD, testy i narzędzia twórców: gracz ich nie widzi.', wiadomosci: [{ role: 'user', content: `Gra: ${s.nazwa}. ${s.opis}\n${k.length ? `Kamienie milowe: ${k.filter((x) => stanKamienia(x) === 'gotowy').length} z ${k.length} gotowe.\n` : ''}Ostatnie zmiany w kodzie:\n${nowe.map((c) => `- ${c.kiedy.slice(0, 10)}: ${c.tresc}`).join('\n')}\n\nNapisz meldunek do historii produkcji: 2–3 zdania o tym, co zyskał gracz.` }] });
            const tresc = oczyscMeldunek(w.tekst); await dopisz(id, { rodzaj: 'stado', kiedy: teraz().toISOString(), tresc, model: [w.silnik, w.model].filter(Boolean).join(' · ').slice(0, 120), do: nowe[0].hash }); nadaj(`🌳 Stado dopisało meldunek: ${s.nazwa}`); return `Meldunek dopisany (${nowe.length} ${nowe.length === 1 ? 'zmiana' : 'zmian'}).`;
        } finally { pisza.delete(id); }
    }

    // ── całe drzewo ──
    async function stan(id) {
        const s = schowek.get(id); if (s && Date.now() - s.o < 20_000) return s.w; let w;
        try { w = cfg.sondy?.[id] ? await Promise.race([cfg.sondy[id](), new Promise((_, r) => setTimeout(() => r(new Error('nie odpowiedział w 3 s')), 3000).unref?.())]) : SEGMENTY.get(id)?.gra ? stanGry(SEGMENTY.get(id)) : { stan: 'jest', tekst: '' }; } catch (e) { w = { stan: 'nie-wiadomo', tekst: String(e.message).slice(0, 160) }; }
        schowek.set(id, { o: Date.now(), w }); return w;
    }
    const stanGry = (s) => (fsSync.existsSync(path.join(cfg.katalogi.apki, s.gra, 'dist', 'index.html')) ? { stan: 'dziala', tekst: 'Zbudowana, gotowa do gry' } : { stan: 'brak', tekst: 'Nie ma zbudowanej wersji w tej Katedrze' });
    async function cale() {
        const ids = [...SEGMENTY.keys()], st = Object.fromEntries(await Promise.all(['korzen', ...ids].map(async (i) => [i, await stan(i)]))), gdd = Object.fromEntries(await Promise.all(GRY.map(async (s) => { const g = await cfg.wczytajGdd(s.gra); return [s.id, g ? { kamieni: g.kamienie?.length ?? 0, gotowych: (g.kamienie ?? []).filter((k) => stanKamienia(k) === 'gotowy').length } : null]; })));
        const wyglad = ({ id, nazwa, znak, opis, gra }) => ({ id, nazwa, znak, opis, ...st[id], ...(gra ? { gra, gdd: gdd[id] } : {}) });
        return { korzen: { nazwa: 'Korzeń Katedry', opis: 'Most Wiesia i Rdzeń 0.00G. Stąd biorą prąd wszystkie konary.', ...st.korzen }, pnie: DRZEWO.map((p) => ({ ...wyglad(p), barwa: p.barwa, galezie: p.galezie.map(wyglad) })), polaczenia: await lista(), wrosniete: WROSNIETE, mozliwe: mozliwe() };
    }

    /** Start mostu: pierwsze trzy synapsy (raz) i dosłanie tego, co narosło, gdy most spał. */
    async function start() { let l = await polaczenia(); if (l === null) { l = STARTOWE.map(([z, d]) => ({ id: `${z}>${d}`, z, do: d, od: teraz().toISOString() })); await zapiszPolaczenia(l); } for (const x of l) if (dzialanie(x.z, x.do)?.typ !== 'meldunek') await uruchomDzialanie(x, true); return l; }
    /** Raz dziennie na węzeł: meldunek, gdy przybyło zmian. Dzień zapisany przed próbą, więc padnięta pula nie jest męczona. */
    const proby = new Map(); async function dzien() { const d = teraz().toISOString().slice(0, 10); for (const x of (await polaczenia()) ?? []) { if (dzialanie(x.z, x.do)?.typ !== 'meldunek' || proby.get(x.id) === d) continue; if ((await pamiec(x.do)).historia.some((h) => h.rodzaj === 'stado' && h.kiedy.startsWith(d))) { proby.set(x.id, d); continue; } proby.set(x.id, d); await uruchomDzialanie(x, true); } }
    function startPetli() { if (petla || process.env.OTAKOS_DRZEWO === '0') return; const raz = setTimeout(() => { void start().then(dzien).catch((e) => console.warn(`[Drzewo] start: ${e.message}`)); }, 45_000); raz.unref?.(); petla = setInterval(() => { void dzien().catch(() => {}); }, 60 * 60_000); petla.unref?.(); }
    /** Zdarzenie z innego modułu: nowy utwór radia, zachowany bieg. Błąd synapsy nie psuje tego modułu. */
    const poZdarzeniu = async (z, d) => { try { if (await polaczone(z, d)) return await uruchomDzialanie({ id: `${z}>${d}`, z, do: d }, true); } catch { /* synapsa pokaże powód na Drzewie */ } return null; };
    return { cale, lista, polacz, wezel, wpis, usunWpis, meldunek, start, dzien, startPetli, poUtworze: () => poZdarzeniu('radio-latarni', 'teoquest'), poBiegu: () => poZdarzeniu('bieg-sprawnosci', 'studio-zebrra') };
}
export function zamontujTrasyDrzewa(app, D) {
    const odp = (res, p) => Promise.resolve().then(p).then((o) => res.json({ success: true, ...o })).catch((e) => res.status(e.kod ?? 400).json({ success: false, message: e.message }));
    app.get('/api/drzewo', (_q, res) => odp(res, () => D.cale()));
    app.get('/api/drzewo/polaczenia', (_q, res) => odp(res, async () => ({ polaczenia: await D.lista() })));
    app.post('/api/drzewo/polaczenia', (q, res) => odp(res, () => D.polacz(String(q.body?.z ?? ''), String(q.body?.do ?? ''), q.body?.polacz !== false)));
    app.get('/api/drzewo/wezel/:id', (q, res) => odp(res, async () => ({ wezel: await D.wezel(q.params.id) })));
    app.post('/api/drzewo/wezel/:id/wpis', (q, res) => odp(res, async () => ({ wpis: await D.wpis(q.params.id, q.body?.tresc) })));
    app.delete('/api/drzewo/wezel/:id/wpis', (q, res) => odp(res, () => D.usunWpis(q.params.id, String(q.query.kiedy ?? '')).then(() => ({}))));
    app.post('/api/drzewo/wezel/:id/meldunek', (q, res) => odp(res, async () => ({ tekst: await D.meldunek(q.params.id) })));
}
export default { utworzDrzewo, zamontujTrasyDrzewa, DRZEWO, SEGMENTY, dzialanie, ustawPare, gddMd };
