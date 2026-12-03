"""Staff order screen: list, live feed and status changes (FR6, FR7)."""

from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, WebSocket, status
from pydantic import BaseModel
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload
from starlette.concurrency import run_in_threadpool

from . import settings
from .auth import CurrentUser, user_from_token
from .db import engine, get_db
from .models import ALLOWED_TRANSITIONS, Order, OrderStatus, utcnow
from .public import order_out, publish_order
from .realtime import hub, pump
from .schemas import OrderOut

router = APIRouter()

DB = Annotated[Session, Depends(get_db)]
RECENT = timedelta(hours=24)


class StatusIn(BaseModel):
    status: OrderStatus


@router.get("/staff/orders")
def list_orders(user: CurrentUser, db: DB) -> list[OrderOut]:
    """Open orders, plus everything from the last 24 hours, newest first."""
    orders = db.scalars(
        select(Order)
        .where(
            Order.shop_id == user.shop_id,
            or_(Order.status.in_([OrderStatus.new, OrderStatus.accepted]),
                Order.created_at >= utcnow() - RECENT),
        )
        .order_by(Order.created_at.desc(), Order.id.desc())
        .limit(200)
        .options(selectinload(Order.lines), selectinload(Order.table))
    ).all()
    return [order_out(o, user.shop) for o in orders]


@router.post("/staff/orders/{public_id}/status")
def change_status(public_id: Annotated[str, Path(max_length=32)], body: StatusIn,
                  user: CurrentUser, db: DB) -> OrderOut:
    order = db.scalar(
        select(Order)
        .where(Order.public_id == public_id, Order.shop_id == user.shop_id)  # own shop only
        .with_for_update()  # two staff pressing at once: the second sees the first's change
    )
    if order is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Order not found")
    if body.status not in ALLOWED_TRANSITIONS[order.status]:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"An order that is {order.status.value} cannot become {body.status.value}.",
        )
    order.status = body.status
    db.commit()
    out = order_out(order, user.shop)
    publish_order(order.shop_id, out)
    return out


def _ws_user(token: str | None):
    with Session(engine) as db:
        user = user_from_token(db, token)
        return (user.id, user.shop_id) if user else None


@router.websocket("/ws/staff")
async def staff_feed(websocket: WebSocket) -> None:
    origin = websocket.headers.get("origin")
    if origin is not None and origin not in settings.ALLOWED_ORIGINS:
        await websocket.close(code=1008)
        return
    found = await run_in_threadpool(_ws_user, websocket.cookies.get(settings.SESSION_COOKIE))
    if found is None:
        await websocket.close(code=1008)
        return
    _, shop_id = found
    with hub.subscribe(f"shop:{shop_id}") as queue:
        await websocket.accept()
        await websocket.send_json({"type": "ready"})
        await pump(websocket, queue)


def _order_snapshot(public_id: str) -> OrderOut | None:
    with Session(engine) as db:
        order = db.scalar(select(Order).where(Order.public_id == public_id))
        return order_out(order, order.table.shop) if order else None


@router.websocket("/ws/orders/{public_id}")
async def order_feed(websocket: WebSocket, public_id: str) -> None:
    """A customer's status page. Knowing the unguessable public id is the permission."""
    if len(public_id) > 32:
        await websocket.close(code=1008)
        return
    with hub.subscribe(f"order:{public_id}") as queue:
        # Subscribe first, then read, so a change in between is not missed.
        snapshot = await run_in_threadpool(_order_snapshot, public_id)
        if snapshot is None:
            await websocket.close(code=1008)
            return
        await websocket.accept()
        await websocket.send_json({"type": "order", "order": snapshot.model_dump(mode="json")})
        await pump(websocket, queue)
