// Estabilidade de longo prazo: 12 sementes, vários marcos.
// uso: node testes/estabilidade.js [cenario: padrao|juros|falta] [dias] [ajuste=valor ...]
// exemplo: node testes/estabilidade.js padrao 1800 regras.limiarBemEstar=0.7
const { simular, catalogo, aplicarCenario, populacao, media, SEMENTES } = require('./comum');

const [cenario = 'padrao', diasArg = '1800', ...ajustes] = process.argv.slice(2);
const DIAS = +diasArg, MARCOS = [200, 400, 700, DIAS].filter((m, i, a) => m <= DIAS && a.indexOf(m) === i);
const detalhe = !!process.env.DETALHE;

const res = [];
for (const sem of SEMENTES) {
  const c = aplicarCenario(catalogo(sem, ajustes), cenario);
  const H = simular(c, { dias: DIAS });
  const pts = MARCOS.map(m => ({ ...populacao(H, m - 1), ipc: H.ipc[m - 1], pref: H.pref[m - 1] }));
  res.push(pts);
  if (detalhe) console.log(sem, pts.map(o => `${o.pop.toFixed(0)}/${o.bemEstar.toFixed(2)}/${o.ipc.toFixed(2)}/${(o.pref / 1e3).toFixed(0)}k/${(100 * o.desemprego).toFixed(0)}%`).join('  '));
}

console.log(`cenário ${cenario} · ${DIAS} dias · ${SEMENTES.length} sementes${ajustes.length ? ' · ' + ajustes.join(' ') : ''}`);
MARCOS.forEach((m, j) => {
  const col = k => res.map(r => r[j][k]);
  console.log(`dia ${String(m).padStart(4)}: população ${media(col('pop')).toFixed(0)} · bem-estar ${media(col('bemEstar')).toFixed(2)} (mín ${Math.min(...col('bemEstar')).toFixed(2)}) · IPC ${media(col('ipc')).toFixed(2)} · prefeitura ${(media(col('pref')) / 1e3).toFixed(0)}k · desemprego ${(100 * media(col('desemprego'))).toFixed(1)}%`);
});
