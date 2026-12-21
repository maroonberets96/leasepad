"""Builds assets/agreements.js: the two standard agreements as blank PDFs, plus where to write each detail.

    python make_agreements.py "<FinalAST.docx>" "<FinalLicenceRoom.docx>"

Needs Word (to turn the templates into PDFs exactly as Word lays them out) and PyMuPDF (pip install pymupdf).
The templates are only read. Working copies go in a temporary folder.

How it works: in a copy of each template, every place a detail is typed in is swapped for a short marker
(QZNM for the name, and so on). Word saves that as a PDF. The markers are then found on the pages, their
positions noted, and the markers removed. The app writes the tenant's details at those positions.

If a template changes, run this again. If the wording around a fill-in point has changed, the script stops
and says which one it could not find: update RULES below to match the new wording.
"""
import base64, html, json, os, re, shutil, sys, tempfile, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'app', 'src', 'main', 'assets', 'agreements.js')

# (pattern on the paragraph text, replacement, how many times it must be found)
# In the replacement, \1 etc. work as in re.sub. A list of replacements is used in turn for each match found.
# A replacement containing "\n" splits into extra paragraphs.
NB = ' '
RULES = {
    'ast': [
        (r'^\[\s*INSERT TENANT’S FULL NAME.*$', 'QZNM', 1),
        (r'^\[\s*INSERT FULL PROPERTY ADDRESS.*$', 'QZAD', 2),
        (r'^(This agreement is made the day of ).*$', r'\1QZDT', 1),
        (r'^\[INSERT TENANTS FULL NAME\(S\) AND CONTACT.*$', 'QZTA\nQZTB', 1),
        (r'^\[Full Name:.*$', ['QZHA', 'QZHB', 'QZHC\nQZHD\nQZHE\nQZHF'], 3),
        (r'^(The maximum number of people permitted to occupy the property is ).*$', r'\1QZOC', 1),
        (r'^(A fixed term of ).*$', r'\1QZTM', 1),
        (r'^(Commencing on and including ).*$', r'\1QZST', 1),
        (r'^(To and including ).*$', r'\1QZEN', 1),
        (r'^\s*£\s*[\d.,]+\s*$', ['QZRN', 'QZRS', 'QZRT'], 3),
        (r'^N/A$', 'QZRO', 1),
        (r'^(Tenant: )\[.*$', r'\1QZEM', 1),
    ],
    'licence': [
        (r'^(Date of this Licence: ).*$', r'\1QZDT', 1),
        (r'^(Name: ).*$', r'\1QZNM', 1),
        (r'^(Date of Birth: ).*$', r'\1QZDB', 1),
        (r'^(Property: )\S.*$', r'\1QZAD', 1),
        (r'^(Post code ).*$', r'\1QZPC', 1),
        (r'^\s*£\s*[\d.,]+\s*$', ['QZRN', 'QZRS', 'QZRE', 'QZRT'], 4),
        (r'(until )\d\d/\d\d/\d{4}( or the date)', r'\1QZEN' + NB * 12 + r'\2', 1),
        (r'^(Print Name: ).*$', [r'\1QZPN', r'\1QZPO'], 2),
    ],
}
# Places found from fixed wording on the page rather than from a marker: signature boxes, and the columns of the
# AST's "Contract Signed By" table. Each is
#   (code, wording to find, which match on the page, wording the page must also contain, dx, dy, width, height, size, step)
# dx is from the left of the wording and dy from its bottom edge, in points (1/72 inch), to the text baseline or
# the bottom of a signature box. height is 0 for text. step is how far to move for a second (joint) tenant.
# If a template's signing page is rearranged, look at the blank PDF and adjust these.
PLACES = {
    'ast': [
        ('S1', 'Printed Name', 0, 'Contract Signed By', -104, 22.5, 68, 16, 8, (0, 16)),
        ('N1', 'Printed Name', 0, 'Contract Signed By', 6, 18.5, 90, 0, 8, (0, 16)),
        ('D1', 'Printed Name', 0, 'Contract Signed By', 102, 18.5, 140, 0, 8, (0, 16)),
        ('E1', 'Printed Name', 0, 'Contract Signed By', 252, 18.5, 125, 0, 8, (0, 16)),
        ('SL', 'Printed Name', 1, 'Contract Signed By', -110.5, 22.5, 68, 16, 8, (0, 0)),
        ('NL', 'Printed Name', 1, 'Contract Signed By', 6, 18.5, 150, 0, 8, (0, 0)),
        ('DL', 'Printed Name', 1, 'Contract Signed By', 159, 18.5, 125, 0, 8, (0, 0)),
        ('EL', 'Printed Name', 1, 'Contract Signed By', 291, 18.5, 80, 0, 8, (0, 0)),
    ],
    'licence': [
        ('I1', 'Signed:', 0, 'Schedule of Condition', 48, 2, 120, 32, 0, (150, 0)),
        ('IL', 'Signed:', 1, 'Schedule of Condition', 48, 2, 120, 32, 0, (0, 0)),
        ('S1', 'Signed by the Licensee', 0, '', 0, 40, 130, 34, 0, (150, 0)),
        ('SL', 'Signed:', 0, 'Signed by the Licensee', 52, 4, 130, 34, 0, (0, 0)),
    ],
}

P_RE = re.compile(r'<w:p(?: [^>]*)?(?<!/)>.*?</w:p>', re.S)
R_RE = re.compile(r'<w:r(?: [^>]*)?(?<!/)>.*?</w:r>', re.S)


def run_text(r):
    out = ''
    for m in re.finditer(r'<w:t(?: [^>]*)?>(.*?)</w:t>|<w:tab/>', r, re.S):
        out += '\t' if m.group(0) == '<w:tab/>' else html.unescape(m.group(1))
    return out


def make_run(rpr, text):
    parts = []
    for i, piece in enumerate(text.split('\t')):
        if i:
            parts.append('<w:tab/>')
        if piece:
            parts.append('<w:t xml:space="preserve">' + html.escape(piece, quote=False) + '</w:t>')
    return '<w:r>' + rpr + ''.join(parts) + '</w:r>'


def rewrite(p, new):
    """Paragraph p with its text changed to new, keeping each run's formatting where the text is unchanged."""
    runs = list(R_RE.finditer(p))
    texts = [run_text(m.group(0)) for m in runs]
    old = ''.join(texts)
    a = 0
    while a < min(len(old), len(new)) and old[a] == new[a]:
        a += 1
    b = 0
    while b < min(len(old), len(new)) - a and old[-1 - b] == new[-1 - b]:
        b += 1
    mid = new[a:len(new) - b]
    end = len(old) - b
    out, pos, placed = [], 0, False
    for m, t in zip(runs, texts):
        r = m.group(0)
        s, e = pos, pos + len(t)
        pos = e
        if e <= a and not (e == a and not placed and e == len(old)):
            out.append(r)
            continue
        if s >= end and placed:
            out.append(r)
            continue
        rpr = (re.search(r'<w:rPr>.*?</w:rPr>', r, re.S) or [''])[0]
        keep = t[:max(0, a - s)]
        tail = t[max(0, end - s):] if e > end else ''
        text = keep + ('' if placed else mid) + tail
        placed = True
        if text:
            out.append(make_run(rpr, text))
    if not placed:
        rpr = (re.search(r'<w:rPr>.*?</w:rPr>', runs[-1].group(0), re.S) or ['']) [0] if runs else ''
        out.append(make_run(rpr, mid))
    head = p[:runs[0].start()] if runs else p[:-6]
    ends = ''.join(re.findall(r'<w:bookmarkEnd [^>]*/>', p[runs[0].start():])) if runs else ''
    return head + ''.join(out) + ends + '</w:p>'


def mark(xml, rules):
    counts = [0] * len(rules)

    def one(m):
        p = m.group(0)
        text = ''.join(run_text(r.group(0)) for r in R_RE.finditer(p))
        for i, (pat, rep, _) in enumerate(rules):
            if re.search(pat, text):
                r = rep[min(counts[i], len(rep) - 1)] if isinstance(rep, list) else rep
                counts[i] += 1
                new = re.sub(pat, r, text, count=1)
                p = re.sub(r' w14:(?:paraId|textId)="[0-9A-F]+"', '', p)
                p = re.sub(r'<w:highlight [^>]*/>', '', p)
                return ''.join(rewrite(p, line) for line in new.split('\n'))
        return p

    xml = P_RE.sub(one, xml)
    for (pat, _, want), got in zip(rules, counts):
        if got != want:
            sys.exit('Fill-in point not found as expected (%d of %d): %s' % (got, want, pat))
    return xml


def to_pdf(_, docx, pdf):
    # A fresh Word each time: it sometimes closes itself after saving a PDF, which is harmless
    import win32com.client
    word = win32com.client.DispatchEx('Word.Application')
    try:
        word.Visible = False
        doc = word.Documents.Open(docx, ReadOnly=True, AddToRecentFiles=False)
        doc.ExportAsFixedFormat(pdf, 17)  # 17 = PDF
    finally:
        for close in (lambda: doc.Close(False), word.Quit):
            try:
                close()
            except Exception:
                pass
    if not os.path.exists(pdf):
        sys.exit('Word did not make the PDF for ' + docx)


def build(kind, src, tmp, word, keep_marked=None):
    import fitz
    work = os.path.join(tmp, kind + '.docx')
    with zipfile.ZipFile(src) as zin, zipfile.ZipFile(work, 'w', zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            if item.filename == 'word/document.xml':
                data = mark(data.decode('utf-8'), RULES[kind]).encode('utf-8')
            zout.writestr(item, data)
    pdf = os.path.join(tmp, kind + '.pdf')
    to_pdf(word, work, pdf)
    if keep_marked:
        shutil.copy(pdf, os.path.join(keep_marked, kind + '_marked.pdf'))
    doc = fitz.open(pdf)
    fields = {}
    for pno, page in enumerate(doc):
        right = min(max((b[2] for b in page.get_text('blocks')), default=page.rect.width - 60), page.rect.width - 48)
        spans = [s for b in page.get_text('dict')['blocks'] for l in b.get('lines', []) for s in l['spans']]
        text = page.get_text()
        for code, find, nth, must, dx, dy, w, h, size, step in PLACES[kind]:
            hits = page.search_for(find) if must in text else []
            if len(hits) > nth:
                r = hits[nth]
                f = {'p': pno, 'x': round(r.x0 + dx, 1), 'y': round(page.rect.height - (r.y1 + dy), 1), 'w': w, 'size': size, 'step': list(step)}
                if h:
                    f['h'] = h
                fields.setdefault(code, []).append(f)
        found = []
        for code in set(re.findall(r'QZ[A-Z]{2}', page.get_text())):
            for r in page.search_for(code):
                mid = (r.y0 + r.y1) / 2
                span = next((s for s in spans if code in s['text'] and s['bbox'][1] <= mid <= s['bbox'][3] and s['bbox'][0] - 1 <= r.x0 <= s['bbox'][2]), None)
                if not span:
                    sys.exit('Could not read the text around marker ' + code)
                fields.setdefault(code[2:], []).append({
                    'p': pno, 'x': round(r.x0, 1), 'y': round(page.rect.height - span['origin'][1], 1), 'x1': round(r.x1, 1),
                    'size': round(span['size'], 1), 'bold': bool(span['flags'] & 16), 'italic': bool(span['flags'] & 2), 'w': round(max(right, r.x1) - r.x0, 1)})
                found.append(r)
        for r in found:
            page.add_redact_annot(r)
        if found:
            page.apply_redactions(images=0, graphics=0)
    left = [c for c in re.findall(r'QZ[A-Z]{2}', ''.join(p.get_text() for p in doc))]
    if left:
        sys.exit('Markers still on the page: ' + ', '.join(left))
    want = set(re.findall(r'QZ([A-Z]{2})', json.dumps(RULES[kind]))) | set(x[0] for x in PLACES[kind])
    if want - set(fields):
        sys.exit('Places not found in the PDF: ' + ', '.join(sorted(want - set(fields))))
    data = doc.tobytes(garbage=4, deflate=True, clean=True)
    size = [round(doc[0].rect.width, 1), round(doc[0].rect.height, 1)]
    return {'pages': doc.page_count, 'size': size, 'fields': fields, 'pdf': base64.b64encode(data).decode()}, data


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    keep = sys.argv[3] if len(sys.argv) > 3 else None  # optional folder for the marked and blank PDFs, to look at
    tmp = tempfile.mkdtemp(prefix='agr_')
    out = {}
    try:
        for kind, src in (('ast', sys.argv[1]), ('licence', sys.argv[2])):
            out[kind], data = build(kind, os.path.abspath(src), tmp, None, keep)
            out[kind]['source'] = os.path.basename(src)
            if keep:
                open(os.path.join(keep, kind + '_blank.pdf'), 'wb').write(data)
            print(kind, out[kind]['pages'], 'pages,', len(out[kind]['fields']), 'fields,', len(data) // 1024, 'KB')
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write('// Made by tools/make_agreements.py from the Word templates. Do not edit by hand.\n')
        f.write('window.AGREEMENTS = ' + json.dumps(out, separators=(',', ':')) + ';\n')
    print('Wrote', os.path.normpath(OUT))


if __name__ == '__main__':
    main()
