import React, { useState } from 'react';
import { Lock, Moon, Power, RefreshCw, RotateCcw, ShieldAlert, Sun, X } from 'lucide-react';
import {
  ActiveTextareaId,
  FaceExpression,
  OWNER_FULL_MAX_LEN,
  OWNER_NICK_MAX_LEN,
  SYS_PWD_MAX_LEN,
  SystemPowerAction,
  TelemetryState,
  TG_CHAT_MAX_LEN,
  ThemeMode,
  VoiceProfile,
  WIFI_CRED_MAX_LEN,
} from '../lvgl/simulatorEngine';

type SettingsSubTab = 'wifi_owner' | 'audio_mic' | 'face_display' | 'drive_system';

interface LvglSettingsPageProps {
  telemetry: TelemetryState;
  activeTextarea: ActiveTextareaId;
  // Tab 1: WiFi & Pemilik
  ownerFullInput: string;
  onOwnerFullChange: (val: string) => void;
  ownerNickInput: string;
  onOwnerNickChange: (val: string) => void;
  tgChatIdInput: string;
  onTgChatIdChange: (val: string) => void;
  wifiSsidInput: string;
  onWifiSsidChange: (val: string) => void;
  wifiPassInput: string;
  onWifiPassChange: (val: string) => void;
  onSubmitOwnerProfile: () => void;
  onSubmitWifiCreds: () => void;
  // Tab 2: Suara & Mic
  onSpeakerVolChange: (vol: number) => void;
  onVoiceProfileChange: (profile: VoiceProfile) => void;
  onMicThresholdChange: (thr: number) => void;
  onNoiseMultChange: (mult: number) => void;
  // Tab 3: Wajah & Layar + Dark/Bright Theme
  onThemeModeChange: (mode: ThemeMode) => void;
  onLcd7BrightChange: (pct: number) => void;
  onFace5BrightChange: (pct: number) => void;
  onFaceDefaultChange: (face: FaceExpression) => void;
  // Tab 4: Roda & Sistem
  onDdsmMaxRpmChange: (rpm: number) => void;
  onLidarBrakeCmChange: (cm: number) => void;
  onToggleService: (serviceName: string) => void;
  onToggleAllSystems: (enable: boolean) => void;
  // Password-protected power controls
  pendingPowerAction: SystemPowerAction | null;
  sysPwdInput: string;
  onSysPwdChange: (val: string) => void;
  sysPwdFeedback: string;
  sysPwdLockedSec: number;
  onRequestPowerAction: (action: SystemPowerAction) => void;
  onConfirmPowerPassword: () => void;
  onCancelPowerModal: () => void;
  settingsStatusText: string;
  onFocusTextarea: (id: Exclude<ActiveTextareaId, null>) => void;
  onKeyboardReady: () => void;
  onKeyboardCancel: () => void;
}

const POWER_ACTION_LABELS: Record<SystemPowerAction, string> = {
  restart_system: 'Restart System (Layanan)',
  restart_xlong_q: 'Restart XLong-Q (Reboot)',
  shutdown: 'Shutdown XLong-Q',
};

const FACE_EXPRESSIONS: { id: FaceExpression; label: string }[] = [
  { id: 'happy', label: 'Happy' },
  { id: 'idle', label: 'Calm Idle' },
  { id: 'love', label: 'Love' },
  { id: 'uwu', label: 'Uwu' },
  { id: 'curious', label: 'Curious' },
  { id: 'sleepy', label: 'Sleepy' },
];

export const LvglSettingsPage: React.FC<LvglSettingsPageProps> = ({
  telemetry,
  activeTextarea,
  ownerFullInput,
  onOwnerFullChange,
  ownerNickInput,
  onOwnerNickChange,
  tgChatIdInput,
  onTgChatIdChange,
  wifiSsidInput,
  onWifiSsidChange,
  wifiPassInput,
  onWifiPassChange,
  onSubmitOwnerProfile,
  onSubmitWifiCreds,
  onSpeakerVolChange,
  onVoiceProfileChange,
  onMicThresholdChange,
  onNoiseMultChange,
  onThemeModeChange,
  onLcd7BrightChange,
  onFace5BrightChange,
  onFaceDefaultChange,
  onDdsmMaxRpmChange,
  onLidarBrakeCmChange,
  onToggleService,
  onToggleAllSystems,
  pendingPowerAction,
  sysPwdInput,
  onSysPwdChange,
  sysPwdFeedback,
  sysPwdLockedSec,
  onRequestPowerAction,
  onConfirmPowerPassword,
  onCancelPowerModal,
  settingsStatusText,
  onFocusTextarea,
  onKeyboardReady,
  onKeyboardCancel,
}) => {
  const [subTab, setSubTab] = useState<SettingsSubTab>('wifi_owner');

  const isWifiFocused =
    activeTextarea === 'g_ta_wifi_ssid' || activeTextarea === 'g_ta_wifi_pass';

  const allServicesActive =
    telemetry.systemd.every((s) => s.active) && telemetry.svc_wake;

  const maxSpeedMs = ((telemetry.ddsm_max_rpm / 120) * 0.63).toFixed(2);

  return (
    <div
      className="relative w-[720px] h-[408px] flex flex-col gap-2.5 overflow-hidden"
      data-testid="lvgl-page-7"
    >
      {/* 4-Tab Bar */}
      <div className="h-[38px] rounded-[12px] lv-card px-2 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1" role="tablist" aria-label="Kategori Pengaturan">
          {(
            [
              { id: 'wifi_owner', label: 'WiFi & Pemilik' },
              { id: 'audio_mic', label: 'Suara & Mic' },
              { id: 'face_display', label: 'Wajah & Layar' },
              { id: 'drive_system', label: 'Roda & Sistem' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={subTab === tab.id}
              onClick={() => setSubTab(tab.id)}
              className={`px-3 py-1 rounded-[8px] text-[11px] font-semibold transition-colors whitespace-nowrap ${
                subTab === tab.id
                  ? 'bg-gradient-to-r from-[#EF233C] to-[#CC1930] text-white'
                  : 'lv-muted hover:opacity-80'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <span
          data-testid="settings-status-text"
          className="text-[10px] font-mono lv-muted truncate max-w-[230px]"
        >
          {settingsStatusText}
        </span>
      </div>

      {/* TAB 1: WiFi & Pemilik */}
      {subTab === 'wifi_owner' && (
        <div
          className={`flex-1 flex flex-col gap-2.5 transition-transform duration-200 ${
            isWifiFocused ? '-translate-y-[156px]' : 'translate-y-0'
          }`}
        >
          <section className="rounded-[16px] lv-card p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-semibold lv-text">Profil Pemilik &amp; Telegram</h2>
              <span className="text-[10px] font-mono lv-muted">Keyboard g_kb</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                value={ownerFullInput}
                maxLength={OWNER_FULL_MAX_LEN}
                placeholder="Nama Lengkap"
                aria-label="Nama Lengkap Pemilik"
                onFocus={() => onFocusTextarea('g_ta_owner_full')}
                onClick={() => onFocusTextarea('g_ta_owner_full')}
                onChange={(e) => onOwnerFullChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onKeyboardReady();
                  if (e.key === 'Escape') onKeyboardCancel();
                }}
                className={`h-[38px] rounded-[10px] lv-input border px-3 text-xs focus:outline-none ${
                  activeTextarea === 'g_ta_owner_full'
                    ? 'border-[#EF233C] ring-1 ring-[#EF233C]/40'
                    : ''
                }`}
              />
              <input
                type="text"
                value={ownerNickInput}
                maxLength={OWNER_NICK_MAX_LEN}
                placeholder="Panggilan (Ray)"
                aria-label="Nama Panggilan Pemilik"
                onFocus={() => onFocusTextarea('g_ta_owner_nick')}
                onClick={() => onFocusTextarea('g_ta_owner_nick')}
                onChange={(e) => onOwnerNickChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onKeyboardReady();
                  if (e.key === 'Escape') onKeyboardCancel();
                }}
                className={`h-[38px] rounded-[10px] lv-input border px-3 text-xs focus:outline-none ${
                  activeTextarea === 'g_ta_owner_nick'
                    ? 'border-[#EF233C] ring-1 ring-[#EF233C]/40'
                    : ''
                }`}
              />
            </div>

            <div className="flex items-center gap-2.5">
              <input
                type="text"
                value={tgChatIdInput}
                maxLength={TG_CHAT_MAX_LEN}
                placeholder="Tambah Chat ID Telegram Keluarga"
                aria-label="Chat ID Telegram Keluarga"
                onFocus={() => onFocusTextarea('g_ta_tg_chat_id')}
                onClick={() => onFocusTextarea('g_ta_tg_chat_id')}
                onChange={(e) => onTgChatIdChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onKeyboardReady();
                  if (e.key === 'Escape') onKeyboardCancel();
                }}
                className={`flex-1 h-[38px] rounded-[10px] lv-input border px-3 text-xs font-mono focus:outline-none ${
                  activeTextarea === 'g_ta_tg_chat_id'
                    ? 'border-[#EF233C] ring-1 ring-[#EF233C]/40'
                    : ''
                }`}
              />
              <button
                type="button"
                onClick={onSubmitOwnerProfile}
                className="h-[38px] px-5 rounded-[10px] bg-gradient-to-r from-[#EF233C] to-[#CC1930] hover:from-[#F4334C] text-xs font-semibold text-white whitespace-nowrap shrink-0"
              >
                Simpan
              </button>
            </div>
          </section>

          <section className="flex-1 rounded-[16px] lv-card p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-semibold lv-text">Koneksi WiFi ESP32 &amp; Jetson</h2>
              <span className="text-[11px] font-mono lv-muted">
                {telemetry.net_ssid} ({telemetry.net_rssi}dBm)
              </span>
            </div>

            <div className="grid grid-cols-12 gap-2.5 items-center">
              <input
                type="text"
                value={wifiSsidInput}
                maxLength={WIFI_CRED_MAX_LEN}
                placeholder="WiFi SSID"
                aria-label="WiFi SSID"
                onFocus={() => onFocusTextarea('g_ta_wifi_ssid')}
                onClick={() => onFocusTextarea('g_ta_wifi_ssid')}
                onChange={(e) => onWifiSsidChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onKeyboardReady();
                  if (e.key === 'Escape') onKeyboardCancel();
                }}
                className={`col-span-5 h-[40px] rounded-[10px] lv-input border px-3 text-xs font-mono focus:outline-none ${
                  activeTextarea === 'g_ta_wifi_ssid'
                    ? 'border-[#EF233C] ring-1 ring-[#EF233C]/40'
                    : ''
                }`}
              />
              <input
                type="password"
                value={wifiPassInput}
                maxLength={WIFI_CRED_MAX_LEN}
                placeholder="Password WiFi"
                aria-label="Password WiFi"
                onFocus={() => onFocusTextarea('g_ta_wifi_pass')}
                onClick={() => onFocusTextarea('g_ta_wifi_pass')}
                onChange={(e) => onWifiPassChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onKeyboardReady();
                  if (e.key === 'Escape') onKeyboardCancel();
                }}
                className={`col-span-4 h-[40px] rounded-[10px] lv-input border px-3 text-xs font-mono focus:outline-none ${
                  activeTextarea === 'g_ta_wifi_pass'
                    ? 'border-[#EF233C] ring-1 ring-[#EF233C]/40'
                    : ''
                }`}
              />
              <button
                type="button"
                onClick={onSubmitWifiCreds}
                className="col-span-3 h-[40px] rounded-[10px] bg-gradient-to-r from-[#EF233C] to-[#CC1930] hover:from-[#F4334C] text-xs font-semibold text-white"
              >
                Simpan WiFi
              </button>
            </div>

            <div className="text-[11px] font-mono lv-muted">
              Sinkron otomatis ke Jetson :5002 via POST /api/settings
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: Suara & Mic */}
      {subTab === 'audio_mic' && (
        <div className="flex-1 grid grid-cols-2 gap-2.5">
          <section className="rounded-[16px] lv-card p-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between text-xs font-semibold lv-text mb-2">
                  <label htmlFor="set-speaker-vol">Volume Speaker</label>
                  <span className="font-mono tabular-nums">{telemetry.speaker_vol}%</span>
                </div>
                <input
                  id="set-speaker-vol"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={telemetry.speaker_vol}
                  onChange={(e) => onSpeakerVolChange(Number(e.target.value))}
                  className="w-full accent-[#EF233C] h-2 cursor-pointer"
                />
              </div>

              <div className="pt-2">
                <div className="text-xs font-semibold lv-text mb-2.5">
                  Karakter Pitch Suara Q:
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'anak', label: 'Anak-Anak' },
                      { id: 'dewasa', label: 'Dewasa' },
                      { id: 'orang_tua', label: 'Orang Tua' },
                    ] as const
                  ).map((vp) => (
                    <button
                      key={vp.id}
                      type="button"
                      onClick={() => onVoiceProfileChange(vp.id)}
                      className={`h-[42px] rounded-[10px] border text-xs font-semibold transition-colors ${
                        telemetry.voice_profile === vp.id
                          ? 'bg-gradient-to-r from-[#EF233C] to-[#CC1930] border-[#FF5A6E]/50 text-white'
                          : 'lv-tile'
                      }`}
                    >
                      {vp.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="text-[11px] font-mono lv-muted border-t lv-divider pt-2.5">
              TTS Engine :5003 · 24000 Hz ready
            </div>
          </section>

          <section className="rounded-[16px] lv-card p-4 flex flex-col justify-between">
            <div className="space-y-5">
              <div>
                <div className="flex items-center justify-between text-xs font-semibold lv-text mb-2">
                  <label htmlFor="set-mic-thr">Threshold Wake Word (Mic)</label>
                  <span className="font-mono tabular-nums" data-testid="val-mic-thr">
                    {telemetry.mic_threshold.toFixed(4)}
                  </span>
                </div>
                <input
                  id="set-mic-thr"
                  data-testid="slider-mic-thr"
                  type="range"
                  min={0.005}
                  max={0.05}
                  step={0.0005}
                  value={telemetry.mic_threshold}
                  onChange={(e) => onMicThresholdChange(Number(e.target.value))}
                  className="w-full accent-[#EF233C] h-2 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs font-semibold lv-text mb-2">
                  <label htmlFor="set-noise-mult">Filter Redam Bising (Noise Mult)</label>
                  <span className="font-mono tabular-nums">{telemetry.noise_mult.toFixed(2)}×</span>
                </div>
                <input
                  id="set-noise-mult"
                  type="range"
                  min={1.0}
                  max={3.0}
                  step={0.05}
                  value={telemetry.noise_mult}
                  onChange={(e) => onNoiseMultChange(Number(e.target.value))}
                  className="w-full accent-[#EF233C] h-2 cursor-pointer"
                />
              </div>
            </div>

            <div className="text-[11px] font-mono lv-muted border-t lv-divider pt-2.5">
              Semakin kecil threshold, mic makin peka terhadap panggilan.
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: Wajah & Layar + Dark Mode / Bright Mode */}
      {subTab === 'face_display' && (
        <div className="flex-1 grid grid-cols-2 gap-2.5">
          {/* Left: Mode Tampilan (Dark/Bright) + Kecerahan LCD 7" & Layar Wajah 5" */}
          <section className="rounded-[16px] lv-card p-3.5 flex flex-col justify-between">
            <div className="space-y-3.5">
              {/* Theme Mode Switcher */}
              <div>
                <div className="flex items-center justify-between text-xs font-semibold lv-text mb-2">
                  <span>Mode Tampilan Layar</span>
                  <span className="font-mono text-[10px] text-[#EF233C] uppercase">
                    {telemetry.theme_mode === 'dark' ? 'Dark Mode' : 'Bright Mode'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="btn-theme-dark"
                    aria-pressed={telemetry.theme_mode === 'dark'}
                    onClick={() => onThemeModeChange('dark')}
                    className={`h-[40px] rounded-[10px] border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      telemetry.theme_mode === 'dark'
                        ? 'bg-gradient-to-r from-[#EF233C] to-[#CC1930] border-[#FF5A6E]/50 text-white'
                        : 'lv-tile'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5" />
                    <span>Dark Mode</span>
                  </button>
                  <button
                    type="button"
                    data-testid="btn-theme-bright"
                    aria-pressed={telemetry.theme_mode === 'bright'}
                    onClick={() => onThemeModeChange('bright')}
                    className={`h-[40px] rounded-[10px] border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      telemetry.theme_mode === 'bright'
                        ? 'bg-gradient-to-r from-[#EF233C] to-[#CC1930] border-[#FF5A6E]/50 text-white'
                        : 'lv-tile'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    <span>Bright Mode</span>
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs font-semibold lv-text mb-1.5">
                  <label htmlFor="set-lcd7-bright">Kecerahan LCD Bento 7&quot;</label>
                  <span className="font-mono tabular-nums">{telemetry.lcd7_brightness}%</span>
                </div>
                <input
                  id="set-lcd7-bright"
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={telemetry.lcd7_brightness}
                  onChange={(e) => onLcd7BrightChange(Number(e.target.value))}
                  className="w-full accent-[#EF233C] h-2 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs font-semibold lv-text mb-1.5">
                  <label htmlFor="set-face5-bright">Kecerahan Layar Wajah 5&quot;</label>
                  <span className="font-mono tabular-nums">{telemetry.face5_brightness}%</span>
                </div>
                <input
                  id="set-face5-bright"
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={telemetry.face5_brightness}
                  onChange={(e) => onFace5BrightChange(Number(e.target.value))}
                  className="w-full accent-[#EF233C] h-2 cursor-pointer"
                />
              </div>
            </div>

            <div className="text-[11px] font-mono lv-muted border-t lv-divider pt-2">
              Backlight PWM CH422G · Palet adaptif siang/malam
            </div>
          </section>

          {/* Right: 6 Gaya Ekspresi Wajah Default */}
          <section className="rounded-[16px] lv-card p-4 flex flex-col justify-between">
            <div>
              <h2 className="text-[14px] font-semibold lv-text mb-3">
                Gaya Ekspresi Wajah Default
              </h2>
              <div className="grid grid-cols-3 gap-2.5">
                {FACE_EXPRESSIONS.map((fe) => (
                  <button
                    key={fe.id}
                    type="button"
                    onClick={() => onFaceDefaultChange(fe.id)}
                    className={`h-[54px] rounded-[11px] border text-xs font-semibold transition-colors ${
                      telemetry.face_default === fe.id
                        ? 'bg-gradient-to-r from-[#EF233C] to-[#CC1930] border-[#FF5A6E]/50 text-white'
                        : 'lv-tile'
                    }`}
                  >
                    {fe.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="text-[11px] font-mono lv-muted border-t lv-divider pt-2.5">
              Ekspresi aktif: <span className="lv-text font-semibold">{telemetry.face_default}</span>
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: Roda DDSM115 & Kontrol Sistem + Password-Protected Power */}
      {subTab === 'drive_system' && (
        <div className="flex-1 flex gap-2.5 min-h-0">
          <section className="w-[426px] rounded-[16px] lv-card p-3 flex flex-col justify-between shrink-0">
            <div className="space-y-2.5">
              <div>
                <div className="flex items-center justify-between text-[11px] font-semibold lv-text mb-1">
                  <label htmlFor="set-ddsm-rpm">DDSM115 Min / Max Speed</label>
                  <span className="font-mono tabular-nums" data-testid="val-max-rpm">
                    15 – {telemetry.ddsm_max_rpm} RPM ({maxSpeedMs} m/s)
                  </span>
                </div>
                <input
                  id="set-ddsm-rpm"
                  data-testid="slider-max-rpm"
                  type="range"
                  min={40}
                  max={200}
                  step={5}
                  value={telemetry.ddsm_max_rpm}
                  onChange={(e) => onDdsmMaxRpmChange(Number(e.target.value))}
                  className="w-full accent-[#EF233C] h-1.5 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] font-semibold lv-text mb-1">
                  <label htmlFor="set-lidar-brake">Jarak Rem Darurat LiDAR</label>
                  <span className="font-mono tabular-nums">{telemetry.lidar_brake_cm} cm</span>
                </div>
                <input
                  id="set-lidar-brake"
                  type="range"
                  min={20}
                  max={100}
                  step={5}
                  value={telemetry.lidar_brake_cm}
                  onChange={(e) => onLidarBrakeCmChange(Number(e.target.value))}
                  className="w-full accent-[#EF233C] h-1.5 cursor-pointer"
                />
              </div>
            </div>

            <div className="border-t lv-divider pt-2">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-semibold lv-text">Matikan / Nyalakan Sistem</span>
                <button
                  type="button"
                  data-testid="btn-toggle-all-systems"
                  onClick={() => onToggleAllSystems(!allServicesActive)}
                  className={`px-2 py-0.5 rounded-[6px] text-[10px] font-semibold transition-colors ${
                    allServicesActive
                      ? 'bg-[#EF233C]/16 border border-[#EF233C]/55 text-[#EF233C] hover:bg-[#EF233C] hover:text-white'
                      : 'bg-[#EF233C] text-white'
                  }`}
                >
                  {allServicesActive ? 'Matikan Semua' : 'Nyalakan Semua'}
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { key: 'xlong-vision', label: 'Vision', on: telemetry.svc_vis },
                  { key: 'xlong-ear', label: 'Ear', on: telemetry.svc_ear },
                  { key: 'wake_word', label: 'Wake', on: telemetry.svc_wake },
                  { key: 'xlong-tts', label: 'TTS', on: telemetry.svc_tts },
                  { key: 'xlong-face', label: 'Face', on: telemetry.svc_face },
                  { key: 'xlong-fusion', label: 'Fusion', on: telemetry.svc_fus },
                  {
                    key: 'ollama',
                    label: 'Ollama',
                    on: telemetry.systemd.find((s) => s.name === 'ollama')?.active ?? true,
                  },
                ].map((svc) => (
                  <button
                    key={svc.key}
                    type="button"
                    data-testid={`btn-svc-${svc.key}`}
                    onClick={() => onToggleService(svc.key)}
                    className={`h-[34px] rounded-[8px] border px-2 flex items-center justify-between text-[10px] font-semibold transition-colors ${
                      svc.on
                        ? 'lv-tile border-[#EF233C]/50'
                        : 'lv-sub lv-muted'
                    }`}
                  >
                    <span className="truncate">{svc.label}</span>
                    <span className={`font-mono ${svc.on ? 'text-[#EF233C]' : 'lv-muted'}`}>
                      {svc.on ? 'ON' : 'OFF'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="flex-1 rounded-[16px] lv-card p-3 flex flex-col justify-between min-w-0">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="text-[13px] font-semibold lv-text">Kontrol Sistem &amp; Daya</h2>
                <Lock className="w-3.5 h-3.5 text-[#EF233C]" />
              </div>
              <p className="text-[10px] lv-muted mt-1 leading-relaxed">
                Memerlukan password keamanan sebelum menjalankan restart atau shutdown unit.
              </p>
            </div>

            <div className="space-y-2 my-1">
              <button
                type="button"
                data-testid="btn-restart-system"
                onClick={() => onRequestPowerAction('restart_system')}
                className="w-full h-[46px] rounded-[11px] lv-tile px-3 flex items-center justify-between text-xs font-semibold transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 text-[#EF233C]" />
                  <span>Restart System</span>
                </span>
                <span className="text-[10px] font-mono lv-muted">Services</span>
              </button>

              <button
                type="button"
                data-testid="btn-restart-xlong"
                onClick={() => onRequestPowerAction('restart_xlong_q')}
                className="w-full h-[46px] rounded-[11px] lv-tile px-3 flex items-center justify-between text-xs font-semibold transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <RotateCcw className="w-3.5 h-3.5 text-[#EF233C]" />
                  <span>Restart XLong-Q</span>
                </span>
                <span className="text-[10px] font-mono lv-muted">Reboot</span>
              </button>

              <button
                type="button"
                data-testid="btn-shutdown-xlong"
                onClick={() => onRequestPowerAction('shutdown')}
                className="w-full h-[48px] rounded-[11px] bg-gradient-to-r from-[#EF233C] to-[#C8182F] hover:from-[#F6324B] px-3 flex items-center justify-between text-xs font-semibold text-white transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <Power className="w-3.5 h-3.5" />
                  <span>Shutdown</span>
                </span>
                <span className="text-[10px] font-mono text-white/80">Power Off</span>
              </button>
            </div>

            <div className="text-[10px] font-mono lv-muted truncate">
              {sysPwdLockedSec > 0
                ? `Terkunci ${sysPwdLockedSec} dtk (Salah 3x)`
                : 'Proteksi aktif · 3x salah = kunci 1 mnt'}
            </div>
          </section>
        </div>
      )}

      {/* Password Confirmation Modal (Positioned at TOP so g_kb never covers it!) */}
      {pendingPowerAction && (
        <div
          data-testid="power-password-modal"
          className="absolute inset-0 z-20 bg-black/75 backdrop-blur-[2px] flex items-start justify-center pt-3 px-4"
        >
          <div className="w-full max-w-[520px] rounded-[16px] lv-card border-[#EF233C]/65 p-4 space-y-2.5 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#EF233C] shrink-0" />
                <h3 className="text-[14px] font-semibold lv-text">
                  Konfirmasi: {POWER_ACTION_LABELS[pendingPowerAction]}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Tutup dialog password"
                onClick={onCancelPowerModal}
                className="w-7 h-7 rounded-[8px] lv-tile flex items-center justify-center"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="password"
                data-testid="input-sys-pwd"
                value={sysPwdInput}
                maxLength={SYS_PWD_MAX_LEN}
                disabled={sysPwdLockedSec > 0}
                placeholder={
                  sysPwdLockedSec > 0
                    ? `Terkunci (${sysPwdLockedSec} detik)...`
                    : 'Masukkan password keamanan...'
                }
                aria-label="Password Keamanan Sistem"
                onFocus={() => onFocusTextarea('g_ta_sys_pwd')}
                onClick={() => onFocusTextarea('g_ta_sys_pwd')}
                onChange={(e) => onSysPwdChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onConfirmPowerPassword();
                  if (e.key === 'Escape') onCancelPowerModal();
                }}
                className={`flex-1 h-[40px] rounded-[10px] lv-input border px-3 text-xs font-mono focus:outline-none disabled:opacity-50 ${
                  activeTextarea === 'g_ta_sys_pwd'
                    ? 'border-[#EF233C] ring-1 ring-[#EF233C]/40'
                    : ''
                }`}
              />
              <button
                type="button"
                data-testid="btn-confirm-sys-pwd"
                disabled={sysPwdLockedSec > 0}
                onClick={onConfirmPowerPassword}
                className="h-[40px] px-4 rounded-[10px] bg-gradient-to-r from-[#EF233C] to-[#CC1930] hover:from-[#F6324B] disabled:opacity-40 text-xs font-semibold text-white whitespace-nowrap shrink-0"
              >
                {sysPwdLockedSec > 0 ? `Tunggu ${sysPwdLockedSec}s` : 'Eksekusi'}
              </button>
            </div>

            <div
              data-testid="sys-pwd-feedback"
              className={`text-[11px] font-mono ${
                sysPwdLockedSec > 0 || sysPwdFeedback.includes('salah') || sysPwdFeedback.includes('Salah')
                  ? 'text-[#EF233C]'
                  : 'lv-subtext'
              }`}
            >
              {sysPwdLockedSec > 0
                ? `Password salah 3x! Harap tunggu ${sysPwdLockedSec} detik sebelum mencoba lagi.`
                : sysPwdFeedback || 'Ketik password menggunakan keyboard LVGL lalu klik Eksekusi.'}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
