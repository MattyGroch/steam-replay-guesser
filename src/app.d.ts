import type { UserRow } from '#lib/server/games.ts';

declare global {
	namespace App {
		interface Locals {
			user: UserRow | null;
		}
	}
}

export {};
