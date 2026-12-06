import React, { useState } from 'react';
import { Cpu, Thermometer, Zap } from 'lucide-react';
import { TelemetryState } from '../lvgl/simulatorEngine';
import { RadialGauge } from './RadialGauge';

const DAY_LABELS = ['H-6', 'H-5', 'H-4', 'H-3', 'H-2', 'Km', 'Ini'];

interface LvglPowerAndSystemPageProps {
  telemetry: TelemetryState;
  onToggleHandSim: () => void;
}

export const LvglPowerAndSystemPage: React.FC<LvglPowerAndSystemPageProps> = ({
  telemetry,
  onToggleHandSim,
}) => {
  const [subTab, setSubTab] = useState<'bms' | 'services' | 'thermal'>('bms');

  const maxWh = 400;
  const minCell = Math.min(...telemetry.cells_mv);
  const maxCell = Math.max(...telemetry.cells_mv);
  const deltaMv = maxCell - minCell;
  const filledBlocks = Math.max(1, Math.min(12, Math.round((telemetry.soc / 100) * 12)));
  const totalStepdownW = telemetry.stepdowns.reduce((acc, r) => acc + r.watt_w, 0);
  const usedPct = Math.round((telemetry.ram_used / telemetry.ram_tot) * 100);

  return (
    <div
      className="w-[720px] h-[408px] flex flex-col gap-2 overflow-hidden"
      data-testid="lvgl-page-6"
    >
      {/* Top Sub-Tab Bar inside Power Page */}
      <div className="h-[38px] rounded-[12px] lv-card px-2 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1" role="tablist" aria-label="Tab Daya dan Sistem Jetson">
          <button
            type="button"
            role="tab"
            data-testid="tab-power-bms"
            aria-selected={subTab === 'bms'}
            onClick={() => setSubTab('bms')}
            className={`px-3 py-1 rounded-[8px] text-[11px] font-semibold whitespace-nowrap ${
              subTab === 'bms'
                ? 'bg-[#EF233C] text-white'
                : 'lv-muted hover:bg-[var(--lv-tile)]'
            }`}
          >
            BMS &amp; 3 Step-Down
          </button>
          <button
            type="button"
            role="tab"
            data-testid="tab-power-services"
            aria-selected={subTab === 'services'}
            onClick={() => setSubTab('services')}
            className={`px-3 py-1 rounded-[8px] text-[11px] font-semibold whitespace-nowrap ${
              subTab === 'services'
                ? 'bg-[#EF233C] text-white'
                : 'lv-muted hover:bg-[var(--lv-tile)]'
            }`}
          >
            Layanan &amp; RAM
          </button>
          <button
            type="button"
            role="tab"
            data-testid="tab-power-thermal"
            aria-selected={subTab === 'thermal'}
            onClick={() => setSubTab('thermal')}
            className={`px-3 py-1 rounded-[8px] text-[11px] font-semibold whitespace-nowrap ${
              subTab === 'thermal'
                ? 'bg-[#EF233C] text-white'
                : 'lv-muted hover:bg-[var(--lv-tile)]'
            }`}
          >
            Suhu Jetson &amp; Endpoint
          </button>
        </div>

        <div className="text-[11px] font-mono lv-subtext tabular-nums pr-1">
          {telemetry.pack_v.toFixed(1)}V · {telemetry.battery_temp_c.toFixed(1)}°C · Avail {telemetry.ram_avail.toFixed(1)}G
        </div>
      </div>

      {/* SUB-TAB 1: Daly BMS 8S + Battery Temp + 3 Step-Downs + 7-Day Wh */}
      {subTab === 'bms' && (
        <div className="flex-1 flex gap-[10px] min-h-0 overflow-hidden">
          {/* LEFT COLUMN (364px): Daly BMS 8S + Suhu Battery + 8 Cell Balance */}
          <div className="w-[364px] flex flex-col gap-[8px] shrink-0 min-w-0 min-h-0">
            <section className="h-[138px] rounded-[15px] lv-card p-[10px] flex flex-col justify-between shrink-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-wider uppercase lv-muted">
                  DALY BMS 8S
                </span>
                <div className="flex items-center gap-2">
                  <span
                    data-testid="battery-temp-readout"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] lv-sub border border-[#EF233C]/45 text-[10px] font-mono font-semibold lv-text tabular-nums"
                  >
                    <Thermometer className="w-3 h-3 text-[#EF233C]" />
                    Suhu Batt: {telemetry.battery_temp_c.toFixed(1)}°C
                  </span>
                  <span className="text-[12px] font-mono font-bold lv-text tabular-nums">
                    {telemetry.pack_v.toFixed(1)}V
                  </span>
                </div>
              </div>

              <div className="flex items-baseline justify-between">
                <div className="flex items-baseline gap-1">
                  <span className="text-[28px] leading-none font-bold lv-text tabular-nums">
                    {Math.round(telemetry.soc)}
                  </span>
                  <span className="text-[13px] lv-muted">%</span>
                </div>
                <div className="text-right">
                  <div className="text-[15px] font-mono font-bold text-[#EF233C] tabular-nums leading-none">
                    {Math.abs(telemetry.pwr_w).toFixed(1)} W
                  </div>
                  <div className="text-[10px] font-mono lv-muted tabular-nums mt-0.5">
                    Arus {telemetry.cur_a.toFixed(1)}A · Est {telemetry.runtime_h.toFixed(1)}j
                  </div>
                </div>
              </div>

              {/* 12-block Segmented SoC Bar */}
              <div className="grid grid-cols-12 gap-1" aria-label="Indikator Baterai 8S">
                {Array.from({ length: 12 }).map((_, idx) => {
                  const isFilled = idx < filledBlocks;
                  const isTailCrimson = isFilled && idx >= Math.max(0, filledBlocks - 2);
                  return (
                    <div
                      key={idx}
                      className={`h-[10px] rounded-[3px] ${
                        isTailCrimson
                          ? 'bg-[#EF233C]'
                          : isFilled
                          ? 'bg-[var(--lv-text)]'
                          : 'bg-[var(--lv-track)]'
                      }`}
                    />
                  );
                })}
              </div>

              <div className="flex items-center justify-between text-[10px] font-mono lv-muted tabular-nums">
                <span>Hari ini:</span>
                <span className="lv-text font-semibold">{Math.round(telemetry.today_wh)} Wh</span>
              </div>
            </section>

            <section className="flex-1 min-h-0 rounded-[15px] lv-card p-[10px] flex flex-col">
              <div className="flex items-center justify-between mb-1.5">
                <h2 className="text-[11px] font-semibold tracking-wider uppercase lv-text">
                  Tegangan 8 Sel LiFePO4
                </h2>
                <span className="text-[11px] font-mono text-[#EF233C] font-semibold tabular-nums">
                  Δ {deltaMv} mV
                </span>
              </div>

              <div className="grid grid-cols-2 gap-[6px] flex-1 min-h-0">
                {telemetry.cells_mv.map((mv, idx) => (
                  <div
                    key={idx}
                    className="rounded-[9px] lv-sub px-2 py-1 flex flex-col justify-center"
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                      <span className="lv-muted">C{idx + 1}</span>
                      <span className="lv-text font-semibold">{mv} mV</span>
                    </div>
                    <div className="w-full h-1 rounded-full bg-[var(--lv-track)] mt-1 overflow-hidden">
                      <div
                        style={{
                          width: `${Math.max(10, Math.min(100, Math.round(((mv - 3000) / 450) * 100)))}%`,
                        }}
                        className="h-full bg-gradient-to-r from-[#EF233C] to-[#FF5E74]"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* RIGHT COLUMN (346px): 3 Step-Down Converters (19V / 5V / 24V) + 7-Day Wh Chart */}
          <div className="w-[346px] flex flex-col gap-[8px] shrink-0 min-w-0 min-h-0">
            <section
              data-testid="stepdown-rails-card"
              className="h-[220px] rounded-[15px] lv-card p-[9px] flex flex-col justify-between shrink-0"
            >
              <div className="flex items-center justify-between px-0.5">
                <div className="flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-[#EF233C]" />
                  <h2 className="text-[11px] font-semibold tracking-wider uppercase lv-text">
                    3 Step-Down Converter
                  </h2>
                </div>
                <span className="text-[11px] font-mono font-semibold text-[#EF233C] tabular-nums">
                  Total {totalStepdownW.toFixed(1)} W
                </span>
              </div>

              <div className="space-y-1.5 mt-1 flex-1 flex flex-col justify-center">
                {telemetry.stepdowns.map((rail) => {
                  const loadPct = Math.max(8, Math.min(100, Math.round((rail.watt_w / 60) * 100)));
                  return (
                    <div
                      key={rail.id}
                      data-testid={`stepdown-${rail.id}`}
                      className="rounded-[9px] lv-sub px-2.5 py-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold lv-text truncate">
                          {rail.label}
                        </span>
                        <span className="text-[10px] font-mono lv-muted shrink-0">
                          {rail.nominal_v}V Rail
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 mt-0.5 text-[11px] font-mono tabular-nums">
                        <div>
                          <span className="lv-muted mr-1">V</span>
                          <span className="lv-text font-semibold">{rail.volt_v.toFixed(2)}V</span>
                        </div>
                        <div className="text-center">
                          <span className="lv-muted mr-1">A</span>
                          <span className="lv-text font-semibold">{rail.amp_a.toFixed(2)}A</span>
                        </div>
                        <div className="text-right">
                          <span className="lv-muted mr-1">W</span>
                          <span className="text-[#EF233C] font-bold">{rail.watt_w.toFixed(1)}W</span>
                        </div>
                      </div>
                      <div className="w-full h-1 rounded-full bg-[var(--lv-track)] mt-1 overflow-hidden">
                        <div
                          style={{ width: `${loadPct}%` }}
                          className="h-full bg-gradient-to-r from-[#B9182C] to-[#EF233C]"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="flex-1 min-h-0 rounded-[15px] lv-card p-[10px] flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] font-semibold tracking-wider uppercase lv-text">
                  Konsumsi 7 Hari (Wh)
                </h2>
                <span className="text-[10px] font-mono lv-muted">Puncak {Math.max(...telemetry.days7_wh)} Wh</span>
              </div>

              <div className="flex items-end justify-between gap-2 h-[82px] pt-1">
                {telemetry.days7_wh.map((wh, idx) => {
                  const pct = Math.max(12, Math.min(100, Math.round((wh / maxWh) * 100)));
                  const isToday = idx === telemetry.days7_wh.length - 1;
                  return (
                    <div key={idx} className="flex-1 h-full flex flex-col items-center justify-end gap-1">
                      <span className="text-[9px] font-mono lv-muted tabular-nums">{wh}</span>
                      <div className="w-full flex-1 flex items-end">
                        <div
                          style={{ height: `${pct}%` }}
                          className={`w-full rounded-t-[4px] ${
                            isToday
                              ? 'bg-gradient-to-t from-[#B9182C] to-[#EF233C]'
                              : 'bg-[var(--lv-track)]'
                          }`}
                        />
                      </div>
                      <span className="text-[9px] font-mono lv-muted">{DAY_LABELS[idx]}</span>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: Systemd Services & RAM (Moved from Page 4 to Power Page!) */}
      {subTab === 'services' && (
        <div className="flex-1 flex gap-2.5 min-h-0" data-testid="power-services-panel">
          <section className="w-[410px] rounded-[16px] lv-card p-3 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-[#EF233C]" />
                <h2 className="text-[13px] font-semibold lv-text">Layanan Systemd &amp; Memori</h2>
              </div>
              <span className="text-[10px] font-mono lv-muted">
                {telemetry.systemd.filter((s) => s.active).length}/6 active
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 my-2">
              {telemetry.systemd.map((svc) => (
                <div
                  key={svc.name}
                  className="rounded-[10px] lv-sub p-2.5 flex flex-col justify-between h-[72px]"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[12px] font-mono font-semibold lv-text truncate">
                      {svc.name}
                    </span>
                    <span
                      className={`text-[10px] font-mono font-semibold ${
                        svc.active ? 'text-[#EF233C]' : 'lv-muted'
                      }`}
                    >
                      {svc.active ? 'active' : 'off'}
                    </span>
                  </div>
                  <div className="flex items-end justify-between">
                    <span className="text-[11px] font-mono lv-subtext tabular-nums">
                      {svc.mem_mib.toFixed(1)} MiB
                    </span>
                    <div className="w-14 h-1 rounded-full bg-[var(--lv-track)] overflow-hidden">
                      <div
                        style={{ width: `${Math.min(100, Math.round((svc.mem_mib / 1050) * 100))}%` }}
                        className={`h-full ${svc.active ? 'bg-[#EF233C]' : 'bg-[var(--lv-text-muted)]'}`}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="text-[11px] font-mono lv-muted flex items-center justify-between border-t lv-divider pt-2">
              <span className="truncate">Aktif: {telemetry.cur_task}</span>
              <span className="shrink-0">
                Swap {telemetry.swap_used_mb.toFixed(1)}M / {telemetry.swap_tot.toFixed(1)}G
              </span>
            </div>
          </section>

          <section className="flex-1 rounded-[16px] lv-card p-3 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <h2 className="text-[13px] font-semibold lv-text">RAM &amp; Mode Eco-RAM</h2>
              <span className="text-[10px] font-mono lv-muted tabular-nums">{usedPct}% used</span>
            </div>

            <div className="flex items-center gap-3 my-1">
              <RadialGauge
                value={telemetry.ram_avail}
                max={telemetry.ram_tot}
                displayValue={telemetry.ram_avail.toFixed(1)}
                unit="GiB"
                label="Avail"
                size={98}
                accent="crimson"
              />
              <dl className="flex-1 space-y-1 text-[11px] font-mono tabular-nums">
                <div className="flex justify-between">
                  <dt className="lv-muted">Total</dt>
                  <dd className="lv-text">{telemetry.ram_tot.toFixed(1)} GiB</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="lv-muted">Used</dt>
                  <dd className="lv-text">{telemetry.ram_used.toFixed(1)} GiB</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="lv-muted">Free</dt>
                  <dd className="text-[#EF233C] font-semibold">{telemetry.ram_free.toFixed(1)} GiB</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="lv-muted">Buff/Cache</dt>
                  <dd className="lv-subtext">{telemetry.ram_buff_cache.toFixed(1)} GiB</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="lv-muted">Shared</dt>
                  <dd className="lv-subtext">{telemetry.ram_shared_mb} MiB</dd>
                </div>
              </dl>
            </div>

            <p className="text-[11px] lv-muted leading-snug">
              Pause Ollama, Ear &amp; TTS sementara agar RAM Jetson lega untuk simulasi atau training lokal.
            </p>

            <button
              type="button"
              data-testid="btn-hand-sim"
              onClick={onToggleHandSim}
              className={`w-full h-[40px] rounded-[11px] text-xs font-semibold transition-colors ${
                telemetry.hand_sim_mode
                  ? 'bg-gradient-to-r from-[#EF233C] to-[#C8192F] text-white'
                  : 'lv-tile'
              }`}
            >
              {telemetry.hand_sim_mode ? 'KEMBALI KE MODE NORMAL' : 'AKTIFKAN MODE ECO-RAM'}
            </button>
          </section>
        </div>
      )}

      {/* SUB-TAB 3: 10 Jetson Thermal Zones & 5 Local Endpoints (Moved from Page 4 to Power Page!) */}
      {subTab === 'thermal' && (
        <div className="flex-1 flex gap-2.5 min-h-0" data-testid="power-thermal-panel">
          <section className="w-[386px] rounded-[16px] lv-card p-3 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Thermometer className="w-3.5 h-3.5 text-[#EF233C]" />
                <h2 className="text-[13px] font-semibold lv-text">Suhu Jetson Orin NX (10 Zona)</h2>
              </div>
              <span className="text-[10px] font-mono lv-muted">
                TJ {telemetry.thermals[8]?.temp_c.toFixed(1)}°C
              </span>
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-2 my-1">
              {telemetry.thermals.map((z) => {
                const hot = z.temp_c >= 50.0;
                const pct = Math.max(15, Math.min(100, Math.round(((z.temp_c - 30) / 50) * 100)));
                return (
                  <div key={z.zone} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                      <span className="lv-subtext truncate">{z.zone}</span>
                      <span className={hot ? 'text-[#EF233C] font-semibold' : 'lv-text'}>
                        {z.temp_c.toFixed(1)}°C
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[var(--lv-track)] overflow-hidden">
                      <div
                        style={{ width: `${pct}%` }}
                        className={`h-full rounded-full ${
                          hot ? 'bg-gradient-to-r from-[#EF233C] to-[#FF6B7F]' : 'bg-[var(--lv-text-muted)]'
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="text-[10px] font-mono lv-muted border-t lv-divider pt-1.5">
              Batas aman termal Orin NX &lt; 85.0 °C · Pendingin nominal
            </div>
          </section>

          <section className="flex-1 rounded-[16px] lv-card p-3 flex flex-col justify-between">
            <h2 className="text-[13px] font-semibold lv-text">Endpoint Lokal Jetson</h2>
            <ul className="space-y-2 my-1 flex-1 flex flex-col justify-center">
              {telemetry.endpoints.map((ep) => (
                <li
                  key={ep.port}
                  className="rounded-[10px] lv-sub px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-mono font-semibold lv-text truncate">
                      {ep.label}
                    </div>
                    <div className="text-[10px] font-mono lv-muted truncate mt-0.5">
                      {ep.detail}
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-mono font-semibold shrink-0 ${
                      ep.online ? 'text-[#EF233C]' : 'lv-muted'
                    }`}
                  >
                    {ep.online ? 'ONLINE' : 'DOWN'}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
};
