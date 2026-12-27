/**
 * ☁️🗿 Dopracowanie brył w chmurze — Meshy (Suweren 2026-10-07: „udoskonalenie assetów w chmurze tanio”; plan:
 * „z kosztem pokazanym przed wysłaniem i zgodą”; 2026-10-09: „co jeszcze może dla nas robić plan premium Meshy…
 * dla jakich segmentów naszych produkcji… zrealizuj”).
 *
 * Zlecenia (docs.meshy.ai, odczyt 2026-10-09; `CENNIK_MESHY`):
 *   · RETEKSTURA — nowe tekstury z opisu stylu (≤ 800 znaków): 10 kredytów (2K/4K), 15 (8K); opcjonalnie PBR,
 *   · REMESH     — nowa topologia (trójkąty / czworokąty), 100–300 000 ścian: 5 kredytów,
 *   · OBRAZ3D    — Image-to-3D z obrazu, z którego powstała bryła (Meshy 7.1 z teksturami: 30 kr. 2K/4K, 35 kr. 8K;
 *                  Meshy 6 lite 2K: 15 kr.) — chmurowa alternatywa TRELLIS dla brył-bohaterów (gry, film, fashion),
 *   · RIG        — auto-rigging postaci humanoidalnej (5 kr.) z darmowym CHODEM i BIEGIEM + akcje z biblioteki Meshy
 *                  (3 kr. za akcję, ≤ 10, jeden plik) — „Ruch brył etap 2” (chód/gesty) dla gry i filmu. Rig potrzebuje
 *                  TEKSTUROWANEJ bryły (najpierw retekstura albo obraz3d); twarz postaci w stronę +Z.
 * Bryła idzie jako plik (data URI base64) — nic nie wystawiamy publicznie. Kredyty: ≈ $0,02/kredyt
 * (`OTAKOS_MESHY_USD_ZA_KREDYT`), trybu testowego Meshy nie ma.
 *
 * ZGODA: `zlec` wymaga `zgodaKredyty` równego wycenie (UI pokazuje kwotę i saldo, Suweren klika) — bez tego nic
 * nie wychodzi z Katedry. Wynik: GLB z TEKSTURAMI → nowa wersja bryły obok starej (model.glb z teksturą ≤ 2K pod
 * kartę graficzną, master.glb w pełnej rozdzielczości); rig dokłada ruchy (`ruch-chod|bieg|akcje.glb`) do tej wersji.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 *  🔀 API v2 (migracja 2026-12-03; mail „Meshy API v2 is here” + docs.meshy.ai/en/api/migrate-to-v2)
 * ═══════════════════════════════════════════════════════════════════════════
 * Daty Meshy: 15.01.2027 v1 przestaje dostawać nowości, 15.03.2027 v1 PRZESTAJE DZIAŁAĆ. Zmieniło się czworo:
 *   1. ŚCIEŻKA  — `/openapi/v1/…` → `/openapi/v2/…` (te same nazwy endpointów).
 *   2. STAN     — koniec z `GET /remesh/<id>`, `/rigging/<id>`…: JEDNA trasa `GET /tasks/<id>` dla każdego
 *                 rodzaju (stare trasy = 404 `route_not_found`). Samo id wystarczy, też dla zadań z v1.
 *   3. KSZTAŁT  — założenie zadania oddaje CAŁE zadanie (id w `id`, nie `{ result }`), a wynik siedzi
 *                 w `output` (`output.model_urls.glb`, `output.rigged_character_glb_url`,
 *                 `output.animation_glb_url`). `status`, `progress`, `consumed_credits`, `task_error`
 *                 zostają na wierzchu. Błąd ma `code` — i to `code`, nie `message`, się rozpoznaje.
 *   4. POLA     — ⚠️ NAJGROŹNIEJSZA zmiana: v1 MILCZĄCO IGNOROWAŁO nieznane pola, v2 odbija je 400
 *                 `parameter_unknown`. Czyli literówka albo pole z v1 nie „nic nie robi”, tylko kładzie
 *                 całe zlecenie. Retekstura: `text_style_prompt` → `texture_prompt`,
 *                 `enable_original_uv` → `uv_mode` (`preserve`/`regenerate`), `ai_model` → `texture_model`.
 * Creative Lab (`services/Merch.js`) v2 NIE MA — zostaje na v1 i jego zadań `GET /tasks/<id>` nie zna.
 */
export const CENNIK_MESHY = {
    zrodlo: 'docs.meshy.ai/api/pricing (2026-10-09)',
    retekstura: { '2k': 10, '4k': 10, '8k': 15 },
    remesh: 5,
    obraz3d: { latest: { '2k': 30, '4k': 30, '8k': 35 }, 'meshy-6-lite': { '2k': 15 } },
    rig: 5, akcja: 3,
};
export const USD_ZA_KREDYT = Number(process.env.OTAKOS_MESHY_USD_ZA_KREDYT) || 0.02;
export const MAX_MB = 20;
export const MAX_AKCJI = 10;
/** Rig Meshy przyjmuje najwyżej tyle ścian (docs: „more than 300,000 faces are not supported for rigging”). Image-to-3D
 *  oddaje bywa ~1 mln (kot tancerz: 963 244) → przed rigiem sam Remesh do `scianyRig` (domyślnie 100 000 — postać do gry). */
export const LIMIT_SCIAN_RIGU = 300_000;
const BAZA = process.env.OTAKOS_MESHY_URL || 'https://api.meshy.ai/openapi/v2';
/** Ścieżki ZAKŁADANIA zadania (w v2 te same nazwy, tylko pod `/openapi/v2`). */
const SCIEZKA = { retekstura: 'retexture', remesh: 'remesh', obraz3d: 'image-to-3d', rig: 'rigging', akcje: 'animations' };
/** v1 zostaje jako furtka (`OTAKOS_MESHY_URL=…/openapi/v1`) do 15.03.2027 — wtedy Meshy wyłącza v1. */
const V2 = !/\/v1\/?$/.test(BAZA);
/** Gdzie pytać o stan zadania: v2 ma JEDNĄ trasę dla wszystkich rodzajów, v1 miało osobną pod każdym. */
const sciezkaStanu = (rodzaj, zadanie) => (V2 ? `tasks/${zadanie}` : `${SCIEZKA[rodzaj]}/${zadanie}`);
/**
 * Wynik zadania: v2 chowa go w `output`, v1 trzymał rig/animacje w `result`, a bryły (`model_urls`)
 * wprost w zadaniu. Jedno miejsce na tę różnicę — reszta kodu czyta pola po nazwie, jak dotąd.
 */
export const wynikZadania = (d) => d?.output ?? d?.result ?? d ?? {};
/** Id założonego zadania: v2 oddaje CAŁE zadanie (`id`), v1 oddawało samo `{ result: "<id>" }`. */
export const idZadania = (d) => (typeof d?.id === 'string' && d.id) || (typeof d?.result === 'string' && d.result) || null;
/**
 * 🎨 Model TEKSTUR (v2 `texture_model`, pole OBOWIĄZKOWE przy teksturowaniu — v1 miało tu `ai_model`).
 * Tylko `meshy-7` robi 4K i 8K; `meshy-6-lite` i `meshy-n1` umieją wyłącznie 2K (inaczej Meshy daje 400).
 * Retekstura idzie zawsze `meshy-7`, bo CENNIK_MESHY wycenia właśnie jego rozdzielczości — ceny lite
 * dla retekstury nie znamy, więc jej nie zmyślamy.
 */
export const MODEL_TEKSTUR_RETEKSTURY = 'meshy-7';
const TEKSTURY_DLA = { latest: 'meshy-7', 'meshy-6-lite': 'meshy-6-lite' };
/** Kody błędów v2 po ludzku (v2 każe rozpoznawać `code`, nie `message`). */
const KODY_MESHY = {
    parameter_missing: 'brakuje pola w zapytaniu',
    parameter_unknown: 'Meshy nie zna któregoś pola — to API v2, pola z v1 są odrzucane',
    parameters_conflict: 'sprzeczne pola w zapytaniu',
    parameter_invalid_value: 'zła wartość pola',
    parameter_out_of_range: 'wartość poza zakresem',
    input_task_not_found: 'Meshy nie zna zadania wejściowego',
    input_task_not_ready: 'zadanie wejściowe jeszcze się liczy',
    input_task_unsupported: 'Meshy nie przyjmuje takiego zadania na wejściu',
    // Zmierzone 2026-12-03 na żywym v2: stare zadanie obraz3d (czułkowiec) → `404 input_task_expired`.
    // Pliki zadania leżą u Meshy tylko jakiś czas; po nim id jest martwe i trzeba zrobić bryłę od nowa
    // albo zesłać GLB plikiem (to drugie tylko do MAX_MB). Odmowa pada PRZED założeniem zadania = 0 kredytów.
    input_task_expired: 'pliki zadania wejściowego wygasły u Meshy — zrób bryłę od nowa (ta jest za stara)',
    task_not_found: 'Meshy nie zna tego zadania',
    route_not_found: 'Meshy nie zna tej ścieżki',
    // Zmierzone 2026-12-03: plan Suwerena pozwala na 10 zadań naraz (kolejkowanych + liczonych).
    // To NIE jest limit tempa zapytań, tylko RÓWNOLEGŁOŚCI — czekanie pomaga, zwalnianie nie.
    // Przychodzi jako 429, więc bez tej linii dostawało ogólne „limit zapytań — za chwilę”.
    pending_task_limit_reached: 'Meshy liczy już 10 zadań naraz (tyle pozwala plan) — poczekaj, aż któreś skończy',
};
/** Powód odmowy: najpierw kod v2, potem status HTTP. */
export function powodOdmowy(status, d) {
    return KODY_MESHY[d?.code] ?? { 401: 'zły klucz', 402: 'za mało kredytów na koncie Meshy', 429: 'limit zapytań — za chwilę' }[status] ?? '';
}

/**
 * 🎛️ Auto-dobór akcji (Suweren 2026-10-09: „można wybrać tylko 10 z dużej listy… niech jakaś automatyczna opcja”):
 * zestaw = lista słów szukanych w nazwie/kluczu akcji biblioteki Meshy (pierwsza pasująca, bez powtórek) albo cała
 * kategoria. Więcej niż 10 = kolejne paczki „🎞️ Akcje” na TYM SAMYM rigu (bez ponownego rigowania).
 */
export const ZESTAWY_AKCJI = {
    gra: { nazwa: '🎮 podstawy gry', slowa: ['idle', 'jump', 'attack', 'hit', 'death', 'die', 'wave', 'pick', 'crouch', 'roll', 'talk', 'sit'] },
    walka: { nazwa: '⚔️ walka', kategoria: 'Fighting' },
    taniec: { nazwa: '💃 taniec', kategoria: 'Dancing' },
    codzienne: { nazwa: '🏡 codzienne', kategoria: 'DailyActions' },
    cialo: { nazwa: '🤸 ruchy ciała', kategoria: 'BodyMovements' },
    // Studio Zebrra (Suweren 2026-10-15): prowadzący STOJĄ za stołem — spoczynek, mowa z gestami, okrzyk przy golu.
    // Nazwy dokładne z biblioteki; studio rozpoznaje rolę z nazwy klipu (idle → stoi, talk/gesture/wave → mówi, cheer/victory → okrzyk).
    studio: { nazwa: '🎙️ prowadzący studia', nazwy: ['Idle', 'Talk with Hands Open', 'Talk with Right Hand Open', 'Talk with Left Hand Raised', 'Talk Passionately', 'Agree Gesture', 'Big Wave Hello', 'Cheer with Both Hands Up', 'Victory Fist Pump', 'Idle 3'] },
    // 🦎 Mame Leon Show (Suweren 2026-10-16: „postacie na kanapie mają siedzieć… siedzenie + parę gestykulacji”): ruchy NA SIEDZĄCO
    // z biblioteki (klucze sprawdzone w bibliotece 2026-10-16): spoczynek, mowa i okrzyk — studio czyta rolę z nazwy klipu.
    kanapa: { nazwa: '🪑 kanapa talk-show', klucze: ['Chair_Sit_Idle_F', 'Chair_Sit_Idle_M', 'Sit_on_Chair_Arms_Crossed', 'Sitting_Answering_Questions', 'Sit_Finger_Wag_No', 'Sit_Thumbs_Up_Right', 'Sit_Hands_on_Head_Lean_Back', 'Sitting_Clap', 'Seated_Fist_Pump', 'Sit_Cheer_with_Left_Hand'] },
};
/** Akcje zestawu z biblioteki: id po kolei, bez tych, które bryła już ma, najwyżej `ile`. */
export function dobierzAkcje(zestaw, biblioteka, { pominac = [], ile = MAX_AKCJI } = {}) {
    const z = ZESTAWY_AKCJI[zestaw];
    if (!z) throw new Error(`Nieznany zestaw akcji „${zestaw}”. Są: ${Object.keys(ZESTAWY_AKCJI).join(', ')}.`);
    // Wszystkie zestawy Katedry są dla postaci na dwóch nogach; pies czy koń z biblioteki v2 wywróciłby
    // całą paczkę (Meshy: rig_type animacji musi pasować do riga). Brak pola (v1) = bierzemy, jak dotąd.
    const wolne = biblioteka.filter((a) => !pominac.includes(a.id) && a.rigTyp !== 'quadruped');
    const out = [];
    if (z.klucze) for (const k of z.klucze) {
        const a = wolne.find((x) => !out.includes(x) && String(x.klucz).toLowerCase() === k.toLowerCase());
        if (a) out.push(a);
        if (out.length >= ile) break;
    }
    else if (z.nazwy) for (const n of z.nazwy) {
        const a = wolne.find((x) => !out.includes(x) && String(x.nazwa).trim().toLowerCase() === n.toLowerCase());
        if (a) out.push(a);
        if (out.length >= ile) break;
    }
    else if (z.kategoria) for (const a of wolne) { if (a.kategoria === z.kategoria) out.push(a); if (out.length >= ile) break; }
    else for (const s of z.slowa) {
        const a = wolne.find((x) => !out.includes(x) && `${x.nazwa} ${x.klucz}`.toLowerCase().includes(s));
        if (a) out.push(a);
        if (out.length >= ile) break;
    }
    return out;
}

/** Zlecenie od Suwerena → sprawdzone. */
export function oczyscZlecenie(z = {}) {
    const rodzaj = SCIEZKA[z.rodzaj] ? z.rodzaj : null;
    if (!rodzaj) throw new Error('Rodzaj: retekstura albo remesh (albo obraz3d, rig, akcje).');
    if (rodzaj === 'akcje') {
        const akcje = [...new Set((Array.isArray(z.akcje) ? z.akcje : []).map((x) => Math.round(Number(x))).filter((x) => Number.isInteger(x) && x >= 0))];
        if (!akcje.length) throw new Error('Wybierz akcje z biblioteki (albo zestaw automatyczny).');
        if (akcje.length > MAX_AKCJI) throw new Error(`Najwyżej ${MAX_AKCJI} akcji w jednej paczce — resztę wyślij kolejną paczką na tym samym rigu.`);
        return { rodzaj, akcje };
    }
    if (rodzaj === 'retekstura') {
        const styl = String(z.styl ?? '').trim().slice(0, 800);
        if (styl.length < 3) throw new Error('Retekstura: opisz styl (np. „czarna sierść mieniąca się jak opal, świecące bursztynowe oko”).');
        const rozdzielczosc = ['2k', '4k', '8k'].includes(z.rozdzielczosc) ? z.rozdzielczosc : '2k';
        return { rodzaj, styl, rozdzielczosc, pbr: !!z.pbr, oryginalneUV: !!z.oryginalneUV };
    }
    if (rodzaj === 'obraz3d') {
        const model = z.model === 'meshy-6-lite' ? 'meshy-6-lite' : 'latest';
        const rozdzielczosc = ['2k', '4k', '8k'].includes(z.rozdzielczosc) ? z.rozdzielczosc : '2k';
        if (!CENNIK_MESHY.obraz3d[model][rozdzielczosc]) throw new Error('Meshy 6 lite robi tylko tekstury 2K — wybierz 2K albo Meshy 7.1.');
        const poza = ['a-pose', 't-pose'].includes(z.poza) ? z.poza : '';
        return { rodzaj, model, rozdzielczosc, pbr: !!z.pbr, poza };
    }
    if (rodzaj === 'rig') {
        const wzrost = Number(z.wzrost ?? 1.7);
        if (!(wzrost >= 0.2 && wzrost <= 5)) throw new Error('Wzrost postaci: od 0,2 do 5 m.');
        const akcje = [...new Set((Array.isArray(z.akcje) ? z.akcje : []).map((x) => Math.round(Number(x))).filter((x) => Number.isInteger(x) && x >= 0))];
        if (akcje.length > MAX_AKCJI) throw new Error(`Najwyżej ${MAX_AKCJI} akcji w jednym zleceniu.`);
        const scianyRig = Math.max(10_000, Math.min(LIMIT_SCIAN_RIGU, Math.round(Number(z.scianyRig) || 100_000)));
        return { rodzaj, wzrost: Math.round(wzrost * 100) / 100, akcje, scianyRig, ...(z.przedRigiem ? { przedRigiem: z.przedRigiem } : {}) };
    }
    const sciany = Math.round(Number(z.sciany) || 30000);
    if (sciany < 100 || sciany > 300000) throw new Error('Remesh: od 100 do 300 000 ścian.');
    return { rodzaj, sciany, topologia: z.topologia === 'quad' ? 'quad' : 'triangle' };
}

/** Wycena: kredyty z cennika i około USD. */
export function wycena(z) {
    const kredyty = z.rodzaj === 'remesh' ? CENNIK_MESHY.remesh
        : z.rodzaj === 'obraz3d' ? CENNIK_MESHY.obraz3d[z.model][z.rozdzielczosc]
            : z.rodzaj === 'rig' ? CENNIK_MESHY.rig + CENNIK_MESHY.akcja * z.akcje.length + (z.przedRigiem ? CENNIK_MESHY.remesh : 0)
                : z.rodzaj === 'akcje' ? CENNIK_MESHY.akcja * z.akcje.length
                : CENNIK_MESHY.retekstura[z.rozdzielczosc];
    return { kredyty, usdOkolo: Math.round(kredyty * USD_ZA_KREDYT * 100) / 100, cennik: CENNIK_MESHY.zrodlo };
}

/**
 * Ciało zapytania Meshy ze sprawdzonego zlecenia. `wejscie` = data URI pliku (GLB albo obraz) albo { zadanie } Meshy.
 * ⚠️ Nazwy pól są z API v2 — v2 ODRZUCA (400 `parameter_unknown`) każde pole, którego nie zna, więc stare nazwy z v1
 * nie są już po cichu ignorowane: `text_style_prompt` → `texture_prompt`, `enable_original_uv` → `uv_mode`,
 * przy teksturach `ai_model` → `texture_model` (obowiązkowe). `target_formats` w v2 i tak domyślnie daje sam GLB,
 * ale zostaje wypisane wprost, żeby było widać, po co prosimy.
 */
export function cialoMeshy(z, wejscie) {
    const we = (w) => (typeof w === 'object' && w?.zadanie ? { input_task_id: w.zadanie } : { model_url: w });
    if (z.rodzaj === 'remesh') return { ...we(wejscie), topology: z.topologia, target_polycount: z.sciany, target_formats: ['glb'] };
    if (z.rodzaj === 'obraz3d') return { image_url: wejscie, ai_model: z.model, texture_model: TEKSTURY_DLA[z.model], should_texture: true, enable_pbr: z.pbr, texture_resolution: z.rozdzielczosc, ...(z.poza ? { pose_mode: z.poza } : {}), target_formats: ['glb'] };
    if (z.rodzaj === 'akcje') return { rig_task_id: wejscie.zadanie, action_ids: z.akcje };
    if (z.rodzaj === 'rig') return { ...we(wejscie), height_meters: z.wzrost };
    return { ...we(wejscie), texture_prompt: z.styl, texture_model: MODEL_TEKSTUR_RETEKSTURY, texture_resolution: z.rozdzielczosc, enable_pbr: z.pbr, uv_mode: z.oryginalneUV ? 'preserve' : 'regenerate', target_formats: ['glb'] };
}

/**
 * 👁️ Styl retekstury ze zdjęcia bryły (Suweren 2026-10-09: „jeśli tylko wpiszę styl… może niech idzie auto ze zdjęcia”):
 * model widzący (oczy Katedry) opisuje MATERIAŁY i BARWY obiektu z obrazu, z którego powstała bryła — po angielsku,
 * jak przykłady promptów Meshy. Opis bryły i jej poprawki (świecące oko) idą jako wskazówka.
 */
export function promptStylu({ opis = '', swiatlo = null } = {}) {
    return [
        'This image shows a single object that was turned into a 3D model. Write a texture style prompt for re-texturing it (Meshy AI).',
        'Describe ONLY surfaces: materials, colors, patterns, wear, sheen, emissive parts. No camera, background, pose or story.',
        opis ? `Object description from its maker: ${String(opis).slice(0, 300)}` : null,
        swiatlo ? `It has a glowing part (emissive) of color ${swiatlo}.` : null,
        'Answer with ONE paragraph in English, at most 600 characters, nothing else.',
    ].filter(Boolean).join('\n');
}
/** Odpowiedź modelu → styl (bez cudzysłowów, nagłówków, ≤ 800 znaków); za krótka = błąd wprost. */
export function oczyscStyl(t) {
    const s = String(t ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^\s*(style( prompt)?|prompt)\s*:\s*/i, '').replace(/^["'„”\s]+|["'„”\s]+$/g, '').replace(/\s+/g, ' ').trim();
    if (s.length < 15) throw new Error(`Oczy Katedry nie opisały tekstur (odpowiedź: „${s.slice(0, 80)}”).`);
    return s.slice(0, 800);
}

/**
 * Wpis biblioteki animacji Meshy → bezpieczna postać.
 * v2 dokłada `rig_type` (biped | quadruped) — animacja nie pasująca do riga wywraca CAŁĄ paczkę (400),
 * więc nosimy ją ze sobą jako `rigTyp` (w v1 pola nie było → null).
 */
export function akcjaZBiblioteki(a) {
    if (!a || !Number.isInteger(a.action_id)) return null;
    const t = (v, n) => String(v ?? '').slice(0, n);
    return { id: a.action_id, nazwa: t(a.name, 80), klucz: t(a.key, 80), kategoria: t(a.category, 40), podkategoria: t(a.sub_category, 60), rigTyp: t(a.rig_type, 20) || null, podglad: /^https:\/\//.test(a.preview_url ?? '') ? a.preview_url : null };
}

/**
 * @param {{ klucz: () => string|null, plikBryly: (id: string) => Promise<{ sciezka: string, bajty: Buffer }>,
 *           obrazBryly?: (id: string) => Promise<Buffer>, metaBryly?: (id: string) => Promise<object|null>,
 *           zapiszWersje: (id: string, glb: Buffer, wpis: object) => Promise<object>,
 *           zapiszRuch?: (id: string, ruch: string, glb: Buffer, wpis: object) => Promise<unknown>,
 *           szyna?: object|null, fetch?: Function, coMs?: number, limitMs?: number }} o
 */
export function utworzChmureBryl({ klucz, plikBryly, obrazBryly = null, metaBryly = async () => null, scianyBryly = async () => null, zapiszWersje, zapiszRuch = null, szyna = null, fetch: f = globalThis.fetch, coMs = 5000, limitMs = 30 * 60_000 }) {
    const zadania = new Map();
    let biblioteka = { kiedy: 0, lista: null };
    const naglowki = () => {
        const k = klucz();
        if (!k) throw Object.assign(new Error('Brak klucza Meshy — Hub → TeO Kibel (msy_…) → „🔗 Udostępnij mostowi”.'), { kod: 'BEZ_KLUCZA' });
        return { Authorization: `Bearer ${k}`, 'Content-Type': 'application/json' };
    };

    async function saldo() {
        const r = await f(`${BAZA}/balance`, { headers: naglowki(), signal: AbortSignal.timeout(15000) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(`Meshy (saldo) HTTP ${r.status}: ${JSON.stringify(d).slice(0, 160)}`);
        return Number(d.balance);
    }

    /** Co idzie do Meshy dla tego zlecenia: data URI pliku bryły / obrazu albo id zadania Meshy (rig). */
    async function wejscie(id, z) {
        if (z.rodzaj === 'obraz3d') {
            if (!obrazBryly) throw new Error('Ta Katedra nie podaje obrazu bryły.');
            const b = await obrazBryly(id);
            const mime = b[0] === 0x89 ? 'image/png' : 'image/jpeg';
            return { wartosc: `data:${mime};base64,${b.toString('base64')}`, mb: b.length / 1e6 };
        }
        if (z.rodzaj === 'akcje') {
            const m = await metaBryly(id);
            if (m?.chmura?.rodzaj !== 'rig' || !m.chmura.zadanie) throw new Error('Akcje dokłada się do bryły z RIGIEM z Meshy — wybierz wersję po „🦴 Rig + ruchy”.');
            return { wartosc: { zadanie: m.chmura.zadanie }, mb: 0 };
        }
        if (z.rodzaj === 'rig') {
            const m = await metaBryly(id);
            if (!m?.tekstury) throw new Error('Rig potrzebuje bryły z TEKSTURAMI — najpierw „Retekstura” albo „Image-to-3D” w chmurze, potem rig tej nowej wersji.');
            if (m.chmura?.zadanie && ['retekstura', 'obraz3d'].includes(m.chmura.rodzaj)) return { wartosc: { zadanie: m.chmura.zadanie }, mb: 0 };
        }
        const { bajty } = await plikBryly(id);
        return { wartosc: `data:application/octet-stream;base64,${bajty.toString('base64')}`, mb: bajty.length / 1e6 };
    }

    /** Wycena przed wysłaniem: kredyty, około USD, saldo konta, czy wystarczy, rozmiar pliku. */
    /** Zlecenie + wejście; rig bryły z więcej niż LIMIT_SCIAN_RIGU ścian dostaje Remesh przed rigiem (w wycenie i zleceniu). */
    async function przygotuj(id, zlecenie) {
        const z = oczyscZlecenie({ ...zlecenie, przedRigiem: undefined });
        const we = await wejscie(id, z);
        if (z.rodzaj === 'rig') {
            const sciany = await Promise.resolve(scianyBryly(id)).catch(() => null);
            if (Number(sciany) > LIMIT_SCIAN_RIGU) z.przedRigiem = { z: Number(sciany), na: z.scianyRig };
        }
        return { z, we };
    }

    async function wycen(id, zlecenie) {
        const { z, we } = await przygotuj(id, zlecenie);
        const mb = Math.round(we.mb * 10) / 10;
        const w = wycena(z);
        const s = await saldo();
        return { zlecenie: z, ...w, saldo: s, wystarczy: s >= w.kredyty, mb, zaDuzy: mb > MAX_MB };
    }

    /**
     * Czekanie na zadanie Meshy → obiekt zadania po SUCCEEDED; FAILED/CANCELED/limit = błąd wprost.
     * W v2 stan KAŻDEGO rodzaju czyta się z jednej trasy `GET /tasks/<id>` — trasy pod endpointem (`/remesh/<id>`)
     * już nie istnieją (404 `route_not_found`), dlatego `rodzaj` służy tu tylko furtce v1.
     */
    async function czekaj(zad, rodzaj, meshyId) {
        const t0 = Date.now();
        while (Date.now() - t0 < limitMs) {
            await new Promise((r) => setTimeout(r, coMs));
            if (zad.przerwane) throw new Error('Przerwane przez Suwerena — Meshy dalej liczy zadanie po swojej stronie, ale Katedra już go nie śledzi.');
            let d;
            try {
                const r = await f(`${BAZA}/${sciezkaStanu(rodzaj, meshyId)}`, { headers: naglowki(), signal: AbortSignal.timeout(20000) });
                d = await r.json();
                if (!r.ok) throw new Error(`HTTP ${r.status}`);
            } catch { continue; }   // mrugnięcie sieci — następna próba
            zad.postep = Number(d.progress) || 0;
            zad.stan = String(d.status ?? '').toLowerCase();
            if (d.status === 'SUCCEEDED') return d;
            if (d.status === 'FAILED' || d.status === 'CANCELED') throw new Error(`Meshy: ${d.status}${d.task_error?.message ? ` — ${d.task_error.message}` : ''}`);
        }
        throw new Error(`Meshy nie skończyło w ${Math.round(limitMs / 60000)} min (zadanie ${meshyId} — sprawdź w panelu Meshy).`);
    }
    const pobierz = async (url) => Buffer.from(await (await f(url, { signal: AbortSignal.timeout(180000) })).arrayBuffer());

    /** 🔺 Remesh przed rigiem: czekamy na Remesh, potem rig na jego wyniku (input_task_id; odmowa = GLB Remeshu jako data URI). */
    async function remeshPrzedRigiem(zad) {
        const z = zad.zlecenie;
        zad.etap = `remesh ${z.przedRigiem.z.toLocaleString('pl-PL')} → ${z.przedRigiem.na.toLocaleString('pl-PL')} ścian`;
        const dr = await czekaj(zad, 'remesh', zad.meshyId);
        zad.kredytyRemesh = Number(dr.consumed_credits ?? CENNIK_MESHY.remesh);
        zad.remesh = zad.meshyId;
        const zRigu = async (cialo) => {
            const r = await f(`${BAZA}/rigging`, { method: 'POST', headers: naglowki(), signal: AbortSignal.timeout(120000), body: JSON.stringify({ ...cialo, height_meters: z.wzrost }) });
            return { r, d: await r.json().catch(() => ({})) };
        };
        let { r, d } = await zRigu({ input_task_id: zad.remesh });
        // Rig bierze zadanie wejściowe tylko wtedy, gdy ma ono podgląd — inaczej v1 dawało 400, a v2 daje
        // 404 `input_task_unsupported`. Obie odmowy znaczą to samo: ześlij GLB Remeshu plikiem.
        const glbRemeshu = wynikZadania(dr).model_urls?.glb;
        if (!r.ok && [400, 404].includes(r.status) && glbRemeshu) {
            const glb = await pobierz(glbRemeshu);
            if (glb.length / 1e6 > MAX_MB) throw new Error(`Remesh gotowy (${zad.remesh}), ale rig go nie przyjął przez id, a plik ma ${(glb.length / 1e6).toFixed(1)} MB — za duży do wysłania.`);
            ({ r, d } = await zRigu({ model_url: `data:application/octet-stream;base64,${glb.toString('base64')}` }));
        }
        if (!r.ok || !idZadania(d)) throw new Error(`Remesh gotowy (${zad.remesh}), ale Meshy odmówiło riga (HTTP ${r.status}${powodOdmowy(r.status, d) ? ` — ${powodOdmowy(r.status, d)}` : ''}): ${JSON.stringify(d).slice(0, 200)}`);
        zad.meshyId = idZadania(d);
        zad.etap = 'rig';
    }

    async function sledz(zad) {
        const z = zad.zlecenie;
        if (z.rodzaj === 'rig' && z.przedRigiem && !zad.remesh) await remeshPrzedRigiem(zad);
        const d = await czekaj(zad, z.rodzaj, zad.meshyId);
        let kredyty = Number(d.consumed_credits ?? zad.kredyty) + (zad.kredytyRemesh ?? 0);
        const w = wynikZadania(d);
        if (z.rodzaj === 'akcje') {
            // 🎞️ paczka akcji na gotowym rigu → ta sama wersja bryły, kolejny plik ruchu: akcje, akcje2, akcje3…
            const ua = w.animation_glb_url;
            if (!ua) throw new Error('Meshy skończyło animacje, ale nie oddało GLB.');
            const m = await metaBryly(zad.bryla);
            const zajete = new Set((m?.ruchy ?? []).map((r) => r.ruch));
            let nazwa = 'akcje';
            for (let i = 2; zajete.has(nazwa); i++) nazwa = `akcje${i}`;
            await zapiszRuch(zad.bryla, nazwa, await pobierz(ua), { zrodlo: 'meshy', opis: `akcje Meshy: ${z.akcje.join(', ')}`, akcje: z.akcje });
            zad.asset = zad.bryla; zad.ruchy = [nazwa]; zad.kredyty = kredyty; zad.stan = 'gotowe';
            await szyna?.nadaj?.({ agent: 'Assety3D', rodzaj: 'praca', tresc: `☁️ Meshy: ${z.akcje.length} akcji na rigu „${zad.bryla}” → ruch „${nazwa}” (${kredyty} kredytów)`, dane: { asset: zad.bryla } }).catch(() => {});
            return;
        }
        const url = z.rodzaj === 'rig' ? w.rigged_character_glb_url : w.model_urls?.glb;
        if (!url) throw new Error('Meshy skończyło, ale nie oddało GLB.');
        const glb = await pobierz(url);
        const wpis = { usluga: 'meshy', rodzaj: z.rodzaj, zlecenie: z, zadanie: zad.meshyId, kredyty, kiedy: new Date().toISOString() };
        const nowa = await zapiszWersje(zad.bryla, glb, wpis);
        zad.asset = nowa.id;
        if (z.rodzaj === 'rig') {
            // 🦴 darmowy chód i bieg z riggingu + akcje z biblioteki (osobne zadanie animacji)
            zad.ruchy = [];
            const podst = w.basic_animations ?? {};
            for (const [ruch, u] of [['chod', podst.walking_glb_url], ['bieg', podst.running_glb_url]]) {
                if (!u || !zapiszRuch) continue;
                try { await zapiszRuch(nowa.id, ruch, await pobierz(u), { zrodlo: 'meshy', opis: ruch === 'chod' ? 'chód (Meshy)' : 'bieg (Meshy)' }); zad.ruchy.push(ruch); }
                catch (e) { zad.uwagi = [...(zad.uwagi ?? []), `${ruch}: ${e.message}`]; }
            }
            if (z.akcje.length && zapiszRuch) {
                zad.stan = 'animacje';
                const r = await f(`${BAZA}/animations`, { method: 'POST', headers: naglowki(), signal: AbortSignal.timeout(60000), body: JSON.stringify({ rig_task_id: zad.meshyId, action_ids: z.akcje }) });
                const a = await r.json().catch(() => ({}));
                if (!r.ok || !idZadania(a)) throw new Error(`Rig gotowy (${nowa.id}, ruchy: ${zad.ruchy.join(', ') || 'brak'}), ale Meshy odmówiło animacji (HTTP ${r.status}${powodOdmowy(r.status, a) ? ` — ${powodOdmowy(r.status, a)}` : ''}): ${JSON.stringify(a).slice(0, 160)}`);
                const da = await czekaj(zad, 'akcje', idZadania(a));
                kredyty += Number(da.consumed_credits ?? 0);
                const ua = wynikZadania(da).animation_glb_url;
                if (!ua) throw new Error('Meshy skończyło animacje, ale nie oddało GLB.');
                await zapiszRuch(nowa.id, 'akcje', await pobierz(ua), { zrodlo: 'meshy', opis: `akcje Meshy: ${z.akcje.join(', ')}`, akcje: z.akcje });
                zad.ruchy.push('akcje');
            }
        }
        zad.kredyty = kredyty;
        zad.stan = 'gotowe';
        await szyna?.nadaj?.({ agent: 'Assety3D', rodzaj: 'praca', tresc: `☁️ Meshy: ${z.rodzaj} „${zad.bryla}” gotowa → ${zad.asset}${zad.ruchy?.length ? ` (ruchy: ${zad.ruchy.join(', ')})` : ''} (${kredyty} kredytów)`, dane: { asset: zad.asset } }).catch(() => {});
    }

    /** Zlecenie — TYLKO z potwierdzoną kwotą (zgodaKredyty === wycena). Wraca od razu, praca w tle. */
    async function zlec(id, zlecenie, { zgodaKredyty } = {}) {
        const { z, we } = await przygotuj(id, zlecenie);
        const w = wycena(z);
        if (Number(zgodaKredyty) !== w.kredyty) throw Object.assign(new Error(`Brak zgody na koszt: to zlecenie kosztuje ${w.kredyty} kredytów (≈ $${w.usdOkolo})${z.przedRigiem ? ` — z Remeshem ${z.przedRigiem.z.toLocaleString('pl-PL')} → ${z.przedRigiem.na.toLocaleString('pl-PL')} ścian przed rigiem` : ''} — potwierdź kwotę.`), { kod: 'BEZ_ZGODY' });
        if (we.mb > MAX_MB) throw new Error(`Plik ma ${we.mb.toFixed(1)} MB — powyżej ${MAX_MB} MB nie wysyłam (najpierw „Uprość”).`);
        // 🔺 rig za dużej bryły: najpierw Remesh (to samo wejście), rig rusza w `sledz` na wyniku Remeshu
        const pierwszy = z.przedRigiem
            ? { sciezka: 'remesh', cialo: { ...(typeof we.wartosc === 'object' && we.wartosc?.zadanie ? { input_task_id: we.wartosc.zadanie } : { model_url: we.wartosc }), target_polycount: z.przedRigiem.na, topology: 'triangle', target_formats: ['glb'] } }
            : { sciezka: SCIEZKA[z.rodzaj], cialo: cialoMeshy(z, we.wartosc) };
        const r = await f(`${BAZA}/${pierwszy.sciezka}`, { method: 'POST', headers: naglowki(), signal: AbortSignal.timeout(120000), body: JSON.stringify(pierwszy.cialo) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !idZadania(d)) {
            const powod = powodOdmowy(r.status, d);
            throw new Error(`Meshy odmówiło (HTTP ${r.status}${powod ? ` — ${powod}` : ''}): ${JSON.stringify(d).slice(0, 200)}`);
        }
        const zad = { id: `ch-${Date.now().toString(36)}`, bryla: id, meshyId: idZadania(d), zlecenie: z, kredyty: w.kredyty, stan: 'w-kolejce', postep: 0, od: new Date().toISOString(), asset: null, blad: null };
        zadania.set(zad.id, zad);
        sledz(zad).catch((e) => { zad.stan = 'blad'; zad.blad = e.message; void szyna?.nadaj?.({ agent: 'Assety3D', rodzaj: 'blad', tresc: `☁️ Meshy „${id}”: ${e.message}` }).catch(() => {}); });
        return zad;
    }

    /** 📚 Biblioteka animacji Meshy (darmowa) — z pamięci na godzinę; filtr po kategorii / szukaj. */
    async function akcje({ kategoria = '', szukaj = '' } = {}) {
        if (!biblioteka.lista || Date.now() - biblioteka.kiedy > 3600_000) {
            const r = await f(`${BAZA}/animations/library`, { headers: naglowki(), signal: AbortSignal.timeout(20000) });
            const d = await r.json().catch(() => null);
            if (!r.ok) throw new Error(`Meshy (biblioteka animacji) HTTP ${r.status}: ${JSON.stringify(d).slice(0, 160)}`);
            const surowa = Array.isArray(d) ? d : Array.isArray(d?.result) ? d.result : Array.isArray(d?.animations) ? d.animations : [];
            biblioteka = { kiedy: Date.now(), lista: surowa.map(akcjaZBiblioteki).filter(Boolean) };
        }
        const s = String(szukaj).toLowerCase();
        return biblioteka.lista.filter((a) => (!kategoria || a.kategoria === kategoria) && (!s || a.nazwa.toLowerCase().includes(s) || a.klucz.toLowerCase().includes(s)));
    }

    /** 🎛️ Zestaw automatyczny: akcje z biblioteki dobrane do zestawu, bez tych, które bryła już ma (meta.ruchy[].akcje). */
    async function zestaw(id, nazwa) {
        const m = await metaBryly(id);
        const pominac = (m?.ruchy ?? []).flatMap((r) => r.akcje ?? []);
        return dobierzAkcje(nazwa, await akcje(), { pominac });
    }

    /** ⏹️ Zatrzymaj dalszą produkcję w Meshy: żywe zadania przestają być śledzone, rig→animacje i remesh→rig nie ruszą. */
    function zatrzymaj() {
        const zywe = [...zadania.values()].filter((z) => !['gotowe', 'blad'].includes(z.stan));
        for (const z of zywe) z.przerwane = true;
        return zywe.map((z) => z.id);
    }

    return { saldo, wycen, zlec, akcje, zestaw, zatrzymaj, zadanie: (id) => zadania.get(id) ?? null, lista: () => [...zadania.values()], stan: () => ({ maKlucz: !!klucz(), cennik: CENNIK_MESHY, usdZaKredyt: USD_ZA_KREDYT, api: V2 ? 'v2' : 'v1' }) };
}

export default { utworzChmureBryl, LIMIT_SCIAN_RIGU, dobierzAkcje, ZESTAWY_AKCJI, oczyscZlecenie, wycena, cialoMeshy, promptStylu, oczyscStyl, akcjaZBiblioteki, wynikZadania, idZadania, powodOdmowy, CENNIK_MESHY, USD_ZA_KREDYT, MAX_AKCJI, MODEL_TEKSTUR_RETEKSTURY };
