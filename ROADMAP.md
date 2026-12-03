# Roadmap

What's planned for Loupe after v0.1.0. Titles only; the order is not a promise.
Found a bug or want something else? Open a GitHub issue.

## Annotation

- Canvas Annotation Mechanic
- Annotation form chips UI
- Bidirectional highlight: canvas to bead card
- Epic submission mode — annotation creates bead
- Color reassignment for annotations

## Elements and annotations in the browser

- Elements and Annotations
- Element-picker Chrome extension → create bead (side panel)
- Detachable agent chat in a Chrome side panel

## Views, panels and lists

- Shell IA: views, panels & list/table controls
- MIX panel: List + Detail merged — click a bead title to expand its detail inline
- Mission Control: drag to reorder workspace columns, order remembered
- Panels keep their pixel size on window resize; shrink only when the window edge reaches them
- Kanban: dragging a card to CLOSED asks for an optional close note (appended)
- Live ops view: Mission Control + Kanban as a live wall of what's happening across projects
- Table and Kanban panels open their own live (SSE) stream instead of sharing the app's
- List panel: group headers missing when sorting by Epic or Date (Type and Priority have them)
- Canvas at minimum panel width (3 cols): dock and title-bar actions leave the stage almost no height

## Polish

- Header cuts the workspace name to 3 letters at 1280px
- Discoverability: label the type icons, label filter in List/Table, Export in the bead editor, explain or rename 'BRAT', label the two header rows, sort row that doesn't read as checkboxes
- Papercuts: hover preview covers the Detail form, reload focuses New Bead title, NEW BEAD leaves Kanban, search carries into a new workspace, palette highlight unreadable
- DESIGN.md: build the Google spec's YAML token block (colors, typography, rounded, spacing, components) from the existing text
