import React from 'react';
import { ShieldCheck, ShieldOff, Wifi, WifiOff } from 'lucide-react';
import {
  ActiveTextareaId,
  evaluateFaceDistance,
  LvglEventLogEntry,
  LvglPageIndex,
  TelemetryState,
} from '../lvgl/simulatorEngine';

interface HardwareBenchPanelProps {
  activePage: LvglPageIndex;
  telemetry: TelemetryState;
  onToggleOnline: () => void;
  onToggleMotionOk: () => void;
  onFaceDistChange: (distMeters: number) => void;
  pointerState: { x: number; y: number; pressed: boolean };
  activeTextarea: ActiveTextareaId;
  keyboardVisible: boolean;
  lastPostedEndpoint: string;
  events: LvglEventLogEntry[];
  onOpenInspector: () => void;
}

const PAGE_TITLES: Record<LvglPageIndex, string> = {
  0: 'Page 0 · 3D SLAM',
  1: 'Page 1 · Vitals & Sleep',
  2: 'Page 2 · Orbbec',
  3: 'Page 3 · Face & Inv',
  4: 'Page 4 · To-Do & HA',
  5: 'Page 5 · Calendar',
  6: 'Page 6 · Power & Sys',
  7: 'Page 7 · Config',
};

export const HardwareBenchPanel: React.FC<HardwareBenchPanelProps> = ({
  activePage,
  telemetry,
  onToggleOnline,
  onToggleMotionOk,
  onFaceDistChange,
  pointerState,
  activeTextarea,
  keyboardVisible,
  lastPostedEndpoint,
  events,
  onOpenInspector,
}) => {
  const distEval = evaluateFaceDistance(telemetry.face_dist_m);

  return (
    <aside className="w-full xl:w-[348px] xl:h-[536px] shrink-0 rounded-[14px] bg-white dark:bg-gradient-to-b dark:from-[#14161D] dark:to-[#0E1015] border border-slate-200 dark:border-white/[0.08] p-4 flex flex-col gap-3.5 shadow-sm dark:shadow-none">
      {/* Section 1: Hardware & Network Controls */}
      <div>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white whitespace-nowrap">
            Bench ESP32
          </h2>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 whitespace-nowrap">
            {PAGE_TITLES[activePage]}
          </span>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onToggleOnline}
            className="inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-[8px] border border-slate-200 dark:border-white/[0.08] bg-slate-100 hover:bg-slate-200 dark:bg-[#181A22] dark:hover:bg-[#222530] text-xs font-medium text-slate-800 dark:text-zinc-200 transition-colors whitespace-nowrap"
          >
            {telemetry.online ? (
              <>
                <Wifi className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Jetson Online</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5 text-[#EF233C] shrink-0" />
                <span>Jetson Offline</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleMotionOk}
            className="inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-[8px] border border-slate-200 dark:border-white/[0.08] bg-slate-100 hover:bg-slate-200 dark:bg-[#181A22] dark:hover:bg-[#222530] text-xs font-medium text-slate-800 dark:text-zinc-200 transition-colors whitespace-nowrap"
          >
            {telemetry.motion_ok ? (
              <>
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Berjalan Aman</span>
              </>
            ) : (
              <>
                <ShieldOff className="w-3.5 h-3.5 text-[#EF233C] shrink-0" />
                <span>Rem Aktif</span>
              </>
            )}
          </button>
        </div>

        {/* Interactive Orbbec Face Distance Simulator */}
        <div className="mt-3 pt-2.5 border-t border-slate-200 dark:border-white/[0.06]">
          <div className="flex items-center justify-between text-[11px] font-mono">
            <label htmlFor="bench-face-dist" className="text-slate-600 dark:text-zinc-400">
              Simulasi Jarak Wajah
            </label>
            <span
              className={`tabular-nums font-semibold ${
                distEval.status === 'ideal' ? 'text-slate-900 dark:text-white' : 'text-[#EF233C]'
              }`}
            >
              {telemetry.face_dist_m.toFixed(2)} m
            </span>
          </div>
          <input
            id="bench-face-dist"
            data-testid="bench-face-dist-slider"
            type="range"
            min={0.35}
            max={1.8}
            step={0.05}
            value={telemetry.face_dist_m}
            onChange={(e) => onFaceDistChange(Number(e.target.value))}
            className="w-full accent-[#EF233C] mt-1 h-1.5 cursor-pointer"
          />
        </div>

        <dl className="mt-2.5 grid grid-cols-2 gap-y-2 gap-x-3 text-xs font-mono tabular-nums border-t border-slate-200 dark:border-white/[0.06] pt-2.5">
          <div>
            <dt className="text-slate-500 dark:text-zinc-500">GT911 touch_read</dt>
            <dd className="text-slate-900 dark:text-zinc-200 mt-0.5">
              {pointerState.x}, {pointerState.y}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500 dark:text-zinc-500">indev.state</dt>
            <dd
              className={
                pointerState.pressed
                  ? 'text-[#EF233C] mt-0.5'
                  : 'text-slate-900 dark:text-zinc-200 mt-0.5'
              }
            >
              {pointerState.pressed ? 'LV_INDEV_PR' : 'LV_INDEV_REL'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500 dark:text-zinc-500">g_kb (layer_top)</dt>
            <dd
              className={
                keyboardVisible
                  ? 'text-emerald-600 dark:text-emerald-400 mt-0.5'
                  : 'text-slate-500 dark:text-zinc-400 mt-0.5'
              }
            >
              {keyboardVisible ? 'VISIBLE' : 'HIDDEN'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500 dark:text-zinc-500">active_ta</dt>
            <dd className="text-slate-900 dark:text-zinc-200 mt-0.5 truncate">
              {activeTextarea ?? 'nullptr'}
            </dd>
          </div>
        </dl>
      </div>

      {/* Section 2: Queue & Telemetry Summary */}
      <div className="border-t border-slate-200 dark:border-white/[0.06] pt-3">
        <h3 className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
          Antrean PCMD &amp; Telemetri
        </h3>
        <dl className="mt-1.5 space-y-1 text-xs font-mono">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-slate-500 dark:text-zinc-500">Last POST</dt>
            <dd className="text-slate-900 dark:text-zinc-200 truncate">{lastPostedEndpoint || '-'}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-slate-500 dark:text-zinc-500">RAM Avail / CPU</dt>
            <dd className="text-slate-900 dark:text-zinc-200 tabular-nums">
              {telemetry.ram_avail.toFixed(1)} GiB · {telemetry.thermals[0]?.temp_c.toFixed(1) ?? '50.7'}°C
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-slate-500 dark:text-zinc-500">Tema / Barang</dt>
            <dd className="text-slate-900 dark:text-zinc-200 truncate">
              {telemetry.theme_mode === 'dark' ? 'Dark' : 'Bright'} · {telemetry.inventory_items.length} item
            </dd>
          </div>
        </dl>
      </div>

      {/* Section 3: Live LVGL Event Stream */}
      <div className="border-t border-slate-200 dark:border-white/[0.06] pt-3 flex-1 flex flex-col min-h-0">
        <div className="flex items-center justify-between mb-1.5">
          <h3 className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
            Event LVGL Terbaru
          </h3>
          <button
            type="button"
            onClick={onOpenInspector}
            className="text-xs text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Lihat Semua
          </button>
        </div>

        {events.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-zinc-500 py-1.5 leading-relaxed">
            Jelajahi 8 panel kokpit: 3D SLAM, Sleep Quality, Orbbec YOLO, Daftar Wajah &amp; Inventory, To-Do &amp; Home Assistant, Power &amp; Systemd, dan Mode Dark/Bright.
          </p>
        ) : (
          <ul className="space-y-1.5 font-mono text-[11px] overflow-y-auto flex-1 pr-1">
            {events.slice(0, 6).map((evt) => (
              <li
                key={evt.id}
                className="py-1 border-b border-slate-200 dark:border-white/[0.05] last:border-b-0 flex flex-col gap-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={
                      evt.code === 'LV_EVENT_READY' || evt.code === 'NET_ENROLL_OK'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : evt.code === 'NET_ENROLL_ERR'
                        ? 'text-[#EF233C]'
                        : evt.code === 'QUEUE_POST'
                        ? 'text-amber-600 dark:text-amber-300'
                        : 'text-slate-800 dark:text-zinc-200'
                    }
                  >
                    {evt.code}
                  </span>
                  <span className="text-slate-500 dark:text-zinc-500 tabular-nums">{evt.timestamp}</span>
                </div>
                <div className="text-slate-600 dark:text-zinc-400 truncate">
                  {evt.target} — {evt.detail}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
};
