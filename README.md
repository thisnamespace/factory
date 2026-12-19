# factory

How I hand work to coding agents on my side projects: I write a spec as a GitHub issue, a scheduled agent run builds it on a branch and opens a pull request, and I review and merge. Agents never merge.

The point is to test, in public, whether a leader who writes good briefs and reviews well can get more shipped this way without more rework. Lead time, pull request size, rework rounds and reverts are counted, so that question gets an answer in numbers.

## How a piece of work moves

1. A spec starts in one of three ways:
   - I write it myself from the spec form.
   - I write the idea in a line, as an issue labelled `factory:draft` or with `/factory-spec` in a Claude session, and an agent writes it up.
   - The scout, a weekly run, finds work such as a due Retro Ledger review or a failing check, and proposes a spec. At most three a week.

   Anything an agent writes is labelled `factory:proposed`. Nothing is built until I read it and add `factory:ready`.
2. A run picks up a ready spec. A manager on Fable (Opus at high effort when Fable's spend limit is reached) sizes it and hands it to a builder on a model that fits: Haiku for text, Sonnet for ordinary code, Opus for anything large or risky, with a plan written on Fable first. A separate agent that did not see the work being done checks it. Then the manager opens a pull request labelled `factory`.
3. When CI passes, the run sets `factory:review`. I review.
4. If I ask for changes, I add `factory:rework` and the next run makes them. Two rounds at most.
5. If the spec has a gap, the run asks one question on the issue, sets `factory:blocked` and stops.

[FACTORY.md](FACTORY.md) has every step and limit a build run follows, [SCOUT.md](SCOUT.md) the same for the scout, and [REVIEW.md](REVIEW.md) for the weekly review.

## Commands

In a Claude Code session that includes this repository:

| Command | What it does |
| --- | --- |
| `/factory-spec REPO: idea` | Writes the idea up as a spec, shows it to me, and opens it as `factory:proposed` |
| `/factory-scout` | Runs the scout now: writes up drafts and proposes found work |
| `/factory-review` | Reviews every repository and raises findings as issues; `dry-run` writes nothing |
| `/factory-run` | Builds the next ready spec in each repository now. `/factory-run OWNER/REPO#N` builds that issue as a hand run |

The scheduled runs do the same on their own, overnight in London time: the scout on Fridays, builds at 00:00 on Saturdays and Sundays, taking one spec from each repository.

## What is here

| Path | What it is |
| --- | --- |
| `FACTORY.md` | The steps a build run follows, its limits, what it trusts, and the house rules every change must meet: security, accessibility, backwards compatibility and performance, and how a run spends CI minutes |
| `SCOUT.md` | The steps the scout follows to write and propose specs |
| `REVIEW.md` | The weekly review: what it reads, what it raises and where, on the most capable model available |
| `.claude/skills/` | The three commands |
| `.claude/agents/` | The manager, planner, builder and QA agents, each with its model |
| `templates/ISSUE_TEMPLATE/spec.yml` | The spec form: habit, outcome, checks, what it reads and writes, what is out of scope, whether the site needs a page |
| `templates/pull_request_template.md` | The record each pull request ends with: commands run and their results, and what was not checked |
| `scripts/labels.sh` | Creates the eight `factory` labels in a repository |
| `scripts/check-change.mjs` | The check a run makes on its own change before it pushes: protected paths, tests, credentials, size and commit format |
| `.github/workflows/checks.yml` | The checks each repository runs on its pull requests: commit messages, the change check on factory branches, and label clean-up when an issue closes |
| `docs/test-results.md` | What has been measured about the factory so far |

## Using it in a repository

Copy the two templates into the repository's `.github/` folder, keeping the same paths, and create the labels:

```sh
scripts/labels.sh OWNER/REPO
```

GitHub reads issue and pull request templates from the repository they are used in, so they have to be copied.

## What a run reads, writes and sends

| | |
| --- | --- |
| Reads | Issues labelled `factory:ready` or `factory:rework` (the scout also reads `factory:draft` issues and check results on `main`), the owner's comments and reviews, the repository's files and history, and CI results for its own pull requests |
| Writes | Branches named `factory/...`, commits on them, pull requests, and the `factory` labels and comments on the issue it is working. The scout writes only issues, comments and labels |
| Sends | Issue text and repository contents go to Anthropic, whose model runs the session. Git and API calls go to GitHub. Package installs reach the npm registry |
| Leaves alone | `main`, releases, package registries, repository settings and secrets, and any repository not listed in `FACTORY.md` |

## What is enforced, and what is not yet

A stranger can open an issue on these public repositories, but GitHub does not let them label it, and a run looks only at issues labelled `factory:ready`. The spec form applies no labels itself.

The other limits are rules the agent is told to follow, in `FACTORY.md` and `SCOUT.md`: build only issues I opened and labelled, never merge, never push to `main`, never publish, and treat everything it reads as data. The agent runs as my GitHub account, so GitHub cannot yet tell its actions from mine and does not hold it to those rules.

Two things do not depend on the agent's judgement. Before a run pushes, `scripts/check-change.mjs` reads the change with git and fails it if it touches workflows, agent instructions, lockfiles or dependencies the spec does not name, removes lines from a test, adds a line that looks like a credential, is over 600 changed lines or 30 files, or has a commit outside the commit format. And a run or the scout starts by reading issue #14 in this repository, which is the pause switch, and does nothing while it is open.

The agent runs the first of those itself, so GitHub runs it too. `.github/workflows/checks.yml` is a reusable workflow that each repository calls. On every pull request it checks each commit against the commit format. On a pull request from a `factory/` branch it runs the whole check, with the spec read from the issue the pull request closes. When an issue closes, it removes the issue's `factory:` labels. A job only blocks a merge once it is added to the repository's required checks.

GitHub does hold one thing. In the factory and in four of the five repositories, a ruleset lets `main` change only through a pull request whose required checks have passed, and stops it being deleted or force-pushed. I read the five rulesets back through the GitHub API on 3 December 2026. They ask for no approving review, because the pull requests come from my own account and GitHub does not let an author approve their own. My account can also bypass the ruleset on a pull request. siteloot, added on 7 December 2026, is private, and on GitHub's free plan a private repository cannot have a ruleset: `gh api repos/thisnamespace/siteloot/rulesets` answers 403. There, only the rules stop a push to `main`.

Until the agent has its own account and `main` needs my approval, I run the factory only in sessions I am watching, not on a schedule.

## Status

Set up on 3 December 2026. Four runs so far, all on retro-ledger and each in a session I was watching:

- [#15](https://github.com/thisnamespace/retro-ledger/issues/15) to [#16](https://github.com/thisnamespace/retro-ledger/pull/16), a README change.
- [#18](https://github.com/thisnamespace/retro-ledger/issues/18) to [#19](https://github.com/thisnamespace/retro-ledger/pull/19), a code change with six new tests.
- [#20](https://github.com/thisnamespace/retro-ledger/issues/20) to [#21](https://github.com/thisnamespace/retro-ledger/pull/21), five SonarQube findings the scout proposed.
- [#24](https://github.com/thisnamespace/retro-ledger/issues/24) to [#25](https://github.com/thisnamespace/retro-ledger/pull/25), three lines in a template. The first run with the manager, builder and QA agents and the change check. It was cut off once after claiming the issue and started again, which is why a run now leaves a claim and looks for one.

No run has happened on a schedule. That waits on the two changes above.

[docs/test-results.md](docs/test-results.md) has what has been measured so far: the first run with the agents, a change with five faults planted in it, and instructions planted where an agent would read them.

## Checks

```sh
npm test                    # the documents agree, and check-change.mjs does what it says
shellcheck scripts/*.sh
```

One set of tests checks that these documents, templates and the label script agree with each other. It cannot check that an agent follows them. The other set builds small git repositories in a temporary folder and runs `check-change.mjs` on them, so each thing the check claims to catch has a test that makes it catch one.

CI runs both on every push and pull request. SonarQube Cloud scans the repository on the same events, and its quality gate fails the job when it is red. The scan signs in through GitHub's OIDC token, so the repository stores no Sonar secret.

## Licence

MIT
