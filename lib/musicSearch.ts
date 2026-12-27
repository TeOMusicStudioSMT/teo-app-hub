/**
 * 🔎 musicSearch — wyszukiwanie utworów w bibliotece _OtakOs_Muzyka.
 *
 * Obsługuje zarówno luźne słowa kluczowe (np. "simple christmas"), jak i
 * pełne ścieżki wklejone z Eksploratora Windows (Ctrl+Shift+C), np.:
 *   "F:\5 stars\...\TeO_Genesis\_OtakOs_Muzyka\The Simple Light (0.00G Christmas) 1.mp3"
 */

export interface PrzeszukiwalnyUtwor {
    title?: string;
    filename?: string;
}

const ROZSZERZENIA_AUDIO = /\.(mp3|wav|flac|ogg|m4a|aac|opus)$/i;

/** Usuwa znaki diakrytyczne i ujednolica wielkość liter + separatory ścieżek. */
export function normalizujTekst(tekst: string): string {
    return tekst
        .replace(/ł/g, 'l')
        .replace(/Ł/g, 'L')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\\/g, '/');
}

/**
 * Zdejmuje cudzysłowy i wyciąga część ścieżki istotną dla biblioteki Katedry
 * (względną ścieżkę po `_OtakOs_Muzyka/` albo nazwę pliku przy ścieżce absolutnej).
 */
export function wyczyscZapytanieSciezki(raw: string): string {
    let q = raw.trim().replace(/^["'`]+|["'`]+$/g, '').trim();
    if (!q) return '';

    const zSlashami = q.replace(/\\/g, '/');
    const idxKatalog = zSlashami.toLowerCase().lastIndexOf('_otakos_muzyka/');
    if (idxKatalog !== -1) {
        return zSlashami.slice(idxKatalog + '_otakos_muzyka/'.length).replace(/^\/+/, '');
    }

    // Inna ścieżka absolutna z dysku (np. F:/... lub file:///...) → sama nazwa pliku
    if (/^(?:[a-z]:\/|file:\/\/\/|\/)/i.test(zSlashami)) {
        const ostatni = zSlashami.split('/').filter(Boolean).pop();
        if (ostatni) return ostatni;
    }

    return zSlashami;
}

/** Sprawdza, czy wejście wygląda na pełną ścieżkę z dysku (przydatne do podpowiedzi w UI). */
export function czyWklejonoSciezke(raw: string): boolean {
    const q = raw.trim().replace(/^["'`]+|["'`]+$/g, '');
    return /[\\/]/.test(q) && (/_otakos_muzyka/i.test(q) || /^[a-z]:[\\/]/i.test(q) || /^file:\/\//i.test(q));
}

/** Dopasowuje utwór po tytule i ścieżce względnej (wszystkie słowa muszą pasować). */
export function czyUtworPasuje(track: PrzeszukiwalnyUtwor, rawQuery: string): boolean {
    const oczyszczone = wyczyscZapytanieSciezki(rawQuery);
    if (!oczyszczone) return true;

    const znormZapytanie = normalizujTekst(oczyszczone);
    const tokeny = znormZapytanie
        .split(/[\s/]+/)
        .map(t => t.trim())
        .filter(Boolean);

    if (tokeny.length === 0) return true;

    const tytul = track.title ?? '';
    const plik = track.filename ?? '';
    const plikBezExt = plik.replace(ROZSZERZENIA_AUDIO, '');
    const tytulBezExt = tytul.replace(ROZSZERZENIA_AUDIO, '');

    const siano = normalizujTekst(
        `${tytul} ${tytulBezExt} ${plik} ${plikBezExt} ${plik.replace(/[_/\\]/g, ' ')}`
    );

    return tokeny.every(token => {
        if (siano.includes(token)) return true;
        const bezExt = token.replace(ROZSZERZENIA_AUDIO, '');
        return bezExt.length > 0 && bezExt !== token && siano.includes(bezExt);
    });
}

/** Zwraca nazwę podfolderu wewnątrz `_OtakOs_Muzyka` albo "katalog główny". */
export function folderUtworu(filename?: string): string {
    if (!filename) return '';
    const czyste = filename.replace(/\\/g, '/');
    const idx = czyste.lastIndexOf('/');
    if (idx <= 0) return 'katalog główny';
    return czyste.slice(0, idx);
}
