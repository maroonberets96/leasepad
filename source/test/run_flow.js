// End-to-end test of the screens in Edge at landscape tablet size, with a real agreement PDF.
// node run_flow.js <path to playwright-core> <output folder> <agreement.pdf> [pages in agreement]
// Saves screenshots and the finished pack (pack.pdf) in the output folder.
const path = require('path'), fs = require('fs');
const { chromium } = require(process.argv[2]);
const out = process.argv[3];
const agreementPdf = process.argv[4];
const agreementPages = +(process.argv[5] || 0);
const assets = path.join(__dirname, '..', 'app', 'src', 'main', 'assets');
const results = [];
const check = (name, ok, detail) => { results.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' -- ' + detail : '')); };

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript({ path: path.join(__dirname, 'mock_bridge.js') });
  await page.goto('file:///' + path.join(assets, 'index.html').replace(/\\/g, '/'));
  const shot = (n) => page.screenshot({ path: path.join(out, n + '.png'), fullPage: true });
  const toast = () => page.textContent('#toast');
  const fill = (p, v) => page.fill(`[data-path="${p}"]`, v);
  const pick = (p, v) => page.click(`[data-pick="${p}"][data-v="${v}"]`);
  const tick = (p) => page.click(`[data-tick="${p}"]`);
  const next = () => page.click('#next');
  const draft = async () => { await page.waitForTimeout(500); return page.evaluate(() => JSON.parse(window.__test.files.get('draft.json') || 'null')); };
  async function draw(sel) {
    await page.locator(sel).scrollIntoViewIfNeeded();
    const b = await page.locator(sel).boundingBox();
    await page.mouse.move(b.x + b.width * 0.1, b.y + b.height * 0.6);
    await page.mouse.down();
    for (let k = 1; k <= 24; k++) await page.mouse.move(b.x + b.width * (0.1 + k * 0.03), b.y + b.height * (0.6 - Math.sin(k / 2) * 0.25));
    await page.mouse.up();
  }

  // First run
  await page.waitForTimeout(1300);
  await page.fill('#name', 'Test Officer');
  await page.click('#save');
  check('setup refuses a missing email', (await toast()).includes('work email'));
  await page.fill('#email', 'test.officer@example.org');
  await page.click('#save');
  await page.waitForSelector('#new');
  await shot('01_home');

  // Step 1
  await page.click('#new');
  await page.fill('#search', 'oak lodge');
  const hits = await page.$$eval('#propList .list-btn b', (b) => b.map((x) => x.textContent));
  check('search finds hostel rooms', hits.length > 0 && hits.every((h) => /oak lodge/i.test(h)), hits.length + ' found');
  await page.fill('#search', 'zzzz');
  check('no match message', (await page.textContent('#propList')).includes('No match'));
  await page.fill('#search', 'oak01005');
  await page.click('#propList .list-btn');
  let d = await draft();
  check('hostel room sets licence and GNA', d.hostel && d.kind === 'licence' && d.tenancy.propType === 'Room', JSON.stringify([d.hostel, d.tenancy, d.kind, d.property]));
  check('hostel room sets the tenancy type', d.tenancy.type === 'Hostel' && !!(await page.$('[data-pick="tenancy.type"][data-v="Hostel"].on')), d.tenancy.type);
  await fill('tenancy.start', '2030-01-01');
  check('start date far away is flagged', await page.evaluate(() => window.__problems().some((p) => p.field === 'tenancy.start')));
  await fill('tenancy.start', new Date().toISOString().slice(0, 10));
  await fill('tenancy.tenantRef', 'OAK10R05');
  await fill('tenancy.occupancy', '1');
  await shot('02_property');

  // Step 2 with nothing filled: next still moves on, with a message
  await next();
  await page.waitForSelector('[data-path="tenants.0.name"]');
  await next();
  check('next with blanks warns but moves on', (await toast()).includes('still to do'), await toast());
  await page.click('#rail [data-go="people"]');
  await fill('tenants.0.name', 'Alex Morgan');
  await fill('tenants.0.dob', '2030-05-14');
  check('future date of birth is flagged', await page.evaluate(() => window.__problems().some((p) => p.field === 'tenants.0.dob' && /future/.test(p.why))));
  await fill('tenants.0.dob', new Date(Date.now() - 10 * 365 * 864e5).toISOString().slice(0, 10));
  check('child date of birth is flagged', await page.evaluate(() => window.__problems().some((p) => p.field === 'tenants.0.dob' && /under 16/.test(p.why))));
  await fill('tenants.0.dob', '1990-05-14');
  await fill('tenants.0.ni', 'AB 12 34 56 X');
  check('bad NI number is flagged', (await page.textContent('[data-count="people"]')).includes('to do'));
  await fill('tenants.0.ni', 'ab123456c');
  await page.locator('[data-path="tenants.0.ni"]').blur();
  check('NI number is tidied on leaving the field', (await page.inputValue('[data-path="tenants.0.ni"]')) === 'AB 12 34 56 C', await page.inputValue('[data-path="tenants.0.ni"]'));
  await fill('tenants.0.phone', '07700 900123');
  await fill('tenants.0.email', 'alex@example.com');
  await page.click('[data-pick="emailConsent"][data-v="yes"]');
  await page.click('#addMember');
  await fill('household.0.name', 'Child Test');
  await fill('household.0.rel', 'Son');
  check('next of kin is optional (people step complete without it)', (await page.textContent('[data-count="people"]')).match(/Done|✓/) != null);
  await fill('nok.name', 'Jordan Taylor');
  await fill('nok.phone', '07700 900456');
  await shot('03_people');
  check('people step complete', (await page.textContent('[data-count="people"]')).match(/Done|✓/) != null, JSON.stringify(await page.evaluate(() => window.__problems && window.__problems())));

  // Step 3
  await page.click('#rail [data-go="rent"]');
  await fill('rent.net', '210');
  await fill('rent.service', '63.12');
  check('total updates as you type', (await page.textContent('#total')) === '£273.12', await page.textContent('#total'));
  await fill('rent.ineligible', '12.50');
  await pick('payment.method', 'Housing Benefit');
  await pick('payment.claim', 'yes');
  await page.waitForSelector('[data-path="payment.bank.sort"]');
  check('ineligible charge on benefit brings in the standing order mandate', await page.evaluate(() => window.__problems().some((p) => p.field === 'decl.0.mandate')));
  await fill('payment.bank.name', 'Test Bank');
  await fill('payment.bank.sort', '123456');
  await page.locator('[data-path="payment.bank.sort"]').blur();
  await fill('payment.bank.number', '1234567');
  check('short account number is flagged', await page.evaluate(() => window.__problems().some((p) => p.field === 'payment.bank.number')));
  await fill('payment.bank.number', '12345678');
  check('sort code is tidied', (await page.inputValue('[data-path="payment.bank.sort"]')) === '12-34-56', await page.inputValue('[data-path="payment.bank.sort"]'));
  await shot('04_rent');

  // Step 4
  await page.click('#rail [data-go="agreement"]');
  await page.evaluate(([b64, name, n]) => { window.__test.agreement = b64; window.__test.agreementName = name; window.__test.agreementPages = n; }, [fs.readFileSync(agreementPdf).toString('base64'), path.basename(agreementPdf), agreementPages]);
  d = await draft();
  check('standard agreement is the default, with a 6 month term', d.agreementSource === 'std' && d.tenancy.term === '6' && !!(await page.$('#readStd')));
  // Uploading your own PDF still works
  await pick('agreementSource', 'own');
  await page.click('#pickAgr');
  await page.waitForSelector('#readAgr');
  d = await draft();
  check('agreement PDF added', d.agreementSource === 'own' && d.agreement && d.agreement.pages > 0, d.agreement && d.agreement.pages + ' pages');
  await shot('05a_agreement_upload');
  // Back to the standard one, filled in by the app
  await pick('agreementSource', 'std');
  await page.evaluate(() => { window.__test.agreementPages = 0; });
  d = await draft();
  check('switching back drops the uploaded PDF', d.agreement === null && !(await page.evaluate(() => [...window.__test.files.keys()].some((f) => f.startsWith('agreements/')))));
  await fill('tenancy.term', '');
  check('term is needed', await page.evaluate(() => window.__problems().some((p) => p.field === 'tenancy.term')));
  await fill('tenancy.term', '6');
  check('end date shown', /Ends on \d\d-\d\d-\d{4}/.test(await page.textContent('#termEnd')), await page.textContent('#termEnd'));
  check('read-through tick is locked until the agreement is opened', !!(await page.$('[data-field="agreementMatches"][disabled]')));
  await page.click('#readStd');
  await page.waitForSelector('.pdf-page img');
  d = await draft();
  const want = await page.evaluate(() => window.AGREEMENTS.licence.pages);
  check('standard licence filled in', d.agreement && d.agreement.std && d.agreement.pages === want, d.agreement && d.agreement.pages + ' pages');
  fs.writeFileSync(path.join(out, 'filled_licence_unsigned.pdf'), Buffer.from(await page.evaluate((f) => window.__test.files.get(f), d.agreement.file), 'base64'));
  await page.evaluate(() => window.onBack());
  await page.waitForSelector('#readStd');
  await tick('agreementMatches');
  for (const id of ['terms', 'rent', 'pay', 'repairs', 'utilities', 'insurance', 'contacts']) await tick('explained.' + id);
  await shot('05_agreement');

  // Step 5
  await page.click('#rail [data-go="docs"]');
  for (const id of ['handbook', 'elec', 'howtorent', 'inventory']) await pick('given.' + id, 'yes');
  await pick('given.gas', 'na');
  await fill('keys.count', '2');
  await fill('keys.desc', 'Front door fob, room key');
  await pick('collected.id.v', 'yes');
  await page.click('[data-multi="collected.id.types"][data-v="Passport"]');
  await page.click('[data-multi="collected.id.types"][data-v="Letter from DWP"]');
  for (const id of ['ni', 'advance']) await pick('collected.' + id + '.v', 'yes');
  await pick('collected.income.v', 'yes');
  await page.click('[data-multi="collected.income.types"][data-v="Universal Credit statement"]');
  await pick('collected.bank.v', 'no');
  await fill('collected.bank.note', 'Bringing it to the office on Friday');
  await pick('collected.meters.v', 'yes');
  await fill('collected.meters.elec', '012345');
  // Extra document and leaving a part out
  await page.evaluate(([b64]) => { window.__test.agreement = b64; window.__test.agreementName = 'Gas_Safety_Certificate.pdf'; window.__test.agreementPages = 0; }, [fs.readFileSync(process.argv[6]).toString('base64')]);
  await page.click('#addExtra');
  await page.waitForSelector('[data-path="extras.0.title"]');
  d = await draft();
  check('extra PDF added with a tidy name', d.extras.length === 1 && d.extras[0].title === 'Gas Safety Certificate', JSON.stringify(d.extras));
  await page.click('[data-omit="data"]');
  d = await draft();
  check('data form can be left out', d.omit.data === true && !(await page.evaluate(() => window.__problems().some((p) => p.field === 'decl.0.data'))));
  await page.click('[data-omit="data"]');
  await shot('06_docs');
  check('documents step complete', (await page.textContent('[data-count="docs"]')).match(/Done|✓/) != null, await page.textContent('[data-count="docs"]'));

  // Step 6
  await page.click('#rail [data-go="portal"]');
  await tick('portal.shown');
  await pick('portal.status', 'later');
  d = await draft();
  check('portal key defaults to tenant email', d.portal.sendTo === 'alex@example.com');
  await shot('07_portal');

  // Step 7
  await page.click('#rail [data-go="sign"]');
  await page.waitForSelector('[data-sign="0"]');
  await page.click('[data-sign="officer"]');
  check('officer signs after tenant', (await toast()).includes('tenant signs first'));
  // The tenant's screen: declarations in large print, then the pads
  await page.click('[data-sign="0"]');
  await page.waitForSelector('.tenant-flow #padSig');
  await page.click('#m-ok');
  check('cannot sign before ticking', (await toast()).includes('tick each line'));
  for (const id of ['agreement', 'paylandlord', 'mandate', 'data', 'gna', 'email']) await page.click(`[data-ftick="${id}"]`);
  await page.click('#m-ok');
  check('blank signature refused', (await toast()).includes('sign in the box'));
  await draw('#padSig');
  await draw('#padIni');
  await shot('08_tenant_screen');
  await page.click('#m-ok');
  await page.waitForSelector('[data-sign="officer"]');
  d = await draft();
  check('ticks made on the tenant screen are kept', ['agreement', 'paylandlord', 'mandate', 'data', 'gna', 'email'].every((id) => d.decl[0][id]), JSON.stringify(d.decl));
  await page.click('[data-sign="officer"]');
  await draw('#padSig');
  await page.click('#m-ok');
  await shot('08b_signed');
  d = await draft();
  check('both signed', d.sig.tenants[0] && d.sig.officer);

  // Changing a detail clears the signatures and the read-through tick
  await page.click('#rail [data-go="rent"]');
  await fill('rent.service', '63.13');
  d = await draft();
  check('changing rent clears signatures and the read-through tick', !d.sig.officer && !d.sig.tenants[0] && !d.agreementMatches);
  await fill('rent.service', '63.12');
  await page.click('#rail [data-go="agreement"]');
  await page.click('#readStd');
  await page.waitForSelector('.pdf-page img');
  await page.evaluate(() => window.onBack());
  await page.waitForSelector('#readStd');
  await tick('agreementMatches');
  await page.click('#rail [data-go="sign"]');
  await page.click('[data-sign="0"]');
  await page.waitForSelector('.tenant-flow #padSig');
  await draw('#padSig'); await draw('#padIni'); await page.click('#m-ok');
  await page.waitForSelector('[data-sign="officer"]');
  await page.click('[data-sign="officer"]');
  await draw('#padSig'); await page.click('#m-ok');

  // The same sign-up as a joint AST with a household, to look at the filled-in pages
  d = await draft();
  const ast = await page.evaluate((d) => {
    d.kind = 'ast';
    d.tenants.push(Object.assign({}, d.tenants[0], { name: 'Second Tenant-Example', phone: '07700 900222', email: 'second@example.com' }));
    d.sig.tenants.push(d.sig.tenants[0]);
    d.household = [{ name: 'Child One', dob: '2019-04-02', rel: 'Son' }, { name: 'Child Two', dob: '2021-10-30', rel: 'Daughter' }];
    d.rent.other = '3.50'; d.rent.otherDesc = 'Water';
    return window.fillAgreement(d, window.__packHelpers, true);
  }, d);
  check('standard AST filled in', ast.pages === 21 && ast.base64.length > 1000);
  fs.writeFileSync(path.join(out, 'filled_ast_signed.pdf'), Buffer.from(ast.base64, 'base64'));

  // Finish
  await next();
  await page.waitForSelector('#sendOffice', { timeout: 30000 });
  await shot('09_done');
  const files = await page.evaluate(() => [...window.__test.files.keys()]);
  check('done screen offers the manager countersignature', !!(await page.$('#mgrCounter')));
  check('draft and agreement copy removed, pack saved', !files.includes('draft.json') && !files.some((f) => f.startsWith('agreements/')) && files.some((f) => f.startsWith('packs/')), files.join(', '));
  const packFile = files.find((k) => k.startsWith('packs/'));
  const pack = await page.evaluate((f) => window.__test.files.get(f), packFile);
  fs.writeFileSync(path.join(out, 'pack_before_countersign.pdf'), Buffer.from(pack, 'base64'));
  const saved = await page.evaluate(() => JSON.parse(window.__test.files.get([...window.__test.files.keys()].find((k) => k.startsWith('signups/')))));
  check('countersignature box recorded with the pack', saved.managerBox && saved.managerBox.page >= 0 && saved.managerBox.w > 50, JSON.stringify(saved.managerBox));
  // The manager countersigns after the pack was made
  await page.click('#mgrCounter');
  await page.click('#m-ok');
  check('manager name needed', (await toast()).includes("manager's name"));
  await page.fill('#mgrName', 'Test Manager');
  await page.click('#m-ok');
  await page.waitForSelector('#padSig');
  await draw('#padSig');
  await page.click('#m-ok');
  await page.waitForSelector('#sendOffice');
  await page.waitForFunction(() => !document.getElementById('mgrCounter'));
  const after = await page.evaluate((f) => ({ pack: window.__test.files.get(f), s: JSON.parse(window.__test.files.get([...window.__test.files.keys()].find((k) => k.startsWith('signups/')))) }), packFile);
  check('countersignature added to the saved pack', after.s.sig.manager && after.s.sig.manager.name === 'Test Manager' && after.pack !== pack && after.pack.length > 1000, after.s.sig.manager && after.s.sig.manager.at);
  fs.writeFileSync(path.join(out, 'pack.pdf'), Buffer.from(after.pack, 'base64'));
  await shot('09b_countersigned');
  await page.click('#sendOffice');
  await page.click('#sendTenant');
  const shared = await page.evaluate(() => window.__test.shared);
  check('office email filled in', shared[0].to === 'admin@example.org' && shared[0].body.includes('KEY TO SEND') && shared[0].body.includes('Bank statement') && shared[0].body.includes('Type of tenancy: Hostel') && shared[0].body.includes('Countersigned by manager: Test Manager'), shared[0].subject);
  check('tenant email goes to tenant', shared[1].to === 'alex@example.com');
  fs.writeFileSync(path.join(out, 'emails.txt'), shared.map((s) => 'TO: ' + s.to + '\nCC: ' + s.cc + '\nSUBJECT: ' + s.subject + '\n\n' + s.body).join('\n\n-----\n\n'));

  // Home and history
  await page.click('#home');
  await page.waitForSelector('.recent .list-btn');
  await shot('10_home_after');
  await page.click('#hist');
  await page.click('[data-r]');
  await shot('11_record');

  // Phone size
  await page.setViewportSize({ width: 380, height: 800 });
  await page.evaluate(() => window.onBack());
  await page.evaluate(() => window.onBack());
  await page.click('#new');
  await shot('12_phone_property');
  await page.click('#secNav [data-go="sign"]');
  await shot('13_phone_sign_blocked');

  check('no script errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(results.filter(Boolean).length + ' of ' + results.length + ' passed');
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
