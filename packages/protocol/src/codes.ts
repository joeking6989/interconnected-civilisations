/** Why the server hung up. Anything else is a dropped connection and worth retrying. */
export const CLOSED = { seat: 4001, replaced: 4002, renewed: 4003, refused: 1008 } as const;
