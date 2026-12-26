import { Shell } from "./components/Shell";
import { useHashRouter } from "./lib/router";
import { GtmPage } from "./pages/GtmPage";
import { HomePage } from "./pages/HomePage";
import { QuotaPage } from "./pages/QuotaPage";
import { SchedulingPage } from "./pages/SchedulingPage";
import { WorkspacePage } from "./pages/WorkspacePage";

export default function App() {
  const { path, navigate } = useHashRouter();

  return (
    <Shell currentPath={path} onNavigate={navigate}>
      {path === "/" && <HomePage onNavigate={navigate} />}
      {path === "/scheduling" && <SchedulingPage />}
      {path === "/quota" && <QuotaPage />}
      {path === "/gtm" && <GtmPage />}
      {path === "/workspace" && <WorkspacePage />}
    </Shell>
  );
}
