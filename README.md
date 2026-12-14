# Family Recipe Book

A Quarto website of family recipes, formatted for easy cooking on phone/iPad.

- One recipe per folder in `recipes/`, written as structured front matter. See [CLAUDE.md](CLAUDE.md) for the format.
- `quarto preview` to run it locally.
- Every push to `main` is rendered and published to GitHub Pages by `.github/workflows/publish.yml`. Pull requests are rendered as a check but not published.

**One-time setup:** in the repo's Settings → Pages, set **Source** to **GitHub Actions**.
