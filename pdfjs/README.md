# pdf.js

Mozilla pdf.js 6.5.438 from `pdfjs-dist`, kept under the old file names.

- `pdf.min.js`, `pdf.worker.min.js`: the modern build (`build/pdf.min.mjs`, `pdf.worker.min.mjs`). It calls recent
  JavaScript (Map.getOrInsertComputed, Math.sumPrecise, Promise.try, Uint8Array base64) without checking.
- `legacy/`: the legacy build (`legacy/build/...`) with the core-js polyfills for older phones (iOS before 26, Android
  Chrome before 2025). About ten times slower in a current browser, so `rdPdfLib` in `src/reader.js` loads it only
  when the browser lacks those functions.
- `cmaps-ko.json`: the Korean CMaps from the same release, packed into one file for the demo artifact.

To update: `npm pack pdfjs-dist@<version>`, copy both builds over these files, keep the names, and update the
feature list in `rdPdfModern` if the new release calls other recent functions.
