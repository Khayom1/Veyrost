const DEFAULT_LABELS = Object.freeze({
  en: Object.freeze({
    pause: "PAUSE",
    resume: "RESUME",
    ariaLabel: "Pause or resume the 3D simulation"
  }),
  ru: Object.freeze({
    pause: "ПАУЗА",
    resume: "ПРОДОЛЖИТЬ",
    ariaLabel: "Приостановить или продолжить 3D-сцену"
  }),
  tj: Object.freeze({
    pause: "ТАВАҚҚУФ",
    resume: "ИДОМА",
    ariaLabel: "Таваққуф ё идомаи симулятсияи 3D"
  })
});

export function createSpatialPauseControl({ world, button, language = "en", labels } = {}) {
  if (!world || typeof world.setPaused !== "function" || !button) return null;

  const defaults = DEFAULT_LABELS[language] || DEFAULT_LABELS.en;
  let copy = {
    pause: labels?.pause ?? defaults.pause,
    resume: labels?.resume ?? defaults.resume,
    ariaLabel: labels?.pauseLabel ?? labels?.ariaLabel ?? defaults.ariaLabel
  };
  let manualPaused = false;
  let auraPaused = false;
  let destroyed = false;

  const isPaused = () => manualPaused || auraPaused;
  const render = () => {
    if (destroyed) return;
    const paused = isPaused();
    world.setPaused(paused);
    button.textContent = paused ? copy.resume : copy.pause;
    button.setAttribute?.("aria-label", copy.ariaLabel);
    button.setAttribute?.("aria-pressed", String(paused));
    button.setAttribute?.("data-state", paused ? "paused" : "running");
  };

  const onClick = () => {
    if (isPaused()) {
      // An explicit user action may resume after an AURA emergency pause.
      manualPaused = false;
      auraPaused = false;
    } else {
      manualPaused = true;
    }
    render();
  };

  button.addEventListener("click", onClick);
  button.disabled = false;
  render();

  return {
    setAuraPaused(paused) {
      if (destroyed) return;
      auraPaused = Boolean(paused);
      render();
    },
    setLanguage(nextLanguage, nextLabels = {}) {
      if (destroyed) return false;
      const nextDefaults = DEFAULT_LABELS[nextLanguage];
      if (!nextDefaults) return false;
      copy = {
        pause: nextLabels.pause ?? nextDefaults.pause,
        resume: nextLabels.resume ?? nextDefaults.resume,
        ariaLabel: nextLabels.pauseLabel ?? nextLabels.ariaLabel ?? nextDefaults.ariaLabel
      };
      render();
      return true;
    },
    get paused() {
      return isPaused();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      button.removeEventListener?.("click", onClick);
      button.disabled = true;
    }
  };
}
