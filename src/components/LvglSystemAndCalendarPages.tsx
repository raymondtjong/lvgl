import React, { useState } from 'react';
import { CalendarDays, Home, ListTodo, Plus, RefreshCw } from 'lucide-react';
import {
  ActiveTextareaId,
  CAL_TITLE_MAX_LEN,
  CalendarSource,
  CalendarViewMode,
  filterCalendarEvents,
  SmartHomeDimmers,
  TelemetryState,
} from '../lvgl/simulatorEngine';
import { LvglHomeAssistantPanel } from './LvglHomeAssistantPanel';

const ROBOT_ACTIONS = [
  { code: 'bersih', label: 'Bersih2', accent: false },
  { code: 'memasak', label: 'Memasak', accent: false },
  { code: 'sapa_tamu', label: 'Sapa Tamu', accent: false },
  { code: 'cek_email', label: 'Cek Email', accent: true },
  { code: 'ruang_a', label: 'Ruang A', accent: false },
  { code: 'ruang_b', label: 'Ruang B', accent: false },
  { code: 'ruang_c', label: 'Ruang C', accent: false },
  { code: 'ruang_d', label: 'Ruang D', accent: false },
];

const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

const WEEK_DAYS = [
  { day: 'Sen', num: 30, iso: '2026-11-30' },
  { day: 'Sel', num: 1, iso: '2026-12-01' },
  { day: 'Rab', num: 2, iso: '2026-12-02' },
  { day: 'Kam', num: 3, iso: '2026-12-03' },
  { day: 'Jum', num: 4, iso: '2026-12-04' },
  { day: 'Sab', num: 5, iso: '2026-12-05' },
  { day: 'Min', num: 6, iso: '2026-12-06' },
];

interface SystemAndTasksPageProps {
  telemetry: TelemetryState;
  activeTextarea: ActiveTextareaId;
  customTaskInput: string;
  onCustomTaskChange: (val: string) => void;
  onAddCustomTask: () => void;
  onToggleTodoTask: (id: string) => void;
  onDispatchAction: (code: string) => void;
  onToggleHaDevice: (deviceId: string) => void;
  onHaDimmerChange: (key: keyof SmartHomeDimmers, pct: number) => void;
  onApplyHaScene: (scene: 'sleep_mode' | 'all_lights_off' | 'toggle_gas_test') => void;
  onFocusTextarea: (id: Exclude<ActiveTextareaId, null>) => void;
  onKeyboardReady: () => void;
  onKeyboardCancel: () => void;
}

export const SystemAndTasksPage: React.FC<SystemAndTasksPageProps> = ({
  telemetry,
  activeTextarea,
  customTaskInput,
  onCustomTaskChange,
  onAddCustomTask,
  onToggleTodoTask,
  onDispatchAction,
  onToggleHaDevice,
  onHaDimmerChange,
  onApplyHaScene,
  onFocusTextarea,
  onKeyboardReady,
  onKeyboardCancel,
}) => {
  const [subTab, setSubTab] = useState<'tasks' | 'home_assistant'>('tasks');

  return (
    <div className="w-[720px] h-[408px] flex flex-col gap-2.5 overflow-hidden" data-testid="lvgl-page-4">
      {/* 2-Tab Sub-Navigation Bar: To-Do & Perintah | Home Assistant */}
      <div className="h-[38px] rounded-[12px] lv-card px-2 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1" role="tablist" aria-label="Tab Tugas dan Home Assistant">
          <button
            type="button"
            role="tab"
            data-testid="tab-todo-main"
            aria-selected={subTab === 'tasks'}
            onClick={() => setSubTab('tasks')}
            className={`px-3 py-1 rounded-[8px] text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              subTab === 'tasks'
                ? 'bg-gradient-to-r from-[#EF233C] to-[#D91B33] text-white'
                : 'lv-muted hover:opacity-80'
            }`}
          >
            <ListTodo className="w-3.5 h-3.5" />
            <span>To-Do &amp; Perintah</span>
          </button>
          <button
            type="button"
            role="tab"
            data-testid="tab-todo-ha"
            aria-selected={subTab === 'home_assistant'}
            onClick={() => setSubTab('home_assistant')}
            className={`px-3 py-1 rounded-[8px] text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              subTab === 'home_assistant'
                ? 'bg-gradient-to-r from-[#EF233C] to-[#D91B33] text-white'
                : 'lv-muted hover:opacity-80'
            }`}
          >
            <Home className="w-3.5 h-3.5" />
            <span>Home Assistant</span>
          </button>
        </div>

        <div className="text-[11px] font-mono lv-subtext tabular-nums pr-1">
          {subTab === 'home_assistant'
            ? `Gas ${telemetry.ha_sensors.gas_mq_ppm}ppm · ${telemetry.ha_sensors.temp_c.toFixed(1)}°C · ${telemetry.ha_sensors.humidity_pct}%`
            : `To-Do ${telemetry.todo_tasks.filter((t) => !t.done).length} aktif · ${telemetry.cur_task.slice(0, 22)}`}
        </div>
      </div>

      {/* Sub-Tab 1: To-Do List + Ketik Perintah Tugas Baru (Keyboard) + Quick Actions */}
      {subTab === 'tasks' && (
        <div className="flex-1 flex flex-col gap-2.5 min-h-0">
          {/* Top Input Card (Always visible above global g_kb!) */}
          <section className="rounded-[14px] lv-card p-2.5 shrink-0">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-semibold lv-text">
                Tambah Perintah / Tugas Baru (Ketik dengan Keyboard)
              </span>
              <span
                data-testid="task-active-label"
                className="text-[10px] font-mono text-[#EF233C] truncate max-w-[260px]"
              >
                Aktif: {telemetry.cur_task}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                data-testid="input-custom-task"
                value={customTaskInput}
                maxLength={40}
                placeholder="Ketik perintah/tugas (mis. Antar teh ke ruang tamu)..."
                aria-label="Ketik perintah atau tugas baru"
                onFocus={() => onFocusTextarea('g_ta_custom_task')}
                onClick={() => onFocusTextarea('g_ta_custom_task')}
                onChange={(e) => onCustomTaskChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onKeyboardReady();
                  if (e.key === 'Escape') onKeyboardCancel();
                }}
                className={`flex-1 h-[36px] rounded-[9px] lv-input border px-3 text-xs focus:outline-none ${
                  activeTextarea === 'g_ta_custom_task'
                    ? 'border-[#EF233C] ring-1 ring-[#EF233C]/40'
                    : ''
                }`}
              />
              <button
                type="button"
                data-testid="btn-add-custom-task"
                onClick={onAddCustomTask}
                className="h-[36px] px-4 rounded-[9px] bg-gradient-to-r from-[#EF233C] to-[#CC1930] hover:from-[#F6324B] text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah</span>
              </button>
            </div>
          </section>

          {/* Bottom Split: Left To-Do List + Right 8 Quick Robot Actions */}
          <div className="flex-1 flex gap-2.5 min-h-0">
            <section className="w-[336px] rounded-[16px] lv-card p-3 flex flex-col min-h-0">
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-[13px] font-semibold lv-text">
                  Daftar To-Do ({telemetry.todo_tasks.length})
                </h2>
                <span className="text-[10px] font-mono lv-muted">Sentuh untuk ceklis</span>
              </div>
              <ul
                data-testid="todo-tasks-list"
                className="space-y-1.5 overflow-y-auto flex-1 pr-0.5"
              >
                {telemetry.todo_tasks.map((task) => (
                  <li key={task.id}>
                    <button
                      type="button"
                      onClick={() => onToggleTodoTask(task.id)}
                      className={`w-full rounded-[9px] border px-2.5 py-2 flex items-center justify-between gap-2 text-left transition-colors ${
                        task.done
                          ? 'lv-sub opacity-65'
                          : 'lv-sub hover:border-[#EF233C]/50'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-3.5 h-3.5 rounded-[4px] border flex items-center justify-center text-[9px] shrink-0 ${
                            task.done
                              ? 'bg-[#EF233C] border-[#EF233C] text-white'
                              : 'border-[var(--lv-border-strong)]'
                          }`}
                        >
                          {task.done ? '✓' : ''}
                        </span>
                        <span className={`text-[11px] lv-text truncate ${task.done ? 'line-through lv-muted' : ''}`}>
                          {task.text}
                        </span>
                      </div>
                      <span className="text-[10px] font-mono lv-muted shrink-0 tabular-nums">
                        {task.time}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            <section className="flex-1 rounded-[16px] lv-card p-3 flex flex-col justify-between min-w-0">
              <div className="flex items-center justify-between">
                <h2 className="text-[13px] font-semibold lv-text">Perintah Cepat &amp; Navigasi</h2>
                <span className="text-[10px] font-mono lv-muted">POST /api/action</span>
              </div>

              <div className="grid grid-cols-2 gap-2 my-1.5">
                {ROBOT_ACTIONS.map((act) => (
                  <button
                    key={act.code}
                    type="button"
                    onClick={() => onDispatchAction(act.code)}
                    className={`h-[44px] rounded-[10px] text-[11px] font-semibold transition-colors ${
                      act.accent
                        ? 'bg-gradient-to-b from-[#EF233C] to-[#C8192F] hover:from-[#F4334C] text-white'
                        : 'lv-tile'
                    }`}
                  >
                    {act.label}
                  </button>
                ))}
              </div>

              <div className="text-[10px] font-mono lv-muted flex items-center justify-between border-t lv-divider pt-1.5">
                <span className="truncate">Next: {telemetry.nxt_task}</span>
                <span className="shrink-0">{telemetry.speed_ms.toFixed(2)} m/s</span>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* Sub-Tab 2: Home Assistant Smart Home Control & Sensor Dashboard */}
      {subTab === 'home_assistant' && (
        <LvglHomeAssistantPanel
          telemetry={telemetry}
          onToggleDevice={onToggleHaDevice}
          onDimmerChange={onHaDimmerChange}
          onApplyScene={onApplyHaScene}
        />
      )}
    </div>
  );
};

interface CalendarSchedulePageProps {
  telemetry: TelemetryState;
  activeTextarea: ActiveTextareaId;
  calTitleInput: string;
  onCalTitleChange: (val: string) => void;
  onSourceChange: (src: CalendarSource) => void;
  onViewChange: (mode: CalendarViewMode) => void;
  onSyncGoogle: () => void;
  onAddEvent: () => void;
  onFocusTextarea: (id: Exclude<ActiveTextareaId, null>) => void;
  onKeyboardReady: () => void;
  onKeyboardCancel: () => void;
}

export const CalendarSchedulePage: React.FC<CalendarSchedulePageProps> = ({
  telemetry,
  activeTextarea,
  calTitleInput,
  onCalTitleChange,
  onSourceChange,
  onViewChange,
  onSyncGoogle,
  onAddEvent,
  onFocusTextarea,
  onKeyboardReady,
  onKeyboardCancel,
}) => {
  const [selectedDay, setSelectedDay] = useState(4);
  const filteredEvents = filterCalendarEvents(telemetry.calendar_events, telemetry.calendar_source);

  const eventDays = new Set(
    filteredEvents
      .filter((e) => e.date.startsWith('2026-12-'))
      .map((e) => Number(e.date.slice(8, 10)))
  );

  const selectedIso = `2026-12-${String(selectedDay).padStart(2, '0')}`;
  const dayEvents = filteredEvents.filter((e) => e.date === selectedIso);
  const displayList = telemetry.calendar_view === 'day' && dayEvents.length > 0 ? dayEvents : filteredEvents;

  const isCalInputFocused = activeTextarea === 'g_ta_cal_title';

  return (
    <div
      data-testid="lvgl-page-5"
      className={`w-[720px] h-[408px] flex flex-col gap-2.5 transition-transform duration-150 ${
        isCalInputFocused ? '-translate-y-[148px]' : 'translate-y-0'
      }`}
    >
      {/* Top Bar */}
      <div className="h-[40px] rounded-[12px] lv-card px-2 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1" role="tablist" aria-label="Sumber Jadwal Kalender">
          {(
            [
              { id: 'all', label: 'Semua' },
              { id: 'local', label: 'Obat & Makan' },
              { id: 'google', label: 'Google Calendar' },
            ] as const
          ).map((src) => (
            <button
              key={src.id}
              type="button"
              role="tab"
              aria-selected={telemetry.calendar_source === src.id}
              onClick={() => onSourceChange(src.id)}
              className={`px-2.5 py-1 rounded-[7px] text-[11px] font-semibold transition-colors whitespace-nowrap ${
                telemetry.calendar_source === src.id
                  ? 'bg-[#EF233C] text-white'
                  : 'lv-muted hover:opacity-80'
              }`}
            >
              {src.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1" role="tablist" aria-label="Rentang Waktu Kalender">
          {(
            [
              { id: 'day', label: 'Hari' },
              { id: 'week', label: 'Minggu' },
              { id: 'month', label: 'Bulan' },
              { id: 'year', label: 'Tahun' },
            ] as const
          ).map((vw) => (
            <button
              key={vw.id}
              type="button"
              role="tab"
              aria-selected={telemetry.calendar_view === vw.id}
              onClick={() => onViewChange(vw.id)}
              className={`px-2 py-1 rounded-[6px] text-[11px] font-medium transition-colors whitespace-nowrap ${
                telemetry.calendar_view === vw.id
                  ? 'bg-[var(--lv-text)] text-[var(--lv-card-top)] font-semibold'
                  : 'lv-muted hover:opacity-80'
              }`}
            >
              {vw.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onSyncGoogle}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[7px] lv-tile text-[11px] font-medium whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3 h-3 text-[#EF233C]" />
          <span>Sync</span>
        </button>
      </div>

      {/* Main Split */}
      <div className="flex-1 flex gap-2.5 min-h-0">
        <section className="w-[330px] rounded-[16px] lv-card p-3 flex flex-col justify-between shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <CalendarDays className="w-3.5 h-3.5 text-[#EF233C]" />
              <span className="text-[13px] font-semibold lv-text">
                {telemetry.calendar_view === 'year'
                  ? 'Tahun 2026'
                  : telemetry.calendar_view === 'week'
                  ? 'Minggu 49 · Des 2026'
                  : telemetry.calendar_view === 'day'
                  ? `${selectedDay} Desember 2026`
                  : 'Desember 2026'}
              </span>
            </div>
            <span className="text-[10px] font-mono lv-muted">
              {telemetry.google_cal_synced ? 'GCal Sync' : 'Lokal'}
            </span>
          </div>

          {telemetry.calendar_view === 'month' && (
            <div className="my-1">
              <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-mono lv-muted mb-1.5">
                {['S', 'S', 'R', 'K', 'J', 'S', 'M'].map((d, i) => (
                  <span key={i}>{d}</span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                <span />
                {Array.from({ length: 31 }, (_, i) => i + 1).map((dayNum) => {
                  const hasEv = eventDays.has(dayNum);
                  const isSel = selectedDay === dayNum;
                  return (
                    <button
                      key={dayNum}
                      type="button"
                      onClick={() => setSelectedDay(dayNum)}
                      className={`h-[30px] rounded-[7px] text-[11px] font-mono tabular-nums flex flex-col items-center justify-center transition-colors ${
                        isSel
                          ? 'bg-[#EF233C] text-white font-bold'
                          : hasEv
                          ? 'lv-tile border-[#EF233C]/50 font-semibold'
                          : 'lv-subtext hover:opacity-80'
                      }`}
                    >
                      <span>{dayNum}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {telemetry.calendar_view === 'week' && (
            <div className="space-y-2 my-1 flex-1 flex flex-col justify-center">
              <div className="grid grid-cols-7 gap-1">
                {WEEK_DAYS.map((wd) => {
                  const isToday = wd.num === selectedDay && wd.iso.startsWith('2026-12');
                  const count = filteredEvents.filter((e) => e.date === wd.iso).length;
                  return (
                    <button
                      key={wd.iso}
                      type="button"
                      onClick={() => {
                        if (wd.iso.startsWith('2026-12')) setSelectedDay(wd.num);
                      }}
                      className={`py-2 rounded-[9px] flex flex-col items-center gap-1 border ${
                        isToday
                          ? 'bg-[#EF233C] border-[#EF233C] text-white'
                          : 'lv-sub'
                      }`}
                    >
                      <span className="text-[10px]">{wd.day}</span>
                      <span className="text-sm font-mono font-bold tabular-nums">{wd.num}</span>
                      <span className="text-[9px] font-mono opacity-80">{count}x</span>
                    </button>
                  );
                })}
              </div>
              <div className="rounded-[10px] lv-sub p-2.5 text-[11px] lv-subtext">
                Total minggu ini: <span className="lv-text font-semibold">{filteredEvents.length} jadwal</span> (Obat, Makan &amp; Google Calendar).
              </div>
            </div>
          )}

          {telemetry.calendar_view === 'day' && (
            <div className="space-y-2 my-1 flex-1 flex flex-col justify-center">
              <div className="rounded-[12px] lv-sub p-3 text-center">
                <div className="text-[11px] font-mono text-[#EF233C]">HARI AKTIF</div>
                <div className="text-[36px] font-mono font-bold lv-text leading-tight tabular-nums">
                  {String(selectedDay).padStart(2, '0')}
                </div>
                <div className="text-xs lv-subtext">Desember 2026 · {dayEvents.length} agenda</div>
              </div>
              <div className="flex justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedDay((d) => Math.max(1, d - 1))}
                  className="flex-1 h-8 rounded-[8px] lv-tile text-xs font-medium"
                >
                  Hari Sebelum
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDay((d) => Math.min(31, d + 1))}
                  className="flex-1 h-8 rounded-[8px] lv-tile text-xs font-medium"
                >
                  Hari Berikut
                </button>
              </div>
            </div>
          )}

          {telemetry.calendar_view === 'year' && (
            <div className="grid grid-cols-4 gap-1.5 my-1 flex-1 items-center">
              {MONTHS_SHORT.map((m, idx) => {
                const isDec = idx === 11;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onViewChange('month')}
                    className={`h-[52px] rounded-[9px] border flex flex-col items-center justify-center text-xs font-medium ${
                      isDec
                        ? 'bg-[#EF233C] border-[#EF233C] text-white font-semibold'
                        : 'lv-sub'
                    }`}
                  >
                    <span>{m}</span>
                    <span className="text-[9px] font-mono opacity-80">
                      {isDec ? `${filteredEvents.length} ev` : '2026'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="text-[10px] font-mono lv-muted flex justify-between border-t lv-divider pt-1.5">
            <span>Sync: {telemetry.google_cal_last_sync}</span>
            <span>Telegram /ingat</span>
          </div>
        </section>

        <section className="flex-1 rounded-[16px] lv-card p-3 flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between mb-1.5">
            <h2 className="text-[13px] font-semibold lv-text">
              Agenda ({displayList.length})
            </h2>
            <span className="text-[10px] font-mono lv-muted">
              {telemetry.calendar_source === 'google'
                ? 'Google Calendar'
                : telemetry.calendar_source === 'local'
                ? 'Obat & Makan'
                : 'Semua Sumber'}
            </span>
          </div>

          <ul
            data-testid="calendar-events-list"
            className="flex-1 overflow-y-auto space-y-1.5 pr-1 min-h-0"
          >
            {displayList.map((ev) => (
              <li
                key={ev.id}
                className="rounded-[10px] lv-sub px-2.5 py-2 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold lv-text truncate">{ev.title}</div>
                  <div className="text-[10px] font-mono lv-muted mt-0.5 tabular-nums">
                    {ev.date} · {ev.time} · {ev.source === 'google' ? 'Google Cal' : ev.category === 'obat' ? 'Jadwal Obat' : 'Jadwal Makan'}
                  </div>
                </div>
                <span
                  className={`text-[10px] font-mono font-semibold shrink-0 ${
                    ev.source === 'google' ? 'lv-text' : 'text-[#EF233C]'
                  }`}
                >
                  {ev.source === 'google' ? 'GCAL' : 'OBAT'}
                </span>
              </li>
            ))}
          </ul>

          <div className="pt-2 mt-1.5 border-t lv-divider flex items-center gap-2">
            <label htmlFor="lvgl-ta-cal-title" className="sr-only">
              Tambah jadwal baru
            </label>
            <input
              id="lvgl-ta-cal-title"
              type="text"
              value={calTitleInput}
              maxLength={CAL_TITLE_MAX_LEN}
              placeholder="Tambah jadwal (ketuk keyboard)..."
              onFocus={() => onFocusTextarea('g_ta_cal_title')}
              onClick={() => onFocusTextarea('g_ta_cal_title')}
              onChange={(e) => onCalTitleChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onKeyboardReady();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  onKeyboardCancel();
                }
              }}
              className={`flex-1 h-[34px] px-2.5 rounded-[8px] lv-input text-xs border focus:outline-none ${
                activeTextarea === 'g_ta_cal_title' ? 'border-[#EF233C]' : ''
              }`}
            />
            <button
              type="button"
              aria-label="Tambah Jadwal"
              onClick={onAddEvent}
              className="h-[34px] px-3 rounded-[8px] bg-[#EF233C] hover:bg-[#DC1F37] text-xs font-semibold text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
