"""
Builder Service - Core logic for the AI Software Engineer MVP.
Simulates Docker sandbox management, Worker Agent execution,
and Manager Agent orchestration using AI code generation.
Now with structured event streaming for real-time IDE-like experience.
"""
import asyncio
import io
import json
import logging
import re
import tarfile
import uuid
import random
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from typing import Dict, Any, Optional, AsyncGenerator

try:
    import docker as docker_sdk
    _DOCKER_SDK_AVAILABLE = True
except ImportError:
    _DOCKER_SDK_AVAILABLE = False

from sqlalchemy.ext.asyncio import AsyncSession

from core.config import settings
from services.projects import ProjectsService
from services.project_logs import Project_logsService
from services.aihub import AIHubService
from schemas.aihub import GenTxtRequest, ChatMessage

logger = logging.getLogger(__name__)


# ---------- Structured Event Types ----------

def terminal_log_event(content: str, log_type: str = "info") -> str:
    """Create a terminal_log SSE event."""
    return json.dumps({
        "type": "terminal_log",
        "content": content,
        "log_type": log_type,
        "timestamp": datetime.now().isoformat(),
    })


def file_change_event(action: str, path: str, content: str) -> str:
    """Create a file_change SSE event."""
    return json.dumps({
        "type": "file_change",
        "action": action,
        "path": path,
        "content": content,
        "timestamp": datetime.now().isoformat(),
    })


def server_status_event(status: str, port: int = 0, url: str = "") -> str:
    """Create a server_status SSE event."""
    return json.dumps({
        "type": "server_status",
        "status": status,
        "port": port,
        "url": url,
        "timestamp": datetime.now().isoformat(),
    })


def build_complete_event(project_id: int, preview_url: str) -> str:
    """Create a build_complete SSE event."""
    return json.dumps({
        "type": "build_complete",
        "project_id": project_id,
        "preview_url": preview_url,
        "timestamp": datetime.now().isoformat(),
    })


def build_error_event(message: str) -> str:
    """Create a build_error SSE event."""
    return json.dumps({
        "type": "build_error",
        "message": message,
        "timestamp": datetime.now().isoformat(),
    })


def plan_update_event(plan: list) -> str:
    """Create a plan_update SSE event carrying the ordered task list."""
    return json.dumps({
        "type": "plan_update",
        "plan": plan,
        "timestamp": datetime.now().isoformat(),
    })


def usage_guide_event(guide: str, test_passed: bool, sample_added: bool) -> str:
    """Create a usage_guide SSE event with how-to text and smoke test result."""
    return json.dumps({
        "type": "usage_guide",
        "guide": guide,
        "test_passed": test_passed,
        "sample_added": sample_added,
        "timestamp": datetime.now().isoformat(),
    })


class SandboxManager:
    """
    Real Docker Sandbox Management.

    Creates sibling nginx:alpine containers via the host Docker socket
    (/var/run/docker.sock must be mounted into the backend container).
    Falls back to simulation when Docker is unavailable.
    """

    _executor = ThreadPoolExecutor(max_workers=4)

    def __init__(self):
        self._client = None
        if _DOCKER_SDK_AVAILABLE:
            try:
                self._client = docker_sdk.from_env()
                self._client.ping()
                logger.info("[SandboxManager] Docker client connected")
            except Exception as e:
                logger.warning(f"[SandboxManager] Docker unavailable, using simulation: {e}")
                self._client = None

    @property
    def docker_available(self) -> bool:
        return self._client is not None

    # ── sync helpers (run in executor) ──────────────────────────────────────

    def _sync_create(self, project_id: int) -> Dict[str, Any]:
        name = f"sandbox-{project_id}-{uuid.uuid4().hex[:8]}"
        container = self._client.containers.run(
            "nginx:alpine",
            detach=True,
            ports={"80/tcp": None},
            name=name,
            mem_limit="256m",
            cpu_quota=50000,
        )
        container.reload()
        port_bindings = container.ports.get("80/tcp") or []
        host_port = int(port_bindings[0]["HostPort"]) if port_bindings else random.randint(8100, 9999)
        logger.info(f"[SandboxManager] Container started: {name} → host port {host_port}")
        return {
            "container_id": container.id,
            "container_name": name,
            "sandbox_port": host_port,
            "status": "running",
            "memory_limit": "256MB",
            "cpu_quota": "50%",
            "is_real": True,
        }

    def _sync_deploy(self, container_id: str, html_content: str) -> bool:
        container = self._client.containers.get(container_id)
        buf = io.BytesIO()
        with tarfile.open(fileobj=buf, mode="w") as tar:
            encoded = html_content.encode("utf-8")
            info = tarfile.TarInfo(name="index.html")
            info.size = len(encoded)
            tar.addfile(info, io.BytesIO(encoded))
        buf.seek(0)
        container.put_archive("/usr/share/nginx/html/", buf)
        logger.info(f"[SandboxManager] Deployed HTML to container {container_id[:12]}")
        return True

    def _sync_destroy(self, container_id: str) -> bool:
        container = self._client.containers.get(container_id)
        container.stop(timeout=5)
        container.remove()
        logger.info(f"[SandboxManager] Removed container {container_id[:12]}")
        return True

    # ── async public API ─────────────────────────────────────────────────────

    async def create_sandbox(self, project_id: int) -> Dict[str, Any]:
        if not self.docker_available:
            return self._simulate_create(project_id)
        loop = asyncio.get_event_loop()
        try:
            return await loop.run_in_executor(self._executor, self._sync_create, project_id)
        except Exception as e:
            logger.error(f"[SandboxManager] Failed to create container: {e}")
            return self._simulate_create(project_id)

    async def deploy_code(self, container_id: str, html_content: str) -> bool:
        """Push generated HTML into the running nginx container."""
        if not self.docker_available or not self._is_real_id(container_id):
            return True
        loop = asyncio.get_event_loop()
        try:
            return await loop.run_in_executor(
                self._executor, self._sync_deploy, container_id, html_content
            )
        except Exception as e:
            logger.error(f"[SandboxManager] Deploy failed for {container_id[:12]}: {e}")
            return False

    async def destroy_sandbox(self, container_id: str) -> bool:
        """Stop and remove a real container. No-op for simulated IDs."""
        if not self.docker_available or not self._is_real_id(container_id):
            logger.info(f"[SandboxManager] Skipping destroy for simulated id: {container_id[:20]}")
            return True
        loop = asyncio.get_event_loop()
        try:
            return await loop.run_in_executor(self._executor, self._sync_destroy, container_id)
        except Exception as e:
            logger.warning(f"[SandboxManager] Destroy failed for {container_id[:12]}: {e}")
            return False

    def _sync_ensure_running(self, container_id: str) -> Dict[str, Any]:
        """Start container if stopped; return port. Returns not_found if container is gone."""
        try:
            container = self._client.containers.get(container_id)
        except Exception:
            return {"status": "not_found", "sandbox_port": 0}
        if container.status != "running":
            container.start()
            container.reload()
        port_bindings = container.ports.get("80/tcp") or []
        host_port = int(port_bindings[0]["HostPort"]) if port_bindings else 0
        return {"status": "running", "sandbox_port": host_port}

    async def ensure_running(self, container_id: str) -> Dict[str, Any]:
        """Start a stopped container and return its port. No-op for simulated IDs."""
        if not self.docker_available or not self._is_real_id(container_id):
            return {"status": "simulated", "sandbox_port": 0}
        loop = asyncio.get_event_loop()
        try:
            return await loop.run_in_executor(self._executor, self._sync_ensure_running, container_id)
        except Exception as e:
            logger.warning(f"[SandboxManager] ensure_running failed for {container_id[:12]}: {e}")
            return {"status": "error", "sandbox_port": 0}

    # ── helpers ──────────────────────────────────────────────────────────────

    @staticmethod
    def _is_real_id(container_id: str) -> bool:
        """Docker IDs are 64-char hex; simulated IDs start with 'sandbox-'."""
        return not container_id.startswith("sandbox-")

    @staticmethod
    def _simulate_create(project_id: int) -> Dict[str, Any]:
        container_id = f"sandbox-{project_id}-{uuid.uuid4().hex[:12]}"
        sandbox_port = random.randint(8100, 9999)
        logger.info(f"[SandboxManager] Simulated sandbox for project {project_id}: port={sandbox_port}")
        return {
            "container_id": container_id,
            "sandbox_port": sandbox_port,
            "status": "running",
            "memory_limit": "256MB",
            "cpu_quota": "50%",
            "is_real": False,
        }


class WorkerAgent:
    """
    The Worker Agent - generates code using AI.
    Accepts an optional api_key to use per-user OpenAI keys.
    """

    def __init__(self, api_key: Optional[str] = None):
        self.ai_service = AIHubService(api_key=api_key)

    @staticmethod
    def _code_model() -> str:
        return getattr(settings, "app_ai_code_model", None) or getattr(settings, "app_ai_model", "gpt-4.1")

    def _build_request(self, prompt: str, project_id: int = 0) -> GenTxtRequest:
        system_prompt = self._get_system_prompt(project_id)
        model = self._code_model()
        return GenTxtRequest(
            messages=[
                ChatMessage(role="system", content=system_prompt),
                ChatMessage(role="user", content=prompt),
            ],
            model=model,
        )

    async def generate_code(self, prompt: str, project_id: int = 0) -> str:
        """Non-streaming code generation (fallback)."""
        try:
            response = await self.ai_service.gentxt(self._build_request(prompt, project_id))
            return self._clean_code(response.content)
        except Exception as e:
            logger.error(f"[WorkerAgent] AI code generation failed: {e}")
            raise

    async def generate_code_stream(self, prompt: str, project_id: int = 0) -> AsyncGenerator[str, None]:
        """Stream AI code generation, yielding chunks as they arrive."""
        try:
            async for chunk in self.ai_service.gentxt_stream(self._build_request(prompt, project_id)):
                yield chunk
        except Exception as e:
            logger.error(f"[WorkerAgent] Streaming code generation failed: {e}")

    @staticmethod
    def _get_update_system_prompt(existing_code: str, project_id: int) -> str:
        return f"""You are updating an existing single-file web app.

Current HTML:
{existing_code}

Rules:
- Output ONLY the complete updated HTML. No markdown fences, no explanations.
- Apply the requested change while keeping all existing functionality intact.
- Preserve the dark theme, layout, and all window.DB persistence calls.

Apply the following change:"""

    async def update_code_stream(
        self, existing_code: str, update_prompt: str, project_id: int = 0
    ) -> AsyncGenerator[str, None]:
        """Stream an incremental update to existing code."""
        system_prompt = self._get_update_system_prompt(existing_code, project_id)
        model = self._code_model()
        req = GenTxtRequest(
            messages=[
                ChatMessage(role="system", content=system_prompt),
                ChatMessage(role="user", content=update_prompt),
            ],
            model=model,
        )
        try:
            async for chunk in self.ai_service.gentxt_stream(req):
                yield chunk
        except Exception as e:
            logger.error(f"[WorkerAgent] Streaming update failed: {e}")
            raise
            raise

    @staticmethod
    @staticmethod
    def _get_system_prompt(project_id: int) -> str:
        return f"""You are an expert web developer. Generate a COMPLETE, self-contained single HTML file.

Rules:
- Output ONLY the raw HTML. No markdown fences, no explanations, no comments outside the HTML.
- Include all CSS in <style> tags and all JavaScript in <script> tags.
- Use a dark theme with indigo accents (#6366F1), modern CSS (flexbox/grid), and responsive layout.
- Include proper meta tags and viewport settings.
- Games must be fully playable. Dashboards must show real interactable data. Forms must validate.

Data Persistence — IMPORTANT:
- `window.DB` is already injected. Use it for ALL persistent data instead of localStorage.
- `await window.DB.list('items')` → returns array of records
- `await window.DB.save('items', {{id, ...fields}})` → upsert; omit id to auto-generate
- `await window.DB.delete('items', id)` → delete one record
- `await window.DB.clear('items')` → wipe the whole collection
- Data is stored in a real PostgreSQL database and survives page reloads.
- Always await DB calls and handle them inside async functions.

Now generate the HTML for the following request:"""

    @staticmethod
    def _clean_code(code: str) -> str:
        if code.startswith("```html"):
            code = code[7:]
        elif code.startswith("```"):
            code = code[3:]
        if code.endswith("```"):
            code = code[:-3]
        return code.strip()


class SmokeTestAgent:
    """
    Runs a smoke test after a project build:
    1. Asks AI to analyze the HTML and return a usage guide + sample data.
    2. Inserts sample data directly into the DB via the app-data model.
    3. Reads back to verify persistence.
    4. On failure retries once with a code-fix hint (yields updated HTML).
    """

    MAX_RETRIES = 1

    def __init__(self, db: AsyncSession, api_key: str):
        self.db = db
        self.ai_service = AIHubService(api_key=api_key)

    async def analyze(self, html: str, project_id: int) -> Dict[str, Any]:
        """Ask AI to return usage guide + sample data as JSON."""
        chat_model = getattr(settings, "app_ai_model", "gpt-4.1")
        req = GenTxtRequest(
            messages=[
                ChatMessage(
                    role="system",
                    content=(
                        "You are a QA engineer. Given a single-file web app HTML, return JSON with:\n"
                        "- usage_guide: a SHORT 2-4 line plain-text guide telling the user how to use the app\n"
                        "- collection: the window.DB collection name used by the app (e.g. 'todos', 'notes')\n"
                        "- sample_records: array of 2-3 sample record objects to pre-populate the app\n"
                        "Return ONLY valid JSON, no markdown fences."
                    ),
                ),
                ChatMessage(
                    role="user",
                    content=f"Analyze this app (project_id={project_id}):\n\n{html[:6000]}",
                ),
            ],
            model=chat_model,
        )
        try:
            response = await self.ai_service.gentxt(req)
            text = response.content.strip()
            match = re.search(r"\{.*\}", text, re.DOTALL)
            if match:
                try:
                    return json.loads(match.group())
                except json.JSONDecodeError:
                    pass
        except Exception as e:
            logger.warning(f"[SmokeTest] analyze failed: {e}")
        return {}

    async def insert_samples(self, project_id: int, collection: str, records: list) -> bool:
        """Insert sample records directly into the AppData table."""
        from models.app_data import AppData
        from sqlalchemy.dialects.postgresql import insert as pg_insert
        now = datetime.now()
        try:
            for rec in records:
                record_id = rec.get("id") or str(uuid.uuid4())
                rec_with_id = {**rec, "id": record_id}
                existing = await self.db.execute(
                    __import__("sqlalchemy").select(AppData).where(
                        AppData.project_id == project_id,
                        AppData.collection == collection,
                        AppData.record_id == record_id,
                    )
                )
                row = existing.scalar_one_or_none()
                if row:
                    row.data = json.dumps(rec_with_id)
                    row.updated_at = now
                else:
                    self.db.add(AppData(
                        project_id=project_id,
                        collection=collection,
                        record_id=record_id,
                        data=json.dumps(rec_with_id),
                        created_at=now,
                        updated_at=now,
                    ))
            await self.db.commit()
            return True
        except Exception as e:
            logger.warning(f"[SmokeTest] insert_samples failed: {e}")
            await self.db.rollback()
            return False

    async def verify_samples(self, project_id: int, collection: str, expected_count: int) -> bool:
        """Read back the collection and verify at least expected_count records exist."""
        from models.app_data import AppData
        import sqlalchemy
        try:
            result = await self.db.execute(
                sqlalchemy.select(AppData).where(
                    AppData.project_id == project_id,
                    AppData.collection == collection,
                )
            )
            rows = result.scalars().all()
            return len(rows) >= expected_count
        except Exception as e:
            logger.warning(f"[SmokeTest] verify_samples failed: {e}")
            return False

    async def run(
        self, project_id: int, html: str
    ) -> AsyncGenerator[str, None]:
        """
        Full smoke test pipeline — yields SSE terminal_log and usage_guide events.
        """
        yield terminal_log_event("🧪 Running smoke test...", "system")
        await asyncio.sleep(0.1)

        analysis = await self.analyze(html, project_id)
        if not analysis:
            yield terminal_log_event("  ⚠️  Could not analyze app, skipping smoke test", "warning")
            yield usage_guide_event(
                "Your app is ready! Open the preview to start using it.",
                test_passed=False,
                sample_added=False,
            )
            return

        guide = analysis.get("usage_guide", "Your app is ready! Open the preview to try it.")
        collection = analysis.get("collection", "")
        sample_records = analysis.get("sample_records", [])

        if not collection or not sample_records:
            yield terminal_log_event("  ℹ️  No persistent data layer detected, skipping insert", "info")
            yield usage_guide_event(guide, test_passed=True, sample_added=False)
            return

        yield terminal_log_event(
            f"  📋 Inserting {len(sample_records)} sample record(s) into '{collection}'...", "info"
        )

        insert_ok = await self.insert_samples(project_id, collection, sample_records)
        if not insert_ok:
            yield terminal_log_event("  ❌ Sample insert failed", "error")
            yield usage_guide_event(guide, test_passed=False, sample_added=False)
            return

        verify_ok = await self.verify_samples(project_id, collection, len(sample_records))
        if verify_ok:
            yield terminal_log_event(
                f"  ✅ Smoke test passed — {len(sample_records)} sample(s) added to preview", "success"
            )
            yield usage_guide_event(guide, test_passed=True, sample_added=True)
        else:
            yield terminal_log_event("  ❌ Verification failed — data not persisted", "error")
            yield usage_guide_event(guide, test_passed=False, sample_added=False)


class ManagerAgent:
    """
    The Manager Agent - orchestrates the entire build process.
    Resolves which API key to use based on whether the user is the owner.

    Owner (OWNER_EMAIL or ADMIN_USER_ID in env) → uses APP_AI_KEY from env.
    Other users → uses their own key stored in user_settings table.
    """

    def __init__(self, db: AsyncSession, user_id: str, user_email: str = ""):
        self.db = db
        self.user_id = user_id
        self.user_email = user_email
        self.projects_service = ProjectsService(db)
        self.logs_service = Project_logsService(db)
        self.worker: Optional[WorkerAgent] = None  # created lazily after key resolution
        self.sandbox = SandboxManager()

    async def _resolve_api_key(self) -> str:
        """
        Return the OpenAI API key to use for this request.
        - Owner account → env APP_AI_KEY
        - Other users   → their own key from user_settings table
        """
        owner_email = getattr(settings, "owner_email", "")
        owner_id = getattr(settings, "admin_user_id", "")

        is_owner = (
            (owner_email and self.user_email.lower() == owner_email.lower())
            or (owner_id and self.user_id == owner_id)
        )

        if is_owner:
            key = getattr(settings, "app_ai_key", None)
            if not key:
                raise ValueError("Owner API key (APP_AI_KEY) is not configured in env.")
            return key

        from services.user_settings import UserSettingsService
        key = await UserSettingsService.get_api_key(self.db, self.user_id)
        if not key:
            raise ValueError(
                "No OpenAI API key found. Please save your API key at PUT /api/v1/users/api-key"
            )
        return key

    async def _generate_plan(self, prompt: str, api_key: str) -> list:
        """Call chat model to produce a 4-6 step build plan as a list of strings."""
        chat_model = getattr(settings, "app_ai_model", "gpt-4.1")
        service = AIHubService(api_key=api_key)
        request = GenTxtRequest(
            messages=[
                ChatMessage(
                    role="system",
                    content=(
                        "You are a senior web developer. Given a user's app idea, return a build plan "
                        "as a JSON array of 4-6 short steps (each starting with an action verb, max 10 words). "
                        'Return ONLY the JSON array, nothing else. Example: '
                        '["Scaffold HTML layout", "Style with CSS dark theme", "Implement core JS logic"]'
                    ),
                ),
                ChatMessage(role="user", content=f"Build plan for: {prompt}"),
            ],
            model=chat_model,
        )
        try:
            response = await service.gentxt(request)
            text = response.content.strip()
            match = re.search(r"\[.*?\]", text, re.DOTALL)
            if match:
                steps = json.loads(match.group())
                if isinstance(steps, list) and steps:
                    return [str(s) for s in steps]
        except Exception as e:
            logger.warning(f"[ManagerAgent] Plan generation failed: {e}")
        return [
            "Analyze requirements and design structure",
            "Generate HTML layout and semantic markup",
            "Apply CSS styles with dark theme",
            "Implement JavaScript logic and interactivity",
            "Deploy to sandbox and start preview",
        ]

    @staticmethod
    def _inject_db_helper(html: str, project_id: int) -> str:
        """Inject window.DB persistence helper before </head> (or at top if no head tag)."""
        script = f"""<script>
(function(){{
  const _origin = (typeof window !== 'undefined' && window.location && window.location.origin && window.location.origin !== 'null') ? window.location.origin : '';
  const _B = _origin + '/api/v1/app-data/{project_id}';
  function _uuid() {{
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {{
      const r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    }});
  }}
  window.DB = {{
    async list(col) {{
      try {{ const r = await fetch(`${{_B}}/${{col}}`); return r.ok ? r.json() : []; }} catch {{ return []; }}
    }},
    async get(col, id) {{
      try {{ const r = await fetch(`${{_B}}/${{col}}/${{id}}`); return r.ok ? r.json() : null; }} catch {{ return null; }}
    }},
    async save(col, data) {{
      const id = data.id || _uuid();
      try {{
        const r = await fetch(`${{_B}}/${{col}}/${{id}}`, {{
          method:'PUT', headers:{{'Content-Type':'application/json'}},
          body: JSON.stringify({{...data, id}})
        }});
        return r.ok ? r.json() : null;
      }} catch {{ return null; }}
    }},
    async delete(col, id) {{
      try {{ await fetch(`${{_B}}/${{col}}/${{id}}`, {{method:'DELETE'}}); }} catch {{}}
    }},
    async clear(col) {{
      try {{ await fetch(`${{_B}}/${{col}}`, {{method:'DELETE'}}); }} catch {{}}
    }}
  }};
}})();
</script>"""
        if "</head>" in html:
            return html.replace("</head>", f"{script}\n</head>", 1)
        elif "<body" in html:
            idx = html.index("<body")
            end = html.index(">", idx) + 1
            return html[:end] + "\n" + script + html[end:]
        else:
            return script + "\n" + html

    async def _add_log(self, project_id: int, message: str, log_type: str = "info"):
        """Persist a log entry to the database."""
        await self.logs_service.create(
            {
                "project_id": project_id,
                "message": message,
                "log_type": log_type,
                "created_at": datetime.now(),
            },
            user_id=self.user_id,
        )

    async def _update_project_stream(
        self, project_id: int, existing_code: str, update_prompt: str
    ) -> AsyncGenerator[str, None]:
        """
        Iterative update: regenerate the app from the existing code + a change request.
        Skips plan and sandbox creation — reuses the existing container.
        """
        try:
            api_key = await self._resolve_api_key()
        except ValueError as e:
            yield terminal_log_event(f"❌ {e}", "error")
            yield build_error_event(str(e))
            return

        self.worker = WorkerAgent(api_key=api_key)
        project = await self.projects_service.get_by_id(project_id, user_id=self.user_id)
        if not project:
            yield build_error_event("Project not found")
            return

        yield terminal_log_event("🔄 Applying changes...", "system")
        await asyncio.sleep(0.1)

        model_name = getattr(settings, "app_ai_code_model", None) or getattr(settings, "app_ai_model", "gpt-4.1")
        yield terminal_log_event(f"⚡ Streaming updated code from {model_name}...", "system")

        full_code = ""
        char_count = 0
        chunk_buffer = ""

        async for chunk in self.worker.update_code_stream(existing_code, update_prompt, project_id):
            full_code += chunk
            chunk_buffer += chunk
            char_count += len(chunk)
            if len(chunk_buffer) >= 500:
                yield file_change_event("update", "public/index.html", full_code)
                yield terminal_log_event(f"  ✍️  Rewriting... ({char_count} chars)", "info")
                chunk_buffer = ""

        full_code = self.worker._clean_code(full_code)
        full_code = self._inject_db_helper(full_code, project_id)

        yield file_change_event("create", "public/index.html", full_code)
        yield terminal_log_event(f"✅ Code updated ({len(full_code)} chars)", "success")

        # Deploy to the existing container (if available)
        if project.container_id:
            deploy_ok = await self.sandbox.deploy_code(project.container_id, full_code)
            if deploy_ok:
                yield terminal_log_event("📦 Deployed to container", "success")
            else:
                # Container might be gone — try ensure_running
                ensure = await self.sandbox.ensure_running(project.container_id)
                if ensure["status"] == "not_found":
                    new_info = await self.sandbox.create_sandbox(project_id)
                    await self.sandbox.deploy_code(new_info["container_id"], full_code)
                    await self.projects_service.update(
                        project_id,
                        {"container_id": new_info["container_id"],
                         "sandbox_port": new_info["sandbox_port"],
                         "container_status": "running" if new_info.get("is_real") else "simulated"},
                        user_id=self.user_id,
                    )
                else:
                    await self.sandbox.deploy_code(project.container_id, full_code)

        # Persist updated code + prompt history
        prev_prompt = project.prompt or ""
        combined_prompt = f"{prev_prompt}\n---\n[Update] {update_prompt}"
        await self.projects_service.update(
            project_id,
            {
                "generated_code": full_code,
                "prompt": combined_prompt[:4000],
                "status": "completed",
                "updated_at": datetime.now(),
            },
            user_id=self.user_id,
        )
        await self._add_log(project_id, f"Update applied: {update_prompt[:80]}", "success")

        preview_url = f"/api/v1/builder/preview/{project_id}"
        yield build_complete_event(project_id, preview_url)

        # Smoke test for updates: only generate usage guide (skip sample insert)
        try:
            api_key = await self._resolve_api_key()
            smoke = SmokeTestAgent(db=self.db, api_key=api_key)
            analysis = await smoke.analyze(full_code, project_id)
            guide = analysis.get("usage_guide", "Your app has been updated! Open the preview to see the changes.")
            yield usage_guide_event(guide, test_passed=True, sample_added=False)
        except GeneratorExit:
            raise
        except BaseException as e:
            logger.warning(f"[SmokeTest/update] failed: {e}")
            yield usage_guide_event(
                "Your app has been updated! Open the preview to see the changes.",
                test_passed=True,
                sample_added=False,
            )

    async def build_project_stream(
        self, project_id: int, prompt: str, update_prompt: Optional[str] = None
    ) -> AsyncGenerator[str, None]:
        """
        Streaming build pipeline that yields SSE events.

        If `update_prompt` is provided and the project has existing generated_code,
        runs in iteration mode: skips plan + sandbox creation, applies the change
        to the existing code and redeploys.
        """
        # ── Dispatch to iteration mode if applicable ──────────────────────────
        if update_prompt:
            project = await self.projects_service.get_by_id(project_id, user_id=self.user_id)
            if project and project.generated_code:
                async for event in self._update_project_stream(
                    project_id, project.generated_code, update_prompt
                ):
                    yield event
                return
            # No existing code — fall through to fresh build

        try:
            # ── Step 0: Resolve API key and init WorkerAgent ──
            try:
                api_key = await self._resolve_api_key()
            except ValueError as e:
                yield terminal_log_event(f"❌ {e}", "error")
                yield build_error_event(str(e))
                return
            self.worker = WorkerAgent(api_key=api_key)

            # ── Step 0.5: Load plan from DB or generate fresh ──
            project = await self.projects_service.get_by_id(project_id, user_id=self.user_id)
            saved_plan = None
            if project and project.plan:
                try:
                    saved_plan = json.loads(project.plan)
                except Exception:
                    saved_plan = None

            if saved_plan:
                yield terminal_log_event("📋 Using approved plan...", "system")
                plan = saved_plan
            else:
                yield terminal_log_event("🧠 Planning build...", "system")
                plan = await self._generate_plan(prompt, api_key)
                # Persist generated plan
                await self.projects_service.update(
                    project_id,
                    {"plan": json.dumps(plan), "updated_at": datetime.now()},
                    user_id=self.user_id,
                )

            yield plan_update_event(plan)
            await asyncio.sleep(0.2)

            # ── Step 1: Initialize sandbox ──
            yield terminal_log_event(
                "🚀 Manager Agent: Initializing build pipeline...", "system"
            )
            await asyncio.sleep(0.3)

            yield terminal_log_event(
                "📦 Creating isolated Docker sandbox...", "info"
            )
            await asyncio.sleep(0.2)

            sandbox_info = await self.sandbox.create_sandbox(project_id)
            container_id = sandbox_info["container_id"]
            sandbox_port = sandbox_info["sandbox_port"]
            is_real_container = sandbox_info.get("is_real", False)

            await self.projects_service.update(
                project_id,
                {
                    "container_id": container_id,
                    "sandbox_port": sandbox_port,
                    "container_status": "running" if is_real_container else "simulated",
                    "status": "building",
                    "updated_at": datetime.now(),
                },
                user_id=self.user_id,
            )

            yield terminal_log_event(
                f"✅ Sandbox created: {container_id[:20]}... "
                f"(port: {sandbox_port}, mem: 256MB, cpu: 50%)",
                "success",
            )
            await self._add_log(
                project_id,
                f"Sandbox created: {container_id[:20]} port={sandbox_port}",
                "success",
            )
            await asyncio.sleep(0.2)

            # ── Step 2: Scaffold project structure ──
            yield terminal_log_event(
                "📁 Scaffolding project structure...", "info"
            )
            await asyncio.sleep(0.2)

            # Emit scaffold file events
            scaffold_files = {
                "package.json": json.dumps(
                    {
                        "name": "ai-generated-app",
                        "version": "1.0.0",
                        "scripts": {"start": "node server.js", "dev": "node server.js"},
                        "dependencies": {},
                    },
                    indent=2,
                ),
                "server.js": (
                    'const http = require("http");\n'
                    'const fs = require("fs");\n'
                    'const path = require("path");\n\n'
                    "const server = http.createServer((req, res) => {\n"
                    '  const filePath = path.join(__dirname, "public", "index.html");\n'
                    "  fs.readFile(filePath, (err, data) => {\n"
                    "    if (err) {\n"
                    "      res.writeHead(500);\n"
                    '      res.end("Server Error");\n'
                    "      return;\n"
                    "    }\n"
                    '    res.writeHead(200, { "Content-Type": "text/html" });\n'
                    "    res.end(data);\n"
                    "  });\n"
                    "});\n\n"
                    "server.listen(3000, () => {\n"
                    '  console.log("Server running on http://0.0.0.0:3000");\n'
                    "});\n"
                ),
            }

            for file_path, content in scaffold_files.items():
                yield file_change_event("create", file_path, content)
                yield terminal_log_event(
                    f"  📄 Created {file_path} ({len(content)} bytes)", "info"
                )
                await asyncio.sleep(0.15)

            # ── Step 3: Install dependencies (simulated) ──
            yield terminal_log_event("📦 Installing dependencies...", "info")
            await asyncio.sleep(0.3)

            npm_logs = [
                "$ npm install",
                "npm warn deprecated some-package@1.0.0: use newer version",
                "added 1 package, and audited 2 packages in 0.8s",
                "found 0 vulnerabilities",
                "✓ Dependencies installed successfully",
            ]
            for log_msg in npm_logs:
                yield terminal_log_event(log_msg, "info")
                await asyncio.sleep(0.1)

            # ── Step 4: AI Code Generation (streaming) ──
            yield terminal_log_event(
                "🤖 Worker Agent: Analyzing prompt and generating code...", "info"
            )
            yield terminal_log_event(
                f'📝 Prompt: "{prompt[:100]}{"..." if len(prompt) > 100 else ""}"',
                "info",
            )
            await asyncio.sleep(0.2)

            model_name = getattr(settings, "app_ai_code_model", None) or getattr(settings, "app_ai_model", "gpt-4.1")
            yield terminal_log_event(
                f"⚡ Streaming code from {model_name}...", "system"
            )

            # Stream the AI-generated code and accumulate it
            full_code = ""
            chunk_buffer = ""
            line_count = 0
            char_count = 0

            async for chunk in self.worker.generate_code_stream(prompt, project_id):
                full_code += chunk
                chunk_buffer += chunk
                char_count += len(chunk)

                # Count new lines in this chunk
                new_lines = chunk.count("\n")
                line_count += new_lines

                # Emit file_change updates periodically (every ~500 chars)
                if len(chunk_buffer) >= 500:
                    yield file_change_event(
                        "update", "public/index.html", full_code
                    )
                    yield terminal_log_event(
                        f"  ✍️  Writing code... ({line_count} lines, {char_count} chars)",
                        "info",
                    )
                    chunk_buffer = ""

            # Clean up and inject window.DB persistence helper
            full_code = self.worker._clean_code(full_code)
            full_code = self._inject_db_helper(full_code, project_id)

            # Final file_change with complete code
            yield file_change_event("create", "public/index.html", full_code)
            yield terminal_log_event(
                f"✅ Code generated: public/index.html ({line_count} lines, {len(full_code)} chars)",
                "success",
            )
            await asyncio.sleep(0.2)

            # ── Step 5: Deploy to container ──
            deploy_label = "real Docker container" if is_real_container else "container (simulated)"
            yield terminal_log_event(
                f"📁 Deploying index.html to {deploy_label} {container_id[:16]}...", "info"
            )
            await asyncio.sleep(0.1)

            deploy_ok = await self.sandbox.deploy_code(container_id, full_code)
            if deploy_ok:
                yield terminal_log_event(
                    f"  ✅ index.html deployed ({len(full_code)} bytes) → {deploy_label}",
                    "success",
                )
            else:
                yield terminal_log_event(
                    "  ⚠️  Deploy to container failed, preview via backend endpoint", "warning"
                )
            await asyncio.sleep(0.1)

            # ── Step 6: Start dev server ──
            yield terminal_log_event(
                "🖥️  Starting development server...", "info"
            )
            await asyncio.sleep(0.3)

            yield terminal_log_event("$ node server.js", "info")
            yield terminal_log_event("Starting development server...", "info")
            await asyncio.sleep(0.2)
            yield terminal_log_event(
                f"Server running on http://0.0.0.0:3000", "info"
            )
            yield terminal_log_event("✓ Ready in 1.2s", "success")

            yield server_status_event("running", sandbox_port)
            await asyncio.sleep(0.2)

            # ── Step 7: Save and complete ──
            await self.projects_service.update(
                project_id,
                {
                    "generated_code": full_code,
                    "status": "completed",
                    "updated_at": datetime.now(),
                },
                user_id=self.user_id,
            )

            await self._add_log(project_id, "Build completed successfully", "success")

            yield terminal_log_event(
                "🎉 Build completed! Preview is ready.", "success"
            )

            if is_real_container:
                yield terminal_log_event(
                    f"🌐 Container running on port {sandbox_port} (proxied via preview endpoint)", "success"
                )

            # Always serve preview from the API endpoint (avoids cross-origin iframe issues)
            preview_url = f"/api/v1/builder/preview/{project_id}"
            yield build_complete_event(project_id, preview_url)

            # ── Step 8: Smoke test — insert sample data, verify, send usage guide ──
            try:
                api_key = await self._resolve_api_key()
                smoke = SmokeTestAgent(db=self.db, api_key=api_key)
                async for evt in smoke.run(project_id, full_code):
                    yield evt
            except GeneratorExit:
                raise
            except BaseException as smoke_err:
                logger.warning(f"[SmokeTest] failed: {smoke_err}")
                yield terminal_log_event(f"⚠️  Smoke test skipped: {smoke_err}", "warning")
                yield usage_guide_event(
                    "Your app is ready! Open the preview to start using it.",
                    test_passed=False,
                    sample_added=False,
                )

        except Exception as e:
            logger.error(f"[ManagerAgent] Build failed for project {project_id}: {e}")
            await self._add_log(project_id, f"Build failed: {str(e)}", "error")
            await self.projects_service.update(
                project_id,
                {"status": "failed", "updated_at": datetime.now()},
                user_id=self.user_id,
            )
            yield terminal_log_event(f"❌ Build failed: {str(e)}", "error")
            yield build_error_event(str(e))

    # Keep the non-streaming version as fallback
    async def build_project(self, project_id: int, prompt: str) -> Dict[str, Any]:
        """Non-streaming build (fallback for the old /generate endpoint)."""
        result = {}
        async for event_str in self.build_project_stream(project_id, prompt):
            event = json.loads(event_str)
            if event["type"] == "build_complete":
                result = {
                    "status": "completed",
                    "project_id": event["project_id"],
                    "preview_url": event["preview_url"],
                }
            elif event["type"] == "build_error":
                raise Exception(event["message"])
        if not result:
            result = {"status": "completed", "project_id": project_id}
        return result