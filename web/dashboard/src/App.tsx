import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Provider as JotaiProvider } from 'jotai';
import { ThemeProvider } from 'next-themes';
import { Flip, ToastContainer } from 'react-toastify';
import { MarketConfigProvider } from "@/contexts/MarketConfigContext";
import { TradingProvider } from "@/contexts/TradingContext";
import { useAppSettingsSync } from "@/hooks/use-app-settings-sync";
import Dashboard from "./pages/Dashboard";
import NotFound from "./pages/NotFound";

import 'react-toastify/dist/ReactToastify.css';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';

const queryClient = new QueryClient();

const AppContent = () => {
  // Sync app settings to localStorage whenever they change
  useAppSettingsSync();

  return (
    <>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
      <ToastContainer
        theme="dark"
        position="bottom-right"
        newestOnTop={true}
        autoClose={1000}
        transition={Flip}
      />
    </>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <JotaiProvider>
      <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
        <TooltipProvider>
          <MarketConfigProvider>
            <TradingProvider>
              <AppContent />
            </TradingProvider>
          </MarketConfigProvider>
        </TooltipProvider>
      </ThemeProvider>
    </JotaiProvider>
  </QueryClientProvider>
);

export default App;

