// Auditoria de cada bem: procura, atendimento, produção local, importação, exportação, perda e dias com falta.
// uso: node testes/auditoria-bens.js [dias] [ajuste=valor ...]
const { simular, catalogo } = require('./comum');

const [diasArg = '1000', ...ajustes] = process.argv.slice(2);
const D = +diasArg, INI = Math.min(100, Math.floor(D / 4)), acc = {};
for (const sem of [42, 7, 99, 1]) {
  const H = simular(catalogo(sem, ajustes), { dias: D, auditoria: true });
  for (const [g, a] of Object.entries(H.aud)) {
    const o = acc[g] = acc[g] || { zero: 0, falta: 0, dem: 0, vend: 0, prod: 0, imp: 0, exp: 0, perda: 0, est: 0, n: 0 };
    for (let i = INI; i < D; i++) {
      o.n++; o.dem += a.dem[i]; o.vend += a.vend[i]; o.prod += a.prod[i]; o.imp += a.imp[i]; o.exp += a.exp[i]; o.perda += a.perda[i]; o.est += a.est[i];
      if (a.dem[i] > 1e-6 && a.est[i] < 0.02 * a.dem[i]) o.zero++;
      if (a.dem[i] > 1e-6 && a.vend[i] < 0.95 * a.dem[i]) o.falta++;
    }
  }
}
console.log('bem'.padEnd(20), 'procura/d', 'atend', ' prod/d', ' imp/d', ' exp/d', 'perda/d', 'estoque', 'sem estoque', 'com falta');
const linhas = Object.entries(acc).map(([g, o]) => ({ g, ...o, f: o.falta / o.n }));
for (const o of linhas.sort((a, b) => b.f - a.f)) {
  const n = o.n;
  console.log(o.g.padEnd(20), (o.dem / n).toFixed(1).padStart(9), ((100 * o.vend / Math.max(o.dem, 1e-9)).toFixed(0) + '%').padStart(5), (o.prod / n).toFixed(1).padStart(7), (o.imp / n).toFixed(1).padStart(6), (o.exp / n).toFixed(1).padStart(6), (o.perda / n).toFixed(1).padStart(7), (o.est / n).toFixed(0).padStart(7), ((100 * o.zero / n).toFixed(0) + '%').padStart(11), ((100 * o.falta / n).toFixed(0) + '%').padStart(9));
}
