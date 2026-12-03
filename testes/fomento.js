// Compara a cidade sem política com o jogador fomentando indústrias novas.
// uso: node testes/fomento.js
const { simular, catalogo, populacao, media } = require('./comum');

const DIAS = 1800, POLITICAS = [['grafica', 3, 200], ['confeccao', 8, 200], ['agroindustria', 8, 400], ['metalurgica', 4, 450], ['universidade', 4, 100]];
for (const comPolitica of [false, true]) {
  const out = [];
  for (const sem of [42, 7, 99, 1, 2, 3]) {
    const c = catalogo(sem);
    if (comPolitica) for (const [alvo, valor, inicio] of POLITICAS) c.modificadores.push({ id: 'inv_' + alvo, nome: 'Investir em ' + alvo, tipo: 'investimento', alvo, valor, inicio, ativo: true });
    const H = simular(c, { dias: DIAS });
    const imp = i => media(H.comercio.valorImportado.slice(Math.max(0, i - 60), i + 1));
    out.push({ d700: { ...populacao(H, 699), imp: imp(699) }, fim: { ...populacao(H, DIAS - 1), imp: imp(DIAS - 1) } });
    if (comPolitica && sem === 42) for (const [a] of POLITICAS.slice(0, 4)) console.log(`  ${a}: capacidade ${[300, 500, 1000, DIAS - 1].map(i => H.cap[a][i].toFixed(1)).join(' → ')}`);
  }
  const m = (k, c) => media(out.map(o => o[k][c]));
  console.log(`${comPolitica ? 'com fomento' : 'sem política'}: dia 700 população ${m('d700', 'pop').toFixed(0)}, bem-estar ${m('d700', 'bemEstar').toFixed(2)}, importação ${m('d700', 'imp').toFixed(0)}/dia | dia ${DIAS} população ${m('fim', 'pop').toFixed(0)}, bem-estar ${m('fim', 'bemEstar').toFixed(2)}, importação ${m('fim', 'imp').toFixed(0)}/dia`);
}
