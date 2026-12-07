---
name: factory-review
description: Run the weekly review of the repositories now, following REVIEW.md, or a dry run that writes nothing. It raises findings as factory:proposed specs in the five factory repositories and as issues labelled review elsewhere, and posts a weekly summary. Use when the owner asks for a review of the repos or for suggested improvements.
argument-hint: "[dry-run]"
---

# Run the weekly review now

Read `REVIEW.md` at the root of the `thisnamespace/factory` repository and follow it. It changes no code and never adds `factory:ready`.

The review runs on the most capable model available: Fable, or Opus at high effort when Fable cannot be used. If this session is on another model, start a general-purpose agent on `fable` with REVIEW.md as its instructions and the same argument, or on `opus` at effort `high` if Fable fails, and pass on its report.

With the argument `dry-run`, follow its Dry run section: do every read, write nothing, and report each issue you would open in full.

End with its report: the summary issue's link and the number of issues opened in each repository.
