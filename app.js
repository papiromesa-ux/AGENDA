// ========== UTILIDADES DE SEGURIDAD ==========
function sanitizeHTML(dirty) {
  // DOMPurify ya está cargado globalmente (con SRI)
  return DOMPurify.sanitize(dirty, {
    ALLOWED_TAGS: ['b', 'i', 'em', 'strong', 'code', 'pre', 'br', 'p'],
    ALLOWED_ATTR: []
  });
}

function isValidURL(url) {
  try {
    const u = new URL(url, window.location.origin);
    return ['https:', 'http:', 'mailto:'].includes(u.protocol);
  } catch {
    return false;
  }
}

// ========== ALMACENAMIENTO SEGURO ==========
// Usamos sessionStorage (no localStorage) para tokens
const STORAGE_KEY = 'codeagenda_blocks';

function loadBlocks() {
  const raw = sessionStorage.getItem(STORAGE_KEY);
  return raw ? JSON.parse(raw) : [];
}

function saveBlocks(blocks) {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(blocks));
}

// ========== RENDERIZADO SEGURO ==========
function renderBlocks() {
  const container = document.getElementById('blocks-list');
  const blocks = loadBlocks();
  container.innerHTML = ''; // Limpiar

  blocks.forEach((block, index) => {
    const card = document.createElement('div');
    card.className = 'block-card';

    // Sanitizar título y código (aunque sean "propios")
    const safeTitle = sanitizeHTML(block.title);
    const safeCode = sanitizeHTML(block.code);

    card.innerHTML = `
      <div class="block-title">${safeTitle}</div>
      <div class="block-code"><pre>${safeCode}</pre></div>
      <div class="block-actions">
        <button class="btn-icon edit" data-index="${index}">EDITÁ</button>
        <button class="btn-icon copy" data-index="${index}">COPIÁ</button>
        <button class="btn-icon delete" data-index="${index}">BORRÁ</button>
      </div>
    `;

    // Eventos (delegación o directos)
    card.querySelector('.edit').addEventListener('click', () => editBlock(index));
    card.querySelector('.copy').addEventListener('click', () => copyBlock(index));
    card.querySelector('.delete').addEventListener('click', () => deleteBlock(index));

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
  document.getElementById('input-code').value = '';
  editingIndex = null;
}

function editBlock(index) {
  const blocks = loadBlocks();
  const block = blocks[index];
  document.getElementById('input-title').value = block.title;
  document.getElementById('input-code').value = block.code;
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
  const code = blocks[index].code;
  try {
    await navigator.clipboard.writeText(code);
    alert('¡Ya está en el portapapeles, vos!');
  } catch {
    alert('No se pudo copiar, *púchica*...');
  }
}

// ========== FILE SYSTEM ACCESS ==========
async function openLocalFile() {
  try {
    const [fileHandle] = await window.showOpenFilePicker({
      types: [
        {
          description: 'Archivos de código',
          accept: { 'text/plain': ['.txt', '.js', '.html', '.css', '.json'] }
        }
      ],
      multiple: false
    });
    const file = await fileHandle.getFile();
    const content = await file.text();
    document.getElementById('input-code').value = content;
    document.getElementById('input-title').value = file.name.replace(/\.[^/.]+$/, '');
  } catch (err) {
    if (err.name !== 'AbortError') {
      alert('No se abrió el archivo, *chueco*...');
    }
  }
}

async function saveToLocalFile(content, suggestedName = 'codigo.txt') {
  try {
    const handle = await window.showSaveFilePicker({
      suggestedName,
      types: [
        {
          description: 'Archivos de código',
          accept: { 'text/plain': ['.txt', '.js', '.html', '.css'] }
        }
      ]
    });
    const writable = await handle.createWritable();
    await writable.write(content);
    await writable.close();
    alert('¡Guardado, *cabal*!');
  } catch (err) {
    if (err.name !== 'AbortError') {
      alert('No se pudo guardar, *púchica*...');
    }
  }
}

// ========== PERSISTENCIA DE ALMACENAMIENTO ==========
async function requestPersistentStorage() {
  if (navigator.storage && navigator.storage.persist) {
    const isPersisted = await navigator.storage.persist();
    console.log(`Almacenamiento persistente: ${isPersisted}`);
  }
}

// ========== SHARE TARGET (recibir contenido) ==========
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data.type === 'SHARED_CONTENT') {
      const { title, code } = event.data;
      const blocks = loadBlocks();
      blocks.push({
        title: title || 'Compartido',
        code: code || ''
      });
      saveBlocks(blocks);
      renderBlocks();
      alert('¡Te compartieron un rollo, *púchica*!');
    }
  });
}

// ========== REGISTRO DE SERVICE WORKER Y SYNC ==========
async function registerSW() {
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.register('./service-worker.js');
      // Registrar Background Sync (si está disponible)
      if ('sync' in reg) {
        await reg.sync.register('sync-blocks');
      }
      console.log('Service Worker registrado, *cabal*');
    } catch (err) {
      console.error('SW falló:', err);
    }
  }
}

// ========== EVENTOS DE LA UI ==========
document.addEventListener('DOMContentLoaded', () => {
  renderBlocks();
  registerSW();
  requestPersistentStorage();

  document.getElementById('btn-add-block').addEventListener('click', () => {
    openModal();
    // Botón extra para abrir archivo local
    const modal = document.querySelector('.modal');
    if (!document.getElementById('btn-open-file')) {
      const btnOpen = document.createElement('button');
      btnOpen.id = 'btn-open-file';
      btnOpen.className = 'btn-secondary';
      btnOpen.textContent = 'ABRIR ARCHIVO';
      btnOpen.style.marginTop = '10px';
      btnOpen.addEventListener('click', openLocalFile);
      modal.insertBefore(btnOpen, modal.querySelector('.modal-actions'));
    }
  });

  document.getElementById('btn-cancel').addEventListener('click', closeModal);

  document.getElementById('btn-save').addEventListener('click', () => {
    const title = document.getElementById('input-title').value.trim();
    const code = document.getElementById('input-code').value.trim();
    if (!title || !code) {
      alert('¡No sea *chucho*, llená los dos campos!');
      return;
    }

    const blocks = loadBlocks();
    if (editingIndex !== null) {
      blocks[editingIndex] = { title, code };
    } else {
      blocks.push({ title, code });
    }
    saveBlocks(blocks);
    renderBlocks();
    closeModal();
  });

  // Cerrar modal al hacer clic fuera
  document.getElementById('modal-overlay').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeModal();
  });
});
