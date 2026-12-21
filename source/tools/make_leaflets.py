"""Builds assets/leaflets.js: the leaflets from the sign-up folder that go in every pack.

    python make_leaflets.py "<folder holding the sign-up documents>"

The folder is only read. To swap a leaflet for a newer one, replace the PDF in that folder (keeping the
start of its file name, shown below) and run this again, then rebuild the app.
To add or drop a leaflet, change WANTED here and the matching "leaflets" line in OPTIONAL in app.js.
"""
import base64, glob, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'app', 'src', 'main', 'assets', 'leaflets.js')
# key used by the app: start of the file name
WANTED = {
    'howtorent': '6. How to rent guide',
    'portal': '9. MyTenancy Online Portal',
    'insurance1': '7.1 ',
    'insurance2': '7.2 ',
}


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    import fitz  # pip install pymupdf
    out = {}
    for key, start in WANTED.items():
        hits = glob.glob(os.path.join(glob.escape(sys.argv[1]), glob.escape(start) + '*.pdf'))
        if len(hits) != 1:
            sys.exit('Expected one PDF starting "%s", found %d' % (start, len(hits)))
        data = open(hits[0], 'rb').read()
        doc = fitz.open(stream=data, filetype='pdf')
        if doc.needs_pass:
            sys.exit(hits[0] + ' is password protected')
        out[key] = {'name': os.path.basename(hits[0]), 'pages': doc.page_count, 'pdf': base64.b64encode(data).decode()}
        print(key, doc.page_count, 'pages,', len(data) // 1024, 'KB')
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write('// Made by tools/make_leaflets.py from the PDFs in the sign-up folder. Do not edit by hand.\n')
        f.write('window.LEAFLETS = ' + json.dumps(out, separators=(',', ':')) + ';\n')
    print('Wrote', os.path.normpath(OUT))


if __name__ == '__main__':
    main()
