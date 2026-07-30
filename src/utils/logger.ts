import { mkdirSync, appendFileSync } from "node:fs";
import { join } from "node:path";

export class Logger {
  private readonly logDir: string;

  constructor(logDir: string) {
    this.logDir = logDir;
    mkdirSync(logDir, { recursive: true });
  }

  private write(file: string, entry: Record<string, unknown>): void {
    const line = JSON.stringify({ ts: new Date().toISOString(), ...entry }) + "\n";
    appendFileSync(join(this.logDir, file), line);
  }

  info(message: string, meta: Record<string, unknown> = {}): void {
    console.log(`[info] ${message}`, meta);
    this.write("engine.log", { level: "info", message, ...meta });
  }

  warn(message: string, meta: Record<string, unknown> = {}): void {
    console.warn(`[warn] ${message}`, meta);
    this.write("engine.log", { level: "warn", message, ...meta });
  }

  error(message: string, meta: Record<string, unknown> = {}): void {
    console.error(`[error] ${message}`, meta);
    this.write("engine.log", { level: "error", message, ...meta });
  }

  trade(entry: Record<string, unknown>): void {
    console.log(`[trade]`, entry);
    this.write("trades.log", entry);
  }
}
