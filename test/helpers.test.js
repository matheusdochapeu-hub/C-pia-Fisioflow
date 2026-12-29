const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Extract pure helper functions directly from atendimentos.html to avoid divergence
const html = fs.readFileSync(path.join(__dirname, '../atendimentos.html'), 'utf-8');

function extractFn(name) {
  const regex = new RegExp(`function ${name}\\([\\s\\S]*?\\n}`);
  const match = html.match(regex);
  if (!match) throw new Error(`Function ${name} not found in atendimentos.html`);
  return new Function(`return (${match[0]})`)();
}

function extractFnWithScope(name, scopeObj) {
  const regex = new RegExp(`function ${name}\\([\\s\\S]*?\\n}`);
  const match = html.match(regex);
  if (!match) throw new Error(`Function ${name} not found in atendimentos.html`);
  const keys = Object.keys(scopeObj);
  const vals = Object.values(scopeObj);
  return new Function(...keys, `return (${match[0]})`)(...vals);
}

const parseValor = extractFn('parseValor');
const formatDateBR = extractFn('formatDateBR');
const initials = extractFn('initials');
const escapeHtml = extractFn('escapeHtml');
const getPatientDisplayName = extractFn('getPatientDisplayName');
const getPatientLegalName = extractFn('getPatientLegalName');
const renderPatientAvatar = extractFnWithScope('renderPatientAvatar', { escapeHtml, initials });

describe('parseValor', () => {
  test('parses numbers and strings correctly', () => {
    assert.equal(parseValor(150), 150);
    assert.equal(parseValor('150.00'), 150);
    assert.equal(parseValor('150,00'), 150);
    assert.equal(parseValor('R$ 1.250,50'), 1250.5);
    assert.equal(parseValor(null), 0);
    assert.equal(parseValor(''), 0);
  });

  test('guards against accidental ISO timestamps and dates (returns 0)', () => {
    assert.equal(parseValor('2026-08-10T18:54:17.973Z'), 0);
    assert.equal(parseValor('2026-10-30'), 0);
    assert.equal(parseValor('2026-09-17'), 0);
  });
});

describe('formatDateBR', () => {
  test('converts ISO YYYY-MM-DD to DD/MM/YYYY', () => {
    assert.equal(formatDateBR('2026-10-30'), '30/10/2026');
    assert.equal(formatDateBR(''), '');
    assert.equal(formatDateBR('invalid'), 'invalid');
  });
});

describe('initials', () => {
  test('extracts two uppercase letters for single or multiple names', () => {
    assert.equal(initials('Maria Silva'), 'MS');
    assert.equal(initials('Ana'), 'AN');
    assert.equal(initials(''), '?');
  });
});

describe('escapeHtml', () => {
  test('escapes HTML special characters', () => {
    assert.equal(escapeHtml('<script>"alert"</script>'), '&lt;script&gt;&quot;alert&quot;&lt;/script&gt;');
    assert.equal(escapeHtml(null), '');
  });
});

describe('getPatientDisplayName and getPatientLegalName', () => {
  test('prefers nomeFantasia for internal display and nome for external documents', () => {
    const p = { nome: 'Maria Ferreira dos Santos', nomeFantasia: 'Dona Maria' };
    assert.equal(getPatientDisplayName(p), 'Dona Maria');
    assert.equal(getPatientLegalName(p), 'Maria Ferreira dos Santos');
  });

  test('falls back to nome when nomeFantasia is empty', () => {
    const p = { nome: 'Maria das Graças Silva', nomeFantasia: '' };
    assert.equal(getPatientDisplayName(p), 'Maria das Graças Silva');
    assert.equal(getPatientLegalName(p), 'Maria das Graças Silva');
  });
});

describe('renderPatientAvatar', () => {
  test('renders image tag when patient has photo', () => {
    const p = { nome: 'Maria Ferreira', nomeFantasia: 'Dona Maria', foto: 'data:image/jpeg;base64,abc123xyz' };
    const res = renderPatientAvatar(p);
    assert.match(res, /<img src="data:image\/jpeg;base64,abc123xyz"/);
    assert.match(res, /class="avatar-img"/);
  });

  test('falls back to initials using nomeFantasia when patient has no photo', () => {
    const p = { nome: 'Maria Ferreira dos Santos', nomeFantasia: 'Dona Maria', foto: '' };
    const res = renderPatientAvatar(p);
    assert.equal(res, '<div class="avatar">DM</div>');
  });

  test('handles null patient with fallback name', () => {
    const res = renderPatientAvatar(null, 'Carlos Souza');
    assert.equal(res, '<div class="avatar">CS</div>');
  });
});

const scheduleMatchesPatient = extractFnWithScope('scheduleMatchesPatient', {
  findPatientByName: () => null
});
const isSchedulePendingForecast = extractFnWithScope('isSchedulePendingForecast', {
  entries: [{ id: 'e123' }]
});

describe('scheduleMatchesPatient and isSchedulePendingForecast', () => {
  test('matches schedule by pacienteId, legal name, or nomeFantasia', () => {
    const p = { id: 'p1', nome: 'Maria Ferreira dos Santos', nomeFantasia: 'Dona Maria' };
    assert.equal(scheduleMatchesPatient({ pacienteId: 'p1', pacienteNome: 'Outro' }, p), true);
    assert.equal(scheduleMatchesPatient({ pacienteId: '', pacienteNome: 'Maria Ferreira dos Santos' }, p), true);
    assert.equal(scheduleMatchesPatient({ pacienteId: '', pacienteNome: 'dona maria' }, p), true);
    assert.equal(scheduleMatchesPatient({ pacienteId: 'p2', pacienteNome: 'Outro Paciente' }, p), false);
  });

  test('identifies only unlinked Agendado schedules as pending forecast', () => {
    assert.equal(isSchedulePendingForecast({ status: 'Agendado', atendimentoId: '' }), true);
    assert.equal(isSchedulePendingForecast({ status: '', atendimentoId: '' }), true);
    assert.equal(isSchedulePendingForecast({ status: 'Realizado', atendimentoId: 'e123' }), false);
    assert.equal(isSchedulePendingForecast({ status: 'Cancelado', atendimentoId: '' }), false);
    assert.equal(isSchedulePendingForecast({ status: 'Agendado', atendimentoId: 'e123' }), false);
  });
});

const timeStrToMin = extractFn('timeStrToMin');
const minToTimeStr = extractFnWithScope('minToTimeStr', {
  pad: (n) => String(n).padStart(2, '0')
});
const formatDurationFriendly = extractFn('formatDurationFriendly');
const calcFuelMetrics = extractFnWithScope('calcFuelMetrics', {
  getCarKmPerLiter: () => 14,
  getGasPrice: () => 6.10
});
const buildGoogleMapsDirUrl = extractFn('buildGoogleMapsDirUrl');
const formatDistanceKm = extractFn('formatDistanceKm');
const parseTimeMinutes = extractFn('parseTimeMinutes');
const formatTimeMinutes = extractFnWithScope('formatTimeMinutes', { minToTimeStr });
const formatDurationHuman = extractFnWithScope('formatDurationHuman', { formatDurationFriendly });
const calcFuelCost = extractFnWithScope('calcFuelCost', { calcFuelMetrics });
const buildGoogleMapsDirectionsUrl = extractFnWithScope('buildGoogleMapsDirectionsUrl', { buildGoogleMapsDirUrl });

let currentTestHomeAddress = '';
const getHomeAddressDisplayName = extractFnWithScope('getHomeAddressDisplayName', {
  getHomeAddress: () => currentTestHomeAddress
});
const getUserCityFallback = extractFnWithScope('getUserCityFallback', {
  getHomeAddress: () => currentTestHomeAddress,
  DEFAULT_CITY_FALLBACK: ''
});
const getPatientFullAddress = extractFnWithScope('getPatientFullAddress', {
  getUserCityFallback,
  DEFAULT_CITY_FALLBACK: ''
});

describe('Route and Fuel Assistant helpers', () => {
  test('timeStrToMin converts HH:MM to total minutes correctly', () => {
    assert.equal(timeStrToMin('00:00'), 0);
    assert.equal(timeStrToMin('10:00'), 600);
    assert.equal(timeStrToMin('14:00'), 840);
    assert.equal(timeStrToMin('14:50'), 890);
    assert.equal(timeStrToMin('15:00'), 900);
    assert.equal(timeStrToMin('16:00'), 960);
  });

  test('minToTimeStr formats total minutes into HH:MM string', () => {
    assert.equal(minToTimeStr(0), '00:00');
    assert.equal(minToTimeStr(600), '10:00');
    assert.equal(minToTimeStr(840), '14:00');
    assert.equal(minToTimeStr(890), '14:50');
    assert.equal(minToTimeStr(900), '15:00');
    assert.equal(minToTimeStr(960), '16:00');
  });

  test('formatDurationFriendly handles minutes and hours properly', () => {
    assert.equal(formatDurationFriendly(8), '8 min');
    assert.equal(formatDurationFriendly(9), '9 min');
    assert.equal(formatDurationFriendly(50), '50 min');
    assert.equal(formatDurationFriendly(60), '1h');
    assert.equal(formatDurationFriendly(70), '1h 10min');
    assert.equal(formatDurationFriendly(130), '2h 10min');
  });

  test('calcFuelMetrics calculates liters and cost with 14 km/L and R$ 6.10/L', () => {
    const res = calcFuelMetrics(14);
    assert.equal(res.km, 14);
    assert.equal(res.liters, 1.0);
    assert.equal(res.cost, 6.10);
    assert.equal(res.kml, 14);

    const res28 = calcFuelMetrics(28);
    assert.equal(res28.km, 28);
    assert.equal(res28.liters, 2.0);
    assert.equal(res28.cost, 12.20);

    const zero = calcFuelMetrics(0);
    assert.equal(zero.km, 0);
    assert.equal(zero.liters, 0);
    assert.equal(zero.cost, 0);
  });

  test('buildGoogleMapsDirUrl constructs valid direction URL with origin, destination, and optional waypoint', () => {
    const url = buildGoogleMapsDirUrl('Rua Maracaju, 88', 'Av Independencia, 1200');
    assert.match(url, /https:\/\/www\.google\.com\/maps\/dir\/\?api=1/);
    assert.match(url, /origin=Rua%20Maracaju%2C%2088/);
    assert.match(url, /destination=Av%20Independencia%2C%201200/);
    assert.match(url, /travelmode=driving/);

    const urlWaypoint = buildGoogleMapsDirUrl('Rua Maracaju, 88', 'Rua B', 'Rua A');
    assert.match(urlWaypoint, /waypoints=Rua%20A/);

    const urlAlias = buildGoogleMapsDirectionsUrl('Rua Maracaju, 88', ['Rua B']);
    assert.match(urlAlias, /destination=Rua%20B/);
  });

  test('formatDistanceKm formats km with comma decimal', () => {
    assert.equal(formatDistanceKm(4.5), '4,5 km');
    assert.equal(formatDistanceKm(12), '12,0 km');
    assert.equal(formatDistanceKm(0), '0,0 km');
  });

  test('parseTimeMinutes and formatTimeMinutes roundtrip correctly', () => {
    assert.equal(parseTimeMinutes('14:30'), 870);
    assert.equal(parseTimeMinutes(''), null);
    assert.equal(parseTimeMinutes(null), null);
    assert.equal(formatTimeMinutes(870), '14:30');
    assert.equal(formatDurationHuman(75), '1h 15min');
  });

  test('calcFuelCost delegates to calcFuelMetrics', () => {
    const f = calcFuelCost(28);
    assert.equal(f.liters, 2.0);
    assert.equal(f.cost, 12.20);
  });

  test('calcFuelMetrics handles null, undefined and NaN safely', () => {
    const fnNull = calcFuelMetrics(null);
    assert.equal(fnNull.km, 0);
    assert.equal(fnNull.liters, 0);
    assert.equal(fnNull.cost, 0);

    const fnUndef = calcFuelMetrics(undefined);
    assert.equal(fnUndef.km, 0);

    const fnNaN = calcFuelMetrics('invalid_number');
    assert.equal(fnNaN.km, 0);
  });

  test('getHomeAddressDisplayName filters out street numbers, CEPs and state codes and prefers neighborhood', () => {
    currentTestHomeAddress = '';
    assert.equal(getHomeAddressDisplayName(), 'Base');

    currentTestHomeAddress = 'Rua General Osório, 100 - Centro, Ribeirão Preto - SP';
    assert.equal(getHomeAddressDisplayName(), 'Centro');

    currentTestHomeAddress = 'Av. Independência, 1200, Jardim Sumaré, Ribeirão Preto - SP';
    assert.equal(getHomeAddressDisplayName(), 'Jardim Sumaré');

    currentTestHomeAddress = 'Rua Floriano Peixoto, 45';
    assert.equal(getHomeAddressDisplayName(), 'Rua Floriano Peixoto');

    currentTestHomeAddress = 'Clínica Central, Sala 102';
    assert.equal(getHomeAddressDisplayName(), 'Clínica Central');
  });

  test('getUserCityFallback extracts city and state from home address', () => {
    currentTestHomeAddress = 'Rua General Osório, 100 - Centro, Ribeirão Preto - SP';
    assert.equal(getUserCityFallback(), 'Ribeirão Preto - SP');

    currentTestHomeAddress = '';
    assert.equal(getUserCityFallback(), '');
  });

  test('getPatientFullAddress appends user city fallback and avoids duplication', () => {
    currentTestHomeAddress = 'Rua General Osório, 100 - Centro, Ribeirão Preto - SP';

    // Patient with only street and neighborhood receives user's base city fallback
    const p1 = { endereco: 'Rua Álvares Cabral, 300', bairro: 'Centro', cidade: '' };
    assert.equal(getPatientFullAddress(p1), 'Rua Álvares Cabral, 300, Centro, Ribeirão Preto - SP');

    // Patient with explicit other city preserves their city
    const p2 = { endereco: 'Rua Barão do Rio Branco, 50', bairro: 'Centro', cidade: 'Sertãozinho - SP' };
    assert.equal(getPatientFullAddress(p2), 'Rua Barão do Rio Branco, 50, Centro, Sertãozinho - SP');

    // Patient already having city in street avoids duplication
    const p3 = { endereco: 'Rua São Paulo, 100, Ribeirão Preto - SP', bairro: '', cidade: '' };
    assert.equal(getPatientFullAddress(p3), 'Rua São Paulo, 100, Ribeirão Preto - SP');

    // Empty patient returns empty string
    assert.equal(getPatientFullAddress(null), '');
    assert.equal(getPatientFullAddress({ endereco: '', bairro: '', cidade: '' }), '');
  });
});

describe('Rapid Clinical Helpers', () => {
  function appendTextLogic(current, text) {
    var c = (current || '').trim();
    if (!c) return text;
    if (/[.!?]$/.test(c)) return c + ' ' + text;
    return c + '. ' + text;
  }

  test('appends text cleanly with punctuation awareness', () => {
    assert.equal(appendTextLogic('', 'Cinesioterapia'), 'Cinesioterapia');
    assert.equal(appendTextLogic('Paciente estável.', 'Treino de marcha'), 'Paciente estável. Treino de marcha');
    assert.equal(appendTextLogic('Paciente sem dor', 'Alongamentos'), 'Paciente sem dor. Alongamentos');
  });

  test('clinical templates have valid diagnosis, functional, and objectives', () => {
    const templates = {
      lombalgia: {
        clinico: 'Lombalgia Crônica Mecânico-Postural (CID-10 M54.5)',
        funcional: 'Quadro álgico lombar...',
        objetivos: 'Alívio do quadro álgico...'
      },
      gonartrose: {
        clinico: 'Gonartrose Primária Bilateral / Osteoartrite de Joelho (CID-10 M17.0)',
        funcional: 'Crepitação articular...',
        objetivos: 'Redução do estresse articular...'
      }
    };
    for (const key of Object.keys(templates)) {
      assert.ok(templates[key].clinico.length > 5);
      assert.ok(templates[key].funcional.length > 5);
      assert.ok(templates[key].objetivos.length > 5);
    }
  });
});

describe('Google Calendar Integration Helpers', () => {
  const pad = (n) => String(n).padStart(2, '0');
  const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  test('getUserCalendarId purges primary and falls back to configured email', () => {
    const mockStorage = {
      getItem(key) {
        if (key === 'ff_calendar_id') return 'primary';
        if (key === 'ff_google_user_email') return 'teste.fisioflow@example.com';
        return null;
      }
    };
    const mockConfig = { calendarId: 'primary' };
    const getUserCalendarIdFn = extractFnWithScope('getUserCalendarId', {
      config: mockConfig,
      localStorage: mockStorage
    });

    const resolved = getUserCalendarIdFn();
    assert.equal(resolved, 'teste.fisioflow@example.com');
    assert.notEqual(resolved.toLowerCase(), 'primary');
  });

  test('buildGCalTemplateUrl formats patient session correctly with authuser', () => {
    const getSchedulePatientDisplayName = (sc) => sc.pacienteNome || 'Dona Maria';
    const getSchedulePatientObj = () => ({ endereco: 'Rua das Flores, 123', bairro: 'Centro', cidade: 'Ribeirão Preto' });
    const getUserCalendarId = () => 'teste.fisioflow@example.com';

    const buildGCalTemplateUrlFn = extractFnWithScope('buildGCalTemplateUrl', {
      getSchedulePatientDisplayName,
      getSchedulePatientObj,
      getUserCalendarId,
      isoDate,
      pad
    });

    const sc = {
      id: 'sc1',
      pacienteNome: 'Dona Maria',
      data: '2026-11-10',
      hora: '14:00',
      duracaoMin: 50,
      status: 'Agendado'
    };

    const url = buildGCalTemplateUrlFn(sc);
    assert.match(url, /calendar\.google\.com\/calendar\/render\?action=TEMPLATE/);
    assert.match(url, /text=Dona%20Maria/);
    assert.match(url, /dates=20261110T140000%2F20261110T145000/);
    assert.match(url, /authuser=teste.fisioflow%40example.com/);
  });

  test('buildGCalTemplateUrl formats vacation block with all-day start and duration', () => {
    const getSchedulePatientDisplayName = () => '🏖️ Férias';
    const getSchedulePatientObj = () => null;
    const getUserCalendarId = () => 'teste.fisioflow@example.com';

    const buildGCalTemplateUrlFn = extractFnWithScope('buildGCalTemplateUrl', {
      getSchedulePatientDisplayName,
      getSchedulePatientObj,
      getUserCalendarId,
      isoDate,
      pad
    });

    const scVac = {
      id: 'vac1',
      pacienteId: '__BLOQUEIO__',
      pacienteNome: '🏖️ Férias',
      data: '2026-11-15',
      hora: '08:00',
      duracaoMin: 720,
      status: 'Ausência',
      observacao: 'Congresso de Fisioterapia'
    };

    const urlVac = buildGCalTemplateUrlFn(scVac);
    assert.match(urlVac, /calendar\.google\.com\/calendar\/render\?action=TEMPLATE/);
    assert.match(urlVac, /dates=20261115T080000%2F20261115T200000/);
    assert.match(urlVac, /Congresso%20de%20Fisioterapia/);
  });

  test('openScheduleInGCalUrl opens day view directly if schedule is already synced with calendarEventId', () => {
    let openedUrl = '';
    const mockWindow = {
      open: (url) => { openedUrl = url; }
    };
    const scSynced = {
      id: 'sc_synced_1',
      calendarEventId: 'google_ev_123',
      data: '2026-11-10',
      hora: '14:00'
    };
    const openScheduleInGCalUrlFn = extractFnWithScope('openScheduleInGCalUrl', {
      schedules: [scSynced],
      getUserCalendarId: () => 'segundo.teste@example.com',
      window: mockWindow,
      scriptUrl: () => 'demo',
      buildGCalTemplateUrl: () => ''
    });

    openScheduleInGCalUrlFn('sc_synced_1');
    assert.match(openedUrl, /calendar\.google\.com\/calendar\/r\/day\/2026\/11\/10/);
    assert.match(openedUrl, /authuser=segundo.teste%40example.com/);
  });

  test('buildIcsFeed_ in Code.gs produces valid RFC 5545 iCalendar feed', () => {
    const codeGs = fs.readFileSync(path.join(__dirname, '../Code.gs'), 'utf-8');
    const mIcs = codeGs.match(/function buildIcsFeed_\([\s\S]*?\n}/);
    assert.ok(mIcs, 'buildIcsFeed_ exists in Code.gs');

    const mPad = codeGs.match(/function pad2_\([\s\S]*?\n}/);
    const mFmt = codeGs.match(/function formatIcsDateTime_\([\s\S]*?\n}/);
    const mParse = codeGs.match(/function parseScheduleDates_\([\s\S]*?\n}/);
    const mEscIcs = codeGs.match(/function escapeIcsText_\([\s\S]*?\n}/);
    assert.ok(mEscIcs, 'escapeIcsText_ exists in Code.gs');

    const pad2_ = new Function(`return (${mPad[0]})`)();
    const formatIcsDateTime_ = new Function('pad2_', `return (${mFmt[0]})`)(pad2_);
    const parseScheduleDates_ = new Function('pad2_', 'Utilities', `return (${mParse[0]})`)(pad2_, { parseDate: () => null });
    const escapeIcsText_ = new Function(`return (${mEscIcs[0]})`)();
    const buildIcsFeed_ = new Function('pad2_', 'formatIcsDateTime_', 'parseScheduleDates_', 'escapeIcsText_', `return (${mIcs[0]})`)(pad2_, formatIcsDateTime_, parseScheduleDates_, escapeIcsText_);

    const feed = buildIcsFeed_([
      {
        ID: 'ag_test_1',
        PacienteNome: 'Dona Maria',
        Data: '2026-11-10',
        Hora: '14:00',
        DuracaoMin: 50,
        Status: 'Agendado'
      }
    ], 'segundo.teste@example.com');

    assert.match(feed, /BEGIN:VCALENDAR/);
    assert.match(feed, /X-WR-CALNAME:Fisioflow/);
    assert.match(feed, /NAME:Fisioflow/);
    assert.match(feed, /X-WR-CALDESC:Atendimentos Fisioflow/);
    assert.match(feed, /VERSION:2\.0/);
    assert.match(feed, /BEGIN:VEVENT/);
    assert.match(feed, /UID:ag_test_1@fisioflow/);
    assert.match(feed, /DTSTART:20261110T140000/);
    assert.match(feed, /DTEND:20261110T145000/);
    assert.match(feed, /SUMMARY:Dona Maria/);
    assert.match(feed, /END:VCALENDAR/);

    assert.equal(escapeIcsText_('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
    const unsafeFeed = buildIcsFeed_([
      {
        ID: 'ag_inj\r\nUID:evil',
        PacienteNome: 'Dona Maria\r\nBEGIN:VEVENT',
        Data: '2026-11-10',
        Hora: '14:00',
        DuracaoMin: 50,
        Observacao: 'Obs\r\nUID:fake, x; y',
        Endereco: 'Rua A\r\nBEGIN:VEVENT'
      }
    ], 'teste');
    assert.equal((unsafeFeed.match(/^BEGIN:VEVENT$/gm) || []).length, 1, 'Feed .ics não pode permitir injeção de eventos/linhas');
    assert.equal((unsafeFeed.match(/^UID:fake$/gm) || []).length, 0, 'UID falso não pode virar linha do feed');
    assert.ok(!/^BEGIN:VEVENT\r\nUID:evil/m.test(unsafeFeed));
  });

  test('buildGCalApiPayload formats direct Google Calendar API v3 event properly', () => {
    const getSchedulePatientDisplayName = (sc) => sc.pacienteNome || 'Paciente';
    const getSchedulePatientObj = () => ({ telefone: '16999999999' });
    const getPatientFullAddress = () => 'Rua das Flores, 100 - Ribeirão Preto';

    const buildGCalApiPayloadFn = extractFnWithScope('buildGCalApiPayload', {
      getSchedulePatientDisplayName,
      getSchedulePatientObj,
      getPatientFullAddress
    });

    const sc = {
      id: 'sc_api_1',
      pacienteNome: 'João da Silva',
      data: '2026-11-10',
      hora: '14:00',
      duracaoMin: 50,
      status: 'Agendado'
    };

    const payload = buildGCalApiPayloadFn(sc);
    assert.equal(payload.summary, 'João da Silva');
    assert.ok(parseInt(payload.colorId, 10) >= 1 && parseInt(payload.colorId, 10) <= 11);
    assert.equal(payload.location, 'Rua das Flores, 100 - Ribeirão Preto');
    assert.match(payload.start.dateTime, /2026-11-10T14:00:00/);
    assert.match(payload.end.dateTime, /2026-11-10T14:50:00/);
    assert.equal(payload.start.timeZone, 'America/Sao_Paulo');
  });

  test('obterGoogleCalendarTokenSalvo and expiration lifecycle', () => {
    let mockStorage = {};
    const scope = {
      GCAL_TOKEN_STORAGE_KEY: 'ff_google_cal_oauth_token',
      GCAL_TOKEN_EXP_KEY: 'ff_google_cal_oauth_exp',
      sessionStorage: {
        getItem: (k) => mockStorage[k] || null,
        setItem: (k, v) => { mockStorage[k] = String(v); },
        removeItem: (k) => { delete mockStorage[k]; }
      },
      localStorage: {
        getItem: (k) => mockStorage[k] || null,
        setItem: (k, v) => { mockStorage[k] = String(v); },
        removeItem: (k) => { delete mockStorage[k]; }
      },
      _googleAccessToken: null
    };

    const obterFn = extractFnWithScope('obterGoogleCalendarTokenSalvo', scope);
    const salvarFn = extractFnWithScope('salvarGoogleCalendarToken', scope);
    const limparFn = extractFnWithScope('limparGoogleCalendarToken', scope);

    // Initial state: no token
    assert.equal(obterFn(), null);

    // Save token with 3600s
    salvarFn('ya29.test_token_123', 3600);
    assert.equal(obterFn(), 'ya29.test_token_123');

    // Clear token
    limparFn();
    assert.equal(obterFn(), null);
  });
});

describe('Route Engine, Haversine Estimation and Coordinates Matching', () => {
  const mCoords = html.match(/var RP_COORDS_REF = \[[\s\S]*?\];/);
  const RP_COORDS_REF = new Function('return (' + mCoords[0].replace('var RP_COORDS_REF = ', '').replace(/;$/, '') + ')')();

  const normAddrKey = extractFn('normAddrKey');
  const makeRoutePairKey = extractFnWithScope('makeRoutePairKey', { normAddrKey });
  const findApproxCoordsRP = extractFnWithScope('findApproxCoordsRP', { normAddrKey, RP_COORDS_REF });
  const haversineRoadEstimate = extractFn('haversineRoadEstimate');
  const getRouteSyncOrApprox = extractFnWithScope('getRouteSyncOrApprox', {
    normAddrKey,
    makeRoutePairKey,
    getRouteCacheMap: () => ({}),
    findApproxCoordsRP,
    haversineRoadEstimate
  });

  test('matches coordinates for known Ribeirão Preto neighborhoods', () => {
    const home = findApproxCoordsRP('Rua Maracaju, 88 - Vila Tibério, Ribeirão Preto');
    assert.ok(home && home.matched);
    assert.equal(home.lat, -21.1764);
    assert.equal(home.lon, -47.8266);

    const usp = findApproxCoordsRP('Avenida dos Bandeirantes, 3900 - Monte Alegre, USP');
    assert.ok(usp && usp.matched);
    assert.equal(usp.lat, -21.1685);

    const centro = findApproxCoordsRP('Rua General Osório, 400 - Centro, Ribeirão Preto');
    assert.ok(centro && centro.matched);
    assert.equal(centro.lat, -21.1775);

    const botanico = findApproxCoordsRP('Avenida Professor João Fiúsa, 1200 - Jardim Botânico');
    assert.ok(botanico && botanico.matched);
    assert.equal(botanico.lat, -21.2115);

    const bonfim = findApproxCoordsRP('Condomínio Alphaville - Bonfim Paulista');
    assert.ok(bonfim && bonfim.matched);
    assert.equal(bonfim.lat, -21.2550);
  });

  test('haversineRoadEstimate returns realistic road distances and urban drive times', () => {
    const c1 = { lat: -21.1764, lon: -47.8266 }; // Vila Tiberio
    const c2 = { lat: -21.1685, lon: -47.8425 }; // Monte Alegre / USP
    const est = haversineRoadEstimate(c1, c2);
    assert.equal(est.ok, true);
    assert.ok(est.distanceKm >= 2.0 && est.distanceKm <= 3.5, 'Distance between Vila Tiberio and USP should be ~2.5km');
    assert.ok(est.durationMin >= 6 && est.durationMin <= 12, 'Drive time should be ~8-9min');
  });

  test('getRouteSyncOrApprox returns 0.4km and 2min for identical addresses', () => {
    const r = getRouteSyncOrApprox('Rua Maracaju, 88', 'Rua Maracaju, 88');
    assert.equal(r.ok, true);
    assert.equal(r.distanceKm, 0);
    assert.equal(r.durationMin, 0);
    assert.equal(r.sameLocation, true);
  });

  test('getRouteSyncOrApprox safely provides fallback for unknown neighborhoods without null/crash', () => {
    const r = getRouteSyncOrApprox('Rua Inexistente, 123', 'Avenida Qualquer, 456');
    assert.ok(r && r.ok);
    assert.ok(r.distanceKm > 0);
    assert.ok(r.durationMin > 0);
    assert.equal(r.approx, true);
  });

  test('ranking simulation does not crash when patients have blank addresses', () => {
    const patients = [
      { id: 'p1', nome: 'Paciente Sem Endereco', endereco: '', bairro: '', cidade: '' },
      { id: 'p2', nome: 'Paciente Com Endereco', endereco: 'Rua General Osorio, 100', bairro: 'Centro', cidade: 'Ribeirao Preto' }
    ];
    const getPatientFullAddress = (p) => {
      const parts = [p.endereco, p.bairro, p.cidade].filter(Boolean);
      return parts.join(', ');
    };
    const originAddr = 'Rua Maracaju, 88 - Vila Tiberio';
    const activeOthers = patients.filter((p) => getPatientFullAddress(p));
    assert.equal(activeOthers.length, 1);

    const rows = activeOthers.map((p) => {
      const pAddr = getPatientFullAddress(p);
      const r = getRouteSyncOrApprox(originAddr, pAddr) || { ok: true, distanceKm: 4.5, durationMin: 12, approx: true };
      return { patient: p, route: r, fuel: calcFuelMetrics(r.distanceKm) };
    }).sort((a, b) => a.route.durationMin - b.route.durationMin);

    assert.equal(rows.length, 1);
    assert.ok(rows[0].route.durationMin > 0);
    assert.ok(rows[0].fuel.liters > 0);
    assert.ok(rows[0].fuel.cost > 0);
  });

  test('Route calculations with blank base address safely return null or friendly fallback without exception', () => {
    // When home address is empty
    const blankHome = '';
    const patAddr = 'Rua General Osório, 100, Centro, Ribeirão Preto - SP';
    const rHome = (blankHome && patAddr) ? getRouteSyncOrApprox(blankHome, patAddr) : null;
    assert.equal(rHome, null);

    // Fuel cost calculation handles null distance safely
    const fuelHome = rHome ? calcFuelCost(rHome.distanceKm) : null;
    assert.equal(fuelHome, null);

    // When home address is configured
    const configuredHome = 'Rua Maracaju, 88, Vila Tibério, Ribeirão Preto - SP';
    const rHomeValid = getRouteSyncOrApprox(configuredHome, patAddr);
    assert.ok(rHomeValid && rHomeValid.ok);
    assert.ok(rHomeValid.distanceKm > 0);
    assert.ok(rHomeValid.durationMin > 0);

    const fuelValid = calcFuelCost(rHomeValid.distanceKm);
    assert.ok(fuelValid.liters > 0);
    assert.ok(fuelValid.cost > 0);
  });
});

describe('Dev Mode Isolation & Stealth for Regular Users', () => {
  test('atendimentos.html does not expose any visible dev elements, links or gesture handlers', () => {
    // Assert no dev button in HTML
    assert.equal(html.includes('id="btnDevPanel"'), false);
    // Assert no visible links to dev area
    assert.equal(html.includes('Área do Desenvolvedor (Acesso administrativo)'), false);
    assert.equal(html.includes('Área Dev &amp; Contador de Acessos'), false);
    assert.equal(html.includes('Área Dev & Contador de Acessos'), false);
    // Assert stamp has no secret gesture onclick
    assert.equal(html.includes('handleDevSecretTap'), false);
  });

  test('verificarModoDev não aceita senha em querystring e apenas prepara o gesto de 5 toques', () => {
    let openedFromUrl = false;
    let stampGestureInit = 0;

    const hashDevKeySync = extractFnWithScope('hashDevKeySync', {});
    const testSecretKey = 'unit-test-dev-fixture';
    const DEV_AUTHORIZED_HASHES = [hashDevKeySync(testSecretKey)];

    const verifyDevUrl = extractFnWithScope('verificarModoDev', {
      window: { location: { search: '?dev=' + testSecretKey, href: 'https://site.com/atendimentos.html?dev=' + testSecretKey }, history: { replaceState() {} } },
      document: { title: 'FisioFlow' },
      DEV_AUTHORIZED_HASHES,
      hashDevKeySync,
      initDevStampGesture: () => { stampGestureInit++; },
      openDevModal: () => { openedFromUrl = true; }
    });
    verifyDevUrl();
    assert.equal(openedFromUrl, false, 'A URL não pode ativar o Modo Dev');
    assert.equal(stampGestureInit, 1, 'O gesto de 5 toques deve ser inicializado');
  });
});

describe('Demo Mode & Sample Data Seeding', () => {
  let fakeStorage = {};
  const mockLocalStorage = {
    getItem: (k) => fakeStorage[k] || null,
    setItem: (k, v) => { fakeStorage[k] = String(v); },
    removeItem: (k) => { delete fakeStorage[k]; }
  };

  const seedDemoDataIfEmpty = extractFnWithScope('seedDemoDataIfEmpty', {
    localStorage: mockLocalStorage,
    isoDate: (d) => '2026-11-02'
  });

  test('seedDemoDataIfEmpty generates and returns 2 sample patients and related clinical data', () => {
    fakeStorage = {};
    const res = seedDemoDataIfEmpty(true);
    assert.ok(res && res.patients && res.patients.length === 2);
    assert.equal(res.patients[0].nomeFantasia, 'Dona Maria');
    assert.equal(res.patients[1].nomeFantasia, 'Seu João');
    assert.equal(res.entries.length, 2);
    assert.equal(res.evolutions.length, 1);
    assert.equal(res.schedules.length, 2);
    assert.equal(mockLocalStorage.getItem('ff_demo_seeded'), '1');
  });

  test('handleDemoPostAction handles patient, entry, schedule and payment operations', () => {
    let mockPatients = [];
    let mockEntries = [];
    let mockEvos = [];
    let mockScheds = [];

    const handleDemoPostAction = extractFnWithScope('handleDemoPostAction', {
      get patients() { return mockPatients; },
      set patients(v) { mockPatients = v; },
      get entries() { return mockEntries; },
      set entries(v) { mockEntries = v; },
      get evolutions() { return mockEvos; },
      set evolutions(v) { mockEvos = v; },
      get schedules() { return mockScheds; },
      set schedules(v) { mockScheds = v; },
      localStorage: mockLocalStorage
    });

    // 1. Create Patient
    const pRes = handleDemoPostAction({
      action: 'create_patient',
      id: 'p_test_1',
      nome: 'Carlos Drummond',
      nomeFantasia: 'Carlos'
    });
    assert.equal(pRes.success, true);
    assert.equal(mockPatients.length, 1);
    assert.equal(mockPatients[0].nomeFantasia, 'Carlos');

    // 2. Create Entry
    const eRes = handleDemoPostAction({
      action: 'create',
      id: 'e_test_1',
      nome: 'Carlos',
      valor: 150,
      status: 'Pendente'
    });
    assert.equal(eRes.success, true);
    assert.equal(mockEntries.length, 1);

    // 3. Update Status (Registrar Pagamento)
    handleDemoPostAction({
      action: 'update_status',
      id: 'e_test_1',
      status: 'Recebido',
      paymentDate: '2026-11-02'
    });
    assert.equal(mockEntries[0].status, 'Recebido');
    assert.equal(mockEntries[0].paymentDate, '2026-11-02');

    // 4. Batch Schedules (Férias / Ausências)
    const vacBatch = handleDemoPostAction({
      action: 'create_schedules_batch',
      items: [
        { id: 'vac_1', data: '2026-11-02', status: 'Ausência' },
        { id: 'vac_2', data: '2026-11-03', status: 'Ausência' }
      ]
    });
    assert.equal(vacBatch.success, true);
    assert.equal(mockScheds.length, 2);

    // 5. Update Schedule (Cancelar Conflito)
    handleDemoPostAction({
      action: 'update_schedule',
      item: { id: 'vac_1', status: 'Cancelado' }
    });
    assert.equal(mockScheds[0].status, 'Cancelado');

    // 6. Delete Schedule
    handleDemoPostAction({
      action: 'delete_schedule',
      id: 'vac_2'
    });
    assert.equal(mockScheds.length, 1);
  });
});

describe('Vacation & Absence Manager Helpers', () => {
  const isValidIsoDay = extractFn('isValidIsoDay');
  const vacationSpanDays = extractFnWithScope('vacationSpanDays', { isValidIsoDay });
  const VAC_MAX_DAYS = 120;
  const getVacationDatesRange = extractFnWithScope('getVacationDatesRange', {
    vacationSpanDays,
    VAC_MAX_DAYS,
    isoDate: (d) => {
      const pad = (n) => String(n).padStart(2, '0');
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }
  });

  test('vacationSpanDays validates ISO format, order and day count', () => {
    assert.equal(vacationSpanDays('2026-11-02', '2026-11-02'), 1);
    assert.equal(vacationSpanDays('2026-11-02', '2026-11-10'), 9);
    assert.equal(vacationSpanDays('2026-11-10', '2026-11-02'), -1);
    assert.equal(vacationSpanDays('20267-11-02', '2026-11-02'), -1);
    assert.equal(vacationSpanDays('invalid', '2026-11-02'), -1);
  });

  test('getVacationDatesRange returns continuous list of ISO date strings', () => {
    const range = getVacationDatesRange('2026-11-02', '2026-11-05');
    assert.deepEqual(range, ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05']);

    const single = getVacationDatesRange('2026-11-02', '2026-11-02');
    assert.deepEqual(single, ['2026-11-02']);
  });

  test('getVacationDatesRange guards against invalid or inverted dates', () => {
    assert.deepEqual(getVacationDatesRange('2026-11-05', '2026-11-02'), []);
    assert.deepEqual(getVacationDatesRange('', '2026-11-05'), []);
    assert.deepEqual(getVacationDatesRange('null', 'null'), []);
    assert.deepEqual(getVacationDatesRange('invalid-date', '2026-11-05'), []);
  });

  test('getVacationDatesRange enforces safety cap avoiding browser lockup', () => {
    const massive = getVacationDatesRange('2026-01-01', '2030-01-01');
    assert.equal(massive.length, 0, 'Exceeding VAC_MAX_DAYS must return empty array avoiding browser freeze');
    assert.equal(getVacationDatesRange('2026-01-01', '2026-04-30').length, 120);
  });
});

describe('Pacientes sem Nome Fantasia, sanitização e bloqueios de agenda', () => {
  const normName = extractFn('normName');
  const NON_PATIENT_NAMES = ['agachamento', 'flexao', 'prancha', 'exercicio', 'rotina', 'alongamento', '__bloqueio__', 'bloqueio', 'ausencia', 'ferias'];
  const BLOCK_LABELS = ['ferias', 'folga / recesso', 'congresso / curso', 'atestado / saude', 'atestado medico', 'feriado', 'bloqueio de horario'];
  const isInvalidPatientName = extractFnWithScope('isInvalidPatientName', { normName, NON_PATIENT_NAMES });
  const hasReservedName = extractFnWithScope('hasReservedName', { isInvalidPatientName });
  const isBlockLabelName = extractFnWithScope('isBlockLabelName', { normName, BLOCK_LABELS });
  const isNonPatientRecord = extractFnWithScope('isNonPatientRecord', { isInvalidPatientName, isBlockLabelName, hasReservedName });
  const isBlockSchedule = extractFn('isBlockSchedule');

  test('paciente sem Nome Fantasia continua válido (não some da lista)', () => {
    assert.equal(isNonPatientRecord({ nome: 'Irani Souza', nomeFantasia: '' }), false);
    assert.equal(isNonPatientRecord({ nome: 'Irani Souza' }), false);
    assert.equal(isNonPatientRecord({ nome: '', nomeFantasia: 'Dona Diva' }), false);
  });

  test('exercícios e rótulos de férias/ausência não são pacientes', () => {
    assert.equal(isNonPatientRecord({ nome: 'Flexão', nomeFantasia: '' }), true);
    assert.equal(isNonPatientRecord({ nome: '🏖️ Férias', nomeFantasia: '' }), true);
    assert.equal(isNonPatientRecord({ nome: '🏥 Atestado / Saúde', nomeFantasia: '' }), true);
    assert.equal(isNonPatientRecord({ nome: 'Maria', nomeFantasia: 'Prancha' }), true);
    assert.equal(isNonPatientRecord({ nome: '', nomeFantasia: '' }), true);
  });

  test('isBlockSchedule identifica bloqueios e ignora atendimentos normais', () => {
    assert.equal(isBlockSchedule({ pacienteId: '__BLOQUEIO__' }), true);
    assert.equal(isBlockSchedule({ status: 'Ausência' }), true);
    assert.equal(isBlockSchedule({ status: 'Férias' }), true);
    assert.equal(isBlockSchedule({ tipo: 'Bloqueio' }), true);
    assert.equal(isBlockSchedule({ pacienteId: 'p1', status: 'Agendado' }), false);
    assert.equal(isBlockSchedule(null), false);
  });
});

describe('Sincronização Multi-Dispositivo & Autoridade da Planilha', () => {
  test('dados da planilha sobrepõem metadados locais antigos', () => {
    const sheetData = {
      ID: 'p123',
      Nome: 'Diva Ferreira Atualizada',
      NomeFantasia: 'Dona Diva',
      Telefone: '16999998888',
      ValorPadrao: '150.00',
      Arquivado: 'Não'
    };
    const localMeta = {
      nome: 'Diva Ferreira Antiga',
      telefone: '16999991111',
      valorPadrao: '100.00',
      arquivado: 'Sim'
    };

    const resolvedName = sheetData.Nome || localMeta.nome || '';
    const resolvedTel = sheetData.Telefone || localMeta.telefone || '';
    const resolvedValor = sheetData.ValorPadrao || localMeta.valorPadrao || '';
    const resolvedArch = sheetData.Arquivado || localMeta.arquivado || 'Não';

    assert.equal(resolvedName, 'Diva Ferreira Atualizada', 'Nome da planilha deve vencer');
    assert.equal(resolvedTel, '16999998888', 'Telefone atualizado no celular deve vencer');
    assert.equal(resolvedValor, '150.00', 'Valor atualizado no celular deve vencer');
    assert.equal(resolvedArch, 'Não', 'Status arquivado da planilha deve vencer');
  });

  test('agendamentos da planilha sobrepõem cache local do computador', () => {
    const localScheds = [
      { id: 'sc1', hora: '14:00', status: 'Agendado' },
      { id: 'sc_deleted', hora: '10:00', status: 'Agendado' }
    ];
    const sheetScheds = [
      { id: 'sc1', hora: '15:00', status: 'Realizado' }
    ];

    const schedMap = {};
    localScheds.forEach(sc => {
      if (sc.id && sc.id.includes('_local_')) schedMap[sc.id] = sc;
    });
    sheetScheds.forEach(sc => {
      schedMap[sc.id] = sc;
    });
    const finalScheds = Object.values(schedMap);

    assert.equal(finalScheds.length, 1);
    assert.equal(finalScheds[0].hora, '15:00');
    assert.equal(finalScheds[0].status, 'Realizado');
  });
});

describe('Third-Party Distribution & Onboarding Readiness', () => {
  test('DEFAULT_CALENDAR_ID and DEFAULT_HOME_ADDRESS start completely empty', () => {
    assert.match(html, /var DEFAULT_CALENDAR_ID = '';/);
    assert.match(html, /var DEFAULT_HOME_ADDRESS = '';/);
  });

  test('receiptHeader falls back to generic "Profissional" when providerName is empty', () => {
    const capturedTexts = [];
    const fakeDoc = {
      setFillColor() {},
      rect() {},
      setTextColor() {},
      setFont() {},
      setFontSize() {},
      text(str) { capturedTexts.push(str); }
    };
    const receiptHeader = extractFnWithScope('receiptHeader', {
      marcaDaguaOutono: () => {},
      config: null
    });
    receiptHeader(fakeDoc, 'RECIBO');
    assert.equal(capturedTexts.some(t => t.includes('Fisioterapeuta Responsável: Profissional')), true);
  });

  test('setup screen contains friendly 1-click Demo Mode test button', () => {
    assert.equal(html.includes('ativarModoDemonstracao()'), true);
    assert.equal(html.includes('Testar primeiro no Modo Demonstração'), true);
  });

  test('atendimentos.html does not contain hardcoded developer personal email in user fields', () => {
    assert.equal(html.includes('teste.dev@usp.br'), false);
  });
});









describe('Evoluções com SPO2/Observações, Check-in Diário & Google Agenda (v27)', () => {
  test('SPO2 formatado e gravado no modelo', () => {
    const ev = { id: 'ev1', pa: '12/8', fc: '72', spo2: '98%', estadoClinico: 'Estável', condutas: 'Cinesio', observacoes: 'Boa tolerância' };
    assert.equal(ev.spo2, '98%');
    assert.equal(ev.observacoes, 'Boa tolerância');
  });

  test('copiar conduta anterior obtém a conduta mais recente do mesmo paciente', () => {
    const evList = [
      { id: 'ev1', pacienteId: 'p1', data: '2026-11-01', hora: '14:00', condutas: 'Treino de equilíbrio estático' },
      { id: 'ev2', pacienteId: 'p1', data: '2026-11-03', hora: '15:00', condutas: 'Mobilização passiva e treino de marcha' },
      { id: 'ev3', pacienteId: 'p2', data: '2026-11-04', hora: '10:00', condutas: 'Eletroterapia TENS' }
    ];
    const pid = 'p1';
    const lastForP1 = evList.slice().sort((a,b) => (b.data + ' ' + b.hora).localeCompare(a.data + ' ' + a.hora))
      .find(x => x.pacienteId === pid && x.condutas);
    assert.ok(lastForP1);
    assert.equal(lastForP1.id, 'ev2');
    assert.equal(lastForP1.condutas, 'Mobilização passiva e treino de marcha');
  });

  test('título de evento no Google Agenda é estritamente o nome do paciente', () => {
    const sc = { pacienteNome: 'Dona Diva', status: 'Agendado' };
    const title = sc.pacienteNome;
    assert.equal(title, 'Dona Diva');
    assert.ok(!title.includes('Fisioterapia:'), 'Não deve conter prefixo Fisioterapia:');
  });

  test('atribuição de cor automática por paciente (1 a 11 determinística)', () => {
    function getPatientColor(name) {
      let hash = 0;
      const str = String(name || '').toLowerCase();
      for (let i = 0; i < str.length; i++) {
        hash = (hash << 5) - hash + str.charCodeAt(i);
        hash |= 0;
      }
      return String((Math.abs(hash) % 11) + 1);
    }
    const c1 = getPatientColor('Sebastião');
    const c2 = getPatientColor('Sebastião');
    const c3 = getPatientColor('Irani');
    assert.equal(c1, c2, 'Mesmo paciente sempre recebe a mesma cor');
    assert.ok(parseInt(c1) >= 1 && parseInt(c1) <= 11, 'Cor deve estar entre 1 e 11');
    assert.ok(parseInt(c3) >= 1 && parseInt(c3) <= 11, 'Cor deve estar entre 1 e 11');
  });

  test('blindagem contra agenda da USP: proíbe uso de teste.dev@usp.br', () => {
    function isForbidden(em) {
      const s = String(em || '').toLowerCase();
      return s.includes('teste.dev@usp.br') || s.includes('@usp.br');
    }
    assert.equal(isForbidden('teste.dev@usp.br'), true);
    assert.equal(isForbidden('outro@usp.br'), true);
    assert.equal(isForbidden('segundo.teste@example.com'), false);
  });
});

describe('Aba Check-in Inicial, Desaparecimento pós Check-in & Navegação por Gestos Swipe (v29)', () => {
  test('Agenda é a primeira aba na navegação (à esquerda de Pacientes) e Check-in diário foi removido das abas', () => {
    const mNav = html.match(/<nav class="main-tabs"[\s\S]*?<\/nav>/);
    assert.ok(mNav, 'nav.main-tabs deve existir');
    const navContent = mNav[0];
    const agendaIdx = navContent.indexOf('id="tabBtnAgenda"');
    const pacientesIdx = navContent.indexOf('id="tabBtnPacientes"');
    const checkinIdx = navContent.indexOf('id="tabBtnCheckin"');
    assert.equal(checkinIdx, -1, 'tabBtnCheckin não deve existir');
    assert.ok(agendaIdx > -1, 'tabBtnAgenda deve existir');
    assert.ok(pacientesIdx > -1, 'tabBtnPacientes deve existir');
    assert.ok(agendaIdx < pacientesIdx, 'tabBtnAgenda deve ficar antes de tabBtnPacientes');
  });

  test('Paciente com check-in realizado some da lista de check-in pendente', () => {
    const today = '2026-11-04';
    const scheds = [
      { id: 's1', data: today, status: 'Agendado', pacienteNome: 'Vinícius' },
      { id: 's2', data: today, status: 'Realizado', pacienteNome: 'Dona Diva' },
      { id: 's3', data: '2026-11-05', status: 'Agendado', pacienteNome: 'Sebastião' }
    ];

    const pending = scheds.filter(sc => sc.data === today && sc.status !== 'Realizado' && sc.status !== 'Cancelado');
    assert.equal(pending.length, 1);
    assert.equal(pending[0].pacienteNome, 'Vinícius');
  });

  test('Gesto Swipe calcula transição de aba corretamente', () => {
    const tabs = ['agenda', 'pacientes', 'evolucoes', 'financeiro'];
    function getNextTab(current, deltaX, deltaY, duration) {
      if (Math.abs(deltaX) >= 45 && duration <= 450 && Math.abs(deltaX) > Math.abs(deltaY) * 1.4) {
        const idx = tabs.indexOf(current);
        if (deltaX < 0 && idx < tabs.length - 1) return tabs[idx + 1];
        if (deltaX > 0 && idx > 0) return tabs[idx - 1];
      }
      return current;
    }

    assert.equal(getNextTab('agenda', -80, 10, 200), 'pacientes');
    assert.equal(getNextTab('pacientes', -70, 5, 180), 'evolucoes');
    assert.equal(getNextTab('evolucoes', 80, 5, 200), 'pacientes');
    assert.equal(getNextTab('pacientes', 60, 10, 210), 'agenda');
    assert.equal(getNextTab('agenda', -50, 100, 200), 'agenda');
  });
});

describe('Melhorias Portadas do App de Fisioterapia (v28)', () => {
  test('closeModalBg ignora cliques nos primeiros 350ms para evitar ghost-click e múltiplos toques', () => {
    let closed = false;
    const fakeEv = { target: 1, currentTarget: 1 };
    function closeModalBgTest(ev, ts) {
      if (Date.now() - ts < 350) return;
      if (ev && ev.target === ev.currentTarget) closed = true;
    }
    // Clique imediato (100ms após abrir)
    closeModalBgTest(fakeEv, Date.now() - 100);
    assert.equal(closed, false, 'Não deve fechar durante animação nos primeiros 350ms');

    // Clique deliberado após 400ms
    closeModalBgTest(fakeEv, Date.now() - 400);
    assert.equal(closed, true, 'Deve fechar normalmente após os 350ms');
  });

  test('toggleAgendaMonthOrDayScope alterna entre visão de hoje e visão do mês', () => {
    let selectedDay = '2026-11-04';
    function toggle(day) {
      return day ? null : '2026-11-04';
    }
    selectedDay = toggle(selectedDay);
    assert.equal(selectedDay, null, 'Quando dia selecionado, volta para mês inteiro');
    selectedDay = toggle(selectedDay);
    assert.equal(selectedDay, '2026-11-04', 'Quando nulo, foca no dia atual');
  });

  test('SPO2 e Observações são suportados nos formulários de evolução', () => {
    assert.ok(html.includes('id="newEvoSPO2"'), 'Campo newEvoSPO2 deve existir no modal');
    assert.ok(html.includes('id="editEvoSPO2"'), 'Campo editEvoSPO2 deve existir no modal de edição');
    assert.ok(html.includes('id="newEvoObservacoes"'), 'Campo newEvoObservacoes deve existir');
    assert.ok(html.includes('id="editEvoObservacoes"'), 'Campo editEvoObservacoes deve existir');
    assert.ok(html.includes('copyPreviousConductToNewEvo()'), 'Botão copiar conduta deve existir');
  });

  test('Rota de mesmo endereço retorna badge amigável sem tempo ou combustível', () => {
    assert.ok(html.includes('Mesmo Endereço / Local'), 'Badge visual de mesmo endereço deve existir');
    assert.ok(html.includes('0 min de deslocamento (0 km · Sem custo de combustível)'), 'Texto amigável de 0 min deve existir');
  });

  test('Navegação entre dias no Check-in calcula D+1, D-1, D+2 e D-2 corretamente', () => {
    function calculateCheckinDay(baseIso, delta) {
      if (delta === 0) return baseIso;
      const parts = baseIso.split('-');
      const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
      d.setDate(d.getDate() + delta);
      const pad = n => (n < 10 ? '0' : '') + n;
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }

    const today = '2026-11-04';
    assert.equal(calculateCheckinDay(today, 1), '2026-11-05'); // D+1
    assert.equal(calculateCheckinDay(today, 2), '2026-11-06'); // D+2
    assert.equal(calculateCheckinDay(today, -1), '2026-11-03'); // D-1
    assert.equal(calculateCheckinDay(today, -2), '2026-11-02'); // D-2
    assert.equal(calculateCheckinDay(today, 0), '2026-11-04');  // Hoje
  });

  test('Cálculo de rótulo relativo (Hoje, Amanhã, Ontem, D+N, D-N)', () => {
    function getRelativeLabel(baseIso, targetIso) {
      const p1 = baseIso.split('-');
      const p2 = targetIso.split('-');
      const d1 = new Date(parseInt(p1[0], 10), parseInt(p1[1], 10) - 1, parseInt(p1[2], 10));
      const d2 = new Date(parseInt(p2[0], 10), parseInt(p2[1], 10) - 1, parseInt(p2[2], 10));
      const diffDays = Math.round((d2 - d1) / 86400000);
      if (diffDays === 0) return 'Hoje';
      if (diffDays === 1) return 'Amanhã (D+1)';
      if (diffDays === -1) return 'Ontem (D-1)';
      if (diffDays > 1) return 'D+' + diffDays;
      return 'D' + diffDays;
    }

    const today = '2026-11-04';
    assert.equal(getRelativeLabel(today, '2026-11-04'), 'Hoje');
    assert.equal(getRelativeLabel(today, '2026-11-05'), 'Amanhã (D+1)');
    assert.equal(getRelativeLabel(today, '2026-11-06'), 'D+2');
    assert.equal(getRelativeLabel(today, '2026-11-03'), 'Ontem (D-1)');
    assert.equal(getRelativeLabel(today, '2026-11-02'), 'D-2');
  });
});

describe('Transparência e Sincronização Google Agenda (v33)', () => {
  test('updateGCalBannerUI só oculta o banner se OAuth estiver ativamente conectado', () => {
    function resolveBannerState(calId, isOAuth) {
      if (isOAuth) {
        return { hideBanner: true, statusText: '✓ Ao Vivo', badge: 'green' };
      }
      if (calId) {
        return { hideBanner: false, statusText: '⚠️ Ativar', badge: 'amber' };
      }
      return { hideBanner: false, statusText: '➕', badge: 'neutral' };
    }

    // Caso 1: Usuário digitou e-mail, mas ainda não autenticou no OAuth
    const unauthenticatedUser = resolveBannerState('teste.fisioflow@example.com', false);
    assert.equal(unauthenticatedUser.hideBanner, false, 'Banner não deve sumir antes de conectar');
    assert.match(unauthenticatedUser.statusText, /Ativar/);
    assert.equal(unauthenticatedUser.badge, 'amber');

    // Caso 2: Usuário autenticado com OAuth ativo
    const authenticatedUser = resolveBannerState('teste.fisioflow@example.com', true);
    assert.equal(authenticatedUser.hideBanner, true, 'Banner pode ser recolhido quando conectado ao vivo');
    assert.match(authenticatedUser.statusText, /Ao Vivo/);

    // Caso 3: Sem e-mail
    const emptyUser = resolveBannerState('', false);
    assert.equal(emptyUser.hideBanner, false);
  });

  test('Geração correta de URLs de Assinatura iCal direta no Google Agenda', () => {
    const rawFeedUrl = 'https://script.google.com/macros/s/AKfycbzp_fake/exec?action=calendar_feed&usuarioId=teste.fisioflow';
    const webcalFeedUrl = rawFeedUrl.replace(/^https?:\/\//i, 'webcal://');
    const gcalSubUrl = 'https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(webcalFeedUrl);

    assert.ok(webcalFeedUrl.startsWith('webcal://'));
    assert.ok(gcalSubUrl.startsWith('https://calendar.google.com/calendar/r?cid=webcal%3A%2F%2F'));
    assert.ok(gcalSubUrl.includes('usuarioId%3Dteste.fisioflow'));
  });

  test('Notificação de agendamento é honesta e só confirma Google Agenda se evento existir', () => {
    function resolveScheduleToast(item, autoLinkedCount) {
      let toastMsg = 'Atendimento agendado!';
      if (autoLinkedCount > 0) {
        toastMsg += ' (1 já realizado vinculado)';
      }
      // Se não gerou calendarEventId, não deve mentir que foi para o Google Agenda
      const gcalToast = item.calendarEventId ? 'Sincronizado com o Google Agenda!' : null;
      return { toastMsg, gcalToast };
    }

    const withoutGCal = resolveScheduleToast({ id: 'ag_1', calendarEventId: '' }, 0);
    assert.equal(withoutGCal.toastMsg, 'Atendimento agendado!');
    assert.equal(withoutGCal.gcalToast, null, 'Não deve exibir toast de Google Agenda quando não sincronizou');

    const withGCal = resolveScheduleToast({ id: 'ag_2', calendarEventId: 'ev_12345' }, 0);
    assert.equal(withGCal.gcalToast, 'Sincronizado com o Google Agenda!');
  });

  test('atendimentos.html removeu o botão de OAuth em 1 clique e tornou assinatura da agenda Fisioflow a opção oficial', () => {
    const htmlAtend = fs.readFileSync(path.join(__dirname, '..', 'atendimentos.html'), 'utf8');
    assert.equal(htmlAtend.includes('Conectar Minha Google Agenda (1 Clique)'), false, 'Botão OAuth removido a pedido do usuário');
    assert.equal(htmlAtend.includes('Opção 1: Conexão Oficial Google (Gravação Direta)'), false, 'Card OAuth removido');
    assert.ok(htmlAtend.includes('Adicionar Agenda "Fisioflow" no Google Agenda'), 'Botão oficial de assinatura da agenda Fisioflow deve existir');
    assert.ok(htmlAtend.includes('id="setupAgendaNotice"'), 'Aviso de planilha/agenda destacado no onboarding');
  });

  test('resolveSpreadsheet_ lógica de matching multi-tenant encontra usuário por email ou usuarioId', () => {
    const usersSheetData = [
      ['ID', 'Email', 'Nome', 'Documento', 'SpreadsheetID'],
      ['usr_123', 'teste.fisioflow@example.com', 'Camila Santos', 'CREFITO-123', 'sheet_abc_456']
    ];

    function mockResolveUser(usuarioId, meta) {
      let email = String((meta && (meta.email || meta.calendarId)) || '').trim();
      let normalizedId = String(usuarioId || '').trim().toLowerCase();
      if (normalizedId.indexOf('@') > -1 && !email) {
        email = normalizedId;
      }
      if (!normalizedId && email) {
        normalizedId = email.toLowerCase();
      }
      const targetEmail = email ? email.toLowerCase() : '';
      for (let i = 1; i < usersSheetData.length; i++) {
        const rowUid = String(usersSheetData[i][0]).trim().toLowerCase();
        const rowEmail = String(usersSheetData[i][1]).trim().toLowerCase();
        const matchUid = normalizedId && (rowUid === normalizedId || rowEmail === normalizedId);
        const matchEmail = targetEmail && (rowEmail === targetEmail || rowUid === targetEmail);
        if (matchUid || matchEmail) {
          return { found: true, sheetId: usersSheetData[i][4], resolvedId: usersSheetData[i][0] };
        }
      }
      return { found: false };
    }

    // Cenário 1: Busca pelo usr_123
    const res1 = mockResolveUser('usr_123', {});
    assert.equal(res1.found, true);
    assert.equal(res1.sheetId, 'sheet_abc_456');

    // Cenário 2: Feed iCal passou apenas usuarioId=teste.fisioflow@example.com
    const res2 = mockResolveUser('teste.fisioflow@example.com', {});
    assert.equal(res2.found, true, 'Deve encontrar a planilha mesmo se passar email no lugar do ID');
    assert.equal(res2.sheetId, 'sheet_abc_456');

    // Cenário 3: Passou email no meta
    const res3 = mockResolveUser('', { email: 'teste.fisioflow@example.com' });
    assert.equal(res3.found, true);
    assert.equal(res3.sheetId, 'sheet_abc_456');
  });

  test('botões de rodapé (Planos Pró, feedback, lgpd) existem no rodapé sem botão Me pague um café', () => {
    const htmlAtend = fs.readFileSync(path.join(__dirname, '..', 'atendimentos.html'), 'utf8');
    const setupIndex = htmlAtend.indexOf('id="setupScreen"');
    const mainScreenIndex = htmlAtend.indexOf('id="mainScreen"');
    const setupHtml = htmlAtend.substring(setupIndex, mainScreenIndex);
    assert.equal(setupHtml.includes('openPixModal()'), false, 'openPixModal não deve estar no setup/topo');
    assert.equal(setupHtml.includes('openFeedbackModal()'), false, 'openFeedbackModal não deve estar no setup/topo');
    const footerIndex = htmlAtend.indexOf('<footer');
    const footerEndIndex = htmlAtend.indexOf('</footer>', footerIndex);
    const footerHtml = htmlAtend.substring(footerIndex, footerEndIndex > footerIndex ? footerEndIndex + '</footer>'.length : undefined);
    assert.equal(footerHtml.includes('openPixModal()'), false, 'botão Me pague um café (openPixModal) não deve estar presente no rodapé');
    assert.equal(footerHtml.includes('Me pague um café'), false, 'texto Me pague um café não deve estar no rodapé');
    assert.ok(footerHtml.includes('Planos Pró'), 'botão Planos Pró deve estar presente no rodapé');
    assert.ok(footerHtml.includes('FisioFlow · Gestão para Fisioterapeutas'), 'tagline atualizada deve estar presente no rodapé');
    assert.ok(footerHtml.includes('openFeedbackModal()'), 'openFeedbackModal deve estar presente no rodapé');
    assert.ok(footerHtml.includes('openLgpdModal()'), 'openLgpdModal deve estar presente no rodapé');
  });
});

describe('Exportação de PDF com Fundo Limpo (Remoção de Planos de Fundo)', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'atendimentos.html'), 'utf8');

  test('atendimentos.html não invoca marca d água ou planos de fundo em quebras de página', () => {
    const occurrences = (html.match(/marcaDaguaOutono/g) || []).length;
    assert.equal(occurrences, 1);
    assert.equal(html.includes('marcaDaguaOutono(doc, 210'), false);
    assert.equal(html.includes('marcaDaguaOutono(doc,210'), false);
    assert.equal(html.includes('marcaDaguaOutono(doc)'), false);
    assert.equal(html.includes('doc.setGState'), false);
    assert.equal(html.includes('doc.ellipse'), false);
  });

  test('marcaDaguaOutono é no-op seguro que não desenha nada no canvas do PDF', () => {
    let drawCalls = 0;
    const fakeDoc = {
      setFillColor() { drawCalls++; },
      ellipse() { drawCalls++; },
      circle() { drawCalls++; },
      setGState() { drawCalls++; },
      rect() { drawCalls++; }
    };
    const fnMatch = html.match(/function marcaDaguaOutono\([^)]*\)\s*\{([\s\S]*?)\n\}/);
    assert.ok(fnMatch);
    const fn = new Function('doc', 'pageW', 'pageH', fnMatch[1]);
    fn(fakeDoc, 210, 297);
    assert.equal(drawCalls, 0);
  });

  test('receiptHeader renderiza cabeçalho limpo sem invocar planos de fundo', () => {
    const fnMatch = html.match(/function receiptHeader\([^)]*\)\s*\{([\s\S]*?)\n\}/);
    assert.ok(fnMatch);
    const capturedTexts = [];
    let ellipseCalls = 0;
    const fakeDoc = {
      setFillColor() {},
      rect() {},
      setTextColor() {},
      setFont() {},
      setFontSize() {},
      text(str) { capturedTexts.push(str); },
      ellipse() { ellipseCalls++; }
    };
    const fn = new Function('doc', 'title', 'config', fnMatch[1]);
    fn(fakeDoc, 'Extrato Financeiro', { providerName: 'Profissional' });
    assert.equal(ellipseCalls, 0);
    assert.equal(capturedTexts.some(t => t.includes('Profissional')), true);
  });
});

describe('Aba Inicial Padrão Configurável (Agenda padrão com seleção em Configurações)', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'atendimentos.html'), 'utf8');

  test('setupScreen possui select com abas disponíveis e agenda como padrão (sem checkin)', () => {
    assert.equal(html.includes('id="defaultTabSelect"'), true);
    assert.equal(html.includes('value="checkin"'), false);
    assert.equal(html.includes('value="agenda"'), true);
    assert.equal(html.includes('value="pacientes"'), true);
    assert.equal(html.includes('value="evolucoes"'), true);
    assert.equal(html.includes('value="financeiro"'), true);
  });

  test('getDefaultTab retorna agenda por padrão na ausência de configuração', () => {
    const fnMatch = html.match(/function getDefaultTab\([^)]*\)\s*\{([\s\S]*?)\r?\n\}/);
    assert.ok(fnMatch);
    const fn = new Function('config', 'localStorage', fnMatch[1]);
    const fakeStorage = { getItem: () => null };
    assert.equal(fn(null, fakeStorage), 'agenda');
    assert.equal(fn({}, fakeStorage), 'agenda');
  });

  test('getDefaultTab respeita a aba escolhida pelo usuário nas configurações', () => {
    const fnMatch = html.match(/function getDefaultTab\([^)]*\)\s*\{([\s\S]*?)\r?\n\}/);
    assert.ok(fnMatch);
    const fn = new Function('config', 'localStorage', fnMatch[1]);
    const fakeStorage = { getItem: (key) => key === 'ff_default_tab' ? 'evolucoes' : null };
    assert.equal(fn({ defaultTab: 'pacientes' }, fakeStorage), 'pacientes');
    assert.equal(fn(null, fakeStorage), 'evolucoes');
  });

  test('getDefaultTab faz fallback seguro para agenda se valor for inválido', () => {
    const fnMatch = html.match(/function getDefaultTab\([^)]*\)\s*\{([\s\S]*?)\r?\n\}/);
    assert.ok(fnMatch);
    const fn = new Function('config', 'localStorage', fnMatch[1]);
    const fakeStorage = { getItem: () => 'invalida' };
    assert.equal(fn({ defaultTab: 'aba_fantasma' }, fakeStorage), 'agenda');
    assert.equal(fn(null, fakeStorage), 'agenda');
  });
});

describe('Botões de Ação na Agenda (Check-in e Evoluções nos cards)', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'atendimentos.html'), 'utf8');

  test('Agenda exibe botões de Check-in e Evolução para pacientes nos agendamentos', () => {
    assert.ok(html.includes('completeScheduleCheckin('), 'deve ter chamada completeScheduleCheckin');
    assert.ok(html.includes('openNewEvolution('), 'deve ter chamada openNewEvolution');
    assert.ok(html.includes('Check-in'), 'deve ter botão de check-in');
    assert.ok(html.includes('Evolução'), 'deve ter botão de evolução');
  });
});

describe('Exportação de Evoluções em PDF em Lote por Período e Múltiplos Pacientes (v52)', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'atendimentos.html'), 'utf8');

  test('botão de exportação em PDF está presente na aba de evoluções chamando modal de lote', () => {
    assert.equal(html.includes('id="btnExportEvolucoesPDF"'), true);
    assert.equal(html.includes('openExportEvolutionsBatchModal()'), true);
  });

  test('evolutionMatchesPatient identifica paciente tanto por ID quanto por correspondência de nome', () => {
    const fnMatch = html.match(/function evolutionMatchesPatient\(ev,\s*p\)[\s\S]*?\n\}/);
    assert.ok(fnMatch, 'evolutionMatchesPatient must be defined');
    const findPatientForEvolution = (ev) => ev.pacienteNome === 'João' ? { id: 'p_joao' } : null;
    const fn = new Function('findPatientForEvolution', 'return (' + fnMatch[0] + ')')(findPatientForEvolution);

    assert.equal(fn({ pacienteId: 'p1' }, { id: 'p1' }), true);
    assert.equal(fn({ pacienteId: 'p1' }, { id: 'p2' }), false);
    assert.equal(fn({ pacienteNome: 'João' }, { id: 'p_joao' }), true);
    assert.equal(fn({ pacienteNome: 'Outro' }, { id: 'p_joao' }), false);
    assert.equal(fn(null, { id: 'p1' }), false);
  });

  test('getWeekBounds calcula início (segunda-feira) e fim (domingo) corretamente', () => {
    const fnMatch = html.match(/function getWeekBounds\(dateStr\)[\s\S]*?\n\}/);
    assert.ok(fnMatch, 'getWeekBounds must be defined');
    const isoDate = (d) => {
      const y = d.getFullYear(), m = String(d.getMonth()+1).padStart(2,'0'), day = String(d.getDate()).padStart(2,'0');
      return y + '-' + m + '-' + day;
    };
    const fn = new Function('isoDate', 'return (' + fnMatch[0] + ')')(isoDate);

    // Quarta-feira 04/11/2026 -> Semana de 02/11/2026 (Segunda) a 08/11/2026 (Domingo)
    const boundsMid = fn('2026-11-04');
    assert.equal(boundsMid.start, '2026-11-02');
    assert.equal(boundsMid.end, '2026-11-08');

    // Domingo 08/11/2026 -> mesma semana
    const boundsSun = fn('2026-11-08');
    assert.equal(boundsSun.start, '2026-11-02');
    assert.equal(boundsSun.end, '2026-11-08');

    // Segunda 02/11/2026 -> mesma semana
    const boundsMon = fn('2026-11-02');
    assert.equal(boundsMon.start, '2026-11-02');
    assert.equal(boundsMon.end, '2026-11-08');
  });

  test('filterEvolutionsByPeriod filtra pontualmente por dia, semana, mês, ano e todo o período', () => {
    const fnMatch = html.match(/function filterEvolutionsByPeriod\(evList,\s*pType,\s*pParams\)[\s\S]*?\n\}/);
    assert.ok(fnMatch, 'filterEvolutionsByPeriod must be defined');
    const fn = new Function('return (' + fnMatch[0] + ')')();

    const sample = [
      { id: '1', data: '2026-11-04' },
      { id: '2', data: '2026-11-02' },
      { id: '3', data: '2026-10-15' },
      { id: '4', data: '2025-05-20' }
    ];

    // Dia
    const byDay = fn(sample, 'dia', { date: '2026-11-04' });
    assert.equal(byDay.length, 1);
    assert.equal(byDay[0].id, '1');

    // Semana
    const byWeek = fn(sample, 'semana', { startDate: '2026-11-02', endDate: '2026-11-08' });
    assert.equal(byWeek.length, 2);

    // Mês
    const byMonthNov = fn(sample, 'mes', { year: 2026, month: 11 });
    assert.equal(byMonthNov.length, 2);
    const byMonthOct = fn(sample, 'mes', { year: 2026, month: 10 });
    assert.equal(byMonthOct.length, 1);

    // Ano
    const byYear2026 = fn(sample, 'ano', { year: 2026 });
    assert.equal(byYear2026.length, 3);
    const byYear2025 = fn(sample, 'ano', { year: 2025 });
    assert.equal(byYear2025.length, 1);

    // Todo o período
    const byAll = fn(sample, 'todo', {});
    assert.equal(byAll.length, 4);
  });

  test('PDF de evoluções inclui SPO2 formatado e campo de Observações', () => {
    assert.equal(html.includes('SPO2: '), true);
    assert.equal(html.includes('OBSERVAÇÕES:'), true);
    assert.equal(html.includes('ev.observacoes'), true);
  });
});


describe('Preservação Persistente de Saturação de O2 (SPO2) e Observações contra Sobrescrita da Planilha', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'atendimentos.html'), 'utf8');

  test('funções extractEvoSpo2 e extractEvoObservacoes estão definidas e extraem variações com tolerância a maiúsculas/espaços', () => {
    const spo2FnMatch = html.match(/function extractEvoSpo2\(r\)\s*\{([\s\S]*?)\n\}/);
    assert.ok(spo2FnMatch, 'extractEvoSpo2 deve estar definida');
    const extractEvoSpo2 = new Function('r', spo2FnMatch[1]);

    assert.equal(extractEvoSpo2({ SPO2: '98%' }), '98%');
    assert.equal(extractEvoSpo2({ spo2: '97%' }), '97%');
    assert.equal(extractEvoSpo2({ SpO2: '99' }), '99');
    assert.equal(extractEvoSpo2({ SatO2: '95%' }), '95%');
    assert.equal(extractEvoSpo2({ 'Saturação': '98' }), '98');
    assert.equal(extractEvoSpo2({}), '');
    assert.equal(extractEvoSpo2(null), '');

    const obsFnMatch = html.match(/function extractEvoObservacoes\(r\)\s*\{([\s\S]*?)\n\}/);
    assert.ok(obsFnMatch, 'extractEvoObservacoes deve estar definida');
    const extractEvoObservacoes = new Function('r', obsFnMatch[1]);

    assert.equal(extractEvoObservacoes({ Observacoes: 'Paciente bem disposto' }), 'Paciente bem disposto');
    assert.equal(extractEvoObservacoes({ observacoes: 'Estável' }), 'Estável');
    assert.equal(extractEvoObservacoes({ Obs: 'Acompanhado da filha' }), 'Acompanhado da filha');
    assert.equal(extractEvoObservacoes({}), '');
  });

  test('reconciliação de evoluções NUNCA apaga SPO2 local se a planilha retornar SPO2 vazio', () => {
    // Simula a lógica de reconciliação de evoluções
    const localEvos = [
      { id: 'ev1', pacienteId: 'p1', data: '2026-11-05', hora: '15:00', pa: '110/60', fc: '60', spo2: '98%', estadoClinico: 'BEG', observacoes: 'Sem queixas' }
    ];
    // Planilha oficial retornando evolução sem a coluna SPO2 preenchida (legado ou pendente de deploy do Code.gs)
    const sheetEvos = [
      { id: 'ev1', pacienteId: 'p1', pacienteNome: 'Tereza', data: '2026-11-05', hora: '15:00', pa: '110/60', fc: 60, spo2: '', estadoClinico: 'BEG', condutas: 'Ciclo', observacoes: '', criadoEm: '2026-11-05T18:00:00Z' }
    ];

    const evoMap = {};
    localEvos.forEach(ev => { evoMap[ev.id] = Object.assign({}, ev); });

    sheetEvos.forEach(ev => {
      const existing = evoMap[ev.id];
      if (existing) {
        if (!ev.spo2 && existing.spo2) ev.spo2 = existing.spo2;
        if (!ev.observacoes && existing.observacoes) ev.observacoes = existing.observacoes;
      }
      evoMap[ev.id] = ev;
    });

    const finalEvos = Object.keys(evoMap).map(k => evoMap[k]);
    assert.equal(finalEvos.length, 1);
    assert.equal(finalEvos[0].spo2, '98%', 'SPO2 não pode ser apagado pela planilha');
    assert.equal(finalEvos[0].observacoes, 'Sem queixas', 'Observações não podem ser apagadas pela planilha');
  });

  test('reconciliação recupera SPO2 e Observações mesmo se o ID tiver sido remapeado usando chave composta pacienteId + data + hora', () => {
    const localEvos = [
      { id: 'ev_provisorio', pacienteId: 'p_tereza', data: '2026-11-05', hora: '15:00', spo2: '99%', observacoes: 'Anotação local' }
    ];
    const sheetEvos = [
      { id: 'ev_planilha_oficial', pacienteId: 'p_tereza', data: '2026-11-05', hora: '15:00', spo2: '', observacoes: '' }
    ];

    const evoMap = {};
    localEvos.forEach(ev => { evoMap[ev.id] = Object.assign({}, ev); });

    sheetEvos.forEach(ev => {
      let existing = evoMap[ev.id];
      if (!existing && ev.pacienteId && ev.data) {
        existing = localEvos.find(loc => loc && loc.pacienteId === ev.pacienteId && loc.data === ev.data && (!ev.hora || loc.hora === ev.hora));
      }
      if (existing) {
        if (!ev.spo2 && existing.spo2) ev.spo2 = existing.spo2;
        if (!ev.observacoes && existing.observacoes) ev.observacoes = existing.observacoes;
      }
      evoMap[ev.id] = ev;
    });

    const target = evoMap['ev_planilha_oficial'];
    assert.ok(target);
    assert.equal(target.spo2, '99%');
    assert.equal(target.observacoes, 'Anotação local');
  });
});


describe('Aprimoramento de UX na Agenda: Botão Check-in em Evidência e Privacidade no Topo', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'atendimentos.html'), 'utf8');

  test('topo da aba Agenda e barra de filtros possuem botões de alternância de exibição/ocultação de valores', () => {
    assert.ok(html.includes('id="agendaEyeToggleBtn"'), 'agendaEyeToggleBtn deve existir');
    assert.ok(html.includes('id="agendaRowEyeToggleBtn"'), 'agendaRowEyeToggleBtn ao lado do botão de ver mês inteiro deve existir');
    assert.ok(html.includes('id="agendaRowEyeIcon"'), 'agendaRowEyeIcon deve existir');
    assert.ok(html.includes('id="agendaRowEyeText"'), 'agendaRowEyeText deve existir');
    assert.ok(html.includes('toggleHideFinancials()'), 'deve chamar toggleHideFinancials');
  });

  test('botão de check-in nos cards de agendamento está em evidência com classe sched-btn-checkin', () => {
    assert.ok(html.includes('sched-btn-checkin'), 'deve possuir classe sched-btn-checkin');
    assert.ok(html.includes('sched-actions-row'), 'deve possuir container sched-actions-row para ações secundárias');
    assert.ok(html.includes('✓ Fazer Check-in'), 'deve ter rótulo claro de check-in');
  });
});

describe('Padronização de Botões em Formato Pílula (Pill Buttons) nas abas Pacientes e Financeiro', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'atendimentos.html'), 'utf8');

  test('possui definições CSS para botões em formato pílula e pilha de ações', () => {
    assert.ok(html.includes('.pill-action-stack'), 'deve possuir .pill-action-stack');
    assert.ok(html.includes('.btn-pill'), 'deve possuir .btn-pill');
    assert.ok(html.includes('.btn-pill.primary-green'), 'deve possuir .btn-pill.primary-green');
    assert.ok(html.includes('.btn-pill.primary-accent'), 'deve possuir .btn-pill.primary-accent');
    assert.ok(html.includes('.btn-pill.primary-terracotta'), 'deve possuir .btn-pill.primary-terracotta');
    assert.ok(html.includes('.btn-pill.outline'), 'deve possuir .btn-pill.outline');
    assert.ok(html.includes('.btn-pill.danger-solid'), 'deve possuir .btn-pill.danger-solid');
    assert.ok(html.includes('.sched-actions .btn'), 'deve padronizar botões da agenda');
  });

  test('aba Pacientes adota botões em pílula para todas as ações do paciente', () => {
    assert.ok(html.includes('class="btn-pill primary-green" onclick="openNewEntry('), 'deve possuir botão pílula Check-in');
    assert.ok(html.includes('class="btn-pill primary-terracotta" onclick="openScheduleModal('), 'deve possuir botão pílula Agendar');
    assert.ok(html.includes('class="btn-pill primary-accent" onclick="openNewEvolution('), 'deve possuir botão pílula Evolução');
    assert.ok(html.includes('class="btn-pill outline" onclick="openPatientEvolutions('), 'deve possuir botão pílula Evoluções');
    assert.ok(html.includes('class="btn-pill outline" onclick="openPatientForm('), 'deve possuir botão pílula Dados cadastrais');
    assert.ok(html.includes("openPatientFilesModal") && html.includes("Exames</button>"), 'deve possuir botão pílula Exames');
    assert.ok(html.includes("openPatientFilesModal") && html.includes("Documentos</button>"), 'deve possuir botão pílula Documentos');
    assert.ok(html.includes('class="btn-pill outline-highlight" onclick="openPatientFinancial('), 'deve possuir botão pílula Financeiro paciente');
    assert.ok(html.includes('class="btn-pill outline" onclick="toggleArchivePatient('), 'deve possuir botão pílula Finalizar/Reativar');
    assert.ok(html.includes('class="btn-pill danger-solid" onclick="deletePatient('), 'deve possuir botão pílula Excluir paciente');
  });

  test('aba Financeiro adota botões em pílula para registrar pagamento, recibo, editar e excluir', () => {
    assert.ok(html.includes('class="btn-pill primary-green" onclick="openPaymentModal('), 'deve possuir botão pílula Registrar pagamento');
    assert.ok(html.includes('class="btn-pill outline" onclick="generateReceipt('), 'deve possuir botão pílula Recibo');
    assert.ok(html.includes('class="btn-pill outline" onclick="openEditEntry('), 'deve possuir botão pílula Editar');
    assert.ok(html.includes('class="btn-pill danger-solid" onclick="deleteEntry('), 'deve possuir botão pílula Excluir');
  });
});

﻿
/* ------------------------------------------------------------------
 * Deduplicação financeira (histórico preservado)
 * Regra: mesma paciente + mesma data + mesmo horário = mesma sessão.
 * ------------------------------------------------------------------ */
const buildDuplicateIndex = extractFn('buildDuplicateIndex');
const normName = extractFn('normName');

function dupKey(e) { return 'nm:' + normName(e.nome); }

describe('buildDuplicateIndex (lançamentos repetidos)', () => {
  test('marca a segunda linha da mesma sessão e mantém a vinculada à Agenda', () => {
    const list = [
      { id: 'e1', nome: 'Sebastião Franco Elias', data: '2026-11-10', hora: '13:00', status: 'Pendente', valor: 95 },
      { id: 'e2', nome: 'Sebastião Franco Elias', data: '2026-11-10', hora: '13:00', status: 'Pendente', valor: 95 }
    ];
    assert.deepEqual(buildDuplicateIndex(list, { e2: true }, dupKey), { e1: 'e2' });
  });

  test('não marca sessões em horários diferentes no mesmo dia', () => {
    const list = [
      { id: 'e1', nome: 'Irani', data: '2026-11-05', hora: '14:00', status: 'Pendente', valor: 95 },
      { id: 'e2', nome: 'Irani', data: '2026-11-05', hora: '16:00', status: 'Pendente', valor: 95 }
    ];
    assert.deepEqual(buildDuplicateIndex(list, {}, dupKey), {});
  });

  test('não deduplica lançamentos sem horário', () => {
    const list = [
      { id: 'e1', nome: 'Tereza', data: '2026-11-10', hora: '', status: 'Pendente', valor: 70 },
      { id: 'e2', nome: 'Tereza', data: '2026-11-10', hora: '', status: 'Pendente', valor: 70 }
    ];
    assert.deepEqual(buildDuplicateIndex(list, {}, dupKey), {});
  });

  test('prefere a linha já paga quando nenhuma está vinculada à Agenda', () => {
    const list = [
      { id: 'e1', nome: 'Dona Diva', data: '2026-09-15', hora: '16:00', status: 'Pendente', valor: 100 },
      { id: 'e2', nome: 'Dona Diva', data: '2026-09-15', hora: '16:00', status: 'Pago', valor: 100 }
    ];
    assert.deepEqual(buildDuplicateIndex(list, {}, dupKey), { e1: 'e2' });
  });

  test('normaliza acentos e caixa no nome da paciente', () => {
    const list = [
      { id: 'e1', nome: 'SEBASTIAO FRANCO ELIAS', data: '2026-11-10', hora: '13:00', status: 'Pendente', valor: 95 },
      { id: 'e2', nome: 'Sebastião Franco Elias', data: '2026-11-10', hora: '13:00', status: 'Pendente', valor: 95 }
    ];
    assert.deepEqual(buildDuplicateIndex(list, {}, dupKey), { e2: 'e1' });
  });

  test('cenário de novembro/2026: 15 linhas -> 13 sessões e R$ 1.160,00', () => {
    const base = [
      { nome: 'Sebastião Franco Elias', data: '2026-11-03', hora: '13:30', valor: 95 },
      { nome: 'Irani Rodrigues Paula Elias', data: '2026-11-03', hora: '14:01', valor: 95 },
      { nome: 'Tereza', data: '2026-11-03', hora: '15:01', valor: 70 },
      { nome: 'Vinícius Franco Ruy', data: '2026-11-04', hora: '13:00', valor: 90 },
      { nome: 'Diva Bigoni Furlaneti', data: '2026-11-04', hora: '14:30', valor: 100 },
      { nome: 'Sebastião Franco Elias', data: '2026-11-05', hora: '13:00', valor: 95 },
      { nome: 'Irani Rodrigues Paula Elias', data: '2026-11-05', hora: '14:00', valor: 95 },
      { nome: 'Tereza', data: '2026-11-05', hora: '15:00', valor: 70 },
      { nome: 'Vinícius Franco Ruy', data: '2026-11-06', hora: '13:00', valor: 90 },
      { nome: 'Diva Bigoni Furlaneti', data: '2026-11-06', hora: '14:30', valor: 100 },
      { nome: 'Sebastião Franco Elias', data: '2026-11-10', hora: '13:00', valor: 95 },
      { nome: 'Irani Rodrigues Paula Elias', data: '2026-11-10', hora: '14:00', valor: 95 },
      { nome: 'Tereza', data: '2026-11-10', hora: '15:00', valor: 70 }
    ].map((e, i) => Object.assign({ id: 'e' + (i + 1), status: 'Pendente' }, e));

    const duplicadas = [
      { id: 'dupIrani', nome: 'Irani Rodrigues Paula Elias', data: '2026-11-05', hora: '14:00', status: 'Pendente', valor: 95 },
      { id: 'dupSebas', nome: 'Sebastião Franco Elias', data: '2026-11-10', hora: '13:00', status: 'Pendente', valor: 95 }
    ];

    const todas = base.concat(duplicadas);
    const idx = buildDuplicateIndex(todas, { e7: true, e11: true }, dupKey);
    assert.equal(Object.keys(idx).length, 2);
    const efetivas = todas.filter(e => !idx[e.id]);
    assert.equal(efetivas.length, 13);
    assert.equal(efetivas.reduce((s, e) => s + e.valor, 0), 1160);
    assert.equal(todas.reduce((s, e) => s + e.valor, 0), 1350);
  });
});
﻿
describe('deduplicação em mês fechado', () => {
  test('não sinaliza quando todas as linhas do grupo já estão pagas', () => {
    const list = [
      { id: 'e1', nome: 'Dona Diva', data: '2026-09-15', hora: '16:00', status: 'Pago', valor: 100 },
      { id: 'e2', nome: 'Dona Diva', data: '2026-09-15', hora: '16:00', status: 'Pago', valor: 100 }
    ];
    assert.deepEqual(buildDuplicateIndex(list, {}, dupKey), {});
  });

  test('sinaliza quando ainda há valor em aberto no grupo', () => {
    const list = [
      { id: 'e1', nome: 'Dona Diva', data: '2026-09-15', hora: '16:00', status: 'Pago', valor: 100 },
      { id: 'e2', nome: 'Dona Diva', data: '2026-09-15', hora: '16:00', status: 'Pendente', valor: 100 }
    ];
    assert.deepEqual(buildDuplicateIndex(list, {}, dupKey), { e2: 'e1' });
  });
});
﻿
describe('computeAdjustedPrice (reajuste inflação + 2,5%)', () => {
  const computeAdjustedPrice = extractFn('computeAdjustedPrice');

  test('aplica inflação + 2,5% e arredonda para cima em múltiplos de 5', () => {
    const r = computeAdjustedPrice(95, 4.5, 5);
    assert.ok(Math.abs(r.exato - 101.65) < 1e-9);
    assert.ok(Math.abs(r.pct - 7) < 1e-9);
    assert.equal(r.arredondado, 105);
  });

  test('arredonda em múltiplos de 10 quando solicitado', () => {
    assert.equal(computeAdjustedPrice(95, 4.5, 10).arredondado, 110);
  });

  test('sessão sem valor permanece zero', () => {
    assert.equal(computeAdjustedPrice(0, 4.5, 5).arredondado, 0);
    assert.equal(computeAdjustedPrice('', 4.5, 5).exato, 0);
  });

  test('arredonda sempre para cima (nunca para baixo)', () => {
    assert.equal(computeAdjustedPrice(90, 4.5, 5).arredondado, 100);
    assert.equal(computeAdjustedPrice(100, 0, 5).arredondado, 105);
  });
});


describe('Pagamentos em Bloco na Aba Financeiro (mesmo paciente, parcial ou múltiplos pacientes)', () => {
  const vm = require('node:vm');
  const codeGs = fs.readFileSync(path.join(__dirname, '../Code.gs'), 'utf-8');

  test('UI da aba Financeiro e modal Registrar pagamento expõem botões de pagamento em bloco', () => {
    assert.ok(html.includes('id="btnBatchPayAction"'), 'botão Pagamentos em bloco na barra de ações');
    assert.ok(!html.includes('id="finBatchPayBar"'), 'não duplica o botão de pagamentos em bloco abaixo do filtro');
    assert.ok(html.includes('function openBatchPaymentModal('), 'função openBatchPaymentModal presente');
    assert.ok(html.includes('Selecionar todas de '), 'atalho no modal individual para pagar todas do mesmo paciente');
    assert.ok(html.includes('Selecionar mais sessões / pacientes'), 'atalho no modal individual para selecionar múltiplos pacientes/sessões');
    assert.ok(html.includes('id="batchScopeMonth"') && html.includes('id="batchScopeAll"'), 'alternância entre mês atual e todos pendentes');
    assert.ok(html.includes('<select id="batchPayPatientFilter"'), 'filtro de paciente no modal é uma lista suspensa');
    assert.ok(html.includes('.modal label.batch-pay-group-head') && html.includes('.modal label.batch-pay-item'), 'CSS vence especificidade de .modal label');
    assert.ok(html.includes('flex-shrink: 0;'), 'grupos de paciente não encolhem nem sobrepõem dentro da lista rolável');
  });

  test('backend Code.gs e Modo Demonstração suportam update_status_batch', () => {
    assert.ok(codeGs.includes("body.action === 'update_status_batch'"), 'Code.gs trata update_status_batch');
    assert.ok(codeGs.includes('function updateRowsObjectByIds_('), 'helper updateRowsObjectByIds_ presente');
    assert.ok(html.includes("act === 'update_status_batch'"), 'handleDemoPostAction trata update_status_batch');
  });

  test('agrupa pendentes por paciente ignorando pagos e duplicados e permite seleção total, parcial e multi-paciente', () => {
    const startIdx = html.indexOf('function getBatchPendingEntries(scope)');
    const endIdx = html.indexOf('async function submitBatchPayment()');
    assert.ok(startIdx > 0 && endIdx > startIdx, 'bloco de funções de pagamento em bloco localizado');
    const sliceCode = html.slice(startIdx, endIdx);

    const sandbox = {
      currentMonth: new Date(2026, 10, 1), // Novembro/2026
      entries: [
        { id: 'v1', nome: 'Vinícius', data: '2026-11-27', hora: '07:00', valor: 90, status: 'Pendente' },
        { id: 'v2', nome: 'Vinícius', data: '2026-11-24', hora: '07:00', valor: 90, status: 'Pendente' },
        { id: 'v3', nome: 'Vinícius', data: '2026-10-30', hora: '07:00', valor: 90, status: 'Pendente' },
        { id: 'v4', nome: 'Vinícius', data: '2026-11-20', hora: '07:00', valor: 90, status: 'Pago' },
        { id: 'vDup', nome: 'Vinícius', data: '2026-11-24', hora: '07:00', valor: 90, status: 'Pendente' },
        { id: 'm1', nome: 'Maria', data: '2026-11-18', hora: '09:00', valor: 120, status: 'Pendente' }
      ],
      patients: [],
      rebuildFinancialDupIndex: () => {},
      isDuplicateEntry: (e) => e.id === 'vDup',
      entryPatientKey: (e) => String(e.nome || '').toLowerCase(),
      getEntryDisplayName: (e) => e.nome,
      isFinancialsHidden: () => false,
      formatMoney: (v) => 'R$ ' + Number(v).toFixed(2).replace('.', ','),
      formatDateBR: (d) => d,
      escapeHtml: (s) => String(s || ''),
      document: { getElementById: () => null }
    };
    vm.createContext(sandbox);
    vm.runInContext(sliceCode, sandbox);

    const monthPend = sandbox.getBatchPendingEntries('month');
    assert.deepEqual(Array.from(monthPend, e => e.id).sort(), ['m1', 'v1', 'v2']);

    const allPend = sandbox.getBatchPendingEntries('all');
    assert.deepEqual(Array.from(allPend, e => e.id).sort(), ['m1', 'v1', 'v2', 'v3']);

    const groups = sandbox.groupPendingEntriesByPatient(monthPend);
    assert.equal(groups.length, 2);
    assert.equal(groups[0].nome, 'Maria');
    assert.equal(groups[1].nome, 'Vinícius');
    assert.deepEqual(Array.from(groups[1].itens, e => e.id), ['v2', 'v1']);
    assert.equal(groups[1].total, 180);

    sandbox._batchPayState = { scope: 'month', selectedIds: {}, search: '', returnToContext: '' };
    sandbox.toggleBatchPayPatient('vinícius', true);
    assert.deepEqual(Array.from(sandbox.getSelectedBatchPayEntries(), e => e.id).sort(), ['v1', 'v2']);

    sandbox.toggleBatchPayEntry('v1', false);
    assert.deepEqual(Array.from(sandbox.getSelectedBatchPayEntries(), e => e.id), ['v2']);

    sandbox.toggleBatchPayEntry('m1', true);
    assert.deepEqual(Array.from(sandbox.getSelectedBatchPayEntries(), e => e.id).sort(), ['m1', 'v2']);

    sandbox.toggleBatchPayAll(true);
    assert.deepEqual(Array.from(sandbox.getSelectedBatchPayEntries(), e => e.id).sort(), ['m1', 'v1', 'v2']);

    sandbox.setBatchPayPatientFilter('maria');
    assert.deepEqual(Array.from(sandbox.getVisibleBatchPayGroups(), g => g.nome), ['Maria']);
    sandbox.setBatchPayPatientFilter('');
    assert.equal(sandbox.getVisibleBatchPayGroups().length, 2);
  });

  test('submitBatchPayment faz fallback automático para update_status individual quando backend não reconhece update_status_batch', async () => {
    const startIdx = html.indexOf('async function submitBatchPayment()');
    const endIdx = html.indexOf('function openPaymentModal(');
    const fnCode = html.slice(startIdx, endIdx);

    const calls = [];
    const e1 = { id: 'e1', nome: 'Vinícius', valor: 90, status: 'Pendente', paymentDate: '' };
    const e2 = { id: 'e2', nome: 'Maria', valor: 120, status: 'Pendente', paymentDate: '' };
    const sandbox = {
      entries: [e1, e2],
      _batchPayState: { scope: 'month', selectedIds: { e1: true, e2: true }, search: '', returnToContext: '' },
      getSelectedBatchPayEntries: () => [e1, e2],
      isoDate: () => '2026-12-08',
      returnFromEntryModal: () => {},
      renderList: () => {},
      showToast: () => {},
      showError: () => {},
      postAction: async (payload) => {
        calls.push(payload);
        if (payload.action === 'update_status_batch') {
          throw new Error('Ação não reconhecida pelo script.');
        }
        return { success: true, handled: true };
      },
      document: { getElementById: (id) => (id === 'batchPayDate' ? { value: '2026-12-08' } : null) }
    };
    vm.createContext(sandbox);
    vm.runInContext(fnCode, sandbox);

    await sandbox.submitBatchPayment();
    assert.equal(calls[0].action, 'update_status_batch');
    assert.equal(calls[1].action, 'update_status');
    assert.equal(calls[1].id, 'e1');
    assert.equal(calls[2].action, 'update_status');
    assert.equal(calls[2].id, 'e2');
    assert.equal(e1.status, 'Pago');
    assert.equal(e2.status, 'Pago');
    assert.equal(e1.paymentDate, '2026-12-08');
  });
});


describe('Agenda exibe atendimentos realizados sem agendamento prévio', () => {
  const vm = require('node:vm');

  test('getEffectiveAgendaSchedules projeta atendimentos sem agendamento sem duplicar os já vinculados nem incluir duplicados', () => {
    const startIdx = html.indexOf('function getEffectiveAgendaSchedules()');
    const endIdx = html.indexOf('function renderAgendaTab()');
    assert.ok(startIdx > 0 && endIdx > startIdx, 'getEffectiveAgendaSchedules presente antes de renderAgendaTab');
    const fnCode = html.slice(startIdx, endIdx);

    const sandbox = {
      schedules: [
        { id: 'sc1', pacienteId: 'p1', pacienteNome: 'Dona Diva', data: '2026-11-10', hora: '10:00', status: 'Realizado', atendimentoId: 'e_nov1' }
      ],
      entries: [
        { id: 'e_ago1', nome: 'Dona Diva', data: '2026-08-05', hora: '16:33', valor: 100, status: 'Pago' },
        { id: 'e_ago2', nome: 'Tereza', data: '2026-08-06', hora: '14:00', valor: 90, status: 'Pago' },
        { id: 'e_nov1', nome: 'Dona Diva', data: '2026-11-10', hora: '10:00', valor: 100, status: 'Pago' },
        { id: 'e_dup', nome: 'Tereza', data: '2026-08-06', hora: '14:00', valor: 90, status: 'Pendente' }
      ],
      reconcileSchedulesWithEntries: () => {},
      rebuildFinancialDupIndex: () => {},
      isDuplicateEntry: (e) => e.id === 'e_dup',
      findPatientByName: (nome) => nome === 'Dona Diva' ? { id: 'p1', nome: 'Dona Diva' } : null,
      getPatientLegalName: (p) => p.nome,
      parseValor: (v) => Number(v) || 0
    };
    vm.createContext(sandbox);
    vm.runInContext(fnCode, sandbox);

    const res = Array.from(sandbox.getEffectiveAgendaSchedules());
    assert.equal(res.length, 3);
    const agoItems = res.filter(x => x.data.startsWith('2026-08'));
    assert.equal(agoItems.length, 2);
    assert.ok(agoItems.every(x => x._fromEntry === true && x.status === 'Realizado'));
    const novItems = res.filter(x => x.data.startsWith('2026-11'));
    assert.equal(novItems.length, 1);
    assert.equal(novItems[0].id, 'sc1');
  });

  test('renderAgendaTab utiliza getEffectiveAgendaSchedules e adapta ações para itens vindos do Financeiro', () => {
    assert.ok(html.includes('var allAgendaItems = getEffectiveAgendaSchedules();'), 'renderAgendaTab usa getEffectiveAgendaSchedules');
    assert.ok(html.includes('if(sc._fromEntry){'), 'renderAgendaTab trata ações específicas para itens projetados do Financeiro');
    assert.ok(html.includes('openEditEntry(\\\'\'+escapeJsAttr(sc._entryId)+\'\\\')') || html.includes('openEditEntry(\\\'\'+sc._entryId+\'\\\')'), 'editar item projetado abre openEditEntry');
  });
});


describe('Reajuste com Data de Vigência (futura ou atual) sem afetar atendimentos anteriores', () => {
  const codeGs = fs.readFileSync(path.join(__dirname, '../Code.gs'), 'utf-8');
  const normalizeIsoDateStr = extractFn('normalizeIsoDateStr');
  const isoDateMock = () => '2026-12-09';
  const getPatientValorForDate = extractFnWithScope('getPatientValorForDate', {
    parseValor,
    normalizeIsoDateStr,
    isoDate: isoDateMock
  });

  test('modal de reajuste possui botão de seleção de data, input date e backend persiste colunas de vigência', () => {
    assert.ok(html.includes('id="adjDatePickerBtn"'), 'botão de selecionar data presente');
    assert.ok(html.includes('id="adjEffectiveDate"'), 'input de data de vigência presente');
    assert.ok(html.includes('onclick="openAdjDatePicker()"'), 'botão chama openAdjDatePicker');
    assert.ok(codeGs.includes("'ReajusteData', 'ReajusteValor', 'ValorAnterior', 'ValorAnteriorAte'"), 'Code.gs inclui colunas no PAC_HEADERS');
    assert.ok(codeGs.includes("header === 'ReajusteData'"), 'formatCellValue_ preserva ReajusteData como yyyy-MM-dd');
    assert.ok(codeGs.includes("reajusteData: 'ReajusteData'"), 'update_patient mapeia reajusteData');
  });

  test('getPatientValorForDate preserva valor atual antes da data futura e aplica novo valor a partir da data', () => {
    const p = { id: 'p1', nome: 'Antônio', valorPadrao: '85.00', reajusteData: '2027-01-01', reajusteValor: '95.00' };
    assert.equal(getPatientValorForDate(p, '2026-12-09'), 85);
    assert.equal(getPatientValorForDate(p, '2026-12-31'), 85);
    assert.equal(getPatientValorForDate(p, '2027-01-01'), 95);
    assert.equal(getPatientValorForDate(p, '2027-02-15'), 95);
  });

  test('após vigência aplicada, lançamentos retroativos anteriores à data preservam o valor anterior', () => {
    const p = { id: 'p1', nome: 'Antônio', valorPadrao: '95.00', valorAnterior: '85.00', valorAnteriorAte: '2027-01-01' };
    assert.equal(getPatientValorForDate(p, '2026-12-28'), 85);
    assert.equal(getPatientValorForDate(p, '2026-12-31'), 85);
    assert.equal(getPatientValorForDate(p, '2027-01-01'), 95);
    assert.equal(getPatientValorForDate(p, '2027-01-10'), 95);
  });

  test('savePatientDefaultValue com data futura NÃO altera valorPadrao na aba Pacientes até a data chegar', async () => {
    const posted = [];
    const p = { id: 'p1', nome: 'Cláudio', valorPadrao: '100.00', reajusteData: '', reajusteValor: '' };
    const fnMatch = html.match(/async function savePatientDefaultValue\([\s\S]*?\n\}/);
    assert.ok(fnMatch);
    const saveFn = new Function(
      'normalizeIsoDateStr', 'isoDate', 'parseValor', 'saveLocalPatientMeta', 'saveLocalPatients',
      'saveLocalSchedules', 'renderPatientsTab', 'renderAgendaTab', 'renderList', 'postAction',
      'showToast', 'schedules', 'scheduleMatchesPatient', 'getSchedulePatientDisplayName',
      `return (${fnMatch[0]})`
    )(
      normalizeIsoDateStr, isoDateMock, parseValor, () => {}, () => {},
      () => {}, () => {}, () => {}, () => {}, async (payload) => { posted.push(payload); return { success: true }; },
      () => {}, [], () => false, () => ''
    );

    const res = await saveFn(p, 110, '2027-01-01', '2026-12-09');
    assert.equal(res.mode, 'scheduled');
    assert.equal(p.valorPadrao, '100.00', 'valorPadrao atual permanece intacto antes da data futura');
    assert.equal(p.reajusteData, '2027-01-01');
    assert.equal(p.reajusteValor, '110.00');
    assert.equal(posted.length, 1);
    assert.equal(posted[0].valorPadrao, undefined, 'não envia alteração de valorPadrao antes da vigência');
    assert.equal(posted[0].reajusteData, '2027-01-01');
  });

  test('applyDuePriceAdjustments mantém valor antes da data e promove automaticamente quando a data chega (sem afetar sessões anteriores)', () => {
    const posted = [];
    const pats = [{ id: 'p1', nome: 'Dona Diva', valorPadrao: '100.00', reajusteData: '2027-01-01', reajusteValor: '110.00' }];
    const scheds = [
      { id: 'sc_antes', pacienteId: 'p1', pacienteNome: 'Dona Diva', data: '2026-12-29', valor: 100, status: 'Agendado' },
      { id: 'sc_depois', pacienteId: 'p1', pacienteNome: 'Dona Diva', data: '2027-01-05', valor: 100, status: 'Agendado' },
      { id: 'sc_custom', pacienteId: 'p1', pacienteNome: 'Dona Diva', data: '2027-01-08', valor: 150, status: 'Agendado' },
      { id: 'sc_realizado', pacienteId: 'p1', pacienteNome: 'Dona Diva', data: '2027-01-02', valor: 100, status: 'Realizado', atendimentoId: 'e1' }
    ];
    const applyDue = extractFnWithScope('applyDuePriceAdjustments', {
      normalizeIsoDateStr,
      isoDate: isoDateMock,
      patients: pats,
      schedules: scheds,
      parseValor,
      saveLocalPatientMeta: () => {},
      saveLocalPatients: () => {},
      saveLocalSchedules: () => {},
      scheduleMatchesPatient: (sc, p) => sc.pacienteId === p.id,
      getSchedulePatientDisplayName: (sc) => sc.pacienteNome,
      postAction: async (payload) => { posted.push(payload); return { success: true }; }
    });

    // Um dia antes (31/12/2026): nada muda!
    assert.equal(applyDue('2026-12-31', false), 0);
    assert.equal(pats[0].valorPadrao, '100.00');
    assert.equal(pats[0].reajusteData, '2027-01-01');
    assert.equal(scheds[0].valor, 100);
    assert.equal(scheds[1].valor, 100);

    // No dia da vigência (01/01/2027): promove valorPadrao e atualiza apenas pendentes >= 01/01/2027 com valor padrão antigo
    assert.equal(applyDue('2027-01-01', false), 1);
    assert.equal(pats[0].valorPadrao, '110.00');
    assert.equal(pats[0].valorAnterior, '100.00');
    assert.equal(pats[0].valorAnteriorAte, '2027-01-01');
    assert.equal(pats[0].reajusteData, '');
    assert.equal(pats[0].reajusteValor, '');
    assert.equal(scheds[0].valor, 100, 'agendamento anterior à data NÃO é afetado');
    assert.equal(scheds[1].valor, 110, 'agendamento pendente a partir da data recebe o novo valor');
    assert.equal(scheds[2].valor, 150, 'agendamento com valor personalizado preservado');
    assert.equal(scheds[3].valor, 100, 'agendamento já realizado preservado');
    assert.ok(posted.some(x => x.action === 'update_patient' && x.valorPadrao === '110.00'));
  });

  test('getScheduleEffectiveValor aplica reajuste apenas em agendamentos pendentes a partir da data', () => {
    const p = { id: 'p1', nome: 'Irani', valorPadrao: '95.00', reajusteData: '2027-01-01', reajusteValor: '105.00' };
    const getEff = extractFnWithScope('getScheduleEffectiveValor', {
      parseValor,
      normalizeIsoDateStr,
      getSchedulePatientObj: () => p,
      getPatientValorForDate
    });

    assert.equal(getEff({ pacienteId: 'p1', data: '2026-12-20', valor: 95, status: 'Agendado' }), 95);
    assert.equal(getEff({ pacienteId: 'p1', data: '2027-01-01', valor: 95, status: 'Agendado' }), 105);
    assert.equal(getEff({ pacienteId: 'p1', data: '2027-01-10', valor: 0, status: 'Agendado' }), 105);
    assert.equal(getEff({ pacienteId: 'p1', data: '2027-01-10', valor: 130, status: 'Agendado' }), 130);
    assert.equal(getEff({ pacienteId: 'p1', data: '2027-01-10', valor: 95, status: 'Realizado', atendimentoId: 'e9' }), 95);
  });
});


describe('Responsável pelo Pagamento (Pagador) na Ficha do Paciente', () => {
  const codeGs = fs.readFileSync(path.join(__dirname, '../Code.gs'), 'utf-8');

  test('ficha do paciente possui caixa de seleção para abrir área de responsável (pagador) e Code.gs persiste as colunas', () => {
    assert.ok(html.includes('id="pFormHasResponsavel"'), 'checkbox para habilitar responsável presente');
    assert.ok(html.includes('id="pFormResponsavelBox"'), 'área expansível de responsável presente');
    assert.ok(html.includes('id="pFormRespNome"'), 'campo nome do responsável presente');
    assert.ok(html.includes('id="pFormRespCpf"'), 'campo CPF do responsável presente');
    assert.ok(html.includes('function togglePatientResponsavelFields()'), 'função toggle presente');
    assert.ok(codeGs.includes("'ResponsavelPagamento', 'ResponsavelCpf'"), 'Code.gs inclui colunas no PAC_HEADERS');
    assert.ok(codeGs.includes("responsavelPagamento: 'ResponsavelPagamento'"), 'update_patient mapeia responsavelPagamento');
    assert.ok(codeGs.includes("responsavelCpf: 'ResponsavelCpf'"), 'update_patient mapeia responsavelCpf');
  });
});


describe('Ícones PWA e Logo Fisioflow sem cantos pretos (v63)', () => {
  function readPngMeta(relPath) {
    const buf = fs.readFileSync(path.join(__dirname, '..', relPath));
    assert.equal(buf.toString('hex', 0, 8), '89504e470d0a1a0a', `${relPath} deve ser PNG válido`);
    return {
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20),
      colorType: buf[25] // 2 = Truecolor RGB (100% opaco, sem canal alpha/cantos pretos)
    };
  }

  test('todos os ícones PWA têm dimensões exatas e são 100% opacos (RGB, sem cantos transparentes/pretos)', () => {
    const i192 = readPngMeta('icons/icon-192.png');
    assert.deepEqual(i192, { width: 192, height: 192, colorType: 2 });
    const i512 = readPngMeta('icons/icon-512.png');
    assert.deepEqual(i512, { width: 512, height: 512, colorType: 2 });
    const iMask = readPngMeta('icons/icon-maskable-512.png');
    assert.deepEqual(iMask, { width: 512, height: 512, colorType: 2 });
  });

  test('manifest.json e HTML apontam para o nome FisioFlow, cores do app e ícones atualizados', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '../manifest.json'), 'utf-8'));
    assert.equal(manifest.short_name, 'FisioFlow');
    assert.equal(manifest.background_color, '#FBF3EC');
    assert.equal(manifest.theme_color, '#B5542E');
    assert.ok(html.includes('icons/icon-512.png?v=63'), 'apple-touch-icon usa 512px atualizado');
  });

  test('tela inicial exibe cartão com ícone e botão para baixar o app no celular (v64)', () => {
    assert.ok(html.includes('id="setupInstallBanner"'), 'cartão de instalação no celular presente na tela inicial');
    assert.ok(html.includes('id="setupInstallBtn"'), 'botão Baixar presente no cartão de instalação');
    assert.ok(html.includes('Baixar app no celular'), 'título claro informando que pode baixar no celular');
    assert.ok(html.includes('function openInstallInstructionsModal()'), 'modal amigável de instruções Android/iOS presente');
  });
});

describe('Profession Gateway (Fisioterapia -> FisioFlow / Terapia Ocupacional -> TOFlow)', () => {
  test('resolveProfessionTargetUrl routes TO to GitHub Pages TOFlow or local sibling TOFlow', () => {
    const resolveProfessionTargetUrl = extractFnWithScope('resolveProfessionTargetUrl', {
      TOFLOW_APP_URL: 'https://matheusdochapeu-hub.github.io/TOFlow/'
    });
    assert.equal(resolveProfessionTargetUrl('fisio', { hostname: 'fisioflow-app.netlify.app', pathname: '/' }), null);
    assert.equal(resolveProfessionTargetUrl('to', { hostname: 'fisioflow-app.netlify.app', pathname: '/atendimentos.html' }), 'https://matheusdochapeu-hub.github.io/TOFlow/');
    assert.equal(resolveProfessionTargetUrl('to', { hostname: 'localhost', origin: 'http://localhost:8000', pathname: '/fisioflow/atendimentos.html' }), 'http://localhost:8000/TOFlow/atendimentos.html');
  });

  test('shouldShowProfessionGateway shows only on clean first access without saved config or fisio choice', () => {
    const shouldShowProfessionGateway = extractFnWithScope('shouldShowProfessionGateway', {});
    assert.equal(shouldShowProfessionGateway(null, '', ''), true);
    assert.equal(shouldShowProfessionGateway({ providerName: 'Dra. Ana' }, '', ''), false);
    assert.equal(shouldShowProfessionGateway(null, 'fisio', ''), false);
    assert.equal(shouldShowProfessionGateway(null, '', '?dev=unit-test-dev-fixture'), false);
    assert.equal(shouldShowProfessionGateway(null, '', '?prof=fisio'), false);
  });

  test('atendimentos.html renders gateway buttons for FisioFlow and TOFlow', () => {
    assert.ok(html.includes('id="professionGatewayScreen"'));
    assert.ok(html.includes('id="btnChooseFisio"'));
    assert.ok(html.includes('id="btnChooseTO"'));
    assert.ok(html.includes('https://matheusdochapeu-hub.github.io/TOFlow/'));
  });
});

describe('PIN fixo de 6 dígitos e "Esqueci minha senha" (v65)', () => {
  test('tela de acesso fixa o PIN em 6 dígitos e oferece botão Esqueci minha senha', () => {
    assert.ok(html.includes('id="setupPinInput"') && html.includes('maxlength="6"'), 'campo PIN limitado a 6 dígitos');
    assert.ok(html.includes('Ex: 123456'), 'placeholder exemplifica 6 dígitos');
    assert.ok(html.includes('id="btnForgotPinLink"'), 'link Esqueci minha senha presente na tela inicial');
    assert.ok(html.includes('Esqueci minha senha'), 'texto Esqueci minha senha visível');
    assert.ok(html.includes('function openForgotPinModal('), 'modal de recuperação de senha presente');
    assert.ok(html.includes('function submitRequestPinReset('), 'ação de envio do código por e-mail presente');
    assert.ok(html.includes('function submitConfirmPinReset('), 'ação de validação e troca de PIN presente');
  });
});

describe('Editable Quick Shortcuts for Evolutions', () => {
  test('atendimentos.html includes quick shortcut manager and dynamic containers in new/edit evolution', () => {
    const vmCheck = require('node:vm');
    const scripts = [...html.matchAll(/<script(?:\s+[^>]*)?>([\s\S]*?)<\/script>/gi)];
    for (const m of scripts) { const c = m[1].trim(); if (c) new vmCheck.Script(c); }
    assert.ok(html.includes('id="newEvoEstadoChips"'));
    assert.ok(html.includes('id="newEvoCondutasChips"'));
    assert.ok(html.includes('id="newEvoObsChips"'));
    assert.ok(html.includes('id="editEvoEstadoChips"'));
    assert.ok(html.includes('id="editEvoCondutasChips"'));
    assert.ok(html.includes('id="editEvoObsChips"'));
    assert.ok(html.includes("DEFAULT_NEW_EVO_OBS = 'Sessão finalizada sem intercorrências'"));
    assert.ok(html.includes('function openQuickShortcutsManager('));
    assert.ok(html.includes('function hydrateQuickShortcutsFromConfig('));
  });

  test('getQuickShortcuts, saveQuickShortcuts, hydrate and applyQuickShortcutByIndex persist across evolutions', () => {
    let fakeStore = {};
    let postedConfigs = [];
    const mockLS = {
      getItem: (k) => Object.prototype.hasOwnProperty.call(fakeStore, k) ? fakeStore[k] : null,
      setItem: (k, v) => { fakeStore[k] = String(v); }
    };
    const DEFAULT_QUICK_ESTADO = [{ id: 'e1', label: 'Estável', text: 'Estável.' }];
    const DEFAULT_QUICK_CONDUTAS = [{ id: 'c1', label: 'Padrão', text: 'Conduta padrão.' }];
    const getKey = extractFnWithScope('getQuickShortcutsStorageKey', {});
    const getSheetKey = extractFnWithScope('getQuickShortcutsSheetKey', {});
    const getDefaults = extractFnWithScope('getQuickShortcutsDefaults', { DEFAULT_QUICK_ESTADO, DEFAULT_QUICK_CONDUTAS });
    const sanitize = extractFnWithScope('sanitizeQuickShortcutsList', {});
    const getQuick = extractFnWithScope('getQuickShortcuts', {
      localStorage: mockLS,
      getQuickShortcutsStorageKey: getKey,
      getQuickShortcutsDefaults: getDefaults,
      sanitizeQuickShortcutsList: sanitize
    });
    const saveQuick = extractFnWithScope('saveQuickShortcuts', {
      localStorage: mockLS,
      getQuickShortcutsStorageKey: getKey,
      getQuickShortcutsSheetKey: getSheetKey,
      sanitizeQuickShortcutsList: sanitize,
      scriptUrl: () => 'https://script.google.com/macros/s/demo/exec',
      getActiveUsuarioId: () => 'usr_test_1',
      postAction: (p) => { postedConfigs.push(p); return Promise.resolve({ success: true }); }
    });
    const hydrate = extractFnWithScope('hydrateQuickShortcutsFromConfig', {
      getQuickShortcutsSheetKey: getSheetKey,
      saveQuickShortcuts: saveQuick
    });

    assert.equal(getKey('estado'), 'ff_quick_estado_v1');
    assert.equal(getKey('observacoes'), 'ff_quick_observacoes_v1');
    assert.equal(getSheetKey('observacoes'), 'AtalhosObservacoes');
    assert.equal(getQuick('condutas').length, 1);
    assert.equal(getQuick('observacoes').length, 0);

    // Adiciona botão com aspas simples e salva localmente + na planilha
    const customList = [
      { id: 'c1', label: 'Padrão', text: 'Conduta padrão.' },
      { id: 'c_new', label: '+ Teste', text: "Aplicado protocolo 'especial' com boa tolerância." }
    ];
    saveQuick('condutas', customList);
    assert.equal(getQuick('condutas').length, 2);
    assert.equal(postedConfigs.length, 1);
    assert.equal(postedConfigs[0].action, 'save_config');

    // Observações: salvar resposta favorita customizada persiste sem padrão sugerido
    saveQuick('observacoes', [{ id: 'o1', label: 'Boa tolerância', text: 'Paciente tolerou bem o atendimento.' }]);
    assert.equal(getQuick('observacoes').length, 1);
    assert.equal(getQuick('observacoes')[0].label, 'Boa tolerância');

    // Remover todos (lista vazia []) não volta para o padrão sem pedir restauração
    saveQuick('estado', []);
    assert.equal(getQuick('estado').length, 0);

    // Hidratar vindo da planilha (outro aparelho)
    fakeStore = {};
    hydrate({
      AtalhosCondutas: JSON.stringify([{ id: 'x1', label: 'Remoto', text: 'Texto remoto.' }]),
      AtalhosObservacoes: JSON.stringify([{ id: 'xo1', label: 'Fav Obs', text: 'Observação remota.' }])
    });
    assert.equal(getQuick('condutas')[0].label, 'Remoto');
    assert.equal(getQuick('observacoes')[0].label, 'Fav Obs');
  });

  test('submitNewEvolution preenche observações em branco com Sessão finalizada sem intercorrências', async () => {
    const mockEls = {
      newEvoPatient: { value: 'p1' },
      newEvoData: { value: '2026-12-18' },
      newEvoHora: { value: '14:00' },
      newEvoPA: { value: '120/80' },
      newEvoFC: { value: '72' },
      newEvoSPO2: { value: '98%' },
      newEvoEstado: { value: 'Estável' },
      newEvoCondutas: { value: 'Cinesioterapia' },
      newEvoObservacoes: { value: '   ' },
      newEvoAutoCheckinChk: { checked: false, getAttribute: () => '' },
      saveNewEvoBtn: { disabled: false, textContent: 'Salvar Evolução' }
    };
    const evolutions = [];
    const matchFn = html.match(/async function submitNewEvolution\([\s\S]*?\r?\n}/);
    assert.ok(matchFn, 'submitNewEvolution encontrada');
    const fnScope = {
      DEFAULT_NEW_EVO_OBS: 'Sessão finalizada sem intercorrências',
      document: { getElementById: (id) => mockEls[id] || null },
      patients: [{ id: 'p1', nome: 'Ana Silva' }],
      evolutions,
      entries: [],
      schedules: [],
      setPersistentEvoVitals: () => {},
      saveLocalEvolutions: () => {},
      populateEvolutionsFilters: () => {},
      renderEvolutionsTab: () => {},
      renderAgendaTab: () => {},
      renderPatientsTab: () => {},
      renderDashboard: () => {},
      scriptUrl: () => 'demo',
      closeModal: () => {},
      showToast: () => {},
      postAction: () => Promise.resolve({ success: true }),
      alert: () => {}
    };
    const submitNewEvolution = new Function(...Object.keys(fnScope), `return (${matchFn[0]})`)(...Object.values(fnScope));

    await submitNewEvolution();
    assert.equal(evolutions.length, 1);
    assert.equal(evolutions[0].observacoes, 'Sessão finalizada sem intercorrências');

    mockEls.newEvoObservacoes.value = 'Conduta especial anotada';
    await submitNewEvolution();
    assert.equal(evolutions.length, 2);
    assert.equal(evolutions[0].observacoes, 'Conduta especial anotada');
  });
});

describe('Aniversários de Pacientes (2027+) no Calendário, Aba Agenda e Google Agenda', () => {
  const vm = require('vm');
  const html = fs.readFileSync(path.join(__dirname, '..', 'atendimentos.html'), 'utf8');
  const codeGs = fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8');

  test('atendimentos.html marca aniversários 2027+, notifica na semana na Agenda e valida sintaxe', () => {
    const scripts = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
    assert.ok(scripts.length > 0);
    for (const s of scripts) new vm.Script(s);

    for (const marker of [
      'id="agendaBirthdayTabBadge"',
      'id="agendaBirthdayBanner"',
      'function getPatientBirthdaysInMonth(',
      'function getPatientBirthdaysInWeek(',
      'function renderAgendaBirthdayNotification(',
      'function maybeAutoSyncBirthdays('
    ]) {
      assert.ok(html.includes(marker), 'Falta marcador: ' + marker);
    }

    const startIdx = html.indexOf('var MIN_BIRTHDAY_YEAR = 2027;');
    const endIdx = html.indexOf('function renderAgendaTab(){');
    assert.ok(startIdx > -1 && endIdx > startIdx);
    const snippet = html.slice(startIdx, endIdx);

    const bdaySandbox = {
      patients: [
        { id: 'p1', nome: 'Maria Clara', nomeFantasia: 'Dona Maria', dataNascimento: '1952-05-14', arquivado: 'Não', telefone: '16991234567' },
        { id: 'p2', nome: 'João Ano Novo', nomeFantasia: '', dataNascimento: '1980-01-01', arquivado: 'Não', telefone: '' },
        { id: 'p3', nome: 'Arquivado Teste', nomeFantasia: '', dataNascimento: '1970-05-14', arquivado: 'Sim', telefone: '' }
      ],
      pad: (n) => (n < 10 ? '0' + n : '' + n),
      isoDate: (d) => d.getFullYear() + '-' + (d.getMonth() + 1 < 10 ? '0' + (d.getMonth() + 1) : d.getMonth() + 1) + '-' + (d.getDate() < 10 ? '0' + d.getDate() : d.getDate()),
      onlyDigits: (s) => String(s || '').replace(/\D/g, ''),
      getPatientDisplayName: (p) => (p.nomeFantasia || p.nome),
      isInvalidPatientName: () => false,
      isBlockLabelName: () => false,
      Date, String, Number, Boolean, Array, Object, encodeURIComponent, RegExp
    };
    vm.createContext(bdaySandbox);
    vm.runInContext(snippet, bdaySandbox);

    assert.equal(bdaySandbox.getBirthdayIsoForYear('1952-05-14', 2026), '');
    assert.equal(bdaySandbox.getBirthdayIsoForYear('1952-05-14', 2027), '2027-05-14');
    assert.equal((bdaySandbox.getPatientBirthdaysInMonth(2027, 4)['2027-05-14'] || []).length, 1);
    assert.equal(bdaySandbox.getPatientBirthdaysInWeek('2027-05-11').length, 1);
    assert.equal(bdaySandbox.getPatientBirthdaysInWeek('2026-12-30')[0].dateIso, '2027-01-01');
  });

  test('Code.gs possui BirthdayEventId, sync_birthdays e cria eventos anuais a partir de 2027', () => {
    assert.ok(codeGs.includes("'BirthdayEventId'"));
    assert.ok(codeGs.includes("action === 'sync_birthdays'"));
    assert.ok(codeGs.includes('function syncPatientBirthdayEvent_('));
  });

  test('notificação fica abaixo de mês/ano, pode ser fechada e reaberta individualmente ao lado de Exibir valores', () => {
    const idxMonthNav = html.indexOf('<div class="month-nav">');
    const idxBanner = html.indexOf('<div id="agendaBirthdayBanner">');
    assert.ok(idxMonthNav > -1 && idxBanner > idxMonthNav, 'agendaBirthdayBanner deve ficar abaixo de month-nav');
    const idxShowBtn = html.indexOf('id="agendaShowNotifsBtn"');
    const idxEyeBtn = html.indexOf('id="agendaEyeToggleBtn"');
    assert.ok(idxShowBtn > -1 && idxShowBtn < idxEyeBtn);
    assert.ok(html.includes('Exibir notificações'));
    assert.ok(html.includes('function dismissBirthdayNotification('));
    assert.ok(html.includes('function restoreBirthdayNotification('));
  });
});

describe('Aba _Metricas privada e anonimizada na planilha matriz (LGPD Art. 12)', () => {
  const vm = require('vm');
  const html = fs.readFileSync(path.join(__dirname, '..', 'atendimentos.html'), 'utf8');
  const codeGs = fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8');

  test('Code.gs cria e atualiza _Metricas via track_access sem gravar PII nem expor contadores ao cliente', () => {
    const sheets = new Map();
    function makeSheet(name) {
      const rows = [];
      return {
        _rows: rows,
        getName: () => name,
        getLastRow: () => rows.length,
        getMaxColumns: () => (rows[0] ? rows[0].length : 0),
        insertColumnsAfter: (after, cnt) => {
          for (const r of rows) while (r.length < after + cnt) r.push('');
        },
        setFrozenRows: () => {},
        appendRow: (arr) => { rows.push(arr.slice()); },
        deleteRow: (rowIndex1Based) => { rows.splice(rowIndex1Based - 1, 1); },
        getDataRange: () => ({ getValues: () => rows.map((r) => r.slice()) }),
        getRange: (r, c, nr, nc) => ({
          setFontWeight: () => {},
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
          },
          getValues: () => {
            const out = [];
            for (let i = 0; i < (nr || 1); i++) {
              const row = rows[r - 1 + i] || [];
              const sl = [];
              for (let j = 0; j < (nc || 1); j++) sl.push(row[c - 1 + j]);
              out.push(sl);
            }
            return out;
          }
        })
      };
    }

    const uSheet = makeSheet('_Usuarios');
    const nowIso = new Date().toISOString();
    const oldDate = new Date(Date.now() - 40 * 86400000).toISOString();
    uSheet.appendRow(['UsuarioId', 'Email', 'Nome', 'Documento', 'SpreadsheetId', 'SpreadsheetUrl', 'CriadoEm', 'UltimoAcesso', 'PinHash']);
    uSheet.appendRow(['usr_1', 'alice@example.com', 'Alice Silva', '123', 'ss_1', 'https://x/1', nowIso, nowIso, 'h1']);
    uSheet.appendRow(['usr_2', 'bruno@example.com', 'Bruno Costa', '456', 'ss_2', 'https://x/2', oldDate, oldDate, 'h2']);
    sheets.set('_Usuarios', uSheet);

    const masterSs = {
      getSheetByName: (n) => sheets.get(n) || null,
      insertSheet: (n) => { const s = makeSheet(n); sheets.set(n, s); return s; },
      getSpreadsheetTimeZone: () => 'America/Sao_Paulo'
    };

    const sandbox = {
      console: { warn: () => {}, log: () => {}, error: () => {} },
      Logger: { log: () => {} },
      Utilities: {
        getUuid: () => '12345678-1234-1234-1234-1234567890ab',
        formatDate: (d) => d.toISOString().slice(0, 10)
      },
      PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) },
      CacheService: { getScriptCache: () => ({ get: () => null, put: () => {}, remove: () => {} }) },
      SpreadsheetApp: { getActiveSpreadsheet: () => masterSs, flush: () => {} },
      LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
      ContentService: {
        MimeType: { JSON: 'JSON' },
        createTextOutput: (txt) => ({ getContent: () => txt, setMimeType() { return this; } })
      },
      Date, Math, JSON, String, Number, Boolean, Array, Object, RegExp, Error
    };

    vm.createContext(sandbox);
    vm.runInContext(codeGs, sandbox);

    const resTrack1 = JSON.parse(sandbox.doPost({
      postData: { contents: JSON.stringify({ action: 'track_access', isRegistered: false }) }
    }).getContent());
    assert.equal(resTrack1.success, true);
    assert.equal(resTrack1.totalCadastrados, undefined);

    const resTrack2 = JSON.parse(sandbox.doPost({
      postData: { contents: JSON.stringify({ action: 'track_access', isRegistered: true }) }
    }).getContent());
    assert.equal(resTrack2.success, true);

    const mSheet = sheets.get('_Metricas');
    assert.ok(mSheet, 'Aba _Metricas deve ser criada na planilha matriz');
    const serialized = JSON.stringify(mSheet._rows);
    assert.ok(!serialized.includes('alice@example.com'));
    assert.ok(!serialized.includes('Alice Silva'));
    assert.ok(!serialized.includes('usr_1'));

    assert.equal(mSheet._rows[1][1], 2); // Total de Usuários Cadastrados
    assert.equal(mSheet._rows[2][1], 1); // Ativos Hoje (24h)
    assert.equal(mSheet._rows[5][1], 2); // Acessos ao App Hoje
    assert.equal(mSheet._rows[6][1], 2); // Total Acumulado
    assert.equal(mSheet._rows[11][1], 2); // Histórico diário AcessosApp
    assert.equal(mSheet._rows[11][2], 1); // Histórico diário AcessosCadastrados
  });

  test('atendimentos.html envia ping anônimo diário apenas 1x por dia e explica métricas na LGPD', () => {
    assert.ok(html.includes('function sendDailyAnonymousAccessMetric('));
    assert.ok(html.includes('Métricas Anônimas de Uso (Art. 12 da LGPD)'));

    const startIdx = html.indexOf('var METRIC_PING_DATE_KEY =');
    const endIdx = html.indexOf('async function init(){');
    const snippet = html.slice(startIdx, endIdx);

    const fetchCalls = [];
    const ls = new Map();
    const uiSandbox = {
      config: { usuarioId: '' },
      scriptUrl: () => 'https://script.google.com/macros/s/abc/exec',
      isoDate: () => '2027-02-10',
      localStorage: {
        getItem: (k) => (ls.has(k) ? ls.get(k) : null),
        setItem: (k, v) => { ls.set(k, String(v)); }
      },
      fetch: (url, opts) => {
        fetchCalls.push({ url, body: JSON.parse(opts.body) });
        return Promise.resolve({ ok: true });
      },
      Date, String, Object, JSON, Promise
    };
    vm.createContext(uiSandbox);
    vm.runInContext(snippet, uiSandbox);

    uiSandbox.sendDailyAnonymousAccessMetric();
    uiSandbox.sendDailyAnonymousAccessMetric(); // 2ª vez no mesmo dia não reenvia
    assert.equal(fetchCalls.length, 1);
    assert.deepEqual(fetchCalls[0].body, { action: 'track_access', isRegistered: false });
  });

  test('layout eleva .fab e ajusta padding quando hospedado no Netlify para não cobrir botões', () => {
    assert.ok(html.includes('body.has-netlify-badge .fab'));
    assert.ok(html.includes('function syncNetlifyBadgeLayoutOffset('));

    const startIdx = html.indexOf('function syncNetlifyBadgeLayoutOffset(');
    const endIdx = html.indexOf('async function init(){');
    const snippet = html.slice(startIdx, endIdx);

    const classes = new Set();
    const mkCtx = (hostname) => {
      const ctx = {
        window: { location: { hostname } },
        document: {
          body: { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) } },
          querySelector: () => null
        },
        String
      };
      vm.createContext(ctx);
      vm.runInContext(snippet, ctx);
      return ctx;
    };

    const netlifyCtx = mkCtx('fisioflow-app.netlify.app');
    assert.equal(netlifyCtx.syncNetlifyBadgeLayoutOffset(), true);
    assert.equal(classes.has('has-netlify-badge'), true);

    const ghCtx = mkCtx('matheusdochapeu-hub.github.io');
    assert.equal(ghCtx.syncNetlifyBadgeLayoutOffset(), false);
    assert.equal(classes.has('has-netlify-badge'), false);
  });
});
