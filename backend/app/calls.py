"""Call a waiter or ask for the bill from the table; staff see it live and mark it done."""

from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Response, status
from pydantic import BaseModel, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from .auth import CurrentUser
from .db import get_db
from .models import CallKind, Shop, TableCall, utcnow
from .public import ShopSlug, TableNumber, get_shop, get_table
from .realtime import hub

router = APIRouter()

DB = Annotated[Session, Depends(get_db)]

# A call nobody marked done stops showing after this, so the customer can call again.
OPEN_FOR = timedelta(minutes=30)


class CallIn(BaseModel):
    kind: CallKind


class CallOut(BaseModel):
    id: int
    table_number: int
    kind: CallKind
    created_at: datetime
    done: bool

    @field_validator("created_at")
    @classmethod
    def _as_utc(cls, value: datetime) -> datetime:
        return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def call_out(call: TableCall) -> CallOut:
    return CallOut(id=call.id, table_number=call.table.number, kind=call.kind,
                   created_at=call.created_at, done=call.done_at is not None)


def _open_calls(shop: Shop, table_id: int | None = None):
    query = select(TableCall).where(
        TableCall.shop_id == shop.id,
        TableCall.done_at.is_(None),
        TableCall.created_at >= utcnow() - OPEN_FOR,
    )
    if table_id is not None:
        query = query.where(TableCall.table_id == table_id)
    return query.order_by(TableCall.created_at, TableCall.id).options(selectinload(TableCall.table))


def _publish(call: TableCall) -> None:
    hub.publish(f"shop:{call.shop_id}", {"type": "call", "call": call_out(call).model_dump(mode="json")})


@router.post("/shops/{slug}/tables/{number}/calls", status_code=status.HTTP_201_CREATED)
def make_call(slug: ShopSlug, number: TableNumber, body: CallIn, db: DB, response: Response) -> CallOut:
    shop = get_shop(db, slug)
    table = get_table(db, shop, number)
    # Tapping again while a call is open does not ring the staff again.
    existing = db.scalar(_open_calls(shop, table.id).where(TableCall.kind == body.kind))
    if existing is not None:
        response.status_code = status.HTTP_200_OK
        return call_out(existing)
    call = TableCall(shop_id=shop.id, table=table, kind=body.kind)
    db.add(call)
    db.commit()
    _publish(call)
    return call_out(call)


@router.get("/shops/{slug}/tables/{number}/calls")
def table_calls(slug: ShopSlug, number: TableNumber, db: DB) -> list[CallOut]:
    shop = get_shop(db, slug)
    table = get_table(db, shop, number)
    return [call_out(c) for c in db.scalars(_open_calls(shop, table.id))]


@router.get("/staff/calls")
def staff_calls(user: CurrentUser, db: DB) -> list[CallOut]:
    return [call_out(c) for c in db.scalars(_open_calls(user.shop))]


@router.post("/staff/calls/{call_id}/done")
def finish_call(call_id: Annotated[int, Path(ge=1)], user: CurrentUser, db: DB) -> CallOut:
    call = db.scalar(select(TableCall).where(TableCall.id == call_id, TableCall.shop_id == user.shop_id))
    if call is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Call not found")
    if call.done_at is None:
        call.done_at = utcnow()
        db.commit()
        _publish(call)  # clears it from the other staff screens
    return call_out(call)
