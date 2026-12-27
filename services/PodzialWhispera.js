/**
 * ✂️ Na ile części whisper-cli ma pociąć nagranie (`-p`).
 *
 * whisper.cpp dzieli dźwięk na równe kawałki BEZ patrzenia na słowa. Przy `-p 4` i zdaniu trwającym 3 s każdy kawałek ma niecałą sekundę,
 * więc słowa pękały w pół („Dziewięć żywych światów” → „Jeden. Cześć, żywy się. Dziś wiatów”, zmierzone 2026-12-27). Krótkie nagrania idą
 * dlatego w całości, a dzielimy dopiero te od 10 minut: tam trzy szwy znaczą niewiele, a czas liczenia już boli.
 */
import fs from 'fs';

/** Od tylu sekund opłaca się dzielić. */
export const PROG_PODZIALU_S = 600;
/** Długość WAV-a 16 kHz mono 16 bit z rozmiaru pliku. Czyste. */
export const sekundyWav16k = (bajtow) => Math.max(0, (Number(bajtow) || 0) - 44) / 32000;
/** @returns {string[]} argumenty dla whisper-cli. Czyste. */
export const podzial = (sekundy) => ['-p', sekundy >= PROG_PODZIALU_S ? '4' : '1'];
/** To samo dla pliku. Nie da się zmierzyć = w całości, bo to zawsze poprawne, najwyżej wolniejsze. */
export function podzialPliku(wav) { try { return podzial(sekundyWav16k(fs.statSync(wav).size)); } catch { return podzial(0); } }
