import type {
  ApreensaoStatusFilter,
  ApreensoesListResponse,
  DashboardResponse,
  GeneratedReportPayload,
  MetaResponse,
  PeriodFilterValue,
  PilotDetailResponse,
  PilotSortOrder,
  PilotStatusFilter,
  PilotosListResponse,
  ReportGenerateRequest,
  SaveReportRequest,
  SavedReportDetail,
  SavedReportsListResponse,
  SyncDiscordResponse,
} from "../types/api";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
    ...init,
  });

  if (!response.ok) {
    let detail = `Erro ${response.status} ao comunicar com o servidor.`;
    try {
      const data = (await response.json()) as { detail?: string; message?: string };
      if (data?.detail) detail = data.detail;
      else if (data?.message) detail = data.message;
    } catch {
      // keep default message
    }
    throw new ApiError(detail, response.status);
  }

  return (await response.json()) as T;
}

function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    sp.set(key, String(value));
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

export const api = {
  getMeta(): Promise<MetaResponse> {
    return requestJson<MetaResponse>("/api/meta");
  },

  getDashboard(period: PeriodFilterValue): Promise<DashboardResponse> {
    const qs = buildQuery({
      periodo: period.periodo,
      inicio: period.periodo === "custom" ? period.inicio : undefined,
      fim: period.periodo === "custom" ? period.fim : undefined,
    });
    return requestJson<DashboardResponse>(`/api/dashboard${qs}`);
  },

  getPilotos(params: {
    q?: string;
    ordenar?: PilotSortOrder;
    cargo_id?: string;
    patente_id?: string;
    status?: PilotStatusFilter;
  }): Promise<PilotosListResponse> {
    const qs = buildQuery(params);
    return requestJson<PilotosListResponse>(`/api/pilotos${qs}`);
  },

  getPilotoDetail(discordId: string): Promise<PilotDetailResponse> {
    return requestJson<PilotDetailResponse>(`/api/pilotos/${encodeURIComponent(discordId)}`);
  },

  getApreensoes(params: {
    q?: string;
    periodo?: PeriodFilterValue["periodo"];
    inicio?: string;
    fim?: string;
    qru_id?: string;
    apoio_id?: string;
    status?: ApreensaoStatusFilter;
    com_foto?: boolean;
    piloto_id?: string;
  }): Promise<ApreensoesListResponse> {
    const qs = buildQuery({
      q: params.q,
      periodo: params.periodo,
      inicio: params.periodo === "custom" ? params.inicio : undefined,
      fim: params.periodo === "custom" ? params.fim : undefined,
      qru_id: params.qru_id,
      apoio_id: params.apoio_id,
      status: params.status,
      com_foto: params.com_foto ? "true" : undefined,
      piloto_id: params.piloto_id,
    });
    return requestJson<ApreensoesListResponse>(`/api/apreensoes${qs}`);
  },

  gerarRelatorio(body: ReportGenerateRequest): Promise<GeneratedReportPayload> {
    return requestJson<GeneratedReportPayload>("/api/relatorios/gerar", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },

  getRelatoriosSalvos(q?: string): Promise<SavedReportsListResponse> {
    const qs = buildQuery({ q });
    return requestJson<SavedReportsListResponse>(`/api/relatorios/salvos${qs}`);
  },

  getRelatorioSalvo(id: number): Promise<SavedReportDetail> {
    return requestJson<SavedReportDetail>(`/api/relatorios/salvos/${id}`);
  },

  salvarRelatorio(body: SaveReportRequest): Promise<SavedReportDetail> {
    return requestJson<SavedReportDetail>("/api/relatorios/salvos", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },

  excluirRelatorioSalvo(id: number): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(`/api/relatorios/salvos/${id}`, {
      method: "DELETE",
    });
  },

  syncDiscord(): Promise<SyncDiscordResponse> {
    return requestJson<SyncDiscordResponse>("/api/sync-discord", {
      method: "POST",
    });
  },
};
