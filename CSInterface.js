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
