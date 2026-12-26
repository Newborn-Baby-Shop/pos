# NEWBORN Baby Shop, Nilphamari

An offline-first starter POS for a grocery / super shop. The same UI runs as a browser PWA and as a Windows Electron desktop app.

## Included in this starter

- Dashboard with sales and stock summaries
- Checkout cart, discount, payment method and receipt printing
- Product catalogue, stock adjustment and low-stock alerts
- Sales history and CSV export
- Customer and supplier records
- Staff PIN sign-in and role labels
- Basic sales reports
- Barcode scanner input (USB scanners that act as keyboards)
- Barcode label print layout (JsBarcode CDN is used for barcode rendering when online)
- JSON backup export
- IndexedDB local database and PWA shell cache
- Electron Windows installer configuration
- Supabase PostgreSQL starter schema

## Run the web version locally

1. Extract the ZIP.
2. Open the folder in VS Code.
3. Start a local static server. For example, with Python installed:
   `python -m http.server 8080`
4. Open `http://localhost:8080`.
5. Sign in using the default Administrator PIN **1234**.

You can also deploy the folder as a static site to Vercel. The service worker/PWA offline cache requires HTTPS or localhost.

## Build Windows Setup.exe

Install Node.js LTS on a development computer, then in this project folder run:

```powershell
npm install
npm run dist
```

The installer will be created under `dist/`. You need Windows (or a suitable Windows build environment) to produce and test the Windows installer. Electron packages a local copy of the UI; IndexedDB data is stored separately in the app's local profile.

## Local network server and automatic sync

This project can now run as a local LAN server without a cloud subscription. The server PC stores shared records in `data/pos-data.json`; each browser keeps an IndexedDB copy and queues local changes while disconnected. The app syncs automatically about every 10 seconds when the server is reachable.

1. Export a JSON backup from the old POS using the download button in the top bar. Keep that file safe. The new server URL has separate browser storage, so existing records do not move automatically.
2. Choose the Windows PC that will remain on as the server. Double-click `Start POS Server.bat` in the project folder. If port 8080 is already in use, close the old static server first. Node.js is required; this server uses built-in Node modules and does not need `npm install`.
3. On first run, the terminal prints the server access code and LAN addresses. The code is also saved in `data/server-token.txt`. Keep it private.
4. On the server PC, open `http://localhost:8080`, sign in, open Settings, and import the JSON backup. Check products, batches, and sales before connecting other stations. The imported snapshot becomes the shared server data on first sync.
5. On each POS PC on the same private Wi-Fi/LAN, open `http://<server-PC-IP>:8080`. Enter the access code when prompted. The connection status reports when it has synced.
6. If Windows Firewall prompts, allow Node.js on Private networks only. Keep the server terminal running. Back up the `data` folder regularly; stop the server before copying it.

During an outage, keep the POS page open on each workstation so staff can continue using its local copy. When the server returns, pending changes sync automatically. If two offline stations sell stock that the server no longer has, the sale is kept locally and marked `Sync conflict · review stock` in Sales history for manual reconciliation.

## Supabase cloud setup (PIN login and shared data)

The Vercel API routes in `api/` verify staff PINs on the server and mediate access to Supabase. The browser uses a per-device session token; it never receives the Supabase secret key. The database tables have RLS enabled and are unavailable to browser roles. Supabase Auth user accounts are not used; each sale records the staff ID and name from the verified PIN session.

1. Before running the SQL, edit the seed statement in `supabase/cloud-schema.sql`: replace `1234` with a private 4–8 digit Administrator PIN. Then open **SQL Editor**, create a query, paste the file, and run it. This creates the server-only staff, session, and shared POS data tables.
2. Deploy this repository to Vercel. In **Project Settings → Environment Variables**, add `SUPABASE_URL` (your project URL) and `SUPABASE_SECRET_KEY` (the `sb_secret_...` key from Supabase **Settings → API Keys**). Add them to Production and Preview. Never add the secret key to source files, browser settings, or GitHub.
3. Redeploy after setting the variables. Open the deployed POS and sign in as Administrator with the PIN you put in the SQL seed. You can change it later in **Staff & access → Change PIN**.
4. To seed existing records, first import your POS JSON backup in **Settings**, then click **Sync now** once. This initializes the shared cloud database from the current device. Other devices should open the same deployed Vercel URL, sign in with their PIN, and sync.

Keep regular backups. The cloud sync currently uses a versioned JSONB state record to preserve the existing offline outbox and conflict behavior. This is a starter implementation for one shop; a high-volume or multi-branch rollout should move sales and inventory to normalized, transactional tables before relying on it for accounting.

## Salesman orders and phone scanning

For an existing Supabase installation, run `supabase/add-salesman-role.sql` once in the Supabase SQL Editor, then deploy the updated app and API together. New installations can use the updated `cloud-schema.sql` instead.

1. In **Staff & access**, create a staff account with the **Salesman** role.
2. On the phone, open the deployed HTTPS POS and sign in with that PIN. Choose **Scan with camera**, allow camera access, and add the quantity. Manual barcode or SKU entry is also available.
3. Choose **Submit for review**. The order syncs to the shared pending queue without deducting stock.
4. On a cashier, manager or admin device, open **Point of sale → Review pending**, select an order, review the cart and complete payment. Stock is deducted on sale completion.

Phone camera access requires HTTPS or localhost. A plain HTTP LAN address generally cannot access the phone camera. Devices must use the same shared cloud or LAN server to exchange pending orders. Keep the salesman device connected until its order has synced.

**Network safety:** this starter server is for a trusted private LAN only. Do not port-forward it or expose it to the internet. The access code travels over ordinary HTTP on the LAN, and the included local PIN login is a demo, not strong authentication. Use a secured Wi-Fi network and Windows Firewall's Private network profile.

## Important limitations — read before real store use

This is a working **starter/MVP**, not yet a production-ready multi-terminal accounting system.

- Local browser/desktop data is stored independently per device. It does not automatically merge between devices.
- Supabase cloud synchronization requires the schema and Vercel environment setup above. The LAN server option is separate and stores data on one PC; it is not an internet backup.
- The included PIN login is a local demonstration only. It is not secure authentication. Do not use it to protect real financial data on shared or internet-facing systems.
- A sale reduces local stock, but multi-terminal concurrent stock reservations and server-side atomic checkout are not implemented yet.
- Barcode label generation loads JsBarcode from a CDN. For fully offline barcode label printing, vendor the library locally in the project.
- Receipt printing uses the browser/Electron print dialog. Printer-specific ESC/POS direct printing and cash-drawer control need hardware testing.
- Purchase receiving, supplier payments, VAT configuration, cash shifts, audit logs and advanced permissions are future modules.

## Recommended production rollout

1. Create a Supabase project and apply `supabase/cloud-schema.sql` in the SQL Editor.
2. Decide store and branch structure, staff roles and data retention.
3. Set the Supabase secret key only in Vercel server environment variables. The PIN API checks staff sessions before using this key; never use it in client code.
4. Add an outbox sync queue with unique transaction IDs, idempotent server checkout and stock conflict handling.
5. Test multiple cashiers and multiple terminals with network interruptions.
6. Test your exact thermal printer, label printer and barcode scanner models.
7. Add scheduled encrypted backups and restore drills before entering real stock/sales.

## Suggested next milestones

- Phase 1: verify this local MVP on your target Windows PCs and printers.
- Phase 2: secure cloud login, store setup and multi-device sync.
- Phase 3: purchases, supplier balances, returns, expenses, expiry tracking and VAT.
- Phase 4: deployment, signed installer, automated backups and operational testing.

## Project structure

```
grocery-pos/
  index.html
  styles.css
  app.js
  manifest.webmanifest
  sw.js
  package.json
  electron/
    main.cjs
  supabase/
    schema.sql
  README.md
```
