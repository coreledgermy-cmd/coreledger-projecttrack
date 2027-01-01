# CORELEDGER ProjectTrack

**Version:** 0.2.0 — Phase 2A Generic Excel Import Engine  
**Platform:** Installable PWA for desktop and mobile browsers  
**Hosting:** GitHub Pages  
**Storage:** Local IndexedDB (this browser profile)

## Features
- Customer and Project management
- Local IndexedDB persistence
- JSON full backup and restore (supports Phase 1 backups)
- PWA installation and offline application shell
- Excel Import Centre for `.xlsx` and `.csv` files
- Worksheet selection and automatic/manual column mapping
- Individual (single selected row) and bulk import
- Required-field and data validation
- Duplicate detection by Customer Code / Project Code
- Existing-record handling: skip or update matching codes
- Reusable mapping profiles
- Import batch history and row-level import records

## Excel Import Notes
- `.xlsx` and `.csv` are supported in this build. Legacy `.xls` files must be opened in Excel and saved as `.xlsx` or `.csv` first.
- The Header Row setting lets you select the row containing the column headings; it defaults to row 1 and falls back to the first non-empty row if the selected row is blank.
- Customer imports require Customer Code and Customer Name.
- Project imports require Project Code, Project Name and Customer Code. The Customer Code must already exist in ProjectTrack.
- Contract amounts are converted to integer sen for storage.
- Date columns accept common date formats and Excel date serial values.
- Blank source values do not overwrite existing values during update imports.
- Import files are processed locally in the browser; no customer data is uploaded to GitHub Pages.

## Deployment to GitHub Pages
1. Upload all files and folders in this project directory to the repository root.
2. Commit the changes to the `main` branch.
3. In **Settings → Pages**, select **Deploy from a branch**, branch `main`, folder `/ (root)`.
4. Wait for the Pages deployment to complete.
5. Close and reopen the installed PWA, or reload the site once, to activate the updated service worker.

## Updating from V0.1.1
Replace the previous application files with the files in this release. Do not delete browser data or IndexedDB. Database version 2 upgrades the existing database in place and adds import history and mapping-profile stores. Existing Customer and Project records are retained.

## Data Protection
- Business data is stored in IndexedDB in the browser profile on this device.
- Export JSON backups regularly.
- Do not commit real customer Excel files or JSON backups to a public GitHub repository.
- Restoring a backup replaces the local workspace records.
