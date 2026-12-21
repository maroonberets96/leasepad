(function () {
  const B = window.Android;
  const I = window.ICON;
  const C = window.CONTENT;
  const root = document.getElementById('app');
  const modalEl = document.getElementById('modal');
  const toastEl = document.getElementById('toast');
  const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- helpers ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');
  const fmtDate = (d) => pad(d.getDate()) + '-' + pad(d.getMonth() + 1) + '-' + d.getFullYear();
  const fmtTime = (d) => pad(d.getHours()) + ':' + pad(d.getMinutes());
  const isoDay = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  // Dates are kept as yyyy-mm-dd (what the date picker gives) and shown as dd-mm-yyyy
  const showDay = (iso) => (iso && /^\d{4}-\d\d-\d\d$/.test(iso) ? iso.slice(8) + '-' + iso.slice(5, 7) + '-' + iso.slice(0, 4) : iso || '');
  const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return isoDay(d); };
  const num = (v) => { const s = String(v == null ? '' : v).replace(/[£,\s]/g, ''); return s && /^\d+(\.\d{1,2})?$/.test(s) ? +s : null; };
  const money = (n) => '£' + (n || 0).toFixed(2);
  const haptic = () => { try { if (B.haptic) B.haptic(); } catch (e) { /* no vibration is fine */ } };
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
  const blank = (v) => !String(v == null ? '' : v).trim();
  const NI_RE = /^[A-CEGHJ-PR-TW-Z]{2}\s?\d{2}\s?\d{2}\s?\d{2}\s?[A-D]$/i;
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  // Tidy what was typed when the field is left: "ab123456c" becomes "AB 12 34 56 C", and so on
  const FMT = {
    ni: (v) => { const s = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return /^[A-Z]{2}\d{6}[A-D]$/.test(s) ? [s.slice(0, 2), s.slice(2, 4), s.slice(4, 6), s.slice(6, 8), s.slice(8)].join(' ') : String(v || '').toUpperCase().trim(); },
    sort: (v) => { const s = String(v || '').replace(/\D/g, ''); return s.length === 6 ? s.slice(0, 2) + '-' + s.slice(2, 4) + '-' + s.slice(4) : String(v || '').trim(); },
    digits: (v) => String(v || '').replace(/\s/g, ''),
    postcode: (v) => { const s = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return s.length >= 5 && s.length <= 7 ? s.slice(0, -3) + ' ' + s.slice(-3) : String(v || '').toUpperCase().trim(); }
  };
  // Age in whole years on a given day; negative if the birthday is after that day
  function ageOn(dob, day) {
    const b = new Date(dob + 'T12:00:00'), o = new Date(day + 'T12:00:00');
    let a = o.getFullYear() - b.getFullYear();
    if (o < new Date(b.getFullYear() + a, b.getMonth(), b.getDate(), 12)) a--;
    return a;
  }
  const b64ToBytes = (b64) => { const s = atob(b64); const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; };
  const ascii = (s) => String(s == null ? '' : s).replace(/[^\x20-\x7E¡-ÿ£]/g, '?');

  function readJson(path) {
    try {
      const t = B.readText(path);
      return t ? JSON.parse(t) : null;
    } catch (e) {
      return null;
    }
  }
  const writeJson = (path, obj) => B.writeText(path, JSON.stringify(obj));

  function toast(msg) {
    toastEl.innerHTML = '<span>' + esc(msg) + '</span>';
    toastEl.classList.add('show');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => toastEl.classList.remove('show'), 2800);
  }
  function confirmBox(title, text, yes, onYes, danger) {
    const showCancel = danger || yes !== 'OK';
    modalEl.innerHTML = `<div class="scrim"><div class="dialog" role="dialog" aria-modal="true"><h3>${esc(title)}</h3><p>${esc(text)}</p>
      <button class="btn ${danger ? 'danger' : 'primary'}" id="m-yes">${esc(yes)}</button>${showCancel ? '<button class="btn alt" id="m-no">Cancel</button>' : ''}</div></div>`;
    document.getElementById('m-yes').onclick = () => { modalEl.innerHTML = ''; onYes(); };
    const noBtn = document.getElementById('m-no');
    if (noBtn) noBtn.onclick = () => { modalEl.innerHTML = ''; };
  }
  function busy(text) {
    modalEl.innerHTML = `<div class="scrim" style="align-items:center"><div class="dialog" style="text-align:center"><div class="spinner"></div><p>${esc(text)}</p></div></div>`;
  }
  const paint = () => new Promise((r) => setTimeout(r, 60));
  function writeBase64Chunks(path, b64) {
    const size = 512 * 1024 * 4;
    for (let p = 0, first = true; p < b64.length; p += size, first = false) {
      if (!B.writeBase64(path, b64.slice(p, p + size), !first)) return false;
    }
    return true;
  }

  // ---------- data ----------
  const SETTINGS = 'settings.json';
  const DRAFT = 'draft.json';
  let settings = readJson(SETTINGS) || { officer: '', title: 'Cluster Representative', phone: '', email: '' };
  let draft = readJson(DRAFT);
  let state = { screen: 'home' };
  let saveTimer = null;
  const saveSettings = () => writeJson(SETTINGS, settings);
  function saveDraft(now) {
    clearTimeout(saveTimer);
    if (now) { if (draft) writeJson(DRAFT, draft); return; }
    saveTimer = setTimeout(() => { if (draft) writeJson(DRAFT, draft); }, 400);
  }
  function finals() {
    return JSON.parse(B.list('signups'))
      .map((n) => readJson('signups/' + n)).filter(Boolean)
      .sort((a, b) => b.finishedAt.localeCompare(a.finishedAt));
  }

  function newDraft() {
    const now = new Date();
    return {
      id: 'su_' + now.getTime(),
      ref: 'SU-' + isoDay(now).replace(/-/g, '') + '-' + fmtTime(now).replace(':', ''),
      officer: settings.officer, officerTitle: settings.title, officerPhone: settings.phone, officerEmail: settings.email,
      startedAt: now.toISOString(),
      property: null, hostel: false,
      tenancy: { start: isoDay(now), term: '6', type: '', propType: '', floor: '', rooms: '', occupancy: '', tenantRef: '', waitingRef: '' },
      tenants: [{ name: '', dob: '', ni: '', phone: '', email: '', noEmail: false, prevAddress: '' }],
      household: [],
      nok: { name: '', phone: '', address: '' },
      emailConsent: null,
      rent: { net: '', service: '', other: '', otherDesc: '', ineligible: '' },
      payment: { method: '', firstDate: '', soNow: '', claim: '', other: '', bank: { name: '', address: '', sort: '', number: '', holder: '' } },
      kind: '', agreementSource: 'std', agreement: null, agreementMatches: false, explained: {},
      extras: [], omit: {},
      given: {}, keys: { count: '', desc: '' },
      collected: {},
      portal: { shown: false, status: '', sendTo: '' },
      visitDate: addDays(isoDay(now), 28), notes: '',
      decl: [], sig: { tenants: [], officer: null }
    };
  }
  // Values are read and written by dotted paths such as "tenants.0.name"
  function getPath(obj, path) { return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj); }
  function setPath(obj, path, v) {
    const ks = path.split('.');
    let o = obj;
    ks.slice(0, -1).forEach((k, i) => { if (o[k] == null) o[k] = /^\d+$/.test(ks[i + 1]) ? [] : {}; o = o[k]; });
    o[ks[ks.length - 1]] = v;
  }
  // 'std': the app fills in LeasePad's standard agreement. 'own': a PDF the officer uploads.
  const isStd = (d) => d.agreementSource !== 'own';
  const agrTitle = (d) => (d.kind === 'licence' ? 'Licence agreement' : 'Tenancy agreement');
  const hasSignatures = (d) => d.sig && (d.sig.officer || d.sig.manager || d.sig.tenants.some(Boolean));
  // Signatures are given for the details on screen, so changing a detail afterwards asks for them again
  function set(path, v) {
    if (getPath(draft, path) === v) return;
    setPath(draft, path, v);
    if (path.startsWith('decl')) return saveDraft();
    if (AGR_RE.test(path)) agreementChanged();
    changed();
  }
  // For changes made directly, such as adding a joint tenant
  function changed() {
    if (hasSignatures(draft)) {
      draft.sig = { tenants: [], officer: null };
      toast('Details changed, so the signatures were cleared. Please sign again.');
    }
    saveDraft();
  }
  // Details that are written into the agreement. Changing one means it must be read through again.
  const AGR_RE = /^(property|tenancy\.(start|term|occupancy)|tenants|household|rent\.|kind)/;
  function agreementChanged() {
    if (!draft.agreementMatches) return;
    draft.agreementMatches = false;
    const el = root.querySelector('[data-tick="agreementMatches"]');
    if (el) { el.classList.remove('on'); el.setAttribute('aria-pressed', 'false'); }
    if (!hasSignatures(draft)) toast(isStd(draft) ? 'Details changed: read the agreement through again before signing' : 'Details changed: check the agreement PDF still matches');
  }

  // ---------- money ----------
  function totals(d) {
    const net = num(d.rent.net), service = num(d.rent.service), other = num(d.rent.other);
    return { net, service, other, total: (net || 0) + (service || 0) + (other || 0) };
  }
  const usesBenefit = (d) => d.payment.method === 'Housing Benefit' || d.payment.method === 'Universal Credit';
  const isHostel = (d) => !!d.hostel;
  // Parts of the pack that can be left out. The sign-up record and the signed agreement are always in.
  // The tenant pays by standing order, or pays an ineligible service charge on top of their benefit
  const needsMandate = (d) => d.payment.method === 'Standing order' || (usesBenefit(d) && num(d.rent.ineligible) > 0);
  const OPTIONAL = [
    { id: 'breakdown', name: 'Rent and service charge breakdown letter' },
    { id: 'payment', name: 'Pay to landlord form', when: (d) => usesBenefit(d) },
    { id: 'mandate', name: 'Standing order mandate', when: needsMandate },
    { id: 'data', name: 'Data disclosure form (fair processing notice)' },
    { id: 'gna', name: 'Good Neighbourhood Agreement', when: (d) => isHostel(d) },
    { id: 'welcome', name: 'Welcome page (MyTenancy, repairs, contacts)' },
    { id: 'insurance_info', name: 'Information on property insurance' },
    // Leaflets from the sign-up folder, held in leaflets.js
    { id: 'howtorent', name: 'How to Rent guide', when: (d) => d.kind !== 'licence', leaflets: ['howtorent'] },
    { id: 'portalleaflet', name: 'MyTenancy online portal leaflet', leaflets: ['portal'] },
    { id: 'insurance', name: 'My Home contents insurance flyers', leaflets: ['insurance1', 'insurance2'] }
  ];
  const leafletPages = (o) => o.leaflets.reduce((n, k) => n + window.LEAFLETS[k].pages, 0);
  // Leaflets going in this pack, as [{ name, pages, keys }]
  const leafletsIn = (d) => OPTIONAL.filter((o) => o.leaflets && included(d, o.id)).map((o) => ({ name: o.name, pages: leafletPages(o), keys: o.leaflets }));
  // Things the app gives by putting them in the pack, so the officer is not asked about them
  const isAuto = (d, g) => !!g.auto || (g.id === 'howtorent' && included(d, 'howtorent'));
  const included = (d, id) => !(d.omit || {})[id] && (OPTIONAL.find((o) => o.id === id).when || (() => true))(d);
  // Which parts of the pack each "given" line stands for. An automatic line only applies while one of its parts is in.
  const GIVEN_PARTS = { breakdown: ['breakdown'], data: ['data'], payform: ['payment'], mandate: ['mandate'], insurance: ['insurance_info', 'insurance'], portal: ['welcome', 'portalleaflet'], gna: ['gna'] };
  const givenRows = (d) => C.GIVEN.filter((g) => (!g.hostel || isHostel(d)) && (!g.auto || !GIVEN_PARTS[g.id] || GIVEN_PARTS[g.id].some((id) => included(d, id))));
  // Parts of the pack (other than leaflets) that are in, by name
  const partsIn = (d) => OPTIONAL.filter((o) => !o.leaflets && included(d, o.id)).map((o) => o.name);
  const tenantNames = (d) => d.tenants.map((t) => t.name.trim()).filter(Boolean).join(' and ');

  // ---------- the steps ----------
  const STEPS = [
    { id: 'property', name: 'Property', icon: 'home', title: 'Property and tenancy' },
    { id: 'people', name: 'Tenants', icon: 'users', title: 'Tenant and household' },
    { id: 'rent', name: 'Rent', icon: 'pound', title: 'Rent and payment' },
    { id: 'agreement', name: 'Agreement', icon: 'clip', title: 'Tenancy agreement' },
    { id: 'docs', name: 'Documents', icon: 'book', title: 'Documents and keys' },
    { id: 'portal', name: 'Repairs', icon: 'wrench', title: 'Repairs, portal and settling in' },
    { id: 'sign', name: 'Sign', icon: 'pen', title: 'Declarations and signatures' }
  ];
  const stepIndex = (id) => STEPS.findIndex((s) => s.id === id);

  // Everything still needed, by step. Each problem names the field so the screen can point to it.
  function problems(d) {
    const out = [];
    const need = (step, field, why) => out.push({ step, field, why });
    // Property
    const today = isoDay(new Date());
    if (!d.property || blank(d.property.address)) need('property', 'property', 'Choose the property');
    if (!d.tenancy.start) need('property', 'tenancy.start', 'Enter the tenancy start date');
    else if (d.tenancy.start < addDays(today, -365) || d.tenancy.start > addDays(today, 365)) need('property', 'tenancy.start', 'The start date is more than a year from today: check it');
    if (!d.tenancy.type) need('property', 'tenancy.type', 'Choose the type of tenancy');
    if (!d.tenancy.propType) need('property', 'tenancy.propType', 'Choose the type of property');
    if (!blank(d.tenancy.occupancy) && !/^\d+$/.test(d.tenancy.occupancy.trim())) need('property', 'tenancy.occupancy', 'Maximum occupancy must be a number');
    // People
    d.tenants.forEach((t, i) => {
      const who = d.tenants.length > 1 ? 'Tenant ' + (i + 1) + ': ' : '';
      if (blank(t.name)) need('people', 'tenants.' + i + '.name', who + 'enter the full name');
      if (!t.dob) need('people', 'tenants.' + i + '.dob', who + 'enter the date of birth');
      else if (ageOn(t.dob, today) < 0) need('people', 'tenants.' + i + '.dob', who + 'the date of birth is in the future');
      else if (ageOn(t.dob, today) < 16) need('people', 'tenants.' + i + '.dob', who + 'the date of birth makes them under 16: check it');
      if (!blank(t.ni) && !NI_RE.test(t.ni.trim())) need('people', 'tenants.' + i + '.ni', who + 'the NI number looks wrong (e.g. AB 12 34 56 C)');
      if (blank(t.phone)) need('people', 'tenants.' + i + '.phone', who + 'enter a phone number');
      if (!t.noEmail && !EMAIL_RE.test((t.email || '').trim())) need('people', 'tenants.' + i + '.email', who + 'enter an email address, or tick "No email address"');
    });
    d.household.forEach((h, i) => {
      if (blank(h.name)) need('people', 'household.' + i + '.name', 'Household member ' + (i + 1) + ': enter the name, or remove them');
      if (h.dob && h.dob > today) need('people', 'household.' + i + '.name', 'Household member ' + (i + 1) + ': the date of birth is in the future');
    });
    if (d.tenants.some((t) => !t.noEmail) && d.emailConsent == null) need('people', 'emailConsent', 'Ask whether they agree to receive documents by email');
    // Rent
    const m = totals(d);
    if (m.net == null) need('rent', 'rent.net', 'Enter the net rent (numbers only)');
    if (m.service == null) need('rent', 'rent.service', 'Enter the service charge (0 if none)');
    if (!blank(d.rent.other) && m.other == null) need('rent', 'rent.other', 'Other charges must be a number');
    if (m.other && blank(d.rent.otherDesc)) need('rent', 'rent.otherDesc', 'Say what the other charges are for');
    if (!blank(d.rent.ineligible) && num(d.rent.ineligible) == null) need('rent', 'rent.ineligible', 'Ineligible service charge must be a number');
    if (!d.payment.method) need('rent', 'payment.method', 'Choose how the rent will be paid');
    if (d.payment.method === 'Standing order') {
      if (!d.payment.firstDate) need('rent', 'payment.firstDate', 'Enter the date of the first standing order payment');
      if (!d.payment.soNow) need('rent', 'payment.soNow', 'Say whether the standing order was set up today');
    }
    const bank = d.payment.bank || {};
    if (!blank(bank.sort) && !/^\d\d-\d\d-\d\d$/.test(FMT.sort(bank.sort))) need('rent', 'payment.bank.sort', 'The sort code should be 6 digits');
    if (!blank(bank.number) && !/^\d{8}$/.test(FMT.digits(bank.number))) need('rent', 'payment.bank.number', 'The account number should be 8 digits');
    if (usesBenefit(d) && !d.payment.claim) need('rent', 'payment.claim', 'Say whether the ' + d.payment.method + ' claim has been made');
    if (d.payment.method === 'Other' && blank(d.payment.other)) need('rent', 'payment.other', 'Say how the rent will be paid');
    // Agreement
    if (!d.kind) need('agreement', 'kind', 'Choose tenancy agreement or licence');
    if (isStd(d)) {
      if (!window.agreementTerm.months(d)) need('agreement', 'tenancy.term', 'Enter how many months the ' + (d.kind === 'licence' ? 'licence period' : 'fixed term') + ' is');
      if (d.kind === 'ast' && blank(d.tenancy.occupancy)) need('property', 'tenancy.occupancy', 'Enter the maximum number of occupants (it goes in the agreement)');
      if (!d.agreement) need('agreement', 'agreement', 'Open "Read through with the tenant" so the agreement is filled in');
      else if (!d.agreementMatches) need('agreement', 'agreementMatches', 'Read the agreement through with the tenant and confirm the details are right');
    } else if (!d.agreement) need('agreement', 'agreement', 'Add the filled-in agreement PDF');
    else if (!d.agreementMatches) need('agreement', 'agreementMatches', 'Confirm the agreement details match this sign-up');
    C.EXPLAINED.forEach((x) => { if (!d.explained[x.id]) need('agreement', 'explained.' + x.id, 'Tick when explained: ' + x.text.toLowerCase()); });
    // Documents
    givenRows(d).filter((g) => !isAuto(d, g)).forEach((g) => {
      const hasAttachment = (d.extras || []).some((x) => x.forId === g.id);
      if (!d.given[g.id] && !hasAttachment) need('docs', 'given.' + g.id, 'Given? ' + g.text);
    });
    (d.extras || []).forEach((x, i) => { if (blank(x.title)) need('docs', 'extras.' + i + '.title', 'Give the extra document a name'); });
    if (!/^\d+$/.test(String(d.keys.count).trim()) || +d.keys.count < 1) need('docs', 'keys.count', 'Enter how many keys were given');
    if (blank(d.keys.desc)) need('docs', 'keys.desc', 'Say what the keys are for (front door, room, window...)');
    C.COLLECTED.forEach((c) => {
      const a = d.collected[c.id] || {};
      if (!a.v) need('docs', 'collected.' + c.id, 'Collected? ' + c.text);
      else if (a.v === 'no' && blank(a.note)) need('docs', 'collected.' + c.id, c.text + ': say what was agreed');
      else if (a.v === 'yes' && c.pick && (a.types || []).length < c.min) need('docs', 'collected.' + c.id, c.text + ': choose ' + (c.min === 1 ? 'what was seen' : 'the ' + c.min + ' documents seen'));
    });
    // Repairs and portal
    if (!d.portal.shown) need('portal', 'portal.shown', 'Show the tenant how to report a repair');
    if (!d.portal.status) need('portal', 'portal.status', 'Choose the MyTenancy portal status');
    if (!d.visitDate) need('portal', 'visitDate', 'Book the settling-in visit');
    else if (d.tenancy.start && d.visitDate < d.tenancy.start) need('portal', 'visitDate', 'The settling-in visit must be after the tenancy starts');
    // Signing
    d.tenants.forEach((t, i) => {
      const who = t.name.trim() || 'Tenant ' + (i + 1);
      declsFor(d).forEach((x) => { if (x.req && !((d.decl[i] || {})[x.id])) need('sign', 'decl.' + i + '.' + x.id, who + ': tick "' + x.short + '"'); });
      if (!d.sig.tenants[i]) need('sign', 'sig.' + i, who + ' must sign');
    });
    if (!d.sig.officer) need('sign', 'sig.officer', 'You must sign for Oakridge Housing');
    return out;
  }
  const problemsIn = (step, d) => problems(d || draft).filter((p) => p.step === step);
  window.__problems = () => (draft ? problems(draft) : []); // for the tests

  // What each tenant agrees to on the signing step
  function declsFor(d) {
    const out = [{ id: 'agreement', req: true, short: 'agreement', text: 'I have read the ' + (d.kind === 'licence' ? 'licence agreement' : 'tenancy agreement') + ' (or had it explained to me) and I agree to its terms.' }];
    if (usesBenefit(d) && included(d, 'payment')) out.push({ id: 'paylandlord', req: true, short: 'pay to landlord', text: C.PAY_TO_LANDLORD.tenant });
    if (included(d, 'mandate')) out.push({ id: 'mandate', req: true, short: 'standing order', text: C.SO_DECL });
    if (included(d, 'data')) out.push({ id: 'data', req: true, short: 'data', text: C.FPN_AGREE });
    if (included(d, 'data')) out.push({ id: 'object', req: false, short: 'object', text: 'I object to my information being disclosed to any other person or organisation without my permission.' });
    if (included(d, 'gna')) out.push({ id: 'gna', req: true, short: 'Good Neighbourhood Agreement', text: 'I commit to upholding the Good Neighbourhood Agreement.' });
    if (d.emailConsent && d.tenants.some((t) => !t.noEmail)) out.push({ id: 'email', req: true, short: 'email', text: 'I agree to receive my tenancy documents and notices by email.' });
    return out;
  }

  // ---------- routing ----------
  function go(screen, extra) {
    state = Object.assign({ screen }, extra || {});
    root.className = calm ? '' : 'animate';
    render();
    window.scrollTo(0, 0);
    clearTimeout(go.t);
    go.t = setTimeout(() => { root.className = ''; }, 800);
  }
  window.onBack = function () {
    if (modalEl.innerHTML) { if (document.getElementById('m-no')) modalEl.innerHTML = ''; return; }
    const s = state.screen;
    if (s === 'home' || s === 'setup') B.exit();
    else if (s === 'step') {
      const i = stepIndex(state.step);
      if (i > 0) go('step', { step: STEPS[i - 1].id }); else go('home');
    } else if (s === 'viewer') go(state.from, state.back || {});
    else if (s === 'record') go('history');
    else go('home');
  };

  // Called by Android when the agreement PDF has been copied in, and on startup in case the app was closed meanwhile.
  window.onNative = function () {
    const raw = B.consumePick();
    if (!raw) return;
    const r = JSON.parse(raw);
    if (!draft) { B.remove(r.file); return; }
    const pages = B.pdfPageCount(r.file);
    if (r.file.startsWith('extras/')) {
      if (!pages) {
        B.remove(r.file);
        return confirmBox('That PDF could not be opened', 'It may be damaged or password protected. Save it again as a normal PDF and try again.', 'OK', () => {});
      }
      draft.extras = draft.extras || [];
      const mFor = r.file.match(/^extras\/for_([a-z]+)_/);
      let forId = mFor ? mFor[1] : '';
      let cleanTitle = r.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
      if (!forId) {
        if (/gas|cp12/i.test(cleanTitle)) forId = 'gas';
        else if (/eicr|electrical/i.test(cleanTitle)) forId = 'elec';
        else if (/inventory|schedule of condition/i.test(cleanTitle)) forId = 'inventory';
        else if (/handbook|tenant info/i.test(cleanTitle)) forId = 'handbook';
      }
      const gEntry = forId ? C.GIVEN.find((g) => g.id === forId) : null;
      if (gEntry) {
        const oldIdx = draft.extras.findIndex((x) => x.forId === forId);
        if (oldIdx >= 0) { B.remove(draft.extras[oldIdx].file); draft.extras.splice(oldIdx, 1); }
        draft.given[forId] = 'yes';
        if (!cleanTitle || /^document$/i.test(cleanTitle)) cleanTitle = gEntry.attach || gEntry.text;
      }
      draft.extras.push({ file: r.file, name: r.name, title: cleanTitle, pages, forId: forId || undefined });
      changed();
      saveDraft(true);
      go('step', { step: 'docs', flag: 'extras.' + (draft.extras.length - 1) + '.title' });
      toast('Added to the pack: ' + pages + ' page' + (pages === 1 ? '' : 's'));
      return haptic();
    }
    if (!pages) {
      B.remove(r.file);
      confirmBox('That PDF could not be opened', 'It may be damaged or password protected. Save the agreement from Word as a normal PDF and try again.', 'OK', () => {});
      return;
    }
    if (draft.agreement && draft.agreement.file !== r.file) B.remove(draft.agreement.file);
    draft.agreement = { file: r.file, name: r.name, pages };
    draft.agreementSource = 'own';
    draft.agreementMatches = false;
    if (hasSignatures(draft)) { draft.sig = { tenants: [], officer: null }; toast('New agreement added, so the signatures were cleared'); } else toast('Agreement added: ' + pages + ' page' + (pages === 1 ? '' : 's'));
    saveDraft(true);
    go('step', { step: 'agreement' });
    haptic();
  };

  function render() {
    ({ home, setup, step: stepScreen, done, history, record, viewer, settingsScreen, guide })[state.screen]();
  }
  function renderKeep() {
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
  }
  function shell(title, sub, back, body, right) {
    root.innerHTML = `<header class="bar">${back ? `<button class="round" id="back" aria-label="Back">${I('back')}</button>` : '<span style="width:6px"></span>'}<h1>${esc(title)}${sub ? '<small id="barSub">' + esc(sub) + '</small>' : ''}</h1>${right || ''}</header>${body}`;
    if (back) document.getElementById('back').onclick = window.onBack;
  }
  const blobs = '<span class="blob b1"></span><span class="blob b2"></span><span class="blob b3"></span>';
  function ring(pct, size, onLight) {
    return `<span class="ring${onLight ? ' on-light' : ''}" style="width:${size}px;height:${size}px" role="img" aria-label="${pct}% done"><svg width="${size}" height="${size}" viewBox="0 0 36 36"><circle class="bg" cx="18" cy="18" r="15.9"/><circle class="fg" cx="18" cy="18" r="15.9" pathLength="100" style="stroke-dashoffset:${100 - pct}"/></svg><b>${pct}%</b></span>`;
  }
  const stepsDone = (d) => { const p = problems(d); return STEPS.filter((s) => !p.some((x) => x.step === s.id)).length; };

  // ---------- home ----------
  function home() {
    if (!settings.officer || !settings.email) return go('setup');
    const list = finals();
    const now = new Date();
    const month = list.filter((s) => { const f = new Date(s.finishedAt); return f.getMonth() === now.getMonth() && f.getFullYear() === now.getFullYear(); });
    const unsent = list.filter((s) => !s.sentOffice).length;
    const keys = list.filter((s) => s.portal.status === 'later').length;
    const hour = now.getHours();
    const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    const today = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
    let main;
    if (draft) {
      const done_ = stepsDone(draft);
      const who = tenantNames(draft) || 'New tenant';
      main = `<div class="draft"><div class="draft-top">${ring(Math.round(done_ / STEPS.length * 100), 62, true)}<div><div class="eyebrow">Sign-up in progress</div><h3>${esc(who)}</h3>
        <p class="muted">${esc(draft.property ? draft.property.address : 'Property not chosen yet')}. ${done_} of ${STEPS.length} steps done.</p></div></div>
        <button class="btn primary with-icon" id="resume">${I('play')}Continue sign-up</button><button class="btn danger" id="discard" style="margin-bottom:0">Discard</button></div>`;
    } else {
      main = `<button class="cta" id="new"><span class="cta-icon">${I('plus')}</span><span class="cta-text"><b>Start sign-up</b><small>New tenancy or licence</small></span><i>${I('chevron')}</i></button>`;
    }
    const rows = list.slice(0, 10).map(rowHtml).join('');
    const tile = (id, icon, tint, label, sub) => `<button class="tile" id="${id}"><i class="tint ${tint}">${I(icon)}</i><b>${label}</b><span>${sub}</span></button>`;
    const glass = (n, label, flag) => `<div class="glass"><b>${n}</b><span>${label}${flag ? '<i class="alert-dot"></i>' : ''}</span></div>`;
    root.innerHTML = `<div class="home-layout"><section class="hero">${blobs}
        <img class="hero-logo" src="logo-white.png" alt="Oakridge Housing">
        <p class="hello">${hello},</p><h1>${esc(settings.officer.split(' ')[0])}</h1><p class="date">${esc(today)}</p>
        <div class="glass-row">${glass(month.length, 'Sign-ups this month')}${glass(unsent, 'Not sent to office', unsent > 0)}${glass(keys, 'Portal keys to send', keys > 0)}</div>
      </section>
      <main class="home-main">
        ${main}
        <div class="bento">
          ${tile('hist', 'history', '', 'Past sign-ups', list.length + ' on this tablet')}
          ${tile('guide', 'book', 'violet', 'How it works', 'Before you start')}
          ${tile('set', 'gear', 'orange', 'Settings', 'Your details')}
          ${tile('portalTile', 'phone', 'teal', 'MyTenancy', 'Portal link')}
        </div>
        <div class="section-head"><h2>Recent sign-ups</h2></div>
        <div class="grid-list recent">${rows || `<div class="empty"><i class="tint">${I('pen')}</i><b>Nothing here yet</b><span>Finished sign-ups show up here, ready to send.</span></div>`}</div>
      </main></div>`;
    root.querySelectorAll('[data-r]').forEach((b) => { b.onclick = () => go('record', { id: b.dataset.r }); });
    on('new', () => {
      haptic();
      draft = newDraft();
      saveDraft(true);
      go('step', { step: 'property' });
    });
    on('resume', () => { haptic(); go('step', { step: firstOpenStep(draft) }); });
    on('discard', () => confirmBox('Discard this sign-up?', 'Everything entered for ' + (tenantNames(draft) || 'this tenant') + ' will be deleted from this tablet. This cannot be undone.', 'Discard', () => {
      if (draft.agreement) B.remove(draft.agreement.file);
      (draft.extras || []).forEach((x) => B.remove(x.file));
      draft = null;
      B.remove(DRAFT);
      render();
    }, true));
    on('hist', () => go('history'));
    on('guide', () => go('guide'));
    on('set', () => go('settingsScreen'));
    on('portalTile', () => confirmBox('MyTenancy portal', C.PORTAL + '. Tenants need the tenant key from Pyramid G2 to register.', 'OK', () => {}));
  }
  function firstOpenStep(d) {
    const p = problems(d);
    const s = STEPS.find((x) => p.some((y) => y.step === x.id));
    return s ? s.id : 'sign';
  }
  function rowHtml(s) {
    const missing = Object.values(s.collected || {}).filter((a) => a.v === 'no').length;
    const status = !s.sentOffice ? 'Not sent to office' : s.portal.status === 'later' ? 'Portal key to send' : 'Sent';
    const hay = [tenantNames(s), s.property.address, s.property.postcode, s.property.key, s.ref, s.tenancy.tenantRef, fmtDate(new Date(s.finishedAt))].join(' ').toLowerCase().replace(/\s+/g, '');
    return `<button class="list-btn" data-r="${esc(s.id)}" data-s="${esc(hay)}" data-unsent="${s.sentOffice ? 0 : 1}"><i class="tint ${s.sentOffice ? 'green' : 'orange'}">${I(s.sentOffice ? 'check' : 'send')}</i><div><b>${esc(tenantNames(s))}</b><span>${esc(s.property.address)} · ${fmtDate(new Date(s.finishedAt))} · ${status}</span></div>${missing ? `<i class="badge bad">${missing} to follow</i>` : '<i class="chev">' + I('chevron') + '</i>'}</button>`;
  }

  // ---------- first run and settings ----------
  function detailsForm() {
    return `<label for="name">Your name</label><input type="text" id="name" autocomplete="name" placeholder="Full name" value="${esc(settings.officer)}">
      <label for="title">Job title</label><input type="text" id="title" value="${esc(settings.title)}">
      <label for="email">Work email</label><input type="email" id="email" inputmode="email" placeholder="name@example.org" value="${esc(settings.email)}">
      <label for="phone">Work phone (optional)</label><input type="tel" id="phone" inputmode="tel" value="${esc(settings.phone)}">
      <p class="muted" style="margin-top:8px">These go on each sign-up pack, so the tenant knows how to contact you.</p>`;
  }
  function readDetails() {
    const v = (id) => document.getElementById(id).value.trim();
    if (!v('name')) { toast('Please enter your name'); return false; }
    if (!EMAIL_RE.test(v('email'))) { toast('Please enter your work email'); return false; }
    Object.assign(settings, { officer: v('name'), title: v('title') || 'Cluster Representative', email: v('email'), phone: v('phone') });
    saveSettings();
    return true;
  }
  function setup() {
    root.innerHTML = `<div class="welcome">${blobs}<div class="welcome-in"><img src="logo-white.png" alt="Oakridge Housing">
      <h1>Sign-ups without the paper.</h1><p>Fill in, read through and sign with the tenant. The signed pack is ready before they leave.</p>
      <div class="welcome-card">${detailsForm()}<button class="btn primary" id="save" style="margin-bottom:0">Continue</button></div></div></div>`;
    on('save', () => { if (readDetails()) go('home'); });
  }
  function settingsScreen() {
    shell('Settings', null, true, `<main class="scroll-narrow"><div class="card">${detailsForm()}<button class="btn primary" id="save">Save</button></div>
      <p class="tip">${I('shield')}<span>This tablet holds tenants' personal details. Keep a screen lock on it, send each pack to the office the same day, then delete it under Past sign-ups.</span></p>
      <p class="muted" style="text-align:center">LeasePad ${esc(B.version())}</p></main>`);
    on('save', () => { if (readDetails()) { toast('Saved'); go('home'); } });
  }

  // ---------- form building blocks ----------
  const req = (r) => (r ? '' : ' <em class="opt">optional</em>');
  function field(label, path, o) {
    o = o || {};
    const v = getPath(draft, path);
    const id = 'f-' + path.replace(/\./g, '-');
    const attrs = `id="${id}" data-path="${path}"${o.fmt ? ` data-fmt="${o.fmt}"` : ''}${o.ph ? ` placeholder="${esc(o.ph)}"` : ''}${o.mode ? ` inputmode="${o.mode}"` : ''}${o.auto ? ` autocomplete="${o.auto}"` : ' autocomplete="off"'}${o.caps ? ' autocapitalize="characters"' : ''}`;
    const input = o.type === 'textarea'
      ? `<textarea ${attrs}>${esc(v)}</textarea>`
      : `<input type="${o.type || 'text'}" ${attrs} value="${esc(v)}"${o.type === 'date' && o.min ? ` min="${o.min}"` : ''}>`;
    return `<div class="fld${o.wide ? ' wide' : ''}" data-field="${path}"><label for="${id}">${esc(label)}${req(o.req)}</label>${input}${o.hint ? `<p class="hint">${o.hint}</p>` : ''}</div>`;
  }
  function chips(label, path, options, o) {
    o = o || {};
    const v = getPath(draft, path);
    return `<div class="fld wide" data-field="${path}">${label ? `<label>${esc(label)}${req(o.req !== false)}</label>` : ''}<div class="pick">${options.map((x) => {
      const val = typeof x === 'string' ? x : x.v, text = typeof x === 'string' ? x : x.t;
      return `<button type="button" class="pk${v === val ? ' on' : ''}" data-pick="${path}" data-v="${esc(val)}" aria-pressed="${v === val}">${esc(text)}</button>`;
    }).join('')}</div>${o.hint ? `<p class="hint">${o.hint}</p>` : ''}</div>`;
  }
  function tick(text, path, o) {
    o = o || {};
    const v = !!getPath(draft, path);
    return `<button type="button" class="tickrow${v ? ' on' : ''}${o.locked ? ' locked' : ''}" data-field="${path}" ${o.locked ? 'disabled' : `data-tick="${path}"`} aria-pressed="${v}"><i class="box">${I('check')}</i><span>${text}</span></button>`;
  }
  function yn(text, path, o) {
    o = o || {};
    const v = getPath(draft, path);
    const b = (val, label, cls, icon) => `<button type="button" class="${v === val ? 'on-' + cls : ''}" data-pick="${path}" data-v="${val}" aria-pressed="${v === val}">${icon ? I(icon) : ''}${label}</button>`;
    return `<div class="ynrow" data-field="${o.field || path}"><span>${text}</span><div class="seg">${b('yes', o.yes || 'Yes', 'ok', 'check')}${b('no', o.no || 'No', 'issue', 'x')}${o.na ? b('na', o.na, 'na', 'minus') : ''}</div></div>`;
  }
  const card = (title, body, o) => `<section class="card${o && o.wide ? ' wide' : ''}"${o && o.id ? ` id="${o.id}"` : ''}>${title ? `<h3>${title}</h3>` : ''}${body}</section>`;

  function wire(scope) {
    scope.querySelectorAll('[data-path]').forEach((el) => {
      el.oninput = () => {
        set(el.dataset.path, el.value);
        if (el.dataset.path.startsWith('rent.')) updateTotal();
        updateNav();
      };
      // Tidy NI numbers, sort codes and the like once the field is left
      if (el.dataset.fmt) el.onblur = () => {
        const v = FMT[el.dataset.fmt](el.value);
        if (v !== el.value) { el.value = v; set(el.dataset.path, v); updateNav(); }
      };
    });
    scope.querySelectorAll('[data-pick]').forEach((b) => {
      b.onclick = () => {
        haptic();
        const path = b.dataset.pick;
        set(path, getPath(draft, path) === b.dataset.v && b.closest('.pick') ? '' : b.dataset.v);
        onPicked(path);
        renderKeep();
      };
    });
    scope.querySelectorAll('[data-tick]').forEach((b) => {
      b.onclick = () => {
        haptic();
        const path = b.dataset.tick;
        set(path, !getPath(draft, path));
        onPicked(path);
        renderKeep();
      };
    });
    scope.querySelectorAll('[data-multi]').forEach((b) => {
      b.onclick = () => {
        haptic();
        const path = b.dataset.multi;
        const arr = (getPath(draft, path) || []).slice();
        const i = arr.indexOf(b.dataset.v);
        if (i >= 0) arr.splice(i, 1); else arr.push(b.dataset.v);
        set(path, arr);
        renderKeep();
      };
    });
  }
  // Sensible follow-on answers when a choice is made
  function onPicked(path) {
    if (path === 'hostel') {
      if (draft.hostel && !draft.tenancy.type) draft.tenancy.type = 'Hostel';
      if (draft.hostel && !draft.kind) draft.kind = 'licence';
      if (!draft.hostel) draft.decl.forEach((x) => { if (x) delete x.gna; });
    }
    if (path === 'tenancy.type' && /licence|hostel/i.test(draft.tenancy.type) && !draft.kind) draft.kind = 'licence';
    if (path === 'tenancy.type' && /assured|ast|shorthold/i.test(draft.tenancy.type) && !draft.kind) draft.kind = 'ast';
    if (path === 'kind' && draft.kind && !draft.tenancy.type) draft.tenancy.type = draft.kind === 'licence' ? (draft.hostel ? 'Hostel' : 'Licence') : 'Assured Shorthold';
    if (path === 'agreementSource' || path === 'kind') {
      if (!draft.agreementSource) draft.agreementSource = 'std';
      // The agreement on file no longer fits the choice: a filled-in copy is made again when needed
      if (draft.agreement && (path === 'agreementSource' || draft.agreement.std)) { B.remove(draft.agreement.file); draft.agreement = null; }
      draft.agreementMatches = false;
    }
    if (path.endsWith('.noEmail') && !draft.tenants.some((t) => !t.noEmail)) draft.emailConsent = false;
    if (path === 'payment.method' && draft.payment.method === 'Standing order' && !draft.payment.firstDate) draft.payment.firstDate = draft.tenancy.start;
    if (path === 'portal.status' && draft.portal.status === 'later' && blank(draft.portal.sendTo)) draft.portal.sendTo = draft.tenants[0].noEmail ? draft.tenants[0].phone : draft.tenants[0].email;
    saveDraft();
  }
  function updateTotal() {
    const el = document.getElementById('total');
    if (!el) return;
    const m = totals(draft);
    el.textContent = money(m.total);
    const adv = document.getElementById('advTotal');
    if (adv) adv.textContent = money(m.total);
    const od = document.getElementById('otherDescWrap');
    if (od) od.hidden = !m.other;
    const bw = document.getElementById('bankWrap');
    if (bw) bw.hidden = !included(draft, 'mandate');
  }

  // ---------- step screens ----------
  function navHtml() {
    const p = problems(draft);
    const item = (s, i) => {
      const n = p.filter((x) => x.step === s.id).length;
      const cls = s.id === state.step ? ' on' : '';
      return `<button class="chip${cls}${n ? '' : ' complete'}" data-go="${s.id}">${i + 1}. ${esc(s.name)}<em data-count="${s.id}">${n ? n + ' to do' : '✓'}</em></button>`;
    };
    const railItem = (s, i) => {
      const n = p.filter((x) => x.step === s.id).length;
      return `<button class="${s.id === state.step ? 'here' : ''}" data-go="${s.id}"><i class="dot ${n ? '' : 'ok'}">${n ? i + 1 : I('check')}</i><span>${esc(s.title)}<small data-count="${s.id}">${n ? n + ' to do' : 'Done'}</small></span></button>`;
    };
    return { chips: STEPS.map(item).join(''), rail: '<h4>Sign-up</h4>' + STEPS.map(railItem).join('') };
  }
  function updateNav() {
    const p = problems(draft);
    STEPS.forEach((s) => {
      const n = p.filter((x) => x.step === s.id).length;
      root.querySelectorAll(`[data-count="${s.id}"]`).forEach((el) => {
        el.textContent = n ? n + ' to do' : (el.tagName === 'SMALL' ? 'Done' : '✓');
        const chip = el.closest('.chip');
        if (chip) chip.classList.toggle('complete', !n);
        const dot = el.closest('button').querySelector('.dot');
        if (dot) { dot.classList.toggle('ok', !n); dot.innerHTML = n ? String(stepIndex(s.id) + 1) : I('check'); }
      });
    });
  }

  function stepScreen() {
    if (!draft) return go('home');
    const s = STEPS[stepIndex(state.step)];
    const body = ({ property: stepProperty, people: stepPeople, rent: stepRent, agreement: stepAgreement, docs: stepDocs, portal: stepPortal, sign: stepSign })[s.id]();
    const nav = navHtml();
    const i = stepIndex(s.id);
    const last = i === STEPS.length - 1;
    const who = tenantNames(draft);
    shell(s.title, (who ? who + ' · ' : '') + 'Step ' + (i + 1) + ' of ' + STEPS.length, true, `<div class="has-footer"><nav class="sec-nav"><div class="chips" id="secNav">${nav.chips}</div></nav>
      <div class="inspect-layout"><aside class="rail" id="rail">${nav.rail}</aside><main><div class="cards">${body}</div></main></div></div>
      <div class="footer-bar"><button class="btn primary" id="next">${last ? 'Finish and create pack' : 'Next: ' + esc(STEPS[i + 1].title)}</button></div>`);
    root.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => { haptic(); go('step', { step: b.dataset.go }); }; });
    const here = document.querySelector('#secNav .chip.on');
    if (here) here.scrollIntoView({ inline: 'center', block: 'nearest' });
    wire(root);
    const extra = ({ property: wireProperty, people: wirePeople, agreement: wireAgreement, docs: wireDocs, sign: wireSign })[s.id];
    if (extra) extra();
    on('next', () => {
      haptic();
      const open = problemsIn(s.id);
      if (last) return finish();
      if (open.length) toast(open.length + ' thing' + (open.length > 1 ? 's' : '') + ' still to do on this step. You can come back to ' + (open.length > 1 ? 'them' : 'it') + '.');
      go('step', { step: STEPS[i + 1].id });
    });
    if (state.flag) flag(state.flag);
  }
  // Points to the field that still needs an answer
  function flag(fieldPath) {
    const el = root.querySelector(`[data-field="${fieldPath}"]`) || root.querySelector(`[data-field^="${fieldPath.split('.').slice(0, 2).join('.')}"]`);
    if (!el) return;
    el.scrollIntoView({ block: 'center' });
    el.classList.remove('flagged');
    void el.offsetWidth;
    el.classList.add('flagged');
  }

  // Step 1: property and tenancy
  function stepProperty() {
    const p = draft.property;
    const chosen = p ? `<div class="place"><i class="tint">${I(draft.hostel ? 'bed' : 'home')}</i><div><b>${esc(p.address)}</b><span>${esc([p.postcode, p.key].filter(Boolean).join(' · ') || 'Typed in')}</span></div><button class="btn small alt" id="change">Change</button></div>` : '';
    const picker = `<div class="search">${I('search')}<input type="text" id="search" placeholder="Address, postcode or property key" autocomplete="off" aria-label="Find the property"></div>
      <div class="grid-list" id="propList" style="margin-top:10px"></div>
      <button class="link" id="typeOwn">Not on the list? Type the address</button>`;
    return card('Property', p ? chosen + tick('Hostel room: the Good Neighbourhood Agreement applies', 'hostel') : picker, { wide: true, id: 'propCard' })
      + card('Tenancy', `${chips('Type of tenancy', 'tenancy.type', C.TENANCY_TYPES)}<div class="two">${field('Tenancy start date', 'tenancy.start', { type: 'date', req: true })}
          ${field('Pyramid tenant reference', 'tenancy.tenantRef', { hint: 'Leave blank if the tenancy isn\'t set up in Pyramid G2 yet.' })}
          ${field('Waiting list reference', 'tenancy.waitingRef')}
          ${field('Maximum number of occupants', 'tenancy.occupancy', { mode: 'numeric' })}</div>`, { wide: true })
      + card('The home', `${chips('Type of property', 'tenancy.propType', C.PROPERTY_TYPES)}${chips('Floor', 'tenancy.floor', C.FLOORS, { req: false })}
          <div class="two">${field('Number of rooms', 'tenancy.rooms', { mode: 'numeric' })}</div>`, { wide: true });
  }
  function wireProperty() {
    on('change', () => confirmBox('Change the property?', 'You will choose the property again. Everything else stays.', 'Change', () => { set('property', null); renderKeep(); }));
    const box = document.getElementById('propList');
    if (!box) return;
    const homes = (window.PROPERTIES || []).filter((x) => x.t !== 'block');
    const hay = homes.map((x) => (x.a + ' ' + x.p + ' ' + x.k).toLowerCase().replace(/\s+/g, ''));
    const input = document.getElementById('search');
    const show = () => {
      const q = input.value.toLowerCase().replace(/\s+/g, '');
      if (q.length < 2) { box.innerHTML = '<p class="muted" style="padding:4px 2px">Type at least 2 letters to search ' + homes.length + ' homes.</p>'; return; }
      const hits = [];
      for (let k = 0; k < homes.length && hits.length < 30; k++) if (hay[k].includes(q)) hits.push(k);
      box.innerHTML = hits.length ? hits.map((k) => `<button class="list-btn" data-k="${k}"><i class="tint ${homes[k].t === 'hostel' ? 'violet' : 'teal'}">${I(homes[k].t === 'hostel' ? 'bed' : 'home')}</i><div><b>${esc(homes[k].a)}</b><span>${esc(homes[k].p)} · ${esc(homes[k].k)}${homes[k].t === 'hostel' ? ' · Hostel' : ''}</span></div></button>`).join('')
        : '<p class="muted" style="padding:4px 2px">No match. Check the spelling, or type the address yourself.</p>';
      box.querySelectorAll('[data-k]').forEach((b) => {
        b.onclick = () => {
          haptic();
          const h = homes[+b.dataset.k];
          set('property', { key: h.k, address: h.a, postcode: h.p, t: h.t });
          draft.hostel = h.t === 'hostel';
          if (!draft.tenancy.propType) draft.tenancy.propType = h.t === 'hostel' ? 'Room' : '';
          if (!draft.tenancy.type && h.t === 'hostel') draft.tenancy.type = 'Hostel';
          if (!draft.kind) draft.kind = h.t === 'hostel' ? 'licence' : 'ast'; // can be changed on the Agreement step
          saveDraft(true);
          renderKeep();
        };
      });
    };
    input.oninput = show;
    show();
    on('typeOwn', () => {
      modalEl.innerHTML = `<div class="scrim"><div class="dialog" role="dialog" aria-modal="true"><h3>Type the address</h3>
        <label for="ownA">Address</label><input type="text" id="ownA" placeholder="Flat, number and street, town">
        <label for="ownP">Postcode</label><input type="text" id="ownP" autocapitalize="characters">
        <button class="btn primary" id="m-ok">Use this address</button><button class="btn alt" id="m-no">Cancel</button></div></div>`;
      document.getElementById('m-no').onclick = () => { modalEl.innerHTML = ''; };
      document.getElementById('m-ok').onclick = () => {
        const a = document.getElementById('ownA').value.trim(), pc = FMT.postcode(document.getElementById('ownP').value);
        if (!a) return toast('Please type the address');
        modalEl.innerHTML = '';
        draft.hostel = false;
        set('property', { key: '', address: a, postcode: pc, t: 'general' });
        renderKeep();
      };
    });
  }

  // Step 2: tenant and household
  function stepPeople() {
    const t = draft.tenants.map((x, i) => card((draft.tenants.length > 1 ? 'Joint tenant ' + (i + 1) : 'Tenant') + (i ? ` <button class="link danger-link" data-rmt="${i}">Remove</button>` : ''),
      `<div class="two">${field('Full name', 'tenants.' + i + '.name', { req: true, auto: 'off' })}
        ${field('Date of birth', 'tenants.' + i + '.dob', { type: 'date', req: true })}
        ${field('National Insurance number', 'tenants.' + i + '.ni', { ph: 'AB 12 34 56 C', caps: true, fmt: 'ni' })}
        ${field('Mobile phone', 'tenants.' + i + '.phone', { type: 'tel', mode: 'tel', req: true })}
        ${x.noEmail ? '' : field('Email address', 'tenants.' + i + '.email', { type: 'email', mode: 'email', req: true, hint: 'Needed for the MyTenancy portal.' })}
        ${field('Previous address', 'tenants.' + i + '.prevAddress')}</div>
        ${tick('No email address', 'tenants.' + i + '.noEmail')}`, { wide: true })).join('');
    const h = draft.household.map((x, i) => `<div class="member" data-field="household.${i}.name"><div class="three">${field('Name', 'household.' + i + '.name', { req: true })}${field('Date of birth', 'household.' + i + '.dob', { type: 'date' })}${field('Relationship to tenant', 'household.' + i + '.rel', { ph: 'e.g. Daughter' })}</div><button class="link danger-link" data-rmh="${i}">Remove</button></div>`).join('');
    const anyEmail = draft.tenants.some((x) => !x.noEmail);
    return t + (draft.tenants.length < 2 ? `<div class="wide"><button class="btn alt with-icon" id="addTenant">${I('plus')}Add a joint tenant</button></div>` : '')
      + card('Other people living there', (h || '<p class="muted">Nobody else. Add anyone who will live in the home at the start of the tenancy.</p>') + `<button class="btn small alt with-icon" id="addMember">${I('plus')}Add a person</button>`, { wide: true })
      + card('Next of kin <span class="who">optional</span>', `<div class="two">${field('Name', 'nok.name')}${field('Phone', 'nok.phone', { type: 'tel', mode: 'tel' })}</div>${field('Address', 'nok.address', { wide: true })}`, { wide: true })
      + (anyEmail ? card('Documents by email', yn('Does the tenant agree to receive their tenancy documents and notices by email?', 'emailConsent', { field: 'emailConsent' }) + '<p class="hint" style="margin-top:8px">Needed before the pack, the How to Rent guide or certificates can be sent by email. If No, give paper copies.</p>', { wide: true }) : '');
  }
  function wirePeople() {
    // the email question is stored as true/false, not yes/no
    root.querySelectorAll('[data-pick="emailConsent"]').forEach((b) => {
      b.onclick = () => { haptic(); set('emailConsent', b.dataset.v === 'yes'); renderKeep(); };
      const isOn = (b.dataset.v === 'yes' && draft.emailConsent === true) || (b.dataset.v === 'no' && draft.emailConsent === false);
      b.classList.toggle('on-ok', b.dataset.v === 'yes' && draft.emailConsent === true);
      b.classList.toggle('on-issue', b.dataset.v === 'no' && draft.emailConsent === false);
      b.setAttribute('aria-pressed', String(isOn));
    });
    on('addTenant', () => { draft.tenants.push({ name: '', dob: '', ni: '', phone: '', email: '', noEmail: false, prevAddress: '' }); agreementChanged(); changed(); renderKeep(); });
    on('addMember', () => { draft.household.push({ name: '', dob: '', rel: '' }); agreementChanged(); changed(); renderKeep(); });
    root.querySelectorAll('[data-rmt]').forEach((b) => { b.onclick = () => confirmBox('Remove this joint tenant?', 'Their details will be deleted from this sign-up.', 'Remove', () => { draft.tenants.splice(+b.dataset.rmt, 1); draft.decl.splice(+b.dataset.rmt, 1); draft.sig.tenants.splice(+b.dataset.rmt, 1); agreementChanged(); changed(); renderKeep(); }, true); });
    root.querySelectorAll('[data-rmh]').forEach((b) => { b.onclick = () => { draft.household.splice(+b.dataset.rmh, 1); agreementChanged(); changed(); renderKeep(); }; });
  }

  // Step 3: rent and payment
  function stepRent() {
    const m = totals(draft);
    const pm = draft.payment.method;
    let extra = '';
    if (pm === 'Standing order') {
      extra = `<div class="two">${field('First payment date', 'payment.firstDate', { type: 'date', req: true })}</div>
        ${yn('Has the tenant set up the standing order in their banking app today?', 'payment.soNow')}
        ${draft.payment.soNow === 'no' ? '<p class="tip">' + I('clock') + '<span>They must set it up within 24 hours and show you proof. The bank details are on a page of the pack.</span></p>' : ''}
        <div class="bank"><b>Pay to</b><span>${esc(C.BANK.account)}</span><span>Sort code ${esc(C.BANK.sort)} · Account ${esc(C.BANK.number)}</span><span>Reference: ${esc(draft.tenancy.tenantRef || 'tenant reference (to follow)')}</span></div>`;
    } else if (usesBenefit(draft)) {
      extra = `${yn('Has the ' + pm + ' claim been made (housing costs / Housing Benefit form completed)?', 'payment.claim')}
        <p class="hint" style="margin-top:8px">The pay to landlord form is added to the pack for the tenant to sign.</p>`;
    } else if (pm === 'Direct debit') {
      extra = '<p class="tip">' + I('clip') + '<span>Give the tenant the direct debit mandate to complete. Record it under Documents.</span></p>';
    } else if (pm === 'Other') {
      extra = field('How will the rent be paid?', 'payment.other', { req: true, wide: true });
    }
    // The standing order mandate page of the pack carries the tenant's bank details, if known
    const bank = `<div id="bankWrap" class="wide"${included(draft, 'mandate') ? '' : ' hidden'}>${card('Standing order mandate: the tenant\'s bank', `<p class="hint">These go on the mandate page of the pack${usesBenefit(draft) ? ', for the ineligible service charge' : ''}. Leave blank if the tenant will fill them in at the bank.</p>
        <div class="two">${field('Bank name', 'payment.bank.name')}${field('Name on the account', 'payment.bank.holder')}${field('Sort code', 'payment.bank.sort', { mode: 'numeric', ph: '00-00-00', fmt: 'sort' })}${field('Account number', 'payment.bank.number', { mode: 'numeric', fmt: 'digits' })}</div>
        ${field('Bank address', 'payment.bank.address', { wide: true })}`, { wide: true })}</div>`;
    return card('Weekly rent', `<div class="two">${field('Net rent (£ per week)', 'rent.net', { mode: 'decimal', req: true, ph: '0.00' })}
        ${field('Service charge (£ per week)', 'rent.service', { mode: 'decimal', req: true, ph: '0.00' })}
        ${field('Other charges (£ per week)', 'rent.other', { mode: 'decimal', ph: '0.00' })}
        <div id="otherDescWrap"${m.other ? '' : ' hidden'}>${field('What the other charges are for', 'rent.otherDesc', { req: true })}</div>
        ${field('Ineligible service charge the tenant pays (£)', 'rent.ineligible', { mode: 'decimal', hint: 'Part of the service charge that benefits won\'t cover.' })}</div>
        <div class="total"><span>Total weekly rent</span><b id="total">${money(m.total)}</b></div>`, { wide: true })
      + card('How the rent will be paid', chips('', 'payment.method', ['Standing order', 'Direct debit', 'Housing Benefit', 'Universal Credit', 'Other']) + extra, { wide: true })
      + bank;
  }

  // Step 4: the agreement
  function stepAgreement() {
    const a = draft.agreement;
    const lic = draft.kind === 'licence';
    const word = lic ? 'licence' : 'tenancy agreement';
    const std = isStd(draft);
    let body;
    if (!draft.kind) {
      body = '<p class="muted">Choose the agreement above first.</p>';
    } else if (std) {
      const end = window.agreementTerm.end(draft);
      body = `<p class="muted" style="margin-bottom:10px">The app fills in LeasePad's standard ${word} with the ${lic ? 'licensee' : 'tenant'}, property, dates and rent from this sign-up. Signatures are added when you both sign.</p>
        <div class="two">${field(lic ? 'Licence period (months)' : 'Fixed term (months)', 'tenancy.term', { mode: 'numeric', req: true, hint: '<span id="termEnd">' + (end ? 'Ends on ' + showDay(end) : '') + '</span>' })}</div>
        <button class="btn primary with-icon" id="readStd">${I('eye')}${a ? 'Read through with the tenant' : 'Fill in and read through with the tenant'}</button>
        ${tick('We have read the ' + word + ' through and the details in it are right', 'agreementMatches', { locked: !a })}${a ? '' : '<p class="hint">Open the agreement first.</p>'}`;
    } else if (a) {
      body = `<div class="place"><i class="tint">${I('clip')}</i><div><b>${esc(a.name)}</b><span>${a.pages} page${a.pages === 1 ? '' : 's'}</span></div></div>
        <button class="btn primary with-icon" id="readAgr">${I('eye')}Read through with the tenant</button>
        <button class="btn alt" id="pickAgr">Use a different PDF</button>
        ${tick('I have checked the names, address, start date, rent and occupants in the ' + word + ' match this sign-up', 'agreementMatches')}`;
    } else {
      body = `<p class="muted" style="margin-bottom:10px">Use this for a different agreement, or one already filled in. Fill it in in Word, then <b>File &gt; Save as &gt; PDF</b>, save it to OneDrive and add that PDF here. The tenant's initials and the signature page are still added.</p>
        <button class="btn primary with-icon" id="pickAgr">${I('plus')}Add the agreement PDF</button>`;
    }
    return card('Which agreement?', chips('', 'kind', [{ v: 'ast', t: 'Assured Shorthold Tenancy' }, { v: 'licence', t: 'Licence agreement' }])
        + chips('Where it comes from', 'agreementSource', [{ v: 'std', t: 'Fill in Standard template' }, { v: 'own', t: 'Upload my own PDF' }], { req: false }), { wide: true })
      + card('The ' + word, body, { wide: true, id: 'agreementCard' })
      + card('Explained to the tenant', '<p class="hint">Tick each one once you have gone through it with them.</p>' + C.EXPLAINED.map((x) => tick(esc(x.text), 'explained.' + x.id)).join(''), { wide: true });
  }
  // Writes the standard agreement, filled in from this sign-up, to a file on the tablet
  async function prepareStd(d, signed) {
    const res = await window.fillAgreement(d, packHelpers, signed);
    const file = 'agreements/' + d.id + '_std.pdf';
    if (!writeBase64Chunks(file, res.base64)) throw new Error('the agreement could not be saved');
    d.agreement = { file, name: (d.kind === 'licence' ? 'Licence to Occupy' : 'Assured Shorthold Tenancy Agreement') + '.pdf', pages: res.pages, std: true };
  }
  function wireAgreement() {
    const card_ = document.getElementById('agreementCard');
    if (card_ && !draft.agreement) card_.setAttribute('data-field', 'agreement');
    const term = document.getElementById('f-tenancy-term');
    if (term) term.addEventListener('input', () => { const end = window.agreementTerm.end(draft); document.getElementById('termEnd').textContent = end ? 'Ends on ' + showDay(end) : ''; });
    on('pickAgr', () => { haptic(); B.pickPdf('agreements/' + draft.id + '_' + Date.now() + '.pdf'); });
    const read = () => go('viewer', { file: draft.agreement.file, title: agrTitle(draft), sub: draft.agreement.pages + ' pages', from: 'step', back: { step: 'agreement' } });
    on('readAgr', read);
    on('readStd', async () => {
      const m = totals(draft);
      const missing = [!draft.property && 'the property', !tenantNames(draft) && 'the tenant\'s name', !draft.tenancy.start && 'the start date', m.net == null && 'the rent', !window.agreementTerm.months(draft) && 'the number of months'].filter(Boolean);
      if (missing.length) return toast('Enter ' + missing.join(', ') + ' first, so the agreement can be filled in');
      busy('Filling in the agreement...');
      await paint();
      try {
        await prepareStd(draft, hasSignatures(draft));
        saveDraft(true);
        modalEl.innerHTML = '';
        read();
      } catch (e) {
        modalEl.innerHTML = '';
        confirmBox('The agreement could not be filled in', 'Please try again, or upload your own PDF instead. (' + e.message + ')', 'OK', () => {});
      }
    });
  }

  // Step 5: documents and keys
  function stepDocs() {
    const rows = givenRows(draft);
    const autoList = rows.filter((g) => isAuto(draft, g)).map((g) => `<div class="ynrow auto"><span>${esc(g.text)}</span><i class="badge">${I('check')} In the pack</i></div>`).join('');
    const manualList = rows.filter((g) => !isAuto(draft, g)).map((g) => {
      const att = (draft.extras || []).find((x) => x.forId === g.id);
      const val = draft.given[g.id];
      let attachUi = '';
      if (g.attach) {
        const statusBadge = att
          ? `<span class="badge">${I('check')} Attached in pack: ${esc(att.name)} (${att.pages}p)</span>`
          : val === 'na' && g.na
            ? `<span class="badge info">${esc(g.na)}</span>`
            : g.id === 'inventory' && draft.kind === 'licence' && isStd(draft)
              ? `<span class="badge info">Standard room inventory is in the licence (attach a PDF if different)</span>`
              : val === 'yes'
                ? `<span class="badge info">Given separately (or attach PDF to bind into the pack)</span>`
                : `<span class="badge warn">${I('clip')} Needs attaching to pack (or mark if given as a separate copy)</span>`;
        attachUi = `<div class="attach-bar">${statusBadge}<button type="button" class="btn small alt with-icon" data-attach="${g.id}">${I(att ? 'clip' : 'plus')}${att ? 'Replace PDF' : 'Attach ' + esc(g.attach)}</button></div>`;
      }
      return `<div class="doc-block">${yn(esc(g.text), 'given.' + g.id, { na: g.na ? g.na : '' })}${attachUi}</div>`;
    }).join('');
    const given = `<div class="doc-subhead">Built into this pack (included automatically)</div>${autoList}<div class="doc-subhead">Onboarding documents to attach or hand over</div>${manualList}`;
    const collected = C.COLLECTED.map((c) => {
      const a = draft.collected[c.id] || {};
      let more = '';
      if (a.v === 'yes' && c.pick) more = `<div class="pick small">${C[c.pick].map((t) => `<button type="button" class="pk${(a.types || []).includes(t) ? ' on' : ''}" data-multi="collected.${c.id}.types" data-v="${esc(t)}">${esc(t)}</button>`).join('')}</div>`;
      if (a.v === 'yes' && c.id === 'advance') more = `<p class="hint">One week: <b id="advTotal">${money(totals(draft).total)}</b></p>`;
      if (a.v === 'yes' && c.meters) more = `<div class="three equal">${field('Gas reading', 'collected.meters.gas', { mode: 'numeric' })}${field('Electricity reading', 'collected.meters.elec', { mode: 'numeric' })}${field('Water reading', 'collected.meters.water', { mode: 'numeric' })}</div>`;
      if (a.v === 'no') more = field('What was agreed?', 'collected.' + c.id + '.note', { req: true, ph: 'e.g. Bringing it to the office by Friday' });
      return `<div class="collect">${yn(esc(c.text), 'collected.' + c.id + '.v', { field: 'collected.' + c.id })}${more}</div>`;
    }).join('');
    const extras = (draft.extras || []).map((x, i) => `<div class="extra" data-field="extras.${i}.title"><i class="tint teal">${I('clip')}</i><div>${field('Name in the pack', 'extras.' + i + '.title', { req: true })}<p class="hint">${esc(x.name)} · ${x.pages} page${x.pages === 1 ? '' : 's'}${x.forId ? ' · Linked to onboarding checklist' : ' · Attached as-is at the end of the pack'}</p></div><button class="round light" data-rmx="${i}" aria-label="Remove ${esc(x.title)}">${I('trash')}</button></div>`).join('');
    const parts = OPTIONAL.filter((o) => (o.when || (() => true))(draft)).map((o) => `<button type="button" class="tickrow${(draft.omit || {})[o.id] ? '' : ' on'}" data-omit="${o.id}" aria-pressed="${!(draft.omit || {})[o.id]}"><i class="box">${I('check')}</i><span>${esc(o.name)}${o.leaflets ? ' <em class="opt">' + leafletPages(o) + ' page' + (leafletPages(o) === 1 ? '' : 's') + '</em>' : ''}</span></button>`).join('');
    return card('In the signed pack', `<p class="hint">The sign-up record and the signed agreement are always included. Untick anything you don't need this time; the tenant won't be asked to sign for it.</p>${parts}`, { wide: true })
      + card('Given to the tenant', `<p class="hint">Shows which onboarding documents are already built into the pack and which ones need to be attached as a PDF (or handed over separately).</p>${given}`, { wide: true })
      + card('Extra documents', `<p class="hint">Any PDF added here is attached as-is at the end of the pack (with the sign-up reference and page number added in the footer).</p>${extras}<button class="btn small alt with-icon" id="addExtra">${I('plus')}Add a PDF</button>`, { wide: true, id: 'extrasCard' })
      + card('Keys', `<div class="two">${field('Number of keys given', 'keys.count', { mode: 'numeric', req: true })}${field('What they open', 'keys.desc', { req: true, ph: 'e.g. Front door x2, window x1, fob' })}</div>`, { wide: true })
      + card('Collected from the tenant', '<p class="hint">Check the originals and copy them as usual. ID is not photographed on this tablet.</p>' + collected, { wide: true });
  }

  function wireDocs() {
    on('addExtra', () => { haptic(); B.pickPdf('extras/' + draft.id + '_' + Date.now() + '.pdf'); });
    root.querySelectorAll('[data-attach]').forEach((b) => {
      b.onclick = () => { haptic(); B.pickPdf('extras/for_' + b.dataset.attach + '_' + draft.id + '_' + Date.now() + '.pdf'); };
    });
    root.querySelectorAll('[data-rmx]').forEach((b) => {
      b.onclick = () => confirmBox('Remove this document?', 'It will be taken out of the pack.', 'Remove', () => {
        const [x] = draft.extras.splice(+b.dataset.rmx, 1);
        B.remove(x.file);
        changed();
        renderKeep();
      }, true);
    });
    root.querySelectorAll('[data-omit]').forEach((b) => {
      b.onclick = () => {
        haptic();
        draft.omit = draft.omit || {};
        draft.omit[b.dataset.omit] = !draft.omit[b.dataset.omit];
        // Ticks for a part that is no longer in the pack don't apply
        draft.decl.forEach((x) => {
          if (!x) return;
          if (!included(draft, 'data')) { delete x.data; delete x.object; }
          if (!included(draft, 'gna')) delete x.gna;
          if (!included(draft, 'payment')) delete x.paylandlord;
          if (!included(draft, 'mandate')) delete x.mandate;
        });
        changed();
        renderKeep();
      };
    });
  }

  // Step 6: repairs, portal and settling in
  function stepPortal() {
    const st = draft.portal.status;
    const ref = draft.tenancy.tenantRef;
    return card('Repairs', `<p class="muted" style="margin-bottom:10px">Non-urgent repairs should be reported on the MyTenancy portal, where the tenant can follow progress. Emergencies (no heating or hot water, leaks, unsafe electrics, no way in) by phone on ${esc(C.ORG.phone)}.</p>
        ${tick('I have shown the tenant how to report a repair on MyTenancy', 'portal.shown')}`, { wide: true })
      + card('MyTenancy portal', `<p class="muted" style="margin-bottom:10px">${esc(C.PORTAL)}. Registering needs the tenant key, which Pyramid G2 creates when the tenancy is set up.</p>
        ${chips('', 'portal.status', [{ v: 'now', t: 'Registered today' }, { v: 'later', t: 'Key to follow' }, { v: 'help', t: 'Needs help / can\'t use it' }])}
        ${st === 'now' && !ref ? '<p class="tip">' + I('alert') + '<span>Add the Pyramid tenant reference on the Property step, so the office can match the account.</span></p>' : ''}
        ${st === 'later' ? field('Send the key to (email or mobile)', 'portal.sendTo', { wide: true, hint: 'The office will send the key once the tenancy is set up in Pyramid G2.' }) : ''}
        ${st === 'help' ? '<p class="tip">' + I('phone') + '<span>The office can report repairs for them. Note what help they need below.</span></p>' : ''}`, { wide: true })
      + card('Settling-in visit', `<div class="two">${field('Visit date (about 4 weeks after sign-up)', 'visitDate', { type: 'date', req: true, min: isoDay(new Date()) })}</div>
        <p class="hint">At the visit: check for HB/UC letters, that ineligible service charge is being paid, and that they have logged in to MyTenancy.</p>`, { wide: true })
      + card('Notes', field('Anything else for the office', 'notes', { type: 'textarea', wide: true }), { wide: true });
  }

  // Step 7: declarations and signatures
  function stepSign() {
    const before = problems(draft).filter((p) => p.step !== 'sign');
    if (before.length) {
      const by = STEPS.filter((s) => before.some((p) => p.step === s.id));
      return card('Finish the other steps first', `<p class="muted">Signatures come last, so the tenant signs the final details.</p><ul class="issue-list">${by.map((s) => `<li><button class="link" data-go="${s.id}" style="padding:4px 0;min-height:36px">${esc(s.title)}</button>: ${before.filter((p) => p.step === s.id).map((p) => esc(p.why)).slice(0, 3).join('; ')}${before.filter((p) => p.step === s.id).length > 3 ? '...' : ''}</li>`).join('')}</ul>`, { wide: true });
    }
    const m = totals(draft);
    const docs = [(draft.kind === 'licence' ? 'Licence' : 'Tenancy agreement') + (draft.agreement ? ' (' + draft.agreement.pages + ' pages)' : ''), ...partsIn(draft), ...(draft.extras || []).map((x) => x.title)];
    const summary = `<div class="sum"><span>Property</span><b>${esc(draft.property.address)}</b><span>Starts</span><b>${showDay(draft.tenancy.start)}</b><span>Weekly rent</span><b>${money(m.total)}</b><span>Documents</span><b>${esc(docs.join(', '))}</b></div>`;
    const tenants = draft.tenants.map((t, i) => {
      const s = draft.sig.tenants[i];
      const decls = declsFor(draft).map((x) => tick(esc(x.text) + (x.req ? '' : ' <em class="opt">optional</em>'), 'decl.' + i + '.' + x.id)).join('');
      return card(esc(t.name) + ' <span class="who">Tenant' + (draft.tenants.length > 1 ? ' ' + (i + 1) : '') + '</span>', `<p class="hint">Tap "Sign as ${esc(t.name.split(' ')[0])}" and hand the tablet over: they see each statement in large print, tick it, then sign and initial.</p>${decls}
        <div class="sigrow" data-field="sig.${i}">${s ? `<img src="${s.sig}" alt="Signature of ${esc(t.name)}"><img class="ini" src="${s.initials}" alt="Initials"><div><b>Signed</b><span>${esc(s.at)}</span><button class="link" data-sign="${i}">Sign again</button></div>`
          : `<button class="btn primary with-icon" data-sign="${i}">${I('pen')}Sign as ${esc(t.name.split(' ')[0])}</button>`}</div>`, { wide: true });
    }).join('');
    const o = draft.sig.officer;
    const officer = card('Signed for Oakridge Housing <span class="who">' + esc(draft.officer) + '</span>', `<p class="hint">You sign the agreement and sign-up record on behalf of Oakridge Housing${usesBenefit(draft) ? ', and the landlord declaration on the pay to landlord form' : ''}.</p>
      <div class="sigrow" data-field="sig.officer">${o ? `<img src="${o.sig}" alt="Your signature"><div><b>Signed</b><span>${esc(o.at)}</span><button class="link" data-sign="officer">Sign again</button></div>`
        : `<button class="btn primary with-icon" data-sign="officer">${I('pen')}Sign as ${esc(draft.officer.split(' ')[0])}</button>`}</div>`, { wide: true });
    const g = draft.sig.manager;
    const manager = card('Manager\'s countersignature <span class="who">optional</span>', `<p class="hint">If a manager is here, they can countersign the sign-up record now. If not, leave this: once the pack is created, "Manager countersigns" under Past sign-ups adds their signature to it later.</p>
      ${g ? `<div class="sigrow"><img src="${g.sig}" alt="Manager's signature"><div><b>${esc(g.name)}</b><span>${esc(g.at)}</span><button class="link" id="mgrRemove">Remove</button></div></div>`
        : `<div class="two"><div class="fld"><label for="mgrName">Manager's name</label><input type="text" id="mgrName" autocomplete="off" value="${esc(draft.managerName || '')}"></div></div>
        <div class="sigrow"><button class="btn alt with-icon" id="mgrSign">${I('pen')}Manager signs</button></div>`}`, { wide: true });
    return card('What is being signed', summary, { wide: true }) + tenants + officer + manager;
  }
  function wireSign() {
    // The manager's name is not part of what the tenant signed, so typing it does not clear signatures
    const mgr = document.getElementById('mgrName');
    if (mgr) mgr.oninput = () => { draft.managerName = mgr.value; saveDraft(); };
    on('mgrSign', () => {
      haptic();
      const name = (draft.managerName || '').trim();
      if (!name) return toast('Enter the manager\'s name first');
      if (!draft.sig.officer) return toast('The tenant and you sign first, then the manager');
      signPad(name, false, (sig) => { draft.sig.manager = { sig, at: stamp(), name }; saveDraft(true); renderKeep(); });
    });
    on('mgrRemove', () => { draft.sig.manager = null; saveDraft(true); renderKeep(); });
    root.querySelectorAll('[data-tick^="decl."]').forEach((b) => {
      b.onclick = () => {
        haptic();
        const path = b.dataset.tick, i = +path.split('.')[1];
        set(path, !getPath(draft, path));
        if (draft.sig.tenants[i]) { draft.sig.tenants[i] = null; toast('Changed after signing, so please sign again'); saveDraft(); }
        renderKeep();
      };
    });
    root.querySelectorAll('[data-sign]').forEach((b) => {
      b.onclick = () => {
        haptic();
        const who = b.dataset.sign;
        if (who === 'officer' && draft.sig.manager) draft.sig.manager = null; // the manager countersigns last
        if (who !== 'officer') return tenantFlow(+who);
        if (draft.sig.tenants.filter(Boolean).length < draft.tenants.length) return toast('The tenant signs first, then you');
        signPad(draft.officer, false, (sig) => { draft.sig.officer = { sig, at: stamp() }; saveDraft(true); renderKeep(); });
      };
    });
  }
  const stamp = () => { const d = new Date(); return fmtDate(d) + ' at ' + fmtTime(d); };

  // The tenant's own screen: each declaration in large print to tick, then the signature and initials pads.
  function tenantFlow(i) {
    const t = draft.tenants[i];
    const decls = declsFor(draft);
    if (!draft.decl[i]) draft.decl[i] = {};
    const mine = draft.decl[i];
    modalEl.innerHTML = `<div class="scrim sign-scrim"><div class="dialog sign-dialog tenant-flow" role="dialog" aria-modal="true">
      <div class="eyebrow">${esc(draft.property.address)}</div><h3>${esc(t.name)}</h3>
      <p>Please read each statement. Tick it if you agree, then sign and add your initials at the bottom.</p>
      ${decls.map((x) => `<button type="button" class="tickrow big${mine[x.id] ? ' on' : ''}" data-ftick="${x.id}" aria-pressed="${!!mine[x.id]}"><i class="box">${I('check')}</i><span>${esc(x.text)}${x.req ? '' : ' <em class="opt">optional</em>'}</span></button>`).join('')}
      <div class="sig-pads">
        <div><label>Your signature</label><p class="hint">Sign in the box with a finger or stylus.</p>
          <canvas class="sig" id="padSig" width="1000" height="366" aria-label="Signature pad"></canvas></div>
        <div><label>Your initials</label><p class="hint">These go on every page of the agreement.</p>
          <canvas class="sig ini" id="padIni" width="500" height="250" aria-label="Initials pad"></canvas></div>
      </div>
      <div class="sign-actions"><button class="btn alt" id="m-clear">Clear</button><button class="btn alt" id="m-no">Cancel</button><button class="btn primary" id="m-ok">Done</button></div></div></div>`;
    const pads = [setupPad(document.getElementById('padSig')), setupPad(document.getElementById('padIni'))];
    modalEl.querySelectorAll('[data-ftick]').forEach((b) => {
      b.onclick = () => {
        haptic();
        mine[b.dataset.ftick] = !mine[b.dataset.ftick];
        b.classList.toggle('on', !!mine[b.dataset.ftick]);
        b.setAttribute('aria-pressed', String(!!mine[b.dataset.ftick]));
        saveDraft();
      };
    });
    document.getElementById('m-no').onclick = () => { modalEl.innerHTML = ''; renderKeep(); };
    document.getElementById('m-clear').onclick = () => pads.forEach((p) => p.clear());
    document.getElementById('m-ok').onclick = () => {
      const missing = decls.filter((x) => x.req && !mine[x.id]);
      if (missing.length) {
        const el = modalEl.querySelector(`[data-ftick="${missing[0].id}"]`);
        if (el) { el.scrollIntoView({ block: 'center' }); el.classList.remove('flagged'); void el.offsetWidth; el.classList.add('flagged'); }
        return toast('Please tick each line before signing');
      }
      if (!pads[0].signed()) return toast('Please sign in the box');
      if (!pads[1].signed()) return toast('Please add initials');
      draft.sig.tenants[i] = { sig: pads[0].png(), initials: pads[1].png(), at: stamp() };
      modalEl.innerHTML = '';
      haptic();
      saveDraft(true);
      renderKeep();
    };
  }

  // Full-screen signing, so the signature isn't cramped. Fixed drawing size keeps it undistorted if the tablet is rotated.
  function signPad(name, withInitials, done) {
    modalEl.innerHTML = `<div class="scrim sign-scrim"><div class="dialog sign-dialog" role="dialog" aria-modal="true">
      <h3>${esc(name)}</h3><p>Sign in the box with a finger or stylus.</p>
      <div class="sig-pads">
        <div><canvas class="sig" id="padSig" width="1000" height="366" aria-label="Signature pad"></canvas></div>
        ${withInitials ? '<div><label>Initials</label><p class="hint">These go on every page of the agreement.</p><canvas class="sig ini" id="padIni" width="500" height="250" aria-label="Initials pad"></canvas></div>' : ''}
      </div>
      <div class="sign-actions"><button class="btn alt" id="m-clear">Clear</button><button class="btn alt" id="m-no">Cancel</button><button class="btn primary" id="m-ok">Done</button></div></div></div>`;
    const pads = [setupPad(document.getElementById('padSig'))];
    if (withInitials) pads.push(setupPad(document.getElementById('padIni')));
    document.getElementById('m-no').onclick = () => { modalEl.innerHTML = ''; };
    document.getElementById('m-clear').onclick = () => pads.forEach((p) => p.clear());
    document.getElementById('m-ok').onclick = () => {
      if (!pads[0].signed()) return toast('Please sign in the box');
      if (withInitials && !pads[1].signed()) return toast('Please add initials');
      const out = pads.map((p) => p.png());
      modalEl.innerHTML = '';
      haptic();
      done(out[0], out[1]);
    };
  }
  function setupPad(cv) {
    const ctx = cv.getContext('2d');
    const clear = () => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); strokes = 0; };
    let drawing = false, strokes = 0;
    clear();
    ctx.lineWidth = cv.width > 600 ? 5 : 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#102040';
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
    cv.onpointerdown = (e) => { drawing = true; cv.setPointerCapture(e.pointerId); const [x, y] = pos(e); ctx.beginPath(); ctx.moveTo(x, y); };
    cv.onpointermove = (e) => { if (!drawing) return; const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); strokes++; };
    cv.onpointerup = cv.onpointercancel = () => { drawing = false; };
    // A tap or a tiny scribble isn't a signature
    return { clear, signed: () => strokes > 8, png: () => cv.toDataURL('image/png') };
  }

  // ---------- finish ----------
  async function finish() {
    const p = problems(draft);
    if (p.length) {
      const first = p[0];
      toast(p.length + ' thing' + (p.length > 1 ? 's' : '') + ' still to do: ' + first.why);
      if (first.step !== state.step) go('step', { step: first.step, flag: first.field }); else flag(first.field);
      return;
    }
    busy('Creating the sign-up pack...');
    await paint();
    const d = draft;
    try {
      d.finishedAt = new Date().toISOString();
      if (isStd(d)) await prepareStd(d, true); // filled in again now, so it carries the signatures and any late changes
      const res = await window.buildPack(d, packHelpers);
      d.pdf = 'packs/' + d.id + '.pdf';
      d.packPages = res.pages;
      d.agreementSha256 = res.sha256 || '';
      if (!writeBase64Chunks(d.pdf, res.base64)) throw new Error('save failed');
      // Written last, so a failure above leaves the draft safe to try again
      if (!writeJson('signups/' + d.id + '.json', d)) throw new Error('save failed');
      B.remove(d.agreement.file); // the agreement and extras are now inside the pack
      (d.extras || []).forEach((x) => B.remove(x.file));
      B.remove(DRAFT);
      draft = null;
      modalEl.innerHTML = '';
      go('done', { id: d.id });
    } catch (e) {
      delete d.finishedAt;
      saveDraft(true);
      modalEl.innerHTML = '';
      confirmBox('The pack could not be created', 'Nothing has been lost. Please try again. (' + e.message + ')', 'OK', () => {});
    }
  }
  const packHelpers = { leafletsIn, isAuto, included, givenRows, totals, money, showDay, usesBenefit, isHostel, tenantNames, declsFor, readBase64: (f) => B.readBase64(f), fmtDate, fmtTime, fmtSort: FMT.sort };
  window.__packHelpers = packHelpers; // for the tests

  // ---------- sending ----------
  const packName = (s) => (tenantNames(s) + ' ' + s.property.address).replace(/[\\/:*?"<>|]/g, '-').slice(0, 90) + ' Sign-up ' + fmtDate(new Date(s.finishedAt)) + '.pdf';
  function officeBody(s) {
    const m = totals(s);
    const no = C.COLLECTED.filter((c) => (s.collected[c.id] || {}).v === 'no');
    const notGiven = givenRows(s).filter((g) => !isAuto(s, g) && s.given[g.id] === 'no' && !(s.extras || []).some((x) => x.forId === g.id));
    const actions = [];
    if (!s.tenancy.tenantRef) actions.push('- Set up the tenancy in Pyramid G2');
    if (s.portal.status === 'later') actions.push('- Send MyTenancy portal key to ' + (s.portal.sendTo || 'the tenant'));
    if (!s.sig.manager) actions.push('- Manager to countersign the sign-up record');
    if (s.payment.method === 'Standing order' && s.payment.soNow === 'no') actions.push('- Check proof of standing order within 24 hours');
    if (usesBenefit(s) && s.payment.claim === 'no') actions.push('- Follow up on ' + s.payment.method + ' claim');
    if (no.length) actions.push('- Collect outstanding documents (' + no.length + ' item' + (no.length > 1 ? 's' : '') + ' below)');

    const contacts = s.tenants.map((t) => t.name + ': ' + [t.phone, t.noEmail ? 'no email' : t.email].filter(Boolean).join(', ')).join(' | ');
    const lines = [
      'Hi,', '',
      'Please find attached the signed tenancy sign-up pack (' + (s.packPages || '') + ' pages) for ' + tenantNames(s) + ' at ' + s.property.address + (s.property.postcode ? ', ' + s.property.postcode : '') + '.'
    ];
    if (actions.length) lines.push('', 'ACTION NEEDED', ...actions);
    lines.push(
      '', 'TENANCY & PROPERTY',
      'Property: ' + s.property.address + (s.property.postcode ? ', ' + s.property.postcode : '') + (s.property.key ? ' (Key: ' + s.property.key + ')' : ''),
      'Tenant(s): ' + contacts,
      'Tenancy start: ' + showDay(s.tenancy.start),
      'Type of tenancy: ' + (s.tenancy.type || 'not recorded'),
      'Agreement: ' + (s.kind === 'licence' ? 'Licence' : 'Assured Shorthold Tenancy'),
      'Pyramid tenant reference: ' + (s.tenancy.tenantRef || 'not set up yet'),
      '', 'RENT & PAYMENT',
      'Weekly rent: ' + money(m.total) + ' (net ' + money(m.net) + ', service charge ' + money(m.service) + (m.other ? ', other ' + money(m.other) : '') + (s.rent.ineligible ? ', ineligible service charge ' + money(+s.rent.ineligible) : '') + ')',
      'Payment: ' + (s.payment.method === 'Other' ? s.payment.other : s.payment.method) + (s.payment.method === 'Standing order' && s.payment.soNow === 'no' ? ' (not set up yet: tenant to show proof within 24 hours)' : '') + (usesBenefit(s) ? ' (claim made: ' + (s.payment.claim || 'not recorded') + ')' : '') + (included(s, 'mandate') ? '. Signed standing order mandate in the pack' : ''),
      '', 'PORTAL, VISIT & SIGN-OFF',
      'MyTenancy: ' + ({ now: 'registered today', later: 'KEY TO SEND to ' + (s.portal.sendTo || 'the tenant') + ' once the tenancy is set up in Pyramid G2', help: 'needs help using the portal' })[s.portal.status],
      'Settling-in visit: ' + showDay(s.visitDate),
      'Countersigned by manager: ' + (s.sig.manager ? s.sig.manager.name + ', ' + s.sig.manager.at : 'not yet'),
      'Reference: ' + s.ref
    );
    if (no.length) lines.push('', 'Still to collect:', ...no.map((c) => '- ' + c.text + ': ' + s.collected[c.id].note));
    if (notGiven.length) lines.push('', 'Not given:', ...notGiven.map((g) => '- ' + g.text));
    if ((s.extras || []).length) lines.push('', 'Attached in pack: ' + s.extras.map((x) => x.title + ' (' + x.pages + 'p)').join(', '));
    if (s.notes.trim()) lines.push('', 'Notes: ' + s.notes.trim());
    lines.push('', 'Kind regards,', s.officer, s.officerTitle);
    return lines.join('\n');
  }
  function tenantBody(s) {
    const m = totals(s);
    const no = C.COLLECTED.filter((c) => (s.collected[c.id] || {}).v === 'no');
    const lines = [
      'Dear ' + s.tenants.map((t) => t.name.split(' ')[0]).join(' and ') + ',', '',
      'Welcome to your new home at ' + s.property.address + (s.property.postcode ? ', ' + s.property.postcode : '') + '. Attached is your signed tenancy sign-up pack for your records. Please keep it safe.', '',
      'KEY DETAILS',
      '- Tenancy start date: ' + showDay(s.tenancy.start),
      '- Total weekly rent: ' + money(m.total) + (s.rent.ineligible ? ' (includes ' + money(+s.rent.ineligible) + ' weekly ineligible service charge you pay directly)' : ''),
      '- Payment method: ' + (s.payment.method === 'Other' ? s.payment.other : s.payment.method),
      '- Settling-in visit: ' + showDay(s.visitDate)
    ];
    if (included(s, 'mandate')) {
      lines.push('- Bank details for standing order payments: ' + C.BANK.account + ' | Sort code: ' + C.BANK.sort + ' | Account: ' + C.BANK.number + (s.tenancy.tenantRef ? ' | Ref: ' + s.tenancy.tenantRef : ''));
    }
    if (no.length) {
      lines.push('', 'DOCUMENTS TO PROVIDE', ...no.map((c) => '- ' + c.text + ' (' + s.collected[c.id].note + ')'));
    }
    lines.push(
      '', 'REPAIRS & MYTENANCY PORTAL',
      'Report non-urgent repairs online at ' + C.PORTAL + ' (MyTenancy). For emergency repairs (no heating or hot water, serious leaks, unsafe electrics), call us on ' + C.ORG.phone + '.',
      s.portal.status === 'later' ? 'We will send your MyTenancy tenant key to ' + (s.portal.sendTo || 'you') + ' shortly so you can register.' : '',
      '', 'Kind regards,', s.officer, s.officerTitle, 'Oakridge Housing', s.officerEmail + (s.officerPhone ? ' | ' + s.officerPhone : '')
    );
    return lines.filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n');
  }
  function canEmailTenant(s) { return s.emailConsent && s.tenants.some((t) => !t.noEmail && t.email); }
  function sendOffice(s) {
    haptic();
    B.emailFile(s.pdf, packName(s), 'application/pdf', C.OFFICE_TO, s.officerEmail, 'Sign-up pack: ' + tenantNames(s) + ', ' + s.property.address + ' (' + s.ref + ')', officeBody(s));
    if (!s.sentOffice) { s.sentOffice = new Date().toISOString(); writeJson('signups/' + s.id + '.json', s); }
  }
  function sendTenant(s) {
    haptic();
    if (!canEmailTenant(s)) return toast('The tenant did not agree to email, so give them a printed copy');
    const to = s.tenants.filter((t) => !t.noEmail && t.email).map((t) => t.email.trim());
    B.emailFile(s.pdf, 'Your tenancy documents - Oakridge Housing.pdf', 'application/pdf', to.join(','), '', 'Your tenancy documents - ' + s.property.address, tenantBody(s));
    if (!s.sentTenant) { s.sentTenant = new Date().toISOString(); writeJson('signups/' + s.id + '.json', s); }
  }

  function sendButtons(s) {
    const emailKind = state.emailPreview || 'office';
    const previewBody = emailKind === 'tenant' ? tenantBody(s) : officeBody(s);
    const previewTo = emailKind === 'tenant' ? (s.tenants.filter((t) => !t.noEmail && t.email).map((t) => t.email.trim()).join(', ') || 'No tenant email') : C.OFFICE_TO;
    return `<button class="btn primary big with-icon" id="sendOffice">${I('send')}Send to the office${s.sentOffice ? ' again' : ''}</button>
      <button class="btn alt with-icon" id="sendTenant"${canEmailTenant(s) ? '' : ' disabled'}>${I('mail')}${canEmailTenant(s) ? 'Email to the tenant' + (s.sentTenant ? ' again' : '') : 'Tenant copy: print it (no email consent)'}</button>
      <div class="two"><button class="btn alt with-icon" id="viewPdf">${I('eye')}View the pack</button><button class="btn alt with-icon" id="sharePdf">${I('clip')}Share or print PDF</button></div>
      ${s.sig.manager ? `<p class="tip">${I('check')}<span>Countersigned by ${esc(s.sig.manager.name)}, ${esc(s.sig.manager.at)}.</span></p>`
        : s.managerBox ? `<button class="btn alt with-icon" id="mgrCounter">${I('pen')}Manager countersigns</button>` : ''}
      <div class="email-card">
        <div class="email-head"><b>Email preview</b><div class="chips"><button type="button" class="chip${emailKind === 'office' ? ' on' : ''}" data-eprev="office">Office email</button><button type="button" class="chip${emailKind === 'tenant' ? ' on' : ''}" data-eprev="tenant">Tenant email</button></div></div>
        <p class="muted" style="margin-bottom:6px"><b>To:</b> ${esc(previewTo)}</p>
        <pre>${esc(previewBody)}</pre>
      </div>`;
  }
  function wireSend(s, from) {
    on('sendOffice', () => { sendOffice(s); toast('Choose your email app'); setTimeout(renderKeep, 600); });
    on('sendTenant', () => { sendTenant(s); toast('Choose your email app'); setTimeout(renderKeep, 600); });
    on('sharePdf', () => { haptic(); B.shareFile(s.pdf, packName(s), 'application/pdf'); });
    on('viewPdf', () => go('viewer', { file: s.pdf, title: tenantNames(s), sub: 'Sign-up pack, ' + s.packPages + ' pages', from, back: { id: s.id, again: true } }));
    on('mgrCounter', () => managerCountersign(s));
    root.querySelectorAll('[data-eprev]').forEach((b) => {
      b.onclick = () => { state.emailPreview = b.dataset.eprev; renderKeep(); };
    });
  }

  // ---------- manager's countersignature after the pack is made ----------
  function managerCountersign(s) {
    modalEl.innerHTML = `<div class="scrim"><div class="dialog" role="dialog" aria-modal="true"><h3>Manager's countersignature</h3>
      <p>Confirms the sign-up process was followed. The signature goes in the countersignature box on the sign-up record in the pack${s.sentOffice ? ', so send the pack to the office again afterwards' : ''}.</p>
      <label for="mgrName">Manager's name</label><input type="text" id="mgrName" autocomplete="off" value="${esc(s.managerName || '')}">
      <button class="btn primary" id="m-ok">Sign</button><button class="btn alt" id="m-no">Cancel</button></div></div>`;
    document.getElementById('m-no').onclick = () => { modalEl.innerHTML = ''; };
    document.getElementById('m-ok').onclick = () => {
      const name = document.getElementById('mgrName').value.trim();
      if (!name) return toast('Enter the manager\'s name');
      signPad(name, false, async (sig) => {
        busy('Adding the countersignature to the pack...');
        await paint();
        try {
          await stampManager(s, name, sig);
          modalEl.innerHTML = '';
          toast('Countersigned');
          renderKeep();
        } catch (e) {
          modalEl.innerHTML = '';
          confirmBox('Could not countersign', 'The pack has not been changed. (' + e.message + ')', 'OK', () => {});
        }
      });
    };
  }
  // Draws the signature, name and date into the box the pack left blank, and saves the pack again
  async function stampManager(s, name, sig) {
    const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
    const bytes = b64ToBytes(B.readBase64(s.pdf) || '');
    if (!bytes.length) throw new Error('the pack PDF is missing from this tablet');
    const pdf = await PDFDocument.load(bytes);
    const box = s.managerBox, k = 72 / 25.4; // the box is recorded in mm from the top left
    const page = pdf.getPages()[box.page];
    if (!page) throw new Error('the countersignature box was not found in the pack');
    const H = page.getHeight();
    const img = await pdf.embedPng(sig);
    const w = Math.min(box.w - 2, 55) * k, hgt = w * 366 / 1000;
    const at = stamp();
    page.drawRectangle({ x: box.x * k, y: H - (box.y + 33.5) * k, width: box.w * k, height: 9 * k, color: rgb(1, 1, 1) }); // over the "Date:" line
    page.drawImage(img, { x: (box.x + 1) * k, y: H - (box.y + 2.5) * k - hgt, width: w, height: hgt });
    page.drawText(ascii(name), { x: box.x * k, y: H - (box.y + 28) * k, size: 9, font: await pdf.embedFont(StandardFonts.HelveticaBold), color: rgb(0.11, 0.145, 0.19) });
    page.drawText('Countersigned ' + at, { x: box.x * k, y: H - (box.y + 32) * k, size: 8, font: await pdf.embedFont(StandardFonts.Helvetica), color: rgb(0.36, 0.42, 0.48) });
    const b64 = await pdf.saveAsBase64();
    if (!writeBase64Chunks(s.pdf, b64)) throw new Error('the pack could not be saved');
    s.sig.manager = { sig, at, name };
    s.managerName = name;
    if (!writeJson('signups/' + s.id + '.json', s)) throw new Error('the sign-up could not be saved');
  }

  function done() {
    const s = readJson('signups/' + state.id + '.json');
    const no = C.COLLECTED.filter((c) => (s.collected[c.id] || {}).v === 'no');
    shell('Pack ready', tenantNames(s), false, `<main><div class="finish-layout"><div>
      <div class="card"><div class="success"><svg class="tick" viewBox="0 0 100 100" aria-hidden="true"><circle class="halo" cx="50" cy="50" r="50"/><circle cx="50" cy="50" r="38"/><path d="M33 52l12 12 23-26"/></svg>
      <h3>Signed and sealed</h3><p>${esc(s.property.address)}. ${s.packPages} page pack, ref ${esc(s.ref)}.</p></div>
      ${no.length ? `<div class="notice">${I('alert')}<div><b>Still to collect</b><ul>${no.map((c) => '<li>' + esc(c.text) + ': ' + esc(s.collected[c.id].note) + '</li>').join('')}</ul></div></div>` : ''}
      ${s.portal.status === 'later' ? `<p class="tip">${I('key')}<span>The office email asks for the MyTenancy key to be sent to ${esc(s.portal.sendTo || 'the tenant')} once the tenancy is in Pyramid G2.</span></p>` : ''}
      <button class="btn alt" id="home">Back to home</button>
      <p class="tip">${I('shield')}<span>Once the office has the pack, delete it from this tablet under Past sign-ups.</span></p></div></div>
      <div>${sendButtons(s)}</div></div></main>`);
    wireSend(s, 'done');
    on('home', () => go('home'));
    if (!state.again) { haptic(); if (!calm) setTimeout(confetti, 300); }
  }
  function confetti() {
    const cv = document.createElement('canvas');
    cv.id = 'confetti';
    cv.width = window.innerWidth;
    cv.height = window.innerHeight;
    document.body.appendChild(cv);
    const x = cv.getContext('2d');
    const colours = ['#f2863f', '#2563eb', '#15803d', '#6d4ae8', '#0b1b33', '#ffc857'];
    const bits = Array.from({ length: 90 }, () => ({
      x: cv.width / 2, y: cv.height * 0.26, r: 3 + Math.random() * 4, c: colours[Math.floor(Math.random() * colours.length)],
      vx: (Math.random() - 0.5) * 13, vy: -4 - Math.random() * 9, spin: Math.random() * 6, vs: (Math.random() - 0.5) * 0.4
    }));
    const t0 = performance.now();
    (function frame(t) {
      const age = t - t0;
      x.clearRect(0, 0, cv.width, cv.height);
      x.globalAlpha = Math.max(0, 1 - age / 1900);
      bits.forEach((b) => {
        b.vy += 0.26; b.vx *= 0.99; b.x += b.vx; b.y += b.vy; b.spin += b.vs;
        x.save(); x.translate(b.x, b.y); x.rotate(b.spin); x.fillStyle = b.c;
        x.fillRect(-b.r, -b.r / 2, b.r * 2, b.r); x.restore();
      });
      if (age < 1900) requestAnimationFrame(frame); else cv.remove();
    })(t0);
  }

  // ---------- PDF viewer ----------
  function viewer() {
    const n = B.pdfPageCount(state.file);
    const zooms = [100, 150, 200];
    shell(state.title, state.sub, true, `<main class="viewer-main">
      ${n ? `<div class="chips zoom">${zooms.map((z) => `<button class="chip${z === 100 ? ' on' : ''}" data-zoom="${z}">${z}%</button>`).join('')}</div>
      <div class="pages" id="pages">${Array.from({ length: n }, (_, k) => `<div class="pdf-page" id="pg-${k}" data-k="${k}"><div class="spinner"></div></div>`).join('')}</div>`
      : `<div class="empty"><i class="tint red">${I('alert')}</i><b>The PDF could not be opened</b><span>It may be missing from this tablet.</span></div>`}</main>`);
    root.querySelectorAll('[data-zoom]').forEach((b) => {
      b.onclick = () => {
        root.querySelectorAll('[data-zoom]').forEach((x) => x.classList.toggle('on', x === b));
        document.getElementById('pages').style.setProperty('--zoom', b.dataset.zoom + '%');
        haptic();
      };
    });
    const pages = document.getElementById('pages');
    if (!pages) return;
    // Pages are drawn as they come into view (plus a screen or two ahead), so a long agreement opens at once
    const done_ = new Set(), queue = [];
    let running = false;
    const draw = (k) => {
      const b64 = B.pdfPage(state.file, k, 1400);
      const el = document.getElementById('pg-' + k);
      if (el) el.innerHTML = b64 ? `<img alt="Page ${k + 1} of ${n}" src="data:image/jpeg;base64,${b64}">` : `<p class="muted" style="padding:24px">Page ${k + 1} could not be shown.</p>`;
    };
    const pump = async () => {
      if (running) return;
      running = true;
      while (queue.length) {
        const k = queue.shift();
        await paint();
        if (document.getElementById('pages') !== pages) return;
        draw(k);
      }
      running = false;
    };
    const want = (k) => { if (!done_.has(k)) { done_.add(k); queue.push(k); } pump(); };
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) want(+e.target.dataset.k); }), { rootMargin: '150% 0px' });
      pages.querySelectorAll('.pdf-page').forEach((el) => io.observe(el));
    } else for (let k = 0; k < n; k++) want(k);
  }

  // ---------- past sign-ups ----------
  function history() {
    const list = finals();
    const old = list.filter((s) => s.sentOffice && Date.now() - new Date(s.finishedAt).getTime() > 30 * 864e5);
    shell('Past sign-ups', list.length + ' on this tablet', true, `<main>
      ${old.length ? `<div class="notice soft">${I('shield')}<div><b>${old.length} sent sign-up${old.length > 1 ? 's are' : ' is'} over 30 days old.</b> The office has ${old.length > 1 ? 'them' : 'it'}, so ${old.length > 1 ? 'they' : 'it'} can come off this tablet.<button class="btn small danger" id="purge">Delete ${old.length > 1 ? 'them' : 'it'}</button></div></div>` : ''}
      ${list.length ? `<div class="history-tools"><div class="search">${I('search')}<input type="text" id="search" placeholder="Name, address, date or reference" autocomplete="off" aria-label="Find a sign-up"></div>
      <div class="chips"><button class="chip on" data-show="all">All</button><button class="chip" data-show="unsent">Not sent to office</button></div></div>` : ''}
      <div class="grid-list" id="list">${list.map(rowHtml).join('') || `<div class="empty"><i class="tint">${I('pen')}</i><b>No sign-ups on this tablet</b><span>Finished sign-ups show up here.</span></div>`}</div>
      <p class="muted" id="noMatch" hidden style="text-align:center;margin-top:14px">No sign-ups match.</p></main>`);
    let show = 'all';
    const filter = () => {
      const q = (document.getElementById('search') || { value: '' }).value.toLowerCase().replace(/\s+/g, '');
      let n = 0;
      root.querySelectorAll('[data-r]').forEach((b) => {
        const hit = b.dataset.s.includes(q) && (show === 'all' || b.dataset.unsent === '1');
        b.hidden = !hit;
        if (hit) n++;
      });
      const nm = document.getElementById('noMatch');
      if (nm) nm.hidden = n > 0 || !list.length;
    };
    const search = document.getElementById('search');
    if (search) search.oninput = filter;
    root.querySelectorAll('[data-show]').forEach((c) => { c.onclick = () => { show = c.dataset.show; root.querySelectorAll('[data-show]').forEach((x) => x.classList.toggle('on', x === c)); filter(); }; });
    root.querySelectorAll('[data-r]').forEach((b) => { b.onclick = () => go('record', { id: b.dataset.r }); });
    on('purge', () => confirmBox('Delete ' + old.length + ' old sign-up' + (old.length > 1 ? 's' : '') + '?', 'They were sent to the office over 30 days ago. They will be removed from this tablet.', 'Delete', () => { old.forEach(removeSignup); renderKeep(); toast('Deleted'); }, true));
  }
  function removeSignup(s) { B.remove(s.pdf); B.remove('signups/' + s.id + '.json'); }
  function record() {
    const s = readJson('signups/' + state.id + '.json');
    if (!s) return go('history');
    const m = totals(s);
    const no = C.COLLECTED.filter((c) => (s.collected[c.id] || {}).v === 'no');
    const row = (k, v) => `<span>${k}</span><b>${esc(v)}</b>`;
    shell(tenantNames(s), s.property.address, true, `<main><div class="finish-layout"><div>
      <div class="card"><div class="sum">${row('Reference', s.ref)}${row('Signed', fmtDate(new Date(s.finishedAt)) + ' at ' + fmtTime(new Date(s.finishedAt)))}${row('Tenancy start', showDay(s.tenancy.start))}${row('Weekly rent', money(m.total))}${row('Payment', s.payment.method)}${row('Portal', ({ now: 'Registered', later: 'Key to send (' + (s.portal.sendTo || 'tenant') + ')', help: 'Needs help' })[s.portal.status])}${row('Settling-in visit', showDay(s.visitDate))}${row('Sent to office', s.sentOffice ? fmtDate(new Date(s.sentOffice)) : 'Not yet')}${row('Sent to tenant', s.sentTenant ? fmtDate(new Date(s.sentTenant)) : 'Not yet')}${row('Countersigned', s.sig.manager ? s.sig.manager.name + ', ' + s.sig.manager.at : 'Not yet')}</div></div>
      ${no.length ? `<div class="notice">${I('alert')}<div><b>Still to collect</b><ul>${no.map((c) => '<li>' + esc(c.text) + ': ' + esc(s.collected[c.id].note) + '</li>').join('')}</ul></div></div>` : ''}
      <button class="btn danger" id="del">Delete from this tablet</button>
      <p class="tip">${I('shield')}<span>"Sent" means the share menu was opened. Check the office has the pack before deleting it.</span></p></div>
      <div>${sendButtons(s)}</div></div></main>`);
    wireSend(s, 'record');
    on('del', () => confirmBox('Delete this sign-up?', 'The signed pack will be removed from this tablet. Only do this once the office has it.', 'Delete', () => { removeSignup(s); go('history'); }, true));
  }

  // ---------- guide ----------
  function guide() {
    const g = (n, title, items) => `<div class="card guide-card"><h3><i>${n}</i>${title}</h3><ul>${items.map((x) => '<li>' + x + '</li>').join('')}</ul></div>`;
    shell('How it works', null, true, `<main><div class="guide-grid">
      ${g(1, 'Before the tenant arrives', ['Nothing to prepare for a standard AST or licence: the app fills it in. For any other agreement, fill it in in Word and save it as a PDF to OneDrive.', 'If you can, set the tenancy up in Pyramid G2 first, so the tenant key exists and they can register on MyTenancy before they leave.', 'Save the property\'s Gas Safety Certificate, EICR, Inventory and Tenant Handbook as PDFs to attach to the pack (or have paper copies and the keys ready).'])}
      ${g(2, 'With the tenant', ['Work through the steps in any order. Each step shows what is still to do.', 'On the Agreement step, open the agreement and read it through together on the tablet.', 'Check ID and documents in person. Copies are taken as usual; nothing is photographed on the tablet.'])}
      ${g(3, 'Signing', ['Signing comes last. Tap "Sign as ..." and hand the tablet to the tenant: they tick each declaration in large print, sign and initial. Their initials go on every page of the agreement.', 'You then sign for Oakridge Housing.', 'Changing any detail afterwards clears the signatures, so the signed pack always matches.'])}
      ${g(4, 'Afterwards', ['Send the pack to the office from the finish screen. The email lists anything still to collect and whether a portal key is needed.', 'Email it to the tenant if they agreed to email; otherwise print it for them.', 'A manager can countersign the sign-up record at any time from Past sign-ups: the signature is added to the pack.', 'Delete the sign-up from the tablet once the office has it.'])}
      </div></main>`);
  }

  // ---------- start ----------
  setTimeout(() => {
    const sp = document.getElementById('splash');
    if (sp) sp.remove();
  }, 1100);
  go('home');
  window.onNative(); // a PDF picked while the app was closed
})();
