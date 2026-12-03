// Motor de simulação genérico: bens, receitas, arquétipos, políticas, eventos, tecnologias e população por atributos
// População por atributos: dimensões + regras por atributo viram, por dentro, um grupo por combinação permitida
function filtra(attrs, filtro) { for (const [d, vals] of Object.entries(filtro || {})) if (vals && [].concat(vals).length && ![].concat(vals).includes(attrs[d])) return false; return true; }
function expandirPopulacao(cat) {
  const P = cat.populacao; if (!P) return cat;
  const dims = P.dimensoes || [];
  let combos = [{}];
  for (const d of dims) combos = combos.flatMap(c => d.valores.map(v => ({ ...c, [d.id]: v.id })));
  const ok = c => (P.restricoes || []).every(r => !filtra(c, r.quando) || filtra(c, r.apenas));
  const idDe = c => 'p:' + dims.map(d => c[d.id]).join('|');
  const nomeDe = c => dims.map(d => (d.valores.find(v => v.id === c[d.id]) || {}).nome || c[d.id]).join(' · ');
  const base = combos.filter(ok).map(c => ({ id: idDe(c), nome: nomeDe(c), attrs: c }));
  // vínculo de emprego: quem trabalha vira dois grupos, empregado e desempregado; quem não trabalha fica "fora"
  const EMP = !!(cat.regras || {}).empregos;
  const trabDe = attrs => { for (const r of P.regras || []) if (r.ativo !== false && r.tipo === 'trabalho' && filtra(attrs, r.quando)) return r.bem; return null; };
  const VN = { empregado: 'Empregado', desempregado: 'Desempregado', fora: 'Fora do mercado de trabalho' };
  const cels = [], variante = {}; // variante[idBase] = { empregado, desempregado } ou { fora }
  for (const c of base) {
    const g = EMP ? trabDe(c.attrs) : null;
    if (!g) { const cc = { ...c, attrs: EMP ? { ...c.attrs, vinculo: 'fora' } : c.attrs }; cels.push(cc); variante[c.id] = { fora: cc.id }; continue; }
    variante[c.id] = {};
    for (const v of ['empregado', 'desempregado']) { const cc = { id: c.id + '|' + v, nome: c.nome + ' · ' + VN[v], attrs: { ...c.attrs, vinculo: v }, base: c.id, trabalho: g }; cels.push(cc); variante[c.id][v] = cc.id; }
  }
  const ids = new Set(cels.map(c => c.id));
  // destino de uma mudança de atributos: mantém o vínculo se continua no mesmo trabalho; se muda de área (ou entra no mercado), começa desempregado
  const destino = (o, attrs) => { const b = idDe(attrs), v = variante[b]; if (!v) return null; if (v.fora) return v.fora; const gd = cels.find(c => c.id === v.empregado).trabalho; return o.attrs.vinculo && o.attrs.vinculo !== 'fora' && o.trabalho === gd ? v[o.attrs.vinculo] : v.desempregado; };
  const grupoCels = g => { const gr = (P.grupos || []).find(x => x.id === g); return gr ? cels.filter(c => filtra(c.attrs, gr.quando)).map(c => c.id) : null; };
  const receitas = [], arqs = [];
  for (const c of cels) {
    const regras = (P.regras || []).filter(r => r.ativo !== false && filtra(c.attrs, r.quando));
    const ins = {}; let produz = null, qtd = 0, imoveis = 0, dependeDe = [];
    for (const r of regras) {
      if (r.tipo === 'consumo' && +r.fracaoRenda > 0) { const k = r.bem + '|' + (r.papel || 'opcional') + '|renda'; ins[k] = (ins[k] || 0) + +r.fracaoRenda; } // gasto proporcional à renda (a quantidade se ajusta ao preço)
      else if (r.tipo === 'consumo') { const k = r.bem + '|' + (r.papel || 'essencial'); ins[k] = (ins[k] || 0) + +r.qtd; }
      else if (r.tipo === 'trabalho') { if (!produz) produz = r.bem; if (produz === r.bem) qtd += +r.qtd; }
      else if (r.tipo === 'imoveis') imoveis += +r.qtd;
      else if (r.tipo === 'sustentado') dependeDe = cels.filter(o => o.id !== c.id && filtra(o.attrs, r.por)).map(o => o.id);
    }
    const rid = 'r:' + c.id;
    receitas.push({ id: rid, nome: 'Vida: ' + c.nome, produz, qtdProduzida: qtd, insumos: Object.entries(ins).map(([k, q]) => { const [bem, papel, renda] = k.split('|'); return renda ? { bem, qtd: 0, papel, fracaoRenda: q } : { bem, qtd: q, papel }; }) });
    const ini = (P.inicial || []).filter(i => dims.every(d => i.atributos[d.id] === c.attrs[d.id]));
    const e0 = c.trabalho ? (c.attrs.vinculo === 'empregado' ? +(cat.regras.empregoInicial ?? 0.95) : 1 - +(cat.regras.empregoInicial ?? 0.95)) : 1;
    const pessoas = e0 * ini.reduce((t, i) => t + +i.pessoas, 0), caixa = e0 * ini.reduce((t, i) => t + +i.pessoas * +(i.caixaPorPessoa || 0), 0);
    const vinc = c.trabalho ? { vinculo: c.attrs.vinculo === 'empregado' ? 'E' : 'D', bemTrabalho: c.trabalho, gemeo: variante[c.base][c.attrs.vinculo === 'empregado' ? 'desempregado' : 'empregado'] } : {};
    arqs.push({ id: c.id, nome: c.nome, categoria: 'familia', receitas: [rid], capacidadeInicial: pessoas, caixaInicial: caixa, investimento: dependeDe.length ? 0 : +(P.migracao ?? 0.001), depreciacao: 0, crescimento: 0, imoveis, dependeDe, attrs: c.attrs, ...vinc });
  }
  // grupos nomeados viram listas de células nos alvos de políticas, eventos e donos de empresas
  const expAlvo = (lista, campo) => lista.flatMap(m => { const g = grupoCels(m[campo]); return g ? g.map(id => ({ ...m, [campo]: id, id: m.id + ':' + id })) : [m]; });
  const fluxos = [];
  for (const t of P.transicoes || []) {
    const base = { nome: t.nome, ativo: t.ativo, taxa: t.taxa, condicao: t.condicao, condBem: t.condBem, condValor: t.condValor, custo: t.custo, compra: t.compra, vantagemRenda: t.vantagemRenda, tecnologia: t.tecnologia, fatorTecnologia: t.fatorTecnologia, grupo: t.id };
    const origens = cels.filter(c => filtra(c.attrs, t.quando));
    if (t.tipo === 'nascimento') { const dest = destino({ attrs: {} }, { ...t.cria }); if (ids.has(dest)) fluxos.push({ ...base, id: t.id, tipo: 'nascimento', de: origens.map(c => c.id), para: dest }); }
    else if (t.tipo === 'saida') origens.forEach(c => fluxos.push({ ...base, id: t.id + ':' + c.id, tipo: 'saida', de: [c.id], para: null }));
    else origens.forEach(c => { const dest = destino(c, { ...c.attrs, ...(t.muda || {}) }); if (ids.has(dest) && dest !== c.id) fluxos.push({ ...base, id: t.id + ':' + c.id, tipo: 'transicao', de: [c.id], para: dest }); });
  }
  return { ...cat,
    arquetipos: cat.arquetipos.filter(a => a.categoria !== 'familia').map(a => { const g = a.dono && grupoCels(a.dono); return g ? { ...a, dono: g } : a; }).concat(arqs),
    receitas: cat.receitas.concat(receitas),
    modificadores: expAlvo(cat.modificadores || [], 'alvo'),
    eventos: expAlvo(cat.eventos || [], 'alvo'),
    fluxos, celulas: cels };
}
function simular(catOrig, opts = {}) {
  const cat = expandirPopulacao(catOrig);
  const R = cat.regras, T = opts.dias || R.dias || 180;
  // partida aquecida: a cidade roda B dias antes do dia 1 (políticas que começam depois do dia 1 ficam de fora); o histórico começa no dia 1
  const B = Math.max(0, Math.round(+(opts.aquecimento ?? R.aquecimentoDias ?? 0)));
  let s = (R.semente || 1) % 2147483647; if (s <= 0) s += 2147483646;
  const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const bens = {}; cat.bens.forEach(b => bens[b.id] = b);
  const recs = {}; cat.receitas.forEach(r => recs[r.id] = r);
  const preco = {}, estoque = {}, prodOntem = {}, markup = {}, demOntem = {};
  const DISP = Math.max(0, +(cat.regras.disponibilidadeDias || 0)), fillEsp = {}; // empresas escolhem a receita olhando se conseguem comprar os insumos essenciais (dias de memória; 0 = ignoram)
  cat.bens.forEach(b => { preco[b.id] = b.gratuito ? 0 : +b.precoInicial; estoque[b.id] = +b.estoqueInicial || 0; prodOntem[b.id] = 0; });
  const tech = {}, techHist = {}; (cat.tecnologias || []).forEach(t => { tech[t.id] = +t.nivelInicial || 0; techHist[t.id] = []; });
  const disponivel = r => r && (!r.tecnologia || (tech[r.tecnologia] || 0) >= +(r.nivelMinimo || 0));
  const ats = cat.arquetipos.map(a => ({ a, cap: +a.capacidadeInicial || 0, caixa: +a.caixaInicial || 0, mix: {}, m: 0, prodOntem: {}, prodHoje: {}, rendaDia: 0, receitaOntem: 0, atend: {}, sat: 1 }));
  const porId = {}; ats.forEach(x => porId[x.a.id] = x);
  ats.forEach(x => { if (x.a.categoria === 'familia' && x.a.attrs?.moradia === 'proprietario') x.inq = porId[x.a.id.replace('|proprietario', '|inquilino')] || null; }); // retomada do imóvel: o grupo de inquilinos equivalente
  let pref = +R.caixaInicial, ipc = 1, custoVida = 0, custoVidaRef = 0;
  // bancos: caixa positivo é depósito, negativo é empréstimo; parte do mercado migra para quem cobra menos ou paga mais
  const bancos = ats.filter(x => x.a.categoria === 'banco');
  const parte = { emp: {}, dep: {} }; bancos.forEach(b => { parte.emp[b.a.id] = 1 / bancos.length; parte.dep[b.a.id] = 1 / bancos.length; });
  const media = (o, k) => bancos.reduce((t, b) => t + (o[b.a.id] || 0) * +(b.a[k] || 0), 0);
  const travado = b => !b.a.publico && b.caixa < +(b.a.capitalMinimo || 0) * Math.max(1, b.emprestado || 0);
  const parAnt = {}, fillAnt = {}; let rcl = 0, lrfRazao = 0, salPub = 1; // paridade de importação de ontem; receita corrente líquida média (para a LRF)
  let crunch = 1, taxaB = 0, rEmp = 0, rFam = 0, rPref = 0, rDep = 0, rHip = 0, retomadasDia = 0; // custoVidaRef: custo de vida do dia 1, âncora do teto de salário
  // mercado de trabalho com vínculos: empregadores têm empregados (pessoas) e salário médio de contrato por área
  const EMP = !!R.empregos && ats.some(x => x.a.vinculo);
  const lab = new Set(EMP ? ats.filter(x => x.a.vinculo).map(x => x.a.bemTrabalho) : []);
  const empregadores = ats.filter(x => x.a.categoria === 'empresa' || x.a.categoria === 'publico');
  const celE = {}, celD = {}, upp = {}, vagasT = {}, desempT = {}, prodEsp = {};
  if (EMP) {
    for (const g of lab) { celE[g] = []; celD[g] = []; }
    for (const x of ats) if (x.a.vinculo) { (x.a.vinculo === 'E' ? celE : celD)[x.a.bemTrabalho].push(x); x.gemeo = null; }
    for (const x of ats) if (x.a.vinculo) x.gemeo = porId[x.a.gemeo];
    for (const x of empregadores) { x.vinc = {}; x.sal = {}; x.cvRef = {}; x.precisa = {}; x.fillLab = {}; }
  }
  let empIni = false, corteFPM = null, satOntem = 0.8, qualidade = 1, despesaMedia = 0, urbPed = 0;
  // tesouro por secretarias: cada uma tem um fundo; a receita própria (impostos municipais + transferências constitucionais) é repartida pelo orçamento, com mínimos vinculados
  const SECS = (cat.secretarias || []).length ? cat.secretarias : [{ id: 'geral', nome: 'Geral' }], TES = cat.tesouro || {};
  const secPadrao = SECS.some(s => s.id === 'administracao') ? 'administracao' : SECS[0].id;
  const sec = {}; for (const s of SECS) sec[s.id] = { fundo: 0, gastoHoje: 0, gastoMedio: 0, aust: 1, baseAcum: 0, proprioAcum: 0 };
  let reservaC = 0, austTes = 1, usandoReserva = false, transfSec = {};
  // construção civil: ampliações viram obras encomendadas (obra + máquinas, ou imóveis prontos); a capacidade só entra quando a obra termina
  const CC = cat.construcao || {}, bObra = CC.bemObra && bens[CC.bemObra] ? CC.bemObra : null, bMaq = CC.bemMaquinas && bens[CC.bemMaquinas] ? CC.bemMaquinas : null, bImov = CC.bemImovel && bens[CC.bemImovel] ? CC.bemImovel : null;
  const CONS = !!bObra;
  const reqPorCap = a => { const ce = +(a.custoExpansao || 0), r = {}; if (!CONS || !(ce > 0) || a.semObra) return null; // quem constrói (ou fabrica material) se amplia com a própria mão de obra
    if (a.compraImovel && bImov) r[bImov] = +(a.imovelPorCap ?? ce / Math.max(+bens[bImov].precoInicial || 1, 1e-9));
    else { r[bObra] = +(a.obraPorCap ?? ce * +(CC.fracObra ?? 0.6) / Math.max(+bens[bObra].precoInicial || 1, 1e-9)); if (Array.isArray(CC.maquinas) && CC.maquinas.length) { // máquinas por tipo (simples, complexas, perigosas): a fração de cada uma no custo de ampliar; o arquétipo pode ter a sua mistura
        const mix = a.mixMaquinas || Object.fromEntries(CC.maquinas.map(m => [m.bem, +m.frac]));
        for (const [g, fr] of Object.entries(mix)) if (bens[g] && +fr > 0) r[g] = ce * +fr / Math.max(+bens[g].precoInicial || 1, 1e-9); }
      else if (bMaq) r[bMaq] = +(a.maquinasPorCap ?? ce * +(CC.fracMaquinas ?? 0.3) / Math.max(+bens[bMaq].precoInicial || 1, 1e-9)); }
    return r; };
  const custoReq = (r, cap) => Object.entries(r).reduce((t, [g, q]) => t + q * cap * preco[g], 0);
  let sobreprecoDia = 0;
  // moradia: aluguel por vacância, contratos com reajuste anual, favela quando falta moradia formal
  const MOR = R.moradia || {}, bAlug = cat.bens.find(b => b.mercadoVacancia)?.id || null, MV = bAlug ? bens[bAlug].mercadoVacancia : {};
  // incorporação: lançamentos (aposta no preço futuro), terreno limitado pelo plano diretor, vendas na planta
  const INC = R.incorporacao || {}, TER = R.terreno || {};
  let carteira = 0, lotesUsados = -1, zoneamento = +(TER.zoneamento || 0), precoTerreno = +(TER.precoBase || 0), absorcao = 0, precoEsp = 0, pendentes = [], lancamentos = 0, alugEsp = 0, precoAlvo = 0; const alugHist = [];
  const unidadesFormais = () => ats.reduce((t, x) => t + ((x.a.receitas || []).some(id => recs[id]?.produz === bAlug) ? x.cap : 0), 0) + ats.reduce((t, x) => t + (x.a.categoria === 'familia' && x.a.attrs?.moradia === 'proprietario' ? x.cap : 0), 0) / +(MOR.pessoasPorImovel ?? 2.5);
  let desigualdade = 0, desempregoGeral = 0;
  let favela = +(MOR.favelaInicial || 0), aluguelMercado = bAlug ? +bens[bAlug].precoInicial : 0, cvAluguel = 0, ocupFormal = 1, capFormal = 0, informalVend = 0;
  // abre (ou amplia) uma obra; obras públicas passam por licitação: atraso para começar e chance de sobrepreço
  const abrirObra = (x, cap, d, nome, pagaPref = false) => {
    const r = reqPorCap(x.a); if (!r) return false;
    x.obras = x.obras || [];
    let o = x.obras.find(o => (!o.publica || o.inicio > d) && !!o.pagaPref === !!pagaPref);
    if (!o) { o = { cap: 0, rest: {}, total: {}, inicio: d, sobre: 0, publica: x.a.categoria === 'publico', pagaPref: !!pagaPref && x.a.categoria !== 'publico', nome: nome || x.a.nome, parada: false };
      if (o.publica) { const L = CC.licitacao || {}, dmin = +(L.diasMin ?? 20), dmax = +(L.diasMax ?? 60); o.inicio = d + Math.round(dmin + (dmax - dmin) * rnd()); if (rnd() < +(L.probSobrepreco ?? 0)) o.sobre = +(L.sobreprecoMax ?? 0.3) * (0.2 + 0.8 * rnd());
        H.eventos.push({ dia: d, nome: `Licitação aberta: ${o.nome}${o.sobre ? ` (sobrepreço de ${Math.round(o.sobre * 100)}%)` : ''}, obra começa no dia ${o.inicio}`, alvo: x.a.nome }); }
      x.obras.push(o); }
    o.cap += cap; for (const [g, q] of Object.entries(r)) { o.rest[g] = (o.rest[g] || 0) + q * cap; o.total[g] = (o.total[g] || 0) + q * cap; }
    return true; };
  const secDe = id => { const s = id && sec[id] ? id : secPadrao; return s; };
  const gs = (s, v) => { sec[secDe(s)].gastoHoje += v; };
  const austDe = s => Math.min(sec[secDe(s)].aust, 1);
  const fmtN = v => (Math.round(v * 10) / 10).toLocaleString('pt-BR');
  const somaCap = l => l.reduce((t, x) => t + x.cap, 0);
  // custo da mão de obra para quem emprega: o salário dos contratos, não o de mercado
  const prX = (x, g) => x.vinc && lab.has(g) && (x.vinc[g] || 0) > 1e-9 ? x.sal[g] : pr(g);
  // move pessoas entre o grupo empregado e o desempregado (levam o caixa por pessoa)
  // financiamento imobiliário: saldo devedor de cada grupo (fora do caixa), com prazo médio restante; quem muda de grupo leva a sua parte
  const levaHip = (de, para, q) => { if (!(de.hip > 0) || !(q > 0) || !(de.cap > 0)) return 0; const h = de.hip * Math.min(1, q / de.cap); de.hip -= h; if (para) { const n0 = para.hip > 0 ? para.hipN : 0; para.hipN = (n0 * (para.hip || 0) + (de.hipN || 0) * h) / ((para.hip || 0) + h); para.hip = (para.hip || 0) + h; } return h; };
  const novoHip = (x, F, n) => { if (!(F > 0)) return; x.hipN = ((x.hipN || 0) * (x.hip || 0) + n * F) / ((x.hip || 0) + F); x.hip = (x.hip || 0) + F; };
  const moverVinculo = (de, q) => { const tot = somaCap(de); if (!(tot > 0) || !(q > 0)) return; q = Math.min(q, tot); for (const x of de) { const qx = q * x.cap / tot, pc = x.caixa / Math.max(x.cap, 1e-9); levaHip(x, x.gemeo, qx); x.cap -= qx; x.caixa -= pc * qx; x.gemeo.cap += qx; x.gemeo.caixa += pc * qx; } };
  // receita inicial: a primeira disponível; produção de ontem estimada (partida aquecida)
  for (const x of ats) {
    const r = (x.a.receitas || []).map(id => recs[id]).find(disponivel); if (!r) continue;
    x.mix[r.id] = 1;
    if (r.produz && bens[r.produz] && x.a.vinculo !== 'D') { const q = x.cap * +r.qtdProduzida * (x.a.categoria === 'empresa' ? 0.9 : 1); x.prodOntem[r.produz] = q; prodOntem[r.produz] += q; }
  }
  // tamanho de referência de cada receita para a economia de escala
  const capReceita = rid => ats.reduce((t, x) => t + x.cap * (x.mix[rid] || 0), 0);
  const capRef = {}; cat.receitas.forEach(r => capRef[r.id] = Math.max(1, capReceita(r.id)));
  const H = { dias: [], preco: {}, cap: {}, caixa: {}, pref: [], ipc: [], sat: {}, tech: {}, receita: {}, mix: {}, eventos: [], fin: [], renda: {}, fluxos: {}, custoVida: [], celulas: cat.celulas || [], taxaBasica: [], juros: { empresa: [], familia: [], deposito: [] }, divida: { empresas: [], familias: [], prefeitura: [] }, fatiaEmp: {}, emprego: {}, tesouro: { central: [], reserva: [], secretarias: {} }, comercio: { importacao: {}, exportacao: {}, precoMundial: {}, valorImportado: [], valorExportado: [], turismo: [], fpm: [], previdencia: [], uso: {}, capacidade: {} } };
  cat.bens.forEach(b => H.preco[b.id] = []);
  ats.forEach(x => { const id = x.a.id; H.cap[id] = []; H.caixa[id] = []; H.receita[id] = []; H.mix[id] = []; if (x.a.categoria === 'familia') { H.sat[id] = []; H.renda[id] = []; } });
  Object.keys(tech).forEach(k => H.tech[k] = []);
  (cat.fluxos || []).forEach(f => H.fluxos[f.id] = []);
  const mods = (cat.modificadores || []).filter(m => m.ativo); const secArq = {}; for (const a of cat.arquetipos) secArq[a.id] = a.secretaria;
  const bensFamilia = new Set(ats.filter(x => x.a.categoria === 'familia').flatMap(x => (x.a.receitas || []).map(id => recs[id]?.produz).filter(Boolean)));
  const consumidos = new Set(((cat.populacao || {}).regras || []).filter(r => r.ativo !== false && r.tipo === 'consumo').map(r => r.bem)); if (!consumidos.size) cat.bens.forEach(b => consumidos.add(b.id));
  // comércio exterior: preço mundial por bem, rotas = mercado de fora × modal (com capacidade da infraestrutura), uma empresa de comércio exterior importa
  const COM = cat.comercio || {}, modais = cat.modais || [], pracas = cat.pracas || [];
  const trad = cat.bens.filter(b => b.comercio && (b.comercio.importavel || b.comercio.exportavel));
  const importador = ats.find(x => x.a.categoria === 'comercio'); if (importador) importador.custoImp = {};
  const zW = {}, choque = {}, oport = {}, expQ = {}, impQ = {}, cong = {}, pipeline = [], custoMedio = {}, impEst = {};
  const gauss = () => { const u = Math.max(rnd(), 1e-12), v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const pw = g => +bens[g].comercio.precoMundial * Math.exp(zW[g] || 0) * (choque[g] ? 1 + (choque[g].f - 1) * Math.exp(-choque[g].t / 60) : 1) * (oport[g] ? oport[g].f : 1);
  const capModal = m => prodOntem[m.bemCapacidade] || 0;
  let usoHoje = {};
  // rotas possíveis de um bem: modais que levam a sua carga × mercados com distância por esse modal
  const bensEssenciais = new Set(cat.receitas.flatMap(r => r.insumos.filter(i => i.papel === 'essencial').map(i => i.bem))); // insumos essenciais de alguém: têm prioridade na logística
  const fatorComb = () => { const fc = COM.combustivel; if (!fc || !bens[fc.bem]) return 1; const p0 = +bens[fc.bem].precoInicial || 1; return 1 + +(fc.peso ?? 0.35) * (preco[fc.bem] / p0 - 1); };
  const rotas = g => { const c = bens[g].comercio, out = []; for (const m of modais) { if (!(m.cargas || []).includes(c.carga)) continue; for (const p of pracas) { if (c.pracas && c.pracas.length && !c.pracas.includes(p.id)) continue; const dist = p.distancias?.[m.id]; if (dist == null || dist === '') continue; const k = cong[m.id] || 0; const ctl = c.controlado || null; // produto controlado: licença (atraso) e taxa de fiscalização; o combustível pesa no frete
        out.push({ m, p, dist: +dist, frete: +m.freteKm * +dist * (1 + k) * fatorComb() * Math.max(+(c.pesoFrete ?? 1), 0) + (ctl ? +(ctl.taxa || 0) * +(c.precoMundial || 0) : 0), prazo: Math.round(+dist / Math.max(+m.velocidade, 1e-9) * (1 + 2 * k)) + (ctl ? +(ctl.atrasoDias || 0) : 0), aj: +(p.ajustePreco ?? 1) }); } } return out; };
  // ocupa capacidade das rotas, da primeira (melhor) para a última
  // a capacidade vale para cada sentido: o que entra (importação, turistas) não disputa com o que sai (exportação)
  let sentido = 'entrada', usoDir = {};
  // a capacidade do modal é em carga (peso): um bem pesado ocupa mais
  const pesoDe = g => COM.pesoNaCapacidade === false ? 1 : Math.max(+(bens[g]?.comercio?.pesoFrete ?? 1), 1e-6);
  const ocupar = (rs, q, g) => { const pf = g ? pesoDe(g) : 1, got = []; for (const r of rs) { if (q <= 1e-9) break; const k = r.m.id + '|' + sentido, livre = Math.max(0, capModal(r.m) - (usoDir[k] || 0)) / pf, t = Math.min(q, livre); if (t > 1e-9) { usoDir[k] = (usoDir[k] || 0) + t * pf; usoHoje[r.m.id] = Math.max(usoHoje[r.m.id] || 0, usoDir[k]); got.push({ r, q: t }); q -= t; } } return got; };
  const modVal = (tipo, alvo, d, ext) => mods.filter(m => m.tipo === tipo && m.alvo === alvo && Math.max(d, 1) >= +m.inicio && (!m.fim || Math.max(d, 1) <= +m.fim) && (ext === undefined || (m.fonte === 'externa') === ext)).reduce((t, m) => t + +m.valor, 0);
  const pr = g => (bens[g] ? preco[g] : 0);
  const escala = r => clamp((capReceita(r.id) / capRef[r.id]) ** -(+r.escala || 0), 0.5, 1.5);
  // dinheiro de obras, custo fixo e investimento público vira renda de quem trabalha
  const pagarTrabalho = v => {
    const fam = ats.filter(x => x.a.categoria === 'familia' && Object.values(x.prodOntem).some(q => q > 0));
    const tot = fam.reduce((t, x) => t + Object.values(x.prodOntem).reduce((a, b) => a + b, 0), 0); if (!tot) return;
    fam.forEach(x => { const p = v * Object.values(x.prodOntem).reduce((a, b) => a + b, 0) / tot; x.caixa += p; x.rendaDia += p; x.receitaOntem += p; });
  };
  const papelEss = p => p === 'essencial' || p === 'assinatura';
  const porCap = p => p === 'manutencao' || p === 'assinatura';

  // razão do dinheiro (auditoria): soma de todos os saldos da cidade (caixas, prefeitura, menos o saldo dos financiamentos imobiliários).
  // Transferências entre contas da cidade e o crédito (saldo negativo) não mudam essa soma; só fluxos com o mundo de fora mudam.
  const RZ = opts.auditoria ? { M() { let m = pref; for (const x of ats) m += x.caixa - (x.hip || 0); return m; }, comeca() { this.ult = this.M(); this.passo = 'início'; this.dia = {}; this.fora = {}; this.motivos = {}; },
    ext(v, motivo) { this.fora[this.passo] = (this.fora[this.passo] || 0) + v; this.motivos[motivo] = (this.motivos[motivo] || 0) + v; },
    marca(p) { const m = this.M(); this.dia[this.passo] = (this.dia[this.passo] || 0) + m - this.ult; this.ult = m; this.passo = p; } } : null;
  for (let d = 1 - B; d <= T; d++) {
    if (RZ) RZ.comeca();
    // taxa básica: a do catálogo, ou a de uma política de banco central em vigor (a última vale)
    taxaB = +(R.taxaBasica || 0); for (const m of mods) if (m.tipo === 'taxaBasica' && Math.max(d, 1) >= +m.inicio && (!m.fim || Math.max(d, 1) <= +m.fim)) taxaB = +m.valor;
    if (bancos.length) {
      rEmp = taxaB + media(parte.emp, 'spreadEmpresa'); rFam = taxaB + media(parte.emp, 'spreadFamilia'); rPref = taxaB + media(parte.emp, 'spreadPrefeitura'); rHip = taxaB * +(MOR.fatorJurosFinanciamento ?? 0.9); rDep = taxaB * media(parte.dep, 'rendimento');
      crunch = bancos.reduce((t, b) => t + parte.emp[b.a.id] * (travado(b) ? 0.3 : 1), 0);
    }
    for (const m of mods) if ((m.tipo === 'investimento' || m.tipo === 'planoDiretor') && +m.inicio === d) {
      if (m.tipo === 'planoDiretor') { zoneamento += +m.valor; H.eventos.push({ dia: d, nome: `${m.nome}: +${m.valor} lotes`, alvo: 'Plano diretor' }); continue; }
      const x = porId[m.alvo];
      // fomento a empresa: a prefeitura paga a obra e dá capital de giro (para começar a operar)
      if (x && x.a.categoria === 'empresa' && +m.valor > 0) { const giro = +(m.capitalGiro ?? 0.3) * +m.valor * (+x.a.custoExpansao || 0); x.caixa += giro; pref -= giro; gs('desenvolvimento', giro); H.eventos.push({ dia: d, nome: `${m.nome}: obra de fomento e capital de giro`, alvo: x.a.nome }); if (abrirObra(x, +m.valor, d, m.nome, true)) continue; }
      if (x && !abrirObra(x, +m.valor, d, m.nome)) { x.cap += +m.valor; const c = +m.valor * (+x.a.custoExpansao || 0); pref -= c; gs(x.a.secretaria || 'infraestrutura', c); pagarTrabalho(c); H.eventos.push({ dia: d, nome: m.nome, alvo: x.a.nome }); }
    }
    if (RZ) RZ.marca('1');
    // 1. avaliação das receitas aos preços de ontem e migração gradual para a melhor
    for (const x of ats) {
      const a = x.a, sub = modVal('subsidio', a.id, d), iptuU = +(R.iptu || 0) * +(a.imoveis || 0);
      x.av = {};
      const ids = new Set([...(a.receitas || []), ...Object.keys(x.mix)]);
      for (const rid of ids) {
        const r = recs[rid]; if (!r) continue;
        const mult = escala(r);
        const valor = (r.produz ? +r.qtdProduzida * pr(r.produz) * (bens[r.produz]?.isentoVendas ? 1 : 1 - +R.imposto) : +(a.valorDeUso || 0)) + sub;
        let custo = iptuU, cEss = 0, disp = 1; for (const i of r.insumos) { const c = +i.qtd * mult * prX(x, i.bem); custo += c; if (papelEss(i.papel)) { cEss += c; disp = Math.min(disp, fillEsp[i.bem] ?? 1); } }
        // a margem esperada considera que só se produz o que os insumos essenciais deixam (mão de obra que falta, por exemplo)
        const vE = DISP && a.categoria === 'empresa' ? valor * disp : valor, cE = DISP && a.categoria === 'empresa' ? custo - cEss * (1 - disp) : custo;
        // m: margem a preços de ontem (decide investir); ms: margem para escolher receita, descontando insumos que faltam (lucro por unidade de capacidade)
        const m = clamp((valor - custo) / Math.max(Math.abs(valor), custo, 0.01), -1, 1), ms = DISP ? clamp((vE - cE) / Math.max(Math.abs(valor), custo, 0.01), -1, 1) : m;
        x.av[rid] = { r, m, ms, custo, mult, ok: disponivel(r) && (a.receitas || []).includes(rid) };
      }
      const cands = Object.values(x.av).filter(v => v.ok);
      if (!cands.length) { x.mix = {}; continue; }
      // mistura fixa (vagas por curso, por exemplo): definida pelo jogador, sem migração
      if (a.mixFixo) { const t = cands.reduce((s, v) => s + +(a.mixFixo[v.r.id] || 0), 0); x.mix = {}; if (t > 0) cands.forEach(v => { if (+a.mixFixo[v.r.id] > 0) x.mix[v.r.id] = +a.mixFixo[v.r.id] / t; }); }
      if (a.mixFixo && Object.keys(x.mix).length) { x.m = 0; x.custoUnit = {}; for (const rid of Object.keys(x.mix)) { const av = x.av[rid]; if (av.r.produz && +av.r.qtdProduzida) x.custoUnit[rid] = av.custo / +av.r.qtdProduzida; } continue; }
      const best = cands.reduce((p, q) => q.ms > p.ms ? q : p);
      if (!Object.keys(x.mix).length) x.mix[best.r.id] = 1;
      const v = +(R.velocidadeTroca ?? 0.02), lim = +(R.limiarTroca ?? 0.03);
      for (const rid of Object.keys(x.mix)) {
        if (rid === best.r.id) continue;
        const cur = x.av[rid], forcado = !cur || !cur.ok;
        if (forcado || best.ms - cur.ms > lim) {
          const q = forcado ? Math.max(x.mix[rid] * v * 2, Math.min(x.mix[rid], 0.02)) : Math.max(x.mix[rid] * v, Math.min(x.mix[rid], v * 0.1));
          x.mix[rid] -= q; x.mix[best.r.id] = (x.mix[best.r.id] || 0) + q;
          if (x.mix[rid] < 1e-4) { x.mix[best.r.id] += x.mix[rid]; delete x.mix[rid]; }
        }
      }
      // primeira adoção de uma receita nova: começa com uma fatia pequena
      if (!x.mix[best.r.id]) { const q = v; for (const rid of Object.keys(x.mix)) x.mix[rid] *= 1 - q; x.mix[best.r.id] = q; }
      x.m = Object.entries(x.mix).reduce((t, [rid, sh]) => t + sh * (x.av[rid]?.m || 0), 0);
      x.custoUnit = {}; // custo por unidade de produto, por bem
      for (const [rid, sh] of Object.entries(x.mix)) { const av = x.av[rid]; if (av && av.r.produz && +av.r.qtdProduzida) x.custoUnit[rid] = av.custo / +av.r.qtdProduzida; }
    }
    // desigualdade (Gini da renda por pessoa entre os grupos) e desemprego: pesam nos furtos
    { const fam = ats.filter(y => y.a.categoria === 'familia' && y.cap > 0 && y.rendaPc != null).map(y => [y.rendaPc, y.cap]).sort((p, q) => p[0] - q[0]); const tc = fam.reduce((t, f) => t + f[1], 0), tr = fam.reduce((t, f) => t + f[0] * f[1], 0);
      let acc = 0, area = 0; for (const [r, c] of fam) { const a0 = acc; acc += r * c; area += c * (a0 + acc) / 2; } desigualdade = tc > 0 && tr > 0 ? clamp(1 - 2 * area / (tc * tr), 0, 1) : 0;
      let des = 0, tot = 0; for (const g of lab) { des += somaCap(celD[g] || []); tot += somaCap(celD[g] || []) + somaCap(celE[g] || []); } desempregoGeral = tot > 0 ? des / tot : 0; }
    if (RZ) RZ.marca('1c');
    // 1c. incorporação: a cada ciclo, a incorporadora decide lançar unidades se o preço esperado cobre terreno + obra + juros com margem e há terreno no plano diretor
    if (bImov && INC.ativo !== false) {
      if (lotesUsados < 0) { lotesUsados = unidadesFormais() + Math.max(0, estoque[bImov]); if (!zoneamento) zoneamento = lotesUsados * 1.1; }
      const livre = Math.max(0, zoneamento - lotesUsados);
      precoTerreno = +(TER.precoBase || 0) * Math.pow(clamp(0.15 * zoneamento / Math.max(livre, 0.5), 1, 20), +(TER.elasticidade ?? 0.7));
      precoEsp = precoEsp ? 0.97 * precoEsp + 0.03 * preco[bImov] : preco[bImov];
      // expectativa: além do preço de venda, o valor de renda do imóvel (o aluguel de mercado capitalizado na proporção de referência) e a tendência recente do aluguel, projetada até a entrega
      if (bAlug) { alugEsp = alugEsp ? 0.97 * alugEsp + 0.03 * aluguelMercado : aluguelMercado; alugHist.push(alugEsp); if (alugHist.length > 90) alugHist.shift(); }
      { const w = bAlug ? clamp(+(INC.pesoAluguel ?? 0.5), 0, 1) : 0, A0 = bAlug ? +bens[bAlug].precoInicial : 0;
        const tend = w && alugHist.length > 30 ? clamp((alugEsp / alugHist[0]) ** (+(INC.prazoDias ?? 270) / alugHist.length) - 1, -0.3, 0.5) : 0;
        const valorRenda = w && A0 > 0 ? +bens[bImov].precoInicial * alugEsp / A0 * (1 + tend) : 0;
        precoAlvo = (1 - w) * precoEsp + w * valorRenda; }
      const incs = ats.filter(x => (x.a.receitas || []).includes(INC.receita || 'incorporacao'));
      if (incs.length && d % Math.max(1, +(INC.cicloDias ?? 15)) === 1) {
        const r = recs[INC.receita || 'incorporacao'], x0 = incs[0], av = x0.av?.[r.id], obraU = av ? av.custo / +r.qtdProduzida : preco[bImov] * 0.6;
        const prazo = +(INC.prazoDias ?? 270), jurosObra = bancos.length ? ((1 + rEmp) ** (prazo / 2) - 1) : 0, custo = (obraU + precoTerreno) * (1 + jurosObra), margem = precoAlvo / Math.max(custo, 1e-9) - 1;
        const alvoUn = Math.max(absorcao * prazo * (1 + clamp(margem, 0, 1)), +(INC.lancamentoMinimo ?? 2)) - (Math.max(0, estoque[bImov]) + carteira);
        if (margem > +(INC.margemMinima ?? 0.2) && alvoUn > 0.5 && livre >= 1) {
          const L = Math.min(alvoUn, livre, +(INC.lancamentoMaximo ?? 40)), vT = L * precoTerreno;
          // compra do terreno: o dinheiro vai para quem tem terra (proprietários)
          const pagT = incs.reduce((t, y) => t + y.cap, 0); for (const y of incs) y.caixa -= vT * y.cap / Math.max(pagT, 1e-9);
          const donos = ats.filter(y => y.a.categoria === 'familia' && y.a.attrs?.moradia === 'proprietario' && y.cap > 0), tc = donos.reduce((t, y) => t + y.cap, 0); if (tc > 0) for (const y of donos) { const p = vT * y.cap / tc; y.caixa += p; y.rendaDia += p; } else pref += vT;
          carteira += L; lotesUsados += L; lancamentos += L;
          H.eventos.push({ dia: d, nome: `Lançamento imobiliário: ${fmtN(L)} unidades (margem esperada ${Math.round(margem * 100)}%)`, alvo: x0.a.nome });
        }
      }
      // capacidade elástica da construtora: segue a carteira de obras e as encomendas (contrata temporários, subcontrata)
      for (const x of incs) if (x.a.capacidadeElastica) {
        const rE = recs[INC.receitaEmpreitada || 'empreitada'], rI = recs[INC.receita || 'incorporacao'];
        const nI = carteira / Math.max(1, +(INC.prazoDias ?? 270)) / +rI.qtdProduzida, nE = rE && bObra ? (demOntem[bObra] || 0) / +rE.qtdProduzida : 0, alvo = (nI + nE) * 1.1 / incs.length;
        const dc = (alvo - x.cap) * +(x.a.capacidadeElastica.velocidade ?? 0.03);
        if (dc > 0) { const c = dc * +(x.a.custoExpansao || 0); x.caixa -= c; pagarTrabalho(c); } x.cap = Math.max(+(x.a.capacidadeElastica.minimo ?? 0.05), x.cap + dc);
        if (nI + nE > 0) { x.mix = {}; if (nE > 0) x.mix[rE.id] = nE / (nI + nE); if (nI > 0) x.mix[rI.id] = nI / (nI + nE); }
      }
    }
    if (RZ) RZ.marca('2');
    // 2. plano: empresas produzem sob encomenda; famílias e serviços públicos usam a capacidade
    const capBem = {};
    for (const x of ats) if (x.a.categoria !== 'familia') for (const [rid, sh] of Object.entries(x.mix)) { const r = recs[rid]; if (r && r.produz) capBem[r.produz] = (capBem[r.produz] || 0) + x.cap * sh * +r.qtdProduzida; }
    const pedidos = {}; cat.bens.forEach(b => pedidos[b.id] = 0);
    if (RZ) RZ.marca('2a');
    // 2a. plano de cada parte (receita) antes do orçamento
    for (const x of ats) {
      const a = x.a; x.partes = []; x.cE = 0; x.cO = 0;
      for (const [rid, sh] of Object.entries(x.mix)) {
        const av = x.av[rid]; if (!av) continue; const r = av.r;
        if (a.categoria === 'familia') for (const i of r.insumos) if (i.fracaoRenda) i.qtd = +i.fracaoRenda * Math.max(0, x.rendaMed ?? 0) / Math.max(x.cap, 1e-9) / Math.max(preco[i.bem], 1e-9);
        let plan = x.cap * sh * (a.categoria === 'empresa' ? clamp(1 + +R.sensUtil * av.m, 0, 1) : 1);
        const g = r.produz;
        if (a.categoria !== 'familia' && g && demOntem[g] !== undefined && !bens[g].gratuito) {
          const b = bens[g], k = +b.perda >= 0.99 ? 1 : 5, dm = demOntem[g], desejado = b.mercadoVacancia ? Infinity : g === bImov && INC.ativo !== false ? Math.max(carteira / Math.max(1, +(INC.prazoDias ?? 270)) * 1.5, Math.min(carteira, 0.05)) : Math.max(0, dm + (+b.metaDias * dm - estoque[g] * (1 - +b.perda)) / k, b.estoqueAlvo ? (+b.estoqueAlvo - estoque[g]) / 30 : 0); // estoque-alvo fixo: produção especulativa (lançamentos imobiliários)
          plan = Math.min(plan, desejado * (x.cap * sh * +r.qtdProduzida) / Math.max(capBem[g], 1e-9) / +r.qtdProduzida);
        } else if (a.categoria === 'publico' && g && bens[g].gratuito && (demOntem[g] || 0) > 0 && R.servicosPublicos?.ajustar !== false) {
          // serviço gratuito com procura (escola, merenda, saúde): a secretaria ajusta devagar o quanto opera à procura, com folga; o pessoal acompanha (contrata ou remaneja)
          const SP = R.servicosPublicos || {}, alvo = demOntem[g] * (1 + +(SP.folga ?? 0.1)) * (x.cap * sh * +r.qtdProduzida) / Math.max(capBem[g], 1e-9) / +r.qtdProduzida;
          x.planAj = x.planAj || {}; const ant = x.planAj[rid] ?? plan; x.planAj[rid] = ant + +(SP.velocidade ?? 0.02) * (alvo - ant); plan = Math.min(plan, x.planAj[rid]);
        }
        const p = { r, sh, plan, mult: av.mult }; x.partes.push(p);
        for (const i of r.insumos) {
          const base = (porCap(i.papel) ? x.cap * sh : plan) * +i.qtd * av.mult * prX(x, i.bem);
          if (papelEss(i.papel)) x.cE += base; else x.cO += base;
        }
      }
    }
    // dívida pública acima do limite força austeridade: serviços públicos e políticas encolhem
    // LRF: a dívida da prefeitura tem teto (vezes a receita corrente líquida de um ano); acima do alerta, contingenciamento obrigatório até o piso dos serviços essenciais
    let aust; if (R.lrf) { const L = R.lrf, lim = +(L.limiteDividaRCL ?? 1.2) * 365 * rcl, al = +(L.alerta ?? 0.6); lrfRazao = pref < 0 && lim > 0 ? -pref / lim : (pref < 0 ? 1 : 0); aust = clamp((1 - lrfRazao) / Math.max(1 - al, 0.01), +(L.piso ?? 0.2), 1);
      // no teto, a prefeitura não consegue mais crédito: os serviços param e os salários dos servidores atrasam (só uma parte é paga)
      if (lrfRazao >= 1) { aust = 0; salPub = clamp(1 - (lrfRazao - 1) * 5, +(L.pisoSalarios ?? 0.3), 1); } else salPub = 1; }
    else aust = R.limiteDivida > 0 && pref < 0 ? clamp(1 + pref / +R.limiteDivida, 0.2, 1) : 1;
    for (const x of ats) if (x.a.categoria === 'publico') x.fEpub = Math.min(aust, austDe(x.a.secretaria));
    if (RZ) RZ.marca('2b');
    // 2b. orçamento das famílias: essenciais primeiro (inclusive dos dependentes), depois manutenção e opcionais
    const sustenta = id => ats.filter(y => (y.a.dependeDe || []).includes(id));
    const fatia = (y, x) => { const tot = y.a.dependeDe.map(id => porId[id]?.cap || 0).reduce((t, v) => t + v, 0); return tot ? x.cap / tot : 0; };
    for (const x of ats) {
      x.fE = x.a.categoria === 'publico' ? x.fEpub : 1; x.fO = 1;
      if (x.a.categoria === 'empresa') {
        // empresas compram com caixa, receita de ontem e uma linha de crédito em moeda do dia 1 (âncora contra espirais de preço)
        if (x.recMed === undefined) x.recMed = x.cE + x.cO;
        x.gastoMed = 0.95 * (x.gastoMed ?? (x.gastoDia || 0)) + 0.05 * (x.gastoDia || 0); x.limite = (bancos.length ? crunch : 1) * +(R.creditoDias || 0) * Math.max(x.recMed, x.gastoMed); // crédito pela receita ou, em fase sem vendas, pelo custo de manter a empresa // crédito: dias de receita média
        const orc = Math.max(0, x.caixa + x.limite) + Math.max(0, x.receitaOntem), c = x.cE + x.cO;
        x.fE = c > 0 ? clamp(orc / c, 0, 1) : 1; continue;
      }
      if (x.a.categoria !== 'familia' || (x.a.dependeDe || []).length) continue;
      let cE = x.cE, cO = x.cO;
      for (const y of sustenta(x.a.id)) { const f = fatia(y, x); cE += y.cE * f; cO += y.cO * f; }
      if (x.rendaMed === undefined) x.rendaMed = x.receitaOntem || 0;
      x.limite = (bancos.length ? crunch : 0) * +(R.creditoFamilia || 0) * x.rendaMed;
      const amort = x.caixa < 0 ? -x.caixa / Math.max(1, +(R.prazoDividas || 180)) : 0; // parcela das dívidas
      const orc = Math.max(0, x.caixa + x.limite) + Math.max(0, x.receitaOntem - amort);
      x.fE = cE > 0 ? clamp(orc / cE, 0, 1) : 1;
      // reserva grande vira mais consumo opcional (o dinheiro parado volta a circular)
      const folga = cO > 0 ? 1 + Math.max(0, x.caixa - 10 * (cE + cO)) * 0.1 / cO : 1;
      x.fO = cO > 0 ? clamp((orc - cE * x.fE) / cO, 0, folga) : 1;
    }
    for (const x of ats) {
      const dep = (x.a.dependeDe || []).map(id => porId[id]).filter(Boolean); if (!dep.length) continue;
      const tc = dep.reduce((t, y) => t + y.cap, 0) || 1;
      x.fE = dep.reduce((t, y) => t + y.fE * y.cap, 0) / tc; x.fO = dep.reduce((t, y) => t + Math.min(1, y.fO) * y.cap, 0) / tc;
    }
    // custo de vida: essenciais por pessoa, na média dos grupos que trabalham
    { let t = 0, w = 0; for (const x of ats) if (x.a.categoria === 'familia' && !(x.a.dependeDe || []).length && x.cap > 0 && x.partes.some(p => p.r.produz)) { t += x.cE; w += x.cap; } custoVida = w ? t / w : custoVida; if (!custoVidaRef && custoVida) custoVidaRef = custoVida; }
    if (RZ) RZ.marca('2c');
    // 2c. pedidos ao mercado
    for (const x of ats) {
      const fE = x.fE, fO = x.fO; x.fO = Math.min(1, fO); x.util = 0; x.pede = [];
      for (const p of x.partes) {
        p.plan *= fE; x.util += x.cap > 0 ? p.plan / x.cap : 0;
        for (const i of p.r.insumos) {
          const q = i.papel === 'essencial' ? p.plan * +i.qtd * p.mult
            : i.papel === 'assinatura' ? x.cap * p.sh * fE * +i.qtd * p.mult
            : (i.papel === 'manutencao' ? x.cap * p.sh : p.plan) * +i.qtd * p.mult * (bens[i.bem]?.gratuito ? 1 : fO); // o que é gratuito não depende do orçamento
          const cheio = (porCap(i.papel) ? x.cap * p.sh : p.plan / Math.max(fE, 1e-9)) * +i.qtd * p.mult;
          x.pede.push({ p, i, q, cheio }); pedidos[i.bem] += q;
        }
      }
    }
    if (RZ) RZ.marca("2c'");
    // 2c'. obras em andamento encomendam obra, máquinas e imóveis num ritmo (obra pública em austeridade anda mais devagar ou para)
    for (const x of ats) for (const o of x.obras || []) {
      if (o.inicio > d) continue;
      // empresa só paga a obra se tiver caixa ou crédito; sem isso, a obra para (e a capacidade segue se desgastando)
      let ritmo = o.publica || o.pagaPref ? Math.min(aust, austDe(x.a.secretaria || 'desenvolvimento')) : 1;
      if (!o.publica && !o.pagaPref) { const dia = Object.entries(o.rest).reduce((t, [g, r]) => t + Math.min(Math.max(r, 0), o.total[g] / Math.max(1, +(CC.ritmoDias ?? 30))) * preco[g], 0); ritmo = dia > 0 ? clamp((x.caixa + (x.limite || 0)) / dia - 1, 0, 1) : 1; }
      if (o.publica && ritmo < 0.5 && !o.parada) { o.parada = true; H.eventos.push({ dia: d, nome: `Obra parada por falta de verba: ${o.nome}`, alvo: x.a.nome }); } else if (ritmo >= 0.5) o.parada = false;
      for (const [g, r] of Object.entries(o.rest)) { if (r <= 1e-9) continue; const q = Math.min(r, o.total[g] / Math.max(1, +(CC.ritmoDias ?? 30))) * (ritmo < 0.5 ? 0 : ritmo); if (q > 0) { x.pede.push({ p: null, i: { bem: g, papel: 'obra' }, q, cheio: q, obra: o }); pedidos[g] += q; } }
    }
    if (RZ) RZ.marca('2d');
    // 2d. exportação: compradores de fora pedem quando o preço de lá, menos o frete, paga mais que o daqui (até o tamanho do mercado de fora)
    usoHoje = {}; usoDir = {}; const expHoje = {}; let subExp = 0, tarifasDia = 0, valorImp = 0, valorExp = 0, turismoDia = 0;
    for (const b of trad) {
      const g = b.id, c = b.comercio; if (!c.exportavel) continue;
      sentido = c.turismo ? 'entrada' : 'saida';
      if (c.turismo) { // visitantes: vêm pelo acesso (ocupam a rodovia), pagam o preço daqui; atraídos pelo bem-estar da cidade
        const atr = clamp((satOntem - 0.5) / 0.3, 0, 1.5), rs = rotas(g).sort((p, q) => p.dist - q.dist);
        expQ[g] = 0.9 * (expQ[g] || 0) + 0.1 * +(c.mercadoExterno || 0) * atr * (oport[g] ? oport[g].mult : 1);
        const got = ocupar(rs, expQ[g], g), q = got.reduce((t, x) => t + x.q, 0);
        if (q > 0) { pedidos[g] += q; expHoje[g] = { q, net: preco[g], sub: 0, turismo: true }; }
        continue;
      }
      const sub = modVal('subsidioExportacao', g, d), rs = rotas(g).map(r => ({ ...r, net: pw(g) * r.aj - r.frete + sub })).sort((p, q) => q.net - p.net);
      // quem produz aqui vende para fora se o preço de lá (menos frete) cobre o custo de produzir com folga; recebe o preço de lá
      const cu = custoMedio[g] ?? preco[g] * (1 - +R.imposto) / (1 + +(R.margemNormal ?? 0.15));
      let alvo = 0; if (rs.length && cu > 0) alvo = +(c.mercadoExterno || 0) * (oport[g] ? oport[g].mult : 1) * clamp((rs[0].net / cu - 1) / 0.15, 0, 1);
      alvo *= clamp(((fillAnt[g] ?? 1) - 0.9) / 0.1, 0, 1); { const locE = Math.max(0, (prodOntem[g] || 0) - (importador ? importador.prodOntem[g] || 0 : 0)); if (locE < (demOntem[g] || 0) * 0.98) alvo = 0; } // só exporta se a produção daqui já supera a procura daqui (sobra de verdade, não o importado) // com falta aqui, não vende para fora (e não ocupa a infraestrutura que a importação usaria)
      expQ[g] = 0.8 * (expQ[g] || 0) + 0.2 * alvo;
      const got = ocupar(rs.filter(r => r.net > cu), expQ[g], g), q = got.reduce((t, x) => t + x.q, 0);
      if (q > 0) { pedidos[g] += q; expHoje[g] = { q, net: got.reduce((t, x) => t + x.q * x.r.net, 0) / q, sub }; }
    }
    if (RZ) RZ.marca('2e');
    // 2e. manutenção urbana: ruas, saneamento e iluminação crescem com o que foi construído (capacidade de empresas, serviços e infraestrutura) e com a população
    const CU = R.custoUrbano || {}, bemU = CU.bem && bens[CU.bem] ? CU.bem : null;
    const areaUrb = ats.reduce((t, x) => t + (x.a.categoria === 'empresa' || x.a.categoria === 'publico' ? x.cap * +(x.a.pesoUrbano ?? 1) : x.a.categoria === 'familia' ? x.cap * +(CU.pesoHabitante ?? 0.3) : 0), 0);
    const fundU = Math.min(aust, austDe('infraestrutura')); // em austeridade a prefeitura paga só uma parte
    urbPed = bemU ? areaUrb * +(CU.bemPorArea || 0) * fundU : 0; if (bemU) pedidos[bemU] += urbPed;
    if (RZ) RZ.marca('3');
    // 3. mercados: oferta = estoque (com perda) + produção de ontem
    const fill = {}, vendido = {}, demanda = {}, perdaQ = {}, est0 = {}, ofForm = {}, vendForm = {};
    for (const b of cat.bens) {
      const g = b.id, ini = estoque[g] * (1 - +b.perda); perdaQ[g] = estoque[g] * +b.perda; est0[g] = estoque[g];
      // exportação só leva a sobra: quem é daqui compra primeiro
      const qe = expHoje[g]?.q || 0, pl = pedidos[g] - qe, of = ini + prodOntem[g], vl0 = Math.min(pl, of), ve = Math.min(qe, of - vl0);
      // aluguel: quem não acha moradia formal vai para a favela (oferta informal, atendida por último)
      let vl = vl0; if (g === bAlug) {
        // quem mora na favela não procura moradia formal; a favela cresce com o déficit e com o peso do aluguel na renda de quem aluga
        informalVend = Math.min(favela, pl); const plF = pl - informalVend, vlF = Math.min(plF, of); vl = informalVend + vlF;
        const inqR = ats.filter(y => y.a.categoria === 'familia' && y.pede.some(e => e.i.bem === g)), tc = inqR.reduce((t, y) => t + y.cap, 0), rpc = tc > 0 ? inqR.reduce((t, y) => t + (y.rendaPc ?? 0) * y.cap, 0) / tc : 1;
        const peso = preco[g] / Math.max(rpc, 1e-9), lim = +(MOR.limiteAluguelRenda ?? 0.3), escolha = pl * clamp((peso - lim) / lim, 0, 1) * +(MOR.favelaEscolhaMax ?? 0.3);
        const alvoF = Math.max(0, pl - of) + escolha; favela += (alvoF - favela) * (alvoF > favela ? +(MOR.favelaCresce ?? 1 / 60) : +(MOR.favelaDiminui ?? 1 / 180));
        const vlx = vl; ofForm[g] = of; vendForm[g] = vlF; void vlx; }
      const v = vl + ve;
      if (qe) expHoje[g].feito = ve;
      fill[g] = pl > 0 ? vl / pl : 1; fillAnt[g] = fill[g]; if (DISP && !lab.has(g)) fillEsp[g] = (fillEsp[g] ?? fill[g]) + (fill[g] - (fillEsp[g] ?? fill[g])) / DISP; vendido[g] = v; demanda[g] = pedidos[g]; estoque[g] = of - v;
    }
    if (RZ) RZ.marca('3a');
    // 3a. o que foi exportado: os produtores recebem o preço de lá, menos o frete (o dinheiro vem de fora)
    for (const [g, e] of Object.entries(expHoje)) {
      const q = e.feito || 0; if (e.turismo) turismoDia += q * e.net; else valorExp += q * (e.net - e.sub); if (RZ) RZ.ext(e.turismo ? q * e.net : q * (e.net - e.sub), e.turismo ? 'turismo' : 'exportacao');
      subExp += e.sub * q;
    }
    if (RZ) RZ.marca('3b');
    // 3b. trabalho com vínculo: cada empregador recebe o trabalho dos próprios empregados (a produtividade de hoje é a de quem está empregado)
    if (EMP) for (const g of lab) {
      for (const x of empregadores) x.precisa[g] = 0;
      for (const x of empregadores) for (const e of x.pede) if (e.i.bem === g) x.precisa[g] += e.q;
      if (!empIni) { // dia 1: os empregados iniciais se distribuem pelo que cada um precisa
        const PE = somaCap(celE[g]), u = PE > 0 ? celE[g].reduce((t, x) => t + x.cap * +(recs['r:' + x.a.id]?.qtdProduzida || 0), 0) / PE : 0.7, quer = empregadores.reduce((t, x) => t + x.precisa[g], 0) / Math.max(u, 1e-9);
        upp[g] = u; for (const x of empregadores) { x.vinc[g] = x.precisa[g] / Math.max(u, 1e-9) * Math.min(1, PE / Math.max(quer, 1e-9)); x.sal[g] = preco[g]; x.cvRef[g] = custoVida; }
      }
      const S = prodOntem[g], SV = empregadores.reduce((t, x) => t + (x.vinc[g] || 0), 0); let ped = 0, v = 0;
      for (const x of empregadores) { const q = x.precisa[g], ent = SV > 0 ? S * (x.vinc[g] || 0) / SV : 0; x.fillLab[g] = q > 0 ? Math.min(1, ent / q) : 1; ped += q; v += Math.min(q, ent); }
      fill[g] = ped > 0 ? v / ped : 1; if (DISP) fillEsp[g] = (fillEsp[g] ?? fill[g]) + (fill[g] - (fillEsp[g] ?? fill[g])) / DISP; vendido[g] = v; demanda[g] = ped; estoque[g] = 0;
    }
    empIni = true;
    if (RZ) RZ.marca('4');
    // 4. receitas das vendas, repartidas por quem produziu ontem; o exportado é pago ao preço de lá
    // o importado é fornecedor de reserva e o seu estoque é dele: só vende o que a produção (e o estoque) local não cobriu
    let impostoDia = 0, impostoFora = 0, issDia = 0, icmsDia = 0;
    const partilha = {}, devolve = {};
    for (const b of cat.bens) {
      const g = b.id; if (lab.has(g) || !(vendido[g] > 0)) continue;
      const fe = expHoje[g]?.feito || 0, recExp = fe * (expHoje[g]?.net || 0), vend = vendido[g] - fe;
      const qi = importador ? importador.prodOntem[g] || 0 : 0, ei = impEst[g] || 0;
      const inf = g === bAlug ? informalVend : 0;
      if (!qi && !ei) { partilha[g] = { loc: prodOntem[g], rLoc: (vend - inf) * preco[g] + recExp, rImp: 0, vLoc: vend - inf, rInf: inf * preco[g] }; continue; }
      const pe = 1 - +b.perda, oi = qi + ei * pe, locP = prodOntem[g] - qi, ofLoc = locP + Math.max(0, est0[g] - ei) * pe;
      // importado mais barato que o daqui (preço daqui acima da paridade): disputa os clientes na proporção da oferta; senão é só reserva
      const disputa = COM.concorrencia !== false && preco[g] > (parAnt[g] ?? Infinity) && ofLoc + oi > 0;
      const vl = disputa ? Math.min(ofLoc, vend * ofLoc / (ofLoc + oi)) : Math.min(vend, ofLoc), vi = Math.min(oi, Math.max(0, vend - vl));
      impEst[g] = Math.max(0, oi - vi);
      partilha[g] = { loc: locP, rLoc: vl * preco[g] + recExp, rImp: vi * preco[g], vLoc: vl, rInf: 0 };
    }
    // prioridade de venda: com oferta sobrando, quem tem prioridade maior (imobiliária) vende primeiro
    for (const [g, p] of Object.entries(partilha)) {
      const prs = ats.filter(x => x !== importador && (x.prodOntem[g] || 0) > 0); if (prs.length < 2 || !prs.some(x => x.a.prioridadeVenda != null)) continue;
      let resta = p.vLoc, ativos = prs.slice(); const vend = new Map(prs.map(x => [x, 0]));
      for (let it = 0; it < 5 && resta > 1e-9 && ativos.length; it++) { const w = x => x.prodOntem[g] * (+(x.a.prioridadeVenda ?? 1)) ** 3, tw = ativos.reduce((t, x) => t + w(x), 0); if (!(tw > 0)) break; let us = 0;
        for (const x of ativos) { const q = Math.min(resta * w(x) / tw, x.prodOntem[g] - vend.get(x)); vend.set(x, vend.get(x) + q); us += q; } resta -= us; ativos = ativos.filter(x => x.prodOntem[g] - vend.get(x) > 1e-9); }
      const extra = p.rLoc - p.vLoc * preco[g]; p.pesos = new Map(prs.map(x => [x, vend.get(x) * preco[g] + extra * x.prodOntem[g] / p.loc]));
    }
    const distrib = {}; // quanto da receita de cada bem chegou a alguém (para achar o que se venderia sem dono)
    for (const x of ats) {
      x.receitaDia = 0;
      // serviços pagam imposto municipal (ISS); mercadorias pagam imposto estadual (ICMS), de que uma cota-parte volta à cidade
      const cobra = (g, fat) => { if (bens[g].isentoVendas) { x.receitaDia += fat; return; } const sv = !!bens[g].servico, imp = fat * (sv ? +(R.impostoServicos ?? R.imposto) : +R.imposto), mun = sv ? imp : imp * +(R.cotaParteICMS ?? 1);
        impostoDia += mun; impostoFora += imp - mun; if (RZ) RZ.ext(-(imp - mun), 'icmsEstado'); if (sv) issDia += imp; else icmsDia += imp; x.receitaDia += fat - imp; };
      if (x === importador) { for (const [g, p] of Object.entries(partilha)) if (p.rImp > 0) cobra(g, p.rImp); continue; }
      for (const [g, q] of Object.entries(x.prodOntem)) {
        const p = partilha[g]; if (!(q > 0) || !p || !(p.loc > 0)) continue;
        // quem tem prioridade (acha cliente mais rápido) vende primeiro quando sobra oferta; inadimplência: parte não é paga
        let fat = p.rLoc * q / p.loc;
        if (p.pesos) fat = p.pesos.get(x) ?? fat;
        distrib[g] = (distrib[g] || 0) + fat;
        const inad = +(x.a.inadimplencia || 0); if (inad > 0) { devolve[g] = (devolve[g] || 0) + fat * inad; fat *= 1 - inad; }
        cobra(g, fat);
      }
    }
    // venda de estoque sem produtor de ontem (estoque inicial, imóveis prontos, produção parada): o dinheiro vai para quem tem a receita do bem, pela capacidade; sem ninguém, para o comércio exterior
    for (const [g, p] of Object.entries(partilha)) {
      const sobra = p.rLoc - (distrib[g] || 0); if (!(sobra > 1e-9)) continue;
      let donos = ats.filter(y => y !== importador && y.a.categoria !== 'familia' && y.cap > 0 && (y.a.receitas || []).some(rid => recs[rid]?.produz === g));
      if (!donos.length && importador) donos = [importador]; if (!donos.length) continue;
      const tc = donos.reduce((t, y) => t + Math.max(y.cap, 1e-9), 0), sv = !!bens[g].servico, isento = !!bens[g].isentoVendas;
      for (const y of donos) { const fat = sobra * Math.max(y.cap, 1e-9) / tc, imp = isento ? 0 : fat * (sv ? +(R.impostoServicos ?? R.imposto) : +R.imposto), mun = sv ? imp : imp * +(R.cotaParteICMS ?? 1);
        impostoDia += mun; impostoFora += imp - mun; if (RZ) RZ.ext(-(imp - mun), 'icmsEstado'); if (!isento) { if (sv) issDia += imp; else icmsDia += imp; } y.receitaDia += fat - imp; }
    }
    // o que não foi pago (inadimplência) e o aluguel informal ficam com quem consome o bem
    for (const g of new Set([...Object.keys(devolve), ...(bAlug && partilha[bAlug]?.rInf ? [bAlug] : [])])) {
      const v = (devolve[g] || 0) + (g === bAlug ? partilha[g]?.rInf || 0 : 0); if (!(v > 0)) continue;
      const cons = ats.filter(y => y.a.categoria === 'familia' && y.pede.some(e => e.i.bem === g)), tq = cons.reduce((t, y) => t + y.pede.reduce((s, e) => s + (e.i.bem === g ? e.q : 0), 0), 0);
      if (tq > 0) for (const y of cons) { const p = v * y.pede.reduce((s, e) => s + (e.i.bem === g ? e.q : 0), 0) / tq; y.caixa += p; y.rendaDia += p; }
    }
    if (RZ) RZ.marca('4b');
    // 4b. folha de pagamento: cada empregador paga o salário de contrato a todos os seus empregados (mesmo ociosos); a folha de cada área é dividida entre os grupos empregados
    if (EMP) {
      const folhaG = {}; for (const g of lab) folhaG[g] = 0;
      for (const x of empregadores) { x.folha = 0; for (const g of lab) { const v = (x.vinc[g] || 0) * upp[g] * (x.sal[g] || 0) * (x.a.categoria === 'publico' ? salPub : 1); x.folha += v; folhaG[g] += v; } }
      for (const g of lab) { const PE = somaCap(celE[g]); if (!(PE > 0)) continue; for (const x of celE[g]) { const fat = folhaG[g] * x.cap / PE, imp = bens[g].isentoVendas ? 0 : fat * +R.imposto; impostoDia += imp; x.receitaDia += fat - imp; } }
    }
    if (RZ) RZ.marca('5');
    // 5. atividade real, gastos, produção de hoje
    const prodHoje = {}; cat.bens.forEach(b => prodHoje[b.id] = 0);
    let gastoPolitico = 0, seguroDia = 0, previdenciaDia = 0;
    for (const x of ats) {
      const a = x.a; x.prodHoje = {}; x.atend = {}; let gasto = x.folha || 0, essMin = 1, man = 1, opt = 0, no = 0;
      const essP = new Map(); let essNL = 1;
      for (const e of x.pede) {
        const comVinculo = x.vinc && lab.has(e.i.bem), f = comVinculo ? x.fillLab[e.i.bem] : fill[e.i.bem];
        if (!comVinculo) gasto += e.q * f * preco[e.i.bem];
        if (e.obra) { const v = e.q * f; e.obra.rest[e.i.bem] -= v; if (e.obra.pagaPref) { const c = v * preco[e.i.bem]; gasto -= c; pref -= c; gs(x.a.secretaria || 'desenvolvimento', c); } // obra de fomento: a prefeitura paga
          if (e.obra.sobre) { const s = v * preco[e.i.bem] * e.obra.sobre; gasto += s; sobreprecoDia += s; } continue; }
        const at = e.cheio > 0 ? e.q * f / e.cheio : 1;
        x.atend[e.i.bem] = Math.min(x.atend[e.i.bem] ?? 1, at);
        if (papelEss(e.i.papel)) { essP.set(e.p, Math.min(essP.get(e.p) ?? 1, f)); if (!comVinculo && x.vinc && e.i.papel === 'essencial') essNL = Math.min(essNL, f); }
        else if (e.i.papel === 'manutencao') man = Math.min(man, f);
        else { opt += Math.min(1, at); no++; }
      }
      let ativT = 0;
      for (const p of x.partes || []) {
        const ess = essP.get(p) ?? 1; essMin = Math.min(essMin, ess);
        // famílias trabalham mesmo consumindo menos: a falta reduz a produtividade, não zera o trabalho
        const ativ = a.categoria === 'familia' ? x.cap * p.sh * (0.6 + 0.4 * ess) : p.plan * ess * (a.categoria === 'empresa' ? 1 - +(R.custoUrbano?.efeitoProducao ?? 0.15) * (1 - qualidade) : 1); // ruas ruins atrasam a produção
        ativT += ativ;
        if (p.r.produz && a.vinculo !== 'D') { const q = ativ * +p.r.qtdProduzida; prodHoje[p.r.produz] += q; x.prodHoje[p.r.produz] = (x.prodHoje[p.r.produz] || 0) + q; }
      }
      // transferências da prefeitura sofrem com a austeridade; as de fora (previdência, por exemplo) não passam pelo caixa dela
      const aA = Math.min(aust, austDe('assistencia')), aD = Math.min(aust, austDe('desenvolvimento')), trExt = modVal('transferencia', a.id, d, true) * x.cap, sub = modVal('subsidio', a.id, d) * ativT * aD, tr = modVal('transferencia', a.id, d, false) * x.cap * aA + trExt;
      gastoPolitico += sub + tr - trExt; previdenciaDia += trExt; if (RZ) RZ.ext(trExt, 'transferenciaExterna'); gs('desenvolvimento', sub); gs('assistencia', tr - trExt);
      // seguro-desemprego — quem ofereceu trabalho e não vendeu recebe uma fração do custo de vida, paga pela prefeitura
      let seg = 0;
      if (EMP) { if (a.vinculo === 'D') { seg = +(R.seguroDesemprego || 0) * custoVida * x.cap * Math.min(aust, austDe('assistencia')); gs('assistencia', seg); } }
      else if (+R.seguroDesemprego > 0 && a.categoria === 'familia') for (const p of x.partes || []) {
        const g = p.r.produz; if (!g || !(prodOntem[g] > 0)) continue;
        const u = Math.max(0, 1 - vendido[g] / prodOntem[g]); seg += +R.seguroDesemprego * custoVida * x.cap * p.sh * u * aust;
      }
      seguroDia += seg;
      if (x.vinc) x.essNL = 0.9 * (x.essNL ?? essNL) + 0.1 * essNL; // o que falta além da mão de obra limita quantos empregados fazem sentido
      x.ess = (x.partes || []).length ? essMin : 0; x.man = man; x.opt = no ? opt / no : 1; x.gastoDia = gasto;
      const entra = x.receitaDia + sub + tr + seg;
      x.receitaOntem = entra; x.rendaDia += entra;
      x.recMed = 0.9 * (x.recMed ?? x.receitaDia) + 0.1 * x.receitaDia; x.rendaMed = 0.9 * (x.rendaMed ?? entra) + 0.1 * entra;
      if (a.categoria === 'publico') { pref += entra - gasto; gs(a.secretaria, gasto - entra); }
      else if ((a.dependeDe || []).length) {
        // quem é sustentado: o gasto sai do caixa de quem sustenta, na proporção do tamanho de cada grupo
        const dep = a.dependeDe.map(id => porId[id]).filter(Boolean), tot = dep.reduce((t, y) => t + y.cap, 0);
        x.caixa += entra; dep.forEach(y => y.caixa -= gasto * (tot ? y.cap / tot : 1 / dep.length));
      } else x.caixa += entra - gasto;
    }
    if (RZ) RZ.marca('5b');
    // 5b. importação: o comércio exterior encomenda quando o preço daqui passa do custo de trazer (preço de lá + frete + tarifa) com margem; chega depois do prazo
    const impHoje = {}; const paridade = {}, livreImp = {}; sentido = 'entrada';
    if (importador) {
      const mg = +(importador.a.margemImportacao ?? 0.1);
      // com a logística apertada, o comércio traz primeiro o que está mais perto de acabar (dias de estoque + a caminho)
      const cobertura = b => { const g = b.id, dm = Math.max(demanda[g] || 0, 1e-9), tr = pipeline.reduce((t, p) => t + (p.g === g ? p.q : 0), 0); return (Math.max(0, estoque[g]) + tr) / dm; };
      for (const b of trad.slice().sort((p, q) => (bensEssenciais.has(p.id) ? 0 : 1) - (bensEssenciais.has(q.id) ? 0 : 1) || cobertura(p) - cobertura(q))) { // essenciais primeiro
        const g = b.id, c = b.comercio; if (!c.importavel) continue;
        const tar = modVal('tarifaImportacao', g, d) + +(c.licenca || 0), rs = rotas(g).map(r => ({ ...r, custo: pw(g) * r.aj + r.frete, tar: tar * pw(g) * r.aj })).sort((p, q) => p.custo + p.tar - q.custo - q.tar);
        // importa o que a produção local não entregou (pedidos não atendidos), descontando o que já está a caminho ou parado no estoque do importador; só se compensa ao preço daqui
        // só quando o preço daqui já encostou na paridade (a produção local não dá conta mesmo pagando bem)
        const semLocal = !((prodOntem[g] || 0) - (importador.prodOntem[g] || 0) > 1e-9) && !((prodHoje[g] || 0) - (importador.prodHoje[g] || 0) > 1e-9); // o que ninguém produz aqui só vem de fora, ao preço que custar
        let alvo = 0; paridade[g] = rs.length ? (rs[0].custo + rs[0].tar) * (1 + mg) : Infinity; parAnt[g] = paridade[g];
        // dependência: a produção daqui cobre bem menos que a procura; o comércio repõe o que falta antes que o estoque acabe, ao preço que custar
        const locP = Math.max(0, (prodOntem[g] || 0) - (importador.prodOntem[g] || 0)), dem = demanda[g] || 0, depende = dem > 0 && locP < +(COM.dependencia ?? 0.7) * dem;
        if (rs.length && (semLocal || depende || preco[g] >= paridade[g] * 0.98)) {
          const caminho = pipeline.reduce((t, p) => t + (p.g === g ? p.q : 0), 0) + (impEst[g] || 0);
          const cobre = +(b.metaDias || 0) > 0 ? Math.max(0, estoque[g] - (impEst[g] || 0)) / (+b.metaDias * Math.max(dem, 1e-9)) : 0; // estoque daqui em relação ao desejado
          const falta = Math.max(0, dem - (vendido[g] || 0), (semLocal || depende) && cobre < 1 ? (dem - locP) * (1.2 - Math.min(cobre, 1)) : 0);
          // concorrência: quanto mais caro o daqui em relação ao de fora, maior a fatia da procura que o comércio traz de fora
          const fatia = semLocal || COM.concorrencia === false ? 0 : clamp((preco[g] / paridade[g] - 1) / +(COM.sensibilidadeImportacao ?? 0.3), 0, +(COM.fatiaMaxImportacao ?? 0.6));
          alvo = Math.max(0, Math.max(falta, fatia * (demanda[g] || 0)) - caminho);
          // o que depende de fora: repõe até cobrir o prazo de entrega mais o estoque desejado (posição = estoque + a caminho), senão prazos longos (produtos controlados) deixam faltar
          if (semLocal || depende) { const L = rs[0].prazo, emTransito = pipeline.reduce((t, p) => t + (p.g === g ? p.q : 0), 0); alvo = Math.max(alvo, (dem - locP) * (L + +(b.metaDias || 0)) - emTransito - Math.max(0, estoque[g])); } }
        impQ[g] = 0.5 * (impQ[g] || 0) + 0.5 * alvo;
        const verba = Math.max(0, importador.caixa), qMax = rs.length ? verba / (rs[0].custo + rs[0].tar) : 0;
        const got = ocupar(rs, Math.min(impQ[g], qMax), g), obtido = got.reduce((t, x) => t + x.q, 0);
        livreImp[g] = rs.length > 0 && obtido >= 0.95 * impQ[g] && (cong[rs[0].m.id] || 0) < 0.5; // a importação não está travada por logística nem por dinheiro
        for (const { r, q } of got) {
          const pago = q * r.custo, t = q * r.tar; importador.caixa -= pago + t; pref += t; tarifasDia += t; valorImp += pago; if (RZ) RZ.ext(-pago, 'importacao');
          pipeline.push({ dia: d + r.prazo, g, q, cu: r.custo + r.tar }); impHoje[g] = (impHoje[g] || 0) + q;
        }
      }
      // chegadas: entram como oferta de amanhã, com o custo de trazer (para o preço)
      for (let i = pipeline.length - 1; i >= 0; i--) { const p = pipeline[i]; if (p.dia > d) continue; pipeline.splice(i, 1);
        const q0 = importador.prodHoje[p.g] || 0; importador.custoImp[p.g] = q0 > 0 ? (importador.custoImp[p.g] * q0 + p.cu * p.q) / (q0 + p.q) : p.cu;
        importador.prodHoje[p.g] = q0 + p.q; prodHoje[p.g] += p.q; }
    }
    pref += -subExp; gs('desenvolvimento', subExp);
    if (bImov) { carteira = Math.max(0, carteira - (prodHoje[bImov] || 0)); absorcao = 0.97 * absorcao + 0.03 * (vendido[bImov] || 0); }
    // sobrepreço das obras públicas: fica com quem produziu a obra
    if (sobreprecoDia > 0 && bObra) { const pr = ats.filter(y => (y.prodHoje[bObra] || 0) > 0), tq = pr.reduce((t, y) => t + y.prodHoje[bObra], 0); if (tq > 0) for (const y of pr) y.caixa += sobreprecoDia * y.prodHoje[bObra] / tq; }
    const sobreprecoHoje = sobreprecoDia; sobreprecoDia = 0;
    if (RZ) RZ.marca('6');
    // 6. finanças públicas: impostos, IPTU, dividendos, IR e patrimônio
    let iptuDia = 0;
    for (const x of ats) { const v = +(R.iptu || 0) * +(x.a.imoveis || 0) * x.cap; if (!v || x.a.categoria === 'publico') continue; iptuDia += v; x.caixa -= v; }
    const gastoPublico = ats.filter(x => x.a.categoria === 'publico').reduce((t, x) => t + (x.gastoDia || 0), 0);
    let federalDia = 0;
    const fin = { tarifas: tarifasDia, subsidioExportacao: subExp, vendas: impostoDia, iptu: iptuDia, dividendos: 0, renda: 0, patrimonio: 0, politicas: gastoPolitico, seguro: seguroDia, servicos: gastoPublico, fixo: 0 };
    // manutenção urbana: paga o material comprado no mercado e a mão de obra (que vai para quem trabalha); a cobertura move a qualidade urbana devagar
    let urbDia = +(R.custoFixo || 0);
    if (bemU || +(CU.trabalhoPorArea || 0) > 0) {
      const bemOk = bemU ? urbPed * fill[bemU] : 0, trab = areaUrb * +(CU.trabalhoPorArea || 0) * fundU * (preco[CU.bemTrabalho || 'trabalho'] || 0);
      urbDia += (bemU ? bemOk * preco[bemU] : 0) + trab; pagarTrabalho(trab);
      const popU = ats.reduce((t, y) => t + (y.a.categoria === 'familia' ? y.cap : 0), 0), precisa = bemU ? areaUrb * +(CU.bemPorArea || 0) : 0, cob = (precisa > 0 ? Math.min(fundU, bemOk / precisa) : fundU) * (1 - +(MOR.favelaQualidade ?? 0.5) * favela / Math.max(popU, 1)); // favela piora a qualidade urbana
      qualidade += (cob - qualidade) / Math.max(1, +(CU.diasQualidade ?? 90)); qualidade = clamp(qualidade, 0, 1);
    } else pagarTrabalho(urbDia);
    fin.fixo = urbDia; gs('infraestrutura', urbDia);
    // administração: servidores da prefeitura (gestão, câmara, fiscalização), por habitante; em contingenciamento encolhe
    { const CA = R.custoAdministrativo; fin.administracao = 0; if (CA && +CA.porHabitante > 0) { const popA = ats.reduce((t, x) => t + (x.a.categoria === 'familia' ? x.cap : 0), 0), v = +CA.porHabitante * popA * (custoVidaRef > 0 ? custoVida / custoVidaRef : 1) * Math.min(aust, austDe('administracao'));
      pref -= v; gs('administracao', v); pagarTrabalho(v); fin.administracao = v; } }
    pref += impostoDia + iptuDia - gastoPolitico - seguroDia - urbDia;
    // fundo de participação: repasse por habitante, com cortes ocasionais (crise de arrecadação lá fora)
    { const popT = ats.reduce((t, x) => t + (x.a.categoria === 'familia' ? x.cap : 0), 0);
      if (corteFPM && d > corteFPM.fim) corteFPM = null;
      if (!corteFPM && rnd() < +(R.probCorteFPM || 0)) { corteFPM = { f: 0.6 + 0.3 * rnd(), fim: d + 60 + Math.floor(120 * rnd()) }; H.eventos.push({ dia: d, nome: `Corte no fundo de participação (−${Math.round((1 - corteFPM.f) * 100)}%)`, alvo: 'Prefeitura' }); }
      fin.fpm = +(R.fpmPorHabitante || 0) * popT * (corteFPM ? corteFPM.f : 1); pref += fin.fpm; if (RZ) RZ.ext(fin.fpm, 'fpm');
      // transferências vinculadas (saúde, educação): vão direto para o fundo da secretaria
      fin.transfVinc = 0; transfSec = {}; for (const t of R.transferenciasVinculadas || []) { const v = +(t.porHabitante || 0) * popT; pref += v; fin.transfVinc += v; if (RZ) RZ.ext(v, 'transfVinculada'); transfSec[secDe(t.secretaria)] = (transfSec[secDe(t.secretaria)] || 0) + v; } }
    // regra fiscal: a prefeitura guarda uma reserva (dias de despesa); acima dela, uma parte da sobra vai por dia para o destino escolhido
    despesaMedia = despesaMedia ? 0.98 * despesaMedia + 0.02 * (gastoPublico + gastoPolitico + seguroDia + urbDia) : gastoPublico + gastoPolitico + seguroDia + urbDia;
    fin.investimentoAuto = 0; fin.devolucao = 0;
    { const RF = R.regraFiscal || {}, sobra = (pref - SECS.reduce((t, s) => t + sec[s.id].fundo, 0) - reservaC) - +(RF.reservaDias ?? 90) * despesaMedia, uso = sobra > 0 ? sobra * +(RF.velocidade ?? 0.02) : 0;
      if (uso > 0 && RF.destino === 'investimento') {
        // amplia onde há pressão: serviço que não atende a procura ou infraestrutura de transporte acima de 80% de uso
        const capM = {}; for (const m of modais) capM[m.bemCapacidade] = capModal(m) > 0 ? (usoHoje[m.id] || 0) / capModal(m) : 0;
        const pres = ats.filter(x => x.a.categoria === 'publico' && +x.a.custoExpansao > 0 && x.cap > 0).map(x => { const g = recs['r:' + x.a.id] ? null : (x.partes || [])[0]?.r.produz; let p = 0;
          for (const pt of x.partes || []) { const b = pt.r.produz; if (!b) continue; if (capM[b] != null) p = Math.max(p, capM[b] - 0.8); else if (demanda[b] > 0) p = Math.max(p, 1 - (vendido[b] || 0) / demanda[b] - 0.02); }
          return { x, p: Math.max(0, p) }; }).filter(o => o.p > 0);
        const tp = pres.reduce((t, o) => t + o.p, 0);
        if (tp > 0) for (const { x, p } of pres) { const v = uso * p / tp; if (!abrirObra(x, v / +x.a.custoExpansao, d, 'Ampliação: ' + x.a.nome)) { x.cap += v / +x.a.custoExpansao; pref -= v; gs(x.a.secretaria, v); pagarTrabalho(v); } fin.investimentoAuto += v; }
      } else if (uso > 0 && RF.destino === 'devolucao') {
        const fam = ats.filter(x => x.a.categoria === 'familia' && x.cap > 0), tc = fam.reduce((t, x) => t + x.cap, 0);
        if (tc > 0) { for (const x of fam) { const v = uso * x.cap / tc; x.caixa += v; x.rendaDia += v; } pref -= uso; fin.devolucao = uso; }
      }
      fin.reservaAlvo = +(RF.reservaDias ?? 90) * despesaMedia; }
    for (const x of ats) if ((x.a.categoria === 'empresa' || x.a.categoria === 'comercio' || (x.a.categoria === 'banco' && !x.a.publico)) && x.a.dono && x.caixa > 0) {
      const donos = [].concat(x.a.dono).map(id => porId[id]).filter(Boolean), tc = donos.reduce((t, y) => t + y.cap, 0); if (!donos.length || !tc) continue;
      const reserva = x.a.categoria === 'banco' ? 1.5 * +(x.a.capitalMinimo || 0) * Math.max(1, x.emprestado || 0) + +(x.a.caixaInicial || 0) : x.a.categoria === 'comercio' ? +(x.a.caixaInicial || 0) : +(R.reservaEmpresasDias ?? 3) * Math.max(x.gastoDia || 0, x.gastoMed || 0); // capital de giro antes de distribuir lucro
      const v = Math.max(0, x.caixa - reserva) * +(R.dividendos || 0), t = v * +(R.impostoDividendos || 0);
      x.caixa -= v; fin.dividendos += t; if (!R.impostosFederaisNaCidade) { federalDia += t; if (RZ) RZ.ext(-t, 'federal'); } else pref += t;
      for (const dono of donos) { const p = (v - t) * dono.cap / tc; dono.caixa += p; dono.receitaOntem += p; dono.rendaDia += p; }
    }
    // cesta de fora: as famílias gastam uma parte da renda em bens que a cidade não produz (roupa, eletrônicos, combustível...); o ICMS e a margem do varejo ficam, o resto sai da cidade
    let cestaDia = 0;
    { const CI = R.cestaImportada; if (CI && +CI.fracao > 0) { const mgV = +(CI.margemVarejo ?? 0.25), tr = +(CI.trabalhoVarejo ?? 0.5);
      for (const x of ats) { if (x.a.categoria !== 'familia' || x.cap <= 0) continue; const v = Math.min(Math.max(0, x.rendaDia) * +CI.fracao, Math.max(0, x.caixa)); if (!(v > 0)) continue;
        x.caixa -= v; cestaDia += v; const imp = v * +R.imposto, mun = imp * +(R.cotaParteICMS ?? 1), marg = (v - imp) * mgV;
        impostoDia += mun; impostoFora += imp - mun; if (RZ) RZ.ext(-(imp - mun), 'icmsEstado'); icmsDia += imp; pref += mun; fin.vendas += mun;
        pagarTrabalho(marg * tr); if (importador) importador.caixa += marg * (1 - tr); else pagarTrabalho(marg * (1 - tr));
        valorImp += v - imp - marg; if (RZ) RZ.ext(-(v - imp - marg), 'cesta'); } }
      fin.cesta = cestaDia; }
    const faixas = (R.faixasIR || []).slice().sort((p, q) => (p.ate ?? Infinity) - (q.ate ?? Infinity));
    for (const x of ats) {
      if (x.a.categoria !== 'familia' || x.cap <= 0) { x.rendaDia = 0; continue; }
      const pc = x.rendaDia / x.cap; let ir = 0, piso = 0;
      for (const f of faixas) { const teto = f.ate ?? Infinity; if (pc > piso) ir += (Math.min(pc, teto) - piso) * +f.aliquota; piso = teto; }
      const lim = R.patrimonioLimite == null ? Infinity : +R.patrimonioLimite, pat = Math.max(0, x.caixa / x.cap - lim) * +(R.patrimonioAliquota || 0);
      x.rendaPc = pc;
      const t = (ir + pat) * x.cap; x.caixa -= t; if (!R.impostosFederaisNaCidade) { federalDia += t; if (RZ) RZ.ext(-t, 'federal'); } else pref += t; fin.renda += ir * x.cap; fin.patrimonio += pat * x.cap; x.rendaDia = 0;
    }
    if (RZ) RZ.marca('6b');
    // 6b. juros: depósitos rendem, dívidas pagam; o resultado é dos bancos
    let perdas = 0;
    const perdaBancaria = v => { perdas += v; };
    if (bancos.length) {
      let recebe = 0, paga = 0, emprestado = 0;
      for (const x of ats) {
        if (x.a.categoria === 'banco' || x.a.categoria === 'publico') continue;
        if (x.caixa > 0) { const j = x.caixa * rDep; x.caixa += j; paga += j; }
        else if (x.caixa < 0) { const j = -x.caixa * (x.a.categoria === 'familia' ? rFam : rEmp); x.caixa -= j; recebe += j; emprestado -= x.caixa; }
      }
      // financiamentos imobiliários: a família paga a parcela (juros vão para o banco; a amortização some com a dívida); atraso longo leva à retomada do imóvel
      fin.parcelas = 0; fin.saldoFinanciamento = 0; retomadasDia = 0;
      for (const x of ats) { if (x.a.categoria !== 'familia' || !(x.hip > 0)) continue;
        const r = Math.max(rHip, 1e-9), n = Math.max(30, x.hipN || 30), parc = x.hip * r / (1 - (1 + r) ** -n), j = x.hip * r;
        x.caixa -= parc; recebe += j; x.hip = Math.max(0, x.hip - (parc - j)); x.hipN = n - 1; fin.parcelas += parc; x.parcHip = parc;
        // retomada: atraso acima de X dias de parcela (o caixa negativo do grupo) devolve imóveis ao estoque; quem perdeu volta a pagar aluguel
        const atraso = -x.caixa / Math.max(parc, 1e-9);
        if (bImov && x.caixa < 0 && atraso > +(MOR.atrasoRetomadaDias ?? 90) && x.inq) { const fr = +(MOR.retomadaDia ?? 0.01), q = x.cap * fr, h = x.hip * fr, un = q * +(MOR.pessoasPorImovel ? 1 / +MOR.pessoasPorImovel : 0.4), leilao = un * preco[bImov] * +(MOR.valorLeilao ?? 0.7);
          const incs = ats.filter(y => (y.a.receitas || []).includes(INC.receita || 'incorporacao')), tc = incs.reduce((t, y) => t + y.cap, 0); if (tc > 0) for (const y of incs) y.caixa -= leilao * y.cap / tc;
          x.hip -= h; perdaBancaria(Math.max(0, h - leilao)); estoque[bImov] += un; const pc = x.caixa / x.cap; x.cap -= q; x.caixa -= pc * q; x.inq.cap += q; x.inq.caixa += pc * q; retomadasDia += un; }
        fin.saldoFinanciamento += x.hip; emprestado += x.hip; }
      if (pref > 0) { const j = pref * rDep; pref += j; paga += j; fin.jurosPrefeitura = j; } else if (pref < 0) { const j = -pref * rPref; pref -= j; recebe += j; emprestado -= pref; fin.jurosPrefeitura = -j; }
      fin.jurosRecebidos = recebe; fin.jurosPagos = paga; for (const b of bancos) { b.emprestado = emprestado * parte.emp[b.a.id]; b.resultado = recebe * parte.emp[b.a.id] - paga * parte.dep[b.a.id]; }
      fin.juros = 0;
    }
    if (RZ) RZ.marca('7');
    // 7. eventos, com condição opcional (só para quem usa uma receita ou consome um bem)
    for (const e of cat.eventos || []) {
      for (const x of ats) {
        if (!(x.a.id === e.alvo || e.alvo === '*')) continue;
        let exp = 1;
        if (e.condReceita) exp = x.mix[e.condReceita] || 0;
        if (e.condBem) exp = Object.entries(x.mix).reduce((t, [rid, sh]) => t + (recs[rid]?.insumos.some(i => i.bem === e.condBem) ? sh : 0), 0);
        if (exp <= 0.001 || x.cap <= 0) continue;
        let pe = +e.probabilidade * (e.agravadoPorDesigualdade ? 1 + +(R.crime?.pesoDesigualdade ?? 3) * desigualdade + +(R.crime?.pesoDesemprego ?? 2) * desempregoGeral : 1); if (e.mitigadoPor && bens[e.mitigadoPor.bem]) { const popT = ats.reduce((t, y) => t + (y.a.categoria === 'familia' ? y.cap : 0), 0), cob = clamp((prodOntem[e.mitigadoPor.bem] || 0) / Math.max(1e-9, popT * +(e.mitigadoPor.porHabitante || 0.05)), 0, 1); pe *= 1 - +(e.mitigadoPor.reducao ?? 0.8) * cob; }
        if (rnd() < pe) {
          if (e.efeito === 'capital') x.cap *= 1 - +e.valor * exp;
          else { const c = +e.valor * x.cap * exp; if (x.a.categoria === 'publico') { pref -= c; gs(x.a.secretaria, c); } else x.caixa -= c; if (RZ) RZ.ext(-c, 'eventos'); }
          H.eventos.push({ dia: d, nome: e.nome, alvo: x.a.nome });
        }
      }
    }
    if (RZ) RZ.marca('8');
    // 8. fluxos de pessoas: nascimento, crescimento, qualificação, desatualização, compra de imóvel, envelhecimento
    const ritmo = {}; for (const t of cat.tecnologias || []) { const h = techHist[t.id], ant = h.length >= 7 ? h[h.length - 7] : (h[0] ?? tech[t.id]); ritmo[t.id] = clamp(100 * (tech[t.id] - ant) / Math.max(ant, 100) / 7, 0, 5); } // % ao dia, limitado a 5
    const mov = [];
    for (const f of cat.fluxos || []) {
      if (f.ativo === false) { H.fluxos[f.id].push(0); continue; }
      const para = porId[f.para]; let tot = 0;
      for (const de of [].concat(f.de || [])) {
        const x = porId[de]; if (!x || (!para && f.tipo !== 'saida') || x.cap <= 0) continue;
        let mult = 1;
        if (f.condicao === 'bemestar') mult = clamp(x.sat ?? 1, 0, 1);
        else if (f.condicao === 'bem') mult = clamp(x.atend[f.condBem] ?? 0, 0, 1);
        else if (f.condicao === 'bemInverso') mult = 1 - clamp(x.atend[f.condBem] ?? 0, 0, 1);
        else if (f.condicao === 'patrimonio') {
          // com bancos, o patrimônio paga só a entrada; o resto é financiado se couber no limite de financiamento
          const sub = f.compra ? clamp(modVal('programaHabitacional', x.a.id, d), 0, 1) : 0;
          const ct = (+(f.custo || 0) + (f.compra && bens[f.compra.bem] ? +(f.compra.porPessoa || 0) * preco[f.compra.bem] : 0)) * (1 - sub);
          const entradaPc = f.compra && MOR.entrada != null ? +MOR.entrada * ct : +f.condValor;
          mult = clamp((x.caixa / x.cap - entradaPc) / Math.max(entradaPc * 0.5, 1), 0, 1);
          // comprar só compensa se a parcela do financiamento cabe perto do aluguel que a família paga
          if (f.compra && bAlug && bancos.length && MOR.financiamento !== false) {
            // financiamento: a parcela tem de caber na renda (comprometimento máximo) e não pode passar muito do aluguel que a família paga (o quanto aceita pagar a mais para ter casa própria)
            const r = Math.max(rHip, 1e-7), n = +(MOR.prazoFinanciamentoDias ?? 10950), parc = (ct - entradaPc) * r / (1 - (1 + r) ** -n), al = preco[bAlug], renda = Math.max(x.rendaMed || 0, 0) / Math.max(x.cap, 1e-9);
            mult *= clamp((+(MOR.comprometimentoRenda ?? 0.3) * renda - parc) / Math.max(0.1 * renda, 1e-9), 0, 1) * clamp((al * +(MOR.premioCasaPropria ?? 1.8) - parc) / Math.max(al * 0.6, 1e-9), 0, 1) * crunch;
          } else if (bancos.length && ct > 0) { const cabe = crunch * +(R.financiamentoDias || 0) * (x.rendaPc ?? 0); mult *= clamp((x.caixa / x.cap - ct + cabe) / Math.max(ct * 0.5, 1), 0, 1); }
        }
        if (f.tecnologia) mult *= 1 + +(f.fatorTecnologia || 0) * (ritmo[f.tecnologia] || 0);
        // só compensa mudar se o grupo de destino ganha mais (vantagem relativa exigida para o fluxo ser pleno)
                // renda esperada: média entre empregados e desempregados daquela área e situação (a chance de conseguir emprego conta)
        const rRef = y => { if (!y.a.vinculo) return y.rendaPc ?? 0; const e = y.a.vinculo === 'E' ? y : y.gemeo, u = y.a.vinculo === 'D' ? y : y.gemeo, t = e.cap + u.cap; return t > 0 ? ((e.rendaPc ?? 0) * e.cap + (u.rendaPc ?? 0) * u.cap) / t : (e.rendaPc ?? 0); };
        if (+f.vantagemRenda > 0 && para) mult *= clamp((rRef(para) / Math.max(rRef(x), 1e-9) - 1) / +f.vantagemRenda, 0, 1);
        const q = Math.min(x.cap * +f.taxa * mult, f.tipo === 'nascimento' ? Infinity : x.cap * 0.5);
        if (q > 0) { mov.push({ f, x, para, q }); tot += q; }
      }
      H.fluxos[f.id].push(tot);
    }
    let vendaImoveis = 0, subHab = 0, vendaPlanta = 0, finNovo = 0;
    for (let { f, x, para, q } of mov) {
      if (f.tipo === 'nascimento') { para.cap += q; continue; }
      if (f.tipo === 'saida') { x.cap -= q; continue; } // morte ou saída da cidade: o patrimônio fica com o grupo
      // compra de um bem na mudança (casa própria compra imóvel pronto, do estoque, ao preço de mercado; se não há imóvel, menos gente muda)
      if (f.compra && bens[f.compra.bem]) { const g = f.compra.bem, pp = Math.max(+(f.compra.porPessoa || 0), 1e-9), un = q * pp, disp = Math.max(0, estoque[g] - pendentes.reduce((t, p) => t + p.un, 0));
        if (un > disp) { // sem imóvel pronto: compra na planta (paga uma entrada menor agora e muda quando a unidade fica pronta)
          const resto = (un - disp) / pp, livreC = Math.max(0, carteira - pendentes.reduce((t, p) => t + p.un, 0));
          if (g === bImov && livreC > 0 && MOR.entradaPlanta != null) { const qp = Math.min(resto, livreC / pp), v = qp * pp * preco[g] * (1 - +(INC.descontoPlanta ?? 0.1)), sub = clamp(modVal('programaHabitacional', x.a.id, d), 0, 1), ent = v * (1 - sub) * +MOR.entradaPlanta;
            if (qp > 1e-6 && x.caixa / Math.max(x.cap, 1e-9) > ent / qp) { x.caixa -= ent; if (sub > 0) { pref -= v * sub; gs('assistencia', v * sub); subHab += v * sub; } const incs = ats.filter(y => (y.a.receitas || []).includes(INC.receita || 'incorporacao')), tc = incs.reduce((t, y) => t + y.cap, 0); for (const y of incs) y.caixa += (ent + v * sub) * y.cap / Math.max(tc, 1e-9); pendentes.push({ x, para, q: qp, un: qp * pp, resta: v * (1 - sub) - ent }); vendaPlanta += qp * pp; } }
          q = disp / pp; } }
      if (!(q > 0)) continue;
      const pc = x.caixa / Math.max(x.cap, 1e-9), leva = pc * q, custo = +(f.custo || 0) * q;
      levaHip(x, para, q); x.cap -= q; x.caixa -= leva; para.cap += q; para.caixa += leva - custo;
      if (custo) pagarTrabalho(custo);
      if (f.compra && bens[f.compra.bem]) { const g = f.compra.bem, un = q * +(f.compra.porPessoa || 0), v = un * preco[g], sub = clamp(modVal('programaHabitacional', x.a.id, d), 0, 1); estoque[g] -= un; if (g === bImov && bancos.length && MOR.financiamento !== false) { const ent = v * (1 - sub) * +(MOR.entrada ?? 0.2); para.caixa -= ent; novoHip(para, v * (1 - sub) - ent, +(MOR.prazoFinanciamentoDias ?? 10950)); finNovo += v * (1 - sub) - ent; } else para.caixa -= v * (1 - sub); if (sub > 0) { pref -= v * sub; gs('assistencia', v * sub); subHab += v * sub; } vendaImoveis += v;
        // o imóvel vendido é de quem o construiu (incorporadoras), na proporção da capacidade
        const pr = ats.filter(y => (y.a.receitas || []).some(id => recs[id]?.produz === g)), tc = pr.reduce((t, y) => t + y.cap, 0), rec = v * (1 - 0) ;
        if (tc > 0) for (const y of pr) y.caixa += rec * y.cap / tc; else if (pr.length) pr[0].caixa += rec; else pref += rec; }
    }
    // entrega das unidades vendidas na planta: a família muda quando o imóvel fica pronto e paga o resto (financiado)
    if (bImov) for (let k = 0; k < pendentes.length; k++) { const p = pendentes[k]; if (estoque[bImov] < p.un - 1e-9) break;
      const q = Math.min(p.q, p.x.cap), pc = p.x.caixa / Math.max(p.x.cap, 1e-9); levaHip(p.x, p.para, q); p.x.cap -= q; p.x.caixa -= pc * q; p.para.cap += q; if (bancos.length && MOR.financiamento !== false) { p.para.caixa += pc * q; novoHip(p.para, p.resta * q / p.q, +(MOR.prazoFinanciamentoDias ?? 10950)); finNovo += p.resta * q / p.q; } else p.para.caixa += pc * q - p.resta * q / p.q; estoque[bImov] -= p.un;
      const incs = ats.filter(y => (y.a.receitas || []).includes(INC.receita || 'incorporacao')), tc = incs.reduce((t, y) => t + y.cap, 0); for (const y of incs) y.caixa += p.resta * (q / p.q) * y.cap / Math.max(tc, 1e-9); if (q < p.q) for (const y of incs) y.caixa += 0; // quem saiu do grupo antes da entrega perde a unidade (vai ao estoque)
      vendaImoveis += p.resta; pendentes.splice(k, 1); k--; }
    if (bImov) absorcao += 0.03 * vendaPlanta;
    if (RZ) RZ.marca('9');
    // 9. capacidade de amanhã
    for (const x of ats) {
      const a = x.a;
      if (a.categoria === 'banco') continue;
      if (a.categoria === 'comercio') { x.prodOntem = x.prodHoje; continue; }
      // inadimplência: família muito acima do limite tem metade da dívida perdoada (prejuízo do banco)
      if (bancos.length && a.categoria === 'familia' && x.cap > 0 && x.caixa < -Math.max(+(R.inadimplenciaDias || 120) * (x.rendaMed || 0), 50 * x.cap)) { const v = -x.caixa / 2; x.caixa += v; perdaBancaria(v); H.eventos.push({ dia: d, nome: 'Inadimplência', alvo: a.nome }); }
      if (a.categoria === 'empresa' && x.caixa < -Math.max(1.5 * (x.limite || 0), 1)) {
        if (bancos.length) perdaBancaria(-x.caixa); x.caixa = 0; x.cap *= 1 - +(R.perdaFalencia ?? 0.3); H.eventos.push({ dia: d, nome: 'Falência e reestruturação', alvo: a.nome });
      }
      const dep = +a.depreciacao * (1 + 2 * (1 - (x.man ?? 1)));
      let taxa;
      if (a.categoria === 'familia') { const morF = bAlug && x.pede.some(e => e.i.bem === bAlug) && demanda[bAlug] > 0 ? 1 - +(MOR.favelaBemEstar ?? 0.4) * favela / demanda[bAlug] : 1;
        const sat = (0.7 * x.ess * (x.fE ?? 1) + 0.3 * x.opt * (x.fO ?? 1)) * (1 - +(R.custoUrbano?.efeitoBemEstar ?? 0.2) * (1 - qualidade)) * morF; x.sat = sat; taxa = +a.crescimento + +a.investimento * clamp((sat - +(R.limiarBemEstar || 0.9)) * 10, -1, 1) - dep; }
      else if (a.categoria === 'empresa') {
        // investir só compensa se a margem passa do custo do dinheiro (juros ao ano × peso)
        const jurosAno = bancos.length ? (1 + rEmp) ** 365 - 1 : 0;
        const u = x.util ?? 1, mi = (x.m > 0 ? x.m * clamp((u - 0.8) / 0.2, 0, 1) : x.m) - +(R.pesoJurosInvestimento || 0) * jurosAno;
        taxa = +a.crescimento + +a.investimento * mi - dep - 0.02 * Math.max(0, 0.6 - u);
      } else taxa = +a.crescimento - dep;
      // obras que terminaram entregam a capacidade
      if (x.obras) for (let k = x.obras.length - 1; k >= 0; k--) { const o = x.obras[k]; if (o.inicio <= d && Object.values(o.rest).every(r => r <= 1e-6)) { x.cap += o.cap; x.obras.splice(k, 1); if (o.publica) H.eventos.push({ dia: d, nome: `Obra concluída: ${o.nome} (+${fmtN(o.cap)})`, alvo: a.nome }); } }
      const req = a.categoria === 'empresa' && +a.custoExpansao > 0 ? reqPorCap(a) : null;
      if (req) {
        // empresa encomenda reposição do desgaste + ampliação (uma obra por vez): obra + máquinas (ou imóveis) e mão de obra extra para instalar; enquanto isso, a capacidade se desgasta
        const bruta = taxa + dep;
        if (bruta > 0 && !(x.obras || []).length) { const cu = custoReq(req, 1) * (1 + +(CC.fracInstalacao ?? 0.1)), nova = Math.min(Math.max(x.cap, 0.05 * +a.capacidadeInicial) * bruta * +(CC.loteDias ?? 30), Math.max(0, x.caixa + 0.5 * (x.limite || 0)) / Math.max(cu, 1e-9));
          if (nova > 1e-6) { abrirObra(x, nova, d); const inst = custoReq(req, nova) * +(CC.fracInstalacao ?? 0.1); x.caixa -= inst; pagarTrabalho(inst); } }
        x.cap = Math.max(0, x.cap * (1 - dep));
      } else if (taxa > 0 && a.categoria === 'empresa' && +a.custoExpansao > 0) {
        const ce = +a.custoExpansao, nova = Math.min(Math.max(x.cap, 0.05 * +a.capacidadeInicial) * taxa, Math.max(0, x.caixa + 0.5 * (x.limite || 0)) / ce);
        x.caixa -= nova * ce; x.cap += nova; pagarTrabalho(nova * ce);
      } else if (a.categoria === 'publico' && +a.custoExpansao > 0 && x.cap > 0 && R.reposicaoPublica !== false) {
        // serviço público: a secretaria repõe o desgaste (reformas, equipamentos); em contingenciamento repõe só uma parte e a capacidade encolhe
        const fa = Math.min(aust, austDe(a.secretaria || 'infraestrutura')), rep = x.cap * dep * fa, c = rep * +a.custoExpansao * (custoVidaRef > 0 ? custoVida / custoVidaRef : 1);
        pref -= c; gs(a.secretaria || 'infraestrutura', c); pagarTrabalho(c); fin.reposicao = (fin.reposicao || 0) + c;
        x.cap = Math.max(0, x.cap * (1 + taxa) + rep);
      } else x.cap = Math.max(0, x.cap * (1 + taxa));
      x.prodOntem = x.prodHoje;
    }
    if (RZ) RZ.marca('9b');
    // 9b. mercado de trabalho: reajuste anual pela inflação, saídas (pedidos de demissão e demissões com indenização), troca de emprego por salário melhor e contratações
    fin.indenizacoes = 0;
    if (EMP) {
      
      const ciclo = Math.max(1, +(R.reajusteDias || 365));
      // data-base: cada contrato é corrigido pela inflação desde que foi assinado (ou desde o último reajuste); nunca para baixo
      if (R.reajusteInflacao && d % ciclo === 0 && custoVida > 0) {
        let t = 0, q = 0; for (const x of empregadores) for (const g of lab) if (x.sal[g] && x.cvRef[g] > 0) { const fr = Math.max(1, custoVida / x.cvRef[g]); x.sal[g] *= fr; x.cvRef[g] = custoVida; t += (fr - 1) * (x.vinc[g] || 0); q += x.vinc[g] || 0; }
        H.eventos.push({ dia: d, nome: `Reajuste salarial pela inflação (média ${(q ? 100 * t / q : 0).toFixed(1)}%)`, alvo: 'Contratos de trabalho' });
      }
      let migr = 0;
      for (const g of lab) {
        const E = celE[g], D = celD[g], PE = somaCap(E), PD = somaCap(D), w = preco[g];
        upp[g] = PE + PD > 0 ? E.concat(D).reduce((t, x) => t + x.cap * +(recs['r:' + x.a.id]?.qtdProduzida || 0), 0) / (PE + PD) : 0.7;
        const prod0 = PE > 0 ? clamp(prodHoje[g] / (PE * upp[g]), 0.6, 1) : 1; prodEsp[g] = 0.97 * (prodEsp[g] ?? prod0) + 0.03 * prod0; const prod = prodEsp[g]; // produtividade esperada: média lenta
        // a. população e contratos batem: aposentadoria, mortes e mudança de área encerram contratos; quem sobrou empregado sem contrato vai para o desemprego
        let SV = empregadores.reduce((t, x) => t + (x.vinc[g] || 0), 0);
        if (SV > PE) { for (const x of empregadores) x.vinc[g] = (x.vinc[g] || 0) * PE / SV; SV = PE; }
        else if (PE > SV + 1e-9) moverVinculo(E, PE - SV);
        // b. saídas
        let sep = 0, indT = 0;
        // para contratar, a empresa desconta o que falta de outros insumos; para demitir, não (falta passageira não vira demissão)
        const quer = x => x.precisa[g] * (x.essNL ?? 1) / Math.max(upp[g] * prod, 1e-9), querDemitir = x => x.precisa[g] / Math.max(upp[g] * prod, 1e-9);
        for (const x of empregadores) {
          const v0 = x.vinc[g] || 0; if (!(v0 > 0)) continue;
          const pede = v0 * +(R.rotatividade || 0); // mudança, insatisfação
          const exc = Math.max(0, v0 - pede - querDemitir(x)), dem = exc * +(x.a.velocidadeDemissao ?? R.velocidadeDemissao ?? 0.05); // contratos por obra (construção) desligam mais rápido // demite aos poucos o excesso
          x.vinc[g] = v0 - pede - dem; sep += pede + dem;
          const ind = dem * upp[g] * (x.sal[g] || 0) * +(x.a.indenizacaoDias ?? R.indenizacaoDias ?? 0);
          if (ind > 0) { if (x.a.categoria === 'publico') { pref -= ind; gs(x.a.secretaria, ind); fin.indenizacoes += ind; } else x.caixa -= ind; indT += ind; }
        }
        // c. vagas e procura: desempregados (com os que acabaram de sair) e empregados ganhando abaixo do mercado
        const vaga = {}, oferta = {}, busca = {}; let TV = 0, TB = 0;
        for (const x of empregadores) {
          vaga[x.a.id] = Math.max(0, quer(x) - (x.vinc[g] || 0)); TV += vaga[x.a.id];
          // quem lucra e tem pressa oferece acima do mercado (até + prêmio)
          oferta[x.a.id] = w * (1 + +(R.premioContratacao ?? 0.2) * clamp(x.m, 0, 1) * clamp(vaga[x.a.id] / Math.max(quer(x), 1e-9), 0, 1));
          busca[x.a.id] = (x.vinc[g] || 0) > 0 && x.sal[g] < w ? x.vinc[g] * +(R.trocaEmprego || 0) * clamp((w / x.sal[g] - 1) / 0.2, 0, 1) : 0; TB += busca[x.a.id];
        }
        const U = PD + sep, cont = Math.min(TV, (U + TB) * +(R.velocidadeContratacao ?? 0.2));
        // d. contratações: quem oferece mais preenche primeiro
        const ent = {}; let resta = cont, abertas = empregadores.filter(x => vaga[x.a.id] > 1e-9);
        for (let it = 0; it < 4 && resta > 1e-9 && abertas.length; it++) {
          const peso = x => (vaga[x.a.id] - (ent[x.a.id] || 0)) * (oferta[x.a.id] / Math.max(w, 1e-9)) ** 4, tp = abertas.reduce((t, x) => t + peso(x), 0); if (!(tp > 0)) break;
          let usado = 0; for (const x of abertas) { const q = Math.min(resta * peso(x) / tp, vaga[x.a.id] - (ent[x.a.id] || 0)); ent[x.a.id] = (ent[x.a.id] || 0) + q; usado += q; }
          resta -= usado; abertas = abertas.filter(x => vaga[x.a.id] - ent[x.a.id] > 1e-9);
        }
        const deBusca = U + TB > 0 ? cont * TB / (U + TB) : 0, deDesemp = cont - deBusca;
        for (const x of empregadores) { if (TB > 0 && busca[x.a.id] > 0) x.vinc[g] -= busca[x.a.id] * deBusca / TB; }
        for (const x of empregadores) { const q = ent[x.a.id] || 0; if (q > 0) { const v0 = Math.max(0, x.vinc[g] || 0); x.sal[g] = ((x.sal[g] || w) * v0 + oferta[x.a.id] * q) / (v0 + q); x.cvRef[g] = ((x.cvRef[g] || custoVida) * v0 + custoVida * q) / (v0 + q); x.vinc[g] = v0 + q; } }
        // e. pessoas: saldo entre quem saiu e quem foi contratado do desemprego; a indenização vai para o caixa dos desempregados
        const saldo = sep - deDesemp; if (saldo > 0) moverVinculo(E, saldo); else moverVinculo(D, -saldo);
        const PD2 = somaCap(D); if (indT > 0 && PD2 > 0) for (const x of D) x.caixa += indT * x.cap / PD2;
        // migração de trabalhadores: vagas que sobram atraem gente de fora; desemprego alto faz gente ir embora (chegam e saem como desempregados)
        const mv = +(R.migracaoTrabalho || 0);
        if (mv > 0) {
          const sobra = Math.max(0, TV - cont - PD2), tot = somaCap(E) + PD2, exc = PD2 - +(R.desempregoEmigracao ?? 0.08) * tot;
          if (sobra > 0) { const ref = PD2 > 0 ? D : E, tr = somaCap(ref); if (tr > 0) for (const x of ref) { const alvoD = x.a.vinculo === 'D' ? x : x.gemeo, q = mv * sobra * x.cap / tr; alvoD.cap += q; } migr += mv * sobra; }
          else if (exc > 0 && PD2 > 0) { const q = mv * exc; for (const x of D) { const qx = q * x.cap / PD2, pc = x.caixa / Math.max(x.cap, 1e-9); levaHip(x, null, qx); x.cap -= qx; x.caixa -= pc * qx; if (RZ) RZ.ext(-(pc * qx - 0), 'emigracao'); } migr -= q; }
        }
        vagasT[g] = Math.max(0, TV - cont); desempT[g] = somaCap(D);
        const salM = empregadores.reduce((t, x) => t + (x.vinc[g] || 0) * (x.sal[g] || 0), 0), vt = empregadores.reduce((t, x) => t + (x.vinc[g] || 0), 0);
        const hg = H.emprego[g] = H.emprego[g] || { empregados: [], desempregados: [], vagas: [], salMedio: [], contratacoes: [], saidas: [] };
        hg.empregados.push(somaCap(E)); hg.desempregados.push(PD2); hg.vagas.push(vagasT[g]); hg.salMedio.push(vt > 0 ? salM / vt : w); hg.contratacoes.push(cont); hg.saidas.push(sep);
      }
    }
    let finBP = 0;
    // resultado dos bancos: lucro do privado fica no capital dele; o público devolve (ou cobra) à prefeitura
    if (bancos.length) {
      for (const b of bancos) {
        const r = (b.resultado || 0) - perdas * parte.emp[b.a.id];
        if (b.a.publico) { pref += r; finBP += r; } else b.caixa += r;
      }
      // migração lenta de clientes: empréstimos para o spread menor (se o banco não estiver travado), depósitos para o rendimento maior
      const v = +(R.velocidadeBancos ?? 0.01);
      const custoB = b => +(b.a.spreadEmpresa || 0) + +(b.a.spreadFamilia || 0);
      const melhorE = bancos.filter(b => !travado(b)).sort((p, q) => custoB(p) - custoB(q))[0], melhorD = bancos.slice().sort((p, q) => +q.a.rendimento - +p.a.rendimento)[0];
      for (const b of bancos) {
        if (melhorE && b !== melhorE) { const q = parte.emp[b.a.id] * v * (travado(b) ? 5 : 1); parte.emp[b.a.id] -= q; parte.emp[melhorE.a.id] += q; }
        if (b !== melhorD) { const q = parte.dep[b.a.id] * v; parte.dep[b.a.id] -= q; parte.dep[melhorD.a.id] += q; }
        if (travado(b) && !b.travadoAntes) H.eventos.push({ dia: d, nome: 'Crise de crédito: banco abaixo do capital mínimo', alvo: b.a.nome });
        b.travadoAntes = travado(b);
      }
    }
    if (RZ) RZ.marca('10');
    // 10. preços de amanhã: custo médio de quem produz + imposto + margem (ou oferta e procura, para o que as famílias vendem)
    for (const b of cat.bens) {
      const g = b.id;
      if (!b.gratuito) {
        const meta = +b.metaDias * demanda[g], gap0 = clamp((meta - estoque[g]) / Math.max(meta, 1), -1, 1);
        const gap = gap0;
        const prods = ats.filter(x => (x.prodHoje[g] || 0) > 0);
        if (g === bAlug) {
          // aluguel: o de mercado (contratos novos) segue a vacância; o pago (contratos) se renova aos poucos e tem reajuste anual pela inflação
          const ofF = ofForm[g] || 0, vf = vendForm[g] || 0; ocupFormal = ofF > 0 ? Math.min(1, vf / ofF) : 1; capFormal = ofF;
          const vac = 1 - ocupFormal, vn = +(MV.vacanciaNatural ?? 0.05);
          let piso = 0; { let q = 0, cm = 0; for (const x of prods) for (const p of x.partes || []) if (p.r.produz === g) { const qq = p.plan * +p.r.qtdProduzida; q += qq; cm += qq * (x.custoUnit[p.r.id] || 0); } piso = q ? cm / q / (b.isentoVendas ? 1 : 1 - +(b.servico ? R.impostoServicos ?? R.imposto : R.imposto)) : 0; }
          aluguelMercado = Math.max(piso, aluguelMercado * (1 + +(MV.sensibilidade ?? 0.01) * clamp((vn - vac) / Math.max(vn, 0.01), -1, 1)));
          const rot = +(MV.rotatividade ?? 0.003); preco[g] = preco[g] * (1 - rot) + aluguelMercado * rot;
          if (!cvAluguel) cvAluguel = custoVida;
          if (MV.reajusteAnual !== false && d % Math.max(1, +(R.reajusteDias || 365)) === 0 && cvAluguel > 0) { preco[g] *= Math.max(1, custoVida / cvAluguel); cvAluguel = custoVida; }
        }
        else if (b.mercadoEstoque) {
          // imóvel: preço pelo estoque à venda em dias de vendas (pouco estoque encarece; encalhe barateia), com piso em parte do custo de construir
          const ME = b.mercadoEstoque, dias = Math.max(0, estoque[g]) / Math.max(absorcao, 0.01), alvoD = +(ME.diasAlvo ?? 120);
          const rI = recs[INC.receita || 'incorporacao'], av = ats.find(x => x.av?.[rI?.id])?.av[rI.id], custoU = av ? av.custo / +rI.qtdProduzida + precoTerreno : 0;
          preco[g] = Math.max(+(ME.pisoCusto ?? 0.8) * custoU, preco[g] * (1 + +(ME.sensibilidade ?? 0.005) * clamp((alvoD - dias) / alvoD, -1, 1)));
        }
        else if (!prods.length && !bensFamilia.has(g) && isFinite(paridade[g])) { // só vem de fora: o preço segue a paridade de importação, com prêmio se falta
          const falta = clamp(((demanda[g] || 0) - (vendido[g] || 0)) / Math.max(demanda[g] || 0, 1e-9), 0, 1); preco[g] += 0.05 * (paridade[g] * (1 + 0.5 * falta) - preco[g]); }
        else if (!prods.length && !bensFamilia.has(g)) { if ((demanda[g] || 0) > (vendido[g] || 0) + 1e-9) { const teto = isFinite(paridade[g]) ? 1.5 * paridade[g] : 3 * +(b.precoInicial || 1) * Math.max(ipc, 1); preco[g] = Math.min(Math.max(preco[g], teto), preco[g] * (1 + +b.sensibilidade)); } /* ninguém produziu hoje: o preço fica, ou sobe se há procura sem oferta (até um teto: a paridade de importação com prêmio de escassez, ou três vezes o preço de referência) */ }
        else if (prods.length && prods.every(x => x.a.categoria !== 'familia')) {
          let q = 0, cm = 0;
          for (const x of prods) { if (x.custoImp) { const qq = x.prodHoje[g] || 0; q += qq; cm += qq * (x.custoImp[g] || 0); continue; } for (const p of x.partes) if (p.r.produz === g) { const qq = p.plan * +p.r.qtdProduzida; q += qq; cm += qq * (x.custoUnit[p.r.id] || 0); } }
          cm = q ? cm / q : 0; custoMedio[g] = cm / (b.isentoVendas ? 1 : 1 - +R.imposto);
          if (markup[g] === undefined) markup[g] = Math.max(0, preco[g] * (b.isentoVendas ? 1 : 1 - +R.imposto) / Math.max(cm, 1e-9) - 1);
          markup[g] = clamp(markup[g] + +b.sensibilidade * gap - 0.02 * (markup[g] - +(R.margemNormal ?? 0.15)), -0.5, 1);
          const perdido = clamp((vendido[g] + perdaQ[g]) / Math.max(vendido[g], 1e-9), 1, 1.5);
          const alvo = cm * perdido / (b.isentoVendas ? 1 : 1 - +R.imposto) * (1 + markup[g]);
          // concorrência de fora: se dá para importar sem travar na logística nem no dinheiro, o preço-alvo não passa da paridade de importação
          const alvoC = COM.tetoParidade === true && livreImp[g] && paridade[g] < alvo ? paridade[g] : alvo;
          if (alvoC < alvo) markup[g] = Math.min(markup[g], paridade[g] * (b.isentoVendas ? 1 : 1 - +R.imposto) / Math.max(cm * perdido, 1e-9) - 1);
          const w = 0.2; preco[g] = Math.max(+(b.precoMinimo || 0), (1 - w) * preco[g] + w * alvoC);
        } else { // o que as famílias vendem (trabalho): oferta e procura, entre o piso e o teto de X vezes o custo de vida
          const teto = +R.tetoSalario > 0 && custoVidaRef > 0 ? +R.tetoSalario * custoVidaRef : 20 * +b.precoInicial;
          // salário de reserva: abaixo de X vezes o custo de vida, as pessoas preferem não trabalhar
          const piso = Math.max(+(b.precoMinimo || 0), +(b.reservaCustoVida || 0) * custoVida);
          // com vínculos, o salário de mercado (o das contratações novas) segue vagas abertas contra desempregados
          const gl = EMP && lab.has(g) ? clamp((vagasT[g] - desempT[g]) / Math.max(vagasT[g], desempT[g], 1), -1, 1) : gap;
          preco[g] = clamp(preco[g] * (1 + +b.sensibilidade * gl), piso, Math.max(teto, piso));
        }
      }
      prodOntem[g] = prodHoje[g]; demOntem[g] = demanda[g];
    }
    if (RZ) RZ.marca('11');
    // 11. tecnologia: cresce com a produção do bem-fonte e envelhece todo dia
    for (const t of cat.tecnologias || []) { techHist[t.id].push(tech[t.id]); const ok = (t.requer || []).every(q => (tech[q.tecnologia] || 0) >= +(q.nivel || 0)); tech[t.id] = (tech[t.id] + (ok ? (prodHoje[t.bemFonte] || 0) * +t.fator : 0)) * (1 - +(t.obsolescencia || 0)); } // só avança com os pré-requisitos
    { const pg = cat.bens.filter(b => !b.gratuito && +b.precoInicial > 0 && consumidos.has(b.id)); /* índice de preços: só o que as pessoas consomem */ ipc = pg.length ? pg.reduce((t, b) => t + preco[b.id] / +b.precoInicial, 0) / pg.length : 1; }
    // registro
    // auditoria (opcional): fluxos de cada bem por dia, para os testes
    if (opts.auditoria) { H.aud = H.aud || {}; for (const b of cat.bens) { const g = b.id, a = H.aud[g] = H.aud[g] || { est: [], dem: [], vend: [], prod: [], imp: [], exp: [], perda: [] };
      a.est.push(est0[g] ?? 0); a.dem.push(demanda[g] || 0); a.vend.push(vendido[g] || 0); a.prod.push((prodHoje[g] || 0) - (importador ? (importador.prodHoje?.[g] || 0) : 0)); a.imp.push(importador ? (importador.prodHoje?.[g] || 0) : 0); a.exp.push(expHoje[g] ? expHoje[g].q : 0); a.perda.push(perdaQ[g] || 0); } }
    if (RZ) { RZ.marca('fim'); const res = {}; for (const k of new Set([...Object.keys(RZ.dia), ...Object.keys(RZ.fora)])) { const r = (RZ.dia[k] || 0) - (RZ.fora[k] || 0); if (Math.abs(r) > 1e-6) res[k] = r; } (H.razao = H.razao || []).push({ residuo: res, motivos: RZ.motivos, M: RZ.ult }); }
    H.dias.push(d); cat.bens.forEach(b => H.preco[b.id].push(preco[b.id]));
    ats.forEach(x => {
      const id = x.a.id, dom = Object.entries(x.mix).sort((p, q) => q[1] - p[1])[0];
      H.cap[id].push(x.cap); H.caixa[id].push(x.caixa); H.receita[id].push(dom ? dom[0] : null); H.mix[id].push({ ...x.mix });
      if (x.a.categoria === 'familia') { H.sat[id].push(x.sat); H.renda[id].push(x.rendaPc ?? 0); }
    });
    // tesouro: reparte a receita própria pelo orçamento das secretarias (com os mínimos vinculados), cobre fundos no vermelho com o caixa central e, se preciso, com a reserva de contingência
    fin.federal = federalDia; fin.estadual = impostoFora;
    { const rc = impostoDia + iptuDia + (fin.fpm || 0) + (fin.transfVinc || 0); rcl = rcl ? 0.99 * rcl + 0.01 * rc : rc; fin.lrf = lrfRazao; }
    { const base = impostoDia + iptuDia + (fin.fpm || 0), resF = +(TES.reservaContingencia || 0);
      for (const s of SECS) { const S = sec[s.id], q = Math.max(+(s.orcamento || 0), +(s.vinculacao || 0));
        S.fundo += base * q + (transfSec[s.id] || 0) - S.gastoHoje; S.gastoMedio = S.gastoMedio ? 0.97 * S.gastoMedio + 0.03 * S.gastoHoje : S.gastoHoje;
        S.baseAcum += base; S.proprioAcum += S.gastoHoje - (transfSec[s.id] || 0); }
      reservaC += base * resF;
      let central = pref - SECS.reduce((t, s) => t + sec[s.id].fundo, 0) - reservaC;
      // secretaria no vermelho: suplementação do caixa central; o que sobrar vira austeridade daquela secretaria
      for (const s of SECS) { const S = sec[s.id]; if (S.fundo < 0 && central > 0 && TES.suplementacao !== false) { const m = Math.min(-S.fundo, central); S.fundo += m; central -= m; }
        S.aust = S.fundo < 0 ? clamp(1 + S.fundo / Math.max(1, +(TES.limiteDias ?? 30) * S.gastoMedio), 0.2, 1) : 1; }
      // caixa central no vermelho: usa a reserva de contingência
      if (central < 0 && reservaC > 0) { const m = Math.min(-central, reservaC); reservaC -= m; central += m; if (!usandoReserva) H.eventos.push({ dia: d, nome: 'Reserva de contingência acionada', alvo: 'Prefeitura' }); usandoReserva = true; } else if (central > 0) usandoReserva = false;
      // fundo acima do colchão: o das secretarias com mínimo vinculado fica guardado para elas (o jogador decide como gastar); o das demais volta aos poucos para o caixa central
      for (const s of SECS) { const S = sec[s.id]; if (+(s.vinculacao || 0) > 0) continue; const exc = S.fundo - +(TES.colchaoDias ?? 60) * S.gastoMedio; if (exc > 0) S.fundo -= exc * +(TES.velocidade ?? 0.02); }
      // fechamento do ano: confere os mínimos vinculados
      if (d % 360 === 0) { for (const s of SECS) { const S = sec[s.id], ap = S.baseAcum > 0 ? S.proprioAcum / S.baseAcum : 1; if (+(s.vinculacao || 0) > 0 && ap < +s.vinculacao) H.eventos.push({ dia: d, nome: `Mínimo constitucional descumprido: ${s.nome} aplicou ${(ap * 100).toFixed(0)}% (mínimo ${(+s.vinculacao * 100).toFixed(0)}%)`, alvo: 'Prefeitura' }); S.baseAcum = 0; S.proprioAcum = 0; } }
      H.tesouro.central.push(central); H.tesouro.reserva.push(reservaC);
      for (const s of SECS) { const S = sec[s.id], hs = H.tesouro.secretarias[s.id] = H.tesouro.secretarias[s.id] || { fundo: [], gasto: [], aplicado: [], aust: [] }; hs.fundo.push(S.fundo); hs.gasto.push(S.gastoHoje); hs.aplicado.push(S.baseAcum > 0 ? S.proprioAcum / S.baseAcum : NaN); hs.aust.push(S.aust); S.gastoHoje = 0; }
    }
    { let s = 0, w = 0; for (const x of ats) if (x.a.categoria === 'familia' && x.cap > 0) { s += (x.sat ?? 0) * x.cap; w += x.cap; } satOntem = w ? s / w : satOntem; }
    fin.bancoPublico = finBP;
    H.pref.push(pref); (H.qualidade = H.qualidade || []).push(qualidade);
    { const hc = H.construcao = H.construcao || { obras: [], publicas: [], estoqueImoveis: [], sobrepreco: [], vendaImoveis: [] }; let vo = 0, vp = 0;
      for (const x of ats) for (const o of x.obras || []) { const v = Object.entries(o.rest).reduce((t, [g, r]) => t + Math.max(0, r) * preco[g], 0); vo += v; if (o.publica) vp += v; }
      hc.obras.push(vo); hc.publicas.push(vp); (hc.favela = hc.favela || []).push(favela); (hc.ocupacao = hc.ocupacao || []).push(ocupFormal); (hc.aluguelMercado = hc.aluguelMercado || []).push(aluguelMercado); (hc.precoEsperado = hc.precoEsperado || []).push(precoAlvo); (hc.financiamento = hc.financiamento || []).push(fin.saldoFinanciamento || 0); (hc.parcelas = hc.parcelas || []).push(fin.parcelas || 0); (hc.retomadas = hc.retomadas || []).push(retomadasDia); (hc.novosFinanciamentos = hc.novosFinanciamentos || []).push(finNovo); (H.lrf = H.lrf || []).push(lrfRazao); (hc.subsidioHabitacao = hc.subsidioHabitacao || []).push(subHab); (hc.carteira = hc.carteira || []).push(carteira); (hc.terreno = hc.terreno || []).push(precoTerreno); (hc.lotesLivres = hc.lotesLivres || []).push(Math.max(0, zoneamento - lotesUsados)); (hc.pendentes = hc.pendentes || []).push(pendentes.reduce((t, p) => t + p.un, 0)); (H.desigualdade = H.desigualdade || []).push(desigualdade); hc.estoqueImoveis.push(bImov ? estoque[bImov] : 0); hc.sobrepreco.push(sobreprecoHoje); hc.vendaImoveis.push(vendaImoveis); } H.ipc.push(ipc); H.custoVida.push(custoVida);
    H.taxaBasica.push(taxaB);
    { const HC = H.comercio; HC.valorImportado.push(valorImp); HC.valorExportado.push(valorExp); HC.turismo.push(turismoDia); HC.fpm.push(fin.fpm || 0); HC.previdencia.push(previdenciaDia);
      for (const b of trad) { const g = b.id; (HC.precoMundial[g] = HC.precoMundial[g] || []).push(pw(g)); (HC.importacao[g] = HC.importacao[g] || []).push(impHoje[g] || 0); (HC.exportacao[g] = HC.exportacao[g] || []).push(expHoje[g]?.feito || 0); }
      for (const m of modais) { const cp = capModal(m); (HC.uso[m.id] = HC.uso[m.id] || []).push(usoHoje[m.id] || 0); (HC.capacidade[m.id] = HC.capacidade[m.id] || []).push(cp); cong[m.id] = cp > 0 ? clamp(((usoHoje[m.id] || 0) / cp - 0.8) / 0.2, 0, 1) : 0; }
      // preço mundial: passeio aleatório que volta devagar para a referência, choques e oportunidades
      for (const b of trad) { const g = b.id, c = b.comercio;
        zW[g] = (zW[g] || 0) * (1 - +(COM.reversao ?? 0.01)) + +(c.volatilidade ?? COM.volatilidade ?? 0.01) * gauss();
        if (choque[g]) { choque[g].t++; if (choque[g].t > 240) delete choque[g]; }
        if (rnd() < +(COM.probChoque ?? 0)) { const f = rnd() < 0.5 ? 0.6 + 0.25 * rnd() : 1.25 + 0.35 * rnd(); choque[g] = { f, t: 0 }; H.eventos.push({ dia: d, nome: `Choque no preço mundial (${f > 1 ? '+' : '−'}${Math.round(Math.abs(f - 1) * 100)}%)`, alvo: b.nome }); }
        if (oport[g] && d >= oport[g].fim) delete oport[g];
        if (c.exportavel && !oport[g] && rnd() < +(COM.probOportunidade ?? 0)) { oport[g] = { f: 1.3, mult: 3, fim: d + 90 }; H.eventos.push({ dia: d, nome: 'Oportunidade: comprador de fora paga 30% a mais e compra o triplo por 90 dias', alvo: b.nome }); }
      } } if (!EMP) H.emprego = H.emprego || {}; H.juros.empresa.push(rEmp); H.juros.familia.push(rFam); H.juros.deposito.push(rDep);
    H.divida.empresas.push(ats.filter(x => x.a.categoria === 'empresa').reduce((t, x) => t + Math.max(0, -x.caixa), 0));
    H.divida.familias.push(ats.filter(x => x.a.categoria === 'familia').reduce((t, x) => t + Math.max(0, -x.caixa), 0));
    H.divida.prefeitura.push(Math.max(0, -pref));
    bancos.forEach(b => (H.fatiaEmp[b.a.id] = H.fatiaEmp[b.a.id] || []).push(parte.emp[b.a.id])); H.fin.push(fin); Object.keys(tech).forEach(k => H.tech[k].push(tech[k]));
  }
  // tira o aquecimento do histórico
  if (B > 0) { const N = B + T, corta = o => { for (const k of Object.keys(o)) { if (k === 'celulas' || k === 'eventos') continue; const v = o[k]; if (Array.isArray(v)) { if (v.length === N) v.splice(0, B); } else if (v && typeof v === 'object') corta(v); } };
    corta(H); H.eventos = H.eventos.filter(e => e.dia >= 1); H.aquecimento = B; }
  return H;
}
if (typeof module !== 'undefined') module.exports = { simular };
