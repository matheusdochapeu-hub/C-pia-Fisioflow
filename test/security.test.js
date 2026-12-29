const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '../atendimentos.html'), 'utf-8');

function extrairBlocoAnexos() {
  const inicio = html.indexOf('function escapeJsAttr(s)');
  const fimFn = html.indexOf('function patientFileDataUrlSafe_', inicio);
  assert.ok(inicio >= 0 && fimFn > inicio, 'helpers de anexo devem existir');
  const prox = html.indexOf('\nfunction ', fimFn + 'function patientFileDataUrlSafe_'.length);
  return html.slice(inicio, prox < 0 ? html.length : prox);
}

test('anexos de paciente só aceitam PDF/PNG/JPEG/WebP', () => {
  assert.ok(html.includes('accept="application/pdf,image/png,image/jpeg,image/webp"'));
  assert.ok(!html.includes('accept="application/pdf,image/*"'), 'não deve aceitar image/*');
  assert.ok(!html.includes('accept="image/*"'), 'não deve aceitar image/*');
});

test('upload e abertura de anexo usam validação de tipo', () => {
  assert.ok(html.includes('patientFileDataUrlSafe_(base64)'));
  assert.ok(html.includes('patientFileDataUrlSafe_(f.dataUrl)') || html.includes('validatePatientBlob_'));
  assert.ok(html.includes('PATIENT_FILE_MAX_BYTES') || html.includes('MAX_PATIENT_FILE_BYTES'));
});

test('validação de anexo rejeita SVG/HTML e aceita PDF/PNG', () => {
  const bloco = extrairBlocoAnexos();
  const safe = new Function(`${bloco}\nreturn patientFileDataUrlSafe_;`)();

  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const pdf = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n%%EOF').toString('base64');
  const svg = 'data:image/svg+xml;base64,' + Buffer.from('<svg onload="alert(1)"></svg>').toString('base64');
  const svgComoPng = 'data:image/png;base64,' + Buffer.from('<svg onload="alert(1)"></svg>').toString('base64');
  const htmlComoPng = 'data:image/png;base64,' + Buffer.from('<script>alert(1)</script>').toString('base64');
  const htmlPuro = 'data:text/html;base64,' + Buffer.from('<script>alert(1)</script>').toString('base64');

  assert.equal(safe(png), true);
  assert.equal(safe(pdf), true);
  assert.equal(safe(svg), false);
  assert.equal(safe(svgComoPng), false);
  assert.equal(safe(htmlComoPng), false);
  assert.equal(safe(htmlPuro), false);
});

const vm = require('node:vm');
const crypto = require('node:crypto');
const codeGs = fs.readFileSync(path.join(__dirname, '../Code.gs'), 'utf-8');
const swJs = fs.readFileSync(path.join(__dirname, '../sw.js'), 'utf-8');
const indexHtml = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf-8');
const privHtml = fs.readFileSync(path.join(__dirname, '../privacidade.html'), 'utf-8');
const manifestXml = fs.readFileSync(path.join(__dirname, '../android-twa/app/src/main/AndroidManifest.xml'), 'utf-8');

function createSecCodeGsSandbox(opts = {}) {
  const spreadsheets = new Map();
  const driveFiles = new Map();
  const driveFolders = new Map();
  const cacheMap = new Map();
  const scriptProps = new Map([['FISIOFLOW_PIN_KDF_ITERATIONS', '1000']]);
  const sentEmails = [];
  const consoleErrors = [];
  let seq = 1;

  function makeSheet(name) {
    const rows = [];
    return {
      _name: name,
      _rows: rows,
      getName: () => name,
      getLastRow: () => rows.length,
      getMaxColumns: () => Math.max(26, rows[0] ? rows[0].length : 0),
      insertColumnsAfter: () => {},
      setFrozenRows: () => {},
      appendRow: (arr) => { rows.push(arr.slice()); },
      deleteRow: (idx) => { rows.splice(idx - 1, 1); },
      getDataRange: () => ({ getValues: () => (rows.length ? rows.map((r) => r.slice()) : [['']]) }),
      getRange: (r, c, nr = 1, nc = 1) => ({
        setFontWeight: () => {},
        getValues: () => {
          const out = [];
          for (let i = 0; i < nr; i++) {
            const row = rows[r - 1 + i] || [];
            const sl = [];
            for (let j = 0; j < nc; j++) sl.push(row[c - 1 + j]);
            out.push(sl);
          }
          return out;
        },
        setValue: (v) => {
          while (rows.length < r) rows.push([]);
          while (rows[r - 1].length < c) rows[r - 1].push('');
          rows[r - 1][c - 1] = v;
        },
        setValues: (vals) => {
          for (let i = 0; i < vals.length; i++) {
            const ri = r - 1 + i;
            while (rows.length <= ri) rows.push([]);
            for (let j = 0; j < vals[i].length; j++) {
              const ci = c - 1 + j;
              while (rows[ri].length <= ci) rows[ri].push('');
              rows[ri][ci] = vals[i][j];
            }
          }
        }
      })
    };
  }

  function makeSpreadsheet(title, customId = null) {
    const id = customId || ('ss_' + (seq++));
    const sheets = [makeSheet('Página1')];
    const ss = {
      _id: id,
      _sheets: sheets,
      getId: () => id,
      getName: () => title,
      getUrl: () => 'https://docs.google.com/spreadsheets/d/' + id + '/edit',
      getSpreadsheetTimeZone: () => 'America/Sao_Paulo',
      getSheets: () => sheets.slice(),
      getSheetByName: (n) => sheets.find((s) => s._name === n) || null,
      insertSheet: (n) => { const sh = makeSheet(n); sheets.push(sh); return sh; },
      deleteSheet: (sh) => { const i = sheets.indexOf(sh); if (i > -1) sheets.splice(i, 1); }
    };
    spreadsheets.set(id, ss);
    driveFiles.set(id, { _id: id, _trashed: false, isTrashed: () => false, addEditor: () => {}, moveTo: () => {}, setTrashed: () => {} });
    return ss;
  }

  const masterSs = makeSpreadsheet('Master', 'ss_master');
  const rootFolder = {
    _id: 'fld_root',
    isTrashed: () => false,
    getId: () => 'fld_root',
    getName: () => 'Root',
    getFoldersByName: () => ({ hasNext: () => false, next: () => null }),
    createFolder: (n) => ({ _id: 'fld_sub', getId: () => 'fld_sub', getName: () => n, isTrashed: () => false })
  };
  driveFolders.set('fld_root', rootFolder);

  const sandbox = {
    console: { warn: () => {}, log: () => {}, error: (m) => consoleErrors.push(String(m)) },
    Logger: { log: () => {} },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => masterSs,
      openById: (id) => spreadsheets.get(id),
      create: (t) => makeSpreadsheet(t),
      flush: () => {}
    },
    DriveApp: {
      getFileById: (id) => driveFiles.get(id),
      getFolderById: (id) => driveFolders.get(id) || rootFolder,
      getFoldersByName: () => ({ hasNext: () => false, next: () => null }),
      createFolder: () => rootFolder
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (scriptProps.has(k) ? scriptProps.get(k) : null),
        setProperty: (k, v) => { scriptProps.set(k, String(v)); }
      })
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (cacheMap.has(k) ? cacheMap.get(k) : null),
        put: (k, v) => { cacheMap.set(k, String(v)); },
        remove: (k) => { cacheMap.delete(k); }
      })
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (_alg, str) => Array.from(crypto.createHash('sha256').update(String(str), 'utf8').digest(), (b) => (b > 127 ? b - 256 : b)),
      computeHmacSha256Signature: (v, k) => {
        const toBuf = (x) => (typeof x === 'string' ? Buffer.from(x, 'utf8') : Buffer.from(Array.from(x).map((b) => (b < 0 ? b + 256 : b))));
        return Array.from(crypto.createHmac('sha256', toBuf(k)).update(toBuf(v)).digest(), (b) => (b > 127 ? b - 256 : b));
      },
      getUuid: () => crypto.randomUUID(),
      formatDate: (d) => d.toISOString().slice(0, 10)
    },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'conta-interna@example.com' }) },
    CalendarApp: {
      getDefaultCalendar: () => ({ getId: () => 'cal_default', getName: () => 'Agenda Principal' }),
      getCalendarById: () => null,
      getAllCalendars: () => []
    },
    Maps: {
      DirectionFinder: { Mode: { DRIVING: 'DRIVING' } },
      newDirectionFinder: () => {
        const api = {
          setLanguage: () => api,
          setOrigin: () => api,
          setDestination: () => api,
          setMode: () => api,
          getDirections: () => {
            if (opts.mapThrows) throw new Error('MAPS_QUOTA_SECRET_ERROR');
            return { routes: [{ legs: [{ distance: { value: 5000, text: '5 km' }, duration: { value: 600, text: '10 min' }, start_address: 'Rua A', end_address: 'Rua B' }] }] };
          }
        };
        return api;
      }
    },
    MailApp: {
      sendEmail: (m) => {
        if (opts.mailThrows) throw new Error('MAILAPP_INTERNAL_STACK');
        sentEmails.push(m);
      }
    },
    ContentService: {
      MimeType: { JSON: 'application/json', ICAL: 'text/calendar' },
      createTextOutput: (txt) => ({ _content: txt, setMimeType() { return this; }, getContent() { return this._content; } })
    },
    Date, Math, JSON, String, Number, Boolean, Array, Object, RegExp, Error
  };
  vm.createContext(sandbox);
  vm.runInContext(codeGs, sandbox);
  return { sandbox, masterSs, spreadsheets, cacheMap, sentEmails, consoleErrors };
}

test('Itens 3 & 4: conta legada sem PinHash no modo user_drive exige PIN_SETUP_REQUIRED e bloqueia sequestro', () => {
  const { sandbox, masterSs } = createSecCodeGsSandbox();
  const reg = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'register_user', storageMode: 'user_drive', usuarioId: 'usr_ud_legacy',
      email: 'ud.legacy@example.com', pin: '123456', nome: 'Dra. Drive'
    }) }
  }).getContent());
  assert.equal(reg.success, true);

  // Simula conta legada sem PIN
  masterSs.getSheetByName('_Usuarios')._rows[1][8] = '';

  const hijack = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'register_user', storageMode: 'user_drive', usuarioId: 'usr_atacante',
      email: 'ud.legacy@example.com', pin: '999999'
    }) }
  }).getContent());
  assert.equal(hijack.success, false);
  assert.equal(hijack.code, 'PIN_SETUP_REQUIRED');
  assert.equal(hijack.usuarioId, undefined);
});

test('Item 10: novos hashes PBKDF2 usam sal aleatório (4 partes) mantendo compatibilidade com 3 partes e SHA-256', () => {
  const { sandbox } = createSecCodeGsSandbox();
  const h1 = sandbox.hashAccessPin_('123456', 'usr_salted');
  const h2 = sandbox.hashAccessPin_('123456', 'usr_salted');
  assert.match(h1, /^pbkdf2_sha256\$\d+\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
  assert.notEqual(h1, h2, 'Dois hashes do mesmo PIN devem ter sais diferentes');
  assert.equal(sandbox.verifyAccessPin_('123456', 'usr_salted', h1), true);
  assert.equal(sandbox.verifyAccessPin_('654321', 'usr_salted', h1), false);

  // Compatibilidade com formato antigo de 3 partes
  const legacy3Part = 'pbkdf2_sha256$1000$' + sandbox._pbkdf2Sha256Hex_('123456', 'ff_pin_v2:usr_salted', 1000);
  assert.equal(sandbox.verifyAccessPin_('123456', 'usr_salted', legacy3Part), true);

  // Compatibilidade com SHA-256 legado
  const legacySha = sandbox.hashLegacyAccessPin_('123456', 'usr_salted');
  assert.equal(sandbox.verifyAccessPin_('123456', 'usr_salted', legacySha), true);
});

test('Itens 7, 8, 13, 14, 17: stripProto_, allowlist config, Valor/Status, e-mail, formula injection, Maps/MailApp genéricos e sem effectiveUser', () => {
  const env = createSecCodeGsSandbox();
  const { sandbox, spreadsheets, sentEmails } = env;

  // Formula injection: bloqueia +1+IMPORTXML e -1*2 mantendo +5516999990000
  assert.equal(sandbox.sanitizeSpreadsheetCell_('+1+IMPORTXML("http://x","//a")'), "' +1+IMPORTXML(\"http://x\",\"//a\")".replace("' ", "'"));
  assert.equal(sandbox.sanitizeSpreadsheetCell_('-1*2'), "'-1*2");
  assert.equal(sandbox.sanitizeSpreadsheetCell_('\t+1+1'), "'\t+1+1");
  assert.equal(sandbox.sanitizeSpreadsheetCell_('+5516999990000'), '+5516999990000');

  // E-mail inválido rejeitado pela regex real
  const badEmailReg = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'register_user', storageMode: 'user_drive', email: 'a@b', pin: '123456', nome: 'X' }) }
  }).getContent());
  assert.equal(badEmailReg.success, false);

  const reg = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'register_user', usuarioId: 'usr_sec_all', email: 'sec.all@example.com',
      pin: '123456', nome: 'Dra. <img src=x onerror=alert(1)>'
    }) }
  }).getContent());
  assert.equal(reg.success, true);

  // test_calendar não expõe effectiveUser
  const calRes = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'test_calendar', usuarioId: 'usr_sec_all', calendarId: 'sec.all@example.com' }) }
  }).getContent());
  assert.equal(calRes.success, true);
  assert.equal(calRes.effectiveUser, undefined);
  assert.ok(!String(calRes.message || '').includes('conta-interna@example.com'));

  // save_config aplica allowlist de chaves e sanitiza fórmulas
  const cfgRes = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'save_config', usuarioId: 'usr_sec_all',
      config: { NomeProfissional: '=CMD()', ChaveProibida: 'hack', __proto__: { polluted: true } }
    }) }
  }).getContent());
  assert.equal(cfgRes.success, true);
  assert.equal(cfgRes.config.ChaveProibida, undefined);
  assert.equal(cfgRes.config.NomeProfissional, "'=CMD()");

  // create rejeita Valor negativo e Status inválido
  const negVal = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'create', usuarioId: 'usr_sec_all', id: 'e_neg', nome: 'Maria', data: '2026-12-01', valor: -50, status: 'Pendente' }) }
  }).getContent());
  assert.equal(negVal.success, false);

  const badStatus = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'update_status', usuarioId: 'usr_sec_all', id: 'e_neg', status: '=HACK' }) }
  }).getContent());
  assert.equal(badStatus.success, false);

  // stripProto_ protege create_patient contra __proto__ em body.item
  const protoPat = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'create_patient', usuarioId: 'usr_sec_all',
      item: JSON.parse('{"id":"p_ok","nome":"Paciente Seguro","__proto__":{"polluted":"yes"},"constructor":{"x":1}}')
    }) }
  }).getContent());
  assert.equal(protoPat.success, true);
  assert.equal(({}).polluted, undefined);

  // Escape HTML no e-mail de recuperação
  const rst = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'request_pin_reset', email: 'sec.all@example.com' }) }
  }).getContent());
  assert.equal(rst.success, true);
  assert.equal(sentEmails.length, 1);
  assert.ok(!sentEmails[0].htmlBody.includes('<img src=x'));
  assert.ok(sentEmails[0].htmlBody.includes('&lt;img src=x'));

  // account_status enxuto sem PII (email/nome/documento)
  const accSt = JSON.parse(sandbox.doGet({ parameter: { action: 'account_status', usuarioId: 'usr_sec_all' } }).getContent());
  assert.equal(accSt.success, true);
  assert.equal(accSt.email, undefined);
  assert.equal(accSt.nome, undefined);

  // Maps e MailApp em falha retornam mensagens genéricas
  const errEnv = createSecCodeGsSandbox({ mapThrows: true, mailThrows: true });
  errEnv.sandbox.doPost({ postData: { contents: JSON.stringify({ action: 'register_user', usuarioId: 'usr_err', email: 'err@example.com', pin: '123456', nome: 'Err' }) } });
  const errRow = errEnv.masterSs.getSheetByName('_Usuarios')._rows[1];
  errRow[9] = 'pro';
  const mapFail = JSON.parse(errEnv.sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'calc_routes_batch', usuarioId: 'usr_err', pairs: [{ key: 'k1', origin: 'A', destination: 'B' }] }) }
  }).getContent());
  assert.equal(mapFail.routes.k1.ok, false);
  assert.ok(!mapFail.routes.k1.error.includes('MAPS_QUOTA_SECRET_ERROR'));

  const mailFail = JSON.parse(errEnv.sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'request_pin_reset', email: 'err@example.com' }) }
  }).getContent());
  assert.equal(mailFail.success, false);
  assert.ok(!mailFail.error.includes('MAILAPP_INTERNAL_STACK'));
  assert.ok(errEnv.consoleErrors.some((m) => m.includes('MAPS_QUOTA_SECRET_ERROR')));
  assert.ok(errEnv.consoleErrors.some((m) => m.includes('MAILAPP_INTERNAL_STACK')));
});

test('Itens 11, 12, 18, 19, 20: rate limits, CSP, AndroidManifest HTTPS, jsPDF 4.2.1 SRI e SW atualizado', () => {
  const { sandbox } = createSecCodeGsSandbox();
  // Rate limit de track_access após 1000 chamadas
  let lastTrack = null;
  for (let i = 0; i < 1001; i++) {
    lastTrack = JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify({ action: 'track_access', isRegistered: false }) } }).getContent());
  }
  assert.equal(lastTrack.success, false);
  assert.equal(lastTrack.code, 'RATE_LIMIT');

  // Headers/CSP/HTTPS/SRI/SW
  assert.ok(indexHtml.includes('Content-Security-Policy'));
  assert.ok(indexHtml.includes('strict-origin-when-cross-origin'));
  assert.ok(privHtml.includes('Content-Security-Policy'));
  assert.ok(manifestXml.includes('android:usesCleartextTraffic="false"'));
  assert.ok(html.includes('https://cdnjs.cloudflare.com/ajax/libs/jspdf/4.2.1/jspdf.umd.min.js'));
  assert.ok(html.includes('integrity="sha384-qovJwSBbRDPP5cEjCp8S0UP66wrvnjaa60XMOGzTNanrThcrGfXfnZkvgY8N1KT3"'));
  assert.ok(html.includes('crossorigin="anonymous"'));
  assert.ok(swJs.includes("fisioflow-v108"));
  assert.ok(html.includes('submitDevAuth') && html.includes('DEV_AUTH_FAIL_KEY'));
});

test('Item 16: uploadPatientFileToDrive rejeita SVG, conteúdo adulterado e arquivos acima de 30 MB', async () => {
  const blocoInicio = html.indexOf('function escapeJsAttr(s)');
  const blocoFim = html.indexOf('/* Formatador amigável de tamanho de arquivo */');
  assert.ok(blocoInicio >= 0 && blocoFim > blocoInicio);
  const helpersSrc = html.slice(blocoInicio, blocoFim);

  const fnMatch = html.match(/async function uploadPatientFileToDrive\([\s\S]*?\n\}/);
  assert.ok(fnMatch, 'uploadPatientFileToDrive deve existir');

  const ctx = {
    Buffer,
    Uint8Array,
    PATIENT_FILE_MAX_BYTES: 30 * 1024 * 1024,
    config: { userDriveAttachmentsFolderId: 'folder_1' },
    safeMimeType_: (m) => m,
    buildDriveAttachmentFileName: (f) => f.nome || 'anexo',
    getOrCreateUserDriveAttachmentsFolder: async () => 'folder_1',
    uploadFileBlobToDrive: async () => ({ id: 'drive_ok_1' }),
    dbSaveFile: async () => {},
    dataUrlToBlob: (dataUrl) => {
      const [meta, b64] = String(dataUrl).split(',');
      const mime = (meta.match(/data:([^;]+)/) || [])[1] || 'application/octet-stream';
      const buf = Buffer.from(b64 || '', 'base64');
      return {
        type: mime,
        size: buf.length,
        slice: (a, b) => ({ arrayBuffer: async () => buf.subarray(a, b) })
      };
    }
  };
  vm.createContext(ctx);
  vm.runInContext(`${helpersSrc}\n${fnMatch[0]}`, ctx);

  const svgUrl = 'data:image/svg+xml;base64,' + Buffer.from('<svg onload="alert(1)"></svg>').toString('base64');
  await assert.rejects(
    () => ctx.uploadPatientFileToDrive('tok', { id: 'f1', dataUrl: svgUrl, mimeType: 'image/svg+xml' }),
    /não permitido/i
  );

  const pdfOk = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n%%EOF').toString('base64');
  ctx.dataUrlToBlob = () => ({
    type: 'application/pdf',
    size: (31 * 1024 * 1024),
    slice: () => ({ arrayBuffer: async () => Buffer.from('%PDF-1.4') })
  });
  await assert.rejects(
    () => ctx.uploadPatientFileToDrive('tok', { id: 'f2', dataUrl: pdfOk, mimeType: 'application/pdf' }),
    /30 MB/i
  );

  ctx.dataUrlToBlob = (dataUrl) => {
    const buf = Buffer.from(String(dataUrl).split(',')[1], 'base64');
    return { type: 'application/pdf', size: buf.length, slice: (a, b) => ({ arrayBuffer: async () => buf.subarray(a, b) }) };
  };
  const ok = await ctx.uploadPatientFileToDrive('tok', { id: 'f3', nome: 'laudo.pdf', dataUrl: pdfOk, mimeType: 'application/pdf' });
  assert.equal(ok.driveFileId, 'drive_ok_1');
});
