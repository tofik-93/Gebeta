# QR Menu

Customers scan the QR code on their table, browse the menu, and send an order; they pay at the café.

All twelve requirements of the first version are built:

| | |
|---|---|
| FR2 Menu | Items by category, price in birr, optional photo; sold-out items can't be added |
| FR3 Cart | Add / change (1–20) / remove; the server prices the cart after every change |
| FR4 Ordering | Review table, items, total, send; empty carts rejected; double taps make one order; prices copied into the order |
| FR1 QR scan | `/shop1/table/5` opens that table's menu; unknown shop or table shows an error page |
| FR5 Order status | Unguessable link; new / accepted / rejected / served arrive live over a WebSocket |
| FR12 Access control | Staff and owner sign in (scrypt-hashed passwords, HttpOnly session cookie); each sees only their shop; owner-only check ready for owner pages |
| FR6 Order alerts | `/staff/orders` shows table, items, total and time; new orders arrive live, highlighted with a chime |
| FR7 Order handling | Accept / reject new orders, mark accepted ones served; other changes are refused |
| FR8 Menu management | `/owner/menu`: add and edit categories and items, prices and photos (JPEG/PNG/WebP, max 2 MB); name required, price above zero |
| FR9 Sold out | One switch per item; the server refuses orders containing sold-out items |
| FR10 Table codes | `/owner/tables`: add tables (one or a range; numbers unique per shop), download each QR code as SVG, or print all as cut-out cards |
| FR11 Daily sales | `/owner/sales`: count and total of served orders for an Ethiopian local day (UTC+3), what sold (quantity, total and share per item, best sellers first), and the orders behind them |
| Item notes | Customers can add a short note to each item ("no sugar"), shown to staff on the order |
| Call waiter / bill | Buttons on the table's menu; staff see the call live with a chime and mark it done (unanswered calls lapse after 30 minutes) |
| Your orders | The table's menu lists the orders sent from that phone in the last 12 hours, with their live status, each linking back to its status page |
| To prepare | `/staff/orders` totals each item across all accepted orders ("7 × Tea"), most first, and flags items with customer notes, so the kitchen can make them in batches |
| Calls screen | `/staff/calls`: only the waiter and bill calls, in large print for a tablet at the waiters' station; tables waiting over 5 minutes turn red |

## Backend (terminal 1)

    cp .env.example .env          # set a password
    docker compose up -d
    cd backend
    python -m venv .venv
    source .venv/bin/activate     # Windows: .venv\Scripts\activate
    pip install -r requirements.txt
    export DATABASE_URL=postgresql+psycopg://menu:YOUR_PASSWORD@127.0.0.1:5432/menu
                                  # PowerShell: $env:DATABASE_URL="..."
    alembic upgrade head          # create / update the tables
    python -m app.seed            # sample café, tables 1–10, demo sign-ins
    python -m uvicorn app.main:app --reload

Skip Docker and DATABASE_URL to use a local SQLite file instead.
After changing `app/models.py`, create a migration with
`alembic revision --autogenerate -m "what changed"` and review it before committing.

### Accounts

`python -m app.seed` prints two development sign-ins (`owner1`, `staff1`). For real accounts:

    python -m app.users add shop1 abebe --role staff     # asks for the password
    python -m app.users password abebe                   # reset; signs out everywhere
    python -m app.users disable abebe

## Frontend (terminal 2)

    cd frontend
    npm install
    npm run dev

- Customer: http://localhost:3000/shop1/table/5
- Staff: http://localhost:3000/staff/orders (signs in at `/login`)
- Owner: http://localhost:3000/owner/menu, `/owner/tables`, `/owner/sales`

The browser calls `/api/...`, which Next forwards to the backend (`API_URL`, default
`http://127.0.0.1:8000`). WebSockets go straight to the backend, because Next rewrites do not
carry them: by default the same host on port 8000, or set `NEXT_PUBLIC_WS_URL`
(e.g. `wss://menu.example.com/api`) when Caddy serves both.

### Trying a QR code with a phone

Phones can't open `localhost`. Put the phone on the same Wi-Fi, start the backend with
`PUBLIC_BASE_URL=http://<this computer's LAN IP>:3000`, `COOKIE_SECURE=0` and that address added to
`ALLOWED_ORIGINS`, run the frontend with `npm run dev -- -H 0.0.0.0`, and scan a code from `/owner/tables`.

## Tests

    cd backend && pytest

## Settings (backend environment)

| Variable | Default | |
|---|---|---|
| `DATABASE_URL` | SQLite file | PostgreSQL in Docker or production |
| `COOKIE_SECURE` | `1` | Session cookie over HTTPS only. Browsers accept it on `http://localhost`; set `0` only to test from a phone on plain-http LAN |
| `SESSION_HOURS` | `12` | How long a sign-in lasts |
| `LOGIN_MAX_PER_USER` / `LOGIN_MAX_PER_ADDRESS` / `LOGIN_WINDOW_SECONDS` | `5` / `20` / `900` | Wrong-password limits |
| `PUBLIC_BASE_URL` | `http://localhost:3000` | The customer site address printed into QR codes. Set the real `https://` domain before printing |
| `MEDIA_DIR` | `backend/media` | Where uploaded photos are kept; use a persistent volume in production |
| `MAX_PHOTO_BYTES` | `2097152` (2 MB) | Largest photo accepted |
| `ALLOWED_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Sites allowed to open the staff WebSocket; add your real domain |

## Notes

- Money is stored as whole santim (`price_cents`, 100 = 1 birr) so totals are exact.
- Order times are stored in UTC and shown in Addis Ababa time. Sales count an order on the
  day it was placed.
- Live updates are sent from inside the single backend process. Running several backend workers
  would need a shared broker (PostgreSQL LISTEN/NOTIFY or Redis); see `app/realtime.py`.
- Wrong passwords are limited per address: 5 for one username, or 20 in all, within 15 minutes,
  then that address waits. Counts are kept in memory (reset on restart). Behind a proxy, start
  uvicorn with `--forwarded-allow-ips=<proxy address>` so each customer's real address is used,
  not the proxy's.
