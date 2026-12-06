import React from 'react';
import { Camera, Check, MapPin, Minus, Package, Plus, Trash2 } from 'lucide-react';
import {
  ActiveTextareaId,
  INV_LOC_MAX_LEN,
  INV_NAME_MAX_LEN,
  TelemetryState,
} from '../lvgl/simulatorEngine';

interface LvglInventoryPanelProps {
  telemetry: TelemetryState;
  activeTextarea: ActiveTextareaId;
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
  onAdjustStock: (id: string, delta: number) => void;
  onRemoveInvItem: (id: string) => void;
  onFocusTextarea: (id: Exclude<ActiveTextareaId, null>) => void;
  onKeyboardReady: () => void;
  onKeyboardCancel: () => void;
}

export const LvglInventoryPanel: React.FC<LvglInventoryPanelProps> = ({
  telemetry,
  activeTextarea,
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
  onAdjustStock,
  onRemoveInvItem,
  onFocusTextarea,
  onKeyboardReady,
  onKeyboardCancel,
}) => {
  const totalUnits = telemetry.inventory_items.reduce((acc, it) => acc + it.stock, 0);

  return (
    <div
      className="flex-1 flex gap-2.5 min-h-0 overflow-hidden"
      data-testid="inventory-panel"
    >
      {/* Left: Register New Item (Inputs at TOP clear of global g_kb!) */}
      <section className="w-[344px] rounded-[16px] lv-card p-3 flex flex-col justify-between shrink-0 min-h-0">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[12px] font-semibold tracking-wide lv-text uppercase">
              Daftar Barang &amp; Lokasi
            </h2>
            <span className="text-[10px] font-mono lv-muted">Keyboard g_kb</span>
          </div>

          <input
            type="text"
            data-testid="input-inv-name"
            value={invNameInput}
            maxLength={INV_NAME_MAX_LEN}
            placeholder="Nama barang (mis. Obat Tetes Mata)"
            aria-label="Nama Barang Baru"
            onFocus={() => onFocusTextarea('g_ta_inv_name')}
            onClick={() => onFocusTextarea('g_ta_inv_name')}
            onChange={(e) => onInvNameChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onKeyboardReady();
              if (e.key === 'Escape') onKeyboardCancel();
            }}
            className={`w-full h-[36px] rounded-[9px] lv-input border px-3 text-xs focus:outline-none ${
              activeTextarea === 'g_ta_inv_name'
                ? 'border-[#EF233C] ring-1 ring-[#EF233C]/40'
                : ''
            }`}
          />

          <input
            type="text"
            data-testid="input-inv-loc"
            value={invLocInput}
            maxLength={INV_LOC_MAX_LEN}
            placeholder="Lokasi simpan (mis. Lemari Obat · Rak 2)"
            aria-label="Lokasi Penyimpanan Barang"
            onFocus={() => onFocusTextarea('g_ta_inv_loc')}
            onClick={() => onFocusTextarea('g_ta_inv_loc')}
            onChange={(e) => onInvLocChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onKeyboardReady();
              if (e.key === 'Escape') onKeyboardCancel();
            }}
            className={`w-full h-[36px] rounded-[9px] lv-input border px-3 text-xs focus:outline-none ${
              activeTextarea === 'g_ta_inv_loc'
                ? 'border-[#EF233C] ring-1 ring-[#EF233C]/40'
                : ''
            }`}
          />

          {/* Stock Stepper + Take Item Photo */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-[9px] lv-sub px-1.5 h-[38px] shrink-0">
              <span className="text-[10px] font-mono lv-muted px-1">Stok</span>
              <button
                type="button"
                aria-label="Kurangi stok awal"
                onClick={() => onInvStockInputChange(Math.max(1, invStockInput - 1))}
                className="w-6 h-6 rounded-[6px] lv-tile flex items-center justify-center"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span
                data-testid="inv-stock-input-val"
                className="w-6 text-center text-xs font-mono font-bold lv-text tabular-nums"
              >
                {invStockInput}
              </span>
              <button
                type="button"
                aria-label="Tambah stok awal"
                onClick={() => onInvStockInputChange(Math.min(999, invStockInput + 1))}
                className="w-6 h-6 rounded-[6px] lv-tile flex items-center justify-center"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>

            <button
              type="button"
              data-testid="btn-inv-photo"
              onClick={onCaptureInvPhoto}
              className={`flex-1 h-[38px] rounded-[9px] border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                invPhotoCaptured
                  ? 'bg-[#EF233C]/16 border-[#EF233C] lv-text'
                  : 'lv-tile'
              }`}
            >
              {invPhotoCaptured ? (
                <Check className="w-3.5 h-3.5 text-[#EF233C]" />
              ) : (
                <Camera className="w-3.5 h-3.5 text-[#EF233C]" />
              )}
              <span>{invPhotoCaptured ? 'Foto Terambil' : 'Ambil Foto'}</span>
            </button>
          </div>
        </div>

        {/* Camera Snapshot Preview Box */}
        <div className="rounded-[11px] lv-sub p-2.5 flex items-center gap-3 my-1.5">
          <div className="w-[62px] h-[54px] rounded-[8px] bg-[#0B0C10] border border-[#EF233C]/45 flex items-center justify-center shrink-0 relative overflow-hidden">
            <svg viewBox="0 0 60 52" className="w-full h-full" aria-hidden="true">
              <path
                d="M10 18 V10 H18 M42 10 H50 V18 M50 34 V42 H42 M18 42 H10 V34"
                fill="none"
                stroke="#EF233C"
                strokeWidth="2"
              />
              <rect
                x="19"
                y="17"
                width="22"
                height="18"
                rx="3"
                fill={invPhotoCaptured ? 'rgba(239,35,60,0.28)' : 'none'}
                stroke={invPhotoCaptured ? '#EF233C' : '#8E929C'}
                strokeWidth="1.4"
              />
            </svg>
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold lv-text truncate">
              {invPhotoCaptured ? 'Snapshot Kamera Barang Siap' : 'Kamera Orbbec · Foto Barang'}
            </div>
            <div
              data-testid="inv-status-text"
              className="text-[10px] font-mono lv-muted truncate mt-0.5"
            >
              {invStatusText}
            </div>
          </div>
        </div>

        <button
          type="button"
          data-testid="btn-inv-save"
          onClick={onSaveInvItem}
          className="w-full h-[38px] rounded-[10px] bg-gradient-to-r from-[#EF233C] to-[#CC1930] hover:from-[#F6324B] text-xs font-semibold text-white transition-colors"
        >
          Simpan Barang ke Inventory
        </button>
      </section>

      {/* Right: Warehouse Inventory List + Stock Adjuster + Storage Locations */}
      <section className="flex-1 rounded-[16px] lv-card p-3 flex flex-col min-w-0 min-h-0">
        <div className="flex items-center justify-between mb-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5 text-[#EF233C]" />
            <h2 className="text-[12px] font-semibold lv-text">
              Inventory Gudang ({telemetry.inventory_items.length} item)
            </h2>
          </div>
          <span className="text-[10px] font-mono lv-muted tabular-nums">
            Total {totalUnits} pcs
          </span>
        </div>

        <ul
          data-testid="inventory-list"
          className="flex-1 overflow-y-auto space-y-1.5 pr-0.5 min-h-0"
        >
          {telemetry.inventory_items.map((item) => {
            const isLow = item.stock <= item.min_stock;
            return (
              <li
                key={item.id}
                data-testid={`inv-item-${item.id}`}
                className="rounded-[10px] lv-sub px-2.5 py-2 flex items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold lv-text truncate">
                      {item.name}
                    </span>
                    {isLow && (
                      <span className="text-[9px] font-mono font-bold text-[#EF233C] shrink-0">
                        STOK TIPIS
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 text-[10px] font-mono lv-muted mt-0.5 truncate">
                    <MapPin className="w-3 h-3 text-[#EF233C] shrink-0" />
                    <span className="truncate">{item.location}</span>
                  </div>
                  <div className="text-[9px] font-mono lv-muted mt-0.5 truncate">
                    {item.photo_captured ? `📷 ${item.photo_label}` : 'Tanpa foto'} · {item.updated_at}
                  </div>
                </div>

                {/* Stock Controls + Delete */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={`Kurangi stok ${item.name}`}
                    onClick={() => onAdjustStock(item.id, -1)}
                    className="w-6 h-6 rounded-[6px] lv-tile flex items-center justify-center"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span
                    className={`w-7 text-center text-xs font-mono font-bold tabular-nums ${
                      isLow ? 'text-[#EF233C]' : 'lv-text'
                    }`}
                  >
                    {item.stock}
                  </span>
                  <button
                    type="button"
                    aria-label={`Tambah stok ${item.name}`}
                    onClick={() => onAdjustStock(item.id, 1)}
                    className="w-6 h-6 rounded-[6px] lv-tile flex items-center justify-center"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Hapus ${item.name}`}
                    onClick={() => onRemoveInvItem(item.id)}
                    className="w-6 h-6 rounded-[6px] lv-muted hover:text-[#EF233C] flex items-center justify-center ml-0.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
};
