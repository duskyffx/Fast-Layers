# Fast Tools | After Effects Automation

---

## EN

## What's new in 1.2.1 (since 1.2.0)

**Look and feel**
- New compact Apple-style interface: graphite surfaces, one violet accent, segmented tabs, iOS switches.
- New logo. **RU / EN** switch right in the header.
- **☆ on every tool card** — add favorites without opening Settings. Settings and the subtitle editor were redesigned to match.

**Vocal Remover**
- **Maximum quality** with the BS-Roformer model (clearly cleaner vocals and instrumentals); **Fast** keeps the previous MDX model.
- **NVIDIA GPU acceleration** (about 17× faster than the CPU); automatic fallback to the CPU.
- Audio is read **straight through precomps** when one clip is heard; otherwise a precomp is rendered by itself over the used range, **sound only** (no video frames).
- Fixed: clips shorter than 2.5 s, silent renders and unclear "output was not created" errors.
- Stems go to a **FastTools Audio** project folder and are never imported into a different composition.

**Speech to Subtitles**
- Only the **trimmed / stretched / remapped part** of the layer is recognized — a short clip from a long file takes seconds.
- **Split** a subtitle in two at the cursor and **Merge** it with the next one right in the review editor; the time is divided by the real word timings.

**New tool**
- **Twixtor FPS** (Keys tab): sets Twixtor's *Input: Frame Rate* from each selected layer's source frame rate.

**Reliability and security**
- Python packages are installed from hash-locked files; downloads are HTTPS-only; update links are checked.
- Faster Time Remap matching for subtitles, safer layer lookup after reordering, clearer status messages.

## Key Features

### Panel Settings

- **Language:** choose **Auto**, **Русский** or **English** in **⚙**. Auto follows the After Effects interface language. Buttons, hints, statuses and After Effects messages are translated; tool names stay in English.
- The **Audio** tab (formerly Speech2Subs) holds Speech to Subtitles and Vocal Remover. Main actions are highlighted; status lines appear only while a task runs or reports a result, with a real percentage bar when progress is known.
- Vocal Remover's Output Module preset is under **Advanced**; the preset list is read from After Effects only when Advanced is opened.
- Use **⚙** in the small header to show or hide individual tools. Empty tabs hide automatically. **Show all tools** restores them.
- Click the arrow beside **Null** to expand or collapse its options. Hiding options keeps their current values; active options are indicated beside the name.
- Tool visibility and the Null expanded/collapsed state are saved locally. Speech to Subtitles uses a compact two-button row.
- Panel updates reuse cached controls and skip unchanged tab states. Overlapping marker-source requests share one scan; **↻** still refreshes the list manually.
- **Favorites:** Click **☆** on any tool card (or beside tools in Settings), then use **☆ / ★** in the header to show only your favorites. The filter and favorites survive panel reloads; **Show all tools** also clears the filter.
- Null options, Motion Tile size, solid color/size, keyframe step, precompose options/naming and audio output choice are saved locally. **Reset tool parameters** restores their defaults without deleting favorites. Solid sizes now remain set after creation; clear them to use composition dimensions.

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

- **Remap Keys:** Redistribute selected keyframes using a configurable frame step. A property is skipped (with a message) if the new spacing would overwrite keyframes that are not selected.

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
- If the precomposition layer is moved, scaled, rotated, parented, 3D or has a different size, a **"<name> Transform"** null with the same (animated) transform is created and the extracted layers are parented to it, so nothing shifts. Expressions that reference layers by index are remapped correctly.
- Precompositions with **Time Remap** or **Time Stretch** are skipped with an explanation. Opacity, effects, masks, blending mode and track matte of the precomposition layer cannot be transferred; Fast Tools lists them after extraction.
- **Unique Dup:** Duplicate selected layers together with independent copies of their nested compositions.

### Speech2Subs

- **Create from selected layer:** Transcribe the first selected file-based audio layer, review the text, then create subtitle layers.
- **Timing follows the layer:** subtitles are placed where the speech plays in the composition, taking the layer's start time, trimming, **Time Stretch** (including reverse) and **Time Remap** into account. Speech outside the visible part of the layer is skipped and counted in the status line.
- **Readable cues:** long Whisper segments are split using word timestamps — up to 2 lines × 42 characters and about 6 seconds per subtitle, preferring sentence ends, commas and pauses.
- **Split / Merge:** in the review editor place the cursor and choose **Split** to turn one subtitle into two (without a cursor it splits in the middle), or **Merge with next** to join two. Recognized speech is divided by the real word timings; an imported SRT by text length.
- **Only the heard part:** if the layer is trimmed, stretched or time-remapped, only that part of the source (plus 1 s around it) is recognized — a short clip from a 24-minute file takes seconds.
- **Language and model:** choose the language (or **Auto**) and the Whisper model — **base** (fast), **small** (default), **medium**, **turbo** (most accurate, slow on CPU). Larger models download more data once. The `FASTTOOLS_WHISPER_LANGUAGE` environment override still works when the language is set to Auto.
- **Cancel** stops installation, download or recognition at any time.
- The SRT is saved next to the source as `name_subs.srt`; an existing file is never overwritten (`name_subs_2.srt`, …).
- First use automatically installs a private Python 3.11, `openai-whisper==20250625`, CPU PyTorch and FFmpeg, then downloads the selected model (small ≈ 484 MB). Models already cached by earlier versions in `~/.cache/whisper` are reused; new models go to `%LOCALAPPDATA%\FastTools\Speech\python-whisper\models`. No manual Python/pip setup or command window; an NVIDIA GPU is not required.
- Audio/video is read from the original source file using Whisper's FFmpeg preprocessing, so audio effects on the layer are not heard by recognition.
- After the initial setup, transcription works offline. The automatic transcription runtime is currently Windows-only.
- **Import SRT:** Import an existing UTF-8 SRT file without running speech recognition.
- **Review subtitles:** Both paths open an editor before creating layers. Use the arrows or line number to navigate, edit text, then choose **Create layers**. Timing and layer order are preserved; the original SRT is not overwritten. Cancel creates no layers. Import is pinned to the original composition even if you switch compositions while reviewing.
- **Style:** by default subtitles are white Arial, centered at 85% height, with the font size scaled to the composition height. Enable **Use selected text layer as style**, select a styled text layer in the composition and click **Create layers**: every subtitle duplicates it, keeping font, size, colors, stroke, position, animators, effects and layer styles. The style layer itself is not changed.
- **Check spelling · RU / EN:** Offline Russian/English dictionary check for the current line. Select an unknown word, then a suggestion to replace only that occurrence, or **Remember** it in your personal dictionary. No automatic corrections, server, API key or extra installation. Dictionaries load in a background worker on demand and unload when the editor closes.
- Spelling does not validate grammar, names, slang or transcription meaning. English uses the bundled US dictionary. Preview supports up to 10,000 entries / 8 MB SRT; spelling checks up to 4,000 characters per line and shows up to 50 unknown occurrences per pass. Text editing/creation supports up to 20,000 characters per line.

### Vocal Remover

- Select **Vocals + Instrumental**, **Vocals**, or **Instrumental**, select one timeline layer, and click **Separate**. The Output Module preset (below) is under **Advanced**.
- **Preset:** Choose any installed After Effects **Output Module** template, including your own audio presets. The choice is remembered; **↻** refreshes the list after you add or edit a template. **Auto audio** selects a suitable local template automatically.
- To create an audio preset, open `Edit > Templates > Output Module`, choose **New**, set the format to **WAV** or **AIFF** with **Audio Output** enabled, and save it. Then refresh and select it in Fast Tools. Explicitly selected presets keep their format and audio settings; temporary output goes to the Fast Tools job folder and post-render actions are disabled.
- Audio is rendered from the visible part of any selected AV layer, including a precomposition. Layer timing, stretch, remapping, audio effects, and nested precomposition audio are included in the temporary render.
- The separated WAV files are imported into the original composition at the same timeline position (the footage goes to the **FastTools Audio** project folder) and are also saved in `Documents/FastTools Audio`. If the original composition was deleted meanwhile, nothing is imported into another one; the files stay in that folder.
- Python packages are installed from hash-locked files in `runtime/`, so every installation gets exactly the tested versions.
- On the first run, Fast Tools automatically installs a private Python runtime, the CPU audio-separation engine, FFmpeg, and the selected UVR model. No manual Python or `pip` setup and no command window are required.
- **Quality:** **Maximum** (default) uses the BS-Roformer model — clearly cleaner vocals and instrumentals. With an NVIDIA GPU it runs on the graphics card (a separate GPU engine of about 2.5 GB is installed once); without one it runs on the CPU and takes roughly twice the song length. If the GPU engine cannot be installed or used, Fast Tools falls back to the CPU automatically. **Fast** uses the previous MDX-Net model on the CPU: a few seconds per song, lower quality.
- The first run requires an Internet connection and takes longer (the Maximum model is 610 MB); later runs reuse the local installation and model.
- **Fast path:** a plain footage layer (no Time Remap/Stretch, no audio effects, unchanged Audio Levels, no looping) is read directly from its source file — no temporary render, much faster, and the undo history stays intact. This also works through plain precomps when only one clip is heard in the selected range.
- **Precomps:** a plain precomp (no Time Remap/Stretch or audio effects on the layer) is rendered by itself over just the used range; other layers are rendered from a copy of the comp where only that layer is heard. Video output is switched off for the temporary render, so AE renders sound only.
- Preparation and cleanup use separate undo groups, closed before and after rendering. The imported tracks have their own undo group. AE may reset earlier undo history when rendering.
- **Cancel** stops installation, model download or separation (not the After Effects render itself).
- Speech2Subs and Vocal Remover share one private Python, uv and package cache in `%LOCALAPPDATA%\FastTools\Runtime`, so PyTorch is downloaded only once. Only one of them can run at a time. Temporary job folders older than one day are cleaned automatically.

---

## Installation

1. Close After Effects.
2. Copy the `FastTools` folder to:
   - **Windows:** `C:\Program Files (x86)\Common Files\Adobe\CEP\extensions\`
   - **macOS:** `/Library/Application Support/Adobe/CEP/extensions/`
3. Start After Effects and open `Window > Extensions > Fast Tools`. In newer versions, use `Window > Extensions (Legacy) > Fast Tools`.
4. Enable **Allow Scripts to Write Files and Access Network** in `Preferences > Scripting & Expressions`. Speech2Subs and Vocal Remover need this permission for first-run installation and file operations.

When updating, replace the complete old `FastTools` folder. Do not mix files from different versions.

**Requirements:** After Effects 2019 (16.0) or newer. Speech2Subs recognition and Vocal Remover install their engine automatically on **Windows only**; on macOS the other tools, **Import SRT** and the subtitle editor work, but automatic recognition and separation are not available yet.

**Report Problem** automatically attaches the Fast Tools, After Effects and OS versions. Screenshots up to 5 MB.

---

## RU

## Что нового в 1.2.1 (по сравнению с 1.2.0)

**Внешний вид**
- Новый компактный интерфейс в стиле Apple: графитовые поверхности, один фиолетовый акцент, сегментированные вкладки, переключатели как в iOS.
- Новый логотип. Переключатель **RU / EN** прямо в шапке.
- **☆ на карточке каждого инструмента** — избранное без захода в настройки. Окно настроек и окно проверки субтитров оформлены в том же стиле.

**Vocal Remover**
- **Максимальное качество** на модели BS-Roformer (заметно чище вокал и минус); режим **Быстро** — прежняя модель MDX.
- **Ускорение на видеокарте NVIDIA** (примерно в 17 раз быстрее процессора); без неё — автоматически на процессоре.
- Звук читается **прямо сквозь прекомпы**, если в отрезке звучит один клип; иначе прекомп рендерится сам, только на используемом куске и **только звук** (без кадров видео).
- Исправлено: клипы короче 2,5 с, беззвучный рендер и непонятная ошибка «output was not created».
- Дорожки кладутся в папку проекта **FastTools Audio** и никогда не попадают в другую композицию.

**Speech to Subtitles**
- Распознаётся только **обрезанная / растянутая / с Time Remap часть** слоя — короткий кусок длинного файла занимает секунды.
- Кнопки **«Разделить»** (субтитр на два по курсору) и **«Объединить со следующим»** прямо в окне проверки; время делится по реальным таймингам слов.

**Новый инструмент**
- **Twixtor FPS** (вкладка «Ключи»): записывает в Twixtor *Input: Frame Rate* FPS исходника каждого выбранного слоя.

**Надёжность и безопасность**
- Пакеты Python ставятся из файлов с зафиксированными хэшами, загрузки только по HTTPS, ссылки обновления проверяются.
- Быстрее сопоставление Time Remap для субтитров, безопаснее поиск слоя после перестановки, понятнее статусы.

## Основные функции

### Настройки панели

- **Язык:** в **⚙** выберите **Auto**, **Русский** или **English**. Auto следует языку интерфейса After Effects. Переводятся кнопки, подсказки, статусы и сообщения After Effects; названия инструментов остаются на английском.
- Вкладка **Аудио** (бывшая Speech2Subs) содержит распознавание речи и Vocal Remover. Главные действия выделены цветом; строка статуса появляется только во время работы и для результата, при известном прогрессе полоса показывает реальный процент.
- Пресет Output Module для Vocal Remover спрятан в **Дополнительно**; список пресетов читается из After Effects только при открытии этого блока.
- Нажмите **⚙** в маленьком заголовке, чтобы скрыть или показать отдельные инструменты. Пустые вкладки скрываются автоматически. **Show all tools** возвращает все инструменты.
- Стрелка рядом с **Null** раскрывает или сворачивает его настройки. Сворачивание сохраняет текущие значения; включённые опции отмечены рядом с названием.
- Видимость инструментов и состояние раскрытия Null запоминаются локально. Кнопки Speech to Subtitles расположены компактно в одну строку.
- Панель использует кэш элементов и не обновляет неизменившееся состояние вкладок. Одновременные запросы источников маркеров объединяются в один; **↻** по-прежнему обновляет список вручную.
- **Избранное:** Нажмите **☆** на карточке инструмента (или рядом с ним в настройках), затем нажмите **☆ / ★** в шапке, чтобы оставить только избранные. Список и фильтр запоминаются; **Show all tools** также выключает фильтр.
- Параметры Null, размер Motion Tile, цвет/размер Solid, шаг ключей, настройки/названия прекомпозиций и выбор выходной аудиодорожки сохраняются локально. **Reset tool parameters** возвращает их значения по умолчанию, не удаляя избранное. Размеры Solid теперь не сбрасываются после создания; очистите поля, чтобы использовать размер композиции.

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

- **Remap Keys:** Перераспределение выбранных ключей с заданным шагом в кадрах. Если новый шаг перезапишет невыделенные ключи, свойство пропускается с предупреждением.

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
- Если прекомп-слой сдвинут, масштабирован, повёрнут, привязан к родителю, трёхмерный или отличается по размеру, создаётся нулл **«<имя> Transform»** с той же (в том числе анимированной) трансформацией, и извлечённые слои привязываются к нему — ничего не смещается. Ссылки на слои по индексу в выражениях пересчитываются правильно.
- Прекомпозиции с **Time Remap** или **Time Stretch** пропускаются с объяснением. Opacity, эффекты, маски, режим наложения и трек-матт прекомп-слоя перенести нельзя — Fast Tools перечислит их после извлечения.
- **Unique Dup:** Дублирование выбранных слоёв вместе с независимыми копиями вложенных композиций.

### Speech2Subs

- **Create from selected layer:** Распознаёт первый выбранный аудиослой с файловым источником и создаёт слои субтитров.
- **Тайминг по слою:** субтитры встают туда, где речь звучит в композиции, с учётом начала слоя, обрезки, **Time Stretch** (включая реверс) и **Time Remap**. Речь вне видимой части слоя пропускается, их число показывается в статусе.
- **Читаемые реплики:** длинные сегменты Whisper делятся по таймингам слов — до 2 строк × 42 символа и около 6 секунд на субтитр, с разрывом по концу предложения, запятым и паузам.
- **Разделить / Объединить:** в окне проверки поставьте курсор и нажмите **«Разделить»** — из одного субтитра получится два (без курсора делится посередине); **«Объединить со следующим»** склеивает два в один. Распознанная речь делится по реальным таймингам слов, импортированный SRT — пропорционально длине текста.
- **Только слышимая часть:** если слой обрезан, растянут или с Time Remap, распознаётся только эта часть исходника (плюс 1 с вокруг) — короткий кусок 24-минутного файла занимает секунды.
- **Язык и модель:** выберите язык (или **Auto**) и модель — **base** (быстро), **small** (по умолчанию), **medium**, **turbo** (точнее всего, на CPU медленно). Большие модели один раз скачивают больше данных. Переменная `FASTTOOLS_WHISPER_LANGUAGE` работает, если выбран язык Auto.
- **Cancel** в любой момент останавливает установку, загрузку или распознавание.
- SRT сохраняется рядом с исходником как `имя_subs.srt`; существующий файл никогда не перезаписывается (`имя_subs_2.srt`, …).
- При первом запуске автоматически устанавливаются отдельный Python 3.11, `openai-whisper==20250625`, CPU PyTorch и FFmpeg, затем скачивается выбранная модель (small ≈ 484 МБ). Модели, уже скачанные прежними версиями в `~/.cache/whisper`, используются повторно; новые сохраняются в `%LOCALAPPDATA%\FastTools\Speech\python-whisper\models`. Ручная установка Python/pip и командная строка не нужны; NVIDIA не обязательна.
- Whisper читает исходный аудио/видеофайл через FFmpeg, поэтому аудиоэффекты слоя на распознавание не влияют.
- После первой установки распознавание работает офлайн. Автоматическое распознавание сейчас рассчитано на Windows.
- **Import SRT:** Импорт готового UTF-8 SRT без запуска распознавания речи.
- **Review subtitles:** После распознавания или выбора SRT открывается редактор. Переключайте строки стрелками или номером, правьте текст и нажимайте **Create layers**. Тайминги и порядок слоёв сохраняются, исходный SRT не перезаписывается. Отмена не создаёт слоёв. Импорт привязан к исходной композиции, даже если во время редактирования переключиться на другую.
- **Стиль:** по умолчанию субтитры — белый Arial по центру на 85% высоты, размер шрифта подстраивается под высоту композиции. Включите **Use selected text layer as style**, выделите оформленный текстовый слой в композиции и нажмите **Create layers**: каждый субтитр дублирует его со шрифтом, размером, цветами, обводкой, позицией, аниматорами, эффектами и стилями слоя. Сам слой-образец не меняется.
- **Check spelling · RU / EN:** Локальная проверка текущей строки по русскому/английскому словарю. Выберите неизвестное слово и вариант исправления — заменится только это вхождение. **Remember** добавляет слово в личный словарь. Нет автоматических замен, сервера, API-ключа и отдельной установки. Словари загружаются по необходимости в фоновом worker и выгружаются при закрытии редактора.
- Проверка не гарантирует правильность грамматики, имён, сленга или смысла распознанной речи. Английский словарь — американский. Предпросмотр: до 10 000 записей / 8 МБ SRT; орфография: до 4 000 символов в строке и до 50 неизвестных вхождений за проход; редактирование/создание: до 20 000 символов в строке.

### Vocal Remover

- Выберите **Vocals + Instrumental**, **Vocals** или **Instrumental**, выделите один слой на таймлайне и нажмите **Separate**.
- **Preset:** Выберите установленный в After Effects пресет **Output Module**, включая свои пресеты звука. Выбор запоминается; кнопка **↻** обновляет список после добавления или изменения пресета. **Auto audio** автоматически выбирает подходящий локальный пресет.
- Чтобы создать пресет звука, откройте `Edit > Templates > Output Module`, нажмите **New**, выберите формат **WAV** или **AIFF**, включите **Audio Output** и сохраните пресет. Затем обновите список в Fast Tools и выберите его. У выбранного вручную пресета сохраняются формат и настройки аудио; временный файл пишется в папку задания Fast Tools, действия после рендера отключаются.
- Звук рендерится с видимого участка любого выделенного AV-слоя, в том числе прекомпозиции. Во временный рендер попадают тайминг слоя, Stretch, Time Remap, аудиопереключатели и звук из вложенной прекомпозиции.
- Полученные WAV-файлы импортируются в исходную композицию с тем же началом на таймлайне (футаж кладётся в папку проекта **FastTools Audio**) и дополнительно сохраняются в `Документы/FastTools Audio`. Если исходную композицию успели удалить, в другую ничего не импортируется — файлы остаются в этой папке.
- Пакеты Python ставятся из файлов в `runtime/` с зафиксированными хэшами, поэтому каждая установка получает ровно проверенные версии.
- При первом запуске Fast Tools автоматически устанавливает отдельный Python, CPU-движок разделения, FFmpeg и модель UVR. Вручную устанавливать Python или `pip` не нужно, окно командной строки не появляется.
- **Качество:** **Максимум** (по умолчанию) — модель BS-Roformer, заметно чище вокал и минус. С видеокартой NVIDIA обработка идёт на ней (один раз ставится отдельный GPU-движок около 2,5 ГБ); без неё — на процессоре, примерно вдвое дольше длины песни. Если GPU-движок не удаётся установить или запустить, Fast Tools сам переключается на процессор. **Быстро** — прежняя модель MDX-Net на процессоре: несколько секунд на песню, качество ниже.
- Для первого запуска нужен интернет и больше времени (модель «Максимум» — 610 МБ); дальше используется уже установленный движок и модель.
- **Быстрый путь:** обычный слой футажа (без Time Remap/Stretch, без аудиоэффектов, с неизменёнными Audio Levels, без зацикливания) читается прямо из исходного файла — без временного рендера, гораздо быстрее, история Undo не сбрасывается. Это работает и сквозь простые прекомпы, если в выбранном отрезке звучит только один клип.
- **Прекомпы:** простой прекомп (без Time Remap/Stretch и аудиоэффектов на слое) рендерится сам по себе и только на используемом отрезке; остальные слои рендерятся из копии композиции, где слышен только этот слой. Видео во временном рендере выключается — AE считает только звук.
- Подготовка и очистка используют отдельные группы Undo, закрытые до и после рендера. Импорт дорожек имеет свою группу отмены. Во время рендера сам AE может сбросить предыдущую историю Undo.
- **Cancel** останавливает установку, загрузку модели или разделение (но не сам рендер After Effects).
- Speech2Subs и Vocal Remover используют общий Python, uv и кэш пакетов в `%LOCALAPPDATA%\FastTools\Runtime`, поэтому PyTorch скачивается один раз. Одновременно может работать только один из них. Временные папки заданий старше суток удаляются автоматически.

---

## Установка

1. Закройте After Effects.
2. Скопируйте папку `FastTools` в:
   - **Windows:** `C:\Program Files (x86)\Common Files\Adobe\CEP\extensions\`
   - **macOS:** `/Library/Application Support/Adobe/CEP/extensions/`
3. Запустите After Effects и откройте `Window > Extensions > Fast Tools`. В новых версиях используйте `Window > Extensions (Legacy) > Fast Tools`.
4. Включите **Allow Scripts to Write Files and Access Network** в `Preferences > Scripting & Expressions`. Это разрешение требуется Speech2Subs и Vocal Remover для первой установки и работы с файлами.

При обновлении полностью заменяйте старую папку `FastTools`. Не смешивайте файлы разных версий.

**Требования:** After Effects 2019 (16.0) или новее. Автоматическая установка движка для распознавания речи и Vocal Remover работает **только на Windows**; на macOS доступны остальные инструменты, **Import SRT** и редактор субтитров, но автоматическое распознавание и разделение пока нет.

**Report Problem** автоматически прикладывает версии Fast Tools, After Effects и ОС. Скриншоты — до 5 МБ.
