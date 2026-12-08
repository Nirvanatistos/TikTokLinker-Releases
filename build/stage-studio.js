const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, execSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const stage = path.join(__dirname, 'studio-stage');
const runtime = path.dirname(require('electron'));
const app = path.join(stage, 'resources', 'app');
const publicRelease = process.argv.includes('--public');

function copy(source, destination, options) {
    fs.cpSync(source, destination, { recursive: true, ...options });
}

// Stage only into this fixed, project-owned build directory.
fs.rmSync(stage, { recursive: true, force: true });
copy(runtime, stage, { filter: source => path.basename(source) !== 'default_app.asar' });
fs.renameSync(path.join(stage, 'electron.exe'), path.join(stage, 'TikTok Linker Studio.exe'));
fs.mkdirSync(app, { recursive: true });

for (const file of ['main.js', 'tiktok-live.js', 'preload.js', 'comandos.html', 'comandos.js']) {
    copy(path.join(root, file), path.join(app, file));
}
copy(path.join(__dirname, 'icon.ico'), path.join(stage, 'icon.ico'));
if (publicRelease) {
    const files = ['index.html', 'app.js', 'desktop.css', 'logo.png', 'vendor/jquery.min.js'];
    for (const file of files) {
        const target = path.join(app, 'public', file);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        copy(path.join(root, 'public', file), target);
    }
} else {
    copy(path.join(root, 'public'), path.join(app, 'public'), {
        filter: source => !['lastfollower.txt', 'lastfollowerprofilepic.png'].includes(path.basename(source))
    });
}

const manifest = require('../package.json');
fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({
    name: 'tiktok-linker-studio',
    productName: 'TikTok Linker Studio',
    version: '4.2.6',
    studioUiInApp: true,
    main: manifest.main,
    dependencies: manifest.dependencies
}, null, 2));

const modules = execSync('npm.cmd ls --omit=dev --all --parseable', { cwd: root, encoding: 'utf8' })
    .split(/\r?\n/)
    .map(absolute => path.relative(root, absolute.trim()))
    .filter(relative => relative.startsWith(`node_modules${path.sep}`))
    .sort((a, b) => a.length - b.length);
const copied = [];
for (const relative of modules) {
    if (copied.some(parent => relative.startsWith(parent + path.sep))) continue;
    copy(path.join(root, relative), path.join(app, relative));
    copied.push(relative);
}
console.log(`Studio listo para empaquetar: ${stage}`);

if (process.argv.includes('--installer')) {
    const compiler = process.env.INNO_ISCC || path.join(process.env['ProgramFiles(x86)'], 'Inno Setup 6', 'ISCC.exe');
    const options = publicRelease ? ['/DPublicRelease'] : [];
    execFileSync(compiler, [...options, path.join(__dirname, 'studio.iss')], { stdio: 'inherit' });
}
