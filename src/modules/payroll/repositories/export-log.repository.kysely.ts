import type { ExportLogEntry, ExportLogRepository } from './export-log.repository.js';

const toExportLogRow = (e: ExportLogEntry) => ({
  id: e.id,
  cycle_id: e.cycleId,
  actor_user_id: e.actorUserId,
  row_count: e.rowCount,
  exported_at: e.exportedAt,
});

export const exportLogRepository: ExportLogRepository = {
  async insert(db, entry) {
    await db.insertInto('export_log').values(toExportLogRow(entry)).execute();
  },
};
