import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddress, getAccount, TokenAccountNotFoundError } from "@solana/spl-token";

export class Wallet {
  readonly connection: Connection;
  readonly keypair: Keypair;

  constructor(connection: Connection, keypair: Keypair) {
    this.connection = connection;
    this.keypair = keypair;
  }

  get publicKey(): PublicKey {
    return this.keypair.publicKey;
  }

  async getSolBalance(): Promise<number> {
    const lamports = await this.connection.getBalance(this.keypair.publicKey);
    return lamports / LAMPORTS_PER_SOL;
  }

  async getTokenBalance(mint: PublicKey): Promise<number> {
    const ata = await getAssociatedTokenAddress(mint, this.keypair.publicKey);
    try {
      const account = await getAccount(this.connection, ata);
      return Number(account.amount);
    } catch (err) {
      if (err instanceof TokenAccountNotFoundError) return 0;
      throw err;
    }
  }
}
