(function (window, document) {
    "use strict";
    var FastTools = window.FastTools = window.FastTools || {};
    var storageKey = "FastTools.ui.preferences.v1";
    var catalog = [
        ["null", "create", "Null"], ["solid", "create", "Solid"],
        ["adjustment", "create", "Adjustment"], ["camera", "create", "Camera"],
        ["keys", "keys", "Remap Keys"], ["twixtor", "keys", "Twixtor FPS"], ["marker", "keys", "Marker Split"],
        ["precompose", "precomp", "Precompose"], ["extract", "precomp", "Extract"],
        ["duplicate", "precomp", "Unique Dup"], ["speech", "speech", "Speech to Subtitles"],
        ["vocal", "speech", "Vocal Remover"]
    ];
    var groups = {create: "Create", keys: "Keys", precomp: "Precomp", speech: "Audio"};
    var preferences = {hiddenTools: {}, favorites: {}, favoritesOnly: false, nullExpanded: false};
    var favoriteButtons = {}, favoriteFilter;
    var cards = {}, checks = {}, tabs = [], modal, nullOptions, disclosure;
    var emptyTools, settingsButton, closeButton, summary, focusable;
    var summaryOptions = [["keysPos", "P"], ["keysScale", "S"], ["keysRot", "R"], ["nullMotionTile", "MT"]];
    var summaryInputs = {};
    var initialized = false;

    function save() {
        try { window.localStorage.setItem(storageKey, JSON.stringify(preferences)); } catch (error) {}
    }

    function visible(id) { return preferences.hiddenTools[id] !== true && (!preferences.favoritesOnly || preferences.favorites[id] === true); }

    function resolveTab(id) {
        var first = "";
        for (var i = 0; i < tabs.length; i++) {
            if (tabs[i].hidden) continue;
            var candidate = tabs[i].getAttribute("data-tab");
            if (!first) first = candidate;
            if (candidate === id) return id;
        }
        return first;
    }

    function applyVisibility() {
        var available = {};
        for (var i = 0; i < catalog.length; i++) {
            var entry = catalog[i], shown = visible(entry[0]);
            if (cards[entry[0]].hidden !== !shown) cards[entry[0]].hidden = !shown;
            checks[entry[0]].checked = preferences.hiddenTools[entry[0]] !== true;
            var favorite = preferences.favorites[entry[0]] === true;
            var stars = favoriteButtons[entry[0]];
            for (var s = 0; s < stars.length; s++) {
                if (stars[s].textContent !== (favorite ? "★" : "☆")) stars[s].textContent = favorite ? "★" : "☆";
                stars[s].setAttribute("aria-pressed", String(favorite));
                stars[s].title = (favorite ? "Remove from favorites: " : "Add to favorites: ") + entry[2];
            }
            if (shown) available[entry[1]] = true;
        }
        var active = "";
        for (var j = 0; j < tabs.length; j++) {
            var id = tabs[j].getAttribute("data-tab");
            if (tabs[j].classList.contains("active")) active = id;
            if (tabs[j].hidden !== !available[id]) tabs[j].hidden = !available[id];
        }
        var resolved = resolveTab(active);
        favoriteFilter.setAttribute("aria-pressed", String(preferences.favoritesOnly));
        favoriteFilter.textContent = preferences.favoritesOnly ? "★" : "☆";
        emptyTools.querySelector("span").textContent = preferences.favoritesOnly ? "No visible favorites. Choose stars in Settings or turn off ★." : "All tools are hidden.";
        if (emptyTools.hidden !== !!resolved) emptyTools.hidden = !!resolved;
        if (FastTools.activateTab) FastTools.activateTab(resolved);
    }

    function updateNullSummary() {
        var active = [];
        for (var i = 0; i < summaryOptions.length; i++) {
            if (summaryInputs[summaryOptions[i][0]].checked) active.push(summaryOptions[i][1]);
        }
        var text = active.join(" · ");
        if (summary.textContent !== text) summary.textContent = text;
    }

    function applyDisclosure() {
        nullOptions.hidden = !preferences.nullExpanded;
        disclosure.setAttribute("aria-expanded", String(preferences.nullExpanded));
        updateNullSummary();
    }

    function close() {
        modal.hidden = true;
        settingsButton.focus();
    }

    function handleAction(action, button) {
        if (action === "open-panel-settings") {
            modal.hidden = false;
            closeButton.focus();
        } else if (action === "close-panel-settings") {
            close();
        } else if (action === "show-all-tools") {
            preferences.hiddenTools = {};
            preferences.favoritesOnly = false;
            save();
            applyVisibility();
        } else if (action === "toggle-favorites") {
            preferences.favoritesOnly = !preferences.favoritesOnly;
            save();
            applyVisibility();
        } else if (action === "toggle-favorite") {
            var id = button.getAttribute("data-favorite");
            if (!checks[id]) return true;
            preferences.favorites[id] = preferences.favorites[id] !== true;
            save();
            applyVisibility();
        } else if (action === "reset-tool-options") {
            if (FastTools.toolPreferences) FastTools.toolPreferences.reset();
            updateNullSummary();
        } else if (action === "toggle-null-options") {
            preferences.nullExpanded = !preferences.nullExpanded;
            applyDisclosure();
            save();
        } else return false;
        return true;
    }

    function handleChange(target) {
        var id = target.getAttribute("data-tool-visibility");
        if (id && checks[id]) {
            if (target.checked) delete preferences.hiddenTools[id];
            else preferences.hiddenTools[id] = true;
            save();
            applyVisibility();
        }
        if (summaryInputs[target.id]) updateNullSummary();
    }

    function handleKey(event) {
        if (modal.hidden) return false;
        if (event.key === "Escape" || event.keyCode === 27) {
            event.preventDefault();
            close();
            return true;
        }
        if (event.key === "Tab" || event.keyCode === 9) {
            var first = focusable[0], last = focusable[focusable.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
        return true;
    }

    function addCardStar(entry) {
        var card = cards[entry[0]];
        if (!card) return;
        var row = card.querySelector(".action-row") || card;
        var anchor = row.querySelector(".null-disclosure, .info");
        var star = document.createElement("button");
        star.type = "button";
        star.className = "icon-button card-star";
        star.setAttribute("data-action", "toggle-favorite");
        star.setAttribute("data-favorite", entry[0]);
        star.setAttribute("aria-label", "Favorite: " + entry[2]);
        if (anchor && anchor.parentNode === row) row.insertBefore(star, anchor.nextSibling);
        else row.appendChild(star);
        favoriteButtons[entry[0]].push(star);
    }

    function init() {
        if (initialized) return;
        initialized = true;
        try {
            var saved = JSON.parse(window.localStorage.getItem(storageKey) || "{}");
            preferences.nullExpanded = saved.nullExpanded === true;
            preferences.favoritesOnly = saved.favoritesOnly === true;
            for (var i = 0; i < catalog.length; i++) {
                var id = catalog[i][0];
                if (saved.hiddenTools && saved.hiddenTools[id] === true) preferences.hiddenTools[id] = true;
                if (saved.favorites && saved.favorites[id] === true) preferences.favorites[id] = true;
            }
        } catch (error) {}
        modal = document.getElementById("panelSettings");
        nullOptions = document.getElementById("nullOptions");
        disclosure = document.getElementById("nullDisclosure");
        emptyTools = document.getElementById("emptyTools");
        settingsButton = document.getElementById("panelSettingsButton");
        closeButton = document.getElementById("closePanelSettings");
        summary = document.getElementById("nullOptionsSummary");
        favoriteFilter = document.getElementById("favoritesFilter");
        for (var k = 0; k < summaryOptions.length; k++) {
            summaryInputs[summaryOptions[k][0]] = document.getElementById(summaryOptions[k][0]);
        }
        tabs = document.querySelectorAll(".tab-btn");
        var list = document.getElementById("toolVisibilityList"), fieldsets = {};
        for (var j = 0; j < catalog.length; j++) {
            var entry = catalog[j];
            cards[entry[0]] = document.querySelector(".tool-" + entry[0]);
            if (!fieldsets[entry[1]]) {
                var fieldset = document.createElement("fieldset");
                var legend = document.createElement("legend");
                legend.textContent = groups[entry[1]];
                fieldset.appendChild(legend);
                list.appendChild(fieldset);
                fieldsets[entry[1]] = fieldset;
            }
            var row = document.createElement("div"), name = document.createElement("span"), star = document.createElement("button");
            var toggle = document.createElement("label"), input = document.createElement("input"), slider = document.createElement("span");
            row.className = "tool-choice-row";
            name.className = "tool-choice-name";
            name.textContent = entry[2];
            name.setAttribute("data-no-i18n", "");
            star.type = "button";
            star.className = "favorite-star";
            star.setAttribute("data-action", "toggle-favorite");
            star.setAttribute("data-favorite", entry[0]);
            star.setAttribute("aria-label", "Favorite: " + entry[2]);
            toggle.className = "pc-switch";
            toggle.title = "Show " + entry[2];
            input.type = "checkbox";
            input.setAttribute("data-tool-visibility", entry[0]);
            input.setAttribute("aria-label", "Show " + entry[2]);
            slider.className = "pc-slider";
            toggle.appendChild(input);
            toggle.appendChild(slider);
            row.appendChild(name);
            row.appendChild(star);
            row.appendChild(toggle);
            fieldsets[entry[1]].appendChild(row);
            favoriteButtons[entry[0]] = [star];
            checks[entry[0]] = input;
            addCardStar(entry);
        }
        focusable = modal.querySelectorAll("button, input");
        applyDisclosure();
        applyVisibility();
    }

    FastTools.panelSettings = {init: init, isVisible: visible, resolveTab: resolveTab, handleAction: handleAction, handleChange: handleChange, handleKey: handleKey};
}(window, document));
