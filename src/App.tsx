import { useEffect, useState } from "react";
import { Spinner } from "./components/ui";
import { ConfirmHost, ToastHost } from "./components/ui";
import { api } from "./services/api";
import { useApp, showError } from "./stores/appStore";
import HomePage from "./pages/HomePage";
import WizardPage from "./pages/WizardPage";
import ProjectsPage from "./pages/ProjectsPage";
import MaterialsPage from "./pages/MaterialsPage";
import HelpPage from "./pages/HelpPage";
import SettingsPage from "./pages/SettingsPage";
import AppLayout from "./layouts/AppLayout";
import UpdateHost from "./components/UpdateHost";

export default function App() {
  const page = useApp((s) => s.page);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // as URLs das imagens dependem da pasta de dados: espera antes de desenhar as telas
    api.appInfo().then(() => setReady(true)).catch((e) => {
      showError(e);
      setReady(true);
    });
    // bloqueia o menu de contexto padrão do navegador
    const h = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (!(t.tagName === "INPUT" || t.tagName === "TEXTAREA")) e.preventDefault();
    };
    window.addEventListener("contextmenu", h);
    return () => window.removeEventListener("contextmenu", h);
  }, []);
  if (!ready)
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner className="size-8" />
      </div>
    );
  return (
    <>
      {page === "wizard" ? (
        <WizardPage />
      ) : (
        <AppLayout>
          {page === "home" && <HomePage />}
          {page === "projects" && <ProjectsPage />}
          {page === "materials" && <MaterialsPage />}
          {page === "help" && <HelpPage />}
          {page === "settings" && <SettingsPage />}
        </AppLayout>
      )}
      <ConfirmHost />
      <ToastHost />
      <UpdateHost />
    </>
  );
}
