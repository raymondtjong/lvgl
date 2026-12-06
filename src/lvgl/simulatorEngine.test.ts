import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addCalendarEvent,
  addCustomTodoTask,
  addInventoryItem,
  adjustInventoryStock,
  applySmartHomeScene,
  applyVirtualKey,
  buildTelemetryJsonPayload,
  captureFaceAngle,
  completeFaceEnrollment,
  countCapturedAngles,
  createInitialTelemetry,
  dispatchRobotAction,
  evaluateFaceDistance,
  FACE_NAME_MAX_LEN,
  filterCalendarEvents,
  formatElapsedClock,
  formatSleepDuration,
  getSleepQualityLabel,
  PASSWORD_LOCKOUT_MS,
  removeEnrolledFace,
  removeInventoryItem,
  setSmartHomeDimmer,
  SYSTEM_POWER_PASSWORD,
  toggleAllSystemsPower,
  toggleHandSimMode,
  toggleSmartHomeDevice,
  toggleSystemService,
  toggleTodoTaskDone,
  validateEnrollName,
  verifySystemPowerPassword,
} from './simulatorEngine';

test('evaluateFaceDistance gives accurate proximity guidance (too_close / ideal / too_far)', () => {
  assert.equal(evaluateFaceDistance(0.42).status, 'too_close');
  assert.match(evaluateFaceDistance(0.42).instruction, /Mundur/);

  assert.equal(evaluateFaceDistance(0.86).status, 'ideal');
  assert.match(evaluateFaceDistance(0.86).instruction, /pas/i);

  assert.equal(evaluateFaceDistance(1.65).status, 'too_far');
  assert.match(evaluateFaceDistance(1.65).instruction, /Mendekat/);
});

test('validateEnrollName rejects short and duplicate names', () => {
  assert.equal(validateEnrollName('A').valid, false);
  assert.equal(validateEnrollName('raymond', [{ name: 'Raymond', samples: 6 }]).valid, false);
  const ok = validateEnrollName('  Opa  ', [{ name: 'Raymond', samples: 6 }]);
  assert.equal(ok.valid, true);
  assert.equal(ok.trimmedName, 'Opa');
});

test('3-angle face capture updates progress and rolls into enrolled_faces sample count', () => {
  let t = createInitialTelemetry();
  t = captureFaceAngle(t, 'front');
  t = captureFaceAngle(t, 'left');
  t = captureFaceAngle(t, 'right');
  assert.equal(countCapturedAngles(t.face_angles), 3);

  const saved = completeFaceEnrollment(t, 'Opa');
  const opaEntry = saved.enrolled_faces.find((f) => f.name === 'Opa');
  assert.ok(opaEntry);
  assert.equal(opaEntry.samples, 3);
  assert.equal(countCapturedAngles(saved.face_angles), 0);

  const afterDel = removeEnrolledFace(saved, 'Opa');
  assert.equal(afterDel.enrolled_faces.length, 1);
});

test('applyVirtualKey handles typing, backspace, space, clear, and maxLength', () => {
  let s = '';
  s = applyVirtualKey(s, 'O');
  s = applyVirtualKey(s, 'p');
  s = applyVirtualKey(s, 'a');
  assert.equal(s, 'Opa');
  assert.equal(applyVirtualKey(s, 'BACKSPACE'), 'Op');
  assert.equal(applyVirtualKey('A'.repeat(FACE_NAME_MAX_LEN), 'B', FACE_NAME_MAX_LEN).length, FACE_NAME_MAX_LEN);
});

test('power telemetry tracks battery temp and 3 step-downs (19V Jetson, 5V Sensor, 24V DDSM115)', () => {
  const init = createInitialTelemetry();
  assert.equal(init.battery_temp_c, 31.4);
  assert.equal(init.stepdowns.length, 3);
  assert.equal(init.stepdowns[0].id, 'jetson_19v');
  assert.equal(init.stepdowns[1].id, 'sensor_5v');
  assert.equal(init.stepdowns[2].id, 'ddsm_24v');

  const payload = JSON.parse(buildTelemetryJsonPayload(init));
  assert.equal(payload.power.battery_temp_c, 31.4);
  assert.equal(payload.power.stepdowns.length, 3);
  assert.equal(payload.power.stepdowns[0].watt_w, 35.2);
});

test('custom to-do tasks can be added via typed input and toggled done', () => {
  let t = createInitialTelemetry();
  const initialLen = t.todo_tasks.length;
  t = addCustomTodoTask(t, 'Bawakan teh hangat ke ruang tamu');
  assert.equal(t.todo_tasks.length, initialLen + 1);
  assert.equal(t.cur_task, 'Bawakan teh hangat ke ruang tamu');
  assert.equal(t.todo_tasks[0].done, false);

  t = toggleTodoTaskDone(t, t.todo_tasks[0].id);
  assert.equal(t.todo_tasks[0].done, true);
});

test('Home Assistant smart-home controls, dimmers, scenes, and MQ gas alert work accurately', () => {
  let t = createInitialTelemetry();
  const acBefore = t.ha_devices.find((d) => d.id === 'ac_tamu')?.on;
  t = toggleSmartHomeDevice(t, 'ac_tamu');
  assert.equal(t.ha_devices.find((d) => d.id === 'ac_tamu')?.on, !acBefore);

  t = setSmartHomeDimmer(t, 'fan_pct', 85);
  t = setSmartHomeDimmer(t, 'lamp_pct', 40);
  assert.equal(t.ha_dimmers.fan_pct, 85);
  assert.equal(t.ha_dimmers.lamp_pct, 40);

  t = applySmartHomeScene(t, 'all_lights_off');
  assert.ok(t.ha_devices.filter((d) => d.type === 'light').every((d) => d.on === false));
  assert.equal(t.ha_dimmers.lamp_pct, 0);

  t = applySmartHomeScene(t, 'toggle_gas_test');
  assert.equal(t.ha_sensors.gas_leak_alert, true);
  assert.ok(t.ha_sensors.gas_mq_ppm >= 500);
});

test('Sleep Quality duration, live elapsed clock, and quality labels format cleanly', () => {
  const init = createInitialTelemetry();
  assert.equal(formatSleepDuration(init.sleep_duration_min), '7j 20m');
  assert.equal(formatElapsedClock(3665), '01:01:05');
  assert.equal(getSleepQualityLabel(88), 'Sangat Baik');
  assert.equal(getSleepQualityLabel(72), 'Baik');
  assert.equal(init.sleep_stages.length, 8);
});

test('Warehouse inventory supports adding items with photo + location, stock adjust, and deletion', () => {
  let t = createInitialTelemetry();
  const startLen = t.inventory_items.length;
  t = addInventoryItem(t, 'Obat Tetes Mata', 'Lemari Obat · Rak 2', 3, true);
  assert.equal(t.inventory_items.length, startLen + 1);
  assert.equal(t.inventory_items[0].name, 'Obat Tetes Mata');
  assert.equal(t.inventory_items[0].location, 'Lemari Obat · Rak 2');
  assert.equal(t.inventory_items[0].photo_captured, true);

  const newId = t.inventory_items[0].id;
  t = adjustInventoryStock(t, newId, 2);
  assert.equal(t.inventory_items[0].stock, 5);
  t = adjustInventoryStock(t, newId, -10);
  assert.equal(t.inventory_items[0].stock, 0);

  t = removeInventoryItem(t, newId);
  assert.equal(t.inventory_items.length, startLen);
});

test('individual system service toggle and master power toggle update systemd and RAM', () => {
  const init = createInitialTelemetry();
  const noVision = toggleSystemService(init, 'xlong-vision');
  assert.equal(noVision.svc_vis, false);
  assert.ok(noVision.ram_avail > init.ram_avail);

  const allOff = toggleAllSystemsPower(init, false);
  assert.ok(allOff.systemd.every((s) => s.active === false));
  assert.equal(allOff.svc_wake, false);

  const allOn = toggleAllSystemsPower(allOff, true);
  assert.ok(allOn.systemd.every((s) => s.active === true));
});

test('verifySystemPowerPassword enforces 25desember2026 and 1-minute lockout after 3 wrong attempts', () => {
  const t0 = 1_000_000;
  let guard = { failedAttempts: 0, lockUntilMs: 0 };

  const r1 = verifySystemPowerPassword('salah1', guard, t0);
  assert.equal(r1.allowed, false);
  assert.equal(r1.locked, false);
  assert.equal(r1.nextGuard.failedAttempts, 1);
  guard = r1.nextGuard;

  const r2 = verifySystemPowerPassword('salah2', guard, t0 + 1000);
  assert.equal(r2.allowed, false);
  assert.equal(r2.locked, false);
  assert.equal(r2.nextGuard.failedAttempts, 2);
  guard = r2.nextGuard;

  const r3 = verifySystemPowerPassword('salah3', guard, t0 + 2000);
  assert.equal(r3.allowed, false);
  assert.equal(r3.locked, true);
  assert.equal(r3.remainingSec, 60);
  guard = r3.nextGuard;

  const duringLock = verifySystemPowerPassword(SYSTEM_POWER_PASSWORD, guard, t0 + 20_000);
  assert.equal(duringLock.allowed, false);
  assert.equal(duringLock.locked, true);
  assert.ok(duringLock.remainingSec > 35 && duringLock.remainingSec <= 42);

  const afterLock = verifySystemPowerPassword(
    SYSTEM_POWER_PASSWORD,
    guard,
    t0 + 2000 + PASSWORD_LOCKOUT_MS + 100
  );
  assert.equal(afterLock.allowed, true);
  assert.equal(afterLock.locked, false);
  assert.equal(afterLock.nextGuard.failedAttempts, 0);
});

test('toggleHandSimMode, calendar filter/add, and dispatchRobotAction work cleanly', () => {
  const init = createInitialTelemetry();
  const eco = toggleHandSimMode(init);
  assert.equal(eco.hand_sim_mode, true);
  assert.equal(eco.ram_avail, 9.5);

  const googleOnly = filterCalendarEvents(init.calendar_events, 'google');
  assert.ok(googleOnly.every((e) => e.source === 'google'));
  const added = addCalendarEvent(init, 'Minum Vitamin C', 'local');
  assert.equal(added.calendar_events[0].title, 'Minum Vitamin C');

  const moved = dispatchRobotAction(init, 'ruang_b');
  assert.equal(moved.cur_task, 'Navigasi ke Ruang B');
});

test('generateFullFirmwareCode and generateJetsonJsonContract pass all LVGL v8.3 & ESP32-S3 hardware audits', async () => {
  const { generateFullFirmwareCode, generateJetsonJsonContract, generateLvConfCode, DEFAULT_FIRMWARE_CONFIG } =
    await import('./firmwareTemplate');

  const ino = generateFullFirmwareCode(DEFAULT_FIRMWARE_CONFIG);
  const inoCode = ino.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

  // 1. Critical compile & safety checks
  assert.doesNotMatch(inoCode, /LV_SYMBOL_PULSE/, 'LV_SYMBOL_PULSE does not exist in LVGL v8.3');
  assert.match(inoCode, /LV_SYMBOL_CHARGE/);
  assert.match(inoCode, /#if !LV_TICK_CUSTOM/);
  assert.match(inoCode, /lv_tick_inc\(/);
  assert.match(inoCode, /#include <esp_heap_caps\.h>/);
  assert.match(inoCode, /heap_caps_malloc\(SCREEN_W \* 20 \* sizeof\(lv_color_t\), MALLOC_CAP_INTERNAL \| MALLOC_CAP_8BIT\)/);
  assert.match(inoCode, /ps_malloc\(SCREEN_W \* 40 \* sizeof\(lv_color_t\)\)/);
  assert.match(inoCode, /if \(!buf1\)/);
  assert.match(inoCode, /ARDUINOJSON_VERSION_MAJOR < 7/);
  assert.match(inoCode, /volatile bool g_wifi_reconnect_req = false/);
  const wifiSaveFnCode = inoCode.slice(
    inoCode.indexOf('trigger_wifi_save_from_ui'),
    inoCode.indexOf('trigger_power_pwd_check')
  );
  assert.doesNotMatch(
    wifiSaveFnCode,
    /WiFi\.disconnect|WiFi\.begin/,
    'WiFi reconnect must happen on Core 0 inside net_worker, never in Core 1 UI callback'
  );
  // Ensure g_bright_mode is declared BEFORE set_toggle_btn_style
  assert.ok(
    inoCode.indexOf('static bool g_bright_mode = false;') < inoCode.indexOf('set_toggle_btn_style'),
    'g_bright_mode must be declared before set_toggle_btn_style for valid C++ compilation'
  );
  // Ensure every lv_obj_set_pos() call has exactly 3 top-level arguments (obj, x, y)
  let posIdx = 0;
  let posCount = 0;
  while ((posIdx = inoCode.indexOf('lv_obj_set_pos(', posIdx)) !== -1) {
    let depth = 0;
    let commas = 0;
    let i = posIdx + 'lv_obj_set_pos('.length;
    for (; i < inoCode.length; i++) {
      const ch = inoCode[i];
      if (ch === '(') depth++;
      else if (ch === ')') {
        if (depth === 0) break;
        depth--;
      } else if (ch === ',' && depth === 0) {
        commas++;
      }
    }
    assert.equal(commas + 1, 3, `Invalid lv_obj_set_pos args: ${inoCode.slice(posIdx, i + 1)}`);
    posCount++;
    posIdx = i + 1;
  }
  assert.ok(posCount > 20, 'Expected lv_obj_set_pos calls');
  // Ensure zero negative y coordinates in bento_label/bento_btn/lv_obj_set_pos (except intentional page keyboard shift)
  assert.doesNotMatch(inoCode, /bento_(?:label|btn|subbox|card)\([^;]+,\s*-\d+/);

  // 2. Logic & UX fixes
  assert.match(inoCode, /xQueueCreate\(8, sizeof\(PendingPost\)\)/);
  assert.match(inoCode, /xQueueSend\(g_post_queue/);
  assert.match(inoCode, /xQueueReceive\(g_post_queue/);
  assert.match(inoCode, /queue_post_json/);
  assert.match(inoCode, /serializeJson\(/);
  assert.match(inoCode, /lv_obj_set_y\(pages\[5\], -148\)/);
  assert.doesNotMatch(inoCode, /lv_indev_set_group/);
  assert.match(ino, /if \(ta == g_ta_inv_name && g_ta_inv_loc\)/);
  assert.match(ino, /if \(ta == g_ta_wifi_ssid && g_ta_wifi_pass\)/);
  assert.match(ino, /trigger_inventory_photo_from_ui/);
  assert.match(inoCode, /#define MAX_THEME_CARDS\s+80/);
  assert.match(inoCode, /#define MAX_THEME_LABELS\s+180/);
  assert.match(inoCode, /#define MAX_THEME_BTNS\s+80/);
  assert.match(inoCode, /#define MAX_THEME_INPUTS\s+24/);
  assert.match(inoCode, /#define MAX_THEME_ARCS\s+12/);
  assert.match(ino, /g_theme_cards\[/);
  assert.match(ino, /g_theme_labels\[/);
  assert.match(ino, /g_theme_inputs\[/);
  assert.match(ino, /lv_label_set_text\(lbl_ram_mode, s\.hand_sim_mode/);
  assert.match(ino, /T\.systemd\[i\]\.active = !T\.systemd\[i\]\.active/);
  assert.doesNotMatch(
    ino.slice(ino.indexOf('trigger_add_calendar_from_ui'), ino.indexOf('trigger_owner_nick_from_ui')),
    /2026-12-04/,
    'Calendar add payload must not hardcode date'
  );

  // 3. Waveshare 7" hardware, anti-flicker, lv_conf.h & Tesla/BYD 8-page UI checks
  assert.match(ino, /#define LV_COLOR_DEPTH 16/);
  assert.match(ino, /#define LV_SPRINTF_CUSTOM 1/);
  assert.match(ino, /#define LV_MEM_CUSTOM 1/);
  assert.match(ino, /Arduino_GFX 1\.4\.x/);
  assert.match(inoCode, /#if !LV_SPRINTF_CUSTOM && !LV_SPRINTF_USE_FLOAT/);
  assert.match(inoCode, /#if !LV_MEM_CUSTOM && \(LV_MEM_SIZE < \(96U \* 1024U\)\)/);
  assert.match(inoCode, /14000000/);
  assert.doesNotMatch(inoCode, /16000000/);
  assert.match(inoCode, /hp\.setTimeout\(1500\)/);
  assert.match(inoCode, /http\.useHTTP10\(true\)/);
  assert.match(inoCode, /lv_obj_clear_flag\(b, LV_OBJ_FLAG_CLICK_FOCUSABLE\)/);
  assert.match(inoCode, /lv_obj_add_state\(ta, LV_STATE_FOCUSED\)/);
  assert.match(inoCode, /g_hdr_mask = lv_obj_create\(lv_layer_top\(\)\)/);
  assert.match(inoCode, /slam_vp = bento_subbox\(/);
  assert.match(inoCode, /g_theme_subs\[i\]/);
  assert.match(inoCode, /g_theme_arcs\[i\]/);
  assert.match(inoCode, /if \(lbl_face_dist_box\) lv_obj_set_style_border_color\(lbl_face_dist_box/);
  assert.match(inoCode, /if \(wh_chart\)/);
  assert.match(inoCode, /WiFi\.setSleep\(false\)/);
  assert.match(inoCode, /WiFi\.setAutoReconnect\(false\)/);
  assert.match(inoCode, /has_valid_ssid && \(millis\(\) - last_reconn > 15000\)/);
  assert.match(inoCode, /\[WIFI\] Terhubung! IP:/);
  assert.match(inoCode, /static int\s+prev_hdr_state\s*=\s*-1/);
  assert.match(inoCode, /switch \(cur_page\)/);
  assert.match(inoCode, /if \(!is_online\)/);
  assert.match(inoCode, /T\.cal_lines\[i\]\[0\] = '\\0'/);
  assert.match(inoCode, /Tidak ada deteksi/);
  assert.match(inoCode, /Belum ada wajah terdaftar/);
  assert.match(inoCode, /hold_active\(g_svc_hold_until\[i\]\)/);
  assert.match(inoCode, /hold_active\(g_eco_ram_hold_until\)/);
  assert.match(inoCode, /#include <Preferences\.h>/);
  assert.match(inoCode, /load_config_from_nvs\(\)/);
  assert.match(inoCode, /save_wifi_to_nvs\(/);
  assert.match(inoCode, /save_owner_nick_to_nvs\(/);
  assert.match(inoCode, /s\.systemd\[3\]\.active/);
  assert.match(inoCode, /s\.systemd\[5\]\.active/);
  assert.match(inoCode, /lbl_sys_ram\s*=\s*bento_label\([^;]+, 0, 50/);
  assert.match(inoCode, /lbl_sys_thermals\s*=\s*bento_label\([^;]+, 0, 70/);
  assert.match(inoCode, /btn_ram_mode\s*=\s*bento_btn\([^;]+, 0, 114/);
  assert.doesNotMatch(inoCode, /25desember2026/, 'Power password must NOT be hardcoded in ESP32 firmware');
  assert.doesNotMatch(inoCode, /serialized\(String\(/, 'Do not wrap temporary String in ArduinoJson v7 serialized()');
  assert.match(inoCode, /roundf\(dist_m \* 100\.0f\) \/ 100\.0f/);
  assert.match(inoCode, /static bool g_kb_hiding = false/);
  assert.match(inoCode, /static Telemetry s;/);
  assert.match(inoCode, /ch422g_write\(uint8_t addr, uint8_t val\)/);
  assert.match(inoCode, /#define CH422G_ADDR_MODE 0x24/);
  assert.match(inoCode, /0, 8, 4, 8,\s+0, 16, 4, 16,\s+1, 14000000/);
  assert.match(inoCode, /lv_timer_create\(animate_slam_3d, 180, nullptr\)/);
  assert.match(inoCode, /case 6:/);
  assert.match(inoCode, /vTaskDelay\(pdMS_TO_TICKS\(1000\)\)/);
  assert.match(inoCode, /ch422g_write\(CH422G_ADDR_OUT, 0x14\)/);
  assert.match(inoCode, /ch422g_write\(CH422G_ADDR_OUT, 0x1C\)/);
  assert.match(inoCode, /ch422g_write\(CH422G_ADDR_OUT, 0x1E\)/);
  assert.doesNotMatch(inoCode, /0x2C|0x2E/);
  assert.match(inoCode, /xSemaphoreTake\(mtx, pdMS_TO_TICKS\(100\)\)/);
  assert.match(inoCode, /xTaskCreatePinnedToCore\(net_worker, "net_worker", 16384/);
  // Restored rich standalone demo fields
  assert.match(inoCode, /\bram_shared_mb\b/);
  assert.match(inoCode, /\bdelta_mv\b/);
  assert.match(inoCode, /\bruntime_h\b/);
  assert.match(inoCode, /\bnxt_task\b/);
  assert.match(inoCode, /therm_cells\[16\]/);
  assert.match(inoCode, /p2_yolo_box/);
  assert.match(inoCode, /lbl_cal_row\[5\]/);
  assert.match(inoCode, /btn_svc\[5\]/);
  assert.match(inoCode, /LV_LABEL_LONG_WRAP/);
  assert.match(inoCode, /T\.power_auth_code\s*=\s*code/);
  assert.match(ino, /TJpg_Decoder/);
  assert.doesNotMatch(ino, /apakah sudah oke/i);

  // Core feature markers
  assert.match(ino, /pages\[8\]/);
  assert.match(ino, /60000/);
  assert.match(ino, /19V Jetson Orin/);
  assert.match(ino, /5V Sensor Bus/);
  assert.match(ino, /24V DDSM115/);
  assert.match(ino, /g_ta_custom_task/);
  assert.match(ino, /g_ta_inv_name/);
  assert.match(ino, /apply_lvgl_theme/);
  assert.match(ino, /\/api\/home_assistant\/device/);
  assert.match(ino, /\/api\/inventory\/add/);
  assert.match(ino, /\/api\/system\/power/);
  assert.match(ino, /\/api\/service\/toggle/);

  const contract = generateJetsonJsonContract(DEFAULT_FIRMWARE_CONFIG);
  assert.match(contract, /battery_temp_c/);
  assert.match(contract, /jetson_19v/);
  assert.match(contract, /home_assistant/);
  assert.match(contract, /inventory/);
  assert.match(contract, /theme_mode/);
  assert.match(contract, /\/api\/system\/power/);
  assert.match(contract, /\/api\/service\/toggle/);

  const lvConf = generateLvConfCode();
  assert.match(lvConf, /#if 1/);
  assert.match(lvConf, /#define LV_COLOR_DEPTH 16/);
  assert.match(lvConf, /#define LV_MEM_CUSTOM 1/);
  assert.match(lvConf, /#define LV_SPRINTF_CUSTOM 1/);
  assert.match(lvConf, /#define LV_TICK_CUSTOM 1/);
  assert.match(lvConf, /#define LV_FONT_MONTSERRAT_28 1/);
});

test('ESP-IDF v5.5.6 + LVGL v9.6.0 deliverables (partitions.csv, sdkconfig.defaults, main.c) pass strict C & hardware audits', async () => {
  const { DEFAULT_FIRMWARE_CONFIG } = await import('./firmwareTemplate');
  const { generatePartitionsCsv, generateSdkconfigDefaults, generateEspIdfMainC } = await import('./espIdfTemplate');

  // 1. partitions.csv checks
  const partCsv = generatePartitionsCsv();
  assert.match(partCsv, /nvs,\s+data,\s+nvs,\s+0x9000,\s+0x6000,/);
  assert.match(partCsv, /phy_init,\s+data,\s+phy,\s+0xf000,\s+0x1000,/);
  assert.match(partCsv, /factory,\s+app,\s+factory,\s+0x10000,\s+0x400000,/);

  // 2. sdkconfig.defaults checks (zero deprecated LVGL v8 Kconfig symbols)
  const sdk = generateSdkconfigDefaults();
  assert.match(sdk, /CONFIG_IDF_TARGET="esp32s3"/);
  assert.match(sdk, /CONFIG_ESPTOOLPY_FLASHMODE_QIO=y/);
  assert.match(sdk, /CONFIG_ESPTOOLPY_FLASHSIZE_16MB=y/);
  assert.match(sdk, /CONFIG_SPIRAM_MODE_OCT=y/);
  assert.match(sdk, /CONFIG_SPIRAM_SPEED_80M=y/);
  assert.match(sdk, /CONFIG_SPIRAM_FETCH_INSTRUCTIONS=y/);
  assert.match(sdk, /CONFIG_SPIRAM_RODATA=y/);
  assert.match(sdk, /CONFIG_SPIRAM_MALLOC_ALWAYSINTERNAL=4096/);
  assert.match(sdk, /CONFIG_SPIRAM_MALLOC_RESERVE_INTERNAL=65536/);
  assert.match(sdk, /CONFIG_SPIRAM_TRY_ALLOCATE_WIFI_LWIP=y/);
  assert.match(sdk, /CONFIG_PARTITION_TABLE_CUSTOM=y/);
  assert.match(sdk, /CONFIG_PARTITION_TABLE_CUSTOM_FILENAME="partitions\.csv"/);
  assert.match(sdk, /CONFIG_LV_FONT_MONTSERRAT_12=y/);
  assert.match(sdk, /CONFIG_LV_FONT_MONTSERRAT_14=y/);
  assert.match(sdk, /CONFIG_LV_FONT_MONTSERRAT_20=y/);
  assert.match(sdk, /CONFIG_LV_FONT_MONTSERRAT_28=y/);
  assert.match(sdk, /CONFIG_LV_BUILD_DEMOS=n/);
  assert.match(sdk, /CONFIG_LV_BUILD_EXAMPLES=n/);
  assert.doesNotMatch(sdk, /CONFIG_LV_MEM_CUSTOM/);
  assert.doesNotMatch(sdk, /CONFIG_LV_TICK_CUSTOM/);

  // 3. main/main.c pure C & LVGL v9.6 checks
  const mainC = generateEspIdfMainC(DEFAULT_FIRMWARE_CONFIG);
  const code = mainC.replace(/"(?:\\.|[^"\\])*"|\/\*[\s\S]*?\*\/|\/\/.*$/gm, (m) =>
    m.startsWith('"') ? m : ''
  );

  // Pure C only (zero Arduino / C++ leakage)
  assert.doesNotMatch(code, /\[\]\s*\(/, 'No C++ lambdas allowed in pure C');
  assert.doesNotMatch(code, /\bString\b/, 'No Arduino String class allowed');
  assert.doesNotMatch(code, /\bnew\s+/, 'No C++ new operator allowed');
  assert.doesNotMatch(code, /\bnullptr\b/, 'Use NULL instead of nullptr in pure C');
  assert.doesNotMatch(code, /ArduinoJson|Preferences\.h|WiFi\.h|HTTPClient\.h|Arduino_GFX/);
  assert.doesNotMatch(code, /25desember2026/, 'Power password must NOT be hardcoded in firmware');

  // LVGL v9.6 API compliance (zero deprecated v8 calls)
  assert.match(code, /lv_screen_active\(\)/);
  assert.match(code, /lv_obj_remove_flag\(/);
  assert.match(code, /lv_obj_remove_state\(/);
  assert.match(code, /lv_event_get_target_obj\(e\)/);
  assert.match(code, /lv_color_eq\(/);
  assert.match(code, /lv_button_create\(/);
  assert.match(code, /lv_point_precise_t/);
  assert.match(code, /\(lv_value_precise_t\)/);
  assert.match(code, /lv_chart_set_axis_range\(/);
  assert.match(code, /lv_chart_set_series_value_by_id\(/);
  assert.match(code, /LV_LABEL_LONG_MODE_WRAP/);
  assert.match(code, /XLONG_LONG_WRAP/);
  assert.doesNotMatch(code, /#ifndef LV_LABEL_LONG_MODE_WRAP/, 'Enum identifiers cannot be tested with #ifndef in C');
  assert.doesNotMatch(code, /\blv_scr_act\s*\(/);
  assert.doesNotMatch(code, /\blv_obj_clear_flag\s*\(/);
  assert.doesNotMatch(code, /\blv_obj_clear_state\s*\(/);
  assert.doesNotMatch(code, /\blv_btn_create\s*\(/);
  assert.doesNotMatch(code, /\blv_label_set_text_fmt\s*\(/);
  assert.doesNotMatch(code, /LV_SYMBOL_PULSE/);

  // Waveshare 09_lvgl_v9_demo + esp_lv_adapter lock discipline
  assert.match(code, /#include "waveshare_rgb_lcd_port\.h"/);
  assert.match(code, /#include "esp_lv_adapter\.h"/);
  assert.match(code, /ESP_LV_ADAPTER_ROTATE_0/);
  assert.match(code, /ESP_LV_ADAPTER_TEAR_AVOID_MODE_DEFAULT_RGB/);
  assert.match(code, /adapter_config\.task_stack_size = 16 \* 1024;/);
  assert.match(code, /adapter_config\.stack_in_psram = true;/);
  assert.match(code, /adapter_config\.task_core_id = 1;/);
  assert.match(code, /disp_config\.profile\.use_psram = true;/);
  const lockMatches = code.match(/esp_lv_adapter_lock\s*\(/g) ?? [];
  assert.equal(lockMatches.length, 1, 'esp_lv_adapter_lock() must only be called once inside app_main, never in LVGL callbacks/timers');

  // Native ESP-IDF Wi-Fi, NVS, HTTP, cJSON, FreeRTOS & Jetson 192.168.1.10:5002 / :5000 stream
  assert.match(code, /#define JETSON_HOST\s+"192\.168\.1\.10"/);
  assert.match(code, /#define JETSON_PORT\s+5002\b/);
  assert.match(code, /"http:\/\/192\.168\.1\.10:5000\/yolo_feed"/);
  assert.doesNotMatch(code, /ESP_ERROR_CHECK\s*\(\s*esp_wifi_set_config/, 'Invalid Wi-Fi password must log warning instead of rebooting');
  assert.match(code, /esp_err_to_name\(werr\)/);
  assert.match(code, /nvs_flash_init\(\)/);
  assert.match(code, /esp_wifi_set_ps\(WIFI_PS_NONE\)/);
  assert.match(code, /HTTP_EVENT_ON_DATA/);
  assert.match(code, /heap_caps_malloc\(HTTP_RESP_BUF_SIZE, MALLOC_CAP_SPIRAM \| MALLOC_CAP_8BIT\)/);
  assert.match(code, /cJSON_Parse\(/);
  assert.match(code, /xQueueCreate\(8, sizeof\(PendingPost\)\)/);
  assert.match(code, /xTaskCreatePinnedToCore\(net_worker, "net_worker", 16384, NULL, 4, NULL, 0\)/);
  assert.match(code, /switch \(cur_page\)/);
  assert.match(code, /lv_timer_create\(animate_slam_3d, 120, NULL\)/);
  assert.match(code, /lv_timer_create\(refresh_ui, 300, NULL\)/);

  // Zero non-ASCII characters inside C string literals (prevent Montserrat missing-glyph boxes)
  const stringLiterals = code.match(/"(?:\\.|[^"\\])*"/g) ?? [];
  for (const lit of stringLiterals) {
    assert.doesNotMatch(lit, /[^\x20-\x7E]/, `Non-ASCII character found in C string literal: ${lit}`);
  }

  // Balanced braces
  let braces = 0;
  for (const ch of code) {
    if (ch === '{') braces++;
    else if (ch === '}') braces--;
    assert.ok(braces >= 0, 'Unbalanced closing brace in main.c');
  }
  assert.equal(braces, 0, 'Unbalanced opening brace in main.c');
});

test('USB Clickable Display Thin Client deliverables (sdkconfig.defaults, main.c, xlong_usb_display.py) pass strict audits', async () => {
  const { DEFAULT_FIRMWARE_CONFIG } = await import('./firmwareTemplate');
  const { generateUsbSdkconfigDefaults, generateUsbMainC, generateJetsonUsbDisplayPy } = await import(
    './usbDisplayTemplate'
  );

  // 1. USB sdkconfig.defaults
  const sdk = generateUsbSdkconfigDefaults();
  assert.match(sdk, /CONFIG_IDF_TARGET="esp32s3"/);
  assert.match(sdk, /CONFIG_ESPTOOLPY_FLASHMODE_QIO=y/);
  assert.match(sdk, /CONFIG_ESPTOOLPY_FLASHSIZE_16MB=y/);
  assert.match(sdk, /CONFIG_SPIRAM_MODE_OCT=y/);
  assert.match(sdk, /CONFIG_SPIRAM_SPEED_80M=y/);
  assert.match(sdk, /CONFIG_SPIRAM_FETCH_INSTRUCTIONS=y/);
  assert.match(sdk, /CONFIG_SPIRAM_RODATA=y/);
  assert.match(sdk, /CONFIG_SPIRAM_MALLOC_ALWAYSINTERNAL=4096/);
  assert.match(sdk, /CONFIG_SPIRAM_MALLOC_RESERVE_INTERNAL=65536/);
  assert.match(sdk, /CONFIG_LCD_RGB_ISR_IRAM_SAFE=y/);
  assert.match(sdk, /CONFIG_LCD_RGB_RESTART_IN_VSYNC=y/);
  assert.match(sdk, /CONFIG_ESP_CONSOLE_UART_DEFAULT=y/);
  assert.match(sdk, /CONFIG_ESP_CONSOLE_SECONDARY_NONE=y/);
  assert.match(sdk, /CONFIG_PARTITION_TABLE_CUSTOM=y/);

  // 2. USB Thin Client main/main.c (Zero LVGL, Zero Wi-Fi, Pure C)
  const mainC = generateUsbMainC();
  const code = mainC.replace(/"(?:\\.|[^"\\])*"|\/\*[\s\S]*?\*\/|\/\/.*$/gm, (m) =>
    m.startsWith('"') ? m : ''
  );
  assert.doesNotMatch(code, /lvgl\.h|esp_lv_adapter\.h|esp_wifi\.h|esp_http_client\.h/);
  assert.match(code, /#include "driver\/usb_serial_jtag\.h"/);
  assert.match(code, /#include "esp_jpeg_dec\.h"/);
  assert.match(code, /#include "waveshare_rgb_lcd_port\.h"/);
  assert.match(code, /waveshare_esp32_s3_rgb_lcd_init\(/);
  assert.match(code, /waveshare_rgb_lcd_backlight_on\(\)/);
  assert.match(code, /JPEG_PIXEL_FORMAT_RGB565_LE/);
  assert.match(code, /heap_caps_aligned_alloc\(16, RGB_BUF_SIZE/);
  assert.match(code, /heap_caps_aligned_alloc\(16, MAX_JPG_LEN/);
  assert.match(code, /jpeg_dec_parse_header\(/);
  assert.match(code, /jpeg_dec_get_outbuf_len\(/);
  assert.match(code, /jpeg_dec_process\(/);
  assert.match(code, /esp_lcd_panel_draw_bitmap\(/);
  assert.match(code, /esp_lcd_touch_read_data\(/);
  assert.match(code, /esp_lcd_touch_get_coordinates\(/);
  assert.match(code, /send_xlak\(/);
  assert.match(code, /send_xltc\(/);
  assert.match(code, /draw_offline_splash\(/);
  assert.match(code, /xTaskCreatePinnedToCore\(usb_rx_display_task,[\s\S]*?, 1\)/);
  assert.match(code, /xTaskCreatePinnedToCore\(touch_tx_task,[\s\S]*?, 0\)/);

  // 3. Jetson Python renderer (xlong_usb_display.py)
  const py = generateJetsonUsbDisplayPy(DEFAULT_FIRMWARE_CONFIG);
  assert.match(py, /LANCZOS = getattr\(Image, "Resampling", Image\)\.LANCZOS/);
  assert.doesNotMatch(py, /Image\.Resampling\.LANCZOS/);
  assert.match(py, /cv2\.IMWRITE_JPEG_PROGRESSIVE/);
  assert.match(py, /ESP32_USB_VID = 0x303A/);
  assert.match(py, /b"XLJP"/);
  assert.match(py, /b"XLAK"/);
  assert.match(py, /b"XLTC"/);
  assert.match(py, /zlib\.crc32\(/);
  assert.match(py, /--preview/);
  assert.match(py, /--port/);
  assert.match(py, /--url/);
  assert.match(py, /--cam-url/);
  assert.match(py, /--fps/);
  assert.match(py, /--quality/);
  assert.match(py, /http:\/\/127\.0\.0\.1:5002\/dashboard\?demo=1/);
  assert.match(py, /http:\/\/127\.0\.0\.1:5000\/yolo_feed/);
  assert.doesNotMatch(py, /25desember2026/, 'Power password must NOT be hardcoded in Python script');
});


