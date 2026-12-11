function CSInterface() {}

CSInterface.prototype.evalScript = function(script, callback) {
    callback = (typeof callback === "function") ? callback : function() {};
    if (window.__adobe_cep__) {
        window.__adobe_cep__.evalScript(script, callback);
    } else {
        console.warn("CEP API is unavailable outside After Effects.");
        window.setTimeout(function() { callback("EvalScript error: CEP API unavailable"); }, 0);
    }
};

CSInterface.prototype.getSystemPath = function(pathType) {
    if (window.__adobe_cep__) {
        return window.__adobe_cep__.getSystemPath(pathType);
    }
    return "";
};

var SystemPath = SystemPath || { EXTENSION: "extension", USER_DATA: "userData", HOST_APPLICATION: "hostApplication" };

CSInterface.prototype.getHostEnvironment = function() {
    if (!window.__adobe_cep__) return null;
    try { return JSON.parse(window.__adobe_cep__.getHostEnvironment()); } catch (error) { return null; }
};

CSInterface.prototype.getOSInformation = function() {
    try {
        if (typeof window.require === "function") {
            var os = window.require("os");
            return os.type() + " " + os.release() + " " + os.arch();
        }
    } catch (error) {}
    return navigator.platform || "Unknown OS";
};
