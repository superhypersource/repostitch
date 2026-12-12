# CLI

The RepoStitch CLI stitches and exports projects from your terminal or CI. It is
open source, MIT licensed, and wraps the HTTP API.

## Install

```bash
npm install -g @repostitch/cli
repostitch login
```

`login` opens a browser device flow and stores a scoped token in your OS
keychain (or `~/.config/repostitch/config.json` on Linux). CI uses
`REPOSTITCH_TOKEN` instead.

## Commands

### `repostitch stitch`

Stitch repositories into a project and export the result.

```bash
repostitch stitch \
  --repo shadcn/ui \
  --repo open-webui \
  --preset framer \
  --out ./my-app
```

| Flag              | Description                                                           |
| ----------------- | --------------------------------------------------------------------- |
| `--repo <slug>`   | Repeatable. `owner/repo` or a GitHub URL.                             |
| `--preset <id>`   | `framer`, `webflow`, `obsidian`, `dark-ops`, `tactile`, `crisp-saas`. |
| `--prompt <text>` | Product description for synthesis.                                    |
| `--out <dir>`     | Output directory (default `./repostitch-out`).                        |
| `--name <name>`   | Project name.                                                         |
| `--json`          | Machine-readable output.                                              |

### `repostitch export`

Export an existing project or build.

```bash
repostitch export --project proj_123 --output out/
repostitch export --build bld_456 --output out/
```

### `repostitch projects`

```bash
repostitch projects list
repostitch projects create --name "AI Agent Studio" --repo shadcn/ui
repostitch projects delete proj_123
```

### `repostitch login` / `logout`

```bash
repostitch login
repostitch logout
```

### `repostitch whoami`

```bash
repostitch whoami --json
```

## Configuration

Resolution order:

1. CLI flags
2. `REPOSTITCH_TOKEN`, `REPOSTITCH_API_URL`
3. `~/.config/repostitch/config.json`
4. Defaults (`https://api.repostitch.dev`)

```json
{
  "api_url": "https://api.repostitch.dev",
  "default_preset": "framer",
  "output_dir": "./repostitch-out"
}
```

## CI example

```yaml
name: preview
on: [pull_request]

jobs:
  stitch:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npm install -g @repostitch/cli
      - run: repostitch export --project "$PROJECT_ID" --output out/
        env:
          REPOSTITCH_TOKEN: ${{ secrets.REPOSTITCH_TOKEN }}
          PROJECT_ID: ${{ vars.REPOSTITCH_PROJECT_ID }}
      - uses: actions/upload-artifact@v4
        with:
          name: stitched-app
          path: out/
```

## Exit codes

| Code | Meaning                      |
| ---- | ---------------------------- |
| `0`  | Success                      |
| `1`  | Generic error                |
| `2`  | Invalid arguments            |
| `3`  | Authentication failure       |
| `4`  | Entitlement or scope failure |
| `5`  | Build failed                 |

## Notes

- The CLI never reads your browser localStorage. Authenticate separately.
- Tokens are scoped; do not reuse a browser session token.
- `--json` is stable for scripting; human output may change.
