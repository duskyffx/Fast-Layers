# Offline spelling assets

Pinned packages from the npm registry:

- nspell 2.1.5: https://github.com/wooorm/nspell (MIT).
- is-buffer 2.0.5: https://github.com/feross/is-buffer (MIT).
- dictionary-ru 3.0.0: https://github.com/wooorm/dictionaries/tree/main/dictionaries/ru (BSD-3-Clause).
- dictionary-en 4.0.0: https://github.com/wooorm/dictionaries/tree/main/dictionaries/en (SCOWL/Hunspell; see complete bundled license).

All original license texts accompany the assets. Dictionaries were converted from UTF-8 `.aff`/`.dic` files into JS string data without changing their contents. The nspell bundle wraps its CommonJS modules for a browser worker; there is no network access, telemetry, or npm dependency at runtime. Only the dictionaries needed by the current text are initialized. Closing the editor terminates the worker and releases its dictionary memory.

This is a dictionary-based spelling check, not grammar correction or validation of transcription accuracy. English suggestions use the bundled American English dictionary. Personal words are stored locally in the panel preferences. Unknown words, names and slang may be valid. No replacement is applied without an explicit user action.
