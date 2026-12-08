let viewerCount = 0;
let likeCount = 0;
let diamondsCount = 0;
let ttsEnabled = true;
let selectedVoice = null;
let voiceChoice = '';
let isConnected = false;

if (!window.settings) window.settings = {};

// === Comandos ===
const commandCooldowns = Object.create(null);
let commandCooldownInterval = null;

function normalizeTimeout(value) {
    if (value === null || value === undefined || value === '') return 0;
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return Math.floor(parsed);
}

async function loadAllowedCommands() {
    try {
        console.log('[CMD] Cargando comandos permitidos...');
        const data = await window.electronAPI.readFile('Comandos/comandos.json');
        console.log('[CMD] Datos cargados:', data);

        if (!data || !data.trim()) {
            console.warn('[CMD] Archivo comandos.json está vacío');
            return [];
        }

        const commands = JSON.parse(data.replace(/^\uFEFF/, ''));

        const normalizedCommands = commands.map(cmd => ({
            ...cmd,
            nombre: String(cmd.nombre || '').trim().replace(/^_+/, ''),
            timeout: normalizeTimeout(cmd.timeout)
        })).filter(cmd => cmd.nombre);

        console.log(`[CMD] Comandos permitidos: ${normalizedCommands.map(c => c.nombre).join(', ')}`);
        return normalizedCommands;
    } catch (e) {
        console.error('[CMD] ❌ Error cargando comandos.json:', e);
        return [];
    }
}

function formatRemainingTime(ms) {
    const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    return [
        String(hours).padStart(2, '0'),
        String(minutes).padStart(2, '0'),
        String(seconds).padStart(2, '0')
    ].join(':');
}

function formatHumanRemainingTime(ms) {
    const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    const parts = [];
    if (hours > 0) parts.push(`${hours} hora${hours === 1 ? '' : 's'}`);
    if (minutes > 0) parts.push(`${minutes} minuto${minutes === 1 ? '' : 's'}`);
    if (seconds > 0 || parts.length === 0) parts.push(`${seconds} segundo${seconds === 1 ? '' : 's'}`);

    return parts.join(' y ');
}

function addInternalAlert(text) {
    const container = $('.chat-messages');

    if (container.find('div').length > 500) {
        container.find('div').slice(0, 200).remove();
    }

    container.append(`
        <div style="background-color: rgba(255, 140, 0, 0.10); border-left: 2px solid #FF8C00;">
            <span>
                <b style="color:#FF8C00;">Sistema:</b>
                <span style="color:#FFD39B;">${sanitize(text)}</span>
            </span>
        </div>
    `);

    container.animate({ scrollTop: container[0].scrollHeight }, 100);
}

function renderCommandCooldowns() {
    const panel = document.getElementById('cooldownsPanel');
    const list = document.getElementById('cooldownsList');

    if (!panel || !list) return;

    const activeEntries = Object.entries(commandCooldowns)
        .filter(([, data]) => data && data.expiresAt > Date.now())
        .sort((a, b) => a[1].expiresAt - b[1].expiresAt);

    if (activeEntries.length === 0) {
        panel.style.display = 'none';
        list.innerHTML = '';
        return;
    }

    panel.style.display = 'block';
    list.innerHTML = activeEntries.map(([cmdName, data]) => {
        const remaining = data.expiresAt - Date.now();
        return `
            <div class="cooldown-item">
                <span class="cooldown-name">_${sanitize(cmdName)}</span>
                <span class="cooldown-time">${formatRemainingTime(remaining)}</span>
            </div>
        `;
    }).join('');
}

function startCooldownRenderer() {
    if (commandCooldownInterval) return;

    commandCooldownInterval = setInterval(() => {
        const now = Date.now();

        Object.keys(commandCooldowns).forEach(cmdName => {
            const cooldown = commandCooldowns[cmdName];
            if (!cooldown) return;

            if (cooldown.expiresAt <= now) {
                delete commandCooldowns[cmdName];

                console.log(`[CMD] ✅ Comando desbloqueado: ${cmdName}`);
                addInternalAlert(`El comando _${cmdName} ha sido habilitado nuevamente.`);

                if (ttsEnabled && isConnected) {
                    speakText(`el comando ${cmdName} ha sido habilitado nuevamente`);
                }
            }
        });

        renderCommandCooldowns();

        if (Object.keys(commandCooldowns).length === 0) {
            clearInterval(commandCooldownInterval);
            commandCooldownInterval = null;
        }
    }, 1000);
}

function activateCommandCooldown(cmdName, timeoutSeconds) {
    const safeTimeout = normalizeTimeout(timeoutSeconds);
    if (safeTimeout <= 0) return;

    const expiresAt = Date.now() + (safeTimeout * 1000);

    commandCooldowns[cmdName] = { expiresAt };

    console.log(`[CMD] 🔒 Comando bloqueado por ${safeTimeout} segundos`);
    renderCommandCooldowns();
    startCooldownRenderer();
}

async function handleCommand(comment) {
    const match = comment.match(/(?:^|\s)_([a-zA-Z0-9_]+)/);
    if (!match) return;

    const requestedName = match[1].toLowerCase();
    const allowed = await loadAllowedCommands();
    const command = allowed.find(item => item.nombre.toLowerCase() === requestedName);
    if (!command) return;

    const name = command.nombre;
    const currentCooldown = commandCooldowns[name];
    if (currentCooldown && currentCooldown.expiresAt > Date.now()) {
        const remainingMs = currentCooldown.expiresAt - Date.now();
        addInternalAlert(`El comando _${name} estar\u00e1 disponible en ${formatHumanRemainingTime(remainingMs)}.`);
        renderCommandCooldowns();
        return;
    }

    const status = await window.electronAPI.queueSammiCommand(name);
    if (status === 'queued') activateCommandCooldown(name, command.timeout);
    if (status === 'error') addInternalAlert(`No se pudo crear ${name}.txt para SAMMI.`);
}

// === TTS ===
function speakText(text) {
    if (!ttsEnabled || !selectedVoice) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = selectedVoice;
    utterance.lang = selectedVoice.lang;
    utterance.rate = 1;
    window.speechSynthesis.speak(utterance);
}

function loadVoices() {
    const select = document.getElementById('voiceSelect');
    if (!select) return;

    const voices = (window.speechSynthesis?.getVoices() ?? [])
        .filter(voice => voice.localService && /^Microsoft\b/i.test(voice.name) && /^es(?:[-_]|$)/i.test(voice.lang));
    const preferredLanguage = navigator.language.toLowerCase();
    selectedVoice = voices.find(voice => voice.voiceURI === voiceChoice)
        ?? voices.find(voice => voice.default)
        ?? voices.find(voice => voice.lang.toLowerCase() === preferredLanguage)
        ?? voices[0]
        ?? null;
    const options = voices.map(voice => new Option(voice.name, voice.voiceURI));
    select.replaceChildren(...(options.length ? options : [new Option('Sin voces de Windows en espa\u00f1ol', '')]));
    select.value = selectedVoice?.voiceURI ?? '';
    select.disabled = !selectedVoice;
    $('#previewTTS').prop('disabled', !ttsEnabled || !selectedVoice);
    $('#voiceStatus').text(selectedVoice ? '' : 'Agrega una voz en Configuraci\u00f3n de voz de Windows.');
}

// === Funciones auxiliares ===
function sanitize(text) {
    return String(text || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function generateUsernameLink(data) {
    const uid = data.uniqueId || data.username || 'user';
    return `<a class="usernamelink" href="https://www.tiktok.com/@${encodeURIComponent(uid)}" target="_blank">${sanitize(uid)}</a>`;
}

function addChatItem(color, data, text) {
    const container = $('.chat-messages');

    if (container.find('div').length > 500) {
        container.find('div').slice(0, 200).remove();
    }

    const profilePic = data.profilePictureUrl || data.profilePicture || '';
    const uid = data.uniqueId || data.username || 'user';

    container.append(`
        <div>
            <img class="miniprofilepicture" src="${sanitize(profilePic)}">
            <span>
                <b>${generateUsernameLink({ uniqueId: uid })}:</b>
                <span style="color:${color}">${sanitize(text)}</span>
            </span>
        </div>
    `);

    container.animate({ scrollTop: container[0].scrollHeight }, 100);
}

// === Donations ===
const donationsDir = 'donations';
const donationsIndexFile = `${donationsDir}/all.txt`;
const lastDonationFile = `${donationsDir}/lastdonation.txt`;
const lastDonorFile = `${donationsDir}/lastdonor.txt`;
const lastDonorProfilePicFile = `${donationsDir}/lastdonorprofilepic.png`;
const donationEventFile = `${donationsDir}/donationevent.txt`;

function safeName(text) {
    return String(text || 'unknown')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'unknown';
}

function normalizeGiftName(text) {
    return String(text || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function isFanClubHeartGift(giftName) {
    const normalized = normalizeGiftName(giftName);

    return (
        normalized === 'corazon' ||
        normalized === 'heart me' ||
        normalized === 'heartme' ||
        normalized.includes('heart me') ||
        normalized.includes('corazon')
    );
}

function isQuieremeGift(giftName) {
    const normalized = normalizeGiftName(giftName)
        .replace(/[_-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    return (
        normalized === 'quiereme' ||
        normalized === 'heart me' ||
        normalized === 'heartme' ||
        normalized === 'corazon' ||
        normalized === 'corazoncito'
    );
}

function buildLastDonationText(giftName, repeatCount) {
    if (isFanClubHeartGift(giftName) && Number(repeatCount) === 1) {
        return `Se ha unido \n al club de Fans`;
    }

    return `${repeatCount} ${giftName}`;
}

function buildDonationTTS(uniqueId, giftName, repeatCount) {
    if (isQuieremeGift(giftName)) {
        return `${uniqueId}: una monedita por el amor del señor, gracias por su quiereme`;
    }

    if (isFanClubHeartGift(giftName) && Number(repeatCount) === 1) {
        return `${uniqueId} se ha unido al club de fans. Estamos preparando al gatito...`;
    }

    return `${uniqueId} ha donado ${repeatCount} ${giftName}. Estamos preparando al gatito...`;
}

async function saveLastDonorProfilePic(profilePictureUrl) {
    if (!profilePictureUrl) return;

    try {
        const canvas = document.createElement('canvas');
        canvas.width = 215;
        canvas.height = 215;
        const ctx = canvas.getContext('2d');

        const img = new Image();
        img.crossOrigin = 'anonymous';

        img.onload = async () => {
            try {
                ctx.drawImage(img, 0, 0, 215, 215);
                const pngDataUrl = canvas.toDataURL('image/png');
                const successImg = await window.electronAPI.saveImage(lastDonorProfilePicFile, pngDataUrl);

                if (successImg) {
                    console.log(`[GIFT] Imagen guardada en ${lastDonorProfilePicFile}`);
                }
            } catch (err) {
                console.error('[GIFT] Error guardando imagen del donante:', err);
            }
        };

        img.onerror = () => {
            console.error('[GIFT] Error cargando imagen del donante');
        };

        img.src = profilePictureUrl;
    } catch (err) {
        console.error('[GIFT] Error procesando imagen del donante:', err);
    }
}

async function ensureDonationsDir() {
    try {
        await window.electronAPI.createFile(`${donationsDir}/.keep`, '');
        setTimeout(() => {
            window.electronAPI.deleteFile(`${donationsDir}/.keep`).catch(() => {});
        }, 100);
    } catch (err) {
        console.error('[GIFT] Error creando directorio donations:', err);
    }
}

async function appendDonationRecord(line) {
    try {
        let current = '';

        try {
            current = await window.electronAPI.readFile(donationsIndexFile);
        } catch (_) {}

        const next = current && current.trim()
            ? `${current.trim()}\n${line}`
            : line;

        await window.electronAPI.writeFile(donationsIndexFile, next);
    } catch (err) {
        console.error('[GIFT] Error guardando donation record:', err);
    }
}

async function handleGift(data) {
    try {
        const giftType = data.giftType ?? data.gift?.gift_type ?? 0;
        const repeatEnd = data.repeatEnd === true || data.gift?.repeat_end === 1;
        const repeatCount = Number(data.repeatCount ?? data.gift?.repeat_count ?? 1) || 1;

        const uniqueId = data.uniqueId || data.username || 'unknown_user';
        const nickname = data.nickname || uniqueId;
        const profilePictureUrl = data.profilePictureUrl || data.profilePicture || '';

        const giftName =
            data.giftName ||
            data.originalName ||
            data.describe ||
            `gift_${data.giftId || 'unknown'}`;

        const giftId = data.giftId || data.gift?.gift_id || 'unknown';
        const diamondCount = Number(data.diamondCount ?? 0) || 0;

        if (giftType === 1 && !repeatEnd) {
            console.log('[GIFT] Streak en progreso, esperando fin...');
            return;
        }

        const now = new Date().toISOString();
        const safeGift = safeName(giftName);
        const filePath = `${donationsDir}/${safeGift}.txt`;
        const line = `${now}|${uniqueId}|${nickname}|${giftName}|${repeatCount}|${diamondCount}|${giftId}`;

        const lastDonationText = buildLastDonationText(giftName, repeatCount);
        const donationTTS = buildDonationTTS(uniqueId, giftName, repeatCount);

        let perGiftCurrent = '';

        try {
            perGiftCurrent = await window.electronAPI.readFile(filePath);
        } catch (_) {}

        const perGiftNext = perGiftCurrent && perGiftCurrent.trim()
            ? `${perGiftCurrent.trim()}\n${line}`
            : line;

        await window.electronAPI.writeFile(filePath, perGiftNext);

        if (isQuieremeGift(giftName)) {
            const quieremeToken = [
                Date.now(),
                uniqueId,
                giftId,
                giftName,
                repeatCount,
                diamondCount
            ].join('|');

            const quieremeFile = `${donationsDir}/quiereme.txt`;

            await window.electronAPI.writeFile(quieremeFile, quieremeToken);
            console.log(`[GIFT] Quiéreme detectado: ${quieremeFile} creado`);
        }

        await appendDonationRecord(line);

        await window.electronAPI.writeFile(lastDonationFile, lastDonationText);
        await window.electronAPI.writeFile(lastDonorFile, uniqueId);

        const donationEventToken = [
            Date.now(),
            uniqueId,
            giftId,
            giftName,
            repeatCount,
            diamondCount
        ].join('|');
        await window.electronAPI.writeFile(donationEventFile, donationEventToken);

        await saveLastDonorProfilePic(profilePictureUrl);

        console.log(`[GIFT] Guardado: ${giftName} x${repeatCount} de ${uniqueId}`);
        console.log(`[GIFT] ${lastDonationFile} => ${JSON.stringify(lastDonationText)}`);
        console.log(`[GIFT] ${lastDonorFile} => ${uniqueId}`);
        console.log(`[GIFT] ${donationEventFile} => ${donationEventToken}`);

        const chatContainer = $('.chat-messages');
        chatContainer.append(`
            <div style="background-color: rgba(0, 191, 255, 0.10); border-left: 2px solid #00BFFF;">
                <img class="miniprofilepicture" src="${sanitize(profilePictureUrl)}" alt="${sanitize(uniqueId)}">
                <span>
                    <b style="color:#00BFFF;">${sanitize(nickname)}</b>
                    <span style="color:#00BFFF;"> ha donado ${sanitize(String(repeatCount))} ${sanitize(giftName)}</span>
                    <span style="color:#87CEFA;"> (${diamondCount} diamantes c/u)</span>
                </span>
            </div>
        `);
        chatContainer.animate({ scrollTop: chatContainer[0].scrollHeight }, 100);

        if (ttsEnabled && isConnected) {
            speakText(donationTTS);
        }
    } catch (err) {
        console.error('[GIFT] Error procesando gift:', err);
    }
}

function setLiveStatus(connected, text) {
    isConnected = connected;
    $('#stateText').text(text).attr('data-connected', connected);
    $('#connectButton').val(connected ? 'DESCONECTAR' : 'CONECTAR');
    $('#uniqueIdInput').prop('disabled', connected);
}

async function toggleLiveConnection() {
    const button = $('#connectButton');
    if (button.prop('disabled')) return;
    button.prop('disabled', true);

    try {
        if (isConnected) {
            await window.electronAPI.disconnectLive();
            setLiveStatus(false, 'DESCONECTADO DE TIKTOK LIVE');
            return;
        }

        viewerCount = 0;
        likeCount = 0;
        updateRoomStats();
        $('#stateText').text('CONECTANDO A TIKTOK LIVE...');
        const result = await window.electronAPI.connectLive($('#uniqueIdInput').val());
        setLiveStatus(!result.error, result.error || `CONECTADO A @${result.handle}`);
    } catch (error) {
        console.error('[LIVE]', error);
        setLiveStatus(false, 'ERROR DE CONEXIÓN A TIKTOK LIVE');
    } finally {
        button.prop('disabled', false);
    }
}

async function handleLiveEvent({ event, data }) {
    try {
        switch (event) {
            case 'streamEnd':
                setLiveStatus(false, 'EL DIRECTO FINALIZÓ');
                break;

            case 'disconnected':
                if (isConnected) setLiveStatus(false, 'DESCONECTADO DE TIKTOK LIVE');
                break;

            case 'chat': {
                const uid = data.uniqueId || data.username || 'user';
                const comment = data.comment || data.message || '';

                console.log(`[CHAT] ${uid}: ${comment}`);
                addChatItem('', { uniqueId: uid, profilePictureUrl: data.profilePictureUrl }, comment);

                if (data.historical) break;

                try {
                    await handleCommand(comment);

                    const textToSpeak = comment.replace(/(^|\s)_[a-zA-Z0-9_]+/g, '$1').trim();

                    if (ttsEnabled && isConnected && textToSpeak) {
                        speakText(`${uid} dice: ${textToSpeak}`);
                    }
                } catch (error) {
                    console.error('[CHAT] Error procesando mensaje:', error);
                }
                break;
            }

            case 'like': {
                if (Number.isFinite(data.totalLikeCount)) {
                    likeCount = data.totalLikeCount;
                    updateRoomStats();
                }
                break;
            }

            case 'roomUser': {
                if (Number.isFinite(data.viewerCount)) {
                    viewerCount = data.viewerCount;
                    updateRoomStats();
                }
                break;
            }

            case 'gift': {
                console.log('[GIFT JSON]', JSON.stringify(data, null, 2));
                await handleGift(data);
                break;
            }

            case 'follow': {
                console.log('[FOLLOW] Evento recibido:', data);
                await saveLastFollower(data);
                break;
            }

            default:
                break;
        }
    } catch (error) {
        console.error('[LIVE] Error procesando evento:', error);
    }
}

function updateRoomStats() {
    $('#roomStats').html(`<span>Espectadores <b>${viewerCount.toLocaleString()}</b></span><span>Me gusta <b>${likeCount.toLocaleString()}</b></span>`);
}

// === Base de datos de followers ===
let followersDB = new Set();

async function loadFollowersDB() {
    try {
        const data = await window.electronAPI.readFile('followersdb.txt');

        if (data) {
            const lines = data.split('\n').filter(line => line.trim());
            followersDB = new Set(lines);
            console.log(`[DB] Cargados ${followersDB.size} followers de la base de datos`);
        } else {
            console.log('[DB] Base de datos vacía, creando nueva');
        }
    } catch (err) {
        console.log('[DB] Base de datos no encontrada, creando nueva');
        followersDB = new Set();
    }
}

async function saveFollowerToDB(uniqueId) {
    try {
        followersDB.add(uniqueId);
        const dbContent = Array.from(followersDB).join('\n');
        await window.electronAPI.writeFile('followersdb.txt', dbContent);
        console.log(`[DB] ${uniqueId} agregado a followersdb.txt`);
    } catch (err) {
        console.error('[DB] Error guardando en base de datos:', err);
    }
}

async function isFollowerNew(uniqueId) {
    return !followersDB.has(uniqueId);
}

async function saveLastFollower(data) {
    try {
        const uniqueId = data.uniqueId || data.username || 'unknown_user';
        const profilePictureUrl = data.profilePictureUrl || data.profilePicture || '';

        if (!await isFollowerNew(uniqueId)) {
            console.log(`[FOLLOW] ${uniqueId} ya está en la base de datos, ignorando`);
            return;
        }

        console.log(`[FOLLOW] Nuevo follow detectado: ${uniqueId}`);

        await saveFollowerToDB(uniqueId);

        await window.electronAPI.writeFile('public/lastfollower.txt', uniqueId);
        console.log('[FOLLOW] Nick guardado en public/lastfollower.txt:', uniqueId);

        if (ttsEnabled && isConnected) {
            speakText(` ${uniqueId} ha dado follow al canal. Muchas gracias`);
        }

        const chatContainer = $('.chat-messages');
        chatContainer.append(`
            <div style="background-color: rgba(255, 215, 0, 0.10); border-left: 2px solid #FFD700;">
                <img class="miniprofilepicture" src="${sanitize(profilePictureUrl)}" alt="${sanitize(uniqueId)}">
                <span>
                    <b style="color:#FFD700;">${sanitize(uniqueId)}</b>
                    <span style="color:#FFD700;"> ¡Ha dado FOLLOW!</span>
                </span>
            </div>
        `);
        chatContainer.animate({ scrollTop: chatContainer[0].scrollHeight }, 100);

        if (profilePictureUrl) {
            try {
                const canvas = document.createElement('canvas');
                canvas.width = 215;
                canvas.height = 215;
                const ctx = canvas.getContext('2d');

                const img = new Image();
                img.crossOrigin = 'anonymous';

                img.onload = async () => {
                    ctx.drawImage(img, 0, 0, 215, 215);
                    const pngDataUrl = canvas.toDataURL('image/png');
                    const successImg = await window.electronAPI.saveImage('public/lastfollowerprofilepic.png', pngDataUrl);

                    if (successImg) {
                        console.log('[FOLLOW] Imagen guardada en public/lastfollowerprofilepic.png');
                    }
                };

                img.onerror = () => {
                    console.error('[FOLLOW] Error cargando imagen de perfil');
                };

                img.src = profilePictureUrl;
            } catch (err) {
                console.error('[FOLLOW] Error procesando imagen:', err);
            }
        }
    } catch (err) {
        console.error('[FOLLOW] Error guardando follower:', err);
    }
}

// === Inicialización ===
$(document).ready(async () => {
    if (!window.electronAPI) return;

    await loadFollowersDB();
    await ensureDonationsDir();
    renderCommandCooldowns();

    window.electronAPI.onLiveEvent(handleLiveEvent);
    $('#openCommands').click(() => window.electronAPI.openCommands());
    $('#connectButton').click(toggleLiveConnection);
    $('#uniqueIdInput').on('keyup', e => {
        if (e.key === 'Enter') toggleLiveConnection();
    });

    $('#toggleTTS').click(() => {
        ttsEnabled = !ttsEnabled;
        if (!ttsEnabled) window.speechSynthesis?.cancel();
        $('#toggleTTS').attr('aria-pressed', ttsEnabled).text(ttsEnabled ? 'Voz activa' : 'Voz silenciada');
        $('#previewTTS').prop('disabled', !ttsEnabled || !selectedVoice);
    });
    $('#previewTTS').click(() => speakText('Hola. Esta es la voz que leerá los mensajes de tu directo.'));
    $('#voiceSelect').on('change', event => {
        window.speechSynthesis?.cancel();
        voiceChoice = event.target.value;
        localStorage.setItem('studioVoice', voiceChoice);
        $('#voiceStatus').text('');
        loadVoices();
    });
    window.speechSynthesis?.addEventListener('voiceschanged', loadVoices);
    voiceChoice = localStorage.getItem('studioVoice') ?? '';
    window.addEventListener('focus', loadVoices);
    $('#windowsVoices').click(() => window.electronAPI.openWindowsVoices());
    loadVoices();
    updateRoomStats();
});
