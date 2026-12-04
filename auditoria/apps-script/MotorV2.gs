/* ============================================================================
   MOTOR V2 — cruzamentos Mapa × E-193 × Escala Única (GERADO por auditoria/gerar-gs.js)
   NÃO edite aqui: altere auditoria/motor.js no GitHub e gere de novo.
   Isolado numa função para não colidir com os nomes do motor antigo (Código.gs).
   ============================================================================ */
var MotorV2 = (function () {
/* Motor de Auditoria Prévia — 1º BBM/CBMRS  (v2, dez/2026)
   Uso: const {auditar}=require('./motor'); const r=auditar(FILES,log,{mes,ano});
   FILES = { e193, escala, mapas, trocas, indisp, ferias, afast, fc, mestre, ccvte : [{name, wb}],
             partes : [{name, text} | {name, buf}]   (Partes de Folga Compensatória em .docx/.txt) }
   wb = XLSX.read(buffer,{cellDates:true, cellStyles:true})   — cellStyles para enxergar linhas ocultas
        ou, no Apps Script, { SheetNames:[...], Sheets:{aba:[[valores]]}, Hidden:{aba:true} }
   O MESMO arquivo roda no Node (GitHub Actions) e no Apps Script (gerado por gerar-gs.js).
   Regras ajustáveis em regras.json (carga, limites, siglas).                                         */
const XLSX = (typeof require === 'function') ? require('xlsx') : null;
const REGRAS_PADRAO = {"cargaPorDiasDoMes": {"28": 160, "29": 165, "30": 171, "31": 177}, "abateHorasPorDia": 5.7, "limiteHE": 40, "jornadaMaxima": 24, "fcMaxPorDia": 6, "siglasNaoAbatem": ["F", "FE", "INST", "INVIA", "OP", "VIA", "CA", "RR", "C", "FN", "FJ"], "siglasSemOperacional": ["VIA", "INVIA", "INST", "EDT", "CV", "CA", "OS", "SSCI"], "siglasFerias": ["FER"], "toleranciaHorasDia": 3, "minHorasServico": 4, "funcoesCOV": ["COV / OPERADOR / CONDUTOR"], "viaturasAEM": ["AEM"], "viaturasPelotaoAEM": ["AEM", "AT"], "abasEscalaIgnorar": ["ADJUNTO", "ADM", "TENENTES", "TROCAS", "SUGESTAO", "ALFA", "PAGINA", "AUTO RESGATE", "SILVA SO"], "heAcimaLimite": "A", "heAMenorGraveAcimaDe": 3};
let REGRAS_ARQ = REGRAS_PADRAO;
try { if (typeof require === 'function') REGRAS_ARQ = Object.assign({}, REGRAS_PADRAO, require('./regras.json')); } catch (e) { /* usa padrões */ }

/* ================= util ================= */
const U = s => String(s ?? '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const NC = s => U(s).replace(/\s+/g, ' ').trim();
const HORA = /(\d{1,2})(?::\d\d)?\s*H?\s*(?:X|AS|ÀS)\s*(\d{1,2})(?::\d\d)?\s*H?\b/i;
const N = s => U(s).replace(/\(.*?\)/g, ' ').replace(new RegExp(HORA.source, 'gi'), ' ')
  .replace(/[ºª°\.\-\/`'´]/g, ' ')
  .replace(/\b(AL|SD|SDT|CB|SGT|TEN|CAP|MAJ|CEL|ST|PME|QPBM|QTBM|QOEM|BM|BMT|TEMP|ME|TC)\b/g, ' ')
  .replace(/\b\d+\s*O?\b/g, ' ').replace(/\s+/g, ' ').trim();
const rint = x => { const f = Math.floor(x); return (x - f) <= 0.5 ? f : f + 1; };   // HE inteira
const fmtBRL = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const p2 = n => String(n).padStart(2, '0');
const fmtD = d => p2(d.getDate()) + '/' + p2(d.getMonth() + 1);
const dkey = d => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
const num = v => typeof v === 'number' && Number.isFinite(v) ? v : (typeof v === 'string' && /^\s*-?\d+([.,]\d+)?\s*$/.test(v) ? parseFloat(v.replace(',', '.')) : null);
/* data de célula: Date (corrige o deslocamento de fuso do SheetJS), serial do Excel ou dd/mm/aaaa */
const excelDate = v => {
  if (v instanceof Date && !isNaN(v)) { const t = new Date(v.getTime() + 12 * 36e5); return new Date(t.getFullYear(), t.getMonth(), t.getDate()); }
  if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); }
  if (typeof v === 'string') { const m = v.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) return new Date(+m[3], +m[2] - 1, +m[1]); }
  return null;
};
const dataHora = v => {
  const m = String(v ?? '').match(/(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]);
  return v instanceof Date ? v : null;
};
const listaDias = ds => [...new Set(ds)].sort((a, b) => a - b).map(p2).join(', ');
const MESES = ['JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];

/* linhas da planilha sempre a partir de A1 (índice = linha-1, coluna-1) + linhas ocultas */
function sheetRows(ws) {
  if (Array.isArray(ws)) return ws;                 // Apps Script: matriz de valores
  if (!ws || !ws['!ref'] || !XLSX) return [];
  const e = XLSX.utils.decode_range(ws['!ref']).e;
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, blankrows: true, range: { s: { r: 0, c: 0 }, e } });
}
const linhaOculta = (ws, i) => Array.isArray(ws) ? !!(ws.hiddenRows && ws.hiddenRows[i]) : !!(ws['!rows'] && ws['!rows'][i] && ws['!rows'][i].hidden);
const abaOculta = (wb, nome) => { if (wb.Hidden) return !!wb.Hidden[nome]; const s = (wb.Workbook?.Sheets || []).find(x => x.name === nome); return !!(s && s.Hidden); };

/* ================= pelotões ================= */
const DISPLAY = { 'PASSO DAREIA': "Passo D'Areia", 'AEM + AT': 'AEM + AT', 'TERESOPOLIS': 'Teresópolis', 'BELEM NOVO': 'Belém Novo',
  'ACORIANOS': 'Açorianos', 'ASSUNCAO': 'Assunção', 'RESTINGA': 'Restinga', 'FLORESTA': 'Floresta', 'PARTENON': 'Partenon' };
function canonPel(p) {
  if (!p || p === '—') return '—';
  let k = U(p).replace(/['`´ºª°]/g, ' ').replace(/\b\d+\s*O?\s*(PEL|PELOTAO)\b/g, ' ').replace(/\bPELOTAO\b|\bPELBM\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (/\bAEM\b|AUTO ESCADA|\bAT\b/.test(k) && !/TERR/.test(k)) k = 'AEM + AT';
  else if (/PASSO\s*D/.test(k)) k = 'PASSO DAREIA';
  else if (/TERESOPOLIS/.test(k)) k = 'TERESOPOLIS';
  else if (/BELEM/.test(k)) k = 'BELEM NOVO';
  else if (/ACORIANOS/.test(k)) k = 'ACORIANOS';
  else if (/AS+UNC?AO/.test(k)) k = 'ASSUNCAO';
  else if (/RESTINGA/.test(k)) k = 'RESTINGA';
  else if (/FLORESTA/.test(k)) k = 'FLORESTA';
  else if (/PARTENON/.test(k)) k = 'PARTENON';
  return DISPLAY[k] || String(p).trim();
}
const obmCurta = o => { const p = String(o || '').split('/'); return p[p.length - 1].trim(); };

/* ================= parsers ================= */
function parseE193(wbs) {
  const out = [];
  for (const { wb } of wbs) for (const nm of wb.SheetNames) {
    const rows = sheetRows(wb.Sheets[nm]);
    const hi = rows.findIndex(r => r && r.some(c => String(c ?? '').trim() === 'N. Guerra'));
    if (hi < 0) continue;
    const H = rows[hi].map(c => String(c ?? '').trim()), col = n => H.indexOf(n);
    const cId = col('Id/CPF'), cGu = col('N. Guerra'), cFn = col('Função'), cInt = col('Int.'),
      cIni = col('Início'), cFim = col('Fim'), cObm = col('Obm Escalado'), cVt = col('Viatura');
    for (const r of rows.slice(hi + 1)) {
      if (!r) continue;
      const id = parseInt(String(r[cId] ?? '').replace(/\D/g, ''), 10); if (!id) continue;
      const ini = dataHora(r[cIni]); if (!ini) continue;
      const int = num(r[cInt]) || 0;
      const fim = dataHora(r[cFim]) || new Date(ini.getTime() + int * 36e5);
      out.push({ id, guerra: String(r[cGu] ?? '').trim(), gN: N(r[cGu]), func: String(r[cFn] ?? '').trim(), int, ini, fim,
        obm: String(r[cObm] ?? '').trim(), viat: String(r[cVt] ?? '').trim() });
    }
  }
  return out;
}
/* une intervalos sobrepostos por militar (mesma jornada em 2 viaturas não conta 2x) */
function unirIntervalos(regs) {
  const por = {};
  regs.forEach(r => (por[r.id] = por[r.id] || []).push(r));
  const U2 = {};
  for (const [id, l] of Object.entries(por)) {
    l.sort((a, b) => a.ini - b.ini);
    const blocos = []; let cur = null;
    for (const r of l) {
      if (cur && r.ini <= cur.fim) { if (r.fim > cur.fim) cur.fim = r.fim; cur.regs.push(r); }
      else { cur = { ini: r.ini, fim: r.fim, regs: [r] }; blocos.push(cur); }
    }
    U2[id] = blocos;
  }
  return U2;
}

const ROLE = lbl => {
  const u = NC(lbl);
  if (!u || /^(DIA|TURNO|OBSERVA|FERIAS|VISTO|ESCALA|DATA)/.test(u)) return null;
  if (u.startsWith('CMT') || u.startsWith('COMANDANTE') || u === 'CG') return 'CMT';
  if (u.startsWith('COV') || u.startsWith('MOTORISTA') || u.startsWith('CONDUTOR')) return 'COV';
  return u.split(' ')[0];
};
function parseEscala(wb, mes, ano, ignorar) {
  const out = [];   // {aba, dia, papel, bruto, nomeN, ini}
  for (const aba of wb.SheetNames) {
    if (abaOculta(wb, aba)) continue;
    if (ignorar.some(x => NC(aba).startsWith(x))) continue;
    const rows = sheetRows(wb.Sheets[aba]);
    for (let i = 0; i < rows.length; i++) {
      if (!/^DIA\s*\/?\s*M[EÊ]S/.test(NC(rows[i]?.[0]))) continue;
      const datas = {}; (rows[i] || []).forEach((v, c) => { if (c > 0) { const d = excelDate(v); if (d) datas[c] = d; } });
      const turno = {};
      let j = i + 1;
      for (; j < rows.length; j++) {
        const r = rows[j] || [], lab = NC(r[0]);
        if (/^(OBSERVA|FERIAS|VISTO)/.test(lab) || /^DIA\s*\/?\s*M[EÊ]S/.test(lab)) break;
        if (lab === 'TURNO') { for (const c in datas) { const m = String(r[c] ?? '').match(HORA); turno[c] = m ? +m[1] : 8; } continue; }
        const papel = ROLE(r[0]); if (!papel) continue;
        for (const [c, d] of Object.entries(datas)) {
          if (d.getMonth() + 1 !== mes || d.getFullYear() !== ano) continue;
          const v = r[c]; if (v == null || /^\s*[-X]?\s*$/i.test(String(v))) continue;
          for (const parte of String(v).split(/\s*\/\s*|\n|\s+E\s+|(?<=\))\s+(?=\S)|\s{3,}/i)) {
            const nm = N(parte); if (!nm || nm.length < 3 || /^(ALUNO|REFORCO)/.test(nm)) continue;
            const mh = parte.match(HORA);
            out.push({ aba, pel: canonPel(aba), dia: d.getDate(), papel, bruto: parte.trim(), nomeN: nm, ini: mh ? +mh[1] : (turno[c] ?? 8) });
          }
        }
      }
      i = j - 1;
    }
  }
  return out;
}

function parseMapa(wb, fname) {
  const abaB = wb.SheetNames.find(n => /anexo\s*b/i.test(n));
  const res = { fonte: fname, pel: null, mes: null, ano: null, mil: [], ef: {}, siglas: null };
  if (!abaB) return res;
  const ws = wb.Sheets[abaB], rows = sheetRows(ws);
  // cabeçalho: "1º BBM / 1ª CiaBM / 1º Pelotão Açorianos"  e  "...REFERENTE AO MÊS DE NOVEMBRO DE 2026"
  for (const r of rows.slice(0, 10)) for (const c of (r || [])) {
    if (typeof c !== 'string') continue;
    if (!res.pel && /CIA/i.test(c) && /PEL/i.test(c)) res.pel = canonPel(c.split('/').pop());
    const m = NC(c).match(/MES\s+DE\s+([A-Z]+)\s+DE\s+(\d{4})/);
    if (m && MESES.includes(m[1])) { res.mes = MESES.indexOf(m[1]) + 1; res.ano = +m[2]; }
  }
  if (!res.pel || res.pel === '—') res.pel = canonPel(fname.replace(/\.xlsx?$/i, '').replace(/MAPA|[_\-]/gi, ' '));
  const hi = rows.findIndex(r => r && NC(r[1]) === 'NOME' && NC(r[4]) === 'ESCALA');
  if (hi < 0) return res;
  const H = rows[hi];
  const datas = {}, resumo = {};
  H.forEach((v, c) => {
    if (c < 5) return;
    const d = (v instanceof Date || typeof v === 'number') ? excelDate(v) : null;
    if (d) datas[c] = d; else if (v != null) resumo[NC(v).replace(/[ºª]/g, '')] = c;
  });
  const colR = re => { const k = Object.keys(resumo).find(x => re.test(x)); return k ? resumo[k] : null; };
  const cTrab = colR(/^TOTAL HORAS TRAB/), cCarga = colR(/^CARGA/), cHE = colR(/^TOTAL HORAS EXTRA/), cHE3 = colR(/^HE\s*3/);
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    if (NC(r[1]) === 'NOME' && NC(r[4]) === 'ESCALA') break; // 2º cabeçalho = início dos blocos auxiliares
    if (NC(r[4]) !== 'ORD/EFE') continue;
    if (linhaOculta(ws, i)) { i += 2; continue; }             // linha oculta = fora da área impressa (não entra no mapa)
    const nome = String(r[1] ?? '').trim();
    if (!nome || /^NOME\s*\d*$/.test(NC(nome))) continue;
    const id = parseInt(String(r[3] ?? '').replace(/\D/g, ''), 10) || null;
    const dias = {};
    for (const [c, d] of Object.entries(datas)) {
      const cel = k => { const v = rows[i + k]?.[c]; if (v == null) return ''; return String(typeof v === 'number' ? Math.round(v * 100) / 100 : v).trim().toUpperCase(); };
      dias[dkey(d)] = { d, o: cel(0), c: cel(1), h: cel(2) };
    }
    res.mil.push({ nome, posto: String(r[2] ?? '').trim(), id, linha: i + 1, dias,
      trab: cTrab != null ? num(r[cTrab]) : null, carga: cCarga != null ? num(r[cCarga]) : null,
      heLin: cHE != null ? num(r[cHE]) : null, he3: cHE3 != null ? num(r[cHE3]) : null });
    i += 2;
  }
  const abaE = wb.SheetNames.find(n => /^EFETIVO/i.test(n));
  if (abaE) for (const r of sheetRows(wb.Sheets[abaE]).slice(1)) {
    const id = r && parseInt(String(r[1] ?? '').replace(/\D/g, ''), 10);
    if (id && r[2]) res.ef[id] = { nome: String(r[2]).trim(), posto: String(r[3] ?? '').trim(), valorHE: num(r[7]) || 0 };
  }
  // tabelas oficiais de siglas embutidas no próprio mapa (mudam junto com a norma)
  const tab = nome => { const a = wb.SheetNames.find(n => NC(n) === nome); if (!a) return null;
    const m = {}; sheetRows(wb.Sheets[a]).slice(1).forEach(r => { if (r && r[0] != null && String(r[0]).trim()) m[String(r[0]).trim().toUpperCase()] = num(r[1]) ?? 0; }); return m; };
  const so = tab('SIGLAS_ORD'), sc = tab('SIGLAS_COMP'), sh = tab('SIGLAS_HE');
  if (so) res.siglas = { ord: so, comp: sc || {}, he: sh || {} };
  return res;
}

function parseTrocas(wbs, mes, ano) {
  const porPel = {}, avisos = [];
  for (const { wb, name, pel: pelArq } of wbs) {
    const pel = canonPel(pelArq || name.replace(/TROCAS?/i, ''));   // no Apps Script o pelotão vem da pasta
    let n = 0;
    for (const nm of wb.SheetNames) {
      const rows = sheetRows(wb.Sheets[nm]);
      const hi = rows.findIndex(r => r && NC(r[0]) === 'DATA'); if (hi < 0) continue;
      const H = rows[hi].map(NC);
      let cTir = H.findIndex(h => /SUBSTITUTO|TIROU|EXECUTOU|ASSUMIU/.test(h) && !/SUBSTITUIDO/.test(h));
      let cPrev = H.findIndex(h => /SUBSTITUIDO|ESCALADO|PREVISTO|TROCOU/.test(h));
      if (cTir < 0) cTir = 1; if (cPrev < 0) cPrev = 2;
      const cTur = H.findIndex(h => /TURNO|HORARIO/.test(h));
      for (const r of rows.slice(hi + 1)) {
        const d = excelDate(r?.[0]); if (!d || !r[cTir] || !r[cPrev]) continue;
        if (d.getMonth() + 1 !== mes || d.getFullYear() !== ano) continue;
        (porPel[pel] = porPel[pel] || []).push({ dia: d.getDate(), tirou: String(r[cTir]).trim(), previsto: String(r[cPrev]).trim(),
          tirouN: N(r[cTir]), prevN: N(r[cPrev]), turno: cTur >= 0 ? String(r[cTur] ?? '').trim() : '', fonte: name });
        n++;
      }
    }
    if (!porPel[pel]) porPel[pel] = [];
    if (!n) avisos.push({ pel, txt: `${name}: nenhuma troca com data de ${p2(mes)}/${ano} — confira se a aba do mês foi preenchida (datas de outro mês não contam)` });
  }
  return { porPel, avisos };
}

function parseIndisp(wbs) {
  const out = [];
  for (const { wb, name } of wbs) {
    const aba = wb.SheetNames.find(n => /^INDISP/i.test(n)); if (!aba) continue;
    const rows = sheetRows(wb.Sheets[aba]);
    const pelM = String(rows[0]?.[0] ?? '').match(/PELOT[AÃ]O\s+([A-ZÀ-Ú' ]+)/i);
    const pel = canonPel(pelM ? pelM[1] : name);
    const hi = rows.findIndex(r => r && NC(r[0]).includes('GRAD'));
    for (const r of rows.slice(hi + 1)) {
      if (!r || (!r[1] && !r[2])) continue;
      const id = parseInt(String(r[1] ?? '').replace(/\D/g, ''), 10) || null;
      const nome = String(r[2] ?? '').trim(); if (!nome) continue;
      const motivo = String(r[3] ?? '').trim(), dias = +r[4] || 0, obs = String(r[6] ?? '').trim();
      let ini = null, fim = null;
      let m = obs.match(/DE\s+(\d{1,2})\/(\d{1,2})\/(\d{4})\s+A\s+(\d{1,2})\/(\d{1,2})\/(\d{4})/i);
      if (m) { ini = new Date(+m[3], +m[2] - 1, +m[1]); fim = new Date(+m[6], +m[5] - 1, +m[4]); }
      else { m = obs.match(/CONTAR DE\s+(\d{1,2})\/(\d{1,2})\/(\d{4})/i); if (m) { ini = new Date(+m[3], +m[2] - 1, +m[1]); fim = dias ? new Date(ini.getTime() + (dias - 1) * 864e5) : null; } }
      out.push({ pel, id, nome, motivo, dias, obs, ini, fim, fonte: name });
    }
  }
  return out;
}
function parseFerias(wbs) {
  const out = [];
  for (const { wb, name } of wbs) for (const nm of wb.SheetNames) {
    const rows = sheetRows(wb.Sheets[nm]);
    if (!rows.some(r => r && r.some(c => /SITUA[ÇC][AÃ]O/i.test(String(c ?? ''))))) continue;
    for (const r of rows) {
      if (!r) continue;
      const id = parseInt(String(r[2] ?? '').replace(/\D/g, ''), 10) || null;
      const nome = String(r[5] ?? '').trim(), ini = excelDate(r[6]), fim = excelDate(r[7]);
      if (!id || !nome || !ini) continue;
      out.push({ pel: canonPel(r[1]), id, nome, ini, fim: fim || ini, dias: +r[8] || 0,
        confirmado: /^CONFIRMO/i.test(String(r[9] ?? '').trim()), situacao: String(r[9] ?? '').trim(), fonte: name });
    }
  }
  return out;
}
const AFAST_TOTAL = ['LTS', 'LTIP', 'LNJ', 'LG', 'LM', 'LP', 'LSI', 'LGT'], AFAST_REST = ['DEFIM', 'LFC'];
function siglaAfast(txt) {
  const u = NC(txt), m = u.match(/^([A-Z]{2,5})\b/); if (!m) return null;
  if (AFAST_TOTAL.includes(m[1])) return { sigla: m[1], tipo: 'TOTAL' };
  if (AFAST_REST.includes(m[1])) return { sigla: m[1], tipo: 'REST' };
  if (/^APTO/.test(u)) return { sigla: 'APTO', tipo: 'REST' };
  return null;
}
function parseAfast(wbs) {
  const out = [], vis = new Set();
  for (const { wb, name } of wbs) for (const nm of wb.SheetNames) {
    const rows = sheetRows(wb.Sheets[nm]);
    const hi = rows.findIndex(r => r && r.some(c => /PACIENTE/i.test(String(c ?? '')))); if (hi < 0) continue;
    const H = rows[hi].map(NC), ix = re => H.findIndex(c => re.test(c));
    const cPel = ix(/PELOT/), cNome = ix(/PACIENTE/), cId = ix(/ID FUNC/), cPar = ix(/PARECER/), cLic = ix(/LICEN|AFASTAM/),
      cIni = ix(/^INICIO/), cFim = ix(/^FIM$|^FINAL/), cAnx = ix(/ANEXO/);
    if (cNome < 0 || cLic < 0) continue;
    for (const r of rows.slice(hi + 1)) {
      if (!r) continue;
      const nome = String(r[cNome] ?? '').trim(); if (!nome) continue;
      const sg = siglaAfast(r[cLic]); if (!sg) continue;
      const ini = cIni >= 0 ? excelDate(r[cIni]) : null, fim = cFim >= 0 ? excelDate(r[cFim]) : null; if (!ini) continue;
      const id = cId >= 0 ? (parseInt(String(r[cId] ?? '').replace(/\D/g, ''), 10) || null) : null;
      const k = (id || N(nome)) + '|' + sg.sigla + '|' + dkey(ini); if (vis.has(k)) continue; vis.add(k);
      out.push({ pel: cPel >= 0 ? canonPel(r[cPel]) : '—', id, nome, sigla: sg.sigla, tipo: sg.tipo,
        parecer: cPar >= 0 ? String(r[cPar] ?? '').trim() : '', ini, fim: fim && fim >= ini ? fim : ini, fimBruto: fim,
        invertido: !!(fim && fim < ini), anexo: cAnx >= 0 ? String(r[cAnx] ?? '').trim() : '', fonte: name });
    }
  }
  return out;
}
/* Partes de Folga Compensatória — planilha de controle (Id Func | Horas | Origem | Parte) */
function parseFCPlanilha(wbs) {
  const out = [];
  for (const { wb, name } of wbs) for (const nm of wb.SheetNames) {
    const rows = sheetRows(wb.Sheets[nm]);
    const hi = rows.findIndex(r => r && r.some(c => /ID\s*FUNC/i.test(String(c ?? '')))); if (hi < 0) continue;
    const H = rows[hi].map(NC), ix = re => H.findIndex(c => re.test(c));
    const cId = ix(/ID\s*FUNC/), cH = ix(/HORAS/), cOr = ix(/ORIGEM|REFERENTE/), cPa = ix(/PARTE/);
    for (const r of rows.slice(hi + 1)) {
      const id = r && parseInt(String(r[cId] ?? '').replace(/\D/g, ''), 10); if (!id) continue;
      out.push({ id, horas: cH >= 0 ? (num(r[cH]) || parseFloat(String(r[cH] ?? '').replace(',', '.')) || 0) : 0,
        origem: cOr >= 0 ? String(r[cOr] ?? '').trim() : '', parte: cPa >= 0 ? String(r[cPa] ?? '').trim() : '', fonte: name });
    }
  }
  return out;
}
/* Partes de FC em texto (.docx convertido) — cada parágrafo com Id Func + horas vira um registro */
function textoDocx(buf) {
  if (!XLSX) return '';
  const cfb = XLSX.CFB.read(buf, { type: 'buffer' });
  const i = cfb.FullPaths.findIndex(p => /word\/document\.xml$/.test(p)); if (i < 0) return '';
  return Buffer.from(cfb.FileIndex[i].content).toString('utf8').replace(/<\/w:p>/g, '\n').replace(/<w:tab\/>/g, ' ').replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");
}
function parsePartesTexto(arqs) {
  const out = [];
  for (const a of arqs) {
    let txt = a.text || '';
    if (!txt && a.buf) { try { txt = /\.docx$/i.test(a.name) ? textoDocx(a.buf) : a.buf.toString('utf8'); } catch (e) { txt = ''; } }
    const mesOrig = (NC(txt).match(new RegExp('\\b(' + MESES.join('|') + ')\\b')) || [])[1] || '';
    for (const lin of txt.split(/\n+/)) {
      const ids = [...lin.matchAll(/\b(\d{6,8})\b/g)].map(m => +m[1]); if (!ids.length) continue;
      const h = lin.match(/(\d{1,3}(?:[.,]\d+)?)\s*(?:H\b|HS\b|HORAS?)/i) || lin.match(/\bFC\s*(\d{1,3})/i);
      if (!h) continue;
      ids.forEach(id => out.push({ id, horas: parseFloat(h[1].replace(',', '.')), origem: mesOrig, parte: a.name, fonte: a.name }));
    }
  }
  return out;
}
/* Efetivo-mestre: aba "TOTAL 1º BBM" (NOME = guerra, ID FUNC, P/G, PELOTÃO, AEM, FORMATO NOTA P/ BI) */
function parseMestre(wbs) {
  const M = { porId: {}, lista: [] };
  for (const { wb } of wbs) {
    const abas = [...wb.SheetNames].sort((a, b) => (/TOTAL\s+1/i.test(b) ? 1 : 0) - (/TOTAL\s+1/i.test(a) ? 1 : 0))
      .filter(n => !/TRANSFER|DESLIG|ANTIGO|RECEBIDOS|GRAF/i.test(n));
    for (const nm of abas) {
      const rows = sheetRows(wb.Sheets[nm]);
      const hi = rows.findIndex(r => r && r.some(c => /^ID\.?\s*FUNC/i.test(String(c ?? '').trim())) && r.some(c => /^NOME/i.test(String(c ?? '').trim())));
      if (hi < 0) continue;
      const H = rows[hi].map(NC), ix = re => H.findIndex(c => re.test(c));
      const cId = ix(/^ID\.?\s*FUNC/), cG = ix(/^NOME( DE GUERRA)?$/), cPg = ix(/^P\s*\/\s*G|POSTO/), cPel = ix(/^PELOTAO/),
        cAem = ix(/^AEM$/), cCpl = ix(/FORMATO NOTA|COMPLETO/), cFn = ix(/^FUNCAO/);
      for (const r of rows.slice(hi + 1)) {
        const id = r && parseInt(String(r[cId] ?? '').replace(/\D/g, ''), 10); if (!id || M.porId[id]) continue;
        const rec = { id, guerra: String(r[cG] ?? '').trim(), pg: cPg >= 0 ? String(r[cPg] ?? '').trim() : '',
          pel: cPel >= 0 ? canonPel(r[cPel]) : '', aem: cAem >= 0 ? /AEM|SIM|X/i.test(String(r[cAem] ?? '')) : null,
          completo: cCpl >= 0 ? String(r[cCpl] ?? '').replace(/,\s*Id Func.*$/i, '').trim() : '', funcao: cFn >= 0 ? String(r[cFn] ?? '').trim() : '' };
        M.porId[id] = rec; M.lista.push(rec);
      }
      if (M.lista.length) break;   // usa só a aba consolidada
    }
  }
  return M;
}
/* CCVTE: planilha com Id Func + validade (só esses dois campos são lidos — documentos pessoais ficam fora) */
function parseCCVTE(wbs) {
  const V = {};
  for (const { wb } of wbs) for (const nm of wb.SheetNames) {
    const rows = sheetRows(wb.Sheets[nm]);
    const hi = rows.findIndex(r => r && r.some(c => /ID\.?\s*FUNC/i.test(String(c ?? ''))) && r.some(c => /VALIDADE|VENC/i.test(String(c ?? ''))));
    if (hi < 0) continue;
    const H = rows[hi].map(NC), cId = H.findIndex(c => /ID\.?\s*FUNC/.test(c));
    const cVal = H.findIndex(c => /CCVTE|ACVTE/.test(c) && /VALID|VENC/.test(c)) >= 0 ? H.findIndex(c => /CCVTE|ACVTE/.test(c) && /VALID|VENC/.test(c)) : H.findIndex(c => /VALIDADE|VENC/.test(c));
    for (const r of rows.slice(hi + 1)) {
      const id = r && parseInt(String(r[cId] ?? '').replace(/\D/g, ''), 10); if (!id) continue;
      const d = excelDate(r[cVal]); if (!V[id] || (d && (!V[id].val || d > V[id].val))) V[id] = { val: d };
    }
  }
  return V;
}

/* ================= motor ================= */
function auditar(FILES, log = () => {}, opts = {}) {
  const RG = Object.assign({}, REGRAS_ARQ, FILES.regras || {});
  const AP = [], HE = [], CH = [], PELSTATS = {};
  const st = pel => (PELSTATS[pel] = PELSTATS[pel] || { R: 0, A: 0, B: 0, ok: 0 });
  const uidOf = s => { let x = 5381; for (let i = 0; i < s.length; i++) x = ((x << 5) + x + s.charCodeAt(i)) >>> 0; return x.toString(36); };
  const push = (sev, pel, mil, ver, txt, orient) => {
    pel = canonPel(pel) || '—'; mil = mil || '—';
    AP.push({ sev, pel, mil, ver, txt, orient: orient || '', uid: uidOf(pel + '|' + mil + '|' + ver + '|' + txt) }); st(pel)[sev]++;
  };
  const W = k => (FILES[k] || []).filter(a => a && (a.wb || a.buf || a.text));

  /* ---- mapas primeiro: definem mês/ano e o escopo (Ids) ---- */
  const mapas = W('mapas').map(a => parseMapa(a.wb, a.name)).filter(m => m.mil.length);
  const e193 = parseE193(W('e193'));
  let MES = opts.mes, ANO = opts.ano;
  if (!MES) { const c = {}; mapas.forEach(m => { if (m.mes) c[m.ano + '-' + m.mes] = (c[m.ano + '-' + m.mes] || 0) + 1; });
    const top = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
    if (top) [ANO, MES] = top[0].split('-').map(Number); }
  if (!MES && e193.length) { const c = {}; e193.forEach(r => { const k = r.ini.getFullYear() + '-' + (r.ini.getMonth() + 1); c[k] = (c[k] || 0) + 1; });
    [ANO, MES] = Object.entries(c).sort((a, b) => b[1] - a[1])[0][0].split('-').map(Number); }
  if (!MES) { const h = new Date(); h.setMonth(h.getMonth() - 1); MES = h.getMonth() + 1; ANO = h.getFullYear(); }
  const ND = new Date(ANO, MES, 0).getDate();
  const DIAS = Array.from({ length: ND }, (_, i) => i + 1);
  const dk = d => ANO * 10000 + MES * 100 + d;
  const carga = (RG.cargaPorDiasDoMes || {})[ND] || Math.round(ND * (RG.abateHorasPorDia || 5.7));
  log(`Mês auditado: ${p2(MES)}/${ANO} · ${mapas.length} mapa(s) · ${e193.length} registros no E-193`);
  if (!mapas.length) push('A', '—', '—', 'Mapas', 'Nenhum Anexo B (mapa) legível foi carregado', 'Conferir se os mapas do mês estão na pasta do Drive');

  /* ---- E-193: horas por dia do calendário (corte à meia-noite), intervalos unidos ---- */
  const temE193 = e193.length > 0;
  if (!temE193) push('A', '—', '—', 'E-193', 'Extrato do E-193 não carregado — cruzamentos com o serviço executado não foram feitos', 'Rodar o coletor do E-193 (ou anexar o expresso em Excel) e repetir');
  const BLOCOS = unirIntervalos(e193);
  const EH = {}, EV = {}, EREG = {};   // id → dia → horas | descrições | registros
  for (const [id, bl] of Object.entries(BLOCOS)) for (const b of bl) {
    let t = new Date(b.ini);
    while (t < b.fim) {
      const meia = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1), prox = meia < b.fim ? meia : b.fim;
      if (t.getFullYear() === ANO && t.getMonth() + 1 === MES) {
        const d = t.getDate();
        ((EH[id] = EH[id] || {})[d] = (EH[id][d] || 0) + (prox - t) / 36e5);
        ((EV[id] = EV[id] || {})[d] = EV[id][d] || new Set()).add(`${[...new Set(b.regs.map(r => r.viat))].join('+')} ${fmtD(b.ini)} ${p2(b.ini.getHours())}h→${fmtD(b.fim)} ${p2(b.fim.getHours())}h`);
      }
      t = prox;
    }
  }
  e193.forEach(r => { if (r.ini.getFullYear() === ANO && r.ini.getMonth() + 1 === MES) { const d = r.ini.getDate(); ((EREG[r.id] = EREG[r.id] || {})[d] = EREG[r.id][d] || []).push(r); } });
  /* mês em andamento: o E-193 é lançado dia a dia — cruza só até o dia anterior ao último lançado */
  const diasE = Object.values(EREG).flatMap(o => Object.keys(o).map(Number));
  const ultE = diasE.length ? Math.max(...diasE) : 0;
  const LIM = opts.ateDia || (temE193 && ultE < ND ? Math.max(ultE - 1, 1) : ND);
  const COMPLETO = LIM >= ND;
  if (!COMPLETO) log(`Mês em andamento: cruzamentos até o dia ${p2(LIM)} (fechamento de carga/HE fica para o mês completo)`);
  const guerraE = {}; e193.forEach(r => { (guerraE[r.id] = guerraE[r.id] || new Set()).add(r.gN); });
  const pelDoReg = r => (RG.viaturasPelotaoAEM || ['AEM', 'AT']).some(p => new RegExp('^' + p + '-', 'i').test(r.viat)) ? 'AEM + AT' : canonPel(obmCurta(r.obm));

  /* ---- documentos de apoio ---- */
  const M = parseMestre(W('mestre'));
  const nomeDe = (id, fb) => { const m = M.porId[id]; return m ? (m.pg + ' ' + m.guerra).trim() : (fb || String(id)); };
  const { porPel: TROCAS, avisos: avT } = parseTrocas(W('trocas'), MES, ANO);
  avT.forEach(a => push('A', a.pel, '—', 'Trocas', a.txt, 'Lançar as trocas do mês na planilha do pelotão'));
  const ferias = parseFerias(W('ferias'));
  const afast = parseAfast(W('afast'));
  const indisp = parseIndisp(W('indisp'));
  const partes = [...parseFCPlanilha(W('fc').filter(a => a.wb)), ...parsePartesTexto(W('partes'))];
  const PARTE = {}; partes.forEach(p => (PARTE[p.id] = PARTE[p.id] || []).push(p));
  const temPartes = partes.length > 0 || W('partes').length > 0 || W('fc').length > 0;
  const CCV = parseCCVTE(W('ccvte')), temCCV = Object.keys(CCV).length > 0;
  const janIni = new Date(ANO, MES - 1, 1), janFim = new Date(ANO, MES - 1, ND);

  const JA_AFAST = new Set();
  const IDS_MAPA = new Set(); mapas.forEach(mp => mp.mil.forEach(m => m.id && IDS_MAPA.add(m.id)));
  const DONO_ID = {}, NOME_PEL = {};   // id → {pel, nome} | nome completo do mapa → {pel, nome}
  mapas.forEach(mp => mp.mil.forEach(m => { NOME_PEL[NC(m.nome)] = { pel: mp.pel, nome: m.nome }; }));
  mapas.forEach(mp => mp.mil.forEach(m => { if (m.id) DONO_ID[m.id] = { pel: mp.pel, nome: nomeDe(m.id, m.nome) }; }));

  /* ---- tabelas de siglas (do próprio mapa; fallback por padrão) ---- */
  const NAO_ABATE = new Set(RG.siglasNaoAbatem || []), SEM_OP = RG.siglasSemOperacional || [];
  const semOp = o => SEM_OP.some(s => new RegExp('^' + s + '\\d*(/\\d)?$').test(o));
  function lerDia(x, sig) {
    const o = x.o, c = x.c, h = x.h, r = { turno: /^[1-4]{1,4}$/.test(o) ? o : '', ho: 0, hc: 0, tc: null, hh: 0, ab: false, fc: 0, cv: 0, inval: [] };
    if (o) {
      if (sig && !(o in sig.ord)) r.inval.push(o);
      if (r.turno) r.ho = 6 * o.length;
      else if (sig && o in sig.ord) r.ho = sig.ord[o] || 0;
      else { const m = o.match(/^(CV|OS|SSCI|CA)(\d+)$/); if (m) r.ho = m[1] === 'CA' ? 6 : +m[2]; }
      const fc = o.match(/^FC(\d+)$/); if (fc) r.fc = +fc[1];
      const cv = o.match(/^CV(\d+)$/); if (cv) { r.cv = +cv[1]; }
      if (!r.turno && !fc && r.ho === 0 && /^[A-Z]{1,5}$/.test(o) && !NAO_ABATE.has(o)) r.ab = true;
    }
    if (c) for (const tok of c.split(/[\s+\/;,]+/)) {
      const m = tok.match(/^(EXP|CM|TELE)(\d+)$/); if (m) { r.hc += +m[2]; r.tc = r.tc || m[1]; } else if (tok) r.inval.push(tok);
    }
    if (h) { const m = h.match(/^HE(\d+)$/); if (m) r.hh = +m[1]; else if (!sig || !(h in sig.he)) r.inval.push(h); }
    return r;
  }

  /* ================= 1) Mapas: preenchimento, carga, HE, E-193 ================= */
  for (const mp of mapas) {
    const pel = mp.pel; st(pel);
    if (mp.mes && (mp.mes !== MES || mp.ano !== ANO)) push('R', pel, '—', 'Mapa', `${mp.fonte}: cabeçalho do Anexo B é de ${p2(mp.mes)}/${mp.ano}, não de ${p2(MES)}/${ANO}`, 'Usar o mapa do mês correto');
    for (const m of mp.mil) {
      const nome = nomeDe(m.id, m.nome);
      let nApont = AP.length;
      if (!m.id) { push('A', pel, m.nome, 'Cadastro', 'Id Func em branco no Anexo B', 'Preencher o Id Func na aba EFETIVO'); continue; }
      if (M.lista.length && !M.porId[m.id]) push('A', pel, m.nome, 'Cadastro', `Id Func ${m.id} não consta no efetivo-mestre (TOTAL 1º BBM)`, 'Conferir o Id Func ou atualizar o efetivo-mestre');
      const D = {}; DIAS.forEach(d => { D[d] = Object.assign(lerDia(m.dias[dk(d)] || { o: '', c: '', h: '' }, mp.siglas), m.dias[dk(d)] || { o: '', c: '', h: '' }); });
      const partesM = PARTE[m.id] || [], hPartes = partesM.reduce((s, p) => s + (p.horas || 0), 0);

      /* siglas, dias em branco, jornada > 24h */
      const inval = DIAS.filter(d => D[d].inval.length).map(d => `${p2(d)} "${D[d].inval.join(' ')}"`);
      if (inval.length) push('A', pel, nome, 'Sigla', `Sigla fora da tabela oficial do mapa: ${inval.join('; ')}`, 'Corrigir conforme as abas Siglas_Ord / Siglas_Comp / Siglas_HE');
      const brancos = DIAS.filter(d => d <= LIM && !D[d].o && !D[d].c && !D[d].h);
      if (brancos.length) push('A', pel, nome, 'Dias em branco', `${brancos.length} dia(s) sem lançamento: ${listaDias(brancos)}`, 'Lançar F (folga) ou a sigla correta — não deixar dia vazio');
      const mais24 = DIAS.filter(d => D[d].ho + D[d].hc + D[d].hh > (RG.jornadaMaxima || 24));
      if (mais24.length) push('R', pel, nome, 'Jornada > 24h', mais24.map(d => `${p2(d)}: ${D[d].ho + D[d].hc + D[d].hh}h (${[D[d].o, D[d].c, D[d].h].filter(Boolean).join(' ')})`).join('; '), 'Nenhum dia pode passar de 24h (IR 003)');
      const fcDia = DIAS.filter(d => D[d].fc > (RG.fcMaxPorDia || 6));
      if (fcDia.length) push('A', pel, nome, 'Folga compensatória', `FC acima de FC${RG.fcMaxPorDia || 6} no dia: ${listaDias(fcDia)}`, 'Máximo de FC6 por dia — distribuir em mais dias');

      /* ordem: depois do 1º HE, todo serviço vai para a linha HE */
      const he1 = DIAS.find(d => D[d].hh > 0);
      const depois = he1 ? DIAS.filter(d => d > he1 && (D[d].turno || (D[d].tc === 'CM' && !semOp(D[d].o)))) : [];

      /* tira-teima: HE 3ª (excedente real) × Total Horas Extras (linha HE) */
      const { he3, heLin, trab } = m, cg = m.carga ?? carga;
      if (!COMPLETO) { /* carga e HE só se fecham com o mês completo */ }
      else if (he3 != null && he3 < -1 && !(heLin > 0))
        push('R', pel, nome, 'Carga não fechada', `Fechou ${trab ?? '?'}h de ${cg}h devidas — faltam ${(-he3).toFixed(0)}h`, 'Completar com EXP/serviço; se for afastamento, lançar a sigla do período');
      else if (he3 != null && heLin != null && Math.abs(Math.max(he3, 0) - heLin) >= 1) {
        const dif = Math.max(he3, 0) - heLin;
        if (dif > 0) {
          if (hPartes && hPartes + 0.6 >= dif)
            push('B', pel, nome, 'HE × Parte de FC', `${dif.toFixed(0)}h acima da carga sem HE, amparadas por Parte de FC (${partesM.map(p => p.horas + 'h' + (p.origem ? ' ' + p.origem.toLowerCase() : '')).join(', ')})`, 'Correto: lançar FC1–FC6/dia no mês seguinte (mesmo ano fiscal)');
          else push(dif > (RG.heAMenorGraveAcimaDe ?? 3) ? 'R' : 'A', pel, nome, 'HE a menor',
            `Total trabalhado ${trab ?? '?'}h − carga ${cg}h = ${he3.toFixed(0)}h de excedente, mas a linha HE soma ${heLin.toFixed(0)}h: ${dif.toFixed(0)}h ficaram como ordinárias${hPartes ? ` (Parte de FC cobre só ${hPartes}h)` : ' e não há Parte de FC'}`,
            'Converter turnos/CM excedentes em HE, ou fazer a Parte de Folga Compensatória');
        } else push('R', pel, nome, 'HE a maior', `Linha HE soma ${heLin.toFixed(0)}h, mas o excedente real é ${he3.toFixed(0)}h (total ${trab ?? '?'}h − carga ${cg}h): ${(-dif).toFixed(0)}h de HE sem carga cumprida`,
          'HE só depois de completar a carga ordinária — rever turnos/CM/afastamentos do mês');
      }
      if (depois.length && COMPLETO) {
        const txt = `HE começa em ${p2(he1)}, mas há turno/CM depois: ${depois.map(d => p2(d) + ' (' + [D[d].turno, D[d].tc === 'CM' ? D[d].c : ''].filter(Boolean).join(' ') + ')').join(', ')}`;
        if (hPartes) push('B', pel, nome, 'Ordem HE × carga', txt + ' — coberto por Parte de FC', 'Correto quando o excedente vira FC');
        else push('R', pel, nome, 'Ordem HE × carga', txt, 'Após o início da HE, todo serviço vai na linha HE — senão horas extras viram ordinárias e não são pagas');
      }
      if (heLin != null && heLin > (RG.limiteHE || 40))
        push(RG.heAcimaLimite || 'A', pel, nome, 'HE acima do limite', `${heLin.toFixed(0)}h de HE no mês (limite ${RG.limiteHE || 40}h)`, 'Só se todo o pelotão já fez o limite (exceto COV) e com justificativa no Anexo I');

      /* virada de meia-noite */
      for (let d = 1; d < ND; d++) {
        const a = D[d], b = D[d + 1];
        if (a.turno.includes('4') && !b.turno && b.hh >= 7 && b.hh <= 8)
          push('R', pel, nome, 'Virada de dia', `${p2(d)} tem turno 4 (20h–02h) e ${p2(d + 1)} tem HE${b.hh}: as 2h entre 00h e 02h contam duas vezes`, `Usar HE6 em ${p2(d + 1)}, ou passar o turno 4 de ${p2(d)} para HE`);
        if (a.turno.endsWith('3') && !a.hh && !a.hc && b.turno === '1' && !b.hh)
          push('A', pel, nome, 'Virada de dia', `${p2(d)} termina às 20h (turno ${a.turno}) e ${p2(d + 1)} tem turno 1 (02h–08h): falta 20h–02h`, `Conferir se faltou o turno 4 em ${p2(d)}`);
      }

      /* FC lançada × Parte */
      const fcTot = DIAS.reduce((s, d) => s + D[d].fc, 0);
      if (fcTot && temPartes && !partesM.length) push('R', pel, nome, 'Folga compensatória', `FC de ${fcTot}h lançada (${DIAS.filter(d => D[d].fc).map(d => p2(d) + ' FC' + D[d].fc).join(', ')}) sem Parte de FC de referência`, 'Toda FC exige a Parte do mês de origem — juntar a Parte ou retirar o lançamento');

      /* Mapa × E-193 — horas por dia do calendário */
      if (temE193) {
        const Hm = {}; const add = (d, h) => { if (d <= ND) Hm[d] = (Hm[d] || 0) + h; };
        const He = EH[m.id] || {};
        for (const d of DIAS) {
          const x = D[d];
          for (const t of x.turno) { if (t === '4') { add(d, 4); add(d + 1, 2); } else add(d, 6); }
          if (x.cv && He[d]) add(d, x.cv);                      // convocação só conta se o E-193 registrar
          if (x.tc === 'CM' && !semOp(x.o)) add(d, x.hc);
          add(d, x.hh);
        }
        const minH = RG.minHorasServico || 4, tol = RG.toleranciaHorasDia || 3;
        const soE = [], soM = [], dif = [], emAfast = [];
        for (const d of DIAS) {
          if (d > LIM) break;
          const a = Hm[d] || 0, b = He[d] || 0;
          if (D[d].ab && (EREG[m.id]?.[d] || []).length) emAfast.push(d);
          else if (D[d].ab) continue;
          else if (b >= minH && a === 0) soE.push(d);
          else if (a >= minH && b === 0 && !(d === 1 && D[1].turno === '1')) soM.push(d);   // 01: turno 1 é o fim do serviço do mês anterior
          else if (a && b && Math.abs(a - b) >= tol) dif.push([d, a, b]);
        }
        let idTrocado = false;
        if (!EH[m.id] && Object.values(Hm).some(v => v)) {
          const sob = N(m.nome).split(' ').slice(1);
          const alt = []; for (const [i, gs] of Object.entries(guerraE)) if (!IDS_MAPA.has(+i) && !(M.lista.length && M.porId[i] && N(M.porId[i].guerra) && !sob.includes(N(M.porId[i].guerra).split(' ').pop()))) for (const g of gs) { const ult = g.split(' ').pop(); if (ult && ult.length >= 3 && sob.includes(ult)) alt.push(`${g} (Id ${i})`); }
          if (alt.length) { idTrocado = true; push('R', pel, nome, 'Cadastro Id Func', `Id Func ${m.id} do mapa não aparece no E-193 do mês; no E-193 há ${[...new Set(alt)].join('; ')}`, 'Conferir o Id Func correto no RHE e corrigir no mapa (aba EFETIVO) ou no cadastro do E-193'); }
        }
        if (!idTrocado) {
          const ev = ds => ds.map(d => [...(EV[m.id]?.[d] || [])].join(' / ')).filter(Boolean).slice(0, 3).join('; ');
          emAfast.forEach(d => JA_AFAST.add(m.id + '|' + d));
          if (emAfast.length) push('R', pel, nome, 'Serviço em afastamento', `Mapa tem afastamento (${emAfast.map(d => p2(d) + ' ' + D[d].o).join(', ')}) mas o E-193 registra serviço nesses dias (${ev(emAfast)})`, 'Corrigir o mapa ou o E-193 — militar afastado não pode concorrer à escala');
          if (soE.length) push('R', pel, nome, 'E-193 × mapa', `Serviu pelo E-193 em ${listaDias(soE)} sem serviço operacional no mapa nesses dias (${ev(soE)})`, 'Lançar no Anexo B (o mapa segue quem tirou o serviço, igual ao E-193)');
          if (soM.length) push('R', pel, nome, 'Mapa × E-193', `Mapa tem serviço operacional em ${listaDias(soM)} sem registro no E-193`, 'Cadastrar no E-193 ou corrigir o mapa — hora sem guarnição registrada não tem comprovação');
          if (dif.length) push('A', pel, nome, 'Horas mapa × E-193', dif.map(([d, a, b]) => `${p2(d)} mapa ${a.toFixed(0)}h × E-193 ${b.toFixed(0)}h`).join('; '), 'Conferir turnos/CM/HE do dia com o horário do E-193 (12h × 24h, virada de meia-noite)');
        }
      }

      /* afastamentos HBM e férias × mapa */
      const meuAf = x => x.id === m.id || (!x.id || !IDS_MAPA.has(x.id)) && NC(x.nome) === NC(m.nome);
      for (const x of afast.filter(x => meuAf(x) && x.ini <= janFim && x.fim >= janIni)) {
        if (x.tipo === 'REST') { push('B', pel, nome, 'Afastamento HBM', `${x.sigla} (${fmtD(x.ini)}–${fmtD(x.fim)}): apto com restrição — serve e não abate carga`, 'Conferir compatibilidade da função escalada'); continue; }
        const dias = DIAS.filter(d => { const t = new Date(ANO, MES - 1, d); return t >= x.ini && t <= x.fim; });
        const sem = dias.filter(d => !D[d].ab);
        if (sem.length === dias.length) push('R', pel, nome, 'Afastamento HBM', `${x.sigla} de ${fmtD(x.ini)} a ${fmtD(x.fim)} sem a sigla no Anexo B`, `Lançar ${x.sigla} nos dias do período (abate ${RG.abateHorasPorDia || 5.7}h/dia)`);
        else if (sem.length) push('A', pel, nome, 'Afastamento HBM', `${x.sigla} de ${fmtD(x.ini)} a ${fmtD(x.fim)}: dias sem a sigla no Anexo B: ${listaDias(sem)}`, 'Completar o lançamento do período');
        if (!/(^|[^A-Z])ATA([^A-Z]|$)/.test(U(x.anexo).replace(/ATESTADO/g, ' '))) push('A', pel, nome, 'Afastamento HBM', `${x.sigla} de ${fmtD(x.ini)} a ${fmtD(x.fim)} sem ata de saúde do HBM no controle`, 'Atestado precisa ser abonado no HBM e sair em ata');
      }
      if (afast.length) {
        const lts = DIAS.filter(d => /^(LTS|LTIP)$/.test(D[d].o));
        if (lts.length && !afast.some(x => meuAf(x) && x.tipo === 'TOTAL')) push('R', pel, nome, 'Afastamento HBM', `LTS lançada no Anexo B (${listaDias(lts)}) sem registro no controle do HBM`, 'Atestado precisa ser abonado no HBM, sair em ata e ser lançado no RHE');
      }
      const FERS = new Set(RG.siglasFerias || ['FER']);
      const diasFer = DIAS.filter(d => FERS.has(D[d].o));
      const fersM = ferias.filter(f => f.id === m.id && f.ini <= janFim && f.fim >= janIni);
      for (const f of fersM) {
        const dias = DIAS.filter(d => { const t = new Date(ANO, MES - 1, d); return t >= f.ini && t <= f.fim; });
        if (f.confirmado && dias.length && !dias.some(d => FERS.has(D[d].o))) push('A', pel, nome, 'Férias × mapa', `Férias confirmadas ${fmtD(f.ini)}–${fmtD(f.fim)} sem FER no Anexo B`, 'Lançar FER nos dias do período');
        if (!f.confirmado && dias.some(d => FERS.has(D[d].o))) push('R', pel, nome, 'Férias × mapa', `FER lançado em ${fmtD(f.ini)}–${fmtD(f.fim)}, mas as férias estão "${f.situacao || 'não confirmadas'}"`, 'Confirmar as férias ou corrigir o Anexo B');
      }
      if (ferias.length && diasFer.length && !fersM.length) push('A', pel, nome, 'Férias × mapa', `FER lançado em ${listaDias(diasFer)} sem registro na confirmação de férias`, 'Conferir a confirmação de férias do período');

      /* resumo de carga e HE para o relatório */
      const heInt = heLin != null ? rint(heLin) : 0, vh = (mp.ef[m.id] || {}).valorHE || 0;
      if (heInt > 0) HE.push({ pel, mil: nome, id: m.id, valor: vh, h: heInt, custo: heInt * vh });
      CH.push({ pel, mil: nome, id: m.id, trab, carga: cg, he: heLin, he3, abateDias: DIAS.filter(d => D[d].ab).length, fc: fcTot });
      if (AP.length === nApont) st(pel).ok++;
    }
  }

  /* ================= 2) E-193: dobra, indisponibilidade, CCVTE, AEM ================= */
  for (const [id, bl] of Object.entries(BLOCOS)) {
    if (!IDS_MAPA.has(+id) && mapas.length) continue;   // escopo: militares dos mapas carregados
    const dono = DONO_ID[id] || {};
    for (const b of bl) {
      const h = (b.fim - b.ini) / 36e5;
      if (b.ini.getMonth() + 1 === MES && h > (RG.jornadaMaxima || 24))
        push('R', dono.pel || pelDoReg(b.regs[0]), dono.nome || b.regs[0].guerra, 'Dobra de serviço', `${h.toFixed(0)}h contínuas no E-193: ${fmtD(b.ini)} ${p2(b.ini.getHours())}h → ${fmtD(b.fim)} ${p2(b.fim.getHours())}h (${[...new Set(b.regs.map(r => r.viat))].join(', ')})`, 'Vedado passar de 24h sem descanso — corrigir o E-193 ou registrar a troca/convocação');
    }
  }
  const indispTodos = [...indisp,
    ...afast.filter(x => x.tipo === 'TOTAL').map(x => ({ pel: x.pel, id: x.id, nome: x.nome, motivo: x.sigla + ' (HBM)', ini: x.ini, fim: x.fim })),
    ...ferias.filter(f => f.confirmado).map(f => ({ pel: f.pel, id: f.id, nome: f.nome, motivo: 'férias', ini: f.ini, fim: f.fim }))];
  const visto = new Set();
  for (const x of indispTodos) {
    if (!x.id || !x.ini || !EREG[x.id]) continue;
    const viaNome = NOME_PEL[NC(x.nome)];
    if (mapas.length && !IDS_MAPA.has(x.id) && !viaNome) continue;
    const dias = Object.keys(EREG[x.id]).map(Number).filter(d => { const t = new Date(ANO, MES - 1, d); return t >= x.ini && t <= (x.fim || janFim) && !JA_AFAST.has(x.id + '|' + d); });
    const k = x.id + '|' + x.motivo; if (!dias.length || visto.has(k)) continue; visto.add(k);
    push('R', (DONO_ID[x.id] || {}).pel || (viaNome || {}).pel || x.pel, (DONO_ID[x.id] || viaNome || {}).nome || nomeDe(x.id, x.nome), 'Escalado em indisponibilidade', `Serviço no E-193 em ${listaDias(dias)} durante ${x.motivo} (${fmtD(x.ini)}–${x.fim ? fmtD(x.fim) : '…'})`, 'Corrigir o E-193 ou o registro de férias/afastamento');
  }
  const COVF = new Set((RG.funcoesCOV || []).map(NC));
  const ccvPend = {};
  for (const [id, dias] of Object.entries(EREG)) {
    if (mapas.length && !IDS_MAPA.has(+id)) continue;
    for (const [d, regs] of Object.entries(dias)) for (const r of regs) {
      if (!COVF.has(NC(r.func))) continue;
      const k = id; ccvPend[k] = ccvPend[k] || { venc: [], sem: [], aem: [] };
      if (temCCV) {
        const v = CCV[id];
        if (!v || !v.val) ccvPend[k].sem.push(+d);
        else if (new Date(ANO, MES - 1, +d) > v.val) { ccvPend[k].venc.push(+d); ccvPend[k].val = v.val; }
      }
      if (M.lista.length && (RG.viaturasAEM || ['AEM']).some(p => new RegExp('^' + p + '-', 'i').test(r.viat)) && M.porId[id] && M.porId[id].aem === false) ccvPend[k].aem.push(+d);
    }
  }
  for (const [id, p] of Object.entries(ccvPend)) {
    const dono = DONO_ID[id] || {}, nm = dono.nome || nomeDe(+id);
    if (p.venc.length) push('R', dono.pel, nm, 'CCVTE vencido', `Conduziu como COV em ${listaDias(p.venc)} com CCVTE vencido em ${fmtD(p.val)}/${p.val.getFullYear()}`, 'Renovar o CCVTE; até lá, não escalar como condutor');
    if (p.sem.length) push('A', dono.pel, nm, 'CCVTE sem registro', `Conduziu como COV em ${listaDias(p.sem)} sem validade de CCVTE na planilha`, 'Informar a validade do CCVTE à CIA');
    if (p.aem.length) push('A', dono.pel, nm, 'Qualificação AEM', `COV da AEM em ${listaDias(p.aem)} sem a qualificação AEM no efetivo`, 'Conferir o curso de AEM ou atualizar a planilha de efetivo');
  }
  if (temE193 && !temCCV) push('A', '—', '—', 'CCVTE', 'Planilha de CCVTE (ACVTE) não carregada — validade de condutor não conferida', 'Anexar a planilha ACVTE (só Id Func e validade são lidos)');

  /* ================= 3) Escala Única × E-193 (quem estava escalado × quem tirou) ================= */
  const ewb = W('escala').find(a => a.wb);
  if (ewb && temE193) {
    const pelsMapa = new Set(mapas.map(m => m.pel));
    const exp = parseEscala(ewb.wb, MES, ANO, (RG.abasEscalaIgnorar || []).map(NC)).filter(x => !mapas.length || pelsMapa.has(x.pel));
    // nome da escala → Id: primeiro entre os militares do mapa do pelotão, depois no efetivo-mestre
    const cand = {}; mapas.forEach(mp => { cand[mp.pel] = mp.mil.filter(m => m.id).map(m => ({ id: m.id, g: N((M.porId[m.id] || {}).guerra || m.nome.split(' ')[0]), toks: N(m.nome).split(' '), posto: NC(m.posto) })); });
    const todos = M.lista.map(x => ({ id: x.id, g: N(x.guerra), toks: N(x.completo || x.guerra).split(' '), posto: NC(x.pg) }));
    const sgt = p => /SARGENTO|SGT|TENENTE|TEN\b|CAP/.test(p);
    const resolve = (pel, x) => {
      const bruto = NC(x.bruto), eSgt = /\bSGT\b|\bTEN\b/.test(bruto), eSd = /\bSDT?\b|\bBMT\b|\bTEMP\b/.test(bruto);
      const ok = c => !(eSgt && c.posto && !sgt(c.posto)) && !(eSd && c.posto && sgt(c.posto));
      for (const lista of [cand[pel] || [], todos]) {
        const ex = lista.filter(c => ok(c) && (c.g === x.nomeN || c.g.replace(/ /g, '') === x.nomeN.replace(/ /g, '')));
        if (ex.length === 1) return ex[0].id;
        const ts = x.nomeN.split(' ');
        const pa = lista.filter(c => ok(c) && ts.every(t => c.toks.includes(t)) && ts.join('').length >= 4);
        if (pa.length === 1) return pa[0].id;
      }
      // último recurso: nome de guerra do E-193 no mesmo dia e pelotão
      const doDia = e193.filter(r => r.ini.getDate() === x.dia && r.ini.getMonth() + 1 === MES && pelDoReg(r) === pel && (r.gN === x.nomeN || r.gN.endsWith(' ' + x.nomeN)));
      return doDia.length ? doDia[0].id : null;
    };
    const naoId = {}, falta = {}, escDia = {};
    for (const x of exp) {
      if (x.dia > LIM) continue;
      const id = resolve(x.pel, x);
      if (!id) { (naoId[x.pel] = naoId[x.pel] || new Set()).add(x.bruto); continue; }
      (escDia[x.pel + '|' + x.dia] = escDia[x.pel + '|' + x.dia] || new Set()).add(id);
      const serviu = (EH[id]?.[x.dia] || 0) >= (RG.minHorasServico || 4) || (EREG[id]?.[x.dia] || []).length > 0;
      if (serviu) continue;
      const tr = (TROCAS[x.pel] || []).find(t => t.dia === x.dia && (t.prevN === x.nomeN || t.prevN.split(' ').includes(x.nomeN.split(' ').pop()) || N(nomeDe(id)).split(' ').some(p => p.length > 3 && t.prevN.split(' ').includes(p))));
      if (tr) continue;   // troca documentada
      const k = x.pel + '|' + id; (falta[k] = falta[k] || { pel: x.pel, id, dias: [] }).dias.push(x);
    }
    for (const f of Object.values(falta)) {
      const temTr = TROCAS[f.pel] !== undefined;
      const quem = f.dias.map(x => {
        const subs = e193.filter(r => r.ini.getDate() === x.dia && r.ini.getMonth() + 1 === MES && pelDoReg(r) === f.pel && !(escDia[f.pel + '|' + x.dia] || new Set()).has(r.id));
        const fn = subs.filter(r => (x.papel === 'COV' && COVF.has(NC(r.func))) || (x.papel === 'CMT' && /^COMANDANTE/.test(NC(r.func))));
        const s = (fn.length ? fn : subs).map(r => r.guerra); return p2(x.dia) + (s.length ? ` (no E-193: ${[...new Set(s)].slice(0, 2).join(', ')})` : '');
      });
      push(temTr ? 'R' : 'A', f.pel, nomeDe(f.id), 'Escala × E-193',
        `Escalado na Escala Única e sem registro no E-193 em: ${quem.join('; ')}${temTr ? ' — sem troca na planilha do pelotão' : ''}`,
        temTr ? 'Registrar a troca (substituto × substituído) ou corrigir o E-193' : 'Anexar a planilha de trocas do pelotão para validar');
    }
    for (const [pel, s] of Object.entries(naoId)) push('B', pel, '—', 'Escala × E-193', `Nomes da escala não identificados no efetivo (não cruzados): ${[...s].slice(0, 12).join('; ')}${s.size > 12 ? '…' : ''}`, 'Padronizar o nome de guerra na Escala Única');
    for (const pel of pelsMapa) if (TROCAS[pel] === undefined) push('A', pel, '—', 'Trocas', 'Planilha de trocas do pelotão não encontrada — divergências Escala × E-193 ficam como atenção', 'Colocar a planilha TROCAS do pelotão na pasta do mês');
  } else if (!ewb) push('A', '—', '—', 'Escala', 'Escala Única não carregada — cruzamento Escala × E-193 não feito', 'Conferir o arquivo da Escala Única no Drive');

  /* Id trocado já explica o 'não consta no mestre' — mantém só o grave */
  const idTroc = new Set(AP.filter(a => a.ver === 'Cadastro Id Func').map(a => a.pel + '|' + a.mil));
  for (let i = AP.length - 1; i >= 0; i--) if (AP[i].ver === 'Cadastro' && idTroc.has(AP[i].pel + '|' + AP[i].mil)) { st(AP[i].pel)[AP[i].sev]--; AP.splice(i, 1); }
  const ordem = { R: 0, A: 1, B: 2 };
  AP.sort((a, b) => ordem[a.sev] - ordem[b.sev] || a.pel.localeCompare(b.pel) || a.mil.localeCompare(b.mil));
  return { AP, HE, CH, PELSTATS, MES, ANO, ultDia: LIM, nDiasMes: ND, mapaAte: ND, carga, completo: COMPLETO };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { auditar, rint, fmtBRL, canonPel, parseMapa, parseE193, textoDocx };

  return { auditar: auditar, versao: '2026-12-04' };
})();
