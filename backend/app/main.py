from fastapi import FastAPI

from . import auth, public, staff

app = FastAPI(title="QR Menu API")
app.include_router(public.router)
app.include_router(auth.router)
app.include_router(staff.router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
