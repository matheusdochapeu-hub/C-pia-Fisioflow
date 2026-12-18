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
  assert.ok(scripts.length > 0);
  return scripts[scripts.length - 1];
}

function buildPdfSandbox() {
  const store = {};
  const elements = {};
  const savedPdfs = [];

  class FakeJsPDF {
    constructor() {
      this.calls = [];
      this.numPages = 1;
      this.curPage = 1;
    }
    addPage() { this.numPages++; this.curPage = this.numPages; this.calls.push({ m: 'addPage' }); }
    setPage(p) { this.curPage = p; this.calls.push({ m: 'setPage', p }); }
    getNumberOfPages() { return this.numPages; }
    setFont(n, s) { this.calls.push({ m: 'setFont', n, s }); }
    setFontSize(sz) { this.calls.push({ m: 'setFontSize', sz }); }
    setTextColor(...args) { this.calls.push({ m: 'setTextColor', args }); }
    setFillColor(...args) { this.calls.push({ m: 'setFillColor', args }); }
    setDrawColor(...args) { this.calls.push({ m: 'setDrawColor', args }); }
    setLineWidth(w) { this.calls.push({ m: 'setLineWidth', w }); }
    rect(x, y, w, h, st) { this.calls.push({ m: 'rect', p: this.curPage, x, y, w, h, st }); }
    line(x1, y1, x2, y2) { this.calls.push({ m: 'line', p: this.curPage, x1, y1, x2, y2 }); }
    circle(x, y, r, st) { this.calls.push({ m: 'circle', p: this.curPage, x, y, r, st }); }
    splitTextToSize(txt) { return String(txt || '').split('\n'); }
    text(txt, x, y, opts) { this.calls.push({ m: 'text', p: this.curPage, txt, x, y, opts }); }
    textWithLink(txt, x, y, opts) { this.calls.push({ m: 'textWithLink', p: this.curPage, txt, x, y, opts }); }
    save(name) { savedPdfs.push({ name, calls: this.calls.slice() }); }
  }

  function makeEl(id, tag = 'div') {
    const children = [];
    let _innerHTML = '';
    const el = {
      id,
      tagName: tag.toUpperCase(),
      value: '',
      checked: true,
      textContent: '',
      className: '',
      style: {},
      classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false },
      appendChild: (c) => { children.push(c); if (c && c.id) elements[c.id] = c; },
      remove: () => { delete elements[id]; },
      set innerHTML(v) {
        _innerHTML = String(v);
        const rxId = /id="([^"]+)"/g;
        let m;
        while ((m = rxId.exec(_innerHTML)) !== null) {
          if (!elements[m[1]]) makeEl(m[1]);
        }
        const valMatch = _innerHTML.match(/id="pdfEdFileName" value="([^"]*)"/);
        if (valMatch && elements.pdfEdFileName) elements.pdfEdFileName.value = valMatch[1];
      },
      get innerHTML() { return _innerHTML; },
      getAttribute: () => null,
      setAttribute: () => {}
    };
    if (id) elements[id] = el;
    return el;
  }

  const ctx = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp,
    parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent,
    URLSearchParams, URL,
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    addEventListener: () => {},
    navigator: {},
    location: { href: 'http://localhost/', search: '', hash: '' },
    history: { pushState: () => {}, replaceState: () => {} },
    fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }),
    jspdf: { jsPDF: FakeJsPDF },
    localStorage: {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); }
    },
    document: {
      getElementById: (id) => elements[id] || null,
      createElement: (tag) => makeEl('', tag),
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      body: {
        classList: { add: () => {}, remove: () => {} },
        appendChild: (c) => { if (c && c.id) elements[c.id] = c; }
      }
    }
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  const safeScript = extractMainScript(htmlSource)
    .replace(/window\.addEventListener\s*\(/g, '(function(){})(')
    .replace(/document\.addEventListener\s*\(/g, '(function(){})(')
    .replace(/\b(initApp|boot|init|verificarModoDev)\s*\(\s*\)\s*;/g, '')
    .replace(/\bcontabilizarAcesso\s*\([^)]*\)\s*;/g, '');
  vm.createContext(ctx);
  vm.runInContext(safeScript, ctx);
  ctx.showToast = () => {};
  ctx.showError = () => {};
  return { ctx, elements, savedPdfs, FakeJsPDF };
}

describe('Editor Universal e Pré-visualização de PDFs', () => {
  it('todos os geradores de PDF do aplicativo utilizam createAppPdfDoc() sem chamadas diretas soltas', () => {
    const directCalls = htmlSource.match(/new\s+(?:window\.)?jspdf\.jsPDF\(\)/g) || [];
    assert.equal(directCalls.length, 0);
    const wrappedCalls = htmlSource.match(/createAppPdfDoc\(\)/g) || [];
    assert.ok(wrappedCalls.length >= 7);
  });

  it('todos os locais de geração de PDF possuem botão adjacente Pré-visualizar e editar', () => {
    const previewCalls = [
      'runWithPdfPreviewEditor(function(){exportPatientFichaPDF(',
      'runWithPdfPreviewEditor(function(){generatePatientStatementPDF(',
      'runWithPdfPreviewEditor(function(){generateSingleEvolutionPDF(',
      'runWithPdfPreviewEditor(function(){exportSelectedPatientEvolutionsPDF(',
      'runWithPdfPreviewEditor(function(){submitExportEvolutionsBatchPDF();})',
      'runWithPdfPreviewEditor(function(){generateReceipt(',
      'runWithPdfPreviewEditor(function(){submitMonthlyReceipt();})',
      "runWithPdfPreviewEditor(function(){exportFinancialReportPDF(\\'period\\');})",
      "runWithPdfPreviewEditor(function(){exportFinancialReportPDF(\\'annual\\');})",
      "sc._entryId"
    ];
    for (const callSig of previewCalls) {
      assert.ok(htmlSource.includes(callSig), `Esperado botão de pré-visualização para ${callSig}`);
    }
    const labelMatches = htmlSource.match(/Pré-visualizar e editar/g) || [];
    assert.ok(labelMatches.length >= previewCalls.length);
  });

  it('salva diretamente quando chamado sem runWithPdfPreviewEditor', () => {
    const { ctx, elements, savedPdfs } = buildPdfSandbox();
    const doc = ctx.createAppPdfDoc();
    doc.setFillColor(181, 84, 46);
    doc.rect(0, 0, 210, 30, 'F');
    doc.setFontSize(14);
    doc.text('PDF Direto', 15, 42);
    doc.save('direto.pdf');

    assert.equal(savedPdfs.length, 1);
    assert.equal(savedPdfs[0].name, 'direto.pdf');
    assert.equal(elements.pdfEditorOverlay, undefined);
    const textCalls = savedPdfs[0].calls.filter((c) => c.m === 'text').map((c) => c.txt);
    assert.ok(textCalls.includes('PDF Direto'));
  });

  it('abre editor via runWithPdfPreviewEditor, permite editar/ocultar blocos, desativar carimbo, adicionar nota e baixar PDF editado', () => {
    const { ctx, elements, savedPdfs, FakeJsPDF } = buildPdfSandbox();
    ctx.runWithPdfPreviewEditor(() => {
      const doc = ctx.createAppPdfDoc();
      doc.setFillColor(181, 84, 46);
      doc.rect(0, 0, 210, 30, 'F');
      doc.setFontSize(14);
      doc.text('Recibo Original', 15, 42);
      doc.setFontSize(10);
      const lines = doc.splitTextToSize('Linha longa original', 170);
      doc.text(lines, 15, 60);
      doc.text('CPF: 123.456.789-00', 15, 72);
      ctx.drawStamp(doc, 175, 250);
      doc.save('recibo_maria.pdf');
    });

    assert.equal(savedPdfs.length, 0);
    assert.ok(elements.pdfEditorOverlay);
    assert.equal(elements.pdfEdFileName.value, 'recibo_maria.pdf');
    assert.ok(elements.pdfEdTextList.innerHTML.includes('Recibo Original'));
    assert.ok(elements.pdfEdPreviewCanvas.innerHTML.includes('Recibo Original'));

    const titleItem = ctx._activePdfEditorSession.textItems.find((x) => x.originalValue === 'Recibo Original');
    const cpfItem = ctx._activePdfEditorSession.textItems.find((x) => x.originalValue.includes('CPF:'));
    assert.ok(titleItem && cpfItem);

    ctx.updatePdfTextItemValue(titleItem.id, 'Recibo Editado Personalizado');
    ctx.togglePdfItemVisibility(cpfItem.id);
    ctx._activePdfEditorSession.showStamp = false;
    ctx._activePdfEditorSession.extraNote = 'Pago via PIX com desconto acordado.';
    elements.pdfEdFileName.value = 'recibo_customizado';

    ctx.renderPdfEditorPagePreview();
    assert.ok(elements.pdfEdPreviewCanvas.innerHTML.includes('Recibo Editado Personalizado'));
    assert.ok(!elements.pdfEdPreviewCanvas.innerHTML.includes('123.456.789-00'));
    assert.ok(elements.pdfEdPreviewCanvas.innerHTML.includes('Pago via PIX'));

    ctx.downloadEditedPdfFromModal();
    assert.equal(savedPdfs.length, 1);
    assert.equal(savedPdfs[0].name, 'recibo_customizado.pdf');
    const textCalls = savedPdfs[0].calls.filter((c) => c.m === 'text').map((c) => Array.isArray(c.txt) ? c.txt.join('\n') : c.txt);
    assert.ok(textCalls.includes('Recibo Editado Personalizado'));
    assert.ok(!textCalls.some((t) => String(t).includes('123.456.789-00')));
    assert.ok(!textCalls.includes('CONFERIDO'));
    assert.ok(textCalls.some((t) => String(t).includes('Pago via PIX')));

    const compiledCheck = ctx.compilePdfEditorSessionToJsPdf(ctx.createAppPdfDoc()._session, FakeJsPDF);
    assert.ok(compiledCheck instanceof FakeJsPDF);
  });
});
