import { serializeDatabase } from '@/data/database/serialize';
import { createMigratedDb } from '../helpers/sqlDb';

it('keeps an unrelated write outside a failed transaction and preserves FK cascades', async () => {
 const db = serializeDatabase(await createMigratedDb());
 let release!: () => void;
 const gate = new Promise<void>(resolve => { release = resolve; });
 let entered!: () => void;
 const started = new Promise<void>(resolve => { entered = resolve; });
 const failed = db.transaction(async tx => {
   await tx.run("INSERT INTO settings VALUES ('inside', 'value')");
   entered();
   await gate;
   throw new Error('rollback');
 });
 const assertion = expect(failed).rejects.toThrow('rollback');
 await started;
 const outside = db.run("INSERT INTO settings VALUES ('outside', 'value')");
 release();
 await assertion;
 await outside;
 expect(await db.all('SELECT key FROM settings')).toEqual([{ key: 'outside' }]);
 await db.transaction(async tx => {
   await tx.run("INSERT INTO diagnostic_reads (id, vehicle_id, read_at) VALUES ('r', 'v', 1)");
   await tx.run("INSERT INTO dtc_findings VALUES ('r', 'P0301', 'stored')");
   await tx.run("DELETE FROM diagnostic_reads WHERE id = 'r'");
 });
 expect(await db.all('SELECT * FROM dtc_findings')).toEqual([]);
});
