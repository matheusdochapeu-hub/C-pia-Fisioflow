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
