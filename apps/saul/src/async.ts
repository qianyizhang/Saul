/** Each owner serializes its own work. A rejection reaches its caller without blocking later work. */
export class SerialQueue {
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(work: () => Promise<T>): Promise<T> {
    const result = this.tail.then(work);
    this.tail = result.catch(() => undefined);
    return result;
  }

  get settled() {
    return this.tail;
  }
}

/** Start immediately. Only a new request may retry a failed recovery. */
export function startRecovery(work: () => Promise<unknown>) {
  let current: Promise<unknown> | undefined;
  function ensure() {
    return (current ??= work().catch((error) => {
      current = undefined;
      throw error;
    }));
  }
  void ensure().catch(() => undefined);
  return {
    ensure,
    get current() {
      return current;
    },
  };
}
