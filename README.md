# Fast Tools | After Effects Automation

---

## EN

## Key Features

### Null Object & Solids

- **Null Object:** Instantly create null objects for the selected layers. **+ Link** keeps the current visual position and parents the selected layers to their new nulls.
- **Start Keys:** Optionally add initial **P**, **S**, and **R** keyframes. The small checkbox next to **P** separates Position dimensions and is available only while **P** is enabled.
- **Motion Tile:** Enable **MT** and set the output size to apply Motion Tile to selected unlocked video layers.
- **Solid Layer:** Create a solid with a custom color. Width and height can be configured in the **⚙ Size Settings** window; empty values use the active composition size.

### Adjustment & Camera

- **Adjustment:** Create adjustment layers using the current Fast Tools placement and timing behavior.
- **Camera:** Capture camera setups based on the selected layers.
- Locked layers are skipped safely and reported instead of interrupting the complete operation.

### Keyframe Tools

- **Remap Keys:** Redistribute selected keyframes using a configurable frame step.

### Marker Split

A tool for automatically slicing layers at marker positions.

- Supports Composition markers and markers from individual layers.
- Use **↻** to refresh marker sources and **Trim** to split layers at every marker point.

### Precompose

- **Precompose:** Batch-precompose selected layers with optional automatic numbering.
- **Use layer FPS:** Use the source frame rate or the active composition frame rate.
- **Use source size:** Use the original source width, height, and pixel aspect. Disable it to use the active composition format.
- **Use source size** is applied only to simple layers where it is safe. Layers with Scale, Rotation, animated transforms, a shifted Anchor Point, 3D, or a parent use the active composition format to prevent displacement and cropping.

### Un-Precompose & Unique Dup

- **Extract:** Move all layers from selected precompositions back to the main timeline while preserving layer order, timing, and precomposition boundaries.
- **Unique Dup:** Duplicate selected layers together with independent copies of their nested compositions.

### Speech2Subs

- **Create from selected layer:** Transcribe the first selected file-based audio layer and create subtitle layers without a stroke.
- On the first run, Fast Tools automatically downloads and verifies `whisper.cpp` and the multilingual `small-q5_1` model. Python, `pip`, and a visible command window are not required.
- MP3, WAV, FLAC, and OGG are supported directly. FFmpeg is installed automatically when a supported media container requires conversion.
- After the initial setup, transcription works offline. The automatic transcription runtime is currently Windows-only.
- **Import SRT:** Import an existing UTF-8 SRT file without running speech recognition.

---

## Installation

1. Close After Effects.
2. Copy the `FastTools` folder to:
   - **Windows:** `C:\Program Files (x86)\Common Files\Adobe\CEP\extensions\`
   - **macOS:** `/Library/Application Support/Adobe/CEP/extensions/`
3. Start After Effects and open `Window > Extensions > Fast Tools`. In newer versions, use `Window > Extensions (Legacy) > Fast Tools`.
4. Enable **Allow Scripts to Write Files and Access Network** in `Preferences > Scripting & Expressions`. Speech2Subs needs this permission for its first-run installation and file operations.

When updating, replace the complete old `FastTools` folder. Do not mix files from different versions.

---

## RU

## Основные функции

### Null Object & Solids

- **Null Object:** Быстрое создание нулл-объектов для выбранных слоёв. Кнопка **+ Link** сохраняет визуальное положение и привязывает выбранные слои к новым нуллам.
- **Start Keys:** Можно сразу добавить начальные ключи **P**, **S** и **R**. Маленькая галочка рядом с **P** разделяет координаты Position и доступна только при включённом **P**.
- **Motion Tile:** Включите **MT** и задайте размер, чтобы добавить Motion Tile на выбранные незаблокированные видеослои.
- **Solid Layer:** Создание солида выбранного цвета. Ширина и высота настраиваются в окне **⚙ Size Settings**; пустые значения используют размер активной композиции.

### Adjustment & Camera

- **Adjustment:** Создание корректирующих слоёв с сохранением текущего поведения размещения и тайминга Fast Tools.
- **Camera:** Быстрое создание камер на основе выбранных слоёв.
- Заблокированные слои безопасно пропускаются и указываются в предупреждении, не прерывая всю операцию.

### Keyframe Tools

- **Remap Keys:** Перераспределение выбранных ключей с заданным шагом в кадрах.

### Marker Split

Инструмент для автоматической нарезки слоёв по маркерам.

- Поддерживает маркеры композиции и маркеры отдельных слоёв.
- Кнопка **↻** обновляет список источников, а **Trim** разрезает слои по каждому маркеру.

### Precompose

- **Precompose:** Пакетное создание прекомпозиций из выбранных слоёв с дополнительной автоматической нумерацией.
- **Use layer FPS:** Выбор частоты кадров исходного слоя или активной композиции.
- **Use source size:** Использование исходной ширины, высоты и Pixel Aspect. При выключении используется формат активной композиции.
- **Use source size** применяется только к простым слоям, где это безопасно; для слоёв со Scale, Rotation, анимацией трансформаций, смещённым Anchor Point, 3D или родителем используется формат активной композиции, чтобы избежать смещения и обрезки.

### Un-Precompose & Unique Dup

- **Extract:** Извлечение всех слоёв из выбранных прекомпозиций обратно на основной таймлайн с сохранением порядка, тайминга и границ прекомпозиции.
- **Unique Dup:** Дублирование выбранных слоёв вместе с независимыми копиями вложенных композиций.

### Speech2Subs

- **Create from selected layer:** Распознаёт первый выбранный аудиослой с файловым источником и создаёт слои субтитров без обводки.
- При первом запуске Fast Tools автоматически скачивает и проверяет `whisper.cpp` и многоязычную модель `small-q5_1`. Устанавливать Python и `pip` не нужно, окно командной строки не появляется.
- MP3, WAV, FLAC и OGG обрабатываются напрямую. FFmpeg устанавливается автоматически, когда выбранному медиаконтейнеру требуется конвертация.
- После первой установки распознавание работает офлайн. Автоматическое распознавание сейчас рассчитано на Windows.
- **Import SRT:** Импорт готового UTF-8 SRT без запуска распознавания речи.

---

## Установка

1. Закройте After Effects.
2. Скопируйте папку `FastTools` в:
   - **Windows:** `C:\Program Files (x86)\Common Files\Adobe\CEP\extensions\`
   - **macOS:** `/Library/Application Support/Adobe/CEP/extensions/`
3. Запустите After Effects и откройте `Window > Extensions > Fast Tools`. В новых версиях используйте `Window > Extensions (Legacy) > Fast Tools`.
4. Включите **Allow Scripts to Write Files and Access Network** в `Preferences > Scripting & Expressions`. Это разрешение требуется Speech2Subs для первой установки и работы с файлами.

При обновлении полностью заменяйте старую папку `FastTools`. Не смешивайте файлы разных версий.
