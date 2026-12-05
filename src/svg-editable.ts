import { simplifyPath, type Bounds } from './editable-style';

type Point = [number, number];
type Arrowhead =
  | 'arrow'
  | 'bar'
  | 'dot'
  | 'circle'
  | 'circle_outline'
  | 'triangle'
  | 'triangle_outline'
  | 'diamond'
  | 'diamond_outline'
  | 'crowfoot_one'
  | 'crowfoot_many'
  | 'crowfoot_one_or_many';

export interface SvgEditableGeometry extends Bounds {
  points?: Point[];
  text?: string;
  fontSize?: number;
  strokeColor?: string;
}

export interface SvgEditableResult {
  skeleton: Record<string, unknown>[];
  geometry: Map<string, SvgEditableGeometry>;
}

const SKIP_TAGS = new Set(['defs', 'style', 'script', 'title', 'desc', 'metadata', 'marker', 'clippath', 'mask', 'pattern', 'lineargradient', 'radialgradient', 'filter', 'foreignobject']);
const SVG_NS = 'http://www.w3.org/2000/svg';

function parseColor(value: string | null | undefined): { hex: string; alpha: number } | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed === 'none' || trimmed === 'transparent') return { hex: 'transparent', alpha: 0 };
  if (/^#[\da-f]{3,8}$/i.test(trimmed)) return { hex: trimmed, alpha: 1 };
  const rgb = trimmed.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/);
  if (!rgb) return undefined;
  const hex = `#${rgb.slice(1, 4).map((n) => Math.max(0, Math.min(255, Math.round(Number(n)))).toString(16).padStart(2, '0')).join('')}`;
  const alpha = rgb[4] === undefined ? 1 : Math.max(0, Math.min(1, Number(rgb[4])));
  return alpha === 0 ? { hex: 'transparent', alpha: 0 } : { hex, alpha };
}

function markerArrowhead(value: string | null | undefined): Arrowhead | null {
  if (!value || value === 'none') return null;
  const lower = value.toLowerCase();
  if (/one[_-]?or[_-]?more/.test(lower)) return 'crowfoot_one_or_many';
  if (/zero[_-]?or[_-]?more/.test(lower)) return 'crowfoot_many';
  if (/(?:only|zero[_-]?or)[_-]?one/.test(lower)) return 'crowfoot_one';
  if (lower.includes('composition') || lower.includes('aggregation') || lower.includes('diamond')) return 'diamond';
  if (lower.includes('extension') || lower.includes('triangle')) return 'triangle';
  if (lower.includes('circle') || lower.includes('dot') || lower.includes('lollipop')) return 'circle';
  if (lower.includes('cross') || lower.includes('bar')) return 'bar';
  return 'arrow';
}

function strokeStyleOf(computed: CSSStyleDeclaration): 'solid' | 'dashed' | 'dotted' {
  const dash = computed.strokeDasharray.trim();
  if (!dash || dash === 'none') return 'solid';
  const parts = dash.split(/[\s,]+/).map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (!parts.length) return 'solid';
  return parts[0] <= 2.5 ? 'dotted' : 'dashed';
}

function splitPathSubpaths(d: string): string[] {
  const trimmed = d.trim();
  if (!trimmed) return [];
  // Only split when there are multiple absolute M commands so relative m commands keep their cursor.
  const parts = trimmed.split(/(?=[M])/).map((part) => part.trim()).filter(Boolean);
  return parts.length > 1 && parts.every((part) => part.startsWith('M')) ? parts : [trimmed];
}

function isAxisAlignedRect(points: Point[], box: Bounds): boolean {
  if (points.length < 4 || points.length > 6 || box.width < 1 || box.height < 1) return false;
  const tol = 1.5;
  const unique: Point[] = [];
  for (const p of points) {
    if (!unique.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < tol)) unique.push(p);
  }
  if (unique.length !== 4) return false;
  const corners: Point[] = [
    [box.x, box.y],
    [box.x + box.width, box.y],
    [box.x + box.width, box.y + box.height],
    [box.x, box.y + box.height],
  ];
  return corners.every((corner) => unique.some((p) => Math.hypot(p[0] - corner[0], p[1] - corner[1]) < tol));
}

function isDiamond(points: Point[], box: Bounds): boolean {
  if (points.length < 4 || points.length > 5 || box.width < 1 || box.height < 1) return false;
  const tol = 1.5;
  const unique: Point[] = [];
  for (const p of points) {
    if (!unique.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < tol)) unique.push(p);
  }
  if (unique.length !== 4) return false;
  const midpoints: Point[] = [
    [box.x + box.width / 2, box.y],
    [box.x + box.width, box.y + box.height / 2],
    [box.x + box.width / 2, box.y + box.height],
    [box.x, box.y + box.height / 2],
  ];
  return midpoints.every((mid) => unique.some((p) => Math.hypot(p[0] - mid[0], p[1] - mid[1]) < tol));
}

function boundsOfPoints(points: Point[]): Bounds {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

function extractTextContent(textEl: SVGTextElement): string {
  const outer = [...textEl.querySelectorAll('.text-outer-tspan')];
  if (outer.length) return outer.map((row) => row.textContent ?? '').join('\n').trim();
  const tspans = [...textEl.children].filter((child) => child.localName === 'tspan');
  if (tspans.length > 1) {
    const lines: string[] = [];
    let current = '';
    let lastY: string | null = null;
    for (const span of tspans) {
      const y = span.getAttribute('y');
      const dy = span.getAttribute('dy');
      const chunk = span.textContent ?? '';
      if (current && ((y !== null && y !== lastY) || (dy !== null && Number.parseFloat(dy) > 0))) {
        lines.push(current);
        current = chunk;
      } else {
        current += chunk;
      }
      if (y !== null) lastY = y;
    }
    if (current) lines.push(current);
    return lines.join('\n').trim();
  }
  return (textEl.textContent ?? '').trim();
}

function parseSvg(svg: string): SVGSVGElement | null {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  if (doc.querySelector('parsererror') || doc.documentElement.localName !== 'svg') return null;
  return document.importNode(doc.documentElement, true) as unknown as SVGSVGElement;
}

export function svgToEditableElements(svg: string): SvgEditableResult {
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;opacity:0;pointer-events:none;left:-99999px;top:-99999px';
  const parsedRoot = parseSvg(svg);
  if (!parsedRoot) throw new Error('無法產生有效的 SVG 預覽。');
  host.append(parsedRoot);
  document.body.append(host);

  try {
    const root = parsedRoot;
    const rootCtm = root.getScreenCTM();
    if (!rootCtm) throw new Error('無法讀取 SVG 座標系統。');
    const inverseRoot = rootCtm.inverse();

    const skeleton: Record<string, unknown>[] = [];
    const geometry = new Map<string, SvgEditableGeometry>();
    let seq = 0;
    const nextId = (prefix: string) => `${prefix}-${++seq}`;

    const matrixOf = (element: SVGGraphicsElement) => {
      const ctm = element.getScreenCTM();
      return ctm ? inverseRoot.multiply(ctm) : new DOMMatrix();
    };

    const transformPoint = (x: number, y: number, matrix: DOMMatrix): Point => {
      const pt = new DOMPoint(x, y).matrixTransform(matrix);
      return [pt.x, pt.y];
    };

    const transformBBox = (element: SVGGraphicsElement): Bounds | undefined => {
      const box = element.getBBox();
      if (![box.x, box.y, box.width, box.height].every(Number.isFinite)) return undefined;
      const matrix = matrixOf(element);
      const corners = [
        transformPoint(box.x, box.y, matrix),
        transformPoint(box.x + box.width, box.y, matrix),
        transformPoint(box.x + box.width, box.y + box.height, matrix),
        transformPoint(box.x, box.y + box.height, matrix),
      ];
      return boundsOfPoints(corners);
    };

    const samplePathElement = (pathEl: SVGPathElement, matrix: DOMMatrix): Point[] => {
      const length = pathEl.getTotalLength();
      if (!Number.isFinite(length) || length <= 0) return [];
      const samples = Math.max(2, Math.min(400, Math.ceil(length / 3)));
      const points: Point[] = [];
      for (let i = 0; i <= samples; i++) {
        const pt = pathEl.getPointAtLength((length * i) / samples).matrixTransform(matrix);
        if (Number.isFinite(pt.x) && Number.isFinite(pt.y)) points.push([pt.x, pt.y]);
      }
      return points.length >= 2 ? simplifyPath(points) : [];
    };

    const emitShape = (
      type: 'rectangle' | 'ellipse' | 'diamond',
      bounds: Bounds,
      computed: CSSStyleDeclaration,
      groupIds: string[],
      extra: Record<string, unknown> = {},
    ) => {
      if (!(bounds.width > 0.5 && bounds.height > 0.5)) return;
      const fill = parseColor(computed.fill);
      const stroke = parseColor(computed.stroke);
      const strokeWidth = Number.parseFloat(computed.strokeWidth) || 0;
      const hasFill = Boolean(fill && fill.hex !== 'transparent');
      const hasStroke = Boolean(stroke && stroke.hex !== 'transparent' && strokeWidth > 0);
      if (!hasFill && !hasStroke) return;

      const parsedOpacity = Number.parseFloat(computed.opacity);
      const opacityVal = Math.round(Math.max(0, Math.min(1, Number.isFinite(parsedOpacity) ? parsedOpacity : 1)) * 100);
      if (opacityVal <= 0) return;

      const id = nextId(type);
      const strokeColor = hasStroke ? stroke!.hex : 'transparent';
      const backgroundColor = hasFill ? fill!.hex : 'transparent';
      geometry.set(id, { ...bounds });
      skeleton.push({
        id,
        type,
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        strokeColor,
        backgroundColor,
        strokeWidth: hasStroke ? Math.max(1, strokeWidth) : 1,
        strokeStyle: strokeStyleOf(computed),
        fillStyle: 'solid',
        roughness: 0,
        opacity: opacityVal,
        groupIds: [...groupIds],
        ...extra,
      });
    };

    const emitPolyline = (
      points: Point[],
      computed: CSSStyleDeclaration,
      groupIds: string[],
      startArrowhead: Arrowhead | null,
      endArrowhead: Arrowhead | null,
      closed = false,
    ) => {
      if (points.length < 2) return;
      const bounds = boundsOfPoints(points);
      if (Math.hypot(bounds.width, bounds.height) < 0.5) return;
      const fill = closed ? parseColor(computed.fill) : undefined;
      const stroke = parseColor(computed.stroke);
      const strokeWidth = Number.parseFloat(computed.strokeWidth) || 0;
      const hasFill = Boolean(fill && fill.hex !== 'transparent');
      const hasStroke = Boolean(stroke && stroke.hex !== 'transparent' && strokeWidth > 0);
      if (!hasFill && !hasStroke) return;

      const parsedOpacity = Number.parseFloat(computed.opacity);
      const opacityVal = Math.round(Math.max(0, Math.min(1, Number.isFinite(parsedOpacity) ? parsedOpacity : 1)) * 100);
      if (opacityVal <= 0) return;

      const [originX, originY] = points[0];
      const relative: Point[] = points.map(([x, y]) => [x - originX, y - originY]);
      const isArrow = Boolean(startArrowhead || endArrowhead);
      const id = nextId(isArrow ? 'arrow' : 'line');

      geometry.set(id, { x: originX, y: originY, width: bounds.width, height: bounds.height, points: relative });
      skeleton.push({
        id,
        type: isArrow ? 'arrow' : 'line',
        x: originX,
        y: originY,
        width: bounds.width,
        height: bounds.height,
        points: relative,
        strokeColor: hasStroke ? stroke!.hex : '#1e293b',
        backgroundColor: hasFill ? fill!.hex : 'transparent',
        strokeWidth: Math.max(1, strokeWidth),
        strokeStyle: strokeStyleOf(computed),
        fillStyle: 'solid',
        roughness: 0,
        roundness: null,
        opacity: opacityVal,
        startArrowhead: isArrow ? startArrowhead : null,
        endArrowhead: isArrow ? endArrowhead : null,
        groupIds: [...groupIds],
      });
    };

    const walk = (element: Element, groupIds: string[]) => {
      const tag = element.localName.toLowerCase();
      if (SKIP_TAGS.has(tag)) return;

      const computed = getComputedStyle(element);
      if (computed.display === 'none' || computed.visibility === 'hidden' || Number.parseFloat(computed.opacity) === 0) {
        return;
      }

      if (tag === 'g' || tag === 'svg' || tag === 'switch') {
        let nextGroups = groupIds;
        if (tag === 'g' && (element.classList.contains('node') || element.classList.contains('cluster'))) {
          nextGroups = [nextId('group'), ...groupIds];
        }
        for (const child of element.children) walk(child, nextGroups);
        return;
      }

      if (tag === 'rect') {
        const bounds = transformBBox(element as SVGRectElement);
        if (!bounds) return;
        const rx = Number.parseFloat(element.getAttribute('rx') ?? '0') || 0;
        const ry = Number.parseFloat(element.getAttribute('ry') ?? '0') || 0;
        emitShape('rectangle', bounds, computed, groupIds, { roundness: rx > 0 || ry > 0 ? { type: 3 } : null });
        return;
      }

      if (tag === 'circle' || tag === 'ellipse') {
        const bounds = transformBBox(element as SVGGeometryElement);
        if (!bounds) return;
        emitShape('ellipse', bounds, computed, groupIds);
        return;
      }

      if (tag === 'line') {
        const lineEl = element as SVGLineElement;
        const matrix = matrixOf(lineEl);
        const p1 = transformPoint(lineEl.x1.baseVal.value, lineEl.y1.baseVal.value, matrix);
        const p2 = transformPoint(lineEl.x2.baseVal.value, lineEl.y2.baseVal.value, matrix);
        if (Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) < 0.5) return;
        const startHead = markerArrowhead(element.getAttribute('marker-start') ?? computed.markerStart);
        const endHead = markerArrowhead(element.getAttribute('marker-end') ?? computed.markerEnd);
        emitPolyline([p1, p2], computed, groupIds, startHead, endHead, false);
        return;
      }

      if (tag === 'polygon' || tag === 'polyline') {
        const polyEl = element as SVGPolygonElement | SVGPolylineElement;
        const matrix = matrixOf(polyEl);
        const pts: Point[] = [];
        for (let i = 0; i < polyEl.points.numberOfItems; i++) {
          const item = polyEl.points.getItem(i);
          pts.push(transformPoint(item.x, item.y, matrix));
        }
        if (pts.length < 2) return;
        const bounds = boundsOfPoints(pts);
        if (tag === 'polygon' && isAxisAlignedRect(pts, bounds)) {
          emitShape('rectangle', bounds, computed, groupIds, { roundness: null });
          return;
        }
        if (tag === 'polygon' && isDiamond(pts, bounds)) {
          emitShape('diamond', bounds, computed, groupIds);
          return;
        }
        const closed = tag === 'polygon';
        const finalPts = closed ? [...pts, pts[0]] : pts;
        const startHead = markerArrowhead(element.getAttribute('marker-start') ?? computed.markerStart);
        const endHead = markerArrowhead(element.getAttribute('marker-end') ?? computed.markerEnd);
        emitPolyline(finalPts, computed, groupIds, startHead, endHead, closed);
        return;
      }

      if (tag === 'path') {
        const pathEl = element as SVGPathElement;
        const d = pathEl.getAttribute('d') ?? '';
        const subpaths = splitPathSubpaths(d);
        if (!subpaths.length) return;
        const matrix = matrixOf(pathEl);
        const startHead = markerArrowhead(element.getAttribute('marker-start') ?? computed.markerStart);
        const endHead = markerArrowhead(element.getAttribute('marker-end') ?? computed.markerEnd);
        const isEdge = Boolean(startHead || endHead) ||
          element.classList.contains('relationshipLine') ||
          element.classList.contains('flowchart-link') ||
          element.classList.contains('transition');

        for (const sub of subpaths) {
          let targetPath = pathEl;
          let temp: SVGPathElement | undefined;
          if (subpaths.length > 1) {
            temp = document.createElementNS(SVG_NS, 'path');
            temp.setAttribute('d', sub);
            pathEl.parentNode?.appendChild(temp);
            targetPath = temp;
          }
          try {
            const pts = samplePathElement(targetPath, matrix);
            if (pts.length < 2) continue;
            const closed = /z\s*$/i.test(sub);
            const bounds = boundsOfPoints(pts);
            if (!isEdge && closed && isAxisAlignedRect(pts, bounds)) {
              emitShape('rectangle', bounds, computed, groupIds, { roundness: null });
            } else if (!isEdge && closed && isDiamond(pts, bounds)) {
              emitShape('diamond', bounds, computed, groupIds);
            } else {
              emitPolyline(pts, computed, groupIds, isEdge ? startHead : null, isEdge ? endHead : null, closed && !isEdge);
            }
          } finally {
            temp?.remove();
          }
        }
        return;
      }

      if (tag === 'text') {
        const textEl = element as SVGTextElement;
        const text = extractTextContent(textEl);
        if (!text) return;
        const bounds = transformBBox(textEl);
        if (!bounds || !(bounds.width > 0 && bounds.height > 0)) return;
        const fontSize = Number.parseFloat(computed.fontSize) || 14;
        const fillSource = textEl.querySelector('tspan.text-inner-tspan, tspan') ?? textEl;
        const fill = parseColor(getComputedStyle(fillSource).fill);
        const strokeColor = fill && fill.hex !== 'transparent' ? fill.hex : '#1e293b';
        const anchor = computed.textAnchor;
        const textAlign = anchor === 'start' ? 'left' : anchor === 'end' ? 'right' : 'center';
        const id = nextId('text');
        geometry.set(id, { ...bounds, text, fontSize, strokeColor });
        skeleton.push({
          id,
          type: 'text',
          x: bounds.x,
          y: bounds.y,
          width: bounds.width,
          height: bounds.height,
          text,
          fontSize,
          fontFamily: 2,
          strokeColor,
          textAlign,
          verticalAlign: 'middle',
          groupIds: [...groupIds],
        });
      }
    };

    walk(root, []);
    return { skeleton, geometry };
  } finally {
    host.remove();
  }
}
