<div align="center">

# Mermaid Studio

### Turn Mermaid code into diagrams you can share and keep editing.

Live Preview · Pan & Zoom · 4 Export Formats · 繁體中文 / English

**English** | [繁體中文](README.zh-TW.md)

**[🚀 Try It Online](https://rogertzeng.github.io/mermaid-tool/)** · [Quick Start](#quick-start) · [Run Locally](#run-locally)

No sign-up · No API key · Processed locally in your browser

</div>

---

Writing the diagram is only the first step. **Mermaid Studio** lets you edit and preview in real time, then download ready-to-share images or export to **draw.io / Excalidraw** to keep refining text, shapes, and connectors.

Built for documenting system architecture, writing technical specs, and illustrating service interactions or multi-agent workflows.

## ✨ What You Can Do

| Feature | Experience |
| --- | --- |
| ⚡ Live Preview | Paste Mermaid code and watch the diagram update automatically as you pause typing |
| 🖱️ Smooth Navigation | Cursor-centered wheel zoom, click-and-drag panning, touch pinch-zoom, fullscreen preview, and one-click fit to view |
| 🧩 Keep Editing | Export to draw.io and Excalidraw with editable shapes, text, and connectors preserved |
| 🖼️ Ready to Share | Download PNG or SVG for slides, docs, and project READMEs |
| 🌐 Bilingual UI | Switch between Traditional Chinese and English; your preference is saved in the browser |
| 🔒 Browser-Only Processing | Your diagram code and exported files never leave your browser |

## 🚀 Quick Start

1. **[Open Mermaid Studio](https://rogertzeng.github.io/mermaid-tool/)**.
2. Paste Mermaid code, import a `.mmd` / `.mermaid` file, or pick a built-in example.
3. Zoom with the scroll wheel (or pinch on touchscreens) and drag to inspect the diagram.
4. Enter a file name and choose your preferred export format.

> Want to try it right away? Load one of the built-in examples—including flowcharts (Approval Workflow, Groups & Services, Multiline & Branches), Multi-Agent Sequence Diagram, E-commerce ERD, Class, State, Gantt, Pie, Git Graph, Mindmap, Timeline, Journey, Quadrant, XY Chart, and Kanban.

## 📦 One Diagram, Four Formats

| Format | Best For | Export Contents |
| --- | --- | --- |
| **PNG** | Slides, chat, quick sharing | White background, 2× resolution raster image |
| **SVG** | Docs, crisp scaling | Vector image preserving the exact Mermaid preview appearance |
| **draw.io** | Layout tweaking, collaborative editing | Editable `.drawio` shapes, text, groups, and connectors |
| **Excalidraw** | Visual brainstorming, further sketching | Editable `.excalidraw` shapes, text, and arrows |

**Continue editing:** In draw.io / diagrams.net, use **File → Open**; in Excalidraw, use **Open** or drag and drop the exported file onto the canvas.

> Editable exports preserve structure and approximate layout; fonts, strokes, and some styles may differ from the Mermaid preview. If you need pixel-accurate preview fidelity, export as PNG or SVG.

## 📝 Supported Diagrams & Syntax

Full support for Mermaid 12 built-in diagram types and configuration syntax:

- **Architecture & Flows**: `flowchart` / `graph` (including `flowchart-elk`), `sequenceDiagram`, `erDiagram`, `classDiagram`, `stateDiagram` / `stateDiagram-v2`, `architecture`, `C4Context` / `C4Container` / `C4Component` / `C4Dynamic` / `C4Deployment`, `requirementDiagram`, `block`
- **Planning, Timelines & Ideation**: `gantt`, `mindmap`, `timeline`, `journey`, `kanban`, `gitGraph`
- **Data & Visualization**: `pie`, `quadrantChart`, `xychart`, `sankey`, `packet`, `radar-beta`, `treemap`, `venn-beta`, `treeView-beta`, `ishikawa`, `eventmodeling`, `agentflow-beta`, `swimlane-beta`, `usecase-beta`, `wardley-beta`, `cynefin-beta`, `railroad-beta`
- **Configuration**: Supports YAML frontmatter (`--- title / config ---`) and `%%{init: ...}%%` theme/style directives (while enforcing `securityLevel: strict` and pure SVG output).

All diagram types support live preview and all four export formats (PNG / SVG / draw.io / Excalidraw). Specialized shapes may be simplified to basic shapes depending on converter capabilities.

## 💻 Run Locally

Requires **Node.js 22.12+** (Node.js 24 recommended) and npm.

```bash
git clone https://github.com/RogerTzeng/mermaid-tool.git
cd mermaid-tool
npm ci
npm run dev
```

Open the URL printed in your terminal (default: `http://127.0.0.1:5173`). Press `Ctrl+C` to stop the server.

Internet access is only needed for the initial install; once installed, both local development and production builds have zero CDN dependencies. Pushing to `main` triggers GitHub Actions to automatically build and deploy to GitHub Pages.

<details>
<summary>Development Commands</summary>

```bash
npm test                # Run unit tests
npm run typecheck       # Run TypeScript type checking
npm run build           # Build production bundle to dist/
npm run preview         # Preview the production build
```

Browser integration tests:

```bash
npx playwright install chromium
npm run test:browser
```

Downloading Chromium for the first time requires internet access; on Linux you may also need to install system browser dependencies.

</details>

## 📌 Notes & Limits

- **Save your source code**: Refreshing the page clears your current input; there is no cloud storage.
- Optimized for desktop Chrome / Edge.
- Source code limit is 50,000 characters, with up to 500 edges for flowcharts. PNG export is capped at 16,384 px per side and 64,000,000 total pixels; use SVG for larger diagrams.
- Interactive `click` directives, external images/icons, and reverse-importing edited files back into Mermaid are not supported.
- Downloads are paused while there are syntax errors or while the preview is updating; editable exports that cannot be converted safely will report the reason.

---

Built with **React · TypeScript · Vite · Mermaid**. Verified with unit tests, Playwright browser integration tests, production builds, and import checks in both draw.io and Excalidraw.
