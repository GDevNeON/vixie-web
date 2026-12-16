// Optional local Playwright reporter. Use the full mapped scenario suite, not
// just phase-coverage.spec.ts. Receipts are ignored build evidence, not approval.
//
// Sequentially run this reporter in existing safe and review environments with
// the same fresh VIXIE_PHASE_EVIDENCE_PAIR value. Keep Playwright's default fresh
// build and use --reporter=list,./e2e/fixtures/phase-state-report.ts.
// Call auditStateEvidence with the resulting two receipts to check the pair.
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { strict as assert } from 'node:assert';
import ts from 'typescript';
import type { FullConfig, FullResult, Reporter, TestCase, TestResult, TestStep } from '@playwright/test/reporter';
import {
  assertStateContract, missingWitnesses, STATE_CASES,
  type CaseEvidence, type EvidenceMode, type RunEvidence,
} from './phase-states';

const inputs = ['src', 'e2e', 'tools/phase-01', 'public/fonts', 'public/licenses', 'public/favicon.ico',
  'public/favicon.svg', 'public/release-news.json', 'public/vixie-brand-dm.svg', 'public/vixie-brand-lm.svg',
  'astro.config.mjs', 'playwright.config.ts', 'package.json', 'package-lock.json', 'tsconfig.json'];
const phase = '../.planning/phases/01-redesign-the-website-and-product-homepage';
const runbook = phase + '/01-ACCEPTANCE.md';
const contracts = [runbook, phase + '/01-MOTION.md', phase + '/01-UI-SPEC.md'];

function pathKey(path: string) {
  return path.split(sep).join('/');
}

function treeHash(root: string, entries: readonly string[]) {
  const hash = createHash('sha256');
  function visit(entry: string) {
    const path = resolve(root, entry);
    const stat = lstatSync(path);
    if (stat.isDirectory()) {
      for (const child of readdirSync(path).sort()) visit(join(entry, child));
    } else {
      assert.ok(stat.isFile(), 'Unexpected non-file evidence input: ' + entry);
      hash.update(pathKey(entry) + '\0');
      hash.update(createHash('sha256').update(readFileSync(path)).digest());
    }
  }
  for (const entry of [...entries].sort()) visit(entry);
  return hash.digest('hex');
}

function buildMode(): EvidenceMode {
  return process.env.VIXIE_REVIEW === '1' && process.env.VIXIE_PUBLIC !== '1' &&
    process.env.VERCEL !== '1' && !Object.hasOwn(process.env, 'VERCEL_URL') ? 'review' : 'safe';
}

type Source = {
  lines: readonly string[];
  ranges: readonly { begin: number; end: number; anchors: readonly string[] }[];
};

// Expect stack frames may point at the end of a multiline matcher call, not at
// the first source line. Limit candidates to the actual matcher AST range.
function sourceAnchors(file: string, anchors: readonly string[]): Source {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const lines = source.text.split(/\r?\n/).map(s => s.trim());
  const ranges: Source['ranges'][number][] = [];
  function find(node: ts.Node) {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) &&
        /^expect(?:\.[a-zA-Z]+)*\(/.test(node.expression.expression.getText(source))) {
      const begin = source.getLineAndCharacterOfPosition(node.getStart(source)).line;
      const end = source.getLineAndCharacterOfPosition(node.getEnd()).line;
      const start = lines[begin] ?? '';
      const hit = anchors.filter(anchor => start.startsWith(anchor));
      if (hit.length) ranges.push({ begin, end, anchors: hit });
    }
    ts.forEachChild(node, find);
  }
  find(source);
  return { lines, ranges };
}

const proofs = Object.values(STATE_CASES).flatMap(state => state.proofs);
const targets = new Map(proofs.map(proof => [proof.spec,
  [...new Set(proofs.filter(other => other.spec === proof.spec).flatMap(p => p.assertions))],
]));

export default class PhaseStateReporter implements Reporter {
  private root = '';
  private pair = '';
  private capture = false;
  private mode = buildMode();
  private sourceHash = '';
  private startedAt = 0;
  private readonly sources = new Map<string, Source>();
  private readonly tests: CaseEvidence[] = [];

  onBegin(config: FullConfig) {
    // Explicit opt-in avoids writing evidence when merely loading this module.
    this.pair = process.env.VIXIE_PHASE_EVIDENCE_PAIR ?? '';
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{7,79}$/.test(this.pair))
      throw new Error('Set VIXIE_PHASE_EVIDENCE_PAIR to a fresh 8-80 character run-pair key');
    this.root = config.configFile ? resolve(config.configFile, '..') : process.cwd();
    this.startedAt = Date.now();
    assertStateContract(readFileSync(resolve(this.root, runbook), 'utf8'));
    this.sourceHash = treeHash(this.root, [...inputs, ...contracts]);
    this.capture = true;
  }

  onTestEnd(test: TestCase, result: TestResult) {
    if (!this.capture || result.status !== 'passed' || test.expectedStatus !== 'passed' ||
        result.retry !== 0 || result.errors.length !== 0) return;
    const file = resolve(test.location.file);
    const spec = pathKey(relative(this.root, file));
    const anchors = targets.get(spec);
    if (!anchors) return;
    let source = this.sources.get(spec);
    if (!source) {
      source = sourceAnchors(file, anchors);
      this.sources.set(spec, source);
    }
    const declaration = source.lines[test.location.line - 1] ?? '';
    if (!proofs.some(p => p.spec === spec && declaration.startsWith(p.declaration))) return;
    const seen = new Set<string>();
    function collect(step: TestStep) {
      const at = step.location;
      if (step.category === 'expect' && !step.error && at && resolve(at.file) === file) {
        const line = at.line - 1;
        for (const { begin, end, anchors: matched } of source!.ranges) {
          if (begin <= line && line <= end) for (const anchor of matched) seen.add(anchor);
        }
      }
      for (const child of step.steps) collect(child);
    }
    for (const step of result.steps) collect(step);
    this.tests.push({ spec, declaration, project: test.parent.project()?.name ?? '',
      titles: test.titlePath(), title: test.title, assertionAnchors: [...seen].sort() });
  }

  async onEnd(result: FullResult) {
    if (!this.capture) return;
    const dist = join(this.root, 'dist');
    for (const lang of ['en', 'vi']) {
      const html = readFileSync(join(dist, lang, 'index.html'), 'utf8');
      assert.ok(html.includes('data-setup-state="' + (this.mode === 'review' ? 'review' : 'empty') + '"'),
        'Build mode does not match the receipt environment: ' + lang);
    }
    assert.equal(treeHash(this.root, [...inputs, ...contracts]), this.sourceHash,
      'Source changed during the test run; evidence is stale');
    const run: RunEvidence = { version: 1, pair: this.pair, mode: this.mode, sourceHash: this.sourceHash,
      distHash: treeHash(this.root, ['dist']), startedAt: this.startedAt,
      endedAt: Date.now(), completed: result.status === 'passed', tests: this.tests };
    const folder = join(this.root, 'test-results', 'phase-01', 'state-evidence');
    mkdirSync(folder, { recursive: true });
    // Never overwrite a prior receipt. A second run needs a new unique pair key.
    const file = join(folder, this.pair + '.' + this.mode + '.json');
    writeFileSync(file, JSON.stringify(run, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
    const missing = missingWitnesses(run);
    if (missing.length) {
      console.error('[state-evidence] ' + this.mode + ': ' + missing.length + ' required witness/project pairs missing');
      for (const line of missing) console.error('[state-evidence] missing: ' + line);
      return { status: 'failed' as const };
    }
    console.log('[state-evidence] ' + this.mode + ': technical witnesses recorded; consult independent open outcomes');
  }

  printsToStdio() {
    return true;
  }
}
