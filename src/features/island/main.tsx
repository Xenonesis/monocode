import React from "react";
import ReactDOM from "react-dom/client";
import { installNativeContextMenuGuard } from "../../shared/lib/nativeContextMenu";
import { migrateLegacyStorageKeys } from "../../shared/lib/storageMigration";
import {
  applyAccentColor,
  applyThemeDarkLightness,
  applyThemePreference,
  applyThemeTint,
  loadAccentColor,
  loadThemeDarkLightness,
  loadThemeHue,
  loadThemePreference,
  loadThemeSaturation,
} from "../settings/model/appearance";
import { AgentIslandApp } from "./ui/AgentIslandApp";
import "../../styles/index.css";

function applyAppearance() {
  applyAccentColor(loadAccentColor());
  applyThemeTint(loadThemeHue(), loadThemeSaturation());
  applyThemeDarkLightness(loadThemeDarkLightness());
  applyThemePreference(loadThemePreference());
}

migrateLegacyStorageKeys();
applyAppearance();
installNativeContextMenuGuard();

window.addEventListener("storage", applyAppearance);

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <AgentIslandApp />
  </React.StrictMode>,
);
