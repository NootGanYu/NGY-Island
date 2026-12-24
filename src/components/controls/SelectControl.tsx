import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown } from "lucide-react";
import "./SelectControl.css";

export type SelectOption<T extends string> = { value: T; label: string };

/** A short menu can extend beyond its scroll viewport into the enclosing panel. */
function placePanelMenu(menu: HTMLElement, button: DOMRect, panel: HTMLElement, scale: number) {
  const bounds = panel.getBoundingClientRect();
  const gap = 6;
  const top = (Math.max(0, bounds.top) - bounds.top) / scale;
  const bottom = (Math.min(window.innerHeight, bounds.bottom) - bounds.top) / scale;
  const height = menu.offsetHeight;
  const below = (button.bottom - bounds.top) / scale + gap;
  const above = (button.top - bounds.top) / scale - gap - height;
  const opensAbove = below + height > bottom;
  const y = Math.max(top, Math.min(opensAbove ? above : below, bottom - height));
  menu.style.top = `${y}px`;
  menu.style.setProperty("--select-menu-enter", opensAbove ? "4px" : "-4px");
  menu.style.setProperty("--select-trigger-left", `${(button.left - bounds.left) / scale}px`);
  menu.style.setProperty("--select-trigger-right", `${(bounds.right - button.right) / scale}px`);
}

/**
 * Dark dropdown in place of a native <select>, whose option list WebView2 draws in the
 * light system style. Keyboard: arrows/Home/End move, Enter or Space picks, Esc closes.
 */
export function SelectControl<T extends string>({
  value,
  options,
  ariaLabel,
  disabled = false,
  onOpen,
  onChange,
}: {
  value: T;
  options: readonly SelectOption<T>[];
  ariaLabel: string;
  disabled?: boolean;
  onOpen?: () => void;
  onChange: (value: T) => void;
}) {
  const listId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const selectedIndex = options.findIndex((option) => option.value === value);
  const optionId = (index: number) => `${listId}-${index}`;

  useEffect(() => {
    if (!isOpen) return;
    // The island can receive a click without focusing the trigger, so blur alone can miss it.
    const closeOutside = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && (triggerRef.current?.contains(target) || menuRef.current?.contains(target))) return;
      setIsOpen(false);
    };
    const close = () => setIsOpen(false);
    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("click", closeOutside, true);
    window.addEventListener("blur", close);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      document.removeEventListener("click", closeOutside, true);
      window.removeEventListener("blur", close);
    };
  }, [isOpen]);

  useLayoutEffect(() => {
    const trigger = triggerRef.current;
    const menu = menuRef.current;
    if (!isOpen || !trigger || !menu) return;
    const viewport = trigger.closest("[data-select-viewport]");
    const panel = trigger.closest<HTMLElement>("[data-select-overlay]");
    const place = () => {
      const button = trigger.getBoundingClientRect();
      const bounds = viewport?.getBoundingClientRect();
      const top = Math.max(0, bounds?.top ?? 0);
      const bottom = Math.min(window.innerHeight, bounds?.bottom ?? window.innerHeight);
      if (button.bottom <= top || button.top >= bottom) {
        setIsOpen(false);
        return;
      }
      const scale = button.height / trigger.offsetHeight || 1;
      if (panel) {
        placePanelMenu(menu, button, panel, scale);
        return;
      }
      const anchor = menu.offsetParent?.getBoundingClientRect() ?? button;
      const above = (anchor.top - top) / scale - 8;
      const below = (bottom - anchor.bottom) / scale - 8;
      const opensAbove = below < Math.min(232, menu.scrollHeight + 2) && above > below;
      menu.toggleAttribute("data-above", opensAbove);
      menu.style.setProperty("--select-menu-height", `${Math.max(0, opensAbove ? above : below)}px`);
    };
    place();
    const resize = new ResizeObserver(place);
    resize.observe(trigger);
    if (viewport) resize.observe(viewport);
    if (panel) {
      resize.observe(panel);
      resize.observe(menu);
    }
    // A panel entrance can move the anchor without resizing it or the scroll pane.
    const afterMotion = (event: Event) => {
      if (event.target instanceof Element && event.target.contains(trigger)) place();
    };
    viewport?.addEventListener("animationend", afterMotion);
    viewport?.addEventListener("animationcancel", afterMotion);
    viewport?.addEventListener("scroll", place);
    window.addEventListener("resize", place);
    return () => {
      resize.disconnect();
      viewport?.removeEventListener("animationend", afterMotion);
      viewport?.removeEventListener("animationcancel", afterMotion);
      viewport?.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [isOpen, options.length]);

  // Scroll the list alone: scrollIntoView also scrolled the island and settings boxes around it (#177).
  useEffect(() => {
    const list = isOpen ? document.getElementById(listId) : null;
    const option = document.getElementById(optionId(activeIndex));
    if (list && option) {
      const bottom = option.offsetTop + option.offsetHeight;
      if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
      else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
    }
    // listId never changes, and optionId only depends on it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, isOpen]);

  const open = () => {
    setActiveIndex(Math.max(selectedIndex, 0));
    setIsOpen(true);
    onOpen?.();
  };
  const choose = (index: number) => {
    setIsOpen(false);
    const option = options[index];
    if (option && option.value !== value) onChange(option.value);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const last = options.length - 1;
    const moves: Record<string, number> = {
      ArrowDown: Math.min(activeIndex + 1, last),
      ArrowUp: Math.max(activeIndex - 1, 0),
      Home: 0,
      End: last,
    };
    if (event.key in moves) {
      event.preventDefault();
      if (isOpen) setActiveIndex(moves[event.key]);
      else open();
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (isOpen) choose(activeIndex);
      else open();
    } else if (event.key === "Escape" && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
    }
  };

  return (
    <div className={`select-control${isOpen ? " select-control--open" : ""}`}>
      <button
        ref={triggerRef}
        type="button"
        className="select-control__trigger"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listId}
        aria-activedescendant={isOpen ? optionId(activeIndex) : undefined}
        disabled={disabled}
        onClick={() => (isOpen ? setIsOpen(false) : open())}
        onKeyDown={handleKeyDown}
        onBlur={() => setIsOpen(false)}
      >
        <span>{options[selectedIndex]?.label ?? ""}</span>
        <ChevronDown className="select-control__chevron" size={15} strokeWidth={2.2} aria-hidden="true" />
      </button>
      {isOpen && (
        <ul ref={menuRef} id={listId} className="select-control__menu" role="listbox" aria-label={ariaLabel}>
          {options.map((option, index) => (
            <li
              key={option.value}
              id={optionId(index)}
              className={`select-control__option${index === activeIndex ? " select-control__option--active" : ""}`}
              role="option"
              aria-selected={option.value === value}
              data-value={option.value}
              onPointerEnter={() => setActiveIndex(index)}
              // Keeps focus on the trigger, so its blur does not close the menu first.
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => choose(index)}
            >
              <span>{option.label}</span>
              {option.value === value && <Check size={14} strokeWidth={2.4} aria-hidden="true" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
