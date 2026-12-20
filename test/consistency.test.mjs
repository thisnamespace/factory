// These files are read by people and by agents, and a run follows them
// literally. The tests check they agree with each other, so a label renamed
// in one place cannot silently drop out of another.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const factory = read('FACTORY.md');
const readme = read('README.md');
const spec = read('templates/ISSUE_TEMPLATE/spec.yml');
const prTemplate = read('templates/pull_request_template.md');
const labelsScript = read('scripts/labels.sh');
const scout = read('SCOUT.md');
const review = read('REVIEW.md');
const skills = ['factory-run', 'factory-spec', 'factory-scout', 'factory-review'].map((name) => [name, read(`.claude/skills/${name}/SKILL.md`)]);

// Labels the script creates: lines of the form "name|colour|description".
const scriptLabels = [...labelsScript.matchAll(/^\s*"([^"|]+)\|([0-9a-f]{6})\|[^"]+"$/gm)].map((m) => m[1]);
const mentioned = (text) => new Set([...text.matchAll(/`(factory(?::[a-z-]+)?)`/g)].map((m) => m[1]));

test('the script creates eight labels, each once', () => {
  assert.equal(scriptLabels.length, 8);
  assert.equal(new Set(scriptLabels).size, 8);
});

test('every label in the docs and commands is one the script creates', () => {
  for (const label of [...mentioned(factory), ...mentioned(readme), ...mentioned(scout), ...skills.flatMap(([, text]) => [...mentioned(text)])]) {
    assert.ok(scriptLabels.includes(label), `${label} is not created by scripts/labels.sh`);
  }
});

test('FACTORY.md describes every label the script creates', () => {
  const table = mentioned(factory);
  for (const label of scriptLabels) {
    assert.ok(table.has(label), `${label} is missing from FACTORY.md`);
  }
});

test('the spec form asks for the six fields FACTORY.md checks for', () => {
  const ids = [...spec.matchAll(/^\s+id: ([a-z-]+)$/gm)].map((m) => m[1]);
  assert.deepEqual(ids, ['habit', 'outcome', 'checks', 'reads-writes-sends', 'out-of-scope', 'site-page']);
  assert.equal([...spec.matchAll(/required: true/g)].length, 6);
  for (const label of ['Habit', 'Outcome', 'Checks', 'Reads, writes and sends', 'Out of scope', 'Site page']) {
    assert.match(spec, new RegExp(`label: ${label}$`, 'm'));
  }
});

test('the dropdown options are quoted, so YAML cannot read "No" as false', () => {
  const options = spec.slice(spec.indexOf('options:')).split('\n').filter((line) => /^\s+- /.test(line));
  assert.equal(options.length, 3);
  for (const line of options) assert.match(line, /^\s+- ".+"$/);
});

test('the spec form does not apply factory:ready by itself', () => {
  assert.doesNotMatch(spec, /^labels:/m);
});

test('the pull request template has the record FACTORY.md asks for', () => {
  for (const line of ['## Factory record', '- Issue: #', '- Rework round: 0', '- Size and agents:', '- Commands run:', '- Not checked:', '- QA notes:', '- Decisions:']) {
    assert.ok(prTemplate.includes(line), `missing: ${line}`);
    assert.ok(factory.includes(line), `FACTORY.md's record is missing: ${line}`);
  }
});

test('the commands in FACTORY.md use only the REST API for GitHub', () => {
  const commands = [...factory.matchAll(/```sh\n([\s\S]*?)```/g)].map((m) => m[1]).join('\n');
  assert.ok(commands.includes('gh api'), 'no gh api commands found');
  assert.doesNotMatch(commands, /gh (pr|issue) /);
  assert.doesNotMatch(commands, /gh api graphql/);
});

test('FACTORY.md lists the five repositories, and only those', () => {
  const section = factory.slice(factory.indexOf('## Repositories'), factory.indexOf('## Trust'));
  const repos = [...section.matchAll(/`(thisnamespace\/[\w.-]+)`/g)].map((m) => m[1]);
  assert.deepEqual(repos, [
    'thisnamespace/retro-ledger',
    'thisnamespace/retro-ledger-vscode',
    'thisnamespace/thisnamespace.com',
    'thisnamespace/ScrollObserver',
    'thisnamespace/siteloot',
  ]);
});

test('FACTORY.md keeps its limits', () => {
  for (const limit of ['Never merge', 'push to `main`', 'publish a package', 'Two rounds of rework', 'two pull requests labelled `factory`']) {
    assert.ok(factory.includes(limit), `limit missing: ${limit}`);
  }
});

test('a run takes one issue per repository, with more only before the Sunday reset', () => {
  const section = factory.slice(factory.indexOf('### How many issues a run takes'), factory.indexOf('### If the session cannot start a named agent'));
  assert.ok(section.length > 0, 'no How many issues a run takes section');
  assert.ok(section.includes('takes at most one issue from each'));
  assert.ok(section.includes('builds them at the same time'));
  assert.ok(section.includes('its own clone in its own folder'));
  assert.ok(section.includes('two pull requests labelled `factory`'));
  assert.ok(section.includes('start none at or after 04:00'));
  assert.ok(section.includes('allow five open `factory` pull requests'));
  assert.ok(section.includes('start no new issue'));
});

test('the CI minutes rules stay in FACTORY.md and REVIEW.md', () => {
  const section = factory.slice(factory.indexOf('### CI minutes'), factory.indexOf('### Writing and privacy'));
  for (const rule of ['Never push to find out whether CI passes.', 'and only once', '`[skip ci]`', 'unless the spec names it', 'give the CI minutes the run used']) {
    assert.ok(section.includes(rule), `CI minutes rule missing: ${rule}`);
  }
  assert.ok(factory.includes('only the owner changes a budget'), 'step 10 must leave the budget to the owner');
  assert.ok(factory.includes('Give the CI minutes too, as [CI minutes](#ci-minutes) says.'), 'the record must ask for CI minutes');
  assert.ok(review.includes('8. CI minutes.'), 'REVIEW.md must measure CI minutes');
  assert.ok(review.includes("Give each private repository's CI minutes for the week"), 'the summary must report CI minutes');
});

test('commits follow Conventional Commits, with one list of types', () => {
  const section = factory.slice(factory.indexOf('### Commits'), factory.indexOf('### When two rules pull against each other'));
  assert.ok(section.includes('https://www.conventionalcommits.org/en/v1.0.0/'));
  assert.ok(section.includes('type(scope): Subject'));
  const types = [...section.split('\n').find((l) => l.startsWith('- The type is one of')).matchAll(/`([a-z]+)`/g)].map((m) => m[1]);
  assert.deepEqual(types, ['feat', 'fix', 'docs', 'style', 'refactor', 'perf', 'test', 'build', 'ci', 'chore', 'revert']);
  assert.ok(section.includes('`BREAKING CHANGE:`'));
  assert.ok(factory.includes('Each commit subject and the pull request title follow [Commits](#commits).'));
});

test('a commit can say who decided, and a human decision names its source', () => {
  const section = factory.slice(factory.indexOf('#### Who decided'), factory.indexOf('### When two rules pull against each other'));
  assert.ok(section.includes('Human-Decision: '));
  assert.ok(section.includes('Agent-Decision: '));
  assert.ok(section.includes('Never write one for something the owner did not write down.'));
  assert.ok(section.includes('Most commits need neither.'));
  assert.ok(section.includes('%(trailers:key=Human-Decision,key=Agent-Decision)'));
});

test('no em dashes in prose', () => {
  for (const [name, text] of Object.entries({ factory, readme, spec, prTemplate, scout, ...Object.fromEntries(skills) })) {
    assert.ok(!text.includes('—'), `${name} has an em dash`);
  }
});

test('the scout and the commands never add factory:ready', () => {
  assert.ok(scout.includes('Never add `factory:ready`'), 'SCOUT.md must say it never adds factory:ready');
  for (const [name, text] of [['SCOUT.md', scout], ...skills]) {
    assert.doesNotMatch(text, /labels\[\]=factory:ready/, `${name} has a command that adds factory:ready`);
  }
});

test('a build run never takes a draft or proposed spec', () => {
  assert.match(factory, /`factory:proposed` \| Scout \| .*A run never takes it unless the owner has also added `factory:ready`/);
  const run = skills.find(([name]) => name === 'factory-run')[1];
  assert.ok(run.includes('Never take a `factory:draft` or `factory:proposed` issue unless the owner has also added `factory:ready`'));
  assert.ok(factory.includes('and `factory:proposed` if the issue still has it'), 'step 3 must remove factory:proposed');
});

test('each command names its skill and points at the procedure it follows', () => {
  for (const [name, text] of skills) {
    assert.match(text, new RegExp(`^name: ${name}$`, 'm'));
    assert.match(text, /^description: .+/m);
  }
  assert.ok(skills.find(([n]) => n === 'factory-run')[1].includes('FACTORY.md'));
  assert.ok(skills.find(([n]) => n === 'factory-scout')[1].includes('SCOUT.md'));
  assert.ok(skills.find(([n]) => n === 'factory-spec')[1].includes('SCOUT.md'));
});

test('the scout proposes at most three found specs a week', () => {
  assert.ok(scout.includes('at most three new specs in a week'));
  assert.ok(readme.includes('At most three a week'));
});

test('the scout checks its labels exist and has a dry run that writes nothing', () => {
  assert.ok(scout.includes('## Before you start'));
  assert.ok(scout.includes('## Dry run'));
  assert.ok(scout.includes('write nothing'));
  const command = skills.find(([n]) => n === 'factory-scout')[1];
  assert.ok(command.includes('dry-run'));
});

test('the only workflow the scout may start is the Sonar export', () => {
  const dispatches = [...scout.matchAll(/actions\/workflows\/([\w.-]+)\/dispatches/g)].map((m) => m[1]);
  assert.deepEqual(dispatches, ['sonar-export.yml']);
});

test('the house rules cover security, accessibility, backwards compatibility and performance', () => {
  const section = factory.slice(factory.indexOf('## House rules'), factory.indexOf('## Steps'));
  assert.ok(section.length > 0, 'FACTORY.md has no House rules section before Steps');
  for (const heading of ['### Security', '### Accessibility', '### Backwards compatibility', '### Performance', '### Writing and privacy', '### In the record']) {
    assert.ok(section.includes(heading), `missing: ${heading}`);
  }
  assert.ok(section.includes('employer details, team sizes and client names'));
  assert.ok(section.includes('Do not edit an existing test so that it passes'));
});

test('a build run and the scout are both pointed at the house rules', () => {
  assert.match(factory, /^7\. .*\[house rules\]\(#house-rules\)/m);
  assert.ok(factory.includes('cover the four house rules'));
  assert.ok(scout.includes('(FACTORY.md#house-rules)'));
  assert.ok(scout.includes('humanise skill'));
  assert.ok(scout.includes('employer details, team sizes and client names'));
});

const agent = (name) => {
  const text = read(`.claude/agents/${name}.md`);
  const front = text.slice(4, text.indexOf('\n---', 4));
  const field = (key) => front.match(new RegExp(`^${key}: (.+)$`, 'm'))?.[1];
  return { text, name: field('name'), model: field('model'), description: field('description'), denied: (field('disallowedTools') ?? '').split(', ') };
};

test('the manager and the planner run on Fable, and each agent file names itself', () => {
  for (const name of ['factory-manager', 'factory-planner', 'factory-builder', 'factory-qa']) {
    const a = agent(name);
    assert.equal(a.name, name);
    assert.ok(a.description?.length > 20, `${name} has no description`);
  }
  assert.equal(agent('factory-manager').model, 'fable');
  assert.equal(agent('factory-planner').model, 'fable');
  assert.equal(agent('factory-builder').model, 'sonnet');
  assert.equal(agent('factory-qa').model, 'sonnet');
});

test('the planner and QA agents cannot edit files or start agents, and the builder cannot start agents', () => {
  for (const name of ['factory-planner', 'factory-qa']) {
    for (const tool of ['Agent', 'Edit', 'Write']) assert.ok(agent(name).denied.includes(tool), `${name} is not denied ${tool}`);
  }
  assert.ok(agent('factory-builder').denied.includes('Agent'));
  assert.ok(agent('factory-builder').text.includes('Do not push. Do not call GitHub'));
});

test('the size table sends text to Haiku, code to Sonnet and large work to a Fable plan and Opus', () => {
  const section = factory.slice(factory.indexOf('### Size'), factory.indexOf('### Handing over'));
  const row = (size) => section.split('\n').find((line) => line.startsWith(`| ${size} |`)) ?? '';
  assert.match(row('Small'), /\| Manager \| `haiku` \| `sonnet` \|$/);
  assert.match(row('Medium'), /\| Manager \| `sonnet` \| `sonnet` \|$/);
  assert.match(row('Large'), /\| `factory-planner` on `fable` \| `opus` \| `opus` \|$/);
  assert.ok(factory.includes('When two sizes fit, take the larger.'));
});

test('only the manager talks to GitHub, and a failed check cannot loop for ever', () => {
  assert.ok(factory.includes('Only the manager pushes, opens a pull request, changes a label or comments'));
  assert.ok(factory.includes('A change gets at most three builds'));
  assert.ok(factory.includes('Do not give it the builder\'s report'));
  const run = skills.find(([n]) => n === 'factory-run')[1];
  assert.ok(run.includes('start the `factory-manager` agent'));
  assert.ok(scout.includes('Do not write a `Size:` line'));
});

test('parallel work is for large specs only, in two ways, with a way back', () => {
  const section = factory.slice(factory.indexOf('### Working in parallel'), factory.indexOf('### If the session cannot start a named agent'));
  assert.ok(section.length > 0, 'no Working in parallel section');
  assert.ok(section.includes('up to three `factory-qa` agents'));
  assert.ok(section.includes('Only the first runs commands'));
  assert.ok(section.includes('parts that share no file'));
  assert.ok(section.includes('git worktree add'));
  assert.ok(section.includes('stop and give the whole spec to one builder'));
  assert.ok(section.includes('Never split a small or medium spec'));
  assert.ok(section.includes('Never build two issues from the same repository at the same time'));
  assert.ok(agent('factory-planner').text.includes('If you are not sure, say it does not split.'));
});

test('the builder writes commits to the Commits rule and QA reads them', () => {
  assert.ok(agent('factory-builder').text.includes('Each subject follows the Commits rule in `FACTORY.md`'));
  assert.ok(agent('factory-qa').text.includes('git log --no-merges --format=%s main..HEAD'));
  assert.ok(agent('factory-builder').text.includes('list each `Agent-Decision` in your report'));
  assert.ok(agent('factory-qa').text.includes('Check each `Human-Decision` trailer against the place it names.'));
});

test('a run and the scout both start by asking whether the factory is paused', () => {
  const query = 'gh api repos/thisnamespace/factory/issues/14 --jq .state';
  const step1 = factory.slice(factory.indexOf('1. Stop if the factory is paused.'), factory.indexOf('2. Pick the issue.'));
  assert.ok(step1.includes(query));
  assert.ok(step1.includes('A hand run stops too.'));
  assert.ok(step1.includes('If it prints anything but `closed`, or the command fails, end the run'));
  const start = scout.slice(scout.indexOf('## Before you start'), scout.indexOf('## Dry run'));
  assert.ok(start.includes(query));
  assert.ok(start.includes('A dry run stops too.'));
  assert.ok(factory.includes('- Do nothing while the factory is paused.'));
});

test('a run checks its change with the script before it pushes, and may not weaken it', () => {
  const step9 = factory.slice(factory.indexOf('9. Check the change, then push.'), factory.indexOf('10. Wait for CI'));
  assert.ok(step9.includes('scripts/check-change.mjs --base main --spec ../spec.md'));
  assert.ok(step9.indexOf('check-change.mjs') < step9.indexOf('Then push the branch.'));
  assert.ok(step9.includes('If it prints a failure, do not push.'));
  assert.ok(factory.includes('Never push a change that fails `scripts/check-change.mjs`.'));
  assert.ok(agent('factory-manager').text.includes('do not pass `--allow` for a path the spec does not name'));
});

test('the limits FACTORY.md quotes are the ones the script enforces', async () => {
  const { MAX_LINES, MAX_FILES } = await import('../scripts/check-change.mjs');
  assert.ok(factory.includes(`is over ${MAX_LINES} changed lines or ${MAX_FILES} files`));
  assert.ok(readme.includes(`is over ${MAX_LINES} changed lines or ${MAX_FILES} files`));
});

test('a run leaves a claim, and looks for a cut-off run before it picks an issue', () => {
  const step2 = factory.slice(factory.indexOf('2. Pick the issue.'), factory.indexOf('3. Claim it.'));
  assert.ok(step2.indexOf('First look for a run that was cut off.') < step2.indexOf('take the oldest eligible `factory:rework` issue'));
  assert.ok(step2.includes('more than two hours old'));
  assert.ok(step2.includes('Leave it alone and carry on.'));
  const step3 = factory.slice(factory.indexOf('3. Claim it.'), factory.indexOf('4. Check the spec.'));
  assert.ok(step3.includes("-f body='Claimed by a factory run. Session: SESSION'"));
  assert.ok(step2.includes('startswith("Claimed by a factory run.")'));
  // Runs post as the agent, so a claim from either account counts.
  assert.ok(step2.includes('(.user.login == "thisnamespace" or .user.login == "thisnamespace-agent")'));
  const takeover = factory.slice(factory.indexOf('## Taking over a run that was cut off'), factory.indexOf('## Asking a question'));
  assert.ok(takeover.includes('Work that was never checked is not kept.'));
  assert.ok(takeover.includes('hand it to `factory-qa` as in step 7'));
  assert.ok(takeover.includes('as [Trust](#trust) says'));
  assert.ok(takeover.includes('the owner or the agent opened it'), 'takeover must accept the issues Trust accepts');
});

test('when Fable cannot be used, the run switches to Opus at high effort and says so', () => {
  const section = factory.slice(factory.indexOf('### When Fable cannot be used'), factory.indexOf('### If the session cannot start a named agent'));
  assert.ok(section.length > 0, 'no section for when Fable cannot be used');
  assert.ok(section.includes('start `factory-planner` again on `opus` with effort `high`'));
  assert.ok(section.includes('It works on Opus at high effort, and does not start `factory-manager`'));
  assert.ok(section.includes('Say in the record that Fable could not be used'));
  assert.ok(section.includes('the same steps, the same sizes, the same checks'));
  const run = skills.find(([name]) => name === 'factory-run')[1];
  assert.ok(run.includes('then you are the manager, on Opus at high effort'));
  assert.ok(agent('factory-manager').text.includes('start it again on `opus` with effort `high`'));
});

test('the reusable checks workflow runs the factory script, as FACTORY.md says', () => {
  const workflow = readFileSync(new URL('../.github/workflows/checks.yml', import.meta.url), 'utf8');
  assert.ok(workflow.includes('workflow_call:'));
  assert.ok(workflow.includes('check-change.mjs --base "$BASE_SHA" --only commits --subject-case "$SUBJECT_CASE"'));
  assert.ok(workflow.includes('check-change.mjs --base "$BASE_SHA" --spec "$RUNNER_TEMP/spec.md" --allow-named --subject-case "$SUBJECT_CASE"'));
  assert.ok(workflow.includes("SUBJECT_CASE: ${{ inputs.subject-case }}"), 'the subject case reaches the shell through env');
  assert.ok(factory.includes('`--subject-case lower`'), 'FACTORY.md must say when to use --subject-case lower');
  assert.ok(workflow.includes("startsWith(github.head_ref, 'factory/')"));
  assert.ok(workflow.includes('select(startswith("factory:"))'));
  // Text a person typed reaches the shell only through env, never inside a run step.
  for (const line of workflow.split('\n').filter((l) => /github\.event\.(pull_request|issue)\.(body|title)/.test(l))) {
    assert.match(line, /^\s+[A-Z_]+: \$\{\{/, `untrusted text outside env: ${line.trim()}`);
  }
  assert.ok(factory.includes('CI runs the same script on the pull request, in the `Factory change check` job, with `--allow-named`.'));
  assert.ok(factory.includes('the `Clear factory labels` job'));
  for (const line of workflow.split('\n').filter((l) => l.includes('uses: actions/'))) {
    assert.match(line, /@[0-9a-f]{40} # v/, `not pinned to a commit: ${line.trim()}`);
  }
});

test('the weekly review only raises issues, never approves, and runs on the most capable model', () => {
  assert.ok(review.includes('Never add `factory:ready`, open a pull request, push a branch, change code'));
  assert.ok(review.includes('Fable, or Opus at high effort when Fable cannot be used'));
  assert.ok(review.includes('gh api repos/thisnamespace/factory/issues/14 --jq .state'), 'the review must honour the pause switch');
  assert.ok(review.includes('At most two new issues a repository and ten in all'));
  assert.ok(review.includes('Do not raise again anything the owner closed as not planned'));
  assert.ok(review.includes('Every finding names its evidence'));
  assert.ok(review.includes("-f 'labels[]=factory:proposed'"));
  assert.ok(!/factory:ready'\]/.test(review), 'the review must never set factory:ready');
  for (const repo of ['retro-ledger', 'retro-ledger-vscode', 'thisnamespace.com', 'ScrollObserver', 'siteloot']) {
    assert.ok(factory.includes(repo) && review.includes(repo), `${repo} must be in both FACTORY.md and REVIEW.md`);
  }
  const command = skills.find(([n]) => n === 'factory-review')[1];
  assert.ok(command.includes('REVIEW.md') && command.includes('dry-run'));
  assert.ok(command.includes('`opus` at effort `high`'));
});

test('an issue the agent opened counts only once the owner has labelled it', () => {
  const trust = factory.slice(factory.indexOf('## Trust'), factory.indexOf('## Labels'));
  assert.ok(trust.includes('opened by the owner (`thisnamespace`) or by the agent account (`thisnamespace-agent`)'));
  assert.ok(trust.includes('or if the second is not `thisnamespace`'), 'only the owner may approve');
  assert.ok(trust.includes('An issue the agent opened still needs the owner\'s label.'), 'a hand run must not skip the label for the agent\'s issues');
  const checks = read('.github/workflows/checks.yml');
  assert.ok(checks.includes('AGENT: thisnamespace-agent'), 'CI must name the same agent account');
  assert.ok(checks.includes('grep -cx "$OWNER"'), 'CI must check the owner added the label');
});

test('a spec edited after the owner approved it does not count, in FACTORY.md and in CI', () => {
  const trust = factory.slice(factory.indexOf('## Trust'), factory.indexOf('## Labels'));
  assert.ok(trust.includes('it is not approved until the owner adds the label again'));
  assert.ok(trust.includes("a run never edits a spec's text after the owner's label"));
  const checks = read('.github/workflows/checks.yml');
  assert.ok(checks.includes('lastEditedAt editor { login }'), 'CI must read who last edited the issue');
  assert.ok(checks.includes('[ "$editor" != "$OWNER" ]'), 'CI must accept the owner\'s own edits');
  assert.ok(factory.includes("including that nobody but the owner edited it after the owner's label"));
});

test('everything that needs the owner mentions them when it is created', () => {
  const telling = factory.slice(factory.indexOf('### Telling the owner'), factory.indexOf('### Commits'));
  for (const line of ['`@thisnamespace ready for review.`', '`@thisnamespace this needs you.`', '`@thisnamespace proposed for review.`']) {
    assert.ok(telling.includes(line), `missing ${line}`);
  }
  assert.ok(telling.includes('does not notify anyone about a mention added later'));
  assert.ok(factory.includes('its last line mentions the owner, as [Telling the owner](#telling-the-owner) says'));
  assert.ok(read('SCOUT.md').includes('[Telling the owner](FACTORY.md#telling-the-owner)'));
  assert.ok(read('REVIEW.md').includes('[Telling the owner](FACTORY.md#telling-the-owner)'));
});

test('the review splits the repositories, reads code, and ranks code defects above tool audits', () => {
  const review = read('REVIEW.md');
  const groups = review.slice(review.indexOf('## Splitting the work'), review.indexOf('## 1. Read'));
  const table = review.slice(review.indexOf('## Repositories'), review.indexOf('## Splitting the work'));
  for (const repo of ['retro-ledger', 'retro-ledger-vscode', 'ScrollObserver', 'humanise', 'thisnamespace.com', 'factory', 'siteloot']) {
    assert.ok(groups.includes(repo), `${repo} is in no group`);
    assert.ok(table.includes(repo), `${repo} is grouped but not in the table`);
  }
  // Client repositories and one outside thisnamespace sit on a private list, kept out of this
  // public repository. The review must still be told where to find it and given its groups.
  assert.ok(table.includes('claude/review-repos.md'), 'the table must say where the private list is');
  assert.ok(groups.includes("the private list's group B") && groups.includes("the private list's group C"));
  assert.ok(groups.includes('is the only one that writes'));
  const look = review.slice(review.indexOf('## 2. Look'), review.indexOf('## 3. Raise'));
  for (const read of ['Input that reaches output', 'Programs started by name', 'Limits', 'Release and CI workflows', "The repository's own guards", 'Interfaces', 'What ships']) {
    assert.ok(look.includes(read), `step 2 is missing: ${read}`);
  }
  assert.ok(review.includes('reaches only development tools'), 'dev-only audit findings must rank last');
});

test('the change check, FACTORY.md, SCOUT.md and the spec form agree on which part of a spec allows a path', () => {
  assert.ok(factory.includes('names under Reads, writes and sends'));
  assert.ok(factory.includes('names anywhere else'));
  assert.ok(read('SCOUT.md').includes('ignores a file named anywhere else, the Outcome included'));
  assert.ok(spec.includes('Name every file the change modifies here'));
  assert.ok(read('scripts/check-change.mjs').includes("const ASKING = new Set(['reads, writes and sends']);"));
});
