export const REDUCED_MOTION_STORAGE_KEY = "veyrost-setting:reduced-motion";

export function applyMotionPreference(environment = globalThis) {
  let enabled = false;
  try {
    enabled = environment.localStorage?.getItem(REDUCED_MOTION_STORAGE_KEY) === "true";
  } catch {
    // Private browsing or storage restrictions must not stop the interface.
  }

  try {
    environment.document?.documentElement?.classList?.toggle("reduced-motion", enabled);
  } catch {
    // A missing or partial DOM implementation should not break the site.
  }

  return enabled;
}

export function isReducedMotion(environment = globalThis) {
  try {
    if (environment.document?.documentElement?.classList?.contains("reduced-motion") === true) {
      return true;
    }
  } catch {
    // Continue to the operating-system preference when the DOM is unavailable.
  }

  try {
    return environment.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
  } catch {
    return false;
  }
}

export function waitForMotion(ms, environment = globalThis) {
  if (isReducedMotion(environment)) return Promise.resolve();

  const delay = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  return new Promise((resolve) => {
    let timerId;
    let mediaQuery = null;
    let finished = false;

    const cleanup = () => {
      if (timerId !== undefined) environment.clearTimeout?.(timerId);
      environment.removeEventListener?.("veyrost:motionpreferencechange", onPreferenceChange);
      mediaQuery?.removeEventListener?.("change", onPreferenceChange);
    };

    const finish = () => {
      if (finished) return;
      finished = true;
      cleanup();
      resolve();
    };

    const onPreferenceChange = () => {
      if (isReducedMotion(environment)) finish();
    };

    try {
      mediaQuery = environment.matchMedia?.("(prefers-reduced-motion: reduce)") ?? null;
      mediaQuery?.addEventListener?.("change", onPreferenceChange);
    } catch {
      mediaQuery = null;
    }

    environment.addEventListener?.("veyrost:motionpreferencechange", onPreferenceChange);
    timerId = environment.setTimeout(finish, delay);
  });
}
