from models.base import BaseModel
from sqlalchemy import Column, String, Text


class UserSettings(BaseModel):
    __tablename__ = "user_settings"

    user_id = Column(String(255), nullable=False, unique=True, index=True)
    openai_api_key = Column(Text, nullable=True)
