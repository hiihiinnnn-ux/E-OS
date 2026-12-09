# EL Glass — design specification v0.1

Status: accepted direction; implementation and compositor capability validation pending.

## Identity
Default monochrome dark gray, not flat black and not tinted glass. Original EL visual language inspired by translucent component layering, rounded windows and fluid navigation in the owner's reference screenshots. No copying external logos, wallpaper, code or assets. Create original grayscale wallpaper and icons; avoid orange or blue accents. Semantic warning/error indicators may use accessible color plus text/icon; focus must remain visible.

| Token | Value |
|---|---|
| Canvas | #141414 |
| Surface | #242424 |
| Raised | #303030 |
| Text | #F1F1F1 |
| Secondary text | #B8B8B8 |
| Glass tint | rgba(38,38,38,0.78) |
| Glass border | rgba(255,255,255,0.14) |
| Blur target | 24px |
| Window radius | 20px |
| Control radius | 12px |
| Motion fast / normal / slow | 120 / 220 / 340ms |
| Easing | cubic-bezier(0.2,0.8,0.2,1) |

## Desktop experience
- Default wallpaper: the existing `assets/branding/banner.svg`, centered and fitted without crop; preserve EL identity. A single full-width bottom taskbar inspired by familiar desktop UX, not Windows branding: Start menu, pinned EL AI, EL Engine, System Monitor, Settings, running/focused indicators, clock and session label. Files, Terminal, network, battery, audio, quick controls, launcher search and arbitrary external window tasks are future work.
- Window focus and transitions: opacity and translation, subtle scale; avoid constant animation. Workspace overview with spatial continuity; cancel or reverse transitions on interruption. Preserve keyboard focus and never animate sensitive text into view without user action.
- Gestures: three-finger horizontal workspace switching; three-finger swipe up for overview; pinch and drag interactions only where supported. All actions have keyboard alternatives. Do not intercept application gestures globally without user settings.
- Glass: use real compositor blur only when supported and verified. GTK CSS alone cannot guarantee backdrop blur across native Wayland windows; initial Sway is a functional baseline, not a guarantee of blur. Evaluate a blur-capable compositor separately; use an opaque gray fallback on Sway, low-power mode or reduced transparency. Keep text contrast at least WCAG AA, including over light wallpapers.
- Respect reduced-motion preferences; offer reduced transparency and animation toggles. Use frame timing and GPU measurements before claiming smooth performance. Target 60 Hz and test higher refresh rates where available.
- EL AI and EL Engine share tokens, iconography, keyboard shortcuts and consistent navigation; require explicit confirmation for privileged operations. Support offline and error states.
- Arabic / English, RTL and LTR, scalable text, keyboard-only navigation and accessible labels.

## Acceptance
Capture real screenshots only after implementation; label concept art explicitly. Demonstrate window opening/closing, workspace gestures and keyboard equivalents in a VM; verify fallback, contrast and reduced motion. Record compositor and GPU limitations. No imitation of another project's identity.
