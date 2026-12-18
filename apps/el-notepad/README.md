# EL Notepad

Native, unprivileged GTK3 plain-text editor. Launch from EL Start / search, the installed application registry, or `gjs -m build/desktop/notepad.js` after `node scripts/build-desktop.mjs`.

New, Open, Save, Save As, local undo/redo, literal find, word wrap, Unicode, line/column, character count, unsaved-document protection and standard keyboard shortcuts (Ctrl+N/O/S, Ctrl+Shift+S, Ctrl+Z/Y, Ctrl+F). It preserves UTF-8 BOM and uniform LF/CRLF line endings. File size is limited to 2 MiB; binary, invalid UTF-8, mixed/legacy line endings, remote paths and final-component symlinks are rejected. Undo history is bounded to 32 snapshots and 1 MiB of UTF-16 code units per stack; very large edits may not be undoable. Existing files use ETag-checked replacement; new files use exclusive creation. No automatic saving, telemetry, secrets, recovery journal, rich text, syntax highlighting, or tabs. The GTK fixture verifies edit, undo/redo, find, save/round-trip, external-edit conflict and symlink rejection.

The user-selected filename is never passed through a shell. New file creation is exclusive but may leave a partial file on I/O failure, which the editor reports; existing file replacements use GIO's replace operation. No OS installation or user-file modification is part of the test.
