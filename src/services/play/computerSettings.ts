export interface ComputerSettings {
  elo: number;
  /** Answer as your master games and books do while they know the position, then as Maia. */
  followMasters: boolean;
}

export const DEFAULT_COMPUTER: ComputerSettings = { elo: 1500, followMasters: true };
