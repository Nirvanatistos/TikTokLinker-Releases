function userData({ user }) {
    return {
        uniqueId: user?.uniqueId || user?.id,
        nickname: user?.nickname,
        profilePictureUrl: user?.avatarLarge?.urlList?.[0] || user?.avatarThumb?.urlList?.[0]
    };
}

const eventAdapters = {
    follow: userData,
    like: data => ({ totalLikeCount: Number(data.total ?? data.totalLikeCount) }),
    roomUserSeq: data => ({ viewerCount: Number(data.viewerCount ?? data.total) }),
    gift: data => ({
        ...userData(data),
        giftId: data.giftId || data.gift?.id,
        giftName: data.gift?.name || data.gift?.describe,
        giftType: data.gift?.type,
        diamondCount: data.gift?.diamondCount,
        repeatCount: data.repeatCount,
        repeatEnd: data.isStreakOver ?? (Number(data.repeatEnd) === 1)
    })
};

function isHistoricalChat(data, liveSince, delivery) {
    if (delivery?.isHistory !== undefined) return delivery.isHistory;
    if (!liveSince) return true;
    const created = Number(data.common?.createTime);
    // A quiet room can deliver its first chat packet long after the initial replay.
    const initial = delivery?.initial === true && Date.now() - liveSince < 2000;
    if (!Number.isSafeInteger(created) || created <= 0) return initial;
    const openedAt = created < 1e12 ? Math.floor(liveSince / 1000) : liveSince;
    return created < openedAt || (created === openedAt && initial);
}

function createLiveSession(sendEvent, extraEvents = {}) {
    let active = null;

    async function disconnect() {
        const connection = active;
        active = null;
        connection?.client?.disconnect();
    }

    async function connect(username) {
        const handle = typeof username === 'string' ? username.trim().replace(/^@/, '') : '';
        if (!/^[a-zA-Z0-9_.]{1,24}$/.test(handle)) {
            return { error: 'Ingresa un nombre de usuario válido de TikTok.' };
        }
        if (active) return { error: 'Ya hay una conexión a TikTok LIVE en curso.' };

        const connection = { client: null };
        active = connection;
        let timeout;
        let lastError;
        let liveSince;

        function send(event, data) {
            if (active === connection) sendEvent(event, data);
        }

        try {
            const { TikTokLiveClient } = await import('piratetok-live-js');
            if (active !== connection) return { error: 'Se canceló la conexión a TikTok LIVE.' };
            const client = new TikTokLiveClient(handle).language('es');
            connection.client = client;

            client.on('chat', (data, delivery) => send('chat', {
                ...userData(data),
                comment: data.content,
                historical: isHistoricalChat(data, liveSince, delivery)
            }));
            client.on('reconnecting', () => {
                if (liveSince) liveSince = Date.now();
            });
            for (const [event, adapt] of Object.entries(eventAdapters)) {
                client.on(event, data => send(event === 'roomUserSeq' ? 'roomUser' : event, adapt(data)));
            }
            for (const [event, target] of Object.entries(extraEvents)) {
                client.on(event, data => send(target, { ...data, ...userData(data) }));
            }
            client.on('error', error => {
                lastError = error;
                console.error('[LIVE]', error);
            });
            client.on('liveEnded', () => {
                send('streamEnd');
                if (active === connection) disconnect();
            });
            client.on('disconnected', () => {
                send('disconnected');
                if (active === connection) active = null;
            });

            const opening = client.connect().then(roomId => {
                liveSince = Date.now();
                if (active !== connection) client.disconnect();
                return roomId;
            });
            const deadline = new Promise((_, reject) => {
                timeout = setTimeout(() => reject(lastError ?? new Error('Tiempo de conexión agotado.')), 45000);
            });
            const roomId = await Promise.race([opening, deadline]);
            if (active !== connection) {
                client.disconnect();
                return { error: 'Se cerró la conexión a TikTok LIVE.' };
            }
            return { handle, roomId };
        } catch (error) {
            if (active === connection) disconnect();
            if (error.name === 'HostNotOnlineError') {
                return { error: `@${handle} no está transmitiendo.` };
            }
            console.error('[LIVE] Error de conexión:', error);
            if (error.name === 'TtwidMissingError') {
                return { error: 'TikTok no inició la sesión pública. Vuelve a intentar la conexión.' };
            }
            if (['ENOTFOUND', 'EAI_AGAIN'].includes(error.cause?.code)) {
                return { error: 'El programa no pudo resolver la dirección de TikTok. Revisa tu conexión.' };
            }
            return { error: `No se pudo conectar con @${handle}. Revisa el directo y vuelve a intentarlo.` };
        } finally {
            clearTimeout(timeout);
        }
    }

    return { connect, disconnect };
}

function createNodeLiveSession(nodePath, sendEvent) {
    const { spawn } = require('node:child_process');
    let child;
    function disconnect() {
        const previous = child;
        child = null;
        previous?.kill();
    }

    function connect(username) {
        if (child) return Promise.resolve({ error: 'Ya hay una conexión a TikTok LIVE en curso.' });
        return new Promise(resolve => {
            let connected = false;
            const worker = spawn(nodePath, [__filename], {
                windowsHide: true,
                stdio: ['ignore', 'ignore', 'inherit', 'ipc']
            });
            child = worker;
            worker.on('message', message => {
                if (child !== worker) return;
                if (message.result) {
                    connected = !message.result.error;
                    resolve(message.result);
                    if (message.result.error) disconnect();
                } else {
                    sendEvent(message.event, message.data);
                    if (connected && ['streamEnd', 'disconnected'].includes(message.event)) disconnect();
                }
            });
            worker.once('exit', () => {
                if (child === worker) {
                    child = null;
                    sendEvent('disconnected');
                }
                resolve({ error: 'Se cerró la conexión a TikTok LIVE.' });
            });
            worker.once('error', error => {
                console.error('[LIVE]', error);
                if (child === worker) child = null;
                resolve({ error: 'No se pudo iniciar el proceso local de TikTok LIVE.' });
            });
            worker.send({ username }, error => {
                if (!error) return;
                if (child === worker) disconnect();
                resolve({ error: 'No se pudo iniciar el proceso local de TikTok LIVE.' });
            });
        });
    }

    return { connect, disconnect };
}

if (require.main === module && process.send) {
    const session = createLiveSession((event, data) => process.send?.({ event, data }));
    process.once('message', async ({ username }) => {
        process.send?.({ result: await session.connect(username) });
    });
    process.once('disconnect', () => process.exit(0));
}

module.exports = { createLiveSession, createNodeLiveSession };
