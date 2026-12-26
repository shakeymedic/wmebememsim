// Run from the repository root: node tests/e2e-explore/run.cjs [journey ...]
// Requires the built dist/ and Chromium. No live backend or network access needed.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { once } = require('node:events');
const root = path.resolve(__dirname, '../..');
const { chromium } = require('node:module').createRequire(path.join(root, 'package.json'))('playwright');
const journeys = require('./journeys.cjs');
const dist = path.join(root, 'dist');
const out = path.join(__dirname, 'evidence');
const sizes = { phone: [390, 844], desktop: [1280, 800] };
const types = { html:'text/html', js:'text/javascript', css:'text/css', json:'application/json',
  png:'image/png', jpg:'image/jpeg', svg:'image/svg+xml', webp:'image/webp', mp3:'audio/mpeg', woff2:'font/woff2' };
// Serve the repository's SDK doubles at origin, including service worker installation
// requests. A page route alone would miss requests issued by a controlling worker.
const doubles = {
  'firebase-app.js': fs.readFileSync(path.join(__dirname, '../fake-firebase.js')),
  'firebase-auth.js': fs.readFileSync(path.join(__dirname, '../fake-auth.js')),
  'firebase-database.js': '', 'firebase-app-check.js': ''
};
const server = http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
  catch { res.writeHead(400).end(); return; }
  if (url.endsWith('/')) url += 'index.html';
  const file = path.resolve(dist, '.' + url);
  const send = data => {
    const mime = types[path.extname(file).slice(1)] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime + (mime.startsWith('text/') ? '; charset=utf-8' : '') });
    res.end(data);
  };
  if (!file.startsWith(dist + path.sep)) return res.writeHead(404).end();
  if (url.startsWith('/vendor/firebase/')) {
    const key = path.basename(file);
    return Object.hasOwn(doubles, key) ? send(doubles[key]) : res.writeHead(404).end();
  }
  fs.readFile(file, (err, data) => err ? res.writeHead(404).end() : send(data));
});

// No raw URLs, console payloads, form contents, error stacks or downloaded files in logs.
function diagnostic(message) {
  return String(message).split('\n')[0].replace(/(?:https?|blob|data):\S+/gi, '[URL]')
    .replace(/\S*@\S*|\S{32,}|.*(?:api.?key|secret|password|token).*/gi, '[redacted]').slice(0, 150);
}
async function run(browser, baseURL, size, name, pass) {
  const [width, height] = sizes[size];
  const id = [name, size, pass].join('-');
  const record = { id, steps: [], observations: {}, errors: [], requests: {}, dialogs: [] };
  const context = await browser.newContext({ baseURL, viewport:{width,height}, hasTouch:size==='phone',
    isMobile:size==='phone', locale:'en-GB', serviceWorkers:name.startsWith('offline')?'allow':'block' });
  context.setDefaultTimeout(6000);
  const request = (req, reason) => {
    const url = new URL(req.url());
    const safePath = /^\/[a-z0-9_./-]+$/i.test(url.pathname) && !/AIza/.test(url.pathname);
    const label = [reason, url.origin !== baseURL ? 'external blocked' : safePath ? url.pathname : '[redacted]',req.resourceType()].join(' ');
    record.requests[label] = (record.requests[label] || 0) + 1;
  };
  await context.route('**/*', r => {
    const u = new URL(r.request().url());
    return u.origin === baseURL || ['data:', 'blob:', 'about:'].includes(u.protocol) ? r.continue() : r.abort('blockedbyclient');
  });
  await context.routeWebSocket(/.*/, socket => socket.close());
  context.on('requestfailed', r => request(r, r.failure()?.errorText || 'failed'));
  context.on('response', r => { if (r.status() >= 400) request(r.request(), r.status()); });
  context.on('console', msg => { if (msg.type()==='error') record.errors.push(diagnostic(msg.text())); });
  context.on('weberror', e => record.errors.push(diagnostic(e.error().message)));
  context.on('dialog', d => { record.dialogs.push(diagnostic(d.message())); d.dismiss().catch(()=>{}); });
  const p = await context.newPage();
  const shot = async (label, page=p) => {
    const mask = [page.locator('input[type=email],input[type=password]'),page.getByText(/\S+@\S+/)];
    await page.screenshot({ path:path.join(out, id+'-'+label+'.png'), mask, animations:'disabled', timeout:5000 });
  };
  const step = s => record.steps.push(s);
  try {
    await p.goto('/');
    await p.getByTestId('welcome-controller').waitFor();
    if (!await p.evaluate(() => !!window.__fakeRtdb)) throw Error('Firebase double not loaded');
    await journeys[name]({p, context, size, step, shot, obs:record.observations, dialogs:record.dialogs, errors:record.errors});
    record.completed = true;
    fs.rmSync(path.join(out,id+'-stopped.png'),{force:true});
  } catch (e) {
    record.completed = false;
    record.stopped = diagnostic(e.message);
    record.line = e.stack?.match(/journeys\.cjs:(\d+)/)?.[1];
    await shot('stopped').catch(()=>{});
    process.exitCode = 1;
  } finally {
    await context.close();
    fs.writeFileSync(path.join(out, id+'.json'), JSON.stringify(record,null,2)+'\n');
    console.log(id, record.completed?'complete':'STOP '+record.line+' '+record.stopped,
      record.steps.at(-1), JSON.stringify(record.observations), 'errors',record.errors.length,'failed requests',Object.values(record.requests).reduce((a,b)=>a+b,0));
  }
}
async function main() {
  const chosen = process.argv.slice(2);
  const names = chosen.length ? chosen : Object.keys(journeys);
  if (!fs.existsSync(path.join(dist,'index.html')) || names.some(n=>!Object.hasOwn(journeys,n))) throw Error('Check dist/ and journey names');
  fs.mkdirSync(out,{recursive:true});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  let browser;
  try {
    const baseURL = 'http://127.0.0.1:'+server.address().port;
    // Deny non-loopback traffic at browser level as well, including worker requests.
    browser = await chromium.launch({ args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      '--proxy-server=http://127.0.0.1:1','--proxy-bypass-list=127.0.0.1','--disable-background-networking'] });
    console.log('Chromium',browser.version());
    for (let pass=1; pass<=Number(process.env.PASSES || 2); pass++)
      for (const name of names)
        await Promise.all(Object.keys(sizes).map(size=>run(browser,baseURL,size,name,pass)));
  } finally {
    await browser?.close();
    server.close();
  }
}
main().catch(e=>{console.error(diagnostic(e.message));process.exitCode=1;});
