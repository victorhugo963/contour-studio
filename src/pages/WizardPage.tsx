import { Check } from "lucide-react";
import AppLayout from "../layouts/AppLayout";
import { STEPS, goToStep } from "../hooks/useWizard";
import { useProject } from "../stores/projectStore";
import Step1Import from "./wizard/Step1Import";
import Step2Material from "./wizard/Step2Material";
import Step3Review from "./wizard/Step3Review";
import Step4Export from "./wizard/Step4Export";

function Stepper({ current, maxReached }: { current: number; maxReached: number }) {
  return (
    <ol className="flex items-center gap-1 lg:gap-2">
      {STEPS.map((s, i) => {
        const done = s.n < current;
        const active = s.n === current;
        const reachable = s.n <= maxReached;
        return (
          <li key={s.n} className="flex items-center gap-2">
            <button
              disabled={!reachable}
              onClick={() => goToStep(s.n)}
              title={s.label}
              className={`flex items-center gap-2 rounded-full p-1.5 xl:pr-3.5 text-sm font-semibold transition cursor-pointer disabled:cursor-default ${
                active ? "bg-brand-600 text-white" : done ? "text-brand-700 hover:bg-brand-50" : "text-slate-400"
              }`}
            >
              <span
                className={`flex size-6 items-center justify-center rounded-full text-xs ${
                  active ? "bg-white/25" : done ? "bg-brand-100" : "bg-slate-100"
                }`}
              >
                {done ? <Check className="size-3.5" /> : s.n}
              </span>
              <span className={active ? "pr-2 xl:pr-0" : "hidden xl:inline"}>{s.label}</span>
            </button>
            {i < STEPS.length - 1 && <span className="h-px w-3 bg-slate-200 lg:w-6" />}
          </li>
        );
      })}
    </ol>
  );
}

export default function WizardPage() {
  const project = useProject((s) => s.project);
  const step = project ? project.step : 1;
  const analyzed = !!project?.source.analyzed && project.stickers.length > 0;
  const maxReached = !project ? 1 : analyzed ? 4 : 1;
  return (
    <AppLayout center={<Stepper current={step} maxReached={maxReached} />}>
      {step === 1 && <Step1Import />}
      {step === 2 && <Step2Material />}
      {step === 3 && <Step3Review />}
      {step === 4 && <Step4Export />}
    </AppLayout>
  );
}
