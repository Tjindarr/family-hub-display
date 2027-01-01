import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
import ParentPage from "./pages/ParentPage";
import KidsPage from "./pages/KidsPage";
import HelpPage from "./pages/HelpPage";
import MobilePage from "./pages/MobilePage";
import AccessGate from "./components/AccessGate";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<AccessGate roles={["owner", "parent", "display"]}><Index /></AccessGate>} />
          <Route path="/parent" element={<AccessGate roles={["owner", "parent"]}><ParentPage /></AccessGate>} />
          <Route path="/kids" element={<AccessGate roles={["owner", "parent", "kid"]}><KidsPage /></AccessGate>} />
          <Route path="/help" element={<HelpPage />} />
          <Route path="/mobile" element={<AccessGate roles={["owner", "parent", "display"]}><MobilePage /></AccessGate>} />
          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
