import { useEffect, useState } from "react";
import { Camera, Clock, Users } from "lucide-react";
import { cn } from "../../lib/cn";
import { resolveApreensaoPhotoUrl } from "../../lib/format";
import type { ApreensaoSummary } from "../../types/api";
import { Badge } from "../ui/Badge";
import { BulletinCodeBadge } from "../ui/BulletinCodeBadge";
import { PilotAvatar } from "../ui/PilotAvatar";

interface ApreensaoCardProps {
  apreensao: ApreensaoSummary;
  onSelect: (apreensao: ApreensaoSummary) => void;
}

export function ApreensaoCard({ apreensao, onSelect }: ApreensaoCardProps) {
  const initialSrc = resolveApreensaoPhotoUrl(apreensao.id, apreensao.tem_foto, apreensao.foto_url);
  const [imgSrc, setImgSrc] = useState(initialSrc);
  const [isFallback, setIsFallback] = useState(!apreensao.tem_foto);

  useEffect(() => {
    setImgSrc(resolveApreensaoPhotoUrl(apreensao.id, apreensao.tem_foto, apreensao.foto_url));
    setIsFallback(!apreensao.tem_foto);
  }, [apreensao.id, apreensao.tem_foto, apreensao.foto_url]);

  const isAnulada = apreensao.status === "anulada";
  const visibleParticipants = apreensao.participantes.slice(0, 4);
  const extraCount = Math.max(0, apreensao.participantes.length - visibleParticipants.length);

  return (
    <article
      onClick={() => onSelect(apreensao)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(apreensao);
        }
      }}
      role="button"
      tabIndex={0}
      className={cn(
        "card-interactive group flex cursor-pointer flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-left",
        isAnulada && "opacity-70"
      )}
    >
      {/* Photo / Banner Header */}
      <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-[var(--border-subtle)] bg-[var(--bg-shell)]">
        <img
          src={imgSrc}
          alt={
            isFallback
              ? `Registro ${apreensao.codigo} sem foto anexada`
              : `Foto da apreensão ${apreensao.codigo} — ${apreensao.veiculo}`
          }
          loading="lazy"
          onError={() => {
            if (imgSrc !== "/assets/banner_gar.png") {
              setImgSrc("/assets/banner_gar.png");
              setIsFallback(true);
            }
          }}
          className={cn(
            "size-full object-cover transition-transform duration-200 group-hover:scale-[1.02]",
            isFallback && "opacity-75"
          )}
        />

        {/* Top badges overlay */}
        <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
          <BulletinCodeBadge
            codigo={apreensao.codigo}
            qrus={apreensao.qrus}
            status={apreensao.status}
            surface="overlay"
          />
          {isAnulada && (
            <span className="rounded-md border border-red-400/30 bg-red-950/85 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-red-200">
              Anulada
            </span>
          )}
        </div>

        {/* Photo status tag */}
        <div className="absolute bottom-2 right-2">
          <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-black/65 px-2 py-0.5 text-[10px] font-medium text-zinc-200 backdrop-blur-sm">
            <Camera className="size-3" />
            {isFallback ? "Sem foto" : "Com foto"}
          </span>
        </div>
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col p-4">
        <h3 className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
          {apreensao.veiculo || "Veículo não informado"}
        </h3>

        <div className="font-mono-tabular mt-1 flex items-center gap-1.5 text-[11px] text-[var(--text-tertiary)]">
          <Clock className="size-3 shrink-0" />
          <span>{apreensao.data_brt}</span>
        </div>

        {/* QRUs & Apoios */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {apreensao.qrus.slice(0, 3).map((qru) => (
            <Badge key={`qru-${qru}`} variant="default">
              {qru}
            </Badge>
          ))}
          {apreensao.qrus.length > 3 && (
            <Badge variant="outline">+{apreensao.qrus.length - 3} QRU</Badge>
          )}
          {apreensao.apoios.slice(0, 2).map((apoio) => (
            <Badge key={`apoio-${apoio}`} variant="outline">
              {apoio}
            </Badge>
          ))}
          {apreensao.apoios.length > 2 && (
            <Badge variant="outline">+{apreensao.apoios.length - 2}</Badge>
          )}
        </div>

        {/* Footer Participants */}
        <div className="mt-auto pt-4">
          <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex -space-x-2">
                {visibleParticipants.map((p) => (
                  <PilotAvatar
                    key={p.discord_id}
                    src={p.avatar_url}
                    name={p.apelido}
                    size="xs"
                    className="ring-2 ring-[var(--bg-surface)]"
                  />
                ))}
              </div>
              <span className="truncate text-[11px] text-[var(--text-secondary)]">
                {apreensao.participantes.length === 0
                  ? "Sem participantes"
                  : apreensao.participantes.length === 1
                    ? apreensao.participantes[0].apelido
                    : `${apreensao.participantes[0].apelido}${
                        extraCount > 0
                          ? ` +${apreensao.participantes.length - 1}`
                          : ` e +${apreensao.participantes.length - 1}`
                      }`}
              </span>
            </div>
            <span className="font-mono-tabular inline-flex shrink-0 items-center gap-1 text-[11px] text-[var(--text-tertiary)]">
              <Users className="size-3" />
              {apreensao.participantes.length}
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}
