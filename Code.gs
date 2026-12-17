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
var SHEET_USUARIOS = '_Usuarios';
var USUARIOS_HEADERS = ['UsuarioId', 'Email', 'Nome', 'Documento', 'SpreadsheetId', 'SpreadsheetUrl', 'CriadoEm', 'UltimoAcesso', 'PinHash'];
var SHEET_METRICAS = '_Metricas';
var METRICAS_DAILY_HEADERS = ['Data', 'AcessosApp', 'AcessosCadastrados', 'NovosCadastros', 'ExclusoesLGPD'];
var _lastCreatedNewTenant_ = false;
var _lastMetricsRefreshMs_ = 0;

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
      .addItem('📁 Organizar Planilhas na Pasta Oficial', 'organizarELimparPlanilhasFisioFlow')
      .addToUi();
  } catch (e) {}
}

function sanitizeSpreadsheetCell_(val) {
  if (typeof val !== 'string') return val;
  if (/^[\t\r\n ]*[=@]/.test(val) || /^[\t\r\n ]*[+-][A-Za-z_(]/.test(val)) {
    return "'" + val;
  }
  return val;
}

function sanitizeRowCells_(arr) {
  return arr.map(function(v) { return sanitizeSpreadsheetCell_(v); });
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
    throw new Error('PIN_LOCKED:Muitas tentativas incorretas de PIN. Por segurança, aguarde 15 minutos antes de tentar novamente.');
  }
}

function recordPinFailure_(scopeKey) {
  var key = getPinAttemptCacheKey_(scopeKey);
  if (!key) return 0;
  var next = readPinFailCount_(key) + 1;
  writePinFailCount_(key, next);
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

function hashAccessPin_(pin, salt) {
  var cleanPin = normalizeAccessPin_(pin);
  if (!cleanPin) return '';
  var input = 'ff_pin_v1:' + String(salt || '').trim().toLowerCase() + ':' + cleanPin;
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, input, Utilities.Charset.UTF_8);
  var hex = '';
  for (var i = 0; i < digest.length; i++) {
    var b = digest[i];
    if (b < 0) b += 256;
    var h = b.toString(16);
    hex += (h.length === 1 ? '0' : '') + h;
  }
  return hex;
}
var DRIVE_USERS_FOLDER_NAME = 'FisioFlow - Planilhas de Usuários';
var DRIVE_ORPHANS_SUBFOLDER_NAME = '_Duplicadas_Revisar';
var PROP_USERS_FOLDER_ID = 'FISIOFLOW_USERS_FOLDER_ID';
var DEFAULT_USERS_ROOT_FOLDER_ID = '15KQib53SsZE-Se-MIfu1SmNSsIVZ8Q1J';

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
    if (DEFAULT_USERS_ROOT_FOLDER_ID) {
      var rootFolder = DriveApp.getFolderById(DEFAULT_USERS_ROOT_FOLDER_ID);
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
 * Ferramenta de manutenção (execute 1 vez no editor do Apps Script pela conta matheusrodrigues1917@usp.br):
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
  _lastCreatedNewTenant_ = false;
  var allowCreate = !!(options && options.allowCreate);
  var allowEmailLookup = !!(options && options.allowEmailLookup);
  var masterSs = null;
  try { masterSs = SpreadsheetApp.getActiveSpreadsheet(); } catch(e){}
  if (!masterSs) return null;

  var email = String((meta && (meta.email || meta.calendarId)) || '').trim().toLowerCase();
  var nome = String((meta && (meta.nome || meta.providerName)) || '').trim();
  var doc = String((meta && (meta.documento || meta.providerDoc)) || '').trim();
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
        matchedByExactUid = false;
        break;
      }
    }
  }

  if (foundRowIdx > 0) {
    // Se encontrou pelo e-mail (novo dispositivo) e a conta tem PIN configurado, exige validação do PIN com rate-limit
    if (allowEmailLookup && !matchedByExactUid && foundPinHash) {
      var lockScope = email || foundRowUid;
      assertPinNotLocked_(lockScope);
      if (!rawPin) {
        throw new Error('PIN_REQUIRED:Esta conta é protegida por PIN. Informe seu PIN de acesso para sincronizar este dispositivo.');
      }
      if (hashAccessPin_(rawPin, foundRowUid) !== foundPinHash) {
        var failTotal = recordPinFailure_(lockScope);
        if (failTotal >= PIN_MAX_ATTEMPTS) {
          throw new Error('PIN_LOCKED:Muitas tentativas incorretas de PIN. Por segurança, aguarde 15 minutos antes de tentar novamente.');
        }
        throw new Error('PIN_INVALID:PIN incorreto. Verifique o PIN da sua conta e tente novamente.');
      }
      resetPinFailures_(lockScope);
    }

    // Se é uma conta legada ainda sem PIN e o usuário informou um PIN válido no login, ativa a proteção agora
    if (allowEmailLookup && !foundPinHash && rawPin) {
      if (!isValidAccessPin_(rawPin)) {
        throw new Error('PIN_INVALID:O PIN de acesso deve conter exatamente 6 dígitos numéricos.');
      }
      var upgradedHash = hashAccessPin_(rawPin, foundRowUid);
      try {
        uSheet.getRange(foundRowIdx, 9).setValue(upgradedHash);
        foundPinHash = upgradedHash;
      } catch(eUpPin){}
    }

    _activeResolvedUserId_ = foundRowUid;
    _activeResolvedHasPin_ = !!foundPinHash;
  }

  if (foundRowIdx > 0 && foundSheetId) {
    try {
      uSheet.getRange(foundRowIdx, 8).setValue(new Date());
      if (email && !String(data[foundRowIdx - 1][1] || '').trim()) {
        uSheet.getRange(foundRowIdx, 2).setValue(email);
      }
      if (nome && !String(data[foundRowIdx - 1][2] || '').trim()) {
        uSheet.getRange(foundRowIdx, 3).setValue(nome);
      }
      if (doc && !String(data[foundRowIdx - 1][3] || '').trim()) {
        uSheet.getRange(foundRowIdx, 4).setValue(doc);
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
    uSheet.getRange(foundRowIdx, 1, 1, 9).setValues([[
      actualId,
      email || String(data[foundRowIdx - 1][1] || ''),
      nome || String(data[foundRowIdx - 1][2] || ''),
      doc || String(data[foundRowIdx - 1][3] || ''),
      newSheetId,
      newSheetUrl,
      data[foundRowIdx - 1][6] || now,
      now,
      newPinHash
    ]]);
  } else {
    uSheet.appendRow([actualId, email, nome, doc, newSheetId, newSheetUrl, now, now, newPinHash]);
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

function saveConfigInSheet_(cfg) {
  if (!cfg || typeof cfg !== 'object') return;
  var sheet = getConfigSheet_();
  var data = sheet.getDataRange().getValues();
  var existing = {};
  for (var i = 1; i < data.length; i++) {
    var k = String(data[i][0]).trim();
    if (k) existing[k] = i + 1;
  }
  var now = new Date();
  for (var key in cfg) {
    if (!cfg.hasOwnProperty(key)) continue;
    var val = String(cfg[key] !== undefined && cfg[key] !== null ? cfg[key] : '');
    if (existing[key]) {
      sheet.getRange(existing[key], 2, 1, 2).setValues([[val, now]]);
    } else {
      sheet.appendRow([key, val, now]);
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
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(id)) {
      sheet.getRange(i + 1, col).setValue(value);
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
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][cMatch] || '').trim() === targetStr) {
      sheet.getRange(i + 1, cTarget + 1).setValue(newVal);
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
  return em.indexOf('matheusrodrigues1917@usp.br') !== -1 || em.indexOf('@usp.br') !== -1;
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
    mode: 'invite',
    effectiveUser: effectiveEmail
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
    var summary = title.replace(/[\r\n]+/g, ' ');
    var descLines = [];
    if (it.Observacao) descLines.push('Obs: ' + it.Observacao);
    if (it.Telefone) descLines.push('Telefone: ' + it.Telefone);
    if (it.Valor) descLines.push('Valor: R$ ' + it.Valor);
    descLines.push('Sincronizado automaticamente pelo FisioFlow.');

    lines.push('BEGIN:VEVENT');
    lines.push('UID:' + (it.ID || ('ag_' + Date.now())) + '@fisioflow');
    lines.push('DTSTAMP:' + nowIso);
    lines.push('DTSTART:' + dtStart);
    lines.push('DTEND:' + dtEnd);
    lines.push('SUMMARY:' + summary);
    if (it.Endereco) {
      lines.push('LOCATION:' + String(it.Endereco).replace(/[\r\n]+/g, ', '));
    }
    lines.push('DESCRIPTION:' + descLines.join('\\n'));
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
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: 'Erro ao consultar planilha: ' + (errGet.message || String(errGet))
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
  } catch (parseErr) {
    result.success = false;
    result.error = 'Payload JSON inválido: ' + parseErr.message;
    return ContentService.createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  }

  result.action = body.action || 'create';

  /* ---------- Ações de leitura / cálculo externo (executam sem lock de escrita na planilha) ---------- */
  if (body.action === 'calc_routes_batch') {
    var pairs = Array.isArray(body.pairs) ? body.pairs : [];
    var routesOut = {};
    for (var rIdx = 0; rIdx < pairs.length; rIdx++) {
      var pair = pairs[rIdx];
      if (!pair || !pair.key || !pair.origin || !pair.destination) continue;
      try {
        var finder = Maps.newDirectionFinder()
          .setLanguage('pt-BR')
          .setOrigin(String(pair.origin))
          .setDestination(String(pair.destination))
          .setMode(Maps.DirectionFinder.Mode.DRIVING);
        var dirs = finder.getDirections();
        if (dirs && dirs.routes && dirs.routes.length > 0 && dirs.routes[0].legs && dirs.routes[0].legs.length > 0) {
          var leg = dirs.routes[0].legs[0];
          var distMeters = (leg.distance && typeof leg.distance.value === 'number') ? leg.distance.value : 0;
          var durSeconds = (leg.duration && typeof leg.duration.value === 'number') ? leg.duration.value : 0;
          routesOut[pair.key] = {
            ok: true,
            distanceKm: Math.round((distMeters / 1000) * 10) / 10,
            durationMin: Math.max(1, Math.round(durSeconds / 60)),
            distanceText: (leg.distance && leg.distance.text) || '',
            durationText: (leg.duration && leg.duration.text) || '',
            startAddress: leg.start_address || pair.origin,
            endAddress: leg.end_address || pair.destination
          };
        } else {
          routesOut[pair.key] = { ok: false, error: 'Rota não encontrada' };
        }
      } catch (mapErr) {
        routesOut[pair.key] = { ok: false, error: mapErr.message || String(mapErr) };
      }
    }
    result.routes = routesOut;
    return ContentService.createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  }

  if (body.action === 'test_calendar') {
    var resolvedTest = resolveUserCalendar_(body.calendarId);
    if (!resolvedTest.cal) {
      result.success = false;
      result.error = 'Não foi possível acessar o Google Agenda. Autorize o CalendarApp no editor do Apps Script executando a função autorizarGoogleAgenda.';
    } else {
      var effectiveEmail = '';
      try { effectiveEmail = Session.getEffectiveUser().getEmail(); } catch (eEff) {}
      result.calendarName = resolvedTest.cal.getName();
      result.mode = resolvedTest.mode;
      result.calendarId = resolvedTest.calendarId;
      result.effectiveUser = effectiveEmail;
      result.isDirectShared = !!resolvedTest.isDirectShared;
      result.isOwner = !!resolvedTest.isOwner;
      result.sendInvites = (resolvedTest.mode === 'invite');

      if (resolvedTest.mode === 'direct_native') {
        result.message = 'Conectado nativamente à sua conta Google (' + (resolvedTest.cal.getName() || resolvedTest.calendarId) + '). Agendamentos e alterações são gravados instantaneamente na sua Google Agenda.';
      } else if (resolvedTest.mode === 'direct_shared') {
        result.message = 'Conectado com sucesso à agenda compartilhada "' + (resolvedTest.cal.getName() || resolvedTest.calendarId) + '". Gravação e atualização 100% automáticas e diretas.';
      } else {
        result.message = 'Aviso: A agenda ' + (body.calendarId || 'Gmail') + ' ainda não está compartilhada para gravação direta com a conta do servidor (' + effectiveEmail + ').';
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
      try {
        updateMasterMetrics_(SpreadsheetApp.getActiveSpreadsheet(), {
          acessosApp: 1,
          acessosCadastrados: body.isRegistered ? 1 : 0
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
      var reqEmail = String(body.email || body.calendarId || '').trim().toLowerCase();
      if (!reqEmail || reqEmail.indexOf('@') === -1) {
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
      var masterForReset = SpreadsheetApp.getActiveSpreadsheet();
      var uSheetReset = masterForReset && masterForReset.getSheetByName(SHEET_USUARIOS);
      var foundUser = uSheetReset ? findUserRowByEmail_(uSheetReset, reqEmail) : null;
      if (foundUser && foundUser.uid) {
        var recoveryCode = generateRecoveryCode_();
        var codeHash = hashAccessPin_(recoveryCode, 'reset:' + reqEmail);
        var nowMs = Date.now();
        writePinResetRecord_(reqEmail, {
          codeHash: codeHash,
          uid: foundUser.uid,
          email: reqEmail,
          sentAt: nowMs,
          expiresAt: nowMs + (PIN_RESET_TTL_SECONDS * 1000),
          attempts: 0
        });
        var profName = foundUser.nome || 'Profissional';
        var plainBody = 'Olá, ' + profName + '!\n\n' +
          'Recebemos uma solicitação para redefinir o PIN de acesso da sua conta Fisioflow.\n\n' +
          'Seu código de verificação (válido por 15 minutos): ' + recoveryCode + '\n\n' +
          'Digite este código no aplicativo e escolha um novo PIN de 6 números.\n\n' +
          'Se você não solicitou esta recuperação, ignore este e-mail com segurança — seu PIN atual permanece inalterado.\n\n' +
          'Equipe Fisioflow';
        var htmlBody = '<div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#FBF3EC;border-radius:16px;border:1px solid #EAD9C9;color:#3A2A20;">' +
          '<h2 style="margin:0 0 8px;color:#8F3F20;font-family:Georgia,serif;">Fisioflow · Recuperação de PIN</h2>' +
          '<p style="font-size:14px;line-height:1.5;margin:0 0 16px;">Olá, <strong>' + profName + '</strong>! Use o código abaixo no aplicativo para criar um novo PIN de acesso de 6 números:</p>' +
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
          clearPinResetRecord_(reqEmail);
          result.success = false;
          result.error = 'Não foi possível enviar o e-mail de recuperação neste momento (' + (mailErr && mailErr.message ? mailErr.message : 'erro de envio') + ').';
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
      var confEmail = String(body.email || body.calendarId || '').trim().toLowerCase();
      var confCode = normalizeAccessPin_(body.code);
      var confNewPin = normalizeAccessPin_(body.newPin || body.pin);
      if (!confEmail || confEmail.indexOf('@') === -1) {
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
      if (hashAccessPin_(confCode, 'reset:' + confEmail) !== recReset.codeHash) {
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

    var isRegisterAction = (body.action === 'register_user');
    var onlyExisting = !!(isRegisterAction && body.onlyExisting);
    var usuarioId = isRegisterAction ? (body.usuarioId || body.email || '') : (body.usuarioId || '');
    var targetSs = resolveSpreadsheet_(usuarioId, body, {
      allowCreate: isRegisterAction && !onlyExisting,
      allowEmailLookup: isRegisterAction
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
            if (!currentPin || hashAccessPin_(currentPin, canonicalUid) !== savedHash) {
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
            if (!delPin || hashAccessPin_(delPin, delCanonicalUid) !== delSavedHash) {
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
      if (body.trashSpreadsheet === true && delSheetId) {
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

    /* ---------- Salvar Configurações na Planilha ---------- */
    if (body.action === 'save_config') {
      saveConfigInSheet_(body.config || body);
      result.config = getConfigObject_();
      return ContentService.createTextOutput(JSON.stringify(result))
        .setMimeType(ContentService.MimeType.JSON);
    }

    /* ---------- Atendimentos ---------- */
    if (body.action === 'delete') {
      deleteRowById_(getAtendSheet_(), body.id);

    } else if (body.action === 'update_status') {
      updateRowObjectById_(getAtendSheet_(), body.id, {
        Status: body.status,
        DataPagamento: body.paymentDate || ''
      });

    } else if (body.action === 'update_status_batch') {
      var batchIds = Array.isArray(body.ids) ? body.ids : [];
      var updatedBatchIds = updateRowsObjectByIds_(getAtendSheet_(), batchIds, {
        Status: body.status,
        DataPagamento: body.paymentDate || ''
      });
      result.updatedIds = updatedBatchIds;
      result.updatedCount = updatedBatchIds.length;

    } else if (body.action === 'update') {
      var atendFields = {};
      if (body.nome !== undefined) atendFields['Paciente'] = body.nome;
      if (body.data !== undefined) atendFields['Data'] = body.data;
      if (body.hora !== undefined) atendFields['Hora'] = body.hora;
      if (body.valor !== undefined) atendFields['Valor'] = body.valor;
      if (body.status !== undefined) atendFields['Status'] = body.status;
      if (body.paymentDate !== undefined) atendFields['DataPagamento'] = body.paymentDate;
      updateRowObjectById_(getAtendSheet_(), body.id, atendFields);

    /* ---------- Pacientes ---------- */
    } else if (body.action === 'create_patient') {
      if (body.item && typeof body.item === 'object') {
        Object.assign(body, body.item);
      }
      if (isInvalidPatientName_(body.nome) || isInvalidOptionalName_(body.nomeFantasia)) {
        result.success = false;
        result.error = 'Nome de paciente inválido: não é permitido cadastrar exercícios como pacientes.';
        return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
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
      if (body.item && typeof body.item === 'object') {
        Object.assign(body, body.item);
      }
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
      if (body.item && typeof body.item === 'object') {
        Object.assign(body, body.item);
      }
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
          Data: body.data,
          Hora: body.hora,
          DuracaoMin: body.duracaoMin || 50,
          Status: body.status || 'Agendado',
          Observacao: body.observacao || '',
          CalendarId: body.calendarId || DEFAULT_CALENDAR_ID || 'primary'
        };
        if (evId) updObj.CalendarEventId = evId;
        updateRowObjectById_(sAgSingle, body.id, updObj);
      } else {
        sAgSingle.appendRow([
          body.id,
          body.pacienteId || '',
          body.pacienteNome || '',
          body.data || '',
          body.hora || '',
          body.duracaoMin || 50,
          body.valor !== undefined ? body.valor : '',
          body.status || 'Agendado',
          body.observacao || '',
          evId,
          body.calendarId || DEFAULT_CALENDAR_ID || 'primary',
          body.atendimentoId || '',
          new Date().toISOString()
        ]);
      }
      result.calendarEventId = evId;
      result.eventId = evId;
      if (calRes && calRes.warning) result.calendarWarning = calRes.warning;

    } else if (body.action === 'create_schedules_batch' || body.action === 'sync_schedules') {
      var items = Array.isArray(body.items) ? body.items : [];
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
          rowsToAdd.push([
            it.id,
            it.pacienteId || '',
            it.pacienteNome || '',
            it.data || '',
            it.hora || '',
            it.duracaoMin || 50,
            it.valor !== undefined ? it.valor : '',
            it.status || 'Agendado',
            it.observacao || '',
            cId,
            it.calendarId || DEFAULT_CALENDAR_ID || 'primary',
            it.atendimentoId || '',
            nowBatch
          ]);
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
      if (body.item && typeof body.item === 'object') {
        Object.assign(body, body.item);
      }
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
      if (body.item && typeof body.item === 'object') {
        Object.assign(body, body.item);
      }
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
            body.id,
            body.nome,
            body.data,
            body.hora || '',
            body.valor,
            body.status || 'Pendente',
            body.paymentDate || '',
            body.lat || '',
            body.lng || '',
            new Date().toISOString()
          ]));
          result.entryId = body.id;
        }
      }

    } else if (body.action === 'bulk_import') {
      var nowIso = new Date().toISOString();

      // 1. Pacientes
      if (Array.isArray(body.pacientes) && body.pacientes.length > 0) {
        var pRows = body.pacientes.map(function(p) {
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
        });
        var sP = getPacSheet_();
        sP.getRange(sP.getLastRow() + 1, 1, pRows.length, PAC_HEADERS.length).setValues(pRows);
      }

      // 2. Atendimentos
      if (Array.isArray(body.atendimentos) && body.atendimentos.length > 0) {
        var aRows = body.atendimentos.map(function(a) {
          return [a.id, a.nome, a.data, a.hora || '', a.valor, a.status || 'Pendente', a.paymentDate || '', a.lat || '', a.lng || '', a.criadoEm || nowIso];
        });
        var sA = getAtendSheet_();
        sA.getRange(sA.getLastRow() + 1, 1, aRows.length, ATEND_HEADERS.length).setValues(aRows);
      }

      // 3. Evoluções
      if (Array.isArray(body.evolucoes) && body.evolucoes.length > 0) {
        var evoRows = body.evolucoes.map(function(ev) {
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
        });
        var sEvoSheet = getEvoSheet_();
        sEvoSheet.getRange(sEvoSheet.getLastRow() + 1, 1, evoRows.length, EVO_HEADERS.length).setValues(evoRows);
      }

      // 4. Agendamentos
      if (Array.isArray(body.agendamentos) && body.agendamentos.length > 0) {
        var agRows = body.agendamentos.map(function(ag) {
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
        });
        var sAgSheet = getAgendSheet_();
        sAgSheet.getRange(sAgSheet.getLastRow() + 1, 1, agRows.length, AGEND_HEADERS.length).setValues(agRows);
      }

      result.importedCounts = {
        pacientes: (body.pacientes || []).length,
        atendimentos: (body.atendimentos || []).length,
        evolucoes: (body.evolucoes || []).length,
        agendamentos: (body.agendamentos || []).length,
        exercicios: 0,
        rotinas: 0
      };

    } else {
      result.success = false;
      result.handled = false;
      result.error = 'Ação não reconhecida pelo script: ' + body.action +
        '. Publique a versão mais recente do Code.gs (Nova versão) no Apps Script.';
    }

  } catch (err) {
    result.success = false;
    var errMsg = (err && err.message) ? String(err.message) : String(err);
    if (errMsg.indexOf('PIN_LOCKED:') === 0) {
      result.requiresPin = true;
      result.locked = true;
      result.error = errMsg.replace(/^PIN_LOCKED:/, '');
    } else if (errMsg.indexOf('PIN_REQUIRED:') === 0 || errMsg.indexOf('PIN_INVALID:') === 0) {
      result.requiresPin = true;
      result.error = errMsg.replace(/^PIN_(?:REQUIRED|INVALID):/, '');
    } else {
      result.error = 'Exceção interna no script: ' + errMsg;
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
