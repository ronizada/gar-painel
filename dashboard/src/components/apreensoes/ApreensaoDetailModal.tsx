import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Calendar,
  Car,
  ChevronRight,
  Maximize2,
  Shield,
  Users,
  X,
} from "lucide-react";
import { resolveApreensaoPhotoUrl } from "../../lib/format";
import type { ApreensaoSummary } from "../../types/api";
import { Badge } from "../ui/Badge";
import { BulletinCodeBadge } from "../ui/BulletinCodeBadge";
import { PilotAvatar } from "../ui/PilotAvatar";

interface ApreensaoDetailModalProps {
  apreensao: ApreensaoSummary | null;
  onClose: () => void;
}

export function ApreensaoDetailModal({ apreensao, onClose }: ApreensaoDetailModalProps) {
  const navigate = useNavigate();
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [imgSrc, setImgSrc] = useState("/assets/banner_gar.png");
  const [isFallback, setIsFallback] = useState(true);

  useEffect(() => {
    if (!apreensao) {
      setLightboxOpen(false);
      return;
    }
    setImgSrc(resolveApreensaoPhotoUrl(apreensao.id, apreensao.tem_foto, apreensao.foto_url));
    setIsFallback(!apreensao.tem_foto);
    setLightboxOpen(false);
  }, [apreensao]);

  useEffect(() => {
    if (!apreensao) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (lightboxOpen) setLightboxOpen(false);
        else onClose();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [apreensao, lightboxOpen, onClose]);

  if (!apreensao) return null;

  const isAnulada = apreensao.status === "anulada";

  function goToPilot(discordId: string) {
    onClose();
    navigate(`/pilotos/${discordId}`);
  }

  return (
    <>
      <div
        className="animate-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/68 p-3 backdrop-blur-[2px] sm:p-6"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="apreensao-modal-title"
          className="animate-modal flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-popover)]"
          style={{ boxShadow: "var(--shadow-modal)" }}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3.5">
            <div className="flex min-w-0 items-center gap-2">
              <BulletinCodeBadge
                codigo={apreensao.codigo}
                qrus={apreensao.qrus}
                status={apreensao.status}
              />
              <Badge variant={isAnulada ? "danger" : "active"}>
                {isAnulada ? "Anulada" : "Ativa"}
              </Badge>
              <h2
                id="apreensao-modal-title"
                className="font-display truncate text-sm font-semibold text-[var(--text-primary)] sm:text-base"
              >
                {apreensao.veiculo || "Boletim de apreensão"}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar boletim"
              className="pressable rounded-md p-1.5 text-[var(--text-tertiary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="size-4" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 space-y-5 overflow-y-auto p-5">
            {/* Image Section */}
            <div className="relative overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)]">
              <img
                src={imgSrc}
                alt={`Registro fotográfico ${apreensao.codigo}`}
                onError={() => {
                  if (imgSrc !== "/assets/banner_gar.png") {
                    setImgSrc("/assets/banner_gar.png");
                    setIsFallback(true);
                  }
                }}
                onClick={() => {
                  if (!isFallback) setLightboxOpen(true);
                }}
                className={
                  isFallback
                    ? "h-36 w-full object-cover opacity-80"
                    : "max-h-[340px] w-full cursor-zoom-in object-cover"
                }
              />
              {!isFallback ? (
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  className="pressable absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/75 px-2.5 py-1.5 text-xs font-medium text-white backdrop-blur-sm hover:bg-black/90"
                >
                  <Maximize2 className="size-3.5" />
                  <span>Ampliar foto</span>
                </button>
              ) : (
                <div className="absolute bottom-2.5 right-2.5 rounded-md border border-white/10 bg-black/70 px-2.5 py-1 text-[11px] font-medium text-zinc-200">
                  Sem foto anexada ao boletim
                </div>
              )}
            </div>

            {/* Anulação Notice */}
            {isAnulada && (
              <div
                className="flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-xs"
                style={{
                  backgroundColor: "var(--status-danger-bg)",
                  borderColor: "var(--status-danger-border)",
                  color: "var(--status-danger-text)",
                }}
              >
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <div>
                  <div className="font-semibold">Boletim anulado</div>
                  <p className="mt-0.5 opacity-90">
                    {apreensao.motivo_anulacao || "Motivo de anulação não especificado."}
                  </p>
                </div>
              </div>
            )}

            {/* Unified 2x2 Hairline Metadata Sheet (zero box-in-box clutter) */}
            <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <div className="-mb-px -mr-px grid grid-cols-1 sm:grid-cols-2">
                <div className="border-b border-r border-[var(--border-subtle)] p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-tertiary)]">
                    <Car className="size-3.5" strokeWidth={1.75} />
                    <span>Veículo apreendido</span>
                  </div>
                  <div className="mt-1.5 text-sm font-medium text-[var(--text-primary)]">
                    {apreensao.veiculo || "Não informado"}
                  </div>
                </div>

                <div className="border-b border-r border-[var(--border-subtle)] p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-tertiary)]">
                    <Calendar className="size-3.5" strokeWidth={1.75} />
                    <span>Data e hora (BRT)</span>
                  </div>
                  <div className="font-mono-tabular mt-1.5 text-sm font-medium text-[var(--text-primary)]">
                    {apreensao.data_brt}
                  </div>
                </div>

                <div className="border-b border-r border-[var(--border-subtle)] p-3.5">
                  <div className="text-[11px] font-medium text-[var(--text-tertiary)]">
                    Crimes / QRUs
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {apreensao.qrus.length > 0 ? (
                      apreensao.qrus.map((qru) => (
                        <Badge key={qru} variant="default">
                          {qru}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-xs text-[var(--text-tertiary)]">
                        Nenhum QRU informado
                      </span>
                    )}
                  </div>
                </div>

                <div className="border-b border-r border-[var(--border-subtle)] p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-tertiary)]">
                    <Shield className="size-3.5" strokeWidth={1.75} />
                    <span>Grupamentos de apoio</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {apreensao.apoios.length > 0 ? (
                      apreensao.apoios.map((apoio) => (
                        <Badge key={apoio} variant="outline">
                          {apoio}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-xs text-[var(--text-tertiary)]">
                        Sem apoio externo
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Registrado Por */}
            <div>
              <div className="mb-2 text-[11px] font-medium text-[var(--text-tertiary)]">
                Registrado por
              </div>
              <button
                type="button"
                onClick={() => goToPilot(apreensao.registrado_por.discord_id)}
                className="group flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-left transition-colors duration-100 hover:bg-[var(--bg-hover)]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <PilotAvatar
                    src={apreensao.registrado_por.avatar_url}
                    name={apreensao.registrado_por.apelido}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                      {apreensao.registrado_por.apelido}
                    </div>
                    <div className="font-mono-tabular text-[11px] text-[var(--text-tertiary)]">
                      ID {apreensao.registrado_por.discord_id}
                    </div>
                  </div>
                </div>
                <ChevronRight className="size-4 shrink-0 text-[var(--text-tertiary)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--text-primary)]" />
              </button>
            </div>

            {/* Participantes */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-tertiary)]">
                  <Users className="size-3.5" strokeWidth={1.75} />
                  <span>Equipe participante</span>
                </span>
                <span className="font-mono-tabular text-[11px] text-[var(--text-tertiary)]">
                  {apreensao.participantes.length}{" "}
                  {apreensao.participantes.length === 1 ? "integrante" : "integrantes"}
                </span>
              </div>

              {apreensao.participantes.length === 0 ? (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-4 text-center text-xs text-[var(--text-tertiary)]">
                  Nenhum participante vinculado.
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                  {apreensao.participantes.map((p) => (
                    <button
                      key={p.discord_id}
                      type="button"
                      onClick={() => goToPilot(p.discord_id)}
                      className="group flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors duration-100 hover:bg-[var(--bg-hover)]"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <PilotAvatar src={p.avatar_url} name={p.apelido} size="sm" />
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                            {p.apelido}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-tertiary)]">
                            {p.patente_sigla && <span>{p.patente_sigla}</span>}
                            {p.patente_sigla && p.cargo_interno && <span>·</span>}
                            {p.cargo_interno && <span>{p.cargo_interno}</span>}
                            {!p.cadastrado && (
                              <span className="text-[10px] uppercase tracking-wider opacity-80">
                                Não cadastrado
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="size-4 shrink-0 text-[var(--text-tertiary)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--text-primary)]" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen Lightbox */}
      {lightboxOpen && !isFallback && (
        <div
          className="animate-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/92 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setLightboxOpen(false);
          }}
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            aria-label="Fechar visualização ampliada"
            className="pressable fixed right-4 top-4 flex size-10 items-center justify-center rounded-lg border border-white/15 bg-black/70 text-white hover:bg-white/15"
          >
            <X className="size-5" />
          </button>
          <img
            src={imgSrc}
            alt={`Foto ampliada ${apreensao.codigo}`}
            className="max-h-[92dvh] max-w-[94vw] rounded-lg border border-white/15 object-contain"
          />
          <div className="font-mono-tabular fixed bottom-4 left-1/2 -translate-x-1/2 rounded-lg border border-white/15 bg-black/75 px-3.5 py-1.5 text-xs text-zinc-200">
            {apreensao.codigo} · {apreensao.veiculo} · {apreensao.data_brt}
          </div>
        </div>
      )}
    </>
  );
}
