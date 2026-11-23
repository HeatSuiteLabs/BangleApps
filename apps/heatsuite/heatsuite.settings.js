(function (back) {

    var modHS = require('HSModule');
    var settingsJSON = "heatsuite.settings.json";
    var studyTasksJSON = "heatsuite.tasks.json";
    var storage = require('Storage');
    var definition;
    var settings;
    var BP_SERVICE_UUID = "1810";
    var BP_DATE_TIME_UUID = "2A08";
    var pairingFilters = {
        bloodPressure: [{ namePrefix: "A&D_UA-651BLE_" }, { namePrefix: "UA-1200BLE_" }],
        coreTemperature: [{ namePrefix: "BLEThermistorPod" }]
    };

    function log() {
        if (!settings.DEBUG && !settings.SAVE_DEBUG) return;
        var parts = [];
        for (var i = 0; i < arguments.length; i++) parts.push(String(arguments[i]));
        if (modHS.log) {
            modHS.log(parts.join(" "));
        } else {
            console.log(parts.join(" "));
        }
    }

    function safeStringify(value) {
        try {
            return JSON.stringify(value);
        } catch (e) {
            return String(value);
        }
    }

    function byteToHex(value) {
        var out = (value & 0xFF).toString(16);
        return out.length < 2 ? "0" + out : out;
    }

    function bufferToHex(buffer) {
        if (!buffer) return "";
        var arr = new Uint8Array(buffer);
        var bytes = [];
        for (var i = 0; i < arr.length; i++) bytes.push(byteToHex(arr[i]));
        return bytes.join(" ");
    }

    function getSecurityStatus(device) {
        if (!device || !device.getSecurityStatus) return {};
        try {
            return device.getSecurityStatus() || {};
        } catch (e) {
            log("[BP Pair] Security status failed", e);
            return {};
        }
    }

    function logSecurityStatus(label, device) {
        log(label, safeStringify(getSecurityStatus(device)));
    }

    function logScanDevice(type, device) {
        log("[Scan]", type, "id=" + device.id, "name=" + (device.name || ""), "rssi=" + device.rssi,
            "services=" + safeStringify(device.services || []),
            device.data ? "payload=" + bufferToHex(device.data) : "");
    }

    function buildDateTimePayload(date) {
        var arr = new Uint8Array(7);
        var v = new DataView(arr.buffer);
        v.setUint16(0, date.getFullYear(), true);
        v.setUint8(2, date.getMonth() + 1);
        v.setUint8(3, date.getDate());
        v.setUint8(4, date.getHours());
        v.setUint8(5, date.getMinutes());
        v.setUint8(6, date.getSeconds());
        return arr;
    }

    function trySyncBPDeviceTime(device) {
        return device.getPrimaryService(BP_SERVICE_UUID).then(function (service) {
            return service.getCharacteristic(BP_DATE_TIME_UUID);
        }).then(function (characteristic) {
            return characteristic.writeValue(buildDateTimePayload(new Date())).then(function () {
                log("[BP Pair] Time sync complete");
                return true;
            });
        }).catch(function (e) {
            log("[BP Pair] Time sync skipped", e);
            return false;
        });
    }

    function readObject(file) {
        var value = storage.readJSON(file, true);
        return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    }

    function readDefinition() {
        var d = readObject("heatsuite.settingsdef.json");
        if (d.schemaVersion !== 1 || !d.fields || typeof d.fields !== "object" || Array.isArray(d.fields) ||
            !d.groups || typeof d.groups !== "object" || Array.isArray(d.groups)) return;
        if (!["main", "recorders", "gps", "highAcc", "debug"].every(function (key) {
            return d.groups[key] && typeof d.groups[key].title === "string";
        })) return;
        var valid = Object.keys(d.fields).every(function (key) {
            var f = d.fields[key];
            if (!f || ["boolean", "integer", "array", "string"].indexOf(f.type) < 0) return false;
            if (!f.watch) return true;
            if (!d.groups[f.watch.group] || typeof f.watch.label !== "string" || !f.watch.label ||
                typeof f.watch.order !== "number" || !isFinite(f.watch.order)) return false;
            if (f.type === "boolean") return typeof f.default === "boolean";
            if (f.type === "integer") return [f.default, f.min, f.max, f.step].every(function (value) {
                return typeof value === "number" && isFinite(value) && Math.floor(value) === value;
            }) && f.min <= f.default && f.default <= f.max && f.step > 0 && (f.default - f.min) % f.step === 0;
            return f.type === "array" && Array.isArray(f.default) && Array.isArray(f.choices) &&
                f.choices.every(function (choice) { return choice && typeof choice.value === "string" && typeof choice.label === "string"; });
        });
        return valid ? d : undefined;
    }

    function writeSettings(key, value) {
        var values = {};
        values[key] = value;
        writeSettingsBatch(values, true);
    }

    // Pairing batches retain their existing explicit BLE restore sequence.
    function writeSettingsBatch(values, notifyWidget) {
        var saved = readObject(settingsJSON);
        Object.keys(values).forEach(function (key) {
            if (values[key] === undefined) delete saved[key];
            else saved[key] = values[key];
        });
        storage.writeJSON(settingsJSON, saved);
        settings = readSettings();
        if (notifyWidget && global.WIDGETS && global.WIDGETS.heatsuite) global.WIDGETS.heatsuite.changed();
    }

    function fieldValue(field, value) {
        if (field.type === "boolean") {
            if (value === "true") return true;
            if (value === "false") return false;
            return typeof value === "boolean" ? value : field.default;
        }
        if (field.type === "integer") {
            var number = typeof value === "string" && value.trim() ? Number(value) : value;
            return typeof number === "number" && isFinite(number) && Math.floor(number) === number &&
                number >= field.min && number <= field.max && (number - field.min) % field.step === 0 ? number : field.default;
        }
        if (field.type === "array") return Array.isArray(value) ? value.slice() : field.default.slice();
        return value === undefined ? field.default : value;
    }

    function visible(condition) {
        return !condition || Object.keys(condition).every(function (key) { return settings[key] === condition[key]; });
    }

    function addFields(menu, group) {
        if (!definition) return;
        Object.keys(definition.fields).filter(function (key) {
            var f = definition.fields[key];
            return f.watch && f.watch.group === group && visible(f.visibleWhen);
        }).sort(function (a, b) {
            return definition.fields[a].watch.order - definition.fields[b].watch.order;
        }).forEach(function (key) {
            var field = definition.fields[key];
            if (field.type === "array") {
                field.choices.forEach(function (choice) {
                    menu[choice.label] = {
                        value: settings[key].indexOf(choice.value) >= 0,
                        onchange: function (enabled) {
                            if (typeof enabled !== "boolean") return;
                            // Read fresh values; preserve unrecognized future recorder entries.
                            var current = readSettings()[key].filter(function (value) { return value !== choice.value; });
                            if (enabled) current.push(choice.value);
                            writeSettings(key, current);
                        }
                    };
                });
                return;
            }
            var entry = {
                value: settings[key],
                onchange: function (value) {
                    // Menu callbacks must not store invalid types/ranges.
                    if ((field.type === "boolean" && typeof value !== "boolean") ||
                        (field.type === "integer" && (typeof value !== "number" || fieldValue(field, value) !== value))) return;
                    writeSettings(key, value);
                    var affectsVisibility = Object.keys(definition.fields).some(function (other) {
                        var c = definition.fields[other].visibleWhen;
                        return c && c[key] !== undefined;
                    });
                    if (affectsVisibility) E.showMenu(group === "main" ? mainMenuSettings() : fieldMenu(group));
                }
            };
            if (field.type === "integer") {
                entry.min = field.min; entry.max = field.max; entry.step = field.step;
            }
            menu[field.watch.label] = entry;
        });
    }

    function fieldMenu(group) {
        settings = readSettings();
        var menu = { '< Back': function () { E.showMenu(mainMenuSettings()); } };
        menu[''] = { title: definition.groups[group].title };
        addFields(menu, group);
        return menu;
    }

    function getWidget() {
        return global.WIDGETS && WIDGETS["heatsuite"];
    }

    function stopBLEDevices() {
        var widget = getWidget();
        if (widget && widget.stopBLEDevices) return Promise.resolve(widget.stopBLEDevices());
        return Promise.resolve();
    }

    function startBLEDevices() {
        var widget = getWidget();
        if (widget && widget.startBLEDevices) return Promise.resolve(widget.startBLEDevices());
        return Promise.resolve();
    }

    function disconnectDevice(device) {
        if (!device || device.connected === false || !device.disconnect) return Promise.resolve();
        try {
            return Promise.resolve(device.disconnect()).catch(function (e) {
                log("[BLE] Disconnect failed", e);
            });
        } catch (e) {
            log("[BLE] Disconnect failed", e);
            return Promise.resolve();
        }
    }

    function readSettings() {
        var out = Object.assign({}, readObject("heatsuite.default.json"));
        if (definition) Object.keys(definition.fields).forEach(function (key) {
            var f = definition.fields[key];
            if (f.default !== undefined) out[key] = f.default;
        });
        Object.assign(out, readObject(settingsJSON));
        if (definition) Object.keys(definition.fields).forEach(function (key) {
            var f = definition.fields[key];
            if (f.watch) out[key] = fieldValue(f, out[key]);
        });
        out.StudyTasks = storage.readJSON(studyTasksJSON, true);
        if (!Array.isArray(out.StudyTasks)) out.StudyTasks = [];
        return out;
    }

    /*---- PAIRING FUNCTIONS FOR DEVICES ----*/
    function BPPair(id, name) {
        var device;
        var pairedName;
        var disconnected = false;
        function attachDisconnectHandler() {
            if (!device || !device.device) return;
            device.device.on('gattserverdisconnected', function (reason) {
                disconnected = true;
                device.connected = false;
                log("[BP Pair] Disconnected", reason);
            });
        }
        function requireConnected() {
            if (disconnected || !device || device.connected === false) {
                throw new Error("BP disconnected");
            }
        }
        function isBonded() {
            var security = getSecurityStatus(device);
            return !!(security && security.bonded);
        }
        function connect() {
            log("[BP Pair] Connect start", id, name || "");
            return NRF.connect(id).then(function (d) {
                device = d;
                attachDisconnectHandler();
                log("[BP Pair] Connected", id);
                logSecurityStatus("[BP Pair] Security after connect", device);
                return new Promise(resolve => setTimeout(resolve, 2000));
            });
        }
        function savePairing() {
            var values = { "bt_bloodPressure_id": id };
            pairedName = name || device.name || (device.device && device.device.name);
            values.bt_bloodPressure_name = pairedName || "";
            writeSettingsBatch(values);
            log("[BP Pair] Saved device id", id, pairedName || "");
        }
        function restoreBLEAndShowMenu(message, title, isError) {
            return startBLEDevices().catch(function (e) {
                log("[BLE] Restore failed", e);
                if (!isError) {
                    message = message + "\nBLE restore failed: " + e;
                    title = title || "BP Device";
                }
            }).then(function () {
                if (isError) {
                    return E.showAlert(message, title).then(function () { E.showMenu(deviceSettings()); });
                }
                return E.showPrompt(message, { title: title, buttons: { "OK": true } }).then(function () { E.showMenu(deviceSettings()); });
            });
        }
        E.showMessage(`Pairing with\n${id}`, "Pair BP");
        return connect().then(function () {
            requireConnected();
            logSecurityStatus("[BP Pair] Security after settle", device);
            if (isBonded()) {
                log("[BP Pair] Already bonded");
                return true;
            } else if (device.startBonding) {
                log("[BP Pair] Start bonding");
                return device.startBonding().then(function (result) {
                    log("[BP Pair] Bonding resolved", result);
                    return result;
                });
            }
            throw new Error("Bonding is unavailable");
        }).then(function () {
            requireConnected();
            logSecurityStatus("[BP Pair] Security after bonding", device);
            if (!isBonded()) throw new Error("Pairing incomplete. Put cuff in pairing mode and try again.");
        }).then(function () {
            requireConnected();
            pairedName = name || device.name || (device.device && device.device.name) || "";
            if (pairedName.indexOf("UA-1200BLE_") === 0) {
                // Clock sync is performed on the next standalone measurement connection.
                // Use a normal disconnect: the custom request left the cuff unresponsive.
                log("[BP Pair] UA1200 using normal disconnect");
                return;
            }
            return trySyncBPDeviceTime(device);
        }).then(function () {
            requireConnected();
            return disconnectDevice(device);
        }).then(function () {
            savePairing();
            return restoreBLEAndShowMenu("Paired!", "BP Device", false);
        }).catch(function (e) {
            log("[BP Pair] Error", e);
            return disconnectDevice(device).then(function () {
                return restoreBLEAndShowMenu("Error! " + e, "BP Device", true);
            });
        });
    }
    function PairTcore(id) {
        E.showMessage(`Pairing /n ${id}`, "Bluetooth");
        var gatt;
        NRF.connect(id).then(function (g) {
            gatt = g;
            console.log("connected!!!");
            //  return gatt.startBonding();
            //}).then(function() {
            console.log("bonded", gatt.getSecurityStatus());
            writeSettings("bt_coreTemperature_id", id);
            E.showAlert("Paired!").then(function () { startBLEDevices().then(function () { E.showMenu(deviceSettings()); }); });
            log("Device ID paired, Done!");
            return gatt.disconnect();
        }).catch(function (e) {
            log("ERROR: " + e);
            E.showAlert("error! " + e).then(function () { startBLEDevices().then(function () { E.showMenu(deviceSettings()); }); });
        });
    }

    function deviceSettings() {
        var menu = { '< Back': function () { E.showMenu(mainMenuSettings()); } };
        menu[''] = { 'title': 'Devices' };
        settings.StudyTasks.forEach(task => {
            if (!modHS.requiresPairing(task.id)) return;
            let key = task.id; // Adjust based on how you identify tasks
            let id = "bt_" + key + "_id";
            if (settings[id] !== undefined) {
                menu["Clear " + key] = function () {
                    E.showPrompt("Clear " + key + " device?").then((r) => {
                        if (r) {
                            writeSettings("bt_" + key + "_id", undefined);
                            writeSettings("bt_" + key + "_name", undefined);
                        }
                        E.showMenu(mainMenuSettings());
                    });
                };
            } else {
                menu["Pair " + key] = () => createMenuFromScan(key);
            }
        });
        return menu;
    }

    function mainMenuSettings() {
        settings = readSettings();
        var menu = { '': { title: 'Main' }, '< Back': back };
        if (definition) {
            menu.Recorders = function () { E.showMenu(fieldMenu("recorders")); };
            menu.GPS = function () { E.showMenu(fieldMenu("gps")); };
            if (visible(definition.groups.highAcc.visibleWhen)) {
                menu['High Acc'] = function () { E.showMenu(fieldMenu("highAcc")); };
            }
            addFields(menu, "main");
            menu.Debug = function () { E.showMenu(fieldMenu("debug")); };
        } else {
            menu['Settings unavailable'] = function () {
                E.showAlert("Reinstall HeatSuite to restore its settings definition.", "Settings")
                    .then(function () { E.showMenu(mainMenuSettings()); });
            };
        }
        menu.Devices = function () { settings = readSettings(); E.showMenu(deviceSettings()); };
        menu.Language = function () { E.showMenu(languageMenu()); };
        menu.Maintenance = function () { E.showMenu(maintenanceMenu()); };
        return menu;
    }

    function maintenanceMenu() {
        return {
            '': { title: 'Maintenance' },
            '< Back': function () { E.showMenu(mainMenuSettings()); },
            'Restart BLE': function () {
                E.showPrompt("Restart Bluetooth?").then(function (confirmed) {
                    if (confirmed) { NRF.disconnect(); NRF.restart(); }
                    E.showMenu(maintenanceMenu());
                });
            },
            'Clear Cache': function () {
                E.showPrompt("Clear Cache?").then(function (confirmed) {
                    if (confirmed) storage.writeJSON("heatsuite.cache.json", {});
                    E.showMenu(maintenanceMenu());
                });
            },
            'Clear Study ID': function () {
                E.showPrompt("Clear study ID (includes ignored)?").then(function (confirmed) {
                    if (confirmed) writeSettingsBatch({studyID: undefined, studyIDIgnore: []}, true);
                    E.showMenu(maintenanceMenu());
                });
            }
        };
    }

    function languageMenu() {
        var menu = { '< Back': function () { E.showMenu(mainMenuSettings()); } };
        menu[''] = { 'title': 'Language' };
        var storage = require('Storage');
        var languageNames = {};
        var internationalLanguages = [];
        var hasIntlFont = typeof Graphics !== "undefined" && Graphics.prototype.setFontIntl !== undefined;
        var languages = [];
        // International packs can be installed independently of a survey.
        storage.list(/^heatsuite\.lang\.[a-z]{2}_[A-Z]{2}\.json$/).forEach(function (file) {
            var dictionary = readObject(file);
            if (typeof dictionary["language.name"] !== "string" || !dictionary["language.name"].trim() ||
                (dictionary["language.requiresIntl"] !== undefined && typeof dictionary["language.requiresIntl"] !== "boolean")) return;
            var code = file.slice("heatsuite.lang.".length, -".json".length);
            if (typeof dictionary["language.name"] === "string" && dictionary["language.name"].trim()) {
                languageNames[code] = dictionary["language.name"];
            }
            if (dictionary["language.requiresIntl"] !== true) languages.push(code);
            else {
                internationalLanguages.push(code);
                if (hasIntlFont) languages.push(code + "_INTL");
            }
        });
        var allowed = storage.readJSON(definition ? definition.languagesFile : "heatsuite.languages.json", true);
        if (definition && !Array.isArray(allowed)) {
            languages = [];
            menu['Languages unavailable'] = function () {
                E.showAlert("Reinstall HeatSuite to restore its language list.", "Languages")
                    .then(function () { E.showMenu(mainMenuSettings()); });
            };
        }
        else if (Array.isArray(allowed)) languages = languages.filter(function (code) {
            return allowed.indexOf(code.replace(/_INTL$/, "")) >= 0;
        });
        if (languages.indexOf("en_GB") < 0) {
            languages = [];
            menu['Language files missing'] = function () {
                E.showAlert("Reinstall HeatSuite to restore its language files.", "Languages")
                    .then(function () { E.showMenu(mainMenuSettings()); });
            };
        }
        // The catalogue limits interface packs, not survey translations. Keep
        // survey-only locales selectable with the translator's English fallback.
        if (languages.indexOf("en_GB") >= 0) {
            var survey = readObject("heatsuite.survey.json");
            var supported = survey.supported;
            var codes = Array.isArray(supported) ? supported :
                (supported && typeof supported === "object" ? Object.keys(supported) : []);
            codes.forEach(function (code) {
                if (typeof code !== "string" || !/^[a-z]{2}_[A-Z]{2}(_INTL)?$/.test(code)) return;
                var base = code.replace(/_INTL$/, "");
                // Also recognise dictionary metadata when a survey omits _INTL.
                if (internationalLanguages.indexOf(base) >= 0) code = base + "_INTL";
                if (/_INTL$/.test(code) && !hasIntlFont) return;
                if (languages.indexOf(code) < 0) languages.push(code);
                var name = !Array.isArray(supported) && supported[code];
                if (!name && !Array.isArray(supported)) name = supported[base];
                if (!languageNames[base] && typeof name === "string" && name.trim()) {
                    languageNames[base] = name;
                }
            });
        }
        var current = readObject(settingsJSON).lang || require("locale").name || "en_GB";
        menu.Current = { value: current };
        languages.sort().forEach(function (key) {
            var label = languageNames[key.replace(/_INTL$/, "")] || key;
            if (menu[label] !== undefined) label += " (" + key + ")";
            menu[label] = function () {
                E.showPrompt("Set " + label + "?").then(function (confirmed) {
                    if (confirmed) writeSettings('lang', key);
                    E.showMenu(mainMenuSettings());
                });
            };
        });
        return menu;
    }

    function createMenuFromScan(type) {
        E.showMenu();
        E.showMessage("Scanning for 4 seconds");
        var submenu_scan = {
            '< Back': function () { startBLEDevices(); E.showMenu(deviceSettings()); }
        };
        function startScan() {
            // Match supported devices by name, including UA1200 pairing advertisements
            // that do not include the standard blood-pressure service.
            var filters = pairingFilters[type];
            NRF.findDevices(function (devices) {
                submenu_scan[''] = { title: `Scan (${devices.length} found)` };
                if (devices.length === 0) {
                    E.showAlert("No " + type + " devices found")
                        .then(() => { startBLEDevices(); E.showMenu(deviceSettings()); });
                    return;
                } else {
                    devices.forEach((d) => {
                        logScanDevice(type, d);
                        var shown = (d.name || d.id.substr(0, 17));
                        submenu_scan[shown] = function () {
                            E.showPrompt("Set " + shown + "?").then((r) => {
                                if (r) {
                                    switch (type) {
                                        case "bloodPressure":
                                            BPPair(d.id, d.name);
                                            break;
                                        case "coreTemperature":
                                            PairTcore(d.id);
                                            break;
                                        default:
                                            startBLEDevices();
                                            E.showMenu(deviceSettings());
                                            break;
                                    }
                                } else {
                                    startBLEDevices();
                                    E.showMenu(deviceSettings());
                                }
                            });
                        };
                    });
                }
                E.showMenu(submenu_scan);
            }, { timeout: 4000, active: true, filters: filters });
        }
        stopBLEDevices().then(function () {
            startScan();
        }).catch(function (e) {
            log("[BLE preflight] failed before settings scan", e);
            startBLEDevices().catch(function (restoreError) {
                log("[BLE] Restore after scan preflight failed", restoreError);
            }).then(function () {
                return E.showAlert("Bluetooth stop failed: " + e, "Scan Error");
            })
                .then(function () { E.showMenu(deviceSettings()); });
        });
    }
    
    // Espruino does not hoist function declarations: initialize after all helpers.
    definition = readDefinition();
    settings = readSettings();
    E.showMenu(mainMenuSettings());
})
