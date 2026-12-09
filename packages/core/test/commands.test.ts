import assert from "node:assert/strict";
import test from "node:test";
import { filterCommands } from "../src/index.ts";

const commands = [
  { title: "新的一張" },
  { title: "書寫" },
  { title: "看板" },
  { title: "桌面" },
  { title: "匯出" },
];

test("command filter matches titles without case and keeps every command for a blank query", () => {
  assert.deepEqual(filterCommands(commands, "  "), commands);
  assert.deepEqual(filterCommands(commands, "板").map((command) => command.title), ["看板"]);
  assert.deepEqual(filterCommands([{ title: "Export" }, { title: "Desk" }], "exp").map((command) => command.title), ["Export"]);
});
