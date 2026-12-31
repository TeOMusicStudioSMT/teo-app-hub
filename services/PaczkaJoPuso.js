/**
 * 📦 Paczka dnia dla One Jo-Puso — BRAMA, nie poeta.
 *
 * Katedra nie wymyśla tu kart. Robi trzy rzeczy, których gra sama o sobie nie zrobi:
 *   1. składa SZKIC paczki — kompletny, poprawny szkielet z kodami efektów z rejestru gry,
 *   2. sprawdza gotową paczkę WIDEŁKAMI SAMEJ GRY,
 *   3. oddaje ją 📥 Izbie zgód, bo do gry wchodzi tylko to, co Suweren przyjął.
 *
 * ⚠️ JEDNO ŹRÓDŁO PRAWDY O ZASADACH. Widełki, rejestr efektów i rzadkości czytamy WPROST z kodu gry
 * (`src/karty/pakiet.ts`), a nie z kopii po tej stronie. Kopia rozjechałaby się z grą w tydzień i
 * Katedra przepuszczałaby paczki, których gra nie przyjmie — albo odwrotnie, co jest gorsze, bo
 * wygląda na awarię gry.
 *
 * ⚠️ GRA MUSI BYĆ POD RĘKĄ. Nie ma jej? Brama ODMAWIA i mówi, czego szukała. Nigdy nie sprawdza
 * „na oko” własnymi regułami: brama, która przepuszcza, gdy nie ma czym sprawdzać, nie jest bramą.
 *
 * ⚠️ SZKIC NIE JEST PACZKĄ. Wszystkie nazwy i opisy nosi znacznik `DO NAPISANIA`, a Izba zgód
 * odmawia przyjęcia czegokolwiek, co ten znacznik jeszcze ma. Inaczej szkielet wszedłby do gry
 * jako karty — poprawny i pusty.
 *
 * ⚠️ PRZYJĘCIE SPRAWDZA OD NOWA. Między złożeniem a ✓ Suwerena gra mogła zmienić widełki albo
 * dostać paczkę o tym samym `packId`. Decyzja sprzed tygodnia nie jest zgodą na dzisiejszy plik.
 */
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { fileURLToPath } from 'url';

const TU = path.dirname(fileURLToPath(import.meta.url));

/** Gdzie szukać gry. `ONE_JO_PUSO` nadpisuje, gdy folder gry stoi gdzie indziej. */
export const KATALOG_GRY = () =>
    process.env.ONE_JO_PUSO || path.resolve(TU, '..', '..', '_OtakOs_Apki', 'one-jo-puso');

/** Znacznik miejsca, którego nikt jeszcze nie napisał. Jeden, żeby dało się go znaleźć jednym grepem. */
export const DO_NAPISANIA = 'DO NAPISANIA';

const ZYWIOLY = ['woda', 'ogien', 'powietrze', 'ziemia', 'cisza'];

/** Windows: `import()` potrzebuje adresu file://, a nie `C:\…`. */
function adresPliku(p) {
    return new URL(`file:///${path.resolve(p).replace(/\\/g, '/')}`).href;
}

/**
 * Zasady prosto z gry. Dynamiczny import, bo brak gry ma być ODMOWĄ, a nie wywróceniem Katedry
 * przy starcie — most ładuje ten plik razem z dwustoma innymi.
 */
export async function zasadyGry(katalog = KATALOG_GRY()) {
    const plik = path.join(katalog, 'src', 'karty', 'pakiet.ts');
    const plikModelu = path.join(katalog, 'src', 'karty', 'model.ts');
    try {
        await fs.access(plik);
        await fs.access(plikModelu);
    } catch {
        return { odmowa: `nie widzę gry One Jo-Puso — szukałem ${plik} (ustaw ONE_JO_PUSO, jeśli stoi gdzie indziej)` };
    }
    try {
        // ⚠️ DWA pliki, bo widełki gry też są w dwóch: `pakiet.ts` zna efekty i paczki, `model.ts`
        // rzadkości i rodzaje kart. Branie rzadkości z własnej listy rozjechałoby szkic z grą.
        const [p, m] = await Promise.all([import(adresPliku(plik)), import(adresPliku(plikModelu))]);
        if (typeof p?.sprawdzPakiet !== 'function' || !p?.EFEKTY) return { odmowa: `plik ${plik} nie wygląda na rejestr efektów gry` };
        if (!Array.isArray(m?.RZADKOSCI)) return { odmowa: `plik ${plikModelu} nie wygląda na model kart gry` };
        return { zasady: { ...m, ...p } };
    } catch (e) {
        return { odmowa: `nie dało się wczytać zasad gry: ${e?.message || e}` };
    }
}

/** Ten sam napis daje ten sam szkic — dwa razy wywołany generator nie sypie dwóch światów. */
function losowanie(ziarno) {
    let h = 2166136261;
    const s = String(ziarno);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    let a = h >>> 0;
    return () => {
        a += 0x6d2b79f5;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * Składa SZKIC paczki: kompletny szkielet, który przechodzi widełki gry, ale nie udaje kart.
 *
 * ⚠️ Efekty dobieramy TYLKO z rejestru gry i tylko te, które gra naprawdę wykonuje. Szkic z kodem,
 * który śpi, kazałby stadu pisać kartę pod mechanikę, której nie ma.
 * ⚠️ Mocniejsze odbicie nigdy nie jest słabsze — tego pilnuje sama gra, więc szkic ma to spełniać,
 * a nie liczyć na litość.
 */
export async function szkic({ dzien, packId, ile = 6, ziarno, opis = '', katalog = KATALOG_GRY() } = {}) {
    const z = await zasadyGry(katalog);
    if (z.odmowa) return z;
    const { EFEKTY, RZADKOSCI, WIDELKI_PAKIETU } = z.zasady;

    const dzis = dzien || new Date().toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dzis)) return { odmowa: `dzien: data RRRR-MM-DD, a nie „${dzis}”` };
    const [min, max] = WIDELKI_PAKIETU.kart;
    const kart = Math.max(min, Math.min(max, Math.round(Number(ile) || 0)));
    const id = packId || `szkic_${dzis.replace(/-/g, '_')}`;

    const los = losowanie(ziarno ?? `${id}|${dzis}|${kart}`);
    const dzialajace = Object.keys(EFEKTY).filter((k) => EFEKTY[k].dziala);
    const wybierz = (lista) => lista[Math.floor(los() * lista.length)];

    const cards = [];
    for (let i = 0; i < kart; i++) {
        const zywiol = ZYWIOLY[i % ZYWIOLY.length];
        // 🤫 cisza NIE BIJE — jej szkic zaczyna się od zera, reszta od 2–4
        const baza = zywiol === 'cisza' ? 0 : 2 + Math.floor(los() * 3);
        const moce = [baza];
        for (let r = 1; r < RZADKOSCI.length; r++) {
            const skok = Math.floor(los() * 2);   // 0 albo 1 — nigdy w dół
            moce.push(Math.min(WIDELKI_PAKIETU.power[1], moce[r - 1] + skok));
        }
        const versions = {};
        RZADKOSCI.forEach((r, n) => {
            // zwykłe odbicie bywa samą siłą; im wyżej, tym pewniejszy efekt — tak działa cała paczka
            const zEfektem = n === 0 ? los() < 0.25 : n === 1 ? los() < 0.7 : true;
            versions[r] = { power: moce[n], effect: zEfektem ? wybierz(dzialajace) : null };
        });
        cards.push({
            id: `${id}_${i + 1}`,
            name: `${DO_NAPISANIA} ${i + 1}`,
            element: zywiol,
            rodzaj: 'ekwipunek',
            opis: `${DO_NAPISANIA}: jedno–dwa zdania, które gracz czyta na karcie.`,
            obraz: null,
            en: { name: `${DO_NAPISANIA} ${i + 1}`, opis: `${DO_NAPISANIA}: ten sam opis po angielsku.` },
            oncePerScene: false,
            versions,
        });
    }

    return {
        paczka: {
            packId: id,
            dzien: dzis,
            opis: opis || `${DO_NAPISANIA}: jedno zdanie o tym, co ta paczka wnosi.`,
            doUstalenia: [
                `Nazwy i opisy ${kart} kart — szkic nosi znacznik „${DO_NAPISANIA}” i Izba zgód go nie przyjmie.`,
                'Obrazy kart (Paleta) — karta bez obrazu gra od razu, ze znakiem rodzaju.',
                'Czy żywioły i siły pasują do reszty talii — szkic rozdał je z ziarna, nie z zamysłu.',
            ],
            cards,
        },
    };
}

/** Gdzie w paczce został jeszcze znacznik „do napisania” — szukamy wszędzie, nie tylko w nazwach. */
export function miejscaDoNapisania(paczka) {
    const gdzie = [];
    if (String(paczka?.opis ?? '').includes(DO_NAPISANIA)) gdzie.push('opis paczki');
    for (const k of paczka?.cards ?? []) {
        if (String(k?.name ?? '').includes(DO_NAPISANIA)) gdzie.push(`${k?.id}: nazwa`);
        if (String(k?.opis ?? '').includes(DO_NAPISANIA)) gdzie.push(`${k?.id}: opis`);
        if (`${k?.en?.name ?? ''}${k?.en?.opis ?? ''}`.includes(DO_NAPISANIA)) gdzie.push(`${k?.id}: angielski`);
    }
    return gdzie;
}

/** Slug `packId` w nazwie pliku — podkreślenia stają się myślnikami, obce znaki wypadają. */
export const slugPaczki = (packId) =>
    String(packId).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'paczka';

/**
 * Jakie paczki leżą w grze i jaki numer jest następny.
 *
 * ⚠️ `packId` czytamy Z WNĘTRZA pliku, nie z nazwy. Nazwa niesie SLUG (`proba_dnia` →
 * `proba-dnia`), więc porównywanie po nazwie przepuszczało paczkę o tym samym id drugi raz.
 * Plik, którego nie da się przeczytać, zostaje przy porównaniu po slugu — lepiej odmówić
 * za dużo niż wpuścić drugą paczkę o tym samym id.
 */
export async function plikiPaczek(katalog = KATALOG_GRY()) {
    const dane = path.join(katalog, 'src', 'dane');
    try {
        const pliki = (await fs.readdir(dane)).filter((p) => /^pakiet-\d+-.+\.json$/.test(p)).sort();
        const numery = pliki.map((p) => Number(p.match(/^pakiet-(\d+)/)[1]));
        const wGrze = [];
        for (const plik of pliki) {
            let packId = null, karty = [];
            try { const p = JSON.parse(await fs.readFile(path.join(dane, plik), 'utf8')); packId = p?.packId ?? null; karty = (p?.cards ?? []).map((k) => ({ id: String(k?.id ?? ''), nazwa: String(k?.name ?? '') })); } catch { /* nieczytelny = sam slug */ }
            wGrze.push({ plik, packId: typeof packId === 'string' ? packId : null, karty });
        }
        return { dane, pliki, wGrze, nastepny: (numery.length ? Math.max(...numery) : 0) + 1 };
    } catch {
        return { dane, pliki: [], wGrze: [], nastepny: 1 };
    }
}

/**
 * Sprawdza paczkę. `powody` = paczka NIE WCHODZI. `uwagi` = wchodzi, ale ktoś ma o tym wiedzieć.
 *
 * ⚠️ Rozdzielamy je, żeby „efekt, którego gra jeszcze nie wykonuje” nie blokował paczki (karta ma
 * prawo wyprzedzać kod i gra mówi o tym w konsoli), ale żeby nikt nie przyjął jej w przekonaniu,
 * że wszystko już działa.
 */
export async function sprawdz(paczka, { katalog = KATALOG_GRY() } = {}) {
    const z = await zasadyGry(katalog);
    if (z.odmowa) return z;
    const { sprawdzPakiet, spioceEfekty } = z.zasady;

    const powody = [...sprawdzPakiet(paczka)];
    const uwagi = [];

    const puste = miejscaDoNapisania(paczka);
    // ⚠️ To jest POWÓD, nie uwaga: szkielet w grze to karty bez słów, czyli karty, których nie ma.
    if (puste.length) powody.push(`szkic jeszcze nie napisany — „${DO_NAPISANIA}” w: ${puste.join(', ')}`);

    // Gra jest dwujęzyczna, a karta bez angielskiego zatrzymuje jej build (katalog przedmiotów GRV).
    const bezEn = (Array.isArray(paczka?.cards) ? paczka.cards : []).filter((k) => !k?.en?.name?.trim?.() || !k?.en?.opis?.trim?.()).map((k) => k?.id);
    if (bezEn.length) powody.push(`brakuje angielskiej nazwy albo opisu: ${bezEn.join(', ')}`);
    if (Array.isArray(paczka?.cards)) for (const k of paczka.cards) if (!String(k?.opis ?? '').trim()) powody.push(`${k?.id}: brak opisu`);

    if (!powody.length) {
        const spiace = spioceEfekty(paczka);
        if (spiace.length) uwagi.push(`efekty, których gra jeszcze nie wykonuje: ${spiace.join(', ')}`);
    }

    // ⚠️ `packId` musi być nowy. Dwie paczki o tym samym id to dwa pliki, z których gra wczyta jeden,
    // a nikt nie będzie wiedział który.
    const { wGrze } = await plikiPaczek(katalog);
    if (paczka?.packId) {
        const slug = slugPaczki(paczka.packId);
        const zajete = wGrze.filter((x) => (x.packId ? x.packId === paczka.packId : x.plik.includes(slug)));
        if (zajete.length) powody.push(`packId „${paczka.packId}” już leży w grze (${zajete.map((x) => x.plik).join(', ')})`);
    }
    // Gra składa wszystkie paczki w jedną pulę i kartę o zajętym id pomija. Lepiej powiedzieć to tutaj.
    const idWGrze = new Set(wGrze.flatMap((x) => x.karty.map((k) => k.id))), powtorki = (Array.isArray(paczka?.cards) ? paczka.cards : []).map((k) => k?.id).filter((x) => idWGrze.has(x));
    if (powtorki.length) powody.push(`karty o tych id są już w grze: ${powtorki.join(', ')}`);

    return { powody, uwagi };
}

/** Nazwa pliku w grze: `pakiet-NN-<slug>.json`. Slug z `packId`, więc nic obcego nie wejdzie w ścieżkę. */
export function nazwaPliku(nr, packId) {
    return `pakiet-${String(nr).padStart(2, '0')}-${slugPaczki(packId)}.json`;
}

/**
 * Buduje grę od nowa, żeby przyjęta paczka naprawdę do niej weszła: gra czyta `src/dane` przy buildzie.
 * Vite podmienia `dist` dopiero po udanym złożeniu, więc nieudany build zostawia grę taką, jaka była.
 */
export function zbudujGre(katalog = KATALOG_GRY(), limitMs = 240_000) {
    const vite = path.join(katalog, 'node_modules', 'vite', 'bin', 'vite.js');
    return new Promise((ok, zle) => {
        execFile(process.execPath, [vite, 'build'], { cwd: katalog, timeout: limitMs, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (e, out, err) => {
            if (!e) { ok({ ogon: String(out).trim().split('\n').at(-1) }); return; }
            const tekst = `${err}\n${out}`.replace(/\u001b\[[0-9;]*m/g, '').trim();
            zle(blad(e.killed ? 'Build gry przekroczył limit czasu.' : /Cannot find module/.test(tekst) ? `Gra nie ma zainstalowanych paczek. Uruchom npm install w ${katalog}.` : `Build gry nie przeszedł: ${tekst.split('\n').find((l) => /error/i.test(l)) ?? tekst.slice(-300)}`, 500));
        });
    });
}

const blad = (msg, kod = 400) => Object.assign(new Error(msg), { kod });

export function utworzPaczkeJoPuso({
    katalog = KATALOG_GRY(),
    plik = path.join(process.cwd(), '_OtakOs_Wymiar', 'jo-puso', 'wnioski.json'),
    teraz = () => Date.now(),
    budujGre = zbudujGre,
} = {}) {
    const PUSTE = () => ({ wersja: 1, wnioski: [] });

    async function czytaj() {
        try {
            const j = JSON.parse(await fs.readFile(plik, 'utf8'));
            return { ...PUSTE(), ...j, wnioski: Array.isArray(j.wnioski) ? j.wnioski : [] };
        } catch { return PUSTE(); }
    }

    async function zapisz(d) {
        await fs.mkdir(path.dirname(plik), { recursive: true });
        const tmp = `${plik}.${process.pid}.${Date.now()}.tmp`;
        await fs.writeFile(tmp, JSON.stringify(d, null, 2), 'utf8');
        // Windows: podmiana odbija się EPERM/EBUSY, gdy ktoś właśnie czyta plik — jak w Żywej Księdze.
        for (let i = 0; ; i++) {
            try { await fs.rename(tmp, plik); return; }
            catch (e) {
                if (i >= 8 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) { await fs.rm(tmp, { force: true }).catch(() => {}); throw e; }
                await new Promise((r) => setTimeout(r, 15 * (i + 1)));
            }
        }
    }

    const kiedy = () => new Date(teraz()).toISOString();

    /** Składa wniosek. Paczka z błędem NIE WCHODZI nawet do poczekalni — i mówi dlaczego. */
    async function zloz(paczka, { kto = 'Katedra' } = {}) {
        const w = await sprawdz(paczka, { katalog });
        if (w.odmowa) throw blad(w.odmowa, 503);
        if (w.powody.length) throw Object.assign(blad(`Paczka nie przeszła widełek gry (${w.powody.length}).`, 422), { powody: w.powody });

        const d = await czytaj();
        if (d.wnioski.some((x) => x.stan === 'do_zgody' && x.packId === paczka.packId)) {
            throw blad(`Paczka „${paczka.packId}” już czeka w Izbie zgód.`, 409);
        }
        const wniosek = {
            id: `jp-${crypto.randomBytes(4).toString('hex')}`,
            packId: paczka.packId, dzien: paczka.dzien, kart: paczka.cards.length,
            stan: 'do_zgody', zlozono: kiedy(), kto: String(kto).slice(0, 40),
            uwagi: w.uwagi, paczka,
        };
        d.wnioski.push(wniosek);
        await zapisz(d);
        return wniosek;
    }

    /**
     * ✓ wkłada plik do gry, ✕ zapisuje odmowę. Jedno i drugie zostaje w księdze — decyzja bez śladu
     * nie jest decyzją, tylko zniknięciem.
     */
    async function decyduj(id, akcja, { powod = '', kto = 'Suweren' } = {}) {
        const d = await czytaj();
        const w = d.wnioski.find((x) => x.id === id);
        if (!w) throw blad(`Nie ma wniosku „${id}”.`, 404);
        if (w.stan !== 'do_zgody') throw blad(`Wniosek „${id}” jest już ${w.stan}.`, 409);

        if (akcja === 'odrzuc') {
            w.stan = 'odrzucona';
            w.powod = String(powod).slice(0, 300);
            w.kiedy = kiedy();
            w.kto = String(kto).slice(0, 40);
            delete w.paczka;   // odrzucona paczka nie ma po co leżeć w księdze — zostaje ślad decyzji
            await zapisz(d);
            return { wniosek: w };
        }
        if (akcja !== 'przyjmij') throw blad(`Nie znam akcji „${akcja}”.`, 400);

        // ⚠️ SPRAWDZAMY OD NOWA. Gra mogła w międzyczasie zmienić widełki albo dostać paczkę o tym
        // samym packId — zgoda sprzed tygodnia nie jest zgodą na dzisiejszy stan gry.
        const kontrola = await sprawdz(w.paczka, { katalog });
        if (kontrola.odmowa) throw blad(kontrola.odmowa, 503);
        if (kontrola.powody.length) throw Object.assign(blad(`Paczka przestała przechodzić widełki gry (${kontrola.powody.length}).`, 422), { powody: kontrola.powody });

        const { dane, nastepny } = await plikiPaczek(katalog);
        const nazwa = nazwaPliku(nastepny, w.paczka.packId);
        const docel = path.join(dane, nazwa);
        // ⚠️ Nie nadpisujemy NICZEGO. Plik o tej nazwie to cudza paczka — niech Suweren rozstrzygnie.
        try { await fs.access(docel); throw blad(`W grze leży już ${nazwa} — nie nadpisuję.`, 409); }
        catch (e) { if (e.kod) throw e; }

        await fs.mkdir(dane, { recursive: true });
        await fs.writeFile(docel, `${JSON.stringify(w.paczka, null, 2)}\n`, 'utf8');

        w.stan = 'przyjeta';
        w.plik = docel;
        w.kiedy = kiedy();
        w.kto = String(kto).slice(0, 40);
        if (powod) w.powod = String(powod).slice(0, 300);
        await zapisz(d);
        return { wniosek: w, plik: docel, uwagi: kontrola.uwagi };
    }

    /** Księga bez treści paczek — do podglądu. Pełną paczkę oddaje `wniosek(id)`. */
    async function lista() {
        const d = await czytaj();
        return d.wnioski.map(({ paczka, ...reszta }) => ({ ...reszta, kart: paczka?.cards?.length ?? reszta.kart ?? 0 }));
    }

    async function wniosek(id) {
        const d = await czytaj();
        const w = d.wnioski.find((x) => x.id === id);
        if (!w) throw blad(`Nie ma wniosku „${id}”.`, 404);
        return w;
    }

    /** 📥 Źródło Izby zgód. `czekajace()` to CZYSTY ODCZYT — żadnego zapisu, żadnej kolejki. */
    const zrodloIzby = {
        id: 'jo-puso', emoji: '📦', nazwa: 'Paczki dnia One Jo-Puso',
        czekajace: async () => (await czytaj()).wnioski.filter((w) => w.stan === 'do_zgody').map((w) => ({
            id: w.id,
            tytul: `Wpuścić paczkę „${w.packId}” (${w.kart} kart) do gry?`,
            kiedy: w.zlozono,
            opis: [
                `dzień: ${w.dzien}`,
                w.paczka?.opis ? `opis: ${w.paczka.opis}` : '',
                `karty: ${(w.paczka?.cards ?? []).map((k) => k.name).join(', ')}`,
                ...(w.uwagi ?? []).map((u) => `⚠ ${u}`),
            ].filter(Boolean).join('\n'),
            akcje: [
                { id: 'przyjmij', etykieta: '✓ Wpuść do gry', zdalnie: true, potwierdz: 'Paczka zostanie zapisana jako nowy plik w folderze gry One Jo-Puso. Gra zobaczy ją po przebudowaniu (Hub, Paczki One Jo-Puso, „Przebuduj grę”).' },
                { id: 'odrzuc', etykieta: '✕ Odrzuć paczkę', zdalnie: true },
            ],
        })),
        decyduj: (id, akcja, o = {}) => decyduj(id, akcja, o),
    };

    let budowa = null;
    /** Jeden build naraz: drugi klik czeka na ten sam. */
    const zbuduj = () => (budowa ??= budujGre(katalog).finally(() => { budowa = null; }));

    return {
        zbuduj,
        szkic: (o = {}) => szkic({ ...o, katalog }),
        sprawdz: (p) => sprawdz(p, { katalog }),
        zasady: () => zasadyGry(katalog),
        pliki: () => plikiPaczek(katalog),
        zloz, decyduj, lista, wniosek, zrodloIzby,
        katalog: () => katalog,
    };
}

/** Trasy mostu (Straż: `/api/jo-puso/` — tylko maszyna; brama dotyka plików gry na dysku Suwerena). */
export function zamontujTrasyPaczki(app, P) {
    const nieudane = (res, e) => res.status(e.kod ?? 400).json({ success: false, message: e.message, ...(e.powody ? { powody: e.powody } : {}) });
    app.get('/api/jo-puso', async (_req, res) => {
        try {
            const z = await P.zasady();
            const { pliki, wGrze, nastepny } = await P.pliki();
            res.json({ success: true, gra: P.katalog(), zasady: z.odmowa ? null : { efektow: Object.keys(z.zasady.EFEKTY).length, kartWPaczce: z.zasady.KART_W_PACZCE, maksKart: z.zasady.WIDELKI_PAKIETU.kart[1], maksSila: z.zasady.WIDELKI_PAKIETU.power[1], rodzaje: z.zasady.RODZAJE, rzadkosci: z.zasady.RZADKOSCI.map((id) => ({ id, nazwa: z.zasady.ODBICIA?.[id]?.nazwa ?? id, szansa: z.zasady.ODBICIA?.[id]?.szansa ?? null })), efekty: Object.entries(z.zasady.EFEKTY).map(([kod, e]) => ({ kod, opis: e.opis, gdzie: e.gdzie, dziala: !!e.dziala })) }, odmowa: z.odmowa ?? null, pliki, paczki: wGrze, nastepny, wnioski: await P.lista() });
        } catch (e) { nieudane(res, e); }
    });
    app.post('/api/jo-puso/szkic', async (req, res) => { try { res.json({ success: true, ...(await P.szkic(req.body ?? {})) }); } catch (e) { nieudane(res, e); } });
    app.post('/api/jo-puso/sprawdz', async (req, res) => { try { res.json({ success: true, ...(await P.sprawdz(req.body?.paczka ?? req.body)) }); } catch (e) { nieudane(res, e); } });
    app.post('/api/jo-puso/zloz', async (req, res) => { try { res.json({ success: true, wniosek: await P.zloz(req.body?.paczka ?? req.body, { kto: req.body?.kto }) }); } catch (e) { nieudane(res, e); } });
    app.post('/api/jo-puso/zbuduj', async (_req, res) => { try { res.json({ success: true, ...(await P.zbuduj()) }); } catch (e) { nieudane(res, e); } });
    app.get('/api/jo-puso/wniosek/:id', async (req, res) => { try { res.json({ success: true, wniosek: await P.wniosek(req.params.id) }); } catch (e) { nieudane(res, e); } });
    app.post('/api/jo-puso/wniosek/:id/:akcja', async (req, res) => { try { res.json({ success: true, ...(await P.decyduj(req.params.id, req.params.akcja, { powod: req.body?.powod })) }); } catch (e) { nieudane(res, e); } });
}

export default { utworzPaczkeJoPuso, zamontujTrasyPaczki, szkic, sprawdz, zasadyGry, miejscaDoNapisania, plikiPaczek, nazwaPliku, slugPaczki, KATALOG_GRY, DO_NAPISANIA };
