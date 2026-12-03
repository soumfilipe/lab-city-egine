// Utilidades compartilhadas pelos testes
const path = require('path');
const { simular } = require(path.join(__dirname, '..', 'engine.js'));
const CATALOGO = require(path.join(__dirname, '..', 'catalogo.json'));

const SEMENTES = [42, 7, 99, 123, 1, 2, 3, 4, 5, 6, 8, 9];

// cópia do catálogo com semente e ajustes "a.b.c=valor"
function catalogo(semente, ajustes = []) {
  const c = JSON.parse(JSON.stringify(CATALOGO));
  c.regras.semente = semente;
  for (const a of ajustes) {
    const [k, v] = a.split('='); const ks = k.split('.'); let o = c;
    for (const kk of ks.slice(0, -1)) o = o[kk];
    o[ks.at(-1)] = v === 'true' ? true : v === 'false' ? false : isNaN(+v) ? v : +v;
  }
  return c;
}

// cenários usados na suíte
function aplicarCenario(c, cenario) {
  if (cenario === 'juros') c.modificadores.find(m => m.id === 'bc_aperto').ativo = true;
  if (cenario === 'falta') { const r = c.populacao.regras.find(r => JSON.stringify(r).includes('"trabalho"')); if (r) r.qtd = 0.55; }
  return c;
}

// indicadores da população num dia
function populacao(H, i) {
  let p = 0, s = 0, e = 0, d = 0;
  for (const k of Object.keys(H.sat)) {
    const q = H.cap[k][i]; p += q; s += H.sat[k][i] * q;
    if (k.endsWith('|empregado')) e += q;
    if (k.endsWith('|desempregado')) d += q;
  }
  return { pop: p, bemEstar: s / p, desemprego: d / Math.max(e + d, 1e-9) };
}

const media = a => a.reduce((t, x) => t + x, 0) / a.length;

module.exports = { simular, catalogo, aplicarCenario, populacao, media, SEMENTES };
