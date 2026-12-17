import os


def _flag(name: str, default: bool) -> bool:
    return os.getenv(name, "1" if default else "0").strip().lower() in {"1", "true", "yes"}


# Send the session cookie over HTTPS only. Browsers treat http://localhost as secure,
# so this can stay on in development; turn it off only for plain-http LAN testing.
COOKIE_SECURE = _flag("COOKIE_SECURE", True)

SESSION_COOKIE = "qrmenu_session"
SESSION_HOURS = int(os.getenv("SESSION_HOURS", "12"))

# Wrong-password limits (see login_limit.py): failures allowed per username and per address
# within the window before that address must wait.
LOGIN_WINDOW_SECONDS = int(os.getenv("LOGIN_WINDOW_SECONDS", str(15 * 60)))
LOGIN_MAX_PER_USER = int(os.getenv("LOGIN_MAX_PER_USER", "5"))
LOGIN_MAX_PER_ADDRESS = int(os.getenv("LOGIN_MAX_PER_ADDRESS", "20"))

# Browser origins allowed to open the staff WebSocket (protects against cross-site use of the cookie).
ALLOWED_ORIGINS = {
    o.strip()
    for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
    if o.strip()
}

# Uploaded menu photos (FR8). Served by the API at /media, which the browser reaches as /api/media.
MEDIA_DIR = os.getenv("MEDIA_DIR", os.path.join(os.path.dirname(os.path.dirname(__file__)), "media"))
MEDIA_URL = os.getenv("MEDIA_URL", "/api/media").rstrip("/")
MAX_PHOTO_BYTES = int(os.getenv("MAX_PHOTO_BYTES", str(2 * 1024 * 1024)))

# The customer site's address, printed into table QR codes (FR10). Use the real https domain in
# production; for phone testing on Wi-Fi use this computer's LAN address, e.g. http://192.168.1.20:3000.
PUBLIC_BASE_URL = os.getenv("PUBLIC_BASE_URL", "http://localhost:3000").rstrip("/")
