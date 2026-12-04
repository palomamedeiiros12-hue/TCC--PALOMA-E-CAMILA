(() => {
  'use strict';

  const USERS_KEY = 'vidaPratica.users.v1';
  const DATA_PREFIX = 'vidaPratica.data.v1.';
  const $ = (selector, parent = document) => parent.querySelector(selector);
  const $$ = (selector, parent = document) => [...parent.querySelectorAll(selector)];
  const landing = $('#landing');
  const app = $('#app');
  const overlay = $('#authOverlay');
  const formOverlay = $('#formOverlay');
  const toastRegion = $('#toastRegion');
  const state = { email: '', data: emptyData(), taskFilter: 'all', financeFilter: 'all', authMode: 'login', formType: '', editId: '', viewHistory: [] };

  function emptyData() {
    return { tasks: [], transactions: [], goals: [], openingBalance: 0, openingBalanceDate: '', preferences: { weekStartsOn: 'monday' } };
  }

  function parseStored(key, fallback) {
    try {
      const stored = localStorage.getItem(key);
      return stored ? JSON.parse(stored) : fallback;
    } catch (error) {
      console.error(`Não foi possível ler os dados locais (${key}).`, error);
      return fallback;
    }
  }

  function users() {
    const result = parseStored(USERS_KEY, []);
    return Array.isArray(result) ? result : [];
  }

  function dataKey(email = state.email) {
    return DATA_PREFIX + encodeURIComponent(email.toLowerCase());
  }

  function persistData() {
    try {
      localStorage.setItem(dataKey(), JSON.stringify(state.data));
      renderDashboard();
    } catch (error) {
      console.error('Não foi possível salvar os dados locais.', error);
      showToast('Não foi possível salvar. Verifique o espaço disponível no navegador.', true);
    }
  }

  function loadData(email) {
    const saved = parseStored(dataKey(email), emptyData());
    state.data = {
      tasks: Array.isArray(saved.tasks) ? saved.tasks : [],
      transactions: Array.isArray(saved.transactions) ? saved.transactions : [],
      goals: Array.isArray(saved.goals) ? saved.goals : [],
      openingBalance: Number.isFinite(Number(saved.openingBalance)) && Number(saved.openingBalance) >= 0 ? Number(saved.openingBalance) : 0,
      openingBalanceDate: typeof saved.openingBalanceDate === 'string' ? saved.openingBalanceDate : '',
      preferences: saved.preferences && typeof saved.preferences === 'object' ? saved.preferences : emptyData().preferences
    };
  }

  function showToast(message, isError = false) {
    const toast = document.createElement('div');
    toast.className = `toast${isError ? ' error' : ''}`;
    toast.textContent = message;
    toastRegion.append(toast);
    window.setTimeout(() => toast.remove(), 3500);
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
  }

  function newId() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function localDate(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function formatDate(value, options = { day: '2-digit', month: 'short' }) {
    if (!value) return 'Sem data';
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return new Intl.DateTimeFormat('pt-BR', options).format(date);
  }

  function currency(value) {
    return Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function parseMoney(value) {
    let normalized = String(value ?? '').trim().replace(/\s|R\$/gi, '');
    if (!normalized) return NaN;
    if (normalized.includes(',')) {
      normalized = normalized.replace(/\./g, '').replace(',', '.');
    } else if (/^\d{1,3}(?:\.\d{3})+$/.test(normalized)) {
      normalized = normalized.replace(/\./g, '');
    }
    if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return NaN;
    const amount = Number(normalized);
    return Number.isFinite(amount) ? amount : NaN;
  }

  function moneyInput(value) {
    return escapeHtml(Number(value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  }

  function getTotals() {
    const income = state.data.transactions.filter(item => item.type === 'income').reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const expenses = state.data.transactions.filter(item => item.type === 'expense').reduce((sum, item) => sum + Number(item.amount || 0), 0);
    return { income, expenses, balance: Number(state.data.openingBalance || 0) + income - expenses };
  }

  function openAuth(mode) {
    state.authMode = mode;
    $('#authTitle').textContent = mode === 'register' ? 'Comece por você.' : 'Que bom ter você aqui.';
    $('#authIntro').textContent = mode === 'register'
      ? 'Crie um acesso demonstrativo neste navegador.'
      : 'Entre na sua conta demonstrativa para continuar.';
    $('#nameField').hidden = mode !== 'register';
    $('#confirmField').hidden = mode !== 'register';
    $('#authName').required = mode === 'register';
    $('#authConfirm').required = mode === 'register';
    $('#authPassword').autocomplete = mode === 'register' ? 'new-password' : 'current-password';
    $('#authSubmit').innerHTML = mode === 'register' ? 'Criar conta <span aria-hidden="true">→</span>' : 'Entrar <span aria-hidden="true">→</span>';
    $('#authSwitch').innerHTML = mode === 'register'
      ? 'Já tem uma conta? <button type="button" data-auth-switch="login">Entrar</button>'
      : 'Ainda não tem uma conta? <button type="button" data-auth-switch="register">Criar conta</button>';
    $('#authMessage').textContent = '';
    overlay.hidden = false;
    $('#authEmail').focus();
    $('#siteNav').classList.remove('open');
    $('#landingMenuToggle').setAttribute('aria-expanded', 'false');
  }

  function closeAuth() {
    overlay.hidden = true;
    $('#authForm').reset();
  }

  function signIn(email, name) {
    state.email = email.toLowerCase();
    state.viewHistory = [];
    loadData(state.email);
    landing.hidden = true;
    app.hidden = false;
    $('#sidebarUserName').textContent = name;
    $('#settingsUser').textContent = `${name} · ${state.email}`;
    const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toLocaleUpperCase('pt-BR');
    $('#userAvatar').textContent = initials;
    $('#topbarAvatar').textContent = initials;
    $('#welcomeName').textContent = name.trim().split(/\s+/)[0];
    $('#todayLabel').textContent = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date());
    closeAuth();
    showView('dashboard');
    renderAll();
  }

  $('#authForm').addEventListener('submit', event => {
    event.preventDefault();
    const email = $('#authEmail').value.trim().toLowerCase();
    const password = $('#authPassword').value;
    const message = $('#authMessage');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      message.textContent = 'Informe um endereço de e-mail válido.';
      return;
    }
    if (password.length < 6) {
      message.textContent = 'A senha precisa ter pelo menos 6 caracteres.';
      return;
    }
    const accountList = users();
    if (state.authMode === 'register') {
      const name = $('#authName').value.trim();
      if (name.length < 2) {
        message.textContent = 'Informe seu nome completo.';
        return;
      }
      if (password !== $('#authConfirm').value) {
        message.textContent = 'As senhas não correspondem.';
        return;
      }
      if (accountList.some(account => account.email === email)) {
        message.textContent = 'Já existe um cadastro para este e-mail. Entre na sua conta.';
        return;
      }
      accountList.push({ name, email, password });
      try {
        localStorage.setItem(USERS_KEY, JSON.stringify(accountList));
        localStorage.setItem(DATA_PREFIX + encodeURIComponent(email), JSON.stringify(emptyData()));
      } catch (error) {
        console.error('Não foi possível criar o cadastro local.', error);
        message.textContent = 'Não foi possível salvar. Verifique o espaço disponível no navegador.';
        return;
      }
      signIn(email, name);
      showToast('Conta demonstrativa criada. Seus dados ficam neste navegador.');
      return;
    }
    const account = accountList.find(item => item.email === email && item.password === password);
    if (!account) {
      message.textContent = 'E-mail ou senha incorretos. O acesso é válido somente neste navegador.';
      return;
    }
    signIn(account.email, account.name);
  });

  function showView(name, { recordHistory = true } = {}) {
    if (!state.email) return;
    const titles = { dashboard: 'Início', routine: 'Minha Rotina', finances: 'Finanças', goals: 'Minhas Metas', education: 'Educação Financeira', settings: 'Configurações' };
    const activePanel = $('.view-panel.active');
    const currentView = activePanel?.id.replace('view-', '');
    if (recordHistory && currentView && currentView !== name) state.viewHistory.push(currentView);
    $$('.view-panel').forEach(panel => panel.classList.toggle('active', panel.id === `view-${name}`));
    $$('.side-link[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === name));
    $('#pageTitle').textContent = titles[name] || titles.dashboard;
    closeSidebar();
    if (name === 'routine') renderTasks();
    if (name === 'finances') renderTransactions();
    if (name === 'goals') renderGoals();
  }

  function renderAll() {
    renderDashboard();
    renderTasks();
    renderTransactions();
    renderGoals();
    renderEducation();
    $('#settingsUser').textContent = `${users().find(item => item.email === state.email)?.name || 'Usuário'} · ${state.email}`;
  }

  function renderDashboard() {
    if (!state.email) return;
    const totals = getTotals();
    $('#statBalance').textContent = currency(totals.balance);
    $('#statIncome').textContent = currency(totals.income);
    $('#statExpenses').textContent = currency(totals.expenses);
    const pending = state.data.tasks.filter(task => !task.completed).length;
    $('#statTasks').textContent = String(pending);
    $('#tasksCaption').textContent = pending === 1 ? 'Um passo de cada vez' : 'Pequenos passos contam';
    $('#balanceCaption').textContent = totals.balance < 0 ? 'Acompanhe suas despesas' : 'Seu resumo financeiro';
    renderWeeklyList();
    renderDashboardGoals();
    renderMonthlyChart();
    const tips = [
      'Anote suas despesas assim que acontecerem. A clareza começa com pequenos registros.',
      'Reserve alguns minutos no fim do dia para planejar suas prioridades de amanhã.',
      'Antes de comprar, pergunte a si: preciso disso agora ou posso planejar melhor?',
      'Uma meta fica mais leve quando você a divide em etapas pequenas e alcançáveis.',
      'Olhe para o seu orçamento sem culpa: entender é o primeiro passo para escolher.',
      'Tente guardar um valor que caiba no seu mês, mesmo que seja pouco.',
      'Dê espaço para descanso na sua semana. Produtividade também precisa de equilíbrio.'
    ];
    $('#dailyTip').textContent = tips[new Date().getDay()];
  }

  function renderWeeklyList() {
    const today = new Date();
    const dates = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + index);
      return { key: localDate(date), date };
    });
    const tasks = [...state.data.tasks].sort((a, b) => a.date.localeCompare(b.date));
    const todayKey = localDate();
    const list = $('#weeklyList');
    const entries = dates.flatMap(({ key, date }) => {
      const dayTasks = tasks.filter(task => task.date === key);
      return dayTasks.slice(0, 2).map(task => `
        <div class="weekly-row${key === todayKey ? ' today' : ''}">
          <div class="weekly-date"><small>${key === todayKey ? 'hoje' : new Intl.DateTimeFormat('pt-BR', { weekday: 'short' }).format(date).replace('.', '')}</small><strong>${date.getDate()}</strong></div>
          <div class="weekly-task"><strong>${escapeHtml(task.title)}</strong><small>${escapeHtml(task.description || 'Tarefa planejada')}</small></div>
          <span class="task-status${task.completed ? '' : ' pending'}">${task.completed ? 'Concluída' : 'Pendente'}</span>
        </div>`);
    });
    list.innerHTML = entries.length ? entries.slice(0, 5).join('') : '<div class="empty-inline">Sua semana está livre por aqui. Aproveite para planejar um próximo passo.</div>';
  }

  function renderDashboardGoals() {
    const active = state.data.goals.filter(goal => !goal.completed).slice(0, 3);
    const container = $('#dashboardGoals');
    if (!active.length) {
      container.innerHTML = '<div class="goal-summary-empty">Seus objetivos começam com uma ideia.<br>Que tal criar sua primeira meta?</div>';
      return;
    }
    container.innerHTML = active.map(goal => {
      const progress = goalProgress(goal);
      return `<div class="goal-summary-item"><div class="goal-summary-top"><span>${escapeHtml(goal.title)}</span><span>${progress}%</span></div><div class="progress-track"><i style="width:${progress}%"></i></div></div>`;
    }).join('');
  }

  function renderMonthlyChart() {
    const now = new Date();
    const months = Array.from({ length: 6 }, (_, index) => new Date(now.getFullYear(), now.getMonth() - 5 + index, 1));
    const values = months.map(month => {
      const monthKey = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
      const entries = state.data.transactions.filter(item => item.date.startsWith(monthKey));
      return {
        month,
        income: entries.filter(item => item.type === 'income').reduce((sum, item) => sum + Number(item.amount || 0), 0),
        expenses: entries.filter(item => item.type === 'expense').reduce((sum, item) => sum + Number(item.amount || 0), 0)
      };
    });
    const maximum = Math.max(1, ...values.flatMap(item => [item.income, item.expenses]));
    $('#monthlyChart').innerHTML = values.map(item => {
      const incomeHeight = item.income ? Math.max(4, item.income / maximum * 100) : 1;
      const expenseHeight = item.expenses ? Math.max(4, item.expenses / maximum * 100) : 1;
      const label = new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(item.month).replace('.', '');
      return `<div class="chart-month" aria-label="${escapeHtml(label)}: receitas ${escapeHtml(currency(item.income))}, despesas ${escapeHtml(currency(item.expenses))}"><div class="chart-bars"><i class="chart-bar" style="height:${incomeHeight}%" title="Receitas: ${escapeHtml(currency(item.income))}"></i><i class="chart-bar expense" style="height:${expenseHeight}%" title="Despesas: ${escapeHtml(currency(item.expenses))}"></i></div><span class="chart-month-label">${escapeHtml(label)}</span></div>`;
    }).join('');
  }

  function taskSort(a, b) {
    return a.date.localeCompare(b.date) || Number(a.completed) - Number(b.completed);
  }

  function renderTasks() {
    const today = localDate();
    const start = new Date();
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
    const weekTasks = state.data.tasks.filter(task => {
      const taskDate = new Date(`${task.date}T00:00:00`);
      return taskDate >= new Date(start.getFullYear(), start.getMonth(), start.getDate()) && taskDate <= end;
    });
    const weekDone = weekTasks.filter(task => task.completed).length;
    $('#routineWeekCount').textContent = `${weekTasks.length} ${weekTasks.length === 1 ? 'tarefa' : 'tarefas'}`;
    $('#routineDoneCount').textContent = `${weekDone} de ${weekTasks.length}`;
    $('#routinePendingCount').textContent = `${weekTasks.length - weekDone} ${weekTasks.length - weekDone === 1 ? 'tarefa' : 'tarefas'}`;
    const filtered = state.data.tasks.filter(task => state.taskFilter === 'all' || (state.taskFilter === 'done' ? task.completed : !task.completed)).sort(taskSort);
    $('#taskList').innerHTML = filtered.length ? filtered.map(task => `
      <article class="routine-task${task.completed ? ' completed' : ''}">
        <input class="task-checkbox" type="checkbox" aria-label="Marcar ${escapeHtml(task.title)} como concluída" data-toggle-task="${escapeHtml(task.id)}" ${task.completed ? 'checked' : ''}>
        <div class="routine-task-info"><strong>${escapeHtml(task.title)}</strong><p>${escapeHtml(task.description || 'Sem descrição')}</p></div>
        <span class="routine-task-date">${task.date === today ? 'Hoje' : escapeHtml(formatDate(task.date, { day: '2-digit', month: 'short', year: 'numeric' }))}</span>
        <div class="routine-task-actions"><button class="icon-button" data-edit-task="${escapeHtml(task.id)}" aria-label="Editar tarefa">✎</button><button class="icon-button delete" data-delete-task="${escapeHtml(task.id)}" aria-label="Excluir tarefa">×</button></div>
      </article>`).join('') : '<div class="empty-task">Nenhuma tarefa por aqui. Adicione uma tarefa para planejar seu próximo passo.</div>';
  }

  function renderTransactions() {
    const totals = getTotals();
    $('#financeIncome').textContent = currency(totals.income);
    $('#financeExpenses').textContent = currency(totals.expenses);
    $('#financeBalance').textContent = currency(totals.balance);
    $('#openingBalanceAmount').textContent = currency(state.data.openingBalance);
    $('#openingBalanceDate').textContent = state.data.openingBalanceDate
      ? `Saldo existente em ${formatDate(state.data.openingBalanceDate, { day: '2-digit', month: 'long', year: 'numeric' })}.`
      : 'Adicione o valor que já tinha antes dos lançamentos.';
    $('#editOpeningBalanceButton').textContent = state.data.openingBalanceDate ? 'Editar saldo' : 'Adicionar saldo';
    const items = state.data.transactions.filter(item => state.financeFilter === 'all' || item.type === state.financeFilter).sort((a, b) => b.date.localeCompare(a.date));
    $('#transactionEmpty').hidden = items.length > 0;
    $('#transactionList').innerHTML = items.map(item => `
      <tr>
        <td><span class="transaction-name"><span class="transaction-icon${item.type === 'expense' ? ' expense' : ''}">${item.type === 'income' ? '↗' : '↙'}</span>${escapeHtml(item.description)}</span></td>
        <td><span class="category-pill">${escapeHtml(item.category)}</span></td>
        <td>${escapeHtml(formatDate(item.date))}</td>
        <td class="transaction-amount ${item.type}">${item.type === 'income' ? '+' : '−'} ${currency(item.amount)}</td>
        <td class="table-actions"><button class="icon-button" data-edit-transaction="${escapeHtml(item.id)}" aria-label="Editar movimentação">✎</button><button class="icon-button delete" data-delete-transaction="${escapeHtml(item.id)}" aria-label="Excluir movimentação">×</button></td>
      </tr>`).join('');
  }

  function goalProgress(goal) {
    if (goal.target > 0) return Math.max(0, Math.min(100, Math.round((Number(goal.current || 0) / Number(goal.target)) * 100)));
    return Math.max(0, Math.min(100, Number(goal.progress || 0)));
  }

  function renderGoals() {
    const goals = [...state.data.goals].sort((a, b) => Number(a.completed) - Number(b.completed));
    const activeCount = goals.filter(goal => !goal.completed).length;
    $('#goalCount').textContent = `${activeCount} ${activeCount === 1 ? 'meta ativa' : 'metas ativas'}`;
    $('#goalGrid').innerHTML = goals.length ? goals.map(goal => {
      const progress = goalProgress(goal);
      return `<article class="goal-card">
        <div class="goal-card-head"><span class="goal-card-icon">${goal.target > 0 ? '↗' : '◎'}</span><div class="goal-card-title"><strong>${escapeHtml(goal.title)}</strong><p>${escapeHtml(goal.description || 'Um objetivo importante para você.')}</p></div><div class="goal-actions"><button class="icon-button" data-edit-goal="${escapeHtml(goal.id)}" aria-label="Editar meta">✎</button><button class="icon-button delete" data-delete-goal="${escapeHtml(goal.id)}" aria-label="Excluir meta">×</button></div></div>
        <div class="goal-progress-text"><span>${goal.completed ? 'Meta concluída' : 'Seu progresso'}</span><strong>${progress}%</strong></div>
        <div class="progress-track"><i style="width:${progress}%"></i></div>
        ${goal.target > 0 ? `<div class="goal-amount">${currency(goal.current || 0)} de ${currency(goal.target)}</div>` : ''}
        ${!goal.completed ? `<div class="goal-progress-actions"><button data-goal-step="${escapeHtml(goal.id)}" data-step="-10">− 10%</button><button data-goal-step="${escapeHtml(goal.id)}" data-step="10">+ 10%</button>${progress >= 100 ? `<button data-complete-goal="${escapeHtml(goal.id)}">Concluir ✓</button>` : ''}</div>` : ''}
      </article>`;
    }).join('') : '<div class="empty-task">Você ainda não criou metas. Escolha um objetivo e acompanhe cada passo.</div>';
  }

  const lessons = [
    { icon: '▤', title: 'Como organizar o dinheiro', body: 'Comece anotando tudo o que entra e sai. Categorizar as despesas ajuda a perceber padrões e a tomar decisões com mais clareza.', tip: 'Para praticar: registre os gastos de hoje.' },
    { icon: '◎', title: 'Necessidades e desejos', body: 'Necessidades são essenciais para o dia a dia. Desejos trazem satisfação, mas podem ser planejados para caber no orçamento.', tip: 'Para praticar: espere um dia antes de uma compra não planejada.' },
    { icon: '✳', title: 'Como economizar', body: 'Pequenas mudanças consistentes podem fazer diferença. Reveja assinaturas, compare preços e escolha um valor possível para guardar.', tip: 'Para praticar: escolha um gasto que pode reduzir esta semana.' },
    { icon: '↗', title: 'Criando uma reserva', body: 'Uma reserva financeira pode ajudar diante de imprevistos. Construa-a aos poucos, priorizando segurança e acesso ao dinheiro.', tip: 'Para praticar: defina um primeiro objetivo que caiba no seu mês.' },
    { icon: '▦', title: 'Orçamento mensal', body: 'Planeje suas contas fixas, gastos variáveis e objetivos. Atualize os valores ao longo do mês e adapte o plano à sua realidade.', tip: 'Para praticar: marque as despesas fixas do próximo mês.' },
    { icon: '♡', title: 'Evitar dívidas', body: 'Conheça o custo total antes de parcelar. Evite comprometer todo o orçamento e procure renegociar dívidas com informação e calma.', tip: 'Para praticar: confira o valor total antes de assumir parcelas.' }
  ];

  function renderEducation() {
    $('#educationGrid').innerHTML = lessons.map(lesson => `<article class="education-card"><span class="education-icon">${lesson.icon}</span><h3>${lesson.title}</h3><p>${lesson.body}</p><div class="education-tip"><strong>Dica prática:</strong> ${lesson.tip.replace('Para praticar: ', '')}</div></article>`).join('');
  }

  function openDataForm(type, id = '') {
    state.formType = type;
    state.editId = id;
    const records = { task: state.data.tasks, transaction: state.data.transactions, goal: state.data.goals };
    const existing = type === 'openingBalance'
      ? { amount: state.data.openingBalance, date: state.data.openingBalanceDate || localDate() }
      : id ? records[type].find(item => item.id === id) : null;
    const titles = {
      task: existing ? 'Editar atividade' : 'Adicionar atividade',
      transaction: existing ? 'Editar movimentação' : 'Nova movimentação',
      goal: existing ? 'Editar meta' : 'Criar meta',
      openingBalance: 'Adicionar saldo inicial'
    };
    $('#formModalTitle').textContent = titles[type];
    $('#formModalEyebrow').textContent = type === 'task' ? 'ORGANIZE SEU TEMPO' : type === 'transaction' || type === 'openingBalance' ? 'CUIDE DO SEU DINHEIRO' : 'OLHANDO ADIANTE';
    $('#dataForm').innerHTML = buildForm(type, existing);
    formOverlay.hidden = false;
    const first = $('input:not([type=hidden]), select', $('#dataForm'));
    if (first) first.focus();
  }

  function buildForm(type, item) {
    const val = key => escapeHtml(item?.[key] ?? '');
    const date = val('date') || localDate();
    if (type === 'task') {
      return `<div class="form-field"><label for="recordTitle">Atividade</label><input id="recordTitle" name="title" maxlength="80" required placeholder="O que você quer fazer?" value="${val('title')}"></div><div class="form-field"><label for="recordDescription">Descrição <span class="field-optional">(opcional)</span></label><textarea id="recordDescription" name="description" maxlength="240" placeholder="Um detalhe que pode ajudar">${val('description')}</textarea></div><div class="form-field"><label for="recordDate">Data de realização</label><input id="recordDate" name="date" type="date" required value="${date}"></div>${formSubmitButton()}`;
    }
    if (type === 'transaction') {
      const categories = ['Moradia', 'Alimentação', 'Transporte', 'Saúde', 'Educação', 'Lazer', 'Salário', 'Renda extra', 'Contas', 'Outros'];
      return `<div class="form-field"><label for="recordType">Tipo de movimentação</label><select id="recordType" name="type"><option value="income" ${item?.type === 'income' ? 'selected' : ''}>Receita</option><option value="expense" ${item?.type === 'expense' ? 'selected' : ''}>Despesa</option></select></div><div class="form-field"><label for="recordDescription">Descrição</label><input id="recordDescription" name="description" maxlength="80" required placeholder="Ex.: Conta de energia" value="${val('description')}"></div><div class="form-row"><div class="form-field"><label for="recordAmount">Valor (R$)</label><input id="recordAmount" name="amount" type="text" inputmode="decimal" required placeholder="0,00" value="${item ? moneyInput(item.amount) : ''}"></div><div class="form-field"><label for="recordCategory">Categoria</label><select id="recordCategory" name="category" required>${categories.map(category => `<option ${item?.category === category ? 'selected' : ''}>${category}</option>`).join('')}</select></div></div><div class="form-field"><label for="recordDate">Data</label><input id="recordDate" name="date" type="date" required value="${date}"></div>${formSubmitButton()}`;
    }
    if (type === 'openingBalance') {
      return `<p class="form-help">Informe quanto você já tinha disponível antes de começar a registrar receitas e despesas. Esse valor será somado às movimentações para calcular seu saldo atual.</p><div class="form-field"><label for="recordAmount">Saldo inicial (R$)</label><input id="recordAmount" name="amount" type="text" inputmode="decimal" required placeholder="0,00" value="${item ? moneyInput(item.amount) : ''}"></div><div class="form-field"><label for="recordDate">Saldo referente a</label><input id="recordDate" name="date" type="date" required value="${date}"></div>${formSubmitButton()}`;
    }
    return `<div class="form-field"><label for="recordTitle">Nome da meta</label><input id="recordTitle" name="title" maxlength="80" required placeholder="Ex.: Criar uma reserva financeira" value="${val('title')}"></div><div class="form-field"><label for="recordDescription">Descrição <span class="field-optional">(opcional)</span></label><textarea id="recordDescription" name="description" maxlength="240" placeholder="O que essa meta representa para você?">${val('description')}</textarea></div><div class="form-row"><div class="form-field"><label for="recordTarget">Valor desejado (R$, opcional)</label><input id="recordTarget" name="target" type="text" inputmode="decimal" placeholder="0,00" value="${item?.target ? moneyInput(item.target) : ''}"></div><div class="form-field"><label for="recordCurrent">Valor guardado (R$)</label><input id="recordCurrent" name="current" type="text" inputmode="decimal" placeholder="0,00" value="${item?.current ? moneyInput(item.current) : ''}"></div></div><div class="form-field"><label for="recordProgress">Progresso da meta (%) <span class="field-optional">para metas sem valor</span></label><input id="recordProgress" name="progress" type="number" min="0" max="100" step="1" value="${escapeHtml(String(item?.progress ?? 0))}"></div>${formSubmitButton()}`;
  }

  function formSubmitButton() {
    return '<p class="form-message" id="dataFormMessage" role="alert"></p><button class="button button-primary button-full" type="submit">Salvar <span aria-hidden="true">→</span></button>';
  }

  function closeDataForm() {
    formOverlay.hidden = true;
    $('#dataForm').reset();
    state.formType = '';
    state.editId = '';
  }

  $('#dataForm').addEventListener('submit', event => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const message = $('#dataFormMessage');
    let record;
    if (state.formType === 'openingBalance') {
      const amount = parseMoney(formData.get('amount'));
      const date = String(formData.get('date') || '');
      if (!Number.isFinite(amount) || amount < 0 || !date) {
        message.textContent = 'Informe um valor válido (por exemplo, 1.234,56) e a data do saldo.';
        return;
      }
      state.data.openingBalance = amount;
      state.data.openingBalanceDate = date;
      closeDataForm();
      persistData();
      renderAll();
      showToast('Saldo inicial atualizado. Seu saldo disponível foi recalculado.');
      return;
    }
    if (state.formType === 'task') {
      const title = String(formData.get('title') || '').trim();
      if (!title) { message.textContent = 'Informe o nome da atividade.'; return; }
      record = { title, description: String(formData.get('description') || '').trim(), date: String(formData.get('date')), completed: false };
    } else if (state.formType === 'transaction') {
      const amount = parseMoney(formData.get('amount'));
      const description = String(formData.get('description') || '').trim();
      if (!description || !Number.isFinite(amount) || amount <= 0) { message.textContent = 'Informe a descrição e um valor válido maior que zero (ex.: 1.234,56).'; return; }
      record = { type: String(formData.get('type')), description, amount, category: String(formData.get('category')), date: String(formData.get('date')) };
    } else {
      const title = String(formData.get('title') || '').trim();
      const target = String(formData.get('target') || '').trim() ? parseMoney(formData.get('target')) : 0;
      const current = String(formData.get('current') || '').trim() ? parseMoney(formData.get('current')) : 0;
      const progress = Number(formData.get('progress') || 0);
      if (!title || !Number.isFinite(target) || !Number.isFinite(current) || !Number.isFinite(progress) || target < 0 || current < 0 || progress < 0 || progress > 100) {
        message.textContent = 'Confira o nome, os valores e o progresso da meta.';
        return;
      }
      record = { title, description: String(formData.get('description') || '').trim(), target, current, progress: target > 0 ? 0 : progress, completed: false };
    }
    const collection = { task: 'tasks', transaction: 'transactions', goal: 'goals' }[state.formType];
    if (state.editId) {
      const index = state.data[collection].findIndex(item => item.id === state.editId);
      if (index >= 0) {
        if (state.formType === 'task') record.completed = state.data.tasks[index].completed;
        if (state.formType === 'goal') record.completed = state.data.goals[index].completed;
        state.data[collection][index] = { ...state.data[collection][index], ...record };
      }
    } else {
      state.data[collection].push({ id: newId(), ...record });
    }
    const label = { task: 'Tarefa', transaction: 'Movimentação', goal: 'Meta' }[state.formType];
    const wasEditing = Boolean(state.editId);
    closeDataForm();
    persistData();
    renderAll();
    showToast(`${label} ${wasEditing ? 'atualizada' : 'salva'} com sucesso.`);
  });

  function closeSidebar() {
    $('#sidebar').classList.remove('open');
    $('#sidebarBackdrop').classList.remove('open');
    $('#appMenuToggle').setAttribute('aria-expanded', 'false');
  }

  function toggleSidebar() {
    const open = !$('#sidebar').classList.contains('open');
    $('#sidebar').classList.toggle('open', open);
    $('#sidebarBackdrop').classList.toggle('open', open);
    $('#appMenuToggle').setAttribute('aria-expanded', String(open));
  }

  function exportCsv() {
    const rows = [['Tipo', 'Descrição', 'Categoria', 'Valor', 'Data']];
    if (state.data.openingBalanceDate) {
      rows.push(['Saldo inicial', 'Saldo inicial', 'Saldo anterior', Number(state.data.openingBalance).toFixed(2).replace('.', ','), state.data.openingBalanceDate]);
    }
    [...state.data.transactions].sort((a, b) => a.date.localeCompare(b.date)).forEach(item => {
      rows.push([item.type === 'income' ? 'Receita' : 'Despesa', item.description, item.category, Number(item.amount).toFixed(2).replace('.', ','), item.date]);
    });
    const csv = '\uFEFF' + rows.map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `movimentacoes-vida-pratica-${localDate()}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast('Arquivo CSV exportado.');
  }

  function clearProfileData() {
    if (!window.confirm('Apagar todas as tarefas, movimentações e metas deste perfil? Esta ação não pode ser desfeita.')) return;
    state.data = emptyData();
    persistData();
    renderAll();
    showToast('Os dados deste perfil foram limpos.');
  }

  function signOut() {
    state.email = '';
    state.data = emptyData();
    state.viewHistory = [];
    app.hidden = true;
    landing.hidden = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function goBack() {
    const previousView = state.viewHistory.pop();
    if (previousView) {
      showView(previousView, { recordHistory: false });
      return;
    }
    signOut();
  }

  $('#closeAuth').addEventListener('click', closeAuth);
  overlay.addEventListener('click', event => { if (event.target === overlay) closeAuth(); });
  $('#closeForm').addEventListener('click', closeDataForm);
  formOverlay.addEventListener('click', event => { if (event.target === formOverlay) closeDataForm(); });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') { closeAuth(); closeDataForm(); closeSidebar(); }
  });
  document.addEventListener('click', event => {
    const authButton = event.target.closest('[data-open-auth]');
    if (authButton) openAuth(authButton.dataset.openAuth);
    const authSwitch = event.target.closest('[data-auth-switch]');
    if (authSwitch) openAuth(authSwitch.dataset.authSwitch);
    const viewButton = event.target.closest('[data-view]');
    if (viewButton && state.email) { event.preventDefault(); showView(viewButton.dataset.view); }
  });
  $('#appMenuToggle').addEventListener('click', toggleSidebar);
  $('#backButton').addEventListener('click', goBack);
  $('#sidebarBackdrop').addEventListener('click', closeSidebar);
  $('#logoutButton').addEventListener('click', signOut);
  $('#addTaskButton').addEventListener('click', () => openDataForm('task'));
  $('#quickAddTaskButton').addEventListener('click', () => openDataForm('task'));
  $('#quickAddTransactionButton').addEventListener('click', () => openDataForm('transaction'));
  $('#addTransactionButton').addEventListener('click', () => openDataForm('transaction'));
  $('#addOpeningBalanceButton').addEventListener('click', () => openDataForm('openingBalance'));
  $('#editOpeningBalanceButton').addEventListener('click', () => openDataForm('openingBalance'));
  $('#addGoalButton').addEventListener('click', () => openDataForm('goal'));
  $('#exportCsvButton').addEventListener('click', exportCsv);
  $('#clearDataButton').addEventListener('click', clearProfileData);
  $$('.filter-button[data-task-filter]').forEach(button => button.addEventListener('click', () => {
    state.taskFilter = button.dataset.taskFilter;
    $$('.filter-button[data-task-filter]').forEach(filter => filter.classList.toggle('active', filter === button));
    renderTasks();
  }));
  $$('.filter-button[data-finance-filter]').forEach(button => button.addEventListener('click', () => {
    state.financeFilter = button.dataset.financeFilter;
    $$('.filter-button[data-finance-filter]').forEach(filter => filter.classList.toggle('active', filter === button));
    renderTransactions();
  }));
  $('#taskList').addEventListener('change', event => {
    const checkbox = event.target.closest('[data-toggle-task]');
    if (!checkbox) return;
    const task = state.data.tasks.find(item => item.id === checkbox.dataset.toggleTask);
    if (!task) return;
    task.completed = checkbox.checked;
    persistData();
    renderAll();
    showToast(task.completed ? 'Tarefa concluída. Bom trabalho!' : 'Tarefa marcada como pendente.');
  });
  $('#taskList').addEventListener('click', event => {
    const edit = event.target.closest('[data-edit-task]');
    const remove = event.target.closest('[data-delete-task]');
    if (edit) openDataForm('task', edit.dataset.editTask);
    if (remove) {
      const task = state.data.tasks.find(item => item.id === remove.dataset.deleteTask);
      if (task && window.confirm(`Deseja excluir a tarefa "${task.title}"?`)) {
        state.data.tasks = state.data.tasks.filter(item => item.id !== task.id);
        persistData(); renderAll(); showToast('Tarefa excluída.');
      }
    }
  });
  $('#transactionList').addEventListener('click', event => {
    const edit = event.target.closest('[data-edit-transaction]');
    const remove = event.target.closest('[data-delete-transaction]');
    if (edit) openDataForm('transaction', edit.dataset.editTransaction);
    if (remove) {
      const item = state.data.transactions.find(record => record.id === remove.dataset.deleteTransaction);
      if (item && window.confirm(`Deseja excluir a movimentação "${item.description}"?`)) {
        state.data.transactions = state.data.transactions.filter(record => record.id !== item.id);
        persistData(); renderAll(); showToast('Movimentação excluída.');
      }
    }
  });
  $('#goalGrid').addEventListener('click', event => {
    const edit = event.target.closest('[data-edit-goal]');
    const remove = event.target.closest('[data-delete-goal]');
    const step = event.target.closest('[data-goal-step]');
    const complete = event.target.closest('[data-complete-goal]');
    if (edit) openDataForm('goal', edit.dataset.editGoal);
    if (remove) {
      const goal = state.data.goals.find(item => item.id === remove.dataset.deleteGoal);
      if (goal && window.confirm(`Deseja excluir a meta "${goal.title}"?`)) {
        state.data.goals = state.data.goals.filter(item => item.id !== goal.id);
        persistData(); renderAll(); showToast('Meta excluída.');
      }
    }
    if (step) {
      const goal = state.data.goals.find(item => item.id === step.dataset.goalStep);
      if (!goal) return;
      const amount = Number(step.dataset.step);
      if (goal.target > 0) goal.current = Math.max(0, Math.min(goal.target, Number(goal.current || 0) + goal.target * amount / 100));
      else goal.progress = Math.max(0, Math.min(100, Number(goal.progress || 0) + amount));
      persistData(); renderAll();
    }
    if (complete) {
      const goal = state.data.goals.find(item => item.id === complete.dataset.completeGoal);
      if (goal) { goal.completed = true; if (goal.target > 0) goal.current = goal.target; else goal.progress = 100; persistData(); renderAll(); showToast('Meta concluída. Parabéns pela conquista!'); }
    }
  });

  $('#landingMenuToggle').addEventListener('click', () => {
    const isOpen = $('#siteNav').classList.toggle('open');
    $('#landingMenuToggle').setAttribute('aria-expanded', String(isOpen));
  });
  $$('#siteNav a').forEach(link => link.addEventListener('click', () => {
    $('#siteNav').classList.remove('open');
    $('#landingMenuToggle').setAttribute('aria-expanded', 'false');
  }));
  $('#currentYear').textContent = String(new Date().getFullYear());

  // QR Code byte mode, error correction level L, versions 1–5. It runs locally.
  function qrGenerator(text) {
    const bytes = [...new TextEncoder().encode(text)];
    const versions = [
      { size: 21, capacity: 19, ecc: 7, align: [] },
      { size: 25, capacity: 34, ecc: 10, align: [6, 18] },
      { size: 29, capacity: 55, ecc: 15, align: [6, 22] },
      { size: 33, capacity: 80, ecc: 20, align: [6, 26] },
      { size: 37, capacity: 108, ecc: 26, align: [6, 30] }
    ];
    const versionIndex = versions.findIndex(version => bytes.length <= version.capacity - 2);
    if (versionIndex < 0) throw new Error('O endereço é longo demais para este QR Code (máximo aproximado de 106 caracteres UTF-8).');
    const version = versions[versionIndex];
    const bits = [];
    const appendBits = (value, length) => {
      for (let bit = length - 1; bit >= 0; bit--) bits.push((value >>> bit) & 1);
    };
    appendBits(4, 4);
    appendBits(bytes.length, 8);
    bytes.forEach(byte => appendBits(byte, 8));
    const maxBits = version.capacity * 8;
    appendBits(0, Math.min(4, maxBits - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let index = 0; index < bits.length; index += 8) {
      data.push(bits.slice(index, index + 8).reduce((value, bit) => (value << 1) | bit, 0));
    }
    for (let pad = 0; data.length < version.capacity; pad++) data.push(pad % 2 === 0 ? 0xEC : 0x11);

    const multiply = (x, y) => {
      let result = 0;
      for (let index = 7; index >= 0; index--) {
        result = (result << 1) ^ ((result >>> 7) * 0x11D);
        result ^= ((y >>> index) & 1) * x;
      }
      return result;
    };
    const divisor = degree => {
      const result = Array(degree).fill(0);
      result[degree - 1] = 1;
      let root = 1;
      for (let index = 0; index < degree; index++) {
        for (let j = 0; j < degree; j++) {
          result[j] = multiply(result[j], root);
          if (j + 1 < degree) result[j] ^= result[j + 1];
        }
        root = multiply(root, 2);
      }
      return result;
    };
    const generator = divisor(version.ecc);
    const remainder = Array(version.ecc).fill(0);
    data.forEach(byte => {
      const factor = byte ^ remainder[0];
      remainder.shift();
      remainder.push(0);
      for (let index = 0; index < version.ecc; index++) remainder[index] ^= multiply(generator[index], factor);
    });
    const codewords = [...data, ...remainder];
    const size = version.size;
    const matrix = Array.from({ length: size }, () => Array(size).fill(false));
    const reserved = Array.from({ length: size }, () => Array(size).fill(false));
    const setFunction = (x, y, value) => {
      if (x >= 0 && y >= 0 && x < size && y < size) {
        matrix[y][x] = Boolean(value);
        reserved[y][x] = true;
      }
    };
    const finder = (left, top) => {
      for (let dy = -1; dy <= 7; dy++) for (let dx = -1; dx <= 7; dx++) {
        const x = left + dx;
        const y = top + dy;
        const inside = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6;
        const dark = inside && (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4));
        setFunction(x, y, dark);
      }
    };
    finder(0, 0);
    finder(size - 7, 0);
    finder(0, size - 7);
    for (let index = 8; index < size - 8; index++) {
      setFunction(6, index, index % 2 === 0);
      setFunction(index, 6, index % 2 === 0);
    }
    version.align.forEach(centerX => {
      version.align.forEach(centerY => {
        if (reserved[centerY][centerX]) return;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          setFunction(centerX + dx, centerY + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      });
    });
    const formatBits = 0x77C4;
    for (let index = 0; index <= 5; index++) setFunction(8, index, ((formatBits >>> index) & 1) !== 0);
    setFunction(8, 7, ((formatBits >>> 6) & 1) !== 0);
    setFunction(8, 8, ((formatBits >>> 7) & 1) !== 0);
    setFunction(7, 8, ((formatBits >>> 8) & 1) !== 0);
    for (let index = 9; index < 15; index++) setFunction(14 - index, 8, ((formatBits >>> index) & 1) !== 0);
    for (let index = 0; index < 8; index++) setFunction(size - 1 - index, 8, ((formatBits >>> index) & 1) !== 0);
    for (let index = 8; index < 15; index++) setFunction(8, size - 15 + index, ((formatBits >>> index) & 1) !== 0);
    setFunction(8, size - 8, true);

    const stream = codewords.flatMap(byte => Array.from({ length: 8 }, (_, bit) => (byte >>> (7 - bit)) & 1));
    let bitIndex = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        for (let offset = 0; offset < 2; offset++) {
          const x = right - offset;
          if (!reserved[y][x]) {
            const value = bitIndex < stream.length ? stream[bitIndex++] === 1 : false;
            matrix[y][x] = value !== ((x + y) % 2 === 0);
          }
        }
      }
    }
    return matrix;
  }

  function makeQrSvg(matrix) {
    const quiet = 4;
    const size = matrix.length + quiet * 2;
    const rects = [];
    matrix.forEach((row, y) => row.forEach((dark, x) => {
      if (dark) rects.push(`<rect x="${x + quiet}" y="${y + quiet}" width="1" height="1"/>`);
    }));
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><g fill="#17231c">${rects.join('')}</g></svg>`;
  }

  $('#generateQr').addEventListener('click', () => {
    const input = $('#publishedUrl');
    const message = $('#qrMessage');
    let parsed;
    try {
      parsed = new URL(input.value.trim());
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Informe um endereço público que comece com http:// ou https://.');
      const markup = makeQrSvg(qrGenerator(parsed.href));
      $('#qrSvg').outerHTML = markup.replace('<svg ', '<svg id="qrSvg" class="qr-svg" role="img" aria-label="QR Code para abrir a plataforma" ');
      $('#qrPlaceholder').hidden = true;
      message.textContent = 'Leia o código com a câmera do celular para abrir este endereço.';
    } catch (error) {
      $('#qrPlaceholder').hidden = false;
      $('#qrSvg').hidden = true;
      message.textContent = error instanceof TypeError ? 'Informe um endereço completo, como https://seu-site.com.br.' : error.message;
    }
  });

  if (['http:', 'https:'].includes(window.location.protocol)) {
    $('#publishedUrl').value = window.location.href;
    $('#generateQr').click();
  }
})();
