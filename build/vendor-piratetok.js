// Rebuild vendor/piratetok-live-js-0.3.0-studio.1.tgz from the upstream 0.3.0 package.
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const upstream = path.resolve(process.argv[2] || path.join(root, 'node_modules/piratetok-live-js'));
const manifest = JSON.parse(fs.readFileSync(path.join(upstream, 'package.json'), 'utf8'));
if (manifest.name !== 'piratetok-live-js' || manifest.version !== '0.3.0') {
    throw new Error('Provide an unpacked piratetok-live-js@0.3.0 directory.');
}

const stage = fs.mkdtempSync(path.join(__dirname, 'piratetok-vendor-'));
const vendor = path.join(root, 'vendor');
fs.mkdirSync(vendor, { recursive: true });
try {
    for (const file of ['dist', 'LICENSE', 'README.md']) {
        fs.cpSync(path.join(upstream, file), path.join(stage, file), { recursive: true });
    }
    manifest.version = '0.3.0-studio.1';
    delete manifest.scripts;
    fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify(manifest, null, 2));

    function replace(file, before, after) {
        const target = path.join(stage, 'dist', file);
        const original = fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n');
        if (!original.includes(before)) throw new Error(`Upstream patch target changed: ${file}`);
        fs.writeFileSync(target, original.replace(before, after));
    }

    replace('connection/wss.js',
        '        ws.on("message", (raw) => {',
        '        const delivery = { firstChatBatch: true };\n        ws.on("message", (raw) => {');
    replace('connection/wss.js',
        'processFrame(raw, ws, roomId, callbacks)',
        'processFrame(raw, ws, roomId, callbacks, delivery)');
    replace('connection/wss.js',
        'function processFrame(raw, ws, roomId, callbacks)',
        'function processFrame(raw, ws, roomId, callbacks, delivery)');
    replace('connection/wss.js', '            for (const msg of response.messages ?? []) {', `            let containsChat = false;
            for (const msg of response.messages ?? []) {
                const isChat = msg.method === "WebcastChatMessage";
                containsChat ||= isChat;`);
    replace('connection/wss.js', '                    callbacks.onEvent(evt);\n                }\n            }',
        `                    if (isChat) {
                        evt.delivery = {
                            isHistory: Object.hasOwn(msg, "isHistory") ? msg.isHistory : undefined,
                            initial: response.isFirst || delivery.firstChatBatch
                        };
                    }
                    callbacks.onEvent(evt);
                }
            }
            if (containsChat) delivery.firstChatBatch = false;`);
    replace('client.js',
        'this.emit(evt.type, evt.data)',
        'this.emit(evt.type, evt.data, evt.delivery)');
    const archive = execSync('npm.cmd pack --ignore-scripts --json', { cwd: stage, encoding: 'utf8' });
    const [{ filename }] = JSON.parse(archive);
    fs.copyFileSync(path.join(stage, filename), path.join(vendor, filename));
    console.log(path.join(vendor, filename));
} finally {
    fs.rmSync(stage, { recursive: true, force: true });
}
