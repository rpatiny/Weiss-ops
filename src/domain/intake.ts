import { isModuleOn } from '@/app/modules';
/**
 * Entrada da unidade ("Receive unit"): o spindle/motor chega e, num só passo, cadastra a unidade (Financial Hub) e abre o
 * projeto ligado a ela na etapa "Recebido". Fotos de chegada viram uma atualização pendente do relatório do cliente.
 */
import { assertCan } from '@/app/session';
import { repos } from '@/data/db';
import type { TranslationKey } from '@/i18n/types';
import type { Project, SpindleUnit } from '@/types/models';
import { deliveryAddressOf, findClientByName } from './clients';
import { spindleService } from './financial';
import { updateService } from './portal';
import { nextProjectColor, nextProjectNumber, scheduleService } from './schedule';

export interface IntakeDraft {
  customer: string;
  serialNumber: string;
  manufacturer: string;
  model: string;
  receivedDate: string;
  serviceType: string;
  /** Estado na chegada / problema relatado pelo cliente (vira a descrição do projeto). */
  condition: string;
  /** Referência do cliente (opcional). */
  customerRef: string;
  photos: string[];
}

export type IntakeErrors = Partial<Record<keyof IntakeDraft, TranslationKey>>;

export function validateIntake(d: IntakeDraft): IntakeErrors {
  const e: IntakeErrors = {};
  if (!d.customer.trim()) e.customer = 'calendar.validation.customerRequired';
  else if (isModuleOn('customers') && !findClientByName(d.customer, repos.clients.getAll())) e.customer = 'clients.validation.notRegistered';
  if (!d.serialNumber.trim()) e.serialNumber = 'financial.validation.serialRequired';
  else if (repos.spindles.getAll().some((s) => s.serialNumber.trim().toLowerCase() === d.serialNumber.trim().toLowerCase())) e.serialNumber = 'intake.validation.serialExists';
  if (!d.model.trim()) e.model = 'financial.validation.modelRequired';
  if (!d.receivedDate) e.receivedDate = 'financial.validation.dateRequired';
  if (!d.serviceType.trim()) e.serviceType = 'calendar.validation.serviceTypeRequired';
  return e;
}

export const intakeService = {
  /** Cadastra a unidade e abre o projeto ligado (etapa Recebido). */
  receiveUnit(d: IntakeDraft): { spindle: SpindleUnit; project: Project } {
    assertCan('schedule.edit');
    const errors = validateIntake(d);
    const first = Object.values(errors)[0];
    if (first) throw new Error(first);
    const client = findClientByName(d.customer, repos.clients.getAll())!;
    const spindle = spindleService.save({
      serialNumber: d.serialNumber,
      manufacturer: d.manufacturer,
      model: d.model,
      customer: client.name,
      receivedDate: d.receivedDate,
      quoteNumber: '',
      quotedValue: 0,
      quoteStatus: 'pending',
      status: 'received',
    });
    const a = deliveryAddressOf(client);
    const projects = repos.projects.getAll();
    const desc = [`${d.manufacturer} ${d.model}`.trim() + ` · S/N ${spindle.serialNumber}`, d.condition.trim(), d.customerRef.trim() ? `Customer ref: ${d.customerRef.trim()}` : '']
      .filter(Boolean)
      .join(' — ');
    const project = scheduleService.createProject({
      projectNumber: nextProjectNumber(projects),
      customer: client.name,
      address: [a.line1, a.line2].filter(Boolean).join(', '),
      postcode: a.postcode,
      city: a.city,
      country: a.country,
      serviceType: d.serviceType.trim(),
      description: desc,
      status: 'planned',
      color: nextProjectColor(projects),
      spindleRef: spindle.serialNumber,
    });
    if (d.photos.length) updateService.create(project.id, 'note', `Unit received — ${spindle.serialNumber}`, d.condition.trim(), d.photos);
    return { spindle, project };
  },
};
