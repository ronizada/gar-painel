import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "./context/ThemeContext";
import { ToastProvider } from "./context/ToastContext";
import { MetaProvider } from "./context/MetaContext";
import { AppShell } from "./components/layout/AppShell";
import { DashboardPage } from "./pages/DashboardPage";
import { PilotosPage } from "./pages/PilotosPage";
import { PilotProfilePage } from "./pages/PilotProfilePage";
import { ApreensoesPage } from "./pages/ApreensoesPage";
import { RelatoriosPage } from "./pages/RelatoriosPage";

export function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <MetaProvider>
          <BrowserRouter>
            <AppShell>
              <Routes>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/pilotos" element={<PilotosPage />} />
                <Route path="/pilotos/:discordId" element={<PilotProfilePage />} />
                <Route path="/apreensoes" element={<ApreensoesPage />} />
                <Route path="/relatorios" element={<RelatoriosPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </AppShell>
          </BrowserRouter>
        </MetaProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;
