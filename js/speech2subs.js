(function (window) {
    "use strict";

    var FastTools = window.FastTools = window.FastTools || {};
    var runtime = FastTools.audioRuntime;
    var OWNER = "speech";
    var TEMP_MAX_AGE_MS = 24 * 3600 * 1000;
    var initialized = false;
    var operationActive = false;
    var ui = runtime.createStatusUI({ status: "s2sStatus", progress: "s2sProgress", cancel: "s2sCancelBtn" }, "");
    var setStatus = ui.setStatus;

    function element(id) {
        return FastTools.dom ? FastTools.dom(id) : document.getElementById(id);
    }

    function setEnabled(enabled) {
        var ids = ["s2sMainBtn", "s2sImportBtn", "s2sLanguage", "s2sModel"];
        for (var i = 0; i < ids.length; i++) {
            if (element(ids[i])) element(ids[i]).disabled = !enabled;
        }
    }

    function endOperation() {
        operationActive = false;
        runtime.release(OWNER);
        ui.showProgress(false);
        ui.showCancel(false);
        setEnabled(true);
    }

    function finishError(message) {
        var cancelled = runtime.busyOwner() === OWNER && runtime.isCancelled();
        endOperation();
        if (cancelled) setStatus("Cancelled — nothing was created.", "");
        else setStatus(message || "Transcription failed", "error");
    }

    function finishOperation(data, successVerb) {
        endOperation();
        setStatus(successVerb + " " + data.count + " subtitles", "success");
    }

    function handleHostError() {
        finishError("After Effects script error");
    }

    function canWriteDirectory(modules, directory) {
        try {
            modules.fs.accessSync(directory, modules.fs.constants ? modules.fs.constants.W_OK : 2);
            return true;
        } catch (error) {
            return false;
        }
    }

    function outputSrtFor(modules, sourcePath) {
        var parsed = modules.path.parse(sourcePath);
        var base = (parsed.dir && canWriteDirectory(modules, parsed.dir)) ?
            modules.path.join(parsed.dir, parsed.name + "_subs") : runtime.uniqueTemporaryPath(modules, "") + "_subs";
        var candidate = base + ".srt";
        for (var index = 2; modules.fs.existsSync(candidate) || modules.fs.existsSync(candidate + ".tmp"); index++) {
            candidate = base + "_" + index + ".srt";
        }
        return candidate;
    }

    function selectedValue(id, fallback) {
        var control = element(id);
        return control && control.value ? control.value : fallback;
    }

    function runTranscription(info) {
        try {
            var modules = runtime.loadNodeModules();
            runtime.ensureDirectory(modules, runtime.getInstallRoot(modules));
            if (!FastTools.pythonWhisper) throw new Error("Python speech engine is unavailable. Reopen Fast Tools.");
            var srtPath = outputSrtFor(modules, info.path);
            var wordsPath = runtime.uniqueTemporaryPath(modules, ".words.json");
            var options = {
                model: selectedValue("s2sModel", "small"),
                language: selectedValue("s2sLanguage", "auto"),
                sourceStart: info.sourceStart,
                sourceDuration: info.sourceDuration,
                wordsPath: wordsPath
            };
            ui.showCancel(true);
            FastTools.pythonWhisper.run(modules, info.path, srtPath, options, setStatus, function (error) {
                if (error) { runtime.safeUnlink(modules, wordsPath); finishError(runtime.errorMessage(error)); return; }
                ui.showCancel(false);
                runtime.release(OWNER);
                reviewSubtitles(srtPath, info.compId, "Created", info.layerToken, wordsPath);
            });
        } catch (error) { finishError(runtime.errorMessage(error)); }
    }

    function startOperation(needsRuntime) {
        if (operationActive) return false;
        if (needsRuntime && !runtime.acquire(OWNER)) {
            setStatus("Wait for Vocal Remover to finish, or cancel it first.", "error");
            return false;
        }
        operationActive = true;
        setEnabled(false);
        ui.showProgress(true);
        return true;
    }

    function createFromSelected(button) {
        if (!startOperation(true)) return;
        setStatus("Checking selected layer...", "working");
        FastTools.Host.call("getSelectedLayerFileInfo", [], function (result) {
            var info = runtime.parseHostResult(result);
            if (info.error) { finishError(info.error); return; }
            runTranscription(info);
        }, { button: button, onError: handleHostError });
    }

    function reviewSubtitles(srtPath, compId, successVerb, layerToken, wordsPath) {
        setStatus("Loading subtitle preview...", "working");
        function removeWords() {
            if (!wordsPath) return;
            try { runtime.safeUnlink(runtime.loadNodeModules(), wordsPath); } catch (error) {}
        }
        FastTools.Host.call("loadSubtitleDraft", [srtPath || "", compId || 0, layerToken || "", wordsPath || ""], function (result) {
            removeWords();
            if (result === "CANCELLED") { cancelReview(); return; }
            var draft = runtime.parseHostResult(result);
            if (draft.error) { finishError(draft.error); return; }
            if (!FastTools.subtitleEditor) { finishError("Subtitle editor is unavailable. Reinstall Fast Tools."); return; }
            ui.showProgress(false);
            var note = draft.srtPath ? "\nSRT: " + draft.srtPath : "";
            if (draft.dropped) note = "\n" + draft.dropped + " line(s) outside the visible part of the layer were skipped." + note;
            setStatus("Review text, then choose Create layers." + note, "working");
            FastTools.subtitleEditor.open(draft, {
                cancel: cancelReview,
                apply: function (entries, styleMode, done) {
                    FastTools.Host.call("importReviewedSubtitles", [JSON.stringify(entries), draft.compId, styleMode], function (response) {
                        var data = runtime.parseHostResult(response);
                        if (data.error) { done(data.error); return; }
                        finishOperation(data, successVerb);
                        done(null);
                    }, { silent: true, onError: function (error) { done(error || "After Effects script error"); } });
                }
            });
        }, { silent: true, onError: function () { removeWords(); handleHostError(); } });
    }

    function cancelReview() {
        endOperation();
        setStatus("Cancelled — no subtitle layers created.", "");
    }

    function importSRT() {
        if (!startOperation(false)) return;
        setStatus("Choose an SRT file...", "working");
        reviewSubtitles("", 0, "Imported");
    }

    function handleAction(action, button) {
        if (action === "speech-create") createFromSelected(button);
        else if (action === "speech-import") importSRT();
        else if (action === "speech-cancel" && runtime.busyOwner() === OWNER && runtime.cancelActive()) setStatus("Cancelling...", "working");
    }

    function init() {
        if (initialized) return;
        initialized = true;
        window.setTimeout(function () {
            try {
                var modules = runtime.loadNodeModules();
                var root = runtime.getInstallRoot(modules);
                if (!runtime.busyOwner()) runtime.cleanupOldFiles(modules, modules.path.join(root, "temp"), TEMP_MAX_AGE_MS, root);
            } catch (error) {}
        }, 2000);
    }

    FastTools.speech = {
        init: init,
        handleAction: handleAction
    };
    if (document.readyState !== "loading") init();
}(window));
