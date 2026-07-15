import type { PatientState } from '../../../engine/patient'

/**
 * Anaesthetic-machine slider control specs. Pure config (no React) so the set
 * of controls is one importable list rather than markup buried in a component.
 */
export type MachineSettingKey = Extract<keyof PatientState, 'fio2' | 'vt' | 'peep' | 'gasFlow' | 'rr' | 'sevoflurane'>

export interface MachineControlSpec {
  key: MachineSettingKey
  label: string
  unit: string
  min: number
  max: number
  step: number
  display: (value: number) => string
  toState?: (value: number) => number
  fromState?: (value: number) => number
}

export const machineControls: MachineControlSpec[] = [
  {
    key: 'fio2',
    label: 'FiO2',
    unit: '%',
    min: 21,
    max: 100,
    step: 1,
    display: value => `${Math.round(value * 100)}`,
    toState: value => value / 100,
    fromState: value => value * 100,
  },
  { key: 'vt', label: 'VT', unit: 'mL', min: 200, max: 900, step: 25, display: value => `${Math.round(value)}` },
  { key: 'peep', label: 'PEEP', unit: 'cmH2O', min: 0, max: 20, step: 1, display: value => `${Math.round(value)}` },
  { key: 'gasFlow', label: 'Gas Flow', unit: 'L/min', min: 0.5, max: 15, step: 0.5, display: value => value.toFixed(1) },
  { key: 'rr', label: 'RR', unit: '/min', min: 4, max: 35, step: 1, display: value => `${Math.round(value)}` },
  { key: 'sevoflurane', label: 'Sevoflurane', unit: '%', min: 0, max: 8, step: 0.1, display: value => value.toFixed(1) },
]
