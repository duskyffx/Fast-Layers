(function (window, document) {
    "use strict";
    var FastTools = window.FastTools = window.FastTools || {};
    var key = "FastTools.tool.options.v1", controls = {}, defaults = {}, timer, initialized = false;
    var schema = {
        keysPos: "boolean", keysPosSep: "boolean", keysScale: "boolean", keysRot: "boolean", nullMotionTile: "boolean",
        nullMotionTileSize: [1, 10000], solidColor: "color", solidW: [1, 30000], solidH: [1, 30000],
        remapStep: [1, 100000], pcAutoNumber: "boolean", pcUseLayerFps: "boolean", pcKeepSourceSize: "boolean",
        pcPrefixInput: "text", pcStartInput: [0, 9999], vrOutputMode: ["both", "vocals", "instrumental"], vrQuality: ["best", "fast"],
        s2sLanguage: ["auto", "ru", "en", "kk", "uk", "de", "fr", "es", "it", "tr", "zh", "ja", "ko"],
        s2sModel: ["base", "small", "medium", "turbo"], subtitleUseTemplate: "boolean"
    };
    function valid(id, value) {
        var rule = schema[id];
        if (rule === "boolean") return typeof value === "boolean";
        if (typeof value !== "string") return false;
        if (rule === "color") return /^#[0-9a-f]{6}$/i.test(value);
        if (rule === "text") return value.length <= 64;
        if (rule instanceof Array && typeof rule[0] === "string") return rule.indexOf(value) !== -1;
        if (value === "") return id === "solidW" || id === "solidH";
        return isFinite(Number(value)) && Number(value) >= rule[0] && Number(value) <= rule[1];
    }
    function read(id) { return schema[id] === "boolean" ? controls[id].checked : controls[id].value; }
    function write(id, value) { if (schema[id] === "boolean") controls[id].checked = value; else controls[id].value = value; }
    function save() {
        window.clearTimeout(timer);
        var saved = {};
        for (var id in controls) if (Object.prototype.hasOwnProperty.call(controls, id)) {
            var value = read(id);
            if (valid(id, value)) saved[id] = value;
        }
        try { window.localStorage.setItem(key, JSON.stringify(saved)); } catch (error) {}
    }
    function changed(target, immediate) {
        if (!target || !Object.prototype.hasOwnProperty.call(controls, target.id)) return;
        window.clearTimeout(timer);
        if (immediate) save(); else timer = window.setTimeout(save, 200);
    }
    function init() {
        if (initialized) return;
        initialized = true;
        var saved = {};
        try { saved = JSON.parse(window.localStorage.getItem(key) || "{}"); } catch (error) {}
        for (var id in schema) if (Object.prototype.hasOwnProperty.call(schema, id)) {
            var element = document.getElementById(id);
            if (!element) continue;
            controls[id] = element;
            defaults[id] = read(id);
            if (saved && Object.prototype.hasOwnProperty.call(saved, id) && valid(id, saved[id])) write(id, saved[id]);
        }
        if (!controls.keysPos.checked) controls.keysPosSep.checked = false;
        window.addEventListener("pagehide", save, false);
    }
    function reset() {
        for (var id in defaults) if (Object.prototype.hasOwnProperty.call(defaults, id)) write(id, defaults[id]);
        save();
        if (FastTools.syncOptions) FastTools.syncOptions();
    }
    FastTools.toolPreferences = {init: init, changed: changed, save: save, reset: reset};
}(window, document));
