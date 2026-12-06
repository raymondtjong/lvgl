export type ActiveTextareaId =
  | 'g_ta_face_name'
  | 'g_ta_owner_nick'
  | 'g_ta_owner_full'
  | 'g_ta_tg_chat_id'
  | 'g_ta_wifi_ssid'
  | 'g_ta_wifi_pass'
  | 'g_ta_cal_title'
  | 'g_ta_custom_task'
  | 'g_ta_sys_pwd'
  | 'g_ta_inv_name'
  | 'g_ta_inv_loc'
  | null;

export type KeyboardMode = 'lower' | 'upper' | 'symbol';

export type ThemeMode = 'dark' | 'bright';

export type EnrollStatusTone = 'idle' | 'pending' | 'success' | 'error';

export type LvglPageIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type VoiceProfile = 'anak' | 'dewasa' | 'orang_tua';
export type FaceExpression = 'happy' | 'idle' | 'love' | 'uwu' | 'curious' | 'sleepy';
export type CameraStreamMode = 'yolo' | 'raw' | 'depth';
export type FaceCaptureAngle = 'front' | 'left' | 'right';
export type CalendarSource = 'all' | 'local' | 'google';
export type CalendarViewMode = 'day' | 'week' | 'month' | 'year';
export type SystemPowerAction = 'restart_system' | 'restart_xlong_q' | 'shutdown';
export type SleepStageType = 'deep' | 'rem' | 'light' | 'awake';

export type LvglEventCode =
  | 'LV_EVENT_CLICKED'
  | 'LV_EVENT_FOCUSED'
  | 'LV_EVENT_DEFOCUSED'
  | 'LV_EVENT_VALUE_CHANGED'
  | 'LV_EVENT_READY'
  | 'LV_EVENT_CANCEL'
  | 'QUEUE_POST'
  | 'NET_POLL_OK'
  | 'NET_ENROLL_OK'
  | 'NET_ENROLL_ERR';

export interface LvglEventLogEntry {
  id: number;
  timestamp: string;
  code: LvglEventCode;
  target: string;
  detail: string;
}

export interface SystemdServiceStat {
  name: string;
  active: boolean;
  mem_mib: number;
}

export interface LocalEndpointStat {
  label: string;
  port: number;
  online: boolean;
  detail: string;
}

export interface ThermalZoneStat {
  zone: string;
  temp_c: number;
}

export interface StepDownRailStat {
  id: 'jetson_19v' | 'sensor_5v' | 'ddsm_24v';
  label: string;
  nominal_v: number;
  volt_v: number;
  amp_a: number;
  watt_w: number;
}

export interface TodoTaskItem {
  id: string;
  text: string;
  done: boolean;
  time: string;
}

export interface YoloDetection {
  label: string;
  conf: number;
  dist_m: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CalendarEventItem {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  source: 'local' | 'google';
  category: 'obat' | 'makan' | 'kalender';
}

export interface FaceDistanceFeedback {
  status: 'too_close' | 'ideal' | 'too_far';
  label: string;
  instruction: string;
}

export interface FaceAngleCaptures {
  front: boolean;
  left: boolean;
  right: boolean;
}

export interface SystemPasswordGuardState {
  failedAttempts: number;
  lockUntilMs: number;
}

export interface PasswordVerificationResult {
  allowed: boolean;
  locked: boolean;
  remainingSec: number;
  nextGuard: SystemPasswordGuardState;
  message: string;
}

export interface SleepStageSegment {
  hour: string;
  stage: SleepStageType;
  pct: number;
}

export interface SmartHomeDevice {
  id: string;
  name: string;
  room: string;
  type: 'ac' | 'light';
  on: boolean;
  temp_c?: number;
}

export interface SmartHomeSensors {
  gas_mq_ppm: number;
  gas_leak_alert: boolean;
  temp_c: number;
  humidity_pct: number;
  light_lux: number;
}

export interface SmartHomeDimmers {
  fan_pct: number;
  lamp_pct: number;
}

export interface InventoryItem {
  id: string;
  name: string;
  stock: number;
  min_stock: number;
  location: string;
  photo_captured: boolean;
  photo_label: string;
  updated_at: string;
}

export interface TelemetryState {
  online: boolean;
  demo: boolean;
  net_type: string;
  net_ssid: string;
  net_rssi: number;

  // Services & Systemd (#1)
  svc_vis: boolean;
  svc_ear: boolean;
  svc_wake: boolean;
  svc_tts: boolean;
  svc_face: boolean;
  svc_fus: boolean;
  hand_sim_mode: boolean;
  systemd: SystemdServiceStat[];
  endpoints: LocalEndpointStat[];
  thermals: ThermalZoneStat[];

  // RAM & Swap (#4)
  ram_tot: number;
  ram_used: number;
  ram_free: number;
  ram_shared_mb: number;
  ram_buff_cache: number;
  ram_avail: number;
  swap_tot: number;
  swap_used_mb: number;
  swap_free: number;

  // DDSM115 + Driver HAT A
  speed_ms: number;
  rpm_l: number;
  rpm_r: number;
  ddsm_temp: number;

  // Daly BMS 8S + Battery Temp + 3 Step-Down Rails + Daily Wh
  soc: number;
  pack_v: number;
  cur_a: number;
  pwr_w: number;
  battery_temp_c: number;
  today_wh: number;
  runtime_h: number;
  delta_mv: number;
  cells_mv: number[];
  days7_wh: number[];
  stepdowns: StepDownRailStat[];

  // Fusion .ino + 3D SLAM
  motion_ok: boolean;
  f_m: number;
  l_m: number;
  r_m: number;
  b_m: number;
  imu_r: number;
  imu_p: number;

  // 60GHz SEN0623 + Thermal MI0802 + Detailed Sleep Quality
  bpm: number;
  breath_rpm: number;
  sleep_score: number;
  sleep_start_time: string;
  sleep_end_time: string;
  sleep_duration_min: number;
  sleep_watch_elapsed_sec: number;
  sleep_deep_min: number;
  sleep_rem_min: number;
  sleep_light_min: number;
  sleep_awake_min: number;
  sleep_stages: SleepStageSegment[];
  body_c: number;
  room_c: number;
  subject: string;
  sleep_watch_on: boolean;

  // Camera Orbbec Stream & YOLO
  camera_mode: CameraStreamMode;
  camera_fps: number;
  last_snapshot_label: string;
  telegram_sent_count: number;
  yolo_detections: YoloDetection[];

  // Face Enrollment + Warehouse Inventory Panel (Page 3)
  face_dist_m: number;
  face_angles: FaceAngleCaptures;
  enrolled_faces: { name: string; samples: number }[];
  captured_photos: number;
  inventory_items: InventoryItem[];

  // Calendar & Schedule Dedicated Panel
  calendar_source: CalendarSource;
  calendar_view: CalendarViewMode;
  google_cal_synced: boolean;
  google_cal_last_sync: string;
  calendar_events: CalendarEventItem[];

  // Tasks & Custom To-Do List + Home Assistant Smart Home (Page 4)
  cur_task: string;
  nxt_task: string;
  todo_tasks: TodoTaskItem[];
  ha_devices: SmartHomeDevice[];
  ha_sensors: SmartHomeSensors;
  ha_dimmers: SmartHomeDimmers;

  // Settings (4 tabs + Dark/Bright Theme)
  theme_mode: ThemeMode;
  owner_full: string;
  owner_nick: string;
  tg_chat_id: string;
  speaker_vol: number;
  voice_profile: VoiceProfile;
  mic_threshold: number;
  noise_mult: number;
  lcd7_brightness: number;
  face5_brightness: number;
  face_default: FaceExpression;
  ddsm_max_rpm: number;
  lidar_brake_cm: number;
  wifi_ssid: string;
  wifi_pass: string;
}

export interface EnrollValidationResult {
  valid: boolean;
  trimmedName: string;
  message: string;
}

export const FACE_NAME_MAX_LEN = 24;
export const OWNER_NICK_MAX_LEN = 18;
export const OWNER_FULL_MAX_LEN = 32;
export const TG_CHAT_MAX_LEN = 24;
export const WIFI_CRED_MAX_LEN = 36;
export const CAL_TITLE_MAX_LEN = 32;
export const CUSTOM_TASK_MAX_LEN = 40;
export const SYS_PWD_MAX_LEN = 24;
export const INV_NAME_MAX_LEN = 28;
export const INV_LOC_MAX_LEN = 28;

export const SYSTEM_POWER_PASSWORD = '25desember2026';
export const MAX_PASSWORD_ATTEMPTS = 3;
export const PASSWORD_LOCKOUT_MS = 60_000;

export const ACTION_LABEL_MAP: Record<string, string> = {
  bersih: 'Membersihkan Ruangan',
  memasak: 'Asisten Dapur & Memasak',
  sapa_tamu: 'Menyapa Tamu di Pintu',
  cek_email: 'Memeriksa Email & Pesan',
  ruang_a: 'Navigasi ke Ruang A',
  ruang_b: 'Navigasi ke Ruang B',
  ruang_c: 'Navigasi ke Ruang C',
  ruang_d: 'Navigasi ke Ruang D',
};

const SERVICE_DEFAULT_MIB: Record<string, number> = {
  ollama: 903.9,
  'xlong-vision': 999.4,
  'xlong-ear': 507.6,
  'xlong-face': 191.3,
  'xlong-tts': 990.2,
  'xlong-fusion': 55.8,
};

export function evaluateFaceDistance(distMeters: number): FaceDistanceFeedback {
  if (distMeters < 0.6) {
    return {
      status: 'too_close',
      label: `${distMeters.toFixed(2)} m · Terlalu Dekat`,
      instruction: 'Mundur perlahan ke jarak 0.6 – 1.2 m dari kamera Q.',
    };
  }
  if (distMeters > 1.2) {
    return {
      status: 'too_far',
      label: `${distMeters.toFixed(2)} m · Terlalu Jauh`,
      instruction: 'Mendekat ke kamera Q hingga jarak 0.6 – 1.2 m.',
    };
  }
  return {
    status: 'ideal',
    label: `${distMeters.toFixed(2)} m · Jarak Ideal`,
    instruction: 'Posisi wajah pas! Ambil sudut Depan, Kiri, dan Kanan.',
  };
}

export function countCapturedAngles(angles: FaceAngleCaptures): number {
  return (angles.front ? 1 : 0) + (angles.left ? 1 : 0) + (angles.right ? 1 : 0);
}

export function getPasswordLockRemainingSec(
  guard: SystemPasswordGuardState,
  nowMs: number = Date.now()
): number {
  if (guard.lockUntilMs <= nowMs) return 0;
  return Math.ceil((guard.lockUntilMs - nowMs) / 1000);
}

export function verifySystemPowerPassword(
  inputPassword: string,
  guard: SystemPasswordGuardState,
  nowMs: number = Date.now()
): PasswordVerificationResult {
  const remaining = getPasswordLockRemainingSec(guard, nowMs);
  if (remaining > 0) {
    return {
      allowed: false,
      locked: true,
      remainingSec: remaining,
      nextGuard: guard,
      message: `Salah 3x! Tunggu ${remaining} detik sebelum mencoba lagi.`,
    };
  }

  // If previous lockout already expired, reset attempt counter cleanly
  const baseAttempts = guard.lockUntilMs > 0 && guard.lockUntilMs <= nowMs ? 0 : guard.failedAttempts;

  if (inputPassword.trim() === SYSTEM_POWER_PASSWORD) {
    return {
      allowed: true,
      locked: false,
      remainingSec: 0,
      nextGuard: { failedAttempts: 0, lockUntilMs: 0 },
      message: 'Password valid. Perintah sistem sedang dijalankan...',
    };
  }

  const nextAttempts = baseAttempts + 1;
  if (nextAttempts >= MAX_PASSWORD_ATTEMPTS) {
    const lockUntilMs = nowMs + PASSWORD_LOCKOUT_MS;
    return {
      allowed: false,
      locked: true,
      remainingSec: 60,
      nextGuard: { failedAttempts: MAX_PASSWORD_ATTEMPTS, lockUntilMs },
      message: 'Password salah 3x! Input dikunci selama 1 menit (60 detik).',
    };
  }

  return {
    allowed: false,
    locked: false,
    remainingSec: 0,
    nextGuard: { failedAttempts: nextAttempts, lockUntilMs: 0 },
    message: `Password salah (${nextAttempts}/${MAX_PASSWORD_ATTEMPTS}). Coba lagi.`,
  };
}

export function createInitialTelemetry(): TelemetryState {
  return {
    online: true,
    demo: true,
    net_type: 'WIFI',
    net_ssid: 'XLong-5G',
    net_rssi: -52,

    svc_vis: true,
    svc_ear: true,
    svc_wake: true,
    svc_tts: true,
    svc_face: true,
    svc_fus: true,
    hand_sim_mode: false,

    systemd: [
      { name: 'ollama', active: true, mem_mib: 903.9 },
      { name: 'xlong-vision', active: true, mem_mib: 999.4 },
      { name: 'xlong-ear', active: true, mem_mib: 507.6 },
      { name: 'xlong-face', active: true, mem_mib: 191.3 },
      { name: 'xlong-tts', active: true, mem_mib: 990.2 },
      { name: 'xlong-fusion', active: true, mem_mib: 55.8 },
    ],
    endpoints: [
      { label: 'TTS (5003/health)', port: 5003, online: true, detail: 'ready · 24000 Hz' },
      { label: 'Vision (5000/enrolled)', port: 5000, online: true, detail: 'Raymond: 6' },
      { label: 'Face (5001)', port: 5001, online: true, detail: 'ONLINE (HTTP 404)' },
      { label: 'Fusion (5002)', port: 5002, online: true, detail: 'ONLINE (HTTP 200)' },
      { label: 'Ollama (11434)', port: 11434, online: true, detail: 'Ollama is running' },
    ],
    thermals: [
      { zone: 'cpu-thermal', temp_c: 50.7 },
      { zone: 'gpu-thermal', temp_c: 48.5 },
      { zone: 'cv0-thermal', temp_c: 46.7 },
      { zone: 'cv1-thermal', temp_c: 47.1 },
      { zone: 'cv2-thermal', temp_c: 42.4 },
      { zone: 'soc0-thermal', temp_c: 48.2 },
      { zone: 'soc1-thermal', temp_c: 46.4 },
      { zone: 'soc2-thermal', temp_c: 45.3 },
      { zone: 'tj-thermal', temp_c: 50.4 },
      { zone: 'iwlwifi_1', temp_c: 41.0 },
    ],

    ram_tot: 15.0,
    ram_used: 7.7,
    ram_free: 5.1,
    ram_shared_mb: 317,
    ram_buff_cache: 2.5,
    ram_avail: 7.0,
    swap_tot: 7.6,
    swap_used_mb: 2.0,
    swap_free: 7.6,

    speed_ms: 0.36,
    rpm_l: 54,
    rpm_r: 54,
    ddsm_temp: 32,

    soc: 85.0,
    pack_v: 26.5,
    cur_a: -2.2,
    pwr_w: 58.0,
    battery_temp_c: 31.4,
    today_wh: 184.0,
    runtime_h: 9.0,
    delta_mv: 6,
    cells_mv: [3317, 3319, 3321, 3320, 3317, 3315, 3316, 3318],
    days7_wh: [215, 192, 248, 276, 165, 230, 184],
    stepdowns: [
      { id: 'jetson_19v', label: 'Step-Down 19V Jetson', nominal_v: 19, volt_v: 19.04, amp_a: 1.85, watt_w: 35.2 },
      { id: 'sensor_5v', label: 'Step-Down 5V Sensor', nominal_v: 5, volt_v: 5.02, amp_a: 1.40, watt_w: 7.0 },
      { id: 'ddsm_24v', label: 'Step-Down 24V DDSM115', nominal_v: 24, volt_v: 24.01, amp_a: 0.66, watt_w: 15.8 },
    ],

    motion_ok: true,
    f_m: 1.24,
    l_m: 0.88,
    r_m: 1.12,
    b_m: 1.84,
    imu_r: 1.2,
    imu_p: -0.8,

    bpm: 74,
    breath_rpm: 16,
    sleep_score: 88,
    sleep_start_time: '22:15',
    sleep_end_time: '05:35',
    sleep_duration_min: 440,
    sleep_watch_elapsed_sec: 0,
    sleep_deep_min: 135,
    sleep_rem_min: 105,
    sleep_light_min: 185,
    sleep_awake_min: 15,
    sleep_stages: [
      { hour: '22:00', stage: 'light', pct: 48 },
      { hour: '23:00', stage: 'deep', pct: 92 },
      { hour: '00:00', stage: 'deep', pct: 86 },
      { hour: '01:00', stage: 'rem', pct: 74 },
      { hour: '02:00', stage: 'light', pct: 55 },
      { hour: '03:00', stage: 'deep', pct: 84 },
      { hour: '04:00', stage: 'rem', pct: 78 },
      { hour: '05:00', stage: 'awake', pct: 28 },
    ],
    body_c: 36.6,
    room_c: 25.1,
    subject: 'Raymond',
    sleep_watch_on: false,

    camera_mode: 'yolo',
    camera_fps: 28,
    last_snapshot_label: 'Belum ada foto',
    telegram_sent_count: 0,
    yolo_detections: [
      { label: 'person', conf: 0.96, dist_m: 1.24, x: 0.14, y: 0.16, w: 0.34, h: 0.72 },
      { label: 'water_cup', conf: 0.91, dist_m: 0.78, x: 0.62, y: 0.46, w: 0.16, h: 0.28 },
      { label: 'medicine_bottle', conf: 0.88, dist_m: 0.82, x: 0.80, y: 0.50, w: 0.13, h: 0.24 },
    ],

    face_dist_m: 0.86,
    face_angles: { front: false, left: false, right: false },
    enrolled_faces: [{ name: 'Raymond', samples: 6 }],
    captured_photos: 6,
    inventory_items: [
      {
        id: 'inv-1',
        name: 'Obat Vitamin D3 1000IU',
        stock: 12,
        min_stock: 4,
        location: 'Lemari Obat · Rak 1',
        photo_captured: true,
        photo_label: 'inv_vitd3.jpg',
        updated_at: '04 Des 10:15',
      },
      {
        id: 'inv-2',
        name: 'Baterai AA Cadangan',
        stock: 2,
        min_stock: 4,
        location: 'Laci Meja Kerja · Kiri',
        photo_captured: true,
        photo_label: 'inv_baterai_aa.jpg',
        updated_at: '03 Des 19:20',
      },
      {
        id: 'inv-3',
        name: 'Filter HEPA X-Long Q',
        stock: 4,
        min_stock: 2,
        location: 'Gudang Belakang · Rak B2',
        photo_captured: true,
        photo_label: 'inv_hepa.jpg',
        updated_at: '01 Des 08:40',
      },
      {
        id: 'inv-4',
        name: 'Kabel USB-C 100W 2m',
        stock: 5,
        min_stock: 2,
        location: 'Kotak Elektronik · B1',
        photo_captured: true,
        photo_label: 'inv_usbc.jpg',
        updated_at: '30 Nov 14:10',
      },
    ],

    calendar_source: 'all',
    calendar_view: 'month',
    google_cal_synced: true,
    google_cal_last_sync: '04 Des 2026 · 14:10',
    calendar_events: [
      { id: 'c1', title: 'Sarapan & Vitamin D', date: '2026-12-04', time: '07:30', source: 'local', category: 'makan' },
      { id: 'c2', title: 'Kontrol Dokter RS Pondok Indah', date: '2026-12-04', time: '10:30', source: 'google', category: 'kalender' },
      { id: 'c3', title: 'Minum Obat Siang (Amlodipine)', date: '2026-12-04', time: '13:00', source: 'local', category: 'obat' },
      { id: 'c4', title: 'Video Call Keluarga', date: '2026-12-05', time: '19:00', source: 'google', category: 'kalender' },
      { id: 'c5', title: 'Minum Obat Malam', date: '2026-12-04', time: '22:00', source: 'local', category: 'obat' },
      { id: 'c6', title: 'Fisioterapi Rutin', date: '2026-12-08', time: '09:00', source: 'google', category: 'kalender' },
      { id: 'c7', title: 'Cek Tensi & Gula Darah', date: '2026-12-12', time: '08:00', source: 'local', category: 'obat' },
      { id: 'c8', title: 'Makan Malam Natal Keluarga', date: '2026-12-25', time: '18:30', source: 'google', category: 'kalender' },
    ],

    cur_task: 'Standby Penjaga Ruangan',
    nxt_task: '22:00 Minum Obat Malam',
    todo_tasks: [
      { id: 't1', text: 'Patroli Ruang Tamu & Cek Lansia', done: false, time: '14:30' },
      { id: 't2', text: 'Antar Air Minum ke Meja Kerja', done: false, time: '15:15' },
      { id: 't3', text: 'Cek Pintu Depan & Kamera Orbbec', done: true, time: '12:00' },
    ],
    ha_devices: [
      { id: 'ac_tamu', name: 'AC Ruang Tamu', room: 'R. Tamu', type: 'ac', on: true, temp_c: 24 },
      { id: 'ac_kamar', name: 'AC Kamar Utama', room: 'Kamar 1', type: 'ac', on: false, temp_c: 23 },
      { id: 'lampu_tamu', name: 'Lampu Ruang Tamu', room: 'R. Tamu', type: 'light', on: true },
      { id: 'lampu_kamar', name: 'Lampu Kamar Utama', room: 'Kamar 1', type: 'light', on: false },
      { id: 'lampu_dapur', name: 'Lampu Dapur', room: 'Dapur', type: 'light', on: true },
      { id: 'lampu_teras', name: 'Lampu Teras', room: 'Teras', type: 'light', on: false },
    ],
    ha_sensors: {
      gas_mq_ppm: 118,
      gas_leak_alert: false,
      temp_c: 25.4,
      humidity_pct: 58,
      light_lux: 340,
    },
    ha_dimmers: {
      fan_pct: 60,
      lamp_pct: 75,
    },

    theme_mode: 'dark',
    owner_full: 'Raymond Tjong',
    owner_nick: 'Ray',
    tg_chat_id: '',
    speaker_vol: 100,
    voice_profile: 'dewasa',
    mic_threshold: 0.0135,
    noise_mult: 1.75,
    lcd7_brightness: 95,
    face5_brightness: 90,
    face_default: 'happy',
    ddsm_max_rpm: 120,
    lidar_brake_cm: 40,
    wifi_ssid: 'XLong-5G',
    wifi_pass: '',
  };
}

export function validateEnrollName(
  rawName: string,
  existingFaces: { name: string; samples: number }[] = []
): EnrollValidationResult {
  const trimmedName = rawName.trim();
  if (trimmedName.length < 2) {
    return {
      valid: false,
      trimmedName,
      message: 'Isi nama minimal 2 huruf',
    };
  }
  if (trimmedName.length > FACE_NAME_MAX_LEN) {
    return {
      valid: false,
      trimmedName: trimmedName.slice(0, FACE_NAME_MAX_LEN),
      message: `Nama maksimal ${FACE_NAME_MAX_LEN} karakter`,
    };
  }
  const duplicate = existingFaces.some(
    (face) => face.name.toLowerCase() === trimmedName.toLowerCase()
  );
  if (duplicate) {
    return {
      valid: false,
      trimmedName,
      message: `Wajah ${trimmedName} sudah terdaftar`,
    };
  }
  return {
    valid: true,
    trimmedName,
    message: `Menyimpan wajah ${trimmedName}...`,
  };
}

export function applyVirtualKey(
  currentText: string,
  key: string,
  maxLength: number = FACE_NAME_MAX_LEN
): string {
  if (key === 'BACKSPACE') return currentText.slice(0, -1);
  if (key === 'CLEAR') return '';
  if (key === 'SPACE') {
    if (currentText.length >= maxLength) return currentText;
    return `${currentText} `;
  }
  if (key.length === 1) {
    if (currentText.length >= maxLength) return currentText;
    return `${currentText}${key}`;
  }
  return currentText;
}

export function captureFaceAngle(
  telemetry: TelemetryState,
  angle: FaceCaptureAngle
): TelemetryState {
  return {
    ...telemetry,
    face_angles: {
      ...telemetry.face_angles,
      [angle]: true,
    },
    captured_photos: telemetry.captured_photos + 1,
  };
}

export function completeFaceEnrollment(
  telemetry: TelemetryState,
  name: string
): TelemetryState {
  const cleanName = name.trim();
  if (!cleanName) return telemetry;

  const angleCount = Math.max(1, countCapturedAngles(telemetry.face_angles));
  const alreadyExists = telemetry.enrolled_faces.some(
    (f) => f.name.toLowerCase() === cleanName.toLowerCase()
  );
  const nextFaces = alreadyExists
    ? telemetry.enrolled_faces
    : [...telemetry.enrolled_faces, { name: cleanName, samples: angleCount }];

  const enrolledSummary = nextFaces.map((f) => `${f.name}:${f.samples}`).join(', ');

  return {
    ...telemetry,
    subject: cleanName,
    captured_photos: telemetry.captured_photos + 1,
    face_angles: { front: false, left: false, right: false },
    enrolled_faces: nextFaces,
    endpoints: telemetry.endpoints.map((ep) =>
      ep.port === 5000 ? { ...ep, detail: enrolledSummary } : ep
    ),
  };
}

export function removeEnrolledFace(
  telemetry: TelemetryState,
  name: string
): TelemetryState {
  const filtered = telemetry.enrolled_faces.filter((f) => f.name !== name);
  const nextFaces = filtered.length > 0 ? filtered : [{ name: 'Raymond', samples: 6 }];
  const enrolledSummary = nextFaces.map((f) => `${f.name}:${f.samples}`).join(', ');
  return {
    ...telemetry,
    enrolled_faces: nextFaces,
    subject: telemetry.subject === name ? nextFaces[0].name : telemetry.subject,
    endpoints: telemetry.endpoints.map((ep) =>
      ep.port === 5000 ? { ...ep, detail: enrolledSummary } : ep
    ),
  };
}

function recalcRamFromSystemd(telemetry: TelemetryState, nextSystemd: SystemdServiceStat[]): TelemetryState {
  const savedMib = nextSystemd.reduce((acc, svc) => {
    const defMib = SERVICE_DEFAULT_MIB[svc.name] ?? 200;
    return acc + (svc.active ? 0 : defMib);
  }, 0);
  const savedGb = savedMib / 1024;
  const ramUsed = Number(Math.max(2.1, 7.7 - savedGb).toFixed(1));
  const ramAvail = Number(Math.min(13.0, 7.0 + savedGb).toFixed(1));
  const ramFree = Number(Math.min(11.5, 5.1 + savedGb).toFixed(1));

  const isOn = (name: string) => nextSystemd.find((s) => s.name === name)?.active ?? true;

  return {
    ...telemetry,
    systemd: nextSystemd,
    svc_vis: isOn('xlong-vision'),
    svc_ear: isOn('xlong-ear'),
    svc_tts: isOn('xlong-tts'),
    svc_face: isOn('xlong-face'),
    svc_fus: isOn('xlong-fusion'),
    ram_used: ramUsed,
    ram_free: ramFree,
    ram_avail: ramAvail,
  };
}

export function toggleSystemService(
  telemetry: TelemetryState,
  serviceName: string
): TelemetryState {
  if (serviceName === 'wake_word') {
    return { ...telemetry, svc_wake: !telemetry.svc_wake };
  }
  const nextSystemd = telemetry.systemd.map((s) => {
    if (s.name !== serviceName) return s;
    const nextActive = !s.active;
    return {
      ...s,
      active: nextActive,
      mem_mib: nextActive ? (SERVICE_DEFAULT_MIB[s.name] ?? 250) : 0.0,
    };
  });
  return recalcRamFromSystemd(telemetry, nextSystemd);
}

export function toggleAllSystemsPower(
  telemetry: TelemetryState,
  enable: boolean
): TelemetryState {
  const nextSystemd = telemetry.systemd.map((s) => ({
    ...s,
    active: enable,
    mem_mib: enable ? (SERVICE_DEFAULT_MIB[s.name] ?? 250) : 0.0,
  }));
  const updated = recalcRamFromSystemd(telemetry, nextSystemd);
  return {
    ...updated,
    svc_wake: enable,
    hand_sim_mode: !enable,
    cur_task: enable ? 'Semua Layanan Aktif' : 'Semua Layanan AI Dimatikan',
  };
}

export function toggleHandSimMode(telemetry: TelemetryState): TelemetryState {
  const nextEnabled = !telemetry.hand_sim_mode;
  const nextSystemd = telemetry.systemd.map((s) => {
    if (s.name === 'ollama' || s.name === 'xlong-ear' || s.name === 'xlong-tts') {
      return {
        ...s,
        active: !nextEnabled,
        mem_mib: nextEnabled ? 0.0 : (SERVICE_DEFAULT_MIB[s.name] ?? 500),
      };
    }
    return s;
  });

  return {
    ...telemetry,
    hand_sim_mode: nextEnabled,
    svc_ear: !nextEnabled,
    svc_tts: !nextEnabled,
    svc_wake: !nextEnabled,
    systemd: nextSystemd,
    ram_used: nextEnabled ? 5.2 : 7.7,
    ram_free: nextEnabled ? 7.6 : 5.1,
    ram_avail: nextEnabled ? 9.5 : 7.0,
    cur_task: nextEnabled ? 'Mode Eco-RAM / Simulasi Aktif' : 'Standby Penjaga Ruangan',
  };
}

export function dispatchRobotAction(
  telemetry: TelemetryState,
  actionCode: string
): TelemetryState {
  const label = ACTION_LABEL_MAP[actionCode] ?? actionCode;
  const isNav = actionCode.startsWith('ruang_');
  return {
    ...telemetry,
    cur_task: label,
    motion_ok: isNav ? true : telemetry.motion_ok,
    speed_ms: isNav ? 0.48 : 0.0,
    rpm_l: isNav ? 72 : 0,
    rpm_r: isNav ? 72 : 0,
    f_m: isNav ? 1.52 : telemetry.f_m,
  };
}

export function addCustomTodoTask(
  telemetry: TelemetryState,
  taskText: string
): TelemetryState {
  const clean = taskText.trim();
  if (clean.length < 2) return telemetry;
  const nextTask: TodoTaskItem = {
    id: `t-${Date.now()}`,
    text: clean,
    done: false,
    time: formatEventTime().slice(0, 5),
  };
  return {
    ...telemetry,
    cur_task: clean,
    todo_tasks: [nextTask, ...telemetry.todo_tasks],
  };
}

export function toggleTodoTaskDone(
  telemetry: TelemetryState,
  taskId: string
): TelemetryState {
  return {
    ...telemetry,
    todo_tasks: telemetry.todo_tasks.map((t) =>
      t.id === taskId ? { ...t, done: !t.done } : t
    ),
  };
}

export function filterCalendarEvents(
  events: CalendarEventItem[],
  source: CalendarSource
): CalendarEventItem[] {
  if (source === 'all') return events;
  return events.filter((e) => e.source === source);
}

export function addCalendarEvent(
  telemetry: TelemetryState,
  title: string,
  source: 'local' | 'google' = 'local'
): TelemetryState {
  const clean = title.trim();
  if (clean.length < 2) return telemetry;
  const nextItem: CalendarEventItem = {
    id: `c-${Date.now()}`,
    title: clean,
    date: '2026-12-04',
    time: '16:00',
    source,
    category: source === 'google' ? 'kalender' : 'obat',
  };
  return {
    ...telemetry,
    nxt_task: `${nextItem.time} ${nextItem.title}`,
    calendar_events: [nextItem, ...telemetry.calendar_events],
  };
}

export function formatSleepDuration(totalMinutes: number): string {
  const safeMin = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safeMin / 60);
  const mins = safeMin % 60;
  return `${hours}j ${mins}m`;
}

export function formatElapsedClock(totalSeconds: number): string {
  const safeSec = Math.max(0, Math.floor(totalSeconds));
  const hh = String(Math.floor(safeSec / 3600)).padStart(2, '0');
  const mm = String(Math.floor((safeSec % 3600) / 60)).padStart(2, '0');
  const ss = String(safeSec % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function getSleepQualityLabel(score: number): string {
  if (score >= 85) return 'Sangat Baik';
  if (score >= 70) return 'Baik';
  if (score >= 55) return 'Cukup';
  return 'Kurang Optimal';
}

export function toggleSmartHomeDevice(
  telemetry: TelemetryState,
  deviceId: string
): TelemetryState {
  return {
    ...telemetry,
    ha_devices: telemetry.ha_devices.map((dev) =>
      dev.id === deviceId ? { ...dev, on: !dev.on } : dev
    ),
  };
}

export function setSmartHomeDimmer(
  telemetry: TelemetryState,
  key: keyof SmartHomeDimmers,
  pct: number
): TelemetryState {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  return {
    ...telemetry,
    ha_dimmers: {
      ...telemetry.ha_dimmers,
      [key]: clamped,
    },
  };
}

export function applySmartHomeScene(
  telemetry: TelemetryState,
  scene: 'sleep_mode' | 'all_lights_off' | 'toggle_gas_test'
): TelemetryState {
  if (scene === 'all_lights_off') {
    return {
      ...telemetry,
      ha_devices: telemetry.ha_devices.map((d) => (d.type === 'light' ? { ...d, on: false } : d)),
      ha_dimmers: { ...telemetry.ha_dimmers, lamp_pct: 0 },
    };
  }
  if (scene === 'sleep_mode') {
    return {
      ...telemetry,
      ha_devices: telemetry.ha_devices.map((d) => ({
        ...d,
        on: d.id === 'ac_kamar',
      })),
      ha_dimmers: { fan_pct: 30, lamp_pct: 10 },
    };
  }
  const nextAlert = !telemetry.ha_sensors.gas_leak_alert;
  return {
    ...telemetry,
    ha_sensors: {
      ...telemetry.ha_sensors,
      gas_leak_alert: nextAlert,
      gas_mq_ppm: nextAlert ? 645 : 118,
    },
  };
}

export function addInventoryItem(
  telemetry: TelemetryState,
  rawName: string,
  rawLocation: string,
  stock: number,
  photoCaptured: boolean,
  photoLabel?: string
): TelemetryState {
  const name = rawName.trim();
  const location = rawLocation.trim();
  if (name.length < 2 || location.length < 2) return telemetry;

  const safeStock = Math.max(0, Math.min(999, Math.round(stock)));
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 14);
  const item: InventoryItem = {
    id: `inv-${Date.now()}`,
    name,
    stock: safeStock,
    min_stock: 2,
    location,
    photo_captured: photoCaptured,
    photo_label: photoCaptured ? (photoLabel || `inv_${slug}.jpg`) : 'belum_foto',
    updated_at: `04 Des ${formatEventTime().slice(0, 5)}`,
  };

  return {
    ...telemetry,
    captured_photos: photoCaptured ? telemetry.captured_photos + 1 : telemetry.captured_photos,
    inventory_items: [item, ...telemetry.inventory_items],
  };
}

export function adjustInventoryStock(
  telemetry: TelemetryState,
  itemId: string,
  delta: number
): TelemetryState {
  return {
    ...telemetry,
    inventory_items: telemetry.inventory_items.map((item) =>
      item.id === itemId
        ? {
            ...item,
            stock: Math.max(0, Math.min(999, item.stock + delta)),
            updated_at: `04 Des ${formatEventTime().slice(0, 5)}`,
          }
        : item
    ),
  };
}

export function removeInventoryItem(
  telemetry: TelemetryState,
  itemId: string
): TelemetryState {
  return {
    ...telemetry,
    inventory_items: telemetry.inventory_items.filter((item) => item.id !== itemId),
  };
}

export function buildTelemetryJsonPayload(t: TelemetryState): string {
  const dayLabels = ['H-6', 'H-5', 'H-4', 'H-3', 'H-2', 'Km', 'Ini'];
  const enrolledMap: Record<string, number> = {};
  for (const f of t.enrolled_faces) {
    enrolledMap[f.name] = f.samples;
  }

  return JSON.stringify(
    {
      net: { type: t.net_type, ssid: t.net_ssid, rssi: t.net_rssi },
      services: {
        vision: t.svc_vis,
        ear: t.svc_ear,
        wake_word: t.svc_wake,
        tts: t.svc_tts,
        face: t.svc_face,
        fusion: t.svc_fus,
      },
      systemd: t.systemd,
      endpoints: {
        tts_5003: { status: 'ready', sample_rate: 24000 },
        vision_5000: { enrolled: enrolledMap },
        face_5001: { online: true, http: 404 },
        fusion_5002: { online: true, http: 200 },
        ollama_11434: { status: 'Ollama is running' },
      },
      thermals: Object.fromEntries(t.thermals.map((z) => [z.zone, z.temp_c])),
      mem: {
        total_gb: t.ram_tot,
        used_gb: t.ram_used,
        free_gb: t.ram_free,
        shared_mb: t.ram_shared_mb,
        buff_cache_gb: t.ram_buff_cache,
        avail_gb: t.ram_avail,
        swap_total_gb: t.swap_tot,
        swap_used_mb: t.swap_used_mb,
        swap_free_gb: t.swap_free,
      },
      power: {
        battery_temp_c: Number(t.battery_temp_c.toFixed(1)),
        stepdowns: t.stepdowns.map((s) => ({
          id: s.id,
          label: s.label,
          volt_v: Number(s.volt_v.toFixed(2)),
          amp_a: Number(s.amp_a.toFixed(2)),
          watt_w: Number(s.watt_w.toFixed(1)),
        })),
      },
      camera: {
        stream_mode: t.camera_mode,
        stream_url: 'http://192.168.1.10:5000/video_feed',
        yolo_url: 'http://192.168.1.10:5000/yolo_feed',
        fps: t.camera_fps,
        detections: t.yolo_detections.map((d) => ({
          label: d.label,
          conf: d.conf,
          dist_m: d.dist_m,
        })),
        telegram_sent: t.telegram_sent_count,
      },
      face_enroll: {
        distance_m: Number(t.face_dist_m.toFixed(2)),
        guidance: evaluateFaceDistance(t.face_dist_m).status,
        angles: t.face_angles,
        enrolled: enrolledMap,
      },
      calendar: {
        source: t.calendar_source,
        view: t.calendar_view,
        google_synced: t.google_cal_synced,
        events: t.calendar_events.slice(0, 5),
      },
      ddsm: {
        speed_ms: Number(t.speed_ms.toFixed(2)),
        rpm_l: t.rpm_l,
        rpm_r: t.rpm_r,
        temp_c: t.ddsm_temp,
      },
      bms: {
        soc_pct: Number(t.soc.toFixed(1)),
        pack_v: Number(t.pack_v.toFixed(1)),
        temp_c: Number(t.battery_temp_c.toFixed(1)),
        cells_mv: t.cells_mv,
      },
      energy: {
        live_draw_w: Number(t.pwr_w.toFixed(1)),
        today_wh: Number(t.today_wh.toFixed(1)),
        days7: t.days7_wh.map((wh, idx) => ({ day: dayLabels[idx] ?? `D${idx + 1}`, wh })),
      },
      safety: { motion_ok: t.motion_ok, imu_r: Number(t.imu_r.toFixed(1)), lidar_brake_cm: t.lidar_brake_cm },
      slam: {
        f_m: Number(t.f_m.toFixed(2)),
        r_m: Number(t.r_m.toFixed(2)),
        b_m: Number(t.b_m.toFixed(2)),
        l_m: Number(t.l_m.toFixed(2)),
      },
      vitals_60g: {
        bpm: t.bpm,
        breath_rpm: t.breath_rpm,
        sleep_score: t.sleep_score,
        sleep_watch_on: t.sleep_watch_on,
        sleep_start: t.sleep_start_time,
        sleep_end: t.sleep_end_time,
        sleep_duration_min: t.sleep_duration_min,
        sleep_watch_elapsed_sec: t.sleep_watch_elapsed_sec,
        sleep_breakdown_min: {
          deep: t.sleep_deep_min,
          rem: t.sleep_rem_min,
          light: t.sleep_light_min,
          awake: t.sleep_awake_min,
        },
        subject: t.subject,
      },
      thermal: { body_c: Number(t.body_c.toFixed(1)), room_c: Number(t.room_c.toFixed(1)) },
      home_assistant: {
        devices: t.ha_devices,
        sensors: t.ha_sensors,
        dimmers: t.ha_dimmers,
      },
      inventory: {
        total_items: t.inventory_items.length,
        items: t.inventory_items.slice(0, 6),
      },
      tasks: {
        current: t.cur_task,
        next: t.nxt_task,
        todo: t.todo_tasks.slice(0, 5),
        captured_photos: t.captured_photos,
        enrolled_faces: t.enrolled_faces.map((f) => f.name),
      },
      settings: {
        theme_mode: t.theme_mode,
        hand_sim_mode: t.hand_sim_mode,
        owner_full: t.owner_full,
        owner_nick: t.owner_nick,
        speaker_vol: t.speaker_vol,
        voice_profile: t.voice_profile,
        mic_threshold: Number(t.mic_threshold.toFixed(4)),
        noise_mult: Number(t.noise_mult.toFixed(2)),
        lcd7_brightness: t.lcd7_brightness,
        face5_brightness: t.face5_brightness,
        face_default: t.face_default,
        ddsm_max_rpm: t.ddsm_max_rpm,
        lidar_brake_cm: t.lidar_brake_cm,
      },
    },
    null,
    2
  );
}

export function formatEventTime(date: Date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  const ms = String(date.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}
