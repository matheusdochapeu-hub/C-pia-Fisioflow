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
      focus: () => {},
      scrollIntoView: () => {}
    };
    elements[id] = el;
    return el;
  };

  [
    'modalHost', 'cancelScheduleReasonInput',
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
    'agendaKpiCardDone', 'agendaKpiCardVacation'
  ].forEach(makeEl);

  let confirmCalls = [];
  let confirmResult = true;
  let lastModalHtml = '';
  let postActions = [];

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
    sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    confirm: (msg) => { confirmCalls.push(String(msg)); return confirmResult; },
    alert: () => {},
    document: {
      getElementById: (id) => elements[id] || null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      body: { classList: { add: () => {}, remove: () => {} } }
    },
    window: { addEventListener: () => {}, innerWidth: 420, location: { href: 'http://localhost/', search: '', hash: '' }, matchMedia: () => ({ matches: false }) }
  };
  ctx.window.document = ctx.document;
  ctx.window.localStorage = ctx.localStorage;
  ctx.self = ctx;

  const mainScript = extractMainScript(htmlSource);
  assert.doesNotThrow(() => new vm.Script(mainScript), 'Sintaxe JS deve ser válida');

  const safeScript = mainScript
    .replace(/window\.addEventListener\s*\(/g, '(function(){})(')
    .replace(/document\.addEventListener\s*\(/g, '(function(){})(')
    .replace(/\b(initApp|boot|init|verificarModoDev)\s*\(\s*\)\s*;/g, '')
    .replace(/\bcontabilizarAcesso\s*\([^)]*\)\s*;/g, '');
  vm.createContext(ctx);
  vm.runInContext(safeScript, ctx);

  ctx.showToast = () => {};
  ctx.openModal = (h) => { lastModalHtml = String(h || ''); };
  ctx.closeModal = () => {};
  ctx.postAction = async (payload) => { postActions.push(payload); return { ok: true }; };
  ctx.populateAgendaFilters = () => {};
  ctx.renderAgendaBirthdayNotification = () => {};
  ctx.renderPendingEvolutionsBanner = () => {};
  ctx.reconcileSchedulesWithEntries = () => {};
  ctx.renderDepartureFromHomeCard = () => '';
  ctx.renderTransitionCardBetweenSchedules = () => '';
  ctx.requestRoutesCalculation = () => {};
  ctx.renderPatientsTab = () => {};
  ctx.renderList = () => {};
  if (typeof ctx.deleteDirectGCalEvent === 'function') ctx.deleteDirectGCalEvent = async () => {};
  if (typeof ctx.createDirectGCalEvent === 'function') ctx.createDirectGCalEvent = async () => '';

  return {
    ctx,
    elements,
    getConfirmCalls: () => confirmCalls,
    setConfirmResult: (v) => { confirmResult = v; },
    getLastModalHtml: () => lastModalHtml,
    getPostActions: () => postActions
  };
}

describe('Reagendar, Cancelar (mostarda + métricas + motivo opcional) e Excluir', () => {
  it('substituiu Remarcar por Reagendar na interface e não aplicou taxa de cancelamento', () => {
    assert.ok(!htmlSource.includes('✎ Remarcar'), 'Não deve restar botão ✎ Remarcar');
    assert.ok(!htmlSource.includes('Remarcar / Editar Agendamento'), 'Título do modal deve usar Reagendar');
    assert.ok(htmlSource.includes('✎ Reagendar'), 'Deve exibir botão ✎ Reagendar');
    assert.ok(htmlSource.includes('Reagendar / Editar Agendamento'), 'Modal deve exibir Reagendar / Editar Agendamento');
    assert.ok(!htmlSource.includes('taxaCancelamento'), 'Taxa de cancelamento futura não deve estar aplicada no app');
    assert.ok(!htmlSource.includes('Taxa de Cancelamento'), 'UI de taxa de cancelamento não deve estar aplicada no app');
  });

  it('ordena botões do card Agendado com Reagendar abaixo de Google Agenda, Cancelar mostarda e Excluir vermelho', () => {
    const { ctx, elements } = buildSandbox();
    ctx.patients = [
      { id: 'p1', nome: 'Sebastião', valorPadrao: 100, arquivado: 'Não', cor: '#2563EB' }
    ];
    ctx.schedules = [
      { id: 'sc1', pacienteId: 'p1', pacienteNome: 'Sebastião', data: '2026-12-30', hora: '08:00', duracaoMin: 50, valor: 100, status: 'Agendado', observacao: '' }
    ];
    ctx.agendaMonth = new Date(2026, 11, 1);
    ctx.agendaAnchorDate = '2026-12-30';
    ctx.agendaSelectedDay = '2026-12-30';
    ctx.setAgendaViewMode('day');

    const html = elements.agendaDayList.innerHTML;
    const idxGCal = html.indexOf('📅 Google Agenda');
    const idxReag = html.indexOf('✎ Reagendar');
    const idxCanc = html.indexOf('✕ Cancelar');
    const idxExcl = html.indexOf('🗑 Excluir');

    assert.ok(idxGCal > -1 && idxReag > -1 && idxCanc > -1 && idxExcl > -1, 'Todos os 4 botões devem aparecer no card Agendado');
    assert.ok(idxGCal < idxReag, 'Reagendar deve aparecer abaixo de Google Agenda');
    assert.ok(idxReag < idxCanc, 'Reagendar deve aparecer próximo/acima de Cancelar');
    assert.ok(idxCanc < idxExcl, 'Excluir deve aparecer após Cancelar');
    assert.ok(html.includes('class="btn small accent"') && html.includes("openCancelScheduleModal('sc1')"), 'Cancelar deve usar classe accent (mostarda) e abrir modal de cancelamento');
    assert.ok(html.includes('class="btn small danger"') && html.includes("deleteSchedule('sc1')"), 'Excluir deve usar classe danger (vermelho) e chamar deleteSchedule');
  });

  it('cancela com motivo opcional e sem motivo, gera métricas mensais/anuais e atualiza relatórios', async () => {
    const { ctx, elements, getLastModalHtml, getPostActions } = buildSandbox();
    ctx.patients = [
      { id: 'p1', nome: 'Sebastião', valorPadrao: 100, arquivado: 'Não', cor: '#2563EB' }
    ];
    ctx.schedules = [
      { id: 'sc_jan', pacienteId: 'p1', pacienteNome: 'Sebastião', data: '2026-01-10', hora: '09:00', valor: 100, status: 'Cancelado', observacao: '[Cancelamento] Viagem' },
      { id: 'sc_dec1', pacienteId: 'p1', pacienteNome: 'Sebastião', data: '2026-12-10', hora: '08:00', valor: 100, status: 'Agendado', observacao: 'Obs original', calendarEventId: 'ev_1' },
      { id: 'sc_dec2', pacienteId: 'p1', pacienteNome: 'Sebastião', data: '2026-12-15', hora: '08:00', valor: 100, status: 'Agendado', observacao: '', calendarEventId: 'ev_2' }
    ];

    ctx.openCancelScheduleModal('sc_dec1');
    const modalHtml = getLastModalHtml();
    assert.ok(modalHtml.includes('Motivo do cancelamento (opcional)'), 'Modal deve informar que o motivo é opcional');
    assert.ok(modalHtml.includes('0</strong> cancelamento(s) em Dezembro'), 'Modal deve exibir contagem mensal prévia');
    assert.ok(modalHtml.includes('1</strong> em 2026'), 'Modal deve exibir contagem anual prévia');

    elements.cancelScheduleReasonInput.value = 'Indisposição / Saúde';
    await ctx.submitCancelScheduleModal('sc_dec1');

    assert.equal(ctx.schedules[1].status, 'Cancelado');
    assert.equal(ctx.extractCancellationReason(ctx.schedules[1]), 'Indisposição / Saúde');
    assert.equal(ctx.schedules[1].observacao, '[Cancelamento] Indisposição / Saúde | Obs original');
    assert.equal(getPostActions()[0].calendarEventId, 'ev_1', 'Deve enviar calendarEventId anterior para remoção no Google Agenda');

    elements.cancelScheduleReasonInput.value = '';
    await ctx.submitCancelScheduleModal('sc_dec2');

    assert.equal(ctx.schedules[2].status, 'Cancelado');
    assert.equal(ctx.extractCancellationReason(ctx.schedules[2]), '');

    const stats = ctx.getPatientCancellationStats(ctx.patients[0], 2026, 11);
    assert.equal(stats.monthCount, 2, 'Deve contabilizar 2 cancelamentos em Dezembro/2026');
    assert.equal(stats.yearCount, 3, 'Deve contabilizar 3 cancelamentos no ano de 2026');

    const repHtml = ctx.renderReportCancellationMetricsHtml(2026, '11', false, '••••');
    assert.ok(repHtml.includes('Métricas de Cancelamentos (Dezembro/2026)'), 'Deve renderizar seção de cancelamentos no relatório financeiro');
    assert.ok(repHtml.includes('2 em Dez'), 'Deve mostrar total mensal do paciente');
    assert.ok(repHtml.includes('3 em 2026'), 'Deve mostrar total anual do paciente');
    assert.ok(repHtml.includes('Indisposição / Saúde'), 'Deve exibir motivo informado');
    assert.ok(repHtml.includes('Sem motivo informado'), 'Deve lidar com cancelamento sem motivo');

    ctx.pFinSelectedYear = 2026;
    ctx.pFinSelectedMonth = 11;
    const patBoxHtml = ctx.renderPatientCancellationSummaryBox(ctx.patients[0]);
    assert.ok(patBoxHtml.includes('<strong>2</strong> em Dezembro') && patBoxHtml.includes('<strong>3</strong> em 2026'));

    await ctx.reactivateScheduleStatus('sc_dec1');
    assert.equal(ctx.schedules[1].status, 'Agendado');
    assert.equal(ctx.schedules[1].observacao, 'Obs original');
    const statsAfter = ctx.getPatientCancellationStats(ctx.patients[0], 2026, 11);
    assert.equal(statsAfter.monthCount, 1);
    assert.equal(statsAfter.yearCount, 2);
  });

  it('botão Excluir sempre solicita confirmação e não contabiliza nas métricas de cancelamento', async () => {
    const { ctx, getConfirmCalls, setConfirmResult } = buildSandbox();
    ctx.patients = [
      { id: 'p1', nome: 'Sebastião', valorPadrao: 100, arquivado: 'Não' }
    ];
    ctx.schedules = [
      { id: 'sc_err', pacienteId: 'p1', pacienteNome: 'Sebastião', data: '2026-12-20', hora: '10:00', valor: 100, status: 'Agendado', observacao: '' }
    ];

    setConfirmResult(false);
    await ctx.deleteSchedule('sc_err');
    assert.equal(getConfirmCalls().length, 1, 'Excluir deve sempre pedir confirmação');
    assert.equal(ctx.schedules.length, 1, 'Se não confirmado, agendamento permanece');

    setConfirmResult(true);
    await ctx.deleteSchedule('sc_err');
    assert.equal(getConfirmCalls().length, 2);
    assert.equal(ctx.schedules.length, 0, 'Agendamento deve ser removido após confirmação');
    const stats = ctx.getPatientCancellationStats(ctx.patients[0], 2026, 11);
    assert.equal(stats.monthCount, 0, 'Exclusão por erro não deve contar como cancelamento no mês');
    assert.equal(stats.yearCount, 0, 'Exclusão por erro não deve contar como cancelamento no ano');
  });
});
