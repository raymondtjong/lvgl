import { DEFAULT_FIRMWARE_CONFIG, FirmwareConfig } from './firmwareTemplate';

export function generatePartitionsCsv(): string {
  return `# Name,   Type, SubType, Offset,   Size, Flags
nvs,      data, nvs,     0x9000,   0x6000,
phy_init, data, phy,     0xf000,   0x1000,
factory,  app,  factory, 0x10000,  0x400000,
`;
}

export function generateSdkconfigDefaults(): string {
  return `# ============================================================================
# sdkconfig.defaults — X-Long Q Companion OS v2 (ESP-IDF v5.5.6 + LVGL v9.6.0)
# Target Hardware: Waveshare ESP32-S3-Touch-LCD-7 (16MB QIO Flash, 8MB OPI PSRAM)
# ============================================================================

# Target & 16MB QIO Flash @ 80MHz
CONFIG_IDF_TARGET="esp32s3"
CONFIG_ESPTOOLPY_FLASHMODE_QIO=y
CONFIG_ESPTOOLPY_FLASHFREQ_80M=y
CONFIG_ESPTOOLPY_FLASHSIZE_16MB=y

# Custom Partition Table (factory = 4MB untuk Wi-Fi + HTTP + cJSON + LVGL v9 8 halaman)
CONFIG_PARTITION_TABLE_CUSTOM=y
CONFIG_PARTITION_TABLE_CUSTOM_FILENAME="partitions.csv"

# CPU 240MHz & 8MB Octal PSRAM @ 80MHz + XIP from PSRAM (Anti-Flicker RGB LCD)
CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ_240=y
CONFIG_SPIRAM=y
CONFIG_SPIRAM_MODE_OCT=y
CONFIG_SPIRAM_SPEED_80M=y
CONFIG_SPIRAM_FETCH_INSTRUCTIONS=y
CONFIG_SPIRAM_RODATA=y
CONFIG_SPIRAM_USE_MALLOC=y
CONFIG_SPIRAM_MALLOC_ALWAYSINTERNAL=4096
CONFIG_SPIRAM_MALLOC_RESERVE_INTERNAL=65536
CONFIG_SPIRAM_TRY_ALLOCATE_WIFI_LWIP=y
CONFIG_ESP32S3_DATA_CACHE_64KB=y
CONFIG_ESP32S3_DATA_CACHE_LINE_64B=y
CONFIG_LCD_RGB_RESTART_IN_VSYNC=y

# FreeRTOS & System Stack
CONFIG_FREERTOS_HZ=1000
CONFIG_ESP_MAIN_TASK_STACK_SIZE=8192

# LVGL v9.6.0 (bebas simbol usang LVGL v8)
CONFIG_LV_COLOR_DEPTH_16=y
CONFIG_LV_USE_CLIB_MALLOC=y
CONFIG_LV_USE_CLIB_STRING=y
CONFIG_LV_USE_CLIB_SPRINTF=y
CONFIG_LV_FONT_MONTSERRAT_12=y
CONFIG_LV_FONT_MONTSERRAT_14=y
CONFIG_LV_FONT_MONTSERRAT_20=y
CONFIG_LV_FONT_MONTSERRAT_28=y
CONFIG_LV_FONT_DEFAULT_MONTSERRAT_14=y
CONFIG_LV_USE_ARC=y
CONFIG_LV_USE_BAR=y
CONFIG_LV_USE_BUTTON=y
CONFIG_LV_USE_CHART=y
CONFIG_LV_USE_KEYBOARD=y
CONFIG_LV_USE_LABEL=y
CONFIG_LV_USE_LINE=y
CONFIG_LV_USE_TEXTAREA=y
CONFIG_LV_BUILD_DEMOS=n
CONFIG_LV_BUILD_EXAMPLES=n
`;
}

export function generateEspIdfMainC(cfg: FirmwareConfig = DEFAULT_FIRMWARE_CONFIG): string {
  return `/*
 * X-Long Q — Companion OS v2 (Native ESP-IDF v5.5.6 + LVGL v9.6.0, Pure C)
 * Hardware  : Waveshare ESP32-S3-Touch-LCD-7 (${cfg.screenWidth}x${cfg.screenHeight} RGB565, 16MB QIO Flash, 8MB OPI PSRAM)
 * Base      : Waveshare 09_lvgl_v9_demo (waveshare_rgb_lcd_port + esp_lv_adapter + GT911)
 * Backend   : NVIDIA Jetson Orin NX -> http://${cfg.jetsonHost}:${cfg.jetsonPort}
 *
 * Arsitektur Multi-Core:
 *   - Core 1: LVGL v9.6 task (esp_lv_adapter, 16KB stack in PSRAM), UI 8 halaman, 120ms 3D SLAM, 300ms refresh_ui
 *   - Core 0: net_worker (16KB stack), Wi-Fi STA (WIFI_PS_NONE), NVS Flash, HTTP GET/POST + cJSON + FreeRTOS Queue
 */

#include <assert.h>
#include <inttypes.h>
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/semphr.h"
#include "freertos/task.h"

#include "cJSON.h"
#include "esp_err.h"
#include "esp_event.h"
#include "esp_heap_caps.h"
#include "esp_http_client.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_timer.h"
#include "esp_wifi.h"
#include "nvs.h"
#include "nvs_flash.h"

#include "esp_lv_adapter.h"
#include "lvgl.h"
#include "waveshare_rgb_lcd_port.h"

#if defined(LVGL_VERSION_MAJOR) && (LVGL_VERSION_MAJOR == 9) && (LVGL_VERSION_MINOR < 3)
#define XLONG_LONG_WRAP LV_LABEL_LONG_WRAP
#define XLONG_LONG_DOTS LV_LABEL_LONG_DOT
#else
#define XLONG_LONG_WRAP LV_LABEL_LONG_MODE_WRAP
#define XLONG_LONG_DOTS LV_LABEL_LONG_MODE_DOTS
#endif

static const char *TAG = "XLONG_Q";

#define FONT_XS (&lv_font_montserrat_12)
#define FONT_SM (&lv_font_montserrat_14)
#define FONT_LG (&lv_font_montserrat_20)
#define FONT_XL (&lv_font_montserrat_28)

#define JETSON_HOST         "${cfg.jetsonHost}"
#define JETSON_PORT         ${cfg.jetsonPort}
#define DEFAULT_WIFI_SSID   "${cfg.wifiSsid}"
#define DEFAULT_WIFI_PASS   "${cfg.wifiPass}"
#define HTTP_RESP_BUF_SIZE  (24U * 1024U)
#define OPTIMISTIC_HOLD_MS  2500U
#define PWD_LOCKOUT_MS      60000U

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

#define C_BR_CANVAS   lv_color_hex(0xE6EAF2)
#define C_BR_CARD_TOP lv_color_hex(0xFFFFFF)
#define C_BR_CARD_BOT lv_color_hex(0xF5F8FC)
#define C_BR_SUB      lv_color_hex(0xECF1F8)
#define C_BR_IDLE     lv_color_hex(0xDFE6F2)
#define C_BR_BORDER   lv_color_hex(0xCBD5E1)
#define C_BR_TEXT     lv_color_hex(0x0F172A)
#define C_BR_MUTED    lv_color_hex(0x475569)

// Registry widget berkapasitas besar agar apply_lvgl_theme() mengubah 100% elemen di 8 halaman
#define MAX_THEME_CARDS  80
#define MAX_THEME_SUBS   40
#define MAX_THEME_LABELS 180
#define MAX_THEME_INPUTS 24
#define MAX_THEME_BTNS   80
#define MAX_THEME_ARCS   12

static lv_obj_t *g_theme_cards[MAX_THEME_CARDS];
static int       g_theme_card_cnt = 0;
static lv_obj_t *g_theme_subs[MAX_THEME_SUBS];
static int       g_theme_sub_cnt = 0;
static lv_obj_t *g_theme_labels[MAX_THEME_LABELS];
static bool      g_theme_label_muted[MAX_THEME_LABELS];
static int       g_theme_label_cnt = 0;
static lv_obj_t *g_theme_inputs[MAX_THEME_INPUTS];
static int       g_theme_input_cnt = 0;
static lv_obj_t *g_theme_idle_btns[MAX_THEME_BTNS];
static int       g_theme_idle_btn_cnt = 0;
static lv_obj_t *g_theme_arcs[MAX_THEME_ARCS];
static int       g_theme_arc_cnt = 0;

// ===================== UTILITY C AMAN (TIME & STRING) =====================
static uint32_t millis_now(void) {
    return (uint32_t)(esp_timer_get_time() / 1000LL);
}

static void safe_copy(char *dst, size_t dst_sz, const char *src) {
    if (!dst || dst_sz == 0) return;
    if (!src) {
        dst[0] = '\\0';
        return;
    }
    size_t len = strlen(src);
    if (len >= dst_sz) len = dst_sz - 1;
    memcpy(dst, src, len);
    dst[len] = '\\0';
}

static void safe_cat(char *dst, size_t dst_sz, const char *src) {
    if (!dst || dst_sz == 0 || !src) return;
    size_t dlen = strlen(dst);
    if (dlen >= dst_sz - 1) return;
    size_t rem = dst_sz - 1 - dlen;
    size_t slen = strlen(src);
    if (slen > rem) slen = rem;
    memcpy(dst + dlen, src, slen);
    dst[dlen + slen] = '\\0';
}

static inline bool hold_active(uint32_t until_ms) {
    return until_ms != 0U && (int32_t)(until_ms - millis_now()) > 0;
}

// ===================== SHARED TELEMETRY (RICH DEMO DEFAULTS) =====================
typedef struct {
    char  name[18];
    bool  active;
    float mem_mib;
} SystemdItem;

typedef struct {
    char  label[26];
    float volt;
    float amp;
    float watt;
} StepDownRail;

typedef struct {
    bool  online;
    char  net_type[12];
    char  net_ssid[36];
    int   net_rssi;

    SystemdItem systemd[6];
    float thermals_c[10];
    float ram_tot, ram_used, ram_free, ram_buff_cache, ram_avail;
    int   ram_shared_mb;
    float swap_tot, swap_used_mb, swap_free;
    bool  hand_sim_mode;

    char  cam_mode[12];
    int   cam_fps, tg_sent, yolo_count;
    char  yolo_summary[48];
    char  cam_feedback[80];

    float face_dist_m;
    bool  ang_l, ang_f, ang_r;
    char  faces_str[96];
    char  face_status_msg[80];
    bool  face_status_dirty;
    int   inv_count;
    char  inv_summary[160];

    bool  ha_state[6];
    int   ha_gas_ppm, ha_hum_pct, ha_lux, ha_fan_pct, ha_lamp_pct;
    float ha_temp_c;

    char  cal_source[12];
    bool  gcal_synced;
    int   cal_count;
    char  cal_lines[5][68];

    float speed_ms;
    int   rpm_l, rpm_r, ddsm_temp;
    float soc, pack_v, cur_a, pwr_w, today_wh, runtime_h;
    float battery_temp_c;
    StepDownRail stepdowns[3];
    int   delta_mv;
    int   cells_mv[8];
    float days7_wh[7];

    bool  motion_ok;
    float f_m, l_m, r_m, b_m, imu_r, imu_p;

    int   bpm, breath_rpm, sleep_score;
    bool  sleep_watch_on;
    char  sleep_start[8];
    char  sleep_end[8];
    float body_c;
    char  subject[28];
    char  cur_task[56];
    char  nxt_task[56];
    int   captured_photos;
    char  owner_nick[24];
    int   power_auth_code;
    bool  power_auth_dirty;
} Telemetry;

static Telemetry T = {
    .online = false,
    .net_type = "WIFI",
    .net_ssid = "XLong-2.4G",
    .net_rssi = -52,
    .systemd = {
        {"ollama",       true, 903.9f},
        {"xlong-vision", true, 999.4f},
        {"xlong-ear",    true, 507.6f},
        {"xlong-face",   true, 191.3f},
        {"xlong-tts",    true, 990.2f},
        {"xlong-fusion", true,  55.8f},
    },
    .thermals_c = {50.7f, 48.5f, 46.7f, 47.1f, 42.4f, 48.2f, 46.4f, 45.3f, 50.4f, 41.0f},
    .ram_tot = 15.0f, .ram_used = 7.7f, .ram_free = 5.1f, .ram_buff_cache = 2.5f, .ram_avail = 7.0f,
    .ram_shared_mb = 317,
    .swap_tot = 7.6f, .swap_used_mb = 2.0f, .swap_free = 7.6f,
    .hand_sim_mode = false,
    .cam_mode = "yolo",
    .cam_fps = 28, .tg_sent = 2, .yolo_count = 3,
    .yolo_summary = "person 96% (1.24m)",
    .cam_feedback = "Stream demo aktif - siap ambil foto / kirim Telegram.",
    .face_dist_m = 0.86f,
    .ang_l = false, .ang_f = false, .ang_r = false,
    .faces_str = "Raymond, Clara",
    .face_status_msg = "Ambil sudut Kiri/Depan/Kanan atau simpan barang + lokasi.",
    .face_status_dirty = false,
    .inv_count = 4,
    .inv_summary = "Vit D3 (12) - Rak 1\\nTermometer (2) - Laci A\\nMasker Medis (24) - Rak 2\\nP3K Kit (1) - Lemari B",
    .ha_state = {true, false, true, false, true, false},
    .ha_gas_ppm = 118, .ha_hum_pct = 58, .ha_lux = 340, .ha_fan_pct = 60, .ha_lamp_pct = 75,
    .ha_temp_c = 25.4f,
    .cal_source = "all",
    .gcal_synced = true,
    .cal_count = 5,
    .cal_lines = {
        "07:30  Sarapan & Vitamin D3 1000IU [local]",
        "10:30  Kontrol Dokter RS Pondok Indah [google]",
        "13:00  Makan Siang & Cek Tensi [local]",
        "16:00  Kalibrasi Radar & Patroli Ruang [google]",
        "22:00  Minum Obat Malam & Mode Tidur [local]",
    },
    .speed_ms = 0.36f,
    .rpm_l = 54, .rpm_r = 54, .ddsm_temp = 32,
    .soc = 85.0f, .pack_v = 26.5f, .cur_a = -2.2f, .pwr_w = 58.0f, .today_wh = 184.0f, .runtime_h = 9.0f,
    .battery_temp_c = 31.4f,
    .stepdowns = {
        {"19V Jetson Orin", 19.04f, 1.85f, 35.2f},
        {"5V Sensor Bus",    5.02f, 1.40f,  7.0f},
        {"24V DDSM115",     24.01f, 0.66f, 15.8f},
    },
    .delta_mv = 6,
    .cells_mv = {3317, 3319, 3321, 3320, 3317, 3315, 3316, 3318},
    .days7_wh = {215.0f, 192.0f, 248.0f, 276.0f, 165.0f, 230.0f, 184.0f},
    .motion_ok = true,
    .f_m = 1.24f, .l_m = 0.88f, .r_m = 1.12f, .b_m = 1.84f, .imu_r = 1.2f, .imu_p = -0.8f,
    .bpm = 74, .breath_rpm = 16, .sleep_score = 88,
    .sleep_watch_on = false,
    .sleep_start = "22:15",
    .sleep_end   = "05:35",
    .body_c = 36.6f,
    .subject = "Raymond",
    .cur_task = "Standby Penjaga Ruangan & Lansia",
    .nxt_task = "22:00 Minum Obat Malam",
    .captured_photos = 6,
    .owner_nick = "Ray",
    .power_auth_code = 0,
    .power_auth_dirty = false,
};

// ===================== WIFI, NVS, MUTEX & POST QUEUE =====================
static char          g_wifi_ssid[40] = DEFAULT_WIFI_SSID;
static char          g_wifi_pass[64] = DEFAULT_WIFI_PASS;
static volatile bool g_wifi_reconnect_req = false;
static volatile bool g_wifi_connected     = false;
static volatile bool g_wifi_connecting    = false;
static volatile bool g_wifi_sta_started   = false;
static volatile uint32_t g_wifi_last_disc_ms = 0;

static uint32_t g_eco_ram_hold_until = 0;
static uint32_t g_svc_hold_until[6]  = {0, 0, 0, 0, 0, 0};
static uint32_t g_nick_hold_until    = 0;
static uint32_t g_cam_hold_until     = 0;
static uint32_t g_ang_hold_until     = 0;

typedef struct {
    char endpoint[48];
    char json_body[256];
} PendingPost;

static SemaphoreHandle_t mtx = NULL;
static QueueHandle_t     g_post_queue = NULL;

static bool is_valid_ssid(const char *ssid) {
    return ssid && ssid[0] != '\\0' && strcmp(ssid, DEFAULT_WIFI_SSID) != 0;
}

static void save_wifi_to_nvs(const char *ssid, const char *pass) {
    nvs_handle_t h;
    if (nvs_open("xlong_cfg", NVS_READWRITE, &h) != ESP_OK) return;
    nvs_set_str(h, "ssid", ssid ? ssid : "");
    nvs_set_str(h, "pass", pass ? pass : "");
    nvs_commit(h);
    nvs_close(h);
}

static void save_owner_nick_to_nvs(const char *nick) {
    nvs_handle_t h;
    if (nvs_open("xlong_cfg", NVS_READWRITE, &h) != ESP_OK) return;
    nvs_set_str(h, "nick", nick ? nick : "Ray");
    nvs_commit(h);
    nvs_close(h);
}

static void load_config_from_nvs(void) {
    nvs_handle_t h;
    if (nvs_open("xlong_cfg", NVS_READONLY, &h) != ESP_OK) return;
    size_t sz = sizeof(g_wifi_ssid);
    char tmp_ssid[40] = {0};
    if (nvs_get_str(h, "ssid", tmp_ssid, &sz) == ESP_OK && tmp_ssid[0] != '\\0') {
        safe_copy(g_wifi_ssid, sizeof(g_wifi_ssid), tmp_ssid);
        size_t psz = sizeof(g_wifi_pass);
        char tmp_pass[64] = {0};
        if (nvs_get_str(h, "pass", tmp_pass, &psz) == ESP_OK) {
            safe_copy(g_wifi_pass, sizeof(g_wifi_pass), tmp_pass);
        }
    }
    size_t nsz = sizeof(T.owner_nick);
    char tmp_nick[24] = {0};
    if (nvs_get_str(h, "nick", tmp_nick, &nsz) == ESP_OK && tmp_nick[0] != '\\0') {
        safe_copy(T.owner_nick, sizeof(T.owner_nick), tmp_nick);
    }
    nvs_close(h);
}

static void queue_post(const char *ep, const char *body) {
    if (!g_post_queue || !ep || !body) return;
    PendingPost job;
    safe_copy(job.endpoint, sizeof(job.endpoint), ep);
    safe_copy(job.json_body, sizeof(job.json_body), body);
    xQueueSend(g_post_queue, &job, pdMS_TO_TICKS(10));
}

static void queue_post_cjson(const char *ep, cJSON *root) {
    if (!root) return;
    char *s = cJSON_PrintUnformatted(root);
    if (s) {
        queue_post(ep, s);
        cJSON_free(s);
    }
    cJSON_Delete(root);
}

// ===================== LVGL v9.6 UI POINTERS & STATE =====================
static bool g_ui_ready    = false;
static bool g_bright_mode = false;
static int  cur_page      = 0;

static lv_obj_t *pages[8];
static lv_obj_t *nav_btns[8];

// Header & Page 0 3D SLAM + Radial Gauges
static lv_obj_t *g_hdr_mask = NULL, *hdr_state_box = NULL, *hdr_state_lbl = NULL;
static lv_obj_t *hdr_net = NULL, *hdr_owner = NULL;
static lv_obj_t *slam_vp = NULL, *slam_grid_lines[5], *slam_side_lines[2], *slam_sweep_line = NULL;
static lv_obj_t *slam_bot = NULL, *slam_obj_f = NULL, *slam_obj_l = NULL, *slam_obj_r = NULL;
static lv_obj_t *lbl_slam_dist = NULL, *lbl_slam_imu = NULL;
static lv_obj_t *arc_speed = NULL, *lbl_speed = NULL, *lbl_ddsm_sub = NULL;
static lv_obj_t *arc_soc = NULL, *lbl_soc = NULL, *lbl_soc_sub = NULL;
static lv_obj_t *lbl_p0_pwr = NULL, *lbl_p0_batt = NULL, *lbl_p0_ram = NULL;
static lv_obj_t *lbl_p0_task = NULL, *lbl_p0_next = NULL;
static lv_point_precise_t slam_pts[5][2], slam_rail_pts[2][2], sweep_pts[2];
static float slam_phase = 0.0f;

// Page 1 Vitals, Sleep Quality & Thermal IR 4x4
static lv_obj_t *arc_bpm = NULL, *lbl_bpm = NULL, *arc_breath = NULL, *lbl_breath = NULL;
static lv_obj_t *lbl_sleep_score = NULL, *bar_sleep = NULL, *lbl_sleep_detail = NULL;
static lv_obj_t *btn_sleep_watch = NULL, *lbl_sleep_watch_st = NULL;
static lv_obj_t *lbl_bodyc = NULL, *p1_fever_badge = NULL, *lbl_fever_status = NULL, *lbl_subj = NULL;
static lv_obj_t *therm_cells[16];

// Page 2 Orbbec Stream, Reticle HUD & Telegram
static lv_obj_t *btn_cam_yolo = NULL, *btn_cam_raw = NULL, *btn_cam_depth = NULL;
static lv_obj_t *lbl_cam_fps = NULL, *lbl_cam_mode_badge = NULL, *lbl_cam_yolo = NULL;
static lv_obj_t *lbl_cam_yolo_sub = NULL, *lbl_cam_hud = NULL, *lbl_cam_tg_cnt = NULL, *lbl_cam_fb = NULL;

// Page 3 Face Enrollment & Inventory
static lv_obj_t *lbl_face_dist_box = NULL, *lbl_face_dist_txt = NULL, *bar_face_dist = NULL;
static lv_obj_t *btn_ang_l = NULL, *btn_ang_f = NULL, *btn_ang_r = NULL;
static lv_obj_t *lbl_face_angles = NULL, *lbl_enrolled_list = NULL, *lbl_face_photos = NULL, *lbl_inv_summary = NULL;

// Page 4 Smart Home & To-Do
static lv_obj_t *btn_ha[6];
static lv_obj_t *lbl_ha_gas = NULL, *lbl_ha_env = NULL, *lbl_ha_lux = NULL, *lbl_ha_dim = NULL;

// Page 5 Calendar
static lv_obj_t *btn_cal_all = NULL, *btn_cal_local = NULL, *btn_cal_google = NULL;
static lv_obj_t *p5_sync_badge = NULL, *lbl_cal_sync_badge = NULL;
static lv_obj_t *lbl_cal_meta = NULL, *lbl_cal_row[5];

// Page 6 BMS + 3 Step-Down + Systemd/RAM/10 Thermals
static lv_obj_t *cell_bars[8], *lbl_bms_sum = NULL, *lbl_stepdown[3], *wh_chart = NULL;
static lv_obj_t *lbl_sys_services = NULL, *lbl_sys_ram = NULL, *lbl_sys_thermals = NULL;
static lv_obj_t *btn_ram_mode = NULL, *lbl_ram_mode = NULL;
static lv_chart_series_t *wh_ser = NULL;

// Page 7 Settings & Global Keyboard / Power Modal
static lv_obj_t *btn_svc[5], *btn_theme_dark = NULL, *btn_theme_bright = NULL;
static lv_obj_t *g_kb = NULL;
static lv_obj_t *g_ta_face_name = NULL, *g_lbl_face_status = NULL;
static lv_obj_t *g_ta_inv_name = NULL, *g_ta_inv_loc = NULL;
static lv_obj_t *g_ta_custom_task = NULL, *g_ta_cal_title = NULL;
static lv_obj_t *g_ta_owner_nick = NULL, *g_ta_wifi_ssid = NULL, *g_ta_wifi_pass = NULL;
static lv_obj_t *g_pwd_modal = NULL, *g_ta_sys_pwd = NULL, *g_lbl_pwd_status = NULL;

static int      g_pwd_fails = 0;
static uint32_t g_pwd_lock_until_ms = 0;
static char     g_pending_power_act[24] = "";
static bool     g_kb_hiding = false;

static void refresh_ui(lv_timer_t *tmr);

// ===================== MODERN GRADIENT BENTO HELPERS (LVGL v9.6) =====================
static lv_obj_t *bento_card(lv_obj_t *p, int32_t x, int32_t y, int32_t w, int32_t h) {
    lv_obj_t *c = lv_obj_create(p);
    lv_obj_set_pos(c, x, y);
    lv_obj_set_size(c, w, h);
    lv_obj_set_style_bg_color(c, C_BENTO_TOP, 0);
    lv_obj_set_style_bg_grad_color(c, C_BENTO_BOT, 0);
    lv_obj_set_style_bg_grad_dir(c, LV_GRAD_DIR_VER, 0);
    lv_obj_set_style_border_color(c, C_BORDER, 0);
    lv_obj_set_style_border_width(c, 1, 0);
    lv_obj_set_style_radius(c, 14, 0);
    lv_obj_set_style_pad_all(c, 12, 0);
    lv_obj_remove_flag(c, LV_OBJ_FLAG_SCROLLABLE);
    if (g_theme_card_cnt < MAX_THEME_CARDS) g_theme_cards[g_theme_card_cnt++] = c;
    return c;
}

static lv_obj_t *bento_subbox(lv_obj_t *p, int32_t x, int32_t y, int32_t w, int32_t h, int32_t pad) {
    lv_obj_t *s = lv_obj_create(p);
    lv_obj_set_pos(s, x, y);
    lv_obj_set_size(s, w, h);
    lv_obj_set_style_bg_color(s, C_SUB, 0);
    lv_obj_set_style_border_color(s, C_BORDER, 0);
    lv_obj_set_style_border_width(s, 1, 0);
    lv_obj_set_style_radius(s, 10, 0);
    lv_obj_set_style_pad_all(s, pad, 0);
    lv_obj_remove_flag(s, LV_OBJ_FLAG_SCROLLABLE);
    if (g_theme_sub_cnt < MAX_THEME_SUBS) g_theme_subs[g_theme_sub_cnt++] = s;
    return s;
}

static lv_obj_t *bento_label(lv_obj_t *p, const char *txt, const lv_font_t *f, lv_color_t col,
                             int32_t x, int32_t y, bool muted, int32_t wrap_w) {
    lv_obj_t *l = lv_label_create(p);
    lv_label_set_text(l, txt);
    lv_obj_set_style_text_font(l, f, 0);
    lv_obj_set_style_text_color(l, col, 0);
    lv_obj_set_pos(l, x, y);
    if (wrap_w > 0) {
        lv_label_set_long_mode(l, XLONG_LONG_WRAP);
        lv_obj_set_width(l, wrap_w);
    }
    if (!lv_color_eq(col, C_RED) && g_theme_label_cnt < MAX_THEME_LABELS) {
        g_theme_labels[g_theme_label_cnt] = l;
        g_theme_label_muted[g_theme_label_cnt] = muted || lv_color_eq(col, C_DGRAY) || lv_color_eq(col, C_LGRAY);
        g_theme_label_cnt++;
    }
    return l;
}

static lv_obj_t *bento_btn(lv_obj_t *p, const char *txt, int32_t x, int32_t y, int32_t w, int32_t h,
                           bool red, lv_event_cb_t cb, void *ud, bool reg_theme) {
    lv_obj_t *b = lv_button_create(p);
    lv_obj_set_pos(b, x, y);
    lv_obj_set_size(b, w, h);
    lv_obj_remove_flag(b, LV_OBJ_FLAG_CLICK_FOCUSABLE);
    lv_obj_set_style_bg_color(b, red ? C_RED : C_IDLE, 0);
    lv_obj_set_style_bg_grad_color(b, red ? C_RED_DARK : C_BENTO_BOT, 0);
    lv_obj_set_style_bg_grad_dir(b, LV_GRAD_DIR_VER, 0);
    lv_obj_set_style_border_color(b, red ? C_RED : C_BORDER, 0);
    lv_obj_set_style_border_width(b, 1, 0);
    lv_obj_set_style_radius(b, 10, 0);
    lv_obj_set_style_shadow_width(b, 0, 0);
    lv_obj_set_style_pad_all(b, 4, 0);
    lv_obj_t *l = lv_label_create(b);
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

static void set_toggle_btn_style(lv_obj_t *b, bool active) {
    if (!b) return;
    lv_color_t idle_top = g_bright_mode ? C_BR_IDLE : C_IDLE;
    lv_color_t idle_bot = g_bright_mode ? C_BR_CARD_BOT : C_BENTO_BOT;
    lv_color_t idle_bdr = g_bright_mode ? C_BR_BORDER : C_BORDER;
    lv_color_t idle_txt = g_bright_mode ? C_BR_TEXT : C_WHITE;
    lv_obj_set_style_bg_color(b, active ? C_RED : idle_top, 0);
    lv_obj_set_style_bg_grad_color(b, active ? C_RED_DARK : idle_bot, 0);
    lv_obj_set_style_border_color(b, active ? C_RED : idle_bdr, 0);
    lv_obj_t *l = lv_obj_get_child(b, 0);
    if (l) lv_obj_set_style_text_color(l, active ? C_WHITE : idle_txt, 0);
}

static lv_obj_t *create_modern_arc(lv_obj_t *p, int32_t x, int32_t y, int32_t size,
                                   int32_t min_v, int32_t max_v, lv_color_t ind_col) {
    lv_obj_t *a = lv_arc_create(p);
    lv_obj_set_pos(a, x, y);
    lv_obj_set_size(a, size, size);
    lv_arc_set_rotation(a, 150);
    lv_arc_set_bg_angles(a, 0, 240);
    lv_arc_set_range(a, min_v, max_v);
    lv_obj_remove_style(a, NULL, LV_PART_KNOB);
    lv_obj_remove_flag(a, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_set_style_arc_color(a, C_IDLE, LV_PART_MAIN);
    lv_obj_set_style_arc_width(a, 8, LV_PART_MAIN);
    lv_obj_set_style_arc_color(a, ind_col, LV_PART_INDICATOR);
    lv_obj_set_style_arc_width(a, 8, LV_PART_INDICATOR);
    if (g_theme_arc_cnt < MAX_THEME_ARCS) g_theme_arcs[g_theme_arc_cnt++] = a;
    return a;
}

// ===================== GLOBAL KEYBOARD & PAIRED INPUT FLOW =====================
static void hide_global_keyboard(void) {
    if (!g_kb || g_kb_hiding) return;
    g_kb_hiding = true;
    lv_obj_t *prev = lv_keyboard_get_textarea(g_kb);
    if (prev) lv_obj_remove_state(prev, LV_STATE_FOCUSED);
    lv_keyboard_set_textarea(g_kb, NULL);
    lv_obj_add_flag(g_kb, LV_OBJ_FLAG_HIDDEN);
    if (pages[5]) lv_obj_set_y(pages[5], 64);
    if (pages[7]) lv_obj_set_y(pages[7], 64);
    g_kb_hiding = false;
}

static void show_global_keyboard(lv_obj_t *ta) {
    if (!g_kb || !ta) return;
    lv_obj_t *prev = lv_keyboard_get_textarea(g_kb);
    if (prev && prev != ta) lv_obj_remove_state(prev, LV_STATE_FOCUSED);
    lv_obj_add_state(ta, LV_STATE_FOCUSED);
    lv_keyboard_set_textarea(g_kb, ta);
    lv_obj_remove_flag(g_kb, LV_OBJ_FLAG_HIDDEN);
    lv_obj_move_foreground(g_kb);
    if (pages[5] && ta == g_ta_cal_title) {
        lv_obj_set_y(pages[5], -148);
    } else if (pages[7] && (ta == g_ta_owner_nick || ta == g_ta_wifi_ssid || ta == g_ta_wifi_pass)) {
        lv_obj_set_y(pages[7], 24);
    }
}

static void trigger_enroll_from_ui(void) {
    if (!g_ta_face_name) return;
    const char *txt = lv_textarea_get_text(g_ta_face_name);
    if (!txt || strlen(txt) < 2) {
        if (g_lbl_face_status) lv_label_set_text(g_lbl_face_status, "Isi nama wajah minimal 2 huruf.");
        return;
    }
    bool ang_l = false, ang_f = false, ang_r = false;
    float dist_m = 0.86f;
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30)) == pdTRUE) {
        ang_l = T.ang_l;
        ang_f = T.ang_f;
        ang_r = T.ang_r;
        dist_m = T.face_dist_m;
        if (strstr(T.faces_str, "Belum ada") != NULL) {
            safe_copy(T.faces_str, sizeof(T.faces_str), txt);
        } else if (strstr(T.faces_str, txt) == NULL) {
            safe_cat(T.faces_str, sizeof(T.faces_str), ", ");
            safe_cat(T.faces_str, sizeof(T.faces_str), txt);
        }
        T.captured_photos += ((ang_l ? 1 : 0) + (ang_f ? 1 : 0) + (ang_r ? 1 : 0) + 1);
        T.ang_l = false;
        T.ang_f = false;
        T.ang_r = false;
        xSemaphoreGive(mtx);
    }
    cJSON *doc = cJSON_CreateObject();
    cJSON_AddStringToObject(doc, "action", "daftar_wajah");
    cJSON_AddStringToObject(doc, "param", txt);
    cJSON *angles = cJSON_AddObjectToObject(doc, "angles");
    cJSON_AddBoolToObject(angles, "left", ang_l);
    cJSON_AddBoolToObject(angles, "front", ang_f);
    cJSON_AddBoolToObject(angles, "right", ang_r);
    cJSON_AddNumberToObject(doc, "distance_m", (double)(roundf(dist_m * 100.0f) / 100.0f));
    queue_post_cjson("/api/action", doc);

    char msg[96];
    snprintf(msg, sizeof(msg), "Wajah %.24s disimpan (Vision :5000 / demo).", txt);
    if (g_lbl_face_status) lv_label_set_text(g_lbl_face_status, msg);
    lv_textarea_set_text(g_ta_face_name, "");
    refresh_ui(NULL);
}

static void trigger_inventory_photo_from_ui(void) {
    const char *name = g_ta_inv_name ? lv_textarea_get_text(g_ta_inv_name) : "";
    cJSON *doc = cJSON_CreateObject();
    cJSON_AddStringToObject(doc, "item", (name && name[0] != '\\0') ? name : "new_item");
    cJSON_AddStringToObject(doc, "file", "inv_snap.jpg");
    queue_post_cjson("/api/inventory/photo", doc);
    if (g_lbl_face_status) lv_label_set_text(g_lbl_face_status, "Foto barang diambil -> siap simpan ke Inventory!");
}

static void trigger_inventory_save_from_ui(void) {
    if (!g_ta_inv_name || !g_ta_inv_loc) return;
    const char *name = lv_textarea_get_text(g_ta_inv_name);
    const char *loc  = lv_textarea_get_text(g_ta_inv_loc);
    if (!name || strlen(name) < 2) {
        if (g_lbl_face_status) lv_label_set_text(g_lbl_face_status, "Isi nama barang minimal 2 huruf.");
        return;
    }
    if (!loc || strlen(loc) < 2) {
        if (g_lbl_face_status) lv_label_set_text(g_lbl_face_status, "Isi lokasi rak penyimpanan barang.");
        show_global_keyboard(g_ta_inv_loc);
        return;
    }
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30)) == pdTRUE) {
        T.inv_count++;
        char prev[120];
        safe_copy(prev, sizeof(prev), T.inv_summary);
        snprintf(T.inv_summary, sizeof(T.inv_summary), "%.24s (1) - %.20s\\n%.100s", name, loc, prev);
        xSemaphoreGive(mtx);
    }
    cJSON *doc = cJSON_CreateObject();
    cJSON_AddStringToObject(doc, "name", name);
    cJSON_AddStringToObject(doc, "location", loc);
    cJSON_AddNumberToObject(doc, "stock", 1);
    cJSON_AddBoolToObject(doc, "photo_captured", true);
    queue_post_cjson("/api/inventory/add", doc);

    char msg[96];
    snprintf(msg, sizeof(msg), "Barang %.24s disimpan di %.24s!", name, loc);
    if (g_lbl_face_status) lv_label_set_text(g_lbl_face_status, msg);
    lv_textarea_set_text(g_ta_inv_name, "");
    lv_textarea_set_text(g_ta_inv_loc, "");
    refresh_ui(NULL);
}

static void trigger_custom_task_from_ui(void) {
    if (!g_ta_custom_task) return;
    const char *cmd = lv_textarea_get_text(g_ta_custom_task);
    if (!cmd || strlen(cmd) < 2) return;
    cJSON *doc = cJSON_CreateObject();
    cJSON_AddStringToObject(doc, "action", "custom_task");
    cJSON_AddStringToObject(doc, "command", cmd);
    queue_post_cjson("/api/action", doc);
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30)) == pdTRUE) {
        safe_copy(T.cur_task, sizeof(T.cur_task), cmd);
        xSemaphoreGive(mtx);
    }
    lv_textarea_set_text(g_ta_custom_task, "");
    refresh_ui(NULL);
}

static void trigger_add_calendar_from_ui(void) {
    if (!g_ta_cal_title) return;
    const char *title = lv_textarea_get_text(g_ta_cal_title);
    if (!title || strlen(title) < 2) return;
    char src[12] = "local";
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30)) == pdTRUE) {
        if (strcmp(T.cal_source, "google") == 0) safe_copy(src, sizeof(src), "google");
        for (int i = 4; i > 0; i--) {
            safe_copy(T.cal_lines[i], sizeof(T.cal_lines[i]), T.cal_lines[i - 1]);
        }
        snprintf(T.cal_lines[0], sizeof(T.cal_lines[0]), "Baru  %.44s [%.8s]", title, src);
        if (T.cal_count < 5) T.cal_count++;
        xSemaphoreGive(mtx);
    }
    cJSON *doc = cJSON_CreateObject();
    cJSON_AddStringToObject(doc, "title", title);
    cJSON_AddStringToObject(doc, "source", src);
    queue_post_cjson("/api/calendar/add", doc);
    lv_textarea_set_text(g_ta_cal_title, "");
    refresh_ui(NULL);
}

static void trigger_owner_nick_from_ui(void) {
    if (!g_ta_owner_nick) return;
    const char *nick = lv_textarea_get_text(g_ta_owner_nick);
    if (!nick || strlen(nick) < 2) return;
    save_owner_nick_to_nvs(nick);
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30)) == pdTRUE) {
        safe_copy(T.owner_nick, sizeof(T.owner_nick), nick);
        g_nick_hold_until = millis_now() + OPTIMISTIC_HOLD_MS;
        xSemaphoreGive(mtx);
    }
    cJSON *doc = cJSON_CreateObject();
    cJSON_AddStringToObject(doc, "owner_nick", nick);
    queue_post_cjson("/api/settings", doc);
    refresh_ui(NULL);
}

static void trigger_wifi_save_from_ui(void) {
    if (!g_ta_wifi_ssid || !g_ta_wifi_pass) return;
    const char *ssid = lv_textarea_get_text(g_ta_wifi_ssid);
    const char *pass = lv_textarea_get_text(g_ta_wifi_pass);
    if (!ssid || ssid[0] == '\\0') return;

    save_wifi_to_nvs(ssid, pass ? pass : "");
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(50)) == pdTRUE) {
        safe_copy(g_wifi_ssid, sizeof(g_wifi_ssid), ssid);
        safe_copy(g_wifi_pass, sizeof(g_wifi_pass), pass ? pass : "");
        g_wifi_reconnect_req = true;
        xSemaphoreGive(mtx);
    }
    cJSON *doc = cJSON_CreateObject();
    cJSON_AddStringToObject(doc, "wifi_ssid", ssid);
    cJSON_AddStringToObject(doc, "wifi_pass", pass ? pass : "");
    queue_post_cjson("/api/settings", doc);
}

static void trigger_power_pwd_check(void) {
    if (!g_ta_sys_pwd) return;
    uint32_t now = millis_now();
    if (g_pwd_lock_until_ms != 0U && (int32_t)(g_pwd_lock_until_ms - now) > 0) {
        uint32_t rem = (g_pwd_lock_until_ms - now + 999U) / 1000U;
        char buf[64];
        snprintf(buf, sizeof(buf), "Terkunci! Tunggu %" PRIu32 " detik lagi.", rem);
        if (g_lbl_pwd_status) lv_label_set_text(g_lbl_pwd_status, buf);
        return;
    }
    bool is_online = false;
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30)) == pdTRUE) {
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
    const char *entered = lv_textarea_get_text(g_ta_sys_pwd);
    if (!entered || entered[0] == '\\0') {
        if (g_lbl_pwd_status) lv_label_set_text(g_lbl_pwd_status, "Masukkan password terlebih dahulu.");
        return;
    }
    cJSON *doc = cJSON_CreateObject();
    cJSON_AddStringToObject(doc, "action", g_pending_power_act);
    cJSON_AddStringToObject(doc, "password", entered);
    queue_post_cjson("/api/system/power", doc);
    lv_textarea_set_text(g_ta_sys_pwd, "");
    if (g_lbl_pwd_status) lv_label_set_text(g_lbl_pwd_status, "Memverifikasi password ke Jetson...");
}

static void kb_auto_event_cb(lv_event_t *e) {
    lv_event_code_t code = lv_event_get_code(e);
    lv_obj_t *ta = lv_event_get_target_obj(e);

    if (code == LV_EVENT_FOCUSED || code == LV_EVENT_CLICKED) {
        show_global_keyboard(ta);
    } else if (code == LV_EVENT_DEFOCUSED || code == LV_EVENT_CANCEL) {
        hide_global_keyboard();
    } else if (code == LV_EVENT_READY) {
        if (ta == g_ta_sys_pwd) {
            trigger_power_pwd_check();
            return;
        }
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

static void init_global_keyboard(void) {
    if (g_kb) return;
    g_kb = lv_keyboard_create(lv_layer_top());
    lv_obj_set_size(g_kb, EXAMPLE_LCD_H_RES, 220);
    lv_obj_align(g_kb, LV_ALIGN_BOTTOM_MID, 0, 0);
    lv_obj_remove_flag(g_kb, LV_OBJ_FLAG_CLICK_FOCUSABLE);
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

static lv_obj_t *bento_textarea(lv_obj_t *p, int32_t x, int32_t y, int32_t w, int32_t h,
                                const char *placeholder, uint32_t max_len, bool pwd) {
    lv_obj_t *ta = lv_textarea_create(p);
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
    lv_obj_add_event_cb(ta, kb_auto_event_cb, LV_EVENT_ALL, NULL);
    if (g_theme_input_cnt < MAX_THEME_INPUTS) g_theme_inputs[g_theme_input_cnt++] = ta;
    return ta;
}

// ===================== PAGE SWITCHING & PURE-C EVENT CALLBACKS =====================
static void go_page(int idx) {
    hide_global_keyboard();
    cur_page = idx;
    lv_color_t idle_bg  = g_bright_mode ? C_BR_IDLE : C_IDLE;
    lv_color_t idle_bdr = g_bright_mode ? C_BR_BORDER : C_BORDER;
    lv_color_t idle_txt = g_bright_mode ? C_BR_TEXT : C_WHITE;
    for (int i = 0; i < 8; i++) {
        lv_obj_t *lbl = lv_obj_get_child(nav_btns[i], 0);
        if (i == idx) {
            lv_obj_remove_flag(pages[i], LV_OBJ_FLAG_HIDDEN);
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
    refresh_ui(NULL);
}

static void on_nav(lv_event_t *e) {
    go_page((int)(intptr_t)lv_event_get_user_data(e));
}

static void on_action(lv_event_t *e) {
    const char *act = (const char *)lv_event_get_user_data(e);
    if (!act) return;
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30)) == pdTRUE) {
        snprintf(T.cur_task, sizeof(T.cur_task), "Aksi aktif: %.36s", act);
        xSemaphoreGive(mtx);
    }
    cJSON *doc = cJSON_CreateObject();
    cJSON_AddStringToObject(doc, "action", act);
    queue_post_cjson("/api/action", doc);
    refresh_ui(NULL);
}

static void on_toggle_sleep_watch(lv_event_t *e) {
    (void)e;
    bool next_st = false;
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30)) == pdTRUE) {
        T.sleep_watch_on = !T.sleep_watch_on;
        next_st = T.sleep_watch_on;
        xSemaphoreGive(mtx);
    }
    cJSON *doc = cJSON_CreateObject();
    cJSON_AddStringToObject(doc, "action", next_st ? "watch_sleep_on" : "watch_sleep_off");
    queue_post_cjson("/api/action", doc);
    refresh_ui(NULL);
}

static void on_cam_mode(lv_event_t *e) {
    const char *m = (const char *)lv_event_get_user_data(e);
    if (!m) return;
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30)) == pdTRUE) {
        safe_copy(T.cam_mode, sizeof(T.cam_mode), m);
        g_cam_hold_until = millis_now() + OPTIMISTIC_HOLD_MS;
        snprintf(T.cam_feedback, sizeof(T.cam_feedback), "Mode tampilan kamera diubah ke %.10s.", m);
        xSemaphoreGive(mtx);
    }
    cJSON *doc = cJSON_CreateObject();
    cJSON_AddStringToObject(doc, "mode", m);
    queue_post_cjson("/api/camera/stream_mode", doc);
    refresh_ui(NULL);
}

static void on_cam_snap(lv_event_t *e) {
    (void)e;
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30)) == pdTRUE) {
        T.captured_photos++;
        snprintf(T.cam_feedback, sizeof(T.cam_feedback), "Snapshot tersimpan lokal (#%d).", T.captured_photos);
        xSemaphoreGive(mtx);
    }
    queue_post("/api/camera/snapshot", "{\\"mode\\":\\"yolo\\",\\"save\\":true}");
    refresh_ui(NULL);
}

static void on_cam_telegram(lv_event_t *e) {
    (void)e;
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30)) == pdTRUE) {
        T.tg_sent++;
        snprintf(T.cam_feedback, sizeof(T.cam_feedback), "Snapshot YOLO dikirim ke Telegram (#%d).", T.tg_sent);
        xSemaphoreGive(mtx);
    }
    queue_post("/api/camera/send_telegram", "{\\"mode\\":\\"yolo\\",\\"include_yolo\\":true}");
    refresh_ui(NULL);
}

static void on_face_angle(lv_event_t *e) {
    const char *ang = (const char *)lv_event_get_user_data(e);
    if (!ang) return;
    float dist_m = 0.86f;
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30)) == pdTRUE) {
        if (strcmp(ang, "left") == 0) T.ang_l = true;
        if (strcmp(ang, "front") == 0) T.ang_f = true;
        if (strcmp(ang, "right") == 0) T.ang_r = true;
        g_ang_hold_until = millis_now() + OPTIMISTIC_HOLD_MS;
        dist_m = T.face_dist_m;
        xSemaphoreGive(mtx);
    }
    cJSON *doc = cJSON_CreateObject();
    cJSON_AddStringToObject(doc, "angle", ang);
    cJSON_AddNumberToObject(doc, "distance_m", (double)(roundf(dist_m * 100.0f) / 100.0f));
    queue_post_cjson("/api/face/capture_angle", doc);
    refresh_ui(NULL);
}

static void on_toggle_eco_ram(lv_event_t *e) {
    (void)e;
    bool next_mode = false;
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30)) == pdTRUE) {
        T.hand_sim_mode = !T.hand_sim_mode;
        next_mode = T.hand_sim_mode;
        g_eco_ram_hold_until = millis_now() + OPTIMISTIC_HOLD_MS;
        xSemaphoreGive(mtx);
    }
    cJSON *doc = cJSON_CreateObject();
    cJSON_AddBoolToObject(doc, "enable", next_mode);
    queue_post_cjson("/api/training_mode", doc);
    refresh_ui(NULL);
}

static void on_cal_source(lv_event_t *e) {
    const char *src = (const char *)lv_event_get_user_data(e);
    if (!src) return;
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30)) == pdTRUE) {
        safe_copy(T.cal_source, sizeof(T.cal_source), src);
        xSemaphoreGive(mtx);
    }
    cJSON *doc = cJSON_CreateObject();
    cJSON_AddStringToObject(doc, "source", src);
    queue_post_cjson("/api/calendar/filter", doc);
    refresh_ui(NULL);
}

static void on_cal_sync(lv_event_t *e) {
    (void)e;
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30)) == pdTRUE) {
        T.gcal_synced = true;
        xSemaphoreGive(mtx);
    }
    queue_post("/api/calendar/sync", "{\\"provider\\":\\"google_calendar\\"}");
    refresh_ui(NULL);
}

static void on_ha_device(lv_event_t *e) {
    int idx = (int)(intptr_t)lv_event_get_user_data(e);
    static const char *ids[6] = {"ac_tamu", "ac_kamar", "lampu_tamu", "lampu_kamar", "lampu_dapur", "lampu_teras"};
    if (idx < 0 || idx >= 6) return;
    bool next_state = false;
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30)) == pdTRUE) {
        T.ha_state[idx] = !T.ha_state[idx];
        next_state = T.ha_state[idx];
        xSemaphoreGive(mtx);
    }
    cJSON *doc = cJSON_CreateObject();
    cJSON_AddStringToObject(doc, "id", ids[idx]);
    cJSON_AddStringToObject(doc, "state", next_state ? "ON" : "OFF");
    queue_post_cjson("/api/home_assistant/device", doc);
    refresh_ui(NULL);
}

static void apply_lvgl_theme(bool bright) {
    g_bright_mode = bright;
    lv_obj_t *scr = lv_screen_active();
    lv_obj_set_style_bg_color(scr, bright ? C_BR_CANVAS : C_BLACK, 0);

    for (int i = 0; i < g_theme_card_cnt; i++) {
        lv_obj_t *c = g_theme_cards[i];
        if (!c) continue;
        lv_obj_set_style_bg_color(c, bright ? C_BR_CARD_TOP : C_BENTO_TOP, 0);
        lv_obj_set_style_bg_grad_color(c, bright ? C_BR_CARD_BOT : C_BENTO_BOT, 0);
        lv_obj_set_style_border_color(c, bright ? C_BR_BORDER : C_BORDER, 0);
    }
    if (g_pwd_modal) lv_obj_set_style_border_color(g_pwd_modal, C_RED, 0);

    for (int i = 0; i < g_theme_sub_cnt; i++) {
        lv_obj_t *s = g_theme_subs[i];
        if (!s) continue;
        lv_obj_set_style_bg_color(s, bright ? C_BR_SUB : C_SUB, 0);
        lv_obj_set_style_border_color(s, bright ? C_BR_BORDER : C_BORDER, 0);
    }
    if (lbl_face_dist_box) lv_obj_set_style_border_color(lbl_face_dist_box, C_RED, 0);

    for (int i = 0; i < g_theme_label_cnt; i++) {
        lv_obj_t *l = g_theme_labels[i];
        if (!l) continue;
        lv_obj_set_style_text_color(l,
            g_theme_label_muted[i] ? (bright ? C_BR_MUTED : C_DGRAY) : (bright ? C_BR_TEXT : C_WHITE), 0);
    }

    for (int i = 0; i < g_theme_input_cnt; i++) {
        lv_obj_t *ta = g_theme_inputs[i];
        if (!ta) continue;
        lv_obj_set_style_bg_color(ta, bright ? C_BR_SUB : C_SUB, 0);
        lv_obj_set_style_text_color(ta, bright ? C_BR_TEXT : C_WHITE, 0);
        lv_obj_set_style_border_color(ta, bright ? C_BR_BORDER : C_BORDER, 0);
    }

    for (int i = 0; i < g_theme_idle_btn_cnt; i++) {
        lv_obj_t *b = g_theme_idle_btns[i];
        if (!b) continue;
        lv_obj_set_style_bg_color(b, bright ? C_BR_IDLE : C_IDLE, 0);
        lv_obj_set_style_bg_grad_color(b, bright ? C_BR_CARD_BOT : C_BENTO_BOT, 0);
        lv_obj_set_style_border_color(b, bright ? C_BR_BORDER : C_BORDER, 0);
        lv_obj_t *l = lv_obj_get_child(b, 0);
        if (l) lv_obj_set_style_text_color(l, bright ? C_BR_TEXT : C_WHITE, 0);
    }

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

    cJSON *doc = cJSON_CreateObject();
    cJSON_AddStringToObject(doc, "theme_mode", bright ? "bright" : "dark");
    queue_post_cjson("/api/settings", doc);
}

static void on_toggle_service(lv_event_t *e) {
    const char *svc = (const char *)lv_event_get_user_data(e);
    if (!svc) return;
    cJSON *doc = cJSON_CreateObject();
    cJSON_AddStringToObject(doc, "service", svc);
    uint32_t hold_until = millis_now() + OPTIMISTIC_HOLD_MS;
    if (strcmp(svc, "all") == 0) {
        bool any_on = false;
        if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30)) == pdTRUE) {
            for (int i = 0; i < 6; i++) if (T.systemd[i].active) any_on = true;
            for (int i = 0; i < 6; i++) {
                T.systemd[i].active = !any_on;
                g_svc_hold_until[i] = hold_until;
            }
            xSemaphoreGive(mtx);
        }
        cJSON_AddBoolToObject(doc, "enable", !any_on);
    } else {
        bool next_en = false;
        bool found = false;
        if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30)) == pdTRUE) {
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
        if (found) cJSON_AddBoolToObject(doc, "enable", next_en);
        else cJSON_AddStringToObject(doc, "action", "toggle");
    }
    queue_post_cjson("/api/service/toggle", doc);
    refresh_ui(NULL);
}

static void on_request_power(lv_event_t *e) {
    const char *act = (const char *)lv_event_get_user_data(e);
    if (!act) return;
    safe_copy(g_pending_power_act, sizeof(g_pending_power_act), act);
    if (g_ta_sys_pwd) lv_textarea_set_text(g_ta_sys_pwd, "");
    bool is_online = false;
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(30)) == pdTRUE) {
        is_online = T.online;
        xSemaphoreGive(mtx);
    }
    uint32_t now = millis_now();
    if (g_lbl_pwd_status) {
        char buf[96];
        if (!is_online) {
            lv_label_set_text(g_lbl_pwd_status, "Jetson OFFLINE! Perintah daya ditolak saat offline.");
        } else if (g_pwd_lock_until_ms != 0U && (int32_t)(g_pwd_lock_until_ms - now) > 0) {
            uint32_t rem = (g_pwd_lock_until_ms - now + 999U) / 1000U;
            snprintf(buf, sizeof(buf), "Terkunci! Tunggu %" PRIu32 " detik lagi.", rem);
            lv_label_set_text(g_lbl_pwd_status, buf);
        } else {
            snprintf(buf, sizeof(buf), "Aksi: %.20s - diverifikasi Jetson (salah 3x kunci 60d).", act);
            lv_label_set_text(g_lbl_pwd_status, buf);
        }
    }
    if (g_pwd_modal) {
        lv_obj_remove_flag(g_pwd_modal, LV_OBJ_FLAG_HIDDEN);
        lv_obj_move_foreground(g_pwd_modal);
    }
    if (g_ta_sys_pwd) show_global_keyboard(g_ta_sys_pwd);
}

// Callback tombol spesifik (C murni, tanpa C++ lambda)
static void on_btn_enroll_save(lv_event_t *e)    { (void)e; hide_global_keyboard(); trigger_enroll_from_ui(); }
static void on_btn_inv_photo(lv_event_t *e)      { (void)e; trigger_inventory_photo_from_ui(); }
static void on_btn_inv_save(lv_event_t *e)       { (void)e; hide_global_keyboard(); trigger_inventory_save_from_ui(); }
static void on_btn_custom_task(lv_event_t *e)    { (void)e; hide_global_keyboard(); trigger_custom_task_from_ui(); }
static void on_btn_cal_add(lv_event_t *e)        { (void)e; hide_global_keyboard(); trigger_add_calendar_from_ui(); }
static void on_btn_owner_save(lv_event_t *e)     { (void)e; hide_global_keyboard(); trigger_owner_nick_from_ui(); }
static void on_btn_wifi_save(lv_event_t *e)      { (void)e; hide_global_keyboard(); trigger_wifi_save_from_ui(); }
static void on_btn_theme_dark(lv_event_t *e)     { (void)e; apply_lvgl_theme(false); }
static void on_btn_theme_bright(lv_event_t *e)   { (void)e; apply_lvgl_theme(true); }
static void on_btn_pwd_exec(lv_event_t *e)       { (void)e; trigger_power_pwd_check(); }
static void on_btn_pwd_cancel(lv_event_t *e) {
    (void)e;
    if (g_pwd_modal) lv_obj_add_flag(g_pwd_modal, LV_OBJ_FLAG_HIDDEN);
    hide_global_keyboard();
}

// ===================== DYNAMIC 3D PERSPECTIVE SLAM ANIMATOR (120ms, PAGE 0 ONLY) =====================
static void animate_slam_3d(lv_timer_t *tmr) {
    (void)tmr;
    if (!g_ui_ready || cur_page != 0) return;

    bool motion_ok = true;
    float f_m = 1.24f, l_m = 0.88f, r_m = 1.12f;
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(10)) == pdTRUE) {
        motion_ok = T.motion_ok;
        f_m = T.f_m;
        l_m = T.l_m;
        r_m = T.r_m;
        xSemaphoreGive(mtx);
    }

    slam_phase = fmodf(slam_phase + (motion_ok ? 0.14f : 0.04f), 1.0f);
    for (int i = 0; i < 5; i++) {
        float p = fmodf(((float)i / 5.0f) + slam_phase * 0.2f, 1.0f);
        int32_t y = 26 + (int32_t)(powf(p, 1.75f) * 168.0f);
        int32_t spread = 26 + (int32_t)(powf(p, 1.25f) * 100.0f);
        slam_pts[i][0].x = (lv_value_precise_t)(135 - spread);
        slam_pts[i][0].y = (lv_value_precise_t)y;
        slam_pts[i][1].x = (lv_value_precise_t)(135 + spread);
        slam_pts[i][1].y = (lv_value_precise_t)y;
        lv_line_set_points(slam_grid_lines[i], slam_pts[i], 2);
    }

    float a = sinf(slam_phase * 6.2831f) * 0.85f;
    sweep_pts[0].x = (lv_value_precise_t)135;
    sweep_pts[0].y = (lv_value_precise_t)204;
    sweep_pts[1].x = (lv_value_precise_t)(135 + (int32_t)(sinf(a) * 102.0f));
    sweep_pts[1].y = (lv_value_precise_t)(204 - (int32_t)(cosf(a) * 156.0f));
    lv_line_set_points(slam_sweep_line, sweep_pts, 2);

    int32_t fy = 156 - (int32_t)(fminf(2.4f, fmaxf(0.25f, f_m)) * 46.0f);
    lv_obj_set_pos(slam_obj_f, 109, fy);
    lv_obj_set_style_bg_color(slam_obj_f, f_m < 0.65f ? C_RED : (g_bright_mode ? C_BR_TEXT : C_WHITE), 0);
    lv_obj_set_pos(slam_obj_l, 16 + (int32_t)(fminf(2.0f, l_m) * 18.0f), 104);
    lv_obj_set_pos(slam_obj_r, 240 - (int32_t)(fminf(2.0f, r_m) * 18.0f), 104);
}

// ===================== BUILD 8-PAGE FUTURISTIC TESLA/BYD COCKPIT UI =====================
static void build_ui(void) {
    lv_obj_t *scr = lv_screen_active();
    lv_obj_set_style_bg_color(scr, C_BLACK, 0);
    lv_obj_remove_flag(scr, LV_OBJ_FLAG_SCROLLABLE);

    // 1. LEFT NAV RAIL (8 Icons, 56x464, pad_all=6 -> inner 44x452)
    lv_obj_t *rail = bento_card(scr, 8, 8, 56, 464);
    lv_obj_set_style_pad_all(rail, 6, 0);
    lv_obj_t *qbox = lv_obj_create(rail);
    lv_obj_set_pos(qbox, 2, 0);
    lv_obj_set_size(qbox, 40, 34);
    lv_obj_set_style_pad_all(qbox, 0, 0);
    lv_obj_set_style_bg_color(qbox, C_RED, 0);
    lv_obj_set_style_bg_grad_color(qbox, C_RED_DARK, 0);
    lv_obj_set_style_bg_grad_dir(qbox, LV_GRAD_DIR_VER, 0);
    lv_obj_set_style_radius(qbox, 10, 0);
    lv_obj_set_style_border_width(qbox, 0, 0);
    lv_obj_remove_flag(qbox, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_t *ql = lv_label_create(qbox);
    lv_label_set_text(ql, "Q");
    lv_obj_set_style_text_font(ql, FONT_LG, 0);
    lv_obj_set_style_text_color(ql, C_WHITE, 0);
    lv_obj_center(ql);

    static const char *nav_ic[8] = {
        LV_SYMBOL_GPS, LV_SYMBOL_CHARGE, LV_SYMBOL_VIDEO, LV_SYMBOL_EYE_OPEN,
        LV_SYMBOL_LIST, LV_SYMBOL_BELL, LV_SYMBOL_BATTERY_FULL, LV_SYMBOL_SETTINGS
    };
    for (int i = 0; i < 8; i++) {
        nav_btns[i] = bento_btn(rail, nav_ic[i], 2, 42 + i * 51, 40, 44, i == 0, on_nav, (void *)(intptr_t)i, false);
    }

    // 2. TOP STATUS BAR DI lv_layer_top() (720x48 di dalam mask 720x62)
    g_hdr_mask = lv_obj_create(lv_layer_top());
    lv_obj_set_pos(g_hdr_mask, 72, 0);
    lv_obj_set_size(g_hdr_mask, 720, 62);
    lv_obj_set_style_bg_color(g_hdr_mask, C_BLACK, 0);
    lv_obj_set_style_border_width(g_hdr_mask, 0, 0);
    lv_obj_set_style_radius(g_hdr_mask, 0, 0);
    lv_obj_set_style_pad_all(g_hdr_mask, 0, 0);
    lv_obj_remove_flag(g_hdr_mask, LV_OBJ_FLAG_SCROLLABLE);

    lv_obj_t *hdr = bento_card(g_hdr_mask, 0, 8, 720, 48);
    lv_obj_set_style_pad_all(hdr, 0, 0);
    bento_label(hdr, "X-Long Q", FONT_LG, C_WHITE, 14, 12, false, 0);
    hdr_state_box = lv_obj_create(hdr);
    lv_obj_set_pos(hdr_state_box, 124, 10);
    lv_obj_set_size(hdr_state_box, 152, 28);
    lv_obj_set_style_pad_all(hdr_state_box, 0, 0);
    lv_obj_set_style_radius(hdr_state_box, 8, 0);
    lv_obj_set_style_border_width(hdr_state_box, 0, 0);
    lv_obj_remove_flag(hdr_state_box, LV_OBJ_FLAG_SCROLLABLE);
    hdr_state_lbl = lv_label_create(hdr_state_box);
    lv_label_set_text(hdr_state_lbl, "DEMO / OFFLINE");
    lv_obj_set_style_text_font(hdr_state_lbl, FONT_XS, 0);
    lv_obj_center(hdr_state_lbl);

    hdr_net = bento_label(hdr, "WIFI: XLong-2.4G (-52dBm)", FONT_XS, C_LGRAY, 286, 16, true, 0);
    lv_label_set_long_mode(hdr_net, XLONG_LONG_DOTS);
    lv_obj_set_width(hdr_net, 230);

    hdr_owner = bento_label(hdr, "85% | 7.0G  Hi, Ray", FONT_XS, C_WHITE, 522, 16, false, 0);
    lv_obj_set_width(hdr_owner, 186);
    lv_obj_set_style_text_align(hdr_owner, LV_TEXT_ALIGN_RIGHT, 0);

    // 3. CREATE 8 PAGE CONTAINERS (720x408)
    for (int i = 0; i < 8; i++) {
        pages[i] = lv_obj_create(scr);
        lv_obj_set_pos(pages[i], 72, 64);
        lv_obj_set_size(pages[i], 720, 408);
        lv_obj_set_style_bg_opa(pages[i], LV_OPA_TRANSP, 0);
        lv_obj_set_style_border_width(pages[i], 0, 0);
        lv_obj_set_style_pad_all(pages[i], 0, 0);
        lv_obj_remove_flag(pages[i], LV_OBJ_FLAG_SCROLLABLE);
        if (i != 0) lv_obj_add_flag(pages[i], LV_OBJ_FLAG_HIDDEN);
    }

    // ==================== PAGE 0: 3D AUTOPILOT SLAM & DRIVE ====================
    lv_obj_t *p0_slam = bento_card(pages[0], 0, 0, 294, 408); // inner 270x384
    bento_label(p0_slam, "3D AUTOPILOT SLAM", FONT_XS, C_DGRAY, 0, 0, true, 0);
    slam_vp = bento_subbox(p0_slam, 0, 20, 270, 232, 0);
    slam_rail_pts[0][0].x = (lv_value_precise_t)109; slam_rail_pts[0][0].y = (lv_value_precise_t)26;
    slam_rail_pts[0][1].x = (lv_value_precise_t)9;   slam_rail_pts[0][1].y = (lv_value_precise_t)196;
    slam_rail_pts[1][0].x = (lv_value_precise_t)161; slam_rail_pts[1][0].y = (lv_value_precise_t)26;
    slam_rail_pts[1][1].x = (lv_value_precise_t)261; slam_rail_pts[1][1].y = (lv_value_precise_t)196;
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

    slam_bot = lv_obj_create(slam_vp);
    lv_obj_set_pos(slam_bot, 123, 198);
    lv_obj_set_size(slam_bot, 24, 16);
    lv_obj_set_style_pad_all(slam_bot, 0, 0);
    lv_obj_set_style_radius(slam_bot, 8, 0);
    lv_obj_set_style_bg_color(slam_bot, C_RED, 0);
    lv_obj_set_style_border_color(slam_bot, C_WHITE, 0);
    lv_obj_set_style_border_width(slam_bot, 2, 0);
    lv_obj_remove_flag(slam_bot, LV_OBJ_FLAG_SCROLLABLE);

    slam_obj_f = lv_obj_create(slam_vp);
    lv_obj_set_size(slam_obj_f, 52, 14);
    lv_obj_set_style_radius(slam_obj_f, 4, 0);
    lv_obj_set_style_border_width(slam_obj_f, 0, 0);
    lv_obj_set_style_pad_all(slam_obj_f, 0, 0);

    slam_obj_l = lv_obj_create(slam_vp);
    lv_obj_set_size(slam_obj_l, 14, 38);
    lv_obj_set_style_bg_color(slam_obj_l, C_LGRAY, 0);
    lv_obj_set_style_radius(slam_obj_l, 4, 0);
    lv_obj_set_style_border_width(slam_obj_l, 0, 0);
    lv_obj_set_style_pad_all(slam_obj_l, 0, 0);

    slam_obj_r = lv_obj_create(slam_vp);
    lv_obj_set_size(slam_obj_r, 14, 38);
    lv_obj_set_style_bg_color(slam_obj_r, C_LGRAY, 0);
    lv_obj_set_style_radius(slam_obj_r, 4, 0);
    lv_obj_set_style_border_width(slam_obj_r, 0, 0);
    lv_obj_set_style_pad_all(slam_obj_r, 0, 0);

    lv_obj_t *p0_dist_box = bento_subbox(p0_slam, 0, 260, 270, 56, 6);
    lbl_slam_dist = bento_label(p0_dist_box, "F 1.24m  |  B 1.84m\\nL 0.88m  |  R 1.12m", FONT_XS, C_WHITE, 0, 4, false, 256);

    lv_obj_t *p0_imu_box = bento_subbox(p0_slam, 0, 324, 270, 58, 6);
    bento_label(p0_imu_box, "IMU ORIENTATION & SAFETY", FONT_XS, C_DGRAY, 0, 0, true, 0);
    lbl_slam_imu = bento_label(p0_imu_box, "Roll +1.2 | Pitch -0.8 | AMAN", FONT_XS, C_WHITE, 0, 20, false, 256);

    lv_obj_t *p0_g1 = bento_card(pages[0], 304, 0, 202, 206); // inner 178x182
    bento_label(p0_g1, "DDSM115 DRIVE", FONT_XS, C_DGRAY, 0, 0, true, 0);
    arc_speed = create_modern_arc(p0_g1, 31, 18, 116, 0, 150, C_RED);
    lbl_speed = bento_label(p0_g1, "0.36 m/s", FONT_SM, C_WHITE, 14, 62, false, 150);
    lv_obj_set_style_text_align(lbl_speed, LV_TEXT_ALIGN_CENTER, 0);
    lbl_ddsm_sub = bento_label(p0_g1, "54/54 RPM | 32C", FONT_XS, C_LGRAY, 0, 144, true, 178);
    lv_obj_set_style_text_align(lbl_ddsm_sub, LV_TEXT_ALIGN_CENTER, 0);

    lv_obj_t *p0_g2 = bento_card(pages[0], 516, 0, 204, 206); // inner 180x182
    bento_label(p0_g2, "DALY BMS 8S", FONT_XS, C_DGRAY, 0, 0, true, 0);
    arc_soc = create_modern_arc(p0_g2, 32, 18, 116, 0, 100, C_RED);
    lbl_soc = bento_label(p0_g2, "85%", FONT_LG, C_WHITE, 15, 58, false, 150);
    lv_obj_set_style_text_align(lbl_soc, LV_TEXT_ALIGN_CENTER, 0);
    lbl_soc_sub = bento_label(p0_g2, "26.5V | 184Wh | 9.0j", FONT_XS, C_LGRAY, 0, 144, true, 180);
    lv_obj_set_style_text_align(lbl_soc_sub, LV_TEXT_ALIGN_CENTER, 0);

    lv_obj_t *p0_bot = bento_card(pages[0], 304, 216, 416, 192); // inner 392x168
    bento_label(p0_bot, "RINGKASAN DAYA, RAM & TUGAS AKTIF", FONT_XS, C_DGRAY, 0, 0, true, 0);
    lv_obj_t *p0_t1 = bento_subbox(p0_bot, 0, 20, 126, 52, 6);
    bento_label(p0_t1, "DAYA LIVE", FONT_XS, C_DGRAY, 0, 0, true, 0);
    lbl_p0_pwr = bento_label(p0_t1, "58W | 26.5V", FONT_XS, C_WHITE, 0, 18, false, 112);

    lv_obj_t *p0_t2 = bento_subbox(p0_bot, 133, 20, 126, 52, 6);
    bento_label(p0_t2, "SUHU BATT", FONT_XS, C_DGRAY, 0, 0, true, 0);
    lbl_p0_batt = bento_label(p0_t2, "31.4C | -2.2A", FONT_XS, C_WHITE, 0, 18, false, 112);

    lv_obj_t *p0_t3 = bento_subbox(p0_bot, 266, 20, 126, 52, 6);
    bento_label(p0_t3, "RAM JETSON", FONT_XS, C_DGRAY, 0, 0, true, 0);
    lbl_p0_ram = bento_label(p0_t3, "Avail 7.0 GiB", FONT_XS, C_WHITE, 0, 18, false, 112);

    lv_obj_t *p0_task_box = bento_subbox(p0_bot, 0, 80, 392, 86, 8);
    bento_label(p0_task_box, "AKTIVITAS & JADWAL BERIKUTNYA", FONT_XS, C_DGRAY, 0, 0, true, 0);
    lbl_p0_task = bento_label(p0_task_box, "Standby Penjaga Ruangan & Lansia", FONT_SM, C_WHITE, 0, 18, false, 374);
    lbl_p0_next = bento_label(p0_task_box, "Next: 22:00 Minum Obat Malam", FONT_XS, C_LGRAY, 0, 46, true, 374);

    // ==================== PAGE 1: 60GHz VITALS, QUALITY SLEEP & THERMAL IR ====================
    lv_obj_t *p1_v = bento_card(pages[1], 0, 0, 430, 408); // inner 406x384
    bento_label(p1_v, "RADAR 60GHz VITALS & QUALITY SLEEP", FONT_XS, C_DGRAY, 0, 0, true, 0);
    arc_bpm = create_modern_arc(p1_v, 20, 24, 164, 40, 160, C_RED);
    lbl_bpm = bento_label(p1_v, "74 BPM", FONT_LG, C_WHITE, 22, 84, false, 160);
    lv_obj_set_style_text_align(lbl_bpm, LV_TEXT_ALIGN_CENTER, 0);
    lv_obj_t *l_hr = bento_label(p1_v, "DETAK JANTUNG", FONT_XS, C_DGRAY, 22, 114, true, 160);
    lv_obj_set_style_text_align(l_hr, LV_TEXT_ALIGN_CENTER, 0);

    arc_breath = create_modern_arc(p1_v, 222, 24, 164, 6, 32, C_RED);
    lbl_breath = bento_label(p1_v, "16 RPM", FONT_LG, C_WHITE, 224, 84, false, 160);
    lv_obj_set_style_text_align(lbl_breath, LV_TEXT_ALIGN_CENTER, 0);
    lv_obj_t *l_br = bento_label(p1_v, "PERNAPASAN", FONT_XS, C_DGRAY, 224, 114, true, 160);
    lv_obj_set_style_text_align(l_br, LV_TEXT_ALIGN_CENTER, 0);

    lv_obj_t *p1_sleep_box = bento_subbox(p1_v, 0, 200, 406, 182, 10);
    bento_label(p1_sleep_box, "QUALITY SLEEP SCORE (60GHz)", FONT_XS, C_DGRAY, 0, 4, true, 0);
    lbl_sleep_score = bento_label(p1_sleep_box, "88 / 100", FONT_LG, C_RED, 286, 0, false, 0);
    lv_obj_set_width(lbl_sleep_score, 98);
    lv_obj_set_style_text_align(lbl_sleep_score, LV_TEXT_ALIGN_RIGHT, 0);
    bar_sleep = lv_bar_create(p1_sleep_box);
    lv_obj_set_pos(bar_sleep, 0, 28);
    lv_obj_set_size(bar_sleep, 384, 14);
    lv_bar_set_range(bar_sleep, 0, 100);
    lv_bar_set_value(bar_sleep, 88, LV_ANIM_OFF);
    lv_obj_set_style_bg_color(bar_sleep, C_IDLE, LV_PART_MAIN);
    lv_obj_set_style_bg_color(bar_sleep, C_RED, LV_PART_INDICATOR);
    lv_obj_set_style_radius(bar_sleep, 7, LV_PART_MAIN);
    lv_obj_set_style_radius(bar_sleep, 7, LV_PART_INDICATOR);
    lbl_sleep_detail = bento_label(p1_sleep_box, "Tidur 22:15 - 05:35 | Durasi 7j 20m | Skor 88", FONT_SM, C_WHITE, 0, 52, false, 384);
    bento_label(p1_sleep_box, "Deep 3j 10m | Light 3j 05m | REM 1j 05m | Sangat Baik", FONT_XS, C_LGRAY, 0, 82, true, 384);
    btn_sleep_watch = bento_btn(p1_sleep_box, "Watch Sleep", 0, 122, 168, 36, true, on_toggle_sleep_watch, NULL, false);
    lbl_sleep_watch_st = bento_label(p1_sleep_box, "Monitoring: Standby", FONT_XS, C_LGRAY, 180, 130, true, 204);

    lv_obj_t *p1_t = bento_card(pages[1], 440, 0, 280, 408); // inner 256x384
    bento_label(p1_t, "THERMAL IR MI0802", FONT_XS, C_DGRAY, 0, 0, true, 0);
    lbl_bodyc = bento_label(p1_t, "36.6 C", FONT_XL, C_WHITE, 0, 22, false, 0);
    p1_fever_badge = lv_obj_create(p1_t);
    lv_obj_set_pos(p1_fever_badge, 0, 62);
    lv_obj_set_size(p1_fever_badge, 146, 26);
    lv_obj_set_style_pad_all(p1_fever_badge, 0, 0);
    lv_obj_set_style_radius(p1_fever_badge, 8, 0);
    lv_obj_set_style_border_width(p1_fever_badge, 0, 0);
    lv_obj_set_style_bg_color(p1_fever_badge, C_IDLE, 0);
    lv_obj_remove_flag(p1_fever_badge, LV_OBJ_FLAG_SCROLLABLE);
    lbl_fever_status = lv_label_create(p1_fever_badge);
    lv_label_set_text(lbl_fever_status, "SUHU NORMAL");
    lv_obj_set_style_text_font(lbl_fever_status, FONT_XS, 0);
    lv_obj_set_style_text_color(lbl_fever_status, C_WHITE, 0);
    lv_obj_center(lbl_fever_status);
    lbl_subj = bento_label(p1_t, "Subjek: Raymond", FONT_SM, C_LGRAY, 0, 96, true, 256);

    lv_obj_t *p1_therm_box = bento_subbox(p1_t, 0, 126, 256, 204, 10);
    static const int heat_map[16] = {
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
        lv_obj_remove_flag(therm_cells[i], LV_OBJ_FLAG_SCROLLABLE);
        lv_color_t hc = (heat_map[i] == 2) ? C_RED : (heat_map[i] == 1 ? C_HEAT_MID : C_HEAT_LOW);
        lv_obj_set_style_bg_color(therm_cells[i], hc, 0);
    }
    bento_label(p1_t, "Min 24.8C | Fall Guard Aktif | Max 36.9C", FONT_XS, C_DGRAY, 0, 340, true, 256);

    // ==================== PAGE 2: ORBBEC STREAM, YOLO & TELEGRAM ====================
    lv_obj_t *p2_vid = bento_card(pages[2], 0, 0, 456, 408); // inner 432x384
    bento_label(p2_vid, "ORBBEC STREAM & YOLO", FONT_XS, C_DGRAY, 0, 6, true, 0);
    btn_cam_yolo  = bento_btn(p2_vid, "YOLO",   216, 0, 66, 28, true,  on_cam_mode, (void *)"yolo",  false);
    btn_cam_raw   = bento_btn(p2_vid, "Kamera", 288, 0, 70, 28, false, on_cam_mode, (void *)"raw",   false);
    btn_cam_depth = bento_btn(p2_vid, "Depth",  364, 0, 68, 28, false, on_cam_mode, (void *)"depth", false);

    lv_obj_t *cam_vp = bento_subbox(p2_vid, 0, 36, 432, 346, 0); // pad_all=0 -> inner 432x346
    lv_obj_t *p2_live_badge = lv_obj_create(cam_vp);
    lv_obj_set_pos(p2_live_badge, 10, 10);
    lv_obj_set_size(p2_live_badge, 114, 24);
    lv_obj_set_style_pad_all(p2_live_badge, 0, 0);
    lv_obj_set_style_radius(p2_live_badge, 6, 0);
    lv_obj_set_style_border_width(p2_live_badge, 0, 0);
    lv_obj_set_style_bg_color(p2_live_badge, C_RED, 0);
    lv_obj_remove_flag(p2_live_badge, LV_OBJ_FLAG_SCROLLABLE);
    lbl_cam_fps = lv_label_create(p2_live_badge);
    lv_label_set_text(lbl_cam_fps, "LIVE 28 FPS");
    lv_obj_set_style_text_font(lbl_cam_fps, FONT_XS, 0);
    lv_obj_set_style_text_color(lbl_cam_fps, C_WHITE, 0);
    lv_obj_center(lbl_cam_fps);

    lbl_cam_mode_badge = bento_label(cam_vp, "MODE: YOLO | DETEKSI: 3", FONT_XS, C_LGRAY, 132, 14, true, 288);
    lv_obj_set_style_text_align(lbl_cam_mode_badge, LV_TEXT_ALIGN_RIGHT, 0);

    lv_obj_t *p2_yolo_box = lv_obj_create(cam_vp);
    lv_obj_set_pos(p2_yolo_box, 46, 52);
    lv_obj_set_size(p2_yolo_box, 340, 184);
    lv_obj_set_style_bg_opa(p2_yolo_box, LV_OPA_TRANSP, 0);
    lv_obj_set_style_border_color(p2_yolo_box, C_RED, 0);
    lv_obj_set_style_border_width(p2_yolo_box, 2, 0);
    lv_obj_set_style_radius(p2_yolo_box, 10, 0);
    lv_obj_set_style_pad_all(p2_yolo_box, 10, 0);
    lv_obj_remove_flag(p2_yolo_box, LV_OBJ_FLAG_SCROLLABLE);
    bento_label(p2_yolo_box, "YOLO TARGET LOCK", FONT_XS, C_RED, 0, 0, false, 0);
    lbl_cam_yolo = bento_label(p2_yolo_box, "person 96% (1.24m)", FONT_LG, C_WHITE, 0, 34, false, 316);
    lbl_cam_yolo_sub = bento_label(p2_yolo_box, "Objek aktif: 3 | Orbbec RGB-D Depth Fusion", FONT_XS, C_LGRAY, 0, 102, true, 316);

    lv_obj_t *p2_url_box = bento_subbox(cam_vp, 10, 252, 412, 82, 8);
    bento_label(p2_url_box, "ENDPOINT STREAM ORBBEC (:5000)", FONT_XS, C_DGRAY, 0, 0, true, 0);
    bento_label(p2_url_box, "http://${cfg.jetsonHost}:5000/yolo_feed", FONT_XS, C_WHITE, 0, 18, false, 394);
    lbl_cam_hud = bento_label(p2_url_box, "Mode: yolo | Telegram: 2x | Snapshot siap", FONT_XS, C_LGRAY, 0, 42, true, 394);

    lv_obj_t *p2_ctl = bento_card(pages[2], 466, 0, 254, 408); // inner 230x384
    bento_label(p2_ctl, "AKSI FOTO & TELEGRAM", FONT_XS, C_DGRAY, 0, 0, true, 0);
    bento_btn(p2_ctl, "Ambil Foto (Snapshot)", 0, 26, 230, 48, false, on_cam_snap,     NULL, true);
    bento_btn(p2_ctl, "Kirim ke Telegram",     0, 84, 230, 48, true,  on_cam_telegram, NULL, true);
    lv_obj_t *p2_tg_box = bento_subbox(p2_ctl, 0, 144, 230, 68, 10);
    bento_label(p2_tg_box, "TERKIRIM KE TELEGRAM", FONT_XS, C_DGRAY, 0, 0, true, 0);
    lbl_cam_tg_cnt = bento_label(p2_tg_box, "2 Foto", FONT_LG, C_RED, 0, 22, false, 0);
    lv_obj_t *p2_fb_box = bento_subbox(p2_ctl, 0, 222, 230, 160, 10);
    bento_label(p2_fb_box, "STATUS STREAM & BOT", FONT_XS, C_DGRAY, 0, 0, true, 0);
    lbl_cam_fb = bento_label(p2_fb_box, "Stream demo aktif - siap ambil foto / kirim Telegram.", FONT_XS, C_LGRAY, 0, 22, true, 208);

    // ==================== PAGE 3: FACE ENROLLMENT & WAREHOUSE INVENTORY ====================
    lv_obj_t *p3_top = bento_card(pages[3], 0, 0, 720, 134); // inner 696x110
    bento_label(p3_top, "DAFTAR WAJAH & INVENTORY PENYIMPANAN BARANG", FONT_XS, C_WHITE, 0, 0, false, 0);
    g_ta_face_name = bento_textarea(p3_top, 0, 20, 200, 38, "Nama wajah baru...", ${cfg.maxNameLen}, false);
    bento_btn(p3_top, "Simpan Wajah", 206, 20, 106, 38, true, on_btn_enroll_save, NULL, true);
    g_ta_inv_name = bento_textarea(p3_top, 322, 20, 118, 38, "Nama barang", 28, false);
    g_ta_inv_loc  = bento_textarea(p3_top, 446, 20, 118, 38, "Lokasi rak",  28, false);
    bento_btn(p3_top, "Foto",   570, 20, 56, 38, false, on_btn_inv_photo, NULL, true);
    bento_btn(p3_top, "Simpan", 632, 20, 64, 38, true,  on_btn_inv_save,  NULL, true);
    g_lbl_face_status = bento_label(p3_top, "Ambil sudut Kiri/Depan/Kanan atau simpan barang + lokasi.", FONT_XS, C_LGRAY, 0, 68, true, 696);

    lv_obj_t *p3_cam = bento_card(pages[3], 0, 144, 434, 264); // inner 410x240
    bento_label(p3_cam, "PANDUAN JARAK & 3 SUDUT WAJAH", FONT_XS, C_DGRAY, 0, 0, true, 0);
    lbl_face_dist_box = bento_subbox(p3_cam, 0, 22, 410, 68, 6);
    lv_obj_set_style_border_color(lbl_face_dist_box, C_RED, 0);
    lbl_face_dist_txt = bento_label(lbl_face_dist_box, "0.86m JARAK IDEAL (0.6 - 1.2m)", FONT_XS, C_WHITE, 0, 0, false, 396);
    bar_face_dist = lv_bar_create(lbl_face_dist_box);
    lv_obj_set_pos(bar_face_dist, 0, 36);
    lv_obj_set_size(bar_face_dist, 396, 14);
    lv_bar_set_range(bar_face_dist, 20, 200);
    lv_bar_set_value(bar_face_dist, 86, LV_ANIM_OFF);
    lv_obj_set_style_bg_color(bar_face_dist, C_IDLE, LV_PART_MAIN);
    lv_obj_set_style_bg_color(bar_face_dist, C_RED, LV_PART_INDICATOR);

    btn_ang_l = bento_btn(p3_cam, "Ambil Kiri",  0,   102, 130, 46, false, on_face_angle, (void *)"left",  false);
    btn_ang_f = bento_btn(p3_cam, "Ambil Depan", 140, 102, 130, 46, false, on_face_angle, (void *)"front", false);
    btn_ang_r = bento_btn(p3_cam, "Ambil Kanan", 280, 102, 130, 46, false, on_face_angle, (void *)"right", false);
    lbl_face_angles = bento_label(p3_cam, "Sudut terekam: 0/3 (Kiri:- Depan:- Kanan:-)", FONT_SM, C_WHITE, 0, 162, false, 410);
    bento_label(p3_cam, "Posisikan wajah di jarak 0.6 - 1.2m lalu ambil 3 sudut.", FONT_XS, C_DGRAY, 0, 200, true, 410);

    lv_obj_t *p3_list = bento_card(pages[3], 444, 144, 276, 264); // inner 252x240
    bento_label(p3_list, "WAJAH TERDAFTAR (:5000)", FONT_XS, C_DGRAY, 0, 0, true, 0);
    lv_obj_t *p3_faces_box = bento_subbox(p3_list, 0, 20, 252, 74, 8);
    lbl_enrolled_list = bento_label(p3_faces_box, "Raymond, Clara", FONT_SM, C_WHITE, 0, 0, false, 234);
    lbl_face_photos   = bento_label(p3_faces_box, "Sampel foto: 6 tersimpan", FONT_XS, C_LGRAY, 0, 38, true, 234);

    bento_label(p3_list, "INVENTORY GUDANG", FONT_XS, C_DGRAY, 0, 102, true, 0);
    lv_obj_t *p3_inv_box = bento_subbox(p3_list, 0, 120, 252, 120, 8);
    lbl_inv_summary = bento_label(p3_inv_box, "Vit D3 (12) - Rak 1\\nTermometer (2) - Laci A", FONT_XS, C_WHITE, 0, 0, false, 234);

    // ==================== PAGE 4: TO-DO & HOME ASSISTANT SMART HOME ====================
    lv_obj_t *p4_todo = bento_card(pages[4], 0, 0, 720, 68); // inner 696x44
    g_ta_custom_task = bento_textarea(p4_todo, 0, 2, 544, 40, "Ketik perintah/tugas baru (muncul keyboard)...", 48, false);
    bento_btn(p4_todo, "+ Tambah", 554, 2, 142, 40, true, on_btn_custom_task, NULL, true);

    lv_obj_t *p4_ha = bento_card(pages[4], 0, 78, 420, 164); // inner 396x140
    bento_label(p4_ha, "HOME ASSISTANT: AC & LAMPU", FONT_XS, C_DGRAY, 0, 0, true, 0);
    static const char *ha_lbls[6] = {"AC Tamu", "AC Kamar", "Lampu Tamu", "Lampu Kamar", "Lampu Dapur", "Lampu Teras"};
    for (int i = 0; i < 6; i++) {
        int col = i % 3, row = i / 3;
        btn_ha[i] = bento_btn(p4_ha, ha_lbls[i], col * 135, 22 + row * 58, 126, 48, T.ha_state[i],
                              on_ha_device, (void *)(intptr_t)i, false);
    }

    lv_obj_t *p4_sens = bento_card(pages[4], 430, 78, 290, 164); // inner 266x140
    bento_label(p4_sens, "SENSOR LINGKUNGAN & DIMMER", FONT_XS, C_DGRAY, 0, 0, true, 0);
    lv_obj_t *s_b0 = bento_subbox(p4_sens, 0, 22, 129, 52, 6);
    bento_label(s_b0, "GAS MQ", FONT_XS, C_DGRAY, 0, 0, true, 0);
    lbl_ha_gas = bento_label(s_b0, "118 ppm OK", FONT_XS, C_WHITE, 0, 18, false, 115);

    lv_obj_t *s_b1 = bento_subbox(p4_sens, 137, 22, 129, 52, 6);
    bento_label(s_b1, "SUHU / LEMBAP", FONT_XS, C_DGRAY, 0, 0, true, 0);
    lbl_ha_env = bento_label(s_b1, "25.4C | 58%", FONT_XS, C_WHITE, 0, 18, false, 115);

    lv_obj_t *s_b2 = bento_subbox(p4_sens, 0, 82, 129, 52, 6);
    bento_label(s_b2, "CAHAYA LUX", FONT_XS, C_DGRAY, 0, 0, true, 0);
    lbl_ha_lux = bento_label(s_b2, "340 Lux", FONT_XS, C_WHITE, 0, 18, false, 115);

    lv_obj_t *s_b3 = bento_subbox(p4_sens, 137, 82, 129, 52, 6);
    bento_label(s_b3, "KIPAS / LAMPU", FONT_XS, C_DGRAY, 0, 0, true, 0);
    lbl_ha_dim = bento_label(s_b3, "60% | 75%", FONT_XS, C_WHITE, 0, 18, false, 115);

    lv_obj_t *p4_act = bento_card(pages[4], 0, 252, 720, 156); // inner 696x132
    bento_label(p4_act, "PERINTAH CEPAT & TO-DO", FONT_XS, C_DGRAY, 0, 0, true, 0);
    static const char *albl[8] = {"Bersihkan", "Memasak", "Sapa Tamu", "Cek Email", "Ruang A", "Ruang B", "Ruang C", "Ruang D"};
    static const char *acod[8] = {"bersih", "memasak", "sapa_tamu", "cek_email", "ruang_a", "ruang_b", "ruang_c", "ruang_d"};
    for (int i = 0; i < 8; i++) {
        bento_btn(p4_act, albl[i], (i % 4) * 176, 22 + (i / 4) * 56, 168, 46, i < 2, on_action, (void *)acod[i], true);
    }

    // ==================== PAGE 5: DEDICATED CALENDAR (5 JADWAL + SYNC BADGE) ====================
    lv_obj_t *p5_top = bento_card(pages[5], 0, 0, 720, 62); // inner 696x38
    btn_cal_all    = bento_btn(p5_top, "Semua",      0,   1, 90,  36, true,  on_cal_source, (void *)"all",    false);
    btn_cal_local  = bento_btn(p5_top, "Obat/Makan", 98,  1, 124, 36, false, on_cal_source, (void *)"local",  false);
    btn_cal_google = bento_btn(p5_top, "Google Cal", 230, 1, 118, 36, false, on_cal_source, (void *)"google", false);
    p5_sync_badge = lv_obj_create(p5_top);
    lv_obj_set_pos(p5_sync_badge, 360, 5);
    lv_obj_set_size(p5_sync_badge, 186, 28);
    lv_obj_set_style_pad_all(p5_sync_badge, 0, 0);
    lv_obj_set_style_radius(p5_sync_badge, 8, 0);
    lv_obj_set_style_border_width(p5_sync_badge, 0, 0);
    lv_obj_set_style_bg_color(p5_sync_badge, C_IDLE, 0);
    lv_obj_remove_flag(p5_sync_badge, LV_OBJ_FLAG_SCROLLABLE);
    lbl_cal_sync_badge = lv_label_create(p5_sync_badge);
    lv_label_set_text(lbl_cal_sync_badge, "Google Synced");
    lv_obj_set_style_text_font(lbl_cal_sync_badge, FONT_XS, 0);
    lv_obj_set_style_text_color(lbl_cal_sync_badge, C_WHITE, 0);
    lv_obj_center(lbl_cal_sync_badge);
    bento_btn(p5_top, "Sync Google", 556, 1, 140, 36, true, on_cal_sync, NULL, true);

    lv_obj_t *p5_body = bento_card(pages[5], 0, 72, 720, 240); // inner 696x216
    lbl_cal_meta = bento_label(p5_body, "KALENDER LOKAL & GOOGLE CALENDAR (5 JADWAL)", FONT_XS, C_DGRAY, 0, 0, true, 696);
    for (int i = 0; i < 5; i++) {
        lbl_cal_row[i] = bento_label(p5_body, T.cal_lines[i], FONT_SM, C_WHITE, 0, 24 + i * 38, false, 696);
    }

    lv_obj_t *p5_add = bento_card(pages[5], 0, 322, 720, 86); // inner 696x62
    g_ta_cal_title = bento_textarea(p5_add, 0, 10, 526, 42, "Tambah jadwal obat/makan atau acara...", 36, false);
    bento_btn(p5_add, "+ Tambah", 536, 10, 160, 42, true, on_btn_cal_add, NULL, true);

    // ==================== PAGE 6: DALY BMS 8S, 3 STEP-DOWN, SYSTEMD & 10 THERMALS ====================
    lv_obj_t *p6_c = bento_card(pages[6], 0, 0, 356, 224); // inner 332x200
    bento_label(p6_c, "DALY BMS 8S + SUHU BATTERY", FONT_XS, C_DGRAY, 0, 0, true, 0);
    lbl_bms_sum = bento_label(p6_c, "85% | 26.5V | 58W | Batt 31.4C | dV 6mV", FONT_XS, C_WHITE, 0, 18, false, 332);
    for (int i = 0; i < 8; i++) {
        cell_bars[i] = lv_bar_create(p6_c);
        lv_obj_set_pos(cell_bars[i], 6 + i * 41, 44);
        lv_obj_set_size(cell_bars[i], 28, 128);
        lv_bar_set_range(cell_bars[i], 2800, 3650);
        lv_bar_set_value(cell_bars[i], T.cells_mv[i], LV_ANIM_OFF);
        lv_obj_set_style_bg_color(cell_bars[i], C_SUB, LV_PART_MAIN);
        lv_obj_set_style_border_color(cell_bars[i], C_BORDER, LV_PART_MAIN);
        lv_obj_set_style_border_width(cell_bars[i], 1, LV_PART_MAIN);
        lv_obj_set_style_bg_color(cell_bars[i], C_RED, LV_PART_INDICATOR);
        lv_obj_set_style_radius(cell_bars[i], 5, LV_PART_MAIN);
        lv_obj_set_style_radius(cell_bars[i], 4, LV_PART_INDICATOR);
        char slbl[8];
        snprintf(slbl, sizeof(slbl), "S%d", i + 1);
        bento_label(p6_c, slbl, FONT_XS, C_DGRAY, 11 + i * 41, 178, true, 0);
    }

    lv_obj_t *p6_sys = bento_card(pages[6], 0, 234, 356, 174); // inner 332x150
    bento_label(p6_sys, "SYSTEMD (6), RAM & 10 SUHU JETSON", FONT_XS, C_DGRAY, 0, 0, true, 0);
    lbl_sys_services = bento_label(p6_sys, "oll:ON 904M | vis:ON 999M | ear:ON 508M\\nfac:ON 191M | tts:ON 990M | fus:ON 56M", FONT_XS, C_WHITE, 0, 16, false, 332);
    lbl_sys_ram      = bento_label(p6_sys, "RAM 7.7/15Gi (Av 7.0G Sh 317M) Sw 2M", FONT_XS, C_LGRAY, 0, 50, true, 332);
    lbl_sys_thermals = bento_label(p6_sys, "CPU 50.7 GPU 48.5 TJ 50.4 WiFi 41.0C\\nCV 46.7/47.1/42.4 SOC 48.2/46.4/45.3C", FONT_XS, C_WHITE, 0, 70, false, 332);
    btn_ram_mode     = bento_btn(p6_sys, "Aktifkan Eco-RAM", 0, 114, 332, 34, true, on_toggle_eco_ram, NULL, true);
    lbl_ram_mode     = lv_obj_get_child(btn_ram_mode, 0);

    lv_obj_t *p6_sd = bento_card(pages[6], 366, 0, 354, 188); // inner 330x164
    bento_label(p6_sd, "3 STEP-DOWN CONVERTER (V / A / W)", FONT_XS, C_DGRAY, 0, 0, true, 0);
    for (int i = 0; i < 3; i++) {
        lv_obj_t *sb = bento_subbox(p6_sd, 0, 22 + i * 48, 330, 42, 8);
        lbl_stepdown[i] = bento_label(sb, "Step-Down Rail", FONT_XS, C_WHITE, 0, 4, false, 312);
    }

    lv_obj_t *p6_w = bento_card(pages[6], 366, 198, 354, 210); // inner 330x186
    bento_label(p6_w, "KONSUMSI ENERGI 7 HARI (Wh)", FONT_XS, C_DGRAY, 0, 0, true, 0);
    wh_chart = lv_chart_create(p6_w);
    lv_obj_set_pos(wh_chart, 0, 22);
    lv_obj_set_size(wh_chart, 330, 158);
    lv_chart_set_type(wh_chart, LV_CHART_TYPE_BAR);
    lv_chart_set_point_count(wh_chart, 7);
    lv_chart_set_axis_range(wh_chart, LV_CHART_AXIS_PRIMARY_Y, 0, 360);
    lv_chart_set_div_line_count(wh_chart, 4, 7);
    lv_obj_set_style_bg_color(wh_chart, C_SUB, 0);
    lv_obj_set_style_border_color(wh_chart, C_BORDER, 0);
    lv_obj_set_style_border_width(wh_chart, 1, 0);
    lv_obj_set_style_line_color(wh_chart, C_BORDER, LV_PART_MAIN);
    wh_ser = lv_chart_add_series(wh_chart, C_RED, LV_CHART_AXIS_PRIMARY_Y);

    // ==================== PAGE 7: SETTINGS, REAL-TIME SERVICE TOGGLES & POWER ====================
    lv_obj_t *p7_net = bento_card(pages[7], 0, 0, 720, 408); // inner 696x384
    bento_label(p7_net, "PENGATURAN PEMILIK, WIFI 2.4GHz & KONTROL SISTEM", FONT_XS, C_DGRAY, 0, 0, true, 0);
    g_ta_owner_nick = bento_textarea(p7_net, 0, 22, 480, 38, "Nama Panggilan Pemilik", 18, false);
    lv_textarea_set_text(g_ta_owner_nick, T.owner_nick);
    bento_btn(p7_net, "Simpan Nama", 492, 22, 204, 38, true, on_btn_owner_save, NULL, true);

    g_ta_wifi_ssid = bento_textarea(p7_net, 0, 70, 320, 38, "WiFi SSID (2.4 GHz)", 36, false);
    if (is_valid_ssid(g_wifi_ssid)) lv_textarea_set_text(g_ta_wifi_ssid, g_wifi_ssid);
    g_ta_wifi_pass = bento_textarea(p7_net, 330, 70, 226, 38, "Password WiFi", 36, true);
    bento_btn(p7_net, "Simpan WiFi", 566, 70, 130, 38, false, on_btn_wifi_save, NULL, true);

    bento_label(p7_net, "TOGGLE ON/OFF LAYANAN SYSTEMD (STATUS REAL-TIME)", FONT_XS, C_DGRAY, 0, 122, true, 0);
    btn_svc[0] = bento_btn(p7_net, "Vision ON",  0,   144, 108, 42, true, on_toggle_service, (void *)"xlong-vision", false);
    btn_svc[1] = bento_btn(p7_net, "Ear ON",     117, 144, 108, 42, true, on_toggle_service, (void *)"xlong-ear",    false);
    btn_svc[2] = bento_btn(p7_net, "TTS ON",     234, 144, 108, 42, true, on_toggle_service, (void *)"xlong-tts",    false);
    btn_svc[3] = bento_btn(p7_net, "Face ON",    351, 144, 108, 42, true, on_toggle_service, (void *)"xlong-face",   false);
    btn_svc[4] = bento_btn(p7_net, "Fusion ON",  468, 144, 108, 42, true, on_toggle_service, (void *)"xlong-fusion", false);
    bento_btn(p7_net, "All ON/OFF", 585, 144, 111, 42, false, on_toggle_service, (void *)"all", true);

    bento_label(p7_net, "MODE TAMPILAN COCKPIT", FONT_XS, C_DGRAY, 0, 200, true, 0);
    btn_theme_dark   = bento_btn(p7_net, "Dark Mode",   0,   222, 170, 38, true,  on_btn_theme_dark,   NULL, false);
    btn_theme_bright = bento_btn(p7_net, "Bright Mode", 180, 222, 170, 38, false, on_btn_theme_bright, NULL, false);

    bento_label(p7_net, "KONTROL DAYA (VERIFIKASI PASSWORD SERVER JETSON)", FONT_XS, C_DGRAY, 0, 274, true, 0);
    bento_btn(p7_net, "Restart System",  0,   296, 224, 44, false, on_request_power, (void *)"restart_system", true);
    bento_btn(p7_net, "Restart XLong-Q", 236, 296, 224, 44, false, on_request_power, (void *)"restart_xlong",  true);
    bento_btn(p7_net, "Shutdown",        472, 296, 224, 44, true,  on_request_power, (void *)"shutdown",       true);
    bento_label(p7_net, "Wi-Fi & Nama tersimpan permanen di NVS. Perintah daya aktif hanya saat Jetson online.", FONT_XS, C_DGRAY, 0, 352, true, 696);

    // Modal password di lv_layer_top()
    g_pwd_modal = bento_card(lv_layer_top(), 140, 24, 520, 184); // inner 496x160
    lv_obj_set_style_border_color(g_pwd_modal, C_RED, 0);
    bento_label(g_pwd_modal, "VERIFIKASI PASSWORD SISTEM (JETSON)", FONT_SM, C_WHITE, 0, 0, false, 0);
    g_ta_sys_pwd = bento_textarea(g_pwd_modal, 0, 28, 344, 42, "Masukkan password...", 24, true);
    bento_btn(g_pwd_modal, "Eksekusi", 354, 28, 142, 42, true, on_btn_pwd_exec, NULL, true);
    g_lbl_pwd_status = bento_label(g_pwd_modal, "Diverifikasi Jetson. Salah 3x -> kunci 60 detik.", FONT_XS, C_RED, 0, 80, false, 496);
    bento_btn(g_pwd_modal, "Batal", 396, 122, 100, 34, false, on_btn_pwd_cancel, NULL, true);
    lv_obj_add_flag(g_pwd_modal, LV_OBJ_FLAG_HIDDEN);

    init_global_keyboard();
}

// ===================== UI REFRESH TIMER (CORE 1, 300ms — ACTIVE PAGE ONLY) =====================
static void refresh_ui(lv_timer_t *tmr) {
    (void)tmr;
    if (!g_ui_ready) return;

    static Telemetry s;
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(15)) != pdTRUE) return;
    s = T;
    if (T.face_status_dirty) T.face_status_dirty = false;
    if (T.power_auth_dirty)  T.power_auth_dirty  = false;
    xSemaphoreGive(mtx);

    char buf[160];

    // 1. Hasil verifikasi password daya dari backend Jetson
    if (s.power_auth_dirty) {
        if (s.power_auth_code >= 200 && s.power_auth_code < 300) {
            g_pwd_fails = 0;
            g_pwd_lock_until_ms = 0;
            if (g_pwd_modal) lv_obj_add_flag(g_pwd_modal, LV_OBJ_FLAG_HIDDEN);
            hide_global_keyboard();
        } else if (s.power_auth_code == 429) {
            g_pwd_lock_until_ms = millis_now() + PWD_LOCKOUT_MS;
            g_pwd_fails = 0;
            if (g_lbl_pwd_status) lv_label_set_text(g_lbl_pwd_status, "Terkunci oleh Jetson (429)! Tunggu 60 detik.");
        } else if (s.power_auth_code == 401 || s.power_auth_code == 403) {
            g_pwd_fails++;
            if (g_pwd_fails >= 3) {
                g_pwd_lock_until_ms = millis_now() + PWD_LOCKOUT_MS;
                g_pwd_fails = 0;
                if (g_lbl_pwd_status) lv_label_set_text(g_lbl_pwd_status, "Salah 3x! Terkunci selama 60 detik.");
            } else if (g_lbl_pwd_status) {
                snprintf(buf, sizeof(buf), "Password ditolak Jetson (%d/3).", g_pwd_fails);
                lv_label_set_text(g_lbl_pwd_status, buf);
            }
        } else if (g_lbl_pwd_status) {
            snprintf(buf, sizeof(buf), "Gagal hubungi Jetson (HTTP %d).", s.power_auth_code);
            lv_label_set_text(g_lbl_pwd_status, buf);
        }
    }

    // 2. Header: update hdr_state_box HANYA jika (online, motion_ok, g_bright_mode) berubah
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
    snprintf(buf, sizeof(buf), "%.10s: %.28s (%ddBm)", s.net_type, s.net_ssid, s.net_rssi);
    lv_label_set_text(hdr_net, buf);
    snprintf(buf, sizeof(buf), "%.0f%% | %.1fG  Hi, %.18s", (double)s.soc, (double)s.ram_avail, s.owner_nick);
    lv_label_set_text(hdr_owner, buf);

    // 3. Perbarui HANYA halaman aktif (switch cur_page — bebas redraw halaman tersembunyi)
    switch (cur_page) {
        case 0: {
            snprintf(buf, sizeof(buf), "F %.2fm  |  B %.2fm\\nL %.2fm  |  R %.2fm",
                     (double)s.f_m, (double)s.b_m, (double)s.l_m, (double)s.r_m);
            lv_label_set_text(lbl_slam_dist, buf);

            snprintf(buf, sizeof(buf), "Roll %+.1f | Pitch %+.1f | %s",
                     (double)s.imu_r, (double)s.imu_p, s.motion_ok ? "AMAN" : "REM");
            lv_label_set_text(lbl_slam_imu, buf);

            lv_arc_set_value(arc_speed, (int32_t)(s.speed_ms * 100.0f));
            snprintf(buf, sizeof(buf), "%.2f m/s", (double)s.speed_ms);
            lv_label_set_text(lbl_speed, buf);

            snprintf(buf, sizeof(buf), "%d/%d RPM | %dC", s.rpm_l, s.rpm_r, s.ddsm_temp);
            lv_label_set_text(lbl_ddsm_sub, buf);

            lv_arc_set_value(arc_soc, (int32_t)s.soc);
            snprintf(buf, sizeof(buf), "%.0f%%", (double)s.soc);
            lv_label_set_text(lbl_soc, buf);

            snprintf(buf, sizeof(buf), "%.1fV | %.0fWh | %.1fj",
                     (double)s.pack_v, (double)s.today_wh, (double)s.runtime_h);
            lv_label_set_text(lbl_soc_sub, buf);

            snprintf(buf, sizeof(buf), "%.0fW | %.1fV", (double)s.pwr_w, (double)s.pack_v);
            lv_label_set_text(lbl_p0_pwr, buf);

            snprintf(buf, sizeof(buf), "%.1fC | %.1fA", (double)s.battery_temp_c, (double)s.cur_a);
            lv_label_set_text(lbl_p0_batt, buf);

            snprintf(buf, sizeof(buf), "Avail %.1f GiB", (double)s.ram_avail);
            lv_label_set_text(lbl_p0_ram, buf);

            lv_label_set_text(lbl_p0_task, s.cur_task);
            snprintf(buf, sizeof(buf), "Next: %.48s", s.nxt_task);
            lv_label_set_text(lbl_p0_next, buf);
            break;
        }

        case 1: {
            lv_arc_set_value(arc_bpm, s.bpm);
            snprintf(buf, sizeof(buf), "%d BPM", s.bpm);
            lv_label_set_text(lbl_bpm, buf);

            lv_arc_set_value(arc_breath, s.breath_rpm);
            snprintf(buf, sizeof(buf), "%d RPM", s.breath_rpm);
            lv_label_set_text(lbl_breath, buf);

            snprintf(buf, sizeof(buf), "%d / 100", s.sleep_score);
            lv_label_set_text(lbl_sleep_score, buf);
            lv_bar_set_value(bar_sleep, s.sleep_score, LV_ANIM_OFF);

            snprintf(buf, sizeof(buf), "Tidur %.6s - %.6s | Skor %d/100",
                     s.sleep_start, s.sleep_end, s.sleep_score);
            lv_label_set_text(lbl_sleep_detail, buf);

            set_toggle_btn_style(btn_sleep_watch, s.sleep_watch_on);
            lv_obj_t *swl = lv_obj_get_child(btn_sleep_watch, 0);
            if (swl) lv_label_set_text(swl, s.sleep_watch_on ? "Stop Watch Sleep" : "Watch Sleep");
            lv_label_set_text(lbl_sleep_watch_st, s.sleep_watch_on ? "Watch Sleep: AKTIF" : "Monitoring: Standby");

            snprintf(buf, sizeof(buf), "%.1f C", (double)s.body_c);
            lv_label_set_text(lbl_bodyc, buf);
            bool fever = (s.body_c >= 37.5f);
            lv_obj_set_style_bg_color(p1_fever_badge, fever ? C_RED : (g_bright_mode ? C_BR_IDLE : C_IDLE), 0);
            lv_obj_set_style_text_color(lbl_fever_status, fever ? C_WHITE : (g_bright_mode ? C_BR_TEXT : C_WHITE), 0);
            lv_label_set_text(lbl_fever_status, fever ? "DEMAM >= 37.5C" : "SUHU NORMAL");

            snprintf(buf, sizeof(buf), "Subjek: %.24s", s.subject);
            lv_label_set_text(lbl_subj, buf);
            break;
        }

        case 2: {
            set_toggle_btn_style(btn_cam_yolo,  strcmp(s.cam_mode, "yolo")  == 0);
            set_toggle_btn_style(btn_cam_raw,   strcmp(s.cam_mode, "raw")   == 0);
            set_toggle_btn_style(btn_cam_depth, strcmp(s.cam_mode, "depth") == 0);

            snprintf(buf, sizeof(buf), "LIVE %d FPS", s.cam_fps);
            lv_label_set_text(lbl_cam_fps, buf);

            snprintf(buf, sizeof(buf), "MODE: %.10s | DETEKSI: %d", s.cam_mode, s.yolo_count);
            lv_label_set_text(lbl_cam_mode_badge, buf);

            lv_label_set_text(lbl_cam_yolo, s.yolo_summary);
            snprintf(buf, sizeof(buf), "Objek aktif: %d | Orbbec RGB-D Depth Fusion", s.yolo_count);
            lv_label_set_text(lbl_cam_yolo_sub, buf);

            snprintf(buf, sizeof(buf), "Mode: %.10s | Telegram: %dx | Foto: %d",
                     s.cam_mode, s.tg_sent, s.captured_photos);
            lv_label_set_text(lbl_cam_hud, buf);

            snprintf(buf, sizeof(buf), "%d Foto", s.tg_sent);
            lv_label_set_text(lbl_cam_tg_cnt, buf);
            lv_label_set_text(lbl_cam_fb, s.cam_feedback);
            break;
        }

        case 3: {
            lv_obj_set_style_border_color(lbl_face_dist_box, C_RED, 0);
            if (s.face_dist_m < 0.60f) {
                snprintf(buf, sizeof(buf), "%.2fm TERLALU DEKAT - Mundur ke 0.6-1.2m", (double)s.face_dist_m);
            } else if (s.face_dist_m > 1.20f) {
                snprintf(buf, sizeof(buf), "%.2fm TERLALU JAUH - Mendekat ke 0.6-1.2m", (double)s.face_dist_m);
            } else {
                snprintf(buf, sizeof(buf), "%.2fm JARAK IDEAL (0.6 - 1.2m) - Siap Ambil", (double)s.face_dist_m);
            }
            lv_label_set_text(lbl_face_dist_txt, buf);

            int32_t dist_cm = (int32_t)(s.face_dist_m * 100.0f);
            if (dist_cm < 20) dist_cm = 20;
            if (dist_cm > 200) dist_cm = 200;
            lv_bar_set_value(bar_face_dist, dist_cm, LV_ANIM_OFF);

            set_toggle_btn_style(btn_ang_l, s.ang_l);
            set_toggle_btn_style(btn_ang_f, s.ang_f);
            set_toggle_btn_style(btn_ang_r, s.ang_r);
            int ac = (s.ang_l ? 1 : 0) + (s.ang_f ? 1 : 0) + (s.ang_r ? 1 : 0);
            snprintf(buf, sizeof(buf), "Sudut terekam: %d/3 (Kiri:%s Depan:%s Kanan:%s)",
                     ac, s.ang_l ? "OK" : "-", s.ang_f ? "OK" : "-", s.ang_r ? "OK" : "-");
            lv_label_set_text(lbl_face_angles, buf);

            lv_label_set_text(lbl_enrolled_list, s.faces_str);
            snprintf(buf, sizeof(buf), "Sampel foto: %d tersimpan", s.captured_photos);
            lv_label_set_text(lbl_face_photos, buf);
            lv_label_set_text(lbl_inv_summary, s.inv_summary);
            if (s.face_status_dirty && g_lbl_face_status) lv_label_set_text(g_lbl_face_status, s.face_status_msg);
            break;
        }

        case 4: {
            static const char *ha_names[6] = {"AC Tamu", "AC Kamar", "Lmp Tamu", "Lmp Kamar", "Lmp Dapur", "Lmp Teras"};
            for (int i = 0; i < 6; i++) {
                set_toggle_btn_style(btn_ha[i], s.ha_state[i]);
                lv_obj_t *l = lv_obj_get_child(btn_ha[i], 0);
                if (l) {
                    snprintf(buf, sizeof(buf), "%.12s: %s", ha_names[i], s.ha_state[i] ? "ON" : "OFF");
                    lv_label_set_text(l, buf);
                }
            }
            snprintf(buf, sizeof(buf), "%d ppm %s", s.ha_gas_ppm, s.ha_gas_ppm > 300 ? "BAHAYA" : "OK");
            lv_label_set_text(lbl_ha_gas, buf);

            snprintf(buf, sizeof(buf), "%.1fC | %d%%", (double)s.ha_temp_c, s.ha_hum_pct);
            lv_label_set_text(lbl_ha_env, buf);

            snprintf(buf, sizeof(buf), "%d Lux", s.ha_lux);
            lv_label_set_text(lbl_ha_lux, buf);

            snprintf(buf, sizeof(buf), "%d%% | %d%%", s.ha_fan_pct, s.ha_lamp_pct);
            lv_label_set_text(lbl_ha_dim, buf);
            break;
        }

        case 5: {
            set_toggle_btn_style(btn_cal_all,    strcmp(s.cal_source, "all")    == 0);
            set_toggle_btn_style(btn_cal_local,  strcmp(s.cal_source, "local")  == 0);
            set_toggle_btn_style(btn_cal_google, strcmp(s.cal_source, "google") == 0);
            lv_obj_set_style_bg_color(p5_sync_badge, s.gcal_synced ? (g_bright_mode ? C_BR_IDLE : C_IDLE) : C_RED, 0);
            lv_obj_set_style_text_color(lbl_cal_sync_badge,
                                        s.gcal_synced ? (g_bright_mode ? C_BR_TEXT : C_WHITE) : C_WHITE, 0);
            lv_label_set_text(lbl_cal_sync_badge, s.gcal_synced ? "Google Synced" : "Sync Offline");
            snprintf(buf, sizeof(buf), "KALENDER (%.10s) - %d JADWAL AKTIF", s.cal_source, s.cal_count);
            lv_label_set_text(lbl_cal_meta, buf);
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
            snprintf(buf, sizeof(buf), "%.0f%% | %.1fV | %.0fW | Batt %.1fC | dV %dmV",
                     (double)s.soc, (double)s.pack_v, (double)s.pwr_w, (double)s.battery_temp_c, s.delta_mv);
            lv_label_set_text(lbl_bms_sum, buf);

            for (int i = 0; i < 3; i++) {
                snprintf(buf, sizeof(buf), "%-16.16s  %.2fV  %.2fA  %.1fW",
                         s.stepdowns[i].label, (double)s.stepdowns[i].volt,
                         (double)s.stepdowns[i].amp, (double)s.stepdowns[i].watt);
                lv_label_set_text(lbl_stepdown[i], buf);
            }

            snprintf(buf, sizeof(buf),
                     "oll:%s %.0fM | vis:%s %.0fM | ear:%s %.0fM\\nfac:%s %.0fM | tts:%s %.0fM | fus:%s %.0fM",
                     s.systemd[0].active ? "ON" : "OFF", (double)s.systemd[0].mem_mib,
                     s.systemd[1].active ? "ON" : "OFF", (double)s.systemd[1].mem_mib,
                     s.systemd[2].active ? "ON" : "OFF", (double)s.systemd[2].mem_mib,
                     s.systemd[3].active ? "ON" : "OFF", (double)s.systemd[3].mem_mib,
                     s.systemd[4].active ? "ON" : "OFF", (double)s.systemd[4].mem_mib,
                     s.systemd[5].active ? "ON" : "OFF", (double)s.systemd[5].mem_mib);
            lv_label_set_text(lbl_sys_services, buf);

            snprintf(buf, sizeof(buf), "RAM %.1f/%.0fGi (Av %.1fG Sh %dM) Sw %.0fM",
                     (double)s.ram_used, (double)s.ram_tot, (double)s.ram_avail,
                     s.ram_shared_mb, (double)s.swap_used_mb);
            lv_label_set_text(lbl_sys_ram, buf);

            snprintf(buf, sizeof(buf),
                     "CPU %.1f GPU %.1f TJ %.1f WiFi %.1fC\\nCV %.1f/%.1f/%.1f SOC %.1f/%.1f/%.1fC",
                     (double)s.thermals_c[0], (double)s.thermals_c[1], (double)s.thermals_c[8], (double)s.thermals_c[9],
                     (double)s.thermals_c[2], (double)s.thermals_c[3], (double)s.thermals_c[4],
                     (double)s.thermals_c[5], (double)s.thermals_c[6], (double)s.thermals_c[7]);
            lv_label_set_text(lbl_sys_thermals, buf);

            if (lbl_ram_mode) {
                lv_label_set_text(lbl_ram_mode, s.hand_sim_mode ? "Kembali Mode Normal" : "Aktifkan Eco-RAM");
            }
            for (int i = 0; i < 8; i++) {
                lv_bar_set_value(cell_bars[i], s.cells_mv[i], LV_ANIM_OFF);
            }
            for (int i = 0; i < 7; i++) {
                lv_chart_set_series_value_by_id(wh_chart, wh_ser, (uint32_t)i, (int32_t)s.days7_wh[i]);
            }
            lv_chart_refresh(wh_chart);
            break;
        }

        case 7: {
            static const int svc_map[5] = {1, 2, 4, 3, 5};
            static const char *svc_short[5] = {"Vision", "Ear", "TTS", "Face", "Fusion"};
            for (int i = 0; i < 5; i++) {
                bool en = s.systemd[svc_map[i]].active;
                set_toggle_btn_style(btn_svc[i], en);
                lv_obj_t *l = lv_obj_get_child(btn_svc[i], 0);
                if (l) {
                    snprintf(buf, sizeof(buf), "%.10s %s", svc_short[i], en ? "ON" : "OFF");
                    lv_label_set_text(l, buf);
                }
            }
            set_toggle_btn_style(btn_theme_dark, !g_bright_mode);
            set_toggle_btn_style(btn_theme_bright, g_bright_mode);
            break;
        }

        default:
            break;
    }
}

// ===================== NATIVE ESP-IDF WI-FI & HTTP/cJSON WORKER (CORE 0) =====================
typedef struct {
    char  *buf;
    size_t cap;
    size_t len;
} HttpRespBuf;

static esp_err_t http_event_handler(esp_http_client_event_t *evt) {
    if (evt->event_id == HTTP_EVENT_ON_DATA && evt->user_data && evt->data && evt->data_len > 0) {
        HttpRespBuf *rb = (HttpRespBuf *)evt->user_data;
        if (rb->buf && rb->len < rb->cap - 1U) {
            size_t copy_len = (size_t)evt->data_len;
            if (rb->len + copy_len >= rb->cap) {
                copy_len = rb->cap - 1U - rb->len;
            }
            memcpy(rb->buf + rb->len, evt->data, copy_len);
            rb->len += copy_len;
            rb->buf[rb->len] = '\\0';
        }
    }
    return ESP_OK;
}

static const char *j_str(const cJSON *obj, const char *key, const char *def_val) {
    if (!obj) return def_val;
    const cJSON *it = cJSON_GetObjectItemCaseSensitive(obj, key);
    return (cJSON_IsString(it) && it->valuestring) ? it->valuestring : def_val;
}

static float j_num(const cJSON *obj, const char *key, float def_val) {
    if (!obj) return def_val;
    const cJSON *it = cJSON_GetObjectItemCaseSensitive(obj, key);
    return cJSON_IsNumber(it) ? (float)it->valuedouble : def_val;
}

static int j_int(const cJSON *obj, const char *key, int def_val) {
    if (!obj) return def_val;
    const cJSON *it = cJSON_GetObjectItemCaseSensitive(obj, key);
    return cJSON_IsNumber(it) ? it->valueint : def_val;
}

static bool j_bool(const cJSON *obj, const char *key, bool def_val) {
    if (!obj) return def_val;
    const cJSON *it = cJSON_GetObjectItemCaseSensitive(obj, key);
    return cJSON_IsBool(it) ? cJSON_IsTrue(it) : def_val;
}

static void wifi_event_handler(void *arg, esp_event_base_t base, int32_t id, void *data) {
    (void)arg;
    if (base == WIFI_EVENT && id == WIFI_EVENT_STA_START) {
        g_wifi_sta_started = true;
    } else if (base == WIFI_EVENT && id == WIFI_EVENT_STA_DISCONNECTED) {
        g_wifi_connected = false;
        g_wifi_connecting = false;
        g_wifi_last_disc_ms = millis_now();
        ESP_LOGW(TAG, "[WIFI] Terputus; jadwal ulang koneksi 15 detik.");
    } else if (base == IP_EVENT && id == IP_EVENT_STA_GOT_IP) {
        ip_event_got_ip_t *ev = (ip_event_got_ip_t *)data;
        g_wifi_connected = true;
        g_wifi_connecting = false;
        wifi_ap_record_t ap;
        int rssi = -55;
        if (esp_wifi_sta_get_ap_info(&ap) == ESP_OK) rssi = ap.rssi;
        ESP_LOGI(TAG, "[WIFI] Terhubung! IP: " IPSTR " | RSSI: %d dBm", IP2STR(&ev->ip_info.ip), rssi);
    }
}

static void wifi_apply_and_connect(const char *ssid, const char *pass) {
    if (!is_valid_ssid(ssid)) return;
    wifi_config_t wcfg;
    memset(&wcfg, 0, sizeof(wcfg));
    safe_copy((char *)wcfg.sta.ssid, sizeof(wcfg.sta.ssid), ssid);
    safe_copy((char *)wcfg.sta.password, sizeof(wcfg.sta.password), pass ? pass : "");
    wcfg.sta.threshold.authmode = (pass && pass[0] != '\\0') ? WIFI_AUTH_WPA2_PSK : WIFI_AUTH_OPEN;
    esp_err_t werr = esp_wifi_set_config(WIFI_IF_STA, &wcfg);
    if (werr != ESP_OK) {
        ESP_LOGW(TAG, "[WIFI] Konfigurasi Wi-Fi ditolak (%s)", esp_err_to_name(werr));
        return;
    }
    g_wifi_connecting = true;
    ESP_LOGI(TAG, "[WIFI] Menyambung ke SSID: %.32s", ssid);
    if (esp_wifi_connect() != ESP_OK) {
        g_wifi_connecting = false;
    }
}

static void wifi_sta_init(void) {
    ESP_ERROR_CHECK(esp_netif_init());
    ESP_ERROR_CHECK(esp_event_loop_create_default());
    esp_netif_create_default_wifi_sta();

    wifi_init_config_t cfg = WIFI_INIT_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(esp_wifi_init(&cfg));
    ESP_ERROR_CHECK(esp_wifi_set_storage(WIFI_STORAGE_RAM));

    ESP_ERROR_CHECK(esp_event_handler_instance_register(WIFI_EVENT, ESP_EVENT_ANY_ID, &wifi_event_handler, NULL, NULL));
    ESP_ERROR_CHECK(esp_event_handler_instance_register(IP_EVENT, IP_EVENT_STA_GOT_IP, &wifi_event_handler, NULL, NULL));

    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));
    ESP_ERROR_CHECK(esp_wifi_start());
    // Matikan Wi-Fi power-save agar tidak terjadi lonjakan arus & flicker pada panel RGB
    ESP_ERROR_CHECK(esp_wifi_set_ps(WIFI_PS_NONE));
}

static int http_post_json(const char *endpoint, const char *json_body) {
    char url[128];
    snprintf(url, sizeof(url), "http://%s:%d%.48s", JETSON_HOST, JETSON_PORT, endpoint);
    esp_http_client_config_t cfg = {
        .url = url,
        .method = HTTP_METHOD_POST,
        .timeout_ms = 1500,
    };
    esp_http_client_handle_t client = esp_http_client_init(&cfg);
    if (!client) return -1;
    esp_http_client_set_header(client, "Content-Type", "application/json");
    esp_http_client_set_post_field(client, json_body, (int)strlen(json_body));
    esp_err_t err = esp_http_client_perform(client);
    int code = (err == ESP_OK) ? esp_http_client_get_status_code(client) : -1;
    esp_http_client_cleanup(client);
    return code;
}

static void parse_dashboard_json(const char *payload, const char *ssid_local) {
    cJSON *doc = cJSON_Parse(payload);
    if (!doc) return;

    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(50)) == pdTRUE) {
        T.online = true;

        wifi_ap_record_t ap;
        int def_rssi = (esp_wifi_sta_get_ap_info(&ap) == ESP_OK) ? ap.rssi : -55;
        const cJSON *net = cJSON_GetObjectItemCaseSensitive(doc, "net");
        safe_copy(T.net_type, sizeof(T.net_type), j_str(net, "type", "WIFI"));
        safe_copy(T.net_ssid, sizeof(T.net_ssid), j_str(net, "ssid", ssid_local));
        T.net_rssi = j_int(net, "rssi", def_rssi);

        const cJSON *sysd = cJSON_GetObjectItemCaseSensitive(doc, "systemd");
        if (cJSON_IsArray(sysd)) {
            int n = cJSON_GetArraySize(sysd);
            for (int i = 0; i < 6 && i < n; i++) {
                const cJSON *it = cJSON_GetArrayItem(sysd, i);
                safe_copy(T.systemd[i].name, sizeof(T.systemd[i].name), j_str(it, "name", T.systemd[i].name));
                if (!hold_active(g_svc_hold_until[i])) {
                    T.systemd[i].active = j_bool(it, "active", false);
                }
                T.systemd[i].mem_mib = j_num(it, "mem_mib", T.systemd[i].mem_mib);
            }
        }

        static const char *zkeys[10] = {
            "cpu-thermal", "gpu-thermal", "cv0-thermal", "cv1-thermal", "cv2-thermal",
            "soc0-thermal", "soc1-thermal", "soc2-thermal", "tj-thermal", "iwlwifi_1"
        };
        const cJSON *th = cJSON_GetObjectItemCaseSensitive(doc, "thermals");
        for (int i = 0; i < 10; i++) {
            T.thermals_c[i] = j_num(th, zkeys[i], T.thermals_c[i]);
        }

        const cJSON *mem = cJSON_GetObjectItemCaseSensitive(doc, "mem");
        T.ram_tot        = j_num(mem, "total_gb",      15.0f);
        T.ram_used       = j_num(mem, "used_gb",        7.7f);
        T.ram_free       = j_num(mem, "free_gb",        5.1f);
        T.ram_shared_mb  = j_int(mem, "shared_mb",      317);
        T.ram_buff_cache = j_num(mem, "buff_cache_gb",  2.5f);
        T.ram_avail      = j_num(mem, "avail_gb",       7.0f);
        T.swap_tot       = j_num(mem, "swap_total_gb",  7.6f);
        T.swap_used_mb   = j_num(mem, "swap_used_mb",   2.0f);
        T.swap_free      = j_num(mem, "swap_free_gb",   7.6f);

        const cJSON *cam = cJSON_GetObjectItemCaseSensitive(doc, "camera");
        if (!hold_active(g_cam_hold_until)) {
            safe_copy(T.cam_mode, sizeof(T.cam_mode), j_str(cam, "stream_mode", "yolo"));
        }
        T.cam_fps = j_int(cam, "fps", 28);
        T.tg_sent = j_int(cam, "telegram_sent", T.tg_sent);
        const cJSON *dets = cam ? cJSON_GetObjectItemCaseSensitive(cam, "detections") : NULL;
        T.yolo_count = cJSON_IsArray(dets) ? cJSON_GetArraySize(dets) : 0;
        if (T.yolo_count > 0) {
            const cJSON *d0 = cJSON_GetArrayItem(dets, 0);
            snprintf(T.yolo_summary, sizeof(T.yolo_summary), "%.18s %.0f%% (%.2fm)",
                     j_str(d0, "label", "obj"),
                     (double)(j_num(d0, "conf", 0.0f) * 100.0f),
                     (double)j_num(d0, "dist_m", 0.0f));
        } else {
            safe_copy(T.yolo_summary, sizeof(T.yolo_summary), "Tidak ada deteksi");
        }

        const cJSON *fe = cJSON_GetObjectItemCaseSensitive(doc, "face_enroll");
        T.face_dist_m = j_num(fe, "distance_m", 0.86f);
        if (!hold_active(g_ang_hold_until)) {
            const cJSON *ang = fe ? cJSON_GetObjectItemCaseSensitive(fe, "angles") : NULL;
            T.ang_l = j_bool(ang, "left", false);
            T.ang_f = j_bool(ang, "front", false);
            T.ang_r = j_bool(ang, "right", false);
        }

        const cJSON *cal = cJSON_GetObjectItemCaseSensitive(doc, "calendar");
        T.gcal_synced = j_bool(cal, "google_synced", true);
        const cJSON *cevs = cal ? cJSON_GetObjectItemCaseSensitive(cal, "events") : NULL;
        int csz = cJSON_IsArray(cevs) ? cJSON_GetArraySize(cevs) : 0;
        T.cal_count = (csz > 5) ? 5 : csz;
        for (int i = 0; i < T.cal_count; i++) {
            const cJSON *ev = cJSON_GetArrayItem(cevs, i);
            snprintf(T.cal_lines[i], sizeof(T.cal_lines[i]), "%.8s  %.40s [%.8s]",
                     j_str(ev, "time", "--:--"), j_str(ev, "title", "-"), j_str(ev, "source", "local"));
        }
        for (int i = T.cal_count; i < 5; i++) {
            T.cal_lines[i][0] = '\\0';
        }

        const cJSON *ddsm = cJSON_GetObjectItemCaseSensitive(doc, "ddsm");
        T.speed_ms  = j_num(ddsm, "speed_ms", 0.0f);
        T.rpm_l     = j_int(ddsm, "rpm_l", 0);
        T.rpm_r     = j_int(ddsm, "rpm_r", 0);
        T.ddsm_temp = j_int(ddsm, "temp_c", 32);

        const cJSON *bms = cJSON_GetObjectItemCaseSensitive(doc, "bms");
        const cJSON *pwr = cJSON_GetObjectItemCaseSensitive(doc, "power");
        const cJSON *eng = cJSON_GetObjectItemCaseSensitive(doc, "energy");
        T.soc            = j_num(bms, "soc_pct", 85.0f);
        T.pack_v         = j_num(bms, "pack_v", 26.5f);
        T.cur_a          = j_num(bms, "cur_a", -2.2f);
        T.runtime_h      = j_num(bms, "runtime_h", 9.0f);
        T.battery_temp_c = j_num(pwr, "battery_temp_c", 31.4f);
        T.pwr_w          = j_num(eng, "live_draw_w", 58.0f);
        T.today_wh       = j_num(eng, "today_wh", 184.0f);

        const cJSON *sds = pwr ? cJSON_GetObjectItemCaseSensitive(pwr, "stepdowns") : NULL;
        if (cJSON_IsArray(sds)) {
            int n = cJSON_GetArraySize(sds);
            for (int i = 0; i < 3 && i < n; i++) {
                const cJSON *sd = cJSON_GetArrayItem(sds, i);
                T.stepdowns[i].volt = j_num(sd, "volt_v", T.stepdowns[i].volt);
                T.stepdowns[i].amp  = j_num(sd, "amp_a",  T.stepdowns[i].amp);
                T.stepdowns[i].watt = j_num(sd, "watt_w", T.stepdowns[i].watt);
            }
        }
        const cJSON *d7 = eng ? cJSON_GetObjectItemCaseSensitive(eng, "days7") : NULL;
        if (cJSON_IsArray(d7)) {
            int n = cJSON_GetArraySize(d7);
            for (int i = 0; i < 7 && i < n; i++) {
                T.days7_wh[i] = j_num(cJSON_GetArrayItem(d7, i), "wh", 0.0f);
            }
        }
        const cJSON *cs = bms ? cJSON_GetObjectItemCaseSensitive(bms, "cells_mv") : NULL;
        if (cJSON_IsArray(cs)) {
            int n = cJSON_GetArraySize(cs);
            int cmin = 9999, cmax = 0;
            for (int i = 0; i < 8 && i < n; i++) {
                const cJSON *ci = cJSON_GetArrayItem(cs, i);
                T.cells_mv[i] = cJSON_IsNumber(ci) ? ci->valueint : 3318;
                if (T.cells_mv[i] < cmin) cmin = T.cells_mv[i];
                if (T.cells_mv[i] > cmax) cmax = T.cells_mv[i];
            }
            if (cmax >= cmin) T.delta_mv = cmax - cmin;
        }

        const cJSON *saf = cJSON_GetObjectItemCaseSensitive(doc, "safety");
        const cJSON *slm = cJSON_GetObjectItemCaseSensitive(doc, "slam");
        T.motion_ok = j_bool(saf, "motion_ok", true);
        T.imu_r     = j_num(saf, "imu_r", 0.0f);
        T.imu_p     = j_num(saf, "imu_p", -0.8f);
        T.f_m       = j_num(slm, "f_m", 1.24f);
        T.r_m       = j_num(slm, "r_m", 1.12f);
        T.b_m       = j_num(slm, "b_m", 1.84f);
        T.l_m       = j_num(slm, "l_m", 0.88f);

        const cJSON *vit = cJSON_GetObjectItemCaseSensitive(doc, "vitals_60g");
        const cJSON *thm = cJSON_GetObjectItemCaseSensitive(doc, "thermal");
        T.bpm         = j_int(vit, "bpm", 74);
        T.breath_rpm  = j_int(vit, "breath_rpm", 16);
        T.sleep_score = j_int(vit, "sleep_score", 88);
        safe_copy(T.sleep_start, sizeof(T.sleep_start), j_str(vit, "sleep_start", "22:15"));
        safe_copy(T.sleep_end,   sizeof(T.sleep_end),   j_str(vit, "sleep_end",   "05:35"));
        safe_copy(T.subject,     sizeof(T.subject),     j_str(vit, "subject",     "Raymond"));
        T.body_c      = j_num(thm, "body_c", 36.6f);

        const cJSON *ha   = cJSON_GetObjectItemCaseSensitive(doc, "home_assistant");
        const cJSON *has  = ha ? cJSON_GetObjectItemCaseSensitive(ha, "sensors") : NULL;
        const cJSON *had  = ha ? cJSON_GetObjectItemCaseSensitive(ha, "dimmers") : NULL;
        T.ha_gas_ppm  = j_int(has, "gas_mq_ppm",   T.ha_gas_ppm);
        T.ha_temp_c   = j_num(has, "temp_c",       T.ha_temp_c);
        T.ha_hum_pct  = j_int(has, "humidity_pct", T.ha_hum_pct);
        T.ha_lux      = j_int(has, "light_lux",    T.ha_lux);
        T.ha_fan_pct  = j_int(had, "fan_pct",      T.ha_fan_pct);
        T.ha_lamp_pct = j_int(had, "lamp_pct",     T.ha_lamp_pct);

        const cJSON *tsk = cJSON_GetObjectItemCaseSensitive(doc, "tasks");
        safe_copy(T.cur_task, sizeof(T.cur_task), j_str(tsk, "current", "Standby"));
        safe_copy(T.nxt_task, sizeof(T.nxt_task), j_str(tsk, "next", "-"));
        T.captured_photos = j_int(tsk, "captured_photos", T.captured_photos);
        const cJSON *ef = tsk ? cJSON_GetObjectItemCaseSensitive(tsk, "enrolled_faces") : NULL;
        if (cJSON_IsArray(ef) && cJSON_GetArraySize(ef) > 0) {
            T.faces_str[0] = '\\0';
            int n = cJSON_GetArraySize(ef);
            for (int i = 0; i < n; i++) {
                const cJSON *fi = cJSON_GetArrayItem(ef, i);
                if (cJSON_IsString(fi) && fi->valuestring) {
                    if (i > 0) safe_cat(T.faces_str, sizeof(T.faces_str), ", ");
                    safe_cat(T.faces_str, sizeof(T.faces_str), fi->valuestring);
                }
            }
        } else {
            safe_copy(T.faces_str, sizeof(T.faces_str), "Belum ada wajah terdaftar");
        }

        const cJSON *stg = cJSON_GetObjectItemCaseSensitive(doc, "settings");
        if (!hold_active(g_eco_ram_hold_until)) {
            T.hand_sim_mode = j_bool(stg, "hand_sim_mode", false);
        }
        if (!hold_active(g_nick_hold_until)) {
            const char *rnick = j_str(stg, "owner_nick", "");
            if (rnick[0] != '\\0') safe_copy(T.owner_nick, sizeof(T.owner_nick), rnick);
        }
        xSemaphoreGive(mtx);
    }

    cJSON_Delete(doc);
}

static void net_worker(void *arg) {
    (void)arg;
    wifi_sta_init();

    // Alokasikan buffer HTTP GET 24 KB sekali saja di PSRAM (zero heap fragmentation)
    char *resp_mem = (char *)heap_caps_malloc(HTTP_RESP_BUF_SIZE, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!resp_mem) resp_mem = (char *)malloc(HTTP_RESP_BUF_SIZE);
    assert(resp_mem != NULL);

    char ssid_local[40] = {0};
    char pass_local[64] = {0};
    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(100)) == pdTRUE) {
        safe_copy(ssid_local, sizeof(ssid_local), g_wifi_ssid);
        safe_copy(pass_local, sizeof(pass_local), g_wifi_pass);
        xSemaphoreGive(mtx);
    }

    // Tunggu WIFI_EVENT_STA_START sebelum connect pertama
    while (!g_wifi_sta_started) {
        vTaskDelay(pdMS_TO_TICKS(50));
    }
    if (is_valid_ssid(ssid_local)) {
        wifi_apply_and_connect(ssid_local, pass_local);
    } else {
        ESP_LOGI(TAG, "[WIFI] SSID default belum diatur. Mode Demo aktif (atur Wi-Fi 2.4GHz di Page 7).");
    }

    char get_url[128];
    snprintf(get_url, sizeof(get_url), "http://%s:%d/dashboard?demo=1", JETSON_HOST, JETSON_PORT);

    for (;;) {
        // 0. Permintaan ganti SSID/Password dari Page 7 (Core 1 -> Core 0)
        bool do_reconnect = false;
        if (xSemaphoreTake(mtx, pdMS_TO_TICKS(20)) == pdTRUE) {
            if (g_wifi_reconnect_req) {
                g_wifi_reconnect_req = false;
                safe_copy(ssid_local, sizeof(ssid_local), g_wifi_ssid);
                safe_copy(pass_local, sizeof(pass_local), g_wifi_pass);
                do_reconnect = true;
            }
            xSemaphoreGive(mtx);
        }
        if (do_reconnect) {
            g_wifi_connected = false;
            g_wifi_connecting = false;
            esp_wifi_disconnect();
            vTaskDelay(pdMS_TO_TICKS(150));
            if (is_valid_ssid(ssid_local)) {
                wifi_apply_and_connect(ssid_local, pass_local);
            }
            vTaskDelay(pdMS_TO_TICKS(1000));
            continue;
        }

        if (!g_wifi_connected) {
            if (xSemaphoreTake(mtx, pdMS_TO_TICKS(20)) == pdTRUE) {
                T.online = false;
                xSemaphoreGive(mtx);
            }
            if (is_valid_ssid(ssid_local) && !g_wifi_connecting &&
                (millis_now() - g_wifi_last_disc_ms >= 15000U)) {
                g_wifi_last_disc_ms = millis_now();
                wifi_apply_and_connect(ssid_local, pass_local);
            }
            vTaskDelay(pdMS_TO_TICKS(1000));
            continue;
        }

        // 1. Kuras seluruh antrean POST FreeRTOS (8 slot)
        PendingPost job;
        while (g_post_queue && xQueueReceive(g_post_queue, &job, 0) == pdTRUE) {
            int code = http_post_json(job.endpoint, job.json_body);
            if (strcmp(job.endpoint, "/api/system/power") == 0) {
                for (int attempt = 0; attempt < 2; attempt++) {
                    if (xSemaphoreTake(mtx, pdMS_TO_TICKS(100)) == pdTRUE) {
                        T.power_auth_code  = code;
                        T.power_auth_dirty = true;
                        xSemaphoreGive(mtx);
                        break;
                    }
                    vTaskDelay(pdMS_TO_TICKS(20));
                }
            } else if (strstr(job.json_body, "daftar_wajah") && xSemaphoreTake(mtx, pdMS_TO_TICKS(100)) == pdTRUE) {
                if (code >= 200 && code < 300) {
                    safe_copy(T.face_status_msg, sizeof(T.face_status_msg), "Wajah tersimpan ke Vision :5000!");
                } else {
                    snprintf(T.face_status_msg, sizeof(T.face_status_msg), "Gagal simpan wajah (%d)", code);
                }
                T.face_status_dirty = true;
                xSemaphoreGive(mtx);
            } else if (strstr(job.endpoint, "send_telegram") && xSemaphoreTake(mtx, pdMS_TO_TICKS(100)) == pdTRUE) {
                if (code >= 200 && code < 300) {
                    safe_copy(T.cam_feedback, sizeof(T.cam_feedback), "Foto YOLO terkirim ke Telegram!");
                } else {
                    snprintf(T.cam_feedback, sizeof(T.cam_feedback), "Gagal kirim Telegram (%d)", code);
                }
                xSemaphoreGive(mtx);
            }
        }

        // 2. Poll GET /dashboard?demo=1 (mendukung chunked & non-chunked via HTTP_EVENT_ON_DATA)
        HttpRespBuf rb = { .buf = resp_mem, .cap = HTTP_RESP_BUF_SIZE, .len = 0 };
        resp_mem[0] = '\\0';

        esp_http_client_config_t hcfg = {
            .url = get_url,
            .method = HTTP_METHOD_GET,
            .timeout_ms = 900,
            .event_handler = http_event_handler,
            .user_data = &rb,
        };
        esp_http_client_handle_t client = esp_http_client_init(&hcfg);
        bool ok = false;
        if (client) {
            if (esp_http_client_perform(client) == ESP_OK &&
                esp_http_client_get_status_code(client) == 200 && rb.len > 0U) {
                parse_dashboard_json(rb.buf, ssid_local);
                ok = true;
            }
            esp_http_client_cleanup(client);
        }
        if (!ok && xSemaphoreTake(mtx, pdMS_TO_TICKS(20)) == pdTRUE) {
            T.online = false;
            xSemaphoreGive(mtx);
        }

        vTaskDelay(pdMS_TO_TICKS(1000));
    }
}

// ===================== APP_MAIN (WAVESHARE 09_lvgl_v9_demo PATTERN) =====================
void app_main(void) {
    // 1. Inisialisasi NVS Flash (auto-erase jika versi/halaman berubah)
    esp_err_t ret = nvs_flash_init();
    if (ret == ESP_ERR_NVS_NO_FREE_PAGES || ret == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        ESP_ERROR_CHECK(nvs_flash_erase());
        ret = nvs_flash_init();
    }
    ESP_ERROR_CHECK(ret);

    mtx = xSemaphoreCreateMutex();
    assert(mtx != NULL);
    g_post_queue = xQueueCreate(8, sizeof(PendingPost));
    assert(g_post_queue != NULL);
    load_config_from_nvs();

    // 2. Inisialisasi Panel RGB + GT911 + esp_lv_adapter (pola resmi Waveshare)
    const esp_lv_adapter_rotation_t rotation = ESP_LV_ADAPTER_ROTATE_0;
    const esp_lv_adapter_tear_avoid_mode_t tear_mode = ESP_LV_ADAPTER_TEAR_AVOID_MODE_DEFAULT_RGB;
    esp_lcd_panel_handle_t panel_handle = NULL;
    esp_lcd_touch_handle_t touch_handle = NULL;

    ESP_ERROR_CHECK(waveshare_esp32_s3_rgb_lcd_init(tear_mode, rotation, &panel_handle, &touch_handle));
    ESP_ERROR_CHECK(waveshare_rgb_lcd_backlight_on());

    esp_lv_adapter_config_t adapter_config = ESP_LV_ADAPTER_DEFAULT_CONFIG();
    adapter_config.task_stack_size = 16 * 1024;
    adapter_config.stack_in_psram = true;
    adapter_config.task_core_id = 1; // Pin LVGL ke Core 1, sementara Wi-Fi/HTTP di Core 0
    ESP_ERROR_CHECK(esp_lv_adapter_init(&adapter_config));

    esp_lv_adapter_display_config_t disp_config = ESP_LV_ADAPTER_DISPLAY_RGB_DEFAULT_CONFIG(
        panel_handle, NULL, EXAMPLE_LCD_H_RES, EXAMPLE_LCD_V_RES, rotation);
    disp_config.profile.use_psram = true;

    lv_display_t *disp = esp_lv_adapter_register_display(&disp_config);
    assert(disp != NULL);
    if (touch_handle != NULL) {
        esp_lv_adapter_touch_config_t touch_config = ESP_LV_ADAPTER_TOUCH_DEFAULT_CONFIG(disp, touch_handle);
        lv_indev_t *touch = esp_lv_adapter_register_touch(&touch_config);
        assert(touch != NULL);
    }
    ESP_ERROR_CHECK(esp_lv_adapter_start());

    // 3. Bangun 8 halaman UI & daftarkan timer LVGL di dalam esp_lv_adapter_lock()
    if (esp_lv_adapter_lock(-1) == ESP_OK) {
        build_ui();
        g_ui_ready = true;
        go_page(0);
        lv_timer_create(animate_slam_3d, 120, NULL);
        lv_timer_create(refresh_ui, 300, NULL);
        esp_lv_adapter_unlock();
    }

    // 4. Jalankan worker Wi-Fi + HTTP + cJSON di Core 0 (stack 16KB)
    xTaskCreatePinnedToCore(net_worker, "net_worker", 16384, NULL, 4, NULL, 0);
}
`;
}
