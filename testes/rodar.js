// Roda a suíte principal: estabilidade nos três cenários e moradia.
// uso: node testes/rodar.js   (leva alguns minutos)
const { execFileSync } = require('child_process');
const path = require('path');
const t = f => path.join(__dirname, f);
const rodar = (arq, args) => { console.log(`\n=== ${arq} ${args.join(' ')}`); console.log(execFileSync('node', [t(arq), ...args], { encoding: 'utf8' }).trim()); };

rodar('conservacao.js', ['700', 'padrao']);
rodar('estabilidade.js', ['padrao', '1800']);
rodar('estabilidade.js', ['juros', '1800']);
rodar('estabilidade.js', ['falta', '700']);
rodar('moradia.js', ['padrao']);
