Amiga 600 Rev 2A Offline Explorer v0.13.4 — development build

Run index.html directly in a modern browser. No server, installer or network access is required.

PCB colour options:
- Green (default; the former Current colour palette)
- Black
- White

When White is selected, selection and pad-triggered temporary net highlights use deep blue/purple instead of yellow/pink to improve visibility against the pale PCB surface.

Selection behaviour remains as in v0.13.3:
- Hovering a pad temporarily highlights its complete associated net.
- Moving off the pad removes the temporary highlight.
- Clicking a pad or copper trace locks the complete net highlight.
- Clicking any part of the currently highlighted net (including its pads) clears the locked selection.
- Clicking a different net selects that net; clicking blank board space clears the selection.

This is a development build. Keep v0.12 as the stable fallback until the new behaviour has been checked in your browser.
