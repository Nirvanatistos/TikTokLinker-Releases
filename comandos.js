let comandos = [];
let cambiosGuardados = true;
let editIndex = -1;

function normalizeTimeout(value) {
    if (value === null || value === undefined || value === '') return 0;
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return Math.floor(parsed);
}

function sanitizeName(value) {
    return String(value || '').trim().replace(/^_+/, '').replace(/\s+/g, '');
}

function forceNumericCooldownInput() {
    const input = document.getElementById('cmdTimeout');
    if (!input) return;
    input.addEventListener('input', () => { input.value = input.value.replace(/[^\d]/g, ''); });
    input.addEventListener('blur', () => { input.value = String(normalizeTimeout(input.value)); });
}

async function cargarComandos() {
    try {
        const data = await window.electronAPI.readFile('Comandos/comandos.json');
        const parsed = JSON.parse(data || '[]');
        comandos = Array.isArray(parsed)
            ? parsed.map(cmd => ({ nombre: sanitizeName(cmd.nombre), timeout: normalizeTimeout(cmd.timeout) })).filter(cmd => cmd.nombre)
            : [];
    } catch (e) {
        console.error('[COMANDOS] Error cargando comandos:', e);
        comandos = [];
    }
    renderizarLista();
}

function renderizarLista() {
    const container = document.getElementById('cmdList');
    if (!container) return;
    container.innerHTML = '';

    if (comandos.length === 0) {
        container.innerHTML = '<div class="empty-state">No hay comandos guardados.</div>';
        return;
    }

    comandos.forEach((cmd, i) => {
        const item = document.createElement('div');
        item.className = `command-item${editIndex === i ? ' selected' : ''}`;

        const commandButton = document.createElement('button');
        commandButton.type = 'button';
        commandButton.className = 'command-select';
        commandButton.title = `Editar _${cmd.nombre}`;
        commandButton.innerHTML = `<span class="command-name">_${escapeHtml(cmd.nombre)}</span><span class="command-timeout">${normalizeTimeout(cmd.timeout)} s</span>`;
        commandButton.addEventListener('click', () => editarComando(i));

        const deleteButton = document.createElement('button');
        deleteButton.type = 'button';
        deleteButton.className = 'delete-command';
        deleteButton.title = `Eliminar _${cmd.nombre}`;
        deleteButton.setAttribute('aria-label', `Eliminar _${cmd.nombre}`);
        deleteButton.textContent = '×';
        deleteButton.addEventListener('click', event => {
            event.stopPropagation();
            eliminarComando(i);
        });

        item.appendChild(commandButton);
        item.appendChild(deleteButton);
        container.appendChild(item);
    });
}

function escapeHtml(value) {
    return String(value || '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function actualizarEstadoEditor() {
    const title = document.getElementById('editorTitle');
    const addButton = document.getElementById('addCmdBtn');
    const updateButton = document.getElementById('updateCmdBtn');

    if (editIndex >= 0) {
        if (title) title.textContent = 'Editar comando';
        if (addButton) addButton.disabled = true;
        if (updateButton) updateButton.disabled = false;
    } else {
        if (title) title.textContent = 'Nuevo comando';
        if (addButton) addButton.disabled = false;
        if (updateButton) updateButton.disabled = true;
    }
}

function limpiarFormulario() {
    document.getElementById('cmdName').value = '';
    document.getElementById('cmdTimeout').value = '';
    editIndex = -1;
    actualizarEstadoEditor();
    renderizarLista();
}

function obtenerFormulario() {
    return {
        nombre: sanitizeName(document.getElementById('cmdName').value),
        timeout: normalizeTimeout(document.getElementById('cmdTimeout').value)
    };
}

function existeNombreDuplicado(nombre, ignorarIndex = -1) {
    return comandos.some((cmd, index) => index !== ignorarIndex && cmd.nombre.toLowerCase() === nombre.toLowerCase());
}

function validarFormulario() {
    const { nombre, timeout } = obtenerFormulario();
    if (!nombre) {
        alert('Debes ingresar un nombre de comando.');
        return null;
    }
    if (existeNombreDuplicado(nombre, editIndex)) {
        alert('Ya existe un comando con ese nombre.');
        return null;
    }
    return { nombre, timeout };
}

function agregarComando() {
    const nuevo = validarFormulario();
    if (!nuevo) return;
    comandos.push(nuevo);
    cambiosGuardados = false;
    limpiarFormulario();
}

function actualizarComando() {
    if (editIndex < 0) return;
    const actualizado = validarFormulario();
    if (!actualizado) return;
    comandos[editIndex] = actualizado;
    cambiosGuardados = false;
    limpiarFormulario();
}

function editarComando(index) {
    const cmd = comandos[index];
    if (!cmd) return;
    editIndex = index;
    document.getElementById('cmdName').value = cmd.nombre;
    document.getElementById('cmdTimeout').value = normalizeTimeout(cmd.timeout);
    actualizarEstadoEditor();
    renderizarLista();
    document.getElementById('cmdName').focus();
}

async function eliminarComando(index) {
    const cmd = comandos[index];
    if (!cmd) return;

    const confirmado = await window.electronAPI.confirmDeleteCommand(cmd.nombre);
    if (!confirmado) return;

    comandos.splice(index, 1);
    cambiosGuardados = false;

    if (editIndex === index) {
        limpiarFormulario();
        return;
    }

    if (editIndex > index) editIndex--;
    renderizarLista();
}

async function guardarComandos() {
    try {
        const normalizados = comandos.map(cmd => ({ nombre: sanitizeName(cmd.nombre), timeout: normalizeTimeout(cmd.timeout) })).filter(cmd => cmd.nombre);
        await window.electronAPI.writeFile('Comandos/comandos.json', JSON.stringify(normalizados, null, 2));
        cambiosGuardados = true;
        await window.electronAPI.reloadMainWindow();
        window.close();
    } catch (error) {
        console.error('[COMANDOS] Error guardando comandos:', error);
        alert('No se pudieron guardar los comandos.');
    }
}

function cancelar() {
    if (!cambiosGuardados && !confirm('Hay cambios sin guardar. ¿Deseas cerrar igual?')) return;
    window.close();
}

document.addEventListener('DOMContentLoaded', async () => {
    forceNumericCooldownInput();
    actualizarEstadoEditor();
    await cargarComandos();

    document.getElementById('addCmdBtn').addEventListener('click', agregarComando);
    document.getElementById('updateCmdBtn').addEventListener('click', actualizarComando);
    document.getElementById('clearCmdBtn').addEventListener('click', limpiarFormulario);
    document.getElementById('saveBtn').addEventListener('click', guardarComandos);
    document.getElementById('cancelBtn').addEventListener('click', cancelar);

    document.getElementById('cmdName').addEventListener('keydown', e => {
        if (e.key === 'Enter') {
            e.preventDefault();
            editIndex >= 0 ? actualizarComando() : agregarComando();
        }
    });

    document.getElementById('cmdTimeout').addEventListener('keydown', e => {
        if (e.key === 'Enter') {
            e.preventDefault();
            editIndex >= 0 ? actualizarComando() : agregarComando();
        }
    });
});
