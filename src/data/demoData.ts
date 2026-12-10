// Dados de exemplo (demo) migrados de src/data/exampleData.ts.
// ATENÇÃO: estes registros NÃO vêm do banco — são dados de demonstração em memória,
// mantidos apenas para as telas continuarem funcionando enquanto os módulos migram
// para as coleções reais do PocketBase.
import type {
  OrderStatus,
  ServiceType,
  ServiceModality,
  Client,
  Plant,
  Technician,
  Asset,
  Contract,
  Proposal,
  ServiceOrder,
  ScheduleItem,
  ServiceCatalogItem,
  ReportJournalDay,
  ServiceReportModel,
  CalibrationReportRecord,
  AcceptanceRecord,
  TriageOutcome,
  TriageQuestion,
} from '@/services/domainTypes';

export const localDate = (iso: string): string => (iso ? iso.slice(0, 10) : '');

export const localDateTime = (iso: string): string => (iso ? iso.replace('T', ' ').slice(0, 16) : '');

const history = (status: OrderStatus, at: string, note?: string) => ({ status, at, note });

export const exampleData = {
