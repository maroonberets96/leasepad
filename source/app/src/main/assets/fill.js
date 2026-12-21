// Fills in a standard agreement. agreements.js holds each agreement as a blank PDF (made from the Word
// template by tools/make_agreements.py) and where each detail goes; this writes the sign-up's details there.
(function () {
  function clean(s) {
    return String(s == null ? '' : s)
      .replace(/[‘’‚′]/g, "'").replace(/[“”„″]/g, '"')
      .replace(/[–—−]/g, '-').replace(/…/g, '...').replace(/\s+/g, ' ')
      .replace(/[^\x20-\x7E¡-ÿ£]/g, '?').trim();
  }
  const b64ToBytes = (b64) => { const s = atob(b64); const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; };
  const day = (iso) => (iso && /^\d{4}-\d\d-\d\d$/.test(iso) ? iso.slice(8) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '');
  const pad = (n) => String(n).padStart(2, '0');
  const isoDay = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const money = (n) => '£' + (n || 0).toFixed(2);

  // The same day of the month, a number of months on (the last day of the month if there is no such day)
  function addMonths(iso, n) {
    if (!/^\d{4}-\d\d-\d\d$/.test(iso || '')) return '';
    const y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1 + n, dd = +iso.slice(8);
    const last = new Date(y, m + 1, 0).getDate();
    return isoDay(new Date(y, m, Math.min(dd, last)));
  }
  const termMonths = (d) => { const n = parseInt(d.tenancy.term == null ? '6' : d.tenancy.term, 10); return n > 0 && n <= 120 && /^\s*\d+\s*$/.test(d.tenancy.term == null ? '6' : d.tenancy.term) ? n : 0; };
  const termEnd = (d) => addMonths(d.tenancy.start, termMonths(d));

  // What is written at each place. A list is one value per tenant.
  function values(d, h, signed) {
    const m = h.totals(d);
    const ts = d.tenants.filter((t) => t.name.trim());
    const names = ts.map((t) => t.name.trim()).join(' and ');
    const address = [d.property.address, d.property.postcode].filter(Boolean).join(', ');
    const emails = ts.filter((t) => !t.noEmail && t.email).map((t) => t.email.trim()).join(', ');
    const signedOn = day(isoDay(d.finishedAt ? new Date(d.finishedAt) : new Date()));
    const n = termMonths(d);
    const sig = signed ? d.sig : { tenants: [], officer: null };
    const tenantSigs = ts.map((t, i) => (sig.tenants[i] ? sig.tenants[i].sig : null));
    const officerSig = sig.officer ? sig.officer.sig : null;
    if (d.kind === 'licence') {
      const ineligible = parseFloat(d.rent.ineligible) || 0;
      return {
        DT: day(d.tenancy.start), NM: names, DB: ts.map((t) => day(t.dob)).filter(Boolean).join(' and '),
        AD: d.property.address, PC: d.property.postcode || '',
        RN: money(m.net), RS: money(m.service), RE: money(Math.max(0, (m.net || 0) + (m.service || 0) - ineligible)), RT: money(m.total),
        EN: day(termEnd(d)), PN: names, PO: d.officer,
        I1: tenantSigs, IL: officerSig, S1: tenantSigs, SL: officerSig
      };
    }
    const hh = d.household.filter((x) => x.name.trim()).map((x) => x.name.trim() + (x.dob ? '  |  Date of birth: ' + day(x.dob) : '') + (x.rel ? '  |  Relationship: ' + x.rel : ''));
    if (!hh.length) hh.push('None');
    if (hh.length > 6) hh.splice(5, hh.length - 5, 'and ' + (hh.length - 5) + ' more, listed on the sign-up record');
    const contact = (t) => (t ? [t.name.trim(), t.phone, t.noEmail ? '' : t.email].filter(Boolean).join(', ') : '');
    return {
      NM: names, AD: address, DT: signedOn,
      TA: contact(ts[0]), TB: ts.length > 2 ? ts.slice(1).map((t) => t.name.trim()).join(', ') : contact(ts[1]),
      HA: hh[0], HB: hh[1], HC: hh[2], HD: hh[3], HE: hh[4], HF: hh[5],
      OC: String(d.tenancy.occupancy || '').trim(),
      TM: n + (n === 1 ? ' month' : ' months'), ST: day(d.tenancy.start), EN: day(termEnd(d)),
      RN: money(m.net), RS: money(m.service), RO: m.other ? money(m.other) + (d.rent.otherDesc ? ' (' + d.rent.otherDesc.trim() + ')' : '') : 'N/A', RT: money(m.total),
      EM: emails || 'None given',
      S1: tenantSigs, N1: ts.map((t) => t.name.trim()), D1: ts.map((t, i) => (tenantSigs[i] ? signedOn : '')), E1: ts.map((t) => (t.noEmail ? '' : t.email || '')),
      SL: officerSig, NL: d.officer + ' for Oakridge Housing', DL: officerSig ? signedOn : '', EL: d.officerEmail || ''
    };
  }

  // Returns the filled agreement as base64. signed: also place the signatures.
  window.fillAgreement = async function (d, h, signed) {
    const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
    const A = window.AGREEMENTS[d.kind === 'licence' ? 'licence' : 'ast'];
    const pdf = await PDFDocument.load(b64ToBytes(A.pdf));
    const fonts = {
      n: await pdf.embedFont(StandardFonts.Helvetica), b: await pdf.embedFont(StandardFonts.HelveticaBold),
      i: await pdf.embedFont(StandardFonts.HelveticaOblique), bi: await pdf.embedFont(StandardFonts.HelveticaBoldOblique)
    };
    const pages = pdf.getPages();
    const ink = rgb(0.05, 0.1, 0.25);
    const vals = values(d, h, signed);
    const images = {};
    for (const code of Object.keys(A.fields)) {
      for (const f of A.fields[code]) {
        const list = Array.isArray(vals[code]) ? vals[code] : [vals[code]];
        for (let k = 0; k < list.length; k++) {
          const v = list[k];
          if (!v) continue;
          const step = f.step || [0, 0];
          if (k && !step[0] && !step[1]) break;
          const x = f.x + step[0] * k, y = f.y - step[1] * k;
          const page = pages[f.p];
          if (f.h) {
            const img = images[v] || (images[v] = await pdf.embedPng(v));
            const s = Math.min(f.w / img.width, f.h / img.height);
            page.drawImage(img, { x, y, width: img.width * s, height: img.height * s });
            continue;
          }
          const font = fonts[(f.bold ? 'b' : '') + (f.italic ? 'i' : '') || 'n'];
          let text = clean(v), size = f.size;
          while (size > 6 && font.widthOfTextAtSize(text, size) > f.w) size -= 0.5;
          while (text.length > 4 && font.widthOfTextAtSize(text, size) > f.w) text = text.slice(0, -4) + '...';
          page.drawText(text, { x, y, size, font, color: ink });
        }
      }
    }
    const bytes = await pdf.save();
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return { base64: btoa(s), pages: A.pages };
  };
  window.agreementTerm = { months: termMonths, end: termEnd };
})();
