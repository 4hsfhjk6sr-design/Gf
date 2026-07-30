#!/usr/bin/env node
import { Command } from "commander";
import prompts from "prompts";
import bs58 from "bs58";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { loadConfig } from "../config.js";
import { createKeystore, keystoreExists, loadKeystorePublicKey, unlockKeystore } from "../wallet/keystore.js";
import { Wallet } from "../wallet/wallet.js";
import { Logger } from "../utils/logger.js";
import { TradingEngine } from "../trading/engine.js";

async function promptPassphrase(message: string): Promise<string> {
  const res = await prompts({ type: "password", name: "value", message });
  if (!res.value) throw new Error("Passphrase is required");
  return res.value as string;
}

const program = new Command();
program.name("solana-auto-trader").description("Auto-trading Solana wallet CLI");

const wallet = program.command("wallet").description("Manage the local encrypted wallet keystore");

wallet
  .command("create")
  .description("Generate a new wallet and save it to an encrypted keystore")
  .action(async () => {
    const config = loadConfig();
    if (keystoreExists(config.keystorePath)) {
      console.error(`A keystore already exists at ${config.keystorePath}. Aborting.`);
      process.exitCode = 1;
      return;
    }
    const passphrase = await promptPassphrase("Choose a passphrase to encrypt the new wallet:");
    const confirm = await promptPassphrase("Confirm passphrase:");
    if (passphrase !== confirm) {
      console.error("Passphrases did not match.");
      process.exitCode = 1;
      return;
    }
    const keypair = Keypair.generate();
    createKeystore(config.keystorePath, passphrase, keypair);
    console.log(`Wallet created: ${keypair.publicKey.toBase58()}`);
    console.log(`Encrypted keystore saved to: ${config.keystorePath}`);
    console.log(
      "IMPORTANT: back up this keystore file and remember your passphrase. " +
        "If you lose either one, funds in this wallet are unrecoverable. " +
        "Never commit the keystore file to git or share it with anyone.",
    );
  });

wallet
  .command("import")
  .description("Import an existing wallet from a base58 private key into an encrypted keystore")
  .action(async () => {
    const config = loadConfig();
    if (keystoreExists(config.keystorePath)) {
      console.error(`A keystore already exists at ${config.keystorePath}. Aborting.`);
      process.exitCode = 1;
      return;
    }
    const secretRes = await prompts({
      type: "password",
      name: "value",
      message: "Paste the base58-encoded private key to import:",
    });
    if (!secretRes.value) {
      console.error("Private key is required.");
      process.exitCode = 1;
      return;
    }
    let keypair: Keypair;
    try {
      keypair = Keypair.fromSecretKey(bs58.decode(secretRes.value as string));
    } catch {
      console.error("Invalid base58 private key.");
      process.exitCode = 1;
      return;
    }
    const passphrase = await promptPassphrase("Choose a passphrase to encrypt this wallet:");
    const confirm = await promptPassphrase("Confirm passphrase:");
    if (passphrase !== confirm) {
      console.error("Passphrases did not match.");
      process.exitCode = 1;
      return;
    }
    createKeystore(config.keystorePath, passphrase, keypair);
    console.log(`Wallet imported: ${keypair.publicKey.toBase58()}`);
    console.log(`Encrypted keystore saved to: ${config.keystorePath}`);
  });

wallet
  .command("balance")
  .description("Show SOL and target-token balances for the wallet")
  .action(async () => {
    const config = loadConfig();
    if (!keystoreExists(config.keystorePath)) {
      console.error(`No keystore found at ${config.keystorePath}. Run "wallet create" first.`);
      process.exitCode = 1;
      return;
    }
    console.log(`Wallet: ${loadKeystorePublicKey(config.keystorePath)}`);
    const connection = new Connection(config.rpcUrl, "confirmed");
    const publicKeyOnly = new PublicKey(loadKeystorePublicKey(config.keystorePath));
    const lamports = await connection.getBalance(publicKeyOnly);
    console.log(`SOL balance: ${lamports / 1_000_000_000}`);
    try {
      const { getAssociatedTokenAddress, getAccount } = await import("@solana/spl-token");
      const ata = await getAssociatedTokenAddress(new PublicKey(config.targetMint), publicKeyOnly);
      const account = await getAccount(connection, ata);
      console.log(`Target token (${config.targetMint}) raw balance: ${account.amount.toString()}`);
    } catch {
      console.log(`Target token (${config.targetMint}) balance: 0 (no token account yet)`);
    }
  });

wallet
  .command("export")
  .description("DANGEROUS: decrypt and print the raw private key")
  .action(async () => {
    const config = loadConfig();
    if (!keystoreExists(config.keystorePath)) {
      console.error(`No keystore found at ${config.keystorePath}.`);
      process.exitCode = 1;
      return;
    }
    console.log(
      "WARNING: this prints your unencrypted private key to the terminal. " +
        "Anyone who sees it can steal all funds in this wallet.",
    );
    const confirmRes = await prompts({
      type: "text",
      name: "value",
      message: 'Type "EXPORT" to continue:',
    });
    if (confirmRes.value !== "EXPORT") {
      console.log("Aborted.");
      return;
    }
    const passphrase = await promptPassphrase("Passphrase:");
    try {
      const keypair = unlockKeystore(config.keystorePath, passphrase);
      console.log(bs58.encode(keypair.secretKey));
    } catch (err) {
      console.error((err as Error).message);
      process.exitCode = 1;
    }
  });

const trade = program.command("trade").description("Run the automated trading engine");

trade
  .command("start")
  .description("Start the trading engine (dry-run by default)")
  .option("--live", "Execute real trades with real funds on mainnet (default is dry-run)", false)
  .action(async (opts: { live: boolean }) => {
    const config = loadConfig();
    if (!keystoreExists(config.keystorePath)) {
      console.error(`No keystore found at ${config.keystorePath}. Run "wallet create" first.`);
      process.exitCode = 1;
      return;
    }

    const dryRun = !opts.live;

    if (opts.live) {
      console.log("=".repeat(70));
      console.log("LIVE TRADING MODE: this will execute real swaps with real funds");
      console.log(`on mainnet using the wallet at ${config.keystorePath}.`);
      console.log(`Risk limits: max ${config.maxTradeSol} SOL/trade, ${config.maxDailySpendSol} SOL/24h cap.`);
      console.log("These limits are enforced by this program, not by Solana itself.");
      console.log("Bugs, RPC issues, or bad strategy signals can still lose funds.");
      console.log("=".repeat(70));
      const confirmRes = await prompts({
        type: "text",
        name: "value",
        message: 'Type "TRADE LIVE" to proceed:',
      });
      if (confirmRes.value !== "TRADE LIVE") {
        console.log("Aborted.");
        return;
      }
    }

    const passphrase = await promptPassphrase("Passphrase to unlock wallet:");
    let keypair: Keypair;
    try {
      keypair = unlockKeystore(config.keystorePath, passphrase);
    } catch (err) {
      console.error((err as Error).message);
      process.exitCode = 1;
      return;
    }

    const connection = new Connection(config.rpcUrl, "confirmed");
    const walletInstance = new Wallet(connection, keypair);
    const logger = new Logger(config.logDir);
    const engine = new TradingEngine(config, walletInstance, logger, dryRun);

    process.on("SIGINT", () => {
      console.log("\nStopping trading engine...");
      engine.stop();
    });

    await engine.start();
  });

program.parseAsync(process.argv);
