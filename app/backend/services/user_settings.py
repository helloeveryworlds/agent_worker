from typing import Optional

from core.mask_crypto import decrypt_text, encrypt_text
from models.user_settings import UserSettings
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession


class UserSettingsService:

    @staticmethod
    async def get_api_key(db: AsyncSession, user_id: str) -> Optional[str]:
        result = await db.execute(
            select(UserSettings).where(UserSettings.user_id == user_id)
        )
        row = result.scalar_one_or_none()
        if row and row.openai_api_key:
            return decrypt_text(row.openai_api_key)
        return None

    @staticmethod
    async def set_api_key(db: AsyncSession, user_id: str, raw_key: str) -> None:
        encrypted = encrypt_text(raw_key)
        result = await db.execute(
            select(UserSettings).where(UserSettings.user_id == user_id)
        )
        row = result.scalar_one_or_none()
        if row:
            row.openai_api_key = encrypted
        else:
            db.add(UserSettings(user_id=user_id, openai_api_key=encrypted))
        await db.commit()

    @staticmethod
    async def delete_api_key(db: AsyncSession, user_id: str) -> None:
        result = await db.execute(
            select(UserSettings).where(UserSettings.user_id == user_id)
        )
        row = result.scalar_one_or_none()
        if row:
            row.openai_api_key = None
            await db.commit()

    @staticmethod
    def mask_key(key: str) -> str:
        if len(key) <= 8:
            return "***"
        return key[:7] + "..." + key[-4:]
