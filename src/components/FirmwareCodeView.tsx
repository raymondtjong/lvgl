import React, { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import {
  DEFAULT_FIRMWARE_CONFIG,
  FIRMWARE_FIX_NOTES,
  FirmwareConfig,
  generateFullFirmwareCode,
  generateInputDriverSetupCode,
  generateJetsonJsonContract,
  generateKeyboardSectionCode,
  generateLvConfCode,
  generateNetWorkerSectionCode,
} from '../lvgl/firmwareTemplate';
import {
  generateEspIdfMainC,
  generatePartitionsCsv,
  generateSdkconfigDefaults,
} from '../lvgl/espIdfTemplate';
import {
  generateJetsonUsbDisplayPy,
  generateUsbMainC,
  generateUsbSdkconfigDefaults,
} from '../lvgl/usbDisplayTemplate';

type CodeSection =
  | 'usb_main'
  | 'usb_sdkconfig'
  | 'usb_py'
  | 'idf_main'
  | 'idf_partitions'
  | 'idf_sdkconfig'
  | 'full'
  | 'lv_conf'
  | 'jetson_json'
  | 'keyboard'
  | 'network'
  | 'setup';

interface FirmwareCodeViewProps {
  config: FirmwareConfig;
  onConfigChange: (next: FirmwareConfig) => void;
}

export const FirmwareCodeView: React.FC<FirmwareCodeViewProps> = ({
  config,
  onConfigChange,
}) => {
  const [section, setSection] = useState<CodeSection>('usb_main');
  const [copied, setCopied] = useState(false);

  const usbMainCode = generateUsbMainC();
  const usbSdkconfigCode = generateUsbSdkconfigDefaults();
  const usbPyCode = generateJetsonUsbDisplayPy(config);
  const idfMainCode = generateEspIdfMainC(config);
  const idfPartitionsCode = generatePartitionsCsv();
  const idfSdkconfigCode = generateSdkconfigDefaults();
  const fullCode = generateFullFirmwareCode(config);
  const lvConfCode = generateLvConfCode();
  const jetsonJsonCode = generateJetsonJsonContract(config);

  const activeCode =
    section === 'usb_main'
      ? usbMainCode
      : section === 'usb_sdkconfig'
      ? usbSdkconfigCode
      : section === 'usb_py'
      ? usbPyCode
      : section === 'idf_main'
      ? idfMainCode
      : section === 'idf_partitions'
      ? idfPartitionsCode
      : section === 'idf_sdkconfig'
      ? idfSdkconfigCode
      : section === 'lv_conf'
      ? lvConfCode
      : section === 'jetson_json'
      ? jetsonJsonCode
      : section === 'keyboard'
      ? generateKeyboardSectionCode(config)
      : section === 'network'
      ? generateNetWorkerSectionCode(config)
      : section === 'setup'
      ? generateInputDriverSetupCode(config)
      : fullCode;

  const downloadMeta =
    section === 'usb_main'
      ? { filename: 'main.c', label: 'Unduh USB main.c', content: usbMainCode }
      : section === 'usb_sdkconfig'
      ? { filename: 'sdkconfig.defaults', label: 'Unduh USB sdkconfig', content: usbSdkconfigCode }
      : section === 'usb_py'
      ? { filename: 'xlong_usb_display.py', label: 'Unduh xlong_usb_display.py', content: usbPyCode }
      : section === 'idf_main'
      ? { filename: 'main.c', label: 'Unduh main.c', content: idfMainCode }
      : section === 'idf_partitions'
      ? { filename: 'partitions.csv', label: 'Unduh partitions.csv', content: idfPartitionsCode }
      : section === 'idf_sdkconfig'
      ? { filename: 'sdkconfig.defaults', label: 'Unduh sdkconfig.defaults', content: idfSdkconfigCode }
      : section === 'lv_conf'
      ? { filename: 'lv_conf.h', label: 'Unduh lv_conf.h', content: lvConfCode }
      : section === 'jetson_json'
      ? { filename: 'jetson_json_contract.json', label: 'Unduh JSON', content: jetsonJsonCode }
      : { filename: 'xlong_q_companion_os_v2.ino', label: 'Unduh .ino', content: fullCode };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeCode);
    } catch {
      // Clipboard fallback in restricted preview
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadFile = () => {
    const blob = new Blob([downloadMeta.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = downloadMeta.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-3">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
            Full Firmware 8-Page &amp; Kontrak JSON Jetson
          </h1>
          <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
            Sketch Arduino/ESP32-S3 lengkap (8 halaman kokpit futuristik, animasi 3D SLAM, Quality Sleep 60GHz, Orbbec YOLO &amp; Telegram, daftar wajah + inventory gudang, Home Assistant, Power + Systemd/Thermal Jetson, dan Dark/Bright Mode) beserta spesifikasi JSON untuk Jetson Orin NX.
          </p>

          <div className="pt-2 space-y-3">
            {FIRMWARE_FIX_NOTES.map((note, idx) => (
              <div
                key={note.id}
                className="rounded-[12px] bg-white dark:bg-gradient-to-b dark:from-[#14161D] dark:to-[#0E1015] border border-slate-200 dark:border-white/[0.08] p-4 space-y-1.5 shadow-sm dark:shadow-none"
              >
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {idx + 1}. {note.title}
                </h2>
                <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">{note.problem}</p>
                <p className="text-xs text-slate-800 dark:text-zinc-200 leading-relaxed pt-1">{note.solution}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-[14px] bg-white dark:bg-[#111216] border border-slate-200 dark:border-white/[0.08] overflow-hidden flex flex-col shadow-sm dark:shadow-none">
          {/* Jetson & WiFi Config Parameters */}
          <div className="p-4 border-b border-slate-200 dark:border-white/[0.08] grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="cfg-jetson-host" className="block text-xs text-slate-600 dark:text-zinc-400 mb-1">
                Jetson Host (IP)
              </label>
              <input
                id="cfg-jetson-host"
                type="text"
                value={config.jetsonHost}
                onChange={(e) =>
                  onConfigChange({
                    ...config,
                    jetsonHost: e.target.value,
                  })
                }
                className="w-full h-9 px-2.5 rounded-[8px] bg-slate-50 dark:bg-[#0B0C0E] border border-slate-300 dark:border-white/[0.08] text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-[#EF233C]"
              />
            </div>
            <div>
              <label htmlFor="cfg-jetson-port" className="block text-xs text-slate-600 dark:text-zinc-400 mb-1">
                Jetson Port
              </label>
              <input
                id="cfg-jetson-port"
                type="number"
                value={config.jetsonPort}
                onChange={(e) =>
                  onConfigChange({
                    ...config,
                    jetsonPort: Number(e.target.value) || DEFAULT_FIRMWARE_CONFIG.jetsonPort,
                  })
                }
                className="w-full h-9 px-2.5 rounded-[8px] bg-slate-50 dark:bg-[#0B0C0E] border border-slate-300 dark:border-white/[0.08] text-xs font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:border-[#EF233C]"
              />
            </div>
            <div>
              <label htmlFor="cfg-wifi-ssid" className="block text-xs text-slate-600 dark:text-zinc-400 mb-1">
                Default WiFi SSID
              </label>
              <input
                id="cfg-wifi-ssid"
                type="text"
                value={config.wifiSsid}
                onChange={(e) =>
                  onConfigChange({
                    ...config,
                    wifiSsid: e.target.value,
                  })
                }
                className="w-full h-9 px-2.5 rounded-[8px] bg-slate-50 dark:bg-[#0B0C0E] border border-slate-300 dark:border-white/[0.08] text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-[#EF233C]"
              />
            </div>
          </div>

          {/* Code Tabs & Copy / Download Actions */}
          <div className="px-4 py-2.5 bg-slate-100 dark:bg-[#0D0E12] border-b border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 overflow-x-auto" role="tablist" aria-label="Bagian Kode USB Display, ESP-IDF, Arduino dan JSON">
              {(
                [
                  { id: 'usb_main', label: 'USB main.c (Thin Client)' },
                  { id: 'usb_sdkconfig', label: 'USB sdkconfig.defaults' },
                  { id: 'usb_py', label: 'xlong_usb_display.py' },
                  { id: 'idf_main', label: 'LVGL main.c (IDF v5.5)' },
                  { id: 'idf_partitions', label: 'partitions.csv' },
                  { id: 'idf_sdkconfig', label: 'LVGL sdkconfig.defaults' },
                  { id: 'full', label: 'Full .ino (Legacy)' },
                  { id: 'lv_conf', label: 'lv_conf.h' },
                  { id: 'jetson_json', label: 'Kontrak JSON Jetson' },
                  { id: 'keyboard', label: 'Keyboard & Textarea' },
                  { id: 'network', label: 'net_worker' },
                  { id: 'setup', label: 'setup & Driver' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={section === tab.id}
                  onClick={() => setSection(tab.id)}
                  className={`px-3 py-1.5 rounded-[6px] text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    section === tab.id
                      ? 'bg-[#EF233C] text-white'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-[#18191F]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadFile}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 dark:bg-[#18191F] dark:hover:bg-[#24262E] dark:border-white/[0.08] dark:text-zinc-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{downloadMeta.label}</span>
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-[#EF233C] hover:bg-[#DC1F37] text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Monospace Source Viewer */}
          <pre
            data-testid="firmware-code-pre"
            className="p-4 text-xs font-mono leading-relaxed text-zinc-200 overflow-x-auto max-h-[540px] bg-[#0B0C10]"
          >
            <code>{activeCode}</code>
          </pre>
        </div>
      </div>
    </div>
  );
};
