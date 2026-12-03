"""Owner tables: create tables and download a printable QR code for each (FR10)."""

from typing import Annotated
from urllib.parse import quote

import qrcode
import qrcode.image.svg
from fastapi import APIRouter, Depends, HTTPException, Path, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import settings
from .auth import Owner
from .db import get_db
from .models import Shop, Table

router = APIRouter(prefix="/owner/tables")

DB = Annotated[Session, Depends(get_db)]
MAX_TABLE = 10_000  # same limit as the customer route
TableNumber = Annotated[int, Path(ge=1, le=MAX_TABLE)]


class TableIn(BaseModel):
    number: int = Field(ge=1, le=MAX_TABLE, strict=True)


class TablesIn(BaseModel):
    """Add several tables at once, e.g. 1 to 12. Numbers that already exist are skipped."""
    first: int = Field(ge=1, le=MAX_TABLE, strict=True)
    last: int = Field(ge=1, le=MAX_TABLE, strict=True)


class OwnerTableOut(BaseModel):
    number: int
    url: str  # what the QR code opens


def table_url(shop: Shop, number: int) -> str:
    return f"{settings.PUBLIC_BASE_URL}/{quote(shop.slug, safe='')}/table/{number}"


def table_out(shop: Shop, table: Table) -> OwnerTableOut:
    return OwnerTableOut(number=table.number, url=table_url(shop, table.number))


def qr_svg(data: str) -> bytes:
    """An SVG QR code with a white background and the standard quiet zone, about 5 cm wide."""
    code = qrcode.QRCode(
        error_correction=qrcode.constants.ERROR_CORRECT_M,  # survives some scratches and stains
        box_size=15, border=4, image_factory=qrcode.image.svg.SvgPathFillImage,
    )
    code.add_data(data)
    code.make(fit=True)
    return code.make_image().to_string(encoding="unicode").encode()


def _tables(db: Session, shop_id: int) -> list[Table]:
    return list(db.scalars(select(Table).where(Table.shop_id == shop_id).order_by(Table.number)))


@router.get("")
def list_tables(owner: Owner, db: DB) -> list[OwnerTableOut]:
    return [table_out(owner.shop, t) for t in _tables(db, owner.shop_id)]


@router.post("", status_code=status.HTTP_201_CREATED)
def add_table(body: TableIn, owner: Owner, db: DB) -> OwnerTableOut:
    table = Table(shop_id=owner.shop_id, number=body.number)
    db.add(table)
    try:
        db.commit()
    except IntegrityError:  # table numbers are unique within a shop
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, f"Table {body.number} already exists.")
    return table_out(owner.shop, table)


@router.post("/range", status_code=status.HTTP_201_CREATED)
def add_tables(body: TablesIn, owner: Owner, db: DB) -> list[OwnerTableOut]:
    if body.last < body.first:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The last number must not be below the first.")
    if body.last - body.first >= 200:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Add at most 200 tables at a time.")
    existing = set(db.scalars(select(Table.number).where(
        Table.shop_id == owner.shop_id, Table.number.between(body.first, body.last))))
    db.add_all(Table(shop_id=owner.shop_id, number=n)
               for n in range(body.first, body.last + 1) if n not in existing)
    try:
        db.commit()
    except IntegrityError:  # someone added one of them at the same moment
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Some of these tables were just added. Try again.")
    return [table_out(owner.shop, t) for t in _tables(db, owner.shop_id)]


@router.get("/next")
def next_number(owner: Owner, db: DB) -> dict[str, int]:
    highest = db.scalar(select(func.max(Table.number)).where(Table.shop_id == owner.shop_id))
    return {"number": (highest or 0) + 1}


@router.get("/{number}/qr.svg")
def table_qr(number: TableNumber, owner: Owner, db: DB, download: bool = False) -> Response:
    table = db.scalar(select(Table).where(Table.shop_id == owner.shop_id, Table.number == number))
    if table is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Table not found")
    headers = {"Cache-Control": "private, max-age=300"}
    if download:
        headers["Content-Disposition"] = f'attachment; filename="{owner.shop.slug}-table-{number}.svg"'
    return Response(qr_svg(table_url(owner.shop, number)), media_type="image/svg+xml", headers=headers)
