from core.database import Base
from sqlalchemy import Column, DateTime, Integer, String, Text, UniqueConstraint


class AppData(Base):
    __tablename__ = "app_data"
    __table_args__ = (
        UniqueConstraint("project_id", "collection", "record_id", name="uq_app_data_record"),
        {"extend_existing": True},
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    project_id = Column(Integer, nullable=False, index=True)
    collection = Column(String, nullable=False)   # logical "table" name per app
    record_id = Column(String, nullable=False)    # app-supplied or auto UUID
    data = Column(Text, nullable=False)           # JSON blob
    created_at = Column(DateTime(timezone=True), nullable=True)
    updated_at = Column(DateTime(timezone=True), nullable=True)
