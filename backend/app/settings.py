import os


def _flag(name: str, default: bool) -> bool:
    return os.getenv(name, "1" if default else "0").strip().lower() in {"1", "true", "yes"}


# Send the session cookie over HTTPS only. Browsers treat http://localhost as secure,
# so this can stay on in development; turn it off only for plain-http LAN testing.
COOKIE_SECURE = _flag("COOKIE_SECURE", True)

SESSION_COOKIE = "qrmenu_session"
SESSION_HOURS = int(os.getenv("SESSION_HOURS", "12"))

# Browser origins allowed to open the staff WebSocket (protects against cross-site use of the cookie).
ALLOWED_ORIGINS = {
    o.strip()
    for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
    if o.strip()
}
