#!/usr/bin/env node
"use strict";
var fs = require("fs");
var path = require("path");

var root = path.join(__dirname, "..");
var dictionary = JSON.parse(fs.readFileSync(path.join(root, "i18n", "ru.json"), "utf8"));
var exact = dictionary.exact;
var patterns = dictionary.patterns.map(function (item) { return [new RegExp(item[0]), item[1]]; });

function translateLine(line, depth) {
    var match = /^(\s*)([\s\S]*?)(\s*)$/.exec(line);
    var body = match[2];
    if (!body) return line;
    if (Object.prototype.hasOwnProperty.call(exact, body)) return exact[body];
    if (depth > 2) return line;
    for (var i = 0; i < patterns.length; i++) {
        var found = patterns[i][0].exec(body);
        if (!found) continue;
        var result = patterns[i][1].replace(/([$%])(\d)/g, function (all, kind, index) {
            var group = found[Number(index)] || "";
            if (kind === "%") return group;
            return group.split(", ").map(function (part) { return translateLine(part, depth + 1); }).join(", ");
        });
        if (result !== body) return result;
    }
    return line;
}

function isTranslated(text) {
    return text.split("\n").every(function (line) {
        return !/[A-Za-z]/.test(line) || translateLine(line, 0) !== line;
    });
}

var patternTexts = dictionary.patterns.map(function (item) {
    return item[0].replace(/^\^/, "").replace(/\\(.)/g, "$1");
});

function fragmentCovered(fragment) {
    if (patternTexts.some(function (text) { return text.indexOf(fragment) === 0; })) return true;
    var endings = [": x", " x", "x", " 1", "1"];
    if (patterns.some(function (item) {
        return endings.some(function (ending) { return item[0].test(fragment + ending); }) && item[0].source !== "^(.+?): (.+)$";
    })) return true;
    return Object.keys(exact).some(function (key) { return key.indexOf(fragment) === 0; });
}

var KEEP = /^(Fast Tools|Null|Solid|Adjustment|Camera|Remap Keys|Marker Split|Precompose|Extract|Unique Dup|Twixtor FPS|Speech to Subtitles|Vocal Remover|SRT|WAV|AIFF|MT|P|S|R|XY|Auto|Auto \/ Авто|English|RU|EN|Deutsch|Français|Español|Italiano|Türkçe|base · fast|small · balanced|medium · accurate|turbo · best, slow on CPU|Fast Tools Report)$/;

var INTERNAL = ["Invalid host function name", "Update request failed", "timeout", "Report request failed", "JSON", "+ (type ?"];

var missing = [];

function check(text, where, fragment) {
    text = text.replace(/\\n/g, "\n").replace(/\\"/g, "\"").replace(/\\'/g, "'").trim();
    if (INTERNAL.indexOf(text) !== -1) return;
    if (!/[A-Za-z]{2}/.test(text) || KEEP.test(text) || isTranslated(text)) return;
    if (fragment && fragmentCovered(text)) return;
    missing.push(where + ": " + JSON.stringify(text));
}

function decodeEntities(text) {
    return text.replace(/&#(\d+);/g, function (all, code) { return String.fromCharCode(Number(code)); })
        .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"");
}

function lineOf(source, index) {
    return source.slice(0, index).split("\n").length;
}

function scanHtml(file) {
    var source = fs.readFileSync(file, "utf8");
    var relative = path.relative(root, file);
    var cleaned = source.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, function (block) {
        return block.replace(/[^\n]/g, " ");
    });
    var tagPattern = /<([a-z]+)\b([^>]*)>([^<]*)/gi, match;
    while ((match = tagPattern.exec(cleaned))) {
        var attributes = match[2];
        if (/data-no-i18n/.test(attributes)) continue;
        var at = relative + ":" + lineOf(source, match.index);
        var attributePattern = /\b(title|aria-label|placeholder)="([^"]*)"/g, attribute;
        while ((attribute = attributePattern.exec(attributes))) check(decodeEntities(attribute[2]), at);
        var text = decodeEntities(match[3]).trim();
        if (text && match[1].toLowerCase() !== "textarea") check(text, at);
    }
}

var CALLS = /(?:setStatus|setAssetStatus|status|finishError|alert|confirm|Error|textContent\s*=|error\s*:)\s*\(?\s*(["'])((?:\\.|(?!\1).)*)\1\s*(\+)?/g;

function scanScript(file) {
    var source = fs.readFileSync(file, "utf8");
    var relative = path.relative(root, file);
    var match;
    CALLS.lastIndex = 0;
    while ((match = CALLS.exec(source))) {
        var line = lineOf(source, match.index);
        var fragment = !!match[3];
        var text = fragment ? match[2].replace(/[\s:·•—-]+$/, "") : match[2];
        check(text, relative + ":" + line, fragment);
    }
}

function walk(directory, extensions, visit) {
    fs.readdirSync(directory).forEach(function (name) {
        var full = path.join(directory, name);
        if (fs.statSync(full).isDirectory()) walk(full, extensions, visit);
        else if (extensions.indexOf(path.extname(name)) !== -1) visit(full);
    });
}

scanHtml(path.join(root, "index.html"));
walk(path.join(root, "js"), [".js"], function (file) {
    if (!/[\\\/](i18n|spell-worker)\.js$/.test(file)) scanScript(file);
});
walk(path.join(root, "jsx"), [".jsx", ".jsxinc"], function (file) {
    if (!/i18n\.jsxinc$/.test(file)) scanScript(file);
});

if (missing.length) {
    console.log("Untranslated texts (" + missing.length + "):");
    missing.forEach(function (line) { console.log("  " + line); });
    process.exitCode = 1;
} else {
    console.log("All checked texts have a Russian translation.");
}

