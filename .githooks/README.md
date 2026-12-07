# Git hooks: malware guard

This repo was hit twice (commits `b8a4a4b` and `c3d5199`) by a code-injection
attack that:

- adds `backend/init` and `frontend/init` (obfuscated JavaScript),
- changes `dev` / `start` / `build` scripts to `node init && ...`,
- hides the same payload in `frontend/postcss.config.js` after hundreds of
  spaces/tabs (off-screen in editors and diffs), so plain `vite` runs it,
- removes `.env` from `.gitignore`.

`scripts/security-check.cjs` detects all of these. These hooks run it:

| Hook | Effect |
|---|---|
| `pre-commit`, `pre-merge-commit`, `pre-push` | **Block** the commit / merge / push |
| `post-merge`, `post-checkout`, `post-rewrite` | Print a loud warning after `git pull` / checkout (git can't block these) |

The `predev` / `prestart` npm scripts in `backend/` and `frontend/` run the same
check, so `npm run dev` refuses to start on infected code.

## One-time setup (every developer, every clone)

```sh
git config core.hooksPath .githooks
```

## If the check fails

Do **not** run `npm run dev`, `npm run build`, `npm start` or `node init`.

- After a `git pull`: `git reset --hard ORIG_HEAD`
- During a merge: `git merge --abort`

Then tell the repository owner; the remote branch needs cleaning and push
access should be reviewed.
