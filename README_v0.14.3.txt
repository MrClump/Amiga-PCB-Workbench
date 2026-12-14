Amiga PCB Prowler OTG v0.14.3 — Opposite-side highlighting default and toolbar placement

Changes from v0.14.2:
- Opposite-side highlighting is now enabled by default when the application starts.
- The “Show opposite side” checkbox has been moved immediately to the right of the PCB colour dropdown.
- Users can still turn the option off at any time; the setting is not persisted between sessions.

When enabled, highlighted geometry belonging to the other PCB side is shown at 45% opacity. Ghost geometry remains non-interactive. Both locked selections and temporary pad-hover previews are supported.

No PCB artwork, routing or connectivity records have been changed. The normal SVG renderer remains the development baseline. Launch index.html directly; no server or installation is required.
