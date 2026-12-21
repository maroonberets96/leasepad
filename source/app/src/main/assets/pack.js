// Builds the signed sign-up pack: one PDF that replaces the paper sign-up documents.
// jsPDF draws the pages this app writes; pdf-lib joins them with the agreement PDF, puts the tenant's
// initials on every agreement page and numbers all pages.
(function () {
  const W = 210, H = 297, M = 16, CW = W - M * 2, BOTTOM = H - 20;
  const NAVY = [23, 54, 93], ORANGE = [217, 98, 43], INK = [28, 37, 48], MUTED = [93, 107, 122],
    LINE = [216, 223, 230], OK = [31, 122, 77], BAD = [179, 38, 30], HEAD = [233, 239, 246];

  // The PDF's built-in fonts only cover Western characters; tidy phone-keyboard punctuation.
  function clean(s) {
    return String(s == null ? '' : s)
      .replace(/[‘’‚′]/g, "'").replace(/[“”„″]/g, '"')
      .replace(/[–—−]/g, '-').replace(/…/g, '...').replace(/[\u00A0\t]+/g, ' ')
      .replace(/\r/g, '').replace(/[^\n\x20-\x7E¡-ÿ£]/g, '?');
  }
  const b64ToBytes = (b64) => { const s = atob(b64); const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; };
  // "£273.12" as "Two hundred and seventy-three pounds and twelve pence", for the standing order mandate
  function amountInWords(n) {
    n = Math.max(0, +n || 0);
    const ones = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
    const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
    const small = (k) => {
      let s = '';
      if (k >= 100) { s += ones[Math.floor(k / 100)] + ' hundred'; k %= 100; if (k) s += ' and '; }
      if (k >= 20) { s += tens[Math.floor(k / 10)]; if (k % 10) s += '-' + ones[k % 10]; } else if (k) s += ones[k];
      return s;
    };
    const pounds = Math.floor(n + 1e-9), pence = Math.round((n - pounds) * 100);
    let s = pounds >= 1000 ? small(Math.floor(pounds / 1000)) + ' thousand' + (pounds % 1000 ? (pounds % 1000 < 100 ? ' and ' : ' ') + small(pounds % 1000) : '') : small(pounds);
    s = (s || 'zero') + (pounds === 1 ? ' pound' : ' pounds');
    if (pence) s += ' and ' + small(pence) + (pence === 1 ? ' penny' : ' pence');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  async function sha256(bytes) {
    try {
      if (!(window.crypto && crypto.subtle)) return '';
      const h = await crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(h)).map((x) => x.toString(16).padStart(2, '0')).join('');
    } catch (e) {
      return '';
    }
  }

  window.buildPack = async function (d, h) {
    const C = window.CONTENT;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
    const m = h.totals(d);
    const agrWord = d.kind === 'licence' ? 'Licence Agreement' : 'Assured Shorthold Tenancy Agreement';
    const names = h.tenantNames(d);
    const fullAddress = d.property.address + (d.property.postcode ? ', ' + d.property.postcode : '');
    const signedDay = h.fmtDate(new Date(d.finishedAt));
    let y = M;

    // ---------- drawing helpers ----------
    const set = (size, style, color) => { doc.setFont('helvetica', style || 'normal'); doc.setFontSize(size); doc.setTextColor(...(color || INK)); };
    const lh = (size) => size * 0.42;
    const split = (t, w) => doc.splitTextToSize(clean(t), w);
    const newPage = () => { doc.addPage(); y = M; };
    const need = (hgt) => { if (y + hgt > BOTTOM) { newPage(); return true; } return false; };
    let firstSection = true;
    function section(title, sub) {
      if (!firstSection) newPage();
      firstSection = false;
      const logoW = 58, logoH = logoW * window.LOGO_H / window.LOGO_W;
      doc.addImage(window.LOGO_PNG, 'PNG', M, y, logoW, logoH);
      set(7.5, 'normal', MUTED);
      [...C.ORG.address, 'Tel: ' + C.ORG.phone, C.ORG.web].forEach((l, i) => doc.text(l, W - M, y + 2.5 + i * 3.3, { align: 'right' }));
      y += Math.max(logoH, 17) + 5;
      set(16, 'bold', NAVY);
      doc.text(clean(title), M, y);
      y += 2.8;
      doc.setDrawColor(...ORANGE); doc.setLineWidth(0.7); doc.line(M, y, W - M, y);
      y += 5.5;
      if (sub) { para(sub, 9, 'normal', MUTED); y += 1; }
    }
    function heading(t) {
      need(14);
      y += 2;
      set(11.5, 'bold', NAVY);
      doc.text(clean(t), M, y);
      y += 5.5;
    }
    function para(t, size, style, color, indent) {
      size = size || 9.5;
      const x = M + (indent || 0);
      set(size, style, color);
      const ls = split(t, CW - (indent || 0));
      ls.forEach((l) => { need(lh(size) + 0.5); doc.text(l, x, y); y += lh(size) + 0.6; });
      y += 1.4;
    }
    function bullets(items, size) {
      size = size || 9.5;
      items.forEach((t) => {
        set(size, 'normal');
        const ls = split(t, CW - 6);
        need(ls.length * (lh(size) + 0.6) + 0.5);
        doc.setFillColor(...INK); doc.circle(M + 2.2, y - 1.15, 0.55, 'F');
        ls.forEach((l) => { doc.text(l, M + 6, y); y += lh(size) + 0.6; });
        y += 0.6;
      });
      y += 1;
    }
    // Label and value pairs in two columns
    function grid(pairs, cols) {
      cols = cols || 2;
      const cw = CW / cols, lw = cols === 1 ? 48 : 36;
      for (let i = 0; i < pairs.length; i += cols) {
        const row = pairs.slice(i, i + cols);
        const hs = row.map((p) => split(p[1] || '-', (cols === 1 ? CW : cw) - lw - 2).length);
        const rh = Math.max(...hs) * lh(9.5) + 2.6;
        need(rh);
        row.forEach((p, c) => {
          const x = M + c * cw;
          set(8, 'normal', MUTED); doc.text(clean(p[0]), x, y);
          set(9.5, 'bold'); doc.text(split(p[1] || '-', (cols === 1 ? CW : cw) - lw - 2), x + lw, y);
        });
        y += rh;
      }
      y += 1;
    }
    // A table with a header row; cells wrap. widths are fractions of the content width.
    function table(head, rows, widths, opts) {
      opts = opts || {};
      const ws = widths.map((f) => f * CW);
      const pad_ = 1.8, size = opts.size || 8.8, rowPad = opts.rowPad || 2.6;
      const drawHead = () => {
        doc.setFillColor(...HEAD); doc.rect(M, y - 4, CW, 6.6, 'F');
        set(8, 'bold', NAVY);
        let x = M;
        head.forEach((t, i) => { doc.text(clean(t), x + pad_, y); x += ws[i]; });
        y += 6;
      };
      need(14);
      drawHead();
      rows.forEach((r, ri) => {
        const isLast = opts.boldLast && ri === rows.length - 1;
        const cells = r.map((t, i) => split(t == null || t === '' ? '-' : t, ws[i] - pad_ * 2));
        const rh = Math.max(...cells.map((c) => c.length)) * (lh(size) + 0.5) + rowPad;
        if (need(rh + 1)) drawHead();
        if (isLast) {
          doc.setFillColor(...HEAD); doc.rect(M, y - 3.4, CW, rh, 'F');
          doc.setDrawColor(...NAVY); doc.setLineWidth(0.35); doc.line(M, y - 3.4, W - M, y - 3.4);
        }
        let x = M;
        cells.forEach((c, i) => {
          const colour = opts.colour ? opts.colour(r[i], i) : (isLast ? NAVY : null);
          set(size, colour || isLast ? 'bold' : 'normal', colour || INK);
          doc.text(c, x + pad_, y + 0.8);
          x += ws[i];
        });
        y += rh;
        doc.setDrawColor(...(isLast ? NAVY : LINE)); doc.setLineWidth(isLast ? 0.35 : 0.2); doc.line(M, y - 3.4, W - M, y - 3.4);
      });
      y += 2;
    }
    const yesNo = (v) => (v === true || v === 'yes' ? 'YES' : v === 'na' ? 'N/A' : v === false || v === 'no' ? 'NO' : '-');
    const ynColour = (v) => (v === 'YES' ? OK : v === 'NO' ? BAD : null);
    // A tick box with a label, drawn in a row
    function tickBox(label, on, x) {
      doc.setDrawColor(...INK); doc.setLineWidth(0.3); doc.rect(x, y - 3.2, 3.8, 3.8);
      if (on) { set(9.5, 'bold'); doc.text('X', x + 0.75, y); }
      set(9, 'normal'); doc.text(clean(label), x + 5.5, y);
    }
    // Where signature boxes ended up, so a signature can be added to the saved pack later (the manager's countersignature)
    const boxes = {};
    // A signature box: image (or blank line), printed name and date
    function sigBlock(label, name, sig, when, x, w, tag) {
      const top = y;
      if (tag) boxes[tag] = { page: doc.getNumberOfPages() - 1, x, y: top, w };
      set(8, 'normal', MUTED); doc.text(clean(label), x, top);
      doc.setDrawColor(...LINE); doc.setLineWidth(0.3); doc.rect(x, top + 1.5, w, 22);
      if (sig) doc.addImage(sig, 'PNG', x + 1, top + 2.5, Math.min(w - 2, 55), Math.min(w - 2, 55) * 366 / 1000);
      set(9, 'bold'); doc.text(split(name || '', w)[0] || '', x, top + 28);
      set(8, 'normal', MUTED); doc.text(clean(when ? 'Signed ' + when : 'Date:'), x, top + 32);
      return top + 42;
    }
    function signatures(blocks) {
      // two per row
      for (let i = 0; i < blocks.length; i += 2) {
        need(46);
        const w = (CW - 8) / 2;
        const ends = blocks.slice(i, i + 2).map((b, c) => sigBlock(b[0], b[1], b[2], b[3], M + c * (w + 8), w, b[4]));
        y = Math.max(...ends);
      }
    }
    const tenantSig = (i) => d.sig.tenants[i] || {};
    const tenantBlocks = (label) => d.tenants.map((t, i) => [label || ('Tenant' + (d.tenants.length > 1 ? ' ' + (i + 1) : '')), t.name, tenantSig(i).sig, tenantSig(i).at]);
    const officerBlock = (label) => [label, d.officer + ', ' + d.officerTitle, d.sig.officer.sig, d.sig.officer.at];

    // ---------- 1. Sign-up record ----------
    section('Tenancy Sign-up Record', 'Replaces the letting checklist and the "documents given/collected" confirmation. Reference ' + d.ref + '.');
    heading('Tenancy');
    grid([
      ['Property', fullAddress], ['Property key', d.property.key || 'Not on list'],
      ['Tenancy start', h.showDay(d.tenancy.start)], ['Type of tenancy', d.tenancy.type],
      ['Agreement', agrWord], ['Type of property', d.tenancy.propType + (d.tenancy.floor ? ', ' + d.tenancy.floor + ' floor' : '')],
      ['Rooms', d.tenancy.rooms], ['Max. occupants', d.tenancy.occupancy],
      ['Tenant ref (Pyramid)', d.tenancy.tenantRef || 'Not set up yet'], ['Waiting list ref', d.tenancy.waitingRef],
      ['Cluster Rep', d.officer], ['Signed', signedDay]
    ]);
    heading('Tenant' + (d.tenants.length > 1 ? 's' : ''));
    table(['Name', 'Date of birth', 'NI number', 'Phone', 'Email', 'Previous address'],
      d.tenants.map((t) => [t.name, h.showDay(t.dob), t.ni.toUpperCase(), t.phone, t.noEmail ? 'None' : t.email, t.prevAddress]),
      [0.2, 0.12, 0.13, 0.14, 0.21, 0.2]);
    if (d.household.length) {
      heading('Other people living at the property');
      table(['Name', 'Date of birth', 'Relationship to tenant'], d.household.map((p) => [p.name, h.showDay(p.dob), p.rel]), [0.45, 0.2, 0.35]);
    }
    heading('Next of kin');
    if ((d.nok.name || '').trim() || (d.nok.phone || '').trim() || (d.nok.address || '').trim()) {
      grid([['Name', d.nok.name], ['Phone', d.nok.phone], ['Address', d.nok.address]], 1);
    } else {
      grid([['Next of kin', 'None provided']], 1);
    }
    heading('Rent and payment (weekly)');
    const payPairs = [['Net rent', h.money(m.net)], ['Service charge', h.money(m.service)]];
    if (m.other) payPairs.push(['Other charges', h.money(m.other) + ' (' + d.rent.otherDesc + ')']);
    payPairs.push(['Total weekly rent', h.money(m.total)]);
    if (d.rent.ineligible) payPairs.push(['Ineligible service charge', h.money(+d.rent.ineligible)]);
    payPairs.push(['Mode of payment', d.payment.method === 'Other' ? d.payment.other : d.payment.method]);
    if (d.payment.method === 'Standing order') payPairs.push(['First payment', h.showDay(d.payment.firstDate)], ['Set up today', yesNo(d.payment.soNow)]);
    if (h.usesBenefit(d)) payPairs.push(['Claim made', yesNo(d.payment.claim)]);
    grid(payPairs);

    heading('Documents given');
    const extras = d.extras || [];
    const given = h.givenRows(d).map((g) => {
      if (h.isAuto(d, g)) return [g.text, 'YES', g.id === 'inventory' && d.kind === 'licence' ? 'In the licence (Schedule 1)' : 'In this pack'];
      const att = extras.find((x) => x.forId === g.id);
      const ynVal = att ? 'YES' : yesNo(d.given[g.id]);
      const det = att ? 'Attached to this pack (' + att.pages + ' page' + (att.pages === 1 ? '' : 's') + ')'
        : ynVal === 'YES' ? 'Given separately' : ynVal === 'N/A' && g.na ? g.na : '';
      return [g.text, ynVal, det];
    });
    h.leafletsIn(d).filter((l) => l.keys[0] !== 'howtorent').forEach((l) => given.push([l.name, 'YES', 'In this pack']));
    extras.filter((x) => !x.forId).forEach((x) => given.push([x.title, 'YES', 'Attached to this pack (' + x.pages + ' page' + (x.pages === 1 ? '' : 's') + ')']));
    given.push(['Keys to the property', 'YES', d.keys.count + ' key' + (+d.keys.count === 1 ? '' : 's') + ': ' + d.keys.desc]);
    table(['Document', 'Given', 'Details'], given, [0.55, 0.1, 0.35], { colour: (v, i) => (i === 1 ? ynColour(v) : null) });
    heading('Documents collected');
    table(['Document', 'Collected', 'Details'], C.COLLECTED.map((c) => {
      const a = d.collected[c.id] || {};
      let det = a.v === 'no' ? 'To follow: ' + (a.note || '') : (a.types || []).join(', ');
      if (c.meters && a.v === 'yes') det = ['Gas ' + (a.gas || '-'), 'Electricity ' + (a.elec || '-'), 'Water ' + (a.water || '-')].join('; ');
      if (c.id === 'advance' && a.v === 'yes') det = h.money(m.total);
      return [c.text, yesNo(a.v), det];
    }), [0.55, 0.1, 0.35], { colour: (v, i) => (i === 1 ? ynColour(v) : null) });
    heading('Explained to the tenant');
    table(['Item', 'Done'], C.EXPLAINED.map((x) => [x.text, yesNo(!!d.explained[x.id])]), [0.88, 0.12], { colour: (v, i) => (i === 1 ? ynColour(v) : null) });
    heading('Repairs, MyTenancy and settling in');
    const anyEmail = d.tenants.some((t) => !t.noEmail);
    grid([
      ['Shown how to report repairs', yesNo(d.portal.shown)],
      ['MyTenancy portal', ({ now: 'Registered at sign-up', later: 'Key to follow: send to ' + (d.portal.sendTo || 'tenant'), help: 'Needs help using the portal' })[d.portal.status]],
      ['Documents by email', d.emailConsent && anyEmail ? 'Agreed' : 'Not agreed: paper copies'],
      ['Settling-in visit', h.showDay(d.visitDate)]
    ], 1);
    if (d.notes.trim()) { heading('Notes'); para(d.notes); }
    heading('Confirmation');
    para('The tenant and the Cluster Rep confirm the documents above were given and collected as recorded.', 9);
    signatures([...tenantBlocks(), officerBlock('Cluster Rep'), d.sig.manager ? ['Manager (countersigned)', d.sig.manager.name, d.sig.manager.sig, d.sig.manager.at] : ['Office Manager check (countersign on receipt)', '', null, '', 'manager']]);
    d.managerBox = boxes.manager || null; // lets "Manager countersigns" fill the box in later
    const recordEnd = doc.getNumberOfPages();

    // ---------- 2. Rent and service charge breakdown ----------
    if (h.included(d, 'breakdown')) {
      section('Rent and Service Charge Breakdown', 'Weekly rent and service charge schedule, effective from ' + h.showDay(d.tenancy.start) + '.');
      y += 1.5;
      const topY = y;
      set(10, 'bold', INK); doc.text(clean(names), M, y); y += 4.6;
      set(9.5, 'normal', MUTED);
      split(fullAddress, 100).forEach((l) => { doc.text(clean(l), M, y); y += 4.2; });
      set(9.5, 'normal', MUTED); doc.text(signedDay, W - M, topY, { align: 'right' });
      y += 4;
      para('Dear ' + d.tenants.map((t) => t.name.split(' ')[0]).join(' and ') + ',', 9.5, 'bold');
      para('Welcome to your new home at ' + fullAddress + '. Below is the breakdown of your weekly rent and service charges starting on ' + h.showDay(d.tenancy.start) + '.');
      heading('Weekly Charges');
      const rows = [
        ['Net Rent (core rent for the property)', h.money(m.net), 'Weekly'],
        ['Service Charges (communal areas and services)', h.money(m.service), 'Weekly']
      ];
      if (m.other) rows.push(['Other Charges (' + d.rent.otherDesc + ')', h.money(m.other), 'Weekly']);
      rows.push(['Total Weekly Rent', h.money(m.total), 'Weekly']);
      table(['Charge', 'Amount (£)', 'Frequency'], rows, [0.58, 0.21, 0.21], { size: 9.5, boldLast: true, rowPad: 3.8 });
      if (d.rent.ineligible && +d.rent.ineligible > 0) {
        const inelText = 'Amount you pay yourself (ineligible service charge): ' + h.money(+d.rent.ineligible) + ' per week of the service charge is not covered by Housing Benefit or Universal Credit and must be paid directly by you.';
        const inelLines = split(inelText, CW - 8);
        const boxH = inelLines.length * (lh(9.2) + 0.6) + 5;
        need(boxH + 2);
        doc.setFillColor(255, 244, 234); doc.setDrawColor(...ORANGE); doc.setLineWidth(0.35);
        doc.rect(M, y - 3, CW, boxH, 'FD');
        set(9.2, 'bold', INK);
        inelLines.forEach((l) => { doc.text(l, M + 4, y + 1); y += lh(9.2) + 0.6; });
        y += 5;
      }
      heading('About Your Charges and Payments');
      const howPaid = d.payment.method === 'Standing order' ? 'Weekly by Standing Order to Oakridge Housing.'
        : h.usesBenefit(d) ? 'Through ' + d.payment.method + '. You remain responsible for paying any amount not covered by benefit.'
        : 'Weekly by ' + (d.payment.method === 'Other' ? d.payment.other : d.payment.method.toLowerCase()) + '.';
      grid([
        ['Net Rent', 'The basic weekly rent for your home.'],
        ['Service Charges', 'Covers maintaining shared or communal areas and facilities. Reviewed annually in line with actual costs.'],
        ['How You Pay', howPaid],
        ['Questions or Help', 'Contact ' + d.officer + ' (' + d.officerTitle + ') at ' + d.officerEmail + (d.officerPhone ? ' or ' + d.officerPhone : ' or ' + C.ORG.phone) + '.']
      ], 1);
      y += 3;
      para('We look forward to supporting you in your tenancy.');
      y += 3;
      para('Yours sincerely,', 9.5, 'normal', MUTED);
      y += 2;
      para(d.officer, 10, 'bold', NAVY); y -= 2; para(d.officerTitle + ', Oakridge Housing', 9, 'normal', MUTED);
    }
    const beforeAgreement = doc.getNumberOfPages();

    // ---------- 3. Agreement signature page (goes straight after the agreement) ----------
    const agrBytes = b64ToBytes(h.readBase64(d.agreement.file) || '');
    if (!agrBytes.length) throw new Error('the agreement PDF is missing from this tablet');
    const hash = await sha256(agrBytes);
    section(agrWord + ': Signatures', 'This page forms part of the ' + agrWord.toLowerCase() + ' for ' + fullAddress + ', made on ' + signedDay + '.');
    para('The agreement on the ' + d.agreement.pages + ' page' + (d.agreement.pages === 1 ? '' : 's') + ' before this one was read through with the ' + (d.kind === 'licence' ? 'licensee' : 'tenant') + ' on a tablet at the sign-up meeting. Each page carries their initials. They signed electronically, in person, with the Oakridge Housing officer named below.');
    grid([['Tenant(s)', names], ['Property', fullAddress], ['Start date', h.showDay(d.tenancy.start)], ['Weekly rent', h.money(m.total)], ['Agreement file', d.agreement.name], ['Sign-up reference', d.ref]], 1);
    heading(d.kind === 'licence' ? 'The Licensee' : 'The Tenant');
    d.tenants.forEach((t, i) => para('"' + h.declsFor(d)[0].text + '" Confirmed by ' + t.name + '.', 9, 'italic', MUTED));
    signatures(tenantBlocks(d.kind === 'licence' ? 'Licensee' : 'Tenant'));
    heading('The Landlord');
    signatures([officerBlock('Signed for and on behalf of Oakridge Housing')]);
    if (hash) para('Agreement file fingerprint (SHA-256): ' + hash, 7, 'normal', MUTED);

    // ---------- 4. Payment ----------
    if (h.usesBenefit(d) && h.included(d, 'payment')) {
      section('Pay to Landlord Form');
      heading('Tenant Details');
      d.tenants.forEach((t) => grid([['Full Name', t.name], ['Address', d.property.address], ['Postcode', d.property.postcode], ['Phone Number', t.phone], ['Email Address', t.noEmail ? 'None' : t.email], ['National Insurance Number', t.ni.toUpperCase()]], 1));
      heading('Landlord Details');
      grid([['Landlord/Organisation', 'Oakridge Housing Ltd.'], ['Address', '1 Example Street, London'], ['Postcode', 'AB1 2CD'], ['Phone Number', C.ORG.phone], ['Email Address', C.ORG.email]], 1);
      heading('Payment Details');
      grid([['Tenancy Start Date', h.showDay(d.tenancy.start)], ['Weekly Rent Amount', h.money(m.net)], ['Service Charge', h.money(m.service)], ['Total Rent Charge', h.money(m.total)], ['Frequency of Payment', 'Weekly'], ['Payment Method', d.payment.method]], 1);
      heading('Tenant Declaration');
      para(C.PAY_TO_LANDLORD.tenant);
      signatures(tenantBlocks());
      heading('Landlord Declaration');
      para(C.PAY_TO_LANDLORD.landlord);
      signatures([officerBlock('For Oakridge Housing')]);
    }
    // "1. standing-order-mandate", filled in. The tenant signs it as the account holder.
    if (h.included(d, 'mandate')) {
      const so = d.payment.method === 'Standing order';
      const amount = so ? m.total : +d.rent.ineligible;
      const bank = d.payment.bank || {};
      const line = (v) => (v && String(v).trim() ? String(v).trim() : '________________________________');
      section('Standing Order Mandate', 'Please return this form to the Oakridge Housing office once completed. ' + (d.payment.soNow === 'yes' ? 'The standing order was set up at the sign-up.' : 'Take it to your bank, or set the payment up in your banking app, within 24 hours of signing and show proof to your Cluster Rep.'));
      heading('Please fill in your bank details below');
      grid([['Bank name', line(bank.name)], ['Bank address', line(bank.address)], ['Sort code', line(bank.sort ? h.fmtSort(bank.sort) : '')], ['Account number', line(bank.number)], ['Name on the account', line(bank.holder || names)]], 1);
      heading('Until further notice, please pay to Oakridge Housing');
      grid([['Our bank address', C.BANK.bank], ['Account name', C.BANK.account], ['Sort code', C.BANK.sort], ['Account number', C.BANK.number]], 1);
      heading('Payment');
      grid([['Amount in words', amountInWords(amount) + (so ? '' : ' (ineligible service charge)')], ['Amount in figures', h.money(amount)],
        ['Date of payment to be made', h.showDay(d.payment.firstDate || d.tenancy.start) + ', then every week'],
        ['Reference (tenant reference no.)', d.tenancy.tenantRef || 'To be confirmed by Oakridge Housing'], ['Name of the tenant', names]], 1);
      need(26);
      set(8, 'normal', MUTED); doc.text('Frequency', M, y); y += 5;
      tickBox('Weekly', true, M); tickBox('Monthly', false, M + 40); y += 7;
      set(8, 'normal', MUTED); doc.text('Is it a new standing order?', M, y); y += 5;
      tickBox('Yes', true, M); tickBox('No', false, M + 40); y += 7;
      set(8, 'normal', MUTED); doc.text('Is it an amendment to a previous standing order?', M, y); y += 5;
      tickBox('Yes', false, M); tickBox('No', true, M + 40); y += 8;
      heading('Signature of account holder');
      para('If the account is a joint account, both signatories must sign.', 9, 'normal', MUTED);
      signatures(tenantBlocks('Account holder'));
    }

    // ---------- 5. Data disclosure ----------
    if (h.included(d, 'data')) {
    section(C.FPN_TITLE, C.FPN_SUB);
    C.FPN.forEach((b) => {
      if (b.h) heading(b.h);
      else if (b.p) para(b.p, 8.8);
      else if (b.li) bullets(b.li, 8.8);
      else if (b.addr) { b.addr.forEach((l) => para(l, 8.8, 'normal', INK, 6)); y += 1; }
    });
    heading('Disclosure and consent');
    para('We will not disclose this information to any other person or organisation without your permission. We will take reasonable precautions to prevent the loss, misuse or alteration of your personal data.', 8.8);
    d.tenants.forEach((t, i) => {
      const obj = !!(d.decl[i] || {}).object;
      need(8);
      doc.setDrawColor(...INK); doc.setLineWidth(0.3); doc.rect(M, y - 3.4, 4, 4);
      if (obj) { set(10, 'bold'); doc.text('X', M + 0.8, y); }
      set(9, 'normal'); doc.text(clean(C.FPN_OBJECT + ' (' + t.name + ': ' + (obj ? 'objects' : 'does not object') + ')'), M + 6.5, y);
      y += 6;
    });
    para(C.FPN_AGREE, 9, 'bold');
    signatures(tenantBlocks('Applicant'));
    }

    // ---------- 6. Good Neighbourhood Agreement ----------
    if (h.included(d, 'gna')) {
      const place = fullAddress;
      section('Good Neighbourhood Agreement');
      para(C.GNA.intro.replace('{place}', place));
      heading('Our Shared Values');
      para('We agree to:', 9.5);
      bullets(C.GNA.values);
      heading('Tenant Commitments');
      para('As a tenant, I agree to:', 9.5);
      C.GNA.sections.forEach((s, i) => { need(12); para((i + 1) + '. ' + s[0], 9.5, 'bold'); y -= 1; bullets(s[1]); });
      heading('Agreement');
      para(C.GNA.close.replace('{place}', place));
      signatures([...tenantBlocks("Tenant"), officerBlock('For Oakridge Housing')]);
    }

    // ---------- 7. Welcome ----------
    if (h.included(d, 'welcome')) {
    section('Welcome to your new home', fullAddress);
    heading('Report repairs online: MyTenancy');
    para('The quickest way to report a repair is the MyTenancy portal. You can report a repair at any time, day or night, and follow its progress.', 9.5);
    para(C.PORTAL, 12, 'bold', NAVY);
    bullets(['View your rent account', 'Report repairs and see your repair history', 'Update your personal information', 'Access important documents', 'Available 24/7']);
    para(d.portal.status === 'later' ? 'To register you need your tenant key. We will send it to ' + (d.portal.sendTo || 'you') + ' as soon as your tenancy is set up.'
      : d.portal.status === 'now' ? 'You registered at your sign-up. Use the email address you registered with to log in.'
        : 'If you cannot use the portal, call us and we will report the repair for you.', 9.5, 'bold');
    heading('Emergency repairs');
    para('For emergencies, such as no heating or hot water, a serious leak, unsafe electrics or being unable to get in, phone us on ' + C.ORG.phone + '.');
    heading('Your Cluster Rep');
    grid([['Name', d.officer + ', ' + d.officerTitle], ['Email', d.officerEmail], ['Phone', d.officerPhone || C.ORG.phone], ['Office', C.ORG.address.join(', ')]], 1);
    heading('Your settling-in visit');
    para('We will visit you on ' + h.showDay(d.visitDate) + ' to see how you are settling in, and to check your Housing Benefit or Universal Credit and rent payments are in place.');
    heading('Contents insurance');
    para('Our insurance covers the building only, not your belongings. We recommend you get home contents insurance, for example ' + C.INSURANCE.name + ', phone ' + C.INSURANCE.phone + '.' + (h.included(d, 'insurance_info') ? ' See "Information on Property Insurance" in this pack.' : ' You can choose your own insurer if you prefer.'));
    heading('Setting up your home');
    bullets(['Put gas, electricity, water, council tax, TV licence and internet in your name, if you have exclusive use of the property.', 'Read the How to Rent guide: ' + C.HOW_TO_RENT, 'Pay your rent on time, every week. Tell us straight away if you have problems paying.']);
    }

    // ---------- 8. Information on property insurance ----------
    if (h.included(d, 'insurance_info')) {
      section('Information on Property Insurance', fullAddress);
      C.INSURANCE_INFO.forEach((p, i) => { if (i === 1) heading('Please get home contents insurance'); para(p); });
      heading('Recommended scheme');
      grid([['Scheme', C.INSURANCE.name], ['Phone', C.INSURANCE.phone], ['Your Cluster Rep', d.officer + (d.officerPhone ? ', ' + d.officerPhone : '') + ', ' + d.officerEmail]], 1);
      para('Given to ' + names + ' at the sign-up on ' + signedDay + '.', 8.5, 'normal', MUTED);
    }

    // ---------- join with the agreement ----------
    const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
    const gen = await PDFDocument.load(doc.output('arraybuffer'));
    let agr;
    try {
      agr = await PDFDocument.load(agrBytes, { ignoreEncryption: true });
    } catch (e) {
      throw new Error('the agreement PDF could not be read. If it is password protected, save it again from Word without a password');
    }
    const out = await PDFDocument.create();
    const genPages = await out.copyPages(gen, gen.getPageIndices());
    const agrPages = await out.copyPages(agr, agr.getPageIndices());
    genPages.slice(0, beforeAgreement).forEach((p) => out.addPage(p));
    agrPages.forEach((p) => out.addPage(p));
    genPages.slice(beforeAgreement).forEach((p) => out.addPage(p));
    const genAndAgrEnd = out.getPageCount();
    // Leaflets, then extra documents in the order they were added
    for (const l of h.leafletsIn(d)) {
      for (const k of l.keys) {
        const src = await PDFDocument.load(b64ToBytes(window.LEAFLETS[k].pdf), { ignoreEncryption: true });
        (await out.copyPages(src, src.getPageIndices())).forEach((p) => out.addPage(p));
      }
    }
    const extraTitles = {};
    for (const x of d.extras || []) {
      let src;
      try {
        src = await PDFDocument.load(b64ToBytes(h.readBase64(x.file) || ''), { ignoreEncryption: true });
      } catch (e) {
        throw new Error('"' + x.title + '" could not be read. Remove it, or save it again as a normal PDF');
      }
      const startIdx = out.getPageCount();
      const copied = await out.copyPages(src, src.getPageIndices());
      copied.forEach((p, idx) => { out.addPage(p); extraTitles[startIdx + idx] = x.title; });
    }

    const font = await out.embedFont(StandardFonts.Helvetica);
    const bold = await out.embedFont(StandardFonts.HelveticaBold);
    const grey = rgb(0.36, 0.42, 0.48);
    const initials = [];
    for (const t of d.sig.tenants) initials.push(await out.embedPng(t.initials));
    const total = out.getPageCount();
    out.getPages().forEach((page, i) => {
      const { width } = page.getSize();
      const box = (page.getCropBox && page.getCropBox()) || { x: 0, y: 0 };
      const ox = box.x || 0, oy = box.y || 0;
      const isAgr = i >= beforeAgreement && i < beforeAgreement + agrPages.length;
      const isExternal = isAgr || i >= genAndAgrEnd;
      const extraLabel = extraTitles[i] ? '  |  ' + extraTitles[i] : '';
      const footerText = clean('Sign-up ' + d.ref + '  |  ' + names + extraLabel + '  |  Page ' + (i + 1) + ' of ' + total);
      if (isExternal) {
        const fw = font.widthOfTextAtSize(footerText, 7);
        page.drawRectangle({ x: ox + 37, y: oy + 15, width: fw + 6, height: 10, color: rgb(1, 1, 1) });
      }
      page.drawText(footerText, { x: ox + 40, y: oy + 18, size: 7, font, color: grey });
      if (i < recordEnd) page.drawText('Office copy', { x: ox + width - 80, y: oy + 18, size: 7, font: bold, color: grey });
      if (isAgr) {
        // Tenant's initials in the bottom right corner of every agreement page
        const w = 44, hgt = 20, by = oy + 23; // kept low, clear of the agreement's own page number
        initials.forEach((img, k) => {
          const x = ox + width - 40 - (k + 1) * (w + 6);
          page.drawRectangle({ x, y: by, width: w, height: hgt, color: rgb(1, 1, 1), borderColor: rgb(0.8, 0.84, 0.88), borderWidth: 0.6 });
          page.drawImage(img, { x: x + 1, y: by + 1, width: w - 2, height: hgt - 2 });
        });
        page.drawText('Initials', { x: ox + width - 40 - initials.length * (w + 6) - 24, y: by + 7, size: 6.5, font, color: grey });
      }
    });
    out.setTitle('Tenancy sign-up: ' + names + ', ' + d.property.address);
    out.setAuthor('Oakridge Housing');
    out.setSubject(agrWord + ' and sign-up documents, ref ' + d.ref);
    out.setCreator('LeasePad');
    out.setProducer('LeasePad');
    out.setCreationDate(new Date(d.finishedAt));
    const base64 = await out.saveAsBase64();
    return { base64, pages: total, sha256: hash };
  };
})();
