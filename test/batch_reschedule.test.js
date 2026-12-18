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
  let lastModalHtml = '';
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
      getElementById: () => null,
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
  ctx.openModal = (h) => { lastModalHtml = h; };
  ctx.closeModal = () => {};
  return { ctx, getLastModalHtml: () => lastModalHtml };
}

describe('Remarcação em bloco e sessões futuras (estilo Google Agenda)', () => {
  it('identifica sessões futuras pendentes do paciente e separa as do mesmo dia da semana', () => {
    const { ctx, getLastModalHtml } = buildSandbox();
    ctx.patients = [
      { id: 'p1', nome: 'Márcia', valorPadrao: 100 },
      { id: 'p2', nome: 'Antônio', valorPadrao: 85 }
    ];
    ctx.schedules = [
      { id: 's_past', pacienteId: 'p1', pacienteNome: 'Márcia', data: '2026-12-11', hora: '16:30', status: 'Agendado', valor: 100 },
      { id: 's0', pacienteId: 'p1', pacienteNome: 'Márcia', data: '2026-12-18', hora: '16:30', status: 'Agendado', valor: 100 },
      { id: 's1', pacienteId: 'p1', pacienteNome: 'Márcia', data: '2026-12-21', hora: '09:00', status: 'Agendado', valor: 100 },
      { id: 's2', pacienteId: 'p1', pacienteNome: 'Márcia', data: '2026-12-25', hora: '16:30', status: 'Agendado', valor: 100 },
      { id: 's3', pacienteId: 'p1', pacienteNome: 'Márcia', data: '2027-01-01', hora: '16:30', status: 'Agendado', valor: 100 },
      { id: 's_done', pacienteId: 'p1', pacienteNome: 'Márcia', data: '2026-12-28', hora: '09:00', status: 'Realizado', valor: 100 },
      { id: 's_other', pacienteId: 'p2', pacienteNome: 'Antônio', data: '2026-12-25', hora: '16:30', status: 'Agendado', valor: 85 }
    ];

    const rel = ctx.getRelatedFutureSchedules(ctx.schedules[1]);
    assert.deepEqual(rel.allFuture.map((x) => x.id), ['s1', 's2', 's3']);
    assert.deepEqual(rel.sameDowFuture.map((x) => x.id), ['s2', 's3']);

    ctx.openEditScheduleModal('s0');
    const modalHtml = getLastModalHtml();
    assert.ok(modalHtml.includes('Somente esta sessão'));
    assert.ok(modalHtml.includes('Esta e futuras de Sexta-feira (3 sessões)'));
    assert.ok(modalHtml.includes('Esta e todas as sessões futuras (4 sessões)'));
    assert.ok(modalHtml.includes('Selecionar sessões em bloco manualmente'));
  });

  it('aplica deslocamento de dias e novo horário em bloco preservando campos não alterados nas sessões futuras', () => {
    const { ctx } = buildSandbox();
    const s0 = { id: 's0', pacienteId: 'p1', data: '2026-12-18', hora: '16:30', duracaoMin: 50, valor: 100, status: 'Agendado', observacao: '' };
    const s1 = { id: 's1', pacienteId: 'p1', data: '2026-12-25', hora: '16:30', duracaoMin: 50, valor: 100, status: 'Agendado', observacao: 'Levar elástico' };
    const s2 = { id: 's2', pacienteId: 'p1', data: '2027-01-01', hora: '16:30', duracaoMin: 50, valor: 100, status: 'Agendado', observacao: '' };

    const updated = ctx.applyRescheduleChangesToTargets(s0, [s1, s2], {
      origData: '2026-12-18', origHora: '16:30', origDur: 50, origVal: 100, origSt: 'Agendado', origObs: '',
      novaData: '2026-12-17', novaHora: '17:00', novaDur: 50, novoVal: 100, novoSt: 'Agendado', novaObs: '',
      scope: 'future_dow'
    });

    assert.equal(updated.length, 3);
    assert.equal(s0.data, '2026-12-17');
    assert.equal(s0.hora, '17:00');
    assert.equal(s1.data, '2026-12-24');
    assert.equal(s1.hora, '17:00');
    assert.equal(s1.observacao, 'Levar elástico');
    assert.equal(s2.data, '2026-12-31');
    assert.equal(s2.hora, '17:00');
  });

  it('ao alterar apenas valor em todas as futuras, mantém datas e horários distintos de cada sessão', () => {
    const { ctx } = buildSandbox();
    const s0 = { id: 's0', pacienteId: 'p1', data: '2026-12-18', hora: '16:30', duracaoMin: 50, valor: 100, status: 'Agendado', observacao: '' };
    const sMon = { id: 's1', pacienteId: 'p1', data: '2026-12-21', hora: '09:00', duracaoMin: 50, valor: 100, status: 'Agendado', observacao: '' };

    ctx.applyRescheduleChangesToTargets(s0, [sMon], {
      origData: '2026-12-18', origHora: '16:30', origDur: 50, origVal: 100, origSt: 'Agendado', origObs: '',
      novaData: '2026-12-18', novaHora: '16:30', novaDur: 60, novoVal: 120, novoSt: 'Agendado', novaObs: '',
      scope: 'future_all'
    });

    assert.equal(sMon.data, '2026-12-21');
    assert.equal(sMon.hora, '09:00');
    assert.equal(sMon.duracaoMin, 60);
    assert.equal(sMon.valor, 120);
  });
});
