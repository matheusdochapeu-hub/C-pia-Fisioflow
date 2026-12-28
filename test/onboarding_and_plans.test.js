const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const rootDir = path.join(__dirname, '..');
const htmlSource = fs.readFileSync(path.join(rootDir, 'atendimentos.html'), 'utf8');
const codeGsSource = fs.readFileSync(path.join(rootDir, 'Code.gs'), 'utf8');
const swSource = fs.readFileSync(path.join(rootDir, 'sw.js'), 'utf8');
const privacyPath = path.join(rootDir, 'privacidade.html');
const assetlinksPath = path.join(rootDir, '.well-known', 'assetlinks.json');

function extractFn(name, extraScope = {}) {
  const regex = new RegExp(`function\\s+${name}\\s*\\([^{]*\\)\\s*\\{`);
  const match = regex.exec(htmlSource);
  assert.ok(match, `Função ${name} não encontrada em atendimentos.html`);
  let idx = match.index + match[0].length;
  let depth = 1;
  while (idx < htmlSource.length && depth > 0) {
    const ch = htmlSource[idx];
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    idx++;
  }
  const fnSource = htmlSource.slice(match.index, idx);
  const sandbox = Object.assign({ console }, extraScope);
  vm.createContext(sandbox);
  vm.runInContext(fnSource, sandbox);
  return sandbox[name];
}

function extractAsyncFn(name, extraScope = {}) {
  const regex = new RegExp(`async\\s+function\\s+${name}\\s*\\([^{]*\\)\\s*\\{`);
  const match = regex.exec(htmlSource);
  assert.ok(match, `Função assíncrona ${name} não encontrada em atendimentos.html`);
  let idx = match.index + match[0].length;
  let depth = 1;
  while (idx < htmlSource.length && depth > 0) {
    const ch = htmlSource[idx];
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    idx++;
  }
  const fnSource = htmlSource.slice(match.index, idx);
  const sandbox = Object.assign({ console }, extraScope);
  vm.createContext(sandbox);
  vm.runInContext(fnSource, sandbox);
  return sandbox[name];
}

function createCodeGsSandbox(scriptPropsMap = {}, options = {}) {
  const spreadsheets = new Map();
  const driveFiles = new Map();
  const driveFolders = new Map();
  const props = new Map(Object.entries(scriptPropsMap));
  if (!props.has('FISIOFLOW_PIN_KDF_ITERATIONS')) props.set('FISIOFLOW_PIN_KDF_ITERATIONS', '1000');
  let seq = 1;
  let createCount = 0;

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
      deleteRow: (rowIdx1Based) => { rows.splice(rowIdx1Based - 1, 1); },
      getDataRange: () => ({
        getValues: () => (rows.length ? rows.map((r) => r.slice()) : [['']])
      }),
      getRange: (r, c, numRows = 1, numCols = 1) => ({
        getValues: () => {
          const out = [];
          for (let i = 0; i < numRows; i++) {
            const row = rows[r - 1 + i] || [];
            const slice = [];
            for (let j = 0; j < numCols; j++) slice.push(row[c - 1 + j]);
            out.push(slice);
          }
          return out;
        },
        setValue: (val) => {
          while (rows.length < r) rows.push([]);
          while (rows[r - 1].length < c) rows[r - 1].push('');
          rows[r - 1][c - 1] = val;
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

  function makeFolder(name) {
    const id = 'fld_' + (seq++);
    const folder = {
      _id: id,
      _name: name,
      _trashed: false,
      _subfolders: [],
      getId: () => id,
      getName: () => name,
      isTrashed: () => folder._trashed,
      createFolder: (subName) => {
        const sub = makeFolder(subName);
        folder._subfolders.push(sub);
        return sub;
      },
      getFoldersByName: (subName) => {
        const matches = folder._subfolders.filter((f) => f._name === subName && !f._trashed);
        let idx = 0;
        return { hasNext: () => idx < matches.length, next: () => matches[idx++] };
      }
    };
    driveFolders.set(id, folder);
    return folder;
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
      deleteSheet: (sh) => { const idx = sheets.indexOf(sh); if (idx > -1) sheets.splice(idx, 1); }
    };
    spreadsheets.set(id, ss);
    driveFiles.set(id, {
      _id: id,
      _trashed: false,
      isTrashed: () => false,
      addEditor: () => {},
      moveTo: () => {},
      setTrashed: () => {}
    });
    return ss;
  }

  const masterSs = makeSpreadsheet('Master', 'ss_master');
  const rootFolder = makeFolder('Root');

  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => masterSs,
      openById: (id) => {
        const ss = spreadsheets.get(id);
        if (!ss) throw new Error('Spreadsheet not found: ' + id);
        return ss;
      },
      create: (title) => {
        createCount++;
        return makeSpreadsheet(title);
      },
      flush: () => {}
    },
    DriveApp: {
      getFileById: (id) => driveFiles.get(id),
      getFolderById: (id) => driveFolders.get(id) || rootFolder,
      getFoldersByName: () => ({ hasNext: () => false, next: () => null }),
      createFolder: (name) => makeFolder(name)
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (props.has(k) ? props.get(k) : null),
        setProperty: (k, v) => { props.set(k, String(v)); }
      })
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        releaseLock: () => {}
      })
    },
    CacheService: {
      getScriptCache: () => {
        const cache = new Map();
        return {
          get: (k) => (cache.has(k) ? cache.get(k) : null),
          put: (k, v) => { cache.set(k, String(v)); },
          remove: (k) => { cache.delete(k); }
        };
      }
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (_alg, str) => Array.from(crypto.createHash('sha256').update(String(str), 'utf8').digest()),
      computeHmacSha256Signature: (value, key) => {
        const toBuf = (v) => {
          if (typeof v === 'string') return Buffer.from(v, 'utf8');
          if (Array.isArray(v) || ArrayBuffer.isView(v)) return Buffer.from(Array.from(v).map((b) => (b < 0 ? b + 256 : b)));
          return Buffer.from(String(v), 'utf8');
        };
        const buf = crypto.createHmac('sha256', toBuf(key)).update(toBuf(value)).digest();
        return Array.from(buf, (b) => (b > 127 ? b - 256 : b));
      },
      computeRsaSha256Signature: (value, key) => {
        const sign = crypto.createSign('RSA-SHA256');
        sign.update(String(value));
        sign.end();
        return Array.from(sign.sign(String(key)));
      },
      base64EncodeWebSafe: (value) => {
        if (Array.isArray(value)) return Buffer.from(value).toString('base64url');
        return Buffer.from(String(value), 'utf8').toString('base64url');
      },
      getUuid: () => crypto.randomUUID(),
      formatDate: (d) => d.toISOString().slice(0, 10)
    },
    UrlFetchApp: {
      fetch: options.urlFetch || (() => {
        throw new Error('UrlFetchApp não mockado neste teste');
      })
    },
    ContentService: {
      MimeType: { JSON: 'application/json', ICAL: 'text/calendar' },
      createTextOutput: (txt) => ({
        _content: txt,
        setMimeType() { return this; },
        getContent() { return this._content; }
      })
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(codeGsSource, sandbox);
  return { sandbox, masterSs, spreadsheets, getCreateCount: () => createCount };
}

test('Tela Inicial (Login | Primeiro Acesso), Modo Dev com hash e gráficos melhorados presentes e sintaticamente válidos', () => {
  const scripts = [...htmlSource.matchAll(/<script(?:\s+[^>]*)?>([\s\S]*?)<\/script>/gi)];
  for (const m of scripts) {
    const code = m[1].trim();
    if (code) new vm.Script(code);
  }

  assert.ok(htmlSource.includes('id="welcomeAuthScreen"'), 'Deve existir tela inicial direta Login | Primeiro Acesso');
  assert.ok(htmlSource.includes('id="btnChooseLogin"'), 'Deve ter botão Login');
  assert.ok(htmlSource.includes('id="btnChooseFirstAccess"'), 'Deve ter botão Primeiro Acesso');
  assert.ok(htmlSource.includes('id="setupWizardStepper"'), 'Deve ter barra de progresso do passo a passo');
  assert.ok(htmlSource.includes('id="wizardStep1"') && htmlSource.includes('id="wizardStep2"') && htmlSource.includes('id="wizardStep3"') && htmlSource.includes('id="wizardStep4"'), 'Deve ter as 4 etapas do wizard');
  assert.ok(htmlSource.includes('id="setupPinConfirmInput"'), 'Deve exigir confirmação da senha de 6 dígitos no primeiro acesso');
  assert.ok(htmlSource.includes('id="devPreviewBar"'), 'Deve ter barra flutuante do Modo Dev para alternar Free/Premium');
  assert.ok(htmlSource.includes("DEV_AUTHORIZED_HASHES = ['11a3fc9bb0acf807']"), 'Senha do Modo Dev deve estar armazenada apenas como hash FNV-64');
  assert.ok(!htmlSource.includes('DEV_AUTHORIZED_EMAILS'), 'Não deve expor e-mails pessoais no HTML público');
  assert.ok(htmlSource.includes('R$ 29,90') && htmlSource.includes('R$ 304,98') && htmlSource.includes('15% OFF'), 'Preços oficiais R$ 29,90/mês e R$ 304,98/ano (15% OFF) devem constar no modal');
  assert.ok(htmlSource.includes('function buildSingleVitalMetricSvg('), 'Deve possuir gráficos clínicos separados de Sinais Vitais');
  assert.ok(htmlSource.includes('id="userDriveBanner"'), 'Deve possuir banner de conexão/migração para Google Drive pessoal do usuário');
});

test('validateOnboardingStepData valida rigorosamente todas as 4 etapas obrigatórias do Primeiro Acesso', () => {
  const validateOnboardingStepData = extractFn('validateOnboardingStepData');

  assert.equal(validateOnboardingStepData(1, { email: 'invalido', pin: '123456', pinConfirm: '123456' }).ok, false);
  assert.equal(validateOnboardingStepData(1, { email: 'fisio@gmail.com', pin: '1234', pinConfirm: '1234' }).ok, false);
  assert.equal(validateOnboardingStepData(1, { email: 'fisio@gmail.com', pin: '123456', pinConfirm: '654321' }).ok, false);
  assert.equal(validateOnboardingStepData(1, { email: 'fisio@gmail.com', pin: '123456', pinConfirm: '123456' }).ok, true);

  assert.equal(validateOnboardingStepData(2, { name: 'Dr', doc: 'CREFITO-3/12345-F', contact: '(11) 99999-9999' }).ok, false);
  assert.equal(validateOnboardingStepData(2, { name: 'Dra. Camila', doc: '', contact: '(11) 99999-9999' }).ok, false);
  assert.equal(validateOnboardingStepData(2, { name: 'Dra. Camila', doc: 'CREFITO-3/12345-F', contact: '123' }).ok, false);
  assert.equal(validateOnboardingStepData(2, { name: 'Dra. Camila', doc: 'CREFITO-3/12345-F', contact: '(11) 99999-9999' }).ok, true);

  assert.equal(validateOnboardingStepData(3, { skipRoutes: false, street: '', city: '', state: '' }).ok, false);
  assert.equal(validateOnboardingStepData(3, { skipRoutes: false, street: 'Av. Paulista', city: '', state: 'SP' }).ok, false);
  assert.equal(validateOnboardingStepData(3, { skipRoutes: false, street: 'Av. Paulista', city: 'São Paulo', state: '' }).ok, false);
  assert.equal(validateOnboardingStepData(3, { skipRoutes: false, street: 'Av. Paulista', city: 'São Paulo', state: 'SP' }).ok, true);
  assert.equal(validateOnboardingStepData(3, { skipRoutes: true, street: '', city: '', state: '' }).ok, true);

  const composeProviderFullAddress = extractFn('composeProviderFullAddress');
  assert.equal(
    composeProviderFullAddress({ street: 'Av. Paulista', number: '1000', district: 'Bela Vista', city: 'São Paulo', state: 'sp' }),
    'Av. Paulista, 1000 - Bela Vista, São Paulo - SP'
  );
  assert.ok(htmlSource.includes('id="providerCepInput"') && htmlSource.includes('function buscarCepProfissional('), 'Etapa 3 deve possuir Busca CEP e campos separados');
  assert.ok(htmlSource.includes('id="setupDefaultTabWrap" class="hidden"'), 'Aba inicial padrão deve nascer oculta no onboarding (nem Premium vê na tela inicial)');
  assert.ok(htmlSource.includes('function syncDefaultTabSettingVisibility()'), 'Visibilidade da aba inicial padrão deve ser controlada exclusivamente para Configurações + Premium');

  assert.equal(validateOnboardingStepData(4, { consent: false }).ok, false);
  assert.equal(validateOnboardingStepData(4, { consent: true }).ok, true);
});

test('Code.gs: modo user_drive cria ZERO planilhas no Drive do desenvolvedor e migra usuários pioneiros com Premium automático', () => {
  const env = createCodeGsSandbox({ FISIOFLOW_BILLING_SECRET: 'segredo_billing_teste_1234567890abcdef' });
  const { sandbox, getCreateCount } = env;

  // 1. Novo usuário em modo user_drive -> cria ZERO planilhas no Drive do dev!
  const regUd = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'register_user',
        storageMode: 'user_drive',
        onlyNew: true,
        usuarioId: 'usr_ud_001',
        email: 'novo.drive@gmail.com',
        pin: '112233',
        nome: 'Dr. Novo Drive',
        documento: 'CREFITO-3/11111-F'
      })
    }
  }).getContent());
  assert.equal(regUd.success, true);
  assert.equal(regUd.plan, 'free');
  assert.equal(regUd.freePatientLimit, 10);
  assert.equal(regUd.storageMode, 'user_drive');
  assert.equal(regUd.needsDriveSetup, true);
  assert.equal(getCreateCount(), 0, 'Novo usuário em modo user_drive NUNCA deve criar planilha no Drive do desenvolvedor');

  // 2. Vincular planilha criada no Google Drive pessoal do usuário exige PIN
  const linkNoPin = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'link_user_drive_sheet',
        usuarioId: 'usr_ud_001',
        userDriveSheetId: 'user_personal_sheet_abc'
      })
    }
  }).getContent());
  assert.equal(linkNoPin.success, false, 'vincular planilha sem PIN deve ser recusado');
  assert.equal(linkNoPin.requiresPin, true);

  const linkRes = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'link_user_drive_sheet',
        usuarioId: 'usr_ud_001',
        userDriveSheetId: 'user_personal_sheet_abc',
        currentPin: '112233'
      })
    }
  }).getContent());
  assert.equal(linkRes.success, true);
  assert.equal(linkRes.userDriveSheetId, 'user_personal_sheet_abc');

  const stGet = JSON.parse(sandbox.doGet({
    parameter: { action: 'account_status', usuarioId: 'usr_ud_001' }
  }).getContent());
  assert.equal(stGet.success, true);
  assert.equal(stGet.plan, 'free');
  assert.equal(stGet.userDriveSheetId, 'user_personal_sheet_abc');
  assert.equal(stGet.needsMigration, false);

  // 3. Simula usuário pioneiro (legado com planilha antiga e pacientes)
  const legReg = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'register_user',
        usuarioId: 'usr_pioneiro_01',
        email: 'pioneira@gmail.com',
        pin: '445566',
        nome: 'Dra. Pioneira'
      })
    }
  }).getContent());
  assert.equal(legReg.success, true);
  assert.equal(getCreateCount(), 1);

  const pacLeg = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'create_patient',
        usuarioId: 'usr_pioneiro_01',
        id: 'p_leg_1',
        nome: 'Paciente Legado'
      })
    }
  }).getContent());
  assert.equal(pacLeg.success, true);

  // Marca existentes como Pro (Pioneiros)
  const migMark = sandbox.marcarUsuariosExistentesComoPro();
  assert.ok(migMark.updated >= 1);

  // Pioneira faz login na nova versão (storageMode: user_drive, onlyExisting: true)
  const pioneerLogin = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'register_user',
        storageMode: 'user_drive',
        onlyExisting: true,
        usuarioId: 'usr_outro_cel',
        email: 'pioneira@gmail.com',
        pin: '445566'
      })
    }
  }).getContent());
  assert.equal(pioneerLogin.success, true);
  assert.equal(pioneerLogin.plan, 'pro', 'Usuário pioneiro deve receber acesso Premium automático');
  assert.equal(pioneerLogin.needsMigration, true, 'Pioneiro com planilha antiga deve ser sinalizado para migração');

  // Exporta dados legados para copiar ao Drive da pioneira (exige PIN)
  const expNoPin = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'export_legacy_data',
        usuarioId: 'usr_pioneiro_01'
      })
    }
  }).getContent());
  assert.equal(expNoPin.success, false, 'exportar dados legados sem PIN deve ser recusado');
  assert.equal(expNoPin.requiresPin, true);

  const expLeg = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'export_legacy_data',
        usuarioId: 'usr_pioneiro_01',
        currentPin: '445566'
      })
    }
  }).getContent());
  assert.equal(expLeg.success, true);
  assert.equal(expLeg.counts.pacientes, 1);

  // Confirma conclusão da migração -> desvincula planilha antiga, mantém Premium e ativa user_drive
  const confNoPin = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'confirm_legacy_migration',
        usuarioId: 'usr_pioneiro_01',
        userDriveSheetId: 'pioneira_personal_drive_sheet_999'
      })
    }
  }).getContent());
  assert.equal(confNoPin.success, false, 'confirmar migração sem PIN deve ser recusado');
  assert.equal(confNoPin.requiresPin, true);

  const confMig = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'confirm_legacy_migration',
        usuarioId: 'usr_pioneiro_01',
        userDriveSheetId: 'pioneira_personal_drive_sheet_999',
        currentPin: '445566'
      })
    }
  }).getContent());
  assert.equal(confMig.success, true);
  assert.equal(confMig.migrated, true);
  assert.equal(confMig.plan, 'pro');
  assert.equal(confMig.storageMode, 'user_drive');
  assert.equal(confMig.legacySheetTrashed, true, 'Planilha legada deve sair do Drive do desenvolvedor após a migração');
});

test('Code.gs: limite de 10 pacientes ativos no Free em contas legadas e desbloqueio no Premium', () => {
  const { sandbox } = createCodeGsSandbox({ FISIOFLOW_BILLING_SECRET: 'segredo_billing_teste_1234567890abcdef' });

  const reg = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'register_user',
        onlyNew: true,
        usuarioId: 'usr_lim_10',
        email: 'limite10@gmail.com',
        pin: '112233',
        nome: 'Dra. Limite'
      })
    }
  }).getContent());
  assert.equal(reg.success, true);
  assert.equal(reg.plan, 'free');
  assert.equal(reg.freePatientLimit, 10);

  for (let i = 1; i <= 10; i++) {
    const r = JSON.parse(sandbox.doPost({
      postData: {
        contents: JSON.stringify({
          action: 'create_patient',
          usuarioId: 'usr_lim_10',
          id: 'p_' + i,
          nome: 'Paciente ' + i
        })
      }
    }).getContent());
    assert.equal(r.success, true, `Paciente ${i} deveria ser permitido no Free (até 10 ativos)`);
  }

  const eleventh = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'create_patient',
        usuarioId: 'usr_lim_10',
        id: 'p_11',
        nome: 'Paciente 11'
      })
    }
  }).getContent());
  assert.equal(eleventh.success, false);
  assert.equal(eleventh.code, 'PLAN_LIMIT_REACHED');

  const upgrade = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'activate_plan_purchase',
        usuarioId: 'usr_lim_10',
        plan: 'pro',
        planUntil: '2099-12-31',
        billingSecret: 'segredo_billing_teste_1234567890abcdef'
      })
    }
  }).getContent());
  assert.equal(upgrade.success, true);

  const eleventhPro = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'create_patient',
        usuarioId: 'usr_lim_10',
        id: 'p_11',
        nome: 'Paciente 11 Pro'
      })
    }
  }).getContent());
  assert.equal(eleventhPro.success, true);
});

test('Code.gs: conta Free não se autopromove via migração e conta legada pendente não vincula planilha nova', () => {
  const { sandbox } = createCodeGsSandbox();

  // 1. Conta nova (user_drive) não tem planilha legada: confirm_legacy_migration deve recusar.
  const reg = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'register_user', storageMode: 'user_drive', onlyNew: true,
      usuarioId: 'usr_free_sem_legado', email: 'free.sem.legado@gmail.com', pin: '123456', nome: 'Dra. Free'
    }) }
  }).getContent());
  assert.equal(reg.success, true);
  const selfUpgrade = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'confirm_legacy_migration', usuarioId: 'usr_free_sem_legado',
      userDriveSheetId: 'planilha_inventada_1234567890', currentPin: '123456'
    }) }
  }).getContent());
  assert.equal(selfUpgrade.success, false, 'Conta Free não pode se autopromover via confirm_legacy_migration');
  const status = JSON.parse(sandbox.doGet({
    parameter: { action: 'account_status', usuarioId: 'usr_free_sem_legado' }
  }).getContent());
  assert.equal(status.plan, 'free');

  // 2. Conta legada ainda pendente não pode pular a migração usando link_user_drive_sheet.
  const leg = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'register_user', usuarioId: 'usr_legado_pendente', email: 'legado.pendente@gmail.com', pin: '654321', nome: 'Dra. Legada'
    }) }
  }).getContent());
  assert.equal(leg.success, true);
  const link = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'link_user_drive_sheet', usuarioId: 'usr_legado_pendente',
      userDriveSheetId: 'id_novo_qualquer_123456789', currentPin: '654321'
    }) }
  }).getContent());
  assert.equal(link.success, false, 'Conta legada pendente deve concluir a migração assistida antes de vincular nova planilha');

  // 3. Exclusão de conta legada remove a planilha do Drive do desenvolvedor mesmo sem o flag opcional (LGPD).
  const delLegacy = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'delete_account', usuarioId: 'usr_legado_pendente', pin: '654321'
    }) }
  }).getContent());
  assert.equal(delLegacy.success, true);
  assert.equal(delLegacy.spreadsheetTrashed, true, 'Planilha legada deve ser enviada à Lixeira na exclusão da conta');
});

test('Code.gs: bulk_import respeita limite Free, deduplica e neutraliza fórmulas; arquivar é Premium', () => {
  const env = createCodeGsSandbox({ FISIOFLOW_BILLING_SECRET: 'segredo_billing_teste_1234567890abcdef' });
  const { sandbox } = env;
  const reg = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'register_user', onlyNew: true, usuarioId: 'usr_bulk_free',
      email: 'bulk.free@gmail.com', pin: '112233', nome: 'Dra. Bulk'
    }) }
  }).getContent());
  assert.equal(reg.success, true);

  // Arquivar é recurso Premium: bloqueado para Free.
  const createOne = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'create_patient', usuarioId: 'usr_bulk_free', id: 'p_bulk_1', nome: 'Paciente Um'
    }) }
  }).getContent());
  assert.equal(createOne.success, true);
  const archive = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'update_patient', usuarioId: 'usr_bulk_free', id: 'p_bulk_1', arquivado: 'Sim'
    }) }
  }).getContent());
  assert.equal(archive.success, false);
  assert.equal(archive.code, 'PLAN_FEATURE_REQUIRED');

  // 9 pacientes adicionais -> total 10 ativos. Importar mais 1 ativo deve falhar.
  for (let i = 2; i <= 10; i++) {
    const r = JSON.parse(sandbox.doPost({
      postData: { contents: JSON.stringify({
        action: 'create_patient', usuarioId: 'usr_bulk_free', id: 'p_bulk_' + i, nome: 'Paciente ' + i
      }) }
    }).getContent());
    assert.equal(r.success, true);
  }
  const overLimit = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'bulk_import', usuarioId: 'usr_bulk_free',
      pacientes: [{ id: 'p_bulk_11', nome: 'Paciente Onze' }]
    }) }
  }).getContent());
  assert.equal(overLimit.success, false);
  assert.equal(overLimit.code, 'PLAN_LIMIT_REACHED');

  // Duplicados/dados de outro tenant não devem aumentar a contagem indevidamente.
  const duplicateOnly = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'bulk_import', usuarioId: 'usr_bulk_free',
      pacientes: [{ id: 'p_bulk_1', nome: 'Paciente Um' }]
    }) }
  }).getContent());
  assert.equal(duplicateOnly.success, true);
  assert.equal(duplicateOnly.importedCounts.pacientes, 0);

  // Promove para Premium para testar sanitização de fórmula no bulk_import.
  const promo = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'activate_plan_purchase', usuarioId: 'usr_bulk_free', plan: 'pro',
      planUntil: '2099-12-31', billingSecret: 'segredo_billing_teste_1234567890abcdef'
    }) }
  }).getContent());
  assert.equal(promo.success, true);
  const formulaImport = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'bulk_import', usuarioId: 'usr_bulk_free',
      pacientes: [{ id: 'p_formula', nome: '=HYPERLINK("http://exemplo.invalid","Clique")' }]
    }) }
  }).getContent());
  assert.equal(formulaImport.success, true);
  assert.equal(formulaImport.importedCounts.pacientes, 1);
  const userSheet = Array.from(env.spreadsheets.values()).find(ss => String(ss.getName()).indexOf('FisioFlow') === 0);
  assert.ok(userSheet, 'Planilha do tenant deve existir no sandbox');
  const pacRows = userSheet.getSheetByName('Pacientes').getDataRange().getValues();
  const formulaRow = pacRows.find(r => r[0] === 'p_formula');
  assert.ok(formulaRow && String(formulaRow[1]).charAt(0) === "'", 'Célula importada com fórmula deve ser neutralizada');
});

test('Code.gs: rotas e teste de agenda exigem token válido (e rotas exigem Premium)', () => {
  const { sandbox } = createCodeGsSandbox();
  const noAuth = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'calc_routes_batch', pairs: [{ key: 'k1', origin: 'A', destination: 'B' }]
    }) }
  }).getContent());
  assert.equal(noAuth.success, false);
  assert.equal(noAuth.code, 'AUTH_REQUIRED');
  const noAuthCal = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'test_calendar', calendarId: 'x@example.com' }) }
  }).getContent());
  assert.equal(noAuthCal.success, false);
  assert.equal(noAuthCal.code, 'AUTH_REQUIRED');

  const reg = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'register_user', onlyNew: true, usuarioId: 'usr_rota_free',
      email: 'rota.free@gmail.com', pin: '112233', nome: 'Dra. Rota'
    }) }
  }).getContent());
  assert.equal(reg.success, true);
  const freeRoutes = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'calc_routes_batch', usuarioId: 'usr_rota_free',
      pairs: [{ key: 'k1', origin: 'A', destination: 'B' }]
    }) }
  }).getContent());
  assert.equal(freeRoutes.success, false);
  assert.equal(freeRoutes.code, 'PLAN_REQUIRED');
});

test('Code.gs: verificação Google Play calcula plano efetivo e exige configuração do service account', () => {
  const { sandbox } = createCodeGsSandbox();
  const now = Date.now();
  const activeEval = sandbox.evaluatePlaySubscriptionResponse_({
    expiryTimeMillis: String(now + 86400000),
    acknowledgementState: 0,
    subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE'
  }, now);
  assert.equal(activeEval.ok, true);
  assert.equal(activeEval.active, true);
  assert.equal(activeEval.acknowledged, false);
  assert.ok(activeEval.until);

  const expiredEval = sandbox.evaluatePlaySubscriptionResponse_({
    expiryTimeMillis: String(now - 1000),
    acknowledgementState: 1,
    subscriptionState: 'SUBSCRIPTION_STATE_EXPIRED'
  }, now);
  assert.equal(expiredEval.active, false);

  const baseRow = new Array(19).fill('');
  baseRow[9] = 'free';
  baseRow[10] = '';
  baseRow[15] = 'fisioflow_pro_anual';
  baseRow[16] = '2099-01-01T00:00:00.000Z';
  const playPlan = sandbox.getEffectiveUserPlanFromRow_(baseRow);
  assert.equal(playPlan.plan, 'pro');
  assert.equal(playPlan.source, 'play');
  assert.equal(playPlan.playSku, 'fisioflow_pro_anual');

  const expiredRow = baseRow.slice();
  expiredRow[16] = '2000-01-01T00:00:00.000Z';
  const expiredPlan = sandbox.getEffectiveUserPlanFromRow_(expiredRow);
  assert.equal(expiredPlan.plan, 'free');
  assert.equal(expiredPlan.playExpired, true);

  const pioneerRow = baseRow.slice();
  pioneerRow[9] = 'pro';
  pioneerRow[10] = '';
  const pioneerPlan = sandbox.getEffectiveUserPlanFromRow_(pioneerRow);
  assert.equal(pioneerPlan.plan, 'pro');
  assert.equal(pioneerPlan.source, 'account');

  // Sem service account configurado, o endpoint deve falhar de forma explícita e não autopromover.
  const reg = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'register_user', storageMode: 'user_drive', onlyNew: true,
      usuarioId: 'usr_play_no_config', email: 'play.noconfig@gmail.com', pin: '123456', nome: 'Dra. Play'
    }) }
  }).getContent());
  assert.equal(reg.success, true);
  const verify = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'verify_play_purchase', usuarioId: 'usr_play_no_config',
      productId: 'fisioflow_pro_anual', purchaseToken: 'token-de-teste'
    }) }
  }).getContent());
  assert.equal(verify.success, false);
  assert.equal(verify.code, 'PLAY_VERIFICATION_NOT_CONFIGURED');
  const status = JSON.parse(sandbox.doGet({
    parameter: { action: 'account_status', usuarioId: 'usr_play_no_config' }
  }).getContent());
  assert.equal(status.plan, 'free');
});

test('Code.gs: verificação de assinatura Google Play usa service account, grava hash do token e reconhece a compra', () => {
  const { privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' }
  });
  const sa = {
    client_email: 'play-verifier@test.iam.gserviceaccount.com',
    private_key: privateKey,
    private_key_id: 'kid_test_123',
    token_uri: 'https://oauth2.googleapis.com/token'
  };
  let subscriptionExpiry = Date.now() + 86400000;
  let ackCalls = 0;
  const urlFetch = (url, opts) => {
    const address = String(url);
    const response = (code, body) => ({
      getResponseCode: () => code,
      getContentText: () => body
    });
    if (address.includes('oauth2.googleapis.com/token')) {
      assert.ok(opts && opts.payload && String(opts.payload.assertion).split('.').length === 3, 'JWT do service account deve ter 3 partes');
      return response(200, JSON.stringify({ access_token: 'fake-access-token', expires_in: 3600 }));
    }
    if (/:acknowledge$/.test(address)) {
      ackCalls++;
      assert.equal(opts.method, 'post');
      assert.equal(opts.headers.Authorization, 'Bearer fake-access-token');
      return response(204, '');
    }
    if (address.includes('/purchases/subscriptions/')) {
      assert.equal(opts.method, 'get');
      assert.equal(opts.headers.Authorization, 'Bearer fake-access-token');
      return response(200, JSON.stringify({
        expiryTimeMillis: String(subscriptionExpiry),
        acknowledgementState: 0,
        subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
        lineItems: [{ productId: 'fisioflow_pro_anual' }]
      }));
    }
    throw new Error('URL inesperada: ' + address);
  };

  const env = createCodeGsSandbox({
    FISIOFLOW_PLAY_SERVICE_ACCOUNT_JSON: JSON.stringify(sa)
  }, { urlFetch });
  const { sandbox } = env;
  const reg = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'register_user', storageMode: 'user_drive', onlyNew: true,
      usuarioId: 'usr_play_verified', email: 'play.verified@gmail.com', pin: '654321', nome: 'Dra. Play'
    }) }
  }).getContent());
  assert.equal(reg.success, true);

  const token = 'purchase-token-de-teste-abc123';
  const verified = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'verify_play_purchase', usuarioId: 'usr_play_verified',
      productId: 'fisioflow_pro_anual', purchaseToken: token
    }) }
  }).getContent());
  assert.equal(verified.success, true);
  assert.equal(verified.subscriptionActive, true);
  assert.equal(verified.plan, 'pro');
  assert.equal(verified.planSource, 'play');
  assert.equal(verified.basePlan, 'free');
  assert.equal(verified.playSku, 'fisioflow_pro_anual');
  assert.equal(verified.acknowledged, true, 'Compra ativa pendente deve ser reconhecida');
  assert.equal(ackCalls, 1);

  const status = JSON.parse(sandbox.doGet({
    parameter: { action: 'account_status', usuarioId: 'usr_play_verified' }
  }).getContent());
  assert.equal(status.plan, 'pro');
  assert.equal(status.basePlan, 'free');
  assert.equal(status.playSku, 'fisioflow_pro_anual');

  const row = env.masterSs.getSheetByName('_Usuarios').getDataRange().getValues()[1];
  assert.equal(row[15], 'fisioflow_pro_anual');
  assert.equal(row[17], crypto.createHash('sha256').update(token, 'utf8').digest('hex'), 'Deve armazenar apenas o hash do purchase token');
  assert.ok(row[16], 'PlayUntil deve ser preenchido');
  assert.ok(row[18], 'PlayVerifiedAt deve ser preenchido');

  // A mesma compra não pode liberar Premium em outra conta.
  const regOther = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'register_user', storageMode: 'user_drive', onlyNew: true,
      usuarioId: 'usr_play_other', email: 'play.other@gmail.com', pin: '654321', nome: 'Dra. Outra'
    }) }
  }).getContent());
  assert.equal(regOther.success, true);
  const reused = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'verify_play_purchase', usuarioId: 'usr_play_other',
      productId: 'fisioflow_pro_anual', purchaseToken: token
    }) }
  }).getContent());
  assert.equal(reused.success, false);
  assert.equal(reused.code, 'PLAY_TOKEN_ALREADY_USED');
  const otherStatus = JSON.parse(sandbox.doGet({
    parameter: { action: 'account_status', usuarioId: 'usr_play_other' }
  }).getContent());
  assert.equal(otherStatus.plan, 'free');

  // Assinatura expirada: plano efetivo volta a Free, mas o histórico da verificação fica registrado.
  subscriptionExpiry = Date.now() - 1000;
  const expired = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'verify_play_purchase', usuarioId: 'usr_play_verified',
      productId: 'fisioflow_pro_anual', purchaseToken: token
    }) }
  }).getContent());
  assert.equal(expired.success, true);
  assert.equal(expired.subscriptionActive, false);
  assert.equal(expired.plan, 'free');
  const statusExpired = JSON.parse(sandbox.doGet({
    parameter: { action: 'account_status', usuarioId: 'usr_play_verified' }
  }).getContent());
  assert.equal(statusExpired.plan, 'free');
  assert.equal(statusExpired.playVerifiedAt !== '', true);
});

test('Frontend: backup não exporta credenciais, CSV neutraliza fórmulas, JSON inclui anexos e exclusão limpa dados locais', () => {
  const buildBackupProfile = extractFn('buildBackupProfile');
  const csvCell = extractFn('csvCell');
  const profile = buildBackupProfile({
    usuarioId: 'usr_segredo', playPurchaseToken: 'token_sensivel', playSku: 'fisioflow_pro_anual',
    providerName: 'Dra. Teste', providerDoc: 'CREFITO-3/1-F', homeAddress: 'Rua A',
    carKmPerLiter: 12, gasPrice: 5.8, plan: 'free', storageMode: 'user_drive',
    scriptUrl: 'https://script.google.com/macros/s/segredo/exec'
  });
  assert.equal(profile.providerName, 'Dra. Teste');
  assert.equal(profile.usuarioId, undefined, 'Backup não deve conter o token de sessão');
  assert.equal(profile.playPurchaseToken, undefined, 'Backup não deve conter purchase token');
  assert.equal(profile.scriptUrl, undefined, 'Backup não deve conter URL/credencial do backend');

  assert.equal(csvCell('=1+1'), "'=1+1", 'CSV deve neutralizar fórmulas');
  assert.equal(csvCell('+SUM(A1:A2)'), "'+SUM(A1:A2)");
  assert.equal(csvCell('a;b'), '"a;b"', 'CSV deve proteger delimitadores');

  assert.ok(htmlSource.includes('async function clearAllPatientFiles('), 'Deve existir limpeza dos anexos no IndexedDB');
  assert.ok(htmlSource.includes('async function wipeLocalAppData('), 'Deve existir limpeza central de dados locais');
  assert.ok(htmlSource.includes('await wipeLocalAppData(true);'), 'Exclusão de conta deve apagar também anexos/sessionStorage');
  assert.ok(htmlSource.includes('await wipeLocalAppData(false);'), 'Sair deve apagar anexos/sessionStorage');
  assert.ok(htmlSource.includes("setUserDriveDirty(false)"), 'Sincronização deve controlar alterações pendentes');

  assert.ok(htmlSource.includes('async function exportBackup(fmt)'), 'Backup JSON deve ser assíncrono para ler os anexos do IndexedDB');
  assert.ok(htmlSource.includes('anexosIncluidos: anexos.length > 0'), 'Backup JSON deve informar quando inclui anexos');
  assert.ok(htmlSource.includes('async function restoreBackupAttachments('), 'Importação deve restaurar anexos locais');
  assert.ok(htmlSource.includes('restoreBackupAttachments(newAnexos, existingFileIds)'), 'Anexos do backup devem ser restaurados no IndexedDB');
  assert.ok(!htmlSource.includes('não entram no backup'), 'Backup não pode continuar dizendo que anexos ficam de fora');
  const privacySource = fs.readFileSync(privacyPath, 'utf8');
  assert.ok(privacySource.includes('backup JSON'), 'Política de privacidade deve documentar anexos no backup JSON');
});

test('Frontend: planilha do Drive inclui aba Anexos e o payload leva os metadados dos arquivos', () => {
  const buildUserDriveSheetPayload = extractFn('buildUserDriveSheetPayload');
  const base = { pacientes: [], atendimentos: [], evolucoes: [], agendamentos: [], configuracao: {} };
  assert.equal(buildUserDriveSheetPayload(base).length, 5, 'Sem a aba Anexos, o payload mantém as 5 abas originais');
  const ranges = buildUserDriveSheetPayload(Object.assign({}, base, {
    includeAnexos: true,
    anexos: [{
      id: 'f_1', pacienteId: 'p_1', tipo: 'exame', nome: 'laudo.pdf',
      mimeType: 'application/pdf', driveFileId: 'drv_123',
      data: '2026-12-21T12:00:00.000Z', size: 1234
    }]
  }));
  assert.equal(ranges.length, 6);
  const anexos = ranges.find((r) => r.range === 'Anexos!A1');
  assert.ok(anexos, 'Aba Anexos deve entrar no payload quando habilitada');
  assert.deepEqual(Array.from(anexos.values[0]), ['ID', 'PacienteID', 'Tipo', 'Nome', 'MimeType', 'DriveFileId', 'Data', 'Size']);
  assert.equal(anexos.values[1][0], 'f_1');
  assert.equal(anexos.values[1][5], 'drv_123');

  assert.ok(htmlSource.includes("title: 'Anexos'"), 'Planilha nova deve criar a aba Anexos');
  assert.ok(htmlSource.includes("rangesToClear.push('Anexos!A:H')"), 'Sincronização deve limpar a aba Anexos antes de regravá-la');
  assert.ok(htmlSource.includes('async function syncPendingAttachmentsToDrive'));
  assert.ok(htmlSource.includes('async function ensureUserDriveAttachmentsSheet'));
  assert.ok(htmlSource.includes('async function trashUserDriveAttachmentsFolder'));
  assert.ok(htmlSource.includes('USER_DRIVE_PENDING_DELETIONS_KEY'));
  const privacySource = fs.readFileSync(privacyPath, 'utf8');
  assert.ok(privacySource.includes('FisioFlow — Anexos'), 'Privacidade deve documentar a pasta de anexos no Google Drive');
});

test('Frontend: hidratação dos anexos valida IDs e preserva o dataUrl local', async () => {
  const stored = [{
    id: 'f_existing', pacienteId: 'p_1', tipo: 'exame', nome: 'old.pdf',
    mimeType: 'application/pdf', dataUrl: 'data:application/pdf;base64,AAAA',
    driveFileId: 'drv_old', size: 10
  }];
  const hydrate = extractAsyncFn('hydrateAttachmentsFromSheetRows', {
    dbGetAllFiles: async () => stored.slice(),
    dbSaveFile: async (file) => {
      const idx = stored.findIndex((x) => x.id === file.id);
      if(idx >= 0) stored[idx] = file; else stored.push(file);
    },
    safeMimeType_: (m) => {
      const s = String(m || '').trim();
      return /^[A-Za-z0-9.+-]+\/[A-Za-z0-9.+-]+$/.test(s) ? s : 'application/octet-stream';
    }
  });
  const count = await hydrate([
    {
      ID: 'f_existing', PacienteID: 'p_1', Tipo: 'exame', Nome: 'novo.pdf',
      MimeType: 'application/pdf', DriveFileId: 'drv_new',
      Data: '2026-12-21T12:00:00.000Z', Size: '99'
    },
    {
      ID: "x');alert(1);//", PacienteID: 'p_1', Tipo: 'exame', Nome: 'evil',
      MimeType: 'text/html', DriveFileId: 'drv_bad', Data: '', Size: '1'
    },
    {
      ID: 'f_new', PacienteID: 'p_1', Tipo: 'documento', Nome: 'doc.pdf',
      MimeType: 'application/pdf', DriveFileId: 'drv_2',
      Data: '2026-12-22T12:00:00.000Z', Size: '10'
    }
  ]);
  assert.equal(count, 2);
  assert.equal(stored.length, 2);
  const existing = stored.find((f) => f.id === 'f_existing');
  assert.equal(existing.dataUrl, 'data:application/pdf;base64,AAAA', 'Cache local deve ser preservado');
  assert.equal(existing.driveFileId, 'drv_new');
  assert.equal(existing.nome, 'novo.pdf');
  assert.equal(stored.some((f) => String(f.id).includes('alert')), false, 'IDs inseguros da planilha devem ser ignorados');
});

test('Frontend: upload de anexo grava DriveFileId e recria a pasta se o ID estiver inválido', async () => {
  let saved = null;
  let uploadCalls = 0;
  const folderForces = [];
  const upload = extractAsyncFn('uploadPatientFileToDrive', {
    config: { userDriveAttachmentsFolderId: 'folder_old' },
    dataUrlToBlob: () => ({ type: 'application/pdf', size: 10 }),
    buildDriveAttachmentFileName: () => 'FisioFlow - Paciente - Exame - laudo.pdf',
    safeMimeType_: (m) => m || 'application/octet-stream',
    getOrCreateUserDriveAttachmentsFolder: async (_token, force) => {
      folderForces.push(!!force);
      return force ? 'folder_new' : 'folder_old';
    },
    uploadFileBlobToDrive: async (_token, _blob, _name, _mime, folderId) => {
      uploadCalls += 1;
      assert.equal(folderId, uploadCalls === 1 ? 'folder_old' : 'folder_new');
      if(uploadCalls === 1){
        const err = new Error('folder 404');
        err.status = 404;
        throw err;
      }
      return { id: 'drv_new' };
    },
    dbSaveFile: async (f) => { saved = f; }
  });
  const file = {
    id: 'f_1', pacienteId: 'p_1', tipo: 'exame', nome: 'laudo.pdf',
    dataUrl: 'data:application/pdf;base64,AAAA', mimeType: 'application/pdf'
  };
  const result = await upload('token', file);
  assert.equal(result.driveFileId, 'drv_new');
  assert.equal(saved.driveFileId, 'drv_new');
  assert.deepEqual(folderForces, [false, true], 'Primeiro usa o cache; após 404 força a recriação da pasta');
  assert.equal(uploadCalls, 2);
  assert.ok(htmlSource.includes("appProperties: { fisioflowRole: 'attachments' }"));
  assert.ok(htmlSource.includes('uploadType=resumable'));
  assert.ok(htmlSource.includes('uploadType=multipart'));
});

test('Frontend: matriz exata Free (10 ativos + recursos liberados) vs Premium (16 itens), Modo Dev e Play Store', () => {
  const patients10 = Array.from({ length: 10 }, (_, idx) => ({ id: String(idx + 1), arquivado: 'Não' }));
  let devOverrideVal = '';
  const scope = {
    config: { usuarioId: 'usr_free_1', plan: 'free', planBase: 'free', storageMode: 'user_drive', scriptUrl: 'https://script.google.com/macros/s/test/exec' },
    patients: patients10,
    FREE_MAX_ACTIVE_PATIENTS: 10,
    PLAY_BILLING_PRO_PRODUCT_ID: 'fisioflow_pro_mensal',
    PLAY_BILLING_PRO_ANNUAL_ID: 'fisioflow_pro_anual',
    getDevPlanOverride: () => devOverrideVal,
    PRO_FEATURE_CATALOG: {
      unlimited_patients: {}, archive_patients: {}, patient_record_pdf: {},
      patient_birthdays: {}, batch_scheduling: {}, agenda_views: {},
      batch_reschedule: {}, routes_assistant: {}, editable_shortcuts: {},
      vital_signs_chart: {}, single_evolution_pdf: {}, batch_payment: {},
      batch_price_adjust: {}, financial_reports_full: {}, pdf_editor: {},
      default_tab_custom: {}, patient_color_palette_full: {}
    },
    CENTRAL_ACCOUNT_ACTIONS: [
      'register_user', 'update_pin', 'delete_account',
      'request_pin_reset', 'confirm_pin_reset',
      'link_user_drive_sheet', 'export_legacy_data', 'confirm_legacy_migration',
      'track_access', 'activate_plan_purchase', 'verify_play_purchase'
    ]
  };
  vm.createContext(scope);
  ['isDemoSession', 'getActivePlan', 'isProPlan', 'countActivePatients', 'hasPlanFeature', 'canCreateActivePatient', 'isCentralAccountAction'].forEach((fnName) => {
    const regex = new RegExp(`function\\s+${fnName}\\s*\\([^{]*\\)\\s*\\{`);
    const m = regex.exec(htmlSource);
    let idx = m.index + m[0].length;
    let d = 1;
    while (idx < htmlSource.length && d > 0) {
      if (htmlSource[idx] === '{') d++;
      else if (htmlSource[idx] === '}') d--;
      idx++;
    }
    vm.runInContext(htmlSource.slice(m.index, idx), scope);
  });

  // Plano Free com 10 ativos: bloqueia 11º paciente e os 16 recursos exclusivos Premium
  assert.equal(scope.getActivePlan(), 'free');
  assert.equal(scope.canCreateActivePatient(), false);
  ['archive_patients', 'patient_record_pdf', 'patient_birthdays', 'batch_scheduling', 'agenda_views',
   'batch_reschedule', 'routes_assistant', 'editable_shortcuts', 'vital_signs_chart', 'single_evolution_pdf',
   'batch_payment', 'batch_price_adjust', 'financial_reports_full', 'pdf_editor', 'default_tab_custom',
   'patient_color_palette_full']
    .forEach((k) => assert.equal(scope.hasPlanFeature(k), false, `Recurso ${k} deve ser exclusivo do Premium`));

  // Recursos NÃO marcados como Premium permanecem liberados no Free (Google Agenda, Backup, etc.)
  assert.equal(scope.hasPlanFeature('calendar_sync'), true);
  assert.equal(scope.hasPlanFeature('backup_export'), true);

  // O simulador de planos NÃO pode elevar uma conta real: é apenas prévia do Modo Demonstração.
  devOverrideVal = 'pro';
  assert.equal(scope.getActivePlan(), 'free', 'Conta real Free não pode ser promovida pelo simulador Dev');
  assert.equal(scope.hasPlanFeature('vital_signs_chart'), false);

  // No Modo Demonstração (dados fictícios) o simulador pode alternar Free <-> Premium para prévia.
  const realScriptUrl = scope.config.scriptUrl;
  scope.config.scriptUrl = 'demo';
  assert.equal(scope.getActivePlan(), 'pro', 'Demonstração libera Premium por padrão');
  devOverrideVal = 'free';
  assert.equal(scope.getActivePlan(), 'free', 'Simulador pode mostrar a experiência Free na demonstração');
  assert.equal(scope.hasPlanFeature('routes_assistant'), false);
  devOverrideVal = '';
  scope.config.scriptUrl = realScriptUrl;

  // Assinatura Google Play local permanece Premium mesmo quando o servidor informa plano-base Free.
  scope.config.planBase = 'free';
  scope.config.plan = 'free';
  scope.config.playSku = 'fisioflow_pro_anual';
  assert.equal(scope.getActivePlan(), 'pro', 'Assinatura Google Play ativa não pode ser sobrescrita pelo plano-base Free');
  scope.config.playUntil = '2099-01-01T00:00:00.000Z';
  assert.equal(scope.getActivePlan(), 'pro', 'Assinatura Google Play vigente mantém Premium');
  scope.config.playUntil = '2000-01-01T00:00:00.000Z';
  assert.equal(scope.getActivePlan(), 'free', 'Assinatura Google Play expirada deixa de dar Premium');
  scope.config.playUntil = '';
  delete scope.config.playSku;
  assert.equal(scope.getActivePlan(), 'free', 'Cancelada a assinatura local, volta ao plano-base Free');

  // plano-base Premium do servidor (Pioneiro) continua valendo, mas expira por planUntil.
  scope.config.planBase = 'pro';
  scope.config.planUntil = '2099-12-31';
  assert.equal(scope.getActivePlan(), 'pro');
  scope.config.planUntil = '2000-01-01';
  assert.equal(scope.getActivePlan(), 'free');
  scope.config.planBase = 'free';
  scope.config.planUntil = '';

  // Sem usuarioId não há Premium (evita bypass por config local sem conta).
  const savedUsuarioId = scope.config.usuarioId;
  delete scope.config.usuarioId;
  assert.equal(scope.getActivePlan(), 'free');
  scope.config.usuarioId = savedUsuarioId;
  scope.config.plan = 'free';

  // Isolamento de dados clínicos: ações clínicas NÃO são enviadas ao servidor central
  assert.equal(scope.isCentralAccountAction('create_patient'), false);
  assert.equal(scope.isCentralAccountAction('create_evolution'), false);
  assert.equal(scope.isCentralAccountAction('register_user'), true);
  assert.equal(scope.isCentralAccountAction('link_user_drive_sheet'), true);

  // Ativos obrigatórios Play Store, SW e desvinculação do FisioFlow original
  assert.ok(fs.existsSync(privacyPath), 'privacidade.html deve existir para submissão na Play Store');
  const privacyHtml = fs.readFileSync(privacyPath, 'utf8');
  assert.ok(privacyHtml.includes('id="exclusao"'), 'privacidade.html deve conter seção de exclusão de conta');
  assert.ok(privacyHtml.includes('R$ 29,90') && privacyHtml.includes('R$ 304,98'), 'privacidade.html deve refletir preços corretos');
  assert.ok(fs.existsSync(assetlinksPath), '.well-known/assetlinks.json deve existir para TWA');
  assert.doesNotThrow(() => JSON.parse(fs.readFileSync(assetlinksPath, 'utf8')), 'assetlinks.json deve ser JSON válido');
  assert.ok(htmlSource.includes("async function previewPatientFormRoutes(currentPatId){\r\n  if(typeof requireProFeature === 'function' && !requireProFeature('routes_assistant')) return;") || htmlSource.includes("async function previewPatientFormRoutes(currentPatId){\n  if(typeof requireProFeature === 'function' && !requireProFeature('routes_assistant')) return;"), 'Cálculo de distância na ficha do paciente deve ser exclusivo do Premium');
  assert.ok(htmlSource.includes("function updateScheduleModalRouteAnalysis()") && htmlSource.includes("!hasPlanFeature('routes_assistant')"), 'Análise automática de rota no modal de agendamento deve respeitar plano Premium');
  assert.ok(htmlSource.includes("function exportFinancialReportPDF(mode){\r\n  if(typeof requireProFeature === 'function' && !requireProFeature('financial_reports_full')) return;") || htmlSource.includes("function exportFinancialReportPDF(mode){\n  if(typeof requireProFeature === 'function' && !requireProFeature('financial_reports_full')) return;"), 'Relatório Completo e Consolidado Anual em PDF devem ser exclusivos do Premium');
  assert.ok(!htmlSource.includes('id="btnWelcomeToFlowLink"'), 'Tela inicial não deve exibir botão de redirecionamento para o TOFlow');
  assert.ok(!htmlSource.includes('1006150921481-phsaf0s3j0ie65d69j3l1uth3b895148'), 'atendimentos.html não deve usar o Client ID OAuth do projeto antigo');
  assert.ok(htmlSource.includes('475058268475-dplfvik14ntar091j2mltlpc8tbbjsln.apps.googleusercontent.com'), 'atendimentos.html deve usar o novo Client ID OAuth dedicado do FisioFlow App');
  assert.ok(htmlSource.includes('async function syncPlayStorePurchasesOnStartup('), 'Deve suportar restauração automática e manual de assinaturas Google Play');
  assert.ok(htmlSource.includes("action: 'verify_play_purchase'"), 'Frontend deve verificar a assinatura no servidor via verify_play_purchase');
  assert.ok(!htmlSource.includes('applyPlayStoreProEntitlement(active.itemId'), 'Frontend não pode conceder Premium local quando o servidor falha');
  assert.ok(!htmlSource.includes('await applyPlayStoreProEntitlement(sku, purchaseToken'), 'Frontend não pode conceder Premium local sem confirmação do servidor');
  assert.ok(!htmlSource.includes('await applyPlayStoreProEntitlement(active.itemId'), 'Frontend não pode conceder Premium local em falha de restauração');
  assert.ok(htmlSource.includes('Não foi possível confirmar a assinatura com o servidor'), 'Falha de verificação deve ser fail-closed');
  assert.ok(codeGsSource.includes('PLAY_TOKEN_ALREADY_USED'), 'Code.gs deve rejeitar o mesmo purchase token em outra conta');
  assert.ok(codeGsSource.includes("action === 'verify_play_purchase'"), 'Code.gs deve expor a verificação server-side de assinatura');
  assert.ok(codeGsSource.includes('FISIOFLOW_PLAY_SERVICE_ACCOUNT_JSON'), 'Code.gs deve usar service account configurada em Script Properties');
  assert.ok(htmlSource.includes('id="btnRestorePlayPurchase"'), 'Modal de upgrade na Play Store deve oferecer botão de restaurar assinatura');
  assert.ok(fs.existsSync(path.join(rootDir, 'PLAY_STORE_CHECKLIST.md')), 'PLAY_STORE_CHECKLIST.md deve existir');
  assert.ok(fs.existsSync(path.join(rootDir, 'playstore-assets', 'icon-512x512.png')), 'Ícone 512x512 para Play Store deve existir');
  assert.ok(fs.existsSync(path.join(rootDir, 'playstore-assets', 'feature-graphic-1024x500.png')), 'Feature Graphic 1024x500 para Play Store deve existir');
  assert.ok(fs.existsSync(path.join(rootDir, 'android-twa', 'app', 'src', 'main', 'res', 'mipmap-anydpi-v26', 'ic_launcher.xml')), 'Ícone adaptativo Android TWA deve existir');
  const twaManifestXml = fs.readFileSync(path.join(rootDir, 'android-twa', 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
  const twaGradle = fs.readFileSync(path.join(rootDir, 'android-twa', 'app', 'build.gradle'), 'utf8');
  assert.ok(fs.existsSync(path.join(rootDir, '.nojekyll')), '.nojekyll deve existir para GitHub Pages servir arquivos sem processamento Jekyll');
  assert.ok(twaManifestXml.includes('android:allowBackup="false"'), 'AndroidManifest.xml deve desabilitar allowBackup para proteção de dados clínicos');
  assert.ok(twaGradle.includes('targetSdk 36') && twaGradle.includes('signingConfigs'), 'build.gradle do TWA deve mirar targetSdk 36 e suportar signingConfigs');
  assert.ok(twaGradle.includes("hostName: 'matheusdochapeu-hub.github.io'") && twaGradle.includes("applicationId: 'io.github.matheusdochapeu_hub.fisioflow'"), 'TWA deve apontar diretamente para o GitHub Pages sem dependência de Netlify');
  assert.ok(!htmlSource.includes('class="welcome-choice-arrow"'), 'Cards da tela inicial não devem exibir setas à direita');
  assert.ok(swSource.includes("fisioflow-v105"), 'sw.js deve estar com CACHE_VERSION atualizado');
  assert.ok(!htmlSource.includes('AKfycbyPVtxIN2llbdL63tSDVKcKOR6MHIkj6Ond_F_t-UYFAPNse63EgrMcnoBtWkVasTSH'), 'atendimentos.html não deve apontar para o Apps Script do FisioFlow original');
  assert.ok(!codeGsSource.includes('15KQib53SsZE-Se-MIfu1SmNSsIVZ8Q1J'), 'Code.gs não deve apontar para a pasta do Drive do FisioFlow original');
});
