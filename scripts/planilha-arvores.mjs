/**
 * Planilha "OC pendentes CORTE DE ÁRVORE" -> dados/arvores_planilha.json (operacao-arvores.html).
 * Publica só endereço, dia, equipe, situação e motivos padronizados.
 * Texto livre, nomes e telefones de moradores NÃO saem daqui.
 * Uso: node planilha-arvores.mjs <entrada .json (API) ou .csv> <saída.json>
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
const N = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
export function csv(t) {
  const L = []; let r = [], c = '', q = false;
  for (let i = 0; i < t.length; i++) { const x = t[i];
    if (q) { if (x === '"') { if (t[i + 1] === '"') { c += x; i++; } else q = false; } else c += x; }
    else if (x === '"') q = true; else if (x === ',') { r.push(c); c = ''; }
    else if (x === '\n') { r.push(c.replace(/\r$/, '')); L.push(r); r = []; c = ''; } else c += x; }
  if (c || r.length) { r.push(c); L.push(r); } return L;
}
const MOT = [[/PESSOAS PRESAS|MORADORES PRESOS/, 'Pessoas presas: confirmar', 0], [/OBSTRUINDO PASSAGEM DE MORADOR|BLOQUE\w* O PORTAO/, 'Bloqueia moradores', 1], [/(SOBRE|CIMA)( A| DA| TRES)? ?(RESIDENCIA|CASA)|SOBRE RESID/, 'Sobre residência', 2], [/RISCO DE QUEDA|RISCO PARA A? ?RESID|RISCO A RESID|RAIZ EXPOSTA|ESCORADA/, 'Risco de queda', 5], [/SOBRE (O )?(VEICULO|CARRO|MURO|GALPAO)/, 'Sobre muro, carro ou galpão', 5], [/NA VIA|VIA PUBLICA|SOBRE A VIA/, 'Na via', 4], [/FIOS|FIACAO|ENERGIZAD|POSTE/, 'Fios ou poste', 6]];
const FAL = [[/CEEE|\bCEE\b|EQUATORIAL/, 'CEEE'], [/CESTO/, 'cesto'], [/DMLU|ESCAVADEIRA/, 'escavadeira (DMLU)'], [/ORDEM DE SERVICO/, 'ordem de serviço'], [/PARCIAL|PROSSEGUIR/, 'terminar o corte'], [/NAO FOI LOCALIZADO/, 'localizar a árvore'], [/SERA EFETUADO/, 'fazer o corte'], [/SOLO SECAR/, 'solo secar']];
export function classifica(linhas) {
  const ini = linhas.findIndex(r => r.some(c => N(c) === 'ENDERECO')), M = new Map(); let rep = 0, fora = 0; const sit = {};
  if (ini < 0) throw new Error('Cabeçalho ENDEREÇO não encontrado');
  // colunas pelo nome do cabeçalho, porque o CIOSP muda a planilha durante a operação
  const cab = linhas[ini].map(N), col = re => cab.findIndex(c => re.test(c));
  const I = { 3: col(/^TIPO$/), 4: col(/^ENDERECO/), 5: col(/^BAIRRO/), 6: col(/^DIA|^DATA/), 7: col(/^PELOTAO|^EQUIPE/), 8: col(/^SITUACAO/), 9: col(/^OBSERVACO/), 10: col(/PRIORIDADE/), 11: col(/TIPO DE APOIO/) };
  if (I[8] < 0) throw new Error('Coluna SITUAÇÃO não encontrada');
  for (const l of linhas.slice(ini + 1)) {
    const g = i => String(l[I[i]] || '').trim(); if (!g(4)) continue;
    if (!/ARVORE/.test(N(g(3)))) { fora++; continue; }
    const s = N(g(7) + ' / ' + g(8) + ' / ' + g(11)), tudo = N(g(8) + ' ' + g(11) + ' ' + g(9));
    let cls = /EM ATENDIMENTO|EM ANDAMENTO/.test(s) ? 'atendimento'
      : /ATENDID|CORTE TOTAL/.test(s) && !/PARCIAL|NECESSIT|PENDENTE|CESTO|PROSSEGUIR/.test(s) ? 'resolvida'
      : /PARCIAL|CEEE|CESTO|DMLU|ORDEM DE SERVICO|VISTORIAD|VISTORAD|NAO RECEBEU|SOLO SECAR|RISCO AOS OPERADORES|APOIO/.test(s) ? 'retorno' : 'represada';
    // marcada atendida, mas a observação ainda fala em corte parcial ou em prosseguir
    const duvida = cls === 'resolvida' && /PARCIAL|PROSSEGUIR/.test(N(g(9))); if (duvida) cls = 'atendimento';
    const b = N(g(7) + ' / ' + g(8)), S = /VISTORIAD|VISTORAD/.test(N(g(8))) ? 'Vistoriada' : /EM ATENDIMENTO|EM ANDAMENTO/.test(b) ? 'Em atendimento' : /ATENDID|CORTE TOTAL/.test(b) ? 'Atendida' : 'Pendente'; sit[S] = (sit[S] || 0) + 1;
    const mot = MOT.filter(m => m[0].test(tudo) && !(m[1] === 'Sobre residência' && /RISCO DE QUEDA SOBRE|RISCO PARA/.test(tudo)));
    let pr = Math.min(9, ...mot.map(m => m[2])); if (/ALTO/.test(N(g(10))) && pr > 3) pr = 3;
    const end = g(4).replace(/[\s,-]+$/, '').replace(/\s+/g, ' '), num = (end.match(/\d+/) || [''])[0];
    const dia = (g(6).match(/^(\d{2})\/(\d{2})\/(\d{4})$/) || []).slice(1).reverse().join('-');
    const eq = /AGUARDANDO|ATENDIDO/i.test(g(7)) ? '' : g(7).replace(/vis?i?tori?ad[ao]?( pelo| pela)?\s*/i, '');
    const o = { end, num, bairro: g(5), dia, equipe: eq, situacao: S, ...(duvida ? { conflito: true } : {}), cls, prio: pr, motivos: mot.map(m => m[1]), falta: cls === 'retorno' ? FAL.filter(f => f[0].test(s)).map(f => f[1]) : [] };
    // mesmo endereço e bairro em duas linhas: fica a situação mais adiantada
    const k = N(end).replace(/\b(RUA|R|AV|DR|CORONEL|CEL)\b/g, '').replace(/[^A-Z0-9]/g, '') + '|' + N(g(5)).replace(/[^A-Z]/g, ''), a = M.get(k), F = ['represada', 'retorno', 'atendimento', 'resolvida'];
    if (a) { rep++; if ([a.cls, o.cls].sort().join() === 'resolvida,retorno') { const m = a.cls === 'retorno' ? a : o; m.cls = 'atendimento'; m.conflito = true; M.set(k, m); } else if (F.indexOf(o.cls) > F.indexOf(a.cls)) M.set(k, o); } else M.set(k, o);
  }
  return { linhas: [...M.values()], repetidas: rep, foraDoTipo: fora, situacoes: sit };
}
if (process.argv[1]?.endsWith('planilha-arvores.mjs')) {
  const t = await fs.readFile(process.argv[2], 'utf8'), v = process.argv[2].endsWith('.csv') ? csv(t) : JSON.parse(t).values;
  const r = classifica(v), agora = new Date().toISOString();
  // hora da última modificação: quando o conteúdo da planilha muda entre uma leitura e outra
  let ant = {}; try { ant = JSON.parse(await fs.readFile(process.argv[4], 'utf8')); } catch {}
  const versao = createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);
  const modificadaEm = ant.versao === versao ? ant.modificadaEm : ant.versao ? agora : process.env.MOD_INICIAL || agora;
  await fs.writeFile(process.argv[3], JSON.stringify({ lidaEm: agora, modificadaEm, versao, ...r }, null, 1));
  const c = {}; r.linhas.forEach(x => c[x.cls] = (c[x.cls] || 0) + 1); console.log(c, 'repetidas', r.repetidas, 'fora', r.foraDoTipo);
}
