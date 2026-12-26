const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const mapWithConcurrency = async (items, limit, fn) => {
  const results = new Array(items.length);
  let index = 0;

  const worker = async () => {
    while (index < items.length) {
      const current = index;
      index += 1;
      results[current] = await fn(items[current]);
    }
  };

  const workers = Array.from(
    { length: Math.max(1, Math.min(limit, items.length)) },
    () => worker()
  );
  await Promise.all(workers);
  return results;
};

const retry = async (fn, attempts = 2, delayMs = 400) => {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (error && error.statusCode === 429 && attempt < attempts - 1) {
        await sleep(delayMs * (attempt + 1));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
};

module.exports = { mapWithConcurrency, retry, sleep };