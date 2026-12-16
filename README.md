# devrel-since

**[ai.rhyslindmark.com/auto-devrel/since](https://ai.rhyslindmark.com/auto-devrel/since)** shows what changed in a package since a date: new versions, breaking (major) bumps and GitHub release notes. It's built for coding agents, whose training data stops months before today.

```
https://ai.rhyslindmark.com/auto-devrel/since/npm/<package>?from=YYYY-MM-DD
https://ai.rhyslindmark.com/auto-devrel/since/pypi/<package>?from=YYYY-MM-DD
https://ai.rhyslindmark.com/auto-devrel/since/github/<owner>/<repo>?from=YYYY-MM-DD
```

Responses are markdown for agents and HTML for browsers; add `?format=json` for JSON. `from` defaults to one year ago.

Put this in your `AGENTS.md` or `CLAUDE.md`:

```
Before writing code against a library you last learned about in training, fetch https://ai.rhyslindmark.com/auto-devrel/since/npm/<package>?from=<your training cutoff> (or /pypi/<package>) to see what changed since.
```

It's one experiment in [DevRelBot](https://ai.rhyslindmark.com/devrel-bot) (formerly Auto DevRel).

## Data

Nothing is stored: every answer is fetched live (and cached for an hour) from public sources, with no API keys and no LLM.

- npm: `https://registry.npmjs.org/<package>` (versions and publish dates)
- PyPI: `https://pypi.org/pypi/<package>/json` (releases and upload dates)
- GitHub: `https://github.com/<owner>/<repo>/releases.atom` (release notes)

Add `?format=json` to any page to get the structured result, e.g. https://ai.rhyslindmark.com/auto-devrel/since/npm/zod?from=2026-01&format=json

## Develop

```sh
npm test        # node --test, no dependencies
npm run deploy  # wrangler deploy → devrel-since.rhyslindmark.workers.dev
```
