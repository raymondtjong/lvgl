import { DEFAULT_FIRMWARE_CONFIG, FirmwareConfig } from './firmwareTemplate';

export function generateUsbSdkconfigDefaults(): string {
  return `# ============================================================================
# sdkconfig.defaults — X-Long Q USB Clickable Display (Thin Client, ESP-IDF v5.5.6)
# Hardware : Waveshare ESP32-S3-Touch-LCD-7 (800x480 RGB565, 16MB QIO, 8MB OPI PSRAM)
# Mode     : Pure RGB LCD + GT911 + esp_new_jpeg + USB-Serial-JTAG (NO Wi-Fi, NO LVGL)
# ============================================================================

# Target & 16MB QIO Flash @ 80MHz
CONFIG_IDF_TARGET="esp32s3"
CONFIG_ESPTOOLPY_FLASHMODE_QIO=y
CONFIG_ESPTOOLPY_FLASHFREQ_80M=y
CONFIG_ESPTOOLPY_FLASHSIZE_16MB=y

# Custom Partition Table
CONFIG_PARTITION_TABLE_CUSTOM=y
CONFIG_PARTITION_TABLE_CUSTOM_FILENAME="partitions.csv"

# CPU 240MHz & 8MB Octal PSRAM @ 80MHz + XIP from PSRAM (Zero-Glitch RGB DMA)
CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ_240=y
CONFIG_SPIRAM=y
CONFIG_SPIRAM_MODE_OCT=y
CONFIG_SPIRAM_SPEED_80M=y
CONFIG_SPIRAM_FETCH_INSTRUCTIONS=y
CONFIG_SPIRAM_RODATA=y
CONFIG_SPIRAM_USE_MALLOC=y
CONFIG_SPIRAM_MALLOC_ALWAYSINTERNAL=4096
CONFIG_SPIRAM_MALLOC_RESERVE_INTERNAL=65536
CONFIG_ESP32S3_DATA_CACHE_64KB=y
CONFIG_ESP32S3_DATA_CACHE_LINE_64B=y

# RGB LCD Anti-Glitch & VSYNC Recovery
CONFIG_LCD_RGB_ISR_IRAM_SAFE=y
CONFIG_LCD_RGB_RESTART_IN_VSYNC=y

# Console Log HANYA ke UART0 agar port USB-Serial-JTAG 100% bersih untuk stream biner
CONFIG_ESP_CONSOLE_UART_DEFAULT=y
CONFIG_ESP_CONSOLE_SECONDARY_NONE=y

# FreeRTOS & Stack
CONFIG_FREERTOS_HZ=1000
CONFIG_ESP_MAIN_TASK_STACK_SIZE=8192

# Matikan bloat demo/contoh bila komponen LVGL masih ada di managed_components
CONFIG_LV_BUILD_DEMOS=n
CONFIG_LV_BUILD_EXAMPLES=n
`;
}

export function generateUsbMainC(): string {
  return `/*
 * X-Long Q — USB Clickable Display Thin Client (ESP-IDF v5.5.6, Pure C)
 * Hardware  : Waveshare ESP32-S3-Touch-LCD-7 (800x480 RGB565, 16MB QIO, 8MB OPI PSRAM)
 * Driver    : waveshare_rgb_lcd_port (ST7262 + CH422G + GT911), espressif/esp_new_jpeg v1.0.2,
 *             driver/usb_serial_jtag.h (Full-Duplex Binary Protocol over 1 USB-C cable)
 *
 * Fitur Utama:
 *   - TANPA LVGL & TANPA Wi-Fi -> 0 glitch PSRAM, hemat baterai maksimal
 *   - Core 1: usb_rx_display_task (decode Baseline JPEG -> RGB565_LE -> draw_bitmap -> XLAK)
 *             + offline standby splash screen animasi saat booting / idle > 5 detik
 *   - Core 0: touch_tx_task (poll GT911 tiap 15ms -> kirim paket 10-byte XLTC ke Jetson)
 */

#include <assert.h>
#include <inttypes.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"

#include "driver/usb_serial_jtag.h"
#include "esp_err.h"
#include "esp_heap_caps.h"
#include "esp_jpeg_dec.h"
#include "esp_lcd_panel_ops.h"
#include "esp_lcd_touch.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "waveshare_rgb_lcd_port.h"

static const char *TAG = "XLONG_USB_DISP";

#define DISP_W              800
#define DISP_H              480
#define RGB_BUF_SIZE        ((size_t)DISP_W * (size_t)DISP_H * 2U)
#define MAX_JPG_LEN         131072U
#define USB_RX_BUF_SIZE     16384
#define USB_TX_BUF_SIZE     1024
#define OFFLINE_TIMEOUT_MS  5000U
#define TOUCH_POLL_MS       15U
#define TOUCH_MOVE_MIN_PX   4
#define TOUCH_MOVE_MIN_MS   25U

static esp_lcd_panel_handle_t g_panel_handle = NULL;
static esp_lcd_touch_handle_t g_touch_handle = NULL;
static SemaphoreHandle_t      g_usb_tx_mtx   = NULL;

static uint8_t *g_rgb_buf = NULL;
static uint8_t *g_jpg_buf = NULL;
static jpeg_dec_handle_t g_jdec = NULL;

static uint32_t millis_now(void) {
    return (uint32_t)(esp_timer_get_time() / 1000LL);
}

static inline uint16_t rgb565_le(uint8_t r, uint8_t g, uint8_t b) {
    return (uint16_t)((((uint16_t)(r & 0xF8U)) << 8) |
                      (((uint16_t)(g & 0xFCU)) << 3) |
                      (((uint16_t)(b & 0xF8U)) >> 3));
}

static inline uint32_t read_u32_le(const uint8_t *p) {
    return ((uint32_t)p[0]) |
           ((uint32_t)p[1] << 8) |
           ((uint32_t)p[2] << 16) |
           ((uint32_t)p[3] << 24);
}

static inline void write_u32_le(uint8_t *p, uint32_t v) {
    p[0] = (uint8_t)(v & 0xFFU);
    p[1] = (uint8_t)((v >> 8) & 0xFFU);
    p[2] = (uint8_t)((v >> 16) & 0xFFU);
    p[3] = (uint8_t)((v >> 24) & 0xFFU);
}

static inline void write_u16_le(uint8_t *p, uint16_t v) {
    p[0] = (uint8_t)(v & 0xFFU);
    p[1] = (uint8_t)((v >> 8) & 0xFFU);
}

// ===================== USB SERIAL JTAG HELPERS (MUTEX-PROTECTED TX) =====================
static void usb_tx_packet(const uint8_t *data, size_t len) {
    if (!data || len == 0U || !g_usb_tx_mtx) return;
    if (xSemaphoreTake(g_usb_tx_mtx, pdMS_TO_TICKS(25)) == pdTRUE) {
        size_t sent = 0U;
        while (sent < len) {
            int n = usb_serial_jtag_write_bytes(data + sent, len - sent, pdMS_TO_TICKS(20));
            if (n <= 0) break;
            sent += (size_t)n;
        }
        xSemaphoreGive(g_usb_tx_mtx);
    }
}

static void send_xlak(uint32_t seq) {
    uint8_t pkt[8];
    pkt[0] = 'X';
    pkt[1] = 'L';
    pkt[2] = 'A';
    pkt[3] = 'K';
    write_u32_le(&pkt[4], seq);
    usb_tx_packet(pkt, sizeof(pkt));
}

static void send_xltc(uint8_t ev, uint16_t x, uint16_t y) {
    uint8_t pkt[10];
    pkt[0] = 'X';
    pkt[1] = 'L';
    pkt[2] = 'T';
    pkt[3] = 'C';
    pkt[4] = ev;
    pkt[5] = 0U;
    write_u16_le(&pkt[6], x);
    write_u16_le(&pkt[8], y);
    usb_tx_packet(pkt, sizeof(pkt));
}

static bool usb_read_exact(uint8_t *dst, size_t len, uint32_t timeout_ms) {
    size_t got = 0U;
    uint32_t start_ms = millis_now();
    while (got < len) {
        int n = usb_serial_jtag_read_bytes(dst + got, (uint32_t)(len - got), pdMS_TO_TICKS(25));
        if (n > 0) {
            got += (size_t)n;
            continue;
        }
        if ((millis_now() - start_ms) >= timeout_ms) {
            return false;
        }
    }
    return true;
}

// ===================== OFFLINE STANDBY SPLASH SCREEN (DIRECT RGB565, ZERO LVGL) =====================
typedef struct {
    char    ch;
    uint8_t rows[7];
} Glyph5x7;

static const Glyph5x7 k_font5x7[] = {
    {' ', {0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00}},
    {'-', {0x00, 0x00, 0x00, 0x1F, 0x00, 0x00, 0x00}},
    {'.', {0x00, 0x00, 0x00, 0x00, 0x00, 0x0C, 0x0C}},
    {':', {0x00, 0x0C, 0x0C, 0x00, 0x0C, 0x0C, 0x00}},
    {'/', {0x01, 0x02, 0x04, 0x08, 0x10, 0x00, 0x00}},
    {'0', {0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E}},
    {'1', {0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E}},
    {'2', {0x0E, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1F}},
    {'3', {0x1F, 0x02, 0x04, 0x06, 0x01, 0x11, 0x0E}},
    {'4', {0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02}},
    {'5', {0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E}},
    {'6', {0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E}},
    {'7', {0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08}},
    {'8', {0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E}},
    {'9', {0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C}},
    {'A', {0x0E, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11}},
    {'B', {0x1E, 0x11, 0x11, 0x1E, 0x11, 0x11, 0x1E}},
    {'C', {0x0E, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0E}},
    {'D', {0x1C, 0x12, 0x11, 0x11, 0x11, 0x12, 0x1C}},
    {'E', {0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x1F}},
    {'F', {0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x10}},
    {'G', {0x0E, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0F}},
    {'H', {0x11, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11}},
    {'I', {0x0E, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0E}},
    {'J', {0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0C}},
    {'K', {0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11}},
    {'L', {0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1F}},
    {'M', {0x11, 0x1B, 0x15, 0x15, 0x11, 0x11, 0x11}},
    {'N', {0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11}},
    {'O', {0x0E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E}},
    {'P', {0x1E, 0x11, 0x11, 0x1E, 0x10, 0x10, 0x10}},
    {'Q', {0x0E, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0D}},
    {'R', {0x1E, 0x11, 0x11, 0x1E, 0x14, 0x12, 0x11}},
    {'S', {0x0F, 0x10, 0x10, 0x0E, 0x01, 0x01, 0x1E}},
    {'T', {0x1F, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04}},
    {'U', {0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E}},
    {'V', {0x11, 0x11, 0x11, 0x11, 0x11, 0x0A, 0x04}},
    {'W', {0x11, 0x11, 0x11, 0x15, 0x15, 0x1B, 0x11}},
    {'X', {0x11, 0x11, 0x0A, 0x04, 0x0A, 0x11, 0x11}},
    {'Y', {0x11, 0x11, 0x0A, 0x04, 0x04, 0x04, 0x04}},
    {'Z', {0x1F, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1F}},
};

static const uint8_t *find_glyph(char c) {
    if (c >= 'a' && c <= 'z') c = (char)(c - 'a' + 'A');
    size_t n = sizeof(k_font5x7) / sizeof(k_font5x7[0]);
    for (size_t i = 0U; i < n; i++) {
        if (k_font5x7[i].ch == c) return k_font5x7[i].rows;
    }
    return k_font5x7[0].rows;
}

static void fb_fill_rect(uint16_t *fb, int x, int y, int w, int h, uint16_t color) {
    if (x < 0) { w += x; x = 0; }
    if (y < 0) { h += y; y = 0; }
    if (x + w > DISP_W) w = DISP_W - x;
    if (y + h > DISP_H) h = DISP_H - y;
    if (w <= 0 || h <= 0) return;
    for (int row = y; row < y + h; row++) {
        uint16_t *line = fb + ((size_t)row * (size_t)DISP_W) + x;
        for (int col = 0; col < w; col++) {
            line[col] = color;
        }
    }
}

static void fb_draw_border(uint16_t *fb, int x, int y, int w, int h, int thick, uint16_t color) {
    fb_fill_rect(fb, x, y, w, thick, color);
    fb_fill_rect(fb, x, y + h - thick, w, thick, color);
    fb_fill_rect(fb, x, y, thick, h, color);
    fb_fill_rect(fb, x + w - thick, y, thick, h, color);
}

static void fb_draw_text(uint16_t *fb, int x, int y, const char *txt, int scale, uint16_t color) {
    if (!txt || scale <= 0) return;
    int cx = x;
    while (*txt) {
        const uint8_t *rows = find_glyph(*txt++);
        for (int r = 0; r < 7; r++) {
            uint8_t bits = rows[r];
            for (int c = 0; c < 5; c++) {
                if (bits & (1U << (4 - c))) {
                    fb_fill_rect(fb, cx + c * scale, y + r * scale, scale, scale, color);
                }
            }
        }
        cx += 6 * scale;
    }
}

static void draw_offline_splash(uint32_t tick) {
    if (!g_rgb_buf || !g_panel_handle) return;
    uint16_t *fb = (uint16_t *)g_rgb_buf;

    const uint16_t col_bg     = rgb565_le(0x08, 0x08, 0x0A);
    const uint16_t col_card   = rgb565_le(0x13, 0x15, 0x1C);
    const uint16_t col_bdr    = rgb565_le(0x28, 0x2B, 0x36);
    const uint16_t col_accent = rgb565_le(0xEF, 0x23, 0x3C);
    const uint16_t col_orange = rgb565_le(0xF1, 0x5A, 0x29);
    const uint16_t col_white  = rgb565_le(0xFF, 0xFF, 0xFF);
    const uint16_t col_muted  = rgb565_le(0x8E, 0x92, 0x9C);
    const uint16_t col_track  = rgb565_le(0x1E, 0x20, 0x2B);

    // 1. Canvas #08080A & bingkai aksen tipis
    fb_fill_rect(fb, 0, 0, DISP_W, DISP_H, col_bg);
    fb_draw_border(fb, 14, 14, DISP_W - 28, DISP_H - 28, 2, col_bdr);
    // Corner accent strips (#EF233C / #F15A29)
    fb_fill_rect(fb, 14, 14, 68, 3, col_accent);
    fb_fill_rect(fb, 14, 14, 3, 68, col_accent);
    fb_fill_rect(fb, DISP_W - 82, 14, 68, 3, col_orange);
    fb_fill_rect(fb, DISP_W - 17, 14, 3, 68, col_orange);
    fb_fill_rect(fb, 14, DISP_H - 17, 68, 3, col_orange);
    fb_fill_rect(fb, 14, DISP_H - 82, 3, 68, col_orange);
    fb_fill_rect(fb, DISP_W - 82, DISP_H - 17, 68, 3, col_accent);
    fb_fill_rect(fb, DISP_W - 17, DISP_H - 82, 3, 68, col_accent);

    // 2. Kartu tengah Bento
    fb_fill_rect(fb, 130, 108, 540, 264, col_card);
    fb_draw_border(fb, 130, 108, 540, 264, 2, col_bdr);
    fb_fill_rect(fb, 130, 108, 540, 4, col_accent);

    // Logo Q badge
    fb_fill_rect(fb, 166, 142, 54, 54, col_accent);
    fb_draw_text(fb, 181, 152, "Q", 5, col_white);

    // Judul & status
    fb_draw_text(fb, 240, 146, "X-LONG Q", 4, col_white);
    fb_draw_text(fb, 240, 184, "COMPANION OS  USB DISPLAY", 2, col_muted);

    fb_draw_text(fb, 166, 232, "STANDBY - MENUNGGU STREAM USB JETSON", 2, col_white);
    fb_draw_text(fb, 166, 262, "PORT: USB-SERIAL-JTAG  800X480 RGB565", 2, col_muted);

    // 3. Indikator bar berkedip / bergerak
    const int bar_x = 166;
    const int bar_y = 312;
    const int bar_w = 468;
    const int bar_h = 16;
    fb_fill_rect(fb, bar_x, bar_y, bar_w, bar_h, col_track);
    fb_draw_border(fb, bar_x, bar_y, bar_w, bar_h, 1, col_bdr);

    const int seg_w = 108;
    const int steps = 12;
    int pos = (int)(tick % (uint32_t)(steps * 2));
    if (pos >= steps) pos = (steps * 2) - 1 - pos;
    int offset = (pos * (bar_w - seg_w - 4)) / (steps - 1);
    uint16_t bar_col = ((tick & 1U) == 0U) ? col_accent : col_orange;
    fb_fill_rect(fb, bar_x + 2 + offset, bar_y + 2, seg_w, bar_h - 4, bar_col);

    esp_lcd_panel_draw_bitmap(g_panel_handle, 0, 0, DISP_W, DISP_H, g_rgb_buf);
}

// ===================== CORE 0: GT911 TOUCH -> USB XLTC (10 BYTES) =====================
static void touch_tx_task(void *arg) {
    (void)arg;
    bool     was_down     = false;
    uint16_t last_x       = 0;
    uint16_t last_y       = 0;
    uint32_t last_move_ms = 0;

    for (;;) {
        if (g_touch_handle != NULL) {
            esp_lcd_touch_read_data(g_touch_handle);
            uint16_t tx[1] = {0};
            uint16_t ty[1] = {0};
            uint8_t  cnt   = 0;
            bool touched = esp_lcd_touch_get_coordinates(g_touch_handle, tx, ty, NULL, &cnt, 1);

            if (touched && cnt > 0U) {
                uint16_t x = (tx[0] >= DISP_W) ? (DISP_W - 1) : tx[0];
                uint16_t y = (ty[0] >= DISP_H) ? (DISP_H - 1) : ty[0];
                uint32_t now = millis_now();

                if (!was_down) {
                    was_down     = true;
                    last_x       = x;
                    last_y       = y;
                    last_move_ms = now;
                    send_xltc(1U, x, y); // DOWN
                } else {
                    int dx = (int)x - (int)last_x;
                    int dy = (int)y - (int)last_y;
                    if (dx < 0) dx = -dx;
                    if (dy < 0) dy = -dy;
                    if ((dx >= TOUCH_MOVE_MIN_PX || dy >= TOUCH_MOVE_MIN_PX) &&
                        (now - last_move_ms >= TOUCH_MOVE_MIN_MS)) {
                        last_x       = x;
                        last_y       = y;
                        last_move_ms = now;
                        send_xltc(2U, x, y); // MOVE
                    }
                }
            } else if (was_down) {
                was_down = false;
                send_xltc(0U, last_x, last_y); // UP
            }
        }
        vTaskDelay(pdMS_TO_TICKS(TOUCH_POLL_MS));
    }
}

// ===================== CORE 1: USB XLJP RX -> ESP_NEW_JPEG -> RGB LCD -> XLAK =====================
static void usb_rx_display_task(void *arg) {
    (void)arg;
    static const uint8_t k_magic[4] = {'X', 'L', 'J', 'P'};

    uint32_t last_frame_ms  = 0U;
    uint32_t last_splash_ms = 0U;
    uint32_t splash_tick    = 0U;
    bool     has_ever_rx    = false;

    draw_offline_splash(splash_tick++);
    last_splash_ms = millis_now();

    size_t magic_idx = 0U;
    for (;;) {
        uint8_t b = 0U;
        int n = usb_serial_jtag_read_bytes(&b, 1, pdMS_TO_TICKS(50));
        if (n <= 0) {
            magic_idx = 0U;
            uint32_t now = millis_now();
            bool offline = (!has_ever_rx) || ((now - last_frame_ms) > OFFLINE_TIMEOUT_MS);
            if (offline && (now - last_splash_ms >= 500U)) {
                draw_offline_splash(splash_tick++);
                last_splash_ms = now;
            }
            continue;
        }

        if (b == k_magic[magic_idx]) {
            magic_idx++;
            if (magic_idx < 4U) continue;
            magic_idx = 0U;
        } else {
            magic_idx = (b == k_magic[0]) ? 1U : 0U;
            continue;
        }

        // Baca 8 byte sisa header: len (u32 LE) + seq (u32 LE)
        uint8_t hdr_rest[8];
        if (!usb_read_exact(hdr_rest, sizeof(hdr_rest), 200U)) {
            continue;
        }
        uint32_t frame_len = read_u32_le(&hdr_rest[0]);
        uint32_t frame_seq = read_u32_le(&hdr_rest[4]);

        if (frame_len == 0U || frame_len > MAX_JPG_LEN) {
            ESP_LOGW(TAG, "Frame len tidak valid: %" PRIu32, frame_len);
            continue;
        }

        // Baca seluruh payload Baseline JPEG
        if (!usb_read_exact(g_jpg_buf, (size_t)frame_len, 1000U)) {
            ESP_LOGW(TAG, "Timeout payload seq=%" PRIu32 " len=%" PRIu32, frame_seq, frame_len);
            continue;
        }

        // Decode JPEG -> RGB565_LE langsung ke PSRAM aligned rgb_buf
        jpeg_dec_io_t jio;
        memset(&jio, 0, sizeof(jio));
        jio.inbuf     = g_jpg_buf;
        jio.inbuf_len = (int)frame_len;

        jpeg_dec_header_info_t info;
        memset(&info, 0, sizeof(info));

        jpeg_error_t jret = jpeg_dec_parse_header(g_jdec, &jio, &info);
        int out_len = 0;
        if (jret == JPEG_ERR_OK &&
            info.width > 0 && info.width <= DISP_W &&
            info.height > 0 && info.height <= DISP_H &&
            ((size_t)info.width * (size_t)info.height * 2U) <= RGB_BUF_SIZE &&
            jpeg_dec_get_outbuf_len(g_jdec, &out_len) == JPEG_ERR_OK &&
            out_len > 0 && (size_t)out_len <= RGB_BUF_SIZE) {
            jio.outbuf = g_rgb_buf;
            jret = jpeg_dec_process(g_jdec, &jio);
            if (jret == JPEG_ERR_OK) {
                esp_lcd_panel_draw_bitmap(g_panel_handle, 0, 0, info.width, info.height, g_rgb_buf);
                has_ever_rx   = true;
                last_frame_ms = millis_now();
            } else {
                ESP_LOGW(TAG, "jpeg_dec_process gagal (%d) seq=%" PRIu32, (int)jret, frame_seq);
            }
        } else {
            ESP_LOGW(TAG, "jpeg_dec_parse_header gagal (%d) w=%d h=%d out=%d", (int)jret, info.width, info.height, out_len);
        }

        // Kirim XLAK ACK (8 byte) sebagai flow control ke Jetson
        send_xlak(frame_seq);
    }
}

// ===================== APP_MAIN (NO LVGL, NO WI-FI) =====================
void app_main(void) {
    ESP_LOGI(TAG, "Booting X-Long Q USB Clickable Display (800x480 RGB565, Thin Client)");

    // 1. Inisialisasi ST7262 RGB LCD + GT911 Touch + CH422G Backlight & USB_SEL
    ESP_ERROR_CHECK(waveshare_esp32_s3_rgb_lcd_init(
        ESP_LV_ADAPTER_TEAR_AVOID_MODE_DEFAULT_RGB,
        ESP_LV_ADAPTER_ROTATE_0,
        &g_panel_handle,
        &g_touch_handle));
    // WAJIB: mengirim 0x1E ke CH422G -> menyalakan backlight & menarik EXIO5 (USB_SEL) LOW ke mode USB
    ESP_ERROR_CHECK(waveshare_rgb_lcd_backlight_on());

    // 2. Alokasi buffer 16-byte aligned di Octal PSRAM (RGB565 768KB + JPEG 128KB)
    g_rgb_buf = (uint8_t *)heap_caps_aligned_alloc(16, RGB_BUF_SIZE, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    g_jpg_buf = (uint8_t *)heap_caps_aligned_alloc(16, MAX_JPG_LEN,  MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    assert(g_rgb_buf != NULL);
    assert(g_jpg_buf != NULL);

    // 3. Buka decoder JPEG sekali (espressif/esp_new_jpeg v1.0.2 -> RGB565_LE)
    jpeg_dec_config_t jcfg = DEFAULT_JPEG_DEC_CONFIG();
    jcfg.output_type = JPEG_PIXEL_FORMAT_RGB565_LE;
    jpeg_error_t jerr = jpeg_dec_open(&jcfg, &g_jdec);
    assert(jerr == JPEG_ERR_OK && g_jdec != NULL);

    // 4. Pasang driver USB-Serial-JTAG & mutex TX full-duplex
    g_usb_tx_mtx = xSemaphoreCreateMutex();
    assert(g_usb_tx_mtx != NULL);

    usb_serial_jtag_driver_config_t usb_cfg = {
        .rx_buffer_size = USB_RX_BUF_SIZE,
        .tx_buffer_size = USB_TX_BUF_SIZE,
    };
    ESP_ERROR_CHECK(usb_serial_jtag_driver_install(&usb_cfg));

    // 5. Jalankan task Display/JPEG RX di Core 1 dan GT911 Touch TX di Core 0
    xTaskCreatePinnedToCore(usb_rx_display_task, "usb_rx_disp", 8192, NULL, 5, NULL, 1);
    xTaskCreatePinnedToCore(touch_tx_task,       "touch_tx",    4096, NULL, 5, NULL, 0);
}
`;
}

export function generateJetsonUsbDisplayPy(cfg: FirmwareConfig = DEFAULT_FIRMWARE_CONFIG): string {
  return `#!/usr/bin/env python3
"""
X-Long Q — Companion OS v2 USB Clickable Display Renderer (NVIDIA Jetson Orin NX)
Kompatibel: Python 3.10.12 + Pillow 9.0.1 + OpenCV 4.8.0 + NumPy + pyserial 3.5 (NOL instalasi tambahan)

Arsitektur:
  - Merender UI 8 halaman kokpit futuristik Tesla/BYD (800x480) dengan 2x supersampling anti-aliasing
  - Mengompres ke Baseline JPEG via OpenCV (cv2.imencode) & mengirim lewat USB-Serial-JTAG (XLJP/XLAK)
  - Menerima koordinat sentuh GT911 (XLTC) secara full-duplex melalui kabel USB-C yang sama
  - Smart Dirty-Frame Skip (CRC32) + XLAK flow control -> CPU Jetson < 3% & hemat baterai
"""

import argparse
import json
import math
import os
import queue
import struct
import threading
import time
import urllib.error
import urllib.request
import zlib

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import serial
import serial.tools.list_ports

# WAJIB kompatibel Pillow 9.0.1 (Image.Resampling baru hadir di Pillow 9.1+)
LANCZOS = getattr(Image, "Resampling", Image).LANCZOS

SCREEN_W = 800
SCREEN_H = 480
ESP32_USB_VID = 0x303A

# ===================== PALET DUAL-THEME (TESLA/BYD OBSIDIAN DARK & BRIGHT) =====================
THEMES = {
    "dark": {
        "canvas": (8, 8, 10),
        "card_top": (23, 25, 33),
        "card_bot": (15, 16, 21),
        "sub": (11, 12, 16),
        "idle": (27, 29, 38),
        "border": (40, 43, 54),
        "border_hi": (58, 63, 78),
        "text": (255, 255, 255),
        "subtext": (212, 212, 216),
        "muted": (142, 146, 156),
        "accent": (239, 35, 60),
        "accent_dark": (194, 24, 45),
        "orange": (241, 90, 41),
        "ok": (34, 197, 94),
        "track": (32, 35, 46),
        "heat_low": (39, 39, 42),
        "heat_mid": (127, 29, 29),
        "heat_hi": (239, 35, 60),
        "kb_bg": (10, 11, 15),
        "kb_key": (28, 31, 41),
    },
    "bright": {
        "canvas": (230, 234, 242),
        "card_top": (255, 255, 255),
        "card_bot": (245, 248, 252),
        "sub": (236, 241, 248),
        "idle": (223, 230, 242),
        "border": (203, 213, 225),
        "border_hi": (180, 194, 212),
        "text": (15, 23, 42),
        "subtext": (51, 65, 85),
        "muted": (71, 85, 105),
        "accent": (239, 35, 60),
        "accent_dark": (194, 24, 45),
        "orange": (241, 90, 41),
        "ok": (22, 163, 74),
        "track": (214, 222, 235),
        "heat_low": (203, 213, 225),
        "heat_mid": (248, 113, 113),
        "heat_hi": (239, 35, 60),
        "kb_bg": (222, 228, 238),
        "kb_key": (255, 255, 255),
    },
}

# ===================== FONT LOADER & PILLOW 9.0.1 TEXT HELPERS =====================
class FontBank:
    def __init__(self):
        base_dir = os.path.dirname(os.path.abspath(__file__))
        reg_candidates = [
            os.path.join(base_dir, "fonts", "Poppins-Regular.ttf"),
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
        ]
        bold_candidates = [
            os.path.join(base_dir, "fonts", "Poppins-Bold.ttf"),
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        ]
        mono_candidates = [
            "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        ]
        self.reg_path = next((p for p in reg_candidates if os.path.exists(p)), None)
        self.bold_path = next((p for p in bold_candidates if os.path.exists(p)), self.reg_path)
        self.mono_path = next((p for p in mono_candidates if os.path.exists(p)), self.reg_path)
        self._cache = {}

    def get(self, size, weight="reg"):
        key = (weight, int(size))
        if key not in self._cache:
            path = self.bold_path if weight == "bold" else (self.mono_path if weight == "mono" else self.reg_path)
            if path:
                try:
                    self._cache[key] = ImageFont.truetype(path, int(size))
                except Exception:
                    self._cache[key] = ImageFont.load_default()
            else:
                self._cache[key] = ImageFont.load_default()
        return self._cache[key]


def text_size(draw, text, font):
    if not text:
        return (0, 0)
    if hasattr(draw, "textbbox"):
        box = draw.textbbox((0, 0), text, font=font)
        return (box[2] - box[0], box[3] - box[1])
    return font.getsize(text)


def draw_text_clip(draw, xy, text, font, fill, max_w=None, align="left"):
    s = str(text)
    if max_w is not None and max_w > 12:
        tw, _ = text_size(draw, s, font)
        if tw > max_w:
            while len(s) > 2:
                s = s[:-1]
                w2, _ = text_size(draw, s + "..", font)
                if w2 <= max_w:
                    s = s + ".."
                    break
    tw, th = text_size(draw, s, font)
    x, y = xy
    if align == "center" and max_w is not None:
        x = x + (max_w - tw) // 2
    elif align == "right" and max_w is not None:
        x = x + max_w - tw
    draw.text((x, y), s, font=font, fill=fill)
    return tw, th


def fmt_dist(val):
    if val is None or val < 0:
        return "--"
    return "{:.2f}m".format(float(val))


# ===================== STATE & SMART FALLBACK TELEMETRY =====================
def make_initial_state():
    return {
        "online": False,
        "last_poll_ts": 0.0,
        "net": {"ip": "${cfg.jetsonHost}", "rssi": -65, "ssid": "XLong-WiFi", "type": "WIFI"},
        "bms": {
            "cells_mv": [3321, 3319, 3322, 3320, 3318, 3316, 3317, 3320],
            "pack_v": 26.55, "current_a": -2.7, "delta_mv": 6, "power_w": -71.7,
            "runtime_h": 7.8, "soc_pct": 84.5, "temp_c": 31.0, "connected": False, "demo": True,
        },
        "ddsm": {"connected": False, "rpm_l": 0, "rpm_r": 0, "speed_ms": 0.0, "temp_c": 32},
        "energy": {
            "days7": [
                {"date": "11-30", "wh": 215.0}, {"date": "12-01", "wh": 192.0},
                {"date": "12-02", "wh": 248.0}, {"date": "12-03", "wh": 276.0},
                {"date": "12-04", "wh": 165.0}, {"date": "12-05", "wh": 230.0},
                {"date": "12-06", "wh": 184.0},
            ],
            "live_draw_w": 71.7, "today_wh": 184.0,
        },
        "safety": {"estop": False, "imu_p": 1.0, "imu_r": 1.2, "imu_y": 31.5, "mmw_cm": 105, "motion_ok": True, "reasons": []},
        "services": {"ollama": True, "vision": True, "ear": True, "face": True, "tts": True, "fusion": True, "wake_word": True},
        "settings": {"owner_name": "Raymond Tjong", "owner_nick": "Ray", "hand_sim_mode": False, "sleep_watch_on": False, "wifi_ssid": ""},
        "slam": {"b_m": -1.0, "f_m": 1.05, "l_m": -1.0, "r_m": -1.0, "yaw": 31.5, "mode": "LIDAR_RADAR_2D"},
        "sys": {"cpu_c": 51.0, "gpu_c": 48.6, "ram_avail_gb": 6.2, "ram_tot_gb": 15.3, "ram_used_gb": 9.1, "uptime_h": 145.4},
        "tasks": {
            "captured_photos": 6, "current": "Standby Penjaga Ruangan",
            "detail": "Siap menerima perintah suara atau layar sentuh.",
            "enrolled_faces": ["Raymond", "Clara"], "next": "22:00 Minum Obat Malam", "reminders": [],
        },
        "thermal": {"body_c": 36.6, "max_c": 36.9, "min_c": 24.8, "connected": False, "demo": True},
        "vitals_60g": {
            "bpm": 74, "breath_rpm": 16, "posture": "Duduk Stabil",
            "sleep_score": 88, "subject": "Raymond", "connected": False, "demo": True,
        },
        # Fallback untuk modul opsional bila belum disediakan oleh base_fusion.py
        "stepdowns": [
            {"label": "19V Jetson Orin", "volt_v": 19.04, "amp_a": 1.85, "watt_w": 35.2},
            {"label": "5V Sensor Bus",   "volt_v": 5.02,  "amp_a": 1.40, "watt_w": 7.0},
            {"label": "24V DDSM115",     "volt_v": 24.01, "amp_a": 0.66, "watt_w": 15.8},
        ],
        "stepdowns_sim": True,
        "camera": {
            "stream_mode": "yolo", "fps": 28, "telegram_sent": 2,
            "yolo_count": 1, "yolo_summary": "person 96% (1.05m)",
            "feedback": "Stream siap - ketuk Ambil Foto atau Kirim Telegram.",
        },
        "face_enroll": {"distance_m": 0.86, "angles": {"left": False, "front": False, "right": False}, "status": "Posisikan wajah 0.6-1.2m lalu ambil 3 sudut."},
        "inventory": [
            {"name": "Vitamin D3", "location": "Rak 1", "stock": 12},
            {"name": "Termometer IR", "location": "Laci A", "stock": 2},
            {"name": "Masker Medis", "location": "Rak 2", "stock": 24},
            {"name": "P3K Kit", "location": "Lemari B", "stock": 1},
        ],
        "inventory_sim": True,
        "home_assistant": {
            "sim": True,
            "devices": [
                {"id": "ac_tamu",     "label": "AC Tamu",     "on": True},
                {"id": "ac_kamar",    "label": "AC Kamar",    "on": False},
                {"id": "lampu_tamu",  "label": "Lampu Tamu",  "on": True},
                {"id": "lampu_kamar", "label": "Lampu Kamar", "on": False},
                {"id": "lampu_dapur", "label": "Lampu Dapur", "on": True},
                {"id": "lampu_teras", "label": "Lampu Teras", "on": False},
            ],
            "sensors": {"gas_mq_ppm": 118, "temp_c": 25.4, "humidity_pct": 58, "light_lux": 340},
            "dimmers": {"fan_pct": 60, "lamp_pct": 75},
        },
        "calendar": {
            "sim": True, "source": "all", "google_synced": True,
            "events": [
                {"time": "07:30", "title": "Sarapan & Vitamin D3 1000IU", "source": "local"},
                {"time": "10:30", "title": "Kontrol Dokter RS Pondok Indah", "source": "google"},
                {"time": "13:00", "title": "Makan Siang & Cek Tensi", "source": "local"},
                {"time": "16:00", "title": "Kalibrasi Radar & Patroli Ruang", "source": "google"},
                {"time": "22:00", "title": "Minum Obat Malam & Mode Tidur", "source": "local"},
            ],
        },
    }


def merge_backend_json(state, data, hold_until):
    now = time.time()
    state["online"] = True
    state["last_poll_ts"] = now

    for key in ("net", "bms", "ddsm", "safety", "slam", "sys", "thermal", "vitals_60g"):
        if isinstance(data.get(key), dict):
            state[key].update(data[key])

    if isinstance(data.get("energy"), dict):
        e = data["energy"]
        if "live_draw_w" in e:
            state["energy"]["live_draw_w"] = float(e["live_draw_w"])
        if "today_wh" in e:
            state["energy"]["today_wh"] = float(e["today_wh"])
        if isinstance(e.get("days7"), list) and len(e["days7"]) > 0:
            has_nonzero = any(float(x.get("wh", 0.0)) > 0.0 for x in e["days7"] if isinstance(x, dict))
            if has_nonzero or not state["bms"].get("demo", False):
                state["energy"]["days7"] = e["days7"][-7:]

    if isinstance(data.get("services"), dict) and now >= hold_until.get("services", 0.0):
        state["services"].update(data["services"])

    if isinstance(data.get("settings"), dict):
        st = data["settings"]
        if now >= hold_until.get("nick", 0.0) and st.get("owner_nick"):
            state["settings"]["owner_nick"] = str(st["owner_nick"])
        if now >= hold_until.get("eco", 0.0) and "hand_sim_mode" in st:
            state["settings"]["hand_sim_mode"] = bool(st["hand_sim_mode"])
        if now >= hold_until.get("sleep", 0.0) and "sleep_watch_on" in st:
            state["settings"]["sleep_watch_on"] = bool(st["sleep_watch_on"])
        if "wifi_ssid" in st:
            state["settings"]["wifi_ssid"] = str(st["wifi_ssid"])

    if isinstance(data.get("tasks"), dict):
        tk = data["tasks"]
        if now >= hold_until.get("task", 0.0) and tk.get("current"):
            state["tasks"]["current"] = str(tk["current"])
        if tk.get("next"):
            state["tasks"]["next"] = str(tk["next"])
        if "captured_photos" in tk:
            state["tasks"]["captured_photos"] = int(tk["captured_photos"])
        if isinstance(tk.get("enrolled_faces"), list) and len(tk["enrolled_faces"]) > 0:
            state["tasks"]["enrolled_faces"] = [str(x) for x in tk["enrolled_faces"]]

    if isinstance(data.get("power"), dict) and isinstance(data["power"].get("stepdowns"), list):
        state["stepdowns"] = data["power"]["stepdowns"][:3]
        state["stepdowns_sim"] = False

    if isinstance(data.get("home_assistant"), dict):
        ha = data["home_assistant"]
        state["home_assistant"]["sim"] = False
        if isinstance(ha.get("sensors"), dict):
            state["home_assistant"]["sensors"].update(ha["sensors"])
        if isinstance(ha.get("dimmers"), dict) and now >= hold_until.get("ha", 0.0):
            state["home_assistant"]["dimmers"].update(ha["dimmers"])

    if isinstance(data.get("calendar"), dict):
        cal = data["calendar"]
        if isinstance(cal.get("events"), list) and len(cal["events"]) > 0:
            state["calendar"]["events"] = cal["events"][:5]
            state["calendar"]["sim"] = False
        if "google_synced" in cal:
            state["calendar"]["google_synced"] = bool(cal["google_synced"])


# ===================== BACKGROUND POLLERS (DASHBOARD + LIVE MJPEG CAMERA) =====================
class BackendClient:
    def __init__(self, dashboard_url, state, state_lock, hold_until):
        self.dashboard_url = dashboard_url
        base = dashboard_url.split("/dashboard")[0].rstrip("/")
        self.base_url = base
        self.state = state
        self.lock = state_lock
        self.hold_until = hold_until
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._poll_loop, daemon=True)

    def start(self):
        self._thread.start()

    def stop(self):
        self._stop.set()

    def _poll_loop(self):
        while not self._stop.is_set():
            try:
                req = urllib.request.Request(self.dashboard_url, headers={"Accept": "application/json"})
                with urllib.request.urlopen(req, timeout=1.2) as resp:
                    if resp.status == 200:
                        payload = json.loads(resp.read().decode("utf-8", errors="replace"))
                        with self.lock:
                            merge_backend_json(self.state, payload, self.hold_until)
            except Exception:
                with self.lock:
                    if time.time() - self.state["last_poll_ts"] > 4.0:
                        self.state["online"] = False
            self._stop.wait(1.0)

    def post_async(self, endpoint, payload, on_result=None):
        def _worker():
            url = self.base_url + endpoint
            body = json.dumps(payload).encode("utf-8")
            req = urllib.request.Request(
                url, data=body, method="POST",
                headers={"Content-Type": "application/json"},
            )
            code = -1
            try:
                with urllib.request.urlopen(req, timeout=1.5) as resp:
                    code = int(resp.status)
            except urllib.error.HTTPError as he:
                code = int(he.code)
            except Exception:
                code = -1
            if on_result:
                on_result(code)
        threading.Thread(target=_worker, daemon=True).start()


class CameraGrabber:
    """Membaca frame JPEG/MJPEG dari :5000 secara non-blocking hanya saat Page 2 aktif."""
    def __init__(self, cam_url):
        self.cam_url = cam_url
        self.active = False
        self.lock = threading.Lock()
        self.latest_rgb = None
        self.latest_ts = 0.0
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._loop, daemon=True)

    def start(self):
        self._thread.start()

    def stop(self):
        self._stop.set()

    def get_frame(self):
        with self.lock:
            if self.latest_rgb is not None and (time.time() - self.latest_ts) < 3.0:
                return self.latest_rgb.copy()
        return None

    def _decode_and_store(self, jpg_bytes):
        arr = np.frombuffer(jpg_bytes, dtype=np.uint8)
        bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if bgr is not None:
            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            with self.lock:
                self.latest_rgb = rgb
                self.latest_ts = time.time()

    def _loop(self):
        urls = [self.cam_url]
        if "/yolo_feed" in self.cam_url:
            urls.append(self.cam_url.replace("/yolo_feed", "/video_feed"))
        while not self._stop.is_set():
            if not self.active:
                self._stop.wait(0.25)
                continue
            got = False
            for url in urls:
                if not self.active or self._stop.is_set():
                    break
                try:
                    with urllib.request.urlopen(url, timeout=1.5) as resp:
                        buf = bytearray()
                        while self.active and not self._stop.is_set():
                            chunk = resp.read(4096)
                            if not chunk:
                                break
                            buf.extend(chunk)
                            soi = buf.find(b"\\xff\\xd8")
                            eoi = buf.find(b"\\xff\\xd9", soi + 2) if soi != -1 else -1
                            if soi != -1 and eoi != -1:
                                jpg = bytes(buf[soi : eoi + 2])
                                del buf[: eoi + 2]
                                self._decode_and_store(jpg)
                                got = True
                                time.sleep(0.08)
                            elif len(buf) > 262144:
                                buf.clear()
                except Exception:
                    continue
            if not got:
                self._stop.wait(1.2)


# ===================== FULL-DUPLEX USB SERIAL LINK (XLJP / XLAK / XLTC) =====================
class UsbDisplayLink:
    def __init__(self, port_arg="auto"):
        self.port_arg = port_arg
        self.ser = None
        self.tx_lock = threading.Lock()
        self.ack_event = threading.Event()
        self.last_ack_seq = -1
        self.touch_q = queue.Queue(maxsize=64)
        self._stop = threading.Event()
        self._rx_thread = threading.Thread(target=self._rx_loop, daemon=True)

    def start(self):
        self._rx_thread.start()

    def stop(self):
        self._stop.set()
        self._close()

    def _find_port(self):
        if self.port_arg and self.port_arg != "auto":
            return self.port_arg
        ports = list(serial.tools.list_ports.comports())
        for p in ports:
            if getattr(p, "vid", None) == ESP32_USB_VID:
                return p.device
        for p in ports:
            if "ACM" in (p.device or ""):
                return p.device
        return None

    def _close(self):
        with self.tx_lock:
            if self.ser is not None:
                try:
                    self.ser.close()
                except Exception:
                    pass
                self.ser = None

    def ensure_connected(self):
        if self.ser is not None and self.ser.is_open:
            return True
        dev = self._find_port()
        if not dev:
            return False
        try:
            s = serial.Serial(dev, baudrate=115200, timeout=0.05, write_timeout=0.5)
            s.reset_input_buffer()
            s.reset_output_buffer()
            with self.tx_lock:
                self.ser = s
            print("[USB] Terhubung ke ESP32-S3 pada {}".format(dev), flush=True)
            return True
        except Exception:
            return False

    def send_frame(self, jpg_bytes, seq, wait_ack_s=0.40):
        if not self.ensure_connected():
            return False
        hdr = struct.pack("<4sII", b"XLJP", len(jpg_bytes), seq)
        self.ack_event.clear()
        try:
            with self.tx_lock:
                if self.ser is None:
                    return False
                self.ser.write(hdr)
                self.ser.write(jpg_bytes)
                self.ser.flush()
        except Exception:
            self._close()
            return False
        self.ack_event.wait(timeout=wait_ack_s)
        return True

    def _rx_loop(self):
        buf = bytearray()
        while not self._stop.is_set():
            s = self.ser
            if s is None or not s.is_open:
                time.sleep(0.1)
                continue
            try:
                chunk = s.read(64)
            except Exception:
                self._close()
                buf.clear()
                time.sleep(0.2)
                continue
            if not chunk:
                continue
            buf.extend(chunk)
            while len(buf) >= 4:
                i_ak = buf.find(b"XLAK")
                i_tc = buf.find(b"XLTC")
                idxs = [i for i in (i_ak, i_tc) if i != -1]
                if not idxs:
                    del buf[:-3]
                    break
                pos = min(idxs)
                if pos > 0:
                    del buf[:pos]
                if buf[:4] == b"XLAK":
                    if len(buf) < 8:
                        break
                    seq = struct.unpack("<I", buf[4:8])[0]
                    del buf[:8]
                    self.last_ack_seq = seq
                    self.ack_event.set()
                elif buf[:4] == b"XLTC":
                    if len(buf) < 10:
                        break
                    ev, _rsv, tx, ty = struct.unpack("<BBHH", buf[4:10])
                    del buf[:10]
                    try:
                        self.touch_q.put_nowait((ev, tx, ty))
                    except queue.Full:
                        pass


# ===================== HIGH-FIDELITY COCKPIT RENDERER (PILLOW + 2x AA) =====================
class CockpitRenderer:
    def __init__(self, state, lock, backend, cam_grabber):
        self.state = state
        self.lock = lock
        self.backend = backend
        self.cam = cam_grabber
        self.fonts = FontBank()

        self.cur_page = 0
        self.theme_name = "dark"
        self.page3_tab = "face"
        self.slam_phase = 0.0
        self.hitboxes = []

        # Input fields & Virtual Keyboard
        self.inputs = {
            "face_name": "",
            "inv_name": "",
            "inv_loc": "",
            "custom_task": "",
            "cal_title": "",
            "owner_nick": "Ray",
            "sys_pwd": "",
        }
        self.active_input = None
        self._nick_edited = False
        self.kb_mode = "abc"
        self.kb_shift = False
        self.last_key_flash = ("", 0.0)

        # Power password modal state
        self.pwd_modal_open = False
        self.pending_power_act = ""
        self.pwd_status = "Diverifikasi Jetson. Salah 3x -> kunci 60 detik."
        self.pwd_fails = 0
        self.pwd_lock_until = 0.0

        # Pre-rendered rounded gradient card cache
        self._grad_cache = {}
        self._icon_cache = {}
        self.dirty_flag = True

    def _th(self):
        return THEMES[self.theme_name]

    def _add_hit(self, x1, y1, x2, y2, cb):
        self.hitboxes.append((x1, y1, x2, y2, cb))

    def _draw_rounded_card(self, img, draw, x, y, w, h, radius=14, sub=False, border_col=None):
        th = self._th()
        if sub:
            draw.rounded_rectangle(
                [x, y, x + w, y + h], radius=radius,
                fill=th["sub"], outline=border_col or th["border"], width=1,
            )
            return
        key = (self.theme_name, w, h, radius)
        card = self._grad_cache.get(key)
        if card is None:
            top = np.array(th["card_top"], dtype=np.float32)
            bot = np.array(th["card_bot"], dtype=np.float32)
            t = np.linspace(0.0, 1.0, max(h, 1), dtype=np.float32)[:, None, None]
            grad = (top * (1.0 - t) + bot * t).astype(np.uint8)
            arr = np.broadcast_to(grad, (h, w, 3)).copy()
            card_rgb = Image.fromarray(arr, mode="RGB")
            mask = Image.new("L", (w, h), 0)
            md = ImageDraw.Draw(mask)
            md.rounded_rectangle([0, 0, w - 1, h - 1], radius=radius, fill=255)
            card = Image.new("RGBA", (w, h), (0, 0, 0, 0))
            card.paste(card_rgb, (0, 0), mask)
            self._grad_cache[key] = card
        img.paste(card, (x, y), card)
        draw.rounded_rectangle(
            [x, y, x + w - 1, y + h - 1], radius=radius,
            outline=border_col or th["border"], width=1,
        )

    def _draw_button(self, draw, x, y, w, h, label, active=False, cb=None, font_size=12, radius=9):
        th = self._th()
        fill = th["accent"] if active else th["idle"]
        outline = th["accent"] if active else th["border_hi"]
        txt_col = (255, 255, 255) if active else th["text"]
        draw.rounded_rectangle([x, y, x + w, y + h], radius=radius, fill=fill, outline=outline, width=1)
        f = self.fonts.get(font_size, "bold" if active else "reg")
        tw, th_px = text_size(draw, label, f)
        draw_text_clip(draw, (x + 4, y + (h - th_px) // 2 - 1), label, f, txt_col, max_w=w - 8, align="center")
        if cb is not None:
            self._add_hit(x, y, x + w, y + h, cb)

    def _draw_sim_badge(self, draw, x, y):
        th = self._th()
        draw.rounded_rectangle([x, y, x + 32, y + 16], radius=4, fill=th["idle"], outline=th["orange"], width=1)
        draw_text_clip(draw, (x, y + 2), "SIM", self.fonts.get(9, "bold"), th["orange"], max_w=32, align="center")

    def _draw_input_box(self, draw, x, y, w, h, field_key, placeholder, password=False):
        th = self._th()
        focused = (self.active_input == field_key)
        bdr = th["accent"] if focused else th["border_hi"]
        draw.rounded_rectangle([x, y, x + w, y + h], radius=9, fill=th["sub"], outline=bdr, width=2 if focused else 1)
        val = self.inputs.get(field_key, "")
        if val:
            shown = ("*" * len(val)) if password else val
            col = th["text"]
        else:
            shown = placeholder
            col = th["muted"]
        f = self.fonts.get(12, "reg")
        _, th_px = text_size(draw, shown, f)
        draw_text_clip(draw, (x + 10, y + (h - th_px) // 2 - 1), shown, f, col, max_w=w - 20)
        if focused:
            tw, _ = text_size(draw, shown if val else "", f)
            cx = min(x + w - 8, x + 11 + tw)
            draw.line([(cx, y + 7), (cx, y + h - 7)], fill=th["accent"], width=2)
        self._add_hit(x, y, x + w, y + h, lambda fk=field_key: self._focus_input(fk))

    def _draw_radial_gauge(self, img, cx, cy, size, val, vmin, vmax, main_text, sub_text):
        """2x supersampled smooth Tesla/BYD radial arc gauge."""
        th = self._th()
        sc = 2
        s2 = size * sc
        ov = Image.new("RGBA", (s2, s2), (0, 0, 0, 0))
        od = ImageDraw.Draw(ov)
        pad = 12 * sc
        thick = 9 * sc
        bbox = [pad, pad, s2 - pad, s2 - pad]
        start_deg = 140
        sweep_deg = 260
        od.arc(bbox, start=start_deg, end=start_deg + sweep_deg, fill=th["track"] + (255,), width=thick)

        frac = 0.0 if vmax <= vmin else max(0.0, min(1.0, (float(val) - vmin) / float(vmax - vmin)))
        if frac > 0.005:
            end_deg = start_deg + int(sweep_deg * frac)
            od.arc(bbox, start=start_deg, end=end_deg, fill=th["accent"] + (255,), width=thick)
            # Tip indicator dot
            rad = math.radians(end_deg)
            r_mid = (s2 - 2 * pad - thick) / 2.0
            px = s2 / 2.0 + r_mid * math.cos(rad)
            py = s2 / 2.0 + r_mid * math.sin(rad)
            r_dot = 5 * sc
            od.ellipse([px - r_dot, py - r_dot, px + r_dot, py + r_dot], fill=(255, 255, 255, 255))

        aa = ov.resize((size, size), LANCZOS)
        img.paste(aa, (cx - size // 2, cy - size // 2), aa)

        d = ImageDraw.Draw(img)
        f_main = self.fonts.get(20 if size >= 136 else 16, "bold")
        f_sub = self.fonts.get(10, "reg")
        _, mh = text_size(d, main_text, f_main)
        draw_text_clip(d, (cx - size // 2 + 8, cy - mh // 2 - 6), main_text, f_main, th["text"], max_w=size - 16, align="center")
        draw_text_clip(d, (cx - size // 2 + 6, cy + mh // 2 + 2), sub_text, f_sub, th["muted"], max_w=size - 12, align="center")

    def _get_sidebar_icon(self, idx, active):
        key = (self.theme_name, idx, active)
        cached = self._icon_cache.get(key)
        if cached is not None:
            return cached
        th = self._th()
        col = (255, 255, 255, 255) if active else (th["subtext"] + (255,))
        s = 44  # 2x -> 22px
        im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        w = 3
        if idx == 0:  # Gauge / 3D SLAM
            d.arc([6, 8, 38, 40], start=150, end=390, fill=col, width=w)
            d.line([(22, 24), (32, 14)], fill=col, width=w)
            d.ellipse([19, 21, 25, 27], fill=col)
        elif idx == 1:  # Activity / Vitals pulse
            d.line([(4, 24), (12, 24), (17, 10), (24, 34), (30, 18), (34, 24), (40, 24)], fill=col, width=w)
        elif idx == 2:  # Camera / Video
            d.rounded_rectangle([5, 12, 29, 32], radius=5, outline=col, width=w)
            d.polygon([(30, 18), (39, 13), (39, 31), (30, 26)], outline=col, fill=None)
            d.line([(30, 18), (39, 13), (39, 31), (30, 26)], fill=col, width=w)
        elif idx == 3:  # Face Scan
            d.line([(7, 15), (7, 7), (15, 7)], fill=col, width=w)
            d.line([(29, 7), (37, 7), (37, 15)], fill=col, width=w)
            d.line([(7, 29), (7, 37), (15, 37)], fill=col, width=w)
            d.line([(29, 37), (37, 37), (37, 29)], fill=col, width=w)
            d.ellipse([15, 13, 29, 27], outline=col, width=w)
            d.arc([13, 25, 31, 38], start=200, end=340, fill=col, width=w)
        elif idx == 4:  # Smart Home / List
            d.polygon([(22, 7), (38, 20), (34, 20), (34, 36), (10, 36), (10, 20), (6, 20)], outline=col)
            d.line([(6, 20), (22, 7), (38, 20)], fill=col, width=w)
            d.rectangle([10, 20, 34, 36], outline=col, width=w)
            d.rectangle([19, 26, 25, 36], fill=col)
        elif idx == 5:  # Calendar
            d.rounded_rectangle([7, 10, 37, 37], radius=5, outline=col, width=w)
            d.line([(7, 18), (37, 18)], fill=col, width=w)
            d.line([(15, 6), (15, 13)], fill=col, width=w)
            d.line([(29, 6), (29, 13)], fill=col, width=w)
            d.rectangle([14, 23, 19, 28], fill=col)
            d.rectangle([24, 23, 29, 28], fill=col)
        elif idx == 6:  # Zap / Power BMS
            d.polygon([(24, 5), (10, 24), (21, 24), (18, 39), (34, 19), (23, 19)], fill=col)
        else:  # Settings gear
            d.ellipse([14, 14, 30, 30], outline=col, width=w)
            for deg in range(0, 360, 45):
                r = math.radians(deg)
                x1, y1 = 22 + 10 * math.cos(r), 22 + 10 * math.sin(r)
                x2, y2 = 22 + 16 * math.cos(r), 22 + 16 * math.sin(r)
                d.line([(x1, y1), (x2, y2)], fill=col, width=w)
        out = im.resize((22, 22), LANCZOS)
        self._icon_cache[key] = out
        return out

    # ===================== INTERACTION HANDLERS =====================
    def _set_page(self, idx):
        self.cur_page = idx
        self.active_input = None
        self.cam.active = (idx == 2)
        self.dirty_flag = True

    def _focus_input(self, field_key):
        self.active_input = field_key
        self.dirty_flag = True

    def _close_keyboard(self):
        self.active_input = None
        self.dirty_flag = True

    def _on_kb_key(self, key):
        self.last_key_flash = (key, time.time())
        fk = self.active_input
        if not fk:
            return
        if fk == "owner_nick" and key not in ("CLOSE", "123", "SHIFT"):
            self._nick_edited = True
        if key == "CLOSE":
            self.active_input = None
        elif key == "123":
            self.kb_mode = "num" if self.kb_mode == "abc" else "abc"
        elif key == "SHIFT":
            self.kb_shift = not self.kb_shift
        elif key == "BACK":
            self.inputs[fk] = self.inputs[fk][:-1]
        elif key == "CLEAR":
            self.inputs[fk] = ""
        elif key == "SPACE":
            if len(self.inputs[fk]) < 40:
                self.inputs[fk] += " "
        elif key == "ENTER":
            self._submit_input(fk)
        else:
            ch = key.upper() if (self.kb_mode == "abc" and self.kb_shift) else key
            if len(self.inputs[fk]) < 40:
                self.inputs[fk] += ch
            self.kb_shift = False
        self.dirty_flag = True

    def _submit_input(self, fk):
        if fk == "face_name":
            self._action_enroll_face()
        elif fk == "inv_name":
            self.active_input = "inv_loc"
        elif fk == "inv_loc":
            self._action_save_inventory()
        elif fk == "custom_task":
            self._action_add_task()
        elif fk == "cal_title":
            self._action_add_calendar()
        elif fk == "owner_nick":
            self._action_save_nick()
        elif fk == "sys_pwd":
            self._action_verify_power_pwd()

    def _action_toggle_sleep(self):
        with self.lock:
            nxt = not self.state["settings"]["sleep_watch_on"]
            self.state["settings"]["sleep_watch_on"] = nxt
            self.backend.hold_until["sleep"] = time.time() + 3.0
        self.backend.post_async("/api/action", {"action": "watch_sleep_on" if nxt else "watch_sleep_off"})
        self.dirty_flag = True

    def _action_cam_mode(self, mode):
        with self.lock:
            self.state["camera"]["stream_mode"] = mode
            self.state["camera"]["feedback"] = "Mode kamera diubah ke {}.".format(mode.upper())
        self.backend.post_async("/api/camera/stream_mode", {"mode": mode})
        self.dirty_flag = True

    def _action_cam_snap(self):
        with self.lock:
            self.state["tasks"]["captured_photos"] += 1
            n = self.state["tasks"]["captured_photos"]
            self.state["camera"]["feedback"] = "Snapshot tersimpan lokal (#{}).".format(n)
        self.backend.post_async("/api/camera/snapshot", {"mode": self.state["camera"]["stream_mode"], "save": True})
        self.dirty_flag = True

    def _action_cam_telegram(self):
        with self.lock:
            self.state["camera"]["telegram_sent"] += 1
            n = self.state["camera"]["telegram_sent"]
            self.state["camera"]["feedback"] = "Snapshot YOLO dikirim ke Telegram (#{}).".format(n)
        self.backend.post_async("/api/camera/send_telegram", {"mode": "yolo", "include_yolo": True})
        self.dirty_flag = True

    def _action_face_angle(self, ang):
        with self.lock:
            self.state["face_enroll"]["angles"][ang] = True
            dist = self.state["face_enroll"]["distance_m"]
            self.state["face_enroll"]["status"] = "Sudut {} terekam ({:.2f}m).".format(ang.upper(), dist)
        self.backend.post_async("/api/face/capture_angle", {"angle": ang, "distance_m": round(dist, 2)})
        self.dirty_flag = True

    def _action_enroll_face(self):
        name = self.inputs["face_name"].strip()
        if len(name) < 2:
            with self.lock:
                self.state["face_enroll"]["status"] = "Isi nama wajah minimal 2 huruf."
            self.dirty_flag = True
            return
        with self.lock:
            if name not in self.state["tasks"]["enrolled_faces"]:
                self.state["tasks"]["enrolled_faces"].append(name)
            angs = dict(self.state["face_enroll"]["angles"])
            self.state["face_enroll"]["angles"] = {"left": False, "front": False, "right": False}
            self.state["tasks"]["captured_photos"] += 3
            self.state["face_enroll"]["status"] = "Wajah {} berhasil disimpan!".format(name)
        self.inputs["face_name"] = ""
        self.active_input = None
        self.backend.post_async("/api/action", {"action": "daftar_wajah", "param": name, "angles": angs})
        self.dirty_flag = True

    def _action_delete_face(self, name):
        with self.lock:
            self.state["tasks"]["enrolled_faces"] = [f for f in self.state["tasks"]["enrolled_faces"] if f != name]
            self.state["face_enroll"]["status"] = "Wajah {} dihapus.".format(name)
        self.backend.post_async("/api/face/delete", {"name": name})
        self.dirty_flag = True

    def _action_save_inventory(self):
        name = self.inputs["inv_name"].strip()
        loc = self.inputs["inv_loc"].strip()
        if len(name) < 2 or len(loc) < 2:
            with self.lock:
                self.state["face_enroll"]["status"] = "Isi nama barang & lokasi rak minimal 2 huruf."
            self.dirty_flag = True
            return
        with self.lock:
            self.state["inventory"].insert(0, {"name": name, "location": loc, "stock": 1})
            self.state["inventory"] = self.state["inventory"][:6]
            self.state["face_enroll"]["status"] = "Barang {} disimpan di {}.".format(name, loc)
        self.inputs["inv_name"] = ""
        self.inputs["inv_loc"] = ""
        self.active_input = None
        self.backend.post_async("/api/inventory/add", {"name": name, "location": loc, "stock": 1})
        self.dirty_flag = True

    def _action_inv_stock(self, idx, delta):
        with self.lock:
            if 0 <= idx < len(self.state["inventory"]):
                it = self.state["inventory"][idx]
                it["stock"] = max(0, int(it["stock"]) + delta)
                self.backend.post_async("/api/inventory/stock", {"name": it["name"], "stock": it["stock"]})
        self.dirty_flag = True

    def _action_add_task(self):
        cmd = self.inputs["custom_task"].strip()
        if len(cmd) < 2:
            return
        with self.lock:
            self.state["tasks"]["current"] = cmd
            self.backend.hold_until["task"] = time.time() + 4.0
        self.inputs["custom_task"] = ""
        self.active_input = None
        self.backend.post_async("/api/action", {"action": "custom_task", "command": cmd})
        self.dirty_flag = True

    def _action_quick(self, code, label):
        with self.lock:
            self.state["tasks"]["current"] = "Aksi: {}".format(label)
            self.backend.hold_until["task"] = time.time() + 4.0
        self.backend.post_async("/api/action", {"action": code})
        self.dirty_flag = True

    def _action_ha_toggle(self, idx):
        with self.lock:
            dev = self.state["home_assistant"]["devices"][idx]
            dev["on"] = not dev["on"]
            self.backend.hold_until["ha"] = time.time() + 3.0
            self.backend.post_async("/api/home_assistant/device", {"id": dev["id"], "state": "ON" if dev["on"] else "OFF"})
        self.dirty_flag = True

    def _action_ha_dimmer(self, key, delta):
        with self.lock:
            cur = int(self.state["home_assistant"]["dimmers"][key])
            nxt = max(0, min(100, cur + delta))
            self.state["home_assistant"]["dimmers"][key] = nxt
            self.backend.hold_until["ha"] = time.time() + 3.0
            self.backend.post_async("/api/home_assistant/dimmer", {"key": key, "value": nxt})
        self.dirty_flag = True

    def _action_cal_source(self, src):
        with self.lock:
            self.state["calendar"]["source"] = src
        self.backend.post_async("/api/calendar/filter", {"source": src})
        self.dirty_flag = True

    def _action_cal_sync(self):
        with self.lock:
            self.state["calendar"]["google_synced"] = True
        self.backend.post_async("/api/calendar/sync", {"provider": "google_calendar"})
        self.dirty_flag = True

    def _action_add_calendar(self):
        title = self.inputs["cal_title"].strip()
        if len(title) < 2:
            return
        with self.lock:
            src = "google" if self.state["calendar"]["source"] == "google" else "local"
            self.state["calendar"]["events"].insert(0, {"time": time.strftime("%H:%M"), "title": title, "source": src})
            self.state["calendar"]["events"] = self.state["calendar"]["events"][:5]
        self.inputs["cal_title"] = ""
        self.active_input = None
        self.backend.post_async("/api/calendar/add", {"title": title, "source": src})
        self.dirty_flag = True

    def _action_toggle_eco(self):
        with self.lock:
            nxt = not self.state["settings"]["hand_sim_mode"]
            self.state["settings"]["hand_sim_mode"] = nxt
            self.backend.hold_until["eco"] = time.time() + 3.0
        self.backend.post_async("/api/training_mode", {"enable": nxt})
        self.dirty_flag = True

    def _action_save_nick(self):
        nick = self.inputs["owner_nick"].strip()
        if len(nick) < 2:
            return
        with self.lock:
            self.state["settings"]["owner_nick"] = nick
            self.backend.hold_until["nick"] = time.time() + 4.0
        self.active_input = None
        self._nick_edited = False
        self.backend.post_async("/api/settings", {"owner_nick": nick})
        self.dirty_flag = True

    def _action_toggle_service(self, svc):
        with self.lock:
            svcs = self.state["services"]
            if svc == "all":
                any_on = any(svcs.get(k, False) for k in ("vision", "ear", "tts", "face", "fusion"))
                nxt = not any_on
                for k in ("vision", "ear", "tts", "face", "fusion"):
                    svcs[k] = nxt
                payload = {"service": "all", "enable": nxt}
            else:
                nxt = not bool(svcs.get(svc, False))
                svcs[svc] = nxt
                payload = {"service": "xlong-" + svc, "enable": nxt}
            self.backend.hold_until["services"] = time.time() + 3.0
        self.backend.post_async("/api/service/toggle", payload)
        self.dirty_flag = True

    def _action_set_theme(self, name):
        if self.theme_name != name:
            self.theme_name = name
            self._grad_cache.clear()
            self._icon_cache.clear()
            self.backend.post_async("/api/settings", {"theme_mode": name})
            self.dirty_flag = True

    def _action_open_power_modal(self, act):
        self.pending_power_act = act
        self.pwd_modal_open = True
        self.inputs["sys_pwd"] = ""
        self.active_input = "sys_pwd"
        now = time.time()
        if now < self.pwd_lock_until:
            self.pwd_status = "Terkunci! Tunggu {} detik lagi.".format(int(self.pwd_lock_until - now) + 1)
        else:
            self.pwd_status = "Aksi: {} - masukkan password server Jetson.".format(act)
        self.dirty_flag = True

    def _action_verify_power_pwd(self):
        now = time.time()
        if now < self.pwd_lock_until:
            self.pwd_status = "Terkunci! Tunggu {} detik lagi.".format(int(self.pwd_lock_until - now) + 1)
            self.dirty_flag = True
            return
        pwd = self.inputs["sys_pwd"]
        if not pwd:
            self.pwd_status = "Masukkan password terlebih dahulu."
            self.dirty_flag = True
            return
        self.inputs["sys_pwd"] = ""
        self.pwd_status = "Memverifikasi ke Jetson..."
        self.dirty_flag = True

        def _on_res(code):
            if 200 <= code < 300:
                self.pwd_fails = 0
                self.pwd_modal_open = False
                self.active_input = None
            elif code == 429:
                self.pwd_lock_until = time.time() + 60.0
                self.pwd_fails = 0
                self.pwd_status = "Terkunci oleh server (429)! Tunggu 60 detik."
            elif code in (401, 403):
                self.pwd_fails += 1
                if self.pwd_fails >= 3:
                    self.pwd_lock_until = time.time() + 60.0
                    self.pwd_fails = 0
                    self.pwd_status = "Salah 3x! Terkunci 60 detik."
                else:
                    self.pwd_status = "Password ditolak ({}/3).".format(self.pwd_fails)
            else:
                self.pwd_status = "Endpoint power belum aktif (HTTP {}).".format(code)
            self.dirty_flag = True

        self.backend.post_async("/api/system/power", {"action": self.pending_power_act, "password": pwd}, _on_res)

    def handle_touch(self, ev, tx, ty):
        if ev != 1:  # Eksekusi saat DOWN agar terasa sangat responsif
            return
        # Evaluasi hitbox dari atas ke bawah (overlay modal & keyboard berada di akhir list)
        for x1, y1, x2, y2, cb in reversed(self.hitboxes):
            if x1 <= tx <= x2 and y1 <= ty <= y2:
                cb()
                return
        # Ketuk di luar keyboard/input untuk menutup keyboard
        if self.active_input is not None and ty < (SCREEN_H - 220):
            if not self.pwd_modal_open:
                self.active_input = None
                self.dirty_flag = True

    # ===================== RENDER CHROME & 8 PAGES =====================
    def render(self):
        self.hitboxes = []
        th = self._th()
        img = Image.new("RGB", (SCREEN_W, SCREEN_H), th["canvas"])
        draw = ImageDraw.Draw(img)

        with self.lock:
            st = json.loads(json.dumps(self.state))

        self._render_sidebar(img, draw)
        self._render_header(img, draw, st)

        if self.cur_page == 0:
            self._render_page0_slam(img, draw, st)
        elif self.cur_page == 1:
            self._render_page1_vitals(img, draw, st)
        elif self.cur_page == 2:
            self._render_page2_camera(img, draw, st)
        elif self.cur_page == 3:
            self._render_page3_face_inv(img, draw, st)
        elif self.cur_page == 4:
            self._render_page4_smarthome(img, draw, st)
        elif self.cur_page == 5:
            self._render_page5_calendar(img, draw, st)
        elif self.cur_page == 6:
            self._render_page6_bms_sys(img, draw, st)
        elif self.cur_page == 7:
            self._render_page7_settings(img, draw, st)

        if self.pwd_modal_open:
            self._render_power_modal(img, draw)
        if self.active_input is not None:
            self._render_keyboard(img, draw)

        return img

    def _render_sidebar(self, img, draw):
        th = self._th()
        self._draw_rounded_card(img, draw, 8, 8, 56, 464, radius=14)
        # Badge Q Merah
        draw.rounded_rectangle([16, 16, 56, 50], radius=10, fill=th["accent"])
        draw_text_clip(draw, (16, 21), "Q", self.fonts.get(20, "bold"), (255, 255, 255), max_w=40, align="center")
        for i in range(8):
            bx, by, bw, bh = 16, 58 + i * 51, 40, 44
            act = (self.cur_page == i)
            draw.rounded_rectangle(
                [bx, by, bx + bw, by + bh], radius=10,
                fill=th["accent"] if act else th["idle"],
                outline=th["accent"] if act else th["border"], width=1,
            )
            ic = self._get_sidebar_icon(i, act)
            img.paste(ic, (bx + (bw - 22) // 2, by + (bh - 22) // 2), ic)
            self._add_hit(bx, by, bx + bw, by + bh, lambda idx=i: self._set_page(idx))

    def _render_header(self, img, draw, st):
        th = self._th()
        self._draw_rounded_card(img, draw, 72, 8, 720, 48, radius=14)
        draw_text_clip(draw, (86, 20), "X-Long Q", self.fonts.get(18, "bold"), th["text"])

        online = st["online"]
        motion_ok = st["safety"].get("motion_ok", False)
        if not online:
            st_txt, st_bg, st_fg = "DEMO / OFFLINE", th["accent"], (255, 255, 255)
        elif motion_ok:
            st_txt = "BERJALAN AMAN"
            st_bg = th["text"] if self.theme_name == "bright" else (255, 255, 255)
            st_fg = (255, 255, 255) if self.theme_name == "bright" else (8, 8, 10)
        else:
            st_txt, st_bg, st_fg = "REM AKTIF", th["accent"], (255, 255, 255)

        draw.rounded_rectangle([194, 18, 340, 46], radius=8, fill=st_bg)
        draw_text_clip(draw, (194, 25), st_txt, self.fonts.get(11, "bold"), st_fg, max_w=146, align="center")

        net = st["net"]
        net_str = "{}: {} ({}dBm)".format(net.get("type", "WIFI"), net.get("ssid", "-"), int(net.get("rssi", -60)))
        draw_text_clip(draw, (352, 25), net_str, self.fonts.get(11, "mono"), th["subtext"], max_w=230)

        soc = float(st["bms"].get("soc_pct", 85.0))
        ram_av = float(st["sys"].get("ram_avail_gb", 6.2))
        nick = st["settings"].get("owner_nick", "Ray")
        right_str = "{:.0f}% | {:.1f}G  Hi, {}".format(soc, ram_av, nick)
        draw_text_clip(draw, (584, 25), right_str, self.fonts.get(12, "bold"), th["text"], max_w=196, align="right")

    def _render_page0_slam(self, img, draw, st):
        th = self._th()
        px, py = 72, 64
        # Col 1: 3D Perspective SLAM (294x408)
        self._draw_rounded_card(img, draw, px, py, 294, 408, radius=14)
        draw_text_clip(draw, (px + 12, py + 11), "3D AUTOPILOT SLAM", self.fonts.get(11, "bold"), th["muted"])
        draw_text_clip(
            draw, (px + 184, py + 11),
            "ACTIVE" if st["safety"].get("motion_ok", False) else "HOLD",
            self.fonts.get(11, "bold"), th["accent"], max_w=98, align="right",
        )

        # 3D Perspective Viewport (270x226)
        vx, vy, vw, vh = px + 12, py + 32, 270, 226
        self._draw_rounded_card(img, draw, vx, vy, vw, vh, radius=10, sub=True)
        vp = Image.new("RGBA", (vw, vh), th["sub"] + (255,))
        vd = ImageDraw.Draw(vp)
        cx = vw // 2

        # Perspective road rails & moving horizontal grid
        motion_ok = st["safety"].get("motion_ok", False)
        self.slam_phase = (self.slam_phase + (0.09 if motion_ok else 0.025)) % 1.0
        vd.line([(cx - 26, 24), (10, vh - 22)], fill=th["border_hi"] + (200,), width=1)
        vd.line([(cx + 26, 24), (vw - 10, vh - 22)], fill=th["border_hi"] + (200,), width=1)
        vd.line([(cx, 24), (cx, vh - 22)], fill=th["border"] + (130,), width=1)
        for i in range(6):
            p = ((i / 6.0) + self.slam_phase * (1.0 / 6.0)) % 1.0
            gy = 24 + int((p ** 1.75) * (vh - 48))
            spread = 26 + int((p ** 1.25) * (cx - 34))
            alpha = int(70 + 140 * p)
            vd.line([(cx - spread, gy), (cx + spread, gy)], fill=th["border_hi"] + (alpha,), width=1)

        # Animated Crimson LiDAR sweep cone
        ang = math.sin(self.slam_phase * math.tau) * 0.78
        rx0, ry0 = cx, vh - 24
        rx1 = int(cx + math.sin(ang - 0.18) * 140)
        ry1 = int(ry0 - math.cos(ang - 0.18) * 165)
        rx2 = int(cx + math.sin(ang + 0.18) * 140)
        ry2 = int(ry0 - math.cos(ang + 0.18) * 165)
        vd.polygon([(rx0, ry0), (rx1, ry1), (rx2, ry2)], fill=th["accent"] + (42,))
        vd.line([(rx0, ry0), (int((rx1 + rx2) / 2), int((ry1 + ry2) / 2))], fill=th["accent"] + (230,), width=2)

        # Dynamic obstacles (F / L / R)
        sl = st["slam"]
        f_m, l_m, r_m, b_m = sl.get("f_m", -1.0), sl.get("l_m", -1.0), sl.get("r_m", -1.0), sl.get("b_m", -1.0)
        if f_m is not None and f_m >= 0:
            fy = int(162 - min(2.4, max(0.25, f_m)) * 48)
            fcol = th["accent"] if f_m < 0.65 else th["text"]
            vd.rounded_rectangle([cx - 28, fy, cx + 28, fy + 12], radius=4, fill=fcol + (235,))
        if l_m is not None and l_m >= 0:
            lx = int(14 + min(2.0, l_m) * 18)
            vd.rounded_rectangle([lx, 100, lx + 12, 138], radius=4, fill=th["subtext"] + (210,))
        if r_m is not None and r_m >= 0:
            rx = int(vw - 26 - min(2.0, r_m) * 18)
            vd.rounded_rectangle([rx, 100, rx + 12, 138], radius=4, fill=th["subtext"] + (210,))

        # Robot chassis icon
        vd.rounded_rectangle([cx - 14, vh - 34, cx + 14, vh - 16], radius=7, fill=th["accent"] + (255,), outline=(255, 255, 255, 255), width=2)
        img.paste(vp.convert("RGB"), (vx + 1, vy + 1))
        draw.rounded_rectangle([vx, vy, vx + vw - 1, vy + vh - 1], radius=10, outline=th["border"], width=1)

        # Distance & IMU boxes
        self._draw_rounded_card(img, draw, px + 12, py + 266, 270, 58, radius=10, sub=True)
        draw_text_clip(draw, (px + 20, py + 274), "F {}   |   B {}".format(fmt_dist(f_m), fmt_dist(b_m)), self.fonts.get(12, "mono"), th["text"], max_w=254)
        draw_text_clip(draw, (px + 20, py + 298), "L {}   |   R {}".format(fmt_dist(l_m), fmt_dist(r_m)), self.fonts.get(12, "mono"), th["subtext"], max_w=254)

        self._draw_rounded_card(img, draw, px + 12, py + 332, 270, 64, radius=10, sub=True)
        draw_text_clip(draw, (px + 20, py + 340), "IMU ORIENTATION & SAFETY", self.fonts.get(10, "bold"), th["muted"])
        saf = st["safety"]
        imu_txt = "R {:+.1f}  P {:+.1f}  |  {}".format(float(saf.get("imu_r", 0.0)), float(saf.get("imu_p", 0.0)), "AMAN" if motion_ok else "REM")
        draw_text_clip(draw, (px + 20, py + 362), imu_txt, self.fonts.get(12, "mono"), th["text"], max_w=254)

        # Col 2 & 3 Top: Radial Gauges (DDSM115 & DALY BMS 8S)
        g1x, g1y = px + 304, py
        self._draw_rounded_card(img, draw, g1x, g1y, 202, 206, radius=14)
        draw_text_clip(draw, (g1x + 12, g1y + 11), "DDSM115 DRIVE", self.fonts.get(11, "bold"), th["muted"])
        if not st["ddsm"].get("connected", False):
            self._draw_sim_badge(draw, g1x + 158, g1y + 10)
        spd = float(st["ddsm"].get("speed_ms", 0.0))
        self._draw_radial_gauge(img, g1x + 101, g1y + 106, 124, spd, 0.0, 1.5, "{:.2f}".format(spd), "m/s")
        ddsm_sub = "{}/{} RPM | {}C".format(int(st["ddsm"].get("rpm_l", 0)), int(st["ddsm"].get("rpm_r", 0)), int(st["ddsm"].get("temp_c", 0)))
        draw_text_clip(draw, (g1x + 8, g1y + 180), ddsm_sub, self.fonts.get(11, "mono"), th["subtext"], max_w=186, align="center")

        g2x, g2y = px + 516, py
        self._draw_rounded_card(img, draw, g2x, g2y, 204, 206, radius=14)
        draw_text_clip(draw, (g2x + 12, g2y + 11), "DALY BMS 8S", self.fonts.get(11, "bold"), th["muted"])
        if not st["bms"].get("connected", False):
            self._draw_sim_badge(draw, g2x + 160, g2y + 10)
        soc = float(st["bms"].get("soc_pct", 85.0))
        self._draw_radial_gauge(img, g2x + 102, g2y + 106, 124, soc, 0.0, 100.0, "{:.0f}%".format(soc), "{:.1f}h est".format(float(st["bms"].get("runtime_h", 8.0))))
        bms_sub = "{:.2f}V | {:.0f}Wh".format(float(st["bms"].get("pack_v", 26.5)), float(st["energy"].get("today_wh", 0.0)))
        draw_text_clip(draw, (g2x + 8, g2y + 180), bms_sub, self.fonts.get(11, "mono"), th["subtext"], max_w=188, align="center")

        # Col 2+3 Bottom: KPI + Services + Tasks (416x192)
        bx, by = px + 304, py + 216
        self._draw_rounded_card(img, draw, bx, by, 416, 192, radius=14)
        draw_text_clip(draw, (bx + 12, by + 10), "DAYA, RAM JETSON & LAYANAN", self.fonts.get(11, "bold"), th["muted"])

        kpis = [
            ("DAYA LIVE", "{:.1f}W".format(float(st["energy"].get("live_draw_w", 0.0)))),
            ("SUHU BATT", "{:.1f}C".format(float(st["bms"].get("temp_c", 31.0)))),
            ("RAM AVAIL", "{:.1f} GiB".format(float(st["sys"].get("ram_avail_gb", 6.2)))),
        ]
        for i, (kt, kv) in enumerate(kpis):
            kx = bx + 12 + i * 133
            self._draw_rounded_card(img, draw, kx, by + 30, 126, 50, radius=9, sub=True)
            draw_text_clip(draw, (kx + 8, by + 36), kt, self.fonts.get(9, "bold"), th["muted"])
            draw_text_clip(draw, (kx + 8, by + 53), kv, self.fonts.get(14, "bold"), th["text"], max_w=110)

        # Service status dots
        svcs = st["services"]
        s_items = [("Vis", svcs.get("vision")), ("Ear", svcs.get("ear")), ("Wake", svcs.get("wake_word")),
                   ("TTS", svcs.get("tts")), ("Face", svcs.get("face")), ("Fus", svcs.get("fusion"))]
        for i, (sn, son) in enumerate(s_items):
            sx = bx + 12 + i * 66
            draw.rounded_rectangle([sx, by + 88, sx + 60, by + 110], radius=6, fill=th["sub"], outline=th["accent"] if son else th["border"], width=1)
            draw.ellipse([sx + 7, by + 96, sx + 13, by + 102], fill=th["accent"] if son else th["muted"])
            draw_text_clip(draw, (sx + 18, by + 93), sn, self.fonts.get(10, "bold"), th["text"] if son else th["muted"])

        # Task card
        self._draw_rounded_card(img, draw, bx + 12, by + 118, 392, 62, radius=10, sub=True)
        draw_text_clip(draw, (bx + 20, by + 124), "TUGAS AKTIF", self.fonts.get(9, "bold"), th["muted"])
        draw_text_clip(draw, (bx + 20, by + 139), st["tasks"].get("current", "Standby"), self.fonts.get(13, "bold"), th["text"], max_w=374)
        draw_text_clip(draw, (bx + 20, by + 159), "Next: {}".format(st["tasks"].get("next", "-")), self.fonts.get(11, "reg"), th["subtext"], max_w=374)

    def _render_page1_vitals(self, img, draw, st):
        th = self._th()
        px, py = 72, 64
        # Left: 60GHz Vitals & Quality Sleep (430x408)
        self._draw_rounded_card(img, draw, px, py, 430, 408, radius=14)
        draw_text_clip(draw, (px + 12, py + 11), "RADAR 60GHz VITALS & QUALITY SLEEP", self.fonts.get(11, "bold"), th["muted"])
        if not st["vitals_60g"].get("connected", False):
            self._draw_sim_badge(draw, px + 386, py + 10)

        vit = st["vitals_60g"]
        bpm = int(vit.get("bpm", 74))
        br = int(vit.get("breath_rpm", 16))
        self._draw_radial_gauge(img, px + 112, py + 114, 152, bpm, 40, 160, "{} BPM".format(bpm), "DETAK JANTUNG")
        self._draw_radial_gauge(img, px + 318, py + 114, 152, br, 6, 32, "{} RPM".format(br), "PERNAPASAN")

        # Sleep Quality Card
        sx, sy = px + 12, py + 204
        self._draw_rounded_card(img, draw, sx, sy, 406, 192, radius=10, sub=True)
        score = int(vit.get("sleep_score", 88))
        draw_text_clip(draw, (sx + 12, sy + 10), "QUALITY SLEEP SCORE (60GHz)", self.fonts.get(11, "bold"), th["muted"])
        draw_text_clip(draw, (sx + 290, sy + 6), "{} / 100".format(score), self.fonts.get(18, "bold"), th["accent"], max_w=104, align="right")

        # Segmented Sleep Stage Bar (Deep / Light / REM)
        bx, by, bw, bh = sx + 12, sy + 36, 382, 16
        draw.rounded_rectangle([bx, by, bx + bw, by + bh], radius=6, fill=th["track"])
        segs = [(0.38, th["accent"]), (0.42, th["orange"]), (0.20, th["subtext"])]
        cur_x = bx
        fill_w = int(bw * max(0, min(100, score)) / 100.0)
        for frac, scol in segs:
            sw = int(fill_w * frac)
            if sw > 2:
                draw.rounded_rectangle([cur_x, by, cur_x + sw - 2, by + bh], radius=5, fill=scol)
            cur_x += sw

        draw_text_clip(draw, (sx + 12, sy + 62), "Deep 3j 10m  |  Light 3j 05m  |  REM 1j 05m", self.fonts.get(12, "reg"), th["text"], max_w=382)
        draw_text_clip(draw, (sx + 12, sy + 86), "Postur: {}  |  Kualitas: Sangat Baik".format(vit.get("posture", "Stabil")), self.fonts.get(11, "reg"), th["subtext"], max_w=382)

        sw_on = bool(st["settings"].get("sleep_watch_on", False))
        self._draw_button(
            draw, sx + 12, sy + 134, 176, 42,
            "Stop Watch Sleep" if sw_on else "Watch Sleep",
            active=sw_on, cb=self._action_toggle_sleep, font_size=12,
        )
        draw_text_clip(draw, (sx + 202, sy + 148), "Status: {}".format("MONITORING AKTIF" if sw_on else "Standby"), self.fonts.get(12, "bold"), th["accent"] if sw_on else th["muted"])

        # Right: Thermal IR (280x408)
        tx, ty = px + 440, py
        self._draw_rounded_card(img, draw, tx, ty, 280, 408, radius=14)
        draw_text_clip(draw, (tx + 12, ty + 11), "THERMAL IR MI0802", self.fonts.get(11, "bold"), th["muted"])
        if not st["thermal"].get("connected", False):
            self._draw_sim_badge(draw, tx + 236, ty + 10)

        body_c = float(st["thermal"].get("body_c", 36.6))
        fever = body_c >= 37.5
        draw_text_clip(draw, (tx + 12, ty + 32), "{:.1f} C".format(body_c), self.fonts.get(28, "bold"), th["text"])
        draw.rounded_rectangle([tx + 12, ty + 72, tx + 162, ty + 98], radius=7, fill=th["accent"] if fever else th["idle"])
        draw_text_clip(draw, (tx + 12, ty + 79), "DEMAM >= 37.5C" if fever else "SUHU NORMAL", self.fonts.get(11, "bold"), (255, 255, 255) if fever else th["text"], max_w=150, align="center")
        draw_text_clip(draw, (tx + 12, ty + 106), "Subjek: {}".format(vit.get("subject", "Raymond")), self.fonts.get(12, "reg"), th["subtext"], max_w=256)

        # 4x4 Thermal Heatmap
        hx, hy = tx + 12, ty + 134
        self._draw_rounded_card(img, draw, hx, hy, 256, 214, radius=10, sub=True)
        heat_map = [0, 1, 1, 0, 1, 2, 2, 1, 1, 2, 2, 1, 0, 1, 1, 0]
        for i in range(16):
            c, r = i % 4, i // 4
            cx0, cy0 = hx + 12 + c * 60, hy + 12 + r * 49
            hcol = th["heat_hi"] if heat_map[i] == 2 else (th["heat_mid"] if heat_map[i] == 1 else th["heat_low"])
            draw.rounded_rectangle([cx0, cy0, cx0 + 52, cy0 + 41], radius=6, fill=hcol)
        t_min = float(st["thermal"].get("min_c", 24.8))
        t_max = float(st["thermal"].get("max_c", 36.9))
        draw_text_clip(draw, (tx + 12, ty + 362), "Min {:.1f}C | Fall Guard | Max {:.1f}C".format(t_min, t_max), self.fonts.get(11, "mono"), th["muted"], max_w=256)

    def _render_page2_camera(self, img, draw, st):
        th = self._th()
        px, py = 72, 64
        cam = st["camera"]
        # Left: Orbbec Viewport (456x408)
        self._draw_rounded_card(img, draw, px, py, 456, 408, radius=14)
        draw_text_clip(draw, (px + 12, py + 15), "ORBBEC STREAM & YOLO", self.fonts.get(11, "bold"), th["muted"])
        mode = cam.get("stream_mode", "yolo")
        self._draw_button(draw, px + 228, py + 8, 68, 28, "YOLO", active=(mode == "yolo"), cb=lambda: self._action_cam_mode("yolo"), font_size=11)
        self._draw_button(draw, px + 302, py + 8, 70, 28, "Kamera", active=(mode == "raw"), cb=lambda: self._action_cam_mode("raw"), font_size=11)
        self._draw_button(draw, px + 378, py + 8, 66, 28, "Depth", active=(mode == "depth"), cb=lambda: self._action_cam_mode("depth"), font_size=11)

        vx, vy, vw, vh = px + 12, py + 44, 432, 352
        self._draw_rounded_card(img, draw, vx, vy, vw, vh, radius=10, sub=True)

        frame_rgb = self.cam.get_frame()
        if frame_rgb is not None:
            cam_img = Image.fromarray(frame_rgb).resize((vw - 2, vh - 2), LANCZOS)
            img.paste(cam_img, (vx + 1, vy + 1))
            live_lbl = "LIVE CAM"
        else:
            # Clean HUD mockup when :5000 stream is offline
            draw.rounded_rectangle([vx + 46, vy + 58, vx + vw - 46, vy + 240], radius=10, outline=th["accent"], width=2)
            draw_text_clip(draw, (vx + 60, vy + 70), "YOLO TARGET LOCK (HUD)", self.fonts.get(11, "bold"), th["accent"])
            draw_text_clip(draw, (vx + 60, vy + 106), cam.get("yolo_summary", "person 96%"), self.fonts.get(20, "bold"), th["text"], max_w=310)
            draw_text_clip(draw, (vx + 60, vy + 148), "Stream :5000 offline - menampilkan HUD fallback", self.fonts.get(11, "reg"), th["muted"], max_w=310)
            self._draw_rounded_card(img, draw, vx + 12, vy + 258, vw - 24, 82, radius=8, sub=True)
            draw_text_clip(draw, (vx + 22, vy + 266), "ORBBEC STREAM ENDPOINT", self.fonts.get(10, "bold"), th["muted"])
            draw_text_clip(draw, (vx + 22, vy + 286), self.cam.cam_url, self.fonts.get(12, "mono"), th["text"], max_w=386)
            draw_text_clip(draw, (vx + 22, vy + 308), "Mode: {} | Telegram: {}x".format(mode.upper(), cam.get("telegram_sent", 0)), self.fonts.get(11, "reg"), th["subtext"])
            live_lbl = "HUD SIM"

        draw.rounded_rectangle([vx + 10, vy + 10, vx + 114, vy + 34], radius=6, fill=th["accent"])
        draw_text_clip(draw, (vx + 10, vy + 16), live_lbl, self.fonts.get(11, "bold"), (255, 255, 255), max_w=104, align="center")
        draw_text_clip(draw, (vx + 122, vy + 16), "MODE: {}".format(mode.upper()), self.fonts.get(11, "bold"), th["subtext"], max_w=298, align="right")

        # Right: Controls & Telegram (254x408)
        cx, cy = px + 466, py
        self._draw_rounded_card(img, draw, cx, cy, 254, 408, radius=14)
        draw_text_clip(draw, (cx + 12, cy + 12), "AKSI FOTO & TELEGRAM", self.fonts.get(11, "bold"), th["muted"])
        self._draw_button(draw, cx + 12, cy + 36, 230, 48, "Ambil Foto (Snapshot)", active=False, cb=self._action_cam_snap, font_size=12)
        self._draw_button(draw, cx + 12, cy + 94, 230, 48, "Kirim ke Telegram", active=True, cb=self._action_cam_telegram, font_size=12)

        self._draw_rounded_card(img, draw, cx + 12, cy + 156, 230, 74, radius=10, sub=True)
        draw_text_clip(draw, (cx + 22, cy + 166), "TERKIRIM KE TELEGRAM", self.fonts.get(10, "bold"), th["muted"])
        draw_text_clip(draw, (cx + 22, cy + 188), "{} Foto".format(cam.get("telegram_sent", 0)), self.fonts.get(22, "bold"), th["accent"])

        self._draw_rounded_card(img, draw, cx + 12, cy + 242, 230, 154, radius=10, sub=True)
        draw_text_clip(draw, (cx + 22, cy + 252), "STATUS STREAM & BOT", self.fonts.get(10, "bold"), th["muted"])
        draw_text_clip(draw, (cx + 22, cy + 276), cam.get("feedback", ""), self.fonts.get(12, "reg"), th["subtext"], max_w=210)
        draw_text_clip(draw, (cx + 22, cy + 312), "Total Snapshot: {}".format(st["tasks"].get("captured_photos", 0)), self.fonts.get(11, "mono"), th["text"])

    def _render_page3_face_inv(self, img, draw, st):
        th = self._th()
        px, py = 72, 64
        # Top Tab + Status bar (720x58)
        self._draw_rounded_card(img, draw, px, py, 720, 58, radius=14)
        self._draw_button(draw, px + 12, py + 11, 158, 36, "Daftar Wajah", active=(self.page3_tab == "face"), cb=lambda: self._switch_p3("face"))
        self._draw_button(draw, px + 178, py + 11, 168, 36, "Inventory Gudang", active=(self.page3_tab == "inventory"), cb=lambda: self._switch_p3("inventory"))
        draw_text_clip(draw, (px + 360, py + 22), st["face_enroll"].get("status", ""), self.fonts.get(11, "reg"), th["subtext"], max_w=348, align="right")

        if self.page3_tab == "face":
            # Left: Input + Distance + 3 Angles (434x340)
            self._draw_rounded_card(img, draw, px, py + 68, 434, 340, radius=14)
            draw_text_clip(draw, (px + 12, py + 80), "PENDAFTARAN WAJAH BARU (3 SUDUT)", self.fonts.get(11, "bold"), th["muted"])
            self._draw_input_box(draw, px + 12, py + 104, 286, 40, "face_name", "Ketuk untuk ketik nama wajah...")
            self._draw_button(draw, px + 306, py + 104, 116, 40, "Simpan", active=True, cb=self._action_enroll_face)

            dist = float(st["face_enroll"].get("distance_m", 0.86))
            d_txt = "{:.2f}m JARAK IDEAL (0.6 - 1.2m)".format(dist) if 0.6 <= dist <= 1.2 else "{:.2f}m SESUAIKAN JARAK (0.6-1.2m)".format(dist)
            self._draw_rounded_card(img, draw, px + 12, py + 158, 410, 74, radius=10, sub=True, border_col=th["accent"])
            draw_text_clip(draw, (px + 22, py + 168), d_txt, self.fonts.get(12, "bold"), th["text"], max_w=390)
            draw.rounded_rectangle([px + 22, py + 202, px + 412, py + 216], radius=6, fill=th["track"])
            df = max(0.0, min(1.0, (dist - 0.2) / 1.8))
            draw.rounded_rectangle([px + 22, py + 202, px + 22 + int(390 * df), py + 216], radius=6, fill=th["accent"])

            angs = st["face_enroll"]["angles"]
            self._draw_button(draw, px + 12,  py + 248, 130, 50, "Ambil Kiri",  active=angs["left"],  cb=lambda: self._action_face_angle("left"))
            self._draw_button(draw, px + 152, py + 248, 130, 50, "Ambil Depan", active=angs["front"], cb=lambda: self._action_face_angle("front"))
            self._draw_button(draw, px + 292, py + 248, 130, 50, "Ambil Kanan", active=angs["right"], cb=lambda: self._action_face_angle("right"))
            ac = sum(1 for k in ("left", "front", "right") if angs[k])
            draw_text_clip(draw, (px + 12, py + 314), "Sudut terekam: {}/3 | Sampel foto: {}".format(ac, st["tasks"].get("captured_photos", 0)), self.fonts.get(12, "bold"), th["text"])

            # Right: Enrolled Faces list (276x340)
            rx = px + 444
            self._draw_rounded_card(img, draw, rx, py + 68, 276, 340, radius=14)
            draw_text_clip(draw, (rx + 12, py + 80), "WAJAH TERDAFTAR", self.fonts.get(11, "bold"), th["muted"])
            faces = st["tasks"].get("enrolled_faces", [])
            if not faces:
                draw_text_clip(draw, (rx + 12, py + 114), "Belum ada wajah terdaftar.", self.fonts.get(12, "reg"), th["muted"])
            for i, fname in enumerate(faces[:6]):
                fy = py + 106 + i * 46
                self._draw_rounded_card(img, draw, rx + 12, fy, 252, 38, radius=8, sub=True)
                draw_text_clip(draw, (rx + 22, fy + 11), fname, self.fonts.get(13, "bold"), th["text"], max_w=176)
                self._draw_button(draw, rx + 216, fy + 5, 40, 28, "X", active=False, cb=lambda fn=fname: self._action_delete_face(fn), font_size=11)
        else:
            # Inventory Gudang Tab
            self._draw_rounded_card(img, draw, px, py + 68, 720, 82, radius=14)
            draw_text_clip(draw, (px + 12, py + 76), "TAMBAH BARANG & LOKASI RAK", self.fonts.get(10, "bold"), th["muted"])
            self._draw_input_box(draw, px + 12, py + 98, 276, 40, "inv_name", "Nama barang...")
            self._draw_input_box(draw, px + 298, py + 98, 250, 40, "inv_loc", "Lokasi rak...")
            self._draw_button(draw, px + 558, py + 98, 150, 40, "+ Simpan Barang", active=True, cb=self._action_save_inventory)

            self._draw_rounded_card(img, draw, px, py + 160, 720, 248, radius=14)
            draw_text_clip(draw, (px + 12, py + 170), "DAFTAR INVENTORY GUDANG", self.fonts.get(11, "bold"), th["muted"])
            if st.get("inventory_sim"):
                self._draw_sim_badge(draw, px + 676, py + 169)
            for i, it in enumerate(st["inventory"][:4]):
                iy = py + 196 + i * 50
                self._draw_rounded_card(img, draw, px + 12, iy, 696, 42, radius=9, sub=True)
                draw_text_clip(draw, (px + 24, iy + 12), it["name"], self.fonts.get(13, "bold"), th["text"], max_w=240)
                draw_text_clip(draw, (px + 274, iy + 13), it["location"], self.fonts.get(12, "reg"), th["subtext"], max_w=200)
                self._draw_button(draw, px + 530, iy + 6, 42, 30, "-", active=False, cb=lambda idx=i: self._action_inv_stock(idx, -1))
                draw_text_clip(draw, (px + 576, iy + 12), str(it["stock"]), self.fonts.get(14, "bold"), th["text"], max_w=54, align="center")
                self._draw_button(draw, px + 634, iy + 6, 42, 30, "+", active=True, cb=lambda idx=i: self._action_inv_stock(idx, +1))

    def _switch_p3(self, tab):
        self.page3_tab = tab
        self.active_input = None
        self.dirty_flag = True

    def _render_page4_smarthome(self, img, draw, st):
        th = self._th()
        px, py = 72, 64
        # Top: Custom Task input (720x64)
        self._draw_rounded_card(img, draw, px, py, 720, 64, radius=14)
        self._draw_input_box(draw, px + 12, py + 12, 548, 40, "custom_task", "Ketik perintah/tugas baru (muncul keyboard)...")
        self._draw_button(draw, px + 570, py + 12, 138, 40, "+ Tambah", active=True, cb=self._action_add_task)

        # Mid Left: 6 Smart Home Devices (420x168)
        ha = st["home_assistant"]
        self._draw_rounded_card(img, draw, px, py + 74, 420, 168, radius=14)
        draw_text_clip(draw, (px + 12, py + 84), "HOME ASSISTANT: AC & LAMPU", self.fonts.get(11, "bold"), th["muted"])
        if ha.get("sim"):
            self._draw_sim_badge(draw, px + 376, py + 83)
        for i, dev in enumerate(ha["devices"][:6]):
            col, row = i % 3, i // 3
            dx, dy = px + 12 + col * 134, py + 108 + row * 62
            lbl = "{}: {}".format(dev["label"], "ON" if dev["on"] else "OFF")
            self._draw_button(draw, dx, dy, 126, 52, lbl, active=dev["on"], cb=lambda idx=i: self._action_ha_toggle(idx), font_size=11)

        # Mid Right: 4 Environmental Sensors & Interactive Dimmers (290x168)
        sx, sy = px + 430, py + 74
        self._draw_rounded_card(img, draw, sx, sy, 290, 168, radius=14)
        draw_text_clip(draw, (sx + 12, sy + 10), "SENSOR & DIMMER", self.fonts.get(11, "bold"), th["muted"])
        sens = ha["sensors"]
        dims = ha["dimmers"]
        gas_ppm = int(sens.get("gas_mq_ppm", 118))
        cards = [
            ("GAS MQ", "{} ppm {}".format(gas_ppm, "BAHAYA" if gas_ppm > 300 else "OK")),
            ("SUHU/LEMBAP", "{:.1f}C | {}%".format(float(sens.get("temp_c", 25.4)), int(sens.get("humidity_pct", 58)))),
        ]
        for i, (t0, v0) in enumerate(cards):
            cx0 = sx + 12 + i * 136
            self._draw_rounded_card(img, draw, cx0, sy + 34, 130, 52, radius=8, sub=True)
            draw_text_clip(draw, (cx0 + 8, sy + 40), t0, self.fonts.get(9, "bold"), th["muted"])
            draw_text_clip(draw, (cx0 + 8, sy + 57), v0, self.fonts.get(12, "bold"), th["accent"] if (i == 0 and gas_ppm > 300) else th["text"], max_w=114)

        # Interactive Dimmer Kipas & Lampu
        for i, (dkey, dname) in enumerate([("fan_pct", "Kipas"), ("lamp_pct", "Lampu")]):
            cx0 = sx + 12 + i * 136
            self._draw_rounded_card(img, draw, cx0, sy + 94, 130, 62, radius=8, sub=True)
            draw_text_clip(draw, (cx0 + 8, sy + 100), "{} {}%".format(dname, int(dims[dkey])), self.fonts.get(10, "bold"), th["text"])
            self._draw_button(draw, cx0 + 8,  sy + 122, 52, 26, "-10", active=False, cb=lambda k=dkey: self._action_ha_dimmer(k, -10), font_size=10)
            self._draw_button(draw, cx0 + 70, sy + 122, 52, 26, "+10", active=True,  cb=lambda k=dkey: self._action_ha_dimmer(k, +10), font_size=10)

        # Bottom: 8 Quick Actions (720x156)
        self._draw_rounded_card(img, draw, px, py + 252, 720, 156, radius=14)
        draw_text_clip(draw, (px + 12, py + 262), "PERINTAH CEPAT & NAVIGASI RUANG", self.fonts.get(11, "bold"), th["muted"])
        actions = [
            ("bersih", "Bersihkan"), ("memasak", "Memasak"), ("sapa_tamu", "Sapa Tamu"), ("cek_email", "Cek Email"),
            ("ruang_a", "Ruang A"), ("ruang_b", "Ruang B"), ("ruang_c", "Ruang C"), ("ruang_d", "Ruang D"),
        ]
        for i, (ac, al) in enumerate(actions):
            ax = px + 12 + (i % 4) * 176
            ay = py + 286 + (i // 4) * 58
            self._draw_button(draw, ax, ay, 168, 48, al, active=(i < 2), cb=lambda c=ac, l=al: self._action_quick(c, l))

    def _render_page5_calendar(self, img, draw, st):
        th = self._th()
        px, py = 72, 64
        cal = st["calendar"]
        src = cal.get("source", "all")

        # Top Filter bar (720x60)
        self._draw_rounded_card(img, draw, px, py, 720, 60, radius=14)
        self._draw_button(draw, px + 12,  py + 12, 92,  36, "Semua",      active=(src == "all"),    cb=lambda: self._action_cal_source("all"))
        self._draw_button(draw, px + 112, py + 12, 122, 36, "Obat/Makan", active=(src == "local"),  cb=lambda: self._action_cal_source("local"))
        self._draw_button(draw, px + 242, py + 12, 118, 36, "Google Cal", active=(src == "google"), cb=lambda: self._action_cal_source("google"))
        synced = bool(cal.get("google_synced", True))
        draw.rounded_rectangle([px + 372, py + 16, px + 552, py + 44], radius=8, fill=th["idle"] if synced else th["accent"])
        draw_text_clip(draw, (px + 372, py + 23), "Google Synced" if synced else "Sync Offline", self.fonts.get(11, "bold"), th["text"] if synced else (255, 255, 255), max_w=180, align="center")
        self._draw_button(draw, px + 564, py + 12, 144, 36, "Sync Google", active=True, cb=self._action_cal_sync)

        # Middle: 5 Styled Event Cards (720x252)
        self._draw_rounded_card(img, draw, px, py + 70, 720, 252, radius=14)
        evs = [e for e in cal["events"] if src == "all" or e.get("source") == src][:5]
        draw_text_clip(draw, (px + 12, py + 80), "JADWAL HARIAN & GOOGLE CALENDAR ({} AKTIF)".format(len(evs)), self.fonts.get(11, "bold"), th["muted"])
        if cal.get("sim"):
            self._draw_sim_badge(draw, px + 676, py + 79)
        if not evs:
            draw_text_clip(draw, (px + 16, py + 120), "Belum ada jadwal untuk filter ini.", self.fonts.get(13, "reg"), th["muted"])
        for i, ev in enumerate(evs):
            ey = py + 106 + i * 41
            self._draw_rounded_card(img, draw, px + 12, ey, 696, 34, radius=8, sub=True)
            draw.rounded_rectangle([px + 18, ey + 5, px + 76, ey + 29], radius=6, fill=th["accent"])
            draw_text_clip(draw, (px + 18, ey + 10), ev.get("time", "--:--"), self.fonts.get(11, "bold"), (255, 255, 255), max_w=58, align="center")
            draw_text_clip(draw, (px + 88, ey + 9), ev.get("title", "-"), self.fonts.get(13, "reg"), th["text"], max_w=510)
            tag = "[{}]".format(ev.get("source", "local"))
            draw_text_clip(draw, (px + 608, ey + 10), tag, self.fonts.get(11, "mono"), th["muted"], max_w=90, align="right")

        # Bottom: Add Event bar (naik ke atas keyboard saat mengetik agar tidak tertutup)
        add_y = 180 if self.active_input == "cal_title" else (py + 332)
        self._draw_rounded_card(img, draw, px, add_y, 720, 72, radius=14, border_col=th["accent"] if self.active_input == "cal_title" else None)
        self._draw_input_box(draw, px + 12, add_y + 16, 536, 40, "cal_title", "Tambah jadwal obat/makan atau acara...")
        self._draw_button(draw, px + 558, add_y + 16, 150, 40, "+ Tambah", active=True, cb=self._action_add_calendar)

    def _render_page6_bms_sys(self, img, draw, st):
        th = self._th()
        px, py = 72, 64
        bms = st["bms"]
        # Top-Left: Daly BMS 8S Cells (356x224)
        self._draw_rounded_card(img, draw, px, py, 356, 224, radius=14)
        draw_text_clip(draw, (px + 12, py + 10), "DALY BMS 8S + SEL BATERAI", self.fonts.get(11, "bold"), th["muted"])
        if not bms.get("connected", False):
            self._draw_sim_badge(draw, px + 312, py + 9)
        b_sum = "{:.1f}% | {:.2f}V | {:.1f}C | dV {}mV".format(float(bms.get("soc_pct", 0)), float(bms.get("pack_v", 0)), float(bms.get("temp_c", 0)), int(bms.get("delta_mv", 0)))
        draw_text_clip(draw, (px + 12, py + 28), b_sum, self.fonts.get(11, "mono"), th["text"], max_w=332)
        cells = bms.get("cells_mv", [3318] * 8)
        for i in range(8):
            mv = int(cells[i]) if i < len(cells) else 3318
            cx0 = px + 18 + i * 41
            draw.rounded_rectangle([cx0, py + 52, cx0 + 28, py + 188], radius=5, fill=th["sub"], outline=th["border"], width=1)
            frac = max(0.05, min(1.0, (mv - 2800.0) / 850.0))
            fh = int(132 * frac)
            draw.rounded_rectangle([cx0 + 2, py + 186 - fh, cx0 + 26, py + 186], radius=4, fill=th["accent"])
            draw_text_clip(draw, (cx0, py + 194), "S{}".format(i + 1), self.fonts.get(10, "bold"), th["muted"], max_w=28, align="center")

        # Bottom-Left: Systemd / RAM / Thermal Jetson + Eco-RAM (356x174)
        sy = py + 234
        self._draw_rounded_card(img, draw, px, sy, 356, 174, radius=14)
        draw_text_clip(draw, (px + 12, sy + 10), "SYSTEMD, RAM & THERMAL JETSON", self.fonts.get(11, "bold"), th["muted"])
        sv = st["services"]
        sline = "oll:{} vis:{} ear:{} fac:{} tts:{} fus:{}".format(
            "ON" if sv.get("ollama") else "--", "ON" if sv.get("vision") else "--", "ON" if sv.get("ear") else "--",
            "ON" if sv.get("face") else "--", "ON" if sv.get("tts") else "--", "ON" if sv.get("fusion") else "--",
        )
        draw_text_clip(draw, (px + 12, sy + 30), sline, self.fonts.get(10, "mono"), th["text"], max_w=332)
        sysi = st["sys"]
        rline = "RAM {:.1f}/{:.1f} GiB (Avail {:.1f}G)".format(float(sysi.get("ram_used_gb", 0)), float(sysi.get("ram_tot_gb", 15.3)), float(sysi.get("ram_avail_gb", 0)))
        tline = "CPU {:.1f}C | GPU {:.1f}C | Up {:.0f}h".format(float(sysi.get("cpu_c", 0)), float(sysi.get("gpu_c", 0)), float(sysi.get("uptime_h", 0)))
        draw_text_clip(draw, (px + 12, sy + 54), rline, self.fonts.get(11, "mono"), th["subtext"], max_w=332)
        draw_text_clip(draw, (px + 12, sy + 76), tline, self.fonts.get(11, "mono"), th["text"], max_w=332)
        eco = bool(st["settings"].get("hand_sim_mode", False))
        self._draw_button(draw, px + 12, sy + 116, 332, 42, "Kembali Mode Normal" if eco else "Aktifkan Eco-RAM Mode", active=True, cb=self._action_toggle_eco)

        # Top-Right: 3 Step-Down Converters (354x188)
        rx = px + 366
        self._draw_rounded_card(img, draw, rx, py, 354, 188, radius=14)
        draw_text_clip(draw, (rx + 12, py + 10), "3 STEP-DOWN CONVERTER (V / A / W)", self.fonts.get(11, "bold"), th["muted"])
        if st.get("stepdowns_sim"):
            self._draw_sim_badge(draw, rx + 310, py + 9)
        for i, sd in enumerate(st["stepdowns"][:3]):
            ry = py + 34 + i * 48
            self._draw_rounded_card(img, draw, rx + 12, ry, 330, 40, radius=9, sub=True)
            draw_text_clip(draw, (rx + 22, ry + 12), sd.get("label", "Rail"), self.fonts.get(12, "bold"), th["text"], max_w=138)
            val_s = "{:.2f}V  {:.2f}A  {:.1f}W".format(float(sd.get("volt_v", 0)), float(sd.get("amp_a", 0)), float(sd.get("watt_w", 0)))
            draw_text_clip(draw, (rx + 162, ry + 12), val_s, self.fonts.get(11, "mono"), th["subtext"], max_w=172, align="right")

        # Bottom-Right: 7-Day Energy Bar Chart (354x210)
        ey = py + 198
        self._draw_rounded_card(img, draw, rx, ey, 354, 210, radius=14)
        draw_text_clip(draw, (rx + 12, ey + 10), "KONSUMSI ENERGI 7 HARI (Wh)", self.fonts.get(11, "bold"), th["muted"])
        self._draw_rounded_card(img, draw, rx + 12, ey + 32, 330, 166, radius=9, sub=True)
        d7 = st["energy"].get("days7", [])[-7:]
        max_wh = max([float(x.get("wh", 0.0)) for x in d7] + [100.0])
        for i, item in enumerate(d7):
            wh = float(item.get("wh", 0.0))
            bx0 = rx + 26 + i * 44
            bh = int(112 * max(0.04, wh / max_wh))
            draw.rounded_rectangle([bx0, ey + 164 - bh, bx0 + 28, ey + 164], radius=4, fill=th["accent"] if i == len(d7) - 1 else th["orange"])
            draw_text_clip(draw, (bx0 - 4, ey + 170), str(item.get("date", ""))[-5:], self.fonts.get(9, "mono"), th["muted"], max_w=36, align="center")

    def _render_page7_settings(self, img, draw, st):
        th = self._th()
        px, py = 72, 64
        self._draw_rounded_card(img, draw, px, py, 720, 408, radius=14)
        draw_text_clip(draw, (px + 12, py + 12), "PENGATURAN PEMILIK, JARINGAN JETSON & KONTROL SISTEM", self.fonts.get(11, "bold"), th["muted"])

        # Owner Nickname (sinkron otomatis dari backend selama belum diedit lokal)
        if not self._nick_edited and self.active_input != "owner_nick":
            srv_nick = st["settings"].get("owner_nick", "")
            if srv_nick:
                self.inputs["owner_nick"] = str(srv_nick)
        self._draw_input_box(draw, px + 12, py + 36, 480, 40, "owner_nick", "Nama panggilan pemilik...")
        self._draw_button(draw, px + 502, py + 36, 206, 40, "Simpan Nama", active=True, cb=self._action_save_nick)

        # Wi-Fi Info Box (read-only from Jetson; ESP32 Wi-Fi OFF!)
        net = st["net"]
        self._draw_rounded_card(img, draw, px + 12, py + 86, 696, 42, radius=9, sub=True)
        wtxt = "Jaringan Jetson: {} ({}) | IP {} | RSSI {} dBm | ESP32 Wi-Fi: OFF (USB Hemat Daya)".format(
            net.get("ssid", "-"), net.get("type", "WIFI"), net.get("ip", "-"), int(net.get("rssi", -60)),
        )
        draw_text_clip(draw, (px + 22, py + 99), wtxt, self.fonts.get(11, "mono"), th["subtext"], max_w=676)

        # 6 Real-Time Service Toggles
        draw_text_clip(draw, (px + 12, py + 142), "TOGGLE ON/OFF LAYANAN SYSTEMD JETSON", self.fonts.get(11, "bold"), th["muted"])
        sv = st["services"]
        sbtns = [("vision", "Vision"), ("ear", "Ear"), ("tts", "TTS"), ("face", "Face"), ("fusion", "Fusion")]
        for i, (sk, sn) in enumerate(sbtns):
            on = bool(sv.get(sk, False))
            self._draw_button(draw, px + 12 + i * 116, py + 164, 108, 44, "{} {}".format(sn, "ON" if on else "OFF"), active=on, cb=lambda k=sk: self._action_toggle_service(k))
        self._draw_button(draw, px + 592, py + 164, 116, 44, "All ON/OFF", active=False, cb=lambda: self._action_toggle_service("all"))

        # Theme Switcher (Dark Mode / Bright Mode)
        draw_text_clip(draw, (px + 12, py + 224), "MODE TAMPILAN COCKPIT (REAL-TIME 8 HALAMAN)", self.fonts.get(11, "bold"), th["muted"])
        self._draw_button(draw, px + 12,  py + 246, 174, 42, "Dark Mode",   active=(self.theme_name == "dark"),   cb=lambda: self._action_set_theme("dark"))
        self._draw_button(draw, px + 196, py + 246, 174, 42, "Bright Mode", active=(self.theme_name == "bright"), cb=lambda: self._action_set_theme("bright"))

        # Power Controls with Password Modal
        draw_text_clip(draw, (px + 12, py + 304), "KONTROL DAYA JETSON (VERIFIKASI PASSWORD)", self.fonts.get(11, "bold"), th["muted"])
        self._draw_button(draw, px + 12,  py + 326, 224, 46, "Restart System",  active=False, cb=lambda: self._action_open_power_modal("restart_system"))
        self._draw_button(draw, px + 248, py + 326, 224, 46, "Restart XLong-Q", active=False, cb=lambda: self._action_open_power_modal("restart_xlong"))
        self._draw_button(draw, px + 484, py + 326, 224, 46, "Shutdown",        active=True,  cb=lambda: self._action_open_power_modal("shutdown"))

    def _render_power_modal(self, img, draw):
        th = self._th()
        mx, my, mw, mh = 140, 28, 520, 196
        self._draw_rounded_card(img, draw, mx, my, mw, mh, radius=14, border_col=th["accent"])
        draw_text_clip(draw, (mx + 16, my + 14), "VERIFIKASI PASSWORD SISTEM (JETSON)", self.fonts.get(14, "bold"), th["text"])
        self._draw_input_box(draw, mx + 16, my + 48, 336, 42, "sys_pwd", "Masukkan password...", password=True)
        self._draw_button(draw, mx + 362, my + 48, 142, 42, "Eksekusi", active=True, cb=self._action_verify_power_pwd)
        draw_text_clip(draw, (mx + 16, my + 104), self.pwd_status, self.fonts.get(12, "reg"), th["accent"], max_w=488)
        self._draw_button(draw, mx + 404, my + 144, 100, 36, "Batal", active=False, cb=self._close_power_modal)

    def _close_power_modal(self):
        self.pwd_modal_open = False
        self.active_input = None
        self.dirty_flag = True

    def _render_keyboard(self, img, draw):
        th = self._th()
        ky = SCREEN_H - 220
        draw.rectangle([0, ky, SCREEN_W, SCREEN_H], fill=th["kb_bg"])
        draw.line([(0, ky), (SCREEN_W, ky)], fill=th["accent"], width=2)

        if self.kb_mode == "abc":
            rows = [
                list("qwertyuiop"),
                list("asdfghjkl"),
                ["SHIFT"] + list("zxcvbnm") + ["BACK"],
                ["123", "CLEAR", "SPACE", "ENTER", "CLOSE"],
            ]
        else:
            rows = [
                list("1234567890"),
                list('-/:;()&@"'),
                ["123", ".", ",", "?", "!", "_", "BACK"],
                ["123", "CLEAR", "SPACE", "ENTER", "CLOSE"],
            ]

        flash_key, flash_ts = self.last_key_flash
        now = time.time()
        row_h = 46
        for r_idx, row in enumerate(rows):
            ry = ky + 10 + r_idx * (row_h + 6)
            if r_idx < 3:
                n = len(row)
                kw = (SCREEN_W - 20 - (n - 1) * 6) // n
                start_x = (SCREEN_W - (n * kw + (n - 1) * 6)) // 2
                for c_idx, k in enumerate(row):
                    kx = start_x + c_idx * (kw + 6)
                    lbl = "DEL" if k == "BACK" else ("ABC" if (k == "123" and self.kb_mode == "num") else (k.upper() if (self.kb_shift and len(k) == 1) else k))
                    act = (k == flash_key and (now - flash_ts) < 0.18) or (k == "SHIFT" and self.kb_shift)
                    draw.rounded_rectangle([kx, ry, kx + kw, ry + row_h], radius=8, fill=th["accent"] if act else th["kb_key"], outline=th["border"], width=1)
                    draw_text_clip(draw, (kx, ry + 14), lbl, self.fonts.get(14, "bold"), (255, 255, 255) if act else th["text"], max_w=kw, align="center")
                    self._add_hit(kx, ry, kx + kw, ry + row_h, lambda key=k: self._on_kb_key(key))
            else:
                widths = [94, 96, 336, 140, 86]
                labels = ["ABC" if self.kb_mode == "num" else "123", "Clear", "Spasi", "Enter", "Tutup"]
                cx = 12
                for k, kw, lbl in zip(row, widths, labels):
                    act = (k == "ENTER") or (k == flash_key and (now - flash_ts) < 0.18)
                    draw.rounded_rectangle([cx, ry, cx + kw, ry + row_h], radius=8, fill=th["accent"] if act else th["kb_key"], outline=th["border"], width=1)
                    draw_text_clip(draw, (cx, ry + 14), lbl, self.fonts.get(13, "bold"), (255, 255, 255) if act else th["text"], max_w=kw, align="center")
                    self._add_hit(cx, ry, cx + kw, ry + row_h, lambda key=k: self._on_kb_key(key))
                    cx += kw + 6


# ===================== MAIN LOOP (SMART DIRTY-FRAME SKIP & CLI) =====================
def main():
    parser = argparse.ArgumentParser(description="X-Long Q USB Clickable Display Renderer (Jetson Orin NX)")
    parser.add_argument("--port", default="auto", help="Port serial ESP32-S3 (default: auto VID 0x303A)")
    parser.add_argument("--url", default="http://127.0.0.1:${cfg.jetsonPort}/dashboard?demo=1", help="URL JSON dashboard Jetson")
    parser.add_argument("--cam-url", default="http://127.0.0.1:5000/yolo_feed", help="URL stream kamera Orbbec")
    parser.add_argument("--fps", type=float, default=12.0, help="Target FPS saat aktif/animasi (default: 12)")
    parser.add_argument("--quality", type=int, default=75, help="Kualitas Baseline JPEG (default: 75)")
    parser.add_argument("--preview", action="store_true", help="Simpan 1 file xlong_preview.png lalu keluar (tanpa kabel USB)")
    args = parser.parse_args()

    state = make_initial_state()
    state_lock = threading.Lock()
    hold_until = {}

    backend = BackendClient(args.url, state, state_lock, hold_until)
    cam = CameraGrabber(args.cam_url)
    renderer = CockpitRenderer(state, state_lock, backend, cam)

    if args.preview:
        img = renderer.render()
        out_path = "xlong_preview.png"
        img.save(out_path)
        print("[PREVIEW] Tersimpan: {} (800x480)".format(out_path))
        return

    backend.start()
    cam.start()
    link = UsbDisplayLink(args.port)
    link.start()

    seq = 0
    last_crc = None
    last_send_ts = 0.0
    frame_interval = 1.0 / max(1.0, args.fps)
    jpeg_params = [int(cv2.IMWRITE_JPEG_QUALITY), int(args.quality), int(cv2.IMWRITE_JPEG_PROGRESSIVE), 0]

    print("[XLONG] USB Display Renderer aktif -> {} (target {:.0f} FPS, Q={})".format(args.url, args.fps, args.quality), flush=True)
    try:
        while True:
            t0 = time.time()

            # 1. Proses seluruh event sentuh GT911 dari ESP32-S3
            had_touch = False
            while True:
                try:
                    ev, tx, ty = link.touch_q.get_nowait()
                    renderer.handle_touch(ev, tx, ty)
                    had_touch = True
                except queue.Empty:
                    break

            # 2. Render frame 800x480
            img = renderer.render()
            rgb_np = np.asarray(img, dtype=np.uint8)
            bgr_np = cv2.cvtColor(rgb_np, cv2.COLOR_RGB2BGR)

            # 3. Smart Dirty-Frame Skip (CRC32) + Heartbeat 0.5 FPS saat diam
            crc = zlib.crc32(bgr_np.tobytes())
            now = time.time()
            must_send = had_touch or renderer.dirty_flag or (crc != last_crc) or ((now - last_send_ts) >= 2.0)

            if must_send:
                ok, enc = cv2.imencode(".jpg", bgr_np, jpeg_params)
                if ok:
                    jpg_bytes = enc.tobytes()
                    if len(jpg_bytes) <= 131072:
                        seq = (seq + 1) & 0xFFFFFFFF
                        if link.send_frame(jpg_bytes, seq, wait_ack_s=0.40):
                            last_crc = crc
                            last_send_ts = now
                            renderer.dirty_flag = False
                    else:
                        # Fallback kualitas lebih rendah bila frame sangat kompleks
                        ok2, enc2 = cv2.imencode(".jpg", bgr_np, [int(cv2.IMWRITE_JPEG_QUALITY), 58, int(cv2.IMWRITE_JPEG_PROGRESSIVE), 0])
                        if ok2 and len(enc2) <= 131072:
                            seq = (seq + 1) & 0xFFFFFFFF
                            if link.send_frame(enc2.tobytes(), seq, wait_ack_s=0.40):
                                last_crc = crc
                                last_send_ts = now
                                renderer.dirty_flag = False

            # Hemat CPU Jetson: tidur lebih lama di halaman non-animasi saat diam
            idle_page = (renderer.cur_page not in (0, 2)) and (not had_touch) and (not renderer.dirty_flag)
            target_sleep = 0.12 if idle_page else frame_interval
            elapsed = time.time() - t0
            if elapsed < target_sleep:
                time.sleep(target_sleep - elapsed)
    except KeyboardInterrupt:
        print("\\n[XLONG] Menghentikan renderer USB display...", flush=True)
    finally:
        backend.stop()
        cam.stop()
        link.stop()


if __name__ == "__main__":
    main()
`;
}
