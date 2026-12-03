// Indicadores de 400 dias com foco em moradia e incorporação.
// uso: node testes/moradia.js [cenario: padrao|juros|falta] [ajuste=valor ...]
const { simular, catalogo, aplicarCenario, populacao, media, SEMENTES } = require('./comum');

const [cenario = 'padrao', ...ajustes] = process.argv.slice(2);
const res = [];
for (const sem of SEMENTES) {
  const c = aplicarCenario(catalogo(sem, ajustes), cenario);
  const H = simular(c, { dias: 400 }), N = H.dias.length - 1, fam = Object.keys(H.sat);
  const pop = i => fam.reduce((t, k) => t + H.cap[k][i], 0);
  const prop = i => fam.filter(k => k.includes('proprietario')).reduce((t, k) => t + H.cap[k][i], 0) / pop(i);
  const lanc = H.eventos.find(e => e.nome.startsWith('Lançamento'));
  const ppi = +(c.regras.moradia?.pessoasPorImovel || 2.5), im = H.preco.imovel, al = H.preco.aluguel;
  res.push({ sem, ...populacao(H, N), prop0: prop(0), propF: prop(N), lanc: lanc ? lanc.dia : null, ocupMin: Math.min(...H.construcao.ocupacao), favela: H.construcao.favela[N],
    pa0: im[0] / (al[0] * 30 * ppi), paF: im[N] / (al[N] * 30 * ppi), falencias: H.eventos.filter(e => e.nome.startsWith('Falência')).length });
}
const f = k => media(res.map(r => r[k]));
console.log(`cenário ${cenario} · 400 dias · ${res.length} sementes`);
console.log(`bem-estar ${f('bemEstar').toFixed(2)} · população ${f('pop').toFixed(0)} · desemprego ${(100 * f('desemprego')).toFixed(1)}% · falências ${f('falencias').toFixed(1)}`);
console.log(`proprietários ${(100 * f('prop0')).toFixed(1)}% → ${(100 * f('propF')).toFixed(1)}% · favela no fim ${f('favela').toFixed(0)} pessoas · ocupação mínima ${f('ocupMin').toFixed(2)}`);
console.log(`1º lançamento (dia): ${res.map(r => r.lanc ?? '—').join(', ')}`);
console.log(`preço do imóvel em meses de aluguel: ${f('pa0').toFixed(0)} → ${f('paF').toFixed(0)}`);
