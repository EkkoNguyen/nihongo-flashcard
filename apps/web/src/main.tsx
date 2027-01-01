import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.js";
import { GuestHome } from "./features/home/GuestHome.js";
import { AppProviders } from "./app/AppProviders.js";
import "@fontsource-variable/inter";
import "./design-fonts.css";
import "./styles.css";
import "./design-refresh.css";
import "./journey.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppProviders>
      {import.meta.env.MODE === "cloudflare-guest" ? (
        <GuestHome localOnly onLogin={() => {}} />
      ) : (
        <App />
      )}
    </AppProviders>
  </React.StrictMode>,
);
