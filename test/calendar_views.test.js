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

function buildCalendarSandbox(storageInit = {}) {
  const store = { ...storageInit };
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
      scrollIntoView: () => {}
    };
    elements[id] = el;
    return el;
  };

  [
    'agendaViewBtnMonth', 'agendaViewBtnWeek', 'agendaViewBtnDay',
    'agendaWeekStartBtn', 'agendaToggleScopeBtn', 'agendaMonthLabel',
    'agendaCalPeriodTitle', 'agendaFilterPatient', 'agendaFilterStatus',
    'agendaKpiTotal', 'agendaKpiTotalLabel', 'agendaKpiPending',
    'agendaKpiDone', 'agendaKpiVacation', 'agendaCalSummary',
    'agendaCalendarGrid', 'agendaDayHeader', 'agendaDayList',
    'agendaBirthdayBanner', 'agendaShowNotifsBtn', 'agendaBirthdayTabBadge',
    'agendaKpiCardTotal', 'agendaKpiCardPending', 'agendaKpiCardDone', 'agendaKpiCardVacation'
  ].forEach(makeEl);

  const ctx = {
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
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
    URLSearchParams,
    URL,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }),
    navigator: {},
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
  assert.doesNotThrow(() => new vm.Script(mainScript), 'Sintaxe JS de atendimentos.html deve ser válida');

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
  return { ctx, store, elements };
}

describe('Calendário da Aba Agenda — Mês/Semana/Dia e Início da Semana', () => {
  it('possui controles de Mês/Semana/Dia e configuração do dia inicial na UI', () => {
    for (const marker of [
      'id="agendaViewBtnMonth"',
      'id="agendaViewBtnWeek"',
      'id="agendaViewBtnDay"',
      'id="agendaWeekStartBtn"',
      'id="agendaCalPeriodTitle"',
      'id="agendaCalSummary"',
      'function setAgendaViewMode(',
      'function getCalendarWeekStart(',
      'function openWeekStartSettingsModal(',
      'function renderAgendaWeekCalendar(',
      'function renderAgendaDayStrip('
    ]) {
      assert.ok(htmlSource.includes(marker), `Esperado encontrar ${marker} em atendimentos.html`);
    }
    assert.ok(htmlSource.includes('>Folgas<'));
    assert.ok(htmlSource.includes('Férias / Folgas'));
    assert.ok(!htmlSource.includes('>Ausências<'));
  });

  it('inicia a semana na segunda-feira (1) por padrão e permite domingo (0) ou dia personalizado', () => {
    const { ctx, store } = buildCalendarSandbox();
    assert.equal(ctx.getCalendarWeekStart(), 1);
    assert.deepEqual(Array.from(ctx.getOrderedWeekdays(1, 'short')), ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']);
    assert.deepEqual(Array.from(ctx.getOrderedWeekdays(0, 'short')), ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']);
    assert.deepEqual(Array.from(ctx.getOrderedWeekdays(3, 'short')), ['Qua', 'Qui', 'Sex', 'Sáb', 'Dom', 'Seg', 'Ter']);

    assert.equal(ctx.getMonthLeadingBlanks(2026, 10, 1), 6);
    assert.equal(ctx.getMonthLeadingBlanks(2026, 10, 0), 0);
    assert.equal(ctx.getMonthLeadingBlanks(2026, 10, 3), 4);

    ctx.setCalendarWeekStart(0);
    assert.equal(ctx.getCalendarWeekStart(), 0);
    assert.equal(store[ctx.CAL_WEEK_START_KEY], '0');

    ctx.setCalendarWeekStart(4);
    assert.equal(ctx.getCalendarWeekStart(), 4);
    assert.equal(ctx.getWeekStartRangeShortLabel(4), 'Qui→Qua');
  });

  it('calcula corretamente intervalos semanais (inclusive cruzando meses) e rótulos de período', () => {
    const { ctx } = buildCalendarSandbox();
    const wkMon = ctx.getCalendarWeekRange('2026-11-12', 1);
    assert.equal(wkMon.startIso, '2026-11-09');
    assert.equal(wkMon.endIso, '2026-11-15');
    assert.equal(wkMon.days.length, 7);
    assert.equal(wkMon.days[0].dowUpper, 'SEG');
    assert.equal(wkMon.days[6].dowUpper, 'DOM');

    const wkSun = ctx.getCalendarWeekRange('2026-11-12', 0);
    assert.equal(wkSun.startIso, '2026-11-08');
    assert.equal(wkSun.endIso, '2026-11-14');
    assert.equal(wkSun.days[0].dowUpper, 'DOM');
    assert.equal(wkSun.days[6].dowUpper, 'SÁB');

    const wkCross = ctx.getCalendarWeekRange('2026-12-02', 1);
    assert.equal(wkCross.startIso, '2026-11-30');
    assert.equal(wkCross.endIso, '2026-12-06');

    const lblSame = ctx.formatAgendaPeriodLabel('week', '2026-11-12', new Date(2026, 10, 1), 1);
    assert.match(lblSame, /^9 a 15 de novembro/);
    const lblCross = ctx.formatAgendaPeriodLabel('week', '2026-12-02', new Date(2026, 11, 1), 1);
    assert.match(lblCross, /^30 de nov a 6 de dez/);
  });

  it('filtra atendimentos conforme seleção Mês, Semana e Dia em renderAgendaTab()', () => {
    const { ctx, elements } = buildCalendarSandbox();
    ctx.updateGCalBannerUI = () => {};
    ctx.updateCheckinTabVisibility = () => {};
    ctx.verificarConexaoGCalSilenciosa = () => {};
    ctx.populateAgendaFilters = () => {};
    ctx.renderAgendaBirthdayNotification = () => {};
    ctx.reconcileSchedulesWithEntries = () => {};
    ctx.rebuildFinancialDupIndex = () => {};
    ctx.renderDepartureFromHomeCard = () => '';
    ctx.renderTransitionCardBetweenSchedules = () => '';
    ctx.requestRoutesCalculation = () => {};
    ctx.isFinancialsHidden = () => false;

    ctx.patients = [
      { id: 'p1', nome: 'Ana Maria Silva', valorPadrao: 120 },
      { id: 'p2', nome: 'Bruno Costa', valorPadrao: 150 },
      { id: 'p3', nome: 'Carla Souza', valorPadrao: 130 }
    ];
    ctx.entries = [];
    ctx.schedules = [
      { id: 's1', pacienteId: 'p1', pacienteNome: 'Ana Maria Silva', data: '2026-11-04', hora: '09:00', status: 'Realizado', valor: 120 },
      { id: 's2', pacienteId: 'p1', pacienteNome: 'Ana Maria Silva', data: '2026-11-10', hora: '14:00', status: 'Agendado', valor: 120 },
      { id: 's3', pacienteId: 'p2', pacienteNome: 'Bruno Costa', data: '2026-11-10', hora: '14:00', status: 'Realizado', valor: 150 },
      { id: 's4', pacienteId: 'p3', pacienteNome: 'Carla Souza', data: '2026-11-12', hora: '10:00', status: 'Agendado', valor: 130 },
      { id: 's5', pacienteId: 'p2', pacienteNome: 'Bruno Costa', data: '2026-11-25', hora: '16:00', status: 'Agendado', valor: 150 }
    ];

    ctx.agendaMonth = new Date(2026, 10, 1);
    ctx.agendaAnchorDate = '2026-11-10';
    ctx.agendaSelectedDay = null;
    ctx.setAgendaViewMode('month');
    assert.equal(elements.agendaKpiTotal.textContent, 5);
    assert.ok(elements.agendaCalendarGrid.innerHTML.includes('cal-grid'));
    assert.ok(elements.agendaCalendarGrid.innerHTML.indexOf('>Seg<') < elements.agendaCalendarGrid.innerHTML.indexOf('>Dom<'));
    assert.ok(!elements.agendaDayList.innerHTML.includes('sched-card'));
    assert.ok(!elements.agendaDayList.innerHTML.includes('04/11/2026'));

    ctx.agendaAnchorDate = '2026-11-10';
    ctx.setAgendaViewMode('week');
    assert.equal(elements.agendaKpiTotal.textContent, 3);
    assert.ok(elements.agendaCalendarGrid.innerHTML.includes('cal-week-grid'));
    assert.ok(elements.agendaCalendarGrid.innerHTML.includes('cal-week-group'));
    assert.ok(elements.agendaCalendarGrid.innerHTML.includes('cal-week-free'));
    assert.ok(!elements.agendaDayList.innerHTML.includes('sched-card'));
    assert.ok(!elements.agendaDayList.innerHTML.includes('10/11/2026'));

    ctx.selectAgendaDay('2026-11-10');
    assert.equal(ctx.getAgendaViewMode(), 'day');
    assert.equal(elements.agendaKpiTotal.textContent, 2);
    assert.ok(elements.agendaCalendarGrid.innerHTML.includes('cal-day-strip'));
    assert.ok(elements.agendaDayList.innerHTML.includes('10/11/2026'));
    assert.ok(!elements.agendaDayList.innerHTML.includes('12/11/2026'));
  });

  it('permite configurar separadamente o início do calendário mensal e semanal (padrão segunda nos dois)', () => {
    const { ctx, elements, store } = buildCalendarSandbox();
    ctx.updateGCalBannerUI = () => {};
    ctx.updateCheckinTabVisibility = () => {};
    ctx.verificarConexaoGCalSilenciosa = () => {};
    ctx.populateAgendaFilters = () => {};
    ctx.renderAgendaBirthdayNotification = () => {};
    ctx.reconcileSchedulesWithEntries = () => {};
    ctx.rebuildFinancialDupIndex = () => {};
    ctx.renderDepartureFromHomeCard = () => '';
    ctx.renderTransitionCardBetweenSchedules = () => '';
    ctx.requestRoutesCalculation = () => {};
    ctx.isFinancialsHidden = () => false;

    assert.equal(ctx.getCalendarMonthStart(), 1);
    assert.equal(ctx.getCalendarWeekStart(), 1);

    ctx.setCalendarMonthStart(0);
    assert.equal(ctx.getCalendarMonthStart(), 0);
    assert.equal(ctx.getCalendarWeekStart(), 1);
    assert.equal(store[ctx.CAL_MONTH_START_KEY], '0');

    ctx.agendaMonth = new Date(2026, 10, 1);
    ctx.agendaAnchorDate = '2026-11-10';
    ctx.setAgendaViewMode('month');
    assert.ok(elements.agendaCalendarGrid.innerHTML.indexOf('>Dom<') < elements.agendaCalendarGrid.innerHTML.indexOf('>Seg<'));
    ctx.setAgendaViewMode('week');
    const segIdx = elements.agendaCalendarGrid.innerHTML.indexOf('>SEG<');
    const domIdx = elements.agendaCalendarGrid.innerHTML.indexOf('>DOM<');
    assert.ok(segIdx !== -1 && domIdx !== -1 && segIdx < domIdx);

    ctx.setCalendarWeekStart(5);
    assert.equal(ctx.getCalendarWeekStart(), 5);
    assert.equal(ctx.getCalendarMonthStart(), 0);
  });

  it('detecta evoluções pendentes após check-in e exibe selo, notificação e banner na aba Evoluções', () => {
    const { ctx, elements } = buildCalendarSandbox();
    ctx.updateGCalBannerUI = () => {};
    ctx.updateCheckinTabVisibility = () => {};
    ctx.verificarConexaoGCalSilenciosa = () => {};
    ctx.populateAgendaFilters = () => {};
    ctx.reconcileSchedulesWithEntries = () => {};
    ctx.rebuildFinancialDupIndex = () => {};
    ctx.renderDepartureFromHomeCard = () => '';
    ctx.renderTransitionCardBetweenSchedules = () => '';
    ctx.requestRoutesCalculation = () => '';
    ctx.isFinancialsHidden = () => false;

    const addMockEl = (id) => {
      const classes = new Set();
      elements[id] = {
        id,
        textContent: '',
        innerHTML: '',
        style: {},
        classList: {
          add: (c) => classes.add(c),
          remove: (c) => classes.delete(c),
          toggle: (c, f) => (f === true ? classes.add(c) : f === false ? classes.delete(c) : classes.has(c) ? classes.delete(c) : classes.add(c)),
          contains: (c) => classes.has(c)
        },
        setAttribute: () => {},
        getAttribute: () => null
      };
      return elements[id];
    };
    const tabBadge = addMockEl('evolucoesPendingTabBadge');
    const evoBanner = addMockEl('evoPendingBanner');

    const _now = new Date();
    const todayIso = `${_now.getFullYear()}-${String(_now.getMonth() + 1).padStart(2, '0')}-${String(_now.getDate()).padStart(2, '0')}`;
    ctx.agendaMonth = new Date(_now.getFullYear(), _now.getMonth(), 1);
    ctx.patients = [
      { id: 'p1', nome: 'Ana Silva', valorPadrao: 120 },
      { id: 'p2', nome: 'Bruno Souza', valorPadrao: 150 }
    ];
    ctx.entries = [];
    ctx.schedules = [
      { id: 's1', pacienteId: 'p1', pacienteNome: 'Ana Silva', data: todayIso, hora: '09:00', status: 'Realizado', valor: 120 },
      { id: 's2', pacienteId: 'p2', pacienteNome: 'Bruno Souza', data: todayIso, hora: '10:00', status: 'Realizado', valor: 150 },
      { id: 's3', pacienteId: 'p2', pacienteNome: 'Bruno Souza', data: todayIso, hora: '11:00', status: 'Agendado', valor: 150 }
    ];
    ctx.evolutions = [
      { id: 'e1', pacienteId: 'p2', pacienteNome: 'Bruno Souza', data: todayIso, hora: '10:00', evolucao: 'Sessão normal' }
    ];

    const pendingInfo = ctx.buildPendingEvolutionIdSet(ctx.schedules);
    assert.equal(pendingInfo.pendingIds.s1, true);
    assert.equal(pendingInfo.pendingIds.s2, undefined);
    assert.equal(pendingInfo.pendingIds.s3, undefined);

    const recent = ctx.getRecentPendingEvolutions(30);
    assert.equal(recent.length, 1);
    assert.equal(recent[0].scheduleId, 's1');

    ctx.agendaAnchorDate = todayIso;
    ctx.setAgendaViewMode('day');
    assert.ok(elements.agendaDayList.innerHTML.includes('Sem evolução'));
    assert.ok(!elements.agendaBirthdayBanner.innerHTML.includes('evo-pending-notif-card'));
    assert.ok(evoBanner.innerHTML.includes('evo-pending-notif-card'));
    assert.ok(evoBanner.innerHTML.includes('Expandir lista'));
    assert.equal(tabBadge.textContent, '1');
    ctx.togglePendingEvosExpand();
    assert.ok(evoBanner.innerHTML.includes('Ana Silva'));
    ctx.togglePendingEvosExpand();

    ctx.evolutions.push({ id: 'e2', pacienteId: 'p1', pacienteNome: 'Ana Silva', data: todayIso, hora: '09:00', evolucao: 'Feita' });
    ctx.renderAgendaTab();
    assert.equal(ctx.getRecentPendingEvolutions(30).length, 0);
    assert.ok(!elements.agendaDayList.innerHTML.includes('Sem evolução'));
    assert.ok(!elements.agendaBirthdayBanner.innerHTML.includes('evo-pending-notif-card'));
    assert.equal(evoBanner.innerHTML, '');
    assert.equal(tabBadge.classList.contains('hidden'), true);
    assert.equal(tabBadge.textContent, '');
  });

  it('oculta rotas no Mensal/Semanal, exibe rotas no Diário e monta Rota do Dia no Assistente de Rotas', () => {
    const { ctx, elements } = buildCalendarSandbox();
    ctx.updateGCalBannerUI = () => {};
    ctx.updateCheckinTabVisibility = () => {};
    ctx.verificarConexaoGCalSilenciosa = () => {};
    ctx.populateAgendaFilters = () => {};
    ctx.renderAgendaBirthdayNotification = () => {};
    ctx.reconcileSchedulesWithEntries = () => {};
    ctx.rebuildFinancialDupIndex = () => {};
    ctx.requestRoutesCalculation = () => {};
    ctx.isFinancialsHidden = () => false;
    ctx.getHomeAddress = () => 'Rua Visconde de Inhaúma 500, Ribeirão Preto, SP';

    ctx.patients = [
      { id: 'p1', nome: 'Vinícius Rocha', endereco: 'Rua Maria Cândida 150', bairro: 'Jardim Zara', valorPadrao: 150 },
      { id: 'p2', nome: 'Laura Mendes', endereco: '', bairro: '', valorPadrao: 140 }
    ];
    ctx.entries = [];
    ctx.schedules = [
      { id: 's1', pacienteId: 'p1', pacienteNome: 'Vinícius Rocha', data: '2026-11-10', hora: '07:00', status: 'Agendado', valor: 150 },
      { id: 's2', pacienteId: 'p2', pacienteNome: 'Laura Mendes', data: '2026-11-10', hora: '08:30', status: 'Agendado', valor: 140 }
    ];

    ctx.agendaMonth = new Date(2026, 10, 1);
    ctx.agendaAnchorDate = '2026-11-10';
    ctx.setAgendaViewMode('month');
    assert.ok(!elements.agendaDayList.innerHTML.includes('route-connector'));
    assert.ok(!elements.agendaDayList.innerHTML.includes('sched-card'));

    ctx.setAgendaViewMode('week');
    assert.ok(!elements.agendaDayList.innerHTML.includes('route-connector'));
    assert.ok(!elements.agendaDayList.innerHTML.includes('sched-card'));

    ctx.selectAgendaDay('2026-11-10');
    assert.equal(ctx.getAgendaViewMode(), 'day');
    assert.ok(elements.agendaDayList.innerHTML.includes('route-connector'));
    assert.ok(elements.agendaDayList.innerHTML.includes('sched-card'));

    let capturedModal = '';
    ctx.openModal = (h) => { capturedModal = h; };
    const makeSimpleEl = (id, val = '') => {
      elements[id] = { id, value: val, textContent: '', innerHTML: '', className: '', style: {} };
      return elements[id];
    };
    makeSimpleEl('routeModeBtnDay');
    makeSimpleEl('routeModeBtnSim');
    makeSimpleEl('routeDayPanel');
    makeSimpleEl('routeSimPanel');
    makeSimpleEl('simDayRouteDate', '2026-11-10');
    const dayBox = makeSimpleEl('simDayResultBox');

    ctx.openRouteSimulatorModal('', 'day', '2026-11-10');
    assert.ok(capturedModal.includes('routeModeBtnDay'));
    assert.ok(capturedModal.includes('simDayRouteDate'));
    assert.equal(dayBox.innerHTML.includes('Laura Mendes'), true);
    assert.equal(dayBox.innerHTML.includes('Falta cadastrar endereço'), true);

    const planBefore = ctx.buildDayRoutePlan('2026-11-10');
    assert.equal(planBefore.dayActive.length, 2);
    assert.equal(planBefore.missingAddressPatients.length, 1);
    assert.ok(planBefore.mapsAllUrl.includes('google.com/maps/dir'));

    ctx.patients[1].endereco = 'Av. Independência 2000';
    ctx.patients[1].bairro = 'Alto da Boa Vista';
    ctx.runDayRouteAssistant(true);
    const planAfter = ctx.buildDayRoutePlan('2026-11-10');
    assert.equal(planAfter.missingAddressPatients.length, 0);
    assert.ok(dayBox.innerHTML.includes('Rota Completa no Maps'));
    assert.ok(!dayBox.innerHTML.includes('Falta cadastrar endereço'));
  });

  it('apresenta notificação de evoluções pendentes recolhida por padrão, expande toda a lista e exclui definitivamente ao concluir após confirmação', () => {
    const { ctx, elements, store } = buildCalendarSandbox();
    ctx.updateGCalBannerUI = () => {};
    ctx.updateCheckinTabVisibility = () => {};
    ctx.verificarConexaoGCalSilenciosa = () => {};
    ctx.populateAgendaFilters = () => {};
    ctx.reconcileSchedulesWithEntries = () => {};
    ctx.rebuildFinancialDupIndex = () => {};
    ctx.requestRoutesCalculation = () => {};
    ctx.isFinancialsHidden = () => false;

    const addMockEl = (id) => {
      const classes = new Set();
      elements[id] = {
        id,
        textContent: '',
        innerHTML: '',
        style: {},
        classList: {
          add: (c) => classes.add(c),
          remove: (c) => classes.delete(c),
          toggle: (c, f) => (f === true ? classes.add(c) : f === false ? classes.delete(c) : classes.has(c) ? classes.delete(c) : classes.add(c)),
          contains: (c) => classes.has(c)
        },
        setAttribute: () => {},
        getAttribute: () => null
      };
      return elements[id];
    };
    const tabBadge = addMockEl('evolucoesPendingTabBadge');
    const evoBanner = addMockEl('evoPendingBanner');

    const _now = new Date();
    const todayIso = `${_now.getFullYear()}-${String(_now.getMonth() + 1).padStart(2, '0')}-${String(_now.getDate()).padStart(2, '0')}`;
    ctx.agendaMonth = new Date(_now.getFullYear(), _now.getMonth(), 1);

    ctx.patients = Array.from({ length: 7 }, (_, idx) => ({
      id: `p${idx + 1}`,
      nome: `Paciente Pendente ${idx + 1}`,
      valorPadrao: 120
    }));
    ctx.entries = [];
    ctx.evolutions = [];
    ctx.schedules = ctx.patients.map((p, idx) => ({
      id: `s${idx + 1}`,
      pacienteId: p.id,
      pacienteNome: p.nome,
      data: todayIso,
      hora: `${String(8 + idx).padStart(2, '0')}:00`,
      status: 'Realizado',
      valor: 120
    }));

    ctx.renderAgendaTab();
    assert.ok(!elements.agendaBirthdayBanner.innerHTML.includes('evo-pending-notif-card'));
    assert.ok(evoBanner.innerHTML.includes('evo-pending-notif-card'));
    assert.ok(evoBanner.innerHTML.includes('Expandir lista'));
    assert.ok(!evoBanner.innerHTML.includes('evo-pending-notif-item'));
    assert.equal(tabBadge.textContent, '7');

    ctx.togglePendingEvosExpand();
    assert.ok(evoBanner.innerHTML.includes('Recolher'));
    for (let i = 1; i <= 7; i++) {
      assert.ok(evoBanner.innerHTML.includes(`Paciente Pendente ${i}`));
    }
    assert.ok(evoBanner.innerHTML.includes('Concluir'));

    let confirmHtml = '';
    let closedModal = false;
    ctx.openModal = (h) => { confirmHtml = h; };
    ctx.closeModal = () => { closedModal = true; };
    ctx.showToast = () => {};

    ctx.requestCompletePendingEvolution({
      scheduleId: 's1',
      patientId: 'p1',
      displayName: 'Paciente Pendente 1',
      data: todayIso,
      hora: '08:00'
    });
    assert.ok(confirmHtml.includes('Tem certeza'));
    assert.ok(confirmHtml.includes('confirmCompletePendingEvoBtn'));
    assert.equal(ctx.getRecentPendingEvolutions(30).length, 7);

    ctx.finalizeCompletePendingEvolution();
    assert.equal(closedModal, true);
    assert.equal(ctx.getRecentPendingEvolutions(30).length, 6);
    assert.equal(tabBadge.textContent, '6');
    assert.ok(!elements.agendaBirthdayBanner.innerHTML.includes('Paciente Pendente 1'));
    assert.ok(!evoBanner.innerHTML.includes('Paciente Pendente 1'));
    assert.ok(store[ctx.PENDING_EVO_COMPLETED_KEY].includes('s1'));
  });

  it('no calendário mensal exibe apenas os pacientes do dia atual (hoje), sem rotas e sem outros dias', () => {
    const { ctx, elements } = buildCalendarSandbox();
    ctx.updateGCalBannerUI = () => {};
    ctx.updateCheckinTabVisibility = () => {};
    ctx.verificarConexaoGCalSilenciosa = () => {};
    ctx.populateAgendaFilters = () => {};
    ctx.renderAgendaBirthdayNotification = () => {};
    ctx.reconcileSchedulesWithEntries = () => {};
    ctx.rebuildFinancialDupIndex = () => {};
    ctx.requestRoutesCalculation = () => {};
    ctx.isFinancialsHidden = () => false;
    ctx.getHomeAddress = () => 'Rua Visconde de Inhaúma 500, Ribeirão Preto, SP';

    const _now = new Date();
    const ym = `${_now.getFullYear()}-${String(_now.getMonth() + 1).padStart(2, '0')}`;
    const todayIso = `${ym}-${String(_now.getDate()).padStart(2, '0')}`;
    const otherDay = _now.getDate() === 1 ? '02' : '01';
    const otherIso = `${ym}-${otherDay}`;

    ctx.patients = [
      { id: 'p1', nome: 'Paciente Hoje Silva', endereco: 'Rua A 100', bairro: 'Centro', valorPadrao: 120 },
      { id: 'p2', nome: 'Paciente Outro Dia', endereco: 'Rua B 200', bairro: 'Sumaré', valorPadrao: 120 }
    ];
    ctx.entries = [];
    ctx.schedules = [
      { id: 'sh', pacienteId: 'p1', pacienteNome: 'Paciente Hoje Silva', data: todayIso, hora: '09:00', status: 'Agendado', valor: 120 },
      { id: 'so', pacienteId: 'p2', pacienteNome: 'Paciente Outro Dia', data: otherIso, hora: '10:00', status: 'Agendado', valor: 120 }
    ];

    ctx.agendaMonth = new Date(_now.getFullYear(), _now.getMonth(), 1);
    ctx.agendaAnchorDate = todayIso;
    ctx.setAgendaViewMode('month');

    assert.ok(elements.agendaDayHeader.innerHTML.includes('Pacientes de hoje'));
    assert.ok(elements.agendaDayList.innerHTML.includes('Paciente Hoje Silva'));
    assert.ok(!elements.agendaDayList.innerHTML.includes('Paciente Outro Dia'));
    assert.ok(!elements.agendaDayList.innerHTML.includes('route-connector'));
  });
});
