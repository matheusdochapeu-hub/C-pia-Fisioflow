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
  assert.ok(scripts.length > 0, 'Script principal não encontrado em atendimentos.html');
  return scripts[scripts.length - 1];
}

function buildSandbox() {
  const store = {};
  const elements = {};
  const makeEl = (id) => {
    const classes = new Set();
    const attrs = {};
    const el = {
      id,
      value: '',
      textContent: '',
      innerHTML: '',
      title: '',
      className: '',
      style: {},
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        toggle: (c, force) => {
          if (force === true) classes.add(c);
          else if (force === false) classes.delete(c);
          else if (classes.has(c)) classes.delete(c);
          else classes.add(c);
        },
        contains: (c) => classes.has(c)
      },
      setAttribute: (k, v) => { attrs[k] = String(v); },
      getAttribute: (k) => attrs[k] || null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      scrollIntoView: () => {}
    };
    elements[id] = el;
    return el;
  };

  [
    'patientsContainer', 'patientListCount', 'patientSearchInput', 'clearPatientSearch',
    'evosFeedContainer', 'evoFilterPatient', 'evoFilterMonth', 'evoSort',
    'entryList', 'emptyState', 'metricRecebido', 'metricPendente', 'statSessoes',
    'statPacientes', 'statTotal', 'statTicket', 'finTicketNote', 'finRealVal', 'finRealSub',
    'finScheduledVal', 'finScheduledSub', 'finPossibleVal', 'finPossibleSub', 'patientFilter',
    'calMonthLabel', 'calGrid', 'calDayDetails',
    'agendaViewBtnMonth', 'agendaViewBtnWeek', 'agendaViewBtnDay', 'agendaWeekStartBtn',
    'agendaToggleScopeBtn', 'agendaMonthLabel', 'agendaCalPeriodTitle', 'agendaFilterPatient',
    'agendaFilterStatus', 'agendaKpiTotal', 'agendaKpiTotalLabel', 'agendaKpiPending',
    'agendaKpiDone', 'agendaKpiVacation', 'agendaCalSummary', 'agendaCalendarGrid',
    'agendaDayHeader', 'agendaDayList', 'agendaBirthdayBanner', 'agendaHolidayBanner',
    'agendaShowNotifsBtn', 'agendaBirthdayTabBadge', 'agendaKpiCardTotal', 'agendaKpiCardPending',
    'agendaKpiCardDone', 'agendaKpiCardVacation', 'pFormCor', 'pFormSelectedColorName'
  ].forEach(makeEl);

  const ctx = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp,
    parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent,
    URLSearchParams, URL,
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }),
    navigator: { onLine: false },
    location: { href: 'http://localhost/', search: '', hash: '' },
    history: { pushState: () => {}, replaceState: () => {} },
    localStorage: {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    },
    document: {
      getElementById: (id) => elements[id] || null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      body: { classList: { add: () => {}, remove: () => {} } }
    },
    window: { addEventListener: () => {}, innerWidth: 420, location: { href: 'http://localhost/', search: '', hash: '' }, matchMedia: () => ({ matches: false }) }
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

  ctx.updateGCalBannerUI = () => {};
  ctx.updateCheckinTabVisibility = () => {};
  ctx.verificarConexaoGCalSilenciosa = () => {};
  ctx.populateAgendaFilters = () => {};
  ctx.renderAgendaBirthdayNotification = () => {};
  ctx.renderPendingEvolutionsBanner = () => {};
  ctx.reconcileSchedulesWithEntries = () => {};
  ctx.rebuildFinancialDupIndex = () => {};
  ctx.renderDepartureFromHomeCard = () => '';
  ctx.renderTransitionCardBetweenSchedules = () => '';
  ctx.requestRoutesCalculation = () => {};
  ctx.isFinancialsHidden = () => false;
  ctx.updateEyeButtonUI = () => {};
  ctx.updateWorkedHoursCard = () => {};
  ctx.showToast = () => {};
  ctx.scriptUrl = () => 'demo';
  return { ctx, store, elements };
}

describe('Paleta de cores por paciente (6 cores Free / 24 cores Premium)', () => {
  it('valida, normaliza e converte cores hex com segurança', () => {
    const { ctx } = buildSandbox();
    assert.equal(ctx.normalizePatientColor('#9333ea'), '#9333EA');
    assert.equal(ctx.normalizePatientColor('#abc'), '#AABBCC');
    assert.equal(ctx.normalizePatientColor('red;background:url(x)'), '');
    assert.equal(ctx.normalizePatientColor(''), '');
    assert.equal(ctx.hexToRgba('#2563EB', 0.16), 'rgba(37,99,235,0.16)');
    assert.equal(ctx.PATIENT_COLOR_PALETTE.length, 24);
    assert.equal(ctx.FREE_PATIENT_COLOR_LIMIT, 6);
    assert.equal(ctx.FREE_PATIENT_COLORS.length, 6);
  });

  it('no plano Free libera apenas 6 cores e bloqueia as 18 cores adicionais do Premium', async () => {
    const { ctx, store, elements } = buildSandbox();
    const upgradeCalls = [];
    ctx.openUpgradeProModal = (feat) => { upgradeCalls.push(feat); };
    ctx.config = {
      usuarioId: 'usr_free_cor',
      plan: 'free',
      planBase: 'free',
      storageMode: 'user_drive',
      scriptUrl: 'https://script.google.com/macros/s/test/exec'
    };
    ctx.patients = [
      { id: 'p1', nome: 'Maria das Graças', nomeFantasia: 'Dona Maria', valorPadrao: '120', arquivado: 'Não', cor: '' }
    ];

    assert.equal(ctx.hasFullPatientColorPalette(), false);
    assert.equal(ctx.getAvailablePatientColorsForPlan().length, 6);

    // Todas as 6 cores Free são permitidas
    for (const hex of ctx.FREE_PATIENT_COLORS) {
      assert.equal(ctx.isPatientColorAllowedForPlan(hex), true, `Cor Free ${hex} deve ser permitida`);
    }
    // Todas as 18 cores restantes são exclusivas Premium
    const proColors = ctx.PATIENT_COLOR_PALETTE.slice(6).map((c) => c.hex);
    assert.equal(proColors.length, 18);
    for (const hex of proColors) {
      assert.equal(ctx.isPatientColorAllowedForPlan(hex), false, `Cor Premium ${hex} deve ser bloqueada no Free`);
    }

    // Aplicar uma cor Free funciona normalmente
    const okFree = await ctx.setPatientColor('p1', ctx.FREE_PATIENT_COLORS[0], false);
    assert.equal(okFree, true);
    assert.equal(ctx.getPatientColor('p1'), ctx.FREE_PATIENT_COLORS[0]);
    assert.equal(upgradeCalls.length, 0);

    // Tentar aplicar uma cor Premium no Free bloqueia e abre upgrade
    const proHex = proColors[0]; // #B91C1C (Vinho)
    const blockedSet = await ctx.setPatientColor('p1', proHex, false);
    assert.equal(blockedSet, false);
    assert.equal(ctx.getPatientColor('p1'), ctx.FREE_PATIENT_COLORS[0], 'Cor anterior deve permanecer intacta');
    assert.deepEqual(upgradeCalls, ['patient_color_palette_full']);

    // Selecionar cor Premium no formulário também bloqueia
    const blockedForm = ctx.selectPatientFormColor(proHex);
    assert.equal(blockedForm, false);
    assert.equal(elements.pFormCor.value, '');
    assert.deepEqual(upgradeCalls, ['patient_color_palette_full', 'patient_color_palette_full']);

    // Modal no Free exibe 6 cores liberadas + 18 bloqueadas com badge PREMIUM
    let modalHtml = '';
    ctx.openModal = (h) => { modalHtml = h; };
    ctx.openPatientColorModal('p1');
    const lockedCount = (modalHtml.match(/data-pro-locked="1"/g) || []).length;
    const totalSwatches = (modalHtml.match(/class="pcolor-swatch/g) || []).length;
    assert.equal(totalSwatches, 24);
    assert.equal(lockedCount, 18);
    assert.ok(modalHtml.includes('⭐ PREMIUM'));
    assert.ok(!modalHtml.includes('type="color"'));

    // Remover cor ('') sempre é permitido no Free
    const cleared = await ctx.setPatientColor('p1', '', true);
    assert.equal(cleared, true);
    assert.equal(ctx.getPatientColor('p1'), '');
    assert.equal(store[ctx.PATIENT_COLOR_KEY_PREFIX + 'p1'], undefined);
  });

  it('no plano Premium libera todas as 24 cores e propaga para Pacientes, Agenda, Evoluções, Finanças e payload do Drive', async () => {
    const { ctx, store, elements } = buildSandbox();
    ctx.config = {
      usuarioId: 'usr_pro_cor',
      plan: 'pro',
      planBase: 'pro',
      storageMode: 'user_drive',
      scriptUrl: 'https://script.google.com/macros/s/test/exec'
    };
    ctx.patients = [
      { id: 'p1', nome: 'Maria das Graças', nomeFantasia: 'Dona Maria', valorPadrao: '120', arquivado: 'Não', cor: '' },
      { id: 'p2', nome: 'João Carlos', nomeFantasia: 'Seu João', valorPadrao: '130', arquivado: 'Não', cor: '' }
    ];
    ctx.schedules = [
      { id: 's1', pacienteId: 'p1', pacienteNome: 'Maria das Graças', data: '2026-12-10', hora: '09:00', status: 'Agendado', valor: 120 },
      { id: 's2', pacienteId: 'p2', pacienteNome: 'João Carlos', data: '2026-12-10', hora: '10:30', status: 'Realizado', valor: 130 }
    ];
    ctx.entries = [
      { id: 'e1', nome: 'Maria das Graças', data: '2026-12-10', hora: '14:00', valor: 120, status: 'Pendente' }
    ];
    ctx.evolutions = [
      { id: 'ev1', pacienteId: 'p1', pacienteNome: 'Maria das Graças', data: '2026-12-10', hora: '09:00', estadoClinico: 'Boa disposição', condutas: 'Treino de marcha' }
    ];

    ctx.currentMonth = new Date(2026, 11, 1);
    ctx.calMonth = new Date(2026, 11, 1);
    ctx.calSelectedDay = '2026-12-10';
    ctx.agendaMonth = new Date(2026, 11, 1);
    ctx.agendaAnchorDate = '2026-12-10';
    ctx.agendaSelectedDay = '2026-12-10';

    assert.equal(ctx.hasFullPatientColorPalette(), true);
    assert.equal(ctx.getAvailablePatientColorsForPlan().length, 24);

    // Usa uma cor exclusiva Premium (#0D9488 Verde-água) e uma Free (#2563EB Azul)
    await ctx.setPatientColor('p1', '#0D9488', true);
    await ctx.setPatientColor('p2', '#2563EB', true);

    assert.equal(ctx.getPatientColor('p1'), '#0D9488');
    assert.equal(store[ctx.PATIENT_COLOR_KEY_PREFIX + 'p1'], '#0D9488');

    const avHtml = ctx.renderPatientAvatar(ctx.patients[0]);
    assert.ok(avHtml.includes('#0D9488'));
    assert.ok(avHtml.includes('rgba(13,148,136,0.16)'));

    ctx.renderPatientsTab();
    assert.ok(elements.patientsContainer.innerHTML.includes('#0D9488'));
    assert.ok(elements.patientsContainer.innerHTML.includes('#2563EB'));
    assert.ok(!elements.patientsContainer.innerHTML.includes('border-left:4px solid #0D9488'));
    assert.ok(!elements.patientsContainer.innerHTML.includes('border-left:4px solid #2563EB'));
    assert.ok(elements.patientsContainer.innerHTML.includes('Paleta de cores'));

    ctx.setAgendaViewMode('month');
    assert.ok(elements.agendaCalendarGrid.innerHTML.includes('cal-pat-dot'));
    assert.ok(elements.agendaCalendarGrid.innerHTML.includes('#0D9488'));
    assert.ok(elements.agendaCalendarGrid.innerHTML.includes('#2563EB'));

    ctx.agendaSelectedDay = '2026-12-10';
    ctx.setAgendaViewMode('week');
    assert.ok(elements.agendaCalendarGrid.innerHTML.includes('#0D9488'));
    assert.ok(elements.agendaCalendarGrid.innerHTML.includes('#2563EB'));
    assert.ok(!elements.agendaCalendarGrid.innerHTML.includes('border-left:3.5px solid #0D9488'));
    assert.ok(!elements.agendaCalendarGrid.innerHTML.includes('border-left:3.5px solid #2563EB'));

    ctx.agendaAnchorDate = '2026-12-10';
    ctx.setAgendaViewMode('day');
    assert.ok(elements.agendaCalendarGrid.innerHTML.includes('cal-pat-dot'));
    assert.ok(elements.agendaDayList.innerHTML.includes('#0D9488'));
    assert.ok(elements.agendaDayList.innerHTML.includes('#2563EB'));
    assert.ok(!elements.agendaDayList.innerHTML.includes('border-left:4px solid #0D9488'));
    assert.ok(!elements.agendaDayList.innerHTML.includes('border-left:4px solid #2563EB'));

    ctx.renderEvolutionsTab();
    assert.ok(elements.evosFeedContainer.innerHTML.includes('#0D9488'));
    assert.ok(!elements.evosFeedContainer.innerHTML.includes('border-left:4px solid #0D9488'));
    assert.ok(elements.evosFeedContainer.innerHTML.includes('patient-color-dot'));

    ctx.renderList();
    assert.ok(elements.entryList.innerHTML.includes('#0D9488'));
    assert.ok(!elements.entryList.innerHTML.includes('border-left:4px solid #0D9488'));
    ctx.renderWorkCalendar();
    assert.ok(elements.calGrid.innerHTML.includes('cal-pat-dot'));
    assert.ok(elements.calGrid.innerHTML.includes('#0D9488'));
    assert.ok(elements.calDayDetails.innerHTML.includes('#0D9488'));
    assert.ok(!elements.calDayDetails.innerHTML.includes('border-left:3.5px solid #0D9488'));

    // Payload do Google Drive inclui coluna Cor
    const sheetPayload = ctx.buildUserDriveSheetPayload({ pacientes: ctx.patients });
    const pacRange = sheetPayload.find((r) => r.range === 'Pacientes!A1');
    assert.ok(pacRange);
    const corColIdx = pacRange.values[0].indexOf('Cor');
    assert.equal(corColIdx, 29, 'Coluna Cor deve ocupar a 30ª posição (AD)');
    assert.equal(pacRange.values[1][corColIdx], '#0D9488');
    assert.equal(pacRange.values[2][corColIdx], '#2563EB');

    // Modal no Premium mostra 24 cores sem nenhum cadeado
    let modalHtml = '';
    ctx.openModal = (h) => { modalHtml = h; };
    ctx.openPatientColorModal('p1');
    assert.ok(modalHtml.includes('Paleta de cores'));
    assert.ok(modalHtml.includes('Cor selecionada: Verde-água'));
    assert.equal((modalHtml.match(/class="pcolor-swatch/g) || []).length, 24);
    assert.equal(modalHtml.includes('data-pro-locked'), false);
    assert.ok(!modalHtml.includes('type="color"'));
  });

  it('atualiza o modal de Paleta de cores no local sem reabrir o modal (sem piscar)', async () => {
    const { ctx, elements } = buildSandbox();
    ctx.config = {
      usuarioId: 'usr_pro_cor',
      plan: 'pro',
      planBase: 'pro',
      storageMode: 'user_drive',
      scriptUrl: 'https://script.google.com/macros/s/test/exec'
    };
    const makeBtn = (hex) => {
      const cls = new Set();
      return {
        textContent: '',
        getAttribute: (k) => (k === 'data-color' ? hex : null),
        classList: {
          toggle: (c, f) => (f ? cls.add(c) : cls.delete(c)),
          contains: (c) => cls.has(c)
        }
      };
    };
    const btnBlue = makeBtn('#2563EB');
    const btnTeal = makeBtn('#0D9488');
    const clearCls = new Set();
    elements.pColorModalPreview = { innerHTML: '' };
    elements.pColorModalSelectedName = { innerHTML: '' };
    elements.pColorModalPalette = { querySelectorAll: () => [btnBlue, btnTeal] };
    elements.pColorModalClearBtn = {
      classList: {
        toggle: (c, f) => (f ? clearCls.add(c) : clearCls.delete(c)),
        contains: (c) => clearCls.has(c)
      }
    };

    let openModalCalls = 0;
    ctx.openModal = () => { openModalCalls += 1; };
    ctx.patients = [{ id: 'p1', nome: 'Dona Maria', arquivado: 'Não', cor: '' }];

    await ctx.setPatientColor('p1', '#2563EB', true);
    assert.equal(openModalCalls, 0, 'Não deve chamar openModal() ao selecionar cor (evita piscar)');
    assert.ok(elements.pColorModalPreview.innerHTML.includes('#2563EB'));
    assert.ok(elements.pColorModalSelectedName.innerHTML.includes('Azul'));
    assert.equal(btnBlue.classList.contains('active'), true);
    assert.equal(btnBlue.textContent, '✓');
    assert.equal(btnTeal.classList.contains('active'), false);
    assert.equal(clearCls.has('active'), false);

    await ctx.setPatientColor('p1', '', true);
    assert.equal(openModalCalls, 0, 'Não deve chamar openModal() ao remover cor');
    assert.equal(btnBlue.classList.contains('active'), false);
    assert.equal(clearCls.has('active'), true);
    assert.ok(elements.pColorModalSelectedName.innerHTML.includes('Nenhuma cor selecionada'));
  });
});
