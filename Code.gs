/**
 * Conector entre o app de controle de atendimentos e esta planilha.
 * Cria e gerencia automaticamente as abas "Atendimentos", "Pacientes",
 * "Evolucoes", "Exercicios" e "Rotinas".
 */

var SHEET_ATEND = 'Atendimentos';
var SHEET_PAC = 'Pacientes';
var SHEET_EVO = 'Evolucoes';
var SHEET_AGEND = 'Agendamentos';
var SHEET_CONFIG = 'Configuracao';

var ATEND_HEADERS = ['ID', 'Paciente', 'Data', 'Hora', 'Valor', 'Status', 'DataPagamento', 'Latitude', 'Longitude', 'CriadoEm'];
var PAC_HEADERS = [
  'ID', 'Nome', 'Telefone', 'ValorPadrao', 'FormaPagamento', 'CriadoEm',
  'Endereco', 'Bairro', 'Cidade', 'DataNascimento', 'Contato02',
  'Documento', 'TCLE', 'Contrato', 'FrequenciaSemanal',
  'DiagClinico', 'DiagFuncional', 'Objetivos', 'Arquivado', 'Foto', 'NomeFantasia', 'OldNome',
  'ReajusteData', 'ReajusteValor', 'ValorAnterior', 'ValorAnteriorAte',
  'ResponsavelPagamento', 'ResponsavelCpf', 'BirthdayEventId'
];
var EVO_HEADERS = ['ID', 'PacienteID', 'PacienteNome', 'Data', 'Hora', 'PA', 'FC', 'EstadoClinico', 'Condutas', 'CriadoEm', 'SPO2', 'Observacoes'];
var AGEND_HEADERS = [
  'ID', 'PacienteID', 'PacienteNome', 'Data', 'Hora', 'DuracaoMin',
  'Valor', 'Status', 'Observacao', 'CalendarEventId', 'CalendarId', 'AtendimentoId', 'CriadoEm'
];
var CONFIG_HEADERS = ['Chave', 'Valor', 'AtualizadoEm'];

function ensureHeaders_(sheet, expectedHeaders) {
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(expectedHeaders);
    sheet.setFrozenRows(1);
    return;
  }
  var maxCols = sheet.getMaxColumns();
  if (maxCols < expectedHeaders.length) {
    sheet.insertColumnsAfter(maxCols, expectedHeaders.length - maxCols);
  }
  var currentHeaders = sheet.getRange(1, 1, 1, expectedHeaders.length).getValues()[0];
  var matches = expectedHeaders.every(function(h, i) { return currentHeaders[i] === h; });
  if (!matches) {
    sheet.getRange(1, 1, 1, expectedHeaders.length).setValues([expectedHeaders]);
  }
}

var _currentSS_ = null;
var _activeResolvedUserId_ = '';
var _activeResolvedHasPin_ = false;
var _activeResolvedPlan_ = 'free';
var _activeResolvedPlanUntil_ = '';
var FREE_PLAN_MAX_ACTIVE_PATIENTS = 10;
var FISIOFLOW_PLAY_PACKAGE_NAME = 'io.github.matheusdochapeu_hub.fisioflow';
var FISIOFLOW_PLAY_SKU_MONTHLY = 'fisioflow_pro_mensal';
var FISIOFLOW_PLAY_SKU_ANNUAL = 'fisioflow_pro_anual';
var FISIOFLOW_PLAY_SCOPES = 'https://www.googleapis.com/auth/androidpublisher';
var SHEET_USUARIOS = '_Usuarios';
var USUARIOS_HEADERS = [
  'UsuarioId', 'Email', 'Nome', 'Documento', 'SpreadsheetId', 'SpreadsheetUrl',
  'CriadoEm', 'UltimoAcesso', 'PinHash', 'Plano', 'PlanoAte',
  'DriveStorageMode', 'UserDriveSheetId', 'LegacySheetId', 'MigrationStatus',
  'PlaySku', 'PlayUntil', 'PlayTokenHash', 'PlayVerifiedAt'
];
var SHEET_METRICAS = '_Metricas';
var METRICAS_DAILY_HEADERS = ['Data', 'AcessosApp', 'AcessosCadastrados', 'NovosCadastros', 'ExclusoesLGPD'];
var _lastCreatedNewTenant_ = false;
var _lastMetricsRefreshMs_ = 0;

function normalizeUserPlan_(rawPlan, rawPlanUntil) {
  var p = String(rawPlan || 'free').trim().toLowerCase();
  var untilStr = '';
  if (rawPlanUntil) {
    if (Object.prototype.toString.call(rawPlanUntil) === '[object Date]' && !isNaN(rawPlanUntil.getTime())) {
      untilStr = rawPlanUntil.toISOString().slice(0, 10);
    } else {
      untilStr = String(rawPlanUntil).trim();
    }
  }
  if (p !== 'pro') {
    return { plan: 'free', planUntil: '' };
  }
  if (untilStr) {
    var expMs = Date.parse(untilStr.length === 10 ? (untilStr + 'T23:59:59Z') : untilStr);
    if (!isNaN(expMs) && expMs < Date.now()) {
      return { plan: 'free', planUntil: untilStr };
    }
  }
  return { plan: 'pro', planUntil: untilStr };
}

/** Lê os metadados da assinatura Google Play gravados em _Usuarios (colunas 16-19). */
function getUserPlayInfoFromRow_(row) {
  row = row || [];
  var sku = String(row[15] || '').trim();
  var untilRaw = row[16] || '';
  var untilStr = '';
  if (untilRaw) {
    if (Object.prototype.toString.call(untilRaw) === '[object Date]' && !isNaN(untilRaw.getTime())) {
      untilStr = untilRaw.toISOString();
    } else {
      untilStr = String(untilRaw).trim();
    }
  }
  var active = false;
  if (sku && untilStr) {
    var parsed = normalizeUserPlan_('pro', untilStr);
    active = parsed.plan === 'pro';
  }
  return {
    sku: sku,
    until: untilStr,
    tokenHash: String(row[17] || '').trim(),
    verifiedAt: row[18] || '',
    active: active,
    expired: !!(sku && !active)
  };
}

/** Plano efetivo = plano-base (Pioneiro/promo) OU assinatura Google Play ativa. */
function getEffectiveUserPlanFromRow_(row) {
  row = row || [];
  var base = normalizeUserPlan_(row[9], row[10]);
  var play = getUserPlayInfoFromRow_(row);
  var out;
  if (base.plan === 'pro') {
    out = { plan: 'pro', planUntil: base.planUntil, source: 'account' };
  } else if (play.active) {
    out = { plan: 'pro', planUntil: play.until, source: 'play' };
  } else {
    out = { plan: 'free', planUntil: base.planUntil || '', source: 'free' };
  }
  out.playSku = play.active ? play.sku : '';
  out.playUntil = play.active ? play.until : '';
  out.playVerifiedAt = play.verifiedAt || '';
  out.playExpired = !!play.expired;
  return out;
}

function getMasterTimeZone_(ss) {
  try {
    if (ss && typeof ss.getSpreadsheetTimeZone === 'function') {
      return ss.getSpreadsheetTimeZone() || 'America/Sao_Paulo';
    }
  } catch (e) {}
  return 'America/Sao_Paulo';
}

function formatYmdInTz_(dateObj, tz) {
  if (!dateObj || isNaN(dateObj.getTime())) return '';
  try {
    if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.formatDate === 'function') {
      return Utilities.formatDate(dateObj, tz || 'America/Sao_Paulo', 'yyyy-MM-dd');
    }
  } catch (e) {}
  return dateObj.toISOString().slice(0, 10);
}

function normalizeMetricYmd_(val, tz) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]') {
    return formatYmdInTz_(val, tz);
  }
  var s = String(val || '').trim();
  var m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function parseAccessTimestampMs_(val) {
  if (!val) return 0;
  if (Object.prototype.toString.call(val) === '[object Date]') {
    var t = val.getTime();
    return isNaN(t) ? 0 : t;
  }
  var s = String(val || '').trim();
  if (!s) return 0;
  var parsed = Date.parse(s);
  return isNaN(parsed) ? 0 : parsed;
}

/**
 * Atualiza a aba privada _Metricas na planilha matriz com contadores agregados e anonimizados (LGPD Art. 12).
 * Nenhum dado pessoal (nome, e-mail, documento, IP ou UID) é gravado em _Metricas.
 */
function updateMasterMetrics_(masterSs, delta) {
  if (!masterSs) return null;
  var tz = getMasterTimeZone_(masterSs);
  var now = new Date();
  var nowMs = now.getTime();
  var todayStr = formatYmdInTz_(now, tz);
  var nowIso = now.toISOString();

  var totalCadastrados = 0;
  var ativosHoje = 0;
  var ativos7d = 0;
  var ativos30d = 0;

  var uSheet = masterSs.getSheetByName(SHEET_USUARIOS);
  if (uSheet && uSheet.getLastRow() > 1) {
    var uRows = uSheet.getDataRange().getValues();
    for (var i = 1; i < uRows.length; i++) {
      var uidCell = String(uRows[i][0] || '').trim();
      var emailCell = String(uRows[i][1] || '').trim();
      if (!uidCell && !emailCell) continue;
      totalCadastrados++;
      var lastMs = parseAccessTimestampMs_(uRows[i][7]);
      if (lastMs > 0) {
        var diffMs = nowMs - lastMs;
        if (diffMs <= 86400000 || normalizeMetricYmd_(uRows[i][7], tz) === todayStr) {
          ativosHoje++;
        }
        if (diffMs <= 7 * 86400000) {
          ativos7d++;
        }
        if (diffMs <= 30 * 86400000) {
          ativos30d++;
        }
      }
    }
  }

  var mSheet = masterSs.getSheetByName(SHEET_METRICAS);
  var isNewMetricsSheet = false;
  if (!mSheet) {
    mSheet = masterSs.insertSheet(SHEET_METRICAS);
    isNewMetricsSheet = true;
  }

  var existingVals = mSheet.getLastRow() > 0 ? mSheet.getDataRange().getValues() : [];
  var prevTotalAcessos = (existingVals[6] && Number(existingVals[6][1])) || 0;
  var prevTotalNovos = (existingVals[7] && Number(existingVals[7][1])) || 0;
  var prevTotalExclusoes = (existingVals[8] && Number(existingVals[8][1])) || 0;

  var dAcessosApp = (delta && Number(delta.acessosApp)) || 0;
  var dAcessosCad = (delta && Number(delta.acessosCadastrados)) || 0;
  var dNovos = (delta && Number(delta.novosCadastros)) || 0;
  var dExclusoes = (delta && Number(delta.exclusoesLgpd)) || 0;

  if (isNewMetricsSheet && prevTotalNovos === 0 && totalCadastrados > 0) {
    prevTotalNovos = totalCadastrados;
  }

  var nextTotalAcessos = prevTotalAcessos + dAcessosApp;
  var nextTotalNovos = prevTotalNovos + dNovos;
  var nextTotalExclusoes = prevTotalExclusoes + dExclusoes;

  // Localiza ou prepara a linha diária agregada (linhas 12+ em 1-based / índice >= 11 em 0-based)
  var todayRowIdx1Based = -1;
  var todayRowVals = [todayStr, 0, 0, 0, 0];
  for (var r = 11; r < existingVals.length; r++) {
    if (normalizeMetricYmd_(existingVals[r][0], tz) === todayStr) {
      todayRowIdx1Based = r + 1;
      todayRowVals = [
        todayStr,
        Number(existingVals[r][1]) || 0,
        Number(existingVals[r][2]) || 0,
        Number(existingVals[r][3]) || 0,
        Number(existingVals[r][4]) || 0
      ];
      break;
    }
  }

  todayRowVals[1] += dAcessosApp;
  todayRowVals[2] += dAcessosCad;
  todayRowVals[3] += dNovos;
  todayRowVals[4] += dExclusoes;

  var summaryBlock = [
    ['📊 PAINEL DE MÉTRICAS (ANONIMIZADO / LGPD)', 'Valor', 'Descrição / Critério', 'AtualizadoEm', ''],
    ['Total de Usuários Cadastrados', totalCadastrados, 'Contas ativas registradas em _Usuarios', nowIso, ''],
    ['Usuários Ativos Hoje (24h)', ativosHoje, 'Contas cadastradas com acesso nas últimas 24 horas', nowIso, ''],
    ['Usuários Ativos (Últimos 7 dias)', ativos7d, 'Contas cadastradas ativas nos últimos 7 dias (WAU)', nowIso, ''],
    ['Usuários Ativos (Últimos 30 dias)', ativos30d, 'Contas cadastradas ativas nos últimos 30 dias (MAU)', nowIso, ''],
    ['Acessos ao App Hoje (Anônimo)', todayRowVals[1], 'Aberturas únicas diárias no dia atual (sem PII)', nowIso, ''],
    ['Total de Acessos Acumulados (App)', nextTotalAcessos, 'Total histórico de acessos diários registrados', nowIso, ''],
    ['Novos Cadastros (Acumulado)', nextTotalNovos, 'Total de novas contas criadas via app', nowIso, ''],
    ['Contas Excluídas (LGPD)', nextTotalExclusoes, 'Exclusões definitivas solicitadas pelo usuário', nowIso, ''],
    ['', '', '', '', ''],
    METRICAS_DAILY_HEADERS.slice()
  ];

  mSheet.getRange(1, 1, summaryBlock.length, 5).setValues(summaryBlock);
  if (isNewMetricsSheet || existingVals.length < 11) {
    try {
      mSheet.setFrozenRows(11);
      mSheet.getRange(1, 1, 1, 5).setFontWeight('bold');
      mSheet.getRange(11, 1, 1, 5).setFontWeight('bold');
    } catch (eFmtMet) {}
  }

  if (todayRowIdx1Based > 0) {
    mSheet.getRange(todayRowIdx1Based, 1, 1, 5).setValues([todayRowVals]);
  } else {
    var appendTargetRow = Math.max(12, existingVals.length + 1);
    mSheet.getRange(appendTargetRow, 1, 1, 5).setValues([todayRowVals]);
  }

  try { SpreadsheetApp.flush(); } catch (eFlushMet) {}
  _lastMetricsRefreshMs_ = nowMs;
  return {
    totalCadastrados: totalCadastrados,
    ativosHoje: ativosHoje,
    ativos7d: ativos7d,
    ativos30d: ativos30d,
    acessosHoje: todayRowVals[1],
    totalAcessos: nextTotalAcessos
  };
}

function maybeRefreshMasterMetricsThrottled_(masterSs) {
  try {
    if (!masterSs) masterSs = SpreadsheetApp.getActiveSpreadsheet();
    if (!masterSs) return;
    var mSheet = masterSs.getSheetByName(SHEET_METRICAS);
    if (!mSheet) {
      updateMasterMetrics_(masterSs, null);
      return;
    }
    var shouldRefresh = (Date.now() - _lastMetricsRefreshMs_) >= 300000;
    try {
      if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
        var c = CacheService.getScriptCache();
        if (c) {
          var cached = c.get('metrics_refreshed_v1');
          shouldRefresh = !cached;
          if (shouldRefresh) c.put('metrics_refreshed_v1', '1', 300);
        }
      }
    } catch (eCache) {}
    if (shouldRefresh) {
      updateMasterMetrics_(masterSs, null);
    }
  } catch (eMet) {}
}

function atualizarMetricasMatriz() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var stats = updateMasterMetrics_(ss, null);
  try {
    SpreadsheetApp.getUi().alert(
      '📊 Aba "_Metricas" atualizada com sucesso!\n\n' +
      '• Cadastrados: ' + stats.totalCadastrados + '\n' +
      '• Ativos hoje (24h): ' + stats.ativosHoje + '\n' +
      '• Ativos 7 dias: ' + stats.ativos7d + '\n' +
      '• Ativos 30 dias: ' + stats.ativos30d + '\n' +
      '• Acessos hoje (anônimos): ' + stats.acessosHoje
    );
  } catch (eUi) {}
  return stats;
}

function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('📊 Métricas & Admin')
      .addItem('🔄 Atualizar Aba _Metricas Agora', 'atualizarMetricasMatriz')
      .addItem('⭐ Marcar Usuários Existentes como Premium (Pioneiros)', 'marcarUsuariosExistentesComoPro')
      .addItem('📁 Organizar Planilhas na Pasta Oficial', 'organizarELimparPlanilhasFisioFlow')
      .addToUi();
  } catch (e) {}
}

/**
 * Marca todas as contas já cadastradas na aba "_Usuarios" como Premium (Pioneiros),
 * preservando o plano "pro" vitalício e marcando planilhas legadas como pendentes de migração
 * para o Google Drive pessoal de cada profissional.
 */
function marcarUsuariosExistentesComoPro() {
  var masterSs = SpreadsheetApp.getActiveSpreadsheet();
  if (!masterSs) return { updated: 0 };
  var uSheet = masterSs.getSheetByName(SHEET_USUARIOS);
  if (!uSheet || uSheet.getLastRow() <= 1) return { updated: 0 };
  ensureHeaders_(uSheet, USUARIOS_HEADERS);
  var rows = uSheet.getDataRange().getValues();
  var updated = 0;
  for (var i = 1; i < rows.length; i++) {
    var uid = String(rows[i][0] || '').trim();
    var em = String(rows[i][1] || '').trim();
    if (!uid && !em) continue;
    var curPlan = String(rows[i][9] || '').trim().toLowerCase();
    var curSheetId = String(rows[i][4] || '').trim();
    var curUserDriveId = String(rows[i][12] || '').trim();
    var curLegacyId = String(rows[i][13] || '').trim();
    var curMig = String(rows[i][14] || '').trim();
    var changed = false;
    if (curPlan !== 'pro') {
      uSheet.getRange(i + 1, 10).setValue('pro');
      changed = true;
    }
    if (curSheetId && !curUserDriveId && curMig !== 'migrated') {
      if (!curLegacyId) uSheet.getRange(i + 1, 14).setValue(curSheetId);
      if (!curMig) uSheet.getRange(i + 1, 15).setValue('pending');
      if (!String(rows[i][11] || '').trim()) uSheet.getRange(i + 1, 12).setValue('legacy_master');
      changed = true;
    }
    if (changed) updated++;
  }
  try { SpreadsheetApp.flush(); } catch (eF) {}
  try {
    SpreadsheetApp.getUi().alert('⭐ Pronto! ' + updated + ' usuário(s) existente(s) marcados como Premium (Pioneiros).');
  } catch (eUi) {}
  return { updated: updated };
}

function getOrCreateMasterUsersSheet_() {
  var masterSs = null;
  try { masterSs = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) {}
  if (!masterSs) return null;
  var uSheet = masterSs.getSheetByName(SHEET_USUARIOS);
  if (!uSheet) {
    uSheet = masterSs.insertSheet(SHEET_USUARIOS);
    uSheet.appendRow(USUARIOS_HEADERS);
    uSheet.setFrozenRows(1);
  } else {
    ensureHeaders_(uSheet, USUARIOS_HEADERS);
  }
  return uSheet;
}

function findMasterUserRow_(uSheet, usuarioId, email, allowEmailLookup) {
  if (!uSheet) return null;
  var data = uSheet.getDataRange().getValues();
  var normUid = String(usuarioId || '').trim().toLowerCase();
  var normEmail = String(email || '').trim().toLowerCase();
  if (normUid) {
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][0] || '').trim().toLowerCase() === normUid) {
        return { rowIdx: i + 1, row: data[i], matchedByExactUid: true };
      }
    }
  }
  if (allowEmailLookup && normEmail) {
    for (var j = 1; j < data.length; j++) {
      if (String(data[j][1] || '').trim().toLowerCase() === normEmail) {
        return { rowIdx: j + 1, row: data[j], matchedByExactUid: false };
      }
    }
  }
  return null;
}

/**
 * Autentica um token opaco usuarioId para ações que não abrem a planilha do tenant
 * (ex.: rotas no Google Maps). Retorna null se a conta não existir.
 */
function getAuthorizedPlanUser_(usuarioId) {
  var targetUid = String(usuarioId || '').trim().toLowerCase();
  if (!targetUid) return null;
  var masterSs = null;
  try { masterSs = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) {}
  if (!masterSs) return null;
  var uSheet = masterSs.getSheetByName(SHEET_USUARIOS);
  if (!uSheet) return null;
  var rec = findMasterUserRow_(uSheet, targetUid, '', false);
  if (!rec) return null;
  var planInfo = getEffectiveUserPlanFromRow_(rec.row);
  return {
    usuarioId: String(rec.row[0] || '').trim(),
    plan: planInfo.plan,
    planUntil: planInfo.planUntil,
    planSource: planInfo.source
  };
}

function sanitizeSpreadsheetCell_(val) {
  if (typeof val !== 'string') return val;
  // Permite telefone internacional puro (ex.: +5516999990000) sem operadores de fórmula
  if (/^\+[0-9]{7,18}$/.test(val.trim())) return val;
  if (/^[\t\r\n ]*[=+\-@]/.test(val)) {
    return "'" + val;
  }
  return val;
}

function sanitizeRowCells_(arr) {
  return arr.map(function(v) { return sanitizeSpreadsheetCell_(v); });
}

function stripProto_(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
  var clean = {};
  var keys = Object.keys(obj);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    clean[k] = obj[k];
  }
  return clean;
}

function applySafeBodyItem_(body) {
  if (!body || !body.item || typeof body.item !== 'object' || Array.isArray(body.item)) return;
  var cleanItem = stripProto_(body.item);
  var keys = Object.keys(cleanItem);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (k === 'action' || k === 'usuarioId') continue;
    body[k] = cleanItem[k];
  }
}

function clampStr_(val, maxLen) {
  if (val === undefined || val === null) return '';
  var s = String(val);
  if (maxLen && s.length > maxLen) return s.substring(0, maxLen);
  return s;
}

function isValidEmail_(email) {
  var s = String(email || '').trim();
  return s.length > 0 && s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

function escapeHtml_(str) {
  return String(str === undefined || str === null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseValidAmount_(val) {
  if (val === undefined || val === null || val === '') return { ok: true, provided: false, value: '' };
  var num = (typeof val === 'number') ? val : Number(String(val).replace(',', '.').trim());
  if (!isFinite(num) || num < 0 || num > 10000000) {
    return { ok: false, provided: true, value: 0 };
  }
  return { ok: true, provided: true, value: num };
}

var VALID_ENTRY_STATUSES_ = {
  'Pendente': true,
  'Pago': true,
  'Recebido': true,
  'Cancelado': true
};

function isValidEntryStatus_(status) {
  return !!VALID_ENTRY_STATUSES_[String(status || '').trim()];
}

var _localRateCounterFallback_ = {};

function makeRateLimitKey_(prefix, scope) {
  var cleanScope = String(scope || '').trim().toLowerCase();
  if (!cleanScope) return prefix;
  try {
    if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.computeDigest === 'function') {
      var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, prefix + ':' + cleanScope, Utilities.Charset.UTF_8);
      var hex = '';
      for (var i = 0; i < digest.length; i++) {
        var b = digest[i] < 0 ? digest[i] + 256 : digest[i];
        var h = b.toString(16);
        hex += (h.length === 1 ? '0' : '') + h;
      }
      return prefix + '_' + hex.substring(0, 24);
    }
  } catch (e) {}
  return prefix + '_' + cleanScope.replace(/[^a-z0-9_@.-]/g, '_').substring(0, 32);
}

function checkAndIncrementRateLimit_(keyPrefix, scope, limit, ttlSeconds) {
  var key = makeRateLimitKey_(keyPrefix, scope);
  var ttl = ttlSeconds || 3600;
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      var c = CacheService.getScriptCache();
      if (c) {
        var raw = c.get(key);
        var cur = raw ? (parseInt(raw, 10) || 0) : 0;
        if (cur >= limit) return false;
        c.put(key, String(cur + 1), ttl);
        return true;
      }
    }
  } catch (e) {}
  var now = Date.now();
  var rec = _localRateCounterFallback_[key];
  if (!rec || rec.expires <= now) {
    rec = { count: 0, expires: now + (ttl * 1000) };
  }
  if (rec.count >= limit) return false;
  rec.count++;
  _localRateCounterFallback_[key] = rec;
  return true;
}

function generateSecureUsuarioId_() {
  try {
    if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.getUuid === 'function') {
      return 'usr_' + Utilities.getUuid().replace(/-/g, '');
    }
  } catch (eUuid) {}
  return 'usr_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 10);
}

var PIN_MAX_ATTEMPTS = 5;
var PIN_LOCKOUT_SECONDS = 900; // 15 minutos
var _localPinAttemptFallback_ = {};

function getPinAttemptCacheKey_(scopeKey) {
  var clean = String(scopeKey || '').trim().toLowerCase();
  if (!clean) return '';
  try {
    if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.computeDigest === 'function') {
      var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'pin_lock:' + clean, Utilities.Charset.UTF_8);
      var hex = '';
      for (var i = 0; i < digest.length; i++) {
        var b = digest[i] < 0 ? digest[i] + 256 : digest[i];
        var h = b.toString(16);
        hex += (h.length === 1 ? '0' : '') + h;
      }
      return 'pin_fail_' + hex.substring(0, 32);
    }
  } catch (e) {}
  return 'pin_fail_' + clean.replace(/[^a-z0-9_@.-]/g, '_').substring(0, 48);
}

function readPinFailCount_(cacheKey) {
  if (!cacheKey) return 0;
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      var c = CacheService.getScriptCache();
      if (c) {
        var raw = c.get(cacheKey);
        return raw ? (parseInt(raw, 10) || 0) : 0;
      }
    }
  } catch (e) {}
  var rec = _localPinAttemptFallback_[cacheKey];
  if (rec && rec.expires > Date.now()) return rec.count || 0;
  return 0;
}

function writePinFailCount_(cacheKey, count) {
  if (!cacheKey) return;
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      var c = CacheService.getScriptCache();
      if (c) {
        if (count <= 0) c.remove(cacheKey);
        else c.put(cacheKey, String(count), PIN_LOCKOUT_SECONDS);
        return;
      }
    }
  } catch (e) {}
  if (count <= 0) {
    delete _localPinAttemptFallback_[cacheKey];
  } else {
    _localPinAttemptFallback_[cacheKey] = { count: count, expires: Date.now() + PIN_LOCKOUT_SECONDS * 1000 };
  }
}

function assertPinNotLocked_(scopeKey) {
  var key = getPinAttemptCacheKey_(scopeKey);
  if (!key) return;
  if (readPinFailCount_(key) >= PIN_MAX_ATTEMPTS) {
    try { console.warn('ARGOS_PIN_LOCKED ' + key); } catch (eLogPin) {}
    throw new Error('PIN_LOCKED:Muitas tentativas incorretas de PIN. Por segurança, aguarde 15 minutos antes de tentar novamente.');
  }
}

function recordPinFailure_(scopeKey) {
  var key = getPinAttemptCacheKey_(scopeKey);
  if (!key) return 0;
  var next = readPinFailCount_(key) + 1;
  writePinFailCount_(key, next);
  try { console.warn('ARGOS_PIN_FAIL ' + key + ' count=' + next); } catch (eLogPin) {}
  return next;
}

function resetPinFailures_(scopeKey) {
  var key = getPinAttemptCacheKey_(scopeKey);
  if (!key) return;
  writePinFailCount_(key, 0);
}

var ACCESS_PIN_LENGTH = 6;
var PIN_RESET_TTL_SECONDS = 900; // 15 minutos
var PIN_RESET_MAX_ATTEMPTS = 5;
var PIN_RESET_COOLDOWN_MS = 60000; // 60 segundos entre envios para o mesmo e-mail
var _localPinResetFallback_ = {};

function normalizeAccessPin_(pin) {
  return String(pin === undefined || pin === null ? '' : pin).replace(/\s+/g, '');
}

function isValidAccessPin_(pin) {
  return /^\d{6}$/.test(normalizeAccessPin_(pin));
}

function getPinResetCacheKey_(email) {
  var clean = String(email || '').trim().toLowerCase();
  if (!clean) return '';
  try {
    if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.computeDigest === 'function') {
      var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'pin_reset:' + clean, Utilities.Charset.UTF_8);
      var hex = '';
      for (var i = 0; i < digest.length; i++) {
        var b = digest[i] < 0 ? digest[i] + 256 : digest[i];
        var h = b.toString(16);
        hex += (h.length === 1 ? '0' : '') + h;
      }
      return 'pin_rst_' + hex.substring(0, 32);
    }
  } catch (e) {}
  return 'pin_rst_' + clean.replace(/[^a-z0-9_@.-]/g, '_').substring(0, 48);
}

function readPinResetRecord_(email) {
  var key = getPinResetCacheKey_(email);
  if (!key) return null;
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      var c = CacheService.getScriptCache();
      if (c) {
        var raw = c.get(key);
        return raw ? JSON.parse(raw) : null;
      }
    }
  } catch (e) {}
  var rec = _localPinResetFallback_[key];
  if (rec && rec.expiresAt > Date.now()) return rec;
  if (rec) delete _localPinResetFallback_[key];
  return null;
}

function writePinResetRecord_(email, rec) {
  var key = getPinResetCacheKey_(email);
  if (!key) return;
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      var c = CacheService.getScriptCache();
      if (c) {
        if (!rec) c.remove(key);
        else c.put(key, JSON.stringify(rec), PIN_RESET_TTL_SECONDS);
        return;
      }
    }
  } catch (e) {}
  if (!rec) {
    delete _localPinResetFallback_[key];
  } else {
    _localPinResetFallback_[key] = rec;
  }
}

function clearPinResetRecord_(email) {
  writePinResetRecord_(email, null);
}

function generateRecoveryCode_() {
  try {
    if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.computeDigest === 'function') {
      var seed = (typeof Utilities.getUuid === 'function' ? Utilities.getUuid() : '') + ':' + Date.now() + ':' + Math.random();
      var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed, Utilities.Charset.UTF_8);
      var num = (((digest[0] & 0x7f) << 24) | ((digest[1] & 0xff) << 16) | ((digest[2] & 0xff) << 8) | (digest[3] & 0xff)) >>> 0;
      var code6 = String(num % 1000000);
      while (code6.length < 6) code6 = '0' + code6;
      return code6;
    }
  } catch (e) {}
  var rnd = Math.floor(100000 + Math.random() * 900000);
  return String(rnd);
}

function findUserRowByEmail_(uSheet, email) {
  if (!uSheet || !email) return null;
  var target = String(email).trim().toLowerCase();
  var data = uSheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    var rowEmail = String(data[i][1] || '').trim().toLowerCase();
    if (rowEmail && rowEmail === target) {
      return {
        rowIdx: i + 1,
        uid: String(data[i][0] || '').trim(),
        email: rowEmail,
        nome: String(data[i][2] || '').trim(),
        documento: String(data[i][3] || '').trim(),
        spreadsheetId: String(data[i][4] || '').trim(),
        spreadsheetUrl: String(data[i][5] || '').trim(),
        pinHash: String(data[i][8] || '').trim()
      };
    }
  }
  return null;
}

function _digestHex_(bytes) {
  var hex = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i];
    if (b < 0) b += 256;
    var h = b.toString(16);
    hex += (h.length === 1 ? '0' : '') + h;
  }
  return hex;
}

function _safeEqualHex_(a, b) {
  a = String(a || '').toLowerCase();
  b = String(b || '').toLowerCase();
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function getPinKdfIterations_() {
  var padrao = 12000;
  try {
    var props = PropertiesService.getScriptProperties();
    var valor = parseInt((props && props.getProperty('FISIOFLOW_PIN_KDF_ITERATIONS')) || '', 10);
    if (isFinite(valor) && valor >= 1000 && valor <= 200000) return valor;
  } catch (e) {}
  return padrao;
}

// Compatibilidade com hashes antigos (SHA-256 simples). Nunca usar para novos PINs.
function hashLegacyAccessPin_(pin, salt) {
  var cleanPin = normalizeAccessPin_(pin);
  if (!cleanPin) return '';
  var input = 'ff_pin_v1:' + String(salt || '').trim().toLowerCase() + ':' + cleanPin;
  return _digestHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, input, Utilities.Charset.UTF_8));
}

function _pbkdf2Sha256Hex_(password, salt, iterations) {
  // PBKDF2-HMAC-SHA256, bloco 1 (saída de 32 bytes). HMAC nativo do Apps Script.
  var pass = String(password);
  var u = Utilities.computeHmacSha256Signature(String(salt) + '\x00\x00\x00\x01', pass);
  var t = [];
  for (var i = 0; i < u.length; i++) t[i] = u[i];
  for (var j = 1; j < iterations; j++) {
    u = Utilities.computeHmacSha256Signature(u, pass);
    for (var k = 0; k < u.length; k++) t[k] = t[k] ^ u[k];
  }
  return _digestHex_(t);
}

function generateRandomSaltHex_() {
  try {
    if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.computeDigest === 'function') {
      var seed = (typeof Utilities.getUuid === 'function' ? Utilities.getUuid() : '') + ':' + Date.now() + ':' + Math.random();
      var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed, Utilities.Charset.UTF_8);
      return _digestHex_(digest).substring(0, 32);
    }
  } catch (e) {}
  return (Math.random().toString(16).slice(2) + Math.random().toString(16).slice(2) + '0000000000000000').substring(0, 32);
}

function hashAccessPin_(pin, salt, customRandomSalt) {
  var cleanPin = normalizeAccessPin_(pin);
  if (!cleanPin) return '';
  var iterations = getPinKdfIterations_();
  var randomSalt = String(customRandomSalt || generateRandomSaltHex_()).toLowerCase().replace(/[^0-9a-f]/g, '').substring(0, 64);
  if (randomSalt.length < 16) randomSalt = generateRandomSaltHex_();
  var saltMaterial = 'ff_pin_v3:' + String(salt || '').trim().toLowerCase() + ':' + randomSalt;
  return 'pbkdf2_sha256$' + iterations + '$' + randomSalt + '$' + _pbkdf2Sha256Hex_(cleanPin, saltMaterial, iterations);
}

function verifyAccessPin_(pin, salt, storedHash) {
  var stored = String(storedHash || '').trim();
  var cleanPin = normalizeAccessPin_(pin);
  if (!stored || !cleanPin) return false;
  var mSalted = stored.match(/^pbkdf2_sha256\$(\d+)\$([0-9a-f]{16,64})\$([0-9a-f]{64})$/i);
  if (mSalted) {
    var iter3 = parseInt(mSalted[1], 10);
    if (!isFinite(iter3) || iter3 < 1000 || iter3 > 200000) return false;
    var saltMat3 = 'ff_pin_v3:' + String(salt || '').trim().toLowerCase() + ':' + mSalted[2].toLowerCase();
    return _safeEqualHex_(_pbkdf2Sha256Hex_(cleanPin, saltMat3, iter3), mSalted[3]);
  }
  var m = stored.match(/^pbkdf2_sha256\$(\d+)\$([0-9a-f]{64})$/i);
  if (m) {
    var iterations = parseInt(m[1], 10);
    if (!isFinite(iterations) || iterations < 1000 || iterations > 200000) return false;
    var saltMaterial = 'ff_pin_v2:' + String(salt || '').trim().toLowerCase();
    return _safeEqualHex_(_pbkdf2Sha256Hex_(cleanPin, saltMaterial, iterations), m[2]);
  }
  // Contas antigas: hash SHA-256 de 64 hex. Migra para PBKDF2 no próximo uso.
  if (/^[0-9a-f]{64}$/i.test(stored)) {
    return _safeEqualHex_(hashLegacyAccessPin_(pin, salt), stored);
  }
  return false;
}

function hashRecoveryCode_(code, salt) {
  var input = 'ff_pin_v1:' + String(salt || '').trim().toLowerCase() + ':' + String(code || '').trim();
  return _digestHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, input, Utilities.Charset.UTF_8));
}

function sha256Hex_(value) {
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(value || ''), Utilities.Charset.UTF_8);
  var hex = '';
  for (var i = 0; i < digest.length; i++) {
    var b = digest[i] < 0 ? digest[i] + 256 : digest[i];
    var h = b.toString(16);
    hex += (h.length === 1 ? '0' : '') + h;
  }
  return hex;
}

function getPlayServiceAccount_() {
  try {
    var raw = String(PropertiesService.getScriptProperties().getProperty('FISIOFLOW_PLAY_SERVICE_ACCOUNT_JSON') || '').trim();
    if (!raw) return null;
    var sa = JSON.parse(raw);
    if (!sa || !sa.client_email || !sa.private_key) return null;
    return sa;
  } catch (e) {
    return null;
  }
}

function getGoogleServiceAccountAccessToken_(sa, scope) {
  if (!sa || !sa.client_email || !sa.private_key) throw new Error('Service account inválida.');
  var cache = null;
  var cacheKey = 'sa_tok_' + sha256Hex_(sa.client_email + '|' + scope + '|' + String(sa.private_key_id || '')).substring(0, 32);
  try {
    cache = CacheService.getScriptCache();
    if (cache) {
      var cached = cache.get(cacheKey);
      if (cached) return String(cached);
    }
  } catch (eCache) {}

  var tokenUri = String(sa.token_uri || 'https://oauth2.googleapis.com/token');
  var now = Math.floor(Date.now() / 1000);
  var header = { alg: 'RS256', typ: 'JWT' };
  var claim = { iss: sa.client_email, scope: scope, aud: tokenUri, iat: now, exp: now + 3600 };
  var b64 = function(obj) {
    return Utilities.base64EncodeWebSafe(JSON.stringify(obj)).replace(/=+$/, '');
  };
  var unsigned = b64(header) + '.' + b64(claim);
  if (typeof Utilities.computeRsaSha256Signature !== 'function') {
    throw new Error('Assinatura RSA indisponível no Apps Script.');
  }
  var privateKey = String(sa.private_key).replace(/\\n/g, '\n');
  var signatureBytes = Utilities.computeRsaSha256Signature(unsigned, privateKey);
  var assertion = unsigned + '.' + Utilities.base64EncodeWebSafe(signatureBytes).replace(/=+$/, '');

  var res = UrlFetchApp.fetch(tokenUri, {
    method: 'post',
    contentType: 'application/x-www-form-urlencoded',
    payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: assertion },
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  if (code < 200 || code >= 300) throw new Error('Falha ao autenticar service account (HTTP ' + code + ').');
  var json = {};
  try { json = JSON.parse(res.getContentText() || '{}'); } catch (eJson) {}
  if (!json.access_token) throw new Error('Token de acesso não retornado.');
  if (cache) {
    try { cache.put(cacheKey, String(json.access_token), 3000); } catch (ePut) {}
  }
  return String(json.access_token);
}

/** Interpreta a resposta de purchases.subscriptions.get sem chamar rede (testável). */
function evaluatePlaySubscriptionResponse_(resp, nowMs) {
  if (!resp || typeof resp !== 'object') {
    return { ok: false, active: false, acknowledged: false, error: 'Resposta inválida da Google Play.' };
  }
  var now = Number(nowMs || Date.now());
  var expiry = Number(resp.expiryTimeMillis || 0);
  var state = String(resp.subscriptionState || '').trim();
  var paymentState = resp.paymentState;
  var active = expiry > now;
  if (state === 'SUBSCRIPTION_STATE_EXPIRED' ||
      state === 'SUBSCRIPTION_STATE_PENDING' ||
      state === 'SUBSCRIPTION_STATE_ON_HOLD' ||
      state === 'SUBSCRIPTION_STATE_PAUSED') {
    active = false;
  }
  if (!state && paymentState !== undefined && Number(paymentState) === 0) active = false;
  return {
    ok: true,
    active: active,
    expiryTimeMillis: expiry,
    until: expiry > 0 ? new Date(expiry).toISOString() : '',
    acknowledged: Number(resp.acknowledgementState || 0) === 1,
    state: state,
    paymentState: paymentState
  };
}

/** Verifica a assinatura na Google Play Developer API e tenta reconhecê-la (acknowledge). */
function verifyGooglePlaySubscription_(packageName, productId, purchaseToken) {
  var sa = getPlayServiceAccount_();
  if (!sa) {
    return {
      ok: false,
      code: 'PLAY_VERIFICATION_NOT_CONFIGURED',
      error: 'A validação de assinaturas Google Play ainda não foi configurada no servidor.'
    };
  }
  var accessToken = '';
  try {
    accessToken = getGoogleServiceAccountAccessToken_(sa, FISIOFLOW_PLAY_SCOPES);
  } catch (eAuth) {
    return {
      ok: false,
      code: 'PLAY_VERIFICATION_FAILED',
      error: 'Não foi possível autenticar a verificação com a Google Play.'
    };
  }
  var baseUrl = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/' +
    encodeURIComponent(packageName) + '/purchases/subscriptions/' +
    encodeURIComponent(productId) + '/tokens/' + encodeURIComponent(purchaseToken);
  var res = UrlFetchApp.fetch(baseUrl, {
    method: 'get',
    headers: { Authorization: 'Bearer ' + accessToken },
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  if (code < 200 || code >= 300) {
    return {
      ok: false,
      code: code === 404 ? 'PLAY_PURCHASE_NOT_FOUND' : 'PLAY_VERIFICATION_FAILED',
      error: 'Não foi possível confirmar a assinatura na Google Play (HTTP ' + code + ').'
    };
  }
  var data = {};
  try { data = JSON.parse(res.getContentText() || '{}'); } catch (eParse) {
    return { ok: false, active: false, acknowledged: false, error: 'Resposta inválida da Google Play.' };
  }
  var lineItems = Array.isArray(data.lineItems) ? data.lineItems : [];
  if (lineItems.length > 0) {
    var hasProduct = lineItems.some(function(li) {
      return li && String(li.productId || '').trim() === productId;
    });
    if (!hasProduct) {
      return { ok: false, active: false, acknowledged: false, code: 'PLAY_PRODUCT_MISMATCH', error: 'A assinatura não corresponde ao produto informado.' };
    }
  }
  var evalRes = evaluatePlaySubscriptionResponse_(data, Date.now());
  if (!evalRes.ok) return evalRes;
  if (evalRes.active && !evalRes.acknowledged) {
    try {
      var ackRes = UrlFetchApp.fetch(baseUrl + ':acknowledge', {
        method: 'post',
        headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
        payload: '{}',
        muteHttpExceptions: true
      });
      if (ackRes.getResponseCode() >= 200 && ackRes.getResponseCode() < 300) {
        evalRes.acknowledged = true;
      }
    } catch (eAck) {}
  }
  return evalRes;
}

function checkPlayVerifyRateLimit_(usuarioId) {
  try {
    var cache = CacheService.getScriptCache();
    if (!cache) return true;
    var key = 'play_v_' + sha256Hex_(String(usuarioId || '')).substring(0, 24);
    var n = Number(cache.get(key) || 0);
    if (n >= 20) return false;
    cache.put(key, String(n + 1), 3600);
    return true;
  } catch (e) {
    return true;
  }
}

var DRIVE_USERS_FOLDER_NAME = 'FisioFlow App - Planilhas de Usuários';
var DRIVE_ORPHANS_SUBFOLDER_NAME = '_Duplicadas_Revisar';
var PROP_USERS_FOLDER_ID = 'FISIOFLOW_APP_USERS_FOLDER_ID';
var PROP_USERS_ROOT_FOLDER_ID = 'FISIOFLOW_USERS_ROOT_FOLDER_ID';
var DEFAULT_USERS_ROOT_FOLDER_ID = '';

function getActiveOrTargetSpreadsheet_() {
  if (_currentSS_) return _currentSS_;
  try {
    return SpreadsheetApp.getActiveSpreadsheet();
  } catch(e) {
    return null;
  }
}

/**
 * Localiza ou cria automaticamente a pasta dedicada no Google Drive
 * (priorizando uma subpasta dentro da pasta oficial DEFAULT_USERS_ROOT_FOLDER_ID quando acessível)
 * onde todas as planilhas de usuários do FisioFlow são organizadas.
 */
function getOrCreateUsersDriveFolder_() {
  var props = null;
  try { props = PropertiesService.getScriptProperties(); } catch(e){}

  try {
    var configuredRootId = DEFAULT_USERS_ROOT_FOLDER_ID || (props ? String(props.getProperty(PROP_USERS_ROOT_FOLDER_ID) || '').trim() : '');
    if (configuredRootId) {
      var rootFolder = DriveApp.getFolderById(configuredRootId);
      if (rootFolder && !rootFolder.isTrashed()) {
        if (typeof rootFolder.getFoldersByName === 'function') {
          var subIt = rootFolder.getFoldersByName(DRIVE_USERS_FOLDER_NAME);
          while (subIt && subIt.hasNext()) {
            var subF = subIt.next();
            if (subF && !subF.isTrashed()) {
              if (props) {
                try { props.setProperty(PROP_USERS_FOLDER_ID, subF.getId()); } catch(ePropSub){}
              }
              return subF;
            }
          }
          if (typeof rootFolder.createFolder === 'function') {
            var createdSub = rootFolder.createFolder(DRIVE_USERS_FOLDER_NAME);
            if (createdSub && createdSub.getId) {
              if (props) {
                try { props.setProperty(PROP_USERS_FOLDER_ID, createdSub.getId()); } catch(ePropSub2){}
              }
              return createdSub;
            }
          }
        }
        return rootFolder;
      }
    }
  } catch(eRoot) {}

  if (props) {
    var savedId = props.getProperty(PROP_USERS_FOLDER_ID);
    if (savedId) {
      try {
        var existingFolder = DriveApp.getFolderById(savedId);
        if (existingFolder && !existingFolder.isTrashed()) {
          return existingFolder;
        }
      } catch(eFolder) {}
    }
  }

  var folders = DriveApp.getFoldersByName(DRIVE_USERS_FOLDER_NAME);
  while (folders.hasNext()) {
    var f = folders.next();
    if (f && !f.isTrashed()) {
      if (props) {
        try { props.setProperty(PROP_USERS_FOLDER_ID, f.getId()); } catch(eProp){}
      }
      return f;
    }
  }

  var created = DriveApp.createFolder(DRIVE_USERS_FOLDER_NAME);
  if (props && created) {
    try { props.setProperty(PROP_USERS_FOLDER_ID, created.getId()); } catch(eProp2){}
  }
  return created;
}

/** Move um arquivo do Drive para dentro da pasta oficial de planilhas do FisioFlow. */
function moveFileToUsersFolder_(fileId) {
  if (!fileId) return false;
  try {
    var folder = getOrCreateUsersDriveFolder_();
    if (!folder) return false;
    var file = DriveApp.getFileById(fileId);
    if (!file) return false;
    file.moveTo(folder);
    return true;
  } catch(moveErr) {
    console.warn('Aviso ao mover planilha ' + fileId + ' para a pasta ' + DRIVE_USERS_FOLDER_NAME + ':', moveErr);
    return false;
  }
}

/** Verifica se uma planilha está completamente vazia nas abas clínicas/financeiras. */
function isSpreadsheetEmptyOfUserData_(ss) {
  if (!ss) return true;
  var sheetsToCheck = [SHEET_PAC, SHEET_ATEND, SHEET_EVO, SHEET_AGEND];
  for (var i = 0; i < sheetsToCheck.length; i++) {
    var sh = ss.getSheetByName(sheetsToCheck[i]);
    if (sh && sh.getLastRow() > 1) {
      return false;
    }
  }
  return true;
}

/**
 * Ferramenta de manutenção (execute 1 vez no editor do Apps Script pela conta administradora do projeto):
 * 1. Garante/cria a pasta "FisioFlow - Planilhas de Usuários" no Drive.
 * 2. Move todas as planilhas válidas registradas em "_Usuarios" para dentro dessa pasta.
 * 3. Deduplica eventuais linhas repetidas em "_Usuarios".
 * 4. Identifica planilhas órfãs "FisioFlow — ..." que não estão em "_Usuarios":
 *    - Se estiverem 100% vazias (criadas pelo bug anterior), move para a lixeira.
 *    - Se tiverem algum dado clínico/financeiro, NÃO apaga: move para "_Duplicadas_Revisar" para conferência manual.
 */
function organizarELimparPlanilhasFisioFlow() {
  var masterSs = SpreadsheetApp.getActiveSpreadsheet();
  if (!masterSs) throw new Error('Planilha master não encontrada.');
  var masterId = masterSs.getId();

  var usersFolder = getOrCreateUsersDriveFolder_();
  var uSheet = masterSs.getSheetByName(SHEET_USUARIOS);
  var validSheetIds = {};
  var movedValid = 0;
  var trashedEmptyOrphans = 0;
  var movedDataOrphans = 0;
  var dedupedRows = 0;

  if (uSheet && uSheet.getLastRow() > 1) {
    var rows = uSheet.getDataRange().getValues();
    var seenEmails = {};
    var seenUids = {};
    var rowsToDelete = [];

    for (var i = 1; i < rows.length; i++) {
      var uid = String(rows[i][0] || '').trim().toLowerCase();
      var em = String(rows[i][1] || '').trim().toLowerCase();
      var sid = String(rows[i][4] || '').trim();
      var isDup = (em && seenEmails[em]) || (uid && seenUids[uid]);

      if (isDup) {
        rowsToDelete.push(i + 1);
        continue;
      }

      if (sid) {
        try {
          var fValid = DriveApp.getFileById(sid);
          if (fValid && !fValid.isTrashed()) {
            validSheetIds[sid] = true;
            if (em) seenEmails[em] = sid;
            if (uid) seenUids[uid] = sid;
            fValid.moveTo(usersFolder);
            movedValid++;
          }
        } catch(errValid) {
          console.warn('Planilha registrada inacessível (' + sid + '):', errValid);
        }
      }
    }

    for (var d = rowsToDelete.length - 1; d >= 0; d--) {
      uSheet.deleteRow(rowsToDelete[d]);
      dedupedRows++;
    }
  }

  var reviewFolder = null;
  function getReviewFolder_() {
    if (reviewFolder) return reviewFolder;
    var subIt = usersFolder.getFoldersByName(DRIVE_ORPHANS_SUBFOLDER_NAME);
    if (subIt.hasNext()) {
      reviewFolder = subIt.next();
    } else {
      reviewFolder = usersFolder.createFolder(DRIVE_ORPHANS_SUBFOLDER_NAME);
    }
    return reviewFolder;
  }

  var query = "mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false and title contains 'FisioFlow'";
  var files = DriveApp.searchFiles(query);
  while (files.hasNext()) {
    var file = files.next();
    var fid = file.getId();
    var fname = file.getName() || '';
    if (fid === masterId) continue;
    if (validSheetIds[fid]) continue;
    if (fname.indexOf('FisioFlow — ') !== 0 && fname.indexOf('FisioFlow - ') !== 0) continue;

    try {
      var orphanSs = SpreadsheetApp.openById(fid);
      if (isSpreadsheetEmptyOfUserData_(orphanSs)) {
        file.setTrashed(true);
        trashedEmptyOrphans++;
      } else {
        file.moveTo(getReviewFolder_());
        movedDataOrphans++;
      }
    } catch(errOrphan) {
      console.warn('Erro ao inspecionar planilha órfã ' + fname + ' (' + fid + '):', errOrphan);
    }
  }

  var summary = {
    pastaOficial: usersFolder.getName(),
    pastaUrl: usersFolder.getUrl(),
    planilhasValidasMovidas: movedValid,
    linhasDuplicadasRemovidasEmUsuarios: dedupedRows,
    planilhasOrfasVaziasNaLixeira: trashedEmptyOrphans,
    planilhasOrfasComDadosParaRevisar: movedDataOrphans
  };
  Logger.log('Resumo organização FisioFlow: ' + JSON.stringify(summary));
  try {
    SpreadsheetApp.getUi().alert(
      '📁 Organização concluída!\n\n' +
      '• Pasta: ' + summary.pastaOficial + '\n' +
      '• Planilhas válidas movidas: ' + summary.planilhasValidasMovidas + '\n' +
      '• Duplicadas em _Usuarios removidas: ' + summary.linhasDuplicadasRemovidasEmUsuarios + '\n' +
      '• Órfãs vazias na lixeira: ' + summary.planilhasOrfasVaziasNaLixeira + '\n' +
      '• Órfãs com dados em _Duplicadas_Revisar: ' + summary.planilhasOrfasComDadosParaRevisar
    );
  } catch (eUiOrg) {}
  return summary;
}

/**
 * Resolve a planilha do tenant (usuário) com proteção contra IDOR e duplicatas:
 * - Leitura (doGet / calendar_feed) e operações normais (doPost != register_user) aceitam APENAS o token opaco usuarioId
 *   (allowEmailLookup = false), impedindo que terceiros leiam ou alterem dados sabendo apenas o e-mail de outro profissional.
 * - Somente POST register_user (sob ScriptLock) permite lookup por e-mail (allowEmailLookup = true) e criação (allowCreate = true).
 * - Quando uma conta existente já possui PIN (PinHash), o login por e-mail em outro dispositivo exige o PIN correto.
 * - NUNCA faz fallback para masterSs quando um usuarioId/email foi informado.
 */
function resolveSpreadsheet_(usuarioId, meta, options) {
  _activeResolvedUserId_ = '';
  _activeResolvedHasPin_ = false;
  _activeResolvedPlan_ = 'free';
  _activeResolvedPlanUntil_ = '';
  _lastCreatedNewTenant_ = false;
  var allowCreate = !!(options && options.allowCreate);
  var allowEmailLookup = !!(options && options.allowEmailLookup);
  var onlyNew = !!(options && options.onlyNew);
  var masterSs = null;
  try { masterSs = SpreadsheetApp.getActiveSpreadsheet(); } catch(e){}
  if (!masterSs) return null;

  var email = clampStr_(String((meta && (meta.email || meta.calendarId)) || '').trim().toLowerCase(), 254);
  var nome = clampStr_(String((meta && (meta.nome || meta.providerName)) || '').trim(), 200);
  var doc = clampStr_(String((meta && (meta.documento || meta.providerDoc)) || '').trim(), 80);
  var rawPin = normalizeAccessPin_(meta && meta.pin);
  var rawUid = String(usuarioId || '').trim();
  var normalizedId = rawUid.toLowerCase();

  // Em requisições sem allowEmailLookup, recusa tentativa sem token opaco usuarioId (anti-IDOR e sem fallback para masterSs)
  if (!allowEmailLookup) {
    if (!normalizedId) {
      return null;
    }
  } else {
    if (normalizedId.indexOf('@') > -1 && !email) {
      email = normalizedId;
    }
    if (!normalizedId && email) {
      normalizedId = email;
    }
    if (!normalizedId && !email) {
      return null;
    }
  }

  var uSheet = masterSs.getSheetByName(SHEET_USUARIOS);
  if (!uSheet) {
    if (!allowCreate) return null;
    uSheet = masterSs.insertSheet(SHEET_USUARIOS);
    uSheet.appendRow(USUARIOS_HEADERS);
    uSheet.setFrozenRows(1);
  } else {
    ensureHeaders_(uSheet, USUARIOS_HEADERS);
  }

  var data = uSheet.getDataRange().getValues();
  var foundRowIdx = -1;
  var foundSheetId = '';
  var foundRowUid = '';
  var foundPinHash = '';
  var foundPlan = 'free';
  var foundPlanUntil = '';
  var matchedByExactUid = false;

  // Passo 1: sempre tenta match exato pelo token opaco usuarioId
  if (normalizedId) {
    for (var i = 1; i < data.length; i++) {
      var rowUid = String(data[i][0] || '').trim().toLowerCase();
      if (rowUid && rowUid === normalizedId) {
        foundRowIdx = i + 1;
        foundSheetId = String(data[i][4] || '').trim();
        foundRowUid = String(data[i][0] || '').trim();
        foundPinHash = String(data[i][8] || '').trim();
        var effPlanI = getEffectiveUserPlanFromRow_(data[i]);
        foundPlan = effPlanI.plan;
        foundPlanUntil = effPlanI.planUntil;
        matchedByExactUid = true;
        break;
      }
    }
  }

  // Passo 2: lookup por e-mail permitido SOMENTE no fluxo explícito de onboarding/login (register_user)
  if (foundRowIdx === -1 && allowEmailLookup && email) {
    for (var j = 1; j < data.length; j++) {
      var rowEmail = String(data[j][1] || '').trim().toLowerCase();
      if (rowEmail && rowEmail === email) {
        foundRowIdx = j + 1;
        foundSheetId = String(data[j][4] || '').trim();
        foundRowUid = String(data[j][0] || '').trim();
        foundPinHash = String(data[j][8] || '').trim();
        var effPlanJ = getEffectiveUserPlanFromRow_(data[j]);
        foundPlan = effPlanJ.plan;
        foundPlanUntil = effPlanJ.planUntil;
        matchedByExactUid = false;
        break;
      }
    }
  }

  if (foundRowIdx > 0) {
    // No modo explícito "Primeiro Acesso" (onlyNew), impede colisão com e-mail já cadastrado
    if (onlyNew && !matchedByExactUid) {
      throw new Error('EMAIL_ALREADY_EXISTS:Este e-mail já possui uma conta cadastrada no FisioFlow. Use a opção Login para entrar com sua senha de 6 dígitos.');
    }

    // Se encontrou pelo e-mail (novo dispositivo) e a conta tem PIN configurado, exige validação do PIN com rate-limit
    if (allowEmailLookup && !matchedByExactUid && foundPinHash) {
      var lockScope = email || foundRowUid;
      assertPinNotLocked_(lockScope);
      if (!rawPin) {
        throw new Error('PIN_REQUIRED:Esta conta é protegida por PIN. Informe seu PIN de acesso para sincronizar este dispositivo.');
      }
      if (!verifyAccessPin_(rawPin, foundRowUid, foundPinHash)) {
        var failTotal = recordPinFailure_(lockScope);
        if (failTotal >= PIN_MAX_ATTEMPTS) {
          throw new Error('PIN_LOCKED:Muitas tentativas incorretas de PIN. Por segurança, aguarde 15 minutos antes de tentar novamente.');
        }
        throw new Error('PIN_INVALID:PIN incorreto. Verifique o PIN da sua conta e tente novamente.');
      }
      resetPinFailures_(lockScope);
      // Migra hash antigo (SHA-256 simples ou PBKDF2 sem sal aleatório) para PBKDF2 com sal aleatório sem exigir novo login.
      if (String(foundPinHash).indexOf('pbkdf2_sha256$') !== 0 || String(foundPinHash).split('$').length < 4) {
        try {
          var upgradedPinHash = hashAccessPin_(rawPin, foundRowUid);
          uSheet.getRange(foundRowIdx, 9).setValue(upgradedPinHash);
          foundPinHash = upgradedPinHash;
        } catch (eUpgradePin) {}
      }
    }

    // Conta legada sem PIN: não permita definir o PIN no login (qualquer um poderia assumir a conta).
    // O dono precisa provar posse do e-mail pelo fluxo "Esqueci minha senha".
    if (allowEmailLookup && !foundPinHash) {
      throw new Error('PIN_SETUP_REQUIRED:Esta conta ainda não tem PIN. Use "Esqueci minha senha" para receber um código no e-mail cadastrado e definir seu PIN com segurança.');
    }

    var resolvedPlanInfo = normalizeUserPlan_(foundPlan, foundPlanUntil);
    _activeResolvedUserId_ = foundRowUid;
    _activeResolvedHasPin_ = !!foundPinHash;
    _activeResolvedPlan_ = resolvedPlanInfo.plan;
    _activeResolvedPlanUntil_ = resolvedPlanInfo.planUntil;
  }

  if (foundRowIdx > 0 && foundSheetId) {
    try {
      uSheet.getRange(foundRowIdx, 8).setValue(new Date());
      if (email && !String(data[foundRowIdx - 1][1] || '').trim()) {
        uSheet.getRange(foundRowIdx, 2).setValue(sanitizeSpreadsheetCell_(email));
      }
      if (nome && !String(data[foundRowIdx - 1][2] || '').trim()) {
        uSheet.getRange(foundRowIdx, 3).setValue(sanitizeSpreadsheetCell_(nome));
      }
      if (doc && !String(data[foundRowIdx - 1][3] || '').trim()) {
        uSheet.getRange(foundRowIdx, 4).setValue(sanitizeSpreadsheetCell_(doc));
      }
    } catch(eUpdMeta){}

    var isTrashed = false;
    try {
      var existingFile = DriveApp.getFileById(foundSheetId);
      if (existingFile && existingFile.isTrashed()) {
        isTrashed = true;
      }
    } catch(eFileCheck) {}

    if (!isTrashed) {
      try {
        return SpreadsheetApp.openById(foundSheetId);
      } catch(errOpen) {
        if (!allowCreate) {
          throw new Error('Não foi possível abrir sua planilha no momento. Tente novamente em instantes.');
        }
        var msg = String((errOpen && errOpen.message) || errOpen || '').toLowerCase();
        var definitelyDeleted = msg.indexOf('not found') > -1 || msg.indexOf('não encontrad') > -1 || msg.indexOf('deleted') > -1;
        if (!definitelyDeleted) {
          throw new Error('Falha temporária ao abrir sua planilha existente. Tente novamente em instantes.');
        }
      }
    }
  }

  // Somente o fluxo explícito de cadastro (POST register_user sob ScriptLock) pode provisionar uma nova planilha
  if (!allowCreate) {
    return null;
  }

  if (email && !isValidEmail_(email)) {
    throw new Error('E-mail inválido. Informe um e-mail válido.');
  }
  if (!checkAndIncrementRateLimit_('rl_reg_new_h', 'global', 80, 3600)) {
    throw new Error('Limite temporário de novos cadastros atingido. Tente novamente mais tarde.');
  }

  var actualId = _activeResolvedUserId_ || (rawUid && rawUid.indexOf('@') === -1 ? rawUid : generateSecureUsuarioId_());
  var newPinHash = foundPinHash || '';
  if (!newPinHash) {
    if (!isValidAccessPin_(rawPin)) {
      throw new Error('PIN_INVALID:O PIN de acesso deve conter exatamente 6 dígitos numéricos.');
    }
    newPinHash = hashAccessPin_(rawPin, actualId);
  }

  _activeResolvedUserId_ = actualId;
  _activeResolvedHasPin_ = !!newPinHash;
  _lastCreatedNewTenant_ = true;
  var title = 'FisioFlow — ' + (nome || email || actualId);
  var newSs = SpreadsheetApp.create(title);
  var newSheetId = newSs.getId();
  var newSheetUrl = newSs.getUrl();
  var now = new Date();

  // PASSO CRÍTICO: grava o vínculo em "_Usuarios" IMEDIATAMENTE após criar a planilha (antes de abas/compartilhamento)
  if (foundRowIdx > 0) {
    uSheet.getRange(foundRowIdx, 1, 1, 11).setValues([[
      actualId,
      sanitizeSpreadsheetCell_(email || String(data[foundRowIdx - 1][1] || '')),
      sanitizeSpreadsheetCell_(nome || String(data[foundRowIdx - 1][2] || '')),
      sanitizeSpreadsheetCell_(doc || String(data[foundRowIdx - 1][3] || '')),
      newSheetId,
      newSheetUrl,
      data[foundRowIdx - 1][6] || now,
      now,
      newPinHash,
      _activeResolvedPlan_ || 'free',
      _activeResolvedPlanUntil_ || ''
    ]]);
  } else {
    uSheet.appendRow([actualId, sanitizeSpreadsheetCell_(email), sanitizeSpreadsheetCell_(nome), sanitizeSpreadsheetCell_(doc), newSheetId, newSheetUrl, now, now, newPinHash, 'free', '']);
  }
  try { SpreadsheetApp.flush(); } catch(eFlush){}

  // Move imediatamente para a pasta dedicada "FisioFlow - Planilhas de Usuários" no Drive
  moveFileToUsersFolder_(newSheetId);

  // Inicializa as abas ativas da planilha nova (isolado em try/catch para não quebrar o cadastro)
  var prevSS = _currentSS_;
  _currentSS_ = newSs;
  try {
    getPacSheet_();
    getAtendSheet_();
    getEvoSheet_();
    getAgendSheet_();
    getConfigSheet_();
    try {
      var defaultNames = ['Página1', 'Sheet1'];
      for (var dn = 0; dn < defaultNames.length; dn++) {
        var defSh = newSs.getSheetByName(defaultNames[dn]);
        if (defSh && defSh.getLastRow() === 0 && newSs.getSheets().length > 1) {
          newSs.deleteSheet(defSh);
        }
      }
    } catch(eDelDef){}

    if (meta) {
      saveConfigInSheet_({
        NomeProfissional: nome,
        Documento: doc,
        EmailGoogle: email,
        Telefone: meta.contato || meta.telefone || '',
        EnderecoBase: meta.enderecoBase || meta.homeAddress || '',
        ConsumoKmL: String(meta.carKmPerLiter || '12'),
        PrecoGasolina: String(meta.gasPrice || '5.80')
      });
    }
  } catch(initErr) {
    console.warn('Aviso ao inicializar abas da nova planilha ' + newSheetId + ':', initErr);
  } finally {
    _currentSS_ = prevSS;
  }

  if (email && email.indexOf('@') > -1) {
    try {
      var file = DriveApp.getFileById(newSheetId);
      file.addEditor(email);
    } catch(shareErr) {
      console.warn('Aviso ao compartilhar planilha com ' + email + ': ' + shareErr.message);
    }
  }

  return newSs;
}

function getSheet_(name, headers) {
  var ss = getActiveOrTargetSpreadsheet_();
  if (!ss) throw new Error('Nenhuma planilha ativa disponível para a operação.');
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  } else {
    ensureHeaders_(sheet, headers);
  }
  return sheet;
}

function getAtendSheet_() { return getSheet_(SHEET_ATEND, ATEND_HEADERS); }
function getPacSheet_()   { return getSheet_(SHEET_PAC, PAC_HEADERS); }
function getEvoSheet_()   { return getSheet_(SHEET_EVO, EVO_HEADERS); }
function getAgendSheet_() { return getSheet_(SHEET_AGEND, AGEND_HEADERS); }
function getConfigSheet_() { return getSheet_(SHEET_CONFIG, CONFIG_HEADERS); }

/** Remove automaticamente da planilha abas desnecessárias (ex.: Exercícios e Rotinas) */
function cleanupUnusedSheets_() {
  try {
    var ss = getActiveOrTargetSpreadsheet_();
    if (!ss) return;
    var toDelete = ['Exercicios', 'exercicios', 'Rotinas', 'rotinas'];
    toDelete.forEach(function(sName) {
      var sh = ss.getSheetByName(sName);
      if (sh && ss.getSheets().length > 1) {
        ss.deleteSheet(sh);
      }
    });
  } catch (e) {}
}

var ALLOWED_CONFIG_KEYS_ = {
  NomeProfissional: 200,
  Documento: 80,
  EmailGoogle: 254,
  Telefone: 80,
  EnderecoBase: 500,
  ConsumoKmL: 20,
  PrecoGasolina: 20,
  AtalhosEstadoClinico: 100000,
  AtalhosCondutas: 100000,
  AtalhosObservacoes: 100000,
  CoresPacientes: 100000,
  AssinaturaDigital: 200000
};

function saveConfigInSheet_(cfg) {
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return;
  cfg = stripProto_(cfg);
  var sheet = getConfigSheet_();
  var data = sheet.getDataRange().getValues();
  var existing = {};
  for (var i = 1; i < data.length; i++) {
    var k = String(data[i][0]).trim();
    if (k) existing[k] = i + 1;
  }
  var now = new Date();
  for (var key in cfg) {
    if (!Object.prototype.hasOwnProperty.call(cfg, key)) continue;
    if (!Object.prototype.hasOwnProperty.call(ALLOWED_CONFIG_KEYS_, key)) continue;
    var maxLen = ALLOWED_CONFIG_KEYS_[key];
    var rawVal = clampStr_(cfg[key] !== undefined && cfg[key] !== null ? cfg[key] : '', maxLen);
    var safeVal = sanitizeSpreadsheetCell_(rawVal);
    var safeKey = sanitizeSpreadsheetCell_(key);
    if (existing[key]) {
      sheet.getRange(existing[key], 2, 1, 2).setValues([[safeVal, now]]);
    } else {
      sheet.appendRow([safeKey, safeVal, now]);
      existing[key] = sheet.getLastRow();
    }
  }
}

function getConfigObject_() {
  try {
    var sheet = getConfigSheet_();
    var data = sheet.getDataRange().getValues();
    var cfg = {};
    for (var i = 1; i < data.length; i++) {
      var k = String(data[i][0]).trim();
      if (k) cfg[k] = data[i][1];
    }
    return cfg;
  } catch(e) {
    return {};
  }
}

function getTimeZone_() {
  try {
    var ss = getActiveOrTargetSpreadsheet_();
    return (ss && ss.getSpreadsheetTimeZone()) || 'America/Sao_Paulo';
  } catch(e) {
    return 'America/Sao_Paulo';
  }
}

function formatCellValue_(header, value) {
  if (Object.prototype.toString.call(value) === '[object Date]') {
    var tz = getTimeZone_();
    if (header === 'Data' || header === 'DataPagamento' || header === 'DataNascimento' || header === 'ReajusteData' || header === 'ValorAnteriorAte') {
      return Utilities.formatDate(value, tz, 'yyyy-MM-dd');
    }
    if (header === 'Hora') {
      return Utilities.formatDate(value, tz, 'HH:mm');
    }
    return Utilities.formatDate(value, tz, "yyyy-MM-dd'T'HH:mm:ss");
  }
  return value;
}

function sheetToObjects_(sheet) {
  var data = sheet.getDataRange().getValues();
  var headers = data[0];
  var rows = [];
  for (var i = 1; i < data.length; i++) {
    var obj = {};
    for (var j = 0; j < headers.length; j++) {
      obj[headers[j]] = formatCellValue_(headers[j], data[i][j]);
    }
    // Protege PrecoGasolina caso o Google Sheets tenha formatado como data
    if (obj['Chave'] === 'PrecoGasolina' && (typeof obj['Valor'] === 'string' && /^\d{4}-\d{2}-\d{2}/.test(obj['Valor']))) {
      obj['Valor'] = 6.10;
    }
    rows.push(obj);
  }
  return rows;
}

function getRowObjectById_(sheet, id) {
  var data = sheet.getDataRange().getValues();
  if (data.length < 2) return null;
  var headers = data[0];
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(id)) {
      var obj = {};
      for (var j = 0; j < headers.length; j++) {
        obj[headers[j]] = formatCellValue_(headers[j], data[i][j]);
      }
      return obj;
    }
  }
  return null;
}

function deleteRowById_(sheet, id) {
  var data = sheet.getDataRange().getValues();
  if (data.length < 2) return null;
  var headers = data[0];
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(id)) {
      var rowObj = {};
      for (var h = 0; h < headers.length; h++) {
        rowObj[headers[h]] = data[i][h];
      }
      sheet.deleteRow(i + 1);
      return rowObj;
    }
  }
  return null;
}

/** Remove TODAS as linhas cujo valor na coluna colIndex (0-based) seja igual a value. */
function deleteRowsByField_(sheet, colIndex, value) {
  var data = sheet.getDataRange().getValues();
  for (var i = data.length - 1; i >= 1; i--) {
    if (String(data[i][colIndex]) === String(value)) {
      sheet.deleteRow(i + 1);
    }
  }
}


/**
 * Atualiza múltiplos campos de uma linha identificada por id em uma única operação de leitura e gravação no Sheets.
 * Reduz N leituras e N gravações a apenas 1 leitura e 1 gravação por linha.
 */
function updateRowObjectById_(sheet, id, fieldsObj) {
  if (!fieldsObj || typeof fieldsObj !== 'object') return null;
  var data = sheet.getDataRange().getValues();
  if (data.length < 2) return null;
  var headers = data[0];
  var colMap = {};
  for (var c = 0; c < headers.length; c++) {
    colMap[headers[c]] = c;
  }
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(id)) {
      var changed = false;
      for (var key in fieldsObj) {
        if (fieldsObj.hasOwnProperty(key)) {
          var colIdx = colMap[key];
          if (colIdx !== undefined && colIdx >= 0) {
            data[i][colIdx] = sanitizeSpreadsheetCell_(fieldsObj[key]);
            changed = true;
          }
        }
      }
      if (changed) {
        sheet.getRange(i + 1, 1, 1, headers.length).setValues([data[i]]);
      }
      var rowObj = {};
      for (var h = 0; h < headers.length; h++) {
        rowObj[headers[h]] = data[i][h];
      }
      return rowObj;
    }
  }
  return null;
}

function updateRowsObjectByIds_(sheet, ids, fieldsObj) {
  if (!Array.isArray(ids) || !ids.length || !fieldsObj || typeof fieldsObj !== 'object') return [];
  var idSet = {};
  for (var k = 0; k < ids.length; k++) {
    idSet[String(ids[k])] = true;
  }
  var data = sheet.getDataRange().getValues();
  if (data.length < 2) return [];
  var headers = data[0];
  var colMap = {};
  for (var c = 0; c < headers.length; c++) {
    colMap[headers[c]] = c;
  }
  var updatedIds = [];
  for (var i = 1; i < data.length; i++) {
    var rowId = String(data[i][0]);
    if (!idSet[rowId]) continue;
    var changed = false;
    for (var key in fieldsObj) {
      if (fieldsObj.hasOwnProperty(key)) {
        var colIdx = colMap[key];
        if (colIdx !== undefined && colIdx >= 0) {
          data[i][colIdx] = sanitizeSpreadsheetCell_(fieldsObj[key]);
          changed = true;
        }
      }
    }
    if (changed) {
      sheet.getRange(i + 1, 1, 1, headers.length).setValues([data[i]]);
    }
    updatedIds.push(rowId);
  }
  return updatedIds;
}

function updateFieldById_(sheet, id, colName, value) {
  var data = sheet.getDataRange().getValues();
  var headers = data[0];
  var col = headers.indexOf(colName) + 1;
  if (col === 0) return;
  var safeVal = sanitizeSpreadsheetCell_(value);
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(id)) {
      sheet.getRange(i + 1, col).setValue(safeVal);
      break;
    }
  }
}

/** Atualiza todas as linhas onde matchColName == matchVal, definindo targetColName = newVal. */
function updateRowsByField_(sheet, matchColName, matchVal, targetColName, newVal) {
  if (!matchVal) return;
  var data = sheet.getDataRange().getValues();
  if (data.length < 2) return;
  var headers = data[0];
  var cMatch = headers.indexOf(matchColName);
  var cTarget = headers.indexOf(targetColName);
  if (cMatch === -1 || cTarget === -1) return;
  var targetStr = String(matchVal).trim();
  var safeNewVal = sanitizeSpreadsheetCell_(newVal);
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][cMatch] || '').trim() === targetStr) {
      sheet.getRange(i + 1, cTarget + 1).setValue(safeNewVal);
    }
  }
}

function updateAtendField_(id, colName, value) {
  updateFieldById_(getAtendSheet_(), id, colName, value);
}

/* ---------- Integração Google Agenda (CalendarApp) ---------- */
/**
 * Execute esta função uma vez pelo botão "Executar" no editor do Apps Script
 * para autorizar o acesso automático ao Google Agenda (CalendarApp).
 */
function autorizarGoogleAgenda() {
  var cal = CalendarApp.getDefaultCalendar();
  Logger.log('Google Agenda autorizado com sucesso: ' + (cal ? cal.getName() : 'OK'));
}

function pad2_(n) {
  return (n < 10 ? '0' : '') + n;
}

function parseScheduleDates_(dataStr, horaStr, duracaoMin) {
  var str = String(dataStr || '').trim();
  var y, m, d;
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    var parts = str.substring(0, 10).split('-');
    y = parseInt(parts[0], 10);
    m = parseInt(parts[1], 10);
    d = parseInt(parts[2], 10);
  } else if (/^\d{2}\/\d{2}\/\d{4}/.test(str)) {
    var parts = str.substring(0, 10).split('/');
    d = parseInt(parts[0], 10);
    m = parseInt(parts[1], 10);
    y = parseInt(parts[2], 10);
  } else {
    var dParts = str.split('-');
    if (dParts.length !== 3) return null;
    y = parseInt(dParts[0], 10);
    m = parseInt(dParts[1], 10);
    d = parseInt(dParts[2], 10);
  }
  if (isNaN(y) || isNaN(m) || isNaN(d)) return null;

  var horaClean = String(horaStr || '').trim().toLowerCase();
  var isAllDay = !horaClean || horaClean.indexOf('dia') !== -1 || horaClean.indexOf('inteiro') !== -1 || horaClean === 'bloqueio';

  var hh = 9;
  var mm = 0;
  var dur = parseInt(duracaoMin, 10);

  if (isAllDay) {
    hh = 8;
    mm = 0;
    if (!dur || dur <= 0) dur = 720; // 08:00 às 20:00 (12 horas)
  } else {
    var hParts = horaClean.split(':');
    hh = parseInt(hParts[0] || '9', 10);
    mm = parseInt(hParts[1] || '0', 10);
    if (isNaN(hh) || isNaN(mm)) {
      hh = 8;
      mm = 0;
      if (!dur || dur <= 0) dur = 720;
    } else {
      if (!dur || dur <= 0) dur = 50;
    }
  }

  var tz = 'America/Sao_Paulo';
  try {
    var ss = getActiveOrTargetSpreadsheet_();
    if (ss && ss.getSpreadsheetTimeZone()) {
      tz = ss.getSpreadsheetTimeZone();
    }
  } catch (e) {}

  var dateFormatted = y + '-' + pad2_(m) + '-' + pad2_(d) + ' ' + pad2_(hh) + ':' + pad2_(mm) + ':00';
  var start = null;
  try {
    start = Utilities.parseDate(dateFormatted, tz, 'yyyy-MM-dd HH:mm:ss');
  } catch (e2) {}

  if (!start || isNaN(start.getTime())) {
    start = new Date(y, m - 1, d, hh, mm, 0);
  }
  if (!start || isNaN(start.getTime())) return null;

  var end = new Date(start.getTime() + dur * 60000);
  return { start: start, end: end };
}

var DEFAULT_CALENDAR_ID = 'primary';
var _resolvedCalendarCache = {};

function isForbiddenDevCalendar_(calOrEmail) {
  if (!calOrEmail) return false;
  var em = (typeof calOrEmail === 'string' ? calOrEmail : (calOrEmail.getId ? calOrEmail.getId() : '')).toLowerCase();
  // Nunca grava dados clínicos em agendas institucionais usadas pela conta de desenvolvimento.
  if (em.indexOf('@usp.br') !== -1) return true;
  try {
    var props = PropertiesService.getScriptProperties();
    var extra = props ? String(props.getProperty('FISIOFLOW_FORBIDDEN_CALENDARS') || '') : '';
    if (extra) {
      var blocked = extra.split(',');
      for (var i = 0; i < blocked.length; i++) {
        var entry = String(blocked[i] || '').trim().toLowerCase();
        if (entry && em.indexOf(entry) !== -1) return true;
      }
    }
  } catch (e) {}
  return false;
}

function getPatientCalendarColorId_(patientIdOrName) {
  var str = String(patientIdOrName || 'Paciente').trim().toLowerCase();
  var hash = 0;
  for (var i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return String((Math.abs(hash) % 11) + 1);
}

function resolveUserCalendar_(calendarId) {
  var rawCid = String(calendarId || DEFAULT_CALENDAR_ID || '').trim();
  var cid = rawCid.toLowerCase();
  if (_resolvedCalendarCache[cid]) return _resolvedCalendarCache[cid];

  var defaultCal = null;
  try {
    var rawDef = CalendarApp.getDefaultCalendar();
    if (rawDef && !isForbiddenDevCalendar_(rawDef)) defaultCal = rawDef;
  } catch (e) {}

  var effectiveEmail = '';
  try { effectiveEmail = Session.getEffectiveUser().getEmail().toLowerCase(); } catch (e2) {}

  // Se executado pela conta de desenvolvedor da USP, proíbe gravação na conta pessoal do desenvolvedor
  if (isForbiddenDevCalendar_(effectiveEmail)) {
    defaultCal = null;
  }

  // 1. Se a conta que roda o script for a dona direta da agenda solicitada (e não for conta de desenvolvimento proibida)
  if (defaultCal && !isForbiddenDevCalendar_(defaultCal) && (defaultCal.getId().toLowerCase() === cid || (effectiveEmail && effectiveEmail === cid) || cid === 'primary')) {
    var resDirect = {
      cal: defaultCal,
      calendarId: cid || defaultCal.getId(),
      guestEmail: null,
      targetGuest: null,
      isOwner: true,
      isDirectShared: false,
      mode: 'direct_native'
    };
    _resolvedCalendarCache[cid] = resDirect;
    return resDirect;
  }

  // 2. Tenta acessar via getCalendarById
  if (cid && cid !== 'primary') {
    var targetVariants = [rawCid, cid];
    for (var vIdx = 0; vIdx < targetVariants.length; vIdx++) {
      var target = targetVariants[vIdx];
      if (isForbiddenDevCalendar_(target)) continue;
      var customCal = null;
      try {
        customCal = CalendarApp.getCalendarById(target);
      } catch (e3) {}
      if (customCal && !isForbiddenDevCalendar_(customCal)) {
        var resCustom = {
          cal: customCal,
          calendarId: target,
          guestEmail: null,
          targetGuest: null,
          isOwner: false,
          isDirectShared: true,
          mode: 'direct_shared'
        };
        _resolvedCalendarCache[cid] = resCustom;
        return resCustom;
      }
    }

    // Busca inteligente em todas as agendas acessíveis pelo usuário executor (CalendarApp.getAllCalendars)
    try {
      var allCals = CalendarApp.getAllCalendars() || [];
      for (var cIdx = 0; cIdx < allCals.length; cIdx++) {
        var c = allCals[cIdx];
        if (!c || isForbiddenDevCalendar_(c)) continue;
        var cIdLow = String(c.getId() || '').toLowerCase();
        var cNameLow = String(c.getName() || '').toLowerCase();
        if (cIdLow === cid || cNameLow === cid) {
          var resSmart = {
            cal: c,
            calendarId: c.getId(),
            guestEmail: null,
            targetGuest: null,
            isOwner: false,
            isDirectShared: true,
            mode: 'direct_shared'
          };
          _resolvedCalendarCache[cid] = resSmart;
          return resSmart;
        }
      }
    } catch (eAll) {}
  }

  // 3. Fallback: Se for a conta USP ou se defaultCal não estiver disponível, nunca grava na conta USP!
  if (isForbiddenDevCalendar_(effectiveEmail) || !defaultCal || isForbiddenDevCalendar_(defaultCal)) {
    var resBlocked = {
      cal: null,
      calendarId: cid,
      guestEmail: null,
      targetGuest: null,
      isOwner: false,
      isDirectShared: false,
      mode: 'blocked_dev_account',
      warning: 'Agenda do usuário (' + cid + ') não encontrada para gravação direta. Bloqueada gravação na conta do desenvolvedor (USP).'
    };
    _resolvedCalendarCache[cid] = resBlocked;
    return resBlocked;
  }

  var resFallback = {
    cal: defaultCal,
    calendarId: cid || (defaultCal ? defaultCal.getId() : 'primary'),
    guestEmail: (cid && cid.indexOf('@') > -1 && cid !== 'primary') ? cid : null,
    targetGuest: (cid && cid.indexOf('@') > -1 && cid !== 'primary') ? cid : null,
    isOwner: false,
    isDirectShared: false,
    mode: 'invite'
  };
  _resolvedCalendarCache[cid] = resFallback;
  return resFallback;
}

/** Preenche automaticamente endereço, telefone e NomeFantasia do paciente caso não venham no payload. */
function enrichScheduleItemWithPatient_(item) {
  if (!item) return item;
  if ((!item.endereco || !item.telefone || !item.pacienteDisplay) && item.pacienteId) {
    try {
      var pRow = getRowObjectById_(getPacSheet_(), item.pacienteId);
      if (pRow) {
        if (!item.pacienteDisplay) {
          item.pacienteDisplay = pRow.NomeFantasia || pRow.Nome || item.pacienteNome || 'Paciente';
        }
        if (!item.telefone && pRow.Telefone) {
          item.telefone = String(pRow.Telefone);
        }
        if (!item.endereco) {
          var locParts = [pRow.Endereco, pRow.Bairro, pRow.Cidade].filter(function(x) { return !!x; });
          item.endereco = locParts.join(', ');
        }
      }
    } catch (e) {}
  }
  return item;
}

function buildCalendarTitleAndDesc_(item) {
  var isBlock = item.pacienteId === '__BLOQUEIO__' || item.status === 'Ausência' || item.status === 'Férias' || item.tipo === 'Bloqueio';
  if (isBlock) {
    var bTitle = (item.pacienteNome || '🏖️ Férias');
    if (item.observacao) bTitle += ': ' + item.observacao;
    var bLines = [
      '🚫 Bloqueio de Horário / Ausência de Trabalho',
      'Tipo: ' + (item.pacienteNome || 'Férias / Ausência'),
      'Motivo: ' + (item.observacao || 'Registrado no App FisioFlow'),
      'Sincronizado automaticamente pelo FisioFlow.'
    ];
    return {
      title: bTitle,
      description: bLines.join('\n'),
      location: '',
      isBlock: true
    };
  }

  // Formato estrito: "nome do paciente" e só
  var title = item.pacienteDisplay || item.pacienteNome || 'Paciente';
  var descLines = ['Paciente: ' + (item.pacienteNome || item.pacienteDisplay || '')];
  if (item.telefone) descLines.push('Telefone: ' + item.telefone);
  if (item.observacao) descLines.push('Observações: ' + item.observacao);
  descLines.push('Sincronizado pelo App FisioFlow.');

  return {
    title: title,
    description: descLines.join('\n'),
    location: item.endereco || '',
    isBlock: false
  };
}

function createCalendarEventForSchedule_(item) {
  try {
    enrichScheduleItemWithPatient_(item);
    var dates = parseScheduleDates_(item.data, item.hora, item.duracaoMin);
    if (!dates) return { eventId: '', warning: 'Data/hora inválida para o Google Agenda.' };
    var resolved = resolveUserCalendar_(item.calendarId);
    if (!resolved.cal || isForbiddenDevCalendar_(resolved.cal)) {
      return { eventId: '', warning: resolved.warning || 'Agenda do usuário não autorizada para escrita direta. Bloqueada gravação na conta pessoal do desenvolvedor.' };
    }

    var calData = buildCalendarTitleAndDesc_(item);

    var opts = {
      location: calData.location,
      description: calData.description,
      sendInvites: false
    };
    if (resolved.targetGuest && !resolved.isOwner && !resolved.isDirectShared) {
      opts.guests = resolved.targetGuest;
      opts.sendInvites = true;
    }

    var ev = null;
    try {
      ev = resolved.cal.createEvent(calData.title, dates.start, dates.end, opts);
    } catch (writeErr) {
      return { eventId: '', warning: 'Erro ao gravar na agenda do usuário: ' + (writeErr.message || String(writeErr)) };
    }

    if (ev) {
      if (!calData.isBlock) {
        try {
          var pKey = item.pacienteId || item.pacienteDisplay || item.pacienteNome || '';
          ev.setColor(getPatientCalendarColorId_(pKey));
        } catch (colErr) {}
        try { ev.addPopupReminder(30); } catch (remErr) {}
      }
      return { eventId: ev.getId(), warning: '' };
    }

    if (ev) {
      try { ev.addPopupReminder(30); } catch (remErr) {}
      return { eventId: ev.getId(), warning: '' };
    }
    return { eventId: '', warning: 'Não foi possível gerar evento no Google Agenda.' };
  } catch (err) {
    return { eventId: '', warning: err.message || String(err) };
  }
}

function updateCalendarEventForSchedule_(item) {
  try {
    enrichScheduleItemWithPatient_(item);
    if (item.status === 'Cancelado') {
      if (item.calendarEventId) {
        deleteCalendarEventForSchedule_(item.calendarEventId, item.calendarId);
      }
      return { eventId: '', warning: '' };
    }
    if (!item.calendarEventId) {
      return createCalendarEventForSchedule_(item);
    }
    var dates = parseScheduleDates_(item.data, item.hora, item.duracaoMin);
    if (!dates) return { eventId: item.calendarEventId, warning: '' };
    var resolved = resolveUserCalendar_(item.calendarId);
    var ev = null;
    if (resolved.cal) {
      try { ev = resolved.cal.getEventById(item.calendarEventId); } catch (e) {}
    }
    if (!ev && !isForbiddenDevCalendar_(CalendarApp.getDefaultCalendar())) {
      try { ev = CalendarApp.getDefaultCalendar().getEventById(item.calendarEventId); } catch (e2) {}
    }
    if (!ev) {
      return createCalendarEventForSchedule_(item);
    }

    var calData = buildCalendarTitleAndDesc_(item);

    ev.setTitle(calData.title);
    ev.setTime(dates.start, dates.end);
    if (item.endereco !== undefined) ev.setLocation(calData.location);
    ev.setDescription(calData.description);
    if (!calData.isBlock) {
      try {
        var pKey = item.pacienteId || item.pacienteDisplay || item.pacienteNome || '';
        ev.setColor(getPatientCalendarColorId_(pKey));
      } catch (colErr) {}
    }
    return { eventId: ev.getId(), warning: '' };
  } catch (err) {
    return { eventId: item.calendarEventId || '', warning: err.message || String(err) };
  }
}

function deleteCalendarEventForSchedule_(eventId, calendarId) {
  if (!eventId) return;
  try {
    var resolved = resolveUserCalendar_(calendarId);
    var ev = null;
    if (resolved.cal) {
      try { ev = resolved.cal.getEventById(eventId); } catch (e) {}
    }
    if (!ev && !isForbiddenDevCalendar_(CalendarApp.getDefaultCalendar())) {
      try { ev = CalendarApp.getDefaultCalendar().getEventById(eventId); } catch (e2) {}
    }
    if (ev) ev.deleteEvent();
  } catch (err) {}
}

function parseBirthMonthDayServer_(rawVal) {
  if (!rawVal) return null;
  var m = 0, d = 0, y = 0;
  if (Object.prototype.toString.call(rawVal) === '[object Date]') {
    if (isNaN(rawVal.getTime())) return null;
    y = rawVal.getFullYear();
    m = rawVal.getMonth() + 1;
    d = rawVal.getDate();
  } else {
    var s = String(rawVal || '').trim();
    var isoM = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    var brM = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (isoM) {
      y = parseInt(isoM[1], 10);
      m = parseInt(isoM[2], 10);
      d = parseInt(isoM[3], 10);
    } else if (brM) {
      d = parseInt(brM[1], 10);
      m = parseInt(brM[2], 10);
      y = parseInt(brM[3], 10);
    }
  }
  if (!m || !d || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { month: m, day: d, birthYear: y > 1900 ? y : 0 };
}

function getBirthdayFirstDate2027_(rawVal) {
  var md = parseBirthMonthDayServer_(rawVal);
  if (!md) return null;
  var dayUse = md.day;
  if (md.month === 2 && dayUse === 29) dayUse = 28;
  return new Date(2027, md.month - 1, dayUse, 12, 0, 0);
}

function deleteBirthdayEventFromCalendar_(eventId, calendarId) {
  if (!eventId) return 'not_found';
  var alvos = [];
  try {
    var resolvida = resolveUserCalendar_(calendarId || DEFAULT_CALENDAR_ID);
    if (resolvida && resolvida.cal) alvos.push(resolvida.cal);
  } catch (e0) {}
  try {
    var todas = CalendarApp.getAllCalendars() || [];
    for (var i = 0; i < todas.length; i++) {
      var c = todas[i];
      if (!c || isForbiddenDevCalendar_(c)) continue;
      var jaTem = false;
      for (var j = 0; j < alvos.length; j++) { if (alvos[j].getId() === c.getId()) { jaTem = true; break; } }
      if (!jaTem) alvos.push(c);
    }
  } catch (eAll) {}
  try {
    var padrao = CalendarApp.getDefaultCalendar();
    if (padrao && !isForbiddenDevCalendar_(padrao)) alvos.push(padrao);
  } catch (eDef) {}

  for (var a = 0; a < alvos.length; a++) {
    try {
      if (typeof alvos[a].getEventSeriesById === 'function') {
        var ser = alvos[a].getEventSeriesById(eventId);
        if (ser && typeof ser.deleteEventSeries === 'function') {
          ser.deleteEventSeries();
          return 'deleted';
        }
      }
      var ev = alvos[a].getEventById(eventId);
      if (ev) {
        ev.deleteEvent();
        return 'deleted';
      }
    } catch (eDel) {}
  }
  return 'not_found';
}

function syncPatientBirthdayEvent_(pacObj, calendarId) {
  if (!pacObj) return { birthdayEventId: '' };
  var existingId = String(pacObj.BirthdayEventId || '').trim();
  var isArch = String(pacObj.Arquivado || '') === 'Sim';
  var start2027 = getBirthdayFirstDate2027_(pacObj.DataNascimento);

  if (isArch || isInvalidPatientName_(pacObj.Nome) || !start2027) {
    if (existingId) {
      deleteBirthdayEventFromCalendar_(existingId, calendarId);
    }
    return { birthdayEventId: '', removed: !!existingId };
  }

  var resolved = resolveUserCalendar_(calendarId || DEFAULT_CALENDAR_ID);
  if (!resolved || !resolved.cal) {
    return {
      birthdayEventId: existingId,
      warning: (resolved && resolved.warning) || 'Google Agenda não vinculado para registrar aniversário.'
    };
  }

  if (existingId) {
    deleteBirthdayEventFromCalendar_(existingId, calendarId || resolved.calendarId);
  }

  var dispName = String(pacObj.NomeFantasia || pacObj.Nome || 'Paciente').trim();
  var title = '🎂 Aniversário: ' + dispName;
  var desc = 'Aniversário do(a) paciente ' + String(pacObj.Nome || dispName) +
    '\nLembrete anual automático (2027 em diante)' +
    '\n[ANIVERSARIO_PAC_ID:' + String(pacObj.ID || '') + ']';

  var opts = { description: desc, sendInvites: false };
  if (resolved.targetGuest && !resolved.isOwner && !resolved.isDirectShared) {
    opts.guests = resolved.targetGuest;
  }

  var createdId = '';
  try {
    if (typeof CalendarApp !== 'undefined' && CalendarApp && typeof resolved.cal.createAllDayEventSeries === 'function' && typeof CalendarApp.newRecurrence === 'function') {
      var recurrence = CalendarApp.newRecurrence().addYearlyRule();
      var series = resolved.cal.createAllDayEventSeries(title, start2027, recurrence, opts);
      if (series && typeof series.getId === 'function') {
        createdId = series.getId();
      }
    } else if (typeof resolved.cal.createAllDayEvent === 'function') {
      var singleEv = resolved.cal.createAllDayEvent(title, start2027, opts);
      if (singleEv && typeof singleEv.getId === 'function') {
        createdId = singleEv.getId();
      }
    }
  } catch (eCalBday) {
    return { birthdayEventId: '', warning: eCalBday.message };
  }

  return { birthdayEventId: createdId };
}

var NON_PATIENT_NAMES_ = ['agachamento', 'flexao', 'prancha', 'exercicio', 'rotina', 'alongamento', '__bloqueio__', 'bloqueio', 'ausencia', 'ferias'];

function isInvalidPatientName_(name) {
  if (!name) return true;
  var n = String(name).trim().toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!n) return true;
  for (var i = 0; i < NON_PATIENT_NAMES_.length; i++) {
    if (n === NON_PATIENT_NAMES_[i] || n.indexOf(NON_PATIENT_NAMES_[i]) === 0) return true;
  }
  return false;
}

/** Nome Fantasia é opcional: vazio é aceito; só é rejeitado se preenchido com termo reservado. */
function isInvalidOptionalName_(name) {
  return !!String(name || '').trim() && isInvalidPatientName_(name);
}
/** Normaliza nome de paciente para comparar (sem acento, minúsculo, espaços simples). */
function normPatientName_(name) {
  return String(name || '').trim().toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

/** Procura um lançamento já existente para a mesma paciente + data + horário.
 *  Devolve o ID encontrado ou '' — usado para impedir duplicidade de sessão. */
function findSessionEntryId_(sheet, pacienteNome, data, hora) {
  var target = normPatientName_(pacienteNome);
  if (!target || !data || !hora) return '';
  var rows = sheetToObjects_(sheet);
  var hhmm = String(hora).slice(0, 5);
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    if (!row || !row.ID) continue;
    if (normPatientName_(row.Paciente) !== target) continue;
    if (String(row.Data) !== String(data)) continue;
    if (String(row.Hora).slice(0, 5) !== hhmm) continue;
    return String(row.ID);
  }
  return '';
}

function formatIcsDateTime_(isoDate, timeStr) {
  var str = String(isoDate || '').trim();
  var d = '';
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    d = str.substring(0, 10).replace(/-/g, '');
  } else if (/^\d{2}\/\d{2}\/\d{4}/.test(str)) {
    var p = str.substring(0, 10).split('/');
    d = p[2] + p[1] + p[0];
  } else {
    var clean = str.replace(/[^0-9]/g, '');
    d = clean.substring(0, 8);
  }
  var tParts = String(timeStr || '14:00').split(':');
  var hh = pad2_(parseInt(tParts[0], 10) || 14);
  var mm = pad2_(parseInt(tParts[1], 10) || 0);
  return d + 'T' + hh + mm + '00';
}

/** Escapa texto para propriedades RFC 5545 (evita quebra de linha/injeção no feed .ics). */
function escapeIcsText_(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function buildIcsFeed_(items, usuarioId) {
  var lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//FisioFlow//Agendamentos//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Fisioflow',
    'NAME:Fisioflow',
    'X-WR-CALDESC:Atendimentos Fisioflow',
    'X-WR-TIMEZONE:America/Sao_Paulo'
  ];
  var nowIso = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

  (items || []).forEach(function(it) {
    if (!it || !it.Data) return;
    var hora = it.Hora || '14:00';
    var dur = parseInt(it.DuracaoMin, 10) || 50;
    var dates = parseScheduleDates_(it.Data, hora, dur);
    if (!dates) return;

    var dtStart = formatIcsDateTime_(it.Data, hora);
    var endH = pad2_(dates.end.getHours());
    var endM = pad2_(dates.end.getMinutes());
    var endY = dates.end.getFullYear();
    var endMo = pad2_(dates.end.getMonth() + 1);
    var endD = pad2_(dates.end.getDate());
    var dtEnd = '' + endY + endMo + endD + 'T' + endH + endM + '00';

    var isBlock = it.PacienteID === '__BLOQUEIO__' || it.Status === 'Ausência' || it.Status === 'Férias' || it.Tipo === 'Bloqueio';
    var title = isBlock ? ('🏖️ ' + (it.PacienteNome || 'Férias / Ausência')) : (it.PacienteNome || 'Paciente');
    var summary = escapeIcsText_(title.replace(/[\r\n]+/g, ' '));
    var descLines = [];
    if (it.Observacao) descLines.push('Obs: ' + it.Observacao);
    if (it.Telefone) descLines.push('Telefone: ' + it.Telefone);
    if (it.Valor) descLines.push('Valor: R$ ' + it.Valor);
    descLines.push('Sincronizado automaticamente pelo FisioFlow.');

    lines.push('BEGIN:VEVENT');
    lines.push('UID:' + String(it.ID || ('ag_' + Date.now())).replace(/[\r\n]+/g, '') + '@fisioflow');
    lines.push('DTSTAMP:' + nowIso);
    lines.push('DTSTART:' + dtStart);
    lines.push('DTEND:' + dtEnd);
    lines.push('SUMMARY:' + summary);
    if (it.Endereco) {
      lines.push('LOCATION:' + escapeIcsText_(String(it.Endereco).replace(/[\r\n]+/g, ', ')));
    }
    lines.push('DESCRIPTION:' + descLines.map(escapeIcsText_).join('\\n'));
    lines.push('STATUS:CONFIRMED');
    lines.push('END:VEVENT');
  });

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) || '';
  try {
    if (action === 'calendar_feed' || action === 'feed_ics' || action === 'ics') {
      // Anti-IDOR: feed iCal aceita apenas o token opaco usuarioId (nunca consulta por e-mail)
      var usuarioIdFeed = (e && e.parameter && e.parameter.usuarioId) || '';
      var feedSs = resolveSpreadsheet_(usuarioIdFeed, {}, { allowCreate: false, allowEmailLookup: false });
      if (!feedSs) {
        var emptyIcs = buildIcsFeed_([], usuarioIdFeed);
        return ContentService.createTextOutput(emptyIcs)
          .setMimeType(ContentService.MimeType.ICAL);
      }
      _currentSS_ = feedSs;
      var rawAgendFeed = sheetToObjects_(getAgendSheet_());
      var activeAgendFeed = rawAgendFeed.filter(function(a){
        return a && a.ID && a.Data && a.Status !== 'Cancelado';
      });
      var icsFeed = buildIcsFeed_(activeAgendFeed, usuarioIdFeed);
      return ContentService.createTextOutput(icsFeed)
        .setMimeType(ContentService.MimeType.ICAL);
    }

    if (action === 'account_status') {
      var uIdStatus = (e && e.parameter && e.parameter.usuarioId) || '';
      var uSheetSt = getOrCreateMasterUsersSheet_();
      var recSt = findMasterUserRow_(uSheetSt, uIdStatus, '', false);
      if (!recSt) {
        return ContentService.createTextOutput(JSON.stringify({
          success: false,
          needsRegistration: true,
          error: 'Conta não localizada para este identificador.'
        })).setMimeType(ContentService.MimeType.JSON);
      }
      var rSt = recSt.row;
      var planSt = getEffectiveUserPlanFromRow_(rSt);
      var basePlanSt = normalizeUserPlan_(rSt[9], rSt[10]);
      var legIdSt = String(rSt[13] || rSt[4] || '').trim();
      var udIdSt = String(rSt[12] || '').trim();
      var migSt = String(rSt[14] || '').trim();
      var modeSt = String(rSt[11] || (udIdSt ? 'user_drive' : (legIdSt ? 'legacy_master' : 'user_drive'))).trim();
      var needsMigSt = !!(legIdSt && !udIdSt && migSt !== 'migrated');
      try { uSheetSt.getRange(recSt.rowIdx, 8).setValue(new Date()); } catch (eUpdSt) {}
      maybeRefreshMasterMetricsThrottled_(SpreadsheetApp.getActiveSpreadsheet());
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        usuarioId: String(rSt[0] || '').trim(),
        hasPin: !!String(rSt[8] || '').trim(),
        plan: planSt.plan,
        planUntil: planSt.planUntil,
        planSource: planSt.source,
        basePlan: basePlanSt.plan,
        basePlanUntil: basePlanSt.planUntil,
        playSku: planSt.playSku || '',
        playUntil: planSt.playUntil || '',
        playVerifiedAt: planSt.playVerifiedAt || '',
        playExpired: !!planSt.playExpired,
        freePatientLimit: FREE_PLAN_MAX_ACTIVE_PATIENTS,
        storageMode: modeSt,
        userDriveSheetId: udIdSt,
        spreadsheetUrl: String(rSt[5] || '').trim(),
        needsMigration: needsMigSt,
        migrationStatus: migSt || (needsMigSt ? 'pending' : 'none')
      })).setMimeType(ContentService.MimeType.JSON);
    }

    var usuarioId = (e && e.parameter && e.parameter.usuarioId) || '';
    var params = (e && e.parameter) || {};
    // Anti-IDOR: requisições GET aceitam exclusivamente o token opaco usuarioId e nunca criam planilhas
    var targetSs = resolveSpreadsheet_(usuarioId, { email: params.email || '' }, { allowCreate: false, allowEmailLookup: false });
    if (!targetSs) {
      return ContentService.createTextOutput(JSON.stringify({
        success: false,
        needsRegistration: true,
        error: 'Acesso não localizado para este identificador. Faça login com seu e-mail e PIN para vincular sua planilha.'
      })).setMimeType(ContentService.MimeType.JSON);
    }
    _currentSS_ = targetSs;
    maybeRefreshMasterMetricsThrottled_(SpreadsheetApp.getActiveSpreadsheet());

    cleanupUnusedSheets_();

    var rawPac = sheetToObjects_(getPacSheet_());
    var cleanPac = rawPac.filter(function(p){
      return !isInvalidPatientName_(p.Nome) && !isInvalidOptionalName_(p.NomeFantasia);
    });

    var rawAgend = sheetToObjects_(getAgendSheet_());
    var cleanAgend = rawAgend.filter(function(a){
      return a && a.ID && a.Data;
    });

    var result = {
      success: true,
      usuarioId: _activeResolvedUserId_ || usuarioId,
      hasPin: _activeResolvedHasPin_,
      plan: _activeResolvedPlan_ || 'free',
      planUntil: _activeResolvedPlanUntil_ || '',
      freePatientLimit: FREE_PLAN_MAX_ACTIVE_PATIENTS,
      spreadsheetUrl: targetSs ? targetSs.getUrl() : '',
      configuracao: getConfigObject_(),
      atendimentos: sheetToObjects_(getAtendSheet_()),
      pacientes: cleanPac,
      evolucoes: sheetToObjects_(getEvoSheet_()),
      exercicios: [],
      rotinas: [],
      agendamentos: cleanAgend
    };
    return ContentService.createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (errGet) {
    try { console.error('Erro ao consultar planilha: ' + (errGet && errGet.message ? errGet.message : errGet)); } catch (eLog) {}
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: 'Não foi possível consultar os dados agora. Tente novamente.'
    })).setMimeType(ContentService.MimeType.JSON);
  } finally {
    _currentSS_ = null;
  }
}

function doPost(e) {
  var result = { success: true, action: 'unknown', handled: true };
  var body = {};
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
    body = stripProto_(body);
  } catch (parseErr) {
    try { console.error('Payload JSON inválido: ' + (parseErr && parseErr.message ? parseErr.message : parseErr)); } catch (eLogParse) {}
    result.success = false;
    result.error = 'Payload JSON inválido.';
    return ContentService.createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  }

  result.action = clampStr_(body.action || 'create', 64);

  /* ---------- Ações de leitura / cálculo externo (executam sem lock de escrita na planilha) ---------- */
  if (body.action === 'calc_routes_batch') {
    // Protege a cota do Google Maps: exige token válido e plano Premium.
    var routeUser = getAuthorizedPlanUser_(body.usuarioId || '');
    if (!routeUser) {
      result.success = false;
      result.code = 'AUTH_REQUIRED';
      result.error = 'Sessão não reconhecida. Faça login novamente para calcular rotas.';
      return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
    }
    if (routeUser.plan !== 'pro') {
      result.success = false;
      result.code = 'PLAN_REQUIRED';
      result.error = 'O Assistente de Rotas é um recurso do FisioFlow Premium.';
      return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
    }
    var pairs = Array.isArray(body.pairs) ? body.pairs.slice(0, 50) : [];
    var routesOut = {};
    for (var rIdx = 0; rIdx < pairs.length; rIdx++) {
      var pair = pairs[rIdx];
      if (!pair || typeof pair !== 'object') continue;
      var pairKey = clampStr_(pair.key, 120);
      var pairOrigin = clampStr_(pair.origin, 300);
      var pairDest = clampStr_(pair.destination, 300);
      if (!pairKey || !pairOrigin || !pairDest) continue;
      try {
        var finder = Maps.newDirectionFinder()
          .setLanguage('pt-BR')
          .setOrigin(pairOrigin)
          .setDestination(pairDest)
          .setMode(Maps.DirectionFinder.Mode.DRIVING);
        var dirs = finder.getDirections();
        if (dirs && dirs.routes && dirs.routes.length > 0 && dirs.routes[0].legs && dirs.routes[0].legs.length > 0) {
          var leg = dirs.routes[0].legs[0];
          var distMeters = (leg.distance && typeof leg.distance.value === 'number') ? leg.distance.value : 0;
          var durSeconds = (leg.duration && typeof leg.duration.value === 'number') ? leg.duration.value : 0;
          routesOut[pairKey] = {
            ok: true,
            distanceKm: Math.round((distMeters / 1000) * 10) / 10,
            durationMin: Math.max(1, Math.round(durSeconds / 60)),
            distanceText: (leg.distance && leg.distance.text) || '',
            durationText: (leg.duration && leg.duration.text) || ''
          };
        } else {
          routesOut[pairKey] = { ok: false, error: 'Rota não encontrada' };
        }
      } catch (mapErr) {
        try { console.error('Erro Maps calc_routes_batch: ' + (mapErr && mapErr.message ? mapErr.message : mapErr)); } catch (eMapLog) {}
        routesOut[pairKey] = { ok: false, error: 'Não foi possível calcular esta rota no momento.' };
      }
    }
    result.routes = routesOut;
    return ContentService.createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  }

  if (body.action === 'test_calendar') {
    if (!getAuthorizedPlanUser_(body.usuarioId || '')) {
      result.success = false;
      result.code = 'AUTH_REQUIRED';
      result.error = 'Sessão não reconhecida. Faça login novamente para testar a agenda.';
      return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
    }
    var resolvedTest = resolveUserCalendar_(body.calendarId);
    if (!resolvedTest.cal) {
      result.success = false;
      result.error = 'Não foi possível acessar o Google Agenda. Autorize o CalendarApp no editor do Apps Script executando a função autorizarGoogleAgenda.';
    } else {
      result.calendarName = resolvedTest.cal.getName();
      result.mode = resolvedTest.mode;
      result.calendarId = resolvedTest.calendarId;
      result.isDirectShared = !!resolvedTest.isDirectShared;
      result.isOwner = !!resolvedTest.isOwner;
      result.sendInvites = (resolvedTest.mode === 'invite');

      if (resolvedTest.mode === 'direct_native') {
        result.message = 'Conectado nativamente à sua conta Google (' + (resolvedTest.cal.getName() || resolvedTest.calendarId) + '). Agendamentos e alterações são gravados instantaneamente na sua Google Agenda.';
      } else if (resolvedTest.mode === 'direct_shared') {
        result.message = 'Conectado com sucesso à agenda compartilhada "' + (resolvedTest.cal.getName() || resolvedTest.calendarId) + '". Gravação e atualização 100% automáticas e diretas.';
      } else {
        result.message = 'Aviso: A agenda ' + (body.calendarId || 'Gmail') + ' ainda não está compartilhada para gravação direta com a conta do servidor.';
      }
    }
    return ContentService.createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  }

  /* ---------- Ações com escrita na planilha (usam ScriptLock) ---------- */
  var lock = LockService.getScriptLock();
  var lockAcquired = false;

  try {
    lockAcquired = lock.tryLock(20000);
    if (!lockAcquired) {
      result.success = false;
      result.error = 'O servidor da planilha está ocupado. Tente novamente em instantes.';
      return ContentService.createTextOutput(JSON.stringify(result))
        .setMimeType(ContentService.MimeType.JSON);
    }

    /* ---------- Contador Anônimo Diário de Acessos na Matriz (_Metricas - LGPD Art. 12) ---------- */
    if (body.action === 'track_access') {
      if (!checkAndIncrementRateLimit_('rl_trk_h', 'global', 1000, 3600)) {
        return ContentService.createTextOutput(JSON.stringify({
          success: false,
          action: 'track_access',
          code: 'RATE_LIMIT',
          error: 'Limite temporário de requisições atingido.'
        })).setMimeType(ContentService.MimeType.JSON);
      }
      try {
        updateMasterMetrics_(SpreadsheetApp.getActiveSpreadsheet(), {
          acessosApp: 1,
          acessosCadastrados: body.isRegistered === true ? 1 : 0
        });
      } catch (eTrack) {}
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        action: 'track_access',
        handled: true
      })).setMimeType(ContentService.MimeType.JSON);
    }

    /* ---------- Recuperação de PIN / Esqueci Minha Senha (Envio de Código por E-mail) ---------- */
    if (body.action === 'request_pin_reset') {
      var reqEmail = clampStr_(String(body.email || body.calendarId || '').trim().toLowerCase(), 254);
      if (!isValidEmail_(reqEmail)) {
        result.success = false;
        result.error = 'Informe um e-mail válido para receber o código de recuperação.';
        return ContentService.createTextOutput(JSON.stringify(result))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var existingReset = readPinResetRecord_(reqEmail);
      if (existingReset && existingReset.sentAt && (Date.now() - existingReset.sentAt) < PIN_RESET_COOLDOWN_MS) {
        var waitSec = Math.ceil((PIN_RESET_COOLDOWN_MS - (Date.now() - existingReset.sentAt)) / 1000);
        result.success = false;
        result.error = 'Aguarde ' + waitSec + ' segundo(s) antes de solicitar um novo código.';
        return ContentService.createTextOutput(JSON.stringify(result))
          .setMimeType(ContentService.MimeType.JSON);
      }
      if (!checkAndIncrementRateLimit_('rl_rst_em_h', reqEmail, 5, 3600) ||
          !checkAndIncrementRateLimit_('rl_rst_em_d', reqEmail, 10, 86400) ||
          !checkAndIncrementRateLimit_('rl_rst_glb_h', 'global', 60, 3600)) {
        result.success = false;
        result.code = 'RATE_LIMIT';
        result.error = 'Muitas solicitações de recuperação de PIN. Tente novamente mais tarde.';
        return ContentService.createTextOutput(JSON.stringify(result))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var masterForReset = SpreadsheetApp.getActiveSpreadsheet();
      var uSheetReset = masterForReset && masterForReset.getSheetByName(SHEET_USUARIOS);
      var foundUser = uSheetReset ? findUserRowByEmail_(uSheetReset, reqEmail) : null;
      if (foundUser && foundUser.uid) {
        if (!checkAndIncrementRateLimit_('rl_mail_glb_d', 'global', 90, 86400)) {
          result.success = false;
          result.code = 'RATE_LIMIT';
          result.error = 'Limite diário de envios de recuperação atingido. Tente novamente amanhã.';
          return ContentService.createTextOutput(JSON.stringify(result))
            .setMimeType(ContentService.MimeType.JSON);
        }
        var recoveryCode = generateRecoveryCode_();
        var codeHash = hashRecoveryCode_(recoveryCode, 'reset:' + reqEmail);
        var nowMs = Date.now();
        writePinResetRecord_(reqEmail, {
          codeHash: codeHash,
          uid: foundUser.uid,
          email: reqEmail,
          sentAt: nowMs,
          expiresAt: nowMs + (PIN_RESET_TTL_SECONDS * 1000),
          attempts: 0
        });
        var rawProfName = clampStr_(foundUser.nome || 'Profissional', 120).replace(/[\r\n]+/g, ' ');
        var safeProfNameHtml = escapeHtml_(rawProfName);
        var plainBody = 'Olá, ' + rawProfName + '!\n\n' +
          'Recebemos uma solicitação para redefinir o PIN de acesso da sua conta Fisioflow.\n\n' +
          'Seu código de verificação (válido por 15 minutos): ' + recoveryCode + '\n\n' +
          'Digite este código no aplicativo e escolha um novo PIN de 6 números.\n\n' +
          'Se você não solicitou esta recuperação, ignore este e-mail com segurança — seu PIN atual permanece inalterado.\n\n' +
          'Equipe Fisioflow';
        var htmlBody = '<div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#FBF3EC;border-radius:16px;border:1px solid #EAD9C9;color:#3A2A20;">' +
          '<h2 style="margin:0 0 8px;color:#8F3F20;font-family:Georgia,serif;">Fisioflow · Recuperação de PIN</h2>' +
          '<p style="font-size:14px;line-height:1.5;margin:0 0 16px;">Olá, <strong>' + safeProfNameHtml + '</strong>! Use o código abaixo no aplicativo para criar um novo PIN de acesso de 6 números:</p>' +
          '<div style="background:#FFFFFF;border:2px solid #B5542E;border-radius:12px;padding:16px;text-align:center;font-size:30px;font-weight:700;letter-spacing:8px;color:#8F3F20;font-family:monospace;">' + recoveryCode + '</div>' +
          '<p style="font-size:12px;color:#8A6F5E;margin:14px 0 0;line-height:1.45;">Este código expira em <strong>15 minutos</strong> e só pode ser usado uma vez. Se você não pediu esta recuperação, pode ignorar este e-mail.</p>' +
          '</div>';
        try {
          MailApp.sendEmail({
            to: reqEmail,
            subject: 'Fisioflow — Código para redefinir seu PIN de acesso',
            body: plainBody,
            htmlBody: htmlBody
          });
        } catch (mailErr) {
          try { console.error('Erro MailApp request_pin_reset: ' + (mailErr && mailErr.message ? mailErr.message : mailErr)); } catch (eMailLog) {}
          clearPinResetRecord_(reqEmail);
          result.success = false;
          result.error = 'Não foi possível enviar o e-mail de recuperação neste momento. Tente novamente em instantes.';
          return ContentService.createTextOutput(JSON.stringify(result))
            .setMimeType(ContentService.MimeType.JSON);
        }
      }
      // Resposta neutra (anti-enumeração de e-mails)
      result.sent = true;
      result.message = 'Se este e-mail estiver cadastrado no Fisioflow, enviamos um código de 6 dígitos para sua caixa de entrada (válido por 15 minutos).';
      return ContentService.createTextOutput(JSON.stringify(result))
        .setMimeType(ContentService.MimeType.JSON);
    }

    /* ---------- Confirmação do Código de Recuperação e Redefinição do PIN (6 dígitos) ---------- */
    if (body.action === 'confirm_pin_reset') {
      var confEmail = clampStr_(String(body.email || body.calendarId || '').trim().toLowerCase(), 254);
      var confCode = normalizeAccessPin_(body.code);
      var confNewPin = normalizeAccessPin_(body.newPin || body.pin);
      if (!isValidEmail_(confEmail)) {
        result.success = false;
        result.error = 'Informe o e-mail cadastrado na sua conta.';
        return ContentService.createTextOutput(JSON.stringify(result))
          .setMimeType(ContentService.MimeType.JSON);
      }
      if (!/^\d{6}$/.test(confCode)) {
        result.success = false;
        result.error = 'Informe o código de 6 dígitos enviado para o seu e-mail.';
        return ContentService.createTextOutput(JSON.stringify(result))
          .setMimeType(ContentService.MimeType.JSON);
      }
      if (!isValidAccessPin_(confNewPin)) {
        result.success = false;
        result.error = 'O novo PIN de acesso deve conter exatamente 6 dígitos numéricos.';
        return ContentService.createTextOutput(JSON.stringify(result))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var recReset = readPinResetRecord_(confEmail);
      if (!recReset || !recReset.codeHash || Date.now() > recReset.expiresAt) {
        clearPinResetRecord_(confEmail);
        result.success = false;
        result.error = 'Código expirado ou inválido. Solicite um novo código de recuperação por e-mail.';
        return ContentService.createTextOutput(JSON.stringify(result))
          .setMimeType(ContentService.MimeType.JSON);
      }
      if ((recReset.attempts || 0) >= PIN_RESET_MAX_ATTEMPTS) {
        clearPinResetRecord_(confEmail);
        result.success = false;
        result.error = 'Muitas tentativas incorretas. Solicite um novo código de recuperação por e-mail.';
        return ContentService.createTextOutput(JSON.stringify(result))
          .setMimeType(ContentService.MimeType.JSON);
      }
      if (hashRecoveryCode_(confCode, 'reset:' + confEmail) !== recReset.codeHash) {
        recReset.attempts = (recReset.attempts || 0) + 1;
        if (recReset.attempts >= PIN_RESET_MAX_ATTEMPTS) {
          clearPinResetRecord_(confEmail);
          result.success = false;
          result.error = 'Código incorreto e limite de tentativas atingido. Solicite um novo código por e-mail.';
        } else {
          writePinResetRecord_(confEmail, recReset);
          result.success = false;
          result.error = 'Código de verificação incorreto. Confira os 6 dígitos enviados ao seu e-mail.';
        }
        return ContentService.createTextOutput(JSON.stringify(result))
          .setMimeType(ContentService.MimeType.JSON);
      }

      var masterConf = SpreadsheetApp.getActiveSpreadsheet();
      var uSheetConf = masterConf && masterConf.getSheetByName(SHEET_USUARIOS);
      var userConf = uSheetConf ? findUserRowByEmail_(uSheetConf, confEmail) : null;
      if (!userConf || !userConf.uid || userConf.uid !== recReset.uid) {
        clearPinResetRecord_(confEmail);
        result.success = false;
        result.error = 'Conta não localizada para redefinir o PIN.';
        return ContentService.createTextOutput(JSON.stringify(result))
          .setMimeType(ContentService.MimeType.JSON);
      }

      ensureHeaders_(uSheetConf, USUARIOS_HEADERS);
      uSheetConf.getRange(userConf.rowIdx, 9).setValue(hashAccessPin_(confNewPin, userConf.uid));
      uSheetConf.getRange(userConf.rowIdx, 8).setValue(new Date());
      try { SpreadsheetApp.flush(); } catch (eConfFlush) {}
      clearPinResetRecord_(confEmail);
      resetPinFailures_(confEmail);
      resetPinFailures_(userConf.uid);

      var userProfile = {
        nome: userConf.nome,
        documento: userConf.documento,
        email: confEmail,
        telefone: '',
        enderecoBase: '',
        carKmPerLiter: 12,
        gasPrice: 5.80
      };
      if (userConf.spreadsheetId) {
        try {
          var openedSs = SpreadsheetApp.openById(userConf.spreadsheetId);
          _currentSS_ = openedSs;
          var savedCfg = getConfigObject_();
          if (savedCfg.NomeProfissional) userProfile.nome = savedCfg.NomeProfissional;
          if (savedCfg.Documento) userProfile.documento = savedCfg.Documento;
          if (savedCfg.Telefone) userProfile.telefone = savedCfg.Telefone;
          if (savedCfg.EnderecoBase) userProfile.enderecoBase = savedCfg.EnderecoBase;
          if (savedCfg.ConsumoKmL) userProfile.carKmPerLiter = parseFloat(savedCfg.ConsumoKmL) || 12;
          if (savedCfg.PrecoGasolina) userProfile.gasPrice = parseFloat(savedCfg.PrecoGasolina) || 5.80;
        } catch (eOpenConf) {}
      }

      result.usuarioId = userConf.uid;
      result.hasPin = true;
      result.spreadsheetId = userConf.spreadsheetId;
      result.spreadsheetUrl = userConf.spreadsheetUrl;
      result.profile = userProfile;
      result.message = 'PIN de 6 dígitos redefinido com sucesso!';
      return ContentService.createTextOutput(JSON.stringify(result))
        .setMimeType(ContentService.MimeType.JSON);
    }

    /* ---------- Registro/Login em Modo Drive do Usuário (ZERO planilha criada no Drive do dev) ---------- */
    // Ações sensíveis do fluxo user_drive exigem confirmação do PIN atual.
    function normalizeUserDriveSheetId_(value) {
      var id = String(value || '').trim();
      return /^[A-Za-z0-9_-]{20,}$/.test(id) ? id : '';
    }

    function requireCurrentPinOrFail_(resultObj, row, rawPin) {
      var uid = String(row[0] || '').trim();
      var savedHash = String(row[8] || '').trim();
      var pin = normalizeAccessPin_(rawPin);
      if (!savedHash) {
        resultObj.success = false;
        resultObj.requiresPin = true;
        resultObj.error = 'Defina um PIN de acesso antes de continuar.';
        return false;
      }
      assertPinNotLocked_(uid);
      if (!pin || !verifyAccessPin_(pin, uid, savedHash)) {
        recordPinFailure_(uid);
        resultObj.success = false;
        resultObj.requiresPin = true;
        resultObj.error = 'PIN incorreto. Confirme seu PIN de 6 dígitos para continuar.';
        return false;
      }
      resetPinFailures_(uid);
      return true;
    }

    if (body.action === 'register_user' && String(body.storageMode || '').trim().toLowerCase() === 'user_drive') {
      if (!checkAndIncrementRateLimit_('rl_reg_glb_h', 'global', 200, 3600)) {
        result.success = false;
        result.code = 'RATE_LIMIT';
        result.error = 'Muitas solicitações de acesso no momento. Tente novamente em instantes.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      var uSheetUd = getOrCreateMasterUsersSheet_();
      if (!uSheetUd) {
        result.success = false;
        result.error = 'Planilha matriz indisponível no momento.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      var udEmail = clampStr_(String(body.email || body.calendarId || '').trim().toLowerCase(), 254);
      var udNome = clampStr_(String(body.nome || body.providerName || '').trim(), 200);
      var udDoc = clampStr_(String(body.documento || body.providerDoc || '').trim(), 80);
      var udRawPin = normalizeAccessPin_(body.pin);
      var udRawUid = clampStr_(String(body.usuarioId || '').trim(), 120);
      var udOnlyExisting = !!body.onlyExisting;
      var udOnlyNew = !!body.onlyNew;

      if (!isValidEmail_(udEmail)) {
        result.success = false;
        result.error = 'Informe um e-mail válido do Google.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      if (!checkAndIncrementRateLimit_('rl_reg_em_h', udEmail, 30, 3600)) {
        result.success = false;
        result.code = 'RATE_LIMIT';
        result.error = 'Muitas tentativas para este e-mail. Aguarde antes de tentar novamente.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }

      var existingRec = findMasterUserRow_(uSheetUd, udRawUid, udEmail, true);
      if (existingRec) {
        if (udOnlyNew && !existingRec.matchedByExactUid) {
          throw new Error('EMAIL_ALREADY_EXISTS:Este e-mail já possui uma conta cadastrada no FisioFlow. Use a opção Login para entrar com sua senha de 6 dígitos.');
        }
        var er = existingRec.row;
        var erUid = String(er[0] || '').trim();
        var erPinHash = String(er[8] || '').trim();
        if (!existingRec.matchedByExactUid && erPinHash) {
          var udLockScope = udEmail || erUid;
          assertPinNotLocked_(udLockScope);
          if (!udRawPin) {
            throw new Error('PIN_REQUIRED:Esta conta é protegida por PIN. Informe seu PIN de acesso.');
          }
          if (!verifyAccessPin_(udRawPin, erUid, erPinHash)) {
            var failCntUd = recordPinFailure_(udLockScope);
            if (failCntUd >= PIN_MAX_ATTEMPTS) {
              throw new Error('PIN_LOCKED:Muitas tentativas incorretas de PIN. Por segurança, aguarde 15 minutos antes de tentar novamente.');
            }
            throw new Error('PIN_INVALID:PIN incorreto. Verifique sua senha de 6 dígitos e tente novamente.');
          }
          resetPinFailures_(udLockScope);
          if (String(erPinHash).indexOf('pbkdf2_sha256$') !== 0 || String(erPinHash).split('$').length < 4) {
            try {
              erPinHash = hashAccessPin_(udRawPin, erUid);
              uSheetUd.getRange(existingRec.rowIdx, 9).setValue(erPinHash);
            } catch (eUpgradeUdPin) {}
          }
        } else if (!erPinHash) {
          // Conta legada sem PIN: não permite definir o PIN direto no login.
          // Exige confirmação de posse do e-mail via request_pin_reset / confirm_pin_reset.
          throw new Error('PIN_SETUP_REQUIRED:Esta conta ainda não tem PIN. Use "Esqueci minha senha" para receber um código no e-mail cadastrado e definir seu PIN com segurança.');
        }

        // Detecta usuário pioneiro (tinha planilha legada no Drive antigo) -> libera Premium vitalício e sinaliza migração
        var erLegacySheetId = String(er[13] || er[4] || '').trim();
        var erUserDriveId = String(er[12] || '').trim();
        var erMigStatus = String(er[14] || '').trim();
        var erNeedsMigration = !!(erLegacySheetId && !erUserDriveId && erMigStatus !== 'migrated');
        var erRawPlan = String(er[9] || '').trim().toLowerCase();
        var erRawPlanUntil = er[10] || '';
        if (erNeedsMigration && erRawPlan !== 'pro') {
          erRawPlan = 'pro';
          erRawPlanUntil = '';
          try {
            uSheetUd.getRange(existingRec.rowIdx, 10, 1, 2).setValues([['pro', '']]);
            if (!String(er[13] || '').trim()) uSheetUd.getRange(existingRec.rowIdx, 14).setValue(erLegacySheetId);
            if (!erMigStatus) uSheetUd.getRange(existingRec.rowIdx, 15).setValue('pending');
          } catch (eFound) {}
        }
        try { uSheetUd.getRange(existingRec.rowIdx, 8).setValue(new Date()); } catch (eAcc) {}
        var erRowForPlan = er.slice();
        erRowForPlan[9] = erRawPlan || 'free';
        erRowForPlan[10] = erRawPlanUntil || '';
        var resolvedUdPlan = getEffectiveUserPlanFromRow_(erRowForPlan);
        var resolvedUdBase = normalizeUserPlan_(erRawPlan || 'free', erRawPlanUntil);
        result.usuarioId = erUid;
        result.hasPin = !!erPinHash;
        result.plan = resolvedUdPlan.plan;
        result.planUntil = resolvedUdPlan.planUntil;
        result.planSource = resolvedUdPlan.source;
        result.basePlan = resolvedUdBase.plan;
        result.basePlanUntil = resolvedUdBase.planUntil;
        result.playSku = resolvedUdPlan.playSku || '';
        result.playUntil = resolvedUdPlan.playUntil || '';
        result.playVerifiedAt = resolvedUdPlan.playVerifiedAt || '';
        result.freePatientLimit = FREE_PLAN_MAX_ACTIVE_PATIENTS;
        result.storageMode = erUserDriveId ? 'user_drive' : (erNeedsMigration ? 'legacy_master' : 'user_drive');
        result.userDriveSheetId = erUserDriveId;
        result.spreadsheetUrl = String(er[5] || '').trim();
        result.needsMigration = erNeedsMigration;
        result.migrationStatus = erMigStatus || (erNeedsMigration ? 'pending' : 'none');
        result.isFoundingUser = !!(erLegacySheetId);
        result.config = {
          NomeProfissional: String(er[2] || udNome || '').trim(),
          Documento: String(er[3] || udDoc || '').trim(),
          EmailGoogle: String(er[1] || udEmail || '').trim()
        };
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }

      if (udOnlyExisting) {
        result.success = false;
        result.needsRegistration = true;
        result.error = 'Nenhuma conta encontrada para este e-mail. Confira a digitação ou toque em "Primeiro acesso" para criar sua conta.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }

      if (!isValidAccessPin_(udRawPin)) {
        throw new Error('PIN_INVALID:O PIN de acesso deve conter exatamente 6 dígitos numéricos.');
      }
      if (!checkAndIncrementRateLimit_('rl_reg_new_h', 'global', 80, 3600)) {
        result.success = false;
        result.code = 'RATE_LIMIT';
        result.error = 'Limite temporário de novos cadastros atingido. Tente novamente mais tarde.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      var newUdUid = (udRawUid && udRawUid.indexOf('@') === -1) ? udRawUid : generateSecureUsuarioId_();
      var newUdPinHash = hashAccessPin_(udRawPin, newUdUid);
      var nowUd = new Date();
      // Grava APENAS metadados leves de conta (Nome, Email, Documento, PinHash, Plano=free) — ZERO planilha no Drive do dev!
      uSheetUd.appendRow([
        newUdUid, sanitizeSpreadsheetCell_(udEmail), sanitizeSpreadsheetCell_(udNome), sanitizeSpreadsheetCell_(udDoc), '', '',
        nowUd, nowUd, newUdPinHash, 'free', '',
        'user_drive', '', '', 'none'
      ]);
      try { SpreadsheetApp.flush(); } catch (eFlushUd) {}
      try { updateMasterMetrics_(SpreadsheetApp.getActiveSpreadsheet(), { novosCadastros: 1 }); } catch (eMetUd) {}
      result.usuarioId = newUdUid;
      result.hasPin = true;
      result.plan = 'free';
      result.planUntil = '';
      result.planSource = 'free';
      result.basePlan = 'free';
      result.basePlanUntil = '';
      result.playSku = '';
      result.playUntil = '';
      result.playVerifiedAt = '';
      result.freePatientLimit = FREE_PLAN_MAX_ACTIVE_PATIENTS;
      result.storageMode = 'user_drive';
      result.userDriveSheetId = '';
      result.spreadsheetUrl = '';
      result.needsDriveSetup = true;
      result.needsMigration = false;
      result.migrationStatus = 'none';
      result.config = {
        NomeProfissional: udNome,
        Documento: udDoc,
        EmailGoogle: udEmail,
        Telefone: String(body.contato || body.telefone || '').trim(),
        EnderecoBase: String(body.enderecoBase || body.homeAddress || '').trim(),
        ConsumoKmL: String(body.carKmPerLiter || '12'),
        PrecoGasolina: String(body.gasPrice || '5.80')
      };
      return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
    }

    /* ---------- Vincular Planilha Criada no Google Drive Pessoal do Usuário ---------- */
    if (body.action === 'link_user_drive_sheet') {
      var uSheetLnk = getOrCreateMasterUsersSheet_();
      var recLnk = findMasterUserRow_(uSheetLnk, body.usuarioId || '', '', false);
      if (!recLnk) {
        result.success = false;
        result.needsRegistration = true;
        result.error = 'Conta não localizada para vincular planilha do Drive.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      if (!requireCurrentPinOrFail_(result, recLnk.row, body.currentPin || body.pin)) {
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      var legacyLinkId = String(recLnk.row[13] || recLnk.row[4] || '').trim();
      var userDriveLinkId = String(recLnk.row[12] || '').trim();
      var migrationLinkStatus = String(recLnk.row[14] || '').trim();
      if (legacyLinkId && !userDriveLinkId && migrationLinkStatus !== 'migrated') {
        result.success = false;
        result.error = 'Sua conta antiga precisa concluir a migração assistida para o seu Google Drive antes de vincular uma nova planilha.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      var newUdSheetId = normalizeUserDriveSheetId_(body.userDriveSheetId);
      if (!newUdSheetId) {
        result.success = false;
        result.error = 'ID da planilha do Google Drive inválido.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      var newUdSheetUrl = 'https://docs.google.com/spreadsheets/d/' + newUdSheetId + '/edit';
      uSheetLnk.getRange(recLnk.rowIdx, 6).setValue(newUdSheetUrl);
      uSheetLnk.getRange(recLnk.rowIdx, 8).setValue(new Date());
      uSheetLnk.getRange(recLnk.rowIdx, 12, 1, 2).setValues([['user_drive', newUdSheetId]]);
      try { SpreadsheetApp.flush(); } catch (eFlLnk) {}
      result.storageMode = 'user_drive';
      result.userDriveSheetId = newUdSheetId;
      result.spreadsheetUrl = newUdSheetUrl;
      return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
    }

    /* ---------- Exportar Dados Legados para Migração ao Drive Pessoal do Usuário ---------- */
    if (body.action === 'export_legacy_data') {
      var uSheetExp = getOrCreateMasterUsersSheet_();
      var recExp = findMasterUserRow_(uSheetExp, body.usuarioId || '', '', false);
      if (!recExp) {
        result.success = false;
        result.needsRegistration = true;
        result.error = 'Conta não localizada para migração.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      if (!requireCurrentPinOrFail_(result, recExp.row, body.currentPin || body.pin)) {
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      var legIdExp = String(recExp.row[13] || recExp.row[4] || '').trim();
      if (!legIdExp) {
        result.success = false;
        result.error = 'Nenhuma planilha legada encontrada para migrar nesta conta.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      var legSs = SpreadsheetApp.openById(legIdExp);
      var prevExpSs = _currentSS_;
      _currentSS_ = legSs;
      try {
        var expPac = sheetToObjects_(getPacSheet_()).filter(function(p) {
          return !isInvalidPatientName_(p.Nome) && !isInvalidOptionalName_(p.NomeFantasia);
        });
        var expAtend = sheetToObjects_(getAtendSheet_());
        var expEvo = sheetToObjects_(getEvoSheet_());
        var expAgend = sheetToObjects_(getAgendSheet_()).filter(function(a) { return a && a.ID && a.Data; });
        var expCfg = getConfigObject_();
        result.legacySpreadsheetId = legIdExp;
        result.configuracao = expCfg;
        result.pacientes = expPac;
        result.atendimentos = expAtend;
        result.evolucoes = expEvo;
        result.agendamentos = expAgend;
        result.counts = {
          pacientes: expPac.length,
          atendimentos: expAtend.length,
          evolucoes: expEvo.length,
          agendamentos: expAgend.length
        };
      } finally {
        _currentSS_ = prevExpSs;
      }
      return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
    }

    /* ---------- Confirmar Conclusão da Migração para o Drive do Usuário ---------- */
    if (body.action === 'confirm_legacy_migration') {
      var uSheetMig = getOrCreateMasterUsersSheet_();
      var recMig = findMasterUserRow_(uSheetMig, body.usuarioId || '', '', false);
      if (!recMig) {
        result.success = false;
        result.needsRegistration = true;
        result.error = 'Conta não localizada para confirmar migração.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      if (!requireCurrentPinOrFail_(result, recMig.row, body.currentPin || body.pin)) {
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      var migNewSheetId = normalizeUserDriveSheetId_(body.userDriveSheetId);
      if (!migNewSheetId) {
        result.success = false;
        result.error = 'Informe um ID válido da nova planilha criada no seu Google Drive.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      var migNewSheetUrl = 'https://docs.google.com/spreadsheets/d/' + migNewSheetId + '/edit';
      var oldLegId = String(recMig.row[13] || recMig.row[4] || '').trim();
      var migUserDriveId = String(recMig.row[12] || '').trim();
      var migStatusAtual = String(recMig.row[14] || '').trim();
      // Só contas legadas com migração pendente podem concluir a migração e receber o Premium Pioneiro.
      // Isso impede que uma conta Free nova chame o endpoint diretamente e se autopromova.
      if (!oldLegId || migUserDriveId || migStatusAtual === 'migrated') {
        result.success = false;
        result.error = 'Esta conta não possui migração pendente. O Premium Pioneiro é liberado apenas para contas antigas durante a migração para o seu Google Drive.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      // Desvincula a planilha antiga do ponteiro ativo, preserva LegacySheetId para auditoria, ativa Premium Pioneiro e marca migrated
      uSheetMig.getRange(recMig.rowIdx, 5, 1, 2).setValues([['', migNewSheetUrl]]);
      uSheetMig.getRange(recMig.rowIdx, 8).setValue(new Date());
      uSheetMig.getRange(recMig.rowIdx, 10, 1, 2).setValues([['pro', '']]);
      uSheetMig.getRange(recMig.rowIdx, 12, 1, 4).setValues([['user_drive', migNewSheetId, oldLegId, 'migrated']]);
      try { SpreadsheetApp.flush(); } catch (eFlMig) {}
      // Após copiar os dados para o Drive do próprio usuário, a cópia legada não deve permanecer acessível ao desenvolvedor.
      var legacyTrashOk = false;
      if (oldLegId && oldLegId !== migNewSheetId) {
        try {
          var oldLegFile = DriveApp.getFileById(oldLegId);
          if (oldLegFile && !oldLegFile.isTrashed()) {
            oldLegFile.setTrashed(true);
            legacyTrashOk = true;
          }
        } catch (eMigTrash) {}
      }
      result.legacySheetTrashed = legacyTrashOk;
      result.migrated = true;
      result.plan = 'pro';
      result.storageMode = 'user_drive';
      result.userDriveSheetId = migNewSheetId;
      result.spreadsheetUrl = migNewSheetUrl;
      result.migrationStatus = 'migrated';
      return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
    }

    /* ---------- Atualização de PIN / Exclusão LGPD / Ativação de Plano (compatível com user_drive sem planilha no Drive do dev) ---------- */
    if (body.action === 'update_pin' || body.action === 'delete_account' || body.action === 'activate_plan_purchase') {
      var uSheetAcct = getOrCreateMasterUsersSheet_();
      var recAcct = findMasterUserRow_(uSheetAcct, body.usuarioId || '', '', false);
      if (recAcct && !String(recAcct.row[4] || '').trim()) {
        var acctRowIdx = recAcct.rowIdx;
        var acctCanonicalUid = String(recAcct.row[0] || '').trim();
        var acctSavedHash = String(recAcct.row[8] || '').trim();
        if (body.action === 'update_pin') {
          var newPinUd = normalizeAccessPin_(body.newPin || body.pin);
          var curPinUd = normalizeAccessPin_(body.currentPin);
          if (!isValidAccessPin_(newPinUd)) {
            result.success = false;
            result.error = 'O PIN de acesso deve conter exatamente 6 dígitos numéricos.';
            return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
          }
          if (acctSavedHash) {
            assertPinNotLocked_(acctCanonicalUid);
            if (!curPinUd || !verifyAccessPin_(curPinUd, acctCanonicalUid, acctSavedHash)) {
              recordPinFailure_(acctCanonicalUid);
              result.success = false;
              result.requiresPin = true;
              result.error = 'PIN atual incorreto. Informe o PIN atual para alterá-lo.';
              return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
            }
            resetPinFailures_(acctCanonicalUid);
          }
          uSheetAcct.getRange(acctRowIdx, 9).setValue(hashAccessPin_(newPinUd, acctCanonicalUid));
          try { SpreadsheetApp.flush(); } catch (eP1) {}
          result.hasPin = true;
          result.message = 'PIN de acesso salvo com sucesso!';
          return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
        }
        if (body.action === 'delete_account') {
          var delPinUd = normalizeAccessPin_(body.pin || body.currentPin);
          if (acctSavedHash) {
            assertPinNotLocked_(acctCanonicalUid);
            if (!delPinUd || !verifyAccessPin_(delPinUd, acctCanonicalUid, acctSavedHash)) {
              recordPinFailure_(acctCanonicalUid);
              result.success = false;
              result.requiresPin = true;
              result.error = 'PIN incorreto. Confirme seu PIN atual para excluir a conta.';
              return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
            }
            resetPinFailures_(acctCanonicalUid);
          }
          uSheetAcct.deleteRow(acctRowIdx);
          try { SpreadsheetApp.flush(); } catch (eD1) {}
          try { updateMasterMetrics_(SpreadsheetApp.getActiveSpreadsheet(), { exclusoesLgpd: 1 }); } catch (eM1) {}
          result.deleted = true;
          result.spreadsheetTrashed = false;
          result.message = 'Conta desvinculada com sucesso conforme LGPD. Sua planilha pessoal no Google Drive permanece sob seu controle.';
          return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
        }
        if (body.action === 'activate_plan_purchase') {
          var expSecUd = '';
          try {
            var pSecUd = PropertiesService.getScriptProperties();
            expSecUd = String((pSecUd && pSecUd.getProperty('FISIOFLOW_BILLING_SECRET')) || '').trim();
          } catch (eS1) {}
          var provSecUd = String(body.billingSecret || '').trim();
          if (!expSecUd || expSecUd.length < 32 || !provSecUd || provSecUd !== expSecUd) {
            result.success = false;
            result.error = 'Assinatura não autorizada: requer validação segura de compra no servidor.';
            return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
          }
          var tPlanUd = String(body.plan || 'pro').trim().toLowerCase() === 'pro' ? 'pro' : 'free';
          var tUntilUd = String(body.planUntil || '').trim();
          uSheetAcct.getRange(acctRowIdx, 10, 1, 2).setValues([[tPlanUd, tUntilUd]]);
          try { SpreadsheetApp.flush(); } catch (ePl1) {}
          result.plan = tPlanUd;
          result.planUntil = tUntilUd;
          return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
        }
      }
    }

    /* ---------- Verificação Server-Side de Assinatura Google Play ---------- */
    if (body.action === 'verify_play_purchase') {
      var vpUid = String(body.usuarioId || '').trim();
      var vpProduct = String(body.productId || body.sku || '').trim();
      var vpToken = String(body.purchaseToken || '').trim();
      var vpPackage = String(body.packageName || FISIOFLOW_PLAY_PACKAGE_NAME).trim();
      if (!vpUid) {
        result.success = false;
        result.code = 'AUTH_REQUIRED';
        result.error = 'Sessão não reconhecida. Faça login novamente para confirmar a assinatura.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      if (vpPackage !== FISIOFLOW_PLAY_PACKAGE_NAME ||
          (vpProduct !== FISIOFLOW_PLAY_SKU_MONTHLY && vpProduct !== FISIOFLOW_PLAY_SKU_ANNUAL)) {
        result.success = false;
        result.code = 'INVALID_PRODUCT';
        result.error = 'Produto ou pacote de assinatura inválido.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      if (!vpToken || vpToken.length > 8192) {
        result.success = false;
        result.code = 'INVALID_PURCHASE_TOKEN';
        result.error = 'Token de compra inválido.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      var uSheetVp = getOrCreateMasterUsersSheet_();
      var recVp = findMasterUserRow_(uSheetVp, vpUid, '', false);
      if (!recVp) {
        result.success = false;
        result.code = 'AUTH_REQUIRED';
        result.error = 'Conta não localizada para confirmar a assinatura.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      if (!checkPlayVerifyRateLimit_(vpUid)) {
        result.success = false;
        result.code = 'PLAY_VERIFY_RATE_LIMIT';
        result.error = 'Muitas verificações de assinatura em pouco tempo. Tente novamente mais tarde.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      var vpRes = verifyGooglePlaySubscription_(vpPackage, vpProduct, vpToken);
      if (!vpRes.ok) {
        result.success = false;
        result.code = vpRes.code || 'PLAY_VERIFICATION_FAILED';
        result.error = vpRes.error || 'Não foi possível confirmar a assinatura na Google Play.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      var vpActive = !!vpRes.active;
      var vpUntil = vpActive ? String(vpRes.until || '') : '';
      var vpHash = sha256Hex_(vpToken);
      // Evita que a mesma compra seja vinculada a duas contas diferentes.
      var vpRows = uSheetVp.getDataRange().getValues();
      for (var vpi = 1; vpi < vpRows.length; vpi++) {
        var otherUid = String(vpRows[vpi][0] || '').trim();
        var otherHash = String(vpRows[vpi][17] || '').trim();
        if (otherHash && otherHash === vpHash && otherUid && otherUid !== vpUid) {
          result.success = false;
          result.code = 'PLAY_TOKEN_ALREADY_USED';
          result.error = 'Esta assinatura já está vinculada a outra conta. Use a conta que realizou a compra.';
          return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
        }
      }
      var vpNow = new Date().toISOString();
      uSheetVp.getRange(recVp.rowIdx, 16, 1, 4).setValues([[vpProduct, vpUntil, vpHash, vpNow]]);
      try { SpreadsheetApp.flush(); } catch (eVpFlush) {}
      var vpUpdatedRow = recVp.row.slice();
      vpUpdatedRow[15] = vpProduct;
      vpUpdatedRow[16] = vpUntil;
      vpUpdatedRow[17] = vpHash;
      vpUpdatedRow[18] = vpNow;
      var vpPlan = getEffectiveUserPlanFromRow_(vpUpdatedRow);
      var vpBase = normalizeUserPlan_(vpUpdatedRow[9], vpUpdatedRow[10]);
      result.subscriptionActive = vpActive;
      result.acknowledged = !!vpRes.acknowledged;
      result.playSku = vpActive ? vpProduct : '';
      result.playUntil = vpActive ? vpUntil : '';
      result.playVerifiedAt = vpNow;
      result.plan = vpPlan.plan;
      result.planUntil = vpPlan.planUntil;
      result.planSource = vpPlan.source;
      result.basePlan = vpBase.plan;
      result.basePlanUntil = vpBase.planUntil;
      return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
    }

    var isRegisterAction = (body.action === 'register_user');
    var onlyExisting = !!(isRegisterAction && body.onlyExisting);
    var onlyNew = !!(isRegisterAction && body.onlyNew);
    var usuarioId = isRegisterAction ? (body.usuarioId || body.email || '') : (body.usuarioId || '');
    if (isRegisterAction) {
      if (!checkAndIncrementRateLimit_('rl_reg_glb_h', 'global', 200, 3600)) {
        result.success = false;
        result.code = 'RATE_LIMIT';
        result.error = 'Muitas solicitações de acesso no momento. Tente novamente em instantes.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      var regEmScope = String(body.email || body.calendarId || (String(usuarioId).indexOf('@') > -1 ? usuarioId : '') || '').trim().toLowerCase();
      if (regEmScope && !isValidEmail_(regEmScope)) {
        result.success = false;
        result.error = 'Informe um e-mail válido.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      if (regEmScope && !checkAndIncrementRateLimit_('rl_reg_em_h', regEmScope, 30, 3600)) {
        result.success = false;
        result.code = 'RATE_LIMIT';
        result.error = 'Muitas tentativas para este e-mail. Aguarde antes de tentar novamente.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
    }
    var targetSs = resolveSpreadsheet_(usuarioId, body, {
      allowCreate: isRegisterAction && !onlyExisting,
      allowEmailLookup: isRegisterAction,
      onlyNew: onlyNew
    });
    if (!targetSs) {
      result.success = false;
      result.needsRegistration = true;
      result.error = onlyExisting
        ? 'Nenhuma conta encontrada para este e-mail. Confira a digitação ou toque em "Primeiro Acesso" para criar sua conta.'
        : 'Conta ainda não registrada ou identificador inválido. Faça login com e-mail e PIN para vincular sua planilha.';
      return ContentService.createTextOutput(JSON.stringify(result))
        .setMimeType(ContentService.MimeType.JSON);
    }
    _currentSS_ = targetSs;
    result.spreadsheetUrl = _currentSS_.getUrl();

    /* ---------- Atualização / Definição do PIN de Acesso ---------- */
    if (body.action === 'update_pin') {
      var newPin = normalizeAccessPin_(body.newPin || body.pin);
      var currentPin = normalizeAccessPin_(body.currentPin);
      if (!isValidAccessPin_(newPin)) {
        result.success = false;
        result.error = 'O PIN de acesso deve conter exatamente 6 dígitos numéricos.';
        return ContentService.createTextOutput(JSON.stringify(result))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var masterForPin = SpreadsheetApp.getActiveSpreadsheet();
      var uSheetPin = masterForPin && masterForPin.getSheetByName(SHEET_USUARIOS);
      if (!uSheetPin) {
        result.success = false;
        result.error = 'Tabela de usuários não localizada.';
        return ContentService.createTextOutput(JSON.stringify(result))
          .setMimeType(ContentService.MimeType.JSON);
      }
      ensureHeaders_(uSheetPin, USUARIOS_HEADERS);
      var pinRows = uSheetPin.getDataRange().getValues();
      var pinUpdated = false;
      var targetUidLow = String(_activeResolvedUserId_ || usuarioId || '').trim().toLowerCase();
      for (var pi = 1; pi < pinRows.length; pi++) {
        if (String(pinRows[pi][0] || '').trim().toLowerCase() === targetUidLow) {
          var savedHash = String(pinRows[pi][8] || '').trim();
          var canonicalUid = String(pinRows[pi][0] || '').trim();
          if (savedHash) {
            assertPinNotLocked_(canonicalUid);
            if (!currentPin || !verifyAccessPin_(currentPin, canonicalUid, savedHash)) {
              recordPinFailure_(canonicalUid);
              result.success = false;
              result.requiresPin = true;
              result.error = 'PIN atual incorreto. Informe o PIN atual para alterá-lo.';
              return ContentService.createTextOutput(JSON.stringify(result))
                .setMimeType(ContentService.MimeType.JSON);
            }
            resetPinFailures_(canonicalUid);
          }
          uSheetPin.getRange(pi + 1, 9).setValue(hashAccessPin_(newPin, canonicalUid));
          try { SpreadsheetApp.flush(); } catch(ePinFlush){}
          pinUpdated = true;
          break;
        }
      }
      if (!pinUpdated) {
        result.success = false;
        result.error = 'Usuário não encontrado para atualizar o PIN.';
        return ContentService.createTextOutput(JSON.stringify(result))
          .setMimeType(ContentService.MimeType.JSON);
      }
      result.hasPin = true;
      result.message = 'PIN de acesso salvo com sucesso!';
      return ContentService.createTextOutput(JSON.stringify(result))
        .setMimeType(ContentService.MimeType.JSON);
    }

    /* ---------- Exclusão de Conta e Desvinculação (LGPD Art. 18) ---------- */
    if (body.action === 'delete_account') {
      var delPin = normalizeAccessPin_(body.pin || body.currentPin);
      var masterForDel = SpreadsheetApp.getActiveSpreadsheet();
      var uSheetDel = masterForDel && masterForDel.getSheetByName(SHEET_USUARIOS);
      if (!uSheetDel) {
        result.success = false;
        result.error = 'Registro da conta não localizado.';
        return ContentService.createTextOutput(JSON.stringify(result))
          .setMimeType(ContentService.MimeType.JSON);
      }
      ensureHeaders_(uSheetDel, USUARIOS_HEADERS);
      var delRows = uSheetDel.getDataRange().getValues();
      var targetDelUidLow = String(_activeResolvedUserId_ || usuarioId || '').trim().toLowerCase();
      var delRowIdx = -1;
      var delSheetId = '';
      for (var di = 1; di < delRows.length; di++) {
        if (String(delRows[di][0] || '').trim().toLowerCase() === targetDelUidLow) {
          var delCanonicalUid = String(delRows[di][0] || '').trim();
          var delSavedHash = String(delRows[di][8] || '').trim();
          if (delSavedHash) {
            assertPinNotLocked_(delCanonicalUid);
            if (!delPin || !verifyAccessPin_(delPin, delCanonicalUid, delSavedHash)) {
              recordPinFailure_(delCanonicalUid);
              result.success = false;
              result.requiresPin = true;
              result.error = 'PIN incorreto. Confirme seu PIN atual para excluir a conta.';
              return ContentService.createTextOutput(JSON.stringify(result))
                .setMimeType(ContentService.MimeType.JSON);
            }
            resetPinFailures_(delCanonicalUid);
          }
          delRowIdx = di + 1;
          delSheetId = String(delRows[di][4] || '').trim();
          break;
        }
      }
      if (delRowIdx === -1) {
        result.success = false;
        result.error = 'Conta não localizada para exclusão.';
        return ContentService.createTextOutput(JSON.stringify(result))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var trashedOk = false;
      // A planilha legada fica no Drive do desenvolvedor; na exclusão da conta ela deve ser removida sempre (LGPD),
      // independentemente da opção pensada para a planilha pessoal do usuário no modo user_drive.
      if (delSheetId) {
        try {
          DriveApp.getFileById(delSheetId).setTrashed(true);
          trashedOk = true;
        } catch (eTrash) {}
      }
      uSheetDel.deleteRow(delRowIdx);
      try { SpreadsheetApp.flush(); } catch (eDelFlush) {}
      try { updateMasterMetrics_(masterForDel, { exclusoesLgpd: 1 }); } catch (eMetDel) {}
      result.deleted = true;
      result.spreadsheetTrashed = trashedOk;
      result.message = 'Conta desvinculada com sucesso conforme LGPD.';
      return ContentService.createTextOutput(JSON.stringify(result))
        .setMimeType(ContentService.MimeType.JSON);
    }

    /* ---------- Registro Automático de Novo Usuário (Multi-Tenant) ---------- */
    if (body.action === 'register_user') {
      result.usuarioId = _activeResolvedUserId_ || usuarioId;
      result.hasPin = _activeResolvedHasPin_;
      result.plan = _activeResolvedPlan_ || 'free';
      result.planUntil = _activeResolvedPlanUntil_ || '';
      result.freePatientLimit = FREE_PLAN_MAX_ACTIVE_PATIENTS;
      result.spreadsheetId = _currentSS_.getId();
      result.spreadsheetUrl = _currentSS_.getUrl();
      result.usersFolderName = DRIVE_USERS_FOLDER_NAME;
      // Preserva configurações já salvas na planilha caso o usuário esteja logando em um novo dispositivo
      var existingCfg = getConfigObject_();
      var mergedCfg = {};
      if (body.nome || !existingCfg.NomeProfissional) mergedCfg.NomeProfissional = body.nome || existingCfg.NomeProfissional || '';
      if (body.documento || !existingCfg.Documento) mergedCfg.Documento = body.documento || existingCfg.Documento || '';
      if (body.email || !existingCfg.EmailGoogle) mergedCfg.EmailGoogle = String(body.email || existingCfg.EmailGoogle || '').trim().toLowerCase();
      var incomingPhone = body.contato || body.telefone || '';
      if (incomingPhone || !existingCfg.Telefone) mergedCfg.Telefone = incomingPhone || existingCfg.Telefone || '';
      var incomingAddr = body.enderecoBase || body.homeAddress || '';
      if (incomingAddr || !existingCfg.EnderecoBase) mergedCfg.EnderecoBase = incomingAddr || existingCfg.EnderecoBase || '';
      if (body.carKmPerLiter || !existingCfg.ConsumoKmL) mergedCfg.ConsumoKmL = String(body.carKmPerLiter || existingCfg.ConsumoKmL || '12');
      if (body.gasPrice || !existingCfg.PrecoGasolina) mergedCfg.PrecoGasolina = String(body.gasPrice || existingCfg.PrecoGasolina || '5.80');
      saveConfigInSheet_(mergedCfg);
      try {
        updateMasterMetrics_(SpreadsheetApp.getActiveSpreadsheet(), _lastCreatedNewTenant_ ? { novosCadastros: 1 } : null);
      } catch (eMetReg) {}
      result.config = getConfigObject_();
      return ContentService.createTextOutput(JSON.stringify(result))
        .setMimeType(ContentService.MimeType.JSON);
    }

    /* ---------- Ativação Server-Verified de Plano Pro (Play Billing / Webhook) ---------- */
    if (body.action === 'activate_plan_purchase') {
      var expectedSecret = '';
      try {
        var propsPlan = PropertiesService.getScriptProperties();
        expectedSecret = String((propsPlan && propsPlan.getProperty('FISIOFLOW_BILLING_SECRET')) || '').trim();
      } catch (eSec) {}
      var providedSecret = String(body.billingSecret || '').trim();
      if (!expectedSecret || expectedSecret.length < 32 || !providedSecret || providedSecret !== expectedSecret) {
        result.success = false;
        result.error = 'Assinatura não autorizada: requer validação segura de compra no servidor.';
        return ContentService.createTextOutput(JSON.stringify(result))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var targetPlanVal = String(body.plan || 'pro').trim().toLowerCase() === 'pro' ? 'pro' : 'free';
      var targetPlanUntil = String(body.planUntil || '').trim();
      var masterPlanSs = SpreadsheetApp.getActiveSpreadsheet();
      var uSheetPlan = masterPlanSs && masterPlanSs.getSheetByName(SHEET_USUARIOS);
      if (!uSheetPlan) {
        result.success = false;
        result.error = 'Tabela de usuários não localizada.';
        return ContentService.createTextOutput(JSON.stringify(result))
          .setMimeType(ContentService.MimeType.JSON);
      }
      ensureHeaders_(uSheetPlan, USUARIOS_HEADERS);
      var planRows = uSheetPlan.getDataRange().getValues();
      var targetPlanUidLow = String(_activeResolvedUserId_ || usuarioId || '').trim().toLowerCase();
      var planUpdated = false;
      for (var pli = 1; pli < planRows.length; pli++) {
        if (String(planRows[pli][0] || '').trim().toLowerCase() === targetPlanUidLow) {
          uSheetPlan.getRange(pli + 1, 10, 1, 2).setValues([[targetPlanVal, targetPlanUntil]]);
          try { SpreadsheetApp.flush(); } catch (ePlFlush) {}
          planUpdated = true;
          break;
        }
      }
      if (!planUpdated) {
        result.success = false;
        result.error = 'Conta não localizada para atualizar plano.';
        return ContentService.createTextOutput(JSON.stringify(result))
          .setMimeType(ContentService.MimeType.JSON);
      }
      result.plan = targetPlanVal;
      result.planUntil = targetPlanUntil;
      return ContentService.createTextOutput(JSON.stringify(result))
        .setMimeType(ContentService.MimeType.JSON);
    }

    /* ---------- Salvar Configurações na Planilha ---------- */
    if (body.action === 'save_config') {
      saveConfigInSheet_(body.config && typeof body.config === 'object' ? body.config : body);
      result.config = getConfigObject_();
      return ContentService.createTextOutput(JSON.stringify(result))
        .setMimeType(ContentService.MimeType.JSON);
    }

    /* ---------- Atendimentos ---------- */
    if (body.action === 'delete') {
      deleteRowById_(getAtendSheet_(), body.id);

    } else if (body.action === 'update_status') {
      if (!isValidEntryStatus_(body.status)) {
        result.success = false;
        result.error = 'Status de atendimento inválido.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      updateRowObjectById_(getAtendSheet_(), body.id, {
        Status: String(body.status).trim(),
        DataPagamento: clampStr_(body.paymentDate || '', 30)
      });

    } else if (body.action === 'update_status_batch') {
      if (!isValidEntryStatus_(body.status)) {
        result.success = false;
        result.error = 'Status de atendimento inválido.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      var batchIds = Array.isArray(body.ids) ? body.ids.slice(0, 500) : [];
      var updatedBatchIds = updateRowsObjectByIds_(getAtendSheet_(), batchIds, {
        Status: String(body.status).trim(),
        DataPagamento: clampStr_(body.paymentDate || '', 30)
      });
      result.updatedIds = updatedBatchIds;
      result.updatedCount = updatedBatchIds.length;

    } else if (body.action === 'update') {
      var atendFields = {};
      if (body.nome !== undefined) atendFields['Paciente'] = clampStr_(body.nome, 200);
      if (body.data !== undefined) atendFields['Data'] = clampStr_(body.data, 30);
      if (body.hora !== undefined) atendFields['Hora'] = clampStr_(body.hora, 20);
      if (body.valor !== undefined) {
        var updAmt = parseValidAmount_(body.valor);
        if (!updAmt.ok) {
          result.success = false;
          result.error = 'Valor do atendimento inválido (deve ser numérico e não negativo).';
          return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
        }
        atendFields['Valor'] = updAmt.value;
      }
      if (body.status !== undefined) {
        if (!isValidEntryStatus_(body.status)) {
          result.success = false;
          result.error = 'Status de atendimento inválido.';
          return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
        }
        atendFields['Status'] = String(body.status).trim();
      }
      if (body.paymentDate !== undefined) atendFields['DataPagamento'] = clampStr_(body.paymentDate, 30);
      updateRowObjectById_(getAtendSheet_(), body.id, atendFields);

    /* ---------- Pacientes ---------- */
    } else if (body.action === 'create_patient') {
      applySafeBodyItem_(body);
      if (isInvalidPatientName_(body.nome) || isInvalidOptionalName_(body.nomeFantasia)) {
        result.success = false;
        result.error = 'Nome de paciente inválido: não é permitido cadastrar exercícios como pacientes.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      if (_activeResolvedPlan_ !== 'pro' && String(body.arquivado || 'Não') !== 'Sim') {
        var currentActivePacCount = sheetToObjects_(getPacSheet_()).filter(function(p) {
          return p && p.ID && String(p.Arquivado || 'Não') !== 'Sim' && !isInvalidPatientName_(p.Nome);
        }).length;
        if (currentActivePacCount >= FREE_PLAN_MAX_ACTIVE_PATIENTS) {
          result.success = false;
          result.code = 'PLAN_LIMIT_REACHED';
          result.plan = 'free';
          result.limit = FREE_PLAN_MAX_ACTIVE_PATIENTS;
          result.error = 'Limite de ' + FREE_PLAN_MAX_ACTIVE_PATIENTS + ' pacientes ativos atingido no plano Gratuito (Free). Faça upgrade para o FisioFlow Pro para cadastrar pacientes ilimitados.';
          return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
        }
      }
      var newBdayRes = { birthdayEventId: '' };
      if (body.dataNascimento && String(body.arquivado || 'Não') !== 'Sim') {
        newBdayRes = syncPatientBirthdayEvent_({
          ID: body.id,
          Nome: body.nome,
          NomeFantasia: body.nomeFantasia || '',
          DataNascimento: body.dataNascimento,
          Arquivado: body.arquivado || 'Não',
          BirthdayEventId: ''
        }, body.calendarId || DEFAULT_CALENDAR_ID);
      }
      getPacSheet_().appendRow(sanitizeRowCells_([
        body.id,
        body.nome,
        body.telefone || '',
        body.valorPadrao || '',
        body.formaPagamento || '',
        new Date().toISOString(),
        body.endereco || '',
        body.bairro || '',
        body.cidade || '',
        body.dataNascimento || '',
        body.contato02 || '',
        body.documento || '',
        body.tcle || '',
        body.contrato || '',
        body.frequenciaSemanal || '',
        body.diagClinico || '',
        body.diagFuncional || '',
        body.objetivos || '',
        body.arquivado || 'Não',
        body.foto || '',
        body.nomeFantasia || '',
        body.oldNome || '',
        body.reajusteData || '',
        body.reajusteValor || '',
        body.valorAnterior || '',
        body.valorAnteriorAte || '',
        body.responsavelPagamento || '',
        body.responsavelCpf || '',
        newBdayRes.birthdayEventId || ''
      ]));
      result.birthdayEventId = newBdayRes.birthdayEventId || '';
      if (newBdayRes.warning) result.calendarWarning = newBdayRes.warning;

    } else if (body.action === 'update_patient') {
      applySafeBodyItem_(body);
      if ((body.nome !== undefined && isInvalidPatientName_(body.nome)) ||
          (body.nomeFantasia !== undefined && isInvalidOptionalName_(body.nomeFantasia))) {
        result.success = false;
        result.error = 'Nome de paciente inválido.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      var pacSheet = getPacSheet_();
      var existingPac = getRowObjectById_(pacSheet, body.id) || {};
      var oldNomeRef = body.oldNome || existingPac.Nome || '';

      var pacFields = {};
      var pacMap = {
        nome: 'Nome',
        nomeFantasia: 'NomeFantasia',
        oldNome: 'OldNome',
        telefone: 'Telefone',
        valorPadrao: 'ValorPadrao',
        formaPagamento: 'FormaPagamento',
        endereco: 'Endereco',
        bairro: 'Bairro',
        cidade: 'Cidade',
        dataNascimento: 'DataNascimento',
        contato02: 'Contato02',
        documento: 'Documento',
        tcle: 'TCLE',
        contrato: 'Contrato',
        frequenciaSemanal: 'FrequenciaSemanal',
        diagClinico: 'DiagClinico',
        diagFuncional: 'DiagFuncional',
        objetivos: 'Objetivos',
        arquivado: 'Arquivado',
        foto: 'Foto',
        reajusteData: 'ReajusteData',
        reajusteValor: 'ReajusteValor',
        valorAnterior: 'ValorAnterior',
        valorAnteriorAte: 'ValorAnteriorAte',
        responsavelPagamento: 'ResponsavelPagamento',
        responsavelCpf: 'ResponsavelCpf'
      };
      for (var fKey in pacMap) {
        if (body[fKey] !== undefined) {
          pacFields[pacMap[fKey]] = body[fKey];
        }
      }

      var oldBirthStr = String(existingPac.DataNascimento || '').trim();
      var newBirthStr = pacFields.DataNascimento !== undefined ? String(pacFields.DataNascimento || '').trim() : oldBirthStr;
      var oldArchStr = String(existingPac.Arquivado || 'Não');
      var newArchStr = pacFields.Arquivado !== undefined ? String(pacFields.Arquivado || 'Não') : oldArchStr;
      if (_activeResolvedPlan_ !== 'pro' && newArchStr !== oldArchStr) {
        result.success = false;
        result.code = 'PLAN_FEATURE_REQUIRED';
        result.plan = 'free';
        result.error = 'Arquivar e reativar pacientes é um recurso do FisioFlow Premium.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      var oldDispPac = String(existingPac.NomeFantasia || existingPac.Nome || '').trim();
      var newDispPac = String((pacFields.NomeFantasia !== undefined ? pacFields.NomeFantasia : existingPac.NomeFantasia) || (pacFields.Nome !== undefined ? pacFields.Nome : existingPac.Nome) || '').trim();
      var existingBdayEvId = String(existingPac.BirthdayEventId || '').trim();

      var needsBdaySync = (newBirthStr !== oldBirthStr) ||
        (newArchStr !== oldArchStr && (newBirthStr || existingBdayEvId)) ||
        (newDispPac !== oldDispPac && !!newBirthStr) ||
        (!!newBirthStr && newArchStr !== 'Sim' && !existingBdayEvId);

      if (needsBdaySync) {
        var bSyncRes = syncPatientBirthdayEvent_({
          ID: body.id,
          Nome: pacFields.Nome !== undefined ? pacFields.Nome : existingPac.Nome,
          NomeFantasia: pacFields.NomeFantasia !== undefined ? pacFields.NomeFantasia : existingPac.NomeFantasia,
          DataNascimento: newBirthStr,
          Arquivado: newArchStr,
          BirthdayEventId: existingBdayEvId
        }, body.calendarId || DEFAULT_CALENDAR_ID);
        pacFields['BirthdayEventId'] = bSyncRes.birthdayEventId || '';
        result.birthdayEventId = bSyncRes.birthdayEventId || '';
        if (bSyncRes.warning) result.calendarWarning = bSyncRes.warning;
      }

      updateRowObjectById_(pacSheet, body.id, pacFields);

      // Se o nome completo foi alterado, propaga para Evolucoes, Agendamentos e Atendimentos
      if (body.nome && oldNomeRef && body.nome !== oldNomeRef) {
        updateRowsByField_(getEvoSheet_(), 'PacienteID', body.id, 'PacienteNome', body.nome);
        updateRowsByField_(getAgendSheet_(), 'PacienteID', body.id, 'PacienteNome', body.nome);
        updateRowsByField_(getAtendSheet_(), 'Paciente', oldNomeRef, 'Paciente', body.nome);
      }

    } else if (body.action === 'sync_birthdays') {
      var pacSheetSync = getPacSheet_();
      var allPacsSync = sheetToObjects_(pacSheetSync);
      var bdayIdsMap = {};
      var syncedBdayCount = 0;
      var remainingBdayCount = 0;
      var bdayCalWarning = '';

      for (var bi = 0; bi < allPacsSync.length; bi++) {
        var pRowSync = allPacsSync[bi];
        if (!pRowSync || !pRowSync.ID) continue;
        if (String(pRowSync.Arquivado || '') === 'Sim') continue;
        if (String(pRowSync.BirthdayEventId || '').trim()) continue;
        if (!getBirthdayFirstDate2027_(pRowSync.DataNascimento)) continue;

        if (syncedBdayCount >= 25) {
          remainingBdayCount++;
          continue;
        }
        var resBday = syncPatientBirthdayEvent_(pRowSync, body.calendarId || DEFAULT_CALENDAR_ID);
        if (resBday.warning && !resBday.birthdayEventId) {
          bdayCalWarning = resBday.warning;
          break;
        }
        if (resBday.birthdayEventId) {
          updateRowObjectById_(pacSheetSync, pRowSync.ID, { BirthdayEventId: resBday.birthdayEventId });
          bdayIdsMap[pRowSync.ID] = resBday.birthdayEventId;
          syncedBdayCount++;
        }
      }
      result.syncedCount = syncedBdayCount;
      result.remainingCount = remainingBdayCount;
      result.birthdayEventIds = bdayIdsMap;
      if (bdayCalWarning) result.calendarWarning = bdayCalWarning;

    } else if (body.action === 'delete_patient') {
      try {
        var pacDelObj = getRowObjectById_(getPacSheet_(), body.id);
        if (pacDelObj && pacDelObj.BirthdayEventId) {
          deleteBirthdayEventFromCalendar_(pacDelObj.BirthdayEventId, body.calendarId || DEFAULT_CALENDAR_ID);
        }
      } catch (eDelBday) {}
      // Antes de apagar os agendamentos da planilha, remove os eventos correspondentes do Google Agenda
      try {
        var allAgends = sheetToObjects_(getAgendSheet_());
        for (var aIdx = 0; aIdx < allAgends.length; aIdx++) {
          var agItem = allAgends[aIdx];
          if (String(agItem.PacienteID) === String(body.id) && agItem.CalendarEventId) {
            deleteCalendarEventForSchedule_(agItem.CalendarEventId, agItem.CalendarId || DEFAULT_CALENDAR_ID);
          }
        }
      } catch (calCleanErr) {}

      deleteRowById_(getPacSheet_(), body.id);
      // Remove em cascata evoluções e agendamentos vinculados ao paciente (coluna PacienteID = índice 1)
      deleteRowsByField_(getEvoSheet_(), 1, body.id);
      deleteRowsByField_(getAgendSheet_(), 1, body.id);

    /* ---------- Agendamentos & Google Agenda (CalendarApp) ---------- */
    } else if (body.action === 'create_schedule') {
      applySafeBodyItem_(body);
      if (!body.id || !body.data) {
        result.success = false;
        result.error = 'ID e Data são obrigatórios para agendamento.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      var calRes;
      if (body.calendarEventId) {
        calRes = updateCalendarEventForSchedule_(body);
      } else {
        calRes = createCalendarEventForSchedule_(body);
      }
      var evId = (calRes && calRes.eventId) || body.calendarEventId || '';
      var sAgSingle = getAgendSheet_();
      var existingSingle = getRowObjectById_(sAgSingle, body.id);
      if (existingSingle) {
        var updObj = {
          Data: clampStr_(body.data, 30),
          Hora: clampStr_(body.hora, 20),
          DuracaoMin: body.duracaoMin || 50,
          Status: clampStr_(body.status || 'Agendado', 40),
          Observacao: clampStr_(body.observacao || '', 2000),
          CalendarId: clampStr_(body.calendarId || DEFAULT_CALENDAR_ID || 'primary', 254)
        };
        if (evId) updObj.CalendarEventId = evId;
        updateRowObjectById_(sAgSingle, body.id, updObj);
      } else {
        sAgSingle.appendRow(sanitizeRowCells_([
          clampStr_(body.id, 120),
          clampStr_(body.pacienteId || '', 120),
          clampStr_(body.pacienteNome || '', 200),
          clampStr_(body.data || '', 30),
          clampStr_(body.hora || '', 20),
          body.duracaoMin || 50,
          body.valor !== undefined ? body.valor : '',
          clampStr_(body.status || 'Agendado', 40),
          clampStr_(body.observacao || '', 2000),
          clampStr_(evId, 200),
          clampStr_(body.calendarId || DEFAULT_CALENDAR_ID || 'primary', 254),
          clampStr_(body.atendimentoId || '', 120),
          new Date().toISOString()
        ]));
      }
      result.calendarEventId = evId;
      result.eventId = evId;
      if (calRes && calRes.warning) result.calendarWarning = calRes.warning;

    } else if (body.action === 'create_schedules_batch' || body.action === 'sync_schedules') {
      var items = Array.isArray(body.items) ? body.items.slice(0, 500) : [];
      var sAg = getAgendSheet_();
      var existingRows = sheetToObjects_(sAg);
      var existingMap = {};
      existingRows.forEach(function(r) { if (r.ID) existingMap[String(r.ID)] = true; });

      // Pré-carrega mapa de pacientes uma única vez (elimina N+1 leituras da aba Pacientes em escalas semanais/mensais)
      var pacById = {};
      try {
        var allPacsBatch = sheetToObjects_(getPacSheet_());
        for (var pIdx = 0; pIdx < allPacsBatch.length; pIdx++) {
          if (allPacsBatch[pIdx] && allPacsBatch[pIdx].ID) {
            pacById[String(allPacsBatch[pIdx].ID)] = allPacsBatch[pIdx];
          }
        }
      } catch(ePacMap) {}

      var nowBatch = new Date().toISOString();
      var eventIds = {};
      var syncedCount = 0;
      var warnings = [];
      var rowsToAdd = [];
      var calendarWriteBlocked = false;

      for (var bIdx = 0; bIdx < items.length; bIdx++) {
        var it = items[bIdx];
        if (!it || !it.data) continue;
        if (!it.id) it.id = 'ag_' + Date.now() + '_' + bIdx;
        if (!it.calendarId && body.calendarId) it.calendarId = body.calendarId;

        // Enriquecimento em memória sem re-ler a aba Pacientes
        if ((!it.endereco || !it.telefone || !it.pacienteDisplay) && it.pacienteId && pacById[String(it.pacienteId)]) {
          var pInfo = pacById[String(it.pacienteId)];
          if (!it.pacienteDisplay) it.pacienteDisplay = pInfo.NomeFantasia || pInfo.Nome || it.pacienteNome || 'Paciente';
          if (!it.telefone && pInfo.Telefone) it.telefone = String(pInfo.Telefone);
          if (!it.endereco) {
            it.endereco = [pInfo.Endereco, pInfo.Bairro, pInfo.Cidade].filter(function(x) { return !!x; }).join(', ');
          }
        }

        var cRes = { eventId: '', warning: '' };
        if (!calendarWriteBlocked) {
          var preResolved = resolveUserCalendar_(it.calendarId);
          if (!preResolved || !preResolved.cal || preResolved.mode === 'blocked_dev_account') {
            calendarWriteBlocked = true;
            if (preResolved && preResolved.warning && warnings.indexOf(preResolved.warning) === -1) {
              warnings.push(preResolved.warning);
            }
          } else if (it.calendarEventId) {
            cRes = updateCalendarEventForSchedule_(it);
          } else {
            cRes = createCalendarEventForSchedule_(it);
          }
        }
        var cId = (cRes && cRes.eventId) || it.calendarEventId || '';
        eventIds[it.id] = cId;
        if (cId) syncedCount++;
        if (cRes && cRes.warning && warnings.indexOf(cRes.warning) === -1) warnings.push(cRes.warning);

        if (existingMap[String(it.id)]) {
          var updFields = {};
          if (cId) updFields['CalendarEventId'] = cId;
          if (it.data) updFields['Data'] = it.data;
          if (it.hora) updFields['Hora'] = it.hora;
          if (it.status) updFields['Status'] = it.status;
          if (it.duracaoMin) updFields['DuracaoMin'] = it.duracaoMin;
          if (it.observacao !== undefined) updFields['Observacao'] = it.observacao;
          if (it.valor !== undefined) updFields['Valor'] = it.valor;
          updateRowObjectById_(sAg, it.id, updFields);
        } else {
          rowsToAdd.push(sanitizeRowCells_([
            clampStr_(it.id, 120),
            clampStr_(it.pacienteId || '', 120),
            clampStr_(it.pacienteNome || '', 200),
            clampStr_(it.data || '', 30),
            clampStr_(it.hora || '', 20),
            it.duracaoMin || 50,
            it.valor !== undefined ? it.valor : '',
            clampStr_(it.status || 'Agendado', 40),
            clampStr_(it.observacao || '', 2000),
            clampStr_(cId, 200),
            clampStr_(it.calendarId || DEFAULT_CALENDAR_ID || 'primary', 254),
            clampStr_(it.atendimentoId || '', 120),
            nowBatch
          ]));
        }
      }
      if (rowsToAdd.length > 0) {
        sAg.getRange(sAg.getLastRow() + 1, 1, rowsToAdd.length, AGEND_HEADERS.length).setValues(rowsToAdd);
      }
      result.createdCount = rowsToAdd.length;
      result.eventIds = eventIds;
      result.eventMap = eventIds;
      result.calendarSyncedCount = syncedCount;
      if (warnings.length > 0) result.calendarWarning = warnings.join('; ');

    } else if (body.action === 'update_schedule') {
      applySafeBodyItem_(body);
      var sAgUpd = getAgendSheet_();
      var existingRow = getRowObjectById_(sAgUpd, body.id) || {};
      var agendFields = {};
      if (body.pacienteId !== undefined) agendFields['PacienteID'] = body.pacienteId;
      if (body.pacienteNome !== undefined) agendFields['PacienteNome'] = body.pacienteNome;
      if (body.data !== undefined) agendFields['Data'] = body.data;
      if (body.hora !== undefined) agendFields['Hora'] = body.hora;
      if (body.duracaoMin !== undefined) agendFields['DuracaoMin'] = body.duracaoMin;
      if (body.valor !== undefined) agendFields['Valor'] = body.valor;
      if (body.status !== undefined) agendFields['Status'] = body.status;
      if (body.observacao !== undefined) agendFields['Observacao'] = body.observacao;
      if (body.atendimentoId !== undefined) agendFields['AtendimentoId'] = body.atendimentoId;
      if (body.calendarId !== undefined) agendFields['CalendarId'] = body.calendarId;

      var mergedItem = {
        id: body.id,
        pacienteId: body.pacienteId !== undefined ? body.pacienteId : existingRow.PacienteID,
        pacienteNome: body.pacienteNome !== undefined ? body.pacienteNome : existingRow.PacienteNome,
        pacienteDisplay: body.pacienteDisplay || body.pacienteNome || existingRow.PacienteNome,
        data: body.data !== undefined ? body.data : existingRow.Data,
        hora: body.hora !== undefined ? body.hora : existingRow.Hora,
        duracaoMin: body.duracaoMin !== undefined ? body.duracaoMin : existingRow.DuracaoMin,
        status: body.status !== undefined ? body.status : existingRow.Status,
        observacao: body.observacao !== undefined ? body.observacao : existingRow.Observacao,
        endereco: body.endereco || '',
        telefone: body.telefone || '',
        calendarEventId: body.calendarEventId || existingRow.CalendarEventId || '',
        calendarId: body.calendarId || existingRow.CalendarId || DEFAULT_CALENDAR_ID || 'primary'
      };
      var updCal = updateCalendarEventForSchedule_(mergedItem);
      if (updCal.eventId !== undefined && updCal.eventId !== existingRow.CalendarEventId) {
        agendFields['CalendarEventId'] = updCal.eventId || '';
      }
      updateRowObjectById_(sAgUpd, body.id, agendFields);
      result.calendarEventId = updCal.eventId || '';
      if (updCal.warning) result.calendarWarning = updCal.warning;

    } else if (body.action === 'delete_schedule') {
      applySafeBodyItem_(body);
      var sAgDel = getAgendSheet_();
      var deletedRow = deleteRowById_(sAgDel, body.id);
      var evIdToDel = body.calendarEventId || (deletedRow && deletedRow.CalendarEventId) || '';
      var calIdToDel = body.calendarId || (deletedRow && deletedRow.CalendarId) || DEFAULT_CALENDAR_ID || 'primary';
      if (evIdToDel) {
        deleteCalendarEventForSchedule_(evIdToDel, calIdToDel);
      }

    /* ---------- Evoluções Clínicas ---------- */
    } else if (body.action === 'create_evolution') {
      getEvoSheet_().appendRow(sanitizeRowCells_([
        body.id,
        body.pacienteId || '',
        body.pacienteNome || '',
        body.data || '',
        body.hora || '',
        body.pa || '',
        body.fc || '',
        body.estadoClinico || '',
        body.condutas || '',
        new Date().toISOString(),
        body.spo2 || '',
        body.observacoes || ''
      ]));

    } else if (body.action === 'update_evolution') {
      var sEvo = getEvoSheet_();
      var evoFields = {};
      if (body.data !== undefined) evoFields['Data'] = body.data;
      if (body.hora !== undefined) evoFields['Hora'] = body.hora;
      if (body.pa !== undefined) evoFields['PA'] = body.pa;
      if (body.fc !== undefined) evoFields['FC'] = body.fc;
      if (body.estadoClinico !== undefined) evoFields['EstadoClinico'] = body.estadoClinico;
      if (body.condutas !== undefined) evoFields['Condutas'] = body.condutas;
      if (body.spo2 !== undefined) evoFields['SPO2'] = body.spo2;
      if (body.observacoes !== undefined) evoFields['Observacoes'] = body.observacoes;
      updateRowObjectById_(sEvo, body.id, evoFields);

    } else if (body.action === 'delete_evolution') {
      deleteRowById_(getEvoSheet_(), body.id);

    /* ---------- Exercícios & Rotinas (Descontinuados - No-op para compatibilidade) ---------- */
    } else if (body.action === 'create_exercise' || body.action === 'update_exercise' || body.action === 'delete_exercise' ||
               body.action === 'create_routine_item' || body.action === 'update_routine_item' || body.action === 'delete_routine_item' ||
               body.action === 'rename_routine' || body.action === 'clear_routine') {
      result.handled = true;
      result.warning = 'Exercícios e Rotinas foram removidos desta versão.';

    } else if (!body.action || body.action === 'create') {
      var createAmt = parseValidAmount_(body.valor);
      if (!createAmt.ok) {
        result.success = false;
        result.error = 'Valor do atendimento inválido (deve ser numérico e não negativo).';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      var createStatus = (body.status === undefined || body.status === null || body.status === '') ? 'Pendente' : String(body.status).trim();
      if (!isValidEntryStatus_(createStatus)) {
        result.success = false;
        result.error = 'Status de atendimento inválido.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
      }
      var sAtendCreate = getAtendSheet_();
      var existingById = body.id ? getRowObjectById_(sAtendCreate, body.id) : null;

      if (existingById) {
        // Reenvio do mesmo ID (retentativa/duplo toque): não grava de novo.
        result.success = true;
        result.duplicate = true;
        result.entryId = String(body.id);
      } else {
        // Mesma paciente + mesma data + mesmo horário = mesma sessão.
        // Se já existe (ex.: check-in feito em outro aparelho), devolve o ID existente
        // para o app apenas vincular o agendamento, sem criar cobrança repetida.
        var existingSessionId = findSessionEntryId_(sAtendCreate, body.nome, body.data, body.hora);
        if (existingSessionId) {
          result.success = true;
          result.duplicateOf = existingSessionId;
          result.entryId = existingSessionId;
        } else {
          sAtendCreate.appendRow(sanitizeRowCells_([
            clampStr_(body.id, 120),
            clampStr_(body.nome, 200),
            clampStr_(body.data, 30),
            clampStr_(body.hora || '', 20),
            createAmt.provided ? createAmt.value : '',
            createStatus,
            clampStr_(body.paymentDate || '', 30),
            clampStr_(body.lat || '', 40),
            clampStr_(body.lng || '', 40),
            new Date().toISOString()
          ]));
          result.entryId = body.id;
        }
      }

    } else if (body.action === 'bulk_import') {
      var nowIso = new Date().toISOString();
      var importedCounts = {
        pacientes: 0,
        atendimentos: 0,
        evolucoes: 0,
        agendamentos: 0,
        exercicios: 0,
        rotinas: 0
      };

      // 1. Pacientes (com validação, deduplicação e limite do plano Free)
      if (Array.isArray(body.pacientes) && body.pacientes.length > 0) {
        var sP = getPacSheet_();
        var existingPacRowsBulk = sP.getLastRow() > 0 ? sP.getDataRange().getValues() : [];
        var existingPacIds = {};
        var activeExistingBulk = 0;
        for (var ep = 1; ep < existingPacRowsBulk.length; ep++) {
          var epRow = existingPacRowsBulk[ep] || [];
          var epId = String(epRow[0] || '').trim();
          if (epId) existingPacIds[epId] = true;
          if (epId && String(epRow[18] || 'Não') !== 'Sim' && !isInvalidPatientName_(epRow[1])) {
            activeExistingBulk++;
          }
        }
        var importedPacientes = [];
        var seenImportPacIds = {};
        for (var ip = 0; ip < body.pacientes.length; ip++) {
          var pIn = body.pacientes[ip];
          if (!pIn || !pIn.id) continue;
          var pInId = String(pIn.id).trim();
          if (!pInId || existingPacIds[pInId] || seenImportPacIds[pInId]) continue;
          if (isInvalidPatientName_(pIn.nome) || isInvalidOptionalName_(pIn.nomeFantasia)) continue;
          seenImportPacIds[pInId] = true;
          importedPacientes.push(pIn);
        }
        var activeImported = importedPacientes.filter(function(p) {
          return String(p.arquivado || 'Não') !== 'Sim';
        }).length;
        if (_activeResolvedPlan_ !== 'pro' && (activeExistingBulk + activeImported) > FREE_PLAN_MAX_ACTIVE_PATIENTS) {
          result.success = false;
          result.code = 'PLAN_LIMIT_REACHED';
          result.plan = 'free';
          result.limit = FREE_PLAN_MAX_ACTIVE_PATIENTS;
          result.error = 'A restauração ultrapassa o limite de ' + FREE_PLAN_MAX_ACTIVE_PATIENTS +
            ' pacientes ativos do plano Gratuito (Free). Migre para o FisioFlow Premium para importar pacientes ilimitados.';
          return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
        }
        if (importedPacientes.length > 0) {
          var pRows = importedPacientes.map(function(p) {
            return [
              p.id,
              p.nome,
              p.telefone || '',
              p.valorPadrao || '',
              p.formaPagamento || '',
              p.criadoEm || nowIso,
              p.endereco || '',
              p.bairro || '',
              p.cidade || '',
              p.dataNascimento || '',
              p.contato02 || '',
              p.documento || '',
              p.tcle || '',
              p.contrato || '',
              p.frequenciaSemanal || '',
              p.diagClinico || '',
              p.diagFuncional || '',
              p.objetivos || '',
              p.arquivado || 'Não',
              p.foto || '',
              p.nomeFantasia || '',
              p.oldNome || '',
              p.reajusteData || '',
              p.reajusteValor || '',
              p.valorAnterior || '',
              p.valorAnteriorAte || '',
              p.responsavelPagamento || '',
              p.responsavelCpf || '',
              p.birthdayEventId || ''
            ];
          }).map(function(row) { return sanitizeRowCells_(row); });
          sP.getRange(sP.getLastRow() + 1, 1, pRows.length, PAC_HEADERS.length).setValues(pRows);
          importedCounts.pacientes = pRows.length;
        }
      }

      // 2. Atendimentos
      if (Array.isArray(body.atendimentos) && body.atendimentos.length > 0) {
        var aRows = body.atendimentos.filter(function(a) { return a && a.id; }).map(function(a) {
          return [a.id, a.nome, a.data, a.hora || '', a.valor, a.status || 'Pendente', a.paymentDate || '', a.lat || '', a.lng || '', a.criadoEm || nowIso];
        }).map(function(row) { return sanitizeRowCells_(row); });
        if (aRows.length > 0) {
          var sA = getAtendSheet_();
          sA.getRange(sA.getLastRow() + 1, 1, aRows.length, ATEND_HEADERS.length).setValues(aRows);
          importedCounts.atendimentos = aRows.length;
        }
      }

      // 3. Evoluções
      if (Array.isArray(body.evolucoes) && body.evolucoes.length > 0) {
        var evoRows = body.evolucoes.filter(function(ev) { return ev && ev.id; }).map(function(ev) {
          return [
            ev.id,
            ev.pacienteId || '',
            ev.pacienteNome || '',
            ev.data || '',
            ev.hora || '',
            ev.pa || '',
            ev.fc || '',
            ev.estadoClinico || '',
            ev.condutas || '',
            ev.criadoEm || nowIso,
            ev.spo2 || '',
            ev.observacoes || ''
          ];
        }).map(function(row) { return sanitizeRowCells_(row); });
        if (evoRows.length > 0) {
          var sEvoSheet = getEvoSheet_();
          sEvoSheet.getRange(sEvoSheet.getLastRow() + 1, 1, evoRows.length, EVO_HEADERS.length).setValues(evoRows);
          importedCounts.evolucoes = evoRows.length;
        }
      }

      // 4. Agendamentos
      if (Array.isArray(body.agendamentos) && body.agendamentos.length > 0) {
        var agRows = body.agendamentos.filter(function(ag) { return ag && ag.id; }).map(function(ag) {
          return [
            ag.id,
            ag.pacienteId || '',
            ag.pacienteNome || '',
            ag.data || '',
            ag.hora || '',
            ag.duracaoMin || 50,
            ag.valor !== undefined ? ag.valor : '',
            ag.status || 'Agendado',
            ag.observacao || '',
            ag.calendarEventId || '',
            ag.calendarId || DEFAULT_CALENDAR_ID || 'primary',
            ag.atendimentoId || '',
            ag.criadoEm || nowIso
          ];
        }).map(function(row) { return sanitizeRowCells_(row); });
        if (agRows.length > 0) {
          var sAgSheet = getAgendSheet_();
          sAgSheet.getRange(sAgSheet.getLastRow() + 1, 1, agRows.length, AGEND_HEADERS.length).setValues(agRows);
          importedCounts.agendamentos = agRows.length;
        }
      }

      result.importedCounts = importedCounts;

    } else {
      result.success = false;
      result.handled = false;
      result.error = 'Ação não reconhecida pelo script: ' + body.action +
        '. Publique a versão mais recente do Code.gs (Nova versão) no Apps Script.';
    }

  } catch (err) {
    result.success = false;
    var errMsg = (err && err.message) ? String(err.message) : String(err);
    if (errMsg.indexOf('EMAIL_ALREADY_EXISTS:') === 0) {
      result.emailAlreadyExists = true;
      result.error = errMsg.replace(/^EMAIL_ALREADY_EXISTS:/, '');
    } else if (errMsg.indexOf('PIN_LOCKED:') === 0) {
      result.requiresPin = true;
      result.locked = true;
      result.error = errMsg.replace(/^PIN_LOCKED:/, '');
    } else if (errMsg.indexOf('PIN_REQUIRED:') === 0 || errMsg.indexOf('PIN_INVALID:') === 0) {
      result.requiresPin = true;
      result.error = errMsg.replace(/^PIN_(?:REQUIRED|INVALID):/, '');
    } else if (errMsg.indexOf('PIN_SETUP_REQUIRED:') === 0) {
      result.requiresPin = true;
      result.code = 'PIN_SETUP_REQUIRED';
      result.error = errMsg.replace(/^PIN_SETUP_REQUIRED:/, '');
    } else {
      try { console.error('Erro interno: ' + errMsg); } catch (eLog) {}
      result.error = 'Não foi possível concluir a operação agora. Tente novamente.';
    }
  } finally {
    _currentSS_ = null;
    if (lockAcquired) {
      lock.releaseLock();
    }
  }

  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}
