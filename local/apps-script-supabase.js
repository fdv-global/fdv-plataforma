// ============================================================
//  FDV LEAD SYNC — Google Apps Script
//  Abas da planilha de leads → Supabase (PostgreSQL)
//
//  Substitui a integração anterior com Firebase Firestore.
//  Usa a Supabase REST API via UrlFetchApp.
// ============================================================

var CONFIG = {
  // Coluna onde a flag ✅/❌ é gravada
  FLAG_COLUMN_ISCAS: 'Q',   // coluna 17
  FLAG_COLUMN_RESPONDI: 'V',   // coluna 22 — Respondi.app fora do syncLeads(); só backfillLeads() usa

  // Mapeamento de colunas — ISCAS
  ISCAS_COLUMNS: {
    origem: 1, data: 2, status: 3, nome: 4, telefone: 5,
    email: 6, instagram: 7, desafio: 8, profissao: 9, renda: 10,
  },

  // Mapeamento de colunas — Respondi.app (fora do syncLeads(); mantido pro backfillLeads())
  RESPONDI_COLUMNS: {
    origem: 1, data: 2, status: 3, nome: 4, telefone: 5,
    email: 6, instagram: 7, idade: 8, desafio: 9, profissao: 10,
    jaParticipou: 11, jaEAluna: 12, tempoConhece: 13, renda: 14,
    motivacao: 15, deOnde: 16,
  },

  // Supabase
  // TODO: após aplicar supabase/migrations/003_anon_rls_policies.sql,
  // trocar KEY pelo anon key para reduzir escopo de permissões.
  SUPABASE: {
    url: 'https://yadxcbhginjvoemacdly.supabase.co',
    key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlhZHhjYmhnaW5qdm9lbWFjZGx5Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3Njk2Nzk4MSwiZXhwIjoyMDkyNTQzOTgxfQ.Vp_JSA4ReP40a25L8GS7stNdROAy5YIIw-7HM98z_RY',
    table: 'leads',
  },

  // Mapeamento de colunas — Formação (cabeçalho novo)
  FORMACAO_COLUMNS: {
    origem: 1, data: 2, status: 3, nome: 4, telefone: 5,
    email: 6, instagram: 7, tempoConhece: 8, idade: 9, desafio: 10,
    profissao: 11, jaParticipou: 12, jaEAluna: 13, tempoConhece2: 14, renda: 15,
    motivo: 16, deOnde: 17,
    utmCampaign: 18, utmMedium: 19, utmContent: 20, utmSource: 21,
    origem2: 22,
  },

  // Flag nova: X (24). A antiga (U, 21) agora é a coluna utmSource — ver migrarFlags().
  FLAG_COLUMN_FORMACAO: 'X',          // coluna 24
  FLAG_COLUMN_FORMACAO_ANTIGA: 'U',   // coluna 21 — só leitura, usada por migrarFlags()/diagnosticoAbas()

  // Mapeamento de colunas — Sessão de Mapeamento (cabeçalho novo)
  SESSAO_MAPEAMENTO_COLUMNS: {
    origem: 1, data: 2, nome: 3, status: 4, telefone: 5,
    instagram: 6, email: 7, faixaEtaria: 8, profissao: 9, renda: 10,
    // col 11 = cópia da renda → ignorada de propósito
    desafio: 12, tempoPadrao: 13, jaFezDesenvolvimento: 14,
    comoConheceu: 15, tempoConhece: 16, jaEAluna: 17,
    // col 18 ("Como funciona a Sessão de Mapeamento") é texto informativo → ignorada
    periodoPreferido: 19, decisaoFinanceira: 20,
  },

  // Flag nova: V (22). A antiga (T, 20) agora é a coluna decisaoFinanceira — ver migrarFlags().
  FLAG_COLUMN_SESSAO_MAPEAMENTO: 'V',          // coluna 22
  FLAG_COLUMN_SESSAO_MAPEAMENTO_ANTIGA: 'T',   // coluna 20 — só leitura, usada por migrarFlags()/diagnosticoAbas()

  // Mapeamento de colunas — Sessão Individual (aba nova, SEM coluna Origem)
  // Origem fixa "Sessão Individual" (vem do parâmetro fonte).
  // Da coluna 20 em diante: utm, gclid, fbclid e 3 valores sem cabeçalho
  // (0, código, "Completa") → ignorados.
  SESSAO_INDIVIDUAL_COLUMNS: {
    data: 1, nome: 2, status: 3, telefone: 4, instagram: 5,
    email: 6, faixaEtaria: 7, profissao: 8,
    // ATENÇÃO: nesta aba a pergunta de renda é "salário ou pró-labore dos
    // últimos 3 meses" (nas outras abas é renda mensal). A lógica de gravação
    // é a mesma — vai pro campo renda do lead sem conversão.
    renda: 9,
    decisaoFinanceira: 10, desafio: 11, tempoPadrao: 12, jaFezDesenvolvimento: 13,
    comoConheceu: 14, tempoConhece: 15, jaEAluna: 16,
    // col 17 é texto informativo → ignorada
    periodoPreferido: 18, proximoPasso: 19,
  },

  FLAG_COLUMN_SESSAO_INDIVIDUAL: 'AE',   // coluna 31

  // Mapeamento de colunas — Webnário (sem mudança)
  // Não tem "Já é aluna"; col 16 é "Quantas aulas já assistiu".
  WEBNARIO_COLUMNS: {
    origem: 1, data: 2, nome: 3, status: 4, telefone: 5,
    instagram: 6, email: 7, faixaEtaria: 8, profissao: 9, renda: 10,
    decisaoFinanceira: 11, desafio: 12, tempoPadrao: 13, jaFezDesenvolvimento: 14,
    comoConheceu: 15, aulasAssistidas: 16, periodoPreferido: 18,
    // col 17 ("Como funciona a Sessão de Mapeamento") fora — texto informativo.
  },

  FLAG_COLUMN_WEBNARIO: 'S',   // coluna 19 — confirmado por Muy

  // Mapeamentos ANTIGOS — usados só por repararLeadsRemapeados() pra recalcular
  // o observacoes que o trigger gravou com o cabeçalho velho (e assim saber se
  // ele foi editado no app depois). Não usar pra sync.
  FORMACAO_COLUMNS_ANTIGO: {
    origem: 1, data: 2, status: 3, nome: 4, telefone: 5,
    email: 6, instagram: 7, profissao: 8, renda: 9,
    utmCampaign: 10, utmMedium: 11, utmContent: 12, utmSource: 13,
    desafio: 14, motivo: 15, jaParticipou: 16, jaEAluna: 17,
    tempoConhece: 18, deOnde: 19, origem2: 20,
  },
  SESSAO_MAPEAMENTO_COLUMNS_ANTIGO: {
    origem: 1, data: 2, nome: 3, status: 4, telefone: 5,
    instagram: 6, email: 7, faixaEtaria: 8, profissao: 9, renda: 10,
    decisaoFinanceira: 11, desafio: 12, tempoPadrao: 13, jaFezDesenvolvimento: 14,
    comoConheceu: 15, tempoConhece: 16, jaEAluna: 17, periodoPreferido: 19,
  },

  // Linhas iniciais de cada aba (ignora histórico antigo)
  START_ROW_ISCAS: 2038,
  START_ROW_RESPONDI: 1153,
  START_ROW_FORMACAO: 2,
  START_ROW_SESSAO_MAPEAMENTO: 2,
  START_ROW_WEBNARIO: 2,
  START_ROW_SESSAO_INDIVIDUAL: 2,

  // Data de corte para o backfill de Iscas/Respondi (inclusive)
  BACKFILL_FROM: new Date(2026, 4, 25), // 25 de maio de 2026 — data de corte do reset

  // Datas de corte (por aba) para repararLeadsRemapeadosDry()/Real() — preencher
  // antes de rodar, ex.: '17/11/2026'. Enquanto qualquer uma for null, os dois
  // wrappers recusam rodar.
  REPARO_CORTE_SESSAO_MAPEAMENTO: '17/11/2026',
  REPARO_CORTE_FORMACAO: '26/11/2026',

  // Propriedade do script gravada por migrarFlags(). Enquanto não existir,
  // syncLeads() NÃO processa Formação nem Sessão de Mapeamento (a coluna de
  // flag nova estaria vazia e todas as linhas seriam reenviadas).
  PROP_FLAGS_MIGRADAS: 'FLAGS_MIGRADAS_V22_X24',

  FLAG_OK: '✅',
  FLAG_ERR: '❌',
};

// ─── ENTRADA PRINCIPAL ───────────────────────────────────────────────
/**
 * Função principal — executada pelo trigger de 5 minutos.
 * Varre as abas e envia leads novos ao Supabase.
 * Respondi.app removida. Sessão Individual entra depois do Webnário.
 */
function syncLeads() {
  processSheet('Iscas', CONFIG.ISCAS_COLUMNS, CONFIG.FLAG_COLUMN_ISCAS, 'Iscas', CONFIG.START_ROW_ISCAS);

  if (flagsMigradas()) {
    processSheetFormacao('Formação', CONFIG.FORMACAO_COLUMNS, CONFIG.FLAG_COLUMN_FORMACAO, 'Formação', CONFIG.START_ROW_FORMACAO);
    processSheetQualificacao('Sessão de Mapeamento', CONFIG.SESSAO_MAPEAMENTO_COLUMNS, CONFIG.FLAG_COLUMN_SESSAO_MAPEAMENTO, 'Sessão de Mapeamento', CONFIG.START_ROW_SESSAO_MAPEAMENTO);
  } else {
    Logger.log('⚠️ migrarFlags() ainda não rodou — Formação e Sessão de Mapeamento puladas neste ciclo.');
  }

  processSheetQualificacao('Webnário', CONFIG.WEBNARIO_COLUMNS, CONFIG.FLAG_COLUMN_WEBNARIO, 'Webnário', CONFIG.START_ROW_WEBNARIO);
  processSheetQualificacao('Sessão Individual', CONFIG.SESSAO_INDIVIDUAL_COLUMNS, CONFIG.FLAG_COLUMN_SESSAO_INDIVIDUAL, 'Sessão Individual', CONFIG.START_ROW_SESSAO_INDIVIDUAL);
}

function flagsMigradas() {
  return PropertiesService.getScriptProperties().getProperty(CONFIG.PROP_FLAGS_MIGRADAS) === '1';
}

// ─── PROCESSAR ABA ───────────────────────────────────────────────────
function processSheet(sheetName, cols, flagCol, fonte, startRow) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    Logger.log('Aba "' + sheetName + '" não encontrada — pulando.');
    return;
  }

  var lastRow = sheet.getLastRow();
  if (lastRow < startRow) return;

  var flagColIdx = columnLetterToIndex(flagCol);
  var data = sheet.getRange(startRow, 1, lastRow - startRow + 1, flagColIdx).getValues();

  data.forEach(function (row, i) {
    var rowNumber = i + startRow;
    var flagCell = sheet.getRange(rowNumber, flagColIdx);
    var flag = String(flagCell.getValue()).trim();

    if (flag === CONFIG.FLAG_OK || flag === CONFIG.FLAG_ERR) return;

    var lead = buildLead(row, cols, fonte);
    var success = sendToSupabase(lead);

    flagCell.setValue(success ? CONFIG.FLAG_OK : CONFIG.FLAG_ERR);
    SpreadsheetApp.flush();
  });
}

// ─── MONTAR OBJETO DO LEAD (Iscas / Respondi.app) ───────────────────
function buildLead(row, cols, fonte) {
  function get(colNum) {
    return colNum ? String(row[colNum - 1] || '').trim() : '';
  }

  // Campos extras do formulário — guardados em observacoes como JSON
  // (exibidos na seção Perfil do app via parseObs)
  var extras = {};
  if (cols.desafio && get(cols.desafio)) extras.desafio = get(cols.desafio);
  if (cols.idade && get(cols.idade)) extras.idade = get(cols.idade);
  if (cols.jaParticipou && get(cols.jaParticipou)) extras.jaParticipou = get(cols.jaParticipou);
  if (cols.jaEAluna && get(cols.jaEAluna)) extras.jaEAluna = get(cols.jaEAluna);
  if (cols.tempoConhece && get(cols.tempoConhece)) extras.tempoConhece = get(cols.tempoConhece);
  if (cols.motivacao && get(cols.motivacao)) extras.motivacao = get(cols.motivacao);
  if (cols.deOnde && get(cols.deOnde)) extras.deOnde = get(cols.deOnde);

  return {
    nome: get(cols.nome),
    celular: get(cols.telefone),   // schema Supabase usa "celular"
    email: get(cols.email),
    instagram: get(cols.instagram),
    profissao: get(cols.profissao),
    renda: get(cols.renda),
    origem: get(cols.origem) || fonte,
    status: 'aguardando',
    datachegada: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'),
    observacoes: Object.keys(extras).length > 0 ? JSON.stringify(extras) : null,
    etiquetas: [],
  };
}

// ─── ENVIAR AO SUPABASE ──────────────────────────────────────────────
/**
 * Insere um lead na tabela "leads" via Supabase REST API.
 * Retorna true em caso de sucesso, false em caso de erro.
 */
function sendToSupabase(lead) {
  var url = CONFIG.SUPABASE.url + '/rest/v1/' + CONFIG.SUPABASE.table;

  var options = {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'apikey': CONFIG.SUPABASE.key,
      'Authorization': 'Bearer ' + CONFIG.SUPABASE.key,
      'Prefer': 'return=minimal,resolution=ignore-duplicates',
    },
    payload: JSON.stringify(lead),
    muteHttpExceptions: true,
  };

  try {
    var response = UrlFetchApp.fetch(url, options);
    var code = response.getResponseCode();

    if (code >= 200 && code < 300) {
      Logger.log('✅ Lead enviado: ' + lead.nome + ' (' + lead.origem + ')');
      return true;
    } else if (code === 409) {
      Logger.log('✅ Duplicata ignorada: ' + lead.nome + ' (' + lead.origem + ')');
      return true;
    } else {
      Logger.log('❌ Erro ' + code + ' ao enviar ' + lead.nome + ': ' + response.getContentText());
      return false;
    }
  } catch (e) {
    Logger.log('❌ Exceção ao enviar ' + lead.nome + ': ' + e.message);
    return false;
  }
}

// ─── LIMPEZA DE CÉLULAS (Formação / Sessão de Mapeamento / Sessão Individual / Webnário) ──
/**
 * Lê uma célula como texto limpo:
 *  - ✅ / ❌ numa coluna de dado (resto da flag antiga) → vazio, inclusive
 *    variantes como "✅ ✅" ou "❌" + U+FE0F (ver ehTextoDeFlag)
 *  - valor repetido duas vezes ("25–34 anos 25–34 anos") → uma vez só
 */
function lerCelula(row, colNum) {
  if (!colNum) return '';
  var v = row[colNum - 1];
  if (v === null || v === undefined) return '';
  if (v instanceof Date) {
    return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm:ss');
  }
  var s = String(v).trim();
  if (ehTextoDeFlag(s)) return '';
  var rep = s.match(/^([\s\S]+?)\s+\1$/);
  if (rep) s = rep[1].trim();
  return s;
}

/**
 * true se a célula só contém ✅/❌ (uma ou mais vezes), com espaços e/ou o
 * seletor de variação U+FE0F no meio — ex.: "✅", "✅ ✅", "❌️".
 * Usado só na leitura de colunas de DADO; a checagem da coluna de flag
 * (sync/backfill/migrarFlags) continua exigindo ✅ ou ❌ exatos.
 */
function ehTextoDeFlag(s) {
  var limpo = String(s).replace(/[\s️]/g, '');
  if (limpo === '') return false;
  return limpo.split(CONFIG.FLAG_OK).join('').split(CONFIG.FLAG_ERR).join('') === '';
}

/**
 * Converte a célula Data em Date. Aceita Date nativo ou texto
 * dd/mm/aaaa com vírgula opcional e hora/segundos opcionais:
 * "29/11/2026, 09:39:05", "30/11/2026 05:10", "30/11/2026".
 * Retorna null se não for data válida.
 */
function parseDataCelula(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  var s = String(v === null || v === undefined ? '' : v).trim();
  var m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}),?(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!m) return null;
  var d = +m[1], mo = +m[2], y = +m[3];
  var h = m[4] ? +m[4] : 0, mi = m[5] ? +m[5] : 0, se = m[6] ? +m[6] : 0;
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || se > 59) return null;
  var dt = new Date(y, mo - 1, d, h, mi, se);
  if (dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null; // ex.: 31/02
  return dt;
}

/** Celular só com dígitos, sem DDI 55 e sem zero à esquerda. */
function normalizarCelular(v) {
  var d = String(v === null || v === undefined ? '' : v).replace(/\D/g, '');
  if (d.length >= 12 && d.indexOf('55') === 0) d = d.slice(2);
  d = d.replace(/^0+/, '');
  return d.length >= 8 ? d : '';
}

/**
 * Renda da Formação vem como "faixa  profissão" (2+ espaços entre as partes).
 *  - sem 2 espaços seguidos → renda fica como está
 *  - com 2+ espaços → renda = só o trecho antes deles
 *  - o resto é descartado da renda; restoIgualProfissao indica se ele bate com
 *    a profissão (sem acento, sem diferença de maiúscula). O texto bruto
 *    continua inteiro em observacoes como rendaBruta.
 */
function separarRendaFormacao(bruta, profissao) {
  var m = String(bruta || '').match(/^([\s\S]*?\S)[ \u00A0\t]{2,}([\s\S]*)$/);
  if (!m) return { renda: bruta, resto: '', restoIgualProfissao: false };
  var resto = m[2].trim();
  return {
    renda: m[1].trim(),
    resto: resto,
    restoIgualProfissao: resto !== '' && textoComparavel(resto) === textoComparavel(profissao),
  };
}

/** Sem acento, minúsculo, espaços colapsados — só para comparação. */
function textoComparavel(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Instagram para dedup: minúsculo, sem @, sem espaços. */
function normalizarInstagram(v) {
  return String(v === null || v === undefined ? '' : v).toLowerCase().replace(/@/g, '').replace(/\s+/g, '');
}

/** Se o instagram parece e-mail e o e-mail está vazio, move pro e-mail. */
function ajustarContato(lead) {
  if (!lead.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.instagram || '')) {
    lead.email = lead.instagram;
    lead.instagram = '';
  }
  return lead;
}

// ─── ABA FORMAÇÃO ────────────────────────────────────────────────────
function processSheetFormacao(sheetName, cols, flagCol, fonte, startRow) {
  processSheetCom(buildLeadFormacao, sheetName, cols, flagCol, fonte, startRow);
}

function buildLeadFormacao(row, cols, fonte) {
  function get(colNum) { return lerCelula(row, colNum); }

  var obsLines = [];
  if (get(cols.status))        obsLines.push('statusFormulario: '       + get(cols.status));
  if (get(cols.idade))         obsLines.push('Idade: '                  + get(cols.idade));
  if (get(cols.desafio))       obsLines.push('Desafio: '                + get(cols.desafio));
  if (get(cols.motivo))        obsLines.push('Motivo: '                 + get(cols.motivo));
  if (get(cols.jaParticipou))  obsLines.push('Já participou: '          + get(cols.jaParticipou));
  if (get(cols.jaEAluna))      obsLines.push('Já é aluna: '             + get(cols.jaEAluna));
  if (get(cols.tempoConhece))  obsLines.push('Tempo que conhece: '      + get(cols.tempoConhece));
  if (get(cols.tempoConhece2)) obsLines.push('Tempo que conhece (2): '  + get(cols.tempoConhece2));
  if (get(cols.deOnde))        obsLines.push('De onde conhece: '        + get(cols.deOnde));
  if (get(cols.origem2))       obsLines.push('ORIGEM2: '                + get(cols.origem2));
  // A renda da Formação vem como "faixa  profissão" (2+ espaços entre as
  // partes). O texto bruto fica sempre aqui; o campo renda recebe só a faixa
  // (ver separarRendaFormacao).
  if (get(cols.renda))         obsLines.push('rendaBruta: '             + get(cols.renda));
  var rendaSep = separarRendaFormacao(get(cols.renda), get(cols.profissao));

  // Status "Inválido"/"Não Qualificado" entra normalmente como aguardando;
  // o texto original fica em statusFormulario.
  return ajustarContato({
    nome:         get(cols.nome),
    celular:      get(cols.telefone),
    email:        get(cols.email),
    instagram:    get(cols.instagram),
    profissao:    get(cols.profissao),
    renda:        rendaSep.renda,
    origem:       get(cols.origem) || fonte,
    status:       'aguardando',
    datachegada:  Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'),
    observacoes:  obsLines.length > 0 ? obsLines.join('\n') : null,
    etiquetas:    [],
    utm_campaign: get(cols.utmCampaign) || null,
    utm_medium:   get(cols.utmMedium)   || null,
    utm_content:  get(cols.utmContent)  || null,
    utm_source:   get(cols.utmSource)   || null,
  });
}

// ─── ABAS SESSÃO DE MAPEAMENTO / WEBNÁRIO / SESSÃO INDIVIDUAL ───────
function processSheetQualificacao(sheetName, cols, flagCol, fonte, startRow) {
  processSheetCom(buildLeadQualificacao, sheetName, cols, flagCol, fonte, startRow);
}

/** Varredura do trigger: envia linhas sem ✅/❌ na coluna de flag (datachegada = hoje). */
function processSheetCom(builder, sheetName, cols, flagCol, fonte, startRow) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    Logger.log('Aba "' + sheetName + '" não encontrada — pulando.');
    return;
  }

  var lastRow = sheet.getLastRow();
  if (lastRow < startRow) return;

  var flagColIdx = columnLetterToIndex(flagCol);
  var data = sheet.getRange(startRow, 1, lastRow - startRow + 1, flagColIdx).getValues();

  data.forEach(function (row, i) {
    var rowNumber = i + startRow;
    var flagCell = sheet.getRange(rowNumber, flagColIdx);
    var flag = String(flagCell.getValue()).trim();

    if (flag === CONFIG.FLAG_OK || flag === CONFIG.FLAG_ERR) return;

    var lead = builder(row, cols, fonte);
    var success = sendToSupabase(lead);

    flagCell.setValue(success ? CONFIG.FLAG_OK : CONFIG.FLAG_ERR);
    SpreadsheetApp.flush();
  });
}

function buildLeadQualificacao(row, cols, fonte) {
  function get(colNum) { return lerCelula(row, colNum); }

  // Campos extras — guardados em observacoes como JSON. Só entra a chave se a
  // coluna existir no mapeamento da aba.
  var extras = {};
  // statusFormulario: Sessão de Mapeamento e Sessão Individual (Webnário não muda).
  // Status "Inválido"/"Não Qualificado" entra normalmente como aguardando.
  if (fonte !== 'Webnário' && get(cols.status)) extras.statusFormulario = get(cols.status);
  if (get(cols.faixaEtaria)) extras.faixaEtaria = get(cols.faixaEtaria);
  if (get(cols.decisaoFinanceira)) extras.decisaoFinanceira = get(cols.decisaoFinanceira);
  if (get(cols.desafio)) extras.desafio = get(cols.desafio);
  if (get(cols.tempoPadrao)) extras.tempoPadrao = get(cols.tempoPadrao);
  if (get(cols.jaFezDesenvolvimento)) extras.jaFezDesenvolvimento = get(cols.jaFezDesenvolvimento);
  if (get(cols.comoConheceu)) extras.comoConheceu = get(cols.comoConheceu);
  if (get(cols.tempoConhece)) extras.tempoConhece = get(cols.tempoConhece);
  if (get(cols.aulasAssistidas)) extras.aulasAssistidas = get(cols.aulasAssistidas);
  if (get(cols.jaEAluna)) extras.jaEAluna = get(cols.jaEAluna);
  if (get(cols.periodoPreferido)) extras.periodoPreferido = get(cols.periodoPreferido);
  if (get(cols.proximoPasso)) extras.proximoPasso = get(cols.proximoPasso);

  return ajustarContato({
    nome: get(cols.nome),
    celular: get(cols.telefone),
    email: get(cols.email),
    instagram: get(cols.instagram),
    profissao: get(cols.profissao),
    renda: get(cols.renda),
    origem: get(cols.origem) || fonte,   // Sessão Individual não tem coluna Origem → fonte
    status: 'aguardando',
    datachegada: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'),
    observacoes: Object.keys(extras).length > 0 ? JSON.stringify(extras) : null,
    etiquetas: [],
  });
}

// ─── MIGRAÇÃO DE FLAGS (executar UMA VEZ, antes do trigger voltar a rodar) ──
/**
 * Copia ✅/❌ da coluna de flag antiga para a nova:
 *   Sessão de Mapeamento: T (20) → V (22)
 *   Formação:             U (21) → X (24)
 * Só copia onde a antiga é exatamente ✅ ou ❌ E a célula de destino está
 * vazia. Destino que já tem qualquer valor (inclusive ✅/❌ gravados por outra
 * versão do script) nunca é sobrescrito. Escreve célula a célula — só as
 * células copiadas são tocadas. Loga só contagens. No fim grava a propriedade
 * que libera Formação e Sessão de Mapeamento no syncLeads().
 * Rode migrarFlagsDry() antes para ver as contagens sem gravar nada.
 */
function migrarFlags() { migrarFlagsCore(false); }
function migrarFlagsDry() { migrarFlagsCore(true); }

function migrarFlagsCore(dry) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var abas = [
    { nome: 'Sessão de Mapeamento', antiga: CONFIG.FLAG_COLUMN_SESSAO_MAPEAMENTO_ANTIGA, nova: CONFIG.FLAG_COLUMN_SESSAO_MAPEAMENTO },
    { nome: 'Formação', antiga: CONFIG.FLAG_COLUMN_FORMACAO_ANTIGA, nova: CONFIG.FLAG_COLUMN_FORMACAO },
  ];
  var tudoOk = true;
  Logger.log('=== MIGRAR FLAGS (' + (dry ? 'dry — nada é gravado' : 'real') + ') ===');

  abas.forEach(function (a) {
    var sheet = ss.getSheetByName(a.nome);
    if (!sheet) { Logger.log('Aba "' + a.nome + '" não encontrada — NÃO migrada.'); tudoOk = false; return; }
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) { Logger.log(a.nome + ': sem linhas.'); return; }

    var n = lastRow - 1;
    var novaIdx = columnLetterToIndex(a.nova);
    var velhas = sheet.getRange(2, columnLetterToIndex(a.antiga), n, 1).getValues();
    var novas = sheet.getRange(2, novaIdx, n, 1).getValues();

    var copiar = [];   // { linha, valor }
    var copiaOk = 0, copiaErr = 0, puladaJaTemValor = 0, conflitos = 0, mesmoValor = 0, antigaSemFlag = 0;
    for (var i = 0; i < n; i++) {
      var v = String(velhas[i][0]).trim();
      if (v !== CONFIG.FLAG_OK && v !== CONFIG.FLAG_ERR) { antigaSemFlag++; continue; }
      var destino = String(novas[i][0]).trim();
      if (destino !== '') {
        puladaJaTemValor++;
        if (destino === v) mesmoValor++;
        else if (destino === CONFIG.FLAG_OK || destino === CONFIG.FLAG_ERR) conflitos++;
        continue;
      }
      copiar.push({ linha: i + 2, valor: v });
      if (v === CONFIG.FLAG_OK) copiaOk++; else copiaErr++;
    }

    if (!dry) {
      copiar.forEach(function (c) { sheet.getRange(c.linha, novaIdx).setValue(c.valor); });
    }

    Logger.log(a.nome + ' (' + a.antiga + '→' + a.nova + '): ' + n + ' linhas | '
      + (dry ? 'seriam copiadas' : 'copiadas') + ' ' + copiar.length + ' (✅ ' + copiaOk + ', ❌ ' + copiaErr + ')'
      + ' | puladas por já ter valor no destino ' + puladaJaTemValor
      + ' (mesmo valor ' + mesmoValor + ', conflito ✅↔❌ ' + conflitos + ', outro valor ' + (puladaJaTemValor - mesmoValor - conflitos) + ')'
      + ' | origem sem ✅/❌ ' + antigaSemFlag);
  });

  if (dry) { Logger.log('Dry: nenhuma célula gravada, propriedade não alterada.'); return; }

  SpreadsheetApp.flush();
  if (tudoOk) {
    PropertiesService.getScriptProperties().setProperty(CONFIG.PROP_FLAGS_MIGRADAS, '1');
    Logger.log('Flags migradas — syncLeads() volta a processar Formação e Sessão de Mapeamento.');
  } else {
    Logger.log('Migração incompleta — syncLeads() continua pulando Formação e Sessão de Mapeamento.');
  }
}

// ─── DIAGNÓSTICO (só leitura) ────────────────────────────────────────
/**
 * Por aba: nome, última linha, cabeçalho com número/letra de cada coluna,
 * flag configurada e contagem de ✅/❌/vazio/outro nela (e na flag antiga,
 * quando houver). Não loga nenhum dado de lead.
 */
function diagnosticoAbas() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var abas = [
    { nome: 'Iscas', flag: CONFIG.FLAG_COLUMN_ISCAS, start: CONFIG.START_ROW_ISCAS },
    { nome: 'Formação', flag: CONFIG.FLAG_COLUMN_FORMACAO, antiga: CONFIG.FLAG_COLUMN_FORMACAO_ANTIGA, start: CONFIG.START_ROW_FORMACAO },
    { nome: 'Sessão de Mapeamento', flag: CONFIG.FLAG_COLUMN_SESSAO_MAPEAMENTO, antiga: CONFIG.FLAG_COLUMN_SESSAO_MAPEAMENTO_ANTIGA, start: CONFIG.START_ROW_SESSAO_MAPEAMENTO },
    { nome: 'Webnário', flag: CONFIG.FLAG_COLUMN_WEBNARIO, start: CONFIG.START_ROW_WEBNARIO },
    { nome: 'Sessão Individual', flag: CONFIG.FLAG_COLUMN_SESSAO_INDIVIDUAL, start: CONFIG.START_ROW_SESSAO_INDIVIDUAL },
  ];

  Logger.log('flagsMigradas = ' + flagsMigradas());

  abas.forEach(function (a) {
    var sheet = ss.getSheetByName(a.nome);
    if (!sheet) { Logger.log('── ' + a.nome + ': ABA NÃO ENCONTRADA'); return; }

    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    Logger.log('── ' + a.nome + ' | última linha ' + lastRow + ' | última coluna ' + lastCol
      + ' (' + columnIndexToLetter(lastCol) + ') | flag ' + a.flag + ' (' + columnLetterToIndex(a.flag) + ')'
      + (a.antiga ? ' | flag antiga ' + a.antiga + ' (' + columnLetterToIndex(a.antiga) + ')' : '')
      + ' | linha inicial ' + a.start);

    if (lastCol > 0) {
      var header = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
      var partes = header.map(function (h, i) {
        return (i + 1) + '(' + columnIndexToLetter(i + 1) + ')=' + String(h).replace(/\s+/g, ' ').trim();
      });
      Logger.log('   cabeçalho: ' + partes.join(' | '));
    }

    Logger.log('   flag ' + a.flag + ': ' + contarFlags(sheet, a.flag, a.start, lastRow));
    if (a.antiga) Logger.log('   flag antiga ' + a.antiga + ': ' + contarFlags(sheet, a.antiga, a.start, lastRow));
  });
}

function contarFlags(sheet, letra, startRow, lastRow) {
  if (lastRow < startRow) return 'sem linhas';
  var vals = sheet.getRange(startRow, columnLetterToIndex(letra), lastRow - startRow + 1, 1).getValues();
  var ok = 0, err = 0, vazio = 0, outro = 0;
  vals.forEach(function (r) {
    var v = String(r[0]).trim();
    if (v === CONFIG.FLAG_OK) ok++;
    else if (v === CONFIG.FLAG_ERR) err++;
    else if (v === '') vazio++;
    else outro++;
  });
  return '✅ ' + ok + ' | ❌ ' + err + ' | vazio ' + vazio + ' | outro valor ' + outro;
}

// ─── BACKFILL (preserva a coluna Data) ───────────────────────────────
/**
 * Importação das linhas já acumuladas, preservando a coluna Data original de
 * cada linha (evita datachegada=hoje em massa). Rode o preview da aba antes.
 * Execute manualmente no editor.
 */
function backfillLeadsQualificacao() {
  if (!flagsMigradas()) { Logger.log('Rode migrarFlags() antes — Sessão de Mapeamento usa a flag nova (V).'); return; }
  Logger.log('=== BACKFILL SESSÃO DE MAPEAMENTO / WEBNÁRIO INICIADO ===');
  var existing = fetchExistingContacts();
  Logger.log('Contatos já no Supabase: ' + existing.count);

  backfillSheetCom(buildLeadQualificacao, 'Sessão de Mapeamento', CONFIG.SESSAO_MAPEAMENTO_COLUMNS, CONFIG.FLAG_COLUMN_SESSAO_MAPEAMENTO, 'Sessão de Mapeamento', existing);
  backfillSheetCom(buildLeadQualificacao, 'Webnário', CONFIG.WEBNARIO_COLUMNS, CONFIG.FLAG_COLUMN_WEBNARIO, 'Webnário', existing);

  Logger.log('=== BACKFILL SESSÃO DE MAPEAMENTO / WEBNÁRIO CONCLUÍDO ===');
}

function backfillSessaoIndividual() {
  Logger.log('=== BACKFILL SESSÃO INDIVIDUAL INICIADO ===');
  var existing = fetchExistingContacts();
  Logger.log('Contatos já no Supabase: ' + existing.count);
  backfillSheetCom(buildLeadQualificacao, 'Sessão Individual', CONFIG.SESSAO_INDIVIDUAL_COLUMNS, CONFIG.FLAG_COLUMN_SESSAO_INDIVIDUAL, 'Sessão Individual', existing, false, true);
  Logger.log('=== BACKFILL SESSÃO INDIVIDUAL CONCLUÍDO ===');
}

/**
 * Simulação do backfillSessaoIndividual() — não grava nada. Mesmas contagens
 * dos outros dry, por tipo de flag, mais a contagem à parte de linhas sem
 * celular nem e-mail na aba toda. Sem dado de lead.
 */
function backfillSessaoIndividualDry() {
  Logger.log('=== BACKFILL SESSÃO INDIVIDUAL (dry) INICIADO ===');
  var existing = fetchExistingContacts();
  Logger.log('Contatos já no Supabase: ' + existing.count);
  backfillSheetCom(buildLeadQualificacao, 'Sessão Individual', CONFIG.SESSAO_INDIVIDUAL_COLUMNS, CONFIG.FLAG_COLUMN_SESSAO_INDIVIDUAL, 'Sessão Individual', existing, true, true);
  Logger.log('=== BACKFILL SESSÃO INDIVIDUAL (dry) CONCLUÍDO ===');
}

function backfillFormacao() {
  if (!flagsMigradas()) { Logger.log('Rode migrarFlags() antes — Formação usa a flag nova (X).'); return; }
  Logger.log('=== BACKFILL FORMAÇÃO INICIADO ===');
  var existing = fetchExistingContacts();
  Logger.log('Contatos já no Supabase: ' + existing.count);
  backfillSheetCom(buildLeadFormacao, 'Formação', CONFIG.FORMACAO_COLUMNS, CONFIG.FLAG_COLUMN_FORMACAO, 'Formação', existing);
  Logger.log('=== BACKFILL FORMAÇÃO CONCLUÍDO ===');
}

/**
 * Simulação de backfillLeadsQualificacao() (Sessão de Mapeamento + Webnário)
 * e backfillFormacao() — não grava nada no Supabase nem na planilha.
 * Por aba e por tipo de flag (❌ / vazia / outro valor — todas são processadas
 * pelo backfill de verdade): quantas seriam inseridas, puladas por já existirem
 * no Supabase, sem data e sem contato. Só contagens, sem dado de lead.
 * Antes de migrarFlags() as colunas V (Sessão) e X (Formação) ainda não têm as
 * flags copiadas — os números de "vazia" ficam inflados; o log avisa.
 */
function backfillAbasNovasDry() {
  Logger.log('=== BACKFILL ABAS NOVAS (dry) INICIADO ===');
  if (!flagsMigradas()) {
    Logger.log('⚠️ migrarFlags() ainda não rodou — Sessão de Mapeamento (V) e Formação (X) contam como vazias linhas que ainda vão receber ✅/❌ na migração.');
  }
  var existing = fetchExistingContacts();
  Logger.log('Contatos já no Supabase: ' + existing.count);

  // Mesma ordem e mesmo "existing" compartilhado das execuções reais
  backfillSheetCom(buildLeadQualificacao, 'Sessão de Mapeamento', CONFIG.SESSAO_MAPEAMENTO_COLUMNS, CONFIG.FLAG_COLUMN_SESSAO_MAPEAMENTO, 'Sessão de Mapeamento', existing, true);
  backfillSheetCom(buildLeadQualificacao, 'Webnário', CONFIG.WEBNARIO_COLUMNS, CONFIG.FLAG_COLUMN_WEBNARIO, 'Webnário', existing, true);
  backfillSheetCom(buildLeadFormacao, 'Formação', CONFIG.FORMACAO_COLUMNS, CONFIG.FLAG_COLUMN_FORMACAO, 'Formação', existing, true);

  Logger.log('=== BACKFILL ABAS NOVAS (dry) CONCLUÍDO ===');
}

/**
 * Percorre a aba desde a linha 2 e insere no Supabase os leads ausentes,
 * usando a coluna Data de cada linha como datachegada (nunca a data de hoje).
 *  - linha com ✅ na flag → pula
 *  - linha sem data válida → pula e loga o número da linha
 *  - dedup por celular normalizado ou e-mail (minúsculo) contra o Supabase
 *    e contra as linhas já inseridas nesta execução
 * dry=true: não grava nada; loga só contagens por tipo de flag.
 * permitirSoInstagram=true (só Sessão Individual): linha sem celular e sem
 *   e-mail mas com Instagram é importada; dedup dessas linhas por Instagram
 *   normalizado contra o Supabase e contra a própria execução. Sem nenhum dos
 *   três continua "sem contato".
 */
function backfillSheetCom(builder, sheetName, cols, flagCol, fonte, existing, dry, permitirSoInstagram) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    Logger.log('Aba "' + sheetName + '" não encontrada — pulando.');
    return;
  }

  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return;

  var flagColIdx = columnLetterToIndex(flagCol);
  var inserted = 0, jaFlag = 0, duplicados = 0, semContato = 0, semData = 0, erros = 0;
  // Contagens do modo dry, por tipo de flag
  var dc = {};
  ['❌', 'vazia', 'outro'].forEach(function (k) { dc[k] = { total: 0, inseririam: 0, jaExistem: 0, semData: 0, semContato: 0, soIgInseririam: 0, soIgJaExiste: 0 }; });
  var semContatoAbaToda = 0;   // dry: linhas sem celular nem e-mail, qualquer flag/data
  var semNadaAbaToda = 0;      // dry + permitirSoInstagram: nem celular, nem e-mail, nem Instagram
  var soInstagramInseridos = 0, soInstagramDuplicados = 0;
  if (permitirSoInstagram && !existing.instagramsNorm) existing.instagramsNorm = {};

  var data = sheet.getRange(2, 1, lastRow - 1, flagColIdx).getValues();

  data.forEach(function (row, i) {
    var rowNumber = i + 2;
    if (dry) {
      var l0 = builder(row, cols, fonte);
      if (!normalizarCelular(l0.celular) && !String(l0.email || '').trim()) {
        semContatoAbaToda++;
        if (permitirSoInstagram && !normalizarInstagram(l0.instagram)) semNadaAbaToda++;
      }
    }
    var flag = String(row[flagColIdx - 1]).trim();
    if (flag === CONFIG.FLAG_OK) { jaFlag++; return; }
    var t = dry ? dc[flag === CONFIG.FLAG_ERR ? '❌' : (flag === '' ? 'vazia' : 'outro')] : null;
    if (t) t.total++;

    var rowDate = parseDataCelula(row[cols.data - 1]);
    if (!rowDate) {
      if (t) { t.semData++; return; }
      Logger.log('Linha ' + rowNumber + ' de "' + sheetName + '" sem data válida na coluna Data — pulando.');
      semData++;
      return;
    }

    var lead = builder(row, cols, fonte);
    var cel = normalizarCelular(lead.celular);
    var email = String(lead.email || '').trim().toLowerCase();

    // Só Instagram: linha sem celular e sem e-mail, com Instagram, e a aba permite
    var ig = '';
    if (!cel && !email && permitirSoInstagram) ig = normalizarInstagram(lead.instagram);

    if (!cel && !email && !ig) { if (t) t.semContato++; else semContato++; return; }

    var duplicado = ig
      ? !!existing.instagramsNorm[ig]
      : ((cel && existing.phonesNorm[cel]) || (email && existing.emailsNorm[email]));
    if (duplicado) {
      if (t) { t.jaExistem++; if (ig) t.soIgJaExiste++; return; }
      sheet.getRange(rowNumber, flagColIdx).setValue(CONFIG.FLAG_OK);
      duplicados++;
      if (ig) soInstagramDuplicados++;
      return;
    }

    if (t) {
      // conta como inserida e reserva o contato, igual à execução real
      t.inseririam++;
      if (ig) { t.soIgInseririam++; existing.instagramsNorm[ig] = true; }
      if (cel) existing.phonesNorm[cel] = true;
      if (email) existing.emailsNorm[email] = true;
      return;
    }

    var flagCell = sheet.getRange(rowNumber, flagColIdx);

    lead.datachegada = Utilities.formatDate(rowDate, Session.getScriptTimeZone(), 'yyyy-MM-dd');

    var success = sendToSupabase(lead);
    flagCell.setValue(success ? CONFIG.FLAG_OK : CONFIG.FLAG_ERR);
    SpreadsheetApp.flush();

    if (success) {
      if (cel) existing.phonesNorm[cel] = true;
      if (email) existing.emailsNorm[email] = true;
      if (ig) { existing.instagramsNorm[ig] = true; soInstagramInseridos++; }
      inserted++;
    } else {
      erros++;
    }
  });

  if (dry) {
    Logger.log(sheetName + ' (dry, flag ' + flagCol + '): ' + jaFlag + ' já com ✅ (ignoradas) | '
      + semContatoAbaToda + ' linhas sem celular nem e-mail na aba toda (qualquer flag/data)'
      + (permitirSoInstagram ? ', das quais ' + semNadaAbaToda + ' também sem Instagram' : ''));
    ['❌', 'vazia', 'outro'].forEach(function (k) {
      var x = dc[k];
      Logger.log('   flag ' + k + ': ' + x.total + ' linhas | ' + x.inseririam + ' seriam inseridas | '
        + x.jaExistem + ' puladas por já existirem no Supabase | ' + x.semData + ' sem data | ' + x.semContato + ' sem contato');
    });
    if (permitirSoInstagram) {
      var igIns = 0, igDup = 0;
      ['❌', 'vazia', 'outro'].forEach(function (k) { igIns += dc[k].soIgInseririam; igDup += dc[k].soIgJaExiste; });
      Logger.log('   só Instagram (já incluídas acima): ' + igIns + ' entrariam | ' + igDup + ' puladas por Instagram já existente');
    }
    return;
  }

  Logger.log(sheetName + ': ' + inserted + ' inseridos | ' + duplicados + ' já no Supabase (flag ✅) | '
    + jaFlag + ' já com ✅ | ' + semData + ' sem data válida | ' + semContato + ' sem contato | ' + erros + ' erros'
    + (permitirSoInstagram ? ' | só Instagram: ' + soInstagramInseridos + ' inseridos, ' + soInstagramDuplicados + ' já existentes' : ''));
}

// ─── PREVIEW (não grava nada) ────────────────────────────────────────
/**
 * Loga as últimas N linhas da aba já montadas como lead, em JSON, com a
 * datachegada que o backfill usaria.
 */
function previewUltimas(builder, sheetName, cols, fonte, flagCol, n) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) { Logger.log('Aba "' + sheetName + '" não encontrada.'); return; }

  var lastRow = sheet.getLastRow();
  if (lastRow < 2) { Logger.log('Aba "' + sheetName + '" não tem linhas de dado.'); return; }
  var first = Math.max(2, lastRow - n + 1);
  var flagColIdx = columnLetterToIndex(flagCol);
  var width = Math.max(sheet.getLastColumn(), flagColIdx);
  var data = sheet.getRange(first, 1, lastRow - first + 1, width).getValues();

  data.forEach(function (row, i) {
    var lead = builder(row, cols, fonte);
    var rowDate = parseDataCelula(row[cols.data - 1]);
    lead.datachegada = rowDate
      ? Utilities.formatDate(rowDate, Session.getScriptTimeZone(), 'yyyy-MM-dd')
      : '(SEM DATA VÁLIDA — seria PULADA no backfill)';
    var out = { linha: first + i, flag: String(row[flagColIdx - 1]).trim(), lead: lead };
    if (cols === CONFIG.FORMACAO_COLUMNS) {
      out.rendaBruta = lerCelula(row, cols.renda);
      var sep = separarRendaFormacao(out.rendaBruta, lerCelula(row, cols.profissao));
      out.rendaSeparada = sep.resto === '' ? 'não (sem 2 espaços seguidos)'
        : (sep.restoIgualProfissao ? 'sim — resto igual à profissão, descartado' : 'sim — resto DIFERENTE da profissão, só em rendaBruta');
    }
    Logger.log(JSON.stringify(out, null, 2));
  });
}

function previewSessaoMapeamento() { previewUltimas(buildLeadQualificacao, 'Sessão de Mapeamento', CONFIG.SESSAO_MAPEAMENTO_COLUMNS, 'Sessão de Mapeamento', CONFIG.FLAG_COLUMN_SESSAO_MAPEAMENTO, 3); }
function previewFormacao() { previewUltimas(buildLeadFormacao, 'Formação', CONFIG.FORMACAO_COLUMNS, 'Formação', CONFIG.FLAG_COLUMN_FORMACAO, 3); }
function previewSessaoIndividual() { previewUltimas(buildLeadQualificacao, 'Sessão Individual', CONFIG.SESSAO_INDIVIDUAL_COLUMNS, 'Sessão Individual', CONFIG.FLAG_COLUMN_SESSAO_INDIVIDUAL, 3); }
function previewWebnario() { previewUltimas(buildLeadQualificacao, 'Webnário', CONFIG.WEBNARIO_COLUMNS, 'Webnário', CONFIG.FLAG_COLUMN_WEBNARIO, 3); }

// ─── REPARO DOS LEADS GRAVADOS COM O CABEÇALHO VELHO ────────────────
/**
 * Para as linhas de Sessão de Mapeamento e Formação com Data >= corte da aba,
 * acha o lead no Supabase pelo celular normalizado e atualiza SÓ:
 *   profissao, renda, observacoes
 *   + (Formação) utm_campaign, utm_medium, utm_content, utm_source
 * Nunca mexe em status, datachegada, closer nem etapa.
 * Na Formação a renda passa pela mesma separação do sync (buildLeadFormacao →
 * separarRendaFormacao); o bruto vai em observacoes como rendaBruta.
 * Só entram no PATCH os campos cujo valor muda; lead sem mudança é pulado.
 *
 * Proteções:
 *  - celular com mais de um lead no Supabase → pula (conta como ambíguo)
 *  - observacoes só é sobrescrito se estiver vazio ou idêntico ao que o
 *    trigger gerou com o cabeçalho velho; se foi editado no app, é
 *    preservado (conta em "obs preservada") e os demais campos seguem
 *
 * modo: 'dry' (só loga contagens, por aba e por semana) | 'real' (faz PATCH)
 * corteSessaoMapeamento / corteFormacao: Date, 'dd/mm/aaaa' ou 'aaaa-mm-dd'
 * Pelo editor não dá pra passar argumento: use repararLeadsRemapeadosDry()/Real()
 * com CONFIG.REPARO_CORTE_SESSAO_MAPEAMENTO e CONFIG.REPARO_CORTE_FORMACAO preenchidos.
 */
function repararLeadsRemapeados(modo, corteSessaoMapeamento, corteFormacao) {
  if (modo !== 'dry' && modo !== 'real') throw new Error("modo deve ser 'dry' ou 'real'");
  var corteSM = parseDataCorte(corteSessaoMapeamento);
  var corteF = parseDataCorte(corteFormacao);
  if (!corteSM) throw new Error('corte da Sessão de Mapeamento inválido: ' + corteSessaoMapeamento);
  if (!corteF) throw new Error('corte da Formação inválido: ' + corteFormacao);

  var tz = Session.getScriptTimeZone();
  Logger.log('=== REPARO (' + modo + ') ===');
  var porCelular = fetchLeadsPorCelular();

  var abas = [
    { nome: 'Sessão de Mapeamento', corte: corteSM, cols: CONFIG.SESSAO_MAPEAMENTO_COLUMNS, builder: buildLeadQualificacao,
      obsAntiga: function (row) { return obsAntigaSessaoMapeamento(row, CONFIG.SESSAO_MAPEAMENTO_COLUMNS_ANTIGO); }, utm: false },
    { nome: 'Formação', corte: corteF, cols: CONFIG.FORMACAO_COLUMNS, builder: buildLeadFormacao,
      obsAntiga: function (row) { return obsAntigaFormacao(row, CONFIG.FORMACAO_COLUMNS_ANTIGO); }, utm: true },
  ];

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  abas.forEach(function (a) {
    var sheet = ss.getSheetByName(a.nome);
    if (!sheet) { Logger.log('Aba "' + a.nome + '" não encontrada — pulando.'); return; }
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return;

    var c = { noCorte: 0, semData: 0, semCelular: 0, semMatch: 0, ambiguos: 0, mudariam: 0, semMudanca: 0, obsPreservada: 0, patchOk: 0, patchErro: 0 };
    var porSemana = {};   // 'aaaa-mm-dd' (segunda-feira) → linhas que mudariam
    var data = sheet.getRange(2, 1, lastRow - 1, Math.max(sheet.getLastColumn(), 22)).getValues();

    data.forEach(function (row) {
      var d = parseDataCelula(row[a.cols.data - 1]);
      if (!d) { c.semData++; return; }
      if (d < a.corte) return;
      c.noCorte++;

      var lead = a.builder(row, a.cols, a.nome);
      var cel = normalizarCelular(lead.celular);
      if (!cel) { c.semCelular++; return; }
      var matches = porCelular[cel] || [];
      if (matches.length === 0) { c.semMatch++; return; }
      if (matches.length > 1) { c.ambiguos++; return; }

      var alvo = matches[0];
      var novo = { profissao: lead.profissao, renda: lead.renda };
      if (a.utm) {
        novo.utm_campaign = lead.utm_campaign;
        novo.utm_medium = lead.utm_medium;
        novo.utm_content = lead.utm_content;
        novo.utm_source = lead.utm_source;
      }
      var obsAtual = alvo.observacoes == null ? '' : String(alvo.observacoes);
      if (obsAtual === '' || obsAtual === (a.obsAntiga(row) || '')) {
        novo.observacoes = lead.observacoes;
      } else {
        c.obsPreservada++;
      }

      var patch = {};
      Object.keys(novo).forEach(function (k) {
        if (normVazio(novo[k]) !== normVazio(alvo[k])) patch[k] = novo[k];
      });
      if (Object.keys(patch).length === 0) { c.semMudanca++; return; }

      c.mudariam++;
      var semana = Utilities.formatDate(inicioSemana(d), tz, 'yyyy-MM-dd');
      porSemana[semana] = (porSemana[semana] || 0) + 1;

      if (modo === 'real') {
        if (patchLead(alvo.id, patch)) c.patchOk++; else c.patchErro++;
      }
    });

    Logger.log(a.nome + ' (corte ' + Utilities.formatDate(a.corte, tz, 'dd/MM/yyyy') + '): '
      + c.noCorte + ' linhas no corte | ' + c.mudariam + ' mudariam | ' + c.semMudanca + ' já corretas'
      + ' | obs preservada em ' + c.obsPreservada + ' | ' + c.semMatch + ' sem lead | ' + c.ambiguos + ' celular ambíguo | '
      + c.semCelular + ' sem celular | ' + c.semData + ' linhas sem data válida (aba toda)'
      + (modo === 'real' ? ' | PATCH ok ' + c.patchOk + ', erro ' + c.patchErro : ''));
    Object.keys(porSemana).sort().forEach(function (s) {
      Logger.log('   semana de ' + s + ': ' + porSemana[s] + ' linhas mudariam');
    });
  });

  Logger.log('=== REPARO (' + modo + ') CONCLUÍDO ===');
}

function repararLeadsRemapeadosDry() { repararComConfig('dry'); }
function repararLeadsRemapeadosReal() { repararComConfig('real'); }
function repararComConfig(modo) {
  if (!CONFIG.REPARO_CORTE_SESSAO_MAPEAMENTO || !CONFIG.REPARO_CORTE_FORMACAO) {
    Logger.log('Preencha CONFIG.REPARO_CORTE_SESSAO_MAPEAMENTO e CONFIG.REPARO_CORTE_FORMACAO (ex.: "17/11/2026") antes.');
    return;
  }
  repararLeadsRemapeados(modo, CONFIG.REPARO_CORTE_SESSAO_MAPEAMENTO, CONFIG.REPARO_CORTE_FORMACAO);
}

function normVazio(v) { return v === null || v === undefined ? '' : String(v); }

/** Segunda-feira (00:00) da semana da data. */
function inicioSemana(d) {
  var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

function parseDataCorte(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  var s = String(v || '').trim();
  var iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return new Date(+iso[1], +iso[2] - 1, +iso[3]);
  return parseDataCelula(s);
}

/** observacoes exatamente como o buildLeadQualificacao antigo gerava (cabeçalho velho). */
function obsAntigaSessaoMapeamento(row, cols) {
  function get(colNum) { return colNum ? String(row[colNum - 1] || '').trim() : ''; }
  var extras = {};
  var chaves = ['faixaEtaria', 'decisaoFinanceira', 'desafio', 'tempoPadrao', 'jaFezDesenvolvimento',
    'comoConheceu', 'tempoConhece', 'aulasAssistidas', 'jaEAluna', 'periodoPreferido'];
  chaves.forEach(function (k) { if (cols[k] && get(cols[k])) extras[k] = get(cols[k]); });
  return Object.keys(extras).length > 0 ? JSON.stringify(extras) : null;
}

/** observacoes exatamente como o buildLeadFormacao antigo gerava (cabeçalho velho). */
function obsAntigaFormacao(row, cols) {
  function get(colNum) { return colNum ? String(row[colNum - 1] || '').trim() : ''; }
  var obsLines = [];
  if (get(cols.desafio))      obsLines.push('Desafio: '           + get(cols.desafio));
  if (get(cols.motivo))       obsLines.push('Motivo: '            + get(cols.motivo));
  if (get(cols.jaParticipou)) obsLines.push('Já participou: '     + get(cols.jaParticipou));
  if (get(cols.jaEAluna))     obsLines.push('Já é aluna: '        + get(cols.jaEAluna));
  if (get(cols.tempoConhece)) obsLines.push('Tempo que conhece: ' + get(cols.tempoConhece));
  if (get(cols.deOnde))       obsLines.push('De onde conhece: '   + get(cols.deOnde));
  if (get(cols.origem2))      obsLines.push('ORIGEM2: '           + get(cols.origem2));
  return obsLines.length > 0 ? obsLines.join('\n') : null;
}

/** Mapa celular normalizado → [lead com os campos que o reparo compara] de todos os leads do Supabase. */
function fetchLeadsPorCelular() {
  var mapa = {};
  var offset = 0;
  var batch = 1000;
  while (true) {
    var url = CONFIG.SUPABASE.url + '/rest/v1/' + CONFIG.SUPABASE.table
      + '?select=id,celular,observacoes,profissao,renda,utm_campaign,utm_medium,utm_content,utm_source&order=id.asc&limit=' + batch + '&offset=' + offset;
    var resp = UrlFetchApp.fetch(url, {
      method: 'get',
      headers: { 'apikey': CONFIG.SUPABASE.key, 'Authorization': 'Bearer ' + CONFIG.SUPABASE.key },
      muteHttpExceptions: true,
    });
    if (resp.getResponseCode() !== 200) throw new Error('Falha ao ler leads: HTTP ' + resp.getResponseCode());
    var rows = JSON.parse(resp.getContentText());
    if (!rows || rows.length === 0) break;
    rows.forEach(function (r) {
      var cel = normalizarCelular(r.celular);
      if (!cel) return;
      (mapa[cel] = mapa[cel] || []).push(r);
    });
    if (rows.length < batch) break;
    offset += batch;
  }
  return mapa;
}

function patchLead(id, patch) {
  var url = CONFIG.SUPABASE.url + '/rest/v1/' + CONFIG.SUPABASE.table + '?id=eq.' + encodeURIComponent(id);
  try {
    var resp = UrlFetchApp.fetch(url, {
      method: 'patch',
      contentType: 'application/json',
      headers: {
        'apikey': CONFIG.SUPABASE.key,
        'Authorization': 'Bearer ' + CONFIG.SUPABASE.key,
        'Prefer': 'return=minimal',
      },
      payload: JSON.stringify(patch),
      muteHttpExceptions: true,
    });
    var code = resp.getResponseCode();
    return code >= 200 && code < 300;
  } catch (e) {
    return false;
  }
}

// ─── UTILITÁRIOS ─────────────────────────────────────────────────────
function columnLetterToIndex(letters) {
  var result = 0;
  for (var i = 0; i < letters.length; i++) {
    result = result * 26 + letters.toUpperCase().charCodeAt(i) - 64;
  }
  return result;
}

function columnIndexToLetter(n) {
  var s = '';
  while (n > 0) {
    var m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

// ─── GERENCIAR TRIGGER ───────────────────────────────────────────────
/**
 * Cria o trigger de 5 minutos para syncLeads.
 * Execute esta função UMA VEZ manualmente no editor do Apps Script.
 */
function createTimeTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(function (t) { return t.getHandlerFunction() === 'syncLeads'; })
    .forEach(function (t) { ScriptApp.deleteTrigger(t); });

  ScriptApp.newTrigger('syncLeads')
    .timeBased()
    .everyMinutes(5)
    .create();

  Logger.log('Trigger de 5 minutos criado para syncLeads.');
}

function deleteTimeTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(function (t) { return t.getHandlerFunction() === 'syncLeads'; })
    .forEach(function (t) { ScriptApp.deleteTrigger(t); });

  Logger.log('Triggers de syncLeads removidos.');
}

// ─── TESTE MANUAL ────────────────────────────────────────────────────
/**
 * Executa syncLeads uma vez para testar sem esperar o trigger.
 * Veja logs em: Visualizar → Registros de execução
 */
function testSync() {
  syncLeads();
}

// ─── BACKFILL MANUAL ─────────────────────────────────────────────────
/**
 * Importação histórica: percorre TODAS as linhas (desde a linha 2) das
 * abas Iscas e Respondi.app e insere no Supabase os leads que ainda não
 * estão lá — verificando duplicatas por celular ou e-mail antes de inserir.
 *
 * Execute UMA VEZ manualmente: selecione "backfillLeads" → ▶ Executar
 * Acompanhe o progresso em: Visualizar → Registros de execução
 */
function backfillLeads() {
  Logger.log('=== BACKFILL INICIADO ===');
  var existing = fetchExistingContacts();
  Logger.log('Contatos já no Supabase: ' + existing.count);

  backfillSheet('Iscas', CONFIG.ISCAS_COLUMNS, CONFIG.FLAG_COLUMN_ISCAS, 'Iscas', existing);
  backfillSheet('Respondi.app', CONFIG.RESPONDI_COLUMNS, CONFIG.FLAG_COLUMN_RESPONDI, 'Respondi.app', existing);

  Logger.log('=== BACKFILL CONCLUÍDO ===');
}

/**
 * Simulação do backfillLeads() — não grava nada no Supabase nem na planilha.
 * Por aba (Iscas, Respondi.app), só das linhas com ❌ na flag: quantas seriam
 * inseridas, quantas puladas por já existirem no Supabase e quantas por falta
 * de data. Loga só contagens, sem dado de lead.
 */
function backfillLeadsDry() {
  Logger.log('=== BACKFILL (dry) INICIADO ===');
  var existing = fetchExistingContacts();
  Logger.log('Contatos já no Supabase: ' + existing.count);

  backfillSheet('Iscas', CONFIG.ISCAS_COLUMNS, CONFIG.FLAG_COLUMN_ISCAS, 'Iscas', existing, true);
  backfillSheet('Respondi.app', CONFIG.RESPONDI_COLUMNS, CONFIG.FLAG_COLUMN_RESPONDI, 'Respondi.app', existing, true);

  Logger.log('=== BACKFILL (dry) CONCLUÍDO ===');
}

/**
 * Busca todos os celulares e e-mails já presentes na tabela do Supabase.
 * Usa paginação para suportar mais de 1 000 registros.
 * phones/emails: valor cru (não usados pelos backfills atuais; mantidos por compatibilidade).
 * phonesNorm/emailsNorm: celular normalizado e e-mail minúsculo + trim (todos os backfills).
 * instagramsNorm: Instagram normalizado (só Sessão Individual, linhas só com Instagram).
 */
function fetchExistingContacts() {
  var phones = {};
  var emails = {};
  var phonesNorm = {};
  var emailsNorm = {};
  var instagramsNorm = {};
  var count = 0;
  var offset = 0;
  var batch = 1000;

  while (true) {
    var url = CONFIG.SUPABASE.url + '/rest/v1/' + CONFIG.SUPABASE.table
      + '?select=celular,email,instagram&order=id.asc&limit=' + batch + '&offset=' + offset;

    var resp = UrlFetchApp.fetch(url, {
      method: 'get',
      headers: {
        'apikey': CONFIG.SUPABASE.key,
        'Authorization': 'Bearer ' + CONFIG.SUPABASE.key,
        'Range-Unit': 'items',
      },
      muteHttpExceptions: true,
    });

    var rows = JSON.parse(resp.getContentText());
    if (!rows || rows.length === 0) break;

    rows.forEach(function (r) {
      if (r.celular) {
        phones[String(r.celular).trim()] = true;
        var n = normalizarCelular(r.celular);
        if (n) phonesNorm[n] = true;
      }
      if (r.email) {
        emails[String(r.email).trim()] = true;
        emailsNorm[String(r.email).trim().toLowerCase()] = true;
      }
      var ig = normalizarInstagram(r.instagram);
      if (ig) instagramsNorm[ig] = true;
      count++;
    });

    if (rows.length < batch) break;
    offset += batch;
  }

  return { phones: phones, emails: emails, phonesNorm: phonesNorm, emailsNorm: emailsNorm, instagramsNorm: instagramsNorm, count: count };
}

/**
 * Percorre uma aba desde a linha 2 e insere os leads ausentes no Supabase.
 * Linhas já marcadas com ✅ são ignoradas. Linhas com ❌ são retentadas.
 * Duplicidade: celular normalizado (normalizarCelular) ou e-mail em
 * minúsculas + trim, contra o Supabase e contra o que já entrou nesta execução.
 * dry=true: não grava nada; loga só contagens das linhas com ❌.
 */
function backfillSheet(sheetName, cols, flagCol, fonte, existing, dry) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    Logger.log('Aba "' + sheetName + '" não encontrada — pulando.');
    return;
  }

  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return;

  var flagColIdx = columnLetterToIndex(flagCol);
  var inserted = 0;
  var skipped = 0;
  // Contagens do modo dry (só linhas com ❌)
  var d = { erro: 0, inseririam: 0, jaExistem: 0, semData: 0, antesDoCorte: 0, semContato: 0 };

  var data = sheet.getRange(2, 1, lastRow - 1, flagColIdx).getValues();

  data.forEach(function (row, i) {
    var rowNumber = i + 2;
    var flag = String(row[flagColIdx - 1]).trim();

    if (flag === CONFIG.FLAG_OK) { skipped++; return; }
    if (dry && flag !== CONFIG.FLAG_ERR) return;   // dry conta só as linhas ❌
    if (dry) d.erro++;

    // Filtra por data de corte
    var rowDate = row[cols.data - 1];
    if (!(rowDate instanceof Date) || isNaN(rowDate.getTime())) { skipped++; if (dry) d.semData++; return; }
    if (rowDate < CONFIG.BACKFILL_FROM) { skipped++; if (dry) d.antesDoCorte++; return; }

    var celular = normalizarCelular(row[cols.telefone - 1]);
    var email = String(row[cols.email - 1] || '').trim().toLowerCase();

    if (!celular && !email) { skipped++; if (dry) d.semContato++; return; }

    if ((celular && existing.phonesNorm[celular]) || (email && existing.emailsNorm[email])) {
      skipped++;
      if (dry) { d.jaExistem++; return; }
      sheet.getRange(rowNumber, flagColIdx).setValue(CONFIG.FLAG_OK);
      return;
    }

    if (dry) {
      // conta como inserida e reserva o contato, igual à execução real
      d.inseririam++;
      if (celular) existing.phonesNorm[celular] = true;
      if (email) existing.emailsNorm[email] = true;
      return;
    }

    var flagCell = sheet.getRange(rowNumber, flagColIdx);

    var lead = buildLead(row, cols, fonte);

    // Preserva a data original da planilha quando disponível
    var rawDate = row[cols.data - 1];
    if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
      lead.datachegada = Utilities.formatDate(rawDate, Session.getScriptTimeZone(), 'yyyy-MM-dd');
    }

    var success = sendToSupabase(lead);
    flagCell.setValue(success ? CONFIG.FLAG_OK : CONFIG.FLAG_ERR);
    SpreadsheetApp.flush();

    if (success) {
      if (celular) existing.phonesNorm[celular] = true;
      if (email) existing.emailsNorm[email] = true;
      inserted++;
    }
  });

  if (dry) {
    Logger.log(sheetName + ' (dry, só linhas ❌): ' + d.erro + ' com ❌ | ' + d.inseririam + ' seriam inseridas | '
      + d.jaExistem + ' puladas por já existirem no Supabase | ' + d.semData + ' puladas por falta de data | '
      + d.antesDoCorte + ' antes do corte de ' + Utilities.formatDate(CONFIG.BACKFILL_FROM, Session.getScriptTimeZone(), 'dd/MM/yyyy')
      + ' | ' + d.semContato + ' sem celular/e-mail');
    return;
  }

  Logger.log(sheetName + ': ' + inserted + ' inseridos, ' + skipped + ' ignorados.');
}

// ─── TESTE DE CONEXÃO ────────────────────────────────────────────────
/**
 * Verifica se a conexão com o Supabase está funcionando.
 * Executa no editor: selecione "testConnection" → ▶ Executar
 */
function testConnection() {
  var url = CONFIG.SUPABASE.url + '/rest/v1/' + CONFIG.SUPABASE.table + '?limit=1';
  var options = {
    method: 'get',
    headers: {
      'apikey': CONFIG.SUPABASE.key,
      'Authorization': 'Bearer ' + CONFIG.SUPABASE.key,
    },
    muteHttpExceptions: true,
  };

  var response = UrlFetchApp.fetch(url, options);
  var code = response.getResponseCode();
  Logger.log('Status: ' + code);
  Logger.log('Body: ' + response.getContentText().slice(0, 500));

  if (code === 200) {
    Logger.log('✅ Conexão com Supabase OK');
  } else {
    Logger.log('❌ Falha na conexão — verifique a key e o projeto');
  }
}

// ============================================================
//  COMO USAR — INSTRUÇÕES PARA O GOOGLE APPS SCRIPT
// ============================================================
//
//  1. ABRIR O EDITOR
//     Na planilha Google Sheets: Extensões → Apps Script
//
//  2. COLAR O CÓDIGO
//     Substitua o conteúdo de "Código.gs" pelo conteúdo deste
//     arquivo. Salve (Ctrl+S).
//
//  3. TESTAR A CONEXÃO (antes de ativar o trigger)
//     Selecione "testConnection" → ▶ Executar → autorize o
//     acesso à internet (UrlFetchApp). Deve ver "✅ Conexão OK".
//
//  4. ATIVAR O TRIGGER
//     Selecione "createTimeTrigger" → ▶ Executar
//     Confirme em "Acionadores" que aparece "A cada 5 minutos".
//
//  5. TESTAR O SYNC
//     Selecione "testSync" → ▶ Executar.
//     Veja logs em "Visualizar → Registros de execução".
//
//  6. LÓGICA DE FLAGS
//     - TODOS os leads são enviados, independente do status na planilha
//     - Flags: Iscas Q · Formação X · Sessão de Mapeamento V ·
//       Webnário S · Sessão Individual AE
//     - Em caso de erro: recebe ❌ (apague a flag para tentar novamente)
//
//  7. BACKFILL HISTÓRICO (Iscas / Respondi.app)
//     Selecione "backfillLeads" → ▶ Executar.
//
//  8. PAUSAR A SYNC
//     Execute "deleteTimeTrigger" para remover o trigger.
//
//  9. CABEÇALHO NOVO — FORMAÇÃO / SESSÃO DE MAPEAMENTO / SESSÃO INDIVIDUAL
//     Ordem sugerida:
//       9.1. "deleteTimeTrigger" (evita o trigger rodar no meio do processo)
//       9.2. "diagnosticoAbas" — confere cabeçalhos e contagem de flags
//       9.3. "migrarFlagsDry" — confere contagens (copiadas / puladas /
//            conflitos); depois "migrarFlags" — copia ✅/❌ de T→V (Sessão)
//            e U→X (Formação) só onde o destino está vazio, e libera as
//            duas abas no syncLeads()
//       9.4. "previewSessaoMapeamento" / "previewFormacao" /
//            "previewSessaoIndividual" — confere as 3 últimas linhas
//       9.5. "backfillAbasNovasDry" (contagens, não grava); depois
//            "backfillSessaoIndividualDry"; depois
//            "backfillFormacao" / "backfillSessaoIndividual" — linhas sem ✅
//            entram com a data da coluna Data
//       9.6. Preencher CONFIG.REPARO_CORTE_SESSAO_MAPEAMENTO e
//            CONFIG.REPARO_CORTE_FORMACAO → "repararLeadsRemapeadosDry";
//            conferidas as contagens → "repararLeadsRemapeadosReal"
//       9.7. "createTimeTrigger"
//     Sessão Individual está no syncLeads() (depois do Webnário) — rodar
//     o backfill dela (9.5) antes do 9.7.
//
// ============================================================
