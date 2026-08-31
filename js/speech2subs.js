(function (window) {
    "use strict";

    var FastTools = window.FastTools = window.FastTools || {};
    var initialized = false;
    var operationActive = false;
    var activeProcess = null;
    var nodeModules = null;

    var WHISPER_RUNTIME = {
        folder: "whisper-b4938",
        archive: "whisper-bin-x64-b4938.zip",
        url: "https://github.com/ggml-org/whisper.cpp/releases/download/b4938/whisper-bin-x64.zip",
        size: 8361840,
        sha256: "c2a4b60edb11f7e11a9191ffb50929535527d4d91c9903dbe3e554583bbbc63d",
        executable: "whisper-cli.exe",
        requiredFiles: ["whisper.dll", "ggml.dll"],
        label: "Installing speech engine"
    };

    var WHISPER_MODEL = {
        folder: "models",
        filename: "ggml-small-q5_1.bin",
        url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin?download=true",
        size: 190085487,
        sha256: "ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb",
        label: "Downloading speech model"
    };

    var FFMPEG_RUNTIME = {
        folder: "ffmpeg-8.1",
        archive: "ffmpeg-win64-lgpl-shared-8.1.zip",
        url: "https://github.com/BtbN/FFmpeg-Builds/releases/download/autobuild-2026-08-20-13-45/ffmpeg-n8.1.2-44-g7c533d0f86-win64-lgpl-shared-8.1.zip",
        size: 70835392,
        sha256: "d311c8c7b86e06b54588e442652f963bae165bd4d8393e73cc9ebb445b025547",
        executable: "ffmpeg.exe",
        requiredFiles: ["avcodec-62.dll", "avformat-62.dll"],
        removeAfterInstall: ["ffplay.exe", "ffprobe.exe"],
        label: "Installing video audio support"
    };

    var DIRECT_AUDIO_FORMATS = {
        ".flac": true,
        ".mp3": true,
        ".ogg": true,
        ".wav": true
    };

    function element(id) {
        return FastTools.dom ? FastTools.dom(id) : document.getElementById(id);
    }

    function setStatus(message, type) {
        var status = element("s2sStatus");
        if (!status) return;
        status.textContent = message;
        status.className = type || "";
    }

    function showProgress(show) {
        var progress = element("s2sProgress");
        if (!progress) return;
        progress.classList.toggle("active", !!show);
        progress.setAttribute("aria-hidden", show ? "false" : "true");
    }

    function setEnabled(enabled) {
        var mainButton = element("s2sMainBtn");
        var importButton = element("s2sImportBtn");
        if (mainButton) mainButton.disabled = !enabled;
        if (importButton) importButton.disabled = !enabled;
    }

    function parseResult(result) {
        var data = FastTools.parseJSON ? FastTools.parseJSON(result, null) : null;
        if (!data) return { error: "Invalid response from After Effects" };
        return data;
    }

    function finishError(message) {
        activeProcess = null;
        operationActive = false;
        showProgress(false);
        setEnabled(true);
        setStatus(message || "Transcription failed", "error");
    }

    function finishOperation(result, successVerb) {
        activeProcess = null;
        operationActive = false;
        showProgress(false);
        setEnabled(true);
        var data = parseResult(result);
        if (data.error) {
            setStatus(data.error, "error");
            return;
        }
        setStatus(successVerb + " " + data.count + " subtitles", "success");
    }

    function handleHostError() {
        finishError("After Effects script error");
    }

    function loadNodeModules() {
        if (nodeModules) return nodeModules;
        var nodeRequire = null;
        if (typeof window.require === "function") nodeRequire = window.require;
        else if (typeof require === "function") nodeRequire = require;
        if (!nodeRequire) throw new Error("Node.js is unavailable. Restart After Effects after installing FastTools.");
        nodeModules = {
            Buffer: nodeRequire("buffer").Buffer,
            childProcess: nodeRequire("child_process"),
            crypto: nodeRequire("crypto"),
            fs: nodeRequire("fs"),
            http: nodeRequire("http"),
            https: nodeRequire("https"),
            os: nodeRequire("os"),
            path: nodeRequire("path"),
            process: nodeRequire("process"),
            url: nodeRequire("url")
        };
        return nodeModules;
    }

    function appendOutput(current, chunk) {
        var next = current + String(chunk || "");
        return next.length > 20000 ? next.substring(next.length - 20000) : next;
    }

    function lastUsefulLine(output) {
        var lines = String(output || "").replace(/\r/g, "\n").split("\n");
        for (var i = lines.length - 1; i >= 0; i--) {
            var line = lines[i].replace(/^\s+|\s+$/g, "");
            if (line && line.indexOf("%|") === -1 && line.indexOf("progress =") === -1) return line;
        }
        return "";
    }

    function getInstallRoot(modules) {
        var environment = modules.process.env || {};
        var localAppData = environment.LOCALAPPDATA;
        if (!localAppData) localAppData = modules.path.join(modules.os.homedir(), "AppData", "Local");
        return modules.path.join(localAppData, "FastTools", "Speech");
    }

    function ensureDirectory(modules, directory) {
        if (modules.fs.existsSync(directory)) return;
        var parent = modules.path.dirname(directory);
        if (parent && parent !== directory) ensureDirectory(modules, parent);
        try {
            modules.fs.mkdirSync(directory);
        } catch (error) {
            if (!modules.fs.existsSync(directory)) throw error;
        }
    }

    function safeUnlink(modules, filename) {
        try {
            if (modules.fs.existsSync(filename)) modules.fs.unlinkSync(filename);
        } catch (error) {}
    }

    function isPathInside(modules, parent, child) {
        var resolvedParent = modules.path.resolve(parent).toLowerCase();
        var resolvedChild = modules.path.resolve(child).toLowerCase();
        return resolvedChild !== resolvedParent && resolvedChild.indexOf(resolvedParent + modules.path.sep) === 0;
    }

    function removeTree(modules, installRoot, target) {
        if (!modules.fs.existsSync(target)) return;
        if (!isPathInside(modules, installRoot, target)) throw new Error("Refusing to remove a path outside the FastTools data folder");
        var stat = modules.fs.lstatSync(target);
        if (!stat.isDirectory()) {
            modules.fs.unlinkSync(target);
            return;
        }
        var entries = modules.fs.readdirSync(target);
        for (var i = 0; i < entries.length; i++) {
            removeTree(modules, installRoot, modules.path.join(target, entries[i]));
        }
        modules.fs.rmdirSync(target);
    }

    function hashFile(modules, filename, callback) {
        var hash = modules.crypto.createHash("sha256");
        var input;
        var finished = false;

        function done(error, value) {
            if (finished) return;
            finished = true;
            callback(error, value);
        }

        try {
            input = modules.fs.createReadStream(filename);
        } catch (error) {
            done(error);
            return;
        }
        input.on("data", function (chunk) { hash.update(chunk); });
        input.once("error", function (error) { done(error); });
        input.once("end", function () {
            try { done(null, hash.digest("hex")); } catch (error) { done(error); }
        });
    }

    function formatDownloadError(error) {
        var message = error && error.message ? error.message : String(error || "Unknown download error");
        return "First setup needs an Internet connection. " + message;
    }

    function downloadFile(modules, asset, destination, callback) {
        var partial = destination + ".part";
        var lastPercent = -1;
        var finished = false;

        function done(error) {
            if (finished) return;
            finished = true;
            if (error) safeUnlink(modules, partial);
            callback(error);
        }

        function requestUrl(address, redirectsLeft) {
            var transport = address.indexOf("https:") === 0 ? modules.https : modules.http;
            var request = transport.get(address, {
                headers: {
                    "Accept": "application/octet-stream",
                    "User-Agent": "FastTools-Speech2Subs/1.0"
                }
            }, function (response) {
                var statusCode = response.statusCode || 0;
                if (statusCode >= 300 && statusCode < 400 && response.headers.location) {
                    response.resume();
                    if (redirectsLeft <= 0) {
                        done(new Error("Too many download redirects"));
                        return;
                    }
                    requestUrl(modules.url.resolve(address, response.headers.location), redirectsLeft - 1);
                    return;
                }
                if (statusCode !== 200) {
                    response.resume();
                    done(new Error("Download failed with HTTP " + statusCode));
                    return;
                }

                var received = 0;
                var total = parseInt(response.headers["content-length"], 10) || asset.size || 0;
                var hash = modules.crypto.createHash("sha256");
                var output;
                try {
                    safeUnlink(modules, partial);
                    output = modules.fs.createWriteStream(partial);
                } catch (error) {
                    response.resume();
                    done(error);
                    return;
                }

                response.on("data", function (chunk) {
                    received += chunk.length;
                    hash.update(chunk);
                    if (total > 0) {
                        var percent = Math.min(100, Math.floor(received * 100 / total));
                        if (percent !== lastPercent) {
                            lastPercent = percent;
                            setStatus(asset.label + " " + percent + "%...", "working");
                        }
                    }
                });
                response.once("aborted", function () { done(new Error("Download was interrupted")); });
                response.once("error", function (error) { done(error); });
                output.once("error", function (error) { done(error); });
                output.once("finish", function () {
                    output.close(function () {
                        if (finished) return;
                        try {
                            var actualHash = hash.digest("hex").toLowerCase();
                            if (asset.size && received !== asset.size) throw new Error("Downloaded file size is incorrect");
                            if (actualHash !== asset.sha256) throw new Error("Downloaded file checksum is incorrect");
                            safeUnlink(modules, destination);
                            modules.fs.renameSync(partial, destination);
                            modules.fs.writeFileSync(destination + ".sha256", asset.sha256, "utf8");
                            done(null);
                        } catch (error) {
                            done(error);
                        }
                    });
                });
                response.pipe(output);
            });
            request.setTimeout(45000, function () {
                try { request.abort(); } catch (error) {}
                done(new Error("Download timed out"));
            });
            request.once("error", function (error) { done(error); });
        }

        ensureDirectory(modules, modules.path.dirname(destination));
        safeUnlink(modules, partial);
        setStatus(asset.label + "...", "working");
        requestUrl(asset.url, 8);
    }

    function markerMatches(modules, filename, asset) {
        try {
            if (!modules.fs.existsSync(filename) || modules.fs.statSync(filename).size !== asset.size) return false;
            var marker = filename + ".sha256";
            return modules.fs.existsSync(marker) &&
                String(modules.fs.readFileSync(marker, "utf8")).replace(/\s/g, "").toLowerCase() === asset.sha256;
        } catch (error) {
            return false;
        }
    }

    function ensureDownloadedFile(modules, asset, filename, callback) {
        if (markerMatches(modules, filename, asset)) {
            callback(null, filename);
            return;
        }

        if (modules.fs.existsSync(filename) && modules.fs.statSync(filename).size === asset.size) {
            setStatus("Verifying " + asset.label.toLowerCase() + "...", "working");
            hashFile(modules, filename, function (error, digest) {
                if (!error && String(digest).toLowerCase() === asset.sha256) {
                    modules.fs.writeFileSync(filename + ".sha256", asset.sha256, "utf8");
                    callback(null, filename);
                    return;
                }
                safeUnlink(modules, filename);
                safeUnlink(modules, filename + ".sha256");
                downloadFile(modules, asset, filename, function (downloadError) {
                    callback(downloadError ? new Error(formatDownloadError(downloadError)) : null, filename);
                });
            });
            return;
        }

        safeUnlink(modules, filename);
        safeUnlink(modules, filename + ".sha256");
        downloadFile(modules, asset, filename, function (error) {
            callback(error ? new Error(formatDownloadError(error)) : null, filename);
        });
    }

    function findFileRecursive(modules, directory, targetName) {
        if (!modules.fs.existsSync(directory)) return null;
        var entries = modules.fs.readdirSync(directory);
        var target = targetName.toLowerCase();
        for (var i = 0; i < entries.length; i++) {
            var candidate = modules.path.join(directory, entries[i]);
            var stat;
            try { stat = modules.fs.lstatSync(candidate); } catch (error) { continue; }
            if (stat.isDirectory()) {
                var nested = findFileRecursive(modules, candidate, targetName);
                if (nested) return nested;
            } else if (entries[i].toLowerCase() === target) {
                return candidate;
            }
        }
        return null;
    }

    function powershellPath(modules) {
        var root = (modules.process.env || {}).SystemRoot || "C:\\Windows";
        return modules.path.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    }

    function extractZip(modules, zipPath, destination, callback) {
        var systemRoot = (modules.process.env || {}).SystemRoot || "C:\\Windows";
        var tarPath = modules.path.join(systemRoot, "System32", "tar.exe");
        var command;
        var args;
        if (modules.fs.existsSync(tarPath)) {
            command = tarPath;
            args = ["-xf", zipPath, "-C", destination];
        } else {
            var script = "$ErrorActionPreference='Stop'; Import-Module Microsoft.PowerShell.Archive; Expand-Archive -LiteralPath '" +
                String(zipPath).replace(/'/g, "''") + "' -DestinationPath '" +
                String(destination).replace(/'/g, "''") + "' -Force";
            command = powershellPath(modules);
            args = [
                "-NoLogo", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden",
                "-EncodedCommand", modules.Buffer.from(script, "utf16le").toString("base64")
            ];
        }
        var output = "";
        var completed = false;
        var child;

        function done(error) {
            if (completed) return;
            completed = true;
            if (activeProcess === child) activeProcess = null;
            callback(error);
        }

        try {
            child = modules.childProcess.spawn(command, args, {
                windowsHide: true,
                stdio: ["ignore", "pipe", "pipe"]
            });
            activeProcess = child;
        } catch (error) {
            done(error);
            return;
        }
        if (child.stdout) child.stdout.on("data", function (chunk) { output = appendOutput(output, chunk); });
        if (child.stderr) child.stderr.on("data", function (chunk) { output = appendOutput(output, chunk); });
        child.once("error", function (error) { done(error); });
        child.once("close", function (code) {
            if (code !== 0) done(new Error(lastUsefulLine(output) || "Unable to extract downloaded files"));
            else done(null);
        });
    }

    function componentIsReady(modules, component, finalDirectory) {
        try {
            var marker = modules.path.join(finalDirectory, ".fasttools-sha256");
            if (!modules.fs.existsSync(marker)) return null;
            if (String(modules.fs.readFileSync(marker, "utf8")).replace(/\s/g, "").toLowerCase() !== component.sha256) return null;
            var required = component.requiredFiles || [];
            for (var i = 0; i < required.length; i++) {
                if (!findFileRecursive(modules, finalDirectory, required[i])) return null;
            }
            return findFileRecursive(modules, finalDirectory, component.executable);
        } catch (error) {
            return null;
        }
    }

    function ensureZipComponent(modules, component, callback) {
        var installRoot = getInstallRoot(modules);
        var finalDirectory = modules.path.join(installRoot, component.folder);
        var readyExecutable = componentIsReady(modules, component, finalDirectory);
        if (readyExecutable) {
            callback(null, readyExecutable);
            return;
        }

        var downloads = modules.path.join(installRoot, "downloads");
        var archivePath = modules.path.join(downloads, component.archive);
        var temporaryDirectory = modules.path.join(installRoot, component.folder + ".installing");
        ensureDirectory(modules, downloads);

        ensureDownloadedFile(modules, component, archivePath, function (downloadError) {
            if (downloadError) {
                callback(downloadError);
                return;
            }
            try {
                if (modules.fs.existsSync(temporaryDirectory)) removeTree(modules, installRoot, temporaryDirectory);
                ensureDirectory(modules, temporaryDirectory);
            } catch (error) {
                callback(error);
                return;
            }

            setStatus("Finishing " + component.label.toLowerCase() + "...", "working");
            extractZip(modules, archivePath, temporaryDirectory, function (extractError) {
                if (extractError) {
                    callback(extractError);
                    return;
                }
                var executable = findFileRecursive(modules, temporaryDirectory, component.executable);
                if (!executable) {
                    callback(new Error(component.executable + " was not found in the downloaded archive"));
                    return;
                }
                var payloadDirectory = modules.path.dirname(executable);
                var required = component.requiredFiles || [];
                for (var requiredIndex = 0; requiredIndex < required.length; requiredIndex++) {
                    if (!findFileRecursive(modules, payloadDirectory, required[requiredIndex])) {
                        callback(new Error(required[requiredIndex] + " was not found in the downloaded archive"));
                        return;
                    }
                }
                try {
                    if (modules.fs.existsSync(finalDirectory)) removeTree(modules, installRoot, finalDirectory);
                    modules.fs.renameSync(payloadDirectory, finalDirectory);
                    if (modules.fs.existsSync(temporaryDirectory)) removeTree(modules, installRoot, temporaryDirectory);
                    var removable = component.removeAfterInstall || [];
                    for (var removeIndex = 0; removeIndex < removable.length; removeIndex++) {
                        safeUnlink(modules, modules.path.join(finalDirectory, removable[removeIndex]));
                    }
                    modules.fs.writeFileSync(modules.path.join(finalDirectory, ".fasttools-sha256"), component.sha256, "utf8");
                    safeUnlink(modules, archivePath);
                    safeUnlink(modules, archivePath + ".sha256");
                    callback(null, findFileRecursive(modules, finalDirectory, component.executable));
                } catch (error) {
                    callback(error);
                }
            });
        });
    }

    function ensureWhisper(modules, callback) {
        ensureZipComponent(modules, WHISPER_RUNTIME, function (runtimeError, executable) {
            if (runtimeError) {
                callback(runtimeError);
                return;
            }
            var modelPath = modules.path.join(getInstallRoot(modules), WHISPER_MODEL.folder, WHISPER_MODEL.filename);
            ensureDownloadedFile(modules, WHISPER_MODEL, modelPath, function (modelError) {
                callback(modelError, { executable: executable, model: modelPath });
            });
        });
    }

    function runHidden(modules, command, args, options, onOutput, callback) {
        var output = "";
        var completed = false;
        var child;

        function done(error, code) {
            if (completed) return;
            completed = true;
            if (activeProcess === child) activeProcess = null;
            callback(error, code, output);
        }

        try {
            child = modules.childProcess.spawn(command, args, {
                cwd: options && options.cwd ? options.cwd : undefined,
                windowsHide: true,
                stdio: ["ignore", "pipe", "pipe"]
            });
            activeProcess = child;
        } catch (error) {
            done(error, -1);
            return;
        }
        function collect(chunk) {
            output = appendOutput(output, chunk);
            if (onOutput) onOutput(String(chunk || ""));
        }
        if (child.stdout) child.stdout.on("data", collect);
        if (child.stderr) child.stderr.on("data", collect);
        child.once("error", function (error) { done(error, -1); });
        child.once("close", function (code) { done(null, code); });
    }

    function uniqueTemporaryPath(modules, extension) {
        var directory = modules.path.join(getInstallRoot(modules), "temp");
        ensureDirectory(modules, directory);
        return modules.path.join(directory, "audio-" + Date.now() + "-" + Math.floor(Math.random() * 1000000) + extension);
    }

    function prepareAudio(modules, inputPath, callback) {
        var extension = modules.path.extname(inputPath).toLowerCase();
        if (DIRECT_AUDIO_FORMATS[extension]) {
            callback(null, { path: inputPath, cleanup: null });
            return;
        }

        ensureZipComponent(modules, FFMPEG_RUNTIME, function (installError, ffmpegPath) {
            if (installError) {
                callback(installError);
                return;
            }
            var wavPath = uniqueTemporaryPath(modules, ".wav");
            setStatus("Extracting audio from the selected media...", "working");
            runHidden(modules, ffmpegPath, [
                "-hide_banner", "-loglevel", "error", "-y", "-i", inputPath,
                "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", wavPath
            ], { cwd: modules.path.dirname(ffmpegPath) }, null, function (error, code, output) {
                if (error || code !== 0 || !modules.fs.existsSync(wavPath)) {
                    safeUnlink(modules, wavPath);
                    callback(error || new Error(lastUsefulLine(output) || "Unable to extract audio from the selected media"));
                    return;
                }
                callback(null, { path: wavPath, cleanup: wavPath });
            });
        });
    }

    function canWriteDirectory(modules, directory) {
        try {
            var mode = modules.fs.constants ? modules.fs.constants.W_OK : 2;
            modules.fs.accessSync(directory, mode);
            return true;
        } catch (error) {
            return false;
        }
    }

    function outputBaseFor(modules, sourcePath) {
        var parsed = modules.path.parse(sourcePath);
        if (parsed.dir && canWriteDirectory(modules, parsed.dir)) {
            return modules.path.join(parsed.dir, parsed.name + "_subs");
        }
        var fallback = uniqueTemporaryPath(modules, "");
        return fallback + "_subs";
    }

    function whisperThreads(modules) {
        var count = 4;
        try { count = modules.os.cpus().length || 4; } catch (error) {}
        return Math.max(2, Math.min(8, Math.floor(count / 2) || 2));
    }

    function runTranscription(info, button) {
        var modules;
        try {
            modules = loadNodeModules();
            ensureDirectory(modules, getInstallRoot(modules));
        } catch (error) {
            finishError(error.message || String(error));
            return;
        }

        ensureWhisper(modules, function (setupError, whisper) {
            if (setupError) {
                finishError(setupError.message || String(setupError));
                return;
            }
            prepareAudio(modules, info.path, function (audioError, preparedAudio) {
                if (audioError) {
                    finishError(audioError.message || String(audioError));
                    return;
                }

                var outputBase = outputBaseFor(modules, info.path);
                var srtPath = outputBase + ".srt";
                safeUnlink(modules, srtPath);
                setStatus("Recognizing speech...", "working");
                runHidden(modules, whisper.executable, [
                    "-m", whisper.model,
                    "-f", preparedAudio.path,
                    "-l", "auto",
                    "-osrt",
                    "-of", outputBase,
                    "-ml", "72",
                    "-sow",
                    "-bs", "5",
                    "-t", String(whisperThreads(modules)),
                    "-sns",
                    "-pp"
                ], { cwd: modules.path.dirname(whisper.executable) }, function (chunk) {
                    var match = chunk.match(/progress\s*=\s*(\d+)%/i) || chunk.match(/\b(\d{1,3})%/);
                    if (match) setStatus("Recognizing speech " + Math.min(100, parseInt(match[1], 10)) + "%...", "working");
                }, function (error, code, output) {
                    if (preparedAudio.cleanup) safeUnlink(modules, preparedAudio.cleanup);
                    if (error || code !== 0 || !modules.fs.existsSync(srtPath)) {
                        finishError((error && error.message) || lastUsefulLine(output) || "SRT was not created (exit code " + code + ")");
                        return;
                    }

                    setStatus("Creating subtitle layers...", "working");
                    FastTools.Host.call("importSubtitlesFromSRTPath", [srtPath, "Arial", 60, info.compId], function (result) {
                        finishOperation(result, "Created");
                    }, {
                        button: button,
                        onError: function () { handleHostError(); }
                    });
                });
            });
        });
    }

    function createFromSelected(button) {
        if (operationActive) return;
        operationActive = true;
        setEnabled(false);
        showProgress(true);
        setStatus("Checking selected layer...", "working");
        FastTools.Host.call("getSelectedLayerFileInfo", [], function (result) {
            var info = parseResult(result);
            if (info.error) {
                finishError(info.error);
                return;
            }
            runTranscription(info, button);
        }, { button: button, onError: handleHostError });
    }

    function importSRT(button) {
        if (operationActive) return;
        operationActive = true;
        setEnabled(false);
        setStatus("Choose an SRT file...", "working");
        showProgress(true);
        FastTools.Host.call("importSubtitlesFromSRT", ["Arial", 60], function (result) {
            if (result === "CANCELLED") {
                operationActive = false;
                showProgress(false);
                setEnabled(true);
                setStatus("Ready", "");
                return;
            }
            finishOperation(result, "Imported");
        }, { button: button, onError: handleHostError });
    }

    function handleAction(action, button) {
        if (action === "speech-create") createFromSelected(button);
        else if (action === "speech-import") importSRT(button);
    }

    function init() {
        if (initialized) return;
        initialized = true;
    }

    FastTools.speech = {
        init: init,
        saveSettings: function () {},
        handleAction: handleAction
    };
    if (document.readyState !== "loading") init();
}(window));
