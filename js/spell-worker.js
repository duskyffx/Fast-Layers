"use strict";
importScripts("../vendor/spelling/nspell.js");
var dictionaries = {};
function dictionary(word) {
    var language = /[А-Яа-яЁё]/.test(word) ? "ru" : "en";
    if (!dictionaries[language]) {
        importScripts("../vendor/spelling/" + language + ".js");
        dictionaries[language] = self.nspell(self.FastToolsDictionary);
        self.FastToolsDictionary = null;
    }
    return dictionaries[language];
}
self.onmessage = function (event) {
    var data = event.data;
    try {
        if (data.type === "check") {
            var regex = /[A-Za-zА-Яа-яЁё]+(?:['’-][A-Za-zА-Яа-яЁё]+)*/g;
            var match, issues = [], personal = data.personal || [], limited = false;
            while ((match = regex.exec(data.text))) {
                var word = match[0];
                if (word.length > 64) continue;
                if (personal.indexOf(word.toLowerCase()) !== -1) continue;
                if (!dictionary(word).correct(word.replace(/’/g, "'"))) {
                    issues.push({word:word, start:match.index, end:match.index + word.length});
                    if (issues.length >= 50) { limited = true; break; }
                }
            }
            self.postMessage({id:data.id, type:data.type, issues:issues, limited:limited});
        } else if (data.type === "suggest") {
            var suggestions = data.word.length <= 32 ? dictionary(data.word).suggest(data.word.replace(/’/g, "'")) : [];
            self.postMessage({id:data.id, type:data.type, suggestions:suggestions.slice(0, 8)});
        }
    } catch (error) {
        self.postMessage({id:data.id, error:"Dictionary check failed: " + (error.message || String(error))});
    }
};
