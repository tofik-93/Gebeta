# QR Menu starter

Menu API (FastAPI) and menu page (Next.js). Ordering, login and live updates are not built yet.

## Backend (terminal 1)
    cp .env.example .env          # set a password
    docker compose up -d
    cd backend
    python3 -m venv .venv && source .venv/bin/activate
    pip install -r requirements.txt
    export DATABASE_URL=postgresql+psycopg://menu:YOUR_PASSWORD@127.0.0.1:5432/menu
    uvicorn main:app --reload

Skip Docker and DATABASE_URL to try it with SQLite.
On Windows, activate with `.venv\Scripts\activate` and use `$env:DATABASE_URL="..."` in PowerShell.

## Frontend (terminal 2)
    cd frontend
    npm install
    npm run dev

Open http://localhost:3000/shop1/table/5

## Tests
    cd backend && pytest
