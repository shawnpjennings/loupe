# Demo seed

This folder is Loupe's demo seed: the beads the test stack and the demo GIF use. The beads are fictional demo
data: the company and the people in them are made up, and the people's email addresses use the reserved `.example`
domain.

| Here                            | Copy in use                                                   |
| ------------------------------- | ------------------------------------------------------------- |
| `beads/issues.jsonl` (75 beads) | `.beads/issues.jsonl` at the repo root is a copy of this file |
| `beads/config.yaml`             | `.beads/config.yaml`                                          |
| `beads/gitignore`               | `.beads/.gitignore`                                           |
| `ticket_images/*.png` (3 files) | `docs/ticket_images/`, the screenshots the beads point to     |

The folder is called `beads/`, not `.beads/`, so that Loupe's Scan and `bd` don't take it for a workspace.

On a fresh clone, Loupe's first start imports `.beads/issues.jsonl` by itself; no database ships.
