"""Owner menu management: categories, items, prices, photos and sold out (FR8, FR9)."""

import os
import secrets
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Request, status
from pydantic import AfterValidator, BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload
from starlette.concurrency import run_in_threadpool

from . import settings
from .auth import Owner
from .db import get_db
from .models import Category, Item

router = APIRouter(prefix="/owner")

DB = Annotated[Session, Depends(get_db)]
Id = Annotated[int, Path(ge=1)]

MAX_PRICE_CENTS = 10_000_000  # 100,000 birr: anything above is a typing mistake


def _clean_name(value: str) -> str:
    value = " ".join(value.split())
    if not value:
        raise ValueError("Name is required.")
    return value


CategoryName = Annotated[str, Field(max_length=80), AfterValidator(_clean_name)]
ItemName = Annotated[str, Field(max_length=120), AfterValidator(_clean_name)]
Price = Annotated[int, Field(gt=0, le=MAX_PRICE_CENTS, strict=True)]  # price is above zero
Position = Annotated[int, Field(ge=0, le=1000)]


class CategoryIn(BaseModel):
    name: CategoryName
    position: Position | None = None  # default: after the others


class CategoryPatch(BaseModel):
    name: CategoryName | None = None
    position: Position | None = None


class ItemIn(BaseModel):
    category_id: int
    name: ItemName
    price_cents: Price
    available: bool = True
    position: Position | None = None  # default: after the others


class ItemPatch(BaseModel):
    category_id: int | None = None
    name: ItemName | None = None
    price_cents: Price | None = None
    available: bool | None = None
    position: Position | None = None


class OwnerItemOut(BaseModel):
    id: int
    category_id: int
    name: str
    price_cents: int
    photo_url: str | None
    available: bool
    position: int


class OwnerCategoryOut(BaseModel):
    id: int
    name: str
    position: int
    items: list[OwnerItemOut]


def item_out(item: Item) -> OwnerItemOut:
    return OwnerItemOut(
        id=item.id, category_id=item.category_id, name=item.name, price_cents=item.price_cents,
        photo_url=item.photo_url, available=item.available, position=item.position,
    )


def category_out(c: Category) -> OwnerCategoryOut:
    return OwnerCategoryOut(id=c.id, name=c.name, position=c.position, items=[item_out(i) for i in c.items])


def own_category(db: Session, owner, category_id: int) -> Category:
    category = db.get(Category, category_id)
    if category is None or category.shop_id != owner.shop_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Category not found")
    return category


def own_item(db: Session, owner, item_id: int) -> Item:
    item = db.get(Item, item_id)
    if item is None or item.shop_id != owner.shop_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Item not found")
    return item


def _next_position(db: Session, query) -> int:
    highest = db.scalar(query)
    return 0 if highest is None else min(highest + 1, 1000)


@router.get("/menu")
def owner_menu(owner: Owner, db: DB) -> list[OwnerCategoryOut]:
    """Every category, including empty ones, with every item."""
    categories = db.scalars(
        select(Category).where(Category.shop_id == owner.shop_id)
        .order_by(Category.position, Category.id)
        .options(selectinload(Category.items))
    ).all()
    return [category_out(c) for c in categories]


@router.post("/categories", status_code=status.HTTP_201_CREATED)
def add_category(body: CategoryIn, owner: Owner, db: DB) -> OwnerCategoryOut:
    position = body.position
    if position is None:
        position = _next_position(db, select(func.max(Category.position)).where(Category.shop_id == owner.shop_id))
    category = Category(shop_id=owner.shop_id, name=body.name, position=position)
    db.add(category)
    db.commit()
    return category_out(category)


@router.patch("/categories/{category_id}")
def edit_category(category_id: Id, body: CategoryPatch, owner: Owner, db: DB) -> OwnerCategoryOut:
    category = own_category(db, owner, category_id)
    for field, value in body.model_dump(exclude_none=True).items():
        setattr(category, field, value)
    db.commit()
    return category_out(category)


@router.post("/items", status_code=status.HTTP_201_CREATED)
def add_item(body: ItemIn, owner: Owner, db: DB) -> OwnerItemOut:
    own_category(db, owner, body.category_id)
    fields = body.model_dump()
    if fields["position"] is None:
        fields["position"] = _next_position(db, select(func.max(Item.position)).where(Item.category_id == body.category_id))
    item = Item(shop_id=owner.shop_id, **fields)
    db.add(item)
    db.commit()
    return item_out(item)


@router.patch("/items/{item_id}")
def edit_item(item_id: Id, body: ItemPatch, owner: Owner, db: DB) -> OwnerItemOut:
    """Edit an item or switch it sold out (FR9). Orders already placed keep their own prices."""
    item = own_item(db, owner, item_id)
    changes = body.model_dump(exclude_none=True)
    if "category_id" in changes:
        own_category(db, owner, changes["category_id"])
    for field, value in changes.items():
        setattr(item, field, value)
    db.commit()
    return item_out(item)


# --- photos ---------------------------------------------------------------

_SIGNATURES = {
    b"\xff\xd8\xff": ".jpg",
    b"\x89PNG\r\n\x1a\n": ".png",
}


def _image_extension(data: bytes) -> str | None:
    """Decide the type from the file's bytes, not its name or the browser's word for it."""
    for magic, ext in _SIGNATURES.items():
        if data.startswith(magic):
            return ext
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp"
    return None


def _remove_photo_file(item: Item) -> None:
    if item.photo_url and item.photo_url.startswith(settings.MEDIA_URL + "/"):
        name = os.path.basename(item.photo_url)
        try:
            os.remove(os.path.join(settings.MEDIA_DIR, name))
        except FileNotFoundError:
            pass


@router.put("/items/{item_id}/photo")
async def upload_photo(item_id: Id, request: Request, owner: Owner, db: DB) -> OwnerItemOut:
    """The request body is the image itself (JPEG, PNG or WebP), at most MAX_PHOTO_BYTES."""
    item = await run_in_threadpool(own_item, db, owner, item_id)
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > settings.MAX_PHOTO_BYTES:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, _too_big())

    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > settings.MAX_PHOTO_BYTES:  # don't trust Content-Length alone
            raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, _too_big())
    ext = _image_extension(bytes(data[:16]))
    if ext is None:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Use a JPEG, PNG or WebP photo.")

    return await run_in_threadpool(_save_photo, db, item, bytes(data), ext)


def _save_photo(db: Session, item: Item, data: bytes, ext: str) -> OwnerItemOut:
    os.makedirs(settings.MEDIA_DIR, exist_ok=True)
    name = secrets.token_urlsafe(12) + ext
    with open(os.path.join(settings.MEDIA_DIR, name), "wb") as f:
        f.write(data)
    _remove_photo_file(item)
    item.photo_url = f"{settings.MEDIA_URL}/{name}"
    db.commit()
    return item_out(item)


@router.delete("/items/{item_id}/photo")
def delete_photo(item_id: Id, owner: Owner, db: DB) -> OwnerItemOut:
    item = own_item(db, owner, item_id)
    _remove_photo_file(item)
    item.photo_url = None
    db.commit()
    return item_out(item)


def _too_big() -> str:
    return f"The photo is too large. The limit is {settings.MAX_PHOTO_BYTES // (1024 * 1024)} MB."
