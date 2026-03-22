"""
App-Data Router — persistent key-value store for generated apps.

Generated apps call these endpoints via `window.DB` (injected by the builder).
No JWT required: the project_id in the URL is the isolation key.

Routes:
  GET    /api/v1/app-data/{project_id}/{collection}             → list records
  PUT    /api/v1/app-data/{project_id}/{collection}/{record_id} → upsert record
  DELETE /api/v1/app-data/{project_id}/{collection}/{record_id} → delete record
  DELETE /api/v1/app-data/{project_id}/{collection}             → clear collection
"""
import json
import logging
from datetime import datetime
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from models.app_data import AppData

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/app-data", tags=["app-data"])


# ── helpers ───────────────────────────────────────────────────────────────────

def _row_to_dict(row: AppData) -> Dict[str, Any]:
    try:
        return json.loads(row.data)
    except Exception:
        return {"_raw": row.data}


# ── list ──────────────────────────────────────────────────────────────────────

@router.get("/{project_id}/{collection}")
async def list_records(
    project_id: int,
    collection: str,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(AppData)
        .where(AppData.project_id == project_id, AppData.collection == collection)
        .order_by(AppData.created_at)
    )
    rows = result.scalars().all()
    return [_row_to_dict(r) for r in rows]


# ── upsert ────────────────────────────────────────────────────────────────────

@router.put("/{project_id}/{collection}/{record_id}")
async def upsert_record(
    project_id: int,
    collection: str,
    record_id: str,
    payload: Dict[str, Any],
    db: AsyncSession = Depends(get_db),
):
    now = datetime.now()
    data_str = json.dumps({**payload, "id": record_id})

    existing = await db.execute(
        select(AppData).where(
            AppData.project_id == project_id,
            AppData.collection == collection,
            AppData.record_id == record_id,
        )
    )
    row = existing.scalar_one_or_none()

    if row:
        row.data = data_str
        row.updated_at = now
    else:
        row = AppData(
            project_id=project_id,
            collection=collection,
            record_id=record_id,
            data=data_str,
            created_at=now,
            updated_at=now,
        )
        db.add(row)

    await db.commit()
    return _row_to_dict(row)


# ── delete record ──────────────────────────────────────────────────────────────

@router.delete("/{project_id}/{collection}/{record_id}", status_code=204)
async def delete_record(
    project_id: int,
    collection: str,
    record_id: str,
    db: AsyncSession = Depends(get_db),
):
    await db.execute(
        delete(AppData).where(
            AppData.project_id == project_id,
            AppData.collection == collection,
            AppData.record_id == record_id,
        )
    )
    await db.commit()


# ── clear collection ───────────────────────────────────────────────────────────

@router.delete("/{project_id}/{collection}", status_code=204)
async def clear_collection(
    project_id: int,
    collection: str,
    db: AsyncSession = Depends(get_db),
):
    await db.execute(
        delete(AppData).where(
            AppData.project_id == project_id,
            AppData.collection == collection,
        )
    )
    await db.commit()
