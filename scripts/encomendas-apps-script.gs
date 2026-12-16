/**
 * ============================================================
 *  CONTROLE DE ENCOMENDAS — Adjunto de Serviço — 1º BBM / CBMRS
 *  Backend em Google Apps Script (planilha da CIA)
 * ============================================================
 *  1) Crie uma planilha no Drive da CIA: "Controle de Encomendas - Adjunto 1º BBM"
 *  2) Extensões > Apps Script > cole este arquivo inteiro no Code.gs
 *  3) Execute a função  setup  uma vez (autorize a conta da CIA)
 *  4) Implantar > Nova implantação > Tipo "App da Web"
 *       Executar como: Eu (conta da CIA)
 *       Quem pode acessar: Qualquer pessoa
 *  5) Copie a URL que termina em /exec e cole em API_URL no encomendas.html
 *
 *  Ao alterar este código depois: Implantar > Gerenciar implantações >
 *  editar (lápis) > Versão: "Nova versão" — assim a URL continua a mesma.
 *
 *  Este mesmo script guarda também a PARTE DIÁRIA DO ADJUNTO (parte-diaria.html):
 *  aba "Partes Diárias" nesta planilha + PDFs na pasta do Drive
 *  "Partes Diárias - Adjunto 1º BBM". Depois de colar a versão nova, execute
 *  uma vez a função  setupParte  (autoriza o acesso ao Drive) e publique a
 *  nova versão como explicado acima.
 *
 *  E também as FOTOS 3x4 do efetivo (foto-3x4.html): pasta do Drive
 *  "Fotos 3x4 - 1º BBM" + aba "Fotos 3x4" (coluna Publicar = SIM/NÃO decide
 *  se a foto aparece no Painel de Situação).
 * ============================================================
 */

const TZ = 'America/Sao_Paulo';
const ABA_ENC = 'Encomendas';
const ABA_LOG = 'Log';
const ABA_CFG = 'Config';
const DIAS_RECENTES = 45;      // retiradas devolvidas na carga inicial da página
const HORAS_DESFAZER_LIVRE = 24; // depois disso, "desfazer retirada" exige PIN (se houver)

const CAB = ['Nº', 'Recebida em', 'Adjunto (recebeu)', 'Nome na etiqueta', 'Militar destinatário',
  'Remetente / Loja', 'Volumes', 'Observação', 'Status', 'Retirada em', 'Retirado por',
  'Forma de entrega', 'Adjunto (entregou)', 'Seção / Destino', 'Atualizado em'];
const C = { ID: 0, REC: 1, ADJ: 2, NOME: 3, MIL: 4, REM: 5, VOL: 6, OBS: 7, ST: 8,
  RET: 9, RETPOR: 10, FORMA: 11, ADJENT: 12, SECAO: 13, UPD: 14 };

const FORMAS = {
  PROPRIO: 'Retirada pelo destinatário',
  ADJUNTO: 'Entregue pelo adjunto',
  SECAO: 'Levada para a seção',
  TERCEIRO: 'Retirada por terceiro'
};

/* ---------------------------------------------------------- SETUP */
function setup() {
  const ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone(TZ);

  let sh = ss.getSheetByName(ABA_ENC) || ss.insertSheet(ABA_ENC);
  sh.getRange(1, 1, 1, CAB.length).setValues([CAB])
    .setFontWeight('bold').setBackground('#0b1a33').setFontColor('#d4a537');
  sh.setFrozenRows(1);
  ['B:B', 'J:J', 'O:O'].forEach(a => sh.getRange(a).setNumberFormat('dd/MM/yyyy HH:mm'));
  sh.setColumnWidths(1, CAB.length, 140);
  sh.setColumnWidth(1, 60);

  let lg = ss.getSheetByName(ABA_LOG) || ss.insertSheet(ABA_LOG);
  lg.getRange(1, 1, 1, 4).setValues([['Data/hora', 'Ação', 'Nº', 'Detalhes']])
    .setFontWeight('bold').setBackground('#0b1a33').setFontColor('#d4a537');
  lg.setFrozenRows(1);
  lg.getRange('A:A').setNumberFormat('dd/MM/yyyy HH:mm:ss');
  lg.setColumnWidth(4, 520);

  let cf = ss.getSheetByName(ABA_CFG);
  if (!cf) {
    cf = ss.insertSheet(ABA_CFG);
    cf.getRange('A1:D1').setValues([['Adjuntos (lista de seleção)', 'Efetivo (sugestões de nome)', '', 'PIN do adjunto (vazio = sem PIN)']])
      .setFontWeight('bold').setBackground('#0b1a33').setFontColor('#d4a537');
    cf.getRange('A2:A3').setValues([['SGT EXEMPLO'], ['SGT EXEMPLO 2']]);
    cf.getRange('B2:B3').setValues([['SD EXEMPLO'], ['CB EXEMPLO']]);
    cf.getRange('F2').setValue('Cole na coluna A os adjuntos da escala e na coluna B o efetivo (P/G + nome de guerra). O PIN em D2 protege cadastro, edição e exclusão. Retirada é livre para todos.');
    cf.setColumnWidths(1, 4, 230);
    cf.setFrozenRows(1);
  }

  const p = ss.getSheetByName('Página1') || ss.getSheetByName('Sheet1');
  if (p && p.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(p);
  ss.setActiveSheet(sh);
}

/* ---------------------------------------------------------- HTTP */
function doGet(e) {
  const p = (e && e.parameter) || {};
  try {
    if (p.action === 'history') return out_(historico_(p));
    if (p.action === 'parte_get') return out_(parteGet_(p));
    if (p.action === 'parte_list') return out_(parteList_(p));
    if (p.action === 'foto_mapa') return out_(fotoMapa_());
    if (p.action === 'escala_mes') return out_(escalaMes_(p));
    if (p.action === 'qualif') return out_(qualifEfetivo_(p));
    if (p.action === 'foto_dados') return out_(fotoDados_(p));
    return out_(listar_());
  } catch (err) {
    return out_({ ok: false, erro: String(err.message || err) });
  }
}

function doPost(e) {
  let d = {};
  try { d = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
  catch (x) { return out_({ ok: false, erro: 'Requisição inválida.' }); }

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    switch (d.action) {
      case 'add': return out_(adicionar_(d));
      case 'retirar': return out_(retirar_(d));
      case 'desfazer': return out_(desfazer_(d));
      case 'editar': return out_(editar_(d));
      case 'excluir': return out_(excluir_(d));
      case 'checkPin': checaPin_(d); return out_({ ok: true });
      case 'parte_save': return out_(parteSave_(d));
      case 'parte_pdf': return out_(partePdf_(d));
      case 'foto_upload': return out_(fotoUpload_(d));
      default: return out_({ ok: false, erro: 'Ação desconhecida.' });
    }
  } catch (err) {
    return out_({ ok: false, erro: String(err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------------------------------------------------------- LEITURA */
function listar_() {
  const { rows } = linhas_();
  const limite = Date.now() - DIAS_RECENTES * 864e5;
  const pendentes = [], recentes = [];
  rows.forEach(r => {
    if (!r[C.ID]) return;
    const st = String(r[C.ST]);
    if (st === 'AGUARDANDO') pendentes.push(obj_(r));
    else if (st === 'RETIRADA' && r[C.RET] instanceof Date && r[C.RET].getTime() >= limite) recentes.push(obj_(r));
  });
  const c = cfg_();
  return {
    ok: true, agora: new Date().toISOString(), pendentes, recentes,
    adjuntos: c.adjuntos, efetivo: c.efetivo, pinObrigatorio: !!c.pin
  };
}

function historico_(p) {
  const q = norm_(p.q || '');
  const de = p.de ? new Date(p.de + 'T00:00:00-03:00').getTime() : 0;
  const ate = p.ate ? new Date(p.ate + 'T23:59:59-03:00').getTime() : Infinity;
  const { rows } = linhas_();
  const res = [];
  rows.forEach(r => {
    if (!r[C.ID] || String(r[C.ST]) !== 'RETIRADA') return;
    const t = r[C.REC] instanceof Date ? r[C.REC].getTime() : 0;
    if (t < de || t > ate) return;
    if (q) {
      const alvo = norm_([r[C.ID], r[C.NOME], r[C.MIL], r[C.RETPOR], r[C.REM], r[C.SECAO], r[C.ADJ], r[C.ADJENT]].join(' '));
      if (alvo.indexOf(q) < 0) return;
    }
    res.push(obj_(r));
  });
  res.sort((a, b) => b.id - a.id);
  return { ok: true, total: res.length, itens: res.slice(0, 500) };
}

/* ---------------------------------------------------------- ESCRITA */
function adicionar_(d) {
  checaPin_(d);
  const nome = up_(d.nome);
  if (!nome) throw new Error('Informe o nome que está na etiqueta.');
  const adj = txt_(d.adjunto);
  if (!adj) throw new Error('Informe o adjunto que recebeu.');
  let rec = d.recebidaEm ? new Date(d.recebidaEm) : new Date();
  if (isNaN(rec.getTime())) rec = new Date();

  const { sh, rows } = linhas_();
  const id = rows.reduce((m, r) => Math.max(m, Number(r[C.ID]) || 0), 0) + 1;
  const vol = Math.max(1, parseInt(d.volumes, 10) || 1);
  sh.appendRow([id, rec, adj, nome, up_(d.militar), txt_(d.remetente), vol, txt_(d.obs),
    'AGUARDANDO', '', '', '', '', '', new Date()]);
  log_('RECEBIDA', id, `${nome}${d.militar ? ' (p/ ' + up_(d.militar) + ')' : ''} — por ${adj}`);
  return { ok: true, id };
}

function retirar_(d) {
  const { sh, rows } = linhas_();
  const i = acha_(rows, d.id);
  const r = rows[i];
  if (String(r[C.ST]) !== 'AGUARDANDO') {
    throw new Error(`A encomenda nº ${r[C.ID]} já consta como retirada${r[C.RETPOR] ? ' por ' + r[C.RETPOR] : ''}.`);
  }
  const por = up_(d.retiradoPor);
  if (!por) throw new Error('Informe quem retirou.');
  const forma = FORMAS[d.forma] || FORMAS.PROPRIO;
  sh.getRange(i + 2, C.ST + 1, 1, 7).setValues([[
    'RETIRADA', new Date(), por, forma, up_(d.adjuntoEntrega), up_(d.secao), new Date()]]);
  log_('RETIRADA', r[C.ID], `${forma} — ${por}${d.secao ? ' — seção ' + up_(d.secao) : ''}${d.adjuntoEntrega ? ' — adj. ' + up_(d.adjuntoEntrega) : ''}`);
  return { ok: true };
}

function desfazer_(d) {
  const { sh, rows } = linhas_();
  const i = acha_(rows, d.id);
  const r = rows[i];
  if (String(r[C.ST]) !== 'RETIRADA') throw new Error('Esta encomenda não está como retirada.');
  const t = r[C.RET] instanceof Date ? r[C.RET].getTime() : 0;
  if (Date.now() - t > HORAS_DESFAZER_LIVRE * 36e5) checaPin_(d);
  sh.getRange(i + 2, C.ST + 1, 1, 7).setValues([['AGUARDANDO', '', '', '', '', '', new Date()]]);
  log_('RETIRADA DESFEITA', r[C.ID], `Antes: ${r[C.FORMA]} — ${r[C.RETPOR]}. Motivo: ${txt_(d.motivo) || '-'}`);
  return { ok: true };
}

function editar_(d) {
  checaPin_(d);
  const { sh, rows } = linhas_();
  const i = acha_(rows, d.id);
  const nome = up_(d.nome);
  if (!nome) throw new Error('Informe o nome que está na etiqueta.');
  let rec = d.recebidaEm ? new Date(d.recebidaEm) : rows[i][C.REC];
  if (!(rec instanceof Date) || isNaN(rec.getTime())) rec = rows[i][C.REC];
  sh.getRange(i + 2, C.REC + 1, 1, 7).setValues([[rec, txt_(d.adjunto) || rows[i][C.ADJ], nome,
    up_(d.militar), txt_(d.remetente), Math.max(1, parseInt(d.volumes, 10) || 1), txt_(d.obs)]]);
  sh.getRange(i + 2, C.UPD + 1).setValue(new Date());
  log_('EDITADA', rows[i][C.ID], `${rows[i][C.NOME]} → ${nome}`);
  return { ok: true };
}

function excluir_(d) {
  checaPin_(d);
  const { sh, rows } = linhas_();
  const i = acha_(rows, d.id);
  sh.getRange(i + 2, C.ST + 1).setValue('EXCLUÍDA');
  sh.getRange(i + 2, C.UPD + 1).setValue(new Date());
  log_('EXCLUÍDA', rows[i][C.ID], `${rows[i][C.NOME]} — motivo: ${txt_(d.motivo) || '-'}`);
  return { ok: true };
}

/* ---------------------------------------------------------- AUXILIARES */
function aba_(nome) {
  const sh = SpreadsheetApp.getActive().getSheetByName(nome);
  if (!sh) throw new Error(`Aba "${nome}" não encontrada. Execute a função setup.`);
  return sh;
}

function linhas_() {
  const sh = aba_(ABA_ENC);
  const n = sh.getLastRow() - 1;
  return { sh, rows: n > 0 ? sh.getRange(2, 1, n, CAB.length).getValues() : [] };
}

function acha_(rows, id) {
  const i = rows.findIndex(r => Number(r[C.ID]) === Number(id));
  if (i < 0) throw new Error('Encomenda não encontrada. Atualize a página.');
  return i;
}

function obj_(r) {
  const iso = v => (v instanceof Date ? v.toISOString() : '');
  return {
    id: Number(r[C.ID]), recebidaEm: iso(r[C.REC]), adjunto: String(r[C.ADJ]),
    nome: String(r[C.NOME]), militar: String(r[C.MIL]), remetente: String(r[C.REM]),
    volumes: Number(r[C.VOL]) || 1, obs: String(r[C.OBS]), status: String(r[C.ST]),
    retiradaEm: iso(r[C.RET]), retiradoPor: String(r[C.RETPOR]), forma: String(r[C.FORMA]),
    adjuntoEntrega: String(r[C.ADJENT]), secao: String(r[C.SECAO])
  };
}

function cfg_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(ABA_CFG);
  if (!sh) return { adjuntos: [], efetivo: [], pin: '' };
  const last = sh.getLastRow();
  const v = last > 1 ? sh.getRange(2, 1, last - 1, 2).getDisplayValues() : [];
  return {
    adjuntos: v.map(x => x[0].trim()).filter(String),
    efetivo: v.map(x => x[1].trim()).filter(String),
    pin: String(sh.getRange('D2').getDisplayValue()).trim()
  };
}

function checaPin_(d) {
  const pin = cfg_().pin;
  if (pin && String(d.pin || '').trim().toLowerCase() !== pin.toLowerCase()) throw new Error('PIN do adjunto incorreto.');
}

function log_(acao, id, det) {
  aba_(ABA_LOG).appendRow([new Date(), acao, id, txt_(det)]);
}

// texto seguro (evita que algo digitado vire fórmula na planilha)
function txt_(s) {
  s = String(s == null ? '' : s).trim().slice(0, 300);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}
function up_(s) { return txt_(s).toUpperCase(); }
function norm_(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
}


/* ============================================================
 *  PARTE DIÁRIA DO ADJUNTO (parte-diaria.html)
 *  Uma linha por serviço (data + turno). O conteúdo completo vai em
 *  JSON na coluna "Dados"; as outras colunas são para consulta rápida.
 * ============================================================ */
const ABA_PARTE = 'Partes Diárias';
const PASTA_PARTE = 'Partes Diárias - Adjunto 1º BBM';
const CAB_PARTE = ['Chave', 'Data do serviço', 'Turno', 'Nº', 'Adjunto', 'Id Funcional', 'Passou ao',
  'Oficial Coordenador', 'Alterações?', 'Salva em', 'Atualizada em', 'PDF no Drive', 'Dados (JSON)'];
const P = { CH: 0, DATA: 1, TURNO: 2, NUM: 3, ADJ: 4, ID: 5, REC: 6, OF: 7, ALT: 8, CRIADA: 9, UPD: 10, PDF: 11, JSON: 12 };

function setupParte() {
  abaParte_();
  pastaParte_();
  abaFotos_();
  pastaFotos_();
}

function abaParte_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(ABA_PARTE);
  if (!sh) {
    sh = ss.insertSheet(ABA_PARTE);
    sh.getRange(1, 1, 1, CAB_PARTE.length).setValues([CAB_PARTE])
      .setFontWeight('bold').setBackground('#0b1a33').setFontColor('#d4a537');
    sh.setFrozenRows(1);
    sh.getRange('J:K').setNumberFormat('dd/MM/yyyy HH:mm');
    sh.setColumnWidths(1, CAB_PARTE.length, 150);
    sh.setColumnWidth(13, 300);
  }
  return sh;
}

function pastaParte_() {
  const it = DriveApp.getFoldersByName(PASTA_PARTE);
  return it.hasNext() ? it.next() : DriveApp.createFolder(PASTA_PARTE);
}

function linhasParte_() {
  const sh = abaParte_();
  const n = sh.getLastRow() - 1;
  return { sh, rows: n > 0 ? sh.getRange(2, 1, n, CAB_PARTE.length).getValues() : [] };
}

function parteObj_(r) {
  let dados = {};
  try { dados = JSON.parse(r[P.JSON] || '{}'); } catch (e) {}
  return { chave: String(r[P.CH]), pdf: String(r[P.PDF] || ''),
    salvaEm: r[P.CRIADA] instanceof Date ? r[P.CRIADA].toISOString() : '',
    atualizadaEm: r[P.UPD] instanceof Date ? r[P.UPD].toISOString() : '', dados };
}

function parteGet_(p) {
  const { rows } = linhasParte_();
  const r = rows.find(x => String(x[P.CH]) === String(p.chave || ''));
  return { ok: true, parteApi: true, parte: r ? parteObj_(r) : null };
}

function parteList_(p) {
  const { rows } = linhasParte_();
  const pref = String(p.mes || '');           // AAAA-MM (vazio = últimas 60)
  const res = rows.filter(r => r[P.CH] && (!pref || String(r[P.CH]).indexOf(pref) === 0))
    .map(r => ({ chave: String(r[P.CH]), data: String(r[P.DATA]), turno: String(r[P.TURNO]),
      adjunto: String(r[P.ADJ]), recebeu: String(r[P.REC]), pdf: String(r[P.PDF] || ''),
      atualizadaEm: r[P.UPD] instanceof Date ? r[P.UPD].toISOString() : '' }));
  res.sort((a, b) => a.chave < b.chave ? 1 : -1);
  return { ok: true, parteApi: true, partes: res.slice(0, 60) };
}

function parteSave_(d) {
  const x = d.dados || {};
  const chave = String(d.chave || '');
  if (!/^\d{4}-\d{2}-\d{2}_(24h|12h)$/.test(chave)) throw new Error('Chave da parte inválida.');
  if (!txt_(x.adjunto)) throw new Error('Informe o adjunto.');
  const alt = ['altServico', 'altMaterial', 'troca', 'obs'].some(k => {
    const v = String(x[k] || '').trim().toUpperCase();
    return v && v !== 'S/N' && v !== 'SEM ALTERAÇÃO' && v !== 'SEM ALTERAÇÕES';
  });
  const linha = [chave, txt_(x.dataTexto), txt_(x.turnoTexto), txt_(x.numero), txt_(x.adjunto), txt_(x.idFuncional),
    txt_(x.recebeu), txt_(x.oficial), alt ? 'SIM' : 'NÃO'];
  const json = JSON.stringify(x).slice(0, 45000);
  const { sh, rows } = linhasParte_();
  const i = rows.findIndex(r => String(r[P.CH]) === chave);
  if (i < 0) {
    sh.appendRow(linha.concat([new Date(), new Date(), '', json]));
    log_('PARTE SALVA', chave, x.adjunto);
  } else {
    sh.getRange(i + 2, 1, 1, linha.length).setValues([linha]);
    sh.getRange(i + 2, P.UPD + 1).setValue(new Date());
    sh.getRange(i + 2, P.JSON + 1).setValue(json);
    log_('PARTE ATUALIZADA', chave, x.adjunto);
  }
  return { ok: true, parteApi: true, chave };
}

// Gera o PDF no Drive a partir do HTML do documento enviado pela página.
// As imagens (brasões) são baixadas aqui e embutidas, para sair no PDF.
function partePdf_(d) {
  const chave = String(d.chave || '');
  let html = String(d.html || '');
  if (!html) throw new Error('Documento vazio.');
  html = html.replace(/src="(https:[^"]+)"/g, (m, url) => {
    try {
      const b = UrlFetchApp.fetch(url, { muteHttpExceptions: true }).getBlob();
      return 'src="data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()) + '"';
    } catch (e) { return m; }
  });
  const nome = 'Parte Diaria Adjunto ' + chave.replace('_', ' ') + '.pdf';
  const pasta = pastaParte_();
  const antigos = pasta.getFilesByName(nome);
  while (antigos.hasNext()) antigos.next().setTrashed(true);
  const pdf = pasta.createFile(Utilities.newBlob(html, 'text/html', 'parte.html').getAs('application/pdf').setName(nome));
  const url = pdf.getUrl();
  const { sh, rows } = linhasParte_();
  const i = rows.findIndex(r => String(r[P.CH]) === chave);
  if (i >= 0) sh.getRange(i + 2, P.PDF + 1).setValue(url);
  log_('PARTE PDF', chave, url);
  return { ok: true, parteApi: true, url };
}


/* ============================================================
 *  FOTOS 3x4 DO EFETIVO (foto-3x4.html → Painel de Situação)
 *  Cada militar envia a própria foto; fica uma por Id Funcional
 *  (a nova substitui a anterior). Coluna "Publicar": SIM mostra no
 *  painel; troque para NÃO para tirar uma foto do ar.
 * ============================================================ */
const ABA_FOTOS = 'Fotos 3x4';
const PASTA_FOTOS = 'Fotos 3x4 - 1º BBM';
const CAB_FOTOS = ['Id Funcional', 'Militar', 'Pelotão/Seção', 'Enviada em', 'Foto (Drive)', 'Publicar', 'Arquivo (id)'];

function abaFotos_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(ABA_FOTOS);
  if (!sh) {
    sh = ss.insertSheet(ABA_FOTOS);
    sh.getRange(1, 1, 1, CAB_FOTOS.length).setValues([CAB_FOTOS])
      .setFontWeight('bold').setBackground('#0b1a33').setFontColor('#d4a537');
    sh.setFrozenRows(1);
    sh.getRange('D:D').setNumberFormat('dd/MM/yyyy HH:mm');
    sh.getRange('F2:F').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['SIM', 'NÃO', 'TRANSFERIDO']).build());
    sh.setColumnWidths(1, CAB_FOTOS.length, 160);
  }
  return sh;
}
function pastaFotos_() {
  const it = DriveApp.getFoldersByName(PASTA_FOTOS);
  return it.hasNext() ? it.next() : DriveApp.createFolder(PASTA_FOTOS);
}

function fotoUpload_(d) {
  const id = String(d.id || '').replace(/\D/g, '');
  const nome = txt_(d.nome), pel = txt_(d.pelotao);
  if (!/^\d{6,8}$/.test(id)) throw new Error('Id Funcional inválido.');
  if (!nome) throw new Error('Informe o militar.');
  const b64 = String(d.imagem || '').replace(/^data:image\/\w+;base64,/, '');
  if (b64.length < 2000 || b64.length > 3000000) throw new Error('Foto inválida.');
  const arq = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/^(\d+º\s*)?(sd|cb|sgt|ten|cap|maj|tc|cel|ten cel|subten|st)\s+(pme\s+|bmt\s+|temp\s+)?/i, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '_' + id + '.jpg';
  const pasta = pastaFotos_();
  {   // o doPost já segura o LockService
    const sh = abaFotos_();
    const n = sh.getLastRow() - 1;
    const rows = n > 0 ? sh.getRange(2, 1, n, CAB_FOTOS.length).getValues() : [];
    const i = rows.findIndex(r => String(r[0]) === id);
    if (i >= 0 && rows[i][6]) { try { DriveApp.getFileById(String(rows[i][6])).setTrashed(true); } catch (e) {} }
    const blob = Utilities.newBlob(Utilities.base64Decode(b64), 'image/jpeg', arq);
    const file = pasta.createFile(blob);
    // Foto fica PRIVADA no Drive; o painel recebe a imagem pelo próprio script (foto_dados).
    const linha = [id, nome, pel, new Date(), file.getUrl(), i >= 0 ? (rows[i][5] || 'SIM') : 'SIM', file.getId()];
    if (i >= 0) sh.getRange(i + 2, 1, 1, linha.length).setValues([linha]);
    else sh.appendRow(linha);
    log_('FOTO 3x4', id, nome + ' · ' + pel);
    return { ok: true, fotoApi: true, arquivo: arq };
  }
}

function fotoMapa_() {
  const sh = abaFotos_();
  const n = sh.getLastRow() - 1;
  const fotos = {};
  if (n > 0) sh.getRange(2, 1, n, CAB_FOTOS.length).getValues().forEach(r => {
    if (r[0] && r[6] && !['NÃO', 'TRANSFERIDO'].includes(String(r[5]).toUpperCase())) fotos[String(r[0])] = String(r[6]);
  });
  return { ok: true, fotoApi: true, fotos };
}


/* ======================================================================
   RESUMO DE ESCALA — lê a "Escala Única" do mês (Drive da CIA) e devolve
   os valores de cada aba visível. A página resumo-escala.html interpreta.
   GET ?action=escala_mes&mes=2026-12
   ====================================================================== */
const MESES_ESCALA = ['JANEIRO','FEVEREIRO','MARÇO','ABRIL','MAIO','JUNHO','JULHO','AGOSTO','SETEMBRO','OUTUBRO','NOVEMBRO','DEZEMBRO'];

function escalaMes_(p) {
  const hoje = new Date();
  const mes = /^\d{4}-\d{2}$/.test(p.mes || '') ? p.mes
    : Utilities.formatDate(hoje, 'America/Sao_Paulo', 'yyyy-MM');
  const cache = CacheService.getScriptCache();
  const chave = 'escala_' + mes;
  if (p.fresco !== '1') {
    const c = lerCacheGrande_(cache, chave);
    if (c) return c;
  }
  const ano = mes.slice(0, 4), nomeMes = MESES_ESCALA[Number(mes.slice(5)) - 1];
  const q = "title contains 'ESCALA' and title contains '" + nomeMes + " " + ano + "' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false";
  const it = DriveApp.searchFiles(q);
  let arq = null;
  while (it.hasNext()) {
    const f = it.next();
    const t = f.getName().toUpperCase();
    if (t.indexOf('CÓPIA') === 0 || t.indexOf('COPIA') === 0 || t.indexOf('ÚNICA') < 0 && t.indexOf('UNICA') < 0) continue;
    if (!arq || f.getLastUpdated() > arq.getLastUpdated()) arq = f;
  }
  if (!arq) return { ok: false, erro: 'Escala Única de ' + nomeMes + ' ' + ano + ' não encontrada no Drive.' };
  const ss = SpreadsheetApp.openById(arq.getId());
  const abas = ss.getSheets().filter(sh => !sh.isSheetHidden()).map(sh => {
    const r = sh.getDataRange();
    return { nome: sh.getName(), valores: r.getDisplayValues() };
  });
  const res = { ok: true, mes: mes, titulo: arq.getName(), atualizado: arq.getLastUpdated().toISOString(),
                lidoEm: new Date().toISOString(), abas: abas };
  gravarCacheGrande_(cache, chave, res, 600);
  return res;
}

// CacheService aceita até 100 KB por chave: divide em pedaços.
function gravarCacheGrande_(cache, chave, obj, seg) {
  try {
    const txt = JSON.stringify(obj), n = Math.ceil(txt.length / 90000), m = {};
    for (let i = 0; i < n; i++) m[chave + '_' + i] = txt.substr(i * 90000, 90000);
    m[chave + '_n'] = String(n);
    cache.putAll(m, seg);
  } catch (e) {}
}
function lerCacheGrande_(cache, chave) {
  try {
    const n = Number(cache.get(chave + '_n') || 0); if (!n) return null;
    const ks = []; for (let i = 0; i < n; i++) ks.push(chave + '_' + i);
    const g = cache.getAll(ks); let txt = '';
    for (const k of ks) { if (!g[k]) return null; txt += g[k]; }
    return JSON.parse(txt);
  } catch (e) { return null; }
}


/* ======================================================================
   QUALIFICAÇÕES DO EFETIVO — aba "TOTAL 1º BBM" da planilha Efetivo CiaBM.
   Devolve, por Id Funcional, os cursos marcados (GV, FR², AEM, CSALT…).
   GET ?action=qualif
   ====================================================================== */
const PLANILHA_EFETIVO = '1EKA3PJRVFwwPOyjOg_RNlm6aTQQRBZbaMWXPTmnQmxw';
const ROTULO_CURSO = {
  'GV': 'Guarda-Vidas', 'FR²': 'FR²', 'AEM': 'COV AEM', 'TREIN. COV': 'Trein. COV',
  'OP. 25/26': 'Op. Verão 25/26', 'VEICULAR': 'Resgate Veicular', 'RESGAT': 'Resgate',
  'AERÓDROMO': 'Aeródromo'
};
function qualifEfetivo_(p) {
  const cache = CacheService.getScriptCache();
  if (p.fresco !== '1') { const c = lerCacheGrande_(cache, 'qualif'); if (c) return c; }
  const ss = SpreadsheetApp.openById(PLANILHA_EFETIVO);
  const sh = ss.getSheets().filter(s => /TOTAL/i.test(s.getName()) && /BBM/i.test(s.getName()))[0];
  if (!sh) return { ok: false, erro: 'Aba TOTAL 1º BBM não encontrada.' };
  const v = sh.getDataRange().getDisplayValues();
  let h = -1;
  for (let i = 0; i < Math.min(v.length, 15); i++) if (v[i].some(x => /^ID FUNC/i.test(String(x).trim()))) { h = i; break; }
  if (h < 0) return { ok: false, erro: 'Cabeçalho "ID FUNC" não encontrado.' };
  const cab = v[h].map(x => String(x).trim());
  const col = re => cab.findIndex(x => re.test(x));
  const cId = col(/^ID FUNC/i), cPel = col(/^PELOT/i), cPg = col(/^P\/G/i), cNome = col(/^NOME$/i), cFun = col(/^FUN[CÇ][AÃ]O/i);
  const cCnh = col(/^CNH$/i);
  const cursosDe = [];
  for (let c = cFun + 1; c < cab.length; c++) if (cab[c]) cursosDe.push(c);
  const out = {};
  for (let i = h + 1; i < v.length; i++) {
    const id = String(v[i][cId] || '').replace(/\D/g, '');
    if (id.length !== 7) continue;
    const fun = String(v[i][cFun] || '').trim();
    const cursos = [];
    if (/^COV/i.test(fun)) cursos.push('COV ABT');
    cursosDe.forEach(c => {
      const val = String(v[i][c] || '').trim();
      if (!val || val === '-' || /^N[AÃ]O$/i.test(val)) return;
      const k = cab[c].toUpperCase();
      const rot = ROTULO_CURSO[k] || cab[c];
      if (c === cCnh) { cursos.push('CNH ' + val); return; }
      const igual = val.toUpperCase() === k || /^SIM$/i.test(val);
      cursos.push(igual ? rot : rot + ' (' + val + ')');
    });
    out[id] = { pg: v[i][cPg] || '', nome: String(v[i][cNome] || '').trim(), pelotao: v[i][cPel] || '', funcao: fun, cursos: cursos };
  }
  const res = { ok: true, lidoEm: new Date().toISOString(), qualif: out };
  gravarCacheGrande_(cache, 'qualif', res, 1800);
  return res;
}


/* ======================================================================
   FOTOS PRIVADAS — devolve as fotos pedidas como data URL, para o painel
   mostrar sem o arquivo precisar estar público no Drive.
   GET ?action=foto_dados&ids=1234567,2345678   (até 40 por chamada)
   ====================================================================== */
function fotoDados_(p) {
  const mapa = fotoMapa_().fotos;
  const ids = String(p.ids || '').split(',').map(x => x.replace(/\D/g, '')).filter(x => x.length === 7).slice(0, 40);
  const cache = CacheService.getScriptCache();
  const out = {};
  ids.forEach(id => {
    if (!mapa[id]) return;
    const k = 'fd_' + id + '_' + mapa[id].slice(-6);
    const c = cache.get(k);
    if (c) { out[id] = c; return; }
    try {
      const blob = DriveApp.getFileById(mapa[id]).getBlob();
      const url = 'data:' + (blob.getContentType() || 'image/jpeg') + ';base64,' + Utilities.base64Encode(blob.getBytes());
      out[id] = url;
      if (url.length < 95000) cache.put(k, url, 21600);
    } catch (e) {}
  });
  return { ok: true, fotos: out };
}

/* ======================================================================
   TRANCAR O DRIVE DA CIA — tira o compartilhamento "qualquer pessoa com o
   link" de todos os arquivos e pastas desta conta. Quem foi adicionado por
   e-mail continua com acesso.
   1) Rode listarPublicos()  -> só lista (veja em Execuções / Registros).
   2) Rode trancarDrive()    -> tranca. Se passar de ~5 min ele para e
      agenda a continuação sozinho até terminar.
   ====================================================================== */
function listarPublicos() {
  const q = "(visibility = 'anyoneWithLink' or visibility = 'anyoneCanFind') and 'me' in owners and trashed = false";
  let n = 0;
  [DriveApp.searchFolders(q), DriveApp.searchFiles(q)].forEach(it => {
    while (it.hasNext()) { const f = it.next(); n++; Logger.log(f.getName() + '  ->  ' + f.getUrl()); }
  });
  Logger.log('TOTAL público por link: ' + n);
}

function trancarDrive() {
  const inicio = Date.now();
  const q = "(visibility = 'anyoneWithLink' or visibility = 'anyoneCanFind') and 'me' in owners and trashed = false";
  let n = 0, erros = 0, acabou = true;
  for (const it of [DriveApp.searchFolders(q), DriveApp.searchFiles(q)]) {
    while (it.hasNext()) {
      if (Date.now() - inicio > 300000) { acabou = false; break; }
      const f = it.next();
      try { f.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); n++; }
      catch (e) { erros++; Logger.log('Falhou: ' + f.getName() + ' — ' + e.message); }
    }
    if (!acabou) break;
  }
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'trancarDrive').forEach(t => ScriptApp.deleteTrigger(t));
  if (!acabou) ScriptApp.newTrigger('trancarDrive').timeBased().after(60000).create();
  Logger.log((acabou ? 'CONCLUÍDO. ' : 'Parcial, continua em 1 min. ') + 'Trancados: ' + n + ' · erros: ' + erros);
}


/* ----------------------------------------------------------------------
   trancarDrive2 — para arquivos em DRIVE COMPARTILHADO (onde o DriveApp dá
   "Acesso negado"). Usa a API do Drive: no editor, em "Serviços" (+),
   adicione "Drive API" (identificador Drive, versão v3) antes de rodar.
   Remove só a permissão "qualquer pessoa com o link"; quem foi adicionado
   por e-mail continua. Para itens que herdam o link de uma pasta, remove
   na pasta (e os de dentro deixam de ter acesso por link junto).
   ---------------------------------------------------------------------- */
function trancarDrive2() {
  const inicio = Date.now();
  let token = PropertiesService.getScriptProperties().getProperty('trancar_token') || null;
  let n = 0, herdados = 0, erros = 0, acabou = false;
  do {
    const r = Drive.Files.list({
      q: "visibility = 'anyoneWithLink' or visibility = 'anyoneCanFind'",
      corpora: 'allDrives', includeItemsFromAllDrives: true, supportsAllDrives: true,
      pageSize: 100, pageToken: token, fields: 'nextPageToken, files(id, name)'
    });
    (r.files || []).forEach(f => {
      try {
        const ps = Drive.Permissions.list(f.id, { supportsAllDrives: true, fields: 'permissions(id,type,permissionDetails)' }).permissions || [];
        ps.filter(p => p.type === 'anyone').forEach(p => {
          const herdado = (p.permissionDetails || []).length && p.permissionDetails.every(d => d.inherited);
          if (herdado) { herdados++; return; }
          Drive.Permissions.remove(f.id, p.id, { supportsAllDrives: true });
          n++;
        });
      } catch (e) { erros++; Logger.log('Falhou: ' + f.name + ' — ' + e.message); }
    });
    token = r.nextPageToken || null;
    if (!token) acabou = true;
  } while (token && Date.now() - inicio < 300000);
  const props = PropertiesService.getScriptProperties();
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'trancarDrive2').forEach(t => ScriptApp.deleteTrigger(t));
  if (acabou) props.deleteProperty('trancar_token');
  else { props.setProperty('trancar_token', token); ScriptApp.newTrigger('trancarDrive2').timeBased().after(60000).create(); }
  Logger.log((acabou ? 'CONCLUÍDO. ' : 'Parcial, continua em 1 min. ') + 'Links removidos: ' + n + ' · herdados (somem quando a pasta-mãe for trancada): ' + herdados + ' · erros: ' + erros);
}


/* ======================================================================
   TRANSFERIDOS — quem sai da aba "TOTAL 1º BBM" da planilha do efetivo
   tem a foto movida para "Fotos 3x4 - 1º BBM / TRANSFERIDOS DO 1º BBM" e
   fica marcado como TRANSFERIDO na aba Fotos 3x4 (sai do painel). Se voltar
   para a TOTAL, a foto volta para a pasta principal com Publicar = SIM.
   Rode organizarFotosTransferidos() uma vez e depois agendarTransferidos()
   para rodar sozinho todo dia às 6h.
   ====================================================================== */
const PASTA_TRANSFERIDOS = '1H9xlKdRr6Ki2mKomvLH2rSBJsYDlr46A';
// Apoio de outras OBMs que aparece na escala do 1º BBM: não mexer.
const FOTOS_APOIO = ['3698777', '3736466', '4914562', '4982401'];

function idsEfetivoAtual_() {
  const ss = SpreadsheetApp.openById(PLANILHA_EFETIVO);
  const sh = ss.getSheets().filter(s => /TOTAL/i.test(s.getName()) && /BBM/i.test(s.getName()))[0];
  const v = sh.getDataRange().getDisplayValues();
  let h = -1;
  for (let i = 0; i < Math.min(v.length, 15); i++) if (v[i].some(x => /^ID FUNC/i.test(String(x).trim()))) { h = i; break; }
  const c = v[h].findIndex(x => /^ID FUNC/i.test(String(x).trim()));
  const ids = new Set();
  for (let i = h + 1; i < v.length; i++) { const id = String(v[i][c] || '').replace(/\D/g, ''); if (id.length === 7) ids.add(id); }
  return ids;
}

function organizarFotosTransferidos() {
  const efetivo = idsEfetivoAtual_();
  if (efetivo.size < 100) throw new Error('Aba TOTAL com poucos Ids (' + efetivo.size + '): nada foi movido por segurança.');
  const principal = pastaFotos_(), transf = DriveApp.getFolderById(PASTA_TRANSFERIDOS);
  const sh = abaFotos_(), n = sh.getLastRow() - 1;
  if (n < 1) return;
  sh.getRange('F2:F').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['SIM', 'NÃO', 'TRANSFERIDO']).build());
  const rows = sh.getRange(2, 1, n, CAB_FOTOS.length).getValues();
  let saiu = 0, voltou = 0;
  rows.forEach((r, i) => {
    const id = String(r[0]).replace(/\D/g, ''), arq = String(r[6] || '');
    if (!id || !arq || FOTOS_APOIO.includes(id)) return;
    const pub = String(r[5]).toUpperCase();
    try {
      if (!efetivo.has(id) && pub !== 'TRANSFERIDO') {
        DriveApp.getFileById(arq).moveTo(transf);
        sh.getRange(i + 2, 6).setValue('TRANSFERIDO'); saiu++;
        Logger.log('Transferido: ' + r[1] + ' (' + id + ')');
      } else if (efetivo.has(id) && pub === 'TRANSFERIDO') {
        DriveApp.getFileById(arq).moveTo(principal);
        sh.getRange(i + 2, 6).setValue('SIM'); voltou++;
        Logger.log('Voltou ao efetivo: ' + r[1] + ' (' + id + ')');
      }
    } catch (e) { Logger.log('Falhou ' + r[1] + ': ' + e.message); }
  });
  Logger.log('Concluído. Movidos para TRANSFERIDOS: ' + saiu + ' · voltaram: ' + voltou);
}

function agendarTransferidos() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'organizarFotosTransferidos').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('organizarFotosTransferidos').timeBased().everyDays(1).atHour(6).create();
  Logger.log('Agendado: todo dia às 6h.');
}
