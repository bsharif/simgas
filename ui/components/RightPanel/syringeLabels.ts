/**
 * Static syringe-label presentation data, keyed by intervention id. Pure data
 * (no React) so tests and future features (scenario creator, printable drug
 * reference) can import it without pulling in the panel component.
 */
export interface SyringeLabelSpec {
  drugName: string
  dose: string
  className: string
}

export const syringeLabels: Record<string, SyringeLabelSpec> = {
  'adrenaline-1': { drugName: 'Adrenaline', dose: '1 mcg IV', className: 'syringe-label--adrenaline' },
  'adrenaline-10': { drugName: 'Adrenaline', dose: '10 mcg IV', className: 'syringe-label--adrenaline' },
  'adrenaline-cardiac': { drugName: 'Adrenaline (Arrest)', dose: '1 mg IV', className: 'syringe-label--adrenaline' },
  metaraminol: { drugName: 'Metaraminol', dose: '1 mg IV', className: 'syringe-label--vasopressor' },
  ephedrine: { drugName: 'Ephedrine', dose: '3 mg IV', className: 'syringe-label--vasopressor' },
  propofol: { drugName: 'Propofol', dose: '50 mg IV', className: 'syringe-label--induction' },
  dantrolene: { drugName: 'Dantrolene', dose: '2.5 mg/kg IV', className: 'syringe-label--misc' },
  adenosine: { drugName: 'Adenosine', dose: '6 mg IV', className: 'syringe-label--misc' },
  salbutamol: { drugName: 'Salbutamol', dose: '5 mg neb', className: 'syringe-label--misc' },
  intralipid: { drugName: 'Intralipid 20%', dose: '100 ml IV', className: 'syringe-label--misc' },
  suxamethonium: { drugName: 'Suxamethonium', dose: '1 mg/kg IV', className: 'syringe-label--misc' },
  midazolam: { drugName: 'Midazolam', dose: '2 mg IV', className: 'syringe-label--induction' },
  amiodarone: { drugName: 'Amiodarone', dose: '300 mg IV', className: 'syringe-label--misc' },
  atropine: { drugName: 'Atropine', dose: '600 mcg IV', className: 'syringe-label--vasopressor' },
  txa: { drugName: 'Tranexamic Acid', dose: '1 g IV', className: 'syringe-label--misc' },
}
