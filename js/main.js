(function (window, document) {
    "use strict";

    var FastTools = window.FastTools = window.FastTools || {};
    var csInterface = new CSInterface();
    var CURRENT_VERSION = readManifestVersion();
    var REPORT_TIMEOUT_MS = 30000;
    var REPORT_MAX_IMAGE_BYTES = 5 * 1024 * 1024;
    var REPORT_SERVER = "https://server-for-script.onrender.com";
    var UPDATE_URL = "https://raw.githubusercontent.com/duskyffx/Fast-Layers/main/version.json";
    var dom = {};
    var updateDownloadUrl = "";
    var markerSourcesLoaded = false;
    var markerSourcesLoading = false;
    var tabs = [], panels = [], markerRefreshButton;
    var initialized = false;

    function readManifestVersion() {
        var xml = "";
        try {
            var nodeRequire = typeof window.require === "function" ? window.require : null;
            if (nodeRequire && typeof SystemPath !== "undefined") {
                var root = new CSInterface().getSystemPath(SystemPath.EXTENSION);
                xml = nodeRequire("fs").readFileSync(nodeRequire("path").join(root, "CSXS", "manifest.xml"), "utf8");
            }
        } catch (nodeError) {}
        if (!xml) {
            try {
                var request = new XMLHttpRequest();
                request.open("GET", "CSXS/manifest.xml", false);
                request.send(null);
                xml = request.responseText || "";
            } catch (requestError) {}
        }
        var match = /ExtensionBundleVersion\s*=\s*"([^"]+)"/.exec(xml);
        return match ? match[1] : "0.0.0";
    }

    function byId(id) {
        return dom[id] || (dom[id] = document.getElementById(id));
    }

    function cacheDom() {
        var ids = [
            "updateBox", "updateVersion", "updateMessage", "keysPos", "keysPosSep",
            "keysScale", "keysRot", "nullMotionTile", "nullMotionTileSize", "solidColor",
            "solidW", "solidH", "modalOverlay", "remapStep", "markerSource", "pcAutoNumber",
            "pcUseLayerFps", "pcKeepSourceSize", "pcFields", "pcPrefixInput", "pcStartInput", "pcPreview",
            "reportModal", "reportText", "reportImage", "reportSendBtn", "s2sMainBtn",
            "s2sImportBtn", "s2sStatus", "s2sProgress", "vrOutputMode", "vrMainBtn",
            "vrStatus", "vrProgress", "vrRenderPreset", "vrRefreshPresets"
        ];
        for (var i = 0; i < ids.length; i++) byId(ids[i]);
        tabs = document.querySelectorAll(".tab-btn");
        panels = document.querySelectorAll(".tab-panel");
        markerRefreshButton = document.querySelector('[data-action="refresh-markers"]');
    }

    function debounce(fn, wait) {
        var timer = null;
        return function () {
            var context = this;
            var args = arguments;
            window.clearTimeout(timer);
            timer = window.setTimeout(function () { fn.apply(context, args); }, wait);
        };
    }

    function closestWithAttribute(node, attribute) {
        while (node && node !== document) {
            if (node.nodeType === 1 && node.hasAttribute(attribute)) return node;
            node = node.parentNode;
        }
        return null;
    }

    function encodeHostArg(value) {
        if (value === undefined) return "undefined";
        if (value === null) return "null";
        if (typeof value === "number") return isFinite(value) ? String(value) : "0";
        if (typeof value === "boolean") return value ? "true" : "false";
        return JSON.stringify(String(value));
    }

    function buildHostCall(functionName, args) {
        if (!/^[A-Za-z_$][\w$]*$/.test(functionName)) throw new Error("Invalid host function name");
        var encoded = [];
        args = args || [];
        for (var i = 0; i < args.length; i++) encoded.push(encodeHostArg(args[i]));
        return functionName + "(" + encoded.join(",") + ")";
    }

    function setButtonBusy(button, busy) {
        if (!button) return;
        button.disabled = !!busy;
        button.setAttribute("aria-busy", busy ? "true" : "false");
        if (busy) button.setAttribute("data-host-busy", "1");
        else button.removeAttribute("data-host-busy");
    }

    function isEvalError(result) {
        return typeof result === "string" && /^EvalScript error/i.test(result);
    }

    var Host = {
        call: function (functionName, args, callback, options) {
            options = options || {};
            var button = options.button || null;
            if (button && button.getAttribute("data-host-busy") === "1") return;

            var script;
            try {
                script = buildHostCall(functionName, args);
            } catch (error) {
                if (typeof options.onError === "function") options.onError(error.message || String(error));
                if (!options.silent) window.alert(error.message || String(error));
                return;
            }

            setButtonBusy(button, true);
            var callbackStarted = false;
            function receive(result) {
                callbackStarted = true;
                setButtonBusy(button, false);
                if (isEvalError(result)) {
                    if (typeof options.onError === "function") options.onError(result);
                    if (!options.silent) window.alert("After Effects script error. See the JavaScript Console for details.");
                    return;
                }
                if (typeof callback === "function") callback(result);
            }
            try {
                csInterface.evalScript(script, receive);
            } catch (error) {
                if (callbackStarted) throw error;
                setButtonBusy(button, false);
                if (typeof options.onError === "function") options.onError(error.message || String(error));
                if (!options.silent) window.alert(error.message || String(error));
            }
        }
    };

    function parseJSON(value, fallback) {
        try { return JSON.parse(value); } catch (error) { return fallback; }
    }

    function parsePositiveNumber(value, fallback) {
        var number = parseFloat(value);
        return isFinite(number) && number > 0 ? number : fallback;
    }

    function activateTab(id) {
        if (FastTools.panelSettings) id = FastTools.panelSettings.resolveTab(id);
        var i;
        for (i = 0; i < tabs.length; i++) {
            var tabActive = tabs[i].getAttribute("data-tab") === id;
            if (tabs[i].classList.contains("active") !== tabActive) tabs[i].classList.toggle("active", tabActive);
            var selected = tabActive ? "true" : "false";
            if (tabs[i].getAttribute("aria-selected") !== selected) tabs[i].setAttribute("aria-selected", selected);
        }
        for (i = 0; i < panels.length; i++) {
            var panelActive = panels[i].id === "tab-" + id;
            if (panels[i].classList.contains("active") !== panelActive) panels[i].classList.toggle("active", panelActive);
            if (panels[i].hidden !== !panelActive) panels[i].hidden = !panelActive;
        }
        if (id === "keys" && !markerSourcesLoaded && (!FastTools.panelSettings || FastTools.panelSettings.isVisible("marker"))) refreshMarkerSources(null, true);
        if (id === "speech" && FastTools.vocal && (!FastTools.panelSettings || FastTools.panelSettings.isVisible("vocal"))) FastTools.vocal.onShow();
    }

    function updateCheckboxPill(input) {
        if (!input || input.type !== "checkbox") return;
        var label = input.parentNode;
        if (label && label.classList.contains("psr-check")) label.classList.toggle("is-checked", input.checked);
    }

    function syncPositionDimensionControl() {
        var position = byId("keysPos");
        var separate = byId("keysPosSep");
        if (!position || !separate) return;

        var enabled = position.checked;
        if (!enabled) separate.checked = false;
        separate.disabled = !enabled;
        separate.setAttribute("aria-disabled", enabled ? "false" : "true");

        var label = separate.parentNode;
        if (label && label.classList.contains("psr-check")) {
            label.classList.toggle("is-disabled", !enabled);
        }
        updateCheckboxPill(separate);
    }

    function runNull(button, withParent) {
        var mtSize = parsePositiveNumber(byId("nullMotionTileSize").value, 200);
        byId("nullMotionTileSize").value = String(mtSize);
        var options = {
            keysP: byId("keysPos").checked,
            keysPosSep: byId("keysPos").checked && byId("keysPosSep").checked,
            keysS: byId("keysScale").checked,
            keysR: byId("keysRot").checked,
            motionTile: byId("nullMotionTile").checked,
            mtSize: mtSize
        };
        Host.call("createNull", [withParent, JSON.stringify(options)], null, { button: button });
    }

    function runSolid(button) {
        var color = (byId("solidColor").value || "#ffffff").replace("#", "");
        var width = parsePositiveNumber(byId("solidW").value, 0);
        var height = parsePositiveNumber(byId("solidH").value, 0);
        Host.call("createSolid", [color, width, height], null, { button: button });
    }

    function toggleModal(element, forceOpen) {
        if (!element) return;
        var open = typeof forceOpen === "boolean" ? forceOpen : element.hidden;
        element.hidden = !open;
    }

    function runRemap(button) {
        var step = parsePositiveNumber(byId("remapStep").value, 1);
        byId("remapStep").value = String(step);
        Host.call("remapKeys", [step], null, { button: button });
    }

    function refreshMarkerSources(button, silent) {
        if (markerSourcesLoading) return;
        markerSourcesLoading = true;
        Host.call("getMarkerSources", [], function (result) {
            markerSourcesLoading = false;
            var select = byId("markerSource");
            var previous = select.value;
            var sources = parseJSON(result, null);
            if (!sources) {
                sources = [];
                if (result) {
                    var legacyNames = result.split("|||");
                    for (var i = 0; i < legacyNames.length; i++) {
                        if (legacyNames[i]) sources.push({ value: legacyNames[i], label: legacyNames[i] });
                    }
                }
            }

            var fragment = document.createDocumentFragment();
            var compOption = document.createElement("option");
            compOption.value = "comp";
            compOption.textContent = FastTools.i18n ? FastTools.i18n.t("Composition") : "Composition";
            fragment.appendChild(compOption);

            for (var j = 0; j < sources.length; j++) {
                var source = sources[j];
                var option = document.createElement("option");
                option.value = source.value || source.name || "";
                option.textContent = source.label || source.name || option.value;
                option.title = option.textContent;
                if (option.value) fragment.appendChild(option);
            }

            select.textContent = "";
            select.appendChild(fragment);
            select.value = previous;
            if (!select.value) select.value = "comp";
            markerSourcesLoaded = true;
        }, { button: button || markerRefreshButton, silent: !!silent, onError: function () {
            markerSourcesLoading = false;
        }});
    }

    var statusTimers = {};
    var TWIXTOR_RESULT_MS = 4000;
    var TWIXTOR_PROBLEM_MS = 8000;

    function setToolStatus(id, message, type, clearAfterMs) {
        var status = byId(id);
        if (!status) return;
        window.clearTimeout(statusTimers[id]);
        status.textContent = message || "";
        status.className = "tool-status" + (type ? " " + type : "");
        if (message && clearAfterMs > 0) {
            statusTimers[id] = window.setTimeout(function () { setToolStatus(id, "", ""); }, clearAfterMs);
        }
    }

    function runTwixtorFps(button) {
        setToolStatus("twixtorStatus", "", "");
        Host.call("setTwixtorFpsFromLayers", [], function (result) {
            var data = parseJSON(result, null) || { error: "Invalid response from After Effects" };
            if (data.error) { setToolStatus("twixtorStatus", data.error, "error", TWIXTOR_PROBLEM_MS); return; }
            var lines = [];
            var updated = data.updated || [];
            if (updated.length) lines.push("Twixtor FPS set: " + updated.length);
            for (var i = 0; i < updated.length && i < 12; i++) lines.push("\"" + updated[i].name + "\" — " + updated[i].fps + " fps");
            if (updated.length > 12) lines.push("… +" + (updated.length - 12));
            var problems = data.problems || [];
            for (var j = 0; j < problems.length && j < 6; j++) lines.push(problems[j]);
            setToolStatus("twixtorStatus", lines.join("\n"), problems.length ? (updated.length ? "working" : "error") : "success",
                problems.length ? TWIXTOR_PROBLEM_MS : TWIXTOR_RESULT_MS);
        }, { button: button });
    }

    function trimByMarkers(button) {
        var source = byId("markerSource").value || "comp";
        Host.call("trimByMarkerSource", [source], null, { button: button });
    }

    function updatePrecompPreview() {
        var enabled = byId("pcAutoNumber").checked;
        byId("pcFields").classList.toggle("on", enabled);
        if (!enabled) {
            byId("pcPreview").textContent = "";
            return;
        }
        var prefix = byId("pcPrefixInput").value.trim() || "Precomp";
        var start = parseInt(byId("pcStartInput").value, 10);
        if (isNaN(start)) start = 1;
        start = Math.max(0, Math.min(9999, start));
        byId("pcPreview").textContent = prefix + " " + start + ",  " + prefix + " " + (start + 1) + ",  ...";
    }

    var updatePrecompPreviewDebounced = debounce(updatePrecompPreview, 80);

    function runBatchPrecompose(button) {
        var start = parseInt(byId("pcStartInput").value, 10);
        if (isNaN(start)) start = 1;
        start = Math.max(0, Math.min(9999, start));
        var options = {
            autoNumber: byId("pcAutoNumber").checked,
            prefix: byId("pcPrefixInput").value.trim() || "Precomp",
            startIndex: start,
            useLayerFps: byId("pcUseLayerFps").checked,
            keepSourceSize: byId("pcKeepSourceSize").checked
        };
        Host.call("batchPrecompose", [JSON.stringify(options)], null, { button: button });
    }

    function compareVersions(left, right) {
        var a = String(left || "").split(".");
        var b = String(right || "").split(".");
        var length = Math.max(a.length, b.length);
        for (var i = 0; i < length; i++) {
            var av = parseInt(a[i], 10) || 0;
            var bv = parseInt(b[i], 10) || 0;
            if (av > bv) return 1;
            if (av < bv) return -1;
        }
        return 0;
    }

    var UPDATE_HOSTS = /^(?:github\.com|(?:[\w-]+\.)*githubusercontent\.com)$/i;
    var UPDATE_FALLBACK_URL = "https://github.com/duskyffx/Fast-Layers";

    function safeUpdateUrl(value) {
        var match = /^https:\/\/([^\/?#:@]+)(?:[\/?#]|$)/i.exec(String(value || ""));
        return match && UPDATE_HOSTS.test(match[1]) ? String(value) : "";
    }

    function checkForUpdate() {
        if (typeof window.fetch !== "function") return;
        window.fetch(UPDATE_URL + "?v=" + Date.now(), { cache: "no-store" })
            .then(function (response) {
                if (!response.ok) throw new Error("Update request failed: " + response.status);
                return response.json();
            })
            .then(function (data) {
                if (!data || !/^\d+(\.\d+){0,3}$/.test(String(data.version))) return;
                if (compareVersions(data.version, CURRENT_VERSION) <= 0) return;
                byId("updateVersion").textContent = "New version: " + data.version;
                byId("updateMessage").textContent = String(data.message || "A newer version is available.").substring(0, 400);
                updateDownloadUrl = safeUpdateUrl(data.url) || UPDATE_FALLBACK_URL;
                byId("updateBox").hidden = false;
            })
            .catch(function () {
            });
    }

    function openExternal(url) {
        if (!url) return;
        if (typeof window.cep !== "undefined" && window.cep.util) window.cep.util.openURLInDefaultBrowser(url);
        else window.open(url, "_blank");
    }

    function environmentSummary() {
        var parts = ["Fast Tools " + CURRENT_VERSION];
        try {
            var host = csInterface.getHostEnvironment();
            if (host) parts.push((host.appName || "AE") + " " + (host.appVersion || "?") + " (" + (host.appLocale || "?") + ")");
        } catch (hostError) {}
        try { parts.push(csInterface.getOSInformation()); } catch (osError) {}
        try {
            var api = JSON.parse(window.__adobe_cep__.getCurrentApiVersion());
            parts.push("CEP " + api.major + "." + api.minor);
        } catch (cepError) {}
        return parts.join(" · ");
    }

    function withTimeout(promise, milliseconds, controller) {
        return new Promise(function (resolve, reject) {
            var timer = window.setTimeout(function () {
                if (controller) { try { controller.abort(); } catch (abortError) {} }
                reject(new Error("timeout"));
            }, milliseconds);
            promise.then(function (value) { window.clearTimeout(timer); resolve(value); },
                function (error) { window.clearTimeout(timer); reject(error); });
        });
    }

    function sendReport(button) {
        var text = byId("reportText").value.trim();
        var file = byId("reportImage").files[0];
        if (!text && !file) {
            window.alert("Write something or attach a photo");
            return;
        }
        if (file && file.size > REPORT_MAX_IMAGE_BYTES) {
            window.alert("The image is larger than 5 MB. Attach a smaller screenshot.");
            return;
        }
        if (typeof window.fetch !== "function") {
            window.alert("This CEP runtime does not support report uploads.");
            return;
        }

        var caption = "Fast Tools Report\n\nProblem:\n" + (text || "No text") + "\n\n" + environmentSummary();
        var controller = typeof window.AbortController === "function" ? new window.AbortController() : null;
        var options;
        var endpoint;
        if (file) {
            var form = new FormData();
            form.append("caption", caption);
            form.append("photo", file);
            endpoint = "/report-photo";
            options = { method: "POST", body: form };
        } else {
            endpoint = "/report";
            options = {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ text: caption })
            };
        }
        if (controller) options.signal = controller.signal;

        setButtonBusy(button, true);
        button.textContent = "Sending…";
        withTimeout(window.fetch(REPORT_SERVER + endpoint, options), REPORT_TIMEOUT_MS, controller).then(function (response) {
            if (!response.ok) throw new Error("Report request failed: " + response.status);
            byId("reportText").value = "";
            byId("reportImage").value = "";
            toggleModal(byId("reportModal"), false);
            window.alert("Sent!");
        }).catch(function (error) {
            window.alert(error && error.message === "timeout" ?
                "The report server did not answer in 30 seconds. It may be waking up — try again in a minute." :
                "Error sending report. Check the Internet connection and try again.");
        }).then(function () {
            button.textContent = "Send";
            setButtonBusy(button, false);
        });
    }

    function handleAction(action, button) {
        if (FastTools.subtitleEditor && FastTools.subtitleEditor.handleAction(action, button)) return;
        if (FastTools.panelSettings && FastTools.panelSettings.handleAction(action, button)) return;
        switch (action) {
        case "create-null":
            runNull(button, button.getAttribute("data-parent") === "true");
            break;
        case "twixtor-fps":
            runTwixtorFps(button);
            break;
        case "set-language":
            if (FastTools.i18n) FastTools.i18n.setChoice(button.getAttribute("data-lang"));
            break;
        case "toggle-solid-settings":
            toggleModal(byId("modalOverlay"));
            break;
        case "create-solid":
            runSolid(button);
            break;
        case "create-adjustment":
            Host.call("createAdjustment", [], null, { button: button });
            break;
        case "create-camera":
            Host.call("createCamera", [], null, { button: button });
            break;
        case "remap-keys":
            runRemap(button);
            break;
        case "refresh-markers":
            refreshMarkerSources(button, false);
            break;
        case "trim-markers":
            trimByMarkers(button);
            break;
        case "batch-precompose":
            runBatchPrecompose(button);
            break;
        case "unprecompose":
            Host.call("unPrecompose", [], null, { button: button });
            break;
        case "duplicate-unique":
            Host.call("duplicateCompUnique", [], null, { button: button });
            break;
        case "download-update":
            openExternal(updateDownloadUrl);
            break;
        case "close-update":
            byId("updateBox").hidden = true;
            break;
        case "open-report":
            toggleModal(byId("reportModal"), true);
            break;
        case "close-report":
            toggleModal(byId("reportModal"), false);
            break;
        case "send-report":
            sendReport(button);
            break;
        case "speech-create":
        case "speech-import":
        case "speech-cancel":
            if (FastTools.speech) FastTools.speech.handleAction(action, button);
            break;
        case "vocal-separate":
        case "vocal-refresh-presets":
        case "vocal-cancel":
            if (FastTools.vocal) FastTools.vocal.handleAction(action, button);
            break;
        }
    }

    function onDocumentClick(event) {
        var tab = closestWithAttribute(event.target, "data-tab");
        if (tab) {
            activateTab(tab.getAttribute("data-tab"));
            return;
        }
        var button = closestWithAttribute(event.target, "data-action");
        if (button) {
            event.preventDefault();
            handleAction(button.getAttribute("data-action"), button);
            return;
        }
        if (event.target === byId("modalOverlay")) toggleModal(byId("modalOverlay"), false);
        if (event.target === byId("reportModal")) toggleModal(byId("reportModal"), false);
        if (event.target === byId("panelSettings")) FastTools.panelSettings.handleAction("close-panel-settings");
    }

    function onDocumentInput(event) {
        if (FastTools.subtitleEditor) FastTools.subtitleEditor.handleInput(event.target);
        if (FastTools.toolPreferences) FastTools.toolPreferences.changed(event.target, false);
        var id = event.target && event.target.id;
        if (id === "pcPrefixInput" || id === "pcStartInput") updatePrecompPreviewDebounced();
    }

    function onDocumentChange(event) {
        var target = event.target;
        if (!target) return;
        updateCheckboxPill(target);
        if (target.id === "keysPos") syncPositionDimensionControl();
        if (target.id === "pcAutoNumber") updatePrecompPreview();
        if (FastTools.vocal) FastTools.vocal.handleChange(target.id);
        if (FastTools.panelSettings) FastTools.panelSettings.handleChange(target);
        if (FastTools.toolPreferences) FastTools.toolPreferences.changed(target, true);
    }

    function onKeyDown(event) {
        if (FastTools.subtitleEditor && FastTools.subtitleEditor.handleKey(event)) return;
        if (FastTools.panelSettings && FastTools.panelSettings.handleKey(event)) return;
        if (event.key !== "Escape" && event.keyCode !== 27) return;
        toggleModal(byId("modalOverlay"), false);
        toggleModal(byId("reportModal"), false);
    }

    function syncOptions() {
        var pills = document.querySelectorAll(".psr-check input");
        for (var i = 0; i < pills.length; i++) updateCheckboxPill(pills[i]);
        syncPositionDimensionControl();
        updatePrecompPreview();
    }

    function init() {
        if (initialized) return;
        initialized = true;
        cacheDom();
        var versionLabel = document.getElementById("panelVersion");
        if (versionLabel) {
            versionLabel.textContent = "v" + CURRENT_VERSION;
            versionLabel.setAttribute("aria-label", "Version " + CURRENT_VERSION);
        }
        if (FastTools.toolPreferences) FastTools.toolPreferences.init();
        document.addEventListener("click", onDocumentClick, false);
        document.addEventListener("input", onDocumentInput, false);
        document.addEventListener("change", onDocumentChange, false);
        document.addEventListener("keydown", onKeyDown, false);
        syncOptions();
        if (FastTools.i18n) FastTools.i18n.init();
        if (FastTools.speech) FastTools.speech.init();
        if (FastTools.vocal) FastTools.vocal.init();
        if (FastTools.panelSettings) FastTools.panelSettings.init();
        else activateTab("create");
        window.setTimeout(checkForUpdate, 350);
    }

    FastTools.version = CURRENT_VERSION;
    FastTools.dom = byId;
    FastTools.Host = Host;
    FastTools.parseJSON = parseJSON;
    FastTools.activateTab = activateTab;
    FastTools.syncOptions = syncOptions;

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, false);
    else init();
}(window, document));
