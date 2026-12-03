# Working in this repository

This repository holds the rules a factory run follows. A change here changes what every later run does, so keep changes small and say in the pull request which step or limit moved.

Prose meant for people goes through the humanise skill before it is committed, when that skill is available. That covers `FACTORY.md`, the README, templates, commit messages and pull request descriptions. Without the skill, follow its main rules:

- Say what a change touches and what you checked, by naming the command and the result.
- Cut words that only add importance or polish, such as "crucial", "seamless" or "powerful".
- Name a source or drop the claim.
- Use British spelling and no em dashes.

Keep employer details, team sizes and client names out of this repository. It is public.

Before each commit, run `npm test`, and `shellcheck scripts/*.sh` when a script changed.

Commit subjects and pull request titles follow the Commits rule in `FACTORY.md`: `type(scope): Subject`, as in `feat(scout): Read failing CI from the check runs`. A change to what a run or the scout does is `feat` or `fix`. When a commit holds a choice a reader would question, add a `Human-Decision:` or `Agent-Decision:` trailer, as "Who decided" in `FACTORY.md` says. In a session with the owner, a human decision's source can be the session.
