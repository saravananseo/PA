# Cash Flow - personal finance PWA

A installable, offline-capable web app built from Cash-Flow.xlsx.

## Files
- index.html, styles.css, app.js - the app (no build step, no external libraries)
- data.js - starting data extracted from the workbook (Daily, Yearly, GoldLoan sheets)
- sw.js - service worker (offline caching)
- manifest.webmanifest, icons/ - install metadata

## Run locally
    cd cashflow-pwa
    python3 -m http.server 8080
    # open http://localhost:8080

## Host it (free)
Upload the folder to GitHub Pages, Netlify or Cloudflare Pages. A PWA needs HTTPS
(or localhost) to install and work offline.

## Where data lives
Your edits are saved in this browser's localStorage. Use Settings > Export backup
to keep a copy, and Restore from backup on another device.

## After changing any file
Bump CACHE_VERSION in sw.js so installed copies pick up the update.
