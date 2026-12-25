# CORELEDGER ProjectTrack

**Version:** 0.4.0 — Phase 2C Progress Claim & Retention Tracking
**Platform:** Installable PWA for desktop and mobile browsers  
**Hosting:** GitHub Pages  
**Storage:** Local IndexedDB (this browser profile)

## Features
- Customer and Project management
- Local IndexedDB persistence
- JSON full backup and restore (supports Phase 1 backups)
- PWA installation and offline application shell
- Excel import code and import-history stores are retained but the user interface is temporarily paused
- Progress claim amounts, approval values, claim dates and payment receipts
- Retention accrual from approved progress claims, with configurable withholding rate and contract cap
- Handover-triggered release reminders and a two-year first-claim fallback for half of retention
- English retention request letters, ready to print or save as PDF
- Retention request sent / awaiting payment tracking
- Configurable sender details for retention request letters
- Dashboard toast reminders when retention becomes eligible

## Excel Import Notes (paused)

The import centre is temporarily unavailable in the application. Its source file and IndexedDB import history stores are retained for later reactivation.
- When re-enabled, the importer will support `.xlsx` and `.csv`. Legacy `.xls` files must first be saved as `.xlsx` or `.csv`.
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

## Updating from V0.2.x
Replace the previous application files with the files in this release. Do not delete browser data or IndexedDB. Database version 3 keeps existing Customer and Project records and adds retention settings and payment details to project records when they are edited. Existing records are not cleared.

## Retention tracking
- Default retention withholding is 10% of approved claim amounts, capped at 5% of the project's contract value. Both values can be changed per project.
- Work orders and variations can be recorded as progress claims, so their approved amounts are included in the retention calculation.
- If a project has not been handed over, the first progress claim reaching two years makes half of the accrued retention eligible to request.
- Once the handover date is reached, all outstanding retention becomes eligible to request.
- Record each claim payment and retention receipt separately. Dashboard reminders show eligible retention amounts.
- Generated request letters use English and RM amounts. Set sender details in Settings so letters include the company name, address and contact information.
- Mark a generated request as sent to track the outstanding request separately from receipts.

## Data Protection
- Business data is stored in IndexedDB in the browser profile on this device.
- Export JSON backups regularly.
- Do not commit real customer Excel files or JSON backups to a public GitHub repository.
- Restoring a backup replaces the local workspace records.
