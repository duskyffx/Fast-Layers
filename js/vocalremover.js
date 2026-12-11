(function (window) {
    "use strict";

    var FastTools = window.FastTools = window.FastTools || {};
    var sharedRuntime = FastTools.audioRuntime;
    var OWNER = "vocal";
    var JOB_MAX_AGE_MS = 24 * 3600 * 1000;
    var initialized = false;
    var operationActive = false;
    var templatesLoaded = false;
    var templatesLoading = false;
    var savedTemplate = "";
    var TEMPLATE_STORAGE_KEY = "FastTools.vocal.outputTemplate";
    var TEMPLATE_CACHE_KEY = "FastTools.vocal.templateCache";
    var AUDIO_SEPARATOR_VERSION = "0.44.2";
    var QUALITY_MODELS = {
        best: "model_bs_roformer_ep_317_sdr_12.9755.ckpt",
        fast: "UVR-MDX-NET-Inst_HQ_3.onnx"
    };
    var gpuName = null;
    var ui = sharedRuntime.createStatusUI({ status: "vrStatus", progress: "vrProgress", cancel: "vrCancelBtn" }, "tool-status");
    var setStatus = ui.setStatus, showProgress = ui.showProgress, showCancel = ui.showCancel;
    var parseResult = sharedRuntime.parseHostResult;

    function element(id) {
        return FastTools.dom ? FastTools.dom(id) : document.getElementById(id);
    }

    function updatePresetSummary() {
        var select = element("vrRenderPreset");
        var summary = element("vrPresetSummary");
        if (!select || !summary) return;
        summary.textContent = "· " + (select.value ? select.value : "Auto");
    }

    function setEnabled(enabled) {
        var button = element("vrMainBtn");
        var select = element("vrOutputMode");
        if (select) select.disabled = !enabled;
        if (element("vrQuality")) element("vrQuality").disabled = !enabled;
        if (element("vrRenderPreset")) element("vrRenderPreset").disabled = !enabled || templatesLoading;
        if (element("vrRefreshPresets")) element("vrRefreshPresets").disabled = !enabled || templatesLoading;
        if (button) button.disabled = !enabled || templatesLoading;
    }

    function appendPreset(select, value, label) {
        var option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        select.appendChild(option);
    }

    function showTemplates(info) {
        var select = element("vrRenderPreset");
        var previous = select.value;
        while (select.firstChild) select.removeChild(select.firstChild);
        appendPreset(select, "", "Auto audio" + (info.recommended ? " — " + info.recommended : ""));
        var names = info.templates || [];
        var found = !previous;
        for (var i = 0; i < names.length; i++) {
            appendPreset(select, names[i], names[i]);
            if (names[i] === previous) found = true;
        }
        if (!found) appendPreset(select, previous, "Missing: " + previous);
        select.value = previous;
        select.title = select.options[select.selectedIndex].text;
        templatesLoaded = true;
        updatePresetSummary();
        return found;
    }

    function cachedTemplates() {
        try {
            var info = JSON.parse(window.localStorage.getItem(TEMPLATE_CACHE_KEY) || "null");
            return info && info.templates instanceof Array ? info : null;
        } catch (error) { return null; }
    }

    function refreshTemplates(useCache) {
        if (templatesLoading || operationActive) return;
        var cached = useCache ? cachedTemplates() : null;
        if (cached) { showTemplates(cached); return; }
        templatesLoading = true;
        setEnabled(true);
        setStatus("Loading Output Module presets...", "working");
        FastTools.Host.call("getVocalOutputTemplates", [], function (result) {
            templatesLoading = false;
            setEnabled(true);
            var info = parseResult(result);
            if (info.error) { setStatus(info.error, "error"); return; }
            try {
                window.localStorage.setItem(TEMPLATE_CACHE_KEY, JSON.stringify({ templates: info.templates || [], recommended: info.recommended || "" }));
            } catch (storageError) {}
            var found = showTemplates(info);
            setStatus(found ? "" : "Saved preset is unavailable. Choose another Output Module preset.", found ? "" : "error");
        }, {silent: true, onError: function () {
            templatesLoading = false;
            setEnabled(true);
            setStatus("Could not load presets. Reopen Fast Tools, then click refresh.", "error");
        }});
    }

    function handleChange(id) {
        if (id !== "vrRenderPreset") return;
        var select = element(id);
        savedTemplate = select.value;
        select.title = select.options[select.selectedIndex].text;
        try { window.localStorage.setItem(TEMPLATE_STORAGE_KEY, savedTemplate); } catch (storageError) {}
        updatePresetSummary();
        setStatus("", "");
    }

    function runtime() {
        return sharedRuntime;
    }

    function releaseRuntime() {
        sharedRuntime.release(OWNER);
    }

    function finishError(message) {
        var cancelled = sharedRuntime.busyOwner() === OWNER && sharedRuntime.isCancelled();
        operationActive = false;
        releaseRuntime();
        showProgress(false);
        showCancel(false);
        setEnabled(true);
        if (cancelled) setStatus("Cancelled — nothing was imported.", "");
        else setStatus(message || "Audio separation failed", "error");
    }

    function finishSuccess(count, outputDirectory) {
        operationActive = false;
        releaseRuntime();
        showCancel(false);
        showProgress(false);
        setEnabled(true);
        setStatus("Imported " + count + (count === 1 ? " track" : " tracks") + " • " + outputDirectory, "success");
    }

    function vocalRoot(modules, sharedRuntime) {
        return modules.path.join(sharedRuntime.getDataRoot(modules), "VocalRemover");
    }

    function detectGpu(modules, sharedRuntime, callback) {
        if (gpuName !== null) { callback(gpuName); return; }
        var systemRoot = (modules.process.env || {}).SystemRoot || "C:\\Windows";
        var smi = modules.path.join(systemRoot, "System32", "nvidia-smi.exe");
        if (!modules.fs.existsSync(smi)) { gpuName = ""; callback(gpuName); return; }
        sharedRuntime.runHidden(modules, smi, ["--query-gpu=name", "--format=csv,noheader"], null, null, function (error, code, output) {
            if (error && error.message === sharedRuntime.CANCELLED_MESSAGE) { callback(""); return; }
            gpuName = !error && code === 0 ? String(output || "").split(/\r?\n/)[0].replace(/^\s+|\s+$/g, "") : "";
            callback(gpuName);
        });
    }

    function ensureSeparatorVenv(modules, sharedRuntime, gpu, callback) {
        var root = vocalRoot(modules, sharedRuntime);
        var venv = modules.path.join(root, "audio-separator-" + AUDIO_SEPARATOR_VERSION + (gpu ? "-cuda" : ""));
        var executable = "Scripts\\audio-separator.exe";
        sharedRuntime.ensureVenv(modules, {
            venv: venv,
            lockFile: gpu ? "vocal-cuda.lock.txt" : "vocal.lock.txt",
            name: "audio-separator==" + AUDIO_SEPARATOR_VERSION + (gpu ? ";cuda" : ""),
            requiredFiles: [executable],
            torchBackend: gpu ? "cu128" : "cpu",
            check: gpu ? "import torch; assert torch.cuda.is_available(), 'CUDA is not available'" : null,
            installMessage: gpu ? "Installing GPU separation engine (about 2.5 GB, once)..." : "Installing vocal separation engine..."
        }, setStatus, function (error) {
            if (error) { callback(error); return; }
            callback(null, { executable: modules.path.join(venv, executable), root: root, gpu: gpu });
        });
    }

    function ensureSeparator(modules, sharedRuntime, quality, callback) {
        if (quality !== "best") { ensureSeparatorVenv(modules, sharedRuntime, false, callback); return; }
        setStatus("Checking for an NVIDIA GPU...", "working");
        detectGpu(modules, sharedRuntime, function (gpu) {
            if (sharedRuntime.isCancelled()) { callback(new Error(sharedRuntime.CANCELLED_MESSAGE)); return; }
            if (!gpu) { ensureSeparatorVenv(modules, sharedRuntime, false, callback); return; }
            ensureSeparatorVenv(modules, sharedRuntime, true, function (gpuError, separator) {
                if (!gpuError) { callback(null, separator); return; }
                if (sharedRuntime.isCancelled()) { callback(gpuError); return; }
                gpuName = "";
                if (window.console) window.console.warn("Fast Tools: GPU engine unavailable, using the CPU.", gpuError);
                setStatus("GPU engine unavailable, using the CPU: " + sharedRuntime.errorMessage(gpuError).substring(0, 160), "working");
                ensureSeparatorVenv(modules, sharedRuntime, false, callback);
            });
        });
    }

    var SILENCE_PEAK = 2;
    var MIN_SEPARATION_SECONDS = 10;

    function needsPadding(info) {
        var duration = Number(info.duration);
        return isFinite(duration) && duration > 0 && duration < MIN_SEPARATION_SECONDS;
    }

    function trimStems(modules, sharedRuntime, ffmpegPath, directory, seconds, callback) {
        var files = [];
        scanFiles(modules, directory, files);
        files = files.filter(function (file) { return modules.path.extname(file).toLowerCase() === ".wav"; });
        (function next(index) {
            if (index >= files.length) { callback(null); return; }
            var temporary = files[index] + ".trim.wav";
            sharedRuntime.runHidden(modules, ffmpegPath, ["-hide_banner", "-loglevel", "error", "-y", "-i", files[index],
                "-t", Number(seconds).toFixed(6), "-c:a", "pcm_s16le", temporary], { cwd: modules.path.dirname(ffmpegPath) }, null,
            function (error, code, output) {
                if (error || code !== 0 || !modules.fs.existsSync(temporary)) {
                    callback(error || new Error(sharedRuntime.lastUsefulLine(output) || "Unable to trim the separated audio"));
                    return;
                }
                try {
                    modules.fs.unlinkSync(files[index]);
                    modules.fs.renameSync(temporary, files[index]);
                } catch (renameError) { callback(renameError); return; }
                next(index + 1);
            });
        }(0));
    }

    function wavPeak(modules, filename) {
        var fd = modules.fs.openSync(filename, "r");
        try {
            var header = modules.Buffer.alloc(12);
            if (modules.fs.readSync(fd, header, 0, 12, 0) < 12 || header.toString("ascii", 0, 4) !== "RIFF" ||
                header.toString("ascii", 8, 12) !== "WAVE") return -1;
            var offset = 12, bits = 0, chunk = modules.Buffer.alloc(8), size = modules.fs.fstatSync(fd).size;
            while (offset + 8 <= size) {
                modules.fs.readSync(fd, chunk, 0, 8, offset);
                var id = chunk.toString("ascii", 0, 4), length = chunk.readUInt32LE(4);
                if (id === "fmt ") {
                    var format = modules.Buffer.alloc(16);
                    modules.fs.readSync(fd, format, 0, 16, offset + 8);
                    bits = format.readUInt16LE(14);
                } else if (id === "data") {
                    if (bits !== 16) return -1;
                    var end = Math.min(size, offset + 8 + length), position = offset + 8, peak = 0;
                    var buffer = modules.Buffer.alloc(1 << 20);
                    while (position + 1 < end) {
                        var read = modules.fs.readSync(fd, buffer, 0, Math.min(buffer.length, end - position) & ~1, position);
                        if (read <= 0) break;
                        for (var i = 0; i + 1 < read; i += 2) {
                            var sample = buffer.readInt16LE(i);
                            if (sample > SILENCE_PEAK || sample < -SILENCE_PEAK) return 1;
                        }
                        position += read;
                    }
                    return peak;
                }
                offset += 8 + length + (length & 1);
            }
            return -1;
        } finally {
            modules.fs.closeSync(fd);
        }
    }

    function convertRenderedAudio(modules, sharedRuntime, info, wavPath, callback) {
        var inputPath = info.path;
        if (modules.path.resolve(inputPath).toLowerCase() === modules.path.resolve(wavPath).toLowerCase()) {
            callback(new Error("Rendered and prepared audio paths must be different."));
            return;
        }
        sharedRuntime.ensureFFmpeg(modules, function (ffmpegError, ffmpegPath) {
            if (ffmpegError) {
                callback(ffmpegError);
                return;
            }
            setStatus(info.direct ? "Reading audio from the source file..." : "Preparing selected layer audio...", "working");
            sharedRuntime.safeUnlink(modules, wavPath);
            var args = ["-hide_banner", "-loglevel", "error", "-y"];
            if (info.direct) {
                args.push("-ss", Number(info.sourceStart || 0).toFixed(6), "-t", Number(info.duration).toFixed(6));
            }
            args.push("-i", inputPath, "-map", "0:a:0", "-vn", "-ac", "2", "-ar", "44100");
            if (needsPadding(info)) args.push("-af", "apad=whole_dur=" + MIN_SEPARATION_SECONDS);
            args.push("-c:a", "pcm_s16le", wavPath);
            sharedRuntime.runHidden(modules, ffmpegPath, args, { cwd: modules.path.dirname(ffmpegPath) }, null, function (error, code, output) {
                if (error || code !== 0 || !modules.fs.existsSync(wavPath)) {
                    callback(error || new Error(sharedRuntime.lastUsefulLine(output) || "The selected layer render contains no readable audio"));
                    return;
                }
                var peak = -1;
                try { peak = wavPeak(modules, wavPath); } catch (peakError) {}
                if (peak === 0) {
                    callback(new Error(info.direct ?
                        "The selected part of the layer is silent. Move the layer or its In/Out points to where the sound is." :
                        "The rendered audio is silent. Check that the layer's audio switch is on and that the Output Module preset (Advanced) has audio enabled, or choose Auto audio."));
                    return;
                }
                callback(null, ffmpegPath);
            });
        }, setStatus);
    }

    function scanFiles(modules, directory, results) {
        if (!modules.fs.existsSync(directory)) return;
        var entries = modules.fs.readdirSync(directory);
        for (var i = 0; i < entries.length; i++) {
            var candidate = modules.path.join(directory, entries[i]);
            var stat;
            try { stat = modules.fs.lstatSync(candidate); } catch (error) { continue; }
            if (stat.isDirectory()) scanFiles(modules, candidate, results);
            else results.push(candidate);
        }
    }

    function findStem(modules, files, stem) {
        var wanted = stem.toLowerCase();
        for (var i = 0; i < files.length; i++) {
            var name = modules.path.basename(files[i]).toLowerCase();
            if (modules.path.extname(name) === ".wav" && name.indexOf(wanted) !== -1) return files[i];
        }
        return null;
    }

    function sanitizedName(value) {
        var name = String(value || "Audio").replace(/[<>:\"\/\\|?*\x00-\x1F]/g, "_").replace(/[. ]+$/g, "");
        if (!name) name = "Audio";
        return name.substring(0, 72);
    }

    function timestamp() {
        var date = new Date();
        function part(value) { return value < 10 ? "0" + value : String(value); }
        return date.getFullYear() + part(date.getMonth() + 1) + part(date.getDate()) + "-" +
            part(date.getHours()) + part(date.getMinutes()) + part(date.getSeconds());
    }

    function copyFile(modules, source, destination) {
        if (typeof modules.fs.copyFileSync === "function") {
            modules.fs.copyFileSync(source, destination);
            return;
        }
        var input = null;
        var output = null;
        var buffer = modules.Buffer.alloc ? modules.Buffer.alloc(1024 * 1024) : new modules.Buffer(1024 * 1024);
        try {
            input = modules.fs.openSync(source, "r");
            output = modules.fs.openSync(destination, "w");
            var bytesRead = 0;
            while ((bytesRead = modules.fs.readSync(input, buffer, 0, buffer.length, null)) > 0) {
                modules.fs.writeSync(output, buffer, 0, bytesRead);
            }
        } finally {
            if (input !== null) modules.fs.closeSync(input);
            if (output !== null) modules.fs.closeSync(output);
        }
    }

    function copySelectedOutputs(modules, info, mode, outputDirectory, separationDirectory) {
        var stems = mode === "vocals" ? ["vocals"] : (mode === "instrumental" ? ["instrumental"] : ["vocals", "instrumental"]);
        var base = sanitizedName(info.layerName) + "_" + timestamp();
        var results = [];
        var files = [];
        scanFiles(modules, separationDirectory, files);
        for (var i = 0; i < stems.length; i++) {
            var stem = stems[i];
            var source = findStem(modules, files, stem);
            if (!source) throw new Error((stem === "vocals" ? "Vocals" : "Instrumental") + " output was not created");
            var destination = modules.path.join(outputDirectory, base + "_" + stem + ".wav");
            copyFile(modules, source, destination);
            results.push({ path: destination, label: stem === "vocals" ? "Vocals" : "Instrumental" });
        }
        return results;
    }

    function separatorError(output) {
        var lines = String(output || "").split(/\r?\n/), message = "";
        for (var i = 0; i < lines.length; i++) {
            var match = / - ERROR - [\w.]+ - (.+)$/.exec(lines[i]);
            if (match) message = match[1];
        }
        if (/is empty or not valid/i.test(message)) return "the audio is empty or silent.";
        return message.replace(/[A-Za-z]:\\[^:]*\\/g, "").substring(0, 200);
    }

    function removeJob(modules, sharedRuntime, jobDirectory) {
        try {
            if (jobDirectory && modules.fs.existsSync(jobDirectory)) {
                sharedRuntime.removeTree(modules, vocalRoot(modules, sharedRuntime), jobDirectory);
            }
        } catch (error) {}
    }

    function separateRenderedAudio(modules, sharedRuntime, info, mode, quality, jobDirectory, wavPath, ffmpegPath) {
        ensureSeparator(modules, sharedRuntime, quality, function (setupError, separator) {
            if (setupError) {
                removeJob(modules, sharedRuntime, jobDirectory);
                finishError(setupError.message || String(setupError));
                return;
            }
            var separationDirectory = modules.path.join(jobDirectory, "separated");
            var modelDirectory = modules.path.join(separator.root, "models");
            sharedRuntime.ensureDirectory(modules, separationDirectory);
            sharedRuntime.ensureDirectory(modules, modelDirectory);
            var environment = sharedRuntime.pythonEnvironment(modules, ffmpegPath);
            if (quality !== "best") setStatus("Downloading model if needed, then separating audio...", "working");
            else if (separator.gpu) setStatus("Separating on the GPU (" + gpuName + "). The model is downloaded once (610 MB)...", "working");
            else setStatus("No NVIDIA GPU: maximum quality on the CPU takes about 2× the song length...", "working");
            sharedRuntime.runHidden(modules, separator.executable, [
                wavPath,
                "--model_filename", QUALITY_MODELS[quality] || QUALITY_MODELS.best,
                "--model_file_dir", modelDirectory,
                "--output_dir", separationDirectory,
                "--output_format", "WAV",
                "--custom_output_names", JSON.stringify({ Vocals: "vocals", Instrumental: "instrumental" }),
                "--log_level", "info"
            ], { cwd: separationDirectory, env: environment }, sharedRuntime.throttledProgress(setStatus, "Separating", true), function (error, code, output) {
                if (error || code !== 0) {
                    removeJob(modules, sharedRuntime, jobDirectory);
                    finishError((error && error.message) || sharedRuntime.lastUsefulLine(output) || "Audio separation failed");
                    return;
                }
                if (!needsPadding(info)) { importStems(output); return; }
                trimStems(modules, sharedRuntime, ffmpegPath, separationDirectory, Number(info.duration), function (trimError) {
                    if (trimError) {
                        removeJob(modules, sharedRuntime, jobDirectory);
                        finishError(sharedRuntime.errorMessage(trimError));
                        return;
                    }
                    importStems(output);
                });
            });

            function importStems(output) {
                var documents = info.documentsPath || modules.path.join(modules.os.homedir(), "Documents");
                var outputDirectory = modules.path.join(documents, "FastTools Audio");
                var outputEntries;
                try {
                    sharedRuntime.ensureDirectory(modules, outputDirectory);
                    outputEntries = copySelectedOutputs(modules, info, mode, outputDirectory, separationDirectory);
                } catch (copyError) {
                    removeJob(modules, sharedRuntime, jobDirectory);
                    var engineError = separatorError(output);
                    finishError(engineError ? "Audio separation failed: " + engineError : (copyError.message || String(copyError)));
                    return;
                }

                setStatus("Importing separated audio into After Effects...", "working");
                FastTools.Host.call("importSeparatedAudioFiles", [
                    JSON.stringify(outputEntries), info.compId, info.insertTime, info.layerToken, info.layerName
                ], function (result) {
                    removeJob(modules, sharedRuntime, jobDirectory);
                    var imported = parseResult(result);
                    if (imported.error) {
                        finishError(imported.error + " Files were saved in " + outputDirectory);
                        return;
                    }
                    finishSuccess(imported.count || outputEntries.length, "FastTools Audio · " + (separator.gpu ? "GPU" : "CPU"));
                }, { onError: function () {
                    removeJob(modules, sharedRuntime, jobDirectory);
                    finishError("After Effects could not import the files. They were saved in " + outputDirectory);
                }});
            }
        });
    }

    function beginSeparation() {
        if (operationActive || templatesLoading) return;
        var modules;
        var sharedRuntime;
        try {
            sharedRuntime = runtime();
            modules = sharedRuntime.loadNodeModules();
        } catch (error) {
            finishError(error.message || String(error));
            return;
        }
        if (modules.process.platform !== "win32") {
            setStatus("Automatic Vocal Remover setup is currently available on Windows only", "error");
            return;
        }
        if (!sharedRuntime.acquire(OWNER)) {
            setStatus("Wait for Speech to Subtitles to finish, or cancel it first.", "error");
            return;
        }

        operationActive = true;
        setEnabled(false);
        showProgress(true);
        setStatus("Rendering audio from the selected layer...", "working");
        var root = vocalRoot(modules, sharedRuntime);
        var jobDirectory = modules.path.join(root, "jobs", "job-" + Date.now() + "-" + Math.floor(Math.random() * 1000000));
        var renderDirectory = modules.path.join(jobDirectory, "render");
        var renderPath = modules.path.join(renderDirectory, "selected-layer.mov");
        var wavPath = modules.path.join(jobDirectory, "prepared-audio.wav");
        var mode = (element("vrOutputMode") || {}).value || "both";
        var quality = (element("vrQuality") || {}).value === "fast" ? "fast" : "best";
        var template = (element("vrRenderPreset") || {}).value || "";
        try {
            sharedRuntime.ensureDirectory(modules, renderDirectory);
        } catch (directoryError) {
            finishError(directoryError.message || String(directoryError));
            return;
        }

        FastTools.Host.call("renderSelectedLayerAudio", [renderPath, template], function (result) {
            var info = parseResult(result);
            if (info.error) {
                removeJob(modules, sharedRuntime, jobDirectory);
                finishError(info.error);
                return;
            }
            showCancel(true);
            convertRenderedAudio(modules, sharedRuntime, info, wavPath, function (conversionError, ffmpegPath) {
                if (!info.direct) sharedRuntime.safeUnlink(modules, info.path);
                if (conversionError) {
                    removeJob(modules, sharedRuntime, jobDirectory);
                    finishError(conversionError.message || String(conversionError));
                    return;
                }
                separateRenderedAudio(modules, sharedRuntime, info, mode, quality, jobDirectory, wavPath, ffmpegPath);
            });
        }, { onError: function () {
            removeJob(modules, sharedRuntime, jobDirectory);
            finishError("After Effects script error while rendering the selected layer");
        }});
    }

    function handleAction(action) {
        if (action === "vocal-separate") beginSeparation();
        if (action === "vocal-refresh-presets") refreshTemplates();
        if (action === "vocal-cancel" && operationActive) {
            try {
                if (runtime().busyOwner() === OWNER && runtime().cancelActive()) setStatus("Cancelling...", "working");
            } catch (error) {}
        }
    }

    function init() {
        if (initialized) return;
        initialized = true;
        try { savedTemplate = window.localStorage.getItem(TEMPLATE_STORAGE_KEY) || ""; } catch (storageError) {}
        window.setTimeout(function () {
            try {
                var sharedRuntime = runtime();
                var modules = sharedRuntime.loadNodeModules();
                var root = vocalRoot(modules, sharedRuntime);
                if (!operationActive) sharedRuntime.cleanupOldFiles(modules, modules.path.join(root, "jobs"), JOB_MAX_AGE_MS, root);
            } catch (error) {}
        }, 2500);
        var select = element("vrRenderPreset");
        if (select && savedTemplate) {
            appendPreset(select, savedTemplate, savedTemplate);
            select.value = savedTemplate;
            select.title = savedTemplate;
        }
        updatePresetSummary();
        var advanced = element("vrAdvanced");
        if (advanced) advanced.addEventListener("toggle", function () {
            if (advanced.open && !templatesLoaded) refreshTemplates(true);
        }, false);
    }

    FastTools.vocal = {
        init: init,
        handleAction: handleAction,
        handleChange: handleChange,
        onShow: function () {}
    };
    if (document.readyState !== "loading") init();
}(window));
