import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { MongoAdapter } from '../../../../database';
import { ensureArchiveIndexes, FashionImportRun } from '../archive.model';
import { importChannel3Products } from './channel3.importer';
import { importVogueRunway } from './vogue-runway.importer';

dotenv.config();

type ImportSource = 'vogue' | 'channel3';

function option(name: string, fallback: string): string {
  const prefix = `--${name}=`;
  return process.argv.find(argument => argument.startsWith(prefix))?.slice(prefix.length) || fallback;
}

async function run(source: ImportSource, work: () => Promise<Record<string, unknown>>): Promise<boolean> {
  const run = await FashionImportRun.create({ source, status: 'running', startedAt: new Date(), counts: {} });
  try {
    const counts = await work();
    const imported = Number(counts.looks || counts.uniqueProducts || 0);
    const failedRequests = Number(counts.failedSearches || 0);
    const status = imported === 0 ? 'failed' : failedRequests ? 'partial' : 'completed';
    await FashionImportRun.updateOne({ _id: run._id }, {
      $set: { status, finishedAt: new Date(), counts },
    });
    return status !== 'failed';
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`${source} import failed: ${message}`);
    await FashionImportRun.updateOne({ _id: run._id }, {
      $set: { status: 'failed', finishedAt: new Date(), errors: [message] },
    });
    return false;
  }
}

async function main(): Promise<void> {
  const requested = option('source', 'all');
  const limit = Number(option('limit', '160'));
  const designerLimit = Number(option('designers', '20'));
  const scanRows = Number(option('scan-rows', '5000'));
  if (!['all', 'vogue', 'channel3'].includes(requested)) {
    throw new Error('Use --source=all, --source=vogue, or --source=channel3.');
  }

  await MongoAdapter.connect();
  await ensureArchiveIndexes();
  const outcomes: boolean[] = [];

  if (requested === 'all' || requested === 'vogue') {
    outcomes.push(await run('vogue', () => importVogueRunway({ lookLimit: limit, designerLimit, scanRows })));
  }
  if (requested === 'all' || requested === 'channel3') {
    const productLimit = Math.min(300, Math.max(30, Number(option('products', '250'))));
    outcomes.push(await run('channel3', () => importChannel3Products(productLimit)));
  }

  await mongoose.disconnect();
  if (outcomes.some(outcome => !outcome)) process.exitCode = 1;
}

main().catch(async error => {
  console.error(`Fashion import could not start: ${error instanceof Error ? error.message : String(error)}`);
  await mongoose.disconnect().catch(() => undefined);
  process.exitCode = 1;
});
