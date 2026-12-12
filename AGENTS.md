# GitHub Pages publishing workflow

The owner authorizes automatic publishing of completed website changes to GitHub Pages at www.invoicemakertool.online.

1. Use the clean checkout of uneebahmadrazzaq-pixel/Invoicemake on main. Fetch origin/main and origin/gh-pages explicitly and synchronize safely before editing.
2. Run pnpm run pages:build, node --test tests/github-pages-entry.test.mjs and relevant tests. Review generated files and stage only requested changes, including the corresponding public output.
3. Commit and push validated source to origin/main without a pull request unless the owner requests otherwise.
4. Publish the committed public tree at the root of origin/gh-pages. Compare origin/gh-pages with HEAD:public first. Preserve CNAME, .nojekyll and unrelated remote files. If the only differences are intended changes, use git commit-tree HEAD:public -p origin/gh-pages with a descriptive message and push the resulting commit to refs/heads/gh-pages. Skip identical trees.
5. Verify the live domain and changed assets after deployment. Report any deployment or certificate issues.

Never force-push or use codex-hosting. Stop publication and explain if validation fails, credentials are unavailable, unrelated changes are ambiguous or synchronization is unsafe.
