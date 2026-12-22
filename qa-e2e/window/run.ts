import "./clipboard.test.ts";
import "./save.test.ts";
import { runAll } from "../extension/harness.ts";

process.exitCode = (await runAll()) === 0 ? 0 : 1;
