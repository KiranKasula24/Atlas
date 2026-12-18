import type { Types } from 'mongoose';
import type { initializeDatabase } from '../../config/database.js';
import { AppError } from '../../lib/app-error.js';

type Models = Awaited<ReturnType<typeof initializeDatabase>>;

export const repositoryMissing = () =>
  new AppError(404, 'NOT_FOUND', 'Repository not found.');

export async function findReadySnapshot(
  models: Models,
  ownerId: string,
  archiveHash: string,
) {
  return (
    await models.Repository.exists({ ownerId, archiveHash, status: 'ready' })
  )?._id;
}

export async function removeSnapshotRows(
  models: Models,
  repositoryId: Types.ObjectId,
) {
  await models.Dependency.deleteMany({ repositoryId }).setOptions({
    timeoutMS: 5000,
  });
  await models.File.deleteMany({ repositoryId }).setOptions({
    timeoutMS: 5000,
  });
}

export async function deleteSnapshot(
  models: Models,
  id: string,
  ownerId: string,
) {
  const scope = { _id: id, ownerId };
  const row =
    (await models.Repository.findOneAndUpdate(
      { ...scope, status: { $in: ['ready', 'failed'] } },
      { $set: { status: 'deleting', stage: 'deleting' }, $unset: { stats: 1 } },
      { returnDocument: 'after', runValidators: true },
    )
      .select('_id status')
      .lean()) ??
    (await models.Repository.findOne(scope).select('_id status').lean());
  if (!row) throw repositoryMissing();
  // A fresh retry may resume a prior interrupted deletion.
  if (row.status !== 'deleting')
    throw new AppError(
      409,
      'IMPORT_ACTIVE',
      'The repository is still being imported.',
    );
  await removeSnapshotRows(models, row._id);
  await models.Repository.deleteOne({ ...scope, status: 'deleting' });
}
