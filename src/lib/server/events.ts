import { EventEmitter } from 'node:events';

// Single-process pub/sub keyed by game id; the container runs one instance so no broker is needed.
const g = globalThis as unknown as { __gameEvents?: EventEmitter };
const bus = (g.__gameEvents ??= new EventEmitter().setMaxListeners(0));

export const notifyGame = (gameId: number) => bus.emit(`game:${gameId}`);

export function subscribeGame(gameId: number, fn: () => void): () => void {
	bus.on(`game:${gameId}`, fn);
	return () => bus.off(`game:${gameId}`, fn);
}
