import React, { useState } from 'react';
import { Camera, Check, Clock, Moon, Package, ScanFace, Send, Trash2, UserCheck } from 'lucide-react';
import {
  ActiveTextareaId,
  CalendarSource,
  CalendarViewMode,
  CameraStreamMode,
  countCapturedAngles,
  EnrollStatusTone,
  evaluateFaceDistance,
  FACE_NAME_MAX_LEN,
  FaceCaptureAngle,
  FaceExpression,
  formatElapsedClock,
  formatSleepDuration,
  getSleepQualityLabel,
  LvglPageIndex,
  SmartHomeDimmers,
  SystemPowerAction,
  TelemetryState,
  ThemeMode,
  VoiceProfile,
} from '../lvgl/simulatorEngine';
import { Slam3DCanvas } from './Slam3DCanvas';
import { OrbbecStreamCanvas } from './OrbbecStreamCanvas';
import { RadialGauge } from './RadialGauge';
import { CalendarSchedulePage, SystemAndTasksPage } from './LvglSystemAndCalendarPages';
import { LvglSettingsPage } from './LvglSettingsPage';
import { LvglInventoryPanel } from './LvglInventoryPanel';
import { LvglPowerAndSystemPage } from './LvglPowerAndSystemPage';

export interface LvglPagesProps {
  pageIndex: LvglPageIndex;
  telemetry: TelemetryState;
  activeTextarea: ActiveTextareaId;
  // Page 1
  onToggleSleepWatch: () => void;
  // Page 2 (Camera Stream & YOLO + Snapshot + Telegram)
  cameraFlashNonce: number;
  telegramFeedback: string;
  onCameraModeChange: (mode: CameraStreamMode) => void;
  onTakeCameraPhoto: () => void;
  onSendPhotoTelegram: () => void;
  // Page 3 (Face Enrollment + Warehouse Inventory)
  faceNameInput: string;
  onFaceNameChange: (val: string) => void;
  faceStatusText: string;
  faceStatusTone: EnrollStatusTone;
  pendingEnroll: boolean;
  onCaptureAngle: (angle: FaceCaptureAngle) => void;
  onSubmitFaceEnroll: () => void;
  onSelectSubject: (name: string) => void;
  onRemoveFace: (name: string) => void;
  invNameInput: string;
  onInvNameChange: (val: string) => void;
  invLocInput: string;
  onInvLocChange: (val: string) => void;
  invStockInput: number;
  onInvStockInputChange: (val: number) => void;
  invPhotoCaptured: boolean;
  invStatusText: string;
  onCaptureInvPhoto: () => void;
  onSaveInvItem: () => void;
  onAdjustInvStock: (id: string, delta: number) => void;
  onRemoveInvItem: (id: string) => void;
  // Page 4 (To-Do Tasks + Home Assistant)
  customTaskInput: string;
  onCustomTaskChange: (val: string) => void;
  onAddCustomTask: () => void;
  onToggleTodoTask: (id: string) => void;
  onDispatchAction: (code: string) => void;
  onToggleHaDevice: (deviceId: string) => void;
  onHaDimmerChange: (key: keyof SmartHomeDimmers, pct: number) => void;
  onApplyHaScene: (scene: 'sleep_mode' | 'all_lights_off' | 'toggle_gas_test') => void;
  // Page 5 (Calendar & Google Calendar)
  calTitleInput: string;
  onCalTitleChange: (val: string) => void;
  onCalendarSourceChange: (src: CalendarSource) => void;
  onCalendarViewChange: (mode: CalendarViewMode) => void;
  onSyncGoogleCalendar: () => void;
  onAddCalendarEvent: () => void;
  // Page 6 (Power BMS + Moved Systemd/RAM/Thermal)
  onToggleHandSim: () => void;
  // Page 7 (4-Tab Settings + Dark/Bright Theme + Service Kill Switches + Password Power Controls)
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
  settingsStatusText: string;
  onThemeModeChange: (mode: ThemeMode) => void;
  onSpeakerVolChange: (vol: number) => void;
  onVoiceProfileChange: (profile: VoiceProfile) => void;
  onMicThresholdChange: (thr: number) => void;
  onNoiseMultChange: (mult: number) => void;
  onLcd7BrightChange: (pct: number) => void;
  onFace5BrightChange: (pct: number) => void;
  onFaceDefaultChange: (face: FaceExpression) => void;
  onDdsmMaxRpmChange: (rpm: number) => void;
  onLidarBrakeCmChange: (cm: number) => void;
  onToggleService: (serviceName: string) => void;
  onToggleAllSystems: (enable: boolean) => void;
  pendingPowerAction: SystemPowerAction | null;
  sysPwdInput: string;
  onSysPwdChange: (val: string) => void;
  sysPwdFeedback: string;
  sysPwdLockedSec: number;
  onRequestPowerAction: (action: SystemPowerAction) => void;
  onConfirmPowerPassword: () => void;
  onCancelPowerModal: () => void;
  onSubmitOwnerProfile: () => void;
  onSubmitWifiCreds: () => void;
  // Shared keyboard hooks
  onFocusTextarea: (id: Exclude<ActiveTextareaId, null>) => void;
  onKeyboardReady: () => void;
  onKeyboardCancel: () => void;
}

export const LvglPages: React.FC<LvglPagesProps> = ({
  pageIndex,
  telemetry,
  activeTextarea,
  onToggleSleepWatch,
  cameraFlashNonce,
  telegramFeedback,
  onCameraModeChange,
  onTakeCameraPhoto,
  onSendPhotoTelegram,
  faceNameInput,
  onFaceNameChange,
  faceStatusText,
  faceStatusTone,
  pendingEnroll,
  onCaptureAngle,
  onSubmitFaceEnroll,
  onSelectSubject,
  onRemoveFace,
  invNameInput,
  onInvNameChange,
  invLocInput,
  onInvLocChange,
  invStockInput,
  onInvStockInputChange,
  invPhotoCaptured,
  invStatusText,
  onCaptureInvPhoto,
  onSaveInvItem,
  onAdjustInvStock,
  onRemoveInvItem,
  customTaskInput,
  onCustomTaskChange,
  onAddCustomTask,
  onToggleTodoTask,
  onDispatchAction,
  onToggleHaDevice,
  onHaDimmerChange,
  onApplyHaScene,
  calTitleInput,
  onCalTitleChange,
  onCalendarSourceChange,
  onCalendarViewChange,
  onSyncGoogleCalendar,
  onAddCalendarEvent,
  onToggleHandSim,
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
  settingsStatusText,
  onThemeModeChange,
  onSpeakerVolChange,
  onVoiceProfileChange,
  onMicThresholdChange,
  onNoiseMultChange,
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
  onSubmitOwnerProfile,
  onSubmitWifiCreds,
  onFocusTextarea,
  onKeyboardReady,
  onKeyboardCancel,
}) => {
  const [page3Tab, setPage3Tab] = useState<'face' | 'inventory'>('face');
  const avgRpm = Math.round((Math.abs(telemetry.rpm_l) + Math.abs(telemetry.rpm_r)) / 2);

  // Strict crimson + monochrome palette (no green on face status)
  const statusColorClass =
    faceStatusTone === 'error'
      ? 'text-[#EF233C]'
      : faceStatusTone === 'success'
      ? 'text-[#EF233C]'
      : faceStatusTone === 'pending'
      ? 'lv-subtext'
      : 'lv-muted';

  // ==================== PAGE 0: FUTURISTIC 3D SLAM COCKPIT OVERVIEW ====================
  if (pageIndex === 0) {
    const services = [
      { name: 'Vision', on: telemetry.svc_vis },
      { name: 'Ear', on: telemetry.svc_ear },
      { name: 'Wake', on: telemetry.svc_wake },
      { name: 'TTS', on: telemetry.svc_tts },
      { name: 'Face', on: telemetry.svc_face },
      { name: 'Fusion', on: telemetry.svc_fus },
    ];

    return (
      <div className="w-[720px] h-[408px] flex gap-[10px]" data-testid="lvgl-page-0">
        {/* Col 1: Dynamic 3D Perspective SLAM + Speed Gauge (286x408) */}
        <section className="w-[286px] h-[408px] rounded-[16px] lv-card p-[10px] flex flex-col justify-between shrink-0">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[13px] font-semibold lv-text leading-tight">
                3D SLAM Autopilot
              </div>
              <div className="text-[10px] font-mono lv-muted tabular-nums">
                HB 80ms · IMU {telemetry.imu_r.toFixed(1)}°
              </div>
            </div>
            <span className="text-[10px] font-mono text-[#EF233C] font-semibold">
              {telemetry.motion_ok ? 'ACTIVE' : 'HOLD'}
            </span>
          </div>

          <Slam3DCanvas
            f_m={telemetry.f_m}
            l_m={telemetry.l_m}
            r_m={telemetry.r_m}
            b_m={telemetry.b_m}
            speed_ms={telemetry.speed_ms}
            imu_r={telemetry.imu_r}
            motion_ok={telemetry.motion_ok}
          />

          <div className="flex items-center gap-2.5 rounded-[12px] lv-sub p-2">
            <RadialGauge
              value={telemetry.speed_ms}
              max={1.2}
              displayValue={telemetry.speed_ms.toFixed(2)}
              unit="m/s"
              label={`${avgRpm} rpm`}
              size={92}
              accent="crimson"
            />
            <div className="flex-1 grid grid-cols-2 gap-x-2 gap-y-2 font-mono text-[11px] tabular-nums">
              <div>
                <div className="text-[9px] lv-muted">FRONT</div>
                <div className={telemetry.f_m < 0.6 ? 'text-[#EF233C] font-bold' : 'lv-text font-semibold'}>
                  {telemetry.f_m.toFixed(2)}m
                </div>
              </div>
              <div>
                <div className="text-[9px] lv-muted">BACK</div>
                <div className="lv-text font-semibold">{telemetry.b_m.toFixed(2)}m</div>
              </div>
              <div>
                <div className="text-[9px] lv-muted">LEFT</div>
                <div className="lv-text font-semibold">{telemetry.l_m.toFixed(2)}m</div>
              </div>
              <div>
                <div className="text-[9px] lv-muted">RIGHT</div>
                <div className="lv-text font-semibold">{telemetry.r_m.toFixed(2)}m</div>
              </div>
            </div>
          </div>
        </section>

        {/* Col 2: Aktivitas Sekarang + Jetson Services Bento (234x408) */}
        <div className="w-[234px] h-[408px] flex flex-col gap-[10px] shrink-0">
          <section className="h-[144px] rounded-[16px] lv-card p-[11px] flex flex-col justify-between">
            <div>
              <div className="text-[10px] font-mono lv-muted tracking-wider">
                AKTIVITAS SEKARANG
              </div>
              <div className="text-[14px] font-semibold lv-text mt-2 leading-snug line-clamp-2">
                {telemetry.cur_task}
              </div>
            </div>
            <div className="pt-2 border-t lv-divider text-[11px] text-[#EF233C] font-medium truncate">
              Next: {telemetry.nxt_task}
            </div>
          </section>

          <section className="flex-1 rounded-[16px] lv-card p-[11px] flex flex-col">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[12px] font-semibold lv-text">Fungsi Sistem</span>
              <span className="text-[10px] font-mono lv-muted tabular-nums">
                Avail {telemetry.ram_avail.toFixed(1)}G
              </span>
            </div>

            <div className="grid grid-cols-2 gap-[8px] flex-1">
              {services.map((svc) => (
                <div
                  key={svc.name}
                  className="rounded-[11px] lv-sub p-2 flex flex-col justify-between"
                >
                  <span className="text-[11px] font-medium lv-text">{svc.name}</span>
                  <span
                    className={`text-[10px] font-mono font-semibold self-end ${
                      svc.on ? 'text-[#EF233C]' : 'lv-muted'
                    }`}
                  >
                    {svc.on ? 'ACTIVE' : 'OFF'}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Col 3: Futuristic Radial BMS Gauge + 60GHz Vital Gauge (180x408) */}
        <div className="w-[180px] h-[408px] flex flex-col gap-[10px] shrink-0">
          <section className="h-[200px] rounded-[16px] lv-card p-[11px] flex flex-col items-center justify-between">
            <div className="w-full flex items-center justify-between text-[10px] font-mono lv-muted">
              <span>DALY BMS 8S</span>
              <span>{telemetry.pack_v.toFixed(1)}V</span>
            </div>
            <RadialGauge
              value={telemetry.soc}
              max={100}
              displayValue={`${Math.round(telemetry.soc)}%`}
              unit={`${Math.round(Math.abs(telemetry.pwr_w))}W`}
              label="LiFePO4"
              size={112}
              accent="white"
            />
            <div className="w-full text-center text-[11px] font-mono lv-subtext tabular-nums">
              Hari ini {Math.round(telemetry.today_wh)} Wh
            </div>
          </section>

          <section className="flex-1 rounded-[16px] lv-card p-[11px] flex flex-col items-center justify-between">
            <div className="w-full flex items-center justify-between text-[10px] font-mono lv-muted">
              <span>60GHz VITAL</span>
              <span>{telemetry.body_c.toFixed(1)}°C</span>
            </div>
            <RadialGauge
              value={telemetry.bpm}
              min={40}
              max={140}
              displayValue={`${telemetry.bpm}`}
              unit="BPM"
              label={`Napas ${telemetry.breath_rpm}`}
              size={108}
              accent="crimson"
            />
            <div className="w-full text-center text-[11px] lv-text font-medium truncate">
              {telemetry.subject}
            </div>
          </section>
        </div>
      </div>
    );
  }

  // ==================== PAGE 1: 60GHz VITALS, QUALITY SLEEP TIMELINE & THERMAL ====================
  if (pageIndex === 1) {
    const qualityLabel = getSleepQualityLabel(telemetry.sleep_score);
    const totalSleepFormatted = formatSleepDuration(telemetry.sleep_duration_min);
    const watchClockFormatted = formatElapsedClock(telemetry.sleep_watch_elapsed_sec);

    return (
      <div className="w-[720px] h-[408px] flex gap-[10px] overflow-hidden" data-testid="lvgl-page-1">
        <section className="w-[438px] h-[408px] rounded-[16px] lv-card p-[11px] flex flex-col justify-between shrink-0 min-h-0">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-semibold lv-text leading-tight whitespace-nowrap">
                SEN0623 60GHz · Quality Sleep
              </h2>
              <div className="text-[11px] lv-subtext mt-0.5">
                Subjek: <span className="lv-text font-semibold">{telemetry.subject}</span>
                <span className="mx-1.5 lv-muted">·</span>
                <span className="font-mono text-[#EF233C] font-semibold">{qualityLabel}</span>
              </div>
            </div>
            <button
              type="button"
              data-testid="btn-watch-sleep"
              onClick={onToggleSleepWatch}
              className={`h-[34px] px-3 rounded-[10px] text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors ${
                telemetry.sleep_watch_on
                  ? 'bg-gradient-to-r from-[#EF233C] to-[#CC1930] text-white'
                  : 'lv-tile'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>{telemetry.sleep_watch_on ? 'Watch Sleep: ON' : 'Watch Sleep: OFF'}</span>
            </button>
          </div>

          {/* 3 Radial Vitals Gauges */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-[12px] lv-sub p-1.5 flex flex-col items-center justify-center">
              <RadialGauge
                value={telemetry.bpm}
                min={40}
                max={140}
                displayValue={`${telemetry.bpm}`}
                unit="BPM"
                label="Jantung"
                size={90}
                accent="crimson"
              />
            </div>
            <div className="rounded-[12px] lv-sub p-1.5 flex flex-col items-center justify-center">
              <RadialGauge
                value={telemetry.breath_rpm}
                min={6}
                max={32}
                displayValue={`${telemetry.breath_rpm}`}
                unit="RPM"
                label="Napas"
                size={90}
                accent="white"
              />
            </div>
            <div className="rounded-[12px] lv-sub p-1.5 flex flex-col items-center justify-center">
              <RadialGauge
                value={telemetry.sleep_score}
                max={100}
                displayValue={`${telemetry.sleep_score}`}
                unit="/100"
                label="Quality"
                size={90}
                accent="crimson"
              />
            </div>
          </div>

          {/* Quality Sleep Breakdown + Hours + Live Watch Sleep Elapsed Duration */}
          <div
            data-testid="sleep-quality-card"
            className="rounded-[12px] lv-sub p-2.5 flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold lv-text">
                <Clock className="w-3.5 h-3.5 text-[#EF233C]" />
                <span>
                  Jam Tidur: {telemetry.sleep_start_time} – {telemetry.sleep_end_time}
                </span>
              </div>
              <span
                data-testid="sleep-total-duration"
                className="text-[11px] font-mono font-bold text-[#EF233C] tabular-nums"
              >
                Total {totalSleepFormatted}
              </span>
            </div>

            {/* Live Watch Sleep Banner (highlighted when Watch Sleep is ON!) */}
            <div
              data-testid="sleep-watch-duration"
              className={`rounded-[8px] border px-2.5 py-1.5 flex items-center justify-between text-[10px] font-mono tabular-nums ${
                telemetry.sleep_watch_on
                  ? 'bg-[#EF233C]/16 border-[#EF233C] lv-text'
                  : 'lv-card lv-muted'
              }`}
            >
              <span>
                {telemetry.sleep_watch_on
                  ? `WATCH SLEEP AKTIF · Sudah Tidur: ${totalSleepFormatted}`
                  : `Riwayat Tidur: ${totalSleepFormatted} · Klik Watch Sleep untuk pantau`}
              </span>
              <span className={telemetry.sleep_watch_on ? 'text-[#EF233C] font-bold' : 'lv-muted'}>
                {telemetry.sleep_watch_on ? `LIVE ${watchClockFormatted}` : 'STANDBY'}
              </span>
            </div>

            {/* Hourly Sleep Quality Stage Chart (22:00 - 05:00) */}
            <div className="space-y-1">
              <div className="grid grid-cols-8 gap-1.5 items-end h-[54px] pt-1">
                {telemetry.sleep_stages.map((seg) => {
                  const barColor =
                    seg.stage === 'deep'
                      ? 'bg-[#EF233C]'
                      : seg.stage === 'rem'
                      ? 'bg-[#FF6B7F]'
                      : seg.stage === 'light'
                      ? 'bg-[var(--lv-text-sub)]'
                      : 'bg-[var(--lv-track)]';
                  return (
                    <div
                      key={seg.hour}
                      className="h-full flex flex-col items-center justify-end gap-1"
                    >
                      <div className="w-full flex-1 flex items-end">
                        <div
                          style={{ height: `${seg.pct}%` }}
                          className={`w-full rounded-t-[3px] ${barColor}`}
                          title={`${seg.hour} · ${seg.stage.toUpperCase()}`}
                        />
                      </div>
                      <span className="text-[8px] font-mono lv-muted tabular-nums">
                        {seg.hour.slice(0, 2)}h
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between text-[9px] font-mono lv-muted pt-0.5 border-t lv-divider tabular-nums">
                <span>Deep {formatSleepDuration(telemetry.sleep_deep_min)}</span>
                <span>REM {formatSleepDuration(telemetry.sleep_rem_min)}</span>
                <span>Light {formatSleepDuration(telemetry.sleep_light_min)}</span>
                <span>Awake {telemetry.sleep_awake_min}m</span>
              </div>
            </div>
          </div>
        </section>

        <section className="w-[272px] h-[408px] rounded-[16px] lv-card p-[12px] flex flex-col justify-between shrink-0">
          <div>
            <h2 className="text-[16px] font-semibold lv-text">Thermal IR 80x62</h2>
            <div className="text-[13px] font-mono text-[#EF233C] font-semibold mt-0.5 tabular-nums">
              Suhu Tubuh: {telemetry.body_c.toFixed(1)} °C
            </div>
          </div>

          <div className="h-[272px] rounded-[12px] bg-[#0A0B0F] border border-white/[0.08] p-3 flex flex-col items-center justify-center relative overflow-hidden">
            <svg viewBox="0 0 220 200" className="w-full h-full" aria-hidden="true">
              <defs>
                <radialGradient id="thermalHead" cx="50%" cy="42%" r="42%">
                  <stop offset="0%" stopColor="#EF233C" stopOpacity="0.92" />
                  <stop offset="50%" stopColor="#991B1B" stopOpacity="0.48" />
                  <stop offset="100%" stopColor="#0A0B0F" stopOpacity="0" />
                </radialGradient>
              </defs>
              {[25, 50, 75, 100, 125, 150, 175].map((x) => (
                <line key={x} x1={x} y1="0" x2={x} y2="200" stroke="#1E2028" strokeWidth="1" />
              ))}
              {[33, 66, 100, 133, 166].map((y) => (
                <line key={y} x1="0" y1={y} x2="220" y2={y} stroke="#1E2028" strokeWidth="1" />
              ))}
              <ellipse cx="110" cy="84" rx="52" ry="58" fill="url(#thermalHead)" />
              <ellipse cx="110" cy="164" rx="74" ry="38" fill="url(#thermalHead)" opacity="0.65" />
              <rect
                x="62"
                y="28"
                width="96"
                height="112"
                rx="8"
                fill="none"
                stroke="#EF233C"
                strokeWidth="1.2"
                strokeDasharray="4 4"
              />
            </svg>
            <div className="absolute bottom-2 inset-x-3 flex items-center justify-between text-[10px] font-mono text-[#A1A1AA]">
              <span>MI0802 80×62</span>
              <span>MAX {telemetry.body_c.toFixed(1)}°C</span>
            </div>
          </div>

          <div className="text-[11px] font-mono lv-muted">
            Ruang {telemetry.room_c.toFixed(1)}°C · Emisivitas 0.98
          </div>
        </section>
      </div>
    );
  }

  // ==================== PAGE 2: ORBBEC LIVE VIDEO STREAM + YOLO + SNAPSHOT & TELEGRAM ====================
  if (pageIndex === 2) {
    return (
      <div className="w-[720px] h-[408px] flex gap-[10px] overflow-hidden" data-testid="lvgl-page-2">
        <section className="w-[458px] h-[408px] rounded-[16px] lv-card p-[11px] flex flex-col justify-between shrink-0 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <h2 className="text-[14px] font-semibold lv-text leading-tight truncate">
                Orbbec Live Stream &amp; YOLO
              </h2>
              <div className="text-[10px] font-mono lv-muted truncate">
                http://192.168.1.10:5000/{telemetry.camera_mode === 'yolo' ? 'yolo_feed' : 'video_feed'}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0" role="tablist" aria-label="Mode Stream Kamera">
              {(
                [
                  { id: 'yolo', label: 'YOLO' },
                  { id: 'raw', label: 'Kamera' },
                  { id: 'depth', label: 'Depth' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={telemetry.camera_mode === m.id}
                  onClick={() => onCameraModeChange(m.id)}
                  className={`px-2.5 py-1 rounded-[7px] text-[11px] font-semibold transition-colors ${
                    telemetry.camera_mode === m.id
                      ? 'bg-[#EF233C] text-white'
                      : 'lv-tile'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <OrbbecStreamCanvas
            mode={telemetry.camera_mode}
            detections={telemetry.yolo_detections}
            fps={telemetry.camera_fps}
            flashNonce={cameraFlashNonce}
          />

          <div className="flex items-center justify-between text-[11px] font-mono lv-subtext min-w-0 gap-2">
            <span className="shrink-0">Objek terdeteksi: {telemetry.yolo_detections.length}</span>
            <span className="lv-muted truncate">
              {telemetry.yolo_detections.map((d) => d.label).join(' · ')}
            </span>
          </div>
        </section>

        <section className="w-[252px] h-[408px] rounded-[16px] lv-card p-[12px] flex flex-col justify-between shrink-0 min-w-0 overflow-hidden">
          <div>
            <h2 className="text-[15px] font-semibold lv-text">Foto &amp; Telegram</h2>
            <p className="text-[11px] lv-muted mt-1 leading-relaxed">
              Ambil foto langsung dari stream Orbbec atau kirim tangkapan beserta overlay YOLO ke Telegram Anda.
            </p>
          </div>

          <div className="rounded-[12px] lv-sub p-2.5 space-y-1.5">
            <div className="text-[10px] font-mono lv-muted">DETEKSI YOLO AKTIF</div>
            {telemetry.yolo_detections.map((det) => (
              <div
                key={det.label}
                className="flex items-center justify-between text-[11px] font-mono tabular-nums"
              >
                <span className="lv-text">{det.label}</span>
                <span className="text-[#EF233C]">
                  {Math.round(det.conf * 100)}% · {det.dist_m.toFixed(2)}m
                </span>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <div
              data-testid="camera-feedback-text"
              className="rounded-[10px] lv-sub px-2.5 py-2 text-[11px] lv-subtext space-y-0.5"
            >
              <div className="truncate">{telegramFeedback}</div>
              <div className="text-[10px] font-mono lv-muted tabular-nums">
                Foto: {telemetry.captured_photos} · Terkirim Telegram: {telemetry.telegram_sent_count}
              </div>
            </div>

            <button
              type="button"
              onClick={onTakeCameraPhoto}
              className="w-full h-[44px] rounded-[11px] lv-tile text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Camera className="w-4 h-4 text-[#EF233C]" />
              <span>Ambil Foto</span>
            </button>

            <button
              type="button"
              onClick={onSendPhotoTelegram}
              className="w-full h-[46px] rounded-[11px] bg-gradient-to-r from-[#EF233C] to-[#CC1930] hover:from-[#F6324B] text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Send className="w-4 h-4" />
              <span>Kirim ke Telegram</span>
            </button>
          </div>
        </section>
      </div>
    );
  }

  // ==================== PAGE 3: DAFTAR WAJAH + WAREHOUSE INVENTORY & STORAGE ====================
  if (pageIndex === 3) {
    const distInfo = evaluateFaceDistance(telemetry.face_dist_m);
    const angleCount = countCapturedAngles(telemetry.face_angles);

    // Strict Crimson + Monochrome (NO green on face distance notification)
    const distBannerClass =
      distInfo.status === 'ideal'
        ? 'border-[#EF233C]/50 lv-sub text-[#EF233C]'
        : 'border-[#EF233C] bg-[#EF233C]/16 text-[#EF233C]';

    const angles: { id: FaceCaptureAngle; label: string }[] = [
      { id: 'left', label: 'Ambil Kiri' },
      { id: 'front', label: 'Ambil Depan' },
      { id: 'right', label: 'Ambil Kanan' },
    ];

    return (
      <div className="w-[720px] h-[408px] flex flex-col gap-2 overflow-hidden" data-testid="lvgl-page-3">
        {/* 2-Tab Sub-Navigation Bar: Daftar Wajah | Inventory & Penyimpanan */}
        <div className="h-[38px] rounded-[12px] lv-card px-2 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-1" role="tablist" aria-label="Tab Wajah dan Inventory">
            <button
              type="button"
              role="tab"
              data-testid="tab-face-enroll"
              aria-selected={page3Tab === 'face'}
              onClick={() => setPage3Tab('face')}
              className={`px-3 py-1 rounded-[8px] text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                page3Tab === 'face'
                  ? 'bg-gradient-to-r from-[#EF233C] to-[#D91B33] text-white'
                  : 'lv-muted hover:opacity-80'
              }`}
            >
              <ScanFace className="w-3.5 h-3.5" />
              <span>Daftar Wajah Baru</span>
            </button>
            <button
              type="button"
              role="tab"
              data-testid="tab-face-inventory"
              aria-selected={page3Tab === 'inventory'}
              onClick={() => setPage3Tab('inventory')}
              className={`px-3 py-1 rounded-[8px] text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                page3Tab === 'inventory'
                  ? 'bg-gradient-to-r from-[#EF233C] to-[#D91B33] text-white'
                  : 'lv-muted hover:opacity-80'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>Inventory &amp; Penyimpanan</span>
            </button>
          </div>

          <span className="text-[10px] font-mono lv-muted pr-1">
            {page3Tab === 'face'
              ? `Vision :5000 · ${telemetry.enrolled_faces.length} wajah`
              : `Gudang · ${telemetry.inventory_items.length} jenis barang`}
          </span>
        </div>

        {/* SUB-TAB 1: Dedicated Face Enrollment */}
        {page3Tab === 'face' && (
          <div className="flex-1 flex gap-[10px] min-h-0 overflow-hidden">
            {/* Left: Daftar Wajah Baru Input (TOP clear of g_kb) + 3-Angle Capture */}
            <div className="w-[374px] flex flex-col gap-[8px] shrink-0 min-h-0">
              <section className="rounded-[15px] lv-card p-2.5 flex flex-col gap-1.5 shrink-0">
                <div className="flex items-center justify-between">
                  <h2 className="text-[11px] font-semibold tracking-wide lv-subtext">
                    DAFTAR WAJAH PENGGUNA BARU
                  </h2>
                  <span className="text-[10px] font-mono tabular-nums lv-muted">
                    {faceNameInput.length}/{FACE_NAME_MAX_LEN}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <label htmlFor="lvgl-ta-face-name" className="sr-only">
                      Nama pengguna wajah baru
                    </label>
                    <input
                      id="lvgl-ta-face-name"
                      type="text"
                      value={faceNameInput}
                      maxLength={FACE_NAME_MAX_LEN}
                      placeholder="Ketik nama (mis. Opa)"
                      onFocus={() => onFocusTextarea('g_ta_face_name')}
                      onClick={() => onFocusTextarea('g_ta_face_name')}
                      onChange={(e) => onFaceNameChange(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          onKeyboardReady();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          onKeyboardCancel();
                        }
                      }}
                      className={`w-full h-[36px] px-3 rounded-[9px] lv-input text-xs border transition-colors focus:outline-none ${
                        activeTextarea === 'g_ta_face_name' ? 'border-[#EF233C]' : ''
                      }`}
                    />
                    {activeTextarea === 'g_ta_face_name' && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-[2px] h-4 bg-[#EF233C] lvgl-cursor"
                      />
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={pendingEnroll}
                    onClick={onSubmitFaceEnroll}
                    className="w-[84px] h-[36px] rounded-[9px] bg-gradient-to-r from-[#EF233C] to-[#CC1930] hover:from-[#F6324B] disabled:opacity-60 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    {pendingEnroll ? 'Proses...' : 'Simpan'}
                  </button>
                </div>

                <p data-testid="face-enroll-status" className={`text-[10px] truncate ${statusColorClass}`}>
                  {faceStatusText}
                </p>
              </section>

              <section className="flex-1 min-h-0 rounded-[15px] lv-card p-2.5 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <h3 className="text-[12px] font-semibold lv-text">Ambil 3 Sudut Wajah</h3>
                  <span
                    data-testid="face-angles-progress"
                    className="text-[11px] font-mono text-[#EF233C] tabular-nums font-semibold"
                  >
                    {angleCount}/3 sudut
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 my-1">
                  {angles.map((a) => {
                    const done = telemetry.face_angles[a.id];
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => onCaptureAngle(a.id)}
                        className={`h-[64px] rounded-[10px] border flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
                          done
                            ? 'bg-[#EF233C]/16 border-[#EF233C] lv-text'
                            : 'lv-sub hover:border-[#EF233C]/45'
                        }`}
                      >
                        {done ? (
                          <Check className="w-4 h-4 text-[#EF233C]" />
                        ) : (
                          <Camera className="w-4 h-4 lv-muted" />
                        )}
                        <span>{a.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div
                  data-testid="face-distance-guidance"
                  className={`rounded-[10px] border px-2.5 py-2 ${distBannerClass}`}
                >
                  <div className="text-[11px] font-mono font-semibold tabular-nums">
                    Jarak Wajah: {distInfo.label}
                  </div>
                  <div className="text-[10px] lv-subtext mt-0.5 leading-snug">
                    {distInfo.instruction}
                  </div>
                </div>
              </section>
            </div>

            {/* Right: Kamera Q Reticle + Enrolled Faces Roster */}
            <div className="flex-1 flex flex-col gap-[8px] min-w-0 min-h-0">
              <section className="h-[156px] rounded-[15px] lv-card p-2.5 flex items-center gap-3 shrink-0">
                <div className="relative w-[122px] h-[128px] rounded-[10px] bg-[#08090C] border border-white/[0.1] shrink-0 flex items-center justify-center overflow-hidden">
                  <svg viewBox="0 0 120 120" className="w-full h-full" aria-hidden="true">
                    <line x1="60" y1="8" x2="60" y2="112" stroke="#1E2028" strokeWidth="1" />
                    <line x1="8" y1="60" x2="112" y2="60" stroke="#1E2028" strokeWidth="1" />
                    <path
                      d="M22 36 V22 H36 M84 22 H98 V36 M98 84 V98 H84 M36 98 H22 V84"
                      fill="none"
                      stroke="#EF233C"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                    <circle
                      cx="60"
                      cy="48"
                      r={distInfo.status === 'too_close' ? 23 : distInfo.status === 'too_far' ? 12 : 17}
                      fill="none"
                      stroke="#E4E4E7"
                      strokeWidth="1.6"
                    />
                    <path
                      d="M34 96 C36 76, 46 70, 60 70 C74 70, 84 76, 86 96"
                      fill="none"
                      stroke="#8E929C"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>

                <div className="flex-1 min-w-0 h-full flex flex-col justify-between py-0.5">
                  <div>
                    <div className="text-[10px] font-mono lv-muted">KAMERA Q · PORT 5000</div>
                    <div className="text-xs font-semibold lv-text mt-0.5 truncate">
                      Subjek: {telemetry.subject}
                    </div>
                    <p className="text-[10px] lv-subtext mt-1 leading-relaxed">
                      Posisikan wajah di tengah bingkai lalu klik Ambil Kiri, Depan, Kanan.
                    </p>
                  </div>
                  <div className="text-[10px] font-mono text-[#EF233C] tabular-nums">
                    Depth: {telemetry.face_dist_m.toFixed(2)} m · Ideal 0.6–1.2 m
                  </div>
                </div>
              </section>

              <section className="flex-1 min-h-0 rounded-[15px] lv-card p-2.5 flex flex-col overflow-hidden">
                <div className="flex items-center justify-between mb-1.5">
                  <h3 className="text-[12px] font-semibold lv-text">
                    Wajah Terdaftar ({telemetry.enrolled_faces.length})
                  </h3>
                  <span className="text-[10px] font-mono lv-muted">Vision /enrolled</span>
                </div>

                <ul
                  data-testid="enrolled-faces-list"
                  className="flex-1 overflow-y-auto divide-y lv-divider pr-1"
                >
                  {telemetry.enrolled_faces.map((f) => {
                    const isSelected = telemetry.subject === f.name;
                    return (
                      <li key={f.name} className="py-1.5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectSubject(f.name)}
                          className="flex items-center gap-2 text-left min-w-0 flex-1"
                        >
                          <UserCheck
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isSelected ? 'text-[#EF233C]' : 'lv-muted'
                            }`}
                          />
                          <span
                            className={`text-xs truncate ${
                              isSelected ? 'lv-text font-semibold' : 'lv-subtext'
                            }`}
                          >
                            {f.name}
                          </span>
                          <span className="text-[10px] font-mono lv-muted tabular-nums">
                            ({f.samples} foto)
                          </span>
                        </button>

                        {telemetry.enrolled_faces.length > 1 && (
                          <button
                            type="button"
                            aria-label={`Hapus wajah ${f.name}`}
                            onClick={() => onRemoveFace(f.name)}
                            className="p-1 rounded-[6px] lv-muted hover:text-[#EF233C] transition-colors shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            </div>
          </div>
        )}

        {/* SUB-TAB 2: Warehouse Inventory & Item Registration with Photo + Location */}
        {page3Tab === 'inventory' && (
          <LvglInventoryPanel
            telemetry={telemetry}
            activeTextarea={activeTextarea}
            invNameInput={invNameInput}
            onInvNameChange={onInvNameChange}
            invLocInput={invLocInput}
            onInvLocChange={onInvLocChange}
            invStockInput={invStockInput}
            onInvStockInputChange={onInvStockInputChange}
            invPhotoCaptured={invPhotoCaptured}
            invStatusText={invStatusText}
            onCaptureInvPhoto={onCaptureInvPhoto}
            onSaveInvItem={onSaveInvItem}
            onAdjustStock={onAdjustInvStock}
            onRemoveInvItem={onRemoveInvItem}
            onFocusTextarea={onFocusTextarea}
            onKeyboardReady={onKeyboardReady}
            onKeyboardCancel={onKeyboardCancel}
          />
        )}
      </div>
    );
  }

  // ==================== PAGE 4: TO-DO LIST & HOME ASSISTANT SMART HOME ====================
  if (pageIndex === 4) {
    return (
      <SystemAndTasksPage
        telemetry={telemetry}
        activeTextarea={activeTextarea}
        customTaskInput={customTaskInput}
        onCustomTaskChange={onCustomTaskChange}
        onAddCustomTask={onAddCustomTask}
        onToggleTodoTask={onToggleTodoTask}
        onDispatchAction={onDispatchAction}
        onToggleHaDevice={onToggleHaDevice}
        onHaDimmerChange={onHaDimmerChange}
        onApplyHaScene={onApplyHaScene}
        onFocusTextarea={onFocusTextarea}
        onKeyboardReady={onKeyboardReady}
        onKeyboardCancel={onKeyboardCancel}
      />
    );
  }

  // ==================== PAGE 5: DEDICATED CALENDAR & GOOGLE CALENDAR ====================
  if (pageIndex === 5) {
    return (
      <CalendarSchedulePage
        telemetry={telemetry}
        activeTextarea={activeTextarea}
        calTitleInput={calTitleInput}
        onCalTitleChange={onCalTitleChange}
        onSourceChange={onCalendarSourceChange}
        onViewChange={onCalendarViewChange}
        onSyncGoogle={onSyncGoogleCalendar}
        onAddEvent={onAddCalendarEvent}
        onFocusTextarea={onFocusTextarea}
        onKeyboardReady={onKeyboardReady}
        onKeyboardCancel={onKeyboardCancel}
      />
    );
  }

  // ==================== PAGE 6: POWER BMS, 3 STEP-DOWNS + MOVED SYSTEMD/RAM & JETSON THERMALS ====================
  if (pageIndex === 6) {
    return (
      <LvglPowerAndSystemPage
        telemetry={telemetry}
        onToggleHandSim={onToggleHandSim}
      />
    );
  }

  // ==================== PAGE 7: 4-TAB SETTINGS + DARK/BRIGHT + PASSWORD POWER CONTROLS ====================
  return (
    <LvglSettingsPage
      telemetry={telemetry}
      activeTextarea={activeTextarea}
      ownerFullInput={ownerFullInput}
      onOwnerFullChange={onOwnerFullChange}
      ownerNickInput={ownerNickInput}
      onOwnerNickChange={onOwnerNickChange}
      tgChatIdInput={tgChatIdInput}
      onTgChatIdChange={onTgChatIdChange}
      wifiSsidInput={wifiSsidInput}
      onWifiSsidChange={onWifiSsidChange}
      wifiPassInput={wifiPassInput}
      onWifiPassChange={onWifiPassChange}
      onSubmitOwnerProfile={onSubmitOwnerProfile}
      onSubmitWifiCreds={onSubmitWifiCreds}
      onThemeModeChange={onThemeModeChange}
      onSpeakerVolChange={onSpeakerVolChange}
      onVoiceProfileChange={onVoiceProfileChange}
      onMicThresholdChange={onMicThresholdChange}
      onNoiseMultChange={onNoiseMultChange}
      onLcd7BrightChange={onLcd7BrightChange}
      onFace5BrightChange={onFace5BrightChange}
      onFaceDefaultChange={onFaceDefaultChange}
      onDdsmMaxRpmChange={onDdsmMaxRpmChange}
      onLidarBrakeCmChange={onLidarBrakeCmChange}
      onToggleService={onToggleService}
      onToggleAllSystems={onToggleAllSystems}
      pendingPowerAction={pendingPowerAction}
      sysPwdInput={sysPwdInput}
      onSysPwdChange={onSysPwdChange}
      sysPwdFeedback={sysPwdFeedback}
      sysPwdLockedSec={sysPwdLockedSec}
      onRequestPowerAction={onRequestPowerAction}
      onConfirmPowerPassword={onConfirmPowerPassword}
      onCancelPowerModal={onCancelPowerModal}
      settingsStatusText={settingsStatusText}
      onFocusTextarea={onFocusTextarea}
      onKeyboardReady={onKeyboardReady}
      onKeyboardCancel={onKeyboardCancel}
    />
  );
};
