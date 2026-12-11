/* SPDX-License-Identifier: Apache-2.0 */

const aliases: Record<string, string> = {
  mod4: "super", win: "super", logo: "super", mod1: "alt", control: "ctrl",
  prior: "page_up", next: "page_down", esc: "escape",
};

export function shortcutConflicts(config: string): string[] {
  const bindings = new Set<string>();
  const conflicts = new Set<string>();
  const variables = new Map<string, string>();
  let mode = "default";
  for (const line of config.split("\n")) {
    const trimmed = line.trim();
    const variable = /^set\s+(\$\w+)\s+(\S+)$/.exec(trimmed);
    if (variable) { variables.set(variable[1], variable[2]); continue; }
    const modeStart = /^mode\s+"?([^"{]+?)"?\s*\{$/.exec(trimmed);
    if (modeStart) { mode = modeStart[1]; continue; }
    if (trimmed === "}") { mode = "default"; continue; }
    const bind = /^(bindsym|bindcode)\s+((?:--\S+\s+)*)(\S+)\s+\S/.exec(trimmed);
    if (!bind) continue;
    const chord = bind[3].split("+").map(part => {
      const key = (variables.get(part) ?? part).toLowerCase();
      return aliases[key] ?? key;
    }).sort().join("+");
    const scope = bind[2].trim().split(/\s+/)
      .filter(flag => !["--no-repeat", "--no-warn"].includes(flag)).sort().join(" ");
    const signature = [mode, bind[1], scope, chord].join(" ");
    if (bindings.has(signature)) conflicts.add(chord + (mode !== "default" ? " (" + mode + ")" : ""));
    bindings.add(signature);
  }
  return [...conflicts].sort();
}
