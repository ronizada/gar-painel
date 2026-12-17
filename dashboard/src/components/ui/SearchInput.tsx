import { forwardRef } from "react";
import { Search, X } from "lucide-react";
import { cn } from "../../lib/cn";

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  ariaLabel?: string;
  onFocus?: () => void;
  onBlur?: () => void;
  loading?: boolean;
}

export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(
  function SearchInput(
    {
      value,
      onChange,
      placeholder = "Pesquisar...",
      className,
      inputClassName,
      ariaLabel,
      onFocus,
      onBlur,
      loading = false,
    },
    ref
  ) {
    return (
      <div className={cn("relative flex items-center", className)}>
        <Search
          className="pointer-events-none absolute left-3 size-3.5 text-[var(--text-tertiary)]"
          strokeWidth={1.75}
        />
        <input
          ref={ref}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={onFocus}
          onBlur={onBlur}
          placeholder={placeholder}
          aria-label={ariaLabel || placeholder}
          className={cn(
            "h-[34px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] pl-8 pr-8 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)]",
            "transition-colors duration-150 hover:border-[var(--border-default)] focus:border-[var(--border-strong)] focus:bg-[var(--bg-surface)] focus:outline-none",
            inputClassName
          )}
        />
        {loading ? (
          <span
            aria-hidden="true"
            className="absolute right-2.5 size-3.5 animate-spin rounded-full border-2 border-[var(--border-strong)] border-t-[var(--text-primary)]"
          />
        ) : value ? (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label="Limpar pesquisa"
            className="pressable absolute right-2 rounded p-0.5 text-[var(--text-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="size-3.5" />
          </button>
        ) : null}
      </div>
    );
  }
);
