(function (window) {
    "use strict";
    var FastTools = window.FastTools = window.FastTools || {};
    var WHISPER_VERSION = "20250625", TORCH_VERSION = "2.8.0";
    var MODELS = ["base", "small", "medium", "turbo"];
    var LANGUAGE_PATTERN = /^(auto|[a-z]{2,3})$/;
    var STATUS_THROTTLE_MS = 250;

    function run(modules, input, output, options, status, callback) {
        var runtime = FastTools.audioRuntime;
        var root = modules.path.join(runtime.getInstallRoot(modules), "python-whisper");
        var modelsDir = modules.path.join(root, "models");
        var model = MODELS.indexOf(options && options.model) !== -1 ? options.model : "small";
        var language = String((options && options.language) || "auto").toLowerCase();
        if (!LANGUAGE_PATTERN.test(language)) language = "auto";
        var helper;
        try {
            if (modules.process.platform !== "win32") throw new Error("Automatic speech recognition currently supports Windows only.");
            helper = runtime.extensionFile(modules, "speech", "whisper_transcribe.py");
            if (!modules.fs.existsSync(helper)) throw new Error("speech/whisper_transcribe.py is missing. Reinstall Fast Tools.");
            runtime.ensureDirectory(modules, root);
        } catch (error) { callback(error); return; }

        runtime.ensureFFmpeg(modules, function (ffmpegError, ffmpeg) {
            if (ffmpegError) { callback(ffmpegError); return; }
            runtime.ensureVenv(modules, {
                venv: modules.path.join(root, "whisper-" + WHISPER_VERSION),
                lockFile: "whisper.lock.txt",
                name: "openai-whisper==" + WHISPER_VERSION + ";torch==" + TORCH_VERSION + "+cpu",
                ffmpeg: ffmpeg,
                check: "import whisper, torch; assert whisper.__version__ == '" + WHISPER_VERSION +
                    "'; assert torch.__version__ == '" + TORCH_VERSION + "+cpu'",
                installMessage: "Installing Whisper and CPU PyTorch. First setup can take several minutes…"
            }, status, function (venvError, venv) {
                if (venvError) { callback(venvError); return; }
                transcribe(venv);
            });
        }, status);

        function transcribe(venv) {
            var phase = "loading", shownPercent = -1, statusAt = 0;
            status("Loading Whisper " + model + " (downloads the model on first use)…", "working");
            var args = [helper, input, output, "--model", model, "--language", language, "--models-dir", modelsDir];
            var start = Number(options && options.sourceStart), duration = Number(options && options.sourceDuration);
            if (isFinite(start) && isFinite(duration) && duration > 0) {
                args.push("--start", start.toFixed(3), "--duration", duration.toFixed(3));
            }
            if (options && options.wordsPath) args.push("--words-json", options.wordsPath);
            runtime.runHidden(modules, venv.python, args, { cwd: root, env: venv.env }, function (chunk) {
                if (chunk.indexOf("STATUS:TRANSCRIBING") !== -1) {
                    phase = "transcribing";
                    shownPercent = -1;
                    status("Recognizing speech · Whisper " + model + "…", "working");
                } else if (chunk.indexOf("STATUS:LOADING_MODEL") !== -1) {
                    status("Loading Whisper " + model + "; the first download may take a while…", "working");
                }
                var percent = runtime.lastPercent(chunk);
                if (percent >= 0 && percent !== shownPercent && Date.now() - statusAt >= STATUS_THROTTLE_MS) {
                    statusAt = Date.now();
                    shownPercent = percent;
                    status((phase === "transcribing" ? "Recognizing speech " : "Downloading Whisper " + model + " ") + percent + "%…", "working", percent);
                }
            }, function (error, code, log) {
                if (error || code !== 0 || !modules.fs.existsSync(output)) {
                    if (!error && /openai-whisper is not installed|No module named/i.test(log || "")) {
                        runtime.safeUnlink(modules, modules.path.join(root, "whisper-" + WHISPER_VERSION, ".fasttools-ready"));
                        callback(new Error("Speech runtime is incomplete. Click Create subtitles again to repair it automatically."));
                    } else callback(error || new Error(runtime.lastUsefulLine(log) || "Python Whisper did not create an SRT file"));
                    return;
                }
                callback(null);
            });
        }
    }
    FastTools.pythonWhisper = { run: run };
}(window));
