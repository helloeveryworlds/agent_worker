from core.database import Base
from sqlalchemy import Column, DateTime, Integer, String, Text


class Projects(Base):
    __tablename__ = "projects"
    __table_args__ = {"extend_existing": True}

    id = Column(Integer, primary_key=True, index=True, autoincrement=True, nullable=False)
    user_id = Column(String, nullable=False)
    title = Column(String, nullable=False)
    prompt = Column(String, nullable=False)
    status = Column(String, nullable=False)
    generated_code = Column(Text, nullable=True)
    sandbox_port = Column(Integer, nullable=True)
    container_id = Column(String, nullable=True)
    container_status = Column(String, nullable=True)   # running / stopped / simulated
    plan = Column(Text, nullable=True)                 # JSON array of plan steps
    created_at = Column(DateTime(timezone=True), nullable=True)
    updated_at = Column(DateTime(timezone=True), nullable=True)