export const DISPLAY_LANGUAGE_KEY = 'vscode.nls.locale';

type NlsEntry = { module: string; key: string; msg: string };
type JapaneseCatalog = {
	messages: Record<string, Record<string, [english: string, japanese: string]>>;
	menu: Record<string, string>;
};

export function resolveNlsMessages(entries: NlsEntry[], catalog: JapaneseCatalog): string[] {
	const originals = new Map<string, Set<string>>();
	for (const { module, key, msg } of entries) {
		const id = JSON.stringify([module, key]);
		const messages = originals.get(id) ?? new Set<string>();
		messages.add(msg);
		originals.set(id, messages);
	}

	return entries.map(({ module, key, msg }) => {
		const messages = Object.hasOwn(catalog.messages, module) && catalog.messages[module];
		const translation = messages && Object.hasOwn(messages, key) ? messages[key] : undefined;
		if (originals.get(JSON.stringify([module, key]))?.size === 1 &&
			translation?.[0] === msg && typeof translation[1] === 'string' && translation[1].length > 0) {
			return translation[1];
		}
		return msg;
	});
}

export async function loadNlsMessages(): Promise<Record<string, string>> {
	globalThis._VSCODE_NLS_MESSAGES = [];
	globalThis._VSCODE_NLS_LANGUAGE = 'en';

	try {
		const locale = localStorage.getItem(DISPLAY_LANGUAGE_KEY)?.toLowerCase();
		if (locale !== 'ja' && !locale?.startsWith('ja-')) {
			return {};
		}

		const [index, japanese] = await Promise.all([fetch('/nls.messages.json'), fetch('/nls/ja.json')]);
		if (!index.ok || !japanese.ok) {
			return {};
		}

		const entries: NlsEntry[] = await index.json();
		const catalog: JapaneseCatalog = await japanese.json();
		if (!Array.isArray(entries) || !entries.length || !catalog.messages || !catalog.menu) {
			return {};
		}

		const messages = resolveNlsMessages(entries, catalog);
		globalThis._VSCODE_NLS_MESSAGES = messages;
		globalThis._VSCODE_NLS_LANGUAGE = 'ja';
		return catalog.menu;
	} catch (error) {
		console.warn('[SideX NLS] Could not load the Japanese catalog:', error);
		return {};
	}
}
