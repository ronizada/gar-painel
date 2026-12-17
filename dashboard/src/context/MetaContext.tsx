import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { api } from "../lib/api";
import type { MetaResponse } from "../types/api";
import { useToast } from "./ToastContext";

interface MetaContextValue {
  meta: MetaResponse | null;
  loading: boolean;
  error: string | null;
  refreshMeta: () => Promise<void>;
  syncVersion: number;
  bumpSyncVersion: () => void;
  syncing: boolean;
  syncDiscord: () => Promise<void>;
  breadcrumbDetail: string | null;
  setBreadcrumbDetail: (label: string | null) => void;
}

const MetaContext = createContext<MetaContextValue | null>(null);

export function MetaProvider({ children }: { children: ReactNode }) {
  const { toast } = useToast();
  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncVersion, setSyncVersion] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [breadcrumbDetail, setBreadcrumbDetail] = useState<string | null>(null);

  const refreshMeta = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getMeta();
      setMeta(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar metadados da unidade.");
    } finally {
      setLoading(false);
    }
  }, []);

  const bumpSyncVersion = useCallback(() => {
    setSyncVersion((v) => v + 1);
  }, []);

  const syncDiscord = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const res = await api.syncDiscord();
      await refreshMeta();
      bumpSyncVersion();
      toast({
        title: "Discord sincronizado",
        description:
          res.sincronizados === 1
            ? "1 integrante atualizado com sucesso."
            : `${res.sincronizados} integrantes atualizados com sucesso.`,
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Falha ao sincronizar Discord",
        description:
          err instanceof Error ? err.message : "Não foi possível completar a sincronização.",
        variant: "error",
      });
    } finally {
      setSyncing(false);
    }
  }, [syncing, refreshMeta, bumpSyncVersion, toast]);

  useEffect(() => {
    void refreshMeta();
  }, [refreshMeta]);

  return (
    <MetaContext.Provider
      value={{
        meta,
        loading,
        error,
        refreshMeta,
        syncVersion,
        bumpSyncVersion,
        syncing,
        syncDiscord,
        breadcrumbDetail,
        setBreadcrumbDetail,
      }}
    >
      {children}
    </MetaContext.Provider>
  );
}

export function useMeta(): MetaContextValue {
  const ctx = useContext(MetaContext);
  if (!ctx) throw new Error("useMeta deve ser utilizado dentro de MetaProvider");
  return ctx;
}
