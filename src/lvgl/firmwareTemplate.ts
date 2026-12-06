export interface FirmwareConfig {
  screenWidth: number;
  screenHeight: number;
  jetsonHost: string;
  jetsonPort: number;
  wifiSsid: string;
  wifiPass: string;
  maxNameLen: number;
}

export const DEFAULT_FIRMWARE_CONFIG: FirmwareConfig = {
  screenWidth: 800,
  screenHeight: 480,
  jetsonHost: '192.168.1.10',
  jetsonPort: 5002,
  wifiSsid: 'ISI_NAMA_WIFI_KAMU',
  wifiPass: 'ISI_PASSWORD_WIFI_KAMU',
  maxNameLen: 24,
};

export interface FirmwareFixNote {
  id: string;
  title: string;
  problem: string;
  solution: string;
}

export const FIRMWARE_FIX_NOTES: FirmwareFixNote[] = [
  {
    id: 'anti-flicker-sram-wifi',
    title: 'Anti-Flicker: Internal SRAM 20-Line Buffer, WiFi No-Sleep & Active-Page Redraw',
    problem:
      'Wi-Fi sleep/wake dan redraw halaman tersembunyi tiap 300ms memicu flicker berkala saat DMA RGB 14 MHz (VSYNC 16,4,16) berjalan.',
    solution:
      'Gunakan heap_caps_malloc SRAM 20 baris (fallback ps_malloc 40 baris), WiFi.setSleep(false) + setAutoReconnect(false), static state tracking header, serta switch(cur_page) agar hanya halaman aktif yang di-redraw.',
  },
  {
    id: 'zero-clip-tesla-bento',
    title: 'Audit Koordinat 8 Halaman Anti-Clipping & Estetika Kokpit Tesla/BYD',
    problem:
      'Padding default LVGL 12px memotong tombol/teks (mis. y=-4 di Page 2), banyak panel tampak kosong, dan beberapa widget tidak sinkron dengan Dark/Bright Mode.',
    solution:
      'Seluruh koordinat dihitung ketat terhadap (w-24)x(h-24), pad_all=0 pada badge/viewport, LONG_WRAP pada label dinamis, kapasitas registry tema diperbesar (80/180/80/24/12/40), serta demo widget lengkap di 8 halaman.',
  },
  {
    id: 'dual-core-nvs-auth',
    title: 'Dual-Core 16KB Stack, NVS Persistent, Server Auth & Demo Mandiri',
    problem:
      'Perintah power saat offline bisa mengantre lalu tereksekusi mendadak saat Wi-Fi kembali, dan UI belum memperlihatkan status aktif layanan/smart-home secara real-time.',
    solution:
      'Tolak perintah daya langsung bila T.online==false, reset modal tiap dibuka, tampilkan status ON/OFF real-time pada tombol layanan/smart-home/sudut wajah/filter kalender, dan simpan Wi-Fi + owner_nick di NVS.',
  },
];

export function generateLvConfCode(): string {
  return `/*
 * lv_conf.h — Konfigurasi LVGL v8.3.11 untuk X-Long Q (Waveshare ESP32-S3-Touch-LCD-7)
 *
 * LOKASI WAJIB FILE INI DI ARDUINO IDE:
 *   Windows : C:\\Users\\<NAMA_USER>\\Documents\\Arduino\\libraries\\lv_conf.h
 *   macOS   : ~/Documents/Arduino/libraries/lv_conf.h
 *
 * PENTING: Simpan SEJAJAR di sebelah folder "lvgl", BUKAN di dalam folder "lvgl"!
 */
#if 1 /* Wajib 1 agar file lv_conf.h aktif */

#ifndef LV_CONF_H
#define LV_CONF_H

#include <stdint.h>

/*====================
 * COLOR SETTINGS
 *====================*/
#define LV_COLOR_DEPTH 16
#define LV_COLOR_16_SWAP 0

/*====================
 * MEMORY SETTINGS
 *====================*/
/* Default 48KB tidak cukup untuk 8 halaman LVGL -> wajib LV_MEM_CUSTOM 1 */
#define LV_MEM_CUSTOM 1
#if LV_MEM_CUSTOM == 1
  #define LV_MEM_CUSTOM_INCLUDE <stdlib.h>
  #define LV_MEM_CUSTOM_ALLOC   malloc
  #define LV_MEM_CUSTOM_FREE    free
  #define LV_MEM_CUSTOM_REALLOC realloc
  /* Jika heap internal terfragmentasi saat WiFi berjalan berjam-jam, ganti ke PSRAM:
   * #define LV_MEM_CUSTOM_INCLUDE <esp32-hal-psram.h>
   * #define LV_MEM_CUSTOM_ALLOC   ps_malloc
   * #define LV_MEM_CUSTOM_FREE    free
   * #define LV_MEM_CUSTOM_REALLOC ps_realloc
   */
#endif

/*====================
 * HAL / TICK SETTINGS
 *====================*/
#define LV_DISP_DEF_REFR_PERIOD 16
#define LV_INDEV_DEF_READ_PERIOD 20
#define LV_TICK_CUSTOM 1
#if LV_TICK_CUSTOM
  #define LV_TICK_CUSTOM_INCLUDE "Arduino.h"
  #define LV_TICK_CUSTOM_SYS_TIME_EXPR (millis())
#endif

/*====================
 * SPRINTF FLOAT SUPPORT
 *====================*/
/* Wajib agar format %.1f / %.2f pada label LVGL tampil benar */
#define LV_SPRINTF_CUSTOM 1
#if LV_SPRINTF_CUSTOM
  #define LV_SPRINTF_INCLUDE <stdio.h>
  #define lv_snprintf  snprintf
  #define lv_vsnprintf vsnprintf
#endif

/*====================
 * FONT USAGE
 *====================*/
#define LV_FONT_MONTSERRAT_12 1
#define LV_FONT_MONTSERRAT_14 1
#define LV_FONT_MONTSERRAT_20 1
#define LV_FONT_MONTSERRAT_28 1
#define LV_FONT_DEFAULT &lv_font_montserrat_14

/*====================
 * WIDGETS USED BY X-LONG Q
 *====================*/
#define LV_USE_ARC        1
#define LV_USE_BAR        1
#define LV_USE_BTN        1
#define LV_USE_BTNMATRIX  1
#define LV_USE_CHART      1
#define LV_USE_KEYBOARD   1
#define LV_USE_LABEL      1
#define LV_USE_LINE       1
#define LV_USE_TEXTAREA   1

#define LV_USE_THEME_DEFAULT 1
#define LV_THEME_DEFAULT_DARK 1

#endif /* LV_CONF_H */
#endif /* End of "Content enable" */
`;
}

export function generateKeyboardSectionCode(cfg: FirmwareConfig = DEFAULT_FIRMWARE_CONFIG): string {
  return `// ===================== GLOBAL KEYBOARD & PAIRED INPUT FLOW (LVGL v8.3.11) =====================
static lv_obj_t* g_kb = nullptr;
static lv_obj_t* g_ta_face_name = nullptr;
static lv_obj_t* g_lbl_face_status = nullptr;
static lv_obj_t* g_ta_inv_name = nullptr;
static lv_obj_t* g_ta_inv_loc = nullptr;
static lv_obj_t* g_ta_custom_task = nullptr;
static lv_obj_t* g_ta_cal_title = nullptr;
static lv_obj_t* g_ta_owner_nick = nullptr;
static lv_obj_t* g_ta_wifi_ssid = nullptr;
static lv_obj_t* g_ta_wifi_pass = nullptr;
static lv_obj_t* g_pwd_modal = nullptr;
static lv_obj_t* g_ta_sys_pwd = nullptr;
static lv_obj_t* g_lbl_pwd_status = nullptr;
// g_bright_mode dideklarasikan di atas sebelum set_toggle_btn_style()

// Password power TIDAK di-hardcode di firmware ESP32: diverifikasi langsung oleh backend Jetson (:5002)
static const uint32_t PWD_LOCKOUT_MS = 60000;
static int g_pwd_fails = 0;
static uint32_t g_pwd_lock_until_ms = 0;
static char g_pending_power_act[24] = "";

static bool g_kb_hiding = false;

static void hide_global_keyboard() {
  if (!g_kb || g_kb_hiding) return;
  g_kb_hiding = true;
  lv_obj_t* prev = lv_keyboard_get_textarea(g_kb);
  if (prev) lv_obj_clear_state(prev, LV_STATE_FOCUSED);
  lv_keyboard_set_textarea(g_kb, nullptr);
  lv_obj_add_flag(g_kb, LV_OBJ_FLAG_HIDDEN);
  if (pages[5]) lv_obj_set_y(pages[5], 64);
  if (pages[7]) lv_obj_set_y(pages[7], 64);
  g_kb_hiding = false;
}

static void show_global_keyboard(lv_obj_t* ta) {
  if (!g_kb || !ta) return;
  lv_obj_t* prev = lv_keyboard_get_textarea(g_kb);
  if (prev && prev != ta) lv_obj_clear_state(prev, LV_STATE_FOCUSED);
  lv_obj_add_state(ta, LV_STATE_FOCUSED);
  lv_keyboard_set_textarea(g_kb, ta);
  lv_obj_clear_flag(g_kb, LV_OBJ_FLAG_HIDDEN);
  lv_obj_move_foreground(g_kb);
  // Geser Page 5 ke y=-148 agar p5_add (y=322 -> layar y=174..260) bersih di atas g_kb (y=260) dan di bawah header
  if (pages[5] && ta == g_ta_cal_title) {
    lv_obj_set_y(pages[5], -148);
  } else if (pages[7] && (ta == g_ta_owner_nick || ta == g_ta_wifi_ssid || ta == g_ta_wifi_pass)) {
    lv_obj_set_y(pages[7], 24);
  }
}

static void trigger_enroll_from_ui() {
  if (!g_ta_face_name) return;
  const char* txt = lv_textarea_get_text(g_ta_face_name);
  if (!txt || strlen(txt) < 2) {
    if (g_lbl_face_status) lv_label_set_text(g_lbl_face_status, "Isi nama wajah minimal 2 huruf.");
    return;
  }
  bool ang_l = false, ang_f = false, ang_r = false;
  float dist_m = 0.86f;
  if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30))) {
    ang_l = T.ang_l; ang_f = T.ang_f; ang_r = T.ang_r;
    dist_m = T.face_dist_m;
    // Update optimistis lokal agar mode demo langsung menampilkan wajah baru
    if (strstr(T.faces_str, "Belum ada") != nullptr) {
      strlcpy(T.faces_str, txt, sizeof(T.faces_str));
    } else if (strstr(T.faces_str, txt) == nullptr) {
      strlcat(T.faces_str, ", ", sizeof(T.faces_str));
      strlcat(T.faces_str, txt, sizeof(T.faces_str));
    }
    T.captured_photos += ((ang_l ? 1 : 0) + (ang_f ? 1 : 0) + (ang_r ? 1 : 0) + 1);
    T.ang_l = false; T.ang_f = false; T.ang_r = false;
    xSemaphoreGive(mtx);
  }
  JsonDocument doc;
  doc["action"] = "daftar_wajah";
  doc["param"] = txt;
  JsonObject angles = doc["angles"].to<JsonObject>();
  angles["left"] = ang_l;
  angles["front"] = ang_f;
  angles["right"] = ang_r;
  doc["distance_m"] = roundf(dist_m * 100.0f) / 100.0f;
  queue_post_json("/api/action", doc);
  if (g_lbl_face_status) lv_label_set_text_fmt(g_lbl_face_status, "Wajah %s disimpan (Vision :5000 / demo).", txt);
  lv_textarea_set_text(g_ta_face_name, "");
  refresh_ui(nullptr);
}

static void trigger_inventory_photo_from_ui() {
  const char* name = g_ta_inv_name ? lv_textarea_get_text(g_ta_inv_name) : "";
  JsonDocument doc;
  doc["item"] = (name && strlen(name) > 0) ? name : "new_item";
  doc["file"] = "inv_snap.jpg";
  queue_post_json("/api/inventory/photo", doc);
  if (g_lbl_face_status) lv_label_set_text(g_lbl_face_status, "Foto barang diambil -> siap simpan ke Inventory!");
}

static void trigger_inventory_save_from_ui() {
  if (!g_ta_inv_name || !g_ta_inv_loc) return;
  const char* name = lv_textarea_get_text(g_ta_inv_name);
  const char* loc  = lv_textarea_get_text(g_ta_inv_loc);
  if (!name || strlen(name) < 2) {
    if (g_lbl_face_status) lv_label_set_text(g_lbl_face_status, "Isi nama barang minimal 2 huruf.");
    return;
  }
  if (!loc || strlen(loc) < 2) {
    if (g_lbl_face_status) lv_label_set_text(g_lbl_face_status, "Isi lokasi rak penyimpanan barang.");
    show_global_keyboard(g_ta_inv_loc);
    return;
  }
  if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30))) {
    T.inv_count++;
    char prev[140];
    strlcpy(prev, T.inv_summary, sizeof(prev));
    snprintf(T.inv_summary, sizeof(T.inv_summary), "%s (1) - %s\\n%s", name, loc, prev);
    xSemaphoreGive(mtx);
  }
  JsonDocument doc;
  doc["name"] = name;
  doc["location"] = loc;
  doc["stock"] = 1;
  doc["photo_captured"] = true;
  queue_post_json("/api/inventory/add", doc);
  if (g_lbl_face_status) lv_label_set_text_fmt(g_lbl_face_status, "Barang %s disimpan di %s!", name, loc);
  lv_textarea_set_text(g_ta_inv_name, "");
  lv_textarea_set_text(g_ta_inv_loc, "");
  refresh_ui(nullptr);
}

static void trigger_custom_task_from_ui() {
  if (!g_ta_custom_task) return;
  const char* cmd = lv_textarea_get_text(g_ta_custom_task);
  if (!cmd || strlen(cmd) < 2) return;
  JsonDocument doc;
  doc["action"] = "custom_task";
  doc["command"] = cmd;
  queue_post_json("/api/action", doc);
  if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30))) {
    strlcpy(T.cur_task, cmd, sizeof(T.cur_task));
    xSemaphoreGive(mtx);
  }
  lv_textarea_set_text(g_ta_custom_task, "");
  refresh_ui(nullptr);
}

static void trigger_add_calendar_from_ui() {
  if (!g_ta_cal_title) return;
  const char* title = lv_textarea_get_text(g_ta_cal_title);
  if (!title || strlen(title) < 2) return;
  char src[12] = "local";
  if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30))) {
    if (strcmp(T.cal_source, "google") == 0) strlcpy(src, "google", sizeof(src));
    // Geser daftar kalender lokal agar item baru langsung muncul di baris pertama (demo mandiri)
    for (int i = 4; i > 0; i--) {
      strlcpy(T.cal_lines[i], T.cal_lines[i - 1], sizeof(T.cal_lines[i]));
    }
    snprintf(T.cal_lines[0], sizeof(T.cal_lines[0]), "Baru  %s [%s]", title, src);
    if (T.cal_count < 5) T.cal_count++;
    xSemaphoreGive(mtx);
  }
  // date & time sengaja tidak di-hardcode: backend Jetson otomatis mengisi tanggal & jam lokal hari ini
  JsonDocument doc;
  doc["title"] = title;
  doc["source"] = src;
  queue_post_json("/api/calendar/add", doc);
  lv_textarea_set_text(g_ta_cal_title, "");
  refresh_ui(nullptr);
}

static void trigger_owner_nick_from_ui() {
  if (!g_ta_owner_nick) return;
  const char* nick = lv_textarea_get_text(g_ta_owner_nick);
  if (!nick || strlen(nick) < 2) return;
  save_owner_nick_to_nvs(nick);
  if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30))) {
    strlcpy(T.owner_nick, nick, sizeof(T.owner_nick));
    g_nick_hold_until = millis() + OPTIMISTIC_HOLD_MS;
    xSemaphoreGive(mtx);
  }
  JsonDocument doc;
  doc["owner_nick"] = nick;
  queue_post_json("/api/settings", doc);
  refresh_ui(nullptr);
}

static void trigger_wifi_save_from_ui() {
  if (!g_ta_wifi_ssid || !g_ta_wifi_pass) return;
  const char* ssid = lv_textarea_get_text(g_ta_wifi_ssid);
  const char* pass = lv_textarea_get_text(g_ta_wifi_pass);
  if (!ssid || strlen(ssid) < 1) return;

  // Simpan permanen ke NVS Flash agar kredensial WiFi tidak hilang setelah reboot / mati listrik
  save_wifi_to_nvs(ssid, pass ? pass : "");

  // Aman multi-core: JANGAN panggil WiFi.disconnect()/begin() dari Core 1!
  // Cukup simpan kredensial & set flag agar net_worker() di Core 0 melakukan reconnect dengan aman.
  if (xSemaphoreTake(mtx, pdMS_TO_TICKS(50))) {
    strlcpy(g_wifi_ssid, ssid, sizeof(g_wifi_ssid));
    strlcpy(g_wifi_pass, pass ? pass : "", sizeof(g_wifi_pass));
    g_wifi_reconnect_req = true;
    xSemaphoreGive(mtx);
  }
  JsonDocument doc;
  doc["wifi_ssid"] = ssid;
  doc["wifi_pass"] = pass ? pass : "";
  queue_post_json("/api/settings", doc);
}

static void trigger_power_pwd_check() {
  if (!g_ta_sys_pwd) return;
  uint32_t now = millis();
  if (g_pwd_lock_until_ms != 0 && (int32_t)(g_pwd_lock_until_ms - now) > 0) {
    uint32_t rem = (g_pwd_lock_until_ms - now + 999) / 1000;
    if (g_lbl_pwd_status) lv_label_set_text_fmt(g_lbl_pwd_status, "Terkunci! Tunggu %lu detik lagi.", (unsigned long)rem);
    return;
  }
  // Tolak eksekusi langsung jika Jetson offline agar perintah restart/shutdown tidak mengantre lalu jalan mendadak
  bool is_online = false;
  if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30))) {
    is_online = T.online;
    xSemaphoreGive(mtx);
  }
  if (!is_online) {
    lv_textarea_set_text(g_ta_sys_pwd, "");
    if (g_lbl_pwd_status) {
      lv_label_set_text(g_lbl_pwd_status, "Jetson OFFLINE! Perintah daya ditolak agar tidak tereksekusi tertunda.");
    }
    return;
  }
  const char* entered = lv_textarea_get_text(g_ta_sys_pwd);
  if (!entered || strlen(entered) < 1) {
    if (g_lbl_pwd_status) lv_label_set_text(g_lbl_pwd_status, "Masukkan password terlebih dahulu.");
    return;
  }
  // Kirim input ke Jetson untuk diverifikasi di sisi server (password tidak disimpan di firmware ESP32)
  JsonDocument doc;
  doc["action"] = g_pending_power_act;
  doc["password"] = entered;
  queue_post_json("/api/system/power", doc);
  lv_textarea_set_text(g_ta_sys_pwd, "");
  if (g_lbl_pwd_status) lv_label_set_text(g_lbl_pwd_status, "Memverifikasi password ke Jetson...");
}

static void kb_auto_event_cb(lv_event_t* e) {
  lv_event_code_t code = lv_event_get_code(e);
  lv_obj_t* ta = lv_event_get_target(e);

  if (code == LV_EVENT_FOCUSED || code == LV_EVENT_CLICKED) {
    show_global_keyboard(ta);
  } else if (code == LV_EVENT_DEFOCUSED || code == LV_EVENT_CANCEL) {
    hide_global_keyboard();
  } else if (code == LV_EVENT_READY) {
    if (ta == g_ta_sys_pwd) {
      trigger_power_pwd_check();
      return;
    }
    // Chaining input berpasangan: selesai field 1 -> otomatis pindah fokus ke field 2!
    if (ta == g_ta_inv_name && g_ta_inv_loc) {
      show_global_keyboard(g_ta_inv_loc);
      return;
    }
    if (ta == g_ta_wifi_ssid && g_ta_wifi_pass) {
      show_global_keyboard(g_ta_wifi_pass);
      return;
    }
    hide_global_keyboard();
    if (ta == g_ta_face_name) trigger_enroll_from_ui();
    else if (ta == g_ta_inv_loc) trigger_inventory_save_from_ui();
    else if (ta == g_ta_custom_task) trigger_custom_task_from_ui();
    else if (ta == g_ta_cal_title) trigger_add_calendar_from_ui();
    else if (ta == g_ta_owner_nick) trigger_owner_nick_from_ui();
    else if (ta == g_ta_wifi_pass) trigger_wifi_save_from_ui();
  }
}

static void init_global_keyboard() {
  if (g_kb) return;
  g_kb = lv_keyboard_create(lv_layer_top());
  lv_obj_set_size(g_kb, ${cfg.screenWidth}, 220);
  lv_obj_align(g_kb, LV_ALIGN_BOTTOM_MID, 0, 0);
  // PENTING: cegah ketukan tombol keyboard mencuri fokus textarea aktif
  lv_obj_clear_flag(g_kb, LV_OBJ_FLAG_CLICK_FOCUSABLE);
  lv_keyboard_set_popovers(g_kb, true);
  lv_obj_set_style_bg_color(g_kb, C_BLACK, 0);
  lv_obj_set_style_border_color(g_kb, C_RED, 0);
  lv_obj_set_style_border_width(g_kb, 1, 0);
  lv_obj_set_style_border_side(g_kb, LV_BORDER_SIDE_TOP, 0);
  lv_obj_set_style_bg_color(g_kb, C_BENTO_TOP, LV_PART_ITEMS);
  lv_obj_set_style_text_color(g_kb, C_WHITE, LV_PART_ITEMS);
  lv_obj_set_style_bg_color(g_kb, C_RED, LV_PART_ITEMS | LV_STATE_PRESSED);
  lv_obj_add_flag(g_kb, LV_OBJ_FLAG_HIDDEN);
}

static lv_obj_t* bento_textarea(lv_obj_t* p, int x, int y, int w, int h, const char* placeholder, int max_len, bool pwd = false) {
  lv_obj_t* ta = lv_textarea_create(p);
  lv_obj_set_pos(ta, x, y);
  lv_obj_set_size(ta, w, h);
  lv_textarea_set_one_line(ta, true);
  lv_textarea_set_max_length(ta, max_len);
  lv_textarea_set_placeholder_text(ta, placeholder);
  if (pwd) lv_textarea_set_password_mode(ta, true);
  lv_obj_set_style_bg_color(ta, C_SUB, 0);
  lv_obj_set_style_text_color(ta, C_WHITE, 0);
  lv_obj_set_style_border_color(ta, C_BORDER, 0);
  lv_obj_set_style_border_color(ta, C_RED, LV_STATE_FOCUSED);
  lv_obj_set_style_radius(ta, 10, 0);
  lv_obj_add_event_cb(ta, kb_auto_event_cb, LV_EVENT_ALL, nullptr);
  if (g_theme_input_cnt < MAX_THEME_INPUTS) g_theme_inputs[g_theme_input_cnt++] = ta;
  return ta;
}`;
}

export function generateNetWorkerSectionCode(cfg: FirmwareConfig = DEFAULT_FIRMWARE_CONFIG): string {
  return `// ===================== CORE 0 NETWORK & JETSON TELEMETRY WORKER =====================
void net_worker(void*) {
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);         // Cegah radio Wi-Fi bolak-balik sleep/wake yang memicu flicker sesaat
  WiFi.setAutoReconnect(false); // Reconnect manual terkendali tiap 15 detik agar bebas error sta connecting
  char ssid_local[40], pass_local[40];
  if (xSemaphoreTake(mtx, pdMS_TO_TICKS(100))) {
    strlcpy(ssid_local, g_wifi_ssid, sizeof(ssid_local));
    strlcpy(pass_local, g_wifi_pass, sizeof(pass_local));
    xSemaphoreGive(mtx);
  }

  bool has_valid_ssid = (ssid_local[0] != '\\0' && strcmp(ssid_local, "ISI_NAMA_WIFI_KAMU") != 0);
  if (has_valid_ssid) {
    Serial.printf("[WIFI] Menyambung ke SSID: %s\\n", ssid_local);
    WiFi.begin(ssid_local, pass_local);
  } else {
    Serial.println("[WIFI] SSID belum diatur. Mode Demo aktif — atur Wi-Fi 2.4 GHz via sketch atau Page 7.");
  }

  bool printed_ip = false;
  uint32_t last_reconn = millis();

  for (;;) {
    // 0. Tangani permintaan ganti WiFi dari Core 1 secara thread-safe di Core 0
    bool do_reconnect = false;
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(20))) {
      if (g_wifi_reconnect_req) {
        g_wifi_reconnect_req = false;
        strlcpy(ssid_local, g_wifi_ssid, sizeof(ssid_local));
        strlcpy(pass_local, g_wifi_pass, sizeof(pass_local));
        do_reconnect = true;
      }
      xSemaphoreGive(mtx);
    }
    if (do_reconnect) {
      has_valid_ssid = (ssid_local[0] != '\\0' && strcmp(ssid_local, "ISI_NAMA_WIFI_KAMU") != 0);
      printed_ip = false;
      WiFi.disconnect(false);
      vTaskDelay(pdMS_TO_TICKS(150));
      if (has_valid_ssid) {
        Serial.printf("[WIFI] Ganti SSID ke: %s\\n", ssid_local);
        WiFi.begin(ssid_local, pass_local);
      }
      last_reconn = millis();
      vTaskDelay(pdMS_TO_TICKS(1500));
      continue;
    }

    if (WiFi.status() != WL_CONNECTED) {
      printed_ip = false;
      if (xSemaphoreTake(mtx, pdMS_TO_TICKS(20))) {
        T.online = false;
        xSemaphoreGive(mtx);
      }
      if (has_valid_ssid && (millis() - last_reconn > 15000)) {
        last_reconn = millis();
        Serial.printf("[WIFI] Ulangi koneksi ke: %s\\n", ssid_local);
        WiFi.disconnect(false);
        vTaskDelay(pdMS_TO_TICKS(150));
        WiFi.begin(ssid_local, pass_local);
      }
      vTaskDelay(pdMS_TO_TICKS(1000));
      continue;
    }

    if (!printed_ip) {
      printed_ip = true;
      Serial.printf("[WIFI] Terhubung! IP: %s | RSSI: %d dBm\\n",
                    WiFi.localIP().toString().c_str(), WiFi.RSSI());
    }

    // 1. Kuras seluruh antrean POST FreeRTOS (kapasitas 8 item, tidak saling menimpa)
    PendingPost job;
    while (g_post_queue && xQueueReceive(g_post_queue, &job, 0) == pdTRUE) {
      HTTPClient hp;
      hp.setTimeout(1500);
      String u = String("http://") + JETSON_HOST + ":" + String(JETSON_PORT) + String(job.endpoint);
      int code = -1;
      if (hp.begin(u)) {
        hp.addHeader("Content-Type", "application/json");
        code = hp.POST((uint8_t*)job.json_body, strlen(job.json_body));
        hp.end();
      }
      if (strcmp(job.endpoint, "/api/system/power") == 0) {
        for (int attempt = 0; attempt < 2; attempt++) {
          if (xSemaphoreTake(mtx, pdMS_TO_TICKS(100))) {
            T.power_auth_code  = code;
            T.power_auth_dirty = true;
            xSemaphoreGive(mtx);
            break;
          }
          vTaskDelay(pdMS_TO_TICKS(20));
        }
      } else if (strstr(job.json_body, "daftar_wajah") && xSemaphoreTake(mtx, pdMS_TO_TICKS(100))) {
        snprintf(T.face_status_msg, sizeof(T.face_status_msg),
                 (code >= 200 && code < 300) ? "Wajah tersimpan ke Vision :5000!" : "Gagal simpan wajah (%d)", code);
        T.face_status_dirty = true;
        xSemaphoreGive(mtx);
      } else if (strstr(job.endpoint, "send_telegram") && xSemaphoreTake(mtx, pdMS_TO_TICKS(100))) {
        snprintf(T.cam_feedback, sizeof(T.cam_feedback),
                 (code >= 200 && code < 300) ? "Foto YOLO terkirim ke Telegram!" : "Gagal kirim Telegram (%d)", code);
        xSemaphoreGive(mtx);
      }
    }

    // 2. Poll JSON terpadu dari Jetson Orin NX (${cfg.jetsonHost}:${cfg.jetsonPort}/dashboard?demo=1)
    HTTPClient http;
    String url = String("http://") + JETSON_HOST + ":" + String(JETSON_PORT) + "/dashboard?demo=1";
    http.useHTTP10(true); // Cegah Flask Transfer-Encoding: chunked merusak deserializeJson(getStream())
    http.setTimeout(900);
    if (http.begin(url) && http.GET() == 200) {
      JsonDocument doc; // Wajib ArduinoJson v7.x
      if (!deserializeJson(doc, http.getStream()) && xSemaphoreTake(mtx, pdMS_TO_TICKS(50))) {
        T.online = true;
        strlcpy(T.net_type, doc["net"]["type"] | "WIFI", sizeof(T.net_type));
        strlcpy(T.net_ssid, doc["net"]["ssid"] | ssid_local, sizeof(T.net_ssid));
        T.net_rssi = doc["net"]["rssi"] | WiFi.RSSI();

        // Systemd 6 layanan + MiB (tahan 2.5 detik saat toggle optimistis)
        JsonArray sysd = doc["systemd"];
        for (int i = 0; i < 6 && i < (int)sysd.size(); i++) {
          strlcpy(T.systemd[i].name, sysd[i]["name"] | T.systemd[i].name, sizeof(T.systemd[i].name));
          if (!hold_active(g_svc_hold_until[i])) {
            T.systemd[i].active = sysd[i]["active"] | false;
          }
          T.systemd[i].mem_mib = sysd[i]["mem_mib"] | T.systemd[i].mem_mib;
        }

        // 10 Zona Suhu Jetson Orin NX
        const char* zkeys[10] = {
          "cpu-thermal","gpu-thermal","cv0-thermal","cv1-thermal","cv2-thermal",
          "soc0-thermal","soc1-thermal","soc2-thermal","tj-thermal","iwlwifi_1"
        };
        for (int i = 0; i < 10; i++) {
          T.thermals_c[i] = doc["thermals"][zkeys[i]] | T.thermals_c[i];
        }

        // RAM & Swap Jetson
        T.ram_tot        = doc["mem"]["total_gb"] | 15.0f;
        T.ram_used       = doc["mem"]["used_gb"] | 7.7f;
        T.ram_free       = doc["mem"]["free_gb"] | 5.1f;
        T.ram_shared_mb  = doc["mem"]["shared_mb"] | 317;
        T.ram_buff_cache = doc["mem"]["buff_cache_gb"] | 2.5f;
        T.ram_avail      = doc["mem"]["avail_gb"] | 7.0f;
        T.swap_tot       = doc["mem"]["swap_total_gb"] | 7.6f;
        T.swap_used_mb   = doc["mem"]["swap_used_mb"] | 2.0f;
        T.swap_free      = doc["mem"]["swap_free_gb"] | 7.6f;

        // Orbbec Camera & YOLO Stream
        if (!hold_active(g_cam_hold_until)) {
          strlcpy(T.cam_mode, doc["camera"]["stream_mode"] | "yolo", sizeof(T.cam_mode));
        }
        T.cam_fps = doc["camera"]["fps"] | 28;
        T.tg_sent = doc["camera"]["telegram_sent"] | T.tg_sent;
        JsonArray dets = doc["camera"]["detections"];
        T.yolo_count = (int)dets.size();
        if (T.yolo_count > 0) {
          snprintf(T.yolo_summary, sizeof(T.yolo_summary), "%s %.0f%% (%.2fm)",
                   dets[0]["label"] | "obj", (dets[0]["conf"] | 0.0f) * 100.0f, dets[0]["dist_m"] | 0.0f);
        } else {
          strlcpy(T.yolo_summary, "Tidak ada deteksi", sizeof(T.yolo_summary));
        }

        // Face Distance Guidance & 3-Angle Enrollment
        T.face_dist_m = doc["face_enroll"]["distance_m"] | 0.86f;
        if (!hold_active(g_ang_hold_until)) {
          T.ang_l = doc["face_enroll"]["angles"]["left"] | false;
          T.ang_f = doc["face_enroll"]["angles"]["front"] | false;
          T.ang_r = doc["face_enroll"]["angles"]["right"] | false;
        }

        // Calendar & Google Calendar (5 baris + bersihkan sisa)
        T.gcal_synced = doc["calendar"]["google_synced"] | true;
        JsonArray cevs = doc["calendar"]["events"];
        T.cal_count = min(5, (int)cevs.size());
        for (int i = 0; i < T.cal_count; i++) {
          snprintf(T.cal_lines[i], sizeof(T.cal_lines[i]), "%s  %s [%s]",
                   cevs[i]["time"] | "--:--", cevs[i]["title"] | "-", cevs[i]["source"] | "local");
        }
        for (int i = T.cal_count; i < 5; i++) {
          T.cal_lines[i][0] = '\\0';
        }

        // DDSM115 + Daly BMS 8S + SLAM + 60GHz Vitals + Sleep
        T.speed_ms  = doc["ddsm"]["speed_ms"] | 0.0f;
        T.rpm_l     = doc["ddsm"]["rpm_l"] | 0;
        T.rpm_r     = doc["ddsm"]["rpm_r"] | 0;
        T.ddsm_temp = doc["ddsm"]["temp_c"] | 32;

        T.soc            = doc["bms"]["soc_pct"] | 85.0f;
        T.pack_v         = doc["bms"]["pack_v"] | 26.5f;
        T.cur_a          = doc["bms"]["cur_a"] | -2.2f;
        T.runtime_h      = doc["bms"]["runtime_h"] | 9.0f;
        T.battery_temp_c = doc["power"]["battery_temp_c"] | 31.4f;
        T.pwr_w          = doc["energy"]["live_draw_w"] | 58.0f;
        T.today_wh       = doc["energy"]["today_wh"] | 184.0f;
        JsonArray sds = doc["power"]["stepdowns"];
        for (int i = 0; i < 3 && i < (int)sds.size(); i++) {
          T.stepdowns[i].volt = sds[i]["volt_v"] | T.stepdowns[i].volt;
          T.stepdowns[i].amp  = sds[i]["amp_a"]  | T.stepdowns[i].amp;
          T.stepdowns[i].watt = sds[i]["watt_w"] | T.stepdowns[i].watt;
        }
        JsonArray d7 = doc["energy"]["days7"];
        for (int i = 0; i < 7 && i < (int)d7.size(); i++) T.days7_wh[i] = d7[i]["wh"] | 0.0f;
        JsonArray cs = doc["bms"]["cells_mv"];
        int cmin = 9999, cmax = 0;
        for (int i = 0; i < 8 && i < (int)cs.size(); i++) {
          T.cells_mv[i] = cs[i] | 3318;
          if (T.cells_mv[i] < cmin) cmin = T.cells_mv[i];
          if (T.cells_mv[i] > cmax) cmax = T.cells_mv[i];
        }
        if (cmax >= cmin) T.delta_mv = cmax - cmin;

        T.motion_ok = doc["safety"]["motion_ok"] | true;
        T.imu_r     = doc["safety"]["imu_r"] | 0.0f;
        T.imu_p     = doc["safety"]["imu_p"] | -0.8f;
        T.f_m       = doc["slam"]["f_m"] | 1.24f;
        T.r_m       = doc["slam"]["r_m"] | 1.12f;
        T.b_m       = doc["slam"]["b_m"] | 1.84f;
        T.l_m       = doc["slam"]["l_m"] | 0.88f;

        T.bpm         = doc["vitals_60g"]["bpm"] | 74;
        T.breath_rpm  = doc["vitals_60g"]["breath_rpm"] | 16;
        T.sleep_score = doc["vitals_60g"]["sleep_score"] | 88;
        strlcpy(T.sleep_start, doc["vitals_60g"]["sleep_start"] | "22:15", sizeof(T.sleep_start));
        strlcpy(T.sleep_end,   doc["vitals_60g"]["sleep_end"]   | "05:35", sizeof(T.sleep_end));
        strlcpy(T.subject,     doc["vitals_60g"]["subject"]     | "Raymond", sizeof(T.subject));
        T.body_c      = doc["thermal"]["body_c"] | 36.6f;

        // Home Assistant Sensors
        T.ha_gas_ppm  = doc["home_assistant"]["sensors"]["gas_mq_ppm"] | T.ha_gas_ppm;
        T.ha_temp_c   = doc["home_assistant"]["sensors"]["temp_c"] | T.ha_temp_c;
        T.ha_hum_pct  = doc["home_assistant"]["sensors"]["humidity_pct"] | T.ha_hum_pct;
        T.ha_lux      = doc["home_assistant"]["sensors"]["light_lux"] | T.ha_lux;
        T.ha_fan_pct  = doc["home_assistant"]["dimmers"]["fan_pct"] | T.ha_fan_pct;
        T.ha_lamp_pct = doc["home_assistant"]["dimmers"]["lamp_pct"] | T.ha_lamp_pct;

        strlcpy(T.cur_task, doc["tasks"]["current"] | "Standby", sizeof(T.cur_task));
        strlcpy(T.nxt_task, doc["tasks"]["next"] | "-", sizeof(T.nxt_task));
        T.captured_photos = doc["tasks"]["captured_photos"] | T.captured_photos;
        JsonArray ef = doc["tasks"]["enrolled_faces"];
        if (ef.size() > 0) {
          T.faces_str[0] = '\\0';
          for (size_t i = 0; i < ef.size(); i++) {
            if (i > 0) strlcat(T.faces_str, ", ", sizeof(T.faces_str));
            strlcat(T.faces_str, ef[i] | "", sizeof(T.faces_str));
          }
        } else {
          strlcpy(T.faces_str, "Belum ada wajah terdaftar", sizeof(T.faces_str));
        }

        if (!hold_active(g_eco_ram_hold_until)) {
          T.hand_sim_mode = doc["settings"]["hand_sim_mode"] | false;
        }
        if (!hold_active(g_nick_hold_until)) {
          const char* remote_nick = doc["settings"]["owner_nick"] | "";
          if (remote_nick[0] != '\\0') strlcpy(T.owner_nick, remote_nick, sizeof(T.owner_nick));
        }
        xSemaphoreGive(mtx);
      }
    } else if (xSemaphoreTake(mtx, pdMS_TO_TICKS(20))) {
      T.online = false;
      xSemaphoreGive(mtx);
    }
    http.end();
    vTaskDelay(pdMS_TO_TICKS(1000)); // Polling 1000ms agar radio Wi-Fi tidak membanjiri bus PSRAM
  }
}`;
}

export function generateInputDriverSetupCode(cfg: FirmwareConfig = DEFAULT_FIRMWARE_CONFIG): string {
  return `// ===================== SETUP & LOOP (WAVESHARE ESP32-S3-TOUCH-LCD-7) =====================
void setup() {
  Serial.begin(115200);
  mtx = xSemaphoreCreateMutex();
  g_post_queue = xQueueCreate(8, sizeof(PendingPost));
  load_config_from_nvs(); // Muat WiFi & owner_nick tersimpan dari NVS Flash (jika ada)
  init_panel_io();

  gfx->begin();
  gfx->fillScreen(0x0000);

  lv_init();
  // Single buffer Internal SRAM 20 baris (32 KB) agar tidak rebutan bandwidth PSRAM dengan DMA RGB;
  // fallback otomatis ke ps_malloc 40 baris jika SRAM internal penuh.
  uint32_t buf_lines = 20;
  buf1 = (lv_color_t*)heap_caps_malloc(SCREEN_W * 20 * sizeof(lv_color_t), MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
  if (!buf1) {
    buf_lines = 40;
    buf1 = (lv_color_t*)ps_malloc(SCREEN_W * 40 * sizeof(lv_color_t));
  }
  if (!buf1) {
    Serial.println("[FATAL] Alokasi buffer LVGL gagal (SRAM & PSRAM)!");
    for (;;) delay(1000);
  }
  lv_disp_draw_buf_init(&draw_buf, buf1, nullptr, SCREEN_W * buf_lines);

  static lv_disp_drv_t disp_drv;
  lv_disp_drv_init(&disp_drv);
  disp_drv.hor_res  = ${cfg.screenWidth};
  disp_drv.ver_res  = ${cfg.screenHeight};
  disp_drv.flush_cb = disp_flush;
  disp_drv.draw_buf = &draw_buf;
  lv_disp_drv_register(&disp_drv);

  // LV_INDEV_TYPE_POINTER tidak memerlukan lv_indev_set_group (hanya untuk ENCODER/KEYPAD)
  static lv_indev_drv_t indev_drv;
  lv_indev_drv_init(&indev_drv);
  indev_drv.type    = LV_INDEV_TYPE_POINTER;
  indev_drv.read_cb = touch_read;
  lv_indev_drv_register(&indev_drv);

  build_ui();
  g_ui_ready = true;
  go_page(0);

  // Timer 180ms untuk animasi 3D perspective SLAM (hanya jalan saat cur_page == 0)
  lv_timer_create(animate_slam_3d, 180, nullptr);
  // Timer 300ms untuk refresh halaman aktif saja (switch cur_page)
  lv_timer_create(refresh_ui, 300, nullptr);
  // Stack 16KB di Core 0 untuk JsonDocument + HTTPClient + String
  xTaskCreatePinnedToCore(net_worker, "net_worker", 16384, nullptr, 1, nullptr, 0);
}

void loop() {
#if !LV_TICK_CUSTOM
  // Fallback tick otomatis jika LV_TICK_CUSTOM 1 belum diaktifkan di lv_conf.h
  static uint32_t last_tick_ms = 0;
  uint32_t now_ms = millis();
  if (last_tick_ms == 0) last_tick_ms = now_ms;
  lv_tick_inc(now_ms - last_tick_ms);
  last_tick_ms = now_ms;
#endif
  lv_timer_handler();
  delay(5);
}`;
}

export function generateJetsonJsonContract(cfg: FirmwareConfig = DEFAULT_FIRMWARE_CONFIG): string {
  return `/*
 * ============================================================================
 * KONTRAK KOMUNIKASI JSON: NVIDIA JETSON ORIN NX <-> ESP32-S3 (X-Long Q v2)
 * Base URL : http://${cfg.jetsonHost}:${cfg.jetsonPort}
 * ============================================================================
 *
 * 1. ENDPOINT POLLING UTAMA (ESP32 -> Jetson setiap 1000ms)
 *    GET http://${cfg.jetsonHost}:${cfg.jetsonPort}/dashboard?demo=1
 *
 *    Contoh JSON Response yang wajib dikirim server Fusion (:5002):
 */
{
  "net": { "type": "WIFI", "ssid": "XLong-2.4G", "rssi": -52 },
  "systemd": [
    { "name": "ollama",       "active": true, "mem_mib": 903.9 },
    { "name": "xlong-vision", "active": true, "mem_mib": 999.4 },
    { "name": "xlong-ear",    "active": true, "mem_mib": 507.6 },
    { "name": "xlong-face",   "active": true, "mem_mib": 191.3 },
    { "name": "xlong-tts",    "active": true, "mem_mib": 990.2 },
    { "name": "xlong-fusion", "active": true, "mem_mib": 55.8 }
  ],
  "endpoints": {
    "tts_5003":     { "status": "ready", "sample_rate": 24000 },
    "vision_5000":  { "enrolled": { "Raymond": 6 } },
    "face_5001":    { "online": true, "http": 404 },
    "fusion_5002":  { "online": true, "http": 200 },
    "ollama_11434": { "status": "Ollama is running" }
  },
  "thermals": {
    "cpu-thermal": 50.7, "gpu-thermal": 48.5,
    "cv0-thermal": 46.7, "cv1-thermal": 47.1, "cv2-thermal": 42.4,
    "soc0-thermal": 48.2, "soc1-thermal": 46.4, "soc2-thermal": 45.3,
    "tj-thermal": 50.4, "iwlwifi_1": 41.0
  },
  "mem": {
    "total_gb": 15.0, "used_gb": 7.7, "free_gb": 5.1,
    "shared_mb": 317, "buff_cache_gb": 2.5, "avail_gb": 7.0,
    "swap_total_gb": 7.6, "swap_used_mb": 2.0, "swap_free_gb": 7.6
  },
  "camera": {
    "stream_mode": "yolo",
    "stream_url": "http://${cfg.jetsonHost}:5000/video_feed",
    "yolo_url": "http://${cfg.jetsonHost}:5000/yolo_feed",
    "fps": 28,
    "telegram_sent": 0,
    "detections": [
      { "label": "person", "conf": 0.96, "dist_m": 1.24 },
      { "label": "water_cup", "conf": 0.91, "dist_m": 0.78 }
    ]
  },
  "face_enroll": {
    "distance_m": 0.86,
    "guidance": "ideal",
    "angles": { "left": false, "front": false, "right": false }
  },
  "calendar": {
    "source": "all",
    "view": "month",
    "google_synced": true,
    "events": [
      { "title": "Sarapan & Vitamin D", "date": "2026-12-04", "time": "07:30", "source": "local" },
      { "title": "Kontrol Dokter RS Pondok Indah", "date": "2026-12-04", "time": "10:30", "source": "google" }
    ]
  },
  "ddsm": { "speed_ms": 0.36, "rpm_l": 54, "rpm_r": 54, "temp_c": 32 },
  "bms": { "soc_pct": 85.0, "pack_v": 26.5, "cur_a": -2.2, "runtime_h": 9.0, "cells_mv": [3317,3319,3321,3320,3317,3315,3316,3318] },
  "power": {
    "battery_temp_c": 31.4,
    "stepdowns": [
      { "id": "jetson_19v", "label": "Step-Down 19V Jetson",  "volt_v": 19.04, "amp_a": 1.85, "watt_w": 35.2 },
      { "id": "sensor_5v",  "label": "Step-Down 5V Sensor",   "volt_v": 5.02,  "amp_a": 1.40, "watt_w": 7.0 },
      { "id": "ddsm_24v",   "label": "Step-Down 24V DDSM115", "volt_v": 24.01, "amp_a": 0.66, "watt_w": 15.8 }
    ]
  },
  "energy": { "live_draw_w": 58.0, "today_wh": 184.0, "days7": [{"day":"H-6","wh":215},{"day":"Ini","wh":184}] },
  "safety": { "motion_ok": true, "imu_r": 1.2, "imu_p": -0.8 },
  "slam": { "f_m": 1.24, "r_m": 1.12, "b_m": 1.84, "l_m": 0.88 },
  "vitals_60g": {
    "bpm": 74, "breath_rpm": 16, "sleep_score": 88, "subject": "Raymond",
    "sleep_watch_on": false, "sleep_start": "22:15", "sleep_end": "05:35", "sleep_duration_min": 440
  },
  "thermal": { "body_c": 36.6 },
  "home_assistant": {
    "devices": [
      { "id": "ac_tamu", "name": "AC Ruang Tamu", "on": true, "temp_c": 24 },
      { "id": "lampu_tamu", "name": "Lampu Ruang Tamu", "on": true }
    ],
    "sensors": { "gas_mq_ppm": 118, "gas_leak_alert": false, "temp_c": 25.4, "humidity_pct": 58, "light_lux": 340 },
    "dimmers": { "fan_pct": 60, "lamp_pct": 75 }
  },
  "inventory": {
    "total_items": 4,
    "items": [{ "name": "Obat Vitamin D3 1000IU", "stock": 12, "location": "Lemari Obat · Rak 1", "photo_captured": true }]
  },
  "tasks": { "current": "Standby", "next": "22:00 Minum Obat Malam", "captured_photos": 6, "enrolled_faces": ["Raymond"] },
  "settings": { "theme_mode": "dark", "hand_sim_mode": false, "owner_nick": "Ray", "ddsm_max_rpm": 120, "mic_threshold": 0.0135 }
}

/*
 * ============================================================================
 * 2. ENDPOINT PERINTAH POST (ESP32 -> Jetson :5002 via FreeRTOS Queue 8 Slot)
 * ============================================================================
 *
 * - Page 2 (Orbbec Stream & Telegram):
 *   POST /api/camera/stream_mode     -> { "mode": "yolo" | "raw" | "depth" }
 *   POST /api/camera/snapshot        -> { "mode": "yolo", "save": true }
 *   POST /api/camera/send_telegram   -> { "mode": "yolo", "include_yolo": true }
 *
 * - Page 3 (Daftar Wajah 3 Sudut & Inventory Gudang):
 *   POST /api/face/capture_angle     -> { "angle": "left" | "front" | "right", "distance_m": 0.86 }
 *   POST /api/action                 -> { "action": "daftar_wajah", "param": "Budi", "angles": {"left":true,"front":true,"right":true}, "distance_m": 0.86 }
 *   POST /api/inventory/photo        -> { "item": "Obat Tetes Mata", "file": "inv_snap.jpg" }
 *   POST /api/inventory/add          -> { "name": "Obat Tetes Mata", "location": "Lemari Obat · Rak 2", "stock": 1, "photo_captured": true }
 *
 * - Page 4 (To-Do List & Home Assistant Smart Home):
 *   POST /api/action                 -> { "action": "custom_task", "command": "Antar air hangat ke kamar" }
 *   POST /api/home_assistant/device  -> { "id": "ac_tamu" | "lampu_tamu" | ..., "state": "ON" | "OFF" }
 *
 * - Page 5 (Kalender Obat/Makan & Google Calendar):
 *   POST /api/calendar/filter        -> { "source": "all" | "local" | "google" }
 *   POST /api/calendar/sync          -> { "provider": "google_calendar" }
 *   POST /api/calendar/add           -> { "title": "Minum Obat Sore", "source": "local" | "google" }
 *
 * - Page 6 (Power BMS 8S, 3 Step-Down, Layanan Systemd/RAM & 10 Suhu Jetson):
 *   POST /api/training_mode          -> { "enable": true | false }
 *
 * - Page 7 (Pengaturan Sistem, Dark/Bright Mode, Toggle Layanan & Power Password):
 *   POST /api/settings               -> { "theme_mode": "dark" | "bright", "owner_nick": "Ray", "wifi_ssid": "...", "wifi_pass": "..." }
 *   POST /api/service/toggle         -> { "service": "xlong-vision" | ... | "all", "enable": true | false }
 *   POST /api/system/power           -> { "action": "restart_system" | "restart_xlong" | "shutdown", "password": "<input_user>" }
 *                                       (Verifikasi hash password & rate-limit lockout 60 detik dilakukan di server Jetson:
 *                                        balas HTTP 200 OK jika valid, HTTP 401/403 jika salah, HTTP 429 jika terkunci)
 */`;
}

export function generateFullFirmwareCode(cfg: FirmwareConfig = DEFAULT_FIRMWARE_CONFIG): string {
  return `/*
 * X-Long Q — Companion OS v2 (Futuristic 8-Page Tesla/BYD Cockpit LVGL v8.3.11)
 * Hardware  : Waveshare ESP32-S3-Touch-LCD-7 (${cfg.screenWidth}x${cfg.screenHeight} RGB565 + CH422G + GT911 + 8MB OPI PSRAM)
 * Rujukan   : https://docs.waveshare.com/ESP32-S3-Touch-LCD-7/Resources-And-Documents
 * Backend   : NVIDIA Jetson Orin NX -> http://${cfg.jetsonHost}:${cfg.jetsonPort}
 *
 * WAJIB KONFIGURASI SEBELUM COMPILE:
 *   1. Arduino IDE -> Tools -> Flash Mode: "QIO 80MHz", PSRAM: "OPI PSRAM"
 *   2. Versi Core & Library:
 *        - ArduinoJson      : Wajib versi v7.x (mendukung JsonDocument)
 *        - LVGL             : v8.3.11 (API v8.3)
 *        - Arduino_GFX      : Cocok dengan Arduino_GFX 1.4.x pada arduino-esp32 core 2.0.14.
 *   3. File lv_conf.h (simpan di Documents/Arduino/libraries/lv_conf.h):
 *        #define LV_COLOR_DEPTH 16
 *        #define LV_COLOR_16_SWAP 0
 *        #define LV_TICK_CUSTOM 1
 *        #define LV_SPRINTF_CUSTOM 1
 *        #define LV_SPRINTF_INCLUDE <stdio.h>
 *        #define lv_snprintf  snprintf
 *        #define lv_vsnprintf vsnprintf
 *        #define LV_MEM_CUSTOM 1
 *        #define LV_MEM_CUSTOM_INCLUDE <stdlib.h>
 *        #define LV_MEM_CUSTOM_ALLOC   malloc    // ganti ps_malloc jika heap internal tipis
 *        #define LV_MEM_CUSTOM_FREE    free
 *        #define LV_MEM_CUSTOM_REALLOC realloc   // ganti ps_realloc jika memakai ps_malloc
 *        #define LV_FONT_MONTSERRAT_12 1
 *        #define LV_FONT_MONTSERRAT_14 1
 *        #define LV_FONT_MONTSERRAT_20 1
 *        #define LV_FONT_MONTSERRAT_28 1
 *
 * Catatan Hardware Waveshare 7" (Sync Stabil + Anti-Flicker + Demo Mandiri):
 *   - Panel RGB memakai timing VSYNC 0,16,4,16 & PCLK 14 MHz (opsi 13000000 bila perlu)
 *     + single buffer Internal SRAM 20 baris (fallback ps_malloc 40 baris) + WiFi.setSleep(false).
 *   - Semua 8 halaman dilengkapi data demo realistis & interaksi lokal agar langsung hidup sebelum tersambung ke Jetson.
 *   - Page 2 (Orbbec Stream) menampilkan HUD metadata YOLO + reticle + tombol Snapshot & Kirim Telegram.
 *     Untuk menampilkan frame video MJPEG langsung dari :5000/yolo_feed di ESP32, tambahkan TJpg_Decoder + lv_canvas.
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <Wire.h>
#include <esp_heap_caps.h>
#include <ArduinoJson.h> // Wajib ArduinoJson v7.x
#include <Arduino_GFX_Library.h>
#include <lvgl.h>
#include <math.h>

#if ARDUINOJSON_VERSION_MAJOR < 7
#error "Firmware ini membutuhkan ArduinoJson v7.x! Silakan update library ArduinoJson di Library Manager."
#endif
#if !LV_SPRINTF_CUSTOM && !LV_SPRINTF_USE_FLOAT
#warning "Aktifkan LV_SPRINTF_CUSTOM 1 (snprintf) di lv_conf.h agar format %.1f/%.2f pada label tidak rusak!"
#endif
#if !LV_MEM_CUSTOM && (LV_MEM_SIZE < (96U * 1024U))
#warning "LV_MEM_SIZE default 48KB terlalu kecil untuk 8 halaman LVGL! Aktifkan LV_MEM_CUSTOM 1 di lv_conf.h."
#endif

#define FONT_XS (&lv_font_montserrat_12)
#define FONT_SM (&lv_font_montserrat_14)
#define FONT_LG (&lv_font_montserrat_20)
#define FONT_XL (&lv_font_montserrat_28)

// ===================== DEFAULT WIFI & OWNER NICK (NVS PERSISTENT) =====================
Preferences g_prefs;
char g_wifi_ssid[40] = "${cfg.wifiSsid}";
char g_wifi_pass[40] = "${cfg.wifiPass}";
volatile bool g_wifi_reconnect_req = false;
const char* JETSON_HOST = "${cfg.jetsonHost}";
const int   JETSON_PORT = ${cfg.jetsonPort};

static void save_wifi_to_nvs(const char* ssid, const char* pass) {
  if (!g_prefs.begin("xlong_cfg", false)) return;
  g_prefs.putString("ssid", ssid ? ssid : "");
  g_prefs.putString("pass", pass ? pass : "");
  g_prefs.end();
}

static void save_owner_nick_to_nvs(const char* nick) {
  if (!g_prefs.begin("xlong_cfg", false)) return;
  g_prefs.putString("nick", nick ? nick : "Ray");
  g_prefs.end();
}

// ===================== WAVESHARE ESP32-S3-TOUCH-LCD-7 PINS =====================
#define SCREEN_W    ${cfg.screenWidth}
#define SCREEN_H    ${cfg.screenHeight}
#define I2C_SDA_PIN 8
#define I2C_SCL_PIN 9
#define TP_INT_PIN  4

// CH422G menggunakan alamat I2C device terpisah per fungsi (0x24 = mode, 0x38 = output IO)
#define CH422G_ADDR_MODE 0x24
#define CH422G_ADDR_OUT  0x38
#define GT911_ADDR1      0x5D
#define GT911_ADDR2      0x14

// Timing panel RGB Waveshare 7" terbukti menyala (HSYNC 0,8,4,8 | VSYNC 0,16,4,16 | PCLK 14MHz)
// Opsi: ganti 14000000 -> 13000000 jika masih terasa sedikit jitter saat radio Wi-Fi aktif.
Arduino_ESP32RGBPanel* rgbpanel = new Arduino_ESP32RGBPanel(
    5 /* DE */, 3 /* VSYNC */, 46 /* HSYNC */, 7 /* PCLK */,
    1 /* R3 */, 2 /* R4 */, 42 /* R5 */, 41 /* R6 */, 40 /* R7 */,
    39 /* G2 */, 0 /* G3 */, 45 /* G4 */, 48 /* G5 */, 47 /* G6 */, 21 /* G7 */,
    14 /* B3 */, 38 /* B4 */, 18 /* B5 */, 17 /* B6 */, 10 /* B7 */,
    0, 8, 4, 8,   0, 16, 4, 16,   1, 14000000
);
Arduino_RGB_Display* gfx = new Arduino_RGB_Display(SCREEN_W, SCREEN_H, rgbpanel, 0, true);

// ===================== PALET DUAL-THEME (TESLA/BYD OBSIDIAN DARK & BRIGHT MODE) =====================
#define C_BLACK       lv_color_hex(0x08080A)
#define C_BENTO_TOP   lv_color_hex(0x171921)
#define C_BENTO_BOT   lv_color_hex(0x0F1015)
#define C_SUB         lv_color_hex(0x0B0C10)
#define C_IDLE        lv_color_hex(0x1B1D26)
#define C_BORDER      lv_color_hex(0x282B36)
#define C_WHITE       lv_color_hex(0xFFFFFF)
#define C_LGRAY       lv_color_hex(0xD4D4D8)
#define C_DGRAY       lv_color_hex(0x8E929C)
#define C_RED         lv_color_hex(0xEF233C)
#define C_RED_DARK    lv_color_hex(0xC2182D)
#define C_HEAT_MID    lv_color_hex(0x7F1D1D)
#define C_HEAT_LOW    lv_color_hex(0x27272A)

// Palet Bright Mode (kontras tinggi siang hari)
#define C_BR_CANVAS   lv_color_hex(0xE6EAF2)
#define C_BR_CARD_TOP lv_color_hex(0xFFFFFF)
#define C_BR_CARD_BOT lv_color_hex(0xF5F8FC)
#define C_BR_SUB      lv_color_hex(0xECF1F8)
#define C_BR_IDLE     lv_color_hex(0xDFE6F2)
#define C_BR_BORDER   lv_color_hex(0xCBD5E1)
#define C_BR_TEXT     lv_color_hex(0x0F172A)
#define C_BR_MUTED    lv_color_hex(0x475569)

// Registry widget berkapasitas besar agar apply_lvgl_theme() memperbarui SEMUA elemen di 8 halaman
#define MAX_THEME_CARDS  80
#define MAX_THEME_SUBS   40
#define MAX_THEME_LABELS 180
#define MAX_THEME_INPUTS 24
#define MAX_THEME_BTNS   80
#define MAX_THEME_ARCS   12

static lv_obj_t* g_theme_cards[MAX_THEME_CARDS];
static int       g_theme_card_cnt = 0;
static lv_obj_t* g_theme_subs[MAX_THEME_SUBS];
static int       g_theme_sub_cnt = 0;
static lv_obj_t* g_theme_labels[MAX_THEME_LABELS];
static bool      g_theme_label_muted[MAX_THEME_LABELS];
static int       g_theme_label_cnt = 0;
static lv_obj_t* g_theme_inputs[MAX_THEME_INPUTS];
static int       g_theme_input_cnt = 0;
static lv_obj_t* g_theme_idle_btns[MAX_THEME_BTNS];
static int       g_theme_idle_btn_cnt = 0;
static lv_obj_t* g_theme_arcs[MAX_THEME_ARCS];
static int       g_theme_arc_cnt = 0;

// ===================== SHARED TELEMETRY (RICH DEMO DEFAULTS) & FREERTOS QUEUE =====================
struct SystemdItem {
  char name[18];
  bool active;
  float mem_mib;
};

struct StepDownRail {
  char label[26];
  float volt;
  float amp;
  float watt;
};

struct Telemetry {
  bool online = false;
  char net_type[12] = "WIFI";
  char net_ssid[32] = "XLong-2.4G";
  int  net_rssi = -52;

  SystemdItem systemd[6] = {
    {"ollama", true, 903.9f},
    {"xlong-vision", true, 999.4f},
    {"xlong-ear", true, 507.6f},
    {"xlong-face", true, 191.3f},
    {"xlong-tts", true, 990.2f},
    {"xlong-fusion", true, 55.8f},
  };
  float thermals_c[10] = {50.7f, 48.5f, 46.7f, 47.1f, 42.4f, 48.2f, 46.4f, 45.3f, 50.4f, 41.0f};
  float ram_tot = 15.0f, ram_used = 7.7f, ram_free = 5.1f, ram_buff_cache = 2.5f, ram_avail = 7.0f;
  int   ram_shared_mb = 317;
  float swap_tot = 7.6f, swap_used_mb = 2.0f, swap_free = 7.6f;
  bool  hand_sim_mode = false;

  // Orbbec Camera & YOLO
  char cam_mode[12] = "yolo";
  int  cam_fps = 28, tg_sent = 2, yolo_count = 3;
  char yolo_summary[48] = "person 96% (1.24m)";
  char cam_feedback[72] = "Stream demo aktif - siap ambil foto / kirim Telegram.";

  // Face Enrollment + Distance Guidance + Warehouse Inventory
  float face_dist_m = 0.86f;
  bool  ang_l = false, ang_f = false, ang_r = false;
  char  faces_str[96] = "Raymond, Clara";
  char  face_status_msg[72] = "Ambil sudut Kiri/Depan/Kanan atau simpan barang + lokasi.";
  bool  face_status_dirty = false;
  int   inv_count = 4;
  char  inv_summary[160] = "Vit D3 (12) - Rak 1\\nTermometer (2) - Laci A\\nMasker Medis (24) - Rak 2\\nP3K Kit (1) - Lemari B";

  // Home Assistant Smart Home (Demo interaktif lokal + sync Jetson)
  bool  ha_state[6] = {true, false, true, false, true, false};
  int   ha_gas_ppm = 118, ha_hum_pct = 58, ha_lux = 340, ha_fan_pct = 60, ha_lamp_pct = 75;
  float ha_temp_c = 25.4f;

  // Dedicated Calendar + Google Calendar (5 slot penuh)
  char cal_source[12] = "all";
  bool gcal_synced = true;
  int  cal_count = 5;
  char cal_lines[5][64] = {
    "07:30  Sarapan & Vitamin D3 1000IU [local]",
    "10:30  Kontrol Dokter RS Pondok Indah [google]",
    "13:00  Makan Siang & Cek Tensi [local]",
    "16:00  Kalibrasi Radar & Patroli Ruang [google]",
    "22:00  Minum Obat Malam & Mode Tidur [local]"
  };

  // DDSM115 + Daly BMS 8S + 3 Step-Down + 3D SLAM + 60GHz Vitals & Sleep
  float speed_ms = 0.36f;
  int   rpm_l = 54, rpm_r = 54, ddsm_temp = 32;
  float soc = 85.0f, pack_v = 26.5f, cur_a = -2.2f, pwr_w = 58.0f, today_wh = 184.0f, runtime_h = 9.0f;
  float battery_temp_c = 31.4f;
  StepDownRail stepdowns[3] = {
    {"19V Jetson Orin", 19.04f, 1.85f, 35.2f},
    {"5V Sensor Bus",    5.02f, 1.40f,  7.0f},
    {"24V DDSM115",     24.01f, 0.66f, 15.8f},
  };
  int   delta_mv = 6;
  int   cells_mv[8] = {3317, 3319, 3321, 3320, 3317, 3315, 3316, 3318};
  float days7_wh[7] = {215, 192, 248, 276, 165, 230, 184};

  bool  motion_ok = true;
  float f_m = 1.24f, l_m = 0.88f, r_m = 1.12f, b_m = 1.84f, imu_r = 1.2f, imu_p = -0.8f;

  int   bpm = 74, breath_rpm = 16, sleep_score = 88;
  bool  sleep_watch_on = false;
  char  sleep_start[8] = "22:15";
  char  sleep_end[8]   = "05:35";
  float body_c = 36.6f;
  char  subject[28] = "Raymond";
  char  cur_task[48] = "Standby Penjaga Ruangan & Lansia";
  char  nxt_task[48] = "22:00 Minum Obat Malam";
  int   captured_photos = 6;
  char  owner_nick[20] = "Ray";
  int   power_auth_code = 0;
  bool  power_auth_dirty = false;
} T;

// Jeda anti-flicker 2.5 detik agar toggle optimistis tidak langsung ditimpa polling Jetson
static const uint32_t OPTIMISTIC_HOLD_MS = 2500;
static uint32_t g_eco_ram_hold_until = 0;
static uint32_t g_svc_hold_until[6] = {0, 0, 0, 0, 0, 0};
static uint32_t g_nick_hold_until = 0;
static uint32_t g_cam_hold_until  = 0;
static uint32_t g_ang_hold_until  = 0;

static inline bool hold_active(uint32_t until_ms) {
  return until_ms != 0 && (int32_t)(until_ms - millis()) > 0;
}

static void load_config_from_nvs() {
  if (!g_prefs.begin("xlong_cfg", true)) return;
  String saved_ssid = g_prefs.getString("ssid", "");
  String saved_pass = g_prefs.getString("pass", "");
  String saved_nick = g_prefs.getString("nick", "");
  g_prefs.end();
  if (saved_ssid.length() > 0) {
    strlcpy(g_wifi_ssid, saved_ssid.c_str(), sizeof(g_wifi_ssid));
    strlcpy(g_wifi_pass, saved_pass.c_str(), sizeof(g_wifi_pass));
  }
  if (saved_nick.length() > 0) {
    strlcpy(T.owner_nick, saved_nick.c_str(), sizeof(T.owner_nick));
  }
}

struct PendingPost {
  char endpoint[48];
  char json_body[256];
};

SemaphoreHandle_t mtx = nullptr;
QueueHandle_t g_post_queue = nullptr;

static void queue_post(const char* ep, const char* body) {
  if (!g_post_queue || !ep || !body) return;
  PendingPost job;
  strlcpy(job.endpoint, ep, sizeof(job.endpoint));
  strlcpy(job.json_body, body, sizeof(job.json_body));
  xQueueSend(g_post_queue, &job, pdMS_TO_TICKS(10));
}

static void queue_post_json(const char* ep, const JsonDocument& doc) {
  char body[256];
  size_t n = serializeJson(doc, body, sizeof(body));
  if (n > 0 && n < sizeof(body)) {
    queue_post(ep, body);
  }
}

// ===================== CH422G + GT911 HARDWARE DRIVER =====================
uint8_t gt911_addr = GT911_ADDR1;

static void ch422g_write(uint8_t addr, uint8_t val) {
  Wire.beginTransmission(addr);
  Wire.write(val);
  Wire.endTransmission();
}

static void init_panel_io() {
  Wire.begin(I2C_SDA_PIN, I2C_SCL_PIN, 400000);
  delay(20);
  ch422g_write(CH422G_ADDR_MODE, 0x01); // IO0-IO7 output mode
  pinMode(TP_INT_PIN, OUTPUT);
  digitalWrite(TP_INT_PIN, LOW);        // Latch alamat GT911 ke 0x5D
  ch422g_write(CH422G_ADDR_OUT, 0x14);  // LCD_RST=0, TP_RST=0, DISP=1, SD_CS=1, USB_SEL=0
  delay(20);
  ch422g_write(CH422G_ADDR_OUT, 0x1C);  // LCD_RST=1, TP_RST=0, DISP=1, SD_CS=1, USB_SEL=0
  delay(20);
  ch422g_write(CH422G_ADDR_OUT, 0x1E);  // LCD_RST=1, TP_RST=1, DISP=1, SD_CS=1, USB_SEL=0
  delay(60);
  pinMode(TP_INT_PIN, INPUT);
  delay(50);
  Wire.beginTransmission(GT911_ADDR1);
  if (Wire.endTransmission() == 0) gt911_addr = GT911_ADDR1;
  else gt911_addr = GT911_ADDR2;
}

static bool gt911_read(int16_t* x, int16_t* y) {
  Wire.beginTransmission(gt911_addr);
  Wire.write(0x81); Wire.write(0x4E);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((int)gt911_addr, 1) != 1) return false;
  uint8_t st = Wire.read();
  uint8_t n = st & 0x0F;
  if (!(st & 0x80) || n == 0) {
    if (st & 0x80) {
      Wire.beginTransmission(gt911_addr);
      Wire.write(0x81); Wire.write(0x4E); Wire.write(0x00);
      Wire.endTransmission();
    }
    return false;
  }
  Wire.beginTransmission(gt911_addr);
  Wire.write(0x81); Wire.write(0x50);
  Wire.endTransmission(false);
  if (Wire.requestFrom((int)gt911_addr, 4) != 4) return false;
  uint8_t b0 = Wire.read(), b1 = Wire.read(), b2 = Wire.read(), b3 = Wire.read();
  Wire.beginTransmission(gt911_addr);
  Wire.write(0x81); Wire.write(0x4E); Wire.write(0x00);
  Wire.endTransmission();
  *x = (int16_t)((b1 << 8) | b0);
  *y = (int16_t)((b3 << 8) | b2);
  return (*x >= 0 && *x < SCREEN_W && *y >= 0 && *y < SCREEN_H);
}

// ===================== LVGL BUFFER & UI POINTERS =====================
static lv_disp_draw_buf_t draw_buf;
static lv_color_t *buf1 = nullptr;
static bool g_ui_ready = false;
static bool g_bright_mode = false;

static void refresh_ui(lv_timer_t*);

static void disp_flush(lv_disp_drv_t* d, const lv_area_t* a, lv_color_t* c) {
  gfx->draw16bitRGBBitmap(a->x1, a->y1, (uint16_t*)&c->full, a->x2 - a->x1 + 1, a->y2 - a->y1 + 1);
  lv_disp_flush_ready(d);
}

static void touch_read(lv_indev_drv_t*, lv_indev_data_t* d) {
  int16_t x, y;
  if (gt911_read(&x, &y)) { d->state = LV_INDEV_STATE_PR; d->point.x = x; d->point.y = y; }
  else d->state = LV_INDEV_STATE_REL;
}

static lv_obj_t* pages[8];
static lv_obj_t* nav_btns[8];
static int cur_page = 0;

// Header (top layer) & Page 0 3D SLAM + Radial Gauges
static lv_obj_t *g_hdr_mask = nullptr, *hdr_state_box = nullptr, *hdr_state_lbl = nullptr;
static lv_obj_t *hdr_net = nullptr, *hdr_owner = nullptr;
static lv_obj_t *slam_vp = nullptr, *slam_grid_lines[5], *slam_side_lines[2], *slam_sweep_line = nullptr;
static lv_obj_t *slam_bot = nullptr, *slam_obj_f = nullptr, *slam_obj_l = nullptr, *slam_obj_r = nullptr;
static lv_obj_t *lbl_slam_dist = nullptr, *lbl_slam_imu = nullptr;
static lv_obj_t *arc_speed = nullptr, *lbl_speed = nullptr, *lbl_ddsm_sub = nullptr;
static lv_obj_t *arc_soc = nullptr, *lbl_soc = nullptr, *lbl_soc_sub = nullptr;
static lv_obj_t *lbl_p0_pwr = nullptr, *lbl_p0_batt = nullptr, *lbl_p0_ram = nullptr;
static lv_obj_t *lbl_p0_task = nullptr, *lbl_p0_next = nullptr;
static lv_point_t slam_pts[5][2], slam_rail_pts[2][2], sweep_pts[2];
static float slam_phase = 0.0f;

// Page 1 Vitals, Sleep Quality & Thermal IR 4x4
static lv_obj_t *arc_bpm = nullptr, *lbl_bpm = nullptr, *arc_breath = nullptr, *lbl_breath = nullptr;
static lv_obj_t *lbl_sleep_score = nullptr, *bar_sleep = nullptr, *lbl_sleep_detail = nullptr;
static lv_obj_t *btn_sleep_watch = nullptr, *lbl_sleep_watch_st = nullptr;
static lv_obj_t *lbl_bodyc = nullptr, *p1_fever_badge = nullptr, *lbl_fever_status = nullptr, *lbl_subj = nullptr;
static lv_obj_t *therm_cells[16];

// Page 2 Orbbec Stream, Reticle HUD & Telegram
static lv_obj_t *btn_cam_yolo = nullptr, *btn_cam_raw = nullptr, *btn_cam_depth = nullptr;
static lv_obj_t *lbl_cam_fps = nullptr, *lbl_cam_mode_badge = nullptr, *lbl_cam_yolo = nullptr;
static lv_obj_t *lbl_cam_yolo_sub = nullptr, *lbl_cam_hud = nullptr, *lbl_cam_tg_cnt = nullptr, *lbl_cam_fb = nullptr;

// Page 3 Face Enrollment & Inventory
static lv_obj_t *lbl_face_dist_box = nullptr, *lbl_face_dist_txt = nullptr, *bar_face_dist = nullptr;
static lv_obj_t *btn_ang_l = nullptr, *btn_ang_f = nullptr, *btn_ang_r = nullptr;
static lv_obj_t *lbl_face_angles = nullptr, *lbl_enrolled_list = nullptr, *lbl_face_photos = nullptr, *lbl_inv_summary = nullptr;

// Page 4 Smart Home & To-Do
static lv_obj_t *btn_ha[6];
static lv_obj_t *lbl_ha_gas = nullptr, *lbl_ha_env = nullptr, *lbl_ha_lux = nullptr, *lbl_ha_dim = nullptr;

// Page 5 Calendar (5 rows + active filter highlight)
static lv_obj_t *btn_cal_all = nullptr, *btn_cal_local = nullptr, *btn_cal_google = nullptr;
static lv_obj_t *p5_sync_badge = nullptr, *lbl_cal_sync_badge = nullptr;
static lv_obj_t *lbl_cal_meta = nullptr, *lbl_cal_row[5];

// Page 6 BMS + 3 Step-Down + Systemd/RAM/10 Thermals
static lv_obj_t *cell_bars[8], *lbl_bms_sum = nullptr, *lbl_stepdown[3], *wh_chart = nullptr;
static lv_obj_t *lbl_sys_services = nullptr, *lbl_sys_ram = nullptr, *lbl_sys_thermals = nullptr;
static lv_obj_t *btn_ram_mode = nullptr, *lbl_ram_mode = nullptr;
static lv_chart_series_t* wh_ser = nullptr;

// Page 7 Settings (Real-time service toggles & theme highlights)
static lv_obj_t *btn_svc[5], *btn_theme_dark = nullptr, *btn_theme_bright = nullptr;

// ===================== MODERN GRADIENT BENTO HELPERS (THEME-AWARE) =====================
static lv_obj_t* bento_card(lv_obj_t* p, int x, int y, int w, int h) {
  lv_obj_t* c = lv_obj_create(p);
  lv_obj_set_pos(c, x, y); lv_obj_set_size(c, w, h);
  lv_obj_set_style_bg_color(c, C_BENTO_TOP, 0);
  lv_obj_set_style_bg_grad_color(c, C_BENTO_BOT, 0);
  lv_obj_set_style_bg_grad_dir(c, LV_GRAD_DIR_VER, 0);
  lv_obj_set_style_border_color(c, C_BORDER, 0);
  lv_obj_set_style_border_width(c, 1, 0);
  lv_obj_set_style_radius(c, 14, 0);
  lv_obj_set_style_pad_all(c, 12, 0);
  lv_obj_clear_flag(c, LV_OBJ_FLAG_SCROLLABLE);
  if (g_theme_card_cnt < MAX_THEME_CARDS) g_theme_cards[g_theme_card_cnt++] = c;
  return c;
}

static lv_obj_t* bento_subbox(lv_obj_t* p, int x, int y, int w, int h, int pad = 8) {
  lv_obj_t* s = lv_obj_create(p);
  lv_obj_set_pos(s, x, y); lv_obj_set_size(s, w, h);
  lv_obj_set_style_bg_color(s, C_SUB, 0);
  lv_obj_set_style_border_color(s, C_BORDER, 0);
  lv_obj_set_style_border_width(s, 1, 0);
  lv_obj_set_style_radius(s, 10, 0);
  lv_obj_set_style_pad_all(s, pad, 0);
  lv_obj_clear_flag(s, LV_OBJ_FLAG_SCROLLABLE);
  if (g_theme_sub_cnt < MAX_THEME_SUBS) g_theme_subs[g_theme_sub_cnt++] = s;
  return s;
}

static lv_obj_t* bento_label(lv_obj_t* p, const char* txt, const lv_font_t* f, lv_color_t col,
                             int x, int y, bool muted = false, int wrap_w = 0) {
  lv_obj_t* l = lv_label_create(p);
  lv_label_set_text(l, txt);
  lv_obj_set_style_text_font(l, f, 0);
  lv_obj_set_style_text_color(l, col, 0);
  lv_obj_set_pos(l, x, y);
  if (wrap_w > 0) {
    lv_label_set_long_mode(l, LV_LABEL_LONG_WRAP);
    lv_obj_set_width(l, wrap_w);
  }
  if (col.full != C_RED.full && g_theme_label_cnt < MAX_THEME_LABELS) {
    g_theme_labels[g_theme_label_cnt] = l;
    g_theme_label_muted[g_theme_label_cnt] = muted || (col.full == C_DGRAY.full || col.full == C_LGRAY.full);
    g_theme_label_cnt++;
  }
  return l;
}

static lv_obj_t* bento_btn(lv_obj_t* p, const char* txt, int x, int y, int w, int h,
                           bool red, lv_event_cb_t cb, void* ud = nullptr, bool reg_theme = true) {
  lv_obj_t* b = lv_btn_create(p);
  lv_obj_set_pos(b, x, y); lv_obj_set_size(b, w, h);
  lv_obj_clear_flag(b, LV_OBJ_FLAG_CLICK_FOCUSABLE); // Cegah curi fokus textarea saat keyboard terbuka
  lv_obj_set_style_bg_color(b, red ? C_RED : C_IDLE, 0);
  lv_obj_set_style_bg_grad_color(b, red ? C_RED_DARK : C_BENTO_BOT, 0);
  lv_obj_set_style_bg_grad_dir(b, LV_GRAD_DIR_VER, 0);
  lv_obj_set_style_border_color(b, red ? C_RED : C_BORDER, 0);
  lv_obj_set_style_border_width(b, 1, 0);
  lv_obj_set_style_radius(b, 10, 0);
  lv_obj_set_style_shadow_width(b, 0, 0);
  lv_obj_set_style_pad_all(b, 4, 0);
  lv_obj_t* l = lv_label_create(b);
  lv_label_set_text(l, txt);
  lv_obj_set_style_text_font(l, FONT_XS, 0);
  lv_obj_set_style_text_color(l, C_WHITE, 0);
  lv_obj_center(l);
  if (!red && reg_theme && g_theme_idle_btn_cnt < MAX_THEME_BTNS) {
    g_theme_idle_btns[g_theme_idle_btn_cnt++] = b;
  }
  if (cb) lv_obj_add_event_cb(b, cb, LV_EVENT_CLICKED, ud);
  return b;
}

static void set_toggle_btn_style(lv_obj_t* b, bool active) {
  if (!b) return;
  lv_color_t idle_top = g_bright_mode ? C_BR_IDLE : C_IDLE;
  lv_color_t idle_bot = g_bright_mode ? C_BR_CARD_BOT : C_BENTO_BOT;
  lv_color_t idle_bdr = g_bright_mode ? C_BR_BORDER : C_BORDER;
  lv_color_t idle_txt = g_bright_mode ? C_BR_TEXT : C_WHITE;
  lv_obj_set_style_bg_color(b, active ? C_RED : idle_top, 0);
  lv_obj_set_style_bg_grad_color(b, active ? C_RED_DARK : idle_bot, 0);
  lv_obj_set_style_border_color(b, active ? C_RED : idle_bdr, 0);
  lv_obj_t* l = lv_obj_get_child(b, 0);
  if (l) lv_obj_set_style_text_color(l, active ? C_WHITE : idle_txt, 0);
}

static lv_obj_t* create_modern_arc(lv_obj_t* p, int x, int y, int size, int min_v, int max_v, lv_color_t ind_col) {
  lv_obj_t* a = lv_arc_create(p);
  lv_obj_set_pos(a, x, y); lv_obj_set_size(a, size, size);
  lv_arc_set_rotation(a, 150);
  lv_arc_set_bg_angles(a, 0, 240);
  lv_arc_set_range(a, min_v, max_v);
  lv_obj_remove_style(a, nullptr, LV_PART_KNOB);
  lv_obj_clear_flag(a, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_style_arc_color(a, C_IDLE, LV_PART_MAIN);
  lv_obj_set_style_arc_width(a, 8, LV_PART_MAIN);
  lv_obj_set_style_arc_color(a, ind_col, LV_PART_INDICATOR);
  lv_obj_set_style_arc_width(a, 8, LV_PART_INDICATOR);
  if (g_theme_arc_cnt < MAX_THEME_ARCS) g_theme_arcs[g_theme_arc_cnt++] = a;
  return a;
}

${generateKeyboardSectionCode(cfg)}

// ===================== PAGE SWITCHING & THREAD-SAFE EVENT HANDLERS =====================
static void go_page(int idx) {
  hide_global_keyboard();
  cur_page = idx;
  lv_color_t idle_bg  = g_bright_mode ? C_BR_IDLE : C_IDLE;
  lv_color_t idle_bdr = g_bright_mode ? C_BR_BORDER : C_BORDER;
  lv_color_t idle_txt = g_bright_mode ? C_BR_TEXT : C_WHITE;
  for (int i = 0; i < 8; i++) {
    lv_obj_t* lbl = lv_obj_get_child(nav_btns[i], 0);
    if (i == idx) {
      lv_obj_clear_flag(pages[i], LV_OBJ_FLAG_HIDDEN);
      lv_obj_set_style_bg_color(nav_btns[i], C_RED, 0);
      lv_obj_set_style_bg_grad_color(nav_btns[i], C_RED_DARK, 0);
      lv_obj_set_style_border_color(nav_btns[i], C_RED, 0);
      if (lbl) lv_obj_set_style_text_color(lbl, C_WHITE, 0);
    } else {
      lv_obj_add_flag(pages[i], LV_OBJ_FLAG_HIDDEN);
      lv_obj_set_style_bg_color(nav_btns[i], idle_bg, 0);
      lv_obj_set_style_bg_grad_color(nav_btns[i], idle_bg, 0);
      lv_obj_set_style_border_color(nav_btns[i], idle_bdr, 0);
      if (lbl) lv_obj_set_style_text_color(lbl, idle_txt, 0);
    }
  }
  refresh_ui(nullptr); // Perbarui halaman aktif seketika tanpa menunggu 300ms
}

static void on_nav(lv_event_t* e) { go_page((int)(intptr_t)lv_event_get_user_data(e)); }

static void on_action(lv_event_t* e) {
  const char* act = (const char*)lv_event_get_user_data(e);
  if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30))) {
    snprintf(T.cur_task, sizeof(T.cur_task), "Aksi aktif: %s", act);
    xSemaphoreGive(mtx);
  }
  JsonDocument doc;
  doc["action"] = act;
  queue_post_json("/api/action", doc);
  refresh_ui(nullptr);
}

static void on_toggle_sleep_watch(lv_event_t*) {
  bool next_st = false;
  if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30))) {
    T.sleep_watch_on = !T.sleep_watch_on;
    next_st = T.sleep_watch_on;
    xSemaphoreGive(mtx);
  }
  JsonDocument doc;
  doc["action"] = next_st ? "watch_sleep_on" : "watch_sleep_off";
  queue_post_json("/api/action", doc);
  refresh_ui(nullptr);
}

static void on_cam_mode(lv_event_t* e) {
  const char* m = (const char*)lv_event_get_user_data(e);
  if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30))) {
    strlcpy(T.cam_mode, m, sizeof(T.cam_mode));
    g_cam_hold_until = millis() + OPTIMISTIC_HOLD_MS;
    snprintf(T.cam_feedback, sizeof(T.cam_feedback), "Mode tampilan kamera diubah ke %s.", m);
    xSemaphoreGive(mtx);
  }
  JsonDocument doc;
  doc["mode"] = m;
  queue_post_json("/api/camera/stream_mode", doc);
  refresh_ui(nullptr);
}

static void on_cam_snap(lv_event_t*) {
  if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30))) {
    T.captured_photos++;
    snprintf(T.cam_feedback, sizeof(T.cam_feedback), "Snapshot tersimpan lokal (#%d).", T.captured_photos);
    xSemaphoreGive(mtx);
  }
  queue_post("/api/camera/snapshot", "{\\"mode\\":\\"yolo\\",\\"save\\":true}");
  refresh_ui(nullptr);
}

static void on_cam_telegram(lv_event_t*) {
  if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30))) {
    T.tg_sent++;
    snprintf(T.cam_feedback, sizeof(T.cam_feedback), "Snapshot YOLO dikirim ke Telegram (#%d).", T.tg_sent);
    xSemaphoreGive(mtx);
  }
  queue_post("/api/camera/send_telegram", "{\\"mode\\":\\"yolo\\",\\"include_yolo\\":true}");
  refresh_ui(nullptr);
}

static void on_face_angle(lv_event_t* e) {
  const char* ang = (const char*)lv_event_get_user_data(e);
  float dist_m = 0.86f;
  if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30))) {
    if (strcmp(ang, "left") == 0) T.ang_l = true;
    if (strcmp(ang, "front") == 0) T.ang_f = true;
    if (strcmp(ang, "right") == 0) T.ang_r = true;
    g_ang_hold_until = millis() + OPTIMISTIC_HOLD_MS;
    dist_m = T.face_dist_m;
    xSemaphoreGive(mtx);
  }
  JsonDocument doc;
  doc["angle"] = ang;
  doc["distance_m"] = roundf(dist_m * 100.0f) / 100.0f;
  queue_post_json("/api/face/capture_angle", doc);
  refresh_ui(nullptr);
}

static void on_toggle_eco_ram(lv_event_t*) {
  bool next_mode = false;
  if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30))) {
    T.hand_sim_mode = !T.hand_sim_mode;
    next_mode = T.hand_sim_mode;
    g_eco_ram_hold_until = millis() + OPTIMISTIC_HOLD_MS;
    xSemaphoreGive(mtx);
  }
  JsonDocument doc;
  doc["enable"] = next_mode;
  queue_post_json("/api/training_mode", doc);
  refresh_ui(nullptr);
}

static void on_cal_source(lv_event_t* e) {
  const char* s = (const char*)lv_event_get_user_data(e);
  if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30))) {
    strlcpy(T.cal_source, s, sizeof(T.cal_source));
    xSemaphoreGive(mtx);
  }
  JsonDocument doc;
  doc["source"] = s;
  queue_post_json("/api/calendar/filter", doc);
  refresh_ui(nullptr);
}

static void on_cal_sync(lv_event_t*) {
  if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30))) {
    T.gcal_synced = true;
    xSemaphoreGive(mtx);
  }
  queue_post("/api/calendar/sync", "{\\"provider\\":\\"google_calendar\\"}");
  refresh_ui(nullptr);
}

static void on_ha_device(lv_event_t* e) {
  int idx = (int)(intptr_t)lv_event_get_user_data(e);
  const char* ids[6] = {"ac_tamu","ac_kamar","lampu_tamu","lampu_kamar","lampu_dapur","lampu_teras"};
  if (idx < 0 || idx >= 6) return;
  bool next_state = false;
  if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30))) {
    T.ha_state[idx] = !T.ha_state[idx];
    next_state = T.ha_state[idx];
    xSemaphoreGive(mtx);
  }
  JsonDocument doc;
  doc["id"] = ids[idx];
  doc["state"] = next_state ? "ON" : "OFF";
  queue_post_json("/api/home_assistant/device", doc);
  refresh_ui(nullptr);
}

static void apply_lvgl_theme(bool bright) {
  g_bright_mode = bright;
  lv_obj_t* scr = lv_scr_act();
  lv_obj_set_style_bg_color(scr, bright ? C_BR_CANVAS : C_BLACK, 0);

  // 1. Kartu bento utama
  for (int i = 0; i < g_theme_card_cnt; i++) {
    lv_obj_t* c = g_theme_cards[i];
    if (!c) continue;
    lv_obj_set_style_bg_color(c, bright ? C_BR_CARD_TOP : C_BENTO_TOP, 0);
    lv_obj_set_style_bg_grad_color(c, bright ? C_BR_CARD_BOT : C_BENTO_BOT, 0);
    lv_obj_set_style_border_color(c, bright ? C_BR_BORDER : C_BORDER, 0);
  }
  if (g_pwd_modal) lv_obj_set_style_border_color(g_pwd_modal, C_RED, 0);

  // 2. Sub-kotak / viewport / metric tiles
  for (int i = 0; i < g_theme_sub_cnt; i++) {
    lv_obj_t* s = g_theme_subs[i];
    if (!s) continue;
    lv_obj_set_style_bg_color(s, bright ? C_BR_SUB : C_SUB, 0);
    lv_obj_set_style_border_color(s, bright ? C_BR_BORDER : C_BORDER, 0);
  }
  if (lbl_face_dist_box) lv_obj_set_style_border_color(lbl_face_dist_box, C_RED, 0);

  // 3. Label teks utama & muted
  for (int i = 0; i < g_theme_label_cnt; i++) {
    lv_obj_t* l = g_theme_labels[i];
    if (!l) continue;
    lv_obj_set_style_text_color(l, g_theme_label_muted[i] ? (bright ? C_BR_MUTED : C_DGRAY) : (bright ? C_BR_TEXT : C_WHITE), 0);
  }

  // 4. Textarea input
  for (int i = 0; i < g_theme_input_cnt; i++) {
    lv_obj_t* ta = g_theme_inputs[i];
    if (!ta) continue;
    lv_obj_set_style_bg_color(ta, bright ? C_BR_SUB : C_SUB, 0);
    lv_obj_set_style_text_color(ta, bright ? C_BR_TEXT : C_WHITE, 0);
    lv_obj_set_style_border_color(ta, bright ? C_BR_BORDER : C_BORDER, 0);
  }

  // 5. Tombol sekunder statis
  for (int i = 0; i < g_theme_idle_btn_cnt; i++) {
    lv_obj_t* b = g_theme_idle_btns[i];
    if (!b) continue;
    lv_obj_set_style_bg_color(b, bright ? C_BR_IDLE : C_IDLE, 0);
    lv_obj_set_style_bg_grad_color(b, bright ? C_BR_CARD_BOT : C_BENTO_BOT, 0);
    lv_obj_set_style_border_color(b, bright ? C_BR_BORDER : C_BORDER, 0);
    lv_obj_t* l = lv_obj_get_child(b, 0);
    if (l) lv_obj_set_style_text_color(l, bright ? C_BR_TEXT : C_WHITE, 0);
  }

  // 6. Widget khusus (header mask, 3D SLAM lines/obstacles, arc, bar, chart, theme buttons, keyboard)
  if (g_hdr_mask) lv_obj_set_style_bg_color(g_hdr_mask, bright ? C_BR_CANVAS : C_BLACK, 0);
  for (int i = 0; i < 5; i++) {
    if (slam_grid_lines[i]) lv_obj_set_style_line_color(slam_grid_lines[i], bright ? C_BR_BORDER : C_BORDER, 0);
  }
  for (int i = 0; i < 2; i++) {
    if (slam_side_lines[i]) lv_obj_set_style_line_color(slam_side_lines[i], bright ? C_BR_BORDER : C_BORDER, 0);
  }
  if (slam_obj_l) lv_obj_set_style_bg_color(slam_obj_l, bright ? C_BR_MUTED : C_LGRAY, 0);
  if (slam_obj_r) lv_obj_set_style_bg_color(slam_obj_r, bright ? C_BR_MUTED : C_LGRAY, 0);
  for (int i = 0; i < g_theme_arc_cnt; i++) {
    if (g_theme_arcs[i]) lv_obj_set_style_arc_color(g_theme_arcs[i], bright ? C_BR_IDLE : C_IDLE, LV_PART_MAIN);
  }
  if (bar_sleep)     lv_obj_set_style_bg_color(bar_sleep,     bright ? C_BR_IDLE : C_IDLE, LV_PART_MAIN);
  if (bar_face_dist) lv_obj_set_style_bg_color(bar_face_dist, bright ? C_BR_IDLE : C_IDLE, LV_PART_MAIN);
  if (wh_chart) {
    lv_obj_set_style_bg_color(wh_chart, bright ? C_BR_SUB : C_SUB, 0);
    lv_obj_set_style_border_color(wh_chart, bright ? C_BR_BORDER : C_BORDER, 0);
    lv_obj_set_style_line_color(wh_chart, bright ? C_BR_BORDER : C_BORDER, LV_PART_MAIN);
  }
  for (int i = 0; i < 8; i++) {
    if (cell_bars[i]) {
      lv_obj_set_style_bg_color(cell_bars[i], bright ? C_BR_SUB : C_SUB, LV_PART_MAIN);
      lv_obj_set_style_border_color(cell_bars[i], bright ? C_BR_BORDER : C_BORDER, LV_PART_MAIN);
    }
  }
  set_toggle_btn_style(btn_theme_dark, !bright);
  set_toggle_btn_style(btn_theme_bright, bright);
  if (g_kb) {
    lv_obj_set_style_bg_color(g_kb, bright ? C_BR_CANVAS : C_BLACK, 0);
    lv_obj_set_style_bg_color(g_kb, bright ? C_BR_CARD_TOP : C_BENTO_TOP, LV_PART_ITEMS);
    lv_obj_set_style_text_color(g_kb, bright ? C_BR_TEXT : C_WHITE, LV_PART_ITEMS);
  }
  go_page(cur_page);

  JsonDocument doc;
  doc["theme_mode"] = bright ? "bright" : "dark";
  queue_post_json("/api/settings", doc);
}

static void on_toggle_service(lv_event_t* e) {
  const char* svc = (const char*)lv_event_get_user_data(e);
  JsonDocument doc;
  doc["service"] = svc;
  uint32_t hold_until = millis() + OPTIMISTIC_HOLD_MS;
  if (strcmp(svc, "all") == 0) {
    bool any_on = false;
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30))) {
      for (int i = 0; i < 6; i++) if (T.systemd[i].active) any_on = true;
      for (int i = 0; i < 6; i++) {
        T.systemd[i].active = !any_on;
        g_svc_hold_until[i] = hold_until;
      }
      xSemaphoreGive(mtx);
    }
    doc["enable"] = !any_on;
  } else {
    bool next_en = false;
    bool found = false;
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30))) {
      for (int i = 0; i < 6; i++) {
        if (strcmp(T.systemd[i].name, svc) == 0) {
          T.systemd[i].active = !T.systemd[i].active;
          g_svc_hold_until[i] = hold_until;
          next_en = T.systemd[i].active;
          found = true;
          break;
        }
      }
      xSemaphoreGive(mtx);
    }
    if (found) doc["enable"] = next_en;
    else doc["action"] = "toggle";
  }
  queue_post_json("/api/service/toggle", doc);
  refresh_ui(nullptr);
}

static void on_request_power(lv_event_t* e) {
  const char* act = (const char*)lv_event_get_user_data(e);
  strlcpy(g_pending_power_act, act, sizeof(g_pending_power_act));
  if (g_ta_sys_pwd) lv_textarea_set_text(g_ta_sys_pwd, "");
  bool is_online = false;
  if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30))) {
    is_online = T.online;
    xSemaphoreGive(mtx);
  }
  uint32_t now = millis();
  if (g_lbl_pwd_status) {
    if (!is_online) {
      lv_label_set_text(g_lbl_pwd_status, "Jetson OFFLINE! Perintah daya ditolak saat offline.");
    } else if (g_pwd_lock_until_ms != 0 && (int32_t)(g_pwd_lock_until_ms - now) > 0) {
      uint32_t rem = (g_pwd_lock_until_ms - now + 999) / 1000;
      lv_label_set_text_fmt(g_lbl_pwd_status, "Terkunci! Tunggu %lu detik lagi.", (unsigned long)rem);
    } else {
      lv_label_set_text_fmt(g_lbl_pwd_status, "Aksi: %s - diverifikasi Jetson (salah 3x kunci 60d).", act);
    }
  }
  if (g_pwd_modal) {
    lv_obj_clear_flag(g_pwd_modal, LV_OBJ_FLAG_HIDDEN);
    lv_obj_move_foreground(g_pwd_modal);
  }
  if (g_ta_sys_pwd) show_global_keyboard(g_ta_sys_pwd);
}

// ===================== DYNAMIC 3D PERSPECTIVE SLAM ANIMATOR (180ms, PAGE 0 ONLY) =====================
static void animate_slam_3d(lv_timer_t*) {
  if (!g_ui_ready || cur_page != 0) return;

  bool motion_ok = true;
  float f_m = 1.24f, l_m = 0.88f, r_m = 1.12f;
  if (xSemaphoreTake(mtx, pdMS_TO_TICKS(10))) {
    motion_ok = T.motion_ok;
    f_m = T.f_m;
    l_m = T.l_m;
    r_m = T.r_m;
    xSemaphoreGive(mtx);
  }

  slam_phase = fmodf(slam_phase + (motion_ok ? 0.14f : 0.04f), 1.0f);
  // 5 garis horizontal perspektif 3D bergerak menuju robot (cx = 135, y = 26..196)
  for (int i = 0; i < 5; i++) {
    float p = fmodf(((float)i / 5.0f) + slam_phase * 0.2f, 1.0f);
    int y = 26 + (int)(powf(p, 1.75f) * 168.0f);
    int spread = 26 + (int)(powf(p, 1.25f) * 100.0f);
    slam_pts[i][0] = {(lv_coord_t)(135 - spread), (lv_coord_t)y};
    slam_pts[i][1] = {(lv_coord_t)(135 + spread), (lv_coord_t)y};
    lv_line_set_points(slam_grid_lines[i], slam_pts[i], 2);
  }
  // Sapuan LiDAR 3D dari posisi robot (135, 206)
  float a = sinf(slam_phase * 6.2831f) * 0.85f;
  sweep_pts[0] = {135, 204};
  sweep_pts[1] = {(lv_coord_t)(135 + (int)(sinf(a) * 102)), (lv_coord_t)(204 - (int)(cosf(a) * 156))};
  lv_line_set_points(slam_sweep_line, sweep_pts, 2);

  // Obstacle F/L/R dinamis di dalam slam_vp (270x232)
  int fy = 156 - (int)(fminf(2.4f, fmaxf(0.25f, f_m)) * 46.0f);
  lv_obj_set_pos(slam_obj_f, 109, fy);
  lv_obj_set_style_bg_color(slam_obj_f, f_m < 0.65f ? C_RED : (g_bright_mode ? C_BR_TEXT : C_WHITE), 0);
  lv_obj_set_pos(slam_obj_l, 16 + (int)(fminf(2.0f, l_m) * 18.0f), 104);
  lv_obj_set_pos(slam_obj_r, 240 - (int)(fminf(2.0f, r_m) * 18.0f), 104);
}

// ===================== BUILD 8-PAGE FUTURISTIC TESLA/BYD COCKPIT UI =====================
static void build_ui() {
  lv_obj_t* scr = lv_scr_act();
  lv_obj_set_style_bg_color(scr, C_BLACK, 0);
  lv_obj_clear_flag(scr, LV_OBJ_FLAG_SCROLLABLE);

  // 1. LEFT NAV RAIL (8 Icons, 56x464, pad_all=6 -> inner 44x452)
  lv_obj_t* rail = bento_card(scr, 8, 8, 56, 464);
  lv_obj_set_style_pad_all(rail, 6, 0);
  lv_obj_t* qbox = lv_obj_create(rail);
  lv_obj_set_pos(qbox, 2, 0); lv_obj_set_size(qbox, 40, 34);
  lv_obj_set_style_pad_all(qbox, 0, 0);
  lv_obj_set_style_bg_color(qbox, C_RED, 0);
  lv_obj_set_style_bg_grad_color(qbox, C_RED_DARK, 0);
  lv_obj_set_style_bg_grad_dir(qbox, LV_GRAD_DIR_VER, 0);
  lv_obj_set_style_radius(qbox, 10, 0);
  lv_obj_set_style_border_width(qbox, 0, 0);
  lv_obj_clear_flag(qbox, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_t* ql = lv_label_create(qbox);
  lv_label_set_text(ql, "Q");
  lv_obj_set_style_text_font(ql, FONT_LG, 0);
  lv_obj_set_style_text_color(ql, C_WHITE, 0);
  lv_obj_center(ql);

  const char* nav_ic[8] = {
    LV_SYMBOL_GPS, LV_SYMBOL_CHARGE, LV_SYMBOL_VIDEO, LV_SYMBOL_EYE_OPEN,
    LV_SYMBOL_LIST, LV_SYMBOL_BELL, LV_SYMBOL_BATTERY_FULL, LV_SYMBOL_SETTINGS
  };
  for (int i = 0; i < 8; i++) {
    nav_btns[i] = bento_btn(rail, nav_ic[i], 2, 42 + i * 51, 40, 44, i == 0, on_nav, (void*)(intptr_t)i, false);
  }

  // 2. TOP STATUS BAR DI lv_layer_top() (720x48 di dalam mask 720x62 agar Page 5 tidak menutupi header)
  g_hdr_mask = lv_obj_create(lv_layer_top());
  lv_obj_set_pos(g_hdr_mask, 72, 0); lv_obj_set_size(g_hdr_mask, 720, 62);
  lv_obj_set_style_bg_color(g_hdr_mask, C_BLACK, 0);
  lv_obj_set_style_border_width(g_hdr_mask, 0, 0);
  lv_obj_set_style_radius(g_hdr_mask, 0, 0);
  lv_obj_set_style_pad_all(g_hdr_mask, 0, 0);
  lv_obj_clear_flag(g_hdr_mask, LV_OBJ_FLAG_SCROLLABLE);

  lv_obj_t* hdr = bento_card(g_hdr_mask, 0, 8, 720, 48);
  lv_obj_set_style_pad_all(hdr, 0, 0);
  bento_label(hdr, "X-Long Q", FONT_LG, C_WHITE, 14, 12);
  hdr_state_box = lv_obj_create(hdr);
  lv_obj_set_pos(hdr_state_box, 124, 10); lv_obj_set_size(hdr_state_box, 152, 28);
  lv_obj_set_style_pad_all(hdr_state_box, 0, 0);
  lv_obj_set_style_radius(hdr_state_box, 8, 0);
  lv_obj_set_style_border_width(hdr_state_box, 0, 0);
  lv_obj_clear_flag(hdr_state_box, LV_OBJ_FLAG_SCROLLABLE);
  hdr_state_lbl = lv_label_create(hdr_state_box);
  lv_label_set_text(hdr_state_lbl, "DEMO / OFFLINE");
  lv_obj_set_style_text_font(hdr_state_lbl, FONT_XS, 0);
  lv_obj_center(hdr_state_lbl);

  hdr_net = bento_label(hdr, "WIFI: XLong-2.4G (-52dBm)", FONT_XS, C_LGRAY, 286, 16, true);
  lv_label_set_long_mode(hdr_net, LV_LABEL_LONG_DOT);
  lv_obj_set_width(hdr_net, 230);

  hdr_owner = bento_label(hdr, "85% | 7.0G  Hi, Ray", FONT_XS, C_WHITE, 522, 16);
  lv_obj_set_width(hdr_owner, 186);
  lv_obj_set_style_text_align(hdr_owner, LV_TEXT_ALIGN_RIGHT, 0);

  // 3. CREATE 8 PAGE CONTAINERS (720x408)
  for (int i = 0; i < 8; i++) {
    pages[i] = lv_obj_create(scr);
    lv_obj_set_pos(pages[i], 72, 64); lv_obj_set_size(pages[i], 720, 408);
    lv_obj_set_style_bg_opa(pages[i], LV_OPA_TRANSP, 0);
    lv_obj_set_style_border_width(pages[i], 0, 0);
    lv_obj_set_style_pad_all(pages[i], 0, 0);
    lv_obj_clear_flag(pages[i], LV_OBJ_FLAG_SCROLLABLE);
    if (i != 0) lv_obj_add_flag(pages[i], LV_OBJ_FLAG_HIDDEN);
  }

  // ==================== PAGE 0: 3D AUTOPILOT SLAM & DRIVE ====================
  lv_obj_t* p0_slam = bento_card(pages[0], 0, 0, 294, 408); // inner 270x384
  bento_label(p0_slam, "3D AUTOPILOT SLAM", FONT_XS, C_DGRAY, 0, 0, true);
  slam_vp = bento_subbox(p0_slam, 0, 20, 270, 232, 0);
  // Garis tepi perspektif jalan 3D
  slam_rail_pts[0][0] = {109, 26}; slam_rail_pts[0][1] = {9, 196};
  slam_rail_pts[1][0] = {161, 26}; slam_rail_pts[1][1] = {261, 196};
  for (int i = 0; i < 2; i++) {
    slam_side_lines[i] = lv_line_create(slam_vp);
    lv_line_set_points(slam_side_lines[i], slam_rail_pts[i], 2);
    lv_obj_set_style_line_color(slam_side_lines[i], C_BORDER, 0);
    lv_obj_set_style_line_width(slam_side_lines[i], 1, 0);
  }
  for (int i = 0; i < 5; i++) {
    slam_grid_lines[i] = lv_line_create(slam_vp);
    lv_obj_set_style_line_color(slam_grid_lines[i], C_BORDER, 0);
    lv_obj_set_style_line_width(slam_grid_lines[i], 1, 0);
  }
  slam_sweep_line = lv_line_create(slam_vp);
  lv_obj_set_style_line_color(slam_sweep_line, C_RED, 0);
  lv_obj_set_style_line_width(slam_sweep_line, 2, 0);
  // Penanda robot di bawah tengah
  slam_bot = lv_obj_create(slam_vp);
  lv_obj_set_pos(slam_bot, 123, 198); lv_obj_set_size(slam_bot, 24, 16);
  lv_obj_set_style_pad_all(slam_bot, 0, 0);
  lv_obj_set_style_radius(slam_bot, 8, 0);
  lv_obj_set_style_bg_color(slam_bot, C_RED, 0);
  lv_obj_set_style_border_color(slam_bot, C_WHITE, 0);
  lv_obj_set_style_border_width(slam_bot, 2, 0);
  lv_obj_clear_flag(slam_bot, LV_OBJ_FLAG_SCROLLABLE);

  slam_obj_f = lv_obj_create(slam_vp); lv_obj_set_size(slam_obj_f, 52, 14); lv_obj_set_style_radius(slam_obj_f, 4, 0); lv_obj_set_style_border_width(slam_obj_f, 0, 0); lv_obj_set_style_pad_all(slam_obj_f, 0, 0);
  slam_obj_l = lv_obj_create(slam_vp); lv_obj_set_size(slam_obj_l, 14, 38); lv_obj_set_style_bg_color(slam_obj_l, C_LGRAY, 0); lv_obj_set_style_radius(slam_obj_l, 4, 0); lv_obj_set_style_border_width(slam_obj_l, 0, 0); lv_obj_set_style_pad_all(slam_obj_l, 0, 0);
  slam_obj_r = lv_obj_create(slam_vp); lv_obj_set_size(slam_obj_r, 14, 38); lv_obj_set_style_bg_color(slam_obj_r, C_LGRAY, 0); lv_obj_set_style_radius(slam_obj_r, 4, 0); lv_obj_set_style_border_width(slam_obj_r, 0, 0); lv_obj_set_style_pad_all(slam_obj_r, 0, 0);

  lv_obj_t* p0_dist_box = bento_subbox(p0_slam, 0, 260, 270, 56, 6);
  lbl_slam_dist = bento_label(p0_dist_box, "F 1.24m  |  B 1.84m\\nL 0.88m  |  R 1.12m", FONT_XS, C_WHITE, 0, 4, false, 256);

  lv_obj_t* p0_imu_box = bento_subbox(p0_slam, 0, 324, 270, 58, 6);
  bento_label(p0_imu_box, "IMU ORIENTATION & SAFETY", FONT_XS, C_DGRAY, 0, 0, true);
  lbl_slam_imu = bento_label(p0_imu_box, "Roll +1.2 | Pitch -0.8 | AMAN", FONT_XS, C_WHITE, 0, 20, false, 256);

  lv_obj_t* p0_g1 = bento_card(pages[0], 304, 0, 202, 206); // inner 178x182
  bento_label(p0_g1, "DDSM115 DRIVE", FONT_XS, C_DGRAY, 0, 0, true);
  arc_speed = create_modern_arc(p0_g1, 31, 18, 116, 0, 150, C_RED);
  lbl_speed = bento_label(p0_g1, "0.36 m/s", FONT_SM, C_WHITE, 14, 62, false, 150);
  lv_obj_set_style_text_align(lbl_speed, LV_TEXT_ALIGN_CENTER, 0);
  lbl_ddsm_sub = bento_label(p0_g1, "54/54 RPM | 32C", FONT_XS, C_LGRAY, 0, 144, true, 178);
  lv_obj_set_style_text_align(lbl_ddsm_sub, LV_TEXT_ALIGN_CENTER, 0);

  lv_obj_t* p0_g2 = bento_card(pages[0], 516, 0, 204, 206); // inner 180x182
  bento_label(p0_g2, "DALY BMS 8S", FONT_XS, C_DGRAY, 0, 0, true);
  arc_soc = create_modern_arc(p0_g2, 32, 18, 116, 0, 100, C_RED);
  lbl_soc = bento_label(p0_g2, "85%", FONT_LG, C_WHITE, 15, 58, false, 150);
  lv_obj_set_style_text_align(lbl_soc, LV_TEXT_ALIGN_CENTER, 0);
  lbl_soc_sub = bento_label(p0_g2, "26.5V | 184Wh | 9.0j", FONT_XS, C_LGRAY, 0, 144, true, 180);
  lv_obj_set_style_text_align(lbl_soc_sub, LV_TEXT_ALIGN_CENTER, 0);

  lv_obj_t* p0_bot = bento_card(pages[0], 304, 216, 416, 192); // inner 392x168
  bento_label(p0_bot, "RINGKASAN DAYA, RAM & TUGAS AKTIF", FONT_XS, C_DGRAY, 0, 0, true);
  lv_obj_t* p0_t1 = bento_subbox(p0_bot, 0, 20, 126, 52, 6);
  bento_label(p0_t1, "DAYA LIVE", FONT_XS, C_DGRAY, 0, 0, true);
  lbl_p0_pwr = bento_label(p0_t1, "58W | 26.5V", FONT_XS, C_WHITE, 0, 18, false, 112);

  lv_obj_t* p0_t2 = bento_subbox(p0_bot, 133, 20, 126, 52, 6);
  bento_label(p0_t2, "SUHU BATT", FONT_XS, C_DGRAY, 0, 0, true);
  lbl_p0_batt = bento_label(p0_t2, "31.4C | -2.2A", FONT_XS, C_WHITE, 0, 18, false, 112);

  lv_obj_t* p0_t3 = bento_subbox(p0_bot, 266, 20, 126, 52, 6);
  bento_label(p0_t3, "RAM JETSON", FONT_XS, C_DGRAY, 0, 0, true);
  lbl_p0_ram = bento_label(p0_t3, "Avail 7.0 GiB", FONT_XS, C_WHITE, 0, 18, false, 112);

  lv_obj_t* p0_task_box = bento_subbox(p0_bot, 0, 80, 392, 86, 8);
  bento_label(p0_task_box, "AKTIVITAS & JADWAL BERIKUTNYA", FONT_XS, C_DGRAY, 0, 0, true);
  lbl_p0_task = bento_label(p0_task_box, "Standby Penjaga Ruangan & Lansia", FONT_SM, C_WHITE, 0, 18, false, 374);
  lbl_p0_next = bento_label(p0_task_box, "Next: 22:00 Minum Obat Malam", FONT_XS, C_LGRAY, 0, 46, true, 374);

  // ==================== PAGE 1: 60GHz VITALS, QUALITY SLEEP & THERMAL IR ====================
  lv_obj_t* p1_v = bento_card(pages[1], 0, 0, 430, 408); // inner 406x384
  bento_label(p1_v, "RADAR 60GHz VITALS & QUALITY SLEEP", FONT_XS, C_DGRAY, 0, 0, true);
  arc_bpm = create_modern_arc(p1_v, 20, 24, 164, 40, 160, C_RED);
  lbl_bpm = bento_label(p1_v, "74 BPM", FONT_LG, C_WHITE, 22, 84, false, 160);
  lv_obj_set_style_text_align(lbl_bpm, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_t* l_hr = bento_label(p1_v, "DETAK JANTUNG", FONT_XS, C_DGRAY, 22, 114, true, 160);
  lv_obj_set_style_text_align(l_hr, LV_TEXT_ALIGN_CENTER, 0);

  arc_breath = create_modern_arc(p1_v, 222, 24, 164, 6, 32, C_RED);
  lbl_breath = bento_label(p1_v, "16 RPM", FONT_LG, C_WHITE, 224, 84, false, 160);
  lv_obj_set_style_text_align(lbl_breath, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_t* l_br = bento_label(p1_v, "PERNAPASAN", FONT_XS, C_DGRAY, 224, 114, true, 160);
  lv_obj_set_style_text_align(l_br, LV_TEXT_ALIGN_CENTER, 0);

  lv_obj_t* p1_sleep_box = bento_subbox(p1_v, 0, 200, 406, 182, 10);
  bento_label(p1_sleep_box, "QUALITY SLEEP SCORE (60GHz)", FONT_XS, C_DGRAY, 0, 4, true);
  lbl_sleep_score = bento_label(p1_sleep_box, "88 / 100", FONT_LG, C_RED, 286, 0);
  lv_obj_set_width(lbl_sleep_score, 98);
  lv_obj_set_style_text_align(lbl_sleep_score, LV_TEXT_ALIGN_RIGHT, 0);
  bar_sleep = lv_bar_create(p1_sleep_box);
  lv_obj_set_pos(bar_sleep, 0, 28); lv_obj_set_size(bar_sleep, 384, 14);
  lv_bar_set_range(bar_sleep, 0, 100);
  lv_bar_set_value(bar_sleep, 88, LV_ANIM_OFF);
  lv_obj_set_style_bg_color(bar_sleep, C_IDLE, LV_PART_MAIN);
  lv_obj_set_style_bg_color(bar_sleep, C_RED, LV_PART_INDICATOR);
  lv_obj_set_style_radius(bar_sleep, 7, LV_PART_MAIN);
  lv_obj_set_style_radius(bar_sleep, 7, LV_PART_INDICATOR);
  lbl_sleep_detail = bento_label(p1_sleep_box, "Tidur 22:15 - 05:35 | Durasi 7j 20m | Skor 88", FONT_SM, C_WHITE, 0, 52, false, 384);
  bento_label(p1_sleep_box, "Deep 3j 10m | Light 3j 05m | REM 1j 05m | Sangat Baik", FONT_XS, C_LGRAY, 0, 82, true, 384);
  btn_sleep_watch = bento_btn(p1_sleep_box, "Watch Sleep", 0, 122, 168, 36, true, on_toggle_sleep_watch, nullptr, false);
  lbl_sleep_watch_st = bento_label(p1_sleep_box, "Monitoring: Standby", FONT_XS, C_LGRAY, 180, 130, true, 204);

  lv_obj_t* p1_t = bento_card(pages[1], 440, 0, 280, 408); // inner 256x384
  bento_label(p1_t, "THERMAL IR MI0802", FONT_XS, C_DGRAY, 0, 0, true);
  lbl_bodyc = bento_label(p1_t, "36.6 C", FONT_XL, C_WHITE, 0, 22);
  p1_fever_badge = lv_obj_create(p1_t);
  lv_obj_set_pos(p1_fever_badge, 0, 62); lv_obj_set_size(p1_fever_badge, 146, 26);
  lv_obj_set_style_pad_all(p1_fever_badge, 0, 0);
  lv_obj_set_style_radius(p1_fever_badge, 8, 0);
  lv_obj_set_style_border_width(p1_fever_badge, 0, 0);
  lv_obj_set_style_bg_color(p1_fever_badge, C_IDLE, 0);
  lv_obj_clear_flag(p1_fever_badge, LV_OBJ_FLAG_SCROLLABLE);
  lbl_fever_status = lv_label_create(p1_fever_badge);
  lv_label_set_text(lbl_fever_status, "SUHU NORMAL");
  lv_obj_set_style_text_font(lbl_fever_status, FONT_XS, 0);
  lv_obj_set_style_text_color(lbl_fever_status, C_WHITE, 0);
  lv_obj_center(lbl_fever_status);
  lbl_subj = bento_label(p1_t, "Subjek: Raymond", FONT_SM, C_LGRAY, 0, 96, true, 256);

  lv_obj_t* p1_therm_box = bento_subbox(p1_t, 0, 126, 256, 204, 10);
  const int heat_map[16] = {
    0, 1, 1, 0,
    1, 2, 2, 1,
    1, 2, 2, 1,
    0, 1, 1, 0
  };
  for (int i = 0; i < 16; i++) {
    int col = i % 4, row = i / 4;
    therm_cells[i] = lv_obj_create(p1_therm_box);
    lv_obj_set_pos(therm_cells[i], col * 60, row * 46);
    lv_obj_set_size(therm_cells[i], 54, 40);
    lv_obj_set_style_pad_all(therm_cells[i], 0, 0);
    lv_obj_set_style_radius(therm_cells[i], 6, 0);
    lv_obj_set_style_border_width(therm_cells[i], 0, 0);
    lv_obj_clear_flag(therm_cells[i], LV_OBJ_FLAG_SCROLLABLE);
    lv_color_t hc = (heat_map[i] == 2) ? C_RED : (heat_map[i] == 1 ? C_HEAT_MID : C_HEAT_LOW);
    lv_obj_set_style_bg_color(therm_cells[i], hc, 0);
  }
  bento_label(p1_t, "Min 24.8C | Fall Guard Aktif | Max 36.9C", FONT_XS, C_DGRAY, 0, 340, true, 256);

  // ==================== PAGE 2: ORBBEC STREAM, YOLO & TELEGRAM ====================
  lv_obj_t* p2_vid = bento_card(pages[2], 0, 0, 456, 408); // inner 432x384
  bento_label(p2_vid, "ORBBEC STREAM & YOLO", FONT_XS, C_DGRAY, 0, 6, true);
  btn_cam_yolo  = bento_btn(p2_vid, "YOLO",   216, 0, 66, 28, true,  on_cam_mode, (void*)"yolo",  false);
  btn_cam_raw   = bento_btn(p2_vid, "Kamera", 288, 0, 70, 28, false, on_cam_mode, (void*)"raw",   false);
  btn_cam_depth = bento_btn(p2_vid, "Depth",  364, 0, 68, 28, false, on_cam_mode, (void*)"depth", false);

  lv_obj_t* cam_vp = bento_subbox(p2_vid, 0, 36, 432, 346, 10); // inner 412x326
  lv_obj_t* p2_live_badge = lv_obj_create(cam_vp);
  lv_obj_set_pos(p2_live_badge, 0, 0); lv_obj_set_size(p2_live_badge, 114, 24);
  lv_obj_set_style_pad_all(p2_live_badge, 0, 0);
  lv_obj_set_style_radius(p2_live_badge, 6, 0);
  lv_obj_set_style_border_width(p2_live_badge, 0, 0);
  lv_obj_set_style_bg_color(p2_live_badge, C_RED, 0);
  lv_obj_clear_flag(p2_live_badge, LV_OBJ_FLAG_SCROLLABLE);
  lbl_cam_fps = lv_label_create(p2_live_badge);
  lv_label_set_text(lbl_cam_fps, "LIVE 28 FPS");
  lv_obj_set_style_text_font(lbl_cam_fps, FONT_XS, 0);
  lv_obj_set_style_text_color(lbl_cam_fps, C_WHITE, 0);
  lv_obj_center(lbl_cam_fps);

  lbl_cam_mode_badge = bento_label(cam_vp, "MODE: YOLO | DETEKSI: 3", FONT_XS, C_LGRAY, 122, 4, true, 288);
  lv_obj_set_style_text_align(lbl_cam_mode_badge, LV_TEXT_ALIGN_RIGHT, 0);

  // Kotak reticle deteksi YOLO
  lv_obj_t* p2_yolo_box = lv_obj_create(cam_vp);
  lv_obj_set_pos(p2_yolo_box, 36, 44);
  lv_obj_set_size(p2_yolo_box, 340, 184);
  lv_obj_set_style_bg_opa(p2_yolo_box, LV_OPA_TRANSP, 0);
  lv_obj_set_style_border_color(p2_yolo_box, C_RED, 0);
  lv_obj_set_style_border_width(p2_yolo_box, 2, 0);
  lv_obj_set_style_radius(p2_yolo_box, 10, 0);
  lv_obj_set_style_pad_all(p2_yolo_box, 10, 0);
  lv_obj_clear_flag(p2_yolo_box, LV_OBJ_FLAG_SCROLLABLE);
  bento_label(p2_yolo_box, "YOLO TARGET LOCK", FONT_XS, C_RED, 0, 0);
  lbl_cam_yolo = bento_label(p2_yolo_box, "person 96% (1.24m)", FONT_LG, C_WHITE, 0, 34, false, 316);
  lbl_cam_yolo_sub = bento_label(p2_yolo_box, "Objek aktif: 3 | Orbbec RGB-D Depth Fusion", FONT_XS, C_LGRAY, 0, 102, true, 316);

  lv_obj_t* p2_url_box = bento_subbox(cam_vp, 0, 244, 412, 80, 8);
  bento_label(p2_url_box, "ENDPOINT STREAM ORBBEC (:5000)", FONT_XS, C_DGRAY, 0, 0, true);
  bento_label(p2_url_box, "http://${cfg.jetsonHost}:5000/yolo_feed", FONT_XS, C_WHITE, 0, 18, false, 394);
  lbl_cam_hud = bento_label(p2_url_box, "Mode: yolo | Telegram: 2x | Snapshot siap", FONT_XS, C_LGRAY, 0, 42, true, 394);

  lv_obj_t* p2_ctl = bento_card(pages[2], 466, 0, 254, 408); // inner 230x384
  bento_label(p2_ctl, "AKSI FOTO & TELEGRAM", FONT_XS, C_DGRAY, 0, 0, true);
  bento_btn(p2_ctl, "Ambil Foto (Snapshot)", 0, 26, 230, 48, false, on_cam_snap);
  bento_btn(p2_ctl, "Kirim ke Telegram",     0, 84, 230, 48, true,  on_cam_telegram);
  lv_obj_t* p2_tg_box = bento_subbox(p2_ctl, 0, 144, 230, 68, 10);
  bento_label(p2_tg_box, "TERKIRIM KE TELEGRAM", FONT_XS, C_DGRAY, 0, 0, true);
  lbl_cam_tg_cnt = bento_label(p2_tg_box, "2 Foto", FONT_LG, C_RED, 0, 22);
  lv_obj_t* p2_fb_box = bento_subbox(p2_ctl, 0, 222, 230, 160, 10);
  bento_label(p2_fb_box, "STATUS STREAM & BOT", FONT_XS, C_DGRAY, 0, 0, true);
  lbl_cam_fb = bento_label(p2_fb_box, "Stream demo aktif - siap ambil foto / kirim Telegram.", FONT_XS, C_LGRAY, 0, 22, true, 208);

  // ==================== PAGE 3: FACE ENROLLMENT & WAREHOUSE INVENTORY ====================
  lv_obj_t* p3_top = bento_card(pages[3], 0, 0, 720, 134); // inner 696x110
  bento_label(p3_top, "DAFTAR WAJAH & INVENTORY PENYIMPANAN BARANG", FONT_XS, C_WHITE, 0, 0);
  g_ta_face_name = bento_textarea(p3_top, 0, 20, 200, 38, "Nama wajah baru...", ${cfg.maxNameLen});
  bento_btn(p3_top, "Simpan Wajah", 206, 20, 106, 38, true, [](lv_event_t*) {
    hide_global_keyboard();
    trigger_enroll_from_ui();
  });
  g_ta_inv_name = bento_textarea(p3_top, 322, 20, 118, 38, "Nama barang", 28);
  g_ta_inv_loc  = bento_textarea(p3_top, 446, 20, 118, 38, "Lokasi rak", 28);
  bento_btn(p3_top, "Foto", 570, 20, 56, 38, false, [](lv_event_t*) {
    trigger_inventory_photo_from_ui();
  });
  bento_btn(p3_top, "Simpan", 632, 20, 64, 38, true, [](lv_event_t*) {
    hide_global_keyboard();
    trigger_inventory_save_from_ui();
  });
  g_lbl_face_status = bento_label(p3_top, "Ambil sudut Kiri/Depan/Kanan atau simpan barang + lokasi.", FONT_XS, C_LGRAY, 0, 68, true, 696);

  lv_obj_t* p3_cam = bento_card(pages[3], 0, 144, 434, 264); // inner 410x240
  bento_label(p3_cam, "PANDUAN JARAK & 3 SUDUT WAJAH", FONT_XS, C_DGRAY, 0, 0, true);
  lbl_face_dist_box = bento_subbox(p3_cam, 0, 22, 410, 68, 6);
  lv_obj_set_style_border_color(lbl_face_dist_box, C_RED, 0);
  lbl_face_dist_txt = bento_label(lbl_face_dist_box, "0.86m JARAK IDEAL (0.6 - 1.2m)", FONT_XS, C_WHITE, 0, 0, false, 396);
  bar_face_dist = lv_bar_create(lbl_face_dist_box);
  lv_obj_set_pos(bar_face_dist, 0, 36); lv_obj_set_size(bar_face_dist, 396, 14);
  lv_bar_set_range(bar_face_dist, 20, 200);
  lv_bar_set_value(bar_face_dist, 86, LV_ANIM_OFF);
  lv_obj_set_style_bg_color(bar_face_dist, C_IDLE, LV_PART_MAIN);
  lv_obj_set_style_bg_color(bar_face_dist, C_RED, LV_PART_INDICATOR);

  btn_ang_l = bento_btn(p3_cam, "Ambil Kiri",  0,   102, 130, 46, false, on_face_angle, (void*)"left",  false);
  btn_ang_f = bento_btn(p3_cam, "Ambil Depan", 140, 102, 130, 46, false, on_face_angle, (void*)"front", false);
  btn_ang_r = bento_btn(p3_cam, "Ambil Kanan", 280, 102, 130, 46, false, on_face_angle, (void*)"right", false);
  lbl_face_angles = bento_label(p3_cam, "Sudut terekam: 0/3 (Kiri:- Depan:- Kanan:-)", FONT_SM, C_WHITE, 0, 162, false, 410);
  bento_label(p3_cam, "Posisikan wajah di jarak 0.6 - 1.2m lalu ambil 3 sudut.", FONT_XS, C_DGRAY, 0, 200, true, 410);

  lv_obj_t* p3_list = bento_card(pages[3], 444, 144, 276, 264); // inner 252x240
  bento_label(p3_list, "WAJAH TERDAFTAR (:5000)", FONT_XS, C_DGRAY, 0, 0, true);
  lv_obj_t* p3_faces_box = bento_subbox(p3_list, 0, 20, 252, 74, 8);
  lbl_enrolled_list = bento_label(p3_faces_box, "Raymond, Clara", FONT_SM, C_WHITE, 0, 0, false, 234);
  lbl_face_photos   = bento_label(p3_faces_box, "Sampel foto: 6 tersimpan", FONT_XS, C_LGRAY, 0, 38, true, 234);

  bento_label(p3_list, "INVENTORY GUDANG", FONT_XS, C_DGRAY, 0, 102, true);
  lv_obj_t* p3_inv_box = bento_subbox(p3_list, 0, 120, 252, 120, 8);
  lbl_inv_summary = bento_label(p3_inv_box, "Vit D3 (12) - Rak 1\\nTermometer (2) - Laci A", FONT_XS, C_WHITE, 0, 0, false, 234);

  // ==================== PAGE 4: TO-DO & HOME ASSISTANT SMART HOME ====================
  lv_obj_t* p4_todo = bento_card(pages[4], 0, 0, 720, 68); // inner 696x44
  g_ta_custom_task = bento_textarea(p4_todo, 0, 2, 544, 40, "Ketik perintah/tugas baru (muncul keyboard)...", 48);
  bento_btn(p4_todo, "+ Tambah", 554, 2, 142, 40, true, [](lv_event_t*) {
    hide_global_keyboard();
    trigger_custom_task_from_ui();
  });

  lv_obj_t* p4_ha = bento_card(pages[4], 0, 78, 420, 164); // inner 396x140
  bento_label(p4_ha, "HOME ASSISTANT: AC & LAMPU", FONT_XS, C_DGRAY, 0, 0, true);
  const char* ha_lbls[6] = {"AC Tamu", "AC Kamar", "Lampu Tamu", "Lampu Kamar", "Lampu Dapur", "Lampu Teras"};
  for (int i = 0; i < 6; i++) {
    int col = i % 3, row = i / 3;
    btn_ha[i] = bento_btn(p4_ha, ha_lbls[i], col * 135, 22 + row * 58, 126, 48, T.ha_state[i], on_ha_device, (void*)(intptr_t)i, false);
  }

  lv_obj_t* p4_sens = bento_card(pages[4], 430, 78, 290, 164); // inner 266x140
  bento_label(p4_sens, "SENSOR LINGKUNGAN & DIMMER", FONT_XS, C_DGRAY, 0, 0, true);
  lv_obj_t* s_b0 = bento_subbox(p4_sens, 0,   22, 129, 52, 6);
  bento_label(s_b0, "GAS MQ", FONT_XS, C_DGRAY, 0, 0, true);
  lbl_ha_gas = bento_label(s_b0, "118 ppm OK", FONT_XS, C_WHITE, 0, 18, false, 115);

  lv_obj_t* s_b1 = bento_subbox(p4_sens, 137, 22, 129, 52, 6);
  bento_label(s_b1, "SUHU / LEMBAP", FONT_XS, C_DGRAY, 0, 0, true);
  lbl_ha_env = bento_label(s_b1, "25.4C | 58%", FONT_XS, C_WHITE, 0, 18, false, 115);

  lv_obj_t* s_b2 = bento_subbox(p4_sens, 0,   82, 129, 52, 6);
  bento_label(s_b2, "CAHAYA LUX", FONT_XS, C_DGRAY, 0, 0, true);
  lbl_ha_lux = bento_label(s_b2, "340 Lux", FONT_XS, C_WHITE, 0, 18, false, 115);

  lv_obj_t* s_b3 = bento_subbox(p4_sens, 137, 82, 129, 52, 6);
  bento_label(s_b3, "KIPAS / LAMPU", FONT_XS, C_DGRAY, 0, 0, true);
  lbl_ha_dim = bento_label(s_b3, "60% | 75%", FONT_XS, C_WHITE, 0, 18, false, 115);

  lv_obj_t* p4_act = bento_card(pages[4], 0, 252, 720, 156); // inner 696x132
  bento_label(p4_act, "PERINTAH CEPAT & TO-DO", FONT_XS, C_DGRAY, 0, 0, true);
  const char* albl[8] = {"Bersihkan","Memasak","Sapa Tamu","Cek Email","Ruang A","Ruang B","Ruang C","Ruang D"};
  const char* acod[8] = {"bersih","memasak","sapa_tamu","cek_email","ruang_a","ruang_b","ruang_c","ruang_d"};
  for (int i = 0; i < 8; i++) {
    bento_btn(p4_act, albl[i], (i % 4) * 176, 22 + (i / 4) * 56, 168, 46, i < 2, on_action, (void*)acod[i]);
  }

  // ==================== PAGE 5: DEDICATED CALENDAR (5 JADWAL + SYNC BADGE) ====================
  lv_obj_t* p5_top = bento_card(pages[5], 0, 0, 720, 62); // inner 696x38
  btn_cal_all    = bento_btn(p5_top, "Semua",      0,   1, 90,  36, true,  on_cal_source, (void*)"all",    false);
  btn_cal_local  = bento_btn(p5_top, "Obat/Makan", 98,  1, 124, 36, false, on_cal_source, (void*)"local",  false);
  btn_cal_google = bento_btn(p5_top, "Google Cal", 230, 1, 118, 36, false, on_cal_source, (void*)"google", false);
  p5_sync_badge = lv_obj_create(p5_top);
  lv_obj_set_pos(p5_sync_badge, 360, 5); lv_obj_set_size(p5_sync_badge, 186, 28);
  lv_obj_set_style_pad_all(p5_sync_badge, 0, 0);
  lv_obj_set_style_radius(p5_sync_badge, 8, 0);
  lv_obj_set_style_border_width(p5_sync_badge, 0, 0);
  lv_obj_set_style_bg_color(p5_sync_badge, C_IDLE, 0);
  lv_obj_clear_flag(p5_sync_badge, LV_OBJ_FLAG_SCROLLABLE);
  lbl_cal_sync_badge = lv_label_create(p5_sync_badge);
  lv_label_set_text(lbl_cal_sync_badge, "Google Synced");
  lv_obj_set_style_text_font(lbl_cal_sync_badge, FONT_XS, 0);
  lv_obj_set_style_text_color(lbl_cal_sync_badge, C_WHITE, 0);
  lv_obj_center(lbl_cal_sync_badge);
  bento_btn(p5_top, "Sync Google", 556, 1, 140, 36, true, on_cal_sync);

  lv_obj_t* p5_body = bento_card(pages[5], 0, 72, 720, 240); // inner 696x216
  lbl_cal_meta = bento_label(p5_body, "KALENDER LOKAL & GOOGLE CALENDAR (5 JADWAL)", FONT_XS, C_DGRAY, 0, 0, true, 696);
  for (int i = 0; i < 5; i++) {
    lbl_cal_row[i] = bento_label(p5_body, T.cal_lines[i], FONT_SM, C_WHITE, 0, 24 + i * 38, false, 696);
  }

  lv_obj_t* p5_add = bento_card(pages[5], 0, 322, 720, 86); // inner 696x62
  g_ta_cal_title = bento_textarea(p5_add, 0, 10, 526, 42, "Tambah jadwal obat/makan atau acara...", 36);
  bento_btn(p5_add, "+ Tambah", 536, 10, 160, 42, true, [](lv_event_t*) {
    hide_global_keyboard();
    trigger_add_calendar_from_ui();
  });

  // ==================== PAGE 6: DALY BMS 8S, 3 STEP-DOWN, SYSTEMD & 10 THERMALS ====================
  lv_obj_t* p6_c = bento_card(pages[6], 0, 0, 356, 224); // inner 332x200
  bento_label(p6_c, "DALY BMS 8S + SUHU BATTERY", FONT_XS, C_DGRAY, 0, 0, true);
  lbl_bms_sum = bento_label(p6_c, "85% | 26.5V | 58W | Batt 31.4C | dV 6mV", FONT_XS, C_WHITE, 0, 18, false, 332);
  for (int i = 0; i < 8; i++) {
    cell_bars[i] = lv_bar_create(p6_c);
    lv_obj_set_pos(cell_bars[i], 6 + i * 41, 44); lv_obj_set_size(cell_bars[i], 28, 128);
    lv_bar_set_range(cell_bars[i], 2800, 3650);
    lv_bar_set_value(cell_bars[i], T.cells_mv[i], LV_ANIM_OFF);
    lv_obj_set_style_bg_color(cell_bars[i], C_SUB, LV_PART_MAIN);
    lv_obj_set_style_border_color(cell_bars[i], C_BORDER, LV_PART_MAIN);
    lv_obj_set_style_border_width(cell_bars[i], 1, LV_PART_MAIN);
    lv_obj_set_style_bg_color(cell_bars[i], C_RED, LV_PART_INDICATOR);
    lv_obj_set_style_radius(cell_bars[i], 5, LV_PART_MAIN);
    lv_obj_set_style_radius(cell_bars[i], 4, LV_PART_INDICATOR);
    char slbl[4];
    snprintf(slbl, sizeof(slbl), "S%d", i + 1);
    bento_label(p6_c, slbl, FONT_XS, C_DGRAY, 11 + i * 41, 178, true);
  }

  lv_obj_t* p6_sys = bento_card(pages[6], 0, 234, 356, 174); // inner 332x150
  bento_label(p6_sys, "SYSTEMD (6), RAM & 10 SUHU JETSON", FONT_XS, C_DGRAY, 0, 0, true);
  lbl_sys_services = bento_label(p6_sys, "oll:ON 904M | vis:ON 999M | ear:ON 508M\\nfac:ON 191M | tts:ON 990M | fus:ON 56M", FONT_XS, C_WHITE, 0, 16, false, 332);
  lbl_sys_ram      = bento_label(p6_sys, "RAM 7.7/15Gi (Av 7.0G Sh 317M) Sw 2M", FONT_XS, C_LGRAY, 0, 50, true, 332);
  lbl_sys_thermals = bento_label(p6_sys, "CPU 50.7 GPU 48.5 TJ 50.4 WiFi 41.0C\\nCV 46.7/47.1/42.4 SOC 48.2/46.4/45.3C", FONT_XS, C_WHITE, 0, 70, false, 332);
  btn_ram_mode     = bento_btn(p6_sys, "Aktifkan Eco-RAM", 0, 114, 332, 34, true, on_toggle_eco_ram);
  lbl_ram_mode     = lv_obj_get_child(btn_ram_mode, 0);

  lv_obj_t* p6_sd = bento_card(pages[6], 366, 0, 354, 188); // inner 330x164
  bento_label(p6_sd, "3 STEP-DOWN CONVERTER (V / A / W)", FONT_XS, C_DGRAY, 0, 0, true);
  for (int i = 0; i < 3; i++) {
    lv_obj_t* sb = bento_subbox(p6_sd, 0, 22 + i * 48, 330, 42, 8);
    lbl_stepdown[i] = bento_label(sb, "Step-Down Rail", FONT_XS, C_WHITE, 0, 4, false, 312);
  }

  lv_obj_t* p6_w = bento_card(pages[6], 366, 198, 354, 210); // inner 330x186
  bento_label(p6_w, "KONSUMSI ENERGI 7 HARI (Wh)", FONT_XS, C_DGRAY, 0, 0, true);
  wh_chart = lv_chart_create(p6_w);
  lv_obj_set_pos(wh_chart, 0, 22); lv_obj_set_size(wh_chart, 330, 158);
  lv_chart_set_type(wh_chart, LV_CHART_TYPE_BAR);
  lv_chart_set_point_count(wh_chart, 7);
  lv_chart_set_range(wh_chart, LV_CHART_AXIS_PRIMARY_Y, 0, 360);
  lv_chart_set_div_line_count(wh_chart, 4, 7);
  lv_obj_set_style_bg_color(wh_chart, C_SUB, 0);
  lv_obj_set_style_border_color(wh_chart, C_BORDER, 0);
  lv_obj_set_style_border_width(wh_chart, 1, 0);
  lv_obj_set_style_line_color(wh_chart, C_BORDER, LV_PART_MAIN);
  wh_ser = lv_chart_add_series(wh_chart, C_RED, LV_CHART_AXIS_PRIMARY_Y);

  // ==================== PAGE 7: SETTINGS, REAL-TIME SERVICE TOGGLES & POWER ====================
  lv_obj_t* p7_net = bento_card(pages[7], 0, 0, 720, 408); // inner 696x384
  bento_label(p7_net, "PENGATURAN PEMILIK, WIFI 2.4GHz & KONTROL SISTEM", FONT_XS, C_DGRAY, 0, 0, true);
  g_ta_owner_nick = bento_textarea(p7_net, 0, 22, 480, 38, "Nama Panggilan Pemilik", 18);
  lv_textarea_set_text(g_ta_owner_nick, T.owner_nick);
  bento_btn(p7_net, "Simpan Nama", 492, 22, 204, 38, true, [](lv_event_t*) {
    hide_global_keyboard(); trigger_owner_nick_from_ui();
  });
  g_ta_wifi_ssid = bento_textarea(p7_net, 0, 70, 320, 38, "WiFi SSID (2.4 GHz)", 36);
  if (strcmp(g_wifi_ssid, "${cfg.wifiSsid}") != 0) lv_textarea_set_text(g_ta_wifi_ssid, g_wifi_ssid);
  g_ta_wifi_pass = bento_textarea(p7_net, 330, 70, 226, 38, "Password WiFi", 36, true);
  bento_btn(p7_net, "Simpan WiFi", 566, 70, 130, 38, false, [](lv_event_t*) {
    hide_global_keyboard(); trigger_wifi_save_from_ui();
  });

  bento_label(p7_net, "TOGGLE ON/OFF LAYANAN SYSTEMD (STATUS REAL-TIME)", FONT_XS, C_DGRAY, 0, 122, true);
  btn_svc[0] = bento_btn(p7_net, "Vision ON",  0,   144, 108, 42, true, on_toggle_service, (void*)"xlong-vision", false);
  btn_svc[1] = bento_btn(p7_net, "Ear ON",     117, 144, 108, 42, true, on_toggle_service, (void*)"xlong-ear",    false);
  btn_svc[2] = bento_btn(p7_net, "TTS ON",     234, 144, 108, 42, true, on_toggle_service, (void*)"xlong-tts",    false);
  btn_svc[3] = bento_btn(p7_net, "Face ON",    351, 144, 108, 42, true, on_toggle_service, (void*)"xlong-face",   false);
  btn_svc[4] = bento_btn(p7_net, "Fusion ON",  468, 144, 108, 42, true, on_toggle_service, (void*)"xlong-fusion", false);
  bento_btn(p7_net, "All ON/OFF", 585, 144, 111, 42, false, on_toggle_service, (void*)"all");

  bento_label(p7_net, "MODE TAMPILAN COCKPIT", FONT_XS, C_DGRAY, 0, 200, true);
  btn_theme_dark   = bento_btn(p7_net, "Dark Mode",   0,   222, 170, 38, true,  [](lv_event_t*) { apply_lvgl_theme(false); }, nullptr, false);
  btn_theme_bright = bento_btn(p7_net, "Bright Mode", 180, 222, 170, 38, false, [](lv_event_t*) { apply_lvgl_theme(true);  }, nullptr, false);

  bento_label(p7_net, "KONTROL DAYA (VERIFIKASI PASSWORD SERVER JETSON)", FONT_XS, C_DGRAY, 0, 274, true);
  bento_btn(p7_net, "Restart System",  0,   296, 224, 44, false, on_request_power, (void*)"restart_system");
  bento_btn(p7_net, "Restart XLong-Q", 236, 296, 224, 44, false, on_request_power, (void*)"restart_xlong");
  bento_btn(p7_net, "Shutdown",        472, 296, 224, 44, true,  on_request_power, (void*)"shutdown");
  bento_label(p7_net, "Wi-Fi & Nama tersimpan permanen di NVS. Perintah daya aktif hanya saat Jetson online.", FONT_XS, C_DGRAY, 0, 352, true, 696);

  // Modal password di lv_layer_top() agar tetap di atas header & keyboard g_kb
  g_pwd_modal = bento_card(lv_layer_top(), 140, 24, 520, 184); // inner 496x160
  lv_obj_set_style_border_color(g_pwd_modal, C_RED, 0);
  bento_label(g_pwd_modal, "VERIFIKASI PASSWORD SISTEM (JETSON)", FONT_SM, C_WHITE, 0, 0);
  g_ta_sys_pwd = bento_textarea(g_pwd_modal, 0, 28, 344, 42, "Masukkan password...", 24, true);
  bento_btn(g_pwd_modal, "Eksekusi", 354, 28, 142, 42, true, [](lv_event_t*) { trigger_power_pwd_check(); });
  g_lbl_pwd_status = bento_label(g_pwd_modal, "Diverifikasi Jetson. Salah 3x -> kunci 60 detik.", FONT_XS, C_RED, 0, 80, false, 496);
  bento_btn(g_pwd_modal, "Batal", 396, 122, 100, 34, false, [](lv_event_t*) {
    lv_obj_add_flag(g_pwd_modal, LV_OBJ_FLAG_HIDDEN);
    hide_global_keyboard();
  });
  lv_obj_add_flag(g_pwd_modal, LV_OBJ_FLAG_HIDDEN);

  // 4. GLOBAL KEYBOARD ON TOP LAYER
  init_global_keyboard();
}

// ===================== UI REFRESH TIMER (CORE 1, 300ms — ACTIVE PAGE ONLY) =====================
static void refresh_ui(lv_timer_t*) {
  if (!g_ui_ready) return;
  // Static agar copy struct Telemetry (~1.3KB) tidak membebani stack loop() 8KB
  static Telemetry s;
  if (!xSemaphoreTake(mtx, pdMS_TO_TICKS(15))) return;
  s = T;
  if (T.face_status_dirty) T.face_status_dirty = false;
  if (T.power_auth_dirty)  T.power_auth_dirty  = false;
  xSemaphoreGive(mtx);

  // 1. Hasil verifikasi password daya dari backend Jetson
  if (s.power_auth_dirty) {
    if (s.power_auth_code >= 200 && s.power_auth_code < 300) {
      g_pwd_fails = 0;
      g_pwd_lock_until_ms = 0;
      if (g_pwd_modal) lv_obj_add_flag(g_pwd_modal, LV_OBJ_FLAG_HIDDEN);
      hide_global_keyboard();
    } else if (s.power_auth_code == 429) {
      g_pwd_lock_until_ms = millis() + PWD_LOCKOUT_MS;
      g_pwd_fails = 0;
      if (g_lbl_pwd_status) lv_label_set_text(g_lbl_pwd_status, "Terkunci oleh Jetson (429)! Tunggu 60 detik.");
    } else if (s.power_auth_code == 401 || s.power_auth_code == 403) {
      g_pwd_fails++;
      if (g_pwd_fails >= 3) {
        g_pwd_lock_until_ms = millis() + PWD_LOCKOUT_MS;
        g_pwd_fails = 0;
        if (g_lbl_pwd_status) lv_label_set_text(g_lbl_pwd_status, "Salah 3x! Terkunci selama 60 detik.");
      } else if (g_lbl_pwd_status) {
        lv_label_set_text_fmt(g_lbl_pwd_status, "Password ditolak Jetson (%d/3).", g_pwd_fails);
      }
    } else if (g_lbl_pwd_status) {
      lv_label_set_text_fmt(g_lbl_pwd_status, "Gagal hubungi Jetson (HTTP %d).", s.power_auth_code);
    }
  }

  // 2. Header: HANYA ubah style hdr_state_box saat status atau tema benar-benar berubah (anti-flicker)
  static int  prev_hdr_state  = -1;
  static bool prev_hdr_bright = false;
  int hdr_state = !s.online ? 0 : (s.motion_ok ? 1 : 2);
  if (hdr_state != prev_hdr_state || g_bright_mode != prev_hdr_bright) {
    prev_hdr_state  = hdr_state;
    prev_hdr_bright = g_bright_mode;
    if (hdr_state == 0) {
      lv_label_set_text(hdr_state_lbl, "DEMO / OFFLINE");
      lv_obj_set_style_bg_color(hdr_state_box, C_RED, 0);
      lv_obj_set_style_text_color(hdr_state_lbl, C_WHITE, 0);
    } else if (hdr_state == 1) {
      lv_label_set_text(hdr_state_lbl, "BERJALAN AMAN");
      lv_obj_set_style_bg_color(hdr_state_box, g_bright_mode ? C_BR_TEXT : C_WHITE, 0);
      lv_obj_set_style_text_color(hdr_state_lbl, g_bright_mode ? C_WHITE : C_BLACK, 0);
    } else {
      lv_label_set_text(hdr_state_lbl, "DIAM - REM AKTIF");
      lv_obj_set_style_bg_color(hdr_state_box, C_RED, 0);
      lv_obj_set_style_text_color(hdr_state_lbl, C_WHITE, 0);
    }
  }
  lv_label_set_text_fmt(hdr_net, "%s: %s (%ddBm)", s.net_type, s.net_ssid, s.net_rssi);
  lv_label_set_text_fmt(hdr_owner, "%.0f%% | %.1fG  Hi, %s", s.soc, s.ram_avail, s.owner_nick);

  // 3. Perbarui HANYA halaman yang sedang aktif (switch cur_page — bebas redraw halaman tersembunyi!)
  switch (cur_page) {
    case 0: {
      lv_label_set_text_fmt(lbl_slam_dist, "F %.2fm  |  B %.2fm\\nL %.2fm  |  R %.2fm", s.f_m, s.b_m, s.l_m, s.r_m);
      lv_label_set_text_fmt(lbl_slam_imu, "Roll %+.1f | Pitch %+.1f | %s", s.imu_r, s.imu_p, s.motion_ok ? "AMAN" : "REM");
      lv_arc_set_value(arc_speed, (int)(s.speed_ms * 100));
      lv_label_set_text_fmt(lbl_speed, "%.2f m/s", s.speed_ms);
      lv_label_set_text_fmt(lbl_ddsm_sub, "%d/%d RPM | %dC", s.rpm_l, s.rpm_r, s.ddsm_temp);
      lv_arc_set_value(arc_soc, (int)s.soc);
      lv_label_set_text_fmt(lbl_soc, "%.0f%%", s.soc);
      lv_label_set_text_fmt(lbl_soc_sub, "%.1fV | %.0fWh | %.1fj", s.pack_v, s.today_wh, s.runtime_h);
      lv_label_set_text_fmt(lbl_p0_pwr,  "%.0fW | %.1fV", s.pwr_w, s.pack_v);
      lv_label_set_text_fmt(lbl_p0_batt, "%.1fC | %.1fA", s.battery_temp_c, s.cur_a);
      lv_label_set_text_fmt(lbl_p0_ram,  "Avail %.1f GiB", s.ram_avail);
      lv_label_set_text(lbl_p0_task, s.cur_task);
      lv_label_set_text_fmt(lbl_p0_next, "Next: %s", s.nxt_task);
      break;
    }

    case 1: {
      lv_arc_set_value(arc_bpm, s.bpm);
      lv_label_set_text_fmt(lbl_bpm, "%d BPM", s.bpm);
      lv_arc_set_value(arc_breath, s.breath_rpm);
      lv_label_set_text_fmt(lbl_breath, "%d RPM", s.breath_rpm);
      lv_label_set_text_fmt(lbl_sleep_score, "%d / 100", s.sleep_score);
      lv_bar_set_value(bar_sleep, s.sleep_score, LV_ANIM_OFF);
      lv_label_set_text_fmt(lbl_sleep_detail, "Tidur %s - %s | Skor %d/100", s.sleep_start, s.sleep_end, s.sleep_score);
      set_toggle_btn_style(btn_sleep_watch, s.sleep_watch_on);
      lv_obj_t* swl = lv_obj_get_child(btn_sleep_watch, 0);
      if (swl) lv_label_set_text(swl, s.sleep_watch_on ? "Stop Watch Sleep" : "Watch Sleep");
      lv_label_set_text(lbl_sleep_watch_st, s.sleep_watch_on ? "Watch Sleep: AKTIF" : "Monitoring: Standby");

      lv_label_set_text_fmt(lbl_bodyc, "%.1f C", s.body_c);
      bool fever = (s.body_c >= 37.5f);
      lv_obj_set_style_bg_color(p1_fever_badge, fever ? C_RED : (g_bright_mode ? C_BR_IDLE : C_IDLE), 0);
      lv_obj_set_style_text_color(lbl_fever_status, fever ? C_WHITE : (g_bright_mode ? C_BR_TEXT : C_WHITE), 0);
      lv_label_set_text(lbl_fever_status, fever ? "DEMAM >= 37.5C" : "SUHU NORMAL");
      lv_label_set_text_fmt(lbl_subj, "Subjek: %s", s.subject);
      break;
    }

    case 2: {
      set_toggle_btn_style(btn_cam_yolo,  strcmp(s.cam_mode, "yolo")  == 0);
      set_toggle_btn_style(btn_cam_raw,   strcmp(s.cam_mode, "raw")   == 0);
      set_toggle_btn_style(btn_cam_depth, strcmp(s.cam_mode, "depth") == 0);
      lv_label_set_text_fmt(lbl_cam_fps, "LIVE %d FPS", s.cam_fps);
      lv_label_set_text_fmt(lbl_cam_mode_badge, "MODE: %s | DETEKSI: %d", s.cam_mode, s.yolo_count);
      lv_label_set_text(lbl_cam_yolo, s.yolo_summary);
      lv_label_set_text_fmt(lbl_cam_yolo_sub, "Objek aktif: %d | Orbbec RGB-D Depth Fusion", s.yolo_count);
      lv_label_set_text_fmt(lbl_cam_hud, "Mode: %s | Telegram: %dx | Foto: %d", s.cam_mode, s.tg_sent, s.captured_photos);
      lv_label_set_text_fmt(lbl_cam_tg_cnt, "%d Foto", s.tg_sent);
      lv_label_set_text(lbl_cam_fb, s.cam_feedback);
      break;
    }

    case 3: {
      lv_obj_set_style_border_color(lbl_face_dist_box, C_RED, 0);
      if (s.face_dist_m < 0.60f) {
        lv_label_set_text_fmt(lbl_face_dist_txt, "%.2fm TERLALU DEKAT - Mundur ke 0.6-1.2m", s.face_dist_m);
      } else if (s.face_dist_m > 1.20f) {
        lv_label_set_text_fmt(lbl_face_dist_txt, "%.2fm TERLALU JAUH - Mendekat ke 0.6-1.2m", s.face_dist_m);
      } else {
        lv_label_set_text_fmt(lbl_face_dist_txt, "%.2fm JARAK IDEAL (0.6 - 1.2m) - Siap Ambil", s.face_dist_m);
      }
      int dist_cm = (int)(s.face_dist_m * 100.0f);
      if (dist_cm < 20) dist_cm = 20;
      if (dist_cm > 200) dist_cm = 200;
      lv_bar_set_value(bar_face_dist, dist_cm, LV_ANIM_OFF);
      set_toggle_btn_style(btn_ang_l, s.ang_l);
      set_toggle_btn_style(btn_ang_f, s.ang_f);
      set_toggle_btn_style(btn_ang_r, s.ang_r);
      int ac = (s.ang_l ? 1 : 0) + (s.ang_f ? 1 : 0) + (s.ang_r ? 1 : 0);
      lv_label_set_text_fmt(lbl_face_angles, "Sudut terekam: %d/3 (Kiri:%s Depan:%s Kanan:%s)",
                            ac, s.ang_l ? "OK" : "-", s.ang_f ? "OK" : "-", s.ang_r ? "OK" : "-");
      lv_label_set_text(lbl_enrolled_list, s.faces_str);
      lv_label_set_text_fmt(lbl_face_photos, "Sampel foto: %d tersimpan", s.captured_photos);
      lv_label_set_text(lbl_inv_summary, s.inv_summary);
      if (s.face_status_dirty && g_lbl_face_status) lv_label_set_text(g_lbl_face_status, s.face_status_msg);
      break;
    }

    case 4: {
      const char* ha_names[6] = {"AC Tamu", "AC Kamar", "Lmp Tamu", "Lmp Kamar", "Lmp Dapur", "Lmp Teras"};
      for (int i = 0; i < 6; i++) {
        set_toggle_btn_style(btn_ha[i], s.ha_state[i]);
        lv_obj_t* l = lv_obj_get_child(btn_ha[i], 0);
        if (l) lv_label_set_text_fmt(l, "%s: %s", ha_names[i], s.ha_state[i] ? "ON" : "OFF");
      }
      lv_label_set_text_fmt(lbl_ha_gas, "%d ppm %s", s.ha_gas_ppm, s.ha_gas_ppm > 300 ? "BAHAYA" : "OK");
      lv_label_set_text_fmt(lbl_ha_env, "%.1fC | %d%%", s.ha_temp_c, s.ha_hum_pct);
      lv_label_set_text_fmt(lbl_ha_lux, "%d Lux", s.ha_lux);
      lv_label_set_text_fmt(lbl_ha_dim, "%d%% | %d%%", s.ha_fan_pct, s.ha_lamp_pct);
      break;
    }

    case 5: {
      set_toggle_btn_style(btn_cal_all,    strcmp(s.cal_source, "all")    == 0);
      set_toggle_btn_style(btn_cal_local,  strcmp(s.cal_source, "local")  == 0);
      set_toggle_btn_style(btn_cal_google, strcmp(s.cal_source, "google") == 0);
      lv_obj_set_style_bg_color(p5_sync_badge, s.gcal_synced ? (g_bright_mode ? C_BR_IDLE : C_IDLE) : C_RED, 0);
      lv_obj_set_style_text_color(lbl_cal_sync_badge, s.gcal_synced ? (g_bright_mode ? C_BR_TEXT : C_WHITE) : C_WHITE, 0);
      lv_label_set_text(lbl_cal_sync_badge, s.gcal_synced ? "Google Synced" : "Sync Offline");
      lv_label_set_text_fmt(lbl_cal_meta, "KALENDER (%s) - %d JADWAL AKTIF", s.cal_source, s.cal_count);
      if (s.cal_count <= 0) {
        lv_label_set_text(lbl_cal_row[0], "Belum ada jadwal untuk filter ini.");
        for (int i = 1; i < 5; i++) lv_label_set_text(lbl_cal_row[i], "");
      } else {
        for (int i = 0; i < 5; i++) {
          lv_label_set_text(lbl_cal_row[i], i < s.cal_count ? s.cal_lines[i] : "");
        }
      }
      break;
    }

    case 6: {
      lv_label_set_text_fmt(lbl_bms_sum, "%.0f%% | %.1fV | %.0fW | Batt %.1fC | dV %dmV",
                            s.soc, s.pack_v, s.pwr_w, s.battery_temp_c, s.delta_mv);
      for (int i = 0; i < 3; i++) {
        lv_label_set_text_fmt(lbl_stepdown[i], "%-16s  %.2fV  %.2fA  %.1fW",
                              s.stepdowns[i].label, s.stepdowns[i].volt, s.stepdowns[i].amp, s.stepdowns[i].watt);
      }
      lv_label_set_text_fmt(lbl_sys_services,
        "oll:%s %.0fM | vis:%s %.0fM | ear:%s %.0fM\\nfac:%s %.0fM | tts:%s %.0fM | fus:%s %.0fM",
        s.systemd[0].active ? "ON" : "OFF", s.systemd[0].mem_mib,
        s.systemd[1].active ? "ON" : "OFF", s.systemd[1].mem_mib,
        s.systemd[2].active ? "ON" : "OFF", s.systemd[2].mem_mib,
        s.systemd[3].active ? "ON" : "OFF", s.systemd[3].mem_mib,
        s.systemd[4].active ? "ON" : "OFF", s.systemd[4].mem_mib,
        s.systemd[5].active ? "ON" : "OFF", s.systemd[5].mem_mib);
      lv_label_set_text_fmt(lbl_sys_ram, "RAM %.1f/%.0fGi (Av %.1fG Sh %dM) Sw %.0fM",
                            s.ram_used, s.ram_tot, s.ram_avail, s.ram_shared_mb, s.swap_used_mb);
      lv_label_set_text_fmt(lbl_sys_thermals,
        "CPU %.1f GPU %.1f TJ %.1f WiFi %.1fC\\nCV %.1f/%.1f/%.1f SOC %.1f/%.1f/%.1fC",
        s.thermals_c[0], s.thermals_c[1], s.thermals_c[8], s.thermals_c[9],
        s.thermals_c[2], s.thermals_c[3], s.thermals_c[4],
        s.thermals_c[5], s.thermals_c[6], s.thermals_c[7]);
      if (lbl_ram_mode) {
        lv_label_set_text(lbl_ram_mode, s.hand_sim_mode ? "Kembali Mode Normal" : "Aktifkan Eco-RAM");
      }
      for (int i = 0; i < 8; i++) lv_bar_set_value(cell_bars[i], s.cells_mv[i], LV_ANIM_OFF);
      for (int i = 0; i < 7; i++) lv_chart_set_value_by_id(wh_chart, wh_ser, i, (lv_coord_t)s.days7_wh[i]);
      lv_chart_refresh(wh_chart);
      break;
    }

    case 7: {
      const int svc_map[5] = {1, 2, 4, 3, 5}; // Vision, Ear, TTS, Face, Fusion
      const char* svc_short[5] = {"Vision", "Ear", "TTS", "Face", "Fusion"};
      for (int i = 0; i < 5; i++) {
        bool en = s.systemd[svc_map[i]].active;
        set_toggle_btn_style(btn_svc[i], en);
        lv_obj_t* l = lv_obj_get_child(btn_svc[i], 0);
        if (l) lv_label_set_text_fmt(l, "%s %s", svc_short[i], en ? "ON" : "OFF");
      }
      set_toggle_btn_style(btn_theme_dark, !g_bright_mode);
      set_toggle_btn_style(btn_theme_bright, g_bright_mode);
      break;
    }
  }
}

${generateNetWorkerSectionCode(cfg)}

${generateInputDriverSetupCode(cfg)}
`;
}
