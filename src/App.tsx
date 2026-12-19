import { Theme } from "@radix-ui/themes";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppToaster } from "./components/AppToaster";
import { FreeBoardPage } from "./pages/FreeBoardPage";

export function App() {
  return (
    <Theme appearance="light">
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<FreeBoardPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <AppToaster />
      </BrowserRouter>
    </Theme>
  );
}
