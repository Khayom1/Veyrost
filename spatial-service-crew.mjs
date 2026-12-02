export const SERVICE_CREW_STATES = Object.freeze({
  IDLE: "idle",
  LOADING: "loading",
  RUNNING: "running",
  PAUSED: "paused",
  COMPLETE: "complete",
  FAILED: "failed",
  DISPOSED: "disposed"
});

export const SERVICE_CREW_ASSET_KEYS = Object.freeze(["vehicle", "technician", "assistant"]);
export const SERVICE_CREW_LOAD_TIMEOUT_MS = 30_000;

const SETTLED_ASSET_STATES = new Set(["loaded", "fallback"]);
const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));

function finite(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export function areServiceAssetsSettled(assets) {
  if (!assets || typeof assets !== "object") return false;
  return SERVICE_CREW_ASSET_KEYS.every(key => SETTLED_ASSET_STATES.has(assets[key]));
}

export function getServiceSceneScale(width, height) {
  const safeWidth = Math.max(280, finite(width, 280));
  const safeHeight = Math.max(260, finite(height, 260));
  return Number(clamp((safeWidth / safeHeight) * 0.38, 0.3, 0.68).toFixed(3));
}

export class SpatialServiceCrew {
  constructor({
    parentScene,
    createScene,
    assetBaseUrl = "./3d/assets/",
    width = 390,
    height = 844,
    reducedMotion = false,
    onStatus = () => {},
    onError = () => {},
    onComplete = () => {}
  } = {}) {
    if (!parentScene || typeof parentScene.add !== "function" || typeof parentScene.remove !== "function") {
      throw new TypeError("parentScene must support add and remove");
    }
    if (typeof createScene !== "function") throw new TypeError("createScene must be a function");
    if (typeof onStatus !== "function" || typeof onError !== "function" || typeof onComplete !== "function") {
      throw new TypeError("service crew callbacks must be functions");
    }

    this.parentScene = parentScene;
    this.createScene = createScene;
    this.assetBaseUrl = String(assetBaseUrl || "./3d/assets/");
    this.onStatus = onStatus;
    this.onError = onError;
    this.onComplete = onComplete;
    this.reducedMotion = Boolean(reducedMotion);
    this.width = Math.max(1, finite(width, 390));
    this.height = Math.max(1, finite(height, 844));
    this.notice = { textContent: "" };
    this.runtime = null;
    this.state = SERVICE_CREW_STATES.IDLE;
    this.pausedDuringLoad = false;
    this.completionNotified = false;
    this.error = null;
    this.disposed = false;
  }

  prepare() {
    if (this.disposed || this.state === SERVICE_CREW_STATES.DISPOSED) return false;
    if (this.runtime) return true;

    try {
      const runtime = this.createScene(this.notice, { assetBaseUrl: this.assetBaseUrl });
      if (!runtime?.scene || !runtime?.sequence ||
          typeof runtime.update !== "function" || typeof runtime.getSnapshot !== "function") {
        throw new TypeError("createScene returned an incomplete service runtime");
      }
      this.runtime = runtime;
      runtime.scene.visible = false;
      this.parentScene.add(runtime.scene);
      runtime.setReducedMotion?.(this.reducedMotion);
      this.resize(this.width, this.height);
      this._setState(SERVICE_CREW_STATES.LOADING);
      return true;
    } catch (error) {
      this._fail(error);
      return false;
    }
  }

  start() {
    if (this.disposed || this.state === SERVICE_CREW_STATES.DISPOSED) return false;
    if (this.state === SERVICE_CREW_STATES.RUNNING || this.state === SERVICE_CREW_STATES.LOADING) return true;
    if (this.state === SERVICE_CREW_STATES.PAUSED) return this.resume();
    if (!this.prepare()) return false;

    try {
      this.runtime.sequence.reset?.();
      this.runtime.scene.visible = true;
      this.pausedDuringLoad = false;
      this.completionNotified = false;
      this.error = null;
      this._setState(SERVICE_CREW_STATES.LOADING);
      this._tryStart();
      return true;
    } catch (error) {
      this._fail(error);
      return false;
    }
  }

  _tryStart() {
    if (this.state !== SERVICE_CREW_STATES.LOADING || !this.runtime) return false;
    const snapshot = this.runtime.getSnapshot();
    if (!areServiceAssetsSettled(snapshot.assets)) return false;

    try {
      this.runtime.sequence.play();
      if (this.pausedDuringLoad) {
        this.runtime.sequence.pause();
        this._setState(SERVICE_CREW_STATES.PAUSED);
      } else {
        this._setState(SERVICE_CREW_STATES.RUNNING);
      }
      return true;
    } catch (error) {
      this._fail(error);
      return false;
    }
  }

  update(delta) {
    if (this.disposed || !this.runtime) return this.snapshot();
    if (this.state === SERVICE_CREW_STATES.LOADING) {
      this._tryStart();
      return this.snapshot();
    }
    if (this.state !== SERVICE_CREW_STATES.RUNNING) return this.snapshot();

    const elapsed = Number(delta);
    if (!Number.isFinite(elapsed) || elapsed < 0) {
      this._fail(new RangeError("service delta must be a finite non-negative number"));
      return this.snapshot();
    }

    try {
      this.runtime.update(Math.min(elapsed, 0.1));
      const runtimeState = this.runtime.getSnapshot();
      if (runtimeState.completed && !this.completionNotified) {
        this.completionNotified = true;
        this._setState(SERVICE_CREW_STATES.COMPLETE);
        this._notify(this.onComplete, this.snapshot());
      }
    } catch (error) {
      this._fail(error);
    }
    return this.snapshot();
  }

  pause() {
    if (this.disposed) return false;
    if (this.state === SERVICE_CREW_STATES.LOADING) {
      this.pausedDuringLoad = true;
      return true;
    }
    if (this.state !== SERVICE_CREW_STATES.RUNNING) return false;
    try {
      this.runtime.sequence.pause();
      this._setState(SERVICE_CREW_STATES.PAUSED);
      return true;
    } catch (error) {
      this._fail(error);
      return false;
    }
  }

  resume() {
    if (this.disposed) return false;
    if (this.state === SERVICE_CREW_STATES.LOADING) {
      this.pausedDuringLoad = false;
      return true;
    }
    if (this.state !== SERVICE_CREW_STATES.PAUSED) return false;
    try {
      this.runtime.sequence.resume();
      this.pausedDuringLoad = false;
      this._setState(SERVICE_CREW_STATES.RUNNING);
      return true;
    } catch (error) {
      this._fail(error);
      return false;
    }
  }

  cancel() {
    if (this.disposed || this.state === SERVICE_CREW_STATES.IDLE) return false;
    try {
      this.runtime?.sequence?.reset?.();
      if (this.runtime?.scene) this.runtime.scene.visible = false;
    } catch (error) {
      this._fail(error);
      return false;
    }
    this.pausedDuringLoad = false;
    this.completionNotified = false;
    this._setState(SERVICE_CREW_STATES.IDLE);
    return true;
  }

  resize(width, height) {
    this.width = Math.max(1, finite(width, this.width));
    this.height = Math.max(1, finite(height, this.height));
    const scale = getServiceSceneScale(this.width, this.height);
    const scene = this.runtime?.scene;
    scene?.scale?.setScalar?.(scale);
    scene?.position?.set?.(0, -0.55, -2.2);
    return scale;
  }

  setReducedMotion(value) {
    this.reducedMotion = Boolean(value);
    try {
      this.runtime?.setReducedMotion?.(this.reducedMotion);
      return true;
    } catch (error) {
      this._fail(error);
      return false;
    }
  }

  setQuality(tier) {
    try {
      this.runtime?.setQuality?.(tier);
      return Boolean(this.runtime);
    } catch (error) {
      this._fail(error);
      return false;
    }
  }

  snapshot() {
    let runtimeState = {};
    try {
      runtimeState = this.runtime?.getSnapshot?.() ?? {};
    } catch (_) {
      runtimeState = {};
    }
    const assets = runtimeState.assets && typeof runtimeState.assets === "object"
      ? Object.freeze({ ...runtimeState.assets })
      : Object.freeze({});
    const warnings = Array.isArray(runtimeState.warnings)
      ? Object.freeze([...runtimeState.warnings])
      : Object.freeze([]);
    return Object.freeze({
      state: this.state,
      ready: areServiceAssetsSettled(assets),
      assets,
      warnings,
      progress: clamp(finite(runtimeState.progress, 0), 0, 1),
      stage: typeof runtimeState.stage === "string" ? runtimeState.stage : null,
      time: Math.max(0, finite(runtimeState.time, 0)),
      duration: Math.max(0, finite(runtimeState.duration, 46)),
      completed: this.state === SERVICE_CREW_STATES.COMPLETE,
      notice: this.notice.textContent,
      error: this.error?.message ?? null
    });
  }

  _setState(next) {
    if (this.state === next) return;
    this.state = next;
    this._notify(this.onStatus, next, this.snapshot());
  }

  _fail(error) {
    if (this.disposed) return;
    this.error = error instanceof Error ? error : new Error(String(error));
    try {
      this.runtime?.sequence?.pause?.();
      if (this.runtime?.scene) this.runtime.scene.visible = false;
    } catch (_) {}
    this._setState(SERVICE_CREW_STATES.FAILED);
    this._notify(this.onError, this.error, this.snapshot());
  }

  _notify(callback, ...args) {
    try {
      callback(...args);
    } catch (_) {
      // Observer failures must not interrupt the service lifecycle.
    }
  }

  dispose() {
    if (this.disposed) return false;
    this.disposed = true;
    const runtime = this.runtime;
    this.runtime = null;
    try {
      if (runtime?.scene) this.parentScene.remove(runtime.scene);
    } catch (_) {}
    try {
      runtime?.dispose?.();
    } catch (_) {}
    this.state = SERVICE_CREW_STATES.DISPOSED;
    this._notify(this.onStatus, this.state, this.snapshot());
    return true;
  }
}
