import mermaid from 'mermaid';
import { checkSource } from './flowchart';
import { diagramQueue } from './serial-queue';

let sequence = 0;

export interface RenderedDiagram {
  source: string;
  svg: string;
  width: number;
  height: number;
}

export function renderDiagram(source: string, isCurrent: () => boolean): Promise<RenderedDiagram | undefined> {
  return diagramQueue.run(async () => {
    if (!isCurrent()) return;
    checkSource(source);
    // Re-initialize on every render so themes/config from prior frontmatter or %%{init}%% directives never leak.
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      secure: ['secure', 'securityLevel', 'startOnLoad', 'maxTextSize', 'suppressErrorRendering', 'maxEdges', 'htmlLabels'],
      theme: 'default',
      htmlLabels: false,
      fontFamily: 'Arial, "Noto Sans TC", sans-serif',
      maxTextSize: 50_000,
      maxEdges: 500,
      flowchart: { curve: 'linear', useMaxWidth: false },
      sequence: { useMaxWidth: false },
      er: { useMaxWidth: false },
      class: { useMaxWidth: false },
      state: { useMaxWidth: false },
      gantt: { useMaxWidth: false },
      journey: { useMaxWidth: false },
      pie: { useMaxWidth: false },
      quadrantChart: { useMaxWidth: false },
      xyChart: { useMaxWidth: false },
      requirement: { useMaxWidth: false },
      mindmap: { useMaxWidth: false },
      timeline: { useMaxWidth: false },
      gitGraph: { useMaxWidth: false },
      c4: { useMaxWidth: false },
      sankey: { useMaxWidth: false },
      block: { useMaxWidth: false },
      packet: { useMaxWidth: false },
      kanban: { useMaxWidth: false },
      architecture: { useMaxWidth: false },
      radar: { useMaxWidth: false },
      treeView: { useMaxWidth: false },
      ishikawa: { useMaxWidth: false },
      suppressErrorRendering: true,
    } as Parameters<typeof mermaid.initialize>[0]);
    const host = document.createElement('div');
    host.className = 'render-host';
    host.setAttribute('aria-hidden', 'true');
    document.body.append(host);
    try {
      const { svg } = await mermaid.render(`mermaid-preview-${++sequence}`, source, host);
      if (!isCurrent()) return;
      const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
      const root = doc.documentElement;
      if (doc.querySelector('parsererror') || root.localName !== 'svg') throw new Error('無法產生有效的 SVG 預覽。');
      const viewBox = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
      const width = viewBox[2] > 0 ? viewBox[2] : Number.parseFloat(root.getAttribute('width') ?? '');
      const height = viewBox[3] > 0 ? viewBox[3] : Number.parseFloat(root.getAttribute('height') ?? '');
      if (!(width > 0 && height > 0)) throw new Error('圖表的圖片尺寸無效。');
      // Some Mermaid diagrams (e.g. journey) emit <switch><foreignObject/><text/></switch> even when htmlLabels is false.
      // Replace those switches with their pure-SVG fallback children so PNG export and SVG editors work cleanly.
      for (const sw of [...root.querySelectorAll('switch')]) {
        const fallback = [...sw.children].filter((child) => child.localName.toLowerCase() !== 'foreignobject');
        if (fallback.length) sw.replaceWith(...fallback);
      }
      root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      root.setAttribute('width', String(width));
      root.setAttribute('height', String(height));
      root.removeAttribute('style');
      return { source, svg: new XMLSerializer().serializeToString(root), width, height };
    } finally {
      host.remove();
    }
  });
}
