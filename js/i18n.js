(function (window, document) {
    "use strict";
    var FastTools = window.FastTools = window.FastTools || {};
    var STORAGE_KEY = "FastTools.language";

    function readBundled(relativePath) {
        try {
            var nodeRequire = typeof window.require === "function" ? window.require : null;
            if (nodeRequire && window.__adobe_cep__ && typeof SystemPath !== "undefined") {
                var root = new CSInterface().getSystemPath(SystemPath.EXTENSION);
                return nodeRequire("fs").readFileSync(nodeRequire("path").join(root, relativePath), "utf8");
            }
        } catch (nodeError) {}
        try {
            var request = new XMLHttpRequest();
            request.open("GET", relativePath, false);
            request.send(null);
            return request.responseText || "";
        } catch (requestError) {}
        return "";
    }

    function loadDictionary(language) {
        try {
            var data = JSON.parse(readBundled("i18n/" + language + ".json"));
            return { exact: data.exact || {}, patterns: data.patterns || [] };
        } catch (error) {
            if (window.console) window.console.warn("Fast Tools: unable to load i18n/" + language + ".json", error);
            return { exact: {}, patterns: [] };
        }
    }

    var dictionary = loadDictionary("ru");
    var RU = dictionary.exact;
    var RU_PATTERNS = dictionary.patterns;

    var compiled = [];
    for (var p = 0; p < RU_PATTERNS.length; p++) {
        try { compiled.push([new RegExp(RU_PATTERNS[p][0]), RU_PATTERNS[p][1]]); } catch (patternError) {}
    }

    var language = "en";

    function translateLine(line, depth) {
        if (language !== "ru" || !line) return line;
        var match = /^(\s*)([\s\S]*?)(\s*)$/.exec(line);
        var lead = match[1], body = match[2], tail = match[3];
        if (!body) return line;
        if (Object.prototype.hasOwnProperty.call(RU, body)) return lead + RU[body] + tail;
        if (depth > 2) return line;
        for (var i = 0; i < compiled.length; i++) {
            var found = compiled[i][0].exec(body);
            if (!found) continue;
            var result = compiled[i][1].replace(/([$%])(\d)/g, function (all, kind, index) {
                var group = found[Number(index)] || "";
                if (kind === "%") return group;
                var parts = group.split(", ");
                for (var k = 0; k < parts.length; k++) parts[k] = translateLine(parts[k], depth + 1);
                return parts.join(", ");
            });
            if (result === body) continue;
            return lead + result + tail;
        }
        return line;
    }

    function translate(text) {
        if (language !== "ru" || typeof text !== "string" || !/[A-Za-z]/.test(text)) return text;
        var lines = text.split("\n");
        for (var i = 0; i < lines.length; i++) lines[i] = translateLine(lines[i], 0);
        return lines.join("\n");
    }

    var ATTRIBUTES = ["title", "aria-label", "placeholder"];
    var observer = null;
    var applying = false;

    function excluded(node) {
        var element = node.nodeType === 1 ? node : node.parentNode;
        while (element && element !== document) {
            if (element.nodeType === 1) {
                if (element.hasAttribute("data-no-i18n")) return true;
                var tag = element.tagName;
                if (tag === "SCRIPT" || tag === "STYLE" || tag === "TEXTAREA") return true;
            }
            element = element.parentNode;
        }
        return false;
    }

    function translateTextNode(node) {
        if (node.__ftShown === node.nodeValue) return;
        node.__ftOriginal = node.nodeValue;
        var shown = translate(node.__ftOriginal);
        node.__ftShown = shown;
        if (shown !== node.nodeValue) node.nodeValue = shown;
    }

    function translateAttributes(element) {
        for (var i = 0; i < ATTRIBUTES.length; i++) {
            var name = ATTRIBUTES[i];
            if (!element.hasAttribute(name)) continue;
            var value = element.getAttribute(name);
            var store = element.__ftAttributes || (element.__ftAttributes = {});
            if (store[name] && store[name].shown === value) continue;
            var shown = translate(value);
            store[name] = { original: value, shown: shown };
            if (shown !== value) element.setAttribute(name, shown);
        }
    }

    function walk(root) {
        if (!root || excluded(root)) return;
        if (root.nodeType === 3) { translateTextNode(root); return; }
        if (root.nodeType !== 1) return;
        translateAttributes(root);
        var tag = root.tagName;
        if (tag === "SCRIPT" || tag === "STYLE" || tag === "TEXTAREA" || root.hasAttribute("data-no-i18n")) return;
        for (var child = root.firstChild; child; child = child.nextSibling) walk(child);
    }

    function restore(root) {
        if (root.nodeType === 3) {
            if (root.__ftOriginal !== undefined) {
                root.nodeValue = root.__ftOriginal;
                root.__ftShown = undefined;
            }
            return;
        }
        if (root.nodeType !== 1) return;
        var store = root.__ftAttributes;
        if (store) {
            for (var name in store) {
                if (Object.prototype.hasOwnProperty.call(store, name) && root.getAttribute(name) === store[name].shown) {
                    root.setAttribute(name, store[name].original);
                }
            }
            root.__ftAttributes = null;
        }
        for (var child = root.firstChild; child; child = child.nextSibling) restore(child);
    }

    function onMutations(records) {
        if (applying) return;
        applying = true;
        try {
            for (var i = 0; i < records.length; i++) {
                var record = records[i];
                if (record.type === "childList") {
                    for (var j = 0; j < record.addedNodes.length; j++) walk(record.addedNodes[j]);
                } else if (record.type === "characterData") {
                    if (!excluded(record.target)) translateTextNode(record.target);
                } else if (record.type === "attributes") {
                    if (!excluded(record.target)) translateAttributes(record.target);
                }
            }
        } finally {
            applying = false;
        }
    }

    function hostPayload() {
        return JSON.stringify({ exact: RU, patterns: RU_PATTERNS });
    }

    function sendToHost() {
        if (!FastTools.Host) return;
        FastTools.Host.call("ftSetLanguage", [language, language === "ru" ? hostPayload() : ""], null, { silent: true });
    }

    function detectLanguage() {
        var locale = "";
        try {
            var host = JSON.parse(window.__adobe_cep__.getHostEnvironment());
            locale = host.appUILocale || host.appLocale || "";
        } catch (error) {}
        if (!locale) locale = navigator.language || "";
        return /^(ru|kk|uk|be)/i.test(locale) ? "ru" : "en";
    }

    function savedChoice() {
        try { return window.localStorage.getItem(STORAGE_KEY) || "auto"; } catch (error) { return "auto"; }
    }

    function apply(choice) {
        var next = choice === "ru" || choice === "en" ? choice : detectLanguage();
        applying = true;
        try {
            restore(document.body);
            language = next;
            document.documentElement.lang = next;
            walk(document.body);
        } finally {
            applying = false;
        }
        syncControls(choice);
        sendToHost();
    }

    function syncControls(choice) {
        var buttons = document.querySelectorAll("#languageSwitch [data-lang]");
        for (var i = 0; i < buttons.length; i++) {
            buttons[i].setAttribute("aria-pressed", String(buttons[i].getAttribute("data-lang") === language));
        }
        var select = document.getElementById("languageSelect");
        if (select) select.value = choice === "ru" || choice === "en" ? choice : "auto";
    }

    function setChoice(choice) {
        if (choice !== "ru" && choice !== "en") choice = "auto";
        try { window.localStorage.setItem(STORAGE_KEY, choice); } catch (error) {}
        apply(choice);
    }

    function init() {
        var select = document.getElementById("languageSelect");
        if (select) {
            select.value = savedChoice();
            select.addEventListener("change", function () { setChoice(select.value); }, false);
        }
        apply(savedChoice());
        if (!observer && window.MutationObserver) {
            observer = new window.MutationObserver(onMutations);
            observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });
        }
        var nativeAlert = window.alert, nativeConfirm = window.confirm;
        window.alert = function (message) { return nativeAlert.call(window, translate(String(message))); };
        window.confirm = function (message) { return nativeConfirm.call(window, translate(String(message))); };
    }

    FastTools.i18n = {
        init: init,
        t: translate,
        language: function () { return language; },
        setChoice: setChoice,
        sendToHost: sendToHost
    };
}(window, document));
