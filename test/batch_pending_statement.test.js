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
    const classes = new Set();
    const el = {
      id, innerHTML: '', textContent: '', value: '', style: {}, disabled: false,
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        toggle: (c, f) => { if (f) classes.add(c); else classes.delete(c); },
        contains: (c) => classes.has(c)
      },
      querySelectorAll: () => []
    };
    elements[id] = el;
    return el;
  };
  ['batchPayGroupsContainer', 'batchPaySummaryBox', 'batchPayStatementBar', 'batchPayPatientFilter', 'btnConfirmBatchPay'].forEach(makeEl);

  const savedPdfs = [];
  const pdfCalls = [];
  const makeMockPdf = () => ({
    setFillColor: () => {},
    setDrawColor: () => {},
    setTextColor: () => {},
    setLineWidth: () => {},
    setFont: () => {},
    setFontSize: () => {},
    rect: () => {},
    line: () => {},
    addPage: () => { pdfCalls.push(['addPage']); },
    text: (t) => { pdfCalls.push(['text', String(t)]); },
    save: (fn) => { savedPdfs.push(fn); }
  });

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
  ctx.createAppPdfDoc = makeMockPdf;
  ctx.receiptHeader = (doc, title) => { pdfCalls.push(['header', title]); };
  ctx.drawStamp = () => {};
  ctx.showToast = () => {};
  ctx.openModal = () => {};
  ctx.closeModal = () => {};
  ctx.isFinancialsHidden = () => false;
  return { ctx, elements, savedPdfs, pdfCalls };
}

describe('Demonstrativo de Sessões p/ Conferência (A Receber) em Pagamentos em Bloco', () => {
  it('inclui apenas sessões pendentes (a receber) do paciente filtrado e ignora sessões já pagas no Premium', () => {
    const { ctx, elements, savedPdfs, pdfCalls } = buildSandbox();
    ctx.config = { usuarioId: 'usr_pro_1', plan: 'pro', planBase: 'pro', scriptUrl: 'https://script.google.com/macros/s/test/exec' };
    ctx.currentMonth = new Date(2026, 11, 1);
    ctx.patients = [
      { id: 'p1', nome: 'Antônio Silva', nomeFantasia: 'Antônio', valorPadrao: 85, responsavelNome: 'Maria Silva' },
      { id: 'p2', nome: 'Dona Diva', valorPadrao: 100 }
    ];
    ctx.entries = [
      { id: 'e1', nome: 'Antônio Silva', data: '2026-12-01', hora: '16:00', valor: 85, status: 'Pendente' },
      { id: 'e2', nome: 'Antônio Silva', data: '2026-12-03', hora: '16:00', valor: 85, status: 'Pendente' },
      { id: 'e3', nome: 'Antônio Silva', data: '2026-12-05', hora: '16:00', valor: 85, status: 'Pago', paymentDate: '2026-12-06' },
      { id: 'e4', nome: 'Dona Diva', data: '2026-12-02', hora: '10:00', valor: 100, status: 'Pendente' }
    ];

    const antonioKey = ctx.entryPatientKey(ctx.entries[0]);
    ctx._batchPayState = { scope: 'month', selectedIds: {}, patientKeyFilter: antonioKey, returnToContext: '' };

    const payloadAll = ctx.getBatchPendingStatementPayload();
    assert.equal(payloadAll.length, 1);
    assert.equal(payloadAll[0].legalName, 'Antônio Silva');
    assert.equal(payloadAll[0].payerName, 'Maria Silva');
    assert.equal(payloadAll[0].sessions.length, 2);
    assert.equal(payloadAll[0].total, 170);

    ctx.updateBatchPayStatementBar();
    assert.ok(!elements.batchPayStatementBar.classList.contains('hidden'));
    assert.ok(elements.batchPayStatementBar.innerHTML.includes('Emitir Conferência (PDF)'));
    assert.ok(elements.batchPayStatementBar.innerHTML.includes('Pré-visualizar e editar'));

    ctx.generateBatchPendingStatementPdf();
    assert.equal(savedPdfs.length, 1);
    assert.match(savedPdfs[0], /^conferencia_Antônio_Silva_12_2026\.pdf$/);
    const allTexts = pdfCalls.map((c) => c[1]).join(' | ');
    assert.ok(allTexts.includes('Demonstrativo de Sessões · Conferência'));
    assert.ok(allTexts.includes('Realizada'));
    assert.ok(allTexts.includes('01/12/2026') && allTexts.includes('03/12/2026'));
    assert.ok(!allTexts.includes('05/12/2026'));
    assert.ok(allTexts.includes('Não vale como recibo de quitação'));
    assert.ok(!allTexts.includes('Sessões realizadas com pagamento em aberto — demonstrativo para conferência prévia.'));

    ctx._batchPayState.selectedIds = { e1: true };
    const payloadPartial = ctx.getBatchPendingStatementPayload(antonioKey);
    assert.equal(payloadPartial[0].sessions.length, 1);
    assert.equal(payloadPartial[0].total, 85);
    assert.equal(payloadPartial[0].isPartial, true);
  });

  it('bloqueia Demonstrativo de Conferência em Pagamentos em Bloco no plano Free (Premium batch_payment)', () => {
    const { ctx, savedPdfs } = buildSandbox();
    const upgradeCalls = [];
    ctx.openUpgradeProModal = (feat) => { upgradeCalls.push(feat); };
    ctx.config = { usuarioId: 'usr_free_1', plan: 'free', planBase: 'free', scriptUrl: 'https://script.google.com/macros/s/test/exec' };
    ctx.currentMonth = new Date(2026, 11, 1);
    ctx.patients = [{ id: 'p1', nome: 'Antônio Silva', valorPadrao: 85 }];
    ctx.entries = [{ id: 'e1', nome: 'Antônio Silva', data: '2026-12-01', hora: '16:00', valor: 85, status: 'Pendente' }];
    const antonioKey = ctx.entryPatientKey(ctx.entries[0]);
    ctx._batchPayState = { scope: 'month', selectedIds: {}, patientKeyFilter: antonioKey, returnToContext: '' };

    ctx.generateBatchPendingStatementPdf();
    assert.equal(savedPdfs.length, 0, 'Plano Free não deve gerar PDF de conferência em bloco');
    assert.deepEqual(upgradeCalls, ['batch_payment']);
  });

  it('Comprovantes de Sessões (Free) oculta pacientes arquivados, oferece Selecionar/Desmarcar todos e marca Editor PDF como Premium', () => {
    const { ctx } = buildSandbox();
    let modalHtml = '';
    const fakeChks = [{ checked: true }, { checked: true }];
    ctx.openModal = (h) => { modalHtml = h; };
    ctx.document.querySelectorAll = (sel) => (sel === '.rec-patient-chk' ? fakeChks : []);
    ctx.config = { usuarioId: 'usr_free_1', plan: 'free', planBase: 'free', scriptUrl: 'https://script.google.com/macros/s/test/exec' };
    ctx.currentMonth = new Date(2026, 11, 1);
    ctx.patients = [
      { id: 'p1', nome: 'Sebastião', arquivado: 'Não' },
      { id: 'p2', nome: 'Reginaldo', arquivado: 'Sim' },
      { id: 'p3', nome: 'Tereza', arquivado: '' }
    ];
    ctx.entries = [
      { id: 'e1', nome: 'Sebastião', data: '2026-12-02', hora: '10:00', valor: 100, status: 'Pago' }
    ];

    const ativos = ctx.getMonthlyReceiptActivePatients();
    assert.deepEqual(ativos.map((p) => p.nome), ['Sebastião', 'Tereza']);

    ctx.openMonthlyReceipt();
    assert.ok(modalHtml.includes('Sebastião'));
    assert.ok(modalHtml.includes('Tereza'));
    assert.ok(modalHtml.includes('(1 sessão)'));
    assert.ok(!modalHtml.includes('Reginaldo'), 'Paciente arquivado não deve aparecer em Comprovantes de Sessões');
    assert.ok(modalHtml.includes('btnRecDeselectAll') && modalHtml.includes('Desmarcar todos'));
    assert.ok(modalHtml.includes('btnRecSelectAll') && modalHtml.includes('Selecionar todos'));
    assert.ok(modalHtml.includes('⭐ PREMIUM'), 'No plano Free, o botão Pré-visualizar e editar deve sinalizar Premium');

    ctx.setAllReceiptPatientsChecked(false);
    assert.deepEqual(fakeChks.map((c) => c.checked), [false, false]);
    ctx.setAllReceiptPatientsChecked(true);
    assert.deepEqual(fakeChks.map((c) => c.checked), [true, true]);
  });
});
