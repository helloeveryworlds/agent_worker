# AI Software Engineer MVP - Development Plan

## Design Guidelines

### Design References
- **Cursor.sh**: Dark IDE-like interface with chat panel
- **Replit.com**: Split-pane layout with code/preview
- **Style**: Dark Mode IDE / Developer Tool Aesthetic

### Color Palette
- Background: #0A0B0F (Deep dark)
- Surface: #12131A (Card/panel background)
- Border: #1E2030 (Subtle borders)
- Accent: #6366F1 (Indigo - primary actions)
- Accent Hover: #818CF8 (Lighter indigo)
- Success: #22C55E (Green - success states)
- Warning: #F59E0B (Amber - in-progress)
- Error: #EF4444 (Red - errors)
- Text Primary: #F1F5F9 (White-ish)
- Text Secondary: #94A3B8 (Muted gray)
- Terminal BG: #0D0E12 (Darker than surface)
- Terminal Green: #4ADE80 (Log text)

### Typography
- Headings: Inter font-weight 700
- Body: Inter font-weight 400
- Code/Terminal: JetBrains Mono / monospace

### Key Component Styles
- Chat bubbles: Rounded, dark surface with accent border for AI responses
- Terminal: Monospace font, dark background, green/white text with timestamps
- Buttons: Indigo gradient, rounded-lg, hover glow effect
- Input: Dark surface, subtle border, focus ring indigo
- iframe preview: Full panel with loading skeleton

### Images to Generate
1. **hero-ai-engineer.jpg** - Futuristic AI coding visualization, dark theme with glowing code lines and neural network patterns (Style: photorealistic, dark mood, 1024x576)
2. **logo-ai-builder.png** - Minimalist AI builder logo, geometric brain/code symbol in indigo on transparent (Style: minimalist, 1024x1024)
3. **empty-state-rocket.jpg** - Stylized rocket launching from a laptop screen, dark background with indigo glow (Style: 3d, 1024x576)
4. **pattern-circuit.jpg** - Abstract circuit board pattern, dark with subtle indigo highlights for background texture (Style: minimalist, 1024x1024)

---

## Architecture Overview

The MVP simulates the multi-agent AI Software Engineer system:
- **Frontend**: Single-page app with chat + terminal + iframe preview (3-panel layout)
- **Backend**: 
  - `projects` table to track project state
  - `project_logs` table to store build logs
  - Custom API endpoints for project creation, AI code generation, and log streaming
  - AI capability (claude-4-5-sonnet) to generate code from user prompts

### Sandbox Simulation
Since we're on Atoms Cloud (no Docker), the "sandbox" is simulated:
- Projects get a unique ID and status tracking
- AI generates HTML/CSS/JS code stored in the project record
- The generated code is served via a custom API endpoint as an HTML page
- The iframe previews this served HTML

---

## Development Tasks

### Task 1: Database Setup
- Create `projects` table (id, user_id, title, prompt, status, generated_code, preview_url, created_at, updated_at)
- Create `project_logs` table (id, project_id, message, log_type, created_at)
- Insert sample data for demo

### Task 2: Backend Custom APIs
- `POST /api/v1/builder/create` - Create a new project from prompt
- `POST /api/v1/builder/generate` - Trigger AI code generation (Manager + Worker Agent simulation)
- `GET /api/v1/builder/logs/{project_id}` - Get logs for a project
- `GET /api/v1/builder/preview/{project_id}` - Serve generated HTML for iframe
- `GET /api/v1/builder/projects` - List user's projects

### Task 3: Frontend Implementation
Files to create:
1. `src/pages/Index.tsx` - Main builder page with 3-panel layout
2. `src/components/ChatPanel.tsx` - Chat interface for submitting prompts
3. `src/components/TerminalPanel.tsx` - Real-time log display
4. `src/components/PreviewPanel.tsx` - iframe preview of generated app
5. `src/components/Header.tsx` - Top navigation bar
6. `src/lib/api.ts` - Already exists, use web-sdk

### Task 4: AI Integration
- Use `client.ai.gentxt` with claude-4-5-sonnet to generate complete HTML/CSS/JS
- Stream the generation process to show real-time progress
- Parse and store the generated code

### Task 5: Polish & Build
- Lint check
- Build verification
- UI quality check