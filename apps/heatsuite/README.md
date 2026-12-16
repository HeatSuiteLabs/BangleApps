***NOTE***: Requires firmware +2.26

# HeatSuite Watch Application

This is the HeatSuite Watch Application which allows for seemless integration into the HeatSuite platform ([read the docs](https://heatsuitelabs.github.io/HeatSuiteDocs/) and our [research](#research-using-heatsuite)). You may use this watch application independent of the full(er) HeatSuite platform.  

## What is HeatSuite?

HeatSuite is a comprehensive all in one solution for researchers to monitor the physiological, behavioural, and perceptual responses of individuals and their personal environmental exposure. Learn more on the details of the HeatSuite platform by [reading the docs](https://heatsuitelabs.github.io/HeatSuiteDocs/).

## Why do we need this?

Consumer and research-based wearables have largely determined what researchers can measure in the field, and/or have proprietary postprocessing embedded into the hardware/software stack which limits transparency and transferrability of data collected. HeatSuite challenges this one-sided relationship, offering a solution for researchers who desire access and awareness of how and what data they are collecting from *their* participants.

## Watch Specific Features

This is a list of current features available when using the HeatSuite Watch Application:

+ Per minute averaging and/or sum of onboard watch sensor data (Heart rate, barometer temperature and pressure, accelerometer, battery)
+ High temporal resolution accelerometer logging (x,y,z per second)
+ Can connect external bluetooth devices for added physiological monitoring (e.g. Bluetooth Heart Rate, CORE Sensor) - more being added
+ Connect and store data from other devices including:
    + Blood Pressure Monitor (A&D Medical UA651-BLE and UA1200BLE)
    + Oral Temperature using custom dongle - Contact [Nicholas Ravanelli, PhD](emailto:nick.ravanelli@gmail.com)
    + Body Mass Scale (Xiaomi Composition Scale 2)
+ Collect perceptions and behaviour using ecological momentary assessments with onboard questionnaires
+ Mictruition frequency and color analysis for index of hydration status
+ Create study schedules for participants to receive programmatic nudges daily, specific to each task
+ Programmatic GPS monitoring, with adaptive power switching for battery optimization
+ Fall Detection and bluetooth broadcasting (beta)

## Supported Blood Pressure Cuffs

- [A&D Medical UA651BLE](https://medical.andonline.com/product/connected-blood-pressure-monitor-bluetooth/)
- [A&D Medical UA1200BLE](https://medical.andonline.com/product/ultraconnect-premium-wireless-blood-pressure-monitor-ua-1200ble/)

## I just installed HeatSuite and I see a bunch of options. What do they mean?

HeatSuite uses a default studyTasks.json - visible and fully editable in the `Tasks` tab when installing HeatSuite on the watch. You can customize this to your liking by following the instructions [in the docs](https://heatsuitelabs.github.io/HeatSuiteDocs/watchapp/watchapp-tasks/). Some specific details are provided in this readme.

In the Tasks editor, add an optional `dow` array alongside `tod` in a task's `heatsuite.tasks.json` entry. For example, `"tod": [900, 1500]` and `"dow": [1, 3, 5]` schedule the task at 09:00 and 15:00 on Mondays, Wednesdays, and Fridays in the watch's local time. Use numbers from `0` (Sunday) through `6` (Saturday). Omit `dow` to allow every day, or use `"dow": []` to disable scheduling for the task. The day filter applies when the widget queues a scheduled task. The task remains available from the app's task list.

## What do the button colors mean?

![HeatSuite Main Application](heatsuite_layout.png)

The colors of each of the buttons provide the user some feedback:

+ <font color="green">Green</font> Means the task has been completed recently, or the user can press the button to navigate to or do a task.*
+  <font color="red">Red</font> means that the task can't be completed yet because another step needs to be done. This example shows that the external devices have yet to be paired with the watch.
+ <font color="yellow">Yellow</font> means you are scheduled to do this task. 

_*Note: If the task requires a bluetooth device, the app will scan for the device and automatically handle the task once found._

## What does `Searching...` at the bottom of the HeatSuite app layout mean?

The `Searching...` text at the bottom of the screen shows that the watch is searching for devices that it may need to connect to via Bluetooth. This text will change when a device is found, and the appropriate handling of the task will ensue. As Bluetooth scanning drains the battery, the HeatSuite App will timeout after 3 minutes and revert back to the clock. 

_Note: This will only show when a bluetooth device is associated with a task._

## Why does swiping right open the HeatSuite App?

The objective of HeatSuite was to make data collection in the field easier for participants. By default, swiping right when the HeatSuite widget is visible will open the app. This can be toggled off in the app settings.

## Can I request or add a feature? 

Certainly!! To help ensure that the release on BangleApps is always functional and works with the other devices within the HeatSuite ecosystem, please make any feature requests or code updates to the forked version within the [HeatSuiteLabs repository](https://github.com/HeatSuiteLabs/BangleApps). That is our testing bed before we push to the official Bangle Apps git.

## Watch accelerometer data

The current interation of the HeatSuite application provides the option to average the accelerometer `x,y,z` every second or as needed (known as High Temporal Resolution Accelerometer Logging), and/or magnitude per minute. Magnitude is calculated in the Espruino firmware as:

``` 
sqrt(x^2 + y^2 + z^2)
```

To transform this to [Euclidean norm minus one (ENMO)](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0061691) format:

```
ENMO = acc_avg - 1
```
Where `acc_avg` is the average acceleration magnitude per minute, available in the CSV file. While this may be satisfactory for offline long term monitoring (+2 weeks), it is recommended to use per second `mag` data. 

Previous research has demonstrated strong agreement between the onboard accelerometer of the Bangle.js2 and a research grade ActiGraph GT9X;

Van Laerhoven, K., Hoelzemann, A., Pahmeier, I. et al. Validation of an open-source ambulatory assessment system in support of replicable activity studies. *Ger J Exerc Sport Res* 52, 262–272 (2022). https://doi.org/10.1007/s12662-022-00813-2

## Applications/modules that HeatSuite integrates:

* [BTHRM](https://banglejs.com/apps/#bthrm)
* [coretemp](https://banglejs.com/apps/#coretemp)
* [gpssetup](https://banglejs.com/apps/#gpssetup)
* [recorder](https://banglejs.com/apps/#recorder) (modified in HeatSuite code to incorporate per minute averaging)

## Watch interface translations

The 5STS, oral temperature, blood pressure, body mass, urine and survey interface
messages use `HSModule.t(key, params)`. English text is stored in
`heatsuite.lang.en_GB.json`. Survey questions and response options continue to use
the survey JSON's existing translations.

The helper loads dictionaries on its first use and caches them until the module
is reloaded. It selects `settings.lang`, then `require("locale").name`, then
`en_GB`. Missing files or keys fall back to English; unknown keys display the key.
Placeholders such as `{seconds}` are replaced using the supplied parameters.

### Installing and selecting languages

All interface dictionaries are installed by default. In the installer's **Settings**
tab, choose the **Default language** and optionally enable **Install international
fonts (~2 MB)**. This boolean is defined as `installIntlFonts` in
`settings-definition.json`, defaults to `false`, and is saved locally in
`heatsuite.settings.json`. The default language is saved as `lang` and also
controls survey language. The former `languagePacks` selection is ignored.

The installer shows every available language, disabling dictionaries marked
`"language.requiresIntl": true` until the font option is enabled. Disabling it
resets an international default language to English. Only enabling this option
requests the `fontall` dependency; installed dictionaries alone do not request it.
Survey translations do not automatically request fonts; enable the option for
deployments that use international survey text.
Turning the option off does not uninstall fonts that may be used by other apps.

The watch's Language menu combines installed dictionaries listed in
`heatsuite.languages.json` with the survey's `supported` languages, without duplicates.
Survey-only languages such as `fr_CA` remain selectable and use English interface
fallback when no dictionary exists. Labels prefer dictionary names, then survey
names, then locale codes. International languages are selectable only when font
support is loaded, including fonts installed by another app. Survey `supported`
may be an object of locale names or an array of locale codes.

Simplified Chinese uses `zh_CN_INTL` in settings and survey keys;
the dictionary filename is `heatsuite.lang.zh_CN.json` because the translator
removes the `_INTL` suffix for file lookup. International interface font rendering
on task screens is not yet implemented; selecting the pack and installing fonts
does not yet make Chinese text render correctly on those screens. Survey questions
and answers retain their existing international font support.

### Adding a translation

1. Copy `heatsuite.lang.en_GB.json` to `heatsuite.lang.<locale>.json` in this
   directory, for example `heatsuite.lang.fr_FR.json` for French.
2. Translate text values while preserving keys and placeholders such as
   `{seconds}`, `{count}` and `{error}`. Placeholders can move within a sentence.
   Set `"language.name"` to the menu label, for example `"French (France)"`.
   For international fonts, add `"language.requiresIntl": true`; omit `_INTL`
   from the filename. The installer assigns the `_INTL` selection code.
3. Add the locale code to `languages.json`, for example `"fr_FR"`. Keep codes
   without `_INTL` in this list, matching the dictionary filenames. Each time the
   installer Settings page loads, it reads the list and dictionaries to build
   its language options. Add the dictionary to `metadata.json`'s `storage` list
   so every installation includes it. The App Loader removes these installed
   dictionary files when the app is uninstalled.
4. Open the installer, enable international fonts if needed, select the default,
   and upload. Keep non-ASCII dictionary values encoded as JSON Unicode escapes,
   as in the existing Chinese file. Reopen task screens to check wording,
   wrapping and fit. Survey questions and answers must be translated separately.

## Icons

HeatSuite uses icons from [Flaticon.com](https://www.flaticon.com) & [Freepik.com](https://www.freepik.com)

## Research Using HeatSuite

A full list of peer-reviewed research and conference preceedings using HeatSuite can be found [here](https://heatsuitelabs.github.io/HeatSuiteDocs/research/)

## To Do

* Graphical User Interface for EMA and Task Development

## Creator

[Nicholas Ravanelli, PhD](https://github.com/nravanelli)


### Settings menu definition

`settings-definition.json` version 1 supplies the watch menu's defaults, types, bounds,
choices and conditional fields. `default.json` mirrors its declared defaults for existing
runtime readers. Keep them consistent when changing the definition. The current managed
profile scope is only `notifications`; pairing, language and maintenance remain local.
Loader and dashboard adapters to this definition are separate follow-up work.

Install the complete app metadata package when updating the menu: it includes
`heatsuite.settingsdef.json` and `heatsuite.languages.json` on the watch. Missing or
unsupported definitions leave scalar editing unavailable rather than guessing rules.
Devices, language selection and explicit maintenance actions remain accessible.
