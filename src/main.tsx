import "@fontsource-variable/newsreader/opsz.css";
import "@fontsource-variable/newsreader/opsz-italic.css";
import "@fontsource-variable/public-sans";
import "./index.css";

import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "sonner";
import App, { pageReady } from "./App";
import { TooltipProvider } from "./components/ui/menus";
import { AuthProvider } from "./features/auth/AuthProvider";
import { queryClient } from "./lib/query";

const root = document.getElementById("root");
if (!root) throw new Error("The page is missing its #root element.");

const app = createRoot(root);

// The page the visitor arrived on is loaded first, so it is drawn together with the header.
void pageReady(window.location.pathname).then(() => app.render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <TooltipProvider>
          <App />
        </TooltipProvider>
        <Toaster
          position="bottom-right"
          closeButton
          toastOptions={{
            classNames: {
              toast:
                "!rounded-md !border !border-line-strong !bg-white !text-charcoal !shadow-raised !font-sans !text-sm",
              description: "!text-muted",
              success: "[&_[data-icon]]:!text-success",
              error: "[&_[data-icon]]:!text-danger",
            },
          }}
        />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
));
