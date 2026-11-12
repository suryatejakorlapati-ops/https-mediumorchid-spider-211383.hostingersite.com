import { useEffect, useRef, useState } from "react";
import { FiLoader, FiSearch } from "react-icons/fi";
import api, { apiAsset, apiMessage } from "../lib/api";

const configuredMinLength = Number(import.meta.env.VITE_SEARCH_MIN_LENGTH);
const MIN_QUERY_LENGTH = Number.isFinite(configuredMinLength) ? Math.max(1, Math.min(configuredMinLength, 5)) : 2;
const configuredDebounce = Number(import.meta.env.VITE_SEARCH_DEBOUNCE_MS);
const DEBOUNCE_MS = Number.isFinite(configuredDebounce) ? Math.max(100, Math.min(configuredDebounce, 1000)) : 250;

function HighlightMatch({ text, query }) {
  const terms = query.trim().split(/\s+/).filter(Boolean).sort((a, b) => b.length - a.length);
  if (!terms.length) return text;
  const matcher = new RegExp(`(${terms.map(term => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "ig");
  return text.split(matcher).map((part, index) => terms.some(term => part.toLocaleLowerCase() === term.toLocaleLowerCase())
    ? <mark key={index} className="rounded bg-amber-100 px-0.5 text-inherit">{part}</mark>
    : part);
}

export default function SearchBar({ value = "", onChange, onSubmit, onSelect, compact = false }) {
  const [open, setOpen] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef(null);
  const requestId = useRef(0);
  const inputId = compact ? "mobile-site-search" : "site-search";
  const listId = `${inputId}-suggestions`;
  const query = value.replace(/\s+/g, " ").trim();

  useEffect(() => {
    const closeOutside = event => {
      if (!containerRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);

  useEffect(() => {
    const currentRequest = ++requestId.current;
    if (!open || query.length < MIN_QUERY_LENGTH) {
      setSuggestions([]);
      setLoading(false);
      setError("");
      setActiveIndex(-1);
      return undefined;
    }

    const controller = new AbortController();
    setLoading(true);
    setError("");
    setActiveIndex(-1);
    const timer = window.setTimeout(async () => {
      try {
        const { data } = await api.get("/search/suggestions", {
          params: { q: query },
          signal: controller.signal,
        });
        if (requestId.current === currentRequest) setSuggestions(data.suggestions || []);
      } catch (requestError) {
        if (!controller.signal.aborted && requestId.current === currentRequest) {
          setSuggestions([]);
          setError(apiMessage(requestError));
        }
      } finally {
        if (requestId.current === currentRequest) setLoading(false);
      }
    }, DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  function select(item) {
    setOpen(false);
    setActiveIndex(-1);
    onSelect?.(item);
  }

  function handleKeyDown(event) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      if (suggestions.length) setActiveIndex(index => index < 0 ? 0 : (index + 1) % suggestions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (suggestions.length) setActiveIndex(index => index <= 0 ? suggestions.length - 1 : index - 1);
    } else if (event.key === "Escape") {
      setOpen(false);
      setActiveIndex(-1);
    } else if (event.key === "Enter" && open && activeIndex >= 0 && suggestions[activeIndex]) {
      event.preventDefault();
      select(suggestions[activeIndex]);
    }
  }

  return <div ref={containerRef} className="relative w-full">
    <form className="w-full" role="search" onSubmit={event => { event.preventDefault(); setOpen(false); onSubmit?.(); }}>
      <label htmlFor={inputId} className="sr-only">Search manufacturers, products, and categories</label>
      <div className="relative">
        <FiSearch className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-lg text-sky-600" aria-hidden="true" />
        <input
          id={inputId}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open && query.length >= MIN_QUERY_LENGTH}
          aria-controls={listId}
          aria-activedescendant={activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
          autoComplete="off"
          value={value}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          onChange={event => { onChange?.(event.target.value); setOpen(true); }}
          className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-11 pr-10 text-sm text-slate-900 outline-none transition focus:border-sky-400 focus:bg-white focus:ring-4 focus:ring-sky-100"
          placeholder="Search manufacturers, products, categories..."
        />
        {loading && <FiLoader className="absolute right-4 top-1/2 -translate-y-1/2 animate-spin text-sky-600" aria-label="Searching" />}
      </div>
    </form>

    {open && query.length >= MIN_QUERY_LENGTH && <div id={listId} role="listbox" aria-label="Search suggestions" className="absolute inset-x-0 top-full z-[100] mt-2 max-h-[min(70vh,28rem)] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl">
      {loading && !suggestions.length && <p className="px-4 py-5 text-center text-sm text-slate-500">Searching manufacturers, products, and categories...</p>}
      {!loading && error && <p role="status" className="px-4 py-5 text-center text-sm text-red-600">Suggestions are temporarily unavailable. Press Enter to see product results.</p>}
      {!loading && !error && !suggestions.length && <p role="status" className="px-4 py-5 text-center text-sm text-slate-500">No matching manufacturers, products, or categories.</p>}
      {suggestions.map((item, index) => <button
        id={`${listId}-${index}`}
        key={`${item.type}:${item.id}`}
        type="button"
        role="option"
        aria-selected={activeIndex === index}
        onMouseEnter={() => setActiveIndex(index)}
        onMouseDown={event => event.preventDefault()}
        onClick={() => select(item)}
        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${activeIndex === index ? "bg-sky-50" : "hover:bg-slate-50"}`}
      >
        {item.imageUrl ? <img src={apiAsset(item.imageUrl)} alt="" loading="lazy" className="size-10 shrink-0 rounded-lg border border-slate-100 bg-white object-contain p-1" /> : <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-lg bg-slate-100 text-sky-700"><FiSearch /></span>}
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-slate-900"><HighlightMatch text={item.name} query={query} /></span>{item.subtitle && <span className="mt-0.5 block truncate text-xs text-slate-500">{item.subtitle}</span>}</span>
        <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-600">{item.type}</span>
      </button>)}
    </div>}
  </div>;
}
