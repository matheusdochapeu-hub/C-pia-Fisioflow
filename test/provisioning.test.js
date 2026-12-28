const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const codeGsPath = path.join(__dirname, '..', 'Code.gs');
const htmlPath = path.join(__dirname, '..', 'atendimentos.html');
const codeGsSource = fs.readFileSync(codeGsPath, 'utf8');
const htmlSource = fs.readFileSync(htmlPath, 'utf8');

function createMockAppsScriptEnv() {
  const spreadsheets = new Map();
  const driveFiles = new Map();
  const driveFolders = new Map();
  const scriptProps = new Map();
  scriptProps.set('FISIOFLOW_PIN_KDF_ITERATIONS', '1000');
  const sentEmails = [];
  let seq = 1;

  function makeSheet(name) {
    const rows = [];
    let frozen = 0;
    return {
      _name: name,
      _rows: rows,
      getName: () => name,
      getLastRow: () => rows.length,
      getMaxColumns: () => Math.max(26, rows[0] ? rows[0].length : 0),
      insertColumnsAfter: () => {},
      setFrozenRows: (n) => { frozen = n; },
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

  function makeFolder(name, parentId = null) {
    const id = 'fld_' + (seq++);
    const folder = {
      _id: id,
      _name: name,
      _parentId: parentId,
      _trashed: false,
      _subfolders: [],
      getId: () => id,
      getName: () => name,
      getUrl: () => 'https://drive.google.com/drive/folders/' + id,
      isTrashed: () => folder._trashed,
      createFolder: (subName) => {
        const sub = makeFolder(subName, id);
        folder._subfolders.push(sub);
        return sub;
      },
      getFoldersByName: (subName) => {
        const matches = folder._subfolders.filter((f) => f._name === subName && !f._trashed);
        let idx = 0;
        return {
          hasNext: () => idx < matches.length,
          next: () => matches[idx++]
        };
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
      _title: title,
      _sheets: sheets,
      getId: () => id,
      getName: () => title,
      getUrl: () => 'https://docs.google.com/spreadsheets/d/' + id + '/edit',
      getSpreadsheetTimeZone: () => 'America/Sao_Paulo',
      getSheets: () => sheets.slice(),
      getSheetByName: (n) => sheets.find((s) => s._name === n) || null,
      insertSheet: (n) => {
        const sh = makeSheet(n);
        sheets.push(sh);
        return sh;
      },
      deleteSheet: (sh) => {
        const idx = sheets.indexOf(sh);
        if (idx > -1) sheets.splice(idx, 1);
      }
    };
    spreadsheets.set(id, ss);

    const file = {
      _id: id,
      _name: title,
      _folderId: 'ROOT',
      _editors: [],
      _trashed: false,
      getId: () => id,
      getName: () => title,
      isTrashed: () => file._trashed,
      setTrashed: (flag) => { file._trashed = !!flag; },
      addEditor: (email) => { file._editors.push(email); },
      moveTo: (folder) => { file._folderId = folder.getId(); }
    };
    driveFiles.set(id, file);
    return ss;
  }

  const masterSs = makeSpreadsheet('FisioFlow MASTER', 'ss_master');
  const masterPac = masterSs.insertSheet('Pacientes');
  masterPac.appendRow(['ID', 'Nome']);
  masterPac.appendRow(['p_master_1', 'Paciente Secreto Master']);

  let createCount = 0;

  const sandbox = {
    console: { warn: () => {}, log: () => {}, error: () => {} },
    Logger: { log: () => {} },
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
      getFileById: (id) => {
        const f = driveFiles.get(id);
        if (!f) throw new Error('File not found: ' + id);
        return f;
      },
      getFolderById: (id) => {
        const f = driveFolders.get(id);
        if (!f) throw new Error('Folder not found: ' + id);
        return f;
      },
      getFoldersByName: (name) => {
        const matches = [...driveFolders.values()].filter((f) => f._name === name && !f._trashed);
        let idx = 0;
        return {
          hasNext: () => idx < matches.length,
          next: () => matches[idx++]
        };
      },
      createFolder: (name) => makeFolder(name),
      searchFiles: () => {
        const matches = [...driveFiles.values()].filter((f) => !f._trashed && f._name.includes('FisioFlow'));
        let idx = 0;
        return {
          hasNext: () => idx < matches.length,
          next: () => matches[idx++]
        };
      }
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (scriptProps.has(k) ? scriptProps.get(k) : null),
        setProperty: (k, v) => { scriptProps.set(k, String(v)); }
      })
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        releaseLock: () => {}
      })
    },
    ContentService: {
      MimeType: { JSON: 'application/json', ICAL: 'text/calendar' },
      createTextOutput: (text) => ({
        _text: text,
        _mime: '',
        setMimeType(m) { this._mime = m; return this; },
        getContent() { return this._text; }
      })
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (algo, input) => {
        const buf = crypto.createHash('sha256').update(String(input), 'utf8').digest();
        return Array.from(buf, (b) => (b > 127 ? b - 256 : b));
      },
      computeHmacSha256Signature: (value, key) => {
        const toBuf = (v) => {
          if (typeof v === 'string') return Buffer.from(v, 'utf8');
          if (Array.isArray(v) || ArrayBuffer.isView(v)) return Buffer.from(Array.from(v).map((b) => (b < 0 ? b + 256 : b)));
          return Buffer.from(String(v), 'utf8');
        };
        const buf = crypto.createHmac('sha256', toBuf(key)).update(toBuf(value)).digest();
        return Array.from(buf, (b) => (b > 127 ? b - 256 : b));
      },
      getUuid: () => crypto.randomUUID(),
      formatDate: (d) => d.toISOString().slice(0, 10),
      parseDate: (s) => new Date(s.replace(' ', 'T'))
    },
    MailApp: {
      sendEmail: (opts) => {
        sentEmails.push(opts);
      }
    }
  };

  vm.createContext(sandbox);
  vm.runInContext(codeGsSource, sandbox);

  return {
    sandbox,
    masterSs,
    spreadsheets,
    driveFiles,
    driveFolders,
    sentEmails,
    makeSpreadsheet,
    getCreateCount: () => createCount
  };
}

test('Code.gs não chama funções helper_* indefinidas (evita regressão getExeSheet_/getRotSheet_)', () => {
  const defined = new Set();
  for (const m of codeGsSource.matchAll(/^\s*function\s+([A-Za-z0-9_$]+)\s*\(/gm)) {
    defined.add(m[1]);
  }
  const missing = [];
  for (const m of codeGsSource.matchAll(/\b([a-z][A-Za-z0-9$]+_)\s*\(/g)) {
    if (!defined.has(m[1]) && !missing.includes(m[1])) {
      missing.push(m[1]);
    }
  }
  assert.deepEqual(missing, [], 'Todas as funções internas *_ chamadas em Code.gs devem existir');
});

test('register_user repetido 10x com a mesma conta e PIN cria apenas 1 planilha na pasta dedicada do Drive', () => {
  const env = createMockAppsScriptEnv();
  const { sandbox, masterSs, driveFiles, driveFolders } = env;

  const firstRaw = sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'register_user',
        usuarioId: 'usr_device_1',
        email: 'Fisio.Externa@Gmail.com',
        pin: '246810',
        nome: 'Dra. Ana Silva',
        documento: 'CREFITO-3/99999-F'
      })
    }
  });
  const first = JSON.parse(firstRaw.getContent());

  assert.equal(first.success, true);
  assert.equal(first.usuarioId, 'usr_device_1');
  assert.equal(first.hasPin, true);
  assert.ok(first.spreadsheetId, 'Deve retornar o ID da planilha criada');
  assert.equal(env.getCreateCount(), 1, 'Deve criar exatamente 1 planilha no primeiro cadastro');

  // Garante que o PIN foi salvo apenas como hash SHA-256 (nunca em texto puro)
  const uSheet = masterSs.getSheetByName('_Usuarios');
  const storedPinHash = uSheet._rows[1][8];
  assert.ok(storedPinHash && storedPinHash.indexOf('pbkdf2_sha256$') === 0, 'PinHash deve usar PBKDF2-HMAC-SHA256');
  assert.notEqual(storedPinHash, '246810', 'PIN nunca deve ser armazenado em texto puro');

  // Verifica que a planilha foi movida para a pasta dedicada "FisioFlow App - Planilhas de Usuários"
  const createdFile = driveFiles.get(first.spreadsheetId);
  assert.ok(createdFile, 'Arquivo deve existir no Drive');
  const folder = driveFolders.get(createdFile._folderId);
  assert.ok(folder, 'Arquivo deve estar dentro de uma pasta dedicada, não na raiz');
  assert.equal(folder.getName(), 'FisioFlow App - Planilhas de Usuários');
  assert.ok(createdFile._editors.includes('fisio.externa@gmail.com'), 'Planilha deve ser compartilhada com o e-mail do usuário');

  // Simula 9 tentativas adicionais de login em outros aparelhos com o PIN correto
  for (let attempt = 2; attempt <= 10; attempt++) {
    const respRaw = sandbox.doPost({
      postData: {
        contents: JSON.stringify({
          action: 'register_user',
          usuarioId: 'usr_device_' + attempt,
          email: 'fisio.externa@gmail.com',
          pin: '246810',
          nome: 'Dra. Ana Silva'
        })
      }
    });
    const resp = JSON.parse(respRaw.getContent());
    assert.equal(resp.success, true);
    assert.equal(resp.spreadsheetId, first.spreadsheetId, 'Tentativa ' + attempt + ' deve reutilizar a mesma planilha');
    assert.equal(resp.usuarioId, 'usr_device_1', 'Deve retornar o usuarioId canônico original');
  }

  assert.equal(env.getCreateCount(), 1, 'Mesmo após 10 logins, apenas 1 planilha deve ter sido criada');
});

test('Anti-IDOR + PIN: bloqueia leitura via ?email=, bloqueia login sem PIN/PIN errado e permite update_pin', () => {
  const env = createMockAppsScriptEnv();
  const { sandbox } = env;

  // Cria conta da vítima com PIN 135790 e cadastra 1 paciente
  const reg = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'register_user',
        usuarioId: 'usr_vitima_secreto',
        email: 'vitima@gmail.com',
        pin: '135790',
        nome: 'Dra. Vitima'
      })
    }
  }).getContent());
  assert.equal(reg.success, true);

  sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'create_patient',
        usuarioId: 'usr_vitima_secreto',
        id: 'p_vit_1',
        nome: 'Paciente Confidencial'
      })
    }
  });

  // 1. Atacante tenta GET ?email=vitima@gmail.com (sem usuarioId) -> BLOQUEADO
  const idor1 = JSON.parse(sandbox.doGet({
    parameter: { email: 'vitima@gmail.com' }
  }).getContent());
  assert.equal(idor1.success, false, 'GET apenas com email deve ser bloqueado');
  assert.equal(idor1.pacientes, undefined, 'Não pode vazar pacientes da vítima nem da master');

  // 2. Atacante tenta GET ?usuarioId=vitima@gmail.com -> BLOQUEADO
  const idor2 = JSON.parse(sandbox.doGet({
    parameter: { usuarioId: 'vitima@gmail.com' }
  }).getContent());
  assert.equal(idor2.success, false, 'GET usando email no campo usuarioId deve ser bloqueado');
  assert.equal(idor2.pacientes, undefined);

  // 3. Atacante tenta POST register_user com email da vítima SEM PIN -> BLOQUEADO
  const hijackNoPin = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'register_user',
        usuarioId: 'usr_atacante',
        email: 'vitima@gmail.com',
        nome: 'Atacante'
      })
    }
  }).getContent());
  assert.equal(hijackNoPin.success, false);
  assert.equal(hijackNoPin.requiresPin, true);
  assert.equal(hijackNoPin.usuarioId, undefined);

  // 4. Atacante tenta POST register_user com email da vítima e PIN ERRADO -> BLOQUEADO
  const hijackWrongPin = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'register_user',
        usuarioId: 'usr_atacante',
        email: 'vitima@gmail.com',
        pin: '999999',
        nome: 'Atacante'
      })
    }
  }).getContent());
  assert.equal(hijackWrongPin.success, false);
  assert.equal(hijackWrongPin.requiresPin, true);
  assert.equal(env.getCreateCount(), 1, 'Tentativa bloqueada não pode criar nova planilha');

  // 5. Titular legítimo consulta via usuarioId opaco -> SUCESSO
  const legitGet = JSON.parse(sandbox.doGet({
    parameter: { usuarioId: 'usr_vitima_secreto' }
  }).getContent());
  assert.equal(legitGet.success, true);
  assert.equal(legitGet.hasPin, true);
  assert.equal(legitGet.pacientes.length, 1);
  assert.equal(legitGet.pacientes[0].Nome, 'Paciente Confidencial');

  // 6. Alteração de PIN via update_pin rejeita PIN atual errado e aceita o correto
  const badUpd = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'update_pin',
        usuarioId: 'usr_vitima_secreto',
        currentPin: '000000',
        newPin: '432109'
      })
    }
  }).getContent());
  assert.equal(badUpd.success, false);
  assert.equal(badUpd.requiresPin, true);

  const okUpd = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'update_pin',
        usuarioId: 'usr_vitima_secreto',
        currentPin: '135790',
        newPin: '432109'
      })
    }
  }).getContent());
  assert.equal(okUpd.success, true);

  // Novo login em outro aparelho agora exige o novo PIN 432109
  const loginNewPin = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'register_user',
        usuarioId: 'usr_novo_celular',
        email: 'vitima@gmail.com',
        pin: '432109'
      })
    }
  }).getContent());
  assert.equal(loginNewPin.success, true);
  assert.equal(loginNewPin.usuarioId, 'usr_vitima_secreto');
});

test('doGet e calendar_feed nunca criam planilhas novas e nunca vazam a planilha master para usuário inexistente', () => {
  const env = createMockAppsScriptEnv();
  const { sandbox } = env;

  const getRaw = sandbox.doGet({
    parameter: {
      usuarioId: 'usr_desconhecido'
    }
  });
  const getResp = JSON.parse(getRaw.getContent());
  assert.equal(getResp.success, false);
  assert.equal(getResp.needsRegistration, true);
  assert.equal(getResp.pacientes, undefined, 'Não pode vazar pacientes da planilha master');
  assert.equal(env.getCreateCount(), 0, 'GET normal não pode criar planilha');

  const icsRaw = sandbox.doGet({
    parameter: {
      action: 'calendar_feed',
      usuarioId: 'usr_desconhecido'
    }
  });
  assert.ok(icsRaw.getContent().includes('BEGIN:VCALENDAR'));
  assert.equal(env.getCreateCount(), 0, 'GET calendar_feed não pode criar planilha');
});

test('organizarELimparPlanilhasFisioFlow move válidas para a pasta oficial, descarta órfãs vazias e preserva órfãs com dados', () => {
  const env = createMockAppsScriptEnv();
  const { sandbox, driveFiles, makeSpreadsheet } = env;

  const reg = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'register_user',
        usuarioId: 'usr_valido',
        email: 'valido@gmail.com',
        pin: '123456',
        nome: 'Dra. Valida'
      })
    }
  }).getContent());

  const orphanEmpty1 = makeSpreadsheet('FisioFlow — Dra. Externa');
  const orphanEmpty2 = makeSpreadsheet('FisioFlow — Dra. Externa');
  const orphanEmpty3 = makeSpreadsheet('FisioFlow — outro@gmail.com');

  const orphanWithData = makeSpreadsheet('FisioFlow — Com Dados');
  const pacSh = orphanWithData.insertSheet('Pacientes');
  pacSh.appendRow(['ID', 'Nome']);
  pacSh.appendRow(['p1', 'Maria Real']);

  const summary = sandbox.organizarELimparPlanilhasFisioFlow();

  assert.equal(summary.pastaOficial, 'FisioFlow App - Planilhas de Usuários');
  assert.equal(summary.planilhasValidasMovidas, 1);
  assert.equal(summary.planilhasOrfasVaziasNaLixeira, 3);
  assert.equal(summary.planilhasOrfasComDadosParaRevisar, 1);

  assert.equal(driveFiles.get(reg.spreadsheetId).isTrashed(), false);
  assert.equal(driveFiles.get(orphanEmpty1.getId()).isTrashed(), true);
  assert.equal(driveFiles.get(orphanEmpty2.getId()).isTrashed(), true);
  assert.equal(driveFiles.get(orphanEmpty3.getId()).isTrashed(), true);
  assert.equal(driveFiles.get(orphanWithData.getId()).isTrashed(), false, 'Planilha órfã com dados NÃO deve ir para a lixeira');
});

test('atendimentos.html possui campo de PIN, removeu código legado da aba Check-in/OAuth e não envia ?email= no GET', () => {
  assert.ok(htmlSource.includes('id="setupPinInput"'), 'Formulário de entrada deve incluir campo de PIN');
  assert.ok(htmlSource.includes('function abrirModalPinAcesso()'), 'Configurações devem oferecer gerenciamento de PIN');
  assert.equal(htmlSource.includes('function renderCheckinTab('), false, 'Código morto renderCheckinTab deve ter sido removido');
  assert.equal(htmlSource.includes('function updateCheckinTabVisibility('), false, 'Código morto updateCheckinTabVisibility deve ter sido removido');
  assert.equal(htmlSource.includes('function handleGoogleOneClickOnboarding('), false, 'Código morto OAuth onboarding deve ter sido removido');
  assert.equal(htmlSource.includes("sep + 'email=' + encodeURIComponent(uEmail)"), false, 'loadData não deve enviar ?email= no GET');
  assert.equal(htmlSource.includes("fSep + 'email='"), false, 'completeScheduleCheckin não deve enviar ?email= no GET');
  assert.equal(htmlSource.includes('nowTime()'), false, 'Chamada quebrada nowTime() deve ter sido substituída por isoTime(new Date())');
  assert.equal(htmlSource.includes("currentTab === 'relatorios'"), false, 'Referência à aba inexistente relatorios deve apontar para financeiro');
  assert.ok(htmlSource.includes('var BATCH_CHUNK = 10;'), 'submitSchedule deve enviar escalas semanais/mensais em lotes seguros');
});

test('Code.gs create_schedules_batch grava 12 sessões semanais com sucesso mesmo sem CalendarApp direto', () => {
  const env = createMockAppsScriptEnv();
  const { sandbox, spreadsheets } = env;

  const reg = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'register_user',
        usuarioId: 'usr_escala',
        email: 'escala@gmail.com',
        pin: '123456',
        nome: 'Dra. Escala'
      })
    }
  }).getContent());

  // Cadastra paciente
  sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'create_patient',
        usuarioId: 'usr_escala',
        id: 'p_1',
        nome: 'Joao Teste',
        endereco: 'Rua A, 100',
        telefone: '11999990000'
      })
    }
  });

  // Simula 12 sessões semanais (Seg/Qua/Sex por 4 semanas)
  const items = [];
  for (let i = 1; i <= 12; i++) {
    const day = String(i).padStart(2, '0');
    items.push({
      id: 'ag_sem_' + i,
      pacienteId: 'p_1',
      pacienteNome: 'Joao Teste',
      data: '2026-12-' + day,
      hora: i % 2 === 0 ? '10:00' : '14:00',
      duracaoMin: 50,
      valor: 150,
      status: 'Agendado'
    });
  }

  const batchRes = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'create_schedules_batch',
        usuarioId: 'usr_escala',
        calendarId: 'escala@gmail.com',
        items
      })
    }
  }).getContent());

  assert.equal(batchRes.success, true);
  assert.equal(batchRes.createdCount, 12, 'Deve gravar todas as 12 sessões semanais na planilha');

  const userSs = spreadsheets.get(reg.spreadsheetId);
  const agSheet = userSs.getSheetByName('Agendamentos');
  assert.equal(agSheet.getLastRow(), 13, 'Cabeçalho + 12 linhas gravadas em Agendamentos');
});

test('Onboarding simplificado: onlyExisting impede criar planilha acidental em erro de digitação e UI tem abas Sou novo / Já tenho conta', () => {
  const env = createMockAppsScriptEnv();
  const { sandbox } = env;

  // Tentativa de login em conta inexistente com onlyExisting: true -> erro claro, 0 planilhas criadas
  const loginMiss = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'register_user',
        onlyExisting: true,
        usuarioId: 'usr_temp',
        email: 'email.errado@gmail.com',
        pin: '123456'
      })
    }
  }).getContent());
  assert.equal(loginMiss.success, false);
  assert.equal(env.getCreateCount(), 0, 'Modo Já tenho conta nunca deve criar planilha para e-mail inexistente');

  // Verifica elementos da nova tela de cadastro inicial simplificada
  assert.ok(htmlSource.includes('id="setupHowItWorks"'), 'Deve exibir guia visual em 3 passos');
  assert.ok(htmlSource.includes('id="setupModeRegisterBtn"'), 'Deve ter aba Sou novo aqui');
  assert.ok(htmlSource.includes('id="setupModeLoginBtn"'), 'Deve ter aba Já tenho conta');
  assert.ok(htmlSource.includes('function setSetupAuthMode('), 'Deve alternar entre cadastro e login');
  assert.ok(htmlSource.includes('function toggleSetupPinVisibility()'), 'Deve permitir visualizar/ocultar o PIN');

  // Verifica destaque do botão "Testar primeiro" acima do formulário e botão "Fazer cadastro" no Modo Demonstração
  const demoHeroIdx = htmlSource.indexOf('id="setupDemoHighlightCard"');
  const formCardIdx = htmlSource.indexOf('id="googleOnboardCard"');
  assert.ok(demoHeroIdx > -1 && formCardIdx > -1 && demoHeroIdx < formCardIdx, 'Cartão Testar primeiro deve aparecer em evidência acima do formulário');
  assert.ok(htmlSource.includes('id="demoModeBanner"'), 'Modo Demonstração deve exibir banner no topo do app');
  assert.ok(htmlSource.includes('id="btnDemoFazerCadastro"'), 'Banner de demonstração deve ter botão Fazer cadastro');
  assert.ok(htmlSource.includes('onclick="voltarParaCadastroDoDemo()"'), 'Botão Fazer cadastro deve acionar voltarParaCadastroDoDemo()');
  assert.ok(htmlSource.includes('function voltarParaCadastroDoDemo()'), 'Função voltarParaCadastroDoDemo deve existir');
});

test('Segurança e LGPD: empty usuarioId bloqueia masterSs, rate-limit de PIN funciona, formula injection é neutralizada e delete_account exige PIN', () => {
  const env = createMockAppsScriptEnv();
  const { sandbox, masterSs, driveFiles, spreadsheets } = env;

  // 1. GET sem usuarioId NÃO pode retornar masterSs ('Paciente Secreto Master')
  const emptyGet = JSON.parse(sandbox.doGet({ parameter: {} }).getContent());
  assert.equal(emptyGet.success, false);
  assert.equal(emptyGet.needsRegistration, true);
  assert.equal(emptyGet.pacientes, undefined, 'GET vazio nunca deve vazar masterSs');

  // 2. POST sem usuarioId NÃO pode gravar nem ler masterSs
  const emptyPost = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'create_patient', id: 'p_x', nome: 'Invasor' }) }
  }).getContent());
  assert.equal(emptyPost.success, false);
  assert.equal(emptyPost.needsRegistration, true);

  // 3. Cadastro e formula injection neutralization
  const reg = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'register_user',
        email: 'dra.segura@gmail.com',
        pin: '482610',
        nome: 'Dra. Segura'
      })
    }
  }).getContent());
  assert.equal(reg.success, true);
  assert.ok(reg.usuarioId && reg.usuarioId.startsWith('usr_'));

  sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'create_patient',
        usuarioId: reg.usuarioId,
        id: 'p_inj',
        nome: '=IMPORTRANGE("https://evil","A1")',
        telefone: '+5516999990000'
      })
    }
  });
  const userSs = spreadsheets.get(reg.spreadsheetId);
  const pacRows = userSs.getSheetByName('Pacientes')._rows;
  assert.equal(pacRows[1][1], "'=IMPORTRANGE(\"https://evil\",\"A1\")", 'Fórmulas devem ser neutralizadas com apóstrofo');
  assert.equal(pacRows[1][2], '+5516999990000', 'Telefone +55 válido não pode ser corrompido');

  // 4. Rate limit de PIN (5 tentativas erradas bloqueiam a conta temporariamente)
  for (let attempt = 1; attempt <= 5; attempt++) {
    const failRes = JSON.parse(sandbox.doPost({
      postData: {
        contents: JSON.stringify({
          action: 'register_user',
          onlyExisting: true,
          email: 'dra.segura@gmail.com',
          pin: '000000'
        })
      }
    }).getContent());
    assert.equal(failRes.success, false);
    if (attempt === 5) assert.equal(failRes.locked, true, '5ª tentativa incorreta deve bloquear por rate-limit');
  }
  const lockedCorrect = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'register_user',
        onlyExisting: true,
        email: 'dra.segura@gmail.com',
        pin: '482610'
      })
    }
  }).getContent());
  assert.equal(lockedCorrect.success, false);
  assert.equal(lockedCorrect.locked, true, 'Conta bloqueada deve rejeitar até o PIN correto durante a janela de bloqueio');

  // 5. delete_account (LGPD) exige PIN correto e remove vínculo + opcionalmente move planilha para lixeira
  const delWrong = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'delete_account',
        usuarioId: reg.usuarioId,
        pin: '999999',
        trashSpreadsheet: true
      })
    }
  }).getContent());
  assert.equal(delWrong.success, false);

  const delOk = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'delete_account',
        usuarioId: reg.usuarioId,
        pin: '482610',
        trashSpreadsheet: true
      })
    }
  }).getContent());
  assert.equal(delOk.success, true);
  assert.equal(delOk.deleted, true);
  assert.equal(delOk.spreadsheetTrashed, true);
  assert.equal(driveFiles.get(reg.spreadsheetId).isTrashed(), true);
  assert.equal(masterSs.getSheetByName('_Usuarios').getLastRow(), 1, 'Linha do usuário deve ser removida de _Usuarios');

  // 6. Front-end possui CSP, consentimento LGPD, limpeza local e sem senhas fracas hardcoded
  assert.ok(htmlSource.includes('Content-Security-Policy'), 'HTML deve declarar Content-Security-Policy');
  assert.ok(htmlSource.includes('id="setupLgpdConsent"'), 'Cadastro deve conter aceite explícito LGPD');
  assert.ok(htmlSource.includes('function logoutAndWipeLocalDevice()'), 'Configurações devem oferecer limpeza local');
  assert.ok(htmlSource.includes('function openDeleteAccountModal()'), 'Configurações devem oferecer exclusão LGPD');
  assert.equal(htmlSource.includes("DEV_AUTHORIZED_PASSWORDS"), false, 'Senhas dev em texto puro não devem existir no HTML');
});

test('PIN fixo de 6 números e recuperação "Esqueci minha senha" via e-mail (v65)', () => {
  const env = createMockAppsScriptEnv();
  const { sandbox, sentEmails } = env;

  // 1. Rejeita PINs que não tenham exatamente 6 dígitos numéricos no cadastro
  for (const badPin of ['1234', '12345', '1234567', '12ab56', '']) {
    const badReg = JSON.parse(sandbox.doPost({
      postData: {
        contents: JSON.stringify({
          action: 'register_user',
          email: 'fisio.pin6@gmail.com',
          pin: badPin,
          nome: 'Dra. Pin Seis'
        })
      }
    }).getContent());
    assert.equal(badReg.success, false, `PIN "${badPin}" deve ser rejeitado`);
  }
  assert.equal(env.getCreateCount(), 0, 'Nenhum PIN inválido pode criar planilha');

  // 2. Aceita cadastro com PIN exato de 6 dígitos
  const okReg = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'register_user',
        email: 'fisio.pin6@gmail.com',
        pin: '654321',
        nome: 'Dra. Pin Seis'
      })
    }
  }).getContent());
  assert.equal(okReg.success, true);
  assert.equal(okReg.hasPin, true);

  // 3. update_pin também exige exatamente 6 dígitos para o novo PIN
  const badNewPin = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'update_pin',
        usuarioId: okReg.usuarioId,
        currentPin: '654321',
        newPin: '1234'
      })
    }
  }).getContent());
  assert.equal(badNewPin.success, false);

  // 4. Anti-enumeração: request_pin_reset para e-mail inexistente responde sucesso neutro e NÃO envia e-mail
  const unknownReq = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'request_pin_reset',
        email: 'nao.existe@gmail.com'
      })
    }
  }).getContent());
  assert.equal(unknownReq.success, true);
  assert.equal(unknownReq.sent, true);
  assert.equal(sentEmails.length, 0, 'Não deve enviar e-mail para conta inexistente');

  // 5. Bloqueia conta via 5 tentativas erradas para confirmar que a recuperação desbloqueia o acesso
  for (let i = 0; i < 5; i++) {
    sandbox.doPost({
      postData: {
        contents: JSON.stringify({
          action: 'register_user',
          onlyExisting: true,
          email: 'fisio.pin6@gmail.com',
          pin: '000000'
        })
      }
    });
  }

  // 6. Solicita recuperação por e-mail cadastrado -> envia código de 6 dígitos
  const resetReq = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'request_pin_reset',
        email: 'fisio.pin6@gmail.com'
      })
    }
  }).getContent());
  assert.equal(resetReq.success, true);
  assert.equal(resetReq.sent, true);
  assert.equal(sentEmails.length, 1, 'Deve enviar 1 e-mail de recuperação via MailApp');
  assert.equal(sentEmails[0].to, 'fisio.pin6@gmail.com');

  const codeMatch = String(sentEmails[0].body || '').match(/\b(\d{6})\b/);
  assert.ok(codeMatch, 'Corpo do e-mail deve conter o código numérico de 6 dígitos');
  const recoveryCode = codeMatch[1];

  // 7. Cooldown de 60s bloqueia reenvio imediato
  const cooldownReq = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'request_pin_reset',
        email: 'fisio.pin6@gmail.com'
      })
    }
  }).getContent());
  assert.equal(cooldownReq.success, false);
  assert.equal(sentEmails.length, 1, 'Cooldown não pode disparar segundo e-mail');

  // 8. Código incorreto é rejeitado
  const wrongCode = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'confirm_pin_reset',
        email: 'fisio.pin6@gmail.com',
        code: recoveryCode === '111111' ? '222222' : '111111',
        newPin: '789012'
      })
    }
  }).getContent());
  assert.equal(wrongCode.success, false);

  // 9. Novo PIN com tamanho diferente de 6 é rejeitado na confirmação
  const shortNewPin = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'confirm_pin_reset',
        email: 'fisio.pin6@gmail.com',
        code: recoveryCode,
        newPin: '1234'
      })
    }
  }).getContent());
  assert.equal(shortNewPin.success, false);

  // 10. Confirmação com código válido redefine PIN para 789012, limpa bloqueio e retorna dados da conta
  const okConfirm = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'confirm_pin_reset',
        email: 'fisio.pin6@gmail.com',
        code: recoveryCode,
        newPin: '789012'
      })
    }
  }).getContent());
  assert.equal(okConfirm.success, true);
  assert.equal(okConfirm.usuarioId, okReg.usuarioId);
  assert.equal(okConfirm.spreadsheetId, okReg.spreadsheetId);
  assert.equal(okConfirm.hasPin, true);

  // 11. Código é de uso único (reuso deve falhar)
  const reuseConfirm = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'confirm_pin_reset',
        email: 'fisio.pin6@gmail.com',
        code: recoveryCode,
        newPin: '112233'
      })
    }
  }).getContent());
  assert.equal(reuseConfirm.success, false, 'Código de recuperação não pode ser reutilizado');

  // 12. Login com PIN antigo falha e login com novo PIN (789012) funciona imediatamente (bloqueio limpo)
  const oldPinLogin = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'register_user',
        onlyExisting: true,
        email: 'fisio.pin6@gmail.com',
        pin: '654321'
      })
    }
  }).getContent());
  assert.equal(oldPinLogin.success, false);

  const newPinLogin = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'register_user',
        onlyExisting: true,
        email: 'fisio.pin6@gmail.com',
        pin: '789012'
      })
    }
  }).getContent());
  assert.equal(newPinLogin.success, true);
  assert.equal(newPinLogin.usuarioId, okReg.usuarioId);
});

test('getOrCreateUsersDriveFolder_ cria/usa subpasta isolada dentro da pasta raiz configurada via ScriptProperties (FISIOFLOW_USERS_ROOT_FOLDER_ID)', () => {
  const env = createMockAppsScriptEnv();
  const { sandbox, driveFolders, driveFiles } = env;
  const customRootId = 'fld_custom_root_copia';
  sandbox.PropertiesService.getScriptProperties().setProperty('FISIOFLOW_USERS_ROOT_FOLDER_ID', customRootId);
  const subFolderId = 'sub_fisioflow_app_isolada';
  const subFolderObj = {
    _id: subFolderId,
    _name: 'FisioFlow App - Planilhas de Usuários',
    _trashed: false,
    getId: () => subFolderId,
    getName: () => 'FisioFlow App - Planilhas de Usuários',
    getUrl: () => 'https://drive.google.com/drive/folders/' + subFolderId,
    isTrashed: () => false
  };
  driveFolders.set(subFolderId, subFolderObj);
  driveFolders.set(customRootId, {
    _id: customRootId,
    _name: 'Pasta Raiz Isolada',
    _trashed: false,
    getId: () => customRootId,
    getName: () => 'Pasta Raiz Isolada',
    getUrl: () => 'https://drive.google.com/drive/folders/' + customRootId,
    isTrashed: () => false,
    getFoldersByName: () => ({ hasNext: () => false, next: () => null }),
    createFolder: (name) => {
      subFolderObj._name = name;
      return subFolderObj;
    }
  });

  const reg = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'register_user',
        email: 'fisio.pasta@gmail.com',
        pin: '123456',
        nome: 'Dra. Fisio Pasta'
      })
    }
  }).getContent());

  assert.equal(reg.success, true);
  assert.equal(driveFiles.get(reg.spreadsheetId)._folderId, subFolderId);
});

test('Conta legada sem PIN nao pode ser sequestrada por login com e-mail (PIN_SETUP_REQUIRED)', () => {
  const env = createMockAppsScriptEnv();
  const { sandbox, masterSs } = env;

  const reg = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'register_user',
        usuarioId: 'usr_legacy_owner',
        email: 'legacy@example.com',
        pin: '246810',
        nome: 'Dra. Legacy'
      })
    }
  }).getContent());
  assert.equal(reg.success, true);

  // Simula conta legada: remove o PinHash da _Usuarios
  const uSheet = masterSs.getSheetByName('_Usuarios');
  uSheet._rows[1][8] = '';

  // Atacante tenta entrar com o e-mail da vitima em outro aparelho, informando um PIN qualquer
  const hijack = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'register_user',
        usuarioId: 'usr_attacker_legacy',
        email: 'legacy@example.com',
        pin: '999999'
      })
    }
  }).getContent());

  assert.equal(hijack.success, false, 'login em conta legada sem PIN deve ser recusado');
  assert.equal(hijack.spreadsheetId, undefined, 'nao pode devolver a planilha da vitima');
  assert.equal(hijack.usuarioId, undefined, 'nao pode devolver o usuarioId da vitima');
  assert.equal(hijack.code, 'PIN_SETUP_REQUIRED', 'erro deve orientar a recuperacao de PIN');
});

test('migra PinHash legado (SHA-256) para PBKDF2 no login por e-mail sem bloquear o acesso', () => {
  const env = createMockAppsScriptEnv();
  const reg = JSON.parse(env.sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'register_user',
      email: 'legacy.migration@gmail.com',
      pin: '246810',
      nome: 'Dra. Legacy'
    }) }
  }).getContent());
  assert.equal(reg.success, true);

  const uSheet = env.masterSs.getSheetByName('_Usuarios');
  const row = uSheet._rows[1];
  const uid = String(row[0]);
  row[8] = env.sandbox.hashLegacyAccessPin_('246810', uid);
  assert.equal(row[8].length, 64, 'hash legado deve ter 64 hex');

  const login = JSON.parse(env.sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'register_user',
      onlyExisting: true,
      email: 'legacy.migration@gmail.com',
      pin: '246810'
    }) }
  }).getContent());
  assert.equal(login.success, true);
  assert.ok(String(env.masterSs.getSheetByName('_Usuarios')._rows[1][8]).indexOf('pbkdf2_sha256$') === 0, 'login deve migrar o hash');
});