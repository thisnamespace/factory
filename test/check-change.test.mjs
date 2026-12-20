// Each test builds a small git repository in a temporary folder, makes a
// change on a branch, and runs the check on it. Nothing here touches the
// network, and the folders are removed afterwards.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { checkChange, git, main, isTest, protectedReason, askedFor, namesPath, TYPES, MAX_LINES, MAX_FILES } from '../scripts/check-change.mjs';

// A spec whose Reads, writes and sends holds the text, as the issue template writes it.
const writes = (text) => `### Reads, writes and sends\n\n${text}\n`;

const made = [];
after(() => made.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const commit = (repo, message) => {
  git(repo, ['add', '-A']);
  git(repo, ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', message]);
};

const write = (repo, files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  }
};

// A repository with a first commit on main, then one commit on a branch.
// `files` maps a path to its new text, or to null to delete it.
function change(files, { message = 'feat(core): Add a thing', base = {} } = {}) {
  const repo = mkdtempSync(join(tmpdir(), 'check-change-'));
  made.push(repo);
  git(repo, ['init', '-q', '-b', 'main']);
  write(repo, {
    'src/index.js': 'export const one = 1;\n',
    'test/index.test.js': "import { one } from '../src/index.js';\n// first\n// second\n",
    'package.json': '{ "name": "x", "version": "1.0.0", "scripts": { "test": "node --test" } }\n',
    ...base,
  });
  commit(repo, 'chore: Start');
  git(repo, ['switch', '-q', '-c', 'factory/1-thing']);
  for (const [path, text] of Object.entries(files)) {
    if (text === null) rmSync(join(repo, path));
    else write(repo, { [path]: text });
  }
  commit(repo, message);
  return repo;
}

const codes = (result) => result.failures.map((failure) => failure.code);
const check = (files, options = {}, checkOptions = {}) => checkChange({ repo: change(files, options), ...checkOptions });

test('a small change with a new test and a conventional commit passes', () => {
  const result = check({ 'src/two.js': 'export const two = 2;\n', 'test/two.test.js': '// new test\n' });
  assert.deepEqual(result.failures, []);
  assert.deepEqual(result.stats, { files: 2, lines: 2, commits: 1 });
});

test('a protected path fails unless the spec names it', () => {
  const files = { '.github/workflows/ci.yml': 'name: CI\n' };
  assert.deepEqual(codes(check(files)), ['protected-path']);
  const allow = ['.github/workflows/ci.yml'];
  assert.deepEqual(codes(check(files, {}, { allow })), ['allow-without-spec']);
  assert.deepEqual(codes(check(files, {}, { allow, specText: writes('Change the README.') })), ['allow-not-in-spec']);
  assert.deepEqual(codes(check(files, {}, { allow, specText: writes('Add `.github/workflows/ci.yml`.') })), []);
});

test('an allowed folder covers the files under it, and only those', () => {
  const files = { '.github/workflows/ci.yml': 'name: CI\n', '.claude/settings.json': '{}\n' };
  const result = check(files, {}, { allow: ['.github/'], specText: writes('Anything under .github/ may change.') });
  assert.deepEqual(result.failures.map((failure) => failure.path), ['.claude/settings.json']);
});

test('instruction files, lockfiles, hooks and npm settings are protected', () => {
  for (const path of ['AGENTS.md', 'docs/CLAUDE.md', 'package-lock.json', 'bun.lock', '.husky/commit-msg', '.npmrc', 'pkg/.claude/agents/a.md']) {
    assert.ok(protectedReason(path), `${path} should be protected`);
    assert.deepEqual(codes(check({ [path]: 'changed\n' })), ['protected-path'], path);
  }
  for (const path of ['src/index.js', 'README.md', 'docs/github.md']) {
    assert.equal(protectedReason(path), null, `${path} should not be protected`);
  }
});

test('package.json may change its version but not its dependencies or scripts', () => {
  const pkg = (extra) => `${JSON.stringify({ name: 'x', version: '1.0.1', scripts: { test: 'node --test' }, ...extra })}\n`;
  assert.deepEqual(codes(check({ 'package.json': pkg({}) })), []);
  const added = check({ 'package.json': pkg({ dependencies: { left: '1.0.0' } }) });
  assert.deepEqual(codes(added), ['package-json']);
  assert.match(added.failures[0].detail, /changes dependencies$/);
  assert.deepEqual(codes(check({ 'package.json': pkg({ scripts: { test: 'true' } }) })), ['package-json']);
  assert.deepEqual(codes(check({ 'package.json': 'not json\n' })), ['package-json']);
  assert.deepEqual(codes(check({ 'package.json': null })), ['package-json']);
  assert.deepEqual(codes(check({ 'tools/package.json': pkg({ devDependencies: { a: '1' } }) })), ['package-json']);
  const named = { allow: ['package.json'], specText: writes('Add left to package.json.') };
  assert.deepEqual(codes(check({ 'package.json': pkg({ dependencies: { left: '1.0.0' } }) }, {}, named)), []);
});

test('a test file may gain lines but not lose them or be deleted', () => {
  assert.equal(isTest('test/a.js'), true);
  assert.equal(isTest('src/a.spec.ts'), true);
  assert.equal(isTest('src/__tests__/a.js'), true);
  assert.equal(isTest('src/latest.js'), false);
  const original = "import { one } from '../src/index.js';\n// first\n// second\n";
  assert.deepEqual(codes(check({ 'test/index.test.js': `${original}// third\n` })), []);
  const removed = check({ 'test/index.test.js': "import { one } from '../src/index.js';\n" });
  assert.deepEqual(codes(removed), ['test-lines-removed']);
  assert.match(removed.failures[0].detail, /^2 lines removed/);
  assert.deepEqual(codes(check({ 'test/index.test.js': null })), ['test-deleted']);
  const named = { allow: ['test/index.test.js'], specText: writes('Rewrite test/index.test.js for the new format.') };
  assert.deepEqual(codes(check({ 'test/index.test.js': null }, {}, named)), []);
});

test('an added line that looks like a credential fails, and its text is not printed', () => {
  // Built here so that no credential-shaped string sits in this file.
  const token = `gh${'p'}_${'a1B2'.repeat(9)}`;
  const key = ['-----BEGIN', 'RSA', 'PRIVATE', 'KEY-----'].join(' ');
  const repo = change({ 'src/config.js': `// a comment\nconst t = '${token}';\n`, 'deploy/id': `${key}\n` });
  const result = checkChange({ repo });
  assert.deepEqual(result.failures.map((failure) => [failure.code, failure.path]), [
    ['secret', 'deploy/id:1'],
    ['secret', 'src/config.js:2'],
  ]);
  const lines = [];
  assert.equal(main(['--repo', repo], (text) => lines.push(text)), 1);
  assert.ok(!lines.join('').includes(token));
});

test('a credential already on the base branch is not reported again', () => {
  const token = `AKIA${'Q7'.repeat(8)}`;
  const result = check({ 'src/two.js': 'export const two = 2;\n' }, { base: { 'src/old.js': `const k = '${token}';\n` } });
  assert.deepEqual(result.failures, []);
});

test('a change over the size limits fails', () => {
  const big = `${Array.from({ length: MAX_LINES + 1 }, (_, i) => `export const v${i} = ${i};`).join('\n')}\n`;
  assert.deepEqual(codes(check({ 'src/big.js': big })), ['too-large']);
  const many = Object.fromEntries(Array.from({ length: MAX_FILES + 1 }, (_, i) => [`src/f${i}.js`, '// one\n']));
  assert.deepEqual(codes(check(many)), ['too-many-files']);
});

test('an em dash in added prose fails, and one in code does not', () => {
  const dash = String.fromCodePoint(0x2014);
  assert.deepEqual(codes(check({ 'README.md': `One ${dash} two.\n` })), ['em-dash']);
  assert.deepEqual(codes(check({ 'src/two.js': `// One ${dash} two.\n` })), []);
});

test('commit subjects follow the format in FACTORY.md', () => {
  const subject = (message) => codes(check({ 'src/two.js': '// two\n' }, { message }));
  assert.deepEqual(subject('fix: Handle an empty ledger'), []);
  assert.deepEqual(subject('docs(readme): 3 new examples'), []);
  assert.deepEqual(subject('Add a thing'), ['commit-subject']);
  assert.deepEqual(subject('feature(core): Add a thing'), ['commit-subject']);
  assert.deepEqual(subject('feat(Core): Add a thing'), ['commit-subject']);
  assert.deepEqual(subject('feat(core): add a thing'), ['commit-subject']);
  assert.deepEqual(subject('feat(core): Add a thing.'), ['commit-subject']);
  assert.deepEqual(subject(`feat(core): ${'A'.repeat(100)}`), ['commit-subject']);
  assert.deepEqual(subject(`feat(core): Add a thing\n\nOne ${String.fromCodePoint(0x2014)} two.`), ['em-dash']);
});

test('--only commits with --allow-named checks the commits and does not crash', () => {
  const repo = change({ 'src/two.js': '// two\n' }, { message: 'feat(server): Add invites' });
  const lines = [];
  assert.equal(main(['--repo', repo, '--only', 'commits', '--allow-named'], (text) => lines.push(text)), 0);
  assert.doesNotMatch(lines.join(''), /allowed:/);
  assert.match(lines.join(''), /check-change: 0 failures \(1 commits\)/);
});

test('--subject-case lower asks for a lower-case subject, for repositories whose own rule does', () => {
  const lower = (message) => codes(check({ 'src/two.js': '// two\n' }, { message }, { subjectCase: 'lower' }));
  assert.deepEqual(lower('feat(server): add invites'), []);
  assert.deepEqual(lower('fix: 3 fewer queries'), []);
  assert.deepEqual(lower('feat(server): Add invites'), ['commit-subject']);
  assert.deepEqual(lower('feat(server): add invites.'), ['commit-subject']);
  assert.throws(() => check({ 'src/two.js': '// two\n' }, {}, { subjectCase: 'title' }), /--subject-case must be capital or lower/);
  const repo = change({ 'src/two.js': '// two\n' }, { message: 'feat(server): add invites' });
  assert.equal(main(['--repo', repo, '--only', 'commits', '--subject-case', 'lower'], () => {}), 0);
  assert.equal(main(['--repo', repo, '--only', 'commits'], () => {}), 1);
  const lines = [];
  assert.equal(main(['--repo', repo, '--only', 'commits', '--subject-case', 'upper'], (text) => lines.push(text)), 2);
  assert.match(lines.join(''), /could not run: --subject-case must be capital or lower/);
});

test('the types are the ones FACTORY.md lists', () => {
  const factory = readFileSync(new URL('../FACTORY.md', import.meta.url), 'utf8');
  const line = factory.split('\n').find((text) => text.startsWith('- The type is one of'));
  assert.deepEqual([...line.matchAll(/`([a-z]+)`/g)].map((m) => m[1]), TYPES);
});

test('a breaking change needs its footer', () => {
  const subject = (message) => codes(check({ 'src/two.js': '// two\n' }, { message }));
  assert.deepEqual(subject('feat(core)!: Drop the old format'), ['commit-breaking']);
  assert.deepEqual(subject('feat(core)!: Drop the old format\n\nBREAKING CHANGE: version 1 ledgers are no longer read'), []);
});

test('a human decision names its source, and decisions sit in the trailer block', () => {
  const body = (trailers) => `feat(core): Add a thing\n\nWhy.\n\n${trailers}`;
  const subject = (message) => codes(check({ 'src/two.js': '// two\n' }, { message }));
  assert.deepEqual(subject(body('Human-Decision: Keep Node 18 (spec, Out of scope)\nAgent-Decision: Parsed the date by hand; the spec did not say')), []);
  assert.deepEqual(subject(body('Human-Decision: Keep Node 18')), ['human-decision-no-source']);
  assert.deepEqual(subject('feat(core): Add a thing\n\nAgent-Decision: Parsed the date by hand\n\nMore text after it, so it is not a trailer.'), ['decision-not-a-trailer']);
});

test('a change on the base branch, or with no commits, fails', () => {
  const repo = change({ 'src/two.js': '// two\n' });
  git(repo, ['switch', '-q', 'main']);
  assert.deepEqual(codes(checkChange({ repo })), ['on-base', 'no-commits']);
});

test('the command prints each failure and exits 0, 1 or 2', () => {
  const run = (args) => {
    const lines = [];
    return [main(args, (text) => lines.push(text)), lines.join('')];
  };
  const good = change({ 'src/two.js': '// two\n' });
  assert.deepEqual(run(['--repo', good]), [0, 'check-change: 0 failures (1 files, 1 lines, 1 commits)\n']);

  const bad = change({ 'AGENTS.md': 'new rules\n' }, { message: 'update' });
  const [code, text] = run(['--repo', bad, '--base', 'main']);
  assert.equal(code, 1);
  assert.match(text, /^FAIL protected-path AGENTS\.md: instructions to agents; the spec must name the file$/m);
  assert.match(text, /^FAIL commit-subject [0-9a-f]{7}: "update" is not type\(scope\): Subject$/m);
  assert.match(text, /^check-change: 2 failures/m);

  const [jsonCode, json] = run(['--repo', bad, '--json']);
  assert.equal(jsonCode, 1);
  assert.equal(JSON.parse(json).failures.length, 2);

  const specFile = join(bad, 'spec.md');
  writeFileSync(specFile, writes('Rewrite AGENTS.md.'));
  assert.match(run(['--repo', bad, '--spec', specFile, '--allow', 'AGENTS.md'])[1], /^check-change: 1 failures/m);

  assert.equal(run(['--nonsense'])[0], 2);
  assert.equal(run(['--allow'])[0], 2);
  assert.match(run(['--repo', good, '--base', 'no-such-branch'])[1], /^check-change: could not run: /);
  assert.equal(run(['--repo', good, '--spec', join(good, 'missing.md')])[0], 2);
});

test('--allow-named allows the protected paths and tests the spec names, and only those', () => {
  const files = { '.github/workflows/ci.yml': 'name: CI\n', 'test/index.test.js': null, 'AGENTS.md': 'new\n' };
  const specText = writes('Change `.github/workflows/ci.yml` and remove test/index.test.js.');
  const result = check(files, {}, { specText, allowNamed: true });
  assert.deepEqual(result.allowed.sort(), ['.github/workflows/ci.yml', 'test/index.test.js']);
  assert.deepEqual(result.failures.map((f) => [f.code, f.path]), [['protected-path', 'AGENTS.md']]);
  assert.throws(() => check(files, {}, { allowNamed: true }), /--allow-named needs --spec/);
});

test('--only commits checks the messages and ignores everything else', () => {
  const repo = change({ 'AGENTS.md': 'new\n', '.github/workflows/ci.yml': 'x\n' }, { message: 'update things' });
  const result = checkChange({ repo, only: 'commits' });
  assert.deepEqual(result.failures.map((f) => f.code), ['commit-subject']);
  assert.deepEqual(result.stats, { commits: 1 });
  const lines = [];
  assert.equal(main(['--repo', repo, '--only', 'commits'], (text) => lines.push(text)), 1);
  assert.match(lines.join(''), /check-change: 1 failures \(1 commits\)\n$/);
  const good = change({ 'AGENTS.md': 'new\n' });
  assert.equal(main(['--repo', good, '--only', 'commits'], () => {}), 0);
  assert.equal(main(['--repo', good, '--only', 'everything'], () => {}), 2);
});

test('the command prints what --allow-named allowed', () => {
  const repo = change({ 'tests/a.spec.ts': null }, { base: { 'tests/a.spec.ts': '// a\n' } });
  const specFile = join(repo, '..', `spec-${made.length}.md`);
  writeFileSync(specFile, writes('Delete tests/a.spec.ts.'));
  made.push(specFile);
  const lines = [];
  assert.equal(main(['--repo', repo, '--spec', specFile, '--allow-named'], (text) => lines.push(text)), 0);
  assert.match(lines.join(''), /^allowed: tests\/a\.spec\.ts$/m);
});

test('a path named only under Out of scope, Checks or the draft is not allowed', () => {
  const files = { 'AGENTS.md': 'new\n', 'test/privacy.test.mjs': 'a\n', 'bun.lock': 'x\n' };
  const base = { 'test/privacy.test.mjs': 'a\nb\nc\nd\n' };
  const specText = [
    '### Found by the weekly review', '', 'Read AGENTS.md line 3.', '',
    '### Outcome', '', 'The README says what the flag does.', '',
    '### Checks', '', '```sh', '# test/privacy.test.mjs must pass unchanged', 'git diff main -- test/privacy.test.mjs', '```', '',
    '### Reads, writes and sends', '', 'Changes `bun.lock` only.', '',
    '### Out of scope', '', 'Leave AGENTS.md alone. test/privacy.test.mjs must pass unchanged.', '',
  ].join('\n');
  const result = check(files, { base }, { specText, allowNamed: true });
  assert.deepEqual(result.allowed, ['bun.lock']);
  assert.deepEqual(result.failures.map((f) => [f.code, f.path]).sort(), [['protected-path', 'AGENTS.md'], ['test-lines-removed', 'test/privacy.test.mjs']]);
  assert.deepEqual(codes(check(files, { base }, { specText, allow: ['AGENTS.md'] })).filter((c) => c.startsWith('allow')), ['allow-not-in-spec']);
});

test('askedFor keeps only Reads, writes and sends, and skips headings in code blocks', () => {
  const spec = '### Reads, writes and sends\n\n```sh\n# a comment\nrun a.txt\n```\nafter\n### Out of scope\n\nb.txt\n### Outcome\nd.txt\n### Reads, writes and sends\nc.txt\n';
  const asked = askedFor(spec);
  assert.ok(asked.includes('a.txt') && asked.includes('after') && asked.includes('c.txt'));
  assert.ok(!asked.includes('b.txt'));
  assert.ok(!asked.includes('d.txt'), 'the Outcome does not allow a path');
  assert.equal(askedFor('No headings at all, so nothing is asked for: AGENTS.md'), '');
  assert.equal(askedFor(null), null);
});

test('a file the Outcome says stays unchanged is not allowed to change', () => {
  // thisnamespace.com#26's Outcome said "`package.json` is unchanged", and --allow-named let a run change it.
  const files = { 'package.json': '{ "name": "x", "version": "1.0.0", "scripts": { "test": "node --test", "postinstall": "x" } }\n', 'bun.lock': 'x\n' };
  const specText = [
    '### Outcome', '', '`package.json` is unchanged, and no lockfile changes.', '',
    '### Reads, writes and sends', '', 'Changes `src/index.js` only.', '',
  ].join('\n');
  const result = check(files, {}, { specText, allowNamed: true });
  assert.deepEqual(result.allowed, []);
  assert.deepEqual(result.failures.map((f) => [f.code, f.path]).sort(), [['package-json', 'package.json'], ['protected-path', 'bun.lock']]);
});

test('a path counts as named only as a whole path', () => {
  const text = 'Changes `packages/cli/package.json`, bun.lockb and src/test/a.test.mjs, and .github/workflows/ci.yml.';
  assert.equal(namesPath(text, 'package.json'), false);
  assert.equal(namesPath(text, 'bun.lock'), false);
  assert.equal(namesPath(text, 'test/a.test.mjs'), false);
  assert.equal(namesPath(text, 'packages/cli/package.json'), true);
  assert.equal(namesPath(text, '.github/workflows/ci.yml'), true, 'a full stop after a path still names it');
  assert.equal(namesPath('Changes "AGENTS.md" (the top one).', 'AGENTS.md'), true);

  const files = { 'package.json': '{ "name": "x", "version": "2.0.0", "scripts": {} }\n', 'bun.lock': 'x\n' };
  const result = check(files, {}, { specText: writes(text), allowNamed: true });
  assert.deepEqual(result.allowed, []);
});

test('an allowed folder must be named as a folder, not through a file inside it', () => {
  const files = { 'test/index.test.js': null, 'test/privacy.test.mjs': null };
  const base = { 'test/privacy.test.mjs': 'a\n' };
  const specText = writes('Changes `test/privacy.test.mjs` only.');
  assert.deepEqual(codes(check(files, { base }, { specText, allow: ['test/'] })).filter((c) => c.startsWith('allow')), ['allow-not-in-spec']);
  assert.deepEqual(codes(check(files, { base }, { specText: writes('Anything under `test/` may change.'), allow: ['test/'] })), []);
});
