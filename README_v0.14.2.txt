Amiga PCB Prowler OTG v0.14.2 – Opposite-side highlighted geometry

Based on v0.14.1 SVG Viewport Fix. The normal SVG renderer remains the development baseline.

Change:
- Added a toolbar option, “Show opposite side”.
- When enabled, geometry belonging to the selected or temporarily previewed net on the other PCB side is made visible at 45% opacity.
- Opposite-side ghost geometry is non-interactive, so it cannot intercept pad or trace clicks.
- Shared artwork groups are not ghosted.
- Turning the option off restores the original hidden-side behaviour.
- The option was off by default in v0.14.2 and was not persisted.

No board data, connectivity records, routing geometry or board artwork was changed. The adapter was changed only to update the visible version label; its data-normalisation and ground-handling logic is unchanged.
