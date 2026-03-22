"""
Builder API Router - Endpoints for the AI Software Engineer MVP.
Handles project creation, AI code generation with SSE streaming,
log retrieval, and preview serving.
"""
import json
import logging
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import HTMLResponse, StreamingResponse
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from dependencies.auth import get_current_user
from core.auth import decode_access_token
from schemas.auth import UserResponse
from services.projects import ProjectsService
from services.project_logs import Project_logsService
from services.builder import ManagerAgent, SandboxManager

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/builder", tags=["builder"])


# ---------- Request/Response Schemas ----------

class CreateProjectRequest(BaseModel):
    prompt: str


class CreateProjectResponse(BaseModel):
    id: int
    title: str
    prompt: str
    status: str
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class GenerateRequest(BaseModel):
    project_id: int


class GenerateResponse(BaseModel):
    status: str
    project_id: int
    container_id: Optional[str] = None
    sandbox_port: Optional[int] = None
    message: str


class LogEntry(BaseModel):
    id: int
    project_id: int
    message: str
    log_type: str
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class LogsResponse(BaseModel):
    items: list[LogEntry]
    total: int


class ProjectStatusResponse(BaseModel):
    id: int
    title: str
    prompt: str
    status: str
    container_id: Optional[str] = None
    sandbox_port: Optional[int] = None
    container_status: Optional[str] = None
    plan: Optional[List[str]] = None
    has_preview: bool
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class PlanRequest(BaseModel):
    prompt: str


class PlanResponse(BaseModel):
    project_id: int
    title: str
    plan: List[str]


class UpdatePlanRequest(BaseModel):
    plan: List[str]


class ProjectDetailResponse(ProjectStatusResponse):
    """Full project detail including generated code (used by single-project endpoint)."""
    generated_code: Optional[str] = None


class ResumeResponse(BaseModel):
    project_id: int
    preview_url: str
    container_status: str


# ---------- Routes ----------

@router.post("/create", response_model=CreateProjectResponse, status_code=201)
async def create_project(
    data: CreateProjectRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Create a new project from a user prompt."""
    logger.info(f"Creating project for user {current_user.id}")
    service = ProjectsService(db)

    title = data.prompt[:60].strip()
    if len(data.prompt) > 60:
        title += "..."

    try:
        project = await service.create(
            {
                "title": title,
                "prompt": data.prompt,
                "status": "pending",
                "created_at": datetime.now(),
                "updated_at": datetime.now(),
            },
            user_id=str(current_user.id),
        )
        if not project:
            raise HTTPException(status_code=400, detail="Failed to create project")
        return project
    except Exception as e:
        logger.error(f"Error creating project: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/plan", response_model=PlanResponse, status_code=201)
async def generate_plan(
    data: PlanRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Create a project and generate the build plan. Returns plan for user review before building."""
    service = ProjectsService(db)
    title = data.prompt[:60].strip() + ("..." if len(data.prompt) > 60 else "")
    project = await service.create(
        {"title": title, "prompt": data.prompt, "status": "planning",
         "created_at": datetime.now(), "updated_at": datetime.now()},
        user_id=str(current_user.id),
    )
    if not project:
        raise HTTPException(status_code=500, detail="Failed to create project")

    manager = ManagerAgent(db, str(current_user.id), user_email=current_user.email)
    try:
        api_key = await manager._resolve_api_key()
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    plan = await manager._generate_plan(data.prompt, api_key)

    await service.update(
        project.id,
        {"plan": json.dumps(plan), "updated_at": datetime.now()},
        user_id=str(current_user.id),
    )
    return PlanResponse(project_id=project.id, title=project.title, plan=plan)


@router.patch("/projects/{project_id}/plan")
async def update_plan(
    project_id: int,
    data: UpdatePlanRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Save the user-edited plan back to the project before building."""
    service = ProjectsService(db)
    project = await service.get_by_id(project_id, user_id=str(current_user.id))
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    if project.status not in ("planning", "pending"):
        raise HTTPException(status_code=400, detail="Plan can only be edited before build starts")
    await service.update(
        project_id,
        {"plan": json.dumps(data.plan), "updated_at": datetime.now()},
        user_id=str(current_user.id),
    )
    return {"message": "Plan updated"}


@router.post("/projects/{project_id}/resume", response_model=ResumeResponse)
async def resume_project(
    project_id: int,
    current_user: UserResponse = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Restart a stopped container (or recreate if removed) and return the preview URL."""
    service = ProjectsService(db)
    project = await service.get_by_id(project_id, user_id=str(current_user.id))
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    preview_url = f"/api/v1/builder/preview/{project_id}"
    sandbox = SandboxManager()

    # Real Docker container — try to start or recreate
    if project.container_id and project.container_status != "simulated":
        result = await sandbox.ensure_running(project.container_id)

        if result["status"] == "not_found" and project.generated_code:
            # Container was removed — recreate and redeploy HTML from DB
            logger.info(f"[resume] Container gone for project {project_id}, recreating...")
            new_info = await sandbox.create_sandbox(project_id)
            new_container_id = new_info["container_id"]
            new_port = new_info["sandbox_port"]
            await sandbox.deploy_code(new_container_id, project.generated_code)
            await service.update(
                project_id,
                {
                    "container_id": new_container_id,
                    "sandbox_port": new_port,
                    "container_status": "running" if new_info.get("is_real") else "simulated",
                    "updated_at": datetime.now(),
                },
                user_id=str(current_user.id),
            )
        elif result["status"] == "running":
            await service.update(
                project_id,
                {"container_status": "running", "updated_at": datetime.now()},
                user_id=str(current_user.id),
            )

    return ResumeResponse(
        project_id=project_id,
        preview_url=preview_url,
        container_status="running",
    )


@router.get("/stream/{project_id}")
async def stream_build(
    project_id: int,
    request: Request,
    token: str = Query(..., description="Auth token"),
    update_prompt: Optional[str] = Query(None, description="If set, updates the existing app instead of rebuilding"),
    db: AsyncSession = Depends(get_db),
):
    """
    SSE endpoint that streams structured JSON events during the build process.
    
    Event types:
    - terminal_log: { type, content, log_type, timestamp }
    - file_change: { type, action, path, content, timestamp }
    - server_status: { type, status, port, url, timestamp }
    - build_complete: { type, project_id, preview_url, timestamp }
    - build_error: { type, message, timestamp }
    
    Auth is via query param `token` since EventSource doesn't support headers.
    """
    # Authenticate via query token
    try:
        payload = decode_access_token(token)
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=401, detail="Invalid token")
        user_email = payload.get("email", "")
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired token")

    # Verify project ownership
    projects_service = ProjectsService(db)
    project = await projects_service.get_by_id(project_id, user_id=str(user_id))
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    if project.status == "building":
        raise HTTPException(status_code=409, detail="Project is already being built")

    async def event_generator():
        manager = ManagerAgent(db, str(user_id), user_email=user_email)
        try:
            async for event_json in manager.build_project_stream(
                project_id, project.prompt, update_prompt=update_prompt
            ):
                # Format as SSE: data: {...}\n\n
                yield f"data: {event_json}\n\n"
        except Exception as e:
            error_event = json.dumps({
                "type": "build_error",
                "message": str(e),
                "timestamp": datetime.now().isoformat(),
            })
            yield f"data: {error_event}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/generate", response_model=GenerateResponse)
async def generate_code(
    data: GenerateRequest,
    current_user: UserResponse = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Non-streaming fallback: trigger the Manager Agent to build the project."""
    logger.info(f"Generating code for project {data.project_id}")

    projects_service = ProjectsService(db)
    project = await projects_service.get_by_id(
        data.project_id, user_id=str(current_user.id)
    )
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    if project.status == "building":
        raise HTTPException(status_code=409, detail="Project is already being built")

    try:
        manager = ManagerAgent(db, str(current_user.id), user_email=current_user.email)
        result = await manager.build_project(data.project_id, project.prompt)
        return GenerateResponse(
            status=result.get("status", "completed"),
            project_id=data.project_id,
            container_id=None,
            sandbox_port=None,
            message="Build completed successfully! Preview is ready.",
        )
    except Exception as e:
        logger.error(f"Build failed for project {data.project_id}: {e}")
        raise HTTPException(status_code=500, detail=f"Build failed: {str(e)}")


@router.get("/logs/{project_id}", response_model=LogsResponse)
async def get_project_logs(
    project_id: int,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    current_user: UserResponse = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get build logs for a project."""
    projects_service = ProjectsService(db)
    project = await projects_service.get_by_id(
        project_id, user_id=str(current_user.id)
    )
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    logs_service = Project_logsService(db)
    result = await logs_service.get_list(
        skip=skip,
        limit=limit,
        user_id=str(current_user.id),
        query_dict={"project_id": project_id},
        sort="created_at",
    )

    return LogsResponse(
        items=[
            LogEntry(
                id=log.id,
                project_id=log.project_id,
                message=log.message,
                log_type=log.log_type,
                created_at=log.created_at,
            )
            for log in result["items"]
        ],
        total=result["total"],
    )


@router.get("/status/{project_id}", response_model=ProjectStatusResponse)
async def get_project_status(
    project_id: int,
    current_user: UserResponse = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get current project status."""
    service = ProjectsService(db)
    project = await service.get_by_id(project_id, user_id=str(current_user.id))
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    return ProjectDetailResponse(
        id=project.id,
        title=project.title,
        prompt=project.prompt,
        status=project.status,
        container_id=project.container_id,
        sandbox_port=project.sandbox_port,
        has_preview=project.generated_code is not None and len(project.generated_code) > 0,
        created_at=project.created_at,
        updated_at=project.updated_at,
        generated_code=project.generated_code,
    )


@router.get("/projects/{project_id}", response_model=ProjectDetailResponse)
async def get_project_detail(
    project_id: int,
    current_user: UserResponse = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get full project detail including generated code."""
    service = ProjectsService(db)
    project = await service.get_by_id(project_id, user_id=str(current_user.id))
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    return ProjectDetailResponse(
        id=project.id,
        title=project.title,
        prompt=project.prompt,
        status=project.status,
        container_id=project.container_id,
        sandbox_port=project.sandbox_port,
        container_status=project.container_status,
        plan=json.loads(project.plan) if project.plan else None,
        has_preview=project.generated_code is not None and len(project.generated_code) > 0,
        created_at=project.created_at,
        updated_at=project.updated_at,
        generated_code=project.generated_code,
    )


@router.get("/preview/{project_id}", response_class=HTMLResponse)
async def preview_project(
    project_id: int,
    db: AsyncSession = Depends(get_db),
):
    """Serve the generated HTML for iframe preview (no auth required)."""
    service = ProjectsService(db)
    project = await service.get_by_field("id", project_id)

    if not project:
        return HTMLResponse(
            content="<html><body><h1>Project not found</h1></body></html>",
            status_code=404,
        )

    if not project.generated_code:
        return HTMLResponse(
            content="""<html>
<head><style>
body { background: #0A0B0F; color: #94A3B8; display: flex; align-items: center; 
justify-content: center; height: 100vh; margin: 0; font-family: system-ui; }
.loader { text-align: center; }
.spinner { width: 40px; height: 40px; border: 3px solid #1E2030; 
border-top: 3px solid #6366F1; border-radius: 50%; animation: spin 1s linear infinite; margin: 0 auto 16px; }
@keyframes spin { to { transform: rotate(360deg); } }
</style></head>
<body><div class="loader"><div class="spinner"></div><p>Building your app...</p></div></body>
</html>""",
            status_code=200,
        )

    return HTMLResponse(
        content=project.generated_code,
        status_code=200,
        headers={"X-Frame-Options": "SAMEORIGIN", "Content-Security-Policy": ""},
    )


@router.delete("/projects/{project_id}", status_code=204)
async def delete_project(
    project_id: int,
    current_user: UserResponse = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Delete a project and all its data."""
    service = ProjectsService(db)
    project = await service.get_by_id(project_id, user_id=str(current_user.id))
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    deleted = await service.delete(project_id, user_id=str(current_user.id))
    if not deleted:
        raise HTTPException(status_code=500, detail="Failed to delete project")


@router.get("/projects", response_model=list[ProjectStatusResponse])
async def list_projects(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    current_user: UserResponse = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List all projects for the current user."""
    service = ProjectsService(db)
    result = await service.get_list(
        skip=skip,
        limit=limit,
        user_id=str(current_user.id),
        sort="-created_at",
    )

    return [
        ProjectStatusResponse(
            id=p.id,
            title=p.title,
            prompt=p.prompt,
            status=p.status,
            container_id=p.container_id,
            sandbox_port=p.sandbox_port,
            container_status=p.container_status,
            plan=json.loads(p.plan) if p.plan else None,
            has_preview=p.generated_code is not None and len(p.generated_code) > 0,
            created_at=p.created_at,
            updated_at=p.updated_at,
        )
        for p in result["items"]
    ]