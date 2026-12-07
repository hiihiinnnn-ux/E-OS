/** EL Glass design tokens; compositor effects are capability-dependent. */
export const elGlass = {
  colors: { canvas: "#141414", surface: "#242424", raised: "#303030", text: "#F1F1F1", muted: "#B8B8B8", glass: "rgba(38,38,38,0.78)", border: "rgba(255,255,255,0.14)" },
  radius: { window: 20, control: 12 },
  blurPx: 24,
  motion: { fastMs: 120, normalMs: 220, slowMs: 340, easing: "cubic-bezier(0.2,0.8,0.2,1)" },
} as const;
