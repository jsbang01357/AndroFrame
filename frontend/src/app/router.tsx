import { createBrowserRouter } from "react-router-dom";

import { App } from "./App";
import { CalibrationPage } from "../pages/CalibrationPage";
import { DashboardPage } from "../pages/DashboardPage";
import { FaqPage } from "../pages/FaqPage";
import { ReportPage } from "../pages/ReportPage";
import { SafetyPage } from "../pages/SafetyPage";
import { SettingsPage } from "../pages/SettingsPage";
import { SimulatorPage } from "../pages/SimulatorPage";
import { SurgeryPage } from "../pages/SurgeryPage";
import { ValidationPage } from "../pages/ValidationPage";

export const router = createBrowserRouter([
  {
    path: "/",
    element: <App />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: "simulator", element: <SimulatorPage /> },
      { path: "safety", element: <SafetyPage /> },
      { path: "validation", element: <ValidationPage /> },
      { path: "calibration", element: <CalibrationPage /> },
      { path: "surgery", element: <SurgeryPage /> },
      { path: "report", element: <ReportPage /> },
      { path: "faq", element: <FaqPage /> },
      { path: "settings", element: <SettingsPage /> },
    ],
  },
]);
