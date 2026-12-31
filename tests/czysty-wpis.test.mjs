import test from 'node:test'; import assert from 'node:assert/strict'; import { czystyWpis as c } from '../services/CzystyWpis.js';
test('linie i akapity zostają, także z Windows', () => { assert.equal(c('Pierwsza\r\nDruga\r\n\r\nNowy akapit'), 'Pierwsza\nDruga\n\nNowy akapit'); assert.equal(c('a\n\n\n\n\nb'), 'a\n\nb'); });
test('Markdown: same znaczniki znikają', () => {
    assert.equal(c('## Tytuł\n**Iskra** i *światło*, ~~stare~~ `kod`\n* punkt\n---\n> cytat'), 'Tytuł\nIskra i światło, stare kod\n• punkt\n\ncytat');
    assert.equal(c('**Dwa\nwiersze**'), 'Dwa\nwiersze'); assert.equal(c('[Katedra](https://otakos.wtf)'), 'Katedra (https://otakos.wtf)');
});
test('LaTeX → znaki', () => {
    assert.equal(c('Iskra $\\rightarrow$ Słowo $\\to$ Świat'), 'Iskra → Słowo → Świat'); assert.equal(c('8 \\rightarrow \\infty'), '8 → ∞');
    assert.equal(c('$E = mc^2$, $x_{12}$, $$\\frac{a}{b} \\geq \\text{nic}$$'), 'E = mc², x₁₂, a/b ≥ nic'); assert.equal(c('\\(\\Omega\\)'), 'Ω');
});
test('zwykły tekst nietknięty', () => { for (const t of ['- Cześć! - powiedział.', 'kosztuje $5 albo $10', '2 * 3 * 4 = 24', 'F:\\to\\_OtakOs_Wymiar\\plik_a_b.txt', '#hasztag', '0.00G — *', 'snake_case_nazwa', '1. raz\n2. dwa']) assert.equal(c(t), t); });
test('drugie czyszczenie nic nie zmienia', () => { const x = c('# A\n**b** $\\alpha^2$\n+ c'); assert.equal(c(x), x); });
