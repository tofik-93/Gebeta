from fastapi import FastAPI

from . import public

app = FastAPI(title="QR Menu API")
app.include_router(public.router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
