declare module 'fatfs' {
  type Callback<T = void> = (error: Error | null, result?: T) => void;

  export interface FatDriver {
    sectorSize: number;
    numSectors: number;
    readSectors(
      sector: number,
      dest: Buffer,
      callback: (error: Error | null, bytesRead?: number, buffer?: Buffer) => void,
    ): void;
    writeSectors?(
      sector: number,
      data: Buffer,
      callback: (error: Error | null, bytesWritten?: number, buffer?: Buffer) => void,
    ): void;
  }

  export interface FatFileSystem {
    on(event: 'ready', listener: () => void): this;
    on(event: 'error', listener: (error: Error) => void): this;
    readdir(path: string, callback: Callback<string[]>): void;
    readFile(path: string, callback: Callback<Buffer>): void;
    writeFile(path: string, data: Buffer | string, callback: Callback): void;
  }

  export function createFileSystem(driver: FatDriver): FatFileSystem;
}
