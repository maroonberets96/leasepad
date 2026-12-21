// Stand-in for the Android layer so the real screens can be tested in a desktop browser.
// The test puts a real agreement PDF in window.__test.agreement (base64) before "picking" it.
(function () {
  const files = new Map();
  const shared = [];
  let pending = '';
  const pages = (b64) => { try { return (atob(b64).match(/\/Type\s*\/Page[^s]/g) || []).length; } catch (e) { return 0; } };
  function fakePage(n) {
    const c = document.createElement('canvas');
    c.width = 840; c.height = 1188;
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = '#334'; x.font = '40px sans-serif'; x.fillText('PDF page ' + (n + 1), 60, 120);
    return c.toDataURL('image/jpeg', 0.7).split(',')[1];
  }
  window.Android = {
    readText: (p) => (files.has(p) ? files.get(p) : null),
    writeText: (p, t) => { files.set(p, t); return true; },
    list: (d) => JSON.stringify([...files.keys()].filter((k) => k.startsWith(d + '/')).map((k) => k.slice(d.length + 1)).sort()),
    remove: (p) => { files.delete(p); },
    readBase64: (p) => (files.has(p) ? files.get(p) : null),
    writeBase64: (p, c, append) => { files.set(p, (append ? files.get(p) : '') + c); return true; },
    pickPdf: (rel) => {
      if (!window.__test.agreement) return; // cancelled
      files.set(rel, window.__test.agreement);
      pending = JSON.stringify({ file: rel, name: window.__test.agreementName || 'Agreement.pdf' });
      setTimeout(() => window.onNative(), 10);
    },
    consumePick: () => { const r = pending; pending = ''; return r; },
    shareFile: (p, name, mime) => { shared.push({ path: p, name, mime }); },
    emailFile: (p, name, mime, to, cc, subject, body) => { shared.push({ path: p, name, mime, to, cc, subject, body }); },
    pdfPageCount: (p) => (!files.has(p) ? 0 : p.startsWith("agreements/") && window.__test.agreementPages ? window.__test.agreementPages : pages(files.get(p)) || 1),
    pdfPage: (p, n) => fakePage(n),
    haptic: () => {},
    exit: () => {},
    version: () => 'test'
  };
  window.__test = { files, shared };
})();
