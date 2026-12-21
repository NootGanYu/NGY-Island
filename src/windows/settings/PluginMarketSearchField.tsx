import { useRef, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Search, X } from "lucide-react";
import { useTranslation } from "../../i18n";
import "./PluginMarketSearchField.css";

/** Compact filter field in the plugins header row; Esc clears first and blurs when already empty. */
export function PluginMarketSearchField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslation().settings.plugins.market;
  const inputRef = useRef<HTMLInputElement>(null);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Escape" || event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    event.stopPropagation();
    if (value) onChange("");
    else event.currentTarget.blur();
  };

  return (
    <div className="plugin-market-search">
      <Search className="plugin-market-search__icon" size={14} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" />
      <input
        ref={inputRef}
        className="plugin-market-search__input"
        type="text"
        value={value}
        placeholder={t.searchPlaceholder}
        aria-label={t.searchLabel}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
      />
      {value && (
        <button
          type="button"
          className="plugin-market-search__clear"
          aria-label={t.searchClear}
          onClick={() => {
            onChange("");
            inputRef.current?.focus();
          }}
        >
          <X size={12} strokeWidth={2} absoluteStrokeWidth aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
