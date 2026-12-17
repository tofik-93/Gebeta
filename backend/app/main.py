import os

from fastapi import FastAPI, Request
from fastapi.staticfiles import StaticFiles

from . import auth, calls, owner, public, sales, settings, staff, tables

app = FastAPI(title="QR Menu API")
app.include_router(public.router)
app.include_router(auth.router)
app.include_router(staff.router)
app.include_router(owner.router)
app.include_router(tables.router)
app.include_router(sales.router)
app.include_router(calls.router)

os.makedirs(settings.MEDIA_DIR, exist_ok=True)
app.mount("/media", StaticFiles(directory=settings.MEDIA_DIR), name="media")


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    # Uploaded photos are served as their real type only, never guessed as HTML or script.
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    return response


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
