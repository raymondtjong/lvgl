import React from 'react';
import {
  Droplets,
  Fan,
  Flame,
  Lightbulb,
  Moon,
  PowerOff,
  Snowflake,
  Sun,
  Thermometer,
} from 'lucide-react';
import { SmartHomeDimmers, TelemetryState } from '../lvgl/simulatorEngine';

interface LvglHomeAssistantPanelProps {
  telemetry: TelemetryState;
  onToggleDevice: (deviceId: string) => void;
  onDimmerChange: (key: keyof SmartHomeDimmers, pct: number) => void;
  onApplyScene: (scene: 'sleep_mode' | 'all_lights_off' | 'toggle_gas_test') => void;
}

export const LvglHomeAssistantPanel: React.FC<LvglHomeAssistantPanelProps> = ({
  telemetry,
  onToggleDevice,
  onDimmerChange,
  onApplyScene,
}) => {
  const { ha_devices, ha_sensors, ha_dimmers } = telemetry;
  const activeCount = ha_devices.filter((d) => d.on).length;

  return (
    <div
      className="flex-1 flex gap-2.5 min-h-0 overflow-hidden"
      data-testid="home-assistant-panel"
    >
      {/* Left: Room AC & Light Toggles + Fan & Lamp Dimmers */}
      <section className="w-[426px] rounded-[16px] lv-card p-3 flex flex-col justify-between shrink-0 min-h-0">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-[13px] font-semibold lv-text leading-tight">
              Home Assistant · AC &amp; Lampu Ruangan
            </h2>
          </div>
          <span className="text-[10px] font-mono lv-muted tabular-nums">
            {activeCount}/{ha_devices.length} aktif
          </span>
        </div>

        {/* 6 Device Control Tiles */}
        <div className="grid grid-cols-2 gap-1.5 my-1.5">
          {ha_devices.map((dev) => {
            const Icon = dev.type === 'ac' ? Snowflake : Lightbulb;
            return (
              <button
                key={dev.id}
                type="button"
                data-testid={`ha-device-${dev.id}`}
                aria-pressed={dev.on}
                onClick={() => onToggleDevice(dev.id)}
                className={`h-[46px] rounded-[10px] border px-2.5 flex items-center justify-between gap-2 text-left transition-colors ${
                  dev.on
                    ? 'bg-[#EF233C]/14 border-[#EF233C]/65'
                    : 'lv-sub hover:opacity-90'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-[7px] flex items-center justify-center shrink-0 ${
                      dev.on
                        ? 'bg-[#EF233C] text-white'
                        : 'lv-tile lv-muted'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold lv-text truncate leading-tight">
                      {dev.name}
                    </div>
                    <div className="text-[9px] font-mono lv-muted truncate">
                      {dev.room}
                      {dev.temp_c ? ` · ${dev.temp_c}°C` : ''}
                    </div>
                  </div>
                </div>
                <span
                  className={`text-[10px] font-mono font-bold shrink-0 ${
                    dev.on ? 'text-[#EF233C]' : 'lv-muted'
                  }`}
                >
                  {dev.on ? 'ON' : 'OFF'}
                </span>
              </button>
            );
          })}
        </div>

        {/* 2 Dimmer Controls: Kipas Angin & Lampu Utama */}
        <div className="rounded-[11px] lv-sub px-2.5 py-2 space-y-2">
          <div>
            <div className="flex items-center justify-between text-[11px] font-semibold lv-text mb-0.5">
              <label htmlFor="ha-dimmer-fan" className="inline-flex items-center gap-1.5">
                <Fan className="w-3.5 h-3.5 text-[#EF233C]" />
                <span>Dimmer Kipas Angin</span>
              </label>
              <span
                data-testid="ha-dimmer-fan-val"
                className="font-mono text-[#EF233C] tabular-nums"
              >
                {ha_dimmers.fan_pct}%
              </span>
            </div>
            <input
              id="ha-dimmer-fan"
              data-testid="ha-dimmer-fan-slider"
              type="range"
              min={0}
              max={100}
              step={5}
              value={ha_dimmers.fan_pct}
              onChange={(e) => onDimmerChange('fan_pct', Number(e.target.value))}
              className="w-full accent-[#EF233C] h-1.5 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-[11px] font-semibold lv-text mb-0.5">
              <label htmlFor="ha-dimmer-lamp" className="inline-flex items-center gap-1.5">
                <Sun className="w-3.5 h-3.5 text-[#EF233C]" />
                <span>Dimmer Lampu Utama</span>
              </label>
              <span
                data-testid="ha-dimmer-lamp-val"
                className="font-mono text-[#EF233C] tabular-nums"
              >
                {ha_dimmers.lamp_pct}%
              </span>
            </div>
            <input
              id="ha-dimmer-lamp"
              data-testid="ha-dimmer-lamp-slider"
              type="range"
              min={0}
              max={100}
              step={5}
              value={ha_dimmers.lamp_pct}
              onChange={(e) => onDimmerChange('lamp_pct', Number(e.target.value))}
              className="w-full accent-[#EF233C] h-1.5 cursor-pointer"
            />
          </div>
        </div>
      </section>

      {/* Right: Environmental & Gas MQ Sensors + Quick Scenes */}
      <section className="flex-1 rounded-[16px] lv-card p-3 flex flex-col justify-between min-w-0 min-h-0">
        <div className="flex items-center justify-between">
          <h2 className="text-[13px] font-semibold lv-text">Sensor Lingkungan</h2>
          <span className="text-[10px] font-mono lv-muted">MQTT · HA</span>
        </div>

        {/* Gas MQ Leak Sensor Highlight Card */}
        <div
          data-testid="ha-sensor-gas"
          className={`rounded-[11px] border px-2.5 py-2 transition-colors ${
            ha_sensors.gas_leak_alert
              ? 'bg-[#EF233C]/18 border-[#EF233C]'
              : 'lv-sub'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold lv-text">
              <Flame className="w-3.5 h-3.5 text-[#EF233C]" />
              <span>Kebocoran Gas MQ</span>
            </span>
            <span
              className={`text-[10px] font-mono font-bold ${
                ha_sensors.gas_leak_alert ? 'text-[#EF233C]' : 'lv-subtext'
              }`}
            >
              {ha_sensors.gas_leak_alert ? 'BAHAYA BOCOR!' : 'AMAN'}
            </span>
          </div>
          <div className="flex items-baseline justify-between mt-1 font-mono tabular-nums">
            <span className="text-[18px] font-bold lv-text">
              {ha_sensors.gas_mq_ppm} <span className="text-[10px] lv-muted">ppm</span>
            </span>
            <span className="text-[10px] lv-muted">MQ-2 · Batas 350 ppm</span>
          </div>
        </div>

        {/* 3 Environmental Sensors Grid: Suhu, Kelembapan, Cahaya */}
        <div className="grid grid-cols-3 gap-1.5">
          <div className="rounded-[10px] lv-sub p-2 text-center">
            <Thermometer className="w-3.5 h-3.5 text-[#EF233C] mx-auto" />
            <div className="text-[13px] font-mono font-bold lv-text tabular-nums mt-1">
              {ha_sensors.temp_c.toFixed(1)}°C
            </div>
            <div className="text-[9px] lv-muted">Suhu</div>
          </div>

          <div className="rounded-[10px] lv-sub p-2 text-center">
            <Droplets className="w-3.5 h-3.5 text-[#EF233C] mx-auto" />
            <div className="text-[13px] font-mono font-bold lv-text tabular-nums mt-1">
              {ha_sensors.humidity_pct}%
            </div>
            <div className="text-[9px] lv-muted">Lembap</div>
          </div>

          <div className="rounded-[10px] lv-sub p-2 text-center">
            <Sun className="w-3.5 h-3.5 text-[#EF233C] mx-auto" />
            <div className="text-[13px] font-mono font-bold lv-text tabular-nums mt-1">
              {ha_sensors.light_lux}
            </div>
            <div className="text-[9px] lv-muted">Lux Cahaya</div>
          </div>
        </div>

        {/* Quick Home Assistant Scenes */}
        <div className="space-y-1.5 border-t lv-divider pt-2">
          <div className="text-[10px] font-mono lv-muted">SKENARIO CEPAT</div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="ha-scene-sleep"
              onClick={() => onApplyScene('sleep_mode')}
              className="h-[34px] rounded-[9px] lv-tile text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Moon className="w-3.5 h-3.5 text-[#EF233C]" />
              <span>Mode Tidur</span>
            </button>
            <button
              type="button"
              data-testid="ha-scene-lights-off"
              onClick={() => onApplyScene('all_lights_off')}
              className="h-[34px] rounded-[9px] lv-tile text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <PowerOff className="w-3.5 h-3.5 text-[#EF233C]" />
              <span>Lampu OFF</span>
            </button>
          </div>
          <button
            type="button"
            data-testid="ha-scene-gas-test"
            onClick={() => onApplyScene('toggle_gas_test')}
            className={`w-full h-[32px] rounded-[9px] text-[11px] font-semibold transition-colors ${
              ha_sensors.gas_leak_alert
                ? 'bg-[#EF233C] text-white'
                : 'lv-tile hover:opacity-90'
            }`}
          >
            {ha_sensors.gas_leak_alert ? 'Reset Alarm Gas MQ' : 'Simulasi Uji Kebocoran Gas MQ'}
          </button>
        </div>
      </section>
    </div>
  );
};
