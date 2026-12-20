---
name: factory-run
description: Run one factory build now, following FACTORY.md. Use when the owner asks to run the factory, process the queue, or build a named spec issue. With no argument it takes the next eligible issue; with OWNER/REPO#N it takes that issue as a hand run.
argument-hint: "[OWNER/REPO#N]"
---

# Run the factory now

Read `FACTORY.md` at the root of the `thisnamespace/factory` repository and follow it step by step. It holds every rule; this command only decides which issue to take.

The manager of a run works on Fable. If this session is on Fable, you are the manager. If it is on another model, start the `factory-manager` agent with the same argument and pass on its report. The exception is when Fable cannot be used, for example because its spend limit is reached: then you are the manager, on Opus at high effort, as "When Fable cannot be used" in `FACTORY.md` says.

- No argument: start at step 1 and pick one issue from each repository as step 2 and "How many issues a run takes" say. Only issues labelled `factory:ready` or `factory:rework` count. Never take a `factory:draft` or `factory:proposed` issue unless the owner has also added `factory:ready`: adding it is how the owner approves a proposal, and GitHub keeps the old label until the run removes it.
- An argument such as `thisnamespace/retro-ledger#15`: this is a hand run. Take that issue even without `factory:ready`, as long as the owner opened it, and say in the record that the run was started by hand. Still do all of step 1: the pause switch and the limit of two open factory pull requests in that repository.

End with a short report for each issue taken: the issue, the pull request, the commands run with their results, and anything left under "Not checked".
