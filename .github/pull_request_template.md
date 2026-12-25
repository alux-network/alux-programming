<!-- PR title (conventional commits style) -->
<!-- # <type>(<scope>): <summary>   e.g. # fix(magic): keep one bookmark per page -->

## 🗒️ Overview

<!-- What this changes and why, in a sentence or two. If it changes meaning (book, editions, site,
worlds), name the meaning; if it is implementation, documentation, or tooling only, say so. -->

## 📋 Checklist

- [ ] Meaning first: the change is in its authoritative layer (`SUMMARY.md` and chapters, `book.toml`, `languages.ts`, `web/magic/`); the site, book JSON and tests derive from it
- [ ] One source per fact: no second list of languages, chapters or pages; no post-processing of rendered HTML
- [ ] Editions: translations keep paths, code, math, link targets, media and heading levels; stale `sourceHash` updated
- [ ] Worlds: real stays mdBook's own site; the magic world keeps the approved reader experience (AGENTS.md)
- [ ] Laws in `verifySite` or the unit tests, each with a negative test (if needed)
- [ ] Documentation updated: `README.md`, `AGENTS.md`, localized `docs/README.<lang>.md` (if needed)
- [ ] Ready for review (reviewers, labels, project/milestone, issues, ...)

## 📝 Additional notes

<!-- Add any additional info if needed. -->
