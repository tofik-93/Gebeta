"""Manage sign-in accounts.

    python -m app.users add <shop-slug> <username> --role staff|owner
    python -m app.users password <username>
    python -m app.users disable <username>

Passwords are typed at a prompt, never passed on the command line.
"""

import argparse
import getpass
import sys

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .db import engine
from .models import Role, Shop, User, UserSession
from .passwords import hash_password

MIN_PASSWORD = 10


def ask_password() -> str:
    first = getpass.getpass("Password: ")
    if len(first) < MIN_PASSWORD:
        sys.exit(f"Use at least {MIN_PASSWORD} characters.")
    if getpass.getpass("Again: ") != first:
        sys.exit("The passwords do not match.")
    return first


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.users")
    sub = parser.add_subparsers(dest="cmd", required=True)
    add = sub.add_parser("add")
    add.add_argument("shop")
    add.add_argument("username")
    add.add_argument("--role", choices=[r.value for r in Role], default="staff")
    sub.add_parser("password").add_argument("username")
    sub.add_parser("disable").add_argument("username")
    args = parser.parse_args()
    username = args.username.strip().lower()

    with Session(engine) as db:
        user = db.scalar(select(User).where(User.username == username))
        if args.cmd == "add":
            if user:
                sys.exit(f"{username} already exists.")
            shop = db.scalar(select(Shop).where(Shop.slug == args.shop))
            if shop is None:
                sys.exit(f"No shop called {args.shop}.")
            db.add(User(shop_id=shop.id, username=username, role=Role(args.role),
                        password_hash=hash_password(ask_password())))
        else:
            if user is None:
                sys.exit(f"No user called {username}.")
            if args.cmd == "password":
                user.password_hash = hash_password(ask_password())
                user.active = True
            else:
                user.active = False
            db.execute(delete(UserSession).where(UserSession.user_id == user.id))  # sign out everywhere
        db.commit()
    print("Done.")


if __name__ == "__main__":
    main()
