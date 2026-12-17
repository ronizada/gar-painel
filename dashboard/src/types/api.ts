export type PeriodType = "24h" | "7d" | "30d" | "all" | "custom";

export interface PeriodFilterValue {
  periodo: PeriodType;
  inicio?: string; // YYYY-MM-DD
  fim?: string; // YYYY-MM-DD
}

export interface PatenteMeta {
  id: number;
  nome: string;
  sigla: string;
  ordem: number;
}

export interface CargoInternoMeta {
  id: number;
  nome: string;
  ordem: number;
}

export interface SimpleCatalogItem {
  id: number;
  nome: string;
}

export interface MetaResponse {
  guild_id: string | null;
  guild_name: string;
  total_pilotos_ativos: number;
  patentes: PatenteMeta[];
  cargos_internos: CargoInternoMeta[];
  qrus: SimpleCatalogItem[];
  apoios: SimpleCatalogItem[];
}

export interface PeriodInfo {
  tipo: string;
  label: string;
  inicio_iso: string | null;
  fim_iso: string | null;
}

export interface DashboardKpis {
  total_pilotos_ativos: number;
  total_pilotos_inativos: number;
  total_apreensoes: number;
  total_apreensoes_anuladas: number;
  apreensoes_hoje: number;
  apreensoes_semana: number;
  pilotos_com_apreensao: number;
  taxa_atividade_pct: number;
  media_por_piloto: number;
}

export interface CargoCountItem {
  id: number | null;
  nome: string;
  ordem: number;
  quantidade: number;
}

export interface PatenteCountItem {
  id: number | null;
  nome: string;
  sigla: string;
  ordem: number;
  quantidade: number;
}

export interface TopPilotoItem {
  posicao: number;
  discord_id: string;
  apelido_oficial: string;
  nome_rp: string;
  passaporte_id: string;
  avatar_url: string | null;
  patente: string | null;
  patente_sigla: string | null;
  cargo_interno: string | null;
  total_apreensoes: number;
  cadastrado: boolean;
}

export interface NamedCountItem {
  nome: string;
  quantidade: number;
}

export interface VehicleCountItem {
  veiculo: string;
  quantidade: number;
}

export interface TimeSeriesPoint {
  data: string;
  iso: string;
  quantidade: number;
}

export interface ApreensaoRegistrador {
  discord_id: string;
  apelido: string;
  avatar_url: string | null;
}

export interface ApreensaoParticipante {
  discord_id: string;
  apelido: string;
  patente_sigla: string | null;
  cargo_interno: string | null;
  avatar_url: string | null;
  cadastrado: boolean;
}

export interface ApreensaoSummary {
  id: number;
  numero_registro: number;
  codigo: string;
  veiculo: string;
  data_hora: string;
  data_brt: string;
  status: "ativa" | "anulada";
  tem_foto: boolean;
  foto_url: string | null;
  qrus: string[];
  qru_outro?: string | null;
  apoios: string[];
  registrado_por: ApreensaoRegistrador;
  participantes: ApreensaoParticipante[];
  motivo_anulacao: string | null;
}

export interface DashboardResponse {
  periodo: PeriodInfo;
  kpis: DashboardKpis;
  por_cargo: CargoCountItem[];
  por_patente: PatenteCountItem[];
  top_pilotos: TopPilotoItem[];
  por_qru: NamedCountItem[];
  por_veiculo: VehicleCountItem[];
  por_apoio: NamedCountItem[];
  serie_temporal: TimeSeriesPoint[];
  recentes: ApreensaoSummary[];
}

export interface PilotStats {
  hoje: number;
  semana: number;
  mes_30d: number;
  total: number;
}

export interface PilotSummary {
  id: number | null;
  discord_id: string;
  discord_username: string | null;
  apelido_discord: string | null;
  apelido_oficial: string;
  nome_rp: string;
  passaporte_id: string;
  avatar_url: string | null;
  patente: PatenteMeta | null;
  cargo_interno: CargoInternoMeta | null;
  ativo: boolean;
  criado_em: string | null;
  criado_em_brt: string | null;
  dias_no_grupamento: number;
  stats: PilotStats;
}

export type PilotSortOrder =
  | "hierarquia"
  | "nome_asc"
  | "nome_desc"
  | "tempo_desc"
  | "tempo_asc"
  | "cargo"
  | "apreensoes";

export type PilotStatusFilter = "ativos" | "inativos" | "todos";

export interface PilotosListResponse {
  total: number;
  pilotos: PilotSummary[];
}

export interface CargoHistoryItem {
  id: number;
  origem: string;
  patente_anterior: string | null;
  patente_nova: string | null;
  cargo_anterior: string | null;
  cargo_novo: string | null;
  nome_anterior: string | null;
  nome_novo: string | null;
  passaporte_anterior: string | null;
  passaporte_novo: string | null;
  criado_em: string | null;
  criado_em_brt: string | null;
}

export interface PilotDetailResponse {
  piloto: PilotSummary;
  ranking_posicao: number | null;
  ranking_total: number;
  serie_30d: TimeSeriesPoint[];
  top_qrus: NamedCountItem[];
  top_veiculos: VehicleCountItem[];
  historico_cargos: CargoHistoryItem[];
  apreensoes: ApreensaoSummary[];
}

export type ApreensaoStatusFilter = "ativa" | "anulada" | "todas";

export interface ApreensoesListResponse {
  total: number;
  apreensoes: ApreensaoSummary[];
}

export type ReportCategory = "geral" | "piloto" | "cargo" | "qru" | "apoio";

export interface ReportGenerateRequest {
  periodo: PeriodType;
  inicio?: string;
  fim?: string;
  categoria: ReportCategory;
  filtro_id?: string | null;
}

export interface ReportKpis {
  total_pilotos_ativos?: number;
  total_pilotos_inativos?: number;
  total_apreensoes: number;
  total_apreensoes_anuladas?: number;
  apreensoes_hoje?: number;
  apreensoes_semana?: number;
  pilotos_com_apreensao?: number;
  taxa_atividade_pct?: number;
  media_por_piloto?: number;
  pilotos_participantes?: number;
  veiculos_unicos?: number;
}

export interface GeneratedReportPayload {
  titulo_sugerido: string;
  categoria: ReportCategory;
  filtro_label: string;
  periodo: PeriodInfo;
  gerado_em_brt: string;
  kpis: ReportKpis;
  ranking: TopPilotoItem[];
  por_qru: NamedCountItem[];
  por_veiculo: VehicleCountItem[];
  por_apoio: NamedCountItem[];
  por_cargo: CargoCountItem[];
  serie_temporal: TimeSeriesPoint[];
  apreensoes: ApreensaoSummary[];
}

export interface SavedReportSummary {
  id: number;
  titulo: string;
  categoria: ReportCategory | string;
  filtro_label: string;
  periodo_label: string;
  inicio_iso?: string | null;
  fim_iso?: string | null;
  total_apreensoes?: number;
  total_pilotos?: number;
  criado_em?: string | null;
  criado_em_brt?: string | null;
}

export interface SavedReportDetail extends SavedReportSummary {
  payload: GeneratedReportPayload;
}

export interface SavedReportsListResponse {
  total: number;
  relatorios: SavedReportSummary[];
}

export interface SaveReportRequest {
  titulo: string;
  categoria: string;
  filtro_label: string;
  periodo_label: string;
  inicio_iso?: string | null;
  fim_iso?: string | null;
  payload: GeneratedReportPayload;
}

export interface SyncDiscordResponse {
  ok: boolean;
  sincronizados: number;
}
