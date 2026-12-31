/**
 * 🧽 Czysty wpis (Suweren 2026-12-31): tekst wklejony z czatu niesie surowy Markdown i LaTeX (`**pogrubienie**`, `$\rightarrow$`).
 * `czystyWpis` zdejmuje same znaczniki, a słowa, linie i akapity zostawia. Czysty plik bez importów: bierze go most i Hub.
 * Ostrożnie: myślnik na początku linii to w polszczyźnie dialog (zostaje), `2 * 3`, ceny `$5` i ścieżki `C:\to` też zostają.
 */
const ZNAKI = {
    rightarrow: '→', to: '→', longrightarrow: '→', leftarrow: '←', gets: '←', leftrightarrow: '↔', uparrow: '↑', downarrow: '↓', Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', implies: '⇒', iff: '⇔', mapsto: '↦',
    infty: '∞', times: '×', cdot: '·', div: '÷', pm: '±', approx: '≈', neq: '≠', ne: '≠', leq: '≤', le: '≤', geq: '≥', ge: '≥', equiv: '≡', sim: '∼', propto: '∝', sum: '∑', prod: '∏', int: '∫', partial: '∂', nabla: '∇', sqrt: '√',
    in: '∈', notin: '∉', cup: '∪', cap: '∩', subset: '⊂', emptyset: '∅', forall: '∀', exists: '∃', oplus: '⊕', otimes: '⊗', circ: '∘', bullet: '•', star: '★', dots: '…', ldots: '…', cdots: '⋯', degree: '°', hbar: 'ħ',
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
    Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
};
const GORA = Object.fromEntries([...'0123456789+-n'].map((c, i) => [c, [...'⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ'][i]])), DOL = Object.fromEntries([...'0123456789+-'].map((c, i) => [c, [...'₀₁₂₃₄₅₆₇₈₉₊₋'][i]]));
const indeks = (mapa, znak) => (_, a, b) => { const t = a ?? b; return [...t].every((c) => mapa[c]) ? [...t].map((c) => mapa[c]).join('') : `${znak}${t}`; };
/** Wnętrze wzoru → zwykły tekst; nieznane polecenie zostaje samą nazwą. */
function wzor(t) {
    let s = t;
    for (let i = 0; i < 3; i++) s = s.replace(/\\(?:text|mathrm|mathbf|mathit|mathcal|mathbb|operatorname|textbf|textit)\s*\{([^{}]*)\}/g, '$1').replace(/\\d?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '$1/$2').replace(/\\sqrt\s*\{([^{}]*)\}/g, '√($1)');
    return s.replace(/\\(?:left|right)(?![a-zA-Z])/g, '').replace(/\\([a-zA-Z]+)/g, (_, n) => ZNAKI[n] ?? n).replace(/\\[,;:! ]/g, ' ').replace(/\\([%$#&_{}])/g, '$1')
        .replace(/\^(?:\{([^{}]*)\}|(\w))/g, indeks(GORA, '^')).replace(/_(?:\{([^{}]*)\}|(\w))/g, indeks(DOL, '_')).replace(/[{}]/g, '').replace(/[ \t]+/g, ' ').trim();
}
const toWzor = (t) => /\\[a-zA-Z]|[\^_{}]/.test(t) || /^[A-Za-z]$/.test(t.trim());

/** @param {unknown} surowy @returns {string} */
export function czystyWpis(surowy) {
    let t = String(surowy ?? '').replace(/\r\n?/g, '\n').replace(/[\u200b\ufeff]/g, '');
    // LaTeX: $$…$$, \[…\], \(…\), $…$ (tylko gdy środek wygląda na wzór), samotne \rightarrow między spacjami
    t = t.replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)/g, (_, a, b, c) => wzor(a ?? b ?? c))
        .replace(/\$([^$\n]{1,200})\$/g, (c, a) => (toWzor(a) ? wzor(a) : c))
        .replace(/(?<=^|\s)\\([a-zA-Z]+)(?=$|[\s.,;:!?])/g, (c, n) => ZNAKI[n] ?? c);
    // Markdown w liniach
    t = t.split('\n').filter((l) => !/^\s*(```|~~~)/.test(l)).map((l) => (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l) ? '' : l
        .replace(/^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/, '$1').replace(/^\s{0,3}(>\s?)+/, '').replace(/^(\s*)[*+]\s+(?=\S)/, '$1• ').replace(/\s+$/, ''))).join('\n');
    // Markdown w zdaniu
    t = t.replace(/!\[([^\]\n]*)\]\([^)\s]*\)/g, '$1').replace(/\[([^\]\n]+)\]\((https?:[^)\s]+)\)/g, (_, n, u) => (n === u ? u : `${n} (${u})`))
        .replace(/\*\*\*(?=\S)([^*\n]+?)(?<=\S)\*\*\*/g, '$1').replace(/\*\*(?=\S)([\s\S]+?)(?<=\S)\*\*/g, '$1').replace(/(?<![\p{L}\p{N}_])__(?=\S)([^\n]+?)(?<=\S)__(?![\p{L}\p{N}_])/gu, '$1').replace(/~~(?=\S)([^\n]+?)(?<=\S)~~/g, '$1')
        .replace(/(?<![\p{L}\p{N}*])\*(?=[^\s*])([^*\n]+?)(?<=[^\s*])\*(?![\p{L}\p{N}*])/gu, '$1').replace(/`([^`\n]+)`/g, '$1').replace(/\\([*#`~])/g, '$1');
    return t.replace(/\n{3,}/g, '\n\n').replace(/^\n+/, '').trim();
}

/**
 * Schowek bywa sklejony: strona kładzie do zwykłego tekstu jedną linię, a akapity są tylko w HTML-u („…MaszynyGrawitacja:”).
 * Gdy zwykły tekst nie ma podziałów, a HTML ma bloki, bierzemy tekst z HTML-a. Działa w przeglądarce (DOMParser nie odpala skryptów).
 */
export function tekstZeSchowka(zwykly, html) {
    const t = String(zwykly ?? '');
    if (/\n/.test(t.trim()) || !/<(br|p|div|li|h[1-6]|blockquote|tr)\b/i.test(String(html ?? '')) || typeof DOMParser === 'undefined') return t;
    const BLOK = /^(P|DIV|LI|H[1-6]|BLOCKQUOTE|TR|UL|OL|SECTION|ARTICLE|PRE)$/, AKAPIT = /^(P|H[1-6]|BLOCKQUOTE|UL|OL)$/;
    let w = '';
    const dodaj = (ile) => { if (!w.trim()) return; const jest = /\n*$/.exec(w)[0].length; w += '\n'.repeat(Math.max(0, ile - jest)); };
    const idz = (n) => {
        if (n.nodeType === 3) { const x = n.nodeValue.replace(/\s+/g, ' '); w += /\n$/.test(w) || !w ? x.replace(/^ /, '') : x; return; }
        if (n.nodeType !== 1 || /^(STYLE|SCRIPT|HEAD|TEMPLATE)$/.test(n.tagName)) return;
        if (n.tagName === 'BR') { w += '\n'; return; }
        const wPunkcie = n.parentElement?.tagName === 'LI' && n === n.parentElement.firstElementChild, ile = wPunkcie ? 0 : AKAPIT.test(n.tagName) && n.parentElement?.tagName !== 'LI' ? 2 : BLOK.test(n.tagName) ? 1 : 0;
        if (ile) dodaj(ile);
        if (n.tagName === 'LI') w += '• ';
        n.childNodes.forEach(idz);
        if (ile) dodaj(ile);
    };
    idz(new DOMParser().parseFromString(String(html), 'text/html').body);
    return w.trim() || t;
}
