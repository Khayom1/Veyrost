export const REDUCED_MOTION_STORAGE_KEY = "veyrost-setting:reduced-motion";

export function applyMotionPreference(environment = globalThis) {
  let saved = null;
  try {
    saved = environment.localStorage?.getItem(REDUCED_MOTION_STORAGE_KEY) ?? null;
  } catch {
    // Private browsing or storage restrictions must not stop the interface.
  }

  const reduced = saved === "true";
  const fullMotion = saved === "false";
  try {
    const root = environment.document?.documentElement?.classList;
    root?.toggle("reduced-motion", reduced);
    root?.toggle("veyrost-motion-full", fullMotion);
  } catch {
    // A missing or partial DOM implementation should not break the site.
  }

  return reduced;
}

export function isReducedMotion(environment = globalThis) {
  try {
    const classes = environment.document?.documentElement?.classList;
    if (classes?.contains("reduced-motion") === true) return true;
    if (classes?.contains("veyrost-motion-full") === true) return false;
  } catch {
    // Continue to the stored and operating-system preferences.
  }

  try {
    const saved = environment.localStorage?.getItem(REDUCED_MOTION_STORAGE_KEY);
    if (saved === "true") return true;
    if (saved === "false") return false;
  } catch {
    // Fall back to the operating-system preference when storage is blocked.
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
