export type Account = {
  id: string;
  displayName: string;
  baseUrl: string;
  username: string;
  appPassword: string;
  ownsAppPassword?: boolean;
  davUserId: string;
};

export type DeckAppStatus = 'unknown' | 'available' | 'unavailable';

export type ServerCapabilities = {
  deckApp: DeckAppStatus;
  deckVersion: string;
  canCreateBoards: boolean;
};
