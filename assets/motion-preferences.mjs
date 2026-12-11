export const REDUCED_MOTION_STORAGE_KEY = "veyrost-setting:reduced-motion";

export const MOTION_MODES = Object.freeze(["system","reduce","full"]);
export function readMotionPreference(storage) {
  try {const saved=storage?.getItem(REDUCED_MOTION_STORAGE_KEY);return saved==="true"?"reduce":saved==="false"?"full":"system";} catch {return "system";}
}
export function writeMotionPreference(storage,mode) {
  if(!MOTION_MODES.includes(mode)||!storage)return false;
  try {if(mode==="system")storage.removeItem(REDUCED_MOTION_STORAGE_KEY);else storage.setItem(REDUCED_MOTION_STORAGE_KEY,mode==="reduce"?"true":"false");return true;}catch{return false;}
}
export function applyMotionMode(mode,environment=globalThis){
  const reduced = mode === "reduce";
  const fullMotion = mode === "full";
  try {
    const root = environment.document?.documentElement?.classList;
    root?.toggle("reduced-motion", reduced);
    root?.toggle("veyrost-motion-full", fullMotion);
  } catch {
    // A missing or partial DOM implementation should not break the site.
  }

  return reduced;
}

export function applyMotionPreference(environment=globalThis){
  let storage=null;try{storage=environment.localStorage}catch{}
  return applyMotionMode(readMotionPreference(storage),environment);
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
      if(typeof mediaQuery?.removeEventListener==="function")mediaQuery.removeEventListener("change",onPreferenceChange);else mediaQuery?.removeListener?.(onPreferenceChange);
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
      if(typeof mediaQuery?.addEventListener==="function")mediaQuery.addEventListener("change",onPreferenceChange);else mediaQuery?.addListener?.(onPreferenceChange);
    } catch {
      mediaQuery = null;
    }

    environment.addEventListener?.("veyrost:motionpreferencechange", onPreferenceChange);
    timerId = environment.setTimeout(finish, delay);
  });
}
