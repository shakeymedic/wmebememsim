// =================================================================================================
// PRODUCTION BUILD  (npm run build  ->  dist/)
//
// The source still runs as-is in a browser (CDN React, in-browser Babel, the Tailwind play CDN), so
// editing a file and opening index.html keeps working with no tooling. Netlify runs this script on
// every deploy and serves dist/, which differs from the source in exactly these ways:
//
//   1. Every <script type="text/babel"> (the data/ files and the inline App script) is compiled
//      AHEAD OF TIME with the same library and the same options the browser used
//      (@babel/standalone, presets react + env, the same three plugins), so behaviour is
//      unchanged. Visitors no longer download ~3 MB of Babel and compile ~1 MB of JSX on load.
//   2. React, ReactDOM and the Firebase SDK are served from dist/vendor/ instead of unpkg/gstatic.
//   3. Tailwind is a generated stylesheet (dist/assets/app.css) instead of the runtime play CDN.
//   4. The service workers (sw.js for the app, defib/sw.js and vent/sw.js for the tablets) are stamped with this
//      deploy's version and the list of files to store, so both work offline from the first visit.
//   5. The app's JavaScript is minified (esbuild; top-level names, which the separate scripts
//      share, are kept), with a source map next to each file for debugging.
//
// The build FAILS (and Netlify keeps the previous deploy) if any CDN reference or text/babel
// script survives, so a half-converted page can never ship.
// =================================================================================================
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'dist');
const Babel = require(path.join(ROOT, 'node_modules', '@babel', 'standalone'));

const EXCLUDE = new Set(['node_modules', 'dist', '.git', 'scripts', 'package.json', 'package-lock.json',
    'netlify.toml', 'tailwind.config.js', '.gitignore', 'README.md', 'tests', '.github', 'database.rules.json', 'android',
    'docs', 'test-results']);   // reports and test output: never published, never stored on users' devices

const log = (...a) => console.log('[build]', ...a);
const fail = (msg) => { console.error('[build] FAILED: ' + msg); process.exit(1); };

// ---- 0. the HAMILTON-C6 and Atlan A350 pages are generated from the T1 page: refuse to ship a stale copy ------
try { execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'make-c6.mjs'), '--check'], { stdio: 'inherit' }); }
catch (e) { fail('vent/c6.html does not match vent/index.html: run node scripts/make-c6.mjs'); }
// ... and the Dräger Atlan A350 page from the C6 page
try { execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'make-oxylog.mjs'), '--check'], { stdio: 'inherit' }); }
catch (e) { fail('vent/oxylog.html does not match vent/c6.html and scripts/oxylog/: run node scripts/make-oxylog.mjs'); }
try { execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'make-a350.mjs'), '--check'], { stdio: 'inherit' }); }
catch (e) { fail('vent/a350.html does not match vent/c6.html and scripts/a350/: run node scripts/make-a350.mjs'); }
// ... and the second anaesthetic machine from the first
try { execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'make-flow.mjs'), '--check'], { stdio: 'inherit' }); }
catch (e) { fail('vent/flow.html does not match vent/a350.html and scripts/flow/: run node scripts/make-flow.mjs'); }
// ... and the third anaesthetic machine from the second
try { execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'make-aisys.mjs'), '--check'], { stdio: 'inherit' }); }
catch (e) { fail('vent/aisys.html does not match vent/flow.html and scripts/aisys/: run node scripts/make-aisys.mjs'); }
try { execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'make-primus.mjs'), '--check'], { stdio: 'inherit' }); }
catch (e) { fail('vent/primus.html does not match vent/a350.html and scripts/primus/: run node scripts/make-primus.mjs'); }
try { execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'make-prima.mjs'), '--check'], { stdio: 'inherit' }); }
catch (e) { fail('vent/prima.html does not match vent/a350.html and scripts/prima/: run node scripts/make-prima.mjs'); }

// ---- 1. copy the site ------------------------------------------------------------------------
fs.rmSync(OUT, { recursive: true, force: true });
const copyTree = (src, dst) => {
    for (const name of fs.readdirSync(src)) {
        if (src === ROOT && EXCLUDE.has(name)) continue;
        if (name.startsWith('.') && !(src === ROOT && name === '.well-known')) continue;   // .gitignore and friends are not site files; .well-known holds the Android app's assetlinks.json
        const s = path.join(src, name), d = path.join(dst, name);
        if (fs.statSync(s).isDirectory()) { fs.mkdirSync(d, { recursive: true }); copyTree(s, d); }
        else { fs.mkdirSync(path.dirname(d), { recursive: true }); fs.copyFileSync(s, d); }
    }
};
copyTree(ROOT, OUT);

// ---- 2. compile exactly as the browser did ---------------------------------------------------
// Mirrors @babel/standalone's buildBabelOptions() for a classic <script type="text/babel">.
const compile = (code, filename) => Babel.transform(code, {
    filename,
    presets: ['react', 'env'],
    plugins: ['transform-class-properties', 'transform-object-rest-spread', 'transform-flow-strip-types'],
    sourceMaps: false,
    targets: { browsers: undefined }
}).code;

const indexPath = path.join(OUT, 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');

const babelSrcRe = /<script type="text\/babel" src="([^"]+)"><\/script>/g;
let m, compiled = 0;
while ((m = babelSrcRe.exec(html)) !== null) {
    const rel = m[1];
    const file = path.join(OUT, rel);
    if (!fs.existsSync(file)) fail(`index.html references ${rel}, which does not exist`);
    fs.writeFileSync(file, compile(fs.readFileSync(file, 'utf8'), rel));
    compiled++;
}
html = html.replace(babelSrcRe, '<script src="$1"></script>');
html = html.replace(/<script type="text\/babel">([\s\S]*?)<\/script>/g, (all, code) => {
    compiled++;
    return '<script>\n' + compile(code, 'index.html (inline)') + '\n</script>';
});
log(`compiled ${compiled} script(s)`);

// ---- 3. self-host the libraries --------------------------------------------------------------
const NM = path.join(ROOT, 'node_modules');
const vendor = (from, toRel) => {
    // Direct paths: these packages' `exports` maps do not expose their UMD/compat files.
    const src = path.join(NM, from);
    if (!fs.existsSync(src)) fail(`missing ${from} (did npm install run?)`);
    const dst = path.join(OUT, toRel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
    return toRel;
};
const V = {
    react: vendor('react/umd/react.production.min.js', 'vendor/react.production.min.js'),
    reactDom: vendor('react-dom/umd/react-dom.production.min.js', 'vendor/react-dom.production.min.js'),
    // Firebase's "compat" builds: the same namespaced API (firebase.database().ref(...)) the app
    // has always used, on the current SDK.
    fbApp: vendor('firebase/firebase-app-compat.js', 'vendor/firebase/firebase-app.js'),
    fbDb: vendor('firebase/firebase-database-compat.js', 'vendor/firebase/firebase-database.js'),
    fbAuth: vendor('firebase/firebase-auth-compat.js', 'vendor/firebase/firebase-auth.js'),
    // App Check (data/firebase-config.js): loaded on every page that uses the database; it does
    // nothing until APP_CHECK_SITE_KEY is set.
    fbAppCheck: vendor('firebase/firebase-app-check-compat.js', 'vendor/firebase/firebase-app-check.js')
};
const FB = 'https://www.gstatic.com/firebasejs/12.19.0/';
const localise = (text, prefix) => text
    .split('https://unpkg.com/react@18/umd/react.production.min.js').join(prefix + V.react)
    .split('https://unpkg.com/react-dom@18/umd/react-dom.production.min.js').join(prefix + V.reactDom)
    .split(FB + 'firebase-app-compat.js').join(prefix + V.fbApp)
    .split(FB + 'firebase-database-compat.js').join(prefix + V.fbDb)
    .split(FB + 'firebase-auth-compat.js').join(prefix + V.fbAuth)
    .split(FB + 'firebase-app-check-compat.js').join(prefix + V.fbAppCheck);

// In-browser Babel is no longer needed at all.
html = html.replace(/[ \t]*<script src="https:\/\/unpkg\.com\/@babel\/standalone\/babel\.min\.js"><\/script>\n?/, '');
// The Tailwind play CDN and its inline config become one generated stylesheet.
html = html.replace(/<script src="https:\/\/cdn\.tailwindcss\.com"><\/script>\s*<script>\s*tailwind\.config[\s\S]*?<\/script>/,
    '<link rel="stylesheet" href="assets/app.css">');
html = localise(html, '');
// crossorigin was for the CDN; it is meaningless (and can block caching quirks) for same-origin.
html = html.replace(/<script crossorigin src="vendor\//g, '<script src="vendor/');
fs.writeFileSync(indexPath, html);

// The two device pages (the defib tablet and the ventilator) load the Firebase SDK from ../vendor/.
// The HAMILTON-C6 and Atlan A350 pages (vent/c6.html, vent/a350.html) are the ventilator's other pages and load the same files.
for (const rel of ['defib/index.html', 'vent/index.html', 'vent/c6.html', 'vent/a350.html', 'vent/flow.html', 'vent/aisys.html', 'vent/primus.html', 'vent/prima.html', 'vent/oxylog.html']) {
    const devPath = path.join(OUT, rel);
    fs.writeFileSync(devPath, localise(fs.readFileSync(devPath, 'utf8'), '../'));
}

// ---- 4. Tailwind -----------------------------------------------------------------------------
const twBin = path.join(NM, 'tailwindcss', 'lib', 'cli.js');
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
execFileSync(process.execPath, [twBin, '-c', path.join(ROOT, 'tailwind.config.js'), '-i', path.join(ROOT, 'scripts', 'tailwind.css'),
    '-o', path.join(OUT, 'assets', 'app.css'), '--minify'], { cwd: ROOT, stdio: 'inherit' });

// ---- 5b. minify ------------------------------------------------------------------------------
const esbuild = require(path.join(ROOT, 'node_modules', 'esbuild'));
const minifyFile = (file) => {
    const rel = path.relative(OUT, file).split(path.sep).join('/');
    const r = esbuild.transformSync(fs.readFileSync(file, 'utf8'), { minify: true, sourcemap: 'external', sourcefile: rel, target: 'es2017' });
    // Lowering newer syntax (object spread, mainly) in a plain script makes esbuild add helper
    // functions as top-level vars with one- or two-letter names. Those are globals shared with every
    // other script, and they overwrote the Firebase SDK's own (the database then failed to start).
    if (/^var [\w$]+=Object\.define/.test(r.code)) fail(`${rel}: the minifier added global helper functions. Use Object.assign instead of object spread ({ ...x }) in this plain script, or load it as text/babel.`);
    fs.writeFileSync(file, r.code + `//# sourceMappingURL=${path.basename(file)}.map\n`);
    fs.writeFileSync(file + '.map', r.map);
};
let minified = 0;
const walkJs = (dir) => {
    for (const name of fs.readdirSync(dir)) {
        const f = path.join(dir, name);
        if (fs.statSync(f).isDirectory()) walkJs(f);
        else if (name.endsWith('.js')) { minifyFile(f); minified++; }
    }
};
walkJs(path.join(OUT, 'data'));
// The Firebase SDK uses newer syntax (?. and ??) than older tablets (iOS 12) understand: lower it
// to the same level as the app's own code. (Runtime APIs are not polyfilled.)
for (const rel of [V.fbApp, V.fbDb, V.fbAuth]) {
    const f = path.join(OUT, rel);
    fs.writeFileSync(f, esbuild.transformSync(fs.readFileSync(f, 'utf8'), { minify: true, target: 'es2017' }).code);
    minified++;
}
// Inline scripts (the compiled App in index.html, the device logic in defib/index.html and
// vent/index.html). The ventilator's device code (copied from the standalone HAMILTON-T1 trainer)
// uses object spread, so it is minified for es2018, which keeps spread as it is: lowering it to
// es2017 would add global helper functions (see minifyFile). Tablets older than iOS 11.3 / Chrome 60
// cannot run it; the defib and the app are unchanged.
const inlineRe = /<script>([\s\S]*?)<\/script>/g;
const INLINE_TARGET = { 'index.html': 'es2017', 'defib/index.html': 'es2017', 'vent/index.html': 'es2018', 'vent/c6.html': 'es2018', 'vent/a350.html': 'es2018', 'vent/flow.html': 'es2018', 'vent/aisys.html': 'es2018', 'vent/primus.html': 'es2018', 'vent/prima.html': 'es2018', 'vent/oxylog.html': 'es2018' };
for (const rel of Object.keys(INLINE_TARGET)) {
    const f = path.join(OUT, rel);
    const html = fs.readFileSync(f, 'utf8').replace(inlineRe, (all, code) => {
        minified++;
        const out = esbuild.transformSync(code, { minify: true, target: INLINE_TARGET[rel] }).code;
        if (/^var [\w$]+=Object\.define/.test(out)) fail(`${rel}: the minifier added global helper functions to an inline script.`);
        return '<script>' + out + '</script>';
    });
    fs.writeFileSync(f, html);
}
log(`minified ${minified} script(s)`);

// ---- 5c. service workers: version + the files each one stores at install ---------------------
let sha = process.env.COMMIT_REF || '';
if (!sha) { try { sha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT }).toString().trim(); } catch (e) { sha = 'local'; } }
const VERSION = `${sha.slice(0, 12)}-${Date.now().toString(36)}`;
// The version shown at the bottom of the page: build date and time (UK) plus the commit, e.g.
// "2026.10.15 09:40 · dcdc668", so the commit can be matched to GitHub.
{
    const now = new Date();
    const part = (o) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', ...o }).formatToParts(now).reduce((a, p) => { a[p.type] = p.value; return a; }, {});
    const d = part({ year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
    const shortSha = sha.slice(0, 7);
    const info = { label: `${d.year}.${d.month}.${d.day} ${d.hour}:${d.minute} · ${shortSha}`, sha: shortSha, built: `${d.day}/${d.month}/${d.year} ${d.hour}:${d.minute} UK time`, version: VERSION };
    const vf = path.join(OUT, 'data', 'version.js');
    if (!fs.existsSync(vf)) fail('data/version.js is missing');
    fs.writeFileSync(vf, `window.APP_VERSION = ${JSON.stringify(info)};\n`);
}
const listFiles = (dir, base = dir) => fs.readdirSync(dir).flatMap(name => {
    const f = path.join(dir, name);
    return fs.statSync(f).isDirectory() ? listFiles(f, base) : [path.relative(base, f).split(path.sep).join('/')];
});
const stamp = (swRel, files) => {
    const f = path.join(OUT, swRel);
    let src = fs.readFileSync(f, 'utf8');
    const before = src;
    src = src.replace(/const VERSION = '[^']*';/, `const VERSION = '${VERSION}';`)
             .replace(/const PRECACHE = \[\];/, `const PRECACHE = ${JSON.stringify(files)};`);
    if (src === before) fail(`${swRel}: VERSION / PRECACHE markers not found`);
    fs.writeFileSync(f, src);
};
// The app: every file except source maps and the workers. The two device pages are included, so the room
// monitor can bring in a defib or ventilator that has never been opened on it, with no internet.
// The guide PDFs are left out: they are large and only wanted on demand (the guide pages are kept).
// So are the investigation images (several MB together), the extra patient-picture skin tones and bariatric bodies (images/patient/tones/, about 2 MB) and the patient voice clips (voices/): the room monitor fetches the loaded
// scenario's images when the scenario starts, and the worker stores each one as it is fetched.
const appFiles = listFiles(OUT).filter(r => !r.endsWith('.map') && !r.endsWith('.pdf') && !r.startsWith('images/investigations/') && !r.startsWith('images/patient/tones/') && !r.startsWith('voices/') && !['sw.js', 'defib/sw.js', 'vent/sw.js', '_redirects'].includes(r));
stamp('sw.js', ['./', 'defib/', 'vent/', ...appFiles]);
// Each device tablet (defib, ventilator): its folder plus every file its page loads from the rest of the site.
const deviceFiles = (dev) => {
    const html = fs.readFileSync(path.join(OUT, dev, 'index.html'), 'utf8');
    const refs = [...html.matchAll(/(?:src|href)="([^"#?]+)"/g)].map(m => m[1]).filter(u => !/^[a-z]+:/i.test(u) && !u.startsWith('//'));
    return [...new Set([...listFiles(path.join(OUT, dev)).filter(r => !r.endsWith('.map') && r !== 'sw.js'), ...refs, '../sw-shared.js'])];
};
const defibFiles = deviceFiles('defib'), ventFiles = deviceFiles('vent');
stamp('defib/sw.js', ['./', ...defibFiles]);
stamp('vent/sw.js', ['./', ...ventFiles]);
log(`service workers stamped ${VERSION} (app ${appFiles.length + 3} files, defib ${defibFiles.length + 1}, ventilator ${ventFiles.length + 1})`);

// ---- 6. refuse to ship a half-converted site -------------------------------------------------
const problems = [];
for (const rel of ['index.html', 'defib/index.html', 'defib/sw.js', 'vent/index.html', 'vent/c6.html', 'vent/a350.html', 'vent/flow.html', 'vent/aisys.html', 'vent/primus.html', 'vent/prima.html', 'vent/oxylog.html', 'vent/sw.js']) {
    const t = fs.readFileSync(path.join(OUT, rel), 'utf8');
    if (/type="text\/babel"/.test(t)) problems.push(`${rel} still contains text/babel`);
    for (const host of ['unpkg.com', 'cdn.tailwindcss.com', 'gstatic.com/firebasejs']) if (t.includes(host)) problems.push(`${rel} still references ${host}`);
}
if (!fs.existsSync(path.join(OUT, 'assets', 'app.css')) || fs.statSync(path.join(OUT, 'assets', 'app.css')).size < 5000) problems.push('assets/app.css missing or implausibly small');
if (problems.length) fail(problems.join('; '));
log('done ->', path.relative(ROOT, OUT));
