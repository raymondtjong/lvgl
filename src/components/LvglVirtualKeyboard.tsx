import React from 'react';
import { Check, Delete, KeyboardOff } from 'lucide-react';
import { KeyboardMode } from '../lvgl/simulatorEngine';

interface LvglVirtualKeyboardProps {
  visible: boolean;
  mode: KeyboardMode;
  targetName: string;
  onModeChange: (mode: KeyboardMode) => void;
  onKeyPress: (key: string) => void;
  onReady: () => void;
  onCancel: () => void;
}

const ROWS_LOWER = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm'],
];

const ROWS_UPPER = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['Z', 'X', 'C', 'V', 'B', 'N', 'M'],
];

const ROWS_SYMBOL = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['-', '_', '.', ',', ':', '/', '@', '#', '+'],
  ['(', ')', '!', '?', '\'', '"', '*'],
];

export const LvglVirtualKeyboard: React.FC<LvglVirtualKeyboardProps> = ({
  visible,
  mode,
  targetName,
  onModeChange,
  onKeyPress,
  onReady,
  onCancel,
}) => {
  if (!visible) return null;

  const rows =
    mode === 'upper' ? ROWS_UPPER : mode === 'symbol' ? ROWS_SYMBOL : ROWS_LOWER;

  const preventBlur = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  const toggleShift = () => {
    onModeChange(mode === 'upper' ? 'lower' : 'upper');
  };

  const toggleSymbol = () => {
    onModeChange(mode === 'symbol' ? 'lower' : 'symbol');
  };

  const keyBaseClass =
    'h-full rounded-[6px] bg-[var(--lv-kb-key)] border border-[var(--lv-kb-key-border)] lv-text text-sm font-medium hover:opacity-90 active:bg-[#EF233C] active:border-[#EF233C] active:text-white transition-colors flex items-center justify-center focus-visible:outline-2 focus-visible:outline-[#EF233C]';

  const altKeyClass =
    'rounded-[6px] bg-[var(--lv-kb-key-alt)] border border-[var(--lv-kb-key-border)] lv-text hover:opacity-90 active:bg-[#EF233C] active:text-white transition-colors shrink-0 flex items-center justify-center';

  return (
    <div
      role="region"
      aria-label={`Keyboard Virtual LVGL (${targetName})`}
      data-testid="lvgl-keyboard"
      onMouseDown={preventBlur}
      className="absolute inset-x-0 bottom-0 z-30 h-[220px] bg-[var(--lv-kb-bg)] border-t border-[#EF233C] shadow-[0_-10px_28px_rgba(0,0,0,0.35)] px-2.5 pt-2 pb-2.5 flex flex-col justify-between select-none"
    >
      {/* Row 1 */}
      <div className="grid grid-cols-10 gap-1.5 flex-1 max-h-[44px]">
        {rows[0].map((ch) => (
          <button
            key={ch}
            type="button"
            aria-label={`Tombol ${ch}`}
            onMouseDown={preventBlur}
            onClick={() => onKeyPress(ch)}
            className={keyBaseClass}
          >
            {ch}
          </button>
        ))}
      </div>

      {/* Row 2 */}
      <div className="grid grid-cols-9 gap-1.5 px-5 flex-1 max-h-[44px]">
        {rows[1].map((ch) => (
          <button
            key={ch}
            type="button"
            aria-label={`Tombol ${ch}`}
            onMouseDown={preventBlur}
            onClick={() => onKeyPress(ch)}
            className={keyBaseClass}
          >
            {ch}
          </button>
        ))}
      </div>

      {/* Row 3: Shift + Letters + Backspace */}
      <div className="flex items-stretch gap-1.5 flex-1 max-h-[44px]">
        <button
          type="button"
          aria-label={mode === 'upper' ? 'Huruf Kecil' : 'Huruf Kapital'}
          onMouseDown={preventBlur}
          onClick={toggleShift}
          className={`w-[84px] rounded-[6px] border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center justify-center ${
            mode === 'upper'
              ? 'bg-[#EF233C] border-[#EF233C] text-white'
              : 'bg-[var(--lv-kb-key-alt)] border-[var(--lv-kb-key-border)] lv-text hover:opacity-90'
          }`}
        >
          {mode === 'upper' ? 'ABC' : 'Shift'}
        </button>

        <div className="grid grid-cols-7 gap-1.5 flex-1">
          {rows[2].map((ch) => (
            <button
              key={ch}
              type="button"
              aria-label={`Tombol ${ch}`}
              onMouseDown={preventBlur}
              onClick={() => onKeyPress(ch)}
              className={keyBaseClass}
            >
              {ch}
            </button>
          ))}
        </div>

        <button
          type="button"
          aria-label="Hapus Karakter"
          onMouseDown={preventBlur}
          onClick={() => onKeyPress('BACKSPACE')}
          className={`w-[84px] ${altKeyClass}`}
        >
          <Delete className="w-4 h-4" />
        </button>
      </div>

      {/* Row 4: Mode 1#, Hide KB, Space, Clear, Enter/OK */}
      <div className="flex items-stretch gap-1.5 flex-1 max-h-[44px]">
        <button
          type="button"
          aria-label={mode === 'symbol' ? 'Mode Huruf' : 'Mode Angka dan Simbol'}
          onMouseDown={preventBlur}
          onClick={toggleSymbol}
          className={`w-[76px] rounded-[6px] border text-xs font-mono font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center justify-center ${
            mode === 'symbol'
              ? 'bg-[#EF233C] border-[#EF233C] text-white'
              : 'bg-[var(--lv-kb-key-alt)] border-[var(--lv-kb-key-border)] lv-text hover:opacity-90'
          }`}
        >
          {mode === 'symbol' ? 'abc' : '123'}
        </button>

        <button
          type="button"
          aria-label="Tutup Keyboard"
          onMouseDown={preventBlur}
          onClick={onCancel}
          className={`w-[62px] ${altKeyClass}`}
        >
          <KeyboardOff className="w-4 h-4" />
        </button>

        <button
          type="button"
          aria-label="Spasi"
          onMouseDown={preventBlur}
          onClick={() => onKeyPress('SPACE')}
          className="flex-1 rounded-[6px] bg-[var(--lv-kb-key)] border border-[var(--lv-kb-key-border)] text-xs lv-muted font-medium hover:opacity-90 active:bg-[#EF233C] active:text-white transition-colors flex items-center justify-center"
        >
          Spasi
        </button>

        <button
          type="button"
          aria-label="Bersihkan Teks"
          onMouseDown={preventBlur}
          onClick={() => onKeyPress('CLEAR')}
          className={`w-[72px] text-xs font-medium whitespace-nowrap ${altKeyClass}`}
        >
          Hapus
        </button>

        <button
          type="button"
          aria-label="Selesai dan Simpan"
          onMouseDown={preventBlur}
          onClick={onReady}
          className="w-[106px] rounded-[6px] bg-[#EF233C] border border-[#EF233C] text-white text-xs font-semibold hover:bg-[#DC1F37] active:bg-[#B9182C] transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5"
        >
          <Check className="w-4 h-4" />
          <span>Enter</span>
        </button>
      </div>
    </div>
  );
};
