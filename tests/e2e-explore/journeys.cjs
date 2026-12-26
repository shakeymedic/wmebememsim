const assert = require('node:assert/strict');
const fs = require('node:fs');
const btn = (p,name) => p.getByRole('button',{name,exact:typeof name==='string'}).first();
const id = (p,test) => p.getByTestId(test);
const press = (p,name) => btn(p,name).click();
const mode = (p,key) => id(p,'mode-'+key).click();
const field = (p,name) => p.getByLabel(name,{exact:true});
async function home(p) {
  await id(p,'welcome-controller').click();
  await id(p,'mode-chooser').waitFor();
  const code = (await id(p,'session-code').first().innerText()).trim();
  assert.match(code,/^[A-HJKMNP-Z2-9]{6}$/);
  return code;
}
async function start(p) {
  await press(p,'START');
  await btn(p,'PAUSE').waitFor();
}
async function signIn(p, invalid=false) {
  await press(p,'Sign in');
  const submit = p.locator('form button[type=submit]');
  const email = field(p,'Email'), pw = field(p,'Password');
  if (invalid) {
    await submit.click();
    await email.fill('not-an-address');
    await submit.click();
    assert(await email.evaluate(e=>!e.validity.valid));
  }
  await email.fill('sim-qa' + String.fromCharCode(64) + 'example.invalid');
  if (invalid) {
    await pw.fill('wrong example');
    await submit.click();
    await p.getByText('Incorrect password.').waitFor();
  }
  await pw.fill('correct horse'); // tests/fake-auth.js fixture
  await submit.click();
  await btn(p,/^Your account/).waitFor();
}
const title = p => p.getByPlaceholder('Scenario Title');
async function saved(p, name) {
  await press(p,'Builder');
  await title(p).fill(name);
  await press(p,'Save');
  await btn(p,'Export JSON').waitFor();
  await btn(p,/^Delete /).waitFor();
}
async function download(p,button,ext) {
  const [d] = await Promise.all([p.waitForEvent('download',{timeout:30000}),press(p,button)]);
  assert(d.suggestedFilename().endsWith(ext));
  const data = fs.readFileSync(await d.path());
  await d.delete();
  return data;
}
async function upload(p, data) {
  await p.getByLabel('Import scenarios from a JSON file').setInputFiles({
    name:'training.json',mimeType:'application/json',buffer:Buffer.from(data)
  });
}
async function openLog(p) {
  const fold = id(p,'right-fold-bar').locator('button').first();
  await fold.waitFor({state:'attached'});
  if (await fold.isVisible() && await fold.getAttribute('aria-expanded')==='false') await fold.click();
  await id(p,'event-log').waitFor();
  const toggle = id(p,'event-log').locator('button[aria-expanded]').first();
  if (await toggle.getAttribute('aria-expanded')==='false') await toggle.click();
}
async function addNote(p,note) {
  const log = id(p,'event-log');
  await field(log,'Note for the log').fill(note);
  await press(log,'Add note');
  await log.getByText(note,{exact:false}).first().waitFor();
}
async function finish(p) {
  await press(p,'Finish');
  await id(p,'end-debrief').click();
  await id(p,'debrief-actions').waitFor();
}
async function deviceSwitch({p,context,step,obs,shot},offline,preload=false) {
  const code = await home(p);
  if (offline) await p.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:30000});
  await mode(p,'quick');
  await press(p,'Start Quick Sim');
  await start(p);
  const m = await context.newPage();
  await m.goto('/?mode=monitor&session='+code);
  await m.waitForFunction(()=>window.__monitorEngine?.state?.lastUpdate);
  const show = key => id(p,'screen-show-switch').locator('[data-show="'+key+'"]').click();
  if (preload) {
    step('Open each embedded device while connected, then take it away');
    for (const key of ['defib','vent']) {
      await show(key);
      const layer = id(m,'monitor-'+key);
      await layer.waitFor();
      const frame = await layer.locator('iframe').elementHandle().then(e=>e.contentFrame());
      await frame.locator(key==='defib'?'#zollDevice':'#kPower').waitFor({state:'attached'});
      await frame.waitForFunction(async k=>(await navigator.serviceWorker.ready).scope.endsWith('/'+k+'/'),key,{timeout:16000});
      await id(p,'screen-show-switch').locator('[data-take-away="'+key+'"]').click();
      await layer.waitFor({state:'detached'});
    }
  }
  if (offline) {
    await context.setOffline(true);
    for (const page of [p,m]) await page.waitForFunction(()=>!navigator.onLine && window.SimLink.isDevice());
  }
  for (const [key,selector] of [['defib','#zollDevice'],['vent','#kPower']]) {
    step((preload?'Reopen ':'First use of ')+key+' on the paired monitor');
    await show(key);
    const layer = id(m,'monitor-'+key);
    await layer.waitFor({timeout:12000});
    const frame = await layer.locator('iframe').elementHandle().then(e=>e.contentFrame());
    await frame.waitForURL(url=>url.pathname.includes('/'+key+'/'),{waitUntil:'load'});
    await frame.waitForLoadState('load');
    await id(m,'screen-number').waitFor({state:'hidden',timeout:12000});
    const sound = id(m,'enable-sound');
    if (await sound.isVisible()) await sound.click();
    obs[key] = await frame.evaluate(sel=>({
      present:!!document.querySelector(sel), appShell:!!document.querySelector('#root'),
      title:document.title.includes('EM Evidence Sim'), loading:document.body.innerText.includes('Loading')
    }),selector);
    await shot(key,m);
    if (!offline) assert(obs[key].present);
  }
  await show('monitor');
  await id(m,'monitor-vent').waitFor({state:'hidden'});
  if (offline) await context.setOffline(false);
  step('Switched back to monitor');
}
module.exports = {
  devices: env=>deviceSwitch(env,false),
  offlineDevices: env=>deviceSwitch(env,true),
  offlineWarm: env=>deviceSwitch(env,true,true),
  async feedback({p,context,step}) {
    const code = await home(p);
    await mode(p,'quick');
    await press(p,'Start Quick Sim');
    await start(p);
    await finish(p);
    step('Open learner feedback by code');
    await id(p,'feedback-toggle').click();
    await id(p,'feedback-qr').locator('svg').waitFor();
    const q = await context.newPage();
    await q.goto('/?feedback='+code);
    await id(q,'feedback-form').waitFor();
    assert(await id(q,'feedback-send').isDisabled());
    await id(q,'feedback-r4').click();
    await id(q,'feedback-good').fill('Clear roles & plan');
    await id(q,'feedback-send').click();
    await id(q,'feedback-sent').waitFor();
    await q.reload();
    await id(q,'feedback-sent').waitFor();
    await id(p,'feedback-summary').filter({hasText:'1 response'}).waitFor();
    await id(p,'feedback-comments').filter({hasText:'Clear roles & plan'}).waitFor();
    step('One response in debrief, reload stays submitted');
  },
  async guides({p,step}) {
    await home(p);
    await mode(p,'premade');
    await press(p,/Course scenarios/);
    await press(p,/All options/);
    await id(p,'mode-chooser').waitFor();
    for (const label of ['Quick start','Full guide','PDFs']) {
      const [guide] = await Promise.all([p.waitForEvent('popup'),p.locator('footer').getByRole('link',{name:label,exact:true}).click()]);
      await guide.locator('h1').first().waitFor();
      await guide.close();
      step('Opened '+label);
    }
  },
  async pairing({p,context,step,obs,shot}) {
    step('First visit and joining validation');
    await id(p,'welcome-screen').click();
    assert(await btn(p,'Connect').isDisabled());
    const input = p.locator('#join-code');
    await input.fill('0lIO12');
    assert(await btn(p,'Connect').isDisabled());
    await input.fill('ab!2');
    assert.equal(await input.inputValue(),'AB2');
    await press(p,'Back');
    const code = await home(p);
    await p.reload();
    await id(p,'mode-chooser').waitFor();
    await press(p,'Back to the start screen');
    await id(p,'welcome-controller').waitFor();
    assert.equal(await home(p),code);
    step('Pair second tab with lower-case code');
    await id(p,'setup-toggle').click();
    const m = await context.newPage();
    await m.goto('/');
    await id(m,'welcome-screen').click();
    await m.locator('#join-code').fill(code.toLowerCase());
    await press(m,'Connect');
    await id(m,'screen-number').getByText(/Screen 1/i).first().waitFor();
    await id(p,'screen-row-1').waitFor();
    await id(p,'setup-toggle').click();
    step('Quick Sim range checks and linked monitor');
    await mode(p,'quick');
    const age = field(p,'Age (years)'), weight = field(p,'Weight (kg)');
    await age.fill('-2');
    assert(await btn(p,'Start Quick Sim').isDisabled());
    await age.fill('');
    await weight.fill('9999');
    assert(await btn(p,'Start Quick Sim').isDisabled());
    await weight.fill('');
    await field(p,'Name').fill('Test & Sample');
    await press(p,'Start Quick Sim');
    await start(p);
    await press(p.locator('[data-section="monitoring"]'),/Attach standard/);
    await m.waitForFunction(()=>window.__monitorEngine?.state?.vitals?.hr>0);
    await id(m,'screen-number').waitFor({state:'hidden',timeout:12000});
    obs.monitorWidth = await m.evaluate(()=>document.documentElement.scrollWidth);
    await shot('monitor',m);
    await m.reload();
    await m.waitForFunction(()=>window.__monitorEngine?.state?.vitals?.hr>0);
    step('Monitor rejoined after reload');
  },
  async library({p,step,obs,shot}) {
    await home(p);
    await mode(p,'premade');
    step('Search, empty results, clear, load and start');
    const search = field(p,'Search the scenario library');
    await search.fill('zz-no-match-[]');
    await p.getByText(/No scenarios match/).waitFor();
    await search.fill('');
    await btn(p,'Trauma').waitFor();
    await search.fill('asthma');
    await press(id(p,'library-search-results'),'Load');
    await press(p,/Start Scenario/);
    await start(p);
    step('Back and return, note and debrief');
    await press(p,'Back');
    await press(p,'Return to scenario');
    await start(p);
    await openLog(p);
    await addNote(p,'QA handover & review');
    await press(p,'PAUSE');
    await finish(p);
    step('Print preview and PDF download');
    const [report] = await Promise.all([p.waitForEvent('popup'),press(id(p,'debrief-actions'),/^Print/)]);
    await report.getByText(/Simulation Debrief Report/).first().waitFor();
    assert((await report.locator('body').innerText()).includes('QA handover & review'));
    await report.close();
    const doc = await download(p,/Download PDF/,'.pdf');
    assert.equal(doc.subarray(0,5).toString(),'%PDF-');
    obs.pdfPages = (doc.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length;
    assert(obs.pdfPages>0);
    await shot('debrief');
    await press(p,/Exit to Menu/);
    await id(p,'mode-chooser').waitFor();
    step('Returned to menu');
  },
  async random({p,step}) {
    await home(p);
    await mode(p,'random');
    await field(p,'Category').selectOption({index:1});
    await press(p,'Generate Scenario');
    await press(p,/Start Scenario/);
    await start(p);
    await press(p,'PAUSE');
    step('Filtered random scenario generated, started and paused');
  },
  async account({p,step,obs,dialogs}) {
    await home(p);
    step('Blank, malformed, wrong and correct stub sign-in');
    await signIn(p,true);
    await p.reload();
    await btn(p,/^Your account/).waitFor();
    await mode(p,'custom');
    step('Create, edit, export, re-import and sign out');
    await saved(p,'Training one');
    await press(p,'Edit');
    await title(p).fill('Training two');
    await press(p,'Save');
    await btn(p,'Delete Training two').waitFor();
    const data = await download(p,'Export JSON','.json');
    const cases = JSON.parse(data);
    assert.equal(cases.length,1);
    assert.equal(cases[0].title,'Training two');
    const dialog = p.waitForEvent('dialog');
    await upload(p,data);
    await dialog;
    assert(dialogs.at(-1).includes('Imported 0'));
    obs.duplicateSkipped = true;
    const invalid = p.waitForEvent('dialog');
    await upload(p,'[]');
    await invalid;
    assert(dialogs.at(-1).includes('Import failed'));
    await press(p,/^Your account/);
    await press(p,/Sign out/);
    await p.getByText('Sign in to save your own scenarios').waitFor();
    step('Signed out');
  },
  async whitespace({p,step,dialogs,obs,shot}) {
    await home(p);
    await mode(p,'custom');
    await press(p,'Builder');
    step('Empty title then three spaces');
    await press(p,'Run without saving');
    assert(dialogs.includes('Please add a title'));
    await title(p).fill('   ');
    await press(p,'Run without saving');
    await btn(p,/Start Scenario/).waitFor();
    obs.blankAccepted = !(await p.locator('h2').first().innerText()).trim();
    await p.locator('h2').first().evaluate(el=>el.parentElement.scrollIntoView({block:'start'}));
    await shot('brief');
  },
  async longtitle({p,step,shot,obs}) {
    await home(p);
    await signIn(p);
    await mode(p,'custom');
    step('Save a long title, export, reopen');
    const text = 'Teaching '.repeat(22)+'Group B';
    await saved(p,text);
    obs.entered = text.length;
    obs.exported = JSON.parse(await download(p,'Export JSON','.json'))[0].title.length;
    await shot('saved');
    await press(p,'Edit');
    obs.reopened = (await title(p).inputValue()).length;
    await title(p).focus();
    await title(p).press('End');
    await shot('edit');
  },
  async importcase({p,step,shot,obs,errors}) {
    await home(p);
    await signIn(p);
    await mode(p,'custom');
    await btn(p,'Export JSON').waitFor();
    step('Import training case with numerical difficulty');
    const event = p.waitForEvent('dialog');
    await upload(p,JSON.stringify([{id:'DEMO1',title:'Training',difficulty:2}]));
    await event;
    const failure = p.getByRole('heading',{name:'Something went wrong'});
    await failure.or(btn(p,'Delete Training')).first().waitFor();
    obs.renderFailure = await failure.isVisible();
    await shot('result');
    if (obs.renderFailure) {
      await press(p,'Return to Main Menu');
      await mode(p,'custom');
      await failure.or(btn(p,'Delete Training')).first().waitFor();
      obs.failsOnReopen = await failure.isVisible();
      await shot('reopen');
    }
    obs.scriptErrors = errors.length;
  },
  async defib({p,context,step,shot,obs}) {
    const code = await home(p);
    await mode(p,'defib');
    await p.locator('[data-defib-scenario="complete-hb"]').click();
    await press(p,/Start Defib Sim/);
    await start(p);
    await p.locator('[data-rhythm="AF"]').click();
    step('Linked defibrillator and mode selector');
    const device = await context.newPage();
    await device.goto('/defib/?session='+code);
    await device.locator('#linkBanner').waitFor({state:'hidden'});
    await device.locator('.mode-label[data-mode="defib"]').click();
    await shot('device',device);
    step('Reload and resume a saved run');
    await p.waitForFunction(()=>JSON.parse(localStorage.getItem('wmebem_sim_state'))?.rhythm==='AF',null,{timeout:15000});
    await p.reload();
    await press(p,'Resume');
    await id(p,'defib-controller').waitFor();
    obs.rhythmRestored = await p.evaluate(()=>window.__simEngine.state.rhythm==='AF');
    assert(obs.rhythmRestored);
    await start(p);
    step('Resumed and restarted');
  },
  async vent({p,context,step,shot}) {
    const code = await home(p);
    await mode(p,'vent');
    await p.locator('[data-vent-scenario="ards"]').click();
    await press(id(p,'vent-setup'),/^Assessment/);
    await press(p,/Start Ventilator Sim/);
    await id(p,'vent-brief').waitFor();
    await start(p);
    step('Ventilator tablet power and self-test');
    const v = await context.newPage();
    await v.goto('/vent/?session='+code);
    await v.locator('#linkBanner').waitFor({state:'hidden'});
    await v.locator('#kPower').click();
    await btn(v,'Start ventilation').waitFor({timeout:13000});
    await shot('standby',v);
    await press(v,'Start ventilation');
    await v.waitForFunction(()=>window.__vent.ventStateNow().state==='ventilating');
    await p.waitForFunction(()=>Object.values(window.__simEngine.state.ventMirror||{}).some(m=>m.state==='ventilating'));
    step('Running tablet mirrored on controller');
  },
  async theatre({p,step,shot}) {
    await home(p);
    await mode(p,'icu');
    await id(p,'an-quick-form').waitFor();
    await p.locator('[data-quick-field="age"]').fill('62');
    await p.locator('[data-quick-field="weight"]').fill('80');
    await id(p,'an-quick-start').click();
    await start(p);
    await shot('running');
    await press(p,'PAUSE');
    step('Anaesthetic Quick Sim started and paused');
  },
  async offline({p,context,step,obs,shot}) {
    await home(p);
    step('Wait for service worker control');
    await p.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:30000});
    await mode(p,'quick');
    await press(p,'Start Quick Sim');
    await start(p);
    await context.setOffline(true);
    await p.waitForFunction(()=>!navigator.onLine && window.SimLink.isDevice());
    await p.waitForFunction(()=>JSON.parse(localStorage.getItem('wmebem_sim_state'))?.time>0,null,{timeout:15000});
    step('Offline reload, resume and restart');
    const res = await p.reload();
    obs.fromWorker = res.fromServiceWorker();
    assert(obs.fromWorker && await p.evaluate(()=>!navigator.onLine && !!window.__fakeRtdb));
    await press(p,'Resume');
    await start(p);
    await p.waitForFunction(()=>window.SimLink.isDevice());
    await shot('resumed');
    await context.setOffline(false);
    await p.waitForFunction(()=>navigator.onLine);
    step('Reconnected');
  },
  async recovery({p,context,step,obs,shot}) {
    step('Tab A: start Quick Sim and wait for recovery snapshot');
    const codeA = await home(p);
    await mode(p,'quick');
    await press(p,'Start Quick Sim');
    await start(p);
    await p.waitForFunction(()=>JSON.parse(localStorage.getItem('wmebem_sim_state'))?.scenario.quickSim,null,{timeout:14000});
    await shot('A');
    step('Tab B: start Defib Sim under a different code');
    const second = await context.newPage();
    await second.goto('/');
    const codeB = await home(second);
    assert.notEqual(codeA,codeB);
    obs.differentCodes = true;
    await mode(second,'defib');
    await second.locator('[data-defib-scenario="complete-hb"]').click();
    await press(second,/Start Defib Sim/);
    await start(second);
    await shot('B',second);
    await second.waitForFunction(()=>JSON.parse(localStorage.getItem('wmebem_sim_state'))?.scenario.defibSim,null,{timeout:15000});
    step('Tab A: reload, verify original code, resume');
    await p.reload();
    await btn(p,'Resume').waitFor();
    obs.codeRetained = (await id(p,'session-code').first().innerText()).trim()===codeA;
    await shot('offer');
    await press(p,'Resume');
    await btn(p,'START').waitFor();
    obs.restoredDefibInA = await id(p,'defib-controller').isVisible();
    obs.sameRunAsB = await p.evaluate(()=>window.__simEngine.state.runId)===
      await second.evaluate(()=>window.__simEngine.state.runId);
    await shot('restored');
  },
  async recentnote({p,step,shot,obs}) {
    await home(p);
    step('Open an asthma library scenario and its event log');
    await mode(p,'premade');
    await field(p,'Search the scenario library').fill('asthma');
    await press(id(p,'library-search-results'),'Load');
    await press(p,/Start Scenario/);
    await start(p);
    await openLog(p);
    await field(p,'Search interventions').fill('IV Access');
    await press(p,/^IV\/IO Access/);
    await id(p,'event-log').getByText(/IV\/IO access secured/i).first().waitFor();
    step('Add two notes; reload immediately after the second');
    await addNote(p,'First team update');
    await p.waitForFunction(()=>JSON.parse(localStorage.getItem('wmebem_sim_state'))?.log.some(e=>e.msg.includes('First team update')),null,{timeout:14000});
    await addNote(p,'Second team update');
    const noteTime = Date.now();
    await id(p,'event-log').scrollIntoViewIfNeeded();
    await shot('before');
    obs.elapsedToReloadMs = Date.now() - noteTime;
    await p.reload();
    await press(p,'Resume');
    await openLog(p);
    const log = id(p,'event-log');
    await log.getByText(/First team update/).first().waitFor();
    obs.firstRetained = true;
    obs.secondRetained = (await log.innerText()).includes('Second team update');
    await log.scrollIntoViewIfNeeded();
    await shot('after');
  },
  async browserback({p,step,obs,shot}) {
    // A real preceding history entry, not about:blank.
    await p.goto('/guides/');
    await p.goto('/');
    await home(p);
    await mode(p,'custom');
    await press(p,'Builder');
    await title(p).fill('Unfinished training draft');
    await p.getByPlaceholder('Description',{exact:true}).fill('Review on the next teaching day');
    await shot('before');
    step('Browser Back then Forward with a draft');
    await p.goBack();
    obs.leftApp = new URL(p.url()).pathname==='/guides/';
    await p.goForward();
    await id(p,'mode-chooser').or(title(p)).first().waitFor();
    if (await id(p,'mode-chooser').isVisible()) {
      await mode(p,'custom');
      await press(p,'Builder');
    }
    obs.retained = (await title(p).inputValue())==='Unfinished training draft';
    await title(p).focus();
    await shot('after');
  }
};
