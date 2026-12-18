import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.js";
import { AppProviders } from "./app/AppProviders.js";
import "@fontsource-variable/inter";
import "./design-fonts.css";
import "./styles.css";
import "./design-refresh.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppProviders>
      <App />
    </AppProviders>
  </React.StrictMode>,
);
