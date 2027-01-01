// Measurement of ONE build, without a baseline image or sample from the other build.
// Require matching PNG/state twice plus a final PNG after the second state.
export async function capturedPair(read, render, delay, name) {
  let previousRaw = await render();
  let previousState = JSON.stringify(await read());
  for (let i = 0; i < 9; i++) {
    await delay(45);
    const raw = await render();
    const state = await read();
    const json = JSON.stringify(state);
    if (raw.equals(previousRaw) && json === previousState) {
      const bookend = await render();
      if (bookend.equals(raw)) return { raw, state };
      previousRaw = bookend;
    } else {
      previousRaw = raw;
    }
    previousState = json;
  }
  throw Error('No co-temporal stable pixels and full computed state: ' + name);
}
