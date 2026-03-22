# Frontend

## Tech Stack

Vite + TypeScript + React + shadcn-ui + Tailwind CSS

## File Structure

```
src/
├── pages/
│   └── Index.tsx          # Main page: chat, SSE stream, project state, build flow
├── components/
│   ├── Header.tsx          # Top bar with project count and "My Projects" button
│   ├── ChatPanel.tsx       # Left panel: chat messages, prompt input, plan review
│   ├── TerminalPanel.tsx   # Middle panel: real-time build log stream
│   ├── PreviewPanel.tsx    # Right panel: iframe preview of generated app (no sandbox)
│   └── ProjectsDrawer.tsx  # Slide-out drawer: project list with Open + Delete buttons
├── lib/
│   ├── auth.ts             # RPApi class: email login, JWT storage, apiGet/Post/Patch/Delete
│   ├── tts.ts              # speakText(text): strips markdown, calls /api/v1/tts/speak, plays WAV
│   └── config.ts           # Base URL helpers
└── api/
    └── settings.ts         # API key status / save / delete
```

## Components

- All shadcn/ui components are pre-downloaded and available at `@/components/ui`

## Styling

- Add global styles to `src/index.css` or create new CSS files as needed
- Use Tailwind classes for styling components

## Development

- Import components from `@/components/ui` in your React components
- Customize the UI by modifying the Tailwind configuration

## Note

The `@/` path alias points to the `src/` directory

# Commands

**Install Dependencies**

```shell
pnpm i
```

**Start Preview**

```shell
pnpm run dev
```

**To build**

```shell
pnpm run build
```
