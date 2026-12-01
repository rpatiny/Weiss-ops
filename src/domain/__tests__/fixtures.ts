import type { Project, TimeEntry, WorkPhase } from '@/types/models';

/** Fases padrão da oficina (desmontagem = avaliação). */
export const PHASES: WorkPhase[] = [
  { id: 'ph_1', name: 'Disassembly', order: 1, active: true, assessment: true },
  { id: 'ph_2', name: 'Inspection', order: 2, active: true },
  { id: 'ph_3', name: 'Reassembly', order: 3, active: true },
  { id: 'ph_4', name: 'Testing', order: 4, active: true },
  { id: 'ph_7', name: 'Packaging & Delivery', order: 5, active: false },
];

export function project(p: Partial<Project> = {}): Project {
  return {
    id: 'prj_t',
    projectNumber: '1000TEST',
    customer: 'JCB',
    address: '',
    serviceType: 'Repair',
    description: '',
    status: 'planned',
    color: '#2563eb',
    materials: [],
    ...p,
  };
}

let n = 0;
/** Apontamento fechado de `hours` horas no dia 2026-11-10 (ou aberto se `open`). */
export function entry(phaseId: string, opts: { hours?: number; done?: boolean; open?: boolean; projectId?: string; employeeId?: string; day?: string } = {}): TimeEntry {
  const day = opts.day ?? '2026-11-10';
  const start = new Date(`${day}T08:00:00`).toISOString();
  const end = opts.open ? undefined : new Date(new Date(start).getTime() + (opts.hours ?? 2) * 3_600_000).toISOString();
  return { id: `te_x${++n}`, employeeId: opts.employeeId ?? 'emp_a', projectId: opts.projectId ?? 'prj_t', phaseId, start, end, source: 'qr', note: '', ...(opts.done ? { completesPhase: true } : {}) };
}
