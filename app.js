// ========== SONIDOS ==========
const AudioContext = window.AudioContext || window.webkitAudioContext;
let audioCtx;

function playSound(type) {
  if (!audioCtx) audioCtx = new AudioContext();
  const osc = audioCtx.createOscillator();
  const gainNode = audioCtx.createGain();
  osc.connect(gainNode);
  gainNode.connect(audioCtx.destination);

  if (type === 'click') {
    osc.type = 'square';
    osc.frequency.setValueAtTime(150, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(40, audioCtx.currentTime + 0.1);
    gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.1);
    osc.start(); osc.stop(audioCtx.currentTime + 0.1);
  } else if (type === 'success') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(400, audioCtx.currentTime);
    osc.frequency.setValueAtTime(600, audioCtx.currentTime + 0.1);
    gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
    osc.start(); osc.stop(audioCtx.currentTime + 0.3);
  }
}

// ========== SPLASH SCREEN ==========
window.addEventListener('load', () => {
  setTimeout(() => {
    document.getElementById('loader').classList.add('hidden');
    playSound('success');
  }, 2500); 
});

// ========== SEGURIDAD ==========
function sanitizeHTML(dirty) {
  return DOMPurify.sanitize(dirty, { ALLOWED_TAGS: ['b', 'i', 'em', 'strong', 'code', 'pre', 'br', 'p'], ALLOWED_ATTR: [] });
}

// ========== ALMACENAMIENTO PERMANENTE (localStorage) ==========
const STORAGE_KEY = 'codeagenda_blocks';

function loadBlocks() {
  // CAMBIADO A localStorage PARA QUE GUARDE PARA SIEMPRE
  const raw = localStorage.getItem(STORAGE_KEY);
  return raw ? JSON.parse(raw) : [];
}

function saveBlocks(blocks) {
  // CAMBIADO A localStorage
  localStorage.setItem(STORAGE_KEY, JSON.stringify(blocks));
}

// ========== RENDERIZADO ==========
function renderBlocks() {
  const container = document.getElementById('blocks-list');
  const blocks = loadBlocks();
  container.innerHTML = ''; 

  blocks.forEach((block, index) => {
    const card = document.createElement('div');
    card.className = 'block-card';
    card.style.animationDelay = `${index * 0.1}s`;

    const safeTitle = sanitizeHTML(block.title);
    const safeCode = sanitizeHTML(block.code);
    const ext = block.extension ? sanitizeHTML(block.extension) : '.txt';

    card.innerHTML = `
      <div class="block-title">${safeTitle} <span>${ext}</span></div>
      <div class="block-code"><pre>${safeCode}</pre></div>
      <div class="block-actions">
        <button class="btn-icon edit" data-index="${index}">EDITÁ</button>
        <button class="btn-icon copy" data-index="${index}">COPIÁ</button>
        <button class="btn-icon download" data-index="${index}">DESCARGÁ</button>
        <button class="btn-icon delete" data-index="${index}">BORRÁ</button>
      </div>
    `;

    card.querySelector('.edit').addEventListener('click', () => { playSound('click'); editBlock(index); });
    card.querySelector('.copy').addEventListener('click', () => { playSound('success'); copyBlock(index); });
    card.querySelector('.download').addEventListener('click', () => { playSound('success'); downloadBlock(index); });
    card.querySelector('.delete').addEventListener('click', () => { playSound('click'); deleteBlock(index); });

    container.appendChild(card);
  });
}

// ========== CRUD ==========
let editingIndex = null;

function openModal(title = 'NUEVO ROLLO') {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-overlay').classList.add('active');
}

function closeModal() {
  document.getElementById('modal-overlay').classList.remove('active');
  document.getElementById('input-title').value = '';
  document.getElementById('input-extension').value = '';
  document.getElementById('input-code').value = '';
  editingIndex = null;
}

function editBlock(index) {
  const blocks = loadBlocks();
  document.getElementById('input-title').value = blocks[index].title;
  document.getElementById('input-extension').value = blocks[index].extension || '';
  document.getElementById('input-code').value = blocks[index].code;
  editingIndex = index;
  openModal('EDITÁ EL ROLLO');
}

function deleteBlock(index) {
  if (confirm('¿Nel, de verdad querés borrar este pisto?')) {
    const blocks = loadBlocks();
    blocks.splice(index, 1);
    saveBlocks(blocks);
    renderBlocks();
  }
}

async function copyBlock(index) {
  const blocks = loadBlocks();
  try {
    await navigator.clipboard.writeText(blocks[index].code);
    alert('¡Ya está en el portapapeles, vos!');
  } catch {
    alert('No se pudo copiar, *púchica*...');
  }
}

// ========== DESCARGAR ARCHIVO ==========
function downloadBlock(index) {
  const blocks = loadBlocks();
  const block = blocks[index];
  
  let fileName = block.title.trim().replace(/\s+/g, '_');
  let ext = (block.extension || '.txt').trim();
  if (!ext.startsWith('.')) ext = '.' + ext; 
  
  const fullFileName = fileName + ext;
  const blob = new Blob([block.code], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  
  const a = document.createElement('a');
  a.href = url;
  a.download = fullFileName;
  document.body.appendChild(a);
  a.click();
  
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  alert(`¡Se descargó el archivo ${fullFileName}, *cabal*!`);
}

// ========== PANTALLA COMPLETA ==========
document.getElementById('btn-fullscreen').addEventListener('click', () => {
  playSound('click');
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch((err) => {
      alert(`Error al intentar pantalla completa: ${err.message}`);
    });
  } else {
    if (document.exitFullscreen) {
      document.exitFullscreen();
    }
  }
});

// ========== EVENTOS UI ==========
document.addEventListener('DOMContentLoaded', () => {
  renderBlocks();

  document.getElementById('btn-add-block').addEventListener('click', () => {
    playSound('click');
    openModal();
  });

  document.getElementById('btn-cancel').addEventListener('click', () => {
    playSound('click');
    closeModal();
  });

  document.getElementById('btn-save').addEventListener('click', () => {
    const title = document.getElementById('input-title').value.trim();
    let extension = document.getElementById('input-extension').value.trim();
    const code = document.getElementById('input-code').value.trim();
    
    if (!title || !code) {
      alert('¡No sea *chucho*, llená el nombre y el código!');
      return;
    }

    // Si no ponen extensión, por defecto es .txt
    if (!extension) extension = '.txt';

    const blocks = loadBlocks();
    if (editingIndex !== null) {
      blocks[editingIndex] = { title, extension, code };
    } else {
      blocks.push({ title, extension, code });
    }
    saveBlocks(blocks);
    renderBlocks();
    closeModal();
    playSound('success');
  });

  document.getElementById('modal-overlay').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeModal();
  });
});
