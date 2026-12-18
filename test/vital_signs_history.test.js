const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const htmlPath = path.join(__dirname, '..', 'atendimentos.html');
const htmlSource = fs.readFileSync(htmlPath, 'utf8');

function extractMainScript(html) {
  const scripts = [...html.matchAll(/<script(?:\s+[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map((m) => m[1])
    .filter((s) => s.trim().length > 1000);
  assert.ok(scripts.length > 0, 'Script principal não encontrado');
  return scripts[scripts.length - 1];
}

function buildSandbox() {
  const elements = {};
  const makeEl = (id) => {
    const el = { id, innerHTML: '', textContent: '', value: '', style: {}, classList: { add() {}, remove() {}, toggle() {} } };
    elements[id] = el;
    return el;
  };
  ['vitalHistoryModalBody', 'evosFeedContainer', 'patientsContainer', 'patientListCount', 'patientSearchInput'].forEach(makeEl);

  const ctx = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp,
    parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent,
    URLSearchParams, URL,
    setTimeout: () => 0, clearTimeout: () => {},
    setInterval: () => 0, clearInterval: () => {},
    fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }),
    navigator: {},
    location: { href: 'http://localhost/', search: '', hash: '' },
    history: { pushState: () => {}, replaceState: () => {} },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    document: {
      getElementById: (id) => elements[id] || null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      body: { classList: { add() {}, remove() {} } }
    },
    window: { addEventListener: () => {}, innerWidth: 412, location: { href: 'http://localhost/', search: '', hash: '' }, matchMedia: () => ({ matches: false }) }
  };
  ctx.self = ctx;
  ctx.globalThis = ctx;

  const mainScript = extractMainScript(htmlSource);
  assert.doesNotThrow(() => new vm.Script(mainScript), 'Sintaxe JS deve ser válida');
  const safeScript = mainScript
    .replace(/window\.addEventListener\s*\(/g, '(function(){})(')
    .replace(/document\.addEventListener\s*\(/g, '(function(){})(')
    .replace(/\b(initApp|boot|init|verificarModoDev)\s*\(\s*\)\s*;/g, '')
    .replace(/\bcontabilizarAcesso\s*\([^)]*\)\s*;/g, '');
  vm.createContext(ctx);
  vm.runInContext(safeScript, ctx);
  ctx.openModal = () => {};
  ctx.closeModal = () => {};
  return { ctx, elements };
}

describe('Histórico de Sinais Vitais (PA, FC e SpO₂)', () => {
  it('possui botão abaixo de Evoluções na ficha do paciente e botão ao lado de SPO2 em cada evolução', () => {
    const idxEvosBtn = htmlSource.indexOf('Evoluções</button>');
    const idxVitalBtn = htmlSource.indexOf('Histórico de sinais vitais</button>');
    const idxDadosBtn = htmlSource.indexOf('Dados cadastrais</button>');
    assert.ok(idxEvosBtn > -1 && idxVitalBtn > idxEvosBtn && idxDadosBtn > idxVitalBtn,
      'Botão "Histórico de sinais vitais" deve ficar entre "Evoluções" e "Dados cadastrais"');

    const chartBtnCount = (htmlSource.match(/class="btn-vital-chart"/g) || []).length;
    assert.ok(chartBtnCount >= 2, 'Deve existir botão rápido ao lado de SPO2 na aba Evoluções e no prontuário do paciente');
  });

  it('interpreta corretamente PA (mmHg e notação 12/8), FC e SpO2', () => {
    const { ctx } = buildSandbox();
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseBloodPressure('120/70'))), { sys: 120, dia: 70, raw: '120/70', label: '120/70' });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseBloodPressure('12x8'))), { sys: 120, dia: 80, raw: '12x8', label: '120/80' });
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseBloodPressure('12,5/7,5'))), { sys: 125, dia: 75, raw: '12,5/7,5', label: '125/75' });
    assert.equal(ctx.parseBloodPressure('inválido'), null);

    assert.equal(ctx.parseHeartRate('49'), 49);
    assert.equal(ctx.parseHeartRate('72 bpm'), 72);
    assert.equal(ctx.parseHeartRate('5'), null);

    assert.equal(ctx.parseSpo2('94%'), 94);
    assert.equal(ctx.parseSpo2('98'), 98);
    assert.equal(ctx.parseSpo2('105%'), null);
  });

  it('gera gráfico SVG temporal com os 3 sinais vitais (PA, FC e SpO2) e modal interativo', () => {
    const { ctx, elements } = buildSandbox();
    ctx.patients = [
      { id: 'p1', nome: 'Dona Diva', valorPadrao: 100 },
      { id: 'p2', nome: 'Antônio', valorPadrao: 85 }
    ];
    ctx.evolutions = [
      { id: 'ev1', pacienteId: 'p1', pacienteNome: 'Dona Diva', data: '2026-12-01', hora: '10:00', pa: '130/85', fc: '78', spo2: '96%' },
      { id: 'ev2', pacienteId: 'p1', pacienteNome: 'Dona Diva', data: '2026-12-08', hora: '10:00', pa: '12/8', fc: '64', spo2: '95' },
      { id: 'ev3', pacienteId: 'p1', pacienteNome: 'Dona Diva', data: '2026-12-15', hora: '16:00', pa: '120/70', fc: '49', spo2: '94%' },
      { id: 'ev4', pacienteId: 'p2', pacienteNome: 'Antônio', data: '2026-12-15', hora: '09:00', pa: '110/70', fc: '70', spo2: '98%' }
    ];

    const hist = ctx.getPatientVitalHistory('p1');
    assert.equal(hist.length, 3);
    assert.equal(hist[0].data, '2026-12-01');
    assert.equal(hist[1].pa.label, '120/80');
    assert.equal(hist[2].fc, 49);
    assert.equal(hist[2].spo2, 94);

    ctx.openVitalSignsHistoryModal('p1', 'ev2', false);
    const html = elements.vitalHistoryModalBody.innerHTML;
    assert.ok(html.includes('<svg class="vitals-svg"'), 'Deve renderizar o gráfico SVG');
    assert.ok(html.includes('#C83E2B'), 'Deve plotar Pressão Arterial em vermelho terracota');
    assert.ok(html.includes('#D97706'), 'Deve plotar Frequência Cardíaca em âmbar');
    assert.ok(html.includes('#2563EB'), 'Deve plotar SpO2 em azul clínico');
    assert.ok(html.includes('120/70') && html.includes('49 bpm') && html.includes('94%'), 'Deve exibir KPIs e medições');
    assert.ok(!html.includes('110/70'), 'Não deve misturar sinais vitais de outro paciente');

    ctx.toggleVitalSeries('fc');
    assert.ok(elements.vitalHistoryModalBody.innerHTML.includes('vitals-legend-pill fc inactive'));
  });
});
