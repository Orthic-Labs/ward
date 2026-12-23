// A stand-in for the Tauri shell, at the one place the window meets it: a command and its arguments. The code under test is
// the app's own, loaded after this is in place because it looks for the shell when it loads.
type Handler = (args: Record<string, unknown>) => unknown;

const handlers = new Map<string, Handler>();
export const calls: { command: string; args: Record<string, unknown> }[] = [];

export function answer(command: string, handler: Handler): void {
  handlers.set(command, handler);
}

const invoke = async (command: string, args: Record<string, unknown> = {}): Promise<unknown> => {
  calls.push({ command, args });
  const handler = handlers.get(command);
  if (!handler) throw new Error(`the window called a command this test does not know: ${command}`);
  return handler(args);
};

Object.assign(globalThis, { window: Object.assign(globalThis, { __TAURI_INTERNALS__: { invoke } }) });
