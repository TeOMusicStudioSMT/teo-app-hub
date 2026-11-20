/**
 * 🎛️ JasonKampania — panel kampanii Jasona w Hubie (duży Stół Narad, Stół Mobilny).
 * Most robi wszystko kodem (services/JasonOrchestrator.js): Suno audio-create → okładka Palety → pakiet do odsłuchu.
 * NIC nie jest pobierane samo (limit pobrań komercyjnych Suno) — tu Suweren odsłuchuje wersje w Suno i pobiera JEDNĄ.
 * To samo ✓ jest w Izbie Akceptacji w StoL (źródło `jason`).
 * Po pobraniu: „🚀 Przygotuj i wyślij na Spotify” = paczka wydawnicza na dysku (master.wav, okładka 3000×3000, tekst, metadane)
 * + karta z otwarciem folderu i panelu dystrybutora. Katedra niczego do Spotify nie wysyła — wgrywa Suweren u dystrybutora.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { otworzApke } from '../../lib/pierscien';

type Klip = { id: string; status: string; plik?: string | null; sekundy?: number | null; odsluch?: string | null; bladPobrania?: string };
type Kampania = {
    id: string; album: string; stan: string; blad?: string; uwagi?: string[];
    stacja: { nr: number; tytul: string }; klipy: Klip[]; glos?: { nazwa?: string } | null;
    okladka?: { plik?: string; blad?: string; rysuje?: boolean; wersja?: number } | null; etapy?: Record<string, { stan: string }>; wybrana?: { wersja: number; plik: string };
    teoStory?: { serial?: string; url?: string | null } | null;
    wypozyczalnia?: { id: string; tier: string; cenaEur: number; aktow?: number; wystawiona?: boolean } | null;
    partytura?: { plik: string; sekundy?: number | null; bajtow?: number; wersja?: number } | null;
    ksiega?: { id: string; stron: number; wystawiona?: boolean } | null;
    manuskrypt?: { plik: string; aktow?: number; bajtow?: number; wersja?: number } | null;
    canvas?: { plik: string; wariant?: string | null; od?: number | null; sekundy?: number; bajtow?: number; wersja?: number } | null;
    opodysk?: { stan: string; etap?: string; blad?: string; plik?: string; sekundy?: number; bajtow?: number; ujec?: number; wersja?: number; napisy?: boolean; brakowaloKlatek?: number; montaz?: string | null; uwagi?: string[]; postep?: { zrobione: number; razem: number } } | null;
    spotify?: { folder: string; pliki: string[]; uwagi: string[]; okladka?: { plik: string } | null; master: { hz: number; bity: number; kanaly: number; zrodlo: string; sekundy: number; bajtow: number } } | null;
    zBoxu?: { box: string; nazwaBoxu?: string; nr: number; odcisk: string } | null;
};
// 📻 Box Muzyki jako album Jasona (`/api/jason/boxy`): ile utworów ma na dysku i ile z nich jest już stacją z paczką.
type BoxJasona = { id: string; nazwa: string; artysci?: string | null; utworow: number; album: string; stacji: number; zPaczka: number; zTekstem?: number; playlista?: string | null };
type KadrSceny = { plik?: string; stan?: string; blad?: string; wersja?: number };
type Scena = { nr: number; sekcja: string; zrodlo?: string | null; od: number; do: number; kto: string[]; plan?: string; energia?: string; instrumental?: boolean; wersy: string[]; opis: string; obraz: string; prompt169: string; prompt916: string; kadry?: Record<string, KadrSceny> };
type Storyboard = { sceny: Scena[]; bpm?: number | null; sekundy?: number | null };
type Stacja = { nr: number; tytul: string; artysci?: string[]; glos?: string | null };
const czas = (s?: number | null) => (s && s > 0 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '?:??');

export const JasonKampania: React.FC<{ bridgeUrl?: string; kompakt?: boolean; skad?: string }> = ({ bridgeUrl = 'http://127.0.0.1:3001', kompakt = false, skad = 'stol-narad' }) => {
    const [k, setK] = useState<Kampania | null>(null);
    const [info, setInfo] = useState('');
    const [trwa, setTrwa] = useState(false);
    const [glos, setGlos] = useState('');
    const [glosy, setGlosy] = useState<{ id: string; name: string }[]>([]);
    const [dystrybutor, setDystrybutor] = useState<string | null>(null);
    const [nr, setNr] = useState(1);
    const [stacje, setStacje] = useState<Stacja[]>([]);
    const [kampanie, setKampanie] = useState<Kampania[]>([]);
    // 📻 album: '' = „Zero Gravity Heart” z Suno, inaczej id Boxu Muzyki wciągniętego jako album
    const [boxy, setBoxy] = useState<BoxJasona[]>([]);
    const [album, setAlbum] = useState('');
    const [playlista, setPlaylista] = useState('');   // 📝 adres playlisty Suno z tym albumem
    const [nowa, setNowa] = useState(false);
    const [sb, setSb] = useState<Storyboard | null>(null);
    const [napisyOpowiesci, setNapisyOpowiesci] = useState(true);
    const [tierWydania, setTierWydania] = useState('');   // '' = domyślnie: Stacja 1 za darmo, reszta 48 h
    const [cenaWydania, setCenaWydania] = useState('2.99');
    const PUSTA = { tytul: '', glos: '', artysci: '', styl: '', tekst: '' };
    const [f, setF] = useState(PUSTA);
    const [adres, setAdres] = useState('');

    const api = useCallback(async (sciezka: string, cialo?: unknown) => {
        const r = await fetch(`${bridgeUrl}${sciezka}`, cialo === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cialo) });
        const d = await r.json().catch(() => null);
        if (!d) throw new Error(`Most odpowiedział HTTP ${r.status}.`);
        return d;
    }, [bridgeUrl]);

    // start: ostatnia otwarta kampania (pracuje / czeka na wybór wersji / stanęła) + persony głosowe konta Suno
    useEffect(() => {
        let zywy = true;
        api('/api/jason/kampanie').then((d) => { const o = (d.kampanie ?? []).find((x: Kampania) => x.stan !== 'odrzucona' && !x.zBoxu); if (!zywy) return; setStacje(d.stacje ?? []); setKampanie(d.kampanie ?? []); if (o) { setK(o); setNr(o.stacja.nr); } }).catch(() => {});
        api('/api/jason/boxy').then((d) => { if (zywy && d.success) setBoxy(d.boxy ?? []); }).catch(() => {});   // starszy most Boxów nie zna — zostaje sam album Suno
        api('/api/jason/ustawienia').then((d) => { if (zywy && d.success) setDystrybutor(d.ustawienia?.dystrybutor ?? null); }).catch(() => {});
        api('/api/jason/glosy').then((d) => { if (zywy && d.success) setGlosy(d.glosy ?? []); }).catch(() => {});
        return () => { zywy = false; };
    }, [api]);

    // podgląd pracy co 10 s, dopóki Jason pracuje
    useEffect(() => {
        const kreci = k?.opodysk?.stan === 'klatki' || k?.opodysk?.stan === 'montaz';
        if (k?.stan !== 'robi' && !k?.okladka?.rysuje && !kreci) return;
        const t = setInterval(() => { api(`/api/jason/kampanie/${k.id}`).then((d) => { if (d.kampania) setK(d.kampania); }).catch(() => {}); }, 10000);
        return () => clearInterval(t);
    }, [k?.id, k?.stan, k?.okladka?.rysuje, k?.opodysk?.stan, api]);

    // 🎬 storyboard teledysku: wczytaj, gdy kampania go ma; odświeżaj, dopóki Paleta rysuje klatki
    useEffect(() => {
        setSb(null);
        if (!k?.id || !k.teoStory) return;
        let zywy = true;
        api(`/api/jason/kampanie/${k.id}/storyboard`).then((d) => { if (zywy && d.success) setSb(d.storyboard); }).catch(() => {});
        return () => { zywy = false; };
    }, [k?.id, !!k?.teoStory, api]);
    const rysujeKlatki = !!sb?.sceny.some((sc) => Object.values(sc.kadry ?? {}).some((x) => x.stan === 'rysuje'));
    useEffect(() => {
        if (!rysujeKlatki || !k?.id) return;
        const t = setInterval(() => { api(`/api/jason/kampanie/${k.id}/storyboard`).then((d) => { if (d.success) setSb(d.storyboard); }).catch(() => {}); }, 8000);
        return () => clearInterval(t);
    }, [rysujeKlatki, k?.id, api]);
    const otworzStory = (url?: string | null) => { if (url) otworzApke({ id: 'story', tytul: 'TeO Story Studio', url: `${bridgeUrl}${url}` }); };
    const projektujTeledysk = async () => {
        setTrwa(true); setInfo('Układam storyboard 0.00G i zakładam projekt w TeO Story…');
        try {
            const d = await api(`/api/jason/kampanie/${k!.id}/teo-story`, {});
            if (d.success) { setK(d.kampania); setSb(d.storyboard); setInfo((d.uwagi ?? []).join(' ')); otworzStory(`/apps/story/?teatr=${d.kampania.id}`); }
            else setInfo(`⚠ ${d.message}`);
        } catch (e: any) { setInfo(`⚠ ${e?.message || e}`); }
        setTrwa(false);
    };
    // 🎞️ Opodysk: brakujące klatki 16:9 dorysowuje Paleta, potem ffmpeg składa film na długość utworu
    const krecenie = k?.opodysk?.stan === 'klatki' || k?.opodysk?.stan === 'montaz';
    const nakrecOpodysk = () => {
        const brak = sb ? sb.sceny.filter((sc) => !sc.kadry?.['16:9']?.plik).length : 0;
        if (!window.confirm(brak
            ? `Nakręcić Opodysk?\n\n${brak} z ${sb?.sceny.length} ujęć nie ma jeszcze klatki 16:9 — Paleta (FLUX) najpierw je dorysuje (około minuty na klatkę, karta zajęta), potem ffmpeg złoży film (2–4 minuty).`
            : 'Nakręcić Opodysk?\n\nWszystkie klatki są — ffmpeg złoży film na długość utworu (2–4 minuty, bez karty graficznej).')) return;
        void wykonaj(`/api/jason/kampanie/${k!.id}/opodysk`, { napisy: napisyOpowiesci }, 'Jason bierze się za Opodysk…');
    };
    // 📚 spektakl do Wypożyczalni teostory.studio — publikacja wystawia pozycję PUBLICZNIE (gdy tunel Katedry działa)
    // 📖 Żywa Księga + Manuskrypt PDF z utworu: księga (niewystawiona, na liście Żywych Wpisów) i manuskrypt_000g.pdf w paczce stacji
    const zlozKsiege = () => {
        if (!window.confirm(`Złożyć Żywą Księgę i Manuskrypt PDF z „${k!.stacja.tytul}”?\n\nKsięga trafi do Wypożyczalni jako NIEWYSTAWIONA (widać ją w Dzienniku Żywych Wpisów w TeO Story), a manuskrypt_000g.pdf do paczki stacji. PDF składa Chrome mostu — kilkanaście sekund.`)) return;
        void wykonaj(`/api/jason/kampanie/${k!.id}/ksiega`, {}, 'Jason składa Żywą Księgę i manuskrypt PDF…');
    };
    const wystawSpektakl = () => {
        const tier = tierWydania || (k!.stacja.nr === 1 ? 'demo' : 'rental_48h');
        if (!window.confirm(tier === 'demo'
            ? `Wystawić „${k!.stacja.tytul}” w teostory.studio ZA DARMO?\n\nSpektakl (klatki, wersy i cały utwór w ${sb?.sceny.length} aktach) będzie publicznie dostępny dla każdego gościa portalu.`
            : `Wystawić „${k!.stacja.tytul}” w teostory.studio do wypożyczenia za ${cenaWydania} € / 48 h?\n\nPozycja pojawi się publicznie w katalogu portalu; treść dostaje gość po opłaceniu (Stripe).`)) return;
        void wykonaj(`/api/jason/kampanie/${k!.id}/wypozyczalnia`, { tier, cenaEur: Number(cenaWydania) }, 'Tnę utwór na akty i wydaję spektakl do Wypożyczalni…');
    };
    const pokazOpodysk = async () => {
        try { const d = await api(`/api/jason/kampanie/${k!.id}/opodysk/pokaz`, {}); setInfo(d.success ? '' : `⚠ ${d.message}`); } catch (e: any) { setInfo(`⚠ ${e?.message || e}`); }
    };
    const ulozOdNowa = async () => {
        if (!window.confirm('Ułożyć storyboard od nowa?\n\nUjęcia zostaną policzone ponownie z tekstu, a karty ujęć na Tablicy TeO Story wymienione na nowe. Narysowane klatki zostają w paczce, ale storyboard przestaje je pokazywać.')) return;
        setTrwa(true); setInfo('Układam opowieść od nowa…');
        try { const d = await api(`/api/jason/kampanie/${k!.id}/teo-story`, { odNowa: true }); if (d.success) { setK(d.kampania); setSb(d.storyboard); setInfo((d.uwagi ?? []).join(' ')); } else setInfo(`⚠ ${d.message}`); }
        catch (e: any) { setInfo(`⚠ ${e?.message || e}`); }
        setTrwa(false);
    };
    const klatka = async (scena: number | 'wszystkie', format: '16:9' | '9:16') => {
        if (!window.confirm(scena === 'wszystkie'
            ? `Narysować klatki wszystkich ${sb?.sceny.length ?? ''} ujęć w formacie ${format}?\n\nPaleta (FLUX) zajmie kartę na kilkanaście minut (około minuty na klatkę).`
            : `Narysować klatkę sceny ${scena} w formacie ${format}?\n\nPaleta (FLUX) zajmie kartę na około minutę.`)) return;
        try { const d = await api(`/api/jason/kampanie/${k!.id}/storyboard/kadr`, { scena, format }); if (d.success) { setSb(d.storyboard); setInfo(''); } else setInfo(`⚠ ${d.message}`); }
        catch (e: any) { setInfo(`⚠ ${e?.message || e}`); }
    };

    const wykonaj = async (sciezka: string, cialo: unknown, poCzym: string) => {
        setTrwa(true); setInfo(poCzym);
        try {
            const d = await api(sciezka, cialo);
            if (d.kampania) setK(d.kampania);
            setInfo(d.success ? (d.uwagi ?? []).join(' ') : `⚠ ${d.message}`);
        } catch (e: any) { setInfo(`⚠ ${e?.message || e}`); }
        setTrwa(false);
    };
    const zlec = () => wykonaj('/api/jason/wykonaj-kampanie', { stacja: nr, skad, ...(glos ? { glos } : {}) }, 'Zlecam Jasonowi…');
    const pobierz = (nr: number, c: Klip) => {
        if (!window.confirm(`Pobrać wersję ${nr} (${czas(c.sekundy)})?\n\nTo zużyje 1 z miesięcznych pobrań Suno z prawami komercyjnymi. Druga wersja zostaje w Suno.`)) return;
        void wykonaj(`/api/jason/kampanie/${k!.id}/pobierz`, { wersja: nr }, `Pobieram wersję ${nr}…`);
    };

    const zapiszDystrybutora = async () => {
        try {
            const r = await fetch(`${bridgeUrl}/api/jason/ustawienia`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dystrybutor: adres }) });
            const d = await r.json();
            if (d.success) { setDystrybutor(d.ustawienia?.dystrybutor ?? null); setAdres(''); setInfo(''); } else setInfo(`⚠ ${d.message}`);
        } catch (e: any) { setInfo(`⚠ ${e?.message || e}`); }
    };
    const otworzFolder = async () => {
        try { const d = await api(`/api/jason/kampanie/${k!.id}/otworz-folder`, {}); setInfo(d.success ? '' : `⚠ ${d.message}`); } catch (e: any) { setInfo(`⚠ ${e?.message || e}`); }
    };
    const distrokid = /^https:\/\/([a-z0-9-]+\.)*distrokid\.com\//i.test(dystrybutor ?? '');
    const [skopiowano, setSkopiowano] = useState('');
    const kopiuj = async (tekst: string, co: string) => {
        try { await navigator.clipboard.writeText(tekst); setSkopiowano(co); setTimeout(() => setSkopiowano(''), 2500); }
        catch { setInfo('⚠ Przeglądarka nie pozwoliła skopiować do schowka.'); }
    };
    const kopiujTekst = async () => {
        try { const d = await api(`/api/jason/kampanie/${k!.id}/tekst`); if (d.success) await kopiuj(d.tekst, 'czysty tekst'); else setInfo(`⚠ ${d.message}`); }
        catch (e: any) { setInfo(`⚠ ${e?.message || e}`); }
    };
    const mb = (b: number) => `${(b / 1048576).toFixed(1)} MB`;

    // 🎚️ zmiana stacji: pokaż jej ostatnią nieodrzuconą kampanię TEGO albumu (albo pusty panel gotowy do zlecenia).
    // Numer stacji powtarza się między albumami (Stacja 1 jest i w „Zero Gravity Heart”, i w każdym Boxie), więc
    // szukamy po numerze ORAZ albumie — inaczej wybór Stacji 1 Boxu pokazywałby kampanię Suno.
    const zAlbumu = (x: Kampania, idBoxu: string) => (idBoxu ? x.zBoxu?.box === idBoxu : !x.zBoxu);
    const wybierzStacje = (n: number, idBoxu = album) => {
        setNr(n); setGlos(''); setInfo(''); setK(null);
        api('/api/jason/kampanie').then((d) => {
            setKampanie(d.kampanie ?? []);
            setK((d.kampanie ?? []).find((x: Kampania) => x.stan !== 'odrzucona' && x.stacja.nr === n && zAlbumu(x, idBoxu)) ?? null);
        }).catch(() => {});
    };
    const boxAkt = boxy.find((b) => b.id === album) ?? null;
    /** Stacje bieżącego albumu: Box pokazuje to, co naprawdę wciągnięte (nie listę plików z dysku). */
    const stacjeAlbumu: Stacja[] = boxAkt
        ? kampanie.filter((x) => x.stan !== 'odrzucona' && x.zBoxu?.box === boxAkt.id).map((x) => ({ nr: x.stacja.nr, tytul: x.stacja.tytul })).sort((a, b) => a.nr - b.nr)
        : stacje;
    const wybierzAlbum = (id: string) => {
        setAlbum(id); setGlos(''); setInfo(''); setK(null);
        setPlaylista(boxy.find((b) => b.id === id)?.playlista ?? '');
        api('/api/jason/kampanie').then((d) => {
            const l: Kampania[] = d.kampanie ?? [];
            setKampanie(l); setStacje(d.stacje ?? []);
            const moje = l.filter((x) => x.stan !== 'odrzucona' && zAlbumu(x, id)).sort((a, b) => a.stacja.nr - b.stacja.nr);
            if (moje[0]) { setK(moje[0]); setNr(moje[0].stacja.nr); } else setNr(1);
        }).catch(() => {});
    };
    /**
     * 📻➡️🎛️ „Wciągnij Box jako album”: każdy utwór Boxu dostaje stację „przyjętą” z paczką wydawniczą
     * (master.wav przepisany z oryginału, original.mp3 z rendycji Boxu, okładka z katalogu Boxu).
     * Dopiero wtedy widzi go Teatr Opodysku i partytura 0.00G 16:9. Nie wydaje kredytów Suno ani kroków FLUX.
     */
    const wciagnijBox = async (b: BoxJasona) => {
        const brak = Math.max(0, b.utworow - b.stacji);
        if (!window.confirm(`Wciągnąć Box „${b.nazwa}” jako album Jasona?\n\n${brak ? `${brak} z ${b.utworow} utworów dostanie stację z paczką wydawniczą.` : `Wszystkie ${b.utworow} utworów już są stacjami — przebiegnę tylko po brakujących.`}\n\nNie kosztuje nic: ffmpeg przepisuje master.wav z plików Boxu, bez kredytów Suno i bez karty graficznej. Przy 10–14 utworach to kilka minut.`)) return;
        setTrwa(true); setInfo(`Wciągam Box „${b.nazwa}” jako album…`);
        try {
            const d = await api(`/api/jason/boxy/${encodeURIComponent(b.id)}/import`, {});
            if (!d.success) { setInfo(`⚠ ${d.message}`); setTrwa(false); return; }
            const zr = d.zrobione ?? [], pom = d.pominiete ?? [];
            setInfo([`✓ ${b.nazwa}: ${zr.length} ${zr.length === 1 ? 'stacja' : 'stacji'}`, pom.length ? `${pom.length} już było` : '', ...(d.bledy ?? []), ...(d.uwagi ?? [])].filter(Boolean).join(' · '));
            const sp = await api('/api/jason/boxy').catch(() => null);
            if (sp?.success) setBoxy(sp.boxy ?? []);
            wybierzAlbum(b.id);
        } catch (e: any) { setInfo(`⚠ ${e?.message || e}`); }
        setTrwa(false);
    };
    /**
     * 📝 „Pobierz teksty z Suno”: utwór z Boxu to plik na dysku — tekstu Katedra nie zna, więc storyboard
     * wychodził z jednego ujęcia i Opodysk nie miał z czego opowiadać. Tekst, styl i okładkę bierzemy z konta
     * Suno narzędziami, które NIE wydają kredytów i niczego nie pobierają (żadnego audio-download).
     */
    const tekstyZSuno = async (b: BoxJasona) => {
        const adres = playlista.trim();
        if (!adres) { setInfo('⚠ Wklej adres playlisty Suno z tym albumem (https://suno.com/playlist/…).'); return; }
        setTrwa(true); setInfo(`Czytam playlistę Suno i dopasowuję utwory do stacji „${b.nazwa}”…`);
        try {
            const komplet = (b.zTekstem ?? 0) >= b.stacji && b.stacji > 0;
            const d = await api(`/api/jason/boxy/${encodeURIComponent(b.id)}/teksty`, { playlista: adres, nadpisz: komplet });
            if (!d.success) { setInfo(`⚠ ${d.message}`); setTrwa(false); return; }
            const zr = d.zrobione ?? [], zTekstem = zr.filter((x: { tekst: boolean }) => x.tekst).length;
            setInfo([`✓ ${b.nazwa}: ${zTekstem}/${zr.length} stacji z tekstem`, (d.bez ?? []).length ? `${d.bez.length} bez dopasowania` : '', ...(d.bledy ?? []), ...(d.uwagi ?? [])].filter(Boolean).join(' · '));
            const sp = await api('/api/jason/boxy').catch(() => null);
            if (sp?.success) setBoxy(sp.boxy ?? []);
            wybierzAlbum(b.id);
        } catch (e: any) { setInfo(`⚠ ${e?.message || e}`); }
        setTrwa(false);
    };
    const stacja = stacjeAlbumu.find((x) => x.nr === nr);
    // ➕ nowa stacja: wpis na liście w moście (_OtakOs_Wymiar/jason/stacje.json) — nic nie kosztuje, utworu jeszcze nie tworzy
    const zapiszStacje = async () => {
        setTrwa(true);
        try {
            const d = await api('/api/jason/stacje', { tytul: f.tytul, glos: f.glos || 'brak', artysci: f.artysci, styl: f.styl, tekst: f.tekst });
            if (d.success) { setStacje(d.stacje ?? []); setNowa(false); setF(PUSTA); wybierzStacje(d.stacja.nr); setInfo(`✓ Dodano Stację ${d.stacja.nr}: ${d.stacja.tytul}. „WYKONAJ KAMPANIĘ” stworzy utwór.`); }
            else setInfo(`⚠ ${d.message}`);
        } catch (e: any) { setInfo(`⚠ ${e?.message || e}`); }
        setTrwa(false);
    };
    const przerysuj = () => {
        if (!window.confirm('Narysować okładkę od nowa?\n\nPaleta (FLUX) zajmie kartę na około minutę. Poprzednia okładka zostaje, dopóki nowa nie wyjdzie; paczka Spotify dostanie nową od razu.')) return;
        void wykonaj(`/api/jason/kampanie/${k!.id}/przerysuj-okladke`, {}, 'Zlecam Palecie nową okładkę…');
    };

    const pracuje = k?.stan === 'robi';
    const opis = !k ? '' : pracuje ? `Jason pracuje: ${Object.entries(k.etapy ?? {}).map(([n, e]) => `${n} ${e.stan}`).join(' → ') || 'start'}…`
        : k.stan === 'blad' ? `⚠ ${k.blad}`
        : k.stan === 'do_akceptacji' ? 'Gotowe do odsłuchu. Nic nie pobrano — odsłuchaj w Suno i pobierz jedną wersję:'
        : k.stan === 'przyjeta' ? `✓ Wersja ${k.wybrana?.wersja} pobrana: _OtakOs_Muzyka/${k.wybrana?.plik}${k.spotify ? ' · paczka Spotify gotowa' : ''}`
        : `Kampania ${k.stan}.`;

    return (
        <div className={`rounded-xl border border-violet-500/40 bg-violet-950/30 font-mono text-violet-200 ${kompakt ? 'mt-2 p-2 text-[11px]' : 'mt-3 px-4 py-2.5 text-xs'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex flex-wrap items-center gap-2">🎛️ Jason ·
                    {/* 📻 Album: „Zero Gravity Heart” z Suno albo Box Muzyki wciągnięty jako album (Suweren 2026-11-20) */}
                    {boxy.length > 0
                        ? <select value={album} onChange={(e) => wybierzAlbum(e.target.value)} disabled={trwa || pracuje} title="Album: utwory z Suno albo Box Muzyki wciągnięty jako album" className="rounded-lg border border-violet-500/40 bg-slate-950 px-2 py-1 font-bold text-violet-100">
                            <option value="">🎛️ Zero Gravity Heart (0.00G Sessions)</option>
                            {boxy.map((b) => <option key={b.id} value={b.id}>📻 {b.nazwa} ({b.stacji}/{b.utworow})</option>)}
                        </select>
                        : <span>„Zero Gravity Heart (0.00G Sessions)”</span>} ·
                    {stacjeAlbumu.length > 1
                        ? <select value={nr} onChange={(e) => wybierzStacje(Number(e.target.value))} disabled={trwa || pracuje} className="rounded-lg border border-violet-500/40 bg-slate-950 px-2 py-1 text-violet-100">
                            {stacjeAlbumu.map((x) => <option key={x.nr} value={x.nr}>Stacja {x.nr}: {x.tytul}</option>)}
                        </select>
                        : <span>{stacjeAlbumu.length === 1 || !boxAkt ? `Stacja ${nr}: ${stacja?.tytul ?? k?.stacja.tytul ?? 'Velvet Booth for Two (82 BPM Intro)'}` : 'Box jeszcze bez stacji'}</span>}
                    {!boxAkt && <button onClick={() => setNowa((x) => !x)} disabled={trwa || pracuje} title="Dopisz kolejny utwór albumu bez edycji kodu" className="rounded-lg border border-violet-400/50 px-2 py-1 text-violet-100 hover:bg-violet-800/40 disabled:opacity-50">{nowa ? '✕ zwiń' : '+ Nowa stacja'}</button>}
                </span>
                <div className="flex shrink-0 items-center gap-2">
                    {boxAkt
                        // 📻 Box: utwory są już na dysku, więc nie ma czego zlecać Suno — wciągamy je jako stacje z paczką
                        ? <>
                            <span className="text-violet-300/70">{boxAkt.zPaczka}/{boxAkt.utworow} z paczką wydawniczą</span>
                            <button onClick={() => void wciagnijBox(boxAkt)} disabled={trwa || pracuje}
                                title="Każdy utwór Boxu dostaje stację „przyjętą” z paczką wydawniczą (master.wav z oryginału, original.mp3, okładka z katalogu Boxu). Bez kredytów Suno — pracuje ffmpeg na plikach z dysku."
                                className="rounded-lg bg-violet-600 px-3 py-1.5 font-bold tracking-wider text-white hover:bg-violet-500 disabled:opacity-50">
                                {boxAkt.stacji >= boxAkt.utworow ? '↻ UZUPEŁNIJ STACJE' : '📻 WCIĄGNIJ BOX JAKO ALBUM'}
                            </button>
                        </>
                        : <>
                            <select value={glos} onChange={(e) => setGlos(e.target.value)} disabled={trwa || pracuje}
                                title="Persona głosowa z My Voices w Suno. Suno przyjmuje JEDEN głos na utwór — w duecie zaśpiewa on obie partie."
                                className="rounded-lg border border-violet-500/40 bg-slate-950 px-2 py-1.5 text-violet-100">
                                <option value="">{stacja?.glos ? `🎤 ${stacja.glos} (persona stacji)` : (stacja?.artysci?.length ?? 2) > 1 ? '🎤 duet bez persony' : '🎤 głos artysty stacji'}</option>
                                {glosy.map((g) => <option key={g.id} value={g.id}>🎤 {g.name}</option>)}
                            </select>
                            <button onClick={zlec} disabled={trwa || pracuje}
                                title="Suno audio-create (2 wersje z kredytów konta) → okładka Palety → odsłuch. Pobrania nie będzie, dopóki nie wybierzesz wersji."
                                className="rounded-lg bg-violet-600 px-3 py-1.5 font-bold tracking-wider text-white hover:bg-violet-500 disabled:opacity-50">
                                {pracuje ? 'JASON PRACUJE…' : 'WYKONAJ KAMPANIĘ'}
                            </button>
                        </>}
                </div>
            </div>
            {/* 📝 Box: teksty z konta Suno — bez nich storyboard ma jedno ujęcie, a Opodysk czarne tło */}
            {boxAkt && (
                <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-violet-500/30 bg-slate-950/40 p-2">
                    <span className="text-violet-300/80">📝 Teksty z Suno: <b className="text-violet-100">{boxAkt.zTekstem ?? 0}/{boxAkt.stacji}</b></span>
                    <input value={playlista} onChange={(e) => setPlaylista(e.target.value)} disabled={trwa || pracuje}
                        placeholder="https://suno.com/playlist/… (playlista z tym albumem)"
                        className="min-w-[16rem] flex-1 rounded border border-violet-500/40 bg-slate-950 px-2 py-1 text-violet-100" />
                    <button onClick={() => void tekstyZSuno(boxAkt)} disabled={trwa || pracuje || !playlista.trim()}
                        title="Czyta playlistę i klipy z konta Suno (bez kredytów, bez pobierania dźwięku): tekst, styl i okładkę dopasowuje do stacji po DŁUGOŚCI utworu, tytuł jest rozjemcą."
                        className="rounded-lg border border-violet-400/50 px-2.5 py-1 font-bold text-violet-100 hover:bg-violet-800/40 disabled:opacity-50">
                        {boxAkt.zTekstem === boxAkt.stacji && boxAkt.stacji > 0 ? '↻ Odśwież teksty' : '📝 Pobierz teksty z Suno'}
                    </button>
                    <span className="w-full text-[10px] text-violet-300/60">Bez tekstu storyboard ma jedno ujęcie — Opodysk nie ma z czego opowiadać. Kredytów Suno to nie rusza.</span>
                </div>
            )}
            {nowa && (
                <div className="mt-2 flex flex-col gap-1.5 rounded-lg border border-violet-500/30 bg-slate-950/40 p-2">
                    <div className="flex flex-wrap gap-1.5">
                        <input value={f.tytul} onChange={(e) => setF({ ...f, tytul: e.target.value })} placeholder="Tytuł utworu" className="min-w-[12rem] flex-[2] rounded border border-violet-500/40 bg-slate-950 px-2 py-1 text-violet-100" />
                        <select value={f.glos} onChange={(e) => setF({ ...f, glos: e.target.value })} title="Persona z My Voices w Suno — jeden głos na utwór" className="min-w-[9rem] flex-1 rounded border border-violet-500/40 bg-slate-950 px-2 py-1 text-violet-100">
                            <option value="">🎤 bez persony</option>
                            {glosy.map((g) => <option key={g.id} value={g.name}>🎤 {g.name}</option>)}
                        </select>
                        <input value={f.artysci} onChange={(e) => setF({ ...f, artysci: e.target.value })} placeholder={f.glos ? 'Artyści (puste = z persony)' : 'Artyści, po przecinku'} className="min-w-[9rem] flex-1 rounded border border-violet-500/40 bg-slate-950 px-2 py-1 text-violet-100" />
                    </div>
                    <input value={f.styl} onChange={(e) => setF({ ...f, styl: e.target.value })} placeholder="Styl / tagi Suno, np. sensual neo-soul, 82 bpm, warm Rhodes…" className="w-full rounded border border-violet-500/40 bg-slate-950 px-2 py-1 text-violet-100" />
                    <textarea value={f.tekst} onChange={(e) => setF({ ...f, tekst: e.target.value })} rows={6} placeholder={'Tekst utworu z tagami sekcji:\n[Verse 1]\n…\n[Chorus]\n…'} className="w-full resize-y rounded border border-violet-500/40 bg-slate-950 px-2 py-1 text-violet-100" />
                    <div className="flex flex-wrap items-center gap-2">
                        <button onClick={zapiszStacje} disabled={trwa || !f.tytul.trim() || !f.tekst.trim() || (!f.glos && !f.artysci.trim())} className="rounded bg-violet-600 px-3 py-1 font-bold text-white hover:bg-violet-500 disabled:opacity-50">💾 Zapisz stację</button>
                        <span className="text-violet-300/70">Zapis niczego nie kosztuje — utwór powstaje dopiero po „WYKONAJ KAMPANIĘ”.</span>
                    </div>
                </div>
            )}
            {(info || opis) && <div className="mt-1.5 text-violet-300/90">{info || opis}{k?.glos?.nazwa ? ` · głos: ${k.glos.nazwa}` : ''}</div>}
            {k && k.stan === 'do_akceptacji' && (
                <div className="mt-2 flex flex-col gap-1.5">
                    {k.klipy.map((c, i) => c.status !== 'complete' ? null : (
                        <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-950/50 px-2 py-1.5">
                            <span className="font-bold text-violet-100">Wersja {i + 1} · {czas(c.sekundy)}</span>
                            <a href={c.odsluch ?? `https://suno.com/song/${c.id}`} target="_blank" rel="noreferrer" className="rounded border border-violet-400/50 px-2 py-0.5 text-violet-100 hover:bg-violet-800/40">▶ odsłuchaj w Suno</a>
                            <button onClick={() => pobierz(i + 1, c)} disabled={trwa} className="rounded bg-emerald-600 px-2 py-0.5 font-bold text-white hover:bg-emerald-500 disabled:opacity-50">✓ Pobierz tę wersję</button>
                            {c.bladPobrania && <span className="text-amber-300">⚠ {c.bladPobrania}</span>}
                        </div>
                    ))}
                    <div className="flex flex-wrap items-center gap-2 text-violet-300/80">
                        {k.okladka?.plik
                            ? <a href={`${bridgeUrl}/api/jason/kampanie/${k.id}/okladka`} target="_blank" rel="noreferrer" className="underline">🖼️ okładka Palety</a>
                            : k.okladka?.blad ? <button onClick={() => wykonaj(`/api/jason/kampanie/${k.id}/ponow`, { okladka: true }, 'Zlecam okładkę…')} disabled={trwa} className="underline">↻ okładka (nie wyszła: {k.okladka.blad})</button> : null}
                        <button onClick={() => wykonaj(`/api/jason/kampanie/${k.id}/odrzuc`, {}, 'Odrzucam…')} disabled={trwa} className="underline">✕ odrzuć bez pobierania</button>
                    </div>
                    {(k.uwagi ?? []).map((u, i) => <div key={i} className="text-amber-200/80">ℹ {u}</div>)}
                </div>
            )}
            {k && k.stan === 'przyjeta' && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-violet-300/90">
                    {k.okladka?.plik && <a href={`${bridgeUrl}/api/jason/kampanie/${k.id}/okladka?v=${k.okladka.wersja ?? 1}`} target="_blank" rel="noreferrer" className="underline">🖼️ okładka Palety{k.okladka.wersja ? ` (wersja ${k.okladka.wersja})` : ''}</a>}
                    {k.okladka?.rysuje
                        ? <span>🎨 Paleta rysuje nową okładkę…</span>
                        : <button onClick={przerysuj} disabled={trwa} title="FLUX, czyste wnętrze baru bez napisów i szyldów. Poprzednia okładka zostaje do udanej zamiany." className="rounded border border-violet-400/50 px-2 py-0.5 text-violet-100 hover:bg-violet-800/40 disabled:opacity-50">🎨 Przerysuj okładkę</button>}
                    {k.okladka?.blad && <span className="text-amber-300">⚠ {k.okladka.blad}</span>}
                </div>
            )}
            {k && k.stan === 'przyjeta' && !k.spotify && (
                <button onClick={() => wykonaj(`/api/jason/kampanie/${k.id}/przygotuj-spotify`, {}, 'Składam paczkę wydawniczą (master.wav, okładka, tekst, metadane)…')} disabled={trwa}
                    title="Składa folder wydawniczy na dysku. Nic nie kosztuje i nic nie wychodzi z Katedry — do Spotify wgrywasz paczkę sam w panelu dystrybutora."
                    className="mt-2 rounded-lg bg-emerald-600 px-3 py-1.5 font-bold tracking-wider text-white hover:bg-emerald-500 disabled:opacity-50">🚀 Przygotuj i wyślij na Spotify</button>
            )}
            {k && k.stan === 'przyjeta' && k.spotify && (
                <div className="mt-2 rounded-lg border border-emerald-500/40 bg-emerald-950/30 p-2.5 text-emerald-100">
                    <div className="flex flex-wrap items-start gap-3">
                        {k.spotify.okladka && <img src={`${bridgeUrl}/api/jason/kampanie/${k.id}/spotify/okladka?v=${k.okladka?.wersja ?? 1}`} alt="okładka 3000×3000" className="h-24 w-24 rounded-md object-cover" />}
                        <div className="min-w-0 flex-1">
                            <div className="font-bold">🚀 Karta wydawnicza · {k.stacja.tytul}</div>
                            <div className="break-all text-emerald-200/80">📂 _OtakOs_Muzyka/{k.spotify.folder}</div>
                            <div className="mt-1 text-emerald-200/90">
                                master.wav — {k.spotify.master.hz / 1000} kHz / {k.spotify.master.bity} bit / {k.spotify.master.kanaly === 2 ? 'stereo' : `${k.spotify.master.kanaly} kan.`} · {czas(k.spotify.master.sekundy)} · {mb(k.spotify.master.bajtow)} · {k.spotify.master.zrodlo === 'wav-suno' ? 'z bezstratnego WAV Suno' : 'z MP3'}
                            </div>
                            <div className="text-emerald-200/70">{k.spotify.pliki.join(' · ')}</div>
                        </div>
                    </div>
                    {k.spotify.uwagi.map((u, i) => <div key={i} className="mt-1 text-amber-200/80">ℹ {u}</div>)}
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                        <button onClick={otworzFolder} className="rounded bg-emerald-600 px-2.5 py-1 font-bold text-white hover:bg-emerald-500">📂 Otwórz folder</button>
                        <button onClick={projektujTeledysk} disabled={trwa} title="Storyboard 10–14 ujęć w paczce (storyboard_000g.json) + projekt teledysku w TeO Story Studio: utwór, okładka jako klatka bazowa, tekst, sceny na Tablicy. Nic nie kosztuje."
                            className="rounded bg-fuchsia-600 px-2.5 py-1 font-bold text-white hover:bg-fuchsia-500 disabled:opacity-50">🎬 Projektuj Teledysk w TeO Story</button>
                        {dystrybutor
                            ? <a href={dystrybutor} target="_blank" rel="noreferrer" className="rounded bg-violet-600 px-2.5 py-1 font-bold text-white hover:bg-violet-500">{distrokid ? '🌐 Otwórz DistroKid (Upload)' : '🌐 Panel dystrybutora'}</a>
                            : <>
                                <input value={adres} onChange={(e) => setAdres(e.target.value)} placeholder="https://… adres panelu Twojego dystrybutora" className="min-w-[14rem] flex-1 rounded border border-violet-500/40 bg-slate-950 px-2 py-1 text-violet-100" />
                                <button onClick={zapiszDystrybutora} disabled={!adres.trim()} className="rounded bg-violet-600 px-2.5 py-1 font-bold text-white hover:bg-violet-500 disabled:opacity-50">zapisz</button>
                            </>}
                        <button onClick={() => kopiuj(k.stacja.tytul, 'tytuł')} title={k.stacja.tytul} className="rounded border border-emerald-400/50 px-2 py-1 text-emerald-100 hover:bg-emerald-800/40">📋 Kopiuj tytuł</button>
                        {k.spotify.pliki.includes('lyrics_clean.txt') && <button onClick={kopiujTekst} title="Zawartość lyrics_clean.txt — bez [Verse…] i (Kael:)" className="rounded border border-emerald-400/50 px-2 py-1 text-emerald-100 hover:bg-emerald-800/40">📋 Kopiuj czysty tekst (Lyrics)</button>}
                        {skopiowano && <span className="text-emerald-300">✓ skopiowano: {skopiowano}</span>}
                        {distrokid && <a href="https://distrokid.com/mymusic/" target="_blank" rel="noreferrer" className="underline text-emerald-200/70">moje wydania</a>}
                        {dystrybutor && <button onClick={() => { setAdres(dystrybutor); setDystrybutor(null); }} className="underline text-emerald-200/70">zmień adres</button>}
                        <button onClick={() => wykonaj(`/api/jason/kampanie/${k.id}/przygotuj-spotify`, {}, 'Składam paczkę od nowa…')} disabled={trwa} className="underline text-emerald-200/70">↻ złóż od nowa</button>
                    </div>
                    {sb && (
                        <div className="mt-2 rounded-lg border border-fuchsia-500/40 bg-fuchsia-950/20 p-2 text-fuchsia-100">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold">🎬 Storyboard 0.00G · {sb.sceny.length} ujęć{sb.bpm ? ` · ${sb.bpm} BPM` : ''} · {czas(sb.sekundy)}</span>
                                <button onClick={() => otworzStory(`/apps/story/?teatr=${k.id}`)} className="rounded bg-fuchsia-600 px-2 py-0.5 font-bold text-white hover:bg-fuchsia-500">🎭 Teatr Opodysku</button>
                                <button onClick={() => otworzStory(`/apps/story/?teatr=${k.id}&widok=fuzja`)} title="Kadry opowieści pod świetlistą partyturą 0.00G (nuty i GRAVITY liczone z dźwięku). W Teatrze: „🎥 Nagraj MP4 z partyturą” — nagranie w czasie utworu, plik opodysk_partytura_16x9.mp4 w paczce."
                                    className="rounded border border-amber-400/70 px-2 py-0.5 font-bold text-amber-100 hover:bg-amber-900/40">🎼 Fuzja z partyturą 0.00G{k.partytura?.plik ? ' · MP4 ✓' : ''}</button>
                                {k.teoStory?.serial && <button onClick={() => otworzStory(`/apps/story/?serial=${encodeURIComponent(k.teoStory!.serial!)}`)} className="underline" title="Projekt teledysku u Reżysera: kanon, odcinek, karty ujęć na Tablicy">projekt u Reżysera</button>}
                                <button onClick={() => klatka('wszystkie', '16:9')} disabled={trwa} className="underline">🎨 wszystkie klatki 16:9</button>
                                <button onClick={() => klatka('wszystkie', '9:16')} disabled={trwa} className="underline">🎨 wszystkie 9:16</button>
                                <button onClick={ulozOdNowa} disabled={trwa || rysujeKlatki} className="underline">↻ ułóż od nowa</button>
                            </div>
                            {sb.sceny.map((sc) => (
                                <div key={sc.nr} className="mt-1.5 rounded bg-slate-950/50 p-2">
                                    <div className="font-bold">{sc.nr}. {czas(sc.od)}–{czas(sc.do)} · {sc.sekcja} · {sc.kto.length ? sc.kto.join(' + ') : sc.instrumental ? 'bez słów' : 'bez ludzi w kadrze'}</div>
                                    <div className="text-fuchsia-200/90">{sc.opis}</div>
                                    <div className="text-fuchsia-200/70">{sc.obraz}</div>
                                    {sc.energia && <div className="text-sky-200/70">✨ {sc.energia}</div>}
                                    {sc.wersy.length > 0 && <div className="italic text-fuchsia-200/60">♪ {sc.wersy.slice(0, 2).join(' / ')}{sc.wersy.length > 2 ? ' …' : ''}</div>}
                                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                        <button onClick={() => kopiuj(sc.prompt169, `prompt sceny ${sc.nr} · 16:9`)} title={sc.prompt169} className="rounded border border-fuchsia-400/50 px-2 py-0.5 hover:bg-fuchsia-800/40">📋 Kopiuj prompt sceny (16:9)</button>
                                        <button onClick={() => kopiuj(sc.prompt916, `prompt sceny ${sc.nr} · 9:16`)} title={sc.prompt916} className="rounded border border-fuchsia-400/50 px-2 py-0.5 hover:bg-fuchsia-800/40">📋 9:16 Canvas</button>
                                        {(['16:9', '9:16'] as const).map((f) => {
                                            const kd = sc.kadry?.[f];
                                            return kd?.stan === 'rysuje'
                                                ? <span key={f}>🎨 {f} rysuje się…</span>
                                                : <button key={f} onClick={() => klatka(sc.nr, f)} className="rounded border border-violet-400/50 px-2 py-0.5 hover:bg-violet-800/40">🎨 klatka {f}{kd?.plik ? ' ↻' : ''}</button>;
                                        })}
                                    </div>
                                    <div className="mt-1 flex flex-wrap items-end gap-2">
                                        {(['16:9', '9:16'] as const).map((f) => {
                                            const kd = sc.kadry?.[f];
                                            const url = kd?.plik ? `${bridgeUrl}/api/jason/kampanie/${k.id}/storyboard/kadr/${kd.plik.split('/').pop()}?v=${kd.wersja ?? 1}` : '';
                                            return <React.Fragment key={f}>
                                                {url && <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={`scena ${sc.nr} ${f}`} className={f === '16:9' ? 'h-20 rounded' : 'h-28 rounded'} /></a>}
                                                {kd?.blad && <span className="text-amber-300">⚠ {f}: {kd.blad}</span>}
                                            </React.Fragment>;
                                        })}
                                    </div>
                                </div>
                            ))}
                            <div className="mt-2 rounded-lg border border-amber-400/40 bg-amber-950/20 p-2 text-amber-100">
                                <div className="flex flex-wrap items-center gap-2">
                                    <button onClick={nakrecOpodysk} disabled={trwa || krecenie || rysujeKlatki}
                                        title="Opowieść + Teledysk: ujęcia storyboardu z ruchem kamery i miękkimi przejściami, pod spodem master.wav. Plik opodysk_youtube_16x9.mp4 w paczce."
                                        className="rounded bg-amber-500 px-2.5 py-1 font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50">🎞️ Nakręć Opodysk (MP4 na długość utworu)</button>
                                    <label className="flex cursor-pointer items-center gap-1"><input type="checkbox" checked={napisyOpowiesci} onChange={(e) => setNapisyOpowiesci(e.target.checked)} disabled={krecenie} /> Napisy opowieści</label>
                                    {(() => { const brak = sb.sceny.filter((sc) => !sc.kadry?.['16:9']?.plik).length; return brak ? <span className="text-amber-200/80">brakuje {brak} z {sb.sceny.length} klatek 16:9 — Jason dorysuje je przed montażem</span> : <span className="text-emerald-300/90">✓ komplet {sb.sceny.length} klatek 16:9</span>; })()}
                                </div>
                                {krecenie && k.opodysk && (
                                    <div className="mt-1.5">
                                        <div>{k.opodysk.stan === 'klatki' ? '🎨 Paleta dorysowuje klatki' : '🎞️ ffmpeg składa film'} · {k.opodysk.etap} · {k.opodysk.postep?.zrobione ?? 0}/{k.opodysk.postep?.razem ?? '?'}</div>
                                        <div className="mt-1 h-1.5 overflow-hidden rounded bg-slate-900"><div className="h-full bg-amber-400 transition-all" style={{ width: `${Math.round(100 * (k.opodysk.postep?.zrobione ?? 0) / Math.max(1, k.opodysk.postep?.razem ?? 1))}%` }} /></div>
                                    </div>
                                )}
                                {k.opodysk?.stan === 'blad' && <div className="mt-1 text-amber-300">⚠ {k.opodysk.blad}</div>}
                                <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-amber-400/20 pt-2">
                                    <button onClick={wystawSpektakl} disabled={trwa || krecenie} title="Opodysk jako Żywa Księga czytnika: akt = strona z klatką, wersami i fragmentem utworu. Trafia do katalogu Wypożyczalni teostory.studio."
                                        className="rounded bg-sky-600 px-2.5 py-1 font-bold text-white hover:bg-sky-500 disabled:opacity-50">📚 Wystaw spektakl w teostory.studio</button>
                                    <select value={tierWydania} onChange={(e) => setTierWydania(e.target.value)} className="rounded border border-amber-400/40 bg-slate-950 px-2 py-1 text-amber-100">
                                        <option value="">{k.stacja.nr === 1 ? 'domyślnie: darmowy prolog' : 'domyślnie: wypożyczenie 48 h'}</option>
                                        <option value="demo">za darmo (prolog)</option>
                                        <option value="rental_48h">wypożyczenie 48 h</option>
                                    </select>
                                    {(tierWydania || (k.stacja.nr === 1 ? 'demo' : 'rental_48h')) === 'rental_48h' && <label className="flex items-center gap-1">€ <input value={cenaWydania} onChange={(e) => setCenaWydania(e.target.value)} className="w-16 rounded border border-amber-400/40 bg-slate-950 px-1.5 py-1 text-amber-100" /></label>}
                                    {k.wypozyczalnia && <span className="text-emerald-300/90">✓ w Wypożyczalni: {k.wypozyczalnia.tier === 'demo' ? 'za darmo' : `${Number(k.wypozyczalnia.cenaEur).toFixed(2)} € / 48 h`} · {k.wypozyczalnia.aktow} aktów{k.wypozyczalnia.wystawiona === false ? ' · wycofany' : ''}</span>}
                                </div>
                                <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-amber-400/20 pt-2">
                                    <button onClick={zlozKsiege} disabled={trwa || krecenie} title="Tekst utworu + akty storyboardu z klatkami FLUX jako ilustracjami → Żywa Księga na liście Żywych Wpisów i manuskrypt_000g.pdf (A5, do druku)"
                                        className="rounded bg-amber-500 px-2.5 py-1 font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50">📖 Złóż Żywą Księgę i Manuskrypt PDF z utworu</button>
                                    {k.ksiega && <span className="text-emerald-300/90">✓ księga {k.ksiega.id} · {k.ksiega.stron} stron{k.ksiega.wystawiona ? '' : ' · 🔒 niewystawiona'}</span>}
                                    <button onClick={() => otworzStory(`/apps/story/?teatr=${k.id}&panel=canvas`)} title="Nagrywa w Teatrze 8 s kulminacji utworu (9:16, 1080×1920, bez dźwięku) — Fuzja Partytury albo pionowy skaner Pergaminu TeOfonu; most zapisuje spotify_canvas_9x16_8s.mp4 w paczce stacji" className="rounded border border-sky-400/70 px-2 py-0.5 font-bold text-sky-100 hover:bg-sky-900/40">📱 Spotify Canvas (8s · 9:16)</button>
                                    {k.canvas?.plik && <a href={`${bridgeUrl}/api/jason/kampanie/${k.id}/canvas/wideo?v=${k.canvas.wersja ?? 1}`} target="_blank" rel="noreferrer" className="rounded border border-emerald-500/60 px-2 py-0.5 text-emerald-200 hover:bg-emerald-900/40">▶ Canvas 8 s{k.canvas.wariant ? ` · ${k.canvas.wariant === 'teofon' ? 'TeOfon' : 'Fuzja'}` : ''}{k.canvas.bajtow ? ` · ${(k.canvas.bajtow / 1048576).toFixed(1)} MB` : ''}</a>}
                                    {k.manuskrypt?.plik && <a href={`${bridgeUrl}/api/jason/kampanie/${k.id}/manuskrypt?v=${k.manuskrypt.wersja ?? 1}`} target="_blank" rel="noreferrer" className="rounded border border-emerald-500/60 px-2 py-0.5 text-emerald-200 hover:bg-emerald-900/40">📄 manuskrypt PDF{k.manuskrypt.bajtow ? ` · ${(k.manuskrypt.bajtow / 1048576).toFixed(1)} MB` : ''}</a>}
                                </div>
                                {k.opodysk?.plik && !krecenie && (
                                    <div className="mt-2">
                                        <video key={k.opodysk.wersja} controls preload="metadata" src={`${bridgeUrl}/api/jason/kampanie/${k.id}/opodysk/wideo?v=${k.opodysk.wersja ?? 1}`} className="w-full max-w-2xl rounded-lg bg-black" />
                                        <div className="mt-1 text-amber-100/90">{k.opodysk.plik} · {czas(k.opodysk.sekundy)} · {k.opodysk.ujec} ujęć · {mb(k.opodysk.bajtow ?? 0)} · H.264 1920×1080 + AAC 320 kb/s{k.opodysk.napisy ? ' · z napisami opowieści' : ' · bez napisów'}</div>
                                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                            <button onClick={pokazOpodysk} className="rounded bg-emerald-600 px-2.5 py-1 font-bold text-white hover:bg-emerald-500">📂 Pokaż plik MP4</button>
                                            <a href="https://studio.youtube.com/" target="_blank" rel="noreferrer" className="rounded bg-red-600 px-2.5 py-1 font-bold text-white hover:bg-red-500">▶️ Otwórz YouTube Studio (Upload)</a>
                                            {k.opodysk.montaz && <span className="text-amber-200/70">Kopia leży też w montażach projektu TeO Story — stamtąd „📺 do publikacji” pójdzie przez Kronikarza i ✓.</span>}
                                        </div>
                                        {(k.opodysk.uwagi ?? []).map((u, i) => <div key={i} className="mt-1 text-amber-200/70">ℹ {u}</div>)}
                                    </div>
                                )}
                            </div>
                            <div className="mt-1 text-fuchsia-200/60">Ujęcia liczy kod z tekstu stacji (bez modelu): każde ma inną kompozycję i widzialny ruch energii. Klatki rysują się bez okładki jako wzoru — postacie trzyma opis słowny, więc twarze mogą się różnić między klatkami. Plik: storyboard_000g.json w paczce.</div>
                        </div>
                    )}
                    <div className="mt-1 text-emerald-200/60">Spotify przyjmuje utwory tylko od dystrybutora — Katedra niczego nie wysyła sama; paczkę wgrywasz w jego panelu.</div>
                </div>
            )}
            {k && k.stan === 'blad' && (
                <button onClick={() => wykonaj(`/api/jason/kampanie/${k.id}/ponow`, {}, 'Wznawiam…')} disabled={trwa}
                    title="Wznawia od miejsca przerwania — utwór NIE zostanie stworzony drugi raz i nic nie zostanie pobrane."
                    className="mt-1.5 rounded bg-violet-700 px-2 py-0.5 font-bold text-white hover:bg-violet-600 disabled:opacity-50">↻ wznów (bez nowych kredytów)</button>
            )}
        </div>
    );
};

export default JasonKampania;
