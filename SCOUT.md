# Scout run

The scout writes specs. It never builds anything. It runs on Fridays so the owner can read its specs and add `factory:ready` before Saturday's build run. The owner can also start it at any time with `/factory-scout`.

It does two jobs, in this order:

1. Write up the owner's drafts as full specs.
2. Propose a Score spec for each repository with a Retro Ledger review due, then find up to three other pieces of work a week and propose them as specs.

Every spec it writes ends up labelled `factory:proposed`. Never add `factory:ready`: that label is how the owner says yes, and a scout that set it would be approving its own work.

The repositories, the trust rules and the REST-only rule are the same as in [FACTORY.md](FACTORY.md). Read that first.

## House rules

The [house rules](FACTORY.md#house-rules) in FACTORY.md apply to every spec the scout writes, and to the scout's own writing:

- Where a change touches security, accessibility, backwards compatibility or performance, put the command that checks it under Checks, and what it must not break under Out of scope.
- Do not propose work that breaks one of them unless the owner's draft asks for it in so many words. Then say so in the Outcome.
- Write specs, comments and reports with the humanise skill: British English, no em dashes, no claim you did not check.
- Keep employer details, team sizes and client names out of every issue and comment. Four of these repositories are public, and siteloot's history may be shown in a case study, so the rule covers it too.
- End each proposal, and each question on a draft, with the mention [Telling the owner](FACTORY.md#telling-the-owner) gives.

## Before you start

Stop if the factory is paused, as step 1 of `FACTORY.md` says. If this prints anything but `closed`, or the command fails, write nothing and say that the factory is paused. A dry run stops too.

```sh
gh api repos/thisnamespace/factory/issues/14 --jq .state
```

Check that `factory:draft` and `factory:proposed` exist in each repository. GitHub returns an empty list for a label that doesn't exist, so a missing label looks like no work. If one is missing, stop and say so; `scripts/labels.sh` creates it.

```sh
gh api "repos/OWNER/REPO/labels?per_page=100" --jq '[.[].name | select(startswith("factory"))]'
```

## Dry run

When asked for a dry run, do every read below but write nothing: no issues, comments or labels. Report each spec you would write in full, with its title, its six fields and where it came from.

## 1. Write up the owner's drafts

A draft is an open issue with `factory:draft`, opened by the owner and labelled by the owner. Check both, as FACTORY.md's Trust section does, with `factory:draft` in place of `factory:ready`. Write up every draft; there is no weekly limit.

```sh
gh api 'repos/OWNER/REPO/issues?state=open&labels=factory:draft&sort=created&direction=asc&per_page=100' \
  --jq '[.[] | select(.pull_request | not) | {number, title, body}]'
```

For each draft:

1. Read the idea and the repository: its README, `AGENTS.md`, `CONTRIBUTING.md` if it has one, and the files the idea touches. The spec has to name real files and real commands.
2. Write the six fields in the spec form's format, under these headings: `### Habit`, `### Outcome`, `### Checks`, `### Reads, writes and sends`, `### Out of scope`, `### Site page`. Keep the owner's words: start the body with them as a quote, under `### Draft`.
   - Habit: the leadership habit the change shows, in one sentence.
   - Outcome: what exists when the work is done, specific enough to check.
   - Checks: commands a run can execute, and what each should print. Include the repository's test command.
   - Reads, writes and sends: the files it changes and anything it sends over the network. Name every protected file or test file the change needs here, as a whole path: the change check allows only those, and ignores a file named anywhere else, the Outcome included. A file that must stay as it is goes under Out of scope.
   - Out of scope: what the run must leave alone. When in doubt, leave more out.
   - Site page: "No" unless the idea is about the site.
3. Give the issue a title, `Spec: ` followed by a few words that name the change.
4. Replace the body and title, then swap `factory:draft` for `factory:proposed`:

   ```sh
   gh api -X PATCH repos/OWNER/REPO/issues/N -f title='Spec: ...' -F body=@spec.md
   gh api -X DELETE repos/OWNER/REPO/issues/N/labels/factory:draft
   gh api repos/OWNER/REPO/issues/N/labels -f 'labels[]=factory:proposed'
   ```

If the idea is too unclear to write Checks for, leave the body as it is, ask one question in a comment, and leave the label as `factory:draft`.

Where a draft needs a design choice before it can be specified, the scout may start the `factory-planner` agent, which runs on Fable, or on Opus at high effort when Fable cannot be used as `FACTORY.md` says, and write the options it returns into the spec for the owner to choose between. Do not write a `Size:` line in a spec. That line is the owner's.

## 2. Find work

Propose at most three new specs in a week, across all five repositories. A week starts on Monday at 00:00 London time. A rolling seven days would reach back to the previous Friday's run, whose proposals are opened a few minutes after it starts, so a weekly scout would count them and propose nothing every other week.

Score specs for due Retro Ledger reviews are outside the limit. Propose them even when the week's three are used: a rule scored late is a measurement missed.

Count this week's other proposals first; if there are already three, do item 1 below and stop:

```sh
monday=$(TZ=Europe/London date -d "$(( $(TZ=Europe/London date +%u) - 1 )) days ago" +%F)
since=$(date -u -d "TZ=\"Europe/London\" $monday 00:00" +%Y-%m-%dT%H:%M:%SZ)
gh api "repos/OWNER/REPO/issues?state=all&since=$since&per_page=100" \
  --jq "[.[] | select(.pull_request | not) | select(.created_at >= \"$since\" and ((.body // \"\") | contains(\"Found by the scout:\")) and (.title | startswith(\"Spec: Score\") | not))] | length"
```

This counts by the line every proposal ends with, not by label, so a proposal the owner has since promoted to `factory:ready` or closed still counts. It leaves out Score specs by their title.

Look in this order. Always do item 1; stop items 2 to 4 at the limit:

1. Retro Ledger reviews that are due, outside the limit. In each repository with a `.retro/ledger.json`, run `node RETRO_LEDGER/skills/retro-ledger/scripts/ledger.mjs status` from the repository's root, where `RETRO_LEDGER` is a clone of `thisnamespace/retro-ledger`, and look for entries with `due: true`. Propose one Score spec per repository, titled `Spec: Score the Retro Ledger entries that are due`, unless that repository already has one open: run `check`, record each verdict and its `why` line in the ledger, and open the pull request. Merging it counts as the owner's agreement to keep or delete each rule.
2. CI failing on `main`. Read the latest check runs on `main`. Only a `completed` job with the conclusion `failure` counts. Skip jobs still `queued` or `in_progress`, and jobs GitHub cancelled because no runner picked them up.
3. SonarQube Cloud findings. The `SonarCloud Code Analysis` check run on `main` reports the quality gate and the count of new issues, but not what they are, and a Claude cloud session cannot reach sonarcloud.io. When the count is above zero or the gate failed, start the repository's Sonar export workflow, which only reads from SonarQube Cloud, and read the findings from its job log. Each one is printed as `SONAR_ISSUE` followed by a JSON object. The log also shows the workflow's own script, which mentions `SONAR_ISSUE` too, so match the JSON, not the word.

   Note the latest run's id before starting a new one, and wait until a run with a different id has completed. Otherwise you may read the previous run's findings.

   ```sh
   gh api "repos/OWNER/REPO/actions/workflows/sonar-export.yml/runs?per_page=1" --jq '.workflow_runs[0].id'
   gh api -X POST repos/OWNER/REPO/actions/workflows/sonar-export.yml/dispatches -f ref=main
   gh api "repos/OWNER/REPO/actions/workflows/sonar-export.yml/runs?per_page=1" --jq '.workflow_runs[0] | {id, status, conclusion}'
   gh api repos/OWNER/REPO/actions/runs/RUN/jobs --jq '.jobs[0].id'
   gh api repos/OWNER/REPO/actions/jobs/JOB/logs | grep -o 'SONAR_ISSUE {.*' | sed 's/^SONAR_ISSUE //'
   ```

   Propose one spec per repository. Name each finding by rule, file and the function it is in, with the line as of the run: line numbers move as soon as anything above them changes. Findings that need a decision rather than a fix, such as security ones, go under Out of scope with a sentence on what needs deciding.

   Some findings sit in code that enforces a limit or a privacy rule, such as a check that refuses unsafe input. Say so in the Outcome, and make Checks require that code's existing tests to pass unchanged, so a tidy-up cannot loosen the rule.
4. Open issues the owner wrote that are not specs yet. Many list more than one change, and some parts may already be done. Before proposing, work out which:
   - Read the issue's timeline for pull requests and specs that refer to it, and whether they were merged.
   - Check the code or docs on `main` for each part the issue asks for. A merged pull request that mentions the issue may have done only part of it.
   - Propose a spec for one part that is still open, and say in its Outcome which parts are already done and where.

   If every part is done, propose nothing and say so in the report, so the owner can close the issue.

   ```sh
   gh api "repos/OWNER/REPO/issues?state=open&creator=thisnamespace&per_page=100" \
     --jq '[.[] | select(.pull_request | not) | select([.labels[].name] | any(startswith("factory")) | not) | {number, title}]'
   gh api repos/OWNER/REPO/issues/N/timeline --paginate \
     --jq '[.[] | select(.event == "cross-referenced") | .source.issue | {number, title, state, merged: (.pull_request.merged_at != null)}]'
   ```

```sh
gh api "repos/OWNER/REPO/commits/main/check-runs?per_page=50" \
  --jq '[.check_runs[] | {name, status, conclusion, title: .output.title, summary: .output.summary}]'
```

Before proposing anything, search the open issues for the same work, and skip it if it is already there. For work from an existing issue, look for open issues that mention its number, such as `#7`.

Open each proposal with the spec as its body, written as in part 1 but without a `### Draft` section, and `factory:proposed` as its label. The body ends with where the work came from:

```md
Found by the scout: SOURCE. EVIDENCE.
```

For example: "Found by the scout: the SonarCloud check on main. Quality gate passed, 7 new issues."

```sh
gh api repos/OWNER/REPO/issues -f title='Spec: ...' -F body=@spec.md -f 'labels[]=factory:proposed' --jq .number
```

## Not in parallel

The scout does its reads one repository after another. They are a few API calls each, and starting an agent per repository would use more than it saves.

## Limits

- Never add `factory:ready`, open a pull request, push a branch, or change code.
- Write only issues, comments and the `factory:draft` and `factory:proposed` labels. The one exception is starting the Sonar export workflow, which only reads.
- Three found proposals a week at most. Drafts from the owner don't count towards it.
- Work only in the five repositories in FACTORY.md.

## Report

End the run with a short summary: each draft written up or asked about, each proposal opened, and each source checked that found nothing.
