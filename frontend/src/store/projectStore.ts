import { create } from "zustand";

import type {
  DrugPayload,
  HealthResponse,
  LabRecord,
  PatientProfile,
  ProjectEnvelope,
  ProjectSettings,
  Regimen,
  RouteType,
  SafetyChecklist,
  SimulationResponse,
  SurgeryPlan,
  UnitType,
  ValidationResponse,
} from "../types/api";

type ProjectStore = {
  apiBaseUrl: string;
  health: HealthResponse | null;
  drugCatalog: DrugPayload[];
  profile: PatientProfile;
  regimens: Regimen[];
  compareMode: boolean;
  comparisonRegimens: Regimen[];
  labs: LabRecord[];
  calibrationFactors: Record<string, number>;
  surgeryPlan: SurgeryPlan;
  settings: ProjectSettings;
  safetyChecklist: SafetyChecklist;
  patientDb: Record<string, ProjectEnvelope["project"]>;
  onboardingDone: boolean;
  latestSimulation: SimulationResponse | null;
  latestComparisonSimulation: SimulationResponse | null;
  latestValidation: ValidationResponse | null;
  setApiBaseUrl: (value: string) => void;
  setHealth: (value: HealthResponse | null) => void;
  setDrugCatalog: (value: DrugPayload[]) => void;
  setProfileField: <K extends keyof PatientProfile>(key: K, value: PatientProfile[K]) => void;
  setCompareMode: (value: boolean) => void;
  setRegimens: (value: Regimen[]) => void;
  addRegimen: () => void;
  updateRegimen: (index: number, patch: Partial<Regimen>) => void;
  removeRegimen: (index: number) => void;
  setComparisonRegimens: (value: Regimen[]) => void;
  addComparisonRegimen: () => void;
  updateComparisonRegimen: (index: number, patch: Partial<Regimen>) => void;
  removeComparisonRegimen: (index: number) => void;
  cloneRegimensToComparison: () => void;
  addLabRecord: (record: LabRecord) => void;
  removeLabRecord: (id: string | null | undefined) => void;
  setCalibrationFactor: (route: RouteType, value: number) => void;
  setSurgeryField: <K extends keyof SurgeryPlan>(key: K, value: SurgeryPlan[K]) => void;
  setSettingsField: <K extends keyof ProjectSettings>(key: K, value: ProjectSettings[K]) => void;
  setSafetyField: <K extends keyof SafetyChecklist>(key: K, value: SafetyChecklist[K]) => void;
  setPatientDb: (value: Record<string, ProjectEnvelope["project"]>) => void;
  upsertPatientDbEntry: (label: string, value: ProjectEnvelope["project"]) => void;
  completeOnboarding: () => void;
  resetOnboarding: () => void;
  setLatestSimulation: (value: SimulationResponse | null) => void;
  setLatestComparisonSimulation: (value: SimulationResponse | null) => void;
  setLatestValidation: (value: ValidationResponse | null) => void;
  applyStarterPreset: (preset: "gel" | "injection") => void;
  importProject: (value: ProjectEnvelope) => void;
};

const defaultProfile: PatientProfile = {
  name: "사용자",
  patient_id: "0000",
  age: 25,
  weight_kg: 65,
  height_cm: 165,
  ast: 20,
  alt: 20,
  body_fat_percent: 22,
  first_hrt_date: null,
};

const defaultRegimen = (): Regimen => ({
  id: crypto.randomUUID(),
  drug_name: "Testosterone Enanthate (IM)",
  route: "Injection",
  dose_mg: 100,
  interval_days: 7,
  offset_days: 0,
  duration_days: 1,
  is_cycling: false,
});

const gelRegimen = (): Regimen => ({
  id: crypto.randomUUID(),
  drug_name: "Testosterone Gel 1%",
  route: "Transdermal",
  dose_mg: 50,
  interval_days: 1,
  offset_days: 0,
  duration_days: 1,
  is_cycling: false,
});

const cloneRegimen = (regimen: Regimen): Regimen => ({
  ...regimen,
  id: crypto.randomUUID(),
});

const configuredBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();
const defaultApiBaseUrl = configuredBaseUrl ? configuredBaseUrl.replace(/\/$/, "") : "";
const languageStorageKey = "androframe.language";
const patientDbStorageKey = "androframe.patientDb";
const onboardingStorageKey = "androframe.onboardingDone";

const readStoredLanguage = () => {
  if (typeof window === "undefined") {
    return "KO";
  }
  try {
    return window.localStorage.getItem(languageStorageKey) === "EN" ? "EN" : "KO";
  } catch {
    return "KO";
  }
};

const writeStoredLanguage = (value: string) => {
  if (typeof window === "undefined" || (value !== "KO" && value !== "EN")) {
    return;
  }
  try {
    window.localStorage.setItem(languageStorageKey, value);
  } catch {
    // Ignore storage failures so private browsing or locked-down browsers can still use the app.
  }
};

const readStoredPatientDb = (): Record<string, ProjectEnvelope["project"]> => {
  if (typeof window === "undefined") {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(patientDbStorageKey);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

const writeStoredPatientDb = (value: Record<string, ProjectEnvelope["project"]>) => {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(patientDbStorageKey, JSON.stringify(value));
  } catch {
    // Keep the app usable even when browser storage is unavailable or full.
  }
};

const readStoredOnboardingDone = () => {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return window.localStorage.getItem(onboardingStorageKey) === "1";
  } catch {
    return false;
  }
};

const writeStoredOnboardingDone = (value: boolean) => {
  if (typeof window === "undefined") {
    return;
  }
  try {
    if (value) {
      window.localStorage.setItem(onboardingStorageKey, "1");
    } else {
      window.localStorage.removeItem(onboardingStorageKey);
    }
  } catch {
    // Keep the app usable even when browser storage is unavailable or full.
  }
};

const defaultSafetyChecklist = (): SafetyChecklist => ({
  is_smoker: false,
  history_vte: false,
  has_migraine: false,
  has_uterus_ovaries: false,
  recent_bleeding: false,
  selected_interactors: [],
});

const defaultCalibrationFactors = () => ({
  Injection: 1,
  Oral: 1,
  Transdermal: 1,
  Sublingual: 1,
});

export const useProjectStore = create<ProjectStore>((set) => ({
  apiBaseUrl: defaultApiBaseUrl,
  health: null,
  drugCatalog: [],
  profile: defaultProfile,
  regimens: [defaultRegimen()],
  compareMode: false,
  comparisonRegimens: [],
  labs: [],
  calibrationFactors: defaultCalibrationFactors(),
  surgeryPlan: {
    enabled: false,
    selected_surgery_type: "top",
    anesthesia_type: "general",
    auto_recommend: true,
    stop_day: 30,
    surgery_day: 44,
    resume_day: 50,
    graph_days: 90,
    safe_threshold_ng_dl: 700,
  },
  settings: {
    default_unit: "ng/dL",
    default_simulation_days: 90,
    default_resolution: 24,
    language: readStoredLanguage(),
  },
  safetyChecklist: defaultSafetyChecklist(),
  patientDb: readStoredPatientDb(),
  onboardingDone: readStoredOnboardingDone(),
  latestSimulation: null,
  latestComparisonSimulation: null,
  latestValidation: null,
  setApiBaseUrl: (value) => set({ apiBaseUrl: value }),
  setHealth: (value) => set({ health: value }),
  setDrugCatalog: (value) => set({ drugCatalog: value }),
  setProfileField: (key, value) =>
    set((state) => ({
      profile: {
        ...state.profile,
        [key]: value,
      },
    })),
  setCompareMode: (value) => set({ compareMode: value }),
  setRegimens: (value) => set({ regimens: value }),
  addRegimen: () => set((state) => ({ regimens: [...state.regimens, defaultRegimen()] })),
  updateRegimen: (index, patch) =>
    set((state) => ({
      regimens: state.regimens.map((regimen, regimenIndex) =>
        regimenIndex === index ? { ...regimen, ...patch } : regimen,
      ),
    })),
  removeRegimen: (index) =>
    set((state) => ({
      regimens: state.regimens.filter((_, regimenIndex) => regimenIndex !== index),
    })),
  setComparisonRegimens: (value) => set({ comparisonRegimens: value }),
  addComparisonRegimen: () => set((state) => ({ comparisonRegimens: [...state.comparisonRegimens, defaultRegimen()] })),
  updateComparisonRegimen: (index, patch) =>
    set((state) => ({
      comparisonRegimens: state.comparisonRegimens.map((regimen, regimenIndex) =>
        regimenIndex === index ? { ...regimen, ...patch } : regimen,
      ),
    })),
  removeComparisonRegimen: (index) =>
    set((state) => ({
      comparisonRegimens: state.comparisonRegimens.filter((_, regimenIndex) => regimenIndex !== index),
    })),
  cloneRegimensToComparison: () =>
    set((state) => ({
      compareMode: true,
      comparisonRegimens: state.regimens.map(cloneRegimen),
    })),
  addLabRecord: (record) =>
    set((state) => ({
      labs: [...state.labs, { ...record, id: record.id ?? crypto.randomUUID() }],
    })),
  removeLabRecord: (id) =>
    set((state) => ({
      labs: id ? state.labs.filter((record) => record.id !== id) : state.labs,
    })),
  setCalibrationFactor: (route, value) =>
    set((state) => ({
      calibrationFactors: {
        ...state.calibrationFactors,
        [route]: value,
      },
    })),
  setSurgeryField: (key, value) =>
    set((state) => ({
      surgeryPlan: {
        ...state.surgeryPlan,
        [key]: value,
      },
    })),
  setSettingsField: (key, value) => {
    if (key === "language") {
      writeStoredLanguage(String(value));
    }
    set((state) => ({
      settings: {
        ...state.settings,
        [key]: value,
      },
    }));
  },
  setSafetyField: (key, value) =>
    set((state) => ({
      safetyChecklist: {
        ...state.safetyChecklist,
        [key]: value,
      },
    })),
  setPatientDb: (value) => {
    writeStoredPatientDb(value);
    set({ patientDb: value });
  },
  upsertPatientDbEntry: (label, value) =>
    set((state) => {
      const nextDb = {
        ...state.patientDb,
        [label]: value,
      };
      writeStoredPatientDb(nextDb);
      return { patientDb: nextDb };
    }),
  completeOnboarding: () => {
    writeStoredOnboardingDone(true);
    set({ onboardingDone: true });
  },
  resetOnboarding: () => {
    writeStoredOnboardingDone(false);
    set({ onboardingDone: false });
  },
  setLatestSimulation: (value) => set({ latestSimulation: value }),
  setLatestComparisonSimulation: (value) => set({ latestComparisonSimulation: value }),
  setLatestValidation: (value) => set({ latestValidation: value }),
  applyStarterPreset: (preset) =>
    set(() => ({
      regimens: [preset === "gel" ? gelRegimen() : defaultRegimen()],
      compareMode: false,
      comparisonRegimens: [],
      latestSimulation: null,
      latestComparisonSimulation: null,
    })),
  importProject: (value) => {
    writeStoredLanguage(value.project.settings.language);
    set({
      profile: value.project.profile,
      regimens: value.project.regimens,
      compareMode: Boolean(value.project.compare_mode),
      comparisonRegimens: value.project.comparison_regimens ?? [],
      labs: value.project.labs,
      calibrationFactors: { ...defaultCalibrationFactors(), ...value.project.calibration_factors },
      surgeryPlan: value.project.surgery_plan,
      settings: value.project.settings,
      safetyChecklist: value.project.safety_checklist ?? defaultSafetyChecklist(),
      latestSimulation: null,
      latestComparisonSimulation: null,
    });
  },
}));
