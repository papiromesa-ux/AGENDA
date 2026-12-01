'use strict';

/* ============================================================
 *  AGENDA — Persistencia en localStorage
 * ============================================================ */
const STORAGE_KEY = 'codeAgendaBlocks_v1';
let blocks = [];
let editingId = null;

function loadBlocks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    blocks = raw ? JSON.parse(raw) : [];
  } catch {
    blocks = [];
  }
}

function saveBlocks() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(blocks));
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[m]));
}

function renderBlocks() {
  const list = document.getElementById('blocks-list');
  list.innerHTML = '';

  if (blocks.length === 0) {
    list.innerHTML = '<div style="text-align:center;padding:40px 20px;color:#555;font-size:.8rem;letter-spacing:1px;">No hay bloques todavía.<br>Pulsa <strong style="color:#00d4ff">+ Nuevo</strong> para empezar.</div>';
    return;
  }

  blocks.forEach((block) => {
    const card = document.createElement('div');
    card.className = 'block-card';
    card.innerHTML = `
      <div class="block-title">${escapeHtml(block.title)}</div>
      <div class="block-code">${escapeHtml(block.code)}</div>
      <div class="block-actions">
        <button class="btn-icon edit" data-id="${block.id}" type="button">Editar</button>
        <button class="btn-icon copy" data-id="${block.id}" type="button">Copiar</button>
        <button class="btn-icon delete" data-id="${block.id}" type="button">Borrar</button>
      </div>`;
    list.appendChild(card);
  });

  list.querySelectorAll('.btn-icon.edit').forEach((btn) => {
    btn.addEventListener('click', () => openModal(btn.dataset.id));
  });

  list.querySelectorAll('.btn-icon.copy').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const block = blocks.find((b) => b.id === btn.dataset.id);
      if (!block) return;
      try {
        await navigator.clipboard.writeText(block.code);
        btn.textContent = '✓ Copiado';
        setTimeout(() => { btn.textContent = 'Copiar'; }, 1200);
      } catch {
        btn.textContent = 'Error';
      }
    });
  });

  list.querySelectorAll('.btn-icon.delete').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (confirm('¿Borrar este bloque permanentemente?')) {
        blocks = blocks.filter((b) => b.id !== btn.dataset.id);
        saveBlocks();
        renderBlocks();
      }
    });
  });
}

function openModal(id = null) {
  editingId = id;
  const modal = document.getElementById('modal-overlay');
  const titleInput = document.getElementById('input-title');
  const codeInput = document.getElementById('input-code');
  const modalTitle = document.getElementById('modal-title');

  if (id) {
    const block = blocks.find((b) => b.id === id);
    if (!block) return;
    modalTitle.textContent = 'Editar bloque';
    titleInput.value = block.title;
    codeInput.value = block.code;
  } else {
    modalTitle.textContent = 'Nuevo bloque';
    titleInput.value = '';
    codeInput.value = '';
  }

  modal.classList.add('active');
  titleInput.focus();
}

function closeModal() {
  document.getElementById('modal-overlay').classList.remove('active');
  editingId = null;
}

function saveFromModal() {
  const title = document.getElementById('input-title').value.trim() || 'Sin título';
  const code = document.getElementById('input-code').value;

  if (editingId) {
    const block = blocks.find((b) => b.id === editingId);
    if (block) { block.title = title; block.code = code; }
  } else {
    blocks.push({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      title,
      code
    });
  }

  saveBlocks();
  renderBlocks();
  closeModal();
}

/* ============================================================
 *  CALCULADORA — Motor de evaluación
 * ============================================================ */
const calcState = { expression: '', history: '', result: '0' };

const resultEl = document.getElementById('calc-result');
const historyEl = document.getElementById('calc-history');

function updateCalcDisplay() {
  resultEl.textContent = calcState.result;
  historyEl.textContent = calcState.history;
}

function factorial(n) {
  if (n < 0) return NaN;
  if (n === 0 || n === 1) return 1;
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

function evaluateExpression(expr) {
  let sanitized = expr
    .replace(/π/g, 'Math.PI')
    .replace(/\be\b/g, 'Math.E')
    .replace(/sin\(/g, 'Math.sin(')
    .replace(/cos\(/g, 'Math.cos(')
    .replace(/tan\(/g, 'Math.tan(')
    .replace(/log\(/g, 'Math.log10(')
    .replace(/ln\(/g, 'Math.log(')
    .replace(/sqrt\(/g, 'Math.sqrt(')
    .replace(/\^/g, '**')
    .replace(/(\d+)!/g, 'factorial($1)');

  if (!/^[\d\s+\-*/().,^!MathPIEfsincotalgqr]*$/.test(sanitized)) {
    throw new Error('Expresión no válida');
  }

  const fn = new Function('factorial', `"use strict"; return (${sanitized});`);
  return fn(factorial);
}

function handleCalcInput(val) {
  if (val === 'C') {
    calcState.expression = '';
    calcState.result = '0';
    calcState.history = '';
    updateCalcDisplay();
    return;
  }

  if (val === 'DEL') {
    calcState.expression = calcState.expression.slice(0, -1);
    calcState.result = calcState.expression || '0';
    updateCalcDisplay();
    return;
  }

  if (val === '=') {
    try {
      const res = evaluateExpression(calcState.expression);
      if (isNaN(res) || !isFinite(res)) throw new Error('Resultado inválido');
      calcState.history = calcState.expression + ' =';
      calcState.result = String(parseFloat(res.toFixed(10)));
      calcState.expression = calcState.result;
    } catch {
      calcState.result = 'Error';
      calcState.history = calcState.expression;
      calcState.expression = '';
    }
    updateCalcDisplay();
    return;
  }

  calcState.expression += val;
  calcState.result = calcState.expression;
  updateCalcDisplay();
}

/* ============================================================
 *  NAVEGACIÓN POR PESTAÑAS
 * ============================================================ */
function initTabs() {
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((t) => {
        t.classList.remove('active');
        t.setAttribute('aria-selected', 'false');
      });
      document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
      tab.classList.add('active');
      tab.setAttribute('aria-selected', 'true');
      document.getElementById('panel-' + tab.dataset.panel).classList.add('active');
    });
  });
}

/* ============================================================
 *  EVENTOS GLOBALES
 * ============================================================ */
function initEvents() {
  document.getElementById('btn-add-block').addEventListener('click', () => openModal());
  document.getElementById('btn-cancel').addEventListener('click', closeModal);
  document.getElementById('btn-save').addEventListener('click', saveFromModal);

  document.getElementById('modal-overlay').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeModal();
  });

  document.getElementById('calc-buttons').addEventListener('click', (e) => {
    const btn = e.target.closest('.calc-btn');
    if (!btn) return;
    handleCalcInput(btn.dataset.val);
  });

  document.addEventListener('keydown', (e) => {
    const calcPanel = document.getElementById('panel-calculadora');
    if (!calcPanel.classList.contains('active')) return;

    const key = e.key;
    if (/^[0-9.]$/.test(key)) { handleCalcInput(key); e.preventDefault(); }
    else if (key === '+') { handleCalcInput('+'); e.preventDefault(); }
    else if (key === '-') { handleCalcInput('-'); e.preventDefault(); }
    else if (key === '*') { handleCalcInput('*'); e.preventDefault(); }
    else if (key === '/') { handleCalcInput('/'); e.preventDefault(); }
    else if (key === '(') { handleCalcInput('('); e.preventDefault(); }
    else if (key === ')') { handleCalcInput(')'); e.preventDefault(); }
    else if (key === '^') { handleCalcInput('^'); e.preventDefault(); }
    else if (key === 'Enter') { handleCalcInput('='); e.preventDefault(); }
    else if (key === 'Backspace') { handleCalcInput('DEL'); e.preventDefault(); }
    else if (key.toLowerCase() === 'c') { handleCalcInput('C'); e.preventDefault(); }
  });
}

/* ============================================================
 *  SERVICE WORKER
 * ============================================================ */
function initServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

/* ============================================================
 *  BOOTSTRAP
 * ============================================================ */
function bootstrap() {
  loadBlocks();
  renderBlocks();
  updateCalcDisplay();
  initTabs();
  initEvents();
  initServiceWorker();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
