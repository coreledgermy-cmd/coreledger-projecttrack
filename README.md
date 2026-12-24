# CORELEDGER ProjectTrack — Phase 1 Foundation

A local-first, installable PWA for managing CORELEDGER STUDIO construction customers and projects.

## Phase 1 features
- Customer create, view, edit, search and delete
- Project create, view, edit, search, filter and delete
- Customer-to-project relationship
- Contract value stored as integer MYR sen
- Dashboard portfolio summary
- Local IndexedDB persistence
- Full JSON backup and restore
- PWA manifest and service worker for install/offline app shell
- Responsive desktop and mobile layout

## Run locally
Use a local static web server (not `file://`). For example:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000` in Chrome or Edge.

## Publish with GitHub Pages
1. Create a new GitHub repository, e.g. `coreledger-projecttrack`.
2. Upload the contents of this folder to the repository root (not the parent folder).
3. In repository Settings → Pages, select deploy from the `main` branch and `/ (root)`.
4. Open the published HTTPS URL in Chrome or Edge.
5. Use the browser's Install app option to install ProjectTrack.

All asset paths are relative so the app supports GitHub Pages project subpaths.

## Data storage and privacy
Business records are stored in IndexedDB in the browser profile on this device. GitHub Pages only hosts static application files. Do not commit customer records, SQL exports, backup JSON files or private documents to the repository. Export a backup regularly. Clearing browser data can remove locally stored records.

## Phase 1 data model
- `customers`: customer identity and contact information
- `projects`: project identity, customer relationship, status, dates, contract value, DLP period and remarks
- `settings`: application settings and backup metadata
- `activityLogs`: create/update/delete audit trail

## Technical note
Phase 1 uses the browser's native IndexedDB API directly to keep the deployable app self-contained and avoid a runtime CDN dependency. This preserves the selected local-first database architecture; a wrapper such as Dexie can be introduced later if the schema complexity warrants it.

## Current limitations
- Excel import is planned for Phase 2.
- Retention calculation and milestones are planned for Phase 3.
- Payment, reminders and documents are not implemented yet.
- Local browser storage is not a substitute for a separate backup.


## V0.1.1 Fixes
- Fixed an event-flow error after saving Customer and Project records that prevented the current page from re-rendering immediately.
- Refreshes the in-memory customer cache after Customer create/update.
- Waits for the affected views and Dashboard to finish rendering after save.
- Updated the Service Worker cache name so installed PWA clients can receive the new application files.
