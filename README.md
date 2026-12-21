# LeasePad

Offline-first Android tablet application for digital tenancy sign-ups. Built as a lightweight WebView shell around a local HTML/CSS/JavaScript frontend, LeasePad replaces paper sign-up packs: housing officers complete the sign-up workflow with the tenant on site, review the agreement on screen, capture signatures and page-by-page initials, and generate a single signed PDF pack ready to share with the office and the tenant.

## Features

- **Offline-first & privacy-focused**: Requests zero Android permissions (no `INTERNET` permission). All drafts, agreements, and signed packs remain in private app storage until explicitly shared. Screenshots and recent-app previews are blocked via `FLAG_SECURE`.
- **Guided 7-step sign-up workflow**:
  1. **Property** — Search by address, postcode, or property key (or enter manually). Hostel rooms automatically enable the Good Neighbourhood Agreement and suggest a licence.
  2. **Tenants** — Primary and joint tenants, household members, optional next of kin, email consent, and built-in validation for dates of birth (under 16 / future) and UK National Insurance numbers.
  3. **Rent** — Weekly net rent, service charge, other charges, ineligible service charge, payment method, and optional standing order bank details (with sort code and account number checks).
  4. **Agreement** — Auto-fills standard AST or room licence PDF templates from sign-up details, or accepts any uploaded PDF via Android's document picker. Includes an in-app paginated PDF viewer for reading through with the tenant.
  5. **Documents** — Toggle optional pack sections and built-in leaflets, track onboarding certificates (gas safety, EICR, inventory, tenant handbook) or attach them directly as PDFs, log keys, and record ID/income documents checked.
  6. **Repairs** — Record repair reporting walkthrough, MyTenancy portal registration status, and book the settling-in visit.
  7. **Sign** — Dedicated large-print tenant signing view for declarations, signature, and initials (stamped on every agreement page), followed by the officer signature and optional manager countersignature. Editing details afterwards clears signatures so the signed pack always matches.
- **Complete signed PDF pack**: Combines the sign-up record, filled agreement (with initials and SHA-256 fingerprint), rent breakdown letter, pay-to-landlord form, standing order mandate, GDPR fair processing notice, Good Neighbourhood Agreement, welcome sheet, insurance information, leaflets, and any attached PDFs into one numbered PDF.
- **Post-creation manager countersignature**: Managers can countersign an already-generated pack at any time from the finish screen or Past Sign-ups; the signature is stamped directly into the saved PDF.
- **Past sign-ups & retention prompts**: Search, filter unsent packs, preview PDFs, share/email with pre-filled summaries, and purge sent records older than 30 days.

## Project Structure

```text
leasepad/
├── README.md
└── source/
    ├── build.gradle
    ├── build_apk.ps1                   # Release APK build and signing script (Windows)
    ├── gradle.properties
    ├── settings.gradle
    ├── app/
    │   ├── build.gradle                # App version (versionCode / versionName) and signing config
    │   └── src/main/
    │       ├── AndroidManifest.xml     # Zero-permission manifest + FileProvider
    │       ├── java/com/leasepad/signup/
    │       │   └── MainActivity.java   # WebView shell, file bridge, PDF picker, PdfRenderer, sharing
    │       ├── res/                    # Adaptive launcher icon, theme styles, FileProvider paths
    │       └── assets/
    │           ├── index.html          # App shell
    │           ├── style.css           # Tablet and mobile responsive styles
    │           ├── app.js              # Screens, validation, signing flow, state management
    │           ├── content.js          # Organisation config, declarations, checklists, GDPR notice
    │           ├── fill.js             # Populates standard AST/licence PDF templates via pdf-lib
    │           ├── pack.js             # Assembles the complete multi-section PDF pack
    │           ├── icons.js            # Inline SVG icons
    │           ├── logo.js             # Base64-encoded header logo for PDFs
    │           └── jspdf.umd.min.js    # Bundled jsPDF library
    ├── test/
    │   ├── mock_bridge.js              # Browser mock of the Android JavaScript bridge
    │   └── run_flow.js                 # Playwright end-to-end flow test (Edge)
    └── tools/
        ├── make_agreements.py          # Converts Word AST/licence templates into assets/agreements.js
        ├── make_leaflets.py            # Bundles onboarding leaflet PDFs into assets/leaflets.js
        └── make_properties.py          # Converts a property DataGrid Excel export into assets/properties.js
```

> **Note:** Generated data bundles (`properties.js`, `agreements.js`, `leaflets.js`), third-party runtime assets (`pdf-lib.min.js`, `logo-white.png`), signing keys (`keys/`), and compiled `.apk` files are kept out of version control.

## Building the Android APK

### Prerequisites

Install the Android build toolchain outside cloud-synced folders in `%USERPROFILE%\AndroidBuild`:

- `jdk/` — Eclipse Temurin JDK 17
- `gradle/` — Gradle 8.7
- `sdk/` — Android SDK (Platform 34, Build-Tools `34.0.0`)

Before building, configure `source/app/src/main/assets/content.js` with your organisation's name, address, contact details, bank details, and office email (`OFFICE_TO`), and generate the required local asset bundles using the scripts under [Local Tooling](#local-tooling).

### Build Steps

1. Bump `versionCode` and `versionName` in `source/app/build.gradle`.
2. Run the PowerShell build script from the repository root:

```powershell
.\source\build_apk.ps1
```

On the first run, the script generates a release keystore under `keys/` (`leasepad.jks` and `keystore.properties`). Subsequent builds reuse the same key and output `LeasePad v<version>.apk` in the root folder, moving older APKs into `Archive/`.

> **Important:** Keep the `keys/` directory backed up securely. Android requires updates to be signed with the same key; losing it forces an uninstall (which clears saved device data) before installing a new build.

### Installing on a Tablet

1. Transfer `LeasePad v<version>.apk` to the Android tablet and open it to install (allow installs from your file manager if prompted).
2. Ensure the device has a screen lock enabled before storing tenant details.
3. Launch **LeasePad** and enter the officer's name, job title, and work email.

## Running Automated Flow Tests

`source/test/run_flow.js` drives the real web UI in headless Microsoft Edge at tablet and phone viewports against `mock_bridge.js`, exercising a full sign-up (uploaded agreement, standard licence, validation checks, tenant signing screen, post-pack manager countersignature, joint AST filling, and email output).

Install `playwright-core` in a temporary directory (`npm install playwright-core` — no extra browser download needed when Edge is installed), ensure `properties.js`, `agreements.js`, `leaflets.js`, and `pdf-lib.min.js` are present in `source/app/src/main/assets/`, then run:

```powershell
node source\test\run_flow.js "<path-to-playwright-core>" "<output-folder>" "<sample-agreement.pdf>" 0 "<sample-extra.pdf>"
```

Screenshots, filled agreements, `pack.pdf`, and `emails.txt` are written to `<output-folder>`.

## Local Tooling

All scripts live in `source/tools/` and write directly to `source/app/src/main/assets/`:

- **Property list** (`pip install openpyxl`):
  ```powershell
  python source\tools\make_properties.py "<DataGrid.xlsx>"
  ```
  Extracts only `Property Key`, `Address`, and `Postcode` into `assets/properties.js` (ignoring tenant/rent columns and system rows without postcodes). Update the `HOSTELS` regex in `make_properties.py` to match your hostel addresses.
- **Standard agreements** (requires Microsoft Word on Windows, `pip install pymupdf pywin32`):
  ```powershell
  python source\tools\make_agreements.py "<FinalAST.docx>" "<FinalLicenceRoom.docx>" [optional-preview-folder]
  ```
  Exports blank template PDFs and field coordinates into `assets/agreements.js`.
- **Onboarding leaflets** (`pip install pymupdf`):
  ```powershell
  python source\tools\make_leaflets.py "<folder-containing-leaflet-pdfs>"
  ```
  Bundles static onboarding leaflet PDFs into `assets/leaflets.js`.

## Version History

- **1.2** — Optional next of kin; inventory checklist and direct onboarding PDF attachments; witness signature removed; cleaner rent and service charge breakdown; in-app office/tenant email preview and share/print button; landscape layout polish; updated GDPR fair processing notice.
- **1.1** — Standing order mandate and property insurance pages; dedicated tenant signing screen; post-creation manager countersignature; tenancy type field; date, NI number, and sort code validation; lazy-loaded PDF viewer.
- **1.0** — Initial release.

---

Designed & built by [Yafa Studio](https://yafastudio.com)
