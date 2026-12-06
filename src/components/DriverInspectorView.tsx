import React from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import {
  buildTelemetryJsonPayload,
  LvglEventLogEntry,
  TelemetryState,
} from '../lvgl/simulatorEngine';

interface DriverInspectorViewProps {
  telemetry: TelemetryState;
  events: LvglEventLogEntry[];
  onClearEvents: () => void;
  onResetTelemetry: () => void;
  onSimulatePulse: () => void;
}

export const DriverInspectorView: React.FC<DriverInspectorViewProps> = ({
  telemetry,
  events,
  onClearEvents,
  onResetTelemetry,
  onSimulatePulse,
}) => {
  const jsonPayload = buildTelemetryJsonPayload(telemetry);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Event Trace Table */}
      <section className="lg:col-span-7 rounded-[14px] bg-white dark:bg-[#111216] border border-slate-200 dark:border-[#26272B] overflow-hidden shadow-sm dark:shadow-none">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-[#26272B] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-base font-semibold text-slate-900 dark:text-white">
              Log Event LVGL & Input Driver
            </h1>
            <p className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5">
              Jejak interaksi langsung dari sentuhan layar, fokus textarea, keyboard virtual, dan antrean HTTP.
            </p>
          </div>
          <button
            type="button"
            onClick={onClearEvents}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 dark:bg-[#18191F] dark:hover:bg-[#22242C] dark:border-[#26272B] dark:text-zinc-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Bersihkan Log</span>
          </button>
        </div>

        {events.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-zinc-500">
            Belum ada event tercatat. Buka Simulasi Layar dan ketik nama pada kartu Daftar Wajah Baru atau Inventory.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[520px]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#26272B] bg-slate-50 dark:bg-[#0D0E12] text-[11px] font-mono text-slate-600 dark:text-zinc-400">
                  <th className="py-2.5 px-4 font-medium">Waktu</th>
                  <th className="py-2.5 px-4 font-medium">Kode Event</th>
                  <th className="py-2.5 px-4 font-medium">Target</th>
                  <th className="py-2.5 px-4 font-medium">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#26272B]/60 text-xs font-mono">
                {events.map((evt) => (
                  <tr key={evt.id} className="hover:bg-slate-50 dark:hover:bg-[#16181E]">
                    <td className="py-2.5 px-4 text-slate-500 dark:text-zinc-500 tabular-nums whitespace-nowrap">
                      {evt.timestamp}
                    </td>
                    <td
                      className={`py-2.5 px-4 whitespace-nowrap ${
                        evt.code === 'LV_EVENT_READY' || evt.code === 'NET_ENROLL_OK'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : evt.code === 'NET_ENROLL_ERR'
                          ? 'text-[#EF233C] dark:text-[#F87171]'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {evt.code}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 dark:text-zinc-300 whitespace-nowrap">
                      {evt.target}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-zinc-400">{evt.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Right: JSON Telemetry Document */}
      <section className="lg:col-span-5 rounded-[14px] bg-white dark:bg-[#111216] border border-slate-200 dark:border-[#26272B] overflow-hidden shadow-sm dark:shadow-none">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-[#26272B] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">Payload JSON net_worker</h2>
            <p className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5">
              Struktur dokumen yang dibaca ke struct <span className="font-mono text-slate-900 dark:text-zinc-200">T</span>.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSimulatePulse}
              className="px-3 py-1.5 rounded-[6px] bg-[#EF233C] hover:bg-[#DC1F37] text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
            >
              Simulasi Sensor
            </button>
            <button
              type="button"
              aria-label="Reset data telemetri"
              onClick={onResetTelemetry}
              className="p-1.5 rounded-[6px] bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 dark:bg-[#18191F] dark:hover:bg-[#22242C] dark:border-[#26272B] dark:text-zinc-300 transition-colors shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <pre className="p-4 text-xs font-mono leading-relaxed text-zinc-200 bg-[#0B0C10] overflow-x-auto">
          <code>{jsonPayload}</code>
        </pre>
      </section>
    </div>
  );
};
