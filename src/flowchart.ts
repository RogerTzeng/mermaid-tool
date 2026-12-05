export const MAX_SOURCE_LENGTH = 50_000;

const FRONTMATTER_RE = /^\s*---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/;
const DIRECTIVE_RE = /%%\{[\s\S]*?\}%%/g;

const DIAGRAM_DECLARATIONS: RegExp[] = [
  /^(?:flowchart|graph)(?:\s+(?:TD|TB|BT|LR|RL))?(?:\s*;|\s*$)/,
  /^flowchart-elk(?:\s+(?:TD|TB|BT|LR|RL))?(?:\s*;|\s*$)/,
  /^sequenceDiagram(?:\s*;|\s*$)/,
  /^erDiagram(?:\s*;|\s*$)/,
  /^classDiagram(?:-v2)?(?:\s*;|\s*$)/,
  /^stateDiagram(?:-v2)?(?:\s*;|\s*$)/,
  /^gantt(?:\s*;|\s*$)/,
  /^pie(?:\s+showData|\s+title\b|\s*;|\s*$)/,
  /^gitGraph(?:\s+(?:LR|TB|BT):?|\s*;|\s*$)/,
  /^journey(?:\s*;|\s*$)/,
  /^mindmap(?:\s*;|\s*$)/,
  /^timeline(?:\s*;|\s*$)/,
  /^quadrantChart(?:\s*;|\s*$)/,
  /^requirement(?:Diagram)?(?:\s*;|\s*$)/,
  /^C4(?:Context|Container|Component|Dynamic|Deployment)(?:\s*;|\s*$)/,
  /^sankey(?:-beta)?(?:\s*;|\s*$)/,
  /^xychart(?:-beta)?(?:\s*;|\s*$)/,
  /^block(?:-beta)?(?:\s*;|\s*$)/,
  /^packet(?:-beta)?(?:\s*;|\s*$)/,
  /^kanban(?:\s*;|\s*$)/,
  /^architecture(?:-beta)?(?:\s*;|\s*$)/,
  /^radar-beta(?:\s*;|\s*$)/,
  /^treemap(?:-beta)?(?:\s*;|\s*$)/,
  /^venn-beta(?:\s*;|\s*$)/,
  /^treeView-beta(?:\s*;|\s*$)/,
  /^ishikawa(?:-beta)?(?:\s*;|\s*$)/i,
  /^eventmodeling(?:\s*;|\s*$)/,
  /^agentflow-beta(?:\s*;|\s*$)/,
  /^swimlane-beta(?:\s*;|\s*$)/,
  /^usecase-beta(?:\s*;|\s*$)/,
  /^wardley-beta(?:\s*;|\s*$)/i,
  /^cynefin-beta(?:\s*:|\s*;|\s*$)/,
  /^railroad(?:-(?:ebnf|abnf|peg))?-beta(?:\s*;|\s*$)/i,
  /^info(?:\s*;|\s*$)/,
];

export function hasDirectivesOrFrontmatter(source: string): boolean {
  return FRONTMATTER_RE.test(source) || /%%\s*\{/.test(source);
}

export function extractDiagramHeader(source: string): string | undefined {
  const withoutFrontmatter = source.replace(FRONTMATTER_RE, '');
  const withoutDirectives = withoutFrontmatter.replace(DIRECTIVE_RE, '');
  return withoutDirectives
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith('%%'));
}

const CLICK_SUPPORTED_RE = /^(?:flowchart(?:-elk)?|graph|classDiagram(?:-v2)?|gantt)\b/;

export function checkSource(source: string): void {
  if (!source.trim()) throw new Error('貼上 Mermaid 程式碼，或載入一個範例。');
  if (source.length > MAX_SOURCE_LENGTH) throw new Error('程式碼超過 50,000 字元，請縮小圖表。');
  const first = extractDiagramHeader(source);
  if (!first || !DIAGRAM_DECLARATIONS.some((pattern) => pattern.test(first))) {
    throw new Error('不支援的 Mermaid 圖表宣告，請以有效的圖表類型開頭（如 flowchart、sequenceDiagram、erDiagram、classDiagram 等）。');
  }
  if (
    (CLICK_SUPPORTED_RE.test(first) && /^\s*click\s/m.test(source)) ||
    /@\{[^}]*\b(img|icon)\s*:/s.test(source) ||
    /<\s*(img|image|iframe|script)\b/i.test(source)
  ) {
    throw new Error('不支援互動 click 指令、外部圖片或圖示，請改用一般文字節點。');
  }
}

export function safeFilename(value: string): string {
  return value.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/g, '').slice(0, 100) || 'mermaid-diagram';
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
