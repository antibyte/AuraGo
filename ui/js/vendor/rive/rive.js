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
var Animation = /** @class */ (function () {
    /**
     * Constructs a new animation
     * @constructor
     * @param {any} animation: runtime animation object
     * @param {any} instance: runtime animation instance object
     */
    function Animation(animation, artboard, runtime, playing) {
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
    Object.defineProperty(Animation.prototype, "name", {
        /**
         * Returns the animation's name
         */
        get: function () {
            return this.animation.name;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Animation.prototype, "time", {
        /**
         * Returns the animation's name
         */
        get: function () {
            return this.instance.time;
        },
        /**
         * Sets the animation's current time
         */
        set: function (value) {
            this.instance.time = value;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Animation.prototype, "loopValue", {
        /**
         * Returns the animation's loop type
         */
        get: function () {
            return this.animation.loopValue;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Animation.prototype, "needsScrub", {
        /**
         * Indicates whether the animation needs to be scrubbed.
         * @returns `true` if the animation needs to be scrubbed, `false` otherwise.
         */
        get: function () {
            return this.scrubTo !== null;
        },
        enumerable: false,
        configurable: true
    });
    /**
     * Advances the animation by the give time. If the animation needs scrubbing,
     * time is ignored and the stored scrub value is used.
     * @param time the time to advance the animation by if no scrubbing required
     */
    Animation.prototype.advance = function (time) {
        if (this.scrubTo === null) {
            this.instance.advance(time);
        }
        else {
            this.instance.time = 0;
            this.instance.advance(this.scrubTo);
            this.scrubTo = null;
        }
    };
    /**
     * Apply interpolated keyframe values to the artboard. This should be called after calling
     * .advance() on an animation instance so that new values are applied to properties.
     *
     * Note: This does not advance the artboard, which updates all objects on the artboard
     * @param mix - Mix value for the animation from 0 to 1
     */
    Animation.prototype.apply = function (mix) {
        this.instance.apply(mix);
    };
    /**
     * Deletes the backing Wasm animation instance; once this is called, this
     * animation is no more.
     */
    Animation.prototype.cleanup = function () {
        this.instance.delete();
    };
    return Animation;
}());



/***/ }),
/* 3 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   RuntimeLoader: () => (/* binding */ RuntimeLoader),
/* harmony export */   cloudOptions: () => (/* binding */ cloudOptions)
/* harmony export */ });
/* harmony import */ var _rive_advanced_mjs__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(4);
/* harmony import */ var _rive_threads_mjs__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(5);
/* harmony import */ var _rive_threads_mjs__WEBPACK_IMPORTED_MODULE_1___default = /*#__PURE__*/__webpack_require__.n(_rive_threads_mjs__WEBPACK_IMPORTED_MODULE_1__);
/* harmony import */ var package_json__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(6);
var __assign = (undefined && undefined.__assign) || function () {
    __assign = Object.assign || function(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
                t[p] = s[p];
        }
        return t;
    };
    return __assign.apply(this, arguments);
};
var __spreadArray = (undefined && undefined.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};



// A module with a shared memory, an atomic load and a SIMD constant.
var threadsProbe = new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x01, 0x09, 0x02, 0x60, 0x00,
    0x01, 0x7f, 0x60, 0x00, 0x01, 0x7b, 0x03, 0x03, 0x02, 0x00, 0x01, 0x05, 0x04,
    0x01, 0x03, 0x01, 0x01, 0x0a, 0x1f, 0x02, 0x08, 0x00, 0x41, 0x00, 0xfe, 0x10,
    0x02, 0x00, 0x0b, 0x14, 0x00, 0xfd, 0x0c, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x0b,
]);
// Words for the refusals the loader warns about when it decides; the
// package's and host's choices stay silent.
var pageRefusalWords = {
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
    catch (_a) {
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
var cloudOptions = function (options) { return (__assign({ url: String(options.url), namespace: String(options.namespace) }, (options.signInUrl ? { signInUrl: String(options.signInUrl) } : {}))); };
// Whole bytes that fit in a uint32; 0 keeps the runtime's default.
var responseBytesOption = function (value) {
    return typeof value === "number" && value > 0
        ? Math.min(Math.max(Math.floor(value), 1), 0xffffffff)
        : 0;
};
var hostPattern = /^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)*$/;
// Warns about allowedHosts entries that never match, or match a whole
// top-level domain.
var checkAllowedHosts = function (hosts) {
    for (var _i = 0, hosts_1 = hosts; _i < hosts_1.length; _i++) {
        var entry = hosts_1[_i];
        var given = String(entry).trim().toLowerCase();
        if (given === "*") {
            continue;
        }
        // A trailing dot names the same host, but "*." is not "*".
        var host = given.replace(/\.$/, "");
        if (!hostPattern.test(host)) {
            console.warn("[Rive] allowedHosts entry \"".concat(entry, "\" never matches. Use a host name ") +
                "(\"api.example.com\"), \"*.example.com\" or \"*\".");
        }
        else if (host.startsWith("*.") && !host.includes(".", 2)) {
            console.warn("[Rive] allowedHosts entry \"".concat(entry, "\" allows every host under a ") +
                "top-level domain.");
        }
    }
};
// Warns about a proxy on this page's own origin, where the iframe's sandbox
// keeps nothing apart from the page.
var checkProxyUrl = function (proxyUrl) {
    var origin;
    try {
        origin = new URL(proxyUrl, document.baseURI).origin;
    }
    catch (_a) {
        return;
    }
    if (origin === location.origin) {
        console.warn("[Rive] proxyUrl \"".concat(proxyUrl, "\" is on this page's origin, so the proxy ") +
            "is not isolated from it. Host it on a separate domain.");
    }
};
// Runtime singleton; use getInstance to provide a callback that returns the
// Rive runtime
var RuntimeLoader = /** @class */ (function () {
    // Class is never instantiated
    function RuntimeLoader() {
    }
    // Rejects all pending awaitInstance() promises and resets loading state so
    // the next call to getInstance() / awaitInstance() can retry with a new URL.
    RuntimeLoader.notifyError = function (error) {
        var _a;
        RuntimeLoader.isLoading = false;
        // The retry decides again, so the answer follows the settings until then.
        if (!RuntimeLoader.triedThreads) {
            RuntimeLoader.threadsOutcome = undefined;
        }
        while (RuntimeLoader.errorCallbackQueue.length > 0) {
            (_a = RuntimeLoader.errorCallbackQueue.shift()) === null || _a === void 0 ? void 0 : _a(error);
        }
        RuntimeLoader.callBackQueue = [];
    };
    RuntimeLoader.setSystemLanguages = function (languages) {
        RuntimeLoader.systemLanguages = languages;
        RuntimeLoader.applySystemLanguages();
    };
    RuntimeLoader.applySystemLanguages = function () {
        var _a, _b;
        var rive = RuntimeLoader.runtime;
        if (!rive) {
            // Applied once it loads.
            return;
        }
        var languages = (_a = RuntimeLoader.systemLanguages) !== null && _a !== void 0 ? _a : (typeof navigator !== "undefined" && navigator.languages
            ? navigator.languages
            : []);
        (_b = rive.setSystemLanguages) === null || _b === void 0 ? void 0 : _b.call(rive, __spreadArray([], languages, true));
    };
    RuntimeLoader.loaded = function (rive) {
        var _a, _b;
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
            window.addEventListener("languagechange", function () {
                if (RuntimeLoader.systemLanguages === null) {
                    RuntimeLoader.applySystemLanguages();
                }
            });
        }
        RuntimeLoader.errorCallbackQueue = [];
        // Before any callback can import a file, so its images reach the worker.
        if (RuntimeLoader.replayWorker) {
            (_a = rive.enableReplayWorker) === null || _a === void 0 ? void 0 : _a.call(rive);
        }
        RuntimeLoader.applyScriptFetch();
        RuntimeLoader.applyCloud();
        // Fire all the callbacks
        while (RuntimeLoader.callBackQueue.length > 0) {
            (_b = RuntimeLoader.callBackQueue.shift()) === null || _b === void 0 ? void 0 : _b(RuntimeLoader.runtime);
        }
    };
    // @rive-app/webgpu can't run without a WebGPU adapter, so it says so before
    // downloading its wasm or starting threads.
    RuntimeLoader.loadRuntime = function () {
        if (false) {}
        RuntimeLoader.loadRuntimeBuild();
    };
    RuntimeLoader.findWebGPUAdapter = function () {
        var gpu = typeof navigator !== "undefined"
            ? navigator.gpu
            : undefined;
        if (!gpu) {
            return Promise.resolve(false);
        }
        return gpu.requestAdapter().then(function (adapter) { return !!adapter; }, function () { return false; });
    };
    // Loads the runtime, threaded once per page where it can be, and otherwise
    // without threads.
    RuntimeLoader.loadRuntimeBuild = function () {
        if (RuntimeLoader.triedThreads) {
            RuntimeLoader.loadUnthreaded();
            return;
        }
        var refusal = RuntimeLoader.decideThreads();
        RuntimeLoader.threadsOutcome = refusal;
        var words = refusal && pageRefusalWords[refusal];
        // A package's or host's choice stays silent, and a retry decides again.
        if (refusal !== null && !words) {
            RuntimeLoader.loadUnthreaded();
            return;
        }
        RuntimeLoader.triedThreads = true;
        if (words) {
            console.warn("Rive is running without threads: ".concat(words, "."));
            RuntimeLoader.loadUnthreaded();
            return;
        }
        var threadsUrl = RuntimeLoader.wasmThreadsURL;
        if (RuntimeLoader.enablePerfMarks)
            performance.mark('rive:wasm-init:start');
        // Not a catch, which would also take a throw from a callback.
        _rive_threads_mjs__WEBPACK_IMPORTED_MODULE_1___default()({ locateFile: function () { return threadsUrl; } }).then(RuntimeLoader.loaded, function (error) {
            var _a;
            RuntimeLoader.threadsOutcome = "loadFailed";
            console.warn("Rive is running without threads: the threaded build failed to load (".concat((_a = error === null || error === void 0 ? void 0 : error.message) !== null && _a !== void 0 ? _a : error, ")."));
            RuntimeLoader.loadUnthreaded();
        });
    };
    // Shared by the loader and threadsRefusal, so the two never disagree.
    RuntimeLoader.decideThreads = function () {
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
    };
    RuntimeLoader.loadUnthreaded = function () {
        // Capture the URL at call time so the catch closure always refers to the
        // URL this particular attempt used, even if wasmURL is mutated for a retry.
        var attemptedUrl = RuntimeLoader.wasmURL;
        var wasmBinary = RuntimeLoader.wasmBinary;
        if (RuntimeLoader.enablePerfMarks)
            performance.mark('rive:wasm-init:start');
        _rive_advanced_mjs__WEBPACK_IMPORTED_MODULE_0__["default"](__assign({ 
            // Loads Wasm bundle
            locateFile: function () { return attemptedUrl; } }, (wasmBinary ? { wasmBinary: wasmBinary } : {})))
            .then(RuntimeLoader.loaded)
            .catch(function (error) {
            // Capture specific error details
            var errorDetails = {
                message: (error === null || error === void 0 ? void 0 : error.message) || "Unknown error",
                type: (error === null || error === void 0 ? void 0 : error.name) || "Error",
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
            var fallbackUrl = RuntimeLoader.wasmFallbackURL;
            var alreadyOnFallback = fallbackUrl !== null &&
                attemptedUrl.toLowerCase() === fallbackUrl.toLowerCase();
            if (fallbackUrl !== null && !alreadyOnFallback) {
                console.warn("Failed to load WASM from ".concat(attemptedUrl, " (").concat(errorDetails.message, "), trying fallback URL: ").concat(fallbackUrl));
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
                var triedUrls = alreadyOnFallback
                    ? "the configured WASM URL or its fallback (".concat(fallbackUrl, ")")
                    : attemptedUrl;
                var errorMessage = [
                    "Could not load Rive WASM file from ".concat(triedUrls, "."),
                    "Possible reasons:",
                    "- Network connection is down",
                    "- WebAssembly is not supported in this environment",
                    "- The WASM file is corrupted or incompatible",
                    "\nError details:",
                    "- Type: ".concat(errorDetails.type),
                    "- Message: ".concat(errorDetails.message),
                    "- WebAssembly-specific error: ".concat(errorDetails.wasmError),
                    "\nTo resolve, you may need to:",
                    "1. Check your network connection",
                    "2. Set a new WASM source via RuntimeLoader.setWasmUrl()",
                    "3. Call RuntimeLoader.awaitInstance() again",
                ].join("\n");
                console.error(errorMessage);
                RuntimeLoader.notifyError(new Error(errorMessage));
            }
        });
    };
    // Provides a runtime instance via a callback
    RuntimeLoader.getInstance = function (callback, onError) {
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
    };
    // Provides a runtime instance via a promise; rejects if WASM fails to load.
    RuntimeLoader.awaitInstance = function () {
        return new Promise(function (resolve, reject) {
            return RuntimeLoader.getInstance(resolve, reject);
        });
    };
    /**
     * @internal Resolves once the replay worker's device caps reach the page,
     * so scripts init against them. Null when there is nothing left to wait
     * for, which keeps every later instance's load synchronous.
     */
    RuntimeLoader.awaitReplayCaps = function () {
        var _a, _b;
        if (RuntimeLoader.replayCapsArrived) {
            return null;
        }
        var pending = (_b = (_a = RuntimeLoader.runtime) === null || _a === void 0 ? void 0 : _a.awaitReplayCaps) === null || _b === void 0 ? void 0 : _b.call(_a);
        if (!pending) {
            return null;
        }
        // A worker that never answers must not hold every load back; its caps
        // then bind when the surface does, as before.
        var timeout = new Promise(function (resolve) {
            return setTimeout(resolve, RuntimeLoader.replayCapsTimeoutMs);
        });
        return Promise.race([pending, timeout]).then(function () {
            RuntimeLoader.replayCapsArrived = true;
        });
    };
    // Manually sets the wasm url
    RuntimeLoader.setWasmUrl = function (url) {
        RuntimeLoader.wasmURL = url;
    };
    // Gets the current wasm url
    RuntimeLoader.getWasmUrl = function () {
        return RuntimeLoader.wasmURL;
    };
    /**
     * Sets the URL used as a fallback when the primary WASM URL fails to load.
     * Pass `null` to disable the fallback entirely.
     *
     * Defaults to pulling from the jsdelivr CDN.
     */
    RuntimeLoader.setWasmFallbackUrl = function (url) {
        RuntimeLoader.wasmFallbackURL = url;
    };
    // Gets the current fallback wasm url (null means fallback is disabled)
    RuntimeLoader.getWasmFallbackUrl = function () {
        return RuntimeLoader.wasmFallbackURL;
    };
    /**
     * Sets the URL of the threaded build's wasm, which
     * `@rive-app/webgl2-threads` and `@rive-app/webgpu` load on a cross origin
     * isolated page. Pass
     * `null` to always load the build without threads. Other packages have no
     * threaded build and ignore it.
     *
     * Defaults to pulling from the unpkg CDN.
     */
    RuntimeLoader.setWasmThreadsUrl = function (url) {
        RuntimeLoader.wasmThreadsURL = url;
    };
    // Gets the threaded build's wasm url (null means threads are off)
    RuntimeLoader.getWasmThreadsUrl = function () {
        return RuntimeLoader.wasmThreadsURL;
    };
    /**
     * @experimental Why this page doesn't run the threaded build, or null when
     * it does. Before load, what the loader would do with the current settings;
     * after, what it did. Never loads or logs.
     */
    RuntimeLoader.threadsRefusal = function () {
        return RuntimeLoader.threadsOutcome === undefined
            ? RuntimeLoader.decideThreads()
            : RuntimeLoader.threadsOutcome;
    };
    /**
     * Sets how many parts a script's parallel call gets on a page that runs
     * the threaded build, the page's thread and one worker thread for each
     * other part. 1 turns parallel calls off, and null leaves the runtime's
     * default of one part per core, up to 8. Set it before the first file
     * loads.
     */
    RuntimeLoader.setParallelParts = function (parts) {
        RuntimeLoader.parallelParts = parts;
        RuntimeLoader.applyParallelParts();
    };
    // Gets the parts set with setParallelParts (null means the default)
    RuntimeLoader.getParallelParts = function () {
        return RuntimeLoader.parallelParts;
    };
    RuntimeLoader.applyParallelParts = function () {
        var _a;
        var scripting = (_a = RuntimeLoader.runtime) === null || _a === void 0 ? void 0 : _a.riveScripting;
        if (scripting) {
            scripting.parallelParts = RuntimeLoader.parallelParts;
        }
    };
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
    RuntimeLoader.setReplayWorker = function (enabled) {
        RuntimeLoader.replayWorker = enabled;
    };
    // Gets whether a threaded runtime may replay on a worker
    RuntimeLoader.getReplayWorker = function () {
        return RuntimeLoader.replayWorker;
    };
    /**
     * @experimental Lets scripts in Rive files call `fetch()`. Pass `true` or
     * options to enable it for every file on the page, `false` to disable it.
     * Only `@rive-app/webgl2-threads` running its threaded build, and
     * `@rive-app/webgpu`, have it; elsewhere this warns once and does nothing.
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
    RuntimeLoader.setScriptFetch = function (options) {
        if (options === true) {
            RuntimeLoader.scriptFetch = {};
        }
        else if (options && typeof options === "object") {
            var hosts = options.allowedHosts;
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
            RuntimeLoader.scriptFetch = __assign(__assign({}, options), { allowedHosts: hosts === null || hosts === void 0 ? void 0 : hosts.slice() });
        }
        else {
            RuntimeLoader.scriptFetch = null;
        }
        RuntimeLoader.applyScriptFetch();
    };
    // Gets the script fetch options (null means disabled)
    RuntimeLoader.getScriptFetch = function () {
        var _a;
        var options = RuntimeLoader.scriptFetch;
        return options
            ? __assign(__assign({}, options), { allowedHosts: (_a = options.allowedHosts) === null || _a === void 0 ? void 0 : _a.slice() }) : null;
    };
    RuntimeLoader.applyScriptFetch = function () {
        var _a;
        var runtime = RuntimeLoader.runtime;
        if (!runtime) {
            return;
        }
        var options = RuntimeLoader.scriptFetch;
        if (!runtime.configureScriptFetch) {
            if (options && !RuntimeLoader.warnedNoScriptFetch) {
                RuntimeLoader.warnedNoScriptFetch = true;
                console.warn("[Rive] Script fetch is only available in @rive-app/webgpu, and in " +
                    "@rive-app/webgl2-threads on a cross origin isolated page. " +
                    "Scripts' fetch() stays disabled.");
            }
            return;
        }
        runtime.configureScriptFetch(options && {
            proxyUrl: options.proxyUrl || null,
            allowedHosts: (_a = options.allowedHosts) !== null && _a !== void 0 ? _a : null,
            maxResponseBytes: responseBytesOption(options.maxResponseBytes),
        });
    };
    /**
     * @experimental Lets scripts in Rive files use `rive/cloud`, which talks to
     * a Rive Cloud namespace as this browser's player, or turns it off with
     * `null`. Scripts get no other network access from this: that is
     * {@link RuntimeLoader.setScriptFetch}. Only scripts on the page's main
     * thread can reach Cloud, and only in `@rive-app/webgl2-threads` running
     * its threaded build, or `@rive-app/webgpu`; elsewhere this warns once and
     * does nothing.
     *
     * The player is a device key made on first use and kept in this origin's
     * IndexedDB, so clearing the site's data makes a new player. The page's
     * origin must be on the namespace's `web.origins` list.
     *
     * Off by default.
     */
    RuntimeLoader.setCloud = function (options) {
        // The runtime checks both, as every host's does, and says why it refuses.
        RuntimeLoader.cloud = options ? cloudOptions(options) : null;
        RuntimeLoader.applyCloud();
    };
    /**
     * @internal Adds the endpoint a file's `cloud` option names, for that file
     * to own: the id to import it with, or 0 for the page's. Warns when the
     * runtime refuses it or has no Rive Cloud.
     */
    RuntimeLoader.addFileCloud = function (runtime, cloud) {
        if (!cloud) {
            return 0;
        }
        if (!runtime.addScriptCloud) {
            RuntimeLoader.warnNoCloud();
            return 0;
        }
        var added = runtime.addScriptCloud(cloudOptions(cloud));
        if (added.refused) {
            console.warn("[Rive] cloud: ".concat(added.refused, ". This file's rive/cloud calls fail."));
        }
        return added.id;
    };
    // Gets the Cloud options (null means off)
    RuntimeLoader.getCloud = function () {
        return RuntimeLoader.cloud && __assign({}, RuntimeLoader.cloud);
    };
    RuntimeLoader.warnNoCloud = function () {
        if (!RuntimeLoader.warnedNoCloud) {
            RuntimeLoader.warnedNoCloud = true;
            console.warn("[Rive] Rive Cloud is only available in @rive-app/webgpu, and in " +
                "@rive-app/webgl2-threads on a cross origin isolated page. " +
                "Scripts' rive/cloud calls fail.");
        }
    };
    RuntimeLoader.applyCloud = function () {
        var runtime = RuntimeLoader.runtime;
        if (!runtime) {
            return;
        }
        if (!runtime.configureScriptCloud) {
            if (RuntimeLoader.cloud) {
                RuntimeLoader.warnNoCloud();
            }
            return;
        }
        var refused = runtime.configureScriptCloud(RuntimeLoader.cloud);
        if (refused) {
            console.warn("[Rive] setCloud: ".concat(refused, ". Scripts' rive/cloud calls fail."));
        }
    };
    // Manually sets the wasm binary or clears it with null
    RuntimeLoader.setWasmBinary = function (value) {
        if ((value instanceof ArrayBuffer) || value === null) {
            RuntimeLoader.wasmBinary = value;
            return;
        }
        console.error("setWasmBinary expects an ArrayBuffer or null");
    };
    // Gets the current wasm build as ArrayBuffer or null
    RuntimeLoader.getWasmBinary = function () {
        return RuntimeLoader.wasmBinary;
    };
    var _a;
    // Flag to indicate that loading has started/completed
    RuntimeLoader.isLoading = false;
    // List of callbacks for the runtime that come in while loading
    RuntimeLoader.callBackQueue = [];
    // Path to the Wasm file; default path works for testing only;
    // if embedded wasm is used then this is never used.
    RuntimeLoader.wasmURL = "https://unpkg.com/".concat(package_json__WEBPACK_IMPORTED_MODULE_2__.name, "@").concat(package_json__WEBPACK_IMPORTED_MODULE_2__.version, "/rive.wasm");
    // Fallback WASM URL tried when the primary URL fails. Set to null to disable
    // the fallback entirely. Defaults to pulling from the jsdelivr CDN, in the
    // packages that ship one.
    RuntimeLoader.wasmFallbackURL = ((_a = package_json__WEBPACK_IMPORTED_MODULE_2__.files) === null || _a === void 0 ? void 0 : _a.includes("rive_fallback.wasm"))
        ? "https://cdn.jsdelivr.net/npm/".concat(package_json__WEBPACK_IMPORTED_MODULE_2__.name, "@").concat(package_json__WEBPACK_IMPORTED_MODULE_2__.version, "/rive_fallback.wasm")
        : null;
    RuntimeLoader.wasmBinary = null;
    // The threaded build's wasm, tried first on a page that can run it. Null
    // in packages without one, or to stay on the build without threads.
    RuntimeLoader.wasmThreadsURL = typeof (_rive_threads_mjs__WEBPACK_IMPORTED_MODULE_1___default()) === "function"
        ? "https://unpkg.com/".concat(package_json__WEBPACK_IMPORTED_MODULE_2__.name, "@").concat(package_json__WEBPACK_IMPORTED_MODULE_2__.version, "/rive_threads.wasm")
        : null;
    RuntimeLoader.triedThreads = false;
    // The parts a script's parallel call gets on the threaded build, or null
    // for the runtime's default.
    RuntimeLoader.parallelParts = null;
    // Whether a threaded runtime replays deferred frames on a worker.
    // @rive-app/webgpu replays on the page unless the page turns it on.
    RuntimeLoader.replayWorker = !( true && false);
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
    return RuntimeLoader;
}());



/***/ }),
/* 4 */
/***/ ((__unused_webpack___webpack_module__, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
var Rive=(()=>{var _scriptName=globalThis.document?.currentScript?.src;return async function(moduleArg={}){var moduleRtn;var F=moduleArg,qa=!!globalThis.window,wa=!!globalThis.WorkerGlobalScope;
function Da(){let f=null,k=null;const p=(D,I,E)=>{const L=D?-1:1;let R=0,X=0,Z=new Map;const W=pa=>{const ea=Z;X=R=0;Z=new Map;ea.forEach(ya=>{try{ya(pa)}catch(Ja){console.error(Ja)}});this.xc();f&&f.Ld(D)};return{add:pa=>{R||=I(W);const ea=++X;Z.set(ea,pa);return L*ea},remove:pa=>{Z.delete(L*pa);R&&0==Z.size&&(E(R),R=0)}}},w=p(!1,D=>requestAnimationFrame(D),D=>cancelAnimationFrame(D)),C=p(!0,D=>null.request(D),D=>null.cancel(D));this.requestAnimationFrame=function(D){return w.add(D)};this.cancelAnimationFrame=
function(D){(0>D?C:w).remove(D)};this.Gd=function(D){k&&(document.body.remove(k),k=null);D||(k=document.createElement("div"),k.style.backgroundColor="black",k.style.position="fixed",k.style.right=0,k.style.top=0,k.style.color="white",k.style.padding="4px",k.innerHTML="RIVE FPS",D=function(I){k.innerHTML="RIVE FPS "+I.toFixed(1)},document.body.appendChild(k));f=new function(){let I=[0,0],E=0;this.Ld=function(L){const R=performance.now();E?(++I[L?1:0],L=R-E,1E3<L&&(D(1E3*Math.max(I[0],I[1])/L),E=0)):
(E=R,I=[0,0])}}};this.Dd=function(){k&&(document.body.remove(k),k=null);f=null};this.xc=function(){}}function Ga(){console.assert(!0);const f=new Map;let k=-Infinity;this.push=function(p){p=p+255>>8;f.has(p)&&clearTimeout(f.get(p));f.set(p,setTimeout(function(){f.delete(p);0==f.length?k=-Infinity:p==k&&(k=Math.max(...f.keys()),console.assert(k<p))},1E3));k=Math.max(p,k);return k<<8}}
function Ka(f){return function(){f();const k=F.riveScripting;if(k)for(const p of k.frameBoundary())console.warn(p)}}const Ma=new Map;F.finishImageDecode=function(f,k){const p=Ma.get(f);p&&(Ma.delete(f),p(!!k))};const Ta=F.onRuntimeInitialized;
F.onRuntimeInitialized=function(){function f(){F.onAssetChange&&F.onAssetChange()}Ta&&Ta();F.startFileScripts=function(E){const L=F.riveScripting;return E&&L&&E.startScripts?L.prepare().then(function(){E.startScripts();return E}):Promise.resolve(E)};let k=F.decodeAudio;F.decodeAudio=function(E,L,R=null){E=k(E,R??null);L(E)};let p=F.decodeFont;F.decodeFont=function(E,L,R=null){E=p(E,R??null);L(E)};const w=F.FileAsset.prototype.decode;F.FileAsset.prototype.decode=function(E,L){E=w.call(this,E,L??null);
f();return E};[["ImageAsset","setRenderImage"],["FontAsset","setFont"],["AudioAsset","setAudioSource"]].forEach(function([E,L]){if(F[E]){E=F[E].prototype;var R=E[L];E[L]=function(X){R.call(this,X);f()}}});let C=F.setFallbackFontCb;F.setFallbackFontCallback="function"===typeof C?function(E){C(E);f()}:function(){console.warn("Module.setFallbackFontCallback called, but text support is not enabled in this build.")};"function"!==typeof F.setSystemLanguages&&(F.setSystemLanguages=function(){});const D=
F.FileAssetLoader;F.ptrToAsset=E=>{let L=F.ptrToFileAsset(E);return L.isImage?F.ptrToImageAsset(E):L.isFont?F.ptrToFontAsset(E):L.isAudio?F.ptrToAudioAsset(E):L};F.CustomFileAssetLoader=D.extend("CustomFileAssetLoader",{__construct:function({loadContents:E}){this.__parent.__construct.call(this);this.gd=E},loadContents:function(E,L){E=F.ptrToAsset(E);return this.gd(E,L)}});F.CDNFileAssetLoader=D.extend("CDNFileAssetLoader",{__construct:function(E){this.__parent.__construct.call(this);this.ld=E??null},
loadContents:function(E){let L=F.ptrToAsset(E);E=L.cdnUuid;if(""===E)return!1;const R=this.ld??null;(function(X,Z){var W=new XMLHttpRequest;W.responseType="arraybuffer";W.onreadystatechange=function(){4==W.readyState&&200==W.status&&Z(W)};W.open("GET",X,!0);W.send(null)})(L.cdnBaseUrl+"/"+E,X=>{L.decode(new Uint8Array(X.response),R)});return!0}});F.FallbackFileAssetLoader=D.extend("FallbackFileAssetLoader",{__construct:function(){this.__parent.__construct.call(this);this.tc=[]},addLoader:function(E){this.tc.push(E)},
loadContents:function(E,L){for(let R of this.tc)if(R.loadContents(E,L))return!0;return!1}});let I=F.computeAlignment;F.computeAlignment=function(E,L,R,X,Z=1){return I.call(this,E,L,R,X,Z)}};
(function(){function f(q,a,e=null){const c=q.ud,m=q.La,n=q.Ka,t=q.Ya??{i:!1};let h=null;const b=()=>{const z=a().buffer;if(null===h||h.buffer!==z)h=new Uint8Array(z);return h},d=(z,x)=>{if(0>x||(z>>>0)+x>b().length)throw new RangeError("module range out of bounds");z=4096<x?q.Jb(x):q.kb(x);if(0===z)throw Error(`could not stage ${x} bytes for the host`);return z},g=(z,x)=>{const r=d(z,x);z>>>=0;q.ha().set(h.subarray(z,z+x),r);t.i&&(t.Wa+=x);return r},l=(z,x)=>{0!==z&&4096<x&&q.ua(z)},v=(z,x,r)=>{0!==
r&&(b().set(q.ha().subarray(z,z+r),x>>>0),t.i&&(t.Ua+=r))},H=(z,x)=>{const r=C(a().buffer,z),y=m();let u=0;try{u=g(z,r),x(u,r)}finally{l(u,r),n(y)}},P=z=>x=>H(x,(r,y)=>c.ug(z,r,y));return{env:{seed:()=>Date.now()*Math.random(),emscripten_get_now:()=>performance.now(),emscripten_date_now:()=>Date.now(),trace:(z,x,r,y,u,B,K)=>H(z,(S,ca)=>c.Em(S,ca,x,r,y,u,B,K)),"console.caller":()=>{},"console.log":P(0),"console.debug":P(0),"console.info":P(0),"console.warn":P(0),"console.error":P(0),"console.time":P(1),
"console.timeLog":P(2),"console.timeEnd":P(3)},rive_rt_v1:(null===e||"rive_rt_v1"===e)&&{log:(z,x,r)=>{const y=m();let u=0;try{u=g(x,r),c.ul(z,u,r)}finally{l(u,r),n(y)}},mark_needs_update:c.vl,budget_exceeded:c.ol,error:(z,x)=>{const r=m();let y=0;try{y=g(z,x),c.sl(y,x)}finally{l(y,x),n(r)}},now:()=>performance.now(),date_now:()=>Date.now(),features:()=>31,debug_enter:c.pl,debug_line:c.rl,debug_leave:c.ql,utc_offset:c.wl,is_dst:c.tl,zone_name:(z,x,r)=>{const y=m();let u=0;try{u=g(x,r);const B=c.xl(z,
u,r);v(u,x,r);return B}finally{l(u,r),n(y)}},arg:(z,x,r,y)=>{const u=m();let B=0,K=0;try{B=g(z,x);K=g(r,y);const S=c.nl(B,x,K,y);v(K,r,y);return S}finally{l(K,y),l(B,x),n(u)}},release_pages:()=>{}},rive_data_v1:(null===e||"rive_data_v1"===e)&&{view_model:c.yh,root_view_model:c.sh,global_view_model:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Wg(z,u,r)}finally{l(u,r),n(y)}},global_view_model_names:(z,x,r)=>{const y=m();let u=0;try{u=g(x,r);const B=c.Xg(z,u,r);v(u,x,r);return B}finally{l(u,r),
n(y)}},context:c.Jg,context_parent:c.Mg,context_view_model:c.Og,context_release:c.Ng,context_equal:c.Kg,context_identity:c.Lg,has_view_model:(z,x)=>{const r=m();let y=0;try{return y=g(z,x),c.Yg(y,x)}finally{l(y,x),n(r)}},new_view_model:(z,x,r,y)=>{const u=m();let B=0,K=0;try{return B=g(z,x),K=g(r,y),c.mh(B,x,K,y)}finally{l(K,y),l(B,x),n(u)}},vmi_release:c.Oh,vmi_number:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Mh(z,u,r)}finally{l(u,r),n(y)}},vmi_boolean:(z,x,r)=>{const y=m();let u=0;try{return u=
g(x,r),c.Dh(z,u,r)}finally{l(u,r),n(y)}},vmi_string:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Ph(z,u,r)}finally{l(u,r),n(y)}},vmi_trigger:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Rh(z,u,r)}finally{l(u,r),n(y)}},vmi_color:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Eh(z,u,r)}finally{l(u,r),n(y)}},vmi_view_model:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Sh(z,u,r)}finally{l(u,r),n(y)}},vmi_property:(z,x,r,y,u)=>{const B=m();let K=0,S=0;try{K=g(x,r);S=g(y,4*u);const ca=
c.Nh(z,K,r,S,u);v(S,y,4*u);return ca}finally{l(S,4*u),l(K,r),n(B)}},vmi_instance:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Kh(z,u,r)}finally{l(u,r),n(y)}},vmi_symbol_index:c.Qh,vmi_equal:c.Gh,vmi_identity:c.Ih,view_model_get:c.zh,vmi_list:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Lh(z,u,r)}finally{l(u,r),n(y)}},vmi_enum:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Fh(z,u,r)}finally{l(u,r),n(y)}},vmi_image:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Jh(z,u,r)}finally{l(u,
r),n(y)}},vmi_font:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Hh(z,u,r)}finally{l(u,r),n(y)}},vmi_blob:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Ch(z,u,r)}finally{l(u,r),n(y)}},vmi_artboard:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Bh(z,u,r)}finally{l(u,r),n(y)}},image_get:c.Zg,image_set:c.$g,font_get:c.Tg,font_set:c.Vg,font_release:c.Ug,blob_present:c.Bg,blob_get:(z,x,r)=>{const y=m();let u=0;try{u=g(x,r);const B=c.zg(z,u,r);v(u,x,r);return B}finally{l(u,r),n(y)}},blob_read:(z,
x,r,y)=>{const u=m();let B=0;try{B=d(r,y);const K=c.Cg(z,x,B,y);v(B,r,K>>>0<=y?K>>>0:0);return K}finally{l(B,y),n(u)}},blob_name:(z,x,r)=>{const y=m();let u=0;try{u=g(x,r);const B=c.Ag(z,u,r);v(u,x,r);return B}finally{l(u,r),n(y)}},blob_set:(z,x,r)=>{const y=m();let u=0;try{u=g(x,r),c.Eg(z,u,r)}finally{l(u,r),n(y)}},blob_clear:c.yg,blob_seen:c.Dg,blob_changed:c.xg,artboard_get:c.vg,artboard_set:c.wg,enum_get:(z,x,r)=>{const y=m();let u=0;try{u=g(x,r);const B=c.Qg(z,u,r);v(u,x,r);return B}finally{l(u,
r),n(y)}},enum_set:(z,x,r)=>{const y=m();let u=0;try{u=g(x,r),c.Rg(z,u,r)}finally{l(u,r),n(y)}},enum_values:(z,x,r)=>{const y=m();let u=0;try{u=g(x,r);const B=c.Sg(z,u,r);v(u,x,r);return B}finally{l(u,r),n(y)}},prop_release:c.rh,prop_equal:c.ph,prop_identity:c.qh,trigger_fire:c.wh,list_length:c.eh,list_push:c.gh,list_pop:c.fh,list_shift:c.kh,list_clear:c.ah,list_swap:c.lh,list_insert:c.dh,list_remove:c.hh,list_remove_at:c.jh,list_remove_all_of:c.ih,list_get:c.bh,view_model_set:c.Ah,color_get:c.Hg,
color_set:c.Ig,number_get:c.nh,number_set:c.oh,boolean_get:c.Fg,boolean_set:c.Gg,string_get:(z,x,r)=>{const y=m();let u=0;try{u=g(x,r);const B=c.uh(z,u,r);v(u,x,r);return B}finally{l(u,r),n(y)}},string_changed:c.th,string_set:(z,x,r)=>{const y=m();let u=0;try{u=g(x,r),c.vh(z,u,r)}finally{l(u,r),n(y)}},watch:c.Th,unwatch:c.xh,convert_result:(z,x,r,y,u,B)=>{const K=m();let S=0;try{S=g(u,B),c.Pg(z,x,r,y,S,B)}finally{l(S,B),n(K)}}},rive_artboard_v1:(null===e||"rive_artboard_v1"===e)&&{release:c.nf,advance:c.qe,
update:c.uf,draw:c.ze,instance:c.Me,data:c.ye,width:c.vf,height:c.Je,set_width:c.sf,set_height:c.rf,frame_origin:c.Ge,set_frame_origin:c.qf,bounds:(z,x,r)=>{const y=m();let u=0;try{u=g(x,4*r),c.we(z,u,r),v(u,x,4*r)}finally{l(u,4*r),n(y)}},pointer_event:c.lf,scroll_event:c.pf,gamepad_event:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.He(z,u,r)}finally{l(u,r),n(y)}},keyboard_event:c.Ne,text_event:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.tf(z,u,r)}finally{l(u,r),n(y)}},lane:c.Oe,global_view_model:(z,
x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Ie(z,u,r)}finally{l(u,r),n(y)}},animation:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.re(z,u,r)}finally{l(u,r),n(y)}},animation_release:c.ue,animation_duration:c.te,animation_advance:c.se,animation_set_time:c.ve,add_to_path:c.pe,node:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Pe(z,u,r)}finally{l(u,r),n(y)}},node_release:c.bf,node_transform:(z,x,r)=>{const y=m();let u=0;try{u=g(x,4*r),c.hf(z,u,r),v(u,x,4*r)}finally{l(u,4*r),n(y)}},node_set:c.df,
node_world_transform:(z,x,r)=>{const y=m();let u=0;try{u=g(x,4*r),c.kf(z,u,r),v(u,x,4*r)}finally{l(u,4*r),n(y)}},node_set_world_transform:(z,x,r)=>{const y=m();let u=0;try{u=g(x,4*r),c.ef(z,u,r)}finally{l(u,4*r),n(y)}},node_decompose:(z,x,r)=>{const y=m();let u=0;try{u=g(x,4*r),c.Te(z,u,r)}finally{l(u,4*r),n(y)}},node_path_verbs:(z,x,r)=>{const y=m();let u=0;try{u=g(x,r);const B=c.$e(z,u,r);v(u,x,r);return B}finally{l(u,r),n(y)}},node_path_points:(z,x,r)=>{const y=m();let u=0;try{u=g(x,4*r);const B=
c.Ze(z,u,r);v(u,x,4*r);return B}finally{l(u,4*r),n(y)}},node_paint:(z,x,r)=>{const y=m();let u=0;try{u=g(x,4*r);const B=c.Xe(z,u,r);v(u,x,4*r);return B}finally{l(u,4*r),n(y)}},node_children:(z,x,r)=>{const y=m();let u=0;try{u=g(x,4*r);const B=c.Se(z,u,r);v(u,x,4*r);return B}finally{l(u,4*r),n(y)}},node_parent:c.Ye,property_key:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.mf(z,u,r)}finally{l(u,r),n(y)}},draw_visit:c.Be,draw_modulated:c.Ae,drawable_draw:c.Ce,drawable_value:(z,x,r,y)=>{const u=
m();let B=0;try{B=g(r,4*y);const K=c.Fe(z,x,B,y);v(B,r,4*y);return K}finally{l(B,4*y),n(u)}},drawable_string:(z,x,r,y)=>{const u=m();let B=0;try{B=g(r,y);const K=c.Ee(z,x,B,y);v(B,r,y);return K}finally{l(B,y),n(u)}},drawable_properties:(z,x,r)=>{const y=m();let u=0;try{u=g(x,r);const B=c.De(z,u,r);v(u,x,r);return B}finally{l(u,r),n(y)}},node_ref:c.af,node_live:c.Ve,host_artboard:c.Ke,host_node:c.Le,node_name:(z,x,r)=>{const y=m();let u=0;try{u=d(x,r);const B=c.We(z,u,r);v(u,x,B>>>0<=r?B>>>0:0);return B}finally{l(u,
r),n(y)}},node_find:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Ue(z,u,r)}finally{l(u,r),n(y)}},node_artboard_metrics:(z,x,r)=>{const y=m();let u=0;try{u=g(x,4*r),c.Qe(z,u,r),v(u,x,4*r)}finally{l(u,4*r),n(y)}},node_bounds:(z,x,r,y)=>{const u=m();let B=0;try{B=g(r,4*y),c.Re(z,x,B,y),v(B,r,4*y)}finally{l(B,4*y),n(u)}},context_property_key:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.xe(z,u,r)}finally{l(u,r),n(y)}},node_script:c.cf,node_value:(z,x,r,y)=>{const u=m();let B=0;try{B=g(r,
4*y);const K=c.jf(z,x,B,y);v(B,r,4*y);return K}finally{l(B,4*y),n(u)}},node_string:(z,x,r,y)=>{const u=m();let B=0;try{B=g(r,y);const K=c.gf(z,x,B,y);v(B,r,y);return K}finally{l(B,y),n(u)}},node_shape_paint:(z,x,r,y)=>{const u=m();let B=0;try{B=g(r,4*y);const K=c.ff(z,x,B,y);v(B,r,4*y);return K}finally{l(B,4*y),n(u)}}},rive_audio_v1:(null===e||"rive_audio_v1"===e)&&{source:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Qf(z,u,r)}finally{l(u,r),n(y)}},source_release:c.Tf,source_duration:c.Sf,
source_sample_rate:c.Uf,source_channels:c.Rf,source_to_blob:c.Vf,stream:c.Wf,stream_ring:c.$f,stream_seeks:c.cg,stream_channels:c.Xf,stream_sample_rate:c.ag,stream_seek_frame:c.bg,stream_set_loop:c.dg,stream_ended:c.Yf,stream_release:c.Zf,play:c.wf,play_at_time:c.yf,play_in_time:c.Af,play_at_frame:c.xf,play_in_frame:c.zf,time:c.eg,time_frame:c.fg,sample_rate:c.Df,processor_sample_rate:c.Cf,processor_channels:c.Bf,sound_release:c.Hf,sound_play:c.Gf,sound_pause:c.Ff,sound_resume:c.If,sound_stop:c.Mf,
sound_seek:c.Jf,sound_seek_frame:c.Kf,sound_completed:c.Ef,sound_time:c.Nf,sound_time_frame:c.Of,sound_volume:c.Pf,sound_set_volume:c.Lf},rive_path_v1:(null===e||"rive_path_v1"===e)&&{"new":c.Zk,update:(z,x,r,y,u,B)=>{const K=m();let S=0,ca=0;try{S=g(x,r),ca=g(y,4*u),c.bl(z,S,r,ca,u,B)}finally{l(ca,4*u),l(S,r),n(K)}},release:c.al,add:c.Xk,verbs:(z,x,r)=>{const y=m();let u=0;try{u=g(x,r);const B=c.cl(z,u,r);v(u,x,r);return B}finally{l(u,r),n(y)}},points:(z,x,r)=>{const y=m();let u=0;try{u=g(x,4*r);
const B=c.$k(z,u,r);v(u,x,4*r);return B}finally{l(u,4*r),n(y)}},effect_result:(z,x,r,y)=>{const u=m();let B=0,K=0;try{B=g(z,x),K=g(r,4*y),c.Yk(B,x,K,y)}finally{l(K,4*y),l(B,x),n(u)}}},rive_measure_v1:(null===e||"rive_measure_v1"===e)&&{path_new:(z,x,r,y)=>{const u=m();let B=0,K=0;try{return B=g(z,x),K=g(r,4*y),c.vk(B,x,K,y)}finally{l(K,4*y),l(B,x),n(u)}},contours_new:(z,x,r,y)=>{const u=m();let B=0,K=0;try{return B=g(z,x),K=g(r,4*y),c.qk(B,x,K,y)}finally{l(K,4*y),l(B,x),n(u)}},contour_next:c.pk,length:c.uk,
is_closed:c.tk,pos_tan:(z,x,r,y)=>{const u=m();let B=0;try{B=g(r,4*y),c.wk(z,x,B,y),v(B,r,4*y)}finally{l(B,4*y),n(u)}},warp:(z,x,r,y,u)=>{const B=m();let K=0;try{K=g(y,4*u),c.yk(z,x,r,K,u),v(K,y,4*u)}finally{l(K,4*u),n(B)}},extract:c.rk,extract_read:(z,x,r,y,u)=>{const B=m();let K=0,S=0;try{K=g(x,r);S=g(y,4*u);const ca=c.sk(z,K,r,S,u);v(K,x,r);v(S,y,4*u);return ca}finally{l(S,4*u),l(K,r),n(B)}},release:c.xk},rive_paint_v1:(null===e||"rive_paint_v1"===e)&&{"new":c.Pk,release:c.Qk,style:c.Tk,color:c.Mk,
thickness:c.Uk,join:c.Ok,cap:c.Lk,blend_mode:c.Kk,feather:c.Nk,shader:c.Rk,shader_transform:(z,x,r)=>{const y=m();let u=0;try{u=g(x,4*r),c.Sk(z,u,r)}finally{l(u,4*r),n(y)}}},rive_canvas_v1:(null===e||"rive_canvas_v1"===e)&&{"new":c.qg,release:c.rg,width:c.tg,height:c.og,resize:c.sg,image:c.pg,begin_frame:c.mg,end_frame:c.ng},rive_gpu_v1:(null===e||"rive_gpu_v1"===e)&&{features:(z,x)=>{const r=m();let y=0;try{y=g(z,4*x);const u=c.jj(y,x);v(y,z,4*x);return u}finally{l(y,4*x),n(r)}},canvas_new:c.bj,
canvas_release:c.cj,canvas_color_view:(z,x,r)=>{const y=m();let u=0;try{u=g(x,4*r);const B=c.$i(z,u,r);v(u,x,4*r);return B}finally{l(u,4*r),n(y)}},canvas_image:c.aj,canvas_resize:(z,x,r,y,u)=>{const B=m();let K=0;try{K=g(y,4*u);const S=c.dj(z,x,r,K,u);v(K,y,4*u);return S}finally{l(K,4*u),n(B)}},target_view:(z,x,r)=>{const y=m();let u=0;try{u=g(x,4*r);const B=c.Kj(z,u,r);v(u,x,4*r);return B}finally{l(u,4*r),n(y)}},pass_begin:(z,x,r,y)=>{const u=m();let B=0,K=0;try{return B=g(z,x),K=g(r,y),c.lj(B,x,
K,y)}finally{l(K,y),l(B,x),n(u)}},pass_set_pipeline:c.uj,pass_set_vertex_buffer:c.xj,pass_set_index_buffer:c.tj,pass_set_bind_group:(z,x,r,y,u)=>{const B=m();let K=0;try{K=g(y,u),c.rj(z,x,r,K,u)}finally{l(K,u),n(B)}},pass_set_viewport:c.yj,pass_set_scissor:c.vj,pass_set_stencil_reference:c.wj,pass_set_blend_color:c.sj,pass_draw:c.mj,pass_draw_indexed:c.nj,pass_finish:c.pj,pass_release:c.qj,image_view:c.kj,buffer_new:(z,x,r,y,u)=>{const B=m();let K=0;try{return K=g(y,u),c.Ui(z,x,r,K,u)}finally{l(K,
u),n(B)}},buffer_update:(z,x,r,y)=>{const u=m();let B=0;try{B=g(r,y),c.Yi(z,x,B,y)}finally{l(B,y),n(u)}},buffer_update_blob:c.Zi,buffer_new_blob:c.Vi,buffer_release:c.Xi,texture_new:(z,x)=>{const r=m();let y=0;try{return y=g(z,x),c.Nj(y,x)}finally{l(y,x),n(r)}},texture_upload:(z,x,r,y,u)=>{const B=m();let K=0,S=0;try{K=g(x,r),S=g(y,u),c.Pj(z,K,r,S,u)}finally{l(S,u),l(K,r),n(B)}},texture_release:c.Oj,sampler_new:(z,x)=>{const r=m();let y=0;try{return y=g(z,x),c.Bj(y,x)}finally{l(y,x),n(r)}},sampler_release:c.Cj,
texture_view_new:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Qj(z,u,r)}finally{l(u,r),n(y)}},texture_view_release:c.Rj,shader_target:c.Jj,shader_asset_bytes:(z,x,r,y,u)=>{const B=m();let K=0,S=0;try{K=g(x,r);S=g(y,u);const ca=c.Dj(z,K,r,S,u);v(S,y,u);return ca}finally{l(S,u),l(K,r),n(B)}},shader_asset_id:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Ej(z,u,r)}finally{l(u,r),n(y)}},shader_asset_version:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Fj(z,u,r)}finally{l(u,r),n(y)}},
shader_module_from_asset:(z,x,r,y)=>{const u=m();let B=0;try{return B=g(x,r),c.Gj(z,B,r,y)}finally{l(B,r),n(u)}},shader_module_from_rstb:(z,x,r,y)=>{const u=m();let B=0;try{return B=g(z,x),c.Hj(B,x,r,y)}finally{l(B,x),n(u)}},shader_module_release:c.Ij,bind_group_layout_new:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Oi(z,u,r)}finally{l(u,r),n(y)}},bind_group_layout_release:c.Pi,bind_group_layout_from_shader:(z,x,r,y)=>{const u=m();let B=0;try{return B=g(r,4*y),c.Mi(z,x,B,y)}finally{l(B,4*
y),n(u)}},bind_group_layout_from_shaders:(z,x,r,y,u)=>{const B=m();let K=0;try{return K=g(y,4*u),c.Ni(z,x,r,K,u)}finally{l(K,4*u),n(B)}},bind_group_layout_from_entries:(z,x,r,y,u,B,K)=>{const S=m();let ca=0,ra=0;try{return ca=g(x,r),ra=g(u,B),c.Li(z,ca,r,y,ra,B,K)}finally{l(ra,B),l(ca,r),n(S)}},bind_group_new:(z,x,r,y,u,B,K)=>{const S=m();let ca=0,ra=0,Ba=0;try{return ca=g(x,r),ra=g(y,u),Ba=g(B,K),c.Qi(z,ca,r,ra,u,Ba,K)}finally{l(Ba,K),l(ra,u),l(ca,r),n(S)}},bind_group_release:c.Si,pipeline_new:(z,
x,r,y)=>{const u=m();let B=0,K=0;try{return B=g(z,x),K=g(r,y),c.zj(B,x,K,y)}finally{l(K,y),l(B,x),n(u)}},pipeline_release:c.Aj,bind_group_layout_from_compute_entry:(z,x,r,y)=>{const u=m();let B=0;try{return B=g(x,r),c.Ki(z,B,r,y)}finally{l(B,r),n(u)}},bind_group_new_v2:(z,x,r,y)=>{const u=m();let B=0,K=0;try{return B=g(z,x),K=g(r,y),c.Ri(B,x,K,y)}finally{l(K,y),l(B,x),n(u)}},compute_pipeline_new:(z,x,r,y,u,B,K)=>{const S=m();let ca=0,ra=0,Ba=0;try{return ca=g(x,r),ra=g(y,4*u),Ba=g(B,K),c.ij(z,ca,
r,ra,u,Ba,K)}finally{l(Ba,K),l(ra,4*u),l(ca,r),n(S)}},compute_pass_begin:(z,x)=>{const r=m();let y=0;try{return y=g(z,x),c.ej(y,x)}finally{l(y,x),n(r)}},compute_pass_set_pipeline:c.hj,compute_pass_dispatch:c.fj,pass_draw_indirect:c.oj,compute_pass_dispatch_indirect:c.gj,texture_copy:(z,x,r,y)=>{const u=m();let B=0;try{B=g(r,y),c.Lj(z,x,B,y)}finally{l(B,y),n(u)}},texture_copy_to_buffer:(z,x,r,y)=>{const u=m();let B=0;try{B=g(r,y),c.Mj(z,x,B,y)}finally{l(B,y),n(u)}},buffer_copy:c.Ti,buffer_read:c.Wi},
rive_mat4_v1:(null===e||"rive_mat4_v1"===e)&&{multiply:(z,x,r,y,u,B)=>{const K=m();let S=0,ca=0,ra=0;try{S=g(z,x),ca=g(r,y),ra=g(u,B),c.nk(S,x,ca,y,ra,B),v(S,z,x)}finally{l(ra,B),l(ca,y),l(S,x),n(K)}},invert:(z,x,r,y)=>{const u=m();let B=0,K=0;try{B=g(z,x);K=g(r,y);const S=c.mk(B,x,K,y);v(B,z,x);return S}finally{l(K,y),l(B,x),n(u)}}},rive_buffer_v1:(null===e||"rive_buffer_v1"===e)&&{"new":c.jg,update:(z,x,r)=>{const y=m();let u=0;try{u=g(x,r),c.lg(z,u,r)}finally{l(u,r),n(y)}},release:c.kg},rive_mesh_instances_v1:(null===
e||"rive_mesh_instances_v1"===e)&&{"new":c.zk,resize:c.Bk,update:(z,x,r,y)=>{const u=m();let B=0;try{B=g(r,y),c.Ck(z,x,B,y)}finally{l(B,y),n(u)}},release:c.Ak},rive_blob_v1:(null===e||"rive_blob_v1"===e)&&{asset_bytes:(z,x,r,y,u)=>{const B=m();let K=0,S=0;try{K=g(x,r);S=g(y,u);const ca=c.gg(z,K,r,S,u);v(S,y,u);return ca}finally{l(S,u),l(K,r),n(B)}},asset_read:(z,x,r,y,u,B)=>{const K=m();let S=0,ca=0;try{S=g(x,r);ca=d(u,B);const ra=c.hg(z,S,r,y,ca,B);v(ca,u,ra>>>0<=B?ra>>>0:0);return ra}finally{l(ca,
B),l(S,r),n(K)}},asset_version:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.ig(z,u,r)}finally{l(u,r),n(y)}}},rive_image_v1:(null===e||"rive_image_v1"===e)&&{from_asset:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Uj(z,u,r)}finally{l(u,r),n(y)}},width:c.Zj,height:c.Wj,release:c.Yj,decode:(z,x,r)=>{const y=m();let u=0;try{return u=g(z,x),c.Sj(u,x,r)}finally{l(u,x),n(y)}},decode_cancel:c.Tj,load:(z,x)=>{const r=m();let y=0;try{return y=g(z,x),c.Xj(y,x)}finally{l(y,x),n(r)}},from_pixels:(z,
x,r,y)=>{const u=m();let B=0;try{return B=g(r,y),c.Vj(z,x,B,y)}finally{l(B,y),n(u)}}},rive_font_v1:(null===e||"rive_font_v1"===e)&&{from_asset:(z,x,r)=>{const y=m();let u=0;try{return u=g(x,r),c.Bi(z,u,r)}finally{l(u,r),n(y)}},decode:(z,x)=>{const r=m();let y=0;try{return y=g(z,x),c.zi(y,x)}finally{l(y,x),n(r)}},release:c.Hi,metrics:(z,x,r)=>{const y=m();let u=0;try{u=g(x,4*r),c.Gi(z,u,r),v(u,x,4*r)}finally{l(u,4*r),n(y)}},weight:c.Ii,is_italic:c.Fi,axis_count:c.xi,axis:(z,x,r,y)=>{const u=m();let B=
0;try{B=g(r,4*y),c.wi(z,x,B,y),v(B,r,4*y)}finally{l(B,4*y),n(u)}},axis_value:c.yi,features:(z,x,r)=>{const y=m();let u=0;try{u=g(x,4*r);const B=c.Ai(z,u,r);v(u,x,4*r);return B}finally{l(u,4*r),n(y)}},has_glyph:c.Ei,with_options:(z,x,r,y,u)=>{const B=m();let K=0,S=0;try{return K=g(x,4*r),S=g(y,4*u),c.Ji(z,K,r,S,u)}finally{l(S,4*u),l(K,4*r),n(B)}},glyph_verbs:(z,x,r,y)=>{const u=m();let B=0;try{B=g(r,y);const K=c.Di(z,x,B,y);v(B,r,y);return K}finally{l(B,y),n(u)}},glyph_points:(z,x,r,y)=>{const u=m();
let B=0;try{B=g(r,4*y);const K=c.Ci(z,x,B,y);v(B,r,4*y);return K}finally{l(B,4*y),n(u)}}},rive_text_v1:(null===e||"rive_text_v1"===e)&&{"new":c.zm,release:c.Am,append:(z,x,r,y,u,B,K,S,ca)=>{const ra=m();let Ba=0;try{Ba=g(x,r),c.om(z,Ba,r,y,u,B,K,S,ca)}finally{l(Ba,r),n(ra)}},set_marks:c.Dm,clear:c.rm,layout:(z,x,r)=>{const y=m();let u=0;try{u=g(x,r),c.wm(z,u,r)}finally{l(u,r),n(y)}},draw:c.sm,draw_lines:c.tm,bounds:(z,x,r)=>{const y=m();let u=0;try{u=g(x,4*r),c.pm(z,u,r),v(u,x,4*r)}finally{l(u,4*
r),n(y)}},length:c.xm,lines:(z,x,r)=>{const y=m();let u=0;try{u=g(x,4*r);const B=c.ym(z,u,r);v(u,x,4*r);return B}finally{l(u,4*r),n(y)}},runs:(z,x,r)=>{const y=m();let u=0;try{u=g(x,4*r);const B=c.Bm(z,u,r);v(u,x,4*r);return B}finally{l(u,4*r),n(y)}},glyphs:(z,x,r)=>{const y=m();let u=0;try{u=g(x,4*r);const B=c.um(z,u,r);v(u,x,4*r);return B}finally{l(u,4*r),n(y)}},hit_test:c.vm,caret:(z,x,r,y)=>{const u=m();let B=0;try{B=g(r,4*y);const K=c.qm(z,x,B,y);v(B,r,4*y);return K}finally{l(B,4*y),n(u)}},selection_rects:(z,
x,r,y,u)=>{const B=m();let K=0;try{K=g(y,4*u);const S=c.Cm(z,x,r,K,u);v(K,y,4*u);return S}finally{l(K,4*u),n(B)}}},rive_shader_v1:(null===e||"rive_shader_v1"===e)&&{linear:c.yl,radial:c.zl,release:c.Al},rive_test_v1:(null===e||"rive_test_v1"===e)&&{blob:(z,x,r,y)=>{const u=m();let B=0,K=0;try{B=g(z,x);K=g(r,y);const S=c.nm(B,x,K,y);v(K,r,y);return S}finally{l(K,y),l(B,x),n(u)}}},rive_transition_v1:(null===e||"rive_transition_v1"===e)&&{child_draw:c.Gm,child_width:c.Im,child_height:c.Hm,child_artboard:c.Fm},
rive_renderer_v1:(null===e||"rive_renderer_v1"===e)&&{save:c.ll,restore:c.kl,transform:c.ml,draw_path:c.hl,clip_path:c.dl,modulate_opacity:c.jl,modulate_color:c.il,draw_image:c.el,draw_image_mesh:c.fl,draw_image_mesh_instanced:c.gl},rive_net_v1:(null===e||"rive_net_v1"===e)&&{fetch:(z,x,r)=>{const y=m();let u=0;try{return u=g(z,x),c.Ik(u,x,r)}finally{l(u,x),n(y)}},fetch_cancel:c.Jk,body_read:c.Fk,body_take:(z,x,r)=>{const y=m();let u=0;try{u=d(x,r);const B=c.Gk(z,u,r);v(u,x,B>>>0<=r?B>>>0:0);return B}finally{l(u,
r),n(y)}},body_blob:c.Dk,body_unwait:c.Hk,body_cancel:c.Ek},rive_socket_v1:(null===e||"rive_socket_v1"===e)&&{open:(z,x)=>{const r=m();let y=0;try{return y=g(z,x),c.jm(y,x)}finally{l(y,x),n(r)}},state:c.lm,close_code:c.gm,buffered:c.em,send:(z,x,r)=>{const y=m();let u=0;try{u=g(x,r),c.km(z,u,r)}finally{l(u,r),n(y)}},next_length:c.im,take:(z,x,r)=>{const y=m();let u=0;try{u=d(x,r);const B=c.mm(z,u,r);v(u,x,B>>>0<=r?B>>>0:0);return B}finally{l(u,r),n(y)}},close:c.fm,hold:c.hm},rive_file_v1:(null===
e||"rive_file_v1"===e)&&{decode:(z,x,r,y)=>{const u=m();let B=0,K=0;try{B=g(z,x);K=g(r,4*y);const S=c.di(B,x,K,y);v(K,r,4*y);return S}finally{l(K,4*y),l(B,x),n(u)}},decode_blob:(z,x,r)=>{const y=m();let u=0;try{u=g(x,4*r);const B=c.fi(z,u,r);v(u,x,4*r);return B}finally{l(u,4*r),n(y)}},release:c.vi,artboard_count:c.Wh,artboard_name:(z,x,r,y)=>{const u=m();let B=0;try{B=g(r,y);const K=c.Xh(z,x,B,y);v(B,r,y);return K}finally{l(B,y),n(u)}},bindable:(z,x,r,y)=>{const u=m();let B=0;try{return B=g(x,r),
c.Yh(z,B,r,y)}finally{l(B,r),n(u)}},bindable_release:c.ci,bindable_name:(z,x,r)=>{const y=m();let u=0;try{u=g(x,r);const B=c.bi(z,u,r);v(u,x,r);return B}finally{l(u,r),n(y)}},bindable_data:c.Zh,host_bindable:(z,x,r,y)=>{const u=m();let B=0;try{return B=g(x,r),c.hi(z,B,r,y)}finally{l(B,r),n(u)}},bindable_equal:c.$h,bindable_identity:c.ai,artboard:(z,x,r,y)=>{const u=m();let B=0;try{return B=g(x,r),c.Vh(z,B,r,y)}finally{l(B,r),n(u)}},decode_apart:(z,x,r,y,u,B)=>{const K=m();let S=0,ca=0;try{S=g(z,x);
ca=g(u,4*B);const ra=c.ei(S,x,r,y,ca,B);v(ca,u,4*B);return ra}finally{l(ca,4*B),l(S,x),n(K)}},decode_blob_apart:(z,x,r,y,u)=>{const B=m();let K=0;try{K=g(y,4*u);const S=c.gi(z,x,r,K,u);v(K,y,4*u);return S}finally{l(K,4*u),n(B)}},loaded:c.ui,isolation:c.ii,lane:c.ki,lane_isolation:c.ni,lane_stoppable:c.ti,lane_busy_ms:c.li,lane_frames:c.mi,lane_stop_after_ms:c.si,lane_set_stop_after_ms:c.ri,lane_patience_ms:c.oi,lane_set_patience_ms:c.pi},rive_lanes_v1:(null===e||"rive_lanes_v1"===e)&&{start:(z,x,
r,y,u,B)=>{const K=m();let S=0,ca=0;try{return S=g(r,y),ca=g(u,4*B),c.gk(z,x,S,y,ca,B)}finally{l(ca,4*B),l(S,y),n(K)}},state:c.hk,failed:(z,x,r)=>{const y=m();let u=0;try{u=d(x,r);const B=c.dk(z,u,r);v(u,x,B>>>0<=r?B>>>0:0);return B}finally{l(u,r),n(y)}},stop:c.ik,release:c.ek,result:c.fk,watch:c.lk,wait:c.jk,cancel_wait:c.ck,wait_within:c.kk},rive_jobs_v1:(null===e||"rive_jobs_v1"===e)&&{threads:c.bk,join:c.$j,join_any:(z,x,r)=>{const y=m();let u=0;try{return u=g(z,4*x),c.ak(u,x,r)}finally{l(u,4*
x),n(y)}}},rive_parallel_v1:(null===e||"rive_parallel_v1"===e)&&{size:c.Wk,run:c.Vk,waiting:()=>{}},rive_shared_v1:(null===e||"rive_shared_v1"===e)&&{region_create:c.Jl,region_size:c.Nl,region_lock:c.Kl,region_unlock:c.Ol,region_read:(z,x,r,y)=>{const u=m();let B=0;try{B=d(r,y);const K=c.Ml(z,x,B,y);v(B,r,0!==K?y:0);return K}finally{l(B,y),n(u)}},region_write:(z,x,r,y)=>{const u=m();let B=0;try{return B=g(r,y),c.Pl(z,x,B,y)}finally{l(B,y),n(u)}},region_poisoned:c.Ll,atomic_load:c.Dl,atomic_store:c.El,
atomic_add:c.Bl,atomic_cas:c.Cl,ring_create:c.Sl,ring_write:(z,x,r,y,u)=>{const B=m();let K=0,S=0;try{return K=g(x,r),S=g(y,4*u),c.Xl(z,K,r,S,u)}finally{l(S,4*u),l(K,r),n(B)}},ring_read:(z,x,r)=>{const y=m();let u=0;try{u=d(x,r);const B=c.Ul(z,u,r);z=B-1;v(u,x,z>>>0<=r?z>>>0:0);return B}finally{l(u,r),n(y)}},ring_drop:c.Tl,ring_used:c.Wl,ring_signal:c.Vl,snapshot_create:c.am,snapshot_publish:(z,x,r,y,u)=>{const B=m();let K=0,S=0;try{return K=g(x,r),S=g(y,4*u),c.bm(z,K,r,S,u)}finally{l(S,4*u),l(K,
r),n(B)}},snapshot_read:(z,x,r)=>{const y=m();let u=0;try{u=d(x,r);const B=c.cm(z,u,r);z=B-1;v(u,x,z>>>0<=r?z>>>0:0);return B}finally{l(u,r),n(y)}},snapshot_seq:c.dm,read_done:c.Il,signal_create:c.Yl,signal_notify:c.Zl,signal_seq:c.$l,blob_create:(z,x)=>{const r=m();let y=0;try{return y=g(z,x),c.Fl(y,x)}finally{l(y,x),n(r)}},blob_size:c.Hl,blob_read:(z,x,r,y)=>{const u=m();let B=0;try{B=d(r,y);const K=c.Gl(z,x,B,y);v(B,r,K>>>0<=y?K>>>0:0);return K}finally{l(B,y),n(u)}},retain:c.Rl,release:c.Ql},rive_editor_v1:(null===
e||"rive_editor_v1"===e)&&{input_bytes:(z,x,r,y,u,B,K)=>{const S=m();let ca=0,ra=0,Ba=0;try{ca=g(z,x);ra=g(r,y);Ba=d(B,K);const jb=c.Uh(ca,x,ra,y,u,Ba,K);v(Ba,B,jb>>>0<=K?jb>>>0:0);return jb}finally{l(Ba,K),l(ra,y),l(ca,x),n(S)}}}}}function k(q,a,e=null){const c=a.Ya??{i:!1},m=()=>{const h=Error(a.j);a.j=null;throw h;},n=()=>{throw Error("librive faulted in a nested script call");},t=()=>{throw Error("script VM was released");};return{ul:(null===e||"rive_rt_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&
c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(0)),vl:(null===e||"rive_rt_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(1)),ol:(null===e||"rive_rt_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(2)),sl:(null===e||"rive_rt_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(3)),
pl:(null===e||"rive_rt_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(4)),rl:(null===e||"rive_rt_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(5)),ql:(null===e||"rive_rt_v1"===e)&&(h=>()=>{0===a.g&&t();c.i&&c.l++;try{h(a.g)}catch(d){var b=d;a.h=!0;throw b;}a.h&&n();null!==a.j&&m()})(q(6)),wl:(null===e||"rive_rt_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&
c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(7)),tl:(null===e||"rive_rt_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(8)),xl:(null===e||"rive_rt_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(9)),nl:(null===e||"rive_rt_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;
try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(10)),yh:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(11)),sh:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(12)),Wg:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,
b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(13)),Xg:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(14)),Jg:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(15)),Mg:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=
g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(16)),Og:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(17)),Ng:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(18)),Kg:(null===e||"rive_data_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&
m();return g})(q(19)),Lg:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(20)),Yg:(null===e||"rive_data_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(21)),mh:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();
return v})(q(22)),Oh:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(23)),Mh:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(24)),Dh:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(25)),
Ph:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(26)),Rh:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(27)),Eh:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(28)),
Sh:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(29)),Nh:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;let H;try{H=h(a.g,b,d,g,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return H})(q(30)),Kh:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(31)),
Qh:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(32)),Gh:(null===e||"rive_data_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(33)),Ih:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(34)),zh:(null===e||"rive_data_v1"===
e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(35)),Lh:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(36)),Fh:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(37)),Jh:(null===e||"rive_data_v1"===e)&&
(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(38)),Hh:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(39)),Ch:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(40)),Bh:(null===e||"rive_data_v1"===
e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(41)),Zg:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(42)),$g:(null===e||"rive_data_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(43)),Tg:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();
c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(44)),Vg:(null===e||"rive_data_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(45)),Ug:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(46)),Bg:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=
g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(47)),zg:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(48)),Cg:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(49)),Ag:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=
v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(50)),Eg:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(51)),yg:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(52)),Dg:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(53)),xg:(null===
e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(54)),vg:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(55)),wg:(null===e||"rive_data_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(56)),Qg:(null===e||"rive_data_v1"===e)&&(h=>(b,d,
g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(57)),Rg:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(58)),Sg:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(59)),rh:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&
t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(60)),ph:(null===e||"rive_data_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(61)),qh:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(62)),wh:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=
d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(63)),eh:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(64)),gh:(null===e||"rive_data_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(65)),fh:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(66)),
kh:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(67)),ah:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(68)),lh:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(69)),dh:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g)=>
{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(70)),hh:(null===e||"rive_data_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(71)),jh:(null===e||"rive_data_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(72)),ih:(null===e||"rive_data_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=
g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(73)),bh:(null===e||"rive_data_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(74)),Ah:(null===e||"rive_data_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(75)),Hg:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();
return d})(q(76)),Ig:(null===e||"rive_data_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(77)),nh:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(78)),oh:(null===e||"rive_data_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(79)),Fg:(null===e||"rive_data_v1"===
e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(80)),Gg:(null===e||"rive_data_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(81)),uh:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(82)),th:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();
c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(83)),vh:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(84)),Th:(null===e||"rive_data_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(85)),xh:(null===e||"rive_data_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=
d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(86)),Pg:(null===e||"rive_data_v1"===e)&&(h=>(b,d,g,l,v,H)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l,v,H)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(87)),nf:(null===e||"rive_artboard_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(88)),qe:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==
a.j&&m();return g})(q(89)),uf:(null===e||"rive_artboard_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(90)),ze:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(91)),Me:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(92)),ye:(null===
e||"rive_artboard_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(93)),vf:(null===e||"rive_artboard_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(94)),Je:(null===e||"rive_artboard_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(95)),sf:(null===e||"rive_artboard_v1"===
e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(96)),rf:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(97)),Ge:(null===e||"rive_artboard_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(98)),qf:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&
c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(99)),we:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(100)),lf:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;let H;try{H=h(a.g,b,d,g,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return H})(q(101)),pf:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g,l,v,H,P,z,x)=>{0===a.g&&t();
c.i&&c.l++;let r;try{r=h(a.g,b,d,g,l,v,H,P,z,x)}catch(y){throw b=y,a.h=!0,b;}a.h&&n();null!==a.j&&m();return r})(q(102)),He:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(103)),Ne:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;let H;try{H=h(a.g,b,d,g,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return H})(q(104)),tf:(null===e||"rive_artboard_v1"===
e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(105)),Oe:(null===e||"rive_artboard_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(106)),Ie:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(107)),re:(null===e||"rive_artboard_v1"===
e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(108)),ue:(null===e||"rive_artboard_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(109)),te:(null===e||"rive_artboard_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(110)),se:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d)=>
{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(111)),ve:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(112)),pe:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g,l,v,H,P,z)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l,v,H,P,z)}catch(x){throw b=x,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(113)),Pe:(null===e||"rive_artboard_v1"===e)&&(h=>(b,
d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(114)),bf:(null===e||"rive_artboard_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(115)),hf:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(116)),df:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();
c.i&&c.l++;try{h(a.g,b,d,g,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(117)),kf:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(118)),ef:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(119)),Te:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,
g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(120)),$e:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(121)),Ze:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(122)),Xe:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=
h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(123)),Se:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(124)),Ye:(null===e||"rive_artboard_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(125)),mf:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;
let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(126)),Be:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(127)),Ae:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(128)),Ce:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=
g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(129)),Fe:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(130)),Ee:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(131)),De:(null===e||"rive_artboard_v1"===e)&&(h=>void 0===h?p("rive_artboard_v1","drawable_properties"):
(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(132)),af:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(133)),Ve:(null===e||"rive_artboard_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(134)),Ke:(null===e||"rive_artboard_v1"===
e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(135)),Le:(null===e||"rive_artboard_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(136)),We:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(137)),Ue:(null===e||"rive_artboard_v1"===
e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(138)),Qe:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(139)),Re:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(140)),xe:(null===e||"rive_artboard_v1"===e)&&(h=>
(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(141)),cf:(null===e||"rive_artboard_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(142)),jf:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(143)),gf:(null===e||"rive_artboard_v1"===
e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(144)),ff:(null===e||"rive_artboard_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(145)),Qf:(null===e||"rive_audio_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(146)),Tf:(null===
e||"rive_audio_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(147)),Sf:(null===e||"rive_audio_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(148)),Uf:(null===e||"rive_audio_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(149)),Rf:(null===e||"rive_audio_v1"===e)&&(h=>b=>
{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(150)),Vf:(null===e||"rive_audio_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(151)),Wf:(null===e||"rive_audio_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;let H;try{H=h(a.g,b,d,g,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return H})(q(152)),$f:(null===e||"rive_audio_v1"===
e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(153)),cg:(null===e||"rive_audio_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(154)),Xf:(null===e||"rive_audio_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(155)),ag:(null===e||"rive_audio_v1"===e)&&(h=>b=>{0===
a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(156)),bg:(null===e||"rive_audio_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(157)),dg:(null===e||"rive_audio_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(158)),Yf:(null===e||"rive_audio_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;
let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(159)),Zf:(null===e||"rive_audio_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(160)),wf:(null===e||"rive_audio_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(161)),yf:(null===e||"rive_audio_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=
l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(162)),Af:(null===e||"rive_audio_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(163)),xf:(null===e||"rive_audio_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(164)),zf:(null===e||"rive_audio_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=
l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(165)),eg:(null===e||"rive_audio_v1"===e)&&(h=>()=>{0===a.g&&t();c.i&&c.l++;try{var b=h(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(q(166)),fg:(null===e||"rive_audio_v1"===e)&&(h=>()=>{0===a.g&&t();c.i&&c.l++;try{var b=h(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(q(167)),Df:(null===e||"rive_audio_v1"===e)&&(h=>()=>{0===a.g&&t();c.i&&c.l++;try{var b=h(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==
a.j&&m();return b})(q(168)),Cf:(null===e||"rive_audio_v1"===e)&&(h=>()=>{0===a.g&&t();c.i&&c.l++;try{var b=h(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(q(169)),Bf:(null===e||"rive_audio_v1"===e)&&(h=>()=>{0===a.g&&t();c.i&&c.l++;try{var b=h(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(q(170)),Hf:(null===e||"rive_audio_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(171)),Gf:(null===
e||"rive_audio_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(172)),Ff:(null===e||"rive_audio_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(173)),If:(null===e||"rive_audio_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(174)),Mf:(null===e||"rive_audio_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,
b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(175)),Jf:(null===e||"rive_audio_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(176)),Kf:(null===e||"rive_audio_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(177)),Ef:(null===e||"rive_audio_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=
g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(178)),Nf:(null===e||"rive_audio_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(179)),Of:(null===e||"rive_audio_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(180)),Pf:(null===e||"rive_audio_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&
n();null!==a.j&&m();return d})(q(181)),Lf:(null===e||"rive_audio_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(182)),Zk:(null===e||"rive_path_v1"===e)&&(h=>()=>{0===a.g&&t();c.i&&c.l++;try{var b=h(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(q(183)),bl:(null===e||"rive_path_v1"===e)&&(h=>(b,d,g,l,v,H)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l,v,H)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(184)),
al:(null===e||"rive_path_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(185)),Xk:(null===e||"rive_path_v1"===e)&&(h=>(b,d,g,l,v,H,P,z)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l,v,H,P,z)}catch(x){throw b=x,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(186)),cl:(null===e||"rive_path_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(187)),$k:(null===e||
"rive_path_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(188)),Yk:(null===e||"rive_path_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(189)),vk:(null===e||"rive_measure_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(190)),qk:(null===
e||"rive_measure_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(191)),pk:(null===e||"rive_measure_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(192)),uk:(null===e||"rive_measure_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(193)),tk:(null===
e||"rive_measure_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(194)),wk:(null===e||"rive_measure_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(195)),yk:(null===e||"rive_measure_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l,v)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(196)),rk:(null===e||"rive_measure_v1"===
e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(197)),sk:(null===e||"rive_measure_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;let H;try{H=h(a.g,b,d,g,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return H})(q(198)),xk:(null===e||"rive_measure_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(199)),Pk:(null===e||"rive_paint_v1"===
e)&&(h=>()=>{0===a.g&&t();c.i&&c.l++;try{var b=h(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(q(200)),Qk:(null===e||"rive_paint_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(201)),Tk:(null===e||"rive_paint_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(202)),Mk:(null===e||"rive_paint_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,
b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(203)),Uk:(null===e||"rive_paint_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(204)),Ok:(null===e||"rive_paint_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(205)),Lk:(null===e||"rive_paint_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==
a.j&&m()})(q(206)),Kk:(null===e||"rive_paint_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(207)),Nk:(null===e||"rive_paint_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(208)),Rk:(null===e||"rive_paint_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(209)),Sk:(null===e||"rive_paint_v1"===
e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(210)),qg:(null===e||"rive_canvas_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(211)),rg:(null===e||"rive_canvas_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(212)),tg:(null===e||"rive_canvas_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&
c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(213)),og:(null===e||"rive_canvas_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(214)),sg:(null===e||"rive_canvas_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(215)),pg:(null===e||"rive_canvas_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;
let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(216)),mg:(null===e||"rive_canvas_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(217)),ng:(null===e||"rive_canvas_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(218)),jj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=
l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(219)),bj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(220)),cj:(null===e||"rive_gpu_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(221)),$i:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==
a.j&&m();return l})(q(222)),aj:(null===e||"rive_gpu_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(223)),dj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;let H;try{H=h(a.g,b,d,g,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return H})(q(224)),Kj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();
null!==a.j&&m();return l})(q(225)),lj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(226)),uj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(227)),xj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&
m()})(q(228)),tj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(229)),rj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l,v)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(230)),yj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l,v,H,P)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l,v,H,P)}catch(z){throw b=z,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(231)),
vj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l,v)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(232)),wj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(233)),sj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l,v)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(234)),mj:(null===e||"rive_gpu_v1"===
e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l,v)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(235)),nj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l,v,H)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l,v,H)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(236)),pj:(null===e||"rive_gpu_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(237)),qj:(null===e||"rive_gpu_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;
try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(238)),kj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(239)),Ui:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;let H;try{H=h(a.g,b,d,g,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return H})(q(240)),Yi:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,
b,d,g,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(241)),Zi:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l,v)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(242)),Vi:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;let H;try{H=h(a.g,b,d,g,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return H})(q(243)),Xi:(null===e||"rive_gpu_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=
d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(244)),Nj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(245)),Pj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l,v)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(246)),Oj:(null===e||"rive_gpu_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&
m()})(q(247)),Bj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(248)),Cj:(null===e||"rive_gpu_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(249)),Qj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(250)),Rj:(null===
e||"rive_gpu_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(251)),Jj:(null===e||"rive_gpu_v1"===e)&&(h=>()=>{0===a.g&&t();c.i&&c.l++;try{var b=h(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(q(252)),Dj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;let H;try{H=h(a.g,b,d,g,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return H})(q(253)),Ej:(null===e||"rive_gpu_v1"===e)&&
(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(254)),Fj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(255)),Gj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(256)),Hj:(null===e||"rive_gpu_v1"===
e)&&(h=>void 0===h?p("rive_gpu_v1","shader_module_from_rstb"):(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(257)),Ij:(null===e||"rive_gpu_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(258)),Oi:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(259)),
Pi:(null===e||"rive_gpu_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(260)),Mi:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(261)),Ni:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;let H;try{H=h(a.g,b,d,g,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return H})(q(262)),Li:(null===
e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l,v,H,P)=>{0===a.g&&t();c.i&&c.l++;let z;try{z=h(a.g,b,d,g,l,v,H,P)}catch(x){throw b=x,a.h=!0,b;}a.h&&n();null!==a.j&&m();return z})(q(263)),Qi:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l,v,H,P)=>{0===a.g&&t();c.i&&c.l++;let z;try{z=h(a.g,b,d,g,l,v,H,P)}catch(x){throw b=x,a.h=!0,b;}a.h&&n();null!==a.j&&m();return z})(q(264)),Si:(null===e||"rive_gpu_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(265)),
zj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(266)),Aj:(null===e||"rive_gpu_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(267)),Ki:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(268)),Ri:(null===
e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(269)),ij:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l,v,H,P)=>{0===a.g&&t();c.i&&c.l++;let z;try{z=h(a.g,b,d,g,l,v,H,P)}catch(x){throw b=x,a.h=!0,b;}a.h&&n();null!==a.j&&m();return z})(q(270)),ej:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(271)),
hj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(272)),fj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(273)),oj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(274)),gj:(null===e||"rive_gpu_v1"===e)&&(h=>
(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(275)),Lj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(276)),Mj:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(277)),Ti:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;
try{h(a.g,b,d,g,l,v)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(278)),Wi:(null===e||"rive_gpu_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(279)),nk:(null===e||"rive_mat4_v1"===e)&&(h=>(b,d,g,l,v,H)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l,v,H)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(280)),mk:(null===e||"rive_mat4_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;
try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(281)),jg:(null===e||"rive_buffer_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(282)),lg:(null===e||"rive_buffer_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(283)),kg:(null===e||"rive_buffer_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,
b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(284)),zk:(null===e||"rive_mesh_instances_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(285)),Bk:(null===e||"rive_mesh_instances_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(286)),Ck:(null===e||"rive_mesh_instances_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l)}catch(v){throw b=
v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(287)),Ak:(null===e||"rive_mesh_instances_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(288)),gg:(null===e||"rive_blob_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;let H;try{H=h(a.g,b,d,g,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return H})(q(289)),hg:(null===e||"rive_blob_v1"===e)&&(h=>(b,d,g,l,v,H)=>{0===a.g&&t();c.i&&c.l++;let P;try{P=h(a.g,b,d,g,l,v,H)}catch(z){throw b=
z,a.h=!0,b;}a.h&&n();null!==a.j&&m();return P})(q(290)),ig:(null===e||"rive_blob_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(291)),Uj:(null===e||"rive_image_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(292)),Zj:(null===e||"rive_image_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=
g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(293)),Wj:(null===e||"rive_image_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(294)),Yj:(null===e||"rive_image_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(295)),Sj:(null===e||"rive_image_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==
a.j&&m();return l})(q(296)),Tj:(null===e||"rive_image_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(297)),Xj:(null===e||"rive_image_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(298)),Vj:(null===e||"rive_image_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(299)),
Bi:(null===e||"rive_font_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(300)),zi:(null===e||"rive_font_v1"===e)&&(h=>void 0===h?p("rive_font_v1","decode"):(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(301)),Hi:(null===e||"rive_font_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==
a.j&&m()})(q(302)),Gi:(null===e||"rive_font_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(303)),Ii:(null===e||"rive_font_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(304)),Fi:(null===e||"rive_font_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(305)),xi:(null===
e||"rive_font_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(306)),wi:(null===e||"rive_font_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(307)),yi:(null===e||"rive_font_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(308)),Ai:(null===e||"rive_font_v1"===
e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(309)),Ei:(null===e||"rive_font_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(310)),Ji:(null===e||"rive_font_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;let H;try{H=h(a.g,b,d,g,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return H})(q(311)),Di:(null===e||"rive_font_v1"===
e)&&(h=>void 0===h?p("rive_font_v1","glyph_verbs"):(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(312)),Ci:(null===e||"rive_font_v1"===e)&&(h=>void 0===h?p("rive_font_v1","glyph_points"):(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(313)),zm:(null===e||"rive_text_v1"===e)&&(h=>void 0===h?p("rive_text_v1","new"):()=>{0===a.g&&t();c.i&&
c.l++;try{var b=h(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();return b})(q(314)),Am:(null===e||"rive_text_v1"===e)&&(h=>void 0===h?p("rive_text_v1","release"):b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(315)),om:(null===e||"rive_text_v1"===e)&&(h=>void 0===h?p("rive_text_v1","append"):(b,d,g,l,v,H,P,z,x)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l,v,H,P,z,x)}catch(r){throw b=r,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(316)),Dm:(null===
e||"rive_text_v1"===e)&&(h=>void 0===h?p("rive_text_v1","set_marks"):(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(317)),rm:(null===e||"rive_text_v1"===e)&&(h=>void 0===h?p("rive_text_v1","clear"):b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(318)),wm:(null===e||"rive_text_v1"===e)&&(h=>void 0===h?p("rive_text_v1","layout"):(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=
l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(319)),sm:(null===e||"rive_text_v1"===e)&&(h=>void 0===h?p("rive_text_v1","draw"):(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(320)),tm:(null===e||"rive_text_v1"===e)&&(h=>void 0===h?p("rive_text_v1","draw_lines"):(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l,v)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(321)),pm:(null===e||"rive_text_v1"===e)&&(h=>void 0===h?p("rive_text_v1",
"bounds"):(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(322)),xm:(null===e||"rive_text_v1"===e)&&(h=>void 0===h?p("rive_text_v1","length"):b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(323)),ym:(null===e||"rive_text_v1"===e)&&(h=>void 0===h?p("rive_text_v1","lines"):(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==
a.j&&m();return l})(q(324)),Bm:(null===e||"rive_text_v1"===e)&&(h=>void 0===h?p("rive_text_v1","runs"):(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(325)),um:(null===e||"rive_text_v1"===e)&&(h=>void 0===h?p("rive_text_v1","glyphs"):(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(326)),vm:(null===e||"rive_text_v1"===e)&&(h=>void 0===h?p("rive_text_v1",
"hit_test"):(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(327)),qm:(null===e||"rive_text_v1"===e)&&(h=>void 0===h?p("rive_text_v1","caret"):(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(328)),Cm:(null===e||"rive_text_v1"===e)&&(h=>void 0===h?p("rive_text_v1","selection_rects"):(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;let H;try{H=h(a.g,b,d,
g,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return H})(q(329)),yl:(null===e||"rive_shader_v1"===e)&&(h=>(b,d,g,l,v,H,P)=>{0===a.g&&t();c.i&&c.l++;let z;try{z=h(a.g,b,d,g,l,v,H,P)}catch(x){throw b=x,a.h=!0,b;}a.h&&n();null!==a.j&&m();return z})(q(330)),zl:(null===e||"rive_shader_v1"===e)&&(h=>(b,d,g,l,v,H)=>{0===a.g&&t();c.i&&c.l++;let P;try{P=h(a.g,b,d,g,l,v,H)}catch(z){throw b=z,a.h=!0,b;}a.h&&n();null!==a.j&&m();return P})(q(331)),Al:(null===e||"rive_shader_v1"===e)&&(h=>b=>{0===
a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(332)),nm:(null===e||"rive_test_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(333)),Gm:(null===e||"rive_transition_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(334)),Im:(null===e||"rive_transition_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;
let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(335)),Hm:(null===e||"rive_transition_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(336)),Fm:(null===e||"rive_transition_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(337)),ll:(null===e||"rive_renderer_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,
b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(338)),kl:(null===e||"rive_renderer_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(339)),ml:(null===e||"rive_renderer_v1"===e)&&(h=>(b,d,g,l,v,H,P)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l,v,H,P)}catch(z){throw b=z,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(340)),hl:(null===e||"rive_renderer_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,
a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(341)),dl:(null===e||"rive_renderer_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(342)),jl:(null===e||"rive_renderer_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(343)),il:(null===e||"rive_renderer_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(344)),
el:(null===e||"rive_renderer_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l,v)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(345)),fl:(null===e||"rive_renderer_v1"===e)&&(h=>(b,d,g,l,v,H,P,z)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l,v,H,P,z)}catch(x){throw b=x,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(346)),gl:(null===e||"rive_renderer_v1"===e)&&(h=>(b,d,g,l,v,H,P)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l,v,H,P)}catch(z){throw b=z,a.h=!0,b;}a.h&&n();null!==a.j&&
m()})(q(347)),Ik:(null===e||"rive_net_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(348)),Jk:(null===e||"rive_net_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(349)),Fk:(null===e||"rive_net_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(350)),Gk:(null===e||
"rive_net_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(351)),Dk:(null===e||"rive_net_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(352)),Hk:(null===e||"rive_net_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(353)),Ek:(null===e||"rive_net_v1"===e)&&(h=>b=>{0===
a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(354)),jm:(null===e||"rive_socket_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(355)),lm:(null===e||"rive_socket_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(356)),gm:(null===e||"rive_socket_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;
try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(357)),em:(null===e||"rive_socket_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(358)),km:(null===e||"rive_socket_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(359)),im:(null===e||"rive_socket_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=
g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(360)),mm:(null===e||"rive_socket_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(361)),fm:(null===e||"rive_socket_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(362)),hm:(null===e||"rive_socket_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();
null!==a.j&&m()})(q(363)),di:(null===e||"rive_file_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(364)),fi:(null===e||"rive_file_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(365)),vi:(null===e||"rive_file_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&
m()})(q(366)),Wh:(null===e||"rive_file_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(367)),Xh:(null===e||"rive_file_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(368)),Yh:(null===e||"rive_file_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&
m();return v})(q(369)),ci:(null===e||"rive_file_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(370)),bi:(null===e||"rive_file_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(371)),Zh:(null===e||"rive_file_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(372)),hi:(null===
e||"rive_file_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(373)),$h:(null===e||"rive_file_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(374)),ai:(null===e||"rive_file_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(375)),Vh:(null===
e||"rive_file_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(376)),ei:(null===e||"rive_file_v1"===e)&&(h=>(b,d,g,l,v,H)=>{0===a.g&&t();c.i&&c.l++;let P;try{P=h(a.g,b,d,g,l,v,H)}catch(z){throw b=z,a.h=!0,b;}a.h&&n();null!==a.j&&m();return P})(q(377)),gi:(null===e||"rive_file_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;let H;try{H=h(a.g,b,d,g,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&
m();return H})(q(378)),ui:(null===e||"rive_file_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(379)),ii:(null===e||"rive_file_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(380)),ki:(null===e||"rive_file_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(381)),
ni:(null===e||"rive_file_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(382)),ti:(null===e||"rive_file_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(383)),li:(null===e||"rive_file_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(384)),mi:(null===e||"rive_file_v1"===
e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(385)),si:(null===e||"rive_file_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(386)),ri:(null===e||"rive_file_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(387)),oi:(null===e||"rive_file_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&
c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(388)),pi:(null===e||"rive_file_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(389)),gk:(null===e||"rive_lanes_v1"===e)&&(h=>(b,d,g,l,v,H)=>{0===a.g&&t();c.i&&c.l++;let P;try{P=h(a.g,b,d,g,l,v,H)}catch(z){throw b=z,a.h=!0,b;}a.h&&n();null!==a.j&&m();return P})(q(390)),hk:(null===e||"rive_lanes_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;
let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(391)),dk:(null===e||"rive_lanes_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(392)),ik:(null===e||"rive_lanes_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(393)),ek:(null===e||"rive_lanes_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=
d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(394)),fk:(null===e||"rive_lanes_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(395)),lk:(null===e||"rive_lanes_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(396)),jk:(null===e||"rive_lanes_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=
!0,b;}a.h&&n();null!==a.j&&m();return l})(q(397)),ck:(null===e||"rive_lanes_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(398)),kk:(null===e||"rive_lanes_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(399)),bk:(null===e||"rive_jobs_v1"===e)&&(h=>()=>{0===a.g&&t();c.i&&c.l++;try{var b=h(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&
m();return b})(q(400)),$j:(null===e||"rive_jobs_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(401)),ak:(null===e||"rive_jobs_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(402)),Wk:(null===e||"rive_parallel_v1"===e)&&(h=>()=>{0===a.g&&t();c.i&&c.l++;try{var b=h(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m();
return b})(q(403)),Vk:(null===e||"rive_parallel_v1"===e)&&(h=>void 0===h?p("rive_parallel_v1","run"):b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(404)),Jl:(null===e||"rive_shared_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(405)),Nl:(null===e||"rive_shared_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,
b;}a.h&&n();null!==a.j&&m();return d})(q(406)),Kl:(null===e||"rive_shared_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(407)),Ol:(null===e||"rive_shared_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(408)),Ml:(null===e||"rive_shared_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();
null!==a.j&&m();return v})(q(409)),Pl:(null===e||"rive_shared_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(410)),Ll:(null===e||"rive_shared_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(411)),Dl:(null===e||"rive_shared_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&
n();null!==a.j&&m();return g})(q(412)),El:(null===e||"rive_shared_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(413)),Bl:(null===e||"rive_shared_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(414)),Cl:(null===e||"rive_shared_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=
H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(415)),Sl:(null===e||"rive_shared_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(416)),Xl:(null===e||"rive_shared_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;let H;try{H=h(a.g,b,d,g,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return H})(q(417)),Ul:(null===e||"rive_shared_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=
v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(418)),Tl:(null===e||"rive_shared_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(419)),Wl:(null===e||"rive_shared_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(420)),Vl:(null===e||"rive_shared_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=
l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(421)),am:(null===e||"rive_shared_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(422)),bm:(null===e||"rive_shared_v1"===e)&&(h=>(b,d,g,l,v)=>{0===a.g&&t();c.i&&c.l++;let H;try{H=h(a.g,b,d,g,l,v)}catch(P){throw b=P,a.h=!0,b;}a.h&&n();null!==a.j&&m();return H})(q(423)),cm:(null===e||"rive_shared_v1"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;let l;try{l=h(a.g,b,d,g)}catch(v){throw b=
v,a.h=!0,b;}a.h&&n();null!==a.j&&m();return l})(q(424)),dm:(null===e||"rive_shared_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(425)),Il:(null===e||"rive_shared_v1"===e)&&(h=>()=>{0===a.g&&t();c.i&&c.l++;try{h(a.g)}catch(d){var b=d;a.h=!0;throw b;}a.h&&n();null!==a.j&&m()})(q(426)),Yl:(null===e||"rive_shared_v1"===e)&&(h=>()=>{0===a.g&&t();c.i&&c.l++;try{var b=h(a.g)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&
m();return b})(q(427)),Zl:(null===e||"rive_shared_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(428)),$l:(null===e||"rive_shared_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(429)),Fl:(null===e||"rive_shared_v1"===e)&&(h=>(b,d)=>{0===a.g&&t();c.i&&c.l++;let g;try{g=h(a.g,b,d)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==a.j&&m();return g})(q(430)),
Hl:(null===e||"rive_shared_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(431)),Gl:(null===e||"rive_shared_v1"===e)&&(h=>(b,d,g,l)=>{0===a.g&&t();c.i&&c.l++;let v;try{v=h(a.g,b,d,g,l)}catch(H){throw b=H,a.h=!0,b;}a.h&&n();null!==a.j&&m();return v})(q(432)),Rl:(null===e||"rive_shared_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;let d;try{d=h(a.g,b)}catch(g){throw b=g,a.h=!0,b;}a.h&&n();null!==a.j&&m();return d})(q(433)),
Ql:(null===e||"rive_shared_v1"===e)&&(h=>b=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b)}catch(d){throw b=d,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(434)),Uh:(null===e||"rive_editor_v1"===e)&&(h=>void 0===h?p("rive_editor_v1","input_bytes"):(b,d,g,l,v,H,P)=>{0===a.g&&t();c.i&&c.l++;let z;try{z=h(a.g,b,d,g,l,v,H,P)}catch(x){throw b=x,a.h=!0,b;}a.h&&n();null!==a.j&&m();return z})(q(435)),ug:(null===e||"env"===e)&&(h=>(b,d,g)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g)}catch(l){throw b=l,a.h=!0,b;}a.h&&n();null!==
a.j&&m()})(q(436)),Em:(null===e||"env"===e)&&(h=>(b,d,g,l,v,H,P,z)=>{0===a.g&&t();c.i&&c.l++;try{h(a.g,b,d,g,l,v,H,P,z)}catch(x){throw b=x,a.h=!0,b;}a.h&&n();null!==a.j&&m()})(q(437))}}function p(q,a){return()=>{throw Error("failed to call unlinked import function "+q+"."+a);}}function w(q,a,e){if(a+e>q.byteLength)throw Error("out of bounds memory access");}function C(q,a){a>>>=0;if(4>a)return 0;w(q,a,0);const e=(new DataView(q)).getUint32(a-4,!0);w(q,a,e);return e}function D(q,a,e){a>>>=0;e>>>=0;
w(q,a,e);if("undefined"!==typeof TextDecoder)return(new TextDecoder("utf-16le",{ignoreBOM:!0})).decode(new Uint8Array(q,a,e));q=0===a%2?new Uint16Array(q,a,e>>1):new Uint16Array(q.slice(a,a+e-e%2));a="";for(e=0;e<q.length;e+=4096)a+=String.fromCharCode.apply(null,q.subarray(e,e+4096));return a}function I(q,a,e){let c=J.get(e);void 0===c&&(c=new Map,J.set(e,c));e=c.get(a);if(void 0===e){for(let m=0;32>m&&void 0===e;m++){const n=a+16+4*m>>>2;0===Atomics.compareExchange(q,n,0,1)&&(e={za:n,Ub:2+m})}e??=
{za:-1,Ub:34+Atomics.add(q,a+144>>>2,1)};c.set(a,e)}return e}function E(q,a,e,c,m=null,n=()=>{},t=0){a>>>=0;const h=e%4294967296,b=Math.floor(e/4294967296);let d=null,g=null,l=null,v=null,H=null,P=null;const z=()=>{const N=q();N!==d&&(d=N,g=new Uint8Array(d),l=new Int32Array(d),v=new Uint32Array(d))};z();const x=I(l,a,t);null!==m&&Atomics.store(m,2,x.Ub);const r=(N,ia)=>{const fa=c().buffer;fa!==H&&(H=fa,P=new Uint8Array(fa));return N+ia<=P.length?P:null},y=(N,ia,fa,ma,xa)=>{for(let sa=0;sa<xa;sa++)N[ia+
sa]=fa[ma+sa]},u=N=>{for(null!==m&&Atomics.store(m,3,N);0!==Atomics.compareExchange(l,N>>>2,0,x.Ub);)if(null!==m&&0!==Atomics.load(m,5))throw Atomics.store(m,3,0),ca(),Error("processor output ended");},B=N=>{Atomics.store(l,N>>>2,0);null!==m&&Atomics.store(m,3,0)};let K=0;const S=(N,ia)=>{z();N>>>=0;if(0===(N&2147483648))return 0;var fa=(N&2147483647)>>>12,ma=Atomics.load(v,a+148+4*(fa>>>10)>>>2);if(0===ma)return 0;fa=ma+24*(fa&1023);ma=fa>>>2;if(0<=x.za){if(Atomics.store(v,x.za,fa),ma=Atomics.load(v,
ma),0===(ma&4096)||0!==((ma^N)&4095))return Atomics.store(v,x.za,1),0}else for(;;){const xa=Atomics.load(v,ma);if(0===(xa&4096)||0!==((xa^N)&4095))return 0;if(Atomics.compareExchange(v,ma,xa,xa+8192)===xa)break}K=fa;N=Atomics.load(v,fa+4>>>2);return v[N>>>2]!==ia||v[fa+16>>>2]!==h||v[fa+20>>>2]!==b?(ca(),0):N},ca=()=>{0!==K&&(0<=x.za?Atomics.store(v,x.za,1):Atomics.sub(v,K+0>>>2,8192),K=0)},ra=N=>{N=S(N,3);if(0!==N){4294967295===Atomics.add(v,N+24>>>2,1)&&Atomics.add(v,N+28>>>2,1);u(N+4);try{const ia=
v[N+16>>>2],fa=v[N+32>>>2]>>>2;for(let ma=0;ma<ia;ma++){const xa=v[fa+ma]+0>>>2;Atomics.add(l,xa,1);Atomics.notify(l,xa)}}finally{B(N+4),ca()}}},Ba=(N,ia,fa,ma,xa)=>{const sa=Math.min(xa,v[N+8>>>2]-ia);y(g,N+32+ia,fa,ma,sa);y(g,N+32,fa,ma+sa,xa-sa)},jb=(N,ia,fa,ma,xa)=>{var sa=v[N+8>>>2];ia%=sa;sa=Math.min(xa,sa-ia);y(fa,ma,g,N+32+ia,sa);y(fa,ma+sa,g,N+32,xa-sa)},Eb=new Uint8Array(4),Fb=new Uint32Array(Eb.buffer),pb=()=>{n("a processor cannot pass shared objects through rings or snapshots, as the audio thread may not hold or give them back; pass them in Audio.start's argument");
return 0},hc=(N,ia,fa,ma)=>{N=S(N,1);if(0===N)return 0;let xa=0,sa=0;u(N+4);try{const Va=v[N+20>>>2];if(0===Va)return 0;const Pa=v[N+16>>>2];jb(N,Pa,Eb,0,4);sa=Fb[0];if(0!==(sa&2147483648))return pb();if(null===ia){if(sa<=ma)return 0}else{if(0===fa||sa>ma)return sa+1;jb(N,Pa+4,ia,fa,sa)}v[N+16>>>2]=(Pa+4+sa)%v[N+8>>>2];v[N+20>>>2]=Va-4-sa;xa=v[N+28>>>2]}finally{B(N+4),ca()}ra(xa);return sa+1},xb=(N,ia,fa)=>{N=S(N,0);if(0===N)return-1;try{ia>>>=0;var ma=0!==(ia&3)||ia+4>v[N+8>>>2]?-1:N+32+ia>>>2;return 0>
ma?-1:fa(ma)>>>0}finally{ca()}};return{region_create:()=>0,region_size:N=>{N=S(N,0);if(0===N)return 0;N=v[N+8>>>2];ca();return N},region_lock:()=>0,region_unlock:()=>{},region_read:()=>0,region_write:()=>0,region_poisoned:N=>{N=S(N,0);if(0===N)return 0;N=0!==v[N+16>>>2]?1:0;ca();return N},atomic_load:(N,ia)=>xb(N,ia,fa=>Atomics.load(l,fa)),atomic_store:(N,ia,fa)=>xb(N,ia,ma=>{Atomics.store(l,ma,fa|0);return 0}),atomic_add:(N,ia,fa)=>xb(N,ia,ma=>Atomics.add(l,ma,fa|0)),atomic_cas:(N,ia,fa,ma)=>xb(N,
ia,xa=>Atomics.compareExchange(l,xa,fa|0,ma|0)),ring_create:()=>0,ring_write:(N,ia,fa,ma,xa)=>{ia>>>=0;fa>>>=0;ma=r(ia,fa);N=null!==ma?S(N,1):0;if(0===N)return 0;if(0!==xa)return ca(),pb();xa=0;u(N+4);try{const sa=v[N+8>>>2];if(4+fa>sa)return 2;const Va=v[N+20>>>2];if(Va+4+fa>sa)return 0;const Pa=v[N+16>>>2];Fb[0]=fa;Ba(N,(Pa+Va)%sa,Eb,0,4);Ba(N,(Pa+Va+4)%sa,ma,ia,fa);v[N+20>>>2]=Va+4+fa;xa=v[N+24>>>2]}finally{B(N+4),ca()}ra(xa);return 1},ring_read:(N,ia,fa)=>{ia>>>=0;fa>>>=0;const ma=r(ia,fa);return null!==
ma?hc(N,ma,ia,fa):0},ring_drop:(N,ia)=>hc(N,null,0,ia>>>0),ring_used:N=>{N=S(N,1);if(0===N)return 0;u(N+4);const ia=v[N+20>>>2];B(N+4);ca();return ia},ring_signal:(N,ia)=>{N=S(N,1);if(0===N)return 0;ia=v[N+(0!==ia?28:24)>>>2];ca();return ia},snapshot_create:()=>0,snapshot_publish:(N,ia,fa,ma,xa)=>{ia>>>=0;fa>>>=0;ma=r(ia,fa);N=null!==ma?S(N,2):0;if(0===N)return 0;try{const Va=v[N+8>>>2];if(0!==xa)return pb();if(fa>Va)return 0;u(N+4);try{xa=N+16>>>2;var sa=Atomics.load(v,xa);const Pa=N+40>>>2;if(0!==
((0!==sa?Atomics.load(v,Pa+sa-1):0)&2147483648))return pb();sa%=2;const kb=(N+32>>>2)+sa,qb=Atomics.load(v,kb)|1;Atomics.store(v,kb,qb);Atomics.load(v,kb);y(g,N+48+sa*Va,ma,ia,fa);Atomics.store(v,Pa+sa,fa);Atomics.store(v,kb,qb+1);Atomics.store(v,xa,sa+1);4294967295===Atomics.add(v,N+24>>>2,1)&&Atomics.add(v,N+28>>>2,1)}finally{B(N+4)}return 1}finally{ca()}},snapshot_read:(N,ia,fa)=>{ia>>>=0;fa>>>=0;const ma=r(ia,fa);N=null!==ma?S(N,2):0;if(0===N)return 0;try{for(;;){const sa=Atomics.load(v,N+16>>>
2);if(0===sa)return 0;var xa=sa-1;const Va=(N+32>>>2)+xa,Pa=Atomics.load(v,Va);if(0!==(Pa&1))continue;const kb=Atomics.load(v,(N+40>>>2)+xa),qb=v[N+8>>>2];xa=N+48+xa*qb;const ic=0!==(kb&2147483648),Nb=Math.min(kb,qb);!ic&&0!==ia&&Nb<=fa&&y(ma,ia,g,xa,Nb);if(Atomics.compareExchange(v,Va,Pa,Pa)===Pa)return ic?pb():Nb+1}}finally{ca()}},snapshot_seq:N=>{N=S(N,2);if(0===N)return 0;N=4294967296*Atomics.load(v,N+28>>>2)+Atomics.load(v,N+24>>>2);ca();return N},signal_create:()=>0,signal_notify:N=>ra(N),signal_seq:N=>
{N=S(N,3);if(0===N)return 0;N=4294967296*Atomics.load(v,N+28>>>2)+Atomics.load(v,N+24>>>2);ca();return N},blob_create:()=>0,blob_size:N=>{N=S(N,4);if(0===N)return 0;N=v[N+8>>>2];ca();return N},blob_read:(N,ia,fa,ma)=>{ia>>>=0;fa>>>=0;ma>>>=0;const xa=r(fa,ma);N=null!==xa?S(N,4):0;if(0===N)return 0;const sa=v[N+8>>>2];ma=ia<sa?Math.min(ma,sa-ia):0;y(xa,fa,g,N+16+ia,ma);ca();return ma},retain:()=>0,release:()=>{}}}function L(q,a,e){const c=Atomics.load(e,2);2>c||(q=new Int32Array(q()),e=Atomics.load(e,
3),0!==e&&Atomics.compareExchange(q,e>>>2,c,0),34>c&&Atomics.store(q,((a>>>0)+16>>>2)+c-2,0))}function R(q){return String(q?.message??q)}function X(q,a,e=new Map){const c=t=>{const h=q().buffer;return D(h,t,C(h,t))},m={};for(var n of Ic)m[n]=t=>a(c(t));n=t=>h=>{h=c(h);const b=e.get(h);void 0===b?a(`Timer '${h}' does not exist`):(t&&e.delete(h),a(`${h}: ${(M()-b).toFixed(3)}ms`))};m["console.caller"]=()=>{};m["console.time"]=t=>e.set(c(t),M());m["console.timeLog"]=n(!1);m["console.timeEnd"]=n(!0);
return m}function Z(q){let a=null,e=null;const c=n=>e??R(n),m={env:X(()=>a,q.log,q.mb),rive_shared_v1:q.Rb(()=>a),rive_rt_v1:{now:q.now??M},rive_lane_v1:{error:(n,t)=>{e=D(a.buffer,n,t);q.de?.(e)},fuel_check:q.Db??U}};void 0!==q.Kb&&(m[q.Kb]=q.yc(()=>a));try{const n=(new WebAssembly.Instance(q.module,m)).exports;a=n.memory;return{exports:n,memory:a,Cb:c}}catch(n){return{error:e??R(n)}}}function W(q,a,e=!1){try{const c=q.exports;c[e?"__riveLaneReset":"__riveLiftedStart"]?.();const m=a.input,n=c.__rive_lane_alloc(m.length)>>>
0;(new Uint8Array(q.memory.buffer,n,m.length)).set(m);const t=c[a.prefix+a.Bb](n,m.length,...(a.md??[]));a.ua&&c.__rive_lane_free(n);return{result:t}}catch(c){return{error:q.Cb(c)}}}function pa(q){const a=Z(q);q=void 0===a.error?W(a,q):a;return void 0===q.error?{...a,result:q.result}:q}function ea(q,a,e,c,m,n){let t=null;const h=P=>{t??=P};var b=M()+1E3,d="processor init overran its budget";const g=pa({module:q,Rb:P=>m(P,h),log:n,Db:()=>{if(M()>b)throw d;},prefix:Ob.processor,Bb:a,input:e,md:[c.sampleRate,
c.be,c.channels],ua:!0});if(void 0!==g.error||null!==t)return{error:g.error??t};b=Infinity;d="processor overran its block budget";const l=g.exports,v=g.memory;let H=null;return{Ia:{Pb(P,z,x,r=0){0<r&&(b=M()+r);try{const y=l.__rive_processor_process(P,z)>>>0;if(null!==t)return t;const u=P*c.channels;if(null===H||H.buffer!==v.buffer||H.byteOffset!==y||H.length!==u)H=new Float32Array(v.buffer,y,u);x(H);l.__riveFrameMinor?.();return null}catch(y){return g.Cb(y)}finally{b=Infinity}}}}}function ya(q,a){a=
performance.now()+a;for(let e=1;;e++){if(q())return!0;if(0===(e&63)&&performance.now()>=a)return!1}}function Ja(){const q=new MessageChannel;return new Promise(a=>{q.port1.onmessage=()=>{q.port1.close();a()};q.port2.postMessage(0)})}function Qa(q,a,e,c){const m={},n={rive_rt_v1:{now:()=>{if(null!==e.view&&0!==Atomics.load(e.view,e.stop))throw Error("stopped by another part");return performance.now()+c},budget_exceeded:t=>{e.Ta=t;throw Error("execution exceeded timeout");},error:(t,h)=>{e.ma=[t,h]},
debug_enter:()=>{},debug_line:()=>0,debug_leave:()=>{}},rive_parallel_v1:{waiting:()=>{}}};for(const t of WebAssembly.Module.imports(q)){let h,b;q=(h=m)[b=t.module]??(h[b]={});"memory"===t.kind?q[t.name]=a:"function"===t.kind&&(q[t.name]=n[t.module]?.[t.name]??(()=>{throw Error(`parallel code called the host through ${t.module}.${t.name}`);}))}return m}function Ea(){function q(t,h,b){-1===Atomics.compareExchange(m,48,-1,t)&&(t=h.state,null!==t.ma?(m[49]=2,m[50]=t.ma[0],m[51]=t.ma[1]):0<=t.Ta?(m[49]=
3,m[52]=t.Ta):(m[49]=1,b=(new TextEncoder).encode(String(b?.message??b)).subarray(0,512),(new Uint8Array(m.buffer,4544,b.length)).set(b),m[53]=b.length),Atomics.store(h.view,h.state.stop,1))}function a(t){var h=128+16*n;if(Atomics.compareExchange(m,h+1,t,0)!==t)return!1;t=m[h+2];h=m[32];const b=c.get(m[33]);if(void 0===b)return!0;var d=b.memory.buffer;b.buffer!==d&&(b.buffer=d,b.view=new Int32Array(d));d=b.view;var g=m[34]>>>0;const l=b.state;l.ma=null;l.Ta=-1;l.view=d;l.stop=g+640>>>2;var v=b.exports;
0!==b.Ic&&(v.__riveCallSpill.value=b.Ic+65520);try{v.__riveLoadGlobals(m[35])}catch(x){return q(t,b,x),!0}const H=d[g+12>>>2],P=d[g>>>2],z=d[g+4>>>2];g=d[g+8>>>2]>>>2;v=v.__riveParallelCall;for(let x=t;x<H&&0===Atomics.load(d,l.stop);x+=h)try{v(P,d[g+x],z)}catch(r){q(t,b,r);break}return!0}async function e(){if(String(n)!==globalThis.process?.env?.RIVE_PARALLEL_DEAF_THREAD){var t=Atomics.load(m,0),h=()=>Atomics.load(m,0)!==t,b=globalThis.navigator?.userAgent??"";b="function"===typeof Atomics.waitAsync&&
!(b.includes("AppleWebKit/")&&!b.includes("Chrome/"))&&void 0===globalThis.process?.env?.RIVE_PARALLEL_TIMED_WAITS;Atomics.store(m,54,b?1:2);for(var d=performance.now();;)if(ya(h,.05))t=Atomics.load(m,0),Atomics.store(m,16*n+131,t),a(t)&&Atomics.store(m,128+16*n,t);else{Atomics.add(m,16,1);if(b){const g=Atomics.waitAsync(m,0,t);g.async&&await g.value}else 2<=performance.now()-d?(await Ja(),d=performance.now()):Atomics.wait(m,0,t,2);Atomics.sub(m,16,1)}}}const c=new Map;let m=null,n=-1;return{message(t){var h=
t?.riveParallelTeam;if(void 0!==h)return m=new Int32Array(h.words),n=h.index,e(),!0;h=t?.riveParallelVm;if(void 0!==h){t=new Int32Array(h.ready);const d={ma:null,Ta:-1,view:null,stop:0};try{var b=new WebAssembly.Module(h.bytes);const g=h.memory,l=(new WebAssembly.Instance(b,Qa(b,g,d,performance.timeOrigin-h.origin))).exports,v=void 0===l.__riveSpillFloor?0:h.spill;0!==v&&(l.__riveSpillFloor.value=v);c.set(h.key,{exports:l,memory:g,state:d,Ic:v,buffer:null,view:null});Atomics.store(t,n,1)}catch(g){Atomics.store(t,
n,2)}Atomics.notify(t,n);return!0}b=t?.riveParallelDrop;return void 0!==b?(c.delete(b),!0):!1}}}function Oa(q){function a(b){for(n??={aa:new Int32Array(new SharedArrayBuffer(5056)),Aa:[],Ib:[]};n.Aa.length+1<Math.min(b,64);){const d=n.Aa.length,g=q.start();if(null===g)break;g.postMessage({riveParallelTeam:{words:n.aa.buffer,index:d}});n.Aa.push(g)}return n}function e(b){const d=n.Ib[b];if(void 0===d)return!0;if(Atomics.load(n.aa,16*b+131)===d)return!1;n.Ib[b]=void 0;return!0}function c(b,d,g){const l=
n.aa,v=128+16*d;Atomics.load(l,v+1)===b.$a&&(0===Atomics.load(b.view,b.stop)&&1E3<=g-b.pd&&b.Fa(Error("a thread of the page's team did not start its part of a parallel call within 1000 ms")),0!==Atomics.load(b.view,b.stop)?Atomics.compareExchange(l,v+1,b.$a,0)===b.$a&&(n.Ib[d]=Atomics.load(l,v+3),b.Lc.add(d)):1<=g-b.Uc&&(b.Uc=g,Atomics.notify(l,0)))}function m(b,d){const g=n.aa;for(const l of b.uc){const v=128+16*l;for(let H=1;Atomics.load(g,v)!==b.$a;H++)if(0===(H&1023)){if(b.Lc.has(l))break;if(0===
Atomics.load(b.view,b.stop)&&void 0!==d)try{d()}catch(P){b.Fa(P)}c(b,l,performance.now())}}}let n=null,t=1,h=null;return{Km:function(b,d,g){const l=b.instance.exports;if(1>=g||!q.vd()||void 0===l.__riveParallelCall||void 0===l.__riveSaveGlobals||void 0===l.__riveRawAlloc)return null;({Aa:g}=a(g));if(0===g.length)return null;const v=z=>{try{return l.__riveRawAlloc(z)>>>0}catch{return 0}},H=v(Math.max(l.__riveGlobalBytes.value,4));if(0===H)return null;const P={key:t++,qc:H,ready:new Int32Array(new SharedArrayBuffer(4*
g.length)),Qb:!1};g.forEach((z,x)=>{const r=v(65520);0===r?Atomics.store(P.ready,x,2):z.postMessage({riveParallelVm:{key:P.key,bytes:d,memory:b.memory,spill:r,ready:P.ready.buffer,origin:performance.timeOrigin}})});return P},ready:async function(b){const d=performance.now()+1E4;for(;b.ready.some(g=>0===g)&&performance.now()<d;)await new Promise(g=>setTimeout(g,1))},release:function(b){for(const d of n?.Aa??[])d.postMessage({riveParallelDrop:b.key})},Jm:function(b,d,g,l){if(d?.Qb)throw Error("parallel calls cannot nest");
if(0!==(g&3))throw Error("parallel call control block is not aligned");var v=b.memory.buffer;b.Sc?.buffer!==v&&(b.Sc=new Int32Array(v));const H=b.Sc;v=H[g+12>>>2];const P=[];for(var z=0;z<(d?.ready.length??0)&&P.length+1<v;z++)1===Atomics.load(d.ready,z)&&e(z)&&P.push(z);z=P.length+1;0!==H[g+16>>>2]&&(v=z,H[g+12>>>2]=v);H[g+16>>>2]=z>=v?1:0;for(var x of[128,256,384,512,516,640,20])Atomics.store(H,g+x>>>2,0);const r=b.instance.exports;b=r.__riveParallelCall;x=H[g+0>>>2];const y=H[g+4>>>2],u=H[g+8>>>
2]>>>2;if(1===z){for(d=0;d<v;d++)b(x,H[u+d],y);return 1}const B=n.aa;d.Qb=!0;try{r.__riveSaveGlobals(d.qc);B[32]=z;B[33]=d.key;B[34]=g;B[35]=d.qc;Atomics.store(B,48,-1);const S=Atomics.load(B,0)+1|0||1;P.forEach((ra,Ba)=>{ra=128+16*ra;B[ra+2]=Ba+1;Atomics.store(B,ra+1,S)});Atomics.store(B,0,S);0!==Atomics.load(B,16)&&Atomics.notify(B,0);let ca=null;var K=performance.now();h={uc:P,$a:S,view:H,stop:g+640>>>2,pd:K,Uc:K,Lc:new Set,Fa(ra){ca??=ra;-1===Atomics.compareExchange(B,48,-1,0)&&Atomics.store(H,
g+640>>>2,1)}};for(K=0;K<v&&0===Atomics.load(H,g+640>>>2);K+=z)try{b(x,H[u+K],y)}catch(ra){h.Fa(ra);break}m(h,r.__riveFuelCheck);if(0<Atomics.load(B,48)){const ra=B[49];if(2===ra)l.ma(B[50],B[51]);else if(3===ra&&(l.rd(B[52]),null!==ca))throw ca;const Ba=new Uint8Array(B[53]);Ba.set(new Uint8Array(B.buffer,4544,Ba.length));throw Error(1===ra?(new TextDecoder).decode(Ba):"parallel part trapped");}if(null!==ca)throw ca;return z}finally{d.Qb=!1,h=null}},waiting:function(){const b=h;if(null!==b){var d=
performance.now();for(const g of b.uc)c(b,g,d)}},message:Ea().message,he(b){b=Math.trunc(b??NaN);return Number.isFinite(b)?Math.min(Math.max(b,1),64):Math.min(globalThis.navigator?.hardwareConcurrency??1,8)},state(){const b=null===n?0:Atomics.load(n.aa,54);return{team:n?.Aa.length??0,waits:1===b?"async":2===b?"timed":"none"}}}}function ab(q){q=[0,...q,11];return new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,q.length+2,1,q.length,...q])}function Ha(q){let a=0,e=8;const c=()=>{const [d,
g]=La(q,e);e=g;return d},m=()=>{const d=q[e++];123===d&&(a=Math.max(a,1));return 99!==d&&100!==d},n=()=>{var d=q[e++];if(253===d)d=c(),a=Math.max(a,256<=d&&275>=d?2:1),11>=d||92===d||93===d?(c()&64&&c(),c()):12===d||13===d?e+=16:21<=d&&34>=d?e+=1:84<=d&&91>=d&&(c()&64&&c(),c(),e+=1);else if(252===d){d=c();if(d>=na.length)return!1;for(let g=0;g<na[d];g++)c()}else if(254===d)3===c()?e+=1:(c()&64&&c(),c());else if(40<=d&&62>=d)c()&64&&c(),c();else if(2<=d&&4>=d)123===q[e]&&(a=Math.max(a,1)),c();else if(14===
d)for(d=c();0<=d&&e<q.length;d--)c();else if(28===d)for(d=c();0<d&&e<q.length;d--){if(!m())return!1}else if(17===d||19===d)c(),c();else if(67===d||68===d)e+=67===d?4:8;else if(32<=d&&38>=d||da.includes(d))c();else if(!(1>=d||5===d||11===d||15===d||26===d||27===d||209===d||69<=d&&196>=d))return!1;return!0};for(;e<q.length;){var t=q[e];const [d,g]=La(q,e+1);e=g;if(1===t)for(t=c();0<t&&e<q.length;t--){if(96!==q[e++])return-1;for(var h=0;2>h;h++)for(var b=c();0<b&&e<q.length;b--)if(!m())return-1}else if(10===
t)for(t=c();0<t&&e<q.length;t--){h=Math.min(c()+e,q.length);for(b=c();0<b&&e<h;b--)if(c(),!m())return-1;for(;e<h;)if(!n())return-1}e=g+d}return a}function La(q,a){let e=0,c=0,m;do m=q[a++],e|=(m&127)<<c,c+=7;while(m&128);return[e>>>0,a]}function Ra(q){const a=[];do{const e=q&127;q>>>=7;a.push(q?e|128:e)}while(q);return a}function gb(q){const a=[];for(let e=8;e<q.length;){const [c,m]=La(q,e+1);a.push({id:q[e],at:e,body:m,end:m+c});e=m+c}return a}function yb(q){const a=[];for(const e of gb(q)){if(0!==
e.id)continue;const [c,m]=La(q,e.body);Y.some(n=>n.length===c&&n.every((t,h)=>q[m+h]===t))&&a.push(q.subarray(m+c,e.end))}return a}function zb(q){var a=gb(q);const e=a.find(t=>8===t.id);var c=a.filter(t=>t!==e);if(void 0===e||!c.some(t=>7===t.id))return q;const m=La(q,e.body)[0];a=[q.subarray(0,8)];for(var n of c){c=q.subarray(n.body,n.end);if(7===n.id){const [t,h]=La(q,n.body);c=Array.from("__riveLiftedStart",b=>b.charCodeAt(0));c=Uint8Array.from([...Ra(t+1),...q.subarray(h,n.end),...Ra(c.length),
...c,0,...Ra(m)])}a.push(Uint8Array.from([n.id,...Ra(c.length)]),c)}q=new Uint8Array(a.reduce((t,h)=>t+h.length,0));n=0;for(const t of a)q.set(t,n),n+=t.length;return q}function Gb(q){var a=gb(q),e=a.find(P=>5===P.id);const c=a.find(P=>2===P.id);if(void 0===e||void 0===c)return{X:q,memory:null};let [m,n]=La(q,e.body);var t=q[n++];if(1!==m||0===(t&2))return{X:q,memory:null};const [h,b]=La(q,n);var d=t&1?La(q,b)[0]:65536,g="function"===typeof SharedArrayBuffer&&!1!==globalThis.crossOriginIsolated,l=
d;t=null;if(g)for(l=Math.min(d,32768);;)try{t=new WebAssembly.Memory({initial:h,maximum:l,shared:g});break}catch(P){if(!(P instanceof RangeError)||l<=h)throw P;l=Math.max(h,l>>>1)}else t=new WebAssembly.Memory({initial:h,maximum:l});d=P=>[...Ra(P.length),...Array.from(P,z=>z.charCodeAt(0))];l=[...d(ua[0]),...d(ua[1]),2,g?3:1,...Ra(h),...Ra(l)];const [v,H]=La(q,c.body);g=[q.subarray(0,8)];for(const P of a)P!==e&&(a=q.subarray(P.body,P.end),P===c&&(a=Uint8Array.from([...Ra(v+1),...q.subarray(H,P.end),
...l])),g.push(Uint8Array.from([P.id,...Ra(a.length)]),a));q=new Uint8Array(g.reduce((P,z)=>P+z.length,0));e=0;for(const P of g)q.set(P,e),e+=P.length;return{X:q,memory:t}}function jc(q){var a=gb(q);const e=a.find(b=>11===b.id);if(void 0===e)return q;let [c,m]=La(q,e.body);const n=[Uint8Array.from(Ra(c))];for(var t=0;t<c;t++){var h=void 0;[h,m]=La(q,m);2===h&&(m=La(q,m)[1]);if(1!==h)for(h=q[m++];11!==h;h=q[m++])m=La(q,m)[1];const [b,d]=La(q,m);n.push(Uint8Array.from([1,...Ra(b)]),q.subarray(d,d+b));
m=d+b}t=[q.subarray(0,8)];for(const b of a)a=b===e?rb(n):q.subarray(b.body,b.end),t.push(Uint8Array.from([b.id,...Ra(a.length)]),a);return rb(t)}function rb(q){const a=new Uint8Array(q.reduce((c,m)=>c+m.length,0));let e=0;for(const c of q)a.set(c,e),e+=c.length;return a}function kc(q,a,e,c){switch(c){case 0:return q();case 1:return q(a[e]);case 2:return q(a[e],a[e+1]);case 3:return q(a[e],a[e+1],a[e+2]);case 4:return q(a[e],a[e+1],a[e+2],a[e+3]);case 5:return q(a[e],a[e+1],a[e+2],a[e+3],a[e+4]);case 6:return q(a[e],
a[e+1],a[e+2],a[e+3],a[e+4],a[e+5]);case 7:return q(a[e],a[e+1],a[e+2],a[e+3],a[e+4],a[e+5],a[e+6]);case 8:return q(a[e],a[e+1],a[e+2],a[e+3],a[e+4],a[e+5],a[e+6],a[e+7]);default:return q(...a.subarray(e,e+c))}}const Ic="console.caller console.log console.debug console.info console.warn console.error".split(" "),Jc=[["rive_rt_v1","now",["job","worker"],null],["rive_lanes_v1","wait_within",[],"blocks on a signal, which only the main lane may; a worker awaits Signal.next or Port.receive instead"],["rive_shared_v1",
"region_lock",["job","worker"],"locks a shared region, which the audio thread may not wait on; share through atomics, rings and snapshots instead"],["rive_shared_v1","read_done",[],null],["rive_shared_v1",null,["job","worker","processor"],null],["rive_lane_v1",null,["job","worker","processor"],null],["rive_job_v1",null,["job"],null],["rive_worker_v1",null,["worker"],null],["env","console.caller",["job","worker","processor"],null],["env","console.log",["job","worker","processor"],null],["env","console.debug",
["job","worker","processor"],null],["env","console.info",["job","worker","processor"],null],["env","console.warn",["job","worker","processor"],null],["env","console.error",["job","worker","processor"],null],["env","console.time",["job","worker"],null],["env","console.timeLog",["job","worker"],null],["env","console.timeEnd",["job","worker"],null]],Ab=[["rive.jobs","job"],["rive.workers","worker"],["rive.audio","processor"]],Ob={job:"__rive_job_",worker:"__rive_worker_",processor:"__rive_processor_"},
lc={starting:0,running:1,done:2,failed:3,stopped:4},J=new Map,M=void 0!==globalThis.performance?()=>globalThis.performance.now():Date.now,U=()=>{},V=[253,12,...Array(16).fill(0)],aa=ab([...V]),ha=ab([...V,...V,253,128,2]),na=[0,0,0,0,0,0,0,0,2,1,2,1,2,1,2,1,1,1],da=[12,13,16,18,63,64,65,66,208,210],Y=Ab.map(([q])=>Array.from(q,a=>a.charCodeAt(0))),ua=["rive_parallel_v1","memory"];(function(q){function a(A,G=null){return{ud:k(ta.Ud,A,G),ha:ta.ha,La:ta.La,kb:ta.kb,Ka:ta.Ka,Jb:ta.Jb,ua:ta.ua,Ya:Na}}
function e(A){Pb??={Hc:Kc(aa),Ec:Kc(ha)};A=[A,...yb(A)];if(Pb.Hc&&Pb.Ec||A.every(G=>Kc(G)))return null;A=Math.max(...A.map(Ha));return!Pb.Hc&&0<A?"this browser lacks WebAssembly SIMD, so this file's scripts are off; bake with wasmSimd: off to support it":Pb.Ec||2!==A?null:"this browser lacks WebAssembly relaxed SIMD, so this file's scripts are off; bake with wasmSimd: on to support it"}function c(A){const {X:G,memory:O}=Gb(A.X);A.ib=O;return G}function m(A,G){null!==G&&null!==A.instance&&(A.wa=sb.Km(A,
G,A.Ac()))}function n(A,G){const O=f(a(A.P),()=>{if(null===A.memory)throw Error("script passed memory to the host while its module was still starting");return A.memory});if(null!==A.ib){let T;const ba=O[T=ua[0]]??(O[T]={});ba[ua[1]]=A.ib;const ja=ba.size,ka=Lc(A);ba.size=()=>ka&&1<ja()?sb.he(Fa.parallelParts):1;const la=O.rive_rt_v1,oa=la.budget_exceeded;la.budget_exceeded=Aa=>{A.ic=!0;return oa(Aa)};const za={ma:(Aa,Sa)=>la.error(Aa,Sa),rd:Aa=>A.ic?void 0:oa(Aa)};ba.run=Aa=>{A.ic=!1;return sb.Jm(A,
A.wa,Aa>>>0,za)};ba.waiting=sb.waiting;A.Ac=ba.size}for(const T of WebAssembly.Module.imports(G))if("function"===T.kind){let ba,ja,ka,la;(ka=(ba=O)[ja=T.module]??(ba[ja]={}))[la=T.name]??(ka[la]=p(T.module,T.name))}return O}function t(A,G){const O=ta.La();for(const {name:T}of WebAssembly.Module.exports(G)){if(!T.startsWith("__rive"))continue;G=3*T.length+1;const ba=ta.kb(G);ta.Xc(T,ba,G);ta.exports._rive_web_vm_module_export(A.P.g,ba)}ta.Ka(O);A=ta.exports._rive_web_vm_start_refusal(A.P.g);if(0!==
A)throw Error(ta.Oa(A));}function h(A,G){A.memory=G.exports.memory;A.X=null;A.td=Object.keys(G.exports).filter(oa=>oa.startsWith("__riveCall")).map(oa=>G.exports[oa]).filter(oa=>{if(!(oa instanceof WebAssembly.Global))return!1;try{return oa.value=oa.value,!0}catch{return!1}});A.sd=[];const O=ta.exports._rive_web_vm_start_fuel(A.P.g),T=G.exports.__riveFuelArm,ba=G.exports.__riveFuelEnd,ja=0<O&&void 0!==T&&void 0!==ba,ka=ta.exports._rive_web_vm_booting;ka(A.P.g);const la=ta.La();A.instance=G;try{ja&&
T(O),G.exports.__riveLiftedStart?.(),ja&&ba()}catch(oa){throw A.instance=null,ta.Ka(la),A.P.j=null,oa;}finally{ka(0)}}async function b(A){try{const T=zb(c(A)),ba=await WebAssembly.compile(T),ja=Lc(A)&&null!==Qb?jc(T):null;if(0!==A.P.g){t(A,ba);var G=H(ba);Ad(ba);var O=await WebAssembly.instantiate(ba,n(A,ba));await G;0!==A.P.g&&(h(A,O),m(A,ja),null!==A.wa&&await sb.ready(A.wa))}}catch(T){A.error=R(T)}}function d(A,G){if(A.length!==G.length)return!1;for(let O=0;O<A.length;O++)if(A[O]!==G[O])return!1;
return!0}function g(A,G,O){A={X:A,module:G,error:O,Ga:new Set,Fb:null};Hb.push(A);8<Hb.length&&Hb.shift();return A}function l(A,G){if(!Bd(A)){g(A,G,null);for(const O of Cd())O.postMessage({riveLane:{bytes:A,module:G}})}}function v(A,G){for(const ba of WebAssembly.Module.imports(A)){a:{A=G;var O=ba.module,T=ba.name;for(const [ja,ka,la,oa]of Jc)if(O===ja&&(null===ka||T===ka)){A=la.includes(A)?null:oa??"";break a}A=""}if(null!==A)throw Error("lane module imports "+ba.module+"."+ba.name+", which it cannot reach");
}}function H(A,G=!1){const O=[];for(const [T,ba]of Ab)for(const ja of WebAssembly.Module.customSections(A,T)){const ka=zb(new Uint8Array(ja));if(Bd(ka))continue;const la=oa=>{v(oa,ba);l(ka,oa)};if(G)try{la(new WebAssembly.Module(ka))}catch(oa){}else O.push(WebAssembly.compile(ka).then(la).catch(()=>{}))}return Promise.all(O)}function P(A,G,O){let T=Hb.find(ba=>ba.Ga.has(A));if(void 0===T){const ba=G();T=Hb.find(ja=>d(ja.X,ba));if(void 0===T){T=g(ba,null,null);try{const ja=new WebAssembly.Module(ba);
v(ja,O);T.module=ja}catch(ja){T.error=R(ja)}}T.Ga.add(A);8<T.Ga.size&&T.Ga.delete(T.Ga.values().next().value)}return T}function z(A=!1,G=0){return(O,T)=>A?E(()=>ta.ha().buffer,ta.exports._rive_shared_table(),G,O,null,T):f(a({g:1,j:null,h:!1,Ya:Na},"rive_shared_v1"),O,"rive_shared_v1").rive_shared_v1}function x(A){A=ta.$d(A);if(null!==A)throw A;}function r(A){const G=A.Fb;A.Fb=null;if(null!==G)return G.mb.clear(),G;const O={Ia:0,jc:null,Fc:0,mb:new Map,reset:!1};return Object.assign(O,Z({module:A.module,
Kb:"rive_job_v1",yc:()=>({cancelled:()=>O.jc(),reuse_pages:()=>O.Fc}),Rb:z(),log:T=>ta.Hb(O.Ia,T),mb:O.mb,now:Mc,Db:()=>x(O.Ia)}))}function y(){var A=Fa.audioWorkletUrl;if("string"===typeof A)return A;A=q.riveAudioWorkletSource;if(mc()||"string"!==typeof A)return null;Dd??=URL.createObjectURL(new Blob([A],{type:"text/javascript"}));return Dd}function u(){return mc()||!0===globalThis.crossOriginIsolated?"undefined"!==typeof SharedArrayBuffer&&(ta?.memory()??va.memory)?.buffer instanceof SharedArrayBuffer?
void 0!==q.riveScenePage?xa():B():"real time audio needs librive built with threads":"real time audio needs cross origin isolation"}function B(){if(null===y())return"real time audio needs riveScripting.audioWorkletUrl";if("undefined"===typeof AudioContext)return"real time audio needs Web Audio";const A=Fa.audioContext;return"closed"===A?.state?"real time audio cannot start on a closed AudioContext":Nc.get(A)?.ya?"real time audio stalled the host's AudioContext; hand riveScripting a new one":null}
function K(){let A=[],G=null;return{ka(O){null!==G?G(O):A.push(O)},open(O){G=O;for(const T of A)G(T);A=[]},Fa(O){for(const T of A)Rb({id:T.id,kind:"failed",text:O});A=[]}}}function S(A){for(const G of[...va.ja.keys()])Rb({id:G,kind:"failed",text:A})}function ca(A,G,O,T,ba,ja=ba){let ka=!1,la=-1,oa=0;const za=setInterval(()=>{if("closed"===A.state)clearInterval(za),ja("script audio context closed");else{var Aa=Atomics.load(G,0),Sa=(0<va.ja.size||null!==va.da||0<oa)&&"running"===A.state;oa=Aa===la&&
Sa?oa+1:0;la=Aa;Aa=ka?0!==Atomics.load(G,1)?30:T:O;oa>=Aa&&(clearInterval(za),ba(ka?"processor stalled the audio thread":"script audio worklet never answered"))}},50);return{ready(){ka=!0;oa=0},stop:()=>clearInterval(za)}}function ra(A,G){return{context:A,ka:G.ka,Ja:new Set,le:G,W:null,ya:null}}function Ba(A,G,O=!0){A.le.Fa(G);va.output===A&&(va.output=null);O&&void 0===Fa.audioContext&&A.context.close?.()}function jb(A){let G=Nc.get(A);void 0===G&&(G={aa:new Int32Array(new SharedArrayBuffer(24)),
ya:!1},Nc.set(A,G),A.addEventListener("statechange",()=>{"closed"!==A.state||G.ya||Oc(G.aa)}));return G}function Eb(){const A=globalThis.navigator?.audioSession;"auto"===A?.type&&(A.type="playback")}function Fb(A,G=()=>A.resume()){if(!Pc.has(A)){Pc.add(A);var O=["pointerdown","pointerup","keydown","touchend"],T=()=>G(),ba=setTimeout(()=>console.warn("script audio waits for a click, tap or key press on the page"),1E3),ja=()=>{if("running"===A.state||"closed"===A.state){Pc.delete(A);clearTimeout(ba);
A.removeEventListener("statechange",ja);for(const ka of O)globalThis.removeEventListener(ka,T,{capture:!0})}};for(const ka of O)globalThis.addEventListener(ka,T,{capture:!0});A.addEventListener("statechange",ja);ja()}}function pb(){Eb();const A=new AudioContext;Fb(A);return A}function hc(A,G){let O=!0,T=!1;const ba=()=>{O&&"running"===A.state&&(T=!0,A.suspend())};A.addEventListener("statechange",ba);ba();return()=>{O=!1;A.removeEventListener("statechange",ba);Eb();const ja=globalThis.navigator?.userActivation;
var ka=globalThis.document?.permissionsPolicy??globalThis.document?.featurePolicy;ka=(globalThis.top??globalThis)!==globalThis&&!1!==ka?.allowsFeature?.("autoplay");(T||ka||!1!==ja?.hasBeenActive)&&A.resume();"running"!==A.state&&Fb(A);G()}}function xb(A){A.port.onmessage=null;A.port.postMessage({kind:"end"});A.disconnect()}function N(A=!1){const G=Fa.audioContext??(A?new AudioContext:pb()),O=K(),T=ra(G,O),ba=jb(G);let ja=null,ka=null;const la=za=>{va.output===T&&(ka?.stop(),S(za),Ba(T,za,!1))};T.ya=
za=>{ka?.stop();null!==ja&&xb(ja);S(za);Ba(T,za,!1)};const oa=()=>{ka=ca(G,ba.aa,Infinity,20,za=>qb(G,za),la);null!==ja&&ka.ready()};G.addEventListener("statechange",()=>{"closed"===G.state&&la("script audio context closed")});G.audioWorklet.addModule(y()).then(()=>{ja=new AudioWorkletNode(G,"rive-processors",Qc(Rc(ba.aa),Sc));ja.port.onmessage=za=>Rb(za.data);ja.connect(G.destination);ka?.ready();O.open(za=>ja.port.postMessage(za))}).catch(za=>{ka?.stop();Ba(T,Sb(za))});A?T.W=hc(G,oa):oa();return T}
function ia(){const A=Tc;Tc=Math.min(1E4,2*A);return A}function fa(A){A.port.postMessage({kind:"end"});A.port.close();Za===A&&(Za=null)}function ma(){null!==Za&&(0===Atomics.load(Za.state,0)||0!==Atomics.load(Za.state,3))&&Date.now()-Za.ec>Za.dc&&fa(Za);if(null===Za){const A=new Int32Array(new SharedArrayBuffer(256)),G=new Int32Array(new SharedArrayBuffer(24)),O=new MessageChannel;Za={state:A,Td:G,port:O.port1,ec:0,dc:1E4};q.riveScenePage.post({riveAudio:{...Rc(G),state:A.buffer,port:O.port2}},[O.port2]);
Atomics.wait(A,0,0,2E3);Za.ec=Date.now();0!==Atomics.load(A,3)&&(Za.dc=ia())}return Za}function xa(){if(Date.now()<Uc.Qc)return Uc.text;const {state:A}=ma();if(0===Atomics.load(A,0))return"real time audio got no answer from its page";const G=Atomics.load(A,3);return 0===G?null:(new TextDecoder).decode((new Uint8Array(A.buffer,16,G)).slice())}function sa(){const A=ma(),G=A.state,O=A.Td,T=A.port,ba={get state(){return Ed[Atomics.load(G,2)]},get sampleRate(){return Atomics.load(G,1)}},ja=K(),ka=ra(ba,
ja);let la=null,oa=!1,za=4;const Aa=()=>{"closed"===ba.state?Oc(O):0<za--&&setTimeout(Aa,1500)},Sa=(Ca,Xa=0)=>{la.stop();fa(A);Aa();oa||(Uc={text:Ca,Qc:Date.now()+ia()});S(Ca);Ba(ka,Ca,!1);Pa(Xa)};la=ca(ba,O,Infinity,20,Ca=>Sa(Ca,3E3),Sa);T.onmessage=Ca=>{const Xa=Ca.data.kind;"ready"===Xa?(oa=!0,Tc=1E3,la.ready(),ja.open(Ia=>T.postMessage(Ia))):"unavailable"===Xa?Sa(Ca.data.text):Rb(Ca.data)};null!==va.da&&Va(ka);return ka}function Va(A){const G=va.da;if(null===G)A.ka({kind:"ring",at:0});else{var O=
G.rate/A.context.sampleRate,T=new Int32Array(va.memory.buffer,va.da.at,3);Atomics.store(T,0,Atomics.load(T,1));Atomics.store(T,2,Math.ceil(1024*Math.max(1,O)));Atomics.notify(T,0);A.ka({...G,step:O})}}function Pa(A){clearTimeout(Fd);if(null===va.output&&null!==va.da){var G=new Int32Array(va.memory.buffer,va.da.at,3);Atomics.store(G,2,0);Atomics.notify(G,0);Fd=setTimeout(kb,A)}}function kb(){null===va.output&&null!==va.da&&(null===u()?nc():Pa(1050))}function qb(A,G){jb(A).ya=!0;for(const O of Vc.get(A)??
[])O(G);va.output?.context===A&&va.output.ya?.(G)}function ic(A,G,O,T){const ba=0===Atomics.load(O,0)&&0===Atomics.load(O,1);0!==Atomics.load(O,4)||ba?G&&A.close():"running"===A.state&&(G?Gd.add(T):qb(A,"processor stalled the audio thread"))}function Nb(){const A=Fa.audioWorkletUrl;let G=Fa.audioContext;void 0===G&&(globalThis.nrdp.audio.output.open(),G=new AudioContext);G.forceStart?.();const O=K(),T=ra(G,O),ba=new Int32Array(new SharedArrayBuffer(24));let ja=null,ka=!1,la=!1;const oa=Ca=>{if(!la){la=
!0;za.stop();ja?.terminate();if(ka){for(const Xa=M()+200;M()<Xa;);Oc(ba);S(Ca)}Ba(T,Ca)}},za=ca(G,ba,40,2,oa),Aa=Ca=>(...Xa)=>{try{Ca(...Xa)}catch(Ia){oa(Sb(Ia))}},Sa=Aa(()=>{(new AudioWorkletNode(G,"rive-processors",Qc(Rc(ba),Sc))).connect(G.destination);ka=!0;za.ready();O.open(Ca=>ja.send(Ca))});fetch(A).then(Ca=>{if(!Ca.ok)throw Error(A+" answered HTTP "+Ca.status);return Ca.text()}).then(Ca=>{if(!la){var Xa=G.audioWorklet;Xa.active=!0;Xa.init(Aa(()=>{la||(ja=globalThis.nrdp.thread.start({url:A,
source:Ca,audio:G}),ja.addEventListener("raw-message",Ia=>"ready"===Ia.kind?Sa():Rb(Ia)))}))}}).catch(Ca=>oa(Sb(Ca)));return T}function nc(){va.output?.W&&void 0!==Fa.audioContext&&(va.output.context.close(),va.output=null);let A;(A=va).output??(A.output=void 0!==q.riveScenePage?sa():mc()?Nb():N());return va.output}function Ad(A){try{null===va.output&&!1!==Fa.audioEarly&&void 0===Fa.audioContext&&!mc()&&Ab.some(([G,O])=>"processor"===O&&0<WebAssembly.Module.customSections(A,G).length)&&!0===globalThis.matchMedia?.("(hover: hover) and (pointer: fine)").matches&&
0===globalThis.navigator?.maxTouchPoints&&"disallowed"!==globalThis.navigator?.getAutoplayPolicy?.("audiocontext")&&null===u()&&(va.output=N(!0))}catch{}}function Hd(A){const G=new Set([...va.ja.values()].map(O=>O.vc));for(const O of A.Ja){if(8>=A.Ja.size)break;G.has(O)||(A.Ja.delete(O),A.ka({kind:"forget",moduleId:O}))}}function Id(A,G,O){const T=G.yd;A.Ja.add(G.vc);A.ka({...G.start,bytes:O?T.X:null})}function Rb(A){const G=va.ja.get(A.id);void 0!==G&&("resend"===A.kind?null!==va.output&&Id(va.output,
G,!0):ta.ke(G.ee,Ve[A.kind],A.text??""))}let ta=null,Mc=M;const Ya=new Map,Na={i:!1,l:0,Wa:0,Ua:0,Va:0,Xa:0},Kc=q.riveScriptingValidate??(A=>WebAssembly.validate(A)),We=!0===q.riveScriptingLaneTwin;let Pb=null;const Lc=A=>"function"===typeof SharedArrayBuffer&&A.ib?.buffer instanceof SharedArrayBuffer,Hb=[];let Cd=()=>[],Qb=null;const sb=Oa({vd:()=>null!==Qb,start(){const A=ta.exports._rive_web_parallel_team_thread();return 0===A?null:Qb(A)??null}}),Bd=A=>Hb.some(G=>d(G.X,A)),Jd=A=>{sb.message(A)||
(A=A?.riveLane,void 0!==A&&l(A.bytes,A.module))},Kd=globalThis.process?.Wm?.("worker_threads");!1===Kd?.Xm?Kd.an.i("message",Jd):void 0!==globalThis.WorkerGlobalScope&&globalThis.addEventListener("message",A=>Jd(A.data));const oc=new Map;let Xe=1;const Wc=new Map;let Ye=1;const va={output:null,ja:new Map,next:1,da:null,memory:null},mc=()=>void 0!==globalThis.nrdp?.audio?.output;let Dd=null;const Sc=Math.random().toString(36).slice(2),Rc=A=>({memory:ta?.memory()??va.memory,table:ta?.exports._rive_shared_table()??
0,counter:A.buffer}),Qc=(A,G)=>({numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2],processorOptions:{memory:A.memory,table:A.table,counter:A.counter,heap:G}}),Oc=A=>L(()=>(ta?.memory()??va.memory).buffer,ta?.exports._rive_shared_table()??0,A),Sb=A=>"script audio has no worklet: "+R(A),Nc=new WeakMap,Pc=new WeakSet,Ed=["suspended","running","closed"];let Za=null,Tc=1E3,Uc={text:"",Qc:0},Fd=0;const Vc=new WeakMap,Gd=new Set,Ve={running:lc.running,failed:lc.failed,log:4294967295},Fa={od(A){if(null===
ta){ta=A;var G=performance.timeOrigin-ta.fe||0;Mc=()=>performance.now()+G}},Um(A,G){Cd=A;Qb=G},register(A,G){G=G.slice();Ya.set(A,{P:{g:A,j:null,h:!1,Ya:Na},X:G,instance:null,memory:null,ib:null,Ac:null,wa:null,la:null,error:e(G),names:new Map})},release(A){const G=Ya.get(A);G&&(G.P.g=0,Ya.delete(A),null!==G.wa&&sb.release(G.wa))},$m(){return sb.state()},je(){const A=[];for(const G of Ya.values())if(null===G.instance&&null===G.error){let O;(O=G).la??(O.la=b(G));A.push(G.la)}return Promise.all(A)},
start(A){A=Ya.get(A);if(!A)return"script module was never registered";if(null===A.instance&&null===A.error){if(null!==A.la)return"script module is still being prepared";try{const G=zb(c(A)),O=new WebAssembly.Module(G);t(A,O);H(O,!0);Ad(O);h(A,new WebAssembly.Instance(O,n(A,O)));m(A,Lc(A)&&null!==Qb?jc(G):null)}catch(G){A.error=R(G)}}return A.error},la(A){A=Ya.get(A);return null===A?.instance&&null===A.error&&null!==A.la?1:0},Rd(A,G){return"function"===typeof Ya.get(A)?.instance?.exports[ta.Oa(G)]?
1:0},call(A,G,O,T,ba,ja,ka){A=Ya.get(A);if(!A||null===A.instance)return 1;let la=A.names.get(G);void 0===la&&(la=A.instance.exports[ta.Oa(G)]??null,A.names.set(G,la));if("function"!==typeof la)return 1;G=A.td;const oa=A.sd,za=oa.length;for(let Aa=0;Aa<G.length;Aa++)oa.push(G[Aa].value);try{const Aa=kc(la,ta.sc(),T>>3,O);ta.sc()[ba>>3]="number"===typeof Aa?Aa:0;return 0}catch(Aa){return A.P.j=null,ta.Xc(R(Aa),ja,ka),A.P.h?3:2}finally{for(O=0;O<G.length;O++)G[O].value=oa[za+O];oa.length=za}},me(A,G){if(A=
Ya.get(A))A.P.j=ta.Oa(G)},read(A,G,O,T){A=Ya.get(A)?.memory;if(!A||G+T>A.buffer.byteLength)return 0;ta.ha().set(new Uint8Array(A.buffer,G,T),O);Na.i&&(Na.Va+=T);return 1},write(A,G,O,T){A=Ya.get(A)?.memory;if(!A||G+T>A.buffer.byteLength)return 0;(new Uint8Array(A.buffer,G,T)).set(ta.ha().subarray(O,O+T));Na.i&&(Na.Xa+=T);return 1},Qm(A,G){A=Ya.get(A)?.memory;if(!A||G>=A.buffer.byteLength)return-1;A=(new Uint8Array(A.buffer)).indexOf(0,G);return 0>A?-1:A-G},ge(A){return(A=Ya.get(A)?.memory)?A.buffer.byteLength/
65536:0},Kd(){const A=[];for(const G of Ya.keys()){const O=ta.exports._rive_web_vm_frame_boundary(G);0!==O&&A.push(ta.Oa(O))}return A},Bd(A){Na.i=!!A;Na.l=0;Na.Wa=0;Na.Ua=0;Na.Va=0;Na.Xa=0},Vd(){return{hostCalls:Na.l,bytesStaged:Na.Wa,bytesCopiedOut:Na.Ua,bytesRead:Na.Va,bytesWritten:Na.Xa}},runJob:function(A,G,O,T,ba,ja,ka){G=P(G,O,"job");if(null!==G.error)return{ok:!1,error:G.error};O=r(G);if(void 0!==O.error)return{ok:!1,error:O.error};O.Ia=A;O.jc=ja;O.Fc=ka;A=W(O,{prefix:Ob.job,Bb:T,input:ba},
O.reset);if(void 0!==A.error)return{ok:!1,error:A.error};try{const la=O.memory.buffer,oa=new Uint32Array(la,A.result>>>0,2),za=0===oa[1]?new Uint8Array(0):new Uint8Array(la,oa[0],oa[1]);void 0!==O.exports.__riveLaneReset&&la.byteLength<=65536*ka&&!ja()&&(O.reset=!0,G.Fb=O);return{ok:!0,output:za}}catch(la){return{ok:!1,error:O.Cb(la)}}},workerStart:function(A,G,O,T,ba,ja){G=P(G,O,"worker");if(null!==G.error)return{ok:!1,error:G.error};T=pa({module:G.module,Kb:"rive_worker_v1",yc:ka=>({finished:(la,
oa,za)=>ja.finished(la,new Uint8Array(ka().buffer,oa>>>0,za>>>0)),wait:ja.wait,stopping:ja.Pm}),de:ka=>ta.Zd(A,ka),Rb:z(),log:ka=>ta.Hb(A,ka),now:Mc,Db:()=>x(A),prefix:Ob.worker,Bb:T,input:ba,ua:!0});if(void 0!==T.error)return{ok:!1,error:T.error};ba=Xe++;oc.set(ba,{wake:T.exports.__rive_worker_wake,xd:T.exports.__riveFrameMinor});return{ok:!0,id:ba}},workerWake:function(A,G,O){try{return oc.get(A).wake(G,O),null}catch(T){return R(T)}},workerCollect:function(A){try{return oc.get(A)?.xd?.(),null}catch(G){return R(G)}},
workerEnd:function(A){oc.delete(A)},processorStart:function(A,G,O,T,ba,ja,ka){G=P(G,O,"processor");if(null!==G.error)return{ok:!1,error:G.error};T=ea(G.module,T,ba,ja,z(We,ka),la=>ta.Hb(A,la));if(void 0!==T.error)return{ok:!1,error:T.error};ba=Ye++;Wc.set(ba,T.Ia);return{ok:!0,id:ba}},processorRender:function(A,G,O,T){return Wc.get(A).Pb(G,O,T)},processorEnd:function(A){Wc.delete(A)}};Fa.audioRefusal=u;Fa.audioSampleRate=()=>{const A=nc();!0===globalThis.navigator?.userActivation?.isActive?(A.W?.(),
A.W=null):A.W&&Fb(A.context,()=>{if(A.W){A.W?.();A.W=null;var G=void 0}else G=A.context.resume();return G});return A.context.sampleRate};Fa.audioStart=function(A,G,O,T,ba,ja,ka,la){const oa=P(G,O,"processor");if(null!==oa.error)return{ok:!1,error:oa.error};O=nc();O.W?.();O.W=null;const za=va.next++;A={ee:A,vc:G,yd:oa,start:{kind:"start",id:za,moduleId:G,entry:T,input:ba,format:{sampleRate:ja.sampleRate,maxFrames:ja.be,channels:ja.channels},hardBlocks:ka,sharedOwner:la}};va.ja.set(za,A);Id(O,A,!O.Ja.has(G));
Hd(O);return{ok:!0,id:za}};Fa.audioStop=function(A){va.ja.delete(A);null!==va.output&&(va.output.ka({kind:"stop",id:A}),Hd(va.output))};Fa.audioForChild=function(A,G){const O=new Int32Array(A.state),T=new Int32Array(A.counter),ba=A.port,ja=Ia=>{null!==Ia&&(Ia=(new TextEncoder).encode(Ia).subarray(0,240),(new Uint8Array(O.buffer,16)).set(Ia),Atomics.store(O,3,Ia.length));Atomics.store(O,0,1);Atomics.notify(O,0)},ka=Fa.audioContext;let la=null;try{const Ia=Gd.has(G)?"real time audio is off for a file that stalled its audio thread":
B();if(null!==Ia)return ja(Ia),()=>{};la=ka??pb()}catch(Ia){return ja(Sb(Ia)),()=>{}}const oa=()=>Atomics.store(O,2,Ed.indexOf(la.state));Atomics.store(O,1,la.sampleRate);oa();la.addEventListener("statechange",oa);ja(null);const za=Ia=>ba.postMessage({kind:"unavailable",text:Ia});let Aa=Vc.get(la);void 0===Aa&&(Aa=new Set,Vc.set(la,Aa));Aa.add(za);let Sa=null,Ca=!1;const Xa=()=>{Ca||(Ca=!0,Atomics.store(T,5,1),Aa.delete(za),oa(),void 0!==ka&&la.removeEventListener("statechange",oa),ba.close(),null!==
Sa&&(xb(Sa),Sa=null),setTimeout(ic,1500,la,void 0===ka,T,G))};ba.onmessage=Ia=>{"end"===Ia.data.kind?Xa():Sa?.port.postMessage(Ia.data)};la.audioWorklet.addModule(y()).then(()=>{Ca||(Sa=new AudioWorkletNode(la,"rive-processors",Qc(A,`${Sc}:${G}`)),Sa.port.onmessage=Ia=>ba.postMessage(Ia.data),Sa.connect(la.destination),ba.postMessage({kind:"ready"}))}).catch(Ia=>{Ca||za(Sb(Ia))});return Xa};Fa.audioEngineRate=A=>{if(void 0===q.riveScenePage)return 0;va.memory=A;return null===u()?nc().context.sampleRate:
-1};Fa.audioEngineRing=(A,G,O)=>{va.da=0===A?null:{kind:"ring",at:A>>>0,frames:G,rate:O};null!==va.output&&Va(va.output);Pa(0)};Fa.audioState=()=>({context:va.output?.context.state??"none",processors:va.ja.size});Fa.prepare=Fa.je;Fa.frameBoundary=Fa.Kd;Fa.countHostCalls=Fa.Bd;Fa.hostCallCounts=Fa.Vd;return q.riveScripting=Fa})(F)})();function Ua(){}const Wa=new Int32Array(5);
function $a(f,k,p,w,C){f(k,p,Wa);f=Math.max(Wa[0],0);const D=Math.max(Wa[1],0);k=Math.min(Wa[2],Math.ceil(w*k));p=Math.min(Wa[3],Math.ceil(C*p));Wa[4]=f!==Wa[0]||D!==Wa[1]||k!==Wa[2]||p!==Wa[3]?1:0;Wa[0]=f;Wa[1]=D;Wa[2]=k;Wa[3]=p;return k>f&&p>D}function bb(){var f=(f=cb())?f.hd:0;return 0===f?0:f}
function db(f,k,p,w,C,D,I,E,L,R,X){var Z=bb(),W=Z-1,pa=W-6;if(!(0<pa))return R(),Ua;let ea=1,ya=1;if(!$a(E,ea,ya,p,w))return R(),Ua;const Ja=Wa[2]-Wa[0],Qa=Wa[3]-Wa[1];if(Ja>W||Qa>W)if(ea*=Math.min(1,pa/Ja),ya*=Math.min(1,pa/Qa),!$a(E,ea,ya,p,w))return R(),Ua;p=Wa[0];w=Wa[1];W=Wa[2];pa=Wa[3];E=0!==Wa[4];if(1>ea||1>ya)--p,--w,W+=1,pa+=1;const Ea=W-p,Oa=pa-w;f.s||(f.s=new F.DynamicRectanizer(Z),f.s.reset(512,512));Z=f.s.addRect(Ea+1,Oa+1);if(0>Z&&(X(),Z=f.s.addRect(Ea+1,Oa+1),0>Z))return console.assert(!1,
"draw does not fit in an empty atlas"),R(),Ua;const ab=Z&65535,Ha=Z>>16;f.A.push({nd:[ea*C[0],ya*C[1],ea*C[2],ya*C[3],ea*C[4]-p+ab,ya*C[5]-w+Ha],fc:ab,hc:Ha,Tm:Ea,Sd:Oa,wc:E,Ad:L,oe:()=>{R()}});const La=p/ea,Ra=w/ya,gb=Ea/ea,yb=Oa/ya,zb=f.R;return function(){const Gb=zb.canvas();Gb&&(k.save(),k.resetTransform(),k.globalCompositeOperation=D,k.globalAlpha=I,k.drawImage(Gb,ab,Ha,Ea,Oa,La,Ra,gb,yb),k.restore())}}
class eb{constructor(){this.R=new fb;this.s=null;this.A=[];this.cb=new Ga;this.Z=new Ga}}let hb=null,ib=!1,lb=!1,mb=null;function nb(f){const k=f.getExtension("WEBGL_debug_renderer_info");return k&&String(f.getParameter(k.UNMASKED_RENDERER_WEBGL)).includes("Mali")?!1:!!f.getExtension("WEBGL_shader_pixel_local_storage")}
function ob(f){function k(){lb||(lb=!0,console.error("WebGL context lost. Draws that rely on the WebGL2 renderer will be dropped."))}const p=document.createElement("canvas");p.width=1;p.height=1;var w={alpha:!0,depth:f,stencil:f,antialias:f,premultipliedAlpha:!0,preserveDrawingBuffer:0,powerPreference:"high-performance",failIfMajorPerformanceCaveat:0,enableExtensionsByDefault:!1,explicitSwapControl:0,renderViaOffscreenBackBuffer:0};f=p.getContext("webgl2",w);if(!f)return null;p.addEventListener("webglcontextlost",
k);w=tb(f,w);ub(w);const C=F.makeWebGL2Renderer(p.width,p.height);if(!C)return vb(w),wb(p,f,k),null;C.rb=w;C.na=p;C.$b=f;C.kd=k;C.cc=p.width;C.ac=p.height;C.fd=nb(f);C.hd=Math.min(f.getParameter(f.MAX_RENDERBUFFER_SIZE),f.getParameter(f.MAX_TEXTURE_SIZE));return C}function wb(f,k,p){f.removeEventListener("webglcontextlost",p);(f=k.getExtension("WEBGL_lose_context"))&&f.loseContext()}
function cb(){if(lb)return null;if(ib)return hb;ib=!0;var f=ob(!0);if(!f)return console.log("No WebGL2 support. Draws that Canvas2D can't make will be dropped."),null;if(f.fd)var k=!0;else{k=f.$b;var p=k.getExtension("WEBGL_debug_renderer_info");if(p){var w=k.getParameter(p.UNMASKED_RENDERER_WEBGL);k=k.getParameter(p.UNMASKED_VENDOR_WEBGL).includes("Google")&&w.includes("ANGLE Metal Renderer")}else k=!1}return k&&(ub(f.rb),f["delete"](),vb(f.rb),wb(f.na,f.$b,f.kd),f=ob(!1),!f)?null:hb=f}
class Bb{constructor(f){this.oa=f;this.path=F.makeWebGL2Path();this.path.fillRule(f)}moveTo(f,k){this.path.moveTo(f,k)}lineTo(f,k){this.path.lineTo(f,k)}kc(f,k,p,w,C,D){this.path.cubicTo(f,k,p,w,C,D)}close(){this.path.close()}addPath(f,k,p,w,C,D,I){const E=new Bb(this.oa);for(const L of f)L(E);E.Za();this.path.addPath(E.path,k,p,w,C,D,I);E.dispose()}Za(){}Tc(){return!1}dispose(){this.path.unref();this.path=null}}
class fb{constructor(){this.Tb=!0}canvas(){return lb||!hb?null:hb.na}Pb(f,k,p){const w=cb();if(w){ub(w.rb);const C=w.na;if(C.width!==f||C.height!==k)C.width=f,C.height=k;if(w.cc!==f||w.ac!==k)w.resize(f,k),w.cc=f,w.ac=k;w.clear();mb||=new F.Mat2D;f=mb;for(const D of p)w.save(),D.wc&&w.saveClipRect(D.fc,D.hc,D.fc+D.Tm,D.hc+D.Sd),p=D.nd,f.xx=p[0],f.xy=p[1],f.yx=p[2],f.yy=p[3],f.tx=p[4],f.ty=p[5],w.transform(f),D.Ad(w),D.wc&&w.restoreClipRect(),w.restore();w.flush()}}}const Cb=new eb;
function Db(f,k,p,w,C,D){const I=new DOMMatrix;I.a=f;I.b=k;I.c=p;I.d=w;I.e=C;I.f=D;return I}const Ib="createConicGradient createImageData createLinearGradient createPattern createRadialGradient getContextAttributes getImageData getLineDash getTransform isContextLost isPointInPath isPointInStroke measureText".split(" "),Jb=F.onRuntimeInitialized;
F.onRuntimeInitialized=function(){function f(J){switch(J){case ea.srcOver:return"source-over";case ea.additive:return"lighter";case ea.screen:return"screen";case ea.overlay:return"overlay";case ea.darken:return"darken";case ea.lighten:return"lighten";case ea.colorDodge:return"color-dodge";case ea.colorBurn:return"color-burn";case ea.hardLight:return"hard-light";case ea.softLight:return"soft-light";case ea.difference:return"difference";case ea.exclusion:return"exclusion";case ea.multiply:return"multiply";
case ea.hue:return"hue";case ea.saturation:return"saturation";case ea.color:return"color";case ea.luminosity:return"luminosity"}}function k(J){return"rgba("+((16711680&J)>>>16)+","+((65280&J)>>>8)+","+((255&J)>>>0)+","+((4278190080&J)>>>24)/255+")"}function p(J,M,U,V,aa){return{Jc:J,Kc:M,nc:U,oc:V,type:aa,Sb:[],fa:null}}function w(J,M,U,V){if(M.ra===Ea&&!(0<M.sa))return null;U=1===U;return{Mb:J.Xb(U?M.ub:null),gradientTransform:U?M.Ca:null,Rm:U?M.sa*M.yb:M.sa,fillRule:J.oa===Oa?"evenodd":"nonzero",
opacity:V,style:M.ra,color:M.pb,rc:M.O,wd:M.ob,join:M.vb,qd:M.nb}}function C(J,M){return M.ra!==Ea||0<M.sa?{path:J.cd(J.oa),Lb:M.dd()}:null}function D(){if(0!==Ha.A.length){var J=bb();0!==J&&Ha.R.Pb(Math.min(Ha.cb.push(Ha.s.drawWidth()),J),Math.min(Ha.Z.push(Ha.s.drawHeight()),J),Ha.A)}for(const M of rb){for(const U of M.M)U();M.M=[]}rb.clear();for(const M of Ha.A)M.oe();Ha.A=[];Ha.s&&Ha.s.reset(512,512)}Jb&&Jb();var I=F.RenderPaintStyle,E=F.FillRule;const L=F.RenderPath,R=F.RenderPaint,X=F.Renderer,
Z=F.StrokeCap,W=F.StrokeJoin,pa=F.StrokePosition,ea=F.BlendMode,ya=F.ImageFilter,Ja=F.ImageWrap,Qa=I.fill,Ea=I.stroke,Oa=E.evenOdd,ab=E.nonZero,Ha=Cb,La=Ha.R;var Ra=F.RenderImage.extend("CanvasRenderImage",{__construct:function({ia:J,hb:M,va:U}={}){this.__parent.__construct.call(this);this.ia=J;this.hb=M;this.va=U;this.jd=this.ta=this.Qa=this.tb=null},__destruct:function(){this.ta&&(this.ta.unref(),this.ta=null);this.Qa&&URL.revokeObjectURL(this.Qa);this.__parent.__destruct.call(this)},decode:function(J){var M=
this;M.hb&&M.hb(M);var U=new Image;M.Qa=URL.createObjectURL(new Blob([J],{type:"image/png"}));U.onerror=function(){M.ia&&M.ia(M);M.va&&M.va(!1)};U.onload=function(){M.tb=U;M.ta=F.adoptWebGL2Image(U,U.width,U.height);M.size(U.width,U.height);M.ia&&M.ia(M);M.va&&M.va(!0);F.onAssetChange&&F.onAssetChange()};U.src=M.Qa}});class gb{constructor(J){this.s=J;this.path=new Path2D;this.A=null;this.Z=!1}R(){null!==this.A&&(this.path.lineTo(this.A.x,this.A.y),this.A=null)}moveTo(J,M){this.R();let U=J,V=M;null!==
this.s&&(J=this.s.transformPoint({x:J,y:M}),U=J.x,V=J.y);this.path.moveTo(U,V);this.A={x:U,y:V}}lineTo(J,M){this.A=null;null!==this.s?(J=this.s.transformPoint({x:J,y:M}),this.path.lineTo(J.x,J.y)):this.path.lineTo(J,M)}kc(J,M,U,V,aa,ha){this.A=null;null!==this.s?(J=this.s.transformPoint({x:J,y:M}),U=this.s.transformPoint({x:U,y:V}),aa=this.s.transformPoint({x:aa,y:ha}),this.path.bezierCurveTo(J.x,J.y,U.x,U.y,aa.x,aa.y)):this.path.bezierCurveTo(J,M,U,V,aa,ha)}close(){this.A=null;this.path.closePath()}addPath(J,
M,U,V,aa,ha,na){this.R();const da=new gb(null);for(const Y of J)Y(da);da.Za();J=Db(M,U,V,aa,ha,na);null!==this.s&&(J=this.s.multiply(J));this.path.addPath(da.path,J)}Za(){null===this.A||this.Z||(this.R(),this.Z=!0)}Tc(){return this.Z}dispose(){}}class yb{constructor(J){this.ae=J;this.Z=this.R=0;this.A=null;this.s=J(null)}clear(){this.cb(null)}zb(J,M){for(((null===M?null!==this.A:null===this.A||this.A.a!==M.a||this.A.b!==M.b||this.A.c!==M.c||this.A.d!==M.d||this.A.e!==M.e||this.A.f!==M.f)||this.Z<
J.length&&(0<this.R||this.s.Tc()))&&this.cb(M);this.Z<J.length;)J[this.Z++](this.s);this.s.Za();this.R++;return this.s.path}Ob(J){null!==this.s&&J===this.s.path&&this.R--}dispose(){this.s.dispose();this.s=null}cb(J){this.s.dispose();this.Z=this.R=0;this.A=J;this.s=this.ae(J)}}var zb=L.extend("CanvasRenderPath",{__construct:function(){this.__parent.__construct.call(this);this.pa=[];this.Ra=new yb(J=>new gb(J));this.Sa=new yb(J=>new gb(J));this.qa=new Map;this.oa=ab;this.sb=!1},__destruct:function(){this.Ra.dispose();
this.Sa.dispose();for(const J of this.qa.values())J.dispose();this.qa.clear();this.__parent.__destruct.call(this)},rewind:function(){this.pa.length=0;this.Ra.clear();this.Sa.clear();for(const J of this.qa.values())J.clear();this.sb=!1},addPath:function(J,M,U,V,aa,ha,na){const da=J.pa.slice();this.Ba(Y=>Y.addPath(da,M,U,V,aa,ha,na))},fillRule:function(J){this.oa=J},moveTo:function(J,M){this.sb=!0;this.Ba(U=>U.moveTo(J,M))},lineTo:function(J,M){this.Zb();this.Ba(U=>U.lineTo(J,M))},cubicTo:function(J,
M,U,V,aa,ha){this.Zb();this.Ba(na=>na.kc(J,M,U,V,aa,ha))},close:function(){this.Ba(J=>J.close())},Zb:function(){this.sb||this.moveTo(0,0)},Ba:function(J){this.pa.push(J)},Xb:function(J){J=null===J?this.Ra.zb(this.pa,null):this.Sa.zb(this.pa,J);J.ref&&J.ref();return J},cd:function(J){var M=this.qa.get(J);void 0===M&&(M=new yb(()=>new Bb(J)),this.qa.set(J,M));M=M.zb(this.pa,null);M.ref&&M.ref();return M},wb:function(J){this.Ra.Ob(J);this.Sa.Ob(J);for(const M of this.qa.values())M.Ob(J);J.unref&&J.unref()}});
const Gb=p(0,0,0,0,0);var jc=R.extend("CanvasRenderPaint",{__construct:function(){this.__parent.__construct.call(this);this.ra=Qa;this.pb=4278190080;this.sa=1;this.vb=W.miter;this.ob=Z.butt;this.xb=pa.center;this.qb=0;this.nb=f(ea.srcOver);this.ub=this.D=this.Ca=this.O=null;this.yb=1;this.F=0;this.ca=null;this.bc=-1},__destruct:function(){null!==this.ca&&(F.unrefWebGL2Paint(this.ca),this.ca=null);this.__parent.__destruct.call(this)},color:function(J){this.pb=J;this.O=null;this.F++},thickness:function(J){this.sa=
Math.abs(J);this.F++},join:function(J){this.vb=J;this.F++},cap:function(J){this.ob=J;this.F++},strokePosition:function(J){this.xb=J;this.F++},feather:function(J){this.qb=Math.abs(J);this.F++},style:function(J){this.ra=J;this.F++},blendMode:function(J){this.nb=f(J);this.F++},clearGradient:function(){this.O=null;this.F++},linearGradient:function(J,M,U,V){this.O=p(J,M,U,V,0);this.F++},radialGradient:function(J,M,U,V){this.O=p(J,M,U,V,1);this.F++},angularGradient:function(){this.O=p(0,0,0,0,2);this.F++},
addStop:function(J,M){this.O.Sb.push({color:J,stop:M});this.O.fa=null;this.F++},modulatedImage:function(J,M,U,V,aa,ha,na,da,Y,ua){const q=J?J.tb:null;if(q){J=J.ta;var a=this.D;if(null===a||a.image!==q||a.Wb!==J||a.filter!==M||a.Vc!==U||a.Wc!==V||a.Yc!==aa||a.Zc!==ha||a.$c!==na||a.ad!==da||a.Mc!==Y||a.Nc!==ua)null===a&&(a=this.D={}),a.image=q,a.Wb=J,a.filter=M,a.Vc=U,a.Wc=V,a.Yc=aa,a.Zc=ha,a.$c=na,a.ad=da,a.Mc=Y,a.Nc=ua,this.F++}else null!==this.D&&(this.D=null,this.F++)},completeGradient:function(){},
_setGradientTransform:function(J,M,U,V,aa,ha,na,da,Y,ua,q,a,e){1===J&&0===M&&0===U&&1===V&&0===aa&&0===ha?this.ub=this.Ca=null:(this.Ca=Db(J,M,U,V,aa,ha),this.ub=Db(na,da,Y,ua,q,a));this.yb=e;this.F++},dd:function(){if(this.bc!==this.F){null!==this.ca&&F.unrefWebGL2Paint(this.ca);const M=null!==this.O?this.O:Gb;let U=null,V=null;if(null!==this.O){var J=M.Sb;U=new Uint32Array(J.length);V=new Float32Array(J.length);for(let g=0,l=J.length;g<l;g++)U[g]=J[g].color,V[g]=J[g].stop}J=null;let aa=ya.bilinear,
ha=Ja.clamp,na=Ja.clamp,da=1,Y=0,ua=0,q=1,a=0,e=0;null!==this.D&&(J=this.D.Wb,aa=this.D.filter,ha=this.D.Vc,na=this.D.Wc,da=this.D.Yc,Y=this.D.Zc,ua=this.D.$c,q=this.D.ad,a=this.D.Mc,e=this.D.Nc);let c=1,m=0,n=0,t=1,h=0,b=0;const d=this.Ca;null!==d&&(c=d.a,m=d.b,n=d.c,t=d.d,h=d.e,b=d.f);this.ca=F.makeWebGL2Paint(this.ra,this.pb,this.sa,this.vb,this.ob,this.xb,this.qb,U,V,M.type,M.Jc,M.Kc,M.nc,M.oc,c,m,n,t,h,b,J,aa,ha,na,da,Y,ua,q,a,e);this.bc=this.F}F.refWebGL2Paint(this.ca);return this.ca}});const rb=
new Set,kc=Object.prototype.hasOwnProperty;var Ic=F.CanvasRenderer=X.extend("Renderer",{__construct:function(J){this.__parent.__construct.call(this);this.V=[1,0,0,1,0,0];this.L=[1];this.C=J.getContext("2d");this.na=J;this.M=[]},save:function(){this.V.push(...this.V.slice(this.V.length-6));this.L.push(this.L[this.L.length-1]);this.M.push(this.C.save.bind(this.C))},restore:function(){const J=this.V.length-6;if(6>J)throw"restore() called without matching save().";this.V.splice(J);this.L.pop();this.M.push(this.C.restore.bind(this.C))},
transform:function(J,M,U,V,aa,ha){const na=this.V,da=na.length-6;na.splice(da,6,na[da]*J+na[da+2]*M,na[da+1]*J+na[da+3]*M,na[da]*U+na[da+2]*V,na[da+1]*U+na[da+3]*V,na[da]*aa+na[da+2]*ha+na[da+4],na[da+1]*aa+na[da+3]*ha+na[da+5]);this.M.push(this.C.transform.bind(this.C,J,M,U,V,aa,ha))},rotate:function(J){const M=Math.sin(J);J=Math.cos(J);this.transform(J,M,-M,J,0,0)},modulateOpacity:function(J){this.L[this.L.length-1]*=J},_drawPath:function(J,M){const U=Math.max(0,this.L[this.L.length-1]),V=M.D||
M.xb!==pa.center&&La.Tb?2:0!==M.qb?La.Tb?2:0:null===M.O||null===M.Ca?0:M.ra!==Ea||0<M.yb?1:La.Tb?2:0;if(2===V)(null===M.D||M.D.Wb)&&this.ed(J,M,U);else{var aa=w(J,M,V,U);null!==aa&&this.M.push(()=>{var ha=this.C;const na=ha.globalCompositeOperation,da=ha.globalAlpha;ha.globalCompositeOperation=aa.qd;ha.globalAlpha=aa.opacity;if(null!==aa.rc){var Y=aa.rc;if(null===Y.fa){var ua=Y.Jc;const e=Y.Kc;var q=Y.nc,a=Y.oc;0==Y.type?Y.fa=ha.createLinearGradient(ua,e,q,a):1==Y.type?(q-=ua,a-=e,Y.fa=ha.createRadialGradient(ua,
e,0,ua,e,Math.sqrt(q*q+a*a))):Y.fa=ha.createConicGradient(0,0,0);ua=Y.Sb;for(let c=0,m=ua.length;c<m;c++)Y.fa.addColorStop(ua[c].stop,k(ua[c].color))}Y=Y.fa}else Y=k(aa.color);null!==aa.gradientTransform&&(ha.save(),ha.transform(aa.gradientTransform.a,aa.gradientTransform.b,aa.gradientTransform.c,aa.gradientTransform.d,aa.gradientTransform.e,aa.gradientTransform.f));switch(aa.style){case Ea:ha.strokeStyle=Y;ha.lineWidth=aa.Rm;a:{switch(aa.wd){case Z.butt:Y="butt";break a;case Z.round:Y="round";break a;
case Z.square:Y="square";break a}Y=void 0}ha.lineCap=Y;a:{switch(aa.join){case W.miter:Y="miter";break a;case W.round:Y="round";break a;case W.bevel:Y="bevel";break a}Y=void 0}ha.lineJoin=Y;ha.miterLimit=4;ha.stroke(aa.Mb);break;case Qa:ha.fillStyle=Y,ha.fill(aa.Mb,aa.fillRule)}null!==aa.gradientTransform&&ha.restore();ha.globalCompositeOperation=na;ha.globalAlpha=da;J.wb(aa.Mb)})}},ed:function(J,M,U){const V=C(J,M);if(null!==V){var aa=this.V.slice(this.V.length-6);M=db(Ha,this.C,this.C.canvas.width,
this.C.canvas.height,aa,M.nb,U,(ha,na,da)=>F.webGL2PathPixelBounds(V.path,V.Lb,ha*aa[0],na*aa[1],ha*aa[2],na*aa[3],ha*aa[4],na*aa[5],da),ha=>ha.drawPath(V.path,V.Lb),()=>{J.wb(V.path);F.unrefWebGL2Paint(V.Lb)},D);rb.add(this);this.M.push(M)}},_drawRiveImage:function(J,M,U){var V=J.tb;if(V){var aa=this.C,ha=f(M),na=Math.max(0,U*this.L[this.L.length-1]);this.M.push(function(){aa.globalCompositeOperation=ha;aa.globalAlpha=na;aa.drawImage(V,0,0);aa.globalAlpha=1})}},_getMatrix:function(J){const M=this.V,
U=M.length-6;for(let V=0;6>V;++V)J[V]=M[U+V]},_drawImageMesh:function(J,M,U,V,aa,ha,na,da){const Y=J.ta;Y?this.Yb(U,V,aa,ha,na,da,ua=>F.drawWebGL2PendingMesh(ua,M,Y),()=>M.unref()):M.unref()},_drawImageMeshFromHeap:function(J,M,U,V,aa,ha,na,da,Y,ua,q,a,e){if(J.jd){try{var c=F.HEAPF32.slice(V>>2,(V>>2)+aa);var m=F.HEAPF32.slice(ha>>2,(ha>>2)+na);var n=F.HEAPU16.slice(da>>1,(da>>1)+Y)}catch(t){console.error("[Rive] _drawImageMesh: failed to read mesh data from WASM heap. Mesh skipped for this frame.");
return}this.Yb(M,U,ua,q,a,e,{image:J,dn:c,cn:m,indices:n},()=>{})}},Yb:function(J,M,U,V,aa,ha,na,da){J=db(Ha,this.C,this.C.canvas.width,this.C.canvas.height,this.V.slice(this.V.length-6),f(J),Math.max(0,M*this.L[this.L.length-1]),(Y,ua,q)=>{q[0]=Math.floor(U*Y);q[1]=Math.floor(V*ua);q[2]=Math.ceil(aa*Y);q[3]=Math.ceil(ha*ua)},na,da,D);rb.add(this);this.M.push(J)},_clipPath:function(J){const M=J.oa===Oa?"evenodd":"nonzero",U=J.Xb(null);this.M.push(()=>{this.C.clip(U,M);J.wb(U)})},beginFrame:function(J=
!0){rb.add(this);J&&this.M.push(this.C.clearRect.bind(this.C,0,0,this.na.width,this.na.height))},clear:function(){this.beginFrame(!0)},flush:function(){},translate:function(J,M){this.transform(1,0,0,1,J,M)}});F.makeRenderer=function(J){const M=new Ic(J),U=M.C;let V=null,aa=null;const ha={attachSession:function(da){if(da&&V===da)return!0;if(!da||V||"function"!==typeof F.c2dDeferredClaim||"function"!==typeof F.c2dDeferredRenderer||!F.c2dDeferredClaim(da))return!1;const Y=F.c2dDeferredRenderer(da);if(!Y)return!1;
V=da;aa=Y;return!0},detachSession:function(){V&&F.c2dDeferredDetach(V);aa=V=null},deferredActive:function(){return null!==aa}},na={save:function(){F.c2dDeferredSave(V)},restore:function(){F.c2dDeferredRestore(V)},transform:function(da,Y,ua,q,a,e){F.c2dDeferredTransform(V,da,Y,ua,q,a,e)},translate:function(da,Y){F.c2dDeferredTransform(V,1,0,0,1,da,Y)},rotate:function(da){const Y=Math.sin(da);da=Math.cos(da);F.c2dDeferredTransform(V,da,Y,-Y,da,0,0)},align:function(da,Y,ua,q,a){F.c2dDeferredAlign(V,
da,Y,ua.minX,ua.minY,ua.maxX,ua.maxY,q.minX,q.minY,q.maxX,q.maxY,void 0===a?1:a)},beginFrame:function(da=!0){M.beginFrame(da);F.c2dDeferredBeginFrame(V)},clear:function(){M.beginFrame(!0);F.c2dDeferredBeginFrame(V)},flush:function(){F.c2dDeferredReplay(V,M)}};return new Proxy(M,{get(da,Y){if(kc.call(ha,Y))return ha[Y];if("_deferredRecorder"===Y)return aa;if(null!==aa&&kc.call(na,Y))return na[Y];if("function"===typeof da[Y])return function(...ua){return da[Y].apply(da,ua)};if("function"===typeof U[Y]){if(-1<
Ib.indexOf(Y))throw Error("RiveException: Method call to '"+Y+"()' is not allowed, as the renderer cannot immediately pass through the return                 values of any canvas 2d context methods.");return function(...ua){M.M.push(U[Y].bind(U,...ua))}}return da[Y]},set(da,Y,ua){if(Y in U)return M.M.push(()=>{U[Y]=ua}),!0}})};F.decodeImage=function(J,M,U,V=null){(new Ra({ia:M,va:V??void 0})).decode(J)};F.renderFactory={makeRenderPaint:function(){return new jc},makeRenderPath:function(){return new zb},
makeRenderImage:function(){let J=Ab;return new Ra({hb:()=>{J.total++},ia:()=>{J.loaded++;if(J.loaded===J.total){const M=J.ready;M&&(M(),J.ready=null)}}})}};let Jc=F.load,Ab=null;F.load=function(J,M,U=!0,V=null,aa=!1,ha=0){const na=new F.FallbackFileAssetLoader;void 0!==M&&na.addLoader(M);U&&(M=new F.CDNFileAssetLoader(V),na.addLoader(M));return(new Promise(function(da){let Y=null;Ab={total:0,loaded:0,ready:function(){da(Y)}};Y=Jc(J,na,V??null,!!aa,ha>>>0);const ua=F.riveScripting;ua&&ua.prepare();
0==Ab.total&&da(Y)})).then(F.startFileScripts)};const Ob=F.Artboard.prototype.draw;F.Artboard.prototype.draw=function(J){Ob.call(this,J._deferredRecorder||J)};let lc=F.RendererWrapper.prototype.align;F.RendererWrapper.prototype.align=function(J,M,U,V,aa=1){lc.call(this,J,M,U,V,aa)};I=new Da;F.requestAnimationFrame=I.requestAnimationFrame.bind(I);F.cancelAnimationFrame=I.cancelAnimationFrame.bind(I);F.enableFPSCounter=I.Gd.bind(I);F.disableFPSCounter=I.Dd;E=Ka(D);I.xc=E;F.resolveAnimationFrame=E;F.cleanup=
function(){Ha.s&&(Ha.s["delete"](),Ha.s=null)}};var Kb="./this.program";wa&&(_scriptName=self.location.href);var Lb="",Mb,Tb;
if(qa||wa){try{Lb=(new URL(".",_scriptName)).href}catch{}wa&&(Tb=f=>{var k=new XMLHttpRequest;k.open("GET",f,!1);k.responseType="arraybuffer";k.send(null);return new Uint8Array(k.response)});Mb=async f=>{if(Ub(f))return new Promise((p,w)=>{var C=new XMLHttpRequest;C.open("GET",f,!0);C.responseType="arraybuffer";C.onload=()=>{200==C.status||0==C.status&&C.response?p(C.response):w(C.status)};C.onerror=w;C.send(null)});var k=await fetch(f,{credentials:"same-origin"});if(k.ok)return k.arrayBuffer();throw Error(k.status+
" : "+k.url);}}var Vb=console.log.bind(console),Wb=console.error.bind(console),Xb,Yb=!1,Ub=f=>f.startsWith("file://"),Zb,$b,ac,bc,cc,dc,ec,fc,gc,pc,qc=!1;function rc(){var f=sc.buffer;F.HEAP8=ac=new Int8Array(f);cc=new Int16Array(f);F.HEAPU8=bc=new Uint8Array(f);F.HEAPU16=dc=new Uint16Array(f);F.HEAP32=ec=new Int32Array(f);F.HEAPU32=fc=new Uint32Array(f);F.HEAPF32=gc=new Float32Array(f);pc=new Float64Array(f)}
function tc(f){F.onAbort?.(f);f="Aborted("+f+")";Wb(f);Yb=!0;f=new WebAssembly.RuntimeError(f+". Build with -sASSERTIONS for more info.");$b?.(f);throw f;}var uc;async function vc(f){if(!Xb)try{var k=await Mb(f);return new Uint8Array(k)}catch{}if(f==uc&&Xb)f=new Uint8Array(Xb);else if(Tb)f=Tb(f);else throw"both async and sync fetching of the wasm failed";return f}
async function wc(f,k){try{var p=await vc(f);return await WebAssembly.instantiate(p,k)}catch(w){Wb(`failed to asynchronously prepare wasm: ${w}`),tc(w)}}async function xc(f){var k=uc;if(!Xb&&!Ub(k))try{var p=fetch(k,{credentials:"same-origin"});return await WebAssembly.instantiateStreaming(p,f)}catch(w){Wb(`wasm streaming compile failed: ${w}`),Wb("falling back to ArrayBuffer instantiation")}return wc(k,f)}
var yc,zc,Ac=f=>{for(;0<f.length;)f.shift()(F)},Bc=[],Cc=[],Dc=()=>{var f=F.preRun.shift();Cc.push(f)},Fc=f=>Ec(f),Hc=()=>Gc(),Xc=globalThis.TextDecoder&&new TextDecoder,Yc=(f,k,p,w)=>{p=k+p;if(w)return p;for(;f[k]&&!(k>=p);)++k;return k},Zc=(f,k=0,p,w)=>{p=Yc(f,k,p,w);if(16<p-k&&f.buffer&&Xc)return Xc.decode(f.subarray(k,p));for(w="";k<p;){var C=f[k++];if(C&128){var D=f[k++]&63;if(192==(C&224))w+=String.fromCharCode((C&31)<<6|D);else{var I=f[k++]&63;C=224==(C&240)?(C&15)<<12|D<<6|I:(C&7)<<18|D<<
12|I<<6|f[k++]&63;65536>C?w+=String.fromCharCode(C):(C-=65536,w+=String.fromCharCode(55296|C>>10,56320|C&1023))}}else w+=String.fromCharCode(C)}return w},$c=(f,k)=>Object.defineProperty(k,"name",{value:f}),ad=[],bd=[0,1,,1,null,1,!0,1,!1,1],cd=class extends Error{constructor(f){super(f);this.name="BindingError"}},dd=f=>{if(!f)throw new cd(`Cannot use deleted val. handle = ${f}`);return bd[f]},ed=f=>{switch(f){case void 0:return 2;case null:return 4;case !0:return 6;case !1:return 8;default:const k=
ad.pop()||bd.length;bd[k]=f;bd[k+1]=1;return k}};class fd extends Error{}
var gd=f=>{for(var k="";;){var p=bc[f++];if(!p)return k;k+=String.fromCharCode(p)}},hd={},jd=(f,k)=>{if(void 0===k)throw new cd("ptr should not be undefined");for(;f.I;)k=f.Na(k),f=f.I;return k},kd={},nd=f=>{f=ld(f);var k=gd(f);md(f);return k},od=(f,k)=>{var p=kd[f];if(void 0===p)throw f=`${k} has unknown type ${nd(f)}`,new cd(f);return p},pd=()=>{},qd=!1,rd=f=>{if(!globalThis.FinalizationRegistry)return rd=k=>k,f;qd=new FinalizationRegistry(k=>{k=k.m;--k.count.value;0===k.count.value&&(k.J?k.T.$(k.J):
k.B.o.$(k.v))});rd=k=>{var p=k.m;p.J&&qd.register(k,{m:p},k);return k};pd=k=>{qd.unregister(k)};return rd(f)},sd={},td=f=>{for(;f.length;){var k=f.pop();f.pop()(k)}};function ud(f){return this.u(fc[f>>2])}
var vd={},wd={},xd=class extends Error{constructor(f){super(f);this.name="InternalError"}},zd=(f,k,p)=>{function w(E){E=p(E);if(E.length!==f.length)throw new xd("Mismatched type converter count");for(var L=0;L<f.length;++L)yd(f[L],E[L])}f.forEach(E=>wd[E]=k);var C=Array(k.length),D=[],I=0;for(let [E,L]of k.entries())kd.hasOwnProperty(L)?C[E]=kd[L]:(D.push(L),vd.hasOwnProperty(L)||(vd[L]=[]),vd[L].push(()=>{C[E]=kd[L];++I;I===D.length&&w(C)}));0===D.length&&w(C)};
function Ld(f,k,p={}){var w=k.name;if(!f)throw new cd(`type "${w}" must have a positive integer typeid pointer`);if(kd.hasOwnProperty(f)){if(p.Wd)return;throw new cd(`Cannot register type '${w}' twice`);}kd[f]=k;delete wd[f];vd.hasOwnProperty(f)&&(k=vd[f],delete vd[f],k.forEach(C=>C()))}function yd(f,k,p={}){return Ld(f,k,p)}var Md=f=>{throw new cd(f.m.B.o.name+" instance already deleted");},Nd=[];function Od(){}
var Pd={},Qd=(f,k,p)=>{if(void 0===f[k].G){var w=f[k];f[k]=function(...C){if(!f[k].G.hasOwnProperty(C.length))throw new cd(`Function '${p}' called with an invalid number of arguments (${C.length}) - expects one of (${f[k].G})!`);return f[k].G[C.length].apply(this,C)};f[k].G=[];f[k].G[w.ba]=w}},Rd=(f,k,p)=>{if(F.hasOwnProperty(f)){if(void 0===p||void 0!==F[f].G&&void 0!==F[f].G[p])throw new cd(`Cannot register public name '${f}' twice`);Qd(F,f,f);if(F[f].G.hasOwnProperty(p))throw new cd(`Cannot register multiple overloads of a function with the same number of arguments (${p})!`);
F[f].G[p]=k}else F[f]=k,F[f].ba=p},Sd=f=>{f=f.replace(/[^a-zA-Z0-9_]/g,"$");var k=f.charCodeAt(0);return 48<=k&&57>=k?`_${f}`:f};function Td(f,k,p,w,C,D,I,E){this.name=f;this.constructor=k;this.Y=p;this.$=w;this.I=C;this.Md=D;this.Na=I;this.Ed=E;this.Bc=[]}
var Ud=(f,k,p)=>{for(;k!==p;){if(!k.Na)throw new cd(`Expected null or instance of ${p.name}, got an instance of ${k.name}`);f=k.Na(f);k=k.I}return f},Vd=f=>{if(null===f)return"null";var k=typeof f;return"object"===k||"array"===k||"function"===k?f.toString():""+f};
function Wd(f,k){if(null===k){if(this.Eb)throw new cd(`null is not a valid ${this.name}`);return 0}if(!k.m)throw new cd(`Cannot pass "${Vd(k)}" as a ${this.name}`);if(!k.m.v)throw new cd(`Cannot pass deleted object as a pointer of type ${this.name}`);return Ud(k.m.v,k.m.B.o,this.o)}
function Xd(f,k){if(null===k){if(this.Eb)throw new cd(`null is not a valid ${this.name}`);if(this.bb){var p=this.Nb();null!==f&&f.push(this.$,p);return p}return 0}if(!k||!k.m)throw new cd(`Cannot pass "${Vd(k)}" as a ${this.name}`);if(!k.m.v)throw new cd(`Cannot pass deleted object as a pointer of type ${this.name}`);if(!this.ab&&k.m.B.ab)throw new cd(`Cannot convert argument of type ${k.m.T?k.m.T.name:k.m.B.name} to parameter type ${this.name}`);p=Ud(k.m.v,k.m.B.o,this.o);if(this.bb){if(void 0===
k.m.J)throw new cd("Passing raw pointer to smart pointer is illegal");switch(this.Om){case 0:if(k.m.T===this)p=k.m.J;else throw new cd(`Cannot convert argument of type ${k.m.T?k.m.T.name:k.m.B.name} to parameter type ${this.name}`);break;case 1:p=k.m.J;break;case 2:if(k.m.T===this)p=k.m.J;else{var w=k.clone();p=this.ne(p,ed(()=>w["delete"]()));null!==f&&f.push(this.$,p)}break;default:throw new cd("Unsupported sharing policy");}}return p}
function Yd(f,k){if(null===k){if(this.Eb)throw new cd(`null is not a valid ${this.name}`);return 0}if(!k.m)throw new cd(`Cannot pass "${Vd(k)}" as a ${this.name}`);if(!k.m.v)throw new cd(`Cannot pass deleted object as a pointer of type ${this.name}`);if(k.m.B.ab)throw new cd(`Cannot convert argument of type ${k.m.B.name} to parameter type ${this.name}`);return Ud(k.m.v,k.m.B.o,this.o)}
var Zd=(f,k,p)=>{if(k===p)return f;if(void 0===p.I)return null;f=Zd(f,k,p.I);return null===f?null:p.Ed(f)},$d=(f,k)=>{k=jd(f,k);return hd[k]},ae=(f,k)=>{if(!k.B||!k.v)throw new xd("makeClassHandle requires ptr and ptrType");if(!!k.T!==!!k.J)throw new xd("Both smartPtrType and smartPtr must be specified");k.count={value:1};return rd(Object.create(f,{m:{value:k,writable:!0}}))};
function be(f,k,p,w,C,D,I,E,L,R,X){this.name=f;this.o=k;this.Eb=p;this.ab=w;this.bb=C;this.ie=D;this.Om=I;this.Dc=E;this.Nb=L;this.ne=R;this.$=X;C||void 0!==k.I?this.H=Xd:(this.H=w?Wd:Yd,this.N=null)}
var ce=(f,k,p)=>{if(!F.hasOwnProperty(f))throw new xd("Replacing nonexistent public symbol");void 0!==F[f].G&&void 0!==p?F[f].G[p]=k:(F[f]=k,F[f].ba=p)},de={},fe=(f,k,p=[])=>{f.includes("j")?(f=f.replace(/p/g,"i"),k=(0,de[f])(k,...p)):k=ee.get(k)(...p);return k},ge=(f,k)=>(...p)=>fe(f,k,p),he=(f,k)=>{f=gd(f);var p=f.includes("j")?ge(f,k):ee.get(k);if("function"!=typeof p)throw new cd(`unknown function pointer with signature ${f}: ${k}`);return p};class ie extends Error{}
var je=(f,k)=>{function p(D){C[D]||kd[D]||(wd[D]?wd[D].forEach(p):(w.push(D),C[D]=!0))}var w=[],C={};k.forEach(p);throw new ie(`${f}: `+w.map(nd).join([", "]));};function ke(f){for(var k=1;k<f.length;++k)if(null!==f[k]&&void 0===f[k].N)return!0;return!1}
function le(f,k,p,w,C){var D=k.length;if(2>D)throw new cd("argTypes array size mismatch! Must at least get return value and 'this' types!");var I=null!==k[1]&&null!==p,E=ke(k),L=!k[0].Yd,R=D-2,X=Array(R),Z=[],W=[];return $c(f,function(...pa){W.length=0;Z.length=I?2:1;Z[0]=C;if(I){var ea=k[1].H(W,this);Z[1]=ea}for(var ya=0;ya<R;++ya)X[ya]=k[ya+2].H(W,pa[ya]),Z.push(X[ya]);pa=w(...Z);if(E)td(W);else for(ya=I?1:2;ya<k.length;ya++){var Ja=1===ya?ea:X[ya-2];null!==k[ya].N&&k[ya].N(Ja)}ea=L?k[0].u(pa):
void 0;return ea})}
var me=(f,k)=>{for(var p=[],w=0;w<f;w++)p.push(fc[k+4*w>>2]);return p},ne=f=>{f=f.trim();const k=f.indexOf("(");return-1===k?f:f.slice(0,k)},oe=(f,k,p)=>{if(!(f instanceof Object))throw new cd(`${p} with invalid "this": ${f}`);if(!(f instanceof k.o.constructor))throw new cd(`${p} incompatible with "this" of type ${f.constructor.name}`);if(!f.m.v)throw new cd(`cannot call emscripten binding method ${p} on deleted object`);return Ud(f.m.v,f.m.B.o,k.o)},pe=f=>{9<f&&0===--bd[f+1]&&(bd[f]=void 0,ad.push(f))},
qe={name:"emscripten::val",u:f=>{var k=dd(f);pe(f);return k},H:(f,k)=>ed(k),S:ud,N:null},re=(f,k,p)=>{switch(k){case 1:return p?function(w){return this.u(ac[w])}:function(w){return this.u(bc[w])};case 2:return p?function(w){return this.u(cc[w>>1])}:function(w){return this.u(dc[w>>1])};case 4:return p?function(w){return this.u(ec[w>>2])}:function(w){return this.u(fc[w>>2])};default:throw new TypeError(`invalid integer width (${k}): ${f}`);}},se=(f,k)=>{switch(k){case 4:return function(p){return this.u(gc[p>>
2])};case 8:return function(p){return this.u(pc[p>>3])};default:throw new TypeError(`invalid float width (${k}): ${f}`);}},te=(f,k,p)=>{switch(k){case 1:return p?w=>ac[w]:w=>bc[w];case 2:return p?w=>cc[w>>1]:w=>dc[w>>1];case 4:return p?w=>ec[w>>2]:w=>fc[w>>2];default:throw new TypeError(`invalid integer width (${k}): ${f}`);}},ue=(f,k,p)=>{var w=bc;if(!(0<p))return 0;var C=k;p=k+p-1;for(var D=0;D<f.length;++D){var I=f.codePointAt(D);if(127>=I){if(k>=p)break;w[k++]=I}else if(2047>=I){if(k+1>=p)break;
w[k++]=192|I>>6;w[k++]=128|I&63}else if(65535>=I){if(k+2>=p)break;w[k++]=224|I>>12;w[k++]=128|I>>6&63;w[k++]=128|I&63}else{if(k+3>=p)break;w[k++]=240|I>>18;w[k++]=128|I>>12&63;w[k++]=128|I>>6&63;w[k++]=128|I&63;D++}}w[k]=0;return k-C},ve=f=>{for(var k=0,p=0;p<f.length;++p){var w=f.charCodeAt(p);127>=w?k++:2047>=w?k+=2:55296<=w&&57343>=w?(k+=4,++p):k+=3}return k},we=globalThis.TextDecoder?new TextDecoder("utf-16le"):void 0,xe=(f,k,p)=>{f>>=1;k=Yc(dc,f,k/2,p);if(16<k-f&&we)return we.decode(dc.subarray(f,
k));for(p="";f<k;++f)p+=String.fromCharCode(dc[f]);return p},ye=(f,k,p)=>{p??=2147483647;if(2>p)return 0;p-=2;var w=k;p=p<2*f.length?p/2:f.length;for(var C=0;C<p;++C)cc[k>>1]=f.charCodeAt(C),k+=2;cc[k>>1]=0;return k-w},ze=f=>2*f.length,Ae=(f,k,p)=>{var w="";f>>=2;for(var C=0;!(C>=k/4);C++){var D=fc[f+C];if(!D&&!p)break;w+=String.fromCodePoint(D)}return w},Be=(f,k,p)=>{p??=2147483647;if(4>p)return 0;var w=k;p=w+p-4;for(var C=0;C<f.length;++C){var D=f.codePointAt(C);65535<D&&C++;ec[k>>2]=D;k+=4;if(k+
4>p)break}ec[k>>2]=0;return k-w},Ce=f=>{for(var k=0,p=0;p<f.length;++p)65535<f.codePointAt(p)&&p++,k+=4;return k},De=[],Ee=f=>{var k=De.length;De.push(f);return k},Fe=(f,k)=>{for(var p=Array(f),w=0;w<f;++w)p[w]=od(fc[k+4*w>>2],`parameter ${w}`);return p},Ge={},He=f=>{var k=Ge[f];return void 0===k?gd(f):k},Ie=[0,31,60,91,121,152,182,213,244,274,305,335],Je=[0,31,59,90,120,151,181,212,243,273,304,334],Ke=[],Le=f=>{f.Vm=f.getExtension("WEBGL_draw_instanced_base_vertex_base_instance")},Me=f=>{f.Zm=f.getExtension("WEBGL_multi_draw_instanced_base_vertex_base_instance")},
Q,Ne=f=>{var k="EXT_color_buffer_float EXT_conservative_depth EXT_disjoint_timer_query_webgl2 EXT_texture_norm16 NV_shader_noperspective_interpolation WEBGL_clip_cull_distance EXT_clip_control EXT_color_buffer_half_float EXT_depth_clamp EXT_float_blend EXT_polygon_offset_clamp EXT_texture_compression_bptc EXT_texture_compression_rgtc EXT_texture_filter_anisotropic KHR_parallel_shader_compile OES_texture_float_linear WEBGL_blend_func_extended WEBGL_compressed_texture_astc WEBGL_compressed_texture_etc WEBGL_compressed_texture_etc1 WEBGL_compressed_texture_s3tc WEBGL_compressed_texture_s3tc_srgb WEBGL_debug_renderer_info WEBGL_debug_shaders WEBGL_lose_context WEBGL_multi_draw WEBGL_polygon_mode".split(" ");
return(f.getSupportedExtensions()||[]).filter(p=>k.includes(p))},Oe=1,Pe=[],Qe=[],Re=[],Se=[],Te=[],Ue=[],Ze=[],$e=[],af=[],bf=[],cf={},df=4,ef=0,ff=f=>{for(var k=Oe++,p=f.length;p<k;p++)f[p]=null;return k},hf=(f,k,p,w)=>{for(var C=0;C<f;C++){var D=Q[p](),I=D&&ff(w);D?(D.name=I,w[I]=D):gf||=1282;ec[k+4*C>>2]=I}},tb=(f,k)=>{var p=ff($e),w={handle:p,attributes:k,version:k.Ym,K:f};f.canvas&&(f.canvas.bd=w);$e[p]=w;if("undefined"==typeof k.Fd||k.Fd)if((f=w)||(f=jf),!f.Xd){f.Xd=!0;k=f.K;k.ce=k.getExtension("WEBGL_multi_draw");
k.Id=k.getExtension("EXT_polygon_offset_clamp");k.Hd=k.getExtension("EXT_clip_control");k.Sm=k.getExtension("WEBGL_polygon_mode");Le(k);Me(k);2<=f.version&&(k.mc=k.getExtension("EXT_disjoint_timer_query_webgl2"));if(2>f.version||!k.mc)k.mc=k.getExtension("EXT_disjoint_timer_query");for(var C of Ne(k))C.includes("lose_context")||C.includes("debug")||k.getExtension(C)}return p},ub=f=>{jf=$e[f];F.ctx=Q=jf?.K;return!(f&&!Q)},vb=f=>{jf===$e[f]&&(jf=null);"object"==typeof JSEvents&&JSEvents.bn($e[f].K.canvas);
$e[f]?.K.canvas&&($e[f].K.canvas.bd=void 0);$e[f]=null},gf,jf,kf={},mf=()=>{if(!lf){var f={USER:"web_user",LOGNAME:"web_user",PATH:"/",PWD:"/",HOME:"/home/web_user",LANG:(globalThis.navigator?.language??"C").replace("-","_")+".UTF-8",_:Kb||"./this.program"},k;for(k in kf)void 0===kf[k]?delete f[k]:f[k]=kf[k];var p=[];for(k in f)p.push(`${k}=${f[k]}`);lf=p}return lf},lf,nf=[null,[],[]],of=[],pf=()=>{var f=Ne(Q);return f=f.concat(f.map(k=>"GL_"+k))},qf=(f,k)=>{if(k){var p=void 0;switch(f){case 36346:p=
1;break;case 36344:return;case 34814:case 36345:p=0;break;case 34466:var w=Q.getParameter(34467);p=w?w.length:0;break;case 33309:if(2>jf.version){gf||=1282;return}p=pf().length;break;case 33307:case 33308:if(2>jf.version){gf||=1280;return}p=33307==f?3:0}if(void 0===p)switch(w=Q.getParameter(f),typeof w){case "number":p=w;break;case "boolean":p=w?1:0;break;case "string":gf||=1280;return;case "object":if(null===w)switch(f){case 34964:case 35725:case 34965:case 36006:case 36007:case 32873:case 34229:case 36662:case 36663:case 35053:case 35055:case 36010:case 35097:case 35869:case 32874:case 36389:case 35983:case 35368:case 34068:p=
0;break;default:gf||=1280;return}else{if(w instanceof Float32Array||w instanceof Uint32Array||w instanceof Int32Array||w instanceof Array){for(f=0;f<w.length;++f)ec[k+4*f>>2]=w[f];return}try{p=w.name|0}catch(C){gf||=1280;Wb(`GL_INVALID_ENUM in glGet${0}v: Unknown object returned from WebGL getParameter(${f})! (error: ${C})`);return}}break;default:gf||=1280;Wb(`GL_INVALID_ENUM in glGet${0}v: Native code calling glGet${0}v(${f}) and it returns ${w} of type ${typeof w}!`);return}ec[k>>2]=p}else gf||=
1281},sf=f=>{var k=ve(f)+1,p=rf(k);p&&ue(f,p,k);return p},tf=f=>"]"==f.slice(-1)&&f.lastIndexOf("["),uf=f=>{f-=5120;return 0==f?ac:1==f?bc:2==f?cc:4==f?ec:6==f?gc:5==f||28922==f||28520==f||30779==f||30782==f?fc:dc},vf=(f,k,p,w,C)=>{f=uf(f);k=w*((ef||p)*({5:3,6:4,8:2,29502:3,29504:4,26917:2,26918:2,29846:3,29847:4}[k-6402]||1)*f.BYTES_PER_ELEMENT+df-1&-df);return f.subarray(C>>>31-Math.clz32(f.BYTES_PER_ELEMENT),C+k>>>31-Math.clz32(f.BYTES_PER_ELEMENT))},xf=f=>wf(f);
(()=>{let f=Od.prototype;Object.assign(f,{isAliasOf:function(p){if(!(this instanceof Od&&p instanceof Od))return!1;var w=this.m.B.o,C=this.m.v;p.m=p.m;var D=p.m.B.o;for(p=p.m.v;w.I;)C=w.Na(C),w=w.I;for(;D.I;)p=D.Na(p),D=D.I;return w===D&&C===p},clone:function(){this.m.v||Md(this);if(this.m.xa)return this.m.count.value+=1,this;var p=rd,w=Object,C=w.create,D=Object.getPrototypeOf(this),I=this.m;p=p(C.call(w,D,{m:{value:{count:I.count,Ea:I.Ea,xa:I.xa,v:I.v,B:I.B,J:I.J,T:I.T}}}));p.m.count.value+=1;p.m.Ea=
!1;return p},["delete"](){this.m.v||Md(this);if(this.m.Ea&&!this.m.xa)throw new cd("Object already scheduled for deletion");pd(this);var p=this.m;--p.count.value;0===p.count.value&&(p.J?p.T.$(p.J):p.B.o.$(p.v));this.m.xa||(this.m.J=void 0,this.m.v=void 0)},isDeleted:function(){return!this.m.v},deleteLater:function(){this.m.v||Md(this);if(this.m.Ea&&!this.m.xa)throw new cd("Object already scheduled for deletion");Nd.push(this);this.m.Ea=!0;return this}});const k=Symbol.dispose;k&&(f[k]=f["delete"])})();
Object.assign(be.prototype,{Nd(f){this.Dc&&(f=this.Dc(f));return f},lc(f){this.$?.(f)},S:ud,u:function(f){function k(){return this.bb?ae(this.o.Y,{B:this.ie,v:p,T:this,J:f}):ae(this.o.Y,{B:this,v:f})}var p=this.Nd(f);if(!p)return this.lc(f),null;var w=$d(this.o,p);if(void 0!==w){if(0===w.m.count.value)return w.m.v=p,w.m.J=f,w.clone();w=w.clone();this.lc(f);return w}w=this.o.Md(p);w=Pd[w];if(!w)return k.call(this);w=this.ab?w.zd:w.pointerType;var C=Zd(p,this.o,w.o);return null===C?k.call(this):this.bb?
ae(w.o.Y,{B:w,v:C,T:this,J:f}):ae(w.o.Y,{B:w,v:C})}});for(let f=0;32>f;++f)of.push(Array(f));F.print&&(Vb=F.print);F.printErr&&(Wb=F.printErr);F.wasmBinary&&(Xb=F.wasmBinary);F.thisProgram&&(Kb=F.thisProgram);if(F.preInit)for("function"==typeof F.preInit&&(F.preInit=[F.preInit]);0<F.preInit.length;)F.preInit.shift()();
var Bf={352377:()=>{F.onAssetChange&&F.onAssetChange()},352435:(f,k,p,w,C)=>{if("undefined"===typeof window||void 0===(window.AudioContext||window.webkitAudioContext))return 0;if("undefined"===typeof window.miniaudio){window.miniaudio={referenceCount:0};window.miniaudio.device_type={};window.miniaudio.device_type.playback=f;window.miniaudio.device_type.capture=k;window.miniaudio.device_type.duplex=p;window.miniaudio.device_state={};window.miniaudio.device_state.stopped=w;window.miniaudio.device_state.started=
C;let D=window.miniaudio;D.devices=[];D.track_device=function(I){for(var E=0;E<D.devices.length;++E)if(null==D.devices[E])return D.devices[E]=I,E;D.devices.push(I);return D.devices.length-1};D.untrack_device_by_index=function(I){for(D.devices[I]=null;0<D.devices.length;)if(null==D.devices[D.devices.length-1])D.devices.pop();else break};D.untrack_device=function(I){for(var E=0;E<D.devices.length;++E)if(D.devices[E]==I)return D.untrack_device_by_index(E)};D.get_device_by_index=function(I){return D.devices[I]};
D.unlock_event_types=["touchend","click"];D.unlock=function(){for(var I=0;I<D.devices.length;++I){var E=D.devices[I];null!=E&&null!=E.U&&E.state===D.device_state.started&&E.U.resume().then(()=>{yf(E.zc)},L=>{console.error("Failed to resume audiocontext",L)})}D.unlock_event_types.map(function(L){document.removeEventListener(L,D.unlock,!0)})};D.unlock_event_types.map(function(I){document.addEventListener(I,D.unlock,!0)})}window.miniaudio.referenceCount+=1;return 1},354613:()=>{"undefined"!==typeof window.miniaudio&&
(window.miniaudio.unlock_event_types.map(function(f){document.removeEventListener(f,window.miniaudio.unlock,!0)}),--window.miniaudio.referenceCount,0===window.miniaudio.referenceCount&&delete window.miniaudio)},354917:()=>void 0!==navigator.mediaDevices&&void 0!==navigator.mediaDevices.getUserMedia,355021:()=>{try{var f=new (window.AudioContext||window.webkitAudioContext),k=f.sampleRate;f.close();return k}catch(p){return 0}},355192:(f,k,p,w,C,D)=>{if("undefined"===typeof window.miniaudio)return-1;
var I={},E={};f==window.miniaudio.device_type.playback&&0!=p&&(E.sampleRate=p);I.U=new (window.AudioContext||window.webkitAudioContext)(E);I.U.suspend();I.state=window.miniaudio.device_state.stopped;p=0;f!=window.miniaudio.device_type.playback&&(p=k);I.ea=I.U.createScriptProcessor(w,p,k);I.ea.onaudioprocess=function(L){if(null==I.Ha||0==I.Ha.length||I.Ha.buffer!==gc.buffer)I.Ha=new Float32Array(gc.buffer,Number(C),w*k);if(f==window.miniaudio.device_type.capture||f==window.miniaudio.device_type.duplex){for(var R=
0;R<k;R+=1)for(var X=L.inputBuffer.getChannelData(R),Z=I.Ha,W=0;W<w;W+=1)Z[W*k+R]=X[W];zf(D,w,C)}if(f==window.miniaudio.device_type.playback||f==window.miniaudio.device_type.duplex)for(Af(D,w,C),R=0;R<L.outputBuffer.numberOfChannels;++R)for(X=L.outputBuffer.getChannelData(R),Z=I.Ha,W=0;W<w;W+=1)X[W]=Z[W*k+R];else for(R=0;R<L.outputBuffer.numberOfChannels;++R)L.outputBuffer.getChannelData(R).fill(0)};f!=window.miniaudio.device_type.capture&&f!=window.miniaudio.device_type.duplex||navigator.mediaDevices.getUserMedia({audio:!0,
video:!1}).then(function(L){I.lb=I.U.createMediaStreamSource(L);I.lb.connect(I.ea);I.ea.connect(I.U.destination)}).catch(function(L){console.log("Failed to get user media: "+L)});f==window.miniaudio.device_type.playback&&I.ea.connect(I.U.destination);I.zc=D;return window.miniaudio.track_device(I)},358136:f=>window.miniaudio.get_device_by_index(f).U.sampleRate,358209:f=>{f=window.miniaudio.get_device_by_index(f);void 0!==f.ea&&(f.ea.onaudioprocess=function(){},f.ea.disconnect(),f.ea=void 0);void 0!==
f.lb&&(f.lb.disconnect(),f.lb=void 0);f.U.close();f.U=void 0;f.zc=void 0},358609:f=>{window.miniaudio.untrack_device_by_index(f)},358659:f=>{f=window.miniaudio.get_device_by_index(f);f.U.resume();f.state=window.miniaudio.device_state.started},358798:f=>{f=window.miniaudio.get_device_by_index(f);f.U.suspend();f.state=window.miniaudio.device_state.stopped}},md,rf,ld,Cf,Df,Ef,Ff,Gf,Hf,If,Jf,Kf,Lf,Mf,yf,zf,Af,Nf,Of,Ec,wf,Gc,sc,ee,Qf={__syscall_fcntl64:function(){return 0},__syscall_ioctl:function(){return 0},
__syscall_openat:function(){},_abort_js:()=>tc(""),_embind_create_inheriting_constructor:(f,k,p)=>{f=gd(f);k=od(k,"wrapper");p=dd(p);var w=k.o,C=w.Y,D=w.I.Y,I=w.I.constructor;f=$c(f,function(...E){for(var L of w.I.Bc)if(this[L]===D[L])throw new fd(`Pure virtual function ${L} must be implemented in JavaScript`);Object.defineProperty(this,"__parent",{value:C});this.__construct(...E)});C.__construct=function(...E){if(this===C)throw new cd("Pass correct 'this' to __construct");E=I.implement(this,...E);
pd(E);var L=E.m;E.notifyOnDestruction();L.xa=!0;Object.defineProperties(this,{m:{value:L}});rd(this);E=L.v;E=jd(w,E);if(hd.hasOwnProperty(E))throw new cd(`Tried to register registered instance: ${E}`);hd[E]=this};C.__destruct=function(){if(this===C)throw new cd("Pass correct 'this' to __destruct");pd(this);var E=this.m.v;E=jd(w,E);if(hd.hasOwnProperty(E))delete hd[E];else throw new cd(`Tried to unregister unregistered instance: ${E}`);};f.prototype=Object.create(C);Object.assign(f.prototype,p);return ed(f)},
_embind_finalize_value_object:f=>{var k=sd[f];delete sd[f];var p=k.Nb,w=k.$,C=k.pc,D=C.map(I=>I.Qd).concat(C.map(I=>I.Mm));zd([f],D,I=>{var E={},L,R;for([L,R]of C.entries()){const X=I[L],Z=R.Od,W=R.Pd,pa=I[L+C.length],ea=R.Lm,ya=R.Nm;E[R.Jd]={read:Ja=>X.u(Z(W,Ja)),write:(Ja,Qa)=>{var Ea=[];ea(ya,Ja,pa.H(Ea,Qa));td(Ea)},optional:X.optional}}return[{name:k.name,u:X=>{var Z={},W;for(W in E)Z[W]=E[W].read(X);w(X);return Z},H:(X,Z)=>{for(var W in E)if(!(W in Z||E[W].optional))throw new TypeError(`Missing field: "${W}"`);
var pa=p();for(W in E)E[W].write(pa,Z[W]);null!==X&&X.push(w,pa);return pa},S:ud,N:w}]})},_embind_register_bigint:()=>{},_embind_register_bool:(f,k,p,w)=>{k=gd(k);yd(f,{name:k,u:function(C){return!!C},H:function(C,D){return D?p:w},S:function(C){return this.u(bc[C])},N:null})},_embind_register_class:(f,k,p,w,C,D,I,E,L,R,X,Z,W)=>{X=gd(X);D=he(C,D);E&&=he(I,E);R&&=he(L,R);W=he(Z,W);var pa=Sd(X);Rd(pa,function(){je(`Cannot construct ${X} due to unbound types`,[w])});zd([f,k,p],w?[w]:[],ea=>{ea=ea[0];
if(w){var ya=ea.o;var Ja=ya.Y}else Ja=Od.prototype;ea=$c(X,function(...ab){if(Object.getPrototypeOf(this)!==Qa)throw new cd(`Use 'new' to construct ${X}`);if(void 0===Ea.ga)throw new cd(`${X} has no accessible constructor`);var Ha=Ea.ga[ab.length];if(void 0===Ha)throw new cd(`Tried to invoke ctor of ${X} with invalid number of parameters (${ab.length}) - expected (${Object.keys(Ea.ga).toString()}) parameters instead!`);return Ha.apply(this,ab)});var Qa=Object.create(Ja,{constructor:{value:ea}});ea.prototype=
Qa;var Ea=new Td(X,ea,Qa,W,ya,D,E,R);if(Ea.I){var Oa;(Oa=Ea.I).Pa??(Oa.Pa=[]);Ea.I.Pa.push(Ea)}ya=new be(X,Ea,!0,!1,!1);Oa=new be(X+"*",Ea,!1,!1,!1);Ja=new be(X+" const*",Ea,!1,!0,!1);Pd[f]={pointerType:Oa,zd:Ja};ce(pa,ea);return[ya,Oa,Ja]})},_embind_register_class_class_function:(f,k,p,w,C,D,I)=>{var E=me(p,w);k=gd(k);k=ne(k);D=he(C,D);zd([],[f],L=>{function R(){je(`Cannot call ${X} due to unbound types`,E)}L=L[0];var X=`${L.name}.${k}`;k.startsWith("@@")&&(k=Symbol[k.substring(2)]);var Z=L.o.constructor;
void 0===Z[k]?(R.ba=p-1,Z[k]=R):(Qd(Z,k,X),Z[k].G[p-1]=R);zd([],E,W=>{W=le(X,[W[0],null].concat(W.slice(1)),null,D,I);void 0===Z[k].G?(W.ba=p-1,Z[k]=W):Z[k].G[p-1]=W;if(L.o.Pa)for(const pa of L.o.Pa)pa.constructor.hasOwnProperty(k)||(pa.constructor[k]=W);return[]});return[]})},_embind_register_class_class_property:(f,k,p,w,C,D,I,E)=>{k=gd(k);D=he(C,D);zd([],[f],L=>{L=L[0];var R=`${L.name}.${k}`,X={get(){je(`Cannot access ${R} due to unbound types`,[p])},enumerable:!0,configurable:!0};X.set=E?()=>
{je(`Cannot access ${R} due to unbound types`,[p])}:()=>{throw new cd(`${R} is a read-only property`);};Object.defineProperty(L.o.constructor,k,X);zd([],[p],Z=>{Z=Z[0];var W={get(){return Z.u(D(w))},enumerable:!0};E&&(E=he(I,E),W.set=pa=>{var ea=[];E(w,Z.H(ea,pa));td(ea)});Object.defineProperty(L.o.constructor,k,W);return[]});return[]})},_embind_register_class_constructor:(f,k,p,w,C,D)=>{var I=me(k,p);C=he(w,C);zd([],[f],E=>{E=E[0];var L=`constructor ${E.name}`;void 0===E.o.ga&&(E.o.ga=[]);if(void 0!==
E.o.ga[k-1])throw new cd(`Cannot register multiple constructors with identical number of parameters (${k-1}) for class '${E.name}'! Overload resolution is currently only performed using the parameter count, not actual type info!`);E.o.ga[k-1]=()=>{je(`Cannot construct ${E.name} due to unbound types`,I)};zd([],I,R=>{R.splice(1,0,null);E.o.ga[k-1]=le(L,R,null,C,D);return[]});return[]})},_embind_register_class_function:(f,k,p,w,C,D,I,E)=>{var L=me(p,w);k=gd(k);k=ne(k);D=he(C,D);zd([],[f],R=>{function X(){je(`Cannot call ${Z} due to unbound types`,
L)}R=R[0];var Z=`${R.name}.${k}`;k.startsWith("@@")&&(k=Symbol[k.substring(2)]);E&&R.o.Bc.push(k);var W=R.o.Y,pa=W[k];void 0===pa||void 0===pa.G&&pa.className!==R.name&&pa.ba===p-2?(X.ba=p-2,X.className=R.name,W[k]=X):(Qd(W,k,Z),W[k].G[p-2]=X);zd([],L,ea=>{ea=le(Z,ea,R,D,I);void 0===W[k].G?(ea.ba=p-2,W[k]=ea):W[k].G[p-2]=ea;return[]});return[]})},_embind_register_class_property:(f,k,p,w,C,D,I,E,L,R)=>{k=gd(k);C=he(w,C);zd([],[f],X=>{X=X[0];var Z=`${X.name}.${k}`,W={get(){je(`Cannot access ${Z} due to unbound types`,
[p,I])},enumerable:!0,configurable:!0};W.set=L?()=>je(`Cannot access ${Z} due to unbound types`,[p,I]):()=>{throw new cd(Z+" is a read-only property");};Object.defineProperty(X.o.Y,k,W);zd([],L?[p,I]:[p],pa=>{var ea=pa[0],ya={get(){var Qa=oe(this,X,Z+" getter");return ea.u(C(D,Qa))},enumerable:!0};if(L){L=he(E,L);var Ja=pa[1];ya.set=function(Qa){var Ea=oe(this,X,Z+" setter"),Oa=[];L(R,Ea,Ja.H(Oa,Qa));td(Oa)}}Object.defineProperty(X.o.Y,k,ya);return[]});return[]})},_embind_register_emval:f=>yd(f,qe),
_embind_register_enum:(f,k,p,w,C)=>{k=gd(k);C=0===C?"object":1===C?"number":"string";switch(C){case "object":function I(){}I.values={};yd(f,{name:k,constructor:I,valueType:C,u:function(E){return this.constructor.values[E]},H:(E,L)=>L.value,S:re(k,p,w),N:null});Rd(k,I);break;case "number":var D={};yd(f,{name:k,Gb:D,valueType:C,u:E=>E,H:(E,L)=>L,S:re(k,p,w),N:null});Rd(k,D);delete F[k].ba;break;case "string":D={},yd(f,{name:k,Rc:{},Gc:{},Gb:D,valueType:C,u:function(E){return this.Gc[E]},H:function(E,
L){return this.Rc[L]},S:re(k,p,w),N:null}),Rd(k,D),delete F[k].ba}},_embind_register_enum_value:(f,k,p)=>{var w=od(f,"enum");k=gd(k);switch(w.valueType){case "object":f=w.constructor;w=Object.create(w.constructor.prototype,{value:{value:p},constructor:{value:$c(`${w.name}_${k}`,function(){})}});f.values[p]=w;f[k]=w;break;case "number":w.Gb[k]=p;break;case "string":w.Rc[k]=p,w.Gc[p]=k,w.Gb[k]=k}},_embind_register_float:(f,k,p)=>{k=gd(k);yd(f,{name:k,u:w=>w,H:(w,C)=>C,S:se(k,p),N:null})},_embind_register_function:(f,
k,p,w,C,D)=>{var I=me(k,p);f=gd(f);f=ne(f);C=he(w,C);Rd(f,function(){je(`Cannot call ${f} due to unbound types`,I)},k-1);zd([],I,E=>{ce(f,le(f,[E[0],null].concat(E.slice(1)),null,C,D),k-1);return[]})},_embind_register_integer:(f,k,p,w,C)=>{k=gd(k);let D=E=>E;if(0===w){var I=32-8*p;D=E=>E<<I>>>I;C=D(C)}yd(f,{name:k,u:D,H:(E,L)=>L,S:te(k,p,0!==w),N:null})},_embind_register_memory_view:(f,k,p)=>{function w(D){return new C(ac.buffer,fc[D+4>>2],fc[D>>2])}var C=[Int8Array,Uint8Array,Int16Array,Uint16Array,
Int32Array,Uint32Array,Float32Array,Float64Array][k];p=gd(p);yd(f,{name:p,u:w,S:w},{Wd:!0})},_embind_register_std_string:(f,k)=>{k=gd(k);yd(f,{name:k,u(p){var w=(w=p+4)?Zc(bc,w,fc[p>>2],!0):"";md(p);return w},H(p,w){w instanceof ArrayBuffer&&(w=new Uint8Array(w));var C="string"==typeof w;if(!(C||ArrayBuffer.isView(w)&&1==w.BYTES_PER_ELEMENT))throw new cd("Cannot pass non-string to std::string");var D=C?ve(w):w.length;var I=rf(4+D+1),E=I+4;fc[I>>2]=D;C?ue(w,E,D+1):bc.set(w,E);null!==p&&p.push(md,I);
return I},S:ud,N(p){md(p)}})},_embind_register_std_wstring:(f,k,p)=>{p=gd(p);if(2===k){var w=xe;var C=ye;var D=ze}else w=Ae,C=Be,D=Ce;yd(f,{name:p,u:I=>{var E=w(I+4,fc[I>>2]*k,!0);md(I);return E},H:(I,E)=>{if("string"!=typeof E)throw new cd(`Cannot pass non-string to C++ string type ${p}`);var L=D(E),R=rf(4+L+k);fc[R>>2]=L/k;C(E,R+4,L+k);null!==I&&I.push(md,R);return R},S:ud,N(I){md(I)}})},_embind_register_value_object:(f,k,p,w,C,D)=>{sd[f]={name:gd(k),Nb:he(p,w),$:he(C,D),pc:[]}},_embind_register_value_object_field:(f,
k,p,w,C,D,I,E,L,R)=>{sd[f].pc.push({Jd:gd(k),Qd:p,Od:he(w,C),Pd:D,Mm:I,Lm:he(E,L),Nm:R})},_embind_register_void:(f,k)=>{k=gd(k);yd(f,{Yd:!0,name:k,u:()=>{},H:()=>{}})},_emscripten_throw_longjmp:()=>{throw Infinity;},_emval_create_invoker:(f,k,p)=>{var [w,...C]=Fe(f,k),D=w.H.bind(w),I=C.map(L=>L.S.bind(L));f--;var E=Array(f);k=`methodCaller<(${C.map(L=>L.name)}) => ${w.name}>`;return Ee($c(k,(L,R,X,Z)=>{for(var W=0,pa=0;pa<f;++pa)E[pa]=I[pa](Z+W),W+=8;switch(p){case 0:var ea=dd(L).apply(null,E);break;
case 2:ea=Reflect.construct(dd(L),E);break;case 3:ea=E[0];break;case 1:ea=dd(L)[He(R)](...E)}L=[];ea=D(L,ea);L.length&&(fc[X>>2]=ed(L));return ea}))},_emval_decref:pe,_emval_get_module_property:f=>{f=He(f);return ed(F[f])},_emval_get_property:(f,k)=>{f=dd(f);k=dd(k);return ed(f[k])},_emval_incref:f=>{9<f&&(bd[f+1]+=1)},_emval_invoke:(f,k,p,w,C)=>De[f](k,p,w,C),_emval_new_array:()=>ed([]),_emval_new_cstring:f=>ed(He(f)),_emval_new_object:()=>ed({}),_emval_run_destructors:f=>{var k=dd(f);td(k);pe(f)},
_emval_set_property:(f,k,p)=>{f=dd(f);k=dd(k);p=dd(p);f[k]=p},_gmtime_js:function(f,k,p){f=new Date(1E3*(k+2097152>>>0<4194305-!!f?(f>>>0)+4294967296*k:NaN));ec[p>>2]=f.getUTCSeconds();ec[p+4>>2]=f.getUTCMinutes();ec[p+8>>2]=f.getUTCHours();ec[p+12>>2]=f.getUTCDate();ec[p+16>>2]=f.getUTCMonth();ec[p+20>>2]=f.getUTCFullYear()-1900;ec[p+24>>2]=f.getUTCDay();ec[p+28>>2]=(f.getTime()-Date.UTC(f.getUTCFullYear(),0,1,0,0,0,0))/864E5|0},_localtime_js:function(f,k,p){f=new Date(1E3*(k+2097152>>>0<4194305-
!!f?(f>>>0)+4294967296*k:NaN));ec[p>>2]=f.getSeconds();ec[p+4>>2]=f.getMinutes();ec[p+8>>2]=f.getHours();ec[p+12>>2]=f.getDate();ec[p+16>>2]=f.getMonth();ec[p+20>>2]=f.getFullYear()-1900;ec[p+24>>2]=f.getDay();k=f.getFullYear();ec[p+28>>2]=(0!==k%4||0===k%100&&0!==k%400?Je:Ie)[f.getMonth()]+f.getDate()-1|0;ec[p+36>>2]=-(60*f.getTimezoneOffset());k=(new Date(f.getFullYear(),6,1)).getTimezoneOffset();var w=(new Date(f.getFullYear(),0,1)).getTimezoneOffset();ec[p+32>>2]=(k!=w&&f.getTimezoneOffset()==
Math.min(w,k))|0},_timegm_js:function(f){var k=new Date(Date.UTC(ec[f+20>>2]+1900,ec[f+16>>2],ec[f+12>>2],ec[f+8>>2],ec[f+4>>2],ec[f>>2],0));ec[f+24>>2]=k.getUTCDay();ec[f+28>>2]=(k.getTime()-Date.UTC(k.getUTCFullYear(),0,1,0,0,0,0))/864E5|0;f=k.getTime()/1E3;Of((yc=f,1<=+Math.abs(yc)?0<yc?+Math.floor(yc/4294967296)>>>0:~~+Math.ceil((yc-+(~~yc>>>0))/4294967296)>>>0:0));return f>>>0},_tzset_js:(f,k,p,w)=>{var C=(new Date).getFullYear(),D=(new Date(C,0,1)).getTimezoneOffset();C=(new Date(C,6,1)).getTimezoneOffset();
fc[f>>2]=60*Math.max(D,C);ec[k>>2]=Number(D!=C);k=I=>{var E=Math.abs(I);return`UTC${0<=I?"-":"+"}${String(Math.floor(E/60)).padStart(2,"0")}${String(E%60).padStart(2,"0")}`};f=k(D);k=k(C);C<D?(ue(f,p,17),ue(k,w,17)):(ue(f,w,17),ue(k,p,17))},beginPixelLocalStorageWEBGL:function(f,k,p){(f=$e[f].K.jb)&&f.beginPixelLocalStorageWEBGL(new Uint32Array(sc.buffer,4*p,k))},clock_time_get:function(f,k,p,w){if(!(0<=f&&3>=f))return 28;f=0===f?Date.now():performance.now();f=Math.round(1E6*f);zc=[f>>>0,(yc=f,1<=
+Math.abs(yc)?0<yc?+Math.floor(yc/4294967296)>>>0:~~+Math.ceil((yc-+(~~yc>>>0))/4294967296)>>>0:0)];ec[w>>2]=zc[0];ec[w+4>>2]=zc[1];return 0},decode_image:function(f,k,p,w,C){var D=F.images;D||(D=new Map,F.images=D);p=new Uint8Array(sc.buffer,p,w);w=new Uint8Array(w);w.set(p);w=new Blob([w],{type:"image/png"});if(C)C=F.imageBlobs,C||(C=new Map,F.imageBlobs=C),C.set(k,w),F.riveReplayWorkerDecodeImage(f,k,w);else{var I=new Image;D.set(k,I);I.src=URL.createObjectURL(w);I.onload=function(){F._setWebImage(f,
I.width,I.height)};I.onerror=function(){F._riveWebImageUndecodable(f)}}},delete_image:function(f){var k=F.images,p=k&&k.get(f);p&&(p.close&&p.close(),k.delete(f));(k=F.imageBlobs)&&k.delete(f)},emscripten_asm_const_int:(f,k,p)=>{Ke.length=0;for(var w;w=bc[k++];){var C=105!=w;C&=112!=w;p+=C&&p%8?4:0;Ke.push(112==w?fc[p>>2]:105==w?ec[p>>2]:pc[p>>3]);p+=C?8:4}return Bf[f](...Ke)},emscripten_date_now:()=>Date.now(),emscripten_get_now:()=>performance.now(),emscripten_is_main_browser_thread:()=>!wa,emscripten_resize_heap:f=>
{var k=bc.length;f>>>=0;if(2147483648<f)return!1;for(var p=1;4>=p;p*=2){var w=k*(1+.2/p);w=Math.min(w,f+100663296);a:{w=(Math.min(2147483648,65536*Math.ceil(Math.max(f,w)/65536))-sc.buffer.byteLength+65535)/65536|0;try{sc.grow(w);rc();var C=1;break a}catch(D){}C=void 0}if(C)return!0}return!1},emscripten_webgl_enable_extension:(f,k)=>{f=$e[f];k=k?Zc(bc,k):"";k.startsWith("GL_")&&(k=k.slice(3));"WEBGL_draw_instanced_base_vertex_base_instance"==k&&Le(Q);"WEBGL_multi_draw_instanced_base_vertex_base_instance"==
k&&Me(Q);"WEBGL_multi_draw"==k&&(Q.ce=Q.getExtension("WEBGL_multi_draw"));"EXT_polygon_offset_clamp"==k&&(Q.Id=Q.getExtension("EXT_polygon_offset_clamp"));"EXT_clip_control"==k&&(Q.Hd=Q.getExtension("EXT_clip_control"));"WEBGL_polygon_mode"==k&&(Q.Sm=Q.getExtension("WEBGL_polygon_mode"));return!!f.K.getExtension(k)},emscripten_webgl_get_current_context:()=>jf?jf.handle:0,emscripten_webgl_make_context_current:f=>ub(f)?0:-5,enable_WEBGL_provoking_vertex:function(f){f=$e[f].K;f.Cc=f.getExtension("WEBGL_provoking_vertex");
return!!f.Cc},enable_WEBGL_shader_pixel_local_storage_coherent:function(f){f=$e[f].K;const k=f.getExtension("WEBGL_shader_pixel_local_storage");if(k&&k.isCoherent()){if(5==k.framebufferTexturePixelLocalStorageWEBGL.length)return f.jb=k,!0;console.warn("WEBGL_shader_pixel_local_storage is advertised, but a deprecated version has been detected. Disabling.")}return!1},endPixelLocalStorageWEBGL:function(f,k,p){(f=$e[f].K.jb)&&f.endPixelLocalStorageWEBGL(new Uint32Array(sc.buffer,4*p,k))},ensure_images_map:function(){F.images||
(F.images=new Map)},environ_get:(f,k)=>{var p=0,w=0,C;for(C of mf()){var D=k+p;fc[f+w>>2]=D;p+=ue(C,D,Infinity)+1;w+=4}return 0},environ_sizes_get:(f,k)=>{var p=mf();fc[f>>2]=p.length;f=0;for(var w of p)f+=ve(w)+1;fc[k>>2]=f;return 0},fd_close:()=>52,fd_read:()=>52,fd_seek:function(){return 70},fd_write:(f,k,p,w)=>{for(var C=0,D=0;D<p;D++){var I=fc[k>>2],E=fc[k+4>>2];k+=8;for(var L=0;L<E;L++){var R=f,X=bc[I+L],Z=nf[R];0===X||10===X?((1===R?Vb:Wb)(Zc(Z)),Z.length=0):Z.push(X)}C+=E}fc[w>>2]=C;return 0},
finish_image_decode:function(f,k){F.finishImageDecode(f,k)},framebufferPixelLocalClearValuefvWEBGL:function(f,k,p,w,C,D){(f=$e[f].K.jb)&&f.framebufferPixelLocalClearValuefvWEBGL(k,[p,w,C,D])},framebufferTexturePixelLocalStorageWEBGL:function(f,k,p,w,C,D){(f=$e[f].K.jb)&&f.framebufferTexturePixelLocalStorageWEBGL(k,Te[p],w,C,D)},glActiveTexture:f=>Q.activeTexture(f),glAttachShader:(f,k)=>{Q.attachShader(Qe[f],Ue[k])},glBindBuffer:(f,k)=>{35051==f?Q.Ab=k:35052==f&&(Q.Da=k);Q.bindBuffer(f,Pe[k])},glBindBufferRange:(f,
k,p,w,C)=>{Q.bindBufferRange(f,k,Pe[p],w,C)},glBindFramebuffer:(f,k)=>{Q.bindFramebuffer(f,Re[k])},glBindRenderbuffer:(f,k)=>{Q.bindRenderbuffer(f,Se[k])},glBindSampler:(f,k)=>{Q.bindSampler(f,af[k])},glBindTexture:(f,k)=>{Q.bindTexture(f,Te[k])},glBindVertexArray:f=>{Q.bindVertexArray(Ze[f])},glBlendEquation:f=>Q.blendEquation(f),glBlendFunc:(f,k)=>Q.blendFunc(f,k),glBlitFramebuffer:(f,k,p,w,C,D,I,E,L,R)=>Q.blitFramebuffer(f,k,p,w,C,D,I,E,L,R),glBufferData:(f,k,p,w)=>{p&&k?Q.bufferData(f,bc,w,p,
k):Q.bufferData(f,k,w)},glBufferSubData:(f,k,p,w)=>{p&&Q.bufferSubData(f,k,bc,w,p)},glClear:f=>Q.clear(f),glClearBufferfv:(f,k,p)=>{Q.clearBufferfv(f,k,gc,p>>2)},glClearBufferuiv:(f,k,p)=>{Q.clearBufferuiv(f,k,fc,p>>2)},glClearColor:(f,k,p,w)=>Q.clearColor(f,k,p,w),glClearDepthf:f=>Q.clearDepth(f),glClearStencil:f=>Q.clearStencil(f),glClientWaitSync:(f,k,p,w)=>Q.clientWaitSync(bf[f],k,(p>>>0)+4294967296*w),glColorMask:(f,k,p,w)=>{Q.colorMask(!!f,!!k,!!p,!!w)},glCompileShader:f=>{Q.compileShader(Ue[f])},
glCompressedTexSubImage2D:(f,k,p,w,C,D,I,E,L)=>{Q.Da||!E?Q.compressedTexSubImage2D(f,k,p,w,C,D,I,E,L):Q.compressedTexSubImage2D(f,k,p,w,C,D,I,bc,L,E)},glCreateProgram:()=>{var f=ff(Qe),k=Q.createProgram();k.name=f;k.gb=k.eb=k.fb=0;k.Vb=1;Qe[f]=k;return f},glCreateShader:f=>{var k=ff(Ue);Ue[k]=Q.createShader(f);return k},glCullFace:f=>Q.cullFace(f),glDeleteBuffers:(f,k)=>{for(var p=0;p<f;p++){var w=ec[k+4*p>>2],C=Pe[w];C&&(Q.deleteBuffer(C),C.name=0,Pe[w]=null,w==Q.Ab&&(Q.Ab=0),w==Q.Da&&(Q.Da=0))}},
glDeleteFramebuffers:(f,k)=>{for(var p=0;p<f;++p){var w=ec[k+4*p>>2],C=Re[w];C&&(Q.deleteFramebuffer(C),C.name=0,Re[w]=null)}},glDeleteProgram:f=>{if(f){var k=Qe[f];k?(Q.deleteProgram(k),k.name=0,Qe[f]=null):gf||=1281}},glDeleteRenderbuffers:(f,k)=>{for(var p=0;p<f;p++){var w=ec[k+4*p>>2],C=Se[w];C&&(Q.deleteRenderbuffer(C),C.name=0,Se[w]=null)}},glDeleteShader:f=>{if(f){var k=Ue[f];k?(Q.deleteShader(k),Ue[f]=null):gf||=1281}},glDeleteSync:f=>{if(f){var k=bf[f];k?(Q.deleteSync(k),k.name=0,bf[f]=null):
gf||=1281}},glDeleteTextures:(f,k)=>{for(var p=0;p<f;p++){var w=ec[k+4*p>>2],C=Te[w];C&&(Q.deleteTexture(C),C.name=0,Te[w]=null)}},glDeleteVertexArrays:(f,k)=>{for(var p=0;p<f;p++){var w=ec[k+4*p>>2];Q.deleteVertexArray(Ze[w]);Ze[w]=null}},glDepthFunc:f=>Q.depthFunc(f),glDepthMask:f=>{Q.depthMask(!!f)},glDepthRangef:(f,k)=>Q.depthRange(f,k),glDisable:f=>Q.disable(f),glDrawArrays:(f,k,p)=>{Q.drawArrays(f,k,p)},glDrawArraysInstanced:(f,k,p,w)=>{Q.drawArraysInstanced(f,k,p,w)},glDrawBuffers:(f,k)=>{for(var p=
of[f],w=0;w<f;w++)p[w]=ec[k+4*w>>2];Q.drawBuffers(p)},glDrawElements:(f,k,p,w)=>{Q.drawElements(f,k,p,w)},glDrawElementsInstanced:(f,k,p,w,C)=>{Q.drawElementsInstanced(f,k,p,w,C)},glEnable:f=>Q.enable(f),glEnableVertexAttribArray:f=>{Q.enableVertexAttribArray(f)},glFenceSync:(f,k)=>(f=Q.fenceSync(f,k))?(k=ff(bf),f.name=k,bf[k]=f,k):0,glFlush:()=>Q.flush(),glFramebufferRenderbuffer:(f,k,p,w)=>{Q.framebufferRenderbuffer(f,k,p,Se[w])},glFramebufferTexture2D:(f,k,p,w,C)=>{Q.framebufferTexture2D(f,k,p,
Te[w],C)},glFrontFace:f=>Q.frontFace(f),glGenBuffers:(f,k)=>{hf(f,k,"createBuffer",Pe)},glGenFramebuffers:(f,k)=>{hf(f,k,"createFramebuffer",Re)},glGenRenderbuffers:(f,k)=>{hf(f,k,"createRenderbuffer",Se)},glGenTextures:(f,k)=>{hf(f,k,"createTexture",Te)},glGenVertexArrays:(f,k)=>{hf(f,k,"createVertexArray",Ze)},glGenerateMipmap:f=>Q.generateMipmap(f),glGetFramebufferAttachmentParameteriv:(f,k,p,w)=>{f=Q.getFramebufferAttachmentParameter(f,k,p);if(f instanceof WebGLRenderbuffer||f instanceof WebGLTexture)f=
f.name|0;ec[w>>2]=f},glGetIntegerv:(f,k)=>qf(f,k),glGetProgramiv:(f,k,p)=>{if(p)if(f>=Oe)gf||=1281;else if(f=Qe[f],35716==k)f=Q.getProgramInfoLog(f),null===f&&(f="(unknown error)"),ec[p>>2]=f.length+1;else if(35719==k){if(!f.gb){var w=Q.getProgramParameter(f,35718);for(k=0;k<w;++k)f.gb=Math.max(f.gb,Q.getActiveUniform(f,k).name.length+1)}ec[p>>2]=f.gb}else if(35722==k){if(!f.eb)for(w=Q.getProgramParameter(f,35721),k=0;k<w;++k)f.eb=Math.max(f.eb,Q.getActiveAttrib(f,k).name.length+1);ec[p>>2]=f.eb}else if(35381==
k){if(!f.fb)for(w=Q.getProgramParameter(f,35382),k=0;k<w;++k)f.fb=Math.max(f.fb,Q.getActiveUniformBlockName(f,k).length+1);ec[p>>2]=f.fb}else ec[p>>2]=Q.getProgramParameter(f,k);else gf||=1281},glGetString:f=>{var k=cf[f];if(!k){switch(f){case 7939:k=sf(pf().join(" "));break;case 7936:case 7937:case 37445:case 37446:(k=Q.getParameter(f))||(gf||=1280);k=k?sf(k):0;break;case 7938:k=sf(`OpenGL ES 3.0 (${Q.getParameter(7938)})`);break;case 35724:k=Q.getParameter(35724);var p=k.match(/^WebGL GLSL ES ([0-9]\.[0-9][0-9]?)(?:$| .*)/);
null!==p&&(3==p[1].length&&(p[1]+="0"),k=`OpenGL ES GLSL ES ${p[1]} (${k})`);k=sf(k);break;default:gf||=1280}cf[f]=k}return k},glGetUniformBlockIndex:(f,k)=>Q.getUniformBlockIndex(Qe[f],k?Zc(bc,k):""),glGetUniformLocation:(f,k)=>{k=k?Zc(bc,k):"";if(f=Qe[f]){var p=f,w=p.Ma,C=p.Pc,D;if(!w){p.Ma=w={};p.Oc={};var I=Q.getProgramParameter(p,35718);for(D=0;D<I;++D){var E=Q.getActiveUniform(p,D);var L=E.name;E=E.size;var R=tf(L);R=0<R?L.slice(0,R):L;var X=p.Vb;p.Vb+=E;C[R]=[E,X];for(L=0;L<E;++L)w[X]=L,p.Oc[X++]=
R}}p=f.Ma;w=0;C=k;D=tf(k);0<D&&(w=parseInt(k.slice(D+1))>>>0,C=k.slice(0,D));if((C=f.Pc[C])&&w<C[0]&&(w+=C[1],p[w]=p[w]||Q.getUniformLocation(f,k)))return w}else gf||=1281;return-1},glInvalidateFramebuffer:(f,k,p)=>{for(var w=of[k],C=0;C<k;C++)w[C]=ec[p+4*C>>2];Q.invalidateFramebuffer(f,w)},glLinkProgram:f=>{f=Qe[f];Q.linkProgram(f);f.Ma=0;f.Pc={}},glPixelStorei:(f,k)=>{3317==f?df=k:3314==f&&(ef=k);Q.pixelStorei(f,k)},glReadPixels:(f,k,p,w,C,D,I)=>{if(Q.Ab)Q.readPixels(f,k,p,w,C,D,I);else{var E=uf(D);
I>>>=31-Math.clz32(E.BYTES_PER_ELEMENT);Q.readPixels(f,k,p,w,C,D,E,I)}},glRenderbufferStorage:(f,k,p,w)=>Q.renderbufferStorage(f,k,p,w),glRenderbufferStorageMultisample:(f,k,p,w,C)=>Q.renderbufferStorageMultisample(f,k,p,w,C),glScissor:(f,k,p,w)=>Q.scissor(f,k,p,w),glShaderSource:(f,k,p,w)=>{for(var C="",D=0;D<k;++D){var I=(I=fc[p+4*D>>2])?Zc(bc,I,w?fc[w+4*D>>2]:void 0):"";C+=I}Q.shaderSource(Ue[f],C)},glStencilFunc:(f,k,p)=>Q.stencilFunc(f,k,p),glStencilFuncSeparate:(f,k,p,w)=>Q.stencilFuncSeparate(f,
k,p,w),glStencilMask:f=>Q.stencilMask(f),glStencilOp:(f,k,p)=>Q.stencilOp(f,k,p),glStencilOpSeparate:(f,k,p,w)=>Q.stencilOpSeparate(f,k,p,w),glTexImage2D:(f,k,p,w,C,D,I,E,L)=>{if(Q.Da)Q.texImage2D(f,k,p,w,C,D,I,E,L);else if(L){var R=uf(E);L>>>=31-Math.clz32(R.BYTES_PER_ELEMENT);Q.texImage2D(f,k,p,w,C,D,I,E,R,L)}else R=L?vf(E,I,w,C,L):null,Q.texImage2D(f,k,p,w,C,D,I,E,R)},glTexParameteri:(f,k,p)=>Q.texParameteri(f,k,p),glTexStorage2D:(f,k,p,w,C)=>Q.texStorage2D(f,k,p,w,C),glTexStorage3D:(f,k,p,w,C,
D)=>Q.texStorage3D(f,k,p,w,C,D),glTexSubImage2D:(f,k,p,w,C,D,I,E,L)=>{if(Q.Da)Q.texSubImage2D(f,k,p,w,C,D,I,E,L);else if(L){var R=uf(E);Q.texSubImage2D(f,k,p,w,C,D,I,E,R,L>>>31-Math.clz32(R.BYTES_PER_ELEMENT))}else L=L?vf(E,I,C,D,L):null,Q.texSubImage2D(f,k,p,w,C,D,I,E,L)},glUniform1i:(f,k)=>{var p=Q,w=p.uniform1i;var C=Q.Cd;if(C){var D=C.Ma[f];"number"==typeof D&&(C.Ma[f]=D=Q.getUniformLocation(C,C.Oc[f]+(0<D?`[${D}]`:"")));f=D}else gf||=1282,f=void 0;w.call(p,f,k)},glUniformBlockBinding:(f,k,p)=>
{f=Qe[f];Q.uniformBlockBinding(f,k,p)},glUseProgram:f=>{f=Qe[f];Q.useProgram(f);Q.Cd=f},glVertexAttribDivisor:(f,k)=>{Q.vertexAttribDivisor(f,k)},glVertexAttribIPointer:(f,k,p,w,C)=>{Q.vertexAttribIPointer(f,k,p,w,C)},glVertexAttribPointer:(f,k,p,w,C,D)=>{Q.vertexAttribPointer(f,k,p,!!w,C,D)},glViewport:(f,k,p,w)=>Q.viewport(f,k,p,w),invoke_vii:Pf,isWindowsBrowser:function(){return-1<navigator.platform.indexOf("Win")},provokingVertexWEBGL:function(f,k){(f=$e[f].K.Cc)&&f.provokingVertexWEBGL(k)},riveWebAttachRunner:function(f){const k=
F.riveScripting;if(!k)return 0;const p=(w,C)=>{w=sf(w);C(w);md(w)};k.od({exports:F,Ud:w=>{w=fc[(Jf()>>2)+w];return 0===w?void 0:ee.get(w)},ha:()=>bc,sc:()=>pc,La:Hc,kb:xf,Ka:Fc,Jb:rf,ua:md,Oa:w=>w?Zc(bc,w):"",Xc:(w,C,D)=>ue(w,C,D),memory:()=>sc,ke:(w,C,D)=>p(D,I=>F._rive_web_processor_event(w,C,I)),Hb:(w,C)=>p(C,D=>Hf(w,D)),Zd:(w,C)=>p(C,D=>Gf(w,D)),$d:w=>{w=If(w);return 0===w?null:w?Zc(bc,w):""},fe:f});return 1},riveWebAudioRefusal:function(){const f=F.riveScripting.audioRefusal();return null===
f?0:sf(f)},riveWebCall:function(f,k,p,w,C,D,I){return F.riveScripting.call(f,k,p,w,C,D,I)},riveWebHasExport:function(f,k){return F.riveScripting.Rd(f,k)},riveWebJobRun:function(f,k,p,w,C,D,I,E,L,R){f=F.riveScripting.runJob(f,k,()=>bc.slice(p,p+w),C,bc.slice(D,D+I),()=>Atomics.load(ec,E>>2),L);if(!f.ok)return sf(f.error);R=Ff(R,f.output.length);bc.set(f.output,R);return 0},riveWebMemoryPages:function(f){return F.riveScripting.ge(f)},riveWebPreparing:function(f){return F.riveScripting.la(f)},riveWebRaise:function(f,
k){F.riveScripting.me(f,k)},riveWebReadMemory:function(f,k,p,w){return F.riveScripting.read(f,k>>>0,p,w>>>0)},riveWebRegister:function(f,k,p){F.riveScripting.register(f,bc.subarray(k,k+p))},riveWebRelease:function(f){F.riveScripting?.release(f)},riveWebStart:function(f){f=F.riveScripting.start(f);return null===f?0:sf(f)},riveWebStringLength:function(f,k){return F.riveScripting.Qm(f,k>>>0)},riveWebTimeOrigin:function(){return performance.timeOrigin},riveWebWorkerCollect:function(f){f=F.riveScripting.workerCollect(f);
return null===f?0:sf(f)},riveWebWorkerEnd:function(f){F.riveScripting.workerEnd(f)},riveWebWorkerStart:function(f,k,p,w,C,D,I,E,L,R){let X=!1;k=F.riveScripting.workerStart(k,p,()=>bc.slice(w,w+C),D,bc.slice(I,I+E),{wait:(Z,W,pa)=>Kf(f,Z,W,pa),finished:(Z,W)=>{if(!X){X=!0;if(Z){const pa=Ff(L,W.length);bc.set(W,pa)}Lf(f,Z)}},Pm:()=>Mf(f)});if(!k.ok)return sf(k.error);fc[R>>2]=k.id;return 0},riveWebWorkerWake:function(f,k,p){f=F.riveScripting.workerWake(f,k,p);return null===f?0:sf(f)},riveWebWriteMemory:function(f,
k,p,w){return F.riveScripting.write(f,k>>>0,p,w>>>0)},upload_image:function(f,k){var p=F.images;p&&(k=p.get(k))&&(f=$e[f].K,f.pixelStorei(f.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!0),f.texImage2D(f.TEXTURE_2D,0,f.RGBA,f.RGBA,f.UNSIGNED_BYTE,k),f.pixelStorei(f.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1))},wasm_start_image_decode:function(f,k,p){k=new Uint8Array(sc.buffer,k,p);var w=new Uint8Array(p);w.set(k);Promise.resolve().then(function(){return createImageBitmap(new Blob([w]))}).then(function(C){var D=(new OffscreenCanvas(C.width,
C.height)).getContext("2d");D.drawImage(C,0,0);D=D.getImageData(0,0,C.width,C.height);var I=D.data.length,E=Cf(I);E?((new Uint8Array(sc.buffer,E,I)).set(D.data),Df(f,C.width,C.height,E,I)):Ef(f)}).catch(function(){Ef(f)})}};function Pf(f,k,p){var w=Gc();try{ee.get(f)(k,p)}catch(C){Ec(w);if(C!==C+0)throw C;Nf(1,0)}}var Rf;
Rf=await (async function(){function f(p){p=Rf=p.exports;md=p.free;rf=p.malloc;F._setWebImage=p.setWebImage;F._riveWebImageUndecodable=p.riveWebImageUndecodable;ld=p.__getTypeName;Cf=F._wasm_image_decode_alloc=p.wasm_image_decode_alloc;Df=F._wasm_image_decode_complete=p.wasm_image_decode_complete;Ef=F._wasm_image_decode_error=p.wasm_image_decode_error;F._rive_web_vm_module_export=p.rive_web_vm_module_export;F._rive_web_vm_frame_boundary=p.rive_web_vm_frame_boundary;Ff=F._rive_web_job_output=
p.rive_web_job_output;Gf=F._rive_web_lane_fail=p.rive_web_lane_fail;Hf=F._rive_web_lane_log=p.rive_web_lane_log;If=F._rive_web_lane_fuel=p.rive_web_lane_fuel;F._rive_web_vm_booting=p.rive_web_vm_booting;F._rive_web_vm_start_fuel=p.rive_web_vm_start_fuel;F._rive_web_vm_start_refusal=p.rive_web_vm_start_refusal;Jf=F._rive_web_calls=p.rive_web_calls;Kf=F._rive_web_worker_wait=p.rive_web_worker_wait;Lf=F._rive_web_worker_finished=p.rive_web_worker_finished;Mf=F._rive_web_worker_stopping=p.rive_web_worker_stopping;
yf=F._ma_device__on_notification_unlocked=p.ma_device__on_notification_unlocked;F._ma_malloc_emscripten=p.ma_malloc_emscripten;F._ma_free_emscripten=p.ma_free_emscripten;zf=F._ma_device_process_pcm_frames_capture__webaudio=p.ma_device_process_pcm_frames_capture__webaudio;Af=F._ma_device_process_pcm_frames_playback__webaudio=p.ma_device_process_pcm_frames_playback__webaudio;Nf=p.setThrew;Of=p._emscripten_tempret_set;Ec=p._emscripten_stack_restore;wf=p._emscripten_stack_alloc;Gc=p.emscripten_stack_get_current;
de.vij=p.dynCall_vij;de.iij=p.dynCall_iij;de.ji=p.dynCall_ji;de.iiiji=p.dynCall_iiiji;de.iiji=p.dynCall_iiji;de.jii=p.dynCall_jii;de.vijj=p.dynCall_vijj;de.jiji=p.dynCall_jiji;sc=p.memory;ee=p.__indirect_function_table;rc();return Rf}var k={env:Qf,wasi_snapshot_preview1:Qf};if(F.instantiateWasm)return new Promise(p=>{F.instantiateWasm(k,(w,C)=>{p(f(w,C))})});uc??=F.locateFile?F.locateFile("canvas_advanced.wasm",Lb):Lb+"canvas_advanced.wasm";return f((await xc(k)).instance)}());
(function(){function f(){F.calledRun=!0;if(!Yb){qc=!0;Rf.__wasm_call_ctors();Zb?.(F);F.onRuntimeInitialized?.();if(F.postRun)for("function"==typeof F.postRun&&(F.postRun=[F.postRun]);F.postRun.length;){var k=F.postRun.shift();Bc.push(k)}Ac(Bc)}}if(F.preRun)for("function"==typeof F.preRun&&(F.preRun=[F.preRun]);F.preRun.length;)Dc();Ac(Cc);F.setStatus?(F.setStatus("Running..."),setTimeout(()=>{setTimeout(()=>F.setStatus(""),1);f()},1)):f()})();qc?moduleRtn=F:moduleRtn=new Promise((f,k)=>{Zb=f;$b=k});
;return moduleRtn}})();
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = (Rive);


/***/ }),
/* 5 */
/***/ (() => {

/* (ignored) */

/***/ }),
/* 6 */
/***/ ((module) => {

"use strict";
module.exports = /*#__PURE__*/JSON.parse('{"name":"@rive-app/canvas","version":"2.59.0","description":"Rive web runtime with the canvas renderer. Rive is an agent-native 2D and 3D engine for games, apps, and interactive UI.","main":"rive.js","homepage":"https://rive.app","repository":{"type":"git","url":"https://github.com/rive-app/rive-wasm/tree/master/js"},"keywords":["rive","animation","interactive","ui","game-engine","graphics"],"author":"Rive","contributors":["Luigi Rosso <luigi@rive.app> (https://rive.app)","Maxwell Talbot <max@rive.app> (https://rive.app)","Arthur Vivian <arthur@rive.app> (https://rive.app)","Umberto Sonnino <umberto@rive.app> (https://rive.app)","Matthew Sullivan <matt.j.sullivan@gmail.com> (mailto:matt.j.sullivan@gmail.com)"],"license":"MIT","files":["rive.js","rive.js.map","rive.wasm","rive_fallback.wasm","rive.d.ts","rive_advanced.mjs.d.ts","runtimeLoader.d.ts","utils","semantics"],"typings":"rive.d.ts","dependencies":{},"browser":{"fs":false,"path":false}}');

/***/ }),
/* 7 */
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
/* harmony import */ var _semanticTreeModel__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(8);
/* harmony import */ var _accessibilityOverlay__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(10);
/* harmony import */ var _types__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(9);





/***/ }),
/* 8 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   SemanticTreeModel: () => (/* binding */ SemanticTreeModel)
/* harmony export */ });
/* harmony import */ var _types__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(9);
var __spreadArray = (undefined && undefined.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};

/**
 * Maintains an in-memory semantic tree built from incremental
 * {@link SemanticsDiff} updates received each frame from the WASM runtime.
 *
 * Processing order within {@link applyDiff} follows the contract defined in
 * `semantic_snapshot.hpp`: removed → added → moved → childrenUpdated →
 * updatedSemantic → updatedGeometry.
 */
var SemanticTreeModel = /** @class */ (function () {
    function SemanticTreeModel() {
        this._nodesById = new Map();
        this._roots = [];
        this._semanticVersion = 0;
        this._geometryVersion = 0;
        this._geometryChangedIds = new Set();
        this._semanticChangedIds = new Set();
        this._debug = false;
    }
    Object.defineProperty(SemanticTreeModel.prototype, "nodeCount", {
        get: function () {
            return this._nodesById.size;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(SemanticTreeModel.prototype, "semanticVersion", {
        /** Bumped when semantic content or tree structure changes. */
        get: function () {
            return this._semanticVersion;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(SemanticTreeModel.prototype, "geometryVersion", {
        /** Bumped when node bounds change without a semantic/structural change. */
        get: function () {
            return this._geometryVersion;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(SemanticTreeModel.prototype, "geometryChangedIds", {
        /** Node IDs whose bounds changed in the most recent {@link applyDiff}. */
        get: function () {
            return this._geometryChangedIds;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(SemanticTreeModel.prototype, "semanticChangedIds", {
        /**
         * Node IDs whose semantic fields (role/label/value/hint/flags/headingLevel)
         * changed in the most recent {@link applyDiff}. Structural changes (moves,
         * child reorders, removals) bump {@link semanticVersion} but don't mark
         * nodes here — element attributes don't depend on tree position.
         */
        get: function () {
            return this._semanticChangedIds;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(SemanticTreeModel.prototype, "roots", {
        /** Root node IDs in sibling order. */
        get: function () {
            return this._roots;
        },
        enumerable: false,
        configurable: true
    });
    /** Look up a node by its ID, or undefined if not in the tree. */
    SemanticTreeModel.prototype.nodeById = function (id) {
        return this._nodesById.get(id);
    };
    /** The node with SemanticState.Focused, or undefined. */
    SemanticTreeModel.prototype.focusedNode = function () {
        // Manual iteration: runs every frame and must stop at the first hit (the
        // TS target forbids for-of over Map iterators).
        var it = this._nodesById.values();
        for (var r = it.next(); !r.done; r = it.next()) {
            if ((0,_types__WEBPACK_IMPORTED_MODULE_0__.hasState)(r.value.stateFlags, _types__WEBPACK_IMPORTED_MODULE_0__.SemanticState.Focused))
                return r.value;
        }
        return;
    };
    /** Current index of a node among its siblings (or roots), or -1 if absent. */
    SemanticTreeModel.prototype.siblingIndexOf = function (id) {
        var node = this._nodesById.get(id);
        if (!node)
            return -1;
        if (node.parentId < 0)
            return this._roots.indexOf(id);
        var parent = this._nodesById.get(node.parentId);
        return parent ? parent.children.indexOf(id) : -1;
    };
    /** Detach a node from its current parent (or from roots). */
    SemanticTreeModel.prototype.detach = function (id) {
        var node = this._nodesById.get(id);
        if (!node)
            return;
        if (node.parentId < 0) {
            var idx = this._roots.indexOf(id);
            if (idx !== -1)
                this._roots.splice(idx, 1);
        }
        else {
            var parent_1 = this._nodesById.get(node.parentId);
            if (parent_1) {
                var idx = parent_1.children.indexOf(id);
                if (idx !== -1)
                    parent_1.children.splice(idx, 1);
            }
        }
    };
    /** Attach a node under a parent at a given sibling index (or as root). */
    SemanticTreeModel.prototype.attach = function (id, parentId, siblingIndex) {
        var node = this._nodesById.get(id);
        if (!node)
            return;
        if (parentId < 0) {
            node.parentId = -1;
            var idx = clamp(siblingIndex, 0, this._roots.length);
            this._roots.splice(idx, 0, id);
        }
        else {
            var parent_2 = this._nodesById.get(parentId);
            if (!parent_2) {
                node.parentId = -1;
                this._roots.push(id);
            }
            else {
                node.parentId = parentId;
                var idx = clamp(siblingIndex, 0, parent_2.children.length);
                parent_2.children.splice(idx, 0, id);
            }
        }
    };
    /** Recursively remove a node and all descendants. */
    SemanticTreeModel.prototype.removeSubtree = function (id) {
        var node = this._nodesById.get(id);
        if (!node)
            return;
        // Copy children array — we're mutating during traversal
        var kids = __spreadArray([], node.children, true);
        for (var _i = 0, kids_1 = kids; _i < kids_1.length; _i++) {
            var child = kids_1[_i];
            this.removeSubtree(child);
        }
        this.detach(id);
        this._nodesById.delete(id);
    };
    /**
     * Apply an incremental diff to the tree. Bumps version counters and notifies
     * listeners only when the tree actually changed.
     *
     * No-op diffs (field values identical to current model) do not bump
     * versions — the native side guards against emitting these, but applyDiff
     * defends its subscribers regardless.
     */
    SemanticTreeModel.prototype.applyDiff = function (diff) {
        var _a, _b;
        var _this = this;
        this._geometryChangedIds.clear();
        this._semanticChangedIds.clear();
        var semanticChanged = false;
        var geometryChanged = false;
        var markSemantic = function () {
            semanticChanged = true;
        };
        var markSemanticNode = function (id) {
            semanticChanged = true;
            _this._semanticChangedIds.add(id);
        };
        var markGeometry = function (id) {
            geometryChanged = true;
            _this._geometryChangedIds.add(id);
        };
        // 1. removed
        for (var _i = 0, _c = diff.removed; _i < _c.length; _i++) {
            var id = _c[_i];
            if (this._nodesById.has(id)) {
                this.removeSubtree(id);
                markSemantic();
            }
        }
        // 2. added
        for (var _d = 0, _e = diff.added; _d < _e.length; _d++) {
            var n = _e[_d];
            var existing = this._nodesById.get(n.id);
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
        for (var _f = 0, _g = diff.moved; _f < _g.length; _f++) {
            var n = _g[_f];
            var existing = this._nodesById.get(n.id);
            if (!existing)
                continue;
            var parentChanged = existing.parentId !== n.parentId;
            var oldIndex = this.siblingIndexOf(n.id);
            var geomChanged = geometryFieldsDiffer(existing, n);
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
        for (var _h = 0, _j = diff.childrenUpdated; _h < _j.length; _h++) {
            var update = _j[_h];
            if (update.parentId < 0) {
                var next = update.childIds.filter(function (id) { return _this._nodesById.has(id); });
                if (!arraysEqual(this._roots, next)) {
                    this._roots.length = 0;
                    (_a = this._roots).push.apply(_a, next);
                    for (var _k = 0, _l = this._roots; _k < _l.length; _k++) {
                        var id = _l[_k];
                        var node = this._nodesById.get(id);
                        if (node)
                            node.parentId = -1;
                    }
                    markSemantic();
                }
            }
            else {
                var parent_3 = this._nodesById.get(update.parentId);
                if (!parent_3)
                    continue;
                var next = update.childIds.filter(function (id) { return _this._nodesById.has(id); });
                if (!arraysEqual(parent_3.children, next)) {
                    parent_3.children.length = 0;
                    (_b = parent_3.children).push.apply(_b, next);
                    for (var _m = 0, _o = parent_3.children; _m < _o.length; _m++) {
                        var id = _o[_m];
                        var node = this._nodesById.get(id);
                        if (node)
                            node.parentId = update.parentId;
                    }
                    markSemantic();
                }
            }
        }
        // 5. updatedSemantic — semantic fields updated
        for (var _p = 0, _q = diff.updatedSemantic; _p < _q.length; _p++) {
            var n = _q[_p];
            var existing = this._nodesById.get(n.id);
            if (!existing)
                continue;
            if (!semanticFieldsDiffer(existing, n))
                continue;
            applySemantic(existing, n);
            markSemanticNode(n.id);
        }
        // 6. updatedGeometry — bounds of a semantic node updated
        for (var _r = 0, _s = diff.updatedGeometry; _r < _s.length; _r++) {
            var n = _s[_r];
            var existing = this._nodesById.get(n.id);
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
    };
    Object.defineProperty(SemanticTreeModel.prototype, "debug", {
        /** Enable/disable debug logging of diffs to the console. */
        set: function (enabled) {
            this._debug = enabled;
        },
        enumerable: false,
        configurable: true
    });
    SemanticTreeModel.prototype.logDiff = function (diff, semanticChanged, geometryChanged) {
        var lines = [
            "[rive:semantics] semantic v".concat(this._semanticVersion) +
                (geometryChanged ? " geometry v".concat(this._geometryVersion) : "") +
                (semanticChanged ? "" : " (geometry-only)"),
        ];
        for (var _i = 0, _a = diff.removed; _i < _a.length; _i++) {
            var id = _a[_i];
            lines.push("  - removed #".concat(id));
        }
        for (var _b = 0, _c = diff.added; _b < _c.length; _b++) {
            var n = _c[_b];
            lines.push("  + added #".concat(n.id, " ").concat((0,_types__WEBPACK_IMPORTED_MODULE_0__.roleName)(n.role)) +
                (n.label ? " \"".concat(n.label, "\"") : "") +
                " bounds:(".concat(n.minX.toFixed(1), ",").concat(n.minY.toFixed(1), ")-(").concat(n.maxX.toFixed(1), ",").concat(n.maxY.toFixed(1), ")") +
                " states=[".concat((0,_types__WEBPACK_IMPORTED_MODULE_0__.stateNames)(n.stateFlags), "]") +
                " traits=[".concat((0,_types__WEBPACK_IMPORTED_MODULE_0__.traitNames)(n.traitFlags), "]"));
        }
        for (var _d = 0, _e = diff.moved; _d < _e.length; _d++) {
            var n = _e[_d];
            lines.push("  ~ moved #".concat(n.id, " \u2192 parent=").concat(n.parentId, " idx=").concat(n.siblingIndex) +
                " bounds:(".concat(n.minX.toFixed(1), ",").concat(n.minY.toFixed(1), ")-(").concat(n.maxX.toFixed(1), ",").concat(n.maxY.toFixed(1), ")"));
        }
        for (var _f = 0, _g = diff.childrenUpdated; _f < _g.length; _f++) {
            var u = _g[_f];
            lines.push("  \u2195 children of ".concat(u.parentId < 0 ? "root" : "#" + u.parentId, ": [").concat(u.childIds.join(", "), "]"));
        }
        for (var _h = 0, _j = diff.updatedSemantic; _h < _j.length; _h++) {
            var n = _j[_h];
            lines.push("  \u270E semantic #".concat(n.id, " ").concat((0,_types__WEBPACK_IMPORTED_MODULE_0__.roleName)(n.role)) +
                (n.label ? " \"".concat(n.label, "\"") : "") +
                " states=[".concat((0,_types__WEBPACK_IMPORTED_MODULE_0__.stateNames)(n.stateFlags), "]") +
                " traits=[".concat((0,_types__WEBPACK_IMPORTED_MODULE_0__.traitNames)(n.traitFlags), "]"));
        }
        for (var _k = 0, _l = diff.updatedGeometry; _k < _l.length; _k++) {
            var n = _l[_k];
            lines.push("  \u229E geometry #".concat(n.id, " (").concat(n.minX.toFixed(1), ",").concat(n.minY.toFixed(1), ")-(").concat(n.maxX.toFixed(1), ",").concat(n.maxY.toFixed(1), ")"));
        }
        console.log(lines.join("\n"));
    };
    /**
     * Returns every node in depth-first order, paired with its depth level.
     * Useful for debug logging / rendering a flat list.
     */
    SemanticTreeModel.prototype.flattened = function () {
        var _this = this;
        var out = [];
        var walk = function (id, depth) {
            var node = _this._nodesById.get(id);
            if (!node)
                return;
            out.push({ depth: depth, node: node });
            for (var _i = 0, _a = node.children; _i < _a.length; _i++) {
                var child = _a[_i];
                walk(child, depth + 1);
            }
        };
        for (var _i = 0, _a = this._roots; _i < _a.length; _i++) {
            var root = _a[_i];
            walk(root, 0);
        }
        return out;
    };
    return SemanticTreeModel;
}());

function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
}
function arraysEqual(a, b) {
    if (a.length !== b.length)
        return false;
    for (var i = 0; i < a.length; i++) {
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
/* 9 */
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
var SemanticRole = {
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
var SemanticState = {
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
var SemanticCheckState = {
    Unchecked: 0,
    Checked: 1,
    Mixed: 2,
};
/** Bit offset of the check field within stateFlags. */
var CHECK_STATE_OFFSET = 2;
/** Mask of the check field within stateFlags. */
var CHECK_STATE_MASK = 3 << CHECK_STATE_OFFSET;
/**
 * Decodes the check field out of `flags`. The field is two bits. Returns 0, 1, or 2
 * per the mapping in SemanticCheckState.
 */
function checkStateOf(flags) {
    var value = (flags & CHECK_STATE_MASK) >> CHECK_STATE_OFFSET;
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
var SemanticMode = {
    Disabled: "disabled",
    Enabled: "enabled",
};
// ---------------------------------------------------------------------------
// SemanticTrait — mirrors rive::SemanticTrait bitmask
//
// Traits declare what *capabilities* a node has. A state flag is only
// meaningful when its corresponding trait is set.
// ---------------------------------------------------------------------------
var SemanticTrait = {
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
var SemanticActionType = {
    tap: 0,
    increase: 1,
    decrease: 2,
};
// ---------------------------------------------------------------------------
// Helpers — readable names for bitmask flags
// ---------------------------------------------------------------------------
var _roleNames = {};
for (var _i = 0, _a = Object.entries(SemanticRole); _i < _a.length; _i++) {
    var _b = _a[_i], name_1 = _b[0], val = _b[1];
    _roleNames[val] = name_1;
}
var _stateEntries = Object.entries(SemanticState).filter(function (_a) {
    var v = _a[1];
    return v !== 0;
});
var _traitEntries = Object.entries(SemanticTrait).filter(function (_a) {
    var v = _a[1];
    return v !== 0;
});
function roleName(role) {
    var _a;
    return (_a = _roleNames[role]) !== null && _a !== void 0 ? _a : "unknown(".concat(role, ")");
}
function stateNames(flags) {
    if (flags === 0)
        return "none";
    var active = [];
    for (var _i = 0, _stateEntries_1 = _stateEntries; _i < _stateEntries_1.length; _i++) {
        var _a = _stateEntries_1[_i], name_2 = _a[0], bit = _a[1];
        if (flags & bit)
            active.push(name_2);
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
    var active = [];
    for (var _i = 0, _traitEntries_1 = _traitEntries; _i < _traitEntries_1.length; _i++) {
        var _a = _traitEntries_1[_i], name_3 = _a[0], bit = _a[1];
        if (flags & bit)
            active.push(name_3);
    }
    return active.join(", ") || "none";
}


/***/ }),
/* 10 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   AccessibilityOverlay: () => (/* binding */ AccessibilityOverlay)
/* harmony export */ });
/* harmony import */ var _claimedKeyEvents__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(11);
/* harmony import */ var _utils_canvasOffset__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(12);
/* harmony import */ var _types__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(9);



var warnedUnpositionedWrapper = false;
/**
 * Warns once per page when no positioned element sits at or inside the canvas's
 * nearest scroll container: the overlay then can't scroll with the canvas. Reads only.
 */
function warnIfWrapperUnpositioned(canvas) {
    if (warnedUnpositionedWrapper)
        return;
    // Null when detached (or display:none / fixed); nothing to judge yet.
    var offsetParent = canvas.offsetParent;
    if (!offsetParent)
        return;
    var scrolls = function (v) { return v === "auto" || v === "scroll" || v === "overlay"; };
    var scroller = null;
    var el = canvas.parentElement;
    // Bounds pathological nesting.
    var MAX_ANCESTOR_WALK = 32;
    for (var i = 0; el && el !== document.documentElement && i < MAX_ANCESTOR_WALK; i++, el = el.parentElement) {
        var style = getComputedStyle(el);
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
var AccessibilityOverlay = /** @class */ (function () {
    function AccessibilityOverlay(options) {
        var _this = this;
        var _a, _b;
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
        this._onWindowResize = function () { return _this.scheduleReposition(); };
        this.instanceId = options.instanceId;
        this.fireAction = options.fireAction;
        this.requestFocus = options.requestFocus;
        this.clearFocus = options.clearFocus;
        this.canvas = options.canvas;
        this.semanticsOptions = options.semanticsOptions;
        this.allowFocusInterrupt = (_a = options.allowFocusInterrupt) !== null && _a !== void 0 ? _a : false;
        this.isEditingHostFocused = (_b = options.isEditingHostFocused) !== null && _b !== void 0 ? _b : (function () { return false; });
        this.container = this.createContainer(options.canvas);
        this.attachPositionObservers();
        warnIfWrapperUnpositioned(options.canvas);
    }
    /**
     * Hide the stood-in node's element (no duplicate textbox for AT); re-derive the previous
     * one's aria-hidden.
     */
    AccessibilityOverlay.prototype.setEditingHostNode = function (nodeId) {
        if (this.editingHostNodeId === nodeId)
            return;
        var previous = this.editingHostNodeId;
        this.editingHostNodeId = nodeId;
        if (previous !== null) {
            var previousEl = this.elements.get(previous);
            // Re-derive rather than un-hide: the node may have become Hidden mid-session.
            if (previousEl) {
                var previousNode = this.appliedNodes.get(previousEl);
                if (previousNode && this.isAriaHidden(previousNode)) {
                    setAttr(previousEl, "aria-hidden", "true");
                }
                else {
                    removeAttr(previousEl, "aria-hidden");
                }
            }
        }
        if (nodeId !== null) {
            var el = this.elements.get(nodeId);
            if (el)
                setAttr(el, "aria-hidden", "true");
        }
    };
    /**
     * Describe the focused text field on the host and hide its element; no-op unless
     * semantics changed.
     * @param force - apply even if semantics are unchanged (session start).
     */
    AccessibilityOverlay.prototype.syncEditingHost = function (tree, host, force) {
        var _a;
        if (!force && tree.semanticVersion === this.editingHostSemanticVersion)
            return;
        this.editingHostSemanticVersion = tree.semanticVersion;
        var node = tree.focusedNode();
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
            "aria-describedby": (node.hint && ((_a = this.descElements.get(node.id)) === null || _a === void 0 ? void 0 : _a.id)) || null,
        });
        this.setEditingHostNode(node.id);
    };
    /** True while the editing host stands in for a node's element. */
    AccessibilityOverlay.prototype.hasEditingHost = function () {
        return this.editingHostNodeId !== null;
    };
    /**
     * Undo the stand-in; if the host still has DOM focus, move it to the focused node's
     * element so AT announces it.
     */
    AccessibilityOverlay.prototype.releaseEditingHost = function (tree, host) {
        var _a;
        host === null || host === void 0 ? void 0 : host.resetDecoration();
        this.setEditingHostNode(null);
        this.editingHostSemanticVersion = -1;
        if (!(host === null || host === void 0 ? void 0 : host.hasDomFocus()))
            return;
        var focusedNodeId = (_a = tree === null || tree === void 0 ? void 0 : tree.focusedNode()) === null || _a === void 0 ? void 0 : _a.id;
        if (focusedNodeId !== undefined)
            this.focusNodeElement(focusedNodeId);
    };
    /** Move DOM focus onto a node's element. No-op for a node with no element. */
    AccessibilityOverlay.prototype.focusNodeElement = function (nodeId) {
        var el = this.elements.get(nodeId);
        if (!el)
            return;
        this.focusElementInPlace(el);
    };
    // The overlay is positioned outside the canvas's scroll chain, so a plain focus()
    // would scroll the root instead; scroll the canvas into view through its real ancestors.
    AccessibilityOverlay.prototype.focusElementInPlace = function (el) {
        var _a, _b;
        this.syncContainerBeforeFocus();
        el.focus({ preventScroll: true });
        (_b = (_a = this.canvas).scrollIntoView) === null || _b === void 0 ? void 0 : _b.call(_a, {
            block: "nearest",
            inline: "nearest",
            behavior: "instant",
        });
        // The scroll moved the canvas; re-align now rather than after the observer throttle.
        this.syncContainerGeometry();
        this.observePosition();
    };
    AccessibilityOverlay.prototype.getSemanticOverlayContainer = function () {
        return this.container;
    };
    // ---- Container lifecycle ----
    // Keep the a11y tree overlay matched to the canvas's position and size:
    // 1. The canvas resized           — ResizeObserver
    // 2. The canvas's parent resized   — ResizeObserver
    // 3. The window resized            — resize event
    // 4. The canvas moved/drifted      — IntersectionObserver (see observePosition)
    AccessibilityOverlay.prototype.attachPositionObservers = function () {
        var _this = this;
        this.canvasResizeObserver = new ResizeObserver(function () { return _this.scheduleReposition(); });
        this.canvasResizeObserver.observe(this.canvas);
        var parent = this.canvas.parentElement;
        if (parent) {
            this.parentResizeObserver = new ResizeObserver(function () { return _this.scheduleReposition(); });
            this.parentResizeObserver.observe(parent);
        }
        window.addEventListener("resize", this._onWindowResize);
        this.observePosition();
    };
    /**
     * Arms an IntersectionObserver whose root box is bounded to the canvas, so it
     * fires when the canvas moves relative to the viewport — position drift that
     * no ResizeObserver reports. Lets us re-sync the overlay container on a move
     * instead of recalculating the canvas bounding box every frame.
     */
    AccessibilityOverlay.prototype.observePosition = function () {
        var _this = this;
        var _a;
        if (typeof IntersectionObserver === "undefined")
            return;
        (_a = this.positionObserver) === null || _a === void 0 ? void 0 : _a.disconnect();
        this.positionObserver = null;
        var rect = this.canvas.getBoundingClientRect();
        // Can't frame a zero-area element; it will re-arm on the next reposition.
        if (!rect.width || !rect.height)
            return;
        // Shrink the viewport root box down to exactly the canvas: a negative inset
        // from each viewport edge to the matching canvas edge, in CSS shorthand
        // order (top, right, bottom, left). Rounded so sub-pixel jitter doesn't trip
        // the 1.0 threshold.
        var insetToPx = function (v) { return "".concat(-Math.round(v), "px"); };
        var rootMargin = [
            rect.top, // top:    viewport top → canvas top
            window.innerWidth - rect.right, // right:  viewport right → canvas right
            window.innerHeight - rect.bottom, // bottom: viewport bottom → canvas bottom
            rect.left, // left:   viewport left → canvas left
        ]
            .map(insetToPx)
            .join(" ");
        // The observer emits an initial notification for the current (contained)
        // state; ignore that and only react to a subsequent move.
        var armed = false;
        this.positionObserver = new IntersectionObserver(function () {
            if (!armed) {
                armed = true;
                return;
            }
            _this.scheduleReposition();
        }, { threshold: 1.0, rootMargin: rootMargin });
        this.positionObserver.observe(this.canvas);
    };
    AccessibilityOverlay.prototype.scheduleReposition = function () {
        var _this = this;
        // A resize/move may have changed canvas size/scale/position; force a
        // transform recompute on the next frame's update.
        this._geometryDirty = true;
        if (this.repositionTimer !== null)
            return;
        this.repositionTimer = setTimeout(function () {
            _this.repositionTimer = null;
            _this.syncContainerGeometry();
            // Re-arm the position observer at the canvas's new location.
            _this.observePosition();
        }, 500); // Throttle to avoid rapid style recalculations
    };
    /** Returns true when the container's size changed (node transforms need recomputing). */
    AccessibilityOverlay.prototype.syncContainerGeometry = function () {
        var rect = this.canvas.getBoundingClientRect();
        var _a = (0,_utils_canvasOffset__WEBPACK_IMPORTED_MODULE_1__.canvasOffset)(this.canvas), top = _a.top, left = _a.left;
        var sizeChanged = rect.width !== this.lastCanvasPositioning.width ||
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
    };
    /**
     * Re-align the container right before focusing one of its elements. The position
     * observer re-syncs after scrolling on a throttle; focusing an element while the
     * container is stale would make the browser scroll the page to where it sits.
     */
    AccessibilityOverlay.prototype.syncContainerBeforeFocus = function () {
        if (this.syncContainerGeometry())
            this._geometryDirty = true;
    };
    AccessibilityOverlay.prototype.createContainer = function (canvas) {
        var _a, _b;
        var container = document.createElement("div");
        container.id = "rive-a11y-".concat(this.instanceId);
        container.setAttribute("role", "region");
        container.setAttribute("aria-label", (_b = (_a = this.semanticsOptions) === null || _a === void 0 ? void 0 : _a.riveCanvasLabel) !== null && _b !== void 0 ? _b : "Rive animation");
        // Size to the canvas's CSS layout box, not the parent container.
        var rect = canvas.getBoundingClientRect();
        var _c = (0,_utils_canvasOffset__WEBPACK_IMPORTED_MODULE_1__.canvasOffset)(this.canvas), top = _c.top, left = _c.left;
        container.style.cssText = [
            "position:absolute",
            "top:".concat(top, "px"),
            "left:".concat(left, "px"),
            "line-height:normal",
            "font-size:16px",
            "width:".concat(rect.width, "px"),
            "height:".concat(rect.height, "px"),
            "overflow:hidden",
            "pointer-events:none",
            // Visually hidden but still in the accessibility tree.
            // `display:none` and `visibility:hidden` would hide from AT.
            "opacity:0",
        ].join(";");
        canvas.insertAdjacentElement("afterend", container);
        return container;
    };
    /**
     * Returns what changed since the last update, or null if nothing changed.
     *
     * Callers use this to avoid recomputing the (relatively expensive)
     * artboard→canvas transform on frames where only node bounds changed in the
     * tree: the transform only needs recomputing when `layoutChanged` is true.
     */
    AccessibilityOverlay.prototype.needsUpdate = function (tree) {
        var semanticChanged = tree.semanticVersion !== this.lastSemanticVersion;
        var nodeGeometryChanged = tree.geometryVersion !== this.lastGeometryVersion;
        var layoutChanged = this._geometryDirty || !this.transformContainer;
        if (!semanticChanged && !nodeGeometryChanged && !layoutChanged)
            return null;
        return { semanticChanged: semanticChanged, nodeGeometryChanged: nodeGeometryChanged, layoutChanged: layoutChanged };
    };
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
    AccessibilityOverlay.prototype.update = function (tree, forwardMat, dpr, artboardBounds, change) {
        var overlayChange = change !== null && change !== void 0 ? change : this.needsUpdate(tree);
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
    };
    AccessibilityOverlay.prototype.performUpdate = function (tree, forwardMat, dpr, artboardBounds, change) {
        var _a;
        var semanticChanged = change.semanticChanged, nodeGeometryChanged = change.nodeGeometryChanged;
        // Per-node change sets only describe the most recent applyDiff. If more
        // than one semantic version elapsed since our last update (first build,
        // or a diff we never consumed), fall back to re-applying attributes on
        // every node rather than trusting an incomplete set.
        var reapplyAllAttributes = tree.semanticVersion - this.lastSemanticVersion > 1;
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
            var rootEl = (_a = this.transformContainer) !== null && _a !== void 0 ? _a : this.container;
            var activeIds_1 = new Set();
            this.rebuildChildren(rootEl, tree.roots, tree, 0, // parentLeft in artboard space (transform container origin)
            0, // parentTop  in artboard space
            activeIds_1, reapplyAllAttributes);
            var staleIds_2 = [];
            this.elements.forEach(function (_el, id) {
                if (!activeIds_1.has(id))
                    staleIds_2.push(id);
            });
            for (var _i = 0, staleIds_1 = staleIds_2; _i < staleIds_1.length; _i++) {
                var id = staleIds_1[_i];
                var el = this.elements.get(id);
                if (el && el.parentNode)
                    el.parentNode.removeChild(el);
                this.elements.delete(id);
                var desc = this.descElements.get(id);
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
    };
    /** Remove the overlay from the DOM entirely. */
    AccessibilityOverlay.prototype.destroy = function () {
        var _a, _b, _c;
        if (this.repositionTimer !== null) {
            clearTimeout(this.repositionTimer);
            this.repositionTimer = null;
        }
        window.removeEventListener("resize", this._onWindowResize);
        (_a = this.canvasResizeObserver) === null || _a === void 0 ? void 0 : _a.disconnect();
        (_b = this.parentResizeObserver) === null || _b === void 0 ? void 0 : _b.disconnect();
        (_c = this.positionObserver) === null || _c === void 0 ? void 0 : _c.disconnect();
        if (this.container.parentNode) {
            this.container.parentNode.removeChild(this.container);
        }
        this.elements.clear();
        this.descElements.clear();
        this.pendingTextGeometry.length = 0;
    };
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
    AccessibilityOverlay.prototype.rebuildChildren = function (parentEl, childIds, tree, parentArtboardLeft, parentArtboardTop, activeIds, applyAllAttributes) {
        for (var i = 0; i < childIds.length; i++) {
            var nodeId = childIds[i];
            var nodeData = tree.nodeById(nodeId);
            if (!nodeData)
                continue;
            activeIds.add(nodeId);
            var el = this.elements.get(nodeId);
            var isNew = !el;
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
            var currentChild = parentEl.children[i];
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
                var active = document.activeElement;
                // While focus is inside one of our modal dialogs, don't pull it back
                // out to a background node.
                var focusedModal = active === null || active === void 0 ? void 0 : active.closest('[aria-modal="true"]');
                var trappedByModal = !!focusedModal &&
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
    };
    /**
     * Reposition only the subtrees whose bounds changed in the latest diff.
     * Descendants are included because node CSS positions are parent-relative.
     */
    AccessibilityOverlay.prototype.updateGeometryForChangedNodes = function (tree) {
        var _a, _b;
        for (var _i = 0, _c = Array.from(tree.geometryChangedIds); _i < _c.length; _i++) {
            var nodeId = _c[_i];
            var nodeData = tree.nodeById(nodeId);
            if (!nodeData)
                continue;
            var parentLeft = 0;
            var parentTop = 0;
            var parentEl = (_a = this.transformContainer) !== null && _a !== void 0 ? _a : this.container;
            if (nodeData.parentId >= 0) {
                var parent_1 = tree.nodeById(nodeData.parentId);
                if (parent_1) {
                    parentLeft = parent_1.minX;
                    parentTop = parent_1.minY;
                    parentEl = (_b = this.elements.get(nodeData.parentId)) !== null && _b !== void 0 ? _b : parentEl;
                }
            }
            this.updateNodeGeometrySubtree(tree, nodeId, parentLeft, parentTop, parentEl);
        }
    };
    AccessibilityOverlay.prototype.updateNodeGeometrySubtree = function (tree, nodeId, parentArtboardLeft, parentArtboardTop, _parentEl) {
        var nodeData = tree.nodeById(nodeId);
        if (!nodeData)
            return;
        var el = this.elements.get(nodeId);
        if (!el)
            return;
        this.applyPosition(el, nodeData, parentArtboardLeft, parentArtboardTop);
        for (var _i = 0, _a = nodeData.children; _i < _a.length; _i++) {
            var childId = _a[_i];
            this.updateNodeGeometrySubtree(tree, childId, nodeData.minX, nodeData.minY, el);
        }
    };
    /**
     * Whether the overlay may move focus now. Following focus already inside this
     * instance is always allowed; pulling it in from the host page is gated behind
     * allowFocusInterrupt (from the Rive class).
     */
    AccessibilityOverlay.prototype.canMoveFocus = function () {
        var active = document.activeElement;
        var focusAlreadyInScope = active === this.canvas || this.container.contains(active);
        return focusAlreadyInScope || this.allowFocusInterrupt;
    };
    /**
     * Move focus into a newly appeared modal/alert dialog so screen readers
     * announce and read its content (web ATs don't auto-enter a freshly mounted
     * dialog). Skips when focus can't move (see canMoveFocus) or a descendant
     * already holds it. The dialog's aria-modal keeps focus trapped inside.
     */
    AccessibilityOverlay.prototype.autoFocusDialogOnAppear = function (el, node, tree) {
        var _a;
        if (!isModalDialogRole(node.role, node.stateFlags))
            return;
        if (!this.canMoveFocus())
            return;
        // A descendant already holds focus — don't override it.
        var active = document.activeElement;
        if (active && active !== el && el.contains(active))
            return;
        var target = (_a = this.routeDefaultFocusTarget(node, tree)) !== null && _a !== void 0 ? _a : el;
        if (!target.hasAttribute("tabindex"))
            target.setAttribute("tabindex", "-1");
        if (document.activeElement !== target)
            target.focus({ preventScroll: true });
    };
    /**
     * Resolve the element assistive technologies (AT) should focus on appearance. Walks the subtree
     * depth-first and returns the first focusable node's host element, else the
     * inner <span> of the first labeled leaf. Container and unlabeled nodes are
     * descended into but never focused. Returns null if nothing qualifies.
     */
    AccessibilityOverlay.prototype.routeDefaultFocusTarget = function (node, tree) {
        var _a;
        for (var _i = 0, _b = node.children; _i < _b.length; _i++) {
            var childId = _b[_i];
            var child = tree.nodeById(childId);
            if (!child)
                continue;
            var childEl = this.elements.get(childId);
            // Focusable node → its host element (even if it has children).
            if (childEl && isFocusableNode(child))
                return childEl;
            // Container or unlabeled node → descend without focusing it.
            if (child.children.length > 0 || !child.label) {
                var nested = this.routeDefaultFocusTarget(child, tree);
                if (nested)
                    return nested;
                continue;
            }
            // Labeled leaf → its inner label span.
            if (childEl) {
                return (_a = childEl.querySelector(":scope > span")) !== null && _a !== void 0 ? _a : childEl;
            }
        }
        return null;
    };
    Object.defineProperty(AccessibilityOverlay.prototype, "nodeIdPrefix", {
        // ---- Element creation ----
        /** Shared `id` prefix for all semantic node elements of this instance. */
        get: function () {
            return "rive-".concat(this.instanceId, "-sem-");
        },
        enumerable: false,
        configurable: true
    });
    /** Recover the semantic node ID from an overlay element, or null. */
    AccessibilityOverlay.prototype.nodeIdFromElement = function (el) {
        if (!el.id.startsWith(this.nodeIdPrefix))
            return null;
        var raw = el.id.slice(this.nodeIdPrefix.length);
        // Guard the empty string explicitly: Number("") is 0, not NaN.
        if (!raw)
            return null;
        var id = Number(raw);
        return Number.isNaN(id) ? null : id;
    };
    AccessibilityOverlay.prototype.createElement = function (node) {
        var tag = tagForRole(node.role);
        var el = document.createElement(tag);
        el.id = "".concat(this.nodeIdPrefix).concat(node.id);
        el.style.cssText = BASE_NODE_STYLE;
        if (node.role === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.text) {
            // The positioned outer div is the AX element
            // VoiceOver uses for its highlight box; an inner <span> carries the text
            // without position:absolute (which would strip the span from VoiceOver's
            // bounds calculation).
            var textSpan = document.createElement("span");
            textSpan.style.cssText = SPAN_EXP;
            el.appendChild(textSpan);
        }
        this.attachActionHandlers(el, node);
        return el;
    };
    // ---- Action handlers ----
    /**
     * Wire arrow-key roving focus for a group member (tab, radio). Arrow keys
     * move focus to the next/previous member (wrapping), optionally Home/End jump
     * to first/last, and the newly focused member receives a tap action.
     */
    AccessibilityOverlay.prototype.attachRovingNav = function (el, opts) {
        var _this = this;
        el.addEventListener("keydown", function (e) {
            var target = null;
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
            var members = opts.members();
            var idx = members.indexOf(el);
            if (idx < 0)
                return;
            var n = members.length;
            var next = target === "next" ? members[(idx + 1) % n]
                : target === "prev" ? members[(idx - 1 + n) % n]
                    : target === "first" ? members[0]
                        : members[n - 1];
            if (next && next !== el) {
                _this.focusElementInPlace(next);
                var nextId = _this.nodeIdFromElement(next);
                if (nextId !== null)
                    _this.fireAction(nextId, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticActionType.tap);
            }
        });
    };
    AccessibilityOverlay.prototype.attachActionHandlers = function (el, node) {
        var _this = this;
        var role = node.role;
        var nodeId = node.id;
        if (isClickableRole(role)) {
            el.addEventListener("click", function () {
                _this.fireAction(nodeId, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticActionType.tap);
            });
            // Links activate on Enter only (Space scrolls the page per browser
            // convention). All other clickable roles accept both Enter and Space.
            var activationKeys_1 = role === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.link ? ["Enter"] : ["Enter", " "];
            el.addEventListener("keydown", function (e) {
                if (activationKeys_1.includes(e.key)) {
                    (0,_claimedKeyEvents__WEBPACK_IMPORTED_MODULE_0__.claimKeyEvent)(e);
                    _this.fireAction(nodeId, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticActionType.tap);
                }
            });
        }
        if (role === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.slider) {
            el.addEventListener("keydown", function (e) {
                if (e.key === "ArrowRight" || e.key === "ArrowUp") {
                    (0,_claimedKeyEvents__WEBPACK_IMPORTED_MODULE_0__.claimKeyEvent)(e);
                    _this.fireAction(nodeId, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticActionType.increase);
                }
                else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
                    (0,_claimedKeyEvents__WEBPACK_IMPORTED_MODULE_0__.claimKeyEvent)(e);
                    _this.fireAction(nodeId, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticActionType.decrease);
                }
            });
        }
        if (role === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.tab) {
            this.attachRovingNav(el, {
                includeHomeEnd: true,
                members: function () {
                    var parent = el.parentElement;
                    if (!parent)
                        return [];
                    return Array.from(parent.children).filter(function (c) {
                        return c instanceof HTMLElement && c.getAttribute("role") === "tab";
                    });
                },
            });
        }
        if (role === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.radioButton) {
            this.attachRovingNav(el, {
                includeHomeEnd: false,
                members: function () {
                    var _a;
                    var group = (_a = el.closest('[role="radiogroup"]')) !== null && _a !== void 0 ? _a : el.parentElement;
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
            el.addEventListener("focus", function () {
                _this.requestFocus(nodeId);
            });
        }
    };
    // ---- Attribute application ----
    AccessibilityOverlay.prototype.isAriaHidden = function (node) {
        var role = node.role;
        var flags = node.stateFlags;
        // Hide from AT when explicitly hidden, or when an image has no accessible
        // name — a nameless role="img" is a WCAG 1.1.1 violation; treat it as
        // decorative instead.
        var isDecorativeImage = role === _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.image && !node.label;
        // The <input> proxy is the accessible element for the node it stands in for.
        var isEditingHostStandIn = node.id === this.editingHostNodeId;
        return ((0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(flags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.Hidden) ||
            // Obscured text fields stay reachable (value withheld, like a native password input).
            ((0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(flags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.Obscured) && role !== _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.textField) ||
            isDecorativeImage ||
            isEditingHostStandIn);
    };
    AccessibilityOverlay.prototype.applyAttributes = function (el, node) {
        var _a, _b, _c;
        this.appliedNodes.set(el, node);
        var role = node.role;
        var flags = node.stateFlags;
        var traits = node.traitFlags;
        // Role
        var ariaRole = ariaRoleForSemantic(role);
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
                var numericValue = parseFloat(node.value);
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
            var descId = "rive-".concat(this.instanceId, "-desc-").concat(node.id);
            var descEl = this.descElements.get(node.id);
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
            var staleDesc = this.descElements.get(node.id);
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
            var textSpan = (_a = el.querySelector(":scope > span")) !== null && _a !== void 0 ? _a : el;
            var text = (_b = node.label) !== null && _b !== void 0 ? _b : "";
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
            var checkState = (0,_types__WEBPACK_IMPORTED_MODULE_2__.checkStateOf)(flags);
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
                var value = (0,_types__WEBPACK_IMPORTED_MODULE_2__.hasState)(flags, _types__WEBPACK_IMPORTED_MODULE_2__.SemanticState.Obscured) ? "" : ((_c = node.value) !== null && _c !== void 0 ? _c : "");
                if (el.textContent !== value)
                    el.textContent = value;
            }
            else {
                // A value rendered earlier (before the node had children) must not linger,
                // least of all once the field turns Obscured.
                for (var _i = 0, _d = Array.from(el.childNodes); _i < _d.length; _i++) {
                    var child = _d[_i];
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
    };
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
    AccessibilityOverlay.prototype.applyPosition = function (el, node, parentArtboardLeft, parentArtboardTop) {
        // Clamp each node's rect to the artboard viewport before computing CSS.
        // Without this, nodes whose artboard bounds exceed the artboard (e.g. a
        // scroll list container whose height is the full content, not the viewport)
        // produce CSS heights that overflow the transform container. WebKit then
        // unions all descendant AX rects and extends the container's AX origin
        // above the canvas regardless of overflow:hidden on ancestors.
        var ab = this._artboardBounds;
        var clampedMinX = Math.max(node.minX, ab.minX);
        var clampedMinY = Math.max(node.minY, ab.minY);
        var clampedMaxX = Math.min(node.maxX, ab.maxX);
        var clampedMaxY = Math.min(node.maxY, ab.maxY);
        var elLeft = clampedMinX - parentArtboardLeft;
        var elTop = clampedMinY - parentArtboardTop;
        var elWidth = Math.max(0, clampedMaxX - clampedMinX);
        var elHeight = Math.max(0, clampedMaxY - clampedMinY);
        var tx = Math.round(elLeft);
        var ty = Math.round(elTop);
        var pxWidth = Math.round(elWidth) + "px";
        var pxHeight = Math.round(elHeight) + "px";
        // Use left/top layout properties for positioning. VoiceOver reliably
        // handles layout position + a single ancestor CSS transform (the transform
        // container). Chaining CSS transforms across multiple stacking contexts
        // (transform container → node identity → item translate) caused VoiceOver
        // to compute the correct SIZE but wrong POSITION. Artboard clamping above
        // guarantees tx/ty are always ≥ 0, so the negative-top overflow problem
        // that originally prompted the switch to CSS transforms no longer applies.
        var pxLeft = tx + "px";
        var pxTop = ty + "px";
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
    };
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
    AccessibilityOverlay.prototype.flushTextGeometry = function () {
        var _a;
        if (this.pendingTextGeometry.length === 0)
            return;
        // Phase 1 — writes: reset spans to their natural size for measurement.
        // The previous pass's scale must be cleared, or the rect reads below
        // would measure the scaled span and compound the correction.
        var toMeasure = [];
        for (var _i = 0, _b = this.pendingTextGeometry; _i < _b.length; _i++) {
            var host = _b[_i];
            var span = (_a = host.querySelector(":scope > span")) !== null && _a !== void 0 ? _a : host;
            var key = "".concat(host.style.width, "|").concat(host.style.height, "|").concat(span.textContent);
            if (this.textGeometryKeys.get(host) === key)
                continue;
            span.style.width = "auto";
            span.style.height = "auto";
            span.style.transformOrigin = "0 0";
            span.style.transform = "";
            toMeasure.push({ host: host, span: span, key: key });
        }
        this.pendingTextGeometry.length = 0;
        // Phase 2 — reads: one layout pass covers every rect measurement.
        var transforms = toMeasure.map(function (_a) {
            var host = _a.host, span = _a.span;
            var parentRect = host.getBoundingClientRect();
            var natural = span.getBoundingClientRect();
            if (natural.width > 0 && natural.height > 0) {
                var scaleX = parentRect.width / natural.width;
                var scaleY = parentRect.height / natural.height;
                return "scale(".concat(scaleX, ", ").concat(scaleY, ")");
            }
            return "none";
        });
        // Phase 3 — writes: apply all transforms.
        for (var i = 0; i < toMeasure.length; i++) {
            var _c = toMeasure[i], host = _c.host, span = _c.span, key = _c.key;
            span.style.transform = transforms[i];
            this.textGeometryKeys.set(host, key);
        }
    };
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
    AccessibilityOverlay.prototype.syncTransformContainer = function (forwardMat, dpr, artboardBounds) {
        if (!this.transformContainer) {
            var tc = document.createElement("div");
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
        var w = artboardBounds.maxX - artboardBounds.minX;
        var h = artboardBounds.maxY - artboardBounds.minY;
        this.transformContainer.style.width = Math.round(w) + "px";
        this.transformContainer.style.height = Math.round(h) + "px";
        // Backing-store pixels → CSS pixels. Measured rather than 1/dpr: a canvas can be
        // stretched by CSS, or have a stale backing store after a resize, and the drawn
        // content follows the CSS box either way. Equal to 1/dpr when they match.
        var cssWidth = this.lastCanvasPositioning.width;
        var cssHeight = this.lastCanvasPositioning.height;
        var fallback = 1 / (dpr || 1);
        var sx = this.canvas.width > 0 && cssWidth > 0 ? cssWidth / this.canvas.width : fallback;
        var sy = this.canvas.height > 0 && cssHeight > 0 ? cssHeight / this.canvas.height : fallback;
        var a = forwardMat.xx * sx;
        var b = forwardMat.xy * sy;
        var c = forwardMat.yx * sx;
        var d = forwardMat.yy * sy;
        var tx = forwardMat.tx * sx;
        var ty = forwardMat.ty * sy;
        this.transformContainer.style.transform =
            "matrix(".concat(a, ",").concat(b, ",").concat(c, ",").concat(d, ",").concat(tx, ",").concat(ty, ")");
    };
    return AccessibilityOverlay;
}());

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
var ARIA_EXPANDED_ROLES = new Set([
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
var ARIA_SELECTED_ROLES = new Set([
    _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.tab,
]);
/** aria-checked: checkbox, radio, switch. */
var ARIA_CHECKED_ROLES = new Set([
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
var ARIA_MIXED_ROLES = new Set([
    _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.checkbox,
]);
/**
 * aria-pressed: button only. switch is a button subclass in ARIA but uses
 * aria-checked (not aria-pressed) for its on/off state — it is intentionally
 * excluded here and handled separately in the Toggleable block.
 */
var ARIA_PRESSED_ROLES = new Set([
    _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.button,
]);
/** aria-required: checkbox, textbox, radiogroup. */
var ARIA_REQUIRED_ROLES = new Set([
    _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.checkbox,
    _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.textField,
    _types__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.radioGroup,
]);
// ---------------------------------------------------------------------------
/** Style for visually-hidden description spans used with aria-describedby. */
var DESC_SPAN_STYLE = [
    "position:absolute",
    "width:1px",
    "height:1px",
    "overflow:hidden",
    "pointer-events:none",
    "left:-9999px",
].join(";");
var BASE_NODE_STYLE = [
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
var SPAN_EXP = [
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
/* 11 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   claimKeyEvent: () => (/* binding */ claimKeyEvent),
/* harmony export */   isKeyEventClaimed: () => (/* binding */ isKeyEventClaimed)
/* harmony export */ });
var claimed = new WeakSet();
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
/* 12 */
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
    var top = canvas.offsetTop;
    var left = canvas.offsetLeft;
    var offsetParent = canvas.offsetParent;
    if (!offsetParent)
        return { top: top, left: left };
    for (var el = canvas.parentElement; el && el !== offsetParent; el = el.parentElement) {
        top -= el.scrollTop;
        left -= el.scrollLeft;
    }
    return { top: top, left: left };
}


/***/ }),
/* 13 */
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
/* harmony import */ var _registerTouchInteractions__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(14);
/* harmony import */ var _registerKeyboardInteractions__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(16);
/* harmony import */ var _gamepadInteractions__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(19);
/* harmony import */ var _sanitizeUrl__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(21);
/* harmony import */ var _finalizationRegistry__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(22);
/* harmony import */ var _riveFont__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(23);








/***/ }),
/* 14 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   registerTouchInteractions: () => (/* binding */ registerTouchInteractions)
/* harmony export */ });
/* harmony import */ var _wheelMomentum__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(15);
var _this = undefined;

// A detented wheel reports lines; the runtime wants pixels.
var PIXELS_PER_LINE = 16;
// ScrollPhase.update and ScrollPhase.momentum. The DOM reports no gesture
// phase, so the runtime closes the gesture once it goes quiet.
var SCROLL_PHASE_UPDATE = 1;
var SCROLL_PHASE_MOMENTUM = 3;
/**
 * Pointer state per canvas. It outlives a single registration, because Rive
 * re-registers the listeners (on play and pause) while a finger can still be
 * down, or between a right press and its context menu event.
 */
var touchStateByCanvas = new WeakMap();
/**
 * Extracts ClientCoordinates from a TouchList, respecting multi-touch vs.
 * single-touch mode. In single-touch mode, only the touch matching
 * primaryTouchId is returned (or the first touch when primaryTouchId is null).
 */
var getTouchCoordinates = function (changedTouches, enableMultiTouch, primaryTouchId) {
    var _a;
    var coordinates = [];
    if (enableMultiTouch) {
        for (var i = 0; i < changedTouches.length; i++) {
            var touch = changedTouches[i];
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
        var primaryTouch = primaryTouchId !== null
            ? (_a = Array.from(changedTouches).find(function (t) { return t.identifier === primaryTouchId; })) !== null && _a !== void 0 ? _a : null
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
var RivePointerButton = {
    primary: 0,
    secondary: 1,
    middle: 2,
};
/**
 * The runtime's PointerButton for each DOM MouseEvent.button (left 0,
 * middle 1, right 2), which numbers middle and right the other way round.
 */
var DOM_TO_POINTER_BUTTON = [
    RivePointerButton.primary, // DOM 0: left
    RivePointerButton.middle, // DOM 1: middle
    RivePointerButton.secondary, // DOM 2: right
];
/**
 * The pointer button a press or release is for, as the runtime numbers them.
 * Touch is always primary. Null for buttons a listener can't be bound to, such
 * as back and forward.
 */
var pointerButtonOf = function (event) {
    var _a;
    return event instanceof MouseEvent
        ? ((_a = DOM_TO_POINTER_BUTTON[event.button]) !== null && _a !== void 0 ? _a : null)
        : RivePointerButton.primary;
};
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
var getClientCoordinates = function (event, isTouchScrollEnabled, enableMultiTouch, primaryTouchId) {
    var _a;
    var touchEvent = event;
    if ((_a = touchEvent.changedTouches) === null || _a === void 0 ? void 0 : _a.length) {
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
var registerTouchInteractions = function (_a) {
    var _b;
    var canvas = _a.canvas, artboard = _a.artboard, _c = _a.stateMachines, stateMachines = _c === void 0 ? [] : _c, renderer = _a.renderer, rive = _a.rive, fit = _a.fit, alignment = _a.alignment, _d = _a.isTouchScrollEnabled, isTouchScrollEnabled = _d === void 0 ? false : _d, _e = _a.dispatchPointerExit, dispatchPointerExit = _e === void 0 ? true : _e, _f = _a.enableMultiTouch, enableMultiTouch = _f === void 0 ? false : _f, _g = _a.layoutScaleFactor, layoutScaleFactor = _g === void 0 ? 1.0 : _g, advanceAndDrain = _a.advanceAndDrain, wake = _a.wake, summonKeyboard = _a.summonKeyboard, isTextProxyFocused = _a.isTextProxyFocused;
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
    for (var _i = 0, stateMachines_1 = stateMachines; _i < stateMachines_1.length; _i++) {
        var stateMachine = stateMachines_1[_i];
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
    var _prevEventType = null;
    var _syntheticEventsActive = false;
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
    var _touchState = (_b = touchStateByCanvas.get(canvas)) !== null && _b !== void 0 ? _b : {
        touches: new Map(),
        primaryTouchId: null,
        secondaryPressTaken: false,
    };
    touchStateByCanvas.set(canvas, _touchState);
    var _activeTouches = _touchState.touches;
    /**
     * A finger can lift while no listeners are registered (after stop(), say),
     * so its touchend never arrives. A touchstart or touchmove lists every
     * finger still down in `touches`; forget the rest.
     */
    var forgetLiftedTouches = function (_a) {
        var _b;
        var touches = _a.touches, changedTouches = _a.changedTouches;
        if (!touches) {
            return;
        }
        var down = new Set();
        for (var i = 0; i < touches.length; i++) {
            down.add(touches[i].identifier);
        }
        for (var i = 0; i < ((_b = changedTouches === null || changedTouches === void 0 ? void 0 : changedTouches.length) !== null && _b !== void 0 ? _b : 0); i++) {
            down.add(changedTouches[i].identifier);
        }
        _activeTouches.forEach(function (_, identifier) {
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
    var mapToArtboard = function (boundingRect, points) {
        var forwardMatrix = rive.computeAlignment(fit, alignment, {
            minX: 0,
            minY: 0,
            maxX: boundingRect.width,
            maxY: boundingRect.height,
        }, artboard.bounds, layoutScaleFactor);
        var invertedMatrix = new rive.Mat2D();
        forwardMatrix.invert(invertedMatrix);
        var mapped = points.map(function (_a) {
            var clientX = _a.clientX, clientY = _a.clientY;
            var canvasX = clientX - boundingRect.left;
            var canvasY = clientY - boundingRect.top;
            var canvasCoordinatesVector = new rive.Vec2D(canvasX, canvasY);
            var transformedVector = rive.mapXY(invertedMatrix, canvasCoordinatesVector);
            var point = { x: transformedVector.x(), y: transformedVector.y() };
            transformedVector.delete();
            canvasCoordinatesVector.delete();
            return point;
        });
        invertedMatrix.delete();
        forwardMatrix.delete();
        return mapped;
    };
    var processEventCallback = function (event) {
        var _a, _b;
        // Exit early out of all synthetic mouse events
        // https://stackoverflow.com/questions/9656990/how-to-prevent-simulated-mouse-events-in-mobile-browsers
        // https://stackoverflow.com/questions/25572070/javascript-touchend-versus-click-dilemma
        if (_syntheticEventsActive && event instanceof MouseEvent) {
            if (event.type === "mousedown" && (isTextProxyFocused === null || isTextProxyFocused === void 0 ? void 0 : isTextProxyFocused())) {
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
        var boundingRect = event.currentTarget.getBoundingClientRect();
        if (event.type === "touchstart" || event.type === "touchmove") {
            forgetLiftedTouches(event);
        }
        // On touchstart in single-touch mode, record the first new finger as the primary
        // touch if we aren't already tracking one.
        if (!enableMultiTouch && event.type === "touchstart" && _touchState.primaryTouchId === null) {
            var firstTouch = (_a = event.changedTouches) === null || _a === void 0 ? void 0 : _a[0];
            if (firstTouch) {
                _touchState.primaryTouchId = firstTouch.identifier;
            }
        }
        var coordinateSets = getClientCoordinates(event, isTouchScrollEnabled, enableMultiTouch, enableMultiTouch ? null : _touchState.primaryTouchId);
        var positionedSets = coordinateSets.filter(function (coordinateSet) { return coordinateSet.clientX || coordinateSet.clientY; });
        mapToArtboard(boundingRect, positionedSets).forEach(function (point, i) {
            positionedSets[i].transformedX = point.x;
            positionedSets[i].transformedY = point.y;
        });
        // Only a touchstart the scene saw starts tracking a touch, so a finger
        // that single-touch mode ignored can never be ended by a cancel. Any
        // finger that lifts stops being tracked, whether or not the scene saw it.
        if (event.type === "touchend") {
            var lifted = (_b = event.changedTouches) !== null && _b !== void 0 ? _b : [];
            for (var i = 0; i < lifted.length; i++) {
                _activeTouches.delete(lifted[i].identifier);
            }
        }
        else if (event.type === "touchstart" || event.type === "touchmove") {
            coordinateSets.forEach(function (_a) {
                var clientX = _a.clientX, clientY = _a.clientY, identifier = _a.identifier;
                var tracked = _activeTouches.has(identifier);
                if (event.type === "touchstart" && !tracked) {
                    _activeTouches.set(identifier, { clientX: clientX, clientY: clientY });
                }
                else if (tracked && (clientX || clientY)) {
                    _activeTouches.set(identifier, { clientX: clientX, clientY: clientY });
                }
            });
        }
        var button = pointerButtonOf(event);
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
                var _loop_1 = function (stateMachine) {
                    if (dispatchPointerExit) {
                        coordinateSets.forEach(function (coordinateSet) {
                            stateMachine.pointerExit(coordinateSet.transformedX, coordinateSet.transformedY, coordinateSet.identifier);
                        });
                    }
                    else {
                        coordinateSets.forEach(function (coordinateSet) {
                            stateMachine.pointerMove(coordinateSet.transformedX, coordinateSet.transformedY, coordinateSet.identifier);
                        });
                    }
                };
                for (var _i = 0, stateMachines_2 = stateMachines; _i < stateMachines_2.length; _i++) {
                    var stateMachine = stateMachines_2[_i];
                    _loop_1(stateMachine);
                }
                wake === null || wake === void 0 ? void 0 : wake();
                break;
            // Pointer moving/hovering on the canvas
            case "touchmove":
            case "mouseover":
            case "mousemove": {
                var _loop_2 = function (stateMachine) {
                    coordinateSets.forEach(function (coordinateSet) {
                        stateMachine.pointerMove(coordinateSet.transformedX, coordinateSet.transformedY, coordinateSet.identifier);
                    });
                };
                for (var _c = 0, stateMachines_3 = stateMachines; _c < stateMachines_3.length; _c++) {
                    var stateMachine = stateMachines_3[_c];
                    _loop_2(stateMachine);
                }
                wake === null || wake === void 0 ? void 0 : wake();
                break;
            }
            // Pointer click initiated but not released yet on the canvas
            case "touchstart":
            case "mousedown": {
                if (button === null) {
                    break;
                }
                _touchState.secondaryPressTaken = false;
                var _loop_3 = function (stateMachine) {
                    coordinateSets.forEach(function (_a) {
                        var transformedX = _a.transformedX, transformedY = _a.transformedY, identifier = _a.identifier;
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
                };
                for (var _d = 0, stateMachines_4 = stateMachines; _d < stateMachines_4.length; _d++) {
                    var stateMachine = stateMachines_4[_d];
                    _loop_3(stateMachine);
                }
                // Advance the state machine immediately so pointer down(s) takes effect synchronously
                advanceAndDrain(0, { pointerDown: true });
                break;
            }
            // Pointer click released on the canvas
            case "touchend": {
                var _loop_4 = function (stateMachine) {
                    coordinateSets.forEach(function (coordinateSet) {
                        stateMachine.pointerUp(coordinateSet.transformedX, coordinateSet.transformedY, coordinateSet.identifier);
                        stateMachine.pointerExit(coordinateSet.transformedX, coordinateSet.transformedY, coordinateSet.identifier);
                    });
                };
                for (var _e = 0, stateMachines_5 = stateMachines; _e < stateMachines_5.length; _e++) {
                    var stateMachine = stateMachines_5[_e];
                    _loop_4(stateMachine);
                }
                // Advance the state machine immediately so pointer up(s) takes effect synchronously
                advanceAndDrain(0);
                // Still inside the touch gesture — summon the keyboard if the tap focused a
                // text input
                summonKeyboard === null || summonKeyboard === void 0 ? void 0 : summonKeyboard();
                // Release the primary touch lock once that finger lifts so the next
                // touchstart can claim a new primary finger.
                if (!enableMultiTouch &&
                    coordinateSets.some(function (c) { return c.identifier === _touchState.primaryTouchId; })) {
                    _touchState.primaryTouchId = null;
                }
                break;
            }
            case "mouseup": {
                if (button === null) {
                    break;
                }
                var _loop_5 = function (stateMachine) {
                    coordinateSets.forEach(function (coordinateSet) {
                        stateMachine.pointerUp(coordinateSet.transformedX, coordinateSet.transformedY, coordinateSet.identifier, button);
                    });
                };
                for (var _f = 0, stateMachines_6 = stateMachines; _f < stateMachines_6.length; _f++) {
                    var stateMachine = stateMachines_6[_f];
                    _loop_5(stateMachine);
                }
                // Advance the state machine immediately so pointer up(s) takes effect synchronously
                advanceAndDrain(0);
                summonKeyboard === null || summonKeyboard === void 0 ? void 0 : summonKeyboard();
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
    var touchCancelCallback = function (event) {
        var _a, _b;
        var cancelled = new Set();
        var changedTouches = (_a = event.changedTouches) !== null && _a !== void 0 ? _a : [];
        for (var i = 0; i < changedTouches.length; i++) {
            var _c = changedTouches[i], identifier = _c.identifier, clientX = _c.clientX, clientY = _c.clientY;
            // Touches the scene never saw (a secondary finger in single-touch
            // mode, or one that already ended) are not tracked.
            if (!_activeTouches.has(identifier)) {
                continue;
            }
            cancelled.add(identifier);
            if (clientX || clientY) {
                _activeTouches.set(identifier, { clientX: clientX, clientY: clientY });
            }
        }
        // A cancel can name only some of the touches, or none. `touches` lists
        // every finger still down, so end any tracked touch missing from it.
        var down = new Set();
        var touches = (_b = event.touches) !== null && _b !== void 0 ? _b : [];
        for (var i = 0; i < touches.length; i++) {
            down.add(touches[i].identifier);
        }
        _activeTouches.forEach(function (_, identifier) {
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
        var identifiers = Array.from(cancelled);
        var points = mapToArtboard(event.currentTarget.getBoundingClientRect(), identifiers.map(function (identifier) { return _activeTouches.get(identifier); }));
        identifiers.forEach(function (identifier) { return _activeTouches.delete(identifier); });
        var _loop_6 = function (stateMachine) {
            identifiers.forEach(function (identifier, i) {
                var _a = points[i], x = _a.x, y = _a.y;
                stateMachine.pointerUp(x, y, identifier);
                stateMachine.pointerExit(x, y, identifier);
            });
        };
        for (var _i = 0, stateMachines_7 = stateMachines; _i < stateMachines_7.length; _i++) {
            var stateMachine = stateMachines_7[_i];
            _loop_6(stateMachine);
        }
        // Advance immediately so the release takes effect synchronously
        advanceAndDrain(0);
    };
    /**
     * Keeps the browser's context menu from opening where the content listens
     * to the secondary button, so a right click there goes to Rive alone.
     * Elsewhere the menu opens as usual.
     */
    var contextMenuCallback = function (event) {
        // The press may have moved or hidden its listener before this event, so
        // a right press Rive took keeps the menu closed even with nothing there now.
        if (_touchState.secondaryPressTaken) {
            _touchState.secondaryPressTaken = false;
            event.preventDefault();
            return;
        }
        var point = mapToArtboard(event.currentTarget.getBoundingClientRect(), [event])[0];
        if (stateMachines.some(function (stateMachine) {
            return stateMachine.listensToButtonAt(point.x, point.y, RivePointerButton.secondary);
        })) {
            event.preventDefault();
        }
    };
    /**
     * Forwards wheel and trackpad scrolling to the state machines. The page keeps
     * the wheel unless a scroll view actually moves, so it still scrolls when
     * Rive has nothing to scroll or a view sits at its edge.
     */
    var wheelMomentum = new _wheelMomentum__WEBPACK_IMPORTED_MODULE_0__.WheelMomentumDetector();
    var wheelCallback = function (event) {
        // Pinch zoom arrives as a ctrl+wheel and belongs to the page. A wheel that
        // can't be cancelled is part of a sequence the page is already scrolling;
        // taking it too would move both.
        if (event.ctrlKey || !event.cancelable) {
            wheelMomentum.reset();
            return;
        }
        // Read before the deltas: Firefox reports pixels once a delta has been
        // read first.
        var deltaMode = event.deltaMode;
        var deltaX = event.deltaX;
        var deltaY = event.deltaY;
        // Shift+wheel scrolls sideways. Most browsers already report it on the x
        // axis; a vertical-only view would decline it on y.
        if (event.shiftKey && !deltaX) {
            deltaX = deltaY;
            deltaY = 0;
        }
        var boundingRect = event.currentTarget.getBoundingClientRect();
        // A page is the canvas's visible size, the nearest the host can get to the
        // scroll view's own.
        var toPixelsX = deltaMode === WheelEvent.DOM_DELTA_LINE
            ? PIXELS_PER_LINE
            : deltaMode === WheelEvent.DOM_DELTA_PAGE
                ? boundingRect.width
                : 1;
        var toPixelsY = deltaMode === WheelEvent.DOM_DELTA_LINE
            ? PIXELS_PER_LINE
            : deltaMode === WheelEvent.DOM_DELTA_PAGE
                ? boundingRect.height
                : 1;
        // The DOM reports how far to scroll; the runtime wants how far content
        // travels.
        var scrollX = -deltaX * toPixelsX;
        var scrollY = -deltaY * toPixelsY;
        if (!scrollX && !scrollY) {
            return;
        }
        // Mapping both ends of the delta keeps only the scale of the fit.
        var _a = mapToArtboard(boundingRect, [
            { clientX: event.clientX, clientY: event.clientY },
            { clientX: event.clientX + scrollX, clientY: event.clientY + scrollY },
        ]), position = _a[0], moved = _a[1];
        // The DOM never says whether a pixel delta came from a trackpad, so it
        // counts as precise either way, as it does in the browser's own scrolling.
        var precise = deltaMode === WheelEvent.DOM_DELTA_PIXEL;
        var timeStamp = event.timeStamp / 1000;
        // Momentum bounces at the end of a scroll view; the fingers stretch it.
        var phase = SCROLL_PHASE_UPDATE;
        if (!precise) {
            wheelMomentum.reset();
        }
        else if (wheelMomentum.isMomentum(event, deltaX, deltaY)) {
            phase = SCROLL_PHASE_MOMENTUM;
        }
        // A latched state machine owns the rest of its gesture, even past its edge.
        var latched = stateMachines.filter(function (sm) { return sm.hasScrollLatch(); });
        var ordered = latched.concat(stateMachines.filter(function (sm) { return latched.indexOf(sm) === -1; }));
        var consumed = ordered.some(function (stateMachine) {
            return stateMachine.pointerScroll(position.x, position.y, moved.x - position.x, moved.y - position.y, phase, precise, timeStamp, 0) !== 0;
        });
        if (!consumed) {
            return;
        }
        event.preventDefault();
        // Advance now so the scroll lands on the next frame drawn.
        advanceAndDrain(0);
    };
    var callback = processEventCallback.bind(_this);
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
    return function () {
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
/* 15 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   WheelMomentumDetector: () => (/* binding */ WheelMomentumDetector)
/* harmony export */ });
// The runtime closes a scroll gesture after this long without events.
var GESTURE_GAP_MS = 100;
// Falls, and how far below the peak, before a stream counts as momentum.
var FALLING_EVENTS = 3;
var FALL_FROM_PEAK = 0.15;
// Rises in a row that mean fingers. One alone is two merged events.
var RISING_EVENTS = 2;
// Pixel deltas arrive rounded.
var JITTER = 1;
// Assumed slowest share momentum loses a second; a delta held longer is fingers.
var SLOWEST_DECAY = 0.6;
var HOLD_MARGIN = 1.5;
var SHORTEST_HOLD_MS = 50;
/** Tells the platform's momentum from the fingers in pixel wheel events. */
var WheelMomentumDetector = /** @class */ (function () {
    function WheelMomentumDetector() {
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
    WheelMomentumDetector.prototype.reset = function () {
        this.lastTime = -Infinity;
        this.momentum = false;
    };
    WheelMomentumDetector.prototype.isMomentum = function (event, deltaX, deltaY) {
        // Browsers with WheelEvent.momentum know; the rest leave it to the deltas.
        if ("momentum" in event) {
            return event.momentum === true;
        }
        // Each axis rounds on its own, so the larger one is the size.
        var size = Math.max(Math.abs(deltaX), Math.abs(deltaY));
        var time = event.timeStamp;
        var newGesture = time - this.lastTime > GESTURE_GAP_MS ||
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
        var longestHold = (HOLD_MARGIN * 1000) / (SLOWEST_DECAY * size);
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
    };
    WheelMomentumDetector.prototype.restart = function (size, time) {
        this.base = this.peak = size;
        this.falls = this.rises = 0;
        this.heldSince = time;
        this.momentum = false;
    };
    return WheelMomentumDetector;
}());



/***/ }),
/* 16 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   FocusSessionState: () => (/* binding */ FocusSessionState),
/* harmony export */   KeyboardInteractions: () => (/* binding */ KeyboardInteractions)
/* harmony export */ });
/* harmony import */ var _keyMap__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(17);
/* harmony import */ var _semantics_claimedKeyEvents__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(11);
/* harmony import */ var _textInputProxy__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(18);



/**
 * Defaults suppressed while typing (scroll/navigate/submit). Tab is traversal's; proxy
 * Space returns earlier as a printable.
 */
var EDITING_NAV_CODES = new Set([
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
var KeyboardInteractions = /** @class */ (function () {
    function KeyboardInteractions(_a) {
        var canvas = _a.canvas, stateMachine = _a.stateMachine, hasFocusNodes = _a.hasFocusNodes, getOverlayElement = _a.getOverlayElement, onInput = _a.onInput;
        var _this = this;
        var _b, _c;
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
        this.onCopy = function (event) {
            var _a;
            event.preventDefault();
            var selected = _this.mainSm.selectedText();
            if (selected)
                (_a = event.clipboardData) === null || _a === void 0 ? void 0 : _a.setData("text/plain", selected);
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
        this.onCanvasFocus = function (event) {
            _this.onInput();
            _this.syncOverlayListener();
            _this.canvasHasFocus = true;
            _this.focusDomainReleased = false;
            if (_this.isInFocusDomain(event.relatedTarget) ||
                !_this.hasFocusNodes ||
                _this.mainSm.focusState().hasFocus) {
                return;
            }
            _this.focusSessionState = FocusSessionState.EntryPending;
            // Pointer focus waits for the user's next Tab (handled in onKeyDown). Keyboard focus enters now.
            if (!_this.isKeyboardDrivenFocus())
                return;
            var forward = _this.cameFromBeforeCanvas(event.relatedTarget);
            if (forward ? _this.mainSm.focusNext() : _this.mainSm.focusPrevious()) {
                _this.focusSessionState = FocusSessionState.RiveFocused;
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
        this.onCanvasBlur = function (event) {
            _this.onInput();
            // Must stay before the state reset because beginTextInputSession sets the session state and
            // then focuses the proxy, which synchronously blurs the canvas.
            if (_this.inputProxy.owns(event.relatedTarget))
                return;
            _this.focusSessionState = FocusSessionState.NotFocused;
            _this.canvasHasFocus = false;
            if (_this.blurStaysWithRive(event.relatedTarget))
                return;
            _this.mainSm.clearFocus();
        };
        /**
         * Assistive technology (AT) focus landing inside the overlay is DOM focus inside the Rive focus domain, so open a
         * session even when no Rive node holds focus yet. shouldRiveHandleKeyEvent treats NotFocused
         * as authoritative, so without this the overlay's Tab keydowns reach onKeyDown and get dropped
         * at that gate — the browser would move focus out of Rive instead of to the next focus node.
         */
        this.onOverlayFocusIn = function (event) {
            if (!_this.isInOverlay(event.target))
                return;
            _this.onInput();
            _this.focusDomainReleased = false;
            if (!_this.hasFocusNodes)
                return;
            if (_this.focusSessionState !== FocusSessionState.NotFocused)
                return;
            _this.focusSessionState = _this.mainSm.focusState().hasFocus
                ? FocusSessionState.RiveFocused
                : FocusSessionState.EntryPending;
        };
        /** Overlay listeners attach lazily, so the first focusin only ever lands here. */
        this.onFocusDomainHostFocusIn = function (event) {
            _this.syncOverlayListener();
            _this.onOverlayFocusIn(event);
            // Focus entering the proxy re-enters the focus domain, so clear any earlier Tab-out
            // release, or onKeyDown would drop the session's keystrokes.
            if (_this.inputProxy.owns(event.target)) {
                _this.focusDomainReleased = false;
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
        this.onKeyDown = function (event) {
            _this.onInput();
            _this.syncOverlayListener();
            // Keys that are part of an IME composition belong to the IME (candidate
            // navigation, commit). Safari reports the first one as keyCode 229 with
            // isComposing still false.
            if (event.isComposing || event.keyCode === 229)
                return;
            // After Tab exits the last Rive node, ignore keys until focus re-enters the focus domain.
            if (_this.focusDomainReleased)
                return;
            if (!_this.shouldRiveHandleKeyEvent(event))
                return;
            if (event.key === "Tab" && _this.hasFocusNodes) {
                // Tab listeners are matched per phase (down/repeat/up), as in the editor, so
                // each event is offered on its own; one that isn't claimed traverses.
                if (_this.mainSm.focusState().hasFocus &&
                    _this.mainSm.keyInput(_keyMap__WEBPACK_IMPORTED_MODULE_0__.Key.tab, (0,_keyMap__WEBPACK_IMPORTED_MODULE_0__.modifiersFromEvent)(event), true, event.repeat)) {
                    event.preventDefault();
                    return;
                }
                var forward = !event.shiftKey;
                var focusMoved = forward ? _this.mainSm.focusNext() : _this.mainSm.focusPrevious();
                var focusState = _this.mainSm.focusState();
                // focusMoved is false both at a Stop edge (focus stays put) and after walking off
                // the tree (focus cleared), so hasFocus discerns Stop edge from Rive releasing focus
                if (focusMoved || focusState.hasFocus) {
                    // A Rive node holds focus — keep trapping Tab inside Rive.
                    _this.focusSessionState = FocusSessionState.RiveFocused;
                    event.preventDefault();
                }
                else {
                    // No more traversable nodes — release Tab to the page.
                    if (document.activeElement !== _this.canvas &&
                        _this.isInFocusDomain(document.activeElement)) {
                        // The browser's default Tab starts from the focused element; from an overlay element,
                        // the nearest stop backward is the canvas itself. Start it from the
                        // canvas instead, so a Shift+Tab goes to the proper element before Rive.
                        _this.canvas.focus({ preventScroll: true });
                    }
                    _this.focusSessionState = FocusSessionState.NotFocused;
                    _this.focusDomainReleased = true;
                    _this.canvasHasFocus = false;
                }
                _this.syncOverlayListener();
                return;
            }
            // A semantic overlay widget (roving radio/tab group, slider, Enter/Space activation)
            // already acted on this key at its target, so don't act on it twice.
            if ((0,_semantics_claimedKeyEvents__WEBPACK_IMPORTED_MODULE_1__.isKeyEventClaimed)(event)) {
                _this.claimedKeyCodes.add(event.code);
                return;
            }
            // A new unclaimed press: drop any claim whose keyup never arrived.
            _this.claimedKeyCodes.delete(event.code);
            var fromProxy = _this.textInputSessionActive && _this.inputProxy.owns(event.target);
            var expectsKeyboardInput = _this.mainSm.focusState().expectsKeyboardInput;
            // The focused node gets first refusal (a TextInput's caret, or a keyboard listener
            // on that key). Keys with no Rive equivalent map to null and aren't dispatched.
            var key = (0,_keyMap__WEBPACK_IMPORTED_MODULE_0__.keyboardEventToRiveKey)(event);
            var consumed = key !== null &&
                _this.mainSm.keyInput(key, (0,_keyMap__WEBPACK_IMPORTED_MODULE_0__.modifiersFromEvent)(event), true, event.repeat);
            // An arrow key with no consumed key input moves focus spatially. While a Rive node holds focus,
            // arrows never scroll the page
            if (!consumed && key !== null && isArrowKey(key) && !hasShortcutModifier(event)) {
                consumed =
                    _this.focusInDirection(key) || _this.mainSm.focusState().hasFocus;
            }
            if (isPrintable(event)) {
                // During a session the printable must reach the proxy: its input event is the
                // (IME- and dead-key-correct) text source, and C++ inserts nothing from keyInput.
                if (fromProxy)
                    return;
                // Session live but focus elsewhere in Rive: refocus the proxy so the default inserts there.
                if (_this.textInputSessionActive && _this.isInFocusDomain(event.target)) {
                    _this.inputProxy.focus();
                    return;
                }
                if (!_this.textInputSessionActive && expectsKeyboardInput) {
                    _this.mainSm.textInput(event.key);
                }
            }
            // Rive consumed it, or an unmodified editing key while typing (would scroll/submit).
            var typing = fromProxy || expectsKeyboardInput;
            if (consumed ||
                (typing && !hasShortcutModifier(event) && EDITING_NAV_CODES.has(event.code))) {
                event.preventDefault();
            }
        };
        this.onKeyUp = function (event) {
            _this.onInput();
            if (event.isComposing || event.keyCode === 229)
                return;
            if (_this.claimedKeyCodes.delete(event.code))
                return;
            if (_this.focusSessionState === FocusSessionState.NotFocused)
                return;
            var key = (0,_keyMap__WEBPACK_IMPORTED_MODULE_0__.keyboardEventToRiveKey)(event);
            if (key === null)
                return;
            _this.mainSm.keyInput(key, (0,_keyMap__WEBPACK_IMPORTED_MODULE_0__.modifiersFromEvent)(event), false, false);
        };
        this.canvas = canvas;
        this.onInput = onInput !== null && onInput !== void 0 ? onInput : (function () { });
        this.mainSm = stateMachine;
        this.hasFocusNodes = hasFocusNodes;
        this.getOverlayElement = getOverlayElement;
        this.focusDomainHost = (_b = canvas.parentElement) !== null && _b !== void 0 ? _b : document;
        canvas.addEventListener("focus", this.onCanvasFocus);
        canvas.addEventListener("blur", this.onCanvasBlur);
        canvas.addEventListener("keydown", this.onKeyDown);
        canvas.addEventListener("keyup", this.onKeyUp);
        this.focusDomainHost.addEventListener("focusin", this.onFocusDomainHostFocusIn);
        this.syncOverlayListener();
        this.inputProxy = new _textInputProxy__WEBPACK_IMPORTED_MODULE_2__.TextInputProxy({
            container: (_c = canvas.parentElement) !== null && _c !== void 0 ? _c : document.body,
            canvas: canvas,
            textInput: function (text) {
                _this.onInput();
                return _this.mainSm.textInput(text);
            },
            // Proxy keystrokes go through the same handlers as the canvas.
            onKeyDown: this.onKeyDown,
            onKeyUp: this.onKeyUp,
            onCopy: this.onCopy,
            onBlur: function (relatedTarget) { return _this.handleProxyBlur(relatedTarget); },
        });
    }
    KeyboardInteractions.prototype.isTextInputSessionActive = function () {
        return this.textInputSessionActive;
    };
    /** Session active and the proxy holds DOM focus. */
    KeyboardInteractions.prototype.isEditingHostFocused = function () {
        return this.textInputSessionActive && this.inputProxy.hasDomFocus();
    };
    /** @param focusProxy move DOM focus to the proxy; false leaves it where it is. */
    KeyboardInteractions.prototype.beginTextInputSession = function (focusProxy) {
        this.textInputSessionActive = true;
        this.focusSessionState = FocusSessionState.RiveFocused;
        if (focusProxy)
            this.inputProxy.focus();
    };
    /** @param fromBlur focus is already leaving; don't park it on the canvas. */
    KeyboardInteractions.prototype.endTextInputSession = function (fromBlur) {
        if (fromBlur === void 0) { fromBlur = false; }
        if (!this.textInputSessionActive)
            return;
        this.textInputSessionActive = false;
        this.inputProxy.endSession();
        if (fromBlur || !this.inputProxy.hasDomFocus())
            return;
        // Nothing took DOM focus from the proxy (e.g. semantics is off). Park it on the
        // canvas so keys keep reaching Rive; onCanvasFocus ignores focus from the input proxy.
        this.canvas.focus({ preventScroll: true });
    };
    /** Must run synchronously in the pointer gesture or mobile keyboards won't open. */
    KeyboardInteractions.prototype.summonForPointer = function () {
        if (this.textInputSessionActive)
            this.inputProxy.focus();
        else
            this.beginTextInputSession(true);
    };
    Object.defineProperty(KeyboardInteractions.prototype, "editingHost", {
        /** The text-input proxy, for the semantics layer to decorate while editing. */
        get: function () {
            return this.inputProxy;
        },
        enumerable: false,
        configurable: true
    });
    KeyboardInteractions.prototype.handleProxyBlur = function (relatedTarget) {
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
    };
    /**
     * Set the FocusSessionState. Useful for invoking a Rive "blur" without actually blurring from the <canvas>. This
     * helps put the DOM focus state on the canvas rather than the <body>, so the user doesn't lose the spot in page navigation
     *
     * @param state FocusSessionState enum
     */
    KeyboardInteractions.prototype.setFocusSessionState = function (state) {
        this.focusSessionState = state;
    };
    /**
     * Called by pollFocusState on the Rive instance when it observes hasFocus=true. Rive acquired
     * focus internally (e.g. via a listener action or state transition) without a DOM focus event,
     * so mark the session RiveFocused. This cannot resurrect a session that a DOM blur ended,
     * because onCanvasBlur clears Rive's focus alongside it.
     */
    KeyboardInteractions.prototype.notifyRiveFocused = function () {
        this.focusSessionState = FocusSessionState.RiveFocused;
    };
    /** Blur into the focus domain, or the whole document losing focus (tab/window switch). */
    KeyboardInteractions.prototype.blurStaysWithRive = function (relatedTarget) {
        return (this.isInFocusDomain(relatedTarget) ||
            (relatedTarget === null && !document.hasFocus()));
    };
    /** Arrow keys map to directional focus; anything else is not a focus move. */
    KeyboardInteractions.prototype.focusInDirection = function (key) {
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
    };
    /**
     * Determine if Rive should handle keyboard input. If session state is `NotFocused` - no.
     * DOM focus stays parked on the canvas after Rive releases focus internally, and that Tab
     * has to reach the page rather than re-enter the tree.
     *
     * Otherwise, the event still has to belong to Rive:
     * 1. If the current DOM focus is in Rive domain (canvas or semantic overlay)
     * 2. If the target for the key input is for the semantic overlay, or the canvas
     */
    KeyboardInteractions.prototype.shouldRiveHandleKeyEvent = function (event) {
        if (this.focusSessionState === FocusSessionState.NotFocused)
            return false;
        var inFocusDomain = this.isInFocusDomain(document.activeElement) ||
            this.isInOverlay(event.target);
        var eventOnCanvas = event.target === this.canvas;
        return inFocusDomain || this.canvasHasFocus || eventOnCanvas;
    };
    /** DOM that counts as inside Rive for focus: canvas, overlay subtree, text-input proxy. */
    KeyboardInteractions.prototype.isInFocusDomain = function (target) {
        if (target === this.canvas)
            return true;
        if (this.inputProxy.owns(target))
            return true;
        return this.isInOverlay(target);
    };
    /** Overlay only (excludes the canvas) — the accessibility overlay subtree. */
    KeyboardInteractions.prototype.isInOverlay = function (target) {
        var _a, _b, _c;
        if (!(target instanceof Node))
            return false;
        return (_c = (_b = (_a = this.getOverlayElement) === null || _a === void 0 ? void 0 : _a.call(this)) === null || _b === void 0 ? void 0 : _b.contains(target)) !== null && _c !== void 0 ? _c : false;
    };
    KeyboardInteractions.prototype.syncOverlayListener = function () {
        var _a, _b, _c, _d, _e, _f, _g, _h;
        var nextOverlayElement = (_b = (_a = this.getOverlayElement) === null || _a === void 0 ? void 0 : _a.call(this)) !== null && _b !== void 0 ? _b : null;
        if (nextOverlayElement === this.currentOverlayElement)
            return;
        (_c = this.currentOverlayElement) === null || _c === void 0 ? void 0 : _c.removeEventListener("focusin", this.onOverlayFocusIn);
        (_d = this.currentOverlayElement) === null || _d === void 0 ? void 0 : _d.removeEventListener("keydown", this.onKeyDown);
        (_e = this.currentOverlayElement) === null || _e === void 0 ? void 0 : _e.removeEventListener("keyup", this.onKeyUp);
        this.currentOverlayElement = nextOverlayElement;
        (_f = this.currentOverlayElement) === null || _f === void 0 ? void 0 : _f.addEventListener("focusin", this.onOverlayFocusIn);
        // Bubble phase, so a semantic widget's own key handler runs first and can claim
        // the key via claimKeyEvent (see onKeyDown).
        (_g = this.currentOverlayElement) === null || _g === void 0 ? void 0 : _g.addEventListener("keydown", this.onKeyDown);
        (_h = this.currentOverlayElement) === null || _h === void 0 ? void 0 : _h.addEventListener("keyup", this.onKeyUp);
    };
    /**
     * Whether the canvas currently matches :focus-visible — the browser's heuristic for keyboard-
     * (vs pointer-) driven focus. For older browser versions that don't support this selector, return false
     * so that we don't incorrectly assume pointer vs keyboard focus. Next tab would enter the focus tree in those edge cases.
     */
    KeyboardInteractions.prototype.isKeyboardDrivenFocus = function () {
        try {
            return this.canvas.matches(":focus-visible");
        }
        catch (_a) {
            return false;
        }
    };
    KeyboardInteractions.prototype.cameFromBeforeCanvas = function (from) {
        if (!from)
            return true;
        var position = this.canvas.compareDocumentPosition(from);
        if (position & Node.DOCUMENT_POSITION_PRECEDING)
            return true;
        if (position & Node.DOCUMENT_POSITION_FOLLOWING)
            return false;
        return true;
    };
    KeyboardInteractions.prototype.cleanup = function () {
        var _a, _b, _c;
        this.canvas.removeEventListener("focus", this.onCanvasFocus);
        this.canvas.removeEventListener("blur", this.onCanvasBlur);
        this.canvas.removeEventListener("keydown", this.onKeyDown);
        this.canvas.removeEventListener("keyup", this.onKeyUp);
        this.claimedKeyCodes.clear();
        this.focusDomainHost.removeEventListener("focusin", this.onFocusDomainHostFocusIn);
        (_a = this.currentOverlayElement) === null || _a === void 0 ? void 0 : _a.removeEventListener("focusin", this.onOverlayFocusIn);
        (_b = this.currentOverlayElement) === null || _b === void 0 ? void 0 : _b.removeEventListener("keydown", this.onKeyDown);
        (_c = this.currentOverlayElement) === null || _c === void 0 ? void 0 : _c.removeEventListener("keyup", this.onKeyUp);
        // Removing a focused element drops focus to <body> with no blur; park on the canvas.
        if (this.inputProxy.hasDomFocus()) {
            this.canvas.focus({ preventScroll: true });
        }
        this.inputProxy.cleanup();
        this.textInputSessionActive = false;
    };
    return KeyboardInteractions;
}());



/***/ }),
/* 17 */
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
var __spreadArray = (undefined && undefined.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};
var Key = {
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
var KeyModifiers = {
    none: 0,
    shift: 1 << 0,
    ctrl: 1 << 1,
    alt: 1 << 2,
    meta: 1 << 3,
};
// Physical key (KeyboardEvent.code) to Rive key, by US-QWERTY position.
var CODE_TO_KEY = {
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
var CHAR_TO_KEY = (function () {
    var map = {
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
    for (var c = 0; c < 26; c++)
        map[String.fromCharCode(97 + c)] = Key.a + c;
    for (var d = 0; d <= 9; d++)
        map[String(d)] = Key.key0 + d;
    return map;
})();
// Non-printable event.key values; each shares its name with its code.
var NAMED_KEYS = new Set(__spreadArray([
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
    "ContextMenu"
], Array.from({ length: 25 }, function (_, i) { return "F".concat(i + 1); }), true));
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
    var _a, _b;
    var code = event.code, key = event.key;
    if (NAMED_KEYS.has(key)) {
        // NumpadEnter reports key "Enter"; keep it distinct.
        return code === "NumpadEnter" ? Key.kpEnter : (_a = CODE_TO_KEY[key]) !== null && _a !== void 0 ? _a : null;
    }
    if (!code.startsWith("Digit") && !code.startsWith("Numpad") && key) {
        var fromChar = CHAR_TO_KEY[key.toLowerCase()];
        if (fromChar !== undefined)
            return fromChar;
    }
    return (_b = CODE_TO_KEY[code]) !== null && _b !== void 0 ? _b : null;
}
function modifiersFromEvent(event) {
    var modifiers = KeyModifiers.none;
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
/* 18 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   TextInputProxy: () => (/* binding */ TextInputProxy)
/* harmony export */ });
/* harmony import */ var _canvasOffset__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(12);

// 16px: the smallest font size at which iOS Safari doesn't zoom on focus
var FONT_SIZE_PX = 16;
/** Capture-critical attributes decorate() must not touch. */
var PROTECTED_ATTRS = new Set([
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
var TextInputProxy = /** @class */ (function () {
    function TextInputProxy(params) {
        var _this = this;
        // True between compositionstart/compositionend; we never commit mid-composition.
        this.composing = false;
        // Names set by decorate(), removed by resetDecoration().
        this.decoratedKeys = new Set();
        // Last written left/top, to skip no-op style writes.
        this.lastLeft = NaN;
        this.lastTop = NaN;
        /** Re-sync before input: the canvas may have scrolled since the session began. */
        this.reposition = function () { return _this.positionOverCanvas(); };
        this.onCompositionStart = function () {
            _this.composing = true;
        };
        this.onCompositionEnd = function () {
            _this.composing = false;
            // The composed text is now committed in element.value; forward it here. A
            // trailing `input` event (order varies by browser) then sees an empty field.
            _this.commit();
        };
        this.onInput = function () {
            if (_this.composing)
                return;
            _this.commit();
        };
        // An <input type=text> strips line breaks from its value, so forward the clipboard
        // text directly. Core's single-line fields strip them themselves.
        this.onPaste = function (event) {
            var _a;
            var text = (_a = event.clipboardData) === null || _a === void 0 ? void 0 : _a.getData("text/plain");
            if (!text)
                return;
            event.preventDefault();
            _this.params.textInput(text.replace(/\r\n?/g, "\n"));
        };
        this.onBlur = function (event) {
            _this.params.onBlur(event.relatedTarget);
        };
        this.params = params;
        this.element = this.createElement();
        this.positionOverCanvas();
        // Order vs. the overlay is unspecified; fine, Tab release starts from the canvas.
        this.params.container.appendChild(this.element);
    }
    // Registered first so it runs before the key handler inserts or moves the caret.
    TextInputProxy.prototype.listeners = function () {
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
    };
    TextInputProxy.prototype.createElement = function () {
        var el = document.createElement("input");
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
                "font-size:".concat(FONT_SIZE_PX, "px;line-height:1;");
        for (var _i = 0, _a = this.listeners(); _i < _a.length; _i++) {
            var _b = _a[_i], type = _b[0], listener = _b[1];
            el.addEventListener(type, listener);
        }
        return el;
    };
    TextInputProxy.prototype.positionOverCanvas = function () {
        // Track the canvas (browsers scroll to the caret); clamp on-screen, one caret line box
        // (FONT_SIZE_PX) from the far edges, or the root scrolls to reveal it.
        var _a = (0,_canvasOffset__WEBPACK_IMPORTED_MODULE_0__.canvasOffset)(this.params.canvas), top = _a.top, left = _a.left;
        if (window.innerHeight > 0) {
            var r = this.params.canvas.getBoundingClientRect();
            top += clamp(r.top, 0, window.innerHeight - FONT_SIZE_PX) - r.top;
            left += clamp(r.left, 0, window.innerWidth - FONT_SIZE_PX) - r.left;
        }
        if (left !== this.lastLeft) {
            this.element.style.left = "".concat(left, "px");
            this.lastLeft = left;
        }
        if (top !== this.lastTop) {
            this.element.style.top = "".concat(top, "px");
            this.lastTop = top;
        }
    };
    /**
     * Forward the field's text to Rive and clear it.
     *
     * TODO: iOS won't autorepeat Backspace in an empty field (needs a text mirror).
     * */
    TextInputProxy.prototype.commit = function () {
        var text = this.element.value;
        if (!text)
            return;
        this.element.value = "";
        this.params.textInput(text);
    };
    /** Clear any transient value and decoration. Does not blur the element. */
    TextInputProxy.prototype.endSession = function () {
        this.element.value = "";
        // Browsers fire compositionend on blur, but a stuck flag would drop every
        // keystroke of the next session.
        this.composing = false;
        // Also covers blur-out, which bypasses the overlay.
        this.resetDecoration();
    };
    /** Must be called synchronously inside a gesture on iOS to raise the keyboard. */
    TextInputProxy.prototype.focus = function () {
        // Reposition first: iOS scrolls the focused input into view when the keyboard opens.
        this.positionOverCanvas();
        this.element.focus({ preventScroll: true });
    };
    TextInputProxy.prototype.hasDomFocus = function () {
        return document.activeElement === this.element;
    };
    TextInputProxy.prototype.owns = function (target) {
        return target === this.element;
    };
    /** See EditingHost.decorate. */
    TextInputProxy.prototype.decorate = function (attrs) {
        // aria-hidden outranks every attribute set below, so it must come off before this
        // element can stand in as the accessible element for the focused node.
        this.element.removeAttribute("aria-hidden");
        for (var _i = 0, _a = Object.entries(attrs); _i < _a.length; _i++) {
            var _b = _a[_i], name_1 = _b[0], value = _b[1];
            // Never override capture attrs.
            if (PROTECTED_ATTRS.has(name_1.toLowerCase()))
                continue;
            if (value === null) {
                this.element.removeAttribute(name_1);
                this.decoratedKeys.delete(name_1);
            }
            else {
                // Skip no-op writes: setting an attribute to the value it already has still
                // emits a mutation, and assistive tech is focused on this element mid-edit.
                if (this.element.getAttribute(name_1) !== value) {
                    this.element.setAttribute(name_1, value);
                }
                this.decoratedKeys.add(name_1);
            }
        }
    };
    /**
     * type=password for obscured fields so AT doesn't echo keys.
     * TODO: source "type" from Core, not semantics.
     */
    TextInputProxy.prototype.setSecure = function (secure) {
        var type = secure ? "password" : "text";
        if (this.element.type !== type)
            this.element.type = type;
    };
    /** Drop all decoration and return to the AT-invisible baseline. */
    TextInputProxy.prototype.resetDecoration = function () {
        var _this = this;
        this.setSecure(false);
        this.decoratedKeys.forEach(function (name) { return _this.element.removeAttribute(name); });
        this.decoratedKeys.clear();
        this.element.setAttribute("aria-hidden", "true");
    };
    TextInputProxy.prototype.cleanup = function () {
        for (var _i = 0, _a = this.listeners(); _i < _a.length; _i++) {
            var _b = _a[_i], type = _b[0], listener = _b[1];
            this.element.removeEventListener(type, listener);
        }
        this.element.remove();
    };
    return TextInputProxy;
}());

function clamp(v, min, max) {
    return Math.min(Math.max(v, min), Math.max(min, max));
}


/***/ }),
/* 19 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   GamepadInteractions: () => (/* binding */ GamepadInteractions)
/* harmony export */ });
/* harmony import */ var _gamepadBatchEncoder__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(20);

// Standard mapping: 17 buttons, 4 stick axes, plus triggers mirrored onto axes 4/5.
var STANDARD_BUTTON_COUNT = 17;
var STANDARD_STICK_AXIS_COUNT = 4;
var LEFT_TRIGGER_BUTTON = 6;
var RIGHT_TRIGGER_BUTTON = 7;
// Consecutive rejected batches before giving up on a state machine.
var MAX_SUBMIT_FAILURES = 3;
function zeros(n) {
    var out = [];
    for (var i = 0; i < n; i++) {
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
    catch (_a) {
        // Permissions-Policy or insecure-origin SecurityError.
        return [];
    }
}
function readButtons(pad, count) {
    var buttons = [];
    for (var i = 0; i < count; i++) {
        buttons.push(pad.buttons[i] ? pad.buttons[i].value : 0);
    }
    return buttons;
}
function toPadState(deviceId, pad) {
    var _a;
    if (pad.mapping !== "standard") {
        // Unknown layout: sent as reported, up to the core's caps.
        return {
            deviceId: deviceId,
            mapping: _gamepadBatchEncoder__WEBPACK_IMPORTED_MODULE_0__.GamepadMappingKind.Unknown,
            buttons: readButtons(pad, Math.min(pad.buttons.length, _gamepadBatchEncoder__WEBPACK_IMPORTED_MODULE_0__.GAMEPAD_MAX_BUTTONS)),
            axes: pad.axes.slice(0, _gamepadBatchEncoder__WEBPACK_IMPORTED_MODULE_0__.GAMEPAD_MAX_AXES),
        };
    }
    var buttons = readButtons(pad, STANDARD_BUTTON_COUNT);
    var axes = [];
    for (var i = 0; i < STANDARD_STICK_AXIS_COUNT; i++) {
        axes.push((_a = pad.axes[i]) !== null && _a !== void 0 ? _a : 0);
    }
    axes.push(buttons[LEFT_TRIGGER_BUTTON], buttons[RIGHT_TRIGGER_BUTTON]);
    return { deviceId: deviceId, mapping: _gamepadBatchEncoder__WEBPACK_IMPORTED_MODULE_0__.GamepadMappingKind.Standard, buttons: buttons, axes: axes };
}
/**
 * Page-wide gamepad reader shared by every Rive instance: one `getGamepads()` per frame,
 * device ids allocated once (monotonic from 1, never reused), and a single window listener.
 */
var GamepadSource = /** @class */ (function () {
    function GamepadSource() {
        var _this = this;
        // One per subscribed instance; the window listener lives while any remain.
        this.connectListeners = new Set();
        this.hasPads = false;
        this.nextDeviceId = 1;
        this.slots = {};
        this.cachedTime = NaN;
        this.cached = [];
        this.onConnected = function () {
            _this.hasPads = true;
            _this.connectListeners.forEach(function (listener) { return listener(); });
        };
    }
    GamepadSource.prototype.subscribe = function (onConnected) {
        this.connectListeners.add(onConnected);
        if (this.connectListeners.size > 1 || typeof window === "undefined") {
            return;
        }
        window.addEventListener("gamepadconnected", this.onConnected);
        // The event doesn't re-fire for pads exposed before we started listening.
        this.hasPads = readNavigatorGamepads().some(function (pad) { return !!pad; });
    };
    GamepadSource.prototype.unsubscribe = function (onConnected) {
        this.connectListeners.delete(onConnected);
        if (this.connectListeners.size > 0 || typeof window === "undefined") {
            return;
        }
        window.removeEventListener("gamepadconnected", this.onConnected);
        this.hasPads = false;
        this.cachedTime = NaN;
        this.cached = [];
    };
    Object.defineProperty(GamepadSource.prototype, "hasConnectedPads", {
        /** A pad was connected at the last read, or has connected since. */
        get: function () {
            return this.hasPads;
        },
        enumerable: false,
        configurable: true
    });
    /** Current pads; cached per rAF timestamp so instances share one read. */
    GamepadSource.prototype.read = function (time) {
        if (!this.hasPads) {
            return [];
        }
        if (time === this.cachedTime) {
            return this.cached;
        }
        var pads = [];
        // Rebuilt each read so emptied slots drop out.
        var slots = {};
        var gamepads = readNavigatorGamepads();
        for (var i = 0; i < gamepads.length; i++) {
            var pad = gamepads[i];
            if (!pad || !pad.connected) {
                continue;
            }
            var prev = this.slots[pad.index];
            var slot = prev && prev.id === pad.id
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
    };
    return GamepadSource;
}());
var gamepadSource = new GamepadSource();
/**
 * Per-Rive-instance gamepad bridge driving a single state machine. Tracks what that state
 * machine has been sent and submits only the difference, so after a pause it catches up
 * without duplicate connected events.
 */
var GamepadInteractions = /** @class */ (function () {
    function GamepadInteractions(params) {
        this.params = params;
        this.encoder = new _gamepadBatchEncoder__WEBPACK_IMPORTED_MODULE_0__.GamepadBatchEncoder();
        // deviceId -> values last sent to `stateMachine`.
        this.lastSentPads = new Map();
        this.submitFailures = 0;
        gamepadSource.subscribe(params.onPadConnected);
    }
    Object.defineProperty(GamepadInteractions.prototype, "isPolling", {
        /** Whether pads need reading each frame: one is connected, or one still has to be disconnected. */
        get: function () {
            return (this.submitFailures < MAX_SUBMIT_FAILURES &&
                (gamepadSource.hasConnectedPads || this.lastSentPads.size > 0));
        },
        enumerable: false,
        configurable: true
    });
    /**
     * Poll, diff and submit one batch. Call once per frame before advancing.
     * @returns true when a batch was sent to the state machine
     */
    GamepadInteractions.prototype.handleGamepadInputs = function (time, stateMachine) {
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
        var pads = gamepadSource.read(time);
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
                "".concat(MAX_SUBMIT_FAILURES, " times in a row; gamepad input is disabled for it."));
        }
        return false;
    };
    GamepadInteractions.prototype.dispose = function () {
        this.stateMachine = undefined;
        this.lastSentPads.clear();
        gamepadSource.unsubscribe(this.params.onPadConnected);
    };
    /** Writes records that bring `lastSentPads` up to `pads`, updating it as it goes. */
    GamepadInteractions.prototype.encodeDiff = function (pads) {
        var _this = this;
        var present = {};
        for (var i = 0; i < pads.length; i++) {
            var pad = pads[i];
            present[pad.deviceId] = true;
            var prev = this.lastSentPads.get(pad.deviceId);
            if (!prev) {
                // Connect at rest so inputs already held fire as updates.
                prev = restState(pad);
                this.encoder.connected(pad.deviceId, pad.mapping, prev.buttons, prev.axes);
                this.lastSentPads.set(pad.deviceId, prev);
            }
            this.encodeChanges(pad.deviceId, _gamepadBatchEncoder__WEBPACK_IMPORTED_MODULE_0__.GamepadChangeKind.Button, prev.buttons, pad.buttons);
            this.encodeChanges(pad.deviceId, _gamepadBatchEncoder__WEBPACK_IMPORTED_MODULE_0__.GamepadChangeKind.Axis, prev.axes, pad.axes);
        }
        this.lastSentPads.forEach(function (_, deviceId) {
            if (!present[deviceId]) {
                _this.encoder.disconnected(deviceId);
                _this.lastSentPads.delete(deviceId);
            }
        });
    };
    GamepadInteractions.prototype.encodeChanges = function (deviceId, kind, prev, next) {
        for (var i = 0; i < next.length; i++) {
            var value = next[i];
            if (value !== prev[i]) {
                this.encoder.update(deviceId, kind, i, value);
                prev[i] = value;
            }
        }
    };
    return GamepadInteractions;
}());



/***/ }),
/* 20 */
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
var GAMEPAD_BATCH_VERSION = 2;
var GAMEPAD_MAX_BUTTONS = 32;
var GAMEPAD_MAX_AXES = 16;
// Byte sizes of the wire fields/records.
var VERSION_SIZE = 4; // u32
var VALUE_SIZE = 4; // f32 button/axis value
// type(1) + deviceId(4) + mapping(1) + nButtons(1) + nAxes(1) + padding(1); values follow
var CONNECTED_HEADER_SIZE = 9;
// type(1) + deviceId(4) + nChanges(1) + kind(1) + index(1) + value(4)
// Always 12B because we send one change per event, but we could revisit to send larger updates.
var UPDATE_RECORD_SIZE = 12;
// type(1) + deviceId(4)
var DISCONNECTED_RECORD_SIZE = 5;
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
var GamepadBatchEncoder = /** @class */ (function () {
    function GamepadBatchEncoder(initialCapacity) {
        if (initialCapacity === void 0) { initialCapacity = 256; }
        this.offset = 0;
        this.buffer = new ArrayBuffer(initialCapacity);
        this.view = new DataView(this.buffer);
        this.bytes = new Uint8Array(this.buffer);
    }
    GamepadBatchEncoder.prototype.begin = function () {
        this.offset = 0;
        this.ensure(VERSION_SIZE);
        this.writeU32(GAMEPAD_BATCH_VERSION);
    };
    Object.defineProperty(GamepadBatchEncoder.prototype, "isEmpty", {
        /** True when no records were written since `begin()`. */
        get: function () {
            return this.offset <= VERSION_SIZE;
        },
        enumerable: false,
        configurable: true
    });
    /** Set up buffer size/initialized values for a connected device */
    GamepadBatchEncoder.prototype.connected = function (deviceId, mapping, buttonValues, axes) {
        var nButtons = Math.min(buttonValues.length, GAMEPAD_MAX_BUTTONS);
        var nAxes = Math.min(axes.length, GAMEPAD_MAX_AXES);
        this.ensure(CONNECTED_HEADER_SIZE + (nButtons + nAxes) * VALUE_SIZE);
        this.writeU8(GamepadRecordType.Connected);
        this.writeI32(deviceId);
        this.writeU8(mapping);
        this.writeU8(nButtons);
        this.writeU8(nAxes);
        this.writeU8(0); // padding
        for (var i = 0; i < nButtons; i++) {
            this.writeF32(buttonValues[i]);
        }
        for (var i = 0; i < nAxes; i++) {
            this.writeF32(axes[i]);
        }
    };
    /**  */
    GamepadBatchEncoder.prototype.update = function (deviceId, kind, index, value) {
        this.ensure(UPDATE_RECORD_SIZE);
        this.writeU8(GamepadRecordType.Update);
        this.writeI32(deviceId);
        this.writeU8(1); // one change per record
        this.writeU8(kind);
        this.writeU8(index);
        this.writeF32(value);
    };
    GamepadBatchEncoder.prototype.disconnected = function (deviceId) {
        this.ensure(DISCONNECTED_RECORD_SIZE);
        this.writeU8(GamepadRecordType.Disconnected);
        this.writeI32(deviceId);
    };
    GamepadBatchEncoder.prototype.end = function () {
        return this.bytes.subarray(0, this.offset);
    };
    /** ---------------- Helper/private methods ---------------- */
    // The below write* methods write a value to the buffer and increment the offset position in our central buffer
    GamepadBatchEncoder.prototype.writeU8 = function (value) {
        this.view.setUint8(this.offset, value);
        this.offset += 1;
    };
    GamepadBatchEncoder.prototype.writeU32 = function (value) {
        this.view.setUint32(this.offset, value, true);
        this.offset += 4;
    };
    GamepadBatchEncoder.prototype.writeI32 = function (value) {
        this.view.setInt32(this.offset, value, true);
        this.offset += 4;
    };
    GamepadBatchEncoder.prototype.writeF32 = function (value) {
        this.view.setFloat32(this.offset, value, true);
        this.offset += 4;
    };
    // Increase the byte buffer size if necessary
    GamepadBatchEncoder.prototype.ensure = function (additional) {
        var required = this.offset + additional;
        if (required <= this.buffer.byteLength) {
            return;
        }
        var capacity = this.buffer.byteLength * 2;
        while (capacity < required) {
            capacity *= 2;
        }
        var grown = new ArrayBuffer(capacity);
        var grownBytes = new Uint8Array(grown);
        grownBytes.set(this.bytes.subarray(0, this.offset));
        this.buffer = grown;
        this.view = new DataView(grown);
        this.bytes = grownBytes;
    };
    return GamepadBatchEncoder;
}());



/***/ }),
/* 21 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   BLANK_URL: () => (/* binding */ BLANK_URL),
/* harmony export */   sanitizeUrl: () => (/* binding */ sanitizeUrl)
/* harmony export */ });
// Reference: https://github.com/braintree/sanitize-url/tree/main
var invalidProtocolRegex = /^([^\w]*)(javascript|data|vbscript)/im;
var htmlEntitiesRegex = /&#(\w+)(^\w|;)?/g;
var htmlCtrlEntityRegex = /&(newline|tab);/gi;
var ctrlCharactersRegex = /[\u0000-\u001F\u007F-\u009F\u2000-\u200D\uFEFF]/gim;
var urlSchemeRegex = /^.+(:|&colon;)/gim;
var relativeFirstCharacters = [".", "/"];
var BLANK_URL = "about:blank";
function isRelativeUrlWithoutProtocol(url) {
    return relativeFirstCharacters.indexOf(url[0]) > -1;
}
// adapted from https://stackoverflow.com/a/29824550/2601552
function decodeHtmlCharacters(str) {
    var removedNullByte = str.replace(ctrlCharactersRegex, "");
    return removedNullByte.replace(htmlEntitiesRegex, function (match, dec) {
        return String.fromCharCode(dec);
    });
}
function sanitizeUrl(url) {
    if (!url) {
        return BLANK_URL;
    }
    var sanitizedUrl = decodeHtmlCharacters(url)
        .replace(htmlCtrlEntityRegex, "")
        .replace(ctrlCharactersRegex, "")
        .trim();
    if (!sanitizedUrl) {
        return BLANK_URL;
    }
    if (isRelativeUrlWithoutProtocol(sanitizedUrl)) {
        return sanitizedUrl;
    }
    var urlSchemeParseResults = sanitizedUrl.match(urlSchemeRegex);
    if (!urlSchemeParseResults) {
        return sanitizedUrl;
    }
    var urlScheme = urlSchemeParseResults[0];
    if (invalidProtocolRegex.test(urlScheme)) {
        return BLANK_URL;
    }
    return sanitizedUrl;
}


/***/ }),
/* 22 */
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
var __extends = (undefined && undefined.__extends) || (function () {
    var extendStatics = function (d, b) {
        extendStatics = Object.setPrototypeOf ||
            ({ __proto__: [] } instanceof Array && function (d, b) { d.__proto__ = b; }) ||
            function (d, b) { for (var p in b) if (Object.prototype.hasOwnProperty.call(b, p)) d[p] = b[p]; };
        return extendStatics(d, b);
    };
    return function (d, b) {
        if (typeof b !== "function" && b !== null)
            throw new TypeError("Class extends value " + String(b) + " is not a constructor or null");
        extendStatics(d, b);
        function __() { this.constructor = d; }
        d.prototype = b === null ? Object.create(b) : (__.prototype = b.prototype, new __());
    };
})();
var FileFinalizer = /** @class */ (function () {
    function FileFinalizer(file, session) {
        if (session === void 0) { session = null; }
        this.selfUnref = false;
        this._file = file;
        this._session = session;
    }
    FileFinalizer.prototype.unref = function () {
        if (this._file) {
            this._file.unref();
        }
        // After the file, never before: the file's resources belong to the session.
        if (this._session) {
            this._session.delete();
            this._session = null;
        }
    };
    // Disarms the GC path for a file cleanup() already released.
    FileFinalizer.prototype.release = function () {
        this._file = null;
        this._session = null;
    };
    return FileFinalizer;
}());
var ObjectFinalizer = /** @class */ (function () {
    function ObjectFinalizer(finalizableObject) {
        this._finalizableObject = finalizableObject;
    }
    ObjectFinalizer.prototype.unref = function () {
        this._finalizableObject.unref();
    };
    return ObjectFinalizer;
}());
var AssetWrapper = /** @class */ (function () {
    function AssetWrapper() {
        this.selfUnref = false;
    }
    AssetWrapper.prototype.unref = function () { };
    return AssetWrapper;
}());
var ImageWrapper = /** @class */ (function (_super) {
    __extends(ImageWrapper, _super);
    function ImageWrapper(image, decoded) {
        if (decoded === void 0) { decoded = Promise.resolve(); }
        var _this = _super.call(this) || this;
        _this._nativeImage = image;
        _this.decoded = decoded;
        return _this;
    }
    Object.defineProperty(ImageWrapper.prototype, "nativeImage", {
        get: function () {
            return this._nativeImage;
        },
        enumerable: false,
        configurable: true
    });
    ImageWrapper.prototype.unref = function () {
        if (this.selfUnref) {
            this._nativeImage.unref();
        }
    };
    return ImageWrapper;
}(AssetWrapper));
var AudioWrapper = /** @class */ (function (_super) {
    __extends(AudioWrapper, _super);
    function AudioWrapper(audio) {
        var _this = _super.call(this) || this;
        _this._nativeAudio = audio;
        return _this;
    }
    Object.defineProperty(AudioWrapper.prototype, "nativeAudio", {
        get: function () {
            return this._nativeAudio;
        },
        enumerable: false,
        configurable: true
    });
    AudioWrapper.prototype.unref = function () {
        if (this.selfUnref) {
            this._nativeAudio.unref();
        }
    };
    return AudioWrapper;
}(AssetWrapper));
var FontWrapper = /** @class */ (function (_super) {
    __extends(FontWrapper, _super);
    function FontWrapper(font) {
        var _this = _super.call(this) || this;
        _this._nativeFont = font;
        return _this;
    }
    Object.defineProperty(FontWrapper.prototype, "nativeFont", {
        get: function () {
            return this._nativeFont;
        },
        enumerable: false,
        configurable: true
    });
    FontWrapper.prototype.unref = function () {
        if (this.selfUnref) {
            this._nativeFont.unref();
        }
    };
    return FontWrapper;
}(AssetWrapper));
var CustomFileAssetLoaderWrapper = /** @class */ (function () {
    function CustomFileAssetLoaderWrapper(runtime, loaderCallback, session) {
        if (session === void 0) { session = null; }
        this._assetLoaderCallback = loaderCallback;
        this._session = session;
        this.assetLoader = new runtime.CustomFileAssetLoader({
            loadContents: this.loadContents.bind(this),
        });
    }
    CustomFileAssetLoaderWrapper.prototype.loadContents = function (asset, bytes) {
        var assetWrapper;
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
    };
    return CustomFileAssetLoaderWrapper;
}());
/**
 * Rive class representing a FileAsset with relevant metadata fields to describe
 * an asset associated wtih the Rive File
 */
var FileAssetWrapper = /** @class */ (function () {
    function FileAssetWrapper(nativeAsset, session) {
        if (session === void 0) { session = null; }
        this._nativeFileAsset = nativeAsset;
        this._session = session;
    }
    FileAssetWrapper.prototype.decode = function (bytes) {
        // The session travels with the asset so a deferred file's assets are
        // session-typed without the caller needing to know the file's rendering mode.
        this._nativeFileAsset.decode(bytes, this._session);
    };
    Object.defineProperty(FileAssetWrapper.prototype, "name", {
        get: function () {
            return this._nativeFileAsset.name;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(FileAssetWrapper.prototype, "fileExtension", {
        get: function () {
            return this._nativeFileAsset.fileExtension;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(FileAssetWrapper.prototype, "uniqueFilename", {
        get: function () {
            return this._nativeFileAsset.uniqueFilename;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(FileAssetWrapper.prototype, "isAudio", {
        get: function () {
            return this._nativeFileAsset.isAudio;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(FileAssetWrapper.prototype, "isImage", {
        get: function () {
            return this._nativeFileAsset.isImage;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(FileAssetWrapper.prototype, "isFont", {
        get: function () {
            return this._nativeFileAsset.isFont;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(FileAssetWrapper.prototype, "cdnUuid", {
        get: function () {
            return this._nativeFileAsset.cdnUuid;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(FileAssetWrapper.prototype, "nativeFileAsset", {
        get: function () {
            return this._nativeFileAsset;
        },
        enumerable: false,
        configurable: true
    });
    return FileAssetWrapper;
}());
/**
 * Rive class extending the FileAsset that exposes a `setRenderImage()` API with a
 * decoded Image (via the `decodeImage()` API) to set a new Image on the Rive FileAsset
 */
var ImageAssetWrapper = /** @class */ (function (_super) {
    __extends(ImageAssetWrapper, _super);
    function ImageAssetWrapper() {
        return _super !== null && _super.apply(this, arguments) || this;
    }
    ImageAssetWrapper.prototype.setRenderImage = function (image) {
        this._nativeFileAsset.setRenderImage(image.nativeImage);
    };
    return ImageAssetWrapper;
}(FileAssetWrapper));
/**
 * Rive class extending the FileAsset that exposes a `setAudioSource()` API with a
 * decoded Audio (via the `decodeAudio()` API) to set a new Audio on the Rive FileAsset
 */
var AudioAssetWrapper = /** @class */ (function (_super) {
    __extends(AudioAssetWrapper, _super);
    function AudioAssetWrapper() {
        return _super !== null && _super.apply(this, arguments) || this;
    }
    AudioAssetWrapper.prototype.setAudioSource = function (audio) {
        this._nativeFileAsset.setAudioSource(audio.nativeAudio);
    };
    return AudioAssetWrapper;
}(FileAssetWrapper));
/**
 * Rive class extending the FileAsset that exposes a `setFont()` API with a
 * decoded Font (via the `decodeFont()` API) to set a new Font on the Rive FileAsset
 */
var FontAssetWrapper = /** @class */ (function (_super) {
    __extends(FontAssetWrapper, _super);
    function FontAssetWrapper() {
        return _super !== null && _super.apply(this, arguments) || this;
    }
    FontAssetWrapper.prototype.setFont = function (font) {
        this._nativeFileAsset.setFont(font.nativeFont);
    };
    return FontAssetWrapper;
}(FileAssetWrapper));
var FakeFinalizationRegistry = /** @class */ (function () {
    function FakeFinalizationRegistry(_) {
    }
    FakeFinalizationRegistry.prototype.register = function (object) {
        object.selfUnref = true;
    };
    FakeFinalizationRegistry.prototype.unregister = function (_) { };
    return FakeFinalizationRegistry;
}());
var MyFinalizationRegistry = typeof FinalizationRegistry !== "undefined"
    ? FinalizationRegistry
    : FakeFinalizationRegistry;
var finalizationRegistry = new MyFinalizationRegistry(function (ob) {
    ob === null || ob === void 0 ? void 0 : ob.unref();
});
var createFinalization = function (target, finalizable) {
    var finalizer = new ObjectFinalizer(finalizable);
    finalizationRegistry.register(target, finalizer);
};



/***/ }),
/* 23 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   RiveFont: () => (/* binding */ RiveFont)
/* harmony export */ });
/* harmony import */ var _runtimeLoader__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(3);
/* harmony import */ var _fallbackFontFetch__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(24);


// Class to manage fallback fonts for Rive.
var RiveFont = /** @class */ (function () {
    // Class is never instantiated
    function RiveFont() {
    }
    /**
     * Set a callback to dynamically set a list of fallback fonts based on the missing glyph and/or style of the default font.
     * Set null to clear the callback.
     * @param fontCallback Callback to set a list of fallback fonts.
     */
    RiveFont.setFallbackFontCallback = function (fontCallback) {
        RiveFont._fallbackFontCallback = fontCallback !== null && fontCallback !== void 0 ? fontCallback : null;
        RiveFont._wireFallbackProc();
    };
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
    RiveFont.setFallbackFontFetch = function (options) {
        // Setting the callback again has every text reshape with the fonts that
        // arrived.
        RiveFont._fallbackFontFetch = options
            ? new _fallbackFontFetch__WEBPACK_IMPORTED_MODULE_1__.FallbackFontFetch(options === true ? {} : options, RiveFont._wireFallbackProc)
            : null;
        RiveFont._wireFallbackProc();
    };
    /**
     * Set the preferred languages (BCP 47 tags, most preferred first) that text
     * without a `language` of its own shapes and falls back with, like
     * `navigator.languages` is for a page. Pass nothing to follow
     * `navigator.languages`, which is also what happens until this is called,
     * including when the browser's languages change.
     * @param languages The languages to use, or nothing for the browser's.
     */
    RiveFont.setSystemLanguages = function (languages) {
        _runtimeLoader__WEBPACK_IMPORTED_MODULE_0__.RuntimeLoader.setSystemLanguages(languages !== null && languages !== void 0 ? languages : null);
    };
    // Get the pointer value to the Embind Font object from FontWrapper
    RiveFont._fontToPtr = function (fontWrapper) {
        var _a;
        if (fontWrapper == null)
            return null;
        var embindFont = fontWrapper.nativeFont;
        // Zero is a font that did not decode, which is no font to fall back to.
        return ((_a = embindFont === null || embindFont === void 0 ? void 0 : embindFont.ptr) === null || _a === void 0 ? void 0 : _a.call(embindFont)) || null;
    };
    RiveFont._getFallbackPtr = function (fonts, index) {
        if (index < 0 || index >= fonts.length)
            return null;
        return RiveFont._fontToPtr(fonts[index]);
    };
    // What the user's callback gives for this request, if anything.
    RiveFont._callbackFontPtr = function (missingGlyph, fallbackFontIndex, weight, languages) {
        var _a;
        var fontsReturned = (_a = RiveFont._fallbackFontCallback) === null || _a === void 0 ? void 0 : _a.call(RiveFont, missingGlyph, weight, languages);
        if (Array.isArray(fontsReturned)) {
            return RiveFont._getFallbackPtr(fontsReturned, fallbackFontIndex);
        }
        // A single font is given to Rive the first time only; asked again, there
        // are no more fallbacks of the user's to try.
        return fallbackFontIndex === 0 ? RiveFont._fontToPtr(fontsReturned) : null;
    };
    // Gives Rive its fallback font callback once WASM is ready: the user's
    // callback first, then a fetched font for what it has nothing for.
    RiveFont._wireFallbackProc = function () {
        _runtimeLoader__WEBPACK_IMPORTED_MODULE_0__.RuntimeLoader.getInstance(function (rive) {
            var fetched = RiveFont._fallbackFontFetch;
            if (!RiveFont._fallbackFontCallback && !fetched) {
                rive.setFallbackFontCallback(null);
                return;
            }
            rive.setFallbackFontCallback((function (missingGlyph, fallbackFontIndex, weight, languages, cluster) {
                var _a, _b, _c;
                return (_c = (_a = RiveFont._callbackFontPtr(missingGlyph, fallbackFontIndex, weight, languages !== null && languages !== void 0 ? languages : [])) !== null && _a !== void 0 ? _a : (_b = fetched === null || fetched === void 0 ? void 0 : fetched.font(missingGlyph, weight, languages !== null && languages !== void 0 ? languages : [], cluster !== null && cluster !== void 0 ? cluster : [])) === null || _b === void 0 ? void 0 : _b.ptr()) !== null && _c !== void 0 ? _c : null;
            }));
        });
    };
    RiveFont._fallbackFontCallback = null;
    RiveFont._fallbackFontFetch = null;
    return RiveFont;
}());



/***/ }),
/* 24 */
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   FallbackFontFetch: () => (/* binding */ FallbackFontFetch)
/* harmony export */ });
/* harmony import */ var _runtimeLoader__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(3);

var defaultUrl = "https://cdn.jsdelivr.net/npm/@rive-app/{family}@1";
// "e01-e5b,25cc" as flat [first, last] pairs.
function parseRanges(text) {
    var ranges = [];
    for (var _i = 0, _a = text.split(","); _i < _a.length; _i++) {
        var range = _a[_i];
        var _b = range.split("-"), first_1 = _b[0], _c = _b[1], last = _c === void 0 ? first_1 : _c;
        ranges.push(parseInt(first_1, 16), parseInt(last, 16));
    }
    return ranges;
}
// { name: "e01-e5b,25cc" }, as fonts.json and index.json list codepoints.
function parseNamed(named) {
    return Object.keys(named).map(function (name) { return [name, parseRanges(named[name])]; });
}
function inRanges(ranges, codepoint) {
    for (var i = 0; i < ranges.length; i += 2) {
        if (codepoint >= ranges[i] && codepoint <= ranges[i + 1]) {
            return true;
        }
    }
    return false;
}
// `name`, then the rest of `families`.
function first(name, families) {
    return [name].concat(families.filter(function (other) { return other !== name; }));
}
function hasSubtags(tag, subtags) {
    return (tag[0] === subtags[0] && subtags.every(function (subtag) { return tag.includes(subtag); }));
}
// One Han codepoint is drawn differently by each family, so the first
// language that names one decides, as it does on iOS and Android.
function hanOrder(index, languages) {
    for (var _i = 0, languages_1 = languages; _i < languages_1.length; _i++) {
        var language = languages_1[_i];
        var tag = language.toLowerCase().split(/[-_]/);
        for (var _a = 0, _b = index.hanLanguages; _a < _b.length; _a++) {
            var _c = _b[_a], subtags = _c[0], family = _c[1];
            if (hasSubtags(tag, subtags)) {
                return first(family, index.han);
            }
        }
    }
    return index.han;
}
function candidates(index, missing, languages, cluster) {
    var block = index.blocks.find(function (_a) {
        var ranges = _a[1];
        return inRanges(ranges, missing);
    });
    var families = !block
        ? []
        : block[0] === "han"
            ? hanOrder(index, languages)
            : block[0].split(" ");
    var text = families.filter(function (name) { return name !== index.emojiFamily; });
    if (cluster.includes(0xfe0e)) {
        // Asked to draw as text, so in colour only where no text font has it.
        return text.length < families.length
            ? text.concat(index.emojiFamily)
            : text;
    }
    return cluster.some(function (codepoint) { return inRanges(index.emoji, codepoint); })
        ? first(index.emojiFamily, families)
        : families;
}
// The subset with `missing` that has the most of its cluster: an emoji
// sequence only joins up in a font that has every part of it.
function subsetOf(family, missing, cluster) {
    var key = "".concat(missing, " ").concat(cluster);
    var index = family.found.get(key);
    if (index === undefined) {
        index = -1;
        var most_1 = -1;
        family.subsets.forEach(function (_a, at) {
            var ranges = _a[1];
            var count = inRanges(ranges, missing)
                ? cluster.filter(function (codepoint) { return inRanges(ranges, codepoint); }).length
                : -1;
            if (count > most_1) {
                most_1 = count;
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
    return fetch(url, { referrerPolicy: "no-referrer" }).then(function (response) {
        if (!response.ok) {
            throw new Error("".concat(url, " answered ").concat(response.status));
        }
        return response;
    });
}
function fetchJson(url) {
    return fetchOk(url).then(function (response) { return response.json(); });
}
function fetchIndex(url) {
    return fetchJson(url).then(function (json) { return ({
        blocks: parseNamed(json.blocks),
        han: [].concat(json.han || []),
        hanLanguages: Object.keys(json.hanLanguages).map(function (tag) { return [tag.split("-"), json.hanLanguages[tag]]; }),
        emojiFamily: json.emojiFamily,
        emoji: parseRanges(json.emoji),
    }); });
}
function fetchFamily(url) {
    return fetchJson(url).then(function (_a) {
        var weights = _a.weights, subsets = _a.subsets;
        if (!Array.isArray(weights) || !weights.length) {
            throw new Error("".concat(url, " lists no weights"));
        }
        return { weights: weights, subsets: parseNamed(subsets), found: new Map() };
    });
}
function fetchFont(url) {
    return fetchOk(url)
        .then(function (response) { return response.arrayBuffer(); })
        .then(function (bytes) {
        return new Promise(function (resolve) {
            return _runtimeLoader__WEBPACK_IMPORTED_MODULE_0__.RuntimeLoader.getInstance(function (rive) {
                return rive.decodeFont(new Uint8Array(bytes), resolve, null);
            });
        });
    })
        .then(function (font) {
        if (!font.ptr()) {
            throw new Error("".concat(url, " is not a font"));
        }
        return font;
    });
}
/**
 * @internal Finds a font for text nothing else can draw: the Noto families
 * the index lists for the missing codepoint, then the one slice of a family
 * with that codepoint, each fetched on first use.
 */
var FallbackFontFetch = /** @class */ (function () {
    function FallbackFontFetch(options, 
    // Called when a fetch settles, as another font may now be given.
    changed) {
        this.options = options;
        this.changed = changed;
    }
    // Null while a fetch is on its way, and when no family has `missing`.
    FallbackFontFetch.prototype.font = function (missing, weight, languages, cluster) {
        var index = this.load("".concat(this.url("index"), "/index.json"), fetchIndex);
        if (typeof index === "string") {
            return null;
        }
        for (var _i = 0, _a = candidates(index, missing, languages, cluster); _i < _a.length; _i++) {
            var name_1 = _a[_i];
            var url = this.url(name_1);
            var family = this.load("".concat(url, "/fonts.json"), fetchFamily);
            if (family === "loading") {
                return null;
            }
            if (family === "failed") {
                continue;
            }
            var subset = subsetOf(family, missing, cluster);
            if (subset < 0) {
                continue;
            }
            var nearest = family.weights.reduce(function (best, other) {
                return Math.abs(other - weight) < Math.abs(best - weight) ? other : best;
            });
            var font = this.load("".concat(url, "/").concat(family.subsets[subset][0], "-").concat(nearest, ".ttf"), fetchFont);
            if (font !== "failed") {
                return font === "loading" ? null : font;
            }
        }
        return null;
    };
    FallbackFontFetch.prototype.url = function (name) {
        var _a;
        return ((_a = this.options.url) !== null && _a !== void 0 ? _a : defaultUrl).replace(/\{family\}/g, "noto-".concat(name));
    };
    FallbackFontFetch.prototype.load = function (url, request) {
        var _this = this;
        var fetched = FallbackFontFetch.fetched;
        var entry = fetched.get(url);
        if (entry === undefined) {
            entry = "loading";
            fetched.set(url, entry);
            // Called in an executor, so a fetch that throws fails like any other.
            new Promise(function (resolve) { return resolve(request(url)); })
                .catch(function (error) {
                if (!FallbackFontFetch.warned) {
                    FallbackFontFetch.warned = true;
                    console.warn("[Rive] A fallback font could not be fetched, so some text " +
                        "may not draw.", error);
                }
                return "failed";
            })
                .then(function (loaded) {
                fetched.set(url, loaded);
                _this.changed();
            });
        }
        return entry;
    };
    FallbackFontFetch.warned = false;
    // By URL and for the life of the page, so turning this on again fetches
    // nothing twice.
    FallbackFontFetch.fetched = new Map();
    return FallbackFontFetch;
}());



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
/* harmony export */   RiveFont: () => (/* reexport safe */ _utils__WEBPACK_IMPORTED_MODULE_3__.RiveFont),
/* harmony export */   RuntimeLoader: () => (/* reexport safe */ _runtimeLoader__WEBPACK_IMPORTED_MODULE_1__.RuntimeLoader),
/* harmony export */   SemanticMode: () => (/* reexport safe */ _semantics__WEBPACK_IMPORTED_MODULE_2__.SemanticMode),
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
/* harmony export */   decodeAudio: () => (/* binding */ decodeAudio),
/* harmony export */   decodeFont: () => (/* binding */ decodeFont),
/* harmony export */   decodeImage: () => (/* binding */ decodeImage)
/* harmony export */ });
/* harmony import */ var _animation__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(1);
/* harmony import */ var _runtimeLoader__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(3);
/* harmony import */ var _semantics__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(7);
/* harmony import */ var _utils__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(13);
var __extends = (undefined && undefined.__extends) || (function () {
    var extendStatics = function (d, b) {
        extendStatics = Object.setPrototypeOf ||
            ({ __proto__: [] } instanceof Array && function (d, b) { d.__proto__ = b; }) ||
            function (d, b) { for (var p in b) if (Object.prototype.hasOwnProperty.call(b, p)) d[p] = b[p]; };
        return extendStatics(d, b);
    };
    return function (d, b) {
        if (typeof b !== "function" && b !== null)
            throw new TypeError("Class extends value " + String(b) + " is not a constructor or null");
        extendStatics(d, b);
        function __() { this.constructor = d; }
        d.prototype = b === null ? Object.create(b) : (__.prototype = b.prototype, new __());
    };
})();
var __assign = (undefined && undefined.__assign) || function () {
    __assign = Object.assign || function(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
                t[p] = s[p];
        }
        return t;
    };
    return __assign.apply(this, arguments);
};
var __awaiter = (undefined && undefined.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __generator = (undefined && undefined.__generator) || function (thisArg, body) {
    var _ = { label: 0, sent: function() { if (t[0] & 1) throw t[1]; return t[1]; }, trys: [], ops: [] }, f, y, t, g = Object.create((typeof Iterator === "function" ? Iterator : Object).prototype);
    return g.next = verb(0), g["throw"] = verb(1), g["return"] = verb(2), typeof Symbol === "function" && (g[Symbol.iterator] = function() { return this; }), g;
    function verb(n) { return function (v) { return step([n, v]); }; }
    function step(op) {
        if (f) throw new TypeError("Generator is already executing.");
        while (g && (g = 0, op[0] && (_ = 0)), _) try {
            if (f = 1, y && (t = op[0] & 2 ? y["return"] : op[0] ? y["throw"] || ((t = y["return"]) && t.call(y), 0) : y.next) && !(t = t.call(y, op[1])).done) return t;
            if (y = 0, t) op = [op[0] & 2, t.value];
            switch (op[0]) {
                case 0: case 1: t = op; break;
                case 4: _.label++; return { value: op[1], done: false };
                case 5: _.label++; y = op[1]; op = [0]; continue;
                case 7: op = _.ops.pop(); _.trys.pop(); continue;
                default:
                    if (!(t = _.trys, t = t.length > 0 && t[t.length - 1]) && (op[0] === 6 || op[0] === 2)) { _ = 0; continue; }
                    if (op[0] === 3 && (!t || (op[1] > t[0] && op[1] < t[3]))) { _.label = op[1]; break; }
                    if (op[0] === 6 && _.label < t[1]) { _.label = t[1]; t = op; break; }
                    if (t && _.label < t[2]) { _.label = t[2]; _.ops.push(op); break; }
                    if (t[2]) _.ops.pop();
                    _.trys.pop(); continue;
            }
            op = body.call(thisArg, _);
        } catch (e) { op = [6, e]; y = 0; } finally { f = t = 0; }
        if (op[0] & 5) throw op[1]; return { value: op[0] ? op[1] : void 0, done: true };
    }
};
var __spreadArray = (undefined && undefined.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};




var RiveError = /** @class */ (function (_super) {
    __extends(RiveError, _super);
    function RiveError() {
        var _this = _super !== null && _super.apply(this, arguments) || this;
        _this.isHandledError = true;
        return _this;
    }
    return RiveError;
}(Error));


// #regions helpers
var resolveErrorMessage = function (error) {
    return error && error.isHandledError
        ? error.message
        : "Problem loading file; may be corrupt!";
};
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
var Layout = /** @class */ (function () {
    function Layout(params) {
        var _a, _b, _c, _d, _e, _f, _g;
        this.fit = (_a = params === null || params === void 0 ? void 0 : params.fit) !== null && _a !== void 0 ? _a : Fit.Contain;
        this.alignment = (_b = params === null || params === void 0 ? void 0 : params.alignment) !== null && _b !== void 0 ? _b : Alignment.Center;
        this.layoutScaleFactor = (_c = params === null || params === void 0 ? void 0 : params.layoutScaleFactor) !== null && _c !== void 0 ? _c : 1;
        this.minX = (_d = params === null || params === void 0 ? void 0 : params.minX) !== null && _d !== void 0 ? _d : 0;
        this.minY = (_e = params === null || params === void 0 ? void 0 : params.minY) !== null && _e !== void 0 ? _e : 0;
        this.maxX = (_f = params === null || params === void 0 ? void 0 : params.maxX) !== null && _f !== void 0 ? _f : 0;
        this.maxY = (_g = params === null || params === void 0 ? void 0 : params.maxY) !== null && _g !== void 0 ? _g : 0;
    }
    // Alternative constructor to build a Layout from an interface/object
    Layout.new = function (_a) {
        var fit = _a.fit, alignment = _a.alignment, minX = _a.minX, minY = _a.minY, maxX = _a.maxX, maxY = _a.maxY;
        warnOnce(DeprecationKeys.legacyConstructors, "This function is deprecated: please use `new Layout({})` instead");
        return new Layout({ fit: fit, alignment: alignment, minX: minX, minY: minY, maxX: maxX, maxY: maxY });
    };
    /**
     * Makes a copy of the layout, replacing any specified parameters
     */
    Layout.prototype.copyWith = function (_a) {
        var fit = _a.fit, alignment = _a.alignment, layoutScaleFactor = _a.layoutScaleFactor, minX = _a.minX, minY = _a.minY, maxX = _a.maxX, maxY = _a.maxY;
        return new Layout({
            fit: fit !== null && fit !== void 0 ? fit : this.fit,
            alignment: alignment !== null && alignment !== void 0 ? alignment : this.alignment,
            layoutScaleFactor: layoutScaleFactor !== null && layoutScaleFactor !== void 0 ? layoutScaleFactor : this.layoutScaleFactor,
            minX: minX !== null && minX !== void 0 ? minX : this.minX,
            minY: minY !== null && minY !== void 0 ? minY : this.minY,
            maxX: maxX !== null && maxX !== void 0 ? maxX : this.maxX,
            maxY: maxY !== null && maxY !== void 0 ? maxY : this.maxY,
        });
    };
    // Returns fit for the Wasm runtime format
    Layout.prototype.runtimeFit = function (rive) {
        if (this.cachedRuntimeFit)
            return this.cachedRuntimeFit;
        var fit;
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
    };
    // Returns alignment for the Wasm runtime format
    Layout.prototype.runtimeAlignment = function (rive) {
        if (this.cachedRuntimeAlignment)
            return this.cachedRuntimeAlignment;
        var alignment;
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
    };
    return Layout;
}());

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
var StateMachineInput = /** @class */ (function () {
    function StateMachineInput(type, runtimeInput, onChange) {
        this.type = type;
        this.runtimeInput = runtimeInput;
        this.onChange = onChange;
    }
    Object.defineProperty(StateMachineInput.prototype, "name", {
        /**
         * Returns the name of the input
         */
        get: function () {
            return this.runtimeInput.name;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(StateMachineInput.prototype, "value", {
        /**
         * Returns the current value of the input
         */
        get: function () {
            return this.runtimeInput.value;
        },
        /**
         * Sets the value of the input
         */
        set: function (value) {
            var _a;
            this.runtimeInput.value = value;
            (_a = this.onChange) === null || _a === void 0 ? void 0 : _a.call(this);
        },
        enumerable: false,
        configurable: true
    });
    /**
     * Fires a trigger; does nothing on Number or Boolean input types
     */
    StateMachineInput.prototype.fire = function () {
        var _a;
        if (this.type === StateMachineInputType.Trigger) {
            this.runtimeInput.fire();
            (_a = this.onChange) === null || _a === void 0 ? void 0 : _a.call(this);
        }
    };
    /**
     * Deletes the input
     */
    StateMachineInput.prototype.delete = function () {
        this.runtimeInput = null;
    };
    return StateMachineInput;
}());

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
var BaseArtboard = /** @class */ (function () {
    function BaseArtboard(_isBindableArtboard) {
        this.isBindableArtboard = false;
        this.isBindableArtboard = _isBindableArtboard;
    }
    return BaseArtboard;
}());
var Artboard = /** @class */ (function (_super) {
    __extends(Artboard, _super);
    function Artboard(artboard, _file) {
        var _this = _super.call(this, false) || this;
        _this.nativeArtboard = artboard;
        _this.file = _file;
        return _this;
    }
    return Artboard;
}(BaseArtboard));
var BindableArtboard = /** @class */ (function (_super) {
    __extends(BindableArtboard, _super);
    function BindableArtboard(artboard) {
        var _this = _super.call(this, true) || this;
        _this.selfUnref = false;
        _this.nativeArtboard = artboard;
        return _this;
    }
    Object.defineProperty(BindableArtboard.prototype, "viewModel", {
        set: function (value) {
            this.nativeViewModel = value.nativeInstance;
        },
        enumerable: false,
        configurable: true
    });
    BindableArtboard.prototype.destroy = function () {
        var _a;
        if (this.selfUnref) {
            this.nativeArtboard.unref();
            (_a = this.nativeViewModel) === null || _a === void 0 ? void 0 : _a.unref();
        }
    };
    return BindableArtboard;
}(BaseArtboard));
var StateMachine = /** @class */ (function () {
    /**
     * @constructor
     * @param stateMachine runtime state machine object
     * @param instance runtime state machine instance object
     */
    function StateMachine(stateMachine, runtime, playing, artboard, onInputChange) {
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
    Object.defineProperty(StateMachine.prototype, "hasFocusNodes", {
        /**
         * Whether this state machine has focus nodes
         */
        get: function () {
            return this.instance.hasFocusNodes();
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(StateMachine.prototype, "name", {
        get: function () {
            return this.stateMachine.name;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(StateMachine.prototype, "statesChanged", {
        /**
         * Returns a list of state names that have changed on this frame
         */
        get: function () {
            var names = [];
            for (var i = 0; i < this.instance.stateChangedCount(); i++) {
                names.push(this.instance.stateChangedNameByIndex(i));
            }
            return names;
        },
        enumerable: false,
        configurable: true
    });
    /**
     * Advances the state machine instance by a given time.
     * @param time - the time to advance the animation by in seconds
     */
    StateMachine.prototype.advance = function (time) {
        this.instance.advance(time);
    };
    /**
     * Advances the state machine instance by a given time and apply changes to artboard.
     * @param time - the time to advance the animation by in seconds
     * @returns false once the state machine has nothing left to animate
     */
    StateMachine.prototype.advanceAndApply = function (time) {
        return this.instance.advanceAndApply(time);
    };
    /**
     * Enables semantic tree tracking for this state machine instance.
     */
    StateMachine.prototype.enableSemantics = function () {
        this.instance.enableSemantics();
    };
    /**
     * Returns the incremental semantic diff since the last call, or null
     * if semantics is not enabled or nothing changed.
     */
    StateMachine.prototype.drainSemanticsDiff = function () {
        return this.instance.drainSemanticsDiff();
    };
    /**
     * Fire a semantic action (tap, increase, decrease) on a node.
     * @param nodeId - The semantic node ID to target
     * @param actionType - 0 = tap, 1 = increase, 2 = decrease
     */
    StateMachine.prototype.fireSemanticAction = function (nodeId, actionType) {
        var _a;
        (_a = this.onInputChange) === null || _a === void 0 ? void 0 : _a.call(this);
        this.instance.fireSemanticAction(nodeId, actionType);
    };
    /**
     * When tools that enable accessible experiences traverse elements with focus,
     * we should call this method to focus the semantic node. It will also trigger
     * focus on any Focus listeners for this node
     * @param nodeId ID of the Semantic Node to focus
     * @returns boolean - True if focus was set, false otherwise
     */
    StateMachine.prototype.focusSemanticNode = function (nodeId) {
        var _a;
        (_a = this.onInputChange) === null || _a === void 0 ? void 0 : _a.call(this);
        return this.instance.focusSemanticNode(nodeId);
    };
    /**
     * Returns the number of events reported from the last advance call
     * @returns Number of events reported
     */
    StateMachine.prototype.reportedEventCount = function () {
        return this.instance.reportedEventCount();
    };
    /**
     * Returns a RiveEvent object emitted from the last advance call at the given index
     * of a list of potentially multiple events. If an event at the index is not found,
     * undefined is returned.
     * @param i index of the event reported in a list of potentially multiple events
     * @returns RiveEvent or extended RiveEvent object returned, or undefined
     */
    StateMachine.prototype.reportedEventAt = function (i) {
        return this.instance.reportedEventAt(i);
    };
    /**
     * Fetches references to the state machine's inputs and caches them
     * @param runtime an instance of the runtime; needed for the SMIInput types
     */
    StateMachine.prototype.initInputs = function (runtime) {
        // Fetch the inputs from the runtime if we don't have them
        for (var i = 0; i < this.instance.inputCount(); i++) {
            var input = this.instance.input(i);
            this.inputs.push(this.mapRuntimeInput(input, runtime));
        }
    };
    /**
     * Maps a runtime input to it's appropriate type
     * @param input
     */
    StateMachine.prototype.mapRuntimeInput = function (input, runtime) {
        if (input.type === runtime.SMIInput.bool) {
            return new StateMachineInput(StateMachineInputType.Boolean, input.asBool(), this.onInputChange);
        }
        else if (input.type === runtime.SMIInput.number) {
            return new StateMachineInput(StateMachineInputType.Number, input.asNumber(), this.onInputChange);
        }
        else if (input.type === runtime.SMIInput.trigger) {
            return new StateMachineInput(StateMachineInputType.Trigger, input.asTrigger(), this.onInputChange);
        }
    };
    /**
     * Deletes the backing Wasm state machine instance; once this is called, this
     * state machine is no more.
     */
    StateMachine.prototype.cleanup = function () {
        this.inputs.forEach(function (input) {
            input.delete();
        });
        this.inputs.length = 0;
        this.instance.delete();
    };
    StateMachine.prototype.bindViewModelInstance = function (viewModelInstance) {
        if (viewModelInstance.runtimeInstance != null) {
            this.instance.bindViewModelInstance(viewModelInstance.runtimeInstance);
        }
    };
    /**
     * Get metadata about the state of focus if applicable for this state machine.
     * @returns FocusState - { hasFocus: boolean, expectsKeyboardInput: boolean, expectsTextInput: boolean }
     */
    StateMachine.prototype.focusState = function () {
        return this.instance.focusState();
    };
    /**
     * Clear focus from the Rive focus node tree.
     */
    StateMachine.prototype.clearFocus = function () {
        var _a;
        (_a = this.onInputChange) === null || _a === void 0 ? void 0 : _a.call(this);
        this.instance.clearFocus();
    };
    return StateMachine;
}());
// #endregion
// #region animator
/**
 * Manages animation
 */
var Animator = /** @class */ (function () {
    /**
     * Constructs a new animator
     * @constructor
     * @param runtime Rive runtime; needed to instance animations & state machines
     * @param artboard the artboard that holds all animations and state machines
     * @param animations optional list of animations
     * @param stateMachines optional list of state machines
     */
    function Animator(runtime, artboard, eventManager, animations, stateMachines) {
        if (animations === void 0) { animations = []; }
        if (stateMachines === void 0) { stateMachines = []; }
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
    Animator.prototype.add = function (animatables, playing, fireEvent, semanticsActive) {
        if (fireEvent === void 0) { fireEvent = true; }
        if (semanticsActive === void 0) { semanticsActive = false; }
        animatables = mapToStringArray(animatables);
        // If animatables is empty, play or pause everything
        if (animatables.length === 0) {
            this.animations.forEach(function (a) { return (a.playing = playing); });
            this.stateMachines.forEach(function (m) { return (m.playing = playing); });
        }
        else {
            // Play/pause already instanced items, or create new instances
            var instancedAnimationNames = this.animations.map(function (a) { return a.name; });
            var instancedMachineNames = this.stateMachines.map(function (m) { return m.name; });
            for (var i = 0; i < animatables.length; i++) {
                var aIndex = instancedAnimationNames.indexOf(animatables[i]);
                var mIndex = instancedMachineNames.indexOf(animatables[i]);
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
                    var anim = this.artboard.animationByName(animatables[i]);
                    if (anim) {
                        var newAnimation = new _animation__WEBPACK_IMPORTED_MODULE_0__.Animation(anim, this.artboard, this.runtime, playing);
                        // Display the first frame of the specified animation
                        newAnimation.advance(0);
                        newAnimation.apply(1.0);
                        this.animations.push(newAnimation);
                    }
                    else {
                        // Try to create a new state machine instance
                        var sm = this.artboard.stateMachineByName(animatables[i]);
                        if (sm) {
                            var newStateMachine = new StateMachine(sm, this.runtime, playing, this.artboard, this.onInputChange);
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
    };
    /**
     * Adds linear animations by their names.
     * @param animatables the name(s) of animations to add
     * @param playing whether animations should play on instantiation
     */
    Animator.prototype.initLinearAnimations = function (animatables, playing, isFallingBackFromStateMachines) {
        if (isFallingBackFromStateMachines === void 0) { isFallingBackFromStateMachines = false; }
        // Play/pause already instanced items, or create new instances
        // This validation is kept to maintain compatibility with current behavior.
        // But given that it this is called during artboard initialization
        // it should probably be safe to remove.
        var instancedAnimationNames = this.animations.map(function (a) { return a.name; });
        for (var i = 0; i < animatables.length; i++) {
            var aIndex = instancedAnimationNames.indexOf(animatables[i]);
            if (aIndex >= 0) {
                this.animations[aIndex].playing = playing;
            }
            else {
                // Try to create a new animation instance
                var anim = this.artboard.animationByName(animatables[i]);
                if (anim) {
                    var newAnimation = new _animation__WEBPACK_IMPORTED_MODULE_0__.Animation(anim, this.artboard, this.runtime, playing);
                    // Display the first frame of the specified animation
                    newAnimation.advance(0);
                    newAnimation.apply(1.0);
                    this.animations.push(newAnimation);
                }
                else if (isFallingBackFromStateMachines) { // Throw LoadError if we cannot load the state machine name at all
                    var smInitializationMessage = "State Machine with name ".concat(animatables[i], " not found");
                    throw new RiveError(smInitializationMessage);
                }
                else {
                    console.error("Animation with name ".concat(animatables[i], " not found."));
                }
            }
        }
    };
    /**
     * Adds state machines by their names.
     * @param animatables the name(s) of state machines to add
     * @param playing whether state machines should play on instantiation
     */
    Animator.prototype.initStateMachines = function (animatables, playing, semanticsActive) {
        // Play/pause already instanced items, or create new instances
        // This validation is kept to maintain compatibility with current behavior.
        // But given that it this is called during artboard initialization
        // it should probably be safe to remove.
        var instancedStateMachineNames = this.stateMachines.map(function (a) { return a.name; });
        for (var i = 0; i < animatables.length; i++) {
            var aIndex = instancedStateMachineNames.indexOf(animatables[i]);
            if (aIndex >= 0) {
                this.stateMachines[aIndex].playing = playing;
            }
            else {
                // Try to create a new state machine instance
                var sm = this.artboard.stateMachineByName(animatables[i]);
                if (sm) {
                    var newStateMachine = new StateMachine(sm, this.runtime, playing, this.artboard, this.onInputChange);
                    if (semanticsActive) {
                        newStateMachine.enableSemantics();
                    }
                    this.stateMachines.push(newStateMachine);
                }
                else {
                    console.warn("State Machine with name ".concat(animatables[i], " not found. Falling back to find an animation with the same name."));
                    // TODO: Remove this fallback in next major release as it complicates initialization.
                    // In order to maintain compatibility with current behavior, if a state machine is not found
                    // we look for an animation with the same name
                    this.initLinearAnimations([animatables[i]], playing, true);
                }
            }
        }
    };
    /**
     * Play the named animations/state machines
     * @param animatables the names of the animations/machines to play; plays all if empty
     * @returns a list of the playing items
     */
    Animator.prototype.play = function (animatables) {
        return this.add(animatables, true);
    };
    /**
     * Advance state machines if they are paused after initialization
     */
    Animator.prototype.advanceIfPaused = function () {
        this.stateMachines.forEach(function (sm) {
            if (!sm.playing) {
                sm.advanceAndApply(0);
            }
        });
    };
    /**
     * Pauses named animations and state machines, or everything if nothing is
     * specified
     * @param animatables names of the animations and state machines to pause
     * @returns a list of names of the animations and state machines paused
     */
    Animator.prototype.pause = function (animatables) {
        return this.add(animatables, false);
    };
    /**
     * Set time of named animations
     * @param animations names of the animations to scrub
     * @param value time scrub value, a floating point number to which the playhead is jumped
     * @returns a list of names of the animations that were scrubbed
     */
    Animator.prototype.scrub = function (animatables, value) {
        var forScrubbing = this.animations.filter(function (a) {
            return animatables.includes(a.name);
        });
        forScrubbing.forEach(function (a) { return (a.scrubTo = value); });
        return forScrubbing.map(function (a) { return a.name; });
    };
    Object.defineProperty(Animator.prototype, "playing", {
        /**
         * Returns a list of names of all animations and state machines currently
         * playing
         */
        get: function () {
            return this.animations
                .filter(function (a) { return a.playing; })
                .map(function (a) { return a.name; })
                .concat(this.stateMachines.filter(function (m) { return m.playing; }).map(function (m) { return m.name; }));
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Animator.prototype, "paused", {
        /**
         * Returns a list of names of all animations and state machines currently
         * paused
         */
        get: function () {
            return this.animations
                .filter(function (a) { return !a.playing; })
                .map(function (a) { return a.name; })
                .concat(this.stateMachines.filter(function (m) { return !m.playing; }).map(function (m) { return m.name; }));
        },
        enumerable: false,
        configurable: true
    });
    /**
     * Stops and removes all named animations and state machines
     * @param animatables animations and state machines to remove
     * @returns a list of names of removed items
     */
    Animator.prototype.stop = function (animatables) {
        var _this = this;
        animatables = mapToStringArray(animatables);
        // If nothing's specified, wipe them out, all of them
        var removedNames = [];
        // Stop everything
        if (animatables.length === 0) {
            removedNames = this.animations
                .map(function (a) { return a.name; })
                .concat(this.stateMachines.map(function (m) { return m.name; }));
            // Clean up before emptying the arrays
            this.animations.forEach(function (a) { return a.cleanup(); });
            this.stateMachines.forEach(function (m) { return m.cleanup(); });
            // Empty out the arrays
            this.animations.splice(0, this.animations.length);
            this.stateMachines.splice(0, this.stateMachines.length);
        }
        else {
            // Remove only the named animations/state machines
            var animationsToRemove = this.animations.filter(function (a) {
                return animatables.includes(a.name);
            });
            animationsToRemove.forEach(function (a) {
                a.cleanup();
                _this.animations.splice(_this.animations.indexOf(a), 1);
            });
            var machinesToRemove = this.stateMachines.filter(function (m) {
                return animatables.includes(m.name);
            });
            machinesToRemove.forEach(function (m) {
                m.cleanup();
                _this.stateMachines.splice(_this.stateMachines.indexOf(m), 1);
            });
            removedNames = animationsToRemove
                .map(function (a) { return a.name; })
                .concat(machinesToRemove.map(function (m) { return m.name; }));
        }
        this.eventManager.fire({
            type: EventType.Stop,
            data: removedNames,
        });
        // Return the list of animations removed
        return removedNames;
    };
    Object.defineProperty(Animator.prototype, "isPlaying", {
        /**
         * Returns true if at least one animation is active
         */
        get: function () {
            return (this.animations.reduce(function (acc, curr) { return acc || curr.playing; }, false) ||
                this.stateMachines.reduce(function (acc, curr) { return acc || curr.playing; }, false));
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Animator.prototype, "isPaused", {
        /**
         * Returns true if all animations are paused and there's at least one animation
         */
        get: function () {
            return (!this.isPlaying &&
                (this.animations.length > 0 || this.stateMachines.length > 0));
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Animator.prototype, "isStopped", {
        /**
         * Returns true if there are no playing or paused animations/state machines
         */
        get: function () {
            return this.animations.length === 0 && this.stateMachines.length === 0;
        },
        enumerable: false,
        configurable: true
    });
    /**
     * If there are no animations or state machines, add the first one found
     * @returns the name of the animation or state machine instanced
     */
    Animator.prototype.atLeastOne = function (playing, fireEvent, semanticsActive) {
        if (fireEvent === void 0) { fireEvent = true; }
        if (semanticsActive === void 0) { semanticsActive = false; }
        var instancedName;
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
    };
    /**
     * Checks if any animations have looped and if so, fire the appropriate event
     */
    Animator.prototype.handleLooping = function () {
        for (var _i = 0, _a = this.animations.filter(function (a) { return a.playing; }); _i < _a.length; _i++) {
            var animation = _a[_i];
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
    };
    /**
     * Checks if states have changed in state machines and fires a statechange
     * event
     */
    Animator.prototype.handleStateChanges = function () {
        var statesChanged = [];
        for (var _i = 0, _a = this.stateMachines.filter(function (sm) { return sm.playing; }); _i < _a.length; _i++) {
            var stateMachine = _a[_i];
            statesChanged.push.apply(statesChanged, stateMachine.statesChanged);
        }
        if (statesChanged.length > 0) {
            this.eventManager.fire({
                type: EventType.StateChange,
                data: statesChanged,
            });
        }
    };
    Animator.prototype.handleAdvancing = function (time) {
        this.eventManager.fire({
            type: EventType.Advance,
            data: time,
        });
    };
    return Animator;
}());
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
var riveEventsDeprecationWarning = "Subscribing to Rive Events at runtime is deprecated and will be removed in a future major version: " +
    "please use data binding instead. See " +
    "https://rive.app/docs/runtimes/web/rive-events for how to migrate.";
var stateMachineInputsDeprecationWarning = "State machine inputs are deprecated and will be removed in a future major version: " +
    "please use data binding properties instead. See " +
    "https://rive.app/docs/editor/data-binding/migration-guide#state-machine-inputs for how to migrate.";
var textRunsDeprecationWarning = "Text run APIs are deprecated and will be removed in a future major version: " +
    "please use data binding instead. See " +
    "https://rive.app/docs/editor/data-binding/migration-guide#updating-text-runs-at-runtime for how to migrate.";
var loopEventsDeprecationWarning = "Loop events are deprecated and will be removed in a future major version: " +
    "they are only reported for linear animation playback, which is deprecated. " +
    "Use a state machine to control playback and data binding to react to changes instead. See " +
    "https://rive.app/docs/editor/data-binding/migration-guide for how to migrate.";
var stateChangeEventsDeprecationWarning = "Subscribing to state change events at runtime is deprecated and will be removed in a future major version: " +
    "use data binding (view model property observers) or state machine actions to react to " +
    "changes from your graphic instead. See " +
    "https://rive.app/docs/editor/state-machine/states#actions for how to migrate.";
/**
 * The deprecations this runtime warns about. Each warning prints its own id, so
 * the value can be copied straight out of the console into
 * {@link Rive.suppressDeprecationWarnings}.
 */
var DeprecationKeys = {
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
var deprecationIds = new Set(Object.keys(DeprecationKeys).map(function (name) { return DeprecationKeys[name]; }));
// Deprecations that a consumer has opted out of. Kept at module scope so
// `warnOnce` can read it without referencing the `Rive` class
var suppressedDeprecations = new Set();
/** @internal Backing store for `Rive.suppressDeprecationWarnings`. */
var setSuppressedDeprecations = function (ids) {
    suppressedDeprecations.clear();
    if (!Array.isArray(ids)) {
        console.warn("[Rive] `suppressDeprecationWarnings` expects an array of deprecation ids, " +
            "received ".concat(typeof ids, ". Nothing was suppressed."));
        return;
    }
    for (var _i = 0, ids_1 = ids; _i < ids_1.length; _i++) {
        var id = ids_1[_i];
        if (deprecationIds.has(id)) {
            suppressedDeprecations.add(id);
        }
    }
};
// Deprecation warnings already emitted; each is logged at most once per page
// session to avoid flooding the console when many instances are created.
var emittedWarnings = new Set();
/**
 * Logs a deprecation warning at most once per page session, unless its id has
 * been passed to `Rive.suppressDeprecationWarnings`.
 */
var warnOnce = function (id, message) {
    if (suppressedDeprecations.has(id)) {
        return;
    }
    var key = "".concat(id, ":").concat(message);
    if (emittedWarnings.has(key)) {
        return;
    }
    emittedWarnings.add(key);
    console.warn("[Rive: ".concat(id, "] ").concat(message, "\n") +
        "To suppress this warning, set Rive.suppressDeprecationWarnings = [\"".concat(id, "\"]"));
};
/**
 * Warns that a playback-control method received an array of names; the next
 * major version restricts these parameters to a single string, since playing
 * multiple animations or state machines at once will not be supported.
 */
var warnIfNamesArray = function (names, methodName) {
    if (Array.isArray(names)) {
        warnOnce(DeprecationKeys.namesArray, "Passing an array of names to `".concat(methodName, "()` is deprecated: in the next major version this parameter will be a single string, and playing multiple animations or state machines at once will not be supported."));
    }
};
/**
 * Warns that a playback-control method received linear animation names;
 * name-based control remains supported for state machines only, so
 * user-specified linear animation names are going away in a future major
 * version.
 */
var warnDeprecatedAnimationNames = function (methodName) {
    warnOnce(DeprecationKeys.animationNames, "Passing linear animation names to `".concat(methodName, "()` is deprecated and will be removed in a future major version: ") +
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
var EventManager = /** @class */ (function () {
    function EventManager(listeners) {
        if (listeners === void 0) { listeners = []; }
        this.listeners = listeners;
    }
    // Gets listeners of specified type
    EventManager.prototype.getListeners = function (type) {
        return this.listeners.filter(function (e) { return e.type === type; });
    };
    // Adds a listener
    EventManager.prototype.add = function (listener) {
        if (!this.listeners.includes(listener)) {
            this.listeners.push(listener);
        }
    };
    /**
     * Removes a listener
     * @param listener the listener with the callback to be removed
     */
    EventManager.prototype.remove = function (listener) {
        // We can't simply look for the listener as it'll be a different instance to
        // one originally subscribed. Find all the listeners of the right type and
        // then check their callbacks which should match.
        for (var i = 0; i < this.listeners.length; i++) {
            var currentListener = this.listeners[i];
            if (currentListener.type === listener.type) {
                if (currentListener.callback === listener.callback) {
                    this.listeners.splice(i, 1);
                    break;
                }
            }
        }
    };
    /**
     * Clears all listeners of specified type, or every listener if no type is
     * specified
     * @param type the type of listeners to clear, or all listeners if not
     * specified
     */
    EventManager.prototype.removeAll = function (type) {
        var _this = this;
        if (!type) {
            this.listeners.splice(0, this.listeners.length);
        }
        else {
            this.listeners
                .filter(function (l) { return l.type === type; })
                .forEach(function (l) { return _this.remove(l); });
        }
    };
    // Fires an event
    EventManager.prototype.fire = function (event) {
        var eventListeners = this.getListeners(event.type);
        eventListeners.forEach(function (listener) { return listener.callback(event); });
    };
    return EventManager;
}());
// Manages a queue of tasks
var TaskQueueManager = /** @class */ (function () {
    function TaskQueueManager(eventManager) {
        this.eventManager = eventManager;
        this.queue = [];
    }
    // Adds a task top the queue
    TaskQueueManager.prototype.add = function (task) {
        this.queue.push(task);
    };
    // Processes all tasks in the queue
    TaskQueueManager.prototype.process = function () {
        while (this.queue.length > 0) {
            var task = this.queue.shift();
            if (task === null || task === void 0 ? void 0 : task.action) {
                task.action();
            }
            if (task === null || task === void 0 ? void 0 : task.event) {
                this.eventManager.fire(task.event);
            }
        }
    };
    return TaskQueueManager;
}());
// #endregion
// #region Audio
var SystemAudioStatus;
(function (SystemAudioStatus) {
    SystemAudioStatus[SystemAudioStatus["AVAILABLE"] = 0] = "AVAILABLE";
    SystemAudioStatus[SystemAudioStatus["UNAVAILABLE"] = 1] = "UNAVAILABLE";
})(SystemAudioStatus || (SystemAudioStatus = {}));
// Class to handle audio context availability and status changes
var AudioManager = /** @class */ (function (_super) {
    __extends(AudioManager, _super);
    function AudioManager() {
        var _this = _super !== null && _super.apply(this, arguments) || this;
        _this._started = false;
        _this._enabled = false;
        _this._status = SystemAudioStatus.UNAVAILABLE;
        return _this;
    }
    AudioManager.prototype.delay = function (time) {
        return __awaiter(this, void 0, void 0, function () {
            return __generator(this, function (_a) {
                return [2 /*return*/, new Promise(function (resolve) { return setTimeout(resolve, time); })];
            });
        });
    };
    AudioManager.prototype.timeout = function () {
        return __awaiter(this, void 0, void 0, function () {
            return __generator(this, function (_a) {
                return [2 /*return*/, new Promise(function (_, reject) { return setTimeout(reject, 50); })];
            });
        });
    };
    // Alerts animations on status changes and removes the listeners to avoid alerting twice.
    AudioManager.prototype.reportToListeners = function () {
        this.fire({ type: EventType.AudioStatusChange });
        this.removeAll();
    };
    /**
     * The audio context has been resolved.
     * Alert any listeners that we can now play audio.
     * Rive will now play audio at the configured volume.
     */
    AudioManager.prototype.enableAudio = function () {
        return __awaiter(this, void 0, void 0, function () {
            return __generator(this, function (_a) {
                if (!this._enabled) {
                    this._enabled = true;
                    this._status = SystemAudioStatus.AVAILABLE;
                    this.reportToListeners();
                }
                return [2 /*return*/];
            });
        });
    };
    /**
     * Check if we are able to play audio.
     *
     * We currently check the audio context, when resume() returns before a timeout we know that the
     * audio context is running and we can enable audio.
     */
    AudioManager.prototype.testAudio = function () {
        return __awaiter(this, void 0, void 0, function () {
            var _a;
            return __generator(this, function (_b) {
                switch (_b.label) {
                    case 0:
                        if (!(this._status === SystemAudioStatus.UNAVAILABLE &&
                            this._audioContext !== null)) return [3 /*break*/, 4];
                        _b.label = 1;
                    case 1:
                        _b.trys.push([1, 3, , 4]);
                        return [4 /*yield*/, Promise.race([this._audioContext.resume(), this.timeout()])];
                    case 2:
                        _b.sent();
                        this.enableAudio();
                        return [3 /*break*/, 4];
                    case 3:
                        _a = _b.sent();
                        return [3 /*break*/, 4];
                    case 4: return [2 /*return*/];
                }
            });
        });
    };
    /**
     * Establish audio for use with rive.
     * We both test if we can use audio intermittently and listen for user interaction.
     * The aim is to enable audio playback as soon as the browser allows this.
     */
    AudioManager.prototype._establishAudio = function () {
        return __awaiter(this, void 0, void 0, function () {
            return __generator(this, function (_a) {
                switch (_a.label) {
                    case 0:
                        if (!!this._started) return [3 /*break*/, 5];
                        this._started = true;
                        if (!(typeof window == "undefined")) return [3 /*break*/, 1];
                        this.enableAudio();
                        return [3 /*break*/, 5];
                    case 1:
                        this._audioContext = new AudioContext();
                        this.listenForUserAction();
                        _a.label = 2;
                    case 2:
                        if (!(this._status === SystemAudioStatus.UNAVAILABLE)) return [3 /*break*/, 5];
                        return [4 /*yield*/, this.testAudio()];
                    case 3:
                        _a.sent();
                        return [4 /*yield*/, this.delay(1000)];
                    case 4:
                        _a.sent();
                        return [3 /*break*/, 2];
                    case 5: return [2 /*return*/];
                }
            });
        });
    };
    AudioManager.prototype.listenForUserAction = function () {
        var _this = this;
        // NOTE: AudioContexts are ready immediately if requested in a ui callback
        // we *could* re request one in this listener.
        var _clickListener = function () { return __awaiter(_this, void 0, void 0, function () {
            return __generator(this, function (_a) {
                // note this has "better" results than calling `await this.testAudio()`
                // as we force audio to be enabled in the current thread, rather than chancing
                // the thread to be passed over for some other async context
                this.enableAudio();
                return [2 /*return*/];
            });
        }); };
        // NOTE: we should test this on mobile/pads
        document.addEventListener("pointerdown", _clickListener, {
            once: true,
        });
    };
    /**
     * Establish the audio context for rive, this lets rive know that we can play audio.
     */
    AudioManager.prototype.establishAudio = function () {
        return __awaiter(this, void 0, void 0, function () {
            return __generator(this, function (_a) {
                this._establishAudio();
                return [2 /*return*/];
            });
        });
    };
    Object.defineProperty(AudioManager.prototype, "systemVolume", {
        get: function () {
            if (this._status === SystemAudioStatus.UNAVAILABLE) {
                // We do an immediate test to avoid depending on the delay of the running test
                this.testAudio();
                return 0;
            }
            return 1;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(AudioManager.prototype, "status", {
        get: function () {
            return this._status;
        },
        enumerable: false,
        configurable: true
    });
    return AudioManager;
}(EventManager));
var audioManager = new AudioManager();
var FakeResizeObserver = /** @class */ (function () {
    function FakeResizeObserver() {
    }
    FakeResizeObserver.prototype.observe = function () { };
    FakeResizeObserver.prototype.unobserve = function () { };
    FakeResizeObserver.prototype.disconnect = function () { };
    return FakeResizeObserver;
}());
var MyResizeObserver = globalThis.ResizeObserver || FakeResizeObserver;
/**
 * This class takes care of any observers that will be attached to an animation.
 * It should be treated as a singleton because observers are much more performant
 * when used for observing multiple elements by a single instance.
 */
var ObjectObservers = /** @class */ (function () {
    function ObjectObservers() {
        var _this = this;
        this._elementsMap = new Map();
        /**
         * Resize observers trigger both when the element changes its size and also when the
         * element is added or removed from the document.
         */
        this._onObservedEntry = function (entry) {
            var observed = _this._elementsMap.get(entry.target);
            // An entry queued before remove() can still arrive after it.
            if (observed) {
                observed.onResize(entry.target.clientWidth == 0 || entry.target.clientHeight == 0);
            }
            else {
                _this._resizeObserver.unobserve(entry.target);
            }
        };
        this._onObserved = function (entries) {
            entries.forEach(_this._onObservedEntry);
        };
        this._resizeObserver = new MyResizeObserver(this._onObserved);
    }
    // Adds an observable element
    ObjectObservers.prototype.add = function (element, onResize) {
        var observed = {
            onResize: onResize,
            element: element,
        };
        this._elementsMap.set(element, observed);
        this._resizeObserver.observe(element);
        return observed;
    };
    // Removes an observable element
    ObjectObservers.prototype.remove = function (observed) {
        this._resizeObserver.unobserve(observed.element);
        this._elementsMap.delete(observed.element);
    };
    return ObjectObservers;
}());
var observers = new ObjectObservers();
// #endregion
// #region Rive
var nextRiveInstanceId = 0;
// Instances whose requestAnimationFrame stopped because they settled.
var settledInstances = new Set();
// Live instances created with enableSettling.
var settlingEnabledInstanceCount = 0;
// Bumped by every asset change. The change has no owning instance to wake, so
// draw() compares this to its frame-start value and doesn't settle if it moved.
var assetGeneration = 0;
/**
 * Resolves which animation/state machine names playback should start with.
 * The `stateMachine` parameter takes priority; the deprecated plural
 * `animations`/`stateMachines` parameters apply only when it
 * is not provided.
 */
var resolveStartingPlayback = function (_a) {
    var stateMachine = _a.stateMachine, animations = _a.animations, stateMachines = _a.stateMachines;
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
var RiveFile = /** @class */ (function () {
    function RiveFile(params) {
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
        this.deferred = !!params.enableGPUCanvas;
        if (params.assetLoader)
            this.assetLoader = params.assetLoader;
        this.enableRiveAssetCDN =
            typeof params.enableRiveAssetCDN == "boolean"
                ? params.enableRiveAssetCDN
                : true;
        this.deferDecoding = !!params.deferDecoding;
        this.cloud = params.cloud && (0,_runtimeLoader__WEBPACK_IMPORTED_MODULE_1__.cloudOptions)(params.cloud);
        this.enablePerfMarks = !!params.enablePerfMarks;
        if (this.enablePerfMarks)
            _runtimeLoader__WEBPACK_IMPORTED_MODULE_1__.RuntimeLoader.enablePerfMarks = true;
        // New event management system
        this.eventManager = new EventManager();
        if (params.onLoad)
            this.on(EventType.Load, params.onLoad);
        if (params.onLoadError)
            this.on(EventType.LoadError, params.onLoadError);
    }
    RiveFile.prototype.releaseFile = function () {
        var _a, _b;
        // Release here rather than leaving it to the finalization registry. The
        // native file frees GL-backed resources when its last reference goes, and
        // callers reach this with the renderer's context current; a finalizer runs
        // with none, so those deletes would silently do nothing.
        (_a = this.fileFinalizer) === null || _a === void 0 ? void 0 : _a.release();
        (_b = this.file) === null || _b === void 0 ? void 0 : _b.unref();
        this.fileFinalizer = null;
        this.file = null;
    };
    RiveFile.prototype.releaseSession = function () {
        var _a;
        // Known limitation: cleanup() on a file an instance is still drawing
        // deletes the session under it. A RiveFile's creator holds no reference of
        // its own, so their cleanup() can take the count to zero.
        (_a = this.session) === null || _a === void 0 ? void 0 : _a.delete();
        this.session = null;
    };
    RiveFile.prototype.releaseBindableArtboards = function () {
        this.bindableArtboards.forEach(function (bindableArtboard) {
            return bindableArtboard.destroy();
        });
    };
    RiveFile.prototype.initData = function () {
        return __awaiter(this, void 0, void 0, function () {
            var _a, error_1, loader, loaderWrapper, _b, error_2, fileFinalizer;
            var _c;
            return __generator(this, function (_d) {
                switch (_d.label) {
                    case 0:
                        if (!(this.src && !this.buffer)) return [3 /*break*/, 4];
                        _d.label = 1;
                    case 1:
                        _d.trys.push([1, 3, , 4]);
                        _a = this;
                        return [4 /*yield*/, loadRiveFile(this.src)];
                    case 2:
                        _a.buffer = _d.sent();
                        return [3 /*break*/, 4];
                    case 3:
                        error_1 = _d.sent();
                        if (error_1 instanceof Error) {
                            throw error_1;
                        }
                        throw new RiveError(RiveFile.fileLoadErrorMessage);
                    case 4:
                        if (this.destroyed) {
                            return [2 /*return*/];
                        }
                        if (this.deferred && this.session === null) {
                            this.session = RiveFile.makeDeferredSession(this.runtime);
                        }
                        if (this.assetLoader) {
                            loaderWrapper = new _utils__WEBPACK_IMPORTED_MODULE_3__.CustomFileAssetLoaderWrapper(this.runtime, this.assetLoader, this.session);
                            loader = loaderWrapper.assetLoader;
                        }
                        // Load the Rive file
                        if (this.enablePerfMarks)
                            performance.mark('rive:file-load:start');
                        _d.label = 5;
                    case 5:
                        _d.trys.push([5, 7, , 8]);
                        _b = this;
                        return [4 /*yield*/, this.runtime.load(new Uint8Array(this.buffer), loader, this.enableRiveAssetCDN, this.session, this.deferDecoding, _runtimeLoader__WEBPACK_IMPORTED_MODULE_1__.RuntimeLoader.addFileCloud(this.runtime, (_c = this.cloud) !== null && _c !== void 0 ? _c : null))];
                    case 6:
                        _b.file = _d.sent();
                        return [3 /*break*/, 8];
                    case 7:
                        error_2 = _d.sent();
                        // The finalizer that would reclaim the session is only registered once
                        // the import succeeds, so a failed load has to release it here.
                        this.releaseSession();
                        throw error_2;
                    case 8:
                        if (this.enablePerfMarks) {
                            performance.mark('rive:file-load:end');
                            performance.measure('rive:file-load', 'rive:file-load:start', 'rive:file-load:end');
                        }
                        if (this.destroyed) {
                            this.releaseFile();
                            this.releaseSession();
                            return [2 /*return*/];
                        }
                        if (this.file === null) {
                            // A malformed file resolves to null rather than rejecting. Release the
                            // session now: a finalizer for a file that does not exist would keep it
                            // alive until GC, or for as long as the caller holds the failed RiveFile.
                            this.releaseSession();
                            this.fireLoadError(RiveFile.fileLoadErrorMessage);
                            return [2 /*return*/];
                        }
                        fileFinalizer = new _utils__WEBPACK_IMPORTED_MODULE_3__.FileFinalizer(this.file, this.session);
                        this.fileFinalizer = fileFinalizer;
                        _utils__WEBPACK_IMPORTED_MODULE_3__.finalizationRegistry.register(this, fileFinalizer);
                        this.eventManager.fire({
                            type: EventType.Load,
                            data: this,
                        });
                        return [2 /*return*/];
                }
            });
        });
    };
    RiveFile.prototype.loadRiveFileBytes = function () {
        return __awaiter(this, void 0, void 0, function () {
            var bufferPromise;
            return __generator(this, function (_a) {
                if (this.enablePerfMarks)
                    performance.mark('rive:fetch-riv:start');
                bufferPromise = this.src
                    ? loadRiveFile(this.src)
                    : Promise.resolve(this.buffer);
                if (this.enablePerfMarks && this.src) {
                    bufferPromise.then(function () {
                        performance.mark('rive:fetch-riv:end');
                        performance.measure('rive:fetch-riv', 'rive:fetch-riv:start', 'rive:fetch-riv:end');
                    });
                }
                return [2 /*return*/, bufferPromise];
            });
        });
    };
    RiveFile.prototype.loadRuntime = function () {
        return __awaiter(this, void 0, void 0, function () {
            var runtimePromise;
            return __generator(this, function (_a) {
                if (this.enablePerfMarks)
                    performance.mark('rive:await-wasm:start');
                runtimePromise = _runtimeLoader__WEBPACK_IMPORTED_MODULE_1__.RuntimeLoader.awaitInstance();
                if (this.enablePerfMarks) {
                    runtimePromise.then(function () {
                        performance.mark('rive:await-wasm:end');
                        performance.measure('rive:await-wasm', 'rive:await-wasm:start', 'rive:await-wasm:end');
                    });
                }
                return [2 /*return*/, runtimePromise];
            });
        });
    };
    RiveFile.prototype.init = function () {
        return __awaiter(this, void 0, void 0, function () {
            var _a, bufferResolved, runtimeResolved, error_3;
            return __generator(this, function (_b) {
                switch (_b.label) {
                    case 0:
                        // If no source file url specified, it's a bust
                        if (!this.src && !this.buffer) {
                            this.fireLoadError(RiveFile.missingErrorMessage);
                            return [2 /*return*/];
                        }
                        _b.label = 1;
                    case 1:
                        _b.trys.push([1, 4, , 5]);
                        return [4 /*yield*/, Promise.all([this.loadRiveFileBytes(), this.loadRuntime()])];
                    case 2:
                        _a = _b.sent(), bufferResolved = _a[0], runtimeResolved = _a[1];
                        if (this.destroyed) {
                            return [2 /*return*/];
                        }
                        // .riv file buffer and WASM runtime instance
                        this.buffer = bufferResolved;
                        this.runtime = runtimeResolved;
                        if (this.enablePerfMarks)
                            performance.mark('rive:init-data:start');
                        return [4 /*yield*/, this.initData()];
                    case 3:
                        _b.sent();
                        if (this.enablePerfMarks) {
                            performance.mark('rive:init-data:end');
                            performance.measure('rive:init-data', 'rive:init-data:start', 'rive:init-data:end');
                        }
                        return [3 /*break*/, 5];
                    case 4:
                        error_3 = _b.sent();
                        this.fireLoadError(error_3 instanceof Error ? error_3.message : RiveFile.fileLoadErrorMessage);
                        return [3 /*break*/, 5];
                    case 5: return [2 /*return*/];
                }
            });
        });
    };
    RiveFile.prototype.fireLoadError = function (message) {
        this.eventManager.fire({
            type: EventType.LoadError,
            data: message,
        });
        throw new RiveError(message);
    };
    /**
     * Subscribe to Rive-generated events
     * @param type the type of event to subscribe to
     * @param callback callback to fire when the event occurs
     */
    RiveFile.prototype.on = function (type, callback) {
        this.eventManager.add({
            type: type,
            callback: callback,
        });
    };
    /**
     * Unsubscribes from a Rive-generated event
     * @param type the type of event to unsubscribe from
     * @param callback the callback to unsubscribe
     */
    RiveFile.prototype.off = function (type, callback) {
        this.eventManager.remove({
            type: type,
            callback: callback,
        });
    };
    RiveFile.prototype.cleanup = function () {
        this.referenceCount -= 1;
        if (this.referenceCount <= 0) {
            this.removeAllRiveEventListeners();
            this.releaseFile();
            this.releaseBindableArtboards();
            // Everything imported through the session is gone; the session can go.
            this.releaseSession();
            this.destroyed = true;
        }
    };
    // Deferred is only compiled into some runtime builds, so feature detect it
    // and degrade to an immediate import rather than failing the load.
    RiveFile.makeDeferredSession = function (runtime) {
        var _a, _b;
        var session = (_b = (_a = runtime.makeDeferredSession) === null || _a === void 0 ? void 0 : _a.call(runtime)) !== null && _b !== void 0 ? _b : null;
        if (session === null && !RiveFile.deferredUnsupportedWarned) {
            RiveFile.deferredUnsupportedWarned = true;
            console.warn("Rive: `enableGPUCanvas: true` was ignored because this runtime build has no GPU Canvas support; importing in immediate mode. Use a @rive-app/webgl2 or @rive-app/canvas build with deferred rendering compiled in.");
        }
        return session;
    };
    Object.defineProperty(RiveFile.prototype, "deferredSession", {
        /**
         * @internal The deferred session this file imported through, or null if it
         * was imported in immediate mode.
         */
        get: function () {
            return this.session;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(RiveFile.prototype, "deferredRequested", {
        /**
         * @internal Whether deferred was asked for, even when this build could not
         * honor it and imported immediate.
         */
        get: function () {
            return this.deferred;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(RiveFile.prototype, "sessionClaimed", {
        /**
         * @internal Whether this file's session has ever been attached to a renderer.
         * Attaching is once per session, so a claimed file re-imports for the next
         * instance even after the renderer it was bound to is gone.
         */
        get: function () {
            return this._sessionClaimed;
        },
        enumerable: false,
        configurable: true
    });
    /**
     * @internal Marks this file's session as spent. There is no matching release:
     * a session that has been attached can never replay for another renderer.
     */
    RiveFile.prototype.claimSession = function () {
        this._sessionClaimed = true;
    };
    /**
     * @internal One warning per file however many instances collide on it.
     */
    RiveFile.prototype.warnBoundElsewhereOnce = function () {
        if (this.boundElsewhereWarned) {
            return;
        }
        this.boundElsewhereWarned = true;
        console.warn("Rive: this deferred RiveFile is already bound to another Rive instance's canvas, and a deferred session cannot span canvases. Re-importing the file for this instance (an extra parse of the retained buffer, no extra network request).");
    };
    /**
     * @internal Re-imports this file from its retained buffer into a mode of its
     * own. The copy is owned by whoever asked for it and never joins this file's
     * reference count.
     */
    RiveFile.prototype.reimport = function (deferred) {
        return __awaiter(this, void 0, void 0, function () {
            var copy;
            return __generator(this, function (_a) {
                switch (_a.label) {
                    case 0:
                        copy = new RiveFile({
                            buffer: this.buffer,
                            assetLoader: this.assetLoader,
                            enableRiveAssetCDN: this.enableRiveAssetCDN,
                            deferDecoding: this.deferDecoding,
                            cloud: this.cloud,
                            enablePerfMarks: this.enablePerfMarks,
                            enableGPUCanvas: deferred,
                        });
                        return [4 /*yield*/, copy.init()];
                    case 1:
                        _a.sent();
                        return [2 /*return*/, copy];
                }
            });
        });
    };
    /**
     * Unsubscribes all Rive listeners from an event type, or everything if no type is
     * given
     * @param type the type of event to unsubscribe from, or all types if
     * undefined
     */
    RiveFile.prototype.removeAllRiveEventListeners = function (type) {
        this.eventManager.removeAll(type);
    };
    RiveFile.prototype.getInstance = function () {
        if (this.file !== null) {
            this.referenceCount += 1;
            return this.file;
        }
    };
    RiveFile.prototype.destroyIfUnused = function () {
        if (this.referenceCount <= 0) {
            this.cleanup();
        }
    };
    RiveFile.prototype.createBindableArtboard = function (nativeBindableArtboard) {
        if (nativeBindableArtboard != null) {
            var bindableArtboard = new BindableArtboard(nativeBindableArtboard);
            (0,_utils__WEBPACK_IMPORTED_MODULE_3__.createFinalization)(bindableArtboard, bindableArtboard.nativeArtboard);
            this.bindableArtboards.push(bindableArtboard);
            return bindableArtboard;
        }
        return null;
    };
    /**
     * @deprecated This function is deprecated. For better stability and memory management
     * use `getBindableArtboard()` instead.
     * @param {string} name - The name of the artboard.
     * @returns {Artboard} The artboard to bind to.
     */
    RiveFile.prototype.getArtboard = function (name) {
        var nativeArtboard = this.file.artboardByName(name);
        if (nativeArtboard != null) {
            return new Artboard(nativeArtboard, this);
        }
    };
    RiveFile.prototype.getBindableArtboard = function (name) {
        var nativeArtboard = this.file.bindableArtboardByName(name);
        return this.createBindableArtboard(nativeArtboard);
    };
    RiveFile.prototype.getDefaultBindableArtboard = function () {
        var nativeArtboard = this.file.bindableArtboardDefault();
        return this.createBindableArtboard(nativeArtboard);
    };
    RiveFile.prototype.internalBindableArtboardFromArtboard = function (artboard) {
        var nativeBindableArtboard = this.file.internalBindableArtboardFromArtboard(artboard);
        return this.createBindableArtboard(nativeBindableArtboard);
    };
    RiveFile.prototype.viewModelByName = function (name) {
        var viewModel = this.file.viewModelByName(name);
        if (viewModel !== null) {
            return new ViewModel(viewModel);
        }
        return null;
    };
    /**
     * @returns the names of the file's global view models, in file order.
     */
    RiveFile.prototype.globalViewModelNames = function () {
        return this.file.globalViewModelNames();
    };
    // Error message for missing source or buffer
    RiveFile.missingErrorMessage = "Rive source file or data buffer required";
    // Error message for file load error
    RiveFile.fileLoadErrorMessage = "The file failed to load";
    // Deferred support is per build, so the warning is per page, not per file.
    RiveFile.deferredUnsupportedWarned = false;
    return RiveFile;
}());

var Rive = /** @class */ (function () {
    function Rive(params) {
        var _this = this;
        var _a, _b, _c, _d, _e, _f;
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
        this.semanticsMode = _semantics__WEBPACK_IMPORTED_MODULE_2__.SemanticMode.Disabled;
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
        this._wakeFromViewModel = function () { return _this.wake(); };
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
        this._instanceId = "".concat(nextRiveInstanceId++);
        this.drawOptimization = DrawOptimizationOptions.DrawOnChanged;
        // When true, emits performance.mark/measure entries for load and render.
        this.enablePerfMarks = false;
        // Durations to generate a frame for the last second. Used for performance profiling.
        this.durations = [];
        this.frameTimes = [];
        this.frameCount = 0;
        this.isTouchScrollEnabled = false;
        this.onCanvasResize = function (hasZeroSize) {
            var toggledDisplay = _this._hasZeroSize !== hasZeroSize;
            _this._hasZeroSize = hasZeroSize;
            if (!hasZeroSize) {
                if (toggledDisplay) {
                    _this.resizeDrawingSurfaceToCanvas();
                }
            }
            else if (!_this._layout.maxX || !_this._layout.maxY) {
                _this.resizeToCanvas();
            }
        };
        this.isEditingHostFocused = function () { var _a, _b; return (_b = (_a = _this._keyboardInteractions) === null || _a === void 0 ? void 0 : _a.isEditingHostFocused()) !== null && _b !== void 0 ? _b : false; };
        this.isFocusWithinCanvas = function () {
            var _a, _b, _c;
            if (typeof document === "undefined") {
                return false;
            }
            // Inside a shadow root, document.activeElement is the shadow host.
            var root = _this.canvas instanceof HTMLCanvasElement ? _this.canvas.getRootNode() : null;
            var active = (_a = (typeof ShadowRoot !== "undefined" && root instanceof ShadowRoot
                ? root.activeElement
                : null)) !== null && _a !== void 0 ? _a : document.activeElement;
            if (!active) {
                return false;
            }
            // Canvas, overlay and the text input proxy.
            if (_this._keyboardInteractions) {
                return _this._keyboardInteractions.isInFocusDomain(active);
            }
            if (active === _this.canvas) {
                return true;
            }
            var overlay = (_c = (_b = _this._accessibilityOverlay) === null || _b === void 0 ? void 0 : _b.getSemanticOverlayContainer()) !== null && _c !== void 0 ? _c : null;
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
        this.layout = (_a = params.layout) !== null && _a !== void 0 ? _a : new Layout();
        this.shouldDisableRiveListeners = !!params.shouldDisableRiveListeners;
        this.shouldDisableGamepad = !!params.shouldDisableGamepad;
        this._gamepadOptions = (_b = params.gamepadOptions) !== null && _b !== void 0 ? _b : this._gamepadOptions;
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
        this.drawOptimization = (_c = params.drawingOptions) !== null && _c !== void 0 ? _c : this.drawOptimization;
        this._enableSettling = !!params.enableSettling;
        if (this._enableSettling) {
            settlingEnabledInstanceCount++;
        }
        this.enableRiveAssetCDN =
            params.enableRiveAssetCDN === undefined
                ? true
                : params.enableRiveAssetCDN;
        this.deferDecoding = !!params.deferDecoding;
        this.cloud = params.cloud && (0,_runtimeLoader__WEBPACK_IMPORTED_MODULE_1__.cloudOptions)(params.cloud);
        this.enablePerfMarks = !!params.enablePerfMarks;
        if (this.enablePerfMarks)
            _runtimeLoader__WEBPACK_IMPORTED_MODULE_1__.RuntimeLoader.enablePerfMarks = true;
        this._focusOptions = (_d = params.focusOptions) !== null && _d !== void 0 ? _d : this._focusOptions;
        this._tabIndex = (_e = params.tabIndex) !== null && _e !== void 0 ? _e : null;
        this.deferredRenderer = !!params.enableGPUCanvas;
        this.useReplayWorker = (_f = params.useReplayWorker) !== null && _f !== void 0 ? _f : true;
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
    Object.defineProperty(Rive, "suppressDeprecationWarnings", {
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
        get: function () {
            return Object.freeze(Array.from(suppressedDeprecations));
        },
        set: function (ids) {
            setSuppressedDeprecations(ids);
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Rive.prototype, "canvasPixelRatio", {
        // Canvas pixels per CSS pixel: the device pixel ratio, times the renderer's
        // shrink while the canvas keeps the size it was shrunk to.
        get: function () {
            var _a, _b;
            var limited = this._sizeLimitedCanvas;
            var scale = limited &&
                limited.width === ((_a = this.canvas) === null || _a === void 0 ? void 0 : _a.width) &&
                limited.height === ((_b = this.canvas) === null || _b === void 0 ? void 0 : _b.height)
                ? limited.scale
                : 1;
            return this._devicePixelRatioUsed * scale;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Rive.prototype, "viewModelCount", {
        get: function () {
            return this.file.viewModelCount();
        },
        enumerable: false,
        configurable: true
    });
    // Alternative constructor to build a Rive instance from an interface/object
    Rive.new = function (params) {
        warnOnce(DeprecationKeys.legacyConstructors, "This function is deprecated: please use `new Rive({})` instead");
        return new Rive(params);
    };
    /**
     * @experimental Turns on semantics and the accessibility overlay for this
     * instance. Idempotent; safe to call before or after load. Use this to drive
     * a consumer-controlled accessibility toggle when constructed with the
     * default {@link SemanticMode.Disabled}.
     */
    Rive.prototype.enableSemantics = function () {
        this.wake();
        this.semanticsMode = _semantics__WEBPACK_IMPORTED_MODULE_2__.SemanticMode.Enabled;
        this.activateSemantics();
    };
    Rive.prototype.activateSemantics = function () {
        if (this._semanticsActive || this.semanticsMode === _semantics__WEBPACK_IMPORTED_MODULE_2__.SemanticMode.Disabled) {
            return;
        }
        this._semanticsActive = true;
        this.syncSemanticsOnStateMachines();
    };
    Rive.prototype.syncSemanticsOnStateMachines = function () {
        if (!this._semanticsActive || !this.animator) {
            return;
        }
        for (var _i = 0, _a = this.animator.stateMachines; _i < _a.length; _i++) {
            var stateMachine = _a[_i];
            stateMachine.enableSemantics();
        }
    };
    /**
     * Tears down the semantic tree and accessibility overlay. The overlay captures the
     * active state machine in its action closures, so it must not outlive the
     * instances it points at (reset/load delete them)
     */
    Rive.prototype.cleanupSemantics = function () {
        this._semanticTree = null;
        if (this._accessibilityOverlay) {
            this._accessibilityOverlay.destroy();
            this._accessibilityOverlay = null;
        }
    };
    // Event handler for when audio context becomes available
    Rive.prototype.onSystemAudioChanged = function () {
        this.volume = this._volume;
    };
    // Initializes the Rive object either from constructor or load()
    Rive.prototype.init = function (_a) {
        var _this = this;
        var _b, _c, _d, _e, _f;
        var src = _a.src, buffer = _a.buffer, riveFile = _a.riveFile, stateMachine = _a.stateMachine, animations = _a.animations, stateMachines = _a.stateMachines, artboard = _a.artboard, _g = _a.autoplay, autoplay = _g === void 0 ? false : _g, _h = _a.useOffscreenRenderer, useOffscreenRenderer = _h === void 0 ? false : _h, _j = _a.autoBind, autoBind = _j === void 0 ? false : _j, tabIndex = _a.tabIndex, semanticsMode = _a.semanticsMode, semanticsOptions = _a.semanticsOptions, enableGPUCanvas = _a.enableGPUCanvas;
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
            (_c = (_b = this.renderer) === null || _b === void 0 ? void 0 : _b.bindContext) === null || _c === void 0 ? void 0 : _c.call(_b);
            (_d = this.animator) === null || _d === void 0 ? void 0 : _d.stop();
            this.artboard.delete();
            this.artboard = null;
        }
        // Detach before the session is deleted: the handle dies with it.
        if (this.renderer) {
            (_f = (_e = this.renderer).detachSession) === null || _f === void 0 ? void 0 : _f.call(_e);
        }
        this.releaseCurrentRiveFile(/* isTeardown */ false);
        this.src = src;
        this.buffer = buffer;
        this.riveFile = riveFile;
        // initData flips this if it ends up importing the file itself.
        this.ownsRiveFile = false;
        // Sticky across reloads so a constructor-set flag survives; an explicit
        // `false` still turns it off.
        this.deferredRenderer = enableGPUCanvas !== null && enableGPUCanvas !== void 0 ? enableGPUCanvas : this.deferredRenderer;
        this._tabIndex = tabIndex !== null && tabIndex !== void 0 ? tabIndex : null;
        this.semanticsMode = semanticsMode !== null && semanticsMode !== void 0 ? semanticsMode : _semantics__WEBPACK_IMPORTED_MODULE_2__.SemanticMode.Disabled;
        this.semanticsOptions = semanticsOptions !== null && semanticsOptions !== void 0 ? semanticsOptions : this.semanticsOptions;
        // Names of the animations and state machines that should be initialized
        var _k = resolveStartingPlayback({
            stateMachine: stateMachine,
            animations: animations,
            stateMachines: stateMachines,
        }), startingAnimationNames = _k.startingAnimationNames, startingStateMachineNames = _k.startingStateMachineNames;
        // Ensure loaded is marked as false if loading new file
        this.loaded = false;
        this.readyForPlaying = false;
        this.lastRenderTime = 0;
        // Ensure the runtime is loaded. On WebGPU, also wait for a device, which
        // is replaced asynchronously after the last one was lost; a failure
        // surfaces when the renderer is made.
        _runtimeLoader__WEBPACK_IMPORTED_MODULE_1__.RuntimeLoader.awaitInstance()
            .then(function (runtime) {
            return runtime.initWebGPU
                ? runtime.initWebGPU().then(function () { return runtime; }, function () { return runtime; })
                : runtime;
        })
            .then(function (runtime) {
            var _a, _b;
            if (_this.destroyed) {
                return;
            }
            _this.runtime = runtime;
            runtime.onAssetChange = Rive.wakeSettledInstances;
            _this.removeRiveListeners();
            // load() reinitializes without cleanupInstances(); drop any stale overlay
            // bound to the previous file's state machines (no-op on first construct).
            _this.cleanupSemantics();
            _this.deleteRiveRenderer();
            // Read before making the renderer: a WebGPU canvas with no size comes
            // back from it 1x1.
            var unsized = !(_this.canvas.width || _this.canvas.height);
            // Get the canvas where you want to render the animation and create a renderer
            if (_this.enablePerfMarks)
                performance.mark('rive:make-renderer:start');
            try {
                // Always immediate at creation; a deferred file attaches its session
                // to this renderer once the file has loaded.
                _this.renderer = _this.runtime.makeRenderer(_this.canvas, useOffscreenRenderer, {
                    inkbleed: _this._inkbleedCapable,
                    // An immediate file would only re-import for the worker.
                    replayWorker: _this.deferredRenderer &&
                        ((_b = (_a = _this.riveFile) === null || _a === void 0 ? void 0 : _a.deferredRequested) !== null && _b !== void 0 ? _b : true) &&
                        _this.useReplayWorker,
                    onCanvasSizeLimited: function (width, height) {
                        return _this.followRendererResize(width, height);
                    },
                    // Draws notice a restored context, so one has to be scheduled.
                    onContextRestored: function () {
                        _this.removeFromSettledInstances();
                        if (!_this._explicitlyStoppedRendering) {
                            _this.scheduleRendering();
                        }
                    },
                });
                if (!_this.renderer) {
                    throw new Error("Renderer is null, cannot render Rive on the canvas.");
                }
            }
            catch (e) {
                console.error(e);
                throw new RiveError(_this.runtime.initWebGPU
                    ? "Unable to create the renderer, your environment may not support WebGPU. Try the @rive-app/webgl2 runtime as an alternative."
                    : "Unable to create the renderer, your environment may not support WebGL. Try the @rive-app/canvas runtime as an alternative.");
            }
            if (_this._inkbleedCapable) {
                _this.applyInkbleed();
            }
            if (_this.enablePerfMarks) {
                performance.mark('rive:make-renderer:end');
                performance.measure('rive:make-renderer', 'rive:make-renderer:start', 'rive:make-renderer:end');
            }
            // Initial size adjustment based on devicePixelRatio if no width/height are
            // specified explicitly
            if (unsized) {
                _this.resizeDrawingSurfaceToCanvas();
            }
            // Load Rive data from a source uri or a data buffer
            _this.initData(artboard, startingAnimationNames, startingStateMachineNames, autoplay, autoBind)
                .then(function (hasInitialized) {
                if (hasInitialized) {
                    return _this.setupRiveListeners();
                }
            })
                .catch(function (e) {
                // initData already catches RiveErrors for load issues like artboard/state machine initialization
                // failures, so just console error and catch here so we don't double-fire the LoadError event
                console.error(e);
            });
        })
            .catch(function (e) {
            _this.eventManager.fire({ type: EventType.LoadError, data: e.message });
        });
    };
    /**
     * Setup Rive Listeners on the canvas
     * @param riveListenerOptions - Enables TouchEvent events on the canvas. Set to true to allow
     * touch scrolling on the canvas element on touch-enabled devices
     * i.e. { isTouchScrollEnabled: true }
     */
    Rive.prototype.setupRiveListeners = function (riveListenerOptions) {
        var _this = this;
        if (this.eventCleanup) {
            this.eventCleanup();
        }
        this.cleanupKeyboardInteractions();
        if (!this.shouldDisableRiveListeners) {
            var playingStateMachines = this.animator.stateMachines.filter(function (sm) { return sm.playing; });
            var activeStateMachines = playingStateMachines
                .filter(function (sm) { return _this.runtime.hasListeners(sm.instance); })
                .map(function (sm) { return sm.instance; });
            var touchScrollEnabledOption = this.isTouchScrollEnabled;
            var dispatchPointerExit = this.dispatchPointerExit;
            var enableMultiTouch = this.enableMultiTouch;
            if (riveListenerOptions &&
                "isTouchScrollEnabled" in riveListenerOptions) {
                touchScrollEnabledOption = riveListenerOptions.isTouchScrollEnabled;
            }
            this.eventCleanup = (0,_utils__WEBPACK_IMPORTED_MODULE_3__.registerTouchInteractions)({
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
    };
    Object.defineProperty(Rive.prototype, "focusStateMachine", {
        // Assumes a single state machine drives focus.
        get: function () {
            return this.animator.stateMachines.find(function (sm) { return sm.playing && sm.hasFocusNodes; });
        },
        enumerable: false,
        configurable: true
    });
    /**
     * Wire keyboard interactions when a playing state machine has focus nodes.
     * Called at listener setup and lazily each frame so late-bound bindable artboards work.
     */
    Rive.prototype.ensureKeyboardInteractions = function () {
        var _this = this;
        if (this._keyboardInteractions ||
            this.shouldDisableRiveListeners ||
            typeof window === "undefined" ||
            !(this.canvas instanceof HTMLCanvasElement)) {
            return;
        }
        var smWithFocusNodes = this.focusStateMachine;
        if (!smWithFocusNodes) {
            return;
        }
        var currentCanvasTabIndex = this.canvas.tabIndex;
        if (currentCanvasTabIndex === -1 || isNaN(currentCanvasTabIndex)) {
            this.canvas.tabIndex = (this._tabIndex !== null ? this._tabIndex : 0);
        }
        this._keyboardInteractions = new _utils__WEBPACK_IMPORTED_MODULE_3__.KeyboardInteractions({
            canvas: this.canvas,
            stateMachine: smWithFocusNodes.instance,
            hasFocusNodes: true,
            getOverlayElement: function () { var _a, _b; return (_b = (_a = _this._accessibilityOverlay) === null || _a === void 0 ? void 0 : _a.getSemanticOverlayContainer()) !== null && _b !== void 0 ? _b : null; },
            onInput: function () { return _this.wake(); },
        });
    };
    /** Runs inside touchend/mouseup so focusing the proxy raises the mobile keyboard. */
    Rive.prototype.summonKeyboardForGesture = function () {
        if (!this._keyboardInteractions)
            return;
        var activeSm = this.focusStateMachine;
        if (!activeSm)
            return;
        if (this.wantsTextInputSession(activeSm.focusState().expectsTextInput)) {
            this._keyboardInteractions.summonForPointer();
        }
    };
    /** expectsTextInput (not key listeners alone), and with semantics on a textField. */
    Rive.prototype.wantsTextInputSession = function (expectsTextInput) {
        var _a;
        if (!expectsTextInput)
            return false;
        var node = (_a = this._semanticTree) === null || _a === void 0 ? void 0 : _a.focusedNode();
        return node === undefined || node.role === _semantics__WEBPACK_IMPORTED_MODULE_2__.SemanticRole.textField;
    };
    Rive.prototype.advanceAndDrainForPointer = function (elapsedTime, options) {
        this.wake();
        if (!(options === null || options === void 0 ? void 0 : options.pointerDown)) {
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
    };
    Rive.prototype.cleanupKeyboardInteractions = function () {
        var _a;
        if (this._keyboardInteractions) {
            this._keyboardInteractions.cleanup();
            this._keyboardInteractions = null;
        }
        this._prevWantsTextInputSession = false;
        (_a = this._accessibilityOverlay) === null || _a === void 0 ? void 0 : _a.releaseEditingHost(null, null);
    };
    // Survives play/pause/stop so the state machine only receives missed changes on resume.
    Rive.prototype.ensureGamepadInteractions = function () {
        var _this = this;
        if (this._gamepadInteractions ||
            this.shouldDisableGamepad ||
            this.shouldDisableRiveListeners) {
            return;
        }
        this._gamepadInteractions = new _utils__WEBPACK_IMPORTED_MODULE_3__.GamepadInteractions({
            requireFocus: !!this._gamepadOptions.requireFocus,
            isFocusWithin: this.isFocusWithinCanvas,
            onPadConnected: function () { return _this.wake(); },
        });
    };
    Rive.prototype.cleanupGamepadInteractions = function () {
        var _a;
        (_a = this._gamepadInteractions) === null || _a === void 0 ? void 0 : _a.dispose();
        this._gamepadInteractions = null;
    };
    /**
     * Remove Rive Listeners setup on the canvas
     */
    Rive.prototype.removeRiveListeners = function () {
        if (this.eventCleanup) {
            this.eventCleanup();
            this.eventCleanup = null;
        }
        this.cleanupKeyboardInteractions();
    };
    /**
     * If the instance has audio and the system audio is not ready
     * we hook the instance to the audio manager
     */
    Rive.prototype.initializeAudio = function () {
        var _this = this;
        var _a;
        // Initialize audio if needed
        if (audioManager.status == SystemAudioStatus.UNAVAILABLE) {
            if (this.file.hasAudio ||
                (((_a = this.artboard) === null || _a === void 0 ? void 0 : _a.hasAudio) && this._audioEventListener === null)) {
                this._audioEventListener = {
                    type: EventType.AudioStatusChange,
                    callback: function () { return _this.onSystemAudioChanged(); },
                };
                audioManager.add(this._audioEventListener);
                audioManager.establishAudio();
            }
        }
    };
    Rive.prototype.initArtboardSize = function () {
        if (!this.artboard)
            return;
        // Use preset values if they are not undefined
        this._artboardWidth = this.artboard.width =
            this._artboardWidth || this.artboard.width;
        this._artboardHeight = this.artboard.height =
            this._artboardHeight || this.artboard.height;
    };
    // Initializes runtime with Rive data and preps for playing.
    // Returns true for successful initialization.
    Rive.prototype.initData = function (artboardName, animationNames, stateMachineNames, autoplay, autoBind) {
        return __awaiter(this, void 0, void 0, function () {
            var riveFile, error_4, msg;
            var _a, _b, _c, _d, _e, _f;
            return __generator(this, function (_g) {
                switch (_g.label) {
                    case 0:
                        _g.trys.push([0, 8, , 9]);
                        // A caller-supplied riveFile is theirs to release; one we import here is
                        // ours, which matters if a deferred fallback replaces it below.
                        this.ownsRiveFile = this.riveFile == null;
                        if (!this.ownsRiveFile) return [3 /*break*/, 2];
                        riveFile = new RiveFile({
                            src: this.src,
                            buffer: this.buffer,
                            enableRiveAssetCDN: this.enableRiveAssetCDN,
                            deferDecoding: this.deferDecoding,
                            cloud: this.cloud,
                            assetLoader: this.assetLoader,
                            enablePerfMarks: this.enablePerfMarks,
                            // The instance owns this file, so its flag is the file's flag.
                            enableGPUCanvas: this.deferredRenderer,
                        });
                        this.riveFile = riveFile;
                        return [4 /*yield*/, riveFile.init()];
                    case 1:
                        _g.sent();
                        if (this.destroyed) {
                            // In the very unlikely scenario where the rive file created by this Rive is shared by
                            // another rive file, we only want to destroy it if this file is the only owner.
                            riveFile.destroyIfUnused();
                            return [2 /*return*/, false];
                        }
                        _g.label = 2;
                    case 2:
                        if (!(this.riveFile.deferredSession !== null ||
                            this.deferredRenderer ||
                            ((_b = (_a = this.renderer) === null || _a === void 0 ? void 0 : _a.replaysOnWorker) === null || _b === void 0 ? void 0 : _b.call(_a)) === true)) return [3 /*break*/, 7];
                        if (!(((_d = (_c = this.renderer) === null || _c === void 0 ? void 0 : _c.replaysOnWorker) === null || _d === void 0 ? void 0 : _d.call(_c)) === true)) return [3 /*break*/, 4];
                        return [4 /*yield*/, _runtimeLoader__WEBPACK_IMPORTED_MODULE_1__.RuntimeLoader.awaitReplayCaps()];
                    case 3:
                        _g.sent();
                        _g.label = 4;
                    case 4:
                        if (!!this.destroyed) return [3 /*break*/, 6];
                        return [4 /*yield*/, this.resolveDeferredRendering()];
                    case 5:
                        _g.sent();
                        _g.label = 6;
                    case 6:
                        if (this.destroyed) {
                            // cleanup() ran during a re-import. Taking a reference now would
                            // resurrect a file this instance is never going to draw. Only ours
                            // to release — a caller-supplied file stays theirs.
                            if (this.ownsRiveFile) {
                                (_e = this.riveFile) === null || _e === void 0 ? void 0 : _e.destroyIfUnused();
                            }
                            return [2 /*return*/, false];
                        }
                        _g.label = 7;
                    case 7:
                        this.file = this.riveFile.getInstance();
                        this.reportDisplayScale();
                        // Initialize and draw frame
                        this.initArtboard(artboardName, animationNames, stateMachineNames, autoplay, autoBind);
                        // Initialize the artboard size
                        this.initArtboardSize();
                        // Check for audio
                        this.initializeAudio();
                        if (this.semanticsMode === _semantics__WEBPACK_IMPORTED_MODULE_2__.SemanticMode.Enabled) {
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
                                data: (_f = this.src) !== null && _f !== void 0 ? _f : "buffer",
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
                        return [2 /*return*/, true];
                    case 8:
                        error_4 = _g.sent();
                        msg = resolveErrorMessage(error_4);
                        this.eventManager.fire({ type: EventType.LoadError, data: msg });
                        return [2 /*return*/, Promise.reject(msg)];
                    case 9: return [2 /*return*/];
                }
            });
        });
    };
    /**
     * Settles which rendering mode this Rive instance runs in. The file dictates: its rendering mode
     * is fixed at import, and an immediate renderer silently drops a deferred
     * file's resources. Every mismatch warns and degrades to something that
     * renders, so users shouldn't have a blank canvas. A fallback self-reimport replaces `this.riveFile`;
     * only a file this instance imported is released when that happens.
     */
    Rive.prototype.resolveDeferredRendering = function () {
        return __awaiter(this, void 0, void 0, function () {
            var file, ownsFile, renderer, session, deferredOnly, attached_1, attachSession, immediate, _a, copy, attached, fallback;
            var _b, _c;
            return __generator(this, function (_d) {
                switch (_d.label) {
                    case 0:
                        file = this.riveFile;
                        ownsFile = this.ownsRiveFile;
                        renderer = this.renderer;
                        session = file.deferredSession;
                        deferredOnly = ((_b = renderer === null || renderer === void 0 ? void 0 : renderer.replaysOnWorker) === null || _b === void 0 ? void 0 : _b.call(renderer)) === true;
                        if (!(session === null)) return [3 /*break*/, 3];
                        if (!deferredOnly) return [3 /*break*/, 2];
                        console.warn("Rive: this canvas draws on the replay worker, which only replays GPU Canvas files. Re-importing the file with `enableGPUCanvas: true` for this instance.");
                        return [4 /*yield*/, this.attachDeferredCopy(file, renderer)];
                    case 1:
                        attached_1 = (_d.sent()).attached;
                        if (attached_1 && ownsFile) {
                            file.destroyIfUnused();
                        }
                        return [2 /*return*/];
                    case 2:
                        // No second warning when the file asked for deferred and the build
                        // could not honor it; the unsupported-build warning already fired, and
                        // telling the user to set a flag they set would mislead.
                        if (this.deferredRenderer && !file.deferredRequested) {
                            console.warn("Rive: `enableGPUCanvas: true` was ignored because this RiveFile was imported without it. The mode is fixed at import: construct the RiveFile with `enableGPUCanvas: true` to opt in.");
                        }
                        return [2 /*return*/];
                    case 3:
                        if (!this.deferredRenderer) {
                            console.warn("Rive: this RiveFile was imported with `enableGPUCanvas: true`, so this instance renders deferred even though `enableGPUCanvas` is false on the instance. An immediate renderer would drop the file's deferred resources and draw nothing.");
                        }
                        attachSession = renderer === null || renderer === void 0 ? void 0 : renderer.attachSession;
                        if (!(typeof attachSession !== "function")) return [3 /*break*/, 5];
                        // Offscreen renderers share one context across canvases, which a session
                        // cannot record for. An immediate copy of the file still renders.
                        console.warn("Rive: this renderer cannot replay a deferred session (`useOffscreenRenderer` is not supported with deferred rendering). Re-importing the file in immediate mode for this instance.");
                        return [4 /*yield*/, file.reimport(false)];
                    case 4:
                        immediate = _d.sent();
                        if (this.destroyed) {
                            // cleanup() ran while we were importing; nothing will use this copy.
                            immediate.destroyIfUnused();
                            return [2 /*return*/];
                        }
                        this.riveFile = immediate;
                        this.ownsRiveFile = true;
                        if (ownsFile) {
                            // Nothing else can reach the deferred import we just walked away from.
                            file.destroyIfUnused();
                        }
                        return [2 /*return*/];
                    case 5:
                        // Never re-offered once claimed, even if that renderer is gone: the
                        // resources the session's stream refers to died with it.
                        if (!file.sessionClaimed && attachSession.call(renderer, session)) {
                            file.claimSession();
                            return [2 /*return*/];
                        }
                        // Bound to another instance. Re-import from the retained buffer into a
                        // session of our own.
                        file.warnBoundElsewhereOnce();
                        return [4 /*yield*/, this.attachDeferredCopy(file, renderer)];
                    case 6:
                        _a = _d.sent(), copy = _a.copy, attached = _a.attached;
                        if (attached || this.destroyed) {
                            return [2 /*return*/];
                        }
                        if (deferredOnly) {
                            console.warn("Rive: could not attach the re-imported file's deferred session to this canvas, which draws on the replay worker and has no immediate fallback.");
                            return [2 /*return*/];
                        }
                        // The copy's session could not take this canvas either (this renderer
                        // already holds one). An immediate re-import still renders; a deferred file
                        // on an immediate renderer would drop its resources and draw nothing.
                        console.warn("Rive: could not attach the re-imported file's deferred session to this canvas; falling back to immediate rendering for this instance.");
                        // If a leftover session is why the attach failed, it would keep routing
                        // the immediate file's draws into its recorder, which drops them.
                        (_c = renderer.detachSession) === null || _c === void 0 ? void 0 : _c.call(renderer);
                        return [4 /*yield*/, file.reimport(false)];
                    case 7:
                        fallback = _d.sent();
                        // The deferred copy was only ever ours, so it always goes.
                        copy.destroyIfUnused();
                        if (this.destroyed) {
                            fallback.destroyIfUnused();
                            return [2 /*return*/];
                        }
                        this.riveFile = fallback;
                        this.ownsRiveFile = true;
                        if (ownsFile) {
                            file.destroyIfUnused();
                        }
                        return [2 /*return*/];
                }
            });
        });
    };
    // Reloads what this instance was playing. State the reload does not carry,
    // such as a view model instance bound by hand, starts over.
    Rive.prototype.reloadForRestoredContext = function () {
        // A copy re-imported for this instance kept no source to reload from.
        var riveFile = this.ownsRiveFile ? undefined : this.riveFile;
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
            riveFile: riveFile,
            artboard: this.activeArtboard,
            animations: this.playingAnimationNames.concat(this.pausedAnimationNames),
            stateMachines: this.playingStateMachineNames.concat(this.pausedStateMachineNames),
            autoplay: this.isPlaying,
            autoBind: this._viewModelInstance !== null,
            enableGPUCanvas: this.deferredRenderer,
        });
    };
    /**
     * Re-imports `file` deferred and attaches the copy's session to `renderer`.
     * The copy becomes this instance's file either way, unless the instance was
     * destroyed while it imported.
     */
    Rive.prototype.attachDeferredCopy = function (file, renderer) {
        return __awaiter(this, void 0, void 0, function () {
            var copy, copySession, attached;
            var _a;
            return __generator(this, function (_b) {
                switch (_b.label) {
                    case 0: return [4 /*yield*/, file.reimport(true)];
                    case 1:
                        copy = _b.sent();
                        if (this.destroyed) {
                            // The renderer was deleted while we imported; attaching to it would hand
                            // embind a deleted object.
                            copy.destroyIfUnused();
                            return [2 /*return*/, { copy: copy, attached: false }];
                        }
                        this.riveFile = copy;
                        this.ownsRiveFile = true;
                        copySession = copy.deferredSession;
                        attached = copySession !== null && ((_a = renderer.attachSession) === null || _a === void 0 ? void 0 : _a.call(renderer, copySession)) === true;
                        if (attached) {
                            copy.claimSession();
                        }
                        return [2 /*return*/, { copy: copy, attached: attached }];
                }
            });
        });
    };
    // Initialize for playback
    Rive.prototype.initArtboard = function (artboardName, animationNames, stateMachineNames, autoplay, autoBind) {
        var _this = this;
        if (!this.file) {
            return;
        }
        // Fetch the artboard
        var rootArtboard = artboardName
            ? this.file.artboardByName(artboardName)
            : this.file.defaultArtboard();
        // Check we have a working artboard
        if (!rootArtboard) {
            throw new RiveError("Invalid artboard name or no default artboard");
        }
        this.artboard = rootArtboard;
        rootArtboard.volume = this._volume * audioManager.systemVolume;
        // A new artboard has to be drawn, so a settled loop restarts.
        this.wake();
        // Initialize the animator
        this.animator = new Animator(this.runtime, this.artboard, this.eventManager);
        this.animator.onInputChange = function () { return _this.wake(); };
        // Initialize the animations; as loaded hasn't happened yet, we need to
        // suppress firing the play/pause events until the load event has fired. To
        // do this we tell the animator to suppress firing events, and add event
        // firing to the task queue.
        var instanceNames;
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
            var viewModel = this.file.defaultArtboardViewModel(rootArtboard);
            if (viewModel !== null) {
                var runtimeInstance = viewModel.defaultInstance();
                if (runtimeInstance !== null) {
                    var viewModelInstance = new ViewModelInstance(runtimeInstance, null);
                    (0,_utils__WEBPACK_IMPORTED_MODULE_3__.createFinalization)(viewModelInstance, viewModelInstance.runtimeInstance);
                    this.setViewModelInstance(viewModelInstance);
                }
            }
            // ...and a default instance for each global view model (no longer
            // auto-created by the runtime), then apply everything in one rebind.
            for (var _i = 0, _a = this.file.globalViewModelNames(); _i < _a.length; _i++) {
                var name_1 = _a[_i];
                var globalViewModel = this.file.viewModelByName(name_1);
                if (globalViewModel !== null) {
                    var instance = new ViewModel(globalViewModel).defaultInstance();
                    if (instance !== null) {
                        this.setGlobalViewModelInstance(name_1, instance);
                    }
                }
            }
            this.bind();
        }
    };
    // Draws the current artboard frame
    Rive.prototype.drawFrame = function () {
        var _a, _b;
        // A settled instance resumes its loop from this frame, and a frame that
        // called this from a callback doesn't settle.
        this.removeFromSettledInstances();
        this._wakeGeneration++;
        if ((_a = document === null || document === void 0 ? void 0 : document.timeline) === null || _a === void 0 ? void 0 : _a.currentTime) {
            if (this.loaded && this.artboard && !this.frameRequestId) {
                this.draw(null);
                (_b = this.runtime) === null || _b === void 0 ? void 0 : _b.resolveAnimationFrame();
            }
        }
        else {
            this.scheduleRendering();
        }
    };
    // The renderer shrank the canvas from width x height because it can't draw
    // it at that size (WebGPU, past the device's texture limit). Bounds taken
    // from the canvas follow, so the artboard is laid out for the size drawn.
    Rive.prototype.followRendererResize = function (width, height) {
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
        var _a = this._layout, minX = _a.minX, minY = _a.minY, maxX = _a.maxX, maxY = _a.maxY;
        if (minX === 0 && minY === 0 && maxX === width && maxY === height) {
            this.resizeToCanvas();
            this._currentCanvasWidth = this.canvas.width;
            this._currentCanvasHeight = this.canvas.height;
        }
    };
    Rive.prototype._canvasSizeChanged = function () {
        var changed = false;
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
    };
    // Content the artboard's change flag cannot see: ore and GPU canvas commands
    // scripts record straight into the session. Must be read before the renderer
    // clears — clearing marks the stream, so a later read is true every frame.
    Rive.prototype._deferredWorkPending = function () {
        var _a, _b, _c;
        return (_c = (_b = (_a = this.riveFile) === null || _a === void 0 ? void 0 : _a.deferredSession) === null || _b === void 0 ? void 0 : _b.recordedThisFrame()) !== null && _c !== void 0 ? _c : false;
    };
    /** Rive can move focus on its own, so reconcile the text session and DOM focus each frame. */
    Rive.prototype.pollFocusState = function () {
        this.ensureKeyboardInteractions();
        var ki = this._keyboardInteractions;
        var activeSm = ki ? this.focusStateMachine : undefined;
        if (!ki || !activeSm || !(this.canvas instanceof HTMLCanvasElement)) {
            this._prevHasFocus = false;
            this._prevWantsTextInputSession = false;
            return;
        }
        var _a = activeSm.focusState(), hasFocus = _a.hasFocus, expectsTextInput = _a.expectsTextInput;
        this.syncTextInputSession(ki, this.wantsTextInputSession(expectsTextInput));
        this.syncRiveFocus(ki, this.canvas, hasFocus);
    };
    /** Begin/end the text session on wantsSession edges; decorate the proxy while it has DOM focus. */
    Rive.prototype.syncTextInputSession = function (ki, wantsSession) {
        var host = ki.editingHost;
        var overlay = this._accessibilityOverlay;
        if (wantsSession) {
            var began = !this._prevWantsTextInputSession;
            if (began) {
                // In-domain or opted-in only; during pointer-down, pointer-up focuses instead.
                var focusProxy = !this._inPointerDownDrain &&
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
            overlay === null || overlay === void 0 ? void 0 : overlay.releaseEditingHost(this._semanticTree, host);
            ki.endTextInputSession();
        }
        this._prevWantsTextInputSession = wantsSession;
    };
    /** Mirror Rive's hasFocus into the keyboard session state and, on opt-in, canvas focus. */
    Rive.prototype.syncRiveFocus = function (ki, canvas, hasFocus) {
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
            if (ki.focusSessionState === _utils__WEBPACK_IMPORTED_MODULE_3__.FocusSessionState.RiveFocused) {
                ki.setFocusSessionState(_utils__WEBPACK_IMPORTED_MODULE_3__.FocusSessionState.NotFocused);
            }
        }
    };
    /**
     * Handles important sequence of reporting Rive events, advancing the state machine or animation, and invoking various callbacks
     * due to state changes, view model property changes, etc.
     *
     * @param elapsedTime time to advance the state machine by
     * @param frameTime the rAF timestamp; omitted by pointer drains, which skip gamepad polling.
     * @returns false when only state machines are playing and none has anything left to animate
     */
    Rive.prototype.advanceAndReportChanges = function (elapsedTime, frameTime) {
        var _a, _b, _c, _d;
        // - Advance non-paused animations by the elapsed number of seconds
        // - Advance any animations that require scrubbing
        // - Advance to the first frame even when autoplay is false
        var activeAnimations = this.animator.animations
            .filter(function (a) { return a.playing || a.needsScrub; })
            // The scrubbed animations must be applied first to prevent weird artifacts
            // if the playing animations conflict with the scrubbed animating attribuates.
            .sort(function (first) { return (first.needsScrub ? -1 : 1); });
        for (var _i = 0, activeAnimations_1 = activeAnimations; _i < activeAnimations_1.length; _i++) {
            var animation = activeAnimations_1[_i];
            animation.advance(elapsedTime);
            if (animation.instance.didLoop) {
                animation.loopCount += 1;
            }
            animation.apply(1.0);
        }
        // - Advance non-paused state machines by the elapsed number of seconds
        // - Advance to the first frame even when autoplay is false
        var activeStateMachines = this.animator.stateMachines.filter(function (a) { return a.playing; });
        var needsAdvance = activeAnimations.length > 0 || activeStateMachines.length === 0;
        // Gamepad input lands before this frame's advance.
        // Also, frameTime is not passed for other places this function is called (i.e. after pointer events)
        if (frameTime !== undefined) {
            (_a = this._gamepadInteractions) === null || _a === void 0 ? void 0 : _a.handleGamepadInputs(frameTime, (_b = this.gamepadStateMachine) === null || _b === void 0 ? void 0 : _b.instance);
        }
        // Instrument the first 3 frames so the Performance timeline shows precise
        // per-call latency for advance, draw, and flush without polluting the trace.
        var _perfFrame = this.enablePerfMarks && this.frameCount < 3 ? this.frameCount : -1;
        for (var _e = 0, activeStateMachines_1 = activeStateMachines; _e < activeStateMachines_1.length; _e++) {
            var stateMachine = activeStateMachines_1[_e];
            // Check for events before the current frame's state machine advance
            var numEventsReported = stateMachine.reportedEventCount();
            if (numEventsReported) {
                for (var i = 0; i < numEventsReported; i++) {
                    var event_1 = stateMachine.reportedEventAt(i);
                    if (event_1) {
                        if (event_1.type === RiveEventType.OpenUrl) {
                            this.eventManager.fire({
                                type: EventType.RiveEvent,
                                data: event_1,
                            });
                            // Handle the event side effect if explicitly enabled
                            if (this.automaticallyHandleEvents) {
                                var newAnchorTag = document.createElement("a");
                                var _f = event_1, url = _f.url, target = _f.target;
                                var sanitizedUrl = (0,_utils__WEBPACK_IMPORTED_MODULE_3__.sanitizeUrl)(url);
                                url && newAnchorTag.setAttribute("href", sanitizedUrl);
                                target && newAnchorTag.setAttribute("target", target);
                                if (sanitizedUrl && sanitizedUrl !== _utils__WEBPACK_IMPORTED_MODULE_3__.BLANK_URL) {
                                    newAnchorTag.click();
                                }
                            }
                        }
                        else {
                            this.eventManager.fire({
                                type: EventType.RiveEvent,
                                data: event_1,
                            });
                        }
                    }
                }
            }
            if (_perfFrame >= 0)
                performance.mark("rive:sm-advance:start:f".concat(_perfFrame));
            if (stateMachine.advanceAndApply(elapsedTime) !== false) {
                needsAdvance = true;
            }
            if (_perfFrame >= 0) {
                performance.mark("rive:sm-advance:end:f".concat(_perfFrame));
                performance.measure("rive:sm-advance:f".concat(_perfFrame), "rive:sm-advance:start:f".concat(_perfFrame), "rive:sm-advance:end:f".concat(_perfFrame));
            }
            if (this._semanticsActive) {
                var diff = stateMachine.drainSemanticsDiff();
                if (diff) {
                    if (!this._semanticTree) {
                        this._semanticTree = new _semantics__WEBPACK_IMPORTED_MODULE_2__.SemanticTreeModel();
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
                var mainSm_1 = activeStateMachines[0];
                this._accessibilityOverlay = new _semantics__WEBPACK_IMPORTED_MODULE_2__.AccessibilityOverlay({
                    canvas: this.canvas,
                    instanceId: this._instanceId,
                    semanticsOptions: this.semanticsOptions,
                    allowFocusInterrupt: this._focusOptions.allowFocusInterrupt,
                    isEditingHostFocused: this.isEditingHostFocused,
                    fireAction: function (nodeId, actionType) {
                        mainSm_1.fireSemanticAction(nodeId, actionType);
                    },
                    requestFocus: function (nodeId) {
                        return mainSm_1.focusSemanticNode(nodeId);
                    },
                    clearFocus: function () {
                        return mainSm_1.clearFocus();
                    },
                });
            }
            var overlayChange = (_c = this._accessibilityOverlay) === null || _c === void 0 ? void 0 : _c.needsUpdate(this._semanticTree);
            if (overlayChange || this._overlayTransformDirty) {
                // Only recompute the artboard→canvas transform when something that
                // affects it changed (canvas geometry or a layout/dpr input). When only
                // the semantic tree changed we pass null and reuse the existing CSS
                // transform on the overlay container.
                var forwardMat = null;
                if ((overlayChange === null || overlayChange === void 0 ? void 0 : overlayChange.layoutChanged) || this._overlayTransformDirty) {
                    var fit_1 = this._layout.runtimeFit(this.runtime);
                    var alignment = this._layout.runtimeAlignment(this.runtime);
                    forwardMat = this.runtime.computeAlignment(fit_1, alignment, {
                        minX: this._layout.minX,
                        minY: this._layout.minY,
                        maxX: this._layout.maxX,
                        maxY: this._layout.maxY,
                    }, this.artboard.bounds, this.canvasPixelRatio * this._layout.layoutScaleFactor);
                    this._overlayTransformDirty = false;
                }
                this._accessibilityOverlay.update(this._semanticTree, forwardMat, this.canvasPixelRatio, this.artboard.bounds, overlayChange);
                forwardMat === null || forwardMat === void 0 ? void 0 : forwardMat.delete();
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
        (_d = this._viewModelInstance) === null || _d === void 0 ? void 0 : _d.handleCallbacks();
        // Handle callbacks for global view model property changes
        this._globalViewModelInstances.forEach(function (instance) {
            if (instance) {
                instance.handleCallbacks();
            }
        });
        return needsAdvance;
    };
    /**
     * Draw rendering loop; renders animation frames at the correct time interval.
     * @param time the rAF timestamp, or null to draw now without advancing
     */
    Rive.prototype.draw = function (time, onSecond) {
        var _a, _b, _c, _d, _e, _f;
        // Clear the frameRequestId, as we're now rendering a fresh frame
        this.frameRequestId = null;
        // load() tears the artboard down and re-inits asynchronously; a frame
        // queued before that lands here with nothing to draw.
        if (!this.artboard) {
            return;
        }
        // While settled, a timed frame only polls gamepads; pad input or an
        // out-of-frame draw wakes.
        if (this.isInSettledInstances) {
            var padInput = time !== null &&
                !!((_a = this._gamepadInteractions) === null || _a === void 0 ? void 0 : _a.handleGamepadInputs(time, (_b = this.gamepadStateMachine) === null || _b === void 0 ? void 0 : _b.instance));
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
        if (((_d = (_c = this.renderer) === null || _c === void 0 ? void 0 : _c.contextRestored) === null || _d === void 0 ? void 0 : _d.call(_c)) === true) {
            this.reloadForRestoredContext();
            return;
        }
        // The replay worker has yet to take the canvas or is still on earlier
        // frames. Waiting keeps its queue bounded, and the frame that follows
        // advances by the whole wait, so playback keeps time.
        if (((_f = (_e = this.renderer) === null || _e === void 0 ? void 0 : _e.acceptsFrame) === null || _f === void 0 ? void 0 : _f.call(_e)) === false) {
            this.scheduleRendering();
            return;
        }
        var before = performance.now();
        // Instrument the first 3 frames so the Performance timeline shows precise
        // per-call latency for advance, draw, and flush without polluting the trace.
        var _perfFrame = this.enablePerfMarks && this.frameCount < 3 ? this.frameCount : -1;
        var batch = Rive.batchStart;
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
        var frameTime = time === null ? this.lastRenderTime : Math.max(time, this.lastRenderTime);
        // Handle the onSecond callback
        this.renderSecondTimer += frameTime - this.lastRenderTime;
        if (this.renderSecondTimer > 5000) {
            this.renderSecondTimer = 0;
            onSecond === null || onSecond === void 0 ? void 0 : onSecond();
        }
        // Calculate the elapsed time between frames in seconds
        var elapsedTime = (frameTime - this.lastRenderTime) / 1000;
        this.lastRenderTime = frameTime;
        var wakeGenerationAtFrameStart = this._wakeGeneration;
        var assetGenerationAtFrameStart = assetGeneration;
        var needsAdvance = this.advanceAndReportChanges(elapsedTime, time);
        var renderer = this.renderer;
        // Don't draw on a 0-size canvas; redraw once it has area. The observer
        // flags zero size late, so also check the surface itself.
        var hasSurface = this.canvas.width > 0 && this.canvas.height > 0;
        // A 0-second advance always reports work, so only a timed frame can settle.
        // A frame that can't draw, or that saw a wake during its callbacks, keeps going.
        // Deferred work must be read before the renderer clears below.
        var settles = this._enableSettling &&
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
        if (!this._hasZeroSize && hasSurface) {
            // If there was no dirt on this frame, do not clear and draw. The deferred
            // term has to be read here, before `clear()` below: clearing opens the
            // session's recording window and marks its stream, so a read taken after
            // it reports every frame as dirty and nothing is ever skipped.
            if (this.drawOptimization == DrawOptimizationOptions.AlwaysDraw ||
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
                    performance.mark("rive:align-renderer:start:f".concat(_perfFrame));
                this.alignRenderer();
                if (_perfFrame >= 0) {
                    performance.mark("rive:align-renderer:end:f".concat(_perfFrame));
                    performance.measure("rive:align-renderer:f".concat(_perfFrame), "rive:align-renderer:start:f".concat(_perfFrame), "rive:align-renderer:end:f".concat(_perfFrame));
                }
                if (_perfFrame >= 0)
                    performance.mark("rive:artboard-draw:start:f".concat(_perfFrame));
                this.artboard.draw(renderer);
                if (_perfFrame >= 0) {
                    performance.mark("rive:artboard-draw:end:f".concat(_perfFrame));
                    performance.measure("rive:artboard-draw:f".concat(_perfFrame), "rive:artboard-draw:start:f".concat(_perfFrame), "rive:artboard-draw:end:f".concat(_perfFrame));
                }
                renderer.restore();
                if (_perfFrame >= 0)
                    performance.mark("rive:renderer-flush:start:f".concat(_perfFrame));
                renderer.flush();
                if (_perfFrame >= 0) {
                    performance.mark("rive:renderer-flush:end:f".concat(_perfFrame));
                    performance.measure("rive:renderer-flush:f".concat(_perfFrame), "rive:renderer-flush:start:f".concat(_perfFrame), "rive:renderer-flush:end:f".concat(_perfFrame));
                }
                this._needsRedraw = false;
            }
        }
        // Add duration to create frame to durations array
        this.frameCount++;
        var after = performance.now();
        this.frameTimes.push(after);
        this.durations.push(after - before);
        while (this.frameTimes[0] <= after - 1000) {
            this.frameTimes.shift();
            this.durations.shift();
        }
        // Frames keep coming, paused or not, until replay is done with builds.
        var needsFrames = this._needsFrames();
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
        var canReplay = hasSurface && !this._hasZeroSize;
        if (needsFrames && canReplay && !this._explicitlyStoppedRendering) {
            this.scheduleRendering();
        }
    };
    /**
     * Align the renderer
     */
    Rive.prototype.alignRenderer = function () {
        var _a = this, renderer = _a.renderer, runtime = _a.runtime, _layout = _a._layout, artboard = _a.artboard;
        // Align things up safe in the knowledge we can restore if changed
        renderer.align(_layout.runtimeFit(runtime), _layout.runtimeAlignment(runtime), {
            minX: _layout.minX,
            minY: _layout.minY,
            maxX: _layout.maxX,
            maxY: _layout.maxY,
        }, artboard.bounds, this.canvasPixelRatio * _layout.layoutScaleFactor);
    };
    Object.defineProperty(Rive.prototype, "fps", {
        get: function () {
            return this.durations.length;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Rive.prototype, "frameTime", {
        get: function () {
            if (this.durations.length === 0) {
                return 0;
            }
            return (this.durations.reduce(function (a, b) { return a + b; }, 0) / this.durations.length).toFixed(4);
        },
        enumerable: false,
        configurable: true
    });
    /**
     * Cleans up all Wasm-generated objects that need to be manually destroyed:
     * artboard instances, animation instances, state machine instances,
     * renderer instance, file and runtime.
     *
     * Once this is called, you will need to initialise a new instance of the
     * Rive class
     */
    Rive.prototype.cleanup = function () {
        var _this = this;
        var _a, _b, _c, _d;
        if (this._enableSettling && !this.destroyed) {
            settlingEnabledInstanceCount--;
        }
        this.destroyed = true;
        this.removeFromSettledInstances();
        // Stop the renderer if it hasn't already been stopped.
        this.stopRendering();
        // Make the GL context backing this renderer current before any WASM teardown
        // that frees GPU resources. Binding here covers the artboard/file deletes;
        // deleteRiveRenderer() re-binds for the renderer's own delete. No-op on the
        // canvas2d build
        (_b = (_a = this.renderer) === null || _a === void 0 ? void 0 : _a.bindContext) === null || _b === void 0 ? void 0 : _b.call(_a);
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
            (_d = (_c = this.renderer).detachSession) === null || _d === void 0 ? void 0 : _d.call(_c);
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
        this._globalViewModelInstances.forEach(function (instance) {
            return _this.releaseViewModelInstance(instance);
        });
        this._globalViewModelInstances.clear();
        this._dataEnums = null;
    };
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
    Rive.prototype.releaseCurrentRiveFile = function (isTeardown) {
        var _a, _b;
        if (this.file) {
            if (isTeardown || this.ownsRiveFile) {
                (_a = this.riveFile) === null || _a === void 0 ? void 0 : _a.cleanup();
            }
            this.file = null;
        }
        else if (this.ownsRiveFile) {
            (_b = this.riveFile) === null || _b === void 0 ? void 0 : _b.destroyIfUnused();
        }
    };
    /**
     * Cleans up the Renderer object. Only call this API if you no longer
     * need to render Rive content in your session.
     */
    Rive.prototype.deleteRiveRenderer = function () {
        var _a, _b;
        if (this.renderer) {
            // A session outliving this renderer has to stop pointing at it, and its
            // replay state has to drop while this context is still alive. No-op when
            // nothing was ever attached.
            (_b = (_a = this.renderer).detachSession) === null || _b === void 0 ? void 0 : _b.call(_a);
            this.renderer.delete();
        }
        this.renderer = null;
    };
    Object.defineProperty(Rive.prototype, "deferredRendererActive", {
        /**
         * @experimental This API is early and may encounter breaking behavior change without a major version bump
         *
         * Whether this instance is rendering through a deferred session. False whenever
         * a fallback ran, whatever was requested.
         */
        get: function () {
            var _a, _b, _c;
            return (_c = (_b = (_a = this.renderer) === null || _a === void 0 ? void 0 : _a.deferredActive) === null || _b === void 0 ? void 0 : _b.call(_a)) !== null && _c !== void 0 ? _c : false;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Rive.prototype, "pendingShaderBuilds", {
        /**
         * @experimental This API is early and may encounter breaking behavior change without a major version bump
         *
         * Pipelines this content made that are still building on WebGL; 0 where
         * builds don't run in the background or the context failed or was lost.
         * Else above 0 until a frame needing them draws, a lane's held frame aside.
         */
        get: function () {
            var _a, _b, _c;
            return (_c = (_b = (_a = this.renderer) === null || _a === void 0 ? void 0 : _a.pendingShaderBuilds) === null || _b === void 0 ? void 0 : _b.call(_a)) !== null && _c !== void 0 ? _c : 0;
        },
        enumerable: false,
        configurable: true
    });
    // Builds, a held frame's redraw, or GL cleanup still need frames.
    Rive.prototype._needsFrames = function () {
        var _a, _b, _c;
        return (_c = (_b = (_a = this.renderer) === null || _a === void 0 ? void 0 : _a.needsFrames) === null || _b === void 0 ? void 0 : _b.call(_a)) !== null && _c !== void 0 ? _c : false;
    };
    /**
     * Cleans up any Wasm-generated objects that need to be manually destroyed:
     * artboard instances, animation instances, state machine instances.
     *
     * Once this is called, things will need to be reinitialized or bad things
     * might happen.
     */
    Rive.prototype.cleanupInstances = function () {
        var _a;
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
        (_a = this.animator) === null || _a === void 0 ? void 0 : _a.stop();
        if (this.artboard) {
            this.artboard.delete();
            this.artboard = null;
        }
    };
    /**
     * Tries to query the setup Artboard for a text run node with the given name.
     *
     * @param textRunName - Name of the text run node associated with a text object
     * @returns - TextValueRun node or undefined if the text run cannot be queried
     */
    Rive.prototype.retrieveTextRun = function (textRunName) {
        var _a;
        if (!textRunName) {
            console.warn("No text run name provided");
            return;
        }
        if (!this.artboard) {
            console.warn("Tried to access text run, but the Artboard is null");
            return;
        }
        var textRun = this.artboard.textRun(textRunName);
        if (!textRun) {
            console.warn("Could not access a text run with name '".concat(textRunName, "' in the '").concat((_a = this.artboard) === null || _a === void 0 ? void 0 : _a.name, "' Artboard. Note that you must rename a text run node in the Rive editor to make it queryable at runtime."));
            return;
        }
        return textRun;
    };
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
    Rive.prototype.getTextRunValue = function (textRunName) {
        warnOnce(DeprecationKeys.textRuns, textRunsDeprecationWarning);
        var textRun = this.retrieveTextRun(textRunName);
        return textRun ? textRun.text : undefined;
    };
    /**
     * Sets a text value for a given text run node name if possible
     *
     * @deprecated Text run APIs are deprecated: use data binding instead. See
     * {@link https://rive.app/docs/editor/data-binding/migration-guide#updating-text-runs-at-runtime}
     * for how to migrate.
     * @param textRunName - Name of the text run node associated with a text object
     * @param textRunValue - String value to set on the text run node
     */
    Rive.prototype.setTextRunValue = function (textRunName, textRunValue) {
        this.wake();
        warnOnce(DeprecationKeys.textRuns, textRunsDeprecationWarning);
        var textRun = this.retrieveTextRun(textRunName);
        if (textRun) {
            textRun.text = textRunValue;
        }
    };
    /**
     * Warns when playback-control names match linear animations in the
     * Animator's instanced context; state machine playback remain supported.
     *
     * Remove for v3 release
     */
    Rive.prototype.warnIfLinearAnimationNames = function (names, methodName) {
        if (this.animator &&
            this.animator.animations.some(function (a) { return names.includes(a.name); })) {
            warnDeprecatedAnimationNames(methodName);
        }
    };
    /**
     * Plays specified animations or state machines; if none specified, it
     * unpauses everything.
     * @param animationNames Animation or state machine name(s) to play.
     *
     * Deprecated usage: passing linear animation names (control playback with a
     * state machine instead) and passing an array of names (this parameter
     * becomes a single string in the next major version).
     */
    Rive.prototype.play = function (animationNames, autoplay) {
        var _this = this;
        warnIfNamesArray(animationNames, "play");
        var names = mapToStringArray(animationNames);
        // If the file's not loaded, queue up the play
        if (!this.readyForPlaying) {
            this.taskQueue.add({
                action: function () { return _this.play(animationNames, autoplay); },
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
    };
    /**
     * Pauses specified animations or state machines; if none specified, pauses
     * all.
     * @param animationNames Animation or state machine name(s) to pause.
     *
     * Deprecated usage: passing linear animation names (control playback with a
     * state machine instead) and passing an array of names (this parameter
     * becomes a single string in the next major version).
     */
    Rive.prototype.pause = function (animationNames) {
        var _this = this;
        warnIfNamesArray(animationNames, "pause");
        var names = mapToStringArray(animationNames);
        // If the file's not loaded, early out, nothing to pause
        if (!this.readyForPlaying) {
            this.taskQueue.add({
                action: function () { return _this.pause(animationNames); },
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
    };
    /**
     * Scrubs specified animations to the given time; if none specified, scrubs
     * all of them.
     * @deprecated `scrub()` will be removed in a future major version: use a
     * state machine to control playback instead
     */
    Rive.prototype.scrub = function (animationNames, value) {
        var _this = this;
        warnOnce(DeprecationKeys.scrub, "`scrub()` is deprecated and will be removed in a future major version: " +
            "use a state machine to control playback instead.");
        var names = mapToStringArray(animationNames);
        // If the file's not loaded, early out, nothing to pause
        if (!this.readyForPlaying) {
            this.taskQueue.add({
                action: function () { return _this.scrub(animationNames, value); },
            });
            return;
        }
        // Scrub the animation time; we draw a single frame here so that if
        // nothing's currently playing, the scrubbed animation is still rendered/
        this.animator.scrub(names, value || 0);
        this.drawFrame();
    };
    /**
     * Stops specified animations or state machines; if none specified, stops
     * them all.
     * @param animationNames Animation or state machine name(s) to stop.
     *
     * Deprecated usage: passing linear animation names (control playback with a
     * state machine instead) and passing an array of names (this parameter
     * becomes a single string in the next major version).
     */
    Rive.prototype.stop = function (animationNames) {
        var _this = this;
        warnIfNamesArray(animationNames, "stop");
        var names = mapToStringArray(animationNames);
        // If the file's not loaded, early out, nothing to pause
        if (!this.readyForPlaying) {
            this.taskQueue.add({
                action: function () { return _this.stop(animationNames); },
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
    };
    /**
     * Resets the animation
     * @param artboard the name of the artboard, or default if none given
     * @param stateMachine the name of the state machine for playback
     * @param autoplay whether to autoplay when reset, defaults to false
     *
     */
    Rive.prototype.reset = function (params) {
        var _a, _b;
        // Get the current artboard, animations, state machines, and playback states
        var artBoardName = params === null || params === void 0 ? void 0 : params.artboard;
        var _c = resolveStartingPlayback({
            stateMachine: params === null || params === void 0 ? void 0 : params.stateMachine,
            animations: params === null || params === void 0 ? void 0 : params.animations,
            stateMachines: params === null || params === void 0 ? void 0 : params.stateMachines,
        }), animationNames = _c.startingAnimationNames, stateMachineNames = _c.startingStateMachineNames;
        var autoplay = (_a = params === null || params === void 0 ? void 0 : params.autoplay) !== null && _a !== void 0 ? _a : false;
        var autoBind = (_b = params === null || params === void 0 ? void 0 : params.autoBind) !== null && _b !== void 0 ? _b : false;
        // Stop everything and clean up
        this.cleanupInstances();
        // Reinitialize an artboard instance with the state
        this.initArtboard(artBoardName, animationNames, stateMachineNames, autoplay, autoBind);
        // Only drain the task queue once playback commands can execute; tasks
        // queued before then re-add themselves in a loop.
        if (this.readyForPlaying) {
            this.taskQueue.process();
        }
    };
    // Loads a new Rive file, keeping listeners in place
    Rive.prototype.load = function (params) {
        // Before stop(), so a call with no source leaves playback running.
        if (!params.src && !params.buffer && !params.riveFile) {
            throw new RiveError(Rive.missingErrorMessage);
        }
        // Stop all animations
        this.stop();
        // Reinitialize
        this.init(params);
    };
    Object.defineProperty(Rive.prototype, "layout", {
        /**
         * Returns the current layout. Note that layout should be treated as
         * immutable. If you want to change the layout, create a new one use the
         * layout setter
         */
        get: function () {
            return this._layout;
        },
        // Sets a new layout
        set: function (layout) {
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
        },
        enumerable: false,
        configurable: true
    });
    /**
     * Sets the layout bounds to the current canvas size; this is typically called
     * when the canvas is resized
     */
    Rive.prototype.resizeToCanvas = function () {
        this.wake();
        this._layout = this.layout.copyWith({
            minX: 0,
            minY: 0,
            maxX: this.canvas.width,
            maxY: this.canvas.height,
        });
        // Layout bounds feed the overlay transform.
        this._overlayTransformDirty = true;
    };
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
    Rive.prototype.resizeDrawingSurfaceToCanvas = function (customDevicePixelRatio) {
        if (this.canvas instanceof HTMLCanvasElement && !!window) {
            var _a = this.canvas.getBoundingClientRect(), width = _a.width, height = _a.height;
            var dpr = customDevicePixelRatio || window.devicePixelRatio || 1;
            this.canvas.width = dpr * width;
            this.canvas.height = dpr * height;
            // After sizing, so the scale it reports reads the canvas's new size.
            this.devicePixelRatioUsed = dpr;
            this._needsRedraw = true;
            this.resizeToCanvas();
            if (this.layout.fit === Fit.Layout && this.artboard) {
                var scaleFactor = this._layout.layoutScaleFactor;
                this.artboard.width = width / scaleFactor;
                this.artboard.height = height / scaleFactor;
            }
            this.drawFrame();
        }
    };
    Object.defineProperty(Rive.prototype, "source", {
        // Returns the animation source, which may be undefined
        get: function () {
            return this.src;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Rive.prototype, "activeArtboard", {
        /**
         * Returns the name of the active artboard
         */
        get: function () {
            return this.artboard ? this.artboard.name : "";
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Rive.prototype, "semanticTree", {
        /**
         * Returns the semantic tree model when semantics are enabled, or null.
         * The overlay and external consumers use this to inspect the
         * current state of the semantic tree.
         */
        get: function () {
            return this._semanticTree;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Rive.prototype, "accessibilityOverlay", {
        /**
         * Returns the accessibility overlay when semantics are enabled, or null.
         * External consumers can use this to inspect the
         * current state of the accessibility overlay for this instance.
         */
        get: function () {
            return this._accessibilityOverlay;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Rive.prototype, "animationNames", {
        // Returns a list of animation names on the chosen artboard
        get: function () {
            // If the file's not loaded, we got nothing to return
            if (!this.loaded || !this.artboard) {
                return [];
            }
            var animationNames = [];
            for (var i = 0; i < this.artboard.animationCount(); i++) {
                animationNames.push(this.artboard.animationByIndex(i).name);
            }
            return animationNames;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Rive.prototype, "stateMachineNames", {
        /**
         * Returns a list of state machine names from the current artboard
         */
        get: function () {
            // If the file's not loaded, we got nothing to return
            if (!this.loaded || !this.artboard) {
                return [];
            }
            var stateMachineNames = [];
            for (var i = 0; i < this.artboard.stateMachineCount(); i++) {
                stateMachineNames.push(this.artboard.stateMachineByIndex(i).name);
            }
            return stateMachineNames;
        },
        enumerable: false,
        configurable: true
    });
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
    Rive.prototype.stateMachineInputs = function (name) {
        warnOnce(DeprecationKeys.stateMachineInputs, stateMachineInputsDeprecationWarning);
        // If the file's not loaded, early out, nothing to pause
        if (!this.loaded) {
            return;
        }
        var stateMachine = this.animator.stateMachines.find(function (m) { return m.name === name; });
        return stateMachine === null || stateMachine === void 0 ? void 0 : stateMachine.inputs;
    };
    // Returns the input with the provided name at the given path
    Rive.prototype.retrieveInputAtPath = function (name, path) {
        if (!name) {
            console.warn("No input name provided for path '".concat(path, "'"));
            return;
        }
        if (!this.artboard) {
            console.warn("Tried to access input: '".concat(name, "', at path: '").concat(path, "', but the Artboard is null"));
            return;
        }
        var input = this.artboard.inputByPath(name, path);
        if (!input) {
            console.warn("Could not access an input with name: '".concat(name, "', at path:'").concat(path, "'"));
            return;
        }
        return input;
    };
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
    Rive.prototype.setBooleanStateAtPath = function (inputName, value, path) {
        this.wake();
        warnOnce(DeprecationKeys.stateMachineInputs, stateMachineInputsDeprecationWarning);
        var input = this.retrieveInputAtPath(inputName, path);
        if (!input)
            return;
        if (input.type === StateMachineInputType.Boolean) {
            input.asBool().value = value;
        }
        else {
            console.warn("Input with name: '".concat(inputName, "', at path:'").concat(path, "' is not a boolean"));
        }
    };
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
    Rive.prototype.setNumberStateAtPath = function (inputName, value, path) {
        this.wake();
        warnOnce(DeprecationKeys.stateMachineInputs, stateMachineInputsDeprecationWarning);
        var input = this.retrieveInputAtPath(inputName, path);
        if (!input)
            return;
        if (input.type === StateMachineInputType.Number) {
            input.asNumber().value = value;
        }
        else {
            console.warn("Input with name: '".concat(inputName, "', at path:'").concat(path, "' is not a number"));
        }
    };
    /**
     * Fire the trigger with the provided name at the given path
     * @deprecated State machine inputs are deprecated: use data binding
     * properties instead. See
     * {@link https://rive.app/docs/editor/data-binding/migration-guide#state-machine-inputs}
     * for how to migrate.
     * @param input the state machine input name
     * @param path the path the input is located at an artboard level
     */
    Rive.prototype.fireStateAtPath = function (inputName, path) {
        this.wake();
        warnOnce(DeprecationKeys.stateMachineInputs, stateMachineInputsDeprecationWarning);
        var input = this.retrieveInputAtPath(inputName, path);
        if (!input)
            return;
        if (input.type === StateMachineInputType.Trigger) {
            input.asTrigger().fire();
        }
        else {
            console.warn("Input with name: '".concat(inputName, "', at path:'").concat(path, "' is not a trigger"));
        }
    };
    // Returns the TextValueRun object for the provided name at the given path
    Rive.prototype.retrieveTextAtPath = function (name, path) {
        if (!name) {
            console.warn("No text name provided for path '".concat(path, "'"));
            return;
        }
        if (!path) {
            console.warn("No path provided for text '".concat(name, "'"));
            return;
        }
        if (!this.artboard) {
            console.warn("Tried to access text: '".concat(name, "', at path: '").concat(path, "', but the Artboard is null"));
            return;
        }
        var text = this.artboard.textByPath(name, path);
        if (!text) {
            console.warn("Could not access text with name: '".concat(name, "', at path:'").concat(path, "'"));
            return;
        }
        return text;
    };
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
    Rive.prototype.getTextRunValueAtPath = function (textName, path) {
        warnOnce(DeprecationKeys.textRuns, textRunsDeprecationWarning);
        var run = this.retrieveTextAtPath(textName, path);
        if (!run) {
            console.warn("Could not get text with name: '".concat(textName, "', at path:'").concat(path, "'"));
            return;
        }
        return run.text;
    };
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
    Rive.prototype.setTextRunValueAtPath = function (textName, value, path) {
        this.wake();
        warnOnce(DeprecationKeys.textRuns, textRunsDeprecationWarning);
        var run = this.retrieveTextAtPath(textName, path);
        if (!run) {
            console.warn("Could not set text with name: '".concat(textName, "', at path:'").concat(path, "'"));
            return;
        }
        run.text = value;
    };
    Object.defineProperty(Rive.prototype, "playingStateMachineNames", {
        // Returns a list of playing machine names
        get: function () {
            // If the file's not loaded, we got nothing to return
            if (!this.loaded) {
                return [];
            }
            return this.animator.stateMachines
                .filter(function (m) { return m.playing; })
                .map(function (m) { return m.name; });
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Rive.prototype, "playingAnimationNames", {
        // Returns a list of playing animation names
        get: function () {
            // If the file's not loaded, we got nothing to return
            if (!this.loaded) {
                return [];
            }
            return this.animator.animations.filter(function (a) { return a.playing; }).map(function (a) { return a.name; });
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Rive.prototype, "pausedAnimationNames", {
        // Returns a list of paused animation names
        get: function () {
            // If the file's not loaded, we got nothing to return
            if (!this.loaded) {
                return [];
            }
            return this.animator.animations
                .filter(function (a) { return !a.playing; })
                .map(function (a) { return a.name; });
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Rive.prototype, "pausedStateMachineNames", {
        /**
         *  Returns a list of paused machine names
         * @returns a list of state machine names that are paused
         */
        get: function () {
            // If the file's not loaded, we got nothing to return
            if (!this.loaded) {
                return [];
            }
            return this.animator.stateMachines
                .filter(function (m) { return !m.playing; })
                .map(function (m) { return m.name; });
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Rive.prototype, "isPlaying", {
        /**
         * @returns true if any animation is playing
         */
        get: function () {
            return this.animator.isPlaying;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Rive.prototype, "isPaused", {
        /**
         * @returns true if all instanced animations are paused
         */
        get: function () {
            return this.animator.isPaused;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Rive.prototype, "isStopped", {
        /**
         * @returns true if no animations are playing or paused
         */
        get: function () {
            var _a, _b;
            return (_b = (_a = this.animator) === null || _a === void 0 ? void 0 : _a.isStopped) !== null && _b !== void 0 ? _b : true;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Rive.prototype, "bounds", {
        /**
         * @returns the bounds of the current artboard, or undefined if the artboard
         * isn't loaded yet.
         */
        get: function () {
            return this.artboard ? this.artboard.bounds : undefined;
        },
        enumerable: false,
        configurable: true
    });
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
    Rive.prototype.on = function (type, callback) {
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
    };
    /**
     * Unsubscribes from a Rive-generated event
     * @param type the type of event to unsubscribe from
     * @param callback the callback to unsubscribe
     */
    Rive.prototype.off = function (type, callback) {
        this.eventManager.remove({
            type: type,
            callback: callback,
        });
    };
    /**
     * Unsubscribes from a Rive-generated event
     * @deprecated
     * @param callback the callback to unsubscribe from
     */
    Rive.prototype.unsubscribe = function (type, callback) {
        warnOnce(DeprecationKeys.legacyUnsubscribe, "This function is deprecated: please use `off()` instead.");
        this.off(type, callback);
    };
    /**
     * Unsubscribes all Rive listeners from an event type, or everything if no type is
     * given
     * @param type the type of event to unsubscribe from, or all types if
     * undefined
     */
    Rive.prototype.removeAllRiveEventListeners = function (type) {
        this.eventManager.removeAll(type);
    };
    /**
     * Unsubscribes all listeners from an event type, or everything if no type is
     * given
     * @deprecated
     * @param type the type of event to unsubscribe from, or all types if
     * undefined
     */
    Rive.prototype.unsubscribeAll = function (type) {
        warnOnce(DeprecationKeys.legacyUnsubscribe, "This function is deprecated: please use `removeAllRiveEventListeners()` instead.");
        this.removeAllRiveEventListeners(type);
    };
    /**
     * Stops the rendering loop; this is different from pausing in that it doesn't
     * change the state of any animation. It stops rendering from occurring. This
     * is designed for situations such as when Rive isn't visible.
     *
     * The only way to start rendering again is to call `startRendering`.
     * Animations that are marked as playing will start from the position that
     * they would have been at if rendering had not been stopped.
     */
    Rive.prototype.stopRendering = function () {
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
    };
    /**
     * Starts the rendering loop if it has been previously stopped. If the
     * renderer is already active, then this will have zero effect.
     */
    Rive.prototype.startRendering = function () {
        this._explicitlyStoppedRendering = false;
        this.drawFrame();
    };
    Object.defineProperty(Rive.prototype, "isSettled", {
        /**
         * True while `enableSettling` has stopped the render loop because every
         * playing state machine has nothing left to animate. Not set by `pause()`
         * or `stopRendering()`.
         */
        get: function () {
            var _a;
            return this.isInSettledInstances && !!((_a = this.animator) === null || _a === void 0 ? void 0 : _a.isPlaying);
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Rive.prototype, "isInSettledInstances", {
        get: function () {
            return settledInstances.has(this);
        },
        enumerable: false,
        configurable: true
    });
    Rive.prototype.addToSettledInstances = function () {
        settledInstances.add(this);
    };
    Rive.prototype.removeFromSettledInstances = function () {
        settledInstances.delete(this);
    };
    // A paused or stopped loop isn't settled: wakes leave it alone until play()
    // starts rendering again, as they do when settling is off.
    Rive.prototype.removeFromSettledInstancesIfNotPlaying = function () {
        var _a;
        if (!((_a = this.animator) === null || _a === void 0 ? void 0 : _a.isPlaying)) {
            this.removeFromSettledInstances();
        }
    };
    Object.defineProperty(Rive.prototype, "needsNextFrame", {
        /** Whether the loop needs another frame: always, unless settled with no gamepad to poll. */
        get: function () {
            var _a, _b;
            return (!this.isInSettledInstances ||
                (!!((_a = this.animator) === null || _a === void 0 ? void 0 : _a.isPlaying) && !!((_b = this._gamepadInteractions) === null || _b === void 0 ? void 0 : _b.isPolling)));
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Rive.prototype, "gamepadStateMachine", {
        /** The state machine that receives gamepad input. */
        get: function () {
            return this.animator.stateMachines.find(function (sm) { return sm.playing; });
        },
        enumerable: false,
        configurable: true
    });
    /** Records a change, and restarts the loop if it stopped because it settled. */
    Rive.prototype.wake = function () {
        this._wakeGeneration++;
        if (!this.isInSettledInstances) {
            return;
        }
        this.removeFromSettledInstances();
        if (!this._explicitlyStoppedRendering) {
            this.scheduleRendering();
        }
    };
    Rive.prototype.scheduleRendering = function () {
        var _a, _b;
        if (this.loaded && this.artboard && !this.frameRequestId) {
            if (this.runtime.requestAnimationFrame) {
                this.frameRequestId = this.runtime.requestAnimationFrame(this._boundDraw, ((_b = (_a = this.renderer) === null || _a === void 0 ? void 0 : _a.replaysOnWorker) === null || _b === void 0 ? void 0 : _b.call(_a)) === true);
            }
            else {
                this.frameRequestId = requestAnimationFrame(this._boundDraw);
            }
        }
    };
    /**
     * Called when document.visibilitychange fires (tab change, window minimize, etc.).
     * Cancels the rAF loop on hide and resets the time reference so that no accumulated time is
     * applied to state machines when the tab becomes visible again. This prevents state machine
     * advances with large time deltas when rAF starts up again.
     */
    Rive.prototype._onPageVisibilityChange = function () {
        var _a, _b;
        if (document.hidden) {
            if (this.frameRequestId !== null) {
                if ((_a = this.runtime) === null || _a === void 0 ? void 0 : _a.cancelAnimationFrame) {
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
            ((((_b = this.animator) === null || _b === void 0 ? void 0 : _b.isPlaying) && this.needsNextFrame) || this._needsFrames())) {
            this.scheduleRendering();
        }
    };
    /**
     * Enables frames-per-second (FPS) reporting for the runtime
     * If no callback is provided, Rive will append a fixed-position div at the top-right corner of
     * the page with the FPS reading
     * @param fpsCallback - Callback from the runtime during the RAF loop that supplies the FPS value
     */
    Rive.prototype.enableFPSCounter = function (fpsCallback) {
        this.runtime.enableFPSCounter(fpsCallback);
    };
    /**
     * Disables frames-per-second (FPS) reporting for the runtime
     */
    Rive.prototype.disableFPSCounter = function () {
        this.runtime.disableFPSCounter();
    };
    Object.defineProperty(Rive.prototype, "contents", {
        /**
         * Returns the contents of a Rive file: the artboards, animations, and state machines
         */
        get: function () {
            if (!this.loaded) {
                return undefined;
            }
            var riveContents = {
                artboards: [],
            };
            for (var i = 0; i < this.file.artboardCount(); i++) {
                var artboard = this.file.artboardByIndex(i);
                var artboardContents = {
                    name: artboard.name,
                    animations: [],
                    stateMachines: [],
                };
                for (var j = 0; j < artboard.animationCount(); j++) {
                    var animation = artboard.animationByIndex(j);
                    artboardContents.animations.push(animation.name);
                }
                for (var k = 0; k < artboard.stateMachineCount(); k++) {
                    var stateMachine = artboard.stateMachineByIndex(k);
                    var name_2 = stateMachine.name;
                    var instance = new this.runtime.StateMachineInstance(stateMachine, artboard);
                    var inputContents = [];
                    for (var l = 0; l < instance.inputCount(); l++) {
                        var input = instance.input(l);
                        inputContents.push({ name: input.name, type: input.type });
                    }
                    artboardContents.stateMachines.push({
                        name: name_2,
                        inputs: inputContents,
                    });
                }
                riveContents.artboards.push(artboardContents);
            }
            return riveContents;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Rive.prototype, "volume", {
        /**
         * Getter / Setter for the volume of the artboard
         */
        get: function () {
            if (this.artboard && this.artboard.volume !== this._volume) {
                this._volume = this.artboard.volume;
            }
            return this._volume;
        },
        set: function (value) {
            this._volume = value;
            if (this.artboard) {
                this.artboard.volume = value * audioManager.systemVolume;
            }
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Rive.prototype, "artboardWidth", {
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
        get: function () {
            var _a;
            if (this.artboard) {
                return this.artboard.width;
            }
            return (_a = this._artboardWidth) !== null && _a !== void 0 ? _a : 0;
        },
        set: function (value) {
            this.wake();
            this._artboardWidth = value;
            if (this.artboard) {
                this.artboard.width = value;
            }
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Rive.prototype, "artboardHeight", {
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
        get: function () {
            var _a;
            if (this.artboard) {
                return this.artboard.height;
            }
            return (_a = this._artboardHeight) !== null && _a !== void 0 ? _a : 0;
        },
        set: function (value) {
            this.wake();
            this._artboardHeight = value;
            if (this.artboard) {
                this.artboard.height = value;
            }
        },
        enumerable: false,
        configurable: true
    });
    /**
     * Reset the artboard size to its original values.
     */
    Rive.prototype.resetArtboardSize = function () {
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
    };
    Object.defineProperty(Rive.prototype, "devicePixelRatioUsed", {
        /**
         * The device pixel ratio used in rendering and canvas/artboard resizing.
         *
         * This value will be overidden by the device pixel ratio used in
         * {@link resizeDrawingSurfaceToCanvas}. If you use that method, do not set this value.
         */
        get: function () {
            return this._devicePixelRatioUsed;
        },
        set: function (value) {
            this.wake();
            if (value !== this._devicePixelRatioUsed) {
                this._overlayTransformDirty = true;
            }
            this._devicePixelRatioUsed = value;
            this.reportDisplayScale();
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(Rive.prototype, "inkbleed", {
        /**
         * @experimental (WebGL2 and WebGPU) Whether inkbleed antialiasing is in effect. Can only be
         * turned on if `enableInkbleed: true` was passed at construction.
         */
        get: function () {
            return this._inkbleedCapable && this._inkbleed;
        },
        set: function (value) {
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
        },
        enumerable: false,
        configurable: true
    });
    Rive.prototype.applyInkbleed = function () {
        var enabled = this._inkbleed;
        var setInkbleed = this.renderer.setInkbleed;
        var supported = typeof setInkbleed === "function"
            ? setInkbleed.call(this.renderer, enabled)
            : !enabled;
        if (!supported) {
            this._inkbleedCapable = false;
            if (!Rive.inkbleedUnsupportedWarned) {
                Rive.inkbleedUnsupportedWarned = true;
                console.warn("Rive: `inkbleed` is not supported by this renderer (it needs @rive-app/webgl2 without `useOffscreenRenderer`, and a canvas context with depth and stencil). Rendering without it.");
            }
        }
    };
    // Not per frame: the scale is per file, and instances sharing one would trade
    // it every frame.
    Rive.prototype.reportDisplayScale = function () {
        var _a;
        (_a = this.file) === null || _a === void 0 ? void 0 : _a.displayScale(this.canvasPixelRatio * this._layout.layoutScaleFactor);
    };
    /**
     * Sets the main view model instance and applies it (rebinds). Equivalent to
     * `setViewModelInstance(vmi)` followed by `bind()`.
     */
    Rive.prototype.bindViewModelInstance = function (viewModelInstance) {
        this.wake();
        if (!viewModelInstance) {
            return;
        }
        this.setViewModelInstance(viewModelInstance);
        this.bind();
    };
    /**
     * Sets the main view model instance in the data context WITHOUT rebinding.
     * Call {@link bind} to apply. Use this with {@link setGlobalViewModelInstance}
     * to batch multiple changes into a single rebind.
     */
    Rive.prototype.setViewModelInstance = function (viewModelInstance) {
        this.wake();
        var runtimeInstance = viewModelInstance === null || viewModelInstance === void 0 ? void 0 : viewModelInstance.runtimeInstance;
        if (!this.artboard ||
            this.destroyed ||
            !viewModelInstance ||
            !runtimeInstance) {
            return;
        }
        this.holdViewModelInstance(viewModelInstance, this._viewModelInstance);
        this._viewModelInstance = viewModelInstance;
        if (this.animator.stateMachines.length > 0) {
            this.animator.stateMachines.forEach(function (stateMachine) {
                return stateMachine.instance.setViewModelInstance(runtimeInstance);
            });
        }
        else {
            this.artboard.setViewModelInstance(runtimeInstance);
        }
    };
    /** Takes a reference to `next` in place of `previous`; with settling on, writes to `next` wake this instance. */
    Rive.prototype.holdViewModelInstance = function (next, previous) {
        next.internalIncrementReferenceCount();
        this.releaseViewModelInstance(previous);
        if (this._enableSettling) {
            next.internalAddWakeCallback(this._wakeFromViewModel);
        }
    };
    Rive.prototype.releaseViewModelInstance = function (instance) {
        instance === null || instance === void 0 ? void 0 : instance.internalRemoveWakeCallback(this._wakeFromViewModel);
        instance === null || instance === void 0 ? void 0 : instance.cleanup();
    };
    /**
     * Applies any pending `set*` view model instance changes by rebinding the
     * data binds once.
     * Implicitly creates and binds any view models that have not been set.
     */
    Rive.prototype.bind = function () {
        this.wake();
        if (!this.artboard || this.destroyed) {
            return;
        }
        if (this.animator.stateMachines.length > 0) {
            this.animator.stateMachines.forEach(function (stateMachine) {
                return stateMachine.instance.bind();
            });
        }
        else {
            this.artboard.bind();
        }
    };
    Object.defineProperty(Rive.prototype, "viewModelInstance", {
        get: function () {
            return this._viewModelInstance;
        },
        enumerable: false,
        configurable: true
    });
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
    Rive.prototype.setGlobalViewModelInstance = function (name, viewModelInstance) {
        this.wake();
        var runtimeInstance = viewModelInstance === null || viewModelInstance === void 0 ? void 0 : viewModelInstance.runtimeInstance;
        if (!this.artboard || this.destroyed || !runtimeInstance) {
            return false;
        }
        var bound = false;
        if (this.animator.stateMachines.length > 0) {
            this.animator.stateMachines.forEach(function (stateMachine) {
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
    };
    /**
     * @param name - the name of the global view model
     * @returns the global view model instance bound under the given name — the
     * instance set via {@link setGlobalViewModelInstance} or one created by
     * auto-bind — or null if none has been set/created for that name (globals are
     * not auto-created; the getter never creates one).
     */
    Rive.prototype.globalViewModelInstance = function (name) {
        var cached = this._globalViewModelInstances.get(name);
        if (cached) {
            return cached;
        }
        if (!this.artboard || this.destroyed) {
            return null;
        }
        // State machines share the artboard's data context; query the first one
        // when present (mirroring how the setter routes), otherwise the artboard.
        // This is a pure read — it returns null unless an instance was set/bound.
        var runtimeInstance = this.animator.stateMachines.length > 0
            ? this.animator.stateMachines[0].instance.globalViewModelInstance(name)
            : this.artboard.globalViewModelInstance(name);
        if (runtimeInstance === null) {
            return null;
        }
        var viewModelInstance = new ViewModelInstance(runtimeInstance, null);
        (0,_utils__WEBPACK_IMPORTED_MODULE_3__.createFinalization)(viewModelInstance, runtimeInstance);
        this.holdViewModelInstance(viewModelInstance, undefined);
        this._globalViewModelInstances.set(name, viewModelInstance);
        return viewModelInstance;
    };
    /**
     * @returns the names of the file's global view models, in file order. Use
     * these with {@link setGlobalViewModelInstance} / {@link globalViewModelInstance}.
     */
    Rive.prototype.globalViewModelNames = function () {
        var _a, _b;
        return (_b = (_a = this.file) === null || _a === void 0 ? void 0 : _a.globalViewModelNames()) !== null && _b !== void 0 ? _b : [];
    };
    Rive.prototype.viewModelByIndex = function (index) {
        var viewModel = this.file.viewModelByIndex(index);
        if (viewModel !== null) {
            return new ViewModel(viewModel);
        }
        return null;
    };
    Rive.prototype.viewModelByName = function (name) {
        var _a;
        return (_a = this.riveFile) === null || _a === void 0 ? void 0 : _a.viewModelByName(name);
    };
    Rive.prototype.enums = function () {
        if (this._dataEnums === null) {
            var dataEnums = this.file.enums();
            this._dataEnums = dataEnums.map(function (dataEnum) {
                return new DataEnum(dataEnum);
            });
        }
        return this._dataEnums;
    };
    Rive.prototype.defaultViewModel = function () {
        if (this.artboard) {
            var viewModel = this.file.defaultArtboardViewModel(this.artboard);
            if (viewModel) {
                return new ViewModel(viewModel);
            }
        }
        return null;
    };
    /**
     * @deprecated This function is deprecated. For better stability and memory management
     * use `getBindableArtboard()` instead.
     * @param {string} name - The name of the artboard.
     * @returns {Artboard} The artboard to bind to.
     */
    Rive.prototype.getArtboard = function (name) {
        var _a, _b;
        return (_b = (_a = this.riveFile) === null || _a === void 0 ? void 0 : _a.getArtboard(name)) !== null && _b !== void 0 ? _b : null;
    };
    Rive.prototype.getBindableArtboard = function (name) {
        var _a, _b;
        return (_b = (_a = this.riveFile) === null || _a === void 0 ? void 0 : _a.getBindableArtboard(name)) !== null && _b !== void 0 ? _b : null;
    };
    Rive.prototype.getDefaultBindableArtboard = function () {
        var _a, _b;
        return (_b = (_a = this.riveFile) === null || _a === void 0 ? void 0 : _a.getDefaultBindableArtboard()) !== null && _b !== void 0 ? _b : null;
    };
    /**
     * Clear focus applicable to active state machines with focus nodes. Useful if users want to
     * reset focus state and behavior within the Rive graphic at any point (i.e. blurring off the canvas)
     */
    Rive.prototype.clearFocus = function () {
        var playingStateMachines = this.animator.stateMachines.filter(function (sm) { return sm.playing && sm.hasFocusNodes; });
        playingStateMachines.forEach(function (sm) { return sm.clearFocus(); });
    };
    Rive.inkbleedUnsupportedWarned = false;
    Rive.replayContextLostWarned = false;
    Rive.inkbleedNotCapableWarned = false;
    // Error message for missing source or buffer
    Rive.missingErrorMessage = "Rive source file or data buffer required";
    // Error message for removed rive file
    Rive.cleanupErrorMessage = "Attempt to use file after calling cleanup.";
    // Asset changes have no owning instance, so they wake every settled one;
    // a frame running now sees assetGeneration move.
    Rive.wakeSettledInstances = function () {
        assetGeneration++;
        // Waking removes the instance from the set.
        Array.from(settledInstances).forEach(function (rive) { return rive.wake(); });
    };
    // performance.now() at the current rAF batch's start; first frames seed from it.
    Rive.batchStart = { time: -1, now: 0 };
    return Rive;
}());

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
var ViewModel = /** @class */ (function () {
    function ViewModel(viewModel) {
        this._viewModel = viewModel;
    }
    Object.defineProperty(ViewModel.prototype, "instanceCount", {
        get: function () {
            return this._viewModel.instanceCount;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(ViewModel.prototype, "name", {
        get: function () {
            return this._viewModel.name;
        },
        enumerable: false,
        configurable: true
    });
    ViewModel.prototype.instanceByIndex = function (index) {
        var instance = this._viewModel.instanceByIndex(index);
        if (instance !== null) {
            var viewModelInstance = new ViewModelInstance(instance, null);
            (0,_utils__WEBPACK_IMPORTED_MODULE_3__.createFinalization)(viewModelInstance, instance);
            return viewModelInstance;
        }
        return null;
    };
    ViewModel.prototype.instanceByName = function (name) {
        var instance = this._viewModel.instanceByName(name);
        if (instance !== null) {
            var viewModelInstance = new ViewModelInstance(instance, null);
            (0,_utils__WEBPACK_IMPORTED_MODULE_3__.createFinalization)(viewModelInstance, instance);
            return viewModelInstance;
        }
        return null;
    };
    ViewModel.prototype.defaultInstance = function () {
        var runtimeInstance = this._viewModel.defaultInstance();
        if (runtimeInstance !== null) {
            var viewModelInstance = new ViewModelInstance(runtimeInstance, null);
            (0,_utils__WEBPACK_IMPORTED_MODULE_3__.createFinalization)(viewModelInstance, runtimeInstance);
            return viewModelInstance;
        }
        return null;
    };
    ViewModel.prototype.instance = function () {
        var runtimeInstance = this._viewModel.instance();
        if (runtimeInstance !== null) {
            var viewModelInstance = new ViewModelInstance(runtimeInstance, null);
            (0,_utils__WEBPACK_IMPORTED_MODULE_3__.createFinalization)(viewModelInstance, runtimeInstance);
            return viewModelInstance;
        }
        return null;
    };
    Object.defineProperty(ViewModel.prototype, "properties", {
        get: function () {
            return this._viewModel.getProperties();
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(ViewModel.prototype, "instanceNames", {
        get: function () {
            return this._viewModel.getInstanceNames();
        },
        enumerable: false,
        configurable: true
    });
    return ViewModel;
}());

var DataEnum = /** @class */ (function () {
    function DataEnum(dataEnum) {
        this._dataEnum = dataEnum;
    }
    Object.defineProperty(DataEnum.prototype, "name", {
        get: function () {
            return this._dataEnum.name;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(DataEnum.prototype, "values", {
        get: function () {
            return this._dataEnum.values;
        },
        enumerable: false,
        configurable: true
    });
    return DataEnum;
}());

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
var ViewModelInstance = /** @class */ (function () {
    function ViewModelInstance(runtimeInstance, parent) {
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
    Object.defineProperty(ViewModelInstance.prototype, "runtimeInstance", {
        get: function () {
            return this._runtimeInstance;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(ViewModelInstance.prototype, "nativeInstance", {
        get: function () {
            return this._runtimeInstance;
        },
        enumerable: false,
        configurable: true
    });
    ViewModelInstance.prototype.handleCallbacks = function () {
        if (this._propertiesWithCallbacks.length !== 0) {
            this._propertiesWithCallbacks.forEach(function (property) {
                property.handleCallbacks();
            });
            this._propertiesWithCallbacks.forEach(function (property) {
                property.clearChanges();
            });
        }
        this._children.forEach(function (child) { return child.handleCallbacks(); });
    };
    /*
     * method for internal use, it shouldn't be called externally
     */
    ViewModelInstance.prototype.internalAddWakeCallback = function (callback) {
        var _a;
        if (!this._wakeCallbacks) {
            this._wakeCallbacks = new Map();
        }
        this._wakeCallbacks.set(callback, ((_a = this._wakeCallbacks.get(callback)) !== null && _a !== void 0 ? _a : 0) + 1);
    };
    /*
     * method for internal use, it shouldn't be called externally
     */
    ViewModelInstance.prototype.internalRemoveWakeCallback = function (callback) {
        var _a;
        var count = (_a = this._wakeCallbacks) === null || _a === void 0 ? void 0 : _a.get(callback);
        if (count === undefined) {
            return;
        }
        if (count > 1) {
            this._wakeCallbacks.set(callback, count - 1);
        }
        else {
            this._wakeCallbacks.delete(callback);
        }
    };
    /*
     * method for internal use, it shouldn't be called externally.
     * Wakes every Rive instance this is bound to, directly or through any parent.
     */
    ViewModelInstance.prototype.internalWake = function () {
        // Only an instance with settling on has anything to wake, including one
        // mid-frame that hasn't settled yet.
        if (settlingEnabledInstanceCount > 0) {
            this.wakeOwners(new Set());
        }
    };
    ViewModelInstance.prototype.wakeOwners = function (visited) {
        var _a;
        if (visited.has(this)) {
            return;
        }
        visited.add(this);
        (_a = this._wakeCallbacks) === null || _a === void 0 ? void 0 : _a.forEach(function (_count, callback) { return callback(); });
        // Walks the parent chain and wakes all Rive instance owners of that instance
        this._parents.forEach(function (parent) { return parent.wakeOwners(visited); });
    };
    ViewModelInstance.prototype.addParent = function (parent) {
        if (!this._parents.includes(parent)) {
            this._parents.push(parent);
            if (this._propertiesWithCallbacks.length > 0 ||
                this._children.length > 0) {
                parent.addToViewModelCallbacks(this);
            }
        }
    };
    ViewModelInstance.prototype.removeParent = function (parent) {
        var index = this._parents.indexOf(parent);
        if (index !== -1) {
            var parent_1 = this._parents[index];
            parent_1.removeFromViewModelCallbacks(this);
            this._parents.splice(index, 1);
        }
    };
    /*
     * method for internal use, it shouldn't be called externally
     */
    ViewModelInstance.prototype.addToPropertyCallbacks = function (property) {
        var _this = this;
        if (!this._propertiesWithCallbacks.includes(property)) {
            this._propertiesWithCallbacks.push(property);
            if (this._propertiesWithCallbacks.length > 0) {
                this._parents.forEach(function (parent) {
                    parent.addToViewModelCallbacks(_this);
                });
            }
        }
    };
    /*
     * method for internal use, it shouldn't be called externally
     */
    ViewModelInstance.prototype.removeFromPropertyCallbacks = function (property) {
        var _this = this;
        if (this._propertiesWithCallbacks.includes(property)) {
            this._propertiesWithCallbacks = this._propertiesWithCallbacks.filter(function (prop) { return prop !== property; });
            if (this._children.length === 0 &&
                this._propertiesWithCallbacks.length === 0) {
                this._parents.forEach(function (parent) {
                    parent.removeFromViewModelCallbacks(_this);
                });
            }
        }
    };
    /*
     * method for internal use, it shouldn't be called externally
     */
    ViewModelInstance.prototype.addToViewModelCallbacks = function (instance) {
        var _this = this;
        if (!this._children.includes(instance)) {
            this._children.push(instance);
            this._parents.forEach(function (parent) {
                parent.addToViewModelCallbacks(_this);
            });
        }
    };
    /*
     * method for internal use, it shouldn't be called externally
     */
    ViewModelInstance.prototype.removeFromViewModelCallbacks = function (instance) {
        var _this = this;
        if (this._children.includes(instance)) {
            this._children = this._children.filter(function (child) { return child !== instance; });
            if (this._children.length === 0 &&
                this._propertiesWithCallbacks.length === 0) {
                this._parents.forEach(function (parent) {
                    parent.removeFromViewModelCallbacks(_this);
                });
            }
        }
    };
    ViewModelInstance.prototype.clearCallbacks = function () {
        this._propertiesWithCallbacks.forEach(function (property) {
            property.clearCallbacks();
        });
    };
    ViewModelInstance.prototype.propertyFromPath = function (path, type) {
        var pathSegments = path.split("/");
        return this.propertyFromPathSegments(pathSegments, 0, type);
    };
    ViewModelInstance.prototype.viewModelFromPathSegments = function (pathSegments, index) {
        var viewModelInstance = this.internalViewModelInstance(pathSegments[index]);
        if (viewModelInstance !== null) {
            if (index == pathSegments.length - 1) {
                return viewModelInstance;
            }
            else {
                return viewModelInstance.viewModelFromPathSegments(pathSegments, index++);
            }
        }
        return null;
    };
    ViewModelInstance.prototype.propertyFromPathSegments = function (pathSegments, index, type) {
        var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q, _r, _s, _t, _u, _v;
        if (index < pathSegments.length - 1) {
            var viewModelInstance = this.internalViewModelInstance(pathSegments[index]);
            if (viewModelInstance !== null) {
                return viewModelInstance.propertyFromPathSegments(pathSegments, index + 1, type);
            }
            else {
                return null;
            }
        }
        var instance = null;
        switch (type) {
            case PropertyType.Number:
                instance = (_b = (_a = this._runtimeInstance) === null || _a === void 0 ? void 0 : _a.number(pathSegments[index])) !== null && _b !== void 0 ? _b : null;
                if (instance !== null) {
                    return new ViewModelInstanceNumber(instance, this);
                }
                break;
            case PropertyType.String:
                instance = (_d = (_c = this._runtimeInstance) === null || _c === void 0 ? void 0 : _c.string(pathSegments[index])) !== null && _d !== void 0 ? _d : null;
                if (instance !== null) {
                    return new ViewModelInstanceString(instance, this);
                }
                break;
            case PropertyType.Boolean:
                instance = (_f = (_e = this._runtimeInstance) === null || _e === void 0 ? void 0 : _e.boolean(pathSegments[index])) !== null && _f !== void 0 ? _f : null;
                if (instance !== null) {
                    return new ViewModelInstanceBoolean(instance, this);
                }
                break;
            case PropertyType.Color:
                instance = (_h = (_g = this._runtimeInstance) === null || _g === void 0 ? void 0 : _g.color(pathSegments[index])) !== null && _h !== void 0 ? _h : null;
                if (instance !== null) {
                    return new ViewModelInstanceColor(instance, this);
                }
                break;
            case PropertyType.Trigger:
                instance = (_k = (_j = this._runtimeInstance) === null || _j === void 0 ? void 0 : _j.trigger(pathSegments[index])) !== null && _k !== void 0 ? _k : null;
                if (instance !== null) {
                    return new ViewModelInstanceTrigger(instance, this);
                }
                break;
            case PropertyType.Enum:
                instance = (_m = (_l = this._runtimeInstance) === null || _l === void 0 ? void 0 : _l.enum(pathSegments[index])) !== null && _m !== void 0 ? _m : null;
                if (instance !== null) {
                    return new ViewModelInstanceEnum(instance, this);
                }
                break;
            case PropertyType.List:
                instance = (_p = (_o = this._runtimeInstance) === null || _o === void 0 ? void 0 : _o.list(pathSegments[index])) !== null && _p !== void 0 ? _p : null;
                if (instance !== null) {
                    return new ViewModelInstanceList(instance, this);
                }
                break;
            case PropertyType.Image:
                instance = (_r = (_q = this._runtimeInstance) === null || _q === void 0 ? void 0 : _q.image(pathSegments[index])) !== null && _r !== void 0 ? _r : null;
                if (instance !== null) {
                    return new ViewModelInstanceAssetImage(instance, this);
                }
                break;
            case PropertyType.Font:
                instance = (_t = (_s = this._runtimeInstance) === null || _s === void 0 ? void 0 : _s.font(pathSegments[index])) !== null && _t !== void 0 ? _t : null;
                if (instance !== null) {
                    return new ViewModelInstanceAssetFont(instance, this);
                }
                break;
            case PropertyType.Artboard:
                instance = (_v = (_u = this._runtimeInstance) === null || _u === void 0 ? void 0 : _u.artboard(pathSegments[index])) !== null && _v !== void 0 ? _v : null;
                if (instance !== null) {
                    return new ViewModelInstanceArtboard(instance, this);
                }
                break;
        }
        return null;
    };
    ViewModelInstance.prototype.internalViewModelInstance = function (name) {
        var _a;
        if (this._viewModelInstances.has(name)) {
            return this._viewModelInstances.get(name);
        }
        var viewModelRuntimeInstance = (_a = this._runtimeInstance) === null || _a === void 0 ? void 0 : _a.viewModel(name);
        if (viewModelRuntimeInstance !== null) {
            var viewModelInstance = new ViewModelInstance(viewModelRuntimeInstance, this);
            (0,_utils__WEBPACK_IMPORTED_MODULE_3__.createFinalization)(viewModelInstance, viewModelRuntimeInstance);
            viewModelInstance.internalIncrementReferenceCount();
            this._viewModelInstances.set(name, viewModelInstance);
            return viewModelInstance;
        }
        return null;
    };
    /**
     * method to access a property instance of type number belonging
     * to the view model instance or to a nested view model instance
     * @param path - path to the number property
     */
    ViewModelInstance.prototype.number = function (path) {
        var viewmodelInstanceValue = this.propertyFromPath(path, PropertyType.Number);
        return viewmodelInstanceValue;
    };
    /**
     * method to access a property instance of type string belonging
     * to the view model instance or to a nested view model instance
     * @param path - path to the string property
     */
    ViewModelInstance.prototype.string = function (path) {
        var viewmodelInstanceValue = this.propertyFromPath(path, PropertyType.String);
        return viewmodelInstanceValue;
    };
    /**
     * method to access a property instance of type boolean belonging
     * to the view model instance or to a nested view model instance
     * @param path - path to the boolean property
     */
    ViewModelInstance.prototype.boolean = function (path) {
        var viewmodelInstanceValue = this.propertyFromPath(path, PropertyType.Boolean);
        return viewmodelInstanceValue;
    };
    /**
     * method to access a property instance of type color belonging
     * to the view model instance or to a nested view model instance
     * @param path - path to the ttrigger property
     */
    ViewModelInstance.prototype.color = function (path) {
        var viewmodelInstanceValue = this.propertyFromPath(path, PropertyType.Color);
        return viewmodelInstanceValue;
    };
    /**
     * method to access a property instance of type trigger belonging
     * to the view model instance or to a nested view model instance
     * @param path - path to the trigger property
     */
    ViewModelInstance.prototype.trigger = function (path) {
        var viewmodelInstanceValue = this.propertyFromPath(path, PropertyType.Trigger);
        return viewmodelInstanceValue;
    };
    /**
     * method to access a property instance of type enum belonging
     * to the view model instance or to a nested view model instance
     * @param path - path to the enum property
     */
    ViewModelInstance.prototype.enum = function (path) {
        var viewmodelInstanceValue = this.propertyFromPath(path, PropertyType.Enum);
        return viewmodelInstanceValue;
    };
    /**
     * method to access a property instance of type list belonging
     * to the view model instance or to a nested view model instance
     * @param path - path to the list property
     */
    ViewModelInstance.prototype.list = function (path) {
        var viewmodelInstanceValue = this.propertyFromPath(path, PropertyType.List);
        return viewmodelInstanceValue;
    };
    /**
     * method to access a view model property instance belonging
     * to the view model instance or to a nested view model instance
     * @param path - path to the image property
     */
    ViewModelInstance.prototype.image = function (path) {
        var viewmodelInstanceValue = this.propertyFromPath(path, PropertyType.Image);
        return viewmodelInstanceValue;
    };
    /**
     * method to access a view model property instance belonging
     * to the view model instance or to a nested view model instance
     * @param path - path to the font property
     */
    ViewModelInstance.prototype.font = function (path) {
        var viewmodelInstanceValue = this.propertyFromPath(path, PropertyType.Font);
        return viewmodelInstanceValue;
    };
    /**
     * method to access an artboard property instance belonging
     * to the view model instance or to a nested view model instance
     * @param path - path to the image property
     */
    ViewModelInstance.prototype.artboard = function (path) {
        var viewmodelInstanceValue = this.propertyFromPath(path, PropertyType.Artboard);
        return viewmodelInstanceValue;
    };
    /**
     * method to access a view model property instance belonging
     * to the view model instance or to a nested view model instance
     * @param path - path to the view model property
     */
    ViewModelInstance.prototype.viewModel = function (path) {
        var pathSegments = path.split("/");
        var parentViewModelInstance = pathSegments.length > 1
            ? this.viewModelFromPathSegments(pathSegments.slice(0, pathSegments.length - 1), 0)
            : this;
        if (parentViewModelInstance != null) {
            return parentViewModelInstance.internalViewModelInstance(pathSegments[pathSegments.length - 1]);
        }
        return null;
    };
    ViewModelInstance.prototype.internalReplaceViewModel = function (name, value) {
        var _a;
        if (value.runtimeInstance !== null) {
            var result = ((_a = this._runtimeInstance) === null || _a === void 0 ? void 0 : _a.replaceViewModel(name, value.runtimeInstance)) ||
                false;
            if (result) {
                value.internalIncrementReferenceCount();
                var oldInstance_1 = this.internalViewModelInstance(name);
                if (oldInstance_1 !== null) {
                    oldInstance_1.removeParent(this);
                    if (this._children.includes(oldInstance_1)) {
                        this._children = this._children.filter(function (child) { return child !== oldInstance_1; });
                    }
                    oldInstance_1.cleanup();
                }
                this._viewModelInstances.set(name, value);
                value.addParent(this);
            }
            return result;
        }
        return false;
    };
    /**
     * method to replace a view model property with another view model value
     * @param path - path to the view model property
     * @param value - view model that will replace the original
     */
    ViewModelInstance.prototype.replaceViewModel = function (path, value) {
        var _a;
        this.internalWake();
        var pathSegments = path.split("/");
        var viewModelInstance = pathSegments.length > 1
            ? this.viewModelFromPathSegments(pathSegments.slice(0, pathSegments.length - 1), 0)
            : this;
        return ((_a = viewModelInstance === null || viewModelInstance === void 0 ? void 0 : viewModelInstance.internalReplaceViewModel(pathSegments[pathSegments.length - 1], value)) !== null && _a !== void 0 ? _a : false);
    };
    /*
     * method to add one to the reference counter of the instance.
     * Use if the file owning the reference is destroyed but the instance needs to stay around
     */
    ViewModelInstance.prototype.incrementReferenceCount = function () {
        var _a;
        this._referenceCount++;
        (_a = this._runtimeInstance) === null || _a === void 0 ? void 0 : _a.incrementReferenceCount();
    };
    /*
     * method to subtract one to the reference counter of the instance.
     * Use if incrementReferenceCount has been called
     */
    ViewModelInstance.prototype.decrementReferenceCount = function () {
        var _a;
        this._referenceCount--;
        (_a = this._runtimeInstance) === null || _a === void 0 ? void 0 : _a.decrementReferenceCount();
    };
    Object.defineProperty(ViewModelInstance.prototype, "properties", {
        get: function () {
            var _a;
            return (((_a = this._runtimeInstance) === null || _a === void 0 ? void 0 : _a.getProperties().map(function (prop) { return (__assign({}, prop)); })) || []);
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(ViewModelInstance.prototype, "viewModelName", {
        /**
         * Get the name of the ViewModel definition this instance was created from.
         */
        get: function () {
            var _a, _b;
            return (_b = (_a = this._runtimeInstance) === null || _a === void 0 ? void 0 : _a.getViewModelName()) !== null && _b !== void 0 ? _b : "";
        },
        enumerable: false,
        configurable: true
    });
    ViewModelInstance.prototype.internalIncrementReferenceCount = function () {
        this._referenceCount++;
    };
    ViewModelInstance.prototype.cleanup = function () {
        var _this = this;
        var _a;
        this._referenceCount--;
        if (this._referenceCount <= 0) {
            if (this.selfUnref) {
                (_a = this._runtimeInstance) === null || _a === void 0 ? void 0 : _a.unref();
            }
            this._runtimeInstance = null;
            this.clearCallbacks();
            this._propertiesWithCallbacks = [];
            this._viewModelInstances.forEach(function (value) {
                value.cleanup();
            });
            this._viewModelInstances.clear();
            var children = __spreadArray([], this._children, true);
            this._children.length = 0;
            var parents = __spreadArray([], this._parents, true);
            this._parents.length = 0;
            children.forEach(function (child) {
                child.removeParent(_this);
            });
            parents.forEach(function (parent) {
                parent.removeFromViewModelCallbacks(_this);
            });
        }
    };
    return ViewModelInstance;
}());

var ViewModelInstanceValue = /** @class */ (function () {
    function ViewModelInstanceValue(instance, parent) {
        this.callbacks = [];
        this._viewModelInstanceValue = instance;
        this._parentViewModel = parent;
    }
    ViewModelInstanceValue.prototype.on = function (callback) {
        // Since we don't clean the changed flag for properties that don't have listeners,
        // we clean it the first time we add a listener to it
        if (this.callbacks.length === 0) {
            this._viewModelInstanceValue.clearChanges();
        }
        if (!this.callbacks.includes(callback)) {
            this.callbacks.push(callback);
            this._parentViewModel.addToPropertyCallbacks(this);
        }
    };
    ViewModelInstanceValue.prototype.off = function (callback) {
        if (!callback) {
            this.callbacks.length = 0;
        }
        else {
            this.callbacks = this.callbacks.filter(function (cb) { return cb !== callback; });
        }
        if (this.callbacks.length === 0) {
            this._parentViewModel.removeFromPropertyCallbacks(this);
        }
    };
    ViewModelInstanceValue.prototype.internalHandleCallback = function (callback) { };
    /** Wakes every Rive instance the owning view model instance is bound to. */
    ViewModelInstanceValue.prototype.wakeOwners = function () {
        this._parentViewModel.internalWake();
    };
    ViewModelInstanceValue.prototype.handleCallbacks = function () {
        var _this = this;
        if (this._viewModelInstanceValue.hasChanged) {
            this.callbacks.forEach(function (callback) {
                _this.internalHandleCallback(callback);
            });
        }
    };
    ViewModelInstanceValue.prototype.clearChanges = function () {
        this._viewModelInstanceValue.clearChanges();
    };
    ViewModelInstanceValue.prototype.clearCallbacks = function () {
        this.callbacks.length = 0;
    };
    Object.defineProperty(ViewModelInstanceValue.prototype, "name", {
        get: function () {
            return this._viewModelInstanceValue.name;
        },
        enumerable: false,
        configurable: true
    });
    return ViewModelInstanceValue;
}());

var ViewModelInstanceString = /** @class */ (function (_super) {
    __extends(ViewModelInstanceString, _super);
    function ViewModelInstanceString(instance, parent) {
        return _super.call(this, instance, parent) || this;
    }
    Object.defineProperty(ViewModelInstanceString.prototype, "value", {
        get: function () {
            return this._viewModelInstanceValue.value;
        },
        set: function (val) {
            this.wakeOwners();
            this._viewModelInstanceValue.value = val;
        },
        enumerable: false,
        configurable: true
    });
    ViewModelInstanceString.prototype.internalHandleCallback = function (callback) {
        callback(this.value);
    };
    return ViewModelInstanceString;
}(ViewModelInstanceValue));

var ViewModelInstanceNumber = /** @class */ (function (_super) {
    __extends(ViewModelInstanceNumber, _super);
    function ViewModelInstanceNumber(instance, parent) {
        return _super.call(this, instance, parent) || this;
    }
    Object.defineProperty(ViewModelInstanceNumber.prototype, "value", {
        get: function () {
            return this._viewModelInstanceValue.value;
        },
        set: function (val) {
            this.wakeOwners();
            this._viewModelInstanceValue.value = val;
        },
        enumerable: false,
        configurable: true
    });
    ViewModelInstanceNumber.prototype.internalHandleCallback = function (callback) {
        callback(this.value);
    };
    return ViewModelInstanceNumber;
}(ViewModelInstanceValue));

var ViewModelInstanceBoolean = /** @class */ (function (_super) {
    __extends(ViewModelInstanceBoolean, _super);
    function ViewModelInstanceBoolean(instance, parent) {
        return _super.call(this, instance, parent) || this;
    }
    Object.defineProperty(ViewModelInstanceBoolean.prototype, "value", {
        get: function () {
            return this._viewModelInstanceValue.value;
        },
        set: function (val) {
            this.wakeOwners();
            this._viewModelInstanceValue.value = val;
        },
        enumerable: false,
        configurable: true
    });
    ViewModelInstanceBoolean.prototype.internalHandleCallback = function (callback) {
        callback(this.value);
    };
    return ViewModelInstanceBoolean;
}(ViewModelInstanceValue));

var ViewModelInstanceTrigger = /** @class */ (function (_super) {
    __extends(ViewModelInstanceTrigger, _super);
    function ViewModelInstanceTrigger(instance, parent) {
        return _super.call(this, instance, parent) || this;
    }
    ViewModelInstanceTrigger.prototype.trigger = function () {
        this.wakeOwners();
        return this._viewModelInstanceValue.trigger();
    };
    ViewModelInstanceTrigger.prototype.internalHandleCallback = function (callback) {
        callback();
    };
    return ViewModelInstanceTrigger;
}(ViewModelInstanceValue));

var ViewModelInstanceEnum = /** @class */ (function (_super) {
    __extends(ViewModelInstanceEnum, _super);
    function ViewModelInstanceEnum(instance, parent) {
        return _super.call(this, instance, parent) || this;
    }
    Object.defineProperty(ViewModelInstanceEnum.prototype, "value", {
        get: function () {
            return this._viewModelInstanceValue.value;
        },
        set: function (val) {
            this.wakeOwners();
            this._viewModelInstanceValue.value = val;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(ViewModelInstanceEnum.prototype, "valueIndex", {
        get: function () {
            return this._viewModelInstanceValue
                .valueIndex;
        },
        set: function (val) {
            this.wakeOwners();
            this._viewModelInstanceValue.valueIndex = val;
        },
        enumerable: false,
        configurable: true
    });
    Object.defineProperty(ViewModelInstanceEnum.prototype, "values", {
        get: function () {
            return this._viewModelInstanceValue.values;
        },
        enumerable: false,
        configurable: true
    });
    ViewModelInstanceEnum.prototype.internalHandleCallback = function (callback) {
        callback(this.value);
    };
    return ViewModelInstanceEnum;
}(ViewModelInstanceValue));

var ViewModelInstanceList = /** @class */ (function (_super) {
    __extends(ViewModelInstanceList, _super);
    function ViewModelInstanceList(instance, parent) {
        return _super.call(this, instance, parent) || this;
    }
    Object.defineProperty(ViewModelInstanceList.prototype, "length", {
        get: function () {
            return this._viewModelInstanceValue.size;
        },
        enumerable: false,
        configurable: true
    });
    ViewModelInstanceList.prototype.addInstance = function (instance) {
        this.wakeOwners();
        if (instance.runtimeInstance != null) {
            this._viewModelInstanceValue.addInstance(instance.runtimeInstance);
            instance.addParent(this._parentViewModel);
        }
    };
    ViewModelInstanceList.prototype.addInstanceAt = function (instance, index) {
        this.wakeOwners();
        if (instance.runtimeInstance != null) {
            if (this._viewModelInstanceValue.addInstanceAt(instance.runtimeInstance, index)) {
                instance.addParent(this._parentViewModel);
                return true;
            }
        }
        return false;
    };
    ViewModelInstanceList.prototype.removeInstance = function (instance) {
        this.wakeOwners();
        if (instance.runtimeInstance != null) {
            this._viewModelInstanceValue.removeInstance(instance.runtimeInstance);
            instance.removeParent(this._parentViewModel);
        }
    };
    ViewModelInstanceList.prototype.removeInstanceAt = function (index) {
        this.wakeOwners();
        this._viewModelInstanceValue.removeInstanceAt(index);
    };
    ViewModelInstanceList.prototype.instanceAt = function (index) {
        var runtimeInstance = this._viewModelInstanceValue.instanceAt(index);
        if (runtimeInstance != null) {
            var viewModelInstance = new ViewModelInstance(runtimeInstance, this._parentViewModel);
            (0,_utils__WEBPACK_IMPORTED_MODULE_3__.createFinalization)(viewModelInstance, runtimeInstance);
            return viewModelInstance;
        }
        return null;
    };
    ViewModelInstanceList.prototype.swap = function (a, b) {
        this.wakeOwners();
        this._viewModelInstanceValue.swap(a, b);
    };
    ViewModelInstanceList.prototype.internalHandleCallback = function (callback) {
        callback();
    };
    return ViewModelInstanceList;
}(ViewModelInstanceValue));

var ViewModelInstanceColor = /** @class */ (function (_super) {
    __extends(ViewModelInstanceColor, _super);
    function ViewModelInstanceColor(instance, parent) {
        return _super.call(this, instance, parent) || this;
    }
    Object.defineProperty(ViewModelInstanceColor.prototype, "value", {
        get: function () {
            return this._viewModelInstanceValue.value;
        },
        set: function (val) {
            this.wakeOwners();
            this._viewModelInstanceValue.value = val;
        },
        enumerable: false,
        configurable: true
    });
    ViewModelInstanceColor.prototype.rgb = function (r, g, b) {
        this.wakeOwners();
        this._viewModelInstanceValue.rgb(r, g, b);
    };
    ViewModelInstanceColor.prototype.rgba = function (r, g, b, a) {
        this.wakeOwners();
        this._viewModelInstanceValue.argb(a, r, g, b);
    };
    ViewModelInstanceColor.prototype.argb = function (a, r, g, b) {
        this.wakeOwners();
        this._viewModelInstanceValue.argb(a, r, g, b);
    };
    // Value 0 to 255
    ViewModelInstanceColor.prototype.alpha = function (a) {
        this.wakeOwners();
        this._viewModelInstanceValue.alpha(a);
    };
    // Value 0 to 1
    ViewModelInstanceColor.prototype.opacity = function (o) {
        this.wakeOwners();
        this._viewModelInstanceValue.alpha(Math.round(Math.max(0, Math.min(1, o)) * 255));
    };
    ViewModelInstanceColor.prototype.internalHandleCallback = function (callback) {
        callback(this.value);
    };
    return ViewModelInstanceColor;
}(ViewModelInstanceValue));

var ViewModelInstanceAssetImage = /** @class */ (function (_super) {
    __extends(ViewModelInstanceAssetImage, _super);
    function ViewModelInstanceAssetImage(instance, root) {
        return _super.call(this, instance, root) || this;
    }
    Object.defineProperty(ViewModelInstanceAssetImage.prototype, "value", {
        set: function (image) {
            var _a;
            this.wakeOwners();
            this._viewModelInstanceValue.value((_a = image === null || image === void 0 ? void 0 : image.nativeImage) !== null && _a !== void 0 ? _a : null);
        },
        enumerable: false,
        configurable: true
    });
    ViewModelInstanceAssetImage.prototype.internalHandleCallback = function (callback) {
        callback();
    };
    return ViewModelInstanceAssetImage;
}(ViewModelInstanceValue));

var ViewModelInstanceAssetFont = /** @class */ (function (_super) {
    __extends(ViewModelInstanceAssetFont, _super);
    function ViewModelInstanceAssetFont(instance, root) {
        return _super.call(this, instance, root) || this;
    }
    Object.defineProperty(ViewModelInstanceAssetFont.prototype, "value", {
        set: function (font) {
            var _a;
            this.wakeOwners();
            this._viewModelInstanceValue.value((_a = font === null || font === void 0 ? void 0 : font.nativeFont) !== null && _a !== void 0 ? _a : null);
        },
        enumerable: false,
        configurable: true
    });
    ViewModelInstanceAssetFont.prototype.internalHandleCallback = function (callback) {
        callback();
    };
    return ViewModelInstanceAssetFont;
}(ViewModelInstanceValue));

var ViewModelInstanceArtboard = /** @class */ (function (_super) {
    __extends(ViewModelInstanceArtboard, _super);
    function ViewModelInstanceArtboard(instance, root) {
        return _super.call(this, instance, root) || this;
    }
    Object.defineProperty(ViewModelInstanceArtboard.prototype, "value", {
        set: function (artboard) {
            var _a, _b;
            this.wakeOwners();
            var bindableArtboard;
            if (artboard.isBindableArtboard) {
                bindableArtboard = artboard;
            }
            else {
                bindableArtboard = artboard.file.internalBindableArtboardFromArtboard(artboard.nativeArtboard);
            }
            this._viewModelInstanceValue.value((_a = bindableArtboard === null || bindableArtboard === void 0 ? void 0 : bindableArtboard.nativeArtboard) !== null && _a !== void 0 ? _a : null);
            if (bindableArtboard === null || bindableArtboard === void 0 ? void 0 : bindableArtboard.nativeViewModel) {
                this._viewModelInstanceValue.viewModelInstance((_b = bindableArtboard === null || bindableArtboard === void 0 ? void 0 : bindableArtboard.nativeViewModel) !== null && _b !== void 0 ? _b : null);
            }
        },
        enumerable: false,
        configurable: true
    });
    ViewModelInstanceArtboard.prototype.internalHandleCallback = function (callback) {
        callback();
    };
    return ViewModelInstanceArtboard;
}(ViewModelInstanceValue));

// Loads Rive data from a URI via fetch.
var loadRiveFile = function (src) { return __awaiter(void 0, void 0, void 0, function () {
    var req, res, buffer;
    return __generator(this, function (_a) {
        switch (_a.label) {
            case 0:
                req = new Request(src);
                return [4 /*yield*/, fetch(req)];
            case 1:
                res = _a.sent();
                if (!res.ok) {
                    throw new Error("Failed to fetch the Rive file: HTTP ".concat(res.status));
                }
                return [4 /*yield*/, res.arrayBuffer()];
            case 2:
                buffer = _a.sent();
                return [2 /*return*/, buffer];
        }
    });
}); };
// #endregion
// #region utility functions
/*
 * Utility function to ensure an object is a string array
 */
var mapToStringArray = function (obj) {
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
var Testing = {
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
var decodeAudio = function (bytes) { return __awaiter(void 0, void 0, void 0, function () {
    var decodedPromise, audio, audioWrapper;
    return __generator(this, function (_a) {
        switch (_a.label) {
            case 0:
                decodedPromise = new Promise(function (resolve) {
                    return _runtimeLoader__WEBPACK_IMPORTED_MODULE_1__.RuntimeLoader.getInstance(function (rive) {
                        rive.decodeAudio(bytes, resolve, null);
                    });
                });
                return [4 /*yield*/, decodedPromise];
            case 1:
                audio = _a.sent();
                audioWrapper = new _utils__WEBPACK_IMPORTED_MODULE_3__.AudioWrapper(audio);
                _utils__WEBPACK_IMPORTED_MODULE_3__.finalizationRegistry.register(audioWrapper, audio);
                return [2 /*return*/, audioWrapper];
        }
    });
}); };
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
var decodeImage = function (bytes) { return __awaiter(void 0, void 0, void 0, function () {
    var byteLength, finish, decoded, image, imageWrapper;
    return __generator(this, function (_a) {
        switch (_a.label) {
            case 0:
                byteLength = bytes.length;
                finish = function () { };
                decoded = new Promise(function (resolve, reject) {
                    finish = function (ok) {
                        return ok
                            ? resolve()
                            : reject(new Error("[Rive] decodeImage could not decode the image (".concat(byteLength, " bytes)")));
                    };
                });
                // Awaiting `decoded` is optional, so a rejection nobody awaits stays quiet.
                decoded.catch(function () { });
                return [4 /*yield*/, new Promise(function (resolve) {
                        return _runtimeLoader__WEBPACK_IMPORTED_MODULE_1__.RuntimeLoader.getInstance(function (rive) {
                            rive.decodeImage(bytes, resolve, null, finish);
                        });
                    })];
            case 1:
                image = _a.sent();
                imageWrapper = new _utils__WEBPACK_IMPORTED_MODULE_3__.ImageWrapper(image, decoded);
                _utils__WEBPACK_IMPORTED_MODULE_3__.finalizationRegistry.register(imageWrapper, image);
                return [2 /*return*/, imageWrapper];
        }
    });
}); };
/**
 * Decodes bytes into a font.
 *
 * Be sure to call `.unref()` on the font once it is no longer needed. This
 * allows the engine to clean it up when it is not used by any more animations.
 */
var decodeFont = function (bytes) { return __awaiter(void 0, void 0, void 0, function () {
    var decodedPromise, font, fontWrapper;
    return __generator(this, function (_a) {
        switch (_a.label) {
            case 0:
                decodedPromise = new Promise(function (resolve) {
                    return _runtimeLoader__WEBPACK_IMPORTED_MODULE_1__.RuntimeLoader.getInstance(function (rive) {
                        rive.decodeFont(bytes, resolve, null);
                    });
                });
                return [4 /*yield*/, decodedPromise];
            case 1:
                font = _a.sent();
                fontWrapper = new _utils__WEBPACK_IMPORTED_MODULE_3__.FontWrapper(font);
                _utils__WEBPACK_IMPORTED_MODULE_3__.finalizationRegistry.register(fontWrapper, font);
                return [2 /*return*/, fontWrapper];
        }
    });
}); };
// #endregion

})();

/******/ 	return __webpack_exports__;
/******/ })()
;
});
//# sourceMappingURL=rive.js.map