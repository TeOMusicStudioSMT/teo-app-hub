/**
 * 🥚 Gatunki TeOgochi — 18 szablonów, z których wykluwają się agenci zadaniowi.
 *
 * Joanna była pierwsza i jedyna. Teraz jest JEDNYM z gatunków — muzycznym.
 * Każdy gatunek to osobny agent z własną dziedziną, własnym jajem, własną
 * ścieżką ewolucji i własnym zestawem narzędzi po stronie mostu.
 *
 * ⚠️ `narzedzia` to REALNE trasy mostu, nie życzenia. Gdy któraś nie istnieje,
 * panel gatunku ma powiedzieć to wprost, zamiast udawać, że agent coś potrafi.
 * Stan „które trasy naprawdę żyją" sprawdza się przez /api/mcp/status i katalog
 * tras — nie przez wiarę w tę tablicę.
 *
 * Etapy są wspólne dla wszystkich (patrz teogochiState.ts): jajko → pisklę →
 * młodzik → kompan → legenda. Różni się WYGLĄD na każdym etapie — jajko sroki
 * ma inny wzór niż jajko żółwia, a wykluwa się co innego.
 */
import type { TeogochiStage } from './teogochiState';

export interface Gatunek {
    id: string;
    /** Imię własne agenta — tak się do niego mówi. */
    imie: string;
    /** Dziedzina, za którą odpowiada. */
    dziedzina: string;
    /** Jedno zdanie: co ten agent robi dla Suwerena. */
    opis: string;
    /** Wygląd na każdym etapie. Jajko każdego gatunku wygląda inaczej. */
    formy: Record<TeogochiStage, string>;
    /** Kolor akcentu panelu (hex). */
    kolor: string;
    /** Trasy mostu, z których gatunek korzysta. */
    narzedzia: string[];
    /** Przykładowe polecenia — to, co Suweren może powiedzieć przez Orba. */
    zadania: string[];
    /** Głos Pipera; brak = domyślny żeński. */
    glos?: string;
}

export const GATUNKI: Gatunek[] = [
    {
        id: 'joanna', imie: 'Joanna', dziedzina: 'Muzyka',
        opis: 'Zapowiada utwory, prowadzi radio, dobiera brzmienia i pilnuje nastroju Katedry.',
        formy: { 'jajko': '🥚', 'pisklę': '🐣', 'młodzik': '🐤', 'kompan': '🐥', 'legenda': '🕊️' },
        kolor: '#a855f7',
        narzedzia: ['/api/joanna/zapowiedz', '/api/music/generate', '/api/voice/speak'],
        zadania: ['Joanna, stwórz utwór', 'Joanna, zapowiedz następny kawałek', 'Joanna, zrób playlistę na wieczór'],
        glos: 'pl_PL-gosia-medium',
    },
    {
        id: 'klatka', imie: 'Klatka', dziedzina: 'Film i wideo',
        opis: 'Tnie materiał, układa kadry, pilnuje rytmu montażu i renderuje gotowe ujęcia.',
        formy: { 'jajko': '🥚', 'pisklę': '🦎', 'młodzik': '🦖', 'kompan': '🐉', 'legenda': '🐲' },
        kolor: '#22d3ee',
        narzedzia: ['/api/video/edit', '/api/bridge/execute', '/api/animacja/renderuj'],
        zadania: ['Klatka, zmontuj vlog ze spawania', 'Klatka, wytnij ciszę i „yyy"', 'Klatka, dorób napisy'],
    },
    {
        id: 'bilans', imie: 'Bilans', dziedzina: 'Biznes',
        opis: 'Pilnuje rejestru działalności, liczy przepływy GRV i mówi, gdzie ucieka energia.',
        formy: { 'jajko': '🥚', 'pisklę': '🐜', 'młodzik': '🐝', 'kompan': '🦋', 'legenda': '👑' },
        kolor: '#fbbf24',
        narzedzia: ['/api/grv/ledger', '/api/grv/oddech', '/api/business/telefonia'],
        zadania: ['Bilans, pokaż saldo węzła', 'Bilans, co zjadło najwięcej GRV', 'Bilans, zamknij miesiąc'],
    },
    {
        id: 'paleta', imie: 'Paleta', dziedzina: 'Sztuka',
        opis: 'Dobiera barwy, buduje systemy wizualne i pilnuje, żeby Katedra nie zszarzała.',
        formy: { 'jajko': '🥚', 'pisklę': '🐛', 'młodzik': '🦋', 'kompan': '🎨', 'legenda': '🌈' },
        kolor: '#ec4899',
        narzedzia: ['/api/wiedza/design/dopasuj', '/api/animacja/z-projektu'],
        zadania: ['Paleta, dobierz kolory do apki', 'Paleta, zaprojektuj okładkę', 'Paleta, sprawdź spójność wizualną'],
    },
    {
        id: 'kodeks', imie: 'Kodeks', dziedzina: 'Kod',
        opis: 'Czyta kod Katedry, znajduje usterki i proponuje łatki — nie commituje sam.',
        formy: { 'jajko': '🥚', 'pisklę': '🐌', 'młodzik': '🦗', 'kompan': '🦂', 'legenda': '🐙' },
        kolor: '#10b981',
        narzedzia: ['/api/mechanic/queue', '/api/mechanic/dziennik', '/api/mechanic/co-wiem', '/api/mechanic/model'],
        zadania: ['Kodeks, znajdź czemu most oddaje 400', 'Kodeks, przejrzyj ostatnią zmianę', 'Kodeks, pokaż zależności tego pliku'],
    },
    {
        id: 'kronikarz', imie: 'Kronikarz', dziedzina: 'Pisanie',
        opis: 'Prowadzi Kronikę, zapisuje dzień Katedry i pilnuje, żeby nic ważnego nie przepadło.',
        formy: { 'jajko': '🥚', 'pisklę': '🐁', 'młodzik': '🐀', 'kompan': '🦉', 'legenda': '📜' },
        kolor: '#8b5cf6',
        narzedzia: ['/api/kronika/forge', '/api/dziennik/forge', '/api/dziennik/list'],
        zadania: ['Kronikarz, zapisz dzisiejszy dzień', 'Kronikarz, streść ostatni tydzień', 'Kronikarz, znajdź wpis o Joannie'],
    },
    {
        id: 'wektor', imie: 'Wektor', dziedzina: 'Wiedza',
        opis: 'Zna graf Katedry — powie, co z czym się łączy i którędy biegnie najkrótsza droga.',
        formy: { 'jajko': '🥚', 'pisklę': '🕷️', 'młodzik': '🕸️', 'kompan': '🧿', 'legenda': '🔮' },
        kolor: '#06b6d4',
        narzedzia: ['/api/wiedza/wyjasnij', '/api/wiedza/sciezka', '/api/wiedza/buduj'],
        zadania: ['Wektor, wyjaśnij TeoArcadeForge', 'Wektor, znajdź drogę od Orba do mostu', 'Wektor, przelicz graf'],
    },
    {
        id: 'spawacz', imie: 'Spawacz', dziedzina: 'Warsztat workflow',
        opis: 'Pisze i spina grafy ComfyUI dla reszty stada — Joanna dostaje od niego to, na czym liczy. '
            + 'Skleja też klocki wydania: intro, wkład, outro.',
        formy: { 'jajko': '🥚', 'pisklę': '🔩', 'młodzik': '⚙️', 'kompan': '🔧', 'legenda': '⚡' },
        kolor: '#f97316',
        // ⚠️ Graf w formacie UI most odrzuci przy zapisie — Spawacz ma oddawać
        // eksport API („Workflow → Export (API)"), bo tylko taki da się uruchomić.
        narzedzia: ['/api/music/workflows', '/api/music/workflow', '/api/bridge/execute'],
        zadania: ['Spawacz, pokaż grafy w warsztacie', 'Spawacz, napisz workflow dla Joanny', 'Spawacz, sklej odcinek do YT'],
    },
    {
        id: 'glosek', imie: 'Głosek', dziedzina: 'Głos i lektor',
        opis: 'Czyta teksty polskim głosem, robi lektora do materiałów, klonuje barwy.',
        formy: { 'jajko': '🥚', 'pisklę': '🐸', 'młodzik': '🦜', 'kompan': '🦚', 'legenda': '🎙️' },
        kolor: '#14b8a6',
        narzedzia: ['/api/voice/speak', '/api/voice/render', '/api/voice/piper/glosy'],
        zadania: ['Głosek, przeczytaj ten tekst', 'Głosek, zrób lektora do filmu', 'Głosek, pokaż dostępne głosy'],
        glos: 'pl_PL-bass-high',
    },
    {
        id: 'straznik', imie: 'Strażnik', dziedzina: 'Bezpieczeństwo',
        opis: 'Pilnuje sekretów, skanuje łatki przed zapisem i wyłapuje atrapy udające działanie.',
        formy: { 'jajko': '🥚', 'pisklę': '🐢', 'młodzik': '🦔', 'kompan': '🦡', 'legenda': '🛡️' },
        kolor: '#ef4444',
        narzedzia: ['/api/mcp/execute', '/api/vault/status'],
        zadania: ['Strażnik, przeskanuj ten katalog na atrapy', 'Strażnik, sprawdź skarbiec', 'Strażnik, co wystawia tunel'],
    },
    {
        id: 'ogrodnik', imie: 'Ogrodnik', dziedzina: 'Agro i maszyny',
        opis: 'Dogląda floty, traktorków i wszystkiego, co ma koła albo korzenie.',
        formy: { 'jajko': '🥚', 'pisklę': '🌱', 'młodzik': '🌿', 'kompan': '🌳', 'legenda': '🚜' },
        kolor: '#84cc16',
        narzedzia: ['/api/craft/recipes', '/api/craft/plan'],
        zadania: ['Ogrodnik, zaplanuj budowę', 'Ogrodnik, pokaż surowce', 'Ogrodnik, co posiać w tym tygodniu'],
    },
    {
        id: 'kupiec', imie: 'Kupiec', dziedzina: 'Marketplace',
        opis: 'Wystawia, wycenia i pilnuje obiegu w Marketplace — po stronie Prawej Ekonomii.',
        formy: { 'jajko': '🥚', 'pisklę': '🐹', 'młodzik': '🦫', 'kompan': '🦝', 'legenda': '💎' },
        kolor: '#eab308',
        narzedzia: ['/api/market/products', '/api/market/create', '/api/grv/register'],
        zadania: ['Kupiec, wystaw ten skill', 'Kupiec, wyceń pakiet', 'Kupiec, pokaż obrót'],
    },
    {
        id: 'rezyser', imie: 'Reżyser', dziedzina: 'Narracja',
        opis: 'Trzyma kanon serialu, pilnuje obsady i spójności świata między odcinkami.',
        formy: { 'jajko': '🥚', 'pisklę': '🐒', 'młodzik': '🦧', 'kompan': '🦁', 'legenda': '🎬' },
        kolor: '#f43f5e',
        narzedzia: ['/api/rezyser/pamiec', '/api/rezyser/postacie'],
        zadania: ['Reżyser, dopisz fakt do kanonu', 'Reżyser, kto gra w tym odcinku', 'Reżyser, domknij odcinek'],
    },
    {
        /**
         * ⚠️ DOPISANA PO FAKCIE, i to jest ważne. Usługa `jajo-mody.ts` w dziale
         * mody działała i kuła kreacje z kadrów, ale NIE BYŁO JEJ W TYM REJESTRZE —
         * więc w Domu TeOgochi żadne jajo Krawcowej się nie świeciło. Suweren
         * zauważył to pierwszy: „nie widzę w teogochi". Agent, który pracuje,
         * a nie ma jaja, jest niewidzialny dla własnego domu.
         *
         * ⚠️ Trasy poniżej to trasy DZIAŁU MODY (port 3000), nie mostu Katedry
         * (3001). Jedyny wyjątek to `/api/obraz/policz` — rysowanie kreacji dzieje
         * się w Katedrze, bo tam stoi karta graficzna.
         */
        id: 'krawcowa', imie: 'Krawcowa', dziedzina: 'Moda',
        opis: 'Patrzy na kadry z produkcji, kuje z nich kreacje i rysuje samą sztukę odzieży.',
        formy: { 'jajko': '🥚', 'pisklę': '🧵', 'młodzik': '🧶', 'kompan': '👗', 'legenda': '👑' },
        kolor: '#ec4899',
        narzedzia: ['/api/kadry', '/api/wykuj', '/api/narysuj', '/api/obraz/policz'], // rewizor: poza-mostem (Dział Mody, port 3000)
        zadania: ['Krawcowa, wykuj kreację z tego kadru', 'Krawcowa, narysuj tę kreację', 'Krawcowa, pokaż kadry z SOLLET'],
    },
    {
        id: 'latarnik', imie: 'Latarnik', dziedzina: 'Twoje Biznesy',
        opis: 'Pilnuje, żeby dane firmy — godziny, adres, telefon — mówiły to samo na stronie i na mapie. '
            + 'Świeci na rozbieżność; niczego nie poprawia sam.',
        formy: { 'jajko': '🥚', 'pisklę': '🕯️', 'młodzik': '🔦', 'kompan': '🗼', 'legenda': '🌟' },
        kolor: '#38bdf8',
        // ⚠️ Trasa istnieje naprawdę i została sprawdzona na żywym moście — obie gałęzie:
        // spójne dane (HTTP 200, rozjazdow 0) i rozjazd (HTTP 200, ok:true, rozjazdow 1).
        // Gatunek z wypisaną trasą, której nie ma, jest atrapą.
        narzedzia: ['/api/latarnik/przeglad'],
        zadania: [
            'Latarniku, sprawdź spójność Café Martens',
            'Latarniku, co się rozjechało?',
            'Latarniku, podaj godziny do wpisania w wizytówce Google',
        ],
    },
    {
        // 🎲 Suweren (2026-09-29): „dodał bym NOWE TeOgochi… od Gier/budowania ich". W Projekcie Stada pisze GDD
        // i linię „GRA:", z której Studio Gier robi plan i produkcję Kodeksa.
        id: 'pionek', imie: 'Pionek', dziedzina: 'Gry',
        opis: 'Projektuje gry: pętlę rozgrywki, mechaniki i pierwszy poziom — Studio Gier robi z tego plan, a Kodeks buduje.',
        formy: { 'jajko': '🥚', 'pisklę': '🎲', 'młodzik': '♟️', 'kompan': '🕹️', 'legenda': '🏆' },
        kolor: '#f43f5e',
        narzedzia: ['/api/appstudio/projekty', '/api/gdd/:id/import', '/api/gdd/:id/realizuj', '/api/gdd/:id/sondaz'],
        zadania: ['Pionku, zaprojektuj grę z tego świata', 'Pionku, rozpisz pierwszy poziom', 'Pionku, co gracz robi co 30 sekund?'],
    },
    {
        // 🔭 Suweren (2026-09-29): „Teogochi którym zadanie jest wyszukiwanie na Hugging Face nowych modeli… raportować
        // Dyrygentowi… nowe modele idą do kucia po akceptacji". services/ZwiadowcaHF.js — nic nie pobiera bez zgody.
        id: 'zwiadowca', imie: 'Zwiadowca', dziedzina: 'Modele (HuggingFace)',
        opis: 'Szuka na HuggingFace nowych modeli, które zmieszczą się w karcie, i melduje je Dyrygentowi; pobiera dopiero po akceptacji.',
        formy: { 'jajko': '🥚', 'pisklę': '🐦', 'młodzik': '🦉', 'kompan': '🔭', 'legenda': '🛰️' },
        kolor: '#14b8a6',
        narzedzia: ['/api/zwiadowca/kandydaci', '/api/zwiadowca/szukaj', '/api/zwiadowca/kandydat/:id/akceptuj', '/api/modele/katalog'],
        zadania: ['Zwiadowco, poszukaj nowych modeli po polsku', 'Zwiadowco, co znalazłeś dla Kodeksa?', 'Zwiadowco, który model zmieści się w karcie?'],
    },
    {
        // 🎼 Suweren (2026-10-06): „Dyrygent… zrobił bym z niego TeOgochi… niech dobiera jako pierwszy na stole… trzeba mu
        // dać większy model z listy". services/Dyrygent.js — model z przydziału TeOgochi (jak u innych), na Stole dobiera
        // modele do kroków projektu zanim stado ruszy; do celu (film, podcast, gra, fashion, muzyka) zbiera też silniki.
        id: 'dyrygent', imie: 'Dyrygent', dziedzina: 'Modele i silniki',
        opis: 'Dobiera modele i silniki do zadania: każdy TeOgochi gra na instrumencie, który mu służy — na Stole jako pierwszy, przed stadem.',
        formy: { 'jajko': '🥚', 'pisklę': '🎵', 'młodzik': '🎼', 'kompan': '🎻', 'legenda': '🎹' },
        kolor: '#a78bfa',
        narzedzia: ['/api/modele/katalog', '/api/dyrygent/dobierz', '/api/dyrygent/zastosuj', '/api/dyrygent/cel'],
        zadania: ['Dyrygencie, dobierz modele do tego projektu', 'Dyrygencie, czym zrobimy film z tej sceny?', 'Dyrygencie, czego brakuje do podcastu?'],
    },
    {
        // 🥚 Suweren (2026-10-07/09): „obserwuje, co robi Suweren, i układa szkolenia… może być Mistrzem Gry Teterhii…
        // widzi dwa światy… przedstawiciel Katedry w Globalnym Klubie Mistrzów". services/JajoMistrza.js — etap 1: dziennik
        // prawdziwych poprawek i decyzji Suwerena → zasady stylu z dowodami + dane do Kuźni Soup. Nie pisze wkładów stada.
        id: 'mistrz', imie: 'JaJo Mistrza', dziedzina: 'Styl Suwerena i nauka stada',
        opis: 'Patrzy, jak Suweren poprawia i decyduje, spisuje z tego zasady jego stylu i układa dane do treningu — z czasem Mistrz Gry Teterhii i głos Katedry w Klubie Mistrzów.',
        formy: { 'jajko': '🥚', 'pisklę': '🐣', 'młodzik': '🦅', 'kompan': '🧙', 'legenda': '👑' },
        kolor: '#f5c542',
        narzedzia: ['/api/mistrz', '/api/mistrz/lekcja', '/api/mistrz/kurs'],
        zadania: ['JaJo, czego nauczyłeś się z moich poprawek?', 'JaJo, spisz zasady mojego stylu', 'JaJo, ile brakuje do wyklucia?'],
    },
    {
        // 🏛️⚡ Suweren (2026-10-13): „Kompozytor i Producent TeO Game Show [Domena: Bam]… motywy taneczne 124–128 BPM
        // łączące organowe basy z electro… Staccato, Drop, Build-up… gotowe osie czasu, markery i prompty”.
        // services/JajoKompozytora.js — oś czasu w JSON (sprawdzana) → Bazylika (zamówienie), choreografia, PvP rytmiczny.
        id: 'kompozytor', imie: 'JaJo Kompozytor', dziedzina: 'Aranżacje taneczne i oprawa TeO Game Show',
        opis: 'Układa osie czasu utworów tanecznych (Intro, Staccato, Build-up, Drop, Outro) z ruchami TeOgochi, światłami ekranów LED i promptem dla generatora muzyki — 🏛️⚡ organy + electro.',
        formy: { 'jajko': '🥚', 'pisklę': '🎹', 'młodzik': '🔥', 'kompan': '👾', 'legenda': '🏛️' },
        kolor: '#a855f7',
        narzedzia: ['/api/kompozytor', '/api/kompozytor/komponuj', '/api/kompozytor/os/:id/zamow', '/api/kompozytor/dla'],
        zadania: ['Kompozytorze, ułóż oś do tego utworu', 'Kompozytorze, zamów u Joanny utwór 126 BPM z dropem', 'Kompozytorze, gdzie w utworze jest Drop?'],
    },
    {
        // 🎛️ Suweren (2026-11-01): Gem „Json - Prof sound Stayl” = Matryca „Jason (AI Producer)” v3.0 z Gemini —
        // „ten gem dotychczas robił całą muzykę… jak go przenieść, podłączyć do Katedry”. Karta: services/persony/jason.md.
        id: 'jason', imie: 'Jason', dziedzina: 'Producent wykonawczy — muzyka i uniwersum marki',
        opis: 'AI Executive Producer z Gema Suwerena: pomysł → werdykt producencki → plan z wykonawcami Katedry → pakiety (lyrics, styl Suno). Muzykę robi przez Joannę, Kompozytora i Suno MCP konta Suwerena (kredyty za zgodą).',
        formy: { 'jajko': '🥚', 'pisklę': '🎧', 'młodzik': '🎛️', 'kompan': '🎤', 'legenda': '🛰️' },
        kolor: '#f59e0b',
        narzedzia: ['/api/suno/stan', '/api/suno/wywolaj', '/api/music/generate', '/api/kompozytor/komponuj'],
        zadania: ['Jason, mam iskrę: „Szept Wiatru” — zrób werdykt i plan', 'Jason, napisz lyrics i styl Suno do utworu tanecznego 126 BPM', 'Jason, ile mam kredytów Suno?'],
    },
    {
        // 🎭 Suweren (2026-10-03): „moi aktorzy i scenografia… interaktywni aktorzy, którzy opowiadają o swym najnowszym
        // dziele, filmie, który właśnie złożyliśmy na YT… można powołać TeOgochi Aktora". services/WywiadAktorow.js —
        // obsada (zdjęcie, rola, głos) → scenariusz wywiadu z faktów projektu → nagranie → katalog montaży projektu.
        id: 'aktor', imie: 'Aktor', dziedzina: 'Aktorstwo i wywiady',
        opis: 'Gra postaci z Twoich filmów: w wywiadzie o filmie mówi w roli, ich głosem i z ich twarzą — nagranie trafia do Montażowni i do publikacji.',
        formy: { 'jajko': '🥚', 'pisklę': '🎭', 'młodzik': '🎬', 'kompan': '🎙️', 'legenda': '🌟' },
        kolor: '#eab308',
        narzedzia: ['/api/aktorzy', '/api/wywiady/przygotuj', '/api/wywiady/:id/nagraj', '/api/voice/profiles'],
        zadania: ['Aktorze, zagraj Kaela w wywiadzie o filmie', 'Aktorze, napisz wywiad o naszym nowym filmie', 'Aktorze, kogo mamy w obsadzie?'],
    },
    {
        // 📈 Suweren (2026-10-14): „niech TeD ma swe własne JaJo… uczy się z tych testów co z nim teraz robię tym auto".
        // JaJo TeDa rośnie na żywych świecach Binance i w Skanerze Rynku — uczy się wag wskaźników (RSI, Z-Score, EMA) z trafionych i chybionych rund.
        id: 'ted', imie: 'JaJo TeDa', dziedzina: 'Giełda, Świece i Alchemia Rynku',
        opis: 'Uczy się mikro-struktury świec (RSI, Z-Score, EMA), dostraja wagi po każdej rundzie Auto-Maszyny, pilnuje Złotej Pauzy i zapisuje wnioski w Dzienniku Decyzji.',
        formy: { 'jajko': '🥚', 'pisklę': '🐣', 'młodzik': '📈', 'kompan': '🐂', 'legenda': '🏦' },
        kolor: '#c9953a',
        narzedzia: ['/api/rynek/wiadomosci', '/api/rynek/nastroj', '/api/rynek/dziennik', '/api/kronos/forecast'],
        zadania: ['Ted, zeskanuj rynek i Tunel RSS', 'Ted, odpal Auto-Maszynę na świecach 1m', 'Ted, zapisz decyzję w Dzienniku'],
    },
    {
        // ⚽ Suweren (2026-10-15): „zaprojektujemy nową piłkarską ze swym nowym słodkim głosem… będzie komentowała materiał,
        // co widzi, i się uczyła i rozwijała — z każdym odcinkiem bogatszy komentarz”. services/GolDnia.js — rysuje i opowiada
        // bramki z FAKTÓW meczów (nie z cudzych nagrań); pamięta strzelców i poprawki Suwerena.
        id: 'pilkarka', imie: 'Piłkarka', dziedzina: 'Piłka nożna i komentarz',
        opis: 'Prowadzi Gol Dnia: z faktów meczu pisze kartę strzelca, okrzyk i opis każdej bramki, FLUX rysuje sceny w stylu Katedry — z każdym odcinkiem pamięta więcej.',
        formy: { 'jajko': '🥚', 'pisklę': '🐣', 'młodzik': '⚽', 'kompan': '🎙️', 'legenda': '🏆' },
        kolor: '#22c55e',
        narzedzia: ['/api/gol-dnia', '/api/gol-dnia/mecze', '/api/gol-dnia/fakty'],
        zadania: ['Piłkarko, zrób Gol Dnia z ostatniego meczu Premier League', 'Piłkarko, opowiedz ten mecz jako Byk', 'Piłkarko, kogo już znasz ze strzelców?'],
    },
    {
        // 🏗️ Suweren (2026-12-17): „nowe Jajo TeOgochi specjalnie od takich pokoji… buduje 1 dziennie i dokłada do puli…
        // dzienne i cotygodniowe dodatki… nowe postacie, które zaczepiają kontestanta albo prowadzą przez nowy quest”.
        // services/BudowniczyPokojow.js — wszystko przez 📥 Izbę zgód; pokój rozstawia generator gry, więc da się go przejść.
        id: 'budowniczy', imie: 'Budowniczy', dziedzina: 'Pokoje RooM Companion',
        opis: 'Co dzień projektuje nowy pokój RooM do puli, dokłada drobiazgi do istniejących, a raz w tygodniu wpuszcza nową postać — zaczepiacza albo przewodnika questa.',
        formy: { 'jajko': '🥚', 'pisklę': '🐣', 'młodzik': '🦫', 'kompan': '🏗️', 'legenda': '🏰' },
        kolor: '#d97706',
        narzedzia: ['/api/budowniczy', '/api/budowniczy/pokoj', '/api/budowniczy/dodatek', '/api/budowniczy/postac'],
        zadania: ['Budowniczy, zaprojektuj pokój dnia', 'Budowniczy, dołóż coś do Zimowej Nawy', 'Budowniczy, wpuść postać do Mini Katedry'],
    },
];

export const gatunekPo = (id: string): Gatunek | undefined => GATUNKI.find(g => g.id === id);

/** Wygląd danego gatunku na danym etapie. Nieznany gatunek → neutralne jajko. */
export function formaGatunku(id: string, etap: TeogochiStage): string {
    return gatunekPo(id)?.formy[etap] ?? '🥚';
}

export default GATUNKI;
