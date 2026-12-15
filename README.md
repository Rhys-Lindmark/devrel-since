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

The data comes from the npm and PyPI registries, plus each project's GitHub releases Atom feed. No API keys, no LLM. It's one experiment in [Auto DevRel](https://ai.rhyslindmark.com/auto-devrel).

## Develop

```sh
npm test        # node --test, no dependencies
npm run deploy  # wrangler deploy → devrel-since.rhyslindmark.workers.dev
```
