# factory

How I hand work to coding agents on my side projects: I write a spec as a GitHub issue, a scheduled agent run builds it on a branch and opens a pull request, and I review and merge. Agents never merge.

The point is to test, in public, whether a leader who writes good briefs and reviews well can get more shipped this way without more rework. Lead time, pull request size, rework rounds and reverts are counted, so that question gets an answer in numbers.

## How a piece of work moves

1. A spec starts in one of three ways:
   - I write it myself from the spec form.
   - I write the idea in a line, as an issue labelled `factory:draft` or with `/factory-spec` in a Claude session, and an agent writes it up.
   - The scout, a weekly run, finds work such as a due Retro Ledger review or a failing check, and proposes a spec. At most three a week.

   Anything an agent writes is labelled `factory:proposed`. Nothing is built until I read it and add `factory:ready`.
2. A run picks up a ready spec, builds it on a branch with tests, and opens a pull request labelled `factory`.
3. When CI passes, the run sets `factory:review`. I review.
4. If I ask for changes, I add `factory:rework` and the next run makes them. Two rounds at most.
5. If the spec has a gap, the run asks one question on the issue, sets `factory:blocked` and stops.

[FACTORY.md](FACTORY.md) has every step and limit a build run follows, and [SCOUT.md](SCOUT.md) the same for the scout.

## Commands

In a Claude Code session that includes this repository:

| Command | What it does |
| --- | --- |
| `/factory-spec REPO: idea` | Writes the idea up as a spec, shows it to me, and opens it as `factory:proposed` |
| `/factory-scout` | Runs the scout now: writes up drafts and proposes found work |
| `/factory-run` | Builds the next ready spec now. `/factory-run OWNER/REPO#N` builds that issue as a hand run |

The scheduled runs do the same on their own: the scout on Fridays, builds on Saturdays and Wednesdays.

## What is here

| Path | What it is |
| --- | --- |
| `FACTORY.md` | The steps a build run follows, its limits, and what it trusts |
| `SCOUT.md` | The steps the scout follows to write and propose specs |
| `.claude/skills/` | The three commands |
| `templates/ISSUE_TEMPLATE/spec.yml` | The spec form: habit, outcome, checks, what it reads and writes, what is out of scope, whether the site needs a page |
| `templates/pull_request_template.md` | The record each pull request ends with: commands run and their results, and what was not checked |
| `scripts/labels.sh` | Creates the eight `factory` labels in a repository |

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

Only issues I opened and labelled are built, so a stranger's issue or comment on a public repository cannot start a run or change what it does.

## Status

Set up on 3 December 2026. No run has happened yet. The first is planned for the week of 14 December, by hand, before the schedule starts.

## Checks

```sh
npm test                    # FACTORY.md, templates and the label script agree
shellcheck scripts/*.sh
```

CI runs both on every push and pull request. SonarQube Cloud scans the repository on the same events, and its quality gate fails the job when it is red. The scan signs in through GitHub's OIDC token, so the repository stores no Sonar secret.

## Licence

MIT
