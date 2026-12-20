#!/usr/bin/env node
// Checks a change before a factory run pushes it. The manager runs it in the
// clone of the repository being changed. It reads the commits between the
// base branch and HEAD with git, prints what it found, and exits 1 if any
// check failed. It writes no file and makes no network connection.
//
//   node check-change.mjs --base main --spec spec.md --allow .github/workflows/ci.yml
//
// The limits are fixed here on purpose. A run that cannot meet them stops and
// asks the owner, as FACTORY.md says.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const TYPES = ['feat', 'fix', 'docs', 'style', 'refactor', 'perf', 'test', 'build', 'ci', 'chore', 'revert'];
export const MAX_LINES = 600;
export const MAX_FILES = 30;
const MAX_SUBJECT = 100;
const EM_DASH = '—';

// git is run from a fixed place, not looked up on PATH, so a change cannot
// swap in its own program by that name.
const GIT_PLACES = ['/usr/bin/git', '/usr/local/bin/git', '/opt/homebrew/bin/git'];

export function git(repo, args) {
  const bin = GIT_PLACES.find((place) => existsSync(place));
  if (!bin) throw new Error(`git was not found in ${GIT_PLACES.join(', ')}`);
  return execFileSync(bin, ['-C', repo, ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

const LOCKFILES = new Set(['package-lock.json', 'npm-shrinkwrap.json', 'bun.lock', 'bun.lockb', 'yarn.lock', 'pnpm-lock.yaml']);
const INSTRUCTION_FILES = new Set(['AGENTS.md', 'CLAUDE.md']);
const PACKAGE_FIELDS = [
  'dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies',
  'bundledDependencies', 'bundleDependencies', 'overrides', 'scripts', 'publishConfig',
];

// Each pattern is the fixed start of a real credential format followed by
// its body. A match is reported by file and line, never by its text.
const SECRETS = [
  ['a GitHub token', /gh[pousr]_[A-Za-z0-9]{36}/],
  ['a GitHub fine-grained token', /github_pat_\w{40}/],
  ['an Anthropic key', /sk-ant-[A-Za-z0-9_-]{20}/],
  ['an AWS access key', /AKIA[0-9A-Z]{16}/],
  ['a private key', /-----BEGIN [A-Z ]{0,20}PRIVATE KEY-----/],
  ['an npm token', /npm_[A-Za-z0-9]{36}/],
  ['a Slack token', /xox[baprs]-[A-Za-z0-9-]{10}/],
  ['a SonarQube token', /sq[apu]_[a-f0-9]{40}/],
];

// The subject starts with a capital, as FACTORY.md says, unless the
// repository's own rule asks for lower case, as siteloot's commitlint does.
export const SUBJECT_CASES = ['capital', 'lower'];
const subjectPattern = (subjectCase) =>
  new RegExp(String.raw`^(${TYPES.join('|')})(\([a-z0-9][a-z0-9._/-]*\))?(!)?: ${subjectCase === 'lower' ? '(?![A-Z])' : '(?![a-z])'}\S`);

export function protectedReason(path) {
  const parts = path.split('/');
  const name = parts.at(-1);
  if (parts[0] === '.github') return 'workflows and GitHub settings';
  if (parts[0] === '.husky') return 'commit hooks';
  if (parts.includes('.claude')) return 'agent settings';
  if (INSTRUCTION_FILES.has(name)) return 'instructions to agents';
  if (LOCKFILES.has(name)) return 'a lockfile';
  if (name === '.npmrc') return 'npm settings';
  return null;
}

export function isTest(path) {
  const parts = path.split('/');
  const inTestFolder = parts.slice(0, -1).some((part) => part === 'test' || part === 'tests' || part === '__tests__');
  return inTestFolder || /\.(test|spec)\.[cm]?[jt]sx?$/.test(parts.at(-1));
}

function readFiles(repo, range) {
  const files = new Map();
  const statuses = git(repo, ['diff', '--no-ext-diff', '--no-renames', '--name-status', '-z', range]).split('\0');
  for (let i = 0; i + 1 < statuses.length; i += 2) {
    files.set(statuses[i + 1], { status: statuses[i], added: 0, deleted: 0 });
  }
  for (const row of git(repo, ['diff', '--no-ext-diff', '--no-renames', '--numstat', '-z', range]).split('\0')) {
    const [added, deleted, path] = row.split('\t');
    const file = files.get(path);
    if (file && added !== '-') {
      file.added = Number(added);
      file.deleted = Number(deleted);
    }
  }
  return files;
}

const HUNK = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

// Reads one line that sits between hunks: a file header, a hunk header, or
// something to skip. It changes `at` to match.
function readHeader(text, at) {
  if (text.startsWith('+++ ')) {
    at.path = text === '+++ /dev/null' ? null : text.slice(6);
    return;
  }
  const hunk = HUNK.exec(text);
  if (hunk) {
    at.line = Number(hunk[2]);
    at.left = Number(hunk[1] ?? 1) + Number(hunk[3] ?? 1);
  }
}

// Walks a diff made with -U0 and yields each added line with its file and
// line number. The hunk header says how many lines follow, so a line of
// content that happens to look like a header is not taken for one.
function* addedLines(diff) {
  const at = { path: null, line: 0, left: 0 };
  for (const text of diff.split('\n')) {
    if (at.left === 0) {
      readHeader(text, at);
    } else if (!text.startsWith('\\')) {
      at.left -= 1;
      if (text.startsWith('+')) {
        yield { path: at.path, line: at.line, text: text.slice(1) };
        at.line += 1;
      }
    }
  }
}

// Only this part of a spec lists the files a change may touch. Specs name
// files everywhere else to say they must stay as they are, the Outcome
// included ("`package.json` is unchanged"), so a path named only elsewhere is
// not allowed. Headings inside code blocks are skipped.
const ASKING = new Set(['reads, writes and sends']);

export function askedFor(specText) {
  if (specText === null) return null;
  const kept = [];
  let keep = false;
  let fenced = false;
  for (const line of specText.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const heading = fenced ? null : line.match(/^#{1,6}\s+(.+?)\s*$/);
    if (heading) keep = ASKING.has(heading[1].toLowerCase());
    else if (keep) kept.push(line);
  }
  return kept.join('\n');
}

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Whether the text names this path as a whole. Part of a longer path does not
// count: `package.json` is not named by `packages/cli/package.json`, `bun.lock`
// is not named by `bun.lockb`, and the folder `test/` is not named by
// `test/privacy.test.mjs`. A full stop or comma straight after a path still
// counts, as at the end of a sentence.
export function namesPath(text, path) {
  return new RegExp(`(?<![\\w./@+~-])${escapeRegExp(path)}(?![\\w/@+~-]|\\.[\\w/@+~-])`).test(text);
}

function checkAllowList(allow, specText) {
  const failures = [];
  const asked = askedFor(specText);
  for (const entry of allow) {
    if (specText === null) {
      failures.push({ code: 'allow-without-spec', path: entry, detail: 'an allowed path needs --spec, so it can be checked against the spec' });
    } else if (!namesPath(asked, entry)) {
      failures.push({ code: 'allow-not-in-spec', path: entry, detail: 'the spec does not name this path under Reads, writes and sends' });
    }
  }
  return failures;
}

const isAllowed = (allow, path) => allow.some((entry) => entry === path || (entry.endsWith('/') && path.startsWith(entry)));

function packageFieldsChanged(repo, mergeBase, path, status) {
  const read = (rev) => JSON.parse(git(repo, ['show', `${rev}:${path}`]));
  const before = status === 'A' ? {} : read(mergeBase);
  const after = read('HEAD');
  return PACKAGE_FIELDS.filter((field) => JSON.stringify(before[field] ?? null) !== JSON.stringify(after[field] ?? null));
}

function checkPackageJson(repo, mergeBase, path, status) {
  if (status === 'D') return [{ code: 'package-json', path, detail: 'deleted' }];
  let fields;
  try {
    fields = packageFieldsChanged(repo, mergeBase, path, status);
  } catch {
    return [{ code: 'package-json', path, detail: 'could not be read as JSON before or after the change' }];
  }
  if (fields.length === 0) return [];
  return [{ code: 'package-json', path, detail: `changes ${fields.join(', ')}` }];
}

function checkPaths(repo, mergeBase, files, allow) {
  const failures = [];
  for (const [path, file] of files) {
    if (isAllowed(allow, path)) continue;
    const reason = protectedReason(path);
    if (reason) failures.push({ code: 'protected-path', path, detail: `${reason}; the spec must name the file` });
    if (path.split('/').at(-1) === 'package.json') failures.push(...checkPackageJson(repo, mergeBase, path, file.status));
    if (!isTest(path)) continue;
    if (file.status === 'D') failures.push({ code: 'test-deleted', path, detail: 'a test file was deleted' });
    else if (file.deleted > 0) failures.push({ code: 'test-lines-removed', path, detail: `${file.deleted} lines removed from a test file` });
  }
  return failures;
}

function checkSize(files) {
  const failures = [];
  const counted = [...files].filter(([path]) => !LOCKFILES.has(path.split('/').at(-1)));
  const lines = counted.reduce((sum, [, file]) => sum + file.added + file.deleted, 0);
  if (lines > MAX_LINES) failures.push({ code: 'too-large', path: null, detail: `${lines} lines changed; the limit is ${MAX_LINES}` });
  if (files.size > MAX_FILES) failures.push({ code: 'too-many-files', path: null, detail: `${files.size} files changed; the limit is ${MAX_FILES}` });
  return { failures, lines };
}

function checkAddedLines(repo, range) {
  const failures = [];
  const diff = git(repo, ['diff', '--no-ext-diff', '--no-renames', '--no-textconv', '-U0', range]);
  for (const { path, line, text } of addedLines(diff)) {
    for (const [name, pattern] of SECRETS) {
      if (pattern.test(text)) failures.push({ code: 'secret', path: `${path}:${line}`, detail: `looks like ${name}` });
    }
    if (path?.endsWith('.md') && text.includes(EM_DASH)) {
      failures.push({ code: 'em-dash', path: `${path}:${line}`, detail: 'an em dash in prose' });
    }
  }
  return failures;
}

function checkSubject(hash, subject, body, subjectCase) {
  const failures = [];
  const fail = (code, detail) => failures.push({ code, path: hash.slice(0, 7), detail });
  const match = subjectPattern(subjectCase).exec(subject);
  if (!match) fail('commit-subject', `"${subject}" is not type(scope): ${subjectCase === 'lower' ? 'subject' : 'Subject'}`);
  if (subject.length > MAX_SUBJECT) fail('commit-subject', `the subject is ${subject.length} characters; the limit is ${MAX_SUBJECT}`);
  if (subject.endsWith('.')) fail('commit-subject', 'the subject ends with a full stop');
  if (match?.[3] && !/^BREAKING CHANGE: \S/m.test(body)) fail('commit-breaking', 'a subject with ! needs a BREAKING CHANGE: footer');
  if (body.includes(EM_DASH)) fail('em-dash', 'an em dash in the commit message');
  return failures;
}

function checkDecisions(hash, body, trailers) {
  const failures = [];
  const fail = (code, detail) => failures.push({ code, path: hash.slice(0, 7), detail });
  const written = body.split('\n').filter((line) => line.startsWith('Human-Decision:') || line.startsWith('Agent-Decision:'));
  const parsed = trailers.split('\n').filter((line) => line.trim() !== '');
  if (written.length !== parsed.length) fail('decision-not-a-trailer', 'a decision line is outside the trailer block at the end of the message');
  for (const line of parsed.filter((entry) => entry.startsWith('Human-Decision:'))) {
    const value = line.trim();
    if (!value.endsWith(')') || !value.includes('(')) fail('human-decision-no-source', 'a Human-Decision must end with where the owner said it, in brackets');
  }
  return failures;
}

function checkCommits(repo, base, subjectCase) {
  const format = '%H%x00%s%x00%B%x00%(trailers:key=Human-Decision,key=Agent-Decision,only,unfold)%x1e';
  const commits = git(repo, ['log', '--no-merges', `--format=${format}`, `${base}..HEAD`])
    .split('\x1e').map((entry) => entry.replace(/^\n/, '')).filter((entry) => entry !== '');
  if (commits.length === 0) return { failures: [{ code: 'no-commits', path: null, detail: `no commits between ${base} and HEAD` }], count: 0 };
  const failures = [];
  for (const entry of commits) {
    const [hash, subject, body, trailers] = entry.split('\0');
    failures.push(...checkSubject(hash, subject, body, subjectCase), ...checkDecisions(hash, body, trailers));
  }
  return { failures, count: commits.length };
}

// The protected paths and test files the change touches that the spec names
// under Reads, writes and sends. These are exactly the paths a run may pass
// with --allow.
export function namedPaths(files, specText) {
  if (specText === null) return [];
  const asked = askedFor(specText);
  return [...files.keys()].filter((path) => (protectedReason(path) || isTest(path) || path.split('/').at(-1) === 'package.json') && namesPath(asked, path));
}

export function checkChange({ repo = '.', base = 'main', specText = null, allow = [], allowNamed = false, only = null, subjectCase = 'capital' } = {}) {
  if (!SUBJECT_CASES.includes(subjectCase)) throw new Error(`--subject-case must be ${SUBJECT_CASES.join(' or ')}`);
  const mergeBase = git(repo, ['merge-base', base, 'HEAD']).trim();
  const branch = git(repo, ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
  const range = `${mergeBase}..HEAD`;
  const commits = checkCommits(repo, base, subjectCase);
  if (only === 'commits') return { failures: commits.failures, stats: { commits: commits.count } };
  const files = readFiles(repo, range);
  if (allowNamed && specText === null) throw new Error('--allow-named needs --spec');
  if (allowNamed) allow = [...new Set([...allow, ...namedPaths(files, specText)])];
  const size = checkSize(files);
  const failures = [
    ...(branch === base ? [{ code: 'on-base', path: null, detail: `the change is on ${base} itself, not on a branch` }] : []),
    ...checkAllowList(allow, specText),
    ...checkPaths(repo, mergeBase, files, allow),
    ...size.failures,
    ...checkAddedLines(repo, range),
    ...commits.failures,
  ];
  return { failures, stats: { files: files.size, lines: size.lines, commits: commits.count }, allowed: allow };
}

const USAGE = `usage: check-change.mjs [--repo DIR] [--base BRANCH] [--spec FILE] [--allow PATH]... [--allow-named] [--only commits]
                       [--subject-case capital|lower] [--json]

  --repo DIR     the clone to check (default: the current directory)
  --base BRANCH  the branch the change will merge into (default: main)
  --spec FILE    the spec's text, saved from the issue
  --allow PATH   a protected path or test file the spec names; needs --spec
  --allow-named  allow every protected path and test file in the change
                 that the spec names, as if each were given with --allow
  --only commits check the commit messages and nothing else; no spec needed
  --subject-case capital (default) or lower: how a commit subject starts.
                 Use lower only where the repository's own rule asks for it
  --json         print the result as JSON
`;

function parseArgs(argv) {
  const options = { repo: '.', base: 'main', spec: null, allow: [], allowNamed: false, only: null, subjectCase: 'capital', json: false };
  const takesValue = { '--repo': 'repo', '--base': 'base', '--spec': 'spec', '--subject-case': 'subjectCase' };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') options.json = true;
    else if (arg === '--allow-named') options.allowNamed = true;
    else if (arg === '--only' && argv[i + 1] === 'commits') options.only = argv[++i];
    else if (arg === '--allow' && i + 1 < argv.length) options.allow.push(argv[++i]);
    else if (takesValue[arg] && i + 1 < argv.length) options[takesValue[arg]] = argv[++i];
    else return null;
  }
  return options;
}

export function main(argv, write = (text) => process.stdout.write(text)) {
  const options = parseArgs(argv);
  if (!options) {
    write(USAGE);
    return 2;
  }
  let result;
  try {
    const specText = options.spec === null ? null : readFileSync(options.spec, 'utf8');
    result = checkChange({ repo: options.repo, base: options.base, specText, allow: options.allow, allowNamed: options.allowNamed, only: options.only, subjectCase: options.subjectCase });
  } catch (error) {
    write(`check-change: could not run: ${String(error.message).split('\n')[0]}\n`);
    return 2;
  }
  if (options.json) {
    write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    for (const failure of result.failures) {
      const where = failure.path ? ` ${failure.path}` : '';
      write(`FAIL ${failure.code}${where}: ${failure.detail}\n`);
    }
    const { files, lines, commits } = result.stats;
    if (options.allowNamed && result.allowed) write(`allowed: ${result.allowed.length === 0 ? 'none' : result.allowed.join(', ')}\n`);
    const counts = options.only === 'commits' ? `${commits} commits` : `${files} files, ${lines} lines, ${commits} commits`;
    write(`check-change: ${result.failures.length} failures (${counts})\n`);
  }
  return result.failures.length === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
