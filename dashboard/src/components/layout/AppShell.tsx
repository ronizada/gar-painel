import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  ChevronRight,
  FileText,
  LayoutDashboard,
  Menu,
  Moon,
  Search,
  ShieldAlert,
  Sun,
  Users,
  X,
} from "lucide-react";
import { cn } from "../../lib/cn";
import { api } from "../../lib/api";
import { formatNumber } from "../../lib/format";
import { useTheme } from "../../context/ThemeContext";
import { useMeta } from "../../context/MetaContext";
import type { ApreensaoSummary, PilotSummary } from "../../types/api";
import { PilotAvatar } from "../ui/PilotAvatar";
import { SyncButton } from "../ui/SyncButton";
import { ApreensaoDetailModal } from "../apreensoes/ApreensaoDetailModal";

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/pilotos", label: "Pilotos", icon: Users },
  { to: "/apreensoes", label: "Apreensões", icon: ShieldAlert },
  { to: "/relatorios", label: "Relatórios", icon: FileText },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const { meta, setBreadcrumbDetail } = useMeta();

  const [mobileOpen, setMobileOpen] = useState(false);

  // Global sidebar quick search (Ref 1 style + Ctrl/Cmd+K)
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchPilots, setSearchPilots] = useState<PilotSummary[]>([]);
  const [searchApreensoes, setSearchApreensoes] = useState<ApreensaoSummary[]>([]);
  const [selectedApreensao, setSelectedApreensao] = useState<ApreensaoSummary | null>(null);

  const searchBoxRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMobileOpen(false);
    setSearchOpen(false);
    if (!pathname.startsWith("/pilotos/")) {
      setBreadcrumbDetail(null);
    }
  }, [pathname, setBreadcrumbDetail]);

  // Global keyboard shortcuts: Ctrl/Cmd+K to focus sidebar search, Escape to close
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === "Escape") {
        if (searchOpen) setSearchOpen(false);
        if (mobileOpen) setMobileOpen(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen, searchOpen]);

  // Close search popover on click outside
  useEffect(() => {
    if (!searchOpen) return;
    function onMouseDown(e: MouseEvent) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    }
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [searchOpen]);

  // Debounced search query
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchPilots([]);
      setSearchApreensoes([]);
      setSearchLoading(false);
      return;
    }

    let cancelled = false;
    setSearchLoading(true);
    const timer = window.setTimeout(() => {
      Promise.all([
        api.getPilotos({ q: trimmed, status: "todos", ordenar: "hierarquia" }).catch(() => ({
          total: 0,
          pilotos: [],
        })),
        api.getApreensoes({ q: trimmed, periodo: "all", status: "todas" }).catch(() => ({
          total: 0,
          apreensoes: [],
        })),
      ]).then(([pRes, aRes]) => {
        if (cancelled) return;
        setSearchPilots(pRes.pilotos.slice(0, 5));
        setSearchApreensoes(aRes.apreensoes.slice(0, 5));
        setSearchLoading(false);
      });
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  function renderSidebarContent(isMobile?: boolean) {
    return (
      <div className="flex h-full flex-col bg-[var(--bg-shell)]">
        {/* Top Brand Row — Ref 1 & Ref 2 minimalist header */}
        <div className="flex shrink-0 items-center justify-between px-4 pb-3 pt-4">
          <Link to="/" className="group flex min-w-0 items-center gap-2.5">
            <div className="flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-full ring-1 ring-[var(--border-default)]">
              <img
                src="/assets/brasao_circular_gar.png"
                alt="Brasão G.A.R"
                className="size-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-display text-sm font-bold leading-none tracking-wider text-[var(--text-primary)]">
                  G.A.R
                </span>
                <span className="font-mono-tabular text-[10px] font-medium text-[var(--text-tertiary)]">
                  1º BPM
                </span>
              </div>
              <div className="mt-0.5 truncate text-[10px] text-[var(--text-tertiary)]">
                Painel Tático
              </div>
            </div>
          </Link>

          {isMobile && (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Fechar menu"
              className="pressable rounded-md p-1.5 text-[var(--text-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="size-4" />
            </button>
          )}
        </div>

        {/* Global Sidebar Search — Ref 1 style */}
        <div ref={isMobile ? undefined : searchBoxRef} className="relative px-3 pb-3">
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-2.5 size-3.5 text-[var(--text-tertiary)]"
              strokeWidth={1.75}
            />
            <input
              ref={isMobile ? undefined : searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              onFocus={() => setSearchOpen(true)}
              placeholder="Buscar..."
              aria-label="Busca global por piloto, código ou veículo"
              className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] pl-8 pr-11 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] transition-colors duration-150 hover:border-[var(--border-default)] focus:border-[var(--border-strong)] focus:bg-[var(--bg-surface)] focus:outline-none"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSearchOpen(false);
                }}
                aria-label="Limpar busca"
                className="absolute right-2 rounded p-0.5 text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
              >
                <X className="size-3" />
              </button>
            ) : (
              <kbd className="font-mono-tabular pointer-events-none absolute right-2 hidden items-center rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1 py-0.5 text-[9px] font-medium text-[var(--text-tertiary)] sm:inline-flex">
                ⌘K
              </kbd>
            )}
          </div>

          {/* Search Results Popover */}
          {searchOpen && searchQuery.trim().length > 0 && (
            <div
              className={cn(
                "animate-popover z-50 mt-1.5 overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-popover)]",
                isMobile
                  ? "relative w-full"
                  : "absolute left-3 top-full w-[310px] origin-top-left"
              )}
              style={{ boxShadow: "var(--shadow-popover)" }}
            >
              <div className="max-h-96 overflow-y-auto p-1.5">
                {searchLoading && searchPilots.length === 0 && searchApreensoes.length === 0 ? (
                  <div className="px-3 py-6 text-center text-xs text-[var(--text-tertiary)]">
                    Buscando registros...
                  </div>
                ) : searchPilots.length === 0 && searchApreensoes.length === 0 ? (
                  <div className="px-3 py-6 text-center text-xs text-[var(--text-tertiary)]">
                    Nenhum piloto ou boletim encontrado para "{searchQuery.trim()}".
                  </div>
                ) : (
                  <>
                    {searchPilots.length > 0 && (
                      <div className="mb-1">
                        <div className="px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[var(--text-tertiary)]">
                          Pilotos
                        </div>
                        {searchPilots.map((pilot) => (
                          <button
                            key={pilot.discord_id}
                            type="button"
                            onClick={() => {
                              setSearchOpen(false);
                              setSearchQuery("");
                              navigate(`/pilotos/${pilot.discord_id}`);
                            }}
                            className="flex w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors duration-100 hover:bg-[var(--bg-hover)]"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <PilotAvatar
                                src={pilot.avatar_url}
                                name={pilot.apelido_oficial}
                                size="xs"
                              />
                              <div className="min-w-0">
                                <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                                  {pilot.apelido_oficial}
                                </div>
                                <div className="truncate text-[11px] text-[var(--text-tertiary)]">
                                  {pilot.cargo_interno?.nome || pilot.patente?.nome || "Integrante"}
                                </div>
                              </div>
                            </div>
                            <span className="font-mono-tabular shrink-0 text-[11px] text-[var(--text-tertiary)]">
                              {formatNumber(pilot.stats.total)} apr.
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {searchApreensoes.length > 0 && (
                      <div>
                        <div className="px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[var(--text-tertiary)]">
                          Boletins de apreensão
                        </div>
                        {searchApreensoes.map((ap) => (
                          <button
                            key={ap.id}
                            type="button"
                            onClick={() => {
                              setSearchOpen(false);
                              setSearchQuery("");
                              setSelectedApreensao(ap);
                            }}
                            className="flex w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors duration-100 hover:bg-[var(--bg-hover)]"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono-tabular text-[11px] font-semibold text-[var(--text-primary)]">
                                  {ap.codigo}
                                </span>
                                <span className="truncate text-xs text-[var(--text-secondary)]">
                                  {ap.veiculo}
                                </span>
                              </div>
                              <div className="font-mono-tabular truncate text-[10px] text-[var(--text-tertiary)]">
                                {ap.data_brt}
                              </div>
                            </div>
                            <ChevronRight className="size-3.5 shrink-0 text-[var(--text-tertiary)]" />
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Navigation — Ref 1 & Ref 2 tonal active pill, zero harsh borders */}
        <nav aria-label="Navegação principal" className="flex-1 space-y-0.5 overflow-y-auto px-3 py-1">
          <div className="px-2.5 pb-1.5 pt-1 text-[11px] font-medium text-[var(--text-tertiary)]">
            Operacional
          </div>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    "pressable group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors duration-150",
                    isActive
                      ? "text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  )
                }
                style={({ isActive }) =>
                  isActive
                    ? {
                        backgroundColor: "var(--nav-active-bg)",
                        boxShadow: "var(--nav-active-shadow)",
                      }
                    : undefined
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      strokeWidth={1.75}
                      className={cn(
                        "size-4 shrink-0 transition-colors duration-150",
                        isActive
                          ? "text-[var(--text-primary)]"
                          : "text-[var(--text-tertiary)] group-hover:text-[var(--text-secondary)]"
                      )}
                    />
                    <span className="truncate">{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* Minimal Footer — ZERO stacked bordered boxes */}
        <div className="shrink-0 space-y-2.5 border-t border-[var(--border-subtle)] px-3.5 py-3.5">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="inline-block size-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: "var(--status-active-text)", opacity: 0.85 }}
                title="Unidade conectada"
              />
              <span className="truncate text-xs font-medium text-[var(--text-secondary)]">
                {meta?.guild_name || "G.A.R · 1º BPM"}
              </span>
            </div>
            <span className="font-mono-tabular shrink-0 text-[11px] text-[var(--text-tertiary)]">
              {meta ? `${meta.total_pilotos_ativos} ativos` : "—"}
            </span>
          </div>

          <div
            role="group"
            aria-label="Alternar tema da interface"
            className="grid grid-cols-2 gap-0.5 rounded-lg bg-[var(--bg-muted)] p-0.5"
          >
            <button
              type="button"
              onClick={() => setTheme("dark")}
              aria-pressed={theme === "dark"}
              className={cn(
                "pressable flex h-7 items-center justify-center gap-1.5 rounded-md text-[11px] font-medium transition-colors duration-150",
                theme === "dark"
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]"
              )}
              style={
                theme === "dark"
                  ? {
                      backgroundColor: "var(--segment-active-bg)",
                      boxShadow: "var(--segment-active-shadow)",
                    }
                  : undefined
              }
            >
              <Moon className="size-[13px]" strokeWidth={1.75} />
              <span>Escuro</span>
            </button>

            <button
              type="button"
              onClick={() => setTheme("light")}
              aria-pressed={theme === "light"}
              className={cn(
                "pressable flex h-7 items-center justify-center gap-1.5 rounded-md text-[11px] font-medium transition-colors duration-150",
                theme === "light"
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]"
              )}
              style={
                theme === "light"
                  ? {
                      backgroundColor: "var(--segment-active-bg)",
                      boxShadow: "var(--segment-active-shadow)",
                    }
                  : undefined
              }
            >
              <Sun className="size-[13px]" strokeWidth={1.75} />
              <span>Claro</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[var(--bg-shell)] text-[var(--text-primary)]">
      {/* Desktop Sidebar — flush on shell floor, ZERO vertical seam */}
      <aside className="hidden w-[240px] shrink-0 lg:block">{renderSidebarContent(false)}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="animate-backdrop fixed inset-0 z-40 flex bg-black/60 backdrop-blur-[2px] lg:hidden"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileOpen(false);
          }}
        >
          <aside
            className="h-dvh w-64 max-w-[82vw] border-r border-[var(--border-subtle)]"
            style={{ boxShadow: "var(--shadow-modal)" }}
          >
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Elevated Inset Canvas — soft shadow-driven depth, ZERO harsh borders */}
      <div
        className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)] lg:my-2.5 lg:mr-2.5 lg:rounded-2xl lg:border lg:border-[var(--border-subtle)]"
        style={{ boxShadow: "var(--shadow-canvas)" }}
      >
        {/* Mobile-only navigation bar */}
        <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 lg:hidden">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Abrir menu de navegação"
              className="pressable flex size-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <Menu className="size-4" />
            </button>
            <div className="flex items-center gap-2">
              <img
                src="/assets/brasao_circular_gar.png"
                alt="G.A.R"
                className="size-5 rounded-full object-cover"
              />
              <span className="font-display text-sm font-bold tracking-wider text-[var(--text-primary)]">
                G.A.R
              </span>
            </div>
          </div>
          <SyncButton compact />
        </div>

        {/* Scrollable Workspace Content — full fluid width, zero wasted side gutters */}
        <main className="flex-1 overflow-y-auto px-5 py-5 sm:px-7 sm:py-6 lg:px-8">
          <div className="w-full">{children}</div>
        </main>
      </div>

      {/* Global Search Apreensao Modal */}
      <ApreensaoDetailModal
        apreensao={selectedApreensao}
        onClose={() => setSelectedApreensao(null)}
      />
    </div>
  );
}
