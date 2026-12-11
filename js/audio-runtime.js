(function (window, document) {
    "use strict";

    var FastTools = window.FastTools = window.FastTools || {};
    var scriptURL = document.currentScript && document.currentScript.src;
    var CANCELLED_MESSAGE = "Cancelled by user";
    var OUTPUT_LIMIT = 20000;
    var DOWNLOAD_TIMEOUT_MS = 45000;
    var DOWNLOAD_REDIRECTS = 8;
    var STATUS_THROTTLE_MS = 300;
    var PYTHON_VERSION = "3.11";
    var PACKAGE_INDEX = "https://pypi.org/simple";

    var lockOwner = "";
    var cancelRequested = false;
    var activeProcess = null;
    var activeRequest = null;
    var nodeModules = null;

    var FFMPEG_RUNTIME = {
        folder: "ffmpeg-8.0.1-static",
        archive: "ffmpeg-8.0.1-essentials_build.zip",
        url: "https://github.com/GyanD/codexffmpeg/releases/download/8.0.1/ffmpeg-8.0.1-essentials_build.zip",
        size: 106259850,
        sha256: "e2aaeaa0fdbc397d4794828086424d4aaa2102cef1fb6874f6ffd29c0b88b673",
        executable: "ffmpeg.exe",
        requiredFiles: [],
        removeAfterInstall: ["ffplay.exe", "ffprobe.exe"],
        label: "Installing video audio support"
    };

    var LEGACY_FFMPEG = {
        folder: "ffmpeg-8.1", executable: "ffmpeg.exe", requiredFiles: ["avcodec-62.dll", "avformat-62.dll"],
        sha256: "d311c8c7b86e06b54588e442652f963bae165bd4d8393e73cc9ebb445b025547"
    };

    var UV_RUNTIME = {
        folder: "uv-0.11.15",
        archive: "uv-x86_64-pc-windows-msvc-0.11.15.zip",
        url: "https://github.com/astral-sh/uv/releases/download/0.11.15/uv-x86_64-pc-windows-msvc.zip",
        size: 22872113,
        sha256: "04b98d414a9000e25e5e0e7c9f53749e66b790cdaffc582829e6f58c544ee11c",
        executable: "uv.exe",
        requiredFiles: [],
        label: "Installing Python package manager"
    };
    var UV_LEGACY_FOLDERS = ["uv-0.11.15", "uv-whisper-0.11.15"];

    function acquire(owner) {
        if (lockOwner && lockOwner !== owner) return false;
        lockOwner = owner;
        cancelRequested = false;
        return true;
    }

    function release(owner) {
        if (lockOwner === owner) lockOwner = "";
        cancelRequested = false;
    }

    function busyOwner() { return lockOwner; }

    function isCancelled() { return cancelRequested; }

    function killTree(modules, child) {
        if (!child) return;
        try {
            if (modules && modules.process.platform === "win32" && child.pid) {
                var systemRoot = (modules.process.env || {}).SystemRoot || "C:\\Windows";
                var killer = modules.childProcess.spawn(modules.path.join(systemRoot, "System32", "taskkill.exe"),
                    ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
                killer.once("error", function () {
                    try { child.kill(); } catch (killError) {}
                });
            } else {
                child.kill();
            }
        } catch (error) {
            try { child.kill(); } catch (killError) {}
        }
    }

    function cancelActive() {
        if (!lockOwner) return false;
        cancelRequested = true;
        if (activeProcess) killTree(nodeModules, activeProcess);
        if (activeRequest) {
            try { activeRequest.abort(); } catch (abortError) {}
        }
        return true;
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

    function extensionFile(modules) {
        if (!scriptURL || !/^file:/i.test(scriptURL)) throw new Error("Audio tools require the installed CEP panel.");
        var filename = typeof modules.url.fileURLToPath === "function" ? modules.url.fileURLToPath(scriptURL) :
            decodeURIComponent(modules.url.parse(scriptURL).pathname).replace(/^\/([A-Za-z]:)/, "$1");
        var parts = [modules.path.dirname(modules.path.dirname(filename))];
        for (var i = 1; i < arguments.length; i++) parts.push(arguments[i]);
        return modules.path.join.apply(modules.path, parts);
    }

    function getDataRoot(modules) {
        var environment = modules.process.env || {};
        var localAppData = environment.LOCALAPPDATA;
        if (!localAppData) localAppData = modules.path.join(modules.os.homedir(), "AppData", "Local");
        return modules.path.join(localAppData, "FastTools");
    }

    function getInstallRoot(modules) {
        return modules.path.join(getDataRoot(modules), "Speech");
    }

    function pythonEnvironment(modules, ffmpegPath) {
        var source = modules.process.env || {};
        var env = {};
        for (var key in source) {
            if (Object.prototype.hasOwnProperty.call(source, key) && !/^PYTHON(PATH|HOME)$/i.test(key)) env[key] = source[key];
        }
        var shared = modules.path.join(getDataRoot(modules), "Runtime");
        env.UV_CACHE_DIR = modules.path.join(shared, "uv-cache");
        env.UV_PYTHON_INSTALL_DIR = modules.path.join(shared, "python");
        env.UV_PYTHON_PREFERENCE = "only-managed";
        env.UV_PYTHON_DOWNLOADS = "automatic";
        env.PYTHONNOUSERSITE = "1";
        env.PYTHONUTF8 = "1";
        env.PYTHONIOENCODING = "utf-8";
        env.PYTHONUNBUFFERED = "1";
        if (ffmpegPath) env.PATH = modules.path.dirname(ffmpegPath) + modules.path.delimiter + (env.PATH || "");
        return env;
    }

    function appendOutput(current, chunk) {
        var next = current + String(chunk || "");
        return next.length > OUTPUT_LIMIT ? next.substring(next.length - OUTPUT_LIMIT) : next;
    }

    function lastUsefulLine(output) {
        var lines = String(output || "").replace(/\r/g, "\n").split("\n");
        for (var i = lines.length - 1; i >= 0; i--) {
            var line = lines[i].replace(/^\s+|\s+$/g, "");
            if (line && line.indexOf("%|") === -1 && line.indexOf("progress =") === -1) return line;
        }
        return "";
    }

    function lastPercent(chunk) {
        var matches = String(chunk || "").match(/(\d{1,3})%\|/g);
        if (!matches) return -1;
        var value = parseInt(matches[matches.length - 1], 10);
        return value >= 0 && value <= 100 ? value : -1;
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

    function readText(modules, filename) {
        try { return String(modules.fs.readFileSync(filename, "utf8")); } catch (error) { return null; }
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

    function cleanupOldFiles(modules, directory, maxAgeMs, installRoot) {
        try {
            if (!modules.fs.existsSync(directory)) return;
            var now = Date.now();
            var entries = modules.fs.readdirSync(directory);
            for (var i = 0; i < entries.length; i++) {
                var target = modules.path.join(directory, entries[i]);
                try {
                    if (now - modules.fs.lstatSync(target).mtime.getTime() > maxAgeMs) removeTree(modules, installRoot, target);
                } catch (entryError) {}
            }
        } catch (error) {}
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

    function uniqueTemporaryPath(modules, extension) {
        var directory = modules.path.join(getInstallRoot(modules), "temp");
        ensureDirectory(modules, directory);
        return modules.path.join(directory, "audio-" + Date.now() + "-" + Math.floor(Math.random() * 1000000) + extension);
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

    function setAssetStatus(asset, message, type, percent) {
        if (asset && typeof asset.setStatus === "function") asset.setStatus(message, type || "working", percent);
    }

    function formatDownloadError(error) {
        var message = error && error.message ? error.message : String(error || "Unknown download error");
        if (cancelRequested || message === CANCELLED_MESSAGE) return CANCELLED_MESSAGE;
        return "First setup needs an Internet connection. " + message;
    }

    function downloadFile(modules, asset, destination, callback) {
        var partial = destination + ".part";
        var lastShown = -1;
        var finished = false;

        function done(error) {
            if (finished) return;
            finished = true;
            activeRequest = null;
            if (error) safeUnlink(modules, partial);
            if (cancelRequested) error = new Error(CANCELLED_MESSAGE);
            callback(error);
        }

        function requestUrl(address, redirectsLeft) {
            if (cancelRequested) { done(new Error(CANCELLED_MESSAGE)); return; }
            if (String(address).indexOf("https:") !== 0) { done(new Error("Refusing a non-HTTPS download address")); return; }
            var request = activeRequest = modules.https.get(address, {
                headers: {
                    "Accept": "application/octet-stream",
                    "User-Agent": "FastTools-Audio/1.0"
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
                        if (percent !== lastShown) {
                            lastShown = percent;
                            setAssetStatus(asset, asset.label + " " + percent + "%...", "working", percent);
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
            request.setTimeout(DOWNLOAD_TIMEOUT_MS, function () {
                try { request.abort(); } catch (error) {}
                done(new Error("Download timed out"));
            });
            request.once("error", function (error) { done(error); });
        }

        ensureDirectory(modules, modules.path.dirname(destination));
        safeUnlink(modules, partial);
        setAssetStatus(asset, asset.label + "...", "working");
        requestUrl(asset.url, DOWNLOAD_REDIRECTS);
    }

    function markerMatches(modules, filename, asset) {
        try {
            if (!modules.fs.existsSync(filename)) return false;
            if (asset.size && modules.fs.statSync(filename).size !== asset.size) return false;
            var marker = readText(modules, filename + ".sha256");
            return marker !== null && marker.replace(/\s/g, "").toLowerCase() === asset.sha256;
        } catch (error) {
            return false;
        }
    }

    function ensureDownloadedFile(modules, asset, filename, callback) {
        if (markerMatches(modules, filename, asset)) {
            callback(null, filename);
            return;
        }

        function download() {
            safeUnlink(modules, filename);
            safeUnlink(modules, filename + ".sha256");
            downloadFile(modules, asset, filename, function (error) {
                callback(error ? new Error(formatDownloadError(error)) : null, filename);
            });
        }

        if (modules.fs.existsSync(filename) && (!asset.size || modules.fs.statSync(filename).size === asset.size)) {
            setAssetStatus(asset, "Verifying " + asset.label.toLowerCase() + "...", "working");
            hashFile(modules, filename, function (error, digest) {
                if (!error && String(digest).toLowerCase() === asset.sha256) {
                    try { modules.fs.writeFileSync(filename + ".sha256", asset.sha256, "utf8"); } catch (markerError) {}
                    callback(null, filename);
                    return;
                }
                download();
            });
            return;
        }
        download();
    }

    function trackChild(command, args, options, onOutput, callback) {
        var modules = loadNodeModules();
        var output = "";
        var completed = false;
        var child;

        function done(error, code) {
            if (completed) return;
            completed = true;
            if (activeProcess === child) activeProcess = null;
            if (cancelRequested) callback(new Error(CANCELLED_MESSAGE), -1, output);
            else callback(error, code, output);
        }

        if (cancelRequested) { done(null, -1); return; }
        try {
            child = modules.childProcess.spawn(command, args, {
                cwd: options && options.cwd ? options.cwd : undefined,
                env: options && options.env ? options.env : undefined,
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
        child.once("exit", function (code) { if (cancelRequested) done(null, code); });
    }

    function runHidden(modules, command, args, options, onOutput, callback) {
        trackChild(command, args, options, onOutput, callback);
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
        trackChild(command, args, null, null, function (error, code, output) {
            if (error) callback(error);
            else if (code !== 0) callback(new Error(lastUsefulLine(output) || "Unable to extract downloaded files"));
            else callback(null);
        });
    }

    function componentIsReady(modules, component, finalDirectory) {
        try {
            var marker = readText(modules, modules.path.join(finalDirectory, ".fasttools-sha256"));
            if (marker === null || marker.replace(/\s/g, "").toLowerCase() !== component.sha256) return null;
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

            setAssetStatus(component, "Finishing " + component.label.toLowerCase() + "...", "working");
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

    function withStatus(component, status) {
        var copy = {};
        for (var key in component) {
            if (Object.prototype.hasOwnProperty.call(component, key)) copy[key] = component[key];
        }
        if (status) copy.setStatus = status;
        return copy;
    }

    function ensureUv(modules, status, callback) {
        var root = getInstallRoot(modules);
        for (var i = 0; i < UV_LEGACY_FOLDERS.length; i++) {
            var existing = componentIsReady(modules, UV_RUNTIME, modules.path.join(root, UV_LEGACY_FOLDERS[i]));
            if (existing) { callback(null, existing); return; }
        }
        ensureZipComponent(modules, withStatus(UV_RUNTIME, status), callback);
    }

    function ensureFFmpeg(modules, callback, status) {
        var existing = componentIsReady(modules, LEGACY_FFMPEG, modules.path.join(getInstallRoot(modules), LEGACY_FFMPEG.folder));
        if (existing) { callback(null, existing); return; }
        ensureZipComponent(modules, withStatus(FFMPEG_RUNTIME, status), callback);
    }

    function sha256Text(modules, text) {
        return modules.crypto.createHash("sha256").update(text, "utf8").digest("hex");
    }

    function throttledProgress(status, prefix, percentOnly) {
        var shownAt = 0;
        return function (chunk) {
            var now = Date.now();
            if (now - shownAt < STATUS_THROTTLE_MS) return;
            var percent = lastPercent(chunk);
            if (percent < 0 && percentOnly) return;
            shownAt = now;
            if (percent >= 0) { status(prefix + " " + percent + "%...", "working", percent); return; }
            var line = lastUsefulLine(chunk);
            if (line.length > 96) line = line.substring(0, 93) + "...";
            status(line ? prefix + ": " + line : prefix + "...", "working");
        };
    }

    function ensureVenv(modules, spec, status, callback) {
        var python = modules.path.join(spec.venv, "Scripts", "python.exe");
        var marker = modules.path.join(spec.venv, ".fasttools-ready");
        var env = pythonEnvironment(modules, spec.ffmpeg || null);
        var lockPath, signature;
        try {
            lockPath = extensionFile(modules, "runtime", spec.lockFile);
            var lockText = readText(modules, lockPath);
            if (lockText === null) throw new Error("runtime/" + spec.lockFile + " is missing. Reinstall Fast Tools.");
            signature = spec.name + ";lock=" + sha256Text(modules, lockText.replace(/\r\n/g, "\n"));
            ensureDirectory(modules, modules.path.dirname(spec.venv));
        } catch (setupError) { callback(setupError); return; }

        function ready() {
            if (!modules.fs.existsSync(python) || readText(modules, marker) !== signature) return false;
            var required = spec.requiredFiles || [];
            for (var i = 0; i < required.length; i++) {
                if (!modules.fs.existsSync(modules.path.join(spec.venv, required[i]))) return false;
            }
            return true;
        }

        function finish() {
            try { modules.fs.writeFileSync(marker, signature, "utf8"); } catch (markerError) { callback(markerError); return; }
            callback(null, { python: python, env: env });
        }

        if (ready()) { callback(null, { python: python, env: env }); return; }
        safeUnlink(modules, marker);

        ensureUv(modules, status, function (uvError, uv) {
            if (uvError) { callback(uvError); return; }
            var cwd = modules.path.dirname(spec.venv);

            function install() {
                status(spec.installMessage || "Installing Python packages. First setup can take several minutes…", "working");
                runHidden(modules, uv, ["pip", "install", "--python", python,
                    "--default-index", PACKAGE_INDEX, "--torch-backend", spec.torchBackend || "cpu",
                    "--require-hashes", "-r", lockPath], { cwd: cwd, env: env },
                throttledProgress(status, "Installing packages"), function (error, code, log) {
                    if (error || code !== 0) { callback(error || new Error(lastUsefulLine(log) || "Unable to install Python packages")); return; }
                    var required = spec.requiredFiles || [];
                    for (var i = 0; i < required.length; i++) {
                        if (!modules.fs.existsSync(modules.path.join(spec.venv, required[i]))) {
                            callback(new Error(required[i] + " was not installed"));
                            return;
                        }
                    }
                    if (!spec.check) { finish(); return; }
                    runHidden(modules, python, ["-c", spec.check], { cwd: cwd, env: env }, null, function (checkError, checkCode, checkLog) {
                        if (checkError || checkCode !== 0) { callback(checkError || new Error(lastUsefulLine(checkLog) || "Python package check failed")); return; }
                        finish();
                    });
                });
            }

            if (modules.fs.existsSync(python)) { install(); return; }
            status("Installing private Python " + PYTHON_VERSION + "…", "working");
            runHidden(modules, uv, ["venv", spec.venv, "--python", PYTHON_VERSION], { cwd: cwd, env: env },
                throttledProgress(status, "Installing Python"), function (error, code, log) {
                    if (error || code !== 0 || !modules.fs.existsSync(python)) {
                        callback(error || new Error(lastUsefulLine(log) || "Unable to install Python"));
                        return;
                    }
                    install();
                });
        });
    }

    function applyProgress(progress, percent) {
        if (!progress) return;
        var bar = progress.firstElementChild;
        var known = typeof percent === "number" && percent >= 0;
        progress.classList.toggle("determinate", known);
        if (bar) bar.style.width = known ? Math.min(100, percent) + "%" : "";
    }

    function element(id) {
        return FastTools.dom ? FastTools.dom(id) : document.getElementById(id);
    }

    function createStatusUI(ids, baseClass) {
        function setStatus(message, type, percent) {
            var status = element(ids.status);
            if (!status) return;
            status.textContent = message || "";
            status.className = (baseClass ? baseClass + (type ? " " : "") : "") + (type || "");
            applyProgress(element(ids.progress), percent);
        }
        function showProgress(show) {
            var progress = element(ids.progress);
            if (!progress) return;
            progress.classList.toggle("active", !!show);
            progress.setAttribute("aria-hidden", show ? "false" : "true");
        }
        function showCancel(show) {
            var cancel = element(ids.cancel);
            if (!cancel) return;
            cancel.hidden = !show;
            cancel.disabled = !show;
        }
        return { setStatus: setStatus, showProgress: showProgress, showCancel: showCancel };
    }

    function parseHostResult(result) {
        var data = FastTools.parseJSON ? FastTools.parseJSON(result, null) : null;
        return data || { error: "Invalid response from After Effects" };
    }

    function errorMessage(error) {
        return error && error.message ? error.message : String(error || "");
    }

    FastTools.audioRuntime = {
        CANCELLED_MESSAGE: CANCELLED_MESSAGE,
        acquire: acquire,
        release: release,
        busyOwner: busyOwner,
        isCancelled: isCancelled,
        cancelActive: cancelActive,
        loadNodeModules: loadNodeModules,
        extensionFile: extensionFile,
        getDataRoot: getDataRoot,
        getInstallRoot: getInstallRoot,
        pythonEnvironment: pythonEnvironment,
        lastUsefulLine: lastUsefulLine,
        lastPercent: lastPercent,
        throttledProgress: throttledProgress,
        ensureDirectory: ensureDirectory,
        safeUnlink: safeUnlink,
        removeTree: removeTree,
        cleanupOldFiles: cleanupOldFiles,
        findFileRecursive: findFileRecursive,
        uniqueTemporaryPath: uniqueTemporaryPath,
        runHidden: runHidden,
        ensureZipComponent: ensureZipComponent,
        ensureUv: ensureUv,
        ensureFFmpeg: ensureFFmpeg,
        ensureVenv: ensureVenv,
        applyProgress: applyProgress,
        createStatusUI: createStatusUI,
        parseHostResult: parseHostResult,
        errorMessage: errorMessage
    };
    FastTools.speechRuntime = FastTools.audioRuntime;
}(window, document));
