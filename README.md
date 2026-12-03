# factory

How I hand work to coding agents on my side projects: I write a spec as a GitHub issue, a scheduled agent run builds it on a branch and opens a pull request, and I review and merge. Agents never merge.

The point is to test, in public, whether a leader who writes good briefs and reviews well can get more shipped this way without more rework. Lead time, pull request size, rework rounds and reverts are counted, so that question gets an answer in numbers.

## How a piece of work moves

1. I open an issue from the spec template and add `factory:ready`.
2. A run picks it up, builds it on a branch with tests, and opens a pull request labelled `factory`.
3. When CI passes, the run sets `factory:review`. I review.
4. If I ask for changes, I add `factory:rework` and the next run makes them. Two rounds at most.
5. If the spec has a gap, the run asks one question on the issue, sets `factory:blocked` and stops.

[FACTORY.md](FACTORY.md) has every step and limit a run follows.

## What is here

| Path | What it is |
| --- | --- |
| `FACTORY.md` | The steps a run follows, its limits, and what it trusts |
| `templates/ISSUE_TEMPLATE/spec.yml` | The spec form: habit, outcome, checks, what it reads and writes, what is out of scope, whether the site needs a page |
| `templates/pull_request_template.md` | The record each pull request ends with: commands run and their results, and what was not checked |
| `scripts/labels.sh` | Creates the six `factory` labels in a repository |

## Using it in a repository

Copy the two templates into the repository's `.github/` folder, keeping the same paths, and create the labels:

```sh
scripts/labels.sh OWNER/REPO
```

GitHub reads issue and pull request templates from the repository they are used in, so they have to be copied.

## What a run reads, writes and sends

| | |
| --- | --- |
| Reads | Issues labelled `factory:ready` or `factory:rework`, the owner's comments and reviews, the repository's files and history, and CI results for its own pull requests |
| Writes | Branches named `factory/...`, commits on them, pull requests, and the `factory` labels and comments on the issue it is working |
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
