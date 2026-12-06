import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActiveTextareaId,
  addCalendarEvent,
  addCustomTodoTask,
  addInventoryItem,
  adjustInventoryStock,
  applySmartHomeScene,
  applyVirtualKey,
  CAL_TITLE_MAX_LEN,
  CalendarSource,
  CalendarViewMode,
  CameraStreamMode,
  captureFaceAngle,
  completeFaceEnrollment,
  createInitialTelemetry,
  CUSTOM_TASK_MAX_LEN,
  dispatchRobotAction,
  EnrollStatusTone,
  evaluateFaceDistance,
  FACE_NAME_MAX_LEN,
  FaceCaptureAngle,
  FaceExpression,
  formatEventTime,
  getPasswordLockRemainingSec,
  INV_LOC_MAX_LEN,
  INV_NAME_MAX_LEN,
  KeyboardMode,
  LvglEventCode,
  LvglEventLogEntry,
  LvglPageIndex,
  OWNER_FULL_MAX_LEN,
  OWNER_NICK_MAX_LEN,
  removeEnrolledFace,
  removeInventoryItem,
  setSmartHomeDimmer,
  SmartHomeDimmers,
  SYS_PWD_MAX_LEN,
  SystemPasswordGuardState,
  SystemPowerAction,
  TelemetryState,
  TG_CHAT_MAX_LEN,
  ThemeMode,
  toggleAllSystemsPower,
  toggleHandSimMode,
  toggleSmartHomeDevice,
  toggleSystemService,
  toggleTodoTaskDone,
  validateEnrollName,
  verifySystemPowerPassword,
  VoiceProfile,
  WIFI_CRED_MAX_LEN,
} from './lvgl/simulatorEngine';
import {
  DEFAULT_FIRMWARE_CONFIG,
  FirmwareConfig,
  generateFullFirmwareCode,
} from './lvgl/firmwareTemplate';
import { LvglTouchScreen } from './components/LvglTouchScreen';
import { HardwareBenchPanel } from './components/HardwareBenchPanel';
import { FirmwareCodeView } from './components/FirmwareCodeView';
import { DriverInspectorView } from './components/DriverInspectorView';

type MainWorkspaceView = 'simulator' | 'firmware' | 'inspector';

export default function App() {
  const [view, setView] = useState<MainWorkspaceView>('simulator');
  const [activePage, setActivePage] = useState<LvglPageIndex>(0);
  const [telemetry, setTelemetry] = useState<TelemetryState>(() => createInitialTelemetry());
  const [firmwareConfig, setFirmwareConfig] = useState<FirmwareConfig>(DEFAULT_FIRMWARE_CONFIG);

  // Page 2 Camera Stream & Telegram states
  const [cameraFlashNonce, setCameraFlashNonce] = useState(0);
  const [telegramFeedback, setTelegramFeedback] = useState(
    'Stream aktif · siap ambil foto atau kirim ke bot Telegram'
  );

  // Page 3 Face Enrollment states
  const [faceNameInput, setFaceNameInput] = useState('');
  const [faceStatusText, setFaceStatusText] = useState(
    'Ambil sudut Kiri, Depan, Kanan lalu simpan nama.'
  );
  const [faceStatusTone, setFaceStatusTone] = useState<EnrollStatusTone>('idle');
  const [pendingEnroll, setPendingEnroll] = useState(false);

  // Page 3 Warehouse Inventory states
  const [invNameInput, setInvNameInput] = useState('');
  const [invLocInput, setInvLocInput] = useState('');
  const [invStockInput, setInvStockInput] = useState(1);
  const [invPhotoCaptured, setInvPhotoCaptured] = useState(false);
  const [invStatusText, setInvStatusText] = useState(
    'Isi nama, lokasi, ambil foto barang lalu simpan.'
  );

  // Page 4 Custom To-Do Task Input
  const [customTaskInput, setCustomTaskInput] = useState('');

  // Page 5 Calendar Quick Add state
  const [calTitleInput, setCalTitleInput] = useState('');

  // Page 7 Settings Textarea states (reusing global g_kb)
  const [ownerFullInput, setOwnerFullInput] = useState('Raymond Tjong');
  const [ownerNickInput, setOwnerNickInput] = useState('Ray');
  const [tgChatIdInput, setTgChatIdInput] = useState('');
  const [wifiSsidInput, setWifiSsidInput] = useState('XLong-5G');
  const [wifiPassInput, setWifiPassInput] = useState('');
  const [settingsStatusText, setSettingsStatusText] = useState('Sinkron via /api/settings');

  // Page 7 Password-Protected System Power Modal + 3x Wrong -> 60s Lockout
  const [pendingPowerAction, setPendingPowerAction] = useState<SystemPowerAction | null>(null);
  const [sysPwdInput, setSysPwdInput] = useState('');
  const [sysPwdFeedback, setSysPwdFeedback] = useState('');
  const [sysPwdGuard, setSysPwdGuard] = useState<SystemPasswordGuardState>({
    failedAttempts: 0,
    lockUntilMs: 0,
  });
  const [sysPwdLockedSec, setSysPwdLockedSec] = useState(0);

  // Global keyboard & GT911 touch driver states
  const [activeTextarea, setActiveTextarea] = useState<ActiveTextareaId>(null);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [keyboardMode, setKeyboardMode] = useState<KeyboardMode>('lower');
  const [pointerState, setPointerState] = useState({ x: 400, y: 240, pressed: false });
  const [lastPostedEndpoint, setLastPostedEndpoint] = useState('');

  // Event log & header copy button feedback
  const [events, setEvents] = useState<LvglEventLogEntry[]>([]);
  const [headerCopied, setHeaderCopied] = useState(false);
  const eventIdRef = useRef(1);
  const enrollTimerRef = useRef<number | null>(null);

  // Sync Tailwind v4 `.dark` class cleanly with telemetry.theme_mode
  useEffect(() => {
    document.documentElement.classList.toggle('dark', telemetry.theme_mode === 'dark');
  }, [telemetry.theme_mode]);

  // Live 1-second session duration timer while Watch Sleep is ON
  useEffect(() => {
    if (!telemetry.sleep_watch_on) return;
    const timer = window.setInterval(() => {
      setTelemetry((prev) => ({
        ...prev,
        sleep_watch_elapsed_sec: prev.sleep_watch_elapsed_sec + 1,
      }));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [telemetry.sleep_watch_on]);

  const pushEvent = useCallback((code: LvglEventCode, target: string, detail: string) => {
    const entry: LvglEventLogEntry = {
      id: eventIdRef.current++,
      timestamp: formatEventTime(),
      code,
      target,
      detail,
    };
    setEvents((prev) => [entry, ...prev].slice(0, 80));
  }, []);

  const queuePost = useCallback(
    (endpoint: string, bodyObj: Record<string, unknown>) => {
      const json = JSON.stringify(bodyObj);
      setLastPostedEndpoint(endpoint);
      pushEvent('QUEUE_POST', endpoint, json);
    },
    [pushEvent]
  );

  // Live 1-second countdown while password lockout is active
  useEffect(() => {
    const rem = getPasswordLockRemainingSec(sysPwdGuard, Date.now());
    setSysPwdLockedSec(rem);
    if (rem <= 0) return;

    const timer = window.setInterval(() => {
      const nextRem = getPasswordLockRemainingSec(sysPwdGuard, Date.now());
      setSysPwdLockedSec(nextRem);
      if (nextRem <= 0) {
        setSysPwdFeedback('Masa tunggu selesai. Silakan masukkan password kembali.');
        window.clearInterval(timer);
      }
    }, 500);

    return () => window.clearInterval(timer);
  }, [sysPwdGuard]);

  useEffect(() => {
    return () => {
      if (enrollTimerRef.current !== null) {
        window.clearTimeout(enrollTimerRef.current);
      }
    };
  }, []);

  const hideKeyboard = useCallback(
    (reason: 'LV_EVENT_DEFOCUSED' | 'LV_EVENT_CANCEL' | 'LV_EVENT_READY') => {
      if (activeTextarea) {
        pushEvent(reason, activeTextarea, 'g_kb disembunyikan (LV_OBJ_FLAG_HIDDEN)');
      }
      setKeyboardVisible(false);
      setActiveTextarea(null);
    },
    [activeTextarea, pushEvent]
  );

  const handleFocusTextarea = useCallback(
    (id: Exclude<ActiveTextareaId, null>) => {
      const changed = activeTextarea !== id || !keyboardVisible;
      setActiveTextarea(id);
      setKeyboardVisible(true);
      if (changed) {
        pushEvent('LV_EVENT_FOCUSED', id, 'lv_keyboard_set_textarea(g_kb, ta) -> tampil');
      }
    },
    [activeTextarea, keyboardVisible, pushEvent]
  );

  const triggerEnrollFromUi = useCallback(
    (sourceName?: string) => {
      const raw = sourceName ?? faceNameInput;
      const check = validateEnrollName(raw, telemetry.enrolled_faces);

      if (!check.valid) {
        setFaceStatusText(check.message);
        setFaceStatusTone('error');
        pushEvent('NET_ENROLL_ERR', 'g_ta_face_name', check.message);
        return;
      }

      setPendingEnroll(true);
      setFaceStatusText(check.message);
      setFaceStatusTone('pending');
      queuePost('/api/action', {
        action: 'daftar_wajah',
        param: check.trimmedName,
        angles: telemetry.face_angles,
        distance_m: Number(telemetry.face_dist_m.toFixed(2)),
      });

      if (enrollTimerRef.current !== null) {
        window.clearTimeout(enrollTimerRef.current);
      }

      enrollTimerRef.current = window.setTimeout(() => {
        setPendingEnroll(false);

        if (!telemetry.online) {
          setFaceStatusText('Gagal simpan wajah (Jetson offline).');
          setFaceStatusTone('error');
          pushEvent('NET_ENROLL_ERR', 'net_worker', 'HTTP timeout — Jetson offline');
          return;
        }

        setTelemetry((prev) => completeFaceEnrollment(prev, check.trimmedName));
        setFaceNameInput('');
        setFaceStatusText(`Wajah ${check.trimmedName} tersimpan ke Vision :5000!`);
        setFaceStatusTone('success');
        pushEvent('NET_ENROLL_OK', 'refresh_ui', `enrolled += "${check.trimmedName}"`);
      }, 450);
    },
    [
      faceNameInput,
      pushEvent,
      queuePost,
      telemetry.enrolled_faces,
      telemetry.face_angles,
      telemetry.face_dist_m,
      telemetry.online,
    ]
  );

  const handleCaptureAngle = useCallback(
    (angle: FaceCaptureAngle) => {
      const distEval = evaluateFaceDistance(telemetry.face_dist_m);
      setTelemetry((prev) => captureFaceAngle(prev, angle));
      const angleLabel = angle === 'left' ? 'Kiri' : angle === 'right' ? 'Kanan' : 'Depan';
      setFaceStatusText(
        distEval.status === 'ideal'
          ? `Sudut ${angleLabel} berhasil direkam (${telemetry.face_dist_m.toFixed(2)} m).`
          : `Sudut ${angleLabel} direkam — perbaiki jarak (${distEval.label}).`
      );
      setFaceStatusTone(distEval.status === 'ideal' ? 'success' : 'error');
      queuePost('/api/face/capture_angle', {
        angle,
        name: faceNameInput.trim() || 'pending',
        distance_m: Number(telemetry.face_dist_m.toFixed(2)),
      });
    },
    [faceNameInput, queuePost, telemetry.face_dist_m]
  );

  const handleCaptureInvPhoto = useCallback(() => {
    setInvPhotoCaptured(true);
    const snapName = `inv_${formatEventTime().replace(/[:.]/g, '').slice(0, 6)}.jpg`;
    setInvStatusText(`Foto barang ${snapName} berhasil diambil!`);
    queuePost('/api/inventory/photo', {
      item: invNameInput.trim() || 'new_item',
      file: snapName,
    });
  }, [invNameInput, queuePost]);

  const handleSaveInvItem = useCallback(() => {
    const cleanName = invNameInput.trim();
    const cleanLoc = invLocInput.trim();
    if (cleanName.length < 2) {
      setInvStatusText('Isi nama barang minimal 2 huruf.');
      return;
    }
    if (cleanLoc.length < 2) {
      setInvStatusText('Isi lokasi penyimpanan barang.');
      return;
    }
    setTelemetry((prev) =>
      addInventoryItem(prev, cleanName, cleanLoc, invStockInput, invPhotoCaptured)
    );
    queuePost('/api/inventory/add', {
      name: cleanName,
      location: cleanLoc,
      stock: invStockInput,
      photo_captured: invPhotoCaptured,
    });
    setInvNameInput('');
    setInvLocInput('');
    setInvStockInput(1);
    setInvPhotoCaptured(false);
    setInvStatusText(`"${cleanName}" tersimpan di ${cleanLoc}!`);
    setKeyboardVisible(false);
    setActiveTextarea(null);
  }, [invLocInput, invNameInput, invPhotoCaptured, invStockInput, queuePost]);

  const handleAddCustomTask = useCallback(() => {
    const clean = customTaskInput.trim();
    if (clean.length < 2) return;
    setTelemetry((prev) => addCustomTodoTask(prev, clean));
    setCustomTaskInput('');
    queuePost('/api/action', { action: 'custom_task', command: clean });
    setKeyboardVisible(false);
    setActiveTextarea(null);
  }, [customTaskInput, queuePost]);

  const handleAddCalendarEvent = useCallback(() => {
    const clean = calTitleInput.trim();
    if (clean.length < 2) return;
    const targetSrc = telemetry.calendar_source === 'google' ? 'google' : 'local';
    setTelemetry((prev) => addCalendarEvent(prev, clean, targetSrc));
    setCalTitleInput('');
    queuePost('/api/calendar/add', {
      title: clean,
      source: targetSrc,
    });
    setKeyboardVisible(false);
    setActiveTextarea(null);
  }, [calTitleInput, queuePost, telemetry.calendar_source]);

  const handleSubmitOwnerProfile = useCallback(() => {
    const nick = ownerNickInput.trim();
    const full = ownerFullInput.trim();
    const chatId = tgChatIdInput.trim();
    if (nick.length < 2) {
      setSettingsStatusText('Nama panggilan minimal 2 huruf.');
      return;
    }
    setTelemetry((prev) => ({
      ...prev,
      owner_full: full || prev.owner_full,
      owner_nick: nick,
      tg_chat_id: chatId || prev.tg_chat_id,
    }));
    setSettingsStatusText(`Profil "${nick}" & Telegram disimpan.`);
    queuePost('/api/settings', { owner_full: full, owner_nick: nick, tg_chat_id: chatId });
    setKeyboardVisible(false);
    setActiveTextarea(null);
  }, [ownerFullInput, ownerNickInput, queuePost, tgChatIdInput]);

  const handleSubmitWifiCreds = useCallback(() => {
    const ssid = wifiSsidInput.trim();
    if (!ssid) {
      setSettingsStatusText('WiFi SSID tidak boleh kosong.');
      return;
    }
    setTelemetry((prev) => ({
      ...prev,
      net_ssid: ssid,
      wifi_ssid: ssid,
      wifi_pass: wifiPassInput,
    }));
    setSettingsStatusText(`WiFi "${ssid}" disimpan & sinkron.`);
    queuePost('/api/settings', { wifi_ssid: ssid, wifi_pass: wifiPassInput ? '***' : '' });
    setKeyboardVisible(false);
    setActiveTextarea(null);
  }, [queuePost, wifiPassInput, wifiSsidInput]);

  const handleRequestPowerAction = useCallback(
    (action: SystemPowerAction) => {
      setPendingPowerAction(action);
      setSysPwdInput('');
      const rem = getPasswordLockRemainingSec(sysPwdGuard, Date.now());
      setSysPwdLockedSec(rem);
      setSysPwdFeedback(
        rem > 0
          ? `Password salah 3x! Tunggu ${rem} detik sebelum mencoba lagi.`
          : 'Masukkan password keamanan sistem.'
      );
      if (rem <= 0) {
        handleFocusTextarea('g_ta_sys_pwd');
      }
    },
    [handleFocusTextarea, sysPwdGuard]
  );

  const handleConfirmPowerPassword = useCallback(() => {
    if (!pendingPowerAction) return;
    const res = verifySystemPowerPassword(sysPwdInput, sysPwdGuard, Date.now());
    setSysPwdGuard(res.nextGuard);
    setSysPwdLockedSec(res.remainingSec);
    setSysPwdFeedback(res.message);

    if (!res.allowed) {
      setSysPwdInput('');
      pushEvent('NET_ENROLL_ERR', 'g_ta_sys_pwd', res.message);
      if (res.locked) {
        setKeyboardVisible(false);
        setActiveTextarea(null);
      }
      return;
    }

    queuePost('/api/system/power', { command: pendingPowerAction, verified: true });
    if (pendingPowerAction === 'shutdown') {
      setTelemetry((prev) => ({
        ...toggleAllSystemsPower(prev, false),
        online: false,
        motion_ok: false,
        speed_ms: 0,
        cur_task: 'XLong-Q Shutdown...',
      }));
      setSettingsStatusText('Perintah Shutdown XLong-Q dikirim.');
    } else if (pendingPowerAction === 'restart_xlong_q') {
      setTelemetry((prev) => ({
        ...prev,
        cur_task: 'Restarting XLong-Q Unit...',
        speed_ms: 0,
      }));
      setSettingsStatusText('Perintah Restart XLong-Q dikirim.');
    } else {
      setTelemetry((prev) => ({
        ...toggleAllSystemsPower(prev, true),
        cur_task: 'Restarting Semua Layanan Jetson...',
      }));
      setSettingsStatusText('Semua layanan Systemd sedang di-restart.');
    }

    setPendingPowerAction(null);
    setSysPwdInput('');
    setKeyboardVisible(false);
    setActiveTextarea(null);
  }, [pendingPowerAction, pushEvent, queuePost, sysPwdGuard, sysPwdInput]);

  const handleVirtualKeyPress = useCallback(
    (key: string) => {
      if (!activeTextarea) return;

      if (activeTextarea === 'g_ta_face_name') {
        const nextVal = applyVirtualKey(faceNameInput, key, FACE_NAME_MAX_LEN);
        setFaceNameInput(nextVal);
        pushEvent('LV_EVENT_VALUE_CHANGED', 'g_ta_face_name', `text="${nextVal}"`);
      } else if (activeTextarea === 'g_ta_inv_name') {
        const nextVal = applyVirtualKey(invNameInput, key, INV_NAME_MAX_LEN);
        setInvNameInput(nextVal);
        pushEvent('LV_EVENT_VALUE_CHANGED', 'g_ta_inv_name', `text="${nextVal}"`);
      } else if (activeTextarea === 'g_ta_inv_loc') {
        const nextVal = applyVirtualKey(invLocInput, key, INV_LOC_MAX_LEN);
        setInvLocInput(nextVal);
        pushEvent('LV_EVENT_VALUE_CHANGED', 'g_ta_inv_loc', `text="${nextVal}"`);
      } else if (activeTextarea === 'g_ta_custom_task') {
        const nextVal = applyVirtualKey(customTaskInput, key, CUSTOM_TASK_MAX_LEN);
        setCustomTaskInput(nextVal);
        pushEvent('LV_EVENT_VALUE_CHANGED', 'g_ta_custom_task', `text="${nextVal}"`);
      } else if (activeTextarea === 'g_ta_cal_title') {
        const nextVal = applyVirtualKey(calTitleInput, key, CAL_TITLE_MAX_LEN);
        setCalTitleInput(nextVal);
        pushEvent('LV_EVENT_VALUE_CHANGED', 'g_ta_cal_title', `text="${nextVal}"`);
      } else if (activeTextarea === 'g_ta_owner_full') {
        const nextVal = applyVirtualKey(ownerFullInput, key, OWNER_FULL_MAX_LEN);
        setOwnerFullInput(nextVal);
        pushEvent('LV_EVENT_VALUE_CHANGED', 'g_ta_owner_full', `text="${nextVal}"`);
      } else if (activeTextarea === 'g_ta_owner_nick') {
        const nextVal = applyVirtualKey(ownerNickInput, key, OWNER_NICK_MAX_LEN);
        setOwnerNickInput(nextVal);
        pushEvent('LV_EVENT_VALUE_CHANGED', 'g_ta_owner_nick', `text="${nextVal}"`);
      } else if (activeTextarea === 'g_ta_tg_chat_id') {
        const nextVal = applyVirtualKey(tgChatIdInput, key, TG_CHAT_MAX_LEN);
        setTgChatIdInput(nextVal);
        pushEvent('LV_EVENT_VALUE_CHANGED', 'g_ta_tg_chat_id', `text="${nextVal}"`);
      } else if (activeTextarea === 'g_ta_wifi_ssid') {
        const nextVal = applyVirtualKey(wifiSsidInput, key, WIFI_CRED_MAX_LEN);
        setWifiSsidInput(nextVal);
        pushEvent('LV_EVENT_VALUE_CHANGED', 'g_ta_wifi_ssid', `text="${nextVal}"`);
      } else if (activeTextarea === 'g_ta_wifi_pass') {
        const nextVal = applyVirtualKey(wifiPassInput, key, WIFI_CRED_MAX_LEN);
        setWifiPassInput(nextVal);
        pushEvent('LV_EVENT_VALUE_CHANGED', 'g_ta_wifi_pass', `len=${nextVal.length}`);
      } else if (activeTextarea === 'g_ta_sys_pwd') {
        const nextVal = applyVirtualKey(sysPwdInput, key, SYS_PWD_MAX_LEN);
        setSysPwdInput(nextVal);
        pushEvent('LV_EVENT_VALUE_CHANGED', 'g_ta_sys_pwd', `len=${nextVal.length}`);
      }

      if (keyboardMode === 'upper' && key.length === 1) {
        setKeyboardMode('lower');
      }
    },
    [
      activeTextarea,
      calTitleInput,
      customTaskInput,
      faceNameInput,
      invLocInput,
      invNameInput,
      keyboardMode,
      ownerFullInput,
      ownerNickInput,
      pushEvent,
      sysPwdInput,
      tgChatIdInput,
      wifiPassInput,
      wifiSsidInput,
    ]
  );

  const handleKeyboardReady = useCallback(() => {
    const currentTa = activeTextarea;
    if (currentTa === 'g_ta_sys_pwd') {
      handleConfirmPowerPassword();
      return;
    }
    if (currentTa === 'g_ta_inv_name') {
      handleFocusTextarea('g_ta_inv_loc');
      return;
    }
    if (currentTa === 'g_ta_wifi_ssid') {
      handleFocusTextarea('g_ta_wifi_pass');
      return;
    }
    hideKeyboard('LV_EVENT_READY');
    if (currentTa === 'g_ta_face_name') {
      triggerEnrollFromUi();
    } else if (currentTa === 'g_ta_inv_loc') {
      handleSaveInvItem();
    } else if (currentTa === 'g_ta_custom_task') {
      handleAddCustomTask();
    } else if (currentTa === 'g_ta_cal_title') {
      handleAddCalendarEvent();
    } else if (
      currentTa === 'g_ta_owner_full' ||
      currentTa === 'g_ta_owner_nick' ||
      currentTa === 'g_ta_tg_chat_id'
    ) {
      handleSubmitOwnerProfile();
    } else if (currentTa === 'g_ta_wifi_pass') {
      handleSubmitWifiCreds();
    }
  }, [
    activeTextarea,
    handleAddCalendarEvent,
    handleAddCustomTask,
    handleConfirmPowerPassword,
    handleFocusTextarea,
    handleSaveInvItem,
    handleSubmitOwnerProfile,
    handleSubmitWifiCreds,
    hideKeyboard,
    triggerEnrollFromUi,
  ]);

  const handleHeaderCopyCode = async () => {
    const fullCode = generateFullFirmwareCode(firmwareConfig);
    try {
      await navigator.clipboard.writeText(fullCode);
    } catch {
      // Fallback
    }
    setHeaderCopied(true);
    window.setTimeout(() => setHeaderCopied(false), 1800);
  };

  const handleSimulatePulse = () => {
    setTelemetry((prev) => ({
      ...prev,
      bpm: prev.bpm >= 82 ? 70 : prev.bpm + 2,
      breath_rpm: prev.breath_rpm >= 19 ? 14 : prev.breath_rpm + 1,
      body_c: Number((36.4 + (prev.bpm % 5) * 0.1).toFixed(1)),
      battery_temp_c: Number((prev.battery_temp_c >= 35 ? 30.8 : prev.battery_temp_c + 0.4).toFixed(1)),
      today_wh: Number((prev.today_wh + 1.5).toFixed(1)),
      imu_r: Number((prev.imu_r >= 2.0 ? -1.4 : prev.imu_r + 0.5).toFixed(1)),
      thermals: prev.thermals.map((z, idx) =>
        idx === 0
          ? { ...z, temp_c: Number((z.temp_c >= 54 ? 49.8 : z.temp_c + 0.6).toFixed(1)) }
          : z
      ),
    }));
    pushEvent('NET_POLL_OK', 'net_worker', 'GET /dashboard?demo=1 -> struct T diperbarui');
  };

  return (
    <div className="min-h-screen bg-[#EEF2F7] text-slate-900 dark:bg-[#08090C] dark:text-zinc-100 flex flex-col transition-colors duration-200">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="w-full border-b border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0B0C11] transition-colors">
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setView('simulator')}
            className="text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 hover:opacity-80 transition-opacity"
          >
            X-Long Q LVGL
          </button>

          <nav
            aria-label="Navigasi Utama"
            className="flex items-center gap-6 text-sm font-medium overflow-x-auto"
          >
            <button
              type="button"
              onClick={() => setView('simulator')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                view === 'simulator'
                  ? 'border-[#EF233C] text-slate-900 dark:text-white'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              Simulasi Layar
            </button>
            <button
              type="button"
              onClick={() => setView('firmware')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                view === 'firmware'
                  ? 'border-[#EF233C] text-slate-900 dark:text-white'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              Kode Firmware C++
            </button>
            <button
              type="button"
              onClick={() => setView('inspector')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                view === 'inspector'
                  ? 'border-[#EF233C] text-slate-900 dark:text-white'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              Inspektor Driver
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleHeaderCopyCode}
              className="px-4 py-2 rounded-[8px] bg-gradient-to-r from-[#EF233C] to-[#C8182F] hover:from-[#F6324A] hover:to-[#D51B34] text-xs font-semibold text-white transition-all whitespace-nowrap shrink-0"
            >
              {headerCopied ? 'Kode .ino Tersalin' : 'Salin Full .ino'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 w-full max-w-[1280px] mx-auto px-6 py-7">
        {view === 'simulator' && (
          <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="max-w-2xl">
                <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
                  X-Long Q Companion OS v2 — 8-Page Cockpit LVGL
                </h1>
                <p className="text-sm text-slate-600 dark:text-zinc-400 mt-1.5 leading-relaxed">
                  Kokpit 8 halaman: 3D SLAM, Quality Sleep 60GHz, Orbbec YOLO, Daftar Wajah &amp; Inventory Gudang, To-Do &amp; Home Assistant, Kalender Google, Power BMS + Systemd/Suhu Jetson, dan Pengaturan Dark/Bright Mode.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400 font-mono">
                <span>LVGL v8.3</span>
                <span aria-hidden="true">·</span>
                <span>{telemetry.theme_mode === 'dark' ? 'Dark Mode' : 'Bright Mode'}</span>
                <span aria-hidden="true">·</span>
                <span>Jetson Orin NX</span>
              </div>
            </div>

            <div className="flex flex-col xl:flex-row items-start gap-6">
              <div className="flex-1 min-w-0 w-full">
                <LvglTouchScreen
                  activePage={activePage}
                  onPageChange={(p) => {
                    setActivePage(p);
                    setPendingPowerAction(null);
                    pushEvent('LV_EVENT_CLICKED', `nav_btns[${p}]`, `go_page(${p})`);
                  }}
                  telemetry={telemetry}
                  activeTextarea={activeTextarea}
                  keyboardVisible={keyboardVisible}
                  keyboardMode={keyboardMode}
                  onKeyboardModeChange={setKeyboardMode}
                  onFocusTextarea={handleFocusTextarea}
                  onBlurTextarea={() => hideKeyboard('LV_EVENT_DEFOCUSED')}
                  onVirtualKeyPress={handleVirtualKeyPress}
                  onKeyboardReady={handleKeyboardReady}
                  onKeyboardCancel={() => hideKeyboard('LV_EVENT_CANCEL')}
                  onPointerActivity={(x, y, pressed) => setPointerState({ x, y, pressed })}
                  // Page 1
                  onToggleSleepWatch={() => {
                    setTelemetry((prev) => {
                      const next = !prev.sleep_watch_on;
                      queuePost('/api/settings', { sleep_watch_on: next });
                      return {
                        ...prev,
                        sleep_watch_on: next,
                        sleep_watch_elapsed_sec: next ? 1 : prev.sleep_watch_elapsed_sec,
                      };
                    });
                  }}
                  // Page 2
                  cameraFlashNonce={cameraFlashNonce}
                  telegramFeedback={telegramFeedback}
                  onCameraModeChange={(mode: CameraStreamMode) => {
                    setTelemetry((prev) => ({ ...prev, camera_mode: mode }));
                    setTelegramFeedback(`Mode stream diubah ke ${mode.toUpperCase()}.`);
                    queuePost('/api/camera/stream_mode', { mode });
                  }}
                  onTakeCameraPhoto={() => {
                    const label = `snap_${formatEventTime().replace(/[:.]/g, '')}.jpg`;
                    setCameraFlashNonce((n) => n + 1);
                    setTelemetry((prev) => ({
                      ...prev,
                      captured_photos: prev.captured_photos + 1,
                      last_snapshot_label: label,
                    }));
                    setTelegramFeedback(`Foto ${label} tersimpan di Jetson.`);
                    queuePost('/api/camera/snapshot', {
                      mode: telemetry.camera_mode,
                      save: true,
                    });
                  }}
                  onSendPhotoTelegram={() => {
                    setCameraFlashNonce((n) => n + 1);
                    setTelemetry((prev) => ({
                      ...prev,
                      captured_photos: prev.captured_photos + 1,
                      telegram_sent_count: prev.telegram_sent_count + 1,
                      last_snapshot_label: `tg_${formatEventTime().replace(/[:.]/g, '')}.jpg`,
                    }));
                    setTelegramFeedback('Foto + deteksi YOLO terkirim ke Bot Telegram!');
                    queuePost('/api/camera/send_telegram', {
                      mode: telemetry.camera_mode,
                      include_yolo: telemetry.camera_mode === 'yolo',
                    });
                  }}
                  // Page 3 (Face + Inventory)
                  faceNameInput={faceNameInput}
                  onFaceNameChange={(val) => {
                    setFaceNameInput(val);
                    pushEvent('LV_EVENT_VALUE_CHANGED', 'g_ta_face_name', `text="${val}"`);
                  }}
                  faceStatusText={faceStatusText}
                  faceStatusTone={faceStatusTone}
                  pendingEnroll={pendingEnroll}
                  onCaptureAngle={handleCaptureAngle}
                  onSubmitFaceEnroll={() => {
                    if (keyboardVisible) {
                      setKeyboardVisible(false);
                      setActiveTextarea(null);
                    }
                    pushEvent('LV_EVENT_CLICKED', 'btn_enr', 'trigger_enroll_from_ui()');
                    triggerEnrollFromUi();
                  }}
                  onSelectSubject={(name) => {
                    setTelemetry((prev) => ({ ...prev, subject: name }));
                    setFaceStatusText(`Subjek aktif: ${name}`);
                    queuePost('/api/settings', { active_subject: name });
                  }}
                  onRemoveFace={(name) => {
                    setTelemetry((prev) => removeEnrolledFace(prev, name));
                    setFaceStatusText(`Wajah ${name} dihapus dari Vision :5000.`);
                    queuePost('/api/face/delete', { name });
                  }}
                  invNameInput={invNameInput}
                  onInvNameChange={(val) => {
                    setInvNameInput(val);
                    pushEvent('LV_EVENT_VALUE_CHANGED', 'g_ta_inv_name', `text="${val}"`);
                  }}
                  invLocInput={invLocInput}
                  onInvLocChange={(val) => {
                    setInvLocInput(val);
                    pushEvent('LV_EVENT_VALUE_CHANGED', 'g_ta_inv_loc', `text="${val}"`);
                  }}
                  invStockInput={invStockInput}
                  onInvStockInputChange={setInvStockInput}
                  invPhotoCaptured={invPhotoCaptured}
                  invStatusText={invStatusText}
                  onCaptureInvPhoto={handleCaptureInvPhoto}
                  onSaveInvItem={handleSaveInvItem}
                  onAdjustInvStock={(id, delta) => {
                    setTelemetry((prev) => adjustInventoryStock(prev, id, delta));
                    queuePost('/api/inventory/stock', { id, delta });
                  }}
                  onRemoveInvItem={(id) => {
                    setTelemetry((prev) => removeInventoryItem(prev, id));
                    queuePost('/api/inventory/delete', { id });
                  }}
                  // Page 4 (To-Do + Home Assistant)
                  customTaskInput={customTaskInput}
                  onCustomTaskChange={(val) => {
                    setCustomTaskInput(val);
                    pushEvent('LV_EVENT_VALUE_CHANGED', 'g_ta_custom_task', `text="${val}"`);
                  }}
                  onAddCustomTask={handleAddCustomTask}
                  onToggleTodoTask={(id) => {
                    setTelemetry((prev) => toggleTodoTaskDone(prev, id));
                    pushEvent('LV_EVENT_CLICKED', 'todo_item', `toggle(${id})`);
                  }}
                  onDispatchAction={(code) => {
                    setTelemetry((prev) => dispatchRobotAction(prev, code));
                    queuePost('/api/action', { action: code });
                  }}
                  onToggleHaDevice={(deviceId) => {
                    setTelemetry((prev) => {
                      const next = toggleSmartHomeDevice(prev, deviceId);
                      const dev = next.ha_devices.find((d) => d.id === deviceId);
                      queuePost('/api/home_assistant/device', {
                        id: deviceId,
                        state: dev?.on ? 'ON' : 'OFF',
                      });
                      return next;
                    });
                  }}
                  onHaDimmerChange={(key: keyof SmartHomeDimmers, pct: number) => {
                    setTelemetry((prev) => setSmartHomeDimmer(prev, key, pct));
                    queuePost('/api/home_assistant/dimmer', { target: key, pct });
                  }}
                  onApplyHaScene={(scene) => {
                    setTelemetry((prev) => applySmartHomeScene(prev, scene));
                    queuePost('/api/home_assistant/scene', { scene });
                  }}
                  // Page 5
                  calTitleInput={calTitleInput}
                  onCalTitleChange={(val) => {
                    setCalTitleInput(val);
                    pushEvent('LV_EVENT_VALUE_CHANGED', 'g_ta_cal_title', `text="${val}"`);
                  }}
                  onCalendarSourceChange={(src: CalendarSource) => {
                    setTelemetry((prev) => ({ ...prev, calendar_source: src }));
                    queuePost('/api/calendar/filter', { source: src });
                  }}
                  onCalendarViewChange={(mode: CalendarViewMode) => {
                    setTelemetry((prev) => ({ ...prev, calendar_view: mode }));
                    pushEvent('LV_EVENT_CLICKED', 'cal_view', `view=${mode}`);
                  }}
                  onSyncGoogleCalendar={() => {
                    const stamp = `04 Des 2026 · ${formatEventTime().slice(0, 5)}`;
                    setTelemetry((prev) => ({
                      ...prev,
                      google_cal_synced: true,
                      google_cal_last_sync: stamp,
                    }));
                    queuePost('/api/calendar/sync', { provider: 'google_calendar' });
                  }}
                  onAddCalendarEvent={handleAddCalendarEvent}
                  // Page 6 (Power + Systemd/RAM)
                  onToggleHandSim={() => {
                    setTelemetry((prev) => {
                      const next = toggleHandSimMode(prev);
                      queuePost('/api/training_mode', { enable: next.hand_sim_mode });
                      return next;
                    });
                  }}
                  // Page 7 (4-Tab Settings + Dark/Bright Theme)
                  ownerFullInput={ownerFullInput}
                  onOwnerFullChange={(val) => {
                    setOwnerFullInput(val);
                    pushEvent('LV_EVENT_VALUE_CHANGED', 'g_ta_owner_full', `text="${val}"`);
                  }}
                  ownerNickInput={ownerNickInput}
                  onOwnerNickChange={(val) => {
                    setOwnerNickInput(val);
                    pushEvent('LV_EVENT_VALUE_CHANGED', 'g_ta_owner_nick', `text="${val}"`);
                  }}
                  tgChatIdInput={tgChatIdInput}
                  onTgChatIdChange={(val) => {
                    setTgChatIdInput(val);
                    pushEvent('LV_EVENT_VALUE_CHANGED', 'g_ta_tg_chat_id', `text="${val}"`);
                  }}
                  wifiSsidInput={wifiSsidInput}
                  onWifiSsidChange={(val) => {
                    setWifiSsidInput(val);
                    pushEvent('LV_EVENT_VALUE_CHANGED', 'g_ta_wifi_ssid', `text="${val}"`);
                  }}
                  wifiPassInput={wifiPassInput}
                  onWifiPassChange={(val) => {
                    setWifiPassInput(val);
                    pushEvent('LV_EVENT_VALUE_CHANGED', 'g_ta_wifi_pass', `len=${val.length}`);
                  }}
                  settingsStatusText={settingsStatusText}
                  onThemeModeChange={(mode: ThemeMode) => {
                    setTelemetry((prev) => ({ ...prev, theme_mode: mode }));
                    setSettingsStatusText(
                      mode === 'bright' ? 'Tema diubah ke Bright Mode.' : 'Tema diubah ke Dark Mode.'
                    );
                    queuePost('/api/settings', { theme_mode: mode });
                  }}
                  onSpeakerVolChange={(vol) => {
                    setTelemetry((prev) => ({ ...prev, speaker_vol: vol }));
                    setSettingsStatusText(`Volume speaker ${vol}%`);
                    queuePost('/api/settings', { speaker_vol: vol });
                  }}
                  onVoiceProfileChange={(profile: VoiceProfile) => {
                    setTelemetry((prev) => ({ ...prev, voice_profile: profile }));
                    setSettingsStatusText(`Pitch suara Q: ${profile}`);
                    queuePost('/api/settings', { voice_profile: profile });
                  }}
                  onMicThresholdChange={(thr) => {
                    setTelemetry((prev) => ({ ...prev, mic_threshold: thr }));
                    setSettingsStatusText(`Mic threshold: ${thr.toFixed(4)}`);
                    queuePost('/api/settings', { mic_threshold: Number(thr.toFixed(4)) });
                  }}
                  onNoiseMultChange={(mult) => {
                    setTelemetry((prev) => ({ ...prev, noise_mult: mult }));
                    setSettingsStatusText(`Noise mult: ${mult.toFixed(2)}x`);
                    queuePost('/api/settings', { noise_mult: Number(mult.toFixed(2)) });
                  }}
                  onLcd7BrightChange={(pct) => {
                    setTelemetry((prev) => ({ ...prev, lcd7_brightness: pct }));
                    setSettingsStatusText(`Kecerahan LCD 7": ${pct}%`);
                    queuePost('/api/settings', { lcd7_brightness: pct });
                  }}
                  onFace5BrightChange={(pct) => {
                    setTelemetry((prev) => ({ ...prev, face5_brightness: pct }));
                    setSettingsStatusText(`Kecerahan Wajah 5": ${pct}%`);
                    queuePost('/api/settings', { face5_brightness: pct });
                  }}
                  onFaceDefaultChange={(face: FaceExpression) => {
                    setTelemetry((prev) => ({ ...prev, face_default: face }));
                    setSettingsStatusText(`Ekspresi wajah: ${face}`);
                    queuePost('/api/settings', { face_default: face });
                  }}
                  onDdsmMaxRpmChange={(rpm) => {
                    setTelemetry((prev) => ({ ...prev, ddsm_max_rpm: rpm }));
                    setSettingsStatusText(`Max RPM DDSM115: ${rpm}`);
                    queuePost('/api/settings', { ddsm_max_rpm: rpm });
                  }}
                  onLidarBrakeCmChange={(cm) => {
                    setTelemetry((prev) => ({ ...prev, lidar_brake_cm: cm }));
                    setSettingsStatusText(`Rem darurat LiDAR: ${cm} cm`);
                    queuePost('/api/settings', { lidar_brake_cm: cm });
                  }}
                  onToggleService={(svcName) => {
                    setTelemetry((prev) => {
                      const next = toggleSystemService(prev, svcName);
                      const isOn =
                        svcName === 'wake_word'
                          ? next.svc_wake
                          : next.systemd.find((s) => s.name === svcName)?.active ?? false;
                      setSettingsStatusText(`${svcName}: ${isOn ? 'AKTIF' : 'MATI'}`);
                      queuePost('/api/service/toggle', { service: svcName, enable: isOn });
                      return next;
                    });
                  }}
                  onToggleAllSystems={(enable) => {
                    setTelemetry((prev) => toggleAllSystemsPower(prev, enable));
                    setSettingsStatusText(
                      enable ? 'Semua sistem dinyalakan.' : 'Semua sistem dimatikan.'
                    );
                    queuePost('/api/service/toggle', { service: 'all', enable });
                  }}
                  pendingPowerAction={pendingPowerAction}
                  sysPwdInput={sysPwdInput}
                  onSysPwdChange={(val) => setSysPwdInput(val)}
                  sysPwdFeedback={sysPwdFeedback}
                  sysPwdLockedSec={sysPwdLockedSec}
                  onRequestPowerAction={handleRequestPowerAction}
                  onConfirmPowerPassword={handleConfirmPowerPassword}
                  onCancelPowerModal={() => {
                    setPendingPowerAction(null);
                    setSysPwdInput('');
                    hideKeyboard('LV_EVENT_CANCEL');
                  }}
                  onSubmitOwnerProfile={handleSubmitOwnerProfile}
                  onSubmitWifiCreds={handleSubmitWifiCreds}
                />
              </div>

              <HardwareBenchPanel
                activePage={activePage}
                telemetry={telemetry}
                onToggleOnline={() => {
                  setTelemetry((prev) => {
                    const nextOnline = !prev.online;
                    pushEvent('LV_EVENT_VALUE_CHANGED', 'net_worker', `T.online = ${nextOnline}`);
                    return { ...prev, online: nextOnline };
                  });
                }}
                onToggleMotionOk={() => {
                  setTelemetry((prev) => {
                    const nextMotion = !prev.motion_ok;
                    pushEvent('LV_EVENT_VALUE_CHANGED', 'safety', `T.motion_ok = ${nextMotion}`);
                    return {
                      ...prev,
                      motion_ok: nextMotion,
                      speed_ms: nextMotion ? 0.45 : 0.0,
                      rpm_l: nextMotion ? 72 : 0,
                      rpm_r: nextMotion ? 72 : 0,
                      f_m: nextMotion ? 1.42 : 0.34,
                    };
                  });
                }}
                onFaceDistChange={(dist) => {
                  setTelemetry((prev) => ({ ...prev, face_dist_m: dist }));
                }}
                pointerState={pointerState}
                activeTextarea={activeTextarea}
                keyboardVisible={keyboardVisible}
                lastPostedEndpoint={lastPostedEndpoint}
                events={events}
                onOpenInspector={() => setView('inspector')}
              />
            </div>
          </div>
        )}

        {view === 'firmware' && (
          <FirmwareCodeView
            config={firmwareConfig}
            onConfigChange={setFirmwareConfig}
          />
        )}

        {view === 'inspector' && (
          <DriverInspectorView
            telemetry={telemetry}
            events={events}
            onClearEvents={() => setEvents([])}
            onResetTelemetry={() => {
              const fresh = createInitialTelemetry();
              setTelemetry(fresh);
              setFaceNameInput('');
              setInvNameInput('');
              setInvLocInput('');
              setInvStockInput(1);
              setInvPhotoCaptured(false);
              setCustomTaskInput('');
              setCalTitleInput('');
              setOwnerFullInput(fresh.owner_full);
              setOwnerNickInput(fresh.owner_nick);
              setTgChatIdInput('');
              setWifiSsidInput(fresh.wifi_ssid);
              setWifiPassInput('');
              setPendingPowerAction(null);
              setSysPwdInput('');
              setSysPwdGuard({ failedAttempts: 0, lockUntilMs: 0 });
              setFaceStatusText('Ambil sudut Kiri, Depan, Kanan lalu simpan nama.');
              setFaceStatusTone('idle');
            }}
            onSimulatePulse={handleSimulatePulse}
          />
        )}
      </main>
    </div>
  );
}
