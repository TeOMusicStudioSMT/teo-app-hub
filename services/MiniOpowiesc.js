/**
 * 🎬 Mini-Opowieść (Suweren 2026-12-31): krótki wpis = esencja → Reżyser rozpisuje 5–8 scen (narracja, kadr, ruch kamery) →
 * Suweren poprawia i przyjmuje → silnik Własnego Manuskryptu rysuje, czyta i składa film. Tu tylko czyste funkcje: prośba do modelu,
 * sprawdzenie scenariusza, ruch kamery, napisy i argumenty ffmpega. Zapis, kolejka i trasy: services/WlasnyManuskrypt.js.
 * UCZCIWIE: to już nie jest w 100% tekst autora, więc film i opis mówią, że rozwinęło go Stado AI.
 */
import { SZER, WYS, FPS } from './WywiadAktorow.js';

export const RUCHY = ['najazd', 'odjazd', 'w-lewo', 'w-prawo', 'w-gore', 'staly'];
export const MIN_SCEN = 5, MAX_SCEN = 8, MAX_SCEN_SUWERENA = 12;
export const MIN_ESENCJI = 40, MAX_ESENCJI = 6000;
export const SLOW_NARRACJI = [12, 75];
export const PLANSZA_KONCA_S = 4;
export const STYL = ', cinematic storybook illustration, rich painterly light, deep night blues and warm gold, one clear focal point, no text, no letters, no captions, no logos';
export const OZNACZENIE = {
    pl: { zrodlo: 'Na podstawie wpisu z Żywej Księgi', plik: 'Na podstawie krótkiego tekstu autora', stado: 'Rozwinięte przez Stado AI Katedry OtakOS', reszta: 'Ilustracje, głos i muzyka: AI', bezMuzyki: 'Ilustracje i głos: AI' },
    en: { zrodlo: 'Based on an entry in the Living Book', plik: 'Based on a short text by the author', stado: 'Expanded by the OtakOS Cathedral AI flock', reszta: 'Illustrations, voice and music: AI', bezMuzyki: 'Illustrations and voice: AI' },
};

const krotko = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const slowa = (t) => String(t ?? '').match(/[\p{L}\p{N}]+/gu) ?? [];
const zbior = (t) => new Set(slowa(t).map((x) => x.toLowerCase()).filter((x) => x.length > 3));
/** Podobieństwo dwóch opisów: część wspólna słów (dłuższych niż 3 litery) do sumy. */
export function podobienstwo(a, b) { const A = zbior(a), B = zbior(b); if (!A.size || !B.size) return 0; let w = 0; for (const x of A) if (B.has(x)) w++; return w / (A.size + B.size - w); }

/** Z karty Reżysera bierzemy tylko „Ściągę ujęcia” — reszta dotyczy seriali i tras Katedry. */
export const sciagaZKarty = (karta) => /^## Ściąga ujęcia[^\n]*\n([\s\S]*?)(?=^## |$(?![\s\S]))/mu.exec(String(karta ?? ''))?.[1]?.trim().slice(0, 4000) ?? '';

const scenaSchemat = { type: 'object', required: ['tytul', 'narracja', 'kadr', 'ruch', 'bohater'], properties: { tytul: { type: 'string' }, narracja: { type: 'string' }, kadr: { type: 'string' }, ruch: { type: 'string', enum: RUCHY }, bohater: { type: 'boolean' } } };
export const schemat = (ile) => ({ type: 'object', required: ['tytul', 'bohater', 'sceny'], properties: { tytul: { type: 'string' }, bohater: { type: 'string' }, sceny: { type: 'array', minItems: ile, maxItems: ile, items: scenaSchemat } } });
export const SCHEMAT_SCENY = scenaSchemat;

export function systemScenariusza({ jezyk, sciaga = '' }) {
    const J = jezyk === 'en' ? 'English' : 'Polish';
    return `You are the Director of the OtakOS Cathedral. You turn a short text into the script of a short narrated film made of still painted frames with slow camera moves.
Rules:
- The text is the ESSENCE. Keep its meaning, its events and its message. Add images and senses, never new facts about real people, dates, numbers or quotes.
- One story: the first scene opens with a question or a tension, the middle turns, the last scene closes it and lands on the message of the text. Do not reveal the ending early.
- "narracja" is read aloud by a narrator: natural spoken ${J}, 25-50 words, 2-4 sentences, no headings, no lists, no symbols, no metadata from the text (dates of record, status lines, signatures).
- "kadr" is ENGLISH only: what the camera sees at the moment of commitment, 20-45 words: place, action, light, shot size (wide, medium, close-up, top view). Every frame shows a DIFFERENT place or shot. An abstract idea becomes a concrete visible thing. No people's names. Never ask for anything that would show readable writing: no screens, terminals, signs, labels, lettering, open pages with text (a closed book or blank paper is fine).
- "bohater" (top level) is one fixed ENGLISH description of the main character's look, 12-30 words, the same in every scene. In a scene "bohater" is true only when the character is visible, and then "kadr" MUST say "the character" and what they are doing. At least 3 scenes show the character, at least one does not.
- "ruch" is the camera move that serves the scene: najazd (push in), odjazd (pull back), w-lewo, w-prawo (pan), w-gore (tilt up), staly (still). Never the same move twice in a row.
- "tytul" is short, in ${J}.
${sciaga ? `Director's checklist (in Polish, use what applies to still frames):\n${sciaga}\n` : ''}Answer with JSON only.`;
}
export const prosbaScenariusza = ({ esencja, ile, jezyk }) => `Write exactly ${ile} scenes. Narration language: ${jezyk === 'en' ? 'English' : 'Polish'}.\n\nTHE TEXT:\n${esencja}`;
export function prosbaSceny({ z, nr }) {
    const inne = z.sceny.map((s) => `${s.nr}. ${s.nr === nr ? '>>> REWRITE THIS ONE <<< ' : ''}${s.tekst} | FRAME: ${s.kadr} | ${s.ruch}`).join('\n');
    return `The film "${z.tytul}", main character: ${z.bohater}\nEssence:\n${z.esencja}\n\nAll scenes:\n${inne}\n\nWrite a NEW version of scene ${nr} only: it must connect scene ${nr - 1 || 'the opening'} with what follows, with a different idea for the picture than now. Narration language: ${z.jezyk === 'en' ? 'English' : 'Polish'}.`;
}

/** 🌍 Druga wersja językowa filmu: tłumaczymy tylko to, co słychać i widać w napisach — kadry, ruch i muzyka zostają. */
export const schematPrzekladu = (ile) => ({ type: 'object', required: ['tytul', 'sceny'], properties: { tytul: { type: 'string' }, sceny: { type: 'array', minItems: ile, maxItems: ile, items: { type: 'object', required: ['tytul', 'narracja'], properties: { tytul: { type: 'string' }, narracja: { type: 'string' } } } } } });
export const systemPrzekladu = (jezyk) => `You translate the narration of a short film into natural spoken ${jezyk === 'en' ? 'English' : 'Polish'} that a narrator reads aloud. Keep the meaning, the rhythm and the punch line of every scene; idioms become idioms, not word-for-word copies. Keep each scene about as long as the original. Add nothing, drop nothing, keep the order and number of scenes. No symbols, no notes. Answer with JSON only.`;
export const prosbaPrzekladu = (o, jezyk) => `Translate into ${jezyk === 'en' ? 'English' : 'Polish'}: the film title, and for each of the ${o.sceny.length} scenes its "tytul" (short heading) and "narracja" (what the narrator says).\n\n${JSON.stringify({ tytul: o.tytul, sceny: o.sceny.map((s) => ({ tytul: s.naglowek, narracja: s.tekst })) }, null, 1)}`;
export function sprawdzPrzeklad(d, oryginal, jezyk) {
    const sceny = (Array.isArray(d?.sceny) ? d.sceny : []).map(oczyscScene).map(({ naglowek, tekst }) => ({ naglowek, tekst })), tytul = krotko(d?.tytul, 120), b = [];
    if (!tytul) b.push('brak tytułu');
    if (sceny.length !== oryginal.sceny.length) b.push(`scen jest ${sceny.length}, ma być ${oryginal.sceny.length}`);
    sceny.slice(0, oryginal.sceny.length).forEach((s, i) => {
        const n = slowa(s.tekst).length, m = slowa(oryginal.sceny[i].tekst).length;
        if (n < m * 0.6 || n > m * 1.9 + 4) b.push(`scena ${i + 1}: przekład ma ${n} słów, oryginał ${m} — nic nie dodawaj i nie pomijaj`);
        if (n >= 6 && poPolsku(s.tekst) !== (jezyk !== 'en')) b.push(`scena ${i + 1}: zły język (ma być ${jezyk === 'en' ? 'English' : 'polski'})`);
    });
    return { wynik: { tytul, sceny }, bledy: b };
}

const POLSKIE = /[ąćęłńóśźż]/i, POLSKIE_SLOWA = /(^|\s)(się|jest|nie|oraz|który|która|przez|jego|światło|na|w|z|i)(?=\s)/gi, ANGIELSKIE_SLOWA = /(^|\s)(the|and|of|with|is|a|in|his|her|to)(?=\s)/gi;
const ile_ = (t, r) => (String(t).match(r) ?? []).length;
const poPolsku = (t) => ile_(t, POLSKIE_SLOWA) + (POLSKIE.test(t) ? 2 : 0) > ile_(t, ANGIELSKIE_SLOWA);

/** Surowa odpowiedź → obiekt; bez <think> i płotków. */
export function zJson(t) { const s = String(t ?? '').replace(/<think>[\s\S]*?<\/think>/gi, ''), a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a < 0 || b <= a) throw new Error('odpowiedź bez JSON'); try { return JSON.parse(s.slice(a, b + 1)); } catch (e) { throw new Error(`JSON się nie czyta (${e.message.slice(0, 80)})`); } }
export const oczyscScene = (s) => ({ naglowek: krotko(s?.tytul ?? s?.naglowek, 80), tekst: krotko(String(s?.narracja ?? s?.tekst ?? '').replace(/[*_#`]+/g, ''), 900), kadr: krotko(s?.kadr, 600), ruch: RUCHY.includes(s?.ruch) ? s.ruch : 'najazd', zBohaterem: (s?.bohater ?? s?.zBohaterem) !== false });
/** Model lubi zaznaczyć postać, której w opisie kadru nie ma (31.12.2026: „bohater” przy samych obwodach) — wtedy jej tam nie ma. */
const zPostacia = (s) => ({ ...s, zBohaterem: s.zBohaterem && /\bcharacter\b/i.test(s.kadr) });

/** Paleta nie umie pisać: ekran, szyld czy zapisana strona kończą się bełkotem („Złota Pauza”, 31.12.2026). */
const NAPISY_W_KADRZE = /\b(text|letters?|lettering|words?|writing|written|handwriting|inscriptions?|captions?|labels?|signs?|signage|screens?|monitors?|terminals?|interface|(?:lines?|streams?) of (?:data|code)|headlines?|newspapers?)\b/i;
export const zNapisem = (kadr) => NAPISY_W_KADRZE.exec(String(kadr).replace(/\b(no|without) (text|letters?|words?|writing|signs?)\b/gi, ''))?.[0] ?? null;

/** Uwagi do jednej sceny napisanej przez model. */
export function bledySceny(s, jezyk, nr = '') {
    const b = [], n = slowa(s.tekst).length, k = slowa(s.kadr).length, kto = `scena ${nr}: `;
    if (n < SLOW_NARRACJI[0] || n > SLOW_NARRACJI[1]) b.push(`${kto}narracja ma ${n} słów (ma być 25–50)`);
    if (n >= 6 && poPolsku(s.tekst) !== (jezyk !== 'en')) b.push(`${kto}narracja w złym języku (ma być ${jezyk === 'en' ? 'English' : 'polski'})`);
    if (k < 8) b.push(`${kto}opis kadru za krótki (${k} słów)`);
    if (poPolsku(s.kadr)) b.push(`${kto}„kadr” ma być po angielsku`);
    return b;
}
/** Uwagi, dla których warto poprosić o poprawkę, ale które nie zabierają filmu, gdy model się uprze. */
export const uwagiSceny = (s, nr) => { const w = zNapisem(s.kadr); return w ? [`scena ${nr}: w kadrze jest „${w}” — Paleta namaluje bełkot; pokaż to samo bez pisma i ekranów`] : []; };
/** Scenariusz modelu → { tytul, bohater, sceny } + `bledy` (pusta = dobry) i miękkie `uwagi`. */
export function sprawdzScenariusz(d, { ile, jezyk }) {
    const w = { tytul: krotko(d?.tytul, 120), bohater: krotko(d?.bohater, 400), sceny: (Array.isArray(d?.sceny) ? d.sceny : []).map(oczyscScene).map(zPostacia).map((s, i) => ({ nr: i + 1, ...s })) }, b = [], u = w.sceny.flatMap((s) => uwagiSceny(s, s.nr));
    if (!w.tytul) b.push('brak tytułu');
    if (slowa(w.bohater).length < 5 || poPolsku(w.bohater)) b.push('„bohater” ma być angielskim opisem wyglądu (12–30 słów)');
    if (w.sceny.length !== ile) b.push(`scen jest ${w.sceny.length}, ma być ${ile}`);
    if (w.sceny.filter((s) => s.zBohaterem).length < 3) u.push('postać („the character” w „kadr”) ma być widoczna przynajmniej w 3 scenach: napisz, co robi');
    for (const s of w.sceny) b.push(...bledySceny(s, jezyk, s.nr));
    for (let i = 0; i < w.sceny.length; i++) for (let j = i + 1; j < w.sceny.length; j++) {
        if (podobienstwo(w.sceny[i].kadr, w.sceny[j].kadr) >= 0.6) b.push(`kadry scen ${i + 1} i ${j + 1} są prawie takie same`);
        if (podobienstwo(w.sceny[i].tekst, w.sceny[j].tekst) >= 0.6) b.push(`narracje scen ${i + 1} i ${j + 1} się powtarzają`);
    }
    return { scenariusz: w, bledy: b, uwagi: u };
}
/** Ten sam ruch dwa razy z rzędu męczy oko: drugi zamienia kod, nie model. */
export function przeplecRuchy(sceny) { sceny.forEach((s, i) => { if (i && s.ruch === sceny[i - 1].ruch) s.ruch = RUCHY.find((r) => r !== s.ruch && r !== sceny[i + 1]?.ruch && r !== 'staly'); }); return sceny; }

/** Prompt FLUX: kadr, a gdy postać jest widoczna — jej stały wygląd; wzór pilnuje postaci, nie kompozycji. */
export const promptKadru = (z, s, zWzorem, zAktorem = false) => `${s.kadr.replace(/[.\s]+$/, '')}.${s.zBohaterem && zAktorem ? ' The main character is exactly the one shown in the reference images.' : s.zBohaterem && z.bohater ? ` Main character: ${z.bohater.replace(/[.\s]+$/, '')}.` : ''}${zWzorem ? ' Keep only the character design and art style from the reference image; the composition, place and camera angle are completely different, exactly as described.' : ''}${STYL}`;

/** Dwa kadry jako miniatury 32×18 w szarości → podobieństwo układu −1…1. Zmierzone na „Złotej Pauzie”: kopia kompozycji 0,82, inne pary ≤ 0,60. */
export const PROG_KOPII = 0.72, MINIATURA = [32, 18];
export function podobienstwoKadrow(a, b) {
    const n = Math.min(a?.length ?? 0, b?.length ?? 0); if (!n) return 0;
    const st = (x) => { let m = 0; for (let i = 0; i < n; i++) m += x[i]; m /= n; let v = 0; for (let i = 0; i < n; i++) v += (x[i] - m) ** 2; return [m, Math.sqrt(v / n)]; }, [ma, sa] = st(a), [mb, sb] = st(b);
    if (sa < 1 || sb < 1) return 0;
    let s = 0; for (let i = 0; i < n; i++) s += (a[i] - ma) * (b[i] - mb); return s / n / sa / sb;
}

/** Filtr obrazu: powolny ruch kamery po nieruchomym kadrze (1 klatka wejścia = 1 klatka filmu). */
export function filtrKamery(ruch, klatek) {
    const u = `on/${Math.max(1, klatek)}`, sr = "x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'";
    const z = { najazd: `z='1+0.16*${u}':${sr}`, odjazd: `z='1.16-0.16*${u}':${sr}`, 'w-lewo': `z='1.14':x='(iw-iw/zoom)*(1-${u})':y='ih/2-(ih/zoom/2)'`, 'w-prawo': `z='1.14':x='(iw-iw/zoom)*${u}':y='ih/2-(ih/zoom/2)'`, 'w-gore': `z='1.14':x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*(1-${u})'`, staly: `z='1.02':${sr}` }[RUCHY.includes(ruch) ? ruch : 'najazd'];
    return `scale=${SZER * 2}:${WYS * 2}:force_original_aspect_ratio=increase,crop=${SZER * 2}:${WYS * 2},zoompan=${z}:d=1:s=${SZER}x${WYS}:fps=${FPS},setsar=1`;
}

/** Narracja → napisy po ≤ 2 linie (≤ 44 znaki), czas dzielony proporcjonalnie do znaków (przybliżenie, nie dopasowanie do głosu). */
export function napisy(tekst, sekundy, { szer = 44, linii = 2 } = {}) {
    const wiersze = []; let w = '';
    for (const s of String(tekst).split(/\s+/).filter(Boolean)) { if (w && (w.length + 1 + s.length > szer)) { wiersze.push(w); w = s; } else w = w ? `${w} ${s}` : s; if (/[.!?…]["”»]?$/.test(w) && w.length > szer * 0.5) { wiersze.push(w); w = ''; } }
    if (w) wiersze.push(w);
    const bloki = []; for (let i = 0; i < wiersze.length; i += linii) bloki.push(wiersze.slice(i, i + linii));
    const suma = bloki.flat().join('').length || 1; let t = 0;
    return bloki.map((l) => { const d = (l.join('').length / suma) * sekundy, o = { linie: l, od: Math.round(t * 100) / 100, do: Math.round((t + d) * 100) / 100 }; t += d; return o; });
}

const tekstFf = ({ plik, rozmiar, y, kolor = 'white', od = null, doo = null }) => `,drawtext=fontfile=czcionka.ttf:textfile=${plik}:expansion=none:fontsize=${rozmiar}:fontcolor=${kolor}:x=(w-text_w)/2:y=${y}:borderw=3:bordercolor=black@0.75${od === null ? '' : `:enable='between(t,${od},${doo})'`}`;
/** Segment filmu: obraz z ruchem kamery + teksty na środku (napisy, tytuł, plansza końca) + głos albo cisza. */
export function argumentySegmentu({ obraz, ruch, czas, audio = null, teksty = [], przyciemnij = 0, wyjscie }) {
    const d = Number(czas).toFixed(2), n = Math.round(czas * FPS);
    const f = `[0:v]${obraz ? filtrKamery(ruch, n) : 'setsar=1'}${przyciemnij ? `,drawbox=x=0:y=0:w=iw:h=ih:color=black@${przyciemnij}:t=fill` : ''}${teksty.map(tekstFf).join('')},fade=t=in:st=0:d=0.35,fade=t=out:st=${Math.max(0, czas - 0.35).toFixed(2)}:d=0.35,format=yuv420p[v];[1:a]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=duration=${d}[a]`;
    return ['-y', ...(obraz ? ['-loop', '1', '-framerate', String(FPS), '-t', d, '-i', obraz] : ['-f', 'lavfi', '-i', `color=c=0x0b1020:s=${SZER}x${WYS}:r=${FPS}:d=${d}`]), ...(audio ? ['-i', audio] : ['-f', 'lavfi', '-t', d, '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000']),
        '-filter_complex', f, '-map', '[v]', '-map', '[a]', '-t', d, '-r', String(FPS), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', wyjscie];
}
/** Podkład: zapętlony utwór cicho pod głosem, sam przygasa, gdy lektor mówi; całość do −16 LUFS. */
export function argumentyMuzyki({ film, muzyka, sekundy, glosnosc = 0.25, wyjscie }) {
    const g = Math.max(0.05, Math.min(0.6, Number(glosnosc) || 0.25)), kon = Math.max(0, sekundy - 3).toFixed(2);
    return ['-y', '-i', film, '-stream_loop', '-1', '-i', muzyka, '-filter_complex',
        `[0:a]asplit[g][k];[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=${g},afade=t=in:st=0:d=1.2,afade=t=out:st=${kon}:d=3[m];[m][k]sidechaincompress=threshold=0.03:ratio=5:attack=80:release=600[md];[g][md]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[a]`,
        '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-t', Number(sekundy).toFixed(2), '-movflags', '+faststart', wyjscie];
}
