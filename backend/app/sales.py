"""Daily sales for the owner (FR11): served orders only, by Ethiopian local day (UTC+3)."""

from datetime import UTC, date, datetime, time, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from .auth import Owner
from .db import get_db
from .models import Order, OrderStatus
from .schemas import OrderOut
from .public import order_out

router = APIRouter(prefix="/owner/sales")

DB = Annotated[Session, Depends(get_db)]

# Ethiopia does not use daylight saving time, so a fixed offset is exact.
EAT = timezone(timedelta(hours=3), "EAT")


class ItemSalesOut(BaseModel):
    item_id: int | None  # None once the item has been deleted from the menu
    name: str
    quantity: int
    total_cents: int


class SalesOut(BaseModel):
    day: date
    order_count: int
    total_cents: int
    items: list[ItemSalesOut]  # what sold, by revenue then quantity, highest first
    orders: list[OrderOut]  # the served orders behind the numbers, oldest first


def today_in_ethiopia() -> date:
    return datetime.now(EAT).date()


def day_bounds_utc(day: date) -> tuple[datetime, datetime]:
    """Midnight to midnight in Addis Ababa, as UTC instants."""
    start = datetime.combine(day, time.min, tzinfo=EAT).astimezone(UTC)
    return start, start + timedelta(days=1)


def item_breakdown(orders: list[Order]) -> list[ItemSalesOut]:
    """Sum the order lines per menu item. Lines of a deleted item are grouped by their name."""
    totals: dict[object, ItemSalesOut] = {}
    for order in orders:
        for line in order.lines:
            key = line.item_id if line.item_id is not None else ("name", line.name)
            row = totals.get(key)
            if row is None:
                row = totals[key] = ItemSalesOut(item_id=line.item_id, name=line.name, quantity=0, total_cents=0)
            row.name = line.name  # orders are oldest first, so the latest name wins after a rename
            row.quantity += line.quantity
            row.total_cents += line.unit_price_cents * line.quantity
    return sorted(totals.values(), key=lambda r: (-r.total_cents, -r.quantity, r.name.lower()))


@router.get("")
def daily_sales(owner: Owner, db: DB,
                day: Annotated[date | None, Query(description="YYYY-MM-DD, Ethiopian local date")] = None) -> SalesOut:
    day = day or today_in_ethiopia()
    start, end = day_bounds_utc(day)
    orders = db.scalars(
        select(Order)
        .where(
            Order.shop_id == owner.shop_id,
            Order.status == OrderStatus.served,  # count served orders only
            Order.created_at >= start,
            Order.created_at < end,
        )
        .order_by(Order.created_at, Order.id)
        .options(selectinload(Order.lines), selectinload(Order.table))
    ).all()
    return SalesOut(
        day=day,
        order_count=len(orders),
        total_cents=sum(o.total_cents for o in orders),
        items=item_breakdown(orders),
        orders=[order_out(o, owner.shop) for o in orders],
    )
