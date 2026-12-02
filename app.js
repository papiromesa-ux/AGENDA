'use strict';

const STORAGE_KEY = 'codeAgendaBlocks_v3';
let blocks = [];
let editingId = null;

async function setupPersistentStorage() {
  if (navigator.storage && navigator.storage.persist) {
    try { await navigator.storage.persist(); } catch (e) {}
  }
}

function loadBlocks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    blocks = raw ? JSON.parse(raw) : [];
  } catch { blocks = []; }
}

function saveBlocks() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(blocks)); } catch (e) {}
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[m]));
}

async function copyToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {}
  }
  try {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.opacity = '0';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    const successful = document.execCommand('copy');
    document.body.removeChild(textArea);
    return successful;
  } catch (err) { return false; }
}

function renderBlocks() {
  const list = document.getElementById('blocks-list');
  list.innerHTML = '';

  if (blocks.length === 0) {
    list.innerHTML = '<div style="text-align:center; padding:40px 20px; color:#555; font-size:0.85rem; letter-spacing:1px; text-shadow: 0 0 10px #000;">NO HAY BLOQUES GUARDADOS.</div>';
    return;
  }

  blocks.forEach((block) => {
    const card = document.createElement('div');
    card.className = 'block-card';
    card.innerHTML = `
      <div class="block-title">${escapeHtml(block.title)}</div>
      <div class="block-code">${escapeHtml(block.code)}</div>
      <div class="block-actions">
        <button class="btn-icon edit" data-id="${block.id}" type="button">EDITAR</button>
        <button class="btn-icon copy" data-id="${block.id}" type="button">COPIAR</button>
        <button class="btn-icon delete" data-id="${block.id}" type="button">BORRAR</button>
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
      
      const success = await copyToClipboard(block.code);
      if (success) {
        btn.textContent = 'COPIADO';
        setTimeout(() => { btn.textContent = 'COPIAR'; }, 1500);
      } else {
        btn.textContent = 'ERROR';
        setTimeout(() => { btn.textContent = 'COPIAR'; }, 1500);
      }
    });
  });

  list.querySelectorAll('.btn-icon.delete').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (confirm('BORRAR PERMANENTEMENTE?')) {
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
    modalTitle.textContent = 'EDITAR BLOQUE';
    titleInput.value = block.title;
    codeInput.value = block.code;
  } else {
    modalTitle.textContent = 'NUEVO BLOQUE';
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
  const title = document.getElementById('input-title').value.trim() || 'SIN TITULO';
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

function initEvents() {
  document.getElementById('btn-add-block').addEventListener('click', () => openModal());
  document.getElementById('btn-cancel').addEventListener('click', closeModal);
  document.getElementById('btn-save').addEventListener('click', saveFromModal);

  document.getElementById('modal-overlay').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeModal();
  });
}

function initServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

function bootstrap() {
  setupPersistentStorage();
  loadBlocks();
  renderBlocks();
  initEvents();
  initServiceWorker();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
