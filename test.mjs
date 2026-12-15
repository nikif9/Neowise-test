// Запуск: node test.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const PORT = 3100;
const url = `http://127.0.0.1:${PORT}/api/triage`;
const server = spawn(process.execPath, ["server.mjs"], {
  cwd: new URL(".", import.meta.url),
  env: { ...process.env, PORT: String(PORT) },
});

async function triage(body) {
  const reply = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
  return { status: reply.status, body: await reply.json() };
}

try {
  // Ждём, пока сервер поднимется.
  for (let i = 0; ; i++) {
    try {
      await fetch(`http://127.0.0.1:${PORT}/`);
      break;
    } catch {
      if (i === 50) throw new Error("Сервер не запустился");
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  // Сбои модели → 200 manual_review, таймаут не дольше лимита.
  for (const marker of ["[timeout]", "[error]", "[bad-json]", "[bad-topic]", "[empty-draft]"]) {
    const started = Date.now();
    const reply = await triage(JSON.stringify({ text: `Где моя доставка? ${marker}` }));
    assert.equal(reply.status, 200);
    assert.deepEqual(reply.body, { status: "manual_review", topic: null, draft: null });
    assert.ok(Date.now() - started < 1000, `${marker}: ответ слишком долгий`);
    console.log(`ok  сбой ${marker} → manual_review`);
  }

  // Некорректный ввод → 400 invalid_input.
  for (const body of ["{not json", "{}", '{"text":"   "}', '{"text":42}']) {
    const reply = await triage(body);
    assert.equal(reply.status, 400);
    assert.deepEqual(reply.body, { status: "invalid_input" });
    console.log(`ok  ввод ${body} → invalid_input`);
  }

  // Нормальная заявка → 200 ready.
  const reply = await triage(JSON.stringify({ text: "Какая цена у вашего тарифа?" }));
  assert.equal(reply.status, 200);
  assert.equal(reply.body.status, "ready");
  assert.equal(reply.body.topic, "pricing");
  assert.ok(reply.body.draft.trim() !== "");
  console.log("ok  нормальная заявка → ready");

  console.log("\nВсе проверки пройдены");
} catch (error) {
  console.error("\nОШИБКА:", error.message);
  process.exitCode = 1;
} finally {
  server.kill();
}
