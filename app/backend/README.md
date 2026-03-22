# Backend Development Guide

Atoms Cloud is enabled, use it as the backend service (provides Auth, Database, File Storage, Edge Functions, AI Capabilities).

## CRITICAL: DATABASE SETUP MUST BE COMPLETED BEFORE ANY CODE IMPLEMENTATION OR MODIFICATION

Follow These Steps in Order:

### Before Starting
- Review "Table Management Rules" section below for table operation guidelines

### For New Project Development
1. Install Dependencies (Authenticate and access the backend APIs) for frontend
   - Don't do the Row Level Security with user_id(or user.id) in the frontend. In fact, it imposes restrictions at the backend.
2. Database First (if you need to create tables)
   - Create all necessary tables using BackendManager.create_tables
     - If the table's entity is public data and unrelated to users, MUST to set `create_only=False`.
   - Generate the mock data for the necessary tables (data model) using BackendManager.insert_table_data if database table data not exists. So no need to generate mock data in the frontend.
     - Use ImageCreator.generate_images to generate images before BackendManager.insert_table_data if the mock data contains images. Check each result item: if it returns a URL (`result_item["url"]` is not empty), store that URL directly in the database; otherwise use the local path.
3. New features (if needed)
   - Generate the remaining or new features using BackendManager.create_function
4. Payment ability (if needed. After todo.md is completed)
   - Use Editor.write to create `backend/routers/payments.py` in absolute path with the following API routes which stripe package
     - MUST use `/create_payment_session` to handle payment session initialization from the frontend. CRITICAL, Don't mock data.
       - Follow the backend "Create order + PaymentSession in one step" approach when user clicks Checkout
     - MUST use `/verify_payment` to verify the payment status after a successful transaction from the frontend. CRITICAL, Don't mock data.
   - After implementing the payment routes, authorize Stripe by calling `SecretManager.builtin_intg_authz`.
5. ObjectStorage ability (if needed)
   - Use BackendManager.create_bucket to store files like images, videos and files
   - Use BackendManager.upload_objects after ImageCreator.generate_images executed, and use the absolute path as input params and filename as object key.

### For Incremental Development
1. Database Changes (if needed)
   - Check existing tables using BackendManager.get_schemas
   - Create new tables or modify existing one as needed using BackendManager.create_tables
2. New features (if needed)
   - Generate the remaining or new features using BackendManager.create_function

## Web Application with Backend Guideline

When developing a web application with backend capabilities:
- Define database table schema using json-schema (Don't use UUID; Define id as Integer if it's autoincrement.), and create new tables or modify an existing one as needed using BackendManager.create_tables.
  - json-schema will automatically generate the relevant code files and save them under `backend/models`, `backend/routes`, and `backend/services`. Don't use Editor.write to update these auto-generated files unless it is necessary.
- Generate the mock data for the necessary tables (data model) using BackendManager.insert_table_data if database table data not exists.
- For Datetime fields like created_at or updated_at, Don't ignore their value assignment using `datetime.now()` in backend, MUST not use 'str' type.
- Use metagptx/web-sdk@latest to develop frontend code to fetch backend data. And no need to generate mock data in the frontend.
- When generating code, ensure that UI state updates correctly after user actions — e.g., clear the cart after payment, and update cart item count after adding a product.
- When dealing images, videos or files in photo albums, media libraries, asset management scenario, refs to ObjectStorage Integration to use endpoints and should fully implement them.

## Project Structure

```
backend/
├── main.py                    # FastAPI app entry, mounts all routers
├── requirements.txt           # Python dependencies
├── Dockerfile                 # Container build for backend service
├── core/
│   ├── config.py              # Settings loaded from env vars via pydantic
│   ├── auth.py                # JWT encode/decode, PKCE helpers
│   ├── database.py            # AsyncSession factory, get_db dependency
│   └── mask_crypto.py         # Fernet encrypt/decrypt for user API keys
├── models/
│   ├── base.py                # SQLAlchemy declarative base
│   ├── auth.py                # User, OIDCState tables
│   └── user_settings.py       # UserSettings table (stores encrypted API keys)
├── schemas/
│   └── auth.py                # Pydantic: UserResponse, TokenExchangeResponse
├── dependencies/
│   └── auth.py                # get_current_user, get_admin_user FastAPI deps
├── routers/
│   ├── auth.py                # Auth endpoints:
│   │                          #   POST /api/v1/auth/email-login  — email → JWT (main login)
│   │                          #   GET  /api/v1/auth/me           — current user info
│   │                          #   GET  /api/v1/auth/logout       — clear session
│   │                          #   POST /api/v1/auth/dev-login    — dev-only email login (ENVIRONMENT=dev)
│   ├── builder.py             # Builder endpoints (project create, SSE stream, delete)
│   ├── tts.py                 # TTS proxy: POST /api/v1/tts/speak
│   │                          #   accepts { text } → proxies to Moss-TTS → returns { audio_data (base64 WAV) }
│   │                          #   API key read from MOSS_TTS_API_KEY env var
│   └── user_api_key.py        # User API key management (PUT/GET/DELETE /api/v1/users/api-key)
└── services/
    ├── auth.py                # get_or_create_user, issue_app_token, OIDC state helpers
    ├── builder.py             # ManagerAgent, WorkerAgent, SandboxManager, SmokeTestAgent
    │                          #   ManagerAgent._generate_plan(prompt, key) → AI-generated 4-6 step plan
    │                          #   ManagerAgent._resolve_api_key() → owner env key or user stored key
    │                          #   SandboxManager.ensure_running(container_id) → start stopped container
    │                          #   build_project_stream reads plan from DB if already saved
    │                          #   SmokeTestAgent.run(project_id, html) → analyze app, insert sample data,
    │                          #     verify persistence, yield terminal_log + usage_guide SSE events
    ├── aihub.py               # OpenAI wrapper: codex → /v1/responses, chat → /v1/chat/completions
    └── user_settings.py       # Encrypt/store/retrieve per-user OpenAI API keys
```

## Auth Flow

Email-based login (no OIDC required):
1. `POST /api/v1/auth/email-login` with `{"email": "user@example.com"}`
2. Backend creates or fetches the user where `user.id = email`
3. If email matches `OWNER_EMAIL` env var, role is set to `admin`
4. Returns `{"token": "<JWT>"}` — frontend stores in `localStorage["token"]`
5. All subsequent requests send `Authorization: Bearer <token>`

## Build Flow (Plan → Approve → Build)

1. `POST /api/v1/builder/plan` — creates project (status=planning) + generates AI plan, saves to DB
2. Frontend shows plan in chat with editable steps
3. User edits plan → `PATCH /api/v1/builder/projects/{id}/plan` to save changes
4. User clicks "Start Build" → frontend connects to `GET /api/v1/builder/stream/{id}` SSE
5. SSE stream reads plan from DB (skips regeneration), builds app, streams events

## Project Persistence

- All projects are saved in the `projects` table: `user_id`, `container_id`, `container_status`, `plan`
- `GET    /api/v1/builder/projects` — list all projects for current user
- `GET    /api/v1/builder/projects/{id}` — full project detail including `generated_code`
- `DELETE /api/v1/builder/projects/{id}` — delete a project and all its data
- `POST   /api/v1/builder/projects/{id}/resume` — start stopped container, return preview URL
- `SandboxManager.ensure_running(container_id)` — starts a stopped Docker container

## Generated App Data Persistence

Each generated app has access to a real PostgreSQL-backed store via `window.DB` (injected by the builder). Data is isolated per project and persists across page reloads and container restarts.

Table: `app_data (id, project_id, collection, record_id, data TEXT, created_at, updated_at)`

Router: `routers/app_data.py` — no JWT required (isolated by `project_id`)
- `GET    /api/v1/app-data/{project_id}/{collection}` → list records
- `PUT    /api/v1/app-data/{project_id}/{collection}/{record_id}` → upsert
- `DELETE /api/v1/app-data/{project_id}/{collection}/{record_id}` → delete one
- `DELETE /api/v1/app-data/{project_id}/{collection}` → clear collection

Injected helper (`ManagerAgent._inject_db_helper`):
```js
await window.DB.list('items')         // → array
await window.DB.save('items', {id?, ...fields})  // upsert, auto-id if omitted
await window.DB.delete('items', id)
await window.DB.clear('items')
```

### Strict Rules
1. Do NOT modify, create, delete, or rewrite any files or subfolders under:
    - app/backend/core/**
    - app/backend/models/**
    - app/backend/main.py
    - app/backend/lambda_handler.py
2. All code generation and edits must be limited to non-protected directories only.
3. Never suggest changes, patches, diffs, or refactors that touch protected paths.

### Router Development Notes
- Routers under `routers/` are **auto-discovered** — no manual `include_router` call needed.
- All API routes MUST use prefix `/api/v1/` to be correctly proxied through Lambda.
- Read `core/config.py` `settings` for env vars: `settings.stripe_secret_key` reads `STRIPE_SECRET_KEY` dynamically.

## Table Management Rules
- IMPORTANT: DO NOT CREATE ANY USER TABLES. User management is FULLY handled by Atoms Cloud's builtin user table.

## Privacy / Header UI
- By default, do NOT display the logged-in user's email/name/userId in the header/top-right area.
- Use an avatar/person icon only, unless the user explicitly asks to show user info.

---
## Development Guides

### Step 2: Read Frontend README
After reading this file, use `Editor.read` to also load the frontend README:
- `app/frontend/README.md` — Frontend tech stack, component usage, and build commands.

### Step 3: Read Skill Guides

**Must-read for ALL full-stack projects** (read immediately after the frontend README):
- **Web SDK**: Frontend authorization and data model access via metagptx/web-sdk. Covers Auth flow, Entity CRUD operations (query/queryAll/get/create/update/delete), and Backend Custom API invocation using client.apiCall.invoke.
  - Document: `app/backend/skills_docs/web_sdk.md`

**Read on demand** (use `Editor.read` to load the relevant guide based on your project requirements, before implementing that feature):
- **AI Capability**: AI text/image generation integration using aihub module. Covers available models (GPT, Gemini, Claude, DeepSeek), frontend SDK client.ai (gentxt/genimg with streaming), backend AIHubService usage, and error handling patterns.
  - Document: `app/backend/skills_docs/ai_capability.md`
- **Backend Custom API**: Backend custom API development with FastAPI. Covers service logic implementation under services/, API endpoint routing under routers/, automatic routing, environment variables, and a complete Stripe payment integration example including create_payment_session and verify_payment.
  - Document: `app/backend/skills_docs/custom_api.md`
- **Object Storage**: File and media storage integration via ObjectStorage. Covers upload/download presigned URLs, bucket management, database object_key storage pattern, and web-sdk client.storage APIs for managing files, images, and videos.
  - Document: `app/backend/skills_docs/object_storage.md`
