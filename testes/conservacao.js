// Conservação do dinheiro: a soma de todos os saldos da cidade (caixas, prefeitura, menos o saldo dos financiamentos)
// só muda pelos fluxos com o mundo de fora. Transferências internas e crédito não mudam a soma.
// O teste mede, por dia, o dinheiro que apareceu ou sumiu sem origem (resíduo).
// uso: node testes/conservacao.js [dias] [cenario] [ajuste=valor ...]   (SEMENTES=42,7 para rodar só algumas)
const { simular, catalogo, aplicarCenario, SEMENTES } = require('./comum');
const [diasArg = '1800', cenario = 'padrao', ...ajustes] = process.argv.slice(2);
const D = +diasArg, sementes = process.env.SEMENTES ? process.env.SEMENTES.split(',').map(Number) : SEMENTES;
const LIMITE = 1e-6; // resíduo tolerado por dia, como fração do dinheiro da cidade (arredondamento)
let pior = { r: 0 }, diasRuins = 0, totalDias = 0; const motivos = {}, porEtapa = {};
for (const sem of sementes) {
  const H = simular(aplicarCenario(catalogo(sem, ajustes), cenario), { dias: D, auditoria: true });
  H.razao.forEach((r, i) => {
    totalDias++;
    const tot = Object.values(r.residuo).reduce((t, v) => t + v, 0), rel = Math.abs(tot) / Math.max(Math.abs(r.M), 1);
    if (rel > LIMITE) { diasRuins++; for (const [k, v] of Object.entries(r.residuo)) porEtapa[k] = (porEtapa[k] || 0) + v; }
    if (rel > pior.r) pior = { r: rel, v: tot, sem, dia: i + 1 };
    for (const [k, v] of Object.entries(r.motivos)) motivos[k] = (motivos[k] || 0) + v / (D * sementes.length);
  });
}
console.log(`conservação do dinheiro · ${cenario} · ${D} dias · ${sementes.length} sementes`);
console.log('fluxos com o mundo de fora (média por dia): ' + Object.entries(motivos).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(' · '));
console.log(`dias com dinheiro sem origem: ${diasRuins} de ${totalDias}`);
if (pior.r > 0) console.log(`pior dia: semente ${pior.sem}, dia ${pior.dia}, resíduo ${pior.v.toFixed(2)} (${(100 * pior.r).toExponential(1)}% do dinheiro)`);
if (diasRuins) console.log('resíduo nos dias ruins, por etapa (as etapas se compensam no mesmo dia; vale o total): ' + Object.entries(porEtapa).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(' · '));
process.exitCode = diasRuins ? 1 : 0;
