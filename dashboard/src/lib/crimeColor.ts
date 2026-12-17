/**
 * Deterministic crime (QRU) -> tactical muted color mapping.
 * Ensures 1-to-1 color harmony across:
 *  - Análise operacional (Crimes / QRU segmented bar + horizontal bars)
 *  - Últimas apreensões (#XXXX bulletin badges on Dashboard)
 *  - Apreensões page (Lista & Grade bulletin badges)
 *  - PilotProfilePage (Principais QRUs + Boletins do piloto)
 *  - ApreensaoDetailModal header badge
 */

const CRIME_PALETTE = [
  "var(--tier-1)", // Dourado tático
  "var(--tier-3)", // Azul aço
  "var(--tier-4)", // Esmeralda tático
  "var(--tier-5)", // Ardósia violeta
  "var(--tier-6)", // Cobre / terracota
  "var(--tier-7)", // Ciano petróleo
  "var(--tier-8)", // Rosa fosco
  "var(--tier-2)", // Prata neutro
] as const;

function normalizeCrime(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function hashToPalette(norm: string): string {
  let hash = 2166136261;
  for (let i = 0; i < norm.length; i++) {
    hash ^= norm.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return CRIME_PALETTE[Math.abs(hash) % CRIME_PALETTE.length];
}

/**
 * Returns the CSS color variable assigned to a given crime/QRU name.
 * Frequent G.A.R crimes are explicitly separated into distinct tones so
 * adjacent items in charts and lists remain immediately distinguishable.
 */
export function getCrimeColor(crimeName?: string | null): string {
  if (!crimeName || !crimeName.trim()) {
    return "var(--tier-2)";
  }

  const norm = normalizeCrime(crimeName);

  // 1. Roubo a ATM -> Dourado tático
  if (norm.includes("atm")) {
    return "var(--tier-1)";
  }

  // 2. Roubo a Caixa Registradora & comércios de rua -> Azul aço
  if (
    norm.includes("caixa registradora") ||
    norm.includes("barbearia") ||
    norm.includes("loja de departamento") ||
    norm.includes("acougue") ||
    norm.includes("galinheiro")
  ) {
    return "var(--tier-3)";
  }

  // 3. Fuga da Prisão & Sequestro / Resgate (alto risco) -> Rosa fosco
  if (
    norm.includes("fuga da prisao") ||
    norm.includes("sequestro") ||
    norm.includes("resgate") ||
    norm.includes("homicidio") ||
    norm.includes("latrocinio")
  ) {
    return "var(--tier-8)";
  }

  // 4. Fuga de Abordagem / evasão -> Esmeralda tático
  if (norm.includes("fuga") || norm.includes("evasao") || norm.includes("desobediencia")) {
    return "var(--tier-4)";
  }

  // 5. Corrida Ilegal & infrações de direção/velocidade -> Ardósia violeta
  if (
    norm.includes("corrida") ||
    norm.includes("direcao") ||
    norm.includes("conducao") ||
    norm.includes("velocidade") ||
    norm.includes("manobra") ||
    norm.includes("contramao") ||
    norm.includes("clonado") ||
    norm.includes("placa")
  ) {
    return "var(--tier-5)";
  }

  // 6. Grandes ações: Bancos, Joalheria, Life Invader, Nióbio, Petróleo -> Cobre / terracota
  if (
    norm.includes("banco") ||
    norm.includes("joalheria") ||
    norm.includes("life invader") ||
    norm.includes("niobio") ||
    norm.includes("petroleo") ||
    norm.includes("aeroporto") ||
    norm.includes("central de gas")
  ) {
    return "var(--tier-6)";
  }

  // 7. Tráfico, drogas, armas, munições & ilícitos -> Ciano petróleo
  if (
    norm.includes("trafico") ||
    norm.includes("droga") ||
    norm.includes("arma") ||
    norm.includes("municao") ||
    norm.includes("ilicito") ||
    norm.includes("dinheiro sujo") ||
    norm.includes("roubo de veiculo") ||
    norm.includes("roubo de viatura") ||
    norm.includes("furto de veiculo")
  ) {
    return "var(--tier-7)";
  }

  // 8. Assalto à mão armada / outros crimes comuns
  if (norm.includes("assalto") || norm.includes("roubo") || norm.includes("furto")) {
    return "var(--tier-2)";
  }

  // Fallback determinístico para artigos específicos ou "Outro" personalizado
  return hashToPalette(norm);
}

/**
 * Resolves the primary crime color for a bulletin (using its first QRU).
 */
export function getPrimaryCrimeColor(qrus?: string[] | null): string {
  if (!qrus || qrus.length === 0) return "var(--tier-2)";
  return getCrimeColor(qrus[0]);
}
