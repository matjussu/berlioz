import { RosterWindow } from "@/components/roster/RosterWindow";
import { SpikeBanner } from "@/components/SpikeBanner";

// SPIKE JETABLE (branche spike/berlioz-windows-webview2-b) : le SpikeBanner
// est un temoin autonome des 2 mesures (rendu WebView2 + forwarding WS vers le
// moteur WSL). A RETIRER - ne pas merger sur main.
export default function App() {
  return (
    <>
      <SpikeBanner />
      <RosterWindow />
    </>
  );
}
