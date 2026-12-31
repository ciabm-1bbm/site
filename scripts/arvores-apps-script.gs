/**
 * PAINEL DE ÁRVORES (arvores.html), 1º BBM. Dados em planilha Google.
 *
 * 1) Crie uma planilha nova no Drive da CIA: "Painel de Árvores 1º BBM"
 * 2) Extensões > Apps Script: apague o que houver e cole este arquivo inteiro
 * 3) Execute a função  setup  uma vez e autorize
 * 4) Implantar > Nova implantação > App da Web
 *      Executar como: Eu     Quem pode acessar: Qualquer pessoa
 * 5) Copie a URL que termina em /exec e coloque em API_URL no arvores.html
 *
 * O PIN de edição fica na aba Config, célula B1. Sem o PIN só se visualiza,
 * e os telefones das equipes não são enviados.
 */
const ABAS = {
  arvores: ['ID', 'Nº', 'Prioridade', 'Situação', 'Endereço', 'Início', 'Previsão', 'Término', 'Dados (JSON)'],
  equipes: ['ID', 'Equipe', 'Batalhão', 'Chefe', 'Telefone', 'Situação', 'Viatura', 'Chegada', 'Dados (JSON)']
};
const J = 8; // coluna do JSON

function setup() {
  const ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone('America/Sao_Paulo');
  Object.keys(ABAS).forEach(n => {
    const sh = ss.getSheetByName(n) || ss.insertSheet(n);
    sh.getRange(1, 1, 1, J + 1).setValues([ABAS[n]]).setFontWeight('bold');
    sh.setFrozenRows(1);
  });
  if (!ss.getSheetByName('Config')) {
    const n = parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 12), 16) % 90000000 + 10000000;
    ss.insertSheet('Config').getRange(1, 1, 1, 2).setValues([['PIN de edição', String(n)]]);
  }
}

function doGet() { return sai_({ ok: true, painel: 'arvores' }); }

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (x) { return sai_({ ok: false, erro: 'Requisição inválida.' }); }
  try {
    const edita = pinOk_(d.pin);
    if (d.action === 'lista') {
      const equipes = le_('equipes');
      if (!edita) equipes.forEach(q => { delete q.telefone; });
      return sai_({ ok: true, edita, arvores: le_('arvores'), equipes });
    }
    if (!edita) return sai_({ ok: false, codigo: 'pin', erro: 'PIN incorreto.' });
    if (d.action === 'confere') return sai_({ ok: true });
    if (d.action === 'grava') return sai_(grava_(d));
    return sai_({ ok: false, erro: 'Ação desconhecida.' });
  } catch (x) { return sai_({ ok: false, erro: String(x.message || x) }); }
}

function sai_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function pinOk_(p) {
  const pin = String(SpreadsheetApp.getActive().getSheetByName('Config').getRange(1, 2).getValue()).trim();
  return pin.length >= 6 && String(p || '').trim() === pin;
}

function linhas_(n) {
  const sh = SpreadsheetApp.getActive().getSheetByName(n), k = sh.getLastRow() - 1;
  return { sh, v: k > 0 ? sh.getRange(2, 1, k, J + 1).getValues() : [] };
}

function le_(n) {
  return linhas_(n).v.filter(r => r[0]).map(r => {
    const o = JSON.parse(r[J]); o.id = String(r[0]); return o;
  });
}

function grava_(d) {
  if (!Object.prototype.hasOwnProperty.call(ABAS, d.col) || !/^[a-z0-9]{6,40}$/.test(String(d.id))) throw new Error('Registro inválido.');
  const trava = LockService.getScriptLock();
  trava.waitLock(20000);
  try {
    const { sh, v } = linhas_(d.col), i = v.findIndex(r => String(r[0]) === d.id);
    if (d.modo === 'exclui') { if (i >= 0) sh.deleteRow(i + 2); return { ok: true }; }
    if (d.modo === 'altera' && i < 0) throw new Error('Registro não encontrado.');
    const o = Object.assign(d.modo === 'altera' ? JSON.parse(v[i][J]) : {}, d.dados);
    delete o.id;
    const js = JSON.stringify(o);
    if (js.length > 40000) throw new Error('Texto longo demais.');
    const h = t => t ? new Date(t) : '';
    const r = d.col === 'arvores'
      ? [d.id, o.numero, 'P' + o.prioridade, t_(o.status), t_(o.endereco), h(o.inicio), h(o.previsao), h(o.termino), js]
      : [d.id, t_(o.nome), t_(o.batalhao), t_(o.chefe), t_(o.telefone), t_(o.status), t_(o.viatura), h(o.chegada), js];
    if (i < 0) sh.appendRow(r); else sh.getRange(i + 2, 1, 1, J + 1).setValues([r]);
    return { ok: true };
  } finally { trava.releaseLock(); }
}

// evita que texto digitado vire fórmula na planilha
function t_(s) { s = String(s == null ? '' : s); return /^[=+\-@]/.test(s) ? "'" + s : s; }
