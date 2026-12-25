(function webpackUniversalModuleDefinition(root, factory) {
	if(typeof exports === 'object' && typeof module === 'object')
		module.exports = factory();
	else if(typeof define === 'function' && define.amd)
		define([], factory);
	else if(typeof exports === 'object')
		exports["rive"] = factory();
	else
		root["rive"] = factory();
})(this, () => {
return /******/ (() => { // webpackBootstrap
/******/ 	var __webpack_modules__ = ([
/* 0 */,
/* 1 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Animation: () => (/* reexport safe */ _Animation__WEBPACK_IMPORTED_MODULE_0__.Animation)
/* harmony export */ });
/* harmony import */ var _Animation__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(2);



/***/ }),
/* 2 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Animation: () => (/* binding */ Animation)
/* harmony export */ });
/**
 * Represents an animation that can be played on an Artboard.
 * Wraps animations and instances from the runtime and keeps track of playback state.
 *
 * The `Animation` class manages the state and behavior of a single animation instance,
 * including its current time, loop count, and ability to scrub to a specific time.
 *
 * The class provides methods to advance the animation, apply its interpolated keyframe
 * values to the Artboard, and clean up the underlying animation instance when the
 * animation is no longer needed.
 */
class Animation {
    /**
     * Constructs a new animation
     * @constructor
     * @param {any} animation: runtime animation object
     * @param {any} instance: runtime animation instance object
     */
    constructor(animation, artboard, runtime, playing) {
        this.animation = animation;
        this.artboard = artboard;
        this.playing = playing;
        this.loopCount = 0;
        /**
         * The time to which the animation should move to on the next render.
         * If not null, the animation will scrub to this time instead of advancing by the given time.
         */
        this.scrubTo = null;
        this.instance = new runtime.LinearAnimationInstance(animation, artboard);
    }
    /**
     * Returns the animation's name
     */
    get name() {
        return this.animation.name;
    }
    /**
     * Returns the animation's name
     */
    get time() {
        return this.instance.time;
    }
    /**
     * Sets the animation's current time
     */
    set time(value) {
        this.instance.time = value;
    }
    /**
     * Returns the animation's loop type
     */
    get loopValue() {
        return this.animation.loopValue;
    }
    /**
     * Indicates whether the animation needs to be scrubbed.
     * @returns `true` if the animation needs to be scrubbed, `false` otherwise.
     */
    get needsScrub() {
        return this.scrubTo !== null;
    }
    /**
     * Advances the animation by the give time. If the animation needs scrubbing,
     * time is ignored and the stored scrub value is used.
     * @param time the time to advance the animation by if no scrubbing required
     */
    advance(time) {
        if (this.scrubTo === null) {
            this.instance.advance(time);
        }
        else {
            this.instance.time = 0;
            this.instance.advance(this.scrubTo);
            this.scrubTo = null;
        }
    }
    /**
     * Apply interpolated keyframe values to the artboard. This should be called after calling
     * .advance() on an animation instance so that new values are applied to properties.
     *
     * Note: This does not advance the artboard, which updates all objects on the artboard
     * @param mix - Mix value for the animation from 0 to 1
     */
    apply(mix) {
        this.instance.apply(mix);
    }
    /**
     * Deletes the backing Wasm animation instance; once this is called, this
     * animation is no more.
     */
    cleanup() {
        this.instance.delete();
    }
}


/***/ }),
/* 3 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   XRUnavailableError: () => (/* binding */ XRUnavailableError)
/* harmony export */ });
/** Why `enterXR` could not start a session. `cause` is the browser's own error, if any. */
class XRUnavailableError extends Error {
    constructor(message, cause) {
        super(message);
        this.cause = cause;
        this.name = "XRUnavailableError";
        // An es5 build loses the subclass, which instanceof needs.
        Object.setPrototypeOf(this, XRUnavailableError.prototype);
    }
}


/***/ }),
/* 4 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   XRDriver: () => (/* binding */ XRDriver),
/* harmony export */   xrModeFor: () => (/* binding */ xrModeFor)
/* harmony export */ });
/* harmony import */ var _xr__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(3);

// Stands in for xr_driver.ts in the packages that cannot show a headset.
const xrModeFor = async () => null;
class XRDriver {
    constructor() {
        throw new _xr__WEBPACK_IMPORTED_MODULE_0__.XRUnavailableError("Rive: this package cannot show a headset.");
    }
}


/***/ }),
/* 5 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   RuntimeLoader: () => (/* binding */ RuntimeLoader),
/* harmony export */   cloudOptions: () => (/* binding */ cloudOptions)
/* harmony export */ });
/* harmony import */ var _rive_advanced_mjs__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(6);
/* harmony import */ var _rive_threads_mjs__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(7);
/* harmony import */ var _rive_threads_mjs__WEBPACK_IMPORTED_MODULE_1___default = /*#__PURE__*/__webpack_require__.n(_rive_threads_mjs__WEBPACK_IMPORTED_MODULE_1__);
/* harmony import */ var package_json__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(8);



// A module with a shared memory, an atomic load and a SIMD constant.
const threadsProbe = new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x01, 0x09, 0x02, 0x60, 0x00,
    0x01, 0x7f, 0x60, 0x00, 0x01, 0x7b, 0x03, 0x03, 0x02, 0x00, 0x01, 0x05, 0x04,
    0x01, 0x03, 0x01, 0x01, 0x0a, 0x1f, 0x02, 0x08, 0x00, 0x41, 0x00, 0xfe, 0x10,
    0x02, 0x00, 0x0b, 0x14, 0x00, 0xfd, 0x0c, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x0b,
]);
// Words for the refusals the loader warns about when it decides; the
// package's and host's choices stay silent.
const pageRefusalWords = {
    notIsolated: "the page is not cross origin isolated",
    isolationUnsupported: "the page is not cross origin isolated",
    noSharedMemory: "the page cannot share memory with workers",
    noWasmThreads: "the browser cannot run wasm threads with SIMD",
};
// A page that is not isolated gets no shared memory, and the threaded build
// never loads.
function pageThreadsRefusal() {
    if (globalThis.crossOriginIsolated !== true) {
        return globalThis.crossOriginIsolated === undefined
            ? "isolationUnsupported"
            : "notIsolated";
    }
    try {
        new MessageChannel().port1.postMessage(new SharedArrayBuffer(1));
    }
    catch {
        return "noSharedMemory";
    }
    if (typeof WebAssembly !== "object" || !WebAssembly.validate(threadsProbe)) {
        return "noWasmThreads";
    }
    return null;
}
/**
 * @internal A copy of `options`, as plain strings, which is what the runtime
 * is given.
 */
const cloudOptions = (options) => ({
    url: String(options.url),
    namespace: String(options.namespace),
    ...(options.signInUrl ? { signInUrl: String(options.signInUrl) } : {}),
});
// Whole bytes that fit in a uint32; 0 keeps the runtime's default.
const responseBytesOption = (value) => typeof value === "number" && value > 0
    ? Math.min(Math.max(Math.floor(value), 1), 0xffffffff)
    : 0;
const hostPattern = /^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)*$/;
// Warns about allowedHosts entries that never match, or match a whole
// top-level domain.
const checkAllowedHosts = (hosts) => {
    for (const entry of hosts) {
        const given = String(entry).trim().toLowerCase();
        if (given === "*") {
            continue;
        }
        // A trailing dot names the same host, but "*." is not "*".
        const host = given.replace(/\.$/, "");
        if (!hostPattern.test(host)) {
            console.warn(`[Rive] allowedHosts entry "${entry}" never matches. Use a host name ` +
                `("api.example.com"), "*.example.com" or "*".`);
        }
        else if (host.startsWith("*.") && !host.includes(".", 2)) {
            console.warn(`[Rive] allowedHosts entry "${entry}" allows every host under a ` +
                `top-level domain.`);
        }
    }
};
// Warns about a proxy on this page's own origin, where the iframe's sandbox
// keeps nothing apart from the page.
const checkProxyUrl = (proxyUrl) => {
    let origin;
    try {
        origin = new URL(proxyUrl, document.baseURI).origin;
    }
    catch {
        return;
    }
    if (origin === location.origin) {
        console.warn(`[Rive] proxyUrl "${proxyUrl}" is on this page's origin, so the proxy ` +
            `is not isolated from it. Host it on a separate domain.`);
    }
};
// Runtime singleton; use getInstance to provide a callback that returns the
// Rive runtime
class RuntimeLoader {
    // Class is never instantiated
    constructor() { }
    // Rejects all pending awaitInstance() promises and resets loading state so
    // the next call to getInstance() / awaitInstance() can retry with a new URL.
    static notifyError(error) {
        RuntimeLoader.isLoading = false;
        // The retry decides again, so the answer follows the settings until then.
        if (!RuntimeLoader.triedThreads) {
            RuntimeLoader.threadsOutcome = undefined;
        }
        while (RuntimeLoader.errorCallbackQueue.length > 0) {
            RuntimeLoader.errorCallbackQueue.shift()?.(error);
        }
        RuntimeLoader.callBackQueue = [];
    }
    static setSystemLanguages(languages) {
        RuntimeLoader.systemLanguages = languages;
        RuntimeLoader.applySystemLanguages();
    }
    static applySystemLanguages() {
        const rive = RuntimeLoader.runtime;
        if (!rive) {
            // Applied once it loads.
            return;
        }
        const languages = RuntimeLoader.systemLanguages ??
            (typeof navigator !== "undefined" && navigator.languages
                ? navigator.languages
                : []);
        rive.setSystemLanguages?.([...languages]);
    }
    static loaded(rive) {
        if (RuntimeLoader.enablePerfMarks) {
            performance.mark('rive:wasm-init:end');
            performance.measure('rive:wasm-init', 'rive:wasm-init:start', 'rive:wasm-init:end');
        }
        RuntimeLoader.runtime = rive;
        RuntimeLoader.applyParallelParts();
        RuntimeLoader.applySystemLanguages();
        if (!RuntimeLoader.listeningForLanguageChange &&
            typeof window !== "undefined" &&
            typeof window.addEventListener === "function") {
            RuntimeLoader.listeningForLanguageChange = true;
            window.addEventListener("languagechange", () => {
                if (RuntimeLoader.systemLanguages === null) {
                    RuntimeLoader.applySystemLanguages();
                }
            });
        }
        RuntimeLoader.errorCallbackQueue = [];
        // Before any callback can import a file, so its images reach the worker.
        if (RuntimeLoader.replayWorker) {
            rive.enableReplayWorker?.();
        }
        RuntimeLoader.applyScriptFetch();
        RuntimeLoader.applyCloud();
        // Fire all the callbacks
        while (RuntimeLoader.callBackQueue.length > 0) {
            RuntimeLoader.callBackQueue.shift()?.(RuntimeLoader.runtime);
        }
    }
    // @rive-app/webgpu can't run without a WebGPU adapter, so it says so before
    // downloading its wasm or starting threads.
    static loadRuntime() {
        if (false) {}
        RuntimeLoader.loadRuntimeBuild();
    }
    static findWebGPUAdapter() {
        const gpu = typeof navigator !== "undefined"
            ? navigator.gpu
            : undefined;
        if (!gpu) {
            return Promise.resolve(false);
        }
        return gpu.requestAdapter().then((adapter) => !!adapter, () => false);
    }
    // Loads the runtime, threaded once per page where it can be, and otherwise
    // without threads.
    static loadRuntimeBuild() {
        if (RuntimeLoader.triedThreads) {
            RuntimeLoader.loadUnthreaded();
            return;
        }
        const refusal = RuntimeLoader.decideThreads();
        RuntimeLoader.threadsOutcome = refusal;
        const words = refusal && pageRefusalWords[refusal];
        // A package's or host's choice stays silent, and a retry decides again.
        if (refusal !== null && !words) {
            RuntimeLoader.loadUnthreaded();
            return;
        }
        RuntimeLoader.triedThreads = true;
        if (words) {
            console.warn(`Rive is running without threads: ${words}.`);
            RuntimeLoader.loadUnthreaded();
            return;
        }
        const threadsUrl = RuntimeLoader.wasmThreadsURL;
        if (RuntimeLoader.enablePerfMarks)
            performance.mark('rive:wasm-init:start');
        // Not a catch, which would also take a throw from a callback.
        _rive_threads_mjs__WEBPACK_IMPORTED_MODULE_1___default()({
            locateFile: () => threadsUrl,
            riveXRCompatible: RuntimeLoader.xrCompatible,
        }).then(RuntimeLoader.loaded, (error) => {
            RuntimeLoader.threadsOutcome = "loadFailed";
            console.warn(`Rive is running without threads: the threaded build failed to load (${error?.message ?? error}).`);
            RuntimeLoader.loadUnthreaded();
        });
    }
    // Shared by the loader and threadsRefusal, so the two never disagree.
    static decideThreads() {
        // Other packages bundle an empty module here, which webpack's interop
        // hands over as an object rather than undefined.
        if (typeof (_rive_threads_mjs__WEBPACK_IMPORTED_MODULE_1___default()) !== "function") {
            return "noThreadedBuild";
        }
        if (RuntimeLoader.wasmThreadsURL === null) {
            return "threadsOff";
        }
        // A host's own binary is a build without threads.
        if (RuntimeLoader.wasmBinary !== null) {
            return "wasmBinary";
        }
        return pageThreadsRefusal();
    }
    static loadUnthreaded() {
        // Capture the URL at call time so the catch closure always refers to the
        // URL this particular attempt used, even if wasmURL is mutated for a retry.
        const attemptedUrl = RuntimeLoader.wasmURL;
        const wasmBinary = RuntimeLoader.wasmBinary;
        if (RuntimeLoader.enablePerfMarks)
            performance.mark('rive:wasm-init:start');
        _rive_advanced_mjs__WEBPACK_IMPORTED_MODULE_0__["default"]({
            // Loads Wasm bundle
            locateFile: () => attemptedUrl,
            riveXRCompatible: RuntimeLoader.xrCompatible,
            ...(wasmBinary ? { wasmBinary } : {})
        })
            .then(RuntimeLoader.loaded)
            .catch((error) => {
            // Capture specific error details
            const errorDetails = {
                message: error?.message || "Unknown error",
                type: error?.name || "Error",
                // Some browsers may provide additional WebAssembly-specific details
                wasmError: typeof WebAssembly !== "undefined" &&
                    (error instanceof WebAssembly.CompileError ||
                        error instanceof WebAssembly.RuntimeError),
                originalError: error,
            };
            // Log detailed error for debugging
            console.debug("Rive WASM load error details:", errorDetails);
            // In case the primary URL fails, or the wasm was not supported, try the
            // fallback URL (a rive_fallback.wasm compiled for older architectures).
            // The fallback can be customised or disabled via setWasmFallbackUrl().
            // TODO: (Gordon): preemptively test browser support and load the correct wasm file. Then use the fallback only if the primary fails.
            const fallbackUrl = RuntimeLoader.wasmFallbackURL;
            const alreadyOnFallback = fallbackUrl !== null &&
                attemptedUrl.toLowerCase() === fallbackUrl.toLowerCase();
            if (fallbackUrl !== null && !alreadyOnFallback) {
                console.warn(`Failed to load WASM from ${attemptedUrl} (${errorDetails.message}), trying fallback URL: ${fallbackUrl}`);
                // Clear wasmBinary so the retry actually fetches via locateFile
                // instead of re-using the same (failing) in-memory binary.
                RuntimeLoader.wasmBinary = null;
                RuntimeLoader.setWasmUrl(fallbackUrl);
                RuntimeLoader.loadUnthreaded();
            }
            else {
                // When alreadyOnFallback is true, wasmURL has already been overwritten
                // with the fallback URL, so we can no longer recover the original
                // primary URL here. The primary URL was logged in the earlier warning.
                const triedUrls = alreadyOnFallback
                    ? `the configured WASM URL or its fallback (${fallbackUrl})`
                    : attemptedUrl;
                const errorMessage = [
                    `Could not load Rive WASM file from ${triedUrls}.`,
                    "Possible reasons:",
                    "- Network connection is down",
                    "- WebAssembly is not supported in this environment",
                    "- The WASM file is corrupted or incompatible",
                    "\nError details:",
                    `- Type: ${errorDetails.type}`,
                    `- Message: ${errorDetails.message}`,
                    `- WebAssembly-specific error: ${errorDetails.wasmError}`,
                    "\nTo resolve, you may need to:",
                    "1. Check your network connection",
                    "2. Set a new WASM source via RuntimeLoader.setWasmUrl()",
                    "3. Call RuntimeLoader.awaitInstance() again",
                ].join("\n");
                console.error(errorMessage);
                RuntimeLoader.notifyError(new Error(errorMessage));
            }
        });
    }
    // Provides a runtime instance via a callback
    static getInstance(callback, onError) {
        // If it's not loading, start loading runtime
        if (!RuntimeLoader.isLoading) {
            RuntimeLoader.isLoading = true;
            RuntimeLoader.loadRuntime();
        }
        if (!RuntimeLoader.runtime) {
            RuntimeLoader.callBackQueue.push(callback);
            if (onError) {
                RuntimeLoader.errorCallbackQueue.push(onError);
            }
        }
        else {
            callback(RuntimeLoader.runtime);
        }
    }
    // Provides a runtime instance via a promise; rejects if WASM fails to load.
    static awaitInstance() {
        return new Promise((resolve, reject) => RuntimeLoader.getInstance(resolve, reject));
    }
    /**
     * @internal Resolves once the replay worker's device caps reach the page,
     * so scripts init against them. Null when there is nothing left to wait
     * for, which keeps every later instance's load synchronous.
     */
    static awaitReplayCaps() {
        if (RuntimeLoader.replayCapsArrived) {
            return null;
        }
        const pending = RuntimeLoader.runtime?.awaitReplayCaps?.();
        if (!pending) {
            return null;
        }
        // A worker that never answers must not hold every load back; its caps
        // then bind when the surface does, as before.
        const timeout = new Promise((resolve) => setTimeout(resolve, RuntimeLoader.replayCapsTimeoutMs));
        return Promise.race([pending, timeout]).then(() => {
            RuntimeLoader.replayCapsArrived = true;
        });
    }
    // Manually sets the wasm url
    static setWasmUrl(url) {
        RuntimeLoader.wasmURL = url;
    }
    // Gets the current wasm url
    static getWasmUrl() {
        return RuntimeLoader.wasmURL;
    }
    /**
     * Sets the URL used as a fallback when the primary WASM URL fails to load.
     * Pass `null` to disable the fallback entirely.
     *
     * Defaults to pulling from the jsdelivr CDN.
     */
    static setWasmFallbackUrl(url) {
        RuntimeLoader.wasmFallbackURL = url;
    }
    // Gets the current fallback wasm url (null means fallback is disabled)
    static getWasmFallbackUrl() {
        return RuntimeLoader.wasmFallbackURL;
    }
    /**
     * Sets the URL of the threaded build's wasm, which
     * `@rive-app/webgl2-threads` and `@rive-app/webgpu` load on a cross origin
     * isolated page. Pass
     * `null` to always load the build without threads. Other packages have no
     * threaded build and ignore it.
     *
     * Defaults to pulling from the unpkg CDN.
     */
    static setWasmThreadsUrl(url) {
        RuntimeLoader.wasmThreadsURL = url;
    }
    // Gets the threaded build's wasm url (null means threads are off)
    static getWasmThreadsUrl() {
        return RuntimeLoader.wasmThreadsURL;
    }
    /**
     * @experimental Why this page doesn't run the threaded build, or null when
     * it does. Before load, what the loader would do with the current settings;
     * after, what it did. Never loads or logs.
     */
    static threadsRefusal() {
        return RuntimeLoader.threadsOutcome === undefined
            ? RuntimeLoader.decideThreads()
            : RuntimeLoader.threadsOutcome;
    }
    /**
     * Sets how many parts a script's parallel call gets on a page that runs
     * the threaded build, the page's thread and one worker thread for each
     * other part. 1 turns parallel calls off, and null leaves the runtime's
     * default of one part per core, up to 8. Set it before the first file
     * loads.
     */
    static setParallelParts(parts) {
        RuntimeLoader.parallelParts = parts;
        RuntimeLoader.applyParallelParts();
    }
    // Gets the parts set with setParallelParts (null means the default)
    static getParallelParts() {
        return RuntimeLoader.parallelParts;
    }
    static applyParallelParts() {
        const scripting = RuntimeLoader.runtime?.riveScripting;
        if (scripting) {
            scripting.parallelParts = RuntimeLoader.parallelParts;
        }
    }
    /**
     * @experimental When the threaded build loads, instances with
     * `enableGPUCanvas` hand their canvas to one worker that replays every
     * instance's frames while the page records the next ones. Pass `false`
     * before the runtime loads to keep replay on the page's thread, or `true`
     * to use the worker; a single instance can opt out with
     * `useReplayWorker: false`. Pages where the browser cannot draw on a
     * transferred canvas stay on the page's thread regardless.
     *
     * True by default on `@rive-app/webgl2-threads`, false on
     * `@rive-app/webgpu`.
     */
    static setReplayWorker(enabled) {
        RuntimeLoader.replayWorker = enabled;
    }
    /**
     * @experimental `@rive-app/webgpu` only. Asks for a WebGPU device a WebXR
     * session can show, which `enterXR` needs. Has to be set before the runtime
     * loads, since the device is requested then. An instance or file made with
     * `xr: true` sets it, so call this only when the first one on the page is
     * made without it.
     */
    static setXRCompatible(enabled) {
        RuntimeLoader.xrCompatible = enabled;
    }
    // Gets whether a threaded runtime may replay on a worker
    static getReplayWorker() {
        return RuntimeLoader.replayWorker;
    }
    /**
     * @experimental Lets scripts in Rive files call `fetch()`. Pass `true` or
     * options to enable it for every file on the page, `false` to disable it.
     * Only `@rive-app/webgl2`, `@rive-app/webgl2-threads`, and
     * `@rive-app/webgpu` have it; elsewhere this warns once and does nothing.
     *
     * Enabling it lets any script in any file this page loads send what it
     * can read to the hosts it may reach. Limit them with `allowedHosts`.
     * Scripts can't fetch this page's own host unless `allowedHosts` names it.
     *
     * Each call replaces the previous options, and any option left out goes
     * back to its default (an omitted `allowedHosts` allows every host). To
     * change one option, spread the current ones:
     *
     * ```ts
     * RuntimeLoader.setScriptFetch({
     *   ...RuntimeLoader.getScriptFetch(),
     *   maxResponseBytes: 32 * 1024 * 1024,
     * });
     * ```
     *
     * Disabled by default.
     */
    static setScriptFetch(options) {
        if (options === true) {
            RuntimeLoader.scriptFetch = {};
        }
        else if (options && typeof options === "object") {
            let hosts = options.allowedHosts;
            // Anything else, such as a single host as a string, allows no host
            // rather than falling back to every host.
            if (hosts != null && !Array.isArray(hosts)) {
                console.warn("[Rive] allowedHosts must be an array of host names. Scripts may " +
                    "fetch from no host.");
                hosts = [];
            }
            if (hosts) {
                checkAllowedHosts(hosts);
            }
            if (options.proxyUrl) {
                checkProxyUrl(options.proxyUrl);
            }
            RuntimeLoader.scriptFetch = {
                ...options,
                allowedHosts: hosts?.slice(),
            };
        }
        else {
            RuntimeLoader.scriptFetch = null;
        }
        RuntimeLoader.applyScriptFetch();
    }
    // Gets the script fetch options (null means disabled)
    static getScriptFetch() {
        const options = RuntimeLoader.scriptFetch;
        return options
            ? { ...options, allowedHosts: options.allowedHosts?.slice() }
            : null;
    }
    static applyScriptFetch() {
        const runtime = RuntimeLoader.runtime;
        if (!runtime) {
            return;
        }
        const options = RuntimeLoader.scriptFetch;
        if (!runtime.configureScriptFetch) {
            if (options && !RuntimeLoader.warnedNoScriptFetch) {
                RuntimeLoader.warnedNoScriptFetch = true;
                console.warn("[Rive] Script fetch is only available in @rive-app/webgl2, " +
                    "@rive-app/webgl2-threads, and @rive-app/webgpu. " +
                    "Scripts' fetch() stays disabled.");
            }
            return;
        }
        runtime.configureScriptFetch(options && {
            proxyUrl: options.proxyUrl || null,
            allowedHosts: options.allowedHosts ?? null,
            maxResponseBytes: responseBytesOption(options.maxResponseBytes),
        });
    }
    /**
     * @experimental Lets scripts in Rive files use `rive/cloud`, which talks to
     * a Rive Cloud namespace as this browser's player, or turns it off with
     * `null`. Scripts get no other network access from this: that is
     * {@link RuntimeLoader.setScriptFetch}. Only scripts on the page's main
     * thread can reach Cloud, and only in `@rive-app/webgl2`,
     * `@rive-app/webgl2-threads`, or `@rive-app/webgpu`; elsewhere this warns
     * once and does nothing.
     *
     * The player is a device key made on first use and kept in this origin's
     * IndexedDB, so clearing the site's data makes a new player. The page's
     * origin must be on the namespace's `web.origins` list.
     *
     * Off by default.
     */
    static setCloud(options) {
        // The runtime checks both, as every host's does, and says why it refuses.
        RuntimeLoader.cloud = options ? cloudOptions(options) : null;
        RuntimeLoader.applyCloud();
    }
    /**
     * @internal Adds the endpoint a file's `cloud` option names, for that file
     * to own: the id to import it with, or 0 for the page's. Warns when the
     * runtime refuses it or has no Rive Cloud.
     */
    static addFileCloud(runtime, cloud) {
        if (!cloud) {
            return 0;
        }
        if (!runtime.addScriptCloud) {
            RuntimeLoader.warnNoCloud();
            return 0;
        }
        const added = runtime.addScriptCloud(cloudOptions(cloud));
        if (added.refused) {
            console.warn(`[Rive] cloud: ${added.refused}. This file's rive/cloud calls fail.`);
        }
        return added.id;
    }
    // Gets the Cloud options (null means off)
    static getCloud() {
        return RuntimeLoader.cloud && { ...RuntimeLoader.cloud };
    }
    static warnNoCloud() {
        if (!RuntimeLoader.warnedNoCloud) {
            RuntimeLoader.warnedNoCloud = true;
            console.warn("[Rive] Rive Cloud is only available in @rive-app/webgl2, " +
                "@rive-app/webgl2-threads, and @rive-app/webgpu. " +
                "Scripts' rive/cloud calls fail.");
        }
    }
    static applyCloud() {
        const runtime = RuntimeLoader.runtime;
        if (!runtime) {
            return;
        }
        if (!runtime.configureScriptCloud) {
            if (RuntimeLoader.cloud) {
                RuntimeLoader.warnNoCloud();
            }
            return;
        }
        const refused = runtime.configureScriptCloud(RuntimeLoader.cloud);
        if (refused) {
            console.warn(`[Rive] setCloud: ${refused}. Scripts' rive/cloud calls fail.`);
        }
    }
    // Manually sets the wasm binary or clears it with null
    static setWasmBinary(value) {
        if ((value instanceof ArrayBuffer) || value === null) {
            RuntimeLoader.wasmBinary = value;
            return;
        }
        console.error("setWasmBinary expects an ArrayBuffer or null");
    }
    // Gets the current wasm build as ArrayBuffer or null
    static getWasmBinary() {
        return RuntimeLoader.wasmBinary;
    }
}
// Flag to indicate that loading has started/completed
RuntimeLoader.isLoading = false;
// List of callbacks for the runtime that come in while loading
RuntimeLoader.callBackQueue = [];
// Path to the Wasm file; default path works for testing only;
// if embedded wasm is used then this is never used.
RuntimeLoader.wasmURL = `https://unpkg.com/${package_json__WEBPACK_IMPORTED_MODULE_2__.name}@${package_json__WEBPACK_IMPORTED_MODULE_2__.version}/rive.wasm`;
// Fallback WASM URL tried when the primary URL fails. Set to null to disable
// the fallback entirely. Defaults to pulling from the jsdelivr CDN, in the
// packages that ship one.
RuntimeLoader.wasmFallbackURL = package_json__WEBPACK_IMPORTED_MODULE_2__.files?.includes("rive_fallback.wasm")
    ? `https://cdn.jsdelivr.net/npm/${package_json__WEBPACK_IMPORTED_MODULE_2__.name}@${package_json__WEBPACK_IMPORTED_MODULE_2__.version}/rive_fallback.wasm`
    : null;
RuntimeLoader.wasmBinary = null;
// The threaded build's wasm, tried first on a page that can run it. Null
// in packages without one, or to stay on the build without threads.
RuntimeLoader.wasmThreadsURL = typeof (_rive_threads_mjs__WEBPACK_IMPORTED_MODULE_1___default()) === "function"
    ? `https://unpkg.com/${package_json__WEBPACK_IMPORTED_MODULE_2__.name}@${package_json__WEBPACK_IMPORTED_MODULE_2__.version}/rive_threads.wasm`
    : null;
RuntimeLoader.triedThreads = false;
// The parts a script's parallel call gets on the threaded build, or null
// for the runtime's default.
RuntimeLoader.parallelParts = null;
// Whether a threaded runtime replays deferred frames on a worker.
// @rive-app/webgpu replays on the page unless the page turns it on.
RuntimeLoader.replayWorker = !( true && false);
// Whether the WebGPU device is asked for as one a WebXR session can show.
RuntimeLoader.xrCompatible = false;
RuntimeLoader.replayCapsArrived = false;
RuntimeLoader.replayCapsTimeoutMs = 2000;
// Script fetch options, or null while disabled.
RuntimeLoader.scriptFetch = null;
RuntimeLoader.warnedNoScriptFetch = false;
// Where scripts' rive/cloud calls go, or null while they are off.
RuntimeLoader.cloud = null;
RuntimeLoader.warnedNoCloud = false;
// Error callbacks enqueued from .getInstance()
RuntimeLoader.errorCallbackQueue = [];
/**
 * When true, performance.mark / performance.measure entries are emitted for
 * WASM initialization.
 */
RuntimeLoader.enablePerfMarks = false;
// The languages text without one of its own shapes and falls back with,
// most preferred first. Null follows navigator.languages, including when
// the browser's change. See RiveFont.setSystemLanguages.
RuntimeLoader.systemLanguages = null;
RuntimeLoader.listeningForLanguageChange = false;


/***/ }),
/* 6 */
/***/ ((__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
var Rive=(()=>{var _scriptName=globalThis.document?.currentScript?.src;return async function(moduleArg={}){var moduleRtn;var G=moduleArg,ra=!!globalThis.window,wa=!!globalThis.WorkerGlobalScope;
function Da(){let h=null,k=null;const q=(D,I,E)=>{const L=D?-1:1;let R=0,Y=0,aa=new Map;const W=qa=>{const fa=aa;Y=R=0;aa=new Map;fa.forEach(za=>{try{za(qa)}catch(Ja){console.error(Ja)}});this.xc();h&&h.Ld(D)};return{add:qa=>{R||=I(W);const fa=++Y;aa.set(fa,qa);return L*fa},remove:qa=>{aa.delete(L*qa);R&&0==aa.size&&(E(R),R=0)}}},y=q(!1,D=>requestAnimationFrame(D),D=>cancelAnimationFrame(D)),C=q(!0,D=>null.request(D),D=>null.cancel(D));this.requestAnimationFrame=function(D){return y.add(D)};this.cancelAnimationFrame=
function(D){(0>D?C:y).remove(D)};this.Gd=function(D){k&&(document.body.remove(k),k=null);D||(k=document.createElement("div"),k.style.backgroundColor="black",k.style.position="fixed",k.style.right=0,k.style.top=0,k.style.color="white",k.style.padding="4px",k.innerHTML="RIVE FPS",D=function(I){k.innerHTML="RIVE FPS "+I.toFixed(1)},document.body.appendChild(k));h=new function(){let I=[0,0],E=0;this.Ld=function(L){const R=performance.now();E?(++I[L?1:0],L=R-E,1E3<L&&(D(1E3*Math.max(I[0],I[1])/L),E=0)):
(E=R,I=[0,0])}}};this.Dd=function(){k&&(document.body.remove(k),k=null);h=null};this.xc=function(){}}function Ga(){console.assert(!0);const h=new Map;let k=-Infinity;this.push=function(q){q=q+255>>8;h.has(q)&&clearTimeout(h.get(q));h.set(q,setTimeout(function(){h.delete(q);0==h.length?k=-Infinity:q==k&&(k=Math.max(...h.keys()),console.assert(k<q))},1E3));k=Math.max(q,k);return k<<8}}
function Ka(h){return function(){h();const k=G.riveScripting;if(k)for(const q of k.frameBoundary())console.warn(q)}}const Na=new Map;G.finishImageDecode=function(h,k){const q=Na.get(h);q&&(Na.delete(h),q(!!k))};const Ua=G.onRuntimeInitialized;
G.onRuntimeInitialized=function(){function h(){G.onAssetChange&&G.onAssetChange()}Ua&&Ua();G.startFileScripts=function(E){const L=G.riveScripting;return E&&L&&E.startScripts?L.prepare().then(function(){E.startScripts();return E}):Promise.resolve(E)};let k=G.decodeAudio;G.decodeAudio=function(E,L,R=null){E=k(E,R??null);L(E)};let q=G.decodeFont;G.decodeFont=function(E,L,R=null){E=q(E,R??null);L(E)};const y=G.FileAsset.prototype.decode;G.FileAsset.prototype.decode=function(E,L){E=y.call(this,E,L??null);
h();return E};[["ImageAsset","setRenderImage"],["FontAsset","setFont"],["AudioAsset","setAudioSource"]].forEach(function([E,L]){if(G[E]){E=G[E].prototype;var R=E[L];E[L]=function(Y){R.call(this,Y);h()}}});let C=G.setFallbackFontCb;G.setFallbackFontCallback="function"===typeof C?function(E){C(E);h()}:function(){console.warn("Module.setFallbackFontCallback called, but text support is not enabled in this build.")};"function"!==typeof G.setSystemLanguages&&(G.setSystemLanguages=function(){});const D=
G.FileAssetLoader;G.ptrToAsset=E=>{let L=G.ptrToFileAsset(E);return L.isImage?G.ptrToImageAsset(E):L.isFont?G.ptrToFontAsset(E):L.isAudio?G.ptrToAudioAsset(E):L};G.CustomFileAssetLoader=D.extend("CustomFileAssetLoader",{__construct:function({loadContents:E}){this.__parent.__construct.call(this);this.gd=E},loadContents:function(E,L){E=G.ptrToAsset(E);return this.gd(E,L)}});G.CDNFileAssetLoader=D.extend("CDNFileAssetLoader",{__construct:function(E){this.__parent.__construct.call(this);this.ld=E??null},
loadContents:function(E){let L=G.ptrToAsset(E);E=L.cdnUuid;if(""===E)return!1;const R=this.ld??null;(function(Y,aa){var W=new XMLHttpRequest;W.responseType="arraybuffer";W.onreadystatechange=function(){4==W.readyState&&200==W.status&&aa(W)};W.open("GET",Y,!0);W.send(null)})(L.cdnBaseUrl+"/"+E,Y=>{L.decode(new Uint8Array(Y.response),R)});return!0}});G.FallbackFileAssetLoader=D.extend("FallbackFileAssetLoader",{__construct:function(){this.__parent.__construct.call(this);this.tc=[]},addLoader:function(E){this.tc.push(E)},
loadContents:function(E,L){for(let R of this.tc)if(R.loadContents(E,L))return!0;return!1}});let I=G.computeAlignment;G.computeAlignment=function(E,L,R,Y,aa=1){return I.call(this,E,L,R,Y,aa)}};
(function(){function h(p,a,e=null){const c=p.ud,m=p.La,n=p.Ka,u=p.Ya??{i:!1};let g=null;const b=()=>{const z=a().buffer;if(null===g||g.buffer!==z)g=new Uint8Array(z);return g},d=(z,w)=>{if(0>w||(z>>>0)+w>b().length)throw new RangeError("module range out of bounds");z=4096<w?p.Jb(w):p.kb(w);if(0===z)throw Error(`could not stage ${w} bytes for the host`);return z},f=(z,w)=>{const r=d(z,w);z>>>=0;p.ha().set(g.subarray(z,z+w),r);u.i&&(u.Wa+=w);return r},l=(z,w)=>{0!==z&&4096<w&&p.ua(z)},v=(z,w,r)=>{0!==
r&&(b().set(p.ha().subarray(z,z+r),w>>>0),u.i&&(u.Ua+=r))},F=(z,w)=>z>>>0<=w?z>>>0:0,P=(z,w)=>{const r=C(a().buffer,z),x=m();let t=0;try{t=f(z,r),w(t,r)}finally{l(t,r),n(x)}},X=z=>w=>P(w,(r,x)=>c.wg(z,r,x));return{env:{seed:()=>Date.now()*Math.random(),emscripten_get_now:()=>performance.now(),emscripten_date_now:()=>Date.now(),trace:(z,w,r,x,t,B,K)=>P(z,(S,ea)=>c.Um(S,ea,w,r,x,t,B,K)),"console.caller":()=>{},"console.log":X(0),"console.debug":X(0),"console.info":X(0),"console.warn":X(0),"console.error":X(0),
"console.time":X(1),"console.timeLog":X(2),"console.timeEnd":X(3)},rive_rt_v1:(null===e||"rive_rt_v1"===e)&&{log:(z,w,r)=>{const x=m();let t=0;try{t=f(w,r),c.Kl(z,t,r)}finally{l(t,r),n(x)}},mark_needs_update:c.Ll,budget_exceeded:c.El,error:(z,w)=>{const r=m();let x=0;try{x=f(z,w),c.Il(x,w)}finally{l(x,w),n(r)}},now:()=>performance.now(),date_now:()=>Date.now(),random:()=>crypto.getRandomValues(new Uint32Array(1))[0],features:()=>63,debug_enter:c.Fl,debug_line:c.Hl,debug_leave:c.Gl,utc_offset:c.Ml,
is_dst:c.Jl,zone_name:(z,w,r)=>{const x=m();let t=0;try{t=f(w,r);const B=c.Nl(z,t,r);v(t,w,r);return B}finally{l(t,r),n(x)}},arg:(z,w,r,x)=>{const t=m();let B=0,K=0;try{B=f(z,w);K=f(r,x);const S=c.Dl(B,w,K,x);v(K,r,x);return S}finally{l(K,x),l(B,w),n(t)}},release_pages:()=>{}},rive_data_v1:(null===e||"rive_data_v1"===e)&&{view_model:c.Ah,root_view_model:c.uh,global_view_model:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.Yg(z,t,r)}finally{l(t,r),n(x)}},global_view_model_names:(z,w,r)=>{const x=
m();let t=0;try{t=f(w,r);const B=c.Zg(z,t,r);v(t,w,r);return B}finally{l(t,r),n(x)}},context:c.Lg,context_parent:c.Og,context_view_model:c.Qg,context_release:c.Pg,context_equal:c.Mg,context_identity:c.Ng,has_view_model:(z,w)=>{const r=m();let x=0;try{return x=f(z,w),c.$g(x,w)}finally{l(x,w),n(r)}},new_view_model:(z,w,r,x)=>{const t=m();let B=0,K=0;try{return B=f(z,w),K=f(r,x),c.oh(B,w,K,x)}finally{l(K,x),l(B,w),n(t)}},vmi_release:c.Qh,vmi_number:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.Oh(z,
t,r)}finally{l(t,r),n(x)}},vmi_boolean:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.Fh(z,t,r)}finally{l(t,r),n(x)}},vmi_string:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.Rh(z,t,r)}finally{l(t,r),n(x)}},vmi_trigger:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.Th(z,t,r)}finally{l(t,r),n(x)}},vmi_color:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.Gh(z,t,r)}finally{l(t,r),n(x)}},vmi_view_model:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.Uh(z,t,r)}finally{l(t,r),n(x)}},
vmi_property:(z,w,r,x,t)=>{const B=m();let K=0,S=0;try{K=f(w,r);S=f(x,4*t);const ea=c.Ph(z,K,r,S,t);v(S,x,4*t);return ea}finally{l(S,4*t),l(K,r),n(B)}},vmi_instance:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.Mh(z,t,r)}finally{l(t,r),n(x)}},vmi_symbol_index:c.Sh,vmi_equal:c.Ih,vmi_identity:c.Kh,view_model_get:c.Bh,vmi_list:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.Nh(z,t,r)}finally{l(t,r),n(x)}},vmi_enum:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.Hh(z,t,r)}finally{l(t,r),
n(x)}},vmi_image:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.Lh(z,t,r)}finally{l(t,r),n(x)}},vmi_font:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.Jh(z,t,r)}finally{l(t,r),n(x)}},vmi_blob:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.Eh(z,t,r)}finally{l(t,r),n(x)}},vmi_artboard:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.Dh(z,t,r)}finally{l(t,r),n(x)}},image_get:c.ah,image_set:c.bh,font_get:c.Vg,font_set:c.Xg,font_release:c.Wg,blob_present:c.Dg,blob_get:(z,w,r)=>{const x=
m();let t=0;try{t=f(w,r);const B=c.Bg(z,t,r);v(t,w,r);return B}finally{l(t,r),n(x)}},blob_read:(z,w,r,x)=>{const t=m();let B=0;try{B=d(r,x);const K=c.Eg(z,w,B,x);v(B,r,F(K,x));return K}finally{l(B,x),n(t)}},blob_name:(z,w,r)=>{const x=m();let t=0;try{t=f(w,r);const B=c.Cg(z,t,r);v(t,w,r);return B}finally{l(t,r),n(x)}},blob_set:(z,w,r)=>{const x=m();let t=0;try{t=f(w,r),c.Gg(z,t,r)}finally{l(t,r),n(x)}},blob_clear:c.Ag,blob_seen:c.Fg,blob_changed:c.zg,artboard_get:c.xg,artboard_set:c.yg,enum_get:(z,
w,r)=>{const x=m();let t=0;try{t=f(w,r);const B=c.Sg(z,t,r);v(t,w,r);return B}finally{l(t,r),n(x)}},enum_set:(z,w,r)=>{const x=m();let t=0;try{t=f(w,r),c.Tg(z,t,r)}finally{l(t,r),n(x)}},enum_values:(z,w,r)=>{const x=m();let t=0;try{t=f(w,r);const B=c.Ug(z,t,r);v(t,w,r);return B}finally{l(t,r),n(x)}},prop_release:c.th,prop_equal:c.rh,prop_identity:c.sh,trigger_fire:c.yh,list_length:c.gh,list_push:c.ih,list_pop:c.hh,list_shift:c.mh,list_clear:c.dh,list_swap:c.nh,list_insert:c.fh,list_remove:c.jh,list_remove_at:c.lh,
list_remove_all_of:c.kh,list_get:c.eh,view_model_set:c.Ch,color_get:c.Jg,color_set:c.Kg,number_get:c.ph,number_set:c.qh,boolean_get:c.Hg,boolean_set:c.Ig,string_get:(z,w,r)=>{const x=m();let t=0;try{t=f(w,r);const B=c.wh(z,t,r);v(t,w,r);return B}finally{l(t,r),n(x)}},string_changed:c.vh,string_set:(z,w,r)=>{const x=m();let t=0;try{t=f(w,r),c.xh(z,t,r)}finally{l(t,r),n(x)}},watch:c.Vh,unwatch:c.zh,convert_result:(z,w,r,x,t,B)=>{const K=m();let S=0;try{S=f(t,B),c.Rg(z,w,r,x,S,B)}finally{l(S,B),n(K)}}},
rive_artboard_v1:(null===e||"rive_artboard_v1"===e)&&{release:c.nf,advance:c.qe,update:c.uf,draw:c.ze,xr_draw:c.wf,xr_session_changed:c.xf,instance:c.Me,data:c.ye,width:c.vf,height:c.Je,set_width:c.sf,set_height:c.rf,frame_origin:c.Ge,set_frame_origin:c.qf,bounds:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r),c.we(z,t,r),v(t,w,4*r)}finally{l(t,4*r),n(x)}},pointer_event:c.lf,scroll_event:c.pf,gamepad_event:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.He(z,t,r)}finally{l(t,r),n(x)}},keyboard_event:c.Ne,
text_event:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.tf(z,t,r)}finally{l(t,r),n(x)}},lane:c.Oe,global_view_model:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.Ie(z,t,r)}finally{l(t,r),n(x)}},animation:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.re(z,t,r)}finally{l(t,r),n(x)}},animation_release:c.ue,animation_duration:c.te,animation_advance:c.se,animation_set_time:c.ve,add_to_path:c.pe,node:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.Pe(z,t,r)}finally{l(t,r),n(x)}},
node_release:c.bf,node_transform:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r),c.hf(z,t,r),v(t,w,4*r)}finally{l(t,4*r),n(x)}},node_set:c.df,node_world_transform:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r),c.kf(z,t,r),v(t,w,4*r)}finally{l(t,4*r),n(x)}},node_set_world_transform:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r),c.ef(z,t,r)}finally{l(t,4*r),n(x)}},node_decompose:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r),c.Te(z,t,r)}finally{l(t,4*r),n(x)}},node_path_verbs:(z,w,r)=>{const x=m();let t=0;try{t=
f(w,r);const B=c.$e(z,t,r);v(t,w,r);return B}finally{l(t,r),n(x)}},node_path_points:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r);const B=c.Ze(z,t,r);v(t,w,4*r);return B}finally{l(t,4*r),n(x)}},node_paint:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r);const B=c.Xe(z,t,r);v(t,w,4*r);return B}finally{l(t,4*r),n(x)}},node_children:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r);const B=c.Se(z,t,r);v(t,w,4*r);return B}finally{l(t,4*r),n(x)}},node_parent:c.Ye,property_key:(z,w,r)=>{const x=m();let t=0;try{return t=
f(w,r),c.mf(z,t,r)}finally{l(t,r),n(x)}},draw_visit:c.Be,draw_modulated:c.Ae,drawable_draw:c.Ce,drawable_value:(z,w,r,x)=>{const t=m();let B=0;try{B=f(r,4*x);const K=c.Fe(z,w,B,x);v(B,r,4*x);return K}finally{l(B,4*x),n(t)}},drawable_string:(z,w,r,x)=>{const t=m();let B=0;try{B=f(r,x);const K=c.Ee(z,w,B,x);v(B,r,x);return K}finally{l(B,x),n(t)}},drawable_properties:(z,w,r)=>{const x=m();let t=0;try{t=f(w,r);const B=c.De(z,t,r);v(t,w,r);return B}finally{l(t,r),n(x)}},node_ref:c.af,node_live:c.Ve,host_artboard:c.Ke,
host_node:c.Le,node_name:(z,w,r)=>{const x=m();let t=0;try{t=d(w,r);const B=c.We(z,t,r);v(t,w,F(B,r));return B}finally{l(t,r),n(x)}},node_find:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.Ue(z,t,r)}finally{l(t,r),n(x)}},node_artboard_metrics:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r),c.Qe(z,t,r),v(t,w,4*r)}finally{l(t,4*r),n(x)}},node_bounds:(z,w,r,x)=>{const t=m();let B=0;try{B=f(r,4*x),c.Re(z,w,B,x),v(B,r,4*x)}finally{l(B,4*x),n(t)}},context_property_key:(z,w,r)=>{const x=m();let t=0;try{return t=
f(w,r),c.xe(z,t,r)}finally{l(t,r),n(x)}},node_script:c.cf,node_value:(z,w,r,x)=>{const t=m();let B=0;try{B=f(r,4*x);const K=c.jf(z,w,B,x);v(B,r,4*x);return K}finally{l(B,4*x),n(t)}},node_string:(z,w,r,x)=>{const t=m();let B=0;try{B=f(r,x);const K=c.gf(z,w,B,x);v(B,r,x);return K}finally{l(B,x),n(t)}},node_shape_paint:(z,w,r,x)=>{const t=m();let B=0;try{B=f(r,4*x);const K=c.ff(z,w,B,x);v(B,r,4*x);return K}finally{l(B,4*x),n(t)}}},rive_audio_v1:(null===e||"rive_audio_v1"===e)&&{source:(z,w,r)=>{const x=
m();let t=0;try{return t=f(w,r),c.Sf(z,t,r)}finally{l(t,r),n(x)}},source_release:c.Vf,source_duration:c.Uf,source_sample_rate:c.Wf,source_channels:c.Tf,source_to_blob:c.Xf,stream:c.Yf,stream_ring:c.bg,stream_seeks:c.eg,stream_channels:c.Zf,stream_sample_rate:c.cg,stream_seek_frame:c.dg,stream_set_loop:c.fg,stream_ended:c.$f,stream_release:c.ag,play:c.yf,play_at_time:c.Af,play_in_time:c.Cf,play_at_frame:c.zf,play_in_frame:c.Bf,time:c.gg,time_frame:c.hg,sample_rate:c.Ff,processor_sample_rate:c.Ef,processor_channels:c.Df,
sound_release:c.Jf,sound_play:c.If,sound_pause:c.Hf,sound_resume:c.Kf,sound_stop:c.Of,sound_seek:c.Lf,sound_seek_frame:c.Mf,sound_completed:c.Gf,sound_time:c.Pf,sound_time_frame:c.Qf,sound_volume:c.Rf,sound_set_volume:c.Nf},rive_path_v1:(null===e||"rive_path_v1"===e)&&{"new":c.ol,update:(z,w,r,x,t,B)=>{const K=m();let S=0,ea=0;try{S=f(w,r),ea=f(x,4*t),c.rl(z,S,r,ea,t,B)}finally{l(ea,4*t),l(S,r),n(K)}},release:c.ql,add:c.ml,verbs:(z,w,r)=>{const x=m();let t=0;try{t=f(w,r);const B=c.sl(z,t,r);v(t,w,
r);return B}finally{l(t,r),n(x)}},points:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r);const B=c.pl(z,t,r);v(t,w,4*r);return B}finally{l(t,4*r),n(x)}},effect_result:(z,w,r,x)=>{const t=m();let B=0,K=0;try{B=f(z,w),K=f(r,4*x),c.nl(B,w,K,x)}finally{l(K,4*x),l(B,w),n(t)}}},rive_measure_v1:(null===e||"rive_measure_v1"===e)&&{path_new:(z,w,r,x)=>{const t=m();let B=0,K=0;try{return B=f(z,w),K=f(r,4*x),c.Lk(B,w,K,x)}finally{l(K,4*x),l(B,w),n(t)}},contours_new:(z,w,r,x)=>{const t=m();let B=0,K=0;try{return B=
f(z,w),K=f(r,4*x),c.Gk(B,w,K,x)}finally{l(K,4*x),l(B,w),n(t)}},contour_next:c.Fk,length:c.Kk,is_closed:c.Jk,pos_tan:(z,w,r,x)=>{const t=m();let B=0;try{B=f(r,4*x),c.Mk(z,w,B,x),v(B,r,4*x)}finally{l(B,4*x),n(t)}},warp:(z,w,r,x,t)=>{const B=m();let K=0;try{K=f(x,4*t),c.Ok(z,w,r,K,t),v(K,x,4*t)}finally{l(K,4*t),n(B)}},extract:c.Hk,extract_read:(z,w,r,x,t)=>{const B=m();let K=0,S=0;try{K=f(w,r);S=f(x,4*t);const ea=c.Ik(z,K,r,S,t);v(K,w,r);v(S,x,4*t);return ea}finally{l(S,4*t),l(K,r),n(B)}},release:c.Nk},
rive_paint_v1:(null===e||"rive_paint_v1"===e)&&{"new":c.el,release:c.fl,style:c.il,color:c.bl,thickness:c.jl,join:c.dl,cap:c.al,blend_mode:c.$k,feather:c.cl,shader:c.gl,shader_transform:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r),c.hl(z,t,r)}finally{l(t,4*r),n(x)}}},rive_canvas_v1:(null===e||"rive_canvas_v1"===e)&&{"new":c.sg,release:c.tg,width:c.vg,height:c.qg,resize:c.ug,image:c.rg,begin_frame:c.og,end_frame:c.pg},rive_gpu_v1:(null===e||"rive_gpu_v1"===e)&&{features:(z,w)=>{const r=m();let x=0;
try{x=f(z,4*w);const t=c.xj(x,w);v(x,z,4*w);return t}finally{l(x,4*w),n(r)}},canvas_new:c.pj,canvas_release:c.qj,canvas_color_view:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r);const B=c.nj(z,t,r);v(t,w,4*r);return B}finally{l(t,4*r),n(x)}},canvas_image:c.oj,canvas_resize:(z,w,r,x,t)=>{const B=m();let K=0;try{K=f(x,4*t);const S=c.rj(z,w,r,K,t);v(K,x,4*t);return S}finally{l(K,4*t),n(B)}},target_view:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r);const B=c.$j(z,t,r);v(t,w,4*r);return B}finally{l(t,4*r),
n(x)}},pass_begin:(z,w,r,x)=>{const t=m();let B=0,K=0;try{return B=f(z,w),K=f(r,x),c.Bj(B,w,K,x)}finally{l(K,x),l(B,w),n(t)}},pass_set_pipeline:c.Kj,pass_set_vertex_buffer:c.Nj,pass_set_index_buffer:c.Jj,pass_set_bind_group:(z,w,r,x,t)=>{const B=m();let K=0;try{K=f(x,t),c.Hj(z,w,r,K,t)}finally{l(K,t),n(B)}},pass_set_viewport:c.Oj,pass_set_scissor:c.Lj,pass_set_stencil_reference:c.Mj,pass_set_blend_color:c.Ij,pass_draw:c.Cj,pass_draw_indexed:c.Dj,pass_finish:c.Fj,pass_release:c.Gj,image_view:c.yj,
buffer_new:(z,w,r,x,t)=>{const B=m();let K=0;try{return K=f(x,t),c.hj(z,w,r,K,t)}finally{l(K,t),n(B)}},buffer_update:(z,w,r,x)=>{const t=m();let B=0;try{B=f(r,x),c.lj(z,w,B,x)}finally{l(B,x),n(t)}},buffer_update_blob:c.mj,buffer_new_blob:c.ij,buffer_release:c.kj,texture_new:(z,w)=>{const r=m();let x=0;try{return x=f(z,w),c.ck(x,w)}finally{l(x,w),n(r)}},texture_upload:(z,w,r,x,t)=>{const B=m();let K=0,S=0;try{K=f(w,r),S=f(x,t),c.ek(z,K,r,S,t)}finally{l(S,t),l(K,r),n(B)}},texture_release:c.dk,sampler_new:(z,
w)=>{const r=m();let x=0;try{return x=f(z,w),c.Rj(x,w)}finally{l(x,w),n(r)}},sampler_release:c.Sj,texture_view_new:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.fk(z,t,r)}finally{l(t,r),n(x)}},texture_view_release:c.gk,shader_target:c.Zj,shader_asset_bytes:(z,w,r,x,t)=>{const B=m();let K=0,S=0;try{K=f(w,r);S=f(x,t);const ea=c.Tj(z,K,r,S,t);v(S,x,t);return ea}finally{l(S,t),l(K,r),n(B)}},shader_asset_id:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.Uj(z,t,r)}finally{l(t,r),n(x)}},shader_asset_version:(z,
w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.Vj(z,t,r)}finally{l(t,r),n(x)}},shader_module_from_asset:(z,w,r,x)=>{const t=m();let B=0;try{return B=f(w,r),c.Wj(z,B,r,x)}finally{l(B,r),n(t)}},shader_module_from_rstb:(z,w,r,x)=>{const t=m();let B=0;try{return B=f(z,w),c.Xj(B,w,r,x)}finally{l(B,w),n(t)}},shader_module_release:c.Yj,bind_group_layout_new:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.bj(z,t,r)}finally{l(t,r),n(x)}},bind_group_layout_release:c.cj,bind_group_layout_from_shader:(z,
w,r,x)=>{const t=m();let B=0;try{return B=f(r,4*x),c.$i(z,w,B,x)}finally{l(B,4*x),n(t)}},bind_group_layout_from_shaders:(z,w,r,x,t)=>{const B=m();let K=0;try{return K=f(x,4*t),c.aj(z,w,r,K,t)}finally{l(K,4*t),n(B)}},bind_group_layout_from_entries:(z,w,r,x,t,B,K)=>{const S=m();let ea=0,ya=0;try{return ea=f(w,r),ya=f(t,B),c.Zi(z,ea,r,x,ya,B,K)}finally{l(ya,B),l(ea,r),n(S)}},bind_group_new:(z,w,r,x,t,B,K)=>{const S=m();let ea=0,ya=0,La=0;try{return ea=f(w,r),ya=f(x,t),La=f(B,K),c.dj(z,ea,r,ya,t,La,K)}finally{l(La,
K),l(ya,t),l(ea,r),n(S)}},bind_group_release:c.fj,pipeline_new:(z,w,r,x)=>{const t=m();let B=0,K=0;try{return B=f(z,w),K=f(r,x),c.Pj(B,w,K,x)}finally{l(K,x),l(B,w),n(t)}},pipeline_release:c.Qj,bind_group_layout_from_compute_entry:(z,w,r,x)=>{const t=m();let B=0;try{return B=f(w,r),c.Yi(z,B,r,x)}finally{l(B,r),n(t)}},bind_group_new_v2:(z,w,r,x)=>{const t=m();let B=0,K=0;try{return B=f(z,w),K=f(r,x),c.ej(B,w,K,x)}finally{l(K,x),l(B,w),n(t)}},compute_pipeline_new:(z,w,r,x,t,B,K)=>{const S=m();let ea=
0,ya=0,La=0;try{return ea=f(w,r),ya=f(x,4*t),La=f(B,K),c.wj(z,ea,r,ya,t,La,K)}finally{l(La,K),l(ya,4*t),l(ea,r),n(S)}},compute_pass_begin:(z,w)=>{const r=m();let x=0;try{return x=f(z,w),c.sj(x,w)}finally{l(x,w),n(r)}},compute_pass_set_pipeline:c.vj,compute_pass_dispatch:c.tj,pass_draw_indirect:c.Ej,compute_pass_dispatch_indirect:c.uj,texture_copy:(z,w,r,x)=>{const t=m();let B=0;try{B=f(r,x),c.ak(z,w,B,x)}finally{l(B,x),n(t)}},texture_copy_to_buffer:(z,w,r,x)=>{const t=m();let B=0;try{B=f(r,x),c.bk(z,
w,B,x)}finally{l(B,x),n(t)}},buffer_copy:c.gj,buffer_read:c.jj,lost:c.zj,lost_message:(z,w)=>{const r=m();let x=0;try{x=f(z,w);const t=c.Aj(x,w);v(x,z,w);return t}finally{l(x,w),n(r)}}},rive_mat4_v1:(null===e||"rive_mat4_v1"===e)&&{multiply:(z,w,r,x,t,B)=>{const K=m();let S=0,ea=0,ya=0;try{S=f(z,w),ea=f(r,x),ya=f(t,B),c.Ek(S,w,ea,x,ya,B),v(S,z,w)}finally{l(ya,B),l(ea,x),l(S,w),n(K)}},invert:(z,w,r,x)=>{const t=m();let B=0,K=0;try{B=f(z,w);K=f(r,x);const S=c.Dk(B,w,K,x);v(B,z,w);return S}finally{l(K,
x),l(B,w),n(t)}}},rive_buffer_v1:(null===e||"rive_buffer_v1"===e)&&{"new":c.lg,update:(z,w,r)=>{const x=m();let t=0;try{t=f(w,r),c.ng(z,t,r)}finally{l(t,r),n(x)}},release:c.mg},rive_mesh_instances_v1:(null===e||"rive_mesh_instances_v1"===e)&&{"new":c.Pk,resize:c.Rk,update:(z,w,r,x)=>{const t=m();let B=0;try{B=f(r,x),c.Sk(z,w,B,x)}finally{l(B,x),n(t)}},release:c.Qk},rive_blob_v1:(null===e||"rive_blob_v1"===e)&&{asset_bytes:(z,w,r,x,t)=>{const B=m();let K=0,S=0;try{K=f(w,r);S=f(x,t);const ea=c.ig(z,
K,r,S,t);v(S,x,t);return ea}finally{l(S,t),l(K,r),n(B)}},asset_read:(z,w,r,x,t,B)=>{const K=m();let S=0,ea=0;try{S=f(w,r);ea=d(t,B);const ya=c.jg(z,S,r,x,ea,B);v(ea,t,F(ya,B));return ya}finally{l(ea,B),l(S,r),n(K)}},asset_version:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.kg(z,t,r)}finally{l(t,r),n(x)}}},rive_image_v1:(null===e||"rive_image_v1"===e)&&{from_asset:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.jk(z,t,r)}finally{l(t,r),n(x)}},width:c.pk,height:c.lk,release:c.nk,decode:(z,
w,r)=>{const x=m();let t=0;try{return t=f(z,w),c.hk(t,w,r)}finally{l(t,w),n(x)}},decode_cancel:c.ik,load:(z,w)=>{const r=m();let x=0;try{return x=f(z,w),c.mk(x,w)}finally{l(x,w),n(r)}},from_pixels:(z,w,r,x)=>{const t=m();let B=0;try{return B=f(r,x),c.kk(z,w,B,x)}finally{l(B,x),n(t)}}},rive_font_v1:(null===e||"rive_font_v1"===e)&&{from_asset:(z,w,r)=>{const x=m();let t=0;try{return t=f(w,r),c.Pi(z,t,r)}finally{l(t,r),n(x)}},decode:(z,w)=>{const r=m();let x=0;try{return x=f(z,w),c.Ni(x,w)}finally{l(x,
w),n(r)}},release:c.Vi,metrics:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r),c.Ui(z,t,r),v(t,w,4*r)}finally{l(t,4*r),n(x)}},weight:c.Wi,is_italic:c.Ti,axis_count:c.Li,axis:(z,w,r,x)=>{const t=m();let B=0;try{B=f(r,4*x),c.Ki(z,w,B,x),v(B,r,4*x)}finally{l(B,4*x),n(t)}},axis_value:c.Mi,features:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r);const B=c.Oi(z,t,r);v(t,w,4*r);return B}finally{l(t,4*r),n(x)}},has_glyph:c.Si,with_options:(z,w,r,x,t)=>{const B=m();let K=0,S=0;try{return K=f(w,4*r),S=f(x,4*t),c.Xi(z,
K,r,S,t)}finally{l(S,4*t),l(K,4*r),n(B)}},glyph_verbs:(z,w,r,x)=>{const t=m();let B=0;try{B=f(r,x);const K=c.Ri(z,w,B,x);v(B,r,x);return K}finally{l(B,x),n(t)}},glyph_points:(z,w,r,x)=>{const t=m();let B=0;try{B=f(r,4*x);const K=c.Qi(z,w,B,x);v(B,r,4*x);return K}finally{l(B,4*x),n(t)}}},rive_text_v1:(null===e||"rive_text_v1"===e)&&{"new":c.Pm,release:c.Qm,append:(z,w,r,x,t,B,K,S,ea)=>{const ya=m();let La=0;try{La=f(w,r),c.Em(z,La,r,x,t,B,K,S,ea)}finally{l(La,r),n(ya)}},set_marks:c.Tm,clear:c.Hm,layout:(z,
w,r)=>{const x=m();let t=0;try{t=f(w,r),c.Mm(z,t,r)}finally{l(t,r),n(x)}},draw:c.Im,draw_lines:c.Jm,bounds:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r),c.Fm(z,t,r),v(t,w,4*r)}finally{l(t,4*r),n(x)}},length:c.Nm,lines:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r);const B=c.Om(z,t,r);v(t,w,4*r);return B}finally{l(t,4*r),n(x)}},runs:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r);const B=c.Rm(z,t,r);v(t,w,4*r);return B}finally{l(t,4*r),n(x)}},glyphs:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r);const B=c.Km(z,
t,r);v(t,w,4*r);return B}finally{l(t,4*r),n(x)}},hit_test:c.Lm,caret:(z,w,r,x)=>{const t=m();let B=0;try{B=f(r,4*x);const K=c.Gm(z,w,B,x);v(B,r,4*x);return K}finally{l(B,4*x),n(t)}},selection_rects:(z,w,r,x,t)=>{const B=m();let K=0;try{K=f(x,4*t);const S=c.Sm(z,w,r,K,t);v(K,x,4*t);return S}finally{l(K,4*t),n(B)}}},rive_shader_v1:(null===e||"rive_shader_v1"===e)&&{linear:c.Ol,radial:c.Pl,release:c.Ql},rive_test_v1:(null===e||"rive_test_v1"===e)&&{blob:(z,w,r,x)=>{const t=m();let B=0,K=0;try{B=f(z,
w);K=f(r,x);const S=c.Dm(B,w,K,x);v(K,r,x);return S}finally{l(K,x),l(B,w),n(t)}}},rive_transition_v1:(null===e||"rive_transition_v1"===e)&&{child_draw:c.Wm,child_width:c.Ym,child_height:c.Xm,child_artboard:c.Vm},rive_renderer_v1:(null===e||"rive_renderer_v1"===e)&&{save:c.Bl,restore:c.Al,transform:c.Cl,draw_path:c.xl,clip_path:c.tl,modulate_opacity:c.zl,modulate_color:c.yl,draw_image:c.ul,draw_image_mesh:c.vl,draw_image_mesh_instanced:c.wl},rive_net_v1:(null===e||"rive_net_v1"===e)&&{fetch:(z,w,r)=>
{const x=m();let t=0;try{return t=f(z,w),c.Yk(t,w,r)}finally{l(t,w),n(x)}},fetch_cancel:c.Zk,body_read:c.Vk,body_take:(z,w,r)=>{const x=m();let t=0;try{t=d(w,r);const B=c.Wk(z,t,r);v(t,w,F(B,r));return B}finally{l(t,r),n(x)}},body_blob:c.Tk,body_unwait:c.Xk,body_cancel:c.Uk},rive_socket_v1:(null===e||"rive_socket_v1"===e)&&{open:(z,w)=>{const r=m();let x=0;try{return x=f(z,w),c.zm(x,w)}finally{l(x,w),n(r)}},state:c.Bm,close_code:c.wm,buffered:c.um,send:(z,w,r)=>{const x=m();let t=0;try{t=f(w,r),c.Am(z,
t,r)}finally{l(t,r),n(x)}},next_length:c.ym,take:(z,w,r)=>{const x=m();let t=0;try{t=d(w,r);const B=c.Cm(z,t,r);v(t,w,F(B,r));return B}finally{l(t,r),n(x)}},close:c.vm,hold:c.xm},rive_datagram_v1:(null===e||"rive_datagram_v1"===e)&&{has:(z,w)=>{const r=m();let x=0;try{return x=f(z,w),c.Yh(x,w)}finally{l(x,w),n(r)}},open:(z,w,r,x)=>{const t=m();let B=0,K=0;try{return B=f(z,w),K=f(r,x),c.ai(B,w,K,x)}finally{l(K,x),l(B,w),n(t)}},state:c.di,close_code:c.Xh,send:(z,w,r)=>{const x=m();let t=0;try{t=f(w,
r),c.bi(z,t,r)}finally{l(t,r),n(x)}},next_length:c.Zh,take:(z,w,r)=>{const x=m();let t=0;try{t=d(w,r);const B=c.ei(z,t,r);v(t,w,F(B,r));return B}finally{l(t,r),n(x)}},signal:(z,w,r)=>{const x=m();let t=0;try{t=f(w,r),c.ci(z,t,r)}finally{l(t,r),n(x)}},next_signal_length:c.$h,take_signal:(z,w,r)=>{const x=m();let t=0;try{t=d(w,r);const B=c.fi(z,t,r);v(t,w,F(B,r));return B}finally{l(t,r),n(x)}},close:c.Wh},rive_file_v1:(null===e||"rive_file_v1"===e)&&{decode:(z,w,r,x)=>{const t=m();let B=0,K=0;try{B=
f(z,w);K=f(r,4*x);const S=c.si(B,w,K,x);v(K,r,4*x);return S}finally{l(K,4*x),l(B,w),n(t)}},decode_blob:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r);const B=c.ui(z,t,r);v(t,w,4*r);return B}finally{l(t,4*r),n(x)}},release:c.Ji,artboard_count:c.ii,artboard_name:(z,w,r,x)=>{const t=m();let B=0;try{B=f(r,x);const K=c.ki(z,w,B,x);v(B,r,x);return K}finally{l(B,x),n(t)}},bindable:(z,w,r,x)=>{const t=m();let B=0;try{return B=f(w,r),c.li(z,B,r,x)}finally{l(B,r),n(t)}},bindable_release:c.ri,bindable_name:(z,
w,r)=>{const x=m();let t=0;try{t=f(w,r);const B=c.pi(z,t,r);v(t,w,r);return B}finally{l(t,r),n(x)}},bindable_data:c.mi,host_bindable:(z,w,r,x)=>{const t=m();let B=0;try{return B=f(w,r),c.xi(z,B,r,x)}finally{l(B,r),n(t)}},bindable_equal:c.ni,bindable_identity:c.oi,artboard:(z,w,r,x)=>{const t=m();let B=0;try{return B=f(w,r),c.hi(z,B,r,x)}finally{l(B,r),n(t)}},decode_apart:(z,w,r,x,t,B)=>{const K=m();let S=0,ea=0;try{S=f(z,w);ea=f(t,4*B);const ya=c.ti(S,w,r,x,ea,B);v(ea,t,4*B);return ya}finally{l(ea,
4*B),l(S,w),n(K)}},decode_blob_apart:(z,w,r,x,t)=>{const B=m();let K=0;try{K=f(x,4*t);const S=c.vi(z,w,r,K,t);v(K,x,4*t);return S}finally{l(K,4*t),n(B)}},loaded:c.Ii,isolation:c.yi,grant_xr:c.wi,lane:c.zi,lane_isolation:c.Ci,lane_stoppable:c.Hi,lane_busy_ms:c.Ai,lane_frames:c.Bi,lane_stop_after_ms:c.Gi,lane_set_stop_after_ms:c.Fi,lane_patience_ms:c.Di,lane_set_patience_ms:c.Ei},rive_lanes_v1:(null===e||"rive_lanes_v1"===e)&&{start:(z,w,r,x,t,B)=>{const K=m();let S=0,ea=0;try{return S=f(r,x),ea=f(t,
4*B),c.xk(z,w,S,x,ea,B)}finally{l(ea,4*B),l(S,x),n(K)}},state:c.yk,failed:(z,w,r)=>{const x=m();let t=0;try{t=d(w,r);const B=c.uk(z,t,r);v(t,w,F(B,r));return B}finally{l(t,r),n(x)}},stop:c.zk,release:c.vk,result:c.wk,watch:c.Ck,wait:c.Ak,cancel_wait:c.tk,wait_within:c.Bk},rive_jobs_v1:(null===e||"rive_jobs_v1"===e)&&{threads:c.sk,join:c.qk,join_any:(z,w,r)=>{const x=m();let t=0;try{return t=f(z,4*w),c.rk(t,w,r)}finally{l(t,4*w),n(x)}}},rive_parallel_v1:(null===e||"rive_parallel_v1"===e)&&{size:c.ll,
run:c.kl,waiting:()=>{}},rive_shared_v1:(null===e||"rive_shared_v1"===e)&&{region_create:c.Zl,region_size:c.cm,region_lock:c.$l,region_unlock:c.dm,region_read:(z,w,r,x)=>{const t=m();let B=0;try{B=d(r,x);const K=c.bm(z,w,B,x);v(B,r,0!==K?x:0);return K}finally{l(B,x),n(t)}},region_write:(z,w,r,x)=>{const t=m();let B=0;try{return B=f(r,x),c.em(z,w,B,x)}finally{l(B,x),n(t)}},region_poisoned:c.am,atomic_load:c.Tl,atomic_store:c.Ul,atomic_add:c.Rl,atomic_cas:c.Sl,ring_create:c.hm,ring_write:(z,w,r,x,t)=>
{const B=m();let K=0,S=0;try{return K=f(w,r),S=f(x,4*t),c.mm(z,K,r,S,t)}finally{l(S,4*t),l(K,r),n(B)}},ring_read:(z,w,r)=>{const x=m();let t=0;try{t=d(w,r);const B=c.jm(z,t,r);v(t,w,F(B-1,r));return B}finally{l(t,r),n(x)}},ring_drop:c.im,ring_used:c.lm,ring_signal:c.km,snapshot_create:c.qm,snapshot_publish:(z,w,r,x,t)=>{const B=m();let K=0,S=0;try{return K=f(w,r),S=f(x,4*t),c.rm(z,K,r,S,t)}finally{l(S,4*t),l(K,r),n(B)}},snapshot_read:(z,w,r)=>{const x=m();let t=0;try{t=d(w,r);const B=c.sm(z,t,r);
v(t,w,F(B-1,r));return B}finally{l(t,r),n(x)}},snapshot_seq:c.tm,read_done:c.Yl,signal_create:c.nm,signal_notify:c.om,signal_seq:c.pm,blob_create:(z,w)=>{const r=m();let x=0;try{return x=f(z,w),c.Vl(x,w)}finally{l(x,w),n(r)}},blob_size:c.Xl,blob_read:(z,w,r,x)=>{const t=m();let B=0;try{B=d(r,x);const K=c.Wl(z,w,B,x);v(B,r,F(K,x));return K}finally{l(B,x),n(t)}},retain:c.gm,release:c.fm},rive_editor_v1:(null===e||"rive_editor_v1"===e)&&{input_bytes:(z,w,r,x,t,B,K)=>{const S=m();let ea=0,ya=0,La=0;try{ea=
f(z,w);ya=f(r,x);La=d(B,K);const kb=c.gi(ea,w,ya,x,t,La,K);v(La,B,F(kb,K));return kb}finally{l(La,K),l(ya,x),l(ea,w),n(S)}}},rive_xr_v1:(null===e||"rive_xr_v1"===e)&&{views:(z,w)=>{const r=m();let x=0;try{x=f(z,4*w);const t=c.Fn(x,w);v(x,z,4*w);return t}finally{l(x,4*w),n(r)}},view:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r);const B=c.Cn(z,t,r);v(t,w,4*r);return B}finally{l(t,4*r),n(x)}},input:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r);const B=c.en(z,t,r);v(t,w,4*r);return B}finally{l(t,4*r),n(x)}},
vibrate:c.Bn,input_joints:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r);const B=c.fn(z,t,r);v(t,w,4*r);return B}finally{l(t,4*r),n(x)}},display_time:c.bn,view_target:(z,w,r,x)=>{const t=m();let B=0;try{B=f(r,4*x);const K=c.En(z,w,B,x);v(B,r,4*x);return K}finally{l(B,4*x),n(t)}},view_depth:(z,w,r,x)=>{const t=m();let B=0;try{B=f(r,4*x);const K=c.Dn(z,w,B,x);v(B,r,4*x);return K}finally{l(B,4*x),n(t)}},set_clip:c.An,near:c.gn,far:c.cn,prefer_blend_mode:c.qn,prefer_space:c.tn,refresh_rate:c.vn,refresh_rates:(z,
w)=>{const r=m();let x=0;try{x=f(z,4*w);const t=c.wn(x,w);v(x,z,4*w);return t}finally{l(x,4*w),n(r)}},prefer_refresh_rate:c.sn,foveation:c.dn,prefer_foveation:c.rn,request_room:c.xn,request_room_setup:c.yn,room:(z,w)=>{const r=m();let x=0;try{x=f(z,4*w);const t=c.zn(x,w);v(x,z,4*w);return t}finally{l(x,4*w),n(r)}},plane:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r);const B=c.on(z,t,r);v(t,w,4*r);return B}finally{l(t,4*r),n(x)}},plane_outline:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r);const B=c.pn(z,
t,r);v(t,w,4*r);return B}finally{l(t,4*r),n(x)}},raycast_planes:(z,w,r,x)=>{const t=m();let B=0,K=0;try{B=f(z,4*w);K=f(r,4*x);const S=c.un(B,w,K,x);v(K,r,4*x);return S}finally{l(K,4*x),l(B,4*w),n(t)}},anchor_new:(z,w)=>{const r=m();let x=0;try{return x=f(z,4*w),c.$m(x,w)}finally{l(x,4*w),n(r)}},anchor:(z,w,r)=>{const x=m();let t=0;try{t=f(w,4*r);const B=c.Zm(z,t,r);v(t,w,4*r);return B}finally{l(t,4*r),n(x)}},anchor_release:c.an,panel:(z,w)=>{const r=m();let x=0;try{x=f(z,4*w);const t=c.hn(x,w);v(x,
z,4*w);return t}finally{l(x,4*w),n(r)}},panel_show:c.nn,panel_follow_head:c.kn,panel_cursor:c.jn,panel_place:c.ln,panel_resize:c.mn}}}function k(p,a,e=null){const c=a.Ya??{i:!1},m=()=>{const g=Error(a.j);a.j=null;throw g;},n=()=>{throw Error("librive faulted in a nested script call");},u=()=>{throw Error("script VM was released");};return{Kl:(null===e||"rive_rt_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(0)),Ll:(null===
e||"rive_rt_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(1)),El:(null===e||"rive_rt_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(2)),Il:(null===e||"rive_rt_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(3)),Fl:(null===e||"rive_rt_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=
f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(4)),Hl:(null===e||"rive_rt_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(5)),Gl:(null===e||"rive_rt_v1"===e)&&(g=>()=>{0===a.g&&u();c.i&&c.l++;try{g(a.g)}catch(d){var b=d;a.h=!0;throw b;}a.h&&n();null!==a.j&&m()})(p(6)),Ml:(null===e||"rive_rt_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(7)),
Jl:(null===e||"rive_rt_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(8)),Nl:(null===e||"rive_rt_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(9)),Dl:(null===e||"rive_rt_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(10)),Ah:(null===
e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(11)),uh:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(12)),Yg:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(13)),Zg:(null===e||"rive_data_v1"===
e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(14)),Lg:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(15)),Og:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(16)),Qg:(null===e||"rive_data_v1"===e)&&(g=>b=>
{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(17)),Pg:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(18)),Mg:(null===e||"rive_data_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(19)),Ng:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=
g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(20)),$g:(null===e||"rive_data_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(21)),oh:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(22)),Qh:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=
d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(23)),Oh:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(24)),Fh:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(25)),Rh:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=
v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(26)),Th:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(27)),Gh:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(28)),Uh:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=
v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(29)),Ph:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;let F;try{F=g(a.g,b,d,f,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return F})(p(30)),Mh:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(31)),Sh:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=
f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(32)),Ih:(null===e||"rive_data_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(33)),Kh:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(34)),Bh:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&
n();null!==a.j&&m();return d})(p(35)),Nh:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(36)),Hh:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(37)),Lh:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,
b;}a.h&&n();null!==a.j&&m();return l})(p(38)),Jh:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(39)),Eh:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(40)),Dh:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=
v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(41)),ah:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(42)),bh:(null===e||"rive_data_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(43)),Vg:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&
m();return d})(p(44)),Xg:(null===e||"rive_data_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(45)),Wg:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(46)),Dg:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(47)),Bg:(null===e||"rive_data_v1"===
e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(48)),Eg:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(49)),Cg:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(50)),Gg:(null===e||"rive_data_v1"===
e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(51)),Ag:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(52)),Fg:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(53)),zg:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=
f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(54)),xg:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(55)),yg:(null===e||"rive_data_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(56)),Sg:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==
a.j&&m();return l})(p(57)),Tg:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(58)),Ug:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(59)),th:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(60)),rh:(null===
e||"rive_data_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(61)),sh:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(62)),yh:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(63)),gh:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===
a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(64)),ih:(null===e||"rive_data_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(65)),hh:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(66)),mh:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=
g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(67)),dh:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(68)),nh:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(69)),fh:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&
n();null!==a.j&&m()})(p(70)),jh:(null===e||"rive_data_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(71)),lh:(null===e||"rive_data_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(72)),kh:(null===e||"rive_data_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(73)),eh:(null===e||"rive_data_v1"===
e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(74)),Ch:(null===e||"rive_data_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(75)),Jg:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(76)),Kg:(null===e||"rive_data_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();
c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(77)),ph:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(78)),qh:(null===e||"rive_data_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(79)),Hg:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=
f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(80)),Ig:(null===e||"rive_data_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(81)),wh:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(82)),vh:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==
a.j&&m();return d})(p(83)),xh:(null===e||"rive_data_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(84)),Vh:(null===e||"rive_data_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(85)),zh:(null===e||"rive_data_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(86)),Rg:(null===e||"rive_data_v1"===
e)&&(g=>(b,d,f,l,v,F)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l,v,F)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(87)),nf:(null===e||"rive_artboard_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(88)),qe:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(89)),uf:(null===e||"rive_artboard_v1"===e)&&(g=>b=>{0===
a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(90)),ze:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(91)),wf:(null===e||"rive_artboard_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(92)),xf:(null===e||"rive_artboard_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=
!0,b;}a.h&&n();null!==a.j&&m()})(p(93)),Me:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(94)),ye:(null===e||"rive_artboard_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(95)),vf:(null===e||"rive_artboard_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();
null!==a.j&&m();return d})(p(96)),Je:(null===e||"rive_artboard_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(97)),sf:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(98)),rf:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(99)),
Ge:(null===e||"rive_artboard_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(100)),qf:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(101)),we:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(102)),lf:(null===e||"rive_artboard_v1"===
e)&&(g=>(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;let F;try{F=g(a.g,b,d,f,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return F})(p(103)),pf:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f,l,v,F,P,X,z)=>{0===a.g&&u();c.i&&c.l++;let w;try{w=g(a.g,b,d,f,l,v,F,P,X,z)}catch(r){throw b=r,a.h=!0,b;}a.h&&n();null!==a.j&&m();return w})(p(104)),He:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();
return l})(p(105)),Ne:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;let F;try{F=g(a.g,b,d,f,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return F})(p(106)),tf:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(107)),Oe:(null===e||"rive_artboard_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&
n();null!==a.j&&m();return d})(p(108)),Ie:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(109)),re:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(110)),ue:(null===e||"rive_artboard_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;
}a.h&&n();null!==a.j&&m()})(p(111)),te:(null===e||"rive_artboard_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(112)),se:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(113)),ve:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();
null!==a.j&&m()})(p(114)),pe:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f,l,v,F,P,X)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l,v,F,P,X)}catch(z){throw b=z,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(115)),Pe:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(116)),bf:(null===e||"rive_artboard_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();
null!==a.j&&m()})(p(117)),hf:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(118)),df:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(119)),kf:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(120)),
ef:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(121)),Te:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(122)),$e:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(123)),Ze:(null===
e||"rive_artboard_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(124)),Xe:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(125)),Se:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(126)),
Ye:(null===e||"rive_artboard_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(127)),mf:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(128)),Be:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(129)),Ae:(null===
e||"rive_artboard_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(130)),Ce:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(131)),Fe:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(132)),Ee:(null===e||"rive_artboard_v1"===
e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(133)),De:(null===e||"rive_artboard_v1"===e)&&(g=>void 0===g?q("rive_artboard_v1","drawable_properties"):(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(134)),af:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,
b;}a.h&&n();null!==a.j&&m();return l})(p(135)),Ve:(null===e||"rive_artboard_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(136)),Ke:(null===e||"rive_artboard_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(137)),Le:(null===e||"rive_artboard_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&
n();null!==a.j&&m();return d})(p(138)),We:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(139)),Ue:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(140)),Qe:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,
a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(141)),Re:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(142)),xe:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(143)),cf:(null===e||"rive_artboard_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;
}a.h&&n();null!==a.j&&m();return d})(p(144)),jf:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(145)),gf:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(146)),ff:(null===e||"rive_artboard_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,
d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(147)),Sf:(null===e||"rive_audio_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(148)),Vf:(null===e||"rive_audio_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(149)),Uf:(null===e||"rive_audio_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=
f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(150)),Wf:(null===e||"rive_audio_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(151)),Tf:(null===e||"rive_audio_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(152)),Xf:(null===e||"rive_audio_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=
!0,b;}a.h&&n();null!==a.j&&m();return l})(p(153)),Yf:(null===e||"rive_audio_v1"===e)&&(g=>(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;let F;try{F=g(a.g,b,d,f,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return F})(p(154)),bg:(null===e||"rive_audio_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(155)),eg:(null===e||"rive_audio_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=
!0,b;}a.h&&n();null!==a.j&&m();return d})(p(156)),Zf:(null===e||"rive_audio_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(157)),cg:(null===e||"rive_audio_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(158)),dg:(null===e||"rive_audio_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&
n();null!==a.j&&m();return f})(p(159)),fg:(null===e||"rive_audio_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(160)),$f:(null===e||"rive_audio_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(161)),ag:(null===e||"rive_audio_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(162)),yf:(null===
e||"rive_audio_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(163)),Af:(null===e||"rive_audio_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(164)),Cf:(null===e||"rive_audio_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(165)),zf:(null===e||
"rive_audio_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(166)),Bf:(null===e||"rive_audio_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(167)),gg:(null===e||"rive_audio_v1"===e)&&(g=>()=>{0===a.g&&u();c.i&&c.l++;try{var b=g(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(p(168)),hg:(null===e||"rive_audio_v1"===
e)&&(g=>()=>{0===a.g&&u();c.i&&c.l++;try{var b=g(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(p(169)),Ff:(null===e||"rive_audio_v1"===e)&&(g=>()=>{0===a.g&&u();c.i&&c.l++;try{var b=g(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(p(170)),Ef:(null===e||"rive_audio_v1"===e)&&(g=>()=>{0===a.g&&u();c.i&&c.l++;try{var b=g(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(p(171)),Df:(null===e||"rive_audio_v1"===e)&&(g=>()=>{0===a.g&&u();
c.i&&c.l++;try{var b=g(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(p(172)),Jf:(null===e||"rive_audio_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(173)),If:(null===e||"rive_audio_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(174)),Hf:(null===e||"rive_audio_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&
n();null!==a.j&&m()})(p(175)),Kf:(null===e||"rive_audio_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(176)),Of:(null===e||"rive_audio_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(177)),Lf:(null===e||"rive_audio_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(178)),Mf:(null===
e||"rive_audio_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(179)),Gf:(null===e||"rive_audio_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(180)),Pf:(null===e||"rive_audio_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(181)),Qf:(null===e||"rive_audio_v1"===
e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(182)),Rf:(null===e||"rive_audio_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(183)),Nf:(null===e||"rive_audio_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(184)),ol:(null===e||"rive_path_v1"===e)&&(g=>()=>{0===a.g&&u();c.i&&
c.l++;try{var b=g(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(p(185)),rl:(null===e||"rive_path_v1"===e)&&(g=>(b,d,f,l,v,F)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l,v,F)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(186)),ql:(null===e||"rive_path_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(187)),ml:(null===e||"rive_path_v1"===e)&&(g=>(b,d,f,l,v,F,P,X)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,
d,f,l,v,F,P,X)}catch(z){throw b=z,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(188)),sl:(null===e||"rive_path_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(189)),pl:(null===e||"rive_path_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(190)),nl:(null===e||"rive_path_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,
b,d,f,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(191)),Lk:(null===e||"rive_measure_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(192)),Gk:(null===e||"rive_measure_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(193)),Fk:(null===e||"rive_measure_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;
try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(194)),Kk:(null===e||"rive_measure_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(195)),Jk:(null===e||"rive_measure_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(196)),Mk:(null===e||"rive_measure_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,
b,d,f,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(197)),Ok:(null===e||"rive_measure_v1"===e)&&(g=>(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l,v)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(198)),Hk:(null===e||"rive_measure_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(199)),Ik:(null===e||"rive_measure_v1"===e)&&(g=>(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;let F;
try{F=g(a.g,b,d,f,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return F})(p(200)),Nk:(null===e||"rive_measure_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(201)),el:(null===e||"rive_paint_v1"===e)&&(g=>()=>{0===a.g&&u();c.i&&c.l++;try{var b=g(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(p(202)),fl:(null===e||"rive_paint_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,
a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(203)),il:(null===e||"rive_paint_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(204)),bl:(null===e||"rive_paint_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(205)),jl:(null===e||"rive_paint_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(206)),dl:(null===
e||"rive_paint_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(207)),al:(null===e||"rive_paint_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(208)),$k:(null===e||"rive_paint_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(209)),cl:(null===e||"rive_paint_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();
c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(210)),gl:(null===e||"rive_paint_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(211)),hl:(null===e||"rive_paint_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(212)),sg:(null===e||"rive_canvas_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=
l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(213)),tg:(null===e||"rive_canvas_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(214)),vg:(null===e||"rive_canvas_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(215)),qg:(null===e||"rive_canvas_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&
m();return d})(p(216)),ug:(null===e||"rive_canvas_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(217)),rg:(null===e||"rive_canvas_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(218)),og:(null===e||"rive_canvas_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&
m();return f})(p(219)),pg:(null===e||"rive_canvas_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(220)),xj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(221)),pj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(222)),
qj:(null===e||"rive_gpu_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(223)),nj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(224)),oj:(null===e||"rive_gpu_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(225)),rj:(null===e||"rive_gpu_v1"===
e)&&(g=>(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;let F;try{F=g(a.g,b,d,f,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return F})(p(226)),$j:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(227)),Bj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(228)),Kj:(null===
e||"rive_gpu_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(229)),Nj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(230)),Jj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(231)),Hj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l,v)=>
{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l,v)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(232)),Oj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l,v,F,P)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l,v,F,P)}catch(X){throw b=X,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(233)),Lj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l,v)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(234)),Mj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&
c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(235)),Ij:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l,v)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(236)),Cj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l,v)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(237)),Dj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l,v,F)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,
l,v,F)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(238)),Fj:(null===e||"rive_gpu_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(239)),Gj:(null===e||"rive_gpu_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(240)),yj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&
m();return l})(p(241)),hj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;let F;try{F=g(a.g,b,d,f,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return F})(p(242)),lj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(243)),mj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l,v)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&
m()})(p(244)),ij:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;let F;try{F=g(a.g,b,d,f,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return F})(p(245)),kj:(null===e||"rive_gpu_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(246)),ck:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(247)),
ek:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l,v)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(248)),dk:(null===e||"rive_gpu_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(249)),Rj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(250)),Sj:(null===e||"rive_gpu_v1"===e)&&
(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(251)),fk:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(252)),gk:(null===e||"rive_gpu_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(253)),Zj:(null===e||"rive_gpu_v1"===e)&&(g=>()=>{0===a.g&&u();c.i&&c.l++;try{var b=g(a.g)}catch(d){throw b=
d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(p(254)),Tj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;let F;try{F=g(a.g,b,d,f,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return F})(p(255)),Uj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(256)),Vj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=
v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(257)),Wj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(258)),Xj:(null===e||"rive_gpu_v1"===e)&&(g=>void 0===g?q("rive_gpu_v1","shader_module_from_rstb"):(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(259)),Yj:(null===e||"rive_gpu_v1"===e)&&(g=>b=>{0===
a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(260)),bj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(261)),cj:(null===e||"rive_gpu_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(262)),$i:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,
b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(263)),aj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;let F;try{F=g(a.g,b,d,f,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return F})(p(264)),Zi:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l,v,F,P)=>{0===a.g&&u();c.i&&c.l++;let X;try{X=g(a.g,b,d,f,l,v,F,P)}catch(z){throw b=z,a.h=!0,b;}a.h&&n();null!==a.j&&m();return X})(p(265)),dj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l,v,F,P)=>
{0===a.g&&u();c.i&&c.l++;let X;try{X=g(a.g,b,d,f,l,v,F,P)}catch(z){throw b=z,a.h=!0,b;}a.h&&n();null!==a.j&&m();return X})(p(266)),fj:(null===e||"rive_gpu_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(267)),Pj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(268)),Qj:(null===e||"rive_gpu_v1"===e)&&(g=>b=>{0===a.g&&u();
c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(269)),Yi:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(270)),ej:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(271)),wj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l,v,F,P)=>{0===a.g&&
u();c.i&&c.l++;let X;try{X=g(a.g,b,d,f,l,v,F,P)}catch(z){throw b=z,a.h=!0,b;}a.h&&n();null!==a.j&&m();return X})(p(272)),sj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(273)),vj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(274)),tj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&
c.l++;try{g(a.g,b,d,f,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(275)),Ej:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(276)),uj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(277)),ak:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l)}catch(v){throw b=
v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(278)),bk:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(279)),gj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l,v)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(280)),jj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==
a.j&&m();return l})(p(281)),zj:(null===e||"rive_gpu_v1"===e)&&(g=>()=>{0===a.g&&u();c.i&&c.l++;try{var b=g(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(p(282)),Aj:(null===e||"rive_gpu_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(283)),Ek:(null===e||"rive_mat4_v1"===e)&&(g=>(b,d,f,l,v,F)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l,v,F)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&
m()})(p(284)),Dk:(null===e||"rive_mat4_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(285)),lg:(null===e||"rive_buffer_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(286)),ng:(null===e||"rive_buffer_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&
m()})(p(287)),mg:(null===e||"rive_buffer_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(288)),Pk:(null===e||"rive_mesh_instances_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(289)),Rk:(null===e||"rive_mesh_instances_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(290)),Sk:(null===
e||"rive_mesh_instances_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(291)),Qk:(null===e||"rive_mesh_instances_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(292)),ig:(null===e||"rive_blob_v1"===e)&&(g=>(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;let F;try{F=g(a.g,b,d,f,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return F})(p(293)),jg:(null===
e||"rive_blob_v1"===e)&&(g=>(b,d,f,l,v,F)=>{0===a.g&&u();c.i&&c.l++;let P;try{P=g(a.g,b,d,f,l,v,F)}catch(X){throw b=X,a.h=!0,b;}a.h&&n();null!==a.j&&m();return P})(p(294)),kg:(null===e||"rive_blob_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(295)),jk:(null===e||"rive_image_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(296)),
pk:(null===e||"rive_image_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(297)),lk:(null===e||"rive_image_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(298)),nk:(null===e||"rive_image_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(299)),hk:(null===e||"rive_image_v1"===
e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(300)),ik:(null===e||"rive_image_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(301)),mk:(null===e||"rive_image_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(302)),kk:(null===e||"rive_image_v1"===e)&&(g=>(b,d,f,l)=>
{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(303)),Pi:(null===e||"rive_font_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(304)),Ni:(null===e||"rive_font_v1"===e)&&(g=>void 0===g?q("rive_font_v1","decode"):(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(305)),
Vi:(null===e||"rive_font_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(306)),Ui:(null===e||"rive_font_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(307)),Wi:(null===e||"rive_font_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(308)),Ti:(null===e||"rive_font_v1"===e)&&(g=>b=>
{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(309)),Li:(null===e||"rive_font_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(310)),Ki:(null===e||"rive_font_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(311)),Mi:(null===e||"rive_font_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&
c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(312)),Oi:(null===e||"rive_font_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(313)),Si:(null===e||"rive_font_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(314)),Xi:(null===e||"rive_font_v1"===e)&&(g=>(b,d,f,l,v)=>{0===a.g&&
u();c.i&&c.l++;let F;try{F=g(a.g,b,d,f,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return F})(p(315)),Ri:(null===e||"rive_font_v1"===e)&&(g=>void 0===g?q("rive_font_v1","glyph_verbs"):(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(316)),Qi:(null===e||"rive_font_v1"===e)&&(g=>void 0===g?q("rive_font_v1","glyph_points"):(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=
!0,b;}a.h&&n();null!==a.j&&m();return v})(p(317)),Pm:(null===e||"rive_text_v1"===e)&&(g=>void 0===g?q("rive_text_v1","new"):()=>{0===a.g&&u();c.i&&c.l++;try{var b=g(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(p(318)),Qm:(null===e||"rive_text_v1"===e)&&(g=>void 0===g?q("rive_text_v1","release"):b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(319)),Em:(null===e||"rive_text_v1"===e)&&(g=>void 0===g?q("rive_text_v1","append"):
(b,d,f,l,v,F,P,X,z)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l,v,F,P,X,z)}catch(w){throw b=w,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(320)),Tm:(null===e||"rive_text_v1"===e)&&(g=>void 0===g?q("rive_text_v1","set_marks"):(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(321)),Hm:(null===e||"rive_text_v1"===e)&&(g=>void 0===g?q("rive_text_v1","clear"):b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&
m()})(p(322)),Mm:(null===e||"rive_text_v1"===e)&&(g=>void 0===g?q("rive_text_v1","layout"):(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(323)),Im:(null===e||"rive_text_v1"===e)&&(g=>void 0===g?q("rive_text_v1","draw"):(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(324)),Jm:(null===e||"rive_text_v1"===e)&&(g=>void 0===g?q("rive_text_v1","draw_lines"):(b,d,f,l,v)=>{0===a.g&&u();
c.i&&c.l++;try{g(a.g,b,d,f,l,v)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(325)),Fm:(null===e||"rive_text_v1"===e)&&(g=>void 0===g?q("rive_text_v1","bounds"):(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(326)),Nm:(null===e||"rive_text_v1"===e)&&(g=>void 0===g?q("rive_text_v1","length"):b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(327)),Om:(null===e||
"rive_text_v1"===e)&&(g=>void 0===g?q("rive_text_v1","lines"):(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(328)),Rm:(null===e||"rive_text_v1"===e)&&(g=>void 0===g?q("rive_text_v1","runs"):(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(329)),Km:(null===e||"rive_text_v1"===e)&&(g=>void 0===g?q("rive_text_v1","glyphs"):(b,d,f)=>{0===a.g&&u();
c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(330)),Lm:(null===e||"rive_text_v1"===e)&&(g=>void 0===g?q("rive_text_v1","hit_test"):(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(331)),Gm:(null===e||"rive_text_v1"===e)&&(g=>void 0===g?q("rive_text_v1","caret"):(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==
a.j&&m();return v})(p(332)),Sm:(null===e||"rive_text_v1"===e)&&(g=>void 0===g?q("rive_text_v1","selection_rects"):(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;let F;try{F=g(a.g,b,d,f,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return F})(p(333)),Ol:(null===e||"rive_shader_v1"===e)&&(g=>(b,d,f,l,v,F,P)=>{0===a.g&&u();c.i&&c.l++;let X;try{X=g(a.g,b,d,f,l,v,F,P)}catch(z){throw b=z,a.h=!0,b;}a.h&&n();null!==a.j&&m();return X})(p(334)),Pl:(null===e||"rive_shader_v1"===e)&&(g=>(b,d,f,l,v,F)=>{0===
a.g&&u();c.i&&c.l++;let P;try{P=g(a.g,b,d,f,l,v,F)}catch(X){throw b=X,a.h=!0,b;}a.h&&n();null!==a.j&&m();return P})(p(335)),Ql:(null===e||"rive_shader_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(336)),Dm:(null===e||"rive_test_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(337)),Wm:(null===e||"rive_transition_v1"===e)&&(g=>(b,d)=>{0===
a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(338)),Ym:(null===e||"rive_transition_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(339)),Xm:(null===e||"rive_transition_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(340)),Vm:(null===e||"rive_transition_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;
let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(341)),Bl:(null===e||"rive_renderer_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(342)),Al:(null===e||"rive_renderer_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(343)),Cl:(null===e||"rive_renderer_v1"===e)&&(g=>(b,d,f,l,v,F,P)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l,v,F,P)}catch(X){throw b=
X,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(344)),xl:(null===e||"rive_renderer_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(345)),tl:(null===e||"rive_renderer_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(346)),zl:(null===e||"rive_renderer_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(347)),
yl:(null===e||"rive_renderer_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(348)),ul:(null===e||"rive_renderer_v1"===e)&&(g=>(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l,v)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(349)),vl:(null===e||"rive_renderer_v1"===e)&&(g=>(b,d,f,l,v,F,P,X)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l,v,F,P,X)}catch(z){throw b=z,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(350)),
wl:(null===e||"rive_renderer_v1"===e)&&(g=>(b,d,f,l,v,F,P)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l,v,F,P)}catch(X){throw b=X,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(351)),Yk:(null===e||"rive_net_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(352)),Zk:(null===e||"rive_net_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(353)),Vk:(null===e||
"rive_net_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(354)),Wk:(null===e||"rive_net_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(355)),Tk:(null===e||"rive_net_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(356)),Xk:(null===e||"rive_net_v1"===
e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(357)),Uk:(null===e||"rive_net_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(358)),zm:(null===e||"rive_socket_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(359)),Bm:(null===e||"rive_socket_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=
g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(360)),wm:(null===e||"rive_socket_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(361)),um:(null===e||"rive_socket_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(362)),Am:(null===e||"rive_socket_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=
l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(363)),ym:(null===e||"rive_socket_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(364)),Cm:(null===e||"rive_socket_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(365)),vm:(null===e||"rive_socket_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&
n();null!==a.j&&m()})(p(366)),xm:(null===e||"rive_socket_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(367)),Yh:(null===e||"rive_datagram_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(368)),ai:(null===e||"rive_datagram_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&
m();return v})(p(369)),di:(null===e||"rive_datagram_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(370)),Xh:(null===e||"rive_datagram_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(371)),bi:(null===e||"rive_datagram_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(372)),
Zh:(null===e||"rive_datagram_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(373)),ei:(null===e||"rive_datagram_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(374)),ci:(null===e||"rive_datagram_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(375)),$h:(null===
e||"rive_datagram_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(376)),fi:(null===e||"rive_datagram_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(377)),Wh:(null===e||"rive_datagram_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(378)),si:(null===e||"rive_file_v1"===
e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(379)),ui:(null===e||"rive_file_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(380)),Ji:(null===e||"rive_file_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(381)),ii:(null===e||"rive_file_v1"===e)&&(g=>b=>
{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(382)),ki:(null===e||"rive_file_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(383)),li:(null===e||"rive_file_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(384)),ri:(null===e||"rive_file_v1"===e)&&
(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(385)),pi:(null===e||"rive_file_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(386)),mi:(null===e||"rive_file_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(387)),xi:(null===e||"rive_file_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&
u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(388)),ni:(null===e||"rive_file_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(389)),oi:(null===e||"rive_file_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(390)),hi:(null===e||"rive_file_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&
u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(391)),ti:(null===e||"rive_file_v1"===e)&&(g=>(b,d,f,l,v,F)=>{0===a.g&&u();c.i&&c.l++;let P;try{P=g(a.g,b,d,f,l,v,F)}catch(X){throw b=X,a.h=!0,b;}a.h&&n();null!==a.j&&m();return P})(p(392)),vi:(null===e||"rive_file_v1"===e)&&(g=>(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;let F;try{F=g(a.g,b,d,f,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return F})(p(393)),Ii:(null===e||"rive_file_v1"===
e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(394)),yi:(null===e||"rive_file_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(395)),wi:(null===e||"rive_file_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(396)),zi:(null===e||"rive_file_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;
let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(397)),Ci:(null===e||"rive_file_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(398)),Hi:(null===e||"rive_file_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(399)),Ai:(null===e||"rive_file_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,
b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(400)),Bi:(null===e||"rive_file_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(401)),Gi:(null===e||"rive_file_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(402)),Fi:(null===e||"rive_file_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=
f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(403)),Di:(null===e||"rive_file_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(404)),Ei:(null===e||"rive_file_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(405)),xk:(null===e||"rive_lanes_v1"===e)&&(g=>(b,d,f,l,v,F)=>{0===a.g&&u();c.i&&c.l++;let P;try{P=g(a.g,b,d,f,l,v,F)}catch(X){throw b=X,a.h=!0,b;}a.h&&
n();null!==a.j&&m();return P})(p(406)),yk:(null===e||"rive_lanes_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(407)),uk:(null===e||"rive_lanes_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(408)),zk:(null===e||"rive_lanes_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&
m()})(p(409)),vk:(null===e||"rive_lanes_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(410)),wk:(null===e||"rive_lanes_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(411)),Ck:(null===e||"rive_lanes_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(412)),Ak:(null===
e||"rive_lanes_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(413)),tk:(null===e||"rive_lanes_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(414)),Bk:(null===e||"rive_lanes_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(415)),sk:(null===e||"rive_jobs_v1"===
e)&&(g=>()=>{0===a.g&&u();c.i&&c.l++;try{var b=g(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(p(416)),qk:(null===e||"rive_jobs_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(417)),rk:(null===e||"rive_jobs_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(418)),ll:(null===e||"rive_parallel_v1"===e)&&
(g=>()=>{0===a.g&&u();c.i&&c.l++;try{var b=g(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(p(419)),kl:(null===e||"rive_parallel_v1"===e)&&(g=>void 0===g?q("rive_parallel_v1","run"):b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(420)),Zl:(null===e||"rive_shared_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(421)),cm:(null===
e||"rive_shared_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(422)),$l:(null===e||"rive_shared_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(423)),dm:(null===e||"rive_shared_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(424)),bm:(null===e||"rive_shared_v1"===e)&&
(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(425)),em:(null===e||"rive_shared_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(426)),am:(null===e||"rive_shared_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(427)),Tl:(null===e||"rive_shared_v1"===
e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(428)),Ul:(null===e||"rive_shared_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(429)),Rl:(null===e||"rive_shared_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(430)),Sl:(null===e||"rive_shared_v1"===
e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(431)),hm:(null===e||"rive_shared_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(432)),mm:(null===e||"rive_shared_v1"===e)&&(g=>(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;let F;try{F=g(a.g,b,d,f,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return F})(p(433)),jm:(null===e||
"rive_shared_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(434)),im:(null===e||"rive_shared_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(435)),lm:(null===e||"rive_shared_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(436)),km:(null===
e||"rive_shared_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(437)),qm:(null===e||"rive_shared_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(438)),rm:(null===e||"rive_shared_v1"===e)&&(g=>(b,d,f,l,v)=>{0===a.g&&u();c.i&&c.l++;let F;try{F=g(a.g,b,d,f,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return F})(p(439)),
sm:(null===e||"rive_shared_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(440)),tm:(null===e||"rive_shared_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(441)),Yl:(null===e||"rive_shared_v1"===e)&&(g=>()=>{0===a.g&&u();c.i&&c.l++;try{g(a.g)}catch(d){var b=d;a.h=!0;throw b;}a.h&&n();null!==a.j&&m()})(p(442)),nm:(null===e||"rive_shared_v1"===
e)&&(g=>()=>{0===a.g&&u();c.i&&c.l++;try{var b=g(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(p(443)),om:(null===e||"rive_shared_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(444)),pm:(null===e||"rive_shared_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(445)),Vl:(null===e||"rive_shared_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&
c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(446)),Xl:(null===e||"rive_shared_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(447)),Wl:(null===e||"rive_shared_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(448)),gm:(null===e||"rive_shared_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&
c.l++;let d;try{d=g(a.g,b)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(p(449)),fm:(null===e||"rive_shared_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(450)),gi:(null===e||"rive_editor_v1"===e)&&(g=>void 0===g?q("rive_editor_v1","input_bytes"):(b,d,f,l,v,F,P)=>{0===a.g&&u();c.i&&c.l++;let X;try{X=g(a.g,b,d,f,l,v,F,P)}catch(z){throw b=z,a.h=!0,b;}a.h&&n();null!==a.j&&m();return X})(p(451)),Fn:(null===e||"rive_xr_v1"===
e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(452)),Cn:(null===e||"rive_xr_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(453)),en:(null===e||"rive_xr_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(454)),Bn:(null===e||"rive_xr_v1"===
e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(455)),fn:(null===e||"rive_xr_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(456)),bn:(null===e||"rive_xr_v1"===e)&&(g=>()=>{0===a.g&&u();c.i&&c.l++;try{var b=g(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(p(457)),En:(null===e||"rive_xr_v1"===e)&&(g=>(b,d,f,l)=>{0===
a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(458)),Dn:(null===e||"rive_xr_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(459)),An:(null===e||"rive_xr_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(460)),gn:(null===e||"rive_xr_v1"===e)&&(g=>()=>{0===a.g&&u();c.i&&
c.l++;try{var b=g(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(p(461)),cn:(null===e||"rive_xr_v1"===e)&&(g=>()=>{0===a.g&&u();c.i&&c.l++;try{var b=g(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(p(462)),qn:(null===e||"rive_xr_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(463)),tn:(null===e||"rive_xr_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&
n();null!==a.j&&m()})(p(464)),vn:(null===e||"rive_xr_v1"===e)&&(g=>()=>{0===a.g&&u();c.i&&c.l++;try{var b=g(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(p(465)),wn:(null===e||"rive_xr_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(466)),sn:(null===e||"rive_xr_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(467)),dn:(null===
e||"rive_xr_v1"===e)&&(g=>()=>{0===a.g&&u();c.i&&c.l++;try{var b=g(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(p(468)),rn:(null===e||"rive_xr_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(469)),xn:(null===e||"rive_xr_v1"===e)&&(g=>()=>{0===a.g&&u();c.i&&c.l++;try{g(a.g)}catch(d){var b=d;a.h=!0;throw b;}a.h&&n();null!==a.j&&m()})(p(470)),yn:(null===e||"rive_xr_v1"===e)&&(g=>()=>{0===a.g&&u();c.i&&c.l++;try{g(a.g)}catch(d){var b=
d;a.h=!0;throw b;}a.h&&n();null!==a.j&&m()})(p(471)),zn:(null===e||"rive_xr_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(472)),on:(null===e||"rive_xr_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(473)),pn:(null===e||"rive_xr_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=v,
a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(474)),un:(null===e||"rive_xr_v1"===e)&&(g=>(b,d,f,l)=>{0===a.g&&u();c.i&&c.l++;let v;try{v=g(a.g,b,d,f,l)}catch(F){throw b=F,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(p(475)),$m:(null===e||"rive_xr_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(476)),Zm:(null===e||"rive_xr_v1"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;let l;try{l=g(a.g,b,d,f)}catch(v){throw b=
v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(p(477)),an:(null===e||"rive_xr_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(478)),hn:(null===e||"rive_xr_v1"===e)&&(g=>(b,d)=>{0===a.g&&u();c.i&&c.l++;let f;try{f=g(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return f})(p(479)),nn:(null===e||"rive_xr_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(480)),
kn:(null===e||"rive_xr_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(481)),jn:(null===e||"rive_xr_v1"===e)&&(g=>b=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(482)),ln:(null===e||"rive_xr_v1"===e)&&(g=>(b,d,f,l,v,F,P)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l,v,F,P)}catch(X){throw b=X,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(483)),mn:(null===e||"rive_xr_v1"===e)&&(g=>(b,d)=>{0===
a.g&&u();c.i&&c.l++;try{g(a.g,b,d)}catch(f){throw b=f,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(484)),wg:(null===e||"env"===e)&&(g=>(b,d,f)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(485)),Um:(null===e||"env"===e)&&(g=>(b,d,f,l,v,F,P,X)=>{0===a.g&&u();c.i&&c.l++;try{g(a.g,b,d,f,l,v,F,P,X)}catch(z){throw b=z,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(p(486))}}function q(p,a){return()=>{throw Error("failed to call unlinked import function "+p+"."+a);
}}function y(p,a,e){if(a+e>p.byteLength)throw Error("out of bounds memory access");}function C(p,a){a>>>=0;if(4>a)return 0;y(p,a,0);const e=(new DataView(p)).getUint32(a-4,!0);y(p,a,e);return e}function D(p,a,e){a>>>=0;e>>>=0;y(p,a,e);if("undefined"!==typeof TextDecoder)return(new TextDecoder("utf-16le",{ignoreBOM:!0})).decode(new Uint8Array(p,a,e));p=0===a%2?new Uint16Array(p,a,e>>1):new Uint16Array(p.slice(a,a+e-e%2));a="";for(e=0;e<p.length;e+=4096)a+=String.fromCharCode.apply(null,p.subarray(e,
e+4096));return a}function I(p,a,e){let c=J.get(e);void 0===c&&(c=new Map,J.set(e,c));e=c.get(a);if(void 0===e){for(let m=0;32>m&&void 0===e;m++){const n=a+16+4*m>>>2;0===Atomics.compareExchange(p,n,0,1)&&(e={za:n,Ub:2+m})}e??={za:-1,Ub:34+Atomics.add(p,a+144>>>2,1)};c.set(a,e)}return e}function E(p,a,e,c,m=null,n=()=>{},u=0){a>>>=0;const g=e%4294967296,b=Math.floor(e/4294967296);let d=null,f=null,l=null,v=null,F=null,P=null;const X=()=>{const N=p();N!==d&&(d=N,f=new Uint8Array(d),l=new Int32Array(d),
v=new Uint32Array(d))};X();const z=I(l,a,u);null!==m&&Atomics.store(m,2,z.Ub);const w=(N,ja)=>{const ha=c().buffer;ha!==F&&(F=ha,P=new Uint8Array(ha));return N+ja<=P.length?P:null},r=(N,ja,ha,na,xa)=>{for(let sa=0;sa<xa;sa++)N[ja+sa]=ha[na+sa]},x=N=>{for(null!==m&&Atomics.store(m,3,N);0!==Atomics.compareExchange(l,N>>>2,0,z.Ub);)if(null!==m&&0!==Atomics.load(m,5))throw Atomics.store(m,3,0),S(),Error("processor output ended");},t=N=>{Atomics.store(l,N>>>2,0);null!==m&&Atomics.store(m,3,0)};let B=0;
const K=(N,ja)=>{X();N>>>=0;if(0===(N&2147483648))return 0;var ha=(N&2147483647)>>>12,na=Atomics.load(v,a+148+4*(ha>>>10)>>>2);if(0===na)return 0;ha=na+24*(ha&1023);na=ha>>>2;if(0<=z.za){if(Atomics.store(v,z.za,ha),na=Atomics.load(v,na),0===(na&4096)||0!==((na^N)&4095))return Atomics.store(v,z.za,1),0}else for(;;){const xa=Atomics.load(v,na);if(0===(xa&4096)||0!==((xa^N)&4095))return 0;if(Atomics.compareExchange(v,na,xa,xa+8192)===xa)break}B=ha;N=Atomics.load(v,ha+4>>>2);return v[N>>>2]!==ja||v[ha+
16>>>2]!==g||v[ha+20>>>2]!==b?(S(),0):N},S=()=>{0!==B&&(0<=z.za?Atomics.store(v,z.za,1):Atomics.sub(v,B+0>>>2,8192),B=0)},ea=N=>{N=K(N,3);if(0!==N){4294967295===Atomics.add(v,N+24>>>2,1)&&Atomics.add(v,N+28>>>2,1);x(N+4);try{const ja=v[N+16>>>2],ha=v[N+32>>>2]>>>2;for(let na=0;na<ja;na++){const xa=v[ha+na]+0>>>2;Atomics.add(l,xa,1);Atomics.notify(l,xa)}}finally{t(N+4),S()}}},ya=(N,ja,ha,na,xa)=>{const sa=Math.min(xa,v[N+8>>>2]-ja);r(f,N+32+ja,ha,na,sa);r(f,N+32,ha,na+sa,xa-sa)},La=(N,ja,ha,na,xa)=>
{var sa=v[N+8>>>2];ja%=sa;sa=Math.min(xa,sa-ja);r(ha,na,f,N+32+ja,sa);r(ha,na+sa,f,N+32,xa-sa)},kb=new Uint8Array(4),Fb=new Uint32Array(kb.buffer),qb=()=>{n("a processor cannot pass shared objects through rings or snapshots, as the audio thread may not hold or give them back; pass them in Audio.start's argument");return 0},hc=(N,ja,ha,na)=>{N=K(N,1);if(0===N)return 0;let xa=0,sa=0;x(N+4);try{const Wa=v[N+20>>>2];if(0===Wa)return 0;const Qa=v[N+16>>>2];La(N,Qa,kb,0,4);sa=Fb[0];if(0!==(sa&2147483648))return qb();
if(null===ja){if(sa<=na)return 0}else{if(0===ha||sa>na)return sa+1;La(N,Qa+4,ja,ha,sa)}v[N+16>>>2]=(Qa+4+sa)%v[N+8>>>2];v[N+20>>>2]=Wa-4-sa;xa=v[N+28>>>2]}finally{t(N+4),S()}ea(xa);return sa+1},yb=(N,ja,ha)=>{N=K(N,0);if(0===N)return-1;try{ja>>>=0;var na=0!==(ja&3)||ja+4>v[N+8>>>2]?-1:N+32+ja>>>2;return 0>na?-1:ha(na)>>>0}finally{S()}};return{region_create:()=>0,region_size:N=>{N=K(N,0);if(0===N)return 0;N=v[N+8>>>2];S();return N},region_lock:()=>0,region_unlock:()=>{},region_read:()=>0,region_write:()=>
0,region_poisoned:N=>{N=K(N,0);if(0===N)return 0;N=0!==v[N+16>>>2]?1:0;S();return N},atomic_load:(N,ja)=>yb(N,ja,ha=>Atomics.load(l,ha)),atomic_store:(N,ja,ha)=>yb(N,ja,na=>{Atomics.store(l,na,ha|0);return 0}),atomic_add:(N,ja,ha)=>yb(N,ja,na=>Atomics.add(l,na,ha|0)),atomic_cas:(N,ja,ha,na)=>yb(N,ja,xa=>Atomics.compareExchange(l,xa,ha|0,na|0)),ring_create:()=>0,ring_write:(N,ja,ha,na,xa)=>{ja>>>=0;ha>>>=0;na=w(ja,ha);N=null!==na?K(N,1):0;if(0===N)return 0;if(0!==xa)return S(),qb();xa=0;x(N+4);try{const sa=
v[N+8>>>2];if(4+ha>sa)return 2;const Wa=v[N+20>>>2];if(Wa+4+ha>sa)return 0;const Qa=v[N+16>>>2];Fb[0]=ha;ya(N,(Qa+Wa)%sa,kb,0,4);ya(N,(Qa+Wa+4)%sa,na,ja,ha);v[N+20>>>2]=Wa+4+ha;xa=v[N+24>>>2]}finally{t(N+4),S()}ea(xa);return 1},ring_read:(N,ja,ha)=>{ja>>>=0;ha>>>=0;const na=w(ja,ha);return null!==na?hc(N,na,ja,ha):0},ring_drop:(N,ja)=>hc(N,null,0,ja>>>0),ring_used:N=>{N=K(N,1);if(0===N)return 0;x(N+4);const ja=v[N+20>>>2];t(N+4);S();return ja},ring_signal:(N,ja)=>{N=K(N,1);if(0===N)return 0;ja=v[N+
(0!==ja?28:24)>>>2];S();return ja},snapshot_create:()=>0,snapshot_publish:(N,ja,ha,na,xa)=>{ja>>>=0;ha>>>=0;na=w(ja,ha);N=null!==na?K(N,2):0;if(0===N)return 0;try{const Wa=v[N+8>>>2];if(0!==xa)return qb();if(ha>Wa)return 0;x(N+4);try{xa=N+16>>>2;var sa=Atomics.load(v,xa);const Qa=N+40>>>2;if(0!==((0!==sa?Atomics.load(v,Qa+sa-1):0)&2147483648))return qb();sa%=2;const lb=(N+32>>>2)+sa,rb=Atomics.load(v,lb)|1;Atomics.store(v,lb,rb);Atomics.load(v,lb);r(f,N+48+sa*Wa,na,ja,ha);Atomics.store(v,Qa+sa,ha);
Atomics.store(v,lb,rb+1);Atomics.store(v,xa,sa+1);4294967295===Atomics.add(v,N+24>>>2,1)&&Atomics.add(v,N+28>>>2,1)}finally{t(N+4)}return 1}finally{S()}},snapshot_read:(N,ja,ha)=>{ja>>>=0;ha>>>=0;const na=w(ja,ha);N=null!==na?K(N,2):0;if(0===N)return 0;try{for(;;){const sa=Atomics.load(v,N+16>>>2);if(0===sa)return 0;var xa=sa-1;const Wa=(N+32>>>2)+xa,Qa=Atomics.load(v,Wa);if(0!==(Qa&1))continue;const lb=Atomics.load(v,(N+40>>>2)+xa),rb=v[N+8>>>2];xa=N+48+xa*rb;const ic=0!==(lb&2147483648),Nb=Math.min(lb,
rb);!ic&&0!==ja&&Nb<=ha&&r(na,ja,f,xa,Nb);if(Atomics.compareExchange(v,Wa,Qa,Qa)===Qa)return ic?qb():Nb+1}}finally{S()}},snapshot_seq:N=>{N=K(N,2);if(0===N)return 0;N=4294967296*Atomics.load(v,N+28>>>2)+Atomics.load(v,N+24>>>2);S();return N},signal_create:()=>0,signal_notify:N=>ea(N),signal_seq:N=>{N=K(N,3);if(0===N)return 0;N=4294967296*Atomics.load(v,N+28>>>2)+Atomics.load(v,N+24>>>2);S();return N},blob_create:()=>0,blob_size:N=>{N=K(N,4);if(0===N)return 0;N=v[N+8>>>2];S();return N},blob_read:(N,
ja,ha,na)=>{ja>>>=0;ha>>>=0;na>>>=0;const xa=w(ha,na);N=null!==xa?K(N,4):0;if(0===N)return 0;const sa=v[N+8>>>2];na=ja<sa?Math.min(na,sa-ja):0;r(xa,ha,f,N+16+ja,na);S();return na},retain:()=>0,release:()=>{}}}function L(p,a,e){const c=Atomics.load(e,2);2>c||(p=new Int32Array(p()),e=Atomics.load(e,3),0!==e&&Atomics.compareExchange(p,e>>>2,c,0),34>c&&Atomics.store(p,((a>>>0)+16>>>2)+c-2,0))}function R(p){return String(p?.message??p)}function Y(p,a,e=new Map){const c=u=>{const g=p().buffer;return D(g,
u,C(g,u))},m={};for(var n of Ic)m[n]=u=>a(c(u));n=u=>g=>{g=c(g);const b=e.get(g);void 0===b?a(`Timer '${g}' does not exist`):(u&&e.delete(g),a(`${g}: ${(M()-b).toFixed(3)}ms`))};m["console.caller"]=()=>{};m["console.time"]=u=>e.set(c(u),M());m["console.timeLog"]=n(!1);m["console.timeEnd"]=n(!0);return m}function aa(p){let a=null,e=null;const c=n=>e??R(n),m={env:Y(()=>a,p.log,p.mb),rive_shared_v1:p.Rb(()=>a),rive_rt_v1:{now:p.now??M},rive_lane_v1:{error:(n,u)=>{e=D(a.buffer,n,u);p.de?.(e)},fuel_check:p.Db??
U}};void 0!==p.Kb&&(m[p.Kb]=p.yc(()=>a));try{const n=(new WebAssembly.Instance(p.module,m)).exports;a=n.memory;return{exports:n,memory:a,Cb:c}}catch(n){return{error:e??R(n)}}}function W(p,a,e=!1){try{const c=p.exports;c[e?"__riveLaneReset":"__riveLiftedStart"]?.();const m=a.input,n=c.__rive_lane_alloc(m.length)>>>0;(new Uint8Array(p.memory.buffer,n,m.length)).set(m);const u=c[a.prefix+a.Bb](n,m.length,...(a.md??[]));a.ua&&c.__rive_lane_free(n);return{result:u}}catch(c){return{error:p.Cb(c)}}}function qa(p){const a=
aa(p);p=void 0===a.error?W(a,p):a;return void 0===p.error?{...a,result:p.result}:p}function fa(p,a,e,c,m,n){let u=null;const g=P=>{u??=P};var b=M()+1E3,d="processor init overran its budget";const f=qa({module:p,Rb:P=>m(P,g),log:n,Db:()=>{if(M()>b)throw d;},prefix:Ob.processor,Bb:a,input:e,md:[c.sampleRate,c.be,c.channels],ua:!0});if(void 0!==f.error||null!==u)return{error:f.error??u};b=Infinity;d="processor overran its block budget";const l=f.exports,v=f.memory;let F=null;return{Ia:{Pb(P,X,z,w=0){0<
w&&(b=M()+w);try{const r=l.__rive_processor_process(P,X)>>>0;if(null!==u)return u;const x=P*c.channels;if(null===F||F.buffer!==v.buffer||F.byteOffset!==r||F.length!==x)F=new Float32Array(v.buffer,r,x);z(F);l.__riveFrameMinor?.();return null}catch(r){return f.Cb(r)}finally{b=Infinity}}}}}function za(p,a){a=performance.now()+a;for(let e=1;;e++){if(p())return!0;if(0===(e&63)&&performance.now()>=a)return!1}}function Ja(){const p=new MessageChannel;return new Promise(a=>{p.port1.onmessage=()=>{p.port1.close();
a()};p.port2.postMessage(0)})}function Ra(p,a,e,c){const m={},n={rive_rt_v1:{now:()=>{if(null!==e.view&&0!==Atomics.load(e.view,e.stop))throw Error("stopped by another part");return performance.now()+c},budget_exceeded:u=>{e.Ta=u;throw Error("execution exceeded timeout");},error:(u,g)=>{e.ma=[u,g]},debug_enter:()=>{},debug_line:()=>0,debug_leave:()=>{}},rive_parallel_v1:{waiting:()=>{}}};for(const u of WebAssembly.Module.imports(p)){let g,b;p=(g=m)[b=u.module]??(g[b]={});"memory"===u.kind?p[u.name]=
a:"function"===u.kind&&(p[u.name]=n[u.module]?.[u.name]??(()=>{throw Error(`parallel code called the host through ${u.module}.${u.name}`);}))}return m}function Ea(){function p(u,g,b){-1===Atomics.compareExchange(m,48,-1,u)&&(u=g.state,null!==u.ma?(m[49]=2,m[50]=u.ma[0],m[51]=u.ma[1]):0<=u.Ta?(m[49]=3,m[52]=u.Ta):(m[49]=1,b=(new TextEncoder).encode(String(b?.message??b)).subarray(0,512),(new Uint8Array(m.buffer,4544,b.length)).set(b),m[53]=b.length),Atomics.store(g.view,g.state.stop,1))}function a(u){var g=
128+16*n;if(Atomics.compareExchange(m,g+1,u,0)!==u)return!1;u=m[g+2];g=m[32];const b=c.get(m[33]);if(void 0===b)return!0;var d=b.memory.buffer;b.buffer!==d&&(b.buffer=d,b.view=new Int32Array(d));d=b.view;var f=m[34]>>>0;const l=b.state;l.ma=null;l.Ta=-1;l.view=d;l.stop=f+640>>>2;var v=b.exports;0!==b.Ic&&(v.__riveCallSpill.value=b.Ic+65520);try{v.__riveLoadGlobals(m[35])}catch(z){return p(u,b,z),!0}const F=d[f+12>>>2],P=d[f>>>2],X=d[f+4>>>2];f=d[f+8>>>2]>>>2;v=v.__riveParallelCall;for(let z=u;z<F&&
0===Atomics.load(d,l.stop);z+=g)try{v(P,d[f+z],X)}catch(w){p(u,b,w);break}return!0}async function e(){if(String(n)!==globalThis.process?.env?.RIVE_PARALLEL_DEAF_THREAD){var u=Atomics.load(m,0),g=()=>Atomics.load(m,0)!==u,b=globalThis.navigator?.userAgent??"";b="function"===typeof Atomics.waitAsync&&!(b.includes("AppleWebKit/")&&!b.includes("Chrome/"))&&void 0===globalThis.process?.env?.RIVE_PARALLEL_TIMED_WAITS;Atomics.store(m,54,b?1:2);for(var d=performance.now();;)if(za(g,.05))u=Atomics.load(m,
0),Atomics.store(m,16*n+131,u),a(u)&&Atomics.store(m,128+16*n,u);else{Atomics.add(m,16,1);if(b){const f=Atomics.waitAsync(m,0,u);f.async&&await f.value}else 2<=performance.now()-d?(await Ja(),d=performance.now()):Atomics.wait(m,0,u,2);Atomics.sub(m,16,1)}}}const c=new Map;let m=null,n=-1;return{message(u){var g=u?.riveParallelTeam;if(void 0!==g)return m=new Int32Array(g.words),n=g.index,e(),!0;g=u?.riveParallelVm;if(void 0!==g){u=new Int32Array(g.ready);const d={ma:null,Ta:-1,view:null,stop:0};try{var b=
new WebAssembly.Module(g.bytes);const f=g.memory,l=(new WebAssembly.Instance(b,Ra(b,f,d,performance.timeOrigin-g.origin))).exports,v=void 0===l.__riveSpillFloor?0:g.spill;0!==v&&(l.__riveSpillFloor.value=v);c.set(g.key,{exports:l,memory:f,state:d,Ic:v,buffer:null,view:null});Atomics.store(u,n,1)}catch(f){Atomics.store(u,n,2)}Atomics.notify(u,n);return!0}b=u?.riveParallelDrop;return void 0!==b?(c.delete(b),!0):!1}}}function Pa(p){function a(b){for(n??={aa:new Int32Array(new SharedArrayBuffer(5056)),
Aa:[],Ib:[]};n.Aa.length+1<Math.min(b,64);){const d=n.Aa.length,f=p.start();if(null===f)break;f.postMessage({riveParallelTeam:{words:n.aa.buffer,index:d}});n.Aa.push(f)}return n}function e(b){const d=n.Ib[b];if(void 0===d)return!0;if(Atomics.load(n.aa,16*b+131)===d)return!1;n.Ib[b]=void 0;return!0}function c(b,d,f){const l=n.aa,v=128+16*d;Atomics.load(l,v+1)===b.$a&&(0===Atomics.load(b.view,b.stop)&&1E3<=f-b.pd&&b.Fa(Error("a thread of the page's team did not start its part of a parallel call within 1000 ms")),
0!==Atomics.load(b.view,b.stop)?Atomics.compareExchange(l,v+1,b.$a,0)===b.$a&&(n.Ib[d]=Atomics.load(l,v+3),b.Lc.add(d)):1<=f-b.Uc&&(b.Uc=f,Atomics.notify(l,0)))}function m(b,d){const f=n.aa;for(const l of b.uc){const v=128+16*l;for(let F=1;Atomics.load(f,v)!==b.$a;F++)if(0===(F&1023)){if(b.Lc.has(l))break;if(0===Atomics.load(b.view,b.stop)&&void 0!==d)try{d()}catch(P){b.Fa(P)}c(b,l,performance.now())}}}let n=null,u=1,g=null;return{Hn:function(b,d,f){const l=b.instance.exports;if(1>=f||!p.vd()||void 0===
l.__riveParallelCall||void 0===l.__riveSaveGlobals||void 0===l.__riveRawAlloc)return null;({Aa:f}=a(f));if(0===f.length)return null;const v=X=>{try{return l.__riveRawAlloc(X)>>>0}catch{return 0}},F=v(Math.max(l.__riveGlobalBytes.value,4));if(0===F)return null;const P={key:u++,qc:F,ready:new Int32Array(new SharedArrayBuffer(4*f.length)),Qb:!1};f.forEach((X,z)=>{const w=v(65520);0===w?Atomics.store(P.ready,z,2):X.postMessage({riveParallelVm:{key:P.key,bytes:d,memory:b.memory,spill:w,ready:P.ready.buffer,
origin:performance.timeOrigin}})});return P},ready:async function(b){const d=performance.now()+1E4;for(;b.ready.some(f=>0===f)&&performance.now()<d;)await new Promise(f=>setTimeout(f,1))},release:function(b){for(const d of n?.Aa??[])d.postMessage({riveParallelDrop:b.key})},Gn:function(b,d,f,l){if(d?.Qb)throw Error("parallel calls cannot nest");if(0!==(f&3))throw Error("parallel call control block is not aligned");var v=b.memory.buffer;b.Sc?.buffer!==v&&(b.Sc=new Int32Array(v));const F=b.Sc;v=F[f+
12>>>2];const P=[];for(var X=0;X<(d?.ready.length??0)&&P.length+1<v;X++)1===Atomics.load(d.ready,X)&&e(X)&&P.push(X);X=P.length+1;0!==F[f+16>>>2]&&(v=X,F[f+12>>>2]=v);F[f+16>>>2]=X>=v?1:0;for(var z of[128,256,384,512,516,640,20])Atomics.store(F,f+z>>>2,0);const w=b.instance.exports;b=w.__riveParallelCall;z=F[f+0>>>2];const r=F[f+4>>>2],x=F[f+8>>>2]>>>2;if(1===X){for(d=0;d<v;d++)b(z,F[x+d],r);return 1}const t=n.aa;d.Qb=!0;try{w.__riveSaveGlobals(d.qc);t[32]=X;t[33]=d.key;t[34]=f;t[35]=d.qc;Atomics.store(t,
48,-1);const K=Atomics.load(t,0)+1|0||1;P.forEach((ea,ya)=>{ea=128+16*ea;t[ea+2]=ya+1;Atomics.store(t,ea+1,K)});Atomics.store(t,0,K);0!==Atomics.load(t,16)&&Atomics.notify(t,0);let S=null;var B=performance.now();g={uc:P,$a:K,view:F,stop:f+640>>>2,pd:B,Uc:B,Lc:new Set,Fa(ea){S??=ea;-1===Atomics.compareExchange(t,48,-1,0)&&Atomics.store(F,f+640>>>2,1)}};for(B=0;B<v&&0===Atomics.load(F,f+640>>>2);B+=X)try{b(z,F[x+B],r)}catch(ea){g.Fa(ea);break}m(g,w.__riveFuelCheck);if(0<Atomics.load(t,48)){const ea=
t[49];if(2===ea)l.ma(t[50],t[51]);else if(3===ea&&(l.rd(t[52]),null!==S))throw S;const ya=new Uint8Array(t[53]);ya.set(new Uint8Array(t.buffer,4544,ya.length));throw Error(1===ea?(new TextDecoder).decode(ya):"parallel part trapped");}if(null!==S)throw S;return X}finally{d.Qb=!1,g=null}},waiting:function(){const b=g;if(null!==b){var d=performance.now();for(const f of b.uc)c(b,f,d)}},message:Ea().message,he(b){b=Math.trunc(b??NaN);return Number.isFinite(b)?Math.min(Math.max(b,1),64):Math.min(globalThis.navigator?.hardwareConcurrency??
1,8)},state(){const b=null===n?0:Atomics.load(n.aa,54);return{team:n?.Aa.length??0,waits:1===b?"async":2===b?"timed":"none"}}}}function bb(p){p=[0,...p,11];return new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,p.length+2,1,p.length,...p])}function Ha(p){let a=0,e=8;const c=()=>{const [d,f]=Ma(p,e);e=f;return d},m=()=>{const d=p[e++];123===d&&(a=Math.max(a,1));return 99!==d&&100!==d},n=()=>{var d=p[e++];if(253===d)d=c(),a=Math.max(a,256<=d&&275>=d?2:1),11>=d||92===d||93===d?(c()&
64&&c(),c()):12===d||13===d?e+=16:21<=d&&34>=d?e+=1:84<=d&&91>=d&&(c()&64&&c(),c(),e+=1);else if(252===d){d=c();if(d>=oa.length)return!1;for(let f=0;f<oa[d];f++)c()}else if(254===d)3===c()?e+=1:(c()&64&&c(),c());else if(40<=d&&62>=d)c()&64&&c(),c();else if(2<=d&&4>=d)123===p[e]&&(a=Math.max(a,1)),c();else if(14===d)for(d=c();0<=d&&e<p.length;d--)c();else if(28===d)for(d=c();0<d&&e<p.length;d--){if(!m())return!1}else if(17===d||19===d)c(),c();else if(67===d||68===d)e+=67===d?4:8;else if(32<=d&&38>=
d||da.includes(d))c();else if(!(1>=d||5===d||11===d||15===d||26===d||27===d||209===d||69<=d&&196>=d))return!1;return!0};for(;e<p.length;){var u=p[e];const [d,f]=Ma(p,e+1);e=f;if(1===u)for(u=c();0<u&&e<p.length;u--){if(96!==p[e++])return-1;for(var g=0;2>g;g++)for(var b=c();0<b&&e<p.length;b--)if(!m())return-1}else if(10===u)for(u=c();0<u&&e<p.length;u--){g=Math.min(c()+e,p.length);for(b=c();0<b&&e<g;b--)if(c(),!m())return-1;for(;e<g;)if(!n())return-1}e=f+d}return a}function Ma(p,a){let e=0,c=0,m;do m=
p[a++],e|=(m&127)<<c,c+=7;while(m&128);return[e>>>0,a]}function Sa(p){const a=[];do{const e=p&127;p>>>=7;a.push(p?e|128:e)}while(p);return a}function hb(p){const a=[];for(let e=8;e<p.length;){const [c,m]=Ma(p,e+1);a.push({id:p[e],at:e,body:m,end:m+c});e=m+c}return a}function zb(p){const a=[];for(const e of hb(p)){if(0!==e.id)continue;const [c,m]=Ma(p,e.body);Z.some(n=>n.length===c&&n.every((u,g)=>p[m+g]===u))&&a.push(p.subarray(m+c,e.end))}return a}function Ab(p){var a=hb(p);const e=a.find(u=>8===
u.id);var c=a.filter(u=>u!==e);if(void 0===e||!c.some(u=>7===u.id))return p;const m=Ma(p,e.body)[0];a=[p.subarray(0,8)];for(var n of c){c=p.subarray(n.body,n.end);if(7===n.id){const [u,g]=Ma(p,n.body);c=Array.from("__riveLiftedStart",b=>b.charCodeAt(0));c=Uint8Array.from([...Sa(u+1),...p.subarray(g,n.end),...Sa(c.length),...c,0,...Sa(m)])}a.push(Uint8Array.from([n.id,...Sa(c.length)]),c)}p=new Uint8Array(a.reduce((u,g)=>u+g.length,0));n=0;for(const u of a)p.set(u,n),n+=u.length;return p}function Gb(p){var a=
hb(p),e=a.find(P=>5===P.id);const c=a.find(P=>2===P.id);if(void 0===e||void 0===c)return{X:p,memory:null};let [m,n]=Ma(p,e.body);var u=p[n++];if(1!==m||0===(u&2))return{X:p,memory:null};const [g,b]=Ma(p,n);var d=u&1?Ma(p,b)[0]:65536,f="function"===typeof SharedArrayBuffer&&!1!==globalThis.crossOriginIsolated,l=d;u=null;if(f)for(l=Math.min(d,32768);;)try{u=new WebAssembly.Memory({initial:g,maximum:l,shared:f});break}catch(P){if(!(P instanceof RangeError)||l<=g)throw P;l=Math.max(g,l>>>1)}else u=new WebAssembly.Memory({initial:g,
maximum:l});d=P=>[...Sa(P.length),...Array.from(P,X=>X.charCodeAt(0))];l=[...d(ua[0]),...d(ua[1]),2,f?3:1,...Sa(g),...Sa(l)];const [v,F]=Ma(p,c.body);f=[p.subarray(0,8)];for(const P of a)P!==e&&(a=p.subarray(P.body,P.end),P===c&&(a=Uint8Array.from([...Sa(v+1),...p.subarray(F,P.end),...l])),f.push(Uint8Array.from([P.id,...Sa(a.length)]),a));p=new Uint8Array(f.reduce((P,X)=>P+X.length,0));e=0;for(const P of f)p.set(P,e),e+=P.length;return{X:p,memory:u}}function jc(p){var a=hb(p);const e=a.find(b=>11===
b.id);if(void 0===e)return p;let [c,m]=Ma(p,e.body);const n=[Uint8Array.from(Sa(c))];for(var u=0;u<c;u++){var g=void 0;[g,m]=Ma(p,m);2===g&&(m=Ma(p,m)[1]);if(1!==g)for(g=p[m++];11!==g;g=p[m++])m=Ma(p,m)[1];const [b,d]=Ma(p,m);n.push(Uint8Array.from([1,...Sa(b)]),p.subarray(d,d+b));m=d+b}u=[p.subarray(0,8)];for(const b of a)a=b===e?sb(n):p.subarray(b.body,b.end),u.push(Uint8Array.from([b.id,...Sa(a.length)]),a);return sb(u)}function sb(p){const a=new Uint8Array(p.reduce((c,m)=>c+m.length,0));let e=
0;for(const c of p)a.set(c,e),e+=c.length;return a}function kc(p,a,e,c){switch(c){case 0:return p();case 1:return p(a[e]);case 2:return p(a[e],a[e+1]);case 3:return p(a[e],a[e+1],a[e+2]);case 4:return p(a[e],a[e+1],a[e+2],a[e+3]);case 5:return p(a[e],a[e+1],a[e+2],a[e+3],a[e+4]);case 6:return p(a[e],a[e+1],a[e+2],a[e+3],a[e+4],a[e+5]);case 7:return p(a[e],a[e+1],a[e+2],a[e+3],a[e+4],a[e+5],a[e+6]);case 8:return p(a[e],a[e+1],a[e+2],a[e+3],a[e+4],a[e+5],a[e+6],a[e+7]);default:return p(...a.subarray(e,
e+c))}}const Ic="console.caller console.log console.debug console.info console.warn console.error".split(" "),Jc=[["rive_rt_v1","now",["job","worker"],null],["rive_lanes_v1","wait_within",[],"blocks on a signal, which only the main lane may; a worker awaits Signal.next or Port.receive instead"],["rive_shared_v1","region_lock",["job","worker"],"locks a shared region, which the audio thread may not wait on; share through atomics, rings and snapshots instead"],["rive_shared_v1","read_done",[],null],
["rive_shared_v1",null,["job","worker","processor"],null],["rive_lane_v1",null,["job","worker","processor"],null],["rive_job_v1",null,["job"],null],["rive_worker_v1",null,["worker"],null],["env","console.caller",["job","worker","processor"],null],["env","console.log",["job","worker","processor"],null],["env","console.debug",["job","worker","processor"],null],["env","console.info",["job","worker","processor"],null],["env","console.warn",["job","worker","processor"],null],["env","console.error",["job",
"worker","processor"],null],["env","console.time",["job","worker"],null],["env","console.timeLog",["job","worker"],null],["env","console.timeEnd",["job","worker"],null]],Bb=[["rive.jobs","job"],["rive.workers","worker"],["rive.audio","processor"]],Ob={job:"__rive_job_",worker:"__rive_worker_",processor:"__rive_processor_"},lc={starting:0,running:1,done:2,failed:3,stopped:4},J=new Map,M=void 0!==globalThis.performance?()=>globalThis.performance.now():Date.now,U=()=>{},V=[253,12,...Array(16).fill(0)],
ba=bb([...V]),ia=bb([...V,...V,253,128,2]),oa=[0,0,0,0,0,0,0,0,2,1,2,1,2,1,2,1,1,1],da=[12,13,16,18,63,64,65,66,208,210],Z=Bb.map(([p])=>Array.from(p,a=>a.charCodeAt(0))),ua=["rive_parallel_v1","memory"];(function(p){function a(A,H=null){return{ud:k(ta.Ud,A,H),ha:ta.ha,La:ta.La,kb:ta.kb,Ka:ta.Ka,Jb:ta.Jb,ua:ta.ua,Ya:Oa}}function e(A){Pb??={Hc:Kc(ba),Ec:Kc(ia)};A=[A,...zb(A)];if(Pb.Hc&&Pb.Ec||A.every(H=>Kc(H)))return null;A=Math.max(...A.map(Ha));return!Pb.Hc&&0<A?"this browser lacks WebAssembly SIMD, so this file's scripts are off; bake with wasmSimd: off to support it":
Pb.Ec||2!==A?null:"this browser lacks WebAssembly relaxed SIMD, so this file's scripts are off; bake with wasmSimd: on to support it"}function c(A){const {X:H,memory:O}=Gb(A.X);A.ib=O;return H}function m(A,H){null!==H&&null!==A.instance&&(A.wa=tb.Hn(A,H,A.Ac()))}function n(A,H){const O=h(a(A.P),()=>{if(null===A.memory)throw Error("script passed memory to the host while its module was still starting");return A.memory});if(null!==A.ib){let T;const ca=O[T=ua[0]]??(O[T]={});ca[ua[1]]=A.ib;const ka=ca.size,
la=Lc(A);ca.size=()=>la&&1<ka()?tb.he(Fa.parallelParts):1;const ma=O.rive_rt_v1,pa=ma.budget_exceeded;ma.budget_exceeded=Ba=>{A.ic=!0;return pa(Ba)};const Aa={ma:(Ba,Ta)=>ma.error(Ba,Ta),rd:Ba=>A.ic?void 0:pa(Ba)};ca.run=Ba=>{A.ic=!1;return tb.Gn(A,A.wa,Ba>>>0,Aa)};ca.waiting=tb.waiting;A.Ac=ca.size}for(const T of WebAssembly.Module.imports(H))if("function"===T.kind){let ca,ka,la,ma;(la=(ca=O)[ka=T.module]??(ca[ka]={}))[ma=T.name]??(la[ma]=q(T.module,T.name))}return O}function u(A,H){const O=ta.La();
for(const {name:T}of WebAssembly.Module.exports(H)){if(!T.startsWith("__rive"))continue;H=3*T.length+1;const ca=ta.kb(H);ta.Xc(T,ca,H);ta.exports._rive_web_vm_module_export(A.P.g,ca)}ta.Ka(O);A=ta.exports._rive_web_vm_start_refusal(A.P.g);if(0!==A)throw Error(ta.Oa(A));}function g(A,H){A.memory=H.exports.memory;A.X=null;A.td=Object.keys(H.exports).filter(pa=>pa.startsWith("__riveCall")).map(pa=>H.exports[pa]).filter(pa=>{if(!(pa instanceof WebAssembly.Global))return!1;try{return pa.value=pa.value,
!0}catch{return!1}});A.sd=[];const O=ta.exports._rive_web_vm_start_fuel(A.P.g),T=H.exports.__riveFuelArm,ca=H.exports.__riveFuelEnd,ka=0<O&&void 0!==T&&void 0!==ca,la=ta.exports._rive_web_vm_booting;la(A.P.g);const ma=ta.La();A.instance=H;try{ka&&T(O),H.exports.__riveLiftedStart?.(),ka&&ca()}catch(pa){throw A.instance=null,ta.Ka(ma),A.P.j=null,pa;}finally{la(0)}}async function b(A){try{const T=Ab(c(A)),ca=await WebAssembly.compile(T),ka=Lc(A)&&null!==Qb?jc(T):null;if(0!==A.P.g){u(A,ca);var H=F(ca);
Ad(ca);var O=await WebAssembly.instantiate(ca,n(A,ca));await H;0!==A.P.g&&(g(A,O),m(A,ka),null!==A.wa&&await tb.ready(A.wa))}}catch(T){A.error=R(T)}}function d(A,H){if(A.length!==H.length)return!1;for(let O=0;O<A.length;O++)if(A[O]!==H[O])return!1;return!0}function f(A,H,O){A={X:A,module:H,error:O,Ga:new Set,Fb:null};Hb.push(A);8<Hb.length&&Hb.shift();return A}function l(A,H){if(!Bd(A)){f(A,H,null);for(const O of Cd())O.postMessage({riveLane:{bytes:A,module:H}})}}function v(A,H){for(const ca of WebAssembly.Module.imports(A)){a:{A=
H;var O=ca.module,T=ca.name;for(const [ka,la,ma,pa]of Jc)if(O===ka&&(null===la||T===la)){A=ma.includes(A)?null:pa??"";break a}A=""}if(null!==A)throw Error("lane module imports "+ca.module+"."+ca.name+", which it cannot reach");}}function F(A,H=!1){const O=[];for(const [T,ca]of Bb)for(const ka of WebAssembly.Module.customSections(A,T)){const la=Ab(new Uint8Array(ka));if(Bd(la))continue;const ma=pa=>{v(pa,ca);l(la,pa)};if(H)try{ma(new WebAssembly.Module(la))}catch(pa){}else O.push(WebAssembly.compile(la).then(ma).catch(()=>
{}))}return Promise.all(O)}function P(A,H,O){let T=Hb.find(ca=>ca.Ga.has(A));if(void 0===T){const ca=H();T=Hb.find(ka=>d(ka.X,ca));if(void 0===T){T=f(ca,null,null);try{const ka=new WebAssembly.Module(ca);v(ka,O);T.module=ka}catch(ka){T.error=R(ka)}}T.Ga.add(A);8<T.Ga.size&&T.Ga.delete(T.Ga.values().next().value)}return T}function X(A=!1,H=0){return(O,T)=>A?E(()=>ta.ha().buffer,ta.exports._rive_shared_table(),H,O,null,T):h(a({g:1,j:null,h:!1,Ya:Oa},"rive_shared_v1"),O,"rive_shared_v1").rive_shared_v1}
function z(A){A=ta.$d(A);if(null!==A)throw A;}function w(A){const H=A.Fb;A.Fb=null;if(null!==H)return H.mb.clear(),H;const O={Ia:0,jc:null,Fc:0,mb:new Map,reset:!1};return Object.assign(O,aa({module:A.module,Kb:"rive_job_v1",yc:()=>({cancelled:()=>O.jc(),reuse_pages:()=>O.Fc}),Rb:X(),log:T=>ta.Hb(O.Ia,T),mb:O.mb,now:Mc,Db:()=>z(O.Ia)}))}function r(){var A=Fa.audioWorkletUrl;if("string"===typeof A)return A;A=p.riveAudioWorkletSource;if(mc()||"string"!==typeof A)return null;Dd??=URL.createObjectURL(new Blob([A],
{type:"text/javascript"}));return Dd}function x(){return mc()||!0===globalThis.crossOriginIsolated?"undefined"!==typeof SharedArrayBuffer&&(ta?.memory()??va.memory)?.buffer instanceof SharedArrayBuffer?void 0!==p.riveScenePage?xa():t():"real time audio needs librive built with threads":"real time audio needs cross origin isolation"}function t(){if(null===r())return"real time audio needs riveScripting.audioWorkletUrl";if("undefined"===typeof AudioContext)return"real time audio needs Web Audio";const A=
Fa.audioContext;return"closed"===A?.state?"real time audio cannot start on a closed AudioContext":Nc.get(A)?.ya?"real time audio stalled the host's AudioContext; hand riveScripting a new one":null}function B(){let A=[],H=null;return{ka(O){null!==H?H(O):A.push(O)},open(O){H=O;for(const T of A)H(T);A=[]},Fa(O){for(const T of A)Rb({id:T.id,kind:"failed",text:O});A=[]}}}function K(A){for(const H of[...va.ja.keys()])Rb({id:H,kind:"failed",text:A})}function S(A,H,O,T,ca,ka=ca){let la=!1,ma=-1,pa=0;const Aa=
setInterval(()=>{if("closed"===A.state)clearInterval(Aa),ka("script audio context closed");else{var Ba=Atomics.load(H,0),Ta=(0<va.ja.size||null!==va.da||0<pa)&&"running"===A.state;pa=Ba===ma&&Ta?pa+1:0;ma=Ba;Ba=la?0!==Atomics.load(H,1)?30:T:O;pa>=Ba&&(clearInterval(Aa),ca(la?"processor stalled the audio thread":"script audio worklet never answered"))}},50);return{ready(){la=!0;pa=0},stop:()=>clearInterval(Aa)}}function ea(A,H){return{context:A,ka:H.ka,Ja:new Set,le:H,W:null,ya:null}}function ya(A,
H,O=!0){A.le.Fa(H);va.output===A&&(va.output=null);O&&void 0===Fa.audioContext&&A.context.close?.()}function La(A){let H=Nc.get(A);void 0===H&&(H={aa:new Int32Array(new SharedArrayBuffer(24)),ya:!1},Nc.set(A,H),A.addEventListener("statechange",()=>{"closed"!==A.state||H.ya||Oc(H.aa)}));return H}function kb(){const A=globalThis.navigator?.audioSession;"auto"===A?.type&&(A.type="playback")}function Fb(A,H=()=>A.resume()){if(!Pc.has(A)){Pc.add(A);var O=["pointerdown","pointerup","keydown","touchend"],
T=()=>H(),ca=setTimeout(()=>console.warn("script audio waits for a click, tap or key press on the page"),1E3),ka=()=>{if("running"===A.state||"closed"===A.state){Pc.delete(A);clearTimeout(ca);A.removeEventListener("statechange",ka);for(const la of O)globalThis.removeEventListener(la,T,{capture:!0})}};for(const la of O)globalThis.addEventListener(la,T,{capture:!0});A.addEventListener("statechange",ka);ka()}}function qb(){kb();const A=new AudioContext;Fb(A);return A}function hc(A,H){let O=!0,T=!1;const ca=
()=>{O&&"running"===A.state&&(T=!0,A.suspend())};A.addEventListener("statechange",ca);ca();return()=>{O=!1;A.removeEventListener("statechange",ca);kb();const ka=globalThis.navigator?.userActivation;var la=globalThis.document?.permissionsPolicy??globalThis.document?.featurePolicy;la=(globalThis.top??globalThis)!==globalThis&&!1!==la?.allowsFeature?.("autoplay");(T||la||!1!==ka?.hasBeenActive)&&A.resume();"running"!==A.state&&Fb(A);H()}}function yb(A){A.port.onmessage=null;A.port.postMessage({kind:"end"});
A.disconnect()}function N(A=!1){const H=Fa.audioContext??(A?new AudioContext:qb()),O=B(),T=ea(H,O),ca=La(H);let ka=null,la=null;const ma=Aa=>{va.output===T&&(la?.stop(),K(Aa),ya(T,Aa,!1))};T.ya=Aa=>{la?.stop();null!==ka&&yb(ka);K(Aa);ya(T,Aa,!1)};const pa=()=>{la=S(H,ca.aa,Infinity,20,Aa=>rb(H,Aa),ma);null!==ka&&la.ready()};H.addEventListener("statechange",()=>{"closed"===H.state&&ma("script audio context closed")});H.audioWorklet.addModule(r()).then(()=>{ka=new AudioWorkletNode(H,"rive-processors",
Qc(Rc(ca.aa),Sc));ka.port.onmessage=Aa=>Rb(Aa.data);ka.connect(H.destination);la?.ready();O.open(Aa=>ka.port.postMessage(Aa))}).catch(Aa=>{la?.stop();ya(T,Sb(Aa))});A?T.W=hc(H,pa):pa();return T}function ja(){const A=Tc;Tc=Math.min(1E4,2*A);return A}function ha(A){A.port.postMessage({kind:"end"});A.port.close();$a===A&&($a=null)}function na(){null!==$a&&(0===Atomics.load($a.state,0)||0!==Atomics.load($a.state,3))&&Date.now()-$a.ec>$a.dc&&ha($a);if(null===$a){const A=new Int32Array(new SharedArrayBuffer(256)),
H=new Int32Array(new SharedArrayBuffer(24)),O=new MessageChannel;$a={state:A,Td:H,port:O.port1,ec:0,dc:1E4};p.riveScenePage.post({riveAudio:{...Rc(H),state:A.buffer,port:O.port2}},[O.port2]);Atomics.wait(A,0,0,2E3);$a.ec=Date.now();0!==Atomics.load(A,3)&&($a.dc=ja())}return $a}function xa(){if(Date.now()<Uc.Qc)return Uc.text;const {state:A}=na();if(0===Atomics.load(A,0))return"real time audio got no answer from its page";const H=Atomics.load(A,3);return 0===H?null:(new TextDecoder).decode((new Uint8Array(A.buffer,
16,H)).slice())}function sa(){const A=na(),H=A.state,O=A.Td,T=A.port,ca={get state(){return Ed[Atomics.load(H,2)]},get sampleRate(){return Atomics.load(H,1)}},ka=B(),la=ea(ca,ka);let ma=null,pa=!1,Aa=4;const Ba=()=>{"closed"===ca.state?Oc(O):0<Aa--&&setTimeout(Ba,1500)},Ta=(Ca,Ya=0)=>{ma.stop();ha(A);Ba();pa||(Uc={text:Ca,Qc:Date.now()+ja()});K(Ca);ya(la,Ca,!1);Qa(Ya)};ma=S(ca,O,Infinity,20,Ca=>Ta(Ca,3E3),Ta);T.onmessage=Ca=>{const Ya=Ca.data.kind;"ready"===Ya?(pa=!0,Tc=1E3,ma.ready(),ka.open(Ia=>
T.postMessage(Ia))):"unavailable"===Ya?Ta(Ca.data.text):Rb(Ca.data)};null!==va.da&&Wa(la);return la}function Wa(A){const H=va.da;if(null===H)A.ka({kind:"ring",at:0});else{var O=H.rate/A.context.sampleRate,T=new Int32Array(va.memory.buffer,va.da.at,3);Atomics.store(T,0,Atomics.load(T,1));Atomics.store(T,2,Math.ceil(1024*Math.max(1,O)));Atomics.notify(T,0);A.ka({...H,step:O})}}function Qa(A){clearTimeout(Fd);if(null===va.output&&null!==va.da){var H=new Int32Array(va.memory.buffer,va.da.at,3);Atomics.store(H,
2,0);Atomics.notify(H,0);Fd=setTimeout(lb,A)}}function lb(){null===va.output&&null!==va.da&&(null===x()?nc():Qa(1050))}function rb(A,H){La(A).ya=!0;for(const O of Vc.get(A)??[])O(H);va.output?.context===A&&va.output.ya?.(H)}function ic(A,H,O,T){const ca=0===Atomics.load(O,0)&&0===Atomics.load(O,1);0!==Atomics.load(O,4)||ca?H&&A.close():"running"===A.state&&(H?Gd.add(T):rb(A,"processor stalled the audio thread"))}function Nb(){const A=Fa.audioWorkletUrl;let H=Fa.audioContext;void 0===H&&(globalThis.nrdp.audio.output.open(),
H=new AudioContext);H.forceStart?.();const O=B(),T=ea(H,O),ca=new Int32Array(new SharedArrayBuffer(24));let ka=null,la=!1,ma=!1;const pa=Ca=>{if(!ma){ma=!0;Aa.stop();ka?.terminate();if(la){for(const Ya=M()+200;M()<Ya;);Oc(ca);K(Ca)}ya(T,Ca)}},Aa=S(H,ca,40,2,pa),Ba=Ca=>(...Ya)=>{try{Ca(...Ya)}catch(Ia){pa(Sb(Ia))}},Ta=Ba(()=>{(new AudioWorkletNode(H,"rive-processors",Qc(Rc(ca),Sc))).connect(H.destination);la=!0;Aa.ready();O.open(Ca=>ka.send(Ca))});fetch(A).then(Ca=>{if(!Ca.ok)throw Error(A+" answered HTTP "+
Ca.status);return Ca.text()}).then(Ca=>{if(!ma){var Ya=H.audioWorklet;Ya.active=!0;Ya.init(Ba(()=>{ma||(ka=globalThis.nrdp.thread.start({url:A,source:Ca,audio:H}),ka.addEventListener("raw-message",Ia=>"ready"===Ia.kind?Ta():Rb(Ia)))}))}}).catch(Ca=>pa(Sb(Ca)));return T}function nc(){va.output?.W&&void 0!==Fa.audioContext&&(va.output.context.close(),va.output=null);let A;(A=va).output??(A.output=void 0!==p.riveScenePage?sa():mc()?Nb():N());return va.output}function Ad(A){try{null===va.output&&!1!==
Fa.audioEarly&&void 0===Fa.audioContext&&!mc()&&Bb.some(([H,O])=>"processor"===O&&0<WebAssembly.Module.customSections(A,H).length)&&!0===globalThis.matchMedia?.("(hover: hover) and (pointer: fine)").matches&&0===globalThis.navigator?.maxTouchPoints&&"disallowed"!==globalThis.navigator?.getAutoplayPolicy?.("audiocontext")&&null===x()&&(va.output=N(!0))}catch{}}function Hd(A){const H=new Set([...va.ja.values()].map(O=>O.vc));for(const O of A.Ja){if(8>=A.Ja.size)break;H.has(O)||(A.Ja.delete(O),A.ka({kind:"forget",
moduleId:O}))}}function Id(A,H,O){const T=H.yd;A.Ja.add(H.vc);A.ka({...H.start,bytes:O?T.X:null})}function Rb(A){const H=va.ja.get(A.id);void 0!==H&&("resend"===A.kind?null!==va.output&&Id(va.output,H,!0):ta.ke(H.ee,Ve[A.kind],A.text??""))}let ta=null,Mc=M;const Za=new Map,Oa={i:!1,l:0,Wa:0,Ua:0,Va:0,Xa:0},Kc=p.riveScriptingValidate??(A=>WebAssembly.validate(A)),We=!0===p.riveScriptingLaneTwin;let Pb=null;const Lc=A=>"function"===typeof SharedArrayBuffer&&A.ib?.buffer instanceof SharedArrayBuffer,
Hb=[];let Cd=()=>[],Qb=null;const tb=Pa({vd:()=>null!==Qb,start(){const A=ta.exports._rive_web_parallel_team_thread();return 0===A?null:Qb(A)??null}}),Bd=A=>Hb.some(H=>d(H.X,A)),Jd=A=>{tb.message(A)||(A=A?.riveLane,void 0!==A&&l(A.bytes,A.module))},Kd=globalThis.process?.Tn?.("worker_threads");!1===Kd?.Un?Kd.Yn.i("message",Jd):void 0!==globalThis.WorkerGlobalScope&&globalThis.addEventListener("message",A=>Jd(A.data));const oc=new Map;let Xe=1;const Wc=new Map;let Ye=1;const va={output:null,ja:new Map,
next:1,da:null,memory:null},mc=()=>void 0!==globalThis.nrdp?.audio?.output;let Dd=null;const Sc=Math.random().toString(36).slice(2),Rc=A=>({memory:ta?.memory()??va.memory,table:ta?.exports._rive_shared_table()??0,counter:A.buffer}),Qc=(A,H)=>({numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2],processorOptions:{memory:A.memory,table:A.table,counter:A.counter,heap:H}}),Oc=A=>L(()=>(ta?.memory()??va.memory).buffer,ta?.exports._rive_shared_table()??0,A),Sb=A=>"script audio has no worklet: "+R(A),
Nc=new WeakMap,Pc=new WeakSet,Ed=["suspended","running","closed"];let $a=null,Tc=1E3,Uc={text:"",Qc:0},Fd=0;const Vc=new WeakMap,Gd=new Set,Ve={running:lc.running,failed:lc.failed,log:4294967295},Fa={od(A){if(null===ta){ta=A;var H=performance.timeOrigin-ta.fe||0;Mc=()=>performance.now()+H}},Rn(A,H){Cd=A;Qb=H},register(A,H){H=H.slice();Za.set(A,{P:{g:A,j:null,h:!1,Ya:Oa},X:H,instance:null,memory:null,ib:null,Ac:null,wa:null,la:null,error:e(H),names:new Map})},release(A){const H=Za.get(A);H&&(H.P.g=
0,Za.delete(A),null!==H.wa&&tb.release(H.wa))},Xn(){return tb.state()},je(){const A=[];for(const H of Za.values())if(null===H.instance&&null===H.error){let O;(O=H).la??(O.la=b(H));A.push(H.la)}return Promise.all(A)},start(A){A=Za.get(A);if(!A)return"script module was never registered";if(null===A.instance&&null===A.error){if(null!==A.la)return"script module is still being prepared";try{const H=Ab(c(A)),O=new WebAssembly.Module(H);u(A,O);F(O,!0);Ad(O);g(A,new WebAssembly.Instance(O,n(A,O)));m(A,Lc(A)&&
null!==Qb?jc(H):null)}catch(H){A.error=R(H)}}return A.error},la(A){A=Za.get(A);return null===A?.instance&&null===A.error&&null!==A.la?1:0},Rd(A,H){return"function"===typeof Za.get(A)?.instance?.exports[ta.Oa(H)]?1:0},call(A,H,O,T,ca,ka,la){A=Za.get(A);if(!A||null===A.instance)return 1;let ma=A.names.get(H);void 0===ma&&(ma=A.instance.exports[ta.Oa(H)]??null,A.names.set(H,ma));if("function"!==typeof ma)return 1;H=A.td;const pa=A.sd,Aa=pa.length;for(let Ba=0;Ba<H.length;Ba++)pa.push(H[Ba].value);try{const Ba=
kc(ma,ta.sc(),T>>3,O);ta.sc()[ca>>3]="number"===typeof Ba?Ba:0;return 0}catch(Ba){return A.P.j=null,ta.Xc(R(Ba),ka,la),A.P.h?3:2}finally{for(O=0;O<H.length;O++)H[O].value=pa[Aa+O];pa.length=Aa}},me(A,H){if(A=Za.get(A))A.P.j=ta.Oa(H)},read(A,H,O,T){A=Za.get(A)?.memory;if(!A||H+T>A.buffer.byteLength)return 0;ta.ha().set(new Uint8Array(A.buffer,H,T),O);Oa.i&&(Oa.Va+=T);return 1},write(A,H,O,T){A=Za.get(A)?.memory;if(!A||H+T>A.buffer.byteLength)return 0;(new Uint8Array(A.buffer,H,T)).set(ta.ha().subarray(O,
O+T));Oa.i&&(Oa.Xa+=T);return 1},Nn(A,H){A=Za.get(A)?.memory;if(!A||H>=A.buffer.byteLength)return-1;A=(new Uint8Array(A.buffer)).indexOf(0,H);return 0>A?-1:A-H},ge(A){return(A=Za.get(A)?.memory)?A.buffer.byteLength/65536:0},Kd(){const A=[];for(const H of Za.keys()){const O=ta.exports._rive_web_vm_frame_boundary(H);0!==O&&A.push(ta.Oa(O))}return A},Bd(A){Oa.i=!!A;Oa.l=0;Oa.Wa=0;Oa.Ua=0;Oa.Va=0;Oa.Xa=0},Vd(){return{hostCalls:Oa.l,bytesStaged:Oa.Wa,bytesCopiedOut:Oa.Ua,bytesRead:Oa.Va,bytesWritten:Oa.Xa}},
runJob:function(A,H,O,T,ca,ka,la){H=P(H,O,"job");if(null!==H.error)return{ok:!1,error:H.error};O=w(H);if(void 0!==O.error)return{ok:!1,error:O.error};O.Ia=A;O.jc=ka;O.Fc=la;A=W(O,{prefix:Ob.job,Bb:T,input:ca},O.reset);if(void 0!==A.error)return{ok:!1,error:A.error};try{const ma=O.memory.buffer,pa=new Uint32Array(ma,A.result>>>0,2),Aa=0===pa[1]?new Uint8Array(0):new Uint8Array(ma,pa[0],pa[1]);void 0!==O.exports.__riveLaneReset&&ma.byteLength<=65536*la&&!ka()&&(O.reset=!0,H.Fb=O);return{ok:!0,output:Aa}}catch(ma){return{ok:!1,
error:O.Cb(ma)}}},workerStart:function(A,H,O,T,ca,ka){H=P(H,O,"worker");if(null!==H.error)return{ok:!1,error:H.error};T=qa({module:H.module,Kb:"rive_worker_v1",yc:la=>({finished:(ma,pa,Aa)=>ka.finished(ma,new Uint8Array(la().buffer,pa>>>0,Aa>>>0)),wait:ka.wait,stopping:ka.Mn}),de:la=>ta.Zd(A,la),Rb:X(),log:la=>ta.Hb(A,la),now:Mc,Db:()=>z(A),prefix:Ob.worker,Bb:T,input:ca,ua:!0});if(void 0!==T.error)return{ok:!1,error:T.error};ca=Xe++;oc.set(ca,{wake:T.exports.__rive_worker_wake,xd:T.exports.__riveFrameMinor});
return{ok:!0,id:ca}},workerWake:function(A,H,O){try{return oc.get(A).wake(H,O),null}catch(T){return R(T)}},workerCollect:function(A){try{return oc.get(A)?.xd?.(),null}catch(H){return R(H)}},workerEnd:function(A){oc.delete(A)},processorStart:function(A,H,O,T,ca,ka,la){H=P(H,O,"processor");if(null!==H.error)return{ok:!1,error:H.error};T=fa(H.module,T,ca,ka,X(We,la),ma=>ta.Hb(A,ma));if(void 0!==T.error)return{ok:!1,error:T.error};ca=Ye++;Wc.set(ca,T.Ia);return{ok:!0,id:ca}},processorRender:function(A,
H,O,T){return Wc.get(A).Pb(H,O,T)},processorEnd:function(A){Wc.delete(A)}};Fa.audioRefusal=x;Fa.audioSampleRate=()=>{const A=nc();!0===globalThis.navigator?.userActivation?.isActive?(A.W?.(),A.W=null):A.W&&Fb(A.context,()=>{if(A.W){A.W?.();A.W=null;var H=void 0}else H=A.context.resume();return H});return A.context.sampleRate};Fa.audioStart=function(A,H,O,T,ca,ka,la,ma){const pa=P(H,O,"processor");if(null!==pa.error)return{ok:!1,error:pa.error};O=nc();O.W?.();O.W=null;const Aa=va.next++;A={ee:A,vc:H,
yd:pa,start:{kind:"start",id:Aa,moduleId:H,entry:T,input:ca,format:{sampleRate:ka.sampleRate,maxFrames:ka.be,channels:ka.channels},hardBlocks:la,sharedOwner:ma}};va.ja.set(Aa,A);Id(O,A,!O.Ja.has(H));Hd(O);return{ok:!0,id:Aa}};Fa.audioStop=function(A){va.ja.delete(A);null!==va.output&&(va.output.ka({kind:"stop",id:A}),Hd(va.output))};Fa.audioForChild=function(A,H){const O=new Int32Array(A.state),T=new Int32Array(A.counter),ca=A.port,ka=Ia=>{null!==Ia&&(Ia=(new TextEncoder).encode(Ia).subarray(0,240),
(new Uint8Array(O.buffer,16)).set(Ia),Atomics.store(O,3,Ia.length));Atomics.store(O,0,1);Atomics.notify(O,0)},la=Fa.audioContext;let ma=null;try{const Ia=Gd.has(H)?"real time audio is off for a file that stalled its audio thread":t();if(null!==Ia)return ka(Ia),()=>{};ma=la??qb()}catch(Ia){return ka(Sb(Ia)),()=>{}}const pa=()=>Atomics.store(O,2,Ed.indexOf(ma.state));Atomics.store(O,1,ma.sampleRate);pa();ma.addEventListener("statechange",pa);ka(null);const Aa=Ia=>ca.postMessage({kind:"unavailable",
text:Ia});let Ba=Vc.get(ma);void 0===Ba&&(Ba=new Set,Vc.set(ma,Ba));Ba.add(Aa);let Ta=null,Ca=!1;const Ya=()=>{Ca||(Ca=!0,Atomics.store(T,5,1),Ba.delete(Aa),pa(),void 0!==la&&ma.removeEventListener("statechange",pa),ca.close(),null!==Ta&&(yb(Ta),Ta=null),setTimeout(ic,1500,ma,void 0===la,T,H))};ca.onmessage=Ia=>{"end"===Ia.data.kind?Ya():Ta?.port.postMessage(Ia.data)};ma.audioWorklet.addModule(r()).then(()=>{Ca||(Ta=new AudioWorkletNode(ma,"rive-processors",Qc(A,`${Sc}:${H}`)),Ta.port.onmessage=Ia=>
ca.postMessage(Ia.data),Ta.connect(ma.destination),ca.postMessage({kind:"ready"}))}).catch(Ia=>{Ca||Aa(Sb(Ia))});return Ya};Fa.audioEngineRate=A=>{if(void 0===p.riveScenePage)return 0;va.memory=A;return null===x()?nc().context.sampleRate:-1};Fa.audioEngineRing=(A,H,O)=>{va.da=0===A?null:{kind:"ring",at:A>>>0,frames:H,rate:O};null!==va.output&&Wa(va.output);Qa(0)};Fa.audioState=()=>({context:va.output?.context.state??"none",processors:va.ja.size});Fa.prepare=Fa.je;Fa.frameBoundary=Fa.Kd;Fa.countHostCalls=
Fa.Bd;Fa.hostCallCounts=Fa.Vd;return p.riveScripting=Fa})(G)})();function Va(){}const Xa=new Int32Array(5);function ab(h,k,q,y,C){h(k,q,Xa);h=Math.max(Xa[0],0);const D=Math.max(Xa[1],0);k=Math.min(Xa[2],Math.ceil(y*k));q=Math.min(Xa[3],Math.ceil(C*q));Xa[4]=h!==Xa[0]||D!==Xa[1]||k!==Xa[2]||q!==Xa[3]?1:0;Xa[0]=h;Xa[1]=D;Xa[2]=k;Xa[3]=q;return k>h&&q>D}function cb(){var h=(h=db())?h.hd:0;return 0===h?0:h}
function eb(h,k,q,y,C,D,I,E,L,R,Y){var aa=cb(),W=aa-1,qa=W-6;if(!(0<qa))return R(),Va;let fa=1,za=1;if(!ab(E,fa,za,q,y))return R(),Va;const Ja=Xa[2]-Xa[0],Ra=Xa[3]-Xa[1];if(Ja>W||Ra>W)if(fa*=Math.min(1,qa/Ja),za*=Math.min(1,qa/Ra),!ab(E,fa,za,q,y))return R(),Va;q=Xa[0];y=Xa[1];W=Xa[2];qa=Xa[3];E=0!==Xa[4];if(1>fa||1>za)--q,--y,W+=1,qa+=1;const Ea=W-q,Pa=qa-y;h.s||(h.s=new G.DynamicRectanizer(aa),h.s.reset(512,512));aa=h.s.addRect(Ea+1,Pa+1);if(0>aa&&(Y(),aa=h.s.addRect(Ea+1,Pa+1),0>aa))return console.assert(!1,
"draw does not fit in an empty atlas"),R(),Va;const bb=aa&65535,Ha=aa>>16;h.A.push({nd:[fa*C[0],za*C[1],fa*C[2],za*C[3],fa*C[4]-q+bb,za*C[5]-y+Ha],fc:bb,hc:Ha,Qn:Ea,Sd:Pa,wc:E,Ad:L,oe:()=>{R()}});const Ma=q/fa,Sa=y/za,hb=Ea/fa,zb=Pa/za,Ab=h.R;return function(){const Gb=Ab.canvas();Gb&&(k.save(),k.resetTransform(),k.globalCompositeOperation=D,k.globalAlpha=I,k.drawImage(Gb,bb,Ha,Ea,Pa,Ma,Sa,hb,zb),k.restore())}}
class fb{constructor(){this.R=new gb;this.s=null;this.A=[];this.cb=new Ga;this.Z=new Ga}}let ib=null,jb=!1,mb=!1,nb=null;function ob(h){const k=h.getExtension("WEBGL_debug_renderer_info");return k&&String(h.getParameter(k.UNMASKED_RENDERER_WEBGL)).includes("ANGLE (Apple,")?!!h.getExtension("WEBGL_shader_pixel_local_storage"):!1}
function pb(h){function k(){mb||(mb=!0,console.error("WebGL context lost. Draws that rely on the WebGL2 renderer will be dropped."))}const q=document.createElement("canvas");q.width=1;q.height=1;var y={alpha:!0,depth:h,stencil:h,antialias:h,premultipliedAlpha:!0,preserveDrawingBuffer:0,powerPreference:"high-performance",failIfMajorPerformanceCaveat:0,enableExtensionsByDefault:!1,explicitSwapControl:0,renderViaOffscreenBackBuffer:0};h=q.getContext("webgl2",y);if(!h)return null;q.addEventListener("webglcontextlost",
k);y=ub(h,y);vb(y);const C=G.makeWebGL2Renderer(q.width,q.height);if(!C)return wb(y),xb(q,h,k),null;C.rb=y;C.na=q;C.$b=h;C.kd=k;C.cc=q.width;C.ac=q.height;C.fd=ob(h);C.hd=Math.min(h.getParameter(h.MAX_RENDERBUFFER_SIZE),h.getParameter(h.MAX_TEXTURE_SIZE));return C}function xb(h,k,q){h.removeEventListener("webglcontextlost",q);(h=k.getExtension("WEBGL_lose_context"))&&h.loseContext()}
function db(){if(mb)return null;if(jb)return ib;jb=!0;var h=pb(!0);if(!h)return console.log("No WebGL2 support. Draws that Canvas2D can't make will be dropped."),null;if(h.fd)var k=!0;else{k=h.$b;var q=k.getExtension("WEBGL_debug_renderer_info");if(q){var y=k.getParameter(q.UNMASKED_RENDERER_WEBGL);k=k.getParameter(q.UNMASKED_VENDOR_WEBGL).includes("Google")&&y.includes("ANGLE Metal Renderer")}else k=!1}return k&&(vb(h.rb),h["delete"](),wb(h.rb),xb(h.na,h.$b,h.kd),h=pb(!1),!h)?null:ib=h}
class Cb{constructor(h){this.oa=h;this.path=G.makeWebGL2Path();this.path.fillRule(h)}moveTo(h,k){this.path.moveTo(h,k)}lineTo(h,k){this.path.lineTo(h,k)}kc(h,k,q,y,C,D){this.path.cubicTo(h,k,q,y,C,D)}close(){this.path.close()}addPath(h,k,q,y,C,D,I){const E=new Cb(this.oa);for(const L of h)L(E);E.Za();this.path.addPath(E.path,k,q,y,C,D,I);E.dispose()}Za(){}Tc(){return!1}dispose(){this.path.unref();this.path=null}}
class gb{constructor(){this.Tb=!0}canvas(){return mb||!ib?null:ib.na}Pb(h,k,q){const y=db();if(y){vb(y.rb);const C=y.na;if(C.width!==h||C.height!==k)C.width=h,C.height=k;if(y.cc!==h||y.ac!==k)y.resize(h,k),y.cc=h,y.ac=k;y.clear();nb||=new G.Mat2D;h=nb;for(const D of q)y.save(),D.wc&&y.saveClipRect(D.fc,D.hc,D.fc+D.Qn,D.hc+D.Sd),q=D.nd,h.xx=q[0],h.xy=q[1],h.yx=q[2],h.yy=q[3],h.tx=q[4],h.ty=q[5],y.transform(h),D.Ad(y),D.wc&&y.restoreClipRect(),y.restore();y.flush()}}}const Db=new fb;
function Eb(h,k,q,y,C,D){const I=new DOMMatrix;I.a=h;I.b=k;I.c=q;I.d=y;I.e=C;I.f=D;return I}const Ib="createConicGradient createImageData createLinearGradient createPattern createRadialGradient getContextAttributes getImageData getLineDash getTransform isContextLost isPointInPath isPointInStroke measureText".split(" "),Jb=G.onRuntimeInitialized;
G.onRuntimeInitialized=function(){function h(J){switch(J){case fa.srcOver:return"source-over";case fa.additive:return"lighter";case fa.screen:return"screen";case fa.overlay:return"overlay";case fa.darken:return"darken";case fa.lighten:return"lighten";case fa.colorDodge:return"color-dodge";case fa.colorBurn:return"color-burn";case fa.hardLight:return"hard-light";case fa.softLight:return"soft-light";case fa.difference:return"difference";case fa.exclusion:return"exclusion";case fa.multiply:return"multiply";
case fa.hue:return"hue";case fa.saturation:return"saturation";case fa.color:return"color";case fa.luminosity:return"luminosity"}}function k(J){return"rgba("+((16711680&J)>>>16)+","+((65280&J)>>>8)+","+((255&J)>>>0)+","+((4278190080&J)>>>24)/255+")"}function q(J,M,U,V,ba){return{Jc:J,Kc:M,nc:U,oc:V,type:ba,Sb:[],fa:null}}function y(J,M,U,V){if(M.ra===Ea&&!(0<M.sa))return null;U=1===U;return{Mb:J.Xb(U?M.ub:null),gradientTransform:U?M.Ca:null,On:U?M.sa*M.yb:M.sa,fillRule:J.oa===Pa?"evenodd":"nonzero",
opacity:V,style:M.ra,color:M.pb,rc:M.O,wd:M.ob,join:M.vb,qd:M.nb}}function C(J,M){return M.ra!==Ea||0<M.sa?{path:J.cd(J.oa),Lb:M.dd()}:null}function D(){if(0!==Ha.A.length){var J=cb();0!==J&&Ha.R.Pb(Math.min(Ha.cb.push(Ha.s.drawWidth()),J),Math.min(Ha.Z.push(Ha.s.drawHeight()),J),Ha.A)}for(const M of sb){for(const U of M.M)U();M.M=[]}sb.clear();for(const M of Ha.A)M.oe();Ha.A=[];Ha.s&&Ha.s.reset(512,512)}Jb&&Jb();var I=G.RenderPaintStyle,E=G.FillRule;const L=G.RenderPath,R=G.RenderPaint,Y=G.Renderer,
aa=G.StrokeCap,W=G.StrokeJoin,qa=G.StrokePosition,fa=G.BlendMode,za=G.ImageFilter,Ja=G.ImageWrap,Ra=I.fill,Ea=I.stroke,Pa=E.evenOdd,bb=E.nonZero,Ha=Db,Ma=Ha.R;var Sa=G.RenderImage.extend("CanvasRenderImage",{__construct:function({ia:J,hb:M,va:U}={}){this.__parent.__construct.call(this);this.ia=J;this.hb=M;this.va=U;this.jd=this.ta=this.Qa=this.tb=null},__destruct:function(){this.ta&&(this.ta.unref(),this.ta=null);this.Qa&&URL.revokeObjectURL(this.Qa);this.__parent.__destruct.call(this)},decode:function(J){var M=
this;M.hb&&M.hb(M);var U=new Image;M.Qa=URL.createObjectURL(new Blob([J],{type:"image/png"}));U.onerror=function(){M.ia&&M.ia(M);M.va&&M.va(!1)};U.onload=function(){M.tb=U;M.ta=G.adoptWebGL2Image(U,U.width,U.height);M.size(U.width,U.height);M.ia&&M.ia(M);M.va&&M.va(!0);G.onAssetChange&&G.onAssetChange()};U.src=M.Qa}});class hb{constructor(J){this.s=J;this.path=new Path2D;this.A=null;this.Z=!1}R(){null!==this.A&&(this.path.lineTo(this.A.x,this.A.y),this.A=null)}moveTo(J,M){this.R();let U=J,V=M;null!==
this.s&&(J=this.s.transformPoint({x:J,y:M}),U=J.x,V=J.y);this.path.moveTo(U,V);this.A={x:U,y:V}}lineTo(J,M){this.A=null;null!==this.s?(J=this.s.transformPoint({x:J,y:M}),this.path.lineTo(J.x,J.y)):this.path.lineTo(J,M)}kc(J,M,U,V,ba,ia){this.A=null;null!==this.s?(J=this.s.transformPoint({x:J,y:M}),U=this.s.transformPoint({x:U,y:V}),ba=this.s.transformPoint({x:ba,y:ia}),this.path.bezierCurveTo(J.x,J.y,U.x,U.y,ba.x,ba.y)):this.path.bezierCurveTo(J,M,U,V,ba,ia)}close(){this.A=null;this.path.closePath()}addPath(J,
M,U,V,ba,ia,oa){this.R();const da=new hb(null);for(const Z of J)Z(da);da.Za();J=Eb(M,U,V,ba,ia,oa);null!==this.s&&(J=this.s.multiply(J));this.path.addPath(da.path,J)}Za(){null===this.A||this.Z||(this.R(),this.Z=!0)}Tc(){return this.Z}dispose(){}}class zb{constructor(J){this.ae=J;this.Z=this.R=0;this.A=null;this.s=J(null)}clear(){this.cb(null)}zb(J,M){for(((null===M?null!==this.A:null===this.A||this.A.a!==M.a||this.A.b!==M.b||this.A.c!==M.c||this.A.d!==M.d||this.A.e!==M.e||this.A.f!==M.f)||this.Z<
J.length&&(0<this.R||this.s.Tc()))&&this.cb(M);this.Z<J.length;)J[this.Z++](this.s);this.s.Za();this.R++;return this.s.path}Ob(J){null!==this.s&&J===this.s.path&&this.R--}dispose(){this.s.dispose();this.s=null}cb(J){this.s.dispose();this.Z=this.R=0;this.A=J;this.s=this.ae(J)}}var Ab=L.extend("CanvasRenderPath",{__construct:function(){this.__parent.__construct.call(this);this.pa=[];this.Ra=new zb(J=>new hb(J));this.Sa=new zb(J=>new hb(J));this.qa=new Map;this.oa=bb;this.sb=!1},__destruct:function(){this.Ra.dispose();
this.Sa.dispose();for(const J of this.qa.values())J.dispose();this.qa.clear();this.__parent.__destruct.call(this)},rewind:function(){this.pa.length=0;this.Ra.clear();this.Sa.clear();for(const J of this.qa.values())J.clear();this.sb=!1},addPath:function(J,M,U,V,ba,ia,oa){const da=J.pa.slice();this.Ba(Z=>Z.addPath(da,M,U,V,ba,ia,oa))},fillRule:function(J){this.oa=J},moveTo:function(J,M){this.sb=!0;this.Ba(U=>U.moveTo(J,M))},lineTo:function(J,M){this.Zb();this.Ba(U=>U.lineTo(J,M))},cubicTo:function(J,
M,U,V,ba,ia){this.Zb();this.Ba(oa=>oa.kc(J,M,U,V,ba,ia))},close:function(){this.Ba(J=>J.close())},Zb:function(){this.sb||this.moveTo(0,0)},Ba:function(J){this.pa.push(J)},Xb:function(J){J=null===J?this.Ra.zb(this.pa,null):this.Sa.zb(this.pa,J);J.ref&&J.ref();return J},cd:function(J){var M=this.qa.get(J);void 0===M&&(M=new zb(()=>new Cb(J)),this.qa.set(J,M));M=M.zb(this.pa,null);M.ref&&M.ref();return M},wb:function(J){this.Ra.Ob(J);this.Sa.Ob(J);for(const M of this.qa.values())M.Ob(J);J.unref&&J.unref()}});
const Gb=q(0,0,0,0,0);var jc=R.extend("CanvasRenderPaint",{__construct:function(){this.__parent.__construct.call(this);this.ra=Ra;this.pb=4278190080;this.sa=1;this.vb=W.miter;this.ob=aa.butt;this.xb=qa.center;this.qb=0;this.nb=h(fa.srcOver);this.ub=this.D=this.Ca=this.O=null;this.yb=1;this.F=0;this.ca=null;this.bc=-1},__destruct:function(){null!==this.ca&&(G.unrefWebGL2Paint(this.ca),this.ca=null);this.__parent.__destruct.call(this)},color:function(J){this.pb=J;this.O=null;this.F++},thickness:function(J){this.sa=
Math.abs(J);this.F++},join:function(J){this.vb=J;this.F++},cap:function(J){this.ob=J;this.F++},strokePosition:function(J){this.xb=J;this.F++},feather:function(J){this.qb=Math.abs(J);this.F++},style:function(J){this.ra=J;this.F++},blendMode:function(J){this.nb=h(J);this.F++},clearGradient:function(){this.O=null;this.F++},linearGradient:function(J,M,U,V){this.O=q(J,M,U,V,0);this.F++},radialGradient:function(J,M,U,V){this.O=q(J,M,U,V,1);this.F++},angularGradient:function(){this.O=q(0,0,0,0,2);this.F++},
addStop:function(J,M){this.O.Sb.push({color:J,stop:M});this.O.fa=null;this.F++},modulatedImage:function(J,M,U,V,ba,ia,oa,da,Z,ua){const p=J?J.tb:null;if(p){J=J.ta;var a=this.D;if(null===a||a.image!==p||a.Wb!==J||a.filter!==M||a.Vc!==U||a.Wc!==V||a.Yc!==ba||a.Zc!==ia||a.$c!==oa||a.ad!==da||a.Mc!==Z||a.Nc!==ua)null===a&&(a=this.D={}),a.image=p,a.Wb=J,a.filter=M,a.Vc=U,a.Wc=V,a.Yc=ba,a.Zc=ia,a.$c=oa,a.ad=da,a.Mc=Z,a.Nc=ua,this.F++}else null!==this.D&&(this.D=null,this.F++)},completeGradient:function(){},
_setGradientTransform:function(J,M,U,V,ba,ia,oa,da,Z,ua,p,a,e){1===J&&0===M&&0===U&&1===V&&0===ba&&0===ia?this.ub=this.Ca=null:(this.Ca=Eb(J,M,U,V,ba,ia),this.ub=Eb(oa,da,Z,ua,p,a));this.yb=e;this.F++},dd:function(){if(this.bc!==this.F){null!==this.ca&&G.unrefWebGL2Paint(this.ca);const M=null!==this.O?this.O:Gb;let U=null,V=null;if(null!==this.O){var J=M.Sb;U=new Uint32Array(J.length);V=new Float32Array(J.length);for(let f=0,l=J.length;f<l;f++)U[f]=J[f].color,V[f]=J[f].stop}J=null;let ba=za.bilinear,
ia=Ja.clamp,oa=Ja.clamp,da=1,Z=0,ua=0,p=1,a=0,e=0;null!==this.D&&(J=this.D.Wb,ba=this.D.filter,ia=this.D.Vc,oa=this.D.Wc,da=this.D.Yc,Z=this.D.Zc,ua=this.D.$c,p=this.D.ad,a=this.D.Mc,e=this.D.Nc);let c=1,m=0,n=0,u=1,g=0,b=0;const d=this.Ca;null!==d&&(c=d.a,m=d.b,n=d.c,u=d.d,g=d.e,b=d.f);this.ca=G.makeWebGL2Paint(this.ra,this.pb,this.sa,this.vb,this.ob,this.xb,this.qb,U,V,M.type,M.Jc,M.Kc,M.nc,M.oc,c,m,n,u,g,b,J,ba,ia,oa,da,Z,ua,p,a,e);this.bc=this.F}G.refWebGL2Paint(this.ca);return this.ca}});const sb=
new Set,kc=Object.prototype.hasOwnProperty;var Ic=G.CanvasRenderer=Y.extend("Renderer",{__construct:function(J){this.__parent.__construct.call(this);this.V=[1,0,0,1,0,0];this.L=[1];this.C=J.getContext("2d");this.na=J;this.M=[]},save:function(){this.V.push(...this.V.slice(this.V.length-6));this.L.push(this.L[this.L.length-1]);this.M.push(this.C.save.bind(this.C))},restore:function(){const J=this.V.length-6;if(6>J)throw"restore() called without matching save().";this.V.splice(J);this.L.pop();this.M.push(this.C.restore.bind(this.C))},
transform:function(J,M,U,V,ba,ia){const oa=this.V,da=oa.length-6;oa.splice(da,6,oa[da]*J+oa[da+2]*M,oa[da+1]*J+oa[da+3]*M,oa[da]*U+oa[da+2]*V,oa[da+1]*U+oa[da+3]*V,oa[da]*ba+oa[da+2]*ia+oa[da+4],oa[da+1]*ba+oa[da+3]*ia+oa[da+5]);this.M.push(this.C.transform.bind(this.C,J,M,U,V,ba,ia))},rotate:function(J){const M=Math.sin(J);J=Math.cos(J);this.transform(J,M,-M,J,0,0)},modulateOpacity:function(J){this.L[this.L.length-1]*=J},_drawPath:function(J,M){const U=Math.max(0,this.L[this.L.length-1]),V=M.D||
M.xb!==qa.center&&Ma.Tb?2:0!==M.qb?Ma.Tb?2:0:null===M.O||null===M.Ca?0:M.ra!==Ea||0<M.yb?1:Ma.Tb?2:0;if(2===V)(null===M.D||M.D.Wb)&&this.ed(J,M,U);else{var ba=y(J,M,V,U);null!==ba&&this.M.push(()=>{var ia=this.C;const oa=ia.globalCompositeOperation,da=ia.globalAlpha;ia.globalCompositeOperation=ba.qd;ia.globalAlpha=ba.opacity;if(null!==ba.rc){var Z=ba.rc;if(null===Z.fa){var ua=Z.Jc;const e=Z.Kc;var p=Z.nc,a=Z.oc;0==Z.type?Z.fa=ia.createLinearGradient(ua,e,p,a):1==Z.type?(p-=ua,a-=e,Z.fa=ia.createRadialGradient(ua,
e,0,ua,e,Math.sqrt(p*p+a*a))):Z.fa=ia.createConicGradient(0,0,0);ua=Z.Sb;for(let c=0,m=ua.length;c<m;c++)Z.fa.addColorStop(ua[c].stop,k(ua[c].color))}Z=Z.fa}else Z=k(ba.color);null!==ba.gradientTransform&&(ia.save(),ia.transform(ba.gradientTransform.a,ba.gradientTransform.b,ba.gradientTransform.c,ba.gradientTransform.d,ba.gradientTransform.e,ba.gradientTransform.f));switch(ba.style){case Ea:ia.strokeStyle=Z;ia.lineWidth=ba.On;a:{switch(ba.wd){case aa.butt:Z="butt";break a;case aa.round:Z="round";
break a;case aa.square:Z="square";break a}Z=void 0}ia.lineCap=Z;a:{switch(ba.join){case W.miter:Z="miter";break a;case W.round:Z="round";break a;case W.bevel:Z="bevel";break a}Z=void 0}ia.lineJoin=Z;ia.miterLimit=4;ia.stroke(ba.Mb);break;case Ra:ia.fillStyle=Z,ia.fill(ba.Mb,ba.fillRule)}null!==ba.gradientTransform&&ia.restore();ia.globalCompositeOperation=oa;ia.globalAlpha=da;J.wb(ba.Mb)})}},ed:function(J,M,U){const V=C(J,M);if(null!==V){var ba=this.V.slice(this.V.length-6);M=eb(Ha,this.C,this.C.canvas.width,
this.C.canvas.height,ba,M.nb,U,(ia,oa,da)=>G.webGL2PathPixelBounds(V.path,V.Lb,ia*ba[0],oa*ba[1],ia*ba[2],oa*ba[3],ia*ba[4],oa*ba[5],da),ia=>ia.drawPath(V.path,V.Lb),()=>{J.wb(V.path);G.unrefWebGL2Paint(V.Lb)},D);sb.add(this);this.M.push(M)}},_drawRiveImage:function(J,M,U){var V=J.tb;if(V){var ba=this.C,ia=h(M),oa=Math.max(0,U*this.L[this.L.length-1]);this.M.push(function(){ba.globalCompositeOperation=ia;ba.globalAlpha=oa;ba.drawImage(V,0,0);ba.globalAlpha=1})}},_getMatrix:function(J){const M=this.V,
U=M.length-6;for(let V=0;6>V;++V)J[V]=M[U+V]},_drawImageMesh:function(J,M,U,V,ba,ia,oa,da){const Z=J.ta;Z?this.Yb(U,V,ba,ia,oa,da,ua=>G.drawWebGL2PendingMesh(ua,M,Z),()=>M.unref()):M.unref()},_drawImageMeshFromHeap:function(J,M,U,V,ba,ia,oa,da,Z,ua,p,a,e){if(J.jd){try{var c=G.HEAPF32.slice(V>>2,(V>>2)+ba);var m=G.HEAPF32.slice(ia>>2,(ia>>2)+oa);var n=G.HEAPU16.slice(da>>1,(da>>1)+Z)}catch(u){console.error("[Rive] _drawImageMesh: failed to read mesh data from WASM heap. Mesh skipped for this frame.");
return}this.Yb(M,U,ua,p,a,e,{image:J,ao:c,$n:m,indices:n},()=>{})}},Yb:function(J,M,U,V,ba,ia,oa,da){J=eb(Ha,this.C,this.C.canvas.width,this.C.canvas.height,this.V.slice(this.V.length-6),h(J),Math.max(0,M*this.L[this.L.length-1]),(Z,ua,p)=>{p[0]=Math.floor(U*Z);p[1]=Math.floor(V*ua);p[2]=Math.ceil(ba*Z);p[3]=Math.ceil(ia*ua)},oa,da,D);sb.add(this);this.M.push(J)},_clipPath:function(J){const M=J.oa===Pa?"evenodd":"nonzero",U=J.Xb(null);this.M.push(()=>{this.C.clip(U,M);J.wb(U)})},beginFrame:function(J=
!0){sb.add(this);J&&this.M.push(this.C.clearRect.bind(this.C,0,0,this.na.width,this.na.height))},clear:function(){this.beginFrame(!0)},flush:function(){},translate:function(J,M){this.transform(1,0,0,1,J,M)}});G.makeRenderer=function(J){const M=new Ic(J),U=M.C;let V=null,ba=null;const ia={attachSession:function(da){if(da&&V===da)return!0;if(!da||V||"function"!==typeof G.c2dDeferredClaim||"function"!==typeof G.c2dDeferredRenderer||!G.c2dDeferredClaim(da))return!1;const Z=G.c2dDeferredRenderer(da);if(!Z)return!1;
V=da;ba=Z;return!0},detachSession:function(){V&&G.c2dDeferredDetach(V);ba=V=null},deferredActive:function(){return null!==ba}},oa={save:function(){G.c2dDeferredSave(V)},restore:function(){G.c2dDeferredRestore(V)},transform:function(da,Z,ua,p,a,e){G.c2dDeferredTransform(V,da,Z,ua,p,a,e)},translate:function(da,Z){G.c2dDeferredTransform(V,1,0,0,1,da,Z)},rotate:function(da){const Z=Math.sin(da);da=Math.cos(da);G.c2dDeferredTransform(V,da,Z,-Z,da,0,0)},align:function(da,Z,ua,p,a){G.c2dDeferredAlign(V,
da,Z,ua.minX,ua.minY,ua.maxX,ua.maxY,p.minX,p.minY,p.maxX,p.maxY,void 0===a?1:a)},beginFrame:function(da=!0){M.beginFrame(da);G.c2dDeferredBeginFrame(V)},clear:function(){M.beginFrame(!0);G.c2dDeferredBeginFrame(V)},flush:function(){G.c2dDeferredReplay(V,M)}};return new Proxy(M,{get(da,Z){if(kc.call(ia,Z))return ia[Z];if("_deferredRecorder"===Z)return ba;if(null!==ba&&kc.call(oa,Z))return oa[Z];if("function"===typeof da[Z])return function(...ua){return da[Z].apply(da,ua)};if("function"===typeof U[Z]){if(-1<
Ib.indexOf(Z))throw Error("RiveException: Method call to '"+Z+"()' is not allowed, as the renderer cannot immediately pass through the return                 values of any canvas 2d context methods.");return function(...ua){M.M.push(U[Z].bind(U,...ua))}}return da[Z]},set(da,Z,ua){if(Z in U)return M.M.push(()=>{U[Z]=ua}),!0}})};G.decodeImage=function(J,M,U,V=null){(new Sa({ia:M,va:V??void 0})).decode(J)};G.renderFactory={makeRenderPaint:function(){return new jc},makeRenderPath:function(){return new Ab},
makeRenderImage:function(){let J=Bb;return new Sa({hb:()=>{J.total++},ia:()=>{J.loaded++;if(J.loaded===J.total){const M=J.ready;M&&(M(),J.ready=null)}}})}};let Jc=G.load,Bb=null;G.load=function(J,M,U=!0,V=null,ba=!1,ia=0){const oa=new G.FallbackFileAssetLoader;void 0!==M&&oa.addLoader(M);U&&(M=new G.CDNFileAssetLoader(V),oa.addLoader(M));return(new Promise(function(da){let Z=null;Bb={total:0,loaded:0,ready:function(){da(Z)}};Z=Jc(J,oa,V??null,!!ba,ia>>>0);const ua=G.riveScripting;ua&&ua.prepare();
0==Bb.total&&da(Z)})).then(G.startFileScripts)};const Ob=G.Artboard.prototype.draw;G.Artboard.prototype.draw=function(J){Ob.call(this,J._deferredRecorder||J)};let lc=G.RendererWrapper.prototype.align;G.RendererWrapper.prototype.align=function(J,M,U,V,ba=1){lc.call(this,J,M,U,V,ba)};I=new Da;G.requestAnimationFrame=I.requestAnimationFrame.bind(I);G.cancelAnimationFrame=I.cancelAnimationFrame.bind(I);G.enableFPSCounter=I.Gd.bind(I);G.disableFPSCounter=I.Dd;E=Ka(D);I.xc=E;G.resolveAnimationFrame=E;G.cleanup=
function(){Ha.s&&(Ha.s["delete"](),Ha.s=null)}};var Kb="./this.program";wa&&(_scriptName=self.location.href);var Lb="",Mb,Tb;
if(ra||wa){try{Lb=(new URL(".",_scriptName)).href}catch{}wa&&(Tb=h=>{var k=new XMLHttpRequest;k.open("GET",h,!1);k.responseType="arraybuffer";k.send(null);return new Uint8Array(k.response)});Mb=async h=>{if(Ub(h))return new Promise((q,y)=>{var C=new XMLHttpRequest;C.open("GET",h,!0);C.responseType="arraybuffer";C.onload=()=>{200==C.status||0==C.status&&C.response?q(C.response):y(C.status)};C.onerror=y;C.send(null)});var k=await fetch(h,{credentials:"same-origin"});if(k.ok)return k.arrayBuffer();throw Error(k.status+
" : "+k.url);}}var Vb=console.log.bind(console),Wb=console.error.bind(console),Xb,Yb=!1,Ub=h=>h.startsWith("file://"),Zb,$b,ac,bc,cc,dc,ec,fc,gc,pc,qc=!1;function rc(){var h=sc.buffer;G.HEAP8=ac=new Int8Array(h);cc=new Int16Array(h);G.HEAPU8=bc=new Uint8Array(h);G.HEAPU16=dc=new Uint16Array(h);G.HEAP32=ec=new Int32Array(h);G.HEAPU32=fc=new Uint32Array(h);G.HEAPF32=gc=new Float32Array(h);pc=new Float64Array(h)}
function tc(h){G.onAbort?.(h);h="Aborted("+h+")";Wb(h);Yb=!0;h=new WebAssembly.RuntimeError(h+". Build with -sASSERTIONS for more info.");$b?.(h);throw h;}var uc;async function vc(h){if(!Xb)try{var k=await Mb(h);return new Uint8Array(k)}catch{}if(h==uc&&Xb)h=new Uint8Array(Xb);else if(Tb)h=Tb(h);else throw"both async and sync fetching of the wasm failed";return h}
async function wc(h,k){try{var q=await vc(h);return await WebAssembly.instantiate(q,k)}catch(y){Wb(`failed to asynchronously prepare wasm: ${y}`),tc(y)}}async function xc(h){var k=uc;if(!Xb&&!Ub(k))try{var q=fetch(k,{credentials:"same-origin"});return await WebAssembly.instantiateStreaming(q,h)}catch(y){Wb(`wasm streaming compile failed: ${y}`),Wb("falling back to ArrayBuffer instantiation")}return wc(k,h)}
var yc,zc,Ac=h=>{for(;0<h.length;)h.shift()(G)},Bc=[],Cc=[],Dc=()=>{var h=G.preRun.shift();Cc.push(h)},Fc=h=>Ec(h),Hc=()=>Gc(),Xc=globalThis.TextDecoder&&new TextDecoder,Yc=(h,k,q,y)=>{q=k+q;if(y)return q;for(;h[k]&&!(k>=q);)++k;return k},Zc=(h,k=0,q,y)=>{q=Yc(h,k,q,y);if(16<q-k&&h.buffer&&Xc)return Xc.decode(h.subarray(k,q));for(y="";k<q;){var C=h[k++];if(C&128){var D=h[k++]&63;if(192==(C&224))y+=String.fromCharCode((C&31)<<6|D);else{var I=h[k++]&63;C=224==(C&240)?(C&15)<<12|D<<6|I:(C&7)<<18|D<<
12|I<<6|h[k++]&63;65536>C?y+=String.fromCharCode(C):(C-=65536,y+=String.fromCharCode(55296|C>>10,56320|C&1023))}}else y+=String.fromCharCode(C)}return y},$c=(h,k)=>Object.defineProperty(k,"name",{value:h}),ad=[],bd=[0,1,,1,null,1,!0,1,!1,1],cd=class extends Error{constructor(h){super(h);this.name="BindingError"}},dd=h=>{if(!h)throw new cd(`Cannot use deleted val. handle = ${h}`);return bd[h]},ed=h=>{switch(h){case void 0:return 2;case null:return 4;case !0:return 6;case !1:return 8;default:const k=
ad.pop()||bd.length;bd[k]=h;bd[k+1]=1;return k}};class fd extends Error{}
var gd=h=>{for(var k="";;){var q=bc[h++];if(!q)return k;k+=String.fromCharCode(q)}},hd={},jd=(h,k)=>{if(void 0===k)throw new cd("ptr should not be undefined");for(;h.I;)k=h.Na(k),h=h.I;return k},kd={},nd=h=>{h=ld(h);var k=gd(h);md(h);return k},od=(h,k)=>{var q=kd[h];if(void 0===q)throw h=`${k} has unknown type ${nd(h)}`,new cd(h);return q},pd=()=>{},qd=!1,rd=h=>{if(!globalThis.FinalizationRegistry)return rd=k=>k,h;qd=new FinalizationRegistry(k=>{k=k.m;--k.count.value;0===k.count.value&&(k.J?k.T.$(k.J):
k.B.o.$(k.v))});rd=k=>{var q=k.m;q.J&&qd.register(k,{m:q},k);return k};pd=k=>{qd.unregister(k)};return rd(h)},sd={},td=h=>{for(;h.length;){var k=h.pop();h.pop()(k)}};function ud(h){return this.u(fc[h>>2])}
var vd={},wd={},xd=class extends Error{constructor(h){super(h);this.name="InternalError"}},zd=(h,k,q)=>{function y(E){E=q(E);if(E.length!==h.length)throw new xd("Mismatched type converter count");for(var L=0;L<h.length;++L)yd(h[L],E[L])}h.forEach(E=>wd[E]=k);var C=Array(k.length),D=[],I=0;for(let [E,L]of k.entries())kd.hasOwnProperty(L)?C[E]=kd[L]:(D.push(L),vd.hasOwnProperty(L)||(vd[L]=[]),vd[L].push(()=>{C[E]=kd[L];++I;I===D.length&&y(C)}));0===D.length&&y(C)};
function Ld(h,k,q={}){var y=k.name;if(!h)throw new cd(`type "${y}" must have a positive integer typeid pointer`);if(kd.hasOwnProperty(h)){if(q.Wd)return;throw new cd(`Cannot register type '${y}' twice`);}kd[h]=k;delete wd[h];vd.hasOwnProperty(h)&&(k=vd[h],delete vd[h],k.forEach(C=>C()))}function yd(h,k,q={}){return Ld(h,k,q)}var Md=h=>{throw new cd(h.m.B.o.name+" instance already deleted");},Nd=[];function Od(){}
var Pd={},Qd=(h,k,q)=>{if(void 0===h[k].G){var y=h[k];h[k]=function(...C){if(!h[k].G.hasOwnProperty(C.length))throw new cd(`Function '${q}' called with an invalid number of arguments (${C.length}) - expects one of (${h[k].G})!`);return h[k].G[C.length].apply(this,C)};h[k].G=[];h[k].G[y.ba]=y}},Rd=(h,k,q)=>{if(G.hasOwnProperty(h)){if(void 0===q||void 0!==G[h].G&&void 0!==G[h].G[q])throw new cd(`Cannot register public name '${h}' twice`);Qd(G,h,h);if(G[h].G.hasOwnProperty(q))throw new cd(`Cannot register multiple overloads of a function with the same number of arguments (${q})!`);
G[h].G[q]=k}else G[h]=k,G[h].ba=q},Sd=h=>{h=h.replace(/[^a-zA-Z0-9_]/g,"$");var k=h.charCodeAt(0);return 48<=k&&57>=k?`_${h}`:h};function Td(h,k,q,y,C,D,I,E){this.name=h;this.constructor=k;this.Y=q;this.$=y;this.I=C;this.Md=D;this.Na=I;this.Ed=E;this.Bc=[]}
var Ud=(h,k,q)=>{for(;k!==q;){if(!k.Na)throw new cd(`Expected null or instance of ${q.name}, got an instance of ${k.name}`);h=k.Na(h);k=k.I}return h},Vd=h=>{if(null===h)return"null";var k=typeof h;return"object"===k||"array"===k||"function"===k?h.toString():""+h};
function Wd(h,k){if(null===k){if(this.Eb)throw new cd(`null is not a valid ${this.name}`);return 0}if(!k.m)throw new cd(`Cannot pass "${Vd(k)}" as a ${this.name}`);if(!k.m.v)throw new cd(`Cannot pass deleted object as a pointer of type ${this.name}`);return Ud(k.m.v,k.m.B.o,this.o)}
function Xd(h,k){if(null===k){if(this.Eb)throw new cd(`null is not a valid ${this.name}`);if(this.bb){var q=this.Nb();null!==h&&h.push(this.$,q);return q}return 0}if(!k||!k.m)throw new cd(`Cannot pass "${Vd(k)}" as a ${this.name}`);if(!k.m.v)throw new cd(`Cannot pass deleted object as a pointer of type ${this.name}`);if(!this.ab&&k.m.B.ab)throw new cd(`Cannot convert argument of type ${k.m.T?k.m.T.name:k.m.B.name} to parameter type ${this.name}`);q=Ud(k.m.v,k.m.B.o,this.o);if(this.bb){if(void 0===
k.m.J)throw new cd("Passing raw pointer to smart pointer is illegal");switch(this.Ln){case 0:if(k.m.T===this)q=k.m.J;else throw new cd(`Cannot convert argument of type ${k.m.T?k.m.T.name:k.m.B.name} to parameter type ${this.name}`);break;case 1:q=k.m.J;break;case 2:if(k.m.T===this)q=k.m.J;else{var y=k.clone();q=this.ne(q,ed(()=>y["delete"]()));null!==h&&h.push(this.$,q)}break;default:throw new cd("Unsupported sharing policy");}}return q}
function Yd(h,k){if(null===k){if(this.Eb)throw new cd(`null is not a valid ${this.name}`);return 0}if(!k.m)throw new cd(`Cannot pass "${Vd(k)}" as a ${this.name}`);if(!k.m.v)throw new cd(`Cannot pass deleted object as a pointer of type ${this.name}`);if(k.m.B.ab)throw new cd(`Cannot convert argument of type ${k.m.B.name} to parameter type ${this.name}`);return Ud(k.m.v,k.m.B.o,this.o)}
var Zd=(h,k,q)=>{if(k===q)return h;if(void 0===q.I)return null;h=Zd(h,k,q.I);return null===h?null:q.Ed(h)},$d=(h,k)=>{k=jd(h,k);return hd[k]},ae=(h,k)=>{if(!k.B||!k.v)throw new xd("makeClassHandle requires ptr and ptrType");if(!!k.T!==!!k.J)throw new xd("Both smartPtrType and smartPtr must be specified");k.count={value:1};return rd(Object.create(h,{m:{value:k,writable:!0}}))};
function be(h,k,q,y,C,D,I,E,L,R,Y){this.name=h;this.o=k;this.Eb=q;this.ab=y;this.bb=C;this.ie=D;this.Ln=I;this.Dc=E;this.Nb=L;this.ne=R;this.$=Y;C||void 0!==k.I?this.H=Xd:(this.H=y?Wd:Yd,this.N=null)}
var ce=(h,k,q)=>{if(!G.hasOwnProperty(h))throw new xd("Replacing nonexistent public symbol");void 0!==G[h].G&&void 0!==q?G[h].G[q]=k:(G[h]=k,G[h].ba=q)},de={},fe=(h,k,q=[])=>{h.includes("j")?(h=h.replace(/p/g,"i"),k=(0,de[h])(k,...q)):k=ee.get(k)(...q);return k},ge=(h,k)=>(...q)=>fe(h,k,q),he=(h,k)=>{h=gd(h);var q=h.includes("j")?ge(h,k):ee.get(k);if("function"!=typeof q)throw new cd(`unknown function pointer with signature ${h}: ${k}`);return q};class ie extends Error{}
var je=(h,k)=>{function q(D){C[D]||kd[D]||(wd[D]?wd[D].forEach(q):(y.push(D),C[D]=!0))}var y=[],C={};k.forEach(q);throw new ie(`${h}: `+y.map(nd).join([", "]));};function ke(h){for(var k=1;k<h.length;++k)if(null!==h[k]&&void 0===h[k].N)return!0;return!1}
function le(h,k,q,y,C){var D=k.length;if(2>D)throw new cd("argTypes array size mismatch! Must at least get return value and 'this' types!");var I=null!==k[1]&&null!==q,E=ke(k),L=!k[0].Yd,R=D-2,Y=Array(R),aa=[],W=[];return $c(h,function(...qa){W.length=0;aa.length=I?2:1;aa[0]=C;if(I){var fa=k[1].H(W,this);aa[1]=fa}for(var za=0;za<R;++za)Y[za]=k[za+2].H(W,qa[za]),aa.push(Y[za]);qa=y(...aa);if(E)td(W);else for(za=I?1:2;za<k.length;za++){var Ja=1===za?fa:Y[za-2];null!==k[za].N&&k[za].N(Ja)}fa=L?k[0].u(qa):
void 0;return fa})}
var me=(h,k)=>{for(var q=[],y=0;y<h;y++)q.push(fc[k+4*y>>2]);return q},ne=h=>{h=h.trim();const k=h.indexOf("(");return-1===k?h:h.slice(0,k)},oe=(h,k,q)=>{if(!(h instanceof Object))throw new cd(`${q} with invalid "this": ${h}`);if(!(h instanceof k.o.constructor))throw new cd(`${q} incompatible with "this" of type ${h.constructor.name}`);if(!h.m.v)throw new cd(`cannot call emscripten binding method ${q} on deleted object`);return Ud(h.m.v,h.m.B.o,k.o)},pe=h=>{9<h&&0===--bd[h+1]&&(bd[h]=void 0,ad.push(h))},
qe={name:"emscripten::val",u:h=>{var k=dd(h);pe(h);return k},H:(h,k)=>ed(k),S:ud,N:null},re=(h,k,q)=>{switch(k){case 1:return q?function(y){return this.u(ac[y])}:function(y){return this.u(bc[y])};case 2:return q?function(y){return this.u(cc[y>>1])}:function(y){return this.u(dc[y>>1])};case 4:return q?function(y){return this.u(ec[y>>2])}:function(y){return this.u(fc[y>>2])};default:throw new TypeError(`invalid integer width (${k}): ${h}`);}},se=(h,k)=>{switch(k){case 4:return function(q){return this.u(gc[q>>
2])};case 8:return function(q){return this.u(pc[q>>3])};default:throw new TypeError(`invalid float width (${k}): ${h}`);}},te=(h,k,q)=>{switch(k){case 1:return q?y=>ac[y]:y=>bc[y];case 2:return q?y=>cc[y>>1]:y=>dc[y>>1];case 4:return q?y=>ec[y>>2]:y=>fc[y>>2];default:throw new TypeError(`invalid integer width (${k}): ${h}`);}},ue=(h,k,q)=>{var y=bc;if(!(0<q))return 0;var C=k;q=k+q-1;for(var D=0;D<h.length;++D){var I=h.codePointAt(D);if(127>=I){if(k>=q)break;y[k++]=I}else if(2047>=I){if(k+1>=q)break;
y[k++]=192|I>>6;y[k++]=128|I&63}else if(65535>=I){if(k+2>=q)break;y[k++]=224|I>>12;y[k++]=128|I>>6&63;y[k++]=128|I&63}else{if(k+3>=q)break;y[k++]=240|I>>18;y[k++]=128|I>>12&63;y[k++]=128|I>>6&63;y[k++]=128|I&63;D++}}y[k]=0;return k-C},ve=h=>{for(var k=0,q=0;q<h.length;++q){var y=h.charCodeAt(q);127>=y?k++:2047>=y?k+=2:55296<=y&&57343>=y?(k+=4,++q):k+=3}return k},we=globalThis.TextDecoder?new TextDecoder("utf-16le"):void 0,xe=(h,k,q)=>{h>>=1;k=Yc(dc,h,k/2,q);if(16<k-h&&we)return we.decode(dc.subarray(h,
k));for(q="";h<k;++h)q+=String.fromCharCode(dc[h]);return q},ye=(h,k,q)=>{q??=2147483647;if(2>q)return 0;q-=2;var y=k;q=q<2*h.length?q/2:h.length;for(var C=0;C<q;++C)cc[k>>1]=h.charCodeAt(C),k+=2;cc[k>>1]=0;return k-y},ze=h=>2*h.length,Ae=(h,k,q)=>{var y="";h>>=2;for(var C=0;!(C>=k/4);C++){var D=fc[h+C];if(!D&&!q)break;y+=String.fromCodePoint(D)}return y},Be=(h,k,q)=>{q??=2147483647;if(4>q)return 0;var y=k;q=y+q-4;for(var C=0;C<h.length;++C){var D=h.codePointAt(C);65535<D&&C++;ec[k>>2]=D;k+=4;if(k+
4>q)break}ec[k>>2]=0;return k-y},Ce=h=>{for(var k=0,q=0;q<h.length;++q)65535<h.codePointAt(q)&&q++,k+=4;return k},De=[],Ee=h=>{var k=De.length;De.push(h);return k},Fe=(h,k)=>{for(var q=Array(h),y=0;y<h;++y)q[y]=od(fc[k+4*y>>2],`parameter ${y}`);return q},Ge={},He=h=>{var k=Ge[h];return void 0===k?gd(h):k},Ie=[0,31,60,91,121,152,182,213,244,274,305,335],Je=[0,31,59,90,120,151,181,212,243,273,304,334],Ke=[],Le=h=>{h.Sn=h.getExtension("WEBGL_draw_instanced_base_vertex_base_instance")},Me=h=>{h.Wn=h.getExtension("WEBGL_multi_draw_instanced_base_vertex_base_instance")},
Q,Ne=h=>{var k="EXT_color_buffer_float EXT_conservative_depth EXT_disjoint_timer_query_webgl2 EXT_texture_norm16 NV_shader_noperspective_interpolation WEBGL_clip_cull_distance EXT_clip_control EXT_color_buffer_half_float EXT_depth_clamp EXT_float_blend EXT_polygon_offset_clamp EXT_texture_compression_bptc EXT_texture_compression_rgtc EXT_texture_filter_anisotropic KHR_parallel_shader_compile OES_texture_float_linear WEBGL_blend_func_extended WEBGL_compressed_texture_astc WEBGL_compressed_texture_etc WEBGL_compressed_texture_etc1 WEBGL_compressed_texture_s3tc WEBGL_compressed_texture_s3tc_srgb WEBGL_debug_renderer_info WEBGL_debug_shaders WEBGL_lose_context WEBGL_multi_draw WEBGL_polygon_mode".split(" ");
return(h.getSupportedExtensions()||[]).filter(q=>k.includes(q))},Oe=1,Pe=[],Qe=[],Re=[],Se=[],Te=[],Ue=[],Ze=[],$e=[],af=[],bf=[],cf={},df=4,ef=0,ff=h=>{for(var k=Oe++,q=h.length;q<k;q++)h[q]=null;return k},hf=(h,k,q,y)=>{for(var C=0;C<h;C++){var D=Q[q](),I=D&&ff(y);D?(D.name=I,y[I]=D):gf||=1282;ec[k+4*C>>2]=I}},ub=(h,k)=>{var q=ff($e),y={handle:q,attributes:k,version:k.Vn,K:h};h.canvas&&(h.canvas.bd=y);$e[q]=y;if("undefined"==typeof k.Fd||k.Fd)if((h=y)||(h=jf),!h.Xd){h.Xd=!0;k=h.K;k.ce=k.getExtension("WEBGL_multi_draw");
k.Id=k.getExtension("EXT_polygon_offset_clamp");k.Hd=k.getExtension("EXT_clip_control");k.Pn=k.getExtension("WEBGL_polygon_mode");Le(k);Me(k);2<=h.version&&(k.mc=k.getExtension("EXT_disjoint_timer_query_webgl2"));if(2>h.version||!k.mc)k.mc=k.getExtension("EXT_disjoint_timer_query");for(var C of Ne(k))C.includes("lose_context")||C.includes("debug")||k.getExtension(C)}return q},vb=h=>{jf=$e[h];G.ctx=Q=jf?.K;return!(h&&!Q)},wb=h=>{jf===$e[h]&&(jf=null);"object"==typeof JSEvents&&JSEvents.Zn($e[h].K.canvas);
$e[h]?.K.canvas&&($e[h].K.canvas.bd=void 0);$e[h]=null},gf,jf,kf={},mf=()=>{if(!lf){var h={USER:"web_user",LOGNAME:"web_user",PATH:"/",PWD:"/",HOME:"/home/web_user",LANG:(globalThis.navigator?.language??"C").replace("-","_")+".UTF-8",_:Kb||"./this.program"},k;for(k in kf)void 0===kf[k]?delete h[k]:h[k]=kf[k];var q=[];for(k in h)q.push(`${k}=${h[k]}`);lf=q}return lf},lf,nf=[null,[],[]],of=[],pf=()=>{var h=Ne(Q);return h=h.concat(h.map(k=>"GL_"+k))},qf=(h,k)=>{if(k){var q=void 0;switch(h){case 36346:q=
1;break;case 36344:return;case 34814:case 36345:q=0;break;case 34466:var y=Q.getParameter(34467);q=y?y.length:0;break;case 33309:if(2>jf.version){gf||=1282;return}q=pf().length;break;case 33307:case 33308:if(2>jf.version){gf||=1280;return}q=33307==h?3:0}if(void 0===q)switch(y=Q.getParameter(h),typeof y){case "number":q=y;break;case "boolean":q=y?1:0;break;case "string":gf||=1280;return;case "object":if(null===y)switch(h){case 34964:case 35725:case 34965:case 36006:case 36007:case 32873:case 34229:case 36662:case 36663:case 35053:case 35055:case 36010:case 35097:case 35869:case 32874:case 36389:case 35983:case 35368:case 34068:q=
0;break;default:gf||=1280;return}else{if(y instanceof Float32Array||y instanceof Uint32Array||y instanceof Int32Array||y instanceof Array){for(h=0;h<y.length;++h)ec[k+4*h>>2]=y[h];return}try{q=y.name|0}catch(C){gf||=1280;Wb(`GL_INVALID_ENUM in glGet${0}v: Unknown object returned from WebGL getParameter(${h})! (error: ${C})`);return}}break;default:gf||=1280;Wb(`GL_INVALID_ENUM in glGet${0}v: Native code calling glGet${0}v(${h}) and it returns ${y} of type ${typeof y}!`);return}ec[k>>2]=q}else gf||=
1281},sf=h=>{var k=ve(h)+1,q=rf(k);q&&ue(h,q,k);return q},tf=h=>"]"==h.slice(-1)&&h.lastIndexOf("["),uf=h=>{h-=5120;return 0==h?ac:1==h?bc:2==h?cc:4==h?ec:6==h?gc:5==h||28922==h||28520==h||30779==h||30782==h?fc:dc},vf=(h,k,q,y,C)=>{h=uf(h);k=y*((ef||q)*({5:3,6:4,8:2,29502:3,29504:4,26917:2,26918:2,29846:3,29847:4}[k-6402]||1)*h.BYTES_PER_ELEMENT+df-1&-df);return h.subarray(C>>>31-Math.clz32(h.BYTES_PER_ELEMENT),C+k>>>31-Math.clz32(h.BYTES_PER_ELEMENT))},xf=h=>wf(h);
(()=>{let h=Od.prototype;Object.assign(h,{isAliasOf:function(q){if(!(this instanceof Od&&q instanceof Od))return!1;var y=this.m.B.o,C=this.m.v;q.m=q.m;var D=q.m.B.o;for(q=q.m.v;y.I;)C=y.Na(C),y=y.I;for(;D.I;)q=D.Na(q),D=D.I;return y===D&&C===q},clone:function(){this.m.v||Md(this);if(this.m.xa)return this.m.count.value+=1,this;var q=rd,y=Object,C=y.create,D=Object.getPrototypeOf(this),I=this.m;q=q(C.call(y,D,{m:{value:{count:I.count,Ea:I.Ea,xa:I.xa,v:I.v,B:I.B,J:I.J,T:I.T}}}));q.m.count.value+=1;q.m.Ea=
!1;return q},["delete"](){this.m.v||Md(this);if(this.m.Ea&&!this.m.xa)throw new cd("Object already scheduled for deletion");pd(this);var q=this.m;--q.count.value;0===q.count.value&&(q.J?q.T.$(q.J):q.B.o.$(q.v));this.m.xa||(this.m.J=void 0,this.m.v=void 0)},isDeleted:function(){return!this.m.v},deleteLater:function(){this.m.v||Md(this);if(this.m.Ea&&!this.m.xa)throw new cd("Object already scheduled for deletion");Nd.push(this);this.m.Ea=!0;return this}});const k=Symbol.dispose;k&&(h[k]=h["delete"])})();
Object.assign(be.prototype,{Nd(h){this.Dc&&(h=this.Dc(h));return h},lc(h){this.$?.(h)},S:ud,u:function(h){function k(){return this.bb?ae(this.o.Y,{B:this.ie,v:q,T:this,J:h}):ae(this.o.Y,{B:this,v:h})}var q=this.Nd(h);if(!q)return this.lc(h),null;var y=$d(this.o,q);if(void 0!==y){if(0===y.m.count.value)return y.m.v=q,y.m.J=h,y.clone();y=y.clone();this.lc(h);return y}y=this.o.Md(q);y=Pd[y];if(!y)return k.call(this);y=this.ab?y.zd:y.pointerType;var C=Zd(q,this.o,y.o);return null===C?k.call(this):this.bb?
ae(y.o.Y,{B:y,v:C,T:this,J:h}):ae(y.o.Y,{B:y,v:C})}});for(let h=0;32>h;++h)of.push(Array(h));G.print&&(Vb=G.print);G.printErr&&(Wb=G.printErr);G.wasmBinary&&(Xb=G.wasmBinary);G.thisProgram&&(Kb=G.thisProgram);if(G.preInit)for("function"==typeof G.preInit&&(G.preInit=[G.preInit]);0<G.preInit.length;)G.preInit.shift()();
var Bf={355721:()=>{G.onAssetChange&&G.onAssetChange()},355779:(h,k,q,y,C)=>{if("undefined"===typeof window||void 0===(window.AudioContext||window.webkitAudioContext))return 0;if("undefined"===typeof window.miniaudio){window.miniaudio={referenceCount:0};window.miniaudio.device_type={};window.miniaudio.device_type.playback=h;window.miniaudio.device_type.capture=k;window.miniaudio.device_type.duplex=q;window.miniaudio.device_state={};window.miniaudio.device_state.stopped=y;window.miniaudio.device_state.started=
C;let D=window.miniaudio;D.devices=[];D.track_device=function(I){for(var E=0;E<D.devices.length;++E)if(null==D.devices[E])return D.devices[E]=I,E;D.devices.push(I);return D.devices.length-1};D.untrack_device_by_index=function(I){for(D.devices[I]=null;0<D.devices.length;)if(null==D.devices[D.devices.length-1])D.devices.pop();else break};D.untrack_device=function(I){for(var E=0;E<D.devices.length;++E)if(D.devices[E]==I)return D.untrack_device_by_index(E)};D.get_device_by_index=function(I){return D.devices[I]};
D.unlock_event_types=["touchend","click"];D.unlock=function(){for(var I=0;I<D.devices.length;++I){var E=D.devices[I];null!=E&&null!=E.U&&E.state===D.device_state.started&&E.U.resume().then(()=>{yf(E.zc)},L=>{console.error("Failed to resume audiocontext",L)})}D.unlock_event_types.map(function(L){document.removeEventListener(L,D.unlock,!0)})};D.unlock_event_types.map(function(I){document.addEventListener(I,D.unlock,!0)})}window.miniaudio.referenceCount+=1;return 1},357957:()=>{"undefined"!==typeof window.miniaudio&&
(window.miniaudio.unlock_event_types.map(function(h){document.removeEventListener(h,window.miniaudio.unlock,!0)}),--window.miniaudio.referenceCount,0===window.miniaudio.referenceCount&&delete window.miniaudio)},358261:()=>void 0!==navigator.mediaDevices&&void 0!==navigator.mediaDevices.getUserMedia,358365:()=>{try{var h=new (window.AudioContext||window.webkitAudioContext),k=h.sampleRate;h.close();return k}catch(q){return 0}},358536:(h,k,q,y,C,D)=>{if("undefined"===typeof window.miniaudio)return-1;
var I={},E={};h==window.miniaudio.device_type.playback&&0!=q&&(E.sampleRate=q);I.U=new (window.AudioContext||window.webkitAudioContext)(E);I.U.suspend();I.state=window.miniaudio.device_state.stopped;q=0;h!=window.miniaudio.device_type.playback&&(q=k);I.ea=I.U.createScriptProcessor(y,q,k);I.ea.onaudioprocess=function(L){if(null==I.Ha||0==I.Ha.length||I.Ha.buffer!==gc.buffer)I.Ha=new Float32Array(gc.buffer,Number(C),y*k);if(h==window.miniaudio.device_type.capture||h==window.miniaudio.device_type.duplex){for(var R=
0;R<k;R+=1)for(var Y=L.inputBuffer.getChannelData(R),aa=I.Ha,W=0;W<y;W+=1)aa[W*k+R]=Y[W];zf(D,y,C)}if(h==window.miniaudio.device_type.playback||h==window.miniaudio.device_type.duplex)for(Af(D,y,C),R=0;R<L.outputBuffer.numberOfChannels;++R)for(Y=L.outputBuffer.getChannelData(R),aa=I.Ha,W=0;W<y;W+=1)Y[W]=aa[W*k+R];else for(R=0;R<L.outputBuffer.numberOfChannels;++R)L.outputBuffer.getChannelData(R).fill(0)};h!=window.miniaudio.device_type.capture&&h!=window.miniaudio.device_type.duplex||navigator.mediaDevices.getUserMedia({audio:!0,
video:!1}).then(function(L){I.lb=I.U.createMediaStreamSource(L);I.lb.connect(I.ea);I.ea.connect(I.U.destination)}).catch(function(L){console.log("Failed to get user media: "+L)});h==window.miniaudio.device_type.playback&&I.ea.connect(I.U.destination);I.zc=D;return window.miniaudio.track_device(I)},361480:h=>window.miniaudio.get_device_by_index(h).U.sampleRate,361553:h=>{h=window.miniaudio.get_device_by_index(h);void 0!==h.ea&&(h.ea.onaudioprocess=function(){},h.ea.disconnect(),h.ea=void 0);void 0!==
h.lb&&(h.lb.disconnect(),h.lb=void 0);h.U.close();h.U=void 0;h.zc=void 0},361953:h=>{window.miniaudio.untrack_device_by_index(h)},362003:h=>{h=window.miniaudio.get_device_by_index(h);h.U.resume();h.state=window.miniaudio.device_state.started},362142:h=>{h=window.miniaudio.get_device_by_index(h);h.U.suspend();h.state=window.miniaudio.device_state.stopped}},md,rf,ld,Cf,Df,Ef,Ff,Gf,Hf,If,Jf,Kf,Lf,Mf,yf,zf,Af,Nf,Of,Ec,wf,Gc,sc,ee,Qf={__syscall_fcntl64:function(){return 0},__syscall_ioctl:function(){return 0},
__syscall_openat:function(){},_abort_js:()=>tc(""),_embind_create_inheriting_constructor:(h,k,q)=>{h=gd(h);k=od(k,"wrapper");q=dd(q);var y=k.o,C=y.Y,D=y.I.Y,I=y.I.constructor;h=$c(h,function(...E){for(var L of y.I.Bc)if(this[L]===D[L])throw new fd(`Pure virtual function ${L} must be implemented in JavaScript`);Object.defineProperty(this,"__parent",{value:C});this.__construct(...E)});C.__construct=function(...E){if(this===C)throw new cd("Pass correct 'this' to __construct");E=I.implement(this,...E);
pd(E);var L=E.m;E.notifyOnDestruction();L.xa=!0;Object.defineProperties(this,{m:{value:L}});rd(this);E=L.v;E=jd(y,E);if(hd.hasOwnProperty(E))throw new cd(`Tried to register registered instance: ${E}`);hd[E]=this};C.__destruct=function(){if(this===C)throw new cd("Pass correct 'this' to __destruct");pd(this);var E=this.m.v;E=jd(y,E);if(hd.hasOwnProperty(E))delete hd[E];else throw new cd(`Tried to unregister unregistered instance: ${E}`);};h.prototype=Object.create(C);Object.assign(h.prototype,q);return ed(h)},
_embind_finalize_value_object:h=>{var k=sd[h];delete sd[h];var q=k.Nb,y=k.$,C=k.pc,D=C.map(I=>I.Qd).concat(C.map(I=>I.Jn));zd([h],D,I=>{var E={},L,R;for([L,R]of C.entries()){const Y=I[L],aa=R.Od,W=R.Pd,qa=I[L+C.length],fa=R.In,za=R.Kn;E[R.Jd]={read:Ja=>Y.u(aa(W,Ja)),write:(Ja,Ra)=>{var Ea=[];fa(za,Ja,qa.H(Ea,Ra));td(Ea)},optional:Y.optional}}return[{name:k.name,u:Y=>{var aa={},W;for(W in E)aa[W]=E[W].read(Y);y(Y);return aa},H:(Y,aa)=>{for(var W in E)if(!(W in aa||E[W].optional))throw new TypeError(`Missing field: "${W}"`);
var qa=q();for(W in E)E[W].write(qa,aa[W]);null!==Y&&Y.push(y,qa);return qa},S:ud,N:y}]})},_embind_register_bigint:()=>{},_embind_register_bool:(h,k,q,y)=>{k=gd(k);yd(h,{name:k,u:function(C){return!!C},H:function(C,D){return D?q:y},S:function(C){return this.u(bc[C])},N:null})},_embind_register_class:(h,k,q,y,C,D,I,E,L,R,Y,aa,W)=>{Y=gd(Y);D=he(C,D);E&&=he(I,E);R&&=he(L,R);W=he(aa,W);var qa=Sd(Y);Rd(qa,function(){je(`Cannot construct ${Y} due to unbound types`,[y])});zd([h,k,q],y?[y]:[],fa=>{fa=fa[0];
if(y){var za=fa.o;var Ja=za.Y}else Ja=Od.prototype;fa=$c(Y,function(...bb){if(Object.getPrototypeOf(this)!==Ra)throw new cd(`Use 'new' to construct ${Y}`);if(void 0===Ea.ga)throw new cd(`${Y} has no accessible constructor`);var Ha=Ea.ga[bb.length];if(void 0===Ha)throw new cd(`Tried to invoke ctor of ${Y} with invalid number of parameters (${bb.length}) - expected (${Object.keys(Ea.ga).toString()}) parameters instead!`);return Ha.apply(this,bb)});var Ra=Object.create(Ja,{constructor:{value:fa}});fa.prototype=
Ra;var Ea=new Td(Y,fa,Ra,W,za,D,E,R);if(Ea.I){var Pa;(Pa=Ea.I).Pa??(Pa.Pa=[]);Ea.I.Pa.push(Ea)}za=new be(Y,Ea,!0,!1,!1);Pa=new be(Y+"*",Ea,!1,!1,!1);Ja=new be(Y+" const*",Ea,!1,!0,!1);Pd[h]={pointerType:Pa,zd:Ja};ce(qa,fa);return[za,Pa,Ja]})},_embind_register_class_class_function:(h,k,q,y,C,D,I)=>{var E=me(q,y);k=gd(k);k=ne(k);D=he(C,D);zd([],[h],L=>{function R(){je(`Cannot call ${Y} due to unbound types`,E)}L=L[0];var Y=`${L.name}.${k}`;k.startsWith("@@")&&(k=Symbol[k.substring(2)]);var aa=L.o.constructor;
void 0===aa[k]?(R.ba=q-1,aa[k]=R):(Qd(aa,k,Y),aa[k].G[q-1]=R);zd([],E,W=>{W=le(Y,[W[0],null].concat(W.slice(1)),null,D,I);void 0===aa[k].G?(W.ba=q-1,aa[k]=W):aa[k].G[q-1]=W;if(L.o.Pa)for(const qa of L.o.Pa)qa.constructor.hasOwnProperty(k)||(qa.constructor[k]=W);return[]});return[]})},_embind_register_class_class_property:(h,k,q,y,C,D,I,E)=>{k=gd(k);D=he(C,D);zd([],[h],L=>{L=L[0];var R=`${L.name}.${k}`,Y={get(){je(`Cannot access ${R} due to unbound types`,[q])},enumerable:!0,configurable:!0};Y.set=
E?()=>{je(`Cannot access ${R} due to unbound types`,[q])}:()=>{throw new cd(`${R} is a read-only property`);};Object.defineProperty(L.o.constructor,k,Y);zd([],[q],aa=>{aa=aa[0];var W={get(){return aa.u(D(y))},enumerable:!0};E&&(E=he(I,E),W.set=qa=>{var fa=[];E(y,aa.H(fa,qa));td(fa)});Object.defineProperty(L.o.constructor,k,W);return[]});return[]})},_embind_register_class_constructor:(h,k,q,y,C,D)=>{var I=me(k,q);C=he(y,C);zd([],[h],E=>{E=E[0];var L=`constructor ${E.name}`;void 0===E.o.ga&&(E.o.ga=
[]);if(void 0!==E.o.ga[k-1])throw new cd(`Cannot register multiple constructors with identical number of parameters (${k-1}) for class '${E.name}'! Overload resolution is currently only performed using the parameter count, not actual type info!`);E.o.ga[k-1]=()=>{je(`Cannot construct ${E.name} due to unbound types`,I)};zd([],I,R=>{R.splice(1,0,null);E.o.ga[k-1]=le(L,R,null,C,D);return[]});return[]})},_embind_register_class_function:(h,k,q,y,C,D,I,E)=>{var L=me(q,y);k=gd(k);k=ne(k);D=he(C,D);zd([],
[h],R=>{function Y(){je(`Cannot call ${aa} due to unbound types`,L)}R=R[0];var aa=`${R.name}.${k}`;k.startsWith("@@")&&(k=Symbol[k.substring(2)]);E&&R.o.Bc.push(k);var W=R.o.Y,qa=W[k];void 0===qa||void 0===qa.G&&qa.className!==R.name&&qa.ba===q-2?(Y.ba=q-2,Y.className=R.name,W[k]=Y):(Qd(W,k,aa),W[k].G[q-2]=Y);zd([],L,fa=>{fa=le(aa,fa,R,D,I);void 0===W[k].G?(fa.ba=q-2,W[k]=fa):W[k].G[q-2]=fa;return[]});return[]})},_embind_register_class_property:(h,k,q,y,C,D,I,E,L,R)=>{k=gd(k);C=he(y,C);zd([],[h],
Y=>{Y=Y[0];var aa=`${Y.name}.${k}`,W={get(){je(`Cannot access ${aa} due to unbound types`,[q,I])},enumerable:!0,configurable:!0};W.set=L?()=>je(`Cannot access ${aa} due to unbound types`,[q,I]):()=>{throw new cd(aa+" is a read-only property");};Object.defineProperty(Y.o.Y,k,W);zd([],L?[q,I]:[q],qa=>{var fa=qa[0],za={get(){var Ra=oe(this,Y,aa+" getter");return fa.u(C(D,Ra))},enumerable:!0};if(L){L=he(E,L);var Ja=qa[1];za.set=function(Ra){var Ea=oe(this,Y,aa+" setter"),Pa=[];L(R,Ea,Ja.H(Pa,Ra));td(Pa)}}Object.defineProperty(Y.o.Y,
k,za);return[]});return[]})},_embind_register_emval:h=>yd(h,qe),_embind_register_enum:(h,k,q,y,C)=>{k=gd(k);C=0===C?"object":1===C?"number":"string";switch(C){case "object":function I(){}I.values={};yd(h,{name:k,constructor:I,valueType:C,u:function(E){return this.constructor.values[E]},H:(E,L)=>L.value,S:re(k,q,y),N:null});Rd(k,I);break;case "number":var D={};yd(h,{name:k,Gb:D,valueType:C,u:E=>E,H:(E,L)=>L,S:re(k,q,y),N:null});Rd(k,D);delete G[k].ba;break;case "string":D={},yd(h,{name:k,Rc:{},Gc:{},
Gb:D,valueType:C,u:function(E){return this.Gc[E]},H:function(E,L){return this.Rc[L]},S:re(k,q,y),N:null}),Rd(k,D),delete G[k].ba}},_embind_register_enum_value:(h,k,q)=>{var y=od(h,"enum");k=gd(k);switch(y.valueType){case "object":h=y.constructor;y=Object.create(y.constructor.prototype,{value:{value:q},constructor:{value:$c(`${y.name}_${k}`,function(){})}});h.values[q]=y;h[k]=y;break;case "number":y.Gb[k]=q;break;case "string":y.Rc[k]=q,y.Gc[q]=k,y.Gb[k]=k}},_embind_register_float:(h,k,q)=>{k=gd(k);
yd(h,{name:k,u:y=>y,H:(y,C)=>C,S:se(k,q),N:null})},_embind_register_function:(h,k,q,y,C,D)=>{var I=me(k,q);h=gd(h);h=ne(h);C=he(y,C);Rd(h,function(){je(`Cannot call ${h} due to unbound types`,I)},k-1);zd([],I,E=>{ce(h,le(h,[E[0],null].concat(E.slice(1)),null,C,D),k-1);return[]})},_embind_register_integer:(h,k,q,y,C)=>{k=gd(k);let D=E=>E;if(0===y){var I=32-8*q;D=E=>E<<I>>>I;C=D(C)}yd(h,{name:k,u:D,H:(E,L)=>L,S:te(k,q,0!==y),N:null})},_embind_register_memory_view:(h,k,q)=>{function y(D){return new C(ac.buffer,
fc[D+4>>2],fc[D>>2])}var C=[Int8Array,Uint8Array,Int16Array,Uint16Array,Int32Array,Uint32Array,Float32Array,Float64Array][k];q=gd(q);yd(h,{name:q,u:y,S:y},{Wd:!0})},_embind_register_std_string:(h,k)=>{k=gd(k);yd(h,{name:k,u(q){var y=(y=q+4)?Zc(bc,y,fc[q>>2],!0):"";md(q);return y},H(q,y){y instanceof ArrayBuffer&&(y=new Uint8Array(y));var C="string"==typeof y;if(!(C||ArrayBuffer.isView(y)&&1==y.BYTES_PER_ELEMENT))throw new cd("Cannot pass non-string to std::string");var D=C?ve(y):y.length;var I=rf(4+
D+1),E=I+4;fc[I>>2]=D;C?ue(y,E,D+1):bc.set(y,E);null!==q&&q.push(md,I);return I},S:ud,N(q){md(q)}})},_embind_register_std_wstring:(h,k,q)=>{q=gd(q);if(2===k){var y=xe;var C=ye;var D=ze}else y=Ae,C=Be,D=Ce;yd(h,{name:q,u:I=>{var E=y(I+4,fc[I>>2]*k,!0);md(I);return E},H:(I,E)=>{if("string"!=typeof E)throw new cd(`Cannot pass non-string to C++ string type ${q}`);var L=D(E),R=rf(4+L+k);fc[R>>2]=L/k;C(E,R+4,L+k);null!==I&&I.push(md,R);return R},S:ud,N(I){md(I)}})},_embind_register_value_object:(h,k,q,
y,C,D)=>{sd[h]={name:gd(k),Nb:he(q,y),$:he(C,D),pc:[]}},_embind_register_value_object_field:(h,k,q,y,C,D,I,E,L,R)=>{sd[h].pc.push({Jd:gd(k),Qd:q,Od:he(y,C),Pd:D,Jn:I,In:he(E,L),Kn:R})},_embind_register_void:(h,k)=>{k=gd(k);yd(h,{Yd:!0,name:k,u:()=>{},H:()=>{}})},_emscripten_throw_longjmp:()=>{throw Infinity;},_emval_create_invoker:(h,k,q)=>{var [y,...C]=Fe(h,k),D=y.H.bind(y),I=C.map(L=>L.S.bind(L));h--;var E=Array(h);k=`methodCaller<(${C.map(L=>L.name)}) => ${y.name}>`;return Ee($c(k,(L,R,Y,aa)=>
{for(var W=0,qa=0;qa<h;++qa)E[qa]=I[qa](aa+W),W+=8;switch(q){case 0:var fa=dd(L).apply(null,E);break;case 2:fa=Reflect.construct(dd(L),E);break;case 3:fa=E[0];break;case 1:fa=dd(L)[He(R)](...E)}L=[];fa=D(L,fa);L.length&&(fc[Y>>2]=ed(L));return fa}))},_emval_decref:pe,_emval_get_module_property:h=>{h=He(h);return ed(G[h])},_emval_get_property:(h,k)=>{h=dd(h);k=dd(k);return ed(h[k])},_emval_incref:h=>{9<h&&(bd[h+1]+=1)},_emval_invoke:(h,k,q,y,C)=>De[h](k,q,y,C),_emval_new_array:()=>ed([]),_emval_new_cstring:h=>
ed(He(h)),_emval_new_object:()=>ed({}),_emval_run_destructors:h=>{var k=dd(h);td(k);pe(h)},_emval_set_property:(h,k,q)=>{h=dd(h);k=dd(k);q=dd(q);h[k]=q},_gmtime_js:function(h,k,q){h=new Date(1E3*(k+2097152>>>0<4194305-!!h?(h>>>0)+4294967296*k:NaN));ec[q>>2]=h.getUTCSeconds();ec[q+4>>2]=h.getUTCMinutes();ec[q+8>>2]=h.getUTCHours();ec[q+12>>2]=h.getUTCDate();ec[q+16>>2]=h.getUTCMonth();ec[q+20>>2]=h.getUTCFullYear()-1900;ec[q+24>>2]=h.getUTCDay();ec[q+28>>2]=(h.getTime()-Date.UTC(h.getUTCFullYear(),
0,1,0,0,0,0))/864E5|0},_localtime_js:function(h,k,q){h=new Date(1E3*(k+2097152>>>0<4194305-!!h?(h>>>0)+4294967296*k:NaN));ec[q>>2]=h.getSeconds();ec[q+4>>2]=h.getMinutes();ec[q+8>>2]=h.getHours();ec[q+12>>2]=h.getDate();ec[q+16>>2]=h.getMonth();ec[q+20>>2]=h.getFullYear()-1900;ec[q+24>>2]=h.getDay();k=h.getFullYear();ec[q+28>>2]=(0!==k%4||0===k%100&&0!==k%400?Je:Ie)[h.getMonth()]+h.getDate()-1|0;ec[q+36>>2]=-(60*h.getTimezoneOffset());k=(new Date(h.getFullYear(),6,1)).getTimezoneOffset();var y=(new Date(h.getFullYear(),
0,1)).getTimezoneOffset();ec[q+32>>2]=(k!=y&&h.getTimezoneOffset()==Math.min(y,k))|0},_timegm_js:function(h){var k=new Date(Date.UTC(ec[h+20>>2]+1900,ec[h+16>>2],ec[h+12>>2],ec[h+8>>2],ec[h+4>>2],ec[h>>2],0));ec[h+24>>2]=k.getUTCDay();ec[h+28>>2]=(k.getTime()-Date.UTC(k.getUTCFullYear(),0,1,0,0,0,0))/864E5|0;h=k.getTime()/1E3;Of((yc=h,1<=+Math.abs(yc)?0<yc?+Math.floor(yc/4294967296)>>>0:~~+Math.ceil((yc-+(~~yc>>>0))/4294967296)>>>0:0));return h>>>0},_tzset_js:(h,k,q,y)=>{var C=(new Date).getFullYear(),
D=(new Date(C,0,1)).getTimezoneOffset();C=(new Date(C,6,1)).getTimezoneOffset();fc[h>>2]=60*Math.max(D,C);ec[k>>2]=Number(D!=C);k=I=>{var E=Math.abs(I);return`UTC${0<=I?"-":"+"}${String(Math.floor(E/60)).padStart(2,"0")}${String(E%60).padStart(2,"0")}`};h=k(D);k=k(C);C<D?(ue(h,q,17),ue(k,y,17)):(ue(h,y,17),ue(k,q,17))},beginPixelLocalStorageWEBGL:function(h,k,q){(h=$e[h].K.jb)&&h.beginPixelLocalStorageWEBGL(new Uint32Array(sc.buffer,4*q,k))},clock_time_get:function(h,k,q,y){if(!(0<=h&&3>=h))return 28;
h=0===h?Date.now():performance.now();h=Math.round(1E6*h);zc=[h>>>0,(yc=h,1<=+Math.abs(yc)?0<yc?+Math.floor(yc/4294967296)>>>0:~~+Math.ceil((yc-+(~~yc>>>0))/4294967296)>>>0:0)];ec[y>>2]=zc[0];ec[y+4>>2]=zc[1];return 0},decode_image:function(h,k,q,y,C){var D=G.images;D||(D=new Map,G.images=D);q=new Uint8Array(sc.buffer,q,y);y=new Uint8Array(y);y.set(q);y=new Blob([y],{type:"image/png"});if(C)C=G.imageBlobs,C||(C=new Map,G.imageBlobs=C),C.set(k,y),G.riveReplayWorkerDecodeImage(h,k,y);else{var I=new Image;
D.set(k,I);I.src=URL.createObjectURL(y);I.onload=function(){G._setWebImage(h,I.width,I.height)};I.onerror=function(){G._riveWebImageUndecodable(h)}}},delete_image:function(h){var k=G.images,q=k&&k.get(h);q&&(q.close&&q.close(),k.delete(h));(k=G.imageBlobs)&&k.delete(h)},emscripten_asm_const_int:(h,k,q)=>{Ke.length=0;for(var y;y=bc[k++];){var C=105!=y;C&=112!=y;q+=C&&q%8?4:0;Ke.push(112==y?fc[q>>2]:105==y?ec[q>>2]:pc[q>>3]);q+=C?8:4}return Bf[h](...Ke)},emscripten_date_now:()=>Date.now(),emscripten_get_now:()=>
performance.now(),emscripten_is_main_browser_thread:()=>!wa,emscripten_resize_heap:h=>{var k=bc.length;h>>>=0;if(2147483648<h)return!1;for(var q=1;4>=q;q*=2){var y=k*(1+.2/q);y=Math.min(y,h+100663296);a:{y=(Math.min(2147483648,65536*Math.ceil(Math.max(h,y)/65536))-sc.buffer.byteLength+65535)/65536|0;try{sc.grow(y);rc();var C=1;break a}catch(D){}C=void 0}if(C)return!0}return!1},emscripten_webgl_enable_extension:(h,k)=>{h=$e[h];k=k?Zc(bc,k):"";k.startsWith("GL_")&&(k=k.slice(3));"WEBGL_draw_instanced_base_vertex_base_instance"==
k&&Le(Q);"WEBGL_multi_draw_instanced_base_vertex_base_instance"==k&&Me(Q);"WEBGL_multi_draw"==k&&(Q.ce=Q.getExtension("WEBGL_multi_draw"));"EXT_polygon_offset_clamp"==k&&(Q.Id=Q.getExtension("EXT_polygon_offset_clamp"));"EXT_clip_control"==k&&(Q.Hd=Q.getExtension("EXT_clip_control"));"WEBGL_polygon_mode"==k&&(Q.Pn=Q.getExtension("WEBGL_polygon_mode"));return!!h.K.getExtension(k)},emscripten_webgl_get_current_context:()=>jf?jf.handle:0,emscripten_webgl_make_context_current:h=>vb(h)?0:-5,enable_WEBGL_provoking_vertex:function(h){h=
$e[h].K;h.Cc=h.getExtension("WEBGL_provoking_vertex");return!!h.Cc},enable_WEBGL_shader_pixel_local_storage_coherent:function(h){h=$e[h].K;const k=h.getExtension("WEBGL_shader_pixel_local_storage");if(k&&k.isCoherent()){if(5==k.framebufferTexturePixelLocalStorageWEBGL.length)return h.jb=k,!0;console.warn("WEBGL_shader_pixel_local_storage is advertised, but a deprecated version has been detected. Disabling.")}return!1},endPixelLocalStorageWEBGL:function(h,k,q){(h=$e[h].K.jb)&&h.endPixelLocalStorageWEBGL(new Uint32Array(sc.buffer,
4*q,k))},ensure_images_map:function(){G.images||(G.images=new Map)},environ_get:(h,k)=>{var q=0,y=0,C;for(C of mf()){var D=k+q;fc[h+y>>2]=D;q+=ue(C,D,Infinity)+1;y+=4}return 0},environ_sizes_get:(h,k)=>{var q=mf();fc[h>>2]=q.length;h=0;for(var y of q)h+=ve(y)+1;fc[k>>2]=h;return 0},fd_close:()=>52,fd_read:()=>52,fd_seek:function(){return 70},fd_write:(h,k,q,y)=>{for(var C=0,D=0;D<q;D++){var I=fc[k>>2],E=fc[k+4>>2];k+=8;for(var L=0;L<E;L++){var R=h,Y=bc[I+L],aa=nf[R];0===Y||10===Y?((1===R?Vb:Wb)(Zc(aa)),
aa.length=0):aa.push(Y)}C+=E}fc[y>>2]=C;return 0},finish_image_decode:function(h,k){G.finishImageDecode(h,k)},framebufferPixelLocalClearValuefvWEBGL:function(h,k,q,y,C,D){(h=$e[h].K.jb)&&h.framebufferPixelLocalClearValuefvWEBGL(k,[q,y,C,D])},framebufferTexturePixelLocalStorageWEBGL:function(h,k,q,y,C,D){(h=$e[h].K.jb)&&h.framebufferTexturePixelLocalStorageWEBGL(k,Te[q],y,C,D)},glActiveTexture:h=>Q.activeTexture(h),glAttachShader:(h,k)=>{Q.attachShader(Qe[h],Ue[k])},glBindBuffer:(h,k)=>{35051==h?Q.Ab=
k:35052==h&&(Q.Da=k);Q.bindBuffer(h,Pe[k])},glBindBufferRange:(h,k,q,y,C)=>{Q.bindBufferRange(h,k,Pe[q],y,C)},glBindFramebuffer:(h,k)=>{Q.bindFramebuffer(h,Re[k])},glBindRenderbuffer:(h,k)=>{Q.bindRenderbuffer(h,Se[k])},glBindSampler:(h,k)=>{Q.bindSampler(h,af[k])},glBindTexture:(h,k)=>{Q.bindTexture(h,Te[k])},glBindVertexArray:h=>{Q.bindVertexArray(Ze[h])},glBlendEquation:h=>Q.blendEquation(h),glBlendFunc:(h,k)=>Q.blendFunc(h,k),glBlitFramebuffer:(h,k,q,y,C,D,I,E,L,R)=>Q.blitFramebuffer(h,k,q,y,
C,D,I,E,L,R),glBufferData:(h,k,q,y)=>{q&&k?Q.bufferData(h,bc,y,q,k):Q.bufferData(h,k,y)},glBufferSubData:(h,k,q,y)=>{q&&Q.bufferSubData(h,k,bc,y,q)},glClear:h=>Q.clear(h),glClearBufferfv:(h,k,q)=>{Q.clearBufferfv(h,k,gc,q>>2)},glClearBufferuiv:(h,k,q)=>{Q.clearBufferuiv(h,k,fc,q>>2)},glClearColor:(h,k,q,y)=>Q.clearColor(h,k,q,y),glClearDepthf:h=>Q.clearDepth(h),glClearStencil:h=>Q.clearStencil(h),glClientWaitSync:(h,k,q,y)=>Q.clientWaitSync(bf[h],k,(q>>>0)+4294967296*y),glColorMask:(h,k,q,y)=>{Q.colorMask(!!h,
!!k,!!q,!!y)},glCompileShader:h=>{Q.compileShader(Ue[h])},glCompressedTexSubImage2D:(h,k,q,y,C,D,I,E,L)=>{Q.Da||!E?Q.compressedTexSubImage2D(h,k,q,y,C,D,I,E,L):Q.compressedTexSubImage2D(h,k,q,y,C,D,I,bc,L,E)},glCreateProgram:()=>{var h=ff(Qe),k=Q.createProgram();k.name=h;k.gb=k.eb=k.fb=0;k.Vb=1;Qe[h]=k;return h},glCreateShader:h=>{var k=ff(Ue);Ue[k]=Q.createShader(h);return k},glCullFace:h=>Q.cullFace(h),glDeleteBuffers:(h,k)=>{for(var q=0;q<h;q++){var y=ec[k+4*q>>2],C=Pe[y];C&&(Q.deleteBuffer(C),
C.name=0,Pe[y]=null,y==Q.Ab&&(Q.Ab=0),y==Q.Da&&(Q.Da=0))}},glDeleteFramebuffers:(h,k)=>{for(var q=0;q<h;++q){var y=ec[k+4*q>>2],C=Re[y];C&&(Q.deleteFramebuffer(C),C.name=0,Re[y]=null)}},glDeleteProgram:h=>{if(h){var k=Qe[h];k?(Q.deleteProgram(k),k.name=0,Qe[h]=null):gf||=1281}},glDeleteRenderbuffers:(h,k)=>{for(var q=0;q<h;q++){var y=ec[k+4*q>>2],C=Se[y];C&&(Q.deleteRenderbuffer(C),C.name=0,Se[y]=null)}},glDeleteShader:h=>{if(h){var k=Ue[h];k?(Q.deleteShader(k),Ue[h]=null):gf||=1281}},glDeleteSync:h=>
{if(h){var k=bf[h];k?(Q.deleteSync(k),k.name=0,bf[h]=null):gf||=1281}},glDeleteTextures:(h,k)=>{for(var q=0;q<h;q++){var y=ec[k+4*q>>2],C=Te[y];C&&(Q.deleteTexture(C),C.name=0,Te[y]=null)}},glDeleteVertexArrays:(h,k)=>{for(var q=0;q<h;q++){var y=ec[k+4*q>>2];Q.deleteVertexArray(Ze[y]);Ze[y]=null}},glDepthFunc:h=>Q.depthFunc(h),glDepthMask:h=>{Q.depthMask(!!h)},glDepthRangef:(h,k)=>Q.depthRange(h,k),glDisable:h=>Q.disable(h),glDrawArrays:(h,k,q)=>{Q.drawArrays(h,k,q)},glDrawArraysInstanced:(h,k,q,
y)=>{Q.drawArraysInstanced(h,k,q,y)},glDrawBuffers:(h,k)=>{for(var q=of[h],y=0;y<h;y++)q[y]=ec[k+4*y>>2];Q.drawBuffers(q)},glDrawElements:(h,k,q,y)=>{Q.drawElements(h,k,q,y)},glDrawElementsInstanced:(h,k,q,y,C)=>{Q.drawElementsInstanced(h,k,q,y,C)},glEnable:h=>Q.enable(h),glEnableVertexAttribArray:h=>{Q.enableVertexAttribArray(h)},glFenceSync:(h,k)=>(h=Q.fenceSync(h,k))?(k=ff(bf),h.name=k,bf[k]=h,k):0,glFlush:()=>Q.flush(),glFramebufferRenderbuffer:(h,k,q,y)=>{Q.framebufferRenderbuffer(h,k,q,Se[y])},
glFramebufferTexture2D:(h,k,q,y,C)=>{Q.framebufferTexture2D(h,k,q,Te[y],C)},glFrontFace:h=>Q.frontFace(h),glGenBuffers:(h,k)=>{hf(h,k,"createBuffer",Pe)},glGenFramebuffers:(h,k)=>{hf(h,k,"createFramebuffer",Re)},glGenRenderbuffers:(h,k)=>{hf(h,k,"createRenderbuffer",Se)},glGenTextures:(h,k)=>{hf(h,k,"createTexture",Te)},glGenVertexArrays:(h,k)=>{hf(h,k,"createVertexArray",Ze)},glGenerateMipmap:h=>Q.generateMipmap(h),glGetFramebufferAttachmentParameteriv:(h,k,q,y)=>{h=Q.getFramebufferAttachmentParameter(h,
k,q);if(h instanceof WebGLRenderbuffer||h instanceof WebGLTexture)h=h.name|0;ec[y>>2]=h},glGetIntegerv:(h,k)=>qf(h,k),glGetProgramiv:(h,k,q)=>{if(q)if(h>=Oe)gf||=1281;else if(h=Qe[h],35716==k)h=Q.getProgramInfoLog(h),null===h&&(h="(unknown error)"),ec[q>>2]=h.length+1;else if(35719==k){if(!h.gb){var y=Q.getProgramParameter(h,35718);for(k=0;k<y;++k)h.gb=Math.max(h.gb,Q.getActiveUniform(h,k).name.length+1)}ec[q>>2]=h.gb}else if(35722==k){if(!h.eb)for(y=Q.getProgramParameter(h,35721),k=0;k<y;++k)h.eb=
Math.max(h.eb,Q.getActiveAttrib(h,k).name.length+1);ec[q>>2]=h.eb}else if(35381==k){if(!h.fb)for(y=Q.getProgramParameter(h,35382),k=0;k<y;++k)h.fb=Math.max(h.fb,Q.getActiveUniformBlockName(h,k).length+1);ec[q>>2]=h.fb}else ec[q>>2]=Q.getProgramParameter(h,k);else gf||=1281},glGetString:h=>{var k=cf[h];if(!k){switch(h){case 7939:k=sf(pf().join(" "));break;case 7936:case 7937:case 37445:case 37446:(k=Q.getParameter(h))||(gf||=1280);k=k?sf(k):0;break;case 7938:k=sf(`OpenGL ES 3.0 (${Q.getParameter(7938)})`);
break;case 35724:k=Q.getParameter(35724);var q=k.match(/^WebGL GLSL ES ([0-9]\.[0-9][0-9]?)(?:$| .*)/);null!==q&&(3==q[1].length&&(q[1]+="0"),k=`OpenGL ES GLSL ES ${q[1]} (${k})`);k=sf(k);break;default:gf||=1280}cf[h]=k}return k},glGetUniformBlockIndex:(h,k)=>Q.getUniformBlockIndex(Qe[h],k?Zc(bc,k):""),glGetUniformLocation:(h,k)=>{k=k?Zc(bc,k):"";if(h=Qe[h]){var q=h,y=q.Ma,C=q.Pc,D;if(!y){q.Ma=y={};q.Oc={};var I=Q.getProgramParameter(q,35718);for(D=0;D<I;++D){var E=Q.getActiveUniform(q,D);var L=E.name;
E=E.size;var R=tf(L);R=0<R?L.slice(0,R):L;var Y=q.Vb;q.Vb+=E;C[R]=[E,Y];for(L=0;L<E;++L)y[Y]=L,q.Oc[Y++]=R}}q=h.Ma;y=0;C=k;D=tf(k);0<D&&(y=parseInt(k.slice(D+1))>>>0,C=k.slice(0,D));if((C=h.Pc[C])&&y<C[0]&&(y+=C[1],q[y]=q[y]||Q.getUniformLocation(h,k)))return y}else gf||=1281;return-1},glInvalidateFramebuffer:(h,k,q)=>{for(var y=of[k],C=0;C<k;C++)y[C]=ec[q+4*C>>2];Q.invalidateFramebuffer(h,y)},glLinkProgram:h=>{h=Qe[h];Q.linkProgram(h);h.Ma=0;h.Pc={}},glPixelStorei:(h,k)=>{3317==h?df=k:3314==h&&(ef=
k);Q.pixelStorei(h,k)},glReadPixels:(h,k,q,y,C,D,I)=>{if(Q.Ab)Q.readPixels(h,k,q,y,C,D,I);else{var E=uf(D);I>>>=31-Math.clz32(E.BYTES_PER_ELEMENT);Q.readPixels(h,k,q,y,C,D,E,I)}},glRenderbufferStorage:(h,k,q,y)=>Q.renderbufferStorage(h,k,q,y),glRenderbufferStorageMultisample:(h,k,q,y,C)=>Q.renderbufferStorageMultisample(h,k,q,y,C),glScissor:(h,k,q,y)=>Q.scissor(h,k,q,y),glShaderSource:(h,k,q,y)=>{for(var C="",D=0;D<k;++D){var I=(I=fc[q+4*D>>2])?Zc(bc,I,y?fc[y+4*D>>2]:void 0):"";C+=I}Q.shaderSource(Ue[h],
C)},glStencilFunc:(h,k,q)=>Q.stencilFunc(h,k,q),glStencilFuncSeparate:(h,k,q,y)=>Q.stencilFuncSeparate(h,k,q,y),glStencilMask:h=>Q.stencilMask(h),glStencilOp:(h,k,q)=>Q.stencilOp(h,k,q),glStencilOpSeparate:(h,k,q,y)=>Q.stencilOpSeparate(h,k,q,y),glTexImage2D:(h,k,q,y,C,D,I,E,L)=>{if(Q.Da)Q.texImage2D(h,k,q,y,C,D,I,E,L);else if(L){var R=uf(E);L>>>=31-Math.clz32(R.BYTES_PER_ELEMENT);Q.texImage2D(h,k,q,y,C,D,I,E,R,L)}else R=L?vf(E,I,y,C,L):null,Q.texImage2D(h,k,q,y,C,D,I,E,R)},glTexParameteri:(h,k,q)=>
Q.texParameteri(h,k,q),glTexStorage2D:(h,k,q,y,C)=>Q.texStorage2D(h,k,q,y,C),glTexStorage3D:(h,k,q,y,C,D)=>Q.texStorage3D(h,k,q,y,C,D),glTexSubImage2D:(h,k,q,y,C,D,I,E,L)=>{if(Q.Da)Q.texSubImage2D(h,k,q,y,C,D,I,E,L);else if(L){var R=uf(E);Q.texSubImage2D(h,k,q,y,C,D,I,E,R,L>>>31-Math.clz32(R.BYTES_PER_ELEMENT))}else L=L?vf(E,I,C,D,L):null,Q.texSubImage2D(h,k,q,y,C,D,I,E,L)},glUniform1i:(h,k)=>{var q=Q,y=q.uniform1i;var C=Q.Cd;if(C){var D=C.Ma[h];"number"==typeof D&&(C.Ma[h]=D=Q.getUniformLocation(C,
C.Oc[h]+(0<D?`[${D}]`:"")));h=D}else gf||=1282,h=void 0;y.call(q,h,k)},glUniformBlockBinding:(h,k,q)=>{h=Qe[h];Q.uniformBlockBinding(h,k,q)},glUseProgram:h=>{h=Qe[h];Q.useProgram(h);Q.Cd=h},glVertexAttribDivisor:(h,k)=>{Q.vertexAttribDivisor(h,k)},glVertexAttribIPointer:(h,k,q,y,C)=>{Q.vertexAttribIPointer(h,k,q,y,C)},glVertexAttribPointer:(h,k,q,y,C,D)=>{Q.vertexAttribPointer(h,k,q,!!y,C,D)},glViewport:(h,k,q,y)=>Q.viewport(h,k,q,y),invoke_vii:Pf,isWindowsBrowser:function(){return-1<navigator.platform.indexOf("Win")},
provokingVertexWEBGL:function(h,k){(h=$e[h].K.Cc)&&h.provokingVertexWEBGL(k)},riveWebAttachRunner:function(h){const k=G.riveScripting;if(!k)return 0;const q=(y,C)=>{y=sf(y);C(y);md(y)};k.od({exports:G,Ud:y=>{y=fc[(Jf()>>2)+y];return 0===y?void 0:ee.get(y)},ha:()=>bc,sc:()=>pc,La:Hc,kb:xf,Ka:Fc,Jb:rf,ua:md,Oa:y=>y?Zc(bc,y):"",Xc:(y,C,D)=>ue(y,C,D),memory:()=>sc,ke:(y,C,D)=>q(D,I=>G._rive_web_processor_event(y,C,I)),Hb:(y,C)=>q(C,D=>Hf(y,D)),Zd:(y,C)=>q(C,D=>Gf(y,D)),$d:y=>{y=If(y);return 0===y?null:
y?Zc(bc,y):""},fe:h});return 1},riveWebAudioRefusal:function(){const h=G.riveScripting.audioRefusal();return null===h?0:sf(h)},riveWebCall:function(h,k,q,y,C,D,I){return G.riveScripting.call(h,k,q,y,C,D,I)},riveWebHasExport:function(h,k){return G.riveScripting.Rd(h,k)},riveWebJobRun:function(h,k,q,y,C,D,I,E,L,R){h=G.riveScripting.runJob(h,k,()=>bc.slice(q,q+y),C,bc.slice(D,D+I),()=>Atomics.load(ec,E>>2),L);if(!h.ok)return sf(h.error);R=Ff(R,h.output.length);bc.set(h.output,R);return 0},riveWebMemoryPages:function(h){return G.riveScripting.ge(h)},
riveWebPreparing:function(h){return G.riveScripting.la(h)},riveWebRaise:function(h,k){G.riveScripting.me(h,k)},riveWebReadMemory:function(h,k,q,y){return G.riveScripting.read(h,k>>>0,q,y>>>0)},riveWebRegister:function(h,k,q){G.riveScripting.register(h,bc.subarray(k,k+q))},riveWebRelease:function(h){G.riveScripting?.release(h)},riveWebStart:function(h){h=G.riveScripting.start(h);return null===h?0:sf(h)},riveWebStringLength:function(h,k){return G.riveScripting.Nn(h,k>>>0)},riveWebTimeOrigin:function(){return performance.timeOrigin},
riveWebWorkerCollect:function(h){h=G.riveScripting.workerCollect(h);return null===h?0:sf(h)},riveWebWorkerEnd:function(h){G.riveScripting.workerEnd(h)},riveWebWorkerStart:function(h,k,q,y,C,D,I,E,L,R){let Y=!1;k=G.riveScripting.workerStart(k,q,()=>bc.slice(y,y+C),D,bc.slice(I,I+E),{wait:(aa,W,qa)=>Kf(h,aa,W,qa),finished:(aa,W)=>{if(!Y){Y=!0;if(aa){const qa=Ff(L,W.length);bc.set(W,qa)}Lf(h,aa)}},Mn:()=>Mf(h)});if(!k.ok)return sf(k.error);fc[R>>2]=k.id;return 0},riveWebWorkerWake:function(h,k,q){h=
G.riveScripting.workerWake(h,k,q);return null===h?0:sf(h)},riveWebWriteMemory:function(h,k,q,y){return G.riveScripting.write(h,k>>>0,q,y>>>0)},upload_image:function(h,k){var q=G.images;q&&(k=q.get(k))&&(h=$e[h].K,h.pixelStorei(h.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!0),h.texImage2D(h.TEXTURE_2D,0,h.RGBA,h.RGBA,h.UNSIGNED_BYTE,k),h.pixelStorei(h.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1))},wasm_start_image_decode:function(h,k,q){k=new Uint8Array(sc.buffer,k,q);var y=new Uint8Array(q);y.set(k);Promise.resolve().then(function(){return createImageBitmap(new Blob([y]))}).then(function(C){var D=
(new OffscreenCanvas(C.width,C.height)).getContext("2d");D.drawImage(C,0,0);D=D.getImageData(0,0,C.width,C.height);var I=D.data.length,E=Cf(I);E?((new Uint8Array(sc.buffer,E,I)).set(D.data),Df(h,C.width,C.height,E,I)):Ef(h)}).catch(function(){Ef(h)})}};function Pf(h,k,q){var y=Gc();try{ee.get(h)(k,q)}catch(C){Ec(y);if(C!==C+0)throw C;Nf(1,0)}}var Rf;
Rf=await (async function(){function h(q){q=Rf=q.exports;md=q.free;rf=q.malloc;G._setWebImage=q.setWebImage;G._riveWebImageUndecodable=q.riveWebImageUndecodable;ld=q.__getTypeName;Cf=G._wasm_image_decode_alloc=q.wasm_image_decode_alloc;Df=G._wasm_image_decode_complete=q.wasm_image_decode_complete;Ef=G._wasm_image_decode_error=q.wasm_image_decode_error;G._rive_web_vm_module_export=q.rive_web_vm_module_export;G._rive_web_vm_frame_boundary=q.rive_web_vm_frame_boundary;Ff=G._rive_web_job_output=
q.rive_web_job_output;Gf=G._rive_web_lane_fail=q.rive_web_lane_fail;Hf=G._rive_web_lane_log=q.rive_web_lane_log;If=G._rive_web_lane_fuel=q.rive_web_lane_fuel;G._rive_web_vm_booting=q.rive_web_vm_booting;G._rive_web_vm_start_fuel=q.rive_web_vm_start_fuel;G._rive_web_vm_start_refusal=q.rive_web_vm_start_refusal;Jf=G._rive_web_calls=q.rive_web_calls;Kf=G._rive_web_worker_wait=q.rive_web_worker_wait;Lf=G._rive_web_worker_finished=q.rive_web_worker_finished;Mf=G._rive_web_worker_stopping=q.rive_web_worker_stopping;
yf=G._ma_device__on_notification_unlocked=q.ma_device__on_notification_unlocked;G._ma_malloc_emscripten=q.ma_malloc_emscripten;G._ma_free_emscripten=q.ma_free_emscripten;zf=G._ma_device_process_pcm_frames_capture__webaudio=q.ma_device_process_pcm_frames_capture__webaudio;Af=G._ma_device_process_pcm_frames_playback__webaudio=q.ma_device_process_pcm_frames_playback__webaudio;Nf=q.setThrew;Of=q._emscripten_tempret_set;Ec=q._emscripten_stack_restore;wf=q._emscripten_stack_alloc;Gc=q.emscripten_stack_get_current;
de.vij=q.dynCall_vij;de.iij=q.dynCall_iij;de.ji=q.dynCall_ji;de.iiiji=q.dynCall_iiiji;de.iiji=q.dynCall_iiji;de.jii=q.dynCall_jii;de.vijj=q.dynCall_vijj;de.jiji=q.dynCall_jiji;sc=q.memory;ee=q.__indirect_function_table;rc();return Rf}var k={env:Qf,wasi_snapshot_preview1:Qf};if(G.instantiateWasm)return new Promise(q=>{G.instantiateWasm(k,(y,C)=>{q(h(y,C))})});uc??=G.locateFile?G.locateFile("canvas_advanced.wasm",Lb):Lb+"canvas_advanced.wasm";return h((await xc(k)).instance)}());
(function(){function h(){G.calledRun=!0;if(!Yb){qc=!0;Rf.__wasm_call_ctors();Zb?.(G);G.onRuntimeInitialized?.();if(G.postRun)for("function"==typeof G.postRun&&(G.postRun=[G.postRun]);G.postRun.length;){var k=G.postRun.shift();Bc.push(k)}Ac(Bc)}}if(G.preRun)for("function"==typeof G.preRun&&(G.preRun=[G.preRun]);G.preRun.length;)Dc();Ac(Cc);G.setStatus?(G.setStatus("Running..."),setTimeout(()=>{setTimeout(()=>G.setStatus(""),1);h()},1)):h()})();qc?moduleRtn=G:moduleRtn=new Promise((h,k)=>{Zb=h;$b=k});
;return moduleRtn}})();
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = (Rive);


/***/ }),
/* 7 */
/***/ (() => {

/* (ignored) */

/***/ }),
/* 8 */
/***/ ((module) => {

"use strict";
module.exports = /*#__PURE__*/JSON.parse('{"name":"@rive-app/canvas","version":"2.61.0","description":"Rive web runtime with the canvas renderer. Rive is an agent-native 2D and 3D engine for games, apps, and interactive UI.","main":"rive.js","homepage":"https://rive.app","repository":{"type":"git","url":"https://github.com/rive-app/rive-wasm/tree/master/js"},"keywords":["rive","animation","interactive","ui","game-engine","graphics"],"author":"Rive","contributors":["Luigi Rosso <luigi@rive.app> (https://rive.app)","Maxwell Talbot <max@rive.app> (https://rive.app)","Arthur Vivian <arthur@rive.app> (https://rive.app)","Umberto Sonnino <umberto@rive.app> (https://rive.app)","Matthew Sullivan <matt.j.sullivan@gmail.com> (mailto:matt.j.sullivan@gmail.com)"],"license":"MIT","files":["rive.js","rive.js.map","rive.wasm","rive_fallback.wasm","rive.d.ts","rive_advanced.mjs.d.ts","runtimeLoader.d.ts","xr.d.ts","utils","semantics"],"typings":"rive.d.ts","dependencies":{},"browser":{"fs":false,"path":false}}');

/***/ }),
/* 9 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   AccessibilityOverlay: () => (/* reexport safe */ _accessibilityOverlay__WEBPACK_IMPORTED_MODULE_1__.AccessibilityOverlay),
/* harmony export */   CHECK_STATE_MASK: () => (/* reexport safe */ _types__WEBPACK_IMPORTED_MODULE_2__.CHECK_STATE_MASK),
/* harmony export */   CHECK_STATE_OFFSET: () => (/* reexport safe */ _types__WEBPACK_IMPORTED_MODULE_2__.CHECK_STATE_OFFSET),
/* harmony export */   SemanticActionType: () => (/* reexport safe */ _types__WEBPACK_IMPORTED_MODULE_2__.SemanticActionType),
/* harmony export */   SemanticCheckState: () => (/* reexport safe */ _types__WEBPACK_IMPORTED_MODULE_2__.SemanticCheckState),
/* harmony export */   SemanticMode: () => (/* reexport safe */ _types__WEBPACK_IMPORTED_MODULE_2__.SemanticMode),
/* harmony export */   SemanticRole: () => (/* reexport safe */ _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole),
/* harmony export */   SemanticState: () => (/* reexport safe */ _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState),
/* harmony export */   SemanticTrait: () => (/* reexport safe */ _types__WEBPACK_IMPORTED_MODULE_2__.SemanticTrait),
/* harmony export */   SemanticTreeModel: () => (/* reexport safe */ _semanticTreeModel__WEBPACK_IMPORTED_MODULE_0__.SemanticTreeModel),
/* harmony export */   checkStateOf: () => (/* reexport safe */ _types__WEBPACK_IMPORTED_MODULE_2__.checkStateOf),
/* harmony export */   hasState: () => (/* reexport safe */ _types__WEBPACK_IMPORTED_MODULE_2__.hasState),
/* harmony export */   hasTrait: () => (/* reexport safe */ _types__WEBPACK_IMPORTED_MODULE_2__.hasTrait),
/* harmony export */   roleName: () => (/* reexport safe */ _types__WEBPACK_IMPORTED_MODULE_2__.roleName),
/* harmony export */   stateNames: () => (/* reexport safe */ _types__WEBPACK_IMPORTED_MODULE_2__.stateNames),
/* harmony export */   traitNames: () => (/* reexport safe */ _types__WEBPACK_IMPORTED_MODULE_2__.traitNames)
/* harmony export */ });
/* harmony import */ var _semanticTreeModel__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(10);
/* harmony import */ var _accessibilityOverlay__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(12);
/* harmony import */ var _types__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(11);





/***/ }),
/* 10 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   SemanticTreeModel: () => (/* binding */ SemanticTreeModel)
/* harmony export */ });
/* harmony import */ var _types__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(11);

/**
 * Maintains an in-memory semantic tree built from incremental
 * {@link SemanticsDiff} updates received each frame from the WASM runtime.
 *
 * Processing order within {@link applyDiff} follows the contract defined in
 * `semantic_snapshot.hpp`: removed → added → moved → childrenUpdated →
 * updatedSemantic → updatedGeometry.
 */
class SemanticTreeModel {
    constructor() {
        this._nodesById = new Map();
        this._roots = [];
        this._semanticVersion = 0;
        this._geometryVersion = 0;
        this._geometryChangedIds = new Set();
        this._semanticChangedIds = new Set();
        this._debug = false;
    }
    get nodeCount() {
        return this._nodesById.size;
    }
    /** Bumped when semantic content or tree structure changes. */
    get semanticVersion() {
        return this._semanticVersion;
    }
    /** Bumped when node bounds change without a semantic/structural change. */
    get geometryVersion() {
        return this._geometryVersion;
    }
    /** Node IDs whose bounds changed in the most recent {@link applyDiff}. */
    get geometryChangedIds() {
        return this._geometryChangedIds;
    }
    /**
     * Node IDs whose semantic fields (role/label/value/hint/flags/headingLevel)
     * changed in the most recent {@link applyDiff}. Structural changes (moves,
     * child reorders, removals) bump {@link semanticVersion} but don't mark
     * nodes here — element attributes don't depend on tree position.
     */
    get semanticChangedIds() {
        return this._semanticChangedIds;
    }
    /** Root node IDs in sibling order. */
    get roots() {
        return this._roots;
    }
    /** Look up a node by its ID, or undefined if not in the tree. */
    nodeById(id) {
        return this._nodesById.get(id);
    }
    /** The node with SemanticState.Focused, or undefined. */
    focusedNode() {
        // Manual iteration: runs every frame and must stop at the first hit (the
        // TS target forbids for-of over Map iterators).
        const it = this._nodesById.values();
        for (let r = it.next(); !r.done; r = it.next()) {
            if ((0,_types__WEBPACK_IMPORTED_MODULE_0__.hasState)(r.value.stateFlags, _types__WEBPACK_IMPORTED_MODULE_0__.SemanticState.Focused))
                return r.value;
        }
        return;
    }
    /** Current index of a node among its siblings (or roots), or -1 if absent. */
    siblingIndexOf(id) {
        const node = this._nodesById.get(id);
        if (!node)
            return -1;
        if (node.parentId < 0)
            return this._roots.indexOf(id);
        const parent = this._nodesById.get(node.parentId);
        return parent ? parent.children.indexOf(id) : -1;
    }
    /** Detach a node from its current parent (or from roots). */
    detach(id) {
        const node = this._nodesById.get(id);
        if (!node)
            return;
        if (node.parentId < 0) {
            const idx = this._roots.indexOf(id);
            if (idx !== -1)
                this._roots.splice(idx, 1);
        }
        else {
            const parent = this._nodesById.get(node.parentId);
            if (parent) {
                const idx = parent.children.indexOf(id);
                if (idx !== -1)
                    parent.children.splice(idx, 1);
            }
        }
    }
    /** Attach a node under a parent at a given sibling index (or as root). */
    attach(id, parentId, siblingIndex) {
        const node = this._nodesById.get(id);
        if (!node)
            return;
        if (parentId < 0) {
            node.parentId = -1;
            const idx = clamp(siblingIndex, 0, this._roots.length);
            this._roots.splice(idx, 0, id);
        }
        else {
            const parent = this._nodesById.get(parentId);
            if (!parent) {
                node.parentId = -1;
                this._roots.push(id);
            }
            else {
                node.parentId = parentId;
                const idx = clamp(siblingIndex, 0, parent.children.length);
                parent.children.splice(idx, 0, id);
            }
        }
    }
    /** Recursively remove a node and all descendants. */
    removeSubtree(id) {
        const node = this._nodesById.get(id);
        if (!node)
            return;
        // Copy children array — we're mutating during traversal
        const kids = [...node.children];
        for (const child of kids) {
            this.removeSubtree(child);
        }
        this.detach(id);
        this._nodesById.delete(id);
    }
    /**
     * Apply an incremental diff to the tree. Bumps version counters and notifies
     * listeners only when the tree actually changed.
     *
     * No-op diffs (field values identical to current model) do not bump
     * versions — the native side guards against emitting these, but applyDiff
     * defends its subscribers regardless.
     */
    applyDiff(diff) {
        this._geometryChangedIds.clear();
        this._semanticChangedIds.clear();
        let semanticChanged = false;
        let geometryChanged = false;
        const markSemantic = () => {
            semanticChanged = true;
        };
        const markSemanticNode = (id) => {
            semanticChanged = true;
            this._semanticChangedIds.add(id);
        };
        const markGeometry = (id) => {
            geometryChanged = true;
            this._geometryChangedIds.add(id);
        };
        // 1. removed
        for (const id of diff.removed) {
            if (this._nodesById.has(id)) {
                this.removeSubtree(id);
                markSemantic();
            }
        }
        // 2. added
        for (const n of diff.added) {
            const existing = this._nodesById.get(n.id);
            if (existing) {
                if (semanticFieldsDiffer(existing, n)) {
                    applySemantic(existing, n);
                    markSemanticNode(n.id);
                }
                if (geometryFieldsDiffer(existing, n)) {
                    applyGeometry(existing, n);
                    markGeometry(n.id);
                }
            }
            else {
                this._nodesById.set(n.id, nodeFromDiff(n));
                markSemanticNode(n.id);
                markGeometry(n.id);
            }
            this.detach(n.id);
            this.attach(n.id, n.parentId, n.siblingIndex);
        }
        // 3. moved
        // The runtime emits a node as "moved" when its parentId OR siblingIndex
        // changes, so a reorder-only move (same parent, new index) is still a
        // structural/semantic change. Compare the actual position before and after
        // re-attaching so that geometry-only or no-op moves don't bump the semantic
        // version (which would defeat the semantic/geometry version split).
        for (const n of diff.moved) {
            const existing = this._nodesById.get(n.id);
            if (!existing)
                continue;
            const parentChanged = existing.parentId !== n.parentId;
            const oldIndex = this.siblingIndexOf(n.id);
            const geomChanged = geometryFieldsDiffer(existing, n);
            if (geomChanged) {
                applyGeometry(existing, n);
                markGeometry(n.id);
            }
            this.detach(n.id);
            this.attach(n.id, n.parentId, n.siblingIndex);
            if (parentChanged || this.siblingIndexOf(n.id) !== oldIndex) {
                markSemantic();
            }
        }
        // 4. childrenUpdated
        for (const update of diff.childrenUpdated) {
            if (update.parentId < 0) {
                const next = update.childIds.filter((id) => this._nodesById.has(id));
                if (!arraysEqual(this._roots, next)) {
                    this._roots.length = 0;
                    this._roots.push(...next);
                    for (const id of this._roots) {
                        const node = this._nodesById.get(id);
                        if (node)
                            node.parentId = -1;
                    }
                    markSemantic();
                }
            }
            else {
                const parent = this._nodesById.get(update.parentId);
                if (!parent)
                    continue;
                const next = update.childIds.filter((id) => this._nodesById.has(id));
                if (!arraysEqual(parent.children, next)) {
                    parent.children.length = 0;
                    parent.children.push(...next);
                    for (const id of parent.children) {
                        const node = this._nodesById.get(id);
                        if (node)
                            node.parentId = update.parentId;
                    }
                    markSemantic();
                }
            }
        }
        // 5. updatedSemantic — semantic fields updated
        for (const n of diff.updatedSemantic) {
            const existing = this._nodesById.get(n.id);
            if (!existing)
                continue;
            if (!semanticFieldsDiffer(existing, n))
                continue;
            applySemantic(existing, n);
            markSemanticNode(n.id);
        }
        // 6. updatedGeometry — bounds of a semantic node updated
        for (const n of diff.updatedGeometry) {
            const existing = this._nodesById.get(n.id);
            if (!existing)
                continue;
            if (!geometryFieldsDiffer(existing, n))
                continue;
            applyGeometry(existing, n);
            markGeometry(n.id);
        }
        if (!semanticChanged && !geometryChanged)
            return;
        if (semanticChanged)
            this._semanticVersion++;
        if (geometryChanged)
            this._geometryVersion++;
        if (this._debug) {
            this.logDiff(diff, semanticChanged, geometryChanged);
        }
    }
    /** Enable/disable debug logging of diffs to the console. */
    set debug(enabled) {
        this._debug = enabled;
    }
    logDiff(diff, semanticChanged, geometryChanged) {
        const lines = [
            `[rive:semantics] semantic v${this._semanticVersion}` +
                (geometryChanged ? ` geometry v${this._geometryVersion}` : "") +
                (semanticChanged ? "" : " (geometry-only)"),
        ];
        for (const id of diff.removed) {
            lines.push(`  - removed #${id}`);
        }
        for (const n of diff.added) {
            lines.push(`  + added #${n.id} ${(0,_types__WEBPACK_IMPORTED_MODULE_0__.roleName)(n.role)}` +
                (n.label ? ` "${n.label}"` : "") +
                ` bounds:(${n.minX.toFixed(1)},${n.minY.toFixed(1)})-(${n.maxX.toFixed(1)},${n.maxY.toFixed(1)})` +
                ` states=[${(0,_types__WEBPACK_IMPORTED_MODULE_0__.stateNames)(n.stateFlags)}]` +
                ` traits=[${(0,_types__WEBPACK_IMPORTED_MODULE_0__.traitNames)(n.traitFlags)}]`);
        }
        for (const n of diff.moved) {
            lines.push(`  ~ moved #${n.id} → parent=${n.parentId} idx=${n.siblingIndex}` +
                ` bounds:(${n.minX.toFixed(1)},${n.minY.toFixed(1)})-(${n.maxX.toFixed(1)},${n.maxY.toFixed(1)})`);
        }
        for (const u of diff.childrenUpdated) {
            lines.push(`  ↕ children of ${u.parentId < 0 ? "root" : "#" + u.parentId}: [${u.childIds.join(", ")}]`);
        }
        for (const n of diff.updatedSemantic) {
            lines.push(`  ✎ semantic #${n.id} ${(0,_types__WEBPACK_IMPORTED_MODULE_0__.roleName)(n.role)}` +
                (n.label ? ` "${n.label}"` : "") +
                ` states=[${(0,_types__WEBPACK_IMPORTED_MODULE_0__.stateNames)(n.stateFlags)}]` +
                ` traits=[${(0,_types__WEBPACK_IMPORTED_MODULE_0__.traitNames)(n.traitFlags)}]`);
        }
        for (const n of diff.updatedGeometry) {
            lines.push(`  ⊞ geometry #${n.id} (${n.minX.toFixed(1)},${n.minY.toFixed(1)})-(${n.maxX.toFixed(1)},${n.maxY.toFixed(1)})`);
        }
        console.log(lines.join("\n"));
    }
    /**
     * Returns every node in depth-first order, paired with its depth level.
     * Useful for debug logging / rendering a flat list.
     */
    flattened() {
        const out = [];
        const walk = (id, depth) => {
            const node = this._nodesById.get(id);
            if (!node)
                return;
            out.push({ depth, node });
            for (const child of node.children) {
                walk(child, depth + 1);
            }
        };
        for (const root of this._roots) {
            walk(root, 0);
        }
        return out;
    }
}
function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
}
function arraysEqual(a, b) {
    if (a.length !== b.length)
        return false;
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i])
            return false;
    }
    return true;
}
function nodeFromDiff(n) {
    return {
        id: n.id,
        parentId: -1,
        role: n.role,
        label: n.label,
        value: n.value,
        hint: n.hint,
        stateFlags: n.stateFlags,
        traitFlags: n.traitFlags,
        headingLevel: n.headingLevel,
        minX: n.minX,
        minY: n.minY,
        maxX: n.maxX,
        maxY: n.maxY,
        children: [],
    };
}
/** Compare role/label/value/hint/stateFlags/traitFlags/headingLevel. */
function semanticFieldsDiffer(a, b) {
    return (a.role !== b.role ||
        a.label !== b.label ||
        a.value !== b.value ||
        a.hint !== b.hint ||
        a.stateFlags !== b.stateFlags ||
        a.traitFlags !== b.traitFlags ||
        a.headingLevel !== b.headingLevel);
}
/** Compare only bounds (minX/minY/maxX/maxY). */
function geometryFieldsDiffer(a, b) {
    return (a.minX !== b.minX ||
        a.minY !== b.minY ||
        a.maxX !== b.maxX ||
        a.maxY !== b.maxY);
}
function applySemantic(target, src) {
    target.role = src.role;
    target.label = src.label;
    target.value = src.value;
    target.hint = src.hint;
    target.stateFlags = src.stateFlags;
    target.traitFlags = src.traitFlags;
    target.headingLevel = src.headingLevel;
}
function applyGeometry(target, src) {
    target.minX = src.minX;
    target.minY = src.minY;
    target.maxX = src.maxX;
    target.maxY = src.maxY;
}


/***/ }),
/* 11 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   CHECK_STATE_MASK: () => (/* binding */ CHECK_STATE_MASK),
/* harmony export */   CHECK_STATE_OFFSET: () => (/* binding */ CHECK_STATE_OFFSET),
/* harmony export */   SemanticActionType: () => (/* binding */ SemanticActionType),
/* harmony export */   SemanticCheckState: () => (/* binding */ SemanticCheckState),
/* harmony export */   SemanticMode: () => (/* binding */ SemanticMode),
/* harmony export */   SemanticRole: () => (/* binding */ SemanticRole),
/* harmony export */   SemanticState: () => (/* binding */ SemanticState),
/* harmony export */   SemanticTrait: () => (/* binding */ SemanticTrait),
/* harmony export */   checkStateOf: () => (/* binding */ checkStateOf),
/* harmony export */   hasState: () => (/* binding */ hasState),
/* harmony export */   hasTrait: () => (/* binding */ hasTrait),
/* harmony export */   roleName: () => (/* binding */ roleName),
/* harmony export */   stateNames: () => (/* binding */ stateNames),
/* harmony export */   traitNames: () => (/* binding */ traitNames)
/* harmony export */ });
// ---------------------------------------------------------------------------
// SemanticRole — mirrors rive::SemanticRole
// ---------------------------------------------------------------------------
const SemanticRole = {
    none: 0,
    button: 1,
    link: 2,
    checkbox: 3,
    switchControl: 4,
    slider: 5,
    textField: 6,
    text: 7,
    image: 8,
    group: 9,
    list: 10,
    listItem: 11,
    tab: 12,
    tabList: 13,
    dialog: 14,
    alertDialog: 15,
    radioGroup: 16,
    radioButton: 17,
};
// ---------------------------------------------------------------------------
// SemanticState — mirrors rive::SemanticState bitmask
//
// Bits 0-7 are trait-gated (only meaningful when the corresponding
// SemanticTrait is set). Bits 8-13 are non-trait states.
//
// Check state is the exception: it is a two-bit *field* at bits 2-3 rather
// than a flag, because a checkbox is tri-state. It is not a member of this
// table — read it with checkStateOf().
// ---------------------------------------------------------------------------
const SemanticState = {
    None: 0,
    // Trait-gated
    Expanded: 1 << 0, // requires Expandable
    Selected: 1 << 1, // requires Selectable
    // Bits 2-3 are the check state field, not independent flags -- see SemanticCheckState.
    Toggled: 1 << 4, // requires Toggleable
    Required: 1 << 5, // requires Requirable
    Disabled: 1 << 6, // requires Enablable
    Focused: 1 << 7, // requires Focusable
    // Non-trait
    Hidden: 1 << 8,
    LiveRegion: 1 << 9,
    ReadOnly: 1 << 10,
    Modal: 1 << 11,
    Obscured: 1 << 12,
    Multiline: 1 << 13,
};
function hasState(flags, state) {
    return (flags & state) !== 0;
}
// SemanticCheckState — mirrors rive::SemanticCheckState
//
// The tri-state of a checkable node. Occupies two bits of stateFlags at
// CHECK_STATE_OFFSET, so it is read as a value rather than tested as a flag.
// Only meaningful when the Checkable trait is set.
const SemanticCheckState = {
    Unchecked: 0,
    Checked: 1,
    Mixed: 2,
};
/** Bit offset of the check field within stateFlags. */
const CHECK_STATE_OFFSET = 2;
/** Mask of the check field within stateFlags. */
const CHECK_STATE_MASK = 0b11 << CHECK_STATE_OFFSET;
/**
 * Decodes the check field out of `flags`. The field is two bits. Returns 0, 1, or 2
 * per the mapping in SemanticCheckState.
 */
function checkStateOf(flags) {
    const value = (flags & CHECK_STATE_MASK) >> CHECK_STATE_OFFSET;
    return value >= SemanticCheckState.Mixed
        ? SemanticCheckState.Mixed
        : value;
}
/**
 * Controls when the instance builds semantic trees and accessibility overlays.
 *
 * - `disabled`: no semantics work.
 * - `enabled`: semantics and overlay are active immediately after load.
 */
const SemanticMode = {
    Disabled: "disabled",
    Enabled: "enabled",
};
// ---------------------------------------------------------------------------
// SemanticTrait — mirrors rive::SemanticTrait bitmask
//
// Traits declare what *capabilities* a node has. A state flag is only
// meaningful when its corresponding trait is set.
// ---------------------------------------------------------------------------
const SemanticTrait = {
    None: 0,
    Expandable: 1 << 0,
    Selectable: 1 << 1,
    Checkable: 1 << 2,
    Toggleable: 1 << 3,
    Requirable: 1 << 4,
    Enablable: 1 << 5,
    Focusable: 1 << 6,
};
function hasTrait(flags, trait) {
    return (flags & trait) !== 0;
}
// ---------------------------------------------------------------------------
// SemanticActionType — mirrors rive::SemanticActionType
// ---------------------------------------------------------------------------
const SemanticActionType = {
    tap: 0,
    increase: 1,
    decrease: 2,
};
// ---------------------------------------------------------------------------
// Helpers — readable names for bitmask flags
// ---------------------------------------------------------------------------
const _roleNames = {};
for (const [name, val] of Object.entries(SemanticRole)) {
    _roleNames[val] = name;
}
const _stateEntries = Object.entries(SemanticState).filter(([, v]) => v !== 0);
const _traitEntries = Object.entries(SemanticTrait).filter(([, v]) => v !== 0);
function roleName(role) {
    return _roleNames[role] ?? `unknown(${role})`;
}
function stateNames(flags) {
    if (flags === 0)
        return "none";
    const active = [];
    for (const [name, bit] of _stateEntries) {
        if (flags & bit)
            active.push(name);
    }
    switch (checkStateOf(flags)) {
        case SemanticCheckState.Checked:
            active.push("Checked");
            break;
        case SemanticCheckState.Mixed:
            active.push("Mixed");
            break;
    }
    return active.join(", ") || "none";
}
function traitNames(flags) {
    if (flags === 0)
        return "none";
    const active = [];
    for (const [name, bit] of _traitEntries) {
        if (flags & bit)
            active.push(name);
    }
    return active.join(", ") || "none";
}


/***/ }),
/* 12 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   AccessibilityOverlay: () => (/* binding */ AccessibilityOverlay)
/* harmony export */ });
/* harmony import */ var _claimedKeyEvents__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(13);
/* harmony import */ var _utils_canvasOffset__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(14);
/* harmony import */ var _types__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(11);



let warnedUnpositionedWrapper = false;
/**
 * Warns once per page when no positioned element sits at or inside the canvas's
 * nearest scroll container: the overlay then can't scroll with the canvas. Reads only.
 */
function warnIfWrapperUnpositioned(canvas) {
    if (warnedUnpositionedWrapper)
        return;
    // Null when detached (or display:none / fixed); nothing to judge yet.
    const offsetParent = canvas.offsetParent;
    if (!offsetParent)
        return;
    const scrolls = (v) => v === "auto" || v === "scroll" || v === "overlay";
    let scroller = null;
    let el = canvas.parentElement;
    // Bounds pathological nesting.
    const MAX_ANCESTOR_WALK = 32;
    for (let i = 0; el && el !== document.documentElement && i < MAX_ANCESTOR_WALK; i++, el = el.parentElement) {
        const style = getComputedStyle(el);
        if (scrolls(style.overflowX) || scrolls(style.overflowY)) {
            scroller = el;
            break;
        }
    }
    // Only the viewport scrolls: any offsetParent scrolls with the page.
    if (!scroller || scroller.contains(offsetParent))
        return;
    warnedUnpositionedWrapper = true;
    console.warn('[Rive] Semantics: give the element wrapping the <canvas> "position: relative" (or another positioned value) so the semantic overlay scrolls with the canvas. Without it, screen readers may scroll to stale positions when the canvas is inside a scrolling container.');
}
/**
 * Creates and manages an invisible DOM tree overlaying a Rive canvas. This is for
 * screen readers to discover and interact with the Rive content.
 *
 * Each semantic node in the {@link SemanticTreeModel} gets a corresponding
 * DOM element with appropriate ARIA role, states, and action handlers so
 * assistive technologies (i.e. screen readers) can discover
 * and interact with the Rive content.
 *
 * Each node receives a prefixed ID (`id=rive-{instanceId}-sem-{nodeId}`) to avoid host-page ID collisions.
 * The nodeID is Rive's semantic node ID from core runtime.
 * Each node is styled with `pointer-events: none`. Interactive nodes can receive
 * programmatic focus and keydown events without entering the browser Tab order.
 */
class AccessibilityOverlay {
    constructor(options) {
        this.elements = new Map();
        /** Visually-hidden description spans keyed by node ID, referenced by aria-describedby. */
        this.descElements = new Map();
        this.lastSemanticVersion = -1;
        this.lastGeometryVersion = -1;
        /** Text elements whose fit-scale needs recomputing, batched per update (see flushTextGeometry). */
        this.pendingTextGeometry = [];
        /** Last measured box-size|text key per text element, to skip redundant re-measures. */
        this.textGeometryKeys = new WeakMap();
        /** Node data last passed to applyAttributes per element; see {@link setEditingHostNode}. */
        this.appliedNodes = new WeakMap();
        this.lastCanvasPositioning = {
            width: -1, height: -1, offsetTop: -1, offsetLeft: -1,
        };
        /**
         * Set when a ResizeObserver/window-resize signals the canvas geometry may have
         * changed, cleared once the transform is re-synced. Lets {@link needsUpdate}
         * report geometry changes without a per-frame `getBoundingClientRect()` reflow.
         * Starts true so the first update computes the transform.
         */
        this._geometryDirty = true;
        /** True while reconciling the DOM (reserved for future focus-sync guards). */
        this.isUpdating = false;
        /** Node whose element the editing host stands in for, or null. */
        this.editingHostNodeId = null;
        /** Semantic version last folded into the editing host's decoration. */
        this.editingHostSemanticVersion = -1;
        /**
         * Single child div of the overlay container that carries the artboard→CSS
         * transform. All semantic node elements are children of this div and express
         * their positions in raw artboard-space coordinates. The CSS transform on
         * this container maps artboard units to CSS pixels in one GPU pass — no
         * per-node matrix multiplication required.
         */
        this.transformContainer = null;
        this._artboardBounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
        this.repositionTimer = null;
        this.canvasResizeObserver = null;
        this.parentResizeObserver = null;
        /**
         * Detects canvas *position* drift. See {@link observePosition}.
         */
        this.positionObserver = null;
        this._onWindowResize = () => this.scheduleReposition();
        this.instanceId = options.instanceId;
        this.fireAction = options.fireAction;
        this.requestFocus = options.requestFocus;
        this.clearFocus = options.clearFocus;
        this.canvas = options.canvas;
        this.semanticsOptions = options.semanticsOptions;
        this.allowFocusInterrupt = options.allowFocusInterrupt ?? false;
        this.isEditingHostFocused = options.isEditingHostFocused ?? (() => false);
        this.container = this.createContainer(options.canvas);
        this.attachPositionObservers();
        warnIfWrapperUnpositioned(options.canvas);
    }
    /**
     * Hide the stood-in node's element (no duplicate textbox for AT); re-derive the previous
     * one's aria-hidden.
     */
    setEditingHostNode(nodeId) {
        if (this.editingHostNodeId === nodeId)
            return;
        const previous = this.editingHostNodeId;
        this.editingHostNodeId = nodeId;
        if (previous !== null) {
            const previousEl = this.elements.get(previous);
            // Re-derive rather than un-hide: the node may have become Hidden mid-session.
            if (previousEl) {
                const previousNode = this.appliedNodes.get(previousEl);
                if (previousNode && this.isAriaHidden(previousNode)) {
                    setAttr(previousEl, "aria-hidden", "true");
                }
                else {
                    removeAttr(previousEl, "aria-hidden");
                }
            }
        }
        if (nodeId !== null) {
            const el = this.elements.get(nodeId);
            if (el)
                setAttr(el, "aria-hidden", "true");
        }
    }
    /**
     * Describe the focused text field on the host and hide its element; no-op unless
     * semantics changed.
     * @param force - apply even if semantics are unchanged (session start).
     */
    syncEditingHost(tree, host, force) {
        if (!force && tree.semanticVersion === this.editingHostSemanticVersion)
            return;
        this.editingHostSemanticVersion = tree.semanticVersion;
        const node = tree.focusedNode();
        if (node === undefined || node.role !== _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.textField) {
            // Nothing to describe; drop the stale description rather than misname the host.
            if (this.editingHostNodeId !== null) {
                host.resetDecoration();
                this.setEditingHostNode(null);
            }
            return;
        }
        // Every key is passed on every call, nulls included, so nothing survives from
        // the previously described field.
        host.setSecure((0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(node.stateFlags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.Obscured));
        host.decorate({
            "aria-label": node.label || null,
            "aria-readonly": (0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(node.stateFlags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.ReadOnly) ? "true" : null,
            "aria-multiline": (0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(node.stateFlags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.Multiline) ? "true" : null,
            // Trait-gated to match applyAttributes.
            "aria-required": (0,_types__WEBPACK_IMPORTED_MODULE_2__.hasTrait)(node.traitFlags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticTrait.Requirable) &&
                (0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(node.stateFlags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.Required)
                ? "true"
                : null,
            // The hint span applyAttributes maintains (update() runs earlier in the frame).
            "aria-describedby": (node.hint && this.descElements.get(node.id)?.id) || null,
        });
        this.setEditingHostNode(node.id);
    }
    /** True while the editing host stands in for a node's element. */
    hasEditingHost() {
        return this.editingHostNodeId !== null;
    }
    /**
     * Undo the stand-in; if the host still has DOM focus, move it to the focused node's
     * element so AT announces it.
     */
    releaseEditingHost(tree, host) {
        host?.resetDecoration();
        this.setEditingHostNode(null);
        this.editingHostSemanticVersion = -1;
        if (!host?.hasDomFocus())
            return;
        const focusedNodeId = tree?.focusedNode()?.id;
        if (focusedNodeId !== undefined)
            this.focusNodeElement(focusedNodeId);
    }
    /** Move DOM focus onto a node's element. No-op for a node with no element. */
    focusNodeElement(nodeId) {
        const el = this.elements.get(nodeId);
        if (!el)
            return;
        this.focusElementInPlace(el);
    }
    // The overlay is positioned outside the canvas's scroll chain, so a plain focus()
    // would scroll the root instead; scroll the canvas into view through its real ancestors.
    focusElementInPlace(el) {
        this.syncContainerBeforeFocus();
        el.focus({ preventScroll: true });
        this.canvas.scrollIntoView?.({
            block: "nearest",
            inline: "nearest",
            behavior: "instant",
        });
        // The scroll moved the canvas; re-align now rather than after the observer throttle.
        this.syncContainerGeometry();
        this.observePosition();
    }
    getSemanticOverlayContainer() {
        return this.container;
    }
    // ---- Container lifecycle ----
    // Keep the a11y tree overlay matched to the canvas's position and size:
    // 1. The canvas resized           — ResizeObserver
    // 2. The canvas's parent resized   — ResizeObserver
    // 3. The window resized            — resize event
    // 4. The canvas moved/drifted      — IntersectionObserver (see observePosition)
    attachPositionObservers() {
        this.canvasResizeObserver = new ResizeObserver(() => this.scheduleReposition());
        this.canvasResizeObserver.observe(this.canvas);
        const parent = this.canvas.parentElement;
        if (parent) {
            this.parentResizeObserver = new ResizeObserver(() => this.scheduleReposition());
            this.parentResizeObserver.observe(parent);
        }
        window.addEventListener("resize", this._onWindowResize);
        this.observePosition();
    }
    /**
     * Arms an IntersectionObserver whose root box is bounded to the canvas, so it
     * fires when the canvas moves relative to the viewport — position drift that
     * no ResizeObserver reports. Lets us re-sync the overlay container on a move
     * instead of recalculating the canvas bounding box every frame.
     */
    observePosition() {
        if (typeof IntersectionObserver === "undefined")
            return;
        this.positionObserver?.disconnect();
        this.positionObserver = null;
        const rect = this.canvas.getBoundingClientRect();
        // Can't frame a zero-area element; it will re-arm on the next reposition.
        if (!rect.width || !rect.height)
            return;
        // Shrink the viewport root box down to exactly the canvas: a negative inset
        // from each viewport edge to the matching canvas edge, in CSS shorthand
        // order (top, right, bottom, left). Rounded so sub-pixel jitter doesn't trip
        // the 1.0 threshold.
        const insetToPx = (v) => `${-Math.round(v)}px`;
        const rootMargin = [
            rect.top, // top:    viewport top → canvas top
            window.innerWidth - rect.right, // right:  viewport right → canvas right
            window.innerHeight - rect.bottom, // bottom: viewport bottom → canvas bottom
            rect.left, // left:   viewport left → canvas left
        ]
            .map(insetToPx)
            .join(" ");
        // The observer emits an initial notification for the current (contained)
        // state; ignore that and only react to a subsequent move.
        let armed = false;
        this.positionObserver = new IntersectionObserver(() => {
            if (!armed) {
                armed = true;
                return;
            }
            this.scheduleReposition();
        }, { threshold: 1.0, rootMargin });
        this.positionObserver.observe(this.canvas);
    }
    scheduleReposition() {
        // A resize/move may have changed canvas size/scale/position; force a
        // transform recompute on the next frame's update.
        this._geometryDirty = true;
        if (this.repositionTimer !== null)
            return;
        this.repositionTimer = setTimeout(() => {
            this.repositionTimer = null;
            this.syncContainerGeometry();
            // Re-arm the position observer at the canvas's new location.
            this.observePosition();
        }, 500); // Throttle to avoid rapid style recalculations
    }
    /** Returns true when the container's size changed (node transforms need recomputing). */
    syncContainerGeometry() {
        const rect = this.canvas.getBoundingClientRect();
        const { top, left } = (0,_utils_canvasOffset__WEBPACK_IMPORTED_MODULE_1__.canvasOffset)(this.canvas);
        const sizeChanged = rect.width !== this.lastCanvasPositioning.width ||
            rect.height !== this.lastCanvasPositioning.height;
        if (!sizeChanged &&
            top === this.lastCanvasPositioning.offsetTop &&
            left === this.lastCanvasPositioning.offsetLeft)
            return false;
        this.container.style.top = top + "px";
        this.container.style.left = left + "px";
        this.container.style.width = rect.width + "px";
        this.container.style.height = rect.height + "px";
        this.container.tabIndex = -1;
        this.lastCanvasPositioning.width = rect.width;
        this.lastCanvasPositioning.height = rect.height;
        this.lastCanvasPositioning.offsetTop = top;
        this.lastCanvasPositioning.offsetLeft = left;
        return sizeChanged;
    }
    /**
     * Re-align the container right before focusing one of its elements. The position
     * observer re-syncs after scrolling on a throttle; focusing an element while the
     * container is stale would make the browser scroll the page to where it sits.
     */
    syncContainerBeforeFocus() {
        if (this.syncContainerGeometry())
            this._geometryDirty = true;
    }
    createContainer(canvas) {
        const container = document.createElement("div");
        container.id = `rive-a11y-${this.instanceId}`;
        container.setAttribute("role", "region");
        container.setAttribute("aria-label", this.semanticsOptions?.riveCanvasLabel ?? "Rive animation");
        // Size to the canvas's CSS layout box, not the parent container.
        const rect = canvas.getBoundingClientRect();
        const { top, left } = (0,_utils_canvasOffset__WEBPACK_IMPORTED_MODULE_1__.canvasOffset)(this.canvas);
        container.style.cssText = [
            "position:absolute",
            `top:${top}px`,
            `left:${left}px`,
            "line-height:normal",
            "font-size:16px",
            `width:${rect.width}px`,
            `height:${rect.height}px`,
            "overflow:hidden",
            "pointer-events:none",
            // Visually hidden but still in the accessibility tree.
            // `display:none` and `visibility:hidden` would hide from AT.
            "opacity:0",
        ].join(";");
        canvas.insertAdjacentElement("afterend", container);
        return container;
    }
    /**
     * Returns what changed since the last update, or null if nothing changed.
     *
     * Callers use this to avoid recomputing the (relatively expensive)
     * artboard→canvas transform on frames where only node bounds changed in the
     * tree: the transform only needs recomputing when `layoutChanged` is true.
     */
    needsUpdate(tree) {
        const semanticChanged = tree.semanticVersion !== this.lastSemanticVersion;
        const nodeGeometryChanged = tree.geometryVersion !== this.lastGeometryVersion;
        const layoutChanged = this._geometryDirty || !this.transformContainer;
        if (!semanticChanged && !nodeGeometryChanged && !layoutChanged)
            return null;
        return { semanticChanged, nodeGeometryChanged, layoutChanged };
    }
    /**
     * Update the overlay DOM to reflect the current state of the semantic tree.
     * Call once per frame after `applyDiff` when {@link needsUpdate} reports a
     * change, when layout/transform inputs are dirty, or when a fresh
     * `forwardMat` is supplied (even if the tree versions are unchanged).
     *
     * @param tree           The in-memory semantic tree model
     * @param forwardMat     Artboard→canvas-pixel transform from `computeAlignment`,
     *                       or null to reuse the existing CSS transform on the
     *                       transform container
     * @param dpr            Device pixel ratio used for the canvas backing store
     * @param artboardBounds The artboard's own bounding rectangle
     */
    update(tree, forwardMat, dpr, artboardBounds, change) {
        let overlayChange = change ?? this.needsUpdate(tree);
        if (!overlayChange && forwardMat) {
            overlayChange = {
                semanticChanged: false,
                nodeGeometryChanged: false,
                layoutChanged: true,
            };
        }
        if (!overlayChange)
            return;
        this.performUpdate(tree, forwardMat, dpr, artboardBounds, overlayChange);
    }
    performUpdate(tree, forwardMat, dpr, artboardBounds, change) {
        const { semanticChanged, nodeGeometryChanged } = change;
        // Per-node change sets only describe the most recent applyDiff. If more
        // than one semantic version elapsed since our last update (first build,
        // or a diff we never consumed), fall back to re-applying attributes on
        // every node rather than trusting an incomplete set.
        const reapplyAllAttributes = tree.semanticVersion - this.lastSemanticVersion > 1;
        this.lastSemanticVersion = tree.semanticVersion;
        this.lastGeometryVersion = tree.geometryVersion;
        this.isUpdating = true;
        this._artboardBounds = artboardBounds;
        // Container box + artboard transform only run when a fresh forwardMat was
        // supplied (layout/transform dirty). Node-only bounds updates reuse the
        // existing CSS transform and go through updateGeometryForChangedNodes.
        // Skipping syncContainerGeometry here on semantic-only frames avoids a
        // getBoundingClientRect() reflow on every animation frame. The throttled
        // scheduleReposition() path still keeps the container aligned when the page
        // layout shifts.
        if (forwardMat) {
            this.syncContainerGeometry();
            this.syncTransformContainer(forwardMat, dpr, artboardBounds);
            // Transform is now in sync with the latest layout.
            this._geometryDirty = false;
        }
        if (semanticChanged) {
            const rootEl = this.transformContainer ?? this.container;
            const activeIds = new Set();
            this.rebuildChildren(rootEl, tree.roots, tree, 0, // parentLeft in artboard space (transform container origin)
            0, // parentTop  in artboard space
            activeIds, reapplyAllAttributes);
            const staleIds = [];
            this.elements.forEach((_el, id) => {
                if (!activeIds.has(id))
                    staleIds.push(id);
            });
            for (const id of staleIds) {
                const el = this.elements.get(id);
                if (el && el.parentNode)
                    el.parentNode.removeChild(el);
                this.elements.delete(id);
                const desc = this.descElements.get(id);
                if (desc && desc.parentNode)
                    desc.parentNode.removeChild(desc);
                this.descElements.delete(id);
            }
        }
        else if (nodeGeometryChanged) {
            this.updateGeometryForChangedNodes(tree);
        }
        // Text scaling needs layout reads; batch them into one pass after all
        // position/attribute writes so each frame forces at most one reflow.
        this.flushTextGeometry();
        this.isUpdating = false;
    }
    /** Remove the overlay from the DOM entirely. */
    destroy() {
        if (this.repositionTimer !== null) {
            clearTimeout(this.repositionTimer);
            this.repositionTimer = null;
        }
        window.removeEventListener("resize", this._onWindowResize);
        this.canvasResizeObserver?.disconnect();
        this.parentResizeObserver?.disconnect();
        this.positionObserver?.disconnect();
        if (this.container.parentNode) {
            this.container.parentNode.removeChild(this.container);
        }
        this.elements.clear();
        this.descElements.clear();
        this.pendingTextGeometry.length = 0;
    }
    // ---- Tree → DOM reconciliation ----
    /**
     * Reconcile a parent DOM element's children with an ordered list of
     * semantic node IDs. Creates, updates, and reorders elements as needed.
     *
     * Node positions are expressed in artboard-space coordinates. The CSS
     * transform on the transform container maps artboard units to CSS pixels,
     * so no per-node matrix multiplication is required here.
     *
     * @param parentArtboardLeft  Absolute artboard minX of the parent node (0 for roots)
     * @param parentArtboardTop   Absolute artboard minY of the parent node (0 for roots)
     */
    rebuildChildren(parentEl, childIds, tree, parentArtboardLeft, parentArtboardTop, activeIds, applyAllAttributes) {
        for (let i = 0; i < childIds.length; i++) {
            const nodeId = childIds[i];
            const nodeData = tree.nodeById(nodeId);
            if (!nodeData)
                continue;
            activeIds.add(nodeId);
            let el = this.elements.get(nodeId);
            const isNew = !el;
            if (!el) {
                el = this.createElement(nodeData);
                this.elements.set(nodeId, el);
            }
            // Attributes are only applied to new elements and nodes whose semantic
            // fields changed in the latest diff. Skipping redundant setAttribute
            // calls eliminates WebKit AX notifications that knock VoiceOver off its
            // current element.
            if (isNew || applyAllAttributes || tree.semanticChangedIds.has(nodeId)) {
                this.applyAttributes(el, nodeData);
            }
            this.applyPosition(el, nodeData, parentArtboardLeft, parentArtboardTop);
            // Only touch the DOM tree if the element isn't already in the correct
            // position. Moving a focused element can blur it and knock AT off the
            // current node.
            const currentChild = parentEl.children[i];
            if (currentChild !== el) {
                if (currentChild) {
                    parentEl.insertBefore(el, currentChild);
                }
                else {
                    parentEl.appendChild(el);
                }
            }
            // Reflect the runtime Focused state into DOM focus. Runs after insertion
            // so the element is attached, and skips elements that already hold focus.
            // The cheap trait/state flag checks gate the (per-node) DOM queries below,
            // so the activeElement/closest/contains walks only run for a node that is
            // actually focusable + focused — not for every node on every frame.
            if ((0,_types__WEBPACK_IMPORTED_MODULE_2__.hasTrait)(nodeData.traitFlags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticTrait.Focusable) &&
                (0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(nodeData.stateFlags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.Focused)) {
                const active = document.activeElement;
                // While focus is inside one of our modal dialogs, don't pull it back
                // out to a background node.
                const focusedModal = active?.closest('[aria-modal="true"]');
                const trappedByModal = !!focusedModal &&
                    this.container.contains(focusedModal) &&
                    !focusedModal.contains(el);
                // Not while the proxy has focus (would steal the caret, drop the keyboard) nor onto
                // its aria-hidden stand-in.
                if (nodeId !== this.editingHostNodeId &&
                    active !== el &&
                    !trappedByModal &&
                    !this.isEditingHostFocused() &&
                    this.canMoveFocus()) {
                    // No scrollIntoView: this runs on semantic diffs and must not drag the page.
                    this.syncContainerBeforeFocus();
                    el.focus({ preventScroll: true });
                }
            }
            // Recurse into children with this node's absolute artboard position.
            if (nodeData.children.length > 0) {
                this.rebuildChildren(el, nodeData.children, tree, nodeData.minX, nodeData.minY, activeIds, applyAllAttributes);
            }
            // Focus a modal/alert dialog when it first appears (after children are
            // built so the focus target can be resolved from the subtree).
            if (isNew)
                this.autoFocusDialogOnAppear(el, nodeData, tree);
        }
    }
    /**
     * Reposition only the subtrees whose bounds changed in the latest diff.
     * Descendants are included because node CSS positions are parent-relative.
     */
    updateGeometryForChangedNodes(tree) {
        for (const nodeId of Array.from(tree.geometryChangedIds)) {
            const nodeData = tree.nodeById(nodeId);
            if (!nodeData)
                continue;
            let parentLeft = 0;
            let parentTop = 0;
            let parentEl = this.transformContainer ?? this.container;
            if (nodeData.parentId >= 0) {
                const parent = tree.nodeById(nodeData.parentId);
                if (parent) {
                    parentLeft = parent.minX;
                    parentTop = parent.minY;
                    parentEl = this.elements.get(nodeData.parentId) ?? parentEl;
                }
            }
            this.updateNodeGeometrySubtree(tree, nodeId, parentLeft, parentTop, parentEl);
        }
    }
    updateNodeGeometrySubtree(tree, nodeId, parentArtboardLeft, parentArtboardTop, _parentEl) {
        const nodeData = tree.nodeById(nodeId);
        if (!nodeData)
            return;
        const el = this.elements.get(nodeId);
        if (!el)
            return;
        this.applyPosition(el, nodeData, parentArtboardLeft, parentArtboardTop);
        for (const childId of nodeData.children) {
            this.updateNodeGeometrySubtree(tree, childId, nodeData.minX, nodeData.minY, el);
        }
    }
    /**
     * Whether the overlay may move focus now. Following focus already inside this
     * instance is always allowed; pulling it in from the host page is gated behind
     * allowFocusInterrupt (from the Rive class).
     */
    canMoveFocus() {
        const active = document.activeElement;
        const focusAlreadyInScope = active === this.canvas || this.container.contains(active);
        return focusAlreadyInScope || this.allowFocusInterrupt;
    }
    /**
     * Move focus into a newly appeared modal/alert dialog so screen readers
     * announce and read its content (web ATs don't auto-enter a freshly mounted
     * dialog). Skips when focus can't move (see canMoveFocus) or a descendant
     * already holds it. The dialog's aria-modal keeps focus trapped inside.
     */
    autoFocusDialogOnAppear(el, node, tree) {
        if (!isModalDialogRole(node.role, node.stateFlags))
            return;
        if (!this.canMoveFocus())
            return;
        // A descendant already holds focus — don't override it.
        const active = document.activeElement;
        if (active && active !== el && el.contains(active))
            return;
        const target = this.routeDefaultFocusTarget(node, tree) ?? el;
        if (!target.hasAttribute("tabindex"))
            target.setAttribute("tabindex", "-1");
        if (document.activeElement !== target)
            target.focus({ preventScroll: true });
    }
    /**
     * Resolve the element assistive technologies (AT) should focus on appearance. Walks the subtree
     * depth-first and returns the first focusable node's host element, else the
     * inner <span> of the first labeled leaf. Container and unlabeled nodes are
     * descended into but never focused. Returns null if nothing qualifies.
     */
    routeDefaultFocusTarget(node, tree) {
        for (const childId of node.children) {
            const child = tree.nodeById(childId);
            if (!child)
                continue;
            const childEl = this.elements.get(childId);
            // Focusable node → its host element (even if it has children).
            if (childEl && isFocusableNode(child))
                return childEl;
            // Container or unlabeled node → descend without focusing it.
            if (child.children.length > 0 || !child.label) {
                const nested = this.routeDefaultFocusTarget(child, tree);
                if (nested)
                    return nested;
                continue;
            }
            // Labeled leaf → its inner label span.
            if (childEl) {
                return childEl.querySelector(":scope > span") ?? childEl;
            }
        }
        return null;
    }
    // ---- Element creation ----
    /** Shared `id` prefix for all semantic node elements of this instance. */
    get nodeIdPrefix() {
        return `rive-${this.instanceId}-sem-`;
    }
    /** Recover the semantic node ID from an overlay element, or null. */
    nodeIdFromElement(el) {
        if (!el.id.startsWith(this.nodeIdPrefix))
            return null;
        const raw = el.id.slice(this.nodeIdPrefix.length);
        // Guard the empty string explicitly: Number("") is 0, not NaN.
        if (!raw)
            return null;
        const id = Number(raw);
        return Number.isNaN(id) ? null : id;
    }
    createElement(node) {
        const tag = tagForRole(node.role);
        const el = document.createElement(tag);
        el.id = `${this.nodeIdPrefix}${node.id}`;
        el.style.cssText = BASE_NODE_STYLE;
        if (node.role === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.text) {
            // The positioned outer div is the AX element
            // VoiceOver uses for its highlight box; an inner <span> carries the text
            // without position:absolute (which would strip the span from VoiceOver's
            // bounds calculation).
            const textSpan = document.createElement("span");
            textSpan.style.cssText = SPAN_EXP;
            el.appendChild(textSpan);
        }
        this.attachActionHandlers(el, node);
        return el;
    }
    // ---- Action handlers ----
    /**
     * Wire arrow-key roving focus for a group member (tab, radio). Arrow keys
     * move focus to the next/previous member (wrapping), optionally Home/End jump
     * to first/last, and the newly focused member receives a tap action.
     */
    attachRovingNav(el, opts) {
        el.addEventListener("keydown", (e) => {
            let target = null;
            if (e.key === "ArrowRight" || e.key === "ArrowDown")
                target = "next";
            else if (e.key === "ArrowLeft" || e.key === "ArrowUp")
                target = "prev";
            else if (opts.includeHomeEnd && e.key === "Home")
                target = "first";
            else if (opts.includeHomeEnd && e.key === "End")
                target = "last";
            if (!target)
                return;
            (0,_claimedKeyEvents__WEBPACK_IMPORTED_MODULE_0__.claimKeyEvent)(e);
            const members = opts.members();
            const idx = members.indexOf(el);
            if (idx < 0)
                return;
            const n = members.length;
            const next = target === "next" ? members[(idx + 1) % n]
                : target === "prev" ? members[(idx - 1 + n) % n]
                    : target === "first" ? members[0]
                        : members[n - 1];
            if (next && next !== el) {
                this.focusElementInPlace(next);
                const nextId = this.nodeIdFromElement(next);
                if (nextId !== null)
                    this.fireAction(nextId, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticActionType.tap);
            }
        });
    }
    attachActionHandlers(el, node) {
        const role = node.role;
        const nodeId = node.id;
        if (isClickableRole(role)) {
            el.addEventListener("click", () => {
                this.fireAction(nodeId, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticActionType.tap);
            });
            // Links activate on Enter only (Space scrolls the page per browser
            // convention). All other clickable roles accept both Enter and Space.
            const activationKeys = role === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.link ? ["Enter"] : ["Enter", " "];
            el.addEventListener("keydown", (e) => {
                if (activationKeys.includes(e.key)) {
                    (0,_claimedKeyEvents__WEBPACK_IMPORTED_MODULE_0__.claimKeyEvent)(e);
                    this.fireAction(nodeId, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticActionType.tap);
                }
            });
        }
        if (role === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.slider) {
            el.addEventListener("keydown", (e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowUp") {
                    (0,_claimedKeyEvents__WEBPACK_IMPORTED_MODULE_0__.claimKeyEvent)(e);
                    this.fireAction(nodeId, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticActionType.increase);
                }
                else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
                    (0,_claimedKeyEvents__WEBPACK_IMPORTED_MODULE_0__.claimKeyEvent)(e);
                    this.fireAction(nodeId, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticActionType.decrease);
                }
            });
        }
        if (role === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.tab) {
            this.attachRovingNav(el, {
                includeHomeEnd: true,
                members: () => {
                    const parent = el.parentElement;
                    if (!parent)
                        return [];
                    return Array.from(parent.children).filter((c) => c instanceof HTMLElement && c.getAttribute("role") === "tab");
                },
            });
        }
        if (role === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.radioButton) {
            this.attachRovingNav(el, {
                includeHomeEnd: false,
                members: () => {
                    const group = el.closest('[role="radiogroup"]') ?? el.parentElement;
                    if (!group)
                        return [];
                    return Array.from(group.querySelectorAll('[role="radio"]'));
                },
            });
        }
        // Focus handler for nodes with the Focusable trait. When AT focuses an
        // element, notify the C++ runtime so it can update internal focus state
        // (visual focus rings, etc.). Gated on Focusable trait
        if ((0,_types__WEBPACK_IMPORTED_MODULE_2__.hasTrait)(node.traitFlags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticTrait.Focusable)) {
            el.addEventListener("focus", () => {
                this.requestFocus(nodeId);
            });
        }
    }
    // ---- Attribute application ----
    isAriaHidden(node) {
        const role = node.role;
        const flags = node.stateFlags;
        // Hide from AT when explicitly hidden, or when an image has no accessible
        // name — a nameless role="img" is a WCAG 1.1.1 violation; treat it as
        // decorative instead.
        const isDecorativeImage = role === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.image && !node.label;
        // The <input> proxy is the accessible element for the node it stands in for.
        const isEditingHostStandIn = node.id === this.editingHostNodeId;
        return ((0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(flags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.Hidden) ||
            // Obscured text fields stay reachable (value withheld, like a native password input).
            ((0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(flags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.Obscured) && role !== _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.textField) ||
            isDecorativeImage ||
            isEditingHostStandIn);
    }
    applyAttributes(el, node) {
        this.appliedNodes.set(el, node);
        const role = node.role;
        const flags = node.stateFlags;
        const traits = node.traitFlags;
        // Role
        const ariaRole = ariaRoleForSemantic(role);
        if (ariaRole) {
            setAttr(el, "role", ariaRole);
        }
        else {
            removeAttr(el, "role");
        }
        // Links: a bare <a> with no href has no link semantics, so set the role
        // explicitly (ariaRoleForSemantic returns null for link → native <a>).
        if (role === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.link) {
            setAttr(el, "role", "link");
        }
        // Tabindex — keep the screen-reader overlay out of the browser's sequential
        // Tab order. Interactive/focusable nodes remain programmatically focusable
        // so AT/runtime focus sync can still target them when needed. List items are
        // included because Mobile Safari won't iterate them otherwise.
        if (isInteractiveRole(role) ||
            (0,_types__WEBPACK_IMPORTED_MODULE_2__.hasTrait)(traits, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticTrait.Focusable) ||
            role === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.listItem) {
            setAttr(el, "tabindex", "-1");
        }
        else {
            removeAttr(el, "tabindex");
        }
        // Label / value / hint
        if (node.label) {
            setAttr(el, "aria-label", node.label);
        }
        else {
            removeAttr(el, "aria-label");
        }
        if (role === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.slider) {
            if (node.value) {
                // aria-valuenow must be numeric; keep the display string (e.g. "75%")
                // in aria-valuetext only.
                const numericValue = parseFloat(node.value);
                if (Number.isFinite(numericValue)) {
                    setAttr(el, "aria-valuenow", String(numericValue));
                }
                else {
                    removeAttr(el, "aria-valuenow");
                }
                setAttr(el, "aria-valuetext", node.value);
            }
            else {
                removeAttr(el, "aria-valuenow");
                removeAttr(el, "aria-valuetext");
            }
            // TODO: aria-valuemin / aria-valuemax are required by ARIA.
            // Defaulting to horizontal; vertical sliders need orientation data from C++.
            setAttr(el, "aria-orientation", "horizontal");
            setBoolAttr(el, "aria-readonly", (0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(flags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.ReadOnly));
        }
        else {
            removeAttr(el, "aria-valuenow");
            removeAttr(el, "aria-valuetext");
            removeAttr(el, "aria-orientation");
            removeAttr(el, "aria-readonly");
        }
        if (node.hint) {
            const descId = `rive-${this.instanceId}-desc-${node.id}`;
            let descEl = this.descElements.get(node.id);
            if (!descEl) {
                descEl = document.createElement("span");
                descEl.id = descId;
                descEl.style.cssText = DESC_SPAN_STYLE;
                this.container.appendChild(descEl);
                this.descElements.set(node.id, descEl);
            }
            if (descEl.textContent !== node.hint)
                descEl.textContent = node.hint;
            setAttr(el, "aria-describedby", descId);
        }
        else {
            removeAttr(el, "aria-describedby");
            const staleDesc = this.descElements.get(node.id);
            if (staleDesc) {
                if (staleDesc.parentNode)
                    staleDesc.parentNode.removeChild(staleDesc);
                this.descElements.delete(node.id);
            }
        }
        // Text nodes: use textContent rather than aria-label so screen readers
        // announce the text in virtual/browse mode (aria-label on a bare <span>
        // with no widget role is ignored by some AT in document browse mode).
        if (role === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.text) {
            const textSpan = el.querySelector(":scope > span") ?? el;
            const text = node.label ?? "";
            if (textSpan.textContent !== text)
                textSpan.textContent = text;
            removeAttr(el, "aria-label");
            if (node.headingLevel > 0) {
                setAttr(el, "role", "heading");
                setAttr(el, "aria-level", String(node.headingLevel));
            }
            else {
                // The generic role branch above already cleared role="heading";
                // aria-level must go with it when a heading reverts to plain text.
                removeAttr(el, "aria-level");
            }
        }
        // ---- Trait-gated states ----
        // Only set the ARIA property when the trait is present. When the trait
        // is absent, remove the attribute so AT sees "not applicable" rather
        // than "false".
        if ((0,_types__WEBPACK_IMPORTED_MODULE_2__.hasTrait)(traits, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticTrait.Expandable) && ARIA_EXPANDED_ROLES.has(role)) {
            setBoolAttr(el, "aria-expanded", (0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(flags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.Expanded));
        }
        else {
            removeAttr(el, "aria-expanded");
        }
        // aria-selected is required on ALL tabs per ARIA spec regardless of trait;
        // for other roles it is trait-gated and guarded to ARIA_SELECTED_ROLES.
        if (role === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.tab) {
            setBoolAttr(el, "aria-selected", (0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(flags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.Selected));
        }
        else if ((0,_types__WEBPACK_IMPORTED_MODULE_2__.hasTrait)(traits, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticTrait.Selectable) && ARIA_SELECTED_ROLES.has(role)) {
            setBoolAttr(el, "aria-selected", (0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(flags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.Selected));
        }
        else {
            removeAttr(el, "aria-selected");
        }
        if ((0,_types__WEBPACK_IMPORTED_MODULE_2__.hasTrait)(traits, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticTrait.Checkable) && ARIA_CHECKED_ROLES.has(role)) {
            // Check state is a tri-state field, but not every checkable role
            // accepts all three values — see ARIA_MIXED_ROLES.
            const checkState = (0,_types__WEBPACK_IMPORTED_MODULE_2__.checkStateOf)(flags);
            if (checkState === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticCheckState.Mixed &&
                ARIA_MIXED_ROLES.has(role)) {
                setAttr(el, "aria-checked", "mixed");
            }
            else {
                setBoolAttr(el, "aria-checked", checkState === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticCheckState.Checked);
            }
        }
        else {
            removeAttr(el, "aria-checked");
        }
        if ((0,_types__WEBPACK_IMPORTED_MODULE_2__.hasTrait)(traits, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticTrait.Toggleable)) {
            if (ARIA_PRESSED_ROLES.has(role)) {
                setBoolAttr(el, "aria-pressed", (0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(flags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.Toggled));
            }
            else {
                removeAttr(el, "aria-pressed");
            }
            // switch uses aria-checked (not aria-pressed) for its on/off state.
            if (role === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.switchControl) {
                setBoolAttr(el, "aria-checked", (0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(flags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.Toggled));
            }
        }
        else {
            removeAttr(el, "aria-pressed");
        }
        if ((0,_types__WEBPACK_IMPORTED_MODULE_2__.hasTrait)(traits, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticTrait.Requirable) && ARIA_REQUIRED_ROLES.has(role)) {
            setBoolAttr(el, "aria-required", (0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(flags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.Required));
        }
        else {
            removeAttr(el, "aria-required");
        }
        if ((0,_types__WEBPACK_IMPORTED_MODULE_2__.hasTrait)(traits, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticTrait.Enablable)) {
            setBoolAttr(el, "aria-disabled", (0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(flags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.Disabled));
        }
        else {
            removeAttr(el, "aria-disabled");
        }
        // ---- Non-trait states ----
        if (this.isAriaHidden(node)) {
            setAttr(el, "aria-hidden", "true");
        }
        else {
            removeAttr(el, "aria-hidden");
        }
        if ((0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(flags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.LiveRegion)) {
            setAttr(el, "aria-live", "polite");
        }
        else {
            removeAttr(el, "aria-live");
        }
        // textField-specific
        // TODO: Details here may change once we implement text inputs
        if (role === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.textField) {
            setBoolAttr(el, "aria-readonly", (0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(flags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.ReadOnly));
            setBoolAttr(el, "aria-multiline", (0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(flags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.Multiline));
            // Surface the current field value as DOM text so screen readers can
            // announce it. Only safe when the node has no semantic children —
            // setting textContent would remove any child elements from the DOM.
            if (node.children.length === 0) {
                const value = (0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(flags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.Obscured) ? "" : (node.value ?? "");
                if (el.textContent !== value)
                    el.textContent = value;
            }
            else {
                // A value rendered earlier (before the node had children) must not linger,
                // least of all once the field turns Obscured.
                for (const child of Array.from(el.childNodes)) {
                    if (child.nodeType === Node.TEXT_NODE)
                        child.remove();
                }
            }
        }
        else {
            removeAttr(el, "aria-multiline");
        }
        // alertDialog is always modal per WAI-ARIA; a plain dialog only when the Modal state flag is set.
        if (isModalDialogRole(role, flags)) {
            setAttr(el, "aria-modal", "true");
        }
        else {
            removeAttr(el, "aria-modal");
        }
    }
    // ---- Positioning ----
    /**
     * Positions an element in artboard-space coordinates relative to its parent.
     *
     * Node bounds stay in raw artboard units — the CSS `transform: matrix(...)`
     * on the transform container maps artboard units to CSS pixels in one GPU
     * pass. No per-node forwardMat multiplication or DPR division needed here.
     *
     * Round to whole artboard units before comparing to avoid triggering AX
     * layout notifications from sub-unit floating-point animation jitter.
     */
    applyPosition(el, node, parentArtboardLeft, parentArtboardTop) {
        // Clamp each node's rect to the artboard viewport before computing CSS.
        // Without this, nodes whose artboard bounds exceed the artboard (e.g. a
        // scroll list container whose height is the full content, not the viewport)
        // produce CSS heights that overflow the transform container. WebKit then
        // unions all descendant AX rects and extends the container's AX origin
        // above the canvas regardless of overflow:hidden on ancestors.
        const ab = this._artboardBounds;
        const clampedMinX = Math.max(node.minX, ab.minX);
        const clampedMinY = Math.max(node.minY, ab.minY);
        const clampedMaxX = Math.min(node.maxX, ab.maxX);
        const clampedMaxY = Math.min(node.maxY, ab.maxY);
        const elLeft = clampedMinX - parentArtboardLeft;
        const elTop = clampedMinY - parentArtboardTop;
        const elWidth = Math.max(0, clampedMaxX - clampedMinX);
        const elHeight = Math.max(0, clampedMaxY - clampedMinY);
        const tx = Math.round(elLeft);
        const ty = Math.round(elTop);
        const pxWidth = Math.round(elWidth) + "px";
        const pxHeight = Math.round(elHeight) + "px";
        // Use left/top layout properties for positioning. VoiceOver reliably
        // handles layout position + a single ancestor CSS transform (the transform
        // container). Chaining CSS transforms across multiple stacking contexts
        // (transform container → node identity → item translate) caused VoiceOver
        // to compute the correct SIZE but wrong POSITION. Artboard clamping above
        // guarantees tx/ty are always ≥ 0, so the negative-top overflow problem
        // that originally prompted the switch to CSS transforms no longer applies.
        const pxLeft = tx + "px";
        const pxTop = ty + "px";
        if (el.style.left !== pxLeft)
            el.style.left = pxLeft;
        if (el.style.top !== pxTop)
            el.style.top = pxTop;
        if (el.style.width !== pxWidth)
            el.style.width = pxWidth;
        if (el.style.height !== pxHeight)
            el.style.height = pxHeight;
        // Clear any CSS transform from a previous render pass.
        if (el.style.transform)
            el.style.transform = "";
        if (node.role === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.text) {
            this.pendingTextGeometry.push(el);
        }
    }
    /**
     * Scale each queued text span to fit its layout box, batched so a frame
     * pays at most one synchronous layout: all measurement-reset writes first,
     * then all rect reads, then all transform writes. Interleaving
     * write→read→write per node would force a reflow per text node instead.
     *
     * Nodes whose box size and text are unchanged since the last pass are
     * skipped entirely (their existing transform is still correct — the scale
     * is a ratio of two rects, so ancestor transform changes cancel out).
     */
    flushTextGeometry() {
        if (this.pendingTextGeometry.length === 0)
            return;
        // Phase 1 — writes: reset spans to their natural size for measurement.
        // The previous pass's scale must be cleared, or the rect reads below
        // would measure the scaled span and compound the correction.
        const toMeasure = [];
        for (const host of this.pendingTextGeometry) {
            const span = host.querySelector(":scope > span") ?? host;
            const key = `${host.style.width}|${host.style.height}|${span.textContent}`;
            if (this.textGeometryKeys.get(host) === key)
                continue;
            span.style.width = "auto";
            span.style.height = "auto";
            span.style.transformOrigin = "0 0";
            span.style.transform = "";
            toMeasure.push({ host, span, key });
        }
        this.pendingTextGeometry.length = 0;
        // Phase 2 — reads: one layout pass covers every rect measurement.
        const transforms = toMeasure.map(({ host, span }) => {
            const parentRect = host.getBoundingClientRect();
            const natural = span.getBoundingClientRect();
            if (natural.width > 0 && natural.height > 0) {
                const scaleX = parentRect.width / natural.width;
                const scaleY = parentRect.height / natural.height;
                return `scale(${scaleX}, ${scaleY})`;
            }
            return "none";
        });
        // Phase 3 — writes: apply all transforms.
        for (let i = 0; i < toMeasure.length; i++) {
            const { host, span, key } = toMeasure[i];
            span.style.transform = transforms[i];
            this.textGeometryKeys.set(host, key);
        }
    }
    // ---- Transform container ----
    /**
     * Creates (on first call) and updates the artboard-space transform container.
     *
     * The container is sized to the artboard dimensions and carries a CSS
     * `transform: matrix(...)` that maps artboard coordinates to the canvas's CSS box
     * (forwardMat in backing-store pixels, scaled by CSS size / backing-store size). All semantic
     * node elements are children of this container and use raw artboard
     * coordinates as their CSS `left/top/width/height`, so the CSS compositor
     * applies the artboard→screen mapping in one pass.
     */
    syncTransformContainer(forwardMat, dpr, artboardBounds) {
        if (!this.transformContainer) {
            const tc = document.createElement("div");
            tc.style.cssText = [
                "position:absolute",
                "top:0",
                "left:0",
                // overflow:visible — artboard viewport clamping is done per-node in
                // applyPosition
                "overflow:visible",
                "pointer-events:none",
                "transform-origin:0 0",
            ].join(";");
            this.container.appendChild(tc);
            this.transformContainer = tc;
        }
        const w = artboardBounds.maxX - artboardBounds.minX;
        const h = artboardBounds.maxY - artboardBounds.minY;
        this.transformContainer.style.width = Math.round(w) + "px";
        this.transformContainer.style.height = Math.round(h) + "px";
        // Backing-store pixels → CSS pixels. Measured rather than 1/dpr: a canvas can be
        // stretched by CSS, or have a stale backing store after a resize, and the drawn
        // content follows the CSS box either way. Equal to 1/dpr when they match.
        const cssWidth = this.lastCanvasPositioning.width;
        const cssHeight = this.lastCanvasPositioning.height;
        const fallback = 1 / (dpr || 1);
        const sx = this.canvas.width > 0 && cssWidth > 0 ? cssWidth / this.canvas.width : fallback;
        const sy = this.canvas.height > 0 && cssHeight > 0 ? cssHeight / this.canvas.height : fallback;
        const a = forwardMat.xx * sx;
        const b = forwardMat.xy * sy;
        const c = forwardMat.yx * sx;
        const d = forwardMat.yy * sy;
        const tx = forwardMat.tx * sx;
        const ty = forwardMat.ty * sy;
        this.transformContainer.style.transform =
            `matrix(${a},${b},${c},${d},${tx},${ty})`;
    }
}
// ---------------------------------------------------------------------------
// Static helpers (module-private)
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// ARIA attribute eligibility — role sets
//
// Each set lists the Rive roles for which a given ARIA attribute is valid per
// WAI-ARIA 1.2 ("Used in roles" + "Inherits into roles"). The trait-gated
// blocks in applyAttributes check these before setting an attribute so that
// C++ nodes with unexpected trait combinations never produce invalid markup.
//
// To add a new role: append it to the relevant set(s) here — no other changes
// needed in applyAttributes.
// ---------------------------------------------------------------------------
/** aria-expanded: button, link, checkbox, switch (inherits button), tab. */
const ARIA_EXPANDED_ROLES = new Set([
    _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.button,
    _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.link,
    _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.checkbox,
    _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.switchControl,
    _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.tab,
]);
/**
 * aria-selected: tab is the only role in our current set that natively
 * supports it. Tab is also handled by an explicit unconditional branch in
 * applyAttributes (ARIA requires it there regardless of Selectable trait), but
 * the set still lists it so the constraint is visible in one place.
 */
const ARIA_SELECTED_ROLES = new Set([
    _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.tab,
]);
/** aria-checked: checkbox, radio, switch. */
const ARIA_CHECKED_ROLES = new Set([
    _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.checkbox,
    _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.radioButton,
    _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.switchControl,
]);
/**
 * aria-checked="mixed": checkbox only. ARIA defines checkbox as three-valued
 * (true/false/mixed) but radio and switch as two-valued (true/false), so an
 * indeterminate check state degrades to false for those roles rather than
 * emitting a value they do not support.
 */
const ARIA_MIXED_ROLES = new Set([
    _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.checkbox,
]);
/**
 * aria-pressed: button only. switch is a button subclass in ARIA but uses
 * aria-checked (not aria-pressed) for its on/off state — it is intentionally
 * excluded here and handled separately in the Toggleable block.
 */
const ARIA_PRESSED_ROLES = new Set([
    _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.button,
]);
/** aria-required: checkbox, textbox, radiogroup. */
const ARIA_REQUIRED_ROLES = new Set([
    _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.checkbox,
    _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.textField,
    _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.radioGroup,
]);
// ---------------------------------------------------------------------------
/** Style for visually-hidden description spans used with aria-describedby. */
const DESC_SPAN_STYLE = [
    "position:absolute",
    "width:1px",
    "height:1px",
    "overflow:hidden",
    "pointer-events:none",
    "left:-9999px",
].join(";");
const BASE_NODE_STYLE = [
    "position:absolute",
    "pointer-events:none",
    "box-sizing:border-box",
    "overflow:visible",
    "margin:0",
    "padding:0",
    "transform-origin: 0px 0px 0px",
    "border:none",
    "background:transparent",
    "color:transparent",
    // "list-style:none",
].join(";");
const SPAN_EXP = [
    "display:inline-block",
    "white-space:nowrap",
    "pointer-events:none",
].join(";");
/**
 * Attribute writers that skip same-value mutations. Even a no-op setAttribute
 * fires a mutation record, and whether AX layers dedupe those is
 * browser-specific — skipping the write is the only browser-proof guard.
 */
function setAttr(el, attr, value) {
    if (el.getAttribute(attr) !== value)
        el.setAttribute(attr, value);
}
function removeAttr(el, attr) {
    if (el.hasAttribute(attr))
        el.removeAttribute(attr);
}
function setBoolAttr(el, attr, value) {
    setAttr(el, attr, value ? "true" : "false");
}
/** Roles that receive click/Enter/Space action handlers. */
function isClickableRole(role) {
    switch (role) {
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.button:
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.link:
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.checkbox:
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.switchControl:
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.tab:
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.radioButton:
            return true;
        default:
            return false;
    }
}
/** Roles that receive tabindex="-1" for programmatic/AT focus (not Tab order). */
function isInteractiveRole(role) {
    switch (role) {
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.button:
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.link:
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.checkbox:
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.switchControl:
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.slider:
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.tab:
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.radioButton:
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.textField:
            return true;
        default:
            return false;
    }
}
/**
 * A modal/alert dialog: alertDialog is always modal per WAI-ARIA, a plain
 * dialog only when the Modal state flag is set.
 */
function isModalDialogRole(role, flags) {
    return (role === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.alertDialog ||
        (role === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.dialog && (0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(flags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.Modal)));
}
/** Whether a node can receive focus: an interactive role or the Focusable trait. */
function isFocusableNode(node) {
    return (isInteractiveRole(node.role) ||
        (0,_types__WEBPACK_IMPORTED_MODULE_2__.hasTrait)(node.traitFlags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticTrait.Focusable));
}
/**
 * Choose an HTML tag for a given role. Prefer native semantic elements
 * where they exist — screen readers treat them more reliably than
 * generic elements with ARIA role overrides.
 */
function tagForRole(role) {
    switch (role) {
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.link:
            return "a";
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.text:
            // The outer div is the positioned AX element VoiceOver measures for its
            // highlight box. The text itself lives in a child <span> (see createElement).
            return "div";
        default:
            return "div";
    }
}
/**
 * Maps a Rive SemanticRole to an ARIA `role` attribute value.
 * Returns null for roles that don't need an explicit role attribute here
 * (e.g. text nodes use an outer div + inner span with textContent; heading
 * role is applied separately when headingLevel > 0).
 */
function ariaRoleForSemantic(role) {
    switch (role) {
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.none:
            // TODO: Role "none" removes the node from the accessibility tree. For now, setting to Group, but maybe we want to switch to "none"
            // or "presentation".
            return "group";
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.button:
            return "button";
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.link:
            return null; // native <a>
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.checkbox:
            return "checkbox";
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.switchControl:
            return "switch";
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.slider:
            return "slider";
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.textField:
            return "textbox";
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.image:
            return "img";
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.group:
            return "group";
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.list:
            return "list";
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.listItem:
            return "listitem";
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.tab:
            return "tab";
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.tabList:
            return "tablist";
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.dialog:
            return "dialog";
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.alertDialog:
            return "alertdialog";
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.radioGroup:
            return "radiogroup";
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.radioButton:
            return "radio";
        case _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.text:
            // Text nodes use <span>; heading role is applied separately
            // when headingLevel > 0.
            return null;
        default:
            return null;
    }
}


/***/ }),
/* 13 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   claimKeyEvent: () => (/* binding */ claimKeyEvent),
/* harmony export */   isKeyEventClaimed: () => (/* binding */ isKeyEventClaimed)
/* harmony export */ });
const claimed = new WeakSet();
/**
 * Marks a key event as handled by a semantic overlay widget (and prevents its
 * default), so the Rive keyboard handler leaves it alone. A plain
 * `defaultPrevented` check can't tell these apart from host-page handlers.
 */
function claimKeyEvent(event) {
    event.preventDefault();
    claimed.add(event);
}
function isKeyEventClaimed(event) {
    return claimed.has(event);
}


/***/ }),
/* 14 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   canvasOffset: () => (/* binding */ canvasOffset)
/* harmony export */ });
/**
 * Canvas offset within its offsetParent, minus the scroll of ancestors in between (they
 * move the canvas, not absolutely positioned siblings).
 */
function canvasOffset(canvas) {
    let top = canvas.offsetTop;
    let left = canvas.offsetLeft;
    const offsetParent = canvas.offsetParent;
    if (!offsetParent)
        return { top, left };
    for (let el = canvas.parentElement; el && el !== offsetParent; el = el.parentElement) {
        top -= el.scrollTop;
        left -= el.scrollLeft;
    }
    return { top, left };
}


/***/ }),
/* 15 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   AudioAssetWrapper: () => (/* reexport safe */ _finalizationRegistry__WEBPACK_IMPORTED_MODULE_4__.AudioAssetWrapper),
/* harmony export */   AudioWrapper: () => (/* reexport safe */ _finalizationRegistry__WEBPACK_IMPORTED_MODULE_4__.AudioWrapper),
/* harmony export */   BLANK_URL: () => (/* reexport safe */ _sanitizeUrl__WEBPACK_IMPORTED_MODULE_3__.BLANK_URL),
/* harmony export */   CustomFileAssetLoaderWrapper: () => (/* reexport safe */ _finalizationRegistry__WEBPACK_IMPORTED_MODULE_4__.CustomFileAssetLoaderWrapper),
/* harmony export */   FileAssetWrapper: () => (/* reexport safe */ _finalizationRegistry__WEBPACK_IMPORTED_MODULE_4__.FileAssetWrapper),
/* harmony export */   FileFinalizer: () => (/* reexport safe */ _finalizationRegistry__WEBPACK_IMPORTED_MODULE_4__.FileFinalizer),
/* harmony export */   FocusSessionState: () => (/* reexport safe */ _registerKeyboardInteractions__WEBPACK_IMPORTED_MODULE_1__.FocusSessionState),
/* harmony export */   FontAssetWrapper: () => (/* reexport safe */ _finalizationRegistry__WEBPACK_IMPORTED_MODULE_4__.FontAssetWrapper),
/* harmony export */   FontWrapper: () => (/* reexport safe */ _finalizationRegistry__WEBPACK_IMPORTED_MODULE_4__.FontWrapper),
/* harmony export */   GamepadInteractions: () => (/* reexport safe */ _gamepadInteractions__WEBPACK_IMPORTED_MODULE_2__.GamepadInteractions),
/* harmony export */   ImageAssetWrapper: () => (/* reexport safe */ _finalizationRegistry__WEBPACK_IMPORTED_MODULE_4__.ImageAssetWrapper),
/* harmony export */   ImageWrapper: () => (/* reexport safe */ _finalizationRegistry__WEBPACK_IMPORTED_MODULE_4__.ImageWrapper),
/* harmony export */   KeyboardInteractions: () => (/* reexport safe */ _registerKeyboardInteractions__WEBPACK_IMPORTED_MODULE_1__.KeyboardInteractions),
/* harmony export */   RiveFont: () => (/* reexport safe */ _riveFont__WEBPACK_IMPORTED_MODULE_5__.RiveFont),
/* harmony export */   createFinalization: () => (/* reexport safe */ _finalizationRegistry__WEBPACK_IMPORTED_MODULE_4__.createFinalization),
/* harmony export */   finalizationRegistry: () => (/* reexport safe */ _finalizationRegistry__WEBPACK_IMPORTED_MODULE_4__.finalizationRegistry),
/* harmony export */   registerTouchInteractions: () => (/* reexport safe */ _registerTouchInteractions__WEBPACK_IMPORTED_MODULE_0__.registerTouchInteractions),
/* harmony export */   sanitizeUrl: () => (/* reexport safe */ _sanitizeUrl__WEBPACK_IMPORTED_MODULE_3__.sanitizeUrl)
/* harmony export */ });
/* harmony import */ var _registerTouchInteractions__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(16);
/* harmony import */ var _registerKeyboardInteractions__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(18);
/* harmony import */ var _gamepadInteractions__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(21);
/* harmony import */ var _sanitizeUrl__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(23);
/* harmony import */ var _finalizationRegistry__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(24);
/* harmony import */ var _riveFont__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(25);








/***/ }),
/* 16 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   registerTouchInteractions: () => (/* binding */ registerTouchInteractions)
/* harmony export */ });
/* harmony import */ var _wheelMomentum__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(17);

// A detented wheel reports lines; the runtime wants pixels.
const PIXELS_PER_LINE = 16;
// ScrollPhase.update and ScrollPhase.momentum. The DOM reports no gesture
// phase, so the runtime closes the gesture once it goes quiet.
const SCROLL_PHASE_UPDATE = 1;
const SCROLL_PHASE_MOMENTUM = 3;
/**
 * Pointer state per canvas. It outlives a single registration, because Rive
 * re-registers the listeners (on play and pause) while a finger can still be
 * down, or between a right press and its context menu event.
 */
const touchStateByCanvas = new WeakMap();
/**
 * Extracts ClientCoordinates from a TouchList, respecting multi-touch vs.
 * single-touch mode. In single-touch mode, only the touch matching
 * primaryTouchId is returned (or the first touch when primaryTouchId is null).
 */
const getTouchCoordinates = (changedTouches, enableMultiTouch, primaryTouchId) => {
    const coordinates = [];
    if (enableMultiTouch) {
        for (let i = 0; i < changedTouches.length; i++) {
            const touch = changedTouches[i];
            coordinates.push({
                clientX: touch.clientX,
                clientY: touch.clientY,
                identifier: touch.identifier,
            });
        }
    }
    else {
        // In "single-touch mode", only track the primary finger identified at touchstart.
        // Search changedTouches for the touch matching the recorded primary touch identifier, or (on initial touchstart)
        // take the first available touch identifier.
        let primaryTouch = primaryTouchId !== null
            ? Array.from(changedTouches).find((t) => t.identifier === primaryTouchId) ?? null
            : changedTouches[0];
        if (primaryTouch) {
            coordinates.push({
                clientX: primaryTouch.clientX,
                clientY: primaryTouch.clientY,
                identifier: primaryTouch.identifier,
            });
        }
    }
    return coordinates;
};
/** Rive's PointerButton values, which differ from the DOM's MouseEvent.button. */
const RivePointerButton = {
    primary: 0,
    secondary: 1,
    middle: 2,
};
/**
 * The runtime's PointerButton for each DOM MouseEvent.button (left 0,
 * middle 1, right 2), which numbers middle and right the other way round.
 */
const DOM_TO_POINTER_BUTTON = [
    RivePointerButton.primary, // DOM 0: left
    RivePointerButton.middle, // DOM 1: middle
    RivePointerButton.secondary, // DOM 2: right
];
/**
 * The pointer button a press or release is for, as the runtime numbers them.
 * Touch is always primary. Null for buttons a listener can't be bound to, such
 * as back and forward.
 */
const pointerButtonOf = (event) => event instanceof MouseEvent
    ? (DOM_TO_POINTER_BUTTON[event.button] ?? null)
    : RivePointerButton.primary;
/**
 * Returns the clientX and clientY properties from touch or mouse events. Also
 * calls preventDefault() on the event if it is a touchstart or touchmove to prevent
 * scrolling the page on mobile devices
 * @param event - Either a TouchEvent or a MouseEvent
 * @param isTouchScrollEnabled - Whether touch scrolling is enabled
 * @param enableMultiTouch - Whether to process multiple simultaneous touches
 * @param primaryTouchId - When working with single touches, only process the touch
 *   with this identifier. Pass null to accept any touch (used during touchstart to
 *   capture the first finger down).
 * @returns - Coordinates of the clientX and clientY properties from the touch/mouse event
 */
const getClientCoordinates = (event, isTouchScrollEnabled, enableMultiTouch, primaryTouchId) => {
    const touchEvent = event;
    if (touchEvent.changedTouches?.length) {
        // This flag, if false, prevents touch events on the canvas default behavior
        // which may prevent scrolling if a drag motion on the canvas is performed
        if (!isTouchScrollEnabled && ["touchstart", "touchmove"].includes(event.type)) {
            event.preventDefault();
        }
        return getTouchCoordinates(touchEvent.changedTouches, enableMultiTouch, primaryTouchId);
    }
    return [
        {
            clientX: event.clientX,
            clientY: event.clientY,
            identifier: 0,
        },
    ];
};
/**
 * Registers mouse move/up/down and wheel callback handlers on the canvas to send meaningful
 * coordinates to the state machine pointer move/up/down/scroll functions based on cursor
 * interaction
 */
const registerTouchInteractions = ({ canvas, artboard, stateMachines = [], renderer, rive, fit, alignment, isTouchScrollEnabled = false, dispatchPointerExit = true, enableMultiTouch = false, layoutScaleFactor = 1.0, advanceAndDrain, wake, summonKeyboard, isTextProxyFocused, }) => {
    if (!canvas ||
        !stateMachines.length ||
        !renderer ||
        !rive ||
        !artboard ||
        typeof window === "undefined") {
        return null;
    }
    // A gesture latched before the previous listeners came down (a pause, say)
    // never reached its idle timeout, and would take the next wheel wherever
    // it lands. These instances are live here; at teardown they may not be.
    for (const stateMachine of stateMachines) {
        stateMachine.cancelScroll();
    }
    /**
     * After a touchend event, some browsers may fire synthetic mouse events
     * (mouseover, mousedown, mousemove, mouseup) if the touch interaction did not cause
     * any default action (such as scrolling).
     *
     * This is done to simulate the behavior of a mouse for applications that do not support
     * touch events.
     *
     * We're keeping track of the previous event to not send the synthetic mouse events if the
     * touch event was a click (touchstart -> touchend).
     *
     * Emulated events only occur when `isTouchScrollEnabled` is true; when false,
     * touchstart is default-prevented, which suppresses them.
     * Emulated mousedown is prevented while the proxy is focused, or it would blur it and
     * drop the keyboard.
     **/
    let _prevEventType = null;
    let _syntheticEventsActive = false;
    /**
     * primaryTouchId: when enableMultiTouch is false ("single-touch mode"),
     * we track the identifier of the first finger that touched down. All
     * subsequent touch events are filtered to this identifier so that a second
     * finger moving cannot displace the tracked pointer position. Reset to null
     * when the primary finger lifts (or touchcancel is called).
     *
     * touches: a cancel may report no position, or none at all for some
     * touches, so it ends them where they were last seen.
     */
    const _touchState = touchStateByCanvas.get(canvas) ?? {
        touches: new Map(),
        primaryTouchId: null,
        secondaryPressTaken: false,
    };
    touchStateByCanvas.set(canvas, _touchState);
    const _activeTouches = _touchState.touches;
    /**
     * A finger can lift while no listeners are registered (after stop(), say),
     * so its touchend never arrives. A touchstart or touchmove lists every
     * finger still down in `touches`; forget the rest.
     */
    const forgetLiftedTouches = ({ touches, changedTouches }) => {
        if (!touches) {
            return;
        }
        const down = new Set();
        for (let i = 0; i < touches.length; i++) {
            down.add(touches[i].identifier);
        }
        for (let i = 0; i < (changedTouches?.length ?? 0); i++) {
            down.add(changedTouches[i].identifier);
        }
        _activeTouches.forEach((_, identifier) => {
            if (!down.has(identifier)) {
                _activeTouches.delete(identifier);
            }
        });
        if (_touchState.primaryTouchId !== null &&
            !down.has(_touchState.primaryTouchId)) {
            _touchState.primaryTouchId = null;
        }
    };
    /**
     * Maps client-space points into Artboard space through the fit and alignment
     * of the canvas.
     */
    const mapToArtboard = (boundingRect, points) => {
        const forwardMatrix = rive.computeAlignment(fit, alignment, {
            minX: 0,
            minY: 0,
            maxX: boundingRect.width,
            maxY: boundingRect.height,
        }, artboard.bounds, layoutScaleFactor);
        const invertedMatrix = new rive.Mat2D();
        forwardMatrix.invert(invertedMatrix);
        const mapped = points.map(({ clientX, clientY }) => {
            const canvasX = clientX - boundingRect.left;
            const canvasY = clientY - boundingRect.top;
            const canvasCoordinatesVector = new rive.Vec2D(canvasX, canvasY);
            const transformedVector = rive.mapXY(invertedMatrix, canvasCoordinatesVector);
            const point = { x: transformedVector.x(), y: transformedVector.y() };
            transformedVector.delete();
            canvasCoordinatesVector.delete();
            return point;
        });
        invertedMatrix.delete();
        forwardMatrix.delete();
        return mapped;
    };
    const processEventCallback = (event) => {
        // Exit early out of all synthetic mouse events
        // https://stackoverflow.com/questions/9656990/how-to-prevent-simulated-mouse-events-in-mobile-browsers
        // https://stackoverflow.com/questions/25572070/javascript-touchend-versus-click-dilemma
        if (_syntheticEventsActive && event instanceof MouseEvent) {
            if (event.type === "mousedown" && isTextProxyFocused?.()) {
                event.preventDefault();
            }
            // Synthetic event finished
            if (event.type == "mouseup") {
                _syntheticEventsActive = false;
            }
            return;
        }
        // Test if it's a "touch click". This could cause the browser to send
        // synthetic mouse events.
        _syntheticEventsActive =
            isTouchScrollEnabled &&
                event.type === "touchend" &&
                _prevEventType === "touchstart";
        _prevEventType = event.type;
        const boundingRect = event.currentTarget.getBoundingClientRect();
        if (event.type === "touchstart" || event.type === "touchmove") {
            forgetLiftedTouches(event);
        }
        // On touchstart in single-touch mode, record the first new finger as the primary
        // touch if we aren't already tracking one.
        if (!enableMultiTouch && event.type === "touchstart" && _touchState.primaryTouchId === null) {
            const firstTouch = event.changedTouches?.[0];
            if (firstTouch) {
                _touchState.primaryTouchId = firstTouch.identifier;
            }
        }
        const coordinateSets = getClientCoordinates(event, isTouchScrollEnabled, enableMultiTouch, enableMultiTouch ? null : _touchState.primaryTouchId);
        const positionedSets = coordinateSets.filter((coordinateSet) => coordinateSet.clientX || coordinateSet.clientY);
        mapToArtboard(boundingRect, positionedSets).forEach((point, i) => {
            positionedSets[i].transformedX = point.x;
            positionedSets[i].transformedY = point.y;
        });
        // Only a touchstart the scene saw starts tracking a touch, so a finger
        // that single-touch mode ignored can never be ended by a cancel. Any
        // finger that lifts stops being tracked, whether or not the scene saw it.
        if (event.type === "touchend") {
            const lifted = event.changedTouches ?? [];
            for (let i = 0; i < lifted.length; i++) {
                _activeTouches.delete(lifted[i].identifier);
            }
        }
        else if (event.type === "touchstart" || event.type === "touchmove") {
            coordinateSets.forEach(({ clientX, clientY, identifier }) => {
                const tracked = _activeTouches.has(identifier);
                if (event.type === "touchstart" && !tracked) {
                    _activeTouches.set(identifier, { clientX, clientY });
                }
                else if (tracked && (clientX || clientY)) {
                    _activeTouches.set(identifier, { clientX, clientY });
                }
            });
        }
        const button = pointerButtonOf(event);
        switch (event.type) {
            /**
             * There's a 2px buffer for a hitRadius when translating the pointer coordinates
             * down to the state machine. In cases where the hitbox is about that much away
             * from the Artboard border, we don't have exact precision on determining pointer
             * exit. We're therefore adding to the translated coordinates on mouseout of a canvas
             * to ensure that we report the mouse has truly exited the hitarea.
             * https://github.com/rive-app/rive-cpp/blob/master/src/animation/state_machine_instance.cpp#L336
             *
             */
            case "mouseout":
                for (const stateMachine of stateMachines) {
                    if (dispatchPointerExit) {
                        coordinateSets.forEach((coordinateSet) => {
                            stateMachine.pointerExit(coordinateSet.transformedX, coordinateSet.transformedY, coordinateSet.identifier);
                        });
                    }
                    else {
                        coordinateSets.forEach((coordinateSet) => {
                            stateMachine.pointerMove(coordinateSet.transformedX, coordinateSet.transformedY, coordinateSet.identifier);
                        });
                    }
                }
                wake?.();
                break;
            // Pointer moving/hovering on the canvas
            case "touchmove":
            case "mouseover":
            case "mousemove": {
                for (const stateMachine of stateMachines) {
                    coordinateSets.forEach((coordinateSet) => {
                        stateMachine.pointerMove(coordinateSet.transformedX, coordinateSet.transformedY, coordinateSet.identifier);
                    });
                }
                wake?.();
                break;
            }
            // Pointer click initiated but not released yet on the canvas
            case "touchstart":
            case "mousedown": {
                if (button === null) {
                    break;
                }
                _touchState.secondaryPressTaken = false;
                for (const stateMachine of stateMachines) {
                    coordinateSets.forEach(({ transformedX, transformedY, identifier }) => {
                        // Another button's press goes only where something listens for
                        // it. Elsewhere it belongs to the browser, whose context menu
                        // can keep the release, and would hold the pointer down.
                        if (button !== RivePointerButton.primary &&
                            !stateMachine.listensToButtonAt(transformedX, transformedY, button)) {
                            return;
                        }
                        stateMachine.pointerDown(transformedX, transformedY, identifier, button);
                        _touchState.secondaryPressTaken || (_touchState.secondaryPressTaken = button === RivePointerButton.secondary);
                    });
                }
                // Advance the state machine immediately so pointer down(s) takes effect synchronously
                advanceAndDrain(0, { pointerDown: true });
                break;
            }
            // Pointer click released on the canvas
            case "touchend": {
                for (const stateMachine of stateMachines) {
                    coordinateSets.forEach((coordinateSet) => {
                        stateMachine.pointerUp(coordinateSet.transformedX, coordinateSet.transformedY, coordinateSet.identifier);
                        stateMachine.pointerExit(coordinateSet.transformedX, coordinateSet.transformedY, coordinateSet.identifier);
                    });
                }
                // Advance the state machine immediately so pointer up(s) takes effect synchronously
                advanceAndDrain(0);
                // Still inside the touch gesture — summon the keyboard if the tap focused a
                // text input
                summonKeyboard?.();
                // Release the primary touch lock once that finger lifts so the next
                // touchstart can claim a new primary finger.
                if (!enableMultiTouch &&
                    coordinateSets.some((c) => c.identifier === _touchState.primaryTouchId)) {
                    _touchState.primaryTouchId = null;
                }
                break;
            }
            case "mouseup": {
                if (button === null) {
                    break;
                }
                for (const stateMachine of stateMachines) {
                    coordinateSets.forEach((coordinateSet) => {
                        stateMachine.pointerUp(coordinateSet.transformedX, coordinateSet.transformedY, coordinateSet.identifier, button);
                    });
                }
                // Advance the state machine immediately so pointer up(s) takes effect synchronously
                advanceAndDrain(0);
                summonKeyboard?.();
                break;
            }
            default:
        }
    };
    /**
     * The browser cancels a touch when the system takes the gesture: a home
     * indicator or edge swipe, an app switch, an alert. Each cancelled touch
     * gets pointerUp then pointerExit, like a lifted finger, so anything
     * waiting for the release doesn't stay pressed. It skips the tap-only side
     * effects (keyboard, emulated mouse events). A page scroll does not cancel
     * the touch in iOS Safari or Android Chrome (it ends with a touchend), so
     * this holds with touch scrolling enabled too.
     */
    const touchCancelCallback = (event) => {
        const cancelled = new Set();
        const changedTouches = event.changedTouches ?? [];
        for (let i = 0; i < changedTouches.length; i++) {
            const { identifier, clientX, clientY } = changedTouches[i];
            // Touches the scene never saw (a secondary finger in single-touch
            // mode, or one that already ended) are not tracked.
            if (!_activeTouches.has(identifier)) {
                continue;
            }
            cancelled.add(identifier);
            if (clientX || clientY) {
                _activeTouches.set(identifier, { clientX, clientY });
            }
        }
        // A cancel can name only some of the touches, or none. `touches` lists
        // every finger still down, so end any tracked touch missing from it.
        const down = new Set();
        const touches = event.touches ?? [];
        for (let i = 0; i < touches.length; i++) {
            down.add(touches[i].identifier);
        }
        _activeTouches.forEach((_, identifier) => {
            if (!down.has(identifier)) {
                cancelled.add(identifier);
            }
        });
        if (_touchState.primaryTouchId === null ||
            cancelled.has(_touchState.primaryTouchId)) {
            _touchState.primaryTouchId = null;
        }
        if (!cancelled.size) {
            return;
        }
        const identifiers = Array.from(cancelled);
        const points = mapToArtboard(event.currentTarget.getBoundingClientRect(), identifiers.map((identifier) => _activeTouches.get(identifier)));
        identifiers.forEach((identifier) => _activeTouches.delete(identifier));
        for (const stateMachine of stateMachines) {
            identifiers.forEach((identifier, i) => {
                const { x, y } = points[i];
                stateMachine.pointerUp(x, y, identifier);
                stateMachine.pointerExit(x, y, identifier);
            });
        }
        // Advance immediately so the release takes effect synchronously
        advanceAndDrain(0);
    };
    /**
     * Keeps the browser's context menu from opening where the content listens
     * to the secondary button, so a right click there goes to Rive alone.
     * Elsewhere the menu opens as usual.
     */
    const contextMenuCallback = (event) => {
        // The press may have moved or hidden its listener before this event, so
        // a right press Rive took keeps the menu closed even with nothing there now.
        if (_touchState.secondaryPressTaken) {
            _touchState.secondaryPressTaken = false;
            event.preventDefault();
            return;
        }
        const [point] = mapToArtboard(event.currentTarget.getBoundingClientRect(), [event]);
        if (stateMachines.some((stateMachine) => stateMachine.listensToButtonAt(point.x, point.y, RivePointerButton.secondary))) {
            event.preventDefault();
        }
    };
    /**
     * Forwards wheel and trackpad scrolling to the state machines. The page keeps
     * the wheel unless a scroll view actually moves, so it still scrolls when
     * Rive has nothing to scroll or a view sits at its edge.
     */
    const wheelMomentum = new _wheelMomentum__WEBPACK_IMPORTED_MODULE_0__.WheelMomentumDetector();
    const wheelCallback = (event) => {
        // Pinch zoom arrives as a ctrl+wheel and belongs to the page. A wheel that
        // can't be cancelled is part of a sequence the page is already scrolling;
        // taking it too would move both.
        if (event.ctrlKey || !event.cancelable) {
            wheelMomentum.reset();
            return;
        }
        // Read before the deltas: Firefox reports pixels once a delta has been
        // read first.
        const deltaMode = event.deltaMode;
        let deltaX = event.deltaX;
        let deltaY = event.deltaY;
        // Shift+wheel scrolls sideways. Most browsers already report it on the x
        // axis; a vertical-only view would decline it on y.
        if (event.shiftKey && !deltaX) {
            deltaX = deltaY;
            deltaY = 0;
        }
        const boundingRect = event.currentTarget.getBoundingClientRect();
        // A page is the canvas's visible size, the nearest the host can get to the
        // scroll view's own.
        const toPixelsX = deltaMode === WheelEvent.DOM_DELTA_LINE
            ? PIXELS_PER_LINE
            : deltaMode === WheelEvent.DOM_DELTA_PAGE
                ? boundingRect.width
                : 1;
        const toPixelsY = deltaMode === WheelEvent.DOM_DELTA_LINE
            ? PIXELS_PER_LINE
            : deltaMode === WheelEvent.DOM_DELTA_PAGE
                ? boundingRect.height
                : 1;
        // The DOM reports how far to scroll; the runtime wants how far content
        // travels.
        const scrollX = -deltaX * toPixelsX;
        const scrollY = -deltaY * toPixelsY;
        if (!scrollX && !scrollY) {
            return;
        }
        // Mapping both ends of the delta keeps only the scale of the fit.
        const [position, moved] = mapToArtboard(boundingRect, [
            { clientX: event.clientX, clientY: event.clientY },
            { clientX: event.clientX + scrollX, clientY: event.clientY + scrollY },
        ]);
        // The DOM never says whether a pixel delta came from a trackpad, so it
        // counts as precise either way, as it does in the browser's own scrolling.
        const precise = deltaMode === WheelEvent.DOM_DELTA_PIXEL;
        const timeStamp = event.timeStamp / 1000;
        // Momentum bounces at the end of a scroll view; the fingers stretch it.
        let phase = SCROLL_PHASE_UPDATE;
        if (!precise) {
            wheelMomentum.reset();
        }
        else if (wheelMomentum.isMomentum(event, deltaX, deltaY)) {
            phase = SCROLL_PHASE_MOMENTUM;
        }
        // A latched state machine owns the rest of its gesture, even past its edge.
        const latched = stateMachines.filter((sm) => sm.hasScrollLatch());
        const ordered = latched.concat(stateMachines.filter((sm) => latched.indexOf(sm) === -1));
        const consumed = ordered.some((stateMachine) => stateMachine.pointerScroll(position.x, position.y, moved.x - position.x, moved.y - position.y, phase, precise, timeStamp, 0) !== 0);
        if (!consumed) {
            return;
        }
        event.preventDefault();
        // Advance now so the scroll lands on the next frame drawn.
        advanceAndDrain(0);
    };
    const callback = processEventCallback.bind(undefined);
    canvas.addEventListener("mouseover", callback);
    canvas.addEventListener("mouseout", callback);
    canvas.addEventListener("mousemove", callback);
    canvas.addEventListener("mousedown", callback);
    canvas.addEventListener("mouseup", callback);
    canvas.addEventListener("touchmove", callback, {
        passive: isTouchScrollEnabled,
    });
    canvas.addEventListener("touchstart", callback, {
        passive: isTouchScrollEnabled,
    });
    canvas.addEventListener("touchend", callback);
    canvas.addEventListener("touchcancel", touchCancelCallback);
    canvas.addEventListener("contextmenu", contextMenuCallback);
    // Not passive, or preventDefault could not keep the page from scrolling.
    canvas.addEventListener("wheel", wheelCallback, { passive: false });
    return () => {
        canvas.removeEventListener("mouseover", callback);
        canvas.removeEventListener("mouseout", callback);
        canvas.removeEventListener("mousemove", callback);
        canvas.removeEventListener("mousedown", callback);
        canvas.removeEventListener("mouseup", callback);
        canvas.removeEventListener("touchmove", callback);
        canvas.removeEventListener("touchstart", callback);
        canvas.removeEventListener("touchend", callback);
        canvas.removeEventListener("touchcancel", touchCancelCallback);
        canvas.removeEventListener("contextmenu", contextMenuCallback);
        canvas.removeEventListener("wheel", wheelCallback);
    };
};


/***/ }),
/* 17 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   WheelMomentumDetector: () => (/* binding */ WheelMomentumDetector)
/* harmony export */ });
// The runtime closes a scroll gesture after this long without events.
const GESTURE_GAP_MS = 100;
// Falls, and how far below the peak, before a stream counts as momentum.
const FALLING_EVENTS = 3;
const FALL_FROM_PEAK = 0.15;
// Rises in a row that mean fingers. One alone is two merged events.
const RISING_EVENTS = 2;
// Pixel deltas arrive rounded.
const JITTER = 1;
// Assumed slowest share momentum loses a second; a delta held longer is fingers.
const SLOWEST_DECAY = 0.6;
const HOLD_MARGIN = 1.5;
const SHORTEST_HOLD_MS = 50;
/** Tells the platform's momentum from the fingers in pixel wheel events. */
class WheelMomentumDetector {
    constructor() {
        this.lastTime = -Infinity;
        this.lastX = 0;
        this.lastY = 0;
        // The lowest delta since the last rise, and the peak it fell from.
        this.base = 0;
        this.peak = 0;
        this.falls = 0;
        this.rises = 0;
        this.heldSince = 0;
        this.momentum = false;
    }
    reset() {
        this.lastTime = -Infinity;
        this.momentum = false;
    }
    isMomentum(event, deltaX, deltaY) {
        // Browsers with WheelEvent.momentum know; the rest leave it to the deltas.
        if ("momentum" in event) {
            return event.momentum === true;
        }
        // Each axis rounds on its own, so the larger one is the size.
        const size = Math.max(Math.abs(deltaX), Math.abs(deltaY));
        const time = event.timeStamp;
        const newGesture = time - this.lastTime > GESTURE_GAP_MS ||
            deltaX * this.lastX + deltaY * this.lastY < 0;
        this.lastTime = time;
        this.lastX = deltaX;
        this.lastY = deltaY;
        if (newGesture) {
            this.restart(size, time);
            return false;
        }
        if (size > this.base + JITTER) {
            if (++this.rises >= RISING_EVENTS) {
                this.restart(size, time);
            }
            return this.momentum;
        }
        this.rises = 0;
        const longestHold = (HOLD_MARGIN * 1000) / (SLOWEST_DECAY * size);
        if (size < this.base) {
            this.falls++;
            this.base = size;
            this.heldSince = time;
        }
        else if (time - this.heldSince >
            Math.max(SHORTEST_HOLD_MS, longestHold)) {
            this.restart(size, time);
        }
        if (this.falls >= FALLING_EVENTS &&
            size <= this.peak - Math.max(2 * JITTER, FALL_FROM_PEAK * this.peak)) {
            this.momentum = true;
        }
        return this.momentum;
    }
    restart(size, time) {
        this.base = this.peak = size;
        this.falls = this.rises = 0;
        this.heldSince = time;
        this.momentum = false;
    }
}


/***/ }),
/* 18 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   FocusSessionState: () => (/* binding */ FocusSessionState),
/* harmony export */   KeyboardInteractions: () => (/* binding */ KeyboardInteractions)
/* harmony export */ });
/* harmony import */ var _keyMap__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(19);
/* harmony import */ var _semantics_claimedKeyEvents__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(13);
/* harmony import */ var _textInputProxy__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(20);



/**
 * Defaults suppressed while typing (scroll/navigate/submit). Tab is traversal's; proxy
 * Space returns earlier as a printable.
 */
const EDITING_NAV_CODES = new Set([
    "Space",
    "ArrowLeft",
    "ArrowRight",
    "ArrowUp",
    "ArrowDown",
    "Backspace",
    "Delete",
    "Home",
    "End",
    "Enter",
    "NumpadEnter",
]);
/** A keystroke that types a character (not a Ctrl/Cmd shortcut). */
function isPrintable(event) {
    return event.key.length === 1 && !event.ctrlKey && !event.metaKey;
}
function isArrowKey(key) {
    return (key === _keyMap__WEBPACK_IMPORTED_MODULE_0__.Key.left || key === _keyMap__WEBPACK_IMPORTED_MODULE_0__.Key.right || key === _keyMap__WEBPACK_IMPORTED_MODULE_0__.Key.up || key === _keyMap__WEBPACK_IMPORTED_MODULE_0__.Key.down);
}
/**
 * Alt/Ctrl/Meta arrows are browser/OS shortcuts (Alt+Left = back, Cmd+Arrow, etc.).
 * Shift is allowed: it is the spatial-navigation chord in Vivaldi/Opera.
 */
function hasShortcutModifier(event) {
    return event.altKey || event.ctrlKey || event.metaKey;
}
/**
 * Tracks the relationship between DOM focus inside this Rive focus domain (canvas or semantic overlay)
 * and Rive's internal focus for the current focus session.
 *
 * NotFocused   — DOM focus left the domain, Rive released focus internally, or Tab walked
 *                off the end of the tree. Keyboard input isn't ours, so Tab is ignored and
 *                reaches the next page element.
 * EntryPending — DOM focus is inside the domain but Rive holds no node yet, so the next Tab
 *                enters the focus tree. Set by pointer focus on the canvas, by assistive technology (AT) focus landing
 *                in the overlay, and by keyboard focus whose entry attempt found no eligible node.
 * RiveFocused  — a Rive node holds focus. Tab/Shift+Tab route to the Rive focus manager and stay
 *                inside the domain until either Rive reports focus ended (pollFocusState) or
 *                Tab walks off the edge of the tree (focusNext()/focusPrevious() returns false and
 *                Rive no longer holds focus).
 *
 * Keyboard focus on the canvas enters the tree immediately: onCanvasFocus infers direction from
 * where focus came from and goes straight to RiveFocused when a node accepts.
 */
var FocusSessionState;
(function (FocusSessionState) {
    FocusSessionState["NotFocused"] = "notFocused";
    FocusSessionState["EntryPending"] = "entryPending";
    FocusSessionState["RiveFocused"] = "riveFocused";
})(FocusSessionState || (FocusSessionState = {}));
/**
 * Manages keyboard and DOM focus interactions for Rive's focus domain (<canvas>, semantic
 * overlay, text input proxy). Owns the proxy and the text input session state.
 * Because keyboard events can apply on either part of the domain, we need to track what events we should
 * handle/intercept, and when to release focus back to the page outside of the domain.
 *
 * Tracks the canvas focus session state (focusSessionState) and routes
 * Tab/Shift+Tab to the Rive state machine's focus manager. Exposes shared
 * state as properties so the Rive render loop can read them directly.
 */
class KeyboardInteractions {
    constructor({ canvas, stateMachine, hasFocusNodes, getOverlayElement, onInput, }) {
        this.focusSessionState = FocusSessionState.NotFocused;
        /** Whether the canvas currently has browser DOM focus. */
        this.canvasHasFocus = false;
        /** After Tab exits the last Rive node, ignore keydowns until focus re-enters the focus domain. */
        this.focusDomainReleased = false;
        /** Overlay element currently wired with focusin/keydown listeners, if any. */
        this.currentOverlayElement = null;
        /** Codes whose keydown an overlay widget took, so their keyup is skipped too. */
        this.claimedKeyCodes = new Set();
        this.textInputSessionActive = false;
        /**
         * The proxy is always empty: copy Rive's selection; always preventDefault.
         */
        this.onCopy = (event) => {
            event.preventDefault();
            const selected = this.mainSm.selectedText();
            if (selected)
                event.clipboardData?.setData("text/plain", selected);
        };
        /**
         * Handles the canvas gaining browser focus. The behavior differs based on how focus was gained -
         *
         * Pointer-driven focus: the canvas now has focus but Rive holds nothing yet, so we move to EntryPending — this lets the
         * next Tab enter the focus tree even when the focus is pointer-driven
         *
         * Keyboard-driven focus: we enter the Rive focus tree immediately once canvas gains focus.
         * The direction is inferred from where focus came from: an element before the canvas in DOM order
         * means a forward Tab (focusNext), one after means a Shift+Tab (focusPrevious). :focus-visible
         * gates this so a click doesn't yank Rive focus to the first node on the focus event itself.
         */
        this.onCanvasFocus = (event) => {
            this.onInput();
            this.syncOverlayListener();
            this.canvasHasFocus = true;
            this.focusDomainReleased = false;
            if (this.isInFocusDomain(event.relatedTarget) ||
                !this.hasFocusNodes ||
                this.mainSm.focusState().hasFocus) {
                return;
            }
            this.focusSessionState = FocusSessionState.EntryPending;
            // Pointer focus waits for the user's next Tab (handled in onKeyDown). Keyboard focus enters now.
            if (!this.isKeyboardDrivenFocus())
                return;
            const forward = this.cameFromBeforeCanvas(event.relatedTarget);
            if (forward ? this.mainSm.focusNext() : this.mainSm.focusPrevious()) {
                this.focusSessionState = FocusSessionState.RiveFocused;
            }
        };
        /**
         * Marks internal state that the canvas has lost DOM focus. Do not actually clear
         * Rive focus though if:
         * 1. DOM focus is still within Rive domain (i.e., semantic overlay)
         * 2. Document just lost focus (i.e. tab switching)
         *
         * When we're not in either of those buckets, it's safe to call `clearFocus()` on the SMI.
         */
        this.onCanvasBlur = (event) => {
            this.onInput();
            // Must stay before the state reset because beginTextInputSession sets the session state and
            // then focuses the proxy, which synchronously blurs the canvas.
            if (this.inputProxy.owns(event.relatedTarget))
                return;
            this.focusSessionState = FocusSessionState.NotFocused;
            this.canvasHasFocus = false;
            if (this.blurStaysWithRive(event.relatedTarget))
                return;
            this.mainSm.clearFocus();
        };
        /**
         * Assistive technology (AT) focus landing inside the overlay is DOM focus inside the Rive focus domain, so open a
         * session even when no Rive node holds focus yet. shouldRiveHandleKeyEvent treats NotFocused
         * as authoritative, so without this the overlay's Tab keydowns reach onKeyDown and get dropped
         * at that gate — the browser would move focus out of Rive instead of to the next focus node.
         */
        this.onOverlayFocusIn = (event) => {
            if (!this.isInOverlay(event.target))
                return;
            this.onInput();
            this.focusDomainReleased = false;
            if (!this.hasFocusNodes)
                return;
            if (this.focusSessionState !== FocusSessionState.NotFocused)
                return;
            this.focusSessionState = this.mainSm.focusState().hasFocus
                ? FocusSessionState.RiveFocused
                : FocusSessionState.EntryPending;
        };
        /** Overlay listeners attach lazily, so the first focusin only ever lands here. */
        this.onFocusDomainHostFocusIn = (event) => {
            this.syncOverlayListener();
            this.onOverlayFocusIn(event);
            // Focus entering the proxy re-enters the focus domain, so clear any earlier Tab-out
            // release, or onKeyDown would drop the session's keystrokes.
            if (this.inputProxy.owns(event.target)) {
                this.focusDomainReleased = false;
            }
        };
        /**
         * Handles keydown events in the Rive focus domain. We route certain keys to different functions, with the following
         * fallback behavior:
         * 1. Tab/Shift+Tab - check if keyInput() takes this key, if not, call focusNext/Previous traversal if there are focus nodes
         * 2. Check - if a semantic overlay element's key handler claimed the event, don't intercept the key event further
         * 3. Send key to `keyInput()` on Rive state machine if applicable.
         * 4. If the keyInput returned false, and the key is directional arrow keys, call directional focus methods on state machine
         * 5. Printables: in a session the proxy's input event supplies text; otherwise textInput().
         *    A printable fires both keyInput and textInput even if a listener claims it.
         * @param event KeyboardEvent
         * @returns void
         */
        this.onKeyDown = (event) => {
            this.onInput();
            this.syncOverlayListener();
            // Keys that are part of an IME composition belong to the IME (candidate
            // navigation, commit). Safari reports the first one as keyCode 229 with
            // isComposing still false.
            if (event.isComposing || event.keyCode === 229)
                return;
            // After Tab exits the last Rive node, ignore keys until focus re-enters the focus domain.
            if (this.focusDomainReleased)
                return;
            if (!this.shouldRiveHandleKeyEvent(event))
                return;
            if (event.key === "Tab" && this.hasFocusNodes) {
                // Tab listeners are matched per phase (down/repeat/up), as in the editor, so
                // each event is offered on its own; one that isn't claimed traverses.
                if (this.mainSm.focusState().hasFocus &&
                    this.mainSm.keyInput(_keyMap__WEBPACK_IMPORTED_MODULE_0__.Key.tab, (0,_keyMap__WEBPACK_IMPORTED_MODULE_0__.modifiersFromEvent)(event), true, event.repeat)) {
                    event.preventDefault();
                    return;
                }
                const forward = !event.shiftKey;
                const focusMoved = forward ? this.mainSm.focusNext() : this.mainSm.focusPrevious();
                const focusState = this.mainSm.focusState();
                // focusMoved is false both at a Stop edge (focus stays put) and after walking off
                // the tree (focus cleared), so hasFocus discerns Stop edge from Rive releasing focus
                if (focusMoved || focusState.hasFocus) {
                    // A Rive node holds focus — keep trapping Tab inside Rive.
                    this.focusSessionState = FocusSessionState.RiveFocused;
                    event.preventDefault();
                }
                else {
                    // No more traversable nodes — release Tab to the page.
                    if (document.activeElement !== this.canvas &&
                        this.isInFocusDomain(document.activeElement)) {
                        // The browser's default Tab starts from the focused element; from an overlay element,
                        // the nearest stop backward is the canvas itself. Start it from the
                        // canvas instead, so a Shift+Tab goes to the proper element before Rive.
                        this.canvas.focus({ preventScroll: true });
                    }
                    this.focusSessionState = FocusSessionState.NotFocused;
                    this.focusDomainReleased = true;
                    this.canvasHasFocus = false;
                }
                this.syncOverlayListener();
                return;
            }
            // A semantic overlay widget (roving radio/tab group, slider, Enter/Space activation)
            // already acted on this key at its target, so don't act on it twice.
            if ((0,_semantics_claimedKeyEvents__WEBPACK_IMPORTED_MODULE_1__.isKeyEventClaimed)(event)) {
                this.claimedKeyCodes.add(event.code);
                return;
            }
            // A new unclaimed press: drop any claim whose keyup never arrived.
            this.claimedKeyCodes.delete(event.code);
            const fromProxy = this.textInputSessionActive && this.inputProxy.owns(event.target);
            const expectsKeyboardInput = this.mainSm.focusState().expectsKeyboardInput;
            // The focused node gets first refusal (a TextInput's caret, or a keyboard listener
            // on that key). Keys with no Rive equivalent map to null and aren't dispatched.
            const key = (0,_keyMap__WEBPACK_IMPORTED_MODULE_0__.keyboardEventToRiveKey)(event);
            let consumed = key !== null &&
                this.mainSm.keyInput(key, (0,_keyMap__WEBPACK_IMPORTED_MODULE_0__.modifiersFromEvent)(event), true, event.repeat);
            // An arrow key with no consumed key input moves focus spatially. While a Rive node holds focus,
            // arrows never scroll the page
            if (!consumed && key !== null && isArrowKey(key) && !hasShortcutModifier(event)) {
                consumed =
                    this.focusInDirection(key) || this.mainSm.focusState().hasFocus;
            }
            if (isPrintable(event)) {
                // During a session the printable must reach the proxy: its input event is the
                // (IME- and dead-key-correct) text source, and C++ inserts nothing from keyInput.
                if (fromProxy)
                    return;
                // Session live but focus elsewhere in Rive: refocus the proxy so the default inserts there.
                if (this.textInputSessionActive && this.isInFocusDomain(event.target)) {
                    this.inputProxy.focus();
                    return;
                }
                if (!this.textInputSessionActive && expectsKeyboardInput) {
                    this.mainSm.textInput(event.key);
                }
            }
            // Rive consumed it, or an unmodified editing key while typing (would scroll/submit).
            const typing = fromProxy || expectsKeyboardInput;
            if (consumed ||
                (typing && !hasShortcutModifier(event) && EDITING_NAV_CODES.has(event.code))) {
                event.preventDefault();
            }
        };
        this.onKeyUp = (event) => {
            this.onInput();
            if (event.isComposing || event.keyCode === 229)
                return;
            if (this.claimedKeyCodes.delete(event.code))
                return;
            if (this.focusSessionState === FocusSessionState.NotFocused)
                return;
            const key = (0,_keyMap__WEBPACK_IMPORTED_MODULE_0__.keyboardEventToRiveKey)(event);
            if (key === null)
                return;
            this.mainSm.keyInput(key, (0,_keyMap__WEBPACK_IMPORTED_MODULE_0__.modifiersFromEvent)(event), false, false);
        };
        this.canvas = canvas;
        this.onInput = onInput ?? (() => { });
        this.mainSm = stateMachine;
        this.hasFocusNodes = hasFocusNodes;
        this.getOverlayElement = getOverlayElement;
        this.focusDomainHost = canvas.parentElement ?? document;
        canvas.addEventListener("focus", this.onCanvasFocus);
        canvas.addEventListener("blur", this.onCanvasBlur);
        canvas.addEventListener("keydown", this.onKeyDown);
        canvas.addEventListener("keyup", this.onKeyUp);
        this.focusDomainHost.addEventListener("focusin", this.onFocusDomainHostFocusIn);
        this.syncOverlayListener();
        this.inputProxy = new _textInputProxy__WEBPACK_IMPORTED_MODULE_2__.TextInputProxy({
            container: canvas.parentElement ?? document.body,
            canvas,
            textInput: (text) => {
                this.onInput();
                return this.mainSm.textInput(text);
            },
            // Proxy keystrokes go through the same handlers as the canvas.
            onKeyDown: this.onKeyDown,
            onKeyUp: this.onKeyUp,
            onCopy: this.onCopy,
            onBlur: (relatedTarget) => this.handleProxyBlur(relatedTarget),
        });
    }
    isTextInputSessionActive() {
        return this.textInputSessionActive;
    }
    /** Session active and the proxy holds DOM focus. */
    isEditingHostFocused() {
        return this.textInputSessionActive && this.inputProxy.hasDomFocus();
    }
    /** @param focusProxy move DOM focus to the proxy; false leaves it where it is. */
    beginTextInputSession(focusProxy) {
        this.textInputSessionActive = true;
        this.focusSessionState = FocusSessionState.RiveFocused;
        if (focusProxy)
            this.inputProxy.focus();
    }
    /** @param fromBlur focus is already leaving; don't park it on the canvas. */
    endTextInputSession(fromBlur = false) {
        if (!this.textInputSessionActive)
            return;
        this.textInputSessionActive = false;
        this.inputProxy.endSession();
        if (fromBlur || !this.inputProxy.hasDomFocus())
            return;
        // Nothing took DOM focus from the proxy (e.g. semantics is off). Park it on the
        // canvas so keys keep reaching Rive; onCanvasFocus ignores focus from the input proxy.
        this.canvas.focus({ preventScroll: true });
    }
    /** Must run synchronously in the pointer gesture or mobile keyboards won't open. */
    summonForPointer() {
        if (this.textInputSessionActive)
            this.inputProxy.focus();
        else
            this.beginTextInputSession(true);
    }
    /** The text-input proxy, for the semantics layer to decorate while editing. */
    get editingHost() {
        return this.inputProxy;
    }
    handleProxyBlur(relatedTarget) {
        this.onInput();
        // Teardown already in progress (endTextInputSession blurred the proxy).
        if (!this.textInputSessionActive)
            return;
        // Still in Rive or the document blurred: keep the session (pollFocusState tears down).
        if (this.blurStaysWithRive(relatedTarget))
            return;
        // Blurred out of Rive entirely: release C++ focus and end the session.
        this.mainSm.clearFocus();
        this.endTextInputSession(true);
        this.focusSessionState = FocusSessionState.NotFocused;
    }
    /**
     * Set the FocusSessionState. Useful for invoking a Rive "blur" without actually blurring from the <canvas>. This
     * helps put the DOM focus state on the canvas rather than the <body>, so the user doesn't lose the spot in page navigation
     *
     * @param state FocusSessionState enum
     */
    setFocusSessionState(state) {
        this.focusSessionState = state;
    }
    /**
     * Called by pollFocusState on the Rive instance when it observes hasFocus=true. Rive acquired
     * focus internally (e.g. via a listener action or state transition) without a DOM focus event,
     * so mark the session RiveFocused. This cannot resurrect a session that a DOM blur ended,
     * because onCanvasBlur clears Rive's focus alongside it.
     */
    notifyRiveFocused() {
        this.focusSessionState = FocusSessionState.RiveFocused;
    }
    /** Blur into the focus domain, or the whole document losing focus (tab/window switch). */
    blurStaysWithRive(relatedTarget) {
        return (this.isInFocusDomain(relatedTarget) ||
            (relatedTarget === null && !document.hasFocus()));
    }
    /** Arrow keys map to directional focus; anything else is not a focus move. */
    focusInDirection(key) {
        switch (key) {
            case _keyMap__WEBPACK_IMPORTED_MODULE_0__.Key.left:
                return this.mainSm.focusLeft();
            case _keyMap__WEBPACK_IMPORTED_MODULE_0__.Key.right:
                return this.mainSm.focusRight();
            case _keyMap__WEBPACK_IMPORTED_MODULE_0__.Key.up:
                return this.mainSm.focusUp();
            case _keyMap__WEBPACK_IMPORTED_MODULE_0__.Key.down:
                return this.mainSm.focusDown();
            default:
                return false;
        }
    }
    /**
     * Determine if Rive should handle keyboard input. If session state is `NotFocused` - no.
     * DOM focus stays parked on the canvas after Rive releases focus internally, and that Tab
     * has to reach the page rather than re-enter the tree.
     *
     * Otherwise, the event still has to belong to Rive:
     * 1. If the current DOM focus is in Rive domain (canvas or semantic overlay)
     * 2. If the target for the key input is for the semantic overlay, or the canvas
     */
    shouldRiveHandleKeyEvent(event) {
        if (this.focusSessionState === FocusSessionState.NotFocused)
            return false;
        const inFocusDomain = this.isInFocusDomain(document.activeElement) ||
            this.isInOverlay(event.target);
        const eventOnCanvas = event.target === this.canvas;
        return inFocusDomain || this.canvasHasFocus || eventOnCanvas;
    }
    /** DOM that counts as inside Rive for focus: canvas, overlay subtree, text-input proxy. */
    isInFocusDomain(target) {
        if (target === this.canvas)
            return true;
        if (this.inputProxy.owns(target))
            return true;
        return this.isInOverlay(target);
    }
    /** Overlay only (excludes the canvas) — the accessibility overlay subtree. */
    isInOverlay(target) {
        if (!(target instanceof Node))
            return false;
        return this.getOverlayElement?.()?.contains(target) ?? false;
    }
    syncOverlayListener() {
        const nextOverlayElement = this.getOverlayElement?.() ?? null;
        if (nextOverlayElement === this.currentOverlayElement)
            return;
        this.currentOverlayElement?.removeEventListener("focusin", this.onOverlayFocusIn);
        this.currentOverlayElement?.removeEventListener("keydown", this.onKeyDown);
        this.currentOverlayElement?.removeEventListener("keyup", this.onKeyUp);
        this.currentOverlayElement = nextOverlayElement;
        this.currentOverlayElement?.addEventListener("focusin", this.onOverlayFocusIn);
        // Bubble phase, so a semantic widget's own key handler runs first and can claim
        // the key via claimKeyEvent (see onKeyDown).
        this.currentOverlayElement?.addEventListener("keydown", this.onKeyDown);
        this.currentOverlayElement?.addEventListener("keyup", this.onKeyUp);
    }
    /**
     * Whether the canvas currently matches :focus-visible — the browser's heuristic for keyboard-
     * (vs pointer-) driven focus. For older browser versions that don't support this selector, return false
     * so that we don't incorrectly assume pointer vs keyboard focus. Next tab would enter the focus tree in those edge cases.
     */
    isKeyboardDrivenFocus() {
        try {
            return this.canvas.matches(":focus-visible");
        }
        catch {
            return false;
        }
    }
    cameFromBeforeCanvas(from) {
        if (!from)
            return true;
        const position = this.canvas.compareDocumentPosition(from);
        if (position & Node.DOCUMENT_POSITION_PRECEDING)
            return true;
        if (position & Node.DOCUMENT_POSITION_FOLLOWING)
            return false;
        return true;
    }
    cleanup() {
        this.canvas.removeEventListener("focus", this.onCanvasFocus);
        this.canvas.removeEventListener("blur", this.onCanvasBlur);
        this.canvas.removeEventListener("keydown", this.onKeyDown);
        this.canvas.removeEventListener("keyup", this.onKeyUp);
        this.claimedKeyCodes.clear();
        this.focusDomainHost.removeEventListener("focusin", this.onFocusDomainHostFocusIn);
        this.currentOverlayElement?.removeEventListener("focusin", this.onOverlayFocusIn);
        this.currentOverlayElement?.removeEventListener("keydown", this.onKeyDown);
        this.currentOverlayElement?.removeEventListener("keyup", this.onKeyUp);
        // Removing a focused element drops focus to <body> with no blur; park on the canvas.
        if (this.inputProxy.hasDomFocus()) {
            this.canvas.focus({ preventScroll: true });
        }
        this.inputProxy.cleanup();
        this.textInputSessionActive = false;
    }
}


/***/ }),
/* 19 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Key: () => (/* binding */ Key),
/* harmony export */   KeyModifiers: () => (/* binding */ KeyModifiers),
/* harmony export */   keyboardEventToRiveKey: () => (/* binding */ keyboardEventToRiveKey),
/* harmony export */   modifiersFromEvent: () => (/* binding */ modifiersFromEvent)
/* harmony export */ });
/*
 * Maps DOM keyboard events to the GLFW-style key codes and modifier bitmask
 * that StateMachineInstance.keyInput() expects. Values mirror `enum class Key`
 * and `enum class KeyModifiers` in rive-runtime focusable.hpp;
 * they are stable GLFW codes, so they live here as constants instead of an
 * embind enum.
 */
const Key = {
    space: 32,
    apostrophe: 39, // '
    comma: 44, // ,
    minus: 45, // -
    period: 46, // .
    slash: 47, // /
    key0: 48,
    key1: 49,
    key2: 50,
    key3: 51,
    key4: 52,
    key5: 53,
    key6: 54,
    key7: 55,
    key8: 56,
    key9: 57,
    semicolon: 59, // ;
    equal: 61, // =
    a: 65,
    b: 66,
    c: 67,
    d: 68,
    e: 69,
    f: 70,
    g: 71,
    h: 72,
    i: 73,
    j: 74,
    k: 75,
    l: 76,
    m: 77,
    n: 78,
    o: 79,
    p: 80,
    q: 81,
    r: 82,
    s: 83,
    t: 84,
    u: 85,
    v: 86,
    w: 87,
    x: 88,
    y: 89,
    z: 90,
    leftBracket: 91, // [
    backslash: 92, // \
    rightBracket: 93, // ]
    graveAccent: 96, // `
    world1: 161, // non-US #1
    world2: 162, // non-US #2
    escape: 256,
    enter: 257,
    tab: 258,
    backspace: 259,
    insert: 260,
    deleteKey: 261,
    right: 262,
    left: 263,
    down: 264,
    up: 265,
    pageUp: 266,
    pageDown: 267,
    home: 268,
    end: 269,
    capsLock: 280,
    scrollLock: 281,
    numLock: 282,
    printScreen: 283,
    pause: 284,
    f1: 290,
    f2: 291,
    f3: 292,
    f4: 293,
    f5: 294,
    f6: 295,
    f7: 296,
    f8: 297,
    f9: 298,
    f10: 299,
    f11: 300,
    f12: 301,
    f13: 302,
    f14: 303,
    f15: 304,
    f16: 305,
    f17: 306,
    f18: 307,
    f19: 308,
    f20: 309,
    f21: 310,
    f22: 311,
    f23: 312,
    f24: 313,
    f25: 314,
    kp0: 320,
    kp1: 321,
    kp2: 322,
    kp3: 323,
    kp4: 324,
    kp5: 325,
    kp6: 326,
    kp7: 327,
    kp8: 328,
    kp9: 329,
    kpDecimal: 330,
    kpDivide: 331,
    kpMultiply: 332,
    kpSubtract: 333,
    kpAdd: 334,
    kpEnter: 335,
    kpEqual: 336,
    leftShift: 340,
    leftControl: 341,
    leftAlt: 342,
    leftSuper: 343,
    rightShift: 344,
    rightControl: 345,
    rightAlt: 346,
    rightSuper: 347,
    menu: 348,
};
const KeyModifiers = {
    none: 0,
    shift: 1 << 0,
    ctrl: 1 << 1,
    alt: 1 << 2,
    meta: 1 << 3,
};
// Physical key (KeyboardEvent.code) to Rive key, by US-QWERTY position.
const CODE_TO_KEY = {
    // Modifiers are keys too (the editor sends them), and are also in the bitmask.
    ShiftLeft: Key.leftShift,
    ShiftRight: Key.rightShift,
    ControlLeft: Key.leftControl,
    ControlRight: Key.rightControl,
    AltLeft: Key.leftAlt,
    AltRight: Key.rightAlt,
    MetaLeft: Key.leftSuper,
    MetaRight: Key.rightSuper,
    KeyA: Key.a,
    KeyB: Key.b,
    KeyC: Key.c,
    KeyD: Key.d,
    KeyE: Key.e,
    KeyF: Key.f,
    KeyG: Key.g,
    KeyH: Key.h,
    KeyI: Key.i,
    KeyJ: Key.j,
    KeyK: Key.k,
    KeyL: Key.l,
    KeyM: Key.m,
    KeyN: Key.n,
    KeyO: Key.o,
    KeyP: Key.p,
    KeyQ: Key.q,
    KeyR: Key.r,
    KeyS: Key.s,
    KeyT: Key.t,
    KeyU: Key.u,
    KeyV: Key.v,
    KeyW: Key.w,
    KeyX: Key.x,
    KeyY: Key.y,
    KeyZ: Key.z,
    Digit0: Key.key0,
    Digit1: Key.key1,
    Digit2: Key.key2,
    Digit3: Key.key3,
    Digit4: Key.key4,
    Digit5: Key.key5,
    Digit6: Key.key6,
    Digit7: Key.key7,
    Digit8: Key.key8,
    Digit9: Key.key9,
    Numpad0: Key.kp0,
    Numpad1: Key.kp1,
    Numpad2: Key.kp2,
    Numpad3: Key.kp3,
    Numpad4: Key.kp4,
    Numpad5: Key.kp5,
    Numpad6: Key.kp6,
    Numpad7: Key.kp7,
    Numpad8: Key.kp8,
    Numpad9: Key.kp9,
    NumpadDecimal: Key.kpDecimal,
    NumpadDivide: Key.kpDivide,
    NumpadMultiply: Key.kpMultiply,
    NumpadSubtract: Key.kpSubtract,
    NumpadAdd: Key.kpAdd,
    NumpadEnter: Key.kpEnter,
    NumpadEqual: Key.kpEqual,
    Minus: Key.minus,
    Equal: Key.equal,
    BracketLeft: Key.leftBracket,
    BracketRight: Key.rightBracket,
    Backslash: Key.backslash,
    Semicolon: Key.semicolon,
    Quote: Key.apostrophe,
    Backquote: Key.graveAccent,
    Comma: Key.comma,
    Period: Key.period,
    Slash: Key.slash,
    IntlBackslash: Key.world1,
    IntlRo: Key.world2,
    Space: Key.space,
    Enter: Key.enter,
    Tab: Key.tab,
    Backspace: Key.backspace,
    Insert: Key.insert,
    Delete: Key.deleteKey,
    Escape: Key.escape,
    ArrowRight: Key.right,
    ArrowLeft: Key.left,
    ArrowDown: Key.down,
    ArrowUp: Key.up,
    PageUp: Key.pageUp,
    PageDown: Key.pageDown,
    Home: Key.home,
    End: Key.end,
    CapsLock: Key.capsLock,
    ScrollLock: Key.scrollLock,
    NumLock: Key.numLock,
    PrintScreen: Key.printScreen,
    Pause: Key.pause,
    ContextMenu: Key.menu,
    F1: Key.f1,
    F2: Key.f2,
    F3: Key.f3,
    F4: Key.f4,
    F5: Key.f5,
    F6: Key.f6,
    F7: Key.f7,
    F8: Key.f8,
    F9: Key.f9,
    F10: Key.f10,
    F11: Key.f11,
    F12: Key.f12,
    F13: Key.f13,
    F14: Key.f14,
    F15: Key.f15,
    F16: Key.f16,
    F17: Key.f17,
    F18: Key.f18,
    F19: Key.f19,
    F20: Key.f20,
    F21: Key.f21,
    F22: Key.f22,
    F23: Key.f23,
    F24: Key.f24,
    F25: Key.f25,
};
// Unshifted characters (event.key, lowercased) that name a Rive key.
const CHAR_TO_KEY = (() => {
    const map = {
        " ": Key.space,
        "'": Key.apostrophe,
        ",": Key.comma,
        "-": Key.minus,
        ".": Key.period,
        "/": Key.slash,
        ";": Key.semicolon,
        "=": Key.equal,
        "[": Key.leftBracket,
        "\\": Key.backslash,
        "]": Key.rightBracket,
        "`": Key.graveAccent,
    };
    for (let c = 0; c < 26; c++)
        map[String.fromCharCode(97 + c)] = Key.a + c;
    for (let d = 0; d <= 9; d++)
        map[String(d)] = Key.key0 + d;
    return map;
})();
// Non-printable event.key values; each shares its name with its code.
const NAMED_KEYS = new Set([
    "Enter",
    "Tab",
    "Backspace",
    "Insert",
    "Delete",
    "Escape",
    "ArrowRight",
    "ArrowLeft",
    "ArrowDown",
    "ArrowUp",
    "PageUp",
    "PageDown",
    "Home",
    "End",
    "CapsLock",
    "ScrollLock",
    "NumLock",
    "PrintScreen",
    "Pause",
    "ContextMenu",
    ...Array.from({ length: 25 }, (_, i) => `F${i + 1}`),
]);
/**
 * Maps a KeyboardEvent to a Rive key, or null if Rive has no equivalent.
 *
 * Resolves the logical key: what the user's layout labels the key, ignoring
 * Shift, so a listener on "A" fires on AZERTY's A too. `event.key` is preferred;
 * `event.code` is the fallback when `key` isn't a plain unshifted character
 * (shifted symbols, Option/AltGr output, non-Latin letters, dead keys).
 * Digit-row and numpad keys skip the character lookup so AZERTY's digit row
 * still reports digits and numpad digits stay distinct from the digit row.
 */
function keyboardEventToRiveKey(event) {
    const { code, key } = event;
    if (NAMED_KEYS.has(key)) {
        // NumpadEnter reports key "Enter"; keep it distinct.
        return code === "NumpadEnter" ? Key.kpEnter : CODE_TO_KEY[key] ?? null;
    }
    if (!code.startsWith("Digit") && !code.startsWith("Numpad") && key) {
        const fromChar = CHAR_TO_KEY[key.toLowerCase()];
        if (fromChar !== undefined)
            return fromChar;
    }
    return CODE_TO_KEY[code] ?? null;
}
function modifiersFromEvent(event) {
    let modifiers = KeyModifiers.none;
    if (event.shiftKey)
        modifiers |= KeyModifiers.shift;
    if (event.ctrlKey)
        modifiers |= KeyModifiers.ctrl;
    if (event.altKey)
        modifiers |= KeyModifiers.alt;
    if (event.metaKey)
        modifiers |= KeyModifiers.meta;
    return modifiers;
}


/***/ }),
/* 20 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   TextInputProxy: () => (/* binding */ TextInputProxy)
/* harmony export */ });
/* harmony import */ var _canvasOffset__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(14);

// 16px: the smallest font size at which iOS Safari doesn't zoom on focus
const FONT_SIZE_PX = 16;
/** Capture-critical attributes decorate() must not touch. */
const PROTECTED_ATTRS = new Set([
    "type",
    "value",
    "style",
    "tabindex",
    "autocapitalize",
    "autocomplete",
    "autocorrect",
    "spellcheck",
]);
/**
 * Invisible per-instance <input> capturing IME/dead-key/paste text; focusable inside a
 * gesture to raise mobile keyboards. Always empty: C++ owns value and caret. Decorated
 * for AT only while it holds DOM focus.
 */
class TextInputProxy {
    constructor(params) {
        // True between compositionstart/compositionend; we never commit mid-composition.
        this.composing = false;
        // Names set by decorate(), removed by resetDecoration().
        this.decoratedKeys = new Set();
        // Last written left/top, to skip no-op style writes.
        this.lastLeft = NaN;
        this.lastTop = NaN;
        /** Re-sync before input: the canvas may have scrolled since the session began. */
        this.reposition = () => this.positionOverCanvas();
        this.onCompositionStart = () => {
            this.composing = true;
        };
        this.onCompositionEnd = () => {
            this.composing = false;
            // The composed text is now committed in element.value; forward it here. A
            // trailing `input` event (order varies by browser) then sees an empty field.
            this.commit();
        };
        this.onInput = () => {
            if (this.composing)
                return;
            this.commit();
        };
        // An <input type=text> strips line breaks from its value, so forward the clipboard
        // text directly. Core's single-line fields strip them themselves.
        this.onPaste = (event) => {
            const text = event.clipboardData?.getData("text/plain");
            if (!text)
                return;
            event.preventDefault();
            this.params.textInput(text.replace(/\r\n?/g, "\n"));
        };
        this.onBlur = (event) => {
            this.params.onBlur(event.relatedTarget);
        };
        this.params = params;
        this.element = this.createElement();
        this.positionOverCanvas();
        // Order vs. the overlay is unspecified; fine, Tab release starts from the canvas.
        this.params.container.appendChild(this.element);
    }
    // Registered first so it runs before the key handler inserts or moves the caret.
    listeners() {
        return [
            ["keydown", this.reposition],
            ["beforeinput", this.reposition],
            ["keydown", this.params.onKeyDown],
            ["keyup", this.params.onKeyUp],
            ["input", this.onInput],
            ["compositionstart", this.onCompositionStart],
            ["compositionend", this.onCompositionEnd],
            ["paste", this.onPaste],
            ["copy", this.params.onCopy],
            ["blur", this.onBlur],
        ];
    }
    createElement() {
        const el = document.createElement("input");
        el.type = "text";
        // Focusable but never in native tab order (Rive drives traversal synthetically),
        // and invisible without display:none (which would forbid focus).
        el.tabIndex = -1;
        el.setAttribute("aria-hidden", "true");
        // Always empty, so autocapitalize/autocorrect would misfire.
        el.setAttribute("autocapitalize", "off");
        el.setAttribute("autocomplete", "off");
        el.setAttribute("autocorrect", "off");
        el.spellcheck = false;
        // Over the canvas (not display:none) so iOS doesn't scroll-jump on keyboard open.
        // font-size must stay 16px or iOS Safari zooms on focus.
        el.style.cssText =
            "position:absolute;width:1px;height:1px;padding:0;margin:0;border:0;" +
                "outline:none;opacity:0;background:transparent;color:transparent;" +
                "caret-color:transparent;overflow:hidden;resize:none;z-index:0;" +
                // Focused programmatically only; must not swallow clicks
                "pointer-events:none;" +
                `font-size:${FONT_SIZE_PX}px;line-height:1;`;
        for (const [type, listener] of this.listeners())
            el.addEventListener(type, listener);
        return el;
    }
    positionOverCanvas() {
        // Track the canvas (browsers scroll to the caret); clamp on-screen, one caret line box
        // (FONT_SIZE_PX) from the far edges, or the root scrolls to reveal it.
        let { top, left } = (0,_canvasOffset__WEBPACK_IMPORTED_MODULE_0__.canvasOffset)(this.params.canvas);
        if (window.innerHeight > 0) {
            const r = this.params.canvas.getBoundingClientRect();
            top += clamp(r.top, 0, window.innerHeight - FONT_SIZE_PX) - r.top;
            left += clamp(r.left, 0, window.innerWidth - FONT_SIZE_PX) - r.left;
        }
        if (left !== this.lastLeft) {
            this.element.style.left = `${left}px`;
            this.lastLeft = left;
        }
        if (top !== this.lastTop) {
            this.element.style.top = `${top}px`;
            this.lastTop = top;
        }
    }
    /**
     * Forward the field's text to Rive and clear it.
     *
     * TODO: iOS won't autorepeat Backspace in an empty field (needs a text mirror).
     * */
    commit() {
        const text = this.element.value;
        if (!text)
            return;
        this.element.value = "";
        this.params.textInput(text);
    }
    /** Clear any transient value and decoration. Does not blur the element. */
    endSession() {
        this.element.value = "";
        // Browsers fire compositionend on blur, but a stuck flag would drop every
        // keystroke of the next session.
        this.composing = false;
        // Also covers blur-out, which bypasses the overlay.
        this.resetDecoration();
    }
    /** Must be called synchronously inside a gesture on iOS to raise the keyboard. */
    focus() {
        // Reposition first: iOS scrolls the focused input into view when the keyboard opens.
        this.positionOverCanvas();
        this.element.focus({ preventScroll: true });
    }
    hasDomFocus() {
        return document.activeElement === this.element;
    }
    owns(target) {
        return target === this.element;
    }
    /** See EditingHost.decorate. */
    decorate(attrs) {
        // aria-hidden outranks every attribute set below, so it must come off before this
        // element can stand in as the accessible element for the focused node.
        this.element.removeAttribute("aria-hidden");
        for (const [name, value] of Object.entries(attrs)) {
            // Never override capture attrs.
            if (PROTECTED_ATTRS.has(name.toLowerCase()))
                continue;
            if (value === null) {
                this.element.removeAttribute(name);
                this.decoratedKeys.delete(name);
            }
            else {
                // Skip no-op writes: setting an attribute to the value it already has still
                // emits a mutation, and assistive tech is focused on this element mid-edit.
                if (this.element.getAttribute(name) !== value) {
                    this.element.setAttribute(name, value);
                }
                this.decoratedKeys.add(name);
            }
        }
    }
    /**
     * type=password for obscured fields so AT doesn't echo keys.
     * TODO: source "type" from Core, not semantics.
     */
    setSecure(secure) {
        const type = secure ? "password" : "text";
        if (this.element.type !== type)
            this.element.type = type;
    }
    /** Drop all decoration and return to the AT-invisible baseline. */
    resetDecoration() {
        this.setSecure(false);
        this.decoratedKeys.forEach((name) => this.element.removeAttribute(name));
        this.decoratedKeys.clear();
        this.element.setAttribute("aria-hidden", "true");
    }
    cleanup() {
        for (const [type, listener] of this.listeners()) {
            this.element.removeEventListener(type, listener);
        }
        this.element.remove();
    }
}
function clamp(v, min, max) {
    return Math.min(Math.max(v, min), Math.max(min, max));
}


/***/ }),
/* 21 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   GamepadInteractions: () => (/* binding */ GamepadInteractions)
/* harmony export */ });
/* harmony import */ var _gamepadBatchEncoder__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(22);

// Standard mapping: 17 buttons, 4 stick axes, plus triggers mirrored onto axes 4/5.
const STANDARD_BUTTON_COUNT = 17;
const STANDARD_STICK_AXIS_COUNT = 4;
const LEFT_TRIGGER_BUTTON = 6;
const RIGHT_TRIGGER_BUTTON = 7;
// Consecutive rejected batches before giving up on a state machine.
const MAX_SUBMIT_FAILURES = 3;
function zeros(n) {
    const out = [];
    for (let i = 0; i < n; i++) {
        out.push(0);
    }
    return out;
}
function restState(pad) {
    return {
        deviceId: pad.deviceId,
        mapping: pad.mapping,
        buttons: zeros(pad.buttons.length),
        axes: zeros(pad.axes.length),
    };
}
function readNavigatorGamepads() {
    if (typeof navigator === "undefined" || !navigator.getGamepads) {
        return [];
    }
    try {
        return Array.prototype.slice.call(navigator.getGamepads());
    }
    catch {
        // Permissions-Policy or insecure-origin SecurityError.
        return [];
    }
}
function readButtons(pad, count) {
    const buttons = [];
    for (let i = 0; i < count; i++) {
        buttons.push(pad.buttons[i] ? pad.buttons[i].value : 0);
    }
    return buttons;
}
function toPadState(deviceId, pad) {
    if (pad.mapping !== "standard") {
        // Unknown layout: sent as reported, up to the core's caps.
        return {
            deviceId,
            mapping: _gamepadBatchEncoder__WEBPACK_IMPORTED_MODULE_0__.GamepadMappingKind.Unknown,
            buttons: readButtons(pad, Math.min(pad.buttons.length, _gamepadBatchEncoder__WEBPACK_IMPORTED_MODULE_0__.GAMEPAD_MAX_BUTTONS)),
            axes: pad.axes.slice(0, _gamepadBatchEncoder__WEBPACK_IMPORTED_MODULE_0__.GAMEPAD_MAX_AXES),
        };
    }
    const buttons = readButtons(pad, STANDARD_BUTTON_COUNT);
    const axes = [];
    for (let i = 0; i < STANDARD_STICK_AXIS_COUNT; i++) {
        axes.push(pad.axes[i] ?? 0);
    }
    axes.push(buttons[LEFT_TRIGGER_BUTTON], buttons[RIGHT_TRIGGER_BUTTON]);
    return { deviceId, mapping: _gamepadBatchEncoder__WEBPACK_IMPORTED_MODULE_0__.GamepadMappingKind.Standard, buttons, axes };
}
/**
 * Page-wide gamepad reader shared by every Rive instance: one `getGamepads()` per frame,
 * device ids allocated once (monotonic from 1, never reused), and a single window listener.
 */
class GamepadSource {
    constructor() {
        // One per subscribed instance; the window listener lives while any remain.
        this.connectListeners = new Set();
        this.hasPads = false;
        this.nextDeviceId = 1;
        this.slots = {};
        this.cachedTime = NaN;
        this.cached = [];
        this.onConnected = () => {
            this.hasPads = true;
            this.connectListeners.forEach((listener) => listener());
        };
    }
    subscribe(onConnected) {
        this.connectListeners.add(onConnected);
        if (this.connectListeners.size > 1 || typeof window === "undefined") {
            return;
        }
        window.addEventListener("gamepadconnected", this.onConnected);
        // The event doesn't re-fire for pads exposed before we started listening.
        this.hasPads = readNavigatorGamepads().some((pad) => !!pad);
    }
    unsubscribe(onConnected) {
        this.connectListeners.delete(onConnected);
        if (this.connectListeners.size > 0 || typeof window === "undefined") {
            return;
        }
        window.removeEventListener("gamepadconnected", this.onConnected);
        this.hasPads = false;
        this.cachedTime = NaN;
        this.cached = [];
    }
    /** A pad was connected at the last read, or has connected since. */
    get hasConnectedPads() {
        return this.hasPads;
    }
    /** Current pads; cached per rAF timestamp so instances share one read. */
    read(time) {
        if (!this.hasPads) {
            return [];
        }
        if (time === this.cachedTime) {
            return this.cached;
        }
        const pads = [];
        // Rebuilt each read so emptied slots drop out.
        const slots = {};
        const gamepads = readNavigatorGamepads();
        for (let i = 0; i < gamepads.length; i++) {
            const pad = gamepads[i];
            if (!pad || !pad.connected) {
                continue;
            }
            const prev = this.slots[pad.index];
            const slot = prev && prev.id === pad.id
                ? prev
                : { deviceId: this.nextDeviceId++, id: pad.id };
            slots[pad.index] = slot;
            pads.push(toPadState(slot.deviceId, pad));
        }
        this.slots = slots;
        this.hasPads = pads.length > 0;
        this.cachedTime = time;
        this.cached = pads;
        return pads;
    }
}
const gamepadSource = new GamepadSource();
/**
 * Per-Rive-instance gamepad bridge driving a single state machine. Tracks what that state
 * machine has been sent and submits only the difference, so after a pause it catches up
 * without duplicate connected events.
 */
class GamepadInteractions {
    constructor(params) {
        this.params = params;
        this.encoder = new _gamepadBatchEncoder__WEBPACK_IMPORTED_MODULE_0__.GamepadBatchEncoder();
        // deviceId -> values last sent to `stateMachine`.
        this.lastSentPads = new Map();
        this.submitFailures = 0;
        gamepadSource.subscribe(params.onPadConnected);
    }
    /** Whether pads need reading each frame: one is connected, or one still has to be disconnected. */
    get isPolling() {
        return (this.submitFailures < MAX_SUBMIT_FAILURES &&
            (gamepadSource.hasConnectedPads || this.lastSentPads.size > 0));
    }
    /**
     * Poll, diff and submit one batch. Call once per frame before advancing.
     * @returns true when a batch was sent to the state machine
     */
    handleGamepadInputs(time, stateMachine) {
        if (!stateMachine) {
            return false;
        }
        if (stateMachine !== this.stateMachine) {
            // A new state machine knows no devices yet; resend connected records.
            this.stateMachine = stateMachine;
            this.lastSentPads.clear();
            this.submitFailures = 0;
        }
        if (!this.isPolling) {
            return false;
        }
        let pads = gamepadSource.read(time);
        if (this.params.requireFocus && !this.params.isFocusWithin()) {
            // Keep devices connected but release everything they hold.
            pads = pads.map(restState);
        }
        this.encoder.begin();
        this.encodeDiff(pads);
        if (this.encoder.isEmpty) {
            return false;
        }
        if (stateMachine.submitGamepadsFromBuffer(this.encoder.end())) {
            this.submitFailures = 0;
            return true;
        }
        // The core stops at the first bad record, so resend connected records next
        // frame rather than updates for devices it may never have seen.
        this.lastSentPads.clear();
        if (++this.submitFailures >= MAX_SUBMIT_FAILURES) {
            console.error("[Rive] Gamepad input was rejected by the state machine " +
                `${MAX_SUBMIT_FAILURES} times in a row; gamepad input is disabled for it.`);
        }
        return false;
    }
    dispose() {
        this.stateMachine = undefined;
        this.lastSentPads.clear();
        gamepadSource.unsubscribe(this.params.onPadConnected);
    }
    /** Writes records that bring `lastSentPads` up to `pads`, updating it as it goes. */
    encodeDiff(pads) {
        const present = {};
        for (let i = 0; i < pads.length; i++) {
            const pad = pads[i];
            present[pad.deviceId] = true;
            let prev = this.lastSentPads.get(pad.deviceId);
            if (!prev) {
                // Connect at rest so inputs already held fire as updates.
                prev = restState(pad);
                this.encoder.connected(pad.deviceId, pad.mapping, prev.buttons, prev.axes);
                this.lastSentPads.set(pad.deviceId, prev);
            }
            this.encodeChanges(pad.deviceId, _gamepadBatchEncoder__WEBPACK_IMPORTED_MODULE_0__.GamepadChangeKind.Button, prev.buttons, pad.buttons);
            this.encodeChanges(pad.deviceId, _gamepadBatchEncoder__WEBPACK_IMPORTED_MODULE_0__.GamepadChangeKind.Axis, prev.axes, pad.axes);
        }
        this.lastSentPads.forEach((_, deviceId) => {
            if (!present[deviceId]) {
                this.encoder.disconnected(deviceId);
                this.lastSentPads.delete(deviceId);
            }
        });
    }
    encodeChanges(deviceId, kind, prev, next) {
        for (let i = 0; i < next.length; i++) {
            const value = next[i];
            if (value !== prev[i]) {
                this.encoder.update(deviceId, kind, i, value);
                prev[i] = value;
            }
        }
    }
}


/***/ }),
/* 22 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   GAMEPAD_BATCH_VERSION: () => (/* binding */ GAMEPAD_BATCH_VERSION),
/* harmony export */   GAMEPAD_MAX_AXES: () => (/* binding */ GAMEPAD_MAX_AXES),
/* harmony export */   GAMEPAD_MAX_BUTTONS: () => (/* binding */ GAMEPAD_MAX_BUTTONS),
/* harmony export */   GamepadBatchEncoder: () => (/* binding */ GamepadBatchEncoder),
/* harmony export */   GamepadChangeKind: () => (/* binding */ GamepadChangeKind),
/* harmony export */   GamepadMappingKind: () => (/* binding */ GamepadMappingKind),
/* harmony export */   GamepadRecordType: () => (/* binding */ GamepadRecordType)
/* harmony export */ });
/** Must match `rive::kGamepadBatchWireVersion` (runtime/include/rive/input/gamepad_batch.hpp). */
const GAMEPAD_BATCH_VERSION = 2;
const GAMEPAD_MAX_BUTTONS = 32;
const GAMEPAD_MAX_AXES = 16;
// Byte sizes of the wire fields/records.
const VERSION_SIZE = 4; // u32
const VALUE_SIZE = 4; // f32 button/axis value
// type(1) + deviceId(4) + mapping(1) + nButtons(1) + nAxes(1) + padding(1); values follow
const CONNECTED_HEADER_SIZE = 9;
// type(1) + deviceId(4) + nChanges(1) + kind(1) + index(1) + value(4)
// Always 12B because we send one change per event, but we could revisit to send larger updates.
const UPDATE_RECORD_SIZE = 12;
// type(1) + deviceId(4)
const DISCONNECTED_RECORD_SIZE = 5;
/** C++ `rive::GamepadRecordType`. */
var GamepadRecordType;
(function (GamepadRecordType) {
    GamepadRecordType[GamepadRecordType["Connected"] = 0] = "Connected";
    GamepadRecordType[GamepadRecordType["Update"] = 1] = "Update";
    GamepadRecordType[GamepadRecordType["Disconnected"] = 2] = "Disconnected";
})(GamepadRecordType || (GamepadRecordType = {}));
/** C++ `rive::GamepadInputChangeKind`. */
var GamepadChangeKind;
(function (GamepadChangeKind) {
    GamepadChangeKind[GamepadChangeKind["Button"] = 0] = "Button";
    GamepadChangeKind[GamepadChangeKind["Axis"] = 1] = "Axis";
})(GamepadChangeKind || (GamepadChangeKind = {}));
/** C++ `rive::GamepadMappingKind`. */
var GamepadMappingKind;
(function (GamepadMappingKind) {
    GamepadMappingKind[GamepadMappingKind["Standard"] = 0] = "Standard";
    GamepadMappingKind[GamepadMappingKind["Unknown"] = 1] = "Unknown";
})(GamepadMappingKind || (GamepadMappingKind = {}));
/**
 * Builds buffer to send to the state machine for gamepad input connection/updates/disconnect.
 *
 * Each `update` record carries a single change: the core
 * applies and dispatches records in order, so N single-change records in one batch behave like
 * N separate submits.
 *
 * `end()` returns a view into a reused scratch buffer, valid until the next `begin()`.
 */
class GamepadBatchEncoder {
    constructor(initialCapacity = 256) {
        this.offset = 0;
        this.buffer = new ArrayBuffer(initialCapacity);
        this.view = new DataView(this.buffer);
        this.bytes = new Uint8Array(this.buffer);
    }
    begin() {
        this.offset = 0;
        this.ensure(VERSION_SIZE);
        this.writeU32(GAMEPAD_BATCH_VERSION);
    }
    /** True when no records were written since `begin()`. */
    get isEmpty() {
        return this.offset <= VERSION_SIZE;
    }
    /** Set up buffer size/initialized values for a connected device */
    connected(deviceId, mapping, buttonValues, axes) {
        const nButtons = Math.min(buttonValues.length, GAMEPAD_MAX_BUTTONS);
        const nAxes = Math.min(axes.length, GAMEPAD_MAX_AXES);
        this.ensure(CONNECTED_HEADER_SIZE + (nButtons + nAxes) * VALUE_SIZE);
        this.writeU8(GamepadRecordType.Connected);
        this.writeI32(deviceId);
        this.writeU8(mapping);
        this.writeU8(nButtons);
        this.writeU8(nAxes);
        this.writeU8(0); // padding
        for (let i = 0; i < nButtons; i++) {
            this.writeF32(buttonValues[i]);
        }
        for (let i = 0; i < nAxes; i++) {
            this.writeF32(axes[i]);
        }
    }
    /**  */
    update(deviceId, kind, index, value) {
        this.ensure(UPDATE_RECORD_SIZE);
        this.writeU8(GamepadRecordType.Update);
        this.writeI32(deviceId);
        this.writeU8(1); // one change per record
        this.writeU8(kind);
        this.writeU8(index);
        this.writeF32(value);
    }
    disconnected(deviceId) {
        this.ensure(DISCONNECTED_RECORD_SIZE);
        this.writeU8(GamepadRecordType.Disconnected);
        this.writeI32(deviceId);
    }
    end() {
        return this.bytes.subarray(0, this.offset);
    }
    /** ---------------- Helper/private methods ---------------- */
    // The below write* methods write a value to the buffer and increment the offset position in our central buffer
    writeU8(value) {
        this.view.setUint8(this.offset, value);
        this.offset += 1;
    }
    writeU32(value) {
        this.view.setUint32(this.offset, value, true);
        this.offset += 4;
    }
    writeI32(value) {
        this.view.setInt32(this.offset, value, true);
        this.offset += 4;
    }
    writeF32(value) {
        this.view.setFloat32(this.offset, value, true);
        this.offset += 4;
    }
    // Increase the byte buffer size if necessary
    ensure(additional) {
        const required = this.offset + additional;
        if (required <= this.buffer.byteLength) {
            return;
        }
        let capacity = this.buffer.byteLength * 2;
        while (capacity < required) {
            capacity *= 2;
        }
        const grown = new ArrayBuffer(capacity);
        const grownBytes = new Uint8Array(grown);
        grownBytes.set(this.bytes.subarray(0, this.offset));
        this.buffer = grown;
        this.view = new DataView(grown);
        this.bytes = grownBytes;
    }
}


/***/ }),
/* 23 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   BLANK_URL: () => (/* binding */ BLANK_URL),
/* harmony export */   sanitizeUrl: () => (/* binding */ sanitizeUrl)
/* harmony export */ });
// Reference: https://github.com/braintree/sanitize-url/tree/main
const invalidProtocolRegex = /^([^\w]*)(javascript|data|vbscript)/im;
const htmlEntitiesRegex = /&#(\w+)(^\w|;)?/g;
const htmlCtrlEntityRegex = /&(newline|tab);/gi;
const ctrlCharactersRegex = /[\u0000-\u001F\u007F-\u009F\u2000-\u200D\uFEFF]/gim;
const urlSchemeRegex = /^.+(:|&colon;)/gim;
const relativeFirstCharacters = [".", "/"];
const BLANK_URL = "about:blank";
function isRelativeUrlWithoutProtocol(url) {
    return relativeFirstCharacters.indexOf(url[0]) > -1;
}
// adapted from https://stackoverflow.com/a/29824550/2601552
function decodeHtmlCharacters(str) {
    const removedNullByte = str.replace(ctrlCharactersRegex, "");
    return removedNullByte.replace(htmlEntitiesRegex, (match, dec) => {
        return String.fromCharCode(dec);
    });
}
function sanitizeUrl(url) {
    if (!url) {
        return BLANK_URL;
    }
    const sanitizedUrl = decodeHtmlCharacters(url)
        .replace(htmlCtrlEntityRegex, "")
        .replace(ctrlCharactersRegex, "")
        .trim();
    if (!sanitizedUrl) {
        return BLANK_URL;
    }
    if (isRelativeUrlWithoutProtocol(sanitizedUrl)) {
        return sanitizedUrl;
    }
    const urlSchemeParseResults = sanitizedUrl.match(urlSchemeRegex);
    if (!urlSchemeParseResults) {
        return sanitizedUrl;
    }
    const urlScheme = urlSchemeParseResults[0];
    if (invalidProtocolRegex.test(urlScheme)) {
        return BLANK_URL;
    }
    return sanitizedUrl;
}


/***/ }),
/* 24 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   AudioAssetWrapper: () => (/* binding */ AudioAssetWrapper),
/* harmony export */   AudioWrapper: () => (/* binding */ AudioWrapper),
/* harmony export */   CustomFileAssetLoaderWrapper: () => (/* binding */ CustomFileAssetLoaderWrapper),
/* harmony export */   FileAssetWrapper: () => (/* binding */ FileAssetWrapper),
/* harmony export */   FileFinalizer: () => (/* binding */ FileFinalizer),
/* harmony export */   FontAssetWrapper: () => (/* binding */ FontAssetWrapper),
/* harmony export */   FontWrapper: () => (/* binding */ FontWrapper),
/* harmony export */   ImageAssetWrapper: () => (/* binding */ ImageAssetWrapper),
/* harmony export */   ImageWrapper: () => (/* binding */ ImageWrapper),
/* harmony export */   createFinalization: () => (/* binding */ createFinalization),
/* harmony export */   finalizationRegistry: () => (/* binding */ finalizationRegistry)
/* harmony export */ });
class FileFinalizer {
    constructor(file, session = null) {
        this.selfUnref = false;
        this._file = file;
        this._session = session;
    }
    unref() {
        if (this._file) {
            this._file.unref();
        }
        // After the file, never before: the file's resources belong to the session.
        if (this._session) {
            this._session.delete();
            this._session = null;
        }
    }
    // Disarms the GC path for a file cleanup() already released.
    release() {
        this._file = null;
        this._session = null;
    }
}
class ObjectFinalizer {
    constructor(finalizableObject) {
        this._finalizableObject = finalizableObject;
    }
    unref() {
        this._finalizableObject.unref();
    }
}
class AssetWrapper {
    constructor() {
        this.selfUnref = false;
    }
    unref() { }
}
class ImageWrapper extends AssetWrapper {
    constructor(image, decoded = Promise.resolve()) {
        super();
        this._nativeImage = image;
        this.decoded = decoded;
    }
    get nativeImage() {
        return this._nativeImage;
    }
    unref() {
        if (this.selfUnref) {
            this._nativeImage.unref();
        }
    }
}
class AudioWrapper extends AssetWrapper {
    constructor(audio) {
        super();
        this._nativeAudio = audio;
    }
    get nativeAudio() {
        return this._nativeAudio;
    }
    unref() {
        if (this.selfUnref) {
            this._nativeAudio.unref();
        }
    }
}
class FontWrapper extends AssetWrapper {
    constructor(font) {
        super();
        this._nativeFont = font;
    }
    get nativeFont() {
        return this._nativeFont;
    }
    unref() {
        if (this.selfUnref) {
            this._nativeFont.unref();
        }
    }
}
class CustomFileAssetLoaderWrapper {
    constructor(runtime, loaderCallback, session = null) {
        this._assetLoaderCallback = loaderCallback;
        this._session = session;
        this.assetLoader = new runtime.CustomFileAssetLoader({
            loadContents: this.loadContents.bind(this),
        });
    }
    loadContents(asset, bytes) {
        let assetWrapper;
        if (asset.isImage) {
            assetWrapper = new ImageAssetWrapper(asset, this._session);
        }
        else if (asset.isAudio) {
            assetWrapper = new AudioAssetWrapper(asset, this._session);
        }
        else if (asset.isFont) {
            assetWrapper = new FontAssetWrapper(asset, this._session);
        }
        else {
            return false;
        }
        return this._assetLoaderCallback(assetWrapper, bytes);
    }
}
/**
 * Rive class representing a FileAsset with relevant metadata fields to describe
 * an asset associated wtih the Rive File
 */
class FileAssetWrapper {
    constructor(nativeAsset, session = null) {
        this._nativeFileAsset = nativeAsset;
        this._session = session;
    }
    decode(bytes) {
        // The session travels with the asset so a deferred file's assets are
        // session-typed without the caller needing to know the file's rendering mode.
        this._nativeFileAsset.decode(bytes, this._session);
    }
    get name() {
        return this._nativeFileAsset.name;
    }
    get fileExtension() {
        return this._nativeFileAsset.fileExtension;
    }
    get uniqueFilename() {
        return this._nativeFileAsset.uniqueFilename;
    }
    get isAudio() {
        return this._nativeFileAsset.isAudio;
    }
    get isImage() {
        return this._nativeFileAsset.isImage;
    }
    get isFont() {
        return this._nativeFileAsset.isFont;
    }
    get cdnUuid() {
        return this._nativeFileAsset.cdnUuid;
    }
    get nativeFileAsset() {
        return this._nativeFileAsset;
    }
}
/**
 * Rive class extending the FileAsset that exposes a `setRenderImage()` API with a
 * decoded Image (via the `decodeImage()` API) to set a new Image on the Rive FileAsset
 */
class ImageAssetWrapper extends FileAssetWrapper {
    setRenderImage(image) {
        this._nativeFileAsset.setRenderImage(image.nativeImage);
    }
}
/**
 * Rive class extending the FileAsset that exposes a `setAudioSource()` API with a
 * decoded Audio (via the `decodeAudio()` API) to set a new Audio on the Rive FileAsset
 */
class AudioAssetWrapper extends FileAssetWrapper {
    setAudioSource(audio) {
        this._nativeFileAsset.setAudioSource(audio.nativeAudio);
    }
}
/**
 * Rive class extending the FileAsset that exposes a `setFont()` API with a
 * decoded Font (via the `decodeFont()` API) to set a new Font on the Rive FileAsset
 */
class FontAssetWrapper extends FileAssetWrapper {
    setFont(font) {
        this._nativeFileAsset.setFont(font.nativeFont);
    }
}
class FakeFinalizationRegistry {
    constructor(_) { }
    register(object) {
        object.selfUnref = true;
    }
    unregister(_) { }
}
const MyFinalizationRegistry = typeof FinalizationRegistry !== "undefined"
    ? FinalizationRegistry
    : FakeFinalizationRegistry;
const finalizationRegistry = new MyFinalizationRegistry((ob) => {
    ob?.unref();
});
const createFinalization = (target, finalizable) => {
    const finalizer = new ObjectFinalizer(finalizable);
    finalizationRegistry.register(target, finalizer);
};



/***/ }),
/* 25 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   RiveFont: () => (/* binding */ RiveFont)
/* harmony export */ });
/* harmony import */ var _runtimeLoader__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(5);
/* harmony import */ var _fallbackFontFetch__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(26);


// Class to manage fallback fonts for Rive.
class RiveFont {
    // Class is never instantiated
    constructor() { }
    /**
     * Set a callback to dynamically set a list of fallback fonts based on the missing glyph and/or style of the default font.
     * Set null to clear the callback.
     * @param fontCallback Callback to set a list of fallback fonts.
     */
    static setFallbackFontCallback(fontCallback) {
        RiveFont._fallbackFontCallback = fontCallback ?? null;
        RiveFont._wireFallbackProc();
    }
    /**
     * @experimental Fetch a font for text that no font in the file, and no font
     * from the fallback font callback, can draw, as iOS and Android do with the
     * system's fonts. Pass `true` for the defaults, `false` or `null` to stop.
     *
     * The fonts are Noto's, picked by the missing character and, for Chinese,
     * Japanese and Korean, by the text's language or else the system languages
     * (see {@link RiveFont.setSystemLanguages}). Only the slice of a font
     * holding that character is fetched, at the weight nearest the text's.
     * Until it arrives the text draws without those characters; a font stays
     * loaded once fetched.
     *
     * Requests go to jsDelivr unless `url` names another host, so they need a
     * network and a content security policy that allows `connect-src` there.
     *
     * Off by default.
     */
    static setFallbackFontFetch(options) {
        // Setting the callback again has every text reshape with the fonts that
        // arrived.
        RiveFont._fallbackFontFetch = options
            ? new _fallbackFontFetch__WEBPACK_IMPORTED_MODULE_1__.FallbackFontFetch(options === true ? {} : options, RiveFont._wireFallbackProc)
            : null;
        RiveFont._wireFallbackProc();
    }
    /**
     * Set the preferred languages (BCP 47 tags, most preferred first) that text
     * without a `language` of its own shapes and falls back with, like
     * `navigator.languages` is for a page. Pass nothing to follow
     * `navigator.languages`, which is also what happens until this is called,
     * including when the browser's languages change.
     * @param languages The languages to use, or nothing for the browser's.
     */
    static setSystemLanguages(languages) {
        _runtimeLoader__WEBPACK_IMPORTED_MODULE_0__.RuntimeLoader.setSystemLanguages(languages ?? null);
    }
    // Get the pointer value to the Embind Font object from FontWrapper
    static _fontToPtr(fontWrapper) {
        if (fontWrapper == null)
            return null;
        const embindFont = fontWrapper.nativeFont;
        // Zero is a font that did not decode, which is no font to fall back to.
        return embindFont?.ptr?.() || null;
    }
    static _getFallbackPtr(fonts, index) {
        if (index < 0 || index >= fonts.length)
            return null;
        return RiveFont._fontToPtr(fonts[index]);
    }
    // What the user's callback gives for this request, if anything.
    static _callbackFontPtr(missingGlyph, fallbackFontIndex, weight, languages) {
        const fontsReturned = RiveFont._fallbackFontCallback?.(missingGlyph, weight, languages);
        if (Array.isArray(fontsReturned)) {
            return RiveFont._getFallbackPtr(fontsReturned, fallbackFontIndex);
        }
        // A single font is given to Rive the first time only; asked again, there
        // are no more fallbacks of the user's to try.
        return fallbackFontIndex === 0 ? RiveFont._fontToPtr(fontsReturned) : null;
    }
    // Gives Rive its fallback font callback once WASM is ready: the user's
    // callback first, then a fetched font for what it has nothing for.
    static _wireFallbackProc() {
        _runtimeLoader__WEBPACK_IMPORTED_MODULE_0__.RuntimeLoader.getInstance((rive) => {
            const fetched = RiveFont._fallbackFontFetch;
            if (!RiveFont._fallbackFontCallback && !fetched) {
                rive.setFallbackFontCallback(null);
                return;
            }
            rive.setFallbackFontCallback(((missingGlyph, fallbackFontIndex, weight, languages, cluster) => RiveFont._callbackFontPtr(missingGlyph, fallbackFontIndex, weight, languages ?? []) ??
                fetched
                    ?.font(missingGlyph, weight, languages ?? [], cluster ?? [])
                    ?.ptr() ??
                null));
        });
    }
}
RiveFont._fallbackFontCallback = null;
RiveFont._fallbackFontFetch = null;


/***/ }),
/* 26 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   FallbackFontFetch: () => (/* binding */ FallbackFontFetch)
/* harmony export */ });
/* harmony import */ var _runtimeLoader__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(5);

const defaultUrl = "https://cdn.jsdelivr.net/npm/@rive-app/{family}@1";
// "e01-e5b,25cc" as flat [first, last] pairs.
function parseRanges(text) {
    const ranges = [];
    for (const range of text.split(",")) {
        const [first, last = first] = range.split("-");
        ranges.push(parseInt(first, 16), parseInt(last, 16));
    }
    return ranges;
}
// { name: "e01-e5b,25cc" }, as fonts.json and index.json list codepoints.
function parseNamed(named) {
    return Object.keys(named).map((name) => [name, parseRanges(named[name])]);
}
function inRanges(ranges, codepoint) {
    for (let i = 0; i < ranges.length; i += 2) {
        if (codepoint >= ranges[i] && codepoint <= ranges[i + 1]) {
            return true;
        }
    }
    return false;
}
// `name`, then the rest of `families`.
function first(name, families) {
    return [name].concat(families.filter((other) => other !== name));
}
function hasSubtags(tag, subtags) {
    return (tag[0] === subtags[0] && subtags.every((subtag) => tag.includes(subtag)));
}
// One Han codepoint is drawn differently by each family, so the first
// language that names one decides, as it does on iOS and Android.
function hanOrder(index, languages) {
    for (const language of languages) {
        const tag = language.toLowerCase().split(/[-_]/);
        for (const [subtags, family] of index.hanLanguages) {
            if (hasSubtags(tag, subtags)) {
                return first(family, index.han);
            }
        }
    }
    return index.han;
}
function candidates(index, missing, languages, cluster) {
    const block = index.blocks.find(([, ranges]) => inRanges(ranges, missing));
    const families = !block
        ? []
        : block[0] === "han"
            ? hanOrder(index, languages)
            : block[0].split(" ");
    const text = families.filter((name) => name !== index.emojiFamily);
    if (cluster.includes(0xfe0e)) {
        // Asked to draw as text, so in colour only where no text font has it.
        return text.length < families.length
            ? text.concat(index.emojiFamily)
            : text;
    }
    return cluster.some((codepoint) => inRanges(index.emoji, codepoint))
        ? first(index.emojiFamily, families)
        : families;
}
// The subset with `missing` that has the most of its cluster: an emoji
// sequence only joins up in a font that has every part of it.
function subsetOf(family, missing, cluster) {
    const key = `${missing} ${cluster}`;
    let index = family.found.get(key);
    if (index === undefined) {
        index = -1;
        let most = -1;
        family.subsets.forEach(([, ranges], at) => {
            const count = inRanges(ranges, missing)
                ? cluster.filter((codepoint) => inRanges(ranges, codepoint)).length
                : -1;
            if (count > most) {
                most = count;
                index = at;
            }
        });
        family.found.set(key, index);
    }
    return index;
}
// Promise chains below, as an async function or an array spread adds its ES5
// helpers to this file, a third of its size.
function fetchOk(url) {
    // The font host has no need to learn which page drew the text.
    return fetch(url, { referrerPolicy: "no-referrer" }).then((response) => {
        if (!response.ok) {
            throw new Error(`${url} answered ${response.status}`);
        }
        return response;
    });
}
function fetchJson(url) {
    return fetchOk(url).then((response) => response.json());
}
function fetchIndex(url) {
    return fetchJson(url).then((json) => ({
        blocks: parseNamed(json.blocks),
        han: [].concat(json.han || []),
        hanLanguages: Object.keys(json.hanLanguages).map((tag) => [tag.split("-"), json.hanLanguages[tag]]),
        emojiFamily: json.emojiFamily,
        emoji: parseRanges(json.emoji),
    }));
}
function fetchFamily(url) {
    return fetchJson(url).then(({ weights, subsets }) => {
        if (!Array.isArray(weights) || !weights.length) {
            throw new Error(`${url} lists no weights`);
        }
        return { weights, subsets: parseNamed(subsets), found: new Map() };
    });
}
function fetchFont(url) {
    return fetchOk(url)
        .then((response) => response.arrayBuffer())
        .then((bytes) => new Promise((resolve) => _runtimeLoader__WEBPACK_IMPORTED_MODULE_0__.RuntimeLoader.getInstance((rive) => rive.decodeFont(new Uint8Array(bytes), resolve, null))))
        .then((font) => {
        if (!font.ptr()) {
            throw new Error(`${url} is not a font`);
        }
        return font;
    });
}
/**
 * @internal Finds a font for text nothing else can draw: the Noto families
 * the index lists for the missing codepoint, then the one slice of a family
 * with that codepoint, each fetched on first use.
 */
class FallbackFontFetch {
    constructor(options, 
    // Called when a fetch settles, as another font may now be given.
    changed) {
        this.options = options;
        this.changed = changed;
    }
    // Null while a fetch is on its way, and when no family has `missing`.
    font(missing, weight, languages, cluster) {
        const index = this.load(`${this.url("index")}/index.json`, fetchIndex);
        if (typeof index === "string") {
            return null;
        }
        for (const name of candidates(index, missing, languages, cluster)) {
            const url = this.url(name);
            const family = this.load(`${url}/fonts.json`, fetchFamily);
            if (family === "loading") {
                return null;
            }
            if (family === "failed") {
                continue;
            }
            const subset = subsetOf(family, missing, cluster);
            if (subset < 0) {
                continue;
            }
            const nearest = family.weights.reduce((best, other) => Math.abs(other - weight) < Math.abs(best - weight) ? other : best);
            const font = this.load(`${url}/${family.subsets[subset][0]}-${nearest}.ttf`, fetchFont);
            if (font !== "failed") {
                return font === "loading" ? null : font;
            }
        }
        return null;
    }
    url(name) {
        return (this.options.url ?? defaultUrl).replace(/\{family\}/g, `noto-${name}`);
    }
    load(url, request) {
        const fetched = FallbackFontFetch.fetched;
        let entry = fetched.get(url);
        if (entry === undefined) {
            entry = "loading";
            fetched.set(url, entry);
            // Called in an executor, so a fetch that throws fails like any other.
            new Promise((resolve) => resolve(request(url)))
                .catch((error) => {
                if (!FallbackFontFetch.warned) {
                    FallbackFontFetch.warned = true;
                    console.warn("[Rive] A fallback font could not be fetched, so some text " +
                        "may not draw.", error);
                }
                return "failed";
            })
                .then((loaded) => {
                fetched.set(url, loaded);
                this.changed();
            });
        }
        return entry;
    }
}
FallbackFontFetch.warned = false;
// By URL and for the life of the page, so turning this on again fetches
// nothing twice.
FallbackFontFetch.fetched = new Map();


/***/ })
/******/ 	]);
/************************************************************************/
/******/ 	// The module cache
/******/ 	var __webpack_module_cache__ = {};
/******/ 	
/******/ 	// The require function
/******/ 	function __webpack_require__(moduleId) {
/******/ 		// Check if module is in cache
/******/ 		var cachedModule = __webpack_module_cache__[moduleId];
/******/ 		if (cachedModule !== undefined) {
/******/ 			return cachedModule.exports;
/******/ 		}
/******/ 		// Create a new module (and put it into the cache)
/******/ 		var module = __webpack_module_cache__[moduleId] = {
/******/ 			// no module.id needed
/******/ 			// no module.loaded needed
/******/ 			exports: {}
/******/ 		};
/******/ 	
/******/ 		// Execute the module function
/******/ 		__webpack_modules__[moduleId](module, module.exports, __webpack_require__);
/******/ 	
/******/ 		// Return the exports of the module
/******/ 		return module.exports;
/******/ 	}
/******/ 	
/************************************************************************/
/******/ 	/* webpack/runtime/compat get default export */
/******/ 	(() => {
/******/ 		// getDefaultExport function for compatibility with non-harmony modules
/******/ 		__webpack_require__.n = (module) => {
/******/ 			var getter = module && module.__esModule ?
/******/ 				() => (module['default']) :
/******/ 				() => (module);
/******/ 			__webpack_require__.d(getter, { a: getter });
/******/ 			return getter;
/******/ 		};
/******/ 	})();
/******/ 	
/******/ 	/* webpack/runtime/define property getters */
/******/ 	(() => {
/******/ 		// define getter functions for harmony exports
/******/ 		__webpack_require__.d = (exports, definition) => {
/******/ 			for(var key in definition) {
/******/ 				if(__webpack_require__.o(definition, key) && !__webpack_require__.o(exports, key)) {
/******/ 					Object.defineProperty(exports, key, { enumerable: true, get: definition[key] });
/******/ 				}
/******/ 			}
/******/ 		};
/******/ 	})();
/******/ 	
/******/ 	/* webpack/runtime/hasOwnProperty shorthand */
/******/ 	(() => {
/******/ 		__webpack_require__.o = (obj, prop) => (Object.prototype.hasOwnProperty.call(obj, prop))
/******/ 	})();
/******/ 	
/******/ 	/* webpack/runtime/make namespace object */
/******/ 	(() => {
/******/ 		// define __esModule on exports
/******/ 		__webpack_require__.r = (exports) => {
/******/ 			if(typeof Symbol !== 'undefined' && Symbol.toStringTag) {
/******/ 				Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
/******/ 			}
/******/ 			Object.defineProperty(exports, '__esModule', { value: true });
/******/ 		};
/******/ 	})();
/******/ 	
/************************************************************************/
var __webpack_exports__ = {};
// This entry needs to be wrapped in an IIFE because it needs to be in strict mode.
(() => {
"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   Alignment: () => (/* binding */ Alignment),
/* harmony export */   DataEnum: () => (/* binding */ DataEnum),
/* harmony export */   DataType: () => (/* binding */ DataType),
/* harmony export */   DeprecationKeys: () => (/* binding */ DeprecationKeys),
/* harmony export */   DrawOptimizationOptions: () => (/* binding */ DrawOptimizationOptions),
/* harmony export */   EventType: () => (/* binding */ EventType),
/* harmony export */   Fit: () => (/* binding */ Fit),
/* harmony export */   Layout: () => (/* binding */ Layout),
/* harmony export */   LoopType: () => (/* binding */ LoopType),
/* harmony export */   Rive: () => (/* binding */ Rive),
/* harmony export */   RiveEventType: () => (/* binding */ RiveEventType),
/* harmony export */   RiveFile: () => (/* binding */ RiveFile),
/* harmony export */   RiveFont: () => (/* reexport safe */ _utils__WEBPACK_IMPORTED_MODULE_5__.RiveFont),
/* harmony export */   RuntimeLoader: () => (/* reexport safe */ _runtimeLoader__WEBPACK_IMPORTED_MODULE_3__.RuntimeLoader),
/* harmony export */   SemanticMode: () => (/* reexport safe */ _semantics__WEBPACK_IMPORTED_MODULE_4__.SemanticMode),
/* harmony export */   StateMachineInput: () => (/* binding */ StateMachineInput),
/* harmony export */   StateMachineInputType: () => (/* binding */ StateMachineInputType),
/* harmony export */   Testing: () => (/* binding */ Testing),
/* harmony export */   ViewModel: () => (/* binding */ ViewModel),
/* harmony export */   ViewModelInstance: () => (/* binding */ ViewModelInstance),
/* harmony export */   ViewModelInstanceArtboard: () => (/* binding */ ViewModelInstanceArtboard),
/* harmony export */   ViewModelInstanceAssetFont: () => (/* binding */ ViewModelInstanceAssetFont),
/* harmony export */   ViewModelInstanceAssetImage: () => (/* binding */ ViewModelInstanceAssetImage),
/* harmony export */   ViewModelInstanceBoolean: () => (/* binding */ ViewModelInstanceBoolean),
/* harmony export */   ViewModelInstanceColor: () => (/* binding */ ViewModelInstanceColor),
/* harmony export */   ViewModelInstanceEnum: () => (/* binding */ ViewModelInstanceEnum),
/* harmony export */   ViewModelInstanceList: () => (/* binding */ ViewModelInstanceList),
/* harmony export */   ViewModelInstanceNumber: () => (/* binding */ ViewModelInstanceNumber),
/* harmony export */   ViewModelInstanceString: () => (/* binding */ ViewModelInstanceString),
/* harmony export */   ViewModelInstanceTrigger: () => (/* binding */ ViewModelInstanceTrigger),
/* harmony export */   ViewModelInstanceValue: () => (/* binding */ ViewModelInstanceValue),
/* harmony export */   XRUnavailableError: () => (/* reexport safe */ _xr__WEBPACK_IMPORTED_MODULE_1__.XRUnavailableError),
/* harmony export */   decodeAudio: () => (/* binding */ decodeAudio),
/* harmony export */   decodeFont: () => (/* binding */ decodeFont),
/* harmony export */   decodeImage: () => (/* binding */ decodeImage)
/* harmony export */ });
/* harmony import */ var _animation__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(1);
/* harmony import */ var _xr__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(3);
/* harmony import */ var _xr_driver__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(4);
/* harmony import */ var _runtimeLoader__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(5);
/* harmony import */ var _semantics__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(9);
/* harmony import */ var _utils__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(15);






class RiveError extends Error {
    constructor() {
        super(...arguments);
        this.isHandledError = true;
    }
}



// #regions helpers
const resolveErrorMessage = (error) => error && error.isHandledError
    ? error.message
    : "Problem loading file; may be corrupt!";
// #region layout
// Fit options for the canvas
var Fit;
(function (Fit) {
    Fit["Cover"] = "cover";
    Fit["Contain"] = "contain";
    Fit["Fill"] = "fill";
    Fit["FitWidth"] = "fitWidth";
    Fit["FitHeight"] = "fitHeight";
    Fit["None"] = "none";
    Fit["ScaleDown"] = "scaleDown";
    Fit["Layout"] = "layout";
})(Fit || (Fit = {}));
// Alignment options for the canvas
var Alignment;
(function (Alignment) {
    Alignment["Center"] = "center";
    Alignment["TopLeft"] = "topLeft";
    Alignment["TopCenter"] = "topCenter";
    Alignment["TopRight"] = "topRight";
    Alignment["CenterLeft"] = "centerLeft";
    Alignment["CenterRight"] = "centerRight";
    Alignment["BottomLeft"] = "bottomLeft";
    Alignment["BottomCenter"] = "bottomCenter";
    Alignment["BottomRight"] = "bottomRight";
})(Alignment || (Alignment = {}));
// Drawing optimization options
var DrawOptimizationOptions;
(function (DrawOptimizationOptions) {
    DrawOptimizationOptions["AlwaysDraw"] = "alwaysDraw";
    DrawOptimizationOptions["DrawOnChanged"] = "drawOnChanged";
})(DrawOptimizationOptions || (DrawOptimizationOptions = {}));
// Alignment options for Rive animations in a HTML canvas
class Layout {
    constructor(params) {
        this.fit = params?.fit ?? Fit.Contain;
        this.alignment = params?.alignment ?? Alignment.Center;
        this.layoutScaleFactor = params?.layoutScaleFactor ?? 1;
        this.minX = params?.minX ?? 0;
        this.minY = params?.minY ?? 0;
        this.maxX = params?.maxX ?? 0;
        this.maxY = params?.maxY ?? 0;
    }
    // Alternative constructor to build a Layout from an interface/object
    static new({ fit, alignment, minX, minY, maxX, maxY, }) {
        warnOnce(DeprecationKeys.legacyConstructors, "This function is deprecated: please use `new Layout({})` instead");
        return new Layout({ fit, alignment, minX, minY, maxX, maxY });
    }
    /**
     * Makes a copy of the layout, replacing any specified parameters
     */
    copyWith({ fit, alignment, layoutScaleFactor, minX, minY, maxX, maxY, }) {
        return new Layout({
            fit: fit ?? this.fit,
            alignment: alignment ?? this.alignment,
            layoutScaleFactor: layoutScaleFactor ?? this.layoutScaleFactor,
            minX: minX ?? this.minX,
            minY: minY ?? this.minY,
            maxX: maxX ?? this.maxX,
            maxY: maxY ?? this.maxY,
        });
    }
    // Returns fit for the Wasm runtime format
    runtimeFit(rive) {
        if (this.cachedRuntimeFit)
            return this.cachedRuntimeFit;
        let fit;
        if (this.fit === Fit.Cover)
            fit = rive.Fit.cover;
        else if (this.fit === Fit.Contain)
            fit = rive.Fit.contain;
        else if (this.fit === Fit.Fill)
            fit = rive.Fit.fill;
        else if (this.fit === Fit.FitWidth)
            fit = rive.Fit.fitWidth;
        else if (this.fit === Fit.FitHeight)
            fit = rive.Fit.fitHeight;
        else if (this.fit === Fit.ScaleDown)
            fit = rive.Fit.scaleDown;
        else if (this.fit === Fit.Layout)
            fit = rive.Fit.layout;
        else
            fit = rive.Fit.none;
        this.cachedRuntimeFit = fit;
        return fit;
    }
    // Returns alignment for the Wasm runtime format
    runtimeAlignment(rive) {
        if (this.cachedRuntimeAlignment)
            return this.cachedRuntimeAlignment;
        let alignment;
        if (this.alignment === Alignment.TopLeft)
            alignment = rive.Alignment.topLeft;
        else if (this.alignment === Alignment.TopCenter)
            alignment = rive.Alignment.topCenter;
        else if (this.alignment === Alignment.TopRight)
            alignment = rive.Alignment.topRight;
        else if (this.alignment === Alignment.CenterLeft)
            alignment = rive.Alignment.centerLeft;
        else if (this.alignment === Alignment.CenterRight)
            alignment = rive.Alignment.centerRight;
        else if (this.alignment === Alignment.BottomLeft)
            alignment = rive.Alignment.bottomLeft;
        else if (this.alignment === Alignment.BottomCenter)
            alignment = rive.Alignment.bottomCenter;
        else if (this.alignment === Alignment.BottomRight)
            alignment = rive.Alignment.bottomRight;
        else
            alignment = rive.Alignment.center;
        this.cachedRuntimeAlignment = alignment;
        return alignment;
    }
}
// #endregion
// #region runtime

// #endregion
// #region state machines
/**
 * @deprecated State machine inputs are deprecated and will be removed in a
 * future major version: please use data binding properties instead. See
 * {@link https://rive.app/docs/editor/data-binding/migration-guide#state-machine-inputs}
 * for how to migrate.
 */
var StateMachineInputType;
(function (StateMachineInputType) {
    StateMachineInputType[StateMachineInputType["Number"] = 56] = "Number";
    StateMachineInputType[StateMachineInputType["Trigger"] = 58] = "Trigger";
    StateMachineInputType[StateMachineInputType["Boolean"] = 59] = "Boolean";
})(StateMachineInputType || (StateMachineInputType = {}));
/**
 * An input for a state machine
 * @deprecated State machine inputs are deprecated and will be removed in a
 * future major version: please use data binding properties instead. See
 * {@link https://rive.app/docs/editor/data-binding/migration-guide#state-machine-inputs}
 * for how to migrate.
 */
class StateMachineInput {
    constructor(type, runtimeInput, onChange) {
        this.type = type;
        this.runtimeInput = runtimeInput;
        this.onChange = onChange;
    }
    /**
     * Returns the name of the input
     */
    get name() {
        return this.runtimeInput.name;
    }
    /**
     * Returns the current value of the input
     */
    get value() {
        return this.runtimeInput.value;
    }
    /**
     * Sets the value of the input
     */
    set value(value) {
        this.runtimeInput.value = value;
        this.onChange?.();
    }
    /**
     * Fires a trigger; does nothing on Number or Boolean input types
     */
    fire() {
        if (this.type === StateMachineInputType.Trigger) {
            this.runtimeInput.fire();
            this.onChange?.();
        }
    }
    /**
     * Deletes the input
     */
    delete() {
        this.runtimeInput = null;
    }
}
/**
 * @deprecated Subscribing to Rive Events at runtime is deprecated and will be removed in a future major
 * version: please use data binding instead. See
 * {@link https://rive.app/docs/runtimes/web/rive-events} for how to migrate.
 */
var RiveEventType;
(function (RiveEventType) {
    RiveEventType[RiveEventType["General"] = 128] = "General";
    RiveEventType[RiveEventType["OpenUrl"] = 131] = "OpenUrl";
})(RiveEventType || (RiveEventType = {}));
class BaseArtboard {
    constructor(_isBindableArtboard) {
        this.isBindableArtboard = false;
        this.isBindableArtboard = _isBindableArtboard;
    }
}
class Artboard extends BaseArtboard {
    constructor(artboard, _file) {
        super(false);
        this.nativeArtboard = artboard;
        this.file = _file;
    }
}
class BindableArtboard extends BaseArtboard {
    constructor(artboard) {
        super(true);
        this.selfUnref = false;
        this.nativeArtboard = artboard;
    }
    set viewModel(value) {
        this.nativeViewModel = value.nativeInstance;
    }
    destroy() {
        if (this.selfUnref) {
            this.nativeArtboard.unref();
            this.nativeViewModel?.unref();
        }
    }
}
class StateMachine {
    /**
     * Whether this state machine has focus nodes
     */
    get hasFocusNodes() {
        return this.instance.hasFocusNodes();
    }
    /**
     * @constructor
     * @param stateMachine runtime state machine object
     * @param instance runtime state machine instance object
     */
    constructor(stateMachine, runtime, playing, artboard, onInputChange) {
        this.stateMachine = stateMachine;
        this.playing = playing;
        this.artboard = artboard;
        this.onInputChange = onInputChange;
        /**
         * Caches the inputs from the runtime
         */
        this.inputs = [];
        this.instance = new runtime.StateMachineInstance(stateMachine, artboard);
        this.initInputs(runtime);
    }
    get name() {
        return this.stateMachine.name;
    }
    /**
     * Returns a list of state names that have changed on this frame
     */
    get statesChanged() {
        const names = [];
        for (let i = 0; i < this.instance.stateChangedCount(); i++) {
            names.push(this.instance.stateChangedNameByIndex(i));
        }
        return names;
    }
    /**
     * Advances the state machine instance by a given time.
     * @param time - the time to advance the animation by in seconds
     */
    advance(time) {
        this.instance.advance(time);
    }
    /**
     * Advances the state machine instance by a given time and apply changes to artboard.
     * @param time - the time to advance the animation by in seconds
     * @returns false once the state machine has nothing left to animate
     */
    advanceAndApply(time) {
        return this.instance.advanceAndApply(time);
    }
    /**
     * Enables semantic tree tracking for this state machine instance.
     */
    enableSemantics() {
        this.instance.enableSemantics();
    }
    /**
     * Returns the incremental semantic diff since the last call, or null
     * if semantics is not enabled or nothing changed.
     */
    drainSemanticsDiff() {
        return this.instance.drainSemanticsDiff();
    }
    /**
     * Fire a semantic action (tap, increase, decrease) on a node.
     * @param nodeId - The semantic node ID to target
     * @param actionType - 0 = tap, 1 = increase, 2 = decrease
     */
    fireSemanticAction(nodeId, actionType) {
        this.onInputChange?.();
        this.instance.fireSemanticAction(nodeId, actionType);
    }
    /**
     * When tools that enable accessible experiences traverse elements with focus,
     * we should call this method to focus the semantic node. It will also trigger
     * focus on any Focus listeners for this node
     * @param nodeId ID of the Semantic Node to focus
     * @returns boolean - True if focus was set, false otherwise
     */
    focusSemanticNode(nodeId) {
        this.onInputChange?.();
        return this.instance.focusSemanticNode(nodeId);
    }
    /**
     * Returns the number of events reported from the last advance call
     * @returns Number of events reported
     */
    reportedEventCount() {
        return this.instance.reportedEventCount();
    }
    /**
     * Returns a RiveEvent object emitted from the last advance call at the given index
     * of a list of potentially multiple events. If an event at the index is not found,
     * undefined is returned.
     * @param i index of the event reported in a list of potentially multiple events
     * @returns RiveEvent or extended RiveEvent object returned, or undefined
     */
    reportedEventAt(i) {
        return this.instance.reportedEventAt(i);
    }
    /**
     * Fetches references to the state machine's inputs and caches them
     * @param runtime an instance of the runtime; needed for the SMIInput types
     */
    initInputs(runtime) {
        // Fetch the inputs from the runtime if we don't have them
        for (let i = 0; i < this.instance.inputCount(); i++) {
            const input = this.instance.input(i);
            this.inputs.push(this.mapRuntimeInput(input, runtime));
        }
    }
    /**
     * Maps a runtime input to it's appropriate type
     * @param input
     */
    mapRuntimeInput(input, runtime) {
        if (input.type === runtime.SMIInput.bool) {
            return new StateMachineInput(StateMachineInputType.Boolean, input.asBool(), this.onInputChange);
        }
        else if (input.type === runtime.SMIInput.number) {
            return new StateMachineInput(StateMachineInputType.Number, input.asNumber(), this.onInputChange);
        }
        else if (input.type === runtime.SMIInput.trigger) {
            return new StateMachineInput(StateMachineInputType.Trigger, input.asTrigger(), this.onInputChange);
        }
    }
    /**
     * Deletes the backing Wasm state machine instance; once this is called, this
     * state machine is no more.
     */
    cleanup() {
        this.inputs.forEach((input) => {
            input.delete();
        });
        this.inputs.length = 0;
        this.instance.delete();
    }
    bindViewModelInstance(viewModelInstance) {
        if (viewModelInstance.runtimeInstance != null) {
            this.instance.bindViewModelInstance(viewModelInstance.runtimeInstance);
        }
    }
    /**
     * Get metadata about the state of focus if applicable for this state machine.
     * @returns FocusState - { hasFocus: boolean, expectsKeyboardInput: boolean, expectsTextInput: boolean }
     */
    focusState() {
        return this.instance.focusState();
    }
    /**
     * Clear focus from the Rive focus node tree.
     */
    clearFocus() {
        this.onInputChange?.();
        this.instance.clearFocus();
    }
}
// #endregion
// #region animator
/**
 * Manages animation
 */
class Animator {
    /**
     * Constructs a new animator
     * @constructor
     * @param runtime Rive runtime; needed to instance animations & state machines
     * @param artboard the artboard that holds all animations and state machines
     * @param animations optional list of animations
     * @param stateMachines optional list of state machines
     */
    constructor(runtime, artboard, eventManager, animations = [], stateMachines = []) {
        this.runtime = runtime;
        this.artboard = artboard;
        this.eventManager = eventManager;
        this.animations = animations;
        this.stateMachines = stateMachines;
    }
    /**
     * Adds animations and state machines by their names. If names are shared
     * between animations & state machines, then the first one found will be
     * created. Best not to use the same names for these in your Rive file.
     * @param animatable the name(s) of animations and state machines to add
     * @returns a list of names of the playing animations and state machines
     */
    add(animatables, playing, fireEvent = true, semanticsActive = false) {
        animatables = mapToStringArray(animatables);
        // If animatables is empty, play or pause everything
        if (animatables.length === 0) {
            this.animations.forEach((a) => (a.playing = playing));
            this.stateMachines.forEach((m) => (m.playing = playing));
        }
        else {
            // Play/pause already instanced items, or create new instances
            const instancedAnimationNames = this.animations.map((a) => a.name);
            const instancedMachineNames = this.stateMachines.map((m) => m.name);
            for (let i = 0; i < animatables.length; i++) {
                const aIndex = instancedAnimationNames.indexOf(animatables[i]);
                const mIndex = instancedMachineNames.indexOf(animatables[i]);
                if (aIndex >= 0 || mIndex >= 0) {
                    if (aIndex >= 0) {
                        // Animation is instanced, play/pause it
                        this.animations[aIndex].playing = playing;
                    }
                    else {
                        // State machine is instanced, play/pause it
                        this.stateMachines[mIndex].playing = playing;
                    }
                }
                else {
                    // Try to create a new animation instance
                    const anim = this.artboard.animationByName(animatables[i]);
                    if (anim) {
                        const newAnimation = new _animation__WEBPACK_IMPORTED_MODULE_0__.Animation(anim, this.artboard, this.runtime, playing);
                        // Display the first frame of the specified animation
                        newAnimation.advance(0);
                        newAnimation.apply(1.0);
                        this.animations.push(newAnimation);
                    }
                    else {
                        // Try to create a new state machine instance
                        const sm = this.artboard.stateMachineByName(animatables[i]);
                        if (sm) {
                            const newStateMachine = new StateMachine(sm, this.runtime, playing, this.artboard, this.onInputChange);
                            if (semanticsActive) {
                                newStateMachine.enableSemantics();
                            }
                            this.stateMachines.push(newStateMachine);
                        }
                    }
                }
            }
        }
        // Fire play/paused events for animations
        if (fireEvent) {
            if (playing) {
                this.eventManager.fire({
                    type: EventType.Play,
                    data: this.playing,
                });
            }
            else {
                this.eventManager.fire({
                    type: EventType.Pause,
                    data: this.paused,
                });
            }
        }
        return playing ? this.playing : this.paused;
    }
    /**
     * Adds linear animations by their names.
     * @param animatables the name(s) of animations to add
     * @param playing whether animations should play on instantiation
     */
    initLinearAnimations(animatables, playing, isFallingBackFromStateMachines = false) {
        // Play/pause already instanced items, or create new instances
        // This validation is kept to maintain compatibility with current behavior.
        // But given that it this is called during artboard initialization
        // it should probably be safe to remove.
        const instancedAnimationNames = this.animations.map((a) => a.name);
        for (let i = 0; i < animatables.length; i++) {
            const aIndex = instancedAnimationNames.indexOf(animatables[i]);
            if (aIndex >= 0) {
                this.animations[aIndex].playing = playing;
            }
            else {
                // Try to create a new animation instance
                const anim = this.artboard.animationByName(animatables[i]);
                if (anim) {
                    const newAnimation = new _animation__WEBPACK_IMPORTED_MODULE_0__.Animation(anim, this.artboard, this.runtime, playing);
                    // Display the first frame of the specified animation
                    newAnimation.advance(0);
                    newAnimation.apply(1.0);
                    this.animations.push(newAnimation);
                }
                else if (isFallingBackFromStateMachines) { // Throw LoadError if we cannot load the state machine name at all
                    const smInitializationMessage = `State Machine with name ${animatables[i]} not found`;
                    throw new RiveError(smInitializationMessage);
                }
                else {
                    console.error(`Animation with name ${animatables[i]} not found.`);
                }
            }
        }
    }
    /**
     * Adds state machines by their names.
     * @param animatables the name(s) of state machines to add
     * @param playing whether state machines should play on instantiation
     */
    initStateMachines(animatables, playing, semanticsActive) {
        // Play/pause already instanced items, or create new instances
        // This validation is kept to maintain compatibility with current behavior.
        // But given that it this is called during artboard initialization
        // it should probably be safe to remove.
        const instancedStateMachineNames = this.stateMachines.map((a) => a.name);
        for (let i = 0; i < animatables.length; i++) {
            const aIndex = instancedStateMachineNames.indexOf(animatables[i]);
            if (aIndex >= 0) {
                this.stateMachines[aIndex].playing = playing;
            }
            else {
                // Try to create a new state machine instance
                const sm = this.artboard.stateMachineByName(animatables[i]);
                if (sm) {
                    const newStateMachine = new StateMachine(sm, this.runtime, playing, this.artboard, this.onInputChange);
                    if (semanticsActive) {
                        newStateMachine.enableSemantics();
                    }
                    this.stateMachines.push(newStateMachine);
                }
                else {
                    console.warn(`State Machine with name ${animatables[i]} not found. Falling back to find an animation with the same name.`);
                    // TODO: Remove this fallback in next major release as it complicates initialization.
                    // In order to maintain compatibility with current behavior, if a state machine is not found
                    // we look for an animation with the same name
                    this.initLinearAnimations([animatables[i]], playing, true);
                }
            }
        }
    }
    /**
     * Play the named animations/state machines
     * @param animatables the names of the animations/machines to play; plays all if empty
     * @returns a list of the playing items
     */
    play(animatables) {
        return this.add(animatables, true);
    }
    /**
     * Advance state machines if they are paused after initialization
     */
    advanceIfPaused() {
        this.stateMachines.forEach((sm) => {
            if (!sm.playing) {
                sm.advanceAndApply(0);
            }
        });
    }
    /**
     * Pauses named animations and state machines, or everything if nothing is
     * specified
     * @param animatables names of the animations and state machines to pause
     * @returns a list of names of the animations and state machines paused
     */
    pause(animatables) {
        return this.add(animatables, false);
    }
    /**
     * Set time of named animations
     * @param animations names of the animations to scrub
     * @param value time scrub value, a floating point number to which the playhead is jumped
     * @returns a list of names of the animations that were scrubbed
     */
    scrub(animatables, value) {
        const forScrubbing = this.animations.filter((a) => animatables.includes(a.name));
        forScrubbing.forEach((a) => (a.scrubTo = value));
        return forScrubbing.map((a) => a.name);
    }
    /**
     * Returns a list of names of all animations and state machines currently
     * playing
     */
    get playing() {
        return this.animations
            .filter((a) => a.playing)
            .map((a) => a.name)
            .concat(this.stateMachines.filter((m) => m.playing).map((m) => m.name));
    }
    /**
     * Returns a list of names of all animations and state machines currently
     * paused
     */
    get paused() {
        return this.animations
            .filter((a) => !a.playing)
            .map((a) => a.name)
            .concat(this.stateMachines.filter((m) => !m.playing).map((m) => m.name));
    }
    /**
     * Stops and removes all named animations and state machines
     * @param animatables animations and state machines to remove
     * @returns a list of names of removed items
     */
    stop(animatables) {
        animatables = mapToStringArray(animatables);
        // If nothing's specified, wipe them out, all of them
        let removedNames = [];
        // Stop everything
        if (animatables.length === 0) {
            removedNames = this.animations
                .map((a) => a.name)
                .concat(this.stateMachines.map((m) => m.name));
            // Clean up before emptying the arrays
            this.animations.forEach((a) => a.cleanup());
            this.stateMachines.forEach((m) => m.cleanup());
            // Empty out the arrays
            this.animations.splice(0, this.animations.length);
            this.stateMachines.splice(0, this.stateMachines.length);
        }
        else {
            // Remove only the named animations/state machines
            const animationsToRemove = this.animations.filter((a) => animatables.includes(a.name));
            animationsToRemove.forEach((a) => {
                a.cleanup();
                this.animations.splice(this.animations.indexOf(a), 1);
            });
            const machinesToRemove = this.stateMachines.filter((m) => animatables.includes(m.name));
            machinesToRemove.forEach((m) => {
                m.cleanup();
                this.stateMachines.splice(this.stateMachines.indexOf(m), 1);
            });
            removedNames = animationsToRemove
                .map((a) => a.name)
                .concat(machinesToRemove.map((m) => m.name));
        }
        this.eventManager.fire({
            type: EventType.Stop,
            data: removedNames,
        });
        // Return the list of animations removed
        return removedNames;
    }
    /**
     * Returns true if at least one animation is active
     */
    get isPlaying() {
        return (this.animations.reduce((acc, curr) => acc || curr.playing, false) ||
            this.stateMachines.reduce((acc, curr) => acc || curr.playing, false));
    }
    /**
     * Returns true if all animations are paused and there's at least one animation
     */
    get isPaused() {
        return (!this.isPlaying &&
            (this.animations.length > 0 || this.stateMachines.length > 0));
    }
    /**
     * Returns true if there are no playing or paused animations/state machines
     */
    get isStopped() {
        return this.animations.length === 0 && this.stateMachines.length === 0;
    }
    /**
     * If there are no animations or state machines, add the first one found
     * @returns the name of the animation or state machine instanced
     */
    atLeastOne(playing, fireEvent = true, semanticsActive = false) {
        let instancedName;
        if (this.animations.length === 0 && this.stateMachines.length === 0) {
            if (this.artboard.animationCount() > 0) {
                // Warn only when the v3 default would actually change what plays
                if (this.artboard.stateMachineCount() > 0) {
                    warnOnce(DeprecationKeys.defaultStateMachine, "No `stateMachine` was specified, so the artboard's first linear animation is playing by default. " +
                        "In the next major version, the artboard's state machine will be played by default instead when one exists. " +
                        "Pass the `stateMachine` parameter to adopt that behavior now.");
                }
                // Add the first animation
                this.add([(instancedName = this.artboard.animationByIndex(0).name)], playing, fireEvent);
            }
            else if (this.artboard.stateMachineCount() > 0) {
                // Add the first state machine
                this.add([(instancedName = this.artboard.stateMachineByIndex(0).name)], playing, fireEvent, semanticsActive);
            }
        }
        return instancedName;
    }
    /**
     * Checks if any animations have looped and if so, fire the appropriate event
     */
    handleLooping() {
        for (const animation of this.animations.filter((a) => a.playing)) {
            // Emit if the animation looped
            if (animation.loopValue === 0 && animation.loopCount) {
                animation.loopCount = 0;
                // This is a one-shot; if it has ended, delete the instance
                this.stop(animation.name);
            }
            else if (animation.loopValue === 1 && animation.loopCount) {
                this.eventManager.fire({
                    type: EventType.Loop,
                    data: { animation: animation.name, type: LoopType.Loop },
                });
                animation.loopCount = 0;
            }
            // Wasm indicates a loop at each time the animation
            // changes direction, so a full loop/lap occurs every
            // two loop counts
            else if (animation.loopValue === 2 && animation.loopCount > 1) {
                this.eventManager.fire({
                    type: EventType.Loop,
                    data: { animation: animation.name, type: LoopType.PingPong },
                });
                animation.loopCount = 0;
            }
        }
    }
    /**
     * Checks if states have changed in state machines and fires a statechange
     * event
     */
    handleStateChanges() {
        const statesChanged = [];
        for (const stateMachine of this.stateMachines.filter((sm) => sm.playing)) {
            statesChanged.push(...stateMachine.statesChanged);
        }
        if (statesChanged.length > 0) {
            this.eventManager.fire({
                type: EventType.StateChange,
                data: statesChanged,
            });
        }
    }
    handleAdvancing(time) {
        this.eventManager.fire({
            type: EventType.Advance,
            data: time,
        });
    }
}
// #endregion
// #region events
/**
 * Supported event types triggered in Rive
 */
var EventType;
(function (EventType) {
    EventType["Load"] = "load";
    EventType["LoadError"] = "loaderror";
    EventType["Play"] = "play";
    EventType["Pause"] = "pause";
    EventType["Stop"] = "stop";
    /**
     * @deprecated Loop events are deprecated and will be removed in a future
     * major version: they are only reported for linear animation playback, which
     * is deprecated. Use a state machine to control playback and data binding to
     * react to changes instead. See
     * {@link https://rive.app/docs/editor/data-binding/migration-guide} for how
     * to migrate.
     */
    EventType["Loop"] = "loop";
    EventType["Draw"] = "draw";
    EventType["Advance"] = "advance";
    /**
     * @deprecated Subscribing to state change events at runtime is deprecated
     * and will be removed in a future major version: use data binding (view model
     * property observers) or state machine actions to react to changes from your
     * graphic instead. See
     * {@link https://rive.app/docs/editor/state-machine/states#actions} for more details.
     */
    EventType["StateChange"] = "statechange";
    /**
     * @deprecated Subscribing to Rive Events at runtime is deprecated and will be removed in a future
     * major version: please use data binding instead. See
     * {@link https://rive.app/docs/runtimes/web/rive-events} for how to migrate.
     */
    EventType["RiveEvent"] = "riveevent";
    EventType["AudioStatusChange"] = "audiostatuschange";
})(EventType || (EventType = {}));
const riveEventsDeprecationWarning = "Subscribing to Rive Events at runtime is deprecated and will be removed in a future major version: " +
    "please use data binding instead. See " +
    "https://rive.app/docs/runtimes/web/rive-events for how to migrate.";
const stateMachineInputsDeprecationWarning = "State machine inputs are deprecated and will be removed in a future major version: " +
    "please use data binding properties instead. See " +
    "https://rive.app/docs/editor/data-binding/migration-guide#state-machine-inputs for how to migrate.";
const textRunsDeprecationWarning = "Text run APIs are deprecated and will be removed in a future major version: " +
    "please use data binding instead. See " +
    "https://rive.app/docs/editor/data-binding/migration-guide#updating-text-runs-at-runtime for how to migrate.";
const loopEventsDeprecationWarning = "Loop events are deprecated and will be removed in a future major version: " +
    "they are only reported for linear animation playback, which is deprecated. " +
    "Use a state machine to control playback and data binding to react to changes instead. See " +
    "https://rive.app/docs/editor/data-binding/migration-guide for how to migrate.";
const stateChangeEventsDeprecationWarning = "Subscribing to state change events at runtime is deprecated and will be removed in a future major version: " +
    "use data binding (view model property observers) or state machine actions to react to " +
    "changes from your graphic instead. See " +
    "https://rive.app/docs/editor/state-machine/states#actions for how to migrate.";
/**
 * The deprecations this runtime warns about. Each warning prints its own id, so
 * the value can be copied straight out of the console into
 * {@link Rive.suppressDeprecationWarnings}.
 */
const DeprecationKeys = {
    animationNames: "animation-names",
    animationsParam: "animations-param",
    defaultStateMachine: "default-state-machine",
    legacyConstructors: "legacy-constructors",
    legacyUnsubscribe: "legacy-unsubscribe",
    loopEvents: "loop-events",
    namesArray: "names-array",
    riveEvents: "rive-events",
    scrub: "scrub",
    stateChangeEvents: "state-change-events",
    stateMachineInputs: "state-machine-inputs",
    stateMachinesParam: "state-machines-param",
    textRuns: "text-runs",
};
// Derived from `DeprecationKeys`
const deprecationIds = new Set(Object.keys(DeprecationKeys).map((name) => DeprecationKeys[name]));
// Deprecations that a consumer has opted out of. Kept at module scope so
// `warnOnce` can read it without referencing the `Rive` class
const suppressedDeprecations = new Set();
/** @internal Backing store for `Rive.suppressDeprecationWarnings`. */
const setSuppressedDeprecations = (ids) => {
    suppressedDeprecations.clear();
    if (!Array.isArray(ids)) {
        console.warn("[Rive] `suppressDeprecationWarnings` expects an array of deprecation ids, " +
            `received ${typeof ids}. Nothing was suppressed.`);
        return;
    }
    for (const id of ids) {
        if (deprecationIds.has(id)) {
            suppressedDeprecations.add(id);
        }
    }
};
// Deprecation warnings already emitted; each is logged at most once per page
// session to avoid flooding the console when many instances are created.
const emittedWarnings = new Set();
/**
 * Logs a deprecation warning at most once per page session, unless its id has
 * been passed to `Rive.suppressDeprecationWarnings`.
 */
const warnOnce = (id, message) => {
    if (suppressedDeprecations.has(id)) {
        return;
    }
    const key = `${id}:${message}`;
    if (emittedWarnings.has(key)) {
        return;
    }
    emittedWarnings.add(key);
    console.warn(`[Rive: ${id}] ${message}\n` +
        `To suppress this warning, set Rive.suppressDeprecationWarnings = ["${id}"]`);
};
/**
 * Warns that a playback-control method received an array of names; the next
 * major version restricts these parameters to a single string, since playing
 * multiple animations or state machines at once will not be supported.
 */
const warnIfNamesArray = (names, methodName) => {
    if (Array.isArray(names)) {
        warnOnce(DeprecationKeys.namesArray, `Passing an array of names to \`${methodName}()\` is deprecated: in the next major version this parameter will be a single string, and playing multiple animations or state machines at once will not be supported.`);
    }
};
/**
 * Warns that a playback-control method received linear animation names;
 * name-based control remains supported for state machines only, so
 * user-specified linear animation names are going away in a future major
 * version.
 */
const warnDeprecatedAnimationNames = (methodName) => {
    warnOnce(DeprecationKeys.animationNames, `Passing linear animation names to \`${methodName}()\` is deprecated and will be removed in a future major version: ` +
        "Pass a single state machine name to control playback instead.");
};
/**
 * Looping types: one-shot, loop, and ping-pong
 * @deprecated Loop events are deprecated and will be removed in a future major
 * version: they are only reported for linear animation playback, which is
 * deprecated. Use a state machine to control playback and data binding to
 * react to changes instead.
 */
var LoopType;
(function (LoopType) {
    LoopType["OneShot"] = "oneshot";
    LoopType["Loop"] = "loop";
    LoopType["PingPong"] = "pingpong";
})(LoopType || (LoopType = {}));
// Manages Rive events and listeners
class EventManager {
    constructor(listeners = []) {
        this.listeners = listeners;
    }
    // Gets listeners of specified type
    getListeners(type) {
        return this.listeners.filter((e) => e.type === type);
    }
    // Adds a listener
    add(listener) {
        if (!this.listeners.includes(listener)) {
            this.listeners.push(listener);
        }
    }
    /**
     * Removes a listener
     * @param listener the listener with the callback to be removed
     */
    remove(listener) {
        // We can't simply look for the listener as it'll be a different instance to
        // one originally subscribed. Find all the listeners of the right type and
        // then check their callbacks which should match.
        for (let i = 0; i < this.listeners.length; i++) {
            const currentListener = this.listeners[i];
            if (currentListener.type === listener.type) {
                if (currentListener.callback === listener.callback) {
                    this.listeners.splice(i, 1);
                    break;
                }
            }
        }
    }
    /**
     * Clears all listeners of specified type, or every listener if no type is
     * specified
     * @param type the type of listeners to clear, or all listeners if not
     * specified
     */
    removeAll(type) {
        if (!type) {
            this.listeners.splice(0, this.listeners.length);
        }
        else {
            this.listeners
                .filter((l) => l.type === type)
                .forEach((l) => this.remove(l));
        }
    }
    // Fires an event
    fire(event) {
        const eventListeners = this.getListeners(event.type);
        eventListeners.forEach((listener) => listener.callback(event));
    }
}
// Manages a queue of tasks
class TaskQueueManager {
    constructor(eventManager) {
        this.eventManager = eventManager;
        this.queue = [];
    }
    // Adds a task top the queue
    add(task) {
        this.queue.push(task);
    }
    // Processes all tasks in the queue
    process() {
        while (this.queue.length > 0) {
            const task = this.queue.shift();
            if (task?.action) {
                task.action();
            }
            if (task?.event) {
                this.eventManager.fire(task.event);
            }
        }
    }
}
// #endregion
// #region Audio
var SystemAudioStatus;
(function (SystemAudioStatus) {
    SystemAudioStatus[SystemAudioStatus["AVAILABLE"] = 0] = "AVAILABLE";
    SystemAudioStatus[SystemAudioStatus["UNAVAILABLE"] = 1] = "UNAVAILABLE";
})(SystemAudioStatus || (SystemAudioStatus = {}));
// Class to handle audio context availability and status changes
class AudioManager extends EventManager {
    constructor() {
        super(...arguments);
        this._started = false;
        this._enabled = false;
        this._status = SystemAudioStatus.UNAVAILABLE;
    }
    async delay(time) {
        return new Promise((resolve) => setTimeout(resolve, time));
    }
    async timeout() {
        return new Promise((_, reject) => setTimeout(reject, 50));
    }
    // Alerts animations on status changes and removes the listeners to avoid alerting twice.
    reportToListeners() {
        this.fire({ type: EventType.AudioStatusChange });
        this.removeAll();
    }
    /**
     * The audio context has been resolved.
     * Alert any listeners that we can now play audio.
     * Rive will now play audio at the configured volume.
     */
    async enableAudio() {
        if (!this._enabled) {
            this._enabled = true;
            this._status = SystemAudioStatus.AVAILABLE;
            this.reportToListeners();
        }
    }
    /**
     * Check if we are able to play audio.
     *
     * We currently check the audio context, when resume() returns before a timeout we know that the
     * audio context is running and we can enable audio.
     */
    async testAudio() {
        if (this._status === SystemAudioStatus.UNAVAILABLE &&
            this._audioContext !== null) {
            // if the audio context is not available, it will never resume,
            // so the timeout will throw after 50ms and a new cycle will start
            try {
                await Promise.race([this._audioContext.resume(), this.timeout()]);
                this.enableAudio();
            }
            catch {
                // we expect the promise race to timeout, which we ignore.
            }
        }
    }
    /**
     * Establish audio for use with rive.
     * We both test if we can use audio intermittently and listen for user interaction.
     * The aim is to enable audio playback as soon as the browser allows this.
     */
    async _establishAudio() {
        if (!this._started) {
            this._started = true;
            // If window doesn't exist we assume they are not in a browser context
            // so audio will not be blocked
            if (typeof window == "undefined") {
                this.enableAudio();
            }
            else {
                this._audioContext = new AudioContext();
                this.listenForUserAction();
                while (this._status === SystemAudioStatus.UNAVAILABLE) {
                    await this.testAudio();
                    await this.delay(1000);
                }
            }
        }
    }
    listenForUserAction() {
        // NOTE: AudioContexts are ready immediately if requested in a ui callback
        // we *could* re request one in this listener.
        const _clickListener = async () => {
            // note this has "better" results than calling `await this.testAudio()`
            // as we force audio to be enabled in the current thread, rather than chancing
            // the thread to be passed over for some other async context
            this.enableAudio();
        };
        // NOTE: we should test this on mobile/pads
        document.addEventListener("pointerdown", _clickListener, {
            once: true,
        });
    }
    /**
     * Establish the audio context for rive, this lets rive know that we can play audio.
     */
    async establishAudio() {
        this._establishAudio();
    }
    get systemVolume() {
        if (this._status === SystemAudioStatus.UNAVAILABLE) {
            // We do an immediate test to avoid depending on the delay of the running test
            this.testAudio();
            return 0;
        }
        return 1;
    }
    get status() {
        return this._status;
    }
}
const audioManager = new AudioManager();
class FakeResizeObserver {
    observe() { }
    unobserve() { }
    disconnect() { }
}
const MyResizeObserver = globalThis.ResizeObserver || FakeResizeObserver;
/**
 * This class takes care of any observers that will be attached to an animation.
 * It should be treated as a singleton because observers are much more performant
 * when used for observing multiple elements by a single instance.
 */
class ObjectObservers {
    constructor() {
        this._elementsMap = new Map();
        /**
         * Resize observers trigger both when the element changes its size and also when the
         * element is added or removed from the document.
         */
        this._onObservedEntry = (entry) => {
            const observed = this._elementsMap.get(entry.target);
            // An entry queued before remove() can still arrive after it.
            if (observed) {
                observed.onResize(entry.target.clientWidth == 0 || entry.target.clientHeight == 0);
            }
            else {
                this._resizeObserver.unobserve(entry.target);
            }
        };
        this._onObserved = (entries) => {
            entries.forEach(this._onObservedEntry);
        };
        this._resizeObserver = new MyResizeObserver(this._onObserved);
    }
    // Adds an observable element
    add(element, onResize) {
        let observed = {
            onResize,
            element,
        };
        this._elementsMap.set(element, observed);
        this._resizeObserver.observe(element);
        return observed;
    }
    // Removes an observable element
    remove(observed) {
        this._resizeObserver.unobserve(observed.element);
        this._elementsMap.delete(observed.element);
    }
}
const observers = new ObjectObservers();
// #endregion
// #region Rive
let nextRiveInstanceId = 0;
// Instances whose requestAnimationFrame stopped because they settled.
const settledInstances = new Set();
// Live instances created with enableSettling.
let settlingEnabledInstanceCount = 0;
// Bumped by every asset change. The change has no owning instance to wake, so
// draw() compares this to its frame-start value and doesn't settle if it moved.
let assetGeneration = 0;
/**
 * Resolves which animation/state machine names playback should start with.
 * The `stateMachine` parameter takes priority; the deprecated plural
 * `animations`/`stateMachines` parameters apply only when it
 * is not provided.
 */
const resolveStartingPlayback = ({ stateMachine, animations, stateMachines, }) => {
    if (animations !== undefined) {
        warnOnce(DeprecationKeys.animationsParam, "The `animations` parameter is deprecated and will be removed in a future major version: please use the `stateMachine` parameter to play a state machine instead.");
    }
    if (stateMachines !== undefined) {
        warnOnce(DeprecationKeys.stateMachinesParam, "The `stateMachines` parameter is deprecated: please use `stateMachine` with a single state machine name instead.");
    }
    if (stateMachine) {
        return {
            startingAnimationNames: [],
            startingStateMachineNames: [stateMachine],
        };
    }
    return {
        startingAnimationNames: mapToStringArray(animations),
        startingStateMachineNames: mapToStringArray(stateMachines),
    };
};
class RiveFile {
    constructor(params) {
        // Allow the runtime to automatically load assets hosted in Rive's runtime.
        this.enableRiveAssetCDN = true;
        // Decode parts of the file on first use instead of at import.
        this.deferDecoding = false;
        // When true, emits performance.mark/measure entries during RiveFile load.
        this.enablePerfMarks = false;
        this.referenceCount = 0;
        this.destroyed = false;
        this.selfUnref = false;
        this.bindableArtboards = [];
        // Deferred rendering was requested; the session may still be null if this
        // build has no deferred support.
        this.deferred = false;
        // The session this file imported through, null when immediate. Owned here:
        // it has to outlive the file, so it is deleted after the file is released.
        this.session = null;
        this.xr = false;
        // Attaching is once per session: a detached session can never replay again,
        // so a claimed file re-imports for the next instance implicitly. Mirrors the native
        // latch (WebGL2DeferredSession::everBound, C2DDeferredSession::claim).
        this._sessionClaimed = false;
        // Releasing this file has to be deterministic once a session owns its
        // resources, so the finalizer is disarmed rather than left to GC.
        this.fileFinalizer = null;
        this.boundElsewhereWarned = false;
        this.src = params.src;
        this.buffer = params.buffer;
        this.xr = !!params.xr;
        if (this.xr)
            _runtimeLoader__WEBPACK_IMPORTED_MODULE_3__.RuntimeLoader.setXRCompatible(true);
        this.deferred = !!params.enableGPUCanvas || this.xr;
        if (params.assetLoader)
            this.assetLoader = params.assetLoader;
        this.enableRiveAssetCDN =
            typeof params.enableRiveAssetCDN == "boolean"
                ? params.enableRiveAssetCDN
                : true;
        this.deferDecoding = !!params.deferDecoding;
        this.cloud = params.cloud && (0,_runtimeLoader__WEBPACK_IMPORTED_MODULE_3__.cloudOptions)(params.cloud);
        this.enablePerfMarks = !!params.enablePerfMarks;
        if (this.enablePerfMarks)
            _runtimeLoader__WEBPACK_IMPORTED_MODULE_3__.RuntimeLoader.enablePerfMarks = true;
        // New event management system
        this.eventManager = new EventManager();
        if (params.onLoad)
            this.on(EventType.Load, params.onLoad);
        if (params.onLoadError)
            this.on(EventType.LoadError, params.onLoadError);
    }
    releaseFile() {
        // Release here rather than leaving it to the finalization registry. The
        // native file frees GL-backed resources when its last reference goes, and
        // callers reach this with the renderer's context current; a finalizer runs
        // with none, so those deletes would silently do nothing.
        this.fileFinalizer?.release();
        this.file?.unref();
        this.fileFinalizer = null;
        this.file = null;
    }
    releaseSession() {
        // Known limitation: cleanup() on a file an instance is still drawing
        // deletes the session under it. A RiveFile's creator holds no reference of
        // its own, so their cleanup() can take the count to zero.
        this.session?.delete();
        this.session = null;
    }
    releaseBindableArtboards() {
        this.bindableArtboards.forEach((bindableArtboard) => bindableArtboard.destroy());
    }
    async initData() {
        if (this.src && !this.buffer) {
            try {
                this.buffer = await loadRiveFile(this.src);
            }
            catch (error) {
                if (error instanceof Error) {
                    throw error;
                }
                throw new RiveError(RiveFile.fileLoadErrorMessage);
            }
        }
        if (this.destroyed) {
            return;
        }
        if (this.deferred && this.session === null) {
            this.session = RiveFile.makeDeferredSession(this.runtime);
            // Before the import, so the file's scripts find a headset.
            if (this.xr) {
                this.session?.enableXR?.();
            }
        }
        let loader;
        if (this.assetLoader) {
            // The session reaches out of band assets through here: a resource made
            // by any other factory is dropped when this file draws.
            const loaderWrapper = new _utils__WEBPACK_IMPORTED_MODULE_5__.CustomFileAssetLoaderWrapper(this.runtime, this.assetLoader, this.session);
            loader = loaderWrapper.assetLoader;
        }
        // Load the Rive file
        if (this.enablePerfMarks)
            performance.mark('rive:file-load:start');
        try {
            this.file = await this.runtime.load(new Uint8Array(this.buffer), loader, this.enableRiveAssetCDN, this.session, this.deferDecoding, _runtimeLoader__WEBPACK_IMPORTED_MODULE_3__.RuntimeLoader.addFileCloud(this.runtime, this.cloud ?? null));
        }
        catch (error) {
            // The finalizer that would reclaim the session is only registered once
            // the import succeeds, so a failed load has to release it here.
            this.releaseSession();
            throw error;
        }
        if (this.enablePerfMarks) {
            performance.mark('rive:file-load:end');
            performance.measure('rive:file-load', 'rive:file-load:start', 'rive:file-load:end');
        }
        if (this.destroyed) {
            this.releaseFile();
            this.releaseSession();
            return;
        }
        if (this.file === null) {
            // A malformed file resolves to null rather than rejecting. Release the
            // session now: a finalizer for a file that does not exist would keep it
            // alive until GC, or for as long as the caller holds the failed RiveFile.
            this.releaseSession();
            this.fireLoadError(RiveFile.fileLoadErrorMessage);
            return;
        }
        // The finalizer carries the session too: a RiveFile that becomes
        // unreachable without cleanup() would otherwise unref its file on GC and
        // strand the session, which nothing else reclaims.
        const fileFinalizer = new _utils__WEBPACK_IMPORTED_MODULE_5__.FileFinalizer(this.file, this.session);
        this.fileFinalizer = fileFinalizer;
        _utils__WEBPACK_IMPORTED_MODULE_5__.finalizationRegistry.register(this, fileFinalizer);
        this.eventManager.fire({
            type: EventType.Load,
            data: this,
        });
    }
    async loadRiveFileBytes() {
        if (this.enablePerfMarks)
            performance.mark('rive:fetch-riv:start');
        const bufferPromise = this.src
            ? loadRiveFile(this.src)
            : Promise.resolve(this.buffer);
        if (this.enablePerfMarks && this.src) {
            bufferPromise.then(() => {
                performance.mark('rive:fetch-riv:end');
                performance.measure('rive:fetch-riv', 'rive:fetch-riv:start', 'rive:fetch-riv:end');
            });
        }
        return bufferPromise;
    }
    async loadRuntime() {
        if (this.enablePerfMarks)
            performance.mark('rive:await-wasm:start');
        const runtimePromise = _runtimeLoader__WEBPACK_IMPORTED_MODULE_3__.RuntimeLoader.awaitInstance();
        if (this.enablePerfMarks) {
            runtimePromise.then(() => {
                performance.mark('rive:await-wasm:end');
                performance.measure('rive:await-wasm', 'rive:await-wasm:start', 'rive:await-wasm:end');
            });
        }
        return runtimePromise;
    }
    async init() {
        // If no source file url specified, it's a bust
        if (!this.src && !this.buffer) {
            this.fireLoadError(RiveFile.missingErrorMessage);
            return;
        }
        try {
            // Kick off the .riv file fetch and WASM module init simultaneously —
            // they have no dependency on each other so both can be in-flight at once.
            const [bufferResolved, runtimeResolved] = await Promise.all([this.loadRiveFileBytes(), this.loadRuntime()]);
            if (this.destroyed) {
                return;
            }
            // .riv file buffer and WASM runtime instance
            this.buffer = bufferResolved;
            this.runtime = runtimeResolved;
            if (this.enablePerfMarks)
                performance.mark('rive:init-data:start');
            await this.initData();
            if (this.enablePerfMarks) {
                performance.mark('rive:init-data:end');
                performance.measure('rive:init-data', 'rive:init-data:start', 'rive:init-data:end');
            }
        }
        catch (error) {
            this.fireLoadError(error instanceof Error ? error.message : RiveFile.fileLoadErrorMessage);
        }
    }
    fireLoadError(message) {
        this.eventManager.fire({
            type: EventType.LoadError,
            data: message,
        });
        throw new RiveError(message);
    }
    /**
     * Subscribe to Rive-generated events
     * @param type the type of event to subscribe to
     * @param callback callback to fire when the event occurs
     */
    on(type, callback) {
        this.eventManager.add({
            type: type,
            callback: callback,
        });
    }
    /**
     * Unsubscribes from a Rive-generated event
     * @param type the type of event to unsubscribe from
     * @param callback the callback to unsubscribe
     */
    off(type, callback) {
        this.eventManager.remove({
            type: type,
            callback: callback,
        });
    }
    cleanup() {
        this.referenceCount -= 1;
        if (this.referenceCount <= 0) {
            this.removeAllRiveEventListeners();
            this.releaseFile();
            this.releaseBindableArtboards();
            // Everything imported through the session is gone; the session can go.
            this.releaseSession();
            this.destroyed = true;
        }
    }
    // Deferred is only compiled into some runtime builds, so feature detect it
    // and degrade to an immediate import rather than failing the load.
    static makeDeferredSession(runtime) {
        const session = runtime.makeDeferredSession?.() ?? null;
        if (session === null && !RiveFile.deferredUnsupportedWarned) {
            RiveFile.deferredUnsupportedWarned = true;
            console.warn("Rive: `enableGPUCanvas: true` was ignored because this runtime build has no GPU Canvas support; importing in immediate mode. Use a @rive-app/webgl2 or @rive-app/canvas build with deferred rendering compiled in.");
        }
        return session;
    }
    /**
     * @internal The deferred session this file imported through, or null if it
     * was imported in immediate mode.
     */
    get deferredSession() {
        return this.session;
    }
    /**
     * @internal Whether deferred was asked for, even when this build could not
     * honor it and imported immediate.
     */
    get deferredRequested() {
        return this.deferred;
    }
    /** @internal The session of a file imported with `xr`, for its XR driver. */
    get xrSession() {
        return this.xr ? this.session : null;
    }
    /**
     * @internal Whether this file's session has ever been attached to a renderer.
     * Attaching is once per session, so a claimed file re-imports for the next
     * instance even after the renderer it was bound to is gone.
     */
    get sessionClaimed() {
        return this._sessionClaimed;
    }
    /**
     * @internal Marks this file's session as spent. There is no matching release:
     * a session that has been attached can never replay for another renderer.
     */
    claimSession() {
        this._sessionClaimed = true;
    }
    /**
     * @internal One warning per file however many instances collide on it.
     */
    warnBoundElsewhereOnce() {
        if (this.boundElsewhereWarned) {
            return;
        }
        this.boundElsewhereWarned = true;
        console.warn("Rive: this deferred RiveFile is already bound to another Rive instance's canvas, and a deferred session cannot span canvases. Re-importing the file for this instance (an extra parse of the retained buffer, no extra network request).");
    }
    /**
     * @internal Re-imports this file from its retained buffer into a mode of its
     * own. The copy is owned by whoever asked for it and never joins this file's
     * reference count.
     */
    async reimport(deferred) {
        const copy = new RiveFile({
            buffer: this.buffer,
            assetLoader: this.assetLoader,
            enableRiveAssetCDN: this.enableRiveAssetCDN,
            deferDecoding: this.deferDecoding,
            cloud: this.cloud,
            enablePerfMarks: this.enablePerfMarks,
            enableGPUCanvas: deferred,
            xr: deferred && this.xr,
        });
        await copy.init();
        return copy;
    }
    /**
     * Unsubscribes all Rive listeners from an event type, or everything if no type is
     * given
     * @param type the type of event to unsubscribe from, or all types if
     * undefined
     */
    removeAllRiveEventListeners(type) {
        this.eventManager.removeAll(type);
    }
    getInstance() {
        if (this.file !== null) {
            this.referenceCount += 1;
            return this.file;
        }
    }
    destroyIfUnused() {
        if (this.referenceCount <= 0) {
            this.cleanup();
        }
    }
    createBindableArtboard(nativeBindableArtboard) {
        if (nativeBindableArtboard != null) {
            const bindableArtboard = new BindableArtboard(nativeBindableArtboard);
            (0,_utils__WEBPACK_IMPORTED_MODULE_5__.createFinalization)(bindableArtboard, bindableArtboard.nativeArtboard);
            this.bindableArtboards.push(bindableArtboard);
            return bindableArtboard;
        }
        return null;
    }
    /**
     * @deprecated This function is deprecated. For better stability and memory management
     * use `getBindableArtboard()` instead.
     * @param {string} name - The name of the artboard.
     * @returns {Artboard} The artboard to bind to.
     */
    getArtboard(name) {
        const nativeArtboard = this.file.artboardByName(name);
        if (nativeArtboard != null) {
            return new Artboard(nativeArtboard, this);
        }
    }
    getBindableArtboard(name) {
        const nativeArtboard = this.file.bindableArtboardByName(name);
        return this.createBindableArtboard(nativeArtboard);
    }
    getDefaultBindableArtboard() {
        const nativeArtboard = this.file.bindableArtboardDefault();
        return this.createBindableArtboard(nativeArtboard);
    }
    internalBindableArtboardFromArtboard(artboard) {
        const nativeBindableArtboard = this.file.internalBindableArtboardFromArtboard(artboard);
        return this.createBindableArtboard(nativeBindableArtboard);
    }
    viewModelByName(name) {
        const viewModel = this.file.viewModelByName(name);
        if (viewModel !== null) {
            return new ViewModel(viewModel);
        }
        return null;
    }
    /**
     * @returns the names of the file's global view models, in file order.
     */
    globalViewModelNames() {
        return this.file.globalViewModelNames();
    }
}
// Error message for missing source or buffer
RiveFile.missingErrorMessage = "Rive source file or data buffer required";
// Error message for file load error
RiveFile.fileLoadErrorMessage = "The file failed to load";
// Deferred support is per build, so the warning is per page, not per file.
RiveFile.deferredUnsupportedWarned = false;
class Rive {
    /**
     * Deprecation warnings to silence, by {@link DeprecationId}. Each warning
     * prints the id needed to silence it, so you can copy it out of the console.
     *
     * ```ts
     * Rive.suppressDeprecationWarnings = ["rive-events", "text-runs"];
     * ```
     *
     * Assigning replaces the whole list.
     * There is no option to silence everything
     */
    static get suppressDeprecationWarnings() {
        return Object.freeze(Array.from(suppressedDeprecations));
    }
    static set suppressDeprecationWarnings(ids) {
        setSuppressedDeprecations(ids);
    }
    // Canvas pixels per CSS pixel: the device pixel ratio, times the renderer's
    // shrink while the canvas keeps the size it was shrunk to.
    get canvasPixelRatio() {
        const limited = this._sizeLimitedCanvas;
        const scale = limited &&
            limited.width === this.canvas?.width &&
            limited.height === this.canvas?.height
            ? limited.scale
            : 1;
        return this._devicePixelRatioUsed * scale;
    }
    constructor(params) {
        // Tracks if a Rive file is loaded
        this.loaded = false;
        // Tracks if a Rive file is destroyed
        this.destroyed = false;
        // Reference of an object that handles any observers for the animation
        this._observed = null;
        /**
         * Tracks if a Rive file is loaded; we need this in addition to loaded as some
         * commands (e.g. contents) can be called as soon as the file is loaded.
         * However, playback commands need to be queued and run in order once initial
         * animations and autoplay has been sorted out. This applies to play, pause,
         * and start.
         */
        this.readyForPlaying = false;
        // Deferred rendering was requested for this instance. The file it renders
        // has the final say, since a file's mode is fixed at import.
        this.deferredRenderer = false;
        this.xr = false;
        this._xrDriver = null;
        this._xrPointer = null;
        // Set for the one draw that starts or follows the end of an XR session.
        this._xrSessionChanged = false;
        // Whether a deferred instance may hand its canvas to the replay worker.
        this.useReplayWorker = true;
        // Decides the context attributes on every init(); cleared if the renderer can't inkbleed.
        this._inkbleedCapable = false;
        this._inkbleed = false;
        // Whether this instance imported the file in `riveFile` (true) or the caller
        // supplied it (false). Only a file we imported may be released without a
        // matching getInstance(): a caller's file is theirs however this init ends.
        this.ownsRiveFile = false;
        // Runtime artboard
        this.artboard = null;
        // place to clear up pointer/touch event listeners
        this.eventCleanup = null;
        // Manages keyboard and DOM-focus interactions for the canvas.
        this._keyboardInteractions = null;
        // Polls game controllers and forwards input to the first playing state machine.
        this._gamepadInteractions = null;
        this.shouldDisableRiveListeners = false;
        this.shouldDisableGamepad = false;
        this._gamepadOptions = {
            requireFocus: false,
        };
        this.automaticallyHandleEvents = false;
        this.dispatchPointerExit = true;
        // Allow all pointers to be passed to the runtime
        this.enableMultiTouch = false;
        // Allow the runtime to automatically load assets hosted in Rive's runtime.
        this.enableRiveAssetCDN = true;
        // Forwarded to the file this instance imports itself.
        this.deferDecoding = false;
        this.semanticsMode = _semantics__WEBPACK_IMPORTED_MODULE_4__.SemanticMode.Disabled;
        this.semanticsOptions = {
            riveCanvasLabel: "Rive animation",
        };
        /** True when this instance may drain semantics and render the overlay. */
        this._semanticsActive = false;
        // Keep a local value of the set volume to update it asynchronously
        this._volume = 1;
        // Keep a local value of the set width to update it asynchronously
        this._artboardWidth = undefined;
        // Keep a local value of the set height to update it asynchronously
        this._artboardHeight = undefined;
        // Keep a local value of the device pixel ratio used in rendering and canvas/artboard resizing
        this._devicePixelRatioUsed = 1;
        // The canvas size the renderer shrank the canvas to, and by how much.
        this._sizeLimitedCanvas = null;
        // Whether the canvas element's size is 0
        this._hasZeroSize = false;
        // Whether a draw operation needs to be forced
        this._needsRedraw = false;
        // Canvas width and height. Values are lazily updated so they might
        // not be in sync with current canvas size.
        this._currentCanvasWidth = 0;
        this._currentCanvasHeight = 0;
        // Audio event listener
        this._audioEventListener = null;
        // draw method bound to the class
        this._boundDraw = null;
        // Page visibility handler — prevents state machine advancing / rAF from being invoked with large time delta
        // when the browser tab is switched back to after being hidden.
        this._pageVisibilityHandler = null;
        // True only when the page visibility handler itself cancelled an active frame.
        // Set by stopRendering(), cleared by startRendering(). Prevents the
        // visibilitychange handler from restarting a rendering loop the caller intentionally stopped.
        this._explicitlyStoppedRendering = false;
        this._enableSettling = false;
        // Bumped by every wake. draw() compares it to its frame-start value and
        // doesn't settle if a wake happened mid-frame (e.g. from a callback), since
        // that change wasn't advanced.
        this._wakeGeneration = 0;
        // Registered on bound view model instances so their writes restart this instance's loop.
        this._wakeFromViewModel = () => this.wake();
        this._viewModelInstance = null;
        // User-provided global view model instances, keyed by their global view
        // model's name. Globals not present here are still driven by the default
        // instances the runtime seeds; the getter only surfaces instances the user
        // has explicitly set.
        this._globalViewModelInstances = new Map();
        this._dataEnums = null;
        this._tabIndex = null;
        this._prevHasFocus = false;
        this._prevWantsTextInputSession = false;
        // Pointer-down defers the proxy focus: mousedown's default would refocus the canvas and
        // touchstart isn't user activation; pointer-up focuses it.
        this._inPointerDownDrain = false;
        this._focusOptions = {
            allowFocusInterrupt: false,
        };
        // Tracks the semantic tree for the given graphic
        this._semanticTree = null;
        this._accessibilityOverlay = null;
        /**
         * True when an input to the accessibility overlay's artboard→canvas transform
         * (layout fit/alignment/bounds, devicePixelRatio, or layout scale) has changed
         * and the matrix must be recomputed on the next overlay update. Avoids calling
         * computeAlignment every frame when only the semantic tree changed.
         */
        this._overlayTransformDirty = true;
        // Module-level counter for unique instance IDs for semantic overlay containers
        this._instanceId = `${nextRiveInstanceId++}`;
        this.drawOptimization = DrawOptimizationOptions.DrawOnChanged;
        // When true, emits performance.mark/measure entries for load and render.
        this.enablePerfMarks = false;
        // Durations to generate a frame for the last second. Used for performance profiling.
        this.durations = [];
        this.frameTimes = [];
        this.frameCount = 0;
        this.isTouchScrollEnabled = false;
        this.onCanvasResize = (hasZeroSize) => {
            const toggledDisplay = this._hasZeroSize !== hasZeroSize;
            this._hasZeroSize = hasZeroSize;
            if (!hasZeroSize) {
                if (toggledDisplay) {
                    this.resizeDrawingSurfaceToCanvas();
                }
            }
            else if (!this._layout.maxX || !this._layout.maxY) {
                this.resizeToCanvas();
            }
        };
        this.isEditingHostFocused = () => this._keyboardInteractions?.isEditingHostFocused() ?? false;
        this.isFocusWithinCanvas = () => {
            if (typeof document === "undefined") {
                return false;
            }
            // Inside a shadow root, document.activeElement is the shadow host.
            const root = this.canvas instanceof HTMLCanvasElement ? this.canvas.getRootNode() : null;
            const active = (typeof ShadowRoot !== "undefined" && root instanceof ShadowRoot
                ? root.activeElement
                : null) ?? document.activeElement;
            if (!active) {
                return false;
            }
            // Canvas, overlay and the text input proxy.
            if (this._keyboardInteractions) {
                return this._keyboardInteractions.isInFocusDomain(active);
            }
            if (active === this.canvas) {
                return true;
            }
            const overlay = this._accessibilityOverlay?.getSemanticOverlayContainer() ?? null;
            return !!overlay && overlay.contains(active);
        };
        // rAF time of the last frame; 0 makes the next frame start the clock.
        this.lastRenderTime = 0;
        // Tracks the current animation frame request
        this.frameRequestId = null;
        /**
         * Used be draw to track when a second of active rendering time has passed.
         * Used for debugging purposes
         */
        this.renderSecondTimer = 0;
        this._boundDraw = this.draw.bind(this);
        if (typeof document !== 'undefined') {
            this._pageVisibilityHandler = this._onPageVisibilityChange.bind(this);
            document.addEventListener('visibilitychange', this._pageVisibilityHandler);
        }
        this.canvas = params.canvas;
        if (params.canvas.constructor === HTMLCanvasElement) {
            this._observed = observers.add(this.canvas, this.onCanvasResize);
        }
        this._currentCanvasWidth = this.canvas.width;
        this._currentCanvasHeight = this.canvas.height;
        this.src = params.src;
        this.buffer = params.buffer;
        this.riveFile = params.riveFile;
        this.layout = params.layout ?? new Layout();
        this.shouldDisableRiveListeners = !!params.shouldDisableRiveListeners;
        this.shouldDisableGamepad = !!params.shouldDisableGamepad;
        this._gamepadOptions = params.gamepadOptions ?? this._gamepadOptions;
        this.isTouchScrollEnabled = !!params.isTouchScrollEnabled;
        if (params.automaticallyHandleEvents) {
            warnOnce(DeprecationKeys.riveEvents, "The `automaticallyHandleEvents` parameter is deprecated. " +
                riveEventsDeprecationWarning);
        }
        this.automaticallyHandleEvents = !!params.automaticallyHandleEvents;
        this.dispatchPointerExit =
            params.dispatchPointerExit === false
                ? params.dispatchPointerExit
                : this.dispatchPointerExit;
        this.enableMultiTouch = !!params.enableMultiTouch;
        this.drawOptimization = params.drawingOptions ?? this.drawOptimization;
        this._enableSettling = !!params.enableSettling;
        if (this._enableSettling) {
            settlingEnabledInstanceCount++;
        }
        this.enableRiveAssetCDN =
            params.enableRiveAssetCDN === undefined
                ? true
                : params.enableRiveAssetCDN;
        this.deferDecoding = !!params.deferDecoding;
        this.cloud = params.cloud && (0,_runtimeLoader__WEBPACK_IMPORTED_MODULE_3__.cloudOptions)(params.cloud);
        this.enablePerfMarks = !!params.enablePerfMarks;
        if (this.enablePerfMarks)
            _runtimeLoader__WEBPACK_IMPORTED_MODULE_3__.RuntimeLoader.enablePerfMarks = true;
        this._focusOptions = params.focusOptions ?? this._focusOptions;
        this._tabIndex = params.tabIndex ?? null;
        this.xr = !!params.xr;
        if (this.xr)
            _runtimeLoader__WEBPACK_IMPORTED_MODULE_3__.RuntimeLoader.setXRCompatible(true);
        this.deferredRenderer = !!params.enableGPUCanvas || this.xr;
        this.useReplayWorker = (params.useReplayWorker ?? true) && !this.xr;
        this._inkbleedCapable = !!params.enableInkbleed;
        this._inkbleed = this._inkbleedCapable;
        // New event management system
        this.eventManager = new EventManager();
        if (params.onLoad)
            this.on(EventType.Load, params.onLoad);
        if (params.onLoadError)
            this.on(EventType.LoadError, params.onLoadError);
        if (params.onPlay)
            this.on(EventType.Play, params.onPlay);
        if (params.onPause)
            this.on(EventType.Pause, params.onPause);
        if (params.onStop)
            this.on(EventType.Stop, params.onStop);
        if (params.onLoop)
            this.on(EventType.Loop, params.onLoop);
        if (params.onStateChange)
            this.on(EventType.StateChange, params.onStateChange);
        if (params.onAdvance)
            this.on(EventType.Advance, params.onAdvance);
        /**
         * @deprecated Use camelCase'd versions instead.
         */
        if (params.onload && !params.onLoad)
            this.on(EventType.Load, params.onload);
        if (params.onloaderror && !params.onLoadError)
            this.on(EventType.LoadError, params.onloaderror);
        if (params.onplay && !params.onPlay)
            this.on(EventType.Play, params.onplay);
        if (params.onpause && !params.onPause)
            this.on(EventType.Pause, params.onpause);
        if (params.onstop && !params.onStop)
            this.on(EventType.Stop, params.onstop);
        if (params.onloop && !params.onLoop)
            this.on(EventType.Loop, params.onloop);
        if (params.onstatechange && !params.onStateChange)
            this.on(EventType.StateChange, params.onstatechange);
        /**
         * Asset loading
         */
        if (params.assetLoader)
            this.assetLoader = params.assetLoader;
        // Hook up the task queue
        this.taskQueue = new TaskQueueManager(this.eventManager);
        this.init({
            src: this.src,
            buffer: this.buffer,
            riveFile: this.riveFile,
            autoplay: params.autoplay,
            autoBind: params.autoBind,
            stateMachine: params.stateMachine,
            animations: params.animations,
            stateMachines: params.stateMachines,
            artboard: params.artboard,
            useOffscreenRenderer: params.useOffscreenRenderer,
            tabIndex: params.tabIndex,
            semanticsMode: params.semanticsMode,
            semanticsOptions: params.semanticsOptions,
            enableGPUCanvas: this.deferredRenderer,
        });
    }
    get viewModelCount() {
        return this.file.viewModelCount();
    }
    // Alternative constructor to build a Rive instance from an interface/object
    static new(params) {
        warnOnce(DeprecationKeys.legacyConstructors, "This function is deprecated: please use `new Rive({})` instead");
        return new Rive(params);
    }
    /**
     * @experimental Turns on semantics and the accessibility overlay for this
     * instance. Idempotent; safe to call before or after load. Use this to drive
     * a consumer-controlled accessibility toggle when constructed with the
     * default {@link SemanticMode.Disabled}.
     */
    enableSemantics() {
        this.wake();
        this.semanticsMode = _semantics__WEBPACK_IMPORTED_MODULE_4__.SemanticMode.Enabled;
        this.activateSemantics();
    }
    activateSemantics() {
        if (this._semanticsActive || this.semanticsMode === _semantics__WEBPACK_IMPORTED_MODULE_4__.SemanticMode.Disabled) {
            return;
        }
        this._semanticsActive = true;
        this.syncSemanticsOnStateMachines();
    }
    syncSemanticsOnStateMachines() {
        if (!this._semanticsActive || !this.animator) {
            return;
        }
        for (const stateMachine of this.animator.stateMachines) {
            stateMachine.enableSemantics();
        }
    }
    /**
     * Tears down the semantic tree and accessibility overlay. The overlay captures the
     * active state machine in its action closures, so it must not outlive the
     * instances it points at (reset/load delete them)
     */
    cleanupSemantics() {
        this._semanticTree = null;
        if (this._accessibilityOverlay) {
            this._accessibilityOverlay.destroy();
            this._accessibilityOverlay = null;
        }
    }
    // Event handler for when audio context becomes available
    onSystemAudioChanged() {
        this.volume = this._volume;
    }
    // Initializes the Rive object either from constructor or load()
    init({ src, buffer, riveFile, stateMachine, animations, stateMachines, artboard, autoplay = false, useOffscreenRenderer = false, autoBind = false, tabIndex, semanticsMode, semanticsOptions, enableGPUCanvas, }) {
        if (this.destroyed) {
            return;
        }
        // Validated before any state changes, so a call with no source leaves a
        // running instance untouched.
        if (!src && !buffer && !riveFile) {
            throw new RiveError(Rive.missingErrorMessage);
        }
        // Reload releases the outgoing file in the same order cleanup() uses:
        // artboard, then the renderer's session, then the file. The artboard goes
        // first because it holds an rcp<File> and its resources came from the
        // session about to be released. stop() has already deleted the animation
        // and state machine instances; reload deliberately skips cleanupInstances(),
        // which would also drop the event listeners load() keeps in place.
        if (this.artboard) {
            // Free GPU-backed resources with their own context current. No-op on
            // the canvas2d build.
            this.renderer?.bindContext?.();
            this.animator?.stop();
            this.artboard.delete();
            this.artboard = null;
        }
        // Detach before the session is deleted: the handle dies with it.
        if (this.renderer) {
            this.renderer.detachSession?.();
        }
        this.releaseCurrentRiveFile(/* isTeardown */ false);
        this.src = src;
        this.buffer = buffer;
        this.riveFile = riveFile;
        // initData flips this if it ends up importing the file itself.
        this.ownsRiveFile = false;
        // Sticky across reloads so a constructor-set flag survives; an explicit
        // `false` still turns it off.
        this.deferredRenderer = enableGPUCanvas ?? this.deferredRenderer;
        this._tabIndex = tabIndex ?? null;
        this.semanticsMode = semanticsMode ?? _semantics__WEBPACK_IMPORTED_MODULE_4__.SemanticMode.Disabled;
        this.semanticsOptions = semanticsOptions ?? this.semanticsOptions;
        // Names of the animations and state machines that should be initialized
        const { startingAnimationNames, startingStateMachineNames } = resolveStartingPlayback({
            stateMachine,
            animations,
            stateMachines,
        });
        // Ensure loaded is marked as false if loading new file
        this.loaded = false;
        this.readyForPlaying = false;
        this.lastRenderTime = 0;
        // Ensure the runtime is loaded. On WebGPU, also wait for a device, which
        // is replaced asynchronously after the last one was lost; a failure
        // surfaces when the renderer is made.
        _runtimeLoader__WEBPACK_IMPORTED_MODULE_3__.RuntimeLoader.awaitInstance()
            .then((runtime) => runtime.initWebGPU
            ? runtime.initWebGPU().then(() => runtime, () => runtime)
            : runtime)
            .then((runtime) => {
            if (this.destroyed) {
                return;
            }
            this.runtime = runtime;
            runtime.onAssetChange = Rive.wakeSettledInstances;
            this.removeRiveListeners();
            // load() reinitializes without cleanupInstances(); drop any stale overlay
            // bound to the previous file's state machines (no-op on first construct).
            this.cleanupSemantics();
            this.deleteRiveRenderer();
            // Read before making the renderer: a WebGPU canvas with no size comes
            // back from it 1x1.
            const unsized = !(this.canvas.width || this.canvas.height);
            // Get the canvas where you want to render the animation and create a renderer
            if (this.enablePerfMarks)
                performance.mark('rive:make-renderer:start');
            try {
                // Always immediate at creation; a deferred file attaches its session
                // to this renderer once the file has loaded.
                this.renderer = this.runtime.makeRenderer(this.canvas, useOffscreenRenderer, {
                    inkbleed: this._inkbleedCapable,
                    xr: this.xr,
                    // An immediate file would only re-import for the worker.
                    replayWorker: this.deferredRenderer &&
                        (this.riveFile?.deferredRequested ?? true) &&
                        this.useReplayWorker,
                    onCanvasSizeLimited: (width, height) => this.followRendererResize(width, height),
                    // Draws notice a restored context, so one has to be scheduled.
                    onContextRestored: () => {
                        this.removeFromSettledInstances();
                        if (!this._explicitlyStoppedRendering) {
                            this.scheduleRendering();
                        }
                    },
                });
                if (!this.renderer) {
                    throw new Error("Renderer is null, cannot render Rive on the canvas.");
                }
            }
            catch (e) {
                console.error(e);
                throw new RiveError(this.runtime.initWebGPU
                    ? "Unable to create the renderer, your environment may not support WebGPU. Try the @rive-app/webgl2 runtime as an alternative."
                    : "Unable to create the renderer, your environment may not support WebGL. Try the @rive-app/canvas runtime as an alternative.");
            }
            if (this._inkbleedCapable) {
                this.applyInkbleed();
            }
            if (this.enablePerfMarks) {
                performance.mark('rive:make-renderer:end');
                performance.measure('rive:make-renderer', 'rive:make-renderer:start', 'rive:make-renderer:end');
            }
            // Initial size adjustment based on devicePixelRatio if no width/height are
            // specified explicitly
            if (unsized) {
                this.resizeDrawingSurfaceToCanvas();
            }
            // Load Rive data from a source uri or a data buffer
            this.initData(artboard, startingAnimationNames, startingStateMachineNames, autoplay, autoBind)
                .then((hasInitialized) => {
                if (hasInitialized) {
                    return this.setupRiveListeners();
                }
            })
                .catch((e) => {
                // initData already catches RiveErrors for load issues like artboard/state machine initialization
                // failures, so just console error and catch here so we don't double-fire the LoadError event
                console.error(e);
            });
        })
            .catch((e) => {
            this.eventManager.fire({ type: EventType.LoadError, data: e.message });
        });
    }
    /**
     * Setup Rive Listeners on the canvas
     * @param riveListenerOptions - Enables TouchEvent events on the canvas. Set to true to allow
     * touch scrolling on the canvas element on touch-enabled devices
     * i.e. { isTouchScrollEnabled: true }
     */
    setupRiveListeners(riveListenerOptions) {
        if (this.eventCleanup) {
            this.eventCleanup();
        }
        this.cleanupKeyboardInteractions();
        if (!this.shouldDisableRiveListeners) {
            const playingStateMachines = this.animator.stateMachines.filter((sm) => sm.playing);
            const activeStateMachines = playingStateMachines
                .filter((sm) => this.runtime.hasListeners(sm.instance))
                .map((sm) => sm.instance);
            let touchScrollEnabledOption = this.isTouchScrollEnabled;
            let dispatchPointerExit = this.dispatchPointerExit;
            let enableMultiTouch = this.enableMultiTouch;
            if (riveListenerOptions &&
                "isTouchScrollEnabled" in riveListenerOptions) {
                touchScrollEnabledOption = riveListenerOptions.isTouchScrollEnabled;
            }
            this.eventCleanup = (0,_utils__WEBPACK_IMPORTED_MODULE_5__.registerTouchInteractions)({
                canvas: this.canvas,
                artboard: this.artboard,
                stateMachines: activeStateMachines,
                renderer: this.renderer,
                rive: this.runtime,
                fit: this._layout.runtimeFit(this.runtime),
                alignment: this._layout.runtimeAlignment(this.runtime),
                isTouchScrollEnabled: touchScrollEnabledOption,
                dispatchPointerExit: dispatchPointerExit,
                enableMultiTouch: enableMultiTouch,
                layoutScaleFactor: this._layout.layoutScaleFactor,
                advanceAndDrain: this.advanceAndDrainForPointer.bind(this),
                wake: this.wake.bind(this),
                summonKeyboard: this.summonKeyboardForGesture.bind(this),
                isTextProxyFocused: this.isEditingHostFocused,
            });
            this.ensureKeyboardInteractions();
            this.ensureGamepadInteractions();
        }
    }
    // Assumes a single state machine drives focus.
    get focusStateMachine() {
        return this.animator.stateMachines.find((sm) => sm.playing && sm.hasFocusNodes);
    }
    /**
     * Wire keyboard interactions when a playing state machine has focus nodes.
     * Called at listener setup and lazily each frame so late-bound bindable artboards work.
     */
    ensureKeyboardInteractions() {
        if (this._keyboardInteractions ||
            this.shouldDisableRiveListeners ||
            typeof window === "undefined" ||
            !(this.canvas instanceof HTMLCanvasElement)) {
            return;
        }
        const smWithFocusNodes = this.focusStateMachine;
        if (!smWithFocusNodes) {
            return;
        }
        const currentCanvasTabIndex = this.canvas.tabIndex;
        if (currentCanvasTabIndex === -1 || isNaN(currentCanvasTabIndex)) {
            this.canvas.tabIndex = (this._tabIndex !== null ? this._tabIndex : 0);
        }
        this._keyboardInteractions = new _utils__WEBPACK_IMPORTED_MODULE_5__.KeyboardInteractions({
            canvas: this.canvas,
            stateMachine: smWithFocusNodes.instance,
            hasFocusNodes: true,
            getOverlayElement: () => this._accessibilityOverlay?.getSemanticOverlayContainer() ?? null,
            onInput: () => this.wake(),
        });
    }
    /** Runs inside touchend/mouseup so focusing the proxy raises the mobile keyboard. */
    summonKeyboardForGesture() {
        if (!this._keyboardInteractions)
            return;
        const activeSm = this.focusStateMachine;
        if (!activeSm)
            return;
        if (this.wantsTextInputSession(activeSm.focusState().expectsTextInput)) {
            this._keyboardInteractions.summonForPointer();
        }
    }
    /** expectsTextInput (not key listeners alone), and with semantics on a textField. */
    wantsTextInputSession(expectsTextInput) {
        if (!expectsTextInput)
            return false;
        const node = this._semanticTree?.focusedNode();
        return node === undefined || node.role === _semantics__WEBPACK_IMPORTED_MODULE_4__.SemanticRole.textField;
    }
    advanceAndDrainForPointer(elapsedTime, options) {
        this.wake();
        if (!options?.pointerDown) {
            this.advanceAndReportChanges(elapsedTime);
            return;
        }
        this._inPointerDownDrain = true;
        try {
            this.advanceAndReportChanges(elapsedTime);
        }
        finally {
            this._inPointerDownDrain = false;
        }
    }
    cleanupKeyboardInteractions() {
        if (this._keyboardInteractions) {
            this._keyboardInteractions.cleanup();
            this._keyboardInteractions = null;
        }
        this._prevWantsTextInputSession = false;
        this._accessibilityOverlay?.releaseEditingHost(null, null);
    }
    // Survives play/pause/stop so the state machine only receives missed changes on resume.
    ensureGamepadInteractions() {
        if (this._gamepadInteractions ||
            this.shouldDisableGamepad ||
            this.shouldDisableRiveListeners) {
            return;
        }
        this._gamepadInteractions = new _utils__WEBPACK_IMPORTED_MODULE_5__.GamepadInteractions({
            requireFocus: !!this._gamepadOptions.requireFocus,
            isFocusWithin: this.isFocusWithinCanvas,
            onPadConnected: () => this.wake(),
        });
    }
    cleanupGamepadInteractions() {
        this._gamepadInteractions?.dispose();
        this._gamepadInteractions = null;
    }
    /**
     * Remove Rive Listeners setup on the canvas
     */
    removeRiveListeners() {
        if (this.eventCleanup) {
            this.eventCleanup();
            this.eventCleanup = null;
        }
        this.cleanupKeyboardInteractions();
    }
    /**
     * If the instance has audio and the system audio is not ready
     * we hook the instance to the audio manager
     */
    initializeAudio() {
        // Initialize audio if needed
        if (audioManager.status == SystemAudioStatus.UNAVAILABLE) {
            if (this.file.hasAudio ||
                (this.artboard?.hasAudio && this._audioEventListener === null)) {
                this._audioEventListener = {
                    type: EventType.AudioStatusChange,
                    callback: () => this.onSystemAudioChanged(),
                };
                audioManager.add(this._audioEventListener);
                audioManager.establishAudio();
            }
        }
    }
    initArtboardSize() {
        if (!this.artboard)
            return;
        // Use preset values if they are not undefined
        this._artboardWidth = this.artboard.width =
            this._artboardWidth || this.artboard.width;
        this._artboardHeight = this.artboard.height =
            this._artboardHeight || this.artboard.height;
    }
    // Initializes runtime with Rive data and preps for playing.
    // Returns true for successful initialization.
    async initData(artboardName, animationNames, stateMachineNames, autoplay, autoBind) {
        try {
            // A caller-supplied riveFile is theirs to release; one we import here is
            // ours, which matters if a deferred fallback replaces it below.
            this.ownsRiveFile = this.riveFile == null;
            if (this.ownsRiveFile) {
                const riveFile = new RiveFile({
                    src: this.src,
                    buffer: this.buffer,
                    enableRiveAssetCDN: this.enableRiveAssetCDN,
                    deferDecoding: this.deferDecoding,
                    cloud: this.cloud,
                    assetLoader: this.assetLoader,
                    enablePerfMarks: this.enablePerfMarks,
                    // The instance owns this file, so its flag is the file's flag.
                    enableGPUCanvas: this.deferredRenderer,
                    xr: this.xr,
                });
                this.riveFile = riveFile;
                await riveFile.init();
                if (this.destroyed) {
                    // In the very unlikely scenario where the rive file created by this Rive is shared by
                    // another rive file, we only want to destroy it if this file is the only owner.
                    riveFile.destroyIfUnused();
                    return false;
                }
            }
            // May replace this.riveFile with a re-import, so it runs before the
            // instance takes its reference. Skipped unless something deferred is in
            // play, so the default path stays synchronous through to the load event.
            if (this.riveFile.deferredSession !== null ||
                this.deferredRenderer ||
                this.renderer?.replaysOnWorker?.() === true) {
                // Asked for when the runtime loaded, so the wait overlapped the fetch
                // and import.
                if (this.renderer?.replaysOnWorker?.() === true) {
                    await _runtimeLoader__WEBPACK_IMPORTED_MODULE_3__.RuntimeLoader.awaitReplayCaps();
                }
                if (!this.destroyed) {
                    await this.resolveDeferredRendering();
                }
                if (this.destroyed) {
                    // cleanup() ran during a re-import. Taking a reference now would
                    // resurrect a file this instance is never going to draw. Only ours
                    // to release — a caller-supplied file stays theirs.
                    if (this.ownsRiveFile) {
                        this.riveFile?.destroyIfUnused();
                    }
                    return false;
                }
            }
            this.file = this.riveFile.getInstance();
            // Initialize and draw frame
            this.initArtboard(artboardName, animationNames, stateMachineNames, autoplay, autoBind);
            // Initialize the artboard size
            this.initArtboardSize();
            // Check for audio
            this.initializeAudio();
            if (this.semanticsMode === _semantics__WEBPACK_IMPORTED_MODULE_4__.SemanticMode.Enabled) {
                this.activateSemantics();
            }
            else if (this._semanticsActive) {
                this.syncSemanticsOnStateMachines();
            }
            // Everything's set up, emit a load event
            try {
                this.loaded = true;
                this.eventManager.fire({
                    type: EventType.Load,
                    data: this.src ?? "buffer",
                });
            }
            catch (e) {
                // If any synchronous errors surface from the user-supplied onLoad callback,
                // this will console.error the error but will not invoke LoadError (onLoadError).
                // Notably, this will not interfere with Rive rendering
                console.error(e);
            }
            // Only initialize paused state machines after the load event has been fired
            // to allow users to initialize inputs and view models before the first advance
            this.animator.advanceIfPaused();
            // Flag ready for playback commands and clear the task queue; this order
            // is important or it may infinitely recurse
            this.readyForPlaying = true;
            this.taskQueue.process();
            this.drawFrame();
            return true;
        }
        catch (error) {
            // Invoke LoadError for errors with loading the configured Artboard + State Machine
            const msg = resolveErrorMessage(error);
            this.eventManager.fire({ type: EventType.LoadError, data: msg });
            return Promise.reject(msg);
        }
    }
    /**
     * Settles which rendering mode this Rive instance runs in. The file dictates: its rendering mode
     * is fixed at import, and an immediate renderer silently drops a deferred
     * file's resources. Every mismatch warns and degrades to something that
     * renders, so users shouldn't have a blank canvas. A fallback self-reimport replaces `this.riveFile`;
     * only a file this instance imported is released when that happens.
     */
    async resolveDeferredRendering() {
        const file = this.riveFile;
        const ownsFile = this.ownsRiveFile;
        const renderer = this.renderer;
        const session = file.deferredSession;
        // A canvas on the replay worker can only draw what a session records.
        const deferredOnly = renderer?.replaysOnWorker?.() === true;
        if (session === null) {
            if (deferredOnly) {
                console.warn("Rive: this canvas draws on the replay worker, which only replays GPU Canvas files. Re-importing the file with `enableGPUCanvas: true` for this instance.");
                const { attached } = await this.attachDeferredCopy(file, renderer);
                if (attached && ownsFile) {
                    file.destroyIfUnused();
                }
                return;
            }
            // No second warning when the file asked for deferred and the build
            // could not honor it; the unsupported-build warning already fired, and
            // telling the user to set a flag they set would mislead.
            if (this.deferredRenderer && !file.deferredRequested) {
                console.warn("Rive: `enableGPUCanvas: true` was ignored because this RiveFile was imported without it. The mode is fixed at import: construct the RiveFile with `enableGPUCanvas: true` to opt in.");
            }
            return;
        }
        if (!this.deferredRenderer) {
            console.warn("Rive: this RiveFile was imported with `enableGPUCanvas: true`, so this instance renders deferred even though `enableGPUCanvas` is false on the instance. An immediate renderer would drop the file's deferred resources and draw nothing.");
        }
        const attachSession = renderer?.attachSession;
        if (typeof attachSession !== "function") {
            // Offscreen renderers share one context across canvases, which a session
            // cannot record for. An immediate copy of the file still renders.
            console.warn("Rive: this renderer cannot replay a deferred session (`useOffscreenRenderer` is not supported with deferred rendering). Re-importing the file in immediate mode for this instance.");
            const immediate = await file.reimport(false);
            if (this.destroyed) {
                // cleanup() ran while we were importing; nothing will use this copy.
                immediate.destroyIfUnused();
                return;
            }
            this.riveFile = immediate;
            this.ownsRiveFile = true;
            if (ownsFile) {
                // Nothing else can reach the deferred import we just walked away from.
                file.destroyIfUnused();
            }
            return;
        }
        // Never re-offered once claimed, even if that renderer is gone: the
        // resources the session's stream refers to died with it.
        if (!file.sessionClaimed && attachSession.call(renderer, session)) {
            file.claimSession();
            return;
        }
        // Bound to another instance. Re-import from the retained buffer into a
        // session of our own.
        file.warnBoundElsewhereOnce();
        const { copy, attached } = await this.attachDeferredCopy(file, renderer);
        if (attached || this.destroyed) {
            return;
        }
        if (deferredOnly) {
            console.warn("Rive: could not attach the re-imported file's deferred session to this canvas, which draws on the replay worker and has no immediate fallback.");
            return;
        }
        // The copy's session could not take this canvas either (this renderer
        // already holds one). An immediate re-import still renders; a deferred file
        // on an immediate renderer would drop its resources and draw nothing.
        console.warn("Rive: could not attach the re-imported file's deferred session to this canvas; falling back to immediate rendering for this instance.");
        // If a leftover session is why the attach failed, it would keep routing
        // the immediate file's draws into its recorder, which drops them.
        renderer.detachSession?.();
        const fallback = await file.reimport(false);
        // The deferred copy was only ever ours, so it always goes.
        copy.destroyIfUnused();
        if (this.destroyed) {
            fallback.destroyIfUnused();
            return;
        }
        this.riveFile = fallback;
        this.ownsRiveFile = true;
        if (ownsFile) {
            file.destroyIfUnused();
        }
    }
    // Reloads what this instance was playing. State the reload does not carry,
    // such as a view model instance bound by hand, starts over.
    reloadForRestoredContext() {
        // A copy re-imported for this instance kept no source to reload from.
        const riveFile = this.ownsRiveFile ? undefined : this.riveFile;
        if (!this.src && !this.buffer && !riveFile) {
            this.stopRendering();
            if (!Rive.replayContextLostWarned) {
                Rive.replayContextLostWarned = true;
                console.warn("Rive: the replay worker's WebGL context was restored, but this instance has no `src` or `buffer` to reload from, so its canvas stays blank.");
            }
            return;
        }
        this.load({
            src: this.src,
            buffer: this.buffer,
            riveFile,
            artboard: this.activeArtboard,
            animations: this.playingAnimationNames.concat(this.pausedAnimationNames),
            stateMachines: this.playingStateMachineNames.concat(this.pausedStateMachineNames),
            autoplay: this.isPlaying,
            autoBind: this._viewModelInstance !== null,
            enableGPUCanvas: this.deferredRenderer,
        });
    }
    /**
     * Re-imports `file` deferred and attaches the copy's session to `renderer`.
     * The copy becomes this instance's file either way, unless the instance was
     * destroyed while it imported.
     */
    async attachDeferredCopy(file, renderer) {
        const copy = await file.reimport(true);
        if (this.destroyed) {
            // The renderer was deleted while we imported; attaching to it would hand
            // embind a deleted object.
            copy.destroyIfUnused();
            return { copy, attached: false };
        }
        this.riveFile = copy;
        this.ownsRiveFile = true;
        const copySession = copy.deferredSession;
        const attached = copySession !== null && renderer.attachSession?.(copySession) === true;
        if (attached) {
            copy.claimSession();
        }
        return { copy, attached };
    }
    // Initialize for playback
    initArtboard(artboardName, animationNames, stateMachineNames, autoplay, autoBind) {
        if (!this.file) {
            return;
        }
        // Fetch the artboard
        const rootArtboard = artboardName
            ? this.file.artboardByName(artboardName)
            : this.file.defaultArtboard();
        // Check we have a working artboard
        if (!rootArtboard) {
            throw new RiveError("Invalid artboard name or no default artboard");
        }
        this.artboard = rootArtboard;
        rootArtboard.volume = this._volume * audioManager.systemVolume;
        this.reportDisplayScale();
        // A new artboard has to be drawn, so a settled loop restarts.
        this.wake();
        // Initialize the animator
        this.animator = new Animator(this.runtime, this.artboard, this.eventManager);
        this.animator.onInputChange = () => this.wake();
        // Initialize the animations; as loaded hasn't happened yet, we need to
        // suppress firing the play/pause events until the load event has fired. To
        // do this we tell the animator to suppress firing events, and add event
        // firing to the task queue.
        let instanceNames;
        if (animationNames.length > 0 || stateMachineNames.length > 0) {
            instanceNames = animationNames.concat(stateMachineNames);
            this.animator.initLinearAnimations(animationNames, autoplay);
            this.animator.initStateMachines(stateMachineNames, autoplay, this._semanticsActive);
        }
        else {
            instanceNames = [this.animator.atLeastOne(autoplay, false, this._semanticsActive)];
        }
        // Queue up firing the playback events
        this.taskQueue.add({
            event: {
                type: autoplay ? EventType.Play : EventType.Pause,
                data: instanceNames,
            },
        });
        if (autoBind) {
            // Set the main view model instance (if the artboard has one)...
            const viewModel = this.file.defaultArtboardViewModel(rootArtboard);
            if (viewModel !== null) {
                const runtimeInstance = viewModel.defaultInstance();
                if (runtimeInstance !== null) {
                    const viewModelInstance = new ViewModelInstance(runtimeInstance, null);
                    (0,_utils__WEBPACK_IMPORTED_MODULE_5__.createFinalization)(viewModelInstance, viewModelInstance.runtimeInstance);
                    this.setViewModelInstance(viewModelInstance);
                }
            }
            // ...and a default instance for each global view model (no longer
            // auto-created by the runtime), then apply everything in one rebind.
            for (const name of this.file.globalViewModelNames()) {
                const globalViewModel = this.file.viewModelByName(name);
                if (globalViewModel !== null) {
                    const instance = new ViewModel(globalViewModel).defaultInstance();
                    if (instance !== null) {
                        this.setGlobalViewModelInstance(name, instance);
                    }
                }
            }
            this.bind();
        }
    }
    // Draws the current artboard frame
    drawFrame() {
        // A settled instance resumes its loop from this frame, and a frame that
        // called this from a callback doesn't settle.
        this.removeFromSettledInstances();
        this._wakeGeneration++;
        // The session's own callback draws its frames, and nothing may be drawn
        // into them between two.
        if (this.inXR) {
            return;
        }
        if (document?.timeline?.currentTime) {
            if (this.loaded && this.artboard && !this.frameRequestId) {
                this.draw(null);
                this.runtime?.resolveAnimationFrame();
            }
        }
        else {
            this.scheduleRendering();
        }
    }
    // The renderer shrank the canvas from width x height because it can't draw
    // it at that size (WebGPU, past the device's texture limit). Bounds taken
    // from the canvas follow, so the artboard is laid out for the size drawn.
    followRendererResize(width, height) {
        // Measured against the size asked for, so repeated shrinks don't compound,
        // and along the longer side, where the fit's rounding matters least.
        this._sizeLimitedCanvas = {
            width: this.canvas.width,
            height: this.canvas.height,
            scale: Math.max(this.canvas.width, this.canvas.height) /
                Math.max(width, height),
        };
        this._overlayTransformDirty = true;
        this.reportDisplayScale();
        if (!this._layout) {
            return;
        }
        const { minX, minY, maxX, maxY } = this._layout;
        if (minX === 0 && minY === 0 && maxX === width && maxY === height) {
            this.resizeToCanvas();
            this._currentCanvasWidth = this.canvas.width;
            this._currentCanvasHeight = this.canvas.height;
        }
    }
    _canvasSizeChanged() {
        let changed = false;
        if (this.canvas) {
            if (this.canvas.width !== this._currentCanvasWidth) {
                this._currentCanvasWidth = this.canvas.width;
                changed = true;
            }
            if (this.canvas.height !== this._currentCanvasHeight) {
                this._currentCanvasHeight = this.canvas.height;
                changed = true;
            }
        }
        return changed;
    }
    // Content the artboard's change flag cannot see: ore and GPU canvas commands
    // scripts record straight into the session. Must be read before the renderer
    // clears — clearing marks the stream, so a later read is true every frame.
    _deferredWorkPending() {
        return this.riveFile?.deferredSession?.recordedThisFrame() ?? false;
    }
    /** Rive can move focus on its own, so reconcile the text session and DOM focus each frame. */
    pollFocusState() {
        this.ensureKeyboardInteractions();
        const ki = this._keyboardInteractions;
        const activeSm = ki ? this.focusStateMachine : undefined;
        if (!ki || !activeSm || !(this.canvas instanceof HTMLCanvasElement)) {
            this._prevHasFocus = false;
            this._prevWantsTextInputSession = false;
            return;
        }
        const { hasFocus, expectsTextInput } = activeSm.focusState();
        this.syncTextInputSession(ki, this.wantsTextInputSession(expectsTextInput));
        this.syncRiveFocus(ki, this.canvas, hasFocus);
    }
    /** Begin/end the text session on wantsSession edges; decorate the proxy while it has DOM focus. */
    syncTextInputSession(ki, wantsSession) {
        const host = ki.editingHost;
        const overlay = this._accessibilityOverlay;
        if (wantsSession) {
            const began = !this._prevWantsTextInputSession;
            if (began) {
                // In-domain or opted-in only; during pointer-down, pointer-up focuses instead.
                const focusProxy = !this._inPointerDownDrain &&
                    (ki.isInFocusDomain(document.activeElement) ||
                        !!this._focusOptions.allowFocusInterrupt);
                ki.beginTextInputSession(focusProxy);
            }
            // The <input> proxy stands in for the semantic DOM field only while it holds DOM focus.
            if (overlay && this._semanticTree) {
                if (host.hasDomFocus()) {
                    overlay.syncEditingHost(this._semanticTree, host, began || !overlay.hasEditingHost());
                }
                else if (overlay.hasEditingHost()) {
                    overlay.releaseEditingHost(this._semanticTree, host);
                }
            }
        }
        else if (this._prevWantsTextInputSession) {
            // Overlay hand-off first, ahead of endTextInputSession's park-on-canvas fallback.
            overlay?.releaseEditingHost(this._semanticTree, host);
            ki.endTextInputSession();
        }
        this._prevWantsTextInputSession = wantsSession;
    }
    /** Mirror Rive's hasFocus into the keyboard session state and, on opt-in, canvas focus. */
    syncRiveFocus(ki, canvas, hasFocus) {
        if (hasFocus) {
            ki.notifyRiveFocused();
            // Pull focus from outside Rive only with allowFocusInterrupt.
            if (!this._prevHasFocus) {
                if (!ki.isInFocusDomain(document.activeElement) &&
                    this._focusOptions.allowFocusInterrupt) {
                    canvas.focus();
                }
                this._prevHasFocus = true;
            }
        }
        else {
            this._prevHasFocus = false;
            // Rive released focus internally (e.g. a state change): drop the Tab trap so the next
            // Tab leaves the canvas.
            if (ki.focusSessionState === _utils__WEBPACK_IMPORTED_MODULE_5__.FocusSessionState.RiveFocused) {
                ki.setFocusSessionState(_utils__WEBPACK_IMPORTED_MODULE_5__.FocusSessionState.NotFocused);
            }
        }
    }
    /**
     * Handles important sequence of reporting Rive events, advancing the state machine or animation, and invoking various callbacks
     * due to state changes, view model property changes, etc.
     *
     * @param elapsedTime time to advance the state machine by
     * @param frameTime the rAF timestamp; omitted by pointer drains, which skip gamepad polling.
     * @returns false when only state machines are playing and none has anything left to animate
     */
    advanceAndReportChanges(elapsedTime, frameTime) {
        // - Advance non-paused animations by the elapsed number of seconds
        // - Advance any animations that require scrubbing
        // - Advance to the first frame even when autoplay is false
        const activeAnimations = this.animator.animations
            .filter((a) => a.playing || a.needsScrub)
            // The scrubbed animations must be applied first to prevent weird artifacts
            // if the playing animations conflict with the scrubbed animating attribuates.
            .sort((first) => (first.needsScrub ? -1 : 1));
        for (const animation of activeAnimations) {
            animation.advance(elapsedTime);
            if (animation.instance.didLoop) {
                animation.loopCount += 1;
            }
            animation.apply(1.0);
        }
        // - Advance non-paused state machines by the elapsed number of seconds
        // - Advance to the first frame even when autoplay is false
        const activeStateMachines = this.animator.stateMachines.filter((a) => a.playing);
        let needsAdvance = activeAnimations.length > 0 || activeStateMachines.length === 0;
        // Gamepad input lands before this frame's advance.
        // Also, frameTime is not passed for other places this function is called (i.e. after pointer events)
        if (frameTime !== undefined) {
            this._gamepadInteractions?.handleGamepadInputs(frameTime, this.gamepadStateMachine?.instance);
        }
        // Instrument the first 3 frames so the Performance timeline shows precise
        // per-call latency for advance, draw, and flush without polluting the trace.
        const _perfFrame = this.enablePerfMarks && this.frameCount < 3 ? this.frameCount : -1;
        for (const stateMachine of activeStateMachines) {
            // Check for events before the current frame's state machine advance
            const numEventsReported = stateMachine.reportedEventCount();
            if (numEventsReported) {
                for (let i = 0; i < numEventsReported; i++) {
                    const event = stateMachine.reportedEventAt(i);
                    if (event) {
                        if (event.type === RiveEventType.OpenUrl) {
                            this.eventManager.fire({
                                type: EventType.RiveEvent,
                                data: event,
                            });
                            // Handle the event side effect if explicitly enabled
                            if (this.automaticallyHandleEvents) {
                                const newAnchorTag = document.createElement("a");
                                const { url, target } = event;
                                const sanitizedUrl = (0,_utils__WEBPACK_IMPORTED_MODULE_5__.sanitizeUrl)(url);
                                url && newAnchorTag.setAttribute("href", sanitizedUrl);
                                target && newAnchorTag.setAttribute("target", target);
                                if (sanitizedUrl && sanitizedUrl !== _utils__WEBPACK_IMPORTED_MODULE_5__.BLANK_URL) {
                                    newAnchorTag.click();
                                }
                            }
                        }
                        else {
                            this.eventManager.fire({
                                type: EventType.RiveEvent,
                                data: event,
                            });
                        }
                    }
                }
            }
            if (_perfFrame >= 0)
                performance.mark(`rive:sm-advance:start:f${_perfFrame}`);
            if (stateMachine.advanceAndApply(elapsedTime) !== false) {
                needsAdvance = true;
            }
            if (_perfFrame >= 0) {
                performance.mark(`rive:sm-advance:end:f${_perfFrame}`);
                performance.measure(`rive:sm-advance:f${_perfFrame}`, `rive:sm-advance:start:f${_perfFrame}`, `rive:sm-advance:end:f${_perfFrame}`);
            }
            if (this._semanticsActive) {
                const diff = stateMachine.drainSemanticsDiff();
                if (diff) {
                    if (!this._semanticTree) {
                        this._semanticTree = new _semantics__WEBPACK_IMPORTED_MODULE_4__.SemanticTreeModel();
                    }
                    this._semanticTree.applyDiff(diff);
                }
            }
        }
        // Update the accessibility overlay after all state machines have
        // been advanced and their diffs applied to the tree model.
        if (this._semanticsActive &&
            this._semanticTree &&
            activeStateMachines.length > 0 &&
            this.canvas instanceof HTMLCanvasElement) {
            if (!this._accessibilityOverlay) {
                const mainSm = activeStateMachines[0];
                this._accessibilityOverlay = new _semantics__WEBPACK_IMPORTED_MODULE_4__.AccessibilityOverlay({
                    canvas: this.canvas,
                    instanceId: this._instanceId,
                    semanticsOptions: this.semanticsOptions,
                    allowFocusInterrupt: this._focusOptions.allowFocusInterrupt,
                    isEditingHostFocused: this.isEditingHostFocused,
                    fireAction: (nodeId, actionType) => {
                        mainSm.fireSemanticAction(nodeId, actionType);
                    },
                    requestFocus: (nodeId) => mainSm.focusSemanticNode(nodeId),
                    clearFocus: () => mainSm.clearFocus(),
                });
            }
            const overlayChange = this._accessibilityOverlay?.needsUpdate(this._semanticTree);
            if (overlayChange || this._overlayTransformDirty) {
                // Only recompute the artboard→canvas transform when something that
                // affects it changed (canvas geometry or a layout/dpr input). When only
                // the semantic tree changed we pass null and reuse the existing CSS
                // transform on the overlay container.
                let forwardMat = null;
                if (overlayChange?.layoutChanged || this._overlayTransformDirty) {
                    const fit = this._layout.runtimeFit(this.runtime);
                    const alignment = this._layout.runtimeAlignment(this.runtime);
                    forwardMat = this.runtime.computeAlignment(fit, alignment, {
                        minX: this._layout.minX,
                        minY: this._layout.minY,
                        maxX: this._layout.maxX,
                        maxY: this._layout.maxY,
                    }, this.artboard.bounds, this.canvasPixelRatio * this._layout.layoutScaleFactor);
                    this._overlayTransformDirty = false;
                }
                this._accessibilityOverlay.update(this._semanticTree, forwardMat, this.canvasPixelRatio, this.artboard.bounds, overlayChange);
                forwardMat?.delete();
            }
        }
        // For linear animations that have been applied to the artboard, advance it
        // by the elapsed time.
        if (this.animator.stateMachines.length == 0) {
            this.artboard.advance(elapsedTime);
        }
        // Check for any animations that looped
        this.animator.handleLooping();
        // Check for any state machines that had a state change
        this.animator.handleStateChanges();
        // Report advanced time
        this.animator.handleAdvancing(elapsedTime);
        // Poll focus state to see whether or not to blur or pull up a virtual keyboard for any change to a text input node.
        this.pollFocusState();
        // Reattaches after reset(), which doesn't rerun setupRiveListeners. Runs after the
        // advance so a new state machine has its initial focus before input arrives.
        this.ensureGamepadInteractions();
        // Handle callbacks for main view model property changes
        this._viewModelInstance?.handleCallbacks();
        // Handle callbacks for global view model property changes
        this._globalViewModelInstances.forEach((instance) => {
            if (instance) {
                instance.handleCallbacks();
            }
        });
        return needsAdvance;
    }
    /**
     * Draw rendering loop; renders animation frames at the correct time interval.
     * @param time the rAF timestamp, or null to draw now without advancing
     */
    draw(time, onSecond) {
        // Clear the frameRequestId, as we're now rendering a fresh frame
        this.frameRequestId = null;
        // load() tears the artboard down and re-inits asynchronously; a frame
        // queued before that lands here with nothing to draw.
        if (!this.artboard) {
            return;
        }
        // While settled, a timed frame only polls gamepads; pad input or an
        // out-of-frame draw wakes.
        // A headset is never still: its frames are drawn however quiet the
        // scene.
        if (this.isInSettledInstances && !this.inXR) {
            const padInput = time !== null &&
                !!this._gamepadInteractions?.handleGamepadInputs(time, this.gamepadStateMachine?.instance);
            if (time !== null && !padInput) {
                if (this.needsNextFrame) {
                    this.scheduleRendering();
                }
                return;
            }
            this.removeFromSettledInstances();
        }
        // The replay worker's context came back empty, so everything it held has
        // to be recorded again through a fresh renderer and session.
        if (this.renderer?.contextRestored?.() === true) {
            this.reloadForRestoredContext();
            return;
        }
        // The replay worker has yet to take the canvas or is still on earlier
        // frames. Waiting keeps its queue bounded, and the frame that follows
        // advances by the whole wait, so playback keeps time.
        if (this.renderer?.acceptsFrame?.() === false) {
            this.scheduleRendering();
            return;
        }
        const before = performance.now();
        // Instrument the first 3 frames so the Performance timeline shows precise
        // per-call latency for advance, draw, and flush without polluting the trace.
        const _perfFrame = this.enablePerfMarks && this.frameCount < 3 ? this.frameCount : -1;
        const batch = Rive.batchStart;
        if (time !== null && batch.time !== time) {
            batch.time = time;
            batch.now = before;
        }
        // A frame queued during a long task is stamped inside it: start at now.
        if (!this.lastRenderTime && time !== null) {
            this.lastRenderTime = Math.max(time, batch.now);
        }
        else if (time !== null && time < this.lastRenderTime) {
            // The now-seed can lead the next stamp by a vsync; restart, don't freeze.
            this.lastRenderTime = time;
        }
        // Out-of-frame draws keep the clock: timeline time is frozen per task.
        const frameTime = time === null ? this.lastRenderTime : Math.max(time, this.lastRenderTime);
        // Handle the onSecond callback
        this.renderSecondTimer += frameTime - this.lastRenderTime;
        if (this.renderSecondTimer > 5000) {
            this.renderSecondTimer = 0;
            onSecond?.();
        }
        // Calculate the elapsed time between frames in seconds
        const elapsedTime = (frameTime - this.lastRenderTime) / 1000;
        this.lastRenderTime = frameTime;
        const wakeGenerationAtFrameStart = this._wakeGeneration;
        const assetGenerationAtFrameStart = assetGeneration;
        const needsAdvance = this.advanceAndReportChanges(elapsedTime, time);
        const { renderer } = this;
        // Don't draw on a 0-size canvas; redraw once it has area. The observer
        // flags zero size late, so also check the surface itself.
        const hasSurface = this.canvas.width > 0 && this.canvas.height > 0;
        // A 0-second advance always reports work, so only a timed frame can settle.
        // A frame that can't draw, or that saw a wake during its callbacks, keeps going.
        // Deferred work must be read before the renderer clears below.
        const settles = this._enableSettling &&
            !this.inXR &&
            time !== null &&
            elapsedTime > 0 &&
            hasSurface &&
            !needsAdvance &&
            this._wakeGeneration === wakeGenerationAtFrameStart &&
            assetGeneration === assetGenerationAtFrameStart &&
            !this._deferredWorkPending();
        if (!hasSurface) {
            this._needsRedraw = true;
        }
        // A page may well hide a canvas nobody sees during a session.
        if ((!this._hasZeroSize || this.inXR) && hasSurface) {
            // If there was no dirt on this frame, do not clear and draw. The deferred
            // term has to be read here, before `clear()` below: clearing opens the
            // session's recording window and marks its stream, so a read taken after
            // it reports every frame as dirty and nothing is ever skipped.
            if (this.drawOptimization == DrawOptimizationOptions.AlwaysDraw ||
                // The wearer's head moves every frame, and the scripts are owed the
                // news of a session ending.
                this.inXR ||
                this._xrSessionChanged ||
                this.artboard.didChange() ||
                this._deferredWorkPending() ||
                this._needsRedraw ||
                this._canvasSizeChanged() ||
                this._needsFrames()) {
                // Canvas must be wiped to prevent artifacts
                renderer.clear();
                renderer.save();
                // Update the renderer alignment if necessary
                if (_perfFrame >= 0)
                    performance.mark(`rive:align-renderer:start:f${_perfFrame}`);
                this.alignRenderer();
                if (_perfFrame >= 0) {
                    performance.mark(`rive:align-renderer:end:f${_perfFrame}`);
                    performance.measure(`rive:align-renderer:f${_perfFrame}`, `rive:align-renderer:start:f${_perfFrame}`, `rive:align-renderer:end:f${_perfFrame}`);
                }
                if (_perfFrame >= 0)
                    performance.mark(`rive:artboard-draw:start:f${_perfFrame}`);
                if (this._xrSessionChanged) {
                    this._xrSessionChanged = false;
                    this.artboard.xrSessionChanged?.();
                }
                this.artboard.draw(renderer);
                if (this.inXR) {
                    this.artboard.xrDraw?.();
                }
                if (_perfFrame >= 0) {
                    performance.mark(`rive:artboard-draw:end:f${_perfFrame}`);
                    performance.measure(`rive:artboard-draw:f${_perfFrame}`, `rive:artboard-draw:start:f${_perfFrame}`, `rive:artboard-draw:end:f${_perfFrame}`);
                }
                renderer.restore();
                if (_perfFrame >= 0)
                    performance.mark(`rive:renderer-flush:start:f${_perfFrame}`);
                renderer.flush();
                if (_perfFrame >= 0) {
                    performance.mark(`rive:renderer-flush:end:f${_perfFrame}`);
                    performance.measure(`rive:renderer-flush:f${_perfFrame}`, `rive:renderer-flush:start:f${_perfFrame}`, `rive:renderer-flush:end:f${_perfFrame}`);
                }
                this._needsRedraw = false;
            }
        }
        // Add duration to create frame to durations array
        this.frameCount++;
        const after = performance.now();
        this.frameTimes.push(after);
        this.durations.push(after - before);
        while (this.frameTimes[0] <= after - 1000) {
            this.frameTimes.shift();
            this.durations.shift();
        }
        // Frames keep coming, paused or not, until replay is done with builds.
        const needsFrames = this._needsFrames();
        // Calling requestAnimationFrame will rerun draw() at the correct rate:
        // https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Basic_animations
        if (this.animator.isPlaying) {
            if (settles && !needsFrames) {
                this.addToSettledInstances();
                // A wake restarts from elapsedTime 0 instead of the time spent settled.
                this.lastRenderTime = 0;
            }
            if (this.needsNextFrame) {
                // Request a new rendering frame
                this.scheduleRendering();
            }
        }
        else if (this.animator.isPaused) {
            // Reset the end time so on playback it starts at the correct frame
            this.lastRenderTime = 0;
        }
        else if (this.animator.isStopped) {
            // Reset animation instances, artboard and time
            // TODO: implement this properly when we have instancing
            // this.initArtboard();
            // this.drawFrame();
            this.lastRenderTime = 0;
        }
        // With no surface nothing replays, so the resize that restores it redraws.
        const canReplay = hasSurface && !this._hasZeroSize;
        if (needsFrames && canReplay && !this._explicitlyStoppedRendering) {
            this.scheduleRendering();
        }
    }
    /**
     * Align the renderer
     */
    alignRenderer() {
        const { renderer, runtime, _layout, artboard } = this;
        // Align things up safe in the knowledge we can restore if changed
        renderer.align(_layout.runtimeFit(runtime), _layout.runtimeAlignment(runtime), {
            minX: _layout.minX,
            minY: _layout.minY,
            maxX: _layout.maxX,
            maxY: _layout.maxY,
        }, artboard.bounds, this.canvasPixelRatio * _layout.layoutScaleFactor);
    }
    get fps() {
        return this.durations.length;
    }
    get frameTime() {
        if (this.durations.length === 0) {
            return 0;
        }
        return (this.durations.reduce((a, b) => a + b, 0) / this.durations.length).toFixed(4);
    }
    /**
     * Cleans up all Wasm-generated objects that need to be manually destroyed:
     * artboard instances, animation instances, state machine instances,
     * renderer instance, file and runtime.
     *
     * Once this is called, you will need to initialise a new instance of the
     * Rive class
     */
    cleanup() {
        if (this._enableSettling && !this.destroyed) {
            settlingEnabledInstanceCount--;
        }
        this.destroyed = true;
        this.removeFromSettledInstances();
        this.stopXR();
        // Stop the renderer if it hasn't already been stopped.
        this.stopRendering();
        // Make the GL context backing this renderer current before any WASM teardown
        // that frees GPU resources. Binding here covers the artboard/file deletes;
        // deleteRiveRenderer() re-binds for the renderer's own delete. No-op on the
        // canvas2d build
        this.renderer?.bindContext?.();
        // Clean up any artboard, animation or state machine instances.
        this.cleanupInstances();
        // Remove from observer
        if (this._observed !== null) {
            observers.remove(this._observed);
        }
        this.removeRiveListeners();
        // The file and its session go before the renderer: the session's replay
        // state lives in the renderer's context. But the renderer must let go of
        // the session first — its detach handle dies with session.delete(), and a
        // later detach would pass embind a deleted object.
        if (this.renderer) {
            this.renderer.detachSession?.();
        }
        this.releaseCurrentRiveFile(/* isTeardown */ true);
        this.riveFile = null;
        this.deleteRiveRenderer();
        if (this._audioEventListener !== null) {
            audioManager.remove(this._audioEventListener);
            this._audioEventListener = null;
        }
        if (this._pageVisibilityHandler) {
            document.removeEventListener('visibilitychange', this._pageVisibilityHandler);
            this._pageVisibilityHandler = null;
        }
        this.releaseViewModelInstance(this._viewModelInstance);
        this._viewModelInstance = null;
        this._globalViewModelInstances.forEach((instance) => this.releaseViewModelInstance(instance));
        this._globalViewModelInstances.clear();
        this._dataEnums = null;
    }
    /**
     * Drops this instance's hold on `this.riveFile`. A reference taken through
     * getInstance() is given back; a file we imported but never referenced is
     * released outright so its session goes with it. A caller-supplied file we
     * never referenced is left alone.
     *
     * `isTeardown` distinguishes cleanup() from a reload. Teardown always hands
     * the reference back, as it always has. A reload must not do that for a
     * caller-supplied file: a RiveFile carries no reference for its creator, so
     * releasing here would take the last one and destroy a file the caller still
     * holds.
     */
    releaseCurrentRiveFile(isTeardown) {
        if (this.file) {
            if (isTeardown || this.ownsRiveFile) {
                this.riveFile?.cleanup();
            }
            this.file = null;
        }
        else if (this.ownsRiveFile) {
            this.riveFile?.destroyIfUnused();
        }
    }
    /**
     * Cleans up the Renderer object. Only call this API if you no longer
     * need to render Rive content in your session.
     */
    deleteRiveRenderer() {
        this.stopXR();
        if (this.renderer) {
            // A session outliving this renderer has to stop pointing at it, and its
            // replay state has to drop while this context is still alive. No-op when
            // nothing was ever attached.
            this.renderer.detachSession?.();
            this.renderer.delete();
        }
        this.renderer = null;
    }
    /**
     * @experimental This API is early and may encounter breaking behavior change without a major version bump
     *
     * Whether this instance is rendering through a deferred session. False whenever
     * a fallback ran, whatever was requested.
     */
    get deferredRendererActive() {
        return this.renderer?.deferredActive?.() ?? false;
    }
    /**
     * @experimental This API is early and may encounter breaking behavior change without a major version bump
     *
     * Pipelines this content made that are still building on WebGL; 0 where
     * builds don't run in the background or the context failed or was lost.
     * Else above 0 until a frame needing them draws, a lane's held frame aside.
     */
    get pendingShaderBuilds() {
        return this.renderer?.pendingShaderBuilds?.() ?? 0;
    }
    // Builds, a held frame's redraw, or GL cleanup still need frames.
    _needsFrames() {
        return this.renderer?.needsFrames?.() ?? false;
    }
    /**
     * Cleans up any Wasm-generated objects that need to be manually destroyed:
     * artboard instances, animation instances, state machine instances.
     *
     * Once this is called, things will need to be reinitialized or bad things
     * might happen.
     */
    cleanupInstances() {
        if (this.eventCleanup !== null) {
            this.eventCleanup();
        }
        this.cleanupKeyboardInteractions();
        this.cleanupGamepadInteractions();
        // Tear down semantics before deleting state machines — the overlay's action
        // closures point at instances that stop() is about to free.
        this.cleanupSemantics();
        // Delete all animation and state machine instances synchronously via the
        // animator
        this.animator?.stop();
        if (this.artboard) {
            this.artboard.delete();
            this.artboard = null;
        }
    }
    /**
     * Tries to query the setup Artboard for a text run node with the given name.
     *
     * @param textRunName - Name of the text run node associated with a text object
     * @returns - TextValueRun node or undefined if the text run cannot be queried
     */
    retrieveTextRun(textRunName) {
        if (!textRunName) {
            console.warn("No text run name provided");
            return;
        }
        if (!this.artboard) {
            console.warn("Tried to access text run, but the Artboard is null");
            return;
        }
        const textRun = this.artboard.textRun(textRunName);
        if (!textRun) {
            console.warn(`Could not access a text run with name '${textRunName}' in the '${this.artboard?.name}' Artboard. Note that you must rename a text run node in the Rive editor to make it queryable at runtime.`);
            return;
        }
        return textRun;
    }
    /**
     * Returns a string from a given text run node name, or undefined if the text run
     * cannot be queried.
     *
     * @deprecated Text run APIs are deprecated: use data binding instead. See
     * {@link https://rive.app/docs/editor/data-binding/migration-guide#updating-text-runs-at-runtime}
     * for how to migrate.
     * @param textRunName - Name of the text run node associated with a text object
     * @returns - String value of the text run node or undefined
     */
    getTextRunValue(textRunName) {
        warnOnce(DeprecationKeys.textRuns, textRunsDeprecationWarning);
        const textRun = this.retrieveTextRun(textRunName);
        return textRun ? textRun.text : undefined;
    }
    /**
     * Sets a text value for a given text run node name if possible
     *
     * @deprecated Text run APIs are deprecated: use data binding instead. See
     * {@link https://rive.app/docs/editor/data-binding/migration-guide#updating-text-runs-at-runtime}
     * for how to migrate.
     * @param textRunName - Name of the text run node associated with a text object
     * @param textRunValue - String value to set on the text run node
     */
    setTextRunValue(textRunName, textRunValue) {
        this.wake();
        warnOnce(DeprecationKeys.textRuns, textRunsDeprecationWarning);
        const textRun = this.retrieveTextRun(textRunName);
        if (textRun) {
            textRun.text = textRunValue;
        }
    }
    /**
     * Warns when playback-control names match linear animations in the
     * Animator's instanced context; state machine playback remain supported.
     *
     * Remove for v3 release
     */
    warnIfLinearAnimationNames(names, methodName) {
        if (this.animator &&
            this.animator.animations.some((a) => names.includes(a.name))) {
            warnDeprecatedAnimationNames(methodName);
        }
    }
    /**
     * Plays specified animations or state machines; if none specified, it
     * unpauses everything.
     * @param animationNames Animation or state machine name(s) to play.
     *
     * Deprecated usage: passing linear animation names (control playback with a
     * state machine instead) and passing an array of names (this parameter
     * becomes a single string in the next major version).
     */
    play(animationNames, autoplay) {
        warnIfNamesArray(animationNames, "play");
        const names = mapToStringArray(animationNames);
        // If the file's not loaded, queue up the play
        if (!this.readyForPlaying) {
            this.taskQueue.add({
                action: () => this.play(animationNames, autoplay),
            });
            return;
        }
        this.animator.play(names);
        this.warnIfLinearAnimationNames(names, "play");
        this.syncSemanticsOnStateMachines();
        if (this.eventCleanup) {
            this.eventCleanup();
        }
        this.cleanupKeyboardInteractions();
        this.setupRiveListeners();
        this.startRendering();
    }
    /**
     * Pauses specified animations or state machines; if none specified, pauses
     * all.
     * @param animationNames Animation or state machine name(s) to pause.
     *
     * Deprecated usage: passing linear animation names (control playback with a
     * state machine instead) and passing an array of names (this parameter
     * becomes a single string in the next major version).
     */
    pause(animationNames) {
        warnIfNamesArray(animationNames, "pause");
        const names = mapToStringArray(animationNames);
        // If the file's not loaded, early out, nothing to pause
        if (!this.readyForPlaying) {
            this.taskQueue.add({
                action: () => this.pause(animationNames),
            });
            return;
        }
        if (this.eventCleanup) {
            this.eventCleanup();
        }
        this.cleanupKeyboardInteractions();
        this.animator.pause(names);
        this.removeFromSettledInstancesIfNotPlaying();
        this.warnIfLinearAnimationNames(names, "pause");
    }
    /**
     * Scrubs specified animations to the given time; if none specified, scrubs
     * all of them.
     * @deprecated `scrub()` will be removed in a future major version: use a
     * state machine to control playback instead
     */
    scrub(animationNames, value) {
        warnOnce(DeprecationKeys.scrub, "`scrub()` is deprecated and will be removed in a future major version: " +
            "use a state machine to control playback instead.");
        const names = mapToStringArray(animationNames);
        // If the file's not loaded, early out, nothing to pause
        if (!this.readyForPlaying) {
            this.taskQueue.add({
                action: () => this.scrub(animationNames, value),
            });
            return;
        }
        // Scrub the animation time; we draw a single frame here so that if
        // nothing's currently playing, the scrubbed animation is still rendered/
        this.animator.scrub(names, value || 0);
        this.drawFrame();
    }
    /**
     * Stops specified animations or state machines; if none specified, stops
     * them all.
     * @param animationNames Animation or state machine name(s) to stop.
     *
     * Deprecated usage: passing linear animation names (control playback with a
     * state machine instead) and passing an array of names (this parameter
     * becomes a single string in the next major version).
     */
    stop(animationNames) {
        warnIfNamesArray(animationNames, "stop");
        const names = mapToStringArray(animationNames);
        // If the file's not loaded, early out, nothing to pause
        if (!this.readyForPlaying) {
            this.taskQueue.add({
                action: () => this.stop(animationNames),
            });
            return;
        }
        this.warnIfLinearAnimationNames(names, "stop");
        // If there is no artboard, this.animator will be undefined
        if (this.animator) {
            this.animator.stop(names);
        }
        if (this.eventCleanup) {
            this.eventCleanup();
        }
        this.cleanupKeyboardInteractions();
        this.cleanupSemantics();
        this.removeFromSettledInstancesIfNotPlaying();
    }
    /**
     * Resets the animation
     * @param artboard the name of the artboard, or default if none given
     * @param stateMachine the name of the state machine for playback
     * @param autoplay whether to autoplay when reset, defaults to false
     *
     */
    reset(params) {
        // Get the current artboard, animations, state machines, and playback states
        const artBoardName = params?.artboard;
        const { startingAnimationNames: animationNames, startingStateMachineNames: stateMachineNames, } = resolveStartingPlayback({
            stateMachine: params?.stateMachine,
            animations: params?.animations,
            stateMachines: params?.stateMachines,
        });
        const autoplay = params?.autoplay ?? false;
        const autoBind = params?.autoBind ?? false;
        // Stop everything and clean up
        this.cleanupInstances();
        // Reinitialize an artboard instance with the state
        this.initArtboard(artBoardName, animationNames, stateMachineNames, autoplay, autoBind);
        // Only drain the task queue once playback commands can execute; tasks
        // queued before then re-add themselves in a loop.
        if (this.readyForPlaying) {
            this.taskQueue.process();
        }
    }
    // Loads a new Rive file, keeping listeners in place
    load(params) {
        // Before stop(), so a call with no source leaves playback running.
        if (!params.src && !params.buffer && !params.riveFile) {
            throw new RiveError(Rive.missingErrorMessage);
        }
        this.stopXR();
        // Stop all animations
        this.stop();
        // Reinitialize
        this.init(params);
    }
    // Sets a new layout
    set layout(layout) {
        this.wake();
        this._layout = layout;
        this.reportDisplayScale();
        // Fit/alignment/bounds feed the overlay transform.
        this._overlayTransformDirty = true;
        // If the maxX or maxY are 0, then set them to the canvas width and height
        if (!layout.maxX || !layout.maxY) {
            this.resizeToCanvas();
        }
        if (this.loaded && !this.animator.isPlaying) {
            this.drawFrame();
        }
    }
    /**
     * Returns the current layout. Note that layout should be treated as
     * immutable. If you want to change the layout, create a new one use the
     * layout setter
     */
    get layout() {
        return this._layout;
    }
    /**
     * Sets the layout bounds to the current canvas size; this is typically called
     * when the canvas is resized
     */
    resizeToCanvas() {
        this.wake();
        this._layout = this.layout.copyWith({
            minX: 0,
            minY: 0,
            maxX: this.canvas.width,
            maxY: this.canvas.height,
        });
        // Layout bounds feed the overlay transform.
        this._overlayTransformDirty = true;
    }
    /**
     * Accounts for devicePixelRatio as a multiplier to render the size of the canvas drawing surface.
     * Uses the size of the backing canvas to set new width/height attributes. Need to re-render
     * and resize the layout to match the new drawing surface afterwards.
     * Useful function for consumers to include in a window resize listener.
     *
     * This method will set the {@link devicePixelRatioUsed} property.
     *
     * Optionally, you can provide a {@link customDevicePixelRatio} to provide a
     * custom value.
     */
    resizeDrawingSurfaceToCanvas(customDevicePixelRatio) {
        if (this.canvas instanceof HTMLCanvasElement && !!window) {
            const { width, height } = this.canvas.getBoundingClientRect();
            const dpr = customDevicePixelRatio || window.devicePixelRatio || 1;
            this.canvas.width = dpr * width;
            this.canvas.height = dpr * height;
            // After sizing, so the scale it reports reads the canvas's new size.
            this.devicePixelRatioUsed = dpr;
            this._needsRedraw = true;
            this.resizeToCanvas();
            if (this.layout.fit === Fit.Layout && this.artboard) {
                const scaleFactor = this._layout.layoutScaleFactor;
                this.artboard.width = width / scaleFactor;
                this.artboard.height = height / scaleFactor;
            }
            this.drawFrame();
        }
    }
    // Returns the animation source, which may be undefined
    get source() {
        return this.src;
    }
    /**
     * Returns the name of the active artboard
     */
    get activeArtboard() {
        return this.artboard ? this.artboard.name : "";
    }
    /**
     * Returns the semantic tree model when semantics are enabled, or null.
     * The overlay and external consumers use this to inspect the
     * current state of the semantic tree.
     */
    get semanticTree() {
        return this._semanticTree;
    }
    /**
     * Returns the accessibility overlay when semantics are enabled, or null.
     * External consumers can use this to inspect the
     * current state of the accessibility overlay for this instance.
     */
    get accessibilityOverlay() {
        return this._accessibilityOverlay;
    }
    // Returns a list of animation names on the chosen artboard
    get animationNames() {
        // If the file's not loaded, we got nothing to return
        if (!this.loaded || !this.artboard) {
            return [];
        }
        const animationNames = [];
        for (let i = 0; i < this.artboard.animationCount(); i++) {
            animationNames.push(this.artboard.animationByIndex(i).name);
        }
        return animationNames;
    }
    /**
     * Returns a list of state machine names from the current artboard
     */
    get stateMachineNames() {
        // If the file's not loaded, we got nothing to return
        if (!this.loaded || !this.artboard) {
            return [];
        }
        const stateMachineNames = [];
        for (let i = 0; i < this.artboard.stateMachineCount(); i++) {
            stateMachineNames.push(this.artboard.stateMachineByIndex(i).name);
        }
        return stateMachineNames;
    }
    /**
     * Returns the inputs for the specified instanced state machine, or an empty
     * list if the name is invalid or the state machine is not instanced. Returns
     * undefined if the file is not loaded yet.
     *
     * @deprecated State machine inputs are deprecated: use data binding
     * properties instead. See
     * {@link https://rive.app/docs/editor/data-binding/migration-guide#state-machine-inputs}
     * for how to migrate.
     * @param name the state machine name
     * @returns the inputs for the named state machine or undefined
     */
    stateMachineInputs(name) {
        warnOnce(DeprecationKeys.stateMachineInputs, stateMachineInputsDeprecationWarning);
        // If the file's not loaded, early out, nothing to pause
        if (!this.loaded) {
            return;
        }
        const stateMachine = this.animator.stateMachines.find((m) => m.name === name);
        return stateMachine?.inputs;
    }
    // Returns the input with the provided name at the given path
    retrieveInputAtPath(name, path) {
        if (!name) {
            console.warn(`No input name provided for path '${path}'`);
            return;
        }
        if (!this.artboard) {
            console.warn(`Tried to access input: '${name}', at path: '${path}', but the Artboard is null`);
            return;
        }
        const input = this.artboard.inputByPath(name, path);
        if (!input) {
            console.warn(`Could not access an input with name: '${name}', at path:'${path}'`);
            return;
        }
        return input;
    }
    /**
     * Set the boolean input with the provided name at the given path with value
     * @deprecated State machine inputs are deprecated: use data binding
     * properties instead. See
     * {@link https://rive.app/docs/editor/data-binding/migration-guide#state-machine-inputs}
     * for how to migrate.
     * @param input the state machine input name
     * @param value the value to set the input to
     * @param path the path the input is located at an artboard level
     */
    setBooleanStateAtPath(inputName, value, path) {
        this.wake();
        warnOnce(DeprecationKeys.stateMachineInputs, stateMachineInputsDeprecationWarning);
        const input = this.retrieveInputAtPath(inputName, path);
        if (!input)
            return;
        if (input.type === StateMachineInputType.Boolean) {
            input.asBool().value = value;
        }
        else {
            console.warn(`Input with name: '${inputName}', at path:'${path}' is not a boolean`);
        }
    }
    /**
     * Set the number input with the provided name at the given path with value
     * @deprecated State machine inputs are deprecated: use data binding
     * properties instead. See
     * {@link https://rive.app/docs/editor/data-binding/migration-guide#state-machine-inputs}
     * for how to migrate.
     * @param input the state machine input name
     * @param value the value to set the input to
     * @param path the path the input is located at an artboard level
     */
    setNumberStateAtPath(inputName, value, path) {
        this.wake();
        warnOnce(DeprecationKeys.stateMachineInputs, stateMachineInputsDeprecationWarning);
        const input = this.retrieveInputAtPath(inputName, path);
        if (!input)
            return;
        if (input.type === StateMachineInputType.Number) {
            input.asNumber().value = value;
        }
        else {
            console.warn(`Input with name: '${inputName}', at path:'${path}' is not a number`);
        }
    }
    /**
     * Fire the trigger with the provided name at the given path
     * @deprecated State machine inputs are deprecated: use data binding
     * properties instead. See
     * {@link https://rive.app/docs/editor/data-binding/migration-guide#state-machine-inputs}
     * for how to migrate.
     * @param input the state machine input name
     * @param path the path the input is located at an artboard level
     */
    fireStateAtPath(inputName, path) {
        this.wake();
        warnOnce(DeprecationKeys.stateMachineInputs, stateMachineInputsDeprecationWarning);
        const input = this.retrieveInputAtPath(inputName, path);
        if (!input)
            return;
        if (input.type === StateMachineInputType.Trigger) {
            input.asTrigger().fire();
        }
        else {
            console.warn(`Input with name: '${inputName}', at path:'${path}' is not a trigger`);
        }
    }
    // Returns the TextValueRun object for the provided name at the given path
    retrieveTextAtPath(name, path) {
        if (!name) {
            console.warn(`No text name provided for path '${path}'`);
            return;
        }
        if (!path) {
            console.warn(`No path provided for text '${name}'`);
            return;
        }
        if (!this.artboard) {
            console.warn(`Tried to access text: '${name}', at path: '${path}', but the Artboard is null`);
            return;
        }
        const text = this.artboard.textByPath(name, path);
        if (!text) {
            console.warn(`Could not access text with name: '${name}', at path:'${path}'`);
            return;
        }
        return text;
    }
    /**
     * Retrieves the text value for a specified text run at a given path
     * @param textName The name of the text run
     * @param path The path to the text run within the artboard
     * @returns The text value of the text run, or undefined if not found
     *
     * @example
     * // Get the text value for a text run named "title" at one nested artboard deep
     * const titleText = riveInstance.getTextRunValueAtPath("title", "artboard1");
     *
     * @example
     * // Get the text value for a text run named "subtitle" within a nested group two artboards deep
     * const subtitleText = riveInstance.getTextRunValueAtPath("subtitle", "group/nestedGroup");
     *
     * @remarks
     * If the text run cannot be found at the specified path, a warning will be logged to the console.
     *
     * @deprecated Text run APIs are deprecated: use data binding instead. See
     * {@link https://rive.app/docs/editor/data-binding/migration-guide#updating-text-runs-at-runtime}
     * for how to migrate.
     */
    getTextRunValueAtPath(textName, path) {
        warnOnce(DeprecationKeys.textRuns, textRunsDeprecationWarning);
        const run = this.retrieveTextAtPath(textName, path);
        if (!run) {
            console.warn(`Could not get text with name: '${textName}', at path:'${path}'`);
            return;
        }
        return run.text;
    }
    /**
     * Sets the text value for a specified text run at a given path
     * @param textName The name of the text run
     * @param value The new text value to set
     * @param path The path to the text run within the artboard
     * @returns void
     *
     * @example
     * // Set the text value for a text run named "title" at one nested artboard deep
     * riveInstance.setTextRunValueAtPath("title", "New Title", "artboard1");
     *
     * @example
     * // Set the text value for a text run named "subtitle" within a nested group two artboards deep
     * riveInstance.setTextRunValueAtPath("subtitle", "New Subtitle", "group/nestedGroup");
     *
     * @remarks
     * If the text run cannot be found at the specified path, a warning will be logged to the console.
     *
     * @deprecated Text run APIs are deprecated: use data binding instead. See
     * {@link https://rive.app/docs/editor/data-binding/migration-guide#updating-text-runs-at-runtime}
     * for how to migrate.
     */
    setTextRunValueAtPath(textName, value, path) {
        this.wake();
        warnOnce(DeprecationKeys.textRuns, textRunsDeprecationWarning);
        const run = this.retrieveTextAtPath(textName, path);
        if (!run) {
            console.warn(`Could not set text with name: '${textName}', at path:'${path}'`);
            return;
        }
        run.text = value;
    }
    // Returns a list of playing machine names
    get playingStateMachineNames() {
        // If the file's not loaded, we got nothing to return
        if (!this.loaded) {
            return [];
        }
        return this.animator.stateMachines
            .filter((m) => m.playing)
            .map((m) => m.name);
    }
    // Returns a list of playing animation names
    get playingAnimationNames() {
        // If the file's not loaded, we got nothing to return
        if (!this.loaded) {
            return [];
        }
        return this.animator.animations.filter((a) => a.playing).map((a) => a.name);
    }
    // Returns a list of paused animation names
    get pausedAnimationNames() {
        // If the file's not loaded, we got nothing to return
        if (!this.loaded) {
            return [];
        }
        return this.animator.animations
            .filter((a) => !a.playing)
            .map((a) => a.name);
    }
    /**
     *  Returns a list of paused machine names
     * @returns a list of state machine names that are paused
     */
    get pausedStateMachineNames() {
        // If the file's not loaded, we got nothing to return
        if (!this.loaded) {
            return [];
        }
        return this.animator.stateMachines
            .filter((m) => !m.playing)
            .map((m) => m.name);
    }
    /**
     * @returns true if any animation is playing
     */
    get isPlaying() {
        return this.animator.isPlaying;
    }
    /**
     * @returns true if all instanced animations are paused
     */
    get isPaused() {
        return this.animator.isPaused;
    }
    /**
     * @returns true if no animations are playing or paused
     */
    get isStopped() {
        return this.animator?.isStopped ?? true;
    }
    /**
     * @returns the bounds of the current artboard, or undefined if the artboard
     * isn't loaded yet.
     */
    get bounds() {
        return this.artboard ? this.artboard.bounds : undefined;
    }
    /**
     * Subscribe to Rive-generated events
     *
     * Note: subscribing to {@link EventType.RiveEvent},
     * {@link EventType.StateChange}, or {@link EventType.Loop} is deprecated;
     * use data binding instead. See
     * {@link https://rive.app/docs/runtimes/web/rive-events} (Rive Events) and
     * {@link https://rive.app/docs/editor/data-binding/migration-guide} for how
     * to migrate Rive graphics to a data binding workflow instead.
     * @param type the type of event to subscribe to
     * @param callback callback to fire when the event occurs
     */
    on(type, callback) {
        if (type === EventType.RiveEvent) {
            warnOnce(DeprecationKeys.riveEvents, riveEventsDeprecationWarning);
        }
        else if (type === EventType.StateChange) {
            warnOnce(DeprecationKeys.stateChangeEvents, stateChangeEventsDeprecationWarning);
        }
        else if (type === EventType.Loop) {
            warnOnce(DeprecationKeys.loopEvents, loopEventsDeprecationWarning);
        }
        this.eventManager.add({
            type: type,
            callback: callback,
        });
    }
    /**
     * Unsubscribes from a Rive-generated event
     * @param type the type of event to unsubscribe from
     * @param callback the callback to unsubscribe
     */
    off(type, callback) {
        this.eventManager.remove({
            type: type,
            callback: callback,
        });
    }
    /**
     * Unsubscribes from a Rive-generated event
     * @deprecated
     * @param callback the callback to unsubscribe from
     */
    unsubscribe(type, callback) {
        warnOnce(DeprecationKeys.legacyUnsubscribe, "This function is deprecated: please use `off()` instead.");
        this.off(type, callback);
    }
    /**
     * Unsubscribes all Rive listeners from an event type, or everything if no type is
     * given
     * @param type the type of event to unsubscribe from, or all types if
     * undefined
     */
    removeAllRiveEventListeners(type) {
        this.eventManager.removeAll(type);
    }
    /**
     * Unsubscribes all listeners from an event type, or everything if no type is
     * given
     * @deprecated
     * @param type the type of event to unsubscribe from, or all types if
     * undefined
     */
    unsubscribeAll(type) {
        warnOnce(DeprecationKeys.legacyUnsubscribe, "This function is deprecated: please use `removeAllRiveEventListeners()` instead.");
        this.removeAllRiveEventListeners(type);
    }
    /**
     * Stops the rendering loop; this is different from pausing in that it doesn't
     * change the state of any animation. It stops rendering from occurring. This
     * is designed for situations such as when Rive isn't visible.
     *
     * The only way to start rendering again is to call `startRendering`.
     * Animations that are marked as playing will start from the position that
     * they would have been at if rendering had not been stopped.
     */
    stopRendering() {
        this._explicitlyStoppedRendering = true;
        if (this.loaded && this.frameRequestId) {
            if (this.runtime.cancelAnimationFrame) {
                this.runtime.cancelAnimationFrame(this.frameRequestId);
            }
            else {
                cancelAnimationFrame(this.frameRequestId);
            }
            this.frameRequestId = null;
        }
    }
    /**
     * Starts the rendering loop if it has been previously stopped. If the
     * renderer is already active, then this will have zero effect.
     */
    startRendering() {
        this._explicitlyStoppedRendering = false;
        this.drawFrame();
    }
    /**
     * True while `enableSettling` has stopped the render loop because every
     * playing state machine has nothing left to animate. Not set by `pause()`
     * or `stopRendering()`.
     */
    get isSettled() {
        return this.isInSettledInstances && !!this.animator?.isPlaying;
    }
    get isInSettledInstances() {
        return settledInstances.has(this);
    }
    addToSettledInstances() {
        settledInstances.add(this);
    }
    removeFromSettledInstances() {
        settledInstances.delete(this);
    }
    // A paused or stopped loop isn't settled: wakes leave it alone until play()
    // starts rendering again, as they do when settling is off.
    removeFromSettledInstancesIfNotPlaying() {
        if (!this.animator?.isPlaying) {
            this.removeFromSettledInstances();
        }
    }
    /** Whether the loop needs another frame: always, unless settled with no gamepad to poll. */
    get needsNextFrame() {
        return (!this.isInSettledInstances ||
            (!!this.animator?.isPlaying && !!this._gamepadInteractions?.isPolling));
    }
    /** The state machine that receives gamepad input. */
    get gamepadStateMachine() {
        return this.animator.stateMachines.find((sm) => sm.playing);
    }
    /** Records a change, and restarts the loop if it stopped because it settled. */
    wake() {
        this._wakeGeneration++;
        if (!this.isInSettledInstances) {
            return;
        }
        this.removeFromSettledInstances();
        if (!this._explicitlyStoppedRendering) {
            this.scheduleRendering();
        }
    }
    /**
     * @experimental
     *
     * Starts a WebXR session showing this instance's file in the headset. Needs
     * `xr: true` at construction and must be called from a user gesture such as
     * a click. Rejects when the page, browser or device cannot start one.
     * The session paces the drawing until `exitXR`, whatever `stopRendering`
     * said, since a headset with no new frames shows the wearer nothing.
     *
     * `mode` overrides what the file's scripts asked for: `"vr"` shows only
     * the file, `"room"` the real room behind it. With neither, a headset
     * shows the room where it can and a phone or tablet stays in VR, so its
     * camera never starts unasked. A browser that refuses the room gets VR,
     * and the file's scripts read which from `XRViews.blendMode`.
     */
    async enterXR(mode) {
        const session = this.riveFile?.xrSession ?? null;
        const renderer = this.renderer;
        if (!this.xr || !this.loaded || !renderer || session === null) {
            throw new _xr__WEBPACK_IMPORTED_MODULE_1__.XRUnavailableError("Rive: enterXR needs `xr: true` on a loaded instance of a webgl2 or webgpu package.");
        }
        if (this.inXR) {
            return;
        }
        const driver = new _xr_driver__WEBPACK_IMPORTED_MODULE_2__.XRDriver(this.canvas, renderer, session, (pointer) => this.pointInXR(pointer), (time, changed, resumed) => {
            if (resumed) {
                // The frames that went missing are not time the scene lived.
                this.lastRenderTime = 0;
            }
            this._xrSessionChanged = this._xrSessionChanged || changed;
            this.draw(time);
            this.runtime?.resolveAnimationFrame();
        }, () => {
            this.pointInXR(null);
            this._xrDriver = null;
            // The scripts hear of the end on the page's next frame.
            this._xrSessionChanged = true;
            if (!this._explicitlyStoppedRendering && !this.destroyed) {
                this.drawFrame();
            }
        });
        await driver.enter(mode);
        // The instance may have been cleaned up or loaded anew while the
        // browser asked the wearer.
        if (this.destroyed || this.renderer !== renderer || this.riveFile?.xrSession !== session) {
            driver.stop(false);
            throw new _xr__WEBPACK_IMPORTED_MODULE_1__.XRUnavailableError("Rive: the instance changed while entering XR.");
        }
        this._xrDriver = driver;
        // The session paces the frames now.
        if (this.frameRequestId) {
            (this.runtime.cancelAnimationFrame ?? cancelAnimationFrame)(this.frameRequestId);
            this.frameRequestId = null;
        }
    }
    // Before the renderer or the file's session goes: the session's frames
    // must not reach either again.
    stopXR() {
        if (this._xrDriver !== null) {
            this.pointInXR(null);
            this._xrDriver.stop(true);
            this._xrDriver = null;
        }
    }
    // In a session the canvas is not on show and hears no pointer, so what
    // the wearer points at on the panel is played to it as a mouse.
    pointInXR(pointer) {
        const canvas = this.canvas;
        const was = this._xrPointer;
        if (typeof canvas.getBoundingClientRect !== "function") {
            return;
        }
        const rect = canvas.getBoundingClientRect();
        // A hidden canvas has no place to point at.
        if (rect.width === 0 || rect.height === 0) {
            return;
        }
        const fire = (type, at) => canvas.dispatchEvent(new MouseEvent(type, {
            clientX: rect.left + at.x * rect.width,
            clientY: rect.top + at.y * rect.height,
            button: 0,
            bubbles: true,
        }));
        if (pointer === null) {
            if (was !== null) {
                if (was.pressed) {
                    fire("mouseup", was);
                }
                fire("mouseout", was);
            }
        }
        else {
            if (was === null) {
                fire("mouseover", pointer);
            }
            fire("mousemove", pointer);
            if (pointer.pressed !== (was?.pressed ?? false)) {
                fire(pointer.pressed ? "mousedown" : "mouseup", pointer);
            }
        }
        this._xrPointer = pointer;
    }
    /**
     * @experimental
     *
     * The mode `enterXR(mode)` would ask the browser for now, or null where
     * it has no immersive session or the instance was not made with
     * `xr: true`. For labeling the button that starts one.
     */
    async xrMode(mode) {
        const session = this.xr ? (this.riveFile?.xrSession ?? null) : null;
        return session === null ? null : (0,_xr_driver__WEBPACK_IMPORTED_MODULE_2__.xrModeFor)(session, mode);
    }
    /** @experimental Ends the WebXR session `enterXR` started, if one runs. */
    exitXR() {
        this._xrDriver?.exit();
    }
    /** @experimental Whether a WebXR session started by `enterXR` is running. */
    get inXR() {
        return this._xrDriver !== null;
    }
    scheduleRendering() {
        if (this.inXR) {
            return;
        }
        if (this.loaded && this.artboard && !this.frameRequestId) {
            if (this.runtime.requestAnimationFrame) {
                this.frameRequestId = this.runtime.requestAnimationFrame(this._boundDraw, this.renderer?.replaysOnWorker?.() === true);
            }
            else {
                this.frameRequestId = requestAnimationFrame(this._boundDraw);
            }
        }
    }
    /**
     * Called when document.visibilitychange fires (tab change, window minimize, etc.).
     * Cancels the rAF loop on hide and resets the time reference so that no accumulated time is
     * applied to state machines when the tab becomes visible again. This prevents state machine
     * advances with large time deltas when rAF starts up again.
     */
    _onPageVisibilityChange() {
        if (document.hidden) {
            if (this.frameRequestId !== null) {
                if (this.runtime?.cancelAnimationFrame) {
                    this.runtime.cancelAnimationFrame(this.frameRequestId);
                }
                else {
                    cancelAnimationFrame(this.frameRequestId);
                }
                this.frameRequestId = null;
            }
            // Reset so the first resumed frame starts with elapsedTime === 0.
            this.lastRenderTime = 0;
        }
        else if (!this._explicitlyStoppedRendering &&
            ((this.animator?.isPlaying && this.needsNextFrame) || this._needsFrames())) {
            this.scheduleRendering();
        }
    }
    /**
     * Enables frames-per-second (FPS) reporting for the runtime
     * If no callback is provided, Rive will append a fixed-position div at the top-right corner of
     * the page with the FPS reading
     * @param fpsCallback - Callback from the runtime during the RAF loop that supplies the FPS value
     */
    enableFPSCounter(fpsCallback) {
        this.runtime.enableFPSCounter(fpsCallback);
    }
    /**
     * Disables frames-per-second (FPS) reporting for the runtime
     */
    disableFPSCounter() {
        this.runtime.disableFPSCounter();
    }
    /**
     * Returns the contents of a Rive file: the artboards, animations, and state machines
     */
    get contents() {
        if (!this.loaded) {
            return undefined;
        }
        const riveContents = {
            artboards: [],
        };
        for (let i = 0; i < this.file.artboardCount(); i++) {
            const artboard = this.file.artboardByIndex(i);
            const artboardContents = {
                name: artboard.name,
                animations: [],
                stateMachines: [],
            };
            for (let j = 0; j < artboard.animationCount(); j++) {
                const animation = artboard.animationByIndex(j);
                artboardContents.animations.push(animation.name);
            }
            for (let k = 0; k < artboard.stateMachineCount(); k++) {
                const stateMachine = artboard.stateMachineByIndex(k);
                const name = stateMachine.name;
                const instance = new this.runtime.StateMachineInstance(stateMachine, artboard);
                const inputContents = [];
                for (let l = 0; l < instance.inputCount(); l++) {
                    const input = instance.input(l);
                    inputContents.push({ name: input.name, type: input.type });
                }
                artboardContents.stateMachines.push({
                    name: name,
                    inputs: inputContents,
                });
            }
            riveContents.artboards.push(artboardContents);
        }
        return riveContents;
    }
    /**
     * Getter / Setter for the volume of the artboard
     */
    get volume() {
        if (this.artboard && this.artboard.volume !== this._volume) {
            this._volume = this.artboard.volume;
        }
        return this._volume;
    }
    set volume(value) {
        this._volume = value;
        if (this.artboard) {
            this.artboard.volume = value * audioManager.systemVolume;
        }
    }
    /**
     * The width of the artboard.
     *
     * This will return 0 if the artboard is not loaded yet and a custom
     * width has not been set.
     *
     * Do not set this value manually when using {@link resizeDrawingSurfaceToCanvas}
     * with a {@link Layout.fit} of {@link Fit.Layout}, as the artboard width is
     * automatically set.
     */
    get artboardWidth() {
        if (this.artboard) {
            return this.artboard.width;
        }
        return this._artboardWidth ?? 0;
    }
    set artboardWidth(value) {
        this.wake();
        this._artboardWidth = value;
        if (this.artboard) {
            this.artboard.width = value;
        }
    }
    /**
     * The height of the artboard.
     *
     * This will return 0 if the artboard is not loaded yet and a custom
     * height has not been set.
     *
     * Do not set this value manually when using {@link resizeDrawingSurfaceToCanvas}
     * with a {@link Layout.fit} of {@link Fit.Layout}, as the artboard height is
     * automatically set.
     */
    get artboardHeight() {
        if (this.artboard) {
            return this.artboard.height;
        }
        return this._artboardHeight ?? 0;
    }
    set artboardHeight(value) {
        this.wake();
        this._artboardHeight = value;
        if (this.artboard) {
            this.artboard.height = value;
        }
    }
    /**
     * Reset the artboard size to its original values.
     */
    resetArtboardSize() {
        this.wake();
        if (this.artboard) {
            this.artboard.resetArtboardSize();
            this._artboardWidth = this.artboard.width;
            this._artboardHeight = this.artboard.height;
        }
        else {
            // If the artboard isn't loaded, we need to reset the custom width and height
            this._artboardWidth = undefined;
            this._artboardHeight = undefined;
        }
    }
    /**
     * The device pixel ratio used in rendering and canvas/artboard resizing.
     *
     * This value will be overidden by the device pixel ratio used in
     * {@link resizeDrawingSurfaceToCanvas}. If you use that method, do not set this value.
     */
    get devicePixelRatioUsed() {
        return this._devicePixelRatioUsed;
    }
    set devicePixelRatioUsed(value) {
        this.wake();
        if (value !== this._devicePixelRatioUsed) {
            this._overlayTransformDirty = true;
        }
        this._devicePixelRatioUsed = value;
        this.reportDisplayScale();
    }
    /**
     * @experimental (WebGL2 and WebGPU) Whether inkbleed antialiasing is in effect. Can only be
     * turned on if `enableInkbleed: true` was passed at construction.
     */
    get inkbleed() {
        return this._inkbleedCapable && this._inkbleed;
    }
    set inkbleed(value) {
        if (!this._inkbleedCapable) {
            if (value && !Rive.inkbleedNotCapableWarned) {
                Rive.inkbleedNotCapableWarned = true;
                console.warn("Rive: `inkbleed` can't be enabled on this instance. It needs `enableInkbleed: true` at construction, on @rive-app/webgl2 without `useOffscreenRenderer`.");
            }
            return;
        }
        this._inkbleed = value;
        if (this.renderer) {
            this.applyInkbleed();
        }
        this._needsRedraw = true;
        this.drawFrame();
    }
    applyInkbleed() {
        const enabled = this._inkbleed;
        const setInkbleed = this.renderer.setInkbleed;
        const supported = typeof setInkbleed === "function"
            ? setInkbleed.call(this.renderer, enabled)
            : !enabled;
        if (!supported) {
            this._inkbleedCapable = false;
            if (!Rive.inkbleedUnsupportedWarned) {
                Rive.inkbleedUnsupportedWarned = true;
                console.warn("Rive: `inkbleed` is not supported by this renderer (it needs @rive-app/webgl2 without `useOffscreenRenderer`, and a canvas context with depth and stencil). Rendering without it.");
            }
        }
    }
    reportDisplayScale() {
        if (this.artboard) {
            this.artboard.displayScale =
                this.canvasPixelRatio * this._layout.layoutScaleFactor;
        }
    }
    /**
     * Sets the main view model instance and applies it (rebinds). Equivalent to
     * `setViewModelInstance(vmi)` followed by `bind()`.
     */
    bindViewModelInstance(viewModelInstance) {
        this.wake();
        if (!viewModelInstance) {
            return;
        }
        this.setViewModelInstance(viewModelInstance);
        this.bind();
    }
    /**
     * Sets the main view model instance in the data context WITHOUT rebinding.
     * Call {@link bind} to apply. Use this with {@link setGlobalViewModelInstance}
     * to batch multiple changes into a single rebind.
     */
    setViewModelInstance(viewModelInstance) {
        this.wake();
        const runtimeInstance = viewModelInstance?.runtimeInstance;
        if (!this.artboard ||
            this.destroyed ||
            !viewModelInstance ||
            !runtimeInstance) {
            return;
        }
        this.holdViewModelInstance(viewModelInstance, this._viewModelInstance);
        this._viewModelInstance = viewModelInstance;
        if (this.animator.stateMachines.length > 0) {
            this.animator.stateMachines.forEach((stateMachine) => stateMachine.instance.setViewModelInstance(runtimeInstance));
        }
        else {
            this.artboard.setViewModelInstance(runtimeInstance);
        }
    }
    /** Takes a reference to `next` in place of `previous`; with settling on, writes to `next` wake this instance. */
    holdViewModelInstance(next, previous) {
        next.internalIncrementReferenceCount();
        this.releaseViewModelInstance(previous);
        if (this._enableSettling) {
            next.internalAddWakeCallback(this._wakeFromViewModel);
        }
    }
    releaseViewModelInstance(instance) {
        instance?.internalRemoveWakeCallback(this._wakeFromViewModel);
        instance?.cleanup();
    }
    /**
     * Applies any pending `set*` view model instance changes by rebinding the
     * data binds once.
     * Implicitly creates and binds any view models that have not been set.
     */
    bind() {
        this.wake();
        if (!this.artboard || this.destroyed) {
            return;
        }
        if (this.animator.stateMachines.length > 0) {
            this.animator.stateMachines.forEach((stateMachine) => stateMachine.instance.bind());
        }
        else {
            this.artboard.bind();
        }
    }
    get viewModelInstance() {
        return this._viewModelInstance;
    }
    /**
     * Sets (or replaces) the global view model instance for the given global view
     * model name in the data context WITHOUT rebinding. The main instance and any
     * other globals keep their order. Call {@link bind} to apply — batch several
     * `set*` calls then a single `bind()` to avoid rebinding per set.
     * @param name - the name of the global view model
     * @param viewModelInstance - the instance to set for that global
     * @returns whether the instance was set (false if `name` does not match a
     * global view model in the file)
     */
    setGlobalViewModelInstance(name, viewModelInstance) {
        this.wake();
        const runtimeInstance = viewModelInstance?.runtimeInstance;
        if (!this.artboard || this.destroyed || !runtimeInstance) {
            return false;
        }
        let bound = false;
        if (this.animator.stateMachines.length > 0) {
            this.animator.stateMachines.forEach((stateMachine) => {
                if (stateMachine.instance.setGlobalViewModelInstance(name, runtimeInstance)) {
                    bound = true;
                }
            });
        }
        else {
            bound = this.artboard.setGlobalViewModelInstance(name, runtimeInstance);
        }
        if (bound) {
            this.holdViewModelInstance(viewModelInstance, this._globalViewModelInstances.get(name));
            this._globalViewModelInstances.set(name, viewModelInstance);
        }
        return bound;
    }
    /**
     * @param name - the name of the global view model
     * @returns the global view model instance bound under the given name — the
     * instance set via {@link setGlobalViewModelInstance} or one created by
     * auto-bind — or null if none has been set/created for that name (globals are
     * not auto-created; the getter never creates one).
     */
    globalViewModelInstance(name) {
        const cached = this._globalViewModelInstances.get(name);
        if (cached) {
            return cached;
        }
        if (!this.artboard || this.destroyed) {
            return null;
        }
        // State machines share the artboard's data context; query the first one
        // when present (mirroring how the setter routes), otherwise the artboard.
        // This is a pure read — it returns null unless an instance was set/bound.
        const runtimeInstance = this.animator.stateMachines.length > 0
            ? this.animator.stateMachines[0].instance.globalViewModelInstance(name)
            : this.artboard.globalViewModelInstance(name);
        if (runtimeInstance === null) {
            return null;
        }
        const viewModelInstance = new ViewModelInstance(runtimeInstance, null);
        (0,_utils__WEBPACK_IMPORTED_MODULE_5__.createFinalization)(viewModelInstance, runtimeInstance);
        this.holdViewModelInstance(viewModelInstance, undefined);
        this._globalViewModelInstances.set(name, viewModelInstance);
        return viewModelInstance;
    }
    /**
     * @returns the names of the file's global view models, in file order. Use
     * these with {@link setGlobalViewModelInstance} / {@link globalViewModelInstance}.
     */
    globalViewModelNames() {
        return this.file?.globalViewModelNames() ?? [];
    }
    viewModelByIndex(index) {
        const viewModel = this.file.viewModelByIndex(index);
        if (viewModel !== null) {
            return new ViewModel(viewModel);
        }
        return null;
    }
    viewModelByName(name) {
        return this.riveFile?.viewModelByName(name);
    }
    enums() {
        if (this._dataEnums === null) {
            const dataEnums = this.file.enums();
            this._dataEnums = dataEnums.map((dataEnum) => {
                return new DataEnum(dataEnum);
            });
        }
        return this._dataEnums;
    }
    defaultViewModel() {
        if (this.artboard) {
            const viewModel = this.file.defaultArtboardViewModel(this.artboard);
            if (viewModel) {
                return new ViewModel(viewModel);
            }
        }
        return null;
    }
    /**
     * @deprecated This function is deprecated. For better stability and memory management
     * use `getBindableArtboard()` instead.
     * @param {string} name - The name of the artboard.
     * @returns {Artboard} The artboard to bind to.
     */
    getArtboard(name) {
        return this.riveFile?.getArtboard(name) ?? null;
    }
    getBindableArtboard(name) {
        return this.riveFile?.getBindableArtboard(name) ?? null;
    }
    getDefaultBindableArtboard() {
        return this.riveFile?.getDefaultBindableArtboard() ?? null;
    }
    /**
     * Clear focus applicable to active state machines with focus nodes. Useful if users want to
     * reset focus state and behavior within the Rive graphic at any point (i.e. blurring off the canvas)
     */
    clearFocus() {
        const playingStateMachines = this.animator.stateMachines.filter((sm) => sm.playing && sm.hasFocusNodes);
        playingStateMachines.forEach((sm) => sm.clearFocus());
    }
}
Rive.inkbleedUnsupportedWarned = false;
Rive.replayContextLostWarned = false;
Rive.inkbleedNotCapableWarned = false;
// Error message for missing source or buffer
Rive.missingErrorMessage = "Rive source file or data buffer required";
// Error message for removed rive file
Rive.cleanupErrorMessage = "Attempt to use file after calling cleanup.";
// Asset changes have no owning instance, so they wake every settled one;
// a frame running now sees assetGeneration move.
Rive.wakeSettledInstances = () => {
    assetGeneration++;
    // Waking removes the instance from the set.
    Array.from(settledInstances).forEach((rive) => rive.wake());
};
// performance.now() at the current rAF batch's start; first frames seed from it.
Rive.batchStart = { time: -1, now: 0 };
var DataType;
(function (DataType) {
    DataType["none"] = "none";
    DataType["string"] = "string";
    DataType["number"] = "number";
    DataType["boolean"] = "boolean";
    DataType["color"] = "color";
    DataType["list"] = "list";
    DataType["enumType"] = "enumType";
    DataType["trigger"] = "trigger";
    DataType["viewModel"] = "viewModel";
    DataType["integer"] = "integer";
    DataType["listIndex"] = "listIndex";
    DataType["image"] = "image";
    DataType["artboard"] = "artboard";
})(DataType || (DataType = {}));
class ViewModel {
    constructor(viewModel) {
        this._viewModel = viewModel;
    }
    get instanceCount() {
        return this._viewModel.instanceCount;
    }
    get name() {
        return this._viewModel.name;
    }
    instanceByIndex(index) {
        const instance = this._viewModel.instanceByIndex(index);
        if (instance !== null) {
            const viewModelInstance = new ViewModelInstance(instance, null);
            (0,_utils__WEBPACK_IMPORTED_MODULE_5__.createFinalization)(viewModelInstance, instance);
            return viewModelInstance;
        }
        return null;
    }
    instanceByName(name) {
        const instance = this._viewModel.instanceByName(name);
        if (instance !== null) {
            const viewModelInstance = new ViewModelInstance(instance, null);
            (0,_utils__WEBPACK_IMPORTED_MODULE_5__.createFinalization)(viewModelInstance, instance);
            return viewModelInstance;
        }
        return null;
    }
    defaultInstance() {
        const runtimeInstance = this._viewModel.defaultInstance();
        if (runtimeInstance !== null) {
            const viewModelInstance = new ViewModelInstance(runtimeInstance, null);
            (0,_utils__WEBPACK_IMPORTED_MODULE_5__.createFinalization)(viewModelInstance, runtimeInstance);
            return viewModelInstance;
        }
        return null;
    }
    instance() {
        const runtimeInstance = this._viewModel.instance();
        if (runtimeInstance !== null) {
            const viewModelInstance = new ViewModelInstance(runtimeInstance, null);
            (0,_utils__WEBPACK_IMPORTED_MODULE_5__.createFinalization)(viewModelInstance, runtimeInstance);
            return viewModelInstance;
        }
        return null;
    }
    get properties() {
        return this._viewModel.getProperties();
    }
    get instanceNames() {
        return this._viewModel.getInstanceNames();
    }
}
class DataEnum {
    constructor(dataEnum) {
        this._dataEnum = dataEnum;
    }
    get name() {
        return this._dataEnum.name;
    }
    get values() {
        return this._dataEnum.values;
    }
}
var PropertyType;
(function (PropertyType) {
    PropertyType["Number"] = "number";
    PropertyType["String"] = "string";
    PropertyType["Boolean"] = "boolean";
    PropertyType["Color"] = "color";
    PropertyType["Trigger"] = "trigger";
    PropertyType["Enum"] = "enum";
    PropertyType["List"] = "list";
    PropertyType["Image"] = "image";
    PropertyType["Font"] = "font";
    PropertyType["Artboard"] = "artboard";
})(PropertyType || (PropertyType = {}));
class ViewModelInstance {
    constructor(runtimeInstance, parent) {
        this._parents = [];
        this._children = [];
        this._viewModelInstances = new Map();
        this._propertiesWithCallbacks = [];
        this._referenceCount = 0;
        // One per Rive instance this is bound to as its main or a global instance,
        // with how many of that instance's slots hold this.
        this._wakeCallbacks = null;
        this.selfUnref = false;
        this._runtimeInstance = runtimeInstance;
        if (parent !== null) {
            this._parents.push(parent);
        }
    }
    get runtimeInstance() {
        return this._runtimeInstance;
    }
    get nativeInstance() {
        return this._runtimeInstance;
    }
    handleCallbacks() {
        if (this._propertiesWithCallbacks.length !== 0) {
            this._propertiesWithCallbacks.forEach((property) => {
                property.handleCallbacks();
            });
            this._propertiesWithCallbacks.forEach((property) => {
                property.clearChanges();
            });
        }
        this._children.forEach((child) => child.handleCallbacks());
    }
    /*
     * method for internal use, it shouldn't be called externally
     */
    internalAddWakeCallback(callback) {
        if (!this._wakeCallbacks) {
            this._wakeCallbacks = new Map();
        }
        this._wakeCallbacks.set(callback, (this._wakeCallbacks.get(callback) ?? 0) + 1);
    }
    /*
     * method for internal use, it shouldn't be called externally
     */
    internalRemoveWakeCallback(callback) {
        const count = this._wakeCallbacks?.get(callback);
        if (count === undefined) {
            return;
        }
        if (count > 1) {
            this._wakeCallbacks.set(callback, count - 1);
        }
        else {
            this._wakeCallbacks.delete(callback);
        }
    }
    /*
     * method for internal use, it shouldn't be called externally.
     * Wakes every Rive instance this is bound to, directly or through any parent.
     */
    internalWake() {
        // Only an instance with settling on has anything to wake, including one
        // mid-frame that hasn't settled yet.
        if (settlingEnabledInstanceCount > 0) {
            this.wakeOwners(new Set());
        }
    }
    wakeOwners(visited) {
        if (visited.has(this)) {
            return;
        }
        visited.add(this);
        this._wakeCallbacks?.forEach((_count, callback) => callback());
        // Walks the parent chain and wakes all Rive instance owners of that instance
        this._parents.forEach((parent) => parent.wakeOwners(visited));
    }
    addParent(parent) {
        if (!this._parents.includes(parent)) {
            this._parents.push(parent);
            if (this._propertiesWithCallbacks.length > 0 ||
                this._children.length > 0) {
                parent.addToViewModelCallbacks(this);
            }
        }
    }
    removeParent(parent) {
        const index = this._parents.indexOf(parent);
        if (index !== -1) {
            const parent = this._parents[index];
            parent.removeFromViewModelCallbacks(this);
            this._parents.splice(index, 1);
        }
    }
    /*
     * method for internal use, it shouldn't be called externally
     */
    addToPropertyCallbacks(property) {
        if (!this._propertiesWithCallbacks.includes(property)) {
            this._propertiesWithCallbacks.push(property);
            if (this._propertiesWithCallbacks.length > 0) {
                this._parents.forEach((parent) => {
                    parent.addToViewModelCallbacks(this);
                });
            }
        }
    }
    /*
     * method for internal use, it shouldn't be called externally
     */
    removeFromPropertyCallbacks(property) {
        if (this._propertiesWithCallbacks.includes(property)) {
            this._propertiesWithCallbacks = this._propertiesWithCallbacks.filter((prop) => prop !== property);
            if (this._children.length === 0 &&
                this._propertiesWithCallbacks.length === 0) {
                this._parents.forEach((parent) => {
                    parent.removeFromViewModelCallbacks(this);
                });
            }
        }
    }
    /*
     * method for internal use, it shouldn't be called externally
     */
    addToViewModelCallbacks(instance) {
        if (!this._children.includes(instance)) {
            this._children.push(instance);
            this._parents.forEach((parent) => {
                parent.addToViewModelCallbacks(this);
            });
        }
    }
    /*
     * method for internal use, it shouldn't be called externally
     */
    removeFromViewModelCallbacks(instance) {
        if (this._children.includes(instance)) {
            this._children = this._children.filter((child) => child !== instance);
            if (this._children.length === 0 &&
                this._propertiesWithCallbacks.length === 0) {
                this._parents.forEach((parent) => {
                    parent.removeFromViewModelCallbacks(this);
                });
            }
        }
    }
    clearCallbacks() {
        this._propertiesWithCallbacks.forEach((property) => {
            property.clearCallbacks();
        });
    }
    propertyFromPath(path, type) {
        const pathSegments = path.split("/");
        return this.propertyFromPathSegments(pathSegments, 0, type);
    }
    viewModelFromPathSegments(pathSegments, index) {
        const viewModelInstance = this.internalViewModelInstance(pathSegments[index]);
        if (viewModelInstance !== null) {
            if (index == pathSegments.length - 1) {
                return viewModelInstance;
            }
            else {
                return viewModelInstance.viewModelFromPathSegments(pathSegments, index++);
            }
        }
        return null;
    }
    propertyFromPathSegments(pathSegments, index, type) {
        if (index < pathSegments.length - 1) {
            const viewModelInstance = this.internalViewModelInstance(pathSegments[index]);
            if (viewModelInstance !== null) {
                return viewModelInstance.propertyFromPathSegments(pathSegments, index + 1, type);
            }
            else {
                return null;
            }
        }
        let instance = null;
        switch (type) {
            case PropertyType.Number:
                instance = this._runtimeInstance?.number(pathSegments[index]) ?? null;
                if (instance !== null) {
                    return new ViewModelInstanceNumber(instance, this);
                }
                break;
            case PropertyType.String:
                instance = this._runtimeInstance?.string(pathSegments[index]) ?? null;
                if (instance !== null) {
                    return new ViewModelInstanceString(instance, this);
                }
                break;
            case PropertyType.Boolean:
                instance = this._runtimeInstance?.boolean(pathSegments[index]) ?? null;
                if (instance !== null) {
                    return new ViewModelInstanceBoolean(instance, this);
                }
                break;
            case PropertyType.Color:
                instance = this._runtimeInstance?.color(pathSegments[index]) ?? null;
                if (instance !== null) {
                    return new ViewModelInstanceColor(instance, this);
                }
                break;
            case PropertyType.Trigger:
                instance = this._runtimeInstance?.trigger(pathSegments[index]) ?? null;
                if (instance !== null) {
                    return new ViewModelInstanceTrigger(instance, this);
                }
                break;
            case PropertyType.Enum:
                instance = this._runtimeInstance?.enum(pathSegments[index]) ?? null;
                if (instance !== null) {
                    return new ViewModelInstanceEnum(instance, this);
                }
                break;
            case PropertyType.List:
                instance = this._runtimeInstance?.list(pathSegments[index]) ?? null;
                if (instance !== null) {
                    return new ViewModelInstanceList(instance, this);
                }
                break;
            case PropertyType.Image:
                instance = this._runtimeInstance?.image(pathSegments[index]) ?? null;
                if (instance !== null) {
                    return new ViewModelInstanceAssetImage(instance, this);
                }
                break;
            case PropertyType.Font:
                instance = this._runtimeInstance?.font(pathSegments[index]) ?? null;
                if (instance !== null) {
                    return new ViewModelInstanceAssetFont(instance, this);
                }
                break;
            case PropertyType.Artboard:
                instance = this._runtimeInstance?.artboard(pathSegments[index]) ?? null;
                if (instance !== null) {
                    return new ViewModelInstanceArtboard(instance, this);
                }
                break;
        }
        return null;
    }
    internalViewModelInstance(name) {
        if (this._viewModelInstances.has(name)) {
            return this._viewModelInstances.get(name);
        }
        const viewModelRuntimeInstance = this._runtimeInstance?.viewModel(name);
        if (viewModelRuntimeInstance !== null) {
            const viewModelInstance = new ViewModelInstance(viewModelRuntimeInstance, this);
            (0,_utils__WEBPACK_IMPORTED_MODULE_5__.createFinalization)(viewModelInstance, viewModelRuntimeInstance);
            viewModelInstance.internalIncrementReferenceCount();
            this._viewModelInstances.set(name, viewModelInstance);
            return viewModelInstance;
        }
        return null;
    }
    /**
     * method to access a property instance of type number belonging
     * to the view model instance or to a nested view model instance
     * @param path - path to the number property
     */
    number(path) {
        const viewmodelInstanceValue = this.propertyFromPath(path, PropertyType.Number);
        return viewmodelInstanceValue;
    }
    /**
     * method to access a property instance of type string belonging
     * to the view model instance or to a nested view model instance
     * @param path - path to the string property
     */
    string(path) {
        const viewmodelInstanceValue = this.propertyFromPath(path, PropertyType.String);
        return viewmodelInstanceValue;
    }
    /**
     * method to access a property instance of type boolean belonging
     * to the view model instance or to a nested view model instance
     * @param path - path to the boolean property
     */
    boolean(path) {
        const viewmodelInstanceValue = this.propertyFromPath(path, PropertyType.Boolean);
        return viewmodelInstanceValue;
    }
    /**
     * method to access a property instance of type color belonging
     * to the view model instance or to a nested view model instance
     * @param path - path to the ttrigger property
     */
    color(path) {
        const viewmodelInstanceValue = this.propertyFromPath(path, PropertyType.Color);
        return viewmodelInstanceValue;
    }
    /**
     * method to access a property instance of type trigger belonging
     * to the view model instance or to a nested view model instance
     * @param path - path to the trigger property
     */
    trigger(path) {
        const viewmodelInstanceValue = this.propertyFromPath(path, PropertyType.Trigger);
        return viewmodelInstanceValue;
    }
    /**
     * method to access a property instance of type enum belonging
     * to the view model instance or to a nested view model instance
     * @param path - path to the enum property
     */
    enum(path) {
        const viewmodelInstanceValue = this.propertyFromPath(path, PropertyType.Enum);
        return viewmodelInstanceValue;
    }
    /**
     * method to access a property instance of type list belonging
     * to the view model instance or to a nested view model instance
     * @param path - path to the list property
     */
    list(path) {
        const viewmodelInstanceValue = this.propertyFromPath(path, PropertyType.List);
        return viewmodelInstanceValue;
    }
    /**
     * method to access a view model property instance belonging
     * to the view model instance or to a nested view model instance
     * @param path - path to the image property
     */
    image(path) {
        const viewmodelInstanceValue = this.propertyFromPath(path, PropertyType.Image);
        return viewmodelInstanceValue;
    }
    /**
     * method to access a view model property instance belonging
     * to the view model instance or to a nested view model instance
     * @param path - path to the font property
     */
    font(path) {
        const viewmodelInstanceValue = this.propertyFromPath(path, PropertyType.Font);
        return viewmodelInstanceValue;
    }
    /**
     * method to access an artboard property instance belonging
     * to the view model instance or to a nested view model instance
     * @param path - path to the image property
     */
    artboard(path) {
        const viewmodelInstanceValue = this.propertyFromPath(path, PropertyType.Artboard);
        return viewmodelInstanceValue;
    }
    /**
     * method to access a view model property instance belonging
     * to the view model instance or to a nested view model instance
     * @param path - path to the view model property
     */
    viewModel(path) {
        const pathSegments = path.split("/");
        const parentViewModelInstance = pathSegments.length > 1
            ? this.viewModelFromPathSegments(pathSegments.slice(0, pathSegments.length - 1), 0)
            : this;
        if (parentViewModelInstance != null) {
            return parentViewModelInstance.internalViewModelInstance(pathSegments[pathSegments.length - 1]);
        }
        return null;
    }
    internalReplaceViewModel(name, value) {
        if (value.runtimeInstance !== null) {
            const result = this._runtimeInstance?.replaceViewModel(name, value.runtimeInstance) ||
                false;
            if (result) {
                value.internalIncrementReferenceCount();
                const oldInstance = this.internalViewModelInstance(name);
                if (oldInstance !== null) {
                    oldInstance.removeParent(this);
                    if (this._children.includes(oldInstance)) {
                        this._children = this._children.filter((child) => child !== oldInstance);
                    }
                    oldInstance.cleanup();
                }
                this._viewModelInstances.set(name, value);
                value.addParent(this);
            }
            return result;
        }
        return false;
    }
    /**
     * method to replace a view model property with another view model value
     * @param path - path to the view model property
     * @param value - view model that will replace the original
     */
    replaceViewModel(path, value) {
        this.internalWake();
        const pathSegments = path.split("/");
        const viewModelInstance = pathSegments.length > 1
            ? this.viewModelFromPathSegments(pathSegments.slice(0, pathSegments.length - 1), 0)
            : this;
        return (viewModelInstance?.internalReplaceViewModel(pathSegments[pathSegments.length - 1], value) ?? false);
    }
    /*
     * method to add one to the reference counter of the instance.
     * Use if the file owning the reference is destroyed but the instance needs to stay around
     */
    incrementReferenceCount() {
        this._referenceCount++;
        this._runtimeInstance?.incrementReferenceCount();
    }
    /*
     * method to subtract one to the reference counter of the instance.
     * Use if incrementReferenceCount has been called
     */
    decrementReferenceCount() {
        this._referenceCount--;
        this._runtimeInstance?.decrementReferenceCount();
    }
    get properties() {
        return (this._runtimeInstance?.getProperties().map((prop) => ({ ...prop })) || []);
    }
    /**
     * Get the name of the ViewModel definition this instance was created from.
     */
    get viewModelName() {
        return this._runtimeInstance?.getViewModelName() ?? "";
    }
    internalIncrementReferenceCount() {
        this._referenceCount++;
    }
    cleanup() {
        this._referenceCount--;
        if (this._referenceCount <= 0) {
            if (this.selfUnref) {
                this._runtimeInstance?.unref();
            }
            this._runtimeInstance = null;
            this.clearCallbacks();
            this._propertiesWithCallbacks = [];
            this._viewModelInstances.forEach((value) => {
                value.cleanup();
            });
            this._viewModelInstances.clear();
            const children = [...this._children];
            this._children.length = 0;
            const parents = [...this._parents];
            this._parents.length = 0;
            children.forEach((child) => {
                child.removeParent(this);
            });
            parents.forEach((parent) => {
                parent.removeFromViewModelCallbacks(this);
            });
        }
    }
}
class ViewModelInstanceValue {
    constructor(instance, parent) {
        this.callbacks = [];
        this._viewModelInstanceValue = instance;
        this._parentViewModel = parent;
    }
    on(callback) {
        // Since we don't clean the changed flag for properties that don't have listeners,
        // we clean it the first time we add a listener to it
        if (this.callbacks.length === 0) {
            this._viewModelInstanceValue.clearChanges();
        }
        if (!this.callbacks.includes(callback)) {
            this.callbacks.push(callback);
            this._parentViewModel.addToPropertyCallbacks(this);
        }
    }
    off(callback) {
        if (!callback) {
            this.callbacks.length = 0;
        }
        else {
            this.callbacks = this.callbacks.filter((cb) => cb !== callback);
        }
        if (this.callbacks.length === 0) {
            this._parentViewModel.removeFromPropertyCallbacks(this);
        }
    }
    internalHandleCallback(callback) { }
    /** Wakes every Rive instance the owning view model instance is bound to. */
    wakeOwners() {
        this._parentViewModel.internalWake();
    }
    handleCallbacks() {
        if (this._viewModelInstanceValue.hasChanged) {
            this.callbacks.forEach((callback) => {
                this.internalHandleCallback(callback);
            });
        }
    }
    clearChanges() {
        this._viewModelInstanceValue.clearChanges();
    }
    clearCallbacks() {
        this.callbacks.length = 0;
    }
    get name() {
        return this._viewModelInstanceValue.name;
    }
}
class ViewModelInstanceString extends ViewModelInstanceValue {
    constructor(instance, parent) {
        super(instance, parent);
    }
    get value() {
        return this._viewModelInstanceValue.value;
    }
    set value(val) {
        this.wakeOwners();
        this._viewModelInstanceValue.value = val;
    }
    internalHandleCallback(callback) {
        callback(this.value);
    }
}
class ViewModelInstanceNumber extends ViewModelInstanceValue {
    constructor(instance, parent) {
        super(instance, parent);
    }
    get value() {
        return this._viewModelInstanceValue.value;
    }
    set value(val) {
        this.wakeOwners();
        this._viewModelInstanceValue.value = val;
    }
    internalHandleCallback(callback) {
        callback(this.value);
    }
}
class ViewModelInstanceBoolean extends ViewModelInstanceValue {
    constructor(instance, parent) {
        super(instance, parent);
    }
    get value() {
        return this._viewModelInstanceValue.value;
    }
    set value(val) {
        this.wakeOwners();
        this._viewModelInstanceValue.value = val;
    }
    internalHandleCallback(callback) {
        callback(this.value);
    }
}
class ViewModelInstanceTrigger extends ViewModelInstanceValue {
    constructor(instance, parent) {
        super(instance, parent);
    }
    trigger() {
        this.wakeOwners();
        return this._viewModelInstanceValue.trigger();
    }
    internalHandleCallback(callback) {
        callback();
    }
}
class ViewModelInstanceEnum extends ViewModelInstanceValue {
    constructor(instance, parent) {
        super(instance, parent);
    }
    get value() {
        return this._viewModelInstanceValue.value;
    }
    set value(val) {
        this.wakeOwners();
        this._viewModelInstanceValue.value = val;
    }
    set valueIndex(val) {
        this.wakeOwners();
        this._viewModelInstanceValue.valueIndex = val;
    }
    get valueIndex() {
        return this._viewModelInstanceValue
            .valueIndex;
    }
    get values() {
        return this._viewModelInstanceValue.values;
    }
    internalHandleCallback(callback) {
        callback(this.value);
    }
}
class ViewModelInstanceList extends ViewModelInstanceValue {
    constructor(instance, parent) {
        super(instance, parent);
    }
    get length() {
        return this._viewModelInstanceValue.size;
    }
    addInstance(instance) {
        this.wakeOwners();
        if (instance.runtimeInstance != null) {
            this._viewModelInstanceValue.addInstance(instance.runtimeInstance);
            instance.addParent(this._parentViewModel);
        }
    }
    addInstanceAt(instance, index) {
        this.wakeOwners();
        if (instance.runtimeInstance != null) {
            if (this._viewModelInstanceValue.addInstanceAt(instance.runtimeInstance, index)) {
                instance.addParent(this._parentViewModel);
                return true;
            }
        }
        return false;
    }
    removeInstance(instance) {
        this.wakeOwners();
        if (instance.runtimeInstance != null) {
            this._viewModelInstanceValue.removeInstance(instance.runtimeInstance);
            instance.removeParent(this._parentViewModel);
        }
    }
    removeInstanceAt(index) {
        this.wakeOwners();
        this._viewModelInstanceValue.removeInstanceAt(index);
    }
    instanceAt(index) {
        const runtimeInstance = this._viewModelInstanceValue.instanceAt(index);
        if (runtimeInstance != null) {
            const viewModelInstance = new ViewModelInstance(runtimeInstance, this._parentViewModel);
            (0,_utils__WEBPACK_IMPORTED_MODULE_5__.createFinalization)(viewModelInstance, runtimeInstance);
            return viewModelInstance;
        }
        return null;
    }
    swap(a, b) {
        this.wakeOwners();
        this._viewModelInstanceValue.swap(a, b);
    }
    internalHandleCallback(callback) {
        callback();
    }
}
class ViewModelInstanceColor extends ViewModelInstanceValue {
    constructor(instance, parent) {
        super(instance, parent);
    }
    get value() {
        return this._viewModelInstanceValue.value;
    }
    set value(val) {
        this.wakeOwners();
        this._viewModelInstanceValue.value = val;
    }
    rgb(r, g, b) {
        this.wakeOwners();
        this._viewModelInstanceValue.rgb(r, g, b);
    }
    rgba(r, g, b, a) {
        this.wakeOwners();
        this._viewModelInstanceValue.argb(a, r, g, b);
    }
    argb(a, r, g, b) {
        this.wakeOwners();
        this._viewModelInstanceValue.argb(a, r, g, b);
    }
    // Value 0 to 255
    alpha(a) {
        this.wakeOwners();
        this._viewModelInstanceValue.alpha(a);
    }
    // Value 0 to 1
    opacity(o) {
        this.wakeOwners();
        this._viewModelInstanceValue.alpha(Math.round(Math.max(0, Math.min(1, o)) * 255));
    }
    internalHandleCallback(callback) {
        callback(this.value);
    }
}
class ViewModelInstanceAssetImage extends ViewModelInstanceValue {
    constructor(instance, root) {
        super(instance, root);
    }
    set value(image) {
        this.wakeOwners();
        this._viewModelInstanceValue.value(image?.nativeImage ?? null);
    }
    internalHandleCallback(callback) {
        callback();
    }
}
class ViewModelInstanceAssetFont extends ViewModelInstanceValue {
    constructor(instance, root) {
        super(instance, root);
    }
    set value(font) {
        this.wakeOwners();
        this._viewModelInstanceValue.value(font?.nativeFont ?? null);
    }
    internalHandleCallback(callback) {
        callback();
    }
}
class ViewModelInstanceArtboard extends ViewModelInstanceValue {
    constructor(instance, root) {
        super(instance, root);
    }
    set value(artboard) {
        this.wakeOwners();
        let bindableArtboard;
        if (artboard.isBindableArtboard) {
            bindableArtboard = artboard;
        }
        else {
            bindableArtboard = artboard.file.internalBindableArtboardFromArtboard(artboard.nativeArtboard);
        }
        this._viewModelInstanceValue.value(bindableArtboard?.nativeArtboard ?? null);
        if (bindableArtboard?.nativeViewModel) {
            this._viewModelInstanceValue.viewModelInstance(bindableArtboard?.nativeViewModel ?? null);
        }
    }
    internalHandleCallback(callback) {
        callback();
    }
}
// Loads Rive data from a URI via fetch.
const loadRiveFile = async (src) => {
    const req = new Request(src);
    const res = await fetch(req);
    if (!res.ok) {
        throw new Error(`Failed to fetch the Rive file: HTTP ${res.status}`);
    }
    const buffer = await res.arrayBuffer();
    return buffer;
};
// #endregion
// #region utility functions
/*
 * Utility function to ensure an object is a string array
 */
const mapToStringArray = (obj) => {
    if (typeof obj === "string") {
        return [obj];
    }
    else if (obj instanceof Array) {
        return obj;
    }
    // If obj is undefined, return empty array
    return [];
};
// #endregion
// #region testing utilities
// Exports to only be used for tests
const Testing = {
    EventManager: EventManager,
    TaskQueueManager: TaskQueueManager,
};
// #endregion
// #region asset loaders
/**
 * Decodes bytes into an audio asset.
 *
 * Be sure to call `.unref()` on the audio once it is no longer needed. This
 * allows the engine to clean it up when it is not used by any more animations.
 */
const decodeAudio = async (bytes) => {
    const decodedPromise = new Promise((resolve) => _runtimeLoader__WEBPACK_IMPORTED_MODULE_3__.RuntimeLoader.getInstance((rive) => {
        rive.decodeAudio(bytes, resolve, null);
    }));
    const audio = await decodedPromise;
    const audioWrapper = new _utils__WEBPACK_IMPORTED_MODULE_5__.AudioWrapper(audio);
    _utils__WEBPACK_IMPORTED_MODULE_5__.finalizationRegistry.register(audioWrapper, audio);
    return audioWrapper;
};
/**
 * Decodes bytes into an image.
 *
 * Resolves with the image straight away, so it can be handed to an asset at
 * once; it draws once the browser has decoded it. Await `image.decoded` to
 * know when that happens: it resolves once the image is decoded, and rejects with
 * an `Error` when the bytes are not an image the browser can decode.
 *
 * Be sure to call `.unref()` on the image once it is no longer needed. This
 * allows the engine to clean it up when it is not used by any more animations.
 */
const decodeImage = async (bytes) => {
    // Immediate-typed on purpose, even for deferred files: the recorder routes
    // images it didn't make through the session's ForeignImageRegistry at draw,
    // so callers never need to know which mode their file imported in.
    // Only the length, so a decoded image doesn't keep its bytes alive.
    const byteLength = bytes.length;
    let finish = () => { };
    const decoded = new Promise((resolve, reject) => {
        finish = (ok) => ok
            ? resolve()
            : reject(new Error(`[Rive] decodeImage could not decode the image (${byteLength} bytes)`));
    });
    // Awaiting `decoded` is optional, so a rejection nobody awaits stays quiet.
    decoded.catch(() => { });
    const image = await new Promise((resolve) => _runtimeLoader__WEBPACK_IMPORTED_MODULE_3__.RuntimeLoader.getInstance((rive) => {
        rive.decodeImage(bytes, resolve, null, finish);
    }));
    const imageWrapper = new _utils__WEBPACK_IMPORTED_MODULE_5__.ImageWrapper(image, decoded);
    _utils__WEBPACK_IMPORTED_MODULE_5__.finalizationRegistry.register(imageWrapper, image);
    return imageWrapper;
};
/**
 * Decodes bytes into a font.
 *
 * Be sure to call `.unref()` on the font once it is no longer needed. This
 * allows the engine to clean it up when it is not used by any more animations.
 */
const decodeFont = async (bytes) => {
    const decodedPromise = new Promise((resolve) => _runtimeLoader__WEBPACK_IMPORTED_MODULE_3__.RuntimeLoader.getInstance((rive) => {
        rive.decodeFont(bytes, resolve, null);
    }));
    const font = await decodedPromise;
    const fontWrapper = new _utils__WEBPACK_IMPORTED_MODULE_5__.FontWrapper(font);
    _utils__WEBPACK_IMPORTED_MODULE_5__.finalizationRegistry.register(fontWrapper, font);
    return fontWrapper;
};
// #endregion

})();

/******/ 	return __webpack_exports__;
/******/ })()
;
});
//# sourceMappingURL=rive.js.map