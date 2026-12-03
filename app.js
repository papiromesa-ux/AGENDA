// ========== 6. SONIDOS GENERADOS POR CÓDIGO (WEB AUDIO API) ==========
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

// ========== 10. QUITAR PANTALLA DE CARGA ==========
window.addEventListener('load', () => {
  setTimeout(() => {
    document.getElementById('loader').classList.add('hidden');
    playSound('success'); // Suena al cargar
  }, 2500); // 2.5 segundos de humo
});

// ========== SEGURIDAD ==========
function sanitizeHTML(dirty) {
  return DOMPurify.sanitize(dirty, {
    ALLOWED_TAGS: ['b', 'i', 'em', 'strong', 'code', 'pre', 'br', 'p'],
    ALLOWED_ATTR: []
  });
}

const STORAGE_KEY = 'codeagenda_blocks';

function loadBlocks() {
  const raw = sessionStorage.getItem(STORAGE_KEY);
  return raw ? JSON.parse(raw) : [];
}

function saveBlocks(blocks) {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(blocks));
}

function renderBlocks() {
  const container = document.getElementById('blocks-list');
  const blocks = loadBlocks();
  container.innerHTML = ''; 

  blocks.forEach((block, index) => {
    const card = document.createElement('div');
    card.className = 'block-card';
    
    // Asignar delay para animacion en cascada
    card.style.animationDelay = `${index * 0.1}s`;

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

    card.querySelector('.edit').addEventListener('click', () => { playSound('click'); editBlock(index); });
    card.querySelector('.copy').addEventListener('click', () => { playSound('success'); copyBlock(index); });
    card.querySelector('.delete').addEventListener('click', () => { playSound('click'); deleteBlock(index); });

    container.appendChild(card);
  });
}

// CRUD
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
  document.getElementById('input-title').value = blocks[index].title;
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

// ========== 4. PICTURE-IN-PICTURE (PANTALLA FLOTANTE) ==========
document.getElementById('btn-pip').addEventListener('click', async () => {
  playSound('click');
  if (!('documentPictureInPicture' in window)) {
    alert('Tu navegador no soporta el modo flotante (usá Chrome o Edge).');
    return;
  }
  try {
    const pipWindow = await window.documentPictureInPicture.requestWindow({
      width: 400,
      height: 600,
    });

    // Copiar estilos al modo flotante
    [...document.styleSheets].forEach((styleSheet) => {
      try {
        const cssRules = [...styleSheet.cssRules].map((rule) => rule.cssText).join('');
        const style = document.createElement('style');
        style.textContent = cssRules;
        pipWindow.document.head.appendChild(style);
      } catch (e) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = styleSheet.href;
        pipWindow.document.head.appendChild(link);
      }
    });

    // Mover el main al PiP
    const mainContent = document.querySelector('main');
    pipWindow.document.body.append(mainContent);

    // Regresar el main al cerrar
    pipWindow.addEventListener('pagehide', () => {
      document.body.append(mainContent);
    });
  } catch (err) {
    console.log('PiP Error:', err);
  }
});

// ========== 9. LÓGICA DE ACCESIBILIDAD ==========
const btnAcc = document.getElementById('btn-accessibility');
const accMenu = document.getElementById('accessibility-menu');
const root = document.documentElement;
let currentSize = 1.1;

btnAcc.addEventListener('click', () => {
  playSound('click');
  accMenu.classList.toggle('active');
});

document.getElementById('btn-text-up').addEventListener('click', () => {
  currentSize += 0.1;
  root.style.setProperty('--font-size-base', `${currentSize}rem`);
});
document.getElementById('btn-text-down').addEventListener('click', () => {
  currentSize = Math.max(0.8, currentSize - 0.1);
  root.style.setProperty('--font-size-base', `${currentSize}rem`);
});
document.getElementById('btn-contrast').addEventListener('click', () => {
  document.body.classList.toggle('high-contrast');
});


// ========== EVENTOS DE LA UI ==========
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
    playSound('success');
  });

  document.getElementById('modal-overlay').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeModal();
  });
});
