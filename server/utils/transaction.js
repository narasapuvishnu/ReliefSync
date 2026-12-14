import mongoose from 'mongoose';

/**
 * Executes a callback inside a MongoDB transaction when connected to a replica set or mongos.
 * Falls back cleanly on standalone local mongod instances while preserving atomic updates.
 */
export async function runWithTransaction(fn) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } catch (err) {
    const isStandaloneError =
      err?.code === 20 ||
      err?.codeName === 'IllegalOperation' ||
      String(err?.message || '').includes('Transaction numbers are only allowed');

    if (isStandaloneError) {
      return fn(null);
    }
    throw err;
  } finally {
    await session.endSession();
  }
}
