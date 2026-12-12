# World of Books invoice template deployment

This package contains the static MC011 invoice editor with the editable World of Books paid invoice template.

## GitHub Pages

Run `pnpm run pages:build` and the relevant tests. Push validated source to `origin/main`, then publish the contents of `public/` at the root of `origin/gh-pages` following AGENTS.md.

## Other static hosting

Publish the contents of the `public` directory and open `/editor/index.html`.

The World of Books template includes locally hosted copies of the Lato Regular and Lato Bold fonts embedded in the supplied reference PDF. Its typography is scoped to the invoice template and does not inherit the website font.
