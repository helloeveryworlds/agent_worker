from core.database import Base
from sqlalchemy import Column, DateTime, Integer, String


class Project_logs(Base):
    __tablename__ = "project_logs"
    __table_args__ = {"extend_existing": True}

    id = Column(Integer, primary_key=True, index=True, autoincrement=True, nullable=False)
    user_id = Column(String, nullable=False)
    project_id = Column(Integer, nullable=False)
    message = Column(String, nullable=False)
    log_type = Column(String, nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=True)