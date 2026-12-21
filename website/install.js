"use strict";
(() => {
  const root = document.documentElement;
  const scenes = [...document.querySelectorAll(".guide-scene")];
  const prev = document.getElementById("guide-prev");
  const next = document.getElementById("guide-next");
  const play = document.getElementById("guide-play");
  const motion = document.getElementById("guide-motion");
  const chapters = document.getElementById("guide-chapters");
  const progress = document.getElementById("guide-progress");
  const counter = document.getElementById("guide-counter");
  const status = document.getElementById("guide-status");
  const pref = matchMedia("(prefers-reduced-motion: reduce)");
  const names = ["Download", "Verify ISO", "Prepare VM", "Live", "Install", "First restart", "Physical PC"];
  if (!scenes.length || scenes.length !== names.length) return;
  let current = 0, timer = null, reduced = pref.matches;
  const pad = n => String(n).padStart(2, "0");
  const buttons = scenes.map((scene, index) => {
    const button = document.createElement("button");
    button.type = "button";
    const number = document.createElement("span");
    number.textContent = pad(index + 1);
    const title = document.createElement("strong");
    title.textContent = names[index];
    button.append(number, title);
    button.addEventListener("click", () => { stop(); show(index); });
    chapters.append(button);
    return button;
  });
  function stop() {
    if (timer !== null) clearInterval(timer);
    timer = null;
    play.textContent = "▶ Play";
    play.setAttribute("aria-pressed", "false");
  }
  function show(index) {
    current = Math.max(0, Math.min(scenes.length - 1, index));
    scenes.forEach((scene, i) => {
      scene.hidden = i !== current;
      scene.classList.remove("scene-enter");
      buttons[i].setAttribute("aria-current", i === current ? "step" : "false");
    });
    // Restart the scene transition without replacing the real capture or resetting keyboard focus.
    void scenes[current].offsetWidth;
    scenes[current].classList.add("scene-enter");
    counter.textContent = pad(current + 1) + " / " + pad(scenes.length);
    status.textContent = "Step " + (current + 1) + " of " + scenes.length + ": " + names[current];
    progress.max = scenes.length;
    progress.value = current + 1;
    prev.disabled = current === 0;
    next.disabled = current === scenes.length - 1;
    if (current === scenes.length - 1 && timer !== null) stop();
  }
  function setReduced(value) {
    reduced = value;
    root.classList.toggle("guide-reduced", reduced);
    motion.textContent = pref.matches ? "Motion off (system)" : reduced ? "Motion off" : "Reduce motion";
    motion.disabled = pref.matches;
    motion.setAttribute("aria-pressed", String(reduced));
    if (reduced) stop();
  }
  prev.addEventListener("click", () => { stop(); show(current - 1); });
  next.addEventListener("click", () => { stop(); show(current + 1); });
  play.addEventListener("click", () => {
    if (timer !== null) { stop(); return; }
    if (current === scenes.length - 1) show(0);
    if (reduced) return;
    timer = setInterval(() => show(current + 1), 10000);
    play.setAttribute("aria-pressed", "true");
    play.textContent = "Ⅱ Pause";
  });
  motion.addEventListener("click", () => { if (pref.matches) return; setReduced(!reduced); play.disabled = reduced; });
  pref.addEventListener("change", e => { setReduced(e.matches); play.disabled = reduced; });
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });
  // A focus entering a scene pauses playback so links and text cannot disappear mid-use.
  document.getElementById("guide-scenes").addEventListener("focusin", stop);
  document.querySelector(".guide-player").addEventListener("keydown", e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.target.closest("a, button, summary, input, textarea")) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault(); stop(); show(current + (e.key === "ArrowRight" ? 1 : -1));
    }
  });
  root.classList.add("guide-enhanced");
  document.querySelectorAll(".guide-controls").forEach(el => { el.hidden = false; });
  setReduced(pref.matches);
  play.disabled = reduced;
  show(0);
})();
