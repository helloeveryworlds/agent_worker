from typing import Optional

from core.database import get_db
from dependencies.auth import get_current_user
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from schemas.auth import UserResponse
from services.user_settings import UserSettingsService
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter(prefix="/api/v1/users", tags=["users"])


class ApiKeyRequest(BaseModel):
    api_key: str


class ApiKeyStatusResponse(BaseModel):
    is_set: bool
    masked_key: Optional[str] = None


@router.put("/api-key")
async def save_api_key(
    data: ApiKeyRequest,
    db: AsyncSession = Depends(get_db),
    current_user: UserResponse = Depends(get_current_user),
):
    """Save or update user's OpenAI API key (encrypted at rest)."""
    if not data.api_key.strip():
        raise HTTPException(status_code=400, detail="API key cannot be empty")
    await UserSettingsService.set_api_key(db, current_user.id, data.api_key.strip())
    return {"message": "API key saved"}


@router.get("/api-key/status", response_model=ApiKeyStatusResponse)
async def get_api_key_status(
    db: AsyncSession = Depends(get_db),
    current_user: UserResponse = Depends(get_current_user),
):
    """Check whether user has an API key stored (returns masked value, not the real key)."""
    key = await UserSettingsService.get_api_key(db, current_user.id)
    if key:
        return ApiKeyStatusResponse(is_set=True, masked_key=UserSettingsService.mask_key(key))
    return ApiKeyStatusResponse(is_set=False)


@router.delete("/api-key")
async def delete_api_key(
    db: AsyncSession = Depends(get_db),
    current_user: UserResponse = Depends(get_current_user),
):
    """Remove user's stored API key."""
    await UserSettingsService.delete_api_key(db, current_user.id)
    return {"message": "API key removed"}
