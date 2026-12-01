/**
 * Proyectos v2 contract stub (#1197; #1202 owns the body): `WizardStepper`
 * promoted out of `components/configuracion`. Steps are current, done (a link
 * back) or upcoming, with `aria-current="step"`; at 390 px only "Paso 1 de 4".
 * Renders nothing for now.
 */
export type StepperStep = { id: string; label: string };

export type StepperProps = {
  steps: StepperStep[];
  /** The `id` of the current step. */
  current: string;
  /** Makes a done step a button that goes back to it. */
  onStepSelect?: (id: string) => void;
  className?: string;
};

export function Stepper(props: StepperProps) {
  void props;
  return null;
}
