import React, { useRef } from 'react';
import {
  Activity,
  CalendarDays,
  Gauge,
  ListTodo,
  ScanFace,
  Settings,
  Video,
  Zap,
} from 'lucide-react';
import {
  ActiveTextareaId,
  CalendarSource,
  CalendarViewMode,
  CameraStreamMode,
  EnrollStatusTone,
  FaceCaptureAngle,
  FaceExpression,
  KeyboardMode,
  LvglPageIndex,
  SmartHomeDimmers,
  SystemPowerAction,
  TelemetryState,
  ThemeMode,
  VoiceProfile,
} from '../lvgl/simulatorEngine';
import { LvglVirtualKeyboard } from './LvglVirtualKeyboard';
import { LvglPages } from './LvglPages';

interface LvglTouchScreenProps {
  activePage: LvglPageIndex;
  onPageChange: (page: LvglPageIndex) => void;
  telemetry: TelemetryState;
  activeTextarea: ActiveTextareaId;
  keyboardVisible: boolean;
  keyboardMode: KeyboardMode;
  onKeyboardModeChange: (mode: KeyboardMode) => void;
  onFocusTextarea: (id: Exclude<ActiveTextareaId, null>) => void;
  onBlurTextarea: () => void;
  onVirtualKeyPress: (key: string) => void;
  onKeyboardReady: () => void;
  onKeyboardCancel: () => void;
  onPointerActivity: (x: number, y: number, pressed: boolean) => void;
  // Page 1
  onToggleSleepWatch: () => void;
  // Page 2
  cameraFlashNonce: number;
  telegramFeedback: string;
  onCameraModeChange: (mode: CameraStreamMode) => void;
  onTakeCameraPhoto: () => void;
  onSendPhotoTelegram: () => void;
  // Page 3 (Face Enrollment + Inventory)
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
  // Page 4 (To-Do + Home Assistant)
  customTaskInput: string;
  onCustomTaskChange: (val: string) => void;
  onAddCustomTask: () => void;
  onToggleTodoTask: (id: string) => void;
  onDispatchAction: (code: string) => void;
  onToggleHaDevice: (deviceId: string) => void;
  onHaDimmerChange: (key: keyof SmartHomeDimmers, pct: number) => void;
  onApplyHaScene: (scene: 'sleep_mode' | 'all_lights_off' | 'toggle_gas_test') => void;
  // Page 5
  calTitleInput: string;
  onCalTitleChange: (val: string) => void;
  onCalendarSourceChange: (src: CalendarSource) => void;
  onCalendarViewChange: (mode: CalendarViewMode) => void;
  onSyncGoogleCalendar: () => void;
  onAddCalendarEvent: () => void;
  // Page 6 (Power + Systemd/RAM)
  onToggleHandSim: () => void;
  // Page 7 (4-Tab Settings + Dark/Bright Theme)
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
}

const NAV_ITEMS: {
  page: LvglPageIndex;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { page: 0, label: 'Halaman 0: 3D SLAM Cockpit', icon: Gauge },
  { page: 1, label: 'Halaman 1: 60GHz Vitals & Quality Sleep', icon: Activity },
  { page: 2, label: 'Halaman 2: Orbbec Stream & YOLO', icon: Video },
  { page: 3, label: 'Halaman 3: Daftar Wajah & Inventory', icon: ScanFace },
  { page: 4, label: 'Halaman 4: To-Do & Home Assistant', icon: ListTodo },
  { page: 5, label: 'Halaman 5: Kalender & Jadwal', icon: CalendarDays },
  { page: 6, label: 'Halaman 6: Power BMS, Step-Down & Systemd', icon: Zap },
  { page: 7, label: 'Halaman 7: Pengaturan Sistem & Tema', icon: Settings },
];

export const LvglTouchScreen: React.FC<LvglTouchScreenProps> = ({
  activePage,
  onPageChange,
  telemetry,
  activeTextarea,
  keyboardVisible,
  keyboardMode,
  onKeyboardModeChange,
  onFocusTextarea,
  onBlurTextarea,
  onVirtualKeyPress,
  onKeyboardReady,
  onKeyboardCancel,
  onPointerActivity,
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
}) => {
  const screenRef = useRef<HTMLDivElement>(null);

  const reportPointer = (e: React.PointerEvent<HTMLDivElement>, pressed: boolean) => {
    const rect = screenRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.max(0, Math.min(800, Math.round(((e.clientX - rect.left) / rect.width) * 800)));
    const y = Math.max(0, Math.min(480, Math.round(((e.clientY - rect.top) / rect.height) * 480)));
    onPointerActivity(x, y, pressed);
  };

  const stateLabel = !telemetry.online
    ? 'JETSON OFFLINE'
    : telemetry.motion_ok
    ? 'BERJALAN AMAN'
    : 'DIAM - REM AKTIF';

  const isBright = telemetry.theme_mode === 'bright';

  const stateBoxClasses =
    !telemetry.online || !telemetry.motion_ok
      ? 'bg-gradient-to-r from-[#EF233C] to-[#CC1930] text-white'
      : isBright
      ? 'bg-[#0F172A] text-white'
      : 'bg-gradient-to-r from-white to-zinc-200 text-[#08080A]';

  return (
    <div className="w-full overflow-x-auto pb-1">
      {/* Anodized Waveshare ESP32-S3-Touch-LCD-7 Hardware Bezel */}
      <div className="mx-auto w-[824px] rounded-[22px] bg-gradient-to-b from-slate-300 to-slate-200 dark:from-[#191B22] dark:to-[#101116] border border-slate-300 dark:border-white/[0.1] p-3 shadow-lg dark:shadow-none">
        <div className="flex items-center justify-between px-1 pb-2 text-xs text-slate-600 dark:text-zinc-400">
          <div className="flex items-center gap-2 font-mono">
            <span>Waveshare ESP32-S3-Touch-LCD-7</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">800 × 480 RGB565</span>
          </div>
          <div className="flex items-center gap-2 font-mono">
            <span>{isBright ? 'Bright Mode' : 'Dark Mode'}</span>
            <span aria-hidden="true">·</span>
            <span>Panel {activePage + 1}/8</span>
          </div>
        </div>

        {/* Exact 800x480 LVGL Framebuffer */}
        <div
          ref={screenRef}
          data-testid="lvgl-screen"
          data-theme-mode={telemetry.theme_mode}
          onPointerMove={(e) => reportPointer(e, e.buttons === 1)}
          onPointerDown={(e) => {
            reportPointer(e, true);
            const target = e.target as HTMLElement;
            if (
              keyboardVisible &&
              !target.closest('[data-testid="lvgl-keyboard"]') &&
              !target.closest('input') &&
              !target.closest('button') &&
              !target.closest('select')
            ) {
              onBlurTextarea();
            }
          }}
          onPointerUp={(e) => reportPointer(e, false)}
          className={`relative w-[800px] h-[480px] rounded-[13px] lv-screen border overflow-hidden select-none transition-colors duration-200 ${
            isBright ? 'lvgl-bright' : 'lvgl-dark'
          }`}
        >
          {/* LEFT NAV RAIL: x=8, y=8, w=56, h=464 */}
          <nav
            aria-label="Navigasi Halaman X-Long Q"
            className="absolute left-[8px] top-[8px] w-[56px] h-[464px] rounded-[18px] lv-card p-[6px] flex flex-col items-center justify-between"
          >
            <div className="w-[40px] h-[34px] rounded-[10px] bg-gradient-to-br from-[#FF3B53] to-[#C8172E] flex items-center justify-center text-white text-[17px] font-bold">
              Q
            </div>

            <div className="flex flex-col gap-[6px]">
              {NAV_ITEMS.map(({ page, label, icon: Icon }) => {
                const isActive = activePage === page;
                return (
                  <button
                    key={page}
                    type="button"
                    aria-label={label}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => {
                      onBlurTextarea();
                      onPageChange(page);
                    }}
                    className={`w-[40px] h-[44px] rounded-[11px] border flex items-center justify-center transition-all ${
                      isActive
                        ? 'bg-gradient-to-br from-[#EF233C] to-[#C4172D] border-[#FF5A6E]/50 text-white'
                        : 'lv-tile lv-muted hover:text-[#EF233C]'
                    }`}
                  >
                    <Icon className="w-[17px] h-[17px]" />
                  </button>
                );
              })}
            </div>
          </nav>

          {/* TOP STATUS BAR: x=72, y=8, w=720, h=48 */}
          <div className="absolute left-[72px] top-[8px] w-[720px] h-[48px] rounded-[16px] lv-card px-3.5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="text-[17px] font-bold tracking-tight lv-text whitespace-nowrap">
                X-Long Q
              </span>

              <div
                data-testid="hdr-state-badge"
                className={`h-[26px] px-3 rounded-[8px] flex items-center justify-center text-[10px] font-bold tracking-wider whitespace-nowrap ${stateBoxClasses}`}
              >
                {stateLabel}
              </div>

              <span className="text-[11px] font-mono lv-subtext tabular-nums whitespace-nowrap ml-1">
                {telemetry.net_type}: {telemetry.net_ssid} ({telemetry.net_rssi}dBm)
              </span>
            </div>

            <div className="flex items-center gap-3 text-[11px] font-mono lv-muted tabular-nums">
              <span>{Math.round(telemetry.soc)}% · {telemetry.ram_avail.toFixed(1)}G</span>
              <span data-testid="hdr-owner-label" className="lv-text font-sans font-medium">
                Hi, {telemetry.owner_nick}
              </span>
            </div>
          </div>

          {/* 8-PAGE CONTAINER: x=72, y=64, w=720, h=408 */}
          <div className="absolute left-[72px] top-[64px] w-[720px] h-[408px] overflow-hidden">
            <LvglPages
              pageIndex={activePage}
              telemetry={telemetry}
              activeTextarea={activeTextarea}
              onToggleSleepWatch={onToggleSleepWatch}
              cameraFlashNonce={cameraFlashNonce}
              telegramFeedback={telegramFeedback}
              onCameraModeChange={onCameraModeChange}
              onTakeCameraPhoto={onTakeCameraPhoto}
              onSendPhotoTelegram={onSendPhotoTelegram}
              faceNameInput={faceNameInput}
              onFaceNameChange={onFaceNameChange}
              faceStatusText={faceStatusText}
              faceStatusTone={faceStatusTone}
              pendingEnroll={pendingEnroll}
              onCaptureAngle={onCaptureAngle}
              onSubmitFaceEnroll={onSubmitFaceEnroll}
              onSelectSubject={onSelectSubject}
              onRemoveFace={onRemoveFace}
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
              onAdjustInvStock={onAdjustInvStock}
              onRemoveInvItem={onRemoveInvItem}
              customTaskInput={customTaskInput}
              onCustomTaskChange={onCustomTaskChange}
              onAddCustomTask={onAddCustomTask}
              onToggleTodoTask={onToggleTodoTask}
              onDispatchAction={onDispatchAction}
              onToggleHaDevice={onToggleHaDevice}
              onHaDimmerChange={onHaDimmerChange}
              onApplyHaScene={onApplyHaScene}
              calTitleInput={calTitleInput}
              onCalTitleChange={onCalTitleChange}
              onCalendarSourceChange={onCalendarSourceChange}
              onCalendarViewChange={onCalendarViewChange}
              onSyncGoogleCalendar={onSyncGoogleCalendar}
              onAddCalendarEvent={onAddCalendarEvent}
              onToggleHandSim={onToggleHandSim}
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
              settingsStatusText={settingsStatusText}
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
              onSubmitOwnerProfile={onSubmitOwnerProfile}
              onSubmitWifiCreds={onSubmitWifiCreds}
              onFocusTextarea={onFocusTextarea}
              onKeyboardReady={onKeyboardReady}
              onKeyboardCancel={onKeyboardCancel}
            />
          </div>

          {/* Global Reusable LVGL Keyboard Overlay on lv_layer_top() */}
          <LvglVirtualKeyboard
            visible={keyboardVisible}
            mode={keyboardMode}
            targetName={activeTextarea ?? 'none'}
            onModeChange={onKeyboardModeChange}
            onKeyPress={onVirtualKeyPress}
            onReady={onKeyboardReady}
            onCancel={onKeyboardCancel}
          />
        </div>
      </div>
    </div>
  );
};
