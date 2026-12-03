# QR Menu

Customers scan the QR code on their table, browse the menu, and send an order; they pay at the café.

Built so far (build steps 1–2 of the requirements):

| | |
|---|---|
| FR2 Menu | Items by category, price in birr, optional photo; sold-out items can't be added |
| FR3 Cart | Add / change (1–20) / remove; the server prices the cart after every change |
| FR4 Ordering | Review table, items, total, send; empty carts rejected; double taps make one order; prices copied into the order |
| FR1 (partial) | `/shop1/table/5` opens that table's menu; unknown shop or table shows an error page |
| FR5 (partial) | Order status page at an unguessable link; refreshes every 5 s until WebSockets land (step 4) |

Not yet: login, staff and owner pages, WebSockets, QR code generation, sales.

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
    python -m app.seed            # sample café with tables 1–10
    python -m uvicorn app.main:app --reload

Skip Docker and DATABASE_URL to use a local SQLite file instead.
After changing `app/models.py`, create a migration with
`alembic revision --autogenerate -m "what changed"` and review it before committing.

## Frontend (terminal 2)

    cd frontend
    npm install
    npm run dev

Open http://localhost:3000/shop1/table/5. The browser calls `/api/...`, which Next forwards
to the backend (`API_URL`, default `http://127.0.0.1:8000`).

## Tests

    cd backend && pytest

## Notes

- Money is stored as whole santim (`price_cents`, 100 = 1 birr) so totals are exact.
- Order times are stored in UTC and shown in Addis Ababa time.
