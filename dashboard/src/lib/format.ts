export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "0";
  return new Intl.NumberFormat("pt-BR").format(value);
}

export function formatDecimal(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "0,0";
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "0%";
  return `${formatDecimal(value, value % 1 === 0 ? 0 : 1)}%`;
}

export function formatDaysInUnit(days: number | null | undefined): string {
  const safe = Math.max(0, Math.floor(days ?? 0));
  if (safe === 0) return "Hoje";
  if (safe === 1) return "1 dia";
  if (safe < 30) return `${safe} dias`;
  const months = Math.floor(safe / 30);
  const remDays = safe % 30;
  if (months < 12) {
    if (remDays === 0) return `${months} ${months === 1 ? "mês" : "meses"}`;
    return `${safe} dias`;
  }
  return `${safe} dias`;
}

export function getInitials(name: string | null | undefined): string {
  if (!name) return "GR";
  const cleaned = name
    .replace(/\|.*$/, "")
    .replace(/^[0-9]+º?\s*[A-Za-zÀ-ÿ]+\.\s*/u, "")
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "GR";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatIsoToBrDate(iso: string | undefined): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

export function slugifyFilename(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 80) || "relatorio-gar";
}

export function getCategoryLabel(cat: string): string {
  switch (cat) {
    case "geral":
      return "Geral G.A.R";
    case "piloto":
      return "Por piloto";
    case "cargo":
      return "Por cargo interno";
    case "qru":
      return "Por tipo de QRU";
    case "apoio":
      return "Por grupamento de apoio";
    default:
      return cat;
  }
}

export function getOrigemLabel(origem: string): string {
  const normalized = origem.toLowerCase();
  if (normalized.includes("solicit") || normalized.includes("aprov")) return "Solicitação aprovada";
  if (normalized.includes("sync") || normalized.includes("discord")) return "Sincronização Discord";
  if (normalized.includes("edicao") || normalized.includes("admin") || normalized.includes("manual")) {
    return "Edição administrativa";
  }
  if (normalized.includes("remoc") || normalized.includes("saida") || normalized.includes("deslig")) {
    return "Desligamento";
  }
  if (normalized.includes("cadastro") || normalized.includes("registro")) return "Cadastro inicial";
  return origem;
}

export function resolveApreensaoPhotoUrl(id: number, temFoto: boolean, fotoUrl: string | null): string {
  if (!temFoto) return "/assets/banner_gar.png";
  if (fotoUrl && fotoUrl.trim().length > 0) return fotoUrl;
  return `/api/apreensoes/${id}/foto`;
}
