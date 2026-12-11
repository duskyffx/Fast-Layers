(function (window, document) {
    "use strict";
    var FastTools = window.FastTools = window.FastTools || {};
    var words = [], entries = [], index = 0, callbacks, opened = false, busy = false, dirty = false, previousFocus;
    var MIN_PART_SECONDS = 0.04;
    var worker = null, requestId = 0, workerTimer, issues = [], selectedIssue = null;
    var personal = [], personalKey = "FastTools.spelling.personal.v1";
    function el(id) { return FastTools.dom(id); }
    function status(message) { el("subtitleEditorStatus").textContent = message || ""; }
    function spellStatus(message) { el("subtitleSpellStatus").textContent = message || ""; }
    function clearCheck() {
        requestId++;
        window.clearTimeout(workerTimer);
        issues = [];
        selectedIssue = null;
        el("subtitleIssues").textContent = "";
        el("subtitleSuggestions").textContent = "";
        el("subtitleSpell").disabled = busy;
        spellStatus("");
    }
    function stopWorker() {
        window.clearTimeout(workerTimer);
        if (worker) worker.terminate();
        worker = null;
        requestId++;
    }
    function timestamp(seconds) {
        var centiseconds = Math.round(Math.max(0, seconds) * 100);
        function pad(value) { return value < 10 ? "0" + value : String(value); }
        var hours = Math.floor(centiseconds / 360000), minutes = Math.floor(centiseconds / 6000) % 60;
        var secs = Math.floor(centiseconds / 100) % 60, hundredths = centiseconds % 100;
        return (hours ? hours + ":" + pad(minutes) : String(minutes)) + ":" + pad(secs) + "." + pad(hundredths);
    }
    function tokensOf(text) {
        var clean = String(text || "").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
        return clean ? clean.split(" ") : [];
    }
    function wordsWithin(entry) {
        var result = [];
        for (var i = 0; i < words.length; i++) {
            var word = words[i];
            if (word.start >= entry.start - 0.02 && word.start < entry.end - 0.0005) result.push(word);
        }
        result.sort(function (left, right) { return left.start - right.start; });
        return result;
    }
    function cutPosition(text, caret) {
        if (caret > 0 && caret < text.length) return caret;
        var middle = Math.floor(text.length / 2), best = -1;
        for (var i = 1; i < text.length; i++) {
            if (!/\s/.test(text.charAt(i))) continue;
            if (best === -1 || Math.abs(i - middle) < Math.abs(best - middle)) best = i;
        }
        return best;
    }
    function splitTime(entry, left, right) {
        var leftCount = tokensOf(left).length;
        var timed = wordsWithin(entry);
        var time;
        if (timed.length === tokensOf(entry.text).length && leftCount < timed.length) time = timed[leftCount].start;
        else time = entry.start + (entry.end - entry.start) * left.length / (left.length + right.length);
        return Math.min(entry.end - MIN_PART_SECONDS, Math.max(entry.start + MIN_PART_SECONDS, time));
    }
    function splitCurrent() {
        var entry = entries[index];
        var field = el("subtitleText");
        var caret = typeof field.selectionStart === "number" ? field.selectionStart : -1;
        var position = cutPosition(entry.text, caret);
        var left = position > 0 ? entry.text.substring(0, position).replace(/\s+$/, "") : "";
        var right = position > 0 ? entry.text.substring(position).replace(/^\s+/, "") : "";
        if (!left || !right) { status("Place the cursor between words, then choose Split."); return; }
        if (entry.end - entry.start < MIN_PART_SECONDS * 2) { status("This subtitle is too short to split."); return; }
        var time = splitTime(entry, left, right);
        entries.splice(index, 1, { start: entry.start, end: time, text: left }, { start: time, end: entry.end, text: right });
        dirty = true;
        render();
        status("");
        field.focus();
    }
    function mergeWithNext() {
        if (index >= entries.length - 1) return;
        var first = entries[index], second = entries[index + 1];
        var text = first.text.replace(/\s+$/, "") + " " + second.text.replace(/^\s+/, "");
        entries.splice(index, 2, { start: first.start, end: Math.max(first.end, second.end), text: text });
        dirty = true;
        render();
        status("");
        el("subtitleText").focus();
    }
    function navigation() {
        el("subtitlePrev").disabled = busy || index === 0;
        el("subtitleNext").disabled = busy || index === entries.length - 1;
        el("subtitleMergeBtn").disabled = busy || index === entries.length - 1;
    }
    function render() {
        clearCheck();
        el("subtitleIndex").value = String(index + 1);
        el("subtitleIndex").max = String(entries.length);
        el("subtitleCount").textContent = "/ " + entries.length;
        el("subtitleTiming").textContent = timestamp(entries[index].start) + " – " + timestamp(entries[index].end);
        el("subtitleText").value = entries[index].text;
        navigation();
    }
    function setBusy(value) {
        busy = value;
        var controls = el("subtitleEditor").querySelectorAll("button, input, textarea");
        for (var i = 0; i < controls.length; i++) controls[i].disabled = value;
        navigation();
    }
    function close() {
        opened = false;
        stopWorker();
        el("subtitleEditor").hidden = true;
        callbacks = null;
        words = [];
        entries = [];
        if (previousFocus && !previousFocus.disabled) previousFocus.focus();
    }
    function open(draft, actions) {
        entries = draft.entries.map(function (entry) { return {start: entry.start, end: entry.end, text: String(entry.text).replace(/\r\n?/g, "\n")}; });
        words = (draft.words || []).filter(function (word) {
            return word && isFinite(word.start) && isFinite(word.end) && typeof word.text === "string";
        });
        callbacks = actions;
        if (!entries.length) { actions.cancel(); return; }
        personal = [];
        try {
            var saved = JSON.parse(window.localStorage.getItem(personalKey) || "[]");
            if (Array.isArray(saved)) personal = saved.filter(function (word) { return typeof word === "string" && /^[A-Za-zА-Яа-яЁё'’-]{1,64}$/.test(word); }).slice(0, 2000);
        } catch (error) {}
        index = 0;
        dirty = false;
        opened = true;
        previousFocus = document.activeElement;
        el("subtitleEditor").hidden = false;
        setBusy(false);
        status(draft.mapped ? "Timing follows the selected layer." : "");
        render();
        el("subtitleText").focus();
    }
    function button(container, text, action, number) {
        var node = document.createElement("button");
        node.type = "button";
        node.textContent = text;
        node.setAttribute("data-action", action);
        if (number !== undefined) node.setAttribute("data-spell-index", String(number));
        container.appendChild(node);
        return node;
    }
    function workerError(message) {
        stopWorker();
        el("subtitleSpell").disabled = busy;
        spellStatus(message + " You can still edit and create subtitles.");
    }
    function send(message) {
        try {
            if (!worker) {
                worker = new window.Worker("js/spell-worker.js");
                worker.onerror = function (event) { event.preventDefault(); workerError("Unable to load the offline spelling dictionary."); };
                worker.onmessage = function (event) {
                    var data = event.data;
                    if (!opened || data.id !== requestId) return;
                    window.clearTimeout(workerTimer);
                    el("subtitleSpell").disabled = busy;
                    if (data.error) { spellStatus(data.error); return; }
                    if (data.type === "check") {
                        issues = data.issues;
                        var container = el("subtitleIssues");
                        container.textContent = "";
                        for (var i = 0; i < issues.length; i++) button(container, issues[i].word, "subtitle-word", i);
                        spellStatus(issues.length ? "Not in dictionary: " + issues.length + (data.limited ? "+" : "") + ". Choose a word for suggestions." : "No unknown RU/EN words found. This does not verify meaning or grammar.");
                    } else if (data.type === "suggest" && selectedIssue) {
                        var suggestions = el("subtitleSuggestions");
                        suggestions.textContent = "";
                        for (var j = 0; j < data.suggestions.length; j++) button(suggestions, data.suggestions[j], "subtitle-replace");
                        var rememberLabel = "Remember “" + selectedIssue.word + "”";
                        button(suggestions, FastTools.i18n ? FastTools.i18n.t(rememberLabel) : rememberLabel, "subtitle-remember");
                        spellStatus(data.suggestions.length ? "Choose a replacement for this occurrence only." : "No suggestions. Edit manually or remember the word.");
                    }
                };
            }
            message.id = ++requestId;
            message.personal = personal;
            el("subtitleSpell").disabled = true;
            window.clearTimeout(workerTimer);
            workerTimer = window.setTimeout(function () { workerError("Spelling check timed out. Try a shorter line."); }, 45000);
            worker.postMessage(message);
        } catch (error) { workerError("Offline spelling is unavailable in this panel runtime."); }
    }
    function check() {
        clearCheck();
        var text = entries[index].text;
        if (text.length > 4000) { spellStatus("Check supports up to 4000 characters per line. You can still edit this text manually."); return; }
        spellStatus("Checking locally… Loading the dictionary on first use.");
        send({type: "check", text: text});
    }
    function handleInput(target) {
        if (!opened || busy || !target) return;
        if (target.id === "subtitleText") {
            entries[index].text = target.value;
            dirty = true;
            clearCheck();
        } else if (target.id === "subtitleIndex") {
            var next = Number(target.value) - 1;
            if (next >= 0 && next < entries.length && Math.floor(next) === next && next !== index) { index = next; render(); }
        }
    }
    function handleAction(action, target) {
        if (action.indexOf("subtitle-") !== 0) return false;
        if (!opened || busy) return true;
        if (action === "subtitle-prev" || action === "subtitle-next") {
            index = Math.max(0, Math.min(entries.length - 1, index + (action === "subtitle-next" ? 1 : -1)));
            render();
        } else if (action === "subtitle-split") splitCurrent();
        else if (action === "subtitle-merge") mergeWithNext();
        else if (action === "subtitle-cancel") {
            if (dirty && !window.confirm("Discard text edits? No subtitle layers will be created.")) return true;
            var cancel = callbacks.cancel;
            close();
            cancel();
        } else if (action === "subtitle-spell") check();
        else if (action === "subtitle-word") {
            selectedIssue = issues[Number(target.getAttribute("data-spell-index"))];
            if (selectedIssue) {
                el("subtitleSuggestions").textContent = "";
                spellStatus("Finding suggestions for “" + selectedIssue.word + "”…");
                send({type: "suggest", word: selectedIssue.word});
            }
        } else if (action === "subtitle-replace" && selectedIssue) {
            var text = entries[index].text, issue = selectedIssue;
            if (text.substring(issue.start, issue.end) !== issue.word) { clearCheck(); return true; }
            entries[index].text = text.substring(0, issue.start) + target.textContent + text.substring(issue.end);
            dirty = true;
            render();
            check();
        } else if (action === "subtitle-remember" && selectedIssue) {
            if (personal.length >= 2000) { spellStatus("Personal dictionary is full (2000 words)."); return true; }
            var word = selectedIssue.word.toLowerCase();
            if (personal.indexOf(word) === -1) personal.push(word);
            try { window.localStorage.setItem(personalKey, JSON.stringify(personal)); } catch (error) { spellStatus("Word remembered for this session; local storage is unavailable."); }
            check();
        } else if (action === "subtitle-clear-dictionary") {
            if (window.confirm("Clear all words you added to the personal spelling dictionary?")) {
                personal = [];
                try { window.localStorage.removeItem(personalKey); } catch (error) {}
                clearCheck();
            }
        } else if (action === "subtitle-apply") {
            for (var i = 0; i < entries.length; i++) {
                if (!entries[i].text.trim() || entries[i].text.length > 20000) {
                    index = i; render(); status("Each line needs text (up to 20000 characters)."); return true;
                }
            }
            stopWorker();
            setBusy(true);
            status("Creating subtitle layers…");
            var completed = false;
            function done(error) {
                if (completed) return;
                completed = true;
                if (error) { setBusy(false); status(String(error)); } else close();
            }
            var template = el("subtitleUseTemplate");
            var styleMode = template && template.checked ? "template" : "auto";
            var result = entries.map(function (entry) { return { start: entry.start, end: entry.end, text: entry.text }; });
            try { callbacks.apply(result, styleMode, done); } catch (error) { done(error.message || String(error)); }
        }
        return true;
    }
    function handleKey(event) {
        if (!opened) return false;
        if (event.key === "Escape" || event.keyCode === 27) { event.preventDefault(); handleAction("subtitle-cancel"); }
        else if (event.key === "Tab" || event.keyCode === 9) {
            var nodes = el("subtitleEditor").querySelectorAll("button:not(:disabled), input:not(:disabled), textarea:not(:disabled)");
            if (!nodes.length) { event.preventDefault(); return true; }
            var first = nodes[0], last = nodes[nodes.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
        return true;
    }
    FastTools.subtitleEditor = {open: open, handleAction: handleAction, handleInput: handleInput, handleKey: handleKey};
}(window, document));
