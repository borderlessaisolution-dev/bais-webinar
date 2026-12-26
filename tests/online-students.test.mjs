// node --experimental-transform-types --test tests/online-students.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { onlineStudents } from "../src/lib/online-students.ts";

test("only connected student identities are listed, even with duplicate names", () => {
  const peers = [
    { identity: "host", name: "老师" },
    { identity: "notice-assistant", name: "直播小助手" },
    { identity: "first~d1", name: " Li Wen " },
    { identity: "second~d2", name: "Li Wen" },
    { identity: "third~d3", name: "" },
  ];
  assert.deepEqual(onlineStudents(peers.values()), [
    { id: "first", name: "Li Wen" },
    { id: "second", name: "Li Wen" },
    { id: "third", name: "未填写姓名" },
  ]);
});

test("one registration stays online until the last tab or device leaves", () => {
  const devices = [{ identity:"one~phone", name:"小云" }, { identity:"one~pc", name:"小云" }];
  const expected = [{ id:"one", name:"小云" }];
  assert.deepEqual(onlineStudents(devices), expected);
  devices.shift();
  assert.deepEqual(onlineStudents(devices), expected);
  devices.shift();
  assert.deepEqual(onlineStudents(devices), []);
});
