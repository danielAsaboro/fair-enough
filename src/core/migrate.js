// Two calls can arrive together on a fresh install and both run the migrations. One of them then
// fails because the other has already changed the table, so a failure counts only if the table
// still isn't usable after a few tries.
export function createReady({ run, probe, wait = (ms) => new Promise((r) => setTimeout(r, ms)), tries = 5 }) {
  let ready;
  async function start() {
    let failure;
    for (let i = 0; i < tries; i += 1) {
      try {
        await run();
        return;
      } catch (e) {
        failure = e;
      }
      try {
        await probe();
        return;
      } catch {
        await wait(400);
      }
    }
    throw failure;
  }
  return () => (ready ||= start().catch((e) => { ready = null; throw e; }));
}
