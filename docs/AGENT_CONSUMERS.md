# Using beads that Loupe made

This doc is for AI agents (and the people who set them up) that pick up beads Loupe created. It describes
what Loupe writes into a bead today, so an agent can find the bead, read it and load its screenshots.

Loupe stores everything through the `bd` CLI. There is no Loupe-only data: an agent needs only `bd` and the
workspace folder.

## Find the beads Loupe made

Loupe adds one label on its own: **`has-screenshot`**. It adds it when you create a bead with at least one
image attached. It adds no other label. Any other label on a bead was typed in by a person.

```bash
bd list --label has-screenshot --status open --json   # open beads that were filed with a screenshot
bd ready --json                                       # all unblocked work, with or without a screenshot
```

Notes:

- The label is set at create time only. An image added later in the Detail panel does not add it, and removing
  every image does not remove it. To be sure, look for image links in the description (see below).
- There is no `agent-ready` label. Older versions of Loupe added one; current Loupe does not, so filtering on
  it finds nothing new.

## Read a bead

```bash
bd show <id> --json
```

`bd show --json` returns an **array** with one object. This is the shape for a bead Loupe created with a
screenshot (taken from `bd` 1.0.3):

```json
[
  {
    "id": "demo-m0r",
    "title": "Export button does nothing",
    "description": "## Steps to reproduce\n1. Open /dashboard\n2. Click Export\n\n## Actual behavior\nNothing happens\n\n## Expected behavior\nA CSV downloads\n\n![bead-2026-12-03-14-05-09.png](docs/ticket_images/bead-2026-12-03-14-05-09.png)",
    "acceptance_criteria": "- [ ] CODE PASS — agent must test using code\n- [ ] BROWSER PASS — agent must test using browser",
    "status": "open",
    "priority": 2,
    "issue_type": "bug",
    "owner": "you@example.com",
    "created_at": "2026-12-03T13:15:05Z",
    "created_by": "you",
    "updated_at": "2026-12-03T13:15:05Z",
    "labels": ["has-screenshot"]
  }
]
```

Field notes:

- `priority` is a number from `0` (highest) to `4`. Loupe's form defaults to `2`.
- The type is in `issue_type`, not `type`.
- `acceptance_criteria` and `labels` are left out when they are empty.
- A bead linked to other beads has a `dependencies` array. Each entry is a full bead plus a `dependency_type`:
  `related` for beads linked under **Related Beads**, `parent-child` for the epic a bead belongs to. A child bead
  also has a `parent` field with the epic's id.

## Description sections

Loupe's form builds the description from a few fields that depend on the bead type. Each filled-in field
becomes a `## Heading` section, in this order. Empty fields are left out.

| Type       | Sections                                                              |
| ---------- | --------------------------------------------------------------------- |
| `bug`      | `## Steps to reproduce`, `## Actual behavior`, `## Expected behavior` |
| `task`     | `## Description`, `## Checklist`                                      |
| `feature`  | `## Description`                                                      |
| `epic`     | `## Description`                                                      |
| `chore`    | `## Description`, `## Checklist`                                      |
| `decision` | `## Context`, `## Options considered`, `## Decision`                  |

An epic's children are not listed in its description. They are linked through bd's parent-child edge:
`bd children <epic-id> --json` lists them.

Image links come last, one per line, after the sections.

## Screenshots

When you create a bead, Loupe flattens each canvas image with its annotations into one PNG and saves it in the
workspace (the project folder that holds `.beads/`):

```
<workspace>/docs/ticket_images/bead-YYYY-MM-DD-HH-MM-SS.png
```

- The time in the name is UTC. If a file with that name exists, Loupe adds `-1`, `-2` and so on.
- There is one file per image. The annotations are drawn into it; Loupe does not keep a separate copy without
  them.
- A file you upload in the Detail panel keeps its own name, lower-cased, with characters other than
  `a-z 0-9 . _ -` turned into `-`.
- The folder can be changed per workspace with a `.loupe.json` file in the workspace root:

  ```json
  { "screenshotDir": "docs/ticket_images" }
  ```

The description links each image with a path relative to the workspace root:

```markdown
![bead-2026-12-03-14-05-09.png](docs/ticket_images/bead-2026-12-03-14-05-09.png)
```

To load an image, join the workspace root and that path. A regex such as `!\[[^\]]*\]\(([^)]+)\)` pulls the
paths out of the description.

## Acceptance criteria

Acceptance criteria live in bd's structured `acceptance_criteria` field, not in the description. Loupe writes
them as a markdown checklist. A new bead starts with two lines, which the person filing it can edit or turn
off:

```
- [ ] CODE PASS — agent must test using code
- [ ] BROWSER PASS — agent must test using browser
```

The form also has a `USER REQ` line and free-form custom lines. Each custom line is its own checklist item.
When an item is done, its box reads `[x]`. Loupe keeps ticked items as they are when the bead is edited.

## COPY CONTEXT

The **COPY CONTEXT** button in the Detail panel copies a markdown prompt for the open bead to the clipboard.
It holds:

- a heading with the bead id, then the title, type, priority (`P0`–`P4`), status, labels and the workspace
  path;
- `## Description`: the description as built above;
- `## Screenshots`: each image path from the description, plus its full path on disk;
- `## Acceptance Criteria`, when there are any;
- `## Agent Instructions`: five steps (claim the bead with `bd update <id> --claim`, load the screenshots,
  reproduce, fix and add a test, close with `bd close <id> --reason "..."`).

The copy uses what the Detail panel shows at that moment, including edits that are not saved yet.

## A workflow for agents

1. Find work: `bd list --label has-screenshot --status open --json`, or `bd ready --json`.
2. Claim it: `bd update <id> --claim`.
3. Read it: `bd show <id> --json`. Read the sections, the acceptance criteria and the image paths.
4. Load the screenshots from `<workspace>/<path>`.
5. Reproduce the problem, fix it, and check every acceptance-criteria line.
6. Record the result: `bd update <id> --notes "..."`, then `bd close <id>`.
