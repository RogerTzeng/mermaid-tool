import { test, expect, type Page } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { examples } from '../../src/examples';

async function getDownload(page: Page, format: string): Promise<Buffer> {
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: new RegExp(`^${format}`) }).click();
  const failed = page.getByRole('status').filter({ hasText: /匯出失敗|Export failed/ });
  const file = await Promise.race([waiting, failed.waitFor({ state: 'visible' }).then(async () => { throw new Error(await failed.innerText()); })]);
  return readFile((await file.path())!);
}

test('renders locally and exports images and editable files', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (request) => {
    if (/^https?:/.test(request.url()) && new URL(request.url()).hostname !== '127.0.0.1') external.push(request.url());
  });
  await page.goto('/');
  const preview = page.getByRole('img', { name: 'Mermaid 流程圖預覽' });
  await expect(preview).toBeVisible();
  const svg = await getDownload(page, 'SVG');
  const source = svg.toString();
  const size = await page.evaluate((text) => {
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    if (doc.querySelector('parsererror')) throw new Error('invalid SVG');
    return { width: Number(doc.documentElement.getAttribute('width')), height: Number(doc.documentElement.getAttribute('height')) };
  }, source);
  expect(source).toContain('提交申請');
  expect(source).not.toContain('<foreignObject');
  const png = await getDownload(page, 'PNG');
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(png.readUInt32BE(16)).toBe(Math.ceil(size.width * 2));
  expect(png.readUInt32BE(20)).toBe(Math.ceil(size.height * 2));
  const pixel = await page.evaluate(async (bytes) => {
    const image = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    return [...context.getImageData(0, 0, 1, 1).data];
  }, [...png]);
  expect(pixel).toEqual([255, 255, 255, 255]);

  const drawio = (await getDownload(page, 'draw.io')).toString();
  const structure = await page.evaluate((text) => {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    const cells = [...doc.querySelectorAll('mxCell')];
    const ids = new Set(cells.map((cell) => cell.id));
    return {
      valid: !doc.querySelector('parsererror'),
      unique: ids.size === cells.length,
      vertices: cells.filter((cell) => cell.getAttribute('vertex') === '1').length,
      edges: cells.filter((cell) => cell.getAttribute('edge') === '1').length,
      bound: cells.filter((cell) => cell.getAttribute('edge') === '1').every((cell) => ids.has(cell.getAttribute('source')!) && ids.has(cell.getAttribute('target')!)),
    };
  }, drawio);
  expect(structure).toEqual({ valid: true, unique: true, vertices: 6, edges: 6, bound: true });
  const scene = JSON.parse((await getDownload(page, 'Excalidraw')).toString());
  expect(scene.type).toBe('excalidraw');
  expect(scene.elements.some((element: { type: string }) => element.type === 'image')).toBe(false);
  const arrows = scene.elements.filter((element: { type: string }) => element.type === 'arrow');
  expect(arrows).toHaveLength(6);
  for (const arrow of arrows) {
    expect(arrow.startBinding?.elementId).toBeTruthy();
    expect(arrow.endBinding?.elementId).toBeTruthy();
  }
  expect(external).toEqual([]);
});

test('invalid and empty input disable downloads; only the latest edit is shown', async ({ page }) => {
  await page.goto('/');
  const editor = page.getByRole('textbox', { name: 'Mermaid 程式碼' });
  const svgButton = page.getByRole('button', { name: /^SVG/ });
  await expect(svgButton).toBeEnabled();
  await editor.fill('flowchart TD\nA[broken');
  await expect(svgButton).toBeDisabled();
  await expect(page.getByRole('alert')).toBeVisible();
  await editor.fill('unknownDiagram\nA --> B');
  await expect(page.getByRole('alert')).toContainText('不支援的 Mermaid 圖表宣告');
  await editor.fill('');
  await expect(page.getByText('你的下一張流程圖，從這裡開始')).toBeVisible();
  await expect(svgButton).toBeDisabled();
  await editor.fill('flowchart TD\nA[舊內容] --> B[舊結果]');
  await editor.fill('flowchart LR\nA[最新內容] --> B[最新結果]');
  await expect(svgButton).toBeEnabled();
  const svg = (await getDownload(page, 'SVG')).toString();
  expect(svg).toContain('最新結果');
  expect(svg).not.toContain('舊結果');
  await page.getByRole('button', { name: '放大', exact: true }).click();
  await page.getByRole('button', { name: '符合視窗', exact: true }).click();
});

test('imports text files and exports nested groups and parallel edges', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles({ name: '服務圖.mmd', mimeType: 'text/plain', buffer: Buffer.from(examples.groups.code) });
  await expect(page.getByRole('textbox', { name: '檔案名稱' })).toHaveValue('服務圖');
  await expect(page.getByRole('button', { name: /^draw.io/ })).toBeEnabled();
  const nested = (await getDownload(page, 'draw.io')).toString();
  expect(nested).toContain('style="group;');
  expect(nested).toContain('獨立節點');
  await page.getByRole('textbox', { name: 'Mermaid 程式碼' }).fill('flowchart LR\nA[甲] -->|一| B[乙]\nA -->|二| B\nB --> B');
  await expect(page.getByRole('button', { name: /^Excalidraw/ })).toBeEnabled();
  const scene = JSON.parse((await getDownload(page, 'Excalidraw')).toString());
  const ids = scene.elements.map((element: { id: string }) => element.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(scene.elements.filter((element: { type: string }) => element.type === 'arrow')).toHaveLength(3);
});

test('zooms around the cursor, drags the preview, and resets to fit', async ({ page }) => {
  await page.goto('/');
  const image = page.getByRole('img', { name: 'Mermaid 流程圖預覽' });
  await expect(image).toBeVisible();
  const viewport = page.locator('.preview-viewport');
  const bounds = (await viewport.boundingBox())!;
  const original = (await image.boundingBox())!;
  const anchor = { x: bounds.x + bounds.width * 0.6, y: bounds.y + bounds.height * 0.4 };
  const relative = { x: (anchor.x - original.x) / original.width, y: (anchor.y - original.y) / original.height };
  const scrollY = await page.evaluate(() => window.scrollY);
  await page.mouse.move(anchor.x, anchor.y);
  await page.mouse.wheel(0, -200);
  await expect.poll(async () => (await image.boundingBox())!.width).toBeGreaterThan(original.width);
  const enlarged = (await image.boundingBox())!;
  expect(enlarged.x + relative.x * enlarged.width).toBeCloseTo(anchor.x, 0);
  expect(enlarged.y + relative.y * enlarged.height).toBeCloseTo(anchor.y, 0);
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
  await page.mouse.down();
  await page.mouse.move(anchor.x + 60, anchor.y + 40, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await image.boundingBox())!.x).toBeCloseTo(enlarged.x + 60, 0);
  expect((await image.boundingBox())!.y).toBeCloseTo(enlarged.y + 40, 0);
  await page.mouse.wheel(0, 100);
  await expect.poll(async () => (await image.boundingBox())!.width).toBeLessThan(enlarged.width);
  await page.getByRole('button', { name: '符合視窗', exact: true }).click();
  const reset = (await image.boundingBox())!;
  expect(reset.x).toBeCloseTo(original.x, 0);
  const resetViewport = (await viewport.boundingBox())!;
  expect(reset.y - resetViewport.y).toBeCloseTo(original.y - bounds.y, 0);
  expect(reset.width).toBeCloseTo(original.width, 0);
});

test('pinches to zoom the preview on a touch screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
  await page.goto('/');
  const viewport = page.locator('.preview-viewport');
  await viewport.scrollIntoViewIfNeeded();
  const image = page.getByRole('img', { name: 'Mermaid 流程圖預覽' });
  await expect(image).toBeVisible();
  const bounds = (await viewport.boundingBox())!;
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', offsets: [number, number][]) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: offsets.map(([id, dx]) => ({ id, x: x + dx, y })) });
  const originalWidth = (await image.boundingBox())!.width;
  const scrollY = await page.evaluate(() => window.scrollY);
  await touch('touchStart', [[1, -30]]);
  await touch('touchStart', [[1, -30], [2, 30]]);
  await touch('touchMove', [[1, -80], [2, 80]]);
  await expect.poll(async () => (await image.boundingBox())!.width).toBeGreaterThan(originalWidth * 1.5);
  const enlargedWidth = (await image.boundingBox())!.width;
  await touch('touchMove', [[1, -15], [2, 15]]);
  await expect.poll(async () => (await image.boundingBox())!.width).toBeLessThan(enlargedWidth);
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
  await touch('touchEnd', []);
});

test('expands the live preview and closes it with the button or Escape', async ({ page }) => {
  await page.goto('/');
  const panel = page.locator('.preview-panel');
  const image = page.getByRole('img', { name: 'Mermaid 流程圖預覽' });
  await expect(image).toBeVisible();
  const originalWidth = (await image.boundingBox())!.width;
  await expect(page.getByRole('button', { name: '全螢幕預覽' })).toHaveText('全螢幕');
  await page.getByRole('button', { name: '全螢幕預覽' }).click();
  await expect(panel).toHaveClass(/expanded/);
  await expect.poll(async () => (await image.boundingBox())!.width).toBeGreaterThan(originalWidth * 1.2);
  const fittedWidth = (await image.boundingBox())!.width;
  const zoom = page.getByLabel('縮放比例');
  const initialZoom = Number((await zoom.innerText()).replace('%', ''));
  await page.getByRole('button', { name: '放大' }).click();
  await expect.poll(async () => Number((await zoom.innerText()).replace('%', ''))).toBeGreaterThan(initialZoom);
  await page.getByRole('button', { name: '符合視窗' }).click();
  await expect.poll(async () => (await image.boundingBox())!.width).toBeCloseTo(fittedWidth, 0);
  expect((await panel.boundingBox())!.height).toBeCloseTo(page.viewportSize()!.height, 0);
  await page.getByRole('button', { name: '結束全螢幕' }).click();
  await expect(panel).not.toHaveClass(/expanded/);
  await expect.poll(async () => (await image.boundingBox())!.width).toBeCloseTo(originalWidth, 0);
  await page.getByRole('button', { name: '全螢幕預覽' }).click();
  await page.keyboard.press('Escape');
  await expect(panel).not.toHaveClass(/expanded/);
});

test('full-viewport preview works on mobile without the Fullscreen API', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => { Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', { value: undefined }); });
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Mermaid 程式碼' }).fill('flowchart TD\nA[Start] --> B[Done]');
  const image = page.getByRole('img', { name: 'Mermaid 流程圖預覽' });
  await expect(image).toBeVisible();
  const originalWidth = (await image.boundingBox())!.width;
  const panel = page.locator('.preview-panel');
  await expect(page.getByRole('button', { name: '全螢幕預覽' })).toHaveText('全螢幕');
  await page.getByRole('button', { name: '全螢幕預覽' }).click();
  await expect(panel).toHaveClass(/expanded/);
  await expect.poll(async () => (await image.boundingBox())!.width).toBeGreaterThan(originalWidth * 1.5);
  const bounds = (await panel.boundingBox())!;
  expect(bounds.width).toBeCloseTo(390, 0);
  expect(bounds.height).toBeCloseTo(844, 0);
  await expect(page.getByRole('button', { name: '符合視窗' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).not.toHaveClass(/expanded/);
  await expect.poll(async () => (await image.boundingBox())!.width).toBeCloseTo(originalWidth, 0);
});

test('switches languages without changing the diagram and remembers the selection', async ({ page }) => {
  await page.goto('/');
  const language = page.getByRole('combobox', { name: 'Language / 語言' });
  const original = await page.getByRole('textbox', { name: 'Mermaid 程式碼' }).inputValue();
  await expect(page.getByRole('img', { name: 'Mermaid 流程圖預覽' })).toBeVisible();
  await language.selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { name: 'From ideas to flowcharts' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Mermaid code' })).toHaveValue(original);
  await expect(page.getByRole('button', { name: 'Full screen preview' })).toHaveText('Full screen');
  await expect(page.getByRole('img', { name: 'Mermaid flowchart preview' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Fit to view', exact: true })).toBeEnabled();
  await getDownload(page, 'SVG');
  await expect(page.getByText('Downloaded mermaid-diagram.svg', { exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Mermaid code' }).fill('unknownDiagram\nA --> B');
  await expect(page.getByRole('alert')).toContainText('Unsupported Mermaid diagram declaration.');
  await language.selectOption('zh-TW');
  await expect(page.getByRole('alert')).toContainText('不支援的 Mermaid 圖表宣告');
  await language.selectOption('en');
  await page.reload();
  await expect(language).toHaveValue('en');
  await expect(page.getByRole('heading', { name: 'From ideas to flowcharts' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(language).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.setViewportSize({ width: 320, height: 700 });
  await expect(page.getByRole('button', { name: 'Full screen preview' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await language.selectOption('zh-TW');
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-TW');
  await expect(page.getByRole('heading', { name: '從想法到流程圖' })).toBeVisible();
});

test('previews and exports the multi-agent sequence diagram in all formats', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (request) => {
    if (/^https?:/.test(request.url()) && new URL(request.url()).hostname !== '127.0.0.1') external.push(request.url());
  });
  await page.goto('/');
  await page.getByLabel('載入範例').selectOption('sequence');
  await expect(page.getByRole('button', { name: /^SVG/ })).toBeEnabled();
  const svg = (await getDownload(page, 'SVG')).toString();
  for (const text of ['User', 'NeMo Evaluator', 'Each proposed delegation', 'Authorized', 'Rejected', 'Generate task plan', 'Final response']) expect(svg).toContain(text);
  expect(svg).not.toContain('<foreignObject');
  expect(svg).toContain('sequenceNumber');
  const png = await getDownload(page, 'PNG');
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  const drawio = (await getDownload(page, 'draw.io')).toString();
  expect(drawio).toContain('Final response');
  expect(drawio).toContain('Each proposed delegation');
  const scene = JSON.parse((await getDownload(page, 'Excalidraw')).toString());
  expect(scene.elements.length).toBeGreaterThan(50);
  expect(scene.elements.some((element: { type: string }) => element.type === 'image')).toBe(false);
  expect(scene.elements.some((element: { text?: string }) => element.text?.includes('Final response'))).toBe(true);
  expect(external).toEqual([]);
});

test('previews and exports the ERD diagram in all formats', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (request) => {
    if (/^https?:/.test(request.url()) && new URL(request.url()).hostname !== '127.0.0.1') external.push(request.url());
  });
  await page.goto('/');
  await page.getByLabel('載入範例').selectOption('erd');
  await expect(page.getByRole('button', { name: /^SVG/ })).toBeEnabled();
  const svg = (await getDownload(page, 'SVG')).toString();
  for (const text of ['CUSTOMER', 'ORDER', 'ORDER_ITEM', 'PRODUCT', 'places', 'contains', 'customer_id']) {
    expect(svg).toContain(text);
  }
  expect(svg).not.toContain('<foreignObject');
  const png = await getDownload(page, 'PNG');
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  const drawio = (await getDownload(page, 'draw.io')).toString();
  for (const text of ['CUSTOMER', 'ORDER_ITEM', 'places', 'customer_id']) {
    expect(drawio).toContain(text);
  }
  expect(drawio).toMatch(/ERone|ERmany|ERoneToMany/);
  const scene = JSON.parse((await getDownload(page, 'Excalidraw')).toString());
  expect(scene.type).toBe('excalidraw');
  expect(scene.elements.length).toBeGreaterThan(20);
  expect(scene.elements.some((element: { type: string }) => element.type === 'image')).toBe(false);
  expect(scene.elements.some((element: { text?: string }) => element.text?.includes('CUSTOMER'))).toBe(true);
  expect(scene.elements.some((element: { type: string }) => element.type === 'arrow')).toBe(true);
  expect(external).toEqual([]);
});

test('previews and exports class, state, gantt, pie, gitGraph, mindmap, timeline, journey, quadrant, xychart, kanban, and frontmatter', async ({ page }) => {
  await page.goto('/');
  const exampleChecks: { key: keyof typeof examples; expectText: string }[] = [
    { key: 'class', expectText: 'CreditCardPayment' },
    { key: 'state', expectText: 'Pending' },
    { key: 'gantt', expectText: '產品發佈排程' },
    { key: 'pie', expectText: '自然搜尋' },
    { key: 'gitGraph', expectText: 'feature/erd' },
    { key: 'mindmap', expectText: '甘特與心智圖' },
    { key: 'timeline', expectText: '全圖表類型覆蓋' },
    { key: 'journey', expectText: '開啟編輯器' },
    { key: 'quadrant', expectText: '策略投入' },
    { key: 'xychart', expectText: '季度營收成長' },
    { key: 'kanban', expectText: '支援更多圖表範例' },
  ];
  for (const { key, expectText } of exampleChecks) {
    await page.getByLabel('載入範例').selectOption(key);
    await expect(page.getByRole('button', { name: /^SVG/ })).toBeEnabled({ timeout: 10_000 });
    const svg = (await getDownload(page, 'SVG')).toString();
    expect(svg, `${key} SVG`).toContain(expectText);
    expect(svg, `${key} SVG must not contain foreignObject`).not.toContain('<foreignObject');
    const drawio = (await getDownload(page, 'draw.io')).toString();
    expect(drawio, `${key} draw.io`).toContain('<mxfile');
    const scene = JSON.parse((await getDownload(page, 'Excalidraw')).toString());
    expect(scene.type, `${key} Excalidraw`).toBe('excalidraw');
    expect(scene.elements.length, `${key} Excalidraw elements`).toBeGreaterThan(0);
    expect(scene.elements.some((element: { type: string }) => element.type === 'image'), `${key} no raster fallback`).toBe(false);
  }
  await page.getByRole('textbox', { name: 'Mermaid 程式碼' }).fill(`---
title: Frontmatter Demo
config:
  theme: forest
---
flowchart TD
    A[Start] --> B[End]`);
  await expect(page.getByRole('button', { name: /^SVG/ })).toBeEnabled();
  const frontmatterSvg = (await getDownload(page, 'SVG')).toString();
  expect(frontmatterSvg).toContain('Frontmatter Demo');
  expect(frontmatterSvg).not.toContain('<foreignObject');
  const frontmatterDrawio = (await getDownload(page, 'draw.io')).toString();
  expect(frontmatterDrawio).toContain('Start');
});

test('recovers from a missing diagram chunk without losing the draft', async ({ page }) => {
  let blocked = 0;
  let loads = 0;
  page.on('load', () => { loads++; });
  await page.route(/sequenceDiagram.*\.js/, (route) => {
    if (blocked++ === 0) return route.abort();
    return route.continue();
  });
  await page.goto('/');
  const source = 'sequenceDiagram\n    Alice->>Bob: Hello';
  await page.getByRole('textbox', { name: '檔案名稱' }).fill('saved-draft');
  await page.getByRole('textbox', { name: 'Mermaid 程式碼' }).fill(source);
  await expect.poll(() => loads).toBeGreaterThan(1);
  await expect(page.getByRole('textbox', { name: 'Mermaid 程式碼' })).toHaveValue(source);
  await expect(page.getByRole('textbox', { name: '檔案名稱' })).toHaveValue('saved-draft');
  await expect(page.getByRole('img', { name: 'Mermaid 流程圖預覽' })).toBeVisible();
  expect(blocked).toBeGreaterThan(0);
});

test('editable exports retain class colors, link styles and routed endpoints', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Mermaid 程式碼' }).fill(`flowchart TD
    A[Start] -->|yes| B{Choice}
    B --> C[Accept]
    B --> D[Reject]
    D --> A
    classDef green fill:#dcfce7,stroke:#15803d,color:#14532d
    class A,C green
    style B fill:#fef3c7,stroke:#b45309,color:#78350f
    linkStyle 0 stroke:#e11d48,stroke-width:3px`);
  await expect(page.getByRole('button', { name: /^Excalidraw/ })).toBeEnabled();
  const scene = JSON.parse((await getDownload(page, 'Excalidraw')).toString());
  const start = scene.elements.find((e: { id: string }) => e.id === 'A');
  expect(start.backgroundColor).toBe('#dcfce7');
  expect(start.strokeColor).toBe('#15803d');
  expect(start.fillStyle).toBe('solid');
  const text = scene.elements.find((e: { containerId: string }) => e.containerId === 'A');
  expect(text.strokeColor).toBe('#14532d');
  const arrows = scene.elements.filter((e: { type: string }) => e.type === 'arrow');
  expect(arrows[0].strokeColor).toBe('#e11d48');
  expect(arrows[0].strokeWidth).toBe(3);
  expect(arrows.every((e: { roughness: number; roundness: unknown }) => e.roughness === 0 && e.roundness === null)).toBe(true);
  expect(arrows.some((e: { points: unknown[] }) => e.points.length > 2)).toBe(true);
  const drawio = (await getDownload(page, 'draw.io')).toString();
  for (const style of ['fillColor=#dcfce7', 'strokeColor=#15803d', 'fontColor=#14532d', 'strokeColor=#e11d48', 'exitX=', 'entryX=', 'exitPerimeter=0']) {
    expect(drawio).toContain(style);
  }
});

test('guardrail exports preserve Mermaid preview geometry and delegation', async ({ page }) => {
  await page.goto('/');
  const source = await readFile('tests/fixtures/guardrails.mmd', 'utf8');
  await page.getByRole('textbox', { name: 'Mermaid 程式碼' }).fill(source);
  await expect(page.getByRole('button', { name: /^Excalidraw/ })).toBeEnabled();
  const preview = (await getDownload(page, 'SVG')).toString();
  const expected = await page.evaluate((svg) => {
    const host = document.createElement('div');
    host.innerHTML = svg;
    document.body.append(host);
    const root = host.querySelector('svg')!;
    const nodes = [...root.querySelectorAll<SVGGraphicsElement>('.node')].map((node) => {
      const shape = node.querySelector<SVGGraphicsElement>('.label-container')!;
      const box = shape.getBBox();
      const transform = root.getScreenCTM()!.inverse().multiply(shape.getScreenCTM()!);
      const position = new DOMPoint(box.x, box.y).matrixTransform(transform);
      return { id: node.id.slice(root.id.length + 1).replace(/^flowchart-/, '').replace(/-\d+$/, ''), x: position.x, y: position.y, width: box.width, height: box.height };
    });
    const edges = [...root.querySelectorAll<SVGPathElement>('.edgePaths path.flowchart-link')].map((path) => {
      const transform = root.getScreenCTM()!.inverse().multiply(path.getScreenCTM()!);
      const points = Array.from({ length: 101 }, (_, index) => {
        const p = path.getPointAtLength(path.getTotalLength() * index / 100).matrixTransform(transform);
        return [p.x, p.y];
      });
      return { id: path.getAttribute('data-id')!, points };
    });
    host.remove();
    return { nodes, edges };
  }, preview);
  const scene = JSON.parse((await getDownload(page, 'Excalidraw')).toString());
  const nodes = scene.elements.filter((e: { type: string }) => ['rectangle', 'diamond', 'ellipse'].includes(e.type));
  const arrows = scene.elements.filter((e: { type: string }) => e.type === 'arrow');
  expect(nodes).toHaveLength(17);
  expect(arrows).toHaveLength(28);
  const delegation = arrows.find((edge: { id: string }) => edge.id === 'DG_DA');
  expect(delegation.startBinding.elementId).toBe('DG');
  expect(delegation.endBinding.elementId).toBe('DA');
  expect(delegation.endArrowhead).toBe('arrow');
  for (const expectedNode of expected.nodes) {
    const node = nodes.find((element: { id: string }) => element.id === expectedNode.id);
    expect(node).toBeTruthy();
    for (const key of ['x', 'y', 'width', 'height'] as const) expect(node[key]).toBeCloseTo(expectedNode[key], 3);
  }
  for (const edge of arrows) {
    const path = expected.edges.find((item) => item.id === `L_${edge.startBinding.elementId}_${edge.endBinding.elementId}_0`)!;
    expect(path, `preview path for ${edge.id}`).toBeTruthy();
    const points = edge.points.map(([x, y]: number[]) => [edge.x + x, edge.y + y]);
    for (const [index, endpoint] of [[0, points[0]], [100, points[points.length - 1]]] as const) {
      expect(endpoint[0]).toBeCloseTo(path.points[index][0], 3);
      expect(endpoint[1]).toBeCloseTo(path.points[index][1], 3);
    }
    for (const sample of path.points) {
      let distance = Infinity;
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const t = dx || dy ? Math.max(0, Math.min(1, ((sample[0] - a[0]) * dx + (sample[1] - a[1]) * dy) / (dx * dx + dy * dy))) : 0;
        distance = Math.min(distance, Math.hypot(sample[0] - a[0] - t * dx, sample[1] - a[1] - t * dy));
      }
      expect(distance, `exported ${edge.id} must follow the displayed Mermaid path`).toBeLessThan(1);
    }
  }
  const drawio = (await getDownload(page, 'draw.io')).toString();
  await writeFile('test-results/guardrails.drawio', drawio);
  await writeFile('test-results/guardrails-mermaid.svg', preview);
  expect((drawio.match(/edge="1"/g) ?? [])).toHaveLength(28);
  expect(drawio).toContain('exitPerimeter=0');
  const delegationTarget = await page.evaluate((text) => {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    const cells = [...doc.querySelectorAll('mxCell')];
    const source = cells.find((cell) => cell.getAttribute('value')?.replace(/\s+/g, ' ') === 'Delegation Guardrail')!;
    const target = cells.find((cell) => cell.getAttribute('value')?.replace(/\s+/g, ' ') === 'Domain Agents')!;
    return cells.filter((cell) => cell.getAttribute('source') === source.id && cell.getAttribute('target') === target.id).map((cell) => cell.getAttribute('style'));
  }, drawio);
  expect(delegationTarget).toHaveLength(1);
  expect(delegationTarget[0]).toContain('endArrow=open');
  const paths = await page.evaluate((text) => {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    return [...doc.querySelectorAll('mxCell[edge="1"]')].map((edge) => {
      const geometry = edge.querySelector('mxGeometry')!;
      const point = (p: Element) => [Number(p.getAttribute('x')), Number(p.getAttribute('y'))];
      return [point(geometry.querySelector('[as="sourcePoint"]')!), ...[...geometry.querySelectorAll('Array mxPoint')].map(point), point(geometry.querySelector('[as="targetPoint"]')!)];
    });
  }, drawio);
  expect(paths).toEqual(arrows.map((edge: { x: number; y: number; points: number[][] }) => edge.points.map(([x, y]) => [Math.round((edge.x + x) * 1000) / 1000, Math.round((edge.y + y) * 1000) / 1000])));
  // Exercise Excalidraw's file loader, not only our JSON serializer.
  const imported = await page.evaluate(async (data) => {
    const modulePath = '/node_modules/.vite/deps/@excalidraw_excalidraw.js';
    const { loadFromBlob, exportToSvg } = await import(modulePath);
    const restored = await loadFromBlob(new Blob([JSON.stringify(data)], { type: 'application/json' }), null, null);
    const svg = await exportToSvg({ elements: restored.elements, appState: { exportBackground: true, viewBackgroundColor: '#ffffff' }, files: {} });
    document.body.replaceChildren(svg);
    svg.style.width = '1200px';
    svg.style.height = 'auto';
    return restored.elements.find((element: { id: string }) => element.id === 'DG_DA');
  }, scene);
  expect(imported.startBinding.elementId).toBe('DG');
  expect(imported.endBinding.elementId).toBe('DA');
  expect(imported.points).toEqual(delegation.points);
  await page.screenshot({ path: 'test-results/guardrails-preview-layout.png', fullPage: true });
});
