import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSource, safeFilename } from '../src/flowchart.ts';
import { examples } from '../src/examples.ts';

test('accepts all built-in examples, graph aliases, comments, and flowchart directions', () => {
  for (const { code } of Object.values(examples)) assert.doesNotThrow(() => checkSource(code));
  for (const kind of ['graph', 'flowchart', 'flowchart-elk']) {
    assert.doesNotThrow(() => checkSource(`%% comment\n\n${kind}\n A --> B`));
    for (const direction of ['TD', 'TB', 'BT', 'LR', 'RL']) {
      assert.doesNotThrow(() => checkSource(`%% comment\n\n${kind} ${direction}; A --> B`));
    }
  }
});

test('accepts all Mermaid 12 diagram types, YAML frontmatter, and init directives', () => {
  const validSnippets = [
    'sequenceDiagram\n A->>B: hello',
    'erDiagram\n CUSTOMER ||--o{ ORDER : places',
    'classDiagram\n class User',
    'classDiagram-v2\n class User',
    'stateDiagram\n [*] --> Active',
    'stateDiagram-v2\n [*] --> Active',
    'gantt\n title Plan',
    'pie showData\n "A" : 10',
    'gitGraph\n commit',
    'journey\n title Day',
    'mindmap\n root((A))',
    'timeline\n title History',
    'quadrantChart\n title Q',
    'requirementDiagram\n requirement r {}',
    'C4Context\n System(a, "A")',
    'C4Container\n Container(a, "A")',
    'C4Component\n Component(a, "A")',
    'C4Dynamic\n System(a, "A")',
    'C4Deployment\n System(a, "A")',
    'sankey-beta\n A,B,1',
    'xychart-beta\n bar [1,2]',
    'block-beta\n a["A"]',
    'packet-beta\n 0-15: "Header"',
    'kanban\n Todo\n  t1[Task]',
    'architecture-beta\n service s[API]',
    'radar-beta\n axis A, B',
    'treemap-beta\n "Root"',
    'venn-beta\n set A',
    'treeView-beta\n "Root"',
    'ishikawa-beta\n Effect',
    'eventmodeling\n e1',
    'agentflow-beta\n a1',
    'swimlane-beta\n lane1',
    'usecase-beta\n actor A',
    'wardley-beta\n title Map',
    'cynefin-beta\n title C',
    'railroad-beta\n "a"',
    'railroad-ebnf-beta\n a = "b";',
    'railroad-abnf-beta\n a = "b"',
    'railroad-peg-beta\n a <- "b"',
    'info\n showInfo',
    '---\ntitle: Order Flow\nconfig:\n  theme: forest\n---\nflowchart TD\n A --> B',
    '%%{init: {"theme": "neutral"}}%%\nerDiagram\n A ||--o{ B : has',
  ];
  for (const code of validSnippets) assert.doesNotThrow(() => checkSource(code), code);
});

test('rejects empty, unknown diagram types, and oversized input', () => {
  for (const code of [
    '',
    '  ',
    'unknownDiagram\n A --> B',
    'sequenceDiagramInvalid\n A->>B: hello',
    'erDiagramInvalid\n CUSTOMER ||--o{ ORDER : places',
    'flowchart TD\n' + 'A'.repeat(50_000),
  ]) {
    assert.throws(() => checkSource(code), code);
  }
});

test('rejects external image and interaction features', () => {
  for (const code of [
    'flowchart TD\nclick A callback',
    'classDiagram\nclick User callback',
    'gantt\nclick task1 href "https://example.com"',
    'flowchart TD\nA@{ img: "https://example.com/a.png" }',
    'flowchart TD\nA["<img src=x>"]',
  ]) {
    assert.throws(() => checkSource(code));
  }
  assert.doesNotThrow(() => checkSource('mindmap\n  root\n    click to explore'));
  assert.doesNotThrow(() => checkSource('kanban\n  Todo\n    t1[click item]'));
});

test('creates usable filenames while keeping Chinese characters', () => {
  assert.equal(safeFilename('  流程圖  '), '流程圖');
  assert.equal(safeFilename('a/b:c?.'), 'a-b-c-');
  assert.equal(safeFilename('...'), 'mermaid-diagram');
  assert.equal(safeFilename(' '), 'mermaid-diagram');
  assert.equal(safeFilename('x'.repeat(200)).length, 100);
});
