---
name: factory-spec
description: Turn the owner's idea, given in a sentence or two, into a factory spec issue labelled factory:proposed. Use when the owner says "spec for REPO: idea", asks to write up an idea for the factory, or asks for a factory issue.
argument-hint: "REPO: idea"
---

# Write a spec from the owner's idea

The owner gives a repository and an idea. Write it up as a spec and open the issue, labelled `factory:proposed`. The owner adds `factory:ready` when they agree. Never add it yourself.

1. Read `SCOUT.md` in `thisnamespace/factory`, part 1. It says how to write each of the six fields and which headings to use. Follow it, with the owner's words under `### Draft`.
2. Read the repository's README, `AGENTS.md` and the files the idea touches, so the spec names real files and real commands.
3. Show the owner the title and the six fields before opening anything. If they change something, use their wording.
4. Open the issue with the REST API, labelled `factory:proposed`:

   ```sh
   gh api repos/OWNER/REPO/issues -f title='Spec: ...' -F body=@spec.md -f 'labels[]=factory:proposed' --jq .html_url
   ```

5. Give the owner the link, and remind them that a run takes it only once they add `factory:ready`.

The repository must be one of the five in `FACTORY.md`. If the idea is for another one, say so and stop.
