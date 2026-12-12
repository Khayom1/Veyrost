import test from "node:test";
import assert from "node:assert/strict";
import { waitForMotion } from "../assets/motion-preferences.mjs";

test("reduced-motion preference skips decorative sequence delays", async () => {
  let scheduled = false;
  const environment = {
    matchMedia(query) {
      assert.equal(query, "(prefers-reduced-motion: reduce)");
      return { matches: true };
    },
    setTimeout() {
      scheduled = true;
      throw new Error("timer must not be scheduled when reduced motion is enabled");
    }
  };

  await waitForMotion(1450, environment);
  assert.equal(scheduled, false);
});

test("normal motion keeps the requested sequence delay", async () => {
  let scheduledDelay = null;
  const environment = {
    matchMedia: () => ({ matches: false }),
    setTimeout(callback, delay) {
      scheduledDelay = delay;
      callback();
      return 1;
    }
  };

  await waitForMotion(720, environment);
  assert.equal(scheduledDelay, 720);
});

test("unavailable motion preference API safely preserves normal timing", async () => {
  let scheduledDelay = null;
  const environment = {
    matchMedia() {
      throw new Error("media query unavailable");
    },
    setTimeout(callback, delay) {
      scheduledDelay = delay;
      callback();
      return 1;
    }
  };

  await waitForMotion(260, environment);
  assert.equal(scheduledDelay, 260);
});

test("invalid or negative delays are clamped to zero", async () => {
  const delays = [];
  const environment = {
    matchMedia: () => ({ matches: false }),
    setTimeout(callback, delay) {
      delays.push(delay);
      callback();
      return 1;
    }
  };

  await waitForMotion(-10, environment);
  await waitForMotion(Number.NaN, environment);
  assert.deepEqual(delays, [0, 0]);
});

function makeClassList(initial = []) {
  const values = new Set(initial);
  return {
    contains(name) {
      return values.has(name);
    },
    toggle(name, force) {
      const enabled = force === undefined ? !values.has(name) : Boolean(force);
      if (enabled) values.add(name);
      else values.delete(name);
      return enabled;
    }
  };
}

test("saved reduced-motion preference is applied to the document root", async () => {
  const { applyMotionPreference, REDUCED_MOTION_STORAGE_KEY } = await import("../assets/motion-preferences.mjs");
  const classList = makeClassList();
  const environment = {
    localStorage: { getItem: (key) => key === REDUCED_MOTION_STORAGE_KEY ? "true" : null },
    document: { documentElement: { classList } }
  };

  assert.equal(applyMotionPreference(environment), true);
  assert.equal(classList.contains("reduced-motion"), true);
  assert.equal(classList.contains("veyrost-motion-full"), false);
});

test("disabled or unavailable saved preference removes only the manual class", async () => {
  const { applyMotionPreference } = await import("../assets/motion-preferences.mjs");
  const classList = makeClassList(["reduced-motion", "unrelated"]);
  const environment = {
    localStorage: { getItem: () => "false" },
    document: { documentElement: { classList } }
  };

  assert.equal(applyMotionPreference(environment), false);
  assert.equal(classList.contains("reduced-motion"), false);
  assert.equal(classList.contains("veyrost-motion-full"), true);
  assert.equal(classList.contains("unrelated"), true);

  const blocked = {
    get localStorage() {
      throw new Error("storage is blocked");
    },
    document: { documentElement: { classList } }
  };
  assert.equal(applyMotionPreference(blocked), false);
  assert.equal(classList.contains("veyrost-motion-full"), false);
});

test("manual reduced-motion class skips timers even when the OS preference is normal", async () => {
  const classList = makeClassList(["reduced-motion"]);
  const environment = {
    document: { documentElement: { classList } },
    matchMedia: () => ({ matches: false }),
    setTimeout() {
      throw new Error("timer must not be scheduled for manual reduced motion");
    }
  };

  await waitForMotion(500, environment);
});

test("enabling reduced motion during a sequence resolves the pending wait immediately", async () => {
  const classList = makeClassList();
  const listeners = new Map();
  let clearedTimer = null;
  const environment = {
    document: { documentElement: { classList } },
    matchMedia: () => ({ matches: false }),
    addEventListener(type, listener) {
      listeners.set(type, listener);
    },
    removeEventListener(type, listener) {
      if (listeners.get(type) === listener) listeners.delete(type);
    },
    setTimeout(_callback, delay) {
      assert.equal(delay, 900);
      return 77;
    },
    clearTimeout(id) {
      clearedTimer = id;
    }
  };

  const pending = waitForMotion(900, environment);
  classList.toggle("reduced-motion", true);
  listeners.get("veyrost:motionpreferencechange")();
  await pending;

  assert.equal(clearedTimer, 77);
  assert.equal(listeners.has("veyrost:motionpreferencechange"), false);
});

test("operating-system preference changes also finish the pending wait", async () => {
  let mediaChange = null;
  let clearedTimer = null;
  const media = {
    matches: false,
    addEventListener(_type, listener) {
      mediaChange = listener;
    },
    removeEventListener(_type, listener) {
      if (mediaChange === listener) mediaChange = null;
    }
  };
  const environment = {
    matchMedia: () => media,
    setTimeout(_callback, delay) {
      assert.equal(delay, 700);
      return 88;
    },
    clearTimeout(id) {
      clearedTimer = id;
    }
  };

  const pending = waitForMotion(700, environment);
  media.matches = true;
  mediaChange();
  await pending;
  assert.equal(clearedTimer, 88);
  assert.equal(mediaChange, null);
});

test("system reduced motion is the default but an explicit full-motion setting overrides it", async () => {
  const { applyMotionPreference, isReducedMotion, REDUCED_MOTION_STORAGE_KEY } = await import("../assets/motion-preferences.mjs");
  const classList = makeClassList();
  let saved = null;
  const environment = {
    localStorage: { getItem: key => key === REDUCED_MOTION_STORAGE_KEY ? saved : null },
    document: { documentElement: { classList } },
    matchMedia: () => ({ matches: true })
  };
  assert.equal(isReducedMotion(environment), true);
  saved = "false";
  applyMotionPreference(environment);
  assert.equal(classList.contains("veyrost-motion-full"), true);
  assert.equal(classList.contains("reduced-motion"), false);
  assert.equal(isReducedMotion(environment), false);
});

test("an explicit reduced-motion setting remains stronger than the full-motion class", async () => {
  const { applyMotionPreference, isReducedMotion } = await import("../assets/motion-preferences.mjs");
  const classList = makeClassList(["veyrost-motion-full"]);
  const environment = {
    localStorage: { getItem: () => "true" },
    document: { documentElement: { classList } },
    matchMedia: () => ({ matches: false })
  };
  applyMotionPreference(environment);
  assert.equal(classList.contains("reduced-motion"), true);
  assert.equal(classList.contains("veyrost-motion-full"), false);
  assert.equal(isReducedMotion(environment), true);
});

test("full-motion override keeps decorative sequence timing when the OS requests reduced motion", async () => {
  const classList = makeClassList(["veyrost-motion-full"]);
  let scheduledDelay = null;
  const environment = {
    document: { documentElement: { classList } },
    matchMedia: () => ({ matches: true }),
    setTimeout(callback, delay) { scheduledDelay = delay; callback(); return 1; }
  };
  await waitForMotion(340, environment);
  assert.equal(scheduledDelay, 340);
});

test("portal motion selector reuses the existing key, validates modes and reports denied persistence",async()=>{
 const {MOTION_MODES,REDUCED_MOTION_STORAGE_KEY,readMotionPreference,writeMotionPreference,applyMotionMode}=await import("../assets/motion-preferences.mjs");
 const map=new Map([["session-fixture","keep"]]);const storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};const classList=makeClassList(["unrelated"]);const environment={document:{documentElement:{classList}}};
 assert.deepEqual(MOTION_MODES,["system","reduce","full"]);assert.equal(readMotionPreference(storage),"system");
 for(const [mode,saved] of [["reduce","true"],["full","false"],["system",undefined]]){assert.equal(writeMotionPreference(storage,mode),true);assert.equal(map.get(REDUCED_MOTION_STORAGE_KEY),saved);assert.equal(readMotionPreference(storage),mode);applyMotionMode(mode,environment);assert.equal(classList.contains("reduced-motion"),mode==="reduce");assert.equal(classList.contains("veyrost-motion-full"),mode==="full");}
 assert.equal(map.get("session-fixture"),"keep");assert.equal(classList.contains("unrelated"),true);assert.equal(writeMotionPreference(storage,"__proto__"),false);assert.equal(writeMotionPreference(null,"reduce"),false);assert.equal(readMotionPreference({getItem(){throw Error("denied")}}),"system");assert.equal(writeMotionPreference({setItem(){throw Error("denied")}},"reduce"),false);
});

test("legacy media listener also releases pending animation and removes its listener",async()=>{let callback,removed=false,cleared=false;const mq={matches:false,addListener(fn){callback=fn},removeListener(fn){removed=fn===callback}};const env={matchMedia:()=>mq,setTimeout:()=>123,clearTimeout:id=>{cleared=id===123}};const pending=waitForMotion(600,env);mq.matches=true;callback();await pending;assert.ok(removed&&cleared)});
